"""A SAP order at a team two shifts share counts for the shift of its RELEASE
BATCH (`services/sap_shift`, 2026-12-21): the due day's morning batch → shift
2, everything released earlier → shift 1; Niyozov Izzatilla · Olishev Islom.

    ./venv/bin/python -m unittest tests.test_sap_shift
"""
from __future__ import annotations

import unittest
from datetime import date, datetime, time
from io import BytesIO

from app.services import sap_shift

# 21.12's real releases at B2942 (order number, «Время создания»): an older
# day's 15:41, the evening before (13:53 · 17:51 · 21:57), the night (02:10),
# the due day's morning batch (08:31).
REAL = [("1873758", "15:41"), ("1874901", "13:53"), ("1874971", "17:51"),
        ("1875296", "21:57"), ("1875303", "21:57"), ("1875618", "02:10"),
        ("1875936", "08:31"), ("1875942", "08:31")]


def ops(pairs, wc="B2942"):
    return [{"order": o, "op": "0020", "wc": wc, "plan": 10.0, "made": m} for o, m in pairs]


class OrderShifts(unittest.TestCase):
    def test_the_real_day(self):
        got = sap_shift.order_shifts(ops(REAL))
        self.assertEqual({o for o, s in got.items() if s == 2}, {"1875936", "1875942"})
        self.assertEqual(len(got), len(REAL))

    def test_no_morning_batch_is_all_shift_1(self):
        got = sap_shift.order_shifts(ops(REAL[:6]))     # the run ends at the night
        self.assertEqual(set(got.values()), {1})
        got = sap_shift.order_shifts(ops(REAL[:5]))     # …or at the evening
        self.assertEqual(set(got.values()), {1})

    def test_the_due_days_later_releases_are_shift_2(self):
        # 17.12: the due day's run goes on past the morning batch — 13:28,
        # 17:23 top-ups, 18:37 — all made by the evening shift.
        day = [("1870275", "13:56"), ("1870463", "22:36"), ("1870798", "00:41"),
               ("1871291", "07:25"), ("1871377", "13:28"), ("1871474", "17:23"),
               ("1871711", "18:37")]
        got = sap_shift.order_shifts(ops(day))
        self.assertEqual({o for o, s in got.items() if s == 2},
                         {"1871291", "1871377", "1871474", "1871711"})
        self.assertEqual(got["1870798"], 1)       # the night release

    def test_one_day_alone_tells_nothing(self):
        self.assertEqual(sap_shift.order_shifts(ops([("5", "08:00"), ("6", "21:00")])), {})

    def test_unknown_time_or_number_is_left_out(self):
        got = sap_shift.order_shifts(ops(REAL) + ops([("X1", "08:40"), ("1875950", None)]))
        self.assertNotIn("X1", got)
        self.assertNotIn("1875950", got)

    def test_the_order_of_the_list_does_not_matter(self):
        self.assertEqual(sap_shift.order_shifts(ops(REAL[::-1])),
                         sap_shift.order_shifts(ops(REAL)))


