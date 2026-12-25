from datetime import date, datetime, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.permissions import require_page
from app.security import require_auth
from app.models import Manager, Attendance, ProductionData, HeadcountData, DowntimeData, DayApproval
from app.services.day_state import confirmed_pairs
from app.services.kpi_calculator import compute_metrics
from app.services import factory_scope
from app.services.factory_scope import empty_scope, plants_query, scoped_manager_ids
from app.services import idle_source, unit_twins, zagruzka_source
from app.services.name_map import sheet_alias_map
from app.services.sheets_reader import OJIDANIYA_ONLY_CATS
from app.services.shared_build import SharedBuild

router = APIRouter(prefix="/api", tags=["brigadirs"])

# /api/brigadirs and /api/summary: viewers asking for the same scope and
# period at once share one build (`services/shared_build`, never a stale one).
_SHARED = SharedBuild()


def _scope_key(scoped) -> Optional[tuple]:
    return None if scoped is None else tuple(sorted(int(m) for m in scoped))


def _closed_pairs(db: Session, date_from: date, date_to: date, manager_ids: list[int]) -> set:
    """(manager_id, date) pairs where the supervisor has closed the day (DayApproval exists).
    Unlike confirmed_pairs, this includes days that still have pending requests — appropriate
    for aggregate metric averages where the exact headcount fluctuation is negligible."""
    q = db.query(DayApproval.manager_id, DayApproval.date).filter(
        DayApproval.date >= date_from,
        DayApproval.date <= date_to,
    )
    if manager_ids:
        q = q.filter(DayApproval.manager_id.in_(manager_ids))
    return set(q.all())


