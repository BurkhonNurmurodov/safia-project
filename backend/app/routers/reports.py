"""`/api/reports` — «Hisobotlar» (/reports): the platform's period report.

Page key ``reports`` — ADMIN-ONLY until the operator opens it on the Access tab
(`permissions.DEFAULT_PAGE_ACCESS`), the rule /ontime, /live and /leaders-kpi
already keep.

ONE read serves every section (`GET /api/reports`), and `POST
/api/reports/export.{fmt}` hands the same thing over as a document — pdf, docx
or xlsx — laid out by `services/assistant_documents.py`, the house document
builder. The WORDS come from the screen (the client posts the labels it
printed, in the reader's language), the FIGURES are rebuilt here from each
page's own code: `services/grid_export.py`'s rule, so the file can never name
or state something the page it was pressed on does not.

This module does the FETCHING — every figure through the page that owns it,
never a query of its own for a measure — and `services/reports.py` does the
folding. The split is `ojidaniya_deck`'s: nothing in `services/` imports a
router.

Two VIEWER facts narrow a build beside the plant lock, and both ride the kept
months' key (`_scope`): the «Kutish mas'uli» CATEGORY lock
(`services/idle_scope`, applied to the «Kutish» section exactly as /downtime applies it) and whether
the «Xarajat» section is this viewer's at all (`downtime.COST_ROLES`). One
viewer's build is never served to another — the `leaders_kpi._board_key` rule.
"""
from __future__ import annotations

import logging
import time
from contextlib import contextmanager
from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import get_db
from app.permissions import require_page
from app.services import (
    action_log, assistant_documents, brigadir_board as bb, idle_scope, idle_share,
    idle_source, kept_store, leaders_kpi, ojidaniya_cost, plan_fulfillment, quality_attribution,
    reports, tasker_results, tech_audit, turnover, turnover_depts, wage_rate,
)
from app.services.factory_scope import empty_scope, plants_query, PlantsField, resolve_factory, scoped_manager_ids
from app.services import verifix_month_kinds, verifix_scope
from app.services.gc_pause import paused as gc_paused
from app.services.kept_answer import KeptAnswers
from app.xlsx_delivery import deliver_file

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/reports", tags=["reports"])

PAGE = "reports"

FORMATS = ("pdf", "docx", "xlsx")


def _month(raw: Optional[str]) -> date:
    if raw in (None, ""):
        return reports.month_start(turnover.local(turnover.now_aware()).date())
    m = turnover.parse_month(raw)
    if m is None:
        raise HTTPException(status_code=400,
                            detail={"code": "bad_month", "message": "month must be YYYY-MM"})
    return m


def _ids(raw) -> list[int]:
    if isinstance(raw, (list, tuple, set)):
        return sorted({int(x) for x in raw})
    out: set[int] = set()
    for part in str(raw or "").split(","):
        part = part.strip()
        if part.isdigit():
            out.add(int(part))
    return sorted(out)


def _quality_rows(db: Session, d_from: date, d_to: date) -> tuple[list, list]:
    """The Quality register over the window, (every record, the records WITHOUT
    the hair category) — the complaint COUNT counts hair, the closure rate does
    not — each record credited by `quality_attribution`, the /leaderboard
    reading, which is itself the shift dashboard's and the Quality page's own:
    (unit id, status, date, count). One read for both
    (`quality_attribution.unit_rows_both`). The upper bound is exclusive on the
    day after `d_to`, because `date` is an ISO string a row may carry a time
    on."""
    return quality_attribution.unit_rows_both(db, d_from.isoformat(),
                                              (d_to + timedelta(days=1)).isoformat(),
                                              bb.SKIP_CATEGORY)


def _idle_by_month(db: Session, payload: dict, months: list[dict], shift, mids, factory,
                   unit_ids: set[int]) -> dict:
    """Per month: the plant's waiting and its causes — through
    `routers/downtime._downtime`, which IS the /downtime page's computation
    (the headcount-weighted mean of a unit's cells, the platform's one
    ojidaniya reading). `kpi_only=True` is what every consumer other than the
    Ojidaniya page itself must pass.

    The viewer's CATEGORY lock is applied to the finished answer, exactly as
    /downtime applies it — `idle_scope.narrow_downtime` over `_downtime`'s
    output, never a filter pushed into the query: a «Kutish mas'uli» reads
    their own causes here as on every other ojidaniya surface, and an admin's
    answer is byte-identical to the unnarrowed one. A narrowed month carries NO
    flag count (the 50-minute flag is a whole-day fact a slice cannot
    re-derive — `idle_scope`'s rule, so it prints «—», never 0), and an owner
    whose categories were all re-assigned reads «—» in every row, never the
    whole plant (`empty_scope`, the `_cost_by_month` convention)."""
    from app.routers.downtime import _downtime

    cats = idle_scope.resolve_cats(db, payload, [])
    lock = idle_scope.viewer_categories(db, payload)
    if idle_scope.empty_scope(cats):
        return {m["ym"]: {} for m in months}
    locked = lock is not None

    out: dict[str, dict] = {}
    for m in months:
        dt = idle_scope.narrow_downtime(
            _downtime(db, payload, m["from"], m["to"], shift, mids, True, factory),
            cats, lock=lock)
        by_cat: dict[str, float] = {}
        total = 0.0
        flagged = 0
        unit_days = 0
        for r in dt.get("rows") or []:
            if unit_ids and r["manager_id"] not in unit_ids:
                continue
            total += float(r["total"] or 0)
            unit_days += 1
            if r.get("flagged"):
                flagged += 1
            for c, v in (r.get("by_category") or {}).items():
                by_cat[c] = by_cat.get(c, 0.0) + float(v or 0)
        out[m["ym"]] = {
            "total": total, "flagged": None if locked else flagged,
            "unit_days": unit_days, "by_cat": by_cat,
        }
    return out


def _ontime_by_month(db: Session, months: list[dict]) -> dict:
    """Per month: the /ontime page's headline — Σ delivered on time ÷ Σ
    ordered, every group with a window, one decimal — through `ontime.build`,
    the page's own computation (its cache shared). The logistics sheet names
    no brigade, so this is the whole plant's; None where nothing was ordered
    (the sheet not connected, a month before its data). A read that fails
    costs this figure, never the report."""
    from app.services import ontime
    out: dict = {}
    for m0 in months:
        try:
            tot = (ontime.build(db, m0["from"], m0["to"]).get("totals") or {})
            dem = float(tot.get("demand") or 0)
            out[m0["ym"]] = round(float(tot.get("ontime") or 0) / dem * 100, 1) if dem > 0 else None
        except Exception:  # noqa: BLE001
            db.rollback()
            log.exception("reports: on-time %% for %s failed", m0["ym"])
            out[m0["ym"]] = None
    return out


