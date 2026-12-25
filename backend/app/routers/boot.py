"""THE door for client-side failure reports, forwarded to the support Telegram
chat (or every admin when no support chat is configured).

Two kinds, one delivery path — never add a third endpoint for a fourth kind:

  * /api/boot-report  — the app never started. Posted by the recovery screen in
    frontend/index.html when the user presses "Report the problem".
    Intentionally UNAUTHENTICATED: the whole point is that it works when the
    app failed to boot and the user may not be logged in.
  * /api/crash-report — the app started and then a render threw. Posted
    automatically by the ErrorBoundary, with no user involvement. The same
    door carries `kind="recovered"`: a DOM desync utils/domGuard.js absorbed
    before it could reach a boundary at all — `kind="camera"`: the proof
    camera page landing on a failure screen, with what the device measured
    about why (services/camera_report.py lays that one out) — and
    `kind="stall"`: the app standing on its full-screen loader too long, with
    what it was waiting on, set beside the server's own record of that moment
    (services/stall_report.py + services/perf_watch.py).

Both are throttled and size-capped so neither can be turned into a spam relay,
and the automatic ones are de-duplicated by fingerprint as well: one crash that
hits forty people on a shift is one message, not forty. The Android app's
reports come through /api/boot-report by themselves, so they are folded there.
"""
import hashlib
import html
import logging
import threading
import time
from collections import deque
from datetime import datetime
from typing import Optional
from zoneinfo import ZoneInfo

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import TelegramUser
from app.routers.auth import _validate_init_data
from app.services import camera_report, perf_watch, stall_report
from app.telegram_bot import bot, _admin_ids

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["boot"])

# In-memory global throttle (per Passenger worker). Boot failures are rare, so a
# low ceiling is plenty and keeps the unauthenticated endpoint from being abused.
_RECENT: deque[float] = deque(maxlen=64)
_MAX_PER_MIN = 20


class BootReport(BaseModel):
    stage: str = Field("", max_length=200)
    ua: str = Field("", max_length=500)
    details: str = Field("", max_length=3500)
    initData: str = Field("", max_length=4096)


def _recipients() -> list[int]:
    """Support chat from settings.support_chat_id (comma-separated), or every
    admin if that's unset — so reports always land somewhere out of the box."""
    raw = (settings.support_chat_id or "").strip()
    if raw:
        out: list[int] = []
        for part in raw.replace(" ", "").split(","):
            try:
                out.append(int(part))
            except ValueError:
                pass
        if out:
            return out
    try:
        return list(_admin_ids())
    except Exception:
        return []


# The Android app reports by itself, and a phone short of memory stops the page
# engine again and again (25 Dec 2026: a run of identical DMs in one minute).
# The same failure from the same phone model within an hour is ONE message, its
# count edited in place. Other stages are a person pressing «Report»: never folded.
_ANDROID_STAGE = "Android app"
_BOOT_WINDOW_S = 3600
_BOOT_EDIT_EVERY_S = 10     # Telegram limits edits; the log keeps every report
_BOOT_SEEN: dict[tuple, dict] = {}
_BOOT_LOCK = threading.Lock()


def _android_key(body: BootReport) -> Optional[tuple]:
    """Stage + device + what failed. FailureReport.java writes those as the first
    two blocks of `details`; a third holds what changes each time (memory, page)."""
    if not body.stage.startswith(_ANDROID_STAGE):
        return None
    return (body.stage, *body.details.split("\n\n")[:2])


def _show_repeats(seen: dict) -> None:
    last = datetime.now(ZoneInfo("Asia/Tashkent")).strftime("%H:%M")
    text = f"{seen['text']}\n\nRepeated {seen['count']}× on this phone model · last at {last}"
    for chat_id, message_id in seen["messages"]:
        try:
            bot.edit_message_text(text, chat_id=chat_id, message_id=message_id, parse_mode="HTML")
        except Exception as e:
            logger.warning("boot-report edit in %s failed: %s", chat_id, e)


