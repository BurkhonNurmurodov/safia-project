"""The bot's /broadcast takes a RICH message (tables, headings) like any other:
captured from the raw update, copied to each recipient, and rebuilt from its
blocks only when Telegram refuses the copy (docs/notifications-and-telegram.md).
The Postgres half runs with `SAFIA_TEST_PG` set (tests/pg_scratch.py).
"""
from __future__ import annotations

import copy
import json
import unittest
from contextlib import ExitStack
from types import SimpleNamespace
from unittest import mock

import requests

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.routers import broadcast as bc
from app.services import rich_copy

RICH = {"blocks": [
    {"type": "heading", "size": 1, "text": "Yangi tartib"},
    {"type": "paragraph", "text": ["Ertadan ", {"type": "bold", "text": "hamma"}, " smenada ",
                                   {"type": "custom_emoji", "custom_emoji_id": "5", "alternative_text": "🔥"}]},
    {"type": "table", "is_bordered": True, "caption": "Vaqtlar", "cells": [
        [{"text": "Smena", "is_header": True, "align": "left", "valign": "top"},
         {"text": "Soat", "is_header": True, "align": "left", "valign": "top"}],
        [{"text": "1", "align": "left", "valign": "top"},
         {"text": {"type": "italic", "text": "08:00"}, "align": "left", "valign": "top"}]]},
    {"type": "list", "items": [
        {"label": "1.", "value": 1, "type": "1", "blocks": [{"type": "paragraph", "text": "Kelish"}]}]},
    {"type": "details", "summary": "Batafsil", "blocks": [
        {"type": "photo", "has_spoiler": True, "caption": {"text": "Sxema"},
         "photo": [{"file_id": "small", "width": 90, "height": 90},
                   {"file_id": "big", "width": 900, "height": 900}]}]},
    {"type": "video", "video": {"file_id": "vid", "duration": 3, "width": 1, "height": 1}},
    {"type": "expandable_blockquote", "text": "Iqtibos",
     "blocks": [{"type": "paragraph", "text": "Iqtibos"}]},
]}


class Rebuilding(unittest.TestCase):
    def test_only_what_telegram_reads_differently_changes(self):
        before = copy.deepcopy(RICH)
        blocks = rich_copy.to_input(RICH)["blocks"]
        self.assertEqual(RICH, before)                      # the stored one is left alone
        self.assertEqual(blocks[:3], RICH["blocks"][:3])    # heading, text, table: as they are
        self.assertEqual(blocks[3]["items"], [
            {"value": 1, "type": "1", "blocks": [{"type": "paragraph", "text": "Kelish"}]}])
        self.assertEqual(blocks[4]["blocks"], [
            {"type": "photo", "caption": {"text": "Sxema"},
             "photo": {"type": "photo", "media": "big", "has_spoiler": True}}])
        self.assertEqual(blocks[5], {"type": "video", "video": {"type": "video", "media": "vid"}})
        self.assertNotIn("text", blocks[6])
        self.assertNotIn("is_rtl", rich_copy.to_input(RICH))
        self.assertTrue(rich_copy.to_input({"blocks": [], "is_rtl": True})["is_rtl"])

    def test_the_words_of_it(self):
        self.assertEqual(rich_copy.plain(RICH).split("\n"), [
            "Yangi tartib", "Ertadan hamma smenada 🔥", "Smena | Soat", "1 | 08:00", "Vaqtlar",
            "1. Kelish", "Batafsil", "Sxema", "Iqtibos"])
        self.assertEqual(rich_copy.plain({}), "")


class Sending(unittest.TestCase):
    def _send(self, answer, rich=RICH):
        """What reached Telegram: `answer` is copyMessage's."""
        calls = []

        def api(method, data, files=None):
            calls.append((method, data))
            if method == "copyMessage" and isinstance(answer, Exception):
                raise answer
            return {"message_id": 9}

        with mock.patch.object(bc, "_tg_api", api):
            try:
                bc._send_captured(5, 1, [77], rich)
            except Exception as e:  # noqa: BLE001
                return [m for m, _ in calls], calls, e
        return [m for m, _ in calls], calls, None

    def test_a_rich_message_is_copied_like_any_other(self):
        methods, _, err = self._send({"message_id": 9})
        self.assertEqual((methods, err), (["copyMessage"], None))

    def test_a_refused_copy_is_rebuilt(self):
        methods, calls, err = self._send(RuntimeError("Bad Request: message can't be copied"))
        self.assertEqual((methods, err), (["copyMessage", "sendRichMessage"], None))
        self.assertEqual(calls[1][1]["chat_id"], 5)
        self.assertEqual(json.loads(calls[1][1]["rich_message"]), rich_copy.to_input(RICH))

    def test_a_refusal_of_the_recipient_is_not_rebuilt(self):
        for e in (RuntimeError("Forbidden: bot was blocked by the user"),
                  RuntimeError("Bad Request: chat not found"),
                  RuntimeError("Too Many Requests: retry after 5"),
                  # its author took the message back: never sent from our copy of it
                  RuntimeError("Bad Request: message to copy not found"),
                  # no answer: the copy may have landed, a second send would be a double
                  requests.exceptions.ReadTimeout("timed out")):
            methods, _, err = self._send(e)
            self.assertEqual((methods, err), (["copyMessage"], e))

    def test_any_other_kind_has_nothing_to_rebuild(self):
        e = RuntimeError("Bad Request: message can't be copied")
        methods, _, err = self._send(e, rich=None)
        self.assertEqual((methods, err), (["copyMessage"], e))


