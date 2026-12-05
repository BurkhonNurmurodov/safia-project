"""«Xodim kartasi» — the days of a person the platform keeps NO attendance for,
read straight from Verifix BY EMPLOYEE ID (2026-12-05, the operator: «Read
from Verifix by employee id»).

WHY. An `attendance` row is written by the day close's copy of a live day, and
a live day lists the people whose Verifix org unit is a /cells cell counted in
the загрузка that has a brigadir (`verifix_live._registry` + `_homes`).
Everybody else — a department that is no cell («Отдел технологов»), a cell
nobody runs, a cell off the загрузка — has no stored day at all, so their
card's «Davomat» was empty: about 1,100 of the 3,088 working people on
4 Dec 2026.

WHO. `applies(db, cell)`: the person's CURRENT cell is not a counted cell with
a brigadir. A person on a brigadir's list is never read here — their days are
the unit's own, closed by its brigadir, and the card keeps saying what
/workers says.

WHAT. `core/timesheet$export` for ONE employee id, a calendar month per call
(the shape `verifix_cell_hours` reads), months side by side. A finished day
becomes the row «Davomat» would store for it (`verifix_attendance._row`) and
is folded by the card's own rule (`people.by_day`, /workers' predicates); a
day still being worked — today's, or a night shift begun yesterday — is read
the way the live engine reads a person (`verifix_live._person`, with no door
marks: the report's own clocks). These days carry no cell and pass no day
close, and a STORED day always wins over them (`merge`).

BOUNDS. Never an empty employee filter — Verifix reads that as EVERYBODY. One
read of a person at a time. A month is kept in this process: the running month
`HOT_S`, the one before it `WARM_S`, older ones `COLD_S`. A failure is
remembered `BACKOFF_S` — for everybody when Verifix itself is unreachable — so
no card waits on a dead Verifix twice. The whole read is bounded by `BUDGET_S`
and one call by `CALL_S`. Whatever happens the card is served: with what was
read, and the reason the rest is missing.

Privacy: the report's clocks, facts and schedule name of ONE person. Nothing
else of the record is kept (`verifix_live._trim_day`).
"""
from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time as dtime, timedelta
from types import SimpleNamespace
from typing import Optional

from sqlalchemy.orm import Session

from app.models import Cell

log = logging.getLogger(__name__)

HOT_S = 300              # the running month is read again this often
WARM_S = 1800            # …last month (Verifix still fills late check-outs and leave)
COLD_S = 6 * 3600        # …anything older
BACKOFF_S = 60           # a failed read is not tried again this soon
BUDGET_S = 12.0          # one card's whole read
CALL_S = 10.0            # one Verifix call (the shared client waits 25 s)
SIDE_BY_SIDE = 4         # months read at the same time
MAX_MONTHS = 14          # a card's longest period (400 days) and no more
KEEP = 600               # months kept in this process
NIGHT_ENDS_H = 6         # a day whose schedule names no window is over at 06:00 (`verifix_live._person`)

# Codes after which Verifix would answer everybody the same way.
_EVERYBODY = {"unauthorized", "redirect", "not_found", "network", "timeout"}

_lock = threading.Lock()
_kept: dict[tuple[str, date], tuple[float, dict]] = {}   # (employee id, month) → (read at, month)
_failed: dict[str, tuple[float, str]] = {}               # employee id → (failed at, code)
_down: list = [0.0, ""]                                  # Verifix itself: [until, code]
_eid_locks: dict[str, threading.Lock] = {}


# ── who ───────────────────────────────────────────────────────────────────────

def applies(db: Session, cell: Optional[dict]) -> bool:
    """True for a person on NO brigadir's counted list — the live engine's own
    rule (`verifix_live._registry` + `_homes`): the cell is counted in the
    загрузка and has a brigadir."""
    if not cell or not cell.get("id") or not cell.get("manager_id"):
        return True
    return not db.query(Cell.in_load).filter(Cell.id == cell["id"]).scalar()


# ── months ────────────────────────────────────────────────────────────────────

def _next(m: date) -> date:
    return date(m.year + (m.month == 12), m.month % 12 + 1, 1)


def months(lo: date, hi: date) -> list[date]:
    """The first day of every calendar month touching [lo, hi]."""
    out, m = [], lo.replace(day=1)
    while m <= hi:
        out.append(m)
        m = _next(m)
    return out


