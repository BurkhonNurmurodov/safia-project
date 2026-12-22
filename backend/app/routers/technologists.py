"""
`/api/technologists` — «Texnologlar» (docs/technologists.md, 2026-12-04): the
cold rooms' temperature journal, the ДКК «Журнал температур» on the platform.
`services/technologists.py` holds the rules and the arithmetic; this module
decides who may see and change what.

Page key ``technologists`` on every route — ADMIN-ONLY until the operator opens
it (`permissions.DEFAULT_PAGE_ACCESS`). Two kinds of holder, as in the source
app (an employee and the «руководитель»):

  * a MANAGER — `page.admin.technologists` (`page_admin`; every admin) — reads
    and corrects every reading, enters a past control time, changes or removes
    a camera's standard, closes and reopens problems, and reads «Tahlil»;
  * anybody else holding the page reads and writes only their OWN readings,
    and only at the control time it is now (Tashkent's four-hour clock): a
    reading of a past interval is the manager's to correct. They may give a
    camera its FIRST standard (the entry form's «set the standard»), and write
    corrective actions on their own problems.

Photos and videos ride the chat attachments' machinery (`appeal_body` reads
the multipart, `relay_uploads` checks each file and stores it in the archive
channel); the bytes never live in this database.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import identity
from app.capabilities import page_admin
from app.database import get_db
from app.models import (TechAction, TechCameraStandard, TechFile, TechMeasurement,
                        TechMeasurementRevision, TechProblem, TechProblemEvent, TechRoom)
from app.permissions import require_page
from app.routers.leaders import appeal_body
from app.services import action_log, live_overview
from app.services import technologists as tech
from app.services import tech_rooms

router = APIRouter(prefix="/api/technologists", tags=["technologists"])

PAGE = "technologists"
JOURNAL_PAGE = 50
PROBLEM_PAGE = 20
INLINE_MIME = frozenset({"image/jpeg", "image/png", "image/gif", "image/webp"})


def _refuse(status: int, code: str, **extra):
    raise HTTPException(status_code=status, detail={"code": code, **extra})


def _me(db: Session, payload: dict) -> dict:
    return {"key": identity.viewer_profile_key(db, payload),
            "name": " ".join(str(payload.get("full_name") or "").split())[:200] or "—",
            "manager": page_admin(db, payload, PAGE)}


def _now() -> tuple[date, str, datetime]:
    now = live_overview.now_local()
    d, s = tech.clock(now)
    return d, s, now


def _num(v) -> Optional[float]:
    return None if v is None else float(v)


def _iso(v) -> Optional[str]:
    return v.isoformat() if v is not None else None


def _month(value: Optional[str]) -> str:
    today, _, _ = _now()
    month = value or today.strftime("%Y-%m")
    try:
        tech.month_bounds(month)
    except (ValueError, TypeError):
        _refuse(400, "bad_month")
    return month


def _owned(q, me: dict, column):
    """A non-manager's query narrowed to their own rows."""
    return q if me["manager"] else q.filter(column == me["key"])


def _place(fields: dict) -> dict:
    """department / block / floor / camera, checked."""
    dep = str(fields.get("department") or "")
    block = str(fields.get("block") or "")
    floor = str(fields.get("floor") or "")
    camera = " ".join(str(fields.get("camera") or "").split())
    if dep not in tech.DEPARTMENTS or block not in tech.BLOCKS or floor not in tech.FLOORS:
        _refuse(400, "bad_place")
    if not camera or len(camera) > 80:
        _refuse(400, "bad_camera")
    return {"department": dep, "block": block, "floor": floor, "camera": camera}


def _place_filters(department, block, floor, camera) -> dict:
    out = {}
    if department:
        if department not in tech.DEPARTMENTS:
            _refuse(400, "bad_place")
        out["department"] = department
    if block:
        if block not in tech.BLOCKS:
            _refuse(400, "bad_place")
        out["block"] = block
    if floor:
        if floor not in tech.FLOORS:
            _refuse(400, "bad_place")
        out["floor"] = floor
    if camera:
        out["camera"] = " ".join(camera.split())[:80]
    return out


def _apply_place(q, model, filters: dict):
    for k, v in filters.items():
        q = q.filter(getattr(model, k) == v)
    return q


# ── files ─────────────────────────────────────────────────────────────────────

def _file_out(f: TechFile) -> dict:
    return {"id": f.id, "name": f.name, "mime": f.mime, "size": f.size,
            "image": (f.mime or "") in INLINE_MIME, "version": f.record_version}


