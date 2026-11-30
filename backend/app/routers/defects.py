"""
`/api/defects` — «Nuqsonlar» (`/defects`, 2026-11-30): a cell's brak per SKU
per day, the operator's paper «Контрольный лист» on the platform.
`services/defects.py` computes; this module decides who may see and change what.

Page key ``defects`` — open from day one to leader, supervisor, shift-manager
and top-manager (`permissions.DEFAULT_PAGE_ACCESS`). The reach (the operator's
rulings, 2026-11-30 — docs/defects.md):

  * a LEADER reads and fills the cells they own (`cells.leader_id`);
  * a SUPERVISOR reads and fills every cell of their own unit;
  * an ADMIN (`page.admin.defects`) reads and fills everything, and is the one
    who corrects a defect's NAME in the shared list;
  * a SHIFT-MANAGER reads their units, a TOP-MANAGER everything (their plant
    when they are pinned to one) — neither fills.

Filling = typing a count AND adding, removing and ordering a cell's defects.
A count may be typed on a day that is not in the future, that the unit has not
closed (`idle_lock` — the close that shuts «Zagruzka fayli»), on which the line
had a ПЛАН or a ФАКТ, and on which the defect stood.
"""
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app import identity
from app.capabilities import page_admin, page_scope_is_all, profile_unit_ids
from app.database import get_db
from app.models import Cell, DefectCount, DefectName, DefectRow, Manager, RoleProfile
from app.permissions import require_page
from app.services import action_log, cell_archive, cell_hours, cell_links, defects, kelish, live_overview
from app.services import factory_scope, idle_lock
from app.services.factory_scope import empty_scope, resolve_factory, scoped_manager_ids

router = APIRouter(prefix="/api/defects", tags=["defects"])

PAGE = "defects"


# ── who may do what (the «Kelish» page's reach, routers/kelish.py) ──────────

def _viewer(db: Session, payload: dict) -> dict:
    role = payload.get("role")
    ctx = {"role": role, "read_all": False, "edit_all": False, "admin": False,
           "units": set(), "edit_units": set(), "leaders": set(), "plant": None}
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:
        ctx["plant"] = set(plant)
    if page_admin(db, payload, PAGE):
        ctx["read_all"] = ctx["edit_all"] = ctx["admin"] = True
        return ctx
    if role == "top-manager" or page_scope_is_all(db, payload, PAGE):
        ctx["read_all"] = True
    if role == "leader":
        ctx["leaders"] = set(identity.viewer_leader_profile_ids(db, payload))
    elif role in ("supervisor", "shift-manager"):
        units = profile_unit_ids(db, identity.viewer_profile_key(db, payload)) or []
        ctx["units"] = set(units)
        if role == "supervisor":
            ctx["edit_units"] = set(units)
    return ctx


def _can_read(ctx: dict, mid: Optional[int], lid: Optional[int]) -> bool:
    if ctx.get("plant") is not None and mid not in ctx["plant"]:
        return False
    return (ctx["read_all"] or ctx["edit_all"]
            or (lid is not None and lid in ctx["leaders"])
            or (mid is not None and mid in ctx["units"]))


def _can_edit(ctx: dict, mid: Optional[int], lid: Optional[int]) -> bool:
    if ctx.get("plant") is not None and mid not in ctx["plant"]:
        return False
    return (ctx["edit_all"]
            or (lid is not None and lid in ctx["leaders"])
            or (mid is not None and mid in ctx["edit_units"]))


def _refuse(status: int, code: str, **extra):
    raise HTTPException(status_code=status, detail={"code": code, **extra})


def _day(value: Optional[str], default: date) -> date:
    if not value:
        return default
    try:
        return date.fromisoformat(value)
    except ValueError:
        _refuse(400, "bad_date")


def _actor(db: Session, payload: dict):
    return identity.viewer_profile_key(db, payload), payload.get("full_name")


def _today(db: Session, shift: Optional[int]) -> date:
    """The unit's shift-day (a night unit at 02:00 is still on yesterday's)."""
    return kelish.shift_days(cell_hours.defaults(db), shift, live_overview.now_local())[0]


