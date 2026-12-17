"""«Tasker natijalari»: a department's day score — КРУ cards only, a night's
00:30 round counted on the night before, both shifts as the mean of each
shift's day, a day with no inspection absent."""
import unittest
from datetime import date

from datetime import datetime

from app.services.tasker_results import day_scores, kru_scores, rounds_of, shift_cards
from app.services.verifix import TZ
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



class MissedRoundsTest(unittest.TestCase):
    """2026-12-17, the operator: «Show missed rounds». Мясной Отдел's 16 Dec
    read 100 % on the chart while its whole first round had no inspection, so
    every leader of it lost task 4. Each day sets the cards Tasker's list says
    the department owes against the ones it inspected — task 4's own reading."""
    SEC = ("Сырье (Бозорлик)", "Цехни текшируви", "Логистика", "Мойка")
    TIMES = {1: "09:30 - 10:30", 2: "11:30 - 12:30", 3: "14:30 - 15:30"}

    def _list(self):
        """Мясной Отдел's card list: three rounds × six cards, day shift."""
        cl = [{"type_name": KRU1, "checklist_name": f"{r}.{i} {s} {t}", "is_active": True,
               "type_is_active": True, "is_removed": False, "removed_at": None}
              for r, t in self.TIMES.items()
              for i, s in enumerate(("Холодильник", *self.SEC, "Инвентарь"), start=1)]
        return [{"branch_id": "m", "branch_name": "Мясной Отдел", "checklists": cl}]

    def _inspected(self, plan):
        """{day: rounds inspected} → one month read of `/checklists/daily`."""
        cl = []
        for r, t in self.TIMES.items():
            for i, s in enumerate(("Холодильник", *self.SEC), start=1):
                days = [(d, "100") for d, rounds in plan.items() if r in rounds]
                if days:
                    cl.append(_cl(KRU1, f"{r}.{i} {s} {t}", *days))
        return [{"branch_id": "m", "checklists": cl}]

    def test_a_missed_first_round_is_named_though_the_score_is_100(self):
        plan = {"2026-12-15": (1, 2, 3), "2026-12-16": (2, 3), "2026-12-17": (1,)}
        branches = self._inspected(plan)
        self.assertEqual(day_scores(branches, "m", {1}, FIRST, LAST)["2026-12-16"], 100.0)
        kept = shift_cards(branches, FIRST, LAST)["m"]
        now = datetime(2026, 12, 17, 12, 30, tzinfo=TZ)
        out = rounds_of(self._list(), kept, "m", {1}, FIRST, LAST, now)
        d16 = out["days"]["2026-12-16"]["1"]
        self.assertEqual(len(d16["owed"]), 12)          # Холодильник, Инвентарь never
        self.assertEqual(d16["missing"], ["1. Сырье", "1. Цехни текшируви", "1. Логистика", "1. Мойка"])
        self.assertFalse(d16["open"])
        self.assertEqual(out["days"]["2026-12-15"]["1"]["missing"], [])
        # Today is still running: rounds 2–3 not yet in, never counted as missed.
        self.assertTrue(out["days"]["2026-12-17"]["1"]["open"])
        # Every past day of the month is judged: 1–14 Dec had nothing at all.
        self.assertEqual((out["full"], out["judged"]), (1, 16))
        self.assertEqual(out["times"], {"1": {"1": "09:30", "2": "11:30", "3": "14:30"}})
        self.assertNotIn("2026-12-18", out["days"])

    def test_a_night_is_judged_with_its_next_morning(self):
        night = [{"branch_id": "n", "checklists": [
            _cl(KRU2, "1.2 Сырье 18:30 - 19:30", ("2026-12-16", "90")),
            _cl(KRU2, "3.2 Сырье 00:30 - 01:30", ("2026-12-17", "90")),
            _cl(KRU2, "Сырье 02:30 - 03:30", ("2026-12-16", "90")),   # unnumbered: never read
        ]}]
        kept = shift_cards(night, FIRST, LAST)["n"]["2"]
        self.assertEqual(set(kept), {"2026-12-16"})
        cards = [{"branch_id": "n", "checklists": [
            {"type_name": KRU2, "checklist_name": n, "is_active": True, "type_is_active": True}
            for n in ("1.2 Сырье 18:30 - 19:30", "3.2 Сырье 00:30 - 01:30")]}]
        # At 08:00 the 16 Dec night is not over yet; at 09:00 it is.
        early = rounds_of(cards, {"2": kept}, "n", {2}, FIRST, LAST, datetime(2026, 12, 17, 8, 0, tzinfo=TZ))
        self.assertTrue(early["days"]["2026-12-16"]["2"]["open"])
        late = rounds_of(cards, {"2": kept}, "n", {2}, FIRST, LAST, datetime(2026, 12, 17, 9, 0, tzinfo=TZ))
        self.assertEqual(late["days"]["2026-12-16"]["2"], {"owed": ["1. Сырье", "3. Сырье"], "missing": [],
                                                           "open": False})

    def test_a_department_owing_nothing_is_not_judged(self):
        out = rounds_of([], {}, "x", {1}, FIRST, LAST, datetime(2026, 12, 17, 12, tzinfo=TZ))
        self.assertEqual((out["days"], out["full"], out["judged"], out["times"]), ({}, 0, 0, {}))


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

    def test_axo_areas_count_for_no_department(self):
        # Maksumov Sanjar, 15 Dec 2026: «1 - Ахо бисконти 8911 (кру)» names his
        # cell but is AXO's area (54.05) — left out, any case; his team's own
        # workshop counts, and a name merely containing the letters is no AXO.
        audits = [
            {"id": 21, "day": date(2026, 12, 15), "workshop": "1 - Ахо бисконти 2811 (кру)", "workshop_id": 401,
             "rating": 54.05},
            {"id": 22, "day": date(2026, 12, 15), "workshop": "2- АХО фасовка 2811 (кру)", "workshop_id": 402,
             "rating": 10.0},
            {"id": 23, "day": date(2026, 12, 14), "workshop": "1 - 2811 бисконти (кру) Максумов Санжар",
             "workshop_id": 227, "rating": 98.99},
            {"id": 24, "day": date(2026, 12, 16), "workshop": "1 - 9122 Сахоба (кру)", "workshop_id": 12,
             "rating": 90.0},
        ]
        scores, n = kru_scores(audits, self.CMAP, self.CELLS, {1}, FIRST, LAST)
        self.assertEqual((scores, n), ({"2026-12-14": 98.99, "2026-12-16": 90.0}, 2))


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
