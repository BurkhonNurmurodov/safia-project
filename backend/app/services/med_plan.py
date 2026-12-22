"""«Tibbiy ko'rik» as an app (2026-12-21, docs/med-check.md «The app»): the
clinic trip of the day, today's floor and the daily record behind «Tahlil».

The page `/med-check` (services/med_check.py) answers «who must go soon». The
app adds the three questions it could not:

* **Who is at work RIGHT NOW without a valid check?** (`presence`,
  `today_view`) — the live day's stored Verifix reads (`verifix_live`, read
  every minute by its own job) say who clocked in today; a worker in reach who
  came and holds no valid check is the first thing «Bugun» shows. Workers
  with NO date in Verifix are counted, not listed — they are HR's records to
  fill (the operator separated them on 2026-12-21).
* **Who goes today?** (`MedPlan`) — a worker sent from «Bugun»'s floor
  card is put on TODAY's clinic trip (`source` «floor»), and «Bordi» marks
  them back. The three-week calendar «Klinika rejasi» that planned days ahead
  («Avto reja», the clinic's Excel list) was taken out on 2026-12-21 (the
  operator: «This page isn't needed»); the plans it saved stay in `med_plans`
  and nothing reads them (`SOURCES`).
* **How does it change over time?** (`MedDay`, `record_day`) — Verifix keeps
  only each worker's CURRENT dates, so nothing about past days can be rebuilt;
  every 30 minutes each cell's day is written (the day's last write stands):
  workers, dated, valid, came, came without a valid check. «Tahlil»'s
  «Ko'riksiz ishlangan kunlar» is the sum of those days, from the first one
  kept.

A trip, like a «Klinikaga bordi» mark, belongs to the `next` date Verifix
showed when it was made (`for_next`): a new date — the result came — retires
it without anybody's hand.

The Telegram messages about these people are `med_notice`'s.
"""
from __future__ import annotations

import threading
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from app.services import med_check

SOON_DAYS = 14            # «Bugun»: a worker due within this many days is counted
ON_SITE = ("inside", "break")
# The plans that still stand: a worker sent from «Bugun»'s floor. «Klinika
# rejasi»'s own («plan», from its calendar and «Avto reja») went with the page
# on 2026-12-21 — kept in the table, read by nothing.
SOURCES = ("floor",)


# ── weeks ─────────────────────────────────────────────────────────────────────

def monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


# ── who is at work today ──────────────────────────────────────────────────────

_pres_lock = threading.Lock()
_pres: dict = {"key": None, "data": None, "at": None}


def presence(db: Session) -> tuple[dict, Optional[datetime]]:
    """Employee id → {"in": "HH:MM" | None, "here": bool, "came": bool} for
    everybody the live day's stored reads know at work today: `came` — a
    clock-in today; `here` — inside now (a night shift from yesterday
    included). Read from `verifix_live`'s stored rows, the same answer
    /staff and «Oshxona» read (`_person`); kept for the minute."""
    from app.services import verifix_live as vl
    now = vl.now_local()
    key = now.replace(second=0, microsecond=0)
    with _pres_lock:
        if _pres["key"] == key and _pres["data"] is not None:
            return _pres["data"], _pres["at"]
    today = now.date()
    out: dict[str, dict] = {}
    at = None
    for d in (today - timedelta(days=1), today):
        row = vl._row(db, vl._day_key(d))
        if row is None or not row.data:
            continue
        if row.read_at is not None and (at is None or row.read_at > at):
            at = row.read_at
        for eid, entry in (row.data.get("emps") or {}).items():
            try:
                marks = [(datetime.fromisoformat(x[0]), x[1]) for x in entry.get("m") or []]
                p = vl._person(d, now, entry.get("ts"), marks, None)
            except Exception:            # noqa: BLE001 - one odd record never costs the page
                continue
            here = p["status"] in ON_SITE
            t_in = p["in"]
            came = bool(t_in) and t_in.date() == today
            if not (came or here):
                continue
            prev = out.get(eid)
            rec = {"in": t_in.strftime("%H:%M") if t_in else None, "here": here, "came": came}
            if prev is None or came:
                out[eid] = rec
    with _pres_lock:
        _pres.update(key=key, data=out, at=at)
    return out, at


# ── the plans ─────────────────────────────────────────────────────────────────

def all_plans(db: Session) -> dict[str, object]:
    from app.models import MedPlan
    return {p.employee_id: p for p in db.query(MedPlan).filter(MedPlan.source.in_(SOURCES)).all()}


