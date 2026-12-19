"""THE client for learn.safiabakery.uz's factory attestation scores — read-only.

The training platform «learn» (learn.safiabakery.uz) tests every konditer,
leader and brigadir; from 2026-12-19 it hands the results out through ONE
integration endpoint (its team's message, docs/attestation.md):

    GET https://learn.safiabakery.uz/api/integration/v1/factory/attestation-scores
    header  x-api-key: <key>
    filters position = konditer · lider · brigadir
            level    = 1_month · 6_months · 1_2_years · leader · brigadir
            section  = kaizen · food_safety · labour_safety · corporate_culture ·
                       sap · management · work_standard
            from / to = YYYY-MM-DD

Per person and per test: the best score, passed / not passed, the number of
attempts; refreshed hourly on their side. There is no plant field («Uchtepa /
Keles») — each record carries a ``department``.

This module is PHASE 1: the key, the HTTP client and a CONNECTION TEST that
records what the answer actually looks like — its record count, every field
and the values each takes, a few records verbatim. The API's full document
did not reach us with the message, so the shape is LEARNED from the first
real answer, never guessed: nothing on the platform is scored from it yet.

**The key is stored SEALED in ``app_settings``** (``web_auth.seal_password``)
and SHOWN to the card's admins (the Tasker ruling, 2026-11-12: a masked key
cannot be checked against the one issued). Never logged; the action register
records that it changed and its length. It travels in the ``x-api-key``
header only — never in a URL.

**The address is FIXED** — learn's own origin over https, redirects not
followed — because it decides where the key goes.
"""
from __future__ import annotations

import json
import logging
import re
import time
from collections import Counter
from datetime import date, datetime
from typing import Any, Optional

import httpx
from sqlalchemy.orm import Session

from app.services.tasker import clean_token, token_problem
from app.services.verifix import TZ, _get, _put

log = logging.getLogger(__name__)

HOST = "learn.safiabakery.uz"
BASE = f"https://{HOST}"
PATH = "/api/integration/v1/factory/attestation-scores"
URL = BASE + PATH
# A LOCAL stand-in for learn (a developer's mock), the Tasker rule: honoured
# only for http(s)://localhost or 127.0.0.1 WITH a port — the key can never be
# sent anywhere else by it. Production never sets it.
ENV_BASE = "LEARN_ATTEST_BASE"
_LOCAL = re.compile(r"https?://(localhost|127\.0\.0\.1):\d{2,5}")


def endpoint() -> str:
    """Where the key goes: learn's own address, or a local mock."""
    import os
    local = (os.environ.get(ENV_BASE) or "").strip().rstrip("/")
    return local + PATH if _LOCAL.fullmatch(local) else URL

K_KEY = "learn_attest_key"            # SEALED — web_auth.seal_password
K_LAST_TEST = "learn_attest_last_test"  # JSON: the answer's shape, counts, 3 records

# The filters, as learn's message names them. A value outside these is
# refused before anything is sent — a typo would come back as «no records».
POSITIONS = ("konditer", "lider", "brigadir")
LEVELS = ("1_month", "6_months", "1_2_years", "leader", "brigadir")
SECTIONS = ("kaizen", "food_safety", "labour_safety", "corporate_culture",
            "sap", "management", "work_standard")
# The message's own example — the test's second call, to see a filter narrow.
EXAMPLE = {"position": "konditer", "level": "1_2_years", "section": "kaizen"}

# Inside Cloudflare's 100 s: two calls of at most 40 s.
CALL_TIMEOUT_S = 40.0

# Where a JSON object keeps its records, when the answer is not a bare list.
_LIST_KEYS = ("data", "results", "items", "records", "scores", "rows", "employees")
# How much of the answer the test keeps for a person to read.
SAMPLES = 3
SAMPLE_CHARS = 4000
MAX_VALUES = 12        # a field with more distinct values is listed by count only
MAX_FIELDS = 80


class LearnError(Exception):
    def __init__(self, code: str, message: str = "", status: Optional[int] = None):
        super().__init__(message or code)
        self.code, self.message, self.status = code, message, status


# ── the stored key ────────────────────────────────────────────────────────────

def config(db: Session) -> dict:
    from app.web_auth import open_password

    sealed = _get(db, K_KEY)
    key = open_password(sealed) if sealed else None
    return {
        "url": endpoint(),
        "key_set": bool(sealed),
        # A sealed value that no longer opens must be re-entered — say so
        # rather than let the test fail as «rejected».
        "key_readable": (key is not None) if sealed else None,
        "key": key,
    }


def save(db: Session, *, key: Optional[str] = None, clear_key: bool = False) -> dict:
    """Store the pasted key (cleaned like a Tasker token: what a copy brings
    along is dropped, what still can't go in a header is refused naming the
    character). Returns what changed — the key's LENGTH, never the key."""
    from app.web_auth import seal_password

    changed: dict[str, Any] = {}
    if clear_key:
        if _get(db, K_KEY):
            _put(db, K_KEY, None)
            changed["key"] = "cleared"
    elif key:
        key = clean_token(key)
        problem = token_problem(key)
        if problem:
            raise ValueError(problem.replace("token", "key"))
        _put(db, K_KEY, seal_password(key))
        changed["key"] = len(key)
    if changed:
        _put(db, K_LAST_TEST, None)
    db.commit()
    return changed


