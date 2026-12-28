"""The tools Claude calls on a person's Telegram (`services/tg_mcp.py` serves
them over MCP; docs/telegram-claude.md, 2026-12-18).

Every tool is ONE `Tool`: its name, its JSON schema, whether it writes, and an
async body run on the account's client inside `tg_userbot.run`. Two rules
hold for all of them, here and nowhere else:

* **Excluded chats are invisible.** `resolve` refuses a chat (or a person)
  the account's owner excluded, and every list drops them — a chat Claude
  must not see is never named back to it either.
* **A write needs the owner's switch.** A tool with `write=True` is refused
  before Telegram is even opened while «Allow sending & managing» is off
  (`TgcAccount.allow_write`) — and the MCP annotations mark it destructive,
  so the Claude app asks the person before each call as well.

Chats are named by the id these tools return (Telethon's «marked» id: a user
> 0, a basic group < 0, a channel or supergroup −100…), by @username or t.me
link, or «me» for Saved Messages. Message texts are never logged.
"""
from __future__ import annotations

import asyncio
import base64
import io
import ipaddress
import json
import re
import socket
from dataclasses import dataclass, field
from datetime import date, datetime, time as dtime, timezone
from typing import Any, Awaitable, Callable, Optional
from urllib.parse import urlsplit

from app.services.tg_userbot import TgcError
from app.services.verifix import TZ

MAX_TEXT = 4000               # a message's text in a tool answer
MAX_INLINE_IMAGE = 5 * 1024 * 1024
MAX_DOWNLOAD = 10 * 1024 * 1024
MAX_TEXT_FILE = 300 * 1024
MAX_UPLOAD = 20 * 1024 * 1024
TEXT_MIMES = ("text/", "application/json", "application/xml", "application/csv",
              "application/x-yaml", "application/yaml", "application/javascript")


@dataclass
class Result:
    """A tool's answer: MCP content blocks (text / image / resource)."""
    content: list = field(default_factory=list)


@dataclass
class Tool:
    name: str
    title: str
    description: str
    schema: dict
    fn: Callable[..., Awaitable[Any]]
    write: bool = False
    destructive: bool = False
    idempotent: bool = False
    needs_client: bool = True
    pre: Optional[Callable[[dict], None]] = None   # sync work done BEFORE Telegram is opened

    def annotations(self) -> dict:
        return {"title": self.title, "readOnlyHint": not self.write,
                "destructiveHint": self.destructive, "idempotentHint": self.idempotent or not self.write,
                "openWorldHint": True}


# ── arguments ────────────────────────────────────────────────────────────────

def _bad(msg: str) -> TgcError:
    return TgcError("bad_args", msg)


def a_int(args: dict, key: str, default=None, lo: int = None, hi: int = None, required=False):
    v = args.get(key, default)
    if v is None or v == "":
        if required:
            raise _bad(f"«{key}» is required.")
        return default
    try:
        n = int(v)
    except (TypeError, ValueError):
        raise _bad(f"«{key}» must be a whole number.")
    if lo is not None and n < lo:
        n = lo
    if hi is not None and n > hi:
        n = hi
    return n


def a_str(args: dict, key: str, default: str = "", max_len: int = 4096, required=False) -> str:
    v = args.get(key, default)
    if v is None:
        v = ""
    if not isinstance(v, (str, int)):
        raise _bad(f"«{key}» must be text.")
    s = str(v)
    if required and not s.strip():
        raise _bad(f"«{key}» is required.")
    if len(s) > max_len:
        raise _bad(f"«{key}» is longer than {max_len} characters.")
    return s


def a_bool(args: dict, key: str, default: bool = False) -> bool:
    v = args.get(key, default)
    if isinstance(v, bool):
        return v
    if isinstance(v, str):
        return v.strip().lower() in ("1", "true", "yes", "on")
    return bool(v)


def a_ids(args: dict, key: str, max_n: int = 100) -> list[int]:
    v = args.get(key)
    if isinstance(v, (int, str)):
        v = [v]
    if not isinstance(v, list) or not v:
        raise _bad(f"«{key}» must be a list of message ids.")
    try:
        out = [int(x) for x in v]
    except (TypeError, ValueError):
        raise _bad(f"«{key}» must be a list of message ids.")
    if len(out) > max_n:
        raise _bad(f"At most {max_n} ids at once.")
    return out


def a_date(args: dict, key: str, end: bool = False) -> Optional[datetime]:
    """«YYYY-MM-DD» or «YYYY-MM-DD HH:MM» in Tashkent time → aware UTC."""
    raw = a_str(args, key, max_len=40).strip()
    if not raw:
        return None
    try:
        if len(raw) <= 10:
            d = date.fromisoformat(raw)
            t = dtime(23, 59, 59) if end else dtime(0, 0)
            dt = datetime.combine(d, t)
        else:
            dt = datetime.fromisoformat(raw.replace("T", " "))
    except ValueError:
        raise _bad(f"«{key}» must be a date like 2026-12-18 or 2026-12-18 14:30.")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=TZ)
    return dt.astimezone(timezone.utc)


def _fmt(raw: str) -> Optional[str]:
    f = (raw or "markdown").strip().lower()
    if f in ("plain", "none", "text"):
        return None
    if f in ("md", "markdown"):
        return "md"
    if f == "html":
        return "html"
    raise _bad("«format» is markdown, html or plain.")


# ── chats and people ─────────────────────────────────────────────────────────

_TME = re.compile(r"^(?:https?://)?(?:www\.)?(?:t|telegram)\.me/(?P<path>[^?#\s]+)", re.I)


def parse_ref(ref: Any) -> tuple[str, Any]:
    """("me", None) | ("id", int) | ("username", str) | ("invite", hash)."""
    if isinstance(ref, bool) or ref is None:
        raise _bad("Name the chat: its id from telegram_list_chats, an @username, a t.me link, or «me».")
    if isinstance(ref, int):
        return ("id", ref)
    s = str(ref).strip()
    if not s:
        raise _bad("Name the chat: its id from telegram_list_chats, an @username, a t.me link, or «me».")
    if s.lower() in ("me", "self", "saved", "saved messages"):
        return ("me", None)
    if re.fullmatch(r"-?\d{1,20}", s):
        return ("id", int(s))
    m = _TME.match(s)
    if m:
        path = m["path"].strip("/")
        if path.startswith("+"):
            return ("invite", path[1:])
        if path.lower().startswith("joinchat/"):
            return ("invite", path.split("/", 1)[1])
        s = path.split("/")[0]
    s = s.lstrip("@")
    if re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{3,31}", s):
        return ("username", s)
    raise _bad(f"«{ref}» is not a chat id, @username, t.me link or «me».")


