"""
`/api/technologists/staff` — «Texnologlar biriktiruvi» (/technologists/cells,
docs/technologists.md): the plant's technologists and the cells each answers
for. `services/tech_cells.py` holds the tables' reads, writes and the seed.

Page key ``technologists`` on every route, like the rest of the app. Anybody
holding the page READS the register; a MANAGER — `page.admin.technologists`
(`page_admin`, every admin) — adds, edits and removes a technologist and ties
them to cells. A viewer pinned to one plant sees that plant's cells only
(`factory_scope.viewer_unit_ids`), and their edits never touch a tie to a cell
outside it. Every write lands in the action register.
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import get_db
from app.models import Technologist
from app.permissions import require_page
from app.services import action_log, factory_scope, people
from app.services import tech_cells as tc

router = APIRouter(prefix="/api/technologists/staff", tags=["technologists"])

PAGE = "technologists"


def _refuse(status: int, code: str):
    raise HTTPException(status_code=status, detail={"code": code})


def _manager(db: Session, payload: dict) -> None:
    if not page_admin(db, payload, PAGE):
        _refuse(403, "forbidden")


def _who(payload: dict) -> str:
    return " ".join(str(payload.get("full_name") or "").split())[:200] or "—"


class TechIn(BaseModel):
    name: str = Field("", max_length=200)
    phone: str = Field("", max_length=40)
    shifts: list[int] = Field(default_factory=list)
    employee_id: Optional[str] = Field(None, max_length=64)
    # None = leave the cells as they are; a list replaces them (within the
    # cells the writer can see).
    cell_ids: Optional[list[int]] = None


class CellTechsIn(BaseModel):
    technologist_ids: list[int] = Field(default_factory=list)


def _fields(db: Session, body: TechIn, t: Optional[Technologist] = None) -> dict:
    """The body as the columns to store — checked: a name, nobody entered
    twice, and a Verifix person the directory knows."""
    name = tc.clean_name(body.name)
    if not name:
        _refuse(422, "no_name")
    eid = " ".join(str(body.employee_id or "").split()) or None
    others = db.query(Technologist)
    if t is not None:
        others = others.filter(Technologist.id != t.id)
    if others.filter(func.lower(Technologist.name) == name.lower()).first():
        _refuse(409, "duplicate_name")
    if eid:
        if others.filter(Technologist.employee_id == eid).first():
            _refuse(409, "duplicate_person")
        # The person a row already holds stays valid while the directory is
        # being re-read; a NEW pick must be somebody it knows.
        if (t is None or eid != t.employee_id) and eid not in people.directory(db)["by_id"]:
            _refuse(422, "unknown_person")
    return {"name": name, "phone": tc.clean_phone(body.phone),
            "shifts": tc.clean_shifts(body.shifts), "employee_id": eid}


def _scope(db: Session, payload: dict) -> dict[int, str]:
    """{cell id: code} of the active cells this caller reaches."""
    return {c.id: c.verifix_code
            for c in tc.visible_cells(db, factory_scope.viewer_unit_ids(db, payload))}


def _codes(scope: dict, ids) -> str:
    return " ".join(sorted(str(scope.get(i) or i) for i in ids))


def _photo_emps(db: Session) -> dict:
    """{employee id: their Verifix record} — the one place a person's photo
    hash is kept. Read once per answer; a failure costs the faces, never the
    register."""
    try:
        from app.services import verifix_org
        org, _ = verifix_org.stored(db)
        return (org or {}).get("emps") or {}
    except Exception:  # noqa: BLE001
        return {}


@router.get("")
def read_board(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    out = tc.board(db, factory_scope.viewer_unit_ids(db, payload))
    out["manager"] = page_admin(db, payload, PAGE)
    # `photo`: Verifix holds a photo of this technologist, so the page draws
    # the face (`/{tid}/photo`) and never asks for one that is not there.
    emps = _photo_emps(db)
    for t in out["technologists"]:
        t["photo"] = bool(t["employee_id"] and (emps.get(str(t["employee_id"])) or {}).get("photo"))
    return out


@router.get("/{tid}/photo")
def technologist_photo(tid: int, size: int = Query(default=96, ge=32, le=960),
                       db: Session = Depends(get_db), _: dict = Depends(require_page(PAGE))):
    """A technologist's face — their Verifix photo, the one «Xodim kartasi»
    shows — for anybody who may open this page. Keyed by the TECHNOLOGIST,
    never by an employee id: this door answers for the people on this register
    and for nobody else, and opens nothing else of the card."""
    t = db.query(Technologist).filter(Technologist.id == tid).first()
    if not t or not t.employee_id:
        _refuse(404, "no_photo")
    from app.routers.people import photo_response
    return photo_response(db, str(t.employee_id), size)


@router.get("/people")
def search_people(q: str = Query(default=""), limit: int = Query(default=30, ge=1, le=60),
                  db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The form's «Verifix» picker: current workers matching `q` (≥ 2 letters) —
    name, job and place, what the dropdown prints."""
    _manager(db, payload)
    hits, more = people.search_current(db, q, limit)
    return {"rows": [{"employee_id": r["employee_id"], "name": r["name"], "job": r["job"],
                      "unit": r["unit"], "code": r["code"]} for r in hits],
            "more": more}


