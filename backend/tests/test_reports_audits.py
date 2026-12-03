"""«Hisobotlar» — Tasker's, KRU's and the technical audit's averages in
«Asosiy ko'rsatkichlar» (2026-12-03).

`tasker_results.averages` pools the dots «Tasker natijalari» draws over every
department in the scope — one department's figures are the page's own two
averages — reading only what is kept (the stores are mocked here, so no
database is needed). `services/reports.compose` only folds: the three land in
Key figures alone, in %, averages whose change is never withheld.
"""
import unittest
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from unittest import mock

from app.services import panel_audits, reports, tasker_results
from app.services.turnover import code_key
from app.services.verifix import TZ

NOV = date(2026, 11, 1)


def _cell(cid, code, shift, unit):
    return {"id": cid, "code": code, "shift": shift, "unit_id": unit, "unit": f"U{unit}", "factory_id": 1}


DEPTS = [
    # A: one shift-1 cell → its cards are read for shift 1 alone.
    {"id": "A", "name": "A", "cells": [_cell(1, "7416", 1, 10)]},
    # B: a cell on each shift → both shifts, a day the mean of the two.
    {"id": "B", "name": "B", "cells": [_cell(2, "9422", 1, 10), _cell(3, "9122", 2, 20)]},
]
SCORES = {
    "A": {"1": {"2026-11-03": 90.0, "2026-11-04": 80.0}, "2": {"2026-11-03": 10.0}},
    "B": {"1": {"2026-11-03": 100.0}, "2": {"2026-11-03": 80.0, "2026-11-05": 70.0}},
}
CMAP = {code_key(c): {"id": i, "code": c} for i, c in ((1, "7416"), (2, "9422"), (3, "9122"))}


def _audit(i, day, workshop, rating):
    return SimpleNamespace(id=i, day=day, workshop=workshop, workshop_id=None, rating=rating)


KRU_ROWS = [
    _audit(1, date(2026, 11, 6), "7416 - Фасовка", 95.0),
    _audit(2, date(2026, 11, 6), "9422 - Фасовка самса", 90.0),
    _audit(3, date(2026, 11, 6), "9122 - Цех", 70.0),
    _audit(4, date(2026, 11, 9), "Морозильник (кру)", 50.0),   # a room on no cell: nobody's
]


class AveragesTest(unittest.TestCase):
    def run_avg(self, depts=DEPTS, rec="kept", slot=True, shift=None, unit_ids=None):
        db = mock.Mock()
        kept = None if rec is None else {"scores": SCORES, "at": datetime(2026, 12, 3, tzinfo=TZ)}
        with mock.patch.object(tasker_results, "departments", return_value=depts) as dep, \
                mock.patch.object(tasker_results, "_load", return_value=kept), \
                mock.patch.object(tasker_results, "_behind") as behind, \
                mock.patch.object(tasker_results, "_kru_behind") as kru_behind, \
                mock.patch.object(panel_audits, "days_of",
                                  return_value=({"days_at": "x"}, KRU_ROWS) if slot else (None, [])), \
                mock.patch.object(panel_audits, "configured",
                                  return_value={"configured": True, "refused": False, "readable": True}), \
                mock.patch.object(panel_audits, "_cmap", return_value=CMAP):
            out = tasker_results.averages(db, NOV, unit_ids, shift)
        return out, behind, kru_behind, dep

    def test_every_departments_dots_pooled(self):
        out, behind, kru_behind, _ = self.run_avg()
        # A (shift 1): 90, 80 · B (both): 03 = mean(100, 80) = 90, 05 = 70.
        self.assertEqual(out["tasker"], round((90 + 80 + 90 + 70) / 4, 1))
        self.assertEqual(out["tasker_days"], 4)
        # KRU on 6 Nov: A's 7416 = 95 · B = mean(shift 1: 90, shift 2: 70) = 80.
        self.assertEqual(out["kru"], 87.5)
        self.assertEqual(out["kru_days"], 2)
        self.assertEqual(out["departments"], 2)
        behind.assert_not_called()          # a closed month, kept: no read
        kru_behind.assert_not_called()

    def test_one_department_is_the_pages_own_average(self):
        out, *_ = self.run_avg(depts=[DEPTS[1]])
        page = tasker_results.combine(SCORES["B"], {1, 2})
        self.assertEqual(out["tasker"], round(sum(page.values()) / len(page), 1))

    def test_a_shift_pick_reads_that_shift_alone(self):
        out, *_ = self.run_avg(shift=2)
        # A has no shift-2 cell: out. B's shift-2 cell: 80, 70.
        self.assertEqual(out["departments"], 1)
        self.assertEqual(out["tasker"], 75.0)
        self.assertEqual(out["kru"], 70.0)

    def test_the_scope_reaches_departments_by_their_units(self):
        _out, _b, _k, dep = self.run_avg(unit_ids=[10])
        self.assertEqual(dep.call_args.args[1], [10])

    def test_nothing_kept_is_no_answer_and_read_behind(self):
        out, behind, kru_behind, _ = self.run_avg(rec=None, slot=False)
        self.assertIsNone(out["tasker"])
        self.assertIsNone(out["kru"])
        behind.assert_called_once_with(NOV)
        kru_behind.assert_called_once_with(NOV)

    def test_no_department_in_scope(self):
        out, *_ = self.run_avg(depts=[])
        self.assertEqual((out["tasker"], out["kru"], out["departments"]), (None, None, 0))

    def test_a_month_ahead_reads_nothing(self):
        db = mock.Mock()
        ahead = (datetime.now(TZ).date().replace(day=1) + timedelta(days=40)).replace(day=1)
        with mock.patch.object(tasker_results, "departments") as dep:
            out = tasker_results.averages(db, ahead)
        dep.assert_not_called()
        self.assertIsNone(out["tasker"])

    def test_a_failure_costs_that_figure_only(self):
        db = mock.Mock()
        with mock.patch.object(tasker_results, "departments", return_value=DEPTS), \
                mock.patch.object(tasker_results, "_load", side_effect=RuntimeError("store")), \
                mock.patch.object(panel_audits, "days_of", return_value=({"days_at": "x"}, KRU_ROWS)), \
                mock.patch.object(panel_audits, "_cmap", return_value=CMAP):
            out = tasker_results.averages(db, NOV)
        self.assertIsNone(out["tasker"])
        self.assertEqual(out["kru"], 87.5)


