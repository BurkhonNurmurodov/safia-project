"""THE client for the Technologists module's calls API — a leader calls a technologist.

The Technologists module («Safia DNA», its owner's documents CALLS_API.md and
CALLS_API_OPENAPI.md, 2026-12-22; docs/technologists.md «Texnolog chaqirish»)
takes ONE request per call and does the rest itself: it picks the cell's
technologist who works the requester's shift (never us — «Your system never
picks the technologist»), tells them in its app and its Telegram bot, and
reports each change back. Its bot never writes to the requester: telling the
leader is OURS.

    GET  /calls/form                    directions, shifts, the shift on now, photo limits (public)
    GET  /calls/cells                   every cell it knows (public)
    GET  /calls/cells/{code}            one cell and its products (public, never cached)
    POST /calls/api                     the call (X-Api-Key, calls:create · calls:urgent)
    POST /calls/{token}/photos          up to 5 photos within an hour (the token is the permission)
    GET  /calls/{token}/photos/{id}     a photo back
    GET  /calls/api/{external_id}       how it is going (calls:read; at most once a minute)
    POST <our callback URL>             each change (X-Callback-Secret) — routers/tech_call.py

Rules this module keeps (the owner's):
- **A row before the send.** `external_id` = «IMS-<row id>»; a timeout, a
  network error or a 5xx is retried with the SAME id (10 s, 60 s,
  then every 5 min, by the minute job — nine tries, about half an hour) and the module never makes a second call.
  401 · 403 · 404 · 422 are never sent again unchanged.
- **The newest change wins.** A callback older than the one applied is
  dropped; the same event twice changes nothing and DMs nobody.
- **Two servers, two keys** — test (the owner's development server) and
  production; each call remembers the server it went to and is followed there.
  The addresses are FIXED (they decide where the key goes); a local mock only
  on localhost with a port (`TECH_CALLS_BASE`, the learn rule).
- Keys and callback secrets are stored SEALED and shown to the card's admins
  (the Tasker ruling, 2026-11-12); never logged.
- **Cell codes**: the module's list drops the leading zero our codes carry
  (811 vs 0811, the same Excel loss the technologists' sheet had). A code is
  sent as the module spells it — matched exactly, else without leading zeros
  when exactly ONE of its cells answers; a cell it does not know cannot be
  called (its leaders would only get a 404).
- Callers (the operator, 2026-12-22): cell LEADERS of the Uchtepa plant, for
  their own cells. Almaty is out — the module takes Uzbek phones only. The
  page's admins (`page.admin.tech-call`) may call for any Uchtepa cell — the
  owner's checklist is run from our form. The test world never sends.
"""
from __future__ import annotations

import hmac
import json
import logging
import os
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Any, Optional
from urllib.parse import quote

import httpx
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import Cell, Factory, Manager, RoleProfile, TechCall, TelegramUser
from app.services.tasker import clean_token, token_problem
from app.services.verifix import TZ, _get, _put

log = logging.getLogger(__name__)

PAGE = "tech-call"
SERVERS = {
    "test": "https://dna-api.jtrent77.fyi/api/v1",
    "prod": "https://dna.safiacorporate.uz/api/v1/tech",
}
ENV_BASE = "TECH_CALLS_BASE"
_LOCAL = re.compile(r"https?://(localhost|127\.0\.0\.1):\d{2,5}")
CALLBACK_PATH = "/api/ext/tech-calls/v1/callback"
PLANTS = ("Uchtepa",)

K_ENV = "tech_calls_env"
K_KEY = "tech_calls_key_{env}"          # SEALED
K_SECRET = "tech_calls_secret_{env}"    # SEALED — the module's callback secret
K_LAST_TEST = "tech_calls_last_test"

TIMEOUT = httpx.Timeout(15.0, connect=5.0)
RETRY_AFTER = (10, 60, 300)             # after try 1, 2, then every 300 s (the minute job sends)
FAIL_TTL = 60                           # a failed read is not asked again for a minute
REFUSED = ("no_key", "forbidden", "not_found", "invalid")
MAX_TRIES = 9                           # 10 s, 60 s, then 5 min — about half an hour
PHOTO_WINDOW = timedelta(hours=1)
PHOTO_SIDE = 1600                       # the owner: «the longest side at about 1600 px is plenty»
POLL_EVERY = timedelta(minutes=1)       # the module's limit, when no callback comes
POLL_SAFETY = timedelta(minutes=10)     # the safety net beside callbacks
POLL_FOR = timedelta(days=14)
FAIL_CODES = {401: "no_key", 403: "forbidden", 404: "not_found", 409: "too_late",
              413: "too_big", 415: "bad_type", 422: "invalid"}


