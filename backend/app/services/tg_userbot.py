"""«Telegram → Claude» — a person's own Telegram account as a userbot
(Telethon, MTProto), reached by Claude through the MCP connector
(`services/tg_mcp.py`; docs/telegram-claude.md, 2026-12-18).

How a call runs
---------------
There is NO standing connection. Every login step and every tool call opens
the account's session, does its work and disconnects (`run`). That is what
lets the supervisor's worker swap (two workers for a few seconds) and the
second blue-green port coexist with a userbot: two connections holding one
auth key at once is what makes Telegram kill a session
(AUTH_KEY_DUPLICATED), so a Postgres advisory lock per account (`_lock`)
lets only one call hold it at a time — across workers and processes alike.

Each call runs its coroutine on a FRESH event loop in the calling thread
(`asyncio.run`) — the callers are sync handlers, which FastAPI runs in its
thread pool, so the server's own loop is never touched (docs/server-operations.md:
never sync work in an `async def` handler).

What is stored (`TgcAccount`)
-----------------------------
* the session string SEALED with the person's own VAULT KEY (`tg_vault`,
  2026-12-19 — it was the server's key before) — it IS the account, and it
  opens only while its person has the lock OPEN;
* while a login is under way: the phone (sealed) and Telegram's
  `phone_code_hash`; once connected, only a masked phone;
* Telethon's peer cache (`entities`, capped at `ENTITY_CAP`, phones dropped,
  sealed with the vault key too — `{"sealed": "vk1$…"}`), preloaded into every
  new client so a chat id handed to Claude in one call still resolves in the
  next.

The Telegram API application (api_id / api_hash from my.telegram.org) is ONE
for the platform, kept in `app_settings` (the hash sealed) and set on the page
by its admins (`page.admin.telegram-claude`).
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import TgcAccount, TgcExcludedChat
from app.services.verifix import _get, _put

log = logging.getLogger(__name__)

K_API_ID = "tgc_api_id"
K_API_HASH = "tgc_api_hash"       # SEALED — web_auth.seal_password

ENTITY_CAP = 3000                  # peers kept per account
CALL_TIMEOUT = 50                  # seconds — one tool call, connect to disconnect
LOCK_WAIT = 25                     # seconds a call waits for the account's lock
LOCK_NS = 730125                   # advisory-lock namespace («tgc»)
CODE_TTL = 15 * 60                 # a login code is good this long on our side


class TgcError(Exception):
    """A refusal with a stable `code` the page and the MCP tools word."""

    def __init__(self, code: str, message: str = "", seconds: Optional[int] = None):
        super().__init__(message or code)
        self.code = code
        self.message = message or code
        self.seconds = seconds


# ── the API application (api_id / api_hash) ─────────────────────────────────

def api_config(db: Session) -> dict:
    from app.web_auth import open_password
    raw_id = _get(db, K_API_ID)
    sealed = _get(db, K_API_HASH)
    readable = (open_password(sealed) is not None) if sealed else None
    return {"api_id": int(raw_id) if raw_id and raw_id.isdigit() else None,
            "hash_set": bool(sealed), "hash_readable": readable}


def save_api(db: Session, *, api_id: Optional[int], api_hash: Optional[str],
             clear: bool = False) -> list[str]:
    """Store the API application. The caller commits. Returns what changed."""
    from app.web_auth import seal_password
    changed: list[str] = []
    if clear:
        _put(db, K_API_ID, None)
        _put(db, K_API_HASH, None)
        return ["cleared"]
    if api_id is not None:
        if api_id <= 0 or api_id > 2_147_483_647:
            raise ValueError("api_id_invalid")
        _put(db, K_API_ID, str(api_id))
        changed.append("api_id")
    if api_hash is not None:
        h = api_hash.strip().lower()
        if not re.fullmatch(r"[0-9a-f]{32}", h):
            raise ValueError("api_hash_invalid")
        _put(db, K_API_HASH, seal_password(h))
        changed.append("api_hash")
    return changed


def _creds(db: Session) -> tuple[int, str]:
    from app.web_auth import open_password
    raw_id = _get(db, K_API_ID)
    sealed = _get(db, K_API_HASH)
    h = open_password(sealed) if sealed else None
    if not raw_id or not raw_id.isdigit() or not h:
        raise TgcError("no_api", "The Telegram API application is not set up yet "
                       "(an admin enters api_id and api_hash on the «Telegram → Claude» page).")
    return int(raw_id), h


# ── the client ───────────────────────────────────────────────────────────────

def _client(session_str: str, entities: Optional[list], api_id: int, api_hash: str):
    from telethon import TelegramClient
    from telethon.sessions import StringSession
    from app.version import APP_VERSION

    sess = StringSession(session_str or None)
    # Telethon's MemorySession keeps peers as (marked id, hash, username,
    # phone, name) tuples; loading ours back makes ids from earlier calls
    # resolve without a dialogs walk.
    for row in entities or ():
        try:
            if isinstance(row, (list, tuple)) and len(row) == 5 and isinstance(row[0], int):
                sess._entities.add(tuple(row))
        except Exception:
            continue
    return TelegramClient(
        sess, api_id, api_hash,
        device_model="Safia IMS", system_version="Server",
        app_version=APP_VERSION or "1.0", lang_code="en", system_lang_code="en",
        timeout=15, request_retries=2, connection_retries=2, retry_delay=1,
        flood_sleep_threshold=10, receive_updates=False, auto_reconnect=False,
    )


def _harvest(client, old: Optional[list]) -> list:
    """The account's peer cache after a call — old peers first, this call's
    last, capped from the front. Phones are never kept."""
    merged: dict[int, list] = {}
    for row in old or ():
        if isinstance(row, (list, tuple)) and len(row) == 5 and isinstance(row[0], int):
            merged[row[0]] = [row[0], row[1], row[2], None, row[4]]
    try:
        fresh = list(client.session._entities)
    except Exception:
        fresh = []
    for row in fresh:
        try:
            pid, h, username, _phone, name = row
        except (TypeError, ValueError):
            continue
        merged.pop(pid, None)
        merged[pid] = [int(pid), int(h or 0), username, None, name]
    rows = list(merged.values())
    return rows[-ENTITY_CAP:]


@contextmanager
def _lock(account_id: int):
    """One call at a time per account, across every worker and process."""
    from app.database import engine
    conn = engine.connect()
    held = False
    try:
        deadline = time.monotonic() + LOCK_WAIT
        while True:
            held = bool(conn.execute(text("SELECT pg_try_advisory_lock(:a, :b)"),
                                     {"a": LOCK_NS, "b": int(account_id)}).scalar())
            conn.commit()
            if held:
                break
            if time.monotonic() > deadline:
                raise TgcError("busy", "Another request is using this Telegram account; try again in a moment.")
            time.sleep(0.3)
        yield
    finally:
        try:
            if held:
                conn.execute(text("SELECT pg_advisory_unlock(:a, :b)"), {"a": LOCK_NS, "b": int(account_id)})
                conn.commit()
        except Exception:
            conn.invalidate()
        finally:
            conn.close()


def _map_error(exc: BaseException) -> TgcError:
    """A Telethon / Telegram failure as a stable refusal."""
    from telethon import errors as E
    if isinstance(exc, TgcError):
        return exc
    if isinstance(exc, (E.FloodWaitError, E.SlowModeWaitError)):
        s = int(getattr(exc, "seconds", 0) or 0)
        return TgcError("flood", f"Telegram asks to wait {s} s before this request.", seconds=s)
    if isinstance(exc, (E.AuthKeyUnregisteredError, E.SessionRevokedError, E.AuthKeyDuplicatedError,
                        E.UserDeactivatedBanError)):
        return TgcError("session_revoked", "The Telegram session was ended (logged out from Telegram's "
                        "«Devices», or the account was restricted). Connect the account again on the IMS page.")
    if isinstance(exc, E.ApiIdInvalidError):
        return TgcError("api_invalid", "Telegram refused the API application (api_id / api_hash).")
    if isinstance(exc, asyncio.TimeoutError):
        return TgcError("timeout", "Telegram did not answer in time.")
    if isinstance(exc, E.RPCError):
        name = type(exc).__name__.removesuffix("Error")
        msg = getattr(exc, "message", "") or str(exc)
        return TgcError("telegram", f"Telegram refused: {name} ({msg})"[:290])
    if isinstance(exc, (ConnectionError, OSError)):
        return TgcError("network", "Could not reach Telegram.")
    return TgcError("error", f"{type(exc).__name__}: {exc}"[:290])


def run(db: Session, acc: TgcAccount, fn: Callable[[Any], Awaitable[Any]], *,
        need_auth: bool = True, timeout: int = CALL_TIMEOUT) -> Any:
    """Open the account, `await fn(client)`, close it — under the account's
    lock, on a fresh event loop. Saves the (possibly migrated) session and
    the peer cache, sealed with the person's vault key. The caller commits.

    Nothing here opens without the person's LOCK open (`tg_vault.key_for` —
    `locked` / `vault_none` otherwise): the session and the peer cache are
    sealed with their own key, never the server's (2026-12-19)."""
    from app.services import tg_vault
    dk = tg_vault.key_for(db, acc.profile_key)
    api_id, api_hash = _creds(db)
    session_str, legacy = tg_vault.open_session(db, acc, dk)
    entities = tg_vault.open_entities(acc, dk)

    async def main():
        client = _client(session_str or "", entities, api_id, api_hash)
        await client.connect()
        try:
            if need_auth and not await client.is_user_authorized():
                raise TgcError("session_revoked", "The Telegram session is no longer signed in; connect again.")
            out = await fn(client)
            return out, client.session.save(), _harvest(client, entities)
        finally:
            try:
                await client.disconnect()
            except Exception:
                pass

    async def bounded():
        return await asyncio.wait_for(main(), timeout)

    with _lock(acc.id):
        try:
            out, new_session, ents = asyncio.run(bounded())
        except BaseException as exc:  # noqa: BLE001 — every failure becomes a refusal
            if isinstance(exc, (KeyboardInterrupt, SystemExit)):
                raise
            err = _map_error(exc)
            if err.code == "session_revoked" and acc.status == "connected":
                acc.status = "revoked"
            acc.last_error = f"{err.code}: {err.message}"[:300]
            raise err from exc
    if new_session and (legacy or new_session != session_str):
        acc.session_sealed = tg_vault.seal(dk, new_session.encode("utf-8"))
    acc.entities = tg_vault.seal_entities(ents, dk)
    acc.last_used_at = datetime.now(timezone.utc)
    return out


