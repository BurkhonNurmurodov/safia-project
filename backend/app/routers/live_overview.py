"""
`GET /api/live-overview` — the one door behind the `/live` wall screen.

This module FETCHES; `services/live_overview.py` computes. The split is the
same one `ojidaniya_deck` and `ojidaniya_matrix` keep: the router gathers what
the page's own readers already store and hands plain structures to a pure
`build()`, so nothing in `services/` imports a router and every figure can be
traced to the table it came from.

Scope, in this order:

  * a supervisor or a leader is locked to their own unit — whatever `?shift=`
    says;
  * everyone else (admin, top-manager, shift-manager) picks a shift, defaulting to the one
    running now, and the plant follows the global switcher through
    `factory_scope.scoped_manager_ids`, which also applies the viewer lock;
  * `?date=` replays a finished day — admins and top-managers only — for
    looking at the screen when no shift is running. It is never live.

Page key ``live``: admin-only by default (`permissions.DEFAULT_PAGE_ACCESS`),
opened from the Access tab when the operator decides. Read-only, no action-log
route: it writes nothing.
"""
from collections import defaultdict
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import get_db
from app.models import (
    Attendance, Cell, CellOjidaniyaInterval, DayApproval, Manager, PPDaily, PPLineDaily,
    RoleProfile,
)
from app.permissions import require_page
from app.services import (cell_archive, cell_hours, idle_source, live_overview, pp_catalog,
                          sap_qty,
                          wc_group, zagruzka_source)
from app.services.factory_scope import (
    empty_scope, resolve_factory, scoped_manager_ids, viewer_factory_id,
)
# The one headcount predicate the загрузка weighs cells by. Imported rather than
# re-spelled: a second reading of "who counts as a person in this cell" is how
# this screen and /downtime would start disagreeing about the same morning.
from app.services.idle_source import _counted_hc
from app.services.pp_calc import (daily_key, line_keys, line_minutes,
                                  line_minutes_by_group, takes_sap)
from app.services.factory_scope import plants_query

router = APIRouter(prefix="/api/live-overview", tags=["live-overview"])

PAGE = "live"
_SEC_PER_MIN = 60.0


def _own_scope(db: Session, payload: dict):
    """(unit ids the caller is locked to or None, the shift that lock implies or None)."""
    role = payload.get("role")
    rid = payload.get("role_id")
    if role in ("supervisor", "leader") and not page_admin(db, payload, "live"):
        # A supervisor's role_id IS the unit; a leader's role_id is their UNIT too
        # (identity.py) — both read their own brigadir's board and nothing else.
        try:
            mid = int(rid) if rid is not None else None
        except (TypeError, ValueError):
            mid = None
        if not mid:
            return [], None
        m = db.query(Manager.shift).filter(Manager.id == mid).first()
        return [mid], (m.shift if m else None)
    return None, None


