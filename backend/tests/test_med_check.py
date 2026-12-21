"""«Tibbiy ko'rik» (docs/med-check.md): the last day to go, the calendar and
the states — the operator's rulings of 2026-12-21."""
import unittest
from datetime import date

from app.services import med_check as M


class _Visit:
    def __init__(self, visit_date, for_next):
        self.visit_date, self.for_next, self.set_by_name = visit_date, for_next, "Leader"


class GoBy(unittest.TestCase):
    def test_operators_example_steps_back_from_sunday(self):
        # The check ends 26 Dec 2026, so Verifix's next date is the 27th; the
        # 13th is a Sunday, so the last day to go is Saturday the 12th.
        self.assertEqual(date(2026, 12, 13).weekday(), 6)
        self.assertEqual(M.go_by(date(2026, 12, 27)), date(2026, 12, 12))

    def test_a_working_day_is_kept(self):
        self.assertEqual(M.go_by(date(2027, 1, 28)), date(2027, 1, 14))

    def test_fixed_holiday_steps_back(self):
        # 2027-03-21 (Navruz) is a Sunday anyway; 2028-03-21 is a Tuesday.
        self.assertEqual(M.go_by(date(2028, 4, 4)), date(2028, 3, 20))

    def test_eid_steps_back(self):
        # Ramazon hayit 2026 was 20 March (the decree), a Friday.
        self.assertIn(date(2026, 3, 20), M.holidays(2026))
        self.assertEqual(M.go_by(date(2026, 4, 3)), date(2026, 3, 19))

    def test_holiday_then_sunday(self):
        # 8 Dec 2025 is a Monday holiday, the 7th a Sunday → Saturday the 6th.
        self.assertEqual(M.go_by(date(2025, 12, 22)), date(2025, 12, 6))


class States(unittest.TestCase):
    NEXT = date(2026, 12, 27)          # last day to go: 12 Dec

    def state(self, now, next_d=NEXT, visit=None):
        return M.judge(now, next_d, visit)

    def test_no_date_is_red(self):
        j = self.state(date(2026, 12, 1), next_d=None)
        self.assertEqual(j["state"], "none")
        self.assertFalse(j["valid"])
        self.assertIsNone(j["go"])

    def test_ok_then_yellow_from_five_days(self):
        self.assertEqual(self.state(date(2026, 12, 6))["state"], "ok")
        j = self.state(date(2026, 12, 7))
        self.assertEqual((j["state"], j["dgo"]), ("soon", 5))
        j = self.state(date(2026, 12, 12))
        self.assertEqual((j["state"], j["dgo"]), ("soon", 0))

    def test_late_while_the_check_still_runs(self):
        j = self.state(date(2026, 12, 13))
        self.assertEqual((j["state"], j["dgo"], j["dexp"]), ("late", -1, 13))
        self.assertTrue(j["valid"])
        self.assertEqual(self.state(date(2026, 12, 26))["state"], "late")

    def test_expired_from_the_next_date(self):
        j = self.state(date(2026, 12, 27))
        self.assertEqual((j["state"], j["exp"], j["dexp"]), ("expired", "2026-12-26", -1))
        self.assertFalse(j["valid"])

    def test_waiting_then_noresult(self):
        visit = date(2026, 12, 10)
        self.assertEqual(self.state(date(2026, 12, 24), visit=visit)["state"], "waiting")
        j = self.state(date(2026, 12, 25), visit=visit)
        self.assertEqual(j["state"], "noresult")
        self.assertEqual(j["result_by"], "2026-12-24")

    def test_a_mark_retires_when_verifix_shows_a_new_date(self):
        v = _Visit(date(2026, 12, 10), self.NEXT)
        self.assertEqual(M.standing_visit(v, self.NEXT), date(2026, 12, 10))
        self.assertIsNone(M.standing_visit(v, date(2027, 6, 27)))
        self.assertIsNone(M.standing_visit(None, self.NEXT))
        # A worker marked while Verifix had no date keeps the mark until one comes.
        self.assertEqual(M.standing_visit(_Visit(date(2026, 12, 10), None), None), date(2026, 12, 10))


class Board(unittest.TestCase):
    def test_reads_only_working_people_with_the_marker(self):
        class Scope:
            def covers(self, c):
                return True

        class Q:
            def all(self):
                return []

        class DB:
            def query(self, *a):
                return Q()

        from app.services import turnover as tv
        org = {"med": 1,
               "divs": {"u1": {"raw_code": "7331", "name": "7331 Qadoqlash"},
                        "u2": {"raw_code": None, "name": "HR"}},
               "emps": {"1": {"name": "A B", "status": "W", "unit": "u1", "med_next": "2026-12-27",
                              "photo": "abc"},
                        "2": {"name": "C D", "status": "D", "unit": "u1"},
                        # Production workers only: a department in no cell is not listed.
                        "3": {"name": "E F", "status": "W", "unit": "u2", "med_next": "2026-12-27"}}}
        cell = {"id": 5, "code": "7331", "archived": False, "manager_id": 2, "brigadir": "X",
                "shift": 1, "factory_id": 1, "leader_id": 9, "leader": "L"}
        from unittest import mock
        with mock.patch("app.services.verifix_org.stored", return_value=(org, None)), \
                mock.patch("app.services.turnover.cell_map", return_value={tv.code_key("7331"): cell}), \
                mock.patch.object(M, "today", return_value=date(2026, 12, 21)):
            out = M.board(DB(), Scope(), can_mark=lambda c: False)
        self.assertTrue(out["ready"])
        self.assertEqual([r["id"] for r in out["rows"]], ["1"])
        r = out["rows"][0]
        self.assertEqual((r["state"], r["go"], r["cell"], r["photo"], r["mark"]),
                         ("late", "2026-12-12", 5, True, False))
        self.assertEqual(out["cells"][5]["leader_id"], 9)
        with mock.patch("app.services.verifix_org.stored", return_value=({**org, "med": None}, None)):
            self.assertFalse(M.board(DB(), Scope(), can_mark=lambda c: False)["ready"])


