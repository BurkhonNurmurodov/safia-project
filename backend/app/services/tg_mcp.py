"""The MCP server Claude talks to — Streamable HTTP, stateless, JSON answers
(`POST /api/mcp/telegram`; docs/telegram-claude.md, 2026-12-18).

Only what a tools-only server needs: `initialize`, `ping`, `tools/list`,
`tools/call`; notifications and client responses are acknowledged with 202.
No session id is issued and no SSE stream is offered (GET answers 405) — every
request stands alone, which is what lets any worker of the supervisor answer
it. The tools themselves are `services/tg_tools.py`.
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models import McpOAuthToken, TgcLog
from app.services import mcp_oauth, tg_userbot, tg_vault
from app.services.tg_tools import BY_NAME, TOOLS, Result, chat_label
from app.services.tg_userbot import TgcError

log = logging.getLogger(__name__)

PROTOCOLS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
LATEST = "2025-06-18"

INSTRUCTIONS = (
    "These tools act on the user's OWN Telegram account, as them, through the Safia IMS. "
    "Find chats with telegram_list_chats or telegram_find and pass the returned id. "
    "Before anything that sends, edits, deletes, adds or removes people, say exactly what will happen "
    "(recipient and text) unless the user already spelled it out. Times are Tashkent (UTC+5). "
    "Some chats are excluded by the owner and are invisible here; never try to work around that. "
    "If a tool says the connection is read-only, tell the user to switch on «Allow sending & managing» "
    "on the IMS page «Telegram → Claude». If a tool says the Telegram is LOCKED, only its owner can open it "
    "on that page: tell them and wait; never retry in a loop."
)


def _rpc_error(mid: Any, code: int, message: str) -> dict:
    return {"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}


def _ok(mid: Any, result: dict) -> dict:
    return {"jsonrpc": "2.0", "id": mid, "result": result}


def tools_list() -> list[dict]:
    return [{"name": t.name, "title": t.title, "description": t.description,
             "inputSchema": t.schema, "annotations": t.annotations()} for t in TOOLS]


def _page_link() -> str:
    return mcp_oauth.base_url() + "/telegram-claude"


def call_tool(db: Session, tok: McpOAuthToken, name: str, args: dict) -> dict:
    tool = BY_NAME[name]
    pk = tok.profile_key
    t0 = time.monotonic()
    err: Optional[TgcError] = None
    content: list = []
    try:
        acc = tg_userbot.connected(db, pk)
        tg_vault.key_for(db, pk)          # the owner's lock: closed, nothing below runs — not even whoami
        if tool.write and not acc.allow_write:
            raise TgcError("read_only",
                           "This Telegram connection is READ-ONLY. The account's owner can switch on «Allow "
                           f"sending & managing» on the IMS page: {_page_link()}")
        ctx = {"acc": acc, "excluded": tg_userbot.excluded_ids(db, pk), "db": db}
        if tool.pre:
            tool.pre(args)
        if tool.needs_client:
            out = tg_userbot.run(db, acc, lambda client: tool.fn(client, args, ctx))
        else:
            out = asyncio.run(tool.fn(None, args, ctx))
        if isinstance(out, Result):
            content = out.content
        else:
            content = [{"type": "text", "text": json.dumps(out, ensure_ascii=False, default=str)}]
    except TgcError as exc:
        err = exc
        if exc.code == "flood" and exc.seconds:
            content = [{"type": "text", "text": f"{exc.message} Try again after that."}]
        else:
            content = [{"type": "text", "text": exc.message}]
    except Exception:
        log.exception("tgc: tool %s failed for %s", name, pk)
        db.rollback()
        err = TgcError("internal", "The IMS could not complete this request.")
        content = [{"type": "text", "text": err.message}]
    for k in ("_bytes", "_name"):
        args.pop(k, None)
    ms = int((time.monotonic() - t0) * 1000)
    db.add(TgcLog(profile_key=pk, tool=name, chat=chat_label(args), ok=err is None,
                  error=(f"{err.code}: {err.message}"[:300] if err else None), ms=ms,
                  client_name=(tok.client_name or "Claude")[:120]))
    db.commit()
    return {"content": content, "isError": err is not None}


def handle_one(db: Session, tok: McpOAuthToken, msg: Any) -> Optional[dict]:
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
        return _rpc_error(None, -32600, "Invalid Request")
    method = msg.get("method")
    mid = msg.get("id")
    if method is None:                       # a response from the client
        return None
    if "id" not in msg:                      # a notification
        return None
    params = msg.get("params") or {}
    if not isinstance(params, dict):
        return _rpc_error(mid, -32602, "params must be an object")
    if method == "initialize":
        asked = params.get("protocolVersion")
        return _ok(mid, {
            "protocolVersion": asked if asked in PROTOCOLS else LATEST,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": "safia-telegram", "title": "Telegram (Safia IMS)",
                           "version": _version()},
            "instructions": INSTRUCTIONS,
        })
    if method == "ping":
        return _ok(mid, {})
    if method == "tools/list":
        return _ok(mid, {"tools": tools_list()})
    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        if name not in BY_NAME:
            return _rpc_error(mid, -32602, f"Unknown tool: {name}")
        if not isinstance(args, dict):
            return _rpc_error(mid, -32602, "arguments must be an object")
        return _ok(mid, call_tool(db, tok, name, args))
    if method in ("resources/list", "resources/templates/list", "prompts/list"):
        key = {"resources/list": "resources", "resources/templates/list": "resourceTemplates",
               "prompts/list": "prompts"}[method]
        return _ok(mid, {key: []})
    return _rpc_error(mid, -32601, f"Method not found: {method}")


def handle(db: Session, tok: McpOAuthToken, body: Any) -> Optional[Any]:
    """The answer to one POST — a response, a list of them, or None (202)."""
    if isinstance(body, list):
        if not body:
            return _rpc_error(None, -32600, "Empty batch")
        out = [r for r in (handle_one(db, tok, m) for m in body) if r is not None]
        return out or None
    return handle_one(db, tok, body)


def _version() -> str:
    from app.version import APP_VERSION
    return APP_VERSION or "1.0.0"