def _store_files(uploads: list) -> list[dict]:
    if not uploads:
        return []
    from app.routers.leaders import relay_uploads
    return relay_uploads(uploads)


def _add_files(db: Session, stored: list[dict], me: dict, *, measurement_id=None,
               record_version=None, action_id=None, room_id=None) -> None:
    for f in stored:
        db.add(TechFile(measurement_id=measurement_id, record_version=record_version,
                        action_id=action_id, room_id=room_id, name=f["name"], mime=f["mime"], size=f["size"],
                        file_id=f["file_id"], tg_message_id=f.get("message_id"),
                        author_key=me["key"]))


# ── readings ──────────────────────────────────────────────────────────────────

def _reading_fields(parsed: dict) -> dict:
    fields = parsed.get("fields") or {}
    out = _place(fields)
    try:
        out["date"] = date.fromisoformat(str(fields.get("date") or ""))
    except ValueError:
        _refuse(400, "bad_date")
    out["slot"] = str(fields.get("slot") or "")
    if out["slot"] not in tech.SLOTS:
        _refuse(400, "bad_slot")
    for k in ("sensor", "actual"):
        v = tech.temp(fields.get(k))
        if v is None:
            _refuse(400, "bad_temp", field=k)
        out[k] = v
    return out


def _standard_of(db: Session, place: dict) -> tuple[Optional[Decimal], Optional[Decimal], Optional[Decimal]]:
    """(standard, low, high) in force at a place: a cooling room's RANGE when
    «Sovutish kameralari» keeps one there (2026-12-16 — it wins over a single
    standard), else the camera's single standard, else nothing."""
    rng = tech_rooms.room_range(db, place)
    if rng is not None:
        return None, rng[0], rng[1]
    row = (db.query(TechCameraStandard.value)
           .filter_by(department=place["department"], block=place["block"],
                      floor=place["floor"], camera=place["camera"]).first())
    return (row[0] if row else None), None, None


def _off(m) -> bool:
    return tech.differs(m.standard, m.sensor, m.actual, m.standard_low, m.standard_high)


def _snapshot(m: TechMeasurement) -> dict:
    return {"id": m.id, "version": m.version, "department": m.department, "block": m.block,
            "floor": m.floor, "camera": m.camera, "date": m.date.isoformat(), "slot": m.slot,
            "standard": _num(m.standard), "standard_low": _num(m.standard_low),
            "standard_high": _num(m.standard_high), "sensor": _num(m.sensor), "actual": _num(m.actual),
            "person": m.person, "created_at": _iso(m.created_at), "saved_at": _iso(m.saved_at)}


def _judge(db: Session, m: TechMeasurement) -> None:
    """Open a problem for this version of the reading when it is off."""
    if _off(m):
        db.add(TechProblem(measurement_id=m.id, record_version=m.version, owner_key=m.owner_key,
                           snapshot=_snapshot(m), status="open", version=1,
                           opened_at=m.saved_at))


def _may_edit(m: TechMeasurement, me: dict, today: date, slot: str) -> bool:
    return me["manager"] or (m.owner_key == me["key"] and m.date == today and m.slot == slot)


def _check_time(f: dict, me: dict, today: date, slot: str) -> None:
    if f["date"] > today:
        _refuse(400, "future")
    if not me["manager"] and (f["date"] != today or f["slot"] != slot):
        _refuse(403, "not_now", date=today.isoformat(), slot=slot)


def _duplicate(db: Session, f: dict, other_id: Optional[int] = None) -> None:
    q = db.query(TechMeasurement.id).filter_by(
        department=f["department"], block=f["block"], floor=f["floor"], camera=f["camera"],
        date=f["date"], slot=f["slot"])
    if other_id is not None:
        q = q.filter(TechMeasurement.id != other_id)
    if q.first():
        _refuse(409, "duplicate")


