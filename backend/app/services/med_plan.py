"""«Tibbiy ko'rik» as an app (2026-12-21, docs/med-check.md «The app»): the
clinic plan, today's floor and the daily record behind «Tahlil».

The page `/med-check` (services/med_check.py) answers «who must go soon». The
app adds the three questions it could not:

* **Who is at work RIGHT NOW without a valid check?** (`presence`,
  `today_view`) — the live day's stored Verifix reads (`verifix_live`, read
  every minute by its own job) say who clocked in today; a worker in reach who
  came and holds no valid check is the first thing «Bugun» shows. Workers
  with NO date in Verifix are counted, not listed — they are HR's records to
  fill (the operator separated them on 2026-12-21).
* **When does each one go?** (`MedPlan`, `calendar`, `place_all`) — ONE
  planned clinic day per worker, the clinic's day capacity counted per PLANT
  and «at most N a day from one cell» per cell (`settings`, edited by the
  page's admins; the defaults `DEFAULT_PER_DAY` / `DEFAULT_PER_CELL` are
  placeholders until the operator sets the real numbers). «Avto reja» puts
  each worker `LEAD_DAYS` before their last day to go, earlier if that day is
  full, later (up to the last day) if every earlier day is; a worker already
  late goes on the first day with room. A worker sent from «Bugun»'s floor
  card is planned for today and never refused by a capacity — they may not
  work, whatever the clinic's queue.
* **How does it change over time?** (`MedDay`, `record_day`) — Verifix keeps
  only each worker's CURRENT dates, so nothing about past days can be rebuilt;
  every 30 minutes each cell's day is written (the day's last write stands):
  workers, dated, valid, came, came without a valid check. «Tahlil»'s
  «Ko'riksiz ishlangan kunlar» is the sum of those days, from the first one
  kept.

A plan, like a «Klinikaga bordi» mark, belongs to the `next` date Verifix
showed when it was made (`for_next`): a new date — the result came — retires
it without anybody's hand.

Nothing is sent to anybody: notifications wait for top management's word
(the operator, 2026-12-21).
"""
from __future__ import annotations

import json
import threading
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from typing import Callable, Iterable, Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services import med_check

SETTINGS_KEY = "med_clinic"
DEFAULT_PER_DAY = 12      # the clinic's people a day, per plant — a placeholder until set
DEFAULT_PER_CELL = 2      # people a day from one cell — a placeholder until set
MAX_SETTING = 500
PLAN_AHEAD_DAYS = 60      # how far ahead a day may be planned
LEAD_DAYS = 2             # «Avto reja» aims this many days before the last day to go
LATE_REACH = 14           # a late worker is placed within this many days of the first day
WEEK_AHEAD = 6            # «Bugun»'s «Kelgusi kunlar»: the next six open days
SOON_DAYS = 14            # «Bugun»: a worker due within this many days and not planned is counted
CAL_WEEKS = 3             # «Klinika rejasi»: three weeks, Monday → Saturday
LOCK_KEY = 7_331_421      # pg_advisory_xact_lock: one capacity check at a time
ON_SITE = ("inside", "break")


def _int(v, default: int) -> int:
    try:
        n = int(v)
    except (TypeError, ValueError):
        return default
    return n if 1 <= n <= MAX_SETTING else default


# ── the clinic's limits ───────────────────────────────────────────────────────

def settings(db: Session) -> dict:
    """{"per_cell": n, "per_day": {plant id (str): n}, "default_per_day": n}."""
    from app.models import AppSetting
    row = db.get(AppSetting, SETTINGS_KEY)
    raw: dict = {}
    if row is not None:
        try:
            raw = json.loads(row.value) or {}
        except (TypeError, ValueError):
            raw = {}
    per_day = {str(k): _int(v, DEFAULT_PER_DAY) for k, v in (raw.get("per_day") or {}).items()}
    return {"per_cell": _int(raw.get("per_cell"), DEFAULT_PER_CELL), "per_day": per_day,
            "default_per_day": DEFAULT_PER_DAY, "set": bool(raw)}


def cap_of(s: dict, factory_id) -> int:
    return s["per_day"].get(str(factory_id), s["default_per_day"])


def save_settings(db: Session, per_cell: int, per_day: dict) -> dict:
    from app.models import AppSetting
    value = json.dumps({"per_cell": int(per_cell),
                        "per_day": {str(k): int(v) for k, v in per_day.items()}})
    row = db.get(AppSetting, SETTINGS_KEY)
    if row is None:
        db.add(AppSetting(key=SETTINGS_KEY, value=value))
    else:
        row.value = value
    db.commit()
    return settings(db)


