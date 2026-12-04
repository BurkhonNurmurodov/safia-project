"""«Brak» — reading the defect sheet's rows (`services/brak_parse.py`).

Everything here is pure: a header row, a few cells, and what they become. The
cases are the sheet's own spellings, copied from it on 2026-12-04.
"""
import os
import sys
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.services import brak_parse as bp  # noqa: E402

HEADER = [
    "Дата", "Имя", "Фамиля", "Направление", "Филиал", "Управляющий", "Территориальный менеджер", "Ячейка",
    "Название ячейки", "Бригадир", "Продукт", "Номер партии", "Ед/изм", "Цена(сум)", "Количество брака",
    "Дата производства", "Срок годности до", "Причина брака", "Категория брака", "Количество партии",
    "Ф,И,О,/Компания (виновный)", "Принятое решение", "Сап Код", "Общая сумма", "Неделя", "ID",
    "Ответственный руководитель", "Статус принятой меры", "Реальные цены", "Реальная стоимость", "Date",
    "category 2", "who paid", "комментарии", "год", "месяц", "САП код", "Продуктовое направление",
]


class Columns(unittest.TestCase):
    def test_every_field_is_found_by_its_header(self):
        cols = bp.find_columns(HEADER)
        self.assertEqual(cols["stamp"], 0)
        self.assertEqual(cols["cell"], 7)            # «Ячейка», not «Название ячейки»
        self.assertEqual(cols["unit"], 12)
        self.assertEqual(cols["qty"], 14)
        self.assertEqual(cols["guilty"], 20)
        self.assertEqual(cols["sap"], 22)            # the form's column, not the lookup far right
        self.assertEqual(cols["cost"], 29)
        self.assertEqual(cols["paid"], 32)
        self.assertFalse([f for f in bp.REQUIRED if f not in cols])

    def test_a_moved_column_is_still_found(self):
        moved = ["ID", "Продукт", "Количество брака", "Дата"]
        self.assertEqual(bp.find_columns(moved), {"ext_id": 0, "product": 1, "qty": 2, "stamp": 3})

    def test_a_sheet_that_is_not_the_form(self):
        cols = bp.find_columns(["Филиал", "Управляющий", "Территориальный менеджер"])
        self.assertEqual([f for f in bp.REQUIRED if f not in cols], list(bp.REQUIRED))


class Cells(unittest.TestCase):
    def test_numbers_as_the_sheet_types_them(self):
        self.assertEqual(bp.parse_num("21908,2"), 21908.2)
        self.assertEqual(bp.parse_num("13 123 212,56"), 13123212.56)
        self.assertEqual(bp.parse_num("13\xa0123\xa0212,56"), 13123212.56)
        self.assertEqual(bp.parse_num(9500), 9500.0)
        self.assertEqual(bp.parse_num("0,499"), 0.499)
        for bad in ("#N/A", "#VALUE!", "", None, "компания", True):
            self.assertIsNone(bp.parse_num(bad), bad)

    def test_the_filing_stamp(self):
        self.assertEqual(bp.parse_stamp("15.09.2025 16:17:55"), (date(2025, 9, 15), 16 * 3600 + 17 * 60 + 55))
        self.assertEqual(bp.parse_stamp("17.10.2026 6:32:43"), (date(2026, 10, 17), 6 * 3600 + 32 * 60 + 43))
        self.assertEqual(bp.parse_stamp("2026-10-31"), (date(2026, 10, 31), None))
        # a date-time serial: 31.10.2026 12:00
        self.assertEqual(bp.parse_stamp(46326.5), (date(2026, 10, 31), 12 * 3600))
        self.assertEqual(bp.parse_stamp(46326), (date(2026, 10, 31), None))
        for bad in ("", None, "вчера", 12, "32.13.2026"):
            self.assertEqual(bp.parse_stamp(bad), (None, None), bad)

    def test_spreadsheet_errors_are_empty_cells(self):
        self.assertEqual(bp.clean("#N/A"), "")
        self.assertEqual(bp.clean("  Торт   Микс \n"), "Торт Микс")
        self.assertEqual(bp.clean(1711.0), "1711")
        self.assertEqual(bp.clean(None), "")


