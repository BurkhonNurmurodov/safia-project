"""
`/api/technologists/rooms` — «Sovutish kameralari» (/technologists/rooms,
docs/technologists.md, 2026-12-16): the register of the plant's cooling rooms.
`services/tech_rooms.py` holds the checks and the seed.

Page key ``technologists`` on every route, like the rest of the app. Anybody
holding the page READS the register (each room with its photos and the last
reading they may see there); a MANAGER — `page.admin.technologists`
(`page_admin`, every admin) — adds, edits and removes a room and its photos.
A room's range JUDGES the readings at its place from the moment it is saved
(`routers/technologists._standard_of`); the readings already saved keep the
standard they were judged by. Every write lands in the action register.
"""
from __future__ import annotations

from collections import defaultdict
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, func, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import TechFile, TechMeasurement, TechRoom
from app.permissions import require_page
from app.routers.leaders import appeal_body
# Through the module, so the journal's helpers stay ONE definition (and a test
# patching `technologists._me` reaches this router too).
from app.routers import technologists as tr
from app.services import action_log, live_overview
from app.services import technologists as tech
from app.services import tech_rooms

router = APIRouter(prefix="/api/technologists/rooms", tags=["technologists"])

PAGE = "technologists"


def _refuse(status: int, code: str, **extra):
    raise HTTPException(status_code=status, detail={"code": code, **extra})


def _fields(parsed: dict) -> dict:
    """A room as typed, checked: its place, number, cell code and range."""
    f = parsed.get("fields") or {}
    out = tr._place(f)
    out["number"] = tech_rooms.clean_number(f.get("number"))
    out["cell_code"] = tech_rooms.clean_code(f.get("cell_code"))
    low, high = tech.temp(f.get("low")), tech.temp(f.get("high"))
    if low is None:
        _refuse(400, "bad_temp", field="low")
    if high is None:
        _refuse(400, "bad_temp", field="high")
    if low > high:
        _refuse(400, "bad_range")
    out["low"], out["high"] = low, high
    return out


def _last_readings(db: Session, rooms: list, me: dict) -> dict:
    """{place: the newest reading the caller may see there} — one query."""
    if not rooms:
        return {}
    places = [(r.department, r.block, r.floor, r.camera) for r in rooms]
    key = tuple_(TechMeasurement.department, TechMeasurement.block, TechMeasurement.floor,
                 TechMeasurement.camera)
    q = tr._owned(db.query(TechMeasurement), me, TechMeasurement.owner_key).filter(key.in_(places))
    newest = (q.with_entities(TechMeasurement.department, TechMeasurement.block, TechMeasurement.floor,
                              TechMeasurement.camera,
                              func.max(func.concat(TechMeasurement.date, " ", TechMeasurement.slot))
                              .label("at"))
              .group_by(TechMeasurement.department, TechMeasurement.block, TechMeasurement.floor,
                        TechMeasurement.camera).subquery())
    rows = (q.join(newest, and_(TechMeasurement.department == newest.c.department,
                                TechMeasurement.block == newest.c.block,
                                TechMeasurement.floor == newest.c.floor,
                                TechMeasurement.camera == newest.c.camera,
                                func.concat(TechMeasurement.date, " ", TechMeasurement.slot) == newest.c.at))
            .all())
    out = {}
    for m in rows:
        off = tech.differs(m.standard, m.sensor, m.actual, m.standard_low, m.standard_high)
        judged = tech.judged(m.standard, m.standard_low, m.standard_high)
        out[(m.department, m.block, m.floor, m.camera)] = {
            "id": m.id, "date": m.date.isoformat(), "slot": m.slot,
            "sensor": tr._num(m.sensor), "actual": tr._num(m.actual),
            "state": "off" if off else "ok" if judged else "none",
        }
    return out


def _rooms_out(db: Session, rooms: list, me: dict) -> list[dict]:
    files: dict = defaultdict(list)
    ids = [r.id for r in rooms]
    if ids:
        for f in db.query(TechFile).filter(TechFile.room_id.in_(ids)).order_by(TechFile.id).all():
            files[f.room_id].append(tr._file_out(f))
    cells = tech_rooms.cell_ids(db, [r.cell_code for r in rooms])
    last = _last_readings(db, rooms, me)
    return [{
        "id": r.id, "department": r.department, "block": r.block, "floor": r.floor,
        "camera": r.camera, "number": r.number, "cell_code": r.cell_code,
        "cell_id": cells.get(r.cell_code or ""), "low": tr._num(r.low), "high": tr._num(r.high),
        "version": r.version, "updated_at": tr._iso(r.updated_at), "updated_by": r.updated_by_name,
        "files": files.get(r.id, []),
        "last": last.get((r.department, r.block, r.floor, r.camera)),
    } for r in rooms]