def standing_plan(p, next_d: Optional[date]):
    """The plan while it still applies — sent from the floor (`SOURCES`) and
    made for the date Verifix shows now."""
    if p is None or p.source not in SOURCES or p.for_next != next_d:
        return None
    return p


def clinic_days(db: Session, cell_id: int, lo: date, hi: date) -> list[tuple[str, str]]:
    """«Ish grafigi»'s clinic marker: (worker name as Verifix spells it, ISO
    day) for every worker of the cell sent to the clinic between `lo` and `hi`."""
    from app.models import MedPlan
    from app.services import verifix_org
    plans = (db.query(MedPlan).filter(MedPlan.cell_id == cell_id, MedPlan.plan_date >= lo,
                                      MedPlan.plan_date <= hi, MedPlan.source.in_(SOURCES)).all())
    if not plans:
        return []
    org, _ = verifix_org.stored(db)
    emps = (org or {}).get("emps") or {}
    out = []
    for p in plans:
        e = emps.get(p.employee_id)
        if not e or not e.get("name"):
            continue
        if standing_plan(p, med_check.parse(e.get("med_next"))) is None:
            continue
        out.append((e["name"], p.plan_date.isoformat()))
    return out


def put(db: Session, employee_id: str, day: date, next_d: Optional[date], c: dict,
        source: str, by_key: Optional[str], by_name: Optional[str]) -> None:
    from app.models import MedPlan
    p = (db.query(MedPlan).filter(MedPlan.employee_id == str(employee_id))
         .with_for_update().first())
    if p is None:
        p = MedPlan(employee_id=str(employee_id))
        db.add(p)
    p.plan_date, p.for_next, p.source = day, next_d, source
    p.cell_id, p.factory_id = c.get("id"), c.get("factory_id")
    p.set_by_key, p.set_by_name = by_key, by_name
    p.set_at = datetime.now(med_check.TZ)


# ── the screens ───────────────────────────────────────────────────────────────

def on_floor(r: dict, p: Optional[dict], today_iso: str) -> bool:
    """A board row that is at work today without a valid check — dated or not —
    and not already on today's clinic trip (that worker is listed there). `p`
    is their `presence` entry. «Bugun»'s floor card and the guest's 09:00
    message (`med_notice.guest_payload`) both ask here."""
    return bool(p) and not r["valid"] and (r.get("plan") or {}).get("date") != today_iso


def today_view(db: Session, scope, *, plants=None, can_mark) -> dict:
    """«Bugun»: the board's rows that matter today — at work without a valid
    check, sent to the clinic today, or due within `SOON_DAYS` — each with
    today's clock-in. Workers with no date who came are only counted, per
    cell (`nodate_in`), and so is everybody in reach at work (`present_in`)."""
    b = med_check.board(db, scope, plants=plants, can_mark=can_mark)
    head = {**{k: b[k] for k in ("today", "at", "result_days", "warn_days", "ready")},
            "soon_days": SOON_DAYS, "cells": b.get("cells", {}), "units": b.get("units", {})}
    if not b["ready"]:
        return {**head, "rows": [], "nodate_in": [], "present_in": [], "live_at": None}
    pres, live_at = presence(db)
    t_iso = med_check.today().isoformat()
    rows, nodate_in, present_in = [], [], []
    for r in b["rows"]:
        p = pres.get(r["id"])
        if p is not None:
            present_in.append(r["cell"])
        trip = (r.get("plan") or {}).get("date") == t_iso
        floor = on_floor(r, p, t_iso)
        if floor and not r["next"]:
            nodate_in.append(r["cell"])
            floor = False
        due = bool(not floor and not trip and r["next"] and not r.get("visit")
                   and r["dgo"] is not None and r["dgo"] <= SOON_DAYS)
        if floor or trip or due:
            rows.append({**r, "in": p["in"] if p else None, "here": bool(p and p["here"]),
                         "came": bool(p and p["came"]),
                         "floor": floor, "due": due})
    return {**head, "rows": rows, "nodate_in": nodate_in, "present_in": present_in,
            "live_at": live_at.isoformat() if live_at else None}


