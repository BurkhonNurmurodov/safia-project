"""«ПЛАН из SAP» (`services/sap_qty`, 2026-12-07): on a switched-on unit-day a
SAP-coded line's ПЛАН is the file's number and never typed, its ФАКТ typed;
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
                         (240.0, 5.0, True, True))
        self.assertEqual(sap_qty.shared_row(_row("F1", 240, 10, po=999), True),
                         (240.0, 10.0, True, False))

    def test_codeless_line_stays_typed(self):
        key = daily_key(None, "Донат")
        self.assertEqual(sap_qty.shared_row(_row(key, 0, 0, po=30), True),
                         (30.0, 0.0, True, False))
        self.assertEqual(sap_qty.line_row(True, key, 3, 4), (3.0, 4.0))
        self.assertEqual(sap_qty.line_row(True, "F1", 3, 4), (None, 4.0))
        self.assertEqual(sap_qty.line_row(False, "F1", 3, None), (3.0, None))

    def test_other_day_unchanged(self):
        self.assertEqual(sap_qty.shared_row(_row("F1", 240, 10, po=999), False),
                         (999.0, 10.0, True, False))


class LineMinutes(unittest.TestCase):
    def test_sap_plan_counts_past_the_typed_only_floor(self):
        # 60 s per piece → minutes = qty. The per-line typed ПЛАН is dropped by
        # the reader (line_row), the typed ФАКТ counts.
        lbk = {(WC, "F1"): [("F1#1", 60.0)]}
        shared = {(WC, "F1", D): sap_qty.shared_row(_row("F1", 240, 12, po=5), True)}
        per_line = {(WC, "F1", D, "F1#1"): sap_qty.line_row(True, "F1", 7, 9)}
        pm, am = line_minutes(lbk, shared, per_line, 60.0, sap_off={(WC, "F1", "F1#1")})
        self.assertEqual(pm[(WC, D)], 240.0)
        self.assertEqual(am[(WC, D)], 9.0)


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
        # ПЛАН = SAP reja; ФАКТ = the typed per-line 3, not SAP fakt 30
        self.assertEqual((rows[1]["plan_qty"], rows[1]["actual_qty"]), (240.0, 3.0))
        self.assertTrue(rows[1]["sap_locked"])
        self.assertFalse(rows[1]["plan_overridden"])
        self.assertTrue(rows[1]["actual_overridden"])
        # no SAP row → ПЛАН 0, still locked; nothing typed → ФАКТ 0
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


# ── One line switched on «Manba» (2026-12-15) ─────────────────────────────

class Switch(unittest.TestCase):
    def test_on_off_from_today(self):
        t = date(2026, 12, 15)
        on = sap_qty._switch([], True, t)
        self.assertEqual(on, [(t, None)])
        self.assertIsNone(sap_qty._switch(on, True, t))          # already on
        self.assertEqual(sap_qty._switch(on, False, t), [])      # opened today → gone
        later = sap_qty._switch(on, False, date(2026, 12, 18))
        self.assertEqual(later, [(t, date(2026, 12, 17))])      # past days kept
        self.assertIsNone(sap_qty._switch(later, False, date(2026, 12, 19)))


class LineEras(unittest.TestCase):
    def test_parse_and_lines_on_day(self):
        raw = ('{"7": {"A1\\tF1\\tx#0": [["2026-12-15", null]], "bad": [["2026-12-15", null]],'
               ' "A1\\tF2\\ty#0": [["2026-12-01", "2026-12-02"]]}}')
        db = NS(info={}, get=lambda _cls, _k: NS(value=raw))
        le = sap_qty.line_eras(db)
        self.assertEqual(set(le[7]), {("A1", "F1", "x#0"), ("A1", "F2", "y#0")})
        self.assertEqual(sap_qty.lines_on_day(le, 7, date(2026, 12, 15)), {("F1", "A1", "x#0")})
        self.assertEqual(sap_qty.lines_on_day(le, 7, date(2026, 12, 2)), {("F2", "A1", "y#0")})
        self.assertEqual(sap_qty.lines_on_day(le, 8, date(2026, 12, 15)), set())


def _prod(pid, code, name, op=None, so=0):
    return NS(id=pid, sap_code=code, name=name, work_center=WC, op=op,
              labor_time=60, active=True, sort_order=so, auto_fill=True)


class ApplyLines(unittest.TestCase):
    def test_switched_line_reads_its_sap_plan(self):
        prods = [_prod(1, "F1", "Торт", so=0), _prod(2, "F1", "Торт фасовка", so=1)]
        from app.services.pp_calc import line_keys
        k = line_keys(prods)
        on = {(WC, "F1", k[1]): [(D, None)]}
        snap = {(WC, "F1", D): (240, None), (WC, "F1", date(2026, 12, 6)): (100, None)}
        per_line = {(WC, "F1", D, k[1]): (7.0, 3.0), (WC, "F1", D, k[2]): (5.0, None)}
        out = sap_qty.apply_lines(on, prods, per_line, snap)
        self.assertIsNot(out, per_line)
        self.assertEqual(out[(WC, "F1", D, k[1])], (240.0, 3.0))   # SAP ПЛАН, typed ФАКТ
        self.assertEqual(out[(WC, "F1", D, k[2])], (5.0, None))    # the other line typed
        self.assertNotIn((WC, "F1", date(2026, 12, 6), k[1]), out)  # before the era
        self.assertEqual(per_line[(WC, "F1", D, k[1])], (7.0, 3.0))  # caller's untouched
        # no file row that day → ПЛАН 0, the typed one passed over
        out2 = sap_qty.apply_lines(on, prods, per_line, {})
        self.assertEqual(out2[(WC, "F1", D, k[1])], (0.0, 3.0))
        # nothing switched → the same dict back
        self.assertIs(sap_qty.apply_lines({}, prods, per_line, snap), per_line)

    def test_codeless_line_never_switched(self):
        key = daily_key(None, "Донат")
        prods = [_prod(1, None, "Донат")]
        from app.services.pp_calc import line_keys
        lk = line_keys(prods)[1]
        per_line = {(WC, key, D, lk): (30.0, None)}
        out = sap_qty.apply_lines({(WC, key, lk): [(D, None)]}, prods, per_line, {})
        self.assertIs(out, per_line)


class DashboardLine(unittest.TestCase):
    def test_one_line_switched(self):
        local = daily_key(None, "Донат")
        products = [
            {"id": 1, "sap_code": "F1", "name": "Торт", "work_center": WC, "labor_time": 60,
             "sort_order": 0, "auto_fill": True, "line_key": "a"},
            {"id": 2, "sap_code": "F2", "name": "Пирог", "work_center": WC, "labor_time": 60,
             "sort_order": 1, "auto_fill": True, "line_key": "b"},
        ]
        quantities = {
            ("F1", WC): {"plan_qty": 999, "actual_qty": 0, "plan_overridden": True,
                         "actual_overridden": False, "sap_plan": 240, "sap_actual": 30},
            ("F2", WC): {"plan_qty": 80, "actual_qty": 0, "plan_overridden": True,
                         "actual_overridden": False, "sap_plan": 60, "sap_actual": 0},
        }
        rows = {r["id"]: r for r in compute_dashboard(
            products=products, quantities=quantities,
            work_centers=[{"code": WC, "shtatka": 4, "capacity": None, "sort_order": 0}],
            line_overrides={("F1", WC, "a"): {"plan": 7, "actual": 3}},
            typed_only=True, sap_lines={("F1", WC, "a")})["rows"]}
        self.assertEqual((rows[1]["plan_qty"], rows[1]["actual_qty"]), (240.0, 3.0))
        self.assertTrue(rows[1]["sap_locked"] and rows[1]["sap_line"])
        self.assertEqual(rows[2]["plan_qty"], 80.0)
        self.assertFalse(rows[2]["sap_locked"] or rows[2]["sap_line"])
        self.assertTrue(rows[2]["plan_overridden"])
        del local


if __name__ == "__main__":
    unittest.main()
