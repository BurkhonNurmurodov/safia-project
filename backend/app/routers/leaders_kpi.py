"""`/api/leaders-kpi` — «Liderlar KPI» (`/leaders-kpi`): the leaders' five
KPIs on one page, as a leaderboard, month by month.

Page key ``leaders-kpi`` — open to the four production roles from 2026-11-30:
a leader reads only their own results (`GET /me`, «Mening KPI»), a brigadir
the board locked to their unit, the managers every cell
(`leaders_kpi.viewer`). ONE read serves every tab (the board,
each KPI's own month payload, the rules); the register of concerns is paged
from `/api/worker-concerns/list` and the turnover reasons stay on
`/api/turnover/exclusions` — both re-gated on this page key. `services/leaders_kpi.py` is THE rule;
this module only parses, scopes, keeps and delivers.

The board is KEPT between requests (2026-10-24, `services/kept_answer.py`, the
/api/heatmap keep): one build is every KPI of the month, and the page used to ask for it every 4 s for as long as a Verifix read ran. Keyed by
everything the answer depends on: the month, the plant's date, the scope
(plant · shift · brigadirs) and the state of the two Verifix reads, so a read
that starts or finishes is a new key and is never answered from before it —
and never the viewer (2026-11-30: one board for everybody, cut after). An
admin who changed something since the kept answer was built gets a new one.

«Qayta hisoblash» (2026-11-11, `services/kpi_recalc.py`): `POST /recalc` (the
page's one button) and `POST /recalc/auto` (the page itself, every time it
opens) bring every source up to date — the Quality register, the Verifix
directory, the Verifix HR journals — and `GET /recalc` is what the page polls
meanwhile. The page's own run is everyone's; the button is an admin's
(2026-11-30 — it re-takes a closed month's frozen figures). The doors of the buttons it replaced
(`/api/turnover/read|close|reopen|compute`, `/api/category-compliance/read`,
`/api/foreign-objects/refresh`) were removed on 2026-11-16.
"""
from __future__ import annotations

from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.capabilities import require_page_admin
from app.identity import viewer_leader_profile_ids
from app.permissions import require_page
from app.services import action_log, category_compliance as cc, category_hr, kpi_recalc, leaders_kpi, tech_audit, turnover
from app.services.kept_answer import KeptAnswers
from app.services.leaders_kpi_export import build_leaders_kpi_workbook
from app.xlsx_delivery import deliver_file
from app.services.factory_scope import plants_query, PlantsField

router = APIRouter(prefix="/api/leaders-kpi", tags=["leaders-kpi"])

PAGE = "leaders-kpi"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _month(raw: Optional[str], view: Optional[dict] = None):
    if raw in (None, ""):
        return leaders_kpi.default_month()
    m = turnover.parse_month(raw)
    if m is None:
        raise HTTPException(status_code=400, detail={"code": "bad_month", "message": "month must be YYYY-MM"})
    # «No previous months» for everyone but an admin (2026-11-30).
    if view is not None and not view["admin"] and m < leaders_kpi.VIEW_FROM:
        raise HTTPException(status_code=400, detail={
            "code": "before_view_from", "message": f"the first month is {turnover.ym(leaders_kpi.VIEW_FROM)}"})
    return m


def _ids(raw: Optional[str]) -> set[int]:
    out: set[int] = set()
    for part in (raw or "").split(","):
        part = part.strip()
        if part.isdigit():
            out.add(int(part))
    return out


def _scope(factory: Optional[int], shift: Optional[int], managers) -> dict:
    ids = _ids(managers) if isinstance(managers, str) or managers is None else {int(x) for x in managers}
    return {"factory": factory, "shift": shift if shift in (1, 2) else None, "managers": ids}


def _forced(scope: dict, view: dict) -> dict:
    """The scope a viewer is answered for: a plant-bound top-manager's plant
    and a brigadir's own unit win over whatever the request named."""
    scope = dict(scope)
    if view["factory"] is not None:
        scope["factory"] = view["factory"]
    if view["kind"] == "unit":
        scope["managers"] = {view["unit"]} if view["unit"] else {-1}
    return scope


# Served as built for 60 s, then up to 5 min while one new build runs behind
# it; a viewer who wrote since never gets an older answer (`writer_waits`).
# One answer per month and scope for every viewer (2026-11-30): the whole
# board, and a brigadir's unit each — hence the room for more keys.
_KEPT = KeptAnswers("leaders-kpi", ttl=60, stale=300, max_keys=96, writer_waits=True)


