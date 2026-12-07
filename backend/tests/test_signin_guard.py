"""The browser sign-in's guard (7 Dec 2026, `services/signin_guard`): wrong
passwords counted per DEVICE, the admins' alert at 5 edited as tries go on, the
block at 15, Block / Unblock on the alert, «Men emas» on a new device, and
«forgot password» asking the holder first. Scratch Postgres; the Telegram bot
is a stand-in that only records.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_signin_guard
"""
from __future__ import annotations

import json
import os
import re
import unittest
from datetime import timedelta
from types import SimpleNamespace
from unittest import mock
from urllib.parse import quote

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

ADMINS = (7001, 7002)
HOLDER = 5561
CHROME_ANDROID = ("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) "
                  "Chrome/131.0.0.0 Mobile Safari/537.36")
CHROME_WIN = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/131.0.0.0 Safari/537.36")


class _Bot:
    def __init__(self):
        self.sent, self.edits, self._n = [], [], 100

    def send_message(self, chat, text, **kw):
        self._n += 1
        self.sent.append(SimpleNamespace(chat=chat, text=text, kb=kw.get("reply_markup"), id=self._n))
        return SimpleNamespace(message_id=self._n)

    def edit_message_text(self, text, chat_id=None, message_id=None, **kw):
        self.edits.append(SimpleNamespace(chat=chat_id, id=message_id, text=text,
                                          kb=kw.get("reply_markup")))

    def to(self, chat):
        return [m for m in self.sent if m.chat == chat]


def _buttons(kb):
    return [b.callback_data for row in (kb.keyboard if kb else []) for b in row]


