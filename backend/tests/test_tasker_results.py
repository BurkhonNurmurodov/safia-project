"""«Tasker natijalari»: a department's day score — КРУ cards only, a night's
00:30 round counted on the night before, both shifts as the mean of each
shift's day, a day with no inspection absent."""
import unittest
from datetime import date

from app.services.tasker_results import day_scores, kru_scores
from app.services.turnover import code_key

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


class KruScoresTest(unittest.TestCase):
    """KRU's own audits beside the self-score: placed on a cell by the audit
    KPI's rule (the FIRST code of ours in the name), counted when that cell is
    the department's on a shift asked; a day = the mean over shifts."""
    CMAP = {code_key("2811"): {"id": 1}, code_key("9422"): {"id": 2}, code_key("9122"): {"id": 3},
            code_key("4111"): {"id": 4}}
    CELLS = [{"id": 1, "shift": 1}, {"id": 2, "shift": 2}, {"id": 3, "shift": 1}]
    AUDITS = [
        {"id": 1, "day": date(2026, 12, 1), "workshop": "1 - 2811 - Фасовка", "workshop_id": 5, "rating": 80.0},
        {"id": 2, "day": date(2026, 12, 1), "workshop": "9422 - Фасовка самса,9122 - Цех", "workshop_id": 6,
         "rating": 100.0},
        {"id": 3, "day": date(2026, 12, 9), "workshop": "2811 - Фасовка", "workshop_id": 7, "rating": 70.0},
        {"id": 4, "day": date(2026, 12, 9), "workshop": "4111 - Пельмени", "workshop_id": 8, "rating": 10.0},
        {"id": 5, "day": date(2026, 11, 30), "workshop": "2811 - Фасовка", "workshop_id": 7, "rating": 0.0},
        {"id": 6, "day": date(2026, 12, 9), "workshop": "Келес морозильник", "workshop_id": 9, "rating": 5.0},
    ]

    def test_both_shifts(self):
        # 1 Dec: shift 1 = 80 (2811), shift 2 = 100 (9422 — the first code, never 9122) → 90.
        # 9 Dec: 70 only — 4111 is not the department's, a room on no cell counts for none.
        scores, n = kru_scores(self.AUDITS, self.CMAP, self.CELLS, {1, 2}, FIRST, LAST)
        self.assertEqual(scores, {"2026-12-01": 90.0, "2026-12-09": 70.0})
        self.assertEqual(n, 3)

    def test_one_shift(self):
        scores, n = kru_scores(self.AUDITS, self.CMAP, self.CELLS, {2}, FIRST, LAST)
        self.assertEqual((scores, n), ({"2026-12-01": 100.0}, 1))

    def test_one_department_audit_copied_onto_its_cells_counts_once(self):
        # KRU rates the department: 2811 and 9122 (both shift 1) carry the SAME
        # audit on 3 Dec (80) — one audit, not two — beside a second one at 60.
        audits = [
            {"id": 11, "day": date(2026, 12, 3), "workshop": "2811 - Фасовка", "workshop_id": 7, "rating": 80.0},
            {"id": 12, "day": date(2026, 12, 3), "workshop": "9122 - Цех", "workshop_id": 10, "rating": 80.0},
            {"id": 13, "day": date(2026, 12, 3), "workshop": "2811 - Фасовка", "workshop_id": 7, "rating": 60.0},
        ]
        scores, n = kru_scores(audits, self.CMAP, self.CELLS, {1}, FIRST, LAST)
        self.assertEqual((scores, n), ({"2026-12-03": 70.0}, 2))

    def test_an_axo_room_naming_the_cell_is_not_the_cells(self):
        # Production, December 2026 («Марьям цех A1464», 1-smena): the panel
        # rates Talipova's row 3 times, avg 96.51 %. «1 - Ахо оформления
        # пирожный 4611 (кру)» is AXO's area at 4611 — placed on 4611 it made
        # 5 audits, 90.6 % (2026-12-14).
        cmap = {code_key(k): {"id": i} for i, k in enumerate(["4611", "4612", "4613", "4614"], 1)}
        cells = [{"id": i, "shift": 1} for i in (1, 2, 3, 4)]
        tal, axo = "1 - 4611 - Оформ.Пир.глаз (кру) Талипова Мамура", "1 - Ахо оформления пирожный 4611 (кру)"
        audits = [{"id": i, "day": date(2026, 12, d), "workshop": w, "workshop_id": wid, "rating": r}
                  for i, (d, w, wid, r) in enumerate([(3, tal, 51, 97.48), (8, tal, 51, 96.7), (13, tal, 51, 95.36),
                                                      (3, axo, 380, 91.89), (12, axo, 380, 75.68)])]
        scores, n = kru_scores(audits, cmap, cells, {1}, FIRST, LAST)
        self.assertEqual(n, 3)
        self.assertEqual(round(sum(scores.values()) / len(scores), 2), 96.51)


if __name__ == "__main__":
    unittest.main()


class ViewerCutTest(unittest.TestCase):
    """A brigadir or a leader reads only the departments their cells stand in,
    on their own shift — whatever `shift` the request names (2026-12-08)."""
    DEPTS = [
        {"id": "A", "name": "A", "cells": [{"id": 11, "shift": 1}, {"id": 12, "shift": 2}, {"id": 13, "shift": 1}]},
        {"id": "B", "name": "B", "cells": [{"id": 21, "shift": 1}]},
    ]

    def _run(self, own, fn):
        from unittest import mock
        from app.routers import tasker_results as r
        with mock.patch.object(r, "scoped_manager_ids", return_value=None), \
             mock.patch.object(r.tasker_results, "departments", return_value=self.DEPTS), \
             mock.patch.object(r, "_own", return_value=own), \
             mock.patch.object(r.tasker_results, "month", side_effect=lambda db, b, f, shifts, cells: shifts):
            return fn(r)

    def test_brigadir_sees_own_departments_on_own_shift(self):
        depts, locked = self._run({11: 1}, lambda r: r._scope(None, {}, None))
        self.assertTrue(locked)
        self.assertEqual([(d["id"], [c["id"] for c in d["cells"]]) for d in depts], [("A", [11, 13])])

    def test_moved_leader_reads_the_shift_they_work(self):
        depts, _ = self._run({12: 1}, lambda r: r._scope(None, {}, None))
        self.assertEqual([c["id"] for c in depts[0]["cells"]], [11, 12, 13])

    def test_month_forces_own_shift_and_refuses_other_departments(self):
        from fastapi import HTTPException
        got = lambda shift: self._run({11: 1}, lambda r: r.get_month("A", "2026-12-01", shift, None, None, {}))
        self.assertEqual(got(None), {1})
        self.assertEqual(got(2), {1})
        with self.assertRaises(HTTPException):
            self._run({11: 1}, lambda r: r.get_month("B", "2026-12-01", None, None, None, {}))

    def test_managers_are_not_cut(self):
        depts, locked = self._run(None, lambda r: r._scope(None, {}, None))
        self.assertFalse(locked)
        self.assertEqual(len(depts), 2)
