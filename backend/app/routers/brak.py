"""«Brak» (/brak) — the defect register and its analysis.

Every figure comes from `services/brak.py` over what `services/brak_sync.py`
read out of the quality department's sheet. Reads are gated on the `brak` page
(admin-only until the operator opens it on the Access tab — the rows name the
people a defect is put on); starting a read of the sheet is `page.admin.brak`'s.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import get_db
from app.permissions import require_page
from app.services import action_log, brak, brak_sync
from app.xlsx_delivery import deliver_xlsx

router = APIRouter(prefix="/api/brak", tags=["brak"])


def _window(db: Session, date_from: Optional[date], date_to: Optional[date]) -> tuple[date, date]:
    """The period asked for; with none, the month of the newest record the
    sheet has PRICED, up to the newest record of that month — the sheet's price
    column lags the form by weeks, and a page that opened on the newest records
    would open on «0 so'm, N not priced»."""
    if date_to is None:
        b = brak.bounds(db)
        newest = b["priced_to"] or b["data_to"] or brak_sync.now_aware().date()
        date_to = min(brak.month_end(newest), b["data_to"] or newest)
        if date_from is None:
            date_from = newest.replace(day=1)
    if date_from is None:
        date_from = date_to - timedelta(days=29)
    if date_from > date_to:
        raise HTTPException(status_code=422, detail={"code": "range_reversed"})
    if (date_to - date_from).days + 1 > brak.MAX_DAYS:
        date_from = date_to - timedelta(days=brak.MAX_DAYS - 1)
    return date_from, date_to


def _filters(direction=(), brigadir=(), cell=(), category=(), decision=(), paid=(), product=None,
             unusual=False, unpriced=False, q="") -> brak.Filters:
    return brak.Filters(
        direction=frozenset(direction or ()), brigadir=frozenset(brigadir or ()), cell=frozenset(cell or ()),
        category=frozenset(category or ()), decision=frozenset(decision or ()), paid=frozenset(paid or ()),
        product=(product or "").strip() or None, unusual=bool(unusual), unpriced=bool(unpriced),
        q=(q or "").strip()[:120])


@router.get("/summary")
def get_summary(
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    direction: List[str] = Query(default=[]),
    brigadir: List[str] = Query(default=[]),
    cell: List[str] = Query(default=[]),
    category: List[str] = Query(default=[]),
    decision: List[str] = Query(default=[]),
    paid: List[str] = Query(default=[]),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("brak")),
):
    """The «Tahlil» view, whole, plus what each filter can offer."""
    d0, d1 = _window(db, date_from, date_to)
    out = brak.build(db, d0, d1, _filters(direction, brigadir, cell, category, decision, paid))
    out.update({k: (v.isoformat() if v else None) for k, v in brak.bounds(db).items()})
    out["options"] = brak.options(db, d0, d1)
    out["read"] = brak_sync.read_state(db)
    out["is_admin"] = page_admin(db, payload, "brak")
    return out


@router.get("/records")
def get_records(
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    direction: List[str] = Query(default=[]),
    brigadir: List[str] = Query(default=[]),
    cell: List[str] = Query(default=[]),
    category: List[str] = Query(default=[]),
    decision: List[str] = Query(default=[]),
    paid: List[str] = Query(default=[]),
    product: Optional[str] = Query(default=None),
    unusual: bool = Query(default=False),
    unpriced: bool = Query(default=False),
    q: str = Query(default=""),
    sort: str = Query(default="day"),
    dir: str = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=50, ge=1, le=brak.PAGE_MAX),
    db: Session = Depends(get_db),
    _: dict = Depends(require_page("brak")),
):
    """One page of the register — filtered, searched and sorted on the server."""
    d0, d1 = _window(db, date_from, date_to)
    f = _filters(direction, brigadir, cell, category, decision, paid, product, unusual, unpriced, q)
    out = brak.records(db, d0, d1, f, sort, dir != "asc", page, size)
    out["period"] = {"from": d0.isoformat(), "to": d1.isoformat()}
    return out


@router.get("/records/{rid}")
def get_record(rid: int, db: Session = Depends(get_db), _: dict = Depends(require_page("brak"))):
    out = brak.record(db, rid)
    if out is None:
        # a read replaces the rows whole, so an id from before it is gone
        raise HTTPException(status_code=404, detail={"code": "record_gone"})
    return out


class ExportColumn(BaseModel):
    key: str = Field(max_length=40)
    label: str = Field(default="", max_length=80)


class ExportIn(BaseModel):
    date_from: Optional[date] = None
    date_to: Optional[date] = None
    direction: List[str] = Field(default_factory=list, max_length=200)
    brigadir: List[str] = Field(default_factory=list, max_length=200)
    cell: List[str] = Field(default_factory=list, max_length=400)
    category: List[str] = Field(default_factory=list, max_length=200)
    decision: List[str] = Field(default_factory=list, max_length=20)
    paid: List[str] = Field(default_factory=list, max_length=10)
    product: Optional[str] = Field(default=None, max_length=300)
    unusual: bool = False
    unpriced: bool = False
    q: str = Field(default="", max_length=120)
    sort: str = "day"
    dir: str = "desc"
    columns: List[ExportColumn] = Field(default_factory=list, max_length=40)
    # the worded values of the reader's language: {"category": {key: text}, "decision": {…}, "paid_by": {…}}
    labels: dict = Field(default_factory=dict)
    title: str = Field(default="Brak", max_length=60)


@router.post("/export.xlsx")
def export_xlsx(body: ExportIn, request: Request, db: Session = Depends(get_db),
                payload: dict = Depends(require_page("brak"))):
    """The register as a workbook: every record the filters leave (not one
    page), in the columns the table shows. Handed over the way every export
    is (`xlsx_delivery`): the file itself to a browser, a bot message inside
    Telegram."""
    d0, d1 = _window(db, body.date_from, body.date_to)
    f = _filters(body.direction, body.brigadir, body.cell, body.category, body.decision, body.paid,
                 body.product, body.unusual, body.unpriced, body.q)
    labels = {k: {str(a): str(b)[:120] for a, b in (v or {}).items()} for k, v in (body.labels or {}).items()
              if k in ("category", "decision", "paid_by") and isinstance(v, dict)}
    buf = brak.export_workbook(db, d0, d1, f, body.sort, body.dir != "asc",
                               [c.model_dump() for c in body.columns], labels, body.title)
    action_log.enrich(details=[("period", f"{d0} … {d1}")])
    return deliver_xlsx(request, payload, f"brak_{d0.isoformat()}_{d1.isoformat()}.xlsx", buf.getvalue())


@router.get("/read")
def get_read(db: Session = Depends(get_db), _: dict = Depends(require_page("brak"))):
    return brak_sync.read_state(db)


@router.post("/read")
def start_read(db: Session = Depends(get_db), payload: dict = Depends(require_page("brak"))):
    """Read the sheet now (the page's admin). Runs on a thread of its own and answers at
    once; the page polls `GET /read` until it lands."""
    if not page_admin(db, payload, "brak"):
        raise HTTPException(status_code=403, detail="page admin only")
    if not brak_sync.sheet_id(db):
        raise HTTPException(status_code=409, detail={"code": "not_configured"})
    who = payload.get("full_name") or payload.get("sub") or "admin"
    started = brak_sync.start_read(f"admin:{who}")
    action_log.enrich(details=[("started", started)])
    return {"started": started, "read": brak_sync.read_state(db)}