@router.post("")
def create_technologist(body: TechIn, db: Session = Depends(get_db),
                        payload: dict = Depends(require_page(PAGE))):
    _manager(db, payload)
    t = Technologist(**_fields(db, body), updated_by=_who(payload))
    db.add(t)
    db.flush()
    scope = _scope(db, payload)
    added, _ = tc.set_cells(db, t.id, body.cell_ids or [], scope)
    db.commit()
    action_log.record(db, category="config", action="technologists.staff.created", actor=payload,
                      target_kind="technologist", target_id=t.id, target_name=t.name,
                      details=[("cells", _codes(scope, added))] if added else None)
    return tc.person_out(t)


@router.put("/{tid}")
def update_technologist(tid: int, body: TechIn, db: Session = Depends(get_db),
                        payload: dict = Depends(require_page(PAGE))):
    _manager(db, payload)
    t = db.get(Technologist, tid)
    if not t:
        _refuse(404, "not_found")
    changes = []
    for k, v in _fields(db, body, t).items():
        old = getattr(t, k)
        if (old or None) != (v or None):
            changes.append((k, old, v))
            setattr(t, k, v)
    if body.cell_ids is not None:
        scope = _scope(db, payload)
        added, removed = tc.set_cells(db, t.id, body.cell_ids, scope)
        if added or removed:
            changes.append(("cells", _codes(scope, removed), _codes(scope, added)))
    if changes:
        t.updated_by = _who(payload)
    db.commit()
    if changes:
        action_log.record(db, category="config", action="technologists.staff.updated", actor=payload,
                          target_kind="technologist", target_id=t.id, target_name=t.name, changes=changes)
    return tc.person_out(t)


@router.delete("/{tid}")
def delete_technologist(tid: int, db: Session = Depends(get_db),
                        payload: dict = Depends(require_page(PAGE))):
    _manager(db, payload)
    t = db.get(Technologist, tid)
    if not t:
        _refuse(404, "not_found")
    name = t.name
    db.delete(t)          # the ties go with it (ON DELETE CASCADE)
    db.commit()
    action_log.record(db, category="config", action="technologists.staff.deleted", actor=payload,
                      target_kind="technologist", target_id=tid, target_name=name)
    return {"ok": True}


@router.put("/cell/{cid}")
def set_cell_technologists(cid: int, body: CellTechsIn, db: Session = Depends(get_db),
                           payload: dict = Depends(require_page(PAGE))):
    """One cell's technologists, set from the «Yacheykalar» view."""
    _manager(db, payload)
    scope = _scope(db, payload)
    if cid not in scope:
        _refuse(404, "not_found")
    want = sorted(set(body.technologist_ids))
    names = {t.id: t.name for t in db.query(Technologist).filter(Technologist.id.in_(want or [-1])).all()}
    if len(names) != len(want):
        _refuse(422, "unknown_technologist")
    added, removed = tc.set_technologists(db, cid, want)
    db.commit()
    if added or removed:
        gone = {t.id: t.name for t in db.query(Technologist).filter(Technologist.id.in_(removed or [-1])).all()}
        action_log.record(
            db, category="config", action="technologists.cell.set", actor=payload,
            target_kind="cell", target_id=cid, target_name=scope[cid],
            changes=[("technologists", ", ".join(gone.get(i, str(i)) for i in removed),
                      ", ".join(names[i] for i in added))])
    return {"ok": True, "technologists": want}

