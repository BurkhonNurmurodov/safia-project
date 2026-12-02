"""«Tasker natijalari»: a department's day score — КРУ cards only, a night's
00:30 round counted on the night before, both shifts as the mean of each
shift's day, a day with no inspection absent."""
import unittest
from datetime import date

from app.services.tasker_results import day_scores

KRU1, KRU2 = "КРУ чек лист (1-смена) ", "КРУ чек лист (2-смена)"


def _cl(type_name, name, *days):
    return {"type_name": type_name, "checklist_name": name,
            "daily": [{"day": d, "value": v} for d, v in days]}


BRANCHES = [{"branch_id": 7, "branch_name": "Цех 1.22", "checklists": [
    _cl(KRU1, "1.1 Сырье 09:30 - 10:30", ("2026-12-01", "80.0"), ("2026-12-02", "90")),
    _cl(KRU1, "1.2 Мойка 09:30 - 10:30", ("2026-12-01", "100.0")),
    _cl(KRU2, "1.1 Сырье 18:30 - 19:30", ("2026-12-01", "60.0")),
    _cl(KRU2, "3.1 Сырье 00:30 - 01:30", ("2026-12-02", "40.0"), ("2026-12-01", "99")),
    _cl("ВНУТРЕНЯЯ ЛОГИСТИКА", "Склад", ("2026-12-01", "0")),
    _cl(KRU1, "1.3 Логистика 09:30 - 10:30", ("2026-12-03", "Н/Д")),
]}, {"branch_id": 8, "checklists": [_cl(KRU1, "1.1 Сырье 09:30 - 10:30", ("2026-12-01", "10"))]}]

FIRST, LAST = date(2026, 12, 1), date(2026, 12, 31)


class DayScoresTest(unittest.TestCase):
    def test_day_shift(self):
        self.assertEqual(day_scores(BRANCHES, "7", {1}, FIRST, LAST),
                         {"2026-12-01": 90.0, "2026-12-02": 90.0})

    def test_night_reads_its_next_morning_and_drops_the_month_before(self):
        # 1 Dec night: 18:30 (60) + the 00:30 round dated 2 Dec (40); the 00:30
        # dated 1 Dec belongs to 30 Nov's night — outside the month.
        self.assertEqual(day_scores(BRANCHES, "7", {2}, FIRST, LAST), {"2026-12-01": 50.0})

    def test_both_shifts_are_the_mean_of_each_shifts_day(self):
        self.assertEqual(day_scores(BRANCHES, "7", {1, 2}, FIRST, LAST),
                         {"2026-12-01": 70.0, "2026-12-02": 90.0})


if __name__ == "__main__":
    unittest.main()