def _arc_by_month(db: Session, months: list[dict], shift, scoped) -> dict:
    """Per month: how many ARC service requests were FILED in it — the /arc
    page's own count for that period (the operator, 2026-11-20). Counted
    through that page's filter set (`routers/arc_legacy._apply_filters` over
    its register `_R()`), so it is the number «Barchasi» shows above its table
    with the month picked: both apps' tickets, by the day they were created,
    whatever their status (a cancelled one was still filed), IT's test
    categories and the tickets the API no longer returns left out.

    IT's register names no plant, shift or brigadir — a ticket reaches one only
    through the cell its division names. So the whole-plant report counts the
    WHOLE register, cell-less tickets included; a narrowed one is the page's
    own org narrowing: `shift`, and `scoped` (the units of the plant / the
    brigadir pick, the viewer's lock applied) as its brigadir pick — the
    tickets on those units' cells.

    None where the mirror holds nothing at all (not connected) — «no answer»,
    never a 0. A read that fails costs this figure, never the report."""
    from sqlalchemy import func

    from app.routers import arc_legacy as arc
    out: dict = {}
    for m0 in months:
        try:
            with db.begin_nested():
                R, D = arc._R(), arc._derived()
                f = {"date_from": m0["from"].isoformat(), "date_to": m0["to"].isoformat(),
                     "shift": [str(shift)] if shift else [],
                     "manager": [] if scoped is None else [str(i) for i in sorted(scoped)]}
                n = int(arc._apply_filters(db.query(func.count(R.id)), f, D, db).scalar() or 0)
                if not n and db.query(R.id).limit(1).first() is None:
                    n = None
                out[m0["ym"]] = n
        except Exception:  # noqa: BLE001
            log.exception("reports: the ARC request count for %s failed", m0["ym"])
            out[m0["ym"]] = None
    return out


def _idle_share_by_month(db: Session, payload: dict, months: list[dict],
                         ids: list[int]) -> dict:
    """Per month: idle time as a share of worked time — `idle_share.build`,
    Σ(N·T) person-minutes over the Verifix worked minutes of the same cells,
    Tozalash left out (the operator's rulings of 2026-10-31).

    Read ONCE over the whole window and bucketed by month. The viewer's
    category lock narrows the numerator as it narrows the rest of the «Kutish»
    section; a lock that matches nothing reads «—», never the whole plant. A
    month with no worked minutes is None, so its cells print «—», never 0%. A
    fault costs these rows, never the report."""
    out: dict[str, Optional[dict]] = {m["ym"]: None for m in months}
    cats = idle_scope.resolve_cats(db, payload, [])
    if not ids or idle_scope.empty_scope(cats):
        return out
    try:
        per = idle_share.build(db, ids, months[0]["from"], months[-1]["to"], cats)
    except Exception:
        log.exception("reports: idle share failed")
        return out
    for m in months:
        lo, hi = m["from"].isoformat(), m["to"].isoformat()
        idle = worked = 0.0
        cells = 0
        for (_u, day), (pm, w, c) in per.items():
            if lo <= day <= hi:
                idle += pm
                worked += w
                cells += c
        if worked > 0:
            out[m["ym"]] = {"idle": idle, "worked": worked, "cell_days": cells}
    return out


def _sees_cost(db: Session, payload: dict) -> bool:
    """Whether the «Xarajat» section is this viewer's — `/downtime/cost`'s own
    rule (`downtime.COST_ROLES`: admins and shift managers, the operator's
    ruling of 2026-10-04), imported rather than re-spelled, so the report and
    the tab can never answer «who may read what waiting cost» two ways. For
    anybody else the section is not in the payload at all, as the tab is not
    on /downtime for them."""
    from app.routers.downtime import COST_ROLES
    # + an admin's powers on /downtime by grant — keep in step with
    # `downtime._require_cost_viewer`.
    return payload.get("role") in COST_ROLES or page_admin(db, payload, "downtime")


def _cost_by_month(db: Session, payload: dict, months: list[dict], ids: list[int]) -> dict:
    """Per month: what the waiting cost in wages — `ojidaniya_cost.build`, the
    «Xarajat» tab's own tree, at the rate in force on each day.

    The PRE-FLOOR half (days before `zagruzka_source.ZAGRUZKA_FROM`, priced per
    brigadir rather than per cell) is deliberately not fetched: this report's
    months are the plant's KPI months, all of them after that floor, and
    reaching for it would mean a second scope resolution for days no column
    here can hold."""
    rates = wage_rate.resolver(wage_rate.load(db))
    lock = idle_scope.viewer_categories(db, payload)
    cats = idle_scope.resolve_cats(db, payload, [])
    out: dict[str, dict] = {}
    for m in months:
        if not ids or idle_scope.empty_scope(cats):
            out[m["ym"]] = {"totals": {}, "cat_rows": []}
            continue
        built = ojidaniya_cost.build(db, ids, m["from"], m["to"], list(cats or []),
                                     rates, cat_lock=lock)
        out[m["ym"]] = {"totals": built.get("totals") or {},
                        "cat_rows": built.get("cat_rows") or []}
    return out


def _plan_by_month(db: Session, units: list, months: list[dict]) -> dict:
    """Per month: `plan_fulfillment.build`'s own minute totals (the /plan
    page's figure) — asked for the totals alone (`totals_only`): no cell or
    product pick, so no share rule and none of the page's row lists."""
    totals: dict[str, dict] = {}
    if not units:
        return {m["ym"]: {} for m in months}
    for m in months:
        built = plan_fulfillment.build(db, units, m["from"], m["to"], cells=[],
                                       leader_names={}, compare=False, totals_only=True)
        totals[m["ym"]] = built.get("totals") or {}
    return totals


def _turnover_by_month(db: Session, months: list[dict], scope: dict) -> dict:
    """Per month: the turnover KPI's own figures. A month the register cannot
    answer for (before its first, still running with nothing taken, never
    computed) comes back None and the section leaves its block out — never a
    zero that reads as «nobody left»."""
    out: dict[str, Optional[dict]] = {}
    for m in months:
        try:
            pay = turnover.month_payload(db, m["from"], scope)
        except Exception:                       # a register fault costs the block, never the report
            log.exception("reports: turnover %s failed", m["ym"])
            out[m["ym"]] = None
            continue
        out[m["ym"]] = pay.get("totals") if pay.get("state") not in (
            "before", "future", "past") else None
    return out


def _sees_all(db: Session, payload: dict) -> bool:
    """Is this viewer's own reach the whole company — no plant lock, no unit of
    their own — whatever they have filtered to?"""
    return scoped_manager_ids(db, payload, None, []) is None