def kind_of(entity) -> str:
    from telethon.tl import types
    if isinstance(entity, types.User):
        return "bot" if entity.bot else "user"
    if isinstance(entity, (types.Chat, types.ChatForbidden)):
        return "group"
    if isinstance(entity, (types.Channel, types.ChannelForbidden)):
        return "group" if getattr(entity, "megagroup", False) else "channel"
    return "chat"


def _username(entity) -> Optional[str]:
    u = getattr(entity, "username", None)
    if not u:
        for x in getattr(entity, "usernames", None) or ():
            if getattr(x, "active", False):
                u = x.username
                break
    return f"@{u}" if u else None


def describe(entity) -> dict:
    from telethon import utils
    d = {"id": utils.get_peer_id(entity), "title": utils.get_display_name(entity) or None,
         "type": kind_of(entity)}
    if getattr(entity, "is_self", False):
        d["title"] = "Saved Messages (you)"
    u = _username(entity)
    if u:
        d["username"] = u
    return d


async def resolve(client, ref: Any, excluded: set[int], *, allow_invite: bool = False):
    from telethon import errors as E, utils
    kind, val = parse_ref(ref)
    if kind == "invite":
        if allow_invite:
            return ("invite", val)
        raise _bad("An invite link can only be used with telegram_join_chat.")
    if kind == "me":
        ent = await client.get_me()
    elif kind == "id":
        ent = None
        try:
            ent = await client.get_entity(val)
        except (ValueError, TypeError, E.PeerIdInvalidError):
            # Unknown to the cache: walk the dialogs once, which teaches it.
            async for d in client.iter_dialogs(limit=1000):
                if d.id == val:
                    ent = d.entity
                    break
        if ent is None:
            raise TgcError("chat_not_found", f"No chat with id {val} is known to this account. "
                           "Get the id from telegram_list_chats or telegram_find.")
    else:
        try:
            ent = await client.get_entity(val)
        except (ValueError, E.UsernameNotOccupiedError, E.UsernameInvalidError):
            raise TgcError("chat_not_found", f"@{val} was not found on Telegram.")
    if utils.get_peer_id(ent) in excluded:
        raise TgcError("excluded", "This chat is excluded by the account's owner: Claude may not read "
                       "or act on it.")
    return ent


async def resolve_users(client, refs: Any, excluded: set[int], max_n: int = 50) -> list:
    from telethon.tl import types
    if isinstance(refs, (str, int)):
        refs = [refs]
    if not isinstance(refs, list) or not refs:
        raise _bad("«users» must be a list of people: ids, @usernames or t.me links.")
    if len(refs) > max_n:
        raise _bad(f"At most {max_n} people at once.")
    out = []
    for r in refs:
        ent = await resolve(client, r, excluded)
        if not isinstance(ent, types.User):
            raise _bad(f"«{r}» is not a person.")
        out.append(ent)
    return out


# ── messages ─────────────────────────────────────────────────────────────────

def _dt(d: Optional[datetime]) -> Optional[str]:
    return d.astimezone(TZ).strftime("%Y-%m-%d %H:%M") if d else None


def media_info(m) -> Optional[dict]:
    if not m.media:
        return None
    if m.photo:
        kind = "photo"
    elif m.voice:
        kind = "voice"
    elif m.video_note:
        kind = "video_note"
    elif m.video:
        kind = "video"
    elif m.audio:
        kind = "audio"
    elif m.sticker:
        kind = "sticker"
    elif m.gif:
        kind = "gif"
    elif m.document:
        kind = "document"
    else:
        kind = type(m.media).__name__.removeprefix("MessageMedia").lower()
    info: dict = {"type": kind}
    f = m.file
    if f is not None and (m.photo or m.document):
        if f.name:
            info["file_name"] = f.name
        if f.mime_type:
            info["mime"] = f.mime_type
        if f.size:
            info["size"] = f.size
        if getattr(f, "duration", None):
            info["duration_s"] = int(f.duration)
    if m.poll:
        try:
            info["question"] = m.poll.poll.question.text if hasattr(m.poll.poll.question, "text") \
                else str(m.poll.poll.question)
            info["options"] = [getattr(a.text, "text", a.text) for a in m.poll.poll.answers]
        except Exception:
            pass
    if m.geo:
        info["lat"], info["long"] = m.geo.lat, m.geo.long
    if m.contact:
        info["contact"] = " ".join(x for x in (m.contact.first_name, m.contact.last_name) if x)
    if m.web_preview:
        info["url"] = getattr(m.web_preview, "url", None)
        info["title"] = getattr(m.web_preview, "title", None)
    return info


def msg_out(m, with_chat: bool = False) -> dict:
    from telethon import utils
    out: dict = {"id": m.id, "date": _dt(m.date)}
    if m.out:
        out["out"] = True
    s = m.sender
    if s is not None:
        who = {"id": utils.get_peer_id(s), "name": utils.get_display_name(s) or None}
        u = _username(s)
        if u:
            who["username"] = u
        out["from"] = who
    elif m.sender_id:
        out["from"] = {"id": m.sender_id}
    if m.message:
        t = m.message
        out["text"] = t if len(t) <= MAX_TEXT else t[:MAX_TEXT] + " …[truncated]"
    if m.reply_to_msg_id:
        out["reply_to"] = m.reply_to_msg_id
    if m.fwd_from:
        fw = m.forward
        src = None
        try:
            src = utils.get_display_name(fw.sender or fw.chat) if (fw.sender or fw.chat) else None
        except Exception:
            src = None
        out["forwarded_from"] = src or getattr(m.fwd_from, "from_name", None) or "hidden"
    mi = media_info(m)
    if mi:
        out["media"] = mi
    if m.edit_date and not m.out:
        out["edited"] = True
    if m.action:
        out["service"] = type(m.action).__name__.removeprefix("MessageAction")
    if with_chat:
        ch = m.chat
        out["chat"] = describe(ch) if ch is not None else {"id": m.chat_id}
    return out