def _read_stamp(db: Session, row, stale_after, key: int, now) -> Optional[tuple]:
    """The last Verifix read, as the board's `read` half sees it: which read,
    whether it finished, whether it still counts as running."""
    if row is None:
        return None
    running = turnover.read_alive(db, row, stale_after, key, now)
    return (row.id, row.finished_at.isoformat() if row.finished_at else None, running)


def _board_key(db: Session, m, scope: dict) -> tuple:
    # Nothing in the build reads the viewer (2026-11-30): the month, the
    # plant's date, the scope and the two Verifix reads' state are the key.
    managers = sorted(scope.get("managers") or [])
    now = turnover.now_aware()
    return (turnover.ym(m), turnover.local(now).date().isoformat(),
            scope.get("factory"), scope.get("shift"), tuple(managers),
            _read_stamp(db, turnover.last_read(db), turnover.READ_STALE, turnover.READ_LOCK, now),
            _read_stamp(db, cc.last_read(db), cc.READ_STALE, cc.READ_LOCK, now),
            tech_audit.fines_stamp(db, m), category_hr.stamp(db, m))


def _kept(db: Session, payload: dict, view: dict, m, scope: dict, full: Optional[dict] = None) -> dict:
    # Only an admin's own buttons write what this page shows, so only an
    # admin waits for a build newer than their last write: a leader who just
    # filed a checklist would otherwise rebuild the whole board on every open.
    who = payload if view["admin"] else {}
    return _KEPT.get(db, who, _board_key(db, m, scope),
                     lambda s: leaders_kpi.board(s, m, scope, full=full))


def _full(db: Session, payload: dict, view: dict, m) -> dict:
    """The whole board of month `m`, uncut — every plant, every cell."""
    return _kept(db, payload, view, m, {"factory": None, "shift": None, "managers": set()})


def whole_board(db: Session, m) -> dict:
    """The whole board of month `m`, uncut, kept under the very key the page
    keeps it by (`_full`'s), so the page and a reader outside it share one
    build — «Hisobotlar»' «Liderlar KPI — o'rtacha ball» (2026-12-03). Waits
    for nobody's write: that reader keeps its own months and rebuilds them."""
    whole = {"factory": None, "shift": None, "managers": set()}
    return _KEPT.get(db, {}, _board_key(db, m, whole), lambda s: leaders_kpi.board(s, m, whole))


def _board_for(db: Session, payload: dict, view: dict, m, scope: dict) -> dict:
    """The board as this viewer may see it: their scope's rows, placed on the
    whole board, cut (`leaders_kpi.cut`)."""
    scope = _forced(scope, view)
    full = _full(db, payload, view, m)
    out = full
    if full.get("state") not in ("before", "future") and leaders_kpi._scoped(scope):
        out = _kept(db, payload, view, m, scope, full=full)
    return leaders_kpi.cut(out, view)


def _not_own(view: dict) -> None:
    if view["kind"] == "own":
        raise HTTPException(status_code=403, detail={"code": "own_view", "message": "a leader sees /api/leaders-kpi/me"})


