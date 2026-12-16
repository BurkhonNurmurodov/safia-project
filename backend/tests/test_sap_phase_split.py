"""At team A1231 (2026-12-07, the operator, Artikova Masuda's unit) a product
made in two steps counts its PF step (0040) the day BEFORE its order finishes
and its GP step (0060) on the finish day, and each catalog line reads its own
step — `pp_calc.SPLIT_WCS`, `ops_for_day`'s tags, `faza_quantities(rows, day)`,
`line_sap`."""
from __future__ import annotations

import unittest
from datetime import date

from app.services.pp_calc import compute_dashboard, faza_quantities, line_sap, ops_for_day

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


class A2731OwnDate(unittest.TestCase):
    """2026-12-08: a step at A2731 counts on its own SAP date
    (`pp_calc.STEP_DATE_WCS`) — F00002080's stored steps of that day."""
    D6, D9 = date(2026, 12, 6), date(2026, 12, 9)
    SKU = {"1858244": "F00002080", "1859393": "F00002080", "1860347": "F00002080",
           "1855784": "F00002080"}
    DUE = {"1858244": D8, "1859393": D8, "1860347": date(2026, 12, 9),
           "1855784": date(2026, 12, 5)}

    def _ops(self):
        return [
            {"order": "1858244", "op": "0020", "wc": "A2731", "plan": 22500, "date": "2026-12-06"},
            {"order": "1859393", "op": "0020", "wc": "A2731", "plan": 27000, "date": "2026-12-07"},
            {"order": "1860347", "op": "0020", "wc": "A2731", "plan": 16200, "date": "2026-12-08"},
            {"order": "1855784", "op": "0010", "wc": "A2731", "plan": 0, "date": "2026-12-04"},
            {"order": "1859393", "op": "0040", "wc": "A1232", "plan": 1080, "date": "2026-12-08"},
        ]

    def test_only_the_base_baked_today(self):
        kept, other = ops_for_day(self._ops(), self.DUE, D8, self.SKU)
        a2731 = [o for o in kept if o["wc"] == "A2731"]
        self.assertEqual([o["order"] for o in a2731], ["1860347"])
        agg = faza_quantities([(self.SKU[o["order"]], o["wc"], o["order"], o["plan"], 0.0,
                                o["op"], o.get("split")) for o in kept], D8)
        self.assertEqual(agg[("F00002080", "A2731")]["plan_qty"], 16200)   # not 49,500
        self.assertEqual(agg[("F00002080", "A1232")]["plan_qty"], 1080)    # finish day, unchanged
        self.assertEqual([o["order"] for o in other[self.D6]], ["1858244"])

    def test_no_base_baked_today_means_no_plan(self):
        kept, _ = ops_for_day(self._ops()[:2], self.DUE, D8, self.SKU)
        self.assertEqual(kept, [])

    def test_before_the_rule_the_finish_day_answers(self):
        kept, _ = ops_for_day(self._ops()[3:4], self.DUE, date(2026, 12, 5), self.SKU)
        self.assertEqual([o["order"] for o in kept], ["1855784"])


class StepShareUp(unittest.TestCase):
    """2026-12-16, Artikova Masuda: мини эклэры цветные п/ф S00001103/4/5 —
    their 0020 lines at A2733 read the SAP figures divided by 3, rounded UP
    (`pp_calc.STEP_SHARE_UP`): 100 → 34. The 0040 lines read them whole."""
    D16 = date(2026, 12, 16)
    Q = {"sap_plan": 100.0, "sap_actual": 0.0}

    def test_the_0020_line_reads_a_third_rounded_up(self):
        for sku in ("S00001103", "S00001104", "S00001105"):
            got = line_sap(self.Q, "0020", sku, "A2733", self.D16)
            self.assertEqual((got["sap_plan"], got["sap_actual"]), (34, 0))
        self.assertEqual(line_sap({"sap_plan": 99.0}, "0020", "S00001104", "A2733", self.D16)["sap_plan"], 33)

    def test_other_steps_products_and_days_read_whole(self):
        self.assertEqual(line_sap(self.Q, "0040", "S00001104", "A2733", self.D16)["sap_plan"], 100)
        self.assertEqual(line_sap(self.Q, None, "S00001104", "A2733", self.D16)["sap_plan"], 100)
        self.assertEqual(line_sap(self.Q, "0020", "S00001197", "A2733", self.D16)["sap_plan"], 100)
        self.assertEqual(line_sap(self.Q, "0020", "S00001104", "A2733", date(2026, 12, 15))["sap_plan"], 100)