@router.post("/boot-report")
def boot_report(body: BootReport):
    key = _android_key(body)
    if key is None:
        _send_boot(body)
        return {"ok": True}
    now = time.time()
    with _BOOT_LOCK:
        for k in [k for k, v in _BOOT_SEEN.items() if now - v["sent"] >= _BOOT_WINDOW_S]:
            del _BOOT_SEEN[k]
        seen = _BOOT_SEEN.get(key)
        edit = False
        if seen is None:
            mine = _BOOT_SEEN[key] = {"sent": now, "count": 0, "edited": 0.0, "text": "", "messages": []}
        else:
            seen["count"] += 1
            edit = bool(seen["messages"]) and now - seen["edited"] >= _BOOT_EDIT_EVERY_S
            if edit:
                seen["edited"] = now
    # Folded before the throttle, so one looping phone cannot use up everybody's
    # allowance; and answered 200, or the phone would send it again at next start.
    if seen is not None:
        logger.warning("[CLIENT-BOOT] repeat %s | %s", seen["count"], body.details)
        if edit:
            _show_repeats(seen)
        return {"ok": True, "repeats": seen["count"]}
    try:
        mine["text"], mine["messages"] = _send_boot(body)
    except Exception:
        with _BOOT_LOCK:            # nobody was told: the phone's retry must get through
            _BOOT_SEEN.pop(key, None)
        raise
    if mine["count"]:               # repeats that arrived while it was being sent
        _show_repeats(mine)
    return {"ok": True}


def _send_boot(body: BootReport) -> tuple[str, list[tuple[int, int]]]:
    """DM one report; the text and the (chat, message) ids it went out as."""
    now = time.time()
    while _RECENT and now - _RECENT[0] > 60:
        _RECENT.popleft()
    if len(_RECENT) >= _MAX_PER_MIN:
        raise HTTPException(status_code=429, detail="Too many reports")
    _RECENT.append(now)
    logger.warning("[CLIENT-BOOT] %s | %s | %s", body.stage, body.ua, body.details)

    # Best-effort attribution — a valid initData names the reporter, but it's
    # never required (the app may have failed before the user ever logged in).
    who = "unknown user"
    parsed = _validate_init_data(body.initData) if body.initData else None
    if parsed and isinstance(parsed.get("user"), dict):
        u = parsed["user"]
        name = " ".join(x for x in [u.get("first_name"), u.get("last_name")] if x).strip()
        uname = f" @{u['username']}" if u.get("username") else ""
        who = f"{name or 'user'}{uname} (id {u.get('id')})"

    text = (
        "⚠️ <b>Boot failure report</b>\n"
        f"From: {html.escape(who)}\n"
        f"Stage: {html.escape(body.stage or '?')}\n\n"
        f"<pre>{html.escape(body.details or '(no details)')}</pre>"
    )

    recipients = _recipients()
    if not recipients:
        logger.warning("boot-report: no support chat and no admins to notify")
        raise HTTPException(status_code=503, detail="No support channel configured")

    sent = []
    for chat_id in recipients:
        try:
            m = bot.send_message(chat_id, text, parse_mode="HTML")
            sent.append((chat_id, m.message_id))
        except Exception as e:  # a blocked/unstarted chat must not fail the others
            logger.warning("boot-report send to %s failed: %s", chat_id, e)

    if not sent:
        raise HTTPException(status_code=502, detail="Could not deliver report")
    return text, sent


# ── Runtime crashes ─────────────────────────────────────────────────────────
# A render-time exception is caught by the webapp's ErrorBoundary, which shows a
# calm recovery card instead of a white page. That card used to be the ONLY
# record of the failure: nobody was told, so a crash reached us only if a user
# thought to screenshot it — which is exactly how the "422 detail rendered as a
# React child" bug surfaced, days late and with a minified stack for evidence.
# The boundary now posts here on every catch, so the report arrives before the
# complaint does.
#
# Unlike /boot-report this path is NOT in security._EXEMPT_PATHS, so the global
# guard has already proved the caller is a genuine WebView or a live web
# session. Attribution on top of that is best-effort ON PURPOSE: the crashes
# that matter most are the ones on the way IN, before any token exists.