@router.get("")
def month(
    month: Optional[str] = Query(None),
    factory=Depends(plants_query),
    shift: Optional[int] = Query(None),
    managers: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """The leaderboard and every tab's month, within the scope — one request.
    A brigadir is answered for their own unit; a leader reads `/me`."""
    view = leaders_kpi.viewer(db, payload)
    _not_own(view)
    m = _month(month, view)
    return _board_for(db, payload, view, m, _scope(factory, shift, managers))


@router.get("/me")
def mine(
    month: Optional[str] = Query(None),
    cell: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """«Mening KPI» — a leader's own results (their OWNED cells), or, for a
    viewer who sees the board, one `cell` exactly as its leader sees it."""
    view = leaders_kpi.viewer(db, payload)
    m = _month(month, view)
    full = _full(db, payload, view, m)
    rows = full.get("rows") or []
    if view["kind"] == "own":
        ids = set(viewer_leader_profile_ids(db, payload))
        keys = {r["key"] for r in rows if r.get("owner_id") in ids}
        if cell:
            keys &= {cell}
    else:
        if not cell:
            raise HTTPException(status_code=400, detail={"code": "no_cell", "message": "name the cell"})
        seen = _forced({"factory": None, "shift": None, "managers": set()}, view)
        keys = {r["key"] for r in rows if r["key"] == cell and leaders_kpi._scope_ok(r, seen)}
        if not keys and full.get("state") not in ("before", "future"):
            raise HTTPException(status_code=404, detail={"code": "no_cell", "message": "no such cell on the board"})
    prev = None
    pm = turnover.month_start(m - timedelta(days=1))
    if keys and pm >= leaders_kpi.VIEW_FROM:
        prev = _full(db, payload, view, pm)
    return leaders_kpi.mine(full, keys, prev)


class RecalcIn(BaseModel):
    month: Optional[str] = None


def _who(payload: dict) -> str:
    return (payload.get("full_name") or payload.get("sub") or "viewer")[:120]


def _recalc(db: Session, payload: dict, body: RecalcIn, auto: bool) -> dict:
    m = _month(body.month, leaders_kpi.viewer(db, payload))
    return kpi_recalc.start(db, month=m, by=_who(payload), auto=auto, on_done=_KEPT.forget)


@router.get("/recalc")
def recalc_status(db: Session = Depends(get_db), _: dict = Depends(require_page(PAGE))):
    """Is anything bringing the sources up to date, and how did the last run end."""
    return kpi_recalc.status(db)


@router.post("/recalc")
def recalc(body: RecalcIn, db: Session = Depends(get_db), payload: dict = Depends(require_page_admin("leaders-kpi"))):
    """«Qayta hisoblash»: fetch every source again and recompute. Returns at
    once; the page keeps the old figures until `GET /recalc` says it is done."""
    out = _recalc(db, payload, body, auto=False)
    ym = turnover.ym(_month(body.month))
    action_log.enrich(target_kind="month", target_id=ym, target_name=ym,
                      details=[("started", out.get("started")), ("reason", out.get("reason") or "—")])
    return out


@router.post("/recalc/auto")
def recalc_auto(body: RecalcIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The same run, started by the page itself when it opens — skipped when
    one is under way or every source read well in the last few minutes. Not in
    the «Jurnal» (`action_log._SKIP`): it happens on every open."""
    return _recalc(db, payload, body, auto=True)


class ExportIn(BaseModel):
    month: str
    factory: PlantsField = None
    shift: Optional[int] = None
    managers: list[int] = []
    lang: str = "uz"
    title: str = ""
    subtitle: str = ""
    filename: str = ""
    caption: str = ""
    labels: dict = {}
    meta: list[dict] = []
    # The board's row keys (cell keys) in the screen's order.
    order: list[str] = []


@router.post("/export.xlsx")
def export_xlsx(
    request: Request,
    body: ExportIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """The month as the page shows it — the leaderboard, the three live KPIs'
    rankings and their registers. A browser downloads it; inside Telegram it
    lands in the caller's chat (app/xlsx_delivery.py)."""
    view = leaders_kpi.viewer(db, payload)
    _not_own(view)
    m = _month(body.month, view)
    scope = _forced(_scope(body.factory, body.shift, body.managers), view)
    pay = _board_for(db, payload, view, m, scope)
    if pay.get("state") in ("before", "future"):
        raise HTTPException(status_code=409, detail={"code": "no_month", "message": "nothing to export"})
    register = leaders_kpi.concerns_register(db, payload, m, scope)
    bio = build_leaders_kpi_workbook({
        "title": body.title or f"Liderlar KPIyi — {turnover.ym(m)}",
        "subtitle": body.subtitle, "lang": body.lang, "labels": body.labels,
        "meta": body.meta, "order": body.order, "payload": pay, "register": register,
    })
    fname = (body.filename or f"leaders-kpi-{turnover.ym(m)}").strip() or f"leaders-kpi-{turnover.ym(m)}"
    if not fname.endswith(".xlsx"):
        fname += ".xlsx"
    data = bio.read()
    resp = deliver_file(request, payload, fname, data, XLSX, body.caption or f"📊 {body.title or fname}")
    action_log.enrich(target_kind="report", target_id=fname, target_name=body.title or fname,
                      details=[("file", fname), ("month", turnover.ym(m)), ("size", len(data)),
                               ("cells", len(pay.get("rows") or [])),
                               ("concerns", len(register))])
    return resp