class AutoPlan(unittest.TestCase):
    """«Avto reja» (services/med_plan.py `place_all`)."""

    def setUp(self):
        from collections import Counter
        from app.services import med_plan as P
        self.P = P
        self.plant, self.cell = Counter(), Counter()
        self.first, self.until = date(2026, 12, 22), date(2027, 1, 9)

    def place(self, queue, cap=12, per_cell=2):
        return self.P.place_all(queue, self.plant, self.cell, lambda f: cap, per_cell,
                                self.first, self.until)

    def test_two_days_before_the_last_day_to_go(self):
        got, left = self.place([("a", date(2026, 12, 30), 1, 5)])
        self.assertEqual((got, left), ({"a": date(2026, 12, 28)}, []))

    def test_a_full_day_moves_earlier_then_later(self):
        self.cell[(5, date(2026, 12, 28))] = 2
        got, _ = self.place([("a", date(2026, 12, 30), 1, 5)])
        self.assertEqual(got["a"], date(2026, 12, 26))     # Sunday the 27th skipped
        for d in range(22, 29):
            self.plant[(1, date(2026, 12, d))] = 12
        got, _ = self.place([("b", date(2026, 12, 30), 1, 6)])
        self.assertEqual(got["b"], date(2026, 12, 29))     # every earlier day full → after, by the go-by day

    def test_late_goes_first_with_room_and_nothing_fits_is_left(self):
        got, _ = self.place([("a", date(2026, 12, 10), 1, 5)])
        self.assertEqual(got["a"], self.first)
        for d in range(22, 31):
            self.plant[(1, date(2026, 12, d))] = 12
        got, left = self.place([("b", date(2026, 12, 30), 1, 5)])
        self.assertEqual((got, left), ({}, ["b"]))

    def test_the_cell_limit_spreads_one_cell(self):
        q = [(x, date(2026, 12, 30), 1, 5) for x in "abc"]
        got, _ = self.place(q)
        self.assertEqual(sorted(got.values()), [date(2026, 12, 26), date(2026, 12, 28), date(2026, 12, 28)])

    def test_over_names_the_full_day(self):
        self.plant[(1, date(2026, 12, 28))] = 13
        bad = self.P.over(self.plant, self.cell, {"per_cell": 2, "per_day": {}, "default_per_day": 12},
                          [(1, 5, date(2026, 12, 28))])
        self.assertEqual((bad["what"], bad["date"]), ("plant", "2026-12-28"))


class Today(unittest.TestCase):
    def test_floor_is_dated_and_invalid_no_date_only_counted(self):
        from unittest import mock
        from app.services import med_plan as P
        rows = [
            {"id": "1", "cell": 5, "valid": False, "next": "2026-12-20", "dgo": -15, "state": "expired"},
            {"id": "2", "cell": 5, "valid": False, "next": None, "dgo": None, "state": "none"},
            {"id": "3", "cell": 5, "valid": True, "next": "2027-01-04", "dgo": 0, "state": "soon"},
            {"id": "4", "cell": 5, "valid": True, "next": "2027-06-04", "dgo": 150, "state": "ok"},
            {"id": "5", "cell": 5, "valid": False, "next": "2026-12-20", "dgo": -15, "state": "expired",
             "plan": {"date": "2026-12-21", "source": "floor", "by": "L"}},
        ]
        board = {"today": "2026-12-21", "at": None, "result_days": 14, "warn_days": 5, "ready": True,
                 "rows": rows, "cells": {}, "units": {}}
        pres = {k: {"in": "07:52", "here": True, "came": True} for k in ("1", "2", "4", "5")}
        with mock.patch.object(M, "board", return_value=board), \
                mock.patch.object(M, "today", return_value=date(2026, 12, 21)), \
                mock.patch.object(P, "presence", return_value=(pres, None)):
            out = P.today_view(None, None, can_mark=lambda c: True)
        got = {r["id"]: (r["floor"], r["due"]) for r in out["rows"]}
        self.assertEqual(got, {"1": (True, False), "3": (False, True), "5": (False, False)})
        self.assertEqual(out["nodate_in"], [5])
        self.assertEqual(len(out["week"]), 6)


if __name__ == "__main__":
    unittest.main()
