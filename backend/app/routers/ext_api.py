"""The external read API (`/api/ext/v1`, 2026-11-11) — another system asks for
the cells, a day's plan and SKUs per cell, a day's clock-in/out per cell, and
(2026-11-27) the «Uskunalar» equipment register, and (2026-12-28) every team
with its Verifix name, its IMS name and whether it works today.

Read-only, five GETs, no session: the caller presents a personal TOKEN
(``Authorization: Bearer`` or ``X-Api-Key``) its owner made on the «API» page
(services/api_tokens.py) — kept as a digest, named, expiring, and dead the
moment its owner loses the page.

Every figure is the platform's own: the cells of the day are `cell_lookup`'s,
a cell's SKUs are the «Zagruzka fayli» rows of its unit cut to the cell as a
leader's page cuts them (`wc_group.in_scope`), its minutes are
`zagruzka_source.cell_labor`. See docs/ext-api.md.
"""
from __future__ import annotations

import hmac
import logging
import re
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ApiToken, Attendance, Cell, Equipment, Manager
from app.routers import equipment as equipment_register
from app.routers.ovens import _ip, _refuse
from app.services import (api_tokens, cell_lookup, cell_status, equipment_cells, live_day, live_staff, ops_door,
                          pp_containers, verifix_live, wc_group, zagruzka_source)
from app.services.cell_lookup import norm_code

log = logging.getLogger(__name__)

# The first key, from before tokens existed (v4.460.0): digest → name. Honoured
# only while NOBODY has made a token — the first one made retires it.
KEYS = {
    "53eb2fe1fd283b8e1624ca4700e2bda5b25026cb16f53587f52baca34e4abbcb": "ext-1",
}


def _client(request: Request, db: Session = Depends(get_db)) -> str:
    """Who is calling, or 401 / 429: a personal token (services/api_tokens.py)
    in ``Authorization: Bearer`` or ``X-Api-Key``. Wrong ones share the report
    door's per-address throttle; a live token is never throttled."""
    ip = _ip(request)
    scheme, _, token = (request.headers.get("authorization") or "").partition(" ")
    v = token.strip() if scheme.lower() == "bearer" else ""
    v = v or (request.headers.get("x-api-key") or "").strip()
    endpoint = request.url.path.rstrip("/").rsplit("/", 1)[-1]
    if v:
        row = api_tokens.use(db, v)
        if row is not None:
            who = f"{row.owner_name or row.owner_tid} · {row.name}"
            # A token opens the endpoints chosen when it was made, while its
            # owner still has their tab (services/api_tokens.py).
            if not api_tokens.reaches(db, row, endpoint):
                log.info("[EXT] %s refused for %s (not this token's)", request.url.path, who)
                raise _refuse("no_endpoint", "This token does not open this endpoint.", 403)
            log.info("[EXT] %s by %s", request.url.path, who)
            return who
        if db.query(ApiToken.id).first() is None:
            for known, name in KEYS.items():
                if hmac.compare_digest(api_tokens.digest_of(v), known):
                    if endpoint not in api_tokens.LEGACY_ENDPOINTS:
                        raise _refuse("no_endpoint", "This token does not open this endpoint.", 403)
                    return name
    # The throttle meets wrong and missing tokens only. A live token (32 random
    # bytes) cannot be guessed, so it must not be refused for somebody else's
    # mistakes on its address: an address is typed (CF-Connecting-IP at the
    # origin) or shared (one NAT, one VPS), and one stale token would lock out
    # every system behind it.
    if ops_door.throttled(ip):
        raise _refuse("throttled", "Too many wrong tokens from this address — wait ten minutes.", 429)
    if v:
        ops_door.note_bad(ip)
    log.warning("[EXT] token refused from %s", ip)
    raise _refuse("bad_token", "Missing, wrong, expired or revoked token.", 401)


router = APIRouter(prefix="/api/ext/v1", tags=["ext"], dependencies=[Depends(_client)])


def _day(s: Optional[str]) -> date:
    """`date=YYYY-MM-DD`; blank = today on the Tashkent clock."""
    if not s:
        return verifix_live.now_local().date()
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        raise _refuse("bad_date", "date must be YYYY-MM-DD.", 400)


def _cells(db: Session, day: date, code: Optional[str]) -> list[tuple]:
    """[(cell, unit id, leader name)] — the cells standing on `day` that carry
    a SAP code, with the unit, leader and letter OF THAT DAY."""
    cells, units_on, leaders_on, leaders = cell_lookup._cells_on(db, True, None, day)
    out = []
    for c in cells:
        mid = units_on.get(c.id, c.manager_id)
        if mid is None or (code and c.verifix_code != code):
            continue
        out.append((c, int(mid), leaders.get(leaders_on.get(c.id, c.leader_id))))
    return out


def _r(v) -> Optional[float]:
    return None if v is None else round(float(v), 2)