def build_metrics_list(
    db: Session,
    date_from: date,
    date_to: date,
    shift: Optional[int],
    manager_ids: Optional[list[int]],
    use_confirmed_only: bool = False,
    require_closed: bool = True,
):
    # A unit whose загрузка is switched OFF on its profile page
    # (`managers.zagruzka_on`) takes no part in it: every table, card and
    # average built here — /zagruzka, Overview, /summary, the brigadir profile
    # — leaves it out. Nothing is deleted; switching it back on restores it.
    managers = db.query(Manager).filter(Manager.archived.is_(False),
                                        Manager.zagruzka_on.is_(True))
    if shift:
        managers = managers.filter(Manager.shift == shift)
    if manager_ids:
        managers = managers.filter(Manager.id.in_(manager_ids))
    managers = managers.all()
    # Sheet data (production/headcount/downtime) spells brigadirs in either
    # alphabet; accept every known spelling (canonical + Cyrillic overrides) and
    # resolve each sheet row back to the canonical Manager.name.
    alias = sheet_alias_map(db, (m.name for m in managers))
    manager_names = set(alias.keys())

    all_dates = []
    cur = date_from
    while cur <= date_to:
        all_dates.append(cur.strftime("%d.%m.%Y"))
        cur += timedelta(days=1)

    # Production data from DB
    prod_rows = db.query(ProductionData).filter(
        ProductionData.manager_name.in_(manager_names),
        ProductionData.date.in_(all_dates),
    ).all()
    plan_data: dict[str, dict[str, float]] = {}
    actual_data: dict[str, dict[str, float]] = {}
    for r in prod_rows:
        canon = alias.get(r.manager_name, r.manager_name)
        plan_data.setdefault(canon, {})[r.date] = float(r.prod_plan or 0)
        actual_data.setdefault(canon, {})[r.date] = float(r.prod_actual or 0)

    # Headcount data from DB
    hc_rows = db.query(HeadcountData).filter(
        HeadcountData.manager_name.in_(manager_names),
        HeadcountData.date.in_(all_dates),
    ).all()
    hc_data: dict[str, dict[str, float]] = {}
    for r in hc_rows:
        canon = alias.get(r.manager_name, r.manager_name)
        hc_data.setdefault(canon, {})[r.date] = float(r.official_hc or 0)

    # Downtime data from DB
    dt_rows = db.query(DowntimeData).filter(
        DowntimeData.manager_name.in_(manager_names),
        DowntimeData.date.in_(all_dates),
    ).all()
    dt_total: dict[str, dict[str, float]] = {}
    dt_by_cat: dict[str, dict[str, dict]] = {}
    for r in dt_rows:
        canon = alias.get(r.manager_name, r.manager_name)
        by_cat = r.by_category or {}
        # Ojidaniya-only categories (OJIDANIYA_ONLY_CATS, which is the ONE
        # list) are analytics for the /downtime page alone — they must not
        # depress the загрузка KPIs, so both the total and the breakdown lose
        # them here. Cat I (waiting for the previous shift to finish) left that
        # list on 2026-08-22 and Cat H (cleaning) on 2026-10-16; it is EMPTY
        # today, so every category counts here like any other stoppage.
        extra = sum(float(by_cat.get(c) or 0) for c in OJIDANIYA_ONLY_CATS)
        dt_total.setdefault(canon, {})[r.date] = max(float(r.total_minutes or 0) - extra, 0.0)
        dt_by_cat.setdefault(canon, {})[r.date] = {
            k: v for k, v in by_cat.items() if k not in OJIDANIYA_ONLY_CATS
        }

    # Every unit reads the headcount-weighted mean of its cells' interval
    # unions from `idle_source.CELLS_FROM` on — earlier where the register
    # switched one by hand — and the sheet row is OVERRIDDEN on every such day,
    # present or not. A day with no derived figure (no counted attendance on
    # any cell) is 0, never the sheet: from that day the sheet is not a source,
    # and letting it answer the gaps would make one figure come from two places
    # nobody can tell apart. Days before it keep the sheet.
    # The Ojidaniya-only categories are already out of `total` (dropped
    # before the union) and are stripped from the breakdown here, exactly as
    # the sheet rows above.
    #
    # Keyed by unit ID, never by name: one person may run a unit on each shift
    # (`unit_twins`), and under one name the second unit's figure — a 0 on a day
    # it did not work — overwrote the first's (Artikova Masuda, 2026-12).
    unit_dt: dict[tuple[int, str], tuple[float, dict]] = {}
    units = idle_source.cell_units(db)
    switched, lo = idle_source.switched_in_range(
        units, (m.id for m in managers), date_from, date_to)
    if switched:
        derived = idle_source.unit_downtime(db, switched, lo, date_to)
        for mid in switched:
            for d_str in all_dates:
                d_obj = datetime.strptime(d_str, "%d.%m.%Y").date()
                if not idle_source.uses_cells(units, mid, d_obj):
                    continue
                row = derived.get((mid, d_obj.isoformat()))
                unit_dt[(mid, d_str)] = (
                    float(row["total"]) if row else 0.0,
                    {k: v for k, v in row["by_category"].items()
                     if k not in OJIDANIYA_ONLY_CATS} if row else {},
                )

    # ── The two загрузка inputs from the «Zagruzka fayli» page ─────────────
    # From `zagruzka_source.ZAGRUZKA_FROM` (2026-09-02) «Одам сони» and
    # «Трудоёмкость» come from the production page instead of the two Google
    # Sheet tabs — the operator's directive. The formula below is untouched;
    # only where these three numbers come from changes, and only for days on
    # or after the floor. A unit-day with no TYPED people, or with no
    # trudoyomkost the catalog can answer, is left at 0 and computes nothing:
    # that blank is the warning, and `hc_required` is what stops a headcount
    # of 0 producing a utilisation out of the attendance correction alone.
    z_lo = zagruzka_source.range_start(date_from, date_to)
    z_people: dict = {}
    z_labor: dict = {}
    if z_lo is not None and managers:
        z_ids = [m.id for m in managers]
        z_people = zagruzka_source.unit_people(
            zagruzka_source.typed_people(db, z_ids, z_lo, date_to))
        z_labor = zagruzka_source.unit_labor(db, z_ids, z_lo, date_to)

    # Gate: only include days the supervisor has closed. When use_confirmed_only=True
    # (used for individual profile pages) we additionally require all requests to
    # be processed; for aggregate averages we only require the day to be closed.
    # require_closed=False drops the closure gate entirely (attendance-only) —
    # used by the fleet-trend heatmap fetch so uploaded-but-unclosed days still
    # plot as (unconfirmed) points instead of holes.
    mgr_ids = [m.id for m in managers]
    if use_confirmed_only:
        allowed = confirmed_pairs(db, date_from, date_to, mgr_ids)
    elif require_closed:
        allowed = _closed_pairs(db, date_from, date_to, mgr_ids)
    else:
        allowed = None
    has_days = None if allowed is None else {mid for mid, _d in allowed}

    # Every unit's attendance for the whole period in ONE read of the six
    # columns `compute_metrics` reads, grouped by unit and day here. It was one
    # query per unit building a full ORM object per row — tens of thousands of
    # them for a fortnight of the plant, the cost the leaders board shed on
    # 2026-10-07; a Row answers `r.hours_worked` … exactly as the object did.
    att_units = [m.id for m in managers if has_days is None or m.id in has_days]
    att_by_unit: dict = {}
    if att_units:
        for r in db.query(
            Attendance.manager_id, Attendance.date, Attendance.job_title,
            Attendance.hours_worked, Attendance.is_supervisor,
            Attendance.early_arrival_min, Attendance.worker_name, Attendance.hc_weight,
        ).filter(
            Attendance.manager_id.in_(att_units),
            Attendance.date >= date_from,
            Attendance.date <= date_to,
        ):
            att_by_unit.setdefault(r.manager_id, {}).setdefault(r.date, []).append(r)

    results = []
    for mgr in managers:
        if has_days is not None and mgr.id not in has_days:
            continue
        att_by_day = att_by_unit.get(mgr.id, {})
        for d_str in all_dates:
            d_obj = datetime.strptime(d_str, "%d.%m.%Y").date()
            if allowed is not None and (mgr.id, d_obj) not in allowed:
                continue
            att_rows = att_by_day.get(d_obj)
            if not att_rows:
                continue

            on_prod = zagruzka_source.uses_production(d_obj)
            if on_prod:
                iso = d_obj.isoformat()
                plan, actual = z_labor.get((mgr.id, iso), (0.0, 0.0))
                hc = z_people.get((mgr.id, iso), 0.0)
            else:
                plan = plan_data.get(mgr.name, {}).get(d_str, 0.0)
                actual = actual_data.get(mgr.name, {}).get(d_str, 0.0)
                hc = hc_data.get(mgr.name, {}).get(d_str, 0.0)

            idle = unit_dt.get((mgr.id, d_str))
            if idle is None:                 # a day still on the sheet
                idle = (dt_total.get(mgr.name, {}).get(d_str, 0.0),
                        dt_by_cat.get(mgr.name, {}).get(d_str, {}))

            m = compute_metrics(
                manager_id=mgr.id,
                manager_name=mgr.name,
                shift=mgr.shift,
                date=d_str,
                attendance_rows=att_rows,
                prod_plan=plan,
                prod_actual=actual,
                official_hc=hc,
                equip_downtime=idle[0],
                downtime_by_cat=idle[1],
                hc_required=on_prod,
                basis="production" if on_prod else "sheet",
            )
            results.append(m)

    return results


