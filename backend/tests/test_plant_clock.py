"""A plant whose checklist day is its own (`leader_ai.PLANT_CLOCK`, 2026-11-27).

Almaty works 17:00 → about 03:00 and its leaders' tasks run 12:00 → 04:00, yet
its unit stays shift 1. Its checklist runs on clock 3 (`leader_ai.SHIFT_WINDOW`).

Two halves:

* **Nothing else moved.** Every clock answer for shifts None / 1 / 2 over a grid
  of moments and windows is compared, line for line, with the snapshot taken
  from the code BEFORE the clock existed (`shift_clock_golden.txt`).
  Regenerate it only for a change meant to move shift 1 or 2:
  `GOLDEN_WRITE=1 ./venv/bin/python -m unittest tests.test_plant_clock`.
* **Almaty's day works.** All eleven task windows of its checklist fit, a
  02:35 proof belongs to the night before, an unfiled night closes after 04:00.

    ./venv/bin/python -m unittest tests.test_plant_clock
"""
from __future__ import annotations

import os
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.services import leader_ai, leader_close, leader_late_proof, leader_tasks

TZ = timezone(timedelta(hours=5))
GOLDEN = Path(__file__).with_name("shift_clock_golden.txt")
CLOCKS = ["00:00", "01:00", "03:00", "04:00", "07:00", "09:00", "12:00",
          "16:59", "17:00", "18:00", "20:00", "22:00", "23:59"]
DATE = "2026-11-24"


def _moments():
    d0 = datetime(2026, 11, 24, tzinfo=TZ)
    return [d0 + timedelta(minutes=30 * i) for i in range(48)]


def snapshot(shifts) -> list[str]:
    out = []
    for sh in shifts:
        out.append(f"{sh} window {leader_ai.shift_window(sh)} span {leader_ai.shift_span_min(sh)}"
                   f" deadline {leader_tasks.deadline_hhmm(sh)}"
                   f" late {leader_late_proof.late_until(sh, DATE)} {leader_late_proof.late_until_label(sh)}"
                   f" day_due {leader_close.due_at({}, sh, DATE)}")
        for t in _moments():
            out.append(f"{sh} {t:%H:%M} day_of {leader_tasks.day_of(t, sh)}"
                       f" eff {leader_tasks.effective_date(sh, t)}"
                       f" expired {leader_tasks.expired_through(sh, t)}")
        for lo in CLOCKS:
            out.append(f"{sh} deadline {lo} due {leader_close.due_at({'deadline': lo}, sh, DATE)}"
                       f" told {leader_close.task_deadline({'deadline': lo}, sh)}")
            for hi in CLOCKS:
                if lo == hi:
                    continue
                win, cfg = (lo, hi), {"window": [lo, hi]}
                out.append(
                    f"{sh} {lo}-{hi} off {leader_ai.window_offset(sh, win)}"
                    f" span {leader_ai.window_span(sh, win)}"
                    f" fits {leader_ai.window_fits_shift(sh, win)}"
                    f" dates {leader_ai.date_window(DATE, sh, win)}"
                    f" due {leader_close.due_at(cfg, sh, DATE)}"
                    f" told {leader_close.task_deadline(cfg, sh)}")
    return out


class NothingElseMoved(unittest.TestCase):
    def test_shifts_1_and_2_answer_as_before(self):
        got = snapshot((None, 1, 2))
        if os.environ.get("GOLDEN_WRITE"):
            GOLDEN.write_text("\n".join(got) + "\n", encoding="utf-8")
        want = GOLDEN.read_text(encoding="utf-8").splitlines()
        self.assertEqual(len(got), len(want))
        for g, w in zip(got, want):
            self.assertEqual(g, w)


# The eleven windows of Almaty's checklist («Almata Leaders' checklist.docx»).
ALMATY_WINDOWS = [("18:00", "21:00"), ("17:00", "18:00"), ("17:00", "04:00"),
                  ("12:00", "19:00"), ("17:00", "04:00"), ("17:00", "03:00"),
                  ("17:00", "03:00"), ("00:00", "04:00"), ("17:00", "04:00"),
                  ("01:00", "04:00"), ("22:00", "03:00")]
A = leader_ai.PLANT_CLOCK["Almaty"]


def _at(day: int, hh: int, mm: int = 0) -> datetime:
    return datetime(2026, 11, day, hh, mm, tzinfo=TZ)


class AlmatyDayWorks(unittest.TestCase):
    def test_the_clock_tables_agree(self):
        from app.services import leader_shift
        self.assertEqual(leader_shift.CLOCKS,
                         tuple(sorted({1, 2, *leader_ai.PLANT_CLOCK.values()})))
        self.assertEqual(set(leader_ai.SHIFT_WINDOW), set(leader_shift.CLOCKS))
        self.assertIn(A, leader_ai.NIGHT_CLOCK)
        self.assertIn(A, leader_ai.AUTO_SHIFTS)
        self.assertIn(A, leader_close.AUTOCLOSE_SHIFTS)

    def test_every_task_window_fits(self):
        for win in ALMATY_WINDOWS:
            self.assertTrue(leader_ai.window_fits_shift(A, win), win)

    def test_windows_sit_on_the_right_dates(self):
        self.assertEqual(leader_ai.date_window("2026-11-24", A, ("12:00", "19:00")),
                         ("2026-11-24 12:00", "2026-11-24 19:00"))
        self.assertEqual(leader_ai.date_window("2026-11-24", A, ("01:00", "04:00")),
                         ("2026-11-25 01:00", "2026-11-25 04:00"))
        self.assertEqual(leader_ai.date_window("2026-11-24", A, ("17:00", "04:00")),
                         ("2026-11-24 17:00", "2026-11-25 04:00"))

    def test_a_night_is_one_checklist_date(self):
        self.assertEqual(leader_tasks.day_of(_at(25, 2, 35), A), "2026-11-24")
        self.assertEqual(leader_tasks.day_of(_at(24, 17), A), "2026-11-24")
        self.assertEqual(leader_tasks.day_of(_at(25, 12), A), "2026-11-25")
        self.assertEqual(leader_tasks.effective_date(A, _at(25, 3, 59)), "2026-11-24")

    def test_an_unfiled_night_closes_after_0400(self):
        self.assertEqual(leader_tasks.deadline_hhmm(A), "04:00")
        self.assertEqual(leader_close.due_at({}, A, "2026-11-24"), _at(25, 4))
        self.assertEqual(leader_tasks.expired_through(A, _at(25, 3, 59)), "2026-11-23")
        self.assertEqual(leader_tasks.expired_through(A, _at(25, 4, 1)), "2026-11-24")
        self.assertEqual(leader_close.due_at({"window": ["01:00", "04:00"]}, A, "2026-11-24"),
                         _at(25, 4))

    def test_late_door_and_close_rules(self):
        self.assertEqual(leader_late_proof.late_until(A, "2026-11-24"), _at(25, 12))
        self.assertEqual(leader_late_proof.late_until_label(A), "12:00")
        self.assertEqual(leader_close.self_check(), [])


