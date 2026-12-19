"""«Telegram → Claude» (docs/telegram-claude.md): the MCP connector that lets
Claude act in a person's own Telegram account through the IMS.

The pure checks run everywhere; the OAuth → MCP flow needs a scratch Postgres
(`SAFIA_TEST_PG`). Nothing here reaches Telegram: a write tool on a READ-ONLY
connection is refused before any client is opened, which is what is tested."""
from __future__ import annotations

import base64
import hashlib
import os
import secrets
import unittest
from urllib.parse import parse_qs, urlsplit

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from tests import pg_scratch  # noqa: E402


def _pkce():
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


class ChatRefs(unittest.TestCase):
    def test_forms_a_chat_is_named_by(self):
        from app.services.tg_tools import parse_ref
        self.assertEqual(parse_ref("me"), ("me", None))
        self.assertEqual(parse_ref(" Saved Messages "), ("me", None))
        self.assertEqual(parse_ref(-1001234567890), ("id", -1001234567890))
        self.assertEqual(parse_ref("-1001234567890"), ("id", -1001234567890))
        self.assertEqual(parse_ref("@safia_news"), ("username", "safia_news"))
        self.assertEqual(parse_ref("https://t.me/safia_news/15"), ("username", "safia_news"))
        self.assertEqual(parse_ref("t.me/+AbCdEf123"), ("invite", "AbCdEf123"))
        self.assertEqual(parse_ref("https://t.me/joinchat/AbCdEf123"), ("invite", "AbCdEf123"))

    def test_what_is_not_a_chat_is_refused(self):
        from app.services.tg_tools import parse_ref
        from app.services.tg_userbot import TgcError
        for bad in (None, True, "", "   ", "@ab", "hello world", "https://example.com/x"):
            with self.assertRaises(TgcError, msg=repr(bad)):
                parse_ref(bad)

    def test_a_log_row_names_the_chat_never_the_text(self):
        from app.services.tg_tools import chat_label
        self.assertEqual(chat_label({"chat": "@team", "text": "secret words"}), "@team")
        self.assertEqual(chat_label({"to_chat": 42, "text": "x"}), "42")
        self.assertIsNone(chat_label({"text": "only a text"}))


class Drafts(unittest.TestCase):
    """A chat's unsent draft reaches Claude whole, and «drafts_only» finds it in either folder."""

    @staticmethod
    def _dialog(chat_id, title, draft_text=None, reply_to=None, archived=False):
        from datetime import datetime, timezone
        from types import SimpleNamespace

        from telethon.tl import types
        from telethon.tl.custom.draft import Draft
        ent = types.Chat(id=chat_id, title=title, photo=types.ChatPhotoEmpty(), participants_count=3,
                         date=None, version=1)
        raw = None
        if draft_text is not None:
            raw = types.DraftMessage(
                message=draft_text, date=datetime(2026, 12, 19, 6, 30, tzinfo=timezone.utc),
                reply_to=types.InputReplyToMessage(reply_to_msg_id=reply_to) if reply_to else None)
        return SimpleNamespace(entity=ent, name=title, id=-chat_id, unread_count=0, pinned=False,
                               archived=archived, message=None, draft=Draft(None, ent, raw))

    def test_a_draft_is_listed_whole_and_an_empty_one_not_at_all(self):
        from app.services.tg_tools import _dialog_out
        long = "Salom, ertaga " + "x" * 600
        row = _dialog_out(self._dialog(11, "Team", long, reply_to=42))
        self.assertEqual(row["draft"]["text"], long)
        self.assertEqual(row["draft"]["date"], "2026-12-19 11:30")
        self.assertEqual(row["draft"]["reply_to"], 42)
        self.assertNotIn("draft", _dialog_out(self._dialog(12, "Quiet")))
        self.assertNotIn("draft", _dialog_out(self._dialog(13, "Blank", "")))

    def test_drafts_only_reads_both_folders_and_keeps_only_drafts(self):
        import asyncio

        from app.services.tg_tools import t_list_chats
        dialogs = [self._dialog(21, "No draft"), self._dialog(22, "Half-written", "Men bugun"),
                   self._dialog(23, "Archived", "Ertaga", archived=True), self._dialog(24, "Hidden", "x")]

        class Client:
            folders = []

            async def _iter(self):
                for d in dialogs:
                    yield d

            def iter_dialogs(self, limit=None, archived=None):
                self.folders.append(archived)
                return self._iter()

        client = Client()
        res = asyncio.run(t_list_chats(client, {"drafts_only": True}, {"excluded": {-24}}))
        self.assertEqual([c["title"] for c in res["chats"]], ["Half-written", "Archived"])
        self.assertEqual(client.folders, [None])
        asyncio.run(t_list_chats(client, {"drafts_only": True, "archived": False}, {"excluded": set()}))
        self.assertEqual(client.folders[-1], False)
        asyncio.run(t_list_chats(client, {}, {"excluded": set()}))
        self.assertEqual(client.folders[-1], False)


