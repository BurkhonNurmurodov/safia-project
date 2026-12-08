"""A фаза step SAP counts in grams is read as kilograms (2026-12-08, the
operator) — `pp_parser.GRAM_TO_KG` at the read, and `production._load_slices`
for a slice stored before the unit was kept."""
from __future__ import annotations

import unittest
from datetime import date, datetime
from io import BytesIO
from types import SimpleNamespace

import openpyxl

from app.services.pp_parser import GRAM_TO_KG, read_workbook_slices

HEAD = ("Заказ", "Операция", "Ресурс", "КраткТекст операции", "Количество операции (MEINH)",
        "ЕдиницИзмеренОперац (=MEINH)", "Системный статус", "СамРанДатаНчлВыполнен",
        "СамРанЗплДатаКнцВыплн", "ПодтвВыходПрод (MEINH)", "Описание рабочего места")
D8 = datetime(2026, 12, 8)


def _faza(rows) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "фаза"
    ws.append(HEAD)
    for r in rows:
        ws.append(r)
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


class ReadAsKg(unittest.TestCase):
    def test_a_gram_step_is_read_in_kg_and_others_as_they_are(self):
        content = _faza([
            ("1860347", "0020", "A2731", "Муравейник", 16200, "Г", "ДЕБЛ", D8, D8, 1250, "x"),
            ("1860348", "0040", "A1232", "Муравейник", 108, "ШТ", "ДЕБЛ", D8, D8, 0, "x"),
            ("1860349", "0010", "A1231", "Крем", 35.5, "КГ", "ДЕБЛ", D8, D8, 0, "x"),
        ])
        raw = read_workbook_slices(content, date(2026, 12, 8), set(), set(), "faza")["faza"]["raw"]
        by = {r["order"]: r for r in raw}
        self.assertEqual((by["1860347"]["plan"], by["1860347"]["conf"]), (16.2, 1.25))
        self.assertEqual(by["1860347"]["unit"], GRAM_TO_KG)
        self.assertEqual((by["1860348"]["plan"], by["1860348"]["unit"]), (108, "ШТ"))
        self.assertEqual((by["1860349"]["plan"], by["1860349"]["unit"]), (35.5, "КГ"))


class _Q:
    def __init__(self, ups):
        self.ups = ups

    def filter(self, *a, **k):
        return self

    def all(self):
        return self.ups


class StoredBeforeTheUnit(unittest.TestCase):
    def test_an_old_row_of_a_gram_step_is_converted_and_others_are_not(self):
        from app.routers.production import _load_slices
        old = SimpleNamespace(date=date(2026, 12, 7), file_type="faza", manager_id=None, rows=[
            ["1859393", "0020", "A2731", "F00002080", "М", 27000, "", "2026-12-07", 0],
            ["1859394", "0040", "A1232", "F00002080", "М", 108, "", "2026-12-07", 0],
        ])
        new = SimpleNamespace(date=date(2026, 12, 8), file_type="faza", manager_id=None, rows=[
            ["1860347", "0020", "A2731", "F00002080", "М", 16.2, "", "2026-12-08", 0, GRAM_TO_KG],
            ["1860350", "0040", "A1232", "F00002080", "М", 54, "", "2026-12-08", 0, "ШТ"],
        ])
        db = SimpleNamespace(query=lambda *_: _Q([old, new]))
        ops = _load_slices(db, date(2026, 12, 1), date(2026, 12, 9))["ops"]
        plan = {o["order"]: o["plan"] for d in ops.values() for o in d}
        self.assertEqual(plan, {"1859393": 27.0, "1859394": 108, "1860347": 16.2, "1860350": 54})


class MergedSliceLinesUp(unittest.TestCase):
    def test_an_old_slice_is_padded_to_the_unit_column(self):
        from app.routers.production import FAZA_COLUMNS, merge_slice_rows
        rows, added = merge_slice_rows(
            [["1", "0020", "A2731", "S", "n", 5, "", "2026-12-07", 0]],
            [{"order": "2", "op": "0020", "wc": "A2731", "name": "n", "plan": 1.5,
              "status": "", "date": "2026-12-07", "conf": 0, "unit": GRAM_TO_KG}],
            set(), {"2": "S"})
        self.assertEqual(added, 1)
        self.assertTrue(all(len(r) == len(FAZA_COLUMNS) for r in rows))
        self.assertEqual(rows[1][9], GRAM_TO_KG)


if __name__ == "__main__":
    unittest.main()
