"""THE Tasker client — the Service Desk «Задачник (фабрика)» integration API, read-only.

Tasker scores the factory departments' inspection checklists every day; its API
hands those scores out per department and per checklist (docs/tasker.md). This
module is phase 1: the token, the HTTP client and a CONNECTION TEST that says,
in counts, what the API hands back and which of its departments name one of our
cells. Nothing here writes to Tasker and nothing here moves a number on the
platform — task 4 stays a screenshot until the data can answer it.

**The token is stored SEALED in ``app_settings``** (``web_auth.seal_password``)
and SHOWN to the admins on the card (the operator, 2026-11-12: a masked token
cannot be checked against the one Tasker issued). Never logged, never in the
action register. It travels in the ``X-Integration-Token`` header only — never
in a URL.

**The address is an allow-list**, because it decides where the token is sent:
Tasker's production origin, or ``localhost`` / ``127.0.0.1`` with a port for
its local test setup. The API path is fixed and redirects are not followed.
"""
from __future__ import annotations

import json
import logging
import re
import time
import unicodedata
from collections import Counter
from datetime import datetime, timedelta
from typing import Any, Optional
from urllib.parse import urlsplit

import httpx
from sqlalchemy.orm import Session

from app.services.verifix import TZ, _get, _put

log = logging.getLogger(__name__)

PROD_HOST = "api.dashboard.service.safiabakery.uz"
PROD_BASE = f"https://{PROD_HOST}"
API_PATH = "/tasker/api/v1/integration/factory"
_LOCAL_HOSTS = {"localhost", "127.0.0.1"}

K_BASE = "tasker_base"
K_TOKEN = "tasker_token"            # SEALED — web_auth.seal_password
K_LAST_TEST = "tasker_last_test"    # JSON: counts and department names only
# JSON {branch_id: {"name": …, "cells": [cells.id, …]}} — each department's cells
# as a person set them (2026-11-27). Kept apart from the test: a token change
# clears the test, never this.
K_CELLS = "tasker_cells"
# JSON {branch_id: {"name": …, "cards": [{"shift", "round", "section", "from"}]}}
# — КРУ cards Tasker's admin REMOVED from a department (2026-12-12): never owed
# by task 4 from their «from» day on (`removed_on`, `kru_required`).
K_REMOVED = "tasker_removed_cards"
# JSON {"at", "body"} — the connection test's raw /departments answer, kept to
# see whether Tasker sends a department's card list (2026-12-12). Never shown.
K_DEPTS_RAW = "tasker_departments_raw"

# What a copy from a chat, a doc or a code block brings along that is no part of
# any token: zero-width characters and soft hyphens, a typographic dash where
# the token has "-", a space or line break where a viewer wrapped it (seen
# 2026-11-12: «…FIjdu DDOwmx…»), and the quotes or backticks around it.
_INVISIBLE = dict.fromkeys(map(ord, "\u200b\u200c\u200d\u2060\ufeff\u00ad"))
_DASHES = dict.fromkeys(map(ord, "\u2010\u2011\u2012\u2013\u2014\u2015\u2212\ufe58\ufe63\uff0d"), "-")
_WRAP = "`'\"«»“”‘’"
_SENDABLE = re.compile(r"[\x21-\x7e]{8,300}")

# Inside Cloudflare's 100 s, the Verifix test's arithmetic.
BUDGET_S = 70.0
CALL_TIMEOUT_S = 25.0

# Failures after which every further call would fail the same way.
_FATAL = {"unauthorized", "redirect", "not_found", "network", "timeout"}


class TaskerError(Exception):
    def __init__(self, code: str, message: str = "", status: Optional[int] = None,
                 retry_after: Optional[str] = None):
        super().__init__(message or code)
        self.code, self.message, self.status, self.retry_after = code, message, status, retry_after


# ── the stored connection ─────────────────────────────────────────────────────

def norm_base(raw: Optional[str]) -> str:
    """The origin the token may be sent to; blank → production. Raises
    ValueError for anything off the allow-list. A typed path must be the API's
    own (pasting the doc's full address is fine)."""
    s = (raw or "").strip().rstrip("/")
    if not s:
        return PROD_BASE
    if "://" not in s:
        s = ("http://" if s.split(":", 1)[0].lower() in _LOCAL_HOSTS else "https://") + s
    try:
        u = urlsplit(s)
        port = u.port
    except ValueError:
        raise ValueError("not an address")
    host = (u.hostname or "").lower()
    if u.username or u.password or u.query or u.fragment or u.path.rstrip("/") not in ("", API_PATH):
        raise ValueError("the address must be Tasker's own")
    if host == PROD_HOST and u.scheme == "https" and port in (None, 443):
        return PROD_BASE
    if host in _LOCAL_HOSTS and u.scheme in ("http", "https") and port:
        return f"{u.scheme}://{host}:{port}"
    raise ValueError(f"the address must be {PROD_BASE} or localhost with a port")


