"""«Reja bajarilishi» «Mahsulotlar» — a row's quantities count in its line's
«O'lchov birligi» (`plan_fulfillment.row_unit`) — no database.

    ./venv/bin/python -m unittest tests.test_plan_units
"""
import unittest
from datetime import date
from types import SimpleNamespace
from unittest import mock

from app.services import plan_fulfillment as pf


def L(name, uom=None, code="F1"):
    return SimpleNamespace(name=name, sap_code=code, uom=uom, wc_group=None)


D1, D2, D3 = date(2026, 11, 20), date(2026, 11, 21), date(2026, 11, 22)


def build(recs):
    """`build` over hand-made line-days: (day, line, plan qty, fact qty) of one
    unit at work centre A1, a minute per piece."""
    def facts(_db, _mids, _lo, _hi, emit):
        for d, line, qp, qa in recs:
            emit(1, line, "A1", line.sap_code, "", d, qp, qa, float(qp), float(qa))

    unit = SimpleNamespace(id=1, name="Brigadir", shift=1, factory_id=1)
    with mock.patch.object(pf.zagruzka_source, "line_facts", facts), \
         mock.patch.object(pf.zagruzka_source, "by_wc_on", lambda *_a: (lambda _d: {})), \
         mock.patch.object(pf.idle_source, "cells_with_moved", lambda _db, cur, *_a: cur):
        return pf.build(None, [unit], D1, D3, cells=[], leader_names={}, compare=False)


class RowUnitTest(unittest.TestCase):
    def test_rule(self):
        self.assertEqual(pf.row_unit({"kg"}, "kg"), "kg")
        self.assertEqual(pf.row_unit({"kg"}, None), "kg")          # unstated joins the one
        self.assertEqual(pf.row_unit({"kg", "dona"}, "dona"), "dona")
        self.assertIsNone(pf.row_unit({"kg", "dona"}, None))       # never guessed
        self.assertIsNone(pf.row_unit(set(), None))
        self.assertIsNone(pf.row_unit(None, None))

    def test_unstated_days_join_the_stated_unit(self):
        # the brigadir stated «kg» on the 22nd; the 20th and 21st said nothing
        out = build([(D1, L("Xamir"), 10, 8), (D2, L("Xamir"), 10, 10),
                     (D3, L("Xamir", "kg"), 10, 5)])
        rows = out["products"]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["uom"], "kg")
        self.assertEqual((rows[0]["plan_qty"], rows[0]["actual_qty"], rows[0]["short_qty"]),
                         (30, 23, 7))

    def test_two_units_are_never_added(self):
        out = build([(D1, L("Tort", "kg"), 10, 8), (D2, L("Tort", "dona"), 4, 4),
                     (D3, L("Tort"), 6, 6)])
        by = {r.get("uom"): r for r in out["products"]}
        self.assertEqual(set(by), {"kg", "dona", None})
        self.assertEqual(by["kg"]["plan_qty"], 10)
        self.assertEqual(by["dona"]["plan_qty"], 4)
        self.assertEqual(by[None]["plan_qty"], 6)
        self.assertNotIn("uom", by[None])
        # the minutes are untouched: the unit's total is every line's
        self.assertEqual(out["totals"]["plan"], 20)
        self.assertEqual(out["totals"]["actual"], 18)

    def test_no_unit_anywhere(self):
        out = build([(D1, L("Krem"), 5, 5)])
        self.assertNotIn("uom", out["products"][0])


if __name__ == "__main__":
    unittest.main()
