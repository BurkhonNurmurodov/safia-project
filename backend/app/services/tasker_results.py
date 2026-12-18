"""«Tasker natijalari» (`/tasker-results`, 2026-12-02): one Tasker department's
КРУ score day by day over a month (docs/tasker.md, «Tasker natijalari»).

A department is a row of the stored map (`tasker.cells_map`); its cells place it
on a plant, a shift and a brigadir. The score is Tasker's own arithmetic over
the two КРУ types only — the ones task 4 reads: a shift-day is the mean of its
КРУ cards' day values, a department-day the mean over the shifts asked of each
shift-day (Tasker's «mean over task types»). A night is its day's cards starting
12:00–23:59 plus the next day's starting 00:00–11:59, as task 4 reads it. A day
with no inspection is ABSENT, never 0.

KRU's OWN audits ride beside it (2026-12-02, the operator: «that chart was meant
to compare their own scores with KRU's actual scores»): the panel's «По дням»
for the KRU type (every audit, 100 % ones too — `panel_audit_days` kind 'kru'),
each audit placed on its cell by the audit KPI's rule
(`tech_audit.division_keys`) — AXO's areas on none (`AXO_WORKSHOP`,
2026-12-16) — a day = the mean over the shifts asked of each
shift's audits that day — Tasker's own arithmetic. KRU audits a department 1–5
times a month, so its line joins few dots. The page sets the two averages side
by side with their difference.

Which numbered КРУ cards each shift-day inspected is kept beside the scores
(2026-12-17, the operator: «Show missed rounds» — Мясной Отдел's 16 Dec read
100 % with its whole first round missing, and every leader of it lost task 4):
the page sets them against the cards Tasker's own list says the department
owes (task 4's rule, `tasker.kru_required`) and names each round left out
(`obxod`).
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
from calendar import monthrange
from datetime import date, datetime, timedelta
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.services import tasker
from app.services.verifix import TZ, _put
from app import test_world

log = logging.getLogger(__name__)

# A month's scores are KEPT (2026-12-02, the operator: «switching months are
# taking soo long»): one Tasker read of a month holds EVERY department, so it is
# stored whole — `app_settings` `tasker_month:YYYY-MM`, each department's
# shift-day scores — and a department or month switch reads the store. A month
# read more than CLOSED_AFTER days past its last night is final; the month in
# progress is re-read once LIVE_TTL_S old, served from the store meanwhile for
# up to STALE_S while a re-read runs behind it. Opening a month warms the one
# before it, so stepping back finds it kept.
K_MONTH = "tasker_month:"
CLOSED_AFTER = 2          # days
LIVE_TTL_S = 600.0        # the month in progress: as fresh as task 4's day cache
STALE_S = 2 * 3600.0      # older than this, a request waits for the re-read
# A kept month carries `cards` from FORMAT 2 (2026-12-17); one kept before it
# is read again the first time the page opens it.
FORMAT = 2

_LOCKS: dict[str, threading.Lock] = {}
_GUARD = threading.Lock()
_BEHIND: set[str] = set()   # months being read in the background


def departments(db: Session, unit_ids: Optional[Iterable[int]] = None) -> list[dict]:
    """Every department on the map with its cells — each cell's unit, the
    unit's shift and plant. `unit_ids` (None = all) keeps only cells of those
    units; a department left with none is dropped."""
    from app.models import Cell, Manager
    from app.services.leader_shift import unit_shift

    keep = set(unit_ids) if unit_ids is not None else None
    cells = {c.id: c for c in db.query(Cell.id, Cell.verifix_code, Cell.manager_id).all()}
    units = {m.id: m for m in db.query(Manager.id, Manager.name, Manager.factory_id).all()}
    shifts: dict = {}          # a unit's shift, read once — a department lists several of its cells

    def shift_of(mid):
        if mid not in shifts:
            shifts[mid] = unit_shift(db, mid)
        return shifts[mid]
    out = []
    for bid, d in tasker.cells_map(db).items():
        rows = []
        for i in d.get("cells") or []:
            c = cells.get(i)
            if c is None or (keep is not None and c.manager_id not in keep):
                continue
            m = units.get(c.manager_id)
            rows.append({"id": c.id, "code": c.verifix_code, "unit_id": c.manager_id,
                         "unit": m.name if m else None, "factory_id": m.factory_id if m else None,
                         "shift": shift_of(c.manager_id)})
        if rows:
            rows.sort(key=lambda r: r["code"] or "")
            out.append({"id": bid, "name": d.get("name") or bid, "cells": rows})
    out.sort(key=lambda r: r["name"].casefold())
    return out


def shift_scores(branches: list[dict], first: date, last: date) -> dict[str, dict[str, dict[str, float]]]:
    """{branch_id: {"1" | "2": {iso day: mean of that shift-day's КРУ card
    values}}} for `first`…`last`, every department at once."""
    per: dict[tuple[str, int, date], list[float]] = {}
    for b in branches:
        bid = str(b.get("branch_id") or "")
        for cl in tasker._items(b.get("checklists") or []):
            shift = tasker.KRU_TYPES.get(tasker.clean(cl.get("type_name")).casefold())
            if not shift:
                continue
            hour = tasker._start_hour(tasker.clean(cl.get("checklist_name")))
            for x in tasker._items(cl.get("daily") or []):
                v = tasker.num(x.get("value"))
                try:
                    d = date.fromisoformat(str(x.get("day"))[:10])
                except ValueError:
                    continue
                if v is None:
                    continue
                if shift == 2 and hour is not None and hour < 12:
                    d -= timedelta(days=1)   # 00:30 round of the night before
                if first <= d <= last:
                    per.setdefault((bid, shift, d), []).append(v)
    out: dict[str, dict[str, dict[str, float]]] = {}
    for (bid, shift, d), vals in per.items():
        out.setdefault(bid, {}).setdefault(str(shift), {})[d.isoformat()] = round(sum(vals) / len(vals), 6)
    return out


# Task 4's twelve cards — rounds 1–3 × the four judged sections — one bit each:
# a shift-day's inspected cards are kept as one number (`shift_cards`).
CARD_KEYS = [(r, label) for r in (1, 2, 3) for _key, label in tasker.SECTIONS]
_BIT = {k: i for i, k in enumerate(CARD_KEYS)}


def shift_cards(branches: list[dict], first: date, last: date) -> dict[str, dict[str, dict[str, int]]]:
    """{branch_id: {"1" | "2": {iso day: bits of the numbered cards inspected}}}
    for `first`…`last`, read as task 4 reads a day (`tasker.kru_done`): the
    numbered cards of the four judged sections only (`kru_card`), a night its
    day's cards starting 12–23 plus the next day's starting 0–11 — a night
    card with no start hour is not read."""
    out: dict[str, dict[str, dict[str, int]]] = {}
    for b in branches:
        bid = str(b.get("branch_id") or "")
        for cl in tasker._items(b.get("checklists") or []):
            shift = tasker.KRU_TYPES.get(tasker.clean(cl.get("type_name")).casefold())
            if not shift:
                continue
            name = tasker.clean(cl.get("checklist_name"))
            key = tasker.kru_card(name)
            hour = tasker._start_hour(name)
            if key is None or (shift == 2 and hour is None):
                continue
            for x in tasker._items(cl.get("daily") or []):
                try:
                    d = date.fromisoformat(str(x.get("day"))[:10])
                except ValueError:
                    continue
                if shift == 2 and hour < 12:
                    d -= timedelta(days=1)   # the 00:30 round of the night before
                if first <= d <= last:
                    per = out.setdefault(bid, {}).setdefault(str(shift), {})
                    per[d.isoformat()] = per.get(d.isoformat(), 0) | (1 << _BIT[key])
    return out


def combine(by_shift: dict, shifts: set[int]) -> dict[str, float]:
    """A department-day = the mean over the shifts asked of each shift-day."""
    by_day: dict[str, list[float]] = {}
    for s in shifts:
        for d, v in (by_shift.get(str(s)) or {}).items():
            by_day.setdefault(d, []).append(v)
    return {d: round(sum(v) / len(v), 2) for d, v in sorted(by_day.items())}


def day_scores(branches: list[dict], branch_id: str, shifts: set[int],
               first: date, last: date) -> dict[str, float]:
    """{iso day: score} for `first`…`last` — absent days are left out."""
    return combine(shift_scores(branches, first, last).get(branch_id, {}), shifts)


# ── the kept months ──────────────────────────────────────────────────────────

def _last(first: date) -> date:
    return first.replace(day=monthrange(first.year, first.month)[1])


def _key(first: date) -> str:
    return K_MONTH + first.strftime("%Y-%m")


def _load(db: Session, first: date) -> Optional[dict]:
    from app.models import AppSetting
    # A column read, never the ORM row: another thread may have just written it.
    raw = db.query(AppSetting.value).filter(AppSetting.key == _key(first)).scalar()
    try:
        rec = json.loads(raw) if raw else None
        rec["at"] = datetime.fromisoformat(rec["read_at"])
        return rec
    except (TypeError, ValueError, KeyError):
        return None


def _current(rec: Optional[dict]) -> bool:
    """A kept month of this FORMAT — one kept before it has no `cards`."""
    return rec is not None and rec.get("format") == FORMAT


def _closed(first: date, at: datetime) -> bool:
    return at.date() > _last(first) + timedelta(days=CLOSED_AFTER)


def _age(rec: dict, now: datetime) -> float:
    return (now - rec["at"]).total_seconds()


def read(db: Session, first: date) -> dict:
    """Read the month from Tasker and keep it; one read per month at a time —
    a second caller waits for the first and takes what it kept."""
    key = _key(first)
    with _GUARD:
        lock = _LOCKS.setdefault(key, threading.Lock())
    with lock:
        now = datetime.now(TZ)
        rec = _load(db, first)
        if _current(rec) and (_closed(first, rec["at"]) or _age(rec, now) < LIVE_TTL_S):
            return rec
        last = _last(first)
        to = min(last + timedelta(days=1), now.date())   # the last night's 00:30 round
        branches = tasker._checklists_daily(db, first, to)
        scores = shift_scores(branches, first, last)
        cards = shift_cards(branches, first, last)
        stamp = now.isoformat(timespec="seconds")
        _put(db, key, json.dumps({"read_at": stamp, "format": FORMAT, "scores": scores, "cards": cards},
                                 ensure_ascii=False, separators=(",", ":")))
        db.commit()
        return {"read_at": stamp, "at": now, "format": FORMAT, "scores": scores, "cards": cards}


def _behind(first: date) -> None:
    """Read `first` on a thread of its own, unless it is kept fresh already."""
    key = _key(first)
    with _GUARD:
        if key in _BEHIND:
            return
        _BEHIND.add(key)

    def run():
        from app.database import SessionLocal
        db = SessionLocal()
        try:
            read(db, first)
        except Exception:
            db.rollback()
            log.warning("tasker results: reading %s behind failed", key, exc_info=True)
        finally:
            db.close()
            with _GUARD:
                _BEHIND.discard(key)

    threading.Thread(target=run, daemon=True, name=f"tasker-month-{key}").start()


def kept(db: Session, first: date) -> Optional[dict]:
    """The month's scores from the store — read from Tasker only when there are
    none, or the month in progress is older than STALE_S; a merely old one is
    served and re-read behind. Opening a month warms the month before it."""
    now = datetime.now(TZ)
    rec = _load(db, first)
    if not _current(rec) or (not _closed(first, rec["at"]) and _age(rec, now) >= STALE_S):
        try:
            rec = read(db, first)
        except tasker.TaskerError:
            if rec is None:
                raise
            db.rollback()   # Tasker failed: the kept copy is better than nothing
    elif not _closed(first, rec["at"]) and _age(rec, now) >= LIVE_TTL_S:
        _behind(first)
    prev = (first - timedelta(days=1)).replace(day=1)
    before = _load(db, prev)
    if not _current(before) or not _closed(prev, before["at"]):
        if not _current(before) or _age(before, now) >= LIVE_TTL_S:
            _behind(prev)
    return rec


# ── KRU's own audits (the panel's «По дням», kind 'kru') ─────────────────────
# A month whose KRU «По дням» was never read (a month before 2026-12-02, or one
# no clock reached) is read from the panel on a thread when the page asks for
# it; a failed read is tried again only after KRU_RETRY_S.
KRU_RETRY_S = 900.0
_KRU_TRIED: dict[str, float] = {}
_KRU_BEHIND: set[str] = set()


def _kru_behind(first: date) -> bool:
    """Read KRU's month `first` from the panel on a thread of its own. True
    while a read runs (or was just started), False while a failed one waits
    out KRU_RETRY_S."""
    key = first.strftime("%Y-%m")
    with _GUARD:
        if key in _KRU_BEHIND:
            return True
        tried = _KRU_TRIED.get(key)
        if tried is not None and time.monotonic() - tried < KRU_RETRY_S:
            return False
        _KRU_BEHIND.add(key)
        _KRU_TRIED[key] = time.monotonic()

    def run():
        from app.database import SessionLocal
        from app.services import panel_audits
        db = SessionLocal()
        try:
            res = panel_audits.refresh(db, ["kru"], [first], actor="tasker-results", auto=True)
            if res.get("code") == "busy":   # another read held the panel: the next ask tries again
                with _GUARD:
                    _KRU_TRIED.pop(key, None)
        except Exception:
            db.rollback()
            log.warning("tasker results: reading KRU %s failed", key, exc_info=True)
        finally:
            db.close()
            with _GUARD:
                _KRU_BEHIND.discard(key)

    threading.Thread(target=run, daemon=True, name=f"tasker-kru-{key}").start()
    return True


# AXO's own areas on the panel («1 - Ахо бисконти 8911 (кру)», ids 347–418 in
# December 2026) carry the code of the cell they stand at, so the placement rule
# put AXO's audit on that cell's department. The operator, 2026-12-16, after
# Maksumov Sanjar's 15 Dec dot (54.05, «not ours»): «leave «Ахо» audits out of
# KRU scoring in by_cell». The WORD «Ахо» in the panel's name, any case — the
# «Auditlar» register still places them (`division_keys` is unchanged).
AXO_WORKSHOP = re.compile(r"\bахо\b", re.IGNORECASE)


def by_cell(audits: list[dict], cmap: dict) -> dict:
    """{cell id: [audits placed on it]} — every «По дням» row {id, day, workshop,
    workshop_id, rating} placed by the audit KPI's rule
    (`tech_audit.division_keys`) against `cmap`, AXO's areas (`AXO_WORKSHOP`)
    on no cell. Placed once, read per department (`kru_scores`, «Hisobotlar»'
    `averages`, «Brigadirlar reytingi»' `unit_dots`)."""
    from app.services.tech_audit import division_keys

    out: dict = {}
    for a in audits:
        if AXO_WORKSHOP.search(a.get("workshop") or ""):
            continue
        for k in division_keys({"division": a.get("workshop") or "", "workshop_id": a.get("workshop_id")}, cmap):
            out.setdefault(cmap[k].get("id"), []).append(a)
    return out


def kru_days(placed: dict, cells: list[dict], shifts: set[int],
             first: date, last: date) -> tuple[dict[str, float], dict]:
    """({iso day: KRU score}, {(day, score): day}) over the audits `placed`
    (`by_cell`) on `cells` — each with its `shift` — on a shift asked. KRU
    rates the DEPARTMENT, not the cell (2026-12-05, the operator): the panel
    writes one audit onto a row per cell, so the department's rows of ONE date
    and ONE score are one audit. A shift-day is the mean of its audits, a day
    the mean over the shifts asked (`combine`)."""
    per: dict[tuple[int, date], set[float]] = {}
    for c in cells:
        s = c.get("shift")
        if s not in shifts:
            continue
        for a in placed.get(c.get("id")) or ():
            if first <= a["day"] <= last:
                per.setdefault((s, a["day"]), set()).add(round(float(a["rating"]), 2))
    by_shift: dict[str, dict[str, float]] = {}
    for (s, d), vals in per.items():
        by_shift.setdefault(str(s), {})[d.isoformat()] = sum(vals) / len(vals)
    return combine(by_shift, shifts), {(d, v): d for (_s, d), vals in per.items() for v in vals}


def kru_scores(audits: list[dict], cmap: dict, cells: list[dict], shifts: set[int],
               first: date, last: date) -> tuple[dict[str, float], int]:
    """({iso day: KRU score}, audits counted) — `audits` are «По дням» rows
    {id, day, workshop, workshop_id, rating}; one counts for the department
    when the cell it is placed on is one of `cells` on a shift asked, and the
    department's rows of one date and one score count once (`kru_days`)."""
    scores, ids = kru_days(by_cell(audits, cmap), cells, shifts, first, last)
    return scores, len(ids)


def kru(db: Session, cells: list[dict], first: date, shifts: set[int]) -> dict:
    """KRU's day scores of the department's `cells` over month `first`.
    `status`: ok · reading (never read — a read runs behind) · no_login ·
    error (never read well; `error` is the panel's code). Never raises."""
    from app.services import panel_audits

    out = {"status": "ok", "scores": {}, "average": None, "audits": 0, "read_at": None}
    try:
        slot, rows = panel_audits.days_of(db, "kru", first)
        if slot is None:
            login = panel_audits.configured(db)
            if not login["configured"] or login["refused"] or login["readable"] is False:
                return {**out, "status": "no_login"}
            reading = _kru_behind(first)
            st = (panel_audits.state(db)["months"].get("kru") or {}).get(panel_audits._mkey(first)) or {}
            return {**out, "status": "reading" if reading else "error", "error": st.get("days_error")}
        last = _last(first)
        audits = [{"id": r.id, "day": r.day, "workshop": r.workshop, "workshop_id": r.workshop_id,
                   "rating": r.rating} for r in rows]
        scores, n = kru_scores(audits, panel_audits._cmap(db, last), cells, shifts, first, last)
        vals = list(scores.values())
        return {**out, "scores": scores, "average": round(sum(vals) / len(vals), 2) if vals else None,
                "audits": n, "read_at": slot.get("days_at"), "stale": slot.get("days_error")}
    except Exception as exc:  # noqa: BLE001 — KRU's line must never take Tasker's down with it
        db.rollback()
        log.warning("tasker results: KRU %s failed", first, exc_info=True)
        return {**out, "status": "error", "error": type(exc).__name__}


def _mean1(vals: list[float]) -> Optional[float]:
    return round(sum(vals) / len(vals), 1) if vals else None


def averages(db: Session, first: date, unit_ids: Optional[Iterable[int]] = None,
             shift: Optional[int] = None) -> dict:
    """«Hisobotlar»' «Tasker o'rtachasi» and «KRU o'rtachasi» (the operator,
    2026-12-03) — over EVERY department the scope reaches, the mean of every
    dot this page draws: each department-day of Tasker's self-score, and each
    of KRU's audit days. One department's two figures are therefore the
    page's own two averages (to one decimal, as the page shows them).

    A department's cells are those of `unit_ids` (None = every unit) on
    `shift` (None = both); its cards and KRU's audits are read for their shift
    when those cells share one, else for both — the page's rule
    (`TaskerResults.jsx` `deptShifts`). Reads only what is KEPT: a Tasker month
    never read, or the running one older than LIVE_TTL_S, is read behind
    (`_behind`), a KRU month never read likewise (`_kru_behind`, only with a
    usable panel login), and each figure is None until it lands. Never raises.

    {tasker, kru, departments, tasker_days, kru_days}"""
    from app.services import panel_audits

    out = {"tasker": None, "kru": None, "departments": 0, "tasker_days": 0, "kru_days": 0}
    now = datetime.now(TZ)
    if first > now.date():
        return out
    last = _last(first)
    depts: list[tuple[str, list[dict], set[int]]] = []
    try:
        for d in departments(db, unit_ids):
            cells = [c for c in d["cells"] if shift is None or c.get("shift") == shift]
            if not cells:
                continue
            s = {c.get("shift") for c in cells}
            depts.append((d["id"], cells, s if len(s) == 1 and s <= {1, 2} else {1, 2}))
    except Exception:  # noqa: BLE001 — no department map: both «—»
        db.rollback()
        log.warning("tasker averages: the departments of %s failed", first, exc_info=True)
        return out
    out["departments"] = len(depts)
    if not depts:
        return out

    try:
        rec = _load(db, first)
        if rec is None or (not _closed(first, rec["at"]) and _age(rec, now) >= LIVE_TTL_S):
            _behind(first)
        if rec is not None:
            scores = rec.get("scores") or {}
            dots = [v for bid, _cells, sh in depts for v in combine(scores.get(bid) or {}, sh).values()]
            out.update(tasker=_mean1(dots), tasker_days=len(dots))
    except Exception:  # noqa: BLE001 — Tasker's figure only
        db.rollback()
        log.warning("tasker averages: Tasker %s failed", first, exc_info=True)

    try:
        slot, rows = panel_audits.days_of(db, "kru", first)
        if slot is None:
            login = panel_audits.configured(db)
            if login["configured"] and not login["refused"] and login["readable"] is not False:
                _kru_behind(first)
        else:
            audits = [{"id": r.id, "day": r.day, "workshop": r.workshop, "workshop_id": r.workshop_id,
                       "rating": r.rating} for r in rows]
            cmap = panel_audits._cmap(db, last)
            dots = [v for _bid, cells, sh in depts
                    for v in kru_scores(audits, cmap, cells, sh, first, last)[0].values()]
            out.update(kru=_mean1(dots), kru_days=len(dots))
    except Exception:  # noqa: BLE001 — KRU's figure only
        db.rollback()
        log.warning("tasker averages: KRU %s failed", first, exc_info=True)
    return out


# ── «Brigadirlar reytingi» (2026-12-03) ─────────────────────────────────────
# The board ranks every unit by Tasker's self-score and KRU's audits too (the
# operator: «add Tasker, KRU and Tech audit»). It reads only what is KEPT, and
# asks Tasker or the panel for nothing before READ_FROM — the first month the
# platform takes Tasker's record as a fact (task 4 was taken back from 1 Sep
# 2026 on it). A month kept from before it is still read.
READ_FROM = date(2026, 9, 1)
PANEL_MONTHS = 6            # a panel read covers at most this many months (`panel_audits.MAX_MONTHS`)
_WARMING = False
_PANEL_TRIED: dict[tuple[str, str], float] = {}


def _months(d_from: date, d_to: date) -> list[date]:
    out, m = [], d_from.replace(day=1)
    while m <= d_to:
        out.append(m)
        m = (m + timedelta(days=32)).replace(day=1)
    return out


def unit_dots(db: Session, unit_ids: Iterable[int], d_from: date, d_to: date) -> dict:
    """«Brigadirlar reytingi»' Tasker and KRU, per UNIT: the dots «Tasker
    natijalari» draws for every department holding the unit's cells — each
    department-day of Tasker's self-score and each of KRU's audit days — the
    department cut to the unit's cells and read for their shift (the page's
    `deptShifts` rule). A unit's month is therefore «Hisobotlar»' «Tasker» and
    «KRU» with that brigadir picked (`averages`). A cell is its unit's as the
    map stands now, for every month — `averages`' reading too.

    Reads only what is KEPT and never raises; what it found missing or old
    comes back in `want` for `warm`.

    {"tasker": {unit: [(day, score)]}, "kru": {unit: [(day, score)]},
     "kru_audits": {unit: {audit id: day}}, "want": {"tasker": [months], "kru": [months]}}"""
    from app.services import panel_audits

    out: dict = {"tasker": {}, "kru": {}, "kru_audits": {}, "want": {"tasker": [], "kru": []}}
    now = datetime.now(TZ)
    months = _months(d_from, min(d_to, now.date()))
    if not months:
        return out
    try:
        pairs: list[tuple[str, int, list[dict], set[int]]] = []   # department, unit, its cells there, shifts
        for d in departments(db, unit_ids):
            mine: dict[int, list[dict]] = {}
            for c in d["cells"]:
                mine.setdefault(c["unit_id"], []).append(c)
            for uid, cells in mine.items():
                s = {c.get("shift") for c in cells}
                pairs.append((d["id"], uid, cells, s if len(s) == 1 and s <= {1, 2} else {1, 2}))
    except Exception:  # noqa: BLE001 — no department map: no Tasker or KRU figure
        db.rollback()
        log.warning("leaderboard: the Tasker departments failed", exc_info=True)
        return out
    if not pairs:
        return out

    login = None
    for first in months:
        last = _last(first)
        try:
            rec = _load(db, first)
            if rec is None:
                if first >= READ_FROM:
                    out["want"]["tasker"].append(first)
            else:
                if not _closed(first, rec["at"]) and _age(rec, now) >= LIVE_TTL_S:
                    out["want"]["tasker"].append(first)
                scores = rec.get("scores") or {}
                for bid, uid, _cells, sh in pairs:
                    for day, v in combine(scores.get(bid) or {}, sh).items():
                        out["tasker"].setdefault(uid, []).append((date.fromisoformat(day), v))
        except Exception:  # noqa: BLE001 — Tasker's figure only
            db.rollback()
            log.warning("leaderboard: Tasker %s failed", first, exc_info=True)
        try:
            slot, rows = panel_audits.days_of(db, "kru", first)
            if slot is None:
                if first >= READ_FROM:
                    if login is None:
                        cf = panel_audits.configured(db)
                        login = bool(cf["configured"] and not cf["refused"] and cf["readable"] is not False)
                    if login:
                        out["want"]["kru"].append(first)
                continue
            placed = by_cell([{"id": r.id, "day": r.day, "workshop": r.workshop, "workshop_id": r.workshop_id,
                               "rating": r.rating} for r in rows], panel_audits._cmap(db, last))
            for bid, uid, cells, sh in pairs:
                scores, ids = kru_days(placed, cells, sh, first, last)
                for day, v in scores.items():
                    out["kru"].setdefault(uid, []).append((date.fromisoformat(day), v))
                # One audit per department, date and score: two departments' never merge.
                out["kru_audits"].setdefault(uid, {}).update({(bid, *k): d for k, d in ids.items()})
        except Exception:  # noqa: BLE001 — KRU's figure only
            db.rollback()
            log.warning("leaderboard: KRU %s failed", first, exc_info=True)
    return out


def warm(tasker_months: Iterable[date], panel: dict[str, Iterable[date]]) -> None:
    """Read what a board build found missing — the Tasker months (never read,
    or the running one past LIVE_TTL_S) and the panel's «По дням» months never
    read, per kind (`kru`, `tech`) — ONE after another on a thread of its own,
    so a build never waits on Tasker or the panel and never hits them side by
    side. One warm-up at a time; a panel month whose read did not land waits
    KRU_RETRY_S before it is asked again, and a read covers the newest
    PANEL_MONTHS. The board shows the new figures on its next build."""
    if test_world.mode() == test_world.TEST:   # the test world reads no outside source (docs/test-profiles.md)
        return
    global _WARMING
    now = time.monotonic()
    with _GUARD:
        if _WARMING:
            return
        tas = sorted({m for m in tasker_months if _key(m) not in _BEHIND})
        kinds: dict[str, list[date]] = {}
        for kind, months in (panel or {}).items():
            fresh = [m for m in sorted(set(months))
                     if not (kind == "kru" and m.strftime("%Y-%m") in _KRU_BEHIND)
                     and now - _PANEL_TRIED.get((kind, m.strftime("%Y-%m")), -1e9) >= KRU_RETRY_S]
            if fresh:
                kinds[kind] = fresh[-PANEL_MONTHS:]
        if not tas and not kinds:
            return
        _WARMING = True
        for m in tas:
            _BEHIND.add(_key(m))
        for kind, months in kinds.items():
            for m in months:
                _PANEL_TRIED[(kind, m.strftime("%Y-%m"))] = now

    def run():
        global _WARMING
        from app.database import SessionLocal
        from app.services import panel_audits
        db = SessionLocal()
        try:
            for m in tas:
                try:
                    read(db, m)
                except Exception:  # noqa: BLE001
                    db.rollback()
                    log.warning("leaderboard: reading Tasker %s failed", m, exc_info=True)
            for kind, months in kinds.items():
                try:
                    res = panel_audits.refresh(db, [kind], months, actor="leaderboard", auto=True)
                    if res.get("code") == "busy":   # another read held the panel: the next build asks again
                        with _GUARD:
                            for m in months:
                                _PANEL_TRIED.pop((kind, m.strftime("%Y-%m")), None)
                except Exception:  # noqa: BLE001
                    db.rollback()
                    log.warning("leaderboard: reading the panel's %s %s failed", kind, months, exc_info=True)
        finally:
            db.close()
            with _GUARD:
                _WARMING = False
                for m in tas:
                    _BEHIND.discard(_key(m))

    threading.Thread(target=run, daemon=True, name="leaderboard-warm").start()


# ── the rounds: owed against inspected, day by day (2026-12-17) ─────────────
_HHMM = re.compile(r"(\d{1,2}):(\d{2})\s*-")
NIGHT_DONE_HOUR = 9   # a night is over once its checklist closes, 09:00 the next day


def _closed_day(shift: int, d: date, now: datetime) -> bool:
    """Is the shift-day over, so a card it left out is missed — a day shift
    once its day has passed, a night once 09:00 of the next day."""
    if shift == 2:
        nxt = d + timedelta(days=1)
        return nxt < now.date() or (nxt == now.date() and now.hour >= NIGHT_DONE_HOUR)
    return d < now.date()


def round_times(cards: list[dict], shift: int) -> dict[str, str]:
    """{round: "HH:MM"} — when each round starts, read off the card names of
    one department's list («1.2 Сырье 09:30 - 10:30»), the most common start."""
    seen: dict[int, dict[str, int]] = {}
    for b in cards:
        for cl in tasker._items(b.get("checklists") or []):
            if tasker.KRU_TYPES.get(tasker.clean(cl.get("type_name")).casefold()) != shift:
                continue
            name = tasker.clean(cl.get("checklist_name"))
            key, m = tasker.kru_card(name), _HHMM.search(name)
            if key and m and tasker.card_owed(cl, date.max.isoformat()):   # still on the list
                hhmm = f"{int(m.group(1)):02d}:{m.group(2)}"
                per = seen.setdefault(key[0], {})
                per[hhmm] = per.get(hhmm, 0) + 1
    return {str(r): max(per, key=per.get) for r, per in sorted(seen.items())}


def rounds_of(cards: list[dict], kept_cards: dict, branch_id: str, shifts: set[int],
              first: date, last: date, now: datetime) -> dict:
    """Task 4's question asked of every day of the month: the numbered cards
    the department owed on each shift (`tasker.kru_required` over Tasker's
    card list — `cards`, the department's own entry is enough) and which of
    them carry no inspection (`kept_cards`, `shift_cards`' answer for the
    department). {days: {iso: {"1" | "2": {owed, missing, open}}}, times:
    {shift: {round: "HH:MM"}}, full, judged} — a shift owing nothing that day
    is left out; `open` = the shift-day is not over yet (`_closed_day`), and
    only days whose every shift is over are judged."""
    days: dict[str, dict] = {}
    full = judged = 0
    d = first
    while d <= min(last, now.date()):
        iso, entry = d.isoformat(), {}
        for s in sorted(shifts):
            owed = tasker.kru_required(cards, branch_id, s, iso)
            if not owed:
                continue
            bits = (kept_cards.get(str(s)) or {}).get(iso, 0)
            entry[str(s)] = {"owed": [f"{r}. {sec}" for r, sec in owed],
                             "missing": [f"{r}. {sec}" for r, sec in owed if not bits & (1 << _BIT[(r, sec)])],
                             "open": not _closed_day(s, d, now)}
        if entry:
            days[iso] = entry
            if not any(v["open"] for v in entry.values()):
                judged += 1
                full += not any(v["missing"] for v in entry.values())
        d += timedelta(days=1)
    times = {str(s): round_times(cards, s) for s in sorted(shifts)}
    return {"days": days, "times": {s: t for s, t in times.items() if t}, "full": full, "judged": judged}


def obxod(db: Session, branch_id: str, rec: Optional[dict], first: date, shifts: set[int]) -> dict:
    """The month's rounds for the page (`rounds_of`). `status`: ok · old (the
    month is kept without its cards — Tasker failed to read it again) · error
    (Tasker's card list did not answer). Never raises: the score's line never
    goes down with it."""
    out = {"status": "ok", "days": {}, "times": {}, "full": 0, "judged": 0}
    if rec is None or "cards" not in rec:
        return {**out, "status": "old"}
    try:
        cards = tasker.cached_cards(db)
        if not any(tasker.any_kru(cards, s) for s in shifts):
            return {**out, "status": "error", "error": "empty"}
        mine = [b for b in cards if str(b.get("branch_id") or "") == branch_id]
        return {**out, **rounds_of(mine, (rec.get("cards") or {}).get(branch_id) or {}, branch_id,
                                   shifts, first, _last(first), datetime.now(TZ))}
    except tasker.TaskerError as e:
        return {**out, "status": "error", "error": e.code}
    except Exception as exc:  # noqa: BLE001 — the rounds must never take the scores down
        log.warning("tasker results: the rounds of %s failed", first, exc_info=True)
        return {**out, "status": "error", "error": type(exc).__name__}


def month(db: Session, branch_id: str, first: date, shifts: set[int],
          cells: Optional[list[dict]] = None) -> dict:
    """The month's day scores and their mean, KRU's beside them (`cells` = the
    department's, each with its `shift`), and each day's owed cards against the
    inspected ones (`rounds`, `obxod`). TaskerError when Tasker fails."""
    today = datetime.now(TZ).date()
    last = _last(first)
    days = [(first + timedelta(days=i)).isoformat() for i in range((last - first).days + 1)]
    scores: dict[str, float] = {}
    k = {"status": "ok", "scores": {}, "average": None, "audits": 0, "read_at": None}
    rounds = {"status": "ok", "days": {}, "times": {}, "full": 0, "judged": 0}
    if first <= today:
        rec = kept(db, first)
        scores = combine((rec.get("scores") or {}).get(branch_id, {}), shifts)
        k = kru(db, cells or [], first, shifts)
        rounds = obxod(db, branch_id, rec, first, shifts)
    vals = list(scores.values())
    avg = round(sum(vals) / len(vals), 2) if vals else None
    # Today counts once it has a score — its cards may still be coming.
    elapsed = sum(1 for d in days if d < today.isoformat()) + (today.isoformat() in scores)
    return {"month": first.isoformat(), "today": today.isoformat(), "days": days,
            "scores": scores, "average": avg,
            "scored": len(vals), "elapsed": elapsed, "shifts": sorted(shifts),
            "kru": k, "rounds": rounds}
