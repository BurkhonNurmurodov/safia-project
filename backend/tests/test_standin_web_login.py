"""A profile no Telegram account holds still gets a login and signs in
(2026-11-28, docs/web-clients.md «A login without Telegram»). Scratch Postgres.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_standin_web_login
"""
from __future__ import annotations

import unittest
from datetime import date

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class StandinLogin(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_holderless_leader_signs_in_as_itself(self):
        from app import web_auth
        from app.identity import _viewer_profile_key
        from app.models import Manager, RoleProfile, TelegramUserRole

        db = self.pg.Session()
        db.add(Manager(id=901, name="Unit 901", archived=False))
        a = RoleProfile(role="leader", name="Ali Valiyev", manager_id=901)
        b = RoleProfile(role="leader", name="Ali Valiyev", manager_id=901)   # a namesake
        db.add_all([a, b])
        db.flush()
        key = f"leader:{a.id}"
        cred = web_auth.ensure_login(db, key)
        other = web_auth.ensure_login(db, f"leader:{b.id}")
        db.commit()
        self.assertIsNotNone(cred)
        self.assertNotEqual(cred.username, other.username)
        self.assertIsNone(web_auth.ensure_login(db, key))          # once only

        ident = web_auth.session_identity(db, key)
        self.assertLess(ident["telegram_id"], 0)
        self.assertEqual(ident["role_ref"], ident["telegram_id"])  # never empty
        self.assertEqual(ident["role_id"], 901)
        payload = web_auth._web_claims(ident, cred)
        self.assertEqual(_viewer_profile_key(db, payload), key)    # not the namesake

        db.add(TelegramUserRole(telegram_id=5551, role="leader", role_id=901, status="approved",
                                full_name="Ali Valiyev", profile_key=key))
        db.commit()
        self.assertEqual(web_auth.session_identity(db, key)["telegram_id"], 5551)

        b.ended_on = date(2026, 11, 1)
        db.commit()
        self.assertIsNone(web_auth.session_identity(db, f"leader:{b.id}"))
        db.close()

    def test_archived_unit_and_guest_cannot(self):
        from app import web_auth
        from app.models import Manager, RoleProfile

        db = self.pg.Session()
        db.add(Manager(id=902, name="Old unit", archived=True))
        g = RoleProfile(role="guest", name="Guest")
        db.add(g)
        db.commit()
        self.assertIsNone(web_auth.session_identity(db, "supervisor:902"))
        self.assertIsNone(web_auth.ensure_login(db, f"guest:{g.id}"))
        db.close()


if __name__ == "__main__":
    unittest.main()
