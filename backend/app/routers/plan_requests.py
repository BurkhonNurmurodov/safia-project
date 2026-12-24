"""«Reja o'zgarishi» — made on «Zagruzka fayli», collected on «Reja
o'zgarishlari» (`/plan-requests`, the «Plan» app; `services/plan_requests`,
2026-12-23).

A brigadir asks for another plan on their OWN unit, the production page's admins
(`page.admin.production`) on any (`svc.ask_units`); the old plan counts until an
admin — or a holder of `page.admin.plan-requests` — approves. A brigadir may drop
the request they asked while it waits; taking an approved one back is the
admins'. The page itself (`page.view.plan-requests`) only reads, and no
brigadir holds it."""
from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.capabilities import page_admin, require_page_admin
from app.database import get_db
from app.identity import viewer_profile_key
from app.models import PPPlanRequest
from app.permissions import require_page
from app.routers import production
from app.services import action_log, factory_scope, plan_requests as svc

router = APIRouter(prefix="/api/production/plan-requests", tags=["production"])
JUDGE = require_page_admin("plan-requests")     # approves or rejects
VIEW = require_page("plan-requests")            # reads the page


def _may_undo(db: Session, payload: dict) -> bool:
    return page_admin(db, payload, production.PAGE) or page_admin(db, payload, "plan-requests")


def ASK(payload: dict = Depends(require_page(production.PAGE)),
        db: Session = Depends(get_db)) -> dict:
    """Asks, and reads a unit-day's requests: `svc.ask_units` is not empty."""
    units = svc.ask_units(db, payload)
    if units is not None and not units:
        raise HTTPException(status_code=403, detail="Not allowed to change the plan")
    return payload


def UNDO(payload: dict = Depends(require_page(production.PAGE, "plan-requests")),
         db: Session = Depends(get_db)) -> dict:
    """Takes a change back — or, a brigadir, drops their own waiting one."""
    if not _may_undo(db, payload):
        ASK(payload, db)
    return payload


class AskBody(BaseModel):
    date: str
    sap_code: str                 # the row's `qty_key`
    work_center: str
    line_key: str
    want: float
    reason: str = "other"         # only a tab from before 4.1004 sends one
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
    """The request's unit is one the caller's plant holds — a brigadir's own."""
    mid = db.query(PPPlanRequest.manager_id).filter_by(id=rid).scalar()
    plant = factory_scope.viewer_unit_ids(db, payload)
    own = None if _may_undo(db, payload) else svc.ask_units(db, payload)
    if (mid is None or (plant is not None and mid not in plant)
            or (own and mid not in own)):
        raise HTTPException(status_code=404, detail="not_found")


def _log(r: PPPlanRequest, change: tuple) -> None:
    action_log.enrich(
        target_kind="plan_request", target_id=str(r.id), target_name=r.sap_code or r.name,
        unit_id=r.manager_id, day=r.date,
        details=[("date", str(r.date)), ("sap_code", r.sap_code),
                 ("work_center", r.work_center), ("line", r.line_key),
                 ("comment", r.comment), ("status", r.status)],
        changes=[change])


@router.get("")
def list_requests(manager_id: Optional[int] = Query(None), date: Optional[str] = Query(None),
                  payload: dict = Depends(ASK), db: Session = Depends(get_db)):
    own = svc.ask_units(db, payload)
    out = svc.listing(db, factory_scope.viewer_unit_ids(db, payload) if own is None else sorted(own),
                      manager_id, production._parse_date(date) if date else None,
                      viewer_profile_key(db, payload))
    return _powers(db, payload, out)


def _powers(db: Session, payload: dict, out: dict) -> dict:
    out["can_decide"] = page_admin(db, payload, "plan-requests")
    out["can_undo"] = _may_undo(db, payload)
    return out


