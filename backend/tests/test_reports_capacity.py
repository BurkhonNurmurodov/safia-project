"""«Hisobotlar» — the capacity ratio (2026-12-23): actual hours worked ÷ hours
budgeted. `brigadir_board.capacity` gives the two halves per unit (the Verifix
minutes × 0.9, the plan's minutes), `routers/reports._merge` puts two months
built apart together, `services/reports.compose` pools and prints them."""
import unittest
from datetime import date
from types import SimpleNamespace

from app.routers import reports as rr
from app.services import brigadir_board as bb
from app.services import reports

OCT = {"from": date(2026, 10, 1), "to": date(2026, 10, 31), "end": date(2026, 10, 31),
       "partial": False, "ym": "2026-10"}
NOV = {"from": date(2026, 11, 1), "to": date(2026, 11, 20), "end": date(2026, 11, 30),
       "partial": True, "ym": "2026-11"}


def _day(unit, day, raw_min, plan, **over):
    """A unit-day; `raw_min` = whole clocked minutes (the payload keeps × 0.85)."""
    return SimpleNamespace(**{"manager_id": unit, "date": day, "verifix_labor": raw_min * 0.85,
                              "prod_plan": plan, "prod_actual": 0, "official_hc": 0, **over})


def _compose(capacity) -> dict:
    return reports.compose({
        "months": [OCT, NOV], "unit_ids": {1, 2},
        "plan": {}, "eff": {}, "sload": {}, "att": {}, "vkinds": {}, "ontime": {},
        "turnover": {}, "idle": {}, "idle_share": {}, "cost": None,
        "qual": {}, "qual_n": {}, "xav": {}, "vfx_scope": None,
        **({} if capacity is None else {"capacity": capacity}),
        "scope": {"units": 2},
    })


def _rows(out: dict, section: str, block: str) -> list[dict]:
    sec = next(s for s in out["sections"] if s["key"] == section)
    return next(b for b in sec["blocks"] if b["key"] == block)["rows"]


class HalvesTest(unittest.TestCase):
    def test_worked_minutes_enter_at_the_productive_share(self):
        # The explained example: 25 people × 480 min against a 10,000 min plan.
        got = bb.capacity([_day(1, "05.10.2026", 12_000, 10_000)], {1}, [OCT])
        self.assertAlmostEqual(got[1]["worked"][0], 10_800)
        self.assertEqual(got[1]["plan"], [10_000])

    def test_a_day_with_one_half_is_not_counted(self):
        got = bb.capacity([
            _day(1, "05.10.2026", 1_000, 900),
            _day(1, "06.10.2026", 1_000, 0),       # nobody planned
            _day(1, "07.10.2026", 0, 900),         # no attendance
            _day(1, "05.09.2026", 1_000, 900),     # outside the month
            _day(9, "05.10.2026", 1_000, 900),     # outside the scope
        ], {1}, [OCT])
        self.assertEqual(set(got), {1})
        self.assertAlmostEqual(got[1]["worked"][0], 900)
        self.assertEqual(got[1]["plan"], [900])


class ReportTest(unittest.TestCase):
    def test_two_months_are_merged_and_pooled(self):
        ids = {1, 2}
        parts = [
            {"capacity": bb.capacity([_day(1, "05.10.2026", 12_000, 10_000)], ids, [OCT])},
            # Pooled: (900 + 9,000) ÷ (500 + 10,500) = 90 %, not the mean of 180 and 86.
            {"capacity": bb.capacity([_day(1, "05.11.2026", 1_000, 500),
                                      _day(2, "05.11.2026", 10_000, 10_500)], ids, [NOV])},
        ]
        out = _compose(rr._merge([{"cost": None, **p} for p in parts])["capacity"])
        for section, block, key in (("summary", "headline", "production.capacity"),
                                    ("production", "volume", "capacity"),
                                    ("figures", "all", "production.capacity")):
            row = next(r for r in _rows(out, section, block) if r["key"] == key)
            self.assertEqual(row["values"], [108, 90])
            self.assertEqual(row["fmt"], "pct")
            # A rate: the running month keeps its change.
            self.assertEqual(row["delta"], -18)

    def test_it_stands_right_after_efficiency(self):
        keys = [r["key"] for r in _rows(_compose({}), "summary", "headline")]
        self.assertEqual(keys[keys.index("production.eff") + 1], "production.capacity")

    def test_no_answer_stays_none(self):
        row = next(r for r in _rows(_compose(None), "summary", "headline")
                   if r["key"] == "production.capacity")
        self.assertEqual(row["values"], [None, None])


if __name__ == "__main__":
    unittest.main()
