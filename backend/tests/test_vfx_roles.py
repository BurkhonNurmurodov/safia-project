"""A guest's position on Verifix IS their special role, grouped by department
(`services/vfx_roles.py`, 2026-12-23): made, followed and withdrawn by the
sync; its capabilities an admin's; a name alone opens nothing."""
from __future__ import annotations

import copy
import unittest
from unittest import mock

from fastapi import HTTPException

from tests import pg_scratch
from tests.test_profile_post import _emp

ORG = {
    "divs": {"d1": {"id": "d1", "name": "HR департамент"}, "d2": {"id": "d2", "name": "Отдел CAPEX"}},
    "jobs": {"j1": {"id": "j1", "name": "Аналитик"}, "j2": {"id": "j2", "name": "Ассистент"}},
    "emps": {e["id"]: e for e in [
        _emp("1", "SHERKULOVA NAFISA"), _emp("2", "XUSANOV AZIMJON", job="j2"),
        _emp("3", "OMONOV SARDOR", job="j2", div="d2", unit="d2")]},
}
ADMIN = {"sub": "1", "role": "admin", "full_name": "Admin"}


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class VfxRoles(unittest.TestCase):
    def setUp(self):
        from app.models import RoleProfile
        self.pg = pg_scratch.ScratchDB()
        self.db = self.pg.Session()
        self.org = copy.deepcopy(ORG)
        self.guard = None
        rows = [RoleProfile(role="guest", name="Nafisa Sherkulova", vfx_employee_id="1"),
                RoleProfile(role="guest", name="Azimjon Xusanov"),          # by name
                RoleProfile(role="guest", name="Sardor Omonov", vfx_employee_id="3"),
                RoleProfile(role="guest", name="Play Reviewer")]
        self.db.add_all(rows)
        self.db.commit()
        self.keys = [f"guest:{r.id}" for r in rows]
        self.nafisa = rows[0]
        from app.services import profile_post, vfx_roles
        profile_post._index.update(at=None, val=None)
        self.told = mock.Mock()
        for p in (mock.patch.object(vfx_roles.verifix_org, "stored", side_effect=lambda db: (self.org, None)),
                  mock.patch.object(vfx_roles.verifix_org, "guard", side_effect=lambda org: self.guard),
                  mock.patch("app.services.action_log.record_system", self.told),
                  mock.patch("app.services.action_log.enrich")):
            p.start()
            self.addCleanup(p.stop)

    def tearDown(self):
        self.db.close()
        self.pg.drop()

    def _roles(self):
        from app.routers import admin
        with mock.patch.object(admin, "grantable_caps", return_value=None):
            return admin.admin_special_roles(db=self.db, caller=ADMIN)

    def _edit(self, rid, caps):
        from app.routers import admin
        with mock.patch.object(admin, "grantable_caps", return_value=None):
            admin.admin_edit_special_role(rid, admin.SpecialRoleIn(name="x", caps=caps), db=self.db, caller=ADMIN)

    def test_departments_hold_positions_hold_guests(self):
        got = self._roles()
        self.assertEqual([(r["dept"], r["name"], [m["profile_key"] for m in r["members"]], r["vfx"])
                          for r in got["roles"]],
                         [("HR департамент", "Аналитик", [self.keys[0]], True),
                          ("HR департамент", "Ассистент", [self.keys[1]], True),
                          ("Отдел CAPEX", "Ассистент", [self.keys[2]], True)])
        self.assertEqual([(w["name"], w["why"]) for w in got["without"]], [("Play Reviewer", "not_found")])
        from app.services import vfx_roles
        self.assertEqual(vfx_roles.sync(self.db), 0)                  # settled: nothing to write

    def test_a_move_in_verifix_moves_the_role_and_its_rights(self):
        from app.capabilities import caps_for_profile
        from app.services import vfx_roles
        old = self._roles()["roles"][0]
        self._edit(old["id"], {"page.view.cells": "all"})
        self.assertEqual(self._roles()["roles"][0]["name"], "Аналитик")   # named by Verifix, not by the save
        self.assertIn("page.view.cells", caps_for_profile(self.db, self.keys[0]))
        self.org["emps"]["1"]["job"] = "j2"
        vfx_roles.sync(self.db)
        self.assertNotIn("page.view.cells", caps_for_profile(self.db, self.keys[0]))
        self.assertEqual(self.told.call_args.args[1], "identity.special_member_removed")
        roles = {r["id"]: r for r in self._roles()["roles"]}
        self.assertEqual(roles[old["id"]]["members"], [])             # it carries rights: it waits
        self.org["emps"]["1"]["job"] = "j1"
        vfx_roles.sync(self.db)
        self.assertIn("page.view.cells", caps_for_profile(self.db, self.keys[0]))
        self._edit(old["id"], {})
        self.org["emps"]["1"].update(status="D")
        got = self._roles()
        self.assertNotIn(old["id"], [r["id"] for r in got["roles"]])  # empty and unheld: gone
        self.assertIn(("Nafisa Sherkulova", "not_working"), [(w["name"], w["why"]) for w in got["without"]])

    def test_a_name_alone_opens_nothing(self):
        from app.capabilities import caps_for_profile
        from app.models import RoleProfile
        from app.services import special_roles, vfx_roles
        role = self._roles()["roles"][1]
        self.assertTrue(role["members"][0]["by_name"])
        self._edit(role["id"], {"page.view.cells": "all"})
        self.assertEqual(special_roles.called(special_roles.names_by_profile(self.db)[self.keys[1]]), ["Ассистент"])
        self.assertNotIn("page.view.cells", caps_for_profile(self.db, self.keys[1]))
        pid = int(self.keys[1].split(":")[1])
        self.db.get(RoleProfile, pid).vfx_employee_id = "2"
        self.db.commit()
        # tying hands the role over, so a non-admin must hold what it carries
        from app.routers import verifix_sync as vs
        with mock.patch.object(vs, "grantable_caps", return_value={"admin.tab.verifixsync": "all"}):
            with self.assertRaises(HTTPException) as e:
                vs._tie_within(self.db, {"role": "guest"}, "profile", pid)
            self.assertEqual(e.exception.status_code, 403)
        vfx_roles.sync(self.db)
        self.assertIn("page.view.cells", caps_for_profile(self.db, self.keys[1]))

    def test_a_cut_read_changes_nothing_and_nobody_is_put_in_by_hand(self):
        from app.models import SpecialRoleMember
        from app.routers import admin
        from app.services import vfx_roles
        rid = self._roles()["roles"][0]["id"]
        n = self.db.query(SpecialRoleMember).count()
        self.guard, self.org = "employees", {"emps": {}, "divs": {}, "jobs": {}}
        self.assertEqual(vfx_roles.sync(self.db), 0)
        self.assertEqual(self.db.query(SpecialRoleMember).count(), n)
        for call in (lambda: admin.admin_delete_special_role(rid, db=self.db, caller=ADMIN),
                     lambda: admin.admin_remove_special_member(rid, self.keys[0], db=self.db, caller=ADMIN),
                     lambda: admin.admin_set_special_member(
                         rid, admin.SpecialMemberIn(profile_key=self.keys[3]), db=self.db, caller=ADMIN)):
            with self.assertRaises(HTTPException) as e:
                call()
            self.assertEqual(e.exception.status_code, 409)

    def test_the_typed_role_steps_back_for_the_position(self):
        from app.models import SpecialRole, SpecialRoleCap, SpecialRoleMember
        from app.services import special_roles
        self._roles()
        for name, caps in (("HR Specialist", ()), ("Automation Specialist", ("equipment.setup",))):
            r = SpecialRole(name=name)
            self.db.add(r)
            self.db.flush()
            self.db.add_all([SpecialRoleCap(role_id=r.id, capability=c, scope="all") for c in caps])
            self.db.add_all([SpecialRoleMember(role_id=r.id, profile_key=self.keys[i]) for i in (0, 3)])
        self.db.commit()
        names = special_roles.names_by_profile(self.db)
        self.assertEqual([r["name"] for r in names[self.keys[0]]], ["Аналитик", "Automation Specialist"])
        self.assertEqual(special_roles.called(names[self.keys[0]]), ["Аналитик"])
        self.assertEqual(special_roles.called(names[self.keys[3]]), ["Automation Specialist", "HR Specialist"])


    def test_the_empty_hand_made_roles_go_once(self):
        from app import startup
        from app.models import AppSetting, SpecialRole, SpecialRoleCap, SpecialRoleMember

        def make(name, caps, who):
            r = SpecialRole(name=name)
            self.db.add(r)
            self.db.flush()
            self.db.add_all([SpecialRoleCap(role_id=r.id, capability=c, scope="all") for c in caps])
            self.db.add_all([SpecialRoleMember(role_id=r.id, profile_key=k) for k in who])
            self.db.commit()
        self._roles()
        verifix = self.db.query(SpecialRole).count()
        make("HR Specialist", (), self.keys[:2])
        make("CEO Assistant", (), ())
        make("CPO Assistant", ("page.view.cells",), self.keys[3:])
        said = mock.Mock()
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.object(startup, "_dm_report", said):
            startup.special_roles_by_hand_empty()
            self.db.expire_all()
            left = self.db.query(SpecialRole).filter(SpecialRole.vfx_key.is_(None)).all()
            self.assertEqual([r.name for r in left], ["CPO Assistant"])
            self.assertEqual([m.profile_key for m in self.db.query(SpecialRoleMember)
                              .filter_by(role_id=left[0].id)], self.keys[3:])
            self.assertEqual(self.db.query(SpecialRole).count(), verifix + 1)
            self.assertEqual(self.db.query(SpecialRoleMember).count(), 3 + 1)
            rows = dict((r[1], r[2]) for r in said.call_args.kwargs["rows"])
            self.assertIn("HR Specialist: Nafisa Sherkulova, Azimjon Xusanov", rows["O'chirildi"])
            self.assertEqual(self.told.call_count, 2)
            make("Made later", (), ())
            startup.special_roles_by_hand_empty()                     # once: a new one is left alone
        self.assertEqual(self.db.query(SpecialRole).filter_by(name="Made later").count(), 1)
        self.assertEqual(self.db.query(AppSetting).filter_by(key=startup.SPECIAL_BY_HAND_FLAG).count(), 1)


if __name__ == "__main__":
    unittest.main()