@router.get("/register")
def register(view: str = Query("waiting", pattern="^(waiting|done|all)$"),
             manager_id: List[int] = Query(default=[]), status: List[str] = Query(default=[]),
             reason: List[str] = Query(default=[]), shift: Optional[int] = Query(None),
             date_from: Optional[str] = Query(None), date_to: Optional[str] = Query(None),
             q: str = Query("", max_length=100),
             page: int = Query(1, ge=1), size: int = Query(50, ge=1, le=200),
             factory=Depends(factory_scope.plants_query),
             payload: dict = Depends(VIEW), db: Session = Depends(get_db)):
    out = svc.register(
        db, factory_scope.scoped_manager_ids(db, payload, factory), view,
        units=manager_id, statuses=status, reasons=reason, shift=shift,
        since=production._parse_date(date_from) if date_from else None,
        until=production._parse_date(date_to) if date_to else None, q=q, page=page, size=size)
    return _powers(db, payload, out)


@router.get("/report")
def report(manager_id: List[int] = Query(default=[]), reason: List[str] = Query(default=[]),
           shift: Optional[int] = Query(None), date_from: Optional[str] = Query(None),
           date_to: Optional[str] = Query(None), factory=Depends(factory_scope.plants_query),
           payload: dict = Depends(VIEW), db: Session = Depends(get_db)):
    """Every brigadir's changed plans against SAP's, by the page's filters."""
    out = svc.report(
        db, factory_scope.scoped_manager_ids(db, payload, factory), units=manager_id,
        reasons=reason, shift=shift,
        since=production._parse_date(date_from) if date_from else None,
        until=production._parse_date(date_to) if date_to else None)
    return _powers(db, payload, out)


@router.get("/analysis")
def analysis(manager_id: List[int] = Query(default=[]), shift: Optional[int] = Query(None),
             date_from: Optional[str] = Query(None), date_to: Optional[str] = Query(None),
             factory=Depends(factory_scope.plants_query),
             payload: dict = Depends(VIEW), db: Session = Depends(get_db)):
    """«Tahlil»: the changes of the page's filters by day, brigadir and product,
    and how the requests ended."""
    out = svc.analysis(
        db, factory_scope.scoped_manager_ids(db, payload, factory), units=manager_id, shift=shift,
        since=production._parse_date(date_from) if date_from else None,
        until=production._parse_date(date_to) if date_to else None)
    return _powers(db, payload, out)


@router.post("")
def ask(body: AskBody, manager_id: Optional[int] = Query(None),
        payload: dict = Depends(ASK), db: Session = Depends(get_db)):
    day = production._parse_date(body.date)
    mid = production._resolve_manager_id(payload, manager_id, db, day)
    own = svc.ask_units(db, payload)
    if own is not None and mid not in own:
        raise HTTPException(status_code=403, detail="This unit is not yours to change")
    rows = production._build_dashboard(db, mid, day, None, payload, rows_only=True)["rows"]
    key = (body.sap_code, body.work_center, body.line_key)
    shown = next((r for r in rows
                  if (r["qty_key"], r["work_center"], r["line_key"]) == key), {})
    r = _run(lambda: svc.ask(db, mid, day, *key, body.want, body.comment, shown,
                             _actor(payload), viewer_profile_key(db, payload), body.reason))
    _log(r, ("plan", float(r.plan_was), float(r.plan_want)))
    out = {"status": "ok", "id": r.id}
    svc.notify_asked(db, r)
    return out


@router.get("/{rid}")
def one(rid: int, payload: dict = Depends(VIEW), db: Session = Depends(get_db)):
    """One change, for the link in its notice (`/plan-requests?open=<id>`)."""
    _reach(db, payload, rid)
    return _powers(db, payload, {"row": svc.one(db, rid)})


@router.post("/{rid}/decide")
def decide(rid: int, body: DecideBody, payload: dict = Depends(JUDGE),
           db: Session = Depends(get_db)):
    _reach(db, payload, rid)
    r = _run(lambda: svc.decide(db, rid, body.approve, body.note, _actor(payload),
                                viewer_profile_key(db, payload)))
    _log(r, ("plan", float(r.plan_was),
             float(r.plan_want) if body.approve else float(r.plan_was)))
    return {"status": "ok"}


@router.post("/{rid}/cancel")
def cancel(rid: int, payload: dict = Depends(UNDO), db: Session = Depends(get_db)):
    _reach(db, payload, rid)
    r = _run(lambda: svc.cancel(db, rid, _actor(payload), viewer_profile_key(db, payload),
                                own_only=not _may_undo(db, payload)))
    _log(r, ("status", "approved" if r.status == svc.WITHDRAWN else "asked", r.status))
    return {"status": "ok"}