# ── the account row ──────────────────────────────────────────────────────────

def account(db: Session, profile_key: str) -> Optional[TgcAccount]:
    return db.query(TgcAccount).filter(TgcAccount.profile_key == profile_key).first()


def connected(db: Session, profile_key: str) -> TgcAccount:
    acc = account(db, profile_key)
    if acc is None or acc.status not in ("connected", "revoked"):
        raise TgcError("not_connected", "No Telegram account is connected for this IMS profile. "
                       "Connect one on the «Telegram → Claude» page of the IMS.")
    if acc.status == "revoked":
        raise TgcError("session_revoked", "The Telegram session was ended; connect the account again "
                       "on the «Telegram → Claude» page of the IMS.")
    return acc


def excluded_ids(db: Session, profile_key: str) -> set[int]:
    return {int(r[0]) for r in db.query(TgcExcludedChat.peer_id)
            .filter(TgcExcludedChat.profile_key == profile_key)}


def mask_phone(phone: Optional[str]) -> Optional[str]:
    d = re.sub(r"\D", "", phone or "")
    if len(d) < 6:
        return None
    return f"+{d[:3]} ••• ••• {d[-4:-2]} {d[-2:]}"


def norm_phone(raw: str) -> str:
    d = re.sub(r"\D", "", raw or "")
    if not 8 <= len(d) <= 15:
        raise TgcError("phone_invalid", "Enter the phone number in international form, e.g. +998 90 123 45 67.")
    return "+" + d


