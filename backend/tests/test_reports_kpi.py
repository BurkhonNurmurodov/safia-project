"""«Hisobotlar» — the leaders' average KPI in «Asosiy ko'rsatkichlar»
(2026-12-03).

Two halves, neither needing a database. `leaders_kpi.avg_in` is the board's
own «O'rtacha jami» over the rows a scope shows — the `totals.avg_total` a
board built for that scope prints. `services/reports.compose` only folds: the
figure it is handed lands in Key figures alone as `kpi.avgTotal`, two decimals,
an average whose change is never withheld while the month runs.
"""
import unittest
from datetime import date

from app.services import leaders_kpi, reports


def _row(total, factory=1, shift=1, unit=10, owner=100):
    return {"total": total, "factory_id": factory, "shift": shift,
            "manager_id": unit, "owner_id": owner}


class AvgInTest(unittest.TestCase):
    FULL = {"state": "ended", "rows": [
        _row(4.5, factory=1, shift=1, unit=10, owner=1),
        _row(3.0, factory=1, shift=2, unit=11, owner=2),
        _row(2.25, factory=2, shift=1, unit=20, owner=3),
    ]}

    def test_the_whole_board(self):
        self.assertEqual(leaders_kpi.avg_in(self.FULL, {}), round((4.5 + 3.0 + 2.25) / 3, 2))
        self.assertEqual(leaders_kpi.avg_in(self.FULL), leaders_kpi.avg_in(self.FULL, {}))

    def test_a_scope_averages_only_the_rows_it_shows(self):
        self.assertEqual(leaders_kpi.avg_in(self.FULL, {"factory": 1}), 3.75)
        self.assertEqual(leaders_kpi.avg_in(self.FULL, {"factory": 1, "shift": 2}), 3.0)
        self.assertEqual(leaders_kpi.avg_in(self.FULL, {"managers": {10, 20}}), 3.38)

    def test_it_is_the_figure_a_scoped_board_prints(self):
        scope = {"factory": 1, "shift": None, "managers": set()}
        rows = [dict(r) for r in self.FULL["rows"] if leaders_kpi._scope_ok(r, scope)]
        self.assertEqual(leaders_kpi.avg_in(self.FULL, scope),
                         leaders_kpi.totals_of(rows)["avg_total"])

    def test_no_rows_is_no_answer_never_zero(self):
        self.assertIsNone(leaders_kpi.avg_in(self.FULL, {"managers": {999}}))
        self.assertIsNone(leaders_kpi.avg_in({"state": "before", "rows": []}, {}))
        self.assertIsNone(leaders_kpi.avg_in({"state": "future"}, {}))
        self.assertIsNone(leaders_kpi.avg_in(None, {}))


def _months(partial: bool) -> list[dict]:
    return [
        {"from": date(2026, 10, 1), "to": date(2026, 10, 31), "end": date(2026, 10, 31),
         "partial": False, "ym": "2026-10"},
        {"from": date(2026, 11, 1), "to": date(2026, 11, 20 if partial else 30),
         "end": date(2026, 11, 30), "partial": partial, "ym": "2026-11"},
    ]


def _compose(kpi, partial=True) -> dict:
    return reports.compose({
        "months": _months(partial), "unit_ids": {1},
        "plan": {}, "eff": {}, "sload": {}, "att": {}, "vkinds": {}, "ontime": {},
        "arc": {}, "turnover": {}, "idle": {}, "idle_share": {}, "cost": None,
        "qual": {}, "qual_n": {}, "xav": {}, "vfx_scope": None,
        **({} if kpi is None else {"kpi": kpi}),
        "scope": {"units": 1},
    })


def _find(out: dict, section: str, block: str):
    sec = next(s for s in out["sections"] if s["key"] == section)
    blk = next(b for b in sec["blocks"] if b["key"] == block)
    return next((r for r in blk["rows"] if r["key"] == "kpi.avgTotal"), None)


class ComposeTest(unittest.TestCase):
    def test_the_figure_is_in_key_figures(self):
        r = _find(_compose({"2026-10": 3.71, "2026-11": 3.84}), "figures", "all")
        self.assertEqual(r["values"], [3.71, 3.84])
        self.assertEqual(r["section"], "kpi")
        self.assertEqual(r["fmt"], "num2")

    def test_its_change_is_in_hundredths_and_kept_while_the_month_runs(self):
        r = _find(_compose({"2026-10": 3.71, "2026-11": 3.84}, partial=True), "figures", "all")
        self.assertEqual(r["delta"], 0.13)
        self.assertNotIn("no_delta", r)

    def test_it_is_not_in_the_summary_nor_a_section(self):
        out = _compose({"2026-10": 3.71, "2026-11": 3.84})
        self.assertIsNone(_find(out, "summary", "headline"))
        self.assertNotIn("kpi", [s["key"] for s in out["sections"]])

    def test_no_answer_prints_dash_not_zero(self):
        r = _find(_compose({"2026-11": 3.84}), "figures", "all")
        self.assertEqual(r["values"], [None, 3.84])
        self.assertIsNone(r["delta"])
        r = _find(_compose(None), "figures", "all")
        self.assertEqual(r["values"], [None, None])

    def test_other_figures_keep_one_decimal_changes(self):
        out = reports.compose({
            "months": _months(False), "unit_ids": {1},
            "plan": {}, "eff": {}, "sload": {}, "att": {}, "vkinds": {},
            "ontime": {"2026-10": 80.0, "2026-11": 88.24}, "arc": {},
            "turnover": {}, "idle": {}, "idle_share": {}, "cost": None,
            "qual": {}, "qual_n": {}, "xav": {}, "vfx_scope": None, "scope": {"units": 1},
        })
        sec = next(s for s in out["sections"] if s["key"] == "summary")
        r = next(r for b in sec["blocks"] for r in b["rows"] if r["key"] == "ontime.pct")
        self.assertEqual(r["delta"], 8.2)


if __name__ == "__main__":
    unittest.main()
