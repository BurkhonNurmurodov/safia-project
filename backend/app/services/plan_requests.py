"""«Reja so'rovi» — permission to change a line's plan (2026-12-23).

The operator: «if the product plan is 1000 but he can make only 100 because of
lack of materials … ask the permission to lower his plan or increase the SAP
plan … make it visible for admins only». Asked, they chose: an approval moves
BOTH ПЛАН and «SAP reja» to the asked number; only admins see and use it while
it is tried; only admins approve, also once brigadirs may ask.

It exists for a line whose ПЛАН nobody can type — `sap_locked`, its ПЛАН is the
file's (`services/sap_qty`). Every other line's ПЛАН is typed on the page, so a
request on one is refused (`plan_is_typed`).

**Where the approved number lives**: `pp_line_daily.plan_approved`, on the
line's own row of that day — never in `pp_daily`. So a SAP file uploaded later
writes its snapshot beside it and cannot undo an approval, two catalog lines of
one SKU · Команда are changed one at a time, and the kept minutes
(`labor_kept`) see the write like any typed number. It is read only while the
line is SAP-locked: `pp_calc.compute_dashboard` for the page,
`sap_qty.line_row` / `apply_lines` for every загрузка reader.

**The request** (`pp_plan_requests`) is the history: asked → approved /
rejected, `cancelled` while it waited, `withdrawn` after an approval — which
clears `plan_approved`, so the line reads the file again. One request may wait
per line and day (`ask` checks it under an advisory lock). `sap_plan` is the file's own
number at the ask and is never rewritten.
"""
from __future__ import annotations

import math
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Manager, PPLineDaily, PPPlanRequest
from app.services import idle_lock, pp_catalog, sap_qty
from app.services.pp_calc import is_local_key, line_keys, daily_key

REASONS = ("materials", "people", "equipment", "order", "other")
ASKED, APPROVED, REJECTED, CANCELLED, WITHDRAWN = (
    "asked", "approved", "rejected", "cancelled", "withdrawn")
MAX_QTY = 10_000_000
TEXT_MAX = 500


class Refused(Exception):
    """A request that cannot be made or decided: `code` for the page's words."""

    def __init__(self, code: str, status: int = 409):
        super().__init__(code)
        self.code, self.status = code, status


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _text(v) -> Optional[str]:
    return (str(v or "").strip()[:TEXT_MAX]) or None


def locked(db: Session, mid: int, day: date, key: str, wc: str, lk: str) -> bool:
    """Is this line's ПЛАН the file's on this day (`sap_locked` on the page)?"""
    if is_local_key(key):
        return False
    return (sap_qty.on_day(sap_qty.eras(db), mid, day)
            or (key, wc, lk) in sap_qty.lines_on_day(sap_qty.lock_eras(db), mid, day))


def _line(db: Session, mid: int, day: date, key: str, wc: str, lk: str):
    """The catalog line of that day, or None."""
    cat = pp_catalog.at(db, mid, day)
    keys = line_keys(cat.lines)
    return next((p for p in cat.active_lines
                 if keys.get(p.id) == lk and (p.work_center or "") == wc
                 and daily_key(p.sap_code, p.name) == key), None)


def _set_approved(db: Session, r: PPPlanRequest, value: Optional[float]) -> None:
    row = db.query(PPLineDaily).filter_by(
        manager_id=r.manager_id, date=r.date, qty_key=r.qty_key,
        work_center=r.work_center, line_key=r.line_key).first()
    if row is None:
        if value is None:
            return
        row = PPLineDaily(manager_id=r.manager_id, date=r.date, qty_key=r.qty_key,
                          work_center=r.work_center, line_key=r.line_key)
        db.add(row)
    row.plan_approved = value


