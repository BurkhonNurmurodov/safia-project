"""Who may act on an ADMIN (services/admin_guard.py): self yes; another admin
only an owner, and never another owner; impersonated sessions are no owner's."""
from __future__ import annotations

import unittest

from fastapi import HTTPException

from tests import pg_scratch


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class AdminGuard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import Admin, SuperAdmin
        from app.services import admin_guard
        cls.g = admin_guard
        cls.pg = pg_scratch.ScratchDB()
        cls.db = cls.pg.Session()
        # accounts 1, 2 = owners (profiles 11, 12); 3, 4 = regular admins (13, 14)
        for tid, pid in ((1, 11), (2, 12), (3, 13), (4, 14)):
            cls.db.add(Admin(telegram_id=tid, profile_id=pid))
        cls.db.add_all([SuperAdmin(telegram_id=1), SuperAdmin(telegram_id=2)])
        cls.db.commit()
        admin_guard.forget()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.pg.drop()
        cls.g.forget()

    @staticmethod
    def who(tid, **kw):
        return {"sub": str(tid), "role": "admin", **kw}

    def test_owner_is_a_real_admin_session_on_an_owner_account(self):
        self.assertTrue(self.g.is_owner(self.db, self.who(1)))
        self.assertFalse(self.g.is_owner(self.db, self.who(3)))
        self.assertFalse(self.g.is_owner(self.db, self.who(1, imp={"by": "x"})))
        self.assertFalse(self.g.is_owner(self.db, {"sub": "1", "role": "supervisor"}))

    def test_admin_profiles(self):
        may = self.g.may_touch_admin_profile
        self.assertTrue(may(self.db, self.who(3), 13))       # self
        self.assertFalse(may(self.db, self.who(3), 14))      # regular → regular
        self.assertFalse(may(self.db, self.who(3), 11))      # regular → owner
        self.assertTrue(may(self.db, self.who(1), 13))       # owner → regular
        self.assertFalse(may(self.db, self.who(1), 12))      # owner → owner
        self.assertFalse(may(self.db, self.who(1, imp={"by": "x"}), 13))
        self.assertFalse(may(self.db, {"sub": "9", "role": "supervisor"}, 13))

    def test_admin_accounts(self):
        may = self.g.may_touch_admin_account
        self.assertTrue(may(self.db, self.who(3), 3))
        self.assertFalse(may(self.db, self.who(3), 4))
        self.assertTrue(may(self.db, self.who(2), 4))
        self.assertFalse(may(self.db, self.who(2), 1))
        self.assertTrue(may(self.db, self.who(3), 777))      # holds no admin profile

    def test_guards_refuse_quietly_and_leave_other_profiles_alone(self):
        with self.assertRaises(HTTPException) as e:
            self.g.guard_admin_profile(self.db, self.who(3), "admin", 14)
        self.assertEqual(e.exception.status_code, 403)
        self.assertNotIn("owner", str(e.exception.detail).lower())
        self.assertNotIn("super", str(e.exception.detail).lower())
        self.g.guard_admin_profile(self.db, self.who(3), "supervisor", 14)   # not an admin profile
        with self.assertRaises(HTTPException):
            self.g.guard_make_admin(self.db, self.who(3))
        self.g.guard_make_admin(self.db, self.who(2))

    def test_blocks_switch_rights_off_for_regular_admins_only(self):
        from unittest import mock
        from app.capabilities import caller_caps, caller_denied_pages, is_admin_or
        from app.models import AdminBlock
        from app.permissions import role_can_access
        from app.routers import admin_rights
        db, g = self.db, self.g
        try:
            db.add_all([AdminBlock(target="*", capability="admin.tab.dbdump"),
                        AdminBlock(target="3", capability="page.view.zagruzka")])
            db.commit()
            g.forget()
            self.assertEqual(g.blocked_caps(db, self.who(3)), {"admin.tab.dbdump", "page.view.zagruzka"})
            self.assertEqual(g.blocked_caps(db, self.who(4)), {"admin.tab.dbdump"})
            self.assertEqual(g.blocked_caps(db, self.who(1)), frozenset())        # an owner, even under "*"
            self.assertEqual(g.blocked_caps(db, self.who(3, imp={"by": "x"})),   # a «log in as» is the admin's
                             {"admin.tab.dbdump", "page.view.zagruzka"})
            caps = caller_caps(db, self.who(3))
            self.assertNotIn("admin.tab.dbdump", caps)
            self.assertIn("admin.tab.logs", caps)
            # «API» is the owners' page — a regular admin has it only if given on «Profillar»
            self.assertEqual(caller_denied_pages(db, self.who(3)), ["api", "zagruzka"])
            self.assertFalse(role_can_access("admin", ["zagruzka"], {}, [], ["zagruzka"]))
            self.assertTrue(role_can_access("admin", ["zagruzka", "staff"], {}, [], ["zagruzka"]))
            self.assertFalse(is_admin_or(db, self.who(3), "admin.tab.dbdump"))
            self.assertTrue(is_admin_or(db, self.who(3), "admin.tab.logs"))
            self.assertIn("admin.tab.dbdump", caller_caps(db, self.who(2)))

            # the owners' screen does not exist for anyone else
            with mock.patch.object(admin_rights, "_decode", return_value=self.who(3)):
                with self.assertRaises(HTTPException) as e:
                    admin_rights._owner("t", db)
            self.assertEqual(e.exception.status_code, 404)
            with mock.patch.object(admin_rights.action_log, "enrich"):
                out = admin_rights.set_rights(admin_rights.BlocksIn(target="4", caps=["page.view.staff", "nope"]),
                                              db=db, payload=self.who(1))
            self.assertEqual(out["blocks"]["4"], ["page.view.staff"])
            self.assertNotIn("1", {a["tid"] for a in out["admins"]})              # owners are never listed
            with self.assertRaises(HTTPException):
                admin_rights.set_rights(admin_rights.BlocksIn(target="2", caps=[]), db=db, payload=self.who(1))
        finally:
            db.query(AdminBlock).delete()
            db.commit()
            g.forget()


if __name__ == "__main__":
    unittest.main()