class CallError(Exception):
    def __init__(self, code: str, message: str = "", status: Optional[int] = None):
        super().__init__(message or code)
        self.code, self.message, self.status = code, message, status


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ── the stored connection ────────────────────────────────────────────────────

def base(env: str) -> str:
    local = (os.environ.get(ENV_BASE) or "").strip().rstrip("/")
    return local if _LOCAL.fullmatch(local) else SERVERS[env]


def active_env(db: Session) -> str:
    env = _get(db, K_ENV)
    return env if env in SERVERS else "test"


def _secret(db: Session, key: str) -> Optional[str]:
    from app.web_auth import open_password
    sealed = _get(db, key)
    return open_password(sealed) if sealed else None


def api_key(db: Session, env: str) -> Optional[str]:
    return _secret(db, K_KEY.format(env=env))


def callback_secret(db: Session, env: str) -> Optional[str]:
    return _secret(db, K_SECRET.format(env=env))


def callback_url() -> str:
    from app.config import settings as cfg
    return cfg.webapp_url.rstrip("/") + CALLBACK_PATH


def connected(db: Session) -> bool:
    return bool(api_key(db, active_env(db)))


def open_to(db: Session, payload: dict) -> bool:
    """May this viewer call now? Leaders only through PRODUCTION — on the
    owner's test server (no technologist on any cell) only the page's admins
    call, to run the owner's checklist; a leader's real call never lands there."""
    env = active_env(db)
    return bool(api_key(db, env)) and (env == "prod" or is_manager(db, payload))


def config(db: Session) -> dict:
    raw = _get(db, K_LAST_TEST)
    try:
        test = json.loads(raw) if raw else None
    except ValueError:
        test = None
    return {
        "env": active_env(db),
        "servers": {e: base(e) for e in SERVERS},
        "keys": {e: api_key(db, e) or "" for e in SERVERS},
        "secrets": {e: callback_secret(db, e) or "" for e in SERVERS},
        "callback_url": callback_url(),
        "last_test": test,
    }


def _clean(v: str, what: str) -> str:
    v = clean_token(v)
    problem = token_problem(v)
    if problem:
        raise ValueError(problem.replace("token", what))
    return v


def save(db: Session, *, env: str, key: Optional[str], secret: Optional[str]) -> dict:
    """Store the server to use and that server's key and callback secret. A
    field sent empty clears it; one not sent (None) stays. Returns what changed
    — lengths, never values."""
    from app.web_auth import seal_password
    if env not in SERVERS:
        raise ValueError("unknown server")
    changed: dict[str, Any] = {}
    if active_env(db) != env:
        _put(db, K_ENV, env)
        changed["env"] = env
    for name, val, k in (("key", key, K_KEY), ("secret", secret, K_SECRET)):
        if val is None:
            continue
        slot = k.format(env=env)
        if not val.strip():
            if _get(db, slot):
                _put(db, slot, None)
                changed[name] = "cleared"
            continue
        val = _clean(val, name)
        if val != _secret(db, slot):
            _put(db, slot, seal_password(val))
            changed[name] = len(val)
    if changed:
        _put(db, K_LAST_TEST, None)
    db.commit()
    return changed


# ── HTTP ─────────────────────────────────────────────────────────────────────

def _message(res: httpx.Response) -> str:
    try:
        body = res.json()
    except ValueError:
        return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", res.text or "")).strip()[:300]
    d = body.get("detail") if isinstance(body, dict) else body
    if isinstance(d, list):   # a field-by-field 422: «problem: too short»
        return "; ".join(f"{(x.get('loc') or ['?'])[-1]}: {x.get('msg')}" for x in d if isinstance(x, dict))[:300]
    return (d if isinstance(d, str) else json.dumps(d, ensure_ascii=False))[:300]


def _call(method: str, env: str, path: str, *, key: Optional[str] = None, **kw) -> httpx.Response:
    headers = kw.pop("headers", {})
    if key:
        headers["X-Api-Key"] = key
    try:
        with httpx.Client(timeout=TIMEOUT, follow_redirects=False) as c:
            return c.request(method, base(env) + path, headers=headers, **kw)
    except httpx.TimeoutException as e:
        raise CallError("timeout", str(e)) from e
    except httpx.HTTPError as e:
        raise CallError("network", str(e)) from e


