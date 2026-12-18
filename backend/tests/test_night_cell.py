"""services/night_cell.py — a day cell's night-schedule people count in its
night cell's unit (Artikova Masuda's day cells → 2812, 2026-12-18; every
day cell of hers and from 17 Dec since that afternoon)."""
import unittest
from datetime import date

from app.services import night_cell, verifix

K = verifix._code_key
DAY = date(2026, 12, 18)


def cells(unit_2812=32):
    return {K("2811"): {"id": 117, "code": "2811", "manager_id": 2},
            K("2812"): {"id": 118, "code": "2812", "manager_id": unit_2812},
            K("7313"): {"id": 120, "code": "7313", "manager_id": 2},
            K("9999"): {"id": 999, "code": "9999", "manager_id": 2}}


def entry(schedule, begin=None):
    days = [{"date": "18.12.2026", "begin_time": begin}] if begin else []
    return {"ts": {"schedule": schedule, "days": days}, "m": []}


HOMES = {"day": (2, K("2811")), "night": (2, K("2811")), "nodata": (2, K("2811")),
         "d7313": (2, K("7313")), "n2812": (32, K("2812")), "other": (2, K("9999"))}
STORE = {"day": entry("08-00 до 17-00"), "night": entry("20-00 до 08-00"),
         "d7313": entry("20-00 до 08-00"), "n2812": entry("20-00 до 08-00"),
         "other": entry("20-00 до 08-00")}


class NightCell(unittest.TestCase):
    def test_night_schedule_moves_to_the_night_cell(self):
        out = night_cell.redirect(HOMES, cells(), STORE, DAY)
        self.assertEqual(out["night"], (32, K("2812")))

    def test_day_schedule_and_unknown_stay(self):
        out = night_cell.redirect(HOMES, cells(), STORE, DAY)
        self.assertEqual(out["day"], (2, K("2811")))
        self.assertEqual(out["nodata"], (2, K("2811")))

    def test_every_day_cell_of_hers_sends_its_night_people(self):
        out = night_cell.redirect(HOMES, cells(), STORE, DAY)
        self.assertEqual(out["d7313"], (32, K("2812")))

    def test_other_cells_untouched(self):
        out = night_cell.redirect(HOMES, cells(), STORE, DAY)
        self.assertEqual(out["other"], (2, K("9999")))
        self.assertEqual(out["n2812"], (32, K("2812")))

    def test_begin_time_wins_over_the_name(self):
        store = {"x": entry("08-00 до 17-00", begin="18.12.2026 20:00:00")}
        out = night_cell.redirect({"x": (2, K("2811"))}, cells(), store, DAY)
        self.assertEqual(out["x"], (32, K("2812")))

    def test_before_from_nothing_moves(self):
        out = night_cell.redirect(HOMES, cells(), STORE, date(2026, 12, 16))
        self.assertIs(out, HOMES)

    def test_the_split_day_moves(self):
        out = night_cell.redirect(HOMES, cells(), STORE, date(2026, 12, 17))
        self.assertEqual(out["night"], (32, K("2812")))

    def test_same_unit_nothing_moves(self):
        out = night_cell.redirect(HOMES, cells(unit_2812=2), STORE, DAY)
        self.assertIs(out, HOMES)

    def test_candidates_for_the_night_unit_only(self):
        self.assertEqual(night_cell.candidates(HOMES, cells(), DAY, 32),
                         {"day", "night", "nodata", "d7313"})
        self.assertEqual(night_cell.candidates(HOMES, cells(), DAY, 2), set())

    def test_is_night_edges(self):
        self.assertTrue(night_cell.is_night({"schedule": "17-00 до 02-00"}, DAY))
        self.assertTrue(night_cell.is_night({"schedule": "00-00 до 08-00"}, DAY))
        self.assertFalse(night_cell.is_night({"schedule": "08-00 до 20-00"}, DAY))
        self.assertFalse(night_cell.is_night({"schedule": ""}, DAY))


if __name__ == "__main__":
    unittest.main()