@router.get("/managers/all")
def list_all_managers(db: Session = Depends(get_db), payload: dict = Depends(require_auth)):
    """Returns active managers as {manager_id, name, shift, factory_id} for
    filter dropdowns. Archived units are hidden everywhere (their data stays
    stored). The old public /managers registration picker is gone — registration
    lists now come from the initData-gated /api/profiles/registration-options.

    ``factory_id`` rides along so a supervisor picker can narrow itself to the
    factory tab the page is on: offering a supervisor who cannot appear under
    the current tab is an option that silently produces an empty page.

    ``zagruzka_on`` rides along for the same reason: a загрузка page's picker
    drops a unit whose загрузка is switched off (`build_metrics_list` skips
    it, so picking it could only ever show an empty page). Every other page
    keeps listing it.

    A top-manager pinned to one plant (`factory_scope.viewer_unit_ids`,
    2026-11-26) is offered that plant's units only — every picker this feeds
    then names nobody they may not read."""
    q = (
        db.query(Manager.id, Manager.name, Manager.shift, Manager.factory_id,
                 Manager.zagruzka_on)
        .filter(Manager.archived.is_(False))
    )
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:
        q = q.filter(Manager.id.in_(plant or [factory_scope.NO_UNIT]))
    rows = q.order_by(Manager.name).all()
    # `label` is what a picker prints: the name, with the shift on it for a
    # person who runs a unit on each (two options must not read the same).
    # `name` stays the bare name — pages match rows by it.
    labels = unit_twins.shift_labels(db)
    # `service`: a unit with the загрузка off and no production at all — a
    # plan page's picker drops it (`production._service_unit_ids`).
    from app.routers import production
    service = production._service_unit_ids(db)
    return [{"manager_id": r.id, "name": r.name, "label": labels.get(r.id, r.name),
             "shift": r.shift,
             "factory_id": r.factory_id, "zagruzka_on": bool(r.zagruzka_on),
             "service": r.id in service}
            for r in rows]