_CRASH_RECENT: deque[float] = deque(maxlen=64)
_CRASH_MAX_PER_MIN = 10
# One message per distinct crash per hour. A crash in a shared component fires
# for everyone who opens that page, and forty identical DMs would train whoever
# reads them to ignore the next one.
_CRASH_WINDOW_S = 3600
_CRASH_SEEN: dict[str, dict] = {}
_CRASH_SEEN_MAX = 500


class CrashReport(BaseModel):
    message: str = Field("", max_length=500)
    stack: str = Field("", max_length=3000)
    component: str = Field("", max_length=2000)   # React component stack
    url: str = Field("", max_length=500)
    version: str = Field("", max_length=40)
    ua: str = Field("", max_length=500)
    # "crash" — a render threw and the boundary caught it, the page is gone.
    # "recovered" — utils/domGuard.js caught a DOM the app no longer recognised
    # (a translator or add-on had moved React's nodes) and kept the page alive.
    # The two are told apart HERE and nowhere else: a recovery announced as a
    # crash costs somebody a morning chasing a page that never broke, and a
    # recovery announced as nothing at all is a guard nobody can see firing.
    # "camera" — the proof camera page (/proof/camera) landed on a failure
    # screen; `camera` below carries what the device measured about why.
    # Optional and defaulted, so a tab still open on an older bundle is unmoved.
    kind: str = Field("crash", max_length=20)
    # kind="camera" only. Built by frontend/src/utils/cameraDiag.js, laid out by
    # services/camera_report.py. A dict, not a model: it is one client's
    # measurements, and every reader of it tolerates any shape.
    camera: Optional[dict] = None
    # kind="stall" only. Built by frontend/src/utils/stallReport.js, laid out by
    # services/stall_report.py — the same any-shape contract as `camera`.
    stall: Optional[dict] = None


def _crash_who(db: Session, request: Request) -> str:
    """Name the reporter if the request carries a readable session, never fail.

    Everything here is optional: a crash before login has no token, and a
    report that says "not signed in" is worth incomparably more than no report.
    """
    header = request.headers.get("Authorization") or ""
    token = header[7:].strip() if header[:7].lower() == "bearer " else ""
    if not token:
        return "not signed in"
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except Exception:
        return "unreadable session"
    tid = payload.get("sub")
    role = payload.get("role") or "?"
    name = ""
    try:
        user = db.query(TelegramUser).filter_by(telegram_id=int(tid)).first()
        if user:
            name = (user.full_name or user.tg_name or "").strip()
            if user.username:
                name = f"{name} @{user.username}".strip()
    except Exception:
        pass
    return f"{name or 'user'} (id {tid}) · {role}"


def _fingerprint(body: CrashReport) -> str:
    """What makes two reports THE SAME crash: the message, the innermost frame
    of the component stack (which names the failing component), and the page.
    Deliberately not the whole stack — minified frame ids differ between builds,
    so including them would defeat the de-duplication on the next deploy."""
    where = ""
    for line in (body.component or "").strip().splitlines():
        if line.strip():
            where = line.strip()
            break
    path = (body.url or "").split("?")[0]
    raw = "|".join([body.message.strip(), where, path])
    return hashlib.sha1(raw.encode("utf-8", "replace")).hexdigest()


