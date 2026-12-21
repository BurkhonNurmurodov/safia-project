"""«Tibbiy ko'rik» shift-start notices (docs/med-check.md): which group a
worker stands in, and the message drawn from it — pure, no database."""
import unittest
from datetime import date

from app.services import med_check as M
from app.services import med_notice as N
from app.services import med_notice_rich as R

NOW = date(2026, 12, 22)


def _row(eid, name, cell, next_d, visit=None):
    return {"id": eid, "name": name, "cell": cell, **M.judge(NOW, next_d, visit)}


CELLS = {1: {"id": 1, "code": "7331", "unit": 10, "leader": "Ruziyeva Iqbol"},
         2: {"id": 2, "code": "7416", "unit": 10, "leader": "Karimova Jamila"}}

ROWS = [
    _row("1", "Toshmatova Dilnoza", 1, date(2026, 12, 20)),            # expired 19 Dec
    _row("2", "Aliyev Sardor", 1, date(2026, 12, 9)),                   # expired 8 Dec
    _row("3", "Xolmatova Malika", 1, date(2027, 1, 4)),                 # late, valid to 3 Jan
    _row("4", "Nazarova Gulnora", 2, date(2027, 1, 8)),                 # soon
    _row("5", "Bek Bekzod", 2, None),                                   # no date
    _row("6", "Ok Person", 2, date(2027, 5, 1)),                        # fine
    _row("7", "Waiting Expired", 2, date(2026, 12, 21), visit=date(2026, 12, 18)),
    _row("8", "Waiting Valid", 2, date(2027, 1, 2), visit=date(2026, 12, 20)),
    _row("9", "Nodate Visited", 2, None, visit=date(2026, 12, 20)),
]


def _payload(kind="leader", cells=(1, 2)):
    p = {"date": NOW.isoformat(), "warn_days": M.WARN_DAYS, "kind": kind,
         "who": "Rahimova Nodira", "shift": 1,
         "cells": [{"id": c, "code": CELLS[c]["code"]} for c in cells]}
    N._fill(p, [r for r in ROWS if r["cell"] in cells], CELLS)
    per = p.pop("_per_cell")
    if kind == "unit":
        p["cells"] = [{"id": c, "code": CELLS[c]["code"], "leader": CELLS[c]["leader"], **per[c]}
                      for c in cells if c in per]
    return p


class Groups(unittest.TestCase):
    def test_each_worker_lands_in_one_group(self):
        p = _payload()
        self.assertEqual([r["name"] for r in p["red"]],
                         ["Aliyev Sardor", "Toshmatova Dilnoza", "Waiting Expired"])
        self.assertEqual([r["name"] for r in p["late"]], ["Xolmatova Malika"])
        self.assertEqual([r["name"] for r in p["soon"]], ["Nazarova Gulnora"])
        # No date — with or without a clinic mark — is counted, never listed.
        self.assertEqual(p["nodate"], 2)
        # Waiting: the expired one (listed ⏳ under red) and the valid one.
        self.assertEqual(p["waiting"], 2)

    def test_days(self):
        p = _payload()
        self.assertEqual(p["red"][0]["ago"], 14)      # 8 Dec → 22 Dec
        self.assertEqual(p["red"][1]["ago"], 3)       # 19 Dec
        self.assertEqual(p["late"][0]["left"], 12)    # valid to 3 Jan
        self.assertTrue(p["red"][2]["waiting"])

    def test_per_cell_tally(self):
        p = _payload("unit")
        by = {c["code"]: (c["red"], c["late"], c["soon"]) for c in p["cells"]}
        self.assertEqual(by, {"7331": (2, 1, 0), "7416": (1, 0, 1)})


class Message(unittest.TestCase):
    def test_every_language_renders(self):
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            for kind in ("leader", "unit"):
                p = _payload(kind)
                body = R.leader_body(p, lang) if kind == "leader" else R.unit_body(p, lang)
                self.assertTrue(body.startswith("<h3>🔴 "), (lang, kind))
                self.assertIn("<table bordered striped>", body)
                self.assertTrue(R.classic(p, lang))

    def test_short_names_and_waiting_mark(self):
        body = R.leader_body(_payload(), "uz")
        self.assertIn("A. Sardor", body)
        self.assertIn("⏳ W. Expired", body)
        self.assertNotIn("Ok Person", body)

    def test_brigadir_names_only_today(self):
        body = R.unit_body(_payload("unit"), "uz")
        self.assertNotIn("G. Nazarova", body)
        self.assertNotIn("N. Gulnora", body)
        self.assertIn("🟡 1 xodim 5 kun ichida", body)

    def test_heading_icon_is_the_worst(self):
        p = _payload(cells=(2,))
        p["red"] = []
        p["count"]["red"] = 0
        self.assertTrue(R.leader_body(p, "uz").startswith("<h3>🟡 "))

    def test_long_group_is_capped(self):
        p = _payload()
        p["red"] = [dict(p["red"][0], name=f"Worker{i} X") for i in range(R.CAP + 4)]
        p["count"]["red"] = len(p["red"])
        body = R.leader_body(p, "uz")
        self.assertIn("+ yana 4 xodim", body)
        self.assertEqual(body.count("Worker"), R.CAP)

    def test_text_is_escaped(self):
        p = _payload()
        p["red"][0]["name"] = "A <b>B"
        self.assertNotIn("<b>B", R.leader_body(p, "uz").replace("<b>B.", ""))