def _depts_by_month(db: Session, months: list[dict]) -> dict:
    """The workforce movement by department (`services/turnover_depts`), always
    the whole company's: the columns ARE the breakdown (Алмата and Келес among
    them), and a brigadir cuts across them. So the plant, shift and brigadir
    filters do not narrow it — the page says so — and only a viewer who may
    read the whole company is given it (`_sees_all`, on the part's key)."""
    out: dict[str, Optional[dict]] = {}
    for m in months:
        try:
            with db.begin_nested():
                out[m["ym"]] = turnover_depts.month(db, m["from"])
        except Exception:                       # a fault costs the block, never the report
            log.exception("reports: departments %s failed", m["ym"])
            out[m["ym"]] = None
    return out


def _kpi_by_month(db: Session, months: list[dict], scope: dict) -> dict:
    """Per month: the leaders' AVERAGE KPI total (the operator, 2026-12-03:
    «add the figure of all Leaders' average KPI in Key Figures») — the
    «Liderlar KPI» board's own «O'rtacha jami», out of 5.0
    (`leaders_kpi.avg_in` over the whole board the page keeps,
    `routers/leaders_kpi.whole_board`). Its scope is the one THAT page takes —
    the plant (the viewer's lock winning), the shift, the brigadirs picked —
    and not the загрузка's units the other figures read: the number is the
    one the page this figure opens prints. A month the board has no rows for
    is None («—»); a fault costs this figure, never the report."""
    from app.routers import leaders_kpi as kpi_page

    out: dict[str, Optional[float]] = {}
    for m in months:
        try:
            out[m["ym"]] = leaders_kpi.avg_in(kpi_page.whole_board(db, m["from"]), scope)
        except Exception:                       # noqa: BLE001 — «—», never a failed report
            log.exception("reports: the leaders' KPI %s failed", m["ym"])
            db.rollback()                       # a read-only build: nothing to lose
            out[m["ym"]] = None
    return out


def _audits_by_month(db: Session, months: list[dict], scope: dict,
                     units: Optional[list[int]]) -> dict:
    """Per month: {tasker, kru, tech} — three averages, in % (the operator,
    2026-12-03: «add Tasker average, KRU average and Technical Audit average»):

    * `tasker` / `kru` — «Tasker natijalari»' two averages taken over EVERY
      department the scope reaches: the mean of every dot that page draws
      (`tasker_results.averages` — a department's cells of `units`, None =
      every unit, on the shift asked);
    * `tech` — the technologists' audit: the «Liderlar KPI» Audit tab's own
      month mean, every audit of the ranked cells in the scope
      (`tech_audit.month_payload`'s `totals.pct`).

    The scope is the KPI page's (`_kpi_by_month`), not the загрузка's units.
    One decimal, as the pages show them. A figure with no source read is None
    («—»); a fault costs that figure, never the report."""
    out: dict[str, dict] = {}
    for m in months:
        row: dict = {"tasker": None, "kru": None, "tech": None}
        try:
            ta = tasker_results.averages(db, m["from"], units, scope.get("shift"))
            row["tasker"], row["kru"] = ta["tasker"], ta["kru"]
        except Exception:                       # noqa: BLE001 — «—», never a failed report
            log.exception("reports: the Tasker / KRU averages %s failed", m["ym"])
            db.rollback()
        try:
            pay = tech_audit.month_payload(db, m["from"], scope)
            pct = (pay.get("totals") or {}).get("pct") if (pay.get("source") or {}).get("ok") else None
            row["tech"] = None if pct is None else round(float(pct), 1)
        except Exception:                       # noqa: BLE001
            log.exception("reports: the technical audit average %s failed", m["ym"])
            db.rollback()
        out[m["ym"]] = row
    return out


def _brak_by_month(db: Session, months: list[dict], scoped: Optional[list[int]],
                   shift: Optional[int]) -> dict:
    """Per month: brak % (the operator, 2026-12-03: «Add Brak %») — «Nuqsonlar»
    «Tahlil»'s headline tile, `defects.overview`'s `total.pct`: Σ brak ÷ Σ ФАКТ
    over the line-days with a typed ФАКТ, every line in its own unit. The cells
    are the ones the page's «Tahlil» would read for a viewer who sees them all
    (`routers/defects.get_overview`'s selection): a defect sheet standing in
    the month, in the scope — the units of `scoped` (None = every unit; the
    plant, the viewer's lock and the brigadir pick, as the KPI rows read them)
    on `shift` — each read to its own shift-day. Two decimals, as the page
    prints it. None («—») where no sheet stood or no ФАКТ was typed; a fault
    costs this figure, never the report."""
    from sqlalchemy import or_

    from app.models import Cell, DefectRow, Manager
    from app.routers import defects as defects_page
    from app.services import defects

    out: dict[str, Optional[float]] = {}
    todays: dict = {}

    def today_of(s):
        if s not in todays:
            todays[s] = defects_page._today(db, s)
        return todays[s]

    keep = None if scoped is None else set(scoped)
    for m in months:
        out[m["ym"]] = None
        try:
            lo = m["from"]
            hi = min(m["to"], max(today_of(s) for s in (None, 1, 2)))
            if lo > hi:
                continue
            cand = [cid for (cid,) in db.query(DefectRow.cell_id).filter(
                DefectRow.from_date <= hi,
                or_(DefectRow.to_date.is_(None), DefectRow.to_date > lo)).distinct().all()]
            cells = [c for c in (db.query(Cell).filter(Cell.id.in_(cand)).all() if cand else [])
                     if keep is None or c.manager_id in keep]
            mids = {c.manager_id for c in cells if c.manager_id}
            sh = dict(db.query(Manager.id, Manager.shift).filter(Manager.id.in_(mids)).all()) if mids else {}
            sel = [c for c in cells if shift is None or sh.get(c.manager_id) == shift]
            if not sel:
                continue
            pct = defects.overview(db, sel, lo, hi, {c.id: today_of(sh.get(c.manager_id)) for c in sel},
                                   None)["total"]["pct"]
            out[m["ym"]] = None if pct is None else round(float(pct), 2)
        except Exception:                       # noqa: BLE001 — «—», never a failed report
            log.exception("reports: brak %% %s failed", m["ym"])
            db.rollback()
            out[m["ym"]] = None
    return out


class _Clock:
    """How long each part of ONE build took — carried on the payload as
    `timings` and logged once, so «why does the report take so long to open»
    is answered by the report itself rather than guessed at. A part met twice
    (two months) adds up."""

    def __init__(self):
        self.t0 = time.perf_counter()
        self.parts: dict[str, float] = {}

    @contextmanager
    def __call__(self, name: str):
        t = time.perf_counter()
        try:
            yield
        finally:
            self.parts[name] = self.parts.get(name, 0.0) + (time.perf_counter() - t)

    def out(self) -> dict:
        return {"total_ms": round((time.perf_counter() - self.t0) * 1000),
                "parts": {k: round(v * 1000) for k, v in
                          sorted(self.parts.items(), key=lambda kv: -kv[1])}}


