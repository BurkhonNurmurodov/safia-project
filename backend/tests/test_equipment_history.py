"""«Uskunalar» · «Tarix» (routers/equipment.py `GET /history`, 2026-12-21):
the register's history read from the action register."""
from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException

from app.routers import equipment as eq
from tests import pg_scratch

TK = timezone(timedelta(hours=5))


class HistoryRoute(unittest.TestCase):
    def test_route_is_guarded_by_the_page(self):
        route = next(r for r in eq.router.routes if getattr(r, "path", "") == "/api/admin/equipment/history")
        self.assertEqual(route.methods, {"GET"})
        deps = [d.call for d in route.dependant.dependencies]
        # require_page("equipment") is a closure; its name says which page
        self.assertTrue(any("require_page" in getattr(d, "__qualname__", "") for d in deps), deps)

    def test_the_three_action_keys(self):
        self.assertEqual(set(eq.HISTORY_ACTIONS.values()),
                         {"equipment.created", "equipment.updated", "equipment.deleted"})

    def test_like_escapes_wildcards(self):
        self.assertEqual(eq._like("5%_a"), "%5\\%\\_a%")


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class HistoryRead(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.models import ActionLog, Equipment
        self.db = self.pg.Session()
        self.db.query(ActionLog).delete()
        self.db.query(Equipment).delete()
        self.m1 = Equipment(name_real="Mikser", name_doc="Mixer X", inv_code="INV-77", serial="S1")
        self.m2 = Equipment(name_real="Pech", name_doc="Oven")
        self.db.add_all([self.m1, self.m2])
        self.db.flush()
        t0 = datetime(2026, 12, 10, 9, 0, tzinfo=TK)

        def log(action, eid, name, at, **kw):
            self.db.add(ActionLog(category="config", action=action, outcome=kw.pop("outcome", "done"),
                                  source="web", target_kind="equipment", target_id=str(eid),
                                  target_name=name, created_at=at, actor_name=kw.pop("actor", "Ali Valiyev"),
                                  actor_role="admin", **kw))
        log("equipment.created", self.m1.id, "Mikser", t0)
        log("equipment.updated", self.m1.id, "Mikser", t0 + timedelta(days=1),
            changes=[["responsible", "", "Karimov Bek"], ["responsible_id", "", "501"]])
        log("equipment.updated", self.m2.id, "Pech", t0 + timedelta(days=2),
            changes=[["times1", "", "08:10-08:20"]], actor="Sardor Usmonov")
        log("equipment.deleted", 999, "Eski tandir", t0 + timedelta(days=3))
        log("equipment.updated", self.m2.id, "Pech", t0 + timedelta(days=4), outcome="refused")
        # the middleware's thin row for the same kind of request — never listed
        log("other.unknown", self.m1.id, "Mikser", t0 + timedelta(days=5))
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def call(self, **kw):
        args = dict(date_from=None, date_to=None, q="", kind="", eid=None, page=1, size=50)
        args.update(kw)
        return eq.equipment_history(**args, db=self.db, caller={"role": "admin"})

    def test_newest_first_only_done_and_only_the_three_keys(self):
        out = self.call()
        self.assertEqual(out["total"], 4)
        self.assertEqual([r["kind"] for r in out["rows"]], ["deleted", "updated", "updated", "created"])

    def test_a_deleted_machine_keeps_its_name(self):
        out = self.call(eid=999)
        self.assertEqual(out["total"], 1)
        self.assertEqual(out["machine"], {"id": 999, "name": "Eski tandir", "exists": False})
        self.assertFalse(out["rows"][0]["exists"])

    def test_narrowed_to_one_machine(self):
        out = self.call(eid=self.m1.id)
        self.assertEqual(out["total"], 2)
        self.assertTrue(out["machine"]["exists"])
        self.assertEqual(out["rows"][0]["inv"], "INV-77")

    def test_kind_and_period(self):
        self.assertEqual(self.call(kind="updated")["total"], 2)
        self.assertEqual(self.call(date_from="2026-12-11", date_to="2026-12-12")["total"], 2)
        with self.assertRaises(HTTPException):
            self.call(kind="bogus")
        with self.assertRaises(HTTPException):
            self.call(date_from="2026-12-12", date_to="2026-12-01")

    def test_search_by_inv_today_by_person_in_changes_and_by_actor(self):
        self.assertEqual(self.call(q="inv-77")["total"], 2)         # INV on today's row
        self.assertEqual(self.call(q="Karimov")["total"], 1)        # a value in the changes
        self.assertEqual(self.call(q="sardor")["total"], 1)         # who did it
        self.assertEqual(self.call(q="tandir")["total"], 1)         # the kept name of a deleted one

    def test_paging(self):
        out = self.call(size=3, page=2)
        self.assertEqual(out["total"], 4)
        self.assertEqual(len(out["rows"]), 1)
        self.assertEqual(out["rows"][0]["kind"], "created")


if __name__ == "__main__":
    unittest.main()
