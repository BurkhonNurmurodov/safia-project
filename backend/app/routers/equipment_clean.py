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
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import identity
from app.capabilities import require_page_admin
from app.database import get_db
from app.models import Equipment, EquipmentCheck, EquipmentCheckPhoto
from app.permissions import require_page
from app.services import action_log, equipment_cells, factory_scope
from app.services import equipment_clean_day as ecd
from app.services import equipment_clean_rounds as ecr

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
def one_item(eid: int, day: Optional[str] = Query(default=None), shift: int = Query(default=1, ge=1, le=2),
             db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """One slot (machine, shift) on one shift-day with every sending of it."""
    e = _item(db, eid)
    if not ecd.may_read_item(db, caller, identity.viewer_profile_key(db, caller), e):
        raise HTTPException(status_code=403, detail="Not in your reach")
    last = ecd.board_today(db)
    return ecd.item_payload(db, e, min(_day(day) or ecd.shift_day(db, shift), last), shift)


@router.post("/{eid}/send")
def send(eid: int, photos: list[UploadFile] = File(default=[]), broken: bool = Form(default=False),
         note: str = Form(default=""), taken: list[str] = Form(default=[]),
         shift: Optional[int] = Form(default=None),
         db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """File the photos of one slot's round owed now: exactly `ecd.PHOTOS`, and
    `taken` — each photo's camera clock as the page read it before shrinking
    ("" = it did not say). `shift` names the slot (a tab from before names
    none). Only the slot's responsible person sends; `broken` / `note` are a
    tab from before and are ignored. The AI reads the photos off the request;
    the answer is the slot's `status` (the page asks again while `pending`)."""
    e = _item(db, eid)
    key = identity.viewer_profile_key(db, caller)
    files = [f.file.read(ecd.MAX_BYTES + 1) for f in photos]
    try:
        c = ecd.send(db, e, key, identity.profile_display_name(db, key) or "", files,
                     taken=taken, shift=shift if shift in ecd.SHIFTS else None)
    except ecd.Refused as r:
        raise HTTPException(status_code=r.status, detail={"code": r.code, "slot": r.slot, "at": r.at})
    ecd.kick(c.id)
    return ecd.item_payload(db, e, c.day, c.shift or 1)


@router.get("/analysis")
def analysis(date_from: str = Query(...), date_to: str = Query(...),
             shift: Optional[int] = Query(default=None, ge=1, le=2),
             unit: Optional[str] = Query(default=None, max_length=20),
             person: Optional[str] = Query(default=None, max_length=64),
             factory=Depends(factory_scope.plants_query),
             db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """«Tahlil»: the rounds owed in the period and how they ended — for a board
    viewer every slot in reach (narrowed by plant, shift, brigadir, person),
    for a responsible person alone their own and their place."""
    a, b = _day(date_from), _day(date_to)
    if (b - a).days > 731:
        raise HTTPException(status_code=422, detail="Period too long")
    return ecr.analysis(db, caller, identity.viewer_profile_key(db, caller), a, b,
                        plants=factory, shift=shift, unit=unit or None, person=person or None)


@router.get("/machines")
def machines(db: Session = Depends(get_db), caller: dict = Depends(require_page_admin(ecd.PAGE))):
    """«Raund vaqtlari»: every machine in reach with both shifts' people and
    its OWN round windows ("" = it follows `defaults`, the windows every
    machine without its own keeps — `ecd.DEFAULT_TIMES`) — what the times
    editor lists."""
    units = ecd.reach_units(db, caller)
    by_code = equipment_cells.cells(db)
    from app.models import Manager
    factory_of = dict(db.query(Manager.id, Manager.factory_id).all())
    out = []
    for e in db.query(Equipment).order_by(Equipment.id):
        link, unit = ecd.unit_of(e, by_code)
        if units is not None and unit not in units:
            continue
        out.append({"id": e.id, "name": ecd.title(e), "inv": e.inv_code or "", "cells": link["cells"],
                    "unit": unit, "brigadir": link["cell_brigadir"],
                    "factory": factory_of.get(unit) if unit else None,
                    "people": {str(s): ecd.person_of(e, s)[1] or None for s in ecd.SHIFTS},
                    "times": {str(s): ecd.own_times(e, s) for s in ecd.SHIFTS}})
    return {"rows": out, "starts": {str(k): v for k, v in ecd.shift_starts(db).items()},
            "defaults": {str(s): ecd.DEFAULT_TIMES.get(s, "") for s in ecd.SHIFTS}}


class TimesIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=2000)
    shift: int = Field(ge=1, le=2)
    times: str = Field("", max_length=200)


@router.put("/times")
def set_times(body: TimesIn, db: Session = Depends(get_db),
              caller: dict = Depends(require_page_admin(ecd.PAGE))):
    """One shift's three round windows set on many machines at once ("" clears
    them: those machines follow the default windows again — `ecd.DEFAULT_TIMES`).
    Today's rounds not yet answered follow at once; a day already over keeps
    what it had."""
    try:
        value = ecd.check_times(body.times, ecd.shift_starts(db).get(body.shift, 480))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": f"times_{exc}"})
    units = ecd.reach_units(db, caller)
    by_code = equipment_cells.cells(db)
    col = "times2" if body.shift == 2 else "times1"
    changed = []
    for e in db.query(Equipment).filter(Equipment.id.in_(body.ids)):
        if units is not None and ecd.unit_of(e, by_code)[1] not in units:
            continue
        old = getattr(e, col)
        if old != value:
            setattr(e, col, value)
            changed.append((e.id, ecd.title(e), old))
    db.commit()
    for eid, name, old in changed:
        action_log.record(db, category="config", action="equipment.updated", actor=caller,
                          target_kind="equipment", target_id=eid, target_name=name,
                          changes=[(col, old, value)])
    return {"changed": len(changed), "times": value}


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