def trend(db: Session, scope, lo: date, hi: date, plants=None) -> dict:
    """«Tahlil»: per cell in reach, the days kept between `lo` and `hi` —
    people-days at work without a valid check (dated · no date) — and the
    26 weeks ahead's weeks."""
    from sqlalchemy import func
    from app.models import MedDay
    from app.services import turnover as tv
    from app.services.factory_scope import in_plant
    cmap = tv.cell_map(db)
    cells = {c["id"]: c for c in cmap.values()}
    per: dict[int, dict] = {}
    for r in db.query(MedDay).filter(MedDay.day >= lo, MedDay.day <= hi).all():
        c = cells.get(r.cell_id)
        if c is None or not scope.covers(c) or not in_plant(c["factory_id"], plants):
            continue
        a = per.setdefault(r.cell_id, {"came_expired": 0, "came_nodate": 0, "days": 0})
        a["came_expired"] += r.came_expired or 0
        a["came_nodate"] += r.came_nodate or 0
        a["days"] += 1
    # Who went to the clinic in the period, and how many of them after their
    # last day to go (`go_by` of the date the mark was made for) — the mark
    # stands one per worker, so a worker counts once.
    from app.models import MedVisit
    from app.services import verifix_org
    org, _ = verifix_org.stored(db)
    emps = (org or {}).get("emps") or {}
    for v in db.query(MedVisit).filter(MedVisit.visit_date >= lo, MedVisit.visit_date <= hi).all():
        e = emps.get(v.employee_id)
        if not e:
            continue
        c, _ = med_check.place(org, e, cmap)
        if c is None or not scope.covers(c) or not in_plant(c["factory_id"], plants):
            continue
        a = per.setdefault(c["id"], {"came_expired": 0, "came_nodate": 0, "days": 0})
        a["went"] = a.get("went", 0) + 1
        if v.for_next and v.visit_date > med_check.go_by(v.for_next):
            a["went_late"] = a.get("went_late", 0) + 1
    since = db.query(func.min(MedDay.day)).scalar()
    now = med_check.today()
    w0 = monday(now)
    weeks = []
    for i in range(26):
        s = w0 + timedelta(days=7 * i)
        days = [s + timedelta(days=k) for k in range(7)]
        weeks.append({"start": s.isoformat(),
                      "open": sum(1 for d in days if d >= now and med_check.is_open(d))})
    return {"today": now.isoformat(), "from": lo.isoformat(), "to": hi.isoformat(),
            "since": since.isoformat() if since else None,
            "cells": {str(k): v for k, v in per.items()}, "weeks": weeks}


# ── the daily record ──────────────────────────────────────────────────────────

def record_day(db: Session) -> int:
    """Write today's `med_days` row of every cell with production workers. The
    day's last write stands. Returns the cells written."""
    from app.models import MedDay
    from app.services import turnover as tv
    from app.services import verifix_org
    org, _ = verifix_org.stored(db)
    if not org or not org.get("med"):
        return 0
    cmap = tv.cell_map(db)
    pres, _ = presence(db)
    now = med_check.today()
    agg: dict[int, Counter] = defaultdict(Counter)
    meta: dict[int, dict] = {}
    for eid, e in (org.get("emps") or {}).items():
        if (e.get("status") or "W") != "W":
            continue
        c, _ = med_check.place(org, e, cmap)
        if c is None:
            continue
        nxt = med_check.parse(e.get("med_next"))
        valid = bool(nxt and now < nxt)
        a = agg[c["id"]]
        meta[c["id"]] = c
        a["workers"] += 1
        a["dated"] += bool(nxt)
        a["valid"] += valid
        p = pres.get(eid)
        if p and p["came"]:
            a["came"] += 1
            if not valid:
                a["came_expired" if nxt else "came_nodate"] += 1
    have = {r.cell_id: r for r in db.query(MedDay).filter(MedDay.day == now).all()}
    stamp = datetime.now(med_check.TZ)
    for cid, a in agg.items():
        row = have.get(cid)
        if row is None:
            row = MedDay(day=now, cell_id=cid)
            db.add(row)
        c = meta[cid]
        row.factory_id, row.manager_id, row.leader_id = c.get("factory_id"), c.get("manager_id"), c.get("leader_id")
        for k in ("workers", "dated", "valid", "came", "came_expired", "came_nodate"):
            setattr(row, k, int(a[k]))
        row.at = stamp
    db.commit()
    return len(agg)


def run_record() -> None:
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        record_day(db)
    except Exception:                    # noqa: BLE001 - the next pass tries again
        db.rollback()
        import logging
        logging.getLogger(__name__).exception("med-check day record failed")
    finally:
        db.close()


def register_jobs() -> None:
    """Every 30 minutes (mirrored in passenger_wsgi.py)."""
    from app.scheduler import schedule_interval
    schedule_interval("med-check-day", run_record, minutes=30)