def clean_token(raw: Optional[str]) -> str:
    """The token as pasted, minus what the copy brought along. A token holds no
    whitespace, so every space inside is the copy's, never the token's."""
    s = unicodedata.normalize("NFKC", str(raw or "")).translate(_INVISIBLE).translate(_DASHES)
    return "".join(s.split()).strip(_WRAP)


def valid_token(token: str) -> bool:
    """Sendable in a header: printable ASCII, no spaces. Whether it is the
    RIGHT token is Tasker's to say — the Test button asks it."""
    return bool(_SENDABLE.fullmatch(token or ""))


def token_problem(token: str) -> Optional[str]:
    """Why ``token`` can't be sent, naming the exact character — None when it can."""
    for i, ch in enumerate(token or ""):
        if not "\x21" <= ch <= "\x7e":
            return f"character {i + 1} of the token, «{ch}» (U+{ord(ch):04X}), cannot be sent"
    if not 8 <= len(token or "") <= 300:
        return f"the token is {len(token or '')} characters long — that is not a whole token"
    return None


def config(db: Session) -> dict:
    from app.web_auth import open_password

    sealed = _get(db, K_TOKEN)
    token = open_password(sealed) if sealed else None
    try:
        base = norm_base(_get(db, K_BASE))
    except ValueError:
        base = PROD_BASE
    out = {
        "base": base,
        "token_set": bool(sealed),
        # A sealed value that no longer opens must be re-entered — say so
        # rather than let the test fail as «rejected».
        "token_readable": (token is not None) if sealed else None,
        "token": token,
    }
    return out


def save(db: Session, *, base: Optional[str] = None, token: Optional[str] = None,
         clear_token: bool = False) -> dict:
    """Write what was sent; ``None`` leaves a field alone. Returns what changed, for the action register — the
    token's LENGTH, never the token."""
    from app.web_auth import seal_password

    changed: dict[str, Any] = {}
    if base is not None:
        new = norm_base(base)
        try:
            old = norm_base(_get(db, K_BASE))
        except ValueError:
            old = PROD_BASE
        if new != old:
            _put(db, K_BASE, None if new == PROD_BASE else new)
            changed["base"] = (old, new)
    if clear_token:
        if _get(db, K_TOKEN):
            _put(db, K_TOKEN, None)
            changed["token"] = "cleared"
    elif token:
        token = clean_token(token)
        problem = token_problem(token)
        if problem:
            raise ValueError(problem)
        _put(db, K_TOKEN, seal_password(token))
        changed["token"] = len(token)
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


# ── each department's cells (stored, 2026-11-27) ────────────────────────────
# A department holds several cells; a cell sits in ONE department. Nothing is
# scored from this yet — it is the map phase 2 would read a score through.

def cells_map(db: Session) -> dict[str, dict]:
    raw = _get(db, K_CELLS)
    try:
        data = json.loads(raw) if raw else {}
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def cells_problem(cur: dict, branch_id: str, ids: list[int], codes: dict[int, str],
                  active: set[int]) -> Optional[str]:
    """Why `ids` can't be `branch_id`'s cells — None when they can. A cell
    ADDED must be a live one; one already stored stays even if archived since."""
    had = set((cur.get(branch_id) or {}).get("cells") or [])
    for i in ids:
        if i not in had and i not in active:
            return f"cell #{i} is not a live cell"
    for bid, d in cur.items():
        if bid == branch_id:
            continue
        taken = sorted(set(d.get("cells") or []) & set(ids))
        if taken:
            return f"«{codes.get(taken[0], taken[0])}» is already in «{d.get('name') or bid}»"
    return None


def cell_codes(db: Session) -> dict[int, str]:
    from app.models import Cell
    return dict(db.query(Cell.id, Cell.verifix_code).all())


def cell_options(db: Session) -> list[dict]:
    """Every live cell for the card's picker: its code and its leader."""
    from app.models import Cell, RoleProfile
    rows = (db.query(Cell.id, Cell.verifix_code, RoleProfile.name)
            .outerjoin(RoleProfile, RoleProfile.id == Cell.leader_id)
            .filter(Cell.archived_at.is_(None)).order_by(Cell.verifix_code).all())
    return [{"id": i, "code": c, "leader": n} for i, c, n in rows]


