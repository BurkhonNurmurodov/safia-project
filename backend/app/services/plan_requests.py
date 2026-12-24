"""«Reja o'zgarishi» — changing a line's plan where it is SAP's (2026-12-23).

The operator: «if the product plan is 1000 but he can make only 100 because of
lack of materials … low his plan or increase the SAP plan». It began that
morning as a request an admin approved, and an approval moved «SAP reja» too.
The same afternoon «SAP reja» was ruled to keep SAP's own number, so the page
shows the difference in per cent, and every brigadir's changes to be collected
into a report with filters. For a few hours a change applied by itself; then
the operator ruled the approval back: **the old plan counts until an admin
approves the new one. Any admin may answer; only Nozimjon is notified**
(`notify_asked`). Admins alone see and use it while it is tried.

It exists for a line whose ПЛАН nobody can type — `sap_locked`, its ПЛАН is the
file's (`services/sap_qty`). Every other line's ПЛАН is typed on the page, so a
change of one is refused (`plan_is_typed`).

**Where the number in force lives**: `pp_line_daily.plan_approved`, on the
line's own row of that day — never in `pp_daily`. So a SAP file uploaded later
writes its snapshot beside it and cannot undo a change, two catalog lines of
one SKU · Команда are changed one at a time, and the kept minutes
(`labor_kept`) see the write like any typed number. It is read only while the
line is SAP-locked: `pp_calc.compute_dashboard` for the page,
`sap_qty.line_row` / `apply_lines` for every загрузка reader.

**The record** (`pp_plan_requests`): `asked` waits (one per line and day) →
`approved` = in force (no `decided_at` on a row from the hours without an
approval) or `rejected`; `cancelled` = dropped while it waited; `withdrawn` = an
approved one taken back — which clears `plan_approved`, so the line reads the
file again. `sap_plan` is the file's own number at the ask, never rewritten.
"""
from __future__ import annotations

import logging
import math
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Manager, PPLineDaily, PPPlanRequest
from app.services import idle_lock, pp_catalog, sap_qty
from app.services.pp_calc import is_local_key, line_keys, daily_key

logger = logging.getLogger(__name__)

# Picked from a list until 4.1004 the same day; since then the comment alone says
# why («the comments are enough») and a change is stored as «other».
REASONS = ("materials", "people", "equipment", "order", "other")
ASKED, APPROVED, REJECTED, CANCELLED, WITHDRAWN = (
    "asked", "approved", "rejected", "cancelled", "withdrawn")
# Everything that ever moved the plan: the line's newest of these says whether a
# change is in force (approved) or SAP's number stands again (withdrawn).
APPLIED = (APPROVED, WITHDRAWN)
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


def ask_units(db: Session, payload: dict) -> Optional[set]:
    """The units whose plan this viewer may ask to change (2026-12-23, the
    operator: «open it to supervisors»). None = every unit: the production
    page's admins. A brigadir: their own, on either shift (`unit_twins`) — a
    grant to READ every unit does not widen it. Anybody else: none."""
    from app.capabilities import page_admin
    from app.services import unit_twins
    if page_admin(db, payload, "production"):
        return None
    if payload.get("role") != "supervisor":
        return set()
    return unit_twins.twin_ids(db, payload.get("role_id"))


def ask(db: Session, mid: int, day: date, key: str, wc: str, lk: str, want: float,
        comment: Optional[str], shown: dict, by: str,
        by_key: Optional[str], reason: str = "other") -> PPPlanRequest:
    """Ask for another plan on the line, with the comment that says why
    (`reason` comes from a tab still showing the old list only). Nothing moves
    until an admin approves it. `shown` = the page's own row for the line
    (`plan_qty`, `sap_plan_file`, `labor_time`), read by the caller. Commits."""
    if want is None or not math.isfinite(want) or want < 0 or want > MAX_QTY:
        raise Refused("bad_qty", 400)
    if reason not in REASONS:
        raise Refused("bad_reason", 400)
    comment = _text(comment)
    if reason == "other" and not comment:
        raise Refused("comment_required", 400)
    was = float(shown.get("plan_qty") or 0)
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"),
                   {"k": f"plan_request:{mid}:{day}:{key}:{wc}:{lk}"})
        idle_lock.require_open(db, mid, day)
        p = _line(db, mid, day, key, wc, lk)
        if p is None:
            raise Refused("no_line", 404)
        if not locked(db, mid, day, key, wc, lk):
            raise Refused("plan_is_typed")
        if abs(was - want) < 1e-6:
            raise Refused("same_plan", 400)
        r = PPPlanRequest(
            manager_id=mid, date=day, qty_key=key, work_center=wc, line_key=lk,
            sap_code=p.sap_code, name=p.name, uom=p.uom,
            sap_plan=shown.get("sap_plan_file"), plan_was=was, plan_want=want,
            labor_time=shown.get("labor_time"), reason=reason, comment=comment,
            status=ASKED, asked_at=_now(), asked_by=by, asked_key=by_key)
        if _of_line(db, r).filter(PPPlanRequest.status == ASKED).first():
            raise Refused("already_asked")
        db.add(r)
        db.commit()
        return r
    except Exception:
        db.rollback()
        raise


