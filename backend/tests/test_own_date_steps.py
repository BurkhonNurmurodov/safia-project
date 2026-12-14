"""`pp_calc.OWN_DATE_WCS` (2026-12-08, Suvonov Elshod's teams): a step there
counts on the day its ORDER STARTED (its earliest step date in hand), not on
its order's finish day. F00001139 on 8.12:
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
    def test_another_units_first_step_does_not_move_the_order(self):
        # Торт Барби 1860797: 0020 at A2682 on 7.12, Suvonov's steps on 8.12
        ops = [{"order": "1860797", "op": "0020", "wc": "A2682", "plan": 162.0, "date": "2026-12-07"},
               {"order": "1860797", "op": "0080", "wc": "A1436", "plan": 162.0, "date": "2026-12-08"},
               {"order": "1860797", "op": "0120", "wc": "A1431", "plan": 162.0, "date": "2026-12-08"}]
        kept, _ = ops_for_day(ops, {"1860797": D8}, D8, {"1860797": "F00001909"})
        # A2682 is not his: it keeps the finish day (8.12) like before
        self.assertEqual(sorted(o["wc"] for o in kept), ["A1431", "A1436", "A2682"])

    def test_8_dec(self):
        p = _plan(D8)
        self.assertEqual(p["A1435"], 432.0)
        self.assertEqual(p["A1436"], 432.0)
        self.assertEqual(p["A1431"], 432.0)     # 1858862 started 7.12
        self.assertEqual(p["A1421"], 864.0)     # not an own-date team

    def test_later_step_reads_the_start_day_given(self):
        # the upload hands only the later-dated steps, with the file's starts
        later = [_op("1860816", "0140", "A1431", date(2026, 12, 9))]
        kept, _ = ops_for_day(later, DUE, D8, SKU, {("1860816", "S"): D8})
        self.assertEqual(len(kept), 1)
        kept, other = ops_for_day(later, DUE, D8, SKU)
        self.assertEqual(kept, [])

    def test_7_dec_before_the_rule(self):
        # 7.12 is before OWN_DATE_FROM: nothing is due that day → nothing kept
        self.assertEqual(_plan(D7), {})



D12, D13 = date(2026, 12, 12), date(2026, 12, 13)


class OwnDateA0081(unittest.TestCase):
    """`pp_calc.OWN_DATE_TEAMS` (2026-12-12, Aripova Manzura's A0081): Конфитюр
    Малиновый F00000561, order 1864831 (30): 0020 on 12.12, 0040 on 13.12,
    finishing 13.12 — the plan AND «Поставлено» count once, on 12.12."""
    OPS = [{"order": "1864831", "op": "0020", "wc": "A0081", "plan": 30.0, "date": "2026-12-12"},
           {"order": "1864831", "op": "0040", "wc": "A0081", "plan": 30.0, "date": "2026-12-13"}]
    DUE = {"1864831": D13}
    SKU = {"1864831": "F00000561"}

    def _agg(self, day):
        kept, _ = ops_for_day(self.OPS, self.DUE, day, self.SKU)
        rows = [("F00000561", o["wc"], o["order"], o["plan"], 30.0) for o in kept]
        return faza_quantities(rows, day).get(("F00000561", "A0081"))

    def test_counts_once_on_its_first_step(self):
        self.assertEqual(self._agg(D12), {"plan_qty": 30.0, "actual_qty": 30.0})
        self.assertIsNone(self._agg(D13))

    def test_later_step_reads_the_start_day_given(self):
        later = [self.OPS[1]]
        kept, _ = ops_for_day(later, self.DUE, D12, self.SKU, {("1864831", "A0081"): D12})
        self.assertEqual(len(kept), 1)

    def test_f561_sunday_start_counts_on_monday(self):
        # 1865782: 0020 Sunday 13.12, 0040 Monday 14.12 → once, on 14.12
        ops = [{"order": "1865782", "op": "0020", "wc": "A0081", "plan": 30.0, "date": "2026-12-13"},
               {"order": "1865782", "op": "0040", "wc": "A0081", "plan": 30.0, "date": "2026-12-14"}]
        due, sku = {"1865782": date(2026, 12, 14)}, {"1865782": "F00000561"}
        self.assertEqual(ops_for_day(ops, due, date(2026, 12, 13), sku)[0], [])
        self.assertEqual(len(ops_for_day(ops, due, date(2026, 12, 14), sku)[0]), 2)

    def test_another_products_sunday_start_stays(self):
        ops = [{"order": "1866225", "op": "0020", "wc": "A0081", "plan": 30.0, "date": "2026-12-13"}]
        due, sku = {"1866225": date(2026, 12, 14)}, {"1866225": "F00002329"}
        self.assertEqual(len(ops_for_day(ops, due, date(2026, 12, 13), sku)[0]), 1)
        self.assertEqual(ops_for_day(ops, due, date(2026, 12, 14), sku)[0], [])

    def test_before_its_date_the_finish_day_answers(self):
        kept, _ = ops_for_day(self.OPS, self.DUE, date(2026, 12, 11), self.SKU)
        self.assertEqual(kept, [])


if __name__ == "__main__":
    unittest.main()
