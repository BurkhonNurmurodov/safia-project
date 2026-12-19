"""«KRU auditlari» (/kru-audits) — the KRU department's audits on a page of
their own (services/kru_audits.py, docs/audits.md «KRU auditlari»).

Page key `kru-audits`: admins always, anybody else by a role tick or a
personal grant. It moved here from «Auditlar», which keeps the technical
audits; the grants that opened «Auditlar»' KRU tab were copied onto this key
once (`startup.kru_audits_grants`). «Yangilash» reads KRU's month from the
panel with the login on the «Audit paneli» card, like «Auditlar» does.

A brigadir (role `supervisor`, opened on 2026-12-19) reads ONLY their own
unit — every endpoint forces `unit` to `m:<their unit>` — and reads only:
«Yangilash» is refused, and so is «Tahlil» (`/analysis`, the same day) —
the register is theirs, the analysis is not. A brigadir granted the page at "all" (a personal or
position grant) and a page admin keep the whole plant, as before (`_own`).
"""
import threading
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.permissions import require_page
from app.routers.verifix import _who
from app.services import action_log, kru_audits as kru, panel_audits as pa, sd_panel
from app.services.verifix import TZ

router = APIRouter(prefix="/api/kru-audits", tags=["kru-audits"])
PAGE = "kru-audits"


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


def _filters(shift: Optional[int], unit: list[str], place: list[str], task: list[str], inspector: list[str],
             question: Optional[str], top: bool, photo: Optional[str], day: Optional[str]) -> dict:
    try:
        d = date.fromisoformat(day) if day else None
    except ValueError:
        raise HTTPException(status_code=400, detail="day is YYYY-MM-DD")
    return {"shift": shift if shift in (1, 2) else None,
            "unit": [u for u in unit if u and (u.startswith(("m:", "v:")) or u in kru.UNIT_KINDS)],
            "place": [p for p in place if p], "task": [t for t in task if t],
            "inspector": [i for i in inspector if i], "question": question or None, "top": top,
            "photo": photo if photo in ("yes", "no") else None, "day": d}


def _own(db: Session, who: dict) -> Optional[str]:
    """The unit key a viewer is held to, or None for the whole plant: a
    brigadir reads their own unit, unless the page is theirs at "all"."""
    from app.capabilities import page_admin, page_scope_is_all
    if (who or {}).get("role") != "supervisor" or not who.get("role_id"):
        return None
    if page_admin(db, who, PAGE) or page_scope_is_all(db, who, PAGE):
        return None
    return f"m:{who['role_id']}"


def _held(f: dict, own: Optional[str]) -> dict:
    return {**f, "unit": [own]} if own else f


def _f(shift: Optional[int] = None, unit: list[str] = Query(default=[]), place: list[str] = Query(default=[]),
       task: list[str] = Query(default=[]), inspector: list[str] = Query(default=[]),
       question: Optional[str] = None, top: bool = False, photo: Optional[str] = None,
       day: Optional[str] = None) -> dict:
    return _filters(shift, unit, place, task, inspector, question, top, photo, day)


@router.get("/meta")
def meta(date_from: Optional[str] = None, date_to: Optional[str] = None,
         db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    d1, d2 = _period(date_from, date_to)
    own = _own(db, who)
    return {**pa.configured(db), "coverage": kru.coverage(db, d1, d2), "facets": kru.facets(db, d1, d2, own),
            "first_day": pa.first_day(db, kru.KIND), "target": kru.TARGET, "own_unit": own}


@router.get("/rows")
def rows(date_from: Optional[str] = None, date_to: Optional[str] = None, f: dict = Depends(_f),
         q: str = "", sort: str = "day", dir: str = "desc", page: int = 1,
         size: int = Query(default=50, ge=10, le=200),
         db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    d1, d2 = _period(date_from, date_to)
    return kru.rows(db, d1, d2, _held(f, _own(db, who)), q=q[:200], sort=sort, desc=dir != "asc", page=page, size=size)


@router.get("/analysis")
def analysis(date_from: Optional[str] = None, date_to: Optional[str] = None, f: dict = Depends(_f),
             db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    if _own(db, who):                      # a brigadir reads the register only (2026-12-19)
        raise HTTPException(status_code=403, detail="A brigadir reads the register only")
    d1, d2 = _period(date_from, date_to)
    return kru.analysis(db, d1, d2, f)


@router.get("/photo/{path:path}")
def photo(path: str, s: Optional[int] = None, db: Session = Depends(get_db),
          _: dict = Depends(require_page(PAGE))):
    """One minus's photo through our server — «Auditlar»' door
    (`routers/audits.photo`) under this page's key: only a path some KRU
    section page linked, scaled to `s` up to PHOTO_SIDE."""
    p = "/" + path.lstrip("/")
    if not sd_panel.PHOTO_PATH.fullmatch(p) or not pa.photo_known(db, p):
        raise HTTPException(status_code=404, detail="No photo")
    db.rollback()  # hand the connection back for the network wait
    try:
        data, mime = pa.photo_bytes(p, pa.PHOTO_SIDE if s and s <= pa.PHOTO_SIDE else None)
    except sd_panel.PanelError:
        raise HTTPException(status_code=502, detail="The panel did not give the photo")
    return Response(content=data, media_type=mime,
                    headers={"Cache-Control": "private, max-age=31536000, immutable"})


class RefreshIn(BaseModel):
    date_from: Optional[str] = None
    date_to: Optional[str] = None


@router.post("/refresh")
def refresh(body: RefreshIn, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    if _own(db, who):
        raise HTTPException(status_code=403, detail="A brigadir reads this page only")
    d1, d2 = _period(body.date_from, body.date_to)
    months = pa.months_between(d1, d2)[-pa.MAX_MONTHS:]
    res = pa.refresh(db, [kru.KIND], months, actor=_who(who))
    if res.get("results"):  # the months just read get their photos too, off the request
        threading.Thread(target=pa.photos_job, name="audit-photos", daemon=True).start()
    action_log.enrich(target_kind="setting", target_id="panel_audits", target_name="KRU auditlari",
                      details=[("months", len(months)),
                               ("result", "ok" if res.get("ok") else res.get("code") or "partial")])
    return res
