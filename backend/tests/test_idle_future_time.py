"""An ojidaniya cannot be filed for a time that has not come yet
(routers/idle_cell._ends_in_future, 2026-11-29). Pure clock arithmetic."""
import unittest
from datetime import datetime

from app.routers.idle_cell import _ends_in_future, _TASHKENT

NOW = datetime(2026, 11, 29, 14, 0, tzinfo=_TASHKENT)


def hm(h, m=0):
    return h * 60 + m


class FutureTime(unittest.TestCase):
    def test_a_stop_still_ahead_today_is_refused(self):
        # the case the operator found: 16:52–17:00 filed at 14:00
        self.assertTrue(_ends_in_future("2026-11-29", hm(16, 52), 8, NOW))

    def test_a_stop_already_over_is_filed(self):
        self.assertFalse(_ends_in_future("2026-11-29", hm(13, 30), 30, NOW))

    def test_a_few_minutes_fast_clock_is_tolerated(self):
        self.assertFalse(_ends_in_future("2026-11-29", hm(13, 50), 15, NOW))   # 14:05
        self.assertTrue(_ends_in_future("2026-11-29", hm(13, 50), 16, NOW))    # 14:06

    def test_yesterdays_night_stop_past_midnight_is_filed(self):
        self.assertFalse(_ends_in_future("2026-11-28", hm(22), 300, NOW))      # → 03:00

    def test_yesterdays_stop_carried_past_now_is_refused(self):
        self.assertTrue(_ends_in_future("2026-11-28", hm(23), hm(16), NOW))    # → 15:00 today


if __name__ == "__main__":
    unittest.main()