def _cell(db: Session, payload: dict, cell_id: int, edit: bool = False) -> dict:
    ctx = _viewer(db, payload)
    c = db.query(Cell).filter(Cell.id == cell_id).first()
    if c is None or not _can_read(ctx, c.manager_id, c.leader_id):
        _refuse(404, "no_cell")
    can_edit = _can_edit(ctx, c.manager_id, c.leader_id)
    if edit and not can_edit:
        _refuse(403, "read_only")
    mgr = (db.query(Manager.id, Manager.name, Manager.shift)
           .filter(Manager.id == c.manager_id).first()) if c.manager_id else None
    return {"ctx": ctx, "c": c, "mgr": mgr, "can_edit": can_edit,
            "today": _today(db, mgr.shift if mgr else None)}


def _sku(value) -> tuple:
    ident = defects.parse_sku(value)
    if ident is None:
        _refuse(400, "bad_sku")
    return ident


def _open_days(db: Session, c, days) -> dict:
    """{day: the unit has not closed it} — the close on /staff, as «Zagruzka
    fayli» reads it (`idle_lock`)."""
    return {d: idle_lock.day_info(db, cell_links.value_on(c, "manager_id", d), d)["can_write"]
            for d in days}


# ── reading ──────────────────────────────────────────────────────────────────

@router.get("/cells")
def list_cells(factory: Optional[int] = None, db: Session = Depends(get_db),
               payload: dict = Depends(require_page(PAGE))):
    """Every cell the caller may open — the page's cell filter."""
    ctx = _viewer(db, payload)
    now = live_overview.now_local()
    q = (db.query(Cell.id, Cell.verifix_code, Cell.manager_id, Cell.leader_id)
         .filter(cell_archive.alive_clause(now.date()), Cell.sap_code.isnot(None), Cell.sap_code != ""))
    fac = None
    if ctx["read_all"] or ctx["edit_all"]:
        fac = resolve_factory(db, payload, factory)
        mids = scoped_manager_ids(db, payload, factory, None)
        if empty_scope(mids):
            return {"scope": {"kind": "all", "factory": fac}, "cells": []}
        if mids is not None:
            q = q.filter(Cell.manager_id.in_(mids))
        kind = "all"
    else:
        conds = []
        if ctx["leaders"]:
            conds.append(Cell.leader_id.in_(ctx["leaders"]))
        if ctx["units"]:
            conds.append(Cell.manager_id.in_(ctx["units"]))
        if not conds:
            return {"scope": {"kind": ctx["role"]}, "cells": []}
        q = q.filter(or_(*conds))
        kind = "leader" if ctx["role"] == "leader" else "unit"
    cells = [c for c in q.all() if _can_read(ctx, c.manager_id, c.leader_id)]
    mids = {c.manager_id for c in cells if c.manager_id}
    mgrs = {m.id: m for m in db.query(Manager.id, Manager.name, Manager.shift)
            .filter(Manager.id.in_(mids)).all()} if mids else {}
    lids = {c.leader_id for c in cells if c.leader_id}
    leaders = dict(db.query(RoleProfile.id, RoleProfile.name)
                   .filter(RoleProfile.id.in_(lids)).all()) if lids else {}
    rows = []
    for c in cells:
        m = mgrs.get(c.manager_id)
        rows.append({"id": c.id, "code": c.verifix_code, "unit_id": c.manager_id,
                     "unit": m.name if m else None, "shift": m.shift if m else None,
                     "leader": leaders.get(c.leader_id),
                     "can_edit": _can_edit(ctx, c.manager_id, c.leader_id)})
    return {"scope": {"kind": kind, "factory": fac},
            "cells": sorted(rows, key=lambda r: r["code"] or "")}