def cells_view(db: Session) -> list[dict]:
    """The stored map as the card shows it — every cell with its code."""
    codes = cell_codes(db)
    return [{"id": bid, "name": d.get("name") or bid,
             "cells": [{"id": i, "code": codes.get(i, f"#{i}")} for i in d.get("cells") or []]}
            for bid, d in cells_map(db).items()]


def set_cells(db: Session, branch_id: str, name: str, ids: list[int]) -> tuple[list[int], list[int]]:
    """Replace one department's cells; an empty list takes it off the map.
    Returns (old, new) for the action register. ValueError says why not."""
    from app.models import AppSetting, Cell

    branch_id, name = clean(branch_id), clean(name)
    if not branch_id:
        raise ValueError("no department")
    ids = sorted({int(i) for i in ids})
    # Lock the row so two saves at once cannot drop each other's department.
    db.query(AppSetting).filter_by(key=K_CELLS).with_for_update().first()
    cur = cells_map(db)
    active = {i for (i,) in db.query(Cell.id).filter(Cell.archived_at.is_(None)).all()}
    problem = cells_problem(cur, branch_id, ids, cell_codes(db), active)
    if problem:
        raise ValueError(problem)
    old = sorted((cur.get(branch_id) or {}).get("cells") or [])
    if ids:
        cur[branch_id] = {"name": name or (cur.get(branch_id) or {}).get("name") or branch_id, "cells": ids}
    else:
        cur.pop(branch_id, None)
    _put(db, K_CELLS, json.dumps(cur, ensure_ascii=False))
    db.commit()
    return old, ids


# ── cards a department no longer has (stored, 2026-12-12) ────────────────────
# Tasker's API lists only cards that were INSPECTED, so a card its admin
# removed looks exactly like a card skipped — task 4 kept owing it for up to 90
# days. A person names the removed card here, from the day it went.

def removed_cards(db: Session) -> dict[str, dict]:
    raw = _get(db, K_REMOVED)
    try:
        data = json.loads(raw) if raw else {}
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def removed_on(removed: dict, branch_id: str, shift: int, day: str) -> set[tuple[int, str]]:
    """The (round, section) cards of one department-shift removed by `day`."""
    return {(c["round"], c["section"]) for c in (removed.get(branch_id) or {}).get("cards") or []
            if c.get("shift") == shift and str(c.get("from") or "") <= day}


def clean_removed(cards: list[dict]) -> list[dict]:
    """Validate and sort one department's removed cards; ValueError says why."""
    labels = {label for _, label in SECTIONS}
    out: dict[tuple[int, int, str], dict] = {}
    for c in cards:
        shift, rnd, sec, frm = c.get("shift"), c.get("round"), clean(c.get("section")), str(c.get("from") or "")
        if shift not in (1, 2) or rnd not in (1, 2, 3) or sec not in labels:
            raise ValueError(f"not a КРУ card: {shift}-smena {rnd}. {sec}")
        try:
            datetime.strptime(frm, "%Y-%m-%d")
        except ValueError:
            raise ValueError(f"bad date: {frm!r}") from None
        out[(shift, rnd, sec)] = {"shift": shift, "round": rnd, "section": sec, "from": frm}
    order = {label: i for i, (_, label) in enumerate(SECTIONS)}
    return [out[k] for k in sorted(out, key=lambda k: (k[0], k[1], order[k[2]]))]


def set_removed(db: Session, branch_id: str, name: str, cards: list[dict]) -> tuple[list[dict], list[dict]]:
    """Replace one department's removed cards; an empty list clears it.
    Returns (old, new) for the action register. ValueError says why not."""
    from app.models import AppSetting

    branch_id, name = clean(branch_id), clean(name)
    if not branch_id:
        raise ValueError("no department")
    new = clean_removed(cards)
    db.query(AppSetting).filter_by(key=K_REMOVED).with_for_update().first()
    cur = removed_cards(db)
    old = (cur.get(branch_id) or {}).get("cards") or []
    if new:
        cur[branch_id] = {"name": name or (cur.get(branch_id) or {}).get("name") or branch_id, "cards": new}
    else:
        cur.pop(branch_id, None)
    _put(db, K_REMOVED, json.dumps(cur, ensure_ascii=False))
    db.commit()
    return old, new


def removed_label(c: dict) -> str:
    return f"{c['shift']}-smena {c['round']}. {c['section']} ({c['from']})"


# ── the HTTP client ───────────────────────────────────────────────────────────

def client(cfg: dict) -> httpx.Client:
    return httpx.Client(
        base_url=cfg["base"] + API_PATH,
        headers={"X-Integration-Token": cfg["token"], "Accept": "application/json"},
        timeout=httpx.Timeout(CALL_TIMEOUT_S, connect=10.0),
        # A redirect would re-send the token to wherever it points.
        follow_redirects=False,
    )


