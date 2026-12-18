"""The test world's live day (docs/test-profiles.md): its Verifix reads are kept
under «test:» keys of `live_verifix_reads` (`verifix_live.stored_key`), served
as stored and cut at the clock in mode ``test``, never seen by a real reader,
and the seed's reset deletes only those keys."""
from __future__ import annotations

import unittest
from datetime import date, datetime

from app import test_world
from app.services import verifix_live

from tests import pg_scratch

DAY = date(2026, 12, 18)


def _scripted() -> dict:
    """A test day row as the seed writes today's: one worker in at 07:58, out
    at 17:06; one in at 08:35 (late); one absent."""
    def rec(t_in, t_out, facts=()):
        return {"date": "18.12.2026", "input_time": t_in, "output_time": t_out,
                "begin_time": "18.12.2026 08:00:00", "end_time": "18.12.2026 17:00:00",
                "day_kind": "W", "plan_time": "540", "facts": list(facts)}
    at = "2026-12-18T05:00:00"
    return {"v": 2, "script": True, "units": {"9000001": at}, "emps": {
        "TW-001": {"at": at, "c": "T401", "ts": {"name": "A", "job": "J", "schedule": "08-00 до 17-00",
                                               "days": [rec("18.12.2026 07:58:10", "18.12.2026 17:06:00",
                                                            [{"time_kind_id": 23, "fact_value": 540}])]},
                   "m": [["2026-12-18T07:58:10", "I"], ["2026-12-18T17:06:00", "O"]]},
        "TW-002": {"at": at, "c": "T401", "ts": {"name": "B", "job": "J", "schedule": "08-00 до 17-00",
                                               "days": [rec("18.12.2026 08:35:00", "18.12.2026 17:01:00",
                                                            [{"time_kind_id": 23, "fact_value": 506}])]},
                   "m": [["2026-12-18T08:35:00", "I"], ["2026-12-18T17:01:00", "O"]]},
        "TW-003": {"at": at, "c": "T402", "ts": {"name": "C", "job": "J", "schedule": "08-00 до 17-00",
                                               "days": [rec(None, None)]}, "m": []},
    }}


class StoredKey(unittest.TestCase):
    def test_real_keys_unchanged(self):
        with test_world.using(test_world.REAL):
            self.assertEqual(verifix_live.stored_key("dir"), "dir")
            self.assertEqual(verifix_live.stored_key(verifix_live._day_key(DAY)), "day:2026-12-18")
            self.assertEqual(verifix_live.day_key_range(date(2026, 12, 1), date(2027, 1, 1)),
                             ("day:2026-12-01", "day:2027-01-01"))

    def test_all_mode_is_real_keys(self):
        with test_world.using(test_world.ALL):
            self.assertEqual(verifix_live.stored_key("dir"), "dir")

    def test_test_keys_prefixed(self):
        with test_world.using(test_world.TEST):
            self.assertEqual(verifix_live.stored_key("dir"), "test:dir")
            self.assertEqual(verifix_live.stored_key(verifix_live._day_key(DAY)), "test:day:2026-12-18")
            lo, hi = verifix_live.day_key_range(date(2026, 12, 1), date(2027, 1, 1))
            self.assertEqual((lo, hi), ("test:day:2026-12-01", "test:day:2027-01-01"))

    def test_day_of_key_both_namespaces(self):
        self.assertEqual(verifix_live.day_of_key("day:2026-12-18"), DAY)
        self.assertEqual(verifix_live.day_of_key("test:day:2026-12-18"), DAY)

    def test_real_day_range_excludes_test_keys(self):
        # Strings: a «day:» range and a LIKE 'day:%' never reach «test:…».
        self.assertFalse("day:2026-12-01" <= "test:day:2026-12-18" < "day:2027-01-01")
        self.assertFalse("test:day:2026-12-18".startswith("day:"))


