"""S00001436 passes A1231 twice (2026-12-07, the operator, Artikova Masuda's
unit): step 0040 counts the day BEFORE its order finishes, step 0060 on the
finish day, and each catalog line reads its own step — `pp_calc.STEP_OP_SHIFT`,
`faza_quantities(rows, day)`, `line_sap`."""
from __future__ import annotations

import unittest
from datetime import date

from app.services.pp_calc import faza_quantities, line_sap, ops_for_day

D7, D8 = date(2026, 12, 7), date(2026, 12, 8)
SKU = {"859357": "S00001436", "850000": "S00001436"}
# 859357 (1,260) finishes 8.12: 0040 dated 7.12, 0060 dated 8.12.
# 850000 (700) finishes 7.12: 0040 dated 6.12, 0060 dated 7.12.
DUE = {"859357": D8, "850000": D7}


def _ops():
    return [
        {"order": "859357", "op": "0040", "wc": "A1231", "plan": 1260, "date": "2026-12-07"},
        {"order": "859357", "op": "0060", "wc": "A1231", "plan": 1260, "date": "2026-12-08"},
        {"order": "850000", "op": "0040", "wc": "A1231", "plan": 700, "date": "2026-12-06"},
        {"order": "850000", "op": "0060", "wc": "A1231", "plan": 700, "date": "2026-12-07"},
    ]


def _fold(day):
    kept, _ = ops_for_day(_ops(), DUE, day, SKU)
    return faza_quantities([(SKU[o["order"]], o["wc"], o["order"], o["plan"], 0.0, o["op"])
                            for o in kept], day)


class PhaseSplit(unittest.TestCase):
    def test_the_0040_step_counts_the_day_before_its_finish(self):
        kept, other = ops_for_day(_ops(), DUE, D7, SKU)
        self.assertEqual(sorted((o["order"], o["op"]) for o in kept),
                         [("850000", "0060"), ("859357", "0040")])
        self.assertEqual([(o["order"], o["op"]) for o in other[D8]], [("859357", "0060")])

    def test_the_pair_stays_the_finish_day_and_the_step_is_apart(self):
        agg = _fold(D7)[("S00001436", "A1231")]
        self.assertEqual(agg["plan_qty"], 700)                       # never 1,960
        self.assertEqual(agg["by_op"], {"0040": {"plan_qty": 1260, "actual_qty": 0.0}})

    def test_each_line_reads_its_own_step(self):
        agg = _fold(D7)[("S00001436", "A1231")]
        q = {"sap_plan": agg["plan_qty"], "sap_actual": 0.0, "by_op": agg["by_op"]}
        self.assertEqual(line_sap(q, "S00001436", "A1231", "0040")["sap_plan"], 1260)
        self.assertEqual(line_sap(q, "S00001436", "A1231", "0060")["sap_plan"], 700)
        self.assertEqual(line_sap(q, "S00001436", "A1231", "0040 / 0060")["sap_plan"], 700)
        self.assertEqual(line_sap(q, "S00001436", "A1231", None)["sap_plan"], 700)

    def test_a_pair_stored_before_the_split_reads_as_it_did(self):
        q = {"sap_plan": 700.0, "sap_actual": 0.0, "by_op": None}
        self.assertEqual(line_sap(q, "S00001436", "A1231", "0040")["sap_plan"], 700)

    def test_a_day_before_the_split_is_untouched(self):
        d6 = date(2026, 12, 6)
        kept, _ = ops_for_day(_ops(), DUE, d6, SKU)
        self.assertEqual(kept, [])        # 850000's 0040 belongs to its finish day, 7.12
        agg = faza_quantities([("S00001436", "A1231", "1", 700, 0.0, "0040")], d6)
        self.assertNotIn("by_op", agg[("S00001436", "A1231")])

    def test_another_product_is_not_split(self):
        agg = faza_quantities([("S00001437", "A1231", "1", 480, 0.0, "0040"),
                               ("S00001437", "A1231", "2", 240, 0.0, "0060")], D7)
        self.assertEqual(agg[("S00001437", "A1231")], {"plan_qty": 720.0, "actual_qty": 0.0})


if __name__ == "__main__":
    unittest.main()