class Phones(unittest.TestCase):
    def test_masked_and_normalised(self):
        from app.services.tg_userbot import TgcError, mask_phone, norm_phone
        self.assertEqual(norm_phone("+998 (90) 123-45-67"), "+998901234567")
        self.assertEqual(mask_phone("+998901234567"), "+998 ••• ••• 45 67")
        self.assertIsNone(mask_phone("12"))
        with self.assertRaises(TgcError):
            norm_phone("12345")


class OAuthRules(unittest.TestCase):
    def test_codes_go_back_only_to_claude_or_a_loopback(self):
        from app.services.mcp_oauth import redirect_ok
        for good in ("https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback",
                     "http://localhost:6274/oauth/callback", "http://127.0.0.1:33418/cb"):
            self.assertTrue(redirect_ok(good), good)
        for bad in ("http://claude.ai/api/mcp/auth_callback", "https://claude.ai.evil.com/cb",
                    "https://evilclaude.ai/cb", "https://example.com/cb", "https://claude.ai/cb#frag",
                    "https://user@claude.ai/cb", "http://10.0.0.5/cb", "javascript:alert(1)"):
            self.assertFalse(redirect_ok(bad), bad)

    def test_pkce_is_s256_only(self):
        from app.services.mcp_oauth import _pkce_ok
        v, c = _pkce()
        self.assertTrue(_pkce_ok(v, c))
        self.assertFalse(_pkce_ok(v, v))            # «plain» is refused
        self.assertFalse(_pkce_ok("short", c))
        self.assertFalse(_pkce_ok("", c))


class McpProtocol(unittest.TestCase):
    """The answers that never touch the database or Telegram."""

    def test_handshake_and_discovery(self):
        from app.services import tg_mcp
        init = tg_mcp.handle_one(None, None, {"jsonrpc": "2.0", "id": 1, "method": "initialize",
                                              "params": {"protocolVersion": "2025-03-26"}})
        self.assertEqual(init["result"]["protocolVersion"], "2025-03-26")
        self.assertIn("tools", init["result"]["capabilities"])
        odd = tg_mcp.handle_one(None, None, {"jsonrpc": "2.0", "id": 2, "method": "initialize",
                                             "params": {"protocolVersion": "1999-01-01"}})
        self.assertEqual(odd["result"]["protocolVersion"], tg_mcp.LATEST)
        self.assertIsNone(tg_mcp.handle_one(None, None, {"jsonrpc": "2.0", "method": "notifications/initialized"}))
        self.assertEqual(tg_mcp.handle_one(None, None, {"jsonrpc": "2.0", "id": 3, "method": "nope"})["error"]["code"],
                         -32601)
        self.assertEqual(tg_mcp.handle_one(None, None, {"id": 4})["error"]["code"], -32600)
        self.assertEqual(tg_mcp.handle_one(None, None, {"jsonrpc": "2.0", "id": 5, "method": "tools/call",
                                                        "params": {"name": "nope"}})["error"]["code"], -32602)

    def test_every_write_tool_is_marked_so_and_reads_are_read_only(self):
        from app.services import tg_mcp
        from app.services.tg_tools import BY_NAME
        tools = {t["name"]: t for t in tg_mcp.tools_list()}
        self.assertEqual(len(tools), 19)
        for name, tool in BY_NAME.items():
            ann = tools[name]["annotations"]
            self.assertEqual(ann["readOnlyHint"], not tool.write, name)
            if tool.write:
                self.assertIn("destructiveHint", ann, name)
            self.assertEqual(tools[name]["inputSchema"]["type"], "object", name)
        for name in ("telegram_send_message", "telegram_delete_messages", "telegram_remove_member",
                     "telegram_leave_chat", "telegram_edit_message"):
            self.assertTrue(tools[name]["annotations"]["destructiveHint"], name)
        for name in ("telegram_read_messages", "telegram_list_chats", "telegram_search_messages"):
            self.assertTrue(tools[name]["annotations"]["readOnlyHint"], name)