def _brak_cost_by_month(db: Session, months: list[dict], scoped: Optional[list[int]],
                        shift: Optional[int]) -> dict:
    """Per month: what its defects cost (the operator, 2026-12-08: «we need to
    able to see cost of defects figure») — «Brak hisoboti»' own headline, the
    sheet's «Реальная стоимость» summed over the records FILED in the month
    (`brak.totals`, the page's `_span` over `_daily`), with the two facts that
    page states beside every total: the money of the unusual quantities (100×
    the product's usual and more — counted, never corrected) and how many
    records the sheet has not priced yet (counted as records, no money).

    The `_arc_by_month` rule: the whole-plant report reads the WHOLE sheet —
    every direction, cell-less records (retail, logistics) included, the
    number /brak shows with only the month picked; a narrowed one (`scoped`:
    the plant, the viewer's lock, the brigadir pick; `shift`) reads the
    records filed on those units' cells, as brak % reads them.

    {ym: {"cost", "unusual", "unpriced"}}, None where the copy holds no
    record (the sheet never read) — «—», never 0. A fault costs these
    figures, never the report."""
    from app.services import brak

    out: dict = {}
    for m in months:
        try:
            with db.begin_nested():
                t = brak.totals(db, m["from"], m["to"], scoped, shift)
            out[m["ym"]] = None if t is None else {
                "cost": t["cost"], "unusual": t["unusual_cost"], "unpriced": t["unpriced"]}
        except Exception:                       # noqa: BLE001 — «—», never a failed report
            log.exception("reports: the cost of defects for %s failed", m["ym"])
            out[m["ym"]] = None
    return out


def _brak_cells(db: Session, scoped: Optional[list[int]], shift: Optional[int]) -> Optional[list[str]]:
    """The Verifix codes `_brak_cost_by_month` narrows to, for the link to
    /brak — None while it reads the whole sheet. A fault leaves the link
    un-narrowed, never the report failing."""
    from app.services import brak
    sel = brak.cells_of(scoped, shift)
    if sel is None:
        return None
    try:
        with db.begin_nested():
            return sorted({c for (c,) in db.execute(sel).all() if c})
    except Exception:                           # noqa: BLE001
        log.exception("reports: the cells of the cost of defects failed")
        return None


def _month_part(db: Session, payload: dict, mo: dict, factory, shift, mids: list[int]) -> dict:
    """Every figure of ONE month of the report, within one scope — the inputs
    `services/reports.compose` folds, each keyed by that month alone (a
    per-unit list of one, or {ym: …}).

    Every figure comes from the page that owns it, through that page's own
    code — `build_metrics_list` (the загрузка engine) read by
    `brigadir_board`'s heatmap twins, `/api/workers/headcount` itself,
    `plan_fulfillment.build`, `routers/downtime._downtime`, `idle_share.build`,
    `ojidaniya_cost.build`, the Quality register as the shift dashboard reads
    it, the /concerns register as the leaders' KPI counts it,
    `turnover.month_payload`, and the /arc register through its own filter
    set. Nothing is measured in this file or in
    `services/reports.py`, which only folds what is handed to it.

    A month is built ON ITS OWN (2026-11-05), so a finished one is computed
    once and shared by every report that shows it: each of these readers
    buckets by day, so one month read alone gives the very figures it gives
    read beside its neighbour.

    The unit scope is the viewer's plant lock (`scoped_manager_ids` —
    `?factory=` cannot widen a locked viewer), the shift, the brigadir pick,
    and `board_units`' own rule (non-archived units that take part in the
    загрузка). Everything downstream is given that set, the turnover half
    included, so no half can read wider than the page.
    """
    clock = _Clock()
    today = turnover.local(turnover.now_aware()).date()
    months = [mo]
    with clock("scope"):
        scoped = scoped_manager_ids(db, payload, factory, mids)
        units = [] if empty_scope(scoped) else bb.board_units(db, scoped, shift)
    ids = {u.id for u in units}
    d_from, d_to = mo["from"], mo["to"]

    eff: dict = {}
    sload: dict = {}
    capacity: dict = {}
    att: dict = {}
    xav: dict = {}
    qual: dict = {}
    qual_n: dict = {}
    plan_tot: dict = {m0["ym"]: {} for m0 in months}
    idle = {m0["ym"]: {} for m0 in months}
    idle_pct = {m0["ym"]: None for m0 in months}
    vkinds: dict = {}
    ontime_pct: dict = {}
    arc_n: dict = {}
    kpi_avg: dict = {}
    audits: dict = {}
    brak: dict = {}
    brak_cost: dict = {}
    # None = not this viewer's section (`_sees_cost`), and `services/reports`
    # then leaves «Xarajat» out of the payload; {} per month = theirs, empty.
    cost: Optional[dict] = {m0["ym"]: {} for m0 in months} if _sees_cost(db, payload) else None
    turn = {m0["ym"]: None for m0 in months}
    depts: dict = {}
    if ids:
        from app.routers.brigadirs import build_metrics_list
        from app.routers.workers import headcount

        with clock("zagruzka"):
            metrics = build_metrics_list(db, d_from, d_to, None, sorted(ids), require_closed=True)
            eff = bb.efficiency(metrics, ids, months)
            sload = bb.shift_load(metrics, ids, months)
            capacity = bb.capacity(metrics, ids, months)
        with clock("attendance"):
            head = headcount(db, payload, d_from, d_to, None, sorted(ids), None, daily_only=True)
            att = bb.attendance(head, ids, months)
        # Verifix's overtime («Сверхурочные», direct / indirect), STORED by a
        # background read (`services/verifix_month_kinds.py`); a month never
        # read is asked for in the background and prints «—» until it lands.
        with clock("overtime"):
            vkinds = verifix_month_kinds.totals(db, [m0["ym"] for m0 in months], ids)
        # On-time delivery (the operator, 2026-11-02) — the logistics sheet
        # names no brigade, so it is printed only while the report reads the
        # whole plant (no plant, shift or brigadir narrowing), «—» otherwise.
        if factory is None and shift is None and not mids:
            with clock("ontime"):
                ontime_pct = _ontime_by_month(db, months)
        verifix_month_kinds.want([m0["ym"] for m0 in months])
        # ARC service requests filed in the month — the /arc register's own
        # count, narrowed the way that page narrows (`_arc_by_month`).
        with clock("arc"):
            arc_n = _arc_by_month(db, months, shift, scoped)
        with clock("concerns"):
            xav = bb.concerns(db, ids, months)
        # The complaint COUNT includes hair (the operator, 2026-11-02: «the
        # number should be the with hair complaints»); the closure rate beside
        # it stays hair aside, as on the Quality page.
        with clock("quality"):
            q_all, q_kept = _quality_rows(db, d_from, d_to)
            qual = bb.quality(q_kept, ids, months)
            qual_n = bb.quality_filed(q_all, ids, months)
        with clock("plan"):
            plan_tot = _plan_by_month(db, units, months)
        with clock("idle"):
            idle = _idle_by_month(db, payload, months, shift, sorted(ids), factory, ids)
        with clock("idle_share"):
            idle_pct = _idle_share_by_month(db, payload, months, sorted(ids))
        if cost is not None:
            with clock("cost"):
                cost = _cost_by_month(db, payload, months, sorted(ids))
        # The SCOPED units, never the raw pick: turnover applies the scope it
        # is handed and knows nothing of the viewer's lock, so handing it
        # `mids` would let a locked viewer read the whole plant's turnover.
        with clock("turnover"):
            turn = _turnover_by_month(db, months, {"factory": factory, "shift": shift,
                                                   "managers": set(ids)})
        if _sees_all(db, payload):
            with clock("departments"):
                depts = _depts_by_month(db, months)
        # The leaders' average KPI — the «Liderlar KPI» page's own figure, in
        # that page's scope (`_kpi_by_month`): the viewer's plant, the shift,
        # the brigadir pick, never the загрузка's units.
        kpi_scope = {"factory": resolve_factory(db, payload, factory), "shift": shift,
                     "managers": set(scoped or ())}
        with clock("leaders_kpi"):
            kpi_avg = _kpi_by_month(db, months, kpi_scope)
        # Tasker's self-score, KRU's and the technologists' audits — three
        # averages, in the same scope (`_audits_by_month`).
        with clock("audits"):
            audits = _audits_by_month(db, months, kpi_scope, scoped)
        # Brak % — «Nuqsonlar» «Tahlil»'s headline, in the same scope.
        with clock("defects"):
            brak = _brak_by_month(db, months, scoped, shift)
        # The cost of defects — «Brak hisoboti»' headline (`_brak_cost_by_month`).
        with clock("brak_cost"):
            brak_cost = _brak_cost_by_month(db, months, scoped, shift)

    # Verifix's own count of cells, shift-managers, brigadirs and leaders
    # (`services/verifix_scope.py`): the cells — and the brigadirs over them,
    # the leaders seated in them — of the units above (the загрузка's, in the
    # viewer's scope); shift managers by the plant alone, so a shift or
    # brigadir pick leaves that row «—».
    vfx_scope = None
    try:
        with db.begin_nested(), clock("verifix_scope"):
            vfx_scope = verifix_scope.counts(
                db, months, today, ids, resolve_factory(db, payload, factory),
                shift_managers=shift is None and not mids)
    except Exception:  # noqa: BLE001 — four «—» rows, never a failed report
        log.exception("reports: the Verifix scope counts failed")

    built_at = turnover.local(turnover.now_aware()).isoformat(timespec="seconds")
    timings = clock.out()
    log.info("reports: built %s (%d units) in %.1f s — %s", mo["ym"], len(ids),
             timings["total_ms"] / 1000,
             ", ".join(f"{k} {v / 1000:.1f}" for k, v in timings["parts"].items()))
    return {
        "ym": mo["ym"], "built_at": built_at, "timings": timings,
        "plan": plan_tot, "eff": eff, "sload": sload, "capacity": capacity,
        "att": att, "vkinds": vkinds,
        "ontime": ontime_pct, "arc": arc_n, "kpi": kpi_avg, "audits": audits, "brak": brak,
        "brak_cost": brak_cost, "turnover": turn, "depts": depts, "idle": idle,
        "idle_share": idle_pct,
        "cost": cost, "qual": qual, "qual_n": qual_n, "xav": xav, "vfx_scope": vfx_scope,
    }