def view(db: Session, acc: Optional[TgcAccount]) -> dict:
    """The account as the page shows it — never the session or the phone."""
    if acc is None:
        return {"status": "none"}
    return {
        "status": acc.status,
        "phone": acc.phone_masked,
        "tg_user_id": acc.tg_user_id,
        "username": acc.tg_username,
        "name": acc.tg_name,
        "allow_write": bool(acc.allow_write),
        "connected_at": acc.connected_at.isoformat() if acc.connected_at else None,
        "last_used_at": acc.last_used_at.isoformat() if acc.last_used_at else None,
        "last_error": acc.last_error if acc.status != "connected" else None,
        "code_sent_at": acc.code_sent_at.isoformat() if acc.code_sent_at else None,
    }


# ── login: phone → code → (2FA password) ─────────────────────────────────────

def _code_kind(sent) -> str:
    t = type(getattr(sent, "type", None)).__name__
    return {"SentCodeTypeApp": "app", "SentCodeTypeSms": "sms", "SentCodeTypeCall": "call",
            "SentCodeTypeFlashCall": "call", "SentCodeTypeMissedCall": "call",
            "SentCodeTypeFragmentSms": "fragment", "SentCodeTypeEmailCode": "email",
            "SentCodeTypeSetUpEmailRequired": "email_setup"}.get(t, "other")