def _message(res: httpx.Response) -> str:
    try:
        body = res.json()
    except ValueError:
        return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", res.text or "")).strip()[:300]
    if isinstance(body, dict) and body.get("detail"):
        v = body["detail"]
        return (v if isinstance(v, str) else json.dumps(v, ensure_ascii=False))[:300]
    return json.dumps(body, ensure_ascii=False)[:300]


_STATUS = {401: "unauthorized", 403: "forbidden", 404: "not_found", 422: "bad_request",
           429: "rate_limited", 503: "unavailable"}


def call(c: httpx.Client, path: str, params: Optional[dict] = None,
         timeout: Optional[float] = None) -> Any:
    """One GET; Tasker's error statuses become named codes (the doc's table)."""
    try:
        res = c.get(path, params=params, **({"timeout": timeout} if timeout else {}))
    except httpx.TimeoutException:
        raise TaskerError("timeout", "Tasker did not answer in time")
    except httpx.HTTPError as exc:
        raise TaskerError("network", type(exc).__name__)
    if 300 <= res.status_code < 400:
        raise TaskerError("redirect", res.headers.get("location", "")[:200], res.status_code)
    if res.status_code >= 400:
        raise TaskerError(_STATUS.get(res.status_code, "http"), _message(res), res.status_code,
                          res.headers.get("retry-after"))
    try:
        return res.json()
    except ValueError:
        raise TaskerError("bad_json", _message(res), res.status_code)


# ── reading an answer ─────────────────────────────────────────────────────────

def num(v: Any) -> Optional[float]:
    """Tasker sends a day's value as a STRING («38.0») and an average as a
    number; both read as a float, anything else as None."""
    if v is None or v == "" or isinstance(v, bool):
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def clean(s: Any) -> str:
    """Names arrive with trailing spaces («ФАБРИКА КЗ »)."""
    return re.sub(r"\s+", " ", str(s or "")).strip()


def match_cell(name: str, cmap: dict) -> Optional[dict]:
    """The cell a department's name names, by the audit KPI's rule (its leading
    code, else the four digits it ends with) — a SUGGESTION the test lists for
    a person to confirm, never a mapping anything scores by."""
    from app.services.tech_audit import division_key

    k = division_key(name, cmap)
    return cmap[k] if k else None


# ── the connection test ───────────────────────────────────────────────────────

def _items(data: Any) -> list[dict]:
    """A list of objects, or the answer is not what the doc describes."""
    if not isinstance(data, list):
        raise TaskerError("bad_json", "expected a list")
    return [x for x in data if isinstance(x, dict)]


def _fail(e: TaskerError) -> dict:
    out = {"ok": False, "code": e.code, "message": e.message, "status": e.status}
    if e.retry_after:
        out["retry_after"] = e.retry_after
    return out


# ── the checklist catalogue ───────────────────────────────────────────────────

# Inside the report door's 50 s bound on a GET (docs/report-door.md).
CATALOG_TIMEOUT_S = 45.0


def group_checklists(branches: list[dict]) -> dict:
    """Every checklist TYPE → the names of its checklists, with how many
    departments carry each name and how many inspections it had."""
    types: dict[str, dict[str, dict]] = {}
    for b in branches:
        dept = clean(b.get("branch_name"))
        for cl in _items(b.get("checklists") or []):
            row = types.setdefault(clean(cl.get("type_name")) or "—", {}).setdefault(
                clean(cl.get("checklist_name")) or "—", {"departments": set(), "inspections": 0})
            row["departments"].add(dept)
            row["inspections"] += int(num(cl.get("total_revisions")) or 0)
    fold = lambda kv: kv[0].casefold()  # noqa: E731
    out = [{"type": t, "checklists": [{"name": n, "departments": len(r["departments"]),
                                       "inspections": r["inspections"]}
                                      for n, r in sorted(cls.items(), key=fold)]}
           for t, cls in sorted(types.items(), key=fold)]
    return {"types": out, "type_count": len(out),
            "checklist_count": sum(len(t["checklists"]) for t in out)}


def checklist_catalog(db: Session, date_from=None, date_to=None) -> dict:
    """Read /checklists/daily for a period (default: the 7 days to yesterday,
    Tashkent). A checklist with no inspection in the period is ABSENT — Tasker
    sends no empty days — so a longer period lists more of them."""
    to = date_to or (datetime.now(TZ).date() - timedelta(days=1))
    frm = date_from or to - timedelta(days=6)
    data = _checklists_daily(db, frm, to)
    return {"from": frm.isoformat(), "to": to.isoformat(), **group_checklists(data)}