class Folding(unittest.TestCase):
    def test_units(self):
        for typed, want in (("ШТ", "шт"), ("шт ", "шт"), ("КГ", "кг"), ("кг ", "кг"), ("cет", "сет"),
                            ("сет ", "сет"), ("кусок ", "кусок"), ("Л", "л"), ("15000", ""), ("", "")):
            self.assertEqual(bp.norm_unit(typed), want, typed)

    def test_the_cause_picklist_has_one_spelling_each(self):
        for typed, want in (
            ("техкарта", "техкарта"), ("тех карта", "техкарта"),
            ("повредили", "повредили"), ("ПОВРЕДИЛ", "повредили"), ("Повредили", "повредили"),
            ("уронили", "уронили"), ("уронил", "уронили"),
            ("ИСГ (истек срок годности)", "исг"),
            ("остатки", "остатки"), ("остатка", "остатки"), ("обрезки", "обрезки"),
            ("инородный предмет-волос", "инородный предмет"),
            ("испорчен", "испорченное"), ("Дегустация", "дегустация"), ("сырьё", "сырье"),
            ("Без маркировки", "без маркировки"), ("спецзаказ", "спецзаказ"), ("", ""), ("#N/A", ""),
        ):
            self.assertEqual(bp.norm_category(typed), want, typed)

    def test_forty_spellings_of_six_decisions(self):
        for typed, want in (
            ("утилизация", "utilize"),
            ("в столовую ( к чаю или переработка)", "canteen"),
            ("в столовую (к чаю или переработка)", "canteen"),
            ("отдали к чаю", "canteen"), ("к чаю", "canteen"),
            ("С одобрением технолога отдали на переработку", "canteen"),
            ("С одобрением отдали на продажу( к чаю или переработка)", "canteen"),
            ("одобрение на использование", "approved"),
            ("С одобрением отдали на использование ", "approved"),
            ("реставрация", "restore"), ("реставрация(С одобрением технолога)", "restore"),
            ("раздача персоналу", "staff_give"),
            ("продажа персоналу", "staff_sell"), ("С одобрением технолога продажа персоналу ", "staff_sell"),
            ("С одобрением отдали на продажу", "sale"), ("написали одобрение на продажу", "sale"),
            ("с одобрением лидера отправили по торговым точкам", "sale"),
            ("", "none"), (" ", "none"), ("не знаю", "other"),
        ):
            self.assertEqual(bp.norm_decision(typed), want, typed)
            self.assertIn(bp.norm_decision(typed), bp.DECISIONS)

    def test_who_paid(self):
        self.assertEqual(bp.norm_paid("company"), "company")
        self.assertEqual(bp.norm_paid("employee"), "employee")
        self.assertEqual(bp.norm_paid(None), "none")
        self.assertEqual(bp.norm_paid("#N/A"), "none")


class Unusual(unittest.TestCase):
    def _rows(self, qtys, product="Эклер", unit="кг"):
        return [{"product": product, "unit": unit, "qty": q} for q in qtys]

    def test_a_lost_comma_is_marked_and_left_as_typed(self):
        rows = self._rows([1.2, 1.9, 2.5, 35.273, 1.4, 6219])
        self.assertEqual(bp.mark_unusual(rows), 1)
        self.assertEqual([r["unusual"] for r in rows], [False] * 5 + [True])
        self.assertEqual(rows[-1]["qty"], 6219)                 # never corrected
        self.assertAlmostEqual(rows[0]["usual_qty"], 2.2)       # the median of the six

    def test_too_few_records_state_no_usual_quantity(self):
        rows = self._rows([1, 1, 1, 5000])
        self.assertEqual(bp.mark_unusual(rows), 0)
        self.assertIsNone(rows[0]["usual_qty"])

    def test_the_same_product_in_another_unit_is_another_product(self):
        rows = self._rows([2, 2, 2, 2, 2]) + self._rows([300], unit="шт")
        self.assertEqual(bp.mark_unusual(rows), 0)
        self.assertEqual(rows[0]["usual_qty"], 2)
        self.assertIsNone(rows[-1]["usual_qty"])

    def test_a_row_without_a_quantity(self):
        rows = self._rows([2, 2, 2, 2, 2, None, 0])
        self.assertEqual(bp.mark_unusual(rows), 0)
        self.assertFalse(rows[-2]["unusual"])

    def test_exactly_the_factor_counts(self):
        rows = self._rows([1, 1, 1, 1, 1, 1, bp.UNUSUAL_FACTOR, bp.UNUSUAL_FACTOR - 1])
        bp.mark_unusual(rows)
        self.assertEqual([r["unusual"] for r in rows[-2:]], [True, False])


if __name__ == "__main__":
    unittest.main()
