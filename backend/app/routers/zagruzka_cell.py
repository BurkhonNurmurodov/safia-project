"""Per-CELL загрузка — a TEST twin of the /zagruzka page, computed for the
cells of ONE supervisor at a time, chosen on the page.

**It served exactly one hard-locked unit until 2026-09-07** («Suvonov Elshod
Of», #5) — it was a pilot and a single unit was the point. It serves EVERY unit
now (the operator's directive): the lock, its name regex and its id fallback
are gone, `?manager_id=` picks the unit and `_pick_manager` decides what a
viewer may pick through `scoped_manager_ids`, the same door every other
factory-aware page uses — so a supervisor or leader is pinned to their own unit
SERVER-SIDE, not by hiding a control. One unit at a time is deliberate and not
a leftover: the roll-up row, the reconciliation against the fleet figure and
every diagnostic below are statements about ONE unit, and a grid mixing several
could not carry any of them.

It runs the SAME formula as the fleet page (``services/kpi_calculator.compute_metrics``)
so the two are directly comparable; only the INPUTS are re-sourced from per-cell
tables instead of the per-supervisor sheet imports:

    input          fleet /zagruzka                 this page (per cell)
    ─────────────  ──────────────────────────────  ──────────────────────────────
    prod_plan      production_data.prod_plan       Σ pp_products.labor_time
    prod_actual    production_data.prod_actual       × pp_daily.plan_qty|actual_qty ÷ 60
                                                     over the cell's work centre:
                                                     its own GROUP's lines + an
                                                     even share of the ungrouped
                                                     rest (services/wc_group.py)
    official_hc    headcount_data.official_hc      O. SONI (N): from 2026-09-02
                                                     the TYPED «Bugungi fakt» pin
                                                     (pp_work_center_daily.people)
                                                     — its own group's pin, else an
                                                     even share of the whole-centre
                                                     one — and nothing else; before
                                                     that the pin, else ROUND(W×Q÷S)
                                                     exactly as pp_calc derives it
    attendance     attendance (verifix, per unit)  the SAME `attendance` rows,
                                                     split per cell by
                                                     Attendance.verifix_code
                                                     («Код подразделения»), with
                                                     cell_attendance as a per-day
                                                     fallback for days the daily
                                                     sheet does not cover
    equip_downtime downtime_data (sheet import)    the UNION of the STOPPED
                                                     cell_ojidaniya_intervals
                                                     ranges (legacy cell_ojidaniya
                                                     minutes for a day filed
                                                     before the interval model)

The cell↔production join is ``Cell.sap_code`` → ``pp_daily.work_center``; the
cell registry's SAP codes were normalised Cyrillic→Latin precisely so they match
the Production page's work-centre codes (see seed_cells_from_sheet.py).

Decisions taken with the user (2026-07-31), all deliberate:
  * ALL of the locked unit's cells are computed — ``Cell.in_load`` is ignored so
    that ticking cells for the real загрузка can never change this test page.
  * …except a cell ARCHIVED before the period's first day (2026-10-10, the
    operator: an archived cell was listed on days after it closed). It is not
    a row and takes no share of a work centre on such a period — the cell did
    not exist on any day shown. One archived INSIDE the period stays, since
    its earlier days are real. The left-out cells are named in
    `diagnostics.archived_cells`.
  * The formula's headcount is O. SONI, NOT штатка — the user corrected the
    first version, which fed штатка in. **From `zagruzka_source.ZAGRUZKA_FROM`
    (2026-09-02) it is the TYPED «Bugungi fakt» alone** (the operator's
    directive), which is also what the fleet загрузка now divides by — so the
    two pages cannot answer one cell-day with two different headcounts, and
    this page's reconciliation delta against the fleet should read ~0 from that
    date. A cell nobody typed reads BLANK, never 0: the blank is the warning.
    Counted in `diagnostics.no_typed_headcount`. Before the floor the derived
    ROUND(W × Q ÷ S) still answers, so history is untouched.
  * Ojidaniya = the UNION of the day's To'xtaganda (stopped) ranges, the
    Ojidaniya-only categories dropped BEFORE the union (2026-08-20; see the
    block that computes it). That list is `OJIDANIYA_ONLY_CATS` — EMPTY since
    2026-10-16, when Cat H followed Cat I into the загрузка, so every category
    counts here as on the fleet page. A crew-counted Tozalash («Tozalovchilar»,
    2026-09-29) enters as its SHARE of the cell's people
    (`idle_intervals.cell_share_minutes`) — the per-person minutes the fleet
    mean multiplies back by N — so the roll-up stays the fleet's twin.
    A not-stopped range never counts, here or anywhere else.
  * The unit's own row runs **/zagruzka's logic, not a sum of the cells**
    (the operator's directive, 2026-09-09). Its трудоёмкость is
    `zagruzka_source.unit_labor` and its headcount `unit_people` — the fleet's
    own functions, so the whole unit's minutes are counted against the TYPED
    pins alone, exactly as /zagruzka counts them — and its attendance is the
    unit's own rows. Three fleet rules could not be reproduced by adding the
    rows on screen up, and each of them moved the number: an untyped work
    centre's minutes count while its people do not, a work centre with no cell
    has no row to be summed, and a worker whose «Код подразделения» is blank is
    still on the unit's payroll. Ergashev Muxriddin on 07.09.2026 read 78%
    here against 572% there. The cells' own aggregate is still computed and
    published as `cells_sum`; the reconciliation card charts the two against
    each other, which is the question this page exists to ask.
    The ojidaniya deduction stays the HEADCOUNT-WEIGHTED mean of the cells,
    (N1*T1 + ... + Nn*Tn) / (N1 + ... + Nn) — the user's formula, 2026-08-20.
    N was the people who actually worked that cell that day; from
    `zagruzka_source.ZAGRUZKA_FROM` it is the cell's typed O. SONI, the same
    weight `idle_source` applies to the fleet figure.
  * **A work centre named by several cells is handed out by GROUP** (2026-09-14,
    the operator's directive; `services/wc_group.py` is THE rule). Each such
    cell carries a letter, and so do the catalog lines and the typed pins, so a
    cell reads its OWN group's трудоёмкость and «Bugungi fakt»; whatever no
    cell's letter claims (an ungrouped line, a whole-centre pin, an orphan
    letter) is split EVENLY between the work centre's cells. A work centre whose
    cells carry no letter is therefore split exactly as it was from 2026-09-09
    to 2026-09-14 — evenly, never by attendance, because
    `zagruzka_source.cell_people` splits the same typed number the same way for
    the ojidaniya weight and one split must not have two spellings. Handing each
    cell the WHOLE work centre (before 2026-09-09) measured one line's entire
    production against a fraction of its people — the ±1000% cells. Every input
    row says which reading it got (`wc_split` none | group | even, `wc_share`,
    `wc_cells`, `wc_group`) and the diagnostics name the work centres still
    split evenly (`shared_work_centers` — lettered ones included until some
    cell's letter is named by a line or a typed pin), the ones really handed out
    by group (`grouped_work_centers`), their ungrouped lines and orphan letters.
    Cells meet work centres through `wc_group.cells_by_wc` (unit + normalised
    code), the match every other per-cell reader uses. A cell's letter is read
    per DAY (`cell_links.letter_on`, 2026-10-26): a move, the letter the catalog
    follow gave a staying sibling or a retroactive follow's mark re-letters a
    cell from its own day, so a range across it splits each day by that day's
    letters — the split, the pins, `wc_split`, each input's `wc_group` and the
    orphan letters alike; `cells[]` prints the letter of the cell's last day
    here. A row's `wc_split` asks the lines of the catalog ITS day had, so a
    catalog edit that re-letters a line inside the range is judged per day too.
  * A missing input is a plain zero, not a marker: no ojidaniya row for a day
    means downtime 0, exactly like a genuinely clean day.
  * Attendance rows are filtered by the same ``is_direct_role`` rule as the fleet
    page; the titles that got excluded are reported in ``diagnostics`` so a
    spelling drift in the cell export can't silently zero a cell.
  * Attendance comes from the DAILY «Davomat» upload (2026-08-14). It writes
    ``Attendance.verifix_code``, so the everyday factory-wide file already
    carries the cell dimension — no separate per-cell upload is needed, and the
    page now covers every day the factory uploads. ``cell_attendance`` survives
    as a per-DAY fallback for the days that predate that column. Which source
    fed each day is reported in ``diagnostics.attendance_sources``.
  * No day-close gate. Per-cell data has no DayApproval / EditRequest flow, so
    every day that carries data is shown.

Admin-only: the ``zagruzka-cell`` page key defaults to no roles. Nothing here
writes, and no existing pipeline reads it.
"""
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    Attendance, Cell, CellAttendance, CellOjidaniya, CellOjidaniyaInterval,
    Manager, PPDaily, PPLineDaily, PPDaySetting, PPWorkCenterDaily,
    RoleProfile,
)
from app.permissions import require_page
from app.routers.brigadirs import build_metrics_list
from app.services import (cell_archive, cell_links, idle_source, pp_catalog, sap_qty, wc_group,
                          zagruzka_source)
from app.services.factory_scope import empty_scope, plants_query, scoped_manager_ids
from app.routers.production import _constants as _pp_constants, _unit_per_head
from app.services import idle_intervals
from app.services.kpi_calculator import compute_metrics, is_direct_role
from app.services.pp_calc import (_round_half_up, daily_key, line_keys, line_minutes,
                                  line_minutes_by_group, takes_sap)
from app.services.sheets_reader import OJIDANIYA_ONLY_CATS

router = APIRouter(prefix="/api/zagruzka-cell", tags=["zagruzka-cell"])

PAGE = "zagruzka-cell"

# Excel ROUND-trip constant shared with pp_calc: labor_time is seconds/unit.
_SEC_PER_MIN = 60.0


