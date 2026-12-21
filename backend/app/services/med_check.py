"""«Tibbiy ko'rik» (/med-check) — when each worker must go for the medical
check, so a valid result is in hand the morning the old one runs out
(2026-12-21, docs/med-check.md).

THE RULE (the operator's rulings of 2026-12-21, asked one by one):

* **Verifix's `next_medical_check_date` is the FIRST DAY WITHOUT a valid
  check** — the safe reading of a field Verifix does not define. The page
  prints the check's last valid day, `next − 1`, as «Ko'rik tugaydi».
* **The clinic's result comes within `RESULT_DAYS` (14) days**, so the last
  day to go is `next − 14`; on a Sunday or a public holiday (`is_open`) the
  day before it that is open. The operator's example: the check ends 26 Dec,
  a valid one is needed on the 27th, so the worker goes by the 13th — a
  Sunday in 2026, so by Saturday the 12th.
* **States**, one per worker (`judge`):
  `none` — Verifix holds no date: red, counted with expired;
  `expired` — today is `next` or later: red, «Muddati o'tgan»;
  `late` — the last day to go has passed, the check still runs: red;
  `soon` — 0 … `WARN_DAYS` (5) days left to go: yellow;
  `ok` — further off: no colour;
  `waiting` — the worker's leader marked «Klinikaga bordi» for THIS
  `next` date and fewer than `RESULT_DAYS` days have passed since the
  visit: grey, «Natija kutilmoqda»;
  `noresult` — that mark is older than `RESULT_DAYS` and Verifix still
  shows the same date: red again.
  A mark stops applying the moment Verifix shows another `next` date — the
  result arrived — so nobody has to take it off.
* **Holidays** (`holidays`): Uzbekistan's fixed public holidays — 1 Jan,
  8 Mar, 21 Mar, 9 May, 1 Sep, 1 Oct, 8 Dec — and the first days of both
  Eids, calculated from the moon by `kitchen_forecast.calculated` (it matches
  every decree of 2024–2026). An extra day off the government declares for
  one year is not in it — the operator confirmed the list (2026-12-21).

THE DATA is the stored Verifix org (`verifix_org.stored`, re-read every ten
minutes by the sync's job): its working employees, each placed in the
/cells cell of their CURRENT org unit's code — «Xodim kartasi»' rule
(`people.cell_of`), an archived cell counting as none. Only the two dates are
read; Verifix's own `medical_status` is not — the state is ours. Who sees
whom is «Xodim kartasi»' reach (`routers/people._scope`): a worker in no cell
is seen only by those who see everybody (admins, top-managers).

Nothing is sent to anybody: notifications wait for top management's word
(the operator, 2026-12-21).
"""
from __future__ import annotations

import threading
from datetime import date, datetime, timedelta
from typing import Callable, Optional
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

TZ = ZoneInfo("Asia/Tashkent")

RESULT_DAYS = 14      # the clinic's result is out within this many days
WARN_DAYS = 5         # yellow from this many days before the last day to go
MARK_BACK_DAYS = 60   # how far back a «Klinikaga bordi» date may be typed

# Uzbekistan's fixed public holidays (month, day) — the Labour Code's list.
FIXED_HOLIDAYS = ((1, 1), (3, 8), (3, 21), (5, 9), (9, 1), (10, 1), (12, 8))

STATES = ("none", "expired", "late", "soon", "ok", "waiting", "noresult")

_hol_lock = threading.Lock()
_hol: dict[int, frozenset] = {}


def today() -> date:
    return datetime.now(TZ).date()


def _iso(d: Optional[date]) -> Optional[str]:
    return d.isoformat() if d else None


def parse(raw) -> Optional[date]:
    try:
        return date.fromisoformat(str(raw)[:10]) if raw else None
    except ValueError:
        return None


# ── the calendar ──────────────────────────────────────────────────────────────

def holidays(year: int) -> frozenset:
    """The public holidays of one year: the fixed ones and both Eids' first days."""
    with _hol_lock:
        got = _hol.get(year)
    if got is not None:
        return got
    from app.services.kitchen_forecast import calculated
    days = {date(year, m, d) for m, d in FIXED_HOLIDAYS}
    for firsts in calculated(range(year, year + 1)).values():
        days.update(firsts)
    got = frozenset(days)
    with _hol_lock:
        _hol[year] = got
    return got


def is_open(d: date) -> bool:
    """A day a clinic visit can be made on: not a Sunday, not a public holiday."""
    return d.weekday() != 6 and d not in holidays(d.year)


def go_by(next_d: date) -> date:
    """The last day to go: `RESULT_DAYS` before the first day without a valid
    check, stepped back to the last open day."""
    d = next_d - timedelta(days=RESULT_DAYS)
    for _ in range(14):
        if is_open(d):
            return d
        d -= timedelta(days=1)
    return d


# ── one worker ────────────────────────────────────────────────────────────────

