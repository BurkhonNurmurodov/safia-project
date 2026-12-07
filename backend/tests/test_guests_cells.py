"""The 1 Dec «Yacheykalar»-only guests (`startup.guests_cells_dec01`): made once,
cells open and the guest role's pages denied, tied to Verifix only on a sure
name match, every login DM'd to the operator alone — passwords that log in."""
import re
import sys
import types
import unittest
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class GuestsCellsDB(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_made_granted_tied_and_sent_once(self):
        from app import startup, web_auth
        from app.models import ProfilePermission, RoleProfile, WebCredential
        from app.services import verifix_org, verifix_sync

        sent = []
        fake_tg = types.ModuleType("app.telegram_bot")
        fake_tg.bot = types.SimpleNamespace(send_message=lambda chat, text, **kw: sent.append((chat, text)))
        sure = {"emp": {"id": "77", "name": "KOLMIKOVA YEKATERINA", "job": "Operator"}, "how": "full"}

        def match(toks, *a):
            return sure if toks and toks[0] == "KOLMIKOVA" else {"reason": "ambiguous"}

        ties = []
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.object(startup, "_dm_report"), \
                mock.patch.dict(sys.modules, {"app.telegram_bot": fake_tg}), \
                mock.patch.object(verifix_org, "stored", return_value=({"emps": {}}, None)), \
                mock.patch.object(verifix_sync, "Ctx", return_value=types.SimpleNamespace(
                    working=None, gone=None, working_rows=None)), \
                mock.patch.object(verifix_org, "match", side_effect=match), \
                mock.patch.object(verifix_sync, "tie_by_hand",
                                  side_effect=lambda db, kind, pid, vid, by: ties.append((kind, pid, vid))):
            startup.guest_erkinov_cells()
            startup.guests_cells_dec01()
            startup.guests_cells_dec01()          # flag-guarded: nothing twice

        db = self.pg.Session()
        guests = db.query(RoleProfile).filter_by(role="guest").order_by(RoleProfile.id).all()
        self.assertEqual([g.name for g in guests],
                         [startup.GUEST_ERKINOV_NAME, *startup.GUESTS_CELLS_NAMES])
        for g in guests:
            perms = {r.capability: (r.mode, r.scope) for r in
                     db.query(ProfilePermission).filter_by(profile_key=f"guest:{g.id}")}
            self.assertEqual(perms["page.view.cells"], ("grant", "all"))
            self.assertEqual(perms["page.view.education"][0], "deny")

        kol = guests[1]
        self.assertEqual(ties, [("profile", kol.id, "77")])

        self.assertEqual(len(sent), 1)
        chat, text = sent[0]
        self.assertEqual(chat, startup.REPORT_CHAT_BURKHON)
        self.assertIn("✅ KOLMIKOVA YEKATERINA · Operator", text)
        self.assertIn("bir nechta odam mos keldi", text)
        for g in guests:
            cred = db.query(WebCredential).filter_by(profile_key=f"guest:{g.id}").one()
            # No readable copy is kept from 2026-12-07 (web_auth.set_password):
            # the DM is the one place the password is — and it must sign in.
            self.assertIsNone(cred.password_enc)
            m = re.search(rf"<code>{re.escape(cred.username)}</code>\nParol: <code>([^<]+)</code>", text)
            self.assertIsNotNone(m)
            pw = m.group(1)
            self.assertTrue(web_auth.verify_password(pw, cred.password_hash))
            # nobody holds the profile yet, and the login still signs in (a stand-in)
            self.assertIsNotNone(web_auth.session_identity(db, f"guest:{g.id}"))
            self.assertIn(f"<code>{cred.username}</code>", text)
            self.assertIn(f"<code>{pw}</code>", text)
        db.close()


if __name__ == "__main__":
    unittest.main()
