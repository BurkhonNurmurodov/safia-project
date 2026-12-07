"""Every password changed at once (7 Dec 2026, `services/password_rotation`).
Scratch Postgres; the Telegram bot is a stand-in that only records.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_password_rotation
"""
from __future__ import annotations

import io
import re
import unittest
from datetime import date
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


class _Bot:
    def __init__(self):
        self.msgs, self.docs = [], []

    def send_message(self, chat, text, **kw):
        self.msgs.append((chat, text))

    def send_document(self, chat, f, **kw):
        self.docs.append((chat, f.getvalue(), kw))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Rotation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_every_password_changes_once_and_reaches_its_owner(self):
        import openpyxl
        from app import database, web_auth
        from app.models import Manager, RoleProfile, TelegramUserRole, WebCredential
        from app.services import password_rotation as pr
        from app.startup import REPORT_CHAT_BURKHON

        db = self.pg.Session()
        from app.models import AppSetting
        db.query(AppSetting).filter(AppSetting.key.in_([pr.FLAG, pr.LATE_FLAG])).delete()
        db.add(Manager(id=901, name="Unit 901", archived=False))
        held, holderless, ended, disabled = (
            RoleProfile(role="leader", name=n, manager_id=901)
            for n in ("Held Leader", "Holderless Leader", "Ended Leader", "Disabled Leader"))
        db.add_all([held, holderless, ended, disabled])
        db.flush()
        creds = {p.name: web_auth.ensure_login(db, f"leader:{p.id}")
                 for p in (held, holderless, ended, disabled)}
        db.add(TelegramUserRole(telegram_id=5551, role="leader", role_id=901, status="approved",
                                full_name="Held Leader", profile_key=f"leader:{held.id}"))
        # An admin's account holds the held leader too, and the holderless one:
        # both are taken off it first — no admin gets another profile's password.
        from app.models import Admin, TelegramUser
        db.add(Admin(telegram_id=7777))
        db.add(TelegramUser(telegram_id=7777, full_name="An Admin", role="admin", status="approved", active_role_ref=55))
        db.add(TelegramUserRole(telegram_id=7777, role="leader", role_id=901, status="approved",
                                full_name="Held Leader", profile_key=f"leader:{held.id}"))
        db.add(TelegramUserRole(telegram_id=7777, role="leader", role_id=901, status="approved",
                                full_name="Holderless Leader", profile_key=f"leader:{holderless.id}"))
        ended.ended_on = date(2026, 11, 1)
        creds["Disabled Leader"].enabled = False
        db.commit()
        before = {c.username: (c.password_hash, c.token_version) for c in db.query(WebCredential)}
        self.assertTrue(all(c.password_enc is None for c in db.query(WebCredential)))  # no copies kept
        db.close()

        bot = _Bot()
        with mock.patch.object(database, "SessionLocal", self.pg.Session), \
                mock.patch.object(pr.time, "sleep"):
            summary = pr.run(dry_bot=bot)
            self.assertIsNone(pr.run(dry_bot=bot))            # once, whoever asks again

        self.assertEqual((summary["stripped"], summary["changed"], summary["sent"], summary["file"],
                          summary["silent"]), (2, 4, 1, 1, 2))
        db = self.pg.Session()
        self.assertEqual(db.query(TelegramUserRole).filter_by(telegram_id=7777).count(), 0)
        self.assertEqual(db.query(TelegramUserRole).filter_by(telegram_id=5551).count(), 1)
        self.assertEqual(db.query(TelegramUser).filter_by(telegram_id=7777).one().active_role_ref, 0)
        db.close()
        db = self.pg.Session()
        rows = {c.username: c for c in db.query(WebCredential)}
        for u, (h, v) in before.items():
            self.assertNotEqual(rows[u].password_hash, h)
            self.assertEqual(rows[u].token_version, v + 1)    # every session ended
            self.assertIsNone(rows[u].password_enc)

        # The held profile's holder got theirs, and it signs in.
        (chat, text), = bot.msgs
        self.assertEqual(chat, 5551)
        pw = re.search(r"<code>([A-Za-z0-9]{12})</code>\n\n", text).group(1)
        self.assertTrue(web_auth.verify_password(pw, rows[creds["Held Leader"].username].password_hash))

        # The holderless one is in the operator's file — and nobody else's.
        (chat, data, kw), = bot.docs
        self.assertEqual(chat, REPORT_CHAT_BURKHON)
        ws = openpyxl.load_workbook(io.BytesIO(data)).active
        (n, name, role, login, filed_pw, why), = list(ws.values)[1:]
        self.assertEqual((name, login), ("Holderless Leader", creds["Holderless Leader"].username))
        self.assertEqual(len(filed_pw), 12)
        self.assertTrue(web_auth.verify_password(filed_pw, rows[login].password_hash))
        db.close()


    def test_admins_stripped_late_when_the_rotation_ran_without_it(self):
        """15:00 ran on 4.795.1 (the runner was stuck): the first boot of the new
        code takes the admins' other profiles off, once, and says so."""
        import json
        from app import database
        from app.models import Admin, AppSetting, TelegramUser, TelegramUserRole
        from app.services import password_rotation as pr
        from app.startup import REPORT_CHAT_BURKHON

        db = self.pg.Session()
        db.query(AppSetting).filter(AppSetting.key.in_([pr.FLAG, pr.LATE_FLAG])).delete()
        db.add(AppSetting(key=pr.FLAG, value=json.dumps({"state": "done", "changed": 9})))
        db.add(Admin(telegram_id=8888))
        db.add(TelegramUser(telegram_id=8888, full_name="Late Admin", role="admin",
                            status="approved", active_role_ref=77))
        db.add(TelegramUserRole(telegram_id=8888, role="supervisor", role_id=901,
                                status="approved", full_name="Some Unit"))
        db.add(TelegramUserRole(telegram_id=5552, role="supervisor", role_id=901,
                                status="approved", full_name="Some Unit"))
        db.commit()
        db.close()

        bot = _Bot()
        with mock.patch.object(database, "SessionLocal", self.pg.Session):
            self.assertEqual(pr.strip_admins_late(dry_bot=bot), 1)
            self.assertIsNone(pr.strip_admins_late(dry_bot=bot))      # once
        db = self.pg.Session()
        self.assertEqual(db.query(TelegramUserRole).filter_by(telegram_id=8888).count(), 0)
        self.assertEqual(db.query(TelegramUserRole).filter_by(telegram_id=5552).count(), 1)
        self.assertEqual(db.query(TelegramUser).filter_by(telegram_id=8888).one().active_role_ref, 0)
        state = json.loads(db.query(AppSetting).filter_by(key=pr.FLAG).one().value)
        self.assertEqual((state["changed"], state["stripped"]), (9, 1))
        db.close()
        (chat, text), = bot.msgs
        self.assertEqual(chat, REPORT_CHAT_BURKHON)
        self.assertIn(": 1</b>", text)

    def test_no_late_strip_when_the_rotation_already_stripped(self):
        import json
        from app import database
        from app.models import AppSetting
        from app.services import password_rotation as pr

        db = self.pg.Session()
        db.query(AppSetting).filter(AppSetting.key.in_([pr.FLAG, pr.LATE_FLAG])).delete()
        db.add(AppSetting(key=pr.FLAG, value=json.dumps({"state": "done", "stripped": 2})))
        db.commit()
        db.close()
        bot = _Bot()
        with mock.patch.object(database, "SessionLocal", self.pg.Session):
            self.assertIsNone(pr.strip_admins_late(dry_bot=bot))
        self.assertEqual(bot.msgs, [])


if __name__ == "__main__":
    unittest.main()