def _dialog_out(d) -> dict:
    out = describe(d.entity)
    out["title"] = out.get("title") or d.name
    if d.unread_count:
        out["unread"] = d.unread_count
    if getattr(d, "unread_mentions_count", 0):
        out["mentions"] = d.unread_mentions_count
    if d.pinned:
        out["pinned"] = True
    if d.archived:
        out["archived"] = True
    m = d.message
    if m is not None:
        last = {"date": _dt(m.date)}
        if m.message:
            last["text"] = m.message[:200] + ("…" if len(m.message) > 200 else "")
        elif m.media:
            last["media"] = (media_info(m) or {}).get("type")
        if m.out:
            last["out"] = True
        out["last"] = last
    draft = _draft_out(getattr(d, "draft", None))
    if draft:
        out["draft"] = draft
    return out


def _draft_out(draft) -> Optional[dict]:
    """The person's unsent text in a chat, as Telegram keeps it in the cloud — whole, never cut:
    it is the text they mean to finish. None for a chat with no draft."""
    if draft is None or getattr(draft, "is_empty", True):
        return None
    out = {"text": draft.raw_text or draft.text, "date": _dt(draft.date)}
    if draft.reply_to_msg_id:
        out["reply_to"] = draft.reply_to_msg_id
    return out


# ── the tools ────────────────────────────────────────────────────────────────

CHAT_PROP = {"type": ["string", "integer"],
             "description": "The chat: its id from telegram_list_chats / telegram_find, an @username, "
                            "a t.me link, or \"me\" for Saved Messages."}


async def t_whoami(_client, args, ctx):
    acc = ctx["acc"]
    return {"account": {"id": acc.tg_user_id, "name": acc.tg_name,
                        "username": f"@{acc.tg_username}" if acc.tg_username else None,
                        "phone": acc.phone_masked},
            "sending_and_managing_allowed": bool(acc.allow_write),
            "excluded_chats": len(ctx["excluded"]),
            "note": None if acc.allow_write else
            "Read-only: the owner has not switched on «Allow sending & managing» on the IMS page."}


async def t_list_chats(client, args, ctx):
    limit = a_int(args, "limit", 30, 1, 100)
    unread_only = a_bool(args, "unread_only")
    drafts_only = a_bool(args, "drafts_only")
    archived = a_bool(args, "archived")
    # A draft can sit in either folder, so a draft search reads both unless «archived» was asked.
    folder = None if drafts_only and args.get("archived") is None else archived
    q = a_str(args, "query", max_len=100).strip().casefold()
    want = a_str(args, "type", "all", max_len=10).strip().lower() or "all"
    if want not in ("all", "user", "bot", "group", "channel"):
        raise _bad("«type» is all, user, bot, group or channel.")
    filtering = unread_only or drafts_only or q or want != "all"
    out, scanned = [], 0
    async for d in client.iter_dialogs(limit=None if filtering else limit + len(ctx["excluded"]),
                                       archived=folder):
        scanned += 1
        if filtering and scanned > 1500:
            break
        if d.id in ctx["excluded"]:
            continue
        if unread_only and not (d.unread_count or getattr(d, "unread_mentions_count", 0)):
            continue
        if drafts_only and not _draft_out(getattr(d, "draft", None)):
            continue
        if q and q not in (d.name or "").casefold():
            continue
        if want != "all" and kind_of(d.entity) != want:
            continue
        out.append(_dialog_out(d))
        if len(out) >= limit:
            break
    return {"chats": out, "count": len(out),
            "hint": "Use a chat's id with telegram_read_messages."}


async def t_read_messages(client, args, ctx):
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    limit = a_int(args, "limit", 30, 1, 100)
    before_id = a_int(args, "before_id", 0, 0)
    after_id = a_int(args, "after_id", 0, 0)
    since = a_date(args, "since")
    until = a_date(args, "until", end=True)
    search = a_str(args, "search", max_len=200).strip() or None
    from_user = None
    if args.get("from_user") not in (None, ""):
        from_user = (await resolve_users(client, [args["from_user"]], ctx["excluded"]))[0]
    msgs = []
    async for m in client.iter_messages(ent, limit=limit, offset_id=before_id, min_id=after_id,
                                        offset_date=until, search=search, from_user=from_user):
        if since and m.date and m.date < since:
            break
        msgs.append(m)
    msgs.reverse()            # oldest → newest, the way a chat reads
    out = {"chat": describe(ent), "messages": [msg_out(m) for m in msgs]}
    if len(msgs) == limit and msgs:
        out["older"] = f"More may exist: call again with before_id={msgs[0].id}."
    return out


async def t_search(client, args, ctx):
    q = a_str(args, "query", max_len=200, required=True).strip()
    limit = a_int(args, "limit", 30, 1, 100)
    since = a_date(args, "since")
    until = a_date(args, "until", end=True)
    ent = None
    if args.get("chat") not in (None, ""):
        ent = await resolve(client, args["chat"], ctx["excluded"])
    out, seen = [], 0
    async for m in client.iter_messages(ent, search=q, limit=limit * 3 if ent is None else limit,
                                        offset_date=until):
        seen += 1
        if since and m.date and m.date < since:
            break
        if ent is None and m.chat_id in ctx["excluded"]:
            continue
        out.append(msg_out(m, with_chat=ent is None))
        if len(out) >= limit:
            break
    res = {"query": q, "results": out, "count": len(out)}
    if ent is not None:
        res["chat"] = describe(ent)
    return res


def _status(user) -> Optional[str]:
    st = getattr(user, "status", None)
    if st is None:
        return None
    name = type(st).__name__.removeprefix("UserStatus")
    if name == "Offline" and getattr(st, "was_online", None):
        return f"last seen {_dt(st.was_online)}"
    return {"Online": "online", "Recently": "last seen recently", "LastWeek": "last seen within a week",
            "LastMonth": "last seen within a month", "Empty": None}.get(name, name)


