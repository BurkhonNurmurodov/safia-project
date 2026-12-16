"""A SAP order counts for the shift it was released for (`services/sap_shift`,
2026-12-16): «Время создания» before 15:00 → shift 1, from 15:00 → shift 2,
on Abdukarimov Sanjar's unit only.

    ./venv/bin/python -m unittest tests.test_sap_shift
"""
from __future__ import annotations

import unittest
from datetime import date, datetime, time
from io import BytesIO
from types import SimpleNamespace as NS

from app.services import sap_shift


class ShiftOf(unittest.TestCase):
    def test_the_cut_is_15(self):
        for made, s in (("00:00", 1), ("03:23", 1), ("09:00", 1), ("14:59", 1),
                        ("15:00", 2), ("17:29", 2), ("21:49", 2), ("23:59", 2)):
            self.assertEqual(sap_shift.shift_of(made), s, made)
        for made in (None, "", "x", "25:00"):
            self.assertIsNone(sap_shift.shift_of(made), made)

    def test_unit_shift(self):
        units = {3: NS(name="Абдукаримов Санжар", shift=1),
                 4: NS(name="Abdukarimov Sanjar OF", shift=2),
                 5: NS(name="Abdukarimov Sanjar", shift=None),
                 11: NS(name="Talipova Mamura", shift=1)}
        db = NS(get=lambda _cls, mid: units.get(mid))
        d = date(2026, 12, 16)
        self.assertIsNone(sap_shift.unit_shift(db, 3, d))   # taken back: no unit named
        from unittest import mock
        with mock.patch.object(sap_shift, "UNITS", ("Abdukarimov Sanjar",)):
            self._named(db, d)

    def _named(self, db, d):
        self.assertEqual(sap_shift.unit_shift(db, 3, d), 1)
        self.assertEqual(sap_shift.unit_shift(db, 4, d), 2)
        self.assertIsNone(sap_shift.unit_shift(db, 5, d))           # no shift set
        self.assertIsNone(sap_shift.unit_shift(db, 11, d))          # not named
        self.assertIsNone(sap_shift.unit_shift(db, 3, date(2026, 12, 15)))


class Fold(unittest.TestCase):
    OPS = [{"order": "1", "op": "0020", "wc": "A2891", "plan": 20.0, "made": "17:19"},
           {"order": "2", "op": "0020", "wc": "A2891", "plan": 65.0, "made": "21:49"},
           {"order": "3", "op": "0020", "wc": "A2891", "plan": 42.0, "made": "04:26"},
           {"order": "4", "op": "0020", "wc": "A2891", "plan": 7.0}]       # time unknown
    SKU = {"1": "S00001199", "2": "S00001199", "3": "S00001199", "4": "S00001199"}
    DELIV = {"1": 1.0, "2": 2.0, "3": 3.0, "4": 4.0}

    def _agg(self, shift):
        from app.routers.production import _scoped_faza
        from app.services.pp_calc import faza_quantities
        return faza_quantities(_scoped_faza(
            self.OPS, self.SKU, self.DELIV, [object()], {"A2891"}, {"S00001199"},
            shift=shift))[("S00001199", "A2891")]

    def test_each_shift_takes_its_own_orders(self):
        a = self._agg(None)
        self.assertEqual((a["plan_qty"], a["actual_qty"]), (134.0, 10.0))
        a = self._agg(1)
        self.assertEqual((a["plan_qty"], a["actual_qty"]), (49.0, 7.0))
        a = self._agg(2)
        self.assertEqual((a["plan_qty"], a["actual_qty"]), (92.0, 7.0))

    def test_stamp_copies(self):
        ops = [{"order": "1"}, {"order": "9"}]
        out = sap_shift.stamp(ops, {"1": "04:00"})
        self.assertEqual(out[0]["made"], "04:00")
        self.assertNotIn("made", ops[0])
        self.assertIs(out[1], ops[1])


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
