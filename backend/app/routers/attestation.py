"""«Attestatsiya» (/attestation) — learn's attestation scores as three views
(services/attest_board.py, docs/attestation.md «The pages»).

Page key `attestation`: admins always, anybody else by a role tick or a
personal grant. Each viewer reads the people of their reach — «Xodim
kartasi»' rule (`routers/people._scope`): a brigadir their unit, a shift
manager their shift's units, a leader their cells, a top-manager pinned to a
plant that plant, everybody else with the page every cell. «Yangilash» (a new
read of learn) is the page admin's.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import get_db
from app.permissions import require_page
from app.routers.people import _scope
from app.services import attest_board, attest_sync, factory_scope, people
from app.services import turnover as tv

PAGE = "attestation"
router = APIRouter(prefix="/api/attestation", tags=["attestation"])


@router.get("/board")
def board(factory=Depends(factory_scope.plants_query), unit: list[int] = Query(default=[]),
          cell: list[int] = Query(default=[]), position: Optional[str] = None, level: Optional[str] = None,
          db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    plants = factory_scope.resolve_factory(db, who, factory)
    out = attest_board.board(db, _scope(db, who, PAGE), plants=plants, units=unit, cells=cell,
                             position=position or None, level=level or None)
    out["can_refresh"] = page_admin(db, who, PAGE)
    return out


@router.post("/refresh")
def refresh(db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    if not page_admin(db, who, PAGE):
        raise HTTPException(status_code=403, detail="Admin access required")
    rec = attest_sync.read(db, "admin")
    if not rec.ok:
        raise HTTPException(status_code=502, detail={"code": "read_failed", "message": rec.error})
    return attest_sync.state(db)


def _covers(db: Session, who: dict, cell: Optional[dict]) -> bool:
    return _scope(db, who, PAGE).covers(cell)


@router.get("/person")
def person(eid: Optional[str] = None, name: Optional[str] = None, code: Optional[str] = None,
           db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """One person's tests — for «Xodim kartasi». 404 when learn has nothing
    on them or they are outside the viewer's reach."""
    cmap = tv.cell_map(db)
    p = people.directory(db)["by_id"].get(str(eid)) if eid else None
    cell = people.cell_of(cmap, p) if p else (cmap.get(tv.code_key(code)) if code else None)
    if not _covers(db, who, cell):
        raise HTTPException(status_code=404, detail="not_found")
    out = attest_board.person(db, employee_id=str(eid) if eid else None, name=(p or {}).get("name") or name)
    if out is None:
        raise HTTPException(status_code=404, detail="not_found")
    return out


@router.get("/cell/{cell_id}")
def cell(cell_id: int, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """The line on /cells/:id."""
    c = next((x for x in tv.cell_map(db).values() if x["id"] == cell_id), None)
    if c is None or not _covers(db, who, c):
        raise HTTPException(status_code=404, detail="not_found")
    out = attest_board.cell(db, cell_id)
    if out is None:
        raise HTTPException(status_code=404, detail="not_found")
    return out