async def t_chat_info(client, args, ctx):
    from telethon import functions
    from telethon.tl import types
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    out = describe(ent)
    if out.get("username"):
        out["link"] = f"https://t.me/{out['username'][1:]}"
    if isinstance(ent, types.User):
        full = await client(functions.users.GetFullUserRequest(ent))
        fu = full.full_user
        out.update({k: v for k, v in {
            "bio": fu.about, "phone": f"+{ent.phone}" if ent.phone else None,
            "status": _status(ent), "contact": bool(ent.contact) or None,
            "verified": bool(ent.verified) or None, "common_chats": fu.common_chats_count or None,
        }.items() if v is not None})
    elif isinstance(ent, types.Channel):
        full = await client(functions.channels.GetFullChannelRequest(ent))
        fc = full.full_chat
        out.update({k: v for k, v in {
            "about": fc.about or None, "members": fc.participants_count, "admins": fc.admins_count,
            "online": fc.online_count, "verified": bool(ent.verified) or None,
            "created": _dt(ent.date), "you_are_admin": bool(ent.admin_rights or ent.creator) or None,
            "slow_mode_s": fc.slowmode_seconds,
        }.items() if v is not None})
        if getattr(fc, "exported_invite", None) is not None and getattr(fc.exported_invite, "link", None):
            out["invite_link"] = fc.exported_invite.link
    elif isinstance(ent, types.Chat):
        full = await client(functions.messages.GetFullChatRequest(ent.id))
        fc = full.full_chat
        out.update({k: v for k, v in {
            "about": fc.about or None, "members": ent.participants_count, "created": _dt(ent.date),
            "you_are_admin": bool(ent.admin_rights or ent.creator) or None,
        }.items() if v is not None})
    return out


async def t_members(client, args, ctx):
    from telethon import errors as E, utils
    from telethon.tl import types
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    if isinstance(ent, types.User):
        raise _bad("A person's chat has no members list.")
    limit = a_int(args, "limit", 50, 1, 200)
    q = a_str(args, "query", max_len=100).strip()
    out = []
    try:
        async for p in client.iter_participants(ent, limit=limit, search=q):
            row = {"id": utils.get_peer_id(p), "name": utils.get_display_name(p) or None}
            u = _username(p)
            if u:
                row["username"] = u
            if p.bot:
                row["bot"] = True
            part = getattr(p, "participant", None)
            role = type(part).__name__ if part is not None else ""
            if "Creator" in role:
                row["role"] = "owner"
            elif "Admin" in role:
                row["role"] = "admin"
            out.append(row)
    except E.ChatAdminRequiredError:
        raise TgcError("admin_required", "Only the channel's admins can see its subscribers.")
    return {"chat": describe(ent), "members": out, "count": len(out)}


async def t_find(client, args, ctx):
    from telethon import functions
    q = a_str(args, "query", max_len=100, required=True).strip()
    limit = a_int(args, "limit", 20, 1, 50)
    fold = q.casefold().lstrip("@")
    found: dict[int, dict] = {}
    async for d in client.iter_dialogs(limit=400):
        if d.id in ctx["excluded"]:
            continue
        name = (d.name or "").casefold()
        uname = (getattr(d.entity, "username", None) or "").casefold()
        if fold in name or (uname and fold in uname):
            row = describe(d.entity)
            row["title"] = row.get("title") or d.name
            row["source"] = "your chats"
            found.setdefault(row["id"], row)
        if len(found) >= limit:
            break
    if len(found) < limit and len(q) >= 3:
        res = await client(functions.contacts.SearchRequest(q=q, limit=limit))
        users = {u.id: u for u in res.users}
        chats = {c.id: c for c in res.chats}
        from telethon import utils
        for peer, src in [(p, "your contacts") for p in res.my_results] + [(p, "public") for p in res.results]:
            uid = getattr(peer, "user_id", None)
            ent = users.get(uid) if uid else chats.get(getattr(peer, "chat_id", None) or getattr(peer, "channel_id", None))
            if ent is None:
                continue
            pid = utils.get_peer_id(ent)
            if pid in ctx["excluded"] or pid in found:
                continue
            row = describe(ent)
            row["source"] = src
            found[pid] = row
            if len(found) >= limit:
                break
    return {"query": q, "results": list(found.values())[:limit]}


async def t_download(client, args, ctx):
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    mid = a_int(args, "message_id", required=True, lo=1)
    m = await client.get_messages(ent, ids=mid)
    if m is None:
        raise TgcError("not_found", f"Message {mid} was not found in this chat.")
    if not (m.photo or m.document):
        raise _bad("This message carries no photo or file.")
    f = m.file
    size = (f.size if f else 0) or 0
    mime = (f.mime_type if f else None) or ("image/jpeg" if m.photo else "application/octet-stream")
    name = (f.name if f else None) or (f"photo_{mid}.jpg" if m.photo else f"file_{mid}")
    meta = {"chat": describe(ent), "message_id": mid, "file_name": name, "mime": mime, "size": size}
    if is_speech(m):
        meta["transcript"] = await _transcript_on_opening(client, ent, m)
    if size > MAX_DOWNLOAD:
        meta["note"] = f"The file is {size} bytes, over the {MAX_DOWNLOAD} byte limit; not downloaded."
        return meta
    data = await client.download_media(m, file=bytes)
    if not isinstance(data, (bytes, bytearray)):
        raise TgcError("download_failed", "Telegram did not hand the file over.")
    meta["size"] = len(data)
    head = [{"type": "text", "text": json.dumps(meta, ensure_ascii=False)}]
    if mime in ("image/jpeg", "image/png", "image/webp", "image/gif") and len(data) <= MAX_INLINE_IMAGE:
        return Result(head + [{"type": "image", "data": base64.b64encode(data).decode(), "mimeType": mime}])
    if mime.startswith(TEXT_MIMES) or name.lower().endswith((".txt", ".csv", ".md", ".json", ".xml", ".log", ".yaml", ".yml")):
        if len(data) <= MAX_TEXT_FILE:
            return Result(head + [{"type": "text", "text": data.decode("utf-8", errors="replace")}])
    uri = f"telegram://{meta['chat']['id']}/{mid}/{name}"
    return Result(head + [{"type": "resource", "resource": {
        "uri": uri, "mimeType": mime, "blob": base64.b64encode(data).decode()}}])


