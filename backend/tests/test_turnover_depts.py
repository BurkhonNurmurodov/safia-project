"""The workforce by department (2026-12-23) — `services/turnover_depts`:
everybody of a department counts, in a cell or in none; its rows add up; and
`services/reports` lays a table per month out, on the page and in the file."""
import unittest
from datetime import date
from unittest import mock

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models import TurnoverLeaver, TurnoverPerson
from app.services import reports, turnover, turnover_depts as td

M, END = date(2026, 11, 1), date(2026, 11, 30)
OLD, NEW = date(2025, 3, 14), date(2026, 11, 9)
DIVS = {
    "3": {"parent": None}, "3941": {"parent": "3"}, "2": {"parent": "3"}, "4012": {"parent": "2"},
    "3942": {"parent": "3941"}, "3944": {"parent": "3941"}, "c1": {"parent": "3942"}, "c2": {"parent": "3944"},
    "6701": {"parent": "3941"}, "7501": {"parent": "6701"},     # «АХО (Келес)» is Келес, not АХО
    "4061": {"parent": "3941"}, "1181": {"parent": "3"},        # KAIZEN: none of the twelve
    "x": {"parent": "y"}, "y": {"parent": "x"},                 # a loop must not hang the report
}


def _p(unit, hired=OLD, **kw):
    return {"unit_id": unit, "hired": hired, **kw}


class DepartmentOfTest(unittest.TestCase):
    def test_nearest_on_the_way_up(self):
        for unit, want in (("4012", "axo"), ("2", "axo"), ("c1", "shift2"), ("c2", "shift2"),
                           ("7501", "keles"), ("1181", None), ("3941", None), ("x", None)):
            self.assertEqual(td.department_of(unit, DIVS), want, unit)

    def test_an_unknown_unit_is_not_a_no(self):
        for unit in ("nope", None, ""):
            with self.assertRaises(KeyError):
                td.department_of(unit, DIVS)

    def test_twelve_in_the_operators_order(self):
        self.assertEqual([k for k, _n, _i in td.DEPARTMENTS],
                         ["axo", "safety", "tech", "almaty", "korzinka", "inlog", "clothes",
                          "shift1", "shift2", "shift3", "keles", "tanho"])
        ids = [i for _k, _n, ds in td.DEPARTMENTS for i in ds]
        self.assertEqual(len(ids), len(set(ids)))


class CountTest(unittest.TestCase):
    def test_the_rows_add_up_and_nobody_is_dropped_silently(self):
        r = {**turnover.DEFAULT_RULE, "exclude_reasons": ["Учёба"]}
        out = td.count(
            [_p("c1"), _p("c2"), _p("c2", NEW), _p("4012"), _p("1181"), _p("nope")],
            [_p("c1", reason="Дисциплинарные нарушения"), _p("c1", NEW, reason="Учёба"),
             _p("c2", reason="Переезд"), _p(None, reason="Переезд")], DIVS, r, M)
        s2 = out["depts"]["shift2"]
        self.assertEqual({k: s2[k] for k in (*td.FIELDS, "left")},
                         {"initial": 4, "hired": 2, "dismissed": 1, "attrition": 2, "working": 3, "left": 2})
        self.assertEqual(s2["rate"], turnover.rate_of(2, 3, r))
        self.assertEqual(out["unplaced"], 2)
        for x in (*out["depts"].values(), out["total"]):
            self.assertEqual(x["initial"] + x["hired"] - x["dismissed"] - x["attrition"], x["working"])
        self.assertEqual(out["total"]["working"], 4)
        self.assertIsNone(out["depts"]["tanho"]["rate"])