def _request(path, device=None, ua=CHROME_ANDROID, ip="198.51.100.4"):
    from starlette.requests import Request
    headers = [(b"user-agent", ua.encode())]
    if device:
        headers.append((b"x-device", quote(json.dumps(device)).encode()))
    return Request({"type": "http", "method": "POST", "path": path, "headers": headers,
                    "client": (ip, 1)})


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class SigninGuard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app import database, web_auth
        from app.services import signin_guard as sg
        web_auth._ip_hits.clear()
        self.bot = _Bot()
        for p in (mock.patch.object(database, "SessionLocal", self.pg.Session),
                  mock.patch.object(sg, "_sync", True),
                  mock.patch.object(sg, "_bot_override", self.bot)):
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(web_auth._ip_hits.clear)

    def _login(self, name: str, unit: int):
        """A leader profile with a login, a password we know, one holder and
        two admins."""
        from app import web_auth
        from app.models import Admin, Manager, RoleProfile, TelegramUserRole
        db = self.pg.Session()
        db.add(Manager(id=unit, name=f"Unit {unit}", archived=False))
        p = RoleProfile(role="leader", name=name, manager_id=unit)
        db.add(p)
        db.flush()
        key = f"leader:{p.id}"
        cred = web_auth.ensure_login(db, key)
        web_auth.set_password(cred, "Right-Pass-123")
        db.add(TelegramUserRole(telegram_id=HOLDER + unit, role="leader", role_id=unit,
                                status="approved", full_name=name, profile_key=key))
        for tid in ADMINS:
            if not db.query(Admin).filter_by(telegram_id=tid).first():
                db.add(Admin(telegram_id=tid))
        db.commit()
        out = (cred.username, key, HOLDER + unit)
        db.close()
        return out

    def _try(self, username, password, device, **kw):
        from fastapi import HTTPException
        from app.routers import web_login
        db = self.pg.Session()
        try:
            return web_login.web_login(web_login.LoginBody(username=username, password=password),
                                       _request("/api/auth/web/login", device, **kw), db)
        except HTTPException as e:
            return e
        finally:
            db.close()

    def test_five_alert_every_admin_once_then_the_same_message_is_edited_and_fifteen_block(self):
        from app.models import SigninDevice
        from app.services import signin_guard as sg
        username, _, _ = self._login("Guarded Leader", 941)
        attacker = {"id": "a" * 32, "model": "SM-A546E", "pv": "14.0.0", "scr": "412x915@2.6",
                    "tz": "Asia/Tashkent", "lang": "ru-RU,uz"}

        for i in range(4):
            self.assertEqual(self._try(username, f"wrong-{i}", attacker).status_code, 401)
        self.assertEqual(self.bot.sent, [])                         # 4: nobody told yet
        self._try(username, "wrong-4", attacker)
        alerts = [m for m in self.bot.sent]
        self.assertEqual(sorted(m.chat for m in alerts), list(ADMINS))   # 5: every admin, once
        self.assertIn("SM-A546E", alerts[0].text)
        self.assertIn("Android 14", alerts[0].text)
        self.assertIn("198.51.100.4", alerts[0].text)
        self.assertIn(f"<code>{username}</code> ×5", alerts[0].text)
        self.assertEqual(_buttons(alerts[0].kb)[0].split(":")[:2], ["sg", "b"])

        self._try("somebody.else", "x", attacker)                   # an unknown name counts too
        self.assertEqual(len(self.bot.sent), 2)                      # no second message …
        self.assertEqual({(e.chat, e.id) for e in self.bot.edits},  # … the same two, edited
                         {(m.chat, m.id) for m in alerts})
        self.assertIn("somebody.else", self.bot.edits[-1].text)

        for i in range(9):
            self._try(username, f"more-{i}", attacker)
        db = self.pg.Session()
        row = db.query(SigninDevice).filter_by(key="d:" + "a" * 32).one()
        self.assertTrue(row.blocked)                                 # 15: blocked by itself
        self.assertEqual(row.blocked_by, "auto")
        db.close()
        self.assertIn("Avtomatik bloklandi", self.bot.edits[-1].text)
        self.assertEqual(_buttons(self.bot.edits[-1].kb)[0].split(":")[:2], ["sg", "u"])

        # Blocked: even the right password is refused — and the admins learn it was right.
        r = self._try(username, "Right-Pass-123", attacker)
        self.assertEqual((r.status_code, r.detail), (403, "device_blocked"))
        self.assertIn("parol TO'G'RI", self.bot.edits[-1].text)

        # The DEVICE is blocked, never the login: its owner signs in elsewhere.
        mine = {"id": "b" * 32}
        self.assertEqual(self._try(username, "Right-Pass-123", mine)["status"], "approved")

        # Only an admin unblocks; then it signs in again.
        dev_id = row.id
        self.assertEqual(sg.on_callback(HOLDER, f"sg:u:{dev_id}"), ("Faqat adminlar uchun.", True))
        self.assertEqual(sg.on_callback(ADMINS[0], f"sg:u:{dev_id}")[0], "✅ Blokdan chiqarildi")
        self.assertIn("Blokdan chiqarildi", self.bot.edits[-1].text)
        self.assertEqual(self._try(username, "Right-Pass-123", attacker)["status"], "approved")
        self.assertEqual(sg.on_callback(ADMINS[1], f"sg:b:{dev_id}")[0], "⛔ Bloklandi")
        self.assertEqual(self._try(username, "Right-Pass-123", attacker).status_code, 403)

    def test_a_device_with_no_id_is_its_address_and_browser_and_never_blocks_itself(self):
        from app.models import SigninDevice
        from app.services import signin_guard as sg
        username, _, _ = self._login("Script Target", 942)
        for i in range(5):
            self._try(username, f"x{i}", None, ua="python-requests/2.31")
        self.assertEqual(len(self.bot.sent), 2)
        self.assertIn("Qurilma ID yo'q", self.bot.sent[0].text)
        # Every Android Chrome at the plant's one address is ONE such key: 20
        # typos never block it, and one person signing in clears the run.
        for i in range(20):
            self._try(username, f"y{i}", None, ua=CHROME_ANDROID, ip="203.0.113.9")
        db = self.pg.Session()
        shared = db.query(SigninDevice).filter(SigninDevice.key.like("n:%"),
                                               SigninDevice.fails >= 20).one()
        self.assertFalse(shared.blocked)
        db.close()
        self.assertEqual(self._try(username, "Right-Pass-123", None, ua=CHROME_ANDROID,
                                   ip="203.0.113.9")["status"], "approved")
        db = self.pg.Session()
        self.assertEqual(db.get(SigninDevice, shared.id).fails, 0)
        db.close()
        # Another browser at that address is another device.
        dev = sg.describe(_request("/x", None, ua=CHROME_WIN))
        self.assertTrue(dev["key"].startswith("n:"))
        self.assertNotEqual(dev["key"], sg.describe(_request("/x", None, ua="python-requests/2.31"))["key"])

    def test_a_new_device_is_reported_and_not_me_ends_everything(self):
        from app import web_auth
        from app.models import SigninDevice, WebCredential
        from app.services import signin_guard as sg
        username, key, holder = self._login("Notice Leader", 943)
        phone = {"id": "c" * 32}
        self.assertEqual(self._try(username, "Right-Pass-123", phone)["status"], "approved")
        self.assertEqual(self.bot.to(holder), [])                   # the first device: silent
        self._try(username, "Right-Pass-123", phone)
        self.assertEqual(self.bot.to(holder), [])                   # a known one: silent

        laptop = {"id": "d" * 32}
        self.assertEqual(self._try(username, "Right-Pass-123", laptop, ua=CHROME_WIN)["status"],
                         "approved")
        (notice,) = self.bot.to(holder)
        self.assertIn("yangi qurilmadan", notice.text)
        self.assertIn("Windows 10", notice.text)
        (button,) = _buttons(notice.kb)
        self.assertTrue(button.startswith("nm:"))

        db = self.pg.Session()
        before = db.query(WebCredential).filter_by(profile_key=key).one()
        old_hash, old_ver = before.password_hash, before.token_version
        db.close()
        self.assertEqual(sg.on_callback(ADMINS[0], button)[1], True)     # not theirs
        self.assertEqual(sg.on_callback(holder, button)[0], "🚫")
        db = self.pg.Session()
        after = db.query(WebCredential).filter_by(profile_key=key).one()
        self.assertNotEqual(after.password_hash, old_hash)
        self.assertEqual(after.token_version, old_ver + 1)               # every sign-in ended
        dm = [m for m in self.bot.to(holder) if "Men emas» bosilgandan" in m.text]
        pw = re.search(r"Parol: <code>([A-Za-z0-9]{12})</code>", dm[0].text).group(1)
        self.assertTrue(web_auth.verify_password(pw, after.password_hash))
        self.assertTrue(db.query(SigninDevice).filter_by(key="d:" + "d" * 32).one().blocked)
        db.close()
        self.assertTrue(any("«Men emas» bosildi" in e.text and e.chat == holder
                            for e in self.bot.edits))
        admin_alerts = [m for m in self.bot.sent if m.chat in ADMINS]
        self.assertEqual(len(admin_alerts), 2)
        self.assertIn("bu kirish men emasman", admin_alerts[0].text)
        self.assertEqual(sg.on_callback(holder, button), (sg._t("done_already", "uz"), True))

    def test_forgot_asks_first_and_no_changes_nothing_but_tells_the_admins(self):
        from app import web_auth
        from app.models import SigninRequest, WebCredential
        from app.routers import web_login
        from app.services import signin_guard as sg
        username, key, holder = self._login("Forgetful Leader", 944)
        stranger = {"id": "e" * 32, "model": "Redmi Note 12"}

        def forgot(device):
            db = self.pg.Session()
            try:
                return web_login.web_forgot(web_login.ForgotBody(username=username),
                                            _request("/api/auth/web/forgot", device), db)
            finally:
                db.close()

        db = self.pg.Session()
        old = db.query(WebCredential).filter_by(profile_key=key).one().password_hash
        db.close()
        self.assertEqual(forgot(stranger), {"ok": True})
        (q,) = self.bot.to(holder)
        self.assertIn("Parolni tiklash so'raldi", q.text)
        self.assertIn("Redmi Note 12", q.text)
        yes, no = _buttons(q.kb)
        self.assertEqual((yes[:5], no[:5]), ("fr:y:", "fr:n:"))
        db = self.pg.Session()
        self.assertEqual(db.query(WebCredential).filter_by(profile_key=key).one().password_hash, old)
        db.close()                                                    # asked, nothing changed

        forgot(stranger)
        self.assertEqual(len(self.bot.to(holder)), 1)                # one question per 15 minutes

        self.assertTrue(sg.on_callback(ADMINS[0], no)[1])            # not theirs to answer
        self.assertEqual(sg.on_callback(holder, no)[0], "🚫")
        db = self.pg.Session()
        self.assertEqual(db.query(WebCredential).filter_by(profile_key=key).one().password_hash, old)
        db.close()                                                    # «No»: nothing changes …
        alerts = [m for m in self.bot.sent if m.chat in ADMINS]
        self.assertEqual(sorted(m.chat for m in alerts), list(ADMINS))  # … and every admin hears
        self.assertIn("parolni tiklashni men so'ramadim", alerts[0].text)
        self.assertIn("Redmi Note 12", alerts[0].text)
        self.assertIn("Forgetful Leader", alerts[0].text)             # who said no, by name
        self.assertTrue(any("Rad etildi" in e.text and e.chat == holder for e in self.bot.edits))

        # Fifteen minutes on, the owner asks from their own phone and says yes.
        db = self.pg.Session()
        for r in db.query(SigninRequest).filter_by(profile_key=key):
            r.created_at = r.created_at - timedelta(minutes=sg.ASK_MINUTES + 1)
        db.commit()
        db.close()
        forgot({"id": "f" * 32})
        q2 = self.bot.to(holder)[-1]
        yes2, _ = _buttons(q2.kb)
        self.assertEqual(sg.on_callback(holder, yes2)[0], "✅")
        db = self.pg.Session()
        cred = db.query(WebCredential).filter_by(profile_key=key).one()
        self.assertNotEqual(cred.password_hash, old)
        pw = re.search(r"Parol: <code>([A-Za-z0-9]{12})</code>", self.bot.to(holder)[-1].text).group(1)
        self.assertTrue(web_auth.verify_password(pw, cred.password_hash))
        db.close()
        # A question answered after its 15 minutes changes nothing.
        db = self.pg.Session()
        for r in db.query(SigninRequest).filter_by(profile_key=key):
            r.created_at = r.created_at - timedelta(minutes=sg.ASK_MINUTES + 1)
        db.commit()
        db.close()
        forgot({"id": "f" * 32})
        yes3, _ = _buttons(self.bot.to(holder)[-1].kb)
        db = self.pg.Session()
        last = db.query(SigninRequest).filter_by(profile_key=key).order_by(SigninRequest.id.desc()).first()
        last.created_at = last.created_at - timedelta(minutes=sg.ASK_MINUTES + 1)
        db.commit()
        before = db.query(WebCredential).filter_by(profile_key=key).one().password_hash
        db.close()
        self.assertTrue(sg.on_callback(holder, yes3)[1])
        self.assertIn("Muddati o'tdi", self.bot.edits[-1].text)
        db = self.pg.Session()
        self.assertEqual(db.query(WebCredential).filter_by(profile_key=key).one().password_hash, before)
        db.close()


class UserAgents(unittest.TestCase):
    def test_parse(self):
        from app.services.signin_guard import parse_ua
        self.assertEqual(parse_ua(CHROME_ANDROID, {"pv": "14.0.0"}), ("Chrome 131", "Android 14"))
        self.assertEqual(parse_ua(CHROME_WIN, {"pv": "15.0.0"}), ("Chrome 131", "Windows 11"))
        self.assertEqual(parse_ua(CHROME_WIN), ("Chrome 131", "Windows 10/11"))
        self.assertEqual(parse_ua("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) "
                                  "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 "
                                  "Mobile/15E148 Safari/604.1"), ("Safari 17", "iOS 17.5"))
        self.assertEqual(parse_ua(CHROME_ANDROID + " SafiaIMS-Android/1.4.2")[0],
                         "Safia ilovasi 1.4.2")


if __name__ == "__main__":
    unittest.main()