try:
    from tests import pg_scratch
except ImportError:                                   # run from another directory
    pg_scratch = None


@unittest.skipUnless(pg_scratch and pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class AlmatyLeadersRideTheClock(unittest.TestCase):
    """The plant's leaders are put on clock 3 from PLANT_CLOCK_FROM, the unit's
    own settings are their standard, and nobody else moves."""

    @classmethod
    def setUpClass(cls):
        from unittest import mock
        from app.models import Cell, Factory, Manager, RoleProfile
        cls.pg = pg_scratch.ScratchDB()
        cls._patch = mock.patch("app.database.SessionLocal", cls.pg.Session)
        cls._patch.start()
        s = cls.pg.Session()
        uch, alm = Factory(code="Uchtepa"), Factory(code="Almaty")
        s.add_all([uch, alm]); s.flush()
        s.add_all([Manager(id=1, name="U1", shift=1, factory_id=uch.id),
                   Manager(id=2, name="U2", shift=2, factory_id=uch.id),
                   Manager(id=31, name="Karimov", shift=1, factory_id=alm.id)])
        s.flush()
        s.add_all([RoleProfile(id=406, role="leader", name="Akramova", manager_id=None),
                   RoleProfile(id=500, role="leader", name="Zuxra", manager_id=31),
                   RoleProfile(id=7, role="leader", name="Uchtepa leader", manager_id=1)])
        s.flush()
        s.add(Cell(verifix_code="8898", manager_id=31, leader_id=406))
        s.commit()
        s.close()
        from app.services import leader_shift
        leader_shift.forget()

    @classmethod
    def tearDownClass(cls):
        from app.services import leader_shift
        cls._patch.stop()
        leader_shift.forget()
        cls.pg.drop()

    def setUp(self):
        self.db = self.pg.Session()

    def tearDown(self):
        self.db.close()

    def test_almaty_leaders_run_on_clock_3_from_the_start_date(self):
        from app.services import leader_shift
        start = leader_ai.PLANT_CLOCK_FROM
        before = (datetime.fromisoformat(start) - timedelta(days=1)).date().isoformat()
        for lid in (406, 500):                     # by their cell, and by their unit
            self.assertEqual(leader_shift.shift_on(self.db, lid, start, 1), A)
            self.assertEqual(leader_shift.shift_on(self.db, lid, before, 1), 1)
        self.assertFalse(leader_shift.moved(self.db, 7))
        self.assertEqual(leader_shift.shift_on(self.db, 7, start, 1), 1)

    def test_the_night_files_into_its_own_date(self):
        from app.models import RoleProfile
        from app.services import leader_shift
        prof = self.db.get(RoleProfile, 406)
        d0 = datetime.fromisoformat(leader_ai.PLANT_CLOCK_FROM).replace(tzinfo=TZ)
        self.assertEqual(leader_shift.current(self.db, prof, now=d0 + timedelta(days=1, hours=2, minutes=35)),
                         (A, leader_ai.PLANT_CLOCK_FROM))
        self.assertEqual(leader_shift.current(self.db, prof, now=d0 + timedelta(hours=18)),
                         (A, leader_ai.PLANT_CLOCK_FROM))

    def test_unit_rules_and_examples_stay_the_units(self):
        from app.services import leader_shift
        self.assertEqual(leader_shift.unit_clock(self.db, 31), A)
        self.assertEqual(leader_shift.unit_clock(self.db, 1), 1)
        self.assertFalse(leader_shift.foreign(self.db, 406, leader_ai.PLANT_CLOCK_FROM, 31))
        self.assertEqual(leader_tasks.target_shifts(self.db, manager_id=31), {A})
        self.assertEqual(leader_tasks.target_shifts(self.db, manager_id=1), {1})
        self.assertEqual(leader_tasks.window_shift_problems(
            self.db, "17:00", "04:00", manager_id=31), [])
        self.assertTrue(leader_tasks.window_shift_problems(
            self.db, "17:00", "04:00", manager_id=1))

    def test_the_vazifalar_tab_answers_on_the_clock(self):
        from app.models import RoleProfile
        prof = self.db.get(RoleProfile, 406)
        day = leader_ai.PLANT_CLOCK_FROM
        got = leader_tasks.requirements_for(self.db, prof=prof, shift=A, day=day)
        self.assertEqual(got["filing"], {"from": "12:00", "to": "04:00", "overnight": True})
        self.assertEqual(got["photo_default"], ["12:00", "04:00"])
