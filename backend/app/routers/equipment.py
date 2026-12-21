"""«Uskunalar» — the equipment register (/equipment, an app of «Avtomatizatsiya»).

Page key `equipment` on every route (`require_page`): admins always, anybody
else only through a personal grant (no role holds it by default). A plain table the operator edits by
hand — add, change, delete — seeded once from the workbook
(startup.seed_equipment). Every write lands in the action register.

«Mas'ul shaxs» is PICKED from the Verifix directory (2026-11-20): the body
carries `responsible_id`, and the name stored beside it is the directory's,
never the client's. A row typed by hand before keeps its text with no id.

«Mas'ul shaxs» is PER SHIFT since 2026-12-09 — `responsible` / `responsible_id`
are 1-smena's, `responsible2` / `responsible2_id` 2-smena's — and each shift's
three round windows of «Uskunalar tozaligi» are `times1` / `times2`
(«08:00-10:00, 12:00-14:00, 16:00-18:00», "" = none; checked against the shift's
hours by `equipment_clean_day.check_times`). A body from a tab before them
leaves them as they stand.

The Automation Specialists (`equipment.setup`) open the register too
(2026-12-16, evening — the operator: «Let Automation Specialists edit round
times too», on «Raund vaqtlari» AND here): a caller who holds the page ONLY
through that grant reads every row and changes nothing but a machine's round
times (`_times_only`) — no add, no delete, no other field, no people search.

A row whose «Mas'ul yacheyka» names a platform cell is LINKED to it
(2026-12-02, `services/equipment_cells.py`): every answer carries that cell's
brigadir and leader as the platform names them today (`DERIVED`), and the page
prints those instead of the typed ones.

«Excel» (2026-12-19, `POST /export.xlsx`): the table as the reader sees it —
the columns the picker shows in their order, every row the search and the
filters leave in the sort's order (not one page) — laid out by
`services/table_mirror.py`. The page sends the cells as it prints them,
because two of its columns are printed only by the browser: a person's name
through the reader's name overrides and the bo'lim line in their language.
Read-only, so every holder of the page may export, a round-times-only caller
included.

«Tarix» (2026-12-21, `GET /history`): the register's own history — the
«equipment.created / updated / deleted» rows of the action register
(`action_logs`), whoever wrote them: this page, «Uskunalar tozaligi»'s
«Raund vaqtlari» (`PUT /api/equipment-clean/times`, one row per machine) and
the one-shot fills (`equipment_people_fill`). Read-only, every holder of the
page. Filtered and paged in SQL; a machine is narrowed by its id, so a deleted
one still shows its history by the name the rows kept.
"""
from __future__ import annotations

from datetime import date as date_t, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ActionLog, Cell, Equipment
from app.permissions import require_page
from app.services import action_log, equipment_cells, equipment_clean_day, people, table_mirror
from app.xlsx_delivery import deliver_xlsx

router = APIRouter(prefix="/api/admin/equipment", tags=["equipment"])

STATUSES = ("", "a", "b", "c")


class EquipmentIn(BaseModel):
    name_real: str = Field("", max_length=200)
    name_doc: str = Field("", max_length=200)
    serial: str = Field("", max_length=100)
    status: str = Field("", max_length=1)
    inv_code: str = Field("", max_length=50)
    department: str = Field("", max_length=120)
    brigadir: str = Field("", max_length=120)
    leader: str = Field("", max_length=120)
    cell_code: str = Field("", max_length=40)
    responsible: str = Field("", max_length=120)
    responsible_id: str = Field("", max_length=64)   # Verifix employee_id; "" = none / typed by hand
    responsible2: str = Field("", max_length=120)     # 2-smena's «Mas'ul shaxs» (2026-12-09)
    responsible2_id: str = Field("", max_length=64)
    times1: str = Field("", max_length=200)           # 1-smena's round windows
    times2: str = Field("", max_length=200)           # 2-smena's

    @field_validator("*", mode="before")
    @classmethod
    def _clean(cls, v):
        return " ".join(str(v).split()) if v is not None else ""

    @field_validator("status")
    @classmethod
    def _status(cls, v: str) -> str:
        v = v.lower()
        if v not in STATUSES:
            raise ValueError("status must be a, b or c")
        return v