@router.post("/crash-report")
def crash_report(body: CrashReport, request: Request, db: Session = Depends(get_db)):
    who = _crash_who(db, request)
    path = (body.url or "?").split("?")[0]
    camera = body.kind == "camera"
    stall = body.kind == "stall"
    # The server's own record of the window the client waited through, taken
    # NOW — the ledger is bounded, and the wait has only just ended.
    server_events: list[dict] = []
    if stall:
        try:
            total = (body.stall or {}).get("total_ms")
            secs = float(total) / 1000 if isinstance(total, (int, float)) else 60.0
            server_events = perf_watch.around(min(max(secs, 5.0), 600.0))
        except Exception:
            server_events = []

    # The log line lands regardless of throttling, de-duplication or whether
    # Telegram is reachable — it is the record that survives.
    if stall:
        logger.warning(
            "[CLIENT-STALL] %s | v%s | %s | %s | %s\n%s",
            who, body.version or "?", path, body.message or "(no message)",
            body.ua or "(no UA)", stall_report.log_json(body.stall),
        )
    elif camera:
        logger.error(
            "[CLIENT-CAMERA] %s | v%s | %s | %s | %s\n%s",
            who, body.version or "?", path, body.message or "(no message)",
            body.ua or "(no UA)", camera_report.log_json(body.camera),
        )
    else:
        logger.error(
            "[CLIENT-%s] %s | v%s | %s | %s | %s\n%s\n%s",
            "RECOVERED" if body.kind == "recovered" else "CRASH",
            who, body.version or "?", path, body.message or "(no message)",
            body.ua or "(no UA)",
            (body.stack or "").strip(), (body.component or "").strip(),
        )

    now = time.time()
    fp = (camera_report.fingerprint(body.camera, who) if camera
          else stall_report.fingerprint(body.stall, server_events) if stall
          else _fingerprint(body))
    seen = _CRASH_SEEN.get(fp)
    if seen and now - seen["sent"] < _CRASH_WINDOW_S:
        seen["count"] += 1
        return {"ok": True, "reported": False, "repeats": seen["count"]}
    repeats = seen["count"] if seen else 0
    if len(_CRASH_SEEN) >= _CRASH_SEEN_MAX:      # keep the map bounded
        oldest = min(_CRASH_SEEN, key=lambda k: _CRASH_SEEN[k]["sent"])
        _CRASH_SEEN.pop(oldest, None)
    _CRASH_SEEN[fp] = {"sent": now, "count": 0}

    while _CRASH_RECENT and now - _CRASH_RECENT[0] > 60:
        _CRASH_RECENT.popleft()
    if len(_CRASH_RECENT) >= _CRASH_MAX_PER_MIN:
        return {"ok": True, "reported": False, "throttled": True}
    _CRASH_RECENT.append(now)

    if stall:
        # A wait, not a crash: what the app was waiting on, beside what the
        # server recorded in the same window.
        text = stall_report.message(body.stall, who=who, version=body.version,
                                    ua=body.ua, repeats=repeats,
                                    server_events=server_events)
    elif camera:
        # Not a stack: what the device measured about a camera that failed, laid
        # out as a diagnosis with its evidence under it.
        text = camera_report.message(body.camera, who=who, version=body.version,
                                     ua=body.ua, repeats=repeats)
    else:
        # The first lines of the component stack name the failing component and
        # the chunk it came from — that is what identifies the PAGE in a
        # minified build, so it is the part worth carrying into the message.
        where = "\n".join((body.component or "").strip().splitlines()[:6]) or "(no component stack)"
        recovered = body.kind == "recovered"
        lines = [
            ("🩹 <b>DOM desync recovered</b>" if recovered else "🐞 <b>App crash</b>")
            + (f" · v{html.escape(body.version)}" if body.version else ""),
            f"Who: {html.escape(who)}",
            f"Page: {html.escape(path or '?')}",
        ]
        # Which browser/WebView it happened in is most of the diagnosis for
        # anything that goes wrong in the DOM, and it was the one field
        # collected and never printed. Trimmed: the DM is read on a phone.
        if body.ua:
            lines.append(f"Device: {html.escape(body.ua[:140])}")
        if recovered:
            lines.append("The page kept running — nobody saw an error screen.")
        if repeats:
            lines.append(f"Also seen {repeats}× in the previous hour")
        text = "\n".join(lines) + (
            f"\n\n<pre>{html.escape(body.message or '(no message)')}</pre>"
            f"\n<pre>{html.escape(where)}</pre>"
        )

    delivered = 0
    for chat_id in _recipients():
        try:
            bot.send_message(chat_id, text, parse_mode="HTML")
            delivered += 1
        except Exception as e:
            logger.warning("crash-report send to %s failed: %s", chat_id, e)
    # Never raise: the caller is an app that has ALREADY failed once, and a
    # rejected report would only give its error handler something else to trip
    # over. The log line above is the guaranteed record.
    return {"ok": True, "reported": bool(delivered)}