def ask(db: Session, mid: int, day: date, key: str, wc: str, lk: str, want: float,
        reason: str, comment: Optional[str], shown: dict, by: str,
        by_key: Optional[str]) -> PPPlanRequest:
    """File a request. `shown` = the page's own row for the line
    (`plan_qty`, `sap_plan_file`), read by the caller. Commits."""
    if want is None or not math.isfinite(want) or want < 0 or want > MAX_QTY:
        raise Refused("bad_qty", 400)
    if reason not in REASONS:
        raise Refused("bad_reason", 400)
    comment = _text(comment)
    if reason == "other" and not comment:
        raise Refused("comment_required", 400)
    idle_lock.require_open(db, mid, day)
    p = _line(db, mid, day, key, wc, lk)
    if p is None:
        raise Refused("no_line", 404)
    if not locked(db, mid, day, key, wc, lk):
        raise Refused("plan_is_typed")
    was = float(shown.get("plan_qty") or 0)
    if abs(was - want) < 1e-6:
        raise Refused("same_plan", 400)
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"),
               {"k": f"plan_request:{mid}:{day}:{key}:{wc}:{lk}"})
    if db.query(PPPlanRequest.id).filter_by(
            manager_id=mid, date=day, qty_key=key, work_center=wc, line_key=lk,
            status=ASKED).first():
        db.rollback()
        raise Refused("already_asked")
    r = PPPlanRequest(
        manager_id=mid, date=day, qty_key=key, work_center=wc, line_key=lk,
        sap_code=p.sap_code, name=p.name, uom=p.uom,
        sap_plan=shown.get("sap_plan_file"), plan_was=was, plan_want=want,
        reason=reason, comment=comment, status=ASKED,
        asked_at=_now(), asked_by=by, asked_key=by_key)
    db.add(r)
    db.commit()
    return r


def _take(db: Session, rid: int) -> PPPlanRequest:
    r = db.query(PPPlanRequest).filter_by(id=rid).with_for_update().first()
    if r is None:
        raise Refused("not_found", 404)
    return r


def _write(db: Session, rid: int, fn) -> PPPlanRequest:
    """Run `fn(request)` under the unit's quantities lock and the request's row
    lock, with one retry when the line's day row was inserted meanwhile."""
    for attempt in (0, 1):
        try:
            mid = db.query(PPPlanRequest.manager_id).filter_by(id=rid).scalar()
            if mid is None:
                raise Refused("not_found", 404)
            pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
            r = _take(db, rid)
            fn(r)
            db.commit()
            return r
        except IntegrityError:
            db.rollback()
            if attempt:
                raise Refused("busy")
        except Exception:
            db.rollback()
            raise


def decide(db: Session, rid: int, approve: bool, note: Optional[str], by: str,
           by_key: Optional[str]) -> PPPlanRequest:
    def run(r: PPPlanRequest) -> None:
        if r.status != ASKED:
            raise Refused("already_decided")
        if approve:
            idle_lock.require_open(db, r.manager_id, r.date)
            # The line may have been switched to «Qo'lda», renamed or moved
            # since the ask: an approval would then change nothing on screen.
            if (_line(db, r.manager_id, r.date, r.qty_key, r.work_center, r.line_key) is None
                    or not locked(db, r.manager_id, r.date, r.qty_key, r.work_center, r.line_key)):
                raise Refused("plan_is_typed")
            _set_approved(db, r, float(r.plan_want))
        r.status = APPROVED if approve else REJECTED
        r.decided_at, r.decided_by, r.decided_key = _now(), by, by_key
        r.decision_note = _text(note)
    return _write(db, rid, run)


def cancel(db: Session, rid: int, by: str, by_key: Optional[str]) -> PPPlanRequest:
    """Take a waiting request back, or an approval — the line then reads the
    file's plan again. Only the line's LATEST approval can be withdrawn."""
    def run(r: PPPlanRequest) -> None:
        if r.status == ASKED:
            r.status = CANCELLED
        elif r.status == APPROVED:
            idle_lock.require_open(db, r.manager_id, r.date)
            newer = _of_line(db, r).filter(
                PPPlanRequest.id > r.id, PPPlanRequest.status == APPROVED).first()
            if newer is not None:
                raise Refused("not_latest")
            _set_approved(db, r, None)
            r.status = WITHDRAWN
        else:
            raise Refused("already_decided")
        r.closed_at, r.closed_by, r.closed_key = _now(), by, by_key
    return _write(db, rid, run)


def _of_line(db: Session, r: PPPlanRequest):
    return db.query(PPPlanRequest).filter_by(
        manager_id=r.manager_id, date=r.date, qty_key=r.qty_key,
        work_center=r.work_center, line_key=r.line_key)


def follow(db: Session, moves: dict, units: list, since: Optional[date] = None,
           until: Optional[date] = None) -> int:
    """Requests go where their line's day rows go — a cell moved to another
    unit (`catalog_follow`), a line renamed or re-coded
    (`production._carry_manual_quantities`). `moves` = {(unit, date | None,
    qty_key, work centre, line_key): the same five after}; a None date = every
    day from `since`. Without it an approval could no longer be withdrawn."""
    if not moves:
        return 0
    q = db.query(PPPlanRequest).filter(PPPlanRequest.manager_id.in_(units))
    if since is not None:
        q = q.filter(PPPlanRequest.date >= since)
    if until is not None:
        q = q.filter(PPPlanRequest.date <= until)
    n = 0
    for r in q.all():
        rest = (r.qty_key, r.work_center, r.line_key)
        to = moves.get((r.manager_id, r.date, *rest)) or moves.get((r.manager_id, None, *rest))
        if to:
            r.manager_id, _d, r.qty_key, r.work_center, r.line_key = to
            n += 1
    return n