def _plan_inputs(db: Session, unit_ids: list, day: date, cells_rows: list):
    """ПЛАН / ФАКТ minutes per unit and per CELL, read exactly as the Positions
    table and /zagruzka-cell read them.

    The unit figure is `pp_calc.line_minutes`, unchanged. A cell's figure is its
    work centre's minutes split by GROUP (2026-09-14, services/wc_group.py):
    `line_minutes_by_group` keys each catalog line under the letter it names,
    and `zagruzka_source.cell_labor` hands each cell its own group's minutes
    plus an even share of whatever no cell's letter claims — the one split rule,
    so this screen and /zagruzka-cell cannot give one cell two plans. It
    replaces a first-cell-wins lookup that put a shared work centre's WHOLE plan
    on whichever of its cells sorted first by verifix code and left the others
    with none."""
    plan_by_unit: dict = {}
    cell_plan: dict = {}
    if not unit_ids:
        return plan_by_unit, cell_plan
    group_labor: dict = {}
    # The catalog each unit had ON THIS DAY (services/pp_catalog.py) — an edit
    # counts from the shift it is made in, so a finished shift keeps its own.
    cats = pp_catalog.at_many(db, unit_ids, day)
    dailies = db.query(PPDaily).filter(
        PPDaily.manager_id.in_(unit_ids), PPDaily.date == day).all()
    lines = db.query(PPLineDaily).filter(
        PPLineDaily.manager_id.in_(unit_ids), PPLineDaily.date == day).all()
    by_prod: dict = {uid: cats[uid].lines for uid in cats}
    by_daily: dict = defaultdict(list)
    for d in dailies:
        by_daily[int(d.manager_id)].append(d)
    by_line: dict = defaultdict(list)
    for lo in lines:
        by_line[int(lo.manager_id)].append(lo)

    sq = sap_qty.eras(db)
    for uid in unit_ids:
        ups = by_prod.get(uid, [])
        # The line identity is read off EVERY line of the unit, active or not —
        # pp_calc.line_keys' own rule, or a stored per-line value re-points the
        # moment a line above it is unticked.
        keys = line_keys(ups)
        lines_by_key: dict = defaultdict(list)
        # The lines the SAP upload does not answer for — `pp_calc.takes_sap`,
        # the same gate the Positions table applies, so the monitor and the page
        # a brigadir opens next cannot state two plans for one shift.
        sap_off: set = set()
        for p in ups:
            if not p.active or p.labor_time is None:
                continue
            qkey = daily_key(p.sap_code, p.name)
            lines_by_key[(p.work_center, qkey)].append(
                (keys.get(p.id, ""), float(p.labor_time)))
            if not takes_sap(p.sap_code, p.auto_fill):
                sap_off.add((p.work_center, qkey, keys.get(p.id, "")))
        shared: dict = {}
        updated = None
        for d in by_daily.get(uid, []):
            # …and whether it was TYPED — see line_minutes' `sap_off`; a unit
            # under «ПЛАН/ФАКТ из SAP» reads the snapshot (`sap_qty`).
            shared[(d.work_center, d.sap_code, d.date)] = sap_qty.shared_row(
                d, sap_qty.on_day(sq, uid, d.date))
            if d.updated_at is not None and (updated is None or d.updated_at > updated):
                updated = d.updated_at
        per_line: dict = {}
        for lo in by_line.get(uid, []):
            per_line[(lo.work_center, lo.qty_key, lo.date, lo.line_key)] = sap_qty.line_row(
                sap_qty.on_day(sq, uid, lo.date), lo.qty_key,
                lo.plan_override, lo.actual_override, lo.plan_approved)
            if lo.updated_at is not None and (updated is None or lo.updated_at > updated):
                updated = lo.updated_at
        # a line whose «SAP» mark locks reads its own SAP ПЛАН (`sap_qty`)
        per_line = sap_qty.apply_lines(
            sap_qty.lock_eras(db).get(uid, {}), ups, per_line,
            {(d.work_center, d.sap_code, d.date): (d.plan_qty, d.sap_by_op)
             for d in by_daily.get(uid, [])},
            approved={(lo.work_center, lo.qty_key, lo.date, lo.line_key): lo.plan_approved
                      for lo in by_line.get(uid, []) if lo.plan_approved is not None})
        pm, am = line_minutes(lines_by_key, shared, per_line, _SEC_PER_MIN, sap_off)
        pg, ag = line_minutes_by_group(lines_by_key, shared, per_line, _SEC_PER_MIN,
                                       sap_off, wc_group.line_groups(ups))
        for (wc, g, d), v in pg.items():
            group_labor[(uid, d.isoformat(), wc, g)] = (
                float(v), float(ag.get((wc, g, d), 0.0)))
        plan_by_unit[uid] = {
            "plan_min": float(sum(pm.values())),
            "actual_min": float(sum(am.values())),
            "updated_at": updated,
            "configured": bool(ups) or bool(by_daily.get(uid)),
        }
    iso = day.isoformat()
    for (cid, d), pa in zagruzka_source.cell_labor(cells_rows, group_labor).items():
        if d == iso:
            cell_plan[cid] = pa
    return plan_by_unit, cell_plan


