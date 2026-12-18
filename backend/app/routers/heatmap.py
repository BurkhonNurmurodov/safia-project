import re
from datetime import date, datetime, timedelta
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Manager, Attendance, DayApproval, EditRequest
from app.permissions import require_page
from app.routers.brigadirs import aggregate_units, build_metrics_list
from app.services import action_log
from app.services.factory_scope import empty_scope, plants_query, scoped_manager_ids
from app.services.grid_export import build_grid_workbook, validate as validate_grid
from app.services.kept_answer import KeptAnswers
from app.xlsx_delivery import deliver_xlsx

router = APIRouter(prefix="/api", tags=["heatmap"])

# Viewers asking for the same scope and period at once share one build
# (`services/shared_build`, inside KeptAnswers). The answer is the same for
# every viewer of one scope: `scoped` already carries the viewer's lock.
# An answer is KEPT (2026-10-24, «Zagruzka feels slow»): served as it
# stands for a minute, then served at once for up to five while one fresh build
# runs behind it — never to a viewer who changed something since it was built
# (services/kept_answer.py, the shift report's rule). The figures are the
# engine's; only how often the whole загрузка is recomputed changes.
_KEPT = KeptAnswers("heatmap", ttl=60, stale=300)


def scope_key(scoped) -> Optional[tuple]:
    return None if scoped is None else tuple(sorted(int(m) for m in scoped))


@router.get("/heatmap")
def get_heatmap(
    date_from: date = Query(default=None),
    date_to: date = Query(default=None),
    shift: Optional[int] = Query(default=None),
    manager_id: List[int] = Query(default=[]),
    # include_pending=1 (Overview fleet trend): uploaded-but-unclosed days keep
    # their computed metrics, tagged pending, instead of nulling out — so the
    # trend line has no permanent holes. The Zagruzka grid (default) still
    # shows pending days as value-less ⏳ cells.
    include_pending: bool = Query(default=False),
    # Which plant. Omitted / null = «All factories»; supervisors and leaders are
    # pinned to their own by the server (services/factory_scope).
    factory=Depends(plants_query),
    # units=1 (/zagruzka): also return the per-unit rows /api/brigadirs serves,
    # built from THESE metrics — the page read them from a second request that
    # ran the whole загрузка again for the same period.
    units: bool = Query(default=False),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("overview", "zagruzka", "shift-daily")),
):
    if not date_to:
        date_to = date.today()
    if not date_from:
        date_from = date_to - timedelta(days=13)

    scoped = scoped_manager_ids(db, payload, factory, manager_id)
    key = (scope_key(scoped), date_from, date_to, shift, include_pending, units)
    return _KEPT.get(db, payload, key, lambda s: _heatmap(s, date_from, date_to, shift, scoped,
                                                          include_pending, units))