@router.get("/skus")
def list_skus(cell: int, day: Optional[str] = Query(None, alias="date"),
              db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The cell's SKUs for the week holding `date` (the cell's today when none):
    the lines with a ПЛАН or a ФАКТ on any of its days."""
    x = _cell(db, payload, cell)
    days = defects.week_of(_day(day, x["today"]))
    return {"week": [d.isoformat() for d in days], "today": x["today"].isoformat(),
            "skus": defects.listed(defects.cell_lines(db, x["c"], days), days)}


def _row_out(names: dict, defect_id: int, rows, cnt: dict, days, today) -> dict:
    n = names.get(defect_id)
    own = [r for r in rows if r.defect_id == defect_id]
    values, live = {}, []
    for d in days:
        if any(defects.stands(r, d) for r in own):
            live.append(d.isoformat())
            v = cnt.get((defect_id, d))
            if v is not None:
                values[d.isoformat()] = v
    standing = any(defects.stands(r, today) or r.from_date > today for r in own)
    return {"defect_id": defect_id, "code": n.code if n else "", "name": n.name if n else "",
            "values": values, "live": live,
            "total": round(sum(values.values()), 1) if live else None,
            "standing": standing, "has_today": (defect_id, today) in cnt}


@router.get("/week")
def get_week(cell: int, sku: str, day: Optional[str] = Query(None, alias="date"),
             db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """One SKU of one cell over the week holding `date`: its defects day by
    day, the brak, the ФАКТ and brak % under them, and what may be typed."""
    x = _cell(db, payload, cell)
    ident, c, today = _sku(sku), x["c"], x["today"]
    days = defects.week_of(_day(day, today))
    lines = defects.cell_lines(db, c, days)
    rec = lines.get(ident)
    rows = defects.spans(db, c.id, ident)
    lo, hi = days[0], max(days[-1], today)
    cnt = defects.counts(db, c.id, ident, lo, hi)
    open_ = _open_days(db, c, [d for d in days if d <= today])
    ids = [i for i in defects.order(rows)
           if any(defects.stands(r, d) for r in rows if r.defect_id == i for d in days)
           or (days[0] <= today <= days[-1]
               and any(defects.stands(r, today) for r in rows if r.defect_id == i))]
    names = {n.id: n for n in db.query(DefectName).filter(DefectName.id.in_(ids)).all()} if ids else {}
    shown = [d for d in days if d <= today]
    fig = defects.figures(rows, cnt, rec, shown)
    out_days = []
    for d in days:
        worked = bool(rec) and defects.worked(rec, d)
        out_days.append({
            "date": d.isoformat(), "today": d == today, "future": d > today,
            "worked": worked, "closed": d <= today and not open_.get(d, True),
            "editable": x["can_edit"] and d <= today and open_.get(d, False) and worked,
            "plan": (rec["days"].get(d, (0.0, 0.0))[0] or None) if rec else None,
        })
    uom = rec["uom"] if rec else None
    return {
        "cell": {"id": c.id, "code": c.verifix_code, "unit": x["mgr"].name if x["mgr"] else None},
        "sku": {"id": defects.sku_id(ident), "name": rec["name"] if rec else None,
                "op": rec["op"] if rec else None, "sap_code": rec["sap_code"] if rec else None,
                "uom": uom, "decimals": defects.decimals(uom)} if rec else None,
        "today": today.isoformat(), "days": out_days,
        "rows": [_row_out(names, i, rows, cnt, days, today) for i in ids],
        "figures": fig,
        "can_edit": x["can_edit"], "can_rename": x["ctx"]["admin"],
    }


@router.get("/month")
def get_month(cell: int, sku: str, month: Optional[str] = None,
              db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The month holding `month` (the cell's today when none), day by day:
    brak, ФАКТ and brak %, with the month's own figure."""
    x = _cell(db, payload, cell)
    ident, c, today = _sku(sku), x["c"], x["today"]
    days = defects.month_of(_day(month, today))
    rec = defects.cell_lines(db, c, days).get(ident)
    rows = defects.spans(db, c.id, ident)
    cnt = defects.counts(db, c.id, ident, days[0], days[-1])
    fig = defects.figures(rows, cnt, rec, [d for d in days if d <= today])
    return {"days": [d.isoformat() for d in days], "today": today.isoformat(),
            "figures": fig, "uom": rec["uom"] if rec else None,
            "decimals": defects.decimals(rec["uom"] if rec else None)}