# What `compose` reads per UNIT (unit → {field: [one figure per month]}) and
# per MONTH ({ym: …}) — how two months built apart become one input.
_BY_UNIT = ("eff", "sload", "capacity", "att", "xav", "qual", "qual_n")
_BY_MONTH = ("plan", "idle", "idle_share", "vkinds", "ontime", "arc", "kpi", "audits", "brak",
             "brak_cost", "turnover", "depts", "vfx_scope")


def _merge(parts: list[dict]) -> dict:
    """The months' parts as the one input `compose` reads. A unit a month has
    no row for reads None in that month's place, which every fold skips exactly
    as it skips the zero the unit would have carried read beside it — so the
    sums, means and pooled shares are the ones a single build gave. Nothing in
    a part is changed: they are kept and shared between readers."""
    n = len(parts)
    out: dict = {}
    for f in _BY_UNIT:
        acc: dict = {}
        for i, p in enumerate(parts):
            for uid, row in (p.get(f) or {}).items():
                slot = acc.setdefault(uid, {})
                for k, vals in row.items():
                    slot.setdefault(k, [None] * n)[i] = vals[0] if vals else None
        out[f] = acc
    for f in _BY_MONTH:
        acc = {}
        for p in parts:
            acc.update(p.get(f) or {})
        out[f] = acc
    # None = not this viewer's section (`_sees_cost`) — the same in every part,
    # since it is on the key.
    out["cost"] = None if any(p.get("cost") is None for p in parts) else {
        k: v for p in parts for k, v in p["cost"].items()}
    return out