class StepGrams(unittest.TestCase):
    """F00000133's SAP figures come in grams — read as kg from 16 Dec."""

    def test_grams_to_kg(self):
        q = {"sap_plan": 179000.0, "sap_actual": 5000.0}
        got = line_sap(q, None, "F00000133", "B2881", date(2026, 12, 16))
        self.assertEqual((got["sap_plan"], got["sap_actual"]), (179.0, 5.0))
        self.assertEqual(line_sap(q, None, "F00000133", "B2881", date(2026, 12, 15))["sap_plan"],
                         179000.0)
        self.assertEqual(line_sap({"sap_plan": 260000.0, "sap_actual": 0.0}, None, "S00000272",
                                  "B2881", date(2026, 12, 16))["sap_plan"], 260.0)
        self.assertEqual(line_sap({"sap_plan": 5000.0, "sap_actual": 0.0}, None, "S00000267",
                                  "B2881", date(2026, 12, 16))["sap_plan"], 5.0)
        self.assertEqual(line_sap(q, None, "F00000134", "B2881", date(2026, 12, 16))["sap_plan"],
                         179000.0)


class StepShare(unittest.TestCase):
    """2026-12-09: F00000437's 0020 at A2733 reads a third of its order
    (`pp_calc.STEP_SHARE`) — order 1861532, 600 КГ, 0020 and 0040 at A2733."""
    D9 = date(2026, 12, 9)
    Q = {"sap_plan": 600.0, "sap_actual": 0.0}

    def test_the_0020_line_reads_a_third_and_the_0040_line_the_whole(self):
        self.assertEqual(line_sap(self.Q, "0020", "F00000437", "A2733", self.D9)["sap_plan"], 200)
        self.assertEqual(line_sap(self.Q, "0040", "F00000437", "A2733", self.D9)["sap_plan"], 600)
        self.assertEqual(line_sap(self.Q, None, "F00000437", "A2733", self.D9)["sap_plan"], 600)

    def test_another_product_team_or_day_reads_whole(self):
        self.assertEqual(line_sap(self.Q, "0020", "F00000438", "A2733", self.D9)["sap_plan"], 600)
        self.assertEqual(line_sap(self.Q, "0020", "F00000437", "A2731", self.D9)["sap_plan"], 600)
        self.assertEqual(line_sap(self.Q, "0020", "F00000437", "A2733", D8)["sap_plan"], 600)

    def test_kilograms_read_in_pieces(self):
        # S00000368 at A2731: order 1861873, 2000 Г = 2 kg → 240 pieces
        q = {"sap_plan": 2.0, "sap_actual": 0.5}
        got = line_sap(q, "0040", "S00000368", "A2731", self.D9)
        self.assertEqual((got["sap_plan"], got["sap_actual"]), (240, 60))
        self.assertEqual(line_sap(q, "0040", "S00000368", "A2731", D8)["sap_plan"], 2)
        self.assertEqual(line_sap(q, "0040", "S00000368", "A1231", self.D9)["sap_plan"], 2)

    def test_the_page_prints_it(self):
        lines = [{"id": i, "sap_code": "F00000437", "name": "Маленький эклер весовой",
                  "work_center": "A2733", "labor_time": 288.0, "sort_order": i, "op": op}
                 for i, op in ((1, "0020"), (2, "0040"))]
        out = compute_dashboard(lines, {("F00000437", "A2733"): {"plan_qty": 0, "actual_qty": 0,
                                                               "sap_plan": 600.0, "sap_actual": 0.0}},
                                [], day=self.D9)
        self.assertEqual([r["sap_plan_qty"] for r in out["rows"]], [200, 600])


