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
(`tech_audit.division_keys`), a day = the mean over the shifts asked of each
shift's audits that day — Tasker's own arithmetic. KRU audits a department 1–5
times a month, so its line joins few dots. The page sets the two averages side
by side with their difference.
"""
from __future__ import annotations

import json
import logging
import threading
import time
from calendar import monthrange
from datetime import date, datetime, timedelta
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.services import tasker
from app.services.verifix import TZ, _put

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
                         "shift": unit_shift(db, c.manager_id)})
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
        if rec and (_closed(first, rec["at"]) or _age(rec, now) < LIVE_TTL_S):
            return rec
        last = _last(first)
        to = min(last + timedelta(days=1), now.date())   # the last night's 00:30 round
        scores = shift_scores(tasker._checklists_daily(db, first, to), first, last)
        stamp = now.isoformat(timespec="seconds")
        _put(db, key, json.dumps({"read_at": stamp, "scores": scores}, ensure_ascii=False, separators=(",", ":")))
        db.commit()
        return {"read_at": stamp, "at": now, "scores": scores}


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
    if rec is None or (not _closed(first, rec["at"]) and _age(rec, now) >= STALE_S):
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
    if before is None or not _closed(prev, before["at"]):
        if before is None or _age(before, now) >= LIVE_TTL_S:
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


def kru_scores(audits: list[dict], cmap: dict, cells: list[dict], shifts: set[int],
               first: date, last: date) -> tuple[dict[str, float], int]:
    """({iso day: KRU score}, audits counted) — `audits` are «По дням» rows
    {id, day, workshop, workshop_id, rating}; one counts for the department
    when the cell it is placed on is one of `cells` on a shift asked."""
    from app.services.tech_audit import division_keys

    shift_of = {c["id"]: c.get("shift") for c in cells if c.get("shift") in shifts}
    per: dict[tuple[int, date], dict] = {}
    for a in audits:
        if not first <= a["day"] <= last:
            continue
        for k in division_keys({"division": a.get("workshop") or "", "workshop_id": a.get("workshop_id")}, cmap):
            s = shift_of.get(cmap[k].get("id"))
            if s is not None:
                per.setdefault((s, a["day"]), {})[a["id"]] = float(a["rating"])
    by_shift: dict[str, dict[str, float]] = {}
    for (s, d), vals in per.items():
        by_shift.setdefault(str(s), {})[d.isoformat()] = sum(vals.values()) / len(vals)
    return combine(by_shift, shifts), len({i for v in per.values() for i in v})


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


def month(db: Session, branch_id: str, first: date, shifts: set[int],
          cells: Optional[list[dict]] = None) -> dict:
    """The month's day scores and their mean, KRU's beside them (`cells` = the
    department's, each with its `shift`). TaskerError when Tasker fails."""
    today = datetime.now(TZ).date()
    last = _last(first)
    days = [(first + timedelta(days=i)).isoformat() for i in range((last - first).days + 1)]
    scores: dict[str, float] = {}
    k = {"status": "ok", "scores": {}, "average": None, "audits": 0, "read_at": None}
    if first <= today:
        rec = kept(db, first)
        scores = combine((rec.get("scores") or {}).get(branch_id, {}), shifts)
        k = kru(db, cells or [], first, shifts)
    vals = list(scores.values())
    avg = round(sum(vals) / len(vals), 2) if vals else None
    # Today counts once it has a score — its cards may still be coming.
    elapsed = sum(1 for d in days if d < today.isoformat()) + (today.isoformat() in scores)
    return {"month": first.isoformat(), "today": today.isoformat(), "days": days,
            "scores": scores, "average": avg,
            "scored": len(vals), "elapsed": elapsed, "shifts": sorted(shifts),
            "kru": k}