def _json(res: httpx.Response) -> Any:
    if res.status_code >= 400:
        raise CallError(FAIL_CODES.get(res.status_code, "unavailable" if res.status_code >= 500 else "http"),
                        _message(res), res.status_code)
    try:
        return res.json()
    except ValueError as e:
        raise CallError("bad_json", _message(res), res.status_code) from e


_cache: dict[tuple, tuple[float, Any]] = {}
_failed: dict[tuple, tuple[float, CallError]] = {}
_cache_lock = threading.Lock()


def _cached(key: tuple, ttl: float, load):
    """`load()` at most every `ttl` s; when it fails, the last value is served
    and the server is not asked again for FAIL_TTL s (an open page refetches
    every 20 s — a dead server must not hold every request for 15 s)."""
    now = time.monotonic()
    with _cache_lock:
        hit, bad = _cache.get(key), _failed.get(key)
    if hit and now - hit[0] < ttl:
        return hit[1]
    if bad and now - bad[0] < FAIL_TTL:
        if hit:
            return hit[1]
        raise bad[1]
    try:
        val = load()
    except CallError as e:
        with _cache_lock:
            _failed[key] = (time.monotonic(), e)
        if hit:
            return hit[1]
        raise
    with _cache_lock:
        _cache[key] = (time.monotonic(), val)
        _failed.pop(key, None)
    return val


def form(env: str) -> dict:
    """Directions, shifts, the shift on now and the photo limits. The answer is
    never kept past a clock mark (every 5 min): `current_shift` rides in it, and
    an hour-old one calls a technologist who has already gone home."""
    return _cached(("form", env), time.time() % 300, lambda: _json(_call("GET", env, "/calls/form")))


def their_codes(env: str) -> list[str]:
    return _cached(("cells", env), 600,
                   lambda: [str(c.get("code")) for c in _json(_call("GET", env, "/calls/cells"))
                            if isinstance(c, dict) and c.get("code")])


def match_code(ours: str, theirs: list[str]) -> Optional[str]:
    """The module's spelling of our cell code: exact, else the one cell whose
    code equals ours without leading zeros (811 ↔ 0811). None — unknown there."""
    if ours in theirs:
        return ours
    bare = ours.lstrip("0") or ours
    hits = [t for t in theirs if (t.lstrip("0") or t) == bare]
    return hits[0] if len(hits) == 1 else None


def products(env: str, code: str) -> list[dict]:
    """The products made at one of the module's cells — never cached (the owner)."""
    card = _json(_call("GET", env, f"/calls/cells/{quote(code, safe='')}"))
    out = []
    for p in (card.get("products") or []) if isinstance(card, dict) else []:
        if isinstance(p, dict) and (p.get("name_ru") or p.get("name_uz")):
            out.append({"code": p.get("code"), "name_ru": p.get("name_ru"),
                        "name_uz": p.get("name_uz"), "name_en": p.get("name_en")})
    return out


# ── who may call, for which cells ────────────────────────────────────────────

def plant_ids(db: Session) -> list[int]:
    wanted = {n.casefold() for n in PLANTS}
    return [f.id for f in db.query(Factory).filter(Factory.archived.is_(False)).all()
            if any((n or "").strip().casefold() in wanted
                   for n in (f.code, f.name_uz, f.name_uz_cyrl, f.name_ru, f.name_en))]


def is_manager(db: Session, payload: dict) -> bool:
    from app.capabilities import page_admin
    return page_admin(db, payload, PAGE)


def callable_cells(db: Session, payload: dict) -> list[tuple[Cell, Optional[int]]]:
    """(cell, its unit's shift) a viewer may call to: a leader's own live cells
    in the Uchtepa plant; a page admin's — every live Uchtepa cell with a leader."""
    from app.identity import viewer_leader_profile_id
    from app.services import cell_archive
    q = (db.query(Cell, Manager.shift).join(Manager, Manager.id == Cell.manager_id)
         .filter(Cell.verifix_code.isnot(None), cell_archive.alive_clause(),
                 Manager.factory_id.in_(plant_ids(db) or [-1])))
    if is_manager(db, payload):
        q = q.filter(Cell.leader_id.isnot(None))
    else:
        pid = viewer_leader_profile_id(db, payload) if payload.get("role") == "leader" else None
        if not pid:
            return []
        q = q.filter(Cell.leader_id == pid)
    return q.order_by(Cell.verifix_code).all()


