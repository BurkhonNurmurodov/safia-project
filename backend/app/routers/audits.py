"""«Auditlar» (/audits) — the technical audits read from panel.safiabakery.uz
(services/panel_audits.py, docs/audits.md). KRU's audits moved to a page of
their own on 2026-12-16 — «KRU auditlari», routers/kru_audits.py.

Page key `audits`: admins always, anybody else by a role tick or a personal
grant on the Permissions tab. «Yangilash» reads the panel with the login stored
on the «Panel: audit minuslari» card; the login itself stays on that card.

«Jarimalar» (2026-11-30): a technologist's fines off a cell's month of the
technical audit (`audit_fines`, the arithmetic in services/tech_audit.py).
Giving one is `audits.fines`; changing anybody's at any time is
`page.admin.audits`. A holder of the first without the second sees the
technical kind only (`_rights`).
"""
import logging
import threading
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.capabilities import CAP_AUDIT_FINES, has_cap, page_admin
from app.database import get_db
from app.identity import photo_versions, profile_display_name, viewer_profile_key
from app.models import AuditFine
from app.permissions import require_page
from app.routers.verifix import _who
from app.services import action_log, panel_audits as pa, sd_panel, tech_audit
from app.services.turnover import cell_map, last_day, ranked, ym
from app.services.verifix import TZ

router = APIRouter(prefix="/api/audits", tags=["audits"])
log = logging.getLogger(__name__)


def _rights(db: Session, who: dict) -> dict:
    """What this viewer may do here. A fines writer who is no admin of the
    page is a technologist: the technical kind only, and the page lands on
    «Jarimalar» (the operator, 2026-11-30)."""
    admin = page_admin(db, who, "audits")
    write = admin or has_cap(db, who, CAP_AUDIT_FINES)
    # KRU left this page for its own, «KRU auditlari» (/kru-audits, 2026-12-16):
    # the technical audit is the one kind served here.
    return {"write": write, "admin": admin, "kinds": ["tech"]}


def _kind(kind: str, rights: dict) -> str:
    if kind not in pa.KINDS:
        raise HTTPException(status_code=400, detail="kind must be kru or tech")
    if kind not in rights["kinds"]:
        raise HTTPException(status_code=403, detail="kind not open to you")
    return kind


def _period(date_from: Optional[str], date_to: Optional[str]) -> tuple[date, date]:
    today = datetime.now(TZ).date()
    try:
        d2 = date.fromisoformat(date_to) if date_to else today
        d1 = date.fromisoformat(date_from) if date_from else pa.first_of(d2)
    except ValueError:
        raise HTTPException(status_code=400, detail="dates are YYYY-MM-DD")
    if d1 > d2:
        d1, d2 = d2, d1
    return max(d1, date(2015, 1, 1)), d2


def _filters(workshop: list[str], inspector: list[str], task: list[str],
             question: Optional[str], top: bool, photo: Optional[str] = None,
             shift: Optional[int] = None, manager: list[int] = (), cell: list[str] = ()) -> dict:
    return {"workshop": [w for w in workshop if w], "inspector": [i for i in inspector if i],
            "task": [t for t in task if t], "question": question or None, "top": top,
            "photo": photo if photo in ("yes", "no") else None,
            "shift": shift if shift in (1, 2) else None, "manager": list(manager), "cell": [c for c in cell if c]}


@router.get("/meta")
def meta(kind: str = "tech", date_from: Optional[str] = None, date_to: Optional[str] = None,
         db: Session = Depends(get_db), who: dict = Depends(require_page("audits"))):
    rights = _rights(db, who)
    # A kind this viewer may not see answers as the technical one, so the page
    # learns their `rights` and moves there instead of failing.
    k = _kind(kind if kind in rights["kinds"] else "tech", rights)
    d1, d2 = _period(date_from, date_to)
    return {**pa.configured(db), "coverage": pa.coverage(db, k, d1, d2), "facets": pa.facets(db, k, d1, d2),
            "first_day": pa.first_day(db, k), "rights": rights}


@router.get("/rows")
def rows(kind: str = "tech", date_from: Optional[str] = None, date_to: Optional[str] = None,
         workshop: list[str] = Query(default=[]), inspector: list[str] = Query(default=[]),
         task: list[str] = Query(default=[]), question: Optional[str] = None, top: bool = False,
         photo: Optional[str] = None, shift: Optional[int] = None, manager: list[int] = Query(default=[]),
         cell: list[str] = Query(default=[]), q: str = "", sort: str = "day", dir: str = "desc", page: int = 1,
         size: int = Query(default=50, ge=10, le=200),
         db: Session = Depends(get_db), who: dict = Depends(require_page("audits"))):
    k = _kind(kind, _rights(db, who))
    d1, d2 = _period(date_from, date_to)
    return pa.rows(db, k, d1, d2, _filters(workshop, inspector, task, question, top, photo, shift, manager, cell),
                   q=q[:200], sort=sort, desc=dir != "asc", page=page, size=size)