@router.get("/brigadirs")
def list_brigadirs(
    date_from: date = Query(default=None),
    date_to: date = Query(default=None),
    shift: Optional[int] = Query(default=None),
    manager_id: List[int] = Query(default=[]),
    # Which plant. Omitted / null = «All factories». A supervisor or leader is
    # pinned to their own regardless of what they send (factory_scope).
    factory=Depends(plants_query),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("overview", "zagruzka", "leaderboard", "shift-daily")),
):
    if not date_to:
        date_to = date.today()
    if not date_from:
        date_from = date_to - timedelta(days=1)

    scoped = scoped_manager_ids(db, payload, factory, manager_id)
    if empty_scope(scoped):
        return []

    return _SHARED.run(
        ("units", _scope_key(scoped), date_from, date_to, shift),
        lambda: aggregate_units(build_metrics_list(db, date_from, date_to, shift, scoped),
                                unit_twins.shift_labels(db)),
        before_wait=db.rollback)


def aggregate_units(metrics, labels: Optional[dict] = None) -> list[dict]:
    """One row per unit over the period — what /api/brigadirs returns. Its own
    function so /api/heatmap can build the same rows out of the metrics it has
    already computed (`?units=1`, /zagruzka's funnel) instead of the page
    asking for the whole загрузка a second time. `labels` (`unit_twins.
    shift_labels`) names a unit that shares its person's name with another
    unit «Name · N-smena», as the heatmap's rows do."""
    labels = labels or {}
    agg: dict = {}
    for m in metrics:
        if m.manager_id not in agg:
            agg[m.manager_id] = {
                "manager_id": m.manager_id,
                "name": labels.get(m.manager_id, m.manager_name),
                "shift": m.shift,
                "net_utils": [],
                "baseline_utils": [],
                "adjusted_utils": [],
                "after_idle_utils": [],
                "after_early_utils": [],
                "diff_hrs": [],
                "official_hcs": [],
                "verifix_hcs": [],
                "early_totals": [],
                "idle_totals": [],
                # Raw components — averaged so the formula popups can show numbers
                "prod_actuals": [],
                "prod_plans": [],
                "verifix_labors": [],
                "effective_hcs": [],
                "avail_mins": [],
                "early_arrivals": [],
            }
        a = agg[m.manager_id]
        # A day on the production basis that produced no загрузка — nobody typed
        # the people, or the catalog cannot answer the trudoyomkost — contributes
        # NOTHING to the averages those two inputs feed. It still exists (the
        # unit keeps its row and reads «No Data»), and it still contributes the
        # facts that do not depend on them: its ojidaniya, its attendance
        # headcount and the labor those hours represent. Averaging a headcount
        # of 0 into a unit's fortnight would make a missing number look like a
        # small one. Deliberately gated on `basis`, so the sheet path is
        # untouched.
        blank = m.basis == "production" and m.net_util is None
        if m.net_util is not None:
            a["net_utils"].append(m.net_util)
        if m.baseline_util is not None:
            a["baseline_utils"].append(m.baseline_util)
        if m.adjusted_util is not None:
            a["adjusted_utils"].append(m.adjusted_util)
        if m.after_idle_util is not None:
            a["after_idle_utils"].append(m.after_idle_util)
        if m.after_early_util is not None:
            a["after_early_utils"].append(m.after_early_util)
        a["verifix_hcs"].append(m.verifix_hc)
        a["idle_totals"].append(m.equip_downtime)
        a["verifix_labors"].append(m.verifix_labor)
        if blank:
            continue
        if m.difference_hrs is not None:
            a["diff_hrs"].append(m.difference_hrs)
        a["official_hcs"].append(m.official_hc)
        a["early_totals"].append(m.avg_early_arrival * max(m.official_hc, 1))
        a["prod_actuals"].append(m.prod_actual)
        a["prod_plans"].append(m.prod_plan)
        if m.effective_hc is not None:
            a["effective_hcs"].append(m.effective_hc)
        if m.avail_min is not None:
            a["avail_mins"].append(m.avail_min)
        a["early_arrivals"].append(m.avg_early_arrival)

    def avg(lst):
        return round(sum(lst) / len(lst), 4) if lst else None

    out = []
    for a in sorted(agg.values(), key=lambda x: avg(x["net_utils"]) or 0, reverse=True):
        net = avg(a["net_utils"])
        baseline = avg(a["baseline_utils"])
        off_hc = round(avg(a["official_hcs"]) or 0)
        ver_hc = round(avg(a["verifix_hcs"]) or 0)

        status = "No Data"
        if net is not None:
            if net >= 1.05:
                status = "Over Capacity"
            elif net >= 0.95:
                status = "On Track"
            elif net >= 0.90:
                status = "Monitor"
            else:
                status = "Needs Attention"

        out.append({
            "manager_id": a["manager_id"],
            "name": a["name"],
            "shift": a["shift"],
            "net_util": net,
            "baseline_util": baseline,
            "adjusted_util": avg(a["adjusted_utils"]),
            "after_idle_util": avg(a["after_idle_utils"]),
            "after_early_util": avg(a["after_early_utils"]),
            "diff_hrs": avg(a["diff_hrs"]),
            "official_hc": off_hc,
            "verifix_hc": ver_hc,
            "hc_mismatch": abs(off_hc - ver_hc) > 2,
            "early_flagged": any(e > 110 for e in a["early_totals"]),
            "equip_downtime": round(avg(a["idle_totals"]) or 0, 2),
            "idle_flagged": any(i > 50 for i in a["idle_totals"]),
            "status": status,
            # Averaged raw components for the "how it's calculated" popups
            "prod_actual": avg(a["prod_actuals"]),
            "prod_plan": avg(a["prod_plans"]),
            "verifix_labor": avg(a["verifix_labors"]),
            "effective_hc": avg(a["effective_hcs"]),
            "avail_min": avg(a["avail_mins"]),
            "avg_early_arrival": avg(a["early_arrivals"]),
        })

    return out


