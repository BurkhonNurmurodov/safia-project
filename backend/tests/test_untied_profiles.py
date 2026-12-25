"""A profile with no Verifix tie is deleted 7 days after it is first seen
untied (docs/verifix.md). Scratch Postgres (`SAFIA_TEST_PG`, see `pg_scratch`).
"""
from __future__ import annotations

import unittest
from datetime import date, timedelta
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

D0 = date(2026, 12, 24)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class UntiedProfiles(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.routers import profiles
        from app.services import action_log, untied_profiles as up
        self.up = up
        self.tell = mock.patch.object(up, "_tell", return_value=1).start()
        mock.patch.object(action_log, "record_system").start()
        mock.patch.object(profiles, "_links_changed").start()
        self.addCleanup(mock.patch.stopall)
        self.db = self.pg.Session()
        self.addCleanup(self.db.close)
        from app.models import AppSetting, Manager, RoleProfile
        for m in (AppSetting, RoleProfile, Manager):
            self.db.query(m).delete()
        self.db.commit()

    def _run(self, days):
        """The daily pass on each of `days` (offsets from D0); → the last result."""
        res = None
        for n in days:
            res = self.up.daily(self.db, D0 + timedelta(days=n))
        return res

    def _profile(self, role, name, tied=None, **kw):
        from app.models import RoleProfile
        p = RoleProfile(role=role, name=name, vfx_employee_id=tied, **kw)
        self.db.add(p)
        self.db.commit()
        return p.id

    def test_deleted_on_the_seventh_day_and_only_the_untied(self):
        from app.models import RoleProfile
        gone = self._profile("guest", "Ali Valiyev")
        tied = self._profile("top-manager", "Vali Aliyev", tied="77")
        self.assertEqual(self._run(range(0, 7))["deleted"], 0)
        self.assertIsNotNone(self.db.get(RoleProfile, gone))
        self.assertIn("31.12.2026", self.tell.call_args.args[0])
        self.assertIn("Ali Valiyev", self.tell.call_args.args[0])
        self.assertEqual(self._run([7])["deleted"], 1)
        self.assertIsNone(self.db.get(RoleProfile, gone))
        self.assertIsNotNone(self.db.get(RoleProfile, tied))

    def test_tied_in_time_stays_and_a_later_untie_starts_over(self):
        from app.models import RoleProfile
        pid = self._profile("leader", "Ali Valiyev")
        self._run(range(0, 4))
        self.db.get(RoleProfile, pid).vfx_employee_id = "5"
        self.db.commit()
        self.assertEqual(self._run(range(4, 9))["pending"], 0)
        self.db.get(RoleProfile, pid).vfx_employee_id = None
        self.db.commit()
        self.assertEqual(self._run(range(9, 16))["deleted"], 0)      # 7 days of its own
        self.assertEqual(self._run([16])["deleted"], 1)

    def test_nobody_goes_unwarned_or_over_the_cap(self):
        from app.models import RoleProfile
        pid = self._profile("guest", "Ali Valiyev")
        self.tell.return_value = 0                                   # Telegram down all week
        self.assertEqual(self._run(range(0, 9))["deleted"], 0)
        self.tell.return_value = 1
        with mock.patch.object(self.up, "CAP", 0):
            self.assertEqual(self._run([9, 10])["deleted"], 0)
        self.assertIsNotNone(self.db.get(RoleProfile, pid))
        self.assertEqual(self._run([11])["deleted"], 1)

    def test_a_unit_with_leaders_is_archived_and_keeps_them(self):
        from app.models import Manager, RoleProfile
        self.db.add(Manager(id=900, name="Unit", shift=1))
        self.db.commit()
        led = self._profile("leader", "Tied Leader", tied="9", manager_id=900)
        res = self._run(range(0, 8))
        self.assertEqual((res["deleted"], res["archived"]), (0, 1))
        self.db.expire_all()
        self.assertTrue(self.db.get(Manager, 900).archived)
        self.assertIsNotNone(self.db.get(RoleProfile, led))
        self.assertEqual(self._run([8])["pending"], 0)               # archived: past the rule


if __name__ == "__main__":
    unittest.main()