# voice → text -----------------------------------------------------------------

VOICE_WAITS = (1, 2, 2, 3, 3, 4, 5)        # s between asks while Telegram still writes — 20 s in all
VOICE_WAITS_OPENING = VOICE_WAITS[:4]      # 8 s: what an opened file can spare beside its own download
NOT_SPEECH = "This message is not a voice message or a round video — Telegram transcribes only those."


def is_speech(m) -> bool:
    """Telegram transcribes voice messages and round videos, nothing else."""
    return bool(m.voice or m.video_note)


async def transcribe(client, ent, m, waits=VOICE_WAITS) -> dict:
    """What a voice message SAYS, as text — Telegram's own transcription, the
    Premium feature of the account (an account without it has a few free
    tries a week). Claude cannot hear a file, so this is the one way it reads
    what was said (2026-12-28).

    This client receives no updates, and Telegram finishes a longer recording
    after its first answer: while the answer is `pending` the same request is
    asked again, and when the waits run out what there is comes back MARKED
    pending — a beginning is never passed off as the whole message."""
    from telethon import errors as E
    from telethon.tl import functions
    peer = await client.get_input_entity(ent)

    async def ask():
        return await client(functions.messages.TranscribeAudioRequest(peer=peer, msg_id=m.id))

    try:
        res = await ask()
    except E.PremiumAccountRequiredError:
        raise TgcError("telegram", "Telegram transcribes voice messages for Premium accounts, and this "
                       "account's free tries are used up for now.")
    except E.RPCError as exc:
        code = (getattr(exc, "message", "") or str(exc)).upper()
        if "TRANSCRIPTION_FAILED" in code:
            raise TgcError("telegram", "Telegram could not transcribe this message.")
        if "MSG_VOICE_MISSING" in code:
            raise _bad(NOT_SPEECH)
        raise
    for wait in waits:
        if not res.pending:
            break
        await asyncio.sleep(wait)
        try:
            res = await ask()
        except E.RPCError:
            break                          # what Telegram already wrote is kept, still marked pending
    text = (res.text or "").strip()
    out: dict = {"text": text}
    if res.pending:
        out["pending"] = True
        out["note"] = ("Telegram is still writing this transcription — the text here is only its beginning. "
                       "Ask again in a few seconds for the whole of it.")
    elif not text:
        out["note"] = "Telegram heard no words in this recording."
    if res.trial_remains_num is not None:
        out["free_tries_left"] = res.trial_remains_num
    return out


async def _transcript_on_opening(client, ent, m) -> dict:
    """What an OPENED voice message says. Opening is all Claude can do with a
    recording and it cannot hear one, so a Premium account's file comes with
    its text. An account without Premium keeps its few weekly tries — the
    answer says how to spend one — and a refusal never costs the file."""
    try:
        me = await client.get_me()
        if not getattr(me, "premium", False):
            return {"note": "Not transcribed: this account has no Telegram Premium. "
                            "telegram_transcribe_voice spends one of its few free tries a week."}
        return await transcribe(client, ent, m, VOICE_WAITS_OPENING)
    except TgcError as exc:
        return {"note": exc.message}
    except Exception:
        return {"note": "Telegram did not transcribe it this time; telegram_transcribe_voice asks again."}


async def t_transcribe(client, args, ctx):
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    mid = a_int(args, "message_id", required=True, lo=1)
    m = await client.get_messages(ent, ids=mid)
    if m is None:
        raise TgcError("not_found", f"Message {mid} was not found in this chat.")
    if not is_speech(m):
        raise _bad(NOT_SPEECH)
    return {"chat": describe(ent), "message": msg_out(m), "transcript": await transcribe(client, ent, m)}


# write tools ------------------------------------------------------------------

def _sent(m, ent) -> dict:
    out = {"ok": True, "chat": describe(ent), "message_id": m.id, "date": _dt(m.date)}
    u = _username(ent)
    if u and kind_of(ent) in ("channel", "group"):
        out["link"] = f"https://t.me/{u[1:]}/{m.id}"
    return out


async def t_send(client, args, ctx):
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    body = a_str(args, "text", max_len=4096, required=True)
    m = await client.send_message(
        ent, body, reply_to=a_int(args, "reply_to", None, 1), silent=a_bool(args, "silent"),
        parse_mode=_fmt(a_str(args, "format", "markdown", 10)), link_preview=a_bool(args, "link_preview", True))
    return _sent(m, ent)


async def t_forward(client, args, ctx):
    src = await resolve(client, args.get("from_chat"), ctx["excluded"])
    dst = await resolve(client, args.get("to_chat"), ctx["excluded"])
    ids = a_ids(args, "message_ids")
    res = await client.forward_messages(dst, ids, src, silent=a_bool(args, "silent"))
    res = res if isinstance(res, list) else [res]
    return {"ok": True, "to": describe(dst), "forwarded": [m.id for m in res if m is not None]}


async def t_mark_read(client, args, ctx):
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    up_to = a_int(args, "up_to_id", None, 1)
    await client.send_read_acknowledge(ent, max_id=up_to)
    return {"ok": True, "chat": describe(ent)}


def _public_host(host: str) -> None:
    try:
        infos = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise _bad(f"{host} does not resolve.")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise _bad("Only public https addresses can be fetched.")


def fetch_url(url: str) -> tuple[bytes, Optional[str]]:
    """A public https file, at most MAX_UPLOAD bytes, redirects re-checked."""
    import httpx
    for _ in range(4):
        u = urlsplit(url)
        if u.scheme != "https" or not u.hostname or u.username or u.password:
            raise _bad("«url» must be a public https address.")
        _public_host(u.hostname)
        with httpx.Client(timeout=20, follow_redirects=False) as c, c.stream("GET", url) as r:
            if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("location"):
                url = str(httpx.URL(url).join(r.headers["location"]))
                continue
            if r.status_code != 200:
                raise TgcError("fetch_failed", f"The address answered {r.status_code}.")
            buf = bytearray()
            for chunk in r.iter_bytes():
                buf += chunk
                if len(buf) > MAX_UPLOAD:
                    raise _bad(f"The file is over {MAX_UPLOAD // (1024 * 1024)} MB.")
            name = None
            cd = r.headers.get("content-disposition") or ""
            mm = re.search(r'filename="?([^";]+)"?', cd)
            if mm:
                name = mm.group(1)
            return bytes(buf), name or (u.path.rsplit("/", 1)[-1] or None)
    raise TgcError("fetch_failed", "Too many redirects.")