def _heatmap(db: Session, date_from: date, date_to: date, shift: Optional[int], scoped,
             include_pending: bool, units: bool) -> dict:
    metrics = [] if empty_scope(scoped) else build_metrics_list(
        db, date_from, date_to, shift, scoped, require_closed=not include_pending)

    # Group by manager, then by date. A row is keyed by the unit's NAME — but
    # one person may run a unit on each shift under one name (`unit_twins`,
    # Artikova Masuda, 2026-12-18), so such units are labelled «· 1-smena» /
    # «· 2-smena» (`shift_labels`), the same label `aggregate_units` gives the
    # page's name → id map, or their days overwrite each other in one row.
    from app.services.unit_twins import shift_labels
    labels = shift_labels(db)
    data: dict[str, dict[str, dict]] = {}
    for m in metrics:
        row = labels.get(m.manager_id, m.manager_name)
        data.setdefault(row, {})
        data[row][m.date] = {
            "baseline_util": m.baseline_util,
            "net_util": m.net_util,
            # Raw components so formula popups can show numbers
            "prod_actual": m.prod_actual,
            "prod_plan": m.prod_plan,
            "official_hc": m.official_hc,
            "avail_min": m.avail_min,
            "effective_hc": m.effective_hc,
            # The two components effective_hc is built from, so the comment
            # popup can spell out where it came from instead of asserting it.
            "labor_surplus": m.labor_surplus,
            "verifix_labor": m.verifix_labor,
            "equip_downtime": m.equip_downtime,
            "avg_early_arrival": m.avg_early_arrival,
            # "sheet" or "production" — which source answered the headcount and
            # trudoyomkost (services/zagruzka_source). The pending loop needs it
            # to name WHICH half of a blank day is missing.
            "basis": m.basis,
        }

    # ── Pending (⏳ / 👥) cells ───────────────────────────────────────────
    # Verifix attendance exists but the day can't be shown yet: either the
    # supervisor hasn't closed it ("not_closed"), or it's closed with edit
    # requests still awaiting the admin ("requests"), or it's fully confirmed
    # but «Odam soni» is missing ("no_headcount") — from 2026-09-02 that means
    # nobody typed «Bugungi fakt» on the Zagruzka fayli page — or the people
    # are there and the trudoyomkost is not ("no_labor"). Draft HR documents
    # also block confirmation but don't get a marker — those cells stay empty.
    # Precedence: not_closed → requests → no_headcount → no_labor.
    # Same scope as the metrics above — `scoped`, not the raw manager_id filter,
    # or a factory tab would grow pending markers for units it doesn't contain.
    # And the same UNITS: a unit whose загрузка is switched off
    # (`managers.zagruzka_on`) is left out of `build_metrics_list`, so it never
    # has a cell here — read by this loop as «no headcount», it drew a row of 👥
    # «Odam soni is missing» over days whose headcount WAS typed (the Almaty
    # unit, 1–6 Dec 2026: «Odam soni» typed and every day closed, the unit's
    # switch still off). Such a unit is on no загрузка table, markers included.
    mgr_q = db.query(Manager.id, Manager.name).filter(Manager.archived.is_(False),
                                                      Manager.zagruzka_on.is_(True))
    if shift:
        mgr_q = mgr_q.filter(Manager.shift == shift)
    if scoped is not None:
        mgr_q = mgr_q.filter(Manager.id.in_(scoped))
    mgr_name = {mid: labels.get(mid, name) for mid, name in mgr_q.all()}

    if mgr_name:
        att_pairs = set(
            db.query(Attendance.manager_id, Attendance.date).filter(
                Attendance.manager_id.in_(list(mgr_name)),
                Attendance.date >= date_from,
                Attendance.date <= date_to,
            ).distinct().all()
        )
        closed = set(
            db.query(DayApproval.manager_id, DayApproval.date).filter(
                DayApproval.date >= date_from,
                DayApproval.date <= date_to,
            ).all()
        )
        pending_req = set(
            db.query(EditRequest.manager_id, EditRequest.date).filter(
                EditRequest.status == "pending",
                EditRequest.date >= date_from,
                EditRequest.date <= date_to,
            ).distinct().all()
        )
        for mid, d in att_pairs:
            key = d.strftime("%d.%m.%Y")
            cell = data.get(mgr_name[mid], {}).get(key)
            confirmed = (mid, d) in closed and (mid, d) not in pending_req
            # «Odam soni» (official headcount) is the precondition for every
            # metric — without it nothing may be calculated, so the cell never
            # shows numbers, only a waiting marker. Ojidaniya (downtime) is
            # deliberately NOT required: a day whose downtime sheet isn't
            # loaded just computes with 0 downtime minutes.
            no_hc = cell is None or not (cell.get("official_hc") or 0)
            # From `zagruzka_source.ZAGRUZKA_FROM` the trudoyomkost comes from
            # the Zagruzka fayli page too, and it can be missing on its own —
            # people typed, no catalog or no ПЛАН/ФАКТ quantities. That used to
            # render as a silently empty cell (headcount present, so no marker,
            # but no ratio, so no numbers); it gets a marker of its own, because
            # the two halves are fixed in two different places.
            on_prod = bool(cell) and cell.get("basis") == "production"
            no_labor = on_prod and not no_hc and not (cell.get("prod_plan") or 0)
            if confirmed and not no_hc and not no_labor:
                continue  # confirmed (or held only by draft docs) → no marker
            if not confirmed:
                reason = "requests" if (mid, d) in closed else "not_closed"
            elif no_hc:
                reason = "no_headcount"
            else:
                reason = "no_labor"
            if include_pending and cell is not None and not no_hc and not no_labor:
                cell["pending"] = reason   # keep the unconfirmed numbers
            else:
                data.setdefault(mgr_name[mid], {})[key] = {
                    "baseline_util": None,
                    "net_util": None,
                    "pending": reason,
                }

    # Build sorted date list
    cur = date_from
    dates = []
    while cur <= date_to:
        dates.append(cur.strftime("%d.%m.%Y"))
        cur += timedelta(days=1)

    managers = sorted(data.keys())
    out = {
        "dates": dates,
        "managers": managers,
        "data": {
            name: {
                d: data[name].get(d, {"baseline_util": None, "net_util": None})
                for d in dates
            }
            for name in managers
        },
    }
    if units:
        out["units"] = aggregate_units(metrics, labels)
    return out


class GridExportBody(BaseModel):
    """One /zagruzka table as the viewer sees it — see services/grid_export.py
    for the spec. The figures are the page's own (utils/formulas.js); this
    endpoint only lays them out."""
    title: str = ""
    lines: list[str] = []
    sheet: str = ""
    filename: str = ""
    caption: str = ""
    table: str = ""
    cols: list[dict[str, Any]] = []
    head: list[list[dict[str, Any]]] = []
    body: list[list[dict[str, Any]]] = []
    foot: list[list[dict[str, Any]]] = []
    legend: list[dict[str, Any]] = []


@router.post("/zagruzka/export.xlsx")
def export_zagruzka_table(
    request: Request,
    body: GridExportBody,
    payload: dict = Depends(require_page("zagruzka")),
):
    """One table of «Zagruzka foizi» as a workbook — each of the six tables has
    its own button. Read-only, so it rides PAGE access like the page itself,
    and it goes to the caller alone: a browser downloads it, Telegram gets a DM
    (app/xlsx_delivery.py)."""
    spec = body.model_dump()
    why = validate_grid(spec)
    if why:
        raise HTTPException(status_code=400, detail=why)
    data = build_grid_workbook(spec).getvalue()
    # A translated title and two dates; path separators are the one thing a
    # filename must never carry.
    fname = re.sub(r'[\\/:*?"<>|]+', " ", (body.filename or "").strip()).strip() or "zagruzka"
    if not fname.lower().endswith(".xlsx"):
        fname += ".xlsx"
    caption = body.caption or f"📊 {body.title}"
    resp = deliver_xlsx(request, payload, fname, data, caption)
    action_log.enrich(
        target_kind="report", target_id=fname, target_name=body.title[:200],
        details=[("file", fname), ("table", body.table[:40]),
                 ("rows", len(body.body)), ("columns", len(body.cols)),
                 ("size", len(data))],
    )
    return resp