def _months(partial: bool) -> list[dict]:
    return [
        {"from": date(2026, 10, 1), "to": date(2026, 10, 31), "end": date(2026, 10, 31),
         "partial": False, "ym": "2026-10"},
        {"from": NOV, "to": date(2026, 11, 20 if partial else 30),
         "end": date(2026, 11, 30), "partial": partial, "ym": "2026-11"},
    ]


def _compose(audits, partial=True) -> dict:
    return reports.compose({
        "months": _months(partial), "unit_ids": {1},
        "plan": {}, "eff": {}, "sload": {}, "att": {}, "vkinds": {}, "ontime": {},
        "arc": {}, "kpi": {}, "turnover": {}, "idle": {}, "idle_share": {}, "cost": None,
        "qual": {}, "qual_n": {}, "xav": {}, "vfx_scope": None,
        **({} if audits is None else {"audits": audits}),
        "scope": {"units": 1},
    })


def _rows(out: dict, section: str) -> dict:
    sec = next(s for s in out["sections"] if s["key"] == section)
    return {r["key"]: r for b in sec["blocks"] for r in b["rows"]}


class ComposeTest(unittest.TestCase):
    AUD = {"2026-10": {"tasker": 96.4, "kru": 88.1, "tech": 91.25},
           "2026-11": {"tasker": 97.0, "kru": None, "tech": 92.5}}

    def test_three_rows_in_key_figures_in_order_after_the_kpi(self):
        rows = _rows(_compose(self.AUD), "figures")
        keys = list(rows)
        i = keys.index("kpi.avgTotal")
        self.assertEqual(keys[i:i + 4], ["kpi.avgTotal", "audit.tasker", "audit.kru", "audit.tech"])
        self.assertEqual(rows["audit.tasker"]["values"], [96.4, 97.0])
        self.assertEqual(rows["audit.kru"]["values"], [88.1, None])
        self.assertEqual(rows["audit.tech"]["fmt"], "pct")
        self.assertEqual(rows["audit.tech"]["section"], "audit")

    def test_their_change_is_kept_while_the_month_runs(self):
        rows = _rows(_compose(self.AUD, partial=True), "figures")
        self.assertEqual(rows["audit.tasker"]["delta"], 0.6)
        self.assertEqual(rows["audit.tech"]["delta"], 1.2)
        self.assertNotIn("no_delta", rows["audit.tech"])
        self.assertIsNone(rows["audit.kru"]["delta"])     # no November figure: no change

    def test_not_in_the_summary_nor_a_section(self):
        out = _compose(self.AUD)
        self.assertFalse(any(k.startswith("audit.") for k in _rows(out, "summary")))
        self.assertNotIn("audit", [s["key"] for s in out["sections"]])

    def test_no_input_prints_dashes(self):
        rows = _rows(_compose(None), "figures")
        self.assertEqual(rows["audit.kru"]["values"], [None, None])


if __name__ == "__main__":
    unittest.main()
