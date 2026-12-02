"""
`/api/tasker-results` — «Tasker natijalari» (`/tasker-results`, 2026-12-02):
one Tasker department's КРУ score day by day over a month.
`services/tasker_results.py` computes; docs/tasker.md, «Tasker natijalari».

Page key ``tasker-results`` — admin-only until the operator opens it on the
Access tab. Whoever opens it reads every department of the plant they may see
(a top-manager pinned to a plant: that plant's only).
"""
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.permissions import require_page
from app.services import tasker, tasker_results
from app.services.factory_scope import empty_scope, scoped_manager_ids
from app.services.verifix import TZ

router = APIRouter(prefix="/api/tasker-results", tags=["tasker-results"])

PAGE = "tasker-results"


def _scope(db: Session, payload: dict, factory: Optional[int]) -> list[dict]:
    mids = scoped_manager_ids(db, payload, factory, None)
    if empty_scope(mids):
        return []
    return tasker_results.departments(db, mids)


@router.get("/departments")
def list_departments(factory: Optional[int] = None, db: Session = Depends(get_db),
                     payload: dict = Depends(require_page(PAGE))):
    """The page's filters: every department in the viewer's plant, its cells
    with their brigadir and shift."""
    return {"departments": _scope(db, payload, factory)}


@router.get("/month")
def get_month(branch: str, month: Optional[str] = None, shift: Optional[int] = None,
              factory: Optional[int] = None, db: Session = Depends(get_db),
              payload: dict = Depends(require_page(PAGE))):
    """The department's day scores over the month (default: this one) — `shift`
    1 or 2 reads that shift's КРУ cards, none reads both — and KRU's own
    audits of its cells on those shifts beside them (`kru`)."""
    dept = next((d for d in _scope(db, payload, factory) if d["id"] == branch), None)
    if dept is None:
        raise HTTPException(404, detail={"code": "no_department"})
    try:
        first = (date.fromisoformat(month) if month else datetime.now(TZ).date()).replace(day=1)
    except ValueError:
        raise HTTPException(400, detail={"code": "bad_month"})
    if shift not in (None, 1, 2):
        raise HTTPException(400, detail={"code": "bad_shift"})
    try:
        return tasker_results.month(db, branch, first, {shift} if shift else {1, 2}, cells=dept["cells"])
    except tasker.TaskerError as e:
        raise HTTPException(400 if e.code == "no_token" else 502,
                            detail={"code": "tasker", "reason": e.code, "message": e.message})