def requester(db: Session, payload: dict) -> dict:
    """The caller as the module wants them: full name and a phone — the phone
    of their last call, else their Telegram account's."""
    from app.identity import parse_profile_key, viewer_profile_key
    key = viewer_profile_key(db, payload) or f"account:{payload.get('sub')}"
    role, ref = parse_profile_key(key)
    name = None
    if ref and role in ("leader", "top-manager", "shift-manager", "admin"):
        rp = db.get(RoleProfile, ref)
        name = rp.name if rp else None
    acc = None
    try:
        acc = db.query(TelegramUser).filter_by(telegram_id=int(payload.get("sub"))).first()
    except (TypeError, ValueError):
        pass
    last = (db.query(TechCall.requester_phone).filter(TechCall.profile_key == key)
            .order_by(TechCall.id.desc()).limit(1).scalar())
    return {"key": key, "name": name or (acc.full_name if acc else "") or "",
            "phone": phone_text(last or (acc.phone if acc else "") or "")}


def norm_phone(raw: str) -> Optional[str]:
    """+998XXXXXXXXX, or None for anything that is not an Uzbek number."""
    d = re.sub(r"\D", "", raw or "")
    if len(d) == 9:
        d = "998" + d
    return f"+{d}" if len(d) == 12 and d.startswith("998") else None


def phone_text(raw: str) -> str:
    p = norm_phone(raw)
    return f"+998 {p[4:6]} {p[6:9]} {p[9:11]} {p[11:]}" if p else (raw or "")


# ── a call ───────────────────────────────────────────────────────────────────

def refused_code(c: TechCall) -> Optional[str]:
    """Why the module said no (one of REFUSED), None while it has not; «urgent» —
    the key is good, only urgent calls are not open to it."""
    code = (c.send_error or "").split(":", 1)[0]
    if c.send_state == "failed" and code == "forbidden" and "calls:urgent" in c.send_error:
        return "urgent"
    return code if c.send_state == "failed" and code in REFUSED else None


def out(c: TechCall) -> dict:
    """A call as the page draws it."""
    return {
        "id": c.id, "external_id": c.external_id, "cell_id": c.cell_id, "cell_code": c.cell_code,
        "direction": c.direction, "direction_names": c.direction_names or {},
        "shift_number": c.shift_number, "problem": c.problem, "product": c.product, "urgent": c.urgent,
        "requester_name": c.requester_name, "requester_phone": phone_text(c.requester_phone),
        "send_state": c.send_state, "send_error": c.send_error,
        "refused": refused_code(c),
        "status": c.status, "technologist": c.technologist, "offered": c.offered,
        "note": c.note, "note_by": c.note_by,
        "status_url": c.status_url, "photo_ids": c.photo_ids or [],
        "photos_open": bool(c.token) and c.sent_at is not None and _now() - c.sent_at < PHOTO_WINDOW,
        "photos_until": (c.sent_at + PHOTO_WINDOW).isoformat() if c.sent_at else None,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "started_at": c.started_at.isoformat() if c.started_at else None,
        "completed_at": c.completed_at.isoformat() if c.completed_at else None,
    }


def create(db: Session, payload: dict, *, cell_id: int, direction: str, shift_number: int,
           problem: str, product: Optional[str], urgent: bool, phone: str) -> TechCall:
    """Write the call, then send it. Raises ValueError(code) for what the form
    must fix before anything is written."""
    from app import test_world
    if test_world.mode() == test_world.TEST:
        raise ValueError("test_world")
    env = active_env(db)
    if not open_to(db, payload):
        raise ValueError("not_connected")
    cell = next((c for c, _ in callable_cells(db, payload) if c.id == cell_id), None)
    if cell is None:
        raise ValueError("cell")
    sent_cell = match_code(cell.verifix_code, their_codes(env))
    if not sent_cell:
        raise ValueError("cell_unknown")
    names = next((d for d in form(env).get("directions") or [] if d.get("code") == direction), None)
    if not names:
        raise ValueError("direction")
    if shift_number not in (1, 2, 3):
        raise ValueError("shift")
    problem = (problem or "").strip()
    if not 3 <= len(problem) <= 2000:
        raise ValueError("problem")
    tel = norm_phone(phone)
    if not tel:
        raise ValueError("phone")
    who = requester(db, payload)
    if len(who["name"].strip()) < 2:
        raise ValueError("name")
    row = TechCall(env=env, profile_key=who["key"], cell_id=cell.id, cell_code=cell.verifix_code,
                   sent_cell=sent_cell, direction=direction,
                   direction_names={k: names.get(f"name_{k}") for k in ("ru", "uz", "en")},
                   shift_number=shift_number, problem=problem,
                   product=((product or "").strip()[:300] or None), urgent=bool(urgent),
                   requester_name=who["name"].strip()[:120], requester_phone=tel,
                   # The job's turn, should this request die mid-send (a deploy swap).
                   next_try_at=_now() + timedelta(seconds=60))
    db.add(row)
    db.flush()
    row.external_id = f"IMS-{row.id}"
    db.commit()
    send(db, row)
    return row