FIELDS = tuple(EquipmentIn.model_fields)
# Columns a tab from before 2026-12-09 does not send: kept as they stand when absent.
LATER = ("responsible2", "responsible2_id", "times1", "times2")
# Read off the linked cell, never stored: its brigadir and leader today (None
# when the row is not linked, or the cell has nobody in that place).
DERIVED = ("cell_brigadir", "cell_leader", "cell_department")


def _out(e: Equipment, by_code: dict) -> dict:
    d = {k: getattr(e, k) for k in FIELDS}
    d["id"] = e.id
    d.update(equipment_cells.live(e.cell_code, by_code))
    return d


def _times_only(db: Session, caller: dict) -> bool:
    """Does the caller open the register only through «Uskunalar tozaligi —
    Sozlash»? Then they edit a machine's round times and nothing else. The
    same decision `require_page` makes, with that one grant left out."""
    from app.capabilities import CAP_EQUIPMENT_SETUP, caller_denied_pages, capability_pages
    from app.permissions import get_page_access, role_can_access
    return not role_can_access(caller.get("role"), ["equipment"], get_page_access(db),
                               capability_pages(db, caller, skip=(CAP_EQUIPMENT_SETUP,)),
                               caller_denied_pages(db, caller))


def _whole(db: Session, caller: dict) -> None:
    if _times_only(db, caller):
        raise HTTPException(status_code=403, detail="Round times only")


def _need_name(b: EquipmentIn) -> None:
    if not (b.name_real or b.name_doc):
        raise HTTPException(status_code=422, detail="Name is required")


def _title(e: Equipment) -> str:
    return e.name_real or e.name_doc or f"#{e.id}"


def _person_name(db: Session, eid: str) -> str:
    """The directory's name for a picked person — 422 for an id it does not know."""
    p = people.directory(db)["by_id"].get(eid)
    if not p:
        raise HTTPException(status_code=422, detail="Unknown person")
    return " ".join(str(p["name"] or "").split())[:120]


def _responsible(db: Session, body: EquipmentIn, data: dict, e: Optional[Equipment] = None) -> None:
    """Settle both shifts' «Mas'ul shaxs» and round windows in `data` before it
    is written.
    - A column of :data:`LATER` absent from the body (a tab from before): the
      stored value stays.
    - No `responsible_id` in the body (a tab from before the picker): the stored
      person stays while the text is unchanged; new text is a hand-typed name.
    - The id the row already holds: the stored name stays (no directory read,
      so the row stays editable while the directory is being re-read).
    - A new id: the name is the directory's.
    - Round windows: canonical, or 422 `times_<why>` naming the shift."""
    for k in LATER:
        if k not in body.model_fields_set:
            data[k] = getattr(e, k) if e is not None else ""
    for name_k, id_k in (("responsible", "responsible_id"), ("responsible2", "responsible2_id")):
        rid = data[id_k]
        if id_k not in body.model_fields_set and id_k == "responsible_id":
            data[id_k] = getattr(e, id_k) if e is not None and data[name_k] == getattr(e, name_k) else ""
        elif rid and e is not None and rid == getattr(e, id_k):
            data[name_k] = getattr(e, name_k)
        elif rid:
            data[name_k] = _person_name(db, rid)
        elif id_k == "responsible2_id":
            data[name_k] = ""          # 2-smena is picked, never typed
    starts = equipment_clean_day.shift_starts(db)
    for shift, k in ((1, "times1"), (2, "times2")):
        try:
            data[k] = equipment_clean_day.check_times(data[k], starts.get(shift, 480))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"code": f"times_{exc}", "shift": shift})