def _pick_manager(db: Session, payload: dict, manager_id: Optional[int],
                  factory: Optional[int]) -> tuple[Manager, list[Manager]]:
    """Which unit the page is showing, and which units the viewer may pick.

    Until 2026-09-07 this page was HARD-LOCKED to one supervisor («Suvonov
    Elshod Of», unit 5) — it was a test twin of the fleet page and a single
    unit was the whole point. It serves every unit now (the operator's
    directive), so the lock, its name regex and its id fallback are gone.

    The list is `scoped_manager_ids`, the same door the fleet загрузка page
    uses, so the scope is decided SERVER-SIDE and not by hiding a control —
    `?manager_id=` is typeable. That scope is the PLANT lock, exactly as on
    /zagruzka: a supervisor, leader or shift-manager is pinned to their own
    factory whatever `?factory=` says, and inside it they may read any unit,
    while admin and top-manager switch plants freely. Deliberately not
    narrowed to a viewer's OWN unit: the sibling fleet page does not do that
    either, and a per-cell twin that is stricter than the page it reconciles
    against cannot be reconciled against it.

    An out-of-scope or unknown pick falls back to the first unit the viewer may
    see rather than 403-ing — the page remembers its pick, and a stale one must
    not lock somebody out of a page they can otherwise read.

    Returns (chosen, pickable). Raises 404 only when the viewer may see NO
    unit at all, so the page renders a message instead of an empty grid that
    reads as "this unit produced nothing".
    """
    scoped = scoped_manager_ids(db, payload, factory, [])
    if empty_scope(scoped):
        raise HTTPException(
            status_code=404,
            detail="No unit is visible to you under the current factory filter.",
        )
    # A unit whose загрузка is switched OFF has none to reconcile here.
    q = db.query(Manager).filter(Manager.archived.is_(False), Manager.zagruzka_on.is_(True))
    if scoped is not None:
        q = q.filter(Manager.id.in_(scoped))
    units = q.order_by(Manager.name).all()
    if not units:
        raise HTTPException(status_code=404, detail="No active unit is visible to you.")
    if manager_id is not None:
        for m in units:
            if m.id == manager_id:
                return m, units
    return units[0], units


def _parse_range(date_from: Optional[date], date_to: Optional[date]) -> tuple[date, date]:
    if not date_to:
        date_to = date.today()
    if not date_from:
        date_from = date_to - timedelta(days=13)
    if date_from > date_to:
        raise HTTPException(status_code=400, detail="date_from must not be after date_to")
    if (date_to - date_from).days > 120:
        raise HTTPException(status_code=400, detail="Range is limited to 120 days")
    return date_from, date_to


def _cell_label(c: Cell) -> str:
    """Row key for the grid: the verifix CODE and nothing else.

    The workshop name used to be appended, which is the regression the
    «A cell is its CODE» directive (2026-08-29) exists to prevent — the names
    are long, they truncate to nothing in a grid row, and two cells share one
    («Холодная ягода» is both 1611 and 1622), so a reader holding only the name
    cannot tell them apart while the code always can. `verifix_code` is unique
    platform-wide, so it is also a safe key now that the page serves every
    unit."""
    return c.verifix_code or f"#{c.id}"


