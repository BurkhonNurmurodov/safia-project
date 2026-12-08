"""
`/api/tasker-results` — «Tasker natijalari» (`/tasker-results`, 2026-12-02):
one Tasker department's КРУ score day by day over a month.
`services/tasker_results.py` computes; docs/tasker.md, «Tasker natijalari».

Page key ``tasker-results`` — open to every production role from 2026-12-08
(`startup.tasker_results_open`). Shift and top managers read every department
of the plant they may see (a top-manager pinned to a plant: that plant's
only); a brigadir only the departments their unit's cells stand in, a leader
only those of the cells they run — each on their own shift alone (`_own`).
"""
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.capabilities import page_scope_is_all
from app.database import get_db
from app.identity import viewer_leader_profile_ids
from app.models import Cell
from app.permissions import require_page
from app.services import tasker, tasker_results
from app.services.factory_scope import empty_scope, plants_query, scoped_manager_ids
from app.services.leader_shift import shift_on, unit_shift
from app.services.verifix import TZ

router = APIRouter(prefix="/api/tasker-results", tags=["tasker-results"])

PAGE = "tasker-results"


def _own(db: Session, payload: dict) -> Optional[dict[int, int]]:
    """{cell id: shift} a brigadir (their unit's cells) or a leader (the cells
    they run, on the shift they work today — task 4's own reading) is cut to;
    None = every department (managers, admins, a grant at «all»)."""
    role = (payload or {}).get("role")
    if role not in ("supervisor", "leader") or page_scope_is_all(db, payload, PAGE):
        return None
    if role == "supervisor":
        unit = payload.get("role_id")
        if unit is None:
            return {}                       # no unit: nothing, never the unit-less cells
        sh = unit_shift(db, unit)
        return {c.id: sh for c in db.query(Cell.id).filter(Cell.manager_id == unit)}
    today = datetime.now(TZ).date().isoformat()
    cells = (db.query(Cell.id, Cell.manager_id, Cell.leader_id)
             .filter(Cell.leader_id.in_(viewer_leader_profile_ids(db, payload) or [-1])).all())
    return {c.id: shift_on(db, c.leader_id, today, unit_shift(db, c.manager_id)) for c in cells}


def _scope(db: Session, payload: dict, factory: Optional[int]) -> tuple[list[dict], bool]:
    """(the departments this viewer reads, whether they are cut to their own)."""
    mids = scoped_manager_ids(db, payload, factory, None)
    if empty_scope(mids):
        return [], False
    depts = tasker_results.departments(db, mids)
    own = _own(db, payload)
    if own is None:
        return depts, False
    shifts = set(own.values())
    out = []
    for d in depts:
        if not any(c["id"] in own for c in d["cells"]):
            continue
        # The department as its brigadirs see it on the viewer's shift — every
        # cell of it, so KRU's audits count the same for all of them; `own`
        # marks the viewer's, whose brigadir the page names instead of a picker.
        cells = [{**c, "shift": own.get(c["id"], c["shift"]), "own": c["id"] in own} for c in d["cells"]]
        out.append({**d, "cells": [c for c in cells if c["shift"] in shifts]})
    return out, True


@router.get("/departments")
def list_departments(factory=Depends(plants_query), db: Session = Depends(get_db),
                     payload: dict = Depends(require_page(PAGE))):
    """The page's filters: every department in the viewer's reach, its cells
    with their brigadir and shift."""
    return {"departments": _scope(db, payload, factory)[0]}


@router.get("/month")
def get_month(branch: str, month: Optional[str] = None, shift: Optional[int] = None,
              factory=Depends(plants_query), db: Session = Depends(get_db),
              payload: dict = Depends(require_page(PAGE))):
    """The department's day scores over the month (default: this one) — `shift`
    1 or 2 reads that shift's КРУ cards, none reads both — and KRU's own
    audits of its cells on those shifts beside them (`kru`). A brigadir or a
    leader reads their own shift whatever `shift` says."""
    depts, locked = _scope(db, payload, factory)
    dept = next((d for d in depts if d["id"] == branch), None)
    if dept is None:
        raise HTTPException(404, detail={"code": "no_department"})
    try:
        first = (date.fromisoformat(month) if month else datetime.now(TZ).date()).replace(day=1)
    except ValueError:
        raise HTTPException(400, detail={"code": "bad_month"})
    if shift not in (None, 1, 2):
        raise HTTPException(400, detail={"code": "bad_shift"})
    shifts = {shift} if shift else {1, 2}
    if locked:
        mine = {c["shift"] for c in dept["cells"]}
        shifts = (shifts & mine) or mine
    try:
        return tasker_results.month(db, branch, first, shifts, cells=dept["cells"])
    except tasker.TaskerError as e:
        raise HTTPException(400 if e.code == "no_token" else 502,
                            detail={"code": "tasker", "reason": e.code, "message": e.message})