class S182OwnDate(unittest.TestCase):
    """2026-12-09: S00000182's steps at A2751 count on their own SAP date
    (`pp_calc.STEP_DATE_PAIRS`) — order 1861228, 240, finishing 10.12."""
    D9, D10 = date(2026, 12, 9), date(2026, 12, 10)
    SKU = {"1861228": "S00000182", "1860699": "S00000182", "9": "F00001225"}
    DUE = {"1861228": date(2026, 12, 10), "1860699": date(2026, 12, 9), "9": date(2026, 12, 10)}

    def _ops(self):
        return [
            {"order": "1861228", "op": "0020", "wc": "A2751", "plan": 240, "date": "2026-12-09"},
            {"order": "1861228", "op": "0040", "wc": "A1443", "plan": 240, "date": "2026-12-10"},
            {"order": "1861228", "op": "0060", "wc": "A1441", "plan": 240, "date": "2026-12-10"},
            {"order": "1860699", "op": "0020", "wc": "A2751", "plan": 240, "date": "2026-12-08"},
            {"order": "9", "op": "0020", "wc": "A2751", "plan": 100, "date": "2026-12-10"},
        ]

    def test_the_filling_counts_today_and_the_rest_on_the_finish_day(self):
        kept, _ = ops_for_day(self._ops()[:4], self.DUE, self.D9, self.SKU)
        self.assertEqual([(o["order"], o["wc"]) for o in kept], [("1861228", "A2751")])
        kept, _ = ops_for_day(self._ops()[:4], self.DUE, self.D10, self.SKU)
        self.assertEqual(sorted((o["order"], o["wc"]) for o in kept),
                         [("1861228", "A1441"), ("1861228", "A1443")])

    def test_another_product_at_a2751_keeps_its_rule(self):
        kept, other = ops_for_day(self._ops()[4:], self.DUE, self.D9, self.SKU)
        self.assertEqual([o["order"] for o in kept], ["9"])      # F00001225: finish − 1


class A2751OwnDate(unittest.TestCase):
    """2026-12-11: every step at A2751 counts on its own SAP date
    (`pp_calc.STEP_DATE_TEAMS`) — today's plan; A1461 keeps the finish day."""
    D10, D11 = date(2026, 12, 10), date(2026, 12, 11)
    SKU = {"1": "F00000297", "2": "F00000297"}
    DUE = {"1": date(2026, 12, 11), "2": date(2026, 12, 12)}

    def _ops(self):
        return [
            {"order": "1", "op": "0020", "wc": "A2751", "plan": 50, "date": "2026-12-10"},
            {"order": "1", "op": "0040", "wc": "A1461", "plan": 50, "date": "2026-12-11"},
            {"order": "2", "op": "0020", "wc": "A2751", "plan": 120, "date": "2026-12-11"},
            {"order": "2", "op": "0040", "wc": "A1461", "plan": 120, "date": "2026-12-12"},
        ]

    def test_a2751_reads_today_and_a1461_the_finish_day(self):
        kept, _ = ops_for_day(self._ops(), self.DUE, self.D11, self.SKU)
        self.assertEqual(sorted((o["order"], o["wc"]) for o in kept),
                         [("1", "A1461"), ("2", "A2751")])

    def test_before_the_date_a2751_keeps_the_finish_day(self):
        kept, _ = ops_for_day(self._ops()[:2], {"1": self.D10}, self.D10, self.SKU)
        self.assertEqual(sorted((o["order"], o["wc"]) for o in kept),
                         [("1", "A1461"), ("1", "A2751")])


class A28910OwnDate(unittest.TestCase):
    """2026-12-15, Abdukarimov Sanjar: every step at A28910 counts on its own
    SAP date (`pp_calc.STEP_DATE_TEAMS`) — Пирог творог вишня F00002591 read
    1 120 (400 dated 15.12 + 720 of an order finishing 15.12 whose step there
    was dated 14.12); it reads 400. A1448 keeps the finish day."""
    D15 = date(2026, 12, 15)
    SKU = {"1867268": "F00002591", "1868243": "F00002591"}
    DUE = {"1867268": D15, "1868243": date(2026, 12, 16)}

    def _ops(self):
        return [
            {"order": "1867268", "op": "0040", "wc": "A28910", "plan": 720, "date": "2026-12-14"},
            {"order": "1867268", "op": "0100", "wc": "A1448", "plan": 730, "date": "2026-12-15"},
            {"order": "1868243", "op": "0040", "wc": "A28910", "plan": 400, "date": "2026-12-15"},
            {"order": "1868243", "op": "0100", "wc": "A1448", "plan": 400, "date": "2026-12-16"},
        ]

    def test_a28910_reads_the_day_s_own_step(self):
        kept, _ = ops_for_day(self._ops(), self.DUE, self.D15, self.SKU)
        self.assertEqual(sorted((o["order"], o["wc"], o["plan"]) for o in kept),
                         [("1867268", "A1448", 730), ("1868243", "A28910", 400)])

    def test_before_the_date_a28910_keeps_the_finish_day(self):
        d = date(2026, 12, 14)
        ops = [{"order": "9", "op": "0040", "wc": "A28910", "plan": 5, "date": "2026-12-13"}]
        kept, _ = ops_for_day(ops, {"9": d}, d, {"9": "F00002591"})
        self.assertEqual(len(kept), 1)