if __name__ == "__main__":
    unittest.main()


# ── the schedule (2026-12-21): when a list is due, and sent once ──────────────

from datetime import datetime, timedelta  # noqa: E402
from unittest import mock  # noqa: E402

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


def _at(hh, mm, day=22):
    return datetime(2026, 12, day, hh, mm, tzinfo=N.TASHKENT)


class DueRule(unittest.TestCase):
    def test_due_from_the_start_for_the_grace(self):
        self.assertEqual(N.due_day(_at(8, 0), 8 * 60), date(2026, 12, 22))
        self.assertEqual(N.due_day(_at(8, 55), 8 * 60), date(2026, 12, 22))
        self.assertIsNone(N.due_day(_at(9, 0), 8 * 60))       # an hour late: not sent
        self.assertIsNone(N.due_day(_at(7, 55), 8 * 60))      # not yet

    def test_a_start_late_in_the_evening_wraps_midnight(self):
        # A 23:30 start, read at 00:10, is the day the shift STARTED.
        self.assertEqual(N.due_day(_at(0, 10, day=23), 23 * 60 + 30), date(2026, 12, 22))
        self.assertEqual(N.due_day(_at(20, 0), 20 * 60), date(2026, 12, 22))

    def test_clock_strings(self):
        self.assertEqual(N._to_min("08:00"), 480)
        self.assertEqual(N._to_min("20:30"), 1230)
        self.assertIsNone(N._to_min(None))
        self.assertIsNone(N._to_min("x"))


class Bell(unittest.TestCase):
    def test_category_and_link(self):
        from app.services import notification_center as nc
        self.assertEqual(nc.category_of("med_check_leader"), "medical")
        self.assertEqual(nc.category_of("med_check_unit"), "medical")
        self.assertEqual(nc.link_for("med_check", "today"), "/med-check/today")

    def test_bell_drops_empty_groups(self):
        from app.routers import staff
        p = _payload()
        p["late"], p["count"]["late"] = [], 0
        params = N.params_of(p)
        self.assertIsNone(params["late"])
        self.assertEqual(params["cells"], "7331 · 7416")
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            title, body = staff._mk_notif("med_check_unit", params, lang)
            self.assertIn("4", title)                         # 3 red + 1 soon
            self.assertEqual(len(body.split("\n")), 4)       # no «late» row
            self.assertNotIn("None", body)
            self.assertIn("7331", body)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Sweep(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from sqlalchemy import text
        db = self.pg.Session()
        db.execute(text("TRUNCATE med_notice_sends RESTART IDENTITY"))
        db.commit()
        db.close()
        self.sent = []
        self.ready = True
        leader, unit = _payload("leader"), _payload("unit")
        for target, value in (
            ("app.database.SessionLocal", self.pg.Session),
            # leader 5 starts at 08:00, leader 6 (nobody due) at 08:00,
            # unit 10 at 07:50 — its earliest cell.
            ("app.services.med_notice.starts", lambda db: ({5: 480, 6: 480}, {10: 470})),
            ("app.services.med_notice.payloads",
             lambda db: ({5: leader}, {10: unit}) if self.ready else (None, None)),
            ("app.services.med_notice.notify",
             lambda db, kind, tid, p: self.sent.append((kind, tid)) or set()),
        ):
            p = mock.patch(target, value)
            p.start()
            self.addCleanup(p.stop)

    def _ledger(self):
        from app.models import MedNoticeSend
        with self.pg.Session() as db:
            return sorted((r.kind, r.target_id, r.day.isoformat(), r.listed)
                          for r in db.query(MedNoticeSend).all())

    def test_each_target_once_at_its_own_start(self):
        self.assertEqual(N.sweep(_at(7, 45))["due"], 0)
        self.assertEqual(N.sweep(_at(7, 50))["sent"], 1)         # the unit first
        res = N.sweep(_at(8, 0))
        self.assertEqual((res["sent"], res["quiet"]), (1, 1))    # leader 5; 6 has nobody
        self.assertEqual(self.sent, [("unit", 10), ("leader", 5)])
        self.assertEqual(N.sweep(_at(8, 5))["due"], 0)          # nothing twice
        self.assertEqual(self.sent, [("unit", 10), ("leader", 5)])
        self.assertEqual(self._ledger(), [("leader", 5, "2026-12-22", 5),
                                          ("leader", 6, "2026-12-22", 0),
                                          ("unit", 10, "2026-12-22", 5)])
        # The next day starts afresh.
        N.sweep(_at(8, 0, day=23))
        self.assertEqual(len(self.sent), 4)

    def test_no_verifix_read_yet_waits_for_the_next_pass(self):
        self.ready = False
        self.assertEqual(N.sweep(_at(8, 0))["sent"], 0)
        self.assertEqual(self._ledger(), [])
        self.ready = True
        self.assertEqual(N.sweep(_at(8, 5))["sent"], 2)

    def test_a_failed_send_is_not_retried_but_the_rest_go(self):
        def boom(db, kind, tid, p):
            if kind == "unit":
                raise RuntimeError("telegram down")
            self.sent.append((kind, tid))
        with mock.patch("app.services.med_notice.notify", boom):
            res = N.sweep(_at(8, 0))
        self.assertEqual(res["sent"], 1)
        self.assertEqual(self.sent, [("leader", 5)])
