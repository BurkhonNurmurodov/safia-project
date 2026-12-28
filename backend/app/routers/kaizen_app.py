"""The «Kaizen ilovasi» card — `/panel/kaizen` (services/kaizen_app.py).

An admin or the tab's grant (`admin.tab.kaizen`). The key is shown to them (the
Tasker ruling, 2026-11-12); the action register records its length only.

«Odamlar» under it (services/kaizen_people.py): who the projects name, how many
are tied to Verifix and to a profile, and a tie made by hand for a name the
fold cannot settle.
"""
from collections import Counter
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import require_tab
from app.database import get_db
from app.services import action_log, kaizen_app, kaizen_people

router = APIRouter(prefix="/api/admin/kaizen-app", tags=["kaizen-app"])

_TARGET = {"target_kind": "setting", "target_id": "kaizen-app", "target_name": "safia-kaizen.uz"}


def _state(db: Session) -> dict:
    snap = kaizen_app.snapshot(db)
    try:
        key = kaizen_app._key(db)
    except kaizen_app.KaizenError:
        key = None
    return {**kaizen_app.state(db), "url": kaizen_app.endpoint(), "key": key,
            "counts": Counter(p["type"] for p in snap["projects"])}


@router.get("")
def get_card(db: Session = Depends(get_db), _: dict = Depends(require_tab("kaizen"))):
    return _state(db)


class KeyIn(BaseModel):
    key: str = Field(max_length=300)      # empty clears it


@router.put("")
def save_key(body: KeyIn, db: Session = Depends(get_db), _: dict = Depends(require_tab("kaizen"))):
    try:
        size = kaizen_app.save_key(db, body.key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    action_log.enrich(**_TARGET, details=[("key", "set" if size else "cleared"), ("size", size)])
    return _state(db)


@router.post("/read")
def read_now(db: Session = Depends(get_db), _: dict = Depends(require_tab("kaizen"))):
    error = kaizen_app.read(db)
    action_log.enrich(**_TARGET, details=[("read", error or "ok")])
    return {**_state(db), "error": error}


# ── «Odamlar»: the people the projects name ───────────────────────────────────

@router.get("/people")
def people(db: Session = Depends(get_db), _: dict = Depends(require_tab("kaizen"))):
    return kaizen_people.report(db)


@router.get("/people/search")
def people_search(q: str = "", db: Session = Depends(get_db), _: dict = Depends(require_tab("kaizen"))):
    """The Verifix directory by name — the hand tie's picker."""
    return kaizen_people.search(db, q)


class TieIn(BaseModel):
    name: str = Field(min_length=1, max_length=240)       # as the Kaizen app spells it
    employee_id: Optional[str] = Field(default=None, max_length=32)   # None takes the hand tie away


@router.put("/people/tie")
def people_tie(body: TieIn, db: Session = Depends(get_db), who: dict = Depends(require_tab("kaizen"))):
    error = kaizen_people.tie(db, body.name, body.employee_id, who.get("full_name"))
    if error == "not_named":
        raise HTTPException(status_code=404, detail={"code": error, "message": "No project names this person."})
    if error:
        raise HTTPException(status_code=422, detail={"code": error, "message": "Verifix has no such employee."})
    action_log.enrich(target_kind="worker", target_id=body.employee_id or "", target_name=body.name,
                      details=[("kaizen_name", body.name), ("vfx_id", body.employee_id or "—"),
                               ("tie", "set" if body.employee_id else "removed")])
    return kaizen_people.report(db)