class A1231LoneStep(unittest.TestCase):
    """2026-12-09: a product's ONLY step at A1231 splits (`pp_calc.LONE_STEP_FROM`)
    — F00002564 Тарт Ореховый, 0040 at A1231, lines 0040 and 0060 «GP»: the 0040
    line reads the PF made today, every other line the order finishing today."""
    D9 = date(2026, 12, 9)
    SKU = {"1860349": "F00002564", "1861553": "F00002564", "1855786": "F00002564"}
    DUE = {"1860349": D9, "1861553": date(2026, 12, 10), "1855786": date(2026, 12, 5)}

    def _ops(self):
        return [
            {"order": "1860349", "op": "0040", "wc": "A1231", "plan": 30, "date": "2026-12-08"},
            {"order": "1860349", "op": "0060", "wc": "A1464", "plan": 360, "date": "2026-12-09"},
            {"order": "1861553", "op": "0040", "wc": "A1231", "plan": 10, "date": "2026-12-09"},
            {"order": "1861553", "op": "0060", "wc": "A1464", "plan": 120, "date": "2026-12-10"},
            # a step SAP plans 0 of is no step — it makes no PF / GP pair
            {"order": "1855786", "op": "0030", "wc": "A1231", "plan": 0.0, "date": "2026-12-04"},
        ]

    def _fold(self, day):
        kept, _ = ops_for_day(self._ops(), self.DUE, day, self.SKU)
        return faza_quantities([(self.SKU[o["order"]], o["wc"], o["order"], o["plan"], 0.0,
                                 None if o.get("pair") else o["op"], o.get("split"))
                                for o in kept], day)

    def test_the_0040_line_reads_today_and_the_0060_line_yesterdays_0040(self):
        q = self._fold(self.D9)[("F00002564", "A1231")]
        q = {"sap_plan": q["plan_qty"], "sap_actual": 0.0, "by_op": q["by_op"]}
        self.assertEqual(line_sap(q, "0040")["sap_plan"], 10)
        self.assertEqual(line_sap(q, "0060")["sap_plan"], 30)
        self.assertEqual(line_sap(q, None)["sap_plan"], 30)

    def test_todays_pf_is_tomorrows_gp(self):
        q = self._fold(date(2026, 12, 10))[("F00002564", "A1231")]
        q = {"sap_plan": q["plan_qty"], "sap_actual": 0.0, "by_op": q["by_op"]}
        self.assertEqual(line_sap(q, "0060")["sap_plan"], 10)
        self.assertEqual(line_sap(q, "0040")["sap_plan"], 0)      # no PF dated 10.12 here

    def test_other_teams_steps_are_untouched(self):
        self.assertEqual(self._fold(self.D9)[("F00002564", "A1464")]["plan_qty"], 360)

    def test_the_day_before_reads_as_it_did(self):
        kept, _ = ops_for_day(self._ops(), self.DUE, D8, self.SKU)
        self.assertEqual(kept, [])        # 1860349's 0040 belongs to its finish day, 9.12

class RestateKeepsAStepsFigure(unittest.TestCase):
    """2026-12-09: a restated row whose pair reads 0 but whose early step reads
    240 (S00001437 at A1231) is KEPT (`startup._sap_row_empty`)."""

    def test_a_row_with_a_steps_figure_is_not_empty(self):
        from types import SimpleNamespace as R
        from app.startup import _sap_row_empty
        kw = dict(plan_qty=0, actual_qty=0, plan_override=None, actual_override=None)
        self.assertFalse(_sap_row_empty(R(**kw, sap_by_op={"0040": {"plan_qty": 240.0,
                                                                     "actual_qty": 0.0}})))
        self.assertTrue(_sap_row_empty(R(**kw, sap_by_op={"0040": {"plan_qty": 0.0}})))
        self.assertTrue(_sap_row_empty(R(**kw, sap_by_op=None)))
        self.assertFalse(_sap_row_empty(R(**{**kw, "plan_override": 5}, sap_by_op=None)))


if __name__ == "__main__":
    unittest.main()