def _num(v) -> Optional[float]:
    return None if v is None else float(v)


def _iso(v) -> Optional[str]:
    return v.isoformat() if v else None


def view(r: PPPlanRequest, units: dict) -> dict:
    return {
        "id": r.id, "manager_id": r.manager_id, "unit": units.get(r.manager_id),
        "date": r.date.isoformat(), "qty_key": r.qty_key, "work_center": r.work_center,
        "line_key": r.line_key, "sap_code": r.sap_code, "name": r.name, "uom": r.uom,
        "sap_plan": _num(r.sap_plan), "was": _num(r.plan_was), "want": _num(r.plan_want),
        "reason": r.reason, "comment": r.comment, "status": r.status,
        "asked_at": _iso(r.asked_at), "asked_by": r.asked_by,
        "decided_at": _iso(r.decided_at), "decided_by": r.decided_by,
        "note": r.decision_note,
        "closed_at": _iso(r.closed_at), "closed_by": r.closed_by,
    }


def _units(db: Session, rows) -> dict:
    ids = {r.manager_id for r in rows}
    return dict(db.query(Manager.id, Manager.name).filter(Manager.id.in_(ids)).all()) if ids else {}


def listing(db: Session, unit_ids: Optional[list], mid: Optional[int],
            day: Optional[date]) -> dict:
    """For «Zagruzka fayli»: `day` — every request of the unit-day on screen,
    newest first; `waiting_n` — how many of the viewer's plant are unanswered
    (never named `waiting`: a tab from before the page reads a LIST there)."""
    here = (db.query(PPPlanRequest).filter_by(manager_id=mid, date=day)
            .order_by(PPPlanRequest.id.desc()).all() if mid and day else [])
    if unit_ids is not None:
        here = [r for r in here if r.manager_id in set(unit_ids)]
    units = _units(db, here)
    return {"day": [view(r, units) for r in here], "waiting_n": waiting_count(db, unit_ids)}


def waiting_count(db: Session, unit_ids: Optional[list] = None) -> int:
    q = db.query(PPPlanRequest.id).filter(PPPlanRequest.status == ASKED)
    if unit_ids is not None:
        q = q.filter(PPPlanRequest.manager_id.in_(unit_ids))
    return q.count()


def register(db: Session, unit_ids: Optional[list], done: bool, *, units=(), statuses=(),
             reasons=(), since: Optional[date] = None, until: Optional[date] = None,
             q: str = "", page: int = 1, size: int = 50) -> dict:
    """The page «Reja so'rovlari» (`/plan-requests`): the waiting requests
    (oldest first — they have waited longest) or the answered ones (newest
    first), filtered and paged here. The period is the PLAN's day and narrows
    the answered ones only: a waiting request is never hidden by a period.
    `unit_ids` cuts everything to the plants in view."""
    base = db.query(PPPlanRequest)
    if unit_ids is not None:
        base = base.filter(PPPlanRequest.manager_id.in_(unit_ids))
    offered = {m for (m,) in base.with_entities(PPPlanRequest.manager_id).distinct()}
    rows = base.filter(PPPlanRequest.status != ASKED if done else PPPlanRequest.status == ASKED)
    if units:
        rows = rows.filter(PPPlanRequest.manager_id.in_(units))
    if reasons:
        rows = rows.filter(PPPlanRequest.reason.in_(reasons))
    if done:
        if statuses:
            rows = rows.filter(PPPlanRequest.status.in_(statuses))
        if since:
            rows = rows.filter(PPPlanRequest.date >= since)
        if until:
            rows = rows.filter(PPPlanRequest.date <= until)
    word = q.strip()
    if word:
        rows = rows.filter(or_(*(c.icontains(word, autoescape=True) for c in (
            PPPlanRequest.name, PPPlanRequest.sap_code, PPPlanRequest.work_center))))
    total = rows.count()
    got = (rows.order_by(PPPlanRequest.id.desc() if done else PPPlanRequest.id)
           .offset((page - 1) * size).limit(size).all())
    names = dict(db.query(Manager.id, Manager.name).filter(Manager.id.in_(offered)).all()) if offered else {}
    return {"rows": [view(r, names) for r in got], "total": total,
            "waiting": waiting_count(db, unit_ids),
            "units": [{"id": m, "name": n} for m, n in sorted(names.items(), key=lambda x: x[1] or "")]}
