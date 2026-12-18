"""F00002329 at A2751 (2026-12-18, the operator, Talipova Mamura's unit): each
catalog line reads its own step, never the pair's total — `pp_calc.OWN_STEP_PAIRS`,
`faza_quantities(rows, day)`, `line_sap`."""
from __future__ import annotations

import unittest
from datetime import date

from app.services.pp_calc import faza_quantities, line_sap, ops_for_day

D18 = date(2026, 12, 18)
SKU = {"1872172": "F00002329", "1870796": "F00002329"}
DUE = {"1872172": date(2026, 12, 19), "1870796": D18}


def _ops():
    # the 18.12 фаза file at A2751 (A0081 / A1872 steps left out)
    return [
        {"order": "1870796", "op": "0060", "wc": "A2751", "plan": 40, "date": "2026-12-18"},
        {"order": "1872172", "op": "0040", "wc": "A2751", "plan": 30, "date": "2026-12-18"},
    ]


def _fold(day, ops=None):
    kept, _ = ops_for_day(ops or _ops(), DUE, day, SKU)
    return faza_quantities([(SKU[o["order"]], o["wc"], o["order"], o["plan"], 0.0, o["op"],
                             o.get("split")) for o in kept], day)


class OwnStepPairs(unittest.TestCase):
    def test_each_phase_line_reads_its_own_step(self):
        q = _fold(D18)[("F00002329", "A2751")]
        pair = {"sap_plan": q["plan_qty"], "sap_actual": q["actual_qty"], "by_op": q["by_op"]}
        self.assertEqual(line_sap(pair, "0040", "F00002329", "A2751", D18)["sap_plan"], 30)
        self.assertEqual(line_sap(pair, "0060", "F00002329", "A2751", D18)["sap_plan"], 40)
        # a line naming no single step still reads the total
        self.assertEqual(line_sap(pair, None, "F00002329", "A2751", D18)["sap_plan"], 70)

    def test_a_step_with_no_operation_that_day_reads_zero(self):
        ops = [o for o in _ops() if o["op"] == "0040"]
        q = _fold(D18, ops)[("F00002329", "A2751")]
        pair = {"sap_plan": q["plan_qty"], "sap_actual": 0.0, "by_op": q["by_op"]}
        self.assertEqual(line_sap(pair, "0060", "F00002329", "A2751", D18)["sap_plan"], 0)
        self.assertEqual(line_sap(pair, "0040", "F00002329", "A2751", D18)["sap_plan"], 30)

    def test_before_its_first_day_and_other_pairs_are_untouched(self):
        self.assertNotIn("by_op", _fold(date(2026, 12, 13)).get(("F00002329", "A2751"), {}))
        other = faza_quantities([("F00000297", "A2751", "1", 50, 0.0, "0040", None)], D18)
        self.assertNotIn("by_op", other[("F00000297", "A2751")])


if __name__ == "__main__":
    unittest.main()