def judge(now: date, next_d: Optional[date], visit: Optional[date]) -> dict:
    """The worker's state on `now`. `visit` is a «Klinikaga bordi» mark that
    still applies (set for this same `next_d`)."""
    exp = next_d - timedelta(days=1) if next_d else None
    go = go_by(next_d) if next_d else None
    out = {"exp": _iso(exp), "go": _iso(go),
           "dgo": (go - now).days if go else None,
           "dexp": (exp - now).days if exp else None,
           "valid": bool(next_d and now < next_d)}
    if visit is not None:
        out["state"] = "waiting" if (now - visit).days <= RESULT_DAYS else "noresult"
        out["result_by"] = _iso(visit + timedelta(days=RESULT_DAYS))
        return out
    if next_d is None:
        out["state"] = "none"
    elif now >= next_d:
        out["state"] = "expired"
    elif out["dgo"] < 0:
        out["state"] = "late"
    elif out["dgo"] <= WARN_DAYS:
        out["state"] = "soon"
    else:
        out["state"] = "ok"
    return out


# ── the board ─────────────────────────────────────────────────────────────────

def _visits(db: Session) -> dict[str, object]:
    from app.models import MedVisit
    return {v.employee_id: v for v in db.query(MedVisit).all()}


def standing_visit(v, next_d: Optional[date]) -> Optional[date]:
    """The mark's visit day while it still applies — set for the date Verifix
    shows now; None once Verifix shows another (the result came)."""
    if v is None or v.for_next != next_d:
        return None
    return v.visit_date


def place(org: dict, e: dict, cmap: dict) -> tuple[Optional[dict], str]:
    """(the /cells cell a worker stands in — None for none or an archived one,
    their Verifix org unit's name)."""
    from app.services import turnover as tv
    d = (org.get("divs") or {}).get(e.get("unit") or "") or {}
    code = tv.unit_code(d.get("raw_code"), d.get("name"))
    k = tv.code_key(code) if code else None
    c = cmap.get(k) if k else None
    if c is not None and c.get("archived"):
        c = None
    return c, d.get("name") or ""


def board(db: Session, scope, *, plants=None, can_mark: Callable[[Optional[dict]], bool]) -> dict:
    """Every working PRODUCTION employee in the viewer's reach — a worker who
    stands in a live /cells cell; offices and departments in no cell are not
    listed (the operator, 2026-12-21) — judged for today. The page filters and
    counts in the browser: shift, brigadir, leader and cell over `cells` /
    `units`; a plant pick (`plants`) is applied here. `photo` says Verifix
    holds the worker's face, served by `/api/med-check/photo/{id}`."""
    from app.services import turnover as tv
    from app.services import verifix_org
    from app.services.factory_scope import in_plant

    now = today()
    org, at = verifix_org.stored(db)
    head = {"today": now.isoformat(), "at": at.isoformat() if at else None,
            "result_days": RESULT_DAYS, "warn_days": WARN_DAYS}
    if not org:
        return {**head, "ready": False, "rows": [], "cells": {}, "units": {}}
    if not org.get("med"):
        # The stored read is older than the medical dates: the next pass of
        # the sync (every ten minutes) carries them.
        return {**head, "ready": False, "rows": [], "cells": {}, "units": {}}

    from app.services import med_plan
    cmap = tv.cell_map(db)
    visits = _visits(db)
    plans = med_plan.all_plans(db)
    rows, cells, units = [], {}, {}
    for eid, e in (org.get("emps") or {}).items():
        if (e.get("status") or "W") != "W":
            continue
        c, _ = place(org, e, cmap)
        if c is None or not scope.covers(c) or not in_plant(c["factory_id"], plants):
            continue
        next_d = parse(e.get("med_next"))
        v = visits.get(eid)
        seen = standing_visit(v, next_d)
        j = judge(now, next_d, seen)
        row = {"id": eid, "name": e.get("name") or f"#{eid}", "cell": c["id"],
               "next": _iso(next_d), "last": e.get("med_last"), **j,
               "photo": bool(e.get("photo")), "mark": bool(can_mark(c))}
        if seen is not None:
            row["visit"] = {"date": seen.isoformat(), "by": v.set_by_name}
        pl = med_plan.standing_plan(plans.get(eid), next_d)
        if pl is not None:
            # «Klinika rejasi» (services/med_plan.py): the day the worker is planned to go.
            row["plan"] = {"date": pl.plan_date.isoformat(), "source": pl.source, "by": pl.set_by_name}
        rows.append(row)
        if c["id"] not in cells:
            cells[c["id"]] = {"id": c["id"], "code": c["code"], "unit": c["manager_id"],
                              "shift": c["shift"], "factory_id": c["factory_id"],
                              "leader_id": c.get("leader_id"), "leader": c.get("leader")}
            if c["manager_id"] and c["manager_id"] not in units:
                units[c["manager_id"]] = {"id": c["manager_id"], "name": c["brigadir"],
                                          "shift": c["shift"], "factory_id": c["factory_id"]}
    return {**head, "ready": True, "rows": rows, "cells": cells, "units": units}
