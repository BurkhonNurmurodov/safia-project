"""A unit whose загрузка is switched off draws no waiting marker on /zagruzka (2026-12-07).

`build_metrics_list` leaves out a unit with «Zagruzka hisoblanadi» off
(`managers.zagruzka_on`); the heatmap's marker loop did not, so it found no
figures for the unit and marked every closed day «👥 Odam soni is missing» —
the Almaty unit's 1–6 Dec, whose headcount was typed every day. The loop now
reads the same units: an OFF unit is on no загрузка table, markers included,
while an ON unit with nothing typed still gets its 👥.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_heatmap_zagruzka_off
"""
from __future__ import annotations

import unittest
from datetime import date

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

DAY = date(2026, 12, 6)
ON_ID, OFF_ID = 1, 31
ON_NAME, OFF_NAME = "Unit On", "Karimov Islombek Karim o'g'li"


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class HeatmapZagruzkaOff(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()
        from app.models import Attendance, DayApproval, Manager, PPWorkCenterDaily
        db = cls.pg.Session()
        db.add(Manager(id=ON_ID, name=ON_NAME, shift=1, zagruzka_on=True))
        db.add(Manager(id=OFF_ID, name=OFF_NAME, shift=1, zagruzka_on=False))
        db.flush()
        for mid in (ON_ID, OFF_ID):
            db.add(Attendance(manager_id=mid, date=DAY, worker_name="Worker",
                              job_title="Konditer", hours_worked=8))
            db.add(DayApproval(manager_id=mid, date=DAY, approved_by_name="System"))
        # The OFF unit's «Odam soni» IS typed — the marker said it was not.
        for wc, n in (("8898", 2), ("6866", 2), ("9888", 1)):
            db.add(PPWorkCenterDaily(manager_id=OFF_ID, date=DAY, work_center=wc, people=n))
        db.commit()
        db.close()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def _heatmap(self, include_pending=False):
        from app.routers import heatmap
        db = self.pg.Session()
        try:
            return heatmap._heatmap(db, DAY, DAY, None, None, include_pending, False)
        finally:
            db.close()

    def test_off_unit_draws_no_marker(self):
        for include_pending in (False, True):
            out = self._heatmap(include_pending)
            self.assertNotIn(OFF_NAME, out["managers"])
            self.assertNotIn(OFF_NAME, out["data"])

    def test_on_unit_with_nothing_typed_still_waits_for_headcount(self):
        out = self._heatmap()
        self.assertIn(ON_NAME, out["managers"])
        self.assertEqual(out["data"][ON_NAME][DAY.strftime("%d.%m.%Y")]["pending"], "no_headcount")


if __name__ == "__main__":
    unittest.main()