@router.get("")
def cell_zagruzka(
    date_from: date = Query(default=None),
    date_to: date = Query(default=None),
    # Which unit. Omitted (or one the viewer may not see) = the first unit in
    # their own scope — never a 403, because the page remembers the last pick
    # and a stale one must not lock somebody out of a page they can read.
    manager_id: Optional[int] = Query(default=None),
    # Which plant. Omitted / null = «All factories»; supervisors and leaders are
    # pinned to their own by the server (services/factory_scope).
    factory=Depends(plants_query),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """The whole page in one payload: a cells × dates grid in the same shape
    /api/heatmap returns (so ComparisonTable and HeatmapChart consume it
    verbatim), plus the raw inputs behind every number, a rolled-up totals row,
    the fleet page's figure for the same unit to reconcile against, and
    `units` — the supervisors this viewer may switch between."""
    date_from, date_to = _parse_range(date_from, date_to)
    mgr, pickable = _pick_manager(db, payload, manager_id, factory)
    units = [{"manager_id": m.id, "name": m.name, "shift": m.shift,
              "factory_id": m.factory_id} for m in pickable]

    dates = []
    cur = date_from
    while cur <= date_to:
        dates.append(cur)
        cur += timedelta(days=1)
    date_keys = [d.strftime("%d.%m.%Y") for d in dates]
    _by_key = dict(zip(date_keys, dates))

    # ── The unit's cells. in_load is deliberately ignored (see module docstring).
    # A cell archived before the first day shown is left out — it did not
    # exist on any of them — and named in the diagnostics (`cell_archive`).
    #
    # A cell belongs to the unit only on the days it stood in it (`cell_links`,
    # 2026-10-12): one that has since moved to another brigadir is still read
    # here for its days in this unit, and one that moved in is blank before it
    # arrived (`member` below). With no cell moved, the same list as before.
    cells, archived_out = [], []
    _cur_cells = (db.query(Cell).filter(Cell.manager_id == mgr.id)
                  .order_by(Cell.verifix_code).all())
    _all_cells = idle_source.cells_with_moved(db, _cur_cells, [mgr.id], date_from, date_to)
    if _all_cells is not _cur_cells:
        _all_cells = sorted(_all_cells, key=lambda c: (c.verifix_code is None,
                                                       c.verifix_code or ""))
    for c in _all_cells:
        if cell_archive.alive(c, date_from):
            cells.append(c)
        else:
            # The archive DAY (the last day it existed): the day before the run
            # of archived days covering `date_from` — a restored cell has no
            # `archived_at` any more but is still gone on those days.
            _gone = cell_archive.dead_from(c, date_from)
            archived_out.append({"code": c.verifix_code,
                                 "date": ((_gone - timedelta(days=1)).isoformat()
                                          if _gone else None)})
    # Did the cell stand in this unit on `d`? Always, unless a cell here changed
    # brigadir from the first day shown on — then the dated link answers.
    _on_day = (cell_links.OnDay(cells)
               if cell_links.changed_since("manager_id", date_from) & {c.id for c in cells}
               else None)

    def member(cid: int, d) -> bool:
        return _on_day is None or _on_day.units(d).get(cid) == mgr.id

    if _on_day is not None:
        # A cell that stood in this unit on NONE of the days shown (it moved in
        # after the period) has no row here — the rule an archived cell follows.
        cells = [c for c in cells if any(member(c.id, d) for d in dates)]

    # …and every cell is read with the work-centre LETTER it carried on EACH day
    # (`cell_links.letter_on`, 2026-10-26): a move that took a letter away, the
    # letter the catalog follow gave a staying sibling, a retroactive follow's
    # mark (no unit change at all) — each counts from its own day, so the days
    # before it split by the letters they were typed and planned under, and a
    # range read across it answers each day as a read of that day alone. Until
    # then a cell wore ONE letter for the whole range (its last day's here).
    # Only a cell whose letter history has an entry after the first day shown
    # is looked up; every other cell — every cell of a range nobody re-lettered
    # — reads its column, so such a range answers byte for byte as before.
    _relettered = cell_links.relettered_since(date_from) & {c.id for c in cells}

    def letter(c, d) -> Optional[str]:
        """The cell's letter on `d` (None without one)."""
        return (cell_links.letter_on(c, d) if c.id in _relettered else c.wc_group) or None

    # The letter each cell's ROW prints (`cells[]`, one per cell for the range):
    # the one it carried on its last day here.
    latest_letter = {c.id: letter(c, max(d for d in dates if member(c.id, d))) for c in cells}
    if not cells:
        return {
            "manager": {"id": mgr.id, "name": mgr.name, "shift": mgr.shift},
            "dates": date_keys, "managers": [], "data": {}, "cells": [],
            "units": units,
            "inputs": {}, "totals": {}, "fleet": {},
            "diagnostics": {
                "cells_without_sap": [],
                "work_centers_without_cell": [],
                "excluded_job_titles": [],
                "archived_cells": archived_out,
                "note": ("Every cell of this unit was archived before this period."
                         if archived_out else "This unit has no registered cells."),
            },
        }

    # ── Who ANSWERS for each cell. The code is the cell's name (the «A cell is
    # its CODE» directive) and the second fact beside it is the LEADER, never
    # the workshop — so the grids can read «7213 · Maksumov Sanjar» where a
    # four-digit code on its own says nothing to somebody who does not already
    # know the shopfloor. One query for the whole unit, never one per cell; the
    # RAW name travels, because the client transliterates it with `tl` before
    # joining it to the code with `cellLabel`.
    leader_names: dict[int, str] = {}
    _leader_ids = {c.leader_id for c in cells if c.leader_id}
    if _leader_ids:
        leader_names = {
            r.id: r.name
            for r in db.query(RoleProfile.id, RoleProfile.name)
                       .filter(RoleProfile.id.in_(_leader_ids))
                       .all()
        }

    # ── Cell → work centre. Cells with no SAP code can never join production. ──
    # Matched through `wc_group.cells_by_wc` — unit + normalised code, the key
    # the register rule, the ojidaniya weight (`zagruzka_source.cell_pins`) and
    # every other per-cell reader use — so a cell stored as «a2894» and a line or
    # a pin under «A2894» are ONE work centre here too, never two of which one
    # reads nothing. Every work-centre key below goes through `wc_code` for the
    # same reason. `cells` is one unit's, so the unit half of the key is constant.
    def wc_code(code) -> str:
        return wc_group.wc_key(mgr.id, code)[1]

    # Every cell here is matched at THIS unit's work centres — a moved cell too,
    # on the days `member` keeps it (its current column may name another unit).
    cells_at_wc: dict[str, list] = {
        code: cs for (_mid, code), cs in wc_group.cells_by_wc(
            cells, units=({c.id: mgr.id for c in cells} if _on_day is not None else None)
        ).items()}
    wc_of_cell: dict[int, str] = {c.id: code for code, cs in cells_at_wc.items() for c in cs}
    cells_without_sap = [c.verifix_code for c in cells if c.id not in wc_of_cell]
    wanted_wcs = set(cells_at_wc)

    # ── A work centre named by SEVERAL cells is handed out by GROUP ──────────
    # Ten such work centres on the platform today, the largest six cells wide
    # (Ibragimova Sayyora's A2894). Handing each cell the WHOLE work centre —
    # what this did until v4.82.0 — measured one line's entire production
    # against a fraction of its people (the ±1000% cells: 7222 and 7223 on
    # A14310 read 938%, 2498%, 1644%) and counted A2894 six times over in the
    # roll-up. From v4.82.0 each cell carried an even 1/N instead, because the
    # trudoyomkost and the «Bugungi fakt» were keyed by the work centre alone
    # and nothing said which cell produced what.
    #
    # From 2026-09-14 something does: a GROUP letter on the cell, on the catalog
    # lines and on the typed pins (`services/wc_group.py`). Each cell reads its
    # own group's minutes and pin, plus an even share of whatever no cell's
    # letter claims — `wc_group.share`, the SAME rule
    # `zagruzka_source.cell_people` applies to the ojidaniya weight, so this
    # page and /downtime can never weigh one cell-day two different ways. A
    # work centre whose cells carry no letter is still split evenly, and Σ over
    # a work centre's cells is always what the work centre carried, so the
    # roll-up counts it exactly once either way.
    #
    # `cells` is in verifix order, and so is each `cells_at_wc` list
    # (`cells_by_wc` keeps the caller's order): `share` hands out by position,
    # and a stable order is what keeps a row's figure from moving between two
    # requests.
    pos_in_wc: dict[int, int] = {
        c.id: i for cs in cells_at_wc.values() for i, c in enumerate(cs)
    }
    # Each cell's letter ON a day, in `cells_at_wc[wc]` order — one list for
    # every day while no cell's letter changed in the range.
    letters_at_wc: dict[str, list] = {
        wc: [c.wc_group or None for c in cs] for wc, cs in cells_at_wc.items()
    }
    _letters_cache: dict[tuple[str, date], list] = {}

    def letters_on(wc: str, d: date) -> list:
        if not _relettered:
            return letters_at_wc[wc]
        k = (wc, d)
        hit = _letters_cache.get(k)
        if hit is None:
            hit = _letters_cache[k] = [letter(c, d) for c in cells_at_wc[wc]]
        return hit

    # A work centre is split by group on a day the moment ONE of the cells
    # standing at it that day carries a letter. Every other work-centre-day
    # keeps the even split, spelled the way it always was (below), so a unit
    # nobody has grouped reads the same floats. With nothing moved and nothing
    # re-lettered in the range, every cell stands at it every day under one
    # letter: the answer is the work centre's, as before.
    _lettered_cache: dict[tuple[str, date], bool] = {}

    def lettered(wc: str, d: date) -> bool:
        k = (wc, d)
        hit = _lettered_cache.get(k)
        if hit is None:
            hit = _lettered_cache[k] = any(
                g for c, g in zip(cells_at_wc[wc], letters_on(wc, d)) if member(c.id, d))
        return hit

    # The work centres split by group on ANY day shown — what the diagnostics
    # describe.
    lettered_wcs = {wc for wc in cells_at_wc if any(lettered(wc, d) for d in dates)}

    # ── Trudoyomkost: Σ labor_time × qty ÷ 60, per (work centre, date) ─────────
    # labor_time lives on the catalog line (per SAP code + WC + operation); the
    # quantity is per (daily key, WC, date). Same grain, the same key (a code-less
    # line is keyed by its name — pp_calc.daily_key) and the same override
    # resolution as the Production dashboard, so the numbers agree with it.
    # Per CATALOG LINE, never per (work centre, SKU): two lines of one SKU are two
    # operations with their own labor_time, and since v4.32.0 they may carry their
    # own quantities too (models.PPLineDaily). Summing the labor first and
    # multiplying by one quantity — what this did before — cannot express that,
    # and would make this page disagree with the Positions table it mirrors.
    #
    # Each run of days is priced with the catalog THOSE days had
    # (services/pp_catalog.py — an edit counts from the shift it is made in),
    # exactly as the Positions table and the fleet загрузка price it. The
    # diagnostics below describe the catalog as it stands at the end of the
    # range.
    cat_spans = pp_catalog.spans(db, [mgr.id], date_from, date_to).get(mgr.id, [])
    latest_cat = cat_spans[-1][0] if cat_spans else pp_catalog.current(db, mgr.id)
    all_products = latest_cat.lines

    def _span_lines(products):
        """(lines_by_key, sap_off, missing labor) of one catalog."""
        keys = line_keys(products)
        by_key: dict[tuple[str, str], list[tuple[int, float]]] = defaultdict(list)
        missing: set[str] = set()
        # The lines the SAP upload does not answer for — `pp_calc.takes_sap`,
        # the same gate the Positions table applies, so this page's
        # reconciliation goes on comparing two computations of one number
        # rather than two rules.
        off: set[tuple[str, str, str]] = set()
        for p in products:
            if not p.active or wc_code(p.work_center) not in wanted_wcs:
                continue
            if p.labor_time is None:
                missing.add(f"{p.work_center}/{p.sap_code or p.name}")
                continue
            qkey = daily_key(p.sap_code, p.name)
            by_key[(p.work_center, qkey)].append(
                (keys.get(p.id, ""), float(p.labor_time)))
            if not takes_sap(p.sap_code, p.auto_fill):
                off.add((p.work_center, qkey, keys.get(p.id, "")))
        return by_key, off, missing

    products_missing_labor: set[str] = _span_lines(all_products)[2]

    # The two quantity levels, read exactly as the Positions table reads them:
    # the line's own value wins, else the group's, else the SAP snapshot.
    sq = sap_qty.eras(db)
    shared: dict[tuple[str, str, date], tuple] = {}
    snap: dict[tuple[str, str, date], tuple] = {}
    for d in db.query(PPDaily).filter(
        PPDaily.manager_id == mgr.id,
        PPDaily.date >= date_from,
        PPDaily.date <= date_to,
    ).all():
        if wc_code(d.work_center) not in wanted_wcs:
            continue
        # …and whether it was TYPED, which is what lets `line_minutes` silence
        # the snapshot on a line the upload does not fill while leaving a
        # person's own figure standing; a unit under «ПЛАН/ФАКТ из SAP» reads
        # the snapshot on its SAP-coded lines (`sap_qty`).
        shared[(d.work_center, d.sap_code, d.date)] = sap_qty.shared_row(
            d, sap_qty.on_day(sq, mgr.id, d.date))
        snap[(d.work_center, d.sap_code, d.date)] = (d.plan_qty, d.sap_by_op)
    per_line: dict[tuple[str, str, date, int], tuple] = {}
    approved: dict[tuple[str, str, date, str], object] = {}   # plan_requests
    for lo in db.query(PPLineDaily).filter(
        PPLineDaily.manager_id == mgr.id,
        PPLineDaily.date >= date_from,
        PPLineDaily.date <= date_to,
    ).all():
        if wc_code(lo.work_center) not in wanted_wcs:
            continue
        per_line[(lo.work_center, lo.qty_key, lo.date, lo.line_key)] = sap_qty.line_row(
            sap_qty.on_day(sq, mgr.id, lo.date), lo.qty_key,
            lo.plan_override, lo.actual_override, lo.plan_approved)
        if lo.plan_approved is not None:
            approved[(lo.work_center, lo.qty_key, lo.date, lo.line_key)] = lo.plan_approved

    # One engine run per catalog span, each handed only its own dates (a unit
    # with no dated edit in the range is one span and reads the same floats).
    # The runs' dates are disjoint, so their results simply sit side by side.
    _pm: dict = {}
    _am: dict = {}
    _pg: dict = {}
    _ag: dict = {}
    # The letters the ACTIVE catalog hands each work centre. A cell whose letter
    # is here reads its own group's minutes even on a day they come to 0 — that
    # is still its own figure, not a share of somebody else's.
    # Read per LINE, as `group_of` is keyed (wc_group.line_groups): one SKU's
    # operations may name different letters, so asking it per (wc, SKU) would
    # miss every letter but the one the first operation happens to carry.
    # `letters_on_lines` is every span's (what the diagnostics describe);
    # `lines_letters_on(wc, d)` the span's of that DAY — a row's `wc_split` is
    # judged by the catalog its day had, so a range across a catalog edit that
    # re-lettered a line labels each day as a read of that day alone does.
    letters_on_lines: dict[str, set] = defaultdict(set)
    _span_letters: list[tuple[date, date, dict]] = []
    _line_eras = sap_qty.lock_eras(db).get(mgr.id, {})
    for _cat, _lo, _hi in cat_spans:
        lines_by_key, sap_off, _missing = _span_lines(_cat.lines)
        if len(cat_spans) == 1:
            _sh, _pl = shared, per_line
        else:
            _sh = {k: v for k, v in shared.items() if _lo <= k[2] <= _hi}
            _pl = {k: v for k, v in per_line.items() if _lo <= k[2] <= _hi}
        # a line whose «SAP» mark locks reads its own SAP ПЛАН (`sap_qty`)
        _pl = sap_qty.apply_lines(_line_eras, _cat.lines, _pl, snap, _lo, _hi, approved)
        _spm, _sam = line_minutes(lines_by_key, _sh, _pl, _SEC_PER_MIN, sap_off)
        _pm.update(_spm)
        _am.update(_sam)
        # …and the same minutes one level down, under the GROUP each line
        # names. `line_minutes_by_group` is `line_minutes`' own loop returning
        # its other half, so Σ over a work centre's groups is the figure above.
        group_of = wc_group.line_groups(_cat.lines)
        _spg, _sag = line_minutes_by_group(lines_by_key, _sh, _pl, _SEC_PER_MIN,
                                           sap_off, group_of)
        _pg.update(_spg)
        _ag.update(_sag)
        _sl: dict[str, set] = defaultdict(set)
        for (_w, _qkey), _lines in lines_by_key.items():
            for _lkey, _labor in _lines:
                _g = group_of.get((_w, _qkey, _lkey))
                if _g:
                    letters_on_lines[wc_code(_w)].add(_g)
                    _sl[wc_code(_w)].add(_g)
        _span_letters.append((_lo, _hi, _sl))

    def lines_letters_on(wc: str, d: date):
        """The letters the catalog of `d` hands work centre `wc`."""
        if len(_span_letters) == 1:
            return letters_on_lines.get(wc, ())
        for _lo, _hi, _sl in _span_letters:
            if _lo <= d <= _hi:
                return _sl.get(wc, ())
        return ()
    # Onto the normalised work centre. `line_minutes` joins a line to its
    # quantities under the spelling both were stored with; two spellings of one
    # work centre are then that work centre's minutes, SUMMED. A single spelling
    # is copied as-is, so an ordinary unit reads the same floats.
    plan_min: dict[tuple[str, date], float] = defaultdict(float)
    actual_min: dict[tuple[str, date], float] = defaultdict(float)
    for _src, _dst in ((_pm, plan_min), (_am, actual_min)):
        for (_w, _d), _v in _src.items():
            _k = (wc_code(_w), _d)
            _dst[_k] = _dst[_k] + _v if _k in _dst else _v

    # The group minutes, folded the same way. The per-work-centre figures stay:
    # the pre-floor O. SONI suggestion and a cell's `wc_share` are statements
    # about the whole work centre.
    plan_grp: dict[tuple[str, date], dict] = defaultdict(dict)
    actual_grp: dict[tuple[str, date], dict] = defaultdict(dict)
    for _src, _dst in ((_pg, plan_grp), (_ag, actual_grp)):
        for (_w, _g, _d), _v in _src.items():
            _slot = _dst[(wc_code(_w), _d)]
            _slot[_g] = _slot[_g] + _v if _g in _slot else _v

    _labor_cache: dict[tuple[str, date], tuple[list, list]] = {}
    _alive_cache: dict[tuple[str, date], list] = {}

    def alive_pos(wc: str, d: date) -> list:
        """Positions in `cells_at_wc[wc]` of the cells that exist on `d` — a
        cell archived inside the period takes no share of its work centre after
        its archive day (`cell_archive`), so the rest split it."""
        k = (wc, d)
        hit = _alive_cache.get(k)
        if hit is None:
            hit = _alive_cache[k] = [i for i, c in enumerate(cells_at_wc[wc])
                                     if cell_archive.alive(c, d) and member(c.id, d)]
        return hit

    def _scatter(n_all: int, idx: list, vals: list, empty):
        out = [empty] * n_all
        for i, v in zip(idx, vals):
            out[i] = v
        return out

    def labor_split(wc: str, d: date) -> tuple[list, list]:
        """(plan per cell, actual per cell) of one work centre-day, in
        `cells_at_wc[wc]` order. A cell nothing reaches reads 0, as before;
        so does a cell archived before `d`."""
        k = (wc, d)
        hit = _labor_cache.get(k)
        if hit is not None:
            return hit
        n_all = len(cells_at_wc[wc])
        idx = alive_pos(wc, d)
        n = len(idx)
        if not n:
            hit = ([0.0] * n_all, [0.0] * n_all)
        elif not lettered(wc, d):
            # No cell carries a letter, so every line is unclaimed and the answer
            # is the even split — spelled `total × 1/N` exactly as it was before
            # groups existed, so an ungrouped unit reads the same FLOATS and not
            # merely the same numbers.
            sh = 1.0 / n
            hit = (_scatter(n_all, idx, [plan_min.get(k, 0.0) * sh] * n, 0.0),
                   _scatter(n_all, idx, [actual_min.get(k, 0.0) * sh] * n, 0.0))
        else:
            letters = [letters_on(wc, d)[i] for i in idx]
            hit = (_scatter(n_all, idx, [v or 0.0 for v in wc_group.share(letters, plan_grp.get(k, {}))], 0.0),
                   _scatter(n_all, idx, [v or 0.0 for v in wc_group.share(letters, actual_grp.get(k, {}))], 0.0))
        _labor_cache[k] = hit
        return hit

    # ── O. SONI (N) per (work centre, day) — the formula's headcount ─────────
    # Same derivation as the Production dashboard (services/pp_calc.py), so the
    # number here always equals the «Jamoa tarkibi» card: a per-day people pin
    # wins outright; otherwise N = ROUND(W × Q ÷ S) where W is the (possibly
    # pinned) штатка, Q the day's plan minutes and S the WC's capacity — unless
    # the day pins an efficiency, then S = W × that rate for every cell.
    # W and S are read off the catalog each DAY had (services/pp_catalog.py);
    # `shtatka` / `capacity` below are the end of the range, for the lists.
    _, _global_pm = _pp_constants(db)

    def _wc_conf(cat) -> tuple[dict, dict, float]:
        wcs_ = cat.active_work_centers
        return ({wc_code(w.code): float(w.shtatka or 0) for w in wcs_},
                {wc_code(w.code): (float(w.capacity) if w.capacity is not None else None)
                 for w in wcs_},
                _unit_per_head(wcs_, _global_pm))

    _conf_spans = [(_lo, _hi, _wc_conf(_cat)) for _cat, _lo, _hi in cat_spans]
    shtatka, capacity, unit_pm = _wc_conf(latest_cat)

    def conf_on(d: date) -> tuple[dict, dict, float]:
        for _lo, _hi, _c in _conf_spans:
            if _lo <= d <= _hi:
                return _c
        return shtatka, capacity, unit_pm

    work_centers_without_cell = sorted({w.code for w in latest_cat.active_work_centers
                                        if wc_code(w.code) not in wanted_wcs})

    shtatka_pin: dict[tuple[str, date], float] = {}
    # {(work centre, day): {group|None: people}} — a group pin under its letter,
    # the whole-centre pin under None (services/wc_group.py).
    people_pin: dict[tuple[str, date], dict] = defaultdict(dict)
    # Typed group pins per (work centre, letter) — counted for `orphan_groups`,
    # each row with its day: a letter is an orphan on a day no cell standing at
    # the work centre carried it THAT day.
    pins_by_letter: dict[tuple[str, str], int] = defaultdict(int)
    pin_days_by_letter: dict[tuple[str, str], list] = defaultdict(list)
    for o in db.query(PPWorkCenterDaily).filter(
        PPWorkCenterDaily.manager_id == mgr.id,
        PPWorkCenterDaily.date >= date_from,
        PPWorkCenterDaily.date <= date_to,
    ).all():
        # The day's штатка pin lives on the whole-centre row only; a group row
        # carries people and nothing else.
        o_wc = wc_code(o.work_center)
        if o.shtatka is not None and not o.wc_group:
            shtatka_pin[(o_wc, o.date)] = float(o.shtatka)
        if o.people is not None:
            # Two spellings of one work centre's pin are SUMMED — the rule
            # `zagruzka_source.cell_pins` applies — never one overwriting the other.
            _slot = people_pin[(o_wc, o.date)]
            _g = o.wc_group or None
            _slot[_g] = _slot[_g] + float(o.people) if _g in _slot else float(o.people)
            if o.wc_group:
                pins_by_letter[(o_wc, o.wc_group)] += 1
                pin_days_by_letter[(o_wc, o.wc_group)].append(o.date)

    day_pm_pin: dict[date, float] = {}
    for s in db.query(PPDaySetting).filter(
        PPDaySetting.manager_id == mgr.id,
        PPDaySetting.date >= date_from,
        PPDaySetting.date <= date_to,
    ).all():
        if s.productive_min is not None:
            day_pm_pin[s.date] = float(s.productive_min)

    def derived_o_soni(wc: str, d: date) -> float:
        """`ROUND(W × Q ÷ S)` for the WHOLE work centre — the pre-floor
        suggestion, derived exactly as pp_calc derives it, off that day's
        work-centre settings."""
        d_shtatka, d_capacity, d_unit_pm = conf_on(d)
        w_eff = shtatka_pin.get((wc, d), d_shtatka.get(wc, 0.0))
        pm_pin = day_pm_pin.get(d)
        cap = d_capacity.get(wc)
        use_cap = bool(cap and cap > 0) and pm_pin is None
        s_eff = cap if use_cap else w_eff * (pm_pin if pm_pin else d_unit_pm)
        if s_eff > 0 and w_eff > 0:
            return float(_round_half_up(w_eff * plan_min.get((wc, d), 0.0) / s_eff))
        return 0.0

    _hc_cache: dict[tuple[str, date], list] = {}

    def o_soni(c: Cell, wc: str, d: date) -> tuple[float, bool]:
        """Effective O. SONI for one CELL-day: (value, came_from_a_typed_pin).

        A typed pin answers first: the cell's OWN group's pin, plus an even
        share of whatever no cell's letter claims — `wc_group.share` with the
        pin rule on, the very split `zagruzka_source.cell_people` hands the
        ojidaniya weight. A work centre nobody grouped is `pin × 1/N`, spelled
        as it always was.

        From `zagruzka_source.ZAGRUZKA_FROM` that typed figure is the only
        answer — the rule the fleet загрузка runs on, so the two pages cannot
        divide by two different headcounts for one cell-day. A cell no pin
        reaches has no загрузка at all (0 here, and `hc_required` below turns
        that into an explicit blank rather than a figure built out of the
        attendance correction).

        Before the floor an untyped cell still reads the work centre's derived
        suggestion split EVENLY, exactly as it always did, so history is
        untouched — the groups arrived long after those days were read.
        """
        k = (wc, d)
        idx = alive_pos(wc, d)
        if pos_in_wc[c.id] not in idx:
            return 0.0, False                 # archived before `d`
        split = _hc_cache.get(k)
        if split is None:
            n_all = len(cells_at_wc[wc])
            n = len(idx)
            vals = people_pin.get(k)
            if not vals:
                split = [None] * n_all
            elif not lettered(wc, d) and set(vals) == {None}:
                split = _scatter(n_all, idx, [vals[None] * (1.0 / n)] * n, None)
            else:
                split = _scatter(n_all, idx, wc_group.share(
                    [letters_on(wc, d)[i] for i in idx], vals, pins=True), None)
            _hc_cache[k] = split
        v = split[pos_in_wc[c.id]]
        if v is not None:
            return v, True
        if zagruzka_source.uses_production(d):
            return 0.0, False
        return derived_o_soni(wc, d) * (1.0 / len(idx)), False

    # ── Attendance per (cell, date) ───────────────────────────────────────────
    # PRIMARY source: the DAILY «Davomat» single-file upload. Its rows land in
    # the per-manager `attendance` table already tagged with «Код подразделения»
    # (``Attendance.verifix_code``), so they carry the cell dimension this page
    # needs — and that upload runs every day, while the isolated `cell_attendance`
    # ingest is a test tab that only ever covered a handful of days.
    #
    # Matching is by CELL CODE, not by manager: the daily batch may hand a cell
    # to another supervisor for one day, and a per-cell page must keep the cell's
    # own attendance on the cell's own row.
    #
    # ``is_supervisor`` rows are excluded — the unit's cell-less brigadir is kept
    # off загрузка at every other enforcement point too.
    att_by_cell: dict[tuple[int, date], list] = defaultdict(list)
    excluded_titles: dict[str, int] = defaultdict(int)
    cell_ids = [c.id for c in cells]
    cell_id_set = set(cell_ids)
    code_to_cell = {c.verifix_code: c.id for c in cells if c.verifix_code}

    def _keep(r, cid: int, d: date) -> None:
        att_by_cell[(cid, d)].append(r)
        # Report rows dropped despite the worker actually being there — a title
        # the fleet rule doesn't recognise would silently shrink verifix_labor.
        if not is_direct_role(r.job_title, r.hours_worked,
                              getattr(r, "is_supervisor", False)):
            try:
                worked = float(r.hours_worked or 0) > 0
            except (TypeError, ValueError):
                worked = False
            if worked:
                excluded_titles[(r.job_title or "").strip() or "(blank)"] += 1

    sheet_days: set[date] = set()
    if code_to_cell:
        for r in db.query(Attendance).filter(
            Attendance.verifix_code.in_(list(code_to_cell)),
            Attendance.date >= date_from,
            Attendance.date <= date_to,
            Attendance.is_supervisor.is_(False),
        ).all():
            cid = code_to_cell.get(r.verifix_code)
            if cid is None or not member(cid, r.date):
                continue
            sheet_days.add(r.date)
            _keep(r, cid, r.date)

    # FALLBACK, resolved per DAY: `cell_attendance`, for days the daily sheet
    # does not cover at all — the days loaded through the «cellatt» tab before
    # the single-file flow started carrying cell codes (2026-08-01). That set is
    # now FROZEN: the tab was removed 2026-08-17, so nothing new lands in the
    # table and this branch only ever serves those historical days.
    #
    # Per DAY, never per cell: on a day the sheet DOES cover, a cell with no rows
    # was deliberately ticked out of that day's batch, and falling back would
    # resurrect attendance an admin had excluded on purpose.
    #
    # Matched by resolved id OR raw code, exactly like the cell-details footprint
    # (routers/profiles.py): the upload keeps a row even when its «Код
    # подразделения» matched no cell at the time, and an id-only filter makes
    # those rows invisible here while every other surface still shows them.
    cell_match = [CellAttendance.cell_id.in_(cell_ids)]
    if code_to_cell:
        cell_match.append(CellAttendance.verifix_code.in_(list(code_to_cell)))
    fallback_days: set[date] = set()
    for r in db.query(CellAttendance).filter(
        or_(*cell_match),
        CellAttendance.date >= date_from,
        CellAttendance.date <= date_to,
    ).all():
        if r.date in sheet_days:
            continue
        cid = r.cell_id if r.cell_id in cell_id_set else code_to_cell.get(r.verifix_code)
        if cid is None or not member(cid, r.date):
            continue
        fallback_days.add(r.date)
        _keep(r, cid, r.date)

    # ── Ojidaniya per (cell, date): the UNION of the day's STOPPED ranges ─────
    # An ojidaniya is a start→end EVENT (2026-08-20), so a cell's waiting time
    # is the UNION of its ranges — every minute counted ONCE however many causes
    # were filed over it. ``services/idle_intervals`` is THE definition and the
    # only place that arithmetic lives; summing the ranges here instead would
    # re-create precisely the over-count the interval model was built to kill
    # (one 30-minute stop filed under two categories reading as 60).
    #
    # The Ojidaniya-only categories (OJIDANIYA_ONLY_CATS — EMPTY since
    # 2026-10-16, when Cat H followed Cat I into the загрузка; the door stays)
    # are dropped BEFORE the union, never subtracted after it.
    # They must not count against загрузка (the fleet rule, 2026-07-25) and they
    # may overlap the categories that do, so subtracting their minutes from the
    # total would also remove minutes a counted range was covering. The
    # consequence is worth knowing and is therefore reported rather than hidden:
    # the figure here is ≤ the «To'xtaganda» total /idle-cell prints for the
    # same cell-day, and ``excluded_min`` is exactly the difference.
    #
    # A not-stopped range never enters anything ("we don't care about
    # to'xtamaganda") — ``summarize`` drops it, so nothing here has to.
    idle_by_cell: dict[tuple[int, str], float] = defaultdict(float)
    idle_cats: dict[tuple[int, str], dict] = defaultdict(dict)
    idle_meta: dict[tuple[int, str], dict] = {}
    # The counted interval rows themselves, crew counts included — what
    # `_cell_idle` below re-reads per cell-day once the cell's N is known, so a
    # crew-counted Tozalash (2026-09-29) is weighed as the fleet weighs it.
    idle_rows: dict[tuple[int, str], list[dict]] = {}
    iso_lo, iso_hi = date_from.isoformat(), date_to.isoformat()

    iv_by_cell: dict[tuple[int, str], list] = defaultdict(list)
    for iv in db.query(CellOjidaniyaInterval).filter(
        CellOjidaniyaInterval.cell_id.in_(cell_ids),
        CellOjidaniyaInterval.date >= iso_lo,
        CellOjidaniyaInterval.date <= iso_hi,
        # A leader's entry is a REQUEST until their brigadir confirms it. An
        # unconfirmed one must not move a KPI: this page and /idle-cell read the
        # same table, so they answer "approved only" the same way.
        CellOjidaniyaInterval.status == "approved",
    ).all():
        if member(iv.cell_id, iv.date):
            iv_by_cell[(iv.cell_id, iv.date)].append(iv)

    for k, ivs in iv_by_cell.items():
        counted = [
            {"id": iv.id, "category": iv.category, "start": iv.start,
             "end": iv.end, "stopped": bool(iv.stopped),
             "cleaners": iv.cleaners}
            for iv in ivs if iv.category not in OJIDANIYA_ONLY_CATS
        ]
        idle_rows[k] = counted
        summary = idle_intervals.summarize(counted)
        # What /idle-cell shows for this cell-day: the union over EVERY stopped
        # category. The difference is what the загрузка rule leaves out, and an
        # operator comparing the two pages is owed that number.
        all_union = idle_intervals.union_minutes([
            sp for sp in (idle_intervals.span(iv.start, iv.end)
                          for iv in ivs if iv.stopped) if sp
        ])
        idle_by_cell[k] = float(summary["stopped_union_min"])
        idle_cats[k] = {cat: c["union_min"]
                        for cat, c in summary["by_category"].items()
                        if c["union_min"]}
        idle_meta[k] = {
            "source": "intervals",
            "events": summary["stopped_count"],
            # What the pre-interval method would have reported, and by how much
            # it over-reported. Shown on the page for the same reason
            # /idle-cell shows it: a figure that silently changed reads as a bug.
            "sum_min": summary["stopped_sum_min"],
            "overlap_min": summary["overlap_min"],
            "excluded_min": max(0, all_union - summary["stopped_union_min"]),
            "all_cats_union_min": all_union,
            # What the crew counts took off the whole-cell union — set by
            # `_cell_idle` once the cell's N is known; 0 until then.
            "crew_min": 0.0,
        }

    # Days that predate the interval model keep their old numbers. The fallback
    # is per (cell, DAY) and fires ONLY for a day holding no interval at all, so
    # the two models are never mixed inside one day's arithmetic — a day filed
    # under the new model is answered by the union alone, even when that union
    # is 0 because every range on it was Ojidaniya-only.
    legacy_keys: set[tuple[int, str]] = set()
    for e in db.query(CellOjidaniya).filter(
        CellOjidaniya.cell_id.in_(cell_ids),
        CellOjidaniya.date >= iso_lo,
        CellOjidaniya.date <= iso_hi,
    ).all():
        k = (e.cell_id, e.date)
        if k in iv_by_cell or e.category in OJIDANIYA_ONLY_CATS:
            continue
        if not member(e.cell_id, e.date):
            continue
        mins = float(e.stopped or 0)
        if mins <= 0:
            continue
        legacy_keys.add(k)
        idle_by_cell[k] += mins
        idle_cats[k][e.category] = mins
        meta = idle_meta.setdefault(k, {
            "source": "legacy", "events": 0, "sum_min": 0.0,
            # With only durations on record an overlap is unrepresentable, so
            # the over-count is unknown — null, never 0, which would claim the
            # old figure was checked and found clean.
            "overlap_min": None, "excluded_min": None,
            "all_cats_union_min": None, "crew_min": None,
        })
        meta["events"] += 1
        meta["sum_min"] += mins

    def _cell_idle(k: tuple[int, str], n: float) -> tuple[float, dict]:
        """The cell-day's waiting as PER-PERSON minutes of its own people — the
        T the unit's mean multiplies back by N, by the one arithmetic the fleet
        uses (`idle_intervals.people_pieces`, 2026-09-29): a minute any
        whole-cell cause covers is one minute; a minute only a crew-counted
        Tozalash covers is the crew's share of one, so 2 of 10 cleaning for 20
        minutes read 4. With no count on the day — every entry filed before the
        count existed — it is exactly the union, the figure this page always
        printed; so is a legacy day, and a day with no N to share by.

        Returns the total and the per-category figures on the same footing,
        and records what the crew counts took off the whole-cell union on the
        day's meta (`crew_min`), the way `excluded_min` named what the
        Ojidaniya-only rule left out: a figure below /idle-cell's
        «To'xtaganda» total must never read as a bug.
        """
        total = idle_by_cell.get(k, 0.0)
        cats = idle_cats.get(k, {})
        rows = idle_rows.get(k)
        if rows is None or not n or n <= 0:
            return total, cats
        share = idle_intervals.cell_share_minutes(
            idle_intervals.people_pieces(rows, n), n)
        meta = idle_meta.get(k)
        if meta is not None:
            meta["crew_min"] = round(max(0.0, total - share), 2)
        by_cat = {
            cat: round(idle_intervals.cell_share_minutes(
                idle_intervals.people_pieces(
                    [r for r in rows if r["category"] == cat], n), n), 2)
            for cat in cats
        }
        return share, by_cat

    # ── The unit's own inputs — the SAME three the fleet page reads ───────────
    # `totals` below is the brigadir's own row, and from v4.82.0 it is computed
    # on /zagruzka's logic rather than by adding the cells up (the operator's
    # directive). Three of the fleet's rules could not be reproduced by a sum
    # over the rows on screen, and every one of them moved the number:
    #
    #   * трудоёмкость is the WHOLE unit's — every active catalog line, over
    #     every work centre, whether or not a cell names it and whether or not
    #     anybody typed its people. Divided by the TYPED pins alone. That
    #     asymmetry is deliberate on the fleet page (a unit that types 4 of its
    #     6 work centres reads a load that is too high — the pressure to type
    #     them all is the point), and a roll-up that dropped an untyped work
    #     centre's minutes as well as its people answered a different question:
    #     Ergashev Muxriddin on 07.09.2026 read 78% here against 572% there.
    #   * attendance is the unit's own rows, not the union of the rows carrying
    #     one of its cell codes — a worker whose «Код подразделения» is blank,
    #     or points at a cell the daily batch lent to another supervisor, is
    #     still on this unit's payroll and still in its verifix_labor.
    #   * a work centre with no cell at all has no row here to be summed.
    #
    #   * the ojidaniya deduction is weighed by EVERY cell that had people, not
    #     only by the cells that produced a figure here.
    #
    # So the row is not re-derived at all — it is taken from
    # `build_metrics_list`, which is the fleet page's own computation and was
    # already being called on this endpoint for the reconciliation block. That
    # is the same rule the rest of the platform is written on: one spelling per
    # question, at one call site.
    #
    # The cells' own aggregate is still computed, published as `cells_sum` and
    # charted against this row in the reconciliation card: "do the cells add up
    # to the unit" is the question this page exists to ask, and it is worth
    # asking out loud instead of being smuggled into the headline row.
    data: dict[str, dict[str, dict]] = {}
    inputs: dict[str, dict[str, dict]] = {}

    # The cells' own aggregate, summed BEFORE the formula so it is a real
    # unit-level загрузка and not an average of per-cell percentages. Shares
    # make each work centre land here exactly once.
    roll: dict[date, dict] = {
        d: {"prod_plan": 0.0, "prod_actual": 0.0, "official_hc": 0.0,
            "downtime_w": 0.0, "downtime_n": 0.0, "att": []} for d in dates
    }
    collapsed_hc = 0
    # Cell-days blanked because nobody typed «Bugungi fakt» for them.
    no_typed_hc = 0   # cells blanked for a non-positive effective headcount

    # Days attendance actually covers for this unit's cells, from either source.
    # SAP production covers every working day, so without this the page can't
    # tell "nobody worked" from "the file for that day was never uploaded".
    days_with_attendance = sorted({d for (_cid, d) in att_by_cell})

    for c in cells:
        label = _cell_label(c)
        wc = wc_of_cell.get(c.id)
        data[label] = {}
        inputs[label] = {}
        for d, key in zip(dates, date_keys):
            if not cell_archive.alive(c, d) or not member(c.id, d):
                # Archived before this day: the cell did not exist on it — or
                # it stood in another unit that day (`cell_links`).
                data[label][key] = {"baseline_util": None, "net_util": None}
                continue
            att_rows = att_by_cell.get((c.id, d), [])
            # This cell's slice of its work centre — its own group plus an even
            # share of the unclaimed rest where several cells name it (see the
            # `cells_at_wc` block above); the whole work centre otherwise.
            if wc:
                _plans, _acts = labor_split(wc, d)
                p_plan = _plans[pos_in_wc[c.id]]
                p_actual = _acts[pos_in_wc[c.id]]
                hc, hc_pinned = o_soni(c, wc, d)
            else:
                p_plan = p_actual = 0.0
                hc, hc_pinned = 0.0, False
            # WHICH reading the row got, for the page to say so. «group» is a
            # cell whose letter the catalog or a typed pin names — its figures
            # are its own; «even» is a share of a number nobody attributed to it.
            n_wc = len(alive_pos(wc, d)) if wc else 1
            if n_wc <= 1:
                wc_split, share = "none", 1.0
            elif not lettered(wc, d):
                wc_split, share = "even", 1.0 / n_wc
            else:
                own = letter(c, d)
                wc_split = ("group" if own and (own in lines_letters_on(wc, d)
                                                or own in people_pin.get((wc, d), {}))
                            else "even")
                # The fraction of the work centre's plan minutes this cell carries;
                # 1/N on a day with none, which is what the even rule would hand out.
                tot = plan_min.get((wc, d), 0.0)
                share = p_plan / tot if tot > 0 else 1.0 / n_wc

            # Attendance is a REQUIRED input, not an optional one. With no rows
            # verifix_labor is 0, so the surplus term (0 − prod_actual) ÷ base is
            # strongly negative, effective_hc collapses past zero and the result
            # explodes or flips sign (the ±1000% cells). The per-cell verifix
            # export is uploaded for only SOME days while SAP production covers
            # every working day, so an attendance-less day must read as "no
            # data" — never as a number derived from a zero headcount.
            if not att_rows:
                data[label][key] = {"baseline_util": None, "net_util": None}
                continue

            on_prod = zagruzka_source.uses_production(d)
            if on_prod and hc <= 0:
                # Nobody typed this cell's people on «Odamlar soni». The blank
                # IS the warning — never a zero, which would read as a cell that
                # stood idle all day.
                data[label][key] = {"baseline_util": None, "net_util": None}
                no_typed_hc += 1
                continue

            # The cell's waiting as per-person minutes of ITS people, by the N
            # the roll-up below multiplies it back by — the typed O. SONI from
            # the загрузка floor, the counted attendance before it: the fleet's
            # own split (`idle_source._n_by_cell`), never a second one.
            downtime, downtime_cats = _cell_idle(
                (c.id, d.isoformat()),
                hc if on_prod else idle_source.rows_headcount(att_rows))

            m = compute_metrics(
                manager_id=c.id,
                manager_name=label,
                shift=mgr.shift,
                date=key,
                attendance_rows=att_rows,
                prod_plan=p_plan,
                prod_actual=p_actual,
                official_hc=hc,
                equip_downtime=downtime,
                downtime_by_cat=downtime_cats,
                hc_required=on_prod,
                basis="production" if on_prod else "sheet",
            )
            # PARTIAL attendance collapses the maths the same way a missing file
            # does, in two shapes:
            #   verifix_hc <= 0 — rows exist but NONE survived the direct-role /
            #     hours filter, so verifix_labor is 0 and the load is derived
            #     from nobody. (`excluded_job_titles` below names the titles
            #     that were dropped, which is usually the reason.)
            #   effective_hc <= 0 — recorded labour far below produced labour
            #     drives the surplus term negative past официальный headcount.
            # compute_metrics only guards against effective_hc being exactly 0 —
            # the fleet page never sees either case because its attendance is
            # always whole — so unguarded these surface as the ±1000% cells.
            #
            # A TOLERANCE test, never `== 0`: since 2026-08-30 verifix_hc is a
            # sum of fractional weights, so a cell holding only split halves
            # legitimately reads 0.4 and an exact-equality guard would be one
            # rounding away from either passing a headcount of nobody or
            # blanking a cell that has real people standing in it.
            if m.verifix_hc <= 0 or m.effective_hc is None or m.effective_hc <= 0:
                data[label][key] = {"baseline_util": None, "net_util": None}
                collapsed_hc += 1
                continue
            data[label][key] = {
                "baseline_util": m.baseline_util,
                "net_util": m.net_util,
                "prod_actual": m.prod_actual,
                "prod_plan": m.prod_plan,
                "official_hc": m.official_hc,
                "avail_min": m.avail_min,
                "effective_hc": m.effective_hc,
                # Components of effective_hc, for the comment popup's breakdown.
                "labor_surplus": m.labor_surplus,
                "verifix_labor": m.verifix_labor,
                "equip_downtime": m.equip_downtime,
                "avg_early_arrival": m.avg_early_arrival,
            }
            inputs[label][key] = {
                "work_center": wc,
                # The cell's group of that work centre (None without one), and
                # which reading its figures got: «none» — alone at its work
                # centre; «group» — its own group's minutes and/or pin; «even» —
                # only an even share. Published because under «even»
                # trud_plan, trud_actual and o_soni are SHARES of a work-centre-
                # level number and not facts measured for this cell — a
                # distinction the reader cannot make from the figure alone, and
                # the same one «Bugungi fakt» draws between a typed pin and a
                # derived suggestion. `wc_share` is the cell's fraction of the
                # work centre's plan minutes that day, `wc_cells` how many cells
                # stand at it. The letter is THAT day's (`letter`).
                "wc_group": letter(c, d),
                "wc_split": wc_split,
                "wc_share": round(share, 4),
                "wc_cells": n_wc,
                "trud_plan": round(p_plan, 2),
                "trud_actual": round(p_actual, 2),
                "o_soni": hc,
                "o_soni_pinned": hc_pinned,
                "shtatka": shtatka_pin.get((wc, d), conf_on(d)[0].get(wc, 0.0)) if wc else 0.0,
                "shtatka_pinned": (wc, d) in shtatka_pin,
                "verifix_labor": m.verifix_labor,
                "verifix_hc": m.verifix_hc,
                "att_rows": len(att_rows),
                "downtime": round(downtime, 2),
                "downtime_by_cat": downtime_cats,
                # Which model answered, what the old one would have said, and
                # what the Ojidaniya-only rule left out — the page prints it
                # under the figure, because a corrected number arriving with no
                # trace of the correction just looks like the number changed.
                "downtime_meta": idle_meta.get((c.id, d.isoformat())),
                # N as used in the unit's weighted mean, beside the T it weights.
                "idle_weight_n": m.verifix_hc,
                "avg_early_arrival": m.avg_early_arrival,
                "adjusted_util": m.adjusted_util,
                "after_idle_util": m.after_idle_util,
                "after_early_util": m.after_early_util,
            }

            r = roll[d]
            r["prod_plan"] += p_plan
            r["prod_actual"] += p_actual
            r["official_hc"] += hc
            # Ojidaniya is a per-person minute deduction, so the unit's figure
            # is the HEADCOUNT-WEIGHTED mean of its cells' totals —
            # (N1*T1 + … + Nn*Tn) ÷ (N1 + … + Nn), the user's formula
            # (2026-08-20). A plain average of the cells' minutes would let a
            # two-person cell's long stop outweigh a twenty-person cell's short
            # one, which is the opposite of how the loss was actually paid.
            #
            # N was the people who ACTUALLY worked the cell — the direct-role
            # attendance count — until 2026-09-02. **From
            # `zagruzka_source.ZAGRUZKA_FROM` it is the cell's typed O. SONI**,
            # the operator's directive and the same number `idle_source`
            # weighs the fleet figure with, so this page and /downtime can
            # never answer «how long did this unit wait» two different ways.
            # A cell with no typed number never reaches this line (the guard
            # above), so it contributes to neither side of the mean.
            n_idle = float(hc) if on_prod else float(m.verifix_hc)
            r["downtime_w"] += downtime * n_idle
            r["downtime_n"] += n_idle
            r["att"] += att_rows

    def _row(m, extra: Optional[dict] = None, guard: bool = True) -> dict:
        """One computed figure as the grid consumes it.

        Both the unit row and the cells' aggregate publish the same keys, so
        the reconciliation card, the funnel and the inputs table read one shape
        whichever side they are pointed at.

        `guard` blanks a collapsed headcount, and it is what the per-cell rows
        and `cells_sum` are built on: their attendance is PARTIAL by
        construction (only the rows carrying a cell code, only the cells that
        have any), so recorded labour far below produced labour drives the
        surplus term past the headcount and the figure explodes or flips sign —
        the ±1000% cells. The tolerance test is written against `<= 0` and never
        `== 0`, because since 2026-08-30 `verifix_hc` is a sum of fractional
        weights and an exact-equality guard would be one rounding away from
        passing a headcount of nobody.

        The UNIT row passes `guard=False`. Its attendance is the unit's whole
        payroll, so that failure mode cannot arise from a partial file — and
        where the arithmetic really does collapse, /zagruzka prints the number.
        A page whose whole purpose is to be reconciled against it must not go
        blank on exactly the day the fleet figure is worth questioning.
        """
        if guard and (m.verifix_hc <= 0 or m.effective_hc is None or m.effective_hc <= 0):
            return {"baseline_util": None, "net_util": None}
        out = {
            "baseline_util": m.baseline_util,
            "net_util": m.net_util,
            "prod_actual": m.prod_actual,
            "prod_plan": m.prod_plan,
            "official_hc": m.official_hc,
            "avail_min": m.avail_min,
            "effective_hc": m.effective_hc,
            "labor_surplus": m.labor_surplus,
            "equip_downtime": m.equip_downtime,
            "avg_early_arrival": m.avg_early_arrival,
            "verifix_labor": m.verifix_labor,
            "verifix_hc": m.verifix_hc,
        }
        out.update(extra or {})
        return out

    # ── The brigadir's own row IS /zagruzka's row ────────────────────────────
    # Not a re-implementation of it: `build_metrics_list` is the fleet page's
    # own computation and this page already calls it for the reconciliation
    # block below, so the row is taken from there and the two pages cannot
    # answer one unit-day two ways. A second spelling is what this change
    # exists to delete — it had already drifted three times, in трудоёмкость
    # (the whole unit's, against the TYPED pins alone), in attendance (the
    # unit's own payroll, not the rows carrying a cell code) and in the
    # ojidaniya weight (every cell with people, not only the cells that
    # produced a figure), and each drift moved the number: Ergashev Muxriddin
    # on 07.09.2026 read 78% here against 572% there.
    #
    # Everything the grid, the funnel and the inputs table read off this row is
    # projected here, so `fleet` below stays the narrow reconciliation payload
    # it has always been.
    fleet_metrics = {
        fm.date: fm for fm in build_metrics_list(
            db, date_from, date_to, None, [mgr.id], require_closed=False)
    }
    totals: dict[str, dict] = {}
    for key in date_keys:
        fm = fleet_metrics.get(key)
        # `build_metrics_list` skips a day with no attendance at all, and
        # publishes nulls for a day with no typed people. Both read as "no
        # загрузка" and are written out explicitly, because the grid tells a
        # missing key from a null one only by accident.
        if fm is None:
            totals[key] = {"baseline_util": None, "net_util": None}
            continue
        r = roll[_by_key[key]]
        totals[key] = _row(fm, guard=False, extra={
            # The cells' own ojidaniya weight — NOT the divisor of the figure
            # above, which is `idle_source.unit_downtime`'s. Published so the
            # deduction the cells account for can be read beside the one the
            # unit was charged, which is the same "two totals, both named" rule
            # `UnitOjidaniyaModal` follows.
            "cells_idle_weight_n": r["downtime_n"],
            "cells_idle_weight_sum": round(r["downtime_w"], 2),
            "basis": fm.basis,
        })

    # ── The cells' own aggregate, for the reconciliation card ────────────────
    # What the rows on screen add up to: their shared трудоёмкость, their
    # typed people, their attendance. It is EXPECTED to sit below the unit row
    # whenever a work centre has no cell, a cell has no SAP code, a cell's
    # people were never typed, or a worker's «Код подразделения» is blank —
    # and naming that gap is the whole reason this page exists.
    cells_sum: dict[str, dict] = {}
    for d, key in zip(dates, date_keys):
        r = roll[d]
        on_prod = zagruzka_source.uses_production(d)
        if not r["att"] or (on_prod and r["official_hc"] <= 0):
            cells_sum[key] = {"baseline_util": None, "net_util": None}
            continue
        cm = compute_metrics(
            manager_id=mgr.id,
            manager_name=mgr.name or "",
            shift=mgr.shift,
            date=key,
            attendance_rows=r["att"],
            prod_plan=r["prod_plan"],
            prod_actual=r["prod_actual"],
            official_hc=r["official_hc"],
            equip_downtime=((r["downtime_w"] / r["downtime_n"])
                            if r["downtime_n"] else 0.0),
            downtime_by_cat={},
            hc_required=on_prod,
            basis="production" if on_prod else "sheet",
        )
        cells_sum[key] = _row(cm, {
            "idle_weight_n": r["downtime_n"],
            "idle_weight_sum": round(r["downtime_w"], 2),
            "att_rows": len(r["att"]),
        })

    # ── The fleet page's own figure for this unit, to reconcile against ───────
    # The SAME rows `totals` above is built from — the unit's row is the fleet's
    # row now, so this is that row's inputs published beside it, and the
    # reconciliation card charts `cells_sum` against it. Kept as its own key
    # because it is what a tab open on an earlier bundle reads.
    fleet: dict[str, dict] = {}
    for fm in fleet_metrics.values():
        fleet[fm.date] = {
            "baseline_util": fm.baseline_util,
            "net_util": fm.net_util,
            "prod_plan": fm.prod_plan,
            "prod_actual": fm.prod_actual,
            "official_hc": fm.official_hc,
            "equip_downtime": fm.equip_downtime,
            "verifix_labor": fm.verifix_labor,
            "verifix_hc": fm.verifix_hc,
            "avg_early_arrival": fm.avg_early_arrival,
        }

    # ── Which ojidaniya model answered which day ─────────────────────────────
    # Named for the same reason the attendance sources are: a day still counted
    # by the retired minutes-only rows carries the over-count that model could
    # not see, and nothing else on the page could tell it apart from a day the
    # union corrected.
    def _idle_days(keys) -> list[str]:
        return [date.fromisoformat(iso).strftime("%d.%m.%Y")
                for iso in sorted({iso for (_cid, iso) in keys})]

    idle_overlap_min = sum(float(mt["overlap_min"] or 0) for mt in idle_meta.values())
    idle_excluded_min = sum(float(mt["excluded_min"] or 0) for mt in idle_meta.values())
    idle_crew_min = sum(float(mt.get("crew_min") or 0) for mt in idle_meta.values())

    # ── What the groups leave unattributed ───────────────────────────────────
    # Both lists name something that is split EVENLY although a grouped work
    # centre exists to stop that: an active line with no letter at a work centre
    # whose cells are lettered, and a letter (on an active line, or on a typed
    # pin in the range) that no cell of THIS unit at that work centre carries.
    # Named because an even share and a group's own figure look identical in a
    # grid; only these lists say which one a row is standing on.
    #
    # The letters a work centre's cells carried while standing at it: on each
    # DAY (`carried_on` — a typed pin is judged by its own day's, so a pin a
    # cell typed under the letter it carried then is never an orphan because
    # the cell carries another one later in the range) and on ANY day shown
    # (`carried` — what the catalog at the end of the range is described by).
    # With no cell moved or re-lettered in the range both are the cells'
    # letters, as before.
    def carried_on(wc: str, d: date) -> set:
        cs = cells_at_wc.get(wc)
        if not cs:
            return set()
        return {g for c, g in zip(cs, letters_on(wc, d)) if g and member(c.id, d)}

    carried = {wc: set().union(*(carried_on(wc, d) for d in dates)) for wc in cells_at_wc}
    ungrouped_lines: dict[str, int] = defaultdict(int)
    orphan: dict[tuple[str, str], dict] = {}
    for p in all_products:
        if not p.active:
            continue
        p_wc = wc_code(p.work_center)
        if not p.wc_group:
            if p_wc in lettered_wcs:
                ungrouped_lines[p_wc] += 1
        elif p.wc_group not in carried.get(p_wc, ()):
            orphan.setdefault((p_wc, p.wc_group), {"lines": 0, "pins": 0})["lines"] += 1
    for (p_wc, g), on_days in pin_days_by_letter.items():
        n_pins = sum(1 for d in on_days if g not in carried_on(p_wc, d))
        if n_pins:
            orphan.setdefault((p_wc, g), {"lines": 0, "pins": 0})["pins"] += n_pins

    # Which lettered work centres are REALLY handed out by group: some cell's
    # letter is named by an active line (`letters_on_lines`, the test each row's
    # `wc_split` reads) or by a typed pin in the range. Letters on the cells alone
    # change no figure — every line and every whole-centre pin is still split
    # evenly — so a lettered work centre nothing names stays in the «shared» list
    # beside its 1/N rows instead of reading green as though each cell measured
    # its own group. A lone cell is in neither list: nothing is split there.
    named = {wc: {g for g in carried[wc]
                  if g in letters_on_lines.get(wc, ()) or pins_by_letter.get((wc, g))}
             for wc in lettered_wcs}
    shared_wcs = {
        wc: sorted(c.verifix_code or f"#{c.id}" for c in cs)
        for wc, cs in cells_at_wc.items() if len(cs) > 1 and not named.get(wc)
    }
    # Each cell as «7421 · A» under the letter its row prints (`latest_letter`).
    grouped_wcs = {
        wc: sorted(wc_group.label(c.verifix_code or f"#{c.id}", latest_letter[c.id])
                   for c in cells_at_wc[wc])
        for wc in lettered_wcs if len(cells_at_wc[wc]) > 1 and named[wc]
    }

    return {
        "manager": {"id": mgr.id, "name": mgr.name, "shift": mgr.shift},
        "dates": date_keys,
        # `managers` keeps the /api/heatmap key name so ComparisonTable and
        # HeatmapChart take this payload unchanged — the rows are cells here.
        "managers": [_cell_label(c) for c in cells],
        "data": data,
        "cells": [
            {
                "cell_id": c.id,
                "label": _cell_label(c),
                "verifix_code": c.verifix_code,
                # The person answerable for this cell. Untransliterated on
                # purpose — DB text is spelled by the viewer's own `tl`.
                "leader": leader_names.get(c.leader_id),
                "sap_code": c.sap_code,
                # The cell's group of its work centre — the letter printed
                # beside the code, never instead of it: the one it carried on
                # its last day here (each day's own is in `inputs`).
                "wc_group": latest_letter[c.id],
                "name_uz": c.name_workshop_uz,
                "name_uz_cyrl": c.name_workshop_uz_cyrl,
                "name_ru": c.name_workshop_ru,
                "name_en": c.name_workshop_en,
                "shtatka": shtatka.get(wc_of_cell[c.id]) if c.id in wc_of_cell else None,
                "joined": bool(c.id in wc_of_cell and wc_of_cell[c.id] in shtatka),
            }
            for c in cells
        ],
        "inputs": inputs,
        "totals": totals,
        # What the cells on screen add up to. `totals` above is the unit's own
        # figure on the fleet's logic; this is the sum of the rows under it, and
        # the reconciliation card charts one against the other.
        "cells_sum": cells_sum,
        "fleet": fleet,
        # The units this viewer may switch between — the page's own picker list,
        # decided here so a control can never offer a unit the query refuses.
        "units": units,
        "diagnostics": {
            # The days attendance covers. Everything outside this list is blank
            # BY DESIGN, not because the cells were idle.
            "days_with_attendance": [d.strftime("%d.%m.%Y") for d in days_with_attendance],
            "days_in_range": len(dates),
            # Which source fed each day: the daily factory-wide «Davomat» sheet,
            # or the retired per-cell «cellatt» upload. Named because a day
            # missing from BOTH is a day nobody uploaded, and that is worth
            # seeing — and because `cell_upload` can no longer grow.
            "attendance_sources": {
                "sheet": [d.strftime("%d.%m.%Y") for d in sorted(sheet_days)],
                "cell_upload": [d.strftime("%d.%m.%Y") for d in sorted(fallback_days)],
            },
            # The same question for ojidaniya: the start→end intervals (counted
            # as a union) or the retired minutes-only rows (a plain sum, with
            # an over-count nothing can measure).
            "ojidaniya_sources": {
                "intervals": _idle_days(iv_by_cell.keys()),
                "legacy": _idle_days(legacy_keys),
            },
            # Across the range: what the old method double-counted, and the
            # Ojidaniya-only minutes /idle-cell shows that загрузка never counts.
            "ojidaniya_overlap_min": round(idle_overlap_min, 1),
            "ojidaniya_excluded_min": round(idle_excluded_min, 1),
            # …and what the crew counts of Tozalash entries took off the
            # whole-cell unions (2026-10-16, Cat H counting at its crew).
            "ojidaniya_crew_min": round(idle_crew_min, 1),
            # Cells dropped because partial attendance drove effective_hc ≤ 0.
            "collapsed_effective_hc": collapsed_hc,
            # Work centres named by more than one cell and still split EVENLY —
            # no cell carries a letter, or the cells do and no line and no typed
            # pin names one yet — so each cell carries 1/N of the work centre's
            # трудоёмкость and typed people. Those rows are SHARES and the page
            # says so rather than letting a split figure read as a measurement.
            # `lettered` (present only when true, so an ungrouped unit's payload
            # is unchanged) marks the second kind: the fix there is grouping the
            # lines or typing per group, not lettering the cells.
            "shared_work_centers": [
                {"work_center": wc, "cells": codes,
                 **({"lettered": True} if wc in lettered_wcs else {})}
                for wc, codes in sorted(shared_wcs.items())
            ],
            # Work centres where some cell's letter IS named by a line or a
            # typed pin, each cell as «7421 · A» — such a cell reads its own
            # group's numbers (what its row's `wc_split` says, day by day).
            "grouped_work_centers": [
                {"work_center": wc, "cells": labels}
                for wc, labels in sorted(grouped_wcs.items())
            ],
            # Active catalog lines with no letter at a grouped work centre:
            # their minutes are split evenly between its cells.
            "lines_without_group": [
                {"work_center": wc, "lines": n}
                for wc, n in sorted(ungrouped_lines.items())
            ],
            # Letters on active lines or typed pins in the range that no cell of
            # this unit at that work centre carries — also split evenly.
            "orphan_groups": [
                {"work_center": wc, "group": g, "lines": v["lines"], "pins": v["pins"]}
                for (wc, g), v in sorted(orphan.items())
            ],
            # Cell-days blanked from `zagruzka_source.ZAGRUZKA_FROM` on because
            # nobody typed «Bugungi fakt» for that work centre. Named, because
            # a blank the page does not count reads as a quiet day.
            "no_typed_headcount": no_typed_hc,
            # A cell with no SAP code, or one whose code matches no configured
            # work centre, can never carry production numbers — say so loudly
            # instead of letting the row sit empty and look like a quiet day.
            "cells_without_sap": cells_without_sap,
            # Cells archived before the period's first day — not rows here.
            "archived_cells": archived_out,
            "cells_without_work_center": sorted(
                c.verifix_code for c in cells
                if c.id in wc_of_cell and wc_of_cell[c.id] not in shtatka
            ),
            "work_centers_without_cell": work_centers_without_cell,
            "products_missing_labor_time": sorted(products_missing_labor),
            "excluded_job_titles": [
                {"title": k, "rows": v}
                for k, v in sorted(excluded_titles.items(), key=lambda kv: -kv[1])
            ],
        },
    }
