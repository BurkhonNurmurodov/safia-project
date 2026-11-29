import unittest
from datetime import date

import openpyxl

from app.services import pp_parser as P


def _ws(rows):
    wb = openpyxl.Workbook()
    ws = wb.active
    head = [""] * 13
    head[0], head[1], head[9], head[10] = "Заказ", "Материал", "СрокНачала/Базис", "БазисСрокКонца"
    ws.append(head)
    for r in rows:
        ws.append(r)
    return ws


def _row(order, sku, qty, start, finish):
    r = [""] * 13
    r[0], r[1], r[4], r[9], r[10] = order, sku, qty, start, finish
    return r


class OpDaySkus(unittest.TestCase):
    """A product in OP_DAY_SKUS has no due day (each operation on its own
    date); every other product is due on col K."""

    def test_op_day_product_has_no_due_the_rest_read_k(self):
        ws = _ws([
            _row("1848472", "F00000548", 4200, date(2026, 11, 28), date(2026, 11, 29)),
            _row("1848463", "F00001225", 1560, date(2026, 11, 28), date(2026, 11, 29)),
        ])
        z = P._extract_zaga(ws, set())
        self.assertIsNone(z["order_due"]["1848472"])
        self.assertEqual(z["order_due"]["1848463"], date(2026, 11, 29))
        stored = {r[0]: r[6] for r in z["rows"]}
        self.assertEqual(stored["1848472"], "")
        self.assertEqual(stored["1848463"], "2026-11-29")


if __name__ == "__main__":
    unittest.main()