def _containers(row: dict) -> dict:
    """{type: {capacity, count}} for each container the line states a capacity
    for (the «Pozitsiyalar» columns); `count` is what the day's plan needs —
    `pp_containers.count`, the figure the page and «Konteynerlar — jami» show."""
    return {key: {"capacity": float(row[col]),
                  "count": pp_containers.count(row.get("plan_qty"), row.get("uom"), row[col])}
            for col, key in zip(pp_containers.CONTAINERS, pp_containers.keys())
            if row.get(col) is not None}


@router.get("/cells")
def cells(date: Optional[str] = Query(None), db: Session = Depends(get_db)):  # noqa: A002
    day = _day(date)
    units = {m.id: m for m in db.query(Manager).all()}
    return {"date": day.isoformat(), "cells": [{
        "code": c.verifix_code, "sap_code": c.sap_code,
        "group": getattr(c, "wc_group", None) or None,
        "leader": leader,
        "brigadir": units[mid].name if mid in units else None,
        "shift": units[mid].shift if mid in units else None,
    } for c, mid, leader in _cells(db, day, None)]}


@router.get("/teams")
def teams(db: Session = Depends(get_db)):
    """Every team (a cell of the register, with or without a SAP code, the
    closed ones too): the name Verifix gives it, the name the IMS keeps, and
    whether it works TODAY — `cell_status`, the «Ishlayapti» of the /cells
    pages, so the door and the page never disagree. No `date`: a name and a
    status are only known as they stand now."""
    rows = db.query(Cell).order_by(Cell.verifix_code).all()
    units = {m.id: m for m in db.query(Manager).all()}
    today = cell_status.of_cells(db, rows)
    out = []
    for c in rows:
        unit = units.get(c.manager_id)
        tied = (c.vfx_meta or {}) if c.vfx_division_id else {}
        out.append({
            "code": c.verifix_code,
            "verifix_name": tied.get("name") or None,
            "ims_name": (c.name_workshop_ru or c.name_workshop_uz or c.name_workshop_uz_cyrl
                         or c.name_workshop_en or None),
            "brigadir": unit.name if unit else None,
            "shift": unit.shift if unit else None,
            "working": bool((today.get(c.id) or {}).get("working")),
            "closed": c.archived_at is not None,
        })
    return {"date": cell_status.today().isoformat(), "teams": out}


@router.get("/production")
def production(date: Optional[str] = Query(None), cell: Optional[str] = Query(None),  # noqa: A002
               db: Session = Depends(get_db)):
    """Per cell: its plan/fact minutes and the SKUs with a plan or a fact that
    day. A line no letter claims belongs to every cell of its work centre and
    is listed under each with its WHOLE quantity (`shared: true`); the cell's
    minutes carry an even share of it, so they are not the sum of its SKUs."""
    from app.routers.production import _build_dashboard
    day = _day(date)
    # `cell_labor` splits a work centre between ALL its cells — never hand it
    # the picked one alone. One read of the day's cells serves both.
    every = _cells(db, day, None)
    picked = [x for x in every if not cell or x[0].verifix_code == cell]
    mids = sorted({mid for _c, mid, _l in picked})
    labor = zagruzka_source.cell_labor(
        [c for c, mid, _l in every if mid in mids],
        zagruzka_source.wc_group_labor(db, mids, day, day)) if mids else {}
    # rows_only: the page's dressing (day lock, staffing, clocks …) is ~60% of a build
    rows_of = {mid: _build_dashboard(db, mid, day, rows_only=True).get("rows") or [] for mid in mids}
    # A cell standing ALONE at its work centre shares it with nobody
    # (`wc_group.is_lone`): the page reads every line there as that cell's own,
    # so none of its SKUs is `shared`, whatever letter the cell still carries.
    alone = wc_group.lone_codes([c for c, _m, _l in every],
                                units={c.id: mid for c, mid, _l in every})
    iso = day.isoformat()
    out = []
    for c, mid, _leader in picked:
        code = norm_code(c.sap_code)
        grp = getattr(c, "wc_group", None) or None
        shares = bool(grp) and (mid, code) not in alone
        pa = labor.get((c.id, iso))
        out.append({
            "code": c.verifix_code, "sap_code": c.sap_code, "group": grp,
            "plan_minutes": _r(pa[0]) if pa else None,
            "fact_minutes": _r(pa[1]) if pa else None,
            "skus": [{
                "sap_code": r.get("sap_code"), "name": r.get("name"), "unit": r.get("uom"),
                "plan": _r(r.get("plan_qty")), "fact": _r(r.get("actual_qty")),
                "plan_minutes": _r(r.get("total_labor")),
                "shared": shares and not r.get("wc_group"),
                "containers": _containers(r),
            } for r in rows_of[mid]
                if norm_code(r.get("work_center")) == code
                and wc_group.in_scope({(code, grp)}, code, r.get("wc_group"))
                and (r.get("plan_qty") or r.get("actual_qty"))],
        })
    return {"date": iso, "cells": out}