# ── the notice: ONE person ────────────────────────────────────────────────────
# The operator, 2026-12-23: «all admins [approve] but notifications should come
# only to me not to other admins» — Nozimjon. Any admin may answer; the bell and
# the Telegram message are his alone, whoever asked (himself included).
NKEY_ASKED = "plan_change_asked"
SUBJECT = "plan_change"
_OPEN_LABEL = {"uz": "Ochish va javob berish", "uz_cyrl": "Очиш ва жавоб бериш",
               "ru": "Открыть и ответить", "en": "Open and answer"}


def _open_markup(rid: int):
    def _markup(lang: str):
        from telebot import types
        from app.config import settings as cfg
        kb = types.InlineKeyboardMarkup()
        kb.add(types.InlineKeyboardButton(
            _OPEN_LABEL.get(lang) or _OPEN_LABEL["uz"],
            web_app=types.WebAppInfo(url=f"{cfg.webapp_url.rstrip('/')}/plan-requests?open={rid}")))
        return kb
    return _markup


def _qty(v) -> str:
    return "—" if v is None else f"{float(v):,.3f}".rstrip("0").rstrip(".").replace(",", " ")


def _pct(sap, want) -> str:
    """« (−90%)» after the new plan; nothing where SAP has no plan."""
    if not sap or float(sap) <= 0:
        return ""
    n = round((float(want) - float(sap)) / float(sap) * 100)
    return f" ({'+' if n > 0 else '−' if n < 0 else ''}{abs(n)}%)"


def notify_asked(db: Session, r: PPPlanRequest) -> None:
    """Tell the one person who is told. The request is already saved: a notice
    that cannot be sent is logged and never undoes it."""
    from app.models import Admin
    from app.routers.staff import _notify, notify_profile
    from app.startup import REPORT_CHAT_NOZIMJON
    try:
        params = {
            "product": " · ".join(x for x in (r.name, r.sap_code, r.work_center) if x),
            "supervisor_name": db.query(Manager.name).filter_by(id=r.manager_id).scalar() or "—",
            "date": r.date, "sap": _qty(r.sap_plan), "was": _qty(r.plan_was),
            "want": _qty(r.plan_want) + _pct(r.sap_plan, r.plan_want),
            "comment": r.comment or "", "actor_name": r.asked_by or "—",
        }
        pid = db.query(Admin.profile_id).filter_by(telegram_id=REPORT_CHAT_NOZIMJON).scalar()
        if pid:
            notify_profile(db, f"admin:{pid}", nkey=NKEY_ASKED, params=params, type="warning",
                           subject=(SUBJECT, r.id), markup_fn=_open_markup(r.id))
        else:
            _notify(db, REPORT_CHAT_NOZIMJON, nkey=NKEY_ASKED, params=params, type="warning",
                    subject=(SUBJECT, r.id))
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("plan change %s: the notice was not sent", r.id)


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
    """Approve (the plan moves now) or reject (nothing moves) a waiting one."""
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


def cancel(db: Session, rid: int, by: str, by_key: Optional[str],
           own_only: bool = False) -> PPPlanRequest:
    """Take a change back — the line then reads the file's plan again; only its
    LATEST change can be. One still waiting is simply cancelled. `own_only` = a
    brigadir: the one they asked themselves, while it still waits — taking an
    APPROVED one back moves the plan, which is an admin's to do."""
    def run(r: PPPlanRequest) -> None:
        if own_only and not (by_key and r.asked_key == by_key):
            raise Refused("not_found", 404)
        if own_only and r.status != ASKED:
            raise Refused("already_decided")
        if r.status == ASKED:
            r.status = CANCELLED
        elif r.status == APPROVED:
            idle_lock.require_open(db, r.manager_id, r.date)
            newer = _of_line(db, r).filter(
                PPPlanRequest.id > r.id, PPPlanRequest.status.in_(APPLIED)).first()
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