def _ttl(m: date, today: date) -> float:
    cur = today.replace(day=1)
    if m >= cur:
        return HOT_S
    return WARM_S if _next(m) == cur else COLD_S


def _clocked(d: dict) -> bool:
    return bool(d.get("input_time") or d.get("output_time"))


def _read_month(cfg: dict, eid: str, m: date, hi: date, deadline: float) -> dict:
    """One person's report days of [m, hi] — {hi, days: {date: {d, schedule}}}."""
    import httpx

    from app.services import verifix, verifix_live
    body = {"period_begin_date": verifix._dmy(m), "period_end_date": verifix._dmy(hi),
            "division_ids": [], "employee_ids": [int(eid)]}
    days: dict[date, dict] = {}
    with verifix.client(cfg) as cl:
        cl.timeout = httpx.Timeout(CALL_S, connect=5.0)
        for page in verifix.each_page(cl, "core/timesheet$export", body,
                                      limit=verifix.LIMIT_TIMESHEET, deadline=deadline):
            for rec in page or []:
                if str(rec.get("employee_id") or "") != eid:
                    continue
                schedule = rec.get("schedule_name") or ""
                for d in rec.get("days") or []:
                    day = verifix_live._d(d.get("date"))
                    if day is None or not (m <= day <= hi):
                        continue
                    one = {"d": verifix_live._trim_day(d), "schedule": schedule}
                    had = days.get(day)
                    # Two records of one person (a schedule changed mid-month)
                    # may both name a day: the one somebody clocked is the day.
                    if had is None or (_clocked(one["d"]) and not _clocked(had["d"])):
                        days[day] = one
    return {"hi": hi, "days": days, "at": verifix_live.now_local().isoformat(timespec="seconds")}


def _eid_lock(eid: str) -> threading.Lock:
    with _lock:
        lk = _eid_locks.get(eid)
        if lk is None:
            if len(_eid_locks) > 2000:
                _eid_locks.clear()
            lk = _eid_locks[eid] = threading.Lock()
        return lk


def _pick(eid: str, want: list[date], today: date) -> tuple[dict, list, dict]:
    """(fresh months, [(month, its last day)] still to read, stale months)."""
    now = time.monotonic()
    fresh, todo, stale = {}, [], {}
    with _lock:
        for m in want:
            end = min(_next(m) - timedelta(days=1), today)
            hit = _kept.get((eid, m))
            if hit and now - hit[0] < _ttl(m, today) and hit[1]["hi"] >= end:
                fresh[m] = hit[1]
            else:
                todo.append((m, end))
                if hit:
                    stale[m] = hit[1]
    return fresh, todo, stale


def _remembered(eid: str) -> Optional[str]:
    now = time.monotonic()
    with _lock:
        if _down[0] > now:
            return _down[1]
        hit = _failed.get(eid)
        return hit[1] if hit and now - hit[0] < BACKOFF_S else None


def _note_failure(eid: str, code: str) -> None:
    now = time.monotonic()
    with _lock:
        if code in _EVERYBODY:
            _down[0], _down[1] = now + BACKOFF_S, code
        _failed[eid] = (now, code)
        if len(_failed) > 2000:
            for k in sorted(_failed, key=lambda k: _failed[k][0])[:1000]:
                _failed.pop(k, None)