_CLOCK = re.compile(r"^\s*(\d{1,2}):(\d{2})(?:\s*-\s*(\d{1,2}):(\d{2}))?")


def _ts(dt: Optional[datetime]) -> Optional[str]:
    """Tashkent wall clock with its offset (the platform's clocks are naive)."""
    return dt.replace(tzinfo=None).isoformat(timespec="minutes") + "+05:00" if dt else None


def _stored_clock(day: date, text: Optional[str]) -> tuple:
    """A closed day's «07:59 - 16:59 (8.47)» → (in, out); «X» / blank → (None,
    None). An out at or before the in is the next morning's (a night shift)."""
    m = _CLOCK.match(text or "")
    if not m:
        return None, None
    t_in = datetime(day.year, day.month, day.day, int(m[1]) % 24, int(m[2]))
    if m[3] is None:
        return t_in, None
    t_out = datetime(day.year, day.month, day.day, int(m[3]) % 24, int(m[4]))
    return t_in, t_out + timedelta(days=1) if t_out <= t_in else t_out


@router.get("/attendance")
def attendance(date: Optional[str] = Query(None), cell: Optional[str] = Query(None),  # noqa: A002
               db: Session = Depends(get_db)):
    """Per cell: its workers and their clock-in/out. A unit whose day is closed
    answers from the closed copy (`attendance`, exchanges applied, no employee
    id); a unit still open answers from the live Verifix read, everybody under
    their HOME cell. `clock_in: null` = did not come (yet)."""
    day = _day(date)
    by_cell: dict = defaultdict(list)
    closed = set()
    for r in (db.query(Attendance).filter(Attendance.date == day,
                                          Attendance.verifix_code.isnot(None)).all()):
        closed.add(r.manager_id)
        if not r.worker_name:
            continue                    # an exchange's nameless additional hours
        t_in, t_out = _stored_clock(day, r.clock_in_out)
        by_cell[r.verifix_code].append({
            "employee_id": None, "name": r.worker_name, "job": r.job_title,
            "clock_in": _ts(t_in), "clock_out": _ts(t_out)})
    live_at = None
    if live_day.is_live(day):
        drow = verifix_live._row(db, "dir")
        directory = (drow.data or None) if drow else None
        row = verifix_live._row(db, verifix_live._day_key(day)) if directory else None
        store = ((row.data or {}).get("emps") or {}) if row else {}
        if store:
            ctx = live_staff.load(db, day, directory, store)
            for eid, (mid, key) in ctx.homes.items():
                if mid in closed or (mid, eid) in ctx.deleted or eid not in ctx.store or not key:
                    continue            # (no key: on the unit's own division, in no cell)
                w = live_staff.person(ctx, eid)
                by_cell[live_staff._cell_of(ctx, key)].append({
                    "employee_id": eid, "name": w.name, "job": w.role,
                    "clock_in": _ts(w.p.get("in")), "clock_out": _ts(w.p.get("out"))})
                at = ctx.store[eid].get("at")
                if at and (live_at is None or at < live_at):
                    live_at = at
    return {
        "date": day.isoformat(),
        # the oldest live read among the people answered live; null = every
        # unit answered from its closed day (or nothing is read yet)
        "live_read_at": live_at,
        "cells": [{"code": code, "workers": sorted(ws, key=lambda w: w["name"] or "")}
                  for code, ws in sorted(by_cell.items(), key=lambda kv: str(kv[0]))
                  if not cell or code == cell],
    }


# The register's OWN columns — the page's form (`routers/equipment.FIELDS`), so a
# column added, renamed or removed there is this door's at once (the operator,
# 2026-11-30: «every API endpoint should be in sync with the structure itself»).
# The manual reads this same tuple (`ext_api_manual._rows`). The linked cell's
# brigadir and leader today (`equipment.DERIVED`) follow the stored columns, as
# the page prints them.
EQUIPMENT_FIELDS = ("id", *equipment_register.FIELDS, *equipment_register.DERIVED)


def _equipment(e, by_code: dict) -> dict:
    """One register row; a blank column is null, as everywhere on this API."""
    row = {k: getattr(e, k) for k in EQUIPMENT_FIELDS if k not in equipment_register.DERIVED}
    link = equipment_cells.live(e.cell_code, by_code)
    row.update({k: link[k] for k in equipment_register.DERIVED})
    return {k: None if v == "" else v for k, v in row.items()}


@router.get("/equipment")
def equipment(db: Session = Depends(get_db)):
    """The «Uskunalar» register, every row (docs/equipment.md). Only a token
    made for this endpoint by a profile with the «Uskunalar» tab reaches it
    (`_client`)."""
    by_code = equipment_cells.cells(db)
    return {"equipment": [_equipment(e, by_code) for e in db.query(Equipment).order_by(Equipment.id).all()]}
