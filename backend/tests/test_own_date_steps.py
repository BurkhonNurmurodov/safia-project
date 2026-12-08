"""`pp_calc.OWN_DATE_WCS` (2026-12-08, Suvonov Elshod's teams): a step there
counts on its own «Дата», not on its order's finish day. F00001139 on 8.12:
order 1858862 did its A1435/A1436 steps on 7.12 and its last (A1431) on 8.12;
order 1860816 every step on 8.12. Both finish on 8.12.

    ./venv/bin/python -m unittest tests.test_own_date_steps
"""
from __future__ import annotations

import unittest
from datetime import date

from app.services.pp_calc import faza_quantities, ops_for_day

D7, D8 = date(2026, 12, 7), date(2026, 12, 8)
DUE = {"1858862": D8, "1860816": D8}
SKU = {"1858862": "F00001139", "1860816": "F00001139"}


def _op(order, op, wc, day):
    return {"order": order, "op": op, "wc": wc, "plan": 432.0, "date": day.isoformat()}


OPS = [
    _op("1858862", "0100", "A1435", D7), _op("1858862", "0120", "A1436", D7),
    _op("1858862", "0140", "A1431", D8),
    _op("1860816", "0100", "A1435", D8), _op("1860816", "0120", "A1436", D8),
    _op("1860816", "0140", "A1431", D8),
    # a team outside the rule keeps the finish day
    _op("1858862", "0060", "A1421", D7), _op("1860816", "0060", "A1421", D8),
]


def _plan(day):
    kept, _ = ops_for_day(OPS, DUE, day, SKU)
    rows = [(SKU[o["order"]], o["wc"], o["order"], o["plan"], 0.0) for o in kept]
    return {wc: v["plan_qty"] for (_s, wc), v in faza_quantities(rows, day).items()}


class OwnDate(unittest.TestCase):
    def test_8_dec(self):
        p = _plan(D8)
        self.assertEqual(p["A1435"], 432.0)
        self.assertEqual(p["A1436"], 432.0)
        self.assertEqual(p["A1431"], 864.0)
        self.assertEqual(p["A1421"], 864.0)     # not an own-date team

    def test_7_dec_before_the_rule(self):
        # 7.12 is before OWN_DATE_FROM: nothing is due that day → nothing kept
        self.assertEqual(_plan(D7), {})


if __name__ == "__main__":
    unittest.main()
