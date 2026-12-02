"""Special roles («Maxsus rollar», docs/permissions.md «Special roles»,
2026-12-02): a named set of capabilities a profile holds on top of its own
role counts as the position's own grant everywhere access is resolved, and
only capabilities the writer holds can be put in one or handed out with it."""
from __future__ import annotations

import unittest
from datetime import timedelta
from unittest import mock

from fastapi import HTTPException

from tests import pg_scratch


class SpecialRolesLogic(unittest.TestCase):
    """No database: every lookup stood in for."""

    def test_widest_scope_wins(self):
        from app.services.special_roles import merge, widest
        self.assertEqual(widest("own", "all"), "all")
        self.assertEqual(widest(None, "own"), "own")
        self.assertEqual(merge({"a": "own", "b": "all"}, {"a": "all", "c": "own"}),
                         {"a": "all", "b": "all", "c": "own"})

    def test_a_profiles_grants_include_its_special_roles(self):
        from app import capabilities as c
        from app.services import special_roles
        rows = (("staff.attendance.edit", "own", "grant"), ("page.view.cells", "all", "deny"))
        with mock.patch.object(c, "_profile_rows", return_value=rows), \
             mock.patch.object(special_roles, "for_profile",
                               return_value={"staff.attendance.edit": "all",
                                             "admin.tab.logs": "all", "no.such.cap": "all"}):
            got = c.caps_for_profile(None, "top-manager:5")
        self.assertEqual(got, {"staff.attendance.edit": "all", "admin.tab.logs": "all"})

    def test_the_org_chart_and_the_baseline_count_them(self):
        from app.permissions import PAGE_KEYS
        from app.services import org_chart
        matrix = {p: [] for p in PAGE_KEYS}
        role = {"page.view.cells": "all", "staff.attendance.edit": "own"}
        acc = org_chart.resolve_access("top-manager", matrix, {}, [], role_grants=role)
        pages = {r["page"]: r for r in acc["pages"]}
        self.assertEqual(pages["cells"]["grant"], "all")
        self.assertIn("staff", pages)                       # implied by the action
        # a special role is part of the baseline, never stripped like an own entry
        base = org_chart.page_baseline("top-manager", matrix, {"page.view.cells": "own"}, [],
                                       role_grants=role)
        self.assertEqual(base.get("cells"), "all")
        self.assertNotIn("cells", org_chart.page_baseline("top-manager", matrix,
                                                          {"page.view.cells": "own"}, []))

    def test_only_rights_the_writer_holds(self):
        from app.routers import admin
        from app.services import special_roles
        caller = {"sub": "5", "role": "shift-manager", "full_name": "G"}
        limit = {"staff.attendance.edit": "own", "admin.tab.permissions": "all"}
        with mock.patch.object(admin, "grantable_caps", return_value=limit), \
             mock.patch.object(special_roles, "name_taken", return_value=False):
            for caps in ({"admin.tab.dbdump": "all"}, {"staff.attendance.edit": "all"}):
                with self.assertRaises(HTTPException, msg=caps) as e:
                    admin.admin_create_special_role(
                        admin.SpecialRoleIn(name="Director", caps=caps), db=None, caller=caller)
                self.assertEqual(e.exception.status_code, 403)
            with self.assertRaises(HTTPException) as e:      # an unknown capability
                admin.admin_create_special_role(
                    admin.SpecialRoleIn(name="Director", caps={"nope": "all"}), db=None, caller=caller)
            self.assertEqual(e.exception.status_code, 400)
            with self.assertRaises(HTTPException) as e:      # a blank name
                admin.admin_create_special_role(
                    admin.SpecialRoleIn(name="   ", caps={}), db=None, caller=caller)
            self.assertEqual(e.exception.status_code, 400)