def _keep(eid: str, got: dict) -> None:
    now = time.monotonic()
    with _lock:
        for m, month in got.items():
            _kept[(eid, m)] = (now, month)
        if len(_kept) > KEEP:
            for k in sorted(_kept, key=lambda k: _kept[k][0])[:KEEP // 2]:
                _kept.pop(k, None)


def plan(a: date, b: date, month: Optional[date], today: date) -> tuple[list[date], bool]:
    """The months ONE card asks for, most wanted first — the period shown, the
    «Davomat» calendar's month, today's (the hero's line), then what the
    tiles compare against (the previous period, the seven weekly points) — cut
    to `MAX_MONTHS`; and whether the previous period is among them whole."""
    from app.services.people import SPARK_WEEKS
    span = (b - a).days + 1
    prev_lo, prev_hi = a - timedelta(days=span), a - timedelta(days=1)
    back = min(prev_lo, b - timedelta(days=7 * SPARK_WEEKS - 1))
    order = list(reversed(months(a, b)))
    if month:
        order.append(month.replace(day=1))
    order += reversed(months(today - timedelta(days=1), today))
    order += reversed(months(back, prev_hi))
    out: list[date] = []
    for m in order:
        if m <= today and m not in out:
            out.append(m)
    out = out[:MAX_MONTHS]
    return out, all(m in out for m in months(prev_lo, prev_hi))


def read(db: Session, eid: str, want: list[date], today: date) -> tuple[dict, Optional[str]]:
    """({month start: month}, why something is missing) for the months asked
    (their first days). Never raises: a month that could not be read is served
    from its last read when there is one."""
    from app.services import verifix
    eid = str(eid or "")
    if not eid.isdigit():                  # no id → nothing to ask (an empty filter is everybody)
        return {}, "no_id"
    want = [m for m in dict.fromkeys(want) if m <= today][:MAX_MONTHS]
    if not want:
        return {}, None
    fresh, todo, stale = _pick(eid, want, today)
    if not todo:
        return fresh, None
    code = _remembered(eid)
    if code:
        return {**stale, **fresh}, code
    try:
        cfg = verifix.config(db, with_password=True)
    except Exception:  # noqa: BLE001 — a setting that cannot be read is «not connected»
        log.exception("people: the Verifix connection could not be read")
        return {**stale, **fresh}, "not_configured"
    if not (cfg.get("login") and cfg.get("password") and cfg.get("filial_id")):
        return {**stale, **fresh}, "not_configured"
    if db is not None:
        db.rollback()                      # no transaction held across the API calls

    with _eid_lock(eid):
        # Somebody else may have read these very months while this one waited.
        fresh, todo, stale = _pick(eid, want, today)
        if not todo:
            return fresh, None
        code = _remembered(eid)
        if code:
            return {**stale, **fresh}, code
        deadline = time.monotonic() + BUDGET_S
        got: dict = {}
        with ThreadPoolExecutor(max_workers=min(SIDE_BY_SIDE, len(todo)),
                                thread_name_prefix="people-verifix") as pool:
            futs = [(m, pool.submit(_read_month, cfg, eid, m, end, deadline)) for m, end in todo]
            for m, f in futs:
                try:
                    got[m] = f.result()
                except verifix.VerifixError as exc:
                    code = code or exc.code
                except Exception:  # noqa: BLE001 — the card is served without these days
                    log.exception("people: Verifix days of %s (%s) could not be read", eid, m)
                    code = code or "error"
        _keep(eid, got)
        if code:
            _note_failure(eid, code)
            log.warning("people: Verifix days of %s: %s (%s of %s months read)",
                        eid, code, len(got), len(todo))
    return {**stale, **fresh, **got}, code


# ── report days → the card's days ─────────────────────────────────────────────

def _facts(d: dict) -> dict:
    out: dict[str, float] = {}
    for f in d.get("facts") or []:
        k = str(f.get("time_kind_id") or "")
        try:
            v = float(f.get("fact_value") or 0)
        except (TypeError, ValueError):
            v = 0.0
        if k and v:
            out[k] = out.get(k, 0.0) + v
    return out


def _running(day: date, d: dict, pd: dict, schedule: str, read_at: Optional[str]) -> dict:
    """A day still being worked, in the shape the card gives the stored live day."""
    from app.routers.workers import _py_on_leave
    from app.services import verifix_attendance
    came = pd["in"] is not None
    mark = None
    if not came and pd["status"] != "not_yet":
        mark = verifix_attendance._mark(_facts(d), d)
    hours = pd.get("hours")
    return {"date": day, "rows": [], "came": came,
            "leave": bool(not came and _py_on_leave(None, mark)),
            "hours": round(float(hours), 2) if (came and hours is not None) else 0.0,
            "cells": [], "units": [], "closed": False,
            "in": pd["in"].strftime("%H:%M") if pd["in"] else None,
            "out": pd["out"].strftime("%H:%M") if pd["out"] else None,
            "mark": mark, "no_out": pd["status"] == "no_out",
            "live": True, "vfx": True, "status": pd["status"],
            "schedule": schedule or None, "read_at": read_at}


def _still_at_work(pd: dict, now: datetime, midnight: datetime) -> bool:
    """Yesterday's day is still being worked: a shift the schedule itself
    carries past midnight and the live engine still reads as inside — or an
    arrival with no departure while the night is not over. The second is for a
    schedule that names no such window («24 час» ends at midnight; the plant's
    technologists come at 19:00 and leave at 04:00): 06:00 is the engine's own
    end of a day without a window. After it the day is a finished one with a
    missing check-out, as a stored row would be."""
    if pd["status"] in ("inside", "break") and pd["end"] is not None and pd["end"] > midnight:
        return True
    return (pd["in"] is not None and pd["out"] is None
            and now < midnight + timedelta(hours=NIGHT_ENDS_H))


def fold(got: dict, p: dict, today: date, now: datetime, rule: dict,
         formula: Optional[dict]) -> dict[date, dict]:
    """{date: the card's day} from the months read. No day after today; a day
    outside the person's employment only when somebody clocked it (the report
    prints a working day nobody came to as an absence, hired or not)."""
    from app.services import people, verifix_attendance, verifix_live
    hired = p.get("hired")
    gone = p.get("dismissed") if p.get("status") == "D" else None
    midnight = datetime.combine(today, dtime(0))
    rows, out = [], {}
    for month in got.values():
        for day, one in month["days"].items():
            if day > today:
                continue
            d, schedule = one["d"], one.get("schedule") or ""
            if not _clocked(d) and ((hired and day < hired) or (gone and day > gone)):
                continue
            if day >= today - timedelta(days=1):
                pd = verifix_live._person(day, now, {"schedule": schedule, "days": [d]}, [], formula)
                if day == today or _still_at_work(pd, now, midnight):
                    out[day] = _running(day, d, pd, schedule, month.get("at"))
                    continue
            r = verifix_attendance._row({"schedule_name": schedule}, d, rule)
            rows.append(SimpleNamespace(id=None, date=day, hours_worked=r["hours_worked"],
                                        clock_in_out=r["clock_in_out"], verifix_code=None,
                                        manager_id=None))
    for day, x in people.by_day(rows, {}, set()).items():
        x["rows"] = []
        x["vfx"] = True
        out[day] = x
    return out


def _schedule(got: dict) -> Optional[str]:
    """The schedule Verifix names on the newest day read."""
    best = None
    for month in got.values():
        for day, one in month["days"].items():
            if one.get("schedule") and (best is None or day > best[0]):
                best = (day, one["schedule"])
    return best[1] if best else None


def _hero_today(days: dict, today: date) -> Optional[dict]:
    """The card's «today» line: the shift being worked (a night begun
    yesterday is one — also one with no check-out yet), else calendar today's
    day."""
    run = [x for x in days.values() if x.get("live")]
    if not run:
        return None
    at_work = ([x for x in run if x.get("status") in ("inside", "break")]
               or [x for x in run if x["date"] < today and x["came"] and not x["out"]])
    x = max(at_work or [y for y in run if y["date"] == today] or run, key=lambda y: y["date"])
    return {"date": x["date"].isoformat(), "status": x["status"], "in": x["in"], "out": x["out"],
            "hours": x["hours"] if x["came"] else None, "came": x["came"], "mark": x["mark"],
            "unit_id": None, "unit": None, "cell": None, "schedule": x.get("schedule"),
            "read_at": x.get("read_at")}


def days(db: Session, eid: str, p: dict, a: date, b: date, month: Optional[date],
         today: date, now: Optional[datetime] = None) -> dict:
    """What the card adds for a person off every brigadir's list, for the
    period [a, b] and the calendar month asked: {days: {date: day}, schedule,
    today, error, prev_ok}. `prev_ok` — the previous period was read whole, so
    the tiles may compare against it. Never raises."""
    none = {"days": {}, "schedule": None, "today": None, "error": None, "prev_ok": False}
    try:
        from app.services import verifix_attendance, verifix_live
        want, prev_ok = plan(a, b, month, today)
        got, code = read(db, eid, want, today)
        if not got:
            return {**none, "error": code}
        out = fold(got, p, today, now or verifix_live.now_local(),
                   verifix_attendance.hours_rule(db), verifix_live._formula(db))
        span = (b - a).days + 1
        prev = months(a - timedelta(days=span), a - timedelta(days=1))
        return {"days": out, "schedule": _schedule(got), "today": _hero_today(out, today),
                "error": code, "prev_ok": prev_ok and all(m in got for m in prev)}
    except Exception:  # noqa: BLE001 — Verifix's days, never the card
        log.exception("people: Verifix days of %s could not be folded", eid)
        return {**none, "error": "error"}


def merge(stored: dict, vfx: dict) -> dict:
    """The stored days with Verifix's laid UNDER them: a stored day — a closed
    row, a row not closed yet, the stored live day — always wins. A new dict;
    the kept fold is never touched."""
    out = dict(vfx)
    out.update(stored)
    return out
