"""Two units under ONE brigadir's name keep their own ojidaniya days.

Artikova Masuda runs a shift-1 and a shift-2 unit under one name since
2026-12-17. `routers.downtime._downtime` kept each unit's days in maps keyed by
the NAME, so the second unit dropped the first one's days and the padding loop
then failed on them with a KeyError: every /downtime view — «Tahlil»,
«Toifalar bo'yicha», the Excel files — answered 500 and the page showed
nothing (2026-12-18). The maps are keyed by the unit now.
"""
import unittest
from datetime import date

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from sqlalchemy import text

from app.models import (Attendance, Cell, CellOjidaniyaInterval, Factory, Manager,
                        PPWorkCenterDaily)
from app.routers import brigadirs, downtime
from app.services import ojidaniya_matrix

ADMIN = {"role": "admin", "role_id": None, "telegram_id": 1}
NAME = "Artikova Masuda"


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class TwinUnits(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        self.db = self.pg.Session()
        self.db.execute(text("TRUNCATE cell_ojidaniya_intervals, pp_work_center_daily, cells, "
                             "managers, factories RESTART IDENTITY CASCADE"))
        plant = Factory(code="Uchtepa", name_ru="Учтепа", sort_order=0)
        self.db.add(plant)
        self.db.flush()
        # The shift-2 twin sorts AFTER the shift-1 unit — the order that broke.
        self.db.add_all([
            Manager(id=2, name=NAME, shift=1, factory_id=plant.id, zagruzka_on=True),
            Manager(id=32, name=NAME, shift=2, factory_id=plant.id, zagruzka_on=True),
        ])
        self.db.flush()
        self.db.add_all([
            Cell(id=1, verifix_code="2811", sap_code="A1281", manager_id=2),
            Cell(id=2, verifix_code="2812", sap_code="A1280", manager_id=32),
        ])
        self.db.flush()
        self.db.add_all([
            PPWorkCenterDaily(manager_id=2, date=date(2026, 12, 10), work_center="A1281", people=10),
            PPWorkCenterDaily(manager_id=2, date=date(2026, 12, 11), work_center="A1281", people=10),
            PPWorkCenterDaily(manager_id=32, date=date(2026, 12, 11), work_center="A1280", people=5),
        ])
        iv = dict(stopped=True, note="x", status="approved")
        self.db.add_all([
            CellOjidaniyaInterval(cell_id=1, date="2026-12-10", category="Cat A",
                                  start="09:00", end="10:00", **iv),
            CellOjidaniyaInterval(cell_id=1, date="2026-12-11", category="Cat A",
                                  start="09:00", end="09:20", **iv),
            CellOjidaniyaInterval(cell_id=2, date="2026-12-11", category="Cat B",
                                  start="22:00", end="22:30", **iv),
        ])
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def _read(self, with_avg):
        return downtime._downtime(self.db, ADMIN, date(2026, 12, 1), date(2026, 12, 18),
                                  None, [], False, None, with_avg=with_avg)

    def test_each_unit_keeps_its_own_days(self):
        out = self._read(with_avg=False)
        got = {(r["manager_id"], r["date"]): r["total"] for r in out["rows"] if r["total"]}
        self.assertEqual(got, {(2, "10.12.2026"): 60.0, (2, "11.12.2026"): 20.0,
                               (32, "11.12.2026"): 30.0})
        twin = next(r for r in out["rows"] if r["manager_id"] == 32 and r["total"])
        self.assertEqual(twin["by_category"]["Cat B"], 30.0)
        self.assertEqual(twin["by_category"]["Cat A"], 0.0)

    def test_the_bar_still_reads_the_brigadir_once(self):
        # The page draws one bar per NAME (Downtime.jsx merges by name); that stays.
        out = self._read(with_avg=False)
        self.assertEqual([(s["manager_name"], s["total"]) for s in out["summary"]],
                         [(NAME, 110.0)])

    def test_the_matrix_lists_both_units(self):
        out = ojidaniya_matrix.build(self._read(with_avg=True), stopped=True)
        by_cat = {c["name"]: {s["manager_id"]: s["total"] for s in c["sups"] if s["total"]}
                  for c in out["cats"]}
        self.assertEqual(by_cat, {"Cat A": {2: 80.0}, "Cat B": {32: 30.0}})

    def test_the_zagruzka_charges_each_unit_its_own_ojidaniya(self):
        # `build_metrics_list` kept the figure by NAME too: on the 10th the
        # shift-2 unit has nobody, and its 0 replaced the shift-1 unit's 60.
        for mid, d in ((2, 10), (2, 11), (32, 10), (32, 11)):
            self.db.add(Attendance(manager_id=mid, date=date(2026, 12, d), worker_name="W",
                                   job_title="Кондитер", hours_worked=8))
        self.db.commit()
        ms = brigadirs.build_metrics_list(self.db, date(2026, 12, 10), date(2026, 12, 11),
                                          None, None, require_closed=False)
        self.assertEqual({(m.manager_id, m.date): m.equip_downtime for m in ms},
                         {(2, "10.12.2026"): 60.0, (2, "11.12.2026"): 20.0,
                          (32, "10.12.2026"): 0.0, (32, "11.12.2026"): 30.0})
        first = next(m for m in ms if (m.manager_id, m.date) == (2, "11.12.2026"))
        self.assertEqual(first.downtime_by_cat.get("Cat A"), 20.0)
        self.assertFalse(first.downtime_by_cat.get("Cat B"))


if __name__ == "__main__":
    unittest.main()