@router.get("")
def list_equipment(db: Session = Depends(get_db), caller: dict = Depends(require_page("equipment"))):
    rows = db.query(Equipment).order_by(Equipment.id).all()
    by_code = equipment_cells.cells(db)
    # The form's «Mas'ul yacheyka» picker: every active cell's code.
    cells = sorted(c for (c,) in db.query(Cell.verifix_code)
                   .filter(Cell.archived_at.is_(None), Cell.verifix_code.isnot(None)) if c)
    return {"rows": [_out(e, by_code) for e in rows], "cells": cells,
            # what the caller may change: everything, or a machine's round times only
            "edit": "times" if _times_only(db, caller) else "all",
            # the round windows a machine with none of its own follows (2026-12-16)
            "round_defaults": {str(s): equipment_clean_day.DEFAULT_TIMES.get(s, "")
                               for s in equipment_clean_day.SHIFTS}}


@router.get("/people")
def search_people(q: str = Query(default=""), limit: int = Query(default=30, ge=1, le=60),
                  db: Session = Depends(get_db), caller: dict = Depends(require_page("equipment"))):
    """The «Mas'ul shaxs» picker: current Verifix workers matching `q` (≥ 2
    letters; fewer answers only the directory's size). Name, job and place —
    what the dropdown prints, nothing more."""
    _whole(db, caller)
    hits, more = people.search_current(db, q, limit)
    return {
        "rows": [{"employee_id": r["employee_id"], "name": r["name"], "job": r["job"],
                  "unit": r["unit"], "code": r["code"]} for r in hits],
        "more": more,
        "directory": people.directory_state(db),
    }


# ── «Tarix»: the register's history (2026-12-21) ─────────────────────────────
TASHKENT = timezone(timedelta(hours=5))
# The three action keys every writer of a machine uses (this router, the
# round-times bulk set, the one-shot fills) — the history is these and only
# these, never the middleware's thin row for the same request.
HISTORY_ACTIONS = {"created": "equipment.created", "updated": "equipment.updated",
                   "deleted": "equipment.deleted"}
PERSON_IDS = ("responsible_id", "responsible2_id")


def _day(s: Optional[str]) -> Optional[date_t]:
    if not s:
        return None
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid date: {s}")


def _like(q: str) -> str:
    return "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def history_query(db: Session, *, date_from: Optional[str] = None, date_to: Optional[str] = None,
                  q: str = "", kind: str = "", eid: Optional[int] = None):
    """The filtered history rows, unordered — the list and its count share it.
    The period is read in Tashkent wall-clock days (the Jurnal's rule)."""
    qry = db.query(ActionLog).filter(ActionLog.action.in_(tuple(HISTORY_ACTIONS.values())),
                                     ActionLog.target_kind == "equipment",
                                     ActionLog.outcome == "done")
    if kind:
        if kind not in HISTORY_ACTIONS:
            raise HTTPException(status_code=400, detail="kind must be created, updated or deleted")
        qry = qry.filter(ActionLog.action == HISTORY_ACTIONS[kind])
    if eid is not None:
        qry = qry.filter(ActionLog.target_id == str(eid))
    d_from, d_to = _day(date_from), _day(date_to)
    if d_from and d_to and d_from > d_to:
        raise HTTPException(status_code=400, detail="from is after to")
    if d_from:
        qry = qry.filter(ActionLog.created_at >= datetime.combine(d_from, datetime.min.time(), tzinfo=TASHKENT))
    if d_to:
        qry = qry.filter(ActionLog.created_at < datetime.combine(d_to + timedelta(days=1), datetime.min.time(), tzinfo=TASHKENT))
    q = " ".join((q or "").split())
    if q:
        pat = _like(q)
        # a machine is found by the name the row kept, by its INV / serial / names
        # today (a subquery — never a literal list), by who did it, and by any
        # value its changes carry (a person's name, an old INV).
        now_match = select(cast(Equipment.id, String)).where(or_(
            Equipment.inv_code.ilike(pat), Equipment.serial.ilike(pat),
            Equipment.name_real.ilike(pat), Equipment.name_doc.ilike(pat)))
        qry = qry.filter(or_(ActionLog.target_name.ilike(pat), ActionLog.actor_name.ilike(pat),
                             cast(ActionLog.changes, String).ilike(pat),
                             ActionLog.target_id.in_(now_match)))
    return qry


