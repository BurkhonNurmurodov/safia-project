"""«Uskunalar tozaligi» (/equipment-clean) — the daily photos of every machine
and the AI's word on each (services/equipment_clean_day.py,
docs/equipment-clean.md «The daily page»).

Page key `equipment-clean`: top- and shift-managers by role, admins, personal
grants — and every profile tied to some machine's «Mas'ul shaxs», who sends
that machine's photos here (`capability_pages`)."""
from __future__ import annotations

import logging
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from sqlalchemy.orm import Session

from app import identity
from app.database import get_db
from app.models import Equipment, EquipmentCheck, EquipmentCheckPhoto
from app.permissions import require_page
from app.services import equipment_clean_day as ecd

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/equipment-clean", tags=["equipment-clean"])
_page = require_page(ecd.PAGE)


def _day(value: Optional[str]) -> Optional[date]:
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise HTTPException(status_code=422, detail="Bad day")


def _item(db: Session, eid: int) -> Equipment:
    e = db.get(Equipment, eid)
    if not e:
        raise HTTPException(status_code=404, detail="Not found")
    return e


@router.get("")
def the_day(day: Optional[str] = Query(default=None), db: Session = Depends(get_db),
            caller: dict = Depends(_page)):
    """The viewer's own machines today and the board of every machine in their
    reach for `day` — whichever of the two they hold."""
    return ecd.day_payload(db, caller, identity.viewer_profile_key(db, caller), _day(day))


@router.get("/item/{eid}")
def one_item(eid: int, day: Optional[str] = Query(default=None), db: Session = Depends(get_db),
             caller: dict = Depends(_page)):
    """One machine on one day with every sending of it."""
    e = _item(db, eid)
    if not ecd.may_read_item(db, caller, identity.viewer_profile_key(db, caller), e):
        raise HTTPException(status_code=403, detail="Not in your reach")
    return ecd.item_payload(db, e, min(_day(day) or ecd.today(), ecd.today()))


@router.post("/{eid}/send")
def send(eid: int, photos: list[UploadFile] = File(default=[]), broken: bool = Form(default=False),
         note: str = Form(default=""), taken: list[str] = Form(default=[]),
         db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """File today's photos of one machine: exactly `ecd.PHOTOS`, with «works»
    or «broken», and `taken` — each photo's camera clock as the page read it
    before shrinking ("" = it did not say). Only the machine's responsible person sends. The AI reads a
    working machine's photos off the request; the answer is the machine's
    `status` (the page asks again while it is `pending`)."""
    e = _item(db, eid)
    key = identity.viewer_profile_key(db, caller)
    files = [f.file.read(ecd.MAX_BYTES + 1) for f in photos]
    try:
        c = ecd.send(db, e, key, identity.profile_display_name(db, key) or "", files, broken, note, taken)
    except ecd.Refused as r:
        raise HTTPException(status_code=r.status, detail={"code": r.code, "slot": r.slot})
    ecd.kick(c.id)
    return ecd.item_payload(db, e, c.day)


@router.get("/photo/{pid}")
def photo(pid: int, s: Optional[str] = Query(default=None), db: Session = Depends(get_db),
          caller: dict = Depends(_page)):
    """One photo of a sending — `s=thumb` the list tile. The photo of an id
    never changes, so the browser keeps it (app/browser_cache.py)."""
    p = db.get(EquipmentCheckPhoto, pid)
    c = db.get(EquipmentCheck, p.check_id) if p else None
    e = db.get(Equipment, c.equipment_id) if c else None
    if not e or not ecd.may_read_item(db, caller, identity.viewer_profile_key(db, caller), e):
        raise HTTPException(status_code=404, detail="No photo")
    held = (p.file_id, p.thumb_id, p.data)
    db.rollback()  # hand the connection back for the network wait
    try:
        data = ecd.photo_bytes(*held, thumb=s == "thumb")
    except Exception as exc:  # noqa: BLE001 — Telegram unreachable or the file gone
        log.info("equipment clean: photo %s not given — %s", pid, exc)
        raise HTTPException(status_code=502, detail="Photo not available")
    return Response(content=data, media_type="image/jpeg",
                    headers={"Cache-Control": "private, max-age=31536000, immutable"})