# Each MONTH is kept on its own, so the October report and the November one
# share October. A FINISHED month moves only with a late edit (a day reopened,
# a complaint closed, the turnover month closing on the 5th): kept 30 min as
# built, then served while a new build runs behind the reader. The month still
# running: 2 min, then the same way. A viewer who changed something since is
# served the kept month too, with a build that started after their write
# running behind it (`writers_refresh`) — the page reads `state` «refreshing»
# and asks again until it lands. Before 2026-11-05 the whole report was one
# kept build (2 min / 10 min, and a writer waited): 5–11 s on every open a
# deploy, a pause or any write had emptied.
#
# The months are STORED (2026-11-13, `services/kept_store.py`): until then they
# lived in the worker's memory, a backend deploy swaps the worker 5–24 times a
# day, and the first reader after each one waited 4–10 s for months the worker
# just retired had built minutes earlier. A month this process does not hold
# is read from the store and served at once, with one build behind the reader
# (`KeptAnswers`' rule for an answer another process built). So a reader waits
# for a build only when a month was NEVER built in their scope — `stale` is as
# long as a row lives (`_FINISHED_DAYS` / `_RUNNING_DAYS`): an old month is
# shown with «Yangilanmoqda…» and replaced, where it used to be built in the
# request past 12 h (1 h for the running one). `keep_fresh` keeps the default
# report's months built by the clock, so what is shown first is recent.
#
# FORMAT is the SHAPE of a month's part as `_merge` and `compose` read it. It
# rides the key, so a stored month of another format is never read: bump it
# when a release renames or re-shapes what `_month_part` returns. (A stored
# part `compose` fails on is dropped and built in the request — `_report` — so
# a forgotten bump costs one slow open, never a broken page.)
# 2 (2026-11-20): a part carries `arc`, the month's ARC request count.
# 3 (2026-11-20): `turnover` carries the workforce movement (initial, hired,
# dismissed, attrition) — a month stored before would print «—» in those rows.
# 4 (2026-12-03): a part carries `kpi`, the leaders' average KPI total.
# 5 (2026-12-03): a part carries `audits` — the Tasker, KRU and technical
# audit averages.
# 6 (2026-12-03): a part carries `brak`, the month's brak %.
# 7 (2026-12-08): a part carries `brak_cost` — the month's cost of defects.
# 8 (2026-12-23): a part carries `capacity`, the capacity ratio's two halves.
# 9 (2026-12-23): its worked minutes are whole, no longer × 0.9 — a month kept
# at 8 holds the smaller sum.
# 10 (2026-12-23): a part carries `depts`, the workforce by department.
FORMAT = 10
_FINISHED_DAYS = 45
_RUNNING_DAYS = 3            # its key carries the day: a row is of use for one
_FINISHED = KeptAnswers("reports-month", ttl=1800, stale=_FINISHED_DAYS * 86400, max_keys=48,
                        writer_waits=True, writers_refresh=True,
                        store=kept_store.DbStore("reports-month", max_age_days=_FINISHED_DAYS))
_RUNNING = KeptAnswers("reports-running", ttl=120, stale=_RUNNING_DAYS * 86400, max_keys=24,
                       writer_waits=True, writers_refresh=True,
                       store=kept_store.DbStore("reports-running", max_age_days=_RUNNING_DAYS))


def _kept_for(mo: dict) -> KeptAnswers:
    return _RUNNING if mo["partial"] else _FINISHED


def _scope(db: Session, payload: dict, factory, shift, mids: list[int]) -> tuple:
    """(the units, the viewer's category lock, the scope KEY) of one request.

    The key is everything a month's part reads off the VIEWER beside the scope
    it was asked for: the plant lock (the scoped units), the category lock,
    whether the cost section is theirs and whether they may read the whole
    company (a locked viewer and an admin filtered to that plant share the
    units, never the departments). A fact a build depends on and the key
    does not carry is a build served to a viewer it was never narrowed for —
    the `leaders_kpi._board_key` rule. Any narrowing added to `_month_part`
    later goes in here too."""
    scoped = scoped_manager_ids(db, payload, factory, mids)
    units = [] if empty_scope(scoped) else bb.board_units(db, scoped, shift)
    lock = idle_scope.viewer_categories(db, payload)
    key = (factory, shift, tuple(mids),
           None if scoped is None else tuple(sorted(scoped)),
           None if lock is None else tuple(sorted(lock)),
           _sees_cost(db, payload), _sees_all(db, payload))
    return units, lock, key


def _part_key(mo: dict, scope_key: tuple) -> tuple:
    return (FORMAT, mo["ym"], mo["to"].isoformat()) + scope_key


def _part_build(payload: dict, mo: dict, factory, shift, mids: list[int]):
    """What builds ONE month's part — in a request, behind a reader or by the
    clock, always this."""
    def run(s: Session) -> dict:
        # A build's objects die by refcount (a full GC is pure GIL), and
        # its four readers of the cell weights share one computation.
        with gc_paused(), idle_source.reuse_weights(s):
            return _month_part(s, payload, mo, factory, shift, mids)
    return run