class Discovery(unittest.TestCase):
    """The well-known documents and the 401 that starts Claude's sign-in."""

    @classmethod
    def setUpClass(cls):
        from app.routers import tg_claude
        app = FastAPI()
        app.include_router(tg_claude.router)
        cls.c = TestClient(app)

    def test_metadata(self):
        from app.services import mcp_oauth
        prm = self.c.get("/.well-known/oauth-protected-resource/api/mcp/telegram").json()
        self.assertEqual(prm["resource"], mcp_oauth.resource_url())
        self.assertEqual(prm["authorization_servers"], [mcp_oauth.base_url()])
        asm = self.c.get("/.well-known/oauth-authorization-server").json()
        self.assertEqual(asm["issuer"], mcp_oauth.base_url())
        self.assertEqual(asm["code_challenge_methods_supported"], ["S256"])
        self.assertTrue(asm["registration_endpoint"].endswith("/api/mcp/oauth/register"))

    def test_no_token_is_a_401_naming_the_metadata(self):
        r = self.c.post("/api/mcp/telegram", json={"jsonrpc": "2.0", "id": 1, "method": "ping"})
        self.assertEqual(r.status_code, 401)
        self.assertIn("resource_metadata=", r.headers["www-authenticate"])
        self.assertEqual(self.c.get("/api/mcp/telegram").status_code, 405)


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class Flow(unittest.TestCase):
    """Register → approve → token → MCP → refresh → revoke, on the services."""

    REDIRECT = "https://claude.ai/api/mcp/auth_callback"

    @classmethod
    def setUpClass(cls):
        from app.models import Admin, RoleProfile
        cls.pg = pg_scratch.ScratchDB()
        cls.db = cls.pg.Session()
        p = RoleProfile(role="admin", name="Admin One")
        cls.db.add(p)
        cls.db.flush()
        cls.db.add(Admin(telegram_id=100, profile_id=p.id))
        cls.db.commit()
        cls.pk = f"admin:{p.id}"
        cls.payload = {"sub": "100", "role": "admin", "full_name": "Admin One"}

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.pg.drop()

    def _client(self):
        from app.services import mcp_oauth
        reg = mcp_oauth.register(self.db, {"client_name": "Claude", "redirect_uris": [self.REDIRECT]})
        self.db.commit()
        return reg

    def _code(self, reg, challenge):
        from app.services import mcp_oauth
        q = {"response_type": "code", "client_id": reg["client_id"], "redirect_uri": self.REDIRECT,
             "code_challenge": challenge, "code_challenge_method": "S256", "state": "st",
             "resource": mcp_oauth.resource_url()}
        url = mcp_oauth.issue_code(self.db, q, self.payload, self.pk)
        self.db.commit()
        qs = parse_qs(urlsplit(url).query)
        self.assertEqual(qs["state"], ["st"])
        return qs["code"][0]

    def _exchange(self, reg, code, verifier):
        from app.services import mcp_oauth
        form = {"grant_type": "authorization_code", "code": code, "client_id": reg["client_id"],
                "client_secret": reg["client_secret"], "code_verifier": verifier, "redirect_uri": self.REDIRECT}
        try:
            return mcp_oauth.token(self.db, form, None)
        finally:
            self.db.commit()

    def test_a_dcr_client_outside_claude_is_refused(self):
        from app.services import mcp_oauth
        with self.assertRaises(mcp_oauth.OAuthError):
            mcp_oauth.register(self.db, {"redirect_uris": ["https://example.com/cb"]})

    def test_a_failed_pkce_spends_the_code(self):
        from app.services import mcp_oauth
        reg = self._client()
        verifier, challenge = _pkce()
        code = self._code(reg, challenge)
        with self.assertRaises(mcp_oauth.OAuthError):
            self._exchange(reg, code, "x" * 50)
        with self.assertRaises(mcp_oauth.OAuthError):
            self._exchange(reg, code, verifier)

    def test_flow(self):
        from app.models import Admin, TgcAccount, TgcLog
        from app.services import mcp_oauth, tg_mcp
        reg = self._client()
        verifier, challenge = _pkce()
        out = self._exchange(reg, self._code(reg, challenge), verifier)
        tok = mcp_oauth.bearer(self.db, out["access_token"])
        self.assertIsNotNone(tok)
        self.assertEqual(tok.profile_key, self.pk)

        # not connected → a tool answers with an error, never a crash
        res = tg_mcp.handle_one(self.db, tok, {"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                                               "params": {"name": "telegram_whoami", "arguments": {}}})
        self.assertTrue(res["result"]["isError"])

        # connected but READ-ONLY → a write tool is refused before Telegram is reached
        self.db.add(TgcAccount(profile_key=self.pk, status="connected", allow_write=False))
        self.db.commit()
        res = tg_mcp.handle_one(self.db, tok, {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {
            "name": "telegram_send_message", "arguments": {"chat": "@team", "text": "hello there"}}})
        self.assertTrue(res["result"]["isError"])
        self.assertIn("READ-ONLY", res["result"]["content"][0]["text"])
        row = self.db.query(TgcLog).filter(TgcLog.tool == "telegram_send_message").one()
        self.assertFalse(row.ok)
        self.assertEqual(row.chat, "@team")
        self.assertTrue(row.error.startswith("read_only"))
        self.assertNotIn("hello", (row.error or "") + (row.chat or ""))

        # refresh rotates both tokens; the old ones stop
        new = mcp_oauth.token(self.db, {"grant_type": "refresh_token", "refresh_token": out["refresh_token"],
                                        "client_id": reg["client_id"], "client_secret": reg["client_secret"]}, None)
        self.db.commit()
        self.assertIsNone(mcp_oauth.bearer(self.db, out["access_token"]))
        with self.assertRaises(mcp_oauth.OAuthError):
            mcp_oauth.token(self.db, {"grant_type": "refresh_token", "refresh_token": out["refresh_token"],
                                      "client_id": reg["client_id"], "client_secret": reg["client_secret"]}, None)
        self.db.rollback()
        self.assertIsNotNone(mcp_oauth.bearer(self.db, new["access_token"]))

        # the approving identity gone → the token stops with it
        admin = self.db.query(Admin).filter(Admin.telegram_id == 100).one()
        pid = admin.profile_id
        self.db.delete(admin)
        self.db.commit()
        self.assertIsNone(mcp_oauth.bearer(self.db, new["access_token"]))
        self.db.add(Admin(telegram_id=100, profile_id=pid))
        self.db.commit()

        # the owner revokes it on the page
        conns = mcp_oauth.connections(self.db, self.pk)
        self.assertTrue(conns)
        for c in conns:
            mcp_oauth.revoke_connection(self.db, self.pk, c["id"])
        self.db.commit()
        self.assertIsNone(mcp_oauth.bearer(self.db, new["access_token"]))


if __name__ == "__main__":
    unittest.main()