def _checklists_daily(db: Session, frm, to) -> list[dict]:
    if frm > to or (to - frm).days >= 93:
        raise TaskerError("bad_period", "the period must be 1–93 days")
    cfg = config(db)
    if not cfg["token_set"] or cfg["token"] is None:
        raise TaskerError("no_token", "no readable Tasker token is stored")
    with client(cfg) as c:
        return _items(call(c, "/checklists/daily",
                           {"start_date": frm.isoformat(), "finish_date": to.isoformat()},
                           timeout=CATALOG_TIMEOUT_S))


# Task 4 reads these two types and nothing else (the operator, 2026-12-02).
KRU_TYPES = {"кру чек лист (1-смена)": 1, "кру чек лист (2-смена)": 2}


def kru_rows(branches: list[dict], cells_of: dict[str, dict[int, list[str]]]) -> list[dict]:
    """One row per department × КРУ checklist that has a score on the day —
    the cards Tasker's app shows. Read for ONE day, so `inspections` is that
    day's count. The app's «n/n» question bar is not in the API."""
    rows = []
    for b in branches:
        dept, bid = clean(b.get("branch_name")), str(b.get("branch_id") or "")
        for cl in _items(b.get("checklists") or []):
            shift = KRU_TYPES.get(clean(cl.get("type_name")).casefold())
            if not shift:
                continue
            for d in _items(cl.get("daily") or []):
                rows.append({"department": dept, "cells": cells_of.get(bid, {}).get(shift, []),
                             "shift": shift,
                             "checklist": clean(cl.get("checklist_name")), "day": d.get("day"),
                             "value": num(d.get("value")),
                             "inspections": int(num(cl.get("total_revisions")) or 0)})
    rows.sort(key=lambda r: (r["department"].casefold(), r["shift"], r["checklist"].casefold()))
    return rows


def _cells_by_shift(db: Session) -> dict[str, dict[int, list[str]]]:
    """Each department's stored cells split by their unit's shift: a shift's
    cards belong to THAT shift's cells (the operator, 2026-12-02)."""
    from app.models import Cell
    from app.services.leader_shift import unit_shift

    unit, codes = dict(db.query(Cell.id, Cell.manager_id).all()), cell_codes(db)
    out: dict[str, dict[int, list[str]]] = {}
    for bid, d in cells_map(db).items():
        by = out.setdefault(bid, {1: [], 2: []})
        for i in d.get("cells") or []:
            by[unit_shift(db, unit.get(i))].append(codes.get(i, f"#{i}"))
    return out


# ── task 4: the КРУ rounds a department-shift owes (leader_auto `tasker_kru`) ──
# The operator's rules, 2026-12-02: each shift runs three rounds; every card of
# a round except Холодильник and Инвентарь (not every department has them) must
# have at least ONE inspection that day — none is the fail, two are fine.

_ROUND = re.compile(r"^\s*([123])\.\d")
_START = re.compile(r"(\d{1,2}):\d{2}\s*-")
SECTIONS = (("сырье", "Сырье"), ("цехни", "Цехни текшируви"),
            ("логистика", "Логистика"), ("мойка", "Мойка"))
NOT_CHECKED = ("холодильник", "инвентар")


def kru_card(name: str) -> Optional[tuple[int, str]]:
    """(round, section) of a numbered КРУ card task 4 judges, else None —
    Холодильник, Инвентарь and the unnumbered extra cards («Мойка 13:30 -
    14:30») are never required."""
    low = clean(name).casefold()
    m = _ROUND.match(low)
    if not m or any(w in low for w in NOT_CHECKED):
        return None
    sec = next((label for key, label in SECTIONS if key in low), None)
    return (int(m.group(1)), sec) if sec else None


def _start_hour(name: str) -> Optional[int]:
    m = _START.search(name or "")
    return int(m.group(1)) if m else None


def kru_done(branches: list[dict], branch_id: str, shift: int,
             hours: Optional[range] = None) -> set[tuple[int, str]]:
    """The (round, section) cards of one department-shift that carry an
    inspection in `branches` (one Tasker day), cut to cards starting within
    `hours` when given — a night reads 12–23 on its day and 0–11 the next."""
    out = set()
    for b in branches:
        if str(b.get("branch_id") or "") != branch_id:
            continue
        for cl in _items(b.get("checklists") or []):
            if KRU_TYPES.get(clean(cl.get("type_name")).casefold()) != shift:
                continue
            name = clean(cl.get("checklist_name"))
            key = kru_card(name)
            if key is None or not (cl.get("daily") or num(cl.get("total_revisions"))):
                continue
            if hours is not None and _start_hour(name) not in hours:
                continue
            out.add(key)
    return out