class AsOf(unittest.TestCase):
    def test_mid_shift(self):
        out = verifix_live._as_of(_scripted(), datetime(2026, 12, 18, 8, 20))
        e1, e2, e3 = (out["emps"][k] for k in ("TW-001", "TW-002", "TW-003"))
        r1 = e1["ts"]["days"][0]
        self.assertEqual(r1["input_time"], "18.12.2026 07:58:10")
        self.assertIsNone(r1["output_time"])
        self.assertEqual(r1["facts"], [])
        self.assertEqual(e1["m"], [["2026-12-18T07:58:10", "I"]])
        r2 = e2["ts"]["days"][0]
        self.assertIsNone(r2["input_time"])          # still on the way
        self.assertEqual(e2["m"], [])
        self.assertIsNone(e3["ts"]["days"][0]["input_time"])
        self.assertEqual(e1["at"], "2026-12-18T08:20:00")       # read «just now»
        self.assertEqual(out["units"]["9000001"], "2026-12-18T08:20:00")

    def test_after_shift_whole(self):
        src = _scripted()
        out = verifix_live._as_of(src, datetime(2026, 12, 18, 18, 0))
        r1 = out["emps"]["TW-001"]["ts"]["days"][0]
        self.assertEqual(r1["output_time"], "18.12.2026 17:06:00")
        self.assertEqual(r1["facts"], [{"time_kind_id": 23, "fact_value": 540}])
        self.assertEqual(len(out["emps"]["TW-002"]["m"]), 2)

    def test_source_untouched(self):
        src = _scripted()
        verifix_live._as_of(src, datetime(2026, 12, 18, 8, 0))
        self.assertEqual(src, _scripted())


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class StoredRows(unittest.TestCase):
    """Real and test rows side by side: each mode reads only its own."""

    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.models import LiveVerifixRead
        self.db = self.pg.Session()
        self.db.query(LiveVerifixRead).delete()
        self.real_day = {"v": 2, "emps": {"901": {"at": "2026-12-18T09:00:00", "m": []}},
                         "units": {"501": "2026-12-18T09:00:00"}}
        self.db.add_all([
            LiveVerifixRead(key="dir", data={"emps": {"901": {"name": "Real"}}}),
            LiveVerifixRead(key="day:2026-12-18", data=self.real_day),
            LiveVerifixRead(key="people", data={"x": 1}),
            LiveVerifixRead(key="test:dir", data={"emps": {"TW-001": {"name": "A"}}}),
            LiveVerifixRead(key="test:day:2026-12-18", data=_scripted()),
        ])
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_real_mode_reads_real_rows(self):
        with test_world.using(test_world.REAL):
            self.assertEqual(verifix_live._row(self.db, "dir").data["emps"], {"901": {"name": "Real"}})
            self.assertEqual(verifix_live._row(self.db, verifix_live._day_key(DAY)).data, self.real_day)

    def test_real_range_and_like_never_see_test_rows(self):
        from app.models import LiveVerifixRead as R
        with test_world.using(test_world.REAL):
            lo, hi = verifix_live.day_key_range(date(2026, 12, 1), date(2027, 1, 1))
            keys = [k for (k,) in self.db.query(R.key).filter(R.key >= lo, R.key < hi)]
            self.assertEqual(keys, ["day:2026-12-18"])
            keys = [k for (k,) in self.db.query(R.key).filter(R.key.like("day:%"))]
            self.assertEqual(keys, ["day:2026-12-18"])

    def test_test_mode_reads_test_rows_cut_and_detached(self):
        from app.models import LiveVerifixRead as R
        with test_world.using(test_world.TEST):
            self.assertEqual(verifix_live._row(self.db, "dir").data["emps"], {"TW-001": {"name": "A"}})
            row = verifix_live._row(self.db, verifix_live._day_key(DAY))
            self.assertEqual(set(row.data["emps"]), {"TW-001", "TW-002", "TW-003"})
            self.assertNotIn(row, self.db)           # a copy: the stored row is never changed
            lo, hi = verifix_live.day_key_range(date(2026, 12, 1), date(2027, 1, 1))
            keys = [k for (k,) in self.db.query(R.key).filter(R.key >= lo, R.key < hi)]
            self.assertEqual(keys, ["test:day:2026-12-18"])
        self.db.commit()
        stored = self.db.query(R).filter(R.key == "test:day:2026-12-18").one()
        self.assertEqual(stored.data, _scripted())

    def test_test_mode_writes_test_keys(self):
        from app.models import LiveVerifixRead as R
        with test_world.using(test_world.TEST):
            row = verifix_live._locked_row(self.db, verifix_live._day_key(date(2026, 12, 17)))
            row.data = {"v": 2}
            self.db.commit()
        self.assertIsNotNone(self.db.query(R).filter(R.key == "test:day:2026-12-17").first())
        self.assertIsNone(self.db.query(R).filter(R.key == "day:2026-12-17").first())

    def test_directory_never_read_from_verifix_in_test_mode(self):
        from unittest import mock
        with test_world.using(test_world.TEST), \
                mock.patch.object(verifix_live, "_read_directory", side_effect=AssertionError("read")):
            data, _at = verifix_live._directory(self.db, {}, 0)
        self.assertEqual(data["emps"], {"TW-001": {"name": "A"}})

    def test_reset_deletes_only_test_keys(self):
        from app.models import LiveVerifixRead as R
        from app.services import test_world_seed_load
        with test_world.using(test_world.TEST):
            n = test_world_seed_load.clear_reads(self.db)
        self.db.commit()
        self.assertEqual(n, 2)
        self.assertEqual(sorted(k for (k,) in self.db.query(R.key)), ["day:2026-12-18", "dir", "people"])
        self.assertEqual(self.db.query(R).filter(R.key == "day:2026-12-18").one().data, self.real_day)


if __name__ == "__main__":
    unittest.main()