def _body(c: TechCall) -> dict:
    return {"external_id": c.external_id, "cell": c.sent_cell or c.cell_code, "direction": c.direction,
            "shift_number": c.shift_number, "problem": c.problem, "product": c.product,
            "urgent": c.urgent, "requester_name": c.requester_name, "requester_phone": c.requester_phone}


def send(db: Session, c: TechCall) -> None:
    """ONE attempt. 201 / 200 → sent; 4xx → failed, never resent unchanged; a
    timeout, a network error or a 5xx → the next try scheduled for the minute
    job, up to MAX_TRIES. The request that made the call makes only this one
    attempt, so the leader's browser never waits on retries."""
    key = api_key(db, c.env)
    c.tries += 1
    try:
        if not key:
            raise CallError("no_key")
        res = _call("POST", c.env, "/calls/api", key=key, json=_body(c))
        if res.status_code in (200, 201):
            data = res.json()
            c.send_state, c.send_error, c.next_try_at, c.sent_at = "sent", None, None, _now()
            _apply(c, data)
            db.commit()
            return
        if res.status_code < 500:
            c.send_state, c.next_try_at = "failed", None
            c.send_error = f"{FAIL_CODES.get(res.status_code, 'http')}: {_message(res)}"[:300]
            db.commit()
            log.warning("tech call %s refused (%s): %s", c.external_id, res.status_code, c.send_error)
            return
        c.send_error = f"unavailable: {res.status_code}"
    except CallError as e:
        if e.code == "no_key":
            c.send_state, c.send_error, c.next_try_at = "failed", "no_key", None
            db.commit()
            return
        c.send_error = f"{e.code}: {e.message}"[:300]
    except ValueError as e:      # a 2xx that is not JSON
        c.send_error = f"bad_json: {e}"[:300]
    if c.tries >= MAX_TRIES:
        c.send_state, c.next_try_at = "failed", None
        db.commit()
        _notify(db, c, "tech_call_failed")
        return
    step = RETRY_AFTER[min(c.tries - 1, len(RETRY_AFTER) - 1)]
    c.next_try_at = _now() + timedelta(seconds=step)
    db.commit()
    log.info("tech call %s: not sent yet (%s), next try in %s s", c.external_id, c.send_error, step)


def retry(db: Session, c: TechCall) -> None:
    """A failed or waiting call sent again — the SAME external_id."""
    if c.send_state == "sent":
        return
    c.send_state, c.send_error, c.tries = "pending", None, 0
    c.next_try_at = _now() + timedelta(seconds=60)
    db.commit()
    send(db, c)


# ── what the module answers: the newest change wins ─────────────────────────

def _ts(v) -> Optional[datetime]:
    if not v:
        return None
    try:
        d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def _tech(v) -> Optional[dict]:
    if not isinstance(v, dict) or not v.get("id"):
        return None
    return {"id": str(v["id"]), "given_name": v.get("given_name") or "", "family_name": v.get("family_name") or ""}


