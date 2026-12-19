"""Artikova Masuda's A1232: F00000982 / F00000983 SAP pieces read as kg at
140 g a piece from 2026-12-19 (`pp_calc.STEP_MULT` + `STEP_MULT_SINCE`)."""
import unittest
from datetime import date

from app.services.pp_calc import line_sap, step_mult


class PiecesToKg(unittest.TestCase):
    def test_21_pieces_read_3_kg_rounded_up_from_the_19th(self):
        q = {"sap_plan": 21.0, "sap_actual": 10.0}
        for sku in ("F00000982", "F00000983"):
            got = line_sap(q, None, sku, "A1232", date(2026, 12, 19))
            self.assertEqual((got["sap_plan"], got["sap_actual"]), (3, 2))
        got = line_sap({"sap_plan": 22.0, "sap_actual": 0.0}, None, "F00000982", "A1232", date(2026, 12, 19))
        self.assertEqual((got["sap_plan"], got["sap_actual"]), (4, 0))

    def test_before_the_19th_pieces_stay_unrounded(self):
        got = line_sap({"sap_plan": 21.0, "sap_actual": 0.0}, None, "F00000982", "A1232", date(2026, 12, 18))
        self.assertEqual(got["sap_plan"], 21.0)

    def test_earlier_days_and_other_teams_are_untouched(self):
        self.assertEqual(step_mult(date(2026, 12, 18), "F00000982", "A1232"), 1)
        self.assertEqual(step_mult(date(2026, 12, 19), "F00000982", "A1231"), 1)
        self.assertEqual(step_mult(date(2026, 12, 19), "F00001220", "A0081"), 3)