def _readings_out(db: Session, rows: list, me: dict) -> list[dict]:
    today, slot, _ = _now()
    ids = [m.id for m in rows]
    probs: dict = defaultdict(list)
    files: dict = defaultdict(list)
    if ids:
        for p in (db.query(TechProblem.id, TechProblem.measurement_id, TechProblem.status,
                           TechProblem.record_version)
                  .filter(TechProblem.measurement_id.in_(ids))
                  .order_by(TechProblem.record_version.desc()).all()):
            probs[p.measurement_id].append(p)
        for f in (db.query(TechFile).filter(TechFile.measurement_id.in_(ids))
                  .order_by(TechFile.id).all()):
            files[f.measurement_id].append(_file_out(f))
    out = []
    for m in rows:
        ps = probs.get(m.id, [])
        if not tech.judged(m.standard, m.standard_low, m.standard_high):
            state = "none"
        elif _off(m):
            state = "off"
        else:
            state = "ok"
        out.append({
            "id": m.id, "department": m.department, "block": m.block, "floor": m.floor,
            "camera": m.camera, "date": m.date.isoformat(), "slot": m.slot,
            "standard": _num(m.standard), "standard_low": _num(m.standard_low),
            "standard_high": _num(m.standard_high), "sensor": _num(m.sensor), "actual": _num(m.actual),
            "person": m.person, "version": m.version,
            "created_at": _iso(m.created_at), "saved_at": _iso(m.saved_at),
            "state": state,
            "problem_id": ps[0].id if ps else None,
            "problem_status": tech.worst_status(p.status for p in ps),
            "files": files.get(m.id, []),
            "can_edit": _may_edit(m, me, today, slot),
            "own": m.owner_key == me["key"],
        })
    return out