def last_test(db: Session) -> Optional[dict]:
    raw = _get(db, K_LAST_TEST)
    try:
        return json.loads(raw) if raw else None
    except ValueError:
        return None


# ── the HTTP call ─────────────────────────────────────────────────────────────

_STATUS = {400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found",
           422: "bad_request", 429: "rate_limited"}


def _message(res: httpx.Response) -> str:
    try:
        body = res.json()
    except ValueError:
        return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", res.text or "")).strip()[:300]
    if isinstance(body, dict):
        for k in ("detail", "message", "error"):
            if body.get(k):
                v = body[k]
                return (v if isinstance(v, str) else json.dumps(v, ensure_ascii=False))[:300]
    return json.dumps(body, ensure_ascii=False)[:300]


def filters(position: Optional[str] = None, level: Optional[str] = None,
            section: Optional[str] = None, date_from: Optional[date] = None,
            date_to: Optional[date] = None) -> dict:
    """The query string, checked against the values learn named. Raises
    ValueError naming the filter that is not one of them."""
    params: dict[str, str] = {}
    for name, value, allowed in (("position", position, POSITIONS), ("level", level, LEVELS),
                                 ("section", section, SECTIONS)):
        if value:
            if value not in allowed:
                raise ValueError(f"{name} must be one of: {', '.join(allowed)}")
            params[name] = value
    if date_from and date_to and date_from > date_to:
        raise ValueError("from is after to")
    if date_from:
        params["from"] = date_from.isoformat()
    if date_to:
        params["to"] = date_to.isoformat()
    return params


def call(key: str, params: Optional[dict] = None) -> tuple[Any, float]:
    """One GET; learn's error statuses become named codes. Returns the decoded
    answer and the seconds it took."""
    started = time.monotonic()
    try:
        with httpx.Client(timeout=httpx.Timeout(CALL_TIMEOUT_S, connect=10.0),
                          # A redirect would re-send the key to wherever it points.
                          follow_redirects=False) as c:
            res = c.get(endpoint(), params=params or None,
                        headers={"x-api-key": key, "Accept": "application/json"})
    except httpx.TimeoutException:
        raise LearnError("timeout", "learn did not answer in time")
    except httpx.HTTPError as exc:
        raise LearnError("network", type(exc).__name__)
    took = round(time.monotonic() - started, 1)
    if 300 <= res.status_code < 400:
        raise LearnError("redirect", res.headers.get("location", "")[:200], res.status_code)
    if res.status_code >= 400:
        code = _STATUS.get(res.status_code) or ("unavailable" if res.status_code >= 500 else "http")
        raise LearnError(code, _message(res), res.status_code)
    try:
        return res.json(), took
    except ValueError:
        raise LearnError("bad_json", _message(res), res.status_code)


def fetch(db: Session, **kw) -> tuple[list[dict], dict, float]:
    """The records for the given filters, with the answer's other top-level
    scalars (a total, a page, an «updated at» — whatever learn sends) and the
    seconds it took. Raises LearnError (``no_key`` when none is stored) or
    ValueError for a filter learn did not name."""
    params = filters(**kw)
    cfg = config(db)
    if not cfg["key_set"]:
        raise LearnError("no_key")
    if cfg["key"] is None:
        raise LearnError("key_unreadable")
    body, took = call(cfg["key"], params)
    records, meta, _where = split(body)
    return records, meta, took


# ── reading an answer whose shape is not known yet ───────────────────────────

def split(body: Any) -> tuple[list[dict], dict, Optional[str]]:
    """(records, the object's other scalars, the key the records sat under).
    A bare list is the records; an object keeps them under a list-of-objects
    value — a usual name first, else the first such value."""
    if isinstance(body, list):
        return [x for x in body if isinstance(x, dict)], {}, None
    if not isinstance(body, dict):
        raise LearnError("bad_json", "expected a list or an object")
    where = next((k for k in _LIST_KEYS if isinstance(body.get(k), list)), None)
    if where is None:
        where = next((k for k, v in body.items()
                      if isinstance(v, list) and any(isinstance(x, dict) for x in v)), None)
    records = [x for x in (body.get(where) or []) if isinstance(x, dict)] if where else []
    meta = {k: v for k, v in body.items()
            if k != where and (v is None or isinstance(v, (str, int, float, bool)))}
    # A pagination block ({"page": 1, "total": …}) is read one level down too.
    for k, v in body.items():
        if k != where and isinstance(v, dict):
            for k2, v2 in v.items():
                if v2 is None or isinstance(v2, (str, int, float, bool)):
                    meta[f"{k}.{k2}"] = v2
    return records, {k: (v[:200] if isinstance(v, str) else v) for k, v in list(meta.items())[:30]}, where