def kru_required(recent: list[dict], older: list[dict], branch_id: str,
                 shift: int, removed: set[tuple[int, str]] = frozenset()) -> list[tuple[int, str]]:
    """The numbered cards a department-shift OWES: each (round, section) card
    Tasker has recorded over the 90 days read (`recent` = the last 30, `older`
    = the 60 before), in a section inspected over the last 30. Nothing
    recorded in the last 30 days (a new department, one with no КРУ card) =
    all twelve, as the operator ruled.

    A department owes the cards it HAS, never rounds × sections (2026-12-08):
    «Хлеб отдель А2761»'s night has no «3.6 Мойка», «Цех Фасовка 2.21»
    numbers only rounds 2 and 3 (its third round is unnumbered, at 16:30) and
    «Кекс отдел А2751»'s night has only round 2 — each was failed every day
    for cards that do not exist.

    `removed` (`removed_on`) are cards Tasker's admin took away from the
    department: never owed, whatever the history says (2026-12-12)."""
    # shortcut: Tasker's API lists only cards that were inspected, so a card
    # never recorded in 90 days is not owed, and a retired card stays owed for
    # up to 90 days unless a person lists it as removed on /panel/tasker;
    # upgrade when Tasker sends each department's card list.
    seen = kru_done(recent, branch_id, shift)
    if not seen:
        return [(r, label) for r in (1, 2, 3) for _, label in SECTIONS if (r, label) not in removed]
    secs = {sec for _, sec in seen}
    have = seen | kru_done(older, branch_id, shift)
    return [(r, label) for r in (1, 2, 3) for _, label in SECTIONS
            if label in secs and (r, label) in have and (r, label) not in removed]


def kru_missing(done: set[tuple[int, str]], required: list[tuple[int, str]]) -> list[str]:
    """The cards owed (`kru_required`) minus what was inspected, «1. Сырье»."""
    return [f"{r}. {sec}" for r, sec in required if (r, sec) not in done]


def any_kru(branches: list[dict], shift: int) -> bool:
    """Does a Tasker day carry ANY КРУ card of this shift, fleet-wide? None at
    all is Tasker not answering, never every department failing at once."""
    return any(KRU_TYPES.get(clean(cl.get("type_name")).casefold()) == shift
               for b in branches for cl in _items(b.get("checklists") or []))


# One read per period for every leader a pass checks (the sweep runs every
# minute; Tasker allows 60 requests a minute). A failure is kept too, briefly.
_CACHE: dict[tuple[str, str], tuple[float, Any]] = {}
FAIL_TTL_S = 120.0


def cached_daily(db: Session, frm, to, ttl_s: float) -> list[dict]:
    key = (frm.isoformat(), to.isoformat())
    hit = _CACHE.get(key)
    if hit is not None:
        age, val = time.monotonic() - hit[0], hit[1]
        if isinstance(val, TaskerError) and age < FAIL_TTL_S:
            raise val
        if not isinstance(val, TaskerError) and age < ttl_s:
            return val
    if len(_CACHE) > 32:
        _CACHE.clear()
    try:
        val = _checklists_daily(db, frm, to)
    except TaskerError as e:
        _CACHE[key] = (time.monotonic(), e)
        raise
    _CACHE[key] = (time.monotonic(), val)
    return val


HISTORY_PIECE_DAYS = 31     # one Tasker read per piece, well inside the 93-day limit
HISTORY_TTL_S = 3600.0


def kru_history(db: Session, frm, to) -> dict:
    """Every КРУ card's inspected DAYS over a period of any length, read in
    pieces: {"names": {branch_id: department}, "cards": {branch_id: {shift:
    [card names]}}, "days": {branch_id: {shift: {Tasker day: [card indexes]}}},
    "types": {type name: {day: inspections}}} — `types` covers every checklist
    type, so a stretch before the КРУ types were in use reads as such."""
    names: dict[str, str] = {}
    cards: dict[str, dict[int, list[str]]] = {}
    days: dict[str, dict[int, dict[str, set[int]]]] = {}
    types: dict[str, dict[str, int]] = {}
    start = frm
    while start <= to:
        end = min(to, start + timedelta(days=HISTORY_PIECE_DAYS - 1))
        for b in cached_daily(db, start, end, HISTORY_TTL_S):
            bid = str(b.get("branch_id") or "")
            names[bid] = clean(b.get("branch_name")) or bid
            for cl in _items(b.get("checklists") or []):
                tname = clean(cl.get("type_name")) or "—"
                shift = KRU_TYPES.get(tname.casefold())
                name = clean(cl.get("checklist_name"))
                for e in _items(cl.get("daily") or []):
                    day = str(e.get("day") or "")[:10]
                    if not day:
                        continue
                    per = types.setdefault(tname, {})
                    per[day] = per.get(day, 0) + 1
                    if shift:
                        lst = cards.setdefault(bid, {}).setdefault(shift, [])
                        if name not in lst:
                            lst.append(name)
                        (days.setdefault(bid, {}).setdefault(shift, {})
                         .setdefault(day, set()).add(lst.index(name)))
        start = end + timedelta(days=1)
    return {"from": frm.isoformat(), "to": to.isoformat(), "names": names, "cards": cards,
            "days": {b: {s: {d: sorted(ix) for d, ix in sorted(per.items())}
                         for s, per in by.items()} for b, by in days.items()},
            "types": types}