def _apply(c: TechCall, data: dict, *, said_at: Optional[datetime] = None) -> list[tuple[str, str]]:
    """Lay the module's view of the call over the row; return the events it
    makes, each with the note written WITH it («» for none) — the leader's DMs.

    A change that carries no note never erases the last one (an assignment
    always comes without): the note stays under the name of whoever wrote it.
    `said_at` — a callback's own time: any note in a callback was written with
    that change, so the same words twice are two replies. A poll repeats the
    latest note, so there only different words are new."""
    if not isinstance(data, dict):
        return []
    before_status, before_tech = c.status, (c.technologist or {}).get("id")
    if data.get("token"):
        c.token = str(data["token"])[:80]
    status = data.get("status")
    if status in ("todo", "in_progress", "done"):
        c.status = status
    if "technologist" in data:
        c.technologist = _tech(data.get("technologist"))
        c.offered = 0 if c.technologist else c.offered
    if isinstance(data.get("offered"), int):
        c.offered = data["offered"]
    after_tech = (c.technologist or {}).get("id")
    note = str(data.get("note") or "").strip()
    fresh = note if note and (said_at or note != c.note) else ""
    if fresh:
        c.note = fresh
        # A poll that finds a new person AND new words cannot say whose they are.
        who = c.technologist if c.technologist and (said_at or after_tech == before_tech) else {}
        c.note_by = {"given_name": who.get("given_name", ""), "family_name": who.get("family_name", ""),
                     "at": (said_at or _now()).isoformat()}
    for f in ("started_at", "completed_at"):
        if f in data:
            setattr(c, f, _ts(data.get(f)))
    if data.get("status_url"):
        c.status_url = str(data["status_url"])[:300]
    if isinstance(data.get("photo_ids"), list):
        c.photo_ids = [str(p) for p in data["photo_ids"]]
    if before_status is None:      # the first answer: the leader is on the page
        return []
    events = []
    if after_tech and after_tech != before_tech:
        events.append("tech_call_assigned" if not before_tech else "tech_call_reassigned")
    if c.status != before_status:
        if before_status == "done":
            events.append("tech_call_reopened")
        elif c.status == "in_progress":
            events.append("tech_call_started")
        elif c.status == "done":
            events.append("tech_call_done")
    if fresh and not events:
        events.append("tech_call_reply")
    # The words go with the last change of the batch, once.
    return [(e, fresh if i == len(events) - 1 else "") for i, e in enumerate(events)]


def on_callback(db: Session, given_secret: Optional[str], body: dict) -> tuple[int, list]:
    """The module's POST. (403, …) for a wrong secret; (200, events) once saved
    — even when the event is old or unknown (the module would otherwise keep
    retrying for a day)."""
    envs = [e for e in SERVERS
            if (s := callback_secret(db, e)) and given_secret
            and hmac.compare_digest(s.encode(), given_secret.encode())]
    if not envs:
        return 403, []
    ext = str(body.get("external_id") or "")
    c = (db.query(TechCall).filter(TechCall.external_id == ext, TechCall.env.in_(envs))
         .with_for_update().first())
    if c is None or (c.token and body.get("token") and str(body["token"]) != c.token):
        db.rollback()
        log.info("tech call callback for an unknown call %r", ext)
        return 200, []
    at = _ts(body.get("at")) or _now()
    if c.event_at and at <= c.event_at:
        db.rollback()
        return 200, []
    events = _apply(c, {k: body[k] for k in ("status", "technologist", "note", "token") if k in body}, said_at=at)
    if body.get("status") == "in_progress" and not c.started_at:
        c.started_at = at
    if body.get("status") == "done":
        c.completed_at = at
    c.event_at = at
    db.commit()
    return 200, [(c.id, *e) for e in events]


def poll(db: Session, c: TechCall) -> list[tuple[str, str]]:
    key = api_key(db, c.env)
    if not key:
        return []
    c.polled_at = _now()
    try:
        data = _json(_call("GET", c.env, f"/calls/api/{c.external_id}", key=key))
    except CallError as e:
        db.commit()
        log.info("tech call %s: poll failed (%s)", c.external_id, e.code)
        if e.code in ("timeout", "network", "unavailable"):
            raise      # the server is down: the tick stops polling for this minute
        return []
    events = _apply(c, data)
    if events:
        c.event_at = max(c.event_at or c.polled_at, c.polled_at)
    db.commit()
    return events


def tick() -> dict:
    """The minute's job: sends still owed, then the open calls due a poll."""
    from app.database import SessionLocal
    done = {"sent": 0, "polled": 0, "events": 0}
    db = SessionLocal()
    try:
        now = _now()
        due = (db.query(TechCall).filter(TechCall.send_state == "pending", TechCall.next_try_at <= now)
               .with_for_update(skip_locked=True).all())
        for c in due:
            send(db, c)
            done["sent"] += 1
        open_ = (db.query(TechCall).filter(TechCall.send_state == "sent",
                                           or_(TechCall.status.is_(None), TechCall.status != "done"),
                                           TechCall.created_at >= now - POLL_FOR).all())
        for c in open_:
            every = POLL_SAFETY if callback_secret(db, c.env) else POLL_EVERY
            if c.polled_at and now - c.polled_at < every - timedelta(seconds=5):
                continue
            try:
                events = poll(db, c)
            except CallError:
                break
            for e, note in events:
                _notify(db, c, e, note)
                done["events"] += 1
            done["polled"] += 1
    finally:
        db.close()
    return done