@router.get("/meta")
def meta(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The clock, who the caller is here, and their month at a glance (the
    entry form's side card)."""
    me = _me(db, payload)
    today, slot, now = _now()
    start, end = tech.month_bounds(today.strftime("%Y-%m"))
    q = _owned(db.query(TechMeasurement), me, TechMeasurement.owner_key)
    month_total = q.filter(TechMeasurement.date >= start, TechMeasurement.date < end).count()
    today_total = q.filter(TechMeasurement.date == today).count()
    return {"now": {"date": today.isoformat(), "slot": slot, "at": now.isoformat()},
            "manager": me["manager"], "name": me["name"],
            "departments": list(tech.DEPARTMENTS), "blocks": list(tech.BLOCKS),
            "floors": list(tech.FLOORS), "slots": list(tech.SLOTS),
            "stats": {"month": month_total, "today": today_total}}


@router.get("/measurements")
def list_measurements(month: Optional[str] = None, department: Optional[str] = None,
                      block: Optional[str] = None, floor: Optional[str] = None,
                      camera: Optional[str] = None, q: Optional[str] = None,
                      page: int = Query(1, ge=1, le=100000),
                      db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """One month of readings, newest first, `JOURNAL_PAGE` a page."""
    me = _me(db, payload)
    month = _month(month)
    start, end = tech.month_bounds(month)
    base = _owned(db.query(TechMeasurement), me, TechMeasurement.owner_key).filter(
        TechMeasurement.date >= start, TechMeasurement.date < end)
    places = sorted({(r.department, r.block, r.floor, r.camera) for r in base.with_entities(
        TechMeasurement.department, TechMeasurement.block, TechMeasurement.floor,
        TechMeasurement.camera).distinct().all()})
    rows_q = _apply_place(base, TechMeasurement, _place_filters(department, block, floor, camera))
    term = " ".join((q or "").split())[:120]
    if term:
        like = f"%{term}%"
        rows_q = rows_q.filter(or_(TechMeasurement.camera.ilike(like), TechMeasurement.person.ilike(like)))
    total = rows_q.count()
    rows = (rows_q.order_by(TechMeasurement.date.desc(), TechMeasurement.slot.desc(),
                            TechMeasurement.id.desc())
            .offset((page - 1) * JOURNAL_PAGE).limit(JOURNAL_PAGE).all())
    return {"month": month, "total": total, "page": page, "page_size": JOURNAL_PAGE,
            "rows": _readings_out(db, rows, me),
            "places": [{"department": p[0], "block": p[1], "floor": p[2], "camera": p[3]} for p in places]}


@router.post("/measurements")
def create_measurement(parsed: dict = Depends(appeal_body), db: Session = Depends(get_db),
                       payload: dict = Depends(require_page(PAGE))):
    me = _me(db, payload)
    f = _reading_fields(parsed)
    today, slot, now = _now()
    _check_time(f, me, today, slot)
    _duplicate(db, f)
    stored = _store_files(list(parsed.get("files") or []))
    standard, low, high = _standard_of(db, f)
    m = TechMeasurement(owner_key=me["key"], person=me["name"], standard=standard,
                        standard_low=low, standard_high=high,
                        version=1, created_at=now, saved_at=now, **f)
    db.add(m)
    try:
        db.flush()
        _add_files(db, stored, me, measurement_id=m.id, record_version=1)
        _judge(db, m)
        db.commit()
    except IntegrityError:
        db.rollback()
        _refuse(409, "duplicate")
    db.refresh(m)
    return _readings_out(db, [m], me)[0]


@router.put("/measurements/{mid}")
def update_measurement(mid: int, parsed: dict = Depends(appeal_body), db: Session = Depends(get_db),
                       payload: dict = Depends(require_page(PAGE))):
    """Correct a reading — its previous state is kept as a revision, and a
    corrected reading still off its standard opens a problem of its own."""
    me = _me(db, payload)
    m = db.query(TechMeasurement).filter(TechMeasurement.id == mid).with_for_update().first()
    if m is None or not (me["manager"] or m.owner_key == me["key"]):
        _refuse(404, "not_found")
    today, slot, now = _now()
    if not _may_edit(m, me, today, slot):
        _refuse(403, "past_interval")
    try:
        version = int((parsed.get("fields") or {}).get("version"))
    except (TypeError, ValueError):
        version = None
    if version != m.version:
        _refuse(409, "stale")
    f = _reading_fields(parsed)
    _check_time(f, me, today, slot)
    _duplicate(db, f, other_id=m.id)
    stored = _store_files(list(parsed.get("files") or []))
    same_place = all(getattr(m, k) == f[k] for k in ("department", "block", "floor", "camera"))
    db.add(TechMeasurementRevision(measurement_id=m.id, actor_key=me["key"], actor_name=me["name"],
                                   changed_at=now, previous=_snapshot(m)))
    standard = (m.standard, m.standard_low, m.standard_high) if same_place else _standard_of(db, f)
    for k, v in f.items():
        setattr(m, k, v)
    m.standard, m.standard_low, m.standard_high = standard
    m.version += 1
    m.saved_at = now
    try:
        db.flush()
        _add_files(db, stored, me, measurement_id=m.id, record_version=m.version)
        _judge(db, m)
        db.commit()
    except IntegrityError:
        db.rollback()
        _refuse(409, "duplicate")
    db.refresh(m)
    return _readings_out(db, [m], me)[0]


@router.delete("/measurements/{mid}")
def delete_measurement(mid: int, db: Session = Depends(get_db),
                       payload: dict = Depends(require_page(PAGE))):
    """A manager removes a reading entered by mistake — with its history, its
    problems and its files' links."""
    me = _me(db, payload)
    if not me["manager"]:
        _refuse(403, "manager_only")
    m = db.query(TechMeasurement).filter(TechMeasurement.id == mid).first()
    if m is None:
        _refuse(404, "not_found")
    name = f"{m.department} · {m.block} · {m.floor} · {m.camera} · {m.date.isoformat()} {m.slot}"
    db.delete(m)
    db.commit()
    action_log.record(db, category="config", action="technologists.reading.deleted", actor=payload,
                      target_kind="tech_measurement", target_id=mid, target_name=name)
    return {"ok": True}


@router.get("/measurements/{mid}/history")
def measurement_history(mid: int, db: Session = Depends(get_db),
                        payload: dict = Depends(require_page(PAGE))):
    me = _me(db, payload)
    m = db.query(TechMeasurement).filter(TechMeasurement.id == mid).first()
    if m is None or not (me["manager"] or m.owner_key == me["key"]):
        _refuse(404, "not_found")
    revs = (db.query(TechMeasurementRevision).filter_by(measurement_id=mid)
            .order_by(TechMeasurementRevision.id).all())
    return {"current": _snapshot(m),
            "revisions": [{"changed_at": _iso(r.changed_at), "by": r.actor_name, "previous": r.previous}
                          for r in revs]}


def _visible_file(db: Session, fid: int, me: dict) -> TechFile:
    f = db.query(TechFile).filter(TechFile.id == fid).first()
    if f is None:
        _refuse(404, "not_found")
    if me["manager"]:
        return f
    if f.room_id is not None:
        return f                      # a cooling room's photo: every holder of the page sees it
    owner = None
    if f.measurement_id is not None:
        owner = db.query(TechMeasurement.owner_key).filter(TechMeasurement.id == f.measurement_id).scalar()
    elif f.action_id is not None:
        owner = (db.query(TechProblem.owner_key).join(TechAction, TechAction.problem_id == TechProblem.id)
                 .filter(TechAction.id == f.action_id).scalar())
    if owner != me["key"]:
        _refuse(404, "not_found")
    return f


@router.get("/files/{fid}")
def get_file(fid: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    f = _visible_file(db, fid, _me(db, payload))
    from app.routers.leader_tasks import _stream_tg_file
    image = (f.mime or "") in INLINE_MIME
    return _stream_tg_file(f.file_id, name=f.name, mime=f.mime or "application/octet-stream",
                           download=not image)


@router.post("/files/{fid}/send")
def send_file(fid: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """Put one file into the caller's own Telegram chat — a mini app's WebView
    has no downloads folder (`task_board.send_file`, same reason)."""
    f = _visible_file(db, fid, _me(db, payload))
    from app.services.task_board import send_file as _send
    return _send(payload, f)


@router.delete("/files/{fid}")
def delete_file(fid: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """Take a photo off a reading (its archive copy stays). A corrective
    action's files are evidence and stay."""
    me = _me(db, payload)
    f = _visible_file(db, fid, me)
    if f.room_id is not None:
        # A cooling room's photo is the register's — a manager's to take off.
        if not me["manager"]:
            _refuse(403, "manager_only")
        db.delete(f)
        db.commit()
        return {"ok": True}
    if f.measurement_id is None:
        _refuse(403, "action_file")
    m = db.query(TechMeasurement).filter(TechMeasurement.id == f.measurement_id).first()
    today, slot, _ = _now()
    if m is None or not _may_edit(m, me, today, slot):
        _refuse(403, "past_interval")
    db.delete(f)
    db.commit()
    return {"ok": True}


# ── «Arxiv» — the months the journal holds ─────────────────────────────────────

@router.get("/periods")
def periods(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    me = _me(db, payload)
    month = func.to_char(TechMeasurement.date, "YYYY-MM")
    q = _owned(db.query(month.label("month"), func.count(TechMeasurement.id)), me, TechMeasurement.owner_key)
    counts = {r[0]: r[1] for r in q.group_by(month).all()}
    off_q = _owned(db.query(month, func.count(func.distinct(TechProblem.measurement_id)))
                   .join(TechProblem, TechProblem.measurement_id == TechMeasurement.id),
                   me, TechMeasurement.owner_key)
    off = {r[0]: r[1] for r in off_q.group_by(month).all()}
    open_q = _owned(db.query(month, func.count(func.distinct(TechProblem.measurement_id)))
                    .join(TechProblem, TechProblem.measurement_id == TechMeasurement.id)
                    .filter(TechProblem.status != "closed"), me, TechMeasurement.owner_key)
    opened = {r[0]: r[1] for r in open_q.group_by(month).all()}
    file_q = _owned(db.query(month, func.count(func.distinct(TechFile.measurement_id)))
                    .join(TechFile, TechFile.measurement_id == TechMeasurement.id),
                    me, TechMeasurement.owner_key)
    files = {r[0]: r[1] for r in file_q.group_by(month).all()}
    places_q = _owned(db.query(month, func.count(func.distinct(tuple_(
        TechMeasurement.department, TechMeasurement.block, TechMeasurement.floor, TechMeasurement.camera)))),
        me, TechMeasurement.owner_key)
    places = {r[0]: r[1] for r in places_q.group_by(month).all()}
    return {"periods": [{"month": m, "count": counts[m], "off": off.get(m, 0), "open": opened.get(m, 0),
                         "with_files": files.get(m, 0), "cameras": places.get(m, 0)}
                        for m in sorted(counts, reverse=True)]}


# ── «Oylik hisobot» — one camera's month ───────────────────────────────────────

@router.get("/report")
def report(month: Optional[str] = None, department: str = "", block: str = "", floor: str = "",
           camera: str = "", db: Session = Depends(get_db),
           payload: dict = Depends(require_page(PAGE))):
    me = _me(db, payload)
    month = _month(month)
    start, end = tech.month_bounds(month)
    base = _owned(db.query(TechMeasurement), me, TechMeasurement.owner_key).filter(
        TechMeasurement.date >= start, TechMeasurement.date < end)
    places = sorted({(r[0], r[1], r[2], r[3]) for r in base.with_entities(
        TechMeasurement.department, TechMeasurement.block, TechMeasurement.floor,
        TechMeasurement.camera).distinct().all()})
    out = {"month": month, "slots": list(tech.SLOTS),
           "places": [{"department": p[0], "block": p[1], "floor": p[2], "camera": p[3]} for p in places],
           "days": None}
    if not (department and block and floor and camera):
        return out
    place = _place({"department": department, "block": block, "floor": floor, "camera": camera})
    rows = _apply_place(base, TechMeasurement, place).all()
    readings = _readings_out(db, rows, me)
    out["days"] = tech.report_grid(month, readings)
    out["place"] = place
    std, low, high = _standard_of(db, place)
    out["standard"], out["standard_low"], out["standard_high"] = _num(std), _num(low), _num(high)
    # A control time still ahead is not missing: the current month counts up
    # to the control time it is now.
    today, slot, _ = _now()
    expected = sum(1 for d in out["days"] for s in tech.SLOTS
                   if d["date"] < today.isoformat() or (d["date"] == today.isoformat() and s <= slot))
    out["counts"] = {"readings": len(readings), "off": sum(1 for r in readings if r["state"] == "off"),
                     "expected": expected}
    return out


# ── camera standards ──────────────────────────────────────────────────────────

class StandardIn(BaseModel):
    department: str = Field(..., max_length=32)
    block: str = Field(..., max_length=2)
    floor: str = Field(..., max_length=2)
    camera: str = Field(..., max_length=80)
    value: str = Field(..., max_length=12)
    version: Optional[int] = None


def _standard_out(s: TechCameraStandard) -> dict:
    return {"id": s.id, "department": s.department, "block": s.block, "floor": s.floor,
            "camera": s.camera, "value": _num(s.value), "version": s.version,
            "updated_at": _iso(s.updated_at), "updated_by": s.updated_by_name}


@router.get("/standards")
def list_standards(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """Every camera's standard, every place the journal has seen, and the
    cooling rooms the entry form picks from."""
    me = _me(db, payload)
    rows = (db.query(TechCameraStandard)
            .order_by(TechCameraStandard.department, TechCameraStandard.block,
                      TechCameraStandard.floor, TechCameraStandard.camera).all())
    seen = _owned(db.query(TechMeasurement.department, TechMeasurement.block, TechMeasurement.floor,
                           TechMeasurement.camera), me, TechMeasurement.owner_key).distinct().all()
    places = sorted({tuple(r) for r in seen} | {(s.department, s.block, s.floor, s.camera) for s in rows})
    # The cooling rooms with their ranges: the entry form PICKS a room from
    # them (2026-12-22, reversing 16 Dec's «the list stands alone») and shows
    # the range it is judged by. Not in `places`, which are the free-text ones.
    ranges = [{"department": r.department, "block": r.block, "floor": r.floor, "camera": r.camera,
               "number": r.number, "cell_code": r.cell_code, "low": _num(r.low), "high": _num(r.high)}
              for r in db.query(TechRoom).order_by(
                  TechRoom.block, TechRoom.floor, TechRoom.number.nulls_last(),
                  TechRoom.department, TechRoom.camera).all()]
    return {"standards": [_standard_out(s) for s in rows], "manager": me["manager"], "ranges": ranges,
            "places": [{"department": p[0], "block": p[1], "floor": p[2], "camera": p[3]} for p in places]}


@router.post("/standards")
def save_standard(body: StandardIn, db: Session = Depends(get_db),
                  payload: dict = Depends(require_page(PAGE))):
    """Give a camera its standard. A camera WITHOUT one may be given it by
    anybody holding the page; changing a standard is a manager's."""
    me = _me(db, payload)
    place = _place(body.model_dump())
    value = tech.temp(body.value)
    if value is None:
        _refuse(400, "bad_temp", field="value")
    s = db.query(TechCameraStandard).filter_by(**place).with_for_update().first()
    if s is not None:
        if not me["manager"]:
            _refuse(403, "manager_only")
        if body.version != s.version:
            _refuse(409, "stale")
        old = _num(s.value)
        s.value = value
        s.version += 1
        s.updated_by_key, s.updated_by_name = me["key"], me["name"]
        s.updated_at = live_overview.now_local()
        action = "technologists.standard.changed"
        changes = [("value", old, _num(value))]
    else:
        s = TechCameraStandard(**place, value=value, version=1, updated_by_key=me["key"],
                               updated_by_name=me["name"], updated_at=live_overview.now_local())
        db.add(s)
        action = "technologists.standard.set"
        changes = [("value", None, _num(value))]
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        _refuse(409, "stale")
    db.refresh(s)
    action_log.record(db, category="config", action=action, actor=payload, target_kind="tech_standard",
                      target_id=s.id, target_name=" · ".join(place.values()), changes=changes)
    return _standard_out(s)


@router.delete("/standards/{sid}")
def delete_standard(sid: int, db: Session = Depends(get_db),
                    payload: dict = Depends(require_page(PAGE))):
    me = _me(db, payload)
    if not me["manager"]:
        _refuse(403, "manager_only")
    s = db.query(TechCameraStandard).filter(TechCameraStandard.id == sid).first()
    if s is None:
        _refuse(404, "not_found")
    name = " · ".join((s.department, s.block, s.floor, s.camera))
    db.delete(s)
    db.commit()
    action_log.record(db, category="config", action="technologists.standard.deleted", actor=payload,
                      target_kind="tech_standard", target_id=sid, target_name=name)
    return {"ok": True}


# ── «Tuzatuvchi choralar» — problems and their corrective actions ─────────────

def _problem_out(db: Session, p: TechProblem, me: dict, actions: list, files: dict, events: list) -> dict:
    return {
        "id": p.id, "measurement_id": p.measurement_id, "record_version": p.record_version,
        "snapshot": p.snapshot, "kind": tech.kind(p.snapshot or {}), "status": p.status,
        "version": p.version, "opened_at": _iso(p.opened_at),
        "review": p.review, "reviewed_at": _iso(p.reviewed_at), "reviewed_by": p.reviewed_by_name,
        "actions": [{"id": a.id, "person": a.person, "description": a.description,
                     "created_at": _iso(a.created_at), "files": files.get(a.id, [])} for a in actions],
        "events": [{"kind": e.kind, "message": e.message, "by": e.actor_name, "at": _iso(e.at)}
                   for e in events],
        "can_act": p.status != "closed" and (me["manager"] or p.owner_key == me["key"]),
        "can_review": me["manager"],
    }


@router.get("/problems")
def list_problems(status: str = "active", month: Optional[str] = None,
                  department: Optional[str] = None, block: Optional[str] = None,
                  floor: Optional[str] = None, camera: Optional[str] = None,
                  id: Optional[int] = None, page: int = Query(1, ge=1, le=100000),
                  db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    me = _me(db, payload)
    q = _owned(db.query(TechProblem), me, TechProblem.owner_key)
    if id is not None:
        q = q.filter(TechProblem.id == id)
    else:
        if status == "active":
            q = q.filter(TechProblem.status != "closed")
        elif status in tech.STATUSES:
            q = q.filter(TechProblem.status == status)
        elif status != "all":
            _refuse(400, "bad_status")
        if month:
            start, end = tech.month_bounds(_month(month))
            snap_date = TechProblem.snapshot["date"].astext
            q = q.filter(snap_date >= start.isoformat(), snap_date < end.isoformat())
        for k, v in _place_filters(department, block, floor, camera).items():
            q = q.filter(TechProblem.snapshot[k].astext == v)
    counts = {s: n for s, n in _owned(db.query(TechProblem.status, func.count(TechProblem.id)), me,
                                      TechProblem.owner_key).group_by(TechProblem.status).all()}
    total = q.count()
    rows = (q.order_by(TechProblem.opened_at.desc(), TechProblem.id.desc())
            .offset((page - 1) * PROBLEM_PAGE).limit(PROBLEM_PAGE).all())
    pids = [p.id for p in rows]
    actions: dict = defaultdict(list)
    events: dict = defaultdict(list)
    files: dict = defaultdict(list)
    if pids:
        for a in db.query(TechAction).filter(TechAction.problem_id.in_(pids)).order_by(TechAction.id).all():
            actions[a.problem_id].append(a)
        aids = [a.id for lst in actions.values() for a in lst]
        if aids:
            for f in db.query(TechFile).filter(TechFile.action_id.in_(aids)).order_by(TechFile.id).all():
                files[f.action_id].append(_file_out(f))
        for e in (db.query(TechProblemEvent).filter(TechProblemEvent.problem_id.in_(pids))
                  .order_by(TechProblemEvent.at, TechProblemEvent.id).all()):
            events[e.problem_id].append(e)
    return {"problems": [_problem_out(db, p, me, actions.get(p.id, []), files, events.get(p.id, []))
                         for p in rows],
            "total": total, "page": page, "page_size": PROBLEM_PAGE,
            "counts": {s: counts.get(s, 0) for s in tech.STATUSES}}


def _problem_for(db: Session, pid: int, me: dict, version) -> TechProblem:
    p = db.query(TechProblem).filter(TechProblem.id == pid).with_for_update().first()
    if p is None or not (me["manager"] or p.owner_key == me["key"]):
        _refuse(404, "not_found")
    try:
        v = int(version)
    except (TypeError, ValueError):
        v = None
    if v != p.version:
        _refuse(409, "stale")
    return p


@router.post("/problems/{pid}/actions")
def add_action(pid: int, parsed: dict = Depends(appeal_body), db: Session = Depends(get_db),
               payload: dict = Depends(require_page(PAGE))):
    """Write what was done about a problem (with its photos) — the problem
    goes to the manager's check."""
    me = _me(db, payload)
    fields = parsed.get("fields") or {}
    p = _problem_for(db, pid, me, fields.get("version"))
    if p.status == "closed":
        _refuse(409, "closed")
    text = str(fields.get("description") or "").strip()
    if len(text) < 5 or len(text) > 1500:
        _refuse(400, "bad_description")
    stored = _store_files(list(parsed.get("files") or []))
    now = live_overview.now_local()
    a = TechAction(problem_id=p.id, author_key=me["key"], person=me["name"], description=text, created_at=now)
    db.add(a)
    db.flush()
    _add_files(db, stored, me, action_id=a.id)
    db.add(TechProblemEvent(problem_id=p.id, actor_name=me["name"], kind="submitted", message=text, at=now))
    p.status = "submitted"
    p.version += 1
    db.commit()
    return {"ok": True, "version": p.version}


class ReviewIn(BaseModel):
    operation: str
    comment: str = Field("", max_length=500)
    version: int


@router.post("/problems/{pid}/review")
def review_problem(pid: int, body: ReviewIn, db: Session = Depends(get_db),
                   payload: dict = Depends(require_page(PAGE))):
    """A manager closes a problem whose actions they checked, or opens it
    again — always with a comment."""
    me = _me(db, payload)
    if not me["manager"]:
        _refuse(403, "manager_only")
    p = _problem_for(db, pid, me, body.version)
    comment = body.comment.strip()
    if len(comment) < 3:
        _refuse(400, "bad_comment")
    if body.operation == "close":
        if p.status != "submitted":
            _refuse(409, "not_submitted")
        p.status, kind = "closed", "closed"
    elif body.operation == "reopen":
        if p.status == "open":
            _refuse(409, "already_open")
        p.status, kind = "open", "reopened"
    else:
        _refuse(400, "bad_operation")
    now = live_overview.now_local()
    p.review, p.reviewed_at, p.reviewed_by_name = comment, now, me["name"]
    p.version += 1
    db.add(TechProblemEvent(problem_id=p.id, actor_name=me["name"], kind=kind, message=comment, at=now))
    db.commit()
    return {"ok": True, "version": p.version, "status": p.status}


# ── «Tahlil» — the analysis (a manager's) ─────────────────────────────────────

@router.get("/analytics")
def analytics(month: Optional[str] = None, department: Optional[str] = None,
              block: Optional[str] = None, floor: Optional[str] = None,
              camera: Optional[str] = None, page: int = Query(1, ge=1, le=100000),
              db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    me = _me(db, payload)
    if not me["manager"]:
        _refuse(403, "manager_only")
    month = _month(month)
    filters = _place_filters(department, block, floor, camera)
    start, _ = tech.month_bounds(tech.month_shift(month, -5))
    _, end = tech.month_bounds(month)
    rows = (db.query(TechMeasurement.id, TechMeasurement.date, TechMeasurement.department,
                     TechMeasurement.block, TechMeasurement.floor, TechMeasurement.camera,
                     TechMeasurement.standard, TechMeasurement.standard_low,
                     TechMeasurement.standard_high)
            .filter(TechMeasurement.date >= start, TechMeasurement.date < end).all())
    probs: dict = defaultdict(list)
    ids = [r.id for r in rows]
    if ids:
        for p in (db.query(TechProblem.measurement_id, TechProblem.status, TechProblem.snapshot,
                           TechProblem.record_version)
                  .filter(TechProblem.measurement_id.in_(ids))
                  .order_by(TechProblem.record_version).all()):
            probs[p.measurement_id].append({"status": p.status, "snapshot": p.snapshot})
    incidents = [tech.incident({"date": r.date.isoformat(), "department": r.department, "block": r.block,
                                "floor": r.floor, "camera": r.camera, "standard": r.standard,
                                "standard_low": r.standard_low, "standard_high": r.standard_high},
                               probs.get(r.id, []))
                 for r in rows]
    out = tech.analyse(incidents, month, filters, page=page - 1)
    today, _, now = _now()
    out["current_month"] = month == today.strftime("%Y-%m")
    out["generated_at"] = now.isoformat()
    return out
