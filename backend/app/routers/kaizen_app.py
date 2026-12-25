"""The «Kaizen ilovasi» card — `/panel/kaizen` (services/kaizen_app.py).

An admin or the tab's grant (`admin.tab.kaizen`). The key is shown to them (the
Tasker ruling, 2026-11-12); the action register records its length only.
"""
from collections import Counter

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import require_tab
from app.database import get_db
from app.services import action_log, kaizen_app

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