def pre_send_file(args: dict) -> None:
    """Gather the file's bytes before Telegram is opened (a download must not
    hold the account's connection)."""
    srcs = [k for k in ("content_base64", "text_content", "url") if args.get(k)]
    if len(srcs) != 1:
        raise _bad("Give exactly one of content_base64, text_content or url.")
    name = a_str(args, "file_name", max_len=200).strip()
    if srcs[0] == "content_base64":
        try:
            data = base64.b64decode(str(args["content_base64"]), validate=False)
        except Exception:
            raise _bad("«content_base64» is not valid base64.")
    elif srcs[0] == "text_content":
        data = a_str(args, "text_content", max_len=MAX_UPLOAD).encode("utf-8")
    else:
        data, fetched_name = fetch_url(a_str(args, "url", max_len=2000).strip())
        name = name or (fetched_name or "")
    if not data:
        raise _bad("The file is empty.")
    if len(data) > MAX_UPLOAD:
        raise _bad(f"The file is over {MAX_UPLOAD // (1024 * 1024)} MB.")
    name = re.sub(r"[\\/\x00-\x1f]", "_", name or "file")[:120]
    if "." not in name:
        name += ".txt" if srcs[0] == "text_content" else ".bin"
    args["_bytes"], args["_name"] = data, name


async def t_send_file(client, args, ctx):
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    bio = io.BytesIO(args["_bytes"])
    bio.name = args["_name"]
    as_photo = a_bool(args, "as_photo") and args["_name"].lower().endswith((".jpg", ".jpeg", ".png", ".webp"))
    m = await client.send_file(ent, bio, caption=a_str(args, "caption", max_len=1024) or None,
                               reply_to=a_int(args, "reply_to", None, 1), force_document=not as_photo,
                               parse_mode=_fmt(a_str(args, "format", "markdown", 10)))
    out = _sent(m, ent)
    out["file_name"], out["size"] = args["_name"], len(args["_bytes"])
    return out


async def t_edit(client, args, ctx):
    from telethon import errors as E
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    mid = a_int(args, "message_id", required=True, lo=1)
    body = a_str(args, "text", max_len=4096, required=True)
    try:
        m = await client.edit_message(ent, mid, body, parse_mode=_fmt(a_str(args, "format", "markdown", 10)))
    except E.MessageAuthorRequiredError:
        raise TgcError("not_yours", "Only the account's own messages can be edited.")
    except E.MessageNotModifiedError:
        return {"ok": True, "chat": describe(ent), "message_id": mid, "note": "The text was already the same."}
    return _sent(m, ent)


async def t_delete(client, args, ctx):
    ent = await resolve(client, args.get("chat"), ctx["excluded"])
    ids = a_ids(args, "message_ids")
    res = await client.delete_messages(ent, ids, revoke=a_bool(args, "for_everyone", True))
    n = sum(getattr(r, "pts_count", 0) or 0 for r in (res or []))
    return {"ok": True, "chat": describe(ent), "asked": len(ids), "deleted": n,
            "note": None if n == len(ids) else
            "Telegram deleted fewer messages than asked: some ids do not exist or cannot be deleted by this account."}


async def _invite(client, chat, users) -> list[dict]:
    from telethon import errors as E, functions, utils
    from telethon.tl import types
    out = []
    for u in users:
        row = {"id": utils.get_peer_id(u), "name": utils.get_display_name(u)}
        try:
            if isinstance(chat, types.Channel):
                r = await client(functions.channels.InviteToChannelRequest(chat, [u]))
            else:
                r = await client(functions.messages.AddChatUserRequest(chat.id, u, fwd_limit=50))
            missing = getattr(r, "missing_invitees", None) or []
            row["added"] = not missing
            if missing:
                row["reason"] = "their privacy settings do not allow being added; send them an invite link"
        except E.UserPrivacyRestrictedError:
            row["added"], row["reason"] = False, "their privacy settings do not allow being added"
        except E.UserNotMutualContactError:
            row["added"], row["reason"] = False, "they are not a mutual contact"
        except E.UserAlreadyParticipantError:
            row["added"], row["reason"] = True, "already a member"
        except E.ChatAdminRequiredError:
            row["added"], row["reason"] = False, "this account is not allowed to add members here"
        except E.RPCError as exc:
            row["added"], row["reason"] = False, type(exc).__name__.removesuffix("Error")
        out.append(row)
    return out


async def t_create_group(client, args, ctx):
    from telethon import functions
    title = a_str(args, "title", max_len=128, required=True).strip()
    kind = a_str(args, "type", "group", 10).strip().lower() or "group"
    if kind not in ("group", "channel"):
        raise _bad("«type» is group or channel.")
    users = []
    if args.get("users"):
        users = await resolve_users(client, args["users"], ctx["excluded"])
    res = await client(functions.channels.CreateChannelRequest(
        title=title, about=a_str(args, "about", max_len=255), megagroup=kind == "group",
        broadcast=kind == "channel"))
    chat = res.chats[0]
    out = {"ok": True, "chat": describe(chat)}
    if users:
        out["members"] = await _invite(client, chat, users)
    try:
        inv = await client(functions.messages.ExportChatInviteRequest(peer=chat))
        out["invite_link"] = getattr(inv, "link", None)
    except Exception:
        pass
    return out


async def t_add_members(client, args, ctx):
    from telethon.tl import types
    chat = await resolve(client, args.get("chat"), ctx["excluded"])
    if isinstance(chat, types.User):
        raise _bad("People can only be added to a group or a channel.")
    users = await resolve_users(client, args.get("users"), ctx["excluded"])
    return {"chat": describe(chat), "members": await _invite(client, chat, users)}


