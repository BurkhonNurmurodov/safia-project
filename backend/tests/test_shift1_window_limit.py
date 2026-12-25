"""A shift-1 task window may close at 22:00 (`leader_ai.WINDOW_LIMIT`, 2026-12-24).

The shift's default window stays 07:00–20:00; only how late a task's OWN window
may end moved, and only on shift 1.

    ./venv/bin/python -m unittest tests.test_shift1_window_limit
"""
import unittest

from app.services import leader_ai, leader_close


class Shift1WindowLimit(unittest.TestCase):
    def test_a_shift1_window_may_end_at_22(self):
        self.assertTrue(leader_ai.window_fits_shift(1, ("15:00", "22:00")))
        self.assertFalse(leader_ai.window_fits_shift(1, ("15:00", "22:01")))
        self.assertFalse(leader_ai.window_fits_shift(1, ("06:59", "22:00")))

    def test_the_default_and_the_other_clocks_did_not_move(self):
        self.assertEqual(leader_ai.shift_window(1), ("07:00", "20:00"))
        self.assertFalse(leader_ai.window_fits_shift(None, ("15:00", "22:00")))
        for sh in (2, 3):
            lo, hi = leader_ai.shift_window(sh)
            self.assertEqual(leader_ai.window_limit(sh), (lo, hi))
            self.assertTrue(leader_ai.window_fits_shift(sh, (lo, hi)))
            late = f"{hi[:3]}01"
            self.assertFalse(leader_ai.window_fits_shift(sh, (lo, late)))

    def test_a_22_deadline_closes_the_task_at_22(self):
        self.assertEqual(leader_close.task_deadline({"deadline": "22:00"}, 1), "22:00")
        self.assertEqual(
            leader_close.task_deadline({"window": ("15:00", "22:00")}, 1), "22:00")


if __name__ == "__main__":
    unittest.main()
