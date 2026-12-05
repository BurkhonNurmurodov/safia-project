"""«Brigadirlar reytingi» — Tasker, KRU and the technical audit per brigadir
(2026-12-03, the operator: «add Tasker, KRU and Tech audit», all three in the
score).

A unit's figures are «Hisobotlar»' three with that brigadir picked: Tasker and
KRU are the dots «Tasker natijalari» draws for the departments holding the
unit's cells (`tasker_results.unit_dots` — one unit's month equals
`averages(unit_ids=[unit])`), the technical audit is every audit of the unit's
ranked cells (`tech_audit.unit_ratings`). `brigadir_board.dot_means` buckets
the dots by the board's periods. The stores are mocked: no database needed.
"""
import unittest
from datetime import date, datetime
from types import SimpleNamespace
from unittest import mock

from app.services import brigadir_board as bb, panel_audits, tasker_results, tech_audit
from app.services.turnover import code_key
from app.services.verifix import TZ

NOV = date(2026, 11, 1)
OCT = date(2026, 10, 1)


def _cell(cid, code, shift, unit):
    return {"id": cid, "code": code, "shift": shift, "unit_id": unit, "unit": f"U{unit}", "factory_id": 1}


DEPTS = [
    {"id": "A", "name": "A", "cells": [_cell(1, "7416", 1, 10)]},
    # B holds a cell of each unit: each unit reads its own cell, on its own shift.
    {"id": "B", "name": "B", "cells": [_cell(2, "9422", 1, 10), _cell(3, "9122", 2, 20)]},
]
SCORES = {
    "A": {"1": {"2026-11-03": 90.0, "2026-11-04": 80.0}, "2": {"2026-11-03": 10.0}},
    "B": {"1": {"2026-11-03": 100.0}, "2": {"2026-11-03": 80.0, "2026-11-12": 70.0}},
}
CMAP = {code_key(c): {"id": i, "code": c} for i, c in ((1, "7416"), (2, "9422"), (3, "9122"))}


def _audit(i, day, workshop, rating):
    return SimpleNamespace(id=i, day=day, workshop=workshop, workshop_id=None, rating=rating)


KRU_ROWS = [
    _audit(1, date(2026, 11, 6), "7416 - Фасовка", 95.0),
    _audit(2, date(2026, 11, 6), "9422 - Фасовка самса", 90.0),
    _audit(3, date(2026, 11, 13), "9122 - Цех", 70.0),
    _audit(4, date(2026, 11, 9), "Морозильник (кру)", 50.0),   # a room on no cell: nobody's
]


def _depts(_db, unit_ids=None):
    keep = None if unit_ids is None else set(unit_ids)
    out = []
    for d in DEPTS:
        cells = [c for c in d["cells"] if keep is None or c["unit_id"] in keep]
        if cells:
            out.append({**d, "cells": cells})
    return out


def _stores(rec=True, slot=True):
    kept = {"scores": SCORES, "at": datetime(2026, 12, 3, tzinfo=TZ)} if rec else None
    return [
        mock.patch.object(tasker_results, "departments", side_effect=_depts),
        mock.patch.object(tasker_results, "_load", side_effect=lambda _db, m: kept if m == NOV else None),
        mock.patch.object(tasker_results, "_behind"),
        mock.patch.object(tasker_results, "_kru_behind"),
        mock.patch.object(panel_audits, "days_of",
                          side_effect=lambda _db, _k, m: ({"days_at": "x"}, KRU_ROWS) if slot and m == NOV else (None, [])),
        mock.patch.object(panel_audits, "configured",
                          return_value={"configured": True, "refused": False, "readable": True}),
        mock.patch.object(panel_audits, "_cmap", return_value=CMAP),
    ]


class _Patched(unittest.TestCase):
    def patched(self, fn, **kw):
        ps = _stores(**kw)
        for p in ps:
            p.start()
        try:
            return fn()
        finally:
            for p in reversed(ps):
                p.stop()


class UnitDots(_Patched):
    def dots(self, d_from=NOV, d_to=date(2026, 11, 30), **kw):
        return self.patched(lambda: tasker_results.unit_dots(mock.Mock(), {10, 20}, d_from, d_to), **kw)

    def test_a_units_month_is_hisobotlar_with_that_brigadir_picked(self):
        out = self.dots()
        for uid in (10, 20):
            avg = self.patched(lambda: tasker_results.averages(mock.Mock(), NOV, [uid]))
            tas = [v for _d, v in out["tasker"][uid]]
            kru = [v for _d, v in out["kru"][uid]]
            self.assertEqual(round(sum(tas) / len(tas), 1), avg["tasker"], uid)
            self.assertEqual(round(sum(kru) / len(kru), 1), avg["kru"], uid)

    def test_each_unit_reads_its_own_cells_on_its_own_shift(self):
        out = self.dots()
        # Unit 10: A's shift 1 (90, 80) and B's shift 1 (100) — never B's shift 2.
        self.assertEqual(sorted(v for _d, v in out["tasker"][10]), [80.0, 90.0, 100.0])
        self.assertEqual(sorted(v for _d, v in out["tasker"][20]), [70.0, 80.0])
        self.assertEqual(sorted(v for _d, v in out["kru"][10]), [90.0, 95.0])  # 6 Nov: A 95, B 90 — a dot per department-day
        # An audit is one per department, date and score (`kru_days`) — the board reads only their days.
        self.assertEqual(sorted(out["kru_audits"][10].values()), [date(2026, 11, 6), date(2026, 11, 6)])
        self.assertEqual(sorted(out["kru_audits"][20].values()), [date(2026, 11, 13)])

    def test_what_is_missing_is_wanted_from_read_from_on(self):
        out = self.dots(d_from=date(2026, 8, 1))
        # August is before READ_FROM: never asked for. Sep and Oct were never read.
        self.assertEqual(out["want"]["tasker"], [date(2026, 9, 1), OCT])
        self.assertEqual(out["want"]["kru"], [date(2026, 9, 1), OCT])

    def test_nothing_kept_no_dot(self):
        out = self.dots(rec=False, slot=False)
        self.assertEqual((out["tasker"], out["kru"]), ({}, {}))
        self.assertEqual(out["want"]["tasker"], [NOV])