async def t_remove_member(client, args, ctx):
    from telethon import errors as E
    from telethon.tl import types
    chat = await resolve(client, args.get("chat"), ctx["excluded"])
    if isinstance(chat, types.User):
        raise _bad("Members can only be removed from a group or a channel.")
    user = (await resolve_users(client, [args.get("user")], ctx["excluded"]))[0]
    if user.is_self:
        raise _bad("To leave a chat use telegram_leave_chat.")
    try:
        if a_bool(args, "ban"):
            await client.edit_permissions(chat, user, view_messages=False)
        else:
            await client.kick_participant(chat, user)
    except E.ChatAdminRequiredError:
        raise TgcError("admin_required", "This account is not an admin allowed to remove members here.")
    return {"ok": True, "chat": describe(chat), "removed": describe(user), "banned": a_bool(args, "ban")}


async def t_join(client, args, ctx):
    from telethon import errors as E, functions
    target = await resolve(client, args.get("target"), ctx["excluded"], allow_invite=True)
    try:
        if isinstance(target, tuple):
            res = await client(functions.messages.ImportChatInviteRequest(target[1]))
            chat = res.chats[0] if getattr(res, "chats", None) else None
        else:
            from telethon.tl import types
            if not isinstance(target, types.Channel):
                raise _bad("Only a public group or channel can be joined by its name.")
            res = await client(functions.channels.JoinChannelRequest(target))
            chat = res.chats[0] if getattr(res, "chats", None) else target
    except E.UserAlreadyParticipantError:
        return {"ok": True, "note": "Already a member."}
    except E.InviteRequestSentError:
        return {"ok": True, "note": "The group approves new members: a join request was sent."}
    except (E.InviteHashExpiredError, E.InviteHashInvalidError):
        raise TgcError("invite_invalid", "The invite link is expired or invalid.")
    out = {"ok": True}
    if chat is not None:
        from telethon import utils
        if utils.get_peer_id(chat) in ctx["excluded"]:
            out["note"] = "Joined; the chat is on the owner's excluded list, so Claude will not read it."
        else:
            out["chat"] = describe(chat)
    return out


async def t_leave(client, args, ctx):
    from telethon import functions
    from telethon.tl import types
    chat = await resolve(client, args.get("chat"), ctx["excluded"])
    if isinstance(chat, types.Channel):
        await client(functions.channels.LeaveChannelRequest(chat))
    elif isinstance(chat, types.Chat):
        await client(functions.messages.DeleteChatUserRequest(chat.id, types.InputUserSelf()))
    else:
        raise _bad("Only a group or a channel can be left.")
    return {"ok": True, "left": describe(chat)}


# ── the registry ─────────────────────────────────────────────────────────────

def _schema(props: dict, required: list[str] = ()) -> dict:
    return {"type": "object", "properties": props, "required": list(required), "additionalProperties": False}


DATE_DESC = "Tashkent time, «YYYY-MM-DD» or «YYYY-MM-DD HH:MM»."
FORMAT_PROP = {"type": "string", "enum": ["markdown", "html", "plain"],
               "description": "How the text is formatted (default markdown: **bold**, __italic__, `code`, [link](url))."}
USERS_PROP = {"type": "array", "items": {"type": ["string", "integer"]}, "maxItems": 50,
              "description": "People: ids, @usernames or t.me links."}