@router.get("/names")
def list_names(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The shared list every cell picks its defects from."""
    return [{"id": n.id, "code": n.code, "name": n.name}
            for n in db.query(DefectName).order_by(DefectName.code).all()]


# ── writing ──────────────────────────────────────────────────────────────────

class CountIn(BaseModel):
    cell_id: int
    sku: str
    defect_id: int
    date: str
    value: Optional[float] = None


@router.put("/count")
def put_count(body: CountIn, db: Session = Depends(get_db),
              payload: dict = Depends(require_page(PAGE))):
    """Type one defect's count on one day; a blank or 0 clears it."""
    x = _cell(db, payload, body.cell_id, edit=True)
    ident, c, today = _sku(body.sku), x["c"], x["today"]
    d = _day(body.date, today)
    if d > today:
        _refuse(409, "future")
    idle_lock.require_open(db, cell_links.value_on(c, "manager_id", d), d)
    rec = defects.cell_lines(db, c, [d]).get(ident)
    if not rec or not defects.worked(rec, d):
        _refuse(409, "no_plan")
    if not any(defects.stands(r, d) for r in defects.spans(db, c.id, ident)
               if r.defect_id == body.defect_id):
        _refuse(409, "not_standing")
    v = body.value
    if v is not None:
        if v < 0 or v > 1_000_000:
            _refuse(400, "bad_value")
        places = defects.decimals(rec["uom"])
        if round(v, places) != v:
            _refuse(400, "bad_value", decimals=places)
    row = (db.query(DefectCount)
           .filter(DefectCount.cell_id == c.id, DefectCount.qty_key == ident[0],
                   DefectCount.work_center == ident[1], DefectCount.line_key == ident[2],
                   DefectCount.defect_id == body.defect_id, DefectCount.date == d).first())
    before = float(row.value) if row else None
    if not v:
        if row:
            db.delete(row)
    else:
        by_key, by_name = _actor(db, payload)
        if row is None:
            row = DefectCount(cell_id=c.id, qty_key=ident[0], work_center=ident[1],
                              line_key=ident[2], defect_id=body.defect_id, date=d)
            db.add(row)
        row.value, row.by_key, row.by_name = v, by_key, by_name
    db.commit()
    name = db.query(DefectName.name).filter(DefectName.id == body.defect_id).scalar()
    action_log.enrich(target_kind="cell", target_id=c.id, target_name=c.verifix_code,
                      unit_id=c.manager_id, day=d,
                      details=[("cell", c.verifix_code), ("sku", rec["name"]), ("defect", name)],
                      changes=[("value", "—" if before is None else before, "—" if not v else v)])
    return {"ok": True, "value": v or None}


class RowIn(BaseModel):
    cell_id: int
    sku: str
    defect_id: Optional[int] = None
    name: Optional[str] = None


@router.post("/rows")
def add_row(body: RowIn, db: Session = Depends(get_db),
            payload: dict = Depends(require_page(PAGE))):
    """Add a defect to the cell's SKU from the cell's today on — an existing
    one from the shared list (`defect_id`) or a new name, which joins the list
    with the next code."""
    x = _cell(db, payload, body.cell_id, edit=True)
    ident, c, today = _sku(body.sku), x["c"], x["today"]
    by_key, by_name = _actor(db, payload)
    if body.defect_id:
        n = db.query(DefectName).filter(DefectName.id == body.defect_id).first()
        if n is None:
            _refuse(404, "no_defect")
    else:
        text = " ".join(str(body.name or "").split())
        if not text or len(text) > 120:
            _refuse(400, "bad_name")
        n = defects.find_or_create_name(db, text, by_key, by_name)
    rows = defects.spans(db, c.id, ident)
    if any(r.defect_id == n.id and (defects.stands(r, today) or r.from_date > today) for r in rows):
        _refuse(409, "already", defect_code=n.code, name=n.name)
    keep = [r.pos for r in rows if r.defect_id == n.id]
    pos = max(keep) if keep else max([r.pos or 0 for r in rows], default=-1) + 1
    db.add(DefectRow(cell_id=c.id, qty_key=ident[0], work_center=ident[1], line_key=ident[2],
                     defect_id=n.id, from_date=today, pos=pos, created_by_key=by_key))
    db.commit()
    action_log.enrich(target_kind="cell", target_id=c.id, target_name=c.verifix_code,
                      unit_id=c.manager_id, day=today,
                      details=[("cell", c.verifix_code), ("defect", f"{n.code} {n.name}")])
    return {"ok": True, "defect": {"id": n.id, "code": n.code, "name": n.name}}


class RemoveIn(BaseModel):
    cell_id: int
    sku: str
    defect_id: int


@router.post("/rows/remove")
def remove_row(body: RemoveIn, db: Session = Depends(get_db),
               payload: dict = Depends(require_page(PAGE))):
    """Take a defect off the cell's SKU from today on — refused while today
    still holds a number for it (the operator: clear it first)."""
    x = _cell(db, payload, body.cell_id, edit=True)
    ident, c, today = _sku(body.sku), x["c"], x["today"]
    has_today = (db.query(DefectCount.id)
                 .filter(DefectCount.cell_id == c.id, DefectCount.qty_key == ident[0],
                         DefectCount.work_center == ident[1], DefectCount.line_key == ident[2],
                         DefectCount.defect_id == body.defect_id,
                         DefectCount.date >= today).first())
    if has_today:
        _refuse(409, "has_today")
    hit = False
    for r in defects.spans(db, c.id, ident):
        if r.defect_id != body.defect_id:
            continue
        if r.from_date >= today:
            db.delete(r)          # it never stood a day that has passed
            hit = True
        elif r.to_date is None or r.to_date > today:
            r.to_date = today
            hit = True
    if not hit:
        _refuse(404, "not_standing")
    db.commit()
    name = db.query(DefectName.name).filter(DefectName.id == body.defect_id).scalar()
    action_log.enrich(target_kind="cell", target_id=c.id, target_name=c.verifix_code,
                      unit_id=c.manager_id, day=today,
                      details=[("cell", c.verifix_code), ("defect", name)])
    return {"ok": True}


class OrderIn(BaseModel):
    cell_id: int
    sku: str
    defect_ids: list[int]


@router.put("/rows/order")
def put_order(body: OrderIn, db: Session = Depends(get_db),
              payload: dict = Depends(require_page(PAGE))):
    """The rows' hand-set order — for every week, past ones included (it is
    how the rows are read, not a fact about a day)."""
    x = _cell(db, payload, body.cell_id, edit=True)
    ident, c = _sku(body.sku), x["c"]
    place = {i: n for n, i in enumerate(body.defect_ids)}
    for r in defects.spans(db, c.id, ident):
        if r.defect_id in place:
            r.pos = place[r.defect_id]
    db.commit()
    action_log.enrich(target_kind="cell", target_id=c.id, target_name=c.verifix_code,
                      unit_id=c.manager_id, details=[("cell", c.verifix_code)])
    return {"ok": True}


class NameIn(BaseModel):
    name: str


@router.put("/names/{defect_id}")
def rename(defect_id: int, body: NameIn, db: Session = Depends(get_db),
           payload: dict = Depends(require_page(PAGE))):
    """Correct a defect's spelling in the shared list — admins only; it reads
    everywhere, past days included (the same defect, better spelled)."""
    if not page_admin(db, payload, PAGE):
        _refuse(403, "admin_only")
    n = db.query(DefectName).filter(DefectName.id == defect_id).first()
    if n is None:
        _refuse(404, "no_defect")
    text = " ".join(str(body.name or "").split())
    if not text or len(text) > 120:
        _refuse(400, "bad_name")
    want = defects.name_key(text)
    clash = next((o for o in db.query(DefectName).filter(DefectName.id != n.id).all()
                  if defects.name_key(o.name) == want), None)
    if clash:
        _refuse(409, "name_taken", defect_code=clash.code, name=clash.name)
    before, n.name = n.name, text
    db.commit()
    action_log.enrich(target_kind="defect", target_id=n.id, target_name=n.code,
                      changes=[("name", before, text)])
    return {"id": n.id, "code": n.code, "name": n.name}
