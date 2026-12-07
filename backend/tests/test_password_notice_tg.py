"""The 7 Dec password notice in Telegram (`services/password_notice_tg`): the
test to the operator once, nobody else until he presses, then each person in
their own language. Scratch Postgres; the bot is a stand-in that only records.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_password_notice_tg
"""
from __future__ import annotations

import html
import re
import unittest
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


class _Msg:
    def __init__(self, mid):
        self.message_id = mid


class _Bot:
    def __init__(self):
        self.msgs, self.edits = [], []

    def send_message(self, chat, text, **kw):
        self.msgs.append((chat, text, kw))
        return _Msg(len(self.msgs))

    def edit_message_text(self, text, chat, mid, **kw):
        self.edits.append((chat, mid, text))


class Render(unittest.TestCase):
    def test_every_language_is_whole_formatted_telegram_html(self):
        from app.services import password_notice_tg as pn
        from app.routers.broadcast import sanitize_telegram_html
        keys = set(pn.COPY["uz"])
        for lang in pn.LANGS:
            self.assertEqual(set(pn.COPY[lang]), keys, lang)
            text = pn.render(lang)
            self.assertNotIn("[[", text, lang)
            self.assertIn(f"<b>{pn.COPY[lang]['title']}</b>", text)
            self.assertEqual(text.count("<b>"), text.count("</b>"))
            self.assertIn("«✅ ", text)                       # the bot's own marks
            self.assertIn("«🚫 ", text)
            clean, _ = sanitize_telegram_html(text)
            self.assertEqual(html.unescape(clean), html.unescape(text), lang)  # only what Telegram accepts
        self.assertIn("«Mening profilim» → «Yangi parol yaratish»", pn.render("uz"))
        self.assertIn("«✅ Да, это я»", pn.render("ru"))

    def test_the_copy_is_the_site_notice_word_for_word(self):
        """translations.js `pwnotice.*` and this module say the same thing."""
        import json
        import pathlib
        from app.services import password_notice_tg as pn
        src = (pathlib.Path(__file__).resolve().parents[2]
               / "frontend" / "src" / "i18n" / "translations.js").read_text()
        blocks = {"uz": src.index("  uz: {"), "uz_cyrl": src.index("  uz_cyrl: {"),
                  "ru": src.index("  ru: {"), "en": src.index("  en: {")}
        for lang, start in blocks.items():
            for key, val in pn.COPY[lang].items():
                m = re.compile(r'"pwnotice\.' + key + r'": (".*?"),\n').search(src, start)
                self.assertIsNotNone(m, (lang, key))
                self.assertEqual(json.loads(m.group(1)), val, (lang, key))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Flow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_test_first_then_everyone_in_their_own_language(self):
        from app import database, web_auth
        from app.models import (Admin, AppSetting, Manager, RoleProfile, TelegramUser,
                                TelegramUserRole)
        from app.services import password_notice_tg as pn
        from app.startup import REPORT_CHAT_BURKHON as OP

        db = self.pg.Session()
        db.query(AppSetting).filter_by(key=pn.FLAG).delete()
        db.query(TelegramUserRole).delete()
        db.query(TelegramUser).delete()
        db.query(Admin).delete()
        db.add(Manager(id=902, name="Unit 902", archived=False))
        lead = RoleProfile(role="leader", name="Web Leader", manager_id=902)
        db.add(lead)
        db.flush()
        web_auth.ensure_login(db, f"leader:{lead.id}")
        db.add_all([
            TelegramUser(telegram_id=1001, full_name="Web Leader", role="leader", status="approved",
                         language="ru"),
            TelegramUserRole(telegram_id=1001, role="leader", role_id=902, status="approved",
                             full_name="Web Leader", profile_key=f"leader:{lead.id}"),
            TelegramUser(telegram_id=1002, full_name="Cyr", role="supervisor", status="approved",
                         language="uz_cyrl"),
            TelegramUserRole(telegram_id=1002, role="supervisor", role_id=902, status="approved",
                             full_name="Cyr"),
            TelegramUser(telegram_id=1003, full_name="Waiting", role="leader", status="pending"),
            TelegramUserRole(telegram_id=1003, role="leader", role_id=902, status="pending",
                             full_name="Waiting"),
            Admin(telegram_id=1004, language="en"),
        ])
        db.commit()
        db.close()

        bot = _Bot()
        with mock.patch.object(database, "SessionLocal", self.pg.Session), \
                mock.patch.object(pn, "_bot_override", bot), mock.patch.object(pn, "_sync", True), \
                mock.patch.object(pn.time, "sleep"):
            pn.send_test()
            pn.send_test()                                        # once, whoever boots again
            self.assertEqual([c for c, _, _ in bot.msgs], [OP] * 5)
            self.assertEqual([t for _, t, _ in bot.msgs[:4]], [pn.render(x) for x in pn.LANGS])
            control = bot.msgs[4][1]
            self.assertIn("<b>Hammaga</b> — 3 ta", control)       # 1001, 1002, admin 1004
            self.assertIn("— 1 ta", control)                      # one login holder
            self.assertIsNotNone(bot.msgs[4][2].get("reply_markup"))

            self.assertTrue(pn.on_callback(1001, "pn:all")[1])    # not his button
            self.assertEqual(len(bot.msgs), 5)                    # nobody else heard anything

            text, alert = pn.on_callback(OP, "pn:web")
            self.assertFalse(alert)
            sent = bot.msgs[5:]
            self.assertEqual([(c, t) for c, t, _ in sent], [(1001, pn.render("ru"))])
            self.assertIn("1 / 1", bot.edits[-1][2])
            self.assertIn("Yuborildi", bot.edits[-1][2])

            self.assertIn("Allaqachon", pn.on_callback(OP, "pn:all")[0])
            self.assertEqual(len(bot.msgs), 6)

        s = self.pg.Session()
        import json
        state = json.loads(s.query(AppSetting).filter_by(key=pn.FLAG).one().value)
        s.close()
        self.assertEqual((state["state"], state["audience"], state["sent"]), ("done", "web", 1))

    def test_everyone_gets_their_own_language(self):
        from app import database
        from app.models import Admin, AppSetting, TelegramUser, TelegramUserRole
        from app.services import password_notice_tg as pn
        from app.startup import REPORT_CHAT_BURKHON as OP

        db = self.pg.Session()
        db.query(AppSetting).filter_by(key=pn.FLAG).delete()
        db.query(TelegramUserRole).delete()
        db.query(TelegramUser).delete()
        db.query(Admin).delete()
        db.add_all([
            TelegramUser(telegram_id=2001, full_name="A", role="leader", status="approved", language="ru"),
            TelegramUserRole(telegram_id=2001, role="leader", role_id=1, status="approved", full_name="A"),
            TelegramUser(telegram_id=2002, full_name="B", role="leader", status="approved", language="xx"),
            TelegramUserRole(telegram_id=2002, role="leader", role_id=1, status="approved", full_name="B"),
            Admin(telegram_id=2003, language="en"),
        ])
        db.commit()
        db.close()

        bot = _Bot()
        with mock.patch.object(database, "SessionLocal", self.pg.Session), \
                mock.patch.object(pn, "_bot_override", bot), mock.patch.object(pn, "_sync", True), \
                mock.patch.object(pn.time, "sleep"):
            pn.send_test()
            pn.on_callback(OP, "pn:all")
            got = {c: t for c, t, _ in bot.msgs[5:]}
        self.assertEqual(got, {2001: pn.render("ru"), 2002: pn.render("uz"), 2003: pn.render("en")})

    def test_cancel_sends_nothing(self):
        from app import database
        from app.models import AppSetting
        from app.services import password_notice_tg as pn
        from app.startup import REPORT_CHAT_BURKHON as OP

        db = self.pg.Session()
        db.query(AppSetting).filter_by(key=pn.FLAG).delete()
        db.commit()
        db.close()
        bot = _Bot()
        with mock.patch.object(database, "SessionLocal", self.pg.Session), \
                mock.patch.object(pn, "_bot_override", bot), mock.patch.object(pn, "_sync", True), \
                mock.patch.object(pn.time, "sleep"):
            pn.send_test()
            pn.on_callback(OP, "pn:no")
            self.assertIn("Bekor", pn.on_callback(OP, "pn:all")[0])
        self.assertEqual(len(bot.msgs), 5)
        self.assertIn("Bekor qilindi", bot.edits[-1][2])