# ── the calendar ──────────────────────────────────────────────────────────────

def monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def open_days_after(d: date, n: int) -> list[date]:
    """The next `n` open days after `d` (not Sundays, not public holidays)."""
    out, x = [], d
    while len(out) < n:
        x += timedelta(days=1)
        if med_check.is_open(x):
            out.append(x)
    return out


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
    return {p.employee_id: p for p in db.query(MedPlan).all()}


def standing_plan(p, next_d: Optional[date]):
    """The plan while it still applies — made for the date Verifix shows now."""
    if p is None or p.for_next != next_d:
        return None
    return p


def clinic_days(db: Session, cell_id: int, lo: date, hi: date) -> list[tuple[str, str]]:
    """«Ish grafigi»'s clinic marker: (worker name as Verifix spells it, ISO
    day) for every standing plan of the cell's workers between `lo` and `hi`."""
    from app.models import MedPlan
    from app.services import verifix_org
    plans = (db.query(MedPlan).filter(MedPlan.cell_id == cell_id, MedPlan.plan_date >= lo,
                                      MedPlan.plan_date <= hi).all())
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


def loads(db: Session, org: dict, lo: date, hi: date,
          exclude: Iterable[str] = ()) -> tuple[Counter, Counter]:
    """(people planned per (plant, day), per (cell, day)) between `lo` and
    `hi` — EVERY standing plan, whoever made it and whoever may see it: the
    clinic is shared by the whole plant."""
    from app.models import MedPlan
    skip = set(exclude)
    emps = (org or {}).get("emps") or {}
    plant: Counter = Counter()
    cell: Counter = Counter()
    for p in db.query(MedPlan).filter(MedPlan.plan_date >= lo, MedPlan.plan_date <= hi).all():
        if p.employee_id in skip:
            continue
        e = emps.get(p.employee_id)
        if not e or (e.get("status") or "W") != "W":
            continue
        if standing_plan(p, med_check.parse(e.get("med_next"))) is None:
            continue
        plant[(p.factory_id, p.plan_date)] += 1
        cell[(p.cell_id, p.plan_date)] += 1
    return plant, cell


def place_all(queue: list[tuple], plant_load: Counter, cell_load: Counter,
              cap: Callable[[object], int], per_cell: int, first: date, until: date,
              open_fn: Callable[[date], bool] = med_check.is_open,
              lead: int = LEAD_DAYS, late_reach: int = LATE_REACH) -> tuple[dict, list]:
    """«Avto reja». `queue` = [(employee id, go-by day or None, plant, cell)],
    most urgent first. Each worker goes `lead` days before their go-by day —
    the latest open day on or before it with room, then (every earlier day
    full) the days after it up to the go-by day itself; a worker whose go-by
    day is before `first` goes on the first day with room within
    `late_reach`. Nothing after `until`. The loads are counted up as each is
    placed. Returns ({employee id: day}, [employee ids no day was found for])."""
    out: dict = {}
    left: list = []

    def room(fid, cid, d) -> bool:
        return plant_load[(fid, d)] < cap(fid) and cell_load[(cid, d)] < per_cell

    for eid, go, fid, cid in queue:
        if go is None or go < first:
            end = min(until, first + timedelta(days=late_reach))
            cands = [first + timedelta(days=i) for i in range((end - first).days + 1)]
        else:
            stop = min(go, until)
            target = max(first, min(stop, go - timedelta(days=lead)))
            back = [target - timedelta(days=i) for i in range((target - first).days + 1)]
            fwd = [target + timedelta(days=i) for i in range(1, (stop - target).days + 1)]
            cands = back + fwd
        got = next((d for d in cands if open_fn(d) and room(fid, cid, d)), None)
        if got is None:
            left.append(eid)
            continue
        out[eid] = got
        plant_load[(fid, got)] += 1
        cell_load[(cid, got)] += 1
    return out, left


def over(plant_load: Counter, cell_load: Counter, s: dict,
         touched: Iterable[tuple]) -> Optional[dict]:
    """The first (plant, cell, day) of `touched` past a limit — None when all fit."""
    for fid, cid, d in touched:
        if plant_load[(fid, d)] > cap_of(s, fid):
            return {"date": d.isoformat(), "what": "plant", "factory_id": fid, "cap": cap_of(s, fid)}
        if cell_load[(cid, d)] > s["per_cell"]:
            return {"date": d.isoformat(), "what": "cell", "cell_id": cid, "cap": s["per_cell"]}
    return None