def view(r: PPPlanRequest, units: dict, key: Optional[str] = None) -> dict:
    """`key` = the viewer's profile; `mine` = they asked it themselves."""
    return {
        "mine": bool(key) and r.asked_key == key,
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


def one(db: Session, rid: int) -> dict:
    r = db.get(PPPlanRequest, rid)
    return view(r, _units(db, [r]))


def _units(db: Session, rows) -> dict:
    ids = {r.manager_id for r in rows}
    return dict(db.query(Manager.id, Manager.name).filter(Manager.id.in_(ids)).all()) if ids else {}


def listing(db: Session, unit_ids: Optional[list], mid: Optional[int],
            day: Optional[date], key: Optional[str] = None) -> dict:
    """For «Zagruzka fayli»: `day` — every request of the unit-day on screen,
    newest first; `waiting_n` — how many of the viewer's plant are unanswered
    (never named `waiting`: a tab from before the page reads a LIST there)."""
    here = (db.query(PPPlanRequest).filter_by(manager_id=mid, date=day)
            .order_by(PPPlanRequest.id.desc()).all() if mid and day else [])
    if unit_ids is not None:
        here = [r for r in here if r.manager_id in set(unit_ids)]
    units = _units(db, here)
    return {"day": [view(r, units, key) for r in here], "waiting_n": waiting_count(db, unit_ids)}


def waiting_count(db: Session, unit_ids: Optional[list] = None) -> int:
    q = db.query(PPPlanRequest.id).filter(PPPlanRequest.status == ASKED)
    if unit_ids is not None:
        q = q.filter(PPPlanRequest.manager_id.in_(unit_ids))
    return q.count()


def _scope(db: Session, unit_ids: Optional[list], units, shift: Optional[int]):
    """(every change of the plants in view, the picker's brigadirs, that query
    narrowed to the picked brigadirs and shift)."""
    base = db.query(PPPlanRequest)
    if unit_ids is not None:
        base = base.filter(PPPlanRequest.manager_id.in_(unit_ids))
    offered = {m for (m,) in base.with_entities(PPPlanRequest.manager_id).distinct()}
    who = (db.query(Manager.id, Manager.name, Manager.shift).filter(Manager.id.in_(offered)).all()
           if offered else [])
    rows = base
    if units:
        rows = rows.filter(PPPlanRequest.manager_id.in_(units))
    if shift is not None:
        rows = rows.filter(PPPlanRequest.manager_id.in_([w.id for w in who if w.shift == shift]))
    return [{"id": w.id, "name": w.name, "shift": w.shift}
            for w in sorted(who, key=lambda w: w.name or "")], rows


def register(db: Session, unit_ids: Optional[list], view_: str, *, units=(), statuses=(),
             reasons=(), shift: Optional[int] = None, since: Optional[date] = None,
             until: Optional[date] = None, q: str = "", page: int = 1, size: int = 50) -> dict:
    """The list on `/plan-requests`: what waits first, then newest first,
    filtered and paged here.
    `view_`: "all" (the page's), or "waiting" / "done" — the two lists a tab
    from before 4.1003 asks for. The period is the PLAN's day, and never hides
    a request still waiting. `unit_ids` cuts everything to the plants in view."""
    who, rows = _scope(db, unit_ids, units, shift)
    waiting = PPPlanRequest.status == ASKED
    if view_ != "all":
        rows = rows.filter(waiting if view_ == "waiting" else ~waiting)
    if reasons:
        rows = rows.filter(PPPlanRequest.reason.in_(reasons))
    if statuses:
        rows = rows.filter(PPPlanRequest.status.in_(statuses))
    if since:
        rows = rows.filter(or_(waiting, PPPlanRequest.date >= since))
    if until:
        rows = rows.filter(or_(waiting, PPPlanRequest.date <= until))
    word = q.strip()
    if word:
        rows = rows.filter(or_(*(c.icontains(word, autoescape=True) for c in (
            PPPlanRequest.name, PPPlanRequest.sap_code, PPPlanRequest.work_center,
            PPPlanRequest.comment))))
    total = rows.count()
    got = (rows.order_by(waiting.desc(), PPPlanRequest.id if view_ == "waiting" else PPPlanRequest.id.desc())
           .offset((page - 1) * size).limit(size).all())
    names = {w["id"]: w["name"] for w in who}
    return {"rows": [view(r, names) for r in got], "total": total,
            "waiting": waiting_count(db, unit_ids), "units": who}


def _labor(db: Session, r: PPPlanRequest, kept: dict) -> Optional[float]:
    """Seconds a piece: the change's own, or that day's catalog for a row from
    before the column. `kept` = one catalog read per unit-day."""
    if r.labor_time is not None:
        return float(r.labor_time)
    at = (r.manager_id, r.date)
    if at not in kept:
        cat = pp_catalog.at(db, *at)
        keys = line_keys(cat.lines)
        kept[at] = {(daily_key(p.sap_code, p.name), p.work_center or "", keys.get(p.id)): p.labor_time
                    for p in cat.active_lines}
    v = kept[at].get((r.qty_key, r.work_center, r.line_key))
    return None if v is None else float(v)


ITEMS = 20      # a brigadir's changes sent with the report; the list has them all
TOP = 8         # the products the analysis ranks


def _in_force(db: Session, unit_ids: Optional[list], units, reasons, shift: Optional[int],
              since: Optional[date], until: Optional[date]):
    """(the picker's brigadirs, every request of the scope and period — a query —
    and the changes IN FORCE among them): one line of one day ONCE, by its
    latest change, and only while that one is approved and differs from SAP's
    number — one taken back, or put back to SAP's plan, changes nothing."""
    who, rows = _scope(db, unit_ids, units, shift)
    if since:
        rows = rows.filter(PPPlanRequest.date >= since)
    if until:
        rows = rows.filter(PPPlanRequest.date <= until)
    latest = {(r.manager_id, r.date, r.qty_key, r.work_center, r.line_key): r
              for r in rows.filter(PPPlanRequest.status.in_(APPLIED)).order_by(PPPlanRequest.id)}
    force = [r for r in latest.values()
             if r.status == APPROVED and not (reasons and r.reason not in reasons)
             and abs(float(r.plan_want) - float(r.sap_plan or 0)) >= 1e-6]
    return who, rows, force


def report(db: Session, unit_ids: Optional[list], *, units=(), reasons=(),
           shift: Optional[int] = None, since: Optional[date] = None,
           until: Optional[date] = None) -> dict:
    """The report per brigadir: how far the plans they changed are from SAP's.

    One line of one day counts ONCE, by its latest change in force — a plan
    changed twice is one changed product, and one taken back is none. Products
    are weighed in MINUTES (Трудоемкость × quantity ÷ 60): a kilogram and a
    piece are never added together. A line with no Трудоемкость is counted in
    `lines` / `down` / `up` and in no minute (`no_labor` says how many).
    `added` = the ones of `up` SAP had no plan for. `items` = the changes
    themselves, the latest plan day first, at most `ITEMS` a brigadir.
    `comments` = the five newest (a tab from before 4.1014)."""
    who, _rows, force = _in_force(db, unit_ids, units, reasons, shift, since, until)
    kept: dict = {}
    out: dict = {}
    for r in force:
        sap, new = float(r.sap_plan or 0), float(r.plan_want)
        u = out.setdefault(r.manager_id, {"lines": 0, "down": 0, "up": 0, "added": 0, "no_labor": 0,
                                          "sap_min": 0.0, "new_min": 0.0, "reasons": {},
                                          "comments": [], "items": []})
        u["lines"] += 1
        u["added"] += sap <= 0
        u["items"].append(r)
        u["down" if new < sap else "up"] += 1
        u["reasons"][r.reason] = u["reasons"].get(r.reason, 0) + 1    # a tab from before 4.1004
        if r.comment and r.comment not in u["comments"]:
            u["comments"].insert(0, r.comment)      # the newest first
        labor = _labor(db, r, kept)
        if labor is None:
            u["no_labor"] += 1
        else:
            u["sap_min"] += labor * sap / 60.0
            u["new_min"] += labor * new / 60.0
    names = {w["id"]: w["name"] for w in who}
    for u in out.values():
        del u["comments"][5:]
        u["items"] = [view(r, names) for r in
                      sorted(u["items"], key=lambda r: (r.date, r.id), reverse=True)[:ITEMS]]
    return {"rows": [{**w, **out[w["id"]]} for w in who if w["id"] in out], "units": who,
            "waiting": waiting_count(db, unit_ids)}


_SUMS = ("lines", "down", "up", "added", "no_labor")
_MINS = ("sap_min", "new_min", "down_min", "up_min")


def _zero() -> dict:
    return {**{k: 0 for k in _SUMS}, **{k: 0.0 for k in _MINS}}


def _tally(into: dict, r: PPPlanRequest, labor: Optional[float]) -> None:
    """Add one change in force to a total: how many plans went down / up, and
    the MINUTES of work taken away (`down_min`) and added (`up_min`)."""
    sap, new = float(r.sap_plan or 0), float(r.plan_want)
    side = "down" if new < sap else "up"
    into["lines"] += 1
    into[side] += 1
    into["added"] += sap <= 0
    if labor is None:
        into["no_labor"] += 1
        return
    into["sap_min"] += labor * sap / 60.0
    into["new_min"] += labor * new / 60.0
    into[f"{side}_min"] += labor * abs(new - sap) / 60.0


def analysis(db: Session, unit_ids: Optional[list], *, units=(), shift: Optional[int] = None,
             since: Optional[date] = None, until: Optional[date] = None) -> dict:
    """«Tahlil» on `/plan-requests`: how far the plans moved from SAP's, drawn.

    Everything about a CHANGE counts what `report` counts — a line of a day
    once, by its latest change in force — in the same minutes: `total`, `days`
    (the plan's day; only days with a change), `units` (a brigadir each) and
    `products` (a SAP code, or a name where there is none, across every
    brigadir — the `TOP` that moved the most work, then the most often).
    `outcome` counts the REQUESTS of the period by how they ended;
    `answer_min` is the median wait for an answer, `oldest_wait` when the
    oldest one still waiting was asked and `oldest_wait_min` how long ago that
    is — of everything `waiting` counts, whatever the period and the picked
    brigadirs, so the tile and the tab's number speak of the same requests."""
    who, rows, force = _in_force(db, unit_ids, units, (), shift, since, until)
    kept: dict = {}
    total = _zero()
    days: dict = {}
    per_unit: dict = {}
    goods: dict = {}
    for r in force:
        labor = _labor(db, r, kept)
        _tally(total, r, labor)
        _tally(days.setdefault(r.date, _zero()), r, labor)
        _tally(per_unit.setdefault(r.manager_id, _zero()), r, labor)
        g = goods.setdefault(r.sap_code or r.name or r.qty_key, {**_zero(), "days": set()})
        _tally(g, r, labor)
        g["days"].add((r.manager_id, r.date))
        g.update(name=r.name, sap_code=r.sap_code, uom=r.uom)       # as last spelled
    ranked = sorted(goods.items(), key=lambda kv: (
        -abs(kv[1]["new_min"] - kv[1]["sap_min"]), -kv[1]["lines"], kv[0]))
    outcome = {s: 0 for s in (ASKED, APPROVED, REJECTED, CANCELLED, WITHDRAWN)}
    waits = []
    for status, asked_at, decided_at in rows.with_entities(
            PPPlanRequest.status, PPPlanRequest.asked_at, PPPlanRequest.decided_at):
        outcome[status] = outcome.get(status, 0) + 1
        if asked_at and decided_at:
            waits.append(max(0.0, (decided_at - asked_at).total_seconds() / 60.0))
    waits.sort()
    mid = len(waits) // 2
    _who, anytime = _scope(db, unit_ids, (), None)      # as `waiting`: the plants in view
    oldest = (anytime.filter(PPPlanRequest.status == ASKED)
              .with_entities(PPPlanRequest.asked_at).order_by(PPPlanRequest.asked_at).first())
    return {
        "total": total,
        "days": [{"day": d.isoformat(), **days[d]} for d in sorted(days)],
        "units": [{**w, **per_unit[w["id"]]} for w in who if w["id"] in per_unit],
        "products": [{"key": k, **{f: v for f, v in g.items() if f != "days"}, "times": len(g["days"])}
                     for k, g in ranked[:TOP]],
        "products_n": len(goods),
        "outcome": outcome,
        "answered": len(waits),
        "answer_min": (None if not waits else
                       waits[mid] if len(waits) % 2 else (waits[mid - 1] + waits[mid]) / 2.0),
        "oldest_wait": _iso(oldest[0]) if oldest else None,
        "oldest_wait_min": (max(0.0, (datetime.now(timezone.utc) - oldest[0]).total_seconds() / 60.0)
                            if oldest else None),
        "waiting": waiting_count(db, unit_ids),
    }
