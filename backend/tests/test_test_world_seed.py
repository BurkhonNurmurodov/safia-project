"""The test world's seed (services/test_world_seed.py): a reset deletes only
the test world's own rows, a second one lands on the same counts, and the
core keeps its ids. A REAL plant with a unit, a cell, a leader and their
records stands beside it the whole time and must come out untouched."""
from __future__ import annotations

import unittest
from datetime import date, datetime, timedelta, timezone
from unittest import mock

from sqlalchemy import text

from tests import pg_scratch

TODAY = date(2026, 12, 18)


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class TestWorldSeed(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app import test_world
        cls.tw = test_world
        cls.pg = pg_scratch.ScratchDB()
        cls._patches = [mock.patch("app.database.SessionLocal", cls.pg.Session),
                        mock.patch("app.database.engine", cls.pg.engine)]
        for p in cls._patches:
            p.start()
        test_world.invalidate()
        cls.db = cls.pg.Session()
        cls.real = cls._real_world(cls.db)

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        for p in cls._patches:
            p.stop()
        cls.tw.invalidate()
        cls.pg.drop()

    @staticmethod
    def _real_world(db):
        """A real plant, unit 501, cell 7001, a leader, and one row of each
        kind a reset deletes for the test world."""
        from app.models import (Attendance, Cell, CellOjidaniyaInterval, ConcernEscalation,
                                DayApproval, Factory, KelishPlacement, LeaderConcern,
                                LeaderConcernComment, LeaderTask, LeaderTaskComment,
                                LeaderTaskDay, LeaderTaskEntry, Manager, PPLineDaily, PPProduct,
                                RoleProfile)
        from app.services import leader_tasks
        leader_tasks.ensure_task_defs(db)      # the catalogue a real box has (startup seeds it)
        f = Factory(code="Uch", name_uz="Uchtepa", name_ru="Учтепа", sort_order=1)
        db.add(f)
        db.flush()
        u = Manager(id=501, name="Real Brigadir", shift=1, factory_id=f.id, zagruzka_on=True)
        db.add(u)
        db.flush()
        lead = RoleProfile(role="leader", name="Real Leader", manager_id=u.id, factory_id=f.id)
        db.add(lead)
        db.flush()
        cell = Cell(verifix_code="7001", sap_code="A7001", manager_id=u.id, leader_id=lead.id,
                    in_load=True)
        db.add(cell)
        db.add(PPProduct(manager_id=u.id, sap_code="", name="Real cake", work_center="A7001",
                         labor_time=60, active=True))
        day = TODAY - timedelta(days=2)
        db.add(Attendance(manager_id=u.id, date=day, worker_name="Real Worker"))
        db.add(DayApproval(manager_id=u.id, date=day, approved_by_telegram_id=0,
                           approved_by_name="x", approved_at=datetime.now(timezone.utc)))
        db.add(PPLineDaily(manager_id=u.id, date=day, work_center="A7001", qty_key="k",
                           line_key="k", plan_override=10))
        db.add(KelishPlacement(employee_id="12345", code="7001", name="Real Worker",
                               since=day, opened_at=datetime.now(timezone.utc)))
        db.flush()
        c = LeaderConcern(seq=1, leader_profile_id=lead.id, leader_name=lead.name,
                          brigadir_manager_id=u.id, cell_code="7001", category="it",
                          concern_text="real", status="todo", level="supervisor", concern_owner="Real Leader",
                          created_by=1, entry_date=day)
        t = LeaderTask(assignee_kind="leader", leader_profile_id=lead.id, leader_name=lead.name,
                       supervisor_manager_id=u.id, task_text="real", status="todo", created_by=1,
                       due_date=day)
        db.add_all([c, t])
        db.flush()
        db.add(LeaderConcernComment(concern_id=c.id, author_telegram_id=1, text="real",
                                    author_profile="supervisor:501"))
        db.add(ConcernEscalation(concern_id=c.id, from_level="leader", to_level="supervisor",
                                 reason="real"))
        db.add(LeaderTaskComment(task_id=t.id, author_telegram_id=1, text="real",
                                 author_profile="supervisor:501"))
        d = LeaderTaskDay(leader_id=lead.id, manager_id=u.id, date=day.isoformat())
        db.add(d)
        db.flush()
        db.add(LeaderTaskEntry(day_id=d.id, task_id=1, done=True))
        db.add(CellOjidaniyaInterval(cell_id=cell.id, date=day.isoformat(), category="Cat B",
                                     start="09:00", end="09:30", stopped=True, status="approved",
                                     note="real"))
        db.commit()
        return {"plant": f.id, "unit": u.id, "cell": cell.id, "leader": lead.id}

    def _snapshot(self):
        """Every row of every table, as text, for the REAL world's rows only
        (those the test world's ids do not tie)."""
        rows = {}
        with self.pg.engine.connect() as c:
            tables = [r[0] for r in c.execute(text(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"))]
            for t in tables:
                rows[t] = sorted(str(tuple(r)) for r in c.execute(text(f'SELECT * FROM "{t}"')))
        return rows

    def _counts(self):
        with self.pg.engine.connect() as c:
            tables = [r[0] for r in c.execute(text(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"))]
            return {t: c.execute(text(f'SELECT count(*) FROM "{t}"')).scalar() for t in tables}

    def _build(self):
        from app.services import test_world_seed as s
        core = s.ensure_core(self.db)
        with self.tw.using(self.tw.TEST):
            s.reset(self.db, today=TODAY)
        self.db.expire_all()
        return core

    def test_reset_keeps_real_rows_and_is_idempotent(self):
        from app.services import test_world_seed as s
        before = self._snapshot()
        core1 = self._build()
        the = self.tw.ids(force=True)
        self.assertEqual(the.units, (self.tw.UNIT_ID_FROM,))
        self.assertEqual(len(the.cells), 4)
        self.assertNotIn(self.real["unit"], the.units)
        after1 = self._snapshot()
        # Every real row is still there, unchanged (the test world only ADDED rows).
        for t, rows in before.items():
            if t == "app_settings":
                continue
            missing = set(rows) - set(after1[t])
            self.assertFalse(missing, f"{t}: real rows changed or gone: {list(missing)[:3]}")

        counts1 = self._counts()
        self.assertGreater(counts1["attendance"], 100)
        self.assertGreater(counts1["leader_task_days"], 50)
        self.assertGreater(counts1["leader_concerns"], 5)

        core2 = self._build()
        counts2 = self._counts()
        self.assertEqual(core1, core2, "the core's ids moved")
        self.assertEqual(counts1, counts2, "a second reset left different counts")
        after2 = self._snapshot()
        for t, rows in before.items():
            if t == "app_settings":
                continue
            self.assertFalse(set(rows) - set(after2[t]), f"{t}: real rows lost on the 2nd reset")

        # The status the admin page reads.
        st = s.status(self.db)
        self.assertTrue(st["exists"])
        self.assertEqual(st["today"], TODAY.isoformat())

        # A real-mode read sees none of it; a test-mode read sees only it.
        from app.models import Attendance, Cell
        with self.tw.using(self.tw.REAL):
            units = {a.manager_id for a in self.db.query(Attendance).all()}
            self.assertEqual(units, {self.real["unit"]})
            self.assertEqual([c.verifix_code for c in self.db.query(Cell).all()], ["7001"])
        with self.tw.using(self.tw.TEST):
            units = {a.manager_id for a in self.db.query(Attendance).all()}
            self.assertEqual(units, {self.tw.UNIT_ID_FROM})


if __name__ == "__main__":
    unittest.main()