@router.get("/analysis")
def analysis(kind: str = "tech", date_from: Optional[str] = None, date_to: Optional[str] = None,
             workshop: list[str] = Query(default=[]), inspector: list[str] = Query(default=[]),
             task: list[str] = Query(default=[]), question: Optional[str] = None, top: bool = False,
             photo: Optional[str] = None, shift: Optional[int] = None, manager: list[int] = Query(default=[]),
             cell: list[str] = Query(default=[]),
             db: Session = Depends(get_db), who: dict = Depends(require_page("audits"))):
    k = _kind(kind, _rights(db, who))
    d1, d2 = _period(date_from, date_to)
    return pa.analysis(db, k, d1, d2, _filters(workshop, inspector, task, question, top, photo, shift, manager, cell))


@router.get("/photo/{path:path}")
def photo(path: str, s: Optional[int] = None, db: Session = Depends(get_db),
          _: dict = Depends(require_page("audits"))):
    """One audit photo, fetched from the panel — only a file some section
    page linked (`panel_audit_photos`), never any other address. ``s`` is the
    size the tile draws at: up to PHOTO_SIDE it is scaled down to that, else
    (or without it) the panel's own file. The URL is the panel's file name,
    which never changes content, so the browser keeps the answer
    (app/browser_cache.py)."""
    p = "/" + path.lstrip("/")
    if not sd_panel.PHOTO_PATH.fullmatch(p) or not pa.photo_known(db, p):
        raise HTTPException(status_code=404, detail="No photo")
    db.rollback()  # hand the connection back for the network wait
    try:
        data, mime = pa.photo_bytes(p, pa.PHOTO_SIDE if s and s <= pa.PHOTO_SIDE else None)
    except sd_panel.PanelError as e:
        log.info("audits: photo %s not given — %s %s", p, e.code, e.status or "")
        raise HTTPException(status_code=502, detail="The panel did not give the photo")
    return Response(content=data, media_type=mime,
                    headers={"Cache-Control": "private, max-age=31536000, immutable"})


class RefreshIn(BaseModel):
    kind: Optional[str] = None       # None = both
    date_from: Optional[str] = None
    date_to: Optional[str] = None


@router.post("/refresh")
def refresh(body: RefreshIn, db: Session = Depends(get_db), who: dict = Depends(require_page("audits"))):
    rights = _rights(db, who)
    kinds = [_kind(body.kind, rights)] if body.kind else list(rights["kinds"])
    d1, d2 = _period(body.date_from, body.date_to)
    # The newest months first: a press over «Barcha vaqt» reads the last six.
    months = pa.months_between(d1, d2)[-pa.MAX_MONTHS:]
    res = pa.refresh(db, kinds, months, actor=_who(who))
    if res.get("results"):  # the months just read get their photos too, off the request
        threading.Thread(target=pa.photos_job, name="audit-photos", daemon=True).start()
    action_log.enrich(target_kind="setting", target_id="panel_audits", target_name="Auditlar",
                      details=[("kinds", ",".join(kinds)), ("months", len(months)),
                               ("result", "ok" if res.get("ok") else res.get("code") or "partial")])
    return res


# ── «Jarimalar» — fines off a cell's month of the technical audit ─────────────

def _today() -> date:
    return datetime.now(TZ).date()


def _month_arg(raw: Optional[str]) -> date:
    try:
        y, mo = (raw or "").split("-")[:2]
        return date(int(y), int(mo), 1)
    except ValueError:
        raise HTTPException(status_code=400, detail="month is YYYY-MM")


def _month_view(db: Session, m: date) -> tuple[dict, dict]:
    """(source, the month after its fines — `tech_audit.aggregate`, unscoped)."""
    src, audits = tech_audit.read_month(db, m)
    cmap = cell_map(db, last_day(m))
    return src, tech_audit.aggregate(audits if src["ok"] else [], cmap, tech_audit.rule(db),
                                     fines=tech_audit.fines_of(db, m))


def _may_change(db: Session, who: dict, rights: dict, f: AuditFine, today: date) -> bool:
    if rights["admin"]:
        return tech_audit.fine_open(f.month, today, admin=True)
    return bool(rights["write"] and f.author_key and f.author_key == viewer_profile_key(db, who)
                and tech_audit.fine_open(f.month, today))