class PeopleTest(unittest.TestCase):
    """Who was working on a day of a month that is over."""

    def setUp(self):
        self.eng = create_engine("sqlite://")
        for t in (TurnoverPerson, TurnoverLeaver):
            t.__table__.create(self.eng)
        self.db = Session(self.eng)

    def tearDown(self):
        self.db.close()
        self.eng.dispose()

    def _person(self, eid, sid, hired=OLD, dismissed=None, status="W"):
        self.db.add(TurnoverPerson(employee_id=eid, staff_id=sid, name=eid, status=status,
                                   hired=hired, dismissed=dismissed, unit_id="2"))

    def _left(self, eid, sid, dismissed, hired=OLD, cancelled=None):
        self.db.add(TurnoverLeaver(key=sid, employee_id=eid, staff_id=sid, name=eid, hired=hired,
                                   dismissed=dismissed, unit_id="2", cancelled_at=cancelled))

    def test_the_last_day_of_a_finished_month(self):
        dec = date(2026, 12, 10)
        self._person("stays", "s1")                                     # no cell: still counted
        self._person("came-later", "s2", hired=dec)
        self._person("left-later", "s3", dismissed=dec, status="D")     # there on 30 November
        self._left("left-later", "s3", dec)
        self._person("back-again", "s5", hired=date(2026, 12, 20))      # left in December, hired again
        self._left("back-again", "s4", dec)
        self._person("left-in-nov", "s6", dismissed=NEW, status="D")
        self._left("left-in-nov", "s6", NEW)
        self._left("undone", "s7", NEW, cancelled=turnover.now_aware())
        self.db.commit()
        roster, leavers = td.people(self.db, M, END)
        self.assertEqual(sorted(p["employee_id"] for p in roster), ["back-again", "left-later", "stays"])
        self.assertEqual([p["employee_id"] for p in leavers], ["left-in-nov"])


class BlockTest(unittest.TestCase):
    def _payload(self, depts):
        months = [{"from": date(2026, 10, 1), "to": date(2026, 10, 31), "partial": False, "ym": "2026-10"},
                  {"from": M, "to": END, "partial": True, "ym": "2026-11"}]
        return reports.compose({
            "months": months, "unit_ids": {1}, "plan": {}, "eff": {}, "sload": {}, "att": {}, "vkinds": {},
            "ontime": {}, "turnover": {}, "depts": depts, "idle": {}, "idle_share": {}, "cost": None,
            "qual": {}, "qual_n": {}, "xav": {}, "vfx_scope": None, "scope": {"units": 1}})

    def _block(self, pay):
        sec = next(s for s in pay["sections"] if s["key"] == "personnel")
        return next((b for b in sec["blocks"] if b["kind"] == "departments"), None)

    def test_a_table_per_month_with_the_total_last(self):
        got = td.count([_p("c1"), _p("4012", NEW)], [], DIVS, turnover.DEFAULT_RULE, M)
        pay = self._payload({"2026-10": None, "2026-11": got})
        b = self._block(pay)
        self.assertEqual([m["ym"] for m in b["months"]], ["2026-11"])
        rows = {r["key"]: r["values"] for r in b["months"][0]["rows"]}
        self.assertEqual(len(rows["working"]), len(b["cols"]) + 1)
        self.assertEqual((rows["working"][0], rows["working"][8], rows["working"][-1]), (1, 1, 2))
        doc = reports.doc_blocks(pay, {"caps": {"personnel.departments": "D", "department": "Bo'lim"}})
        table = next(x for i, x in enumerate(doc) if doc[i - 1].get("text") == "D — 2026-11")
        self.assertEqual(len(table["rows"]), 13)
        self.assertEqual(table["rows"][0][:3], ["Отдел АХО", 0, 1])
        self.assertEqual(table["rows"][-1][0], "Jami")
        self.assertTrue(all(len(r) == len(table["columns"]) for r in table["rows"]))

    def test_no_answer_says_nothing(self):
        for none in ({}, {"2026-11": None}):
            pay = self._payload(none)
            if any(s["key"] == "personnel" for s in pay["sections"]):
                self.assertIsNone(self._block(pay))


class WhoSeesItTest(unittest.TestCase):
    """The departments are the whole company's: a viewer locked to a plant is
    never handed the part an admin filtered to that plant had built."""

    def _key(self, reach):
        from app.routers import reports as rr
        with mock.patch.object(rr, "scoped_manager_ids", side_effect=lambda _db, _p, factory, mids: (
                {1, 2} if factory or mids else reach)), \
                mock.patch.object(rr.bb, "board_units", return_value=[]), \
                mock.patch.object(rr.idle_scope, "viewer_categories", return_value=None), \
                mock.patch.object(rr, "_sees_cost", return_value=True):
            return rr._scope(None, {}, 1, None, [])[2]

    def test_the_reach_is_on_the_key(self):
        self.assertNotEqual(self._key(None), self._key({1, 2}))


if __name__ == "__main__":
    unittest.main()