def _job() -> None:
    try:
        res = tick()
        if res["sent"] or res["events"]:
            log.info("tech calls: %s", res)
    except Exception:
        log.exception("tech calls: tick failed")


def register_jobs() -> None:
    """Every minute. Mirrored in passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler
        get_scheduler().add_job(_job, trigger=CronTrigger(minute="*", timezone=SCHEDULER_TZ),
                                id="tech-calls", replace_existing=True)
    except Exception:
        log.exception("tech calls: could not register the job")


# ── photos ───────────────────────────────────────────────────────────────────

def shrink(raw: bytes) -> bytes:
    """Any image Pillow opens → a JPEG, its longest side at most 1600 px. What
    is not an image is refused here, never sent."""
    from PIL import Image, ImageOps
    try:
        im = Image.open(BytesIO(raw))
        im = ImageOps.exif_transpose(im)
    except Exception as e:
        raise CallError("bad_type", str(e)) from e
    im.thumbnail((PHOTO_SIDE, PHOTO_SIDE))
    buf = BytesIO()
    im.convert("RGB").save(buf, "JPEG", quality=85, optimize=True)
    return buf.getvalue()


HEIC = (b"heic", b"heix", b"hevc", b"heim", b"heis", b"mif1", b"msf1")


def _part(raw: bytes, max_mb: float) -> tuple[bytes, str, str]:
    """(bytes, extension, type) to send. An iPhone's HEIC — which Pillow cannot
    open and the phone usually converts first — goes as it is: the module takes it."""
    if raw[4:8] == b"ftyp" and raw[8:12] in HEIC:
        if len(raw) > max_mb * 1024 * 1024:
            raise CallError("too_big")
        return raw, "heic", "image/heic"
    return shrink(raw), "jpg", "image/jpeg"


def add_photos(db: Session, c: TechCall, files: list[tuple[str, bytes]]) -> None:
    if not c.token or c.send_state != "sent":
        raise CallError("not_sent")
    if not c.sent_at or _now() - c.sent_at >= PHOTO_WINDOW:
        raise CallError("too_late")
    f = form(c.env)
    limit = int(f.get("max_photos") or 5)
    if len(c.photo_ids or []) + len(files) > limit:
        raise CallError("too_many")
    ready = [_part(b, float(f.get("max_photo_mb") or 3)) for _, b in files]
    parts = [("files", (f"photo{i + 1}.{x}", b, t)) for i, (b, x, t) in enumerate(ready)]
    data = _json(_call("POST", c.env, f"/calls/{c.token}/photos", files=parts))
    # The answer carries the whole call: a change it brings first is told here,
    # and the callback about it, older by then, is dropped like after a poll.
    events = _apply(c, data)
    if events:
        c.event_at = max(c.event_at or _now(), _now())
    db.commit()
    for e, note in events:
        _notify(db, c, e, note)


def photo(c: TechCall, photo_id: str) -> tuple[bytes, str]:
    if not c.token or photo_id not in (c.photo_ids or []):
        raise CallError("not_found")
    res = _call("GET", c.env, f"/calls/{c.token}/photos/{photo_id}")
    if res.status_code != 200:
        raise CallError(FAIL_CODES.get(res.status_code, "unavailable"), _message(res), res.status_code)
    return res.content, res.headers.get("content-type", "image/jpeg")


# ── telling the leader ───────────────────────────────────────────────────────

_BTN = {"uz": "Ochish", "uz_cyrl": "Очиш", "ru": "Открыть", "en": "Open"}


def _markup(lang: str, call_id: int):
    from telebot import types
    from app.config import settings as cfg
    kb = types.InlineKeyboardMarkup()
    kb.add(types.InlineKeyboardButton(_BTN.get(lang, _BTN["uz"]),
                                      web_app=types.WebAppInfo(url=f"{cfg.webapp_url.rstrip('/')}/tech-call?open={call_id}")))
    return kb


def _notify(db: Session, c: TechCall, nkey: str, note: str = "") -> None:
    """A DM and a bell row to the leader who called — the module's bot never
    writes to the requester."""
    try:
        from app.routers.staff import notify_profile
        # A reply is its writer's, even when the call has gone to somebody else since.
        t = (c.note_by if nkey == "tech_call_reply" else c.technologist) or {}
        notify_profile(db, c.profile_key, nkey, {
            "cell": c.cell_code,
            "name": f"{t.get('given_name', '')} {t.get('family_name', '')}".strip(),
            "note": f"\n«{note}»" if note else "",
        }, markup_fn=lambda lang: _markup(lang, c.id), subject=("tech_call", str(c.id)))
        db.commit()      # notify_profile only adds the bell row; every caller has committed the call first
    except Exception:
        db.rollback()
        log.exception("tech call %s: could not tell the leader (%s)", c.external_id, nkey)


def notify_later(call_id: int, events: list[tuple[str, str]]) -> None:
    """After the callback's 200: one DM per event, on a session of its own."""
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        c = db.get(TechCall, call_id)
        if c:
            for e, note in events:
                _notify(db, c, e, note)
    finally:
        db.close()


