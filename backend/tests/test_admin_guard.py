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


if __name__ == "__main__":
    unittest.main()