class PlanCloses(unittest.TestCase):
    MAIN = [(str(1871823 + i), "23:25") for i in range(12)]      # the evening before
    PREV = [("1870676", "00:40"), ("1871421", "13:38"), ("1871701", "18:36")]
    NIGHT = [("1872171", "02:40"), ("1872300", "03:10")]
    DUE = [("1872400", "09:44"), ("1872904", "17:27"), ("1873013", "20:41")]

    def test_due_day_from_ten_is_late(self):
        got = sap_shift.late_orders(ops(self.PREV + self.MAIN + self.NIGHT + self.DUE), 10)
        self.assertEqual(got, {"1872904", "1873013"})

    def test_a_file_taken_the_evening_before_or_that_night_loses_nothing(self):
        self.assertEqual(sap_shift.late_orders(ops(self.PREV + self.MAIN), 10), set())
        self.assertEqual(sap_shift.late_orders(ops(self.PREV + self.MAIN + self.NIGHT), 10), set())

    def test_released_after_the_due_day_is_late(self):
        got = sap_shift.late_orders(ops(self.MAIN + self.NIGHT + self.DUE + [("1874000", "01:30")]), 10)
        self.assertEqual(got, {"1872904", "1873013", "1874000"})

    def test_no_main_batch_cuts_nothing(self):
        self.assertEqual(sap_shift.late_orders(ops(self.PREV + self.NIGHT + self.DUE), 10), set())

    def test_the_fold_drops_it_at_every_team(self):
        from app.routers.production import _scoped_faza
        o = ops(self.MAIN + self.NIGHT + self.DUE, "B0823")
        sku = {x["order"]: "S00000172" for x in o}
        for hour, n in ((None, 17), (10, 15)):
            self.assertEqual(len(_scoped_faza(o, sku, {}, [object()], {"B0823"},
                                              {"S00000172"}, closes=hour)), n)


class Fold(unittest.TestCase):
    SKU = {o: "F00000257" for o, _m in REAL}

    def _agg(self, scope, wc="B2942"):
        from app.routers.production import _scoped_faza
        from app.services.pp_calc import faza_quantities
        deliv = {o: 0.0 for o, _m in REAL}
        return faza_quantities(_scoped_faza(
            ops(REAL, wc), self.SKU, deliv, [object()], {wc}, {"F00000257"},
            shift=scope))[("F00000257", wc)]["plan_qty"]

    def test_each_shift_takes_its_own_batch(self):
        both = frozenset({"B2942"})
        self.assertEqual(self._agg(None), 80.0)
        self.assertEqual(self._agg(sap_shift.Scope(1, both)), 60.0)
        self.assertEqual(self._agg(sap_shift.Scope(2, both)), 20.0)

    def test_a_team_not_shared_keeps_everything(self):
        self.assertEqual(self._agg(sap_shift.Scope(2, frozenset({"B2942"})), wc="B2948"), 80.0)

    def test_stamp_copies(self):
        o = [{"order": "1"}, {"order": "9"}]
        out = sap_shift.stamp(o, {"1": "04:00"})
        self.assertEqual(out[0]["made"], "04:00")
        self.assertNotIn("made", o[0])
        self.assertIs(out[1], o[1])


class Parser(unittest.TestCase):
    def test_the_zaga_carries_the_release_time(self):
        import openpyxl
        from app.services.pp_parser import read_workbook_slices
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.append(["Заказ", "Материал", "Причина отказа", "Вариант изготовления",
                   "Количество заказа (GMEIN)", "ПоставлКоличество (GMEIN)",
                   "Подтвержденный выход продукции (GMEIN)", "Склад",
                   "Упр. прием. н/склад", "Время создания", "СрокНачала/Базис",
                   "БазисСрокКонца", "Краткий текст материала", "Системный статус"])
        ws.append(["1869338", "F00002304", "", "0001", 48, 5, 0, "S102", "2811",
                   time(17, 29, 34), datetime(2026, 12, 16), datetime(2026, 12, 18),
                   "Стич", "ДЕБЛ"])
        ws.append(["1869339", "S00001199", "", "0001", 20, 0, 0, "S102", "2811",
                   time(4, 26, 17), datetime(2026, 12, 16), datetime(2026, 12, 16),
                   "ПФ", "ДЕБЛ"])
        buf = BytesIO()
        wb.save(buf)
        zg = read_workbook_slices(buf.getvalue(), None, set(), set(), force_type="zaga")["zaga"]
        self.assertEqual(zg["order_made"], {"1869338": "17:29", "1869339": "04:26"})
        self.assertEqual(zg["order_due"]["1869338"], date(2026, 12, 18))
        self.assertEqual([r[9] for r in zg["rows"]], ["17:29", "04:26"])
        self.assertEqual(len(zg["columns"]), 10)


if __name__ == "__main__":
    unittest.main()
