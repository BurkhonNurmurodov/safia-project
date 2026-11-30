"""A non-admin holder of the Permissions tab grants only what they hold
(docs/permissions.md «A non-admin grants only what they hold», 2026-11-30):
`capabilities.grantable_caps` is the answer, the save refuses past it, the
copy leaves out what lies past it and counts it."""
from __future__ import annotations

import unittest
from unittest import mock

from fastapi import HTTPException

from tests import pg_scratch

GRANTER = 500          # a shift-manager login given the Permissions tab
SOURCE, DEST, TARGET = 700, 800, 900


class GrantableLogic(unittest.TestCase):
    """The same answer with every lookup stood in for — runs with no Postgres."""

    def _limit(self, held, opens=(), sight=None, bound=False, denied=()):
        from app import capabilities as c
        from app.permissions import PAGE_KEYS
        matrix = {p: (["shift-manager"] if p in opens else []) for p in PAGE_KEYS}
        with mock.patch.object(c, "caller_caps", return_value=dict(held)), \
             mock.patch.object(c, "capability_pages", return_value=[]), \
             mock.patch.object(c, "caller_denied_pages", return_value=list(denied)), \
             mock.patch.object(c, "page_scopes", return_value=dict(sight or {})), \
             mock.patch.object(c.factory_scope, "plant_bound", return_value=bound), \
             mock.patch("app.permissions.get_page_access", return_value=matrix):
            return c.grantable_caps(None, {"sub": "5", "role": "shift-manager"})

    def test_grants_and_role_pages_are_held(self):
        from app.capabilities import exceeds_grantable
        limit = self._limit({"admin.tab.permissions": "all", "staff.attendance.edit": "own",
                             "page.view.leaders": "all"},
                            opens=("staff", "workers"), sight={"leaders": "all"})
        self.assertEqual(limit["staff.attendance.edit"], "own")
        self.assertEqual(limit["page.view.leaders"], "all")
        self.assertEqual(limit["page.view.staff"], "own")
        self.assertIn("page.view.workers", limit)
        self.assertNotIn("page.view.cells", limit)
        self.assertNotIn("admin.tab.dbdump", limit)
        self.assertTrue(exceeds_grantable(limit, "admin.tab.dbdump", "all"))
        self.assertTrue(exceeds_grantable(limit, "staff.attendance.edit", "all"))
        self.assertFalse(exceeds_grantable(limit, "staff.attendance.edit", "own"))
        self.assertTrue(exceeds_grantable(limit, "page.view.staff", "all"))
        self.assertFalse(exceeds_grantable(limit, "page.view.workers", "all"))  # unscoped
        self.assertTrue(exceeds_grantable(limit, "staff.attendance.delete"))   # a revoke too
        self.assertFalse(exceeds_grantable(None, "admin.tab.dbdump", "all"))

    def test_a_denied_page_and_a_plant_bound_reach(self):
        limit = self._limit({"page.view.leaders": "all"}, opens=("staff",),
                            sight={"leaders": "all"}, denied=("staff",), bound=True)
        self.assertNotIn("page.view.staff", limit)
        self.assertEqual(limit["page.view.leaders"], "own")

    def test_the_save_refuses_before_it_writes(self):
        from app.routers import admin
        limit = {"admin.tab.permissions": "all", "staff.attendance.edit": "own",
                 "page.view.staff": "own"}
        caller = {"sub": "5", "role": "shift-manager", "full_name": "G"}
        with mock.patch.object(admin, "grantable_caps", return_value=limit):
            for kw in ({"grants": {"admin.tab.dbdump": "all"}},
                       {"grants": {"staff.attendance.edit": "all"}},
                       {"revokes": ["staff.attendance.delete"]},
                       {"denies": ["page.view.cells"]},
                       {"opens": {"page.view.staff": "all"}},
                       {"opens": {"page.view.cells": "off"}}):
                with self.assertRaises(HTTPException, msg=kw) as e:
                    admin.admin_set_capabilities(admin.CapabilitiesPayload(keys=[9], **kw),
                                                 db=None, admin_payload=caller)
                self.assertEqual(e.exception.status_code, 403)

    def test_role_ticks_move_only_on_pages_the_caller_opens(self):
        """The org chart's role ticks (`PUT /admin/page-access`, the whole matrix)."""
        from app.permissions import PAGE_KEYS
        from app.routers import admin
        before = {p: [] for p in PAGE_KEYS}
        before.update({"staff": ["shift-manager"], "cells": ["supervisor"]})
        limit = {"page.view.staff": "own"}
        caller = {"sub": "5", "role": "shift-manager"}
        saved = {}
        with mock.patch.object(admin, "grantable_caps", return_value=limit), \
             mock.patch.object(admin, "get_page_access", return_value=before), \
             mock.patch.object(admin, "set_page_access", side_effect=lambda db, m: saved.update(m) or m), \
             mock.patch.object(admin.action_log, "enrich"):
            with self.assertRaises(HTTPException) as e:      # a page they cannot open
                admin.admin_update_page_access(
                    admin.PageAccessPayload(pages={**before, "cells": ["supervisor", "leader"]}),
                    db=None, _caller=caller)
            self.assertEqual(e.exception.status_code, 403)
            self.assertEqual(saved, {})
            # their own page moves; one left out of the payload stays as it was
            pages = {p: v for p, v in before.items() if p != "cells"}
            admin.admin_update_page_access(
                admin.PageAccessPayload(pages={**pages, "staff": ["shift-manager", "leader"]}),
                db=None, _caller=caller)
        self.assertEqual(saved["staff"], ["shift-manager", "leader"])
        self.assertEqual(saved["cells"], ["supervisor"])

    def test_an_admin(self):
        from app import capabilities as c
        from app.services import admin_guard
        with mock.patch.object(admin_guard, "blocked_caps", return_value=frozenset()):
            self.assertIsNone(c.grantable_caps(None, {"sub": "1", "role": "admin"}))
        with mock.patch.object(admin_guard, "blocked_caps",
                               return_value=frozenset({"admin.tab.dbdump"})):
            limit = c.grantable_caps(None, {"sub": "1", "role": "admin"})
        self.assertNotIn("admin.tab.dbdump", limit)
        self.assertEqual(limit["admin.tab.logs"], "all")


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class GrantOnlyHeld(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import TelegramUser, UserCapability
        cls.pg = pg_scratch.ScratchDB()
        cls.db = cls.pg.Session()
        for cap, scope in (("admin.tab.permissions", "all"),
                           ("staff.attendance.edit", "own"),
                           ("page.view.leaders", "all")):
            cls.db.add(UserCapability(telegram_id=GRANTER, capability=cap, scope=scope))
        for cap, scope in (("admin.tab.dbdump", "all"), ("staff.attendance.edit", "own"),
                           ("staff.attendance.delete", "all")):
            cls.db.add(UserCapability(telegram_id=SOURCE, capability=cap, scope=scope))
        cls.db.add(TelegramUser(telegram_id=SOURCE, full_name="Source", role="guest"))
        cls.db.commit()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.pg.drop()

    granter = {"sub": str(GRANTER), "role": "shift-manager", "full_name": "Granter"}

    def test_what_a_non_admin_holds(self):
        from app.capabilities import exceeds_grantable, grantable_caps
        limit = grantable_caps(self.db, self.granter)
        self.assertEqual(limit["admin.tab.permissions"], "all")
        self.assertEqual(limit["staff.attendance.edit"], "own")
        self.assertEqual(limit["page.view.leaders"], "all")      # their own grant at «all»
        self.assertEqual(limit["page.view.staff"], "own")        # their role opens it
        self.assertIn("page.view.workers", limit)                # role-opened, unscoped
        self.assertNotIn("page.view.cells", limit)               # neither role nor grant
        self.assertNotIn("admin.tab.dbdump", limit)
        self.assertNotIn("staff.attendance.delete", limit)

        self.assertFalse(exceeds_grantable(limit, "staff.attendance.edit", "own"))
        self.assertTrue(exceeds_grantable(limit, "staff.attendance.edit", "all"))
        self.assertTrue(exceeds_grantable(limit, "page.view.staff", "all"))
        self.assertFalse(exceeds_grantable(limit, "page.view.workers", "all"))   # unscoped
        self.assertFalse(exceeds_grantable(limit, "page.view.leaders", "all"))
        self.assertTrue(exceeds_grantable(limit, "staff.attendance.delete"))    # a revoke too
        self.assertFalse(exceeds_grantable(None, "admin.tab.dbdump", "all"))

        self.assertIsNone(grantable_caps(self.db, {"sub": "1", "role": "admin"}))

    def _save(self, **kw):
        from app.routers import admin
        with mock.patch.object(admin.action_log, "enrich"):
            return admin.admin_set_capabilities(
                admin.CapabilitiesPayload(keys=[TARGET], **kw), db=self.db,
                admin_payload=self.granter)

    def test_the_save_refuses_past_the_limit(self):
        from app.models import UserCapability
        for kw in ({"grants": {"admin.tab.dbdump": "all"}},
                   {"grants": {"staff.attendance.edit": "all"}},
                   {"revokes": ["staff.attendance.delete"]},
                   {"opens": {"page.view.cells": "all"}},
                   {"opens": {"page.view.staff": "all"}},
                   {"grants": {"staff.attendance.edit": "own", "admin.tab.dbdump": "all"}}):
            with self.assertRaises(HTTPException, msg=kw) as e:
                self._save(**kw)
            self.assertEqual(e.exception.status_code, 403)
        self.assertEqual(self.db.query(UserCapability).filter_by(telegram_id=TARGET).count(), 0)

        self._save(grants={"staff.attendance.edit": "own", "admin.tab.permissions": "all"})
        held = {r.capability: r.scope for r in
                self.db.query(UserCapability).filter_by(telegram_id=TARGET)}
        self.assertEqual(held, {"staff.attendance.edit": "own", "admin.tab.permissions": "all"})

    def test_the_copy_leaves_out_what_lies_past_it(self):
        from app.models import UserCapability
        from app.routers import admin
        self.db.add(UserCapability(telegram_id=DEST, capability="staff.attendance.delete", scope="all"))
        self.db.commit()
        with mock.patch.object(admin.action_log, "enrich"):
            out = admin.admin_copy_capabilities(
                admin.CopyCapabilitiesPayload(source_key=SOURCE, keys=[DEST]),
                db=self.db, admin_payload=self.granter)
        self.assertEqual(out["skipped"], 2)         # dbdump, attendance.delete
        held = {r.capability for r in self.db.query(UserCapability).filter_by(telegram_id=DEST)}
        # copied what the granter holds; the entry they do not hold is left alone
        self.assertEqual(held, {"staff.attendance.edit", "staff.attendance.delete"})


if __name__ == "__main__":
    unittest.main()