@router.get("/fines")
def fines(date_from: Optional[str] = None, date_to: Optional[str] = None,
          db: Session = Depends(get_db), who: dict = Depends(require_page("audits"))):
    """Every fine of the months the period touches, newest first — each with
    its cell's month: the panel's average, all its fines, the figure scored."""
    rights = _rights(db, who)
    d1, d2 = _period(date_from, date_to)
    today = _today()
    r = tech_audit.rule(db)
    out: list[dict] = []
    for m in pa.months_between(d1, d2)[-12:]:
        rows = db.query(AuditFine).filter(AuditFine.month == m).all()
        if not rows:
            continue
        src, agg = _month_view(db, m)
        by_id = {x["id"]: x for x in agg["ranking"]}
        for f in rows:
            x = by_id.get(f.cell_id) or {}
            out.append({
                "id": f.id, "month": ym(m), "cell_id": f.cell_id, "code": x.get("code") or f.code,
                "owner": x.get("owner"), "pct": f.pct, "reason": f.reason,
                "author": f.author_name, "author_key": f.author_key,
                "created_at": f.created_at.isoformat() if f.created_at else None,
                "read": src["ok"], "audits": x.get("audits", 0), "avg": x.get("avg"),
                "fine": x.get("fine", f.pct), "final": x.get("pct"), "score": x.get("score"),
                "base_score": tech_audit.score_of(x.get("avg"), r) if x else None,
                "can_edit": _may_change(db, who, rights, f, today),
            })
    out.sort(key=lambda f: (f["month"], f["id"]), reverse=True)
    photos = photo_versions(db, [f["author_key"] for f in out])
    for f in out:
        f["author_photo"] = photos.get(f["author_key"]) if f["author_key"] else None
    return {"rights": rights, "fines": out}


@router.get("/fines/cells")
def fine_cells(month: str, db: Session = Depends(get_db), who: dict = Depends(require_page("audits"))):
    """The form's month: every ranked cell, its audits, average and fines."""
    rights = _rights(db, who)
    m = _month_arg(month)
    src, agg = _month_view(db, m)
    per: dict[str, list] = defaultdict(list)
    for a in agg["audits"]:
        if a.get("key"):
            per[a["key"]].append({"date": a["date"], "rating": a["rating"]})
    cells = [{"id": x["id"], "key": x["key"], "code": x["code"], "owner": x["owner"], "brigadir": x["brigadir"],
              "audits": sorted(per.get(x["key"]) or [], key=lambda a: a["date"]), "avg": x["avg"],
              "fines": x["fines"]} for x in agg["ranking"]]
    cells.sort(key=lambda c: c["code"] or "")
    return {"month": ym(m), "read": src["ok"], "rule": tech_audit.rule(db), "cells": cells,
            "open": rights["write"] and tech_audit.fine_open(m, _today(), rights["admin"])}


class FineIn(BaseModel):
    cell_id: Optional[int] = None
    month: Optional[str] = None
    pct: int
    reason: str


def _checked(body: FineIn) -> tuple[int, str]:
    reason = (body.reason or "").strip()[:1000]
    if not reason:
        raise HTTPException(status_code=422, detail={"code": "reason"})
    if not 1 <= body.pct <= 100:
        raise HTTPException(status_code=422, detail={"code": "pct"})
    return body.pct, reason


def _logged(f: AuditFine, verb: str) -> None:
    action_log.enrich(target_kind="cell", target_id=str(f.cell_id), target_name=f.code or str(f.cell_id),
                      details=[("fine", verb), ("month", ym(f.month)), ("pct", f"-{f.pct}%"), ("reason", f.reason)])


@router.post("/fines")
def fine_add(body: FineIn, db: Session = Depends(get_db), who: dict = Depends(require_page("audits"))):
    rights = _rights(db, who)
    if not rights["write"]:
        raise HTTPException(status_code=403, detail={"code": "no_right"})
    m = _month_arg(body.month)
    if not tech_audit.fine_open(m, _today(), rights["admin"]):
        raise HTTPException(status_code=409, detail={"code": "closed"})
    pct, reason = _checked(body)
    cell = next((c for c in cell_map(db, last_day(m)).values() if c.get("id") == body.cell_id and ranked(c)), None)
    if cell is None:
        raise HTTPException(status_code=422, detail={"code": "cell"})
    key = viewer_profile_key(db, who)
    f = AuditFine(month=m, cell_id=cell["id"], code=cell.get("code"), pct=pct, reason=reason,
                  author_key=key, author_name=profile_display_name(db, key) or _who(who))
    db.add(f)
    db.commit()
    _logged(f, "add")
    return {"ok": True, "id": f.id}


@router.put("/fines/{fine_id}")
def fine_edit(fine_id: int, body: FineIn, db: Session = Depends(get_db),
              who: dict = Depends(require_page("audits"))):
    f = db.query(AuditFine).filter(AuditFine.id == fine_id).first()
    if f is None:
        raise HTTPException(status_code=404, detail={"code": "gone"})
    if not _may_change(db, who, _rights(db, who), f, _today()):
        raise HTTPException(status_code=403, detail={"code": "locked"})
    f.pct, f.reason = _checked(body)
    f.updated_at = datetime.now(TZ)
    db.commit()
    _logged(f, "edit")
    return {"ok": True}


@router.delete("/fines/{fine_id}")
def fine_delete(fine_id: int, db: Session = Depends(get_db), who: dict = Depends(require_page("audits"))):
    f = db.query(AuditFine).filter(AuditFine.id == fine_id).first()
    if f is None:
        raise HTTPException(status_code=404, detail={"code": "gone"})
    if not _may_change(db, who, _rights(db, who), f, _today()):
        raise HTTPException(status_code=403, detail={"code": "locked"})
    _logged(f, "delete")
    db.delete(f)
    db.commit()
    return {"ok": True}
