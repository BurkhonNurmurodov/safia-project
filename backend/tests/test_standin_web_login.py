"""A profile no Telegram account holds still gets a login and signs in
(2026-11-28, docs/web-clients.md «A login without Telegram»). Scratch Postgres.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_standin_web_login
"""
from __future__ import annotations

import unittest
from datetime import date, datetime, timedelta, timezone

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

    def test_archived_unit_cannot_and_a_guest_can(self):
        from app import web_auth
        from app.models import Manager, RoleProfile

        db = self.pg.Session()
        db.add(Manager(id=902, name="Old unit", archived=True))
        g = RoleProfile(role="guest", name="Guest")
        db.add(g)
        db.commit()
        self.assertIsNone(web_auth.session_identity(db, "supervisor:902"))
        self.assertIsNotNone(web_auth.ensure_login(db, f"guest:{g.id}"))   # 30 Nov: guests too
        db.commit()
        ident = web_auth.session_identity(db, f"guest:{g.id}")
        self.assertEqual((ident["role"], ident["role_id"]), ("guest", g.id))
        db.close()

    def test_guest_backfill_skips_a_pending_signup(self):
        from unittest import mock
        from app import startup
        from app.models import RoleProfile, TelegramUserRole, WebCredential

        db = self.pg.Session()
        made_by_admin = RoleProfile(role="guest", name="Islom Test")
        asked_in_bot = RoleProfile(role="guest", name="Bot Request")
        db.add_all([made_by_admin, asked_in_bot])
        db.flush()
        db.add(TelegramUserRole(telegram_id=5553, role="guest", role_id=asked_in_bot.id,
                                status="pending", full_name="Bot Request"))
        db.commit()
        a, b = made_by_admin.id, asked_in_bot.id
        db.close()

        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
             mock.patch.object(startup, "_dm_report"):
            startup.web_logins_guests_nov30()

        db = self.pg.Session()
        keys = {k for (k,) in db.query(WebCredential.profile_key)}
        self.assertIn(f"guest:{a}", keys)
        self.assertNotIn(f"guest:{b}", keys)
        db.close()

    def test_backfill_gives_the_missing_ones_a_login_once(self):
        from unittest import mock
        from app import startup, web_auth
        from app.models import AppSetting, Manager, RoleProfile, WebCredential

        db = self.pg.Session()
        db.add_all([Manager(id=911, name="Live unit", archived=False),
                    Manager(id=912, name="Gone unit", archived=True)])
        lead = RoleProfile(role="leader", name="Vali Aliyev", manager_id=911)
        left = RoleProfile(role="leader", name="Left Person", manager_id=911,
                           ended_on=date(2026, 10, 1))
        top = RoleProfile(role="top-manager", name="Top Boss")
        guest = RoleProfile(role="guest", name="A Guest")
        db.add_all([lead, left, top, guest])
        db.flush()
        kept = web_auth.ensure_login(db, f"top-manager:{top.id}")
        db.commit()
        kept_hash = kept.password_hash
        lead_id, left_id, top_id, guest_id = lead.id, left.id, top.id, guest.id
        keys = {k for (k,) in db.query(WebCredential.profile_key)}
        db.close()

        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
             mock.patch.object(startup, "_dm_report") as report:
            startup.web_logins_backfill_nov28()
            startup.web_logins_backfill_nov28()          # the flag stops a second pass
        self.assertEqual(report.call_count, 1)

        db = self.pg.Session()
        made = {k for (k,) in db.query(WebCredential.profile_key)} - keys
        self.assertIn("supervisor:911", made)
        self.assertIn(f"leader:{lead_id}", made)
        for k in ("supervisor:912", f"leader:{left_id}", f"guest:{guest_id}"):
            self.assertNotIn(k, made)
        self.assertEqual(db.query(WebCredential).filter_by(profile_key=f"top-manager:{top_id}")
                         .one().password_hash, kept_hash)   # an existing login untouched
        self.assertTrue(db.query(AppSetting).filter_by(key=startup.WEB_LOGINS_BACKFILL_FLAG).first())
        db.close()

    def test_forgot_leaves_a_password_nobody_would_receive(self):
        from unittest import mock
        from starlette.requests import Request
        from app import web_auth
        from app.models import Manager, RoleProfile, TelegramUserRole
        from app.routers import web_login

        db = self.pg.Session()
        db.add(Manager(id=921, name="Unit 921", archived=False))
        p = RoleProfile(role="leader", name="No Telegram", manager_id=921)
        db.add(p)
        db.flush()
        key = f"leader:{p.id}"
        cred = web_auth.ensure_login(db, key)
        db.commit()
        before = cred.password_hash
        req = Request({"type": "http", "method": "POST", "path": "/api/auth/web/forgot",
                       "headers": [], "client": ("10.9.9.9", 1)})
        from app import database
        from app.services import signin_guard
        bot = mock.MagicMock()
        with mock.patch.object(web_auth, "dm_credentials", return_value=1), \
                mock.patch.object(database, "SessionLocal", self.pg.Session), \
                mock.patch.object(signin_guard, "_sync", True), \
                mock.patch.object(signin_guard, "_bot_override", bot):
            web_login.web_forgot(web_login.ForgotBody(username=cred.username), req, db)
            db.refresh(cred)
            self.assertEqual(cred.password_hash, before)            # no holder: untouched
            self.assertFalse(bot.send_message.called)

            db.add(TelegramUserRole(telegram_id=5552, role="leader", role_id=921, status="approved",
                                    full_name="No Telegram", profile_key=key))
            db.commit()
            web_login.web_forgot(web_login.ForgotBody(username=cred.username), req, db)
            db.refresh(cred)
            self.assertEqual(cred.password_hash, before)            # a holder: ASKED, not reset
            (chat, _text), kw = bot.send_message.call_args
            self.assertEqual(chat, 5552)
            yes = kw["reply_markup"].keyboard[0][0].callback_data
            self.assertTrue(yes.startswith("fr:y:"))
            signin_guard.on_callback(5552, yes)                     # «Ha» → the new password
            db.expire_all()
            self.assertNotEqual(db.get(type(cred), cred.id).password_hash, before)
        db.close()


if __name__ == "__main__":
    unittest.main()
