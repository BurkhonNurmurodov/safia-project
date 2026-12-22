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
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from fastapi import HTTPException
from sqlalchemy import text

from app.models import (Attendance, Cell, CellOjidaniyaInterval, DowntimeData, Factory, Manager,
                        PPWorkCenterDaily)
from app.routers import brigadirs, downtime, idle_cell, staff_live
from app.routers import idle_solutions as ims
from app.services import ojidaniya_matrix

ADMIN = {"role": "admin", "role_id": None, "telegram_id": 1}
# Her one login: the shift-1 unit's profile (`unit_twins` adds the other).
HER = {"role": "supervisor", "role_id": 2, "sub": "2"}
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

    def test_each_unit_is_a_bar_of_its_own(self):
        # Until 2026-12-22 both units were ONE bar under one name; the shift-2
        # unit is told apart by its shift now, as on /zagruzka.
        out = self._read(with_avg=True)
        self.assertEqual([(s["manager_id"], s["manager_name"], s["shift"], s["total"])
                          for s in out["summary"]],
                         [(2, f"{NAME} · 1-smena", 1, 80.0), (32, f"{NAME} · 2-smena", 2, 30.0)])
        self.assertEqual({m["manager_id"]: m["manager_name"] for m in out["managers"]},
                         {2: f"{NAME} · 1-smena", 32: f"{NAME} · 2-smena"})

    def test_a_sheet_day_is_the_first_units_alone(self):
        # The «Смена отчёт» sheet speaks names and ended before there was a twin.
        self.db.query(DowntimeData).delete()
        self.db.add(DowntimeData(manager_name=NAME, date="10.08.2026", total_minutes=40,
                                 by_category={"Cat A": 40}))
        self.db.commit()
        for shift, want in ((None, {2: 40.0}), (1, {2: 40.0}), (2, {})):
            out = downtime._downtime(self.db, ADMIN, date(2026, 8, 10), date(2026, 8, 10),
                                     shift, [], False, None)
            self.assertEqual({r["manager_id"]: r["total"] for r in out["rows"]}, want, shift)

    # ── her own login: one profile, both units ───────────────────────────────

    def _cells(self, payload, unit):
        return [c["verifix_code"] for c in idle_cell.list_cells(
            supervisor_id=unit, date="2026-12-11", db=self.db, payload=payload)["cells"]]

    def test_her_login_reaches_both_units_cells(self):
        self.assertEqual([(s["id"], s["shift"]) for s in
                          idle_cell.list_supervisors(db=self.db, payload=HER)], [(2, 1), (32, 2)])
        self.assertEqual(self._cells(HER, 2), ["2811"])
        self.assertEqual(self._cells(HER, 32), ["2812"])
        ctx = idle_cell._decider(self.db, HER)
        for c in self.db.query(Cell).all():
            self.assertTrue(idle_cell._may_decide(ctx, c), c.verifix_code)
        self.assertEqual(idle_cell.day_summary(manager_id=32, date="2026-12-11", db=self.db,
                                               payload=HER)["entries"], 1)

    def test_the_night_unit_comes_with_its_own_clock(self):
        # The page opens each unit on ITS shift-day and runs the time wheels
        # along the cell's shift, both off these hours.
        self.assertEqual({u["id"]: u["hours"] for u in
                          idle_cell.list_supervisors(db=self.db, payload=HER)},
                         {2: ["08:00", "20:00"], 32: ["20:00", "08:00"]})
        hours = {u: idle_cell.list_cells(supervisor_id=u, date="2026-12-11", db=self.db,
                                         payload=HER)["cells"][0]["hours"] for u in (2, 32)}
        self.assertEqual(hours, {2: ["08:00", "20:00"], 32: ["20:00", "08:00"]})
        # 02:00 of the night of the 11th is filed under the 11th.
        got = idle_cell.create_interval(
            body=idle_cell.IntervalIn(cell_id=2, date="2026-12-11", category="Cat A",
                                      start="02:00", end="02:30", stopped=True, note="x"),
            db=self.db, payload=HER)
        self.assertEqual((got["start"], got["end"]), ("02:00", "02:30"))

    def test_kunlik_answers_for_the_picked_unit(self):
        # «Kunlik» asks the live doors with the pick in `X-Acting-Unit`.
        def caller(who, unit):
            req = mock.Mock(headers={staff_live.ACTING_HEADER: str(unit)})
            return staff_live._page(req, who, self.db)
        me = caller(HER, 32)
        self.assertEqual(me["role_id"], 32)
        with mock.patch.object(staff_live, "_sees_all", return_value=False), \
                mock.patch.object(staff_live, "_adm", return_value=False):
            got = staff_live.approval_day(attend_date="2026-12-11", manager_id=32,
                                          db=self.db, caller=me)
            self.assertEqual((got["manager_id"], got["state"]), (32, "open"))
            self.assertEqual(staff_live._close_unit(self.db, me, 32), 32)
        with self.assertRaises(HTTPException) as cm:
            caller({"role": "supervisor", "role_id": 3, "sub": "3"}, 32)
        self.assertEqual(cm.exception.status_code, 403)

    def test_nobody_else_gains_a_unit(self):
        self.db.add_all([Manager(id=3, name="Aripova Manzura", shift=1, zagruzka_on=True,
                                 factory_id=self.db.query(Factory.id).scalar())])
        self.db.commit()
        other = {"role": "supervisor", "role_id": 3, "sub": "3"}
        self.assertEqual(idle_cell.list_supervisors(db=self.db, payload=other), [])
        self.assertEqual(self._cells(other, 32), [])
        with self.assertRaises(HTTPException) as cm:
            idle_cell.day_summary(manager_id=32, date="2026-12-11", db=self.db, payload=other)
        self.assertEqual(cm.exception.status_code, 403)

    def test_she_files_a_wait_on_the_night_cell(self):
        body = idle_cell.IntervalIn(cell_id=2, date="2026-12-11", category="Cat B",
                                    start="23:00", end="23:20", note="wait")
        got = idle_cell.create_interval(body=body, db=self.db, payload=HER)
        self.assertTrue(got["can_edit"])
        self.assertEqual(got["entered_by"], "supervisor:2")
        self.assertEqual(self.db.query(CellOjidaniyaInterval).filter_by(cell_id=2).count(), 2)

    # ── «Kutish yechimlari» ──────────────────────────────────────────────────

    def test_both_units_stops_wait_on_her_and_her_answer_counts_for_either(self):
        from app.models import IdleCategorySolution
        from app.services import idle_solution_reminder as rem
        self.db.query(IdleCategorySolution).delete()
        self.db.commit()
        today = date(2026, 12, 18)
        with mock.patch.object(ims, "_today", lambda: today):
            w = ims.waiting(self.db, HER, today)
            self.assertEqual({s["cell"] for s, _ in w["stops"]}, {"2811", "2812"})
            self.assertEqual({r["manager_id"]: r["stops"] for r in rem.behind(self.db, today)},
                             {2: 2, 32: 1})
            got = ims.stops(date_from=date(2026, 12, 10), date_to=today, shift=2, factory=None,
                            manager_id=[], db=self.db, payload=HER)
            self.assertEqual([s["cell"] for s in got["stops"]], ["2812"])
            self.assertEqual(got["own_shifts"], [1, 2])
            self.assertEqual(got["units"]["32"]["manager_name"], f"{NAME} · 2-smena")
            night = got["stops"][0]["id"]
            ims.add_solution(body=ims.SolutionBody(event_id=night, text="done it", status="done"),
                             db=self.db, payload=HER)
            w = ims.waiting(self.db, HER, today)
            self.assertEqual({s["cell"] for s, _ in w["stops"]}, {"2811"})
            # …and the managers' digest no longer names the shift-2 unit
            self.assertEqual([r["manager_id"] for r in rem.behind(self.db, today)], [2])
        self.db.query(IdleCategorySolution).delete()
        self.db.commit()

    def test_an_overdue_plan_on_the_night_cell_is_dated_in_the_digest(self):
        from app.models import IdleCategorySolution
        from app.services import idle_solution_reminder as rem
        night = self.db.query(CellOjidaniyaInterval.id).filter_by(cell_id=2).scalar()
        self.db.query(IdleCategorySolution).delete()
        self.db.add(IdleCategorySolution(category="Cat B", manager_id=32, event_id=night,
                                         text="plan", status="open", author_key="supervisor:2",
                                         due_date=date(2026, 12, 13)))
        self.db.commit()
        row = next(r for r in rem.behind(self.db, date(2026, 12, 18)) if r["manager_id"] == 32)
        self.assertEqual((row["stops"], row["overdue"], row["since"]), (1, 1, "2026-12-13"))
        self.db.query(IdleCategorySolution).delete()
        self.db.commit()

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