def branch_of_cells(db: Session) -> dict[int, tuple[str, str]]:
    """cells.id → (branch_id, department name), off the stored map."""
    return {i: (bid, d.get("name") or bid)
            for bid, d in cells_map(db).items() for i in d.get("cells") or []}


def card_lists(db: Session) -> list[dict]:
    """Tasker's `/checklists/cards` (2026-12-17): every department's obxod
    cards, inspected or not, each with `is_active`, `type_is_active`,
    `is_removed` and `removed_at` — a removed card stays listed with its date."""
    cfg = config(db)
    if not cfg["token_set"] or cfg["token"] is None:
        raise TaskerError("no_token", "no readable Tasker token is stored")
    with client(cfg) as c:
        return _items(call(c, "/checklists/cards", timeout=CATALOG_TIMEOUT_S))


def card_overview(db: Session) -> dict:
    """What `/checklists/cards` answers, read live: the fields it carries,
    every checklist type with its counts, and each department-shift's КРУ
    cards as task 4 reads them (`kru_card`)."""
    bkeys: set[str] = set()
    ckeys: set[str] = set()
    types: dict[str, Counter] = {}
    kru = []
    raw = card_lists(db)
    for b in raw:
        bkeys |= set(b)
        per: dict[int, list[dict]] = {}
        for cl in _items(b.get("checklists") or []):
            ckeys |= set(cl)
            tname = clean(cl.get("type_name")) or "—"
            t = types.setdefault(tname, Counter())
            t["cards"] += 1
            t["active"] += cl.get("is_active") is True
            t["type_off"] += cl.get("type_is_active") is False
            t["removed"] += cl.get("is_removed") is True
            shift = KRU_TYPES.get(tname.casefold())
            if shift:
                key = kru_card(clean(cl.get("checklist_name")))
                per.setdefault(shift, []).append({
                    "name": clean(cl.get("checklist_name")),
                    "card": f"{key[0]}. {key[1]}" if key else None,
                    "is_active": cl.get("is_active"), "type_is_active": cl.get("type_is_active"),
                    "is_removed": cl.get("is_removed"), "removed_at": cl.get("removed_at")})
        for shift, cards in sorted(per.items()):
            kru.append({"branch_id": str(b.get("branch_id") or ""),
                        "department": clean(b.get("branch_name")), "shift": shift,
                        "cards": sorted(cards, key=lambda c: c["name"].casefold())})
    kru.sort(key=lambda r: (r["department"].casefold(), r["shift"]))
    return {"at": datetime.now(TZ).isoformat(timespec="seconds"), "departments": len(raw),
            "keys": {"department": sorted(bkeys), "card": sorted(ckeys)},
            "types": [{"name": k, **v} for k, v in sorted(types.items(), key=lambda kv: kv[0].casefold())],
            "no_kru": sorted(clean(b.get("branch_name")) for b in raw
                             if not any(r["branch_id"] == str(b.get("branch_id") or "") for r in kru)),
            "kru": kru}


def kru_cards(db: Session, day=None) -> dict:
    """Every КРУ card of ONE day (default: yesterday, Tashkent)."""
    day = day or (datetime.now(TZ).date() - timedelta(days=1))
    rows = kru_rows(_checklists_daily(db, day, day), _cells_by_shift(db))
    return {"day": day.isoformat(), "count": len(rows),
            "departments": len({r["department"] for r in rows}), "cards": rows}


