"""A guest's position on Verifix IS their special role, grouped by department
(`services/vfx_roles.py`, 2026-12-23): made, followed and withdrawn by the
sync; its capabilities an admin's; a name alone opens nothing. A cause owner
and a top-manager are placed the same way, and a DEPARTMENT gives its own set
to everybody holding a position in it."""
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

    def _dept(self, key, caps, limit=None, caller=ADMIN):
        from app.routers import admin
        with mock.patch.object(admin, "grantable_caps", return_value=limit):
            admin.admin_edit_special_dept(key, admin.SpecialDeptIn(caps=caps), db=self.db, caller=caller)

    def test_a_cause_owner_is_placed_like_a_guest(self):
        from app.capabilities import caps_for_profile
        from app.models import RoleProfile
        from app.services import special_roles
        tied = RoleProfile(role="idle-owner", name="Ravshan Karimov", vfx_employee_id="4")
        lost = RoleProfile(role="idle-owner", name="Nobody Known")
        self.db.add_all([tied, lost])
        self.db.commit()
        self.org["emps"]["4"] = _emp("4", "KARIMOV RAVSHAN", job="j2", div="d2", unit="d2")
        got = self._roles()
        capex = next(r for r in got["roles"] if (r["dept"], r["name"]) == ("Отдел CAPEX", "Ассистент"))
        self.assertEqual(sorted((m["profile_key"], m["role"]) for m in capex["members"]),
                         sorted([(self.keys[2], "guest"), (f"idle-owner:{tied.id}", "idle-owner")]))
        self.assertIn((f"idle-owner:{lost.id}", "idle-owner", "not_found"),
                      [(w["profile_key"], w["role"], w["why"]) for w in got["without"]])
        self._edit(capex["id"], {"page.view.cells": "all"})
        self.assertIn("page.view.cells", caps_for_profile(self.db, f"idle-owner:{tied.id}"))
        self.assertEqual(special_roles.called(special_roles.names_by_profile(self.db)[f"idle-owner:{tied.id}"]),
                         ["Ассистент"])

    def test_a_top_manager_is_placed_like_a_guest(self):
        from app.capabilities import caps_for_profile
        from app.models import RoleProfile
        from app.services import special_roles, vfx_roles
        tied = RoleProfile(role="top-manager", name="Ravshan Karimov", vfx_employee_id="4")
        named = RoleProfile(role="top-manager", name="Dilshod Aliyev")          # by name
        lost = RoleProfile(role="top-manager", name="Nobody Known")
        self.db.add_all([tied, named, lost])
        self.db.commit()
        tk, nk, lk = (f"top-manager:{p.id}" for p in (tied, named, lost))
        self.org["jobs"]["j3"] = {"id": "j3", "name": "Директор по производству"}
        self.org["emps"]["4"] = _emp("4", "KARIMOV RAVSHAN", job="j3", div="d2", unit="d2")
        self.org["emps"]["5"] = _emp("5", "ALIYEV DILSHOD", job="j3", div="d2", unit="d2")
        got = self._roles()
        boss = next(r for r in got["roles"]
                    if (r["dept"], r["name"]) == ("Отдел CAPEX", "Директор по производству"))
        self.assertEqual(sorted((m["profile_key"], m["role"], bool(m["by_name"])) for m in boss["members"]),
                         sorted([(tk, "top-manager", False), (nk, "top-manager", True)]))
        self.assertIn((lk, "top-manager", "not_found"),
                      [(w["profile_key"], w["role"], w["why"]) for w in got["without"]])
        # the role only ADDS to the top-manager's own: a right the role lacks
        self.assertNotIn("equipment.setup", caps_for_profile(self.db, tk))
        own = set(caps_for_profile(self.db, tk))
        self._edit(boss["id"], {"equipment.setup": "all"})
        self.assertEqual(set(caps_for_profile(self.db, tk)) - own, {"equipment.setup"})
        self.assertNotIn("equipment.setup", caps_for_profile(self.db, nk))      # a name alone
        self.assertEqual(special_roles.called(special_roles.names_by_profile(self.db)[tk]),
                         ["Директор по производству"])
        # the department's set reaches them too, and the tie's check counts both
        self._dept("d2", {"page.view.skus": "all"})
        self.assertEqual(vfx_roles.caps_with_tie(self.db, tied.id),
                         {"equipment.setup": "all", "page.view.skus": "all"})
        self.assertEqual(vfx_roles.caps_with_tie(self.db, named.id), {})        # not tied: nothing to hand

    def test_a_department_gives_everybody_in_it(self):
        from app.capabilities import caps_for_profile
        from app.models import RoleProfile
        from app.services import vfx_roles
        got = self._roles()
        self.assertEqual([(d["key"], d["name"], d["caps"]) for d in got["depts"]],
                         [("d1", "HR департамент", {}), ("d2", "Отдел CAPEX", {})])
        self.assertEqual({r["dept_key"] for r in got["roles"]}, {"d1", "d2"})
        self._dept("d1", {"page.view.cells": "all", "page.view.skus": "all"})
        self.assertEqual(self._roles()["depts"][0]["caps"], {"page.view.cells": "all", "page.view.skus": "all"})
        self.assertEqual(self.told.call_count, 0)                     # the save's own row is the request's
        self.assertIn("page.view.cells", caps_for_profile(self.db, self.keys[0]))      # tied, in d1
        self.assertNotIn("page.view.cells", caps_for_profile(self.db, self.keys[1]))   # a name alone
        self.assertNotIn("page.view.cells", caps_for_profile(self.db, self.keys[2]))   # another department
        # tying somebody into the department hands them its set: only by one who holds it
        pid = int(self.keys[1].split(":")[1])
        self.db.get(RoleProfile, pid).vfx_employee_id = "2"
        self.db.commit()
        from app.routers import verifix_sync as vs
        with mock.patch.object(vs, "grantable_caps", return_value={"admin.tab.verifixsync": "all"}):
            with self.assertRaises(HTTPException) as e:
                vs._tie_within(self.db, {"role": "guest"}, "profile", pid)
            self.assertEqual(e.exception.status_code, 403)
        vfx_roles.sync(self.db)
        self.assertIn("page.view.skus", caps_for_profile(self.db, self.keys[1]))
        # the position's own and the department's add up, the widest scope winning
        self._edit(self._roles()["roles"][0]["id"], {"staff.attendance.edit": "own"})
        self._dept("d1", {"staff.attendance.edit": "all"})
        self.assertEqual(caps_for_profile(self.db, self.keys[0]), {"staff.attendance.edit": "all"})
        # a move to another department leaves the set behind, and Jurnal is told
        self.told.reset_mock()
        self.org["emps"]["1"].update(div="d2", unit="d2")
        vfx_roles.sync(self.db)
        self.assertEqual(caps_for_profile(self.db, self.keys[0]), {})
        self.assertIn("identity.special_member_removed", [c.args[1] for c in self.told.call_args_list])
        # it waits for the next person, and is the writer's to give only where they hold it
        self.org["emps"]["1"].update(div="d1", unit="d1")
        vfx_roles.sync(self.db)
        self.assertEqual(caps_for_profile(self.db, self.keys[0]), {"staff.attendance.edit": "all"})
        for caps, limit in (({"admin.tab.dbdump": "all"}, {"staff.attendance.edit": "all"}),
                            ({}, {"admin.tab.permissions": "all"})):
            with self.assertRaises(HTTPException) as e:
                self._dept("d1", caps, limit=limit, caller={"sub": "5", "role": "shift-manager"})
            self.assertEqual(e.exception.status_code, 403)
        with self.assertRaises(HTTPException) as e:
            self._dept("nowhere", {"page.view.cells": "all"})
        self.assertEqual(e.exception.status_code, 404)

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


    def test_the_hand_made_roles_go_once(self):
        from datetime import timedelta
        from app import startup
        from app.capabilities import caps_for_profile
        from app.models import SpecialRole, SpecialRoleCap, SpecialRoleMember
        said_at = startup.SPECIAL_BY_HAND_BEFORE

        def make(name, caps, who, at=said_at - timedelta(days=1)):
            r = SpecialRole(name=name, created_at=at)
            self.db.add(r)
            self.db.flush()
            self.db.add_all([SpecialRoleCap(role_id=r.id, capability=c, scope="all") for c in caps])
            self.db.add_all([SpecialRoleMember(role_id=r.id, profile_key=k) for k in who])
            self.db.commit()
        verifix = {r["id"] for r in self._roles()["roles"]}
        self._edit(min(verifix), {"page.view.cells": "all"})
        make("HR Specialist", (), self.keys[:2])
        make("CPO Assistant", ("page.view.skus",), self.keys[3:])
        make("Made since", ("page.view.audits",), (), at=said_at + timedelta(minutes=1))
        report = mock.Mock()
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.object(startup, "_dm_report", report):
            startup.special_roles_by_hand_gone()
            self.db.expire_all()
            left = self.db.query(SpecialRole).all()
            self.assertEqual({r.id for r in left if r.vfx_key}, verifix)
            self.assertEqual([r.name for r in left if not r.vfx_key], ["Made since"])
            self.assertEqual(self.db.query(SpecialRoleMember).count(), 3)   # Verifix's own
            self.assertEqual(sorted(c for (c,) in self.db.query(SpecialRoleCap.capability)),
                             ["page.view.audits", "page.view.cells"])
            with self.pg.Session() as fresh:
                self.assertNotIn("page.view.skus", caps_for_profile(fresh, self.keys[3]))
            rows = [r[2] for r in report.call_args.kwargs["rows"]]
            self.assertEqual(rows, [["HR Specialist: Nafisa Sherkulova, Azimjon Xusanov"],
                                    ["CPO Assistant: Play Reviewer (page.view.skus = all)"]])
            self.assertEqual([c.kwargs["changes"] for c in self.told.call_args_list],
                             [[("page.view.skus", "all", None)], []])
            make("An old one", (), ())
            startup.special_roles_by_hand_gone()                      # once
        self.assertEqual(self.db.query(SpecialRole).filter_by(name="An old one").count(), 1)


if __name__ == "__main__":
    unittest.main()
