"""At team A1231 (2026-12-07, the operator, Artikova Masuda's unit) a product
made in two steps counts its PF step (0040) the day BEFORE its order finishes
and its GP step (0060) on the finish day, and each catalog line reads its own
step — `pp_calc.SPLIT_WCS`, `ops_for_day`'s tags, `faza_quantities(rows, day)`,
`line_sap`."""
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
    return faza_quantities([(SKU[o["order"]], o["wc"], o["order"], o["plan"], 0.0, o["op"],
                             o.get("split")) for o in kept], day)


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
        self.assertEqual(line_sap(q, "0040")["sap_plan"], 1260)
        self.assertEqual(line_sap(q, "0060")["sap_plan"], 700)
        self.assertEqual(line_sap(q, "0040 / 0060")["sap_plan"], 700)
        self.assertEqual(line_sap(q, None)["sap_plan"], 700)

    def test_a_pair_stored_before_the_split_reads_as_it_did(self):
        q = {"sap_plan": 700.0, "sap_actual": 0.0, "by_op": None}
        self.assertEqual(line_sap(q, "0040")["sap_plan"], 700)

    def test_a_day_before_the_split_is_untouched(self):
        d6 = date(2026, 12, 6)
        kept, _ = ops_for_day(_ops(), DUE, d6, SKU)
        self.assertEqual(kept, [])        # 850000's 0040 belongs to its finish day, 7.12
        agg = faza_quantities([("S00001436", "A1231", "1", 700, 0.0, "0040",
                                ("0040", "0060"))], d6)
        self.assertNotIn("by_op", agg[("S00001436", "A1231")])

    def test_every_two_step_product_at_a1231_splits(self):
        sku = {"1": "F00000524", "2": "F00000524"}
        ops = [{"order": "1", "op": "0040", "wc": "A1231", "plan": 180, "date": "2026-12-07"},
               {"order": "2", "op": "0060", "wc": "A1231", "plan": 120, "date": "2026-12-07"}]
        kept, _ = ops_for_day(ops, {"1": D8, "2": D7}, D7, sku)
        agg = faza_quantities([(sku[o["order"]], o["wc"], o["order"], o["plan"], 0.0, o["op"],
                                o.get("split")) for o in kept], D7)[("F00000524", "A1231")]
        self.assertEqual(agg["plan_qty"], 120)
        self.assertEqual(agg["by_op"]["0040"]["plan_qty"], 180)

    def test_a_day_with_no_pf_order_reads_0_on_the_pf_line(self):
        ops = [{"order": "850000", "op": "0040", "wc": "A1231", "plan": 700, "date": "2026-12-06"},
               {"order": "850000", "op": "0060", "wc": "A1231", "plan": 700, "date": "2026-12-07"}]
        kept, _ = ops_for_day(ops, {"850000": D7}, D7, SKU)
        agg = faza_quantities([("S00001436", o["wc"], o["order"], o["plan"], 0.0, o["op"],
                                o.get("split")) for o in kept], D7)[("S00001436", "A1231")]
        q = {"sap_plan": agg["plan_qty"], "sap_actual": 0.0, "by_op": agg["by_op"]}
        self.assertEqual(line_sap(q, "0040")["sap_plan"], 0)
        self.assertEqual(line_sap(q, "0060")["sap_plan"], 700)

    def test_a_one_step_product_and_another_team_keep_the_finish_day(self):
        sku = {"1": "S00001439", "2": "S00001437", "3": "S00001437"}
        ops = [{"order": "1", "op": "0040", "wc": "A1231", "plan": 400, "date": "2026-12-07"},
               {"order": "2", "op": "0040", "wc": "A2731", "plan": 480, "date": "2026-12-07"},
               {"order": "3", "op": "0060", "wc": "A2731", "plan": 480, "date": "2026-12-08"}]
        kept, _ = ops_for_day(ops, {"1": D7, "2": D7, "3": D7}, D7, sku)
        self.assertEqual(sorted(o["order"] for o in kept), ["1", "2", "3"])
        self.assertFalse(any(o.get("split") for o in kept))


class A2731BaseDayBefore(unittest.TestCase):
    """2026-12-08: A2731 bakes step 0020 the day before the order finishes
    (`pp_calc.WC_STEP_SHIFT`) — S00001437's 480 finishing 8.12 is 7.12's plan."""
    D9 = date(2026, 12, 9)

    def _ops(self):
        return [{"order": "1", "op": "0020", "wc": "A2731", "plan": 480, "date": "2026-12-07"},
                {"order": "2", "op": "0020", "wc": "A2731", "plan": 240, "date": "2026-12-08"}]

    def test_the_order_finishing_today_is_not_todays(self):
        sku = {"1": "S00001437", "2": "S00001437"}
        kept, other = ops_for_day(self._ops(), {"1": D8, "2": self.D9}, D8, sku)
        self.assertEqual([o["order"] for o in kept], ["2"])
        self.assertEqual([o["order"] for o in other[D7]], ["1"])

    def test_no_order_finishing_tomorrow_means_no_plan_today(self):
        sku = {"1": "S00001437"}
        kept, _ = ops_for_day(self._ops()[:1], {"1": D8}, D8, sku)
        self.assertEqual(kept, [])

    def test_a_product_with_another_step_there_keeps_the_finish_day(self):
        sku = {"1": "F1", "3": "F1"}
        ops = [self._ops()[0],
               {"order": "3", "op": "0030", "wc": "A2731", "plan": 480, "date": "2026-12-08"}]
        kept, _ = ops_for_day(ops, {"1": D8, "3": D8}, D8, sku)
        self.assertEqual(sorted(o["order"] for o in kept), ["1", "3"])

    def test_before_the_rule_nothing_moves(self):
        kept, _ = ops_for_day(self._ops()[:1], {"1": D7}, D7, {"1": "S00001437"})
        self.assertEqual([o["order"] for o in kept], ["1"])


if __name__ == "__main__":
    unittest.main()
