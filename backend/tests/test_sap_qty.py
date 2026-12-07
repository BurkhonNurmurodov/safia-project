"""«ПЛАН/ФАКТ из SAP» (`services/sap_qty`, 2026-12-07): on a switched-on
unit-day a SAP-coded line's ПЛАН/ФАКТ are the file's numbers and nothing typed;
a code-less line stays typed; days outside the era read as before. The page
(`compute_dashboard`) and the загрузка loop (`_line_minutes`) answer alike.

    ./venv/bin/python -m unittest tests.test_sap_qty
"""
from __future__ import annotations

import unittest
from datetime import date
from types import SimpleNamespace as NS

from app.services import sap_qty
from app.services.pp_calc import compute_dashboard, daily_key, line_minutes

WC = "A1434"
D = date(2026, 12, 7)


def _row(code, plan, actual, po=None, ao=None):
    return NS(sap_code=code, plan_qty=plan, actual_qty=actual,
              plan_override=po, actual_override=ao)


class Eras(unittest.TestCase):
    def test_parse_and_on_day(self):
        e = sap_qty._parse('{"7": [["2026-12-07", null]], "9": [["2026-12-01", "2026-12-03"]],'
                           ' "x": [], "11": [["bad", null]]}')
        self.assertEqual(set(e), {7, 9})
        self.assertTrue(sap_qty.on_day(e, 7, D))
        self.assertFalse(sap_qty.on_day(e, 7, date(2026, 12, 6)))
        self.assertTrue(sap_qty.on_day(e, 9, date(2026, 12, 3)))
        self.assertFalse(sap_qty.on_day(e, 9, date(2026, 12, 4)))
        self.assertTrue(sap_qty.is_on(e, 7))
        self.assertFalse(sap_qty.is_on(e, 9))
        self.assertEqual(sap_qty.since(e, 7), D)
        self.assertFalse(sap_qty.on_day(e, None, D))


class SharedRow(unittest.TestCase):
    def test_sap_day_reads_snapshot_flagged(self):
        self.assertEqual(sap_qty.shared_row(_row("F1", 240, 10, po=999, ao=5), True),
                         (240.0, 10.0, True, True))

    def test_codeless_line_stays_typed(self):
        key = daily_key(None, "Донат")
        self.assertEqual(sap_qty.shared_row(_row(key, 0, 0, po=30), True),
                         (30.0, 0.0, True, False))
        self.assertTrue(sap_qty.typed_counts(True, key))
        self.assertFalse(sap_qty.typed_counts(True, "F1"))
        self.assertTrue(sap_qty.typed_counts(False, "F1"))

    def test_other_day_unchanged(self):
        self.assertEqual(sap_qty.shared_row(_row("F1", 240, 10, po=999), False),
                         (999.0, 10.0, True, False))


class LineMinutes(unittest.TestCase):
    def test_sap_line_counts_past_the_typed_only_floor(self):
        # 60 s per piece → minutes = qty. A typed per-line value is dropped by
        # the reader (typed_counts) before the loop sees it.
        lbk = {(WC, "F1"): [("F1#1", 60.0)]}
        shared = {(WC, "F1", D): sap_qty.shared_row(_row("F1", 240, 12, po=5), True)}
        pm, am = line_minutes(lbk, shared, {}, 60.0, sap_off={(WC, "F1", "F1#1")})
        self.assertEqual(pm[(WC, D)], 240.0)
        self.assertEqual(am[(WC, D)], 12.0)


def _dash(sap_qty_on):
    local = daily_key(None, "Донат")
    products = [
        {"id": 1, "sap_code": "F1", "name": "Торт", "work_center": WC, "labor_time": 60,
         "sort_order": 0, "auto_fill": True, "line_key": "a"},
        {"id": 2, "sap_code": "F2", "name": "Пирог", "work_center": WC, "labor_time": 60,
         "sort_order": 1, "auto_fill": False, "line_key": "b"},
        {"id": 3, "sap_code": None, "name": "Донат", "work_center": WC, "labor_time": 60,
         "sort_order": 2, "auto_fill": True, "line_key": "c"},
    ]
    quantities = {
        ("F1", WC): {"plan_qty": 999, "actual_qty": 0, "plan_overridden": True,
                     "actual_overridden": False, "sap_plan": 240, "sap_actual": 30},
        (local, WC): {"plan_qty": 50, "actual_qty": 0, "plan_overridden": True,
                      "actual_overridden": False, "sap_plan": 0, "sap_actual": 0},
    }
    line_overrides = {("F1", WC, "a"): {"plan": 7, "actual": 3}}
    return compute_dashboard(
        products=products, quantities=quantities,
        work_centers=[{"code": WC, "shtatka": 4, "capacity": None, "sort_order": 0}],
        line_overrides=line_overrides, typed_only=True, sap_qty=sap_qty_on)


class Dashboard(unittest.TestCase):
    def test_on(self):
        rows = {r["id"]: r for r in _dash(True)["rows"]}
        self.assertEqual((rows[1]["plan_qty"], rows[1]["actual_qty"]), (240.0, 30.0))
        self.assertTrue(rows[1]["sap_locked"])
        self.assertFalse(rows[1]["plan_overridden"])
        # no SAP row → 0, still locked
        self.assertEqual((rows[2]["plan_qty"], rows[2]["actual_qty"]), (0.0, 0.0))
        self.assertTrue(rows[2]["sap_locked"])
        # code-less → typed, editable
        self.assertEqual(rows[3]["plan_qty"], 50.0)
        self.assertFalse(rows[3]["sap_locked"])
        self.assertTrue(rows[3]["plan_overridden"])

    def test_off_unchanged(self):
        rows = {r["id"]: r for r in _dash(False)["rows"]}
        self.assertEqual((rows[1]["plan_qty"], rows[1]["actual_qty"]), (7.0, 3.0))
        self.assertFalse(rows[1]["sap_locked"])
        self.assertEqual(rows[2]["plan_qty"], 0.0)


if __name__ == "__main__":
    unittest.main()