def _history_row(r: ActionLog, live: dict) -> dict:
    at = r.created_at.astimezone(TASHKENT) if r.created_at else None
    e = live.get(r.target_id)
    return {
        "id": r.id,
        "at": at.isoformat() if at else None,
        "kind": next((k for k, v in HISTORY_ACTIONS.items() if v == r.action), "updated"),
        "actor": r.actor_name,
        "actor_role": r.actor_role,
        "actor_key": r.actor_profile_key,
        "source": r.source,
        "machine_id": int(r.target_id) if (r.target_id or "").isdigit() else None,
        # the name the row kept (a deleted machine has no other); today's beside it
        "machine": r.target_name,
        "machine_now": _title(e) if e is not None else None,
        "inv": e.inv_code if e is not None else None,
        "exists": e is not None,
        "changes": [{"f": f, "old": o, "new": n} for f, o, n in (r.changes or [])],
        "reason": r.reason,
    }


@router.get("/history")
def equipment_history(
    date_from: Optional[str] = Query(default=None), date_to: Optional[str] = Query(default=None),
    q: str = Query(default="", max_length=100), kind: str = Query(default=""),
    eid: Optional[int] = Query(default=None), page: int = Query(default=1, ge=1),
    size: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db), caller: dict = Depends(require_page("equipment")),
):
    """«Tarix»: what changed in the register, newest first, one page. Every
    holder of the page reads it (an Automation Specialist too). `names` maps
    each Verifix id the page's changes carry to the directory's name."""
    base = history_query(db, date_from=date_from, date_to=date_to, q=q, kind=kind, eid=eid)
    total = base.count()
    rows = (base.order_by(ActionLog.created_at.desc(), ActionLog.id.desc())
            .offset((page - 1) * size).limit(size).all())
    ids = {int(r.target_id) for r in rows if (r.target_id or "").isdigit()}
    if eid is not None:
        ids.add(eid)
    live = {str(e.id): e for e in db.query(Equipment).filter(Equipment.id.in_(ids))} if ids else {}
    vids = {str(v) for r in rows for f, o, n in (r.changes or []) if f in PERSON_IDS for v in (o, n) if v}
    names = {}
    if vids:
        by_id = people.directory(db)["by_id"]
        names = {v: by_id[v]["name"] for v in vids if v in by_id}
    machine = None
    if eid is not None:
        e = live.get(str(eid))
        last = (db.query(ActionLog.target_name)
                .filter(ActionLog.action.in_(tuple(HISTORY_ACTIONS.values())),
                        ActionLog.target_kind == "equipment", ActionLog.target_id == str(eid))
                .order_by(ActionLog.created_at.desc()).limit(1).scalar())
        machine = {"id": eid, "name": _title(e) if e is not None else (last or f"#{eid}"), "exists": e is not None}
    return {"rows": [_history_row(r, live) for r in rows], "total": total, "page": page, "size": size,
            "names": names, "machine": machine}


class ExportIn(BaseModel):
    """The table as the page prints it — `services/table_mirror.py`'s spec:
    the banner, the scope lines under it, the visible columns in their order
    and one list of cells per row."""
    title: str = Field("", max_length=200)
    lines: list[str] = Field(default_factory=list)
    cols: list[dict] = Field(default_factory=list)
    rows: list[list] = Field(default_factory=list)