@router.get("")
def get_report(
    month: Optional[str] = Query(None),
    factory=Depends(plants_query),
    shift: Optional[int] = Query(None),
    managers: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Every section of the report for one month, within the scope."""
    m = _month(month)
    if shift not in (None, 1, 2):
        raise HTTPException(status_code=400, detail="shift must be 1 or 2")
    return _report(db, payload, m, factory, shift, _ids(managers))


@router.get("/checklist")
def get_checklist(
    month: Optional[str] = Query(None),
    factory=Depends(plants_query),
    shift: Optional[int] = Query(None),
    managers: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """«Lider hisobotlari» (2026-12-03): the checklist pool the page scores the
    leaders' Monitoring success from — `routers/leaderboard.checklist_pool`,
    every leader an opaque code, the shape «Brigadirlar reytingi» scores with
    `utils/leaderBoard.js` — over the report's months.

    The units are the report's scope as the KPI rows read it: the viewer's
    plant lock, the plant and the brigadir pick (`scoped_manager_ids`), every
    unit on the whole plant — not only the загрузка's. The SHIFT is applied by
    the page with the board's own functions (`inScope` / `rosterIn` /
    `scopeBounds`), as Monitoring applies it; `shift` only names the months'
    scope here. `labels` = unit id → the register's name for it, which the
    link to /leaders picks a brigadir by."""
    from app.models import Manager
    from app.routers import leaderboard
    from app.routers import leaders as leaders_page

    m = _month(month)
    if shift not in (None, 1, 2):
        raise HTTPException(status_code=400, detail="shift must be 1 or 2")
    today = turnover.local(turnover.now_aware()).date()
    months = reports.months_for(m, today, bb.data_floor(db))
    out = {"months": [{"ym": mo["ym"], "from": mo["from"].isoformat(), "to": mo["to"].isoformat()}
                      for mo in months],
           "pool": {"rows": [], "roster": [], "cutoffs": {}, "cutUnits": {}}, "labels": {}}
    scoped = scoped_manager_ids(db, payload, factory, _ids(managers))
    if empty_scope(scoped) or not months:
        return out
    q = db.query(Manager.id, Manager.name)
    if scoped is not None:
        q = q.filter(Manager.id.in_(scoped))
    units = {mid: name for mid, name in q.all()}
    out["pool"] = leaderboard.checklist_pool(db, units, months[0]["from"], months[-1]["to"])
    std = leaders_page._standing_pool(db)
    out["labels"] = {str(mid): label for mid, (label, _shift) in (std.get("units") or {}).items()
                     if mid in units and label}
    return out


def _report(db: Session, payload: dict, m: date, factory, shift, mids: list[int]) -> dict:
    """The report, assembled from its months' kept parts. The GET and the
    export both come through here, so the file a reader downloads is built
    from the very parts their screen is showing.

    A part's key is `_scope`'s — everything it reads off the VIEWER beside the
    scope it was asked for — under the part's FORMAT, month and last day."""
    today = turnover.local(turnover.now_aware()).date()
    months = reports.months_for(m, today, bb.data_floor(db))
    units, lock, scope_key = _scope(db, payload, factory, shift, mids)

    keys = [_part_key(mo, scope_key) for mo in months]
    parts: list[dict] = []
    states: list[str] = []
    came: list[str] = []
    for mo, key in zip(months, keys):
        # `src`: where this month's figures were — «built» in this request,
        # «store» (another process built them: shown, and rebuilt behind) or
        # this process's «memory».
        part, state, src = _kept_for(mo).lookup_from(
            db, payload, key, _part_build(payload, mo, factory, shift, mids))
        parts.append(part)
        states.append(state)
        came.append(src)

    ids = {u.id for u in units}
    # The units the ARC count was narrowed to (`_arc_by_month`): None while the
    # report reads the whole plant. The page's link to /arc carries them, so
    # the register it opens counts the tickets the figure counted — IT's
    # register knows no plant, only the units whose cells its tickets name.
    scoped = scoped_manager_ids(db, payload, factory, mids)
    # «Liderlar KPI» opens on November 2026 for everybody but its admins
    # («no previous months», `leaders_kpi.VIEW_FROM`), so its average — and its
    # Audit tab's, the technical audit figure — is «—» here in any earlier
    # month for them too. Cut per VIEWER after the parts, which are shared by
    # everyone in the scope.
    kpi_from = None if page_admin(db, payload, "leaders-kpi") else turnover.ym(leaders_kpi.VIEW_FROM)
    # The cells the cost of defects was narrowed to (`_brak_cost_by_month`):
    # None while the report reads the whole sheet. The page's link to /brak
    # names them, so the page counts the records the figure counted — the
    # sheet knows no unit, only the cell a record was filed on.
    brak_cells = _brak_cells(db, scoped, shift)

    def composed() -> dict:
        merged = _merge(parts)
        if kpi_from:
            merged["kpi"] = {y: v for y, v in merged["kpi"].items() if y >= kpi_from}
            merged["audits"] = {y: ({**v, "tech": None} if y < kpi_from else v)
                                for y, v in merged["audits"].items()}
        return reports.compose({
            "months": months,
            "unit_ids": ids,
            **merged,
            "scope": {"factory": factory, "shift": shift, "managers": mids,
                      "units": len(units),
                      "arc_managers": None if scoped is None else sorted(scoped),
                      "brak_cells": brak_cells},
        })

    try:
        out = composed()
    except Exception:
        # A month the STORE handed over that this code can no longer read — its
        # shape moved with a release and FORMAT was not bumped. Let go of it
        # and build it here: one slow open, never a page that fails until the
        # build behind it lands. A fault with no stored month in it is a fault.
        stored = [i for i, src in enumerate(came) if src == "store"]
        if not stored:
            raise
        log.exception("reports: a stored month no longer fits this code — rebuilding %s",
                      ", ".join(months[i]["ym"] for i in stored))
        for i in stored:
            kept = _kept_for(months[i])
            kept.drop(keys[i])
            parts[i], states[i], came[i] = kept.lookup_from(
                db, payload, keys[i], _part_build(payload, months[i], factory, shift, mids))
        out = composed()
    out["today"] = today.isoformat()
    # The OLDEST month's build time — what the figures on screen are as of.
    out["built_at"] = min(p["built_at"] for p in parts)
    # «refreshing»: some month was served as kept while a newer build runs —
    # the page asks again shortly and the new figures replace these.
    out["state"] = ("refreshing" if "refreshing" in states
                    else "built" if "built" in states else "kept")
    out["timings"] = {p["ym"]: p["timings"] for p in parts}
    # …and whether keeping them works: where each month came from, and what the
    # store did since this process started (saved · read · errors).
    out["kept"] = {"from": {mo["ym"]: src for mo, src in zip(months, came)},
                   "store": kept_store.health()}
    # The LOCK, never a pick — what the page prints as «you are seeing only …»
    # (`CatLockNotice`) and the document names in its subtitle; null for every
    # viewer who can widen. `idle_scope.narrow_downtime`'s own rule.
    out["cat_locked"] = lock
    out["options"] = {
        "shifts": sorted({u.shift for u in units if u.shift in (1, 2)}) or [1, 2],
        "brigadirs": [{"id": u.id, "name": u.name, "shift": u.shift,
                       "factory_id": u.factory_id} for u in units],
    }
    return out


# The report a reader opens is this month's (the month still running and the
# one before) or last month's (the last finished month and the one before it —
# what a monthly report is read for, and what a browser that last showed it
# asks for again): three months, the whole plant. `keep_fresh` keeps exactly
# those built, by the clock:
KEEP_MINUTE = 10                    # every hour at :10 — no other job's minute
BOOT_DELAY_S = 120                  # …and once after a start, behind `labor_kept.warm`
RUNNING_MAX_AGE_S = 50 * 60         # the month still running: built every hour
FINISHED_HOUR = 2                   # a finished month: once a night, at 02:10 —
FINISHED_NIGHT_AGE_S = 6 * 3600     #   unless something built it in the last 6 h —
FINISHED_MAX_AGE_S = 36 * 3600      #   and at any hour once a night was missed


def keep_fresh(why: str = "clock") -> dict:
    """Keep the months of the default report built — {ym: «kept» | «built» |
    «refreshing» | «failed»}. Run by the clock (`register_jobs`), on the copy
    that runs the jobs; every other copy reads what it stored.

    Before 2026-11-13 this was `warm`: one build of this month's report two
    minutes after EVERY start, 5–24 times a day, and nothing in between — so
    September, which the October report compares with, was never ready, and a
    month nobody had opened for 12 hours was built in its first reader's
    request. A start now builds nothing that the store already holds young
    enough; a month is built when it is missing or due.

    Read-only, a session per month (`KeptAnswers.ensure`). One month failing
    costs that month, never the others."""
    from app.database import SessionLocal

    t0 = time.monotonic()
    payload = {"role": "admin"}
    db = SessionLocal()
    try:
        now = turnover.local(turnover.now_aware())
        today = now.date()
        floor = bb.data_floor(db)
        _units, _lock, scope_key = _scope(db, payload, None, None, [])
        this = reports.month_start(today)
        wanted: dict[str, dict] = {}
        for picked in (reports.month_start(reports.prev_month(this)), this):
            for mo in reports.months_for(picked, today, floor):
                wanted[mo["ym"]] = mo
    finally:
        db.rollback()
        db.close()

    finished_age = FINISHED_NIGHT_AGE_S if now.hour == FINISHED_HOUR else FINISHED_MAX_AGE_S
    out: dict[str, str] = {}
    for ym_, mo in sorted(wanted.items()):
        try:
            out[ym_] = _kept_for(mo).ensure(
                _part_key(mo, scope_key), _part_build(payload, mo, None, None, []),
                RUNNING_MAX_AGE_S if mo["partial"] else finished_age)
        except Exception:  # noqa: BLE001
            log.exception("reports: keeping %s built failed", ym_)
            out[ym_] = "failed"
    pruned = _FINISHED.prune() + _RUNNING.prune()
    print(f"[reports] kept fresh ({why}) in {time.monotonic() - t0:.1f} s — "
          + ", ".join(f"{k} {v}" for k, v in out.items())
          + (f"; {pruned} old row(s) pruned" if pruned else ""), flush=True)
    return out


