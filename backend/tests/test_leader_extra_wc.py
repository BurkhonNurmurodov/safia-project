"""leader_extra_wc — a team given to a leader beyond their cells (2026-12-21)."""
import unittest
from datetime import date

from app.services import leader_extra_wc as x


class LeaderExtraWc(unittest.TestCase):
    def test_marjona_gets_b0828_in_her_unit_from_the_21st(self):
        self.assertEqual(x.codes(None, 332, date(2026, 12, 21), unit=9), {"B0828"})
        self.assertEqual(x.codes(None, 332, None, unit=9), {"B0828"})

    def test_not_before_the_day_nor_in_another_unit_nor_for_others(self):
        self.assertEqual(x.codes(None, 332, date(2026, 12, 20), unit=9), set())
        self.assertEqual(x.codes(None, 332, date(2026, 12, 21), unit=17), set())
        self.assertEqual(x.codes(None, 333, date(2026, 12, 21), unit=9), set())


if __name__ == "__main__":
    unittest.main()
