"""unit_twins.shift_labels — a person's units on each shift get «· N-smena» so a
name-keyed list (/zagruzka's heatmap) keeps them apart (Artikova Masuda,
2026-12-18)."""
import unittest
from collections import namedtuple

from app.services import unit_twins

Row = namedtuple("Row", "id name shift factory_id")


class _Q:
    def __init__(self, rows):
        self.rows = rows

    def filter(self, *_a):
        return self

    def all(self):
        return self.rows


class _Db:
    def __init__(self, rows):
        self.rows = rows

    def query(self, *_a):
        return _Q(self.rows)


class ShiftLabels(unittest.TestCase):
    def test_twins_are_told_apart_by_shift(self):
        db = _Db([Row(2, "Artikova Masuda", 1, 1), Row(32, "Artikova Masuda", 2, 1),
                  Row(3, "Aripova Manzura", 1, 1)])
        self.assertEqual(unit_twins.shift_labels(db),
                         {2: "Artikova Masuda · 1-smena", 32: "Artikova Masuda · 2-smena"})

    def test_same_name_on_another_plant_is_not_a_twin(self):
        db = _Db([Row(2, "Artikova Masuda", 1, 1), Row(40, "Artikova Masuda", 2, 3)])
        self.assertEqual(unit_twins.shift_labels(db), {})

    def test_a_shared_shift_falls_back_to_the_unit_number(self):
        db = _Db([Row(6, "Suvonov Elshod", 1, 1), Row(26, "Suvonov Elshod", 1, 1)])
        self.assertEqual(unit_twins.shift_labels(db),
                         {6: "Suvonov Elshod · №6", 26: "Suvonov Elshod · №26"})


class ActingUnit(unittest.TestCase):
    """/staff's «Smena 1 / Smena 2»: `X-Acting-Unit` turns a supervisor into her
    twin unit for one request — her twin only."""

    def setUp(self):
        from app.routers import staff_live
        self.sl = staff_live
        self._was = staff_live.unit_twins.twin_ids
        staff_live.unit_twins.twin_ids = lambda _db, own: {2, 32} if own == 2 else {own}

    def tearDown(self):
        self.sl.unit_twins.twin_ids = self._was

    def page(self, caller, header=None):
        req = type("R", (), {"headers": {"X-Acting-Unit": header} if header else {}})()
        return self.sl._page(req, caller, None)

    def test_her_twin_is_honoured(self):
        out = self.page({"role": "supervisor", "role_id": 2}, "32")
        self.assertEqual((out["role_id"], out["acting_for"]), (32, 2))

    def test_no_header_or_own_unit_changes_nothing(self):
        me = {"role": "supervisor", "role_id": 2}
        self.assertIs(self.page(me), me)
        self.assertIs(self.page(me, "2"), me)

    def test_another_unit_is_refused(self):
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as e:
            self.page({"role": "supervisor", "role_id": 2}, "5")
        self.assertEqual(e.exception.status_code, 403)

    def test_only_a_supervisor(self):
        adm = {"role": "admin", "role_id": None}
        self.assertIs(self.page(adm, "32"), adm)


class NoticeHolders(unittest.TestCase):
    """A notice for a twin unit nobody holds reaches its person
    (`identity.notice_holders`); `profile_holders` itself is untouched."""

    def setUp(self):
        from app import identity
        from app.services import unit_twins as ut
        self.id, self.ut = identity, ut
        self._ph, self._tw = identity.profile_holders, ut.twins
        held = {"supervisor:2": [111], "leader:9": [222]}
        identity.profile_holders = lambda _db, key: list(held.get(key, []))
        M = namedtuple("M", "id")
        ut.twins = lambda _db, mid: [M(2), M(32)] if mid in (2, 32) else [M(mid)]

    def tearDown(self):
        self.id.profile_holders, self.ut.twins = self._ph, self._tw

    def test_unheld_twin_reaches_its_person(self):
        self.assertEqual(self.id.notice_holders(None, "supervisor:32"), [111])
        self.assertEqual(self.id.profile_holders(None, "supervisor:32"), [])

    def test_held_profile_is_unchanged(self):
        self.assertEqual(self.id.notice_holders(None, "supervisor:2"), [111])

    def test_a_unit_with_no_twin_stays_unheld(self):
        self.assertEqual(self.id.notice_holders(None, "supervisor:5"), [])

    def test_only_a_brigadir_profile_falls_back(self):
        self.assertEqual(self.id.notice_holders(None, "leader:10"), [])


if __name__ == "__main__":
    unittest.main()