@router.get("")
def get_live_overview(
    shift: Optional[int] = Query(None),
    factory=Depends(plants_query),
    date_str: Optional[str] = Query(None, alias="date"),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    now = live_overview.now_local()
    defs = cell_hours.defaults(db)
    frames = {s: live_overview.shift_frame(now, s, defs[s]) for s in (1, 2)}

    own, locked_shift = _own_scope(db, payload)
    if locked_shift in (1, 2):
        shift_n = locked_shift
    elif shift in (1, 2):
        shift_n = shift
    else:
        shift_n = live_overview.pick_shift(frames)
    frame = frames[shift_n]

    replay = None
    can_replay = payload.get("role") == "top-manager" or page_admin(db, payload, "live")
    if date_str and can_replay:
        try:
            d = date.fromisoformat(date_str)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date")
        if d.isoformat() != frame["day"]:
            if d > date.fromisoformat(frame["day"]):
                raise HTTPException(status_code=400, detail="That day has not started yet")
            frame = live_overview.replay_frame(d, shift_n, defs[shift_n])
            replay = d.isoformat()
    day = date.fromisoformat(frame["day"])

    ids = scoped_manager_ids(db, payload, factory, own)
    q = db.query(Manager).filter(Manager.archived.is_(False), Manager.shift == shift_n)
    if own is not None and not own:
        managers = []
    elif empty_scope(ids):
        managers = []
    elif ids is not None:
        managers = q.filter(Manager.id.in_(ids)).all()
    else:
        managers = q.all()
    managers.sort(key=lambda m: (m.name or "").lower())
    unit_ids = [int(m.id) for m in managers]
    unit_set = set(unit_ids)

    # ── Cells + leaders ──────────────────────────────────────────────────
    # A cell archived before the day on screen is gone from it (`cell_archive`).
    cells_rows = ([c for c in db.query(Cell).filter(Cell.manager_id.in_(unit_ids)).all()
                   if cell_archive.alive(c, frame["day"])] if unit_ids else [])
    lids = {c.leader_id for c in cells_rows if c.leader_id}
    leaders = {}
    if lids:
        leaders = {p.id: p.name for p in db.query(RoleProfile.id, RoleProfile.name)
                   .filter(RoleProfile.id.in_(list(lids))).all()}
    cells = [{"id": c.id, "code": c.verifix_code, "unit_id": int(c.manager_id),
              "leader": leaders.get(c.leader_id)} for c in cells_rows]
    cell_ids = [c.id for c in cells_rows]
    codes = [c.verifix_code for c in cells_rows if c.verifix_code]
    code_to_cell = {c.verifix_code: c.id for c in cells_rows if c.verifix_code}
    iso = frame["day"]

    # ── Filed waiting: the same rows /idle-cell writes and idle_source reads ─
    intervals_by_cell: dict = defaultdict(list)
    if cell_ids:
        for iv in db.query(CellOjidaniyaInterval).filter(
            CellOjidaniyaInterval.cell_id.in_(cell_ids),
            CellOjidaniyaInterval.date == iso,
            CellOjidaniyaInterval.status == "approved",
        ).all():
            intervals_by_cell[iv.cell_id].append({
                "category": iv.category, "start": iv.start, "end": iv.end,
                "stopped": bool(iv.stopped), "note": iv.note,
                "cleaners": iv.cleaners,
            })

    # ── Who is standing where today ──────────────────────────────────────
    unit_people: dict = defaultdict(float)
    cell_people: dict = defaultdict(float)
    att_uploaded: dict = {}
    if unit_ids:
        conds = [Attendance.manager_id.in_(unit_ids)]
        if codes:
            conds.append(Attendance.verifix_code.in_(codes))
        rows = db.query(
            Attendance.manager_id, Attendance.verifix_code, Attendance.job_title,
            Attendance.hours_worked, Attendance.is_supervisor,
            Attendance.worker_name, Attendance.hc_weight,
        ).filter(Attendance.date == day, or_(*conds)).all()
        for r in rows:
            mid = int(r.manager_id) if r.manager_id is not None else None
            if mid in unit_set:
                att_uploaded[mid] = True
            if r.is_supervisor or not _counted_hc(r):
                continue
            w = 1.0 if r.hc_weight is None else float(r.hc_weight)
            if mid in unit_set:
                unit_people[mid] += w
            cid = code_to_cell.get(r.verifix_code)
            if cid is not None:
                cell_people[cid] += w

    # The platform's own unit figure (headcount-weighted mean of its cells).
    idle_unit = idle_source.unit_downtime(db, unit_ids, day, day) if unit_ids else {}

    # ── ПЛАН / ФАКТ ──────────────────────────────────────────────────────
    # Per CELL, handed out inside each unit (cells matched by unit + SAP code):
    # a work centre is not unique across units — two shifts stand at one — nor
    # inside one, where several cells may name it and each reads its own group.
    plan_by_unit, cell_plan = _plan_inputs(db, unit_ids, day, cells_rows)

    # `day_state(...)[0] != "open"` is exactly «a DayApproval row exists» — read
    # for every unit at once: per unit it was 5 queries × ~29 units on every
    # 30-second poll of a wallboard that never stops polling (2026-11-14).
    closed_ids = {m for (m,) in db.query(DayApproval.manager_id).filter(
        DayApproval.manager_id.in_(list(unit_ids)), DayApproval.date == day)} if unit_ids else set()
    day_closed = {uid: uid in closed_ids for uid in unit_ids}

    data = live_overview.build(
        frame=frame, now=now,
        units=[{"id": int(m.id), "name": m.name, "shift": m.shift,
                "factory_id": m.factory_id} for m in managers],
        cells=cells,
        intervals_by_cell=intervals_by_cell,
        unit_people=unit_people, cell_people=cell_people,
        idle_unit=idle_unit,
        plan_by_unit=plan_by_unit, cell_plan=cell_plan,
        day_closed=day_closed, att_uploaded=att_uploaded,
    )
    data["shifts"] = {
        s: {k: f[k] for k in ("start", "end", "state", "day", "progress")}
        for s, f in frames.items()
    }
    data["scope"] = {
        "shift": shift_n,
        "shift_locked": locked_shift in (1, 2),
        "factory": resolve_factory(db, payload, factory),
        "factory_locked": viewer_factory_id(db, payload) is not None,
        "units": len(unit_ids),
        "replay": replay,
        "can_replay": can_replay,
    }
    return data