def register_jobs() -> None:
    """`keep_fresh` every hour at :KEEP_MINUTE, and once two minutes after a
    start (after the trudoyomkost store has warmed, `labor_kept.warm`).
    Mirrored in passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler, schedule_at
        get_scheduler().add_job(
            keep_fresh, trigger=CronTrigger(minute=KEEP_MINUTE, timezone=SCHEDULER_TZ),
            id="reports-keep-fresh", replace_existing=True)
        schedule_at("reports-keep-fresh-boot",
                    datetime.now(timezone.utc) + timedelta(seconds=BOOT_DELAY_S),
                    keep_fresh, args=("boot",))
        log.info("reports: jobs registered (hourly at :%02d)", KEEP_MINUTE)
    except Exception:  # noqa: BLE001
        log.exception("reports: could not register the jobs")


class ExportIn(BaseModel):
    month: str = ""
    factory: PlantsField = None
    shift: Optional[int] = None
    managers: list[int] = []
    fmt: str = "pdf"
    lang: str = "uz"
    title: str = ""
    subtitle: str = ""
    filename: str = ""
    caption: str = ""
    # Only the sections the reader has on screen, in the screen's order; empty
    # = every one of them.
    sections: list[str] = []
    # What the screen PRINTED, in the reader's language — see
    # `services/reports.doc_blocks`.
    words: dict = {}
    # Each block's cells as the page formatted them, keyed
    # "<section>.<block>.<row key>". A figure the page prints «—» is «—» in the
    # file: one number, two places, never two spellings of it.
    display: dict = {}
    # Each table's rows in the order the reader put them on screen, keyed
    # "<section>.<block>" → [row key, …]. Absent (an older tab) = the
    # server's order.
    order: dict = {}
    # Each row's change cell as the page printed it, keyed like `display`.
    deltas: dict = {}


@router.post("/export.{fmt}")
def export_report(
    fmt: str,
    request: Request,
    body: ExportIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """The report as a document — a browser downloads it, inside Telegram it
    lands in the caller's chat (app/xlsx_delivery.py).

    The figures are REBUILT here through each page's own code; the client sends
    the words and how it printed each cell. A format the builder does not know
    is refused rather than quietly swapped for another."""
    fmt = (fmt or body.fmt or "pdf").lower().strip()
    if fmt not in FORMATS:
        raise HTTPException(status_code=400,
                            detail={"code": "bad_format",
                                    "message": f"format must be one of {', '.join(FORMATS)}"})
    m = _month(body.month)
    if body.shift not in (None, 1, 2):
        raise HTTPException(status_code=400, detail="shift must be 1 or 2")
    mids = _ids(body.managers)
    # The KEPT build — the one the screen is showing — then a DEEP COPY of the
    # sections wanted, because the document's own formatting is written onto
    # the rows and the kept answer is shared with every other reader.
    kept = _report(db, payload, m, body.factory, body.shift, mids)
    want = [s for s in (body.sections or []) if s in reports.SECTIONS]
    order = {k: i for i, k in enumerate(want)} if want else None
    secs = [s for s in kept.get("sections") or []
            if order is None or s["key"] in order]
    if order is not None:
        secs.sort(key=lambda s: order[s["key"]])
    pay = {**kept, "sections": deepcopy(secs)}
    _apply_display(pay, body.display)
    _apply_order(pay, body.order)
    if isinstance(body.deltas, dict) and body.deltas:
        pay["_deltas"] = {str(k): str(v)[:40] for k, v in body.deltas.items()}

    title = (body.title or f"Hisobot — {reports.ym(m)}").strip()
    blocks = reports.doc_blocks(pay, body.words or {})
    if not blocks:
        raise HTTPException(status_code=409,
                            detail={"code": "empty", "message": "nothing to export"})
    try:
        ext, mime, data = assistant_documents.build(fmt, title, body.subtitle, blocks, body.lang)
    except assistant_documents.DocError as exc:
        raise HTTPException(status_code=500,
                            detail={"code": "build_failed", "message": str(exc)})

    stem = (body.filename or f"hisobot-{reports.ym(m)}").strip() or f"hisobot-{reports.ym(m)}"
    fname = assistant_documents.safe_filename(stem)
    if not fname.lower().endswith("." + ext):
        fname = f"{fname}.{ext}"
    resp = deliver_file(request, payload, fname, data, mime,
                        body.caption or f"📄 {title}")
    action_log.enrich(target_kind="report", target_id=fname, target_name=title,
                      details=[("file", fname), ("format", fmt), ("month", reports.ym(m)),
                               ("size", len(data)),
                               ("sections", len(pay.get("sections") or []))])
    return resp


def _apply_order(pay: dict, order: dict) -> None:
    """Lay each table's rows out in the order the reader chose on screen. A row
    the list does not name keeps its place after the named ones, so a figure is
    never dropped from the file for being missing from a stale order."""
    if not isinstance(order, dict) or not order:
        return
    for sec in pay.get("sections") or []:
        for b in sec.get("blocks") or []:
            keys = order.get(f"{sec['key']}.{b['key']}")
            if not isinstance(keys, list) or not keys:
                continue
            pos = {str(k): i for i, k in enumerate(keys)}
            rows = b.get("rows") or []
            named = sorted((r for r in rows if str(r.get("key")) in pos),
                           key=lambda r: pos[str(r.get("key"))])
            b["rows"] = named + [r for r in rows if str(r.get("key")) not in pos]


def _apply_display(pay: dict, display: dict) -> None:
    """Put the page's own formatting on each row, so the document prints the
    cells the reader saw. A key the client did not send keeps the raw figures
    — the file is then still right, only less prettily spelled."""
    if not display:
        return
    for sec in pay.get("sections") or []:
        for b in sec.get("blocks") or []:
            key = f"{sec['key']}.{b['key']}"
            for r in b.get("rows") or []:
                got = display.get(f"{key}.{r['key']}")
                if isinstance(got, list):
                    r["display"] = got
            # A block with a table per month («departments») keys its cells by
            # the month too.
            for mo in b.get("months") or []:
                for r in mo.get("rows") or []:
                    got = display.get(f"{key}.{mo['ym']}.{r['key']}")
                    if isinstance(got, list):
                        r["display"] = got