@router.get("/summary")
def get_summary(
    date_from: date = Query(default=None),
    date_to: date = Query(default=None),
    shift: Optional[int] = Query(default=None),
    manager_id: List[int] = Query(default=[]),
    factory=Depends(plants_query),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("overview")),
):
    if not date_to:
        date_to = date.today()
    if not date_from:
        date_from = date_to - timedelta(days=1)

    scoped = scoped_manager_ids(db, payload, factory, manager_id)
    return _SHARED.run(("summary", _scope_key(scoped), date_from, date_to, shift),
                       lambda: _summary(db, date_from, date_to, shift, scoped),
                       before_wait=db.rollback)


def _summary(db: Session, date_from: date, date_to: date, shift: Optional[int], scoped) -> dict:
    metrics = [] if empty_scope(scoped) else build_metrics_list(
        db, date_from, date_to, shift, scoped)

    # Collect all net_util values per manager, then average per manager
    per_mgr: dict[int, list[float]] = {}
    for m in metrics:
        if m.net_util is not None:
            per_mgr.setdefault(m.manager_id, []).append(m.net_util)

    vals = [round(sum(v) / len(v), 4) for v in per_mgr.values()]
    return {
        "total_brigadirs": len(per_mgr),
        "avg_final_workload": round(sum(vals) / len(vals), 4) if vals else None,
        "count_over_100": sum(1 for v in vals if v >= 1.0),
        "count_under_90": sum(1 for v in vals if v < 0.90),
        # Total equipment downtime (minutes) over every supervisor/day in the period —
        # same basis as the dedicated Idle-time page's fleet total.
        "total_idle": round(sum(m.equip_downtime or 0 for m in metrics), 2),
    }


