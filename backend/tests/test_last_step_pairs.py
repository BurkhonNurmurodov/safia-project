"""`pp_calc.LAST_STEP_PAIRS` (2026-12-20, Aripova Manzura's unit): an order
whose final step at the team is dated BEFORE its finish day counts on that
step's date. S00000155 at A1444 on 20.12 read «SAP reja» 320 — order 1872847's
112 plus order 1871653 (0020 96 on 18.12, 0040 112 on 19.12, its finish moved
by SAP to 20.12) folded as 96 + 112. SAP's plan for the day is 112.

    ./venv/bin/python -m unittest tests.test_last_step_pairs
"""
from __future__ import annotations

import unittest
from datetime import date

from app.services.pp_calc import faza_quantities, ops_for_day

D18, D19, D20, D21 = (date(2026, 12, d) for d in (18, 19, 20, 21))
SKU = {"1871653": "S00000155", "1872847": "S00000155", "1873000": "S00000155"}


def _op(order, op, plan, day, wc="A1444"):
    return {"order": order, "op": op, "wc": wc, "plan": plan, "date": day.isoformat()}


OPS = [
    _op("1871653", "0020", 96.0, D18), _op("1871653", "0040", 112.0, D19),
    _op("1872847", "0020", 112.0, D19), _op("1872847", "0040", 112.0, D20),
]
DUE = {"1871653": D20, "1872847": D20}


def _plan(day, ops=OPS, due=DUE):
    kept, other = ops_for_day(ops, due, day, SKU)
    rows = [(SKU[o["order"]], o["wc"], o["order"], o["plan"], 0.0) for o in kept]
    return {k: v["plan_qty"] for k, v in faza_quantities(rows, day).items()}, other


class LastStepPairs(unittest.TestCase):
    def test_re_dated_order_leaves_the_day(self):
        got, other = _plan(D20)
        self.assertEqual(got, {("S00000155", "A1444"): 112.0})
        self.assertEqual({o["order"] for o in other.get(D19, [])}, {"1871653"})

    def test_final_step_not_in_hand_keeps_the_finish_day(self):
        ops = [_op("1873000", "0020", 112.0, D20)]
        got, _ = _plan(D21, ops, {"1873000": D21})
        self.assertEqual(got, {("S00000155", "A1444"): 112.0})

    def test_final_step_dated_later_never_moves_it(self):
        ops = [_op("1873000", "0020", 112.0, D20), _op("1873000", "0040", 112.0, D21)]
        got, _ = _plan(D20, ops, {"1873000": D20})
        self.assertEqual(got, {("S00000155", "A1444"): 112.0})

    def test_before_the_first_day_reads_as_it_did(self):
        ops = [_op("1871653", "0020", 96.0, D18), _op("1871653", "0040", 112.0, D18)]
        got, _ = _plan(D19, ops, {"1871653": D19})
        self.assertEqual(got, {("S00000155", "A1444"): 208.0})

    def test_another_team_keeps_the_finish_day(self):
        ops = [_op("1871653", "0040", 112.0, D19, wc="A1443")]
        got, _ = _plan(D20, ops)
        self.assertEqual(got, {("S00000155", "A1443"): 112.0})


if __name__ == "__main__":
    unittest.main()