@router.post("/export.xlsx")
def export_equipment(request: Request, body: ExportIn, caller: dict = Depends(require_page("equipment"))):
    """«Excel»: the register as it stands on the screen, every row the filters
    leave. A download in a browser, a bot message inside Telegram
    (`xlsx_delivery`)."""
    spec = body.model_dump()
    why = table_mirror.validate(spec)
    if why:
        raise HTTPException(status_code=400, detail=why)
    data = table_mirror.build(spec).getvalue()
    day = datetime.now(timezone(timedelta(hours=5))).date().isoformat()   # the plant's wall clock
    fname = f"uskunalar_{day}.xlsx"
    action_log.enrich(target_kind="report", target_id=fname, target_name=(body.title or "")[:200] or None,
                      details=[("file", fname), ("rows", len(body.rows)), ("columns", len(body.cols)),
                               ("size", len(data))])
    return deliver_xlsx(request, caller, fname, data, f"📊 {body.title}".strip())


@router.post("")
def create_equipment(body: EquipmentIn, db: Session = Depends(get_db), admin: dict = Depends(require_page("equipment"))):
    _whole(db, admin)
    _need_name(body)
    data = body.model_dump()
    _responsible(db, body, data)
    e = Equipment(**data)
    db.add(e)
    db.commit()
    db.refresh(e)
    equipment_clean_day.tie_people(db, [e.responsible_id, e.responsible2_id])   # the people named, on their profiles
    equipment_clean_day.forget()   # «Mas'ul shaxs» opens /equipment-clean
    action_log.record(db, category="config", action="equipment.created", actor=admin,
                      target_kind="equipment", target_id=e.id, target_name=_title(e))
    return _out(e, equipment_cells.cells(db))


@router.put("/{eid}")
def update_equipment(eid: int, body: EquipmentIn, db: Session = Depends(get_db), admin: dict = Depends(require_page("equipment"))):
    e = db.get(Equipment, eid)
    if not e:
        raise HTTPException(status_code=404, detail="Not found")
    if _times_only(db, admin):
        # an Automation Specialist: the round times, every other field as it stands
        data = {k: getattr(e, k) for k in FIELDS}
        for k in ("times1", "times2"):
            if k in body.model_fields_set:
                data[k] = getattr(body, k)
        starts = equipment_clean_day.shift_starts(db)
        for shift, k in ((1, "times1"), (2, "times2")):
            try:
                data[k] = equipment_clean_day.check_times(data[k], starts.get(shift, 480))
            except ValueError as exc:
                raise HTTPException(status_code=422, detail={"code": f"times_{exc}", "shift": shift})
    else:
        _need_name(body)
        data = body.model_dump()
        _responsible(db, body, data, e)
    changes = []
    for k, v in data.items():
        old = getattr(e, k)
        if old != v:
            changes.append((k, old, v))
            setattr(e, k, v)
    # «Uskunalar tozaligi» (2026-12-16): which slots owe — a new person starts afresh
    moved = {"responsible_id": 1, "responsible2_id": 2}
    equipment_clean_day.sync_ready(e, reset=[moved[k] for k, _, _ in changes if k in moved])
    db.commit()
    db.refresh(e)
    if any(k in ("responsible_id", "responsible2_id") for k, _, _ in changes):
        equipment_clean_day.tie_people(db, [e.responsible_id, e.responsible2_id])   # the people named, on their profiles
    equipment_clean_day.forget()   # «Mas'ul shaxs» opens /equipment-clean
    if changes:
        action_log.record(db, category="config", action="equipment.updated", actor=admin,
                          target_kind="equipment", target_id=e.id, target_name=_title(e), changes=changes)
    return _out(e, equipment_cells.cells(db))


@router.delete("/{eid}")
def delete_equipment(eid: int, db: Session = Depends(get_db), admin: dict = Depends(require_page("equipment"))):
    _whole(db, admin)
    e = db.get(Equipment, eid)
    if not e:
        raise HTTPException(status_code=404, detail="Not found")
    name = _title(e)
    db.delete(e)
    db.commit()
    equipment_clean_day.forget()   # «Mas'ul shaxs» opens /equipment-clean
    action_log.record(db, category="config", action="equipment.deleted", actor=admin,
                      target_kind="equipment", target_id=eid, target_name=name)
    return {"ok": True}