def start_login(db: Session, profile_key: str, phone_raw: str) -> dict:
    """Ask Telegram to send a login code. Replaces a login already under way;
    refuses while an account is connected (disconnect first)."""
    from telethon import errors as E
    from app.services import tg_vault
    from app.web_auth import seal_password
    phone = norm_phone(phone_raw)
    tg_vault.key_for(db, profile_key)     # a login needs the lock open — refuse before any row changes
    acc = account(db, profile_key)
    if acc is not None and acc.status == "connected":
        raise TgcError("already_connected", "A Telegram account is already connected; disconnect it first.")
    if acc is None:
        acc = TgcAccount(profile_key=profile_key, status="pending_code")
        db.add(acc)
        db.flush()
    acc.session_sealed = None
    acc.entities = None
    acc.status = "pending_code"

    async def send(client):
        try:
            return await client.send_code_request(phone)
        except E.PhoneNumberInvalidError:
            raise TgcError("phone_invalid", "Telegram does not know this phone number.")
        except E.PhoneNumberBannedError:
            raise TgcError("phone_banned", "Telegram has banned this phone number.")
        except E.PhoneNumberFloodError:
            raise TgcError("flood", "Too many login attempts for this number; Telegram asks to wait.")

    sent = run(db, acc, send, need_auth=False, timeout=30)
    kind = _code_kind(sent)
    if kind == "email_setup":
        raise TgcError("email_required", "Telegram wants a login e-mail set up for this account first "
                       "(open Telegram → Settings → Privacy → Login e-mail).")
    acc.phone_sealed = seal_password(phone)
    acc.phone_code_hash = sent.phone_code_hash
    acc.code_sent_at = datetime.now(timezone.utc)
    acc.phone_masked = mask_phone(phone)
    acc.last_error = None
    return {"kind": kind, "length": getattr(getattr(sent, "type", None), "length", None)}