ADMIN, WORKER = 501, 502


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class ThroughTheBot(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app import telegram_bot as tb
        from app.models import Admin, BroadcastDraft, TelegramUserRole, RoleProfile
        from app.routers import webhook as wh
        self.wh, self.Draft = wh, BroadcastDraft
        self.bot = mock.Mock(wraps=None)
        self.bot.send_message.return_value = SimpleNamespace(message_id=900)
        self.uid = getattr(type(self), "_uid", 1000)
        with self.pg.Session() as db:
            db.query(BroadcastDraft).delete()
            if not db.query(Admin).first():
                db.add(Admin(telegram_id=ADMIN))
                p = RoleProfile(role="guest", name="Test Guest")
                db.add(p)
                db.flush()
                db.add(TelegramUserRole(telegram_id=WORKER, role="guest", role_id=p.id,
                                        status="approved", full_name="Test Guest"))
            db.commit()
        stack = ExitStack()
        self.addCleanup(stack.close)
        real = tb.bot
        for target, name, new in ((tb, "SessionLocal", self.pg.Session),
                                  (wh, "SessionLocal", self.pg.Session)):
            stack.enter_context(mock.patch.object(target, name, new))
        for name in ("send_message", "edit_message_text", "answer_callback_query"):
            stack.enter_context(mock.patch.object(real, name, getattr(self.bot, name)))
        stack.enter_context(mock.patch.object(tb.action_log, "record_bot"))

    def _update(self, body: dict, key="message"):
        type(self)._uid = self.uid = self.uid + 1
        who = {"id": ADMIN, "is_bot": False, "first_name": "A"}
        chat = {"id": ADMIN, "type": "private"}
        if key == "callback_query":
            data = {"id": "1", "chat_instance": "x", "from": who, "data": body["data"],
                    "message": {"message_id": 900, "date": 0, "chat": chat}}
        else:
            data = {"date": 0, "from": who, "chat": chat, **body}
        self.wh._handle({"update_id": self.uid, key: data})

    def _draft(self):
        with self.pg.Session() as db:
            d = db.query(self.Draft).filter_by(admin_telegram_id=ADMIN).first()
            return d and SimpleNamespace(ids=d.message_ids, rich=d.rich_message, status=d.status,
                                         text=d.preview_text, token=d.token)

    def test_from_the_command_to_the_recipient(self):
        self._update({"message_id": 10, "text": "/broadcast"})
        self._update({"message_id": 11, "rich_message": RICH})
        d = self._draft()
        self.assertEqual((d.ids, d.rich, d.status), ([11], RICH, "awaiting_continue"))
        self.assertTrue(d.text.startswith("Yangi tartib\nErtadan hamma"))
        # The same review step every kind gets — its buttons, no refusal.
        kb = self.bot.send_message.call_args.kwargs["reply_markup"].to_dict()["inline_keyboard"]
        self.assertEqual([r[0]["callback_data"] for r in kb], ["bc:cont", "bc:cancel"])

        self._update({"data": "bc:cont"}, "callback_query")
        self.assertEqual(self._draft().status, "awaiting_recipients")
        # An edit while the picker is open: what it is rebuilt from follows it.
        fixed = {"blocks": [{"type": "heading", "size": 1, "text": "Tuzatildi"}]}
        self._update({"message_id": 11, "edit_date": 1, "rich_message": fixed}, "edited_message")
        d = self._draft()
        self.assertEqual((d.rich, d.text, d.status), (fixed, "Tuzatildi", "awaiting_recipients"))

        sent = []

        def api(method, data, files=None):
            sent.append((method, data["chat_id"]))
            if method == "copyMessage":
                raise RuntimeError("Bad Request: message can't be copied")
            return {"message_id": 1}

        with self.pg.Session() as db, mock.patch.object(bc, "_tg_api", api), \
                mock.patch.object(bc.action_log, "enrich"):
            out = bc.send_draft(token=d.token, targets=json.dumps([WORKER]), pin=False,
                                payload={"sub": str(ADMIN)}, db=db)
        self.assertEqual((out["sent"], out["failed"]), (1, 0))
        self.assertEqual(sent, [("copyMessage", WORKER), ("sendRichMessage", WORKER)])

    def test_the_latest_message_wins_whatever_its_kind(self):
        self._update({"message_id": 20, "text": "/broadcast"})
        self._update({"message_id": 21, "rich_message": RICH})
        self._update({"message_id": 22, "text": "Oddiy matn"})
        d = self._draft()
        self.assertEqual((d.ids, d.rich, d.text), ([22], None, "Oddiy matn"))
        # An edit of the message it replaced says nothing about this one.
        self._update({"message_id": 21, "edit_date": 1, "rich_message": RICH}, "edited_message")
        self.assertEqual(self._draft().rich, None)

    def test_outside_a_broadcast_it_is_left_alone(self):
        self._update({"message_id": 30, "rich_message": RICH})
        self.assertIsNone(self._draft())
        self.bot.send_message.assert_not_called()


if __name__ == "__main__":
    unittest.main()
