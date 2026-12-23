"""«Reja so'rovi» on «Zagruzka fayli» (`services/plan_requests`, 2026-12-23).

ADMIN-ONLY while it is tried: every door asks `page.admin.production`. When it
opens to brigadirs, `ask` and the list widen; `decide` stays an admin's (the
operator's ruling)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.capabilities import require_page_admin
from app.database import get_db
from app.identity import viewer_profile_key
from app.models import PPPlanRequest
from app.routers import production
from app.services import action_log, factory_scope, plan_requests as svc

router = APIRouter(prefix="/api/production/plan-requests", tags=["production"])
ADMIN = require_page_admin(production.PAGE)


class AskBody(BaseModel):
    date: str
    sap_code: str                 # the row's `qty_key`
    work_center: str
    line_key: str
    want: float
    reason: str
    comment: Optional[str] = None


class DecideBody(BaseModel):
    approve: bool
    note: Optional[str] = None


def _actor(payload: dict) -> str:
    return payload.get("full_name") or str(payload.get("sub") or "admin")


def _run(fn):
    try:
        return fn()
    except svc.Refused as e:
        raise HTTPException(status_code=e.status, detail=e.code)


def _reach(db: Session, payload: dict, rid: int) -> None:
    """The request's unit is one the caller's plant holds."""
    mid = db.query(PPPlanRequest.manager_id).filter_by(id=rid).scalar()
    plant = factory_scope.viewer_unit_ids(db, payload)
    if mid is None or (plant is not None and mid not in plant):
        raise HTTPException(status_code=404, detail="not_found")


def _log(r: PPPlanRequest, change: tuple) -> None:
    action_log.enrich(
        target_kind="plan_request", target_id=str(r.id), target_name=r.sap_code or r.name,
        unit_id=r.manager_id, day=r.date,
        details=[("date", str(r.date)), ("sap_code", r.sap_code),
                 ("work_center", r.work_center), ("line", r.line_key),
                 ("reason", r.reason), ("status", r.status)],
        changes=[change])


@router.get("")
def list_requests(manager_id: Optional[int] = Query(None), date: Optional[str] = Query(None),
                  payload: dict = Depends(ADMIN), db: Session = Depends(get_db)):
    return svc.listing(db, factory_scope.viewer_unit_ids(db, payload), manager_id,
                       production._parse_date(date) if date else None)


@router.post("")
def ask(body: AskBody, manager_id: Optional[int] = Query(None),
        payload: dict = Depends(ADMIN), db: Session = Depends(get_db)):
    day = production._parse_date(body.date)
    mid = production._resolve_manager_id(payload, manager_id, db, day)
    rows = production._build_dashboard(db, mid, day, None, payload, rows_only=True)["rows"]
    key = (body.sap_code, body.work_center, body.line_key)
    shown = next((r for r in rows
                  if (r["qty_key"], r["work_center"], r["line_key"]) == key), {})
    r = _run(lambda: svc.ask(db, mid, day, *key, body.want, body.reason, body.comment,
                             shown, _actor(payload), viewer_profile_key(db, payload)))
    _log(r, ("plan", float(r.plan_was), float(r.plan_want)))
    return {"status": "ok", "id": r.id}


@router.post("/{rid}/decide")
def decide(rid: int, body: DecideBody, payload: dict = Depends(ADMIN),
           db: Session = Depends(get_db)):
    _reach(db, payload, rid)
    r = _run(lambda: svc.decide(db, rid, body.approve, body.note, _actor(payload),
                                viewer_profile_key(db, payload)))
    _log(r, ("plan", float(r.plan_was),
             float(r.plan_want) if body.approve else float(r.plan_was)))
    return {"status": "ok"}


@router.post("/{rid}/cancel")
def cancel(rid: int, payload: dict = Depends(ADMIN), db: Session = Depends(get_db)):
    _reach(db, payload, rid)
    r = _run(lambda: svc.cancel(db, rid, _actor(payload), viewer_profile_key(db, payload)))
    _log(r, ("status", "approved" if r.status == svc.WITHDRAWN else "asked", r.status))
    return {"status": "ok"}