def _pending(db: Session, profile_key: str, want: str) -> TgcAccount:
    acc = account(db, profile_key)
    if acc is None or acc.status != want:
        raise TgcError("no_login", "No login is under way; start again with the phone number.")
    if want == "pending_code" and acc.code_sent_at and \
            (datetime.now(timezone.utc) - acc.code_sent_at).total_seconds() > CODE_TTL:
        raise TgcError("code_expired", "The code has expired; send a new one.")
    return acc


async def _finish(client, acc: TgcAccount) -> None:
    from telethon.utils import get_display_name
    me = await client.get_me()
    acc.tg_user_id = me.id
    acc.tg_username = me.username
    acc.tg_name = (get_display_name(me) or "")[:200]
    if me.phone:
        acc.phone_masked = mask_phone(me.phone)


def _connected_now(acc: TgcAccount) -> None:
    acc.status = "connected"
    acc.connected_at = datetime.now(timezone.utc)
    acc.phone_sealed = None
    acc.phone_code_hash = None
    acc.code_sent_at = None
    acc.allow_write = False          # every new connection starts READ-ONLY
    acc.last_error = None


def submit_code(db: Session, profile_key: str, code: str) -> dict:
    from telethon import errors as E
    from app.web_auth import open_password
    acc = _pending(db, profile_key, "pending_code")
    phone = open_password(acc.phone_sealed) if acc.phone_sealed else None
    code = re.sub(r"\D", "", code or "")
    if not phone or not acc.phone_code_hash:
        raise TgcError("no_login", "No login is under way; start again with the phone number.")
    if not 4 <= len(code) <= 8:
        raise TgcError("code_invalid", "Enter the code Telegram sent.")
    result: dict = {}

    async def sign(client):
        try:
            await client.sign_in(phone=phone, code=code, phone_code_hash=acc.phone_code_hash)
        except E.SessionPasswordNeededError:
            from telethon import functions
            pwd = await client(functions.account.GetPasswordRequest())
            result["next"] = "password"
            result["hint"] = getattr(pwd, "hint", None)
            return
        except (E.PhoneCodeInvalidError, E.PhoneCodeEmptyError):
            raise TgcError("code_invalid", "The code is not right.")
        except E.PhoneCodeExpiredError:
            raise TgcError("code_expired", "The code has expired; send a new one.")
        await _finish(client, acc)
        result["next"] = "done"

    run(db, acc, sign, need_auth=False, timeout=30)
    if result.get("next") == "password":
        acc.status = "pending_password"
    else:
        _connected_now(acc)
    return result


def submit_password(db: Session, profile_key: str, password: str) -> dict:
    from telethon import errors as E
    acc = _pending(db, profile_key, "pending_password")
    if not password:
        raise TgcError("password_invalid", "Enter the account's two-step verification password.")

    async def sign(client):
        try:
            await client.sign_in(password=password)
        except E.PasswordHashInvalidError:
            raise TgcError("password_invalid", "The password is not right.")
        await _finish(client, acc)

    run(db, acc, sign, need_auth=False, timeout=30)
    _connected_now(acc)
    return {"next": "done"}


def cancel_login(db: Session, profile_key: str) -> None:
    acc = account(db, profile_key)
    if acc is not None and acc.status in ("pending_code", "pending_password"):
        db.delete(acc)


def disconnect(db: Session, profile_key: str) -> bool:
    """Log the session out AT TELEGRAM (it leaves the account's «Devices»),
    then forget it. A session Telegram already ended is simply forgotten.
    Returns whether Telegram confirmed the log-out."""
    acc = account(db, profile_key)
    if acc is None:
        return False
    told = False
    if acc.session_sealed and acc.status in ("connected", "pending_password"):
        async def out(client):
            return await client.log_out()
        try:
            told = bool(run(db, acc, out, need_auth=False, timeout=20))
        except TgcError as exc:
            log.info("tgc: log-out of %s not confirmed (%s)", profile_key, exc.code)
    db.delete(acc)
    return told