def lock(db: Session) -> None:
    """One capacity check-and-write at a time, for the rest of this transaction."""
    db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": LOCK_KEY})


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

def today_view(db: Session, scope, *, plants=None, can_mark) -> dict:
    """«Bugun»: the board's rows that matter today — at work without a valid
    check, planned from today to the sixth open day ahead, or due within
    `SOON_DAYS` and not planned — each with today's clock-in. Workers with no
    date who came are only counted, per cell (`nodate_in`), and so is everybody
    in reach at work (`present_in`)."""
    b = med_check.board(db, scope, plants=plants, can_mark=can_mark)
    now = med_check.today()
    week = open_days_after(now, WEEK_AHEAD)
    head = {**{k: b[k] for k in ("today", "at", "result_days", "warn_days", "ready")},
            "week": [d.isoformat() for d in week], "soon_days": SOON_DAYS,
            "cells": b.get("cells", {}), "units": b.get("units", {})}
    if not b["ready"]:
        return {**head, "rows": [], "nodate_in": [], "present_in": [], "live_at": None}
    pres, live_at = presence(db)
    t_iso, last = now.isoformat(), week[-1].isoformat()
    rows, nodate_in, present_in = [], [], []
    for r in b["rows"]:
        p = pres.get(r["id"])
        if p is not None:
            present_in.append(r["cell"])
        pd = (r.get("plan") or {}).get("date")
        planned = pd is not None and t_iso <= pd <= last
        # On the floor = at work today without a valid check and not already
        # on today's trip (a worker sent to the clinic is listed there instead).
        on_floor = p is not None and not r["valid"] and pd != t_iso
        if on_floor and not r["next"]:
            nodate_in.append(r["cell"])
            on_floor = False
        due = bool(not on_floor and r["next"] and not r.get("visit") and not (pd and pd >= t_iso)
                   and r["dgo"] is not None and r["dgo"] <= SOON_DAYS)
        if on_floor or planned or due:
            rows.append({**r, "in": p["in"] if p else None, "here": bool(p and p["here"]),
                         "came": bool(p and p["came"]),
                         "floor": on_floor, "due": due})
    return {**head, "rows": rows, "nodate_in": nodate_in, "present_in": present_in,
            "live_at": live_at.isoformat() if live_at else None}


def calendar(db: Session, start: Optional[date]) -> dict:
    """«Klinika rejasi»'s three weeks, Monday → Saturday, from the week of
    `start` (this week by default): each day open or not and the people
    planned on it per plant — everybody's, the clinic being one."""
    from app.models import Factory
    from app.services import verifix_org
    now = med_check.today()
    first = monday(start or now)
    days = [first + timedelta(days=w * 7 + i) for w in range(CAL_WEEKS) for i in range(6)]
    org, _ = verifix_org.stored(db)
    plant, _ = loads(db, org or {}, days[0], days[-1])
    per: dict[str, dict] = defaultdict(dict)
    for (fid, d), n in plant.items():
        per[d.isoformat()][str(fid)] = n
    out = []
    for d in days:
        out.append({"date": d.isoformat(), "open": med_check.is_open(d),
                    "holiday": d in med_check.holidays(d.year), "past": d < now,
                    "plants": per.get(d.isoformat(), {})})
    names = {str(f.id): {"uz": f.name_uz, "uz_cyrl": f.name_uz_cyrl, "ru": f.name_ru, "en": f.name_en,
                         "code": f.code}
             for f in db.query(Factory).filter(Factory.archived.is_(False)).all()}
    return {"today": now.isoformat(), "start": first.isoformat(), "this_week": monday(now).isoformat(),
            "days": out, "settings": settings(db), "factories": names,
            "lead_days": LEAD_DAYS, "ahead_days": PLAN_AHEAD_DAYS}


def trend(db: Session, scope, lo: date, hi: date, plants=None) -> dict:
    """«Tahlil»: per cell in reach, the days kept between `lo` and `hi` —
    people-days at work without a valid check (dated · no date) — and the
    26 weeks ahead's open days for the capacity line."""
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
            "cells": {str(k): v for k, v in per.items()}, "weeks": weeks, "settings": settings(db)}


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
