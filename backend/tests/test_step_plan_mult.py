"""Sultonova Umida's A2701: S00001822 and nine more «SAP reja» +25 % from 2026-12-26, SAP fakt
as delivered (`pp_calc.STEP_PLAN_MULT`)."""
import unittest
from datetime import date

from app.services.pp_calc import compute_dashboard, line_sap

D = date(2026, 12, 26)
Q = {"sap_plan": 100.0, "sap_actual": 40.0}


def sap(sku="S00001822", wc="A2701", day=D, op=None, q=Q):
    got = line_sap(q, op, sku, wc, day)
    return got["sap_plan"], got["sap_actual"]


class PlanRaised(unittest.TestCase):
    def test_plan_is_raised_and_fakt_is_not(self):
        self.assertEqual(sap(), (125, 40))
        for sku in ("S00002203", "S00001396", "S00001740", "S00001660",
                    "S00001415", "S00001935", "S00001401", "S00001403",
                    "S00002270"):
            self.assertEqual(sap(sku=sku), (125, 40))
            self.assertEqual(sap(sku=sku, wc="A2702"), (100, 40))
        self.assertEqual(sap(day=date(2027, 3, 1)), (125, 40))
        self.assertEqual(sap(q={"sap_plan": 10.0, "sap_actual": 0.0}), (12.5, 0))

    def test_a_step_of_the_pair_is_raised_too(self):
        q = {**Q, "by_op": {"0040": {"plan_qty": 60, "actual_qty": 20}}}
        self.assertEqual(sap(op="0040", q=q), (75, 20))

    def test_other_days_teams_and_products_are_untouched(self):
        self.assertEqual(sap(day=date(2026, 12, 25)), (100, 40))
        self.assertEqual(sap(wc="A2702"), (100, 40))
        self.assertEqual(sap(sku="S00001823"), (100, 40))
        self.assertEqual(line_sap({}, None, "S00001822", "A2701", D), {})

    def test_the_page_shows_it_and_a_locked_line_plans_by_it(self):
        line = {"sap_code": "S00001822", "name": "x", "work_center": "A2701",
                "labor_time": 60, "line_key": "k"}
        quantities = {("S00001822", "A2701"): {"plan_qty": 0, "actual_qty": 0, **Q}}
        lock = frozenset({("S00001822", "A2701", "k")})
        for locked, plan in ((frozenset(), 0), (lock, 125)):
            d = compute_dashboard([line], quantities, [], typed_only=True, day=D,
                                  sap_lines=locked, sap_lock_lines=locked)
            r = next(v for v in d.values() if isinstance(v, list) and v
                     and "sap_plan_qty" in v[0])[0]
            self.assertEqual((r["sap_plan_qty"], r["sap_actual_qty"], r["plan_qty"]),
                             (125, 40, plan))


if __name__ == "__main__":
    unittest.main()