def _name(r: TechRoom) -> str:
    return " · ".join(x for x in (r.number, r.camera) if x)


@router.get("")
def list_rooms(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    me = tr._me(db, payload)
    rooms = (db.query(TechRoom)
             .order_by(TechRoom.block, TechRoom.floor, TechRoom.number.nulls_last(),
                       TechRoom.department, TechRoom.camera).all())
    return {"rooms": _rooms_out(db, rooms, me), "manager": me["manager"],
            "departments": list(tech.DEPARTMENTS), "blocks": list(tech.BLOCKS),
            "floors": list(tech.FLOORS)}


def _manager(db: Session, payload: dict) -> dict:
    me = tr._me(db, payload)
    if not me["manager"]:
        _refuse(403, "manager_only")
    return me


@router.post("")
def create_room(parsed: dict = Depends(appeal_body), db: Session = Depends(get_db),
                payload: dict = Depends(require_page(PAGE))):
    me = _manager(db, payload)
    f = _fields(parsed)
    if db.query(TechRoom.id).filter_by(**{k: f[k] for k in tech_rooms.PLACE_KEYS}).first():
        _refuse(409, "duplicate_room")
    stored = tr._store_files(list(parsed.get("files") or []))
    now = live_overview.now_local()
    r = TechRoom(**f, version=1, updated_by_key=me["key"], updated_by_name=me["name"],
                 created_at=now, updated_at=now)
    db.add(r)
    try:
        db.flush()
        tr._add_files(db, stored, me, room_id=r.id)
        db.commit()
    except IntegrityError:
        db.rollback()
        _refuse(409, "duplicate_room")
    db.refresh(r)
    action_log.record(db, category="config", action="technologists.room.created", actor=payload,
                      target_kind="tech_room", target_id=r.id, target_name=_name(r),
                      changes=[("range", None, f"{tr._num(r.low)} … {tr._num(r.high)}")])
    return _rooms_out(db, [r], me)[0]


@router.put("/{rid}")
def update_room(rid: int, parsed: dict = Depends(appeal_body), db: Session = Depends(get_db),
                payload: dict = Depends(require_page(PAGE))):
    """Correct a room, add photos. A changed range judges the readings saved
    FROM NOW ON; the ones before keep theirs."""
    me = _manager(db, payload)
    r = db.query(TechRoom).filter(TechRoom.id == rid).with_for_update().first()
    if r is None:
        _refuse(404, "not_found")
    try:
        version = int((parsed.get("fields") or {}).get("version"))
    except (TypeError, ValueError):
        version = None
    if version != r.version:
        _refuse(409, "stale")
    f = _fields(parsed)
    other = (db.query(TechRoom.id).filter_by(**{k: f[k] for k in tech_rooms.PLACE_KEYS})
             .filter(TechRoom.id != rid).first())
    if other:
        _refuse(409, "duplicate_room")
    stored = tr._store_files(list(parsed.get("files") or []))
    changes = [(k, tr._num(getattr(r, k)) if isinstance(getattr(r, k), Decimal) else getattr(r, k),
                tr._num(v) if isinstance(v, Decimal) else v)
               for k, v in f.items() if getattr(r, k) != v]
    for k, v in f.items():
        setattr(r, k, v)
    r.version += 1
    r.updated_by_key, r.updated_by_name = me["key"], me["name"]
    r.updated_at = live_overview.now_local()
    try:
        db.flush()
        tr._add_files(db, stored, me, room_id=r.id)
        db.commit()
    except IntegrityError:
        db.rollback()
        _refuse(409, "duplicate_room")
    db.refresh(r)
    if changes or stored:
        action_log.record(db, category="config", action="technologists.room.changed", actor=payload,
                          target_kind="tech_room", target_id=r.id, target_name=_name(r),
                          changes=changes + ([("photos", None, len(stored))] if stored else []))
    return _rooms_out(db, [r], me)[0]


@router.delete("/{rid}")
def delete_room(rid: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """Take a room off the register (its photos' links with it). Its readings
    stay in the journal, each with the range it was judged by; the next ones
    at that place go back to the single standard, if any."""
    _manager(db, payload)
    r = db.query(TechRoom).filter(TechRoom.id == rid).first()
    if r is None:
        _refuse(404, "not_found")
    name = _name(r) + f" · {r.department} · {r.block} · {r.floor}"
    db.delete(r)
    db.commit()
    action_log.record(db, category="config", action="technologists.room.deleted", actor=payload,
                      target_kind="tech_room", target_id=rid, target_name=name)
    return {"ok": True}