TOOLS: list[Tool] = [
    Tool("telegram_whoami", "Who am I on Telegram",
         "The Telegram account connected for you in the Safia IMS: its name and username, whether "
         "sending & managing is allowed, and how many chats the owner excluded. Call it first if unsure.",
         _schema({}), t_whoami, needs_client=False),
    Tool("telegram_list_chats", "List chats",
         "The account's chats, newest activity first: id, title, type, unread count, the last message "
         "and the person's unsent draft where a chat holds one (`draft`: its whole text and when it was "
         "saved). Filter by unread, drafts, title text or type. Use the returned id in the other tools.",
         _schema({"limit": {"type": "integer", "minimum": 1, "maximum": 100, "description": "Default 30."},
                  "unread_only": {"type": "boolean"},
                  "drafts_only": {"type": "boolean",
                                  "description": "Only chats holding an unsent draft — both the main list and the "
                                                 "archived folder unless «archived» is given."},
                  "query": {"type": "string", "description": "Only chats whose title contains this."},
                  "type": {"type": "string", "enum": ["all", "user", "bot", "group", "channel"]},
                  "archived": {"type": "boolean", "description": "The archived folder instead of the main list."}}),
         t_list_chats),
    Tool("telegram_read_messages", "Read messages",
         "Messages of one chat, oldest to newest (the latest `limit` by default). Page back with before_id, "
         "read only new ones with after_id, or narrow by date, text or sender.",
         _schema({"chat": CHAT_PROP,
                  "limit": {"type": "integer", "minimum": 1, "maximum": 100, "description": "Default 30."},
                  "before_id": {"type": "integer", "description": "Only messages older than this id."},
                  "after_id": {"type": "integer", "description": "Only messages newer than this id."},
                  "since": {"type": "string", "description": "From this time. " + DATE_DESC},
                  "until": {"type": "string", "description": "Up to this time. " + DATE_DESC},
                  "search": {"type": "string", "description": "Only messages containing this text."},
                  "from_user": {"type": ["string", "integer"], "description": "Only messages from this person."}},
                 ["chat"]), t_read_messages),
    Tool("telegram_search_messages", "Search messages",
         "Search message text across all chats (or one chat when `chat` is given). Each result names its chat.",
         _schema({"query": {"type": "string"}, "chat": CHAT_PROP,
                  "limit": {"type": "integer", "minimum": 1, "maximum": 100, "description": "Default 30."},
                  "since": {"type": "string", "description": DATE_DESC},
                  "until": {"type": "string", "description": DATE_DESC}}, ["query"]), t_search),
    Tool("telegram_get_chat_info", "Chat or person info",
         "Details of a chat or a person: bio/description, members count, username and link, last seen.",
         _schema({"chat": CHAT_PROP}, ["chat"]), t_chat_info),
    Tool("telegram_list_members", "List members",
         "Members of a group (or a channel the account administers), optionally searched by name.",
         _schema({"chat": CHAT_PROP, "query": {"type": "string"},
                  "limit": {"type": "integer", "minimum": 1, "maximum": 200, "description": "Default 50."}},
                 ["chat"]), t_members),
    Tool("telegram_find", "Find a chat or person",
         "Find chats, contacts and public users/groups/channels by name or username. Returns ids to use in "
         "the other tools.",
         _schema({"query": {"type": "string"},
                  "limit": {"type": "integer", "minimum": 1, "maximum": 50, "description": "Default 20."}},
                 ["query"]), t_find),
    Tool("telegram_download_media", "Open a photo or file",
         "Bring a message's photo or file into the conversation: images are shown, text files read; other "
         "files (up to 10 MB) come as an attachment. A voice message or round video also comes with what it "
         "says as text when the account has Telegram Premium.",
         _schema({"chat": CHAT_PROP, "message_id": {"type": "integer"}}, ["chat", "message_id"]), t_download),
    Tool("telegram_transcribe_voice", "Read a voice message as text",
         "What a voice message or round video SAYS, as text — Telegram's own transcription (a Telegram Premium "
         "feature; an account without it has a few free tries a week). A long recording can come back marked "
         "pending: ask again in a few seconds.",
         _schema({"chat": CHAT_PROP, "message_id": {"type": "integer"}}, ["chat", "message_id"]), t_transcribe),
    # ── sending & replying ──
    Tool("telegram_send_message", "Send a message",
         "Send a text message (or a reply) to a chat as the account's owner. Needs «Allow sending & "
         "managing» on in the IMS.",
         _schema({"chat": CHAT_PROP, "text": {"type": "string", "maxLength": 4096},
                  "reply_to": {"type": "integer", "description": "Reply to this message id."},
                  "format": FORMAT_PROP, "silent": {"type": "boolean", "description": "Send without sound."},
                  "link_preview": {"type": "boolean"}}, ["chat", "text"]),
         t_send, write=True, destructive=True),
    Tool("telegram_forward_messages", "Forward messages",
         "Forward messages from one chat to another.",
         _schema({"from_chat": CHAT_PROP, "message_ids": {"type": "array", "items": {"type": "integer"}, "maxItems": 100},
                  "to_chat": CHAT_PROP, "silent": {"type": "boolean"}}, ["from_chat", "message_ids", "to_chat"]),
         t_forward, write=True, destructive=True),
    Tool("telegram_mark_read", "Mark as read",
         "Mark a chat as read (all of it, or up to a message id).",
         _schema({"chat": CHAT_PROP, "up_to_id": {"type": "integer"}}, ["chat"]),
         t_mark_read, write=True, idempotent=True),
    Tool("telegram_send_file", "Send a file",
         "Send a file to a chat: give exactly one of content_base64 (the bytes), text_content (a text file "
         "you write, e.g. CSV or Markdown) or url (a public https file, up to 20 MB).",
         _schema({"chat": CHAT_PROP, "file_name": {"type": "string", "description": "e.g. report.csv"},
                  "content_base64": {"type": "string"}, "text_content": {"type": "string"},
                  "url": {"type": "string"}, "caption": {"type": "string", "maxLength": 1024},
                  "format": FORMAT_PROP, "reply_to": {"type": "integer"},
                  "as_photo": {"type": "boolean", "description": "Send a jpg/png/webp as a photo, not a file."}},
                 ["chat"]), t_send_file, write=True, destructive=True, pre=pre_send_file),
    # ── managing ──
    Tool("telegram_edit_message", "Edit a message",
         "Change the text of one of the account's own messages.",
         _schema({"chat": CHAT_PROP, "message_id": {"type": "integer"},
                  "text": {"type": "string", "maxLength": 4096}, "format": FORMAT_PROP},
                 ["chat", "message_id", "text"]), t_edit, write=True, destructive=True),
    Tool("telegram_delete_messages", "Delete messages",
         "Delete messages. for_everyone (default true) removes them for all members where Telegram allows; "
         "false removes them only for this account. Cannot be undone.",
         _schema({"chat": CHAT_PROP, "message_ids": {"type": "array", "items": {"type": "integer"}, "maxItems": 100},
                  "for_everyone": {"type": "boolean"}}, ["chat", "message_ids"]),
         t_delete, write=True, destructive=True),
    Tool("telegram_create_group", "Create a group or channel",
         "Create a new group (default) or channel owned by the account, optionally adding people. Returns "
         "its id and an invite link.",
         _schema({"title": {"type": "string", "maxLength": 128},
                  "type": {"type": "string", "enum": ["group", "channel"]},
                  "about": {"type": "string", "maxLength": 255}, "users": USERS_PROP}, ["title"]),
         t_create_group, write=True, destructive=True),
    Tool("telegram_add_members", "Add members",
         "Add people to a group or channel the account may add members to.",
         _schema({"chat": CHAT_PROP, "users": USERS_PROP}, ["chat", "users"]),
         t_add_members, write=True, destructive=True),
    Tool("telegram_remove_member", "Remove a member",
         "Remove a person from a group or channel the account administers; ban=true also stops them rejoining.",
         _schema({"chat": CHAT_PROP, "user": {"type": ["string", "integer"]}, "ban": {"type": "boolean"}},
                 ["chat", "user"]), t_remove_member, write=True, destructive=True),
    Tool("telegram_join_chat", "Join a group or channel",
         "Join a public group/channel by @username or t.me link, or a private one by its invite link.",
         _schema({"target": {"type": "string", "description": "@username, t.me/name or t.me/+invite link."}},
                 ["target"]), t_join, write=True, destructive=True),
    Tool("telegram_leave_chat", "Leave a group or channel",
         "Leave a group or channel.",
         _schema({"chat": CHAT_PROP}, ["chat"]), t_leave, write=True, destructive=True),
]

BY_NAME = {t.name: t for t in TOOLS}


def chat_label(args: dict) -> Optional[str]:
    """What a log row names — the chat argument as given, never a text."""
    for k in ("chat", "to_chat", "target", "from_chat", "title"):
        v = args.get(k)
        if v not in (None, ""):
            return str(v)[:200]
    return None