class SpecialNamesInPlaceOfCategory(unittest.TestCase):
    """The header, the switcher and the own profile page print a profile's
    special roles instead of its category (2026-12-02) — read from
    /api/my-capabilities' `special` / `special_of`."""

    def test_active_and_other_profiles(self):
        from app.routers import settings as st
        from app.services import special_roles
        names = {"guest:7": [{"id": 1, "name": "Director of Production"}],
                 "leader:3": [{"id": 2, "name": "Auditor"}]}
        with mock.patch.object(special_roles, "names_by_profile", return_value=names), \
             mock.patch("app.identity.viewer_profile_key", return_value="guest:7"), \
             mock.patch("app.capabilities.account_profile_keys", return_value={"guest:7", "leader:3", "x:1"}):
            out = st._special_names(None, {"sub": "5", "role": "guest"})
            self.assertEqual(out["special"], ["Director of Production"])
            self.assertEqual(out["special_of"], {"guest:7": ["Director of Production"], "leader:3": ["Auditor"]})
            web = st._special_names(None, {"sub": "5", "role": "guest", "web": True})
            self.assertEqual(web["special_of"], {})          # a password session is ONE profile
        with mock.patch.object(special_roles, "names_by_profile", return_value={}):
            self.assertEqual(st._special_names(None, {"sub": "5"}), {"special": [], "special_of": {}})


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class SpecialRolesFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import RoleProfile
        cls.pg = pg_scratch.ScratchDB()
        cls.db = cls.pg.Session()
        cls.tm = RoleProfile(role="top-manager", name="Maksud Mamatov")
        cls.db.add(cls.tm)
        cls.db.commit()
        cls.key = f"top-manager:{cls.tm.id}"

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.pg.drop()

    admin = {"sub": "1", "role": "admin", "full_name": "Admin"}

    def _fresh(self):
        self.db.expire_all()
        self.db.info.pop("session_memo", None)

    def test_create_assign_expire_delete(self):
        from app.capabilities import cap_holder_targets, caps_for_profile
        from app.routers import admin
        from app.services import special_roles
        with mock.patch.object(admin.action_log, "enrich"), \
             mock.patch.object(admin, "grantable_caps", return_value=None):
            rid = admin.admin_create_special_role(
                admin.SpecialRoleIn(name="Director of Production",
                                    caps={"page.view.cells": "all", "admin.tab.logs": "own"}),
                db=self.db, caller=self.admin)["id"]
            with self.assertRaises(HTTPException) as e:        # names are unique, any case
                admin.admin_create_special_role(
                    admin.SpecialRoleIn(name="director of production", caps={}),
                    db=self.db, caller=self.admin)
            self.assertEqual(e.exception.status_code, 409)
            admin.admin_set_special_member(rid, admin.SpecialMemberIn(profile_key=self.key),
                                           db=self.db, caller=self.admin)
        self._fresh()
        caps = caps_for_profile(self.db, self.key)
        self.assertEqual(caps.get("page.view.cells"), "all")
        self.assertEqual(caps.get("admin.tab.logs"), "all")   # an unscoped cap is stored «all»
        self.assertIn(self.key, cap_holder_targets(self.db, "page.view.cells")[0])
        self.assertEqual(special_roles.names_by_profile(self.db).get(self.key),
                         [{"id": rid, "name": "Director of Production"}])

        # an end date in the past stops it counting
        from app.models import SpecialRoleMember
        m = self.db.query(SpecialRoleMember).filter_by(role_id=rid, profile_key=self.key).one()
        m.until = special_roles.today() - timedelta(days=1)
        self.db.commit()
        self._fresh()
        self.assertNotIn("page.view.cells", caps_for_profile(self.db, self.key))
        self.assertNotIn(self.key, special_roles.names_by_profile(self.db))   # no chip once ended

        with mock.patch.object(admin.action_log, "enrich"), \
             mock.patch.object(admin, "grantable_caps", return_value=None):
            admin.admin_delete_special_role(rid, db=self.db, caller=self.admin)
        self._fresh()
        out = admin.admin_special_roles(db=self.db, caller=self.admin)
        self.assertEqual(out["roles"], [])


if __name__ == "__main__":
    unittest.main()