def _kind(v: Any) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "bool"
    if isinstance(v, (int, float)):
        return "number"
    if isinstance(v, str):
        return "text"
    if isinstance(v, list):
        return "list"
    return "object"


def profile(records: list[dict]) -> list[dict]:
    """Every field the records carry — how many records fill it, its kinds, and
    its values: each value with its count where there are few (a position, a
    status), the range where they are numbers, else how many distinct. A list
    of objects inside a record (a person's tests) is profiled too, its fields
    named ``field[].sub`` and counted over the list's items."""
    fields: dict[str, dict] = {}

    def see(name: str, v: Any) -> None:
        f = fields.get(name)
        if f is None:
            if len(fields) >= MAX_FIELDS:
                return
            f = fields[name] = {"filled": 0, "kinds": Counter(), "values": Counter(), "nums": []}
        f["kinds"][_kind(v)] += 1
        if v is None or v == "":
            return
        f["filled"] += 1
        if isinstance(v, (str, int, float, bool)):
            if len(f["values"]) <= 500:
                f["values"][str(v)[:80]] += 1
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                f["nums"].append(float(v))
            elif isinstance(v, str):
                try:
                    f["nums"].append(float(v.replace(",", ".")))
                except ValueError:
                    pass

    for r in records:
        for k, v in r.items():
            see(k, v)
            if isinstance(v, dict):
                for k2, v2 in v.items():
                    if not isinstance(v2, (dict, list)):
                        see(f"{k}.{k2}", v2)
            elif isinstance(v, list):
                for item in v:
                    if isinstance(item, dict):
                        for k2, v2 in item.items():
                            if not isinstance(v2, (dict, list)):
                                see(f"{k}[].{k2}", v2)

    out = []
    for name, f in fields.items():
        vals = f["values"]
        row: dict[str, Any] = {"field": name, "filled": f["filled"],
                               "kinds": dict(f["kinds"].most_common()), "distinct": len(vals)}
        if 0 < len(vals) <= MAX_VALUES:
            row["values"] = [[v, n] for v, n in vals.most_common()]
        nums = f["nums"]
        if nums and len(nums) == f["filled"]:
            row["min"], row["max"] = min(nums), max(nums)
            row["avg"] = round(sum(nums) / len(nums), 2)
        out.append(row)
    return out


def _sample(records: list[dict]) -> list[str]:
    return [json.dumps(r, ensure_ascii=False, indent=2)[:SAMPLE_CHARS] for r in records[:SAMPLES]]


# ── the connection test ───────────────────────────────────────────────────────

def _fail(e: LearnError) -> dict:
    return {"ok": False, "code": e.code, "message": e.message, "status": e.status}


def run_test(db: Session, actor: str = "") -> dict:
    """Two calls — everything, then the message's own example filter — and
    what came back: the records, every field and its values, three records
    as sent. Stored for the card and the report door; nothing else is kept."""
    started = time.monotonic()
    cfg = config(db)
    result: dict[str, Any] = {"at": datetime.now(TZ).isoformat(timespec="seconds"),
                              "by": actor, "url": endpoint(), "steps": []}
    if not cfg["key_set"] or cfg["key"] is None:
        result.update(ok=False, verdict="no_key" if not cfg["key_set"] else "key_unreadable")
        return _finish(db, result, started)

    steps = result["steps"]
    step: dict[str, Any] = {"key": "all"}
    total = None
    try:
        body, took = call(cfg["key"])
        records, meta, where = split(body)
        total = len(records)
        step.update(ok=True, seconds=took, total=total,
                    shape="list" if isinstance(body, list) else "object", records_at=where, meta=meta,
                    top_keys=sorted(body)[:40] if isinstance(body, dict) else None,
                    fields=profile(records), samples=_sample(records))
    except LearnError as e:
        step.update(_fail(e))
    steps.append(step)

    if step.get("ok"):
        step = {"key": "example", "params": dict(EXAMPLE)}
        try:
            body, took = call(cfg["key"], EXAMPLE)
            records, _meta, _where = split(body)
            step.update(ok=True, seconds=took, total=len(records),
                        narrowed=len(records) <= (total or 0))
        except LearnError as e:
            step.update(_fail(e))
        steps.append(step)

    first = steps[0]
    if not first.get("ok"):
        result.update(ok=False, verdict=first.get("code") or "failed")
    elif not first.get("total"):
        result.update(ok=True, verdict="empty")
    elif not all(s.get("ok") for s in steps):
        result.update(ok=True, verdict="partial")
    else:
        result.update(ok=True, verdict="ok")
    return _finish(db, result, started)


def _finish(db: Session, result: dict, started: float) -> dict:
    result["seconds"] = round(time.monotonic() - started, 1)
    _put(db, K_LAST_TEST, json.dumps(result, ensure_ascii=False, default=str))
    db.commit()
    log.info("learn-attest: test by %s — %s (%ss)", result.get("by") or "?",
             result.get("verdict"), result["seconds"])
    return result