def run_test(db: Session, actor: str = "") -> dict:
    """Call the three endpoints for YESTERDAY and count what comes back."""
    from app.services import turnover

    started = time.monotonic()
    deadline = started + BUDGET_S
    cfg = config(db)
    day = (datetime.now(TZ).date() - timedelta(days=1)).isoformat()
    result: dict[str, Any] = {"at": datetime.now(TZ).isoformat(timespec="seconds"),
                              "by": actor, "base": cfg["base"], "day": day, "steps": []}
    if not cfg["token_set"] or cfg["token"] is None:
        result.update(ok=False, verdict="no_token" if not cfg["token_set"] else "token_unreadable")
        return _finish(db, result, started)

    cmap = turnover.cell_map(db)
    rows: dict[str, dict] = {}
    steps = result["steps"]
    params = {"start_date": day, "finish_date": day}
    with client(cfg) as c:
        step: dict[str, Any] = {"key": "departments"}
        try:
            raw = call(c, "/departments")
            _put(db, K_DEPTS_RAW, json.dumps({"at": result["at"], "body": raw}, ensure_ascii=False))
            keys: set[str] = set()
            for d in _items(raw):
                keys |= set(d)
                name = clean(d.get("branch_name"))
                cell = match_cell(name, cmap)
                rows[str(d.get("branch_id") or "")] = {
                    "id": str(d.get("branch_id") or ""), "name": name,
                    "cell": cell["code"] if cell else None, "cell_id": cell["id"] if cell else None,
                    "value": None, "revisions": None, "checklists": None}
            step.update(ok=True, total=len(rows), keys=sorted(keys),
                        matched=sum(1 for r in rows.values() if r["cell"]))
        except TaskerError as e:
            step.update(_fail(e))
        steps.append(step)

        if step.get("ok"):
            step = {"key": "daily"}
            try:
                vals, revisions = [], 0
                for b in _items(call(c, "/daily", params)):
                    v = next((num(x.get("value")) for x in _items(b.get("daily") or [])
                              if x.get("day") == day), None)
                    n = int(num(b.get("total_revisions")) or 0)
                    revisions += n
                    r = rows.get(str(b.get("branch_id") or ""))
                    if r is not None:
                        r["value"], r["revisions"] = v, n
                    if v is not None:
                        vals.append(v)
                step.update(ok=True, with_value=len(vals), revisions=revisions,
                            min=min(vals) if vals else None,
                            avg=round(sum(vals) / len(vals), 2) if vals else None)
            except TaskerError as e:
                step.update(_fail(e))
            steps.append(step)

        if step.get("ok") or step.get("code") not in _FATAL:
            step = {"key": "checklists"}
            try:
                left = max(5.0, deadline - time.monotonic())
                types: Counter = Counter()
                obxod: Counter = Counter()
                total = uninspected = 0
                cl_keys: set[str] = set()
                for b in _items(call(c, "/checklists/daily", params, timeout=left)):
                    lists = _items(b.get("checklists") or [])
                    total += len(lists)
                    # Does Tasker list a checklist nobody inspected that day?
                    uninspected += sum(1 for cl in lists if not cl.get("daily")
                                       and not num(cl.get("total_revisions")))
                    for cl in lists:
                        cl_keys |= set(cl)
                    r = rows.get(str(b.get("branch_id") or ""))
                    if r is not None:
                        r["checklists"] = len(lists)
                    for cl in lists:
                        types[clean(cl.get("type_name")) or "—"] += 1
                        name = clean(cl.get("checklist_name"))
                        if "обход" in name.casefold():
                            obxod[name] += 1
                step.update(ok=True, total=total, uninspected=uninspected, keys=sorted(cl_keys),
                            types=[{"name": k, "count": v} for k, v in types.most_common(20)],
                            obxod=[{"name": k, "count": v} for k, v in obxod.most_common(10)])
            except TaskerError as e:
                step.update(_fail(e))
            steps.append(step)

    result["departments"] = sorted(rows.values(), key=lambda r: r["name"].casefold())
    first = steps[0] if steps else {}
    if first.get("code") == "unauthorized":
        verdict = "unauthorized"
    elif not first.get("ok"):
        verdict = "failed"
    elif not first.get("total"):
        verdict = "no_departments"
    elif any(not s.get("ok") for s in steps):
        verdict = "partial"
    else:
        verdict = "ok"
    result.update(ok=verdict == "ok", verdict=verdict)
    return _finish(db, result, started)


def _finish(db: Session, result: dict, started: float) -> dict:
    result["ms"] = int((time.monotonic() - started) * 1000)
    try:
        _put(db, K_LAST_TEST, json.dumps(result, ensure_ascii=False))
        db.commit()
    except Exception:
        db.rollback()
        log.exception("tasker: could not store the test result")
    log.info("tasker test: %s in %s ms", result.get("verdict"), result["ms"])
    return result