@router.get("/brigadir/{manager_id}")
def get_brigadir_profile(
    manager_id: int,
    date_from: date = Query(default=None),
    date_to: date = Query(default=None),
    db: Session = Depends(get_db),
    # Backs the BrigadirProfile page (overview/zagruzka) AND the Daily page's
    # performance block — supervisors only have "daily", so it must count here.
    _: dict = Depends(require_page("overview", "zagruzka", "daily")),
):
    if not date_to:
        date_to = date.today()
    if not date_from:
        date_from = date_to - timedelta(days=14)

    mgr = db.query(Manager).filter(Manager.id == manager_id).first()
    if not mgr:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Manager not found")

    metrics = build_metrics_list(db, date_from, date_to, None, [manager_id], use_confirmed_only=True)
    metrics.sort(key=lambda m: datetime.strptime(m.date, "%d.%m.%Y"))

    daily = []
    for m in metrics:
        daily.append({
            "date": m.date,
            "prod_plan": m.prod_plan,
            "prod_actual": m.prod_actual,
            "verifix_labor": m.verifix_labor,
            "labor_surplus": m.labor_surplus,
            "official_hc": m.official_hc,
            "verifix_hc": m.verifix_hc,
            "avg_early_arrival": m.avg_early_arrival,
            "equip_downtime": m.equip_downtime,
            "downtime_by_cat": m.downtime_by_cat,
            "baseline_util": m.baseline_util,
            "adjusted_util": m.adjusted_util,
            "after_idle_util": m.after_idle_util,
            "after_early_util": m.after_early_util,
            "net_util": m.net_util,
            "difference_hrs": m.difference_hrs,
            "status": m.status,
            "hc_mismatch": m.hc_mismatch,
            "early_flagged": m.early_flagged,
            "idle_flagged": m.idle_flagged,
            "diff_in_range": m.diff_in_range,
        })

    latest = metrics[-1] if metrics else None
    return {
        "manager_id": mgr.id,
        "name": mgr.name,
        # OFF = no загрузка is calculated for this unit, so the page says that
        # instead of drawing empty charts that read as «no data yet».
        "zagruzka_on": bool(mgr.zagruzka_on),
        "shift": mgr.shift,
        "daily": daily,
        "latest": {
            "prod_plan": latest.prod_plan if latest else None,
            "prod_actual": latest.prod_actual if latest else None,
            "verifix_labor": latest.verifix_labor if latest else None,
            "difference_hrs": latest.difference_hrs if latest else None,
            "official_hc": latest.official_hc if latest else None,
            "verifix_hc": latest.verifix_hc if latest else None,
            "labor_surplus": latest.labor_surplus if latest else None,
            "effective_hc": latest.effective_hc if latest else None,
            "avg_early_arrival": latest.avg_early_arrival if latest else 0,
            "equip_downtime": latest.equip_downtime if latest else 0,
            "baseline_util": latest.baseline_util if latest else None,
            "adjusted_util": latest.adjusted_util if latest else None,
            "after_idle_util": latest.after_idle_util if latest else None,
            "after_early_util": latest.after_early_util if latest else None,
            "net_util": latest.net_util if latest else None,
            "status": latest.status if latest else "No Data",
            "hc_mismatch": latest.hc_mismatch if latest else False,
            "early_flagged": latest.early_flagged if latest else False,
            "idle_flagged": latest.idle_flagged if latest else False,
            "diff_in_range": latest.diff_in_range if latest else True,
        } if latest else None,
    }