class DotMeans(unittest.TestCase):
    PERS = [{"from": date(2026, 11, 2), "to": date(2026, 11, 8)},
            {"from": date(2026, 11, 9), "to": date(2026, 11, 15)}]

    def test_each_period_is_the_mean_of_its_dots(self):
        out = bb.dot_means({10: [(date(2026, 11, 3), 90.0), (date(2026, 11, 4), 81.0),
                                 (date(2026, 11, 20), 10.0)],             # outside every period
                            99: [(date(2026, 11, 3), 50.0)]},             # not on the board
                           {10}, self.PERS)
        self.assertEqual(out, {10: {"v": [85.5, None], "n": [2, 0]}})

    def test_counted_names_the_records_behind_the_dots(self):
        out = bb.dot_means({10: [(date(2026, 11, 6), 92.5)]}, {10}, self.PERS,
                           counted={10: {1: date(2026, 11, 6), 2: date(2026, 11, 6)}})
        self.assertEqual(out[10], {"v": [92.5, None], "n": [2, 0]})


class UnitRatings(unittest.TestCase):
    CMAP = {
        code_key("7416"): {"id": 1, "code": "7416", "manager_id": 10, "owner_id": 5},
        code_key("9411"): {"id": 2, "code": "9411", "manager_id": 10, "owner_id": 6},
        code_key("9412"): {"id": 3, "code": "9412", "manager_id": 20, "owner_id": 7},
        code_key("7300"): {"id": 4, "code": "7300", "manager_id": 20, "owner_id": None},   # nobody's: not ranked
        code_key("7301"): {"id": 5, "code": "7301", "manager_id": 20, "owner_id": 8, "kpi": False},
    }
    AUDITS = [
        {"date": "2026-11-05", "division": "7416 - Фасовка", "workshop_id": None, "rating": 90.0},
        {"date": "2026-11-06", "division": "9411 - Цех", "workshop_id": None, "rating": 80.0},   # 9412 too
        {"date": "2026-11-07", "division": "7300 - Цех", "workshop_id": None, "rating": 10.0},
        {"date": "2026-11-07", "division": "7301 - Цех", "workshop_id": None, "rating": 20.0},
        {"date": "2026-11-08", "division": "Склад", "workshop_id": None, "rating": 30.0},
    ]

    def test_every_audit_of_the_units_ranked_cells(self):
        def read(_db, m):
            if m == NOV:
                return {"ok": True}, self.AUDITS
            return {"ok": False, "why": "missing"}, []
        with mock.patch.object(tech_audit, "read_month", side_effect=read), \
                mock.patch.object(tech_audit, "cell_map", return_value=self.CMAP):
            out, missing = tech_audit.unit_ratings(mock.Mock(), OCT, date(2026, 11, 30))
        self.assertEqual(out, {10: [(date(2026, 11, 5), 90.0), (date(2026, 11, 6), 80.0)],
                               20: [(date(2026, 11, 6), 80.0)]})
        self.assertEqual(missing, [OCT])


class Warm(unittest.TestCase):
    def setUp(self):
        tasker_results._PANEL_TRIED.clear()
        tasker_results._WARMING = False

    def warm(self, tas, panel, busy=False):
        class Now:                          # the thread, run in place
            def __init__(self, target, **_kw):
                self.target = target

            def start(self):
                self.target()
        session = mock.Mock()
        with mock.patch.object(tasker_results.threading, "Thread", Now), \
                mock.patch("app.database.SessionLocal", return_value=session), \
                mock.patch.object(tasker_results, "read") as read, \
                mock.patch.object(panel_audits, "refresh",
                                  return_value={"code": "busy"} if busy else {"ok": True}) as refresh:
            tasker_results.warm(tas, panel)
        return read, refresh

    def test_one_after_another_and_a_panel_month_not_asked_twice(self):
        read, refresh = self.warm([NOV], {"kru": [OCT, NOV], "tech": [OCT]})
        read.assert_called_once()
        self.assertEqual([c.args[1:3] for c in refresh.call_args_list],
                         [(["kru"], [OCT, NOV]), (["tech"], [OCT])])
        self.assertFalse(tasker_results._WARMING)
        _read, again = self.warm([], {"kru": [NOV]})
        again.assert_not_called()           # within KRU_RETRY_S of the last ask

    def test_a_busy_panel_is_asked_again_by_the_next_build(self):
        self.warm([], {"kru": [NOV]}, busy=True)
        _read, again = self.warm([], {"kru": [NOV]})
        again.assert_called_once()


if __name__ == "__main__":
    unittest.main()
