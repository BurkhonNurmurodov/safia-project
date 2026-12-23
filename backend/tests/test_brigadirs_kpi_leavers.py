"""«Brigadirlar KPI» — a leaver whose reason HR excludes is listed and marked,
never read as counted (2026-12-23: 9 in the cell's row, 11 over the list).
No database needed.
"""
import unittest
from unittest import mock

from openpyxl import Workbook

from app.services import brigadirs_kpi_export as ex


class Leavers(unittest.TestCase):
    def test_the_workbook_says_who_was_counted(self):
        wb = Workbook()
        people = [{"name": "A", "code": "1911", "reason": "X", "counted": "owner"},
                  {"name": "B", "code": "1911", "reason": "Y", "counted": "reason"}]
        with mock.patch.object(ex, "_ordered", return_value=[]):
            ex._turnover(wb, {"payload": {"rows": [{"key": "m:1", "name": "Z"}],
                                          "turnover": {"cells": [], "leavers": {"m:1": people}}}})
        said = {r[2]: r[9] for r in wb["Ketganlar"].iter_rows(values_only=True) if r[2] in ("A", "B")}
        self.assertEqual(said, {"A": "Ha", "B": "Sabab hisobga olinmaydi"})


if __name__ == "__main__":
    unittest.main()