# ── the card's check ─────────────────────────────────────────────────────────

def _closed(env: str, key: str, direction: str) -> list[str]:
    """The functions not open to our key, of those that can be asked without
    making a call: an urgent call to a cell that does not exist (404 when open),
    the status of a call never sent (404 when open)."""
    probes = {
        "calls:urgent": ("POST", "/calls/api", {"json": {
            "external_id": "IMS-CHECK", "cell": "IMS-CHECK", "direction": direction, "shift_number": 1,
            "problem": "IMS-CHECK", "urgent": True, "requester_name": "IMS", "requester_phone": "+998901234567"}}),
        "calls:read": ("GET", "/calls/api/IMS-CHECK", {}),
    }
    out = []
    for name, (method, path, kw) in probes.items():
        r = _call(method, env, path, key=key, **kw)
        if r.status_code == 403 and name in _message(r):
            out.append(name)
    return out


def run_test(db: Session) -> dict:
    """The owner's own check, on the chosen server: the public form answers;
    POST /calls/api with our key and an EMPTY body answers 422 (401 = no key,
    403 = a wrong or switched-off key) — nothing is created; which functions the
    key lacks (`closed`); and which of our callable cells the module does not know."""
    from app.services import cell_archive
    env = active_env(db)
    res: dict[str, Any] = {"at": _now().astimezone(TZ).isoformat(), "env": env, "ok": False}
    try:
        f = _json(_call("GET", env, "/calls/form"))
        with _cache_lock:
            _cache[("form", env)] = (time.monotonic(), f)
        res["directions"] = len(f.get("directions") or [])
    except CallError as e:
        res["step"], res["code"], res["message"] = "form", e.code, e.message
        _save_test(db, res)
        return res
    key = api_key(db, env)
    if not key:
        res["step"], res["code"] = "key", "no_key"
        _save_test(db, res)
        return res
    try:
        r = _call("POST", env, "/calls/api", key=key, json={})
        res["key_status"] = r.status_code
        if r.status_code != 422:
            res["step"], res["code"], res["message"] = "key", FAIL_CODES.get(r.status_code, "http"), _message(r)
            _save_test(db, res)
            return res
        res["closed"] = _closed(env, key, (f.get("directions") or [{}])[0].get("code") or "other")
    except CallError as e:
        res["step"], res["code"], res["message"] = "key", e.code, e.message
        _save_test(db, res)
        return res
    try:
        with _cache_lock:
            _cache.pop(("cells", env), None)
        theirs = their_codes(env)
        ours = (db.query(Cell.verifix_code).join(Manager, Manager.id == Cell.manager_id)
                .filter(Cell.leader_id.isnot(None), Manager.factory_id.in_(plant_ids(db) or [-1]),
                        cell_archive.alive_clause())
                .order_by(Cell.verifix_code).all())
        codes = [c for (c,) in ours if c]
        res["cells"] = len(codes)
        res["missing"] = [c for c in codes if not match_code(c, theirs)]
        res["renamed"] = [[c, match_code(c, theirs)] for c in codes
                          if match_code(c, theirs) not in (None, c)]
    except CallError as e:
        res["step"], res["code"], res["message"] = "cells", e.code, e.message
        _save_test(db, res)
        return res
    res["ok"] = True
    _save_test(db, res)
    return res


def _save_test(db: Session, res: dict) -> None:
    _put(db, K_LAST_TEST, json.dumps(res, ensure_ascii=False))
    db.commit()
