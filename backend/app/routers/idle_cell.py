"""Manual per-cell idle-time (ojidaniya) entry — a TEST input toward computing
загрузка per cell. Separate from and additive to the sheets-import
``downtime_data`` table; it does NOT replace it.

**An ojidaniya is an EVENT with a start and an end** (from 2026-08-20). Several
per (cell, date, category): a cell may wait on the same cause twice in a day,
and each stint carries its own required reason and its own To'xtaganda /
To'xtamaganda answer — whether the cell actually stopped working for THAT one.

The change exists to fix an arithmetic error, not to add a field. Entries used
to be minutes only, which makes overlapping causes unrepresentable: two
categories waiting on the same wall-clock stretch were added together, so one
30-minute stop filed under two reasons was reported as 60. With endpoints on
record the total is the UNION of the ranges, and ``services/idle_intervals.py``
is the ONE place that arithmetic lives — every figure this router returns comes
from ``summarize()``, including the over-count the old method would have
produced, so the correction is visible rather than merely applied.

Rows filed before the change survive in ``cell_ojidaniya`` and are served as
``legacy_entries``: readable and deletable, never editable, and never added into
the union — they carry no times, so nothing can de-duplicate them.

**An entry COUNTS the moment it is saved** (from 2026-08-22). For one day a
leader's ojidaniya was a REQUEST that the cell's brigadir had to confirm; that
step is gone. Every row is written ``approved``, and what replaces the queue is
a different split of who may do what: a leader FILES and never corrects — only
the unit's brigadir, an admin/top-manager, or a ``CAP_IDLE_APPROVE`` grantee
covering the unit may edit or delete an entry, the leader's own included — and
the brigadir is TOLD of every entry a leader files (``idle_request_new``, the
«Yangi kutish kiritildi» bell/DM), so the register is reviewed after the fact
instead of gated before it. ``rejected`` rows from the request regime stay in
the table exactly as they were: visible, read-only, deletable by the same
people. Nothing is pending any more, so nothing blocks a day close.

The daily-actual «Perenaladka» entry that used to be this page's second tab
lives on the Setup-times page now (routers/setup_times.py «Fakt» endpoints);
this router is Ojidaniya-only.

Gated by the ``idle-cell`` page. ``PAGE_ACCESS["idle-cell"]`` stays EMPTY — the
page opens for a supervisor and their leaders (from 2026-08-21) through
per-profile ``page.view.idle-cell`` grants with "own" scope, never through a
role tick, which would open it to every supervisor and leader on the platform
at once.

Reads/writes are scoped to the caller's cells — admins/top-managers see all, a
``page.view.idle-cell`` "all" grant sees all, supervisors/shift-managers their
unit's cells, leaders their own. The scope ladder is server-side and re-decided
on every write, so the frontend's role-adaptive toolbar is a DISPLAY decision
only: it removes controls whose every option the server would answer the same
way, and can never widen what a caller reaches."""
import logging
import math
from collections import defaultdict
from datetime import date as date_t, datetime, timedelta, timezone
from html import escape
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Cell, CellOjidaniya, CellOjidaniyaInterval, Manager, RoleProfile
from app.capabilities import (
    CAP_IDLE_APPROVE, cap_scope, page_admin, page_cap, page_scope_is_all, profile_unit_ids,
)
from app.capability_alerts import alert_grant_use, page_grant_used
from app.permissions import require_page
from app.security import require_auth
from app.services import factory_scope
from app.services import (action_log, cell_archive, cell_hours, cell_links, idle_intervals,
                          idle_lock, idle_scope, unit_twins)
from app.services.sheets_reader import CLEANERS_CATS
from app import identity

router = APIRouter(prefix="/api/idle-cell", tags=["idle-cell"])

log = logging.getLogger(__name__)

PAGE = "idle-cell"

# Canonical Ojidaniya categories — mirrors backend/app/services/sheets_reader.py
# SHIFT_CATEGORY_ORDER. Cat H never had a To'xtamaganda half (its 2nd source
# column is a people-count), so an ojidaniya on it is always a real stop.
IDLE_CATEGORIES = ["Cat A", "Cat A2", "Cat B", "Cat C", "Cat D", "Cat D2",
                   "Cat D3", "Cat E", "Cat F", "Cat G", "Cat H", "Cat I"]
_VALID = set(IDLE_CATEGORIES)
_ALWAYS_STOPPED = {"Cat H"}


def _cat_lock(db: Session, payload: dict):
    """The categories this caller may see here, or ``None`` for every one.

    A «Kutish mas'uli» reads this page as the EVENT log behind their own cause
    and nothing else — `services/idle_scope` is THE definition, and it is
    applied on the server because a page that merely hides rows is a page whose
    query string hands them back.

    ``None`` = no narrowing (everybody else, unchanged). An EMPTY list is a real
    answer — an owner whose categories were all re-assigned matches nothing —
    so callers test it with `idle_scope.empty_scope`, never with `if not`.
    """
    return idle_scope.viewer_categories(db, payload)


def _require_unlocked(db: Session, payload: dict) -> None:
    """Refuse a WRITE from a category-locked caller.

    An owner answers for a cause across the whole plant; they do not stand in
    any cell and they file nothing. `_may_decide` already answers False for
    them (they hold no unit), so edit and delete were closed by construction —
    but CREATE is gated on the day being open, not on a unit, so without this
    an owner could file an entry on somebody else's shopfloor. Stated as its
    own guard rather than left to that accident.
    """
    if idle_scope.is_owner(payload):
        raise HTTPException(status_code=403,
                            detail="Read-only: you answer for a category, not a cell")


def _own_units(db: Session, payload: dict) -> Optional[list[int]]:
    """`profile_unit_ids` of the caller — and, for a brigadir with a unit on
    EACH shift, both of them (`unit_twins`; Artikova Masuda, 2026-12-22: her
    login is her shift-1 unit, and her night cell stood on no list of hers).
    None = not restricted by unit."""
    units = profile_unit_ids(db, identity.viewer_profile_key(db, payload))
    if units and payload.get("role") == "supervisor":
        return unit_twins.with_twins(db, units)
    return units


def _scoped_cells(db: Session, payload: dict, *pages: str) -> list[Cell]:
    """Every cell the caller may see/enter, admins = all. Built generically so a
    future ``page.view.idle-cell`` grant to a supervisor/leader Just Works.
    `pages` = which pages' "all"-scope grants widen the view, ANY of them. The
    changeover («Perenaladka») data is reachable from two pages, so its call
    sites pass both — a viewer granted "all" on either door sees every cell
    through it, otherwise a grant on one page would be silently narrowed by the
    other's absence."""
    role = payload.get("role")
    page_list = pages or (PAGE,)
    q = db.query(Cell)
    # A top-manager pinned to one plant: that plant's cells (2026-11-26).
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:
        return q.filter(Cell.manager_id.in_(plant or [factory_scope.NO_UNIT])).all()
    if role in ("admin", "top-manager") or any(page_scope_is_all(db, payload, p) for p in page_list):
        return q.all()
    if role == "leader":
        lpid = identity.viewer_leader_profile_id(db, payload)
        return q.filter(Cell.leader_id == lpid).all() if lpid else []
    units = _own_units(db, payload)
    if units is None:      # unrestricted-by-unit fallback (safety)
        return q.all()
    if not units:
        return []
    return q.filter(Cell.manager_id.in_(units)).all()


def _cells_on(db: Session, payload: dict, supervisor_id: int, day: str) -> list[Cell]:
    """The cells of one unit ON ``day`` within the caller's reach — the unit
    each stood in THAT day (`cell_links`, 2026-10-12), never the current
    column alone: a cell that has since moved to another brigadir is still
    its old unit's on the old days, and one that moved in is not before it
    arrived. A cell archived before the day is gone from it (`cell_archive`).

    With no cell's brigadir changed from ``day`` on, exactly the old filter.
    A cell that moved away is outside a unit-scoped caller's current reach;
    it is added back only for a caller whose reach covers ``supervisor_id``
    itself (a leader's reach is their own cells and is not widened)."""
    scoped = _scoped_cells(db, payload)
    moved = cell_links.changed_since("manager_id", day)
    if not moved:
        return [c for c in scoped
                if c.manager_id == supervisor_id and cell_archive.alive(c, day)]
    have = {c.id for c in scoped}
    want = moved - have
    if want and _reaches_unit(db, payload, supervisor_id):
        scoped = scoped + db.query(Cell).filter(Cell.id.in_(sorted(want))).all()

    def unit(c) -> Optional[int]:
        return (cell_links.value_on(c, "manager_id", day) if c.id in moved
                else c.manager_id)
    return [c for c in scoped if unit(c) == supervisor_id and cell_archive.alive(c, day)]


def _unit_on(cell, day) -> Optional[int]:
    """The unit a cell stood in on ``day`` (`cell_links`, 2026-10-12) — whose
    closed day an entry dated ``day`` belongs to. The current column for a cell
    whose brigadir never changed, exactly as before."""
    if cell is None:
        return None
    return cell_links.value_on(cell, "manager_id", day)


def _reaches_unit(db: Session, payload: dict, unit_id: int) -> bool:
    """Does the caller's `_scoped_cells` reach cover a whole unit — the same
    ladder, asked of one unit (a leader's reach is cells, never a unit)."""
    role = payload.get("role")
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:
        return unit_id in plant
    if role in ("admin", "top-manager") or page_scope_is_all(db, payload, PAGE):
        return True
    if role == "leader":
        return False
    units = _own_units(db, payload)
    return units is None or unit_id in units


def _valid_date(s: str) -> bool:
    try:
        datetime.strptime(s, "%Y-%m-%d")
        return True
    except (ValueError, TypeError):
        return False


# ── who may CORRECT ──────────────────────────────────────────────────────────
# An entry counts the moment it is saved, so the page's second question beside
# "may this caller see the cell" is: may they CHANGE what is on it. A leader
# files and is done; whoever answers for the unit corrects.
#
# It is deliberately NOT `_scoped_cells` membership. That ladder ends in an
# unrestricted-by-unit fallback (`units is None` → every cell) which exists so a
# role nobody listed cannot be locked out of a page they were granted — a
# widening. Read editing rights off it and a guest holding a page grant would
# be able to rewrite every entry on the platform. So the editor is named
# explicitly, the way `leaders._may_decide` names one:
#
#   • admin / top-manager                      — always
#   • the supervisor whose unit owns the cell   — their own register, no grant needed
#   • a CAP_IDLE_APPROVE grantee covering it    — a delegated editor
#
# Everyone else — leaders, and shift-managers or "all"-grantees without the
# capability — adds entries, however much of the page they can see, and may
# not touch one afterwards, their own included. `CAP_IDLE_APPROVE` keeps its
# name from the request regime; what it grants now is this reach.


def _decider(db: Session, payload: dict) -> dict:
    """The caller's editing reach, resolved ONCE per request.

    Built as a context rather than a per-cell question because both halves cost
    a query: a payload answering forty cells would otherwise pay for them forty
    times over."""
    role = payload.get("role")
    ctx = {"role": role, "all": role in ("admin", "top-manager") or page_admin(db, payload, PAGE),
           "own_units": set(), "granted_units": set()}
    # A top-manager pinned to one plant corrects that plant's cells only.
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:
        ctx["all"] = False
        ctx["own_units"] = set(plant)
        return ctx
    if ctx["all"]:
        return ctx

    # The cell's own brigadir. Resolved through the PROFILE, not the token's
    # role_id, because one brigadir profile may be held by several accounts.
    if role == "supervisor":
        own = _own_units(db, payload)
        if own:
            ctx["own_units"] = set(own)

    scope = cap_scope(db, payload, CAP_IDLE_APPROVE)
    if scope == "all":
        ctx["all"] = True
    elif scope == "own":
        granted = _own_units(db, payload)
        if granted:
            ctx["granted_units"] = set(granted)
    return ctx


def _may_decide(ctx: dict, cell: Optional[Cell]) -> bool:
    """May this caller edit/delete entries on this cell?

    A cell with no supervisor (``manager_id`` NULL) has no brigadir to answer
    for it, so only an admin may correct it — never nobody, which would strand
    the row."""
    if ctx.get("all"):
        return True
    mid = getattr(cell, "manager_id", None)
    if not mid:
        return False
    return mid in ctx["own_units"] or mid in ctx["granted_units"]


def _row_perm(e: CellOjidaniyaInterval, may_decide: bool, day_open: bool) -> dict:
    """What this caller may do to THIS row — decided here, on the server, and
    shipped with the row.

    The client never re-derives it (the `is_own` rule the comment threads
    follow): permission depends on the caller's reach, the row's status and the
    day's lock at once, and a second spelling of that on the client is a second
    answer.

    Authorship is deliberately NOT a factor: a leader's own entry is theirs to
    read, not to rework — once saved it belongs to the register, and the unit's
    brigadir is who corrects it. A ``rejected`` row (left over from the request
    regime) is read-only for everyone and may only be retired. ``can_decide``
    is always False: there is no decision left to make, and the key survives
    only so an older client finds the shape it expects."""
    status = e.status or "approved"
    return {
        "can_edit":   day_open and may_decide and status != "rejected",
        "can_delete": day_open and may_decide,
        "can_decide": False,
    }


def _names_for(db: Session, keys) -> dict:
    """Resolve entry-author profile keys to display names, in ONE pair of
    queries however many rows the day holds.

    THREE roles write to this ledger now (2026-08-21): a leader filing their own
    cell, the unit's brigadir correcting it, an admin filling a gap. A row that
    does not say who filed it leaves the reader unable to tell their own
    correction from the entry it corrected — and the entries are free-text
    reasons, so there is nothing else on the row that identifies an author.
    Read live from the profile, exactly like ``identity.profile_display_name``
    (whose per-row form this batches), so a rename propagates instead of
    leaving stale snapshots on old rows.

    A key that resolves to nothing is simply absent from the map: an unknown
    author must read as unknown, never as somebody else."""
    mgr_ids, prof_ids, parsed = set(), set(), {}
    for k in {k for k in keys if k}:
        role, ref = identity.parse_profile_key(k)
        if not role or not ref:
            continue
        parsed[k] = (role, ref)
        (mgr_ids if role == "supervisor" else prof_ids).add(ref)
    mgrs = {m.id: m.name for m in db.query(Manager).filter(
        Manager.id.in_(mgr_ids)).all()} if mgr_ids else {}
    profs = {p.id: p.name for p in db.query(RoleProfile).filter(
        RoleProfile.id.in_(prof_ids)).all()} if prof_ids else {}
    out = {}
    for k, (role, ref) in parsed.items():
        name = mgrs.get(ref) if role == "supervisor" else profs.get(ref)
        if name:
            out[k] = name
    return out


def _interval_json(e: CellOjidaniyaInterval, names: Optional[dict] = None,
                   perm: Optional[dict] = None, people: Optional[float] = None) -> dict:
    """One ojidaniya event. ``minutes`` and ``next_day`` are DERIVED here rather
    than on the client so the midnight rule (end <= start ⇒ next day) has one
    definition; a range the client measured differently would show a duration
    that disagrees with the total printed beside it."""
    return {
        "id": e.id,
        "category": e.category,
        "start": e.start,
        "end": e.end,
        "stopped": bool(e.stopped),
        "note": e.note or "",
        # «Tozalovchilar» — NULL = the whole cell (every non-Tozalash entry,
        # and every Tozalash one filed before the count existed).
        "cleaners": e.cleaners,
        # The count is above the cell's people as they stand NOW — typed or
        # lowered after the entry was saved. The figures count the cell's
        # people for it (`idle_intervals.people_pieces`); this says so.
        "over_people": bool(e.cleaners is not None and people is not None
                            and e.cleaners > _crew_cap(people)),
        "minutes": idle_intervals.duration(e.start, e.end),
        "next_day": idle_intervals.to_min(e.end) <= idle_intervals.to_min(e.start),
        # HOW the clock got here. A live row's start/end were stamped on the
        # LEADER'S DEVICE at the moment of the press, so `created_at` is the
        # only independent instant on the row: the gap between the end and it
        # is how long the record waited for signal — or, where the device clock
        # was wrong, the evidence of it. Served together for that reason;
        # neither answers anything on its own.
        "live": bool(getattr(e, "client_key", None)),
        "created_at": e.created_at.isoformat() if e.created_at else None,
        "entered_by": e.entered_by_profile,
        "entered_by_name": (names or {}).get(e.entered_by_profile),
        "updated_at": e.updated_at.isoformat() if e.updated_at else None,
        # Status and the decision half survive for the rows the request regime
        # left behind: a `rejected` row still shows who refused it and why. New
        # rows are `approved` with nothing here — nobody decided them.
        "status": e.status or "approved",
        "decision_note": e.decision_note or None,
        "decided_by": e.decided_by_profile,
        "decided_by_name": (names or {}).get(e.decided_by_profile),
        "decided_at": e.decided_at.isoformat() if e.decided_at else None,
        **(perm or {"can_edit": False, "can_delete": False, "can_decide": False}),
    }


def _legacy_json(e: CellOjidaniya, names: Optional[dict] = None,
                 can_delete: bool = False) -> dict:
    """A pre-2026-08-20 minutes-only row. Read-only, and deliberately NOT folded
    into the union: with no start or end there is no way to know which of its
    minutes another entry already counted."""
    return {
        "id": e.id,
        "category": e.category,
        "stopped": float(e.stopped or 0),
        "not_stopped": float(e.not_stopped or 0),
        "note": e.note or "",
        "entered_by": e.entered_by_profile,
        "entered_by_name": (names or {}).get(e.entered_by_profile),
        "updated_at": e.updated_at.isoformat() if e.updated_at else None,
        "can_delete": can_delete,
    }


def _cell_json(c: Cell, intervals: list, requests: list, legacy: list,
               leader: Optional[str] = None, can_manage: bool = False,
               can_add: bool = False, people: Optional[float] = None,
               hours: Optional[list] = None) -> dict:
    return {
        "cell_id": c.id,
        "verifix_code": c.verifix_code,
        "sap_code": c.sap_code,
        "wc_group": c.wc_group,   # work-centre group letter (services/wc_group.py)
        "name_uz": c.name_workshop_uz,
        "name_uz_cyrl": c.name_workshop_uz_cyrl,
        "name_ru": c.name_workshop_ru,
        "name_en": c.name_workshop_en,
        # The cell's owning leader (role_profiles) — canonical uz-Latin name, the
        # UI transliterates it. Nearly 1:1 with cells, so the page shows it per
        # row and filters by it rather than grouping. NULL = unassigned.
        "leader_id": c.leader_id,
        "leader": leader,
        # `intervals` is APPROVED rows only, and `summary` is computed from
        # exactly that list. `requests` is what the request regime left behind
        # — REJECTED rows, kept visible with their reason so a leader can tell
        # a refusal from an entry they never filed — and it must not reach the
        # union, the overlap correction or the загрузка; keeping it in a second
        # list means no arithmetic anywhere had to learn what a status is.
        "intervals": intervals,
        "requests": requests,
        "legacy_entries": legacy,
        # May this caller edit/delete entries on the cell (any author's).
        "can_manage": can_manage,
        "can_add": can_add,
        # How many people stood in the cell that day, and the most a Tozalash
        # may state (`_crew_cap`) — both null while nobody typed it.
        "people": None if people is None else round(float(people), 2),
        "cleaners_max": _crew_cap(people),
        # The clock the cell works, `["20:00", "08:00"]` (its own hours, else its
        # shift's) — a brigadir with a unit on each shift files her night cell
        # along it. Null = no shift to inherit from.
        "hours": hours,
        # The whole ledger for this cell-day, computed in ONE place.
        "summary": idle_intervals.summarize(intervals),
    }


@router.get("/supervisors")
def list_supervisors(
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Supervisors (units) that own cells in the caller's scope, with their shift
    — the toolbar's supervisor picker (the All/1/2 shift tabs filter it)."""
    cells = _scoped_cells(db, payload)
    ids = {c.manager_id for c in cells if c.manager_id}
    if not ids:
        return []
    mgrs = db.query(Manager).filter(Manager.id.in_(ids), Manager.archived == False).all()  # noqa: E712
    mgrs.sort(key=lambda m: (m.shift or 0, (m.name or "").lower()))
    defs = cell_hours.defaults(db)
    return [{"id": m.id, "name": m.name, "shift": m.shift, "zagruzka_on": bool(m.zagruzka_on),
             # The unit's shift clock: the page reads which date a night unit is
             # on from it (`idleTime.shiftDayAt`) — never a DATE sent from here,
             # which a remembered answer would hand back the next day.
             "hours": list(defs[m.shift]) if m.shift in defs else None}
            for m in mgrs]


@router.get("/cells")
def list_cells(
    supervisor_id: int = Query(...),
    date: str = Query(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Cells under one supervisor (must be in the caller's scope) plus each
    cell's ojidaniya events for the date, its read-only legacy rows, and the
    computed summary."""
    if not _valid_date(date):
        raise HTTPException(status_code=400, detail="Invalid date")
    # A cell archived before the date is gone from it (`cell_archive`), and a
    # cell is the unit's on the date only if it stood in it then (`cell_links`).
    cells = _cells_on(db, payload, supervisor_id, date)
    if not cells:
        return {"cells": []}
    ids = [c.id for c in cells]

    # The category lock, applied to BOTH row models: the legacy minutes-only
    # rows carry a category too, and leaving them whole would show an owner
    # somebody else's cause on the same card.
    lock = _cat_lock(db, payload)
    if idle_scope.empty_scope(lock):
        return {"day": idle_lock.day_info(db, supervisor_id, date, payload),
                "cells": [], "cat_locked": list(lock)}

    ivq = db.query(CellOjidaniyaInterval).filter(
        CellOjidaniyaInterval.cell_id.in_(ids),
        CellOjidaniyaInterval.date == date,
    )
    legq = db.query(CellOjidaniya).filter(
        CellOjidaniya.cell_id.in_(ids),
        CellOjidaniya.date == date,
    )
    if lock is not None:
        ivq = ivq.filter(CellOjidaniyaInterval.category.in_(lock))
        legq = legq.filter(CellOjidaniya.category.in_(lock))
    ivs = ivq.all()
    legs = legq.all()
    # Every author AND every decider (rejected rows still name one) resolved
    # together, so one day costs one pair of queries no matter how many people
    # touched the unit's cells.
    names = _names_for(db, [e.entered_by_profile for e in ivs + legs]
                       + [e.decided_by_profile for e in ivs])

    # The day's lock and the caller's editing reach — both once per request,
    # then applied per row.
    day = idle_lock.day_info(db, supervisor_id, date, payload)
    day_open = day["can_write"]
    ctx = _decider(db, payload)
    by_id = {c.id: c for c in cells}
    people = _people_on(db, supervisor_id, date)

    approved_by_cell: dict = defaultdict(list)
    requests_by_cell: dict = defaultdict(list)
    for e in ivs:
        decide = _may_decide(ctx, by_id.get(e.cell_id))
        row = _interval_json(e, names, _row_perm(e, decide, day_open),
                             people.get(e.cell_id))
        # Anything not approved goes to the second list. After the 2026-08-22
        # one-shot that is only ever `rejected`; routing by "not approved"
        # rather than by "rejected" means a stray row can never vanish from
        # both lists.
        (approved_by_cell if row["status"] == "approved" else requests_by_cell)[e.cell_id].append(row)
    # Chronological — an event log read in any other order stops being a log.
    for rows in list(approved_by_cell.values()) + list(requests_by_cell.values()):
        rows.sort(key=lambda r: (idle_intervals.to_min(r["start"]), r["end"]))

    legacy_by_cell: dict = defaultdict(list)
    for e in legs:
        # A legacy row has no author question to answer — it predates the
        # interval model entirely — so only a unit editor may retire one.
        legacy_by_cell[e.cell_id].append(
            _legacy_json(e, names, day_open and _may_decide(ctx, by_id.get(e.cell_id))))

    lids = {c.leader_id for c in cells if c.leader_id}
    leaders = {p.id: p.name for p in db.query(RoleProfile).filter(
        RoleProfile.id.in_(lids),
    ).all()} if lids else {}
    cells.sort(key=lambda c: (c.verifix_code or "").lower())
    unit = db.query(Manager).filter(Manager.id == supervisor_id).first()
    defs = cell_hours.defaults(db)

    def hours_of(c: Cell) -> Optional[list]:
        a, b, _src = cell_hours.resolve(c.shift_start, c.shift_end,
                                        unit.shift if unit else None, defs)
        return [a, b] if a and b else None

    out = [
        # `can_add` loses the day's own answer for a category-locked caller:
        # they answer for a CAUSE across the plant and stand in no cell, so the
        # writers refuse them (`_require_unlocked`). A button that is drawn and
        # then 403s is worse than no button.
        _cell_json(c, approved_by_cell.get(c.id, []), requests_by_cell.get(c.id, []),
                   legacy_by_cell.get(c.id, []), leaders.get(c.leader_id),
                   can_manage=_may_decide(ctx, c),
                   can_add=day_open and lock is None,
                   people=people.get(c.id), hours=hours_of(c))
        for c in cells
    ]
    return {
        "day": day,
        "cells": out,
        # Which categories this answer was narrowed to, or null. The page prints
        # it, because a register showing a fraction of a day without saying so
        # reads as a quiet shift.
        "cat_locked": None if lock is None else list(lock),
    }


@router.get("/day-summary")
def day_summary(
    manager_id: int = Query(...),
    date: str = Query(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """How much ojidaniya the unit's cells carry for one day, and how much of it
    LEADERS filed — the two numbers the day-close dialog on Daily/Staff prints
    («Bugun liderlar N ta kutish kiritdi — ko'rib chiqdingizmi?»).

    Auth-only and unit-scoped, NOT page-gated: the brigadir closing their day
    is very often somebody nobody granted `/idle-cell` to (the page opens per
    profile), and the one fact they need before signing off — that a leader
    entered downtime on their unit today — must not 403 on them. What they may
    ask about is bounded the other way: an admin/top-manager any unit, a
    supervisor only the unit(s) their own profile covers, everyone else nothing.

    Counts APPROVED rows only, the same set every figure on the platform reads;
    a rejected leftover is not downtime and is not counted here either."""
    if not _valid_date(date):
        raise HTTPException(status_code=400, detail="Invalid date")
    role = payload.get("role")
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None and manager_id not in plant:
        raise HTTPException(status_code=403, detail="Not your plant")
    if role not in ("admin", "top-manager") and not page_admin(db, payload, PAGE):
        if role != "supervisor":
            raise HTTPException(status_code=403, detail="Not allowed")
        # Either unit of a brigadir with one on each shift: she closes both
        # from /staff's «1-smena / 2-smena» switch.
        if manager_id not in (_own_units(db, payload) or []):
            raise HTTPException(status_code=403, detail="Not your unit")

    rows = db.query(CellOjidaniyaInterval).join(
        Cell, Cell.id == CellOjidaniyaInterval.cell_id,
    ).filter(
        Cell.manager_id == manager_id,
        CellOjidaniyaInterval.date == date,
        CellOjidaniyaInterval.status == "approved",
    ).all()
    # The cells that stood in the unit ON THAT DAY (`cell_links`, 2026-10-12):
    # a day closed the morning after a cell moved away still counts that
    # cell's entries, and a cell that moved in since counts none of the old
    # day's. Asked only when some cell's brigadir changed from that day on.
    moved = cell_links.changed_since("manager_id", date)
    if moved:
        moved_cells = db.query(Cell).filter(Cell.id.in_(sorted(moved))).all()
        here = {c.id for c in moved_cells
                if cell_links.value_on(c, "manager_id", date) == manager_id}
        gone = {c.id for c in moved_cells} - here
        rows = [r for r in rows if r.cell_id not in gone]
        extra = sorted(c.id for c in moved_cells
                       if c.id in here and c.manager_id != manager_id)
        if extra:
            rows += db.query(CellOjidaniyaInterval).filter(
                CellOjidaniyaInterval.cell_id.in_(extra),
                CellOjidaniyaInterval.date == date,
                CellOjidaniyaInterval.status == "approved",
            ).all()
    return {
        "entries": len(rows),
        "leader_entries": sum(1 for e in rows
                              if (e.entered_by_profile or "").startswith("leader:")),
        "cells": len({e.cell_id for e in rows}),
    }


class IntervalIn(BaseModel):
    cell_id: int
    date: str
    category: str
    start: str
    end: str
    stopped: bool = True
    note: str
    # «Tozalovchilar» — how many people cleaned. REQUIRED on a Tozalash entry
    # (`CLEANERS_CATS`) and ignored on every other one; see `_cleaners_for`.
    cleaners: Optional[int] = None
    # The live recorder's idempotency handle (see CellOjidaniyaInterval). Absent
    # for every hand-typed entry, which is what makes it the marker for "this
    # clock was stamped by a press, not picked on a wheel".
    client_key: Optional[str] = None


FUTURE_GRACE_MIN = 5


def _ends_in_future(day: str, start_min: int, minutes: int,
                    now: Optional[datetime] = None) -> bool:
    """True when a stop filed on ``day`` from ``start_min`` for ``minutes``
    ends later than the plant's wall clock now (+ the grace)."""
    now = now or datetime.now(_TASHKENT)
    end = (datetime.combine(date_t.fromisoformat(day), datetime.min.time(), _TASHKENT)
           + timedelta(minutes=start_min + minutes))
    return end > now + timedelta(minutes=FUTURE_GRACE_MIN)


def _validate(body: IntervalIn, db: Session, payload: dict) -> tuple[str, bool, int]:
    """Everything an ojidaniya must satisfy, in one place — both writers call it.
    The UI makes each of these unpickable rather than merely rejected, but the
    endpoint is reachable without the UI, so it re-decides all of them."""
    if not _valid_date(body.date):
        raise HTTPException(status_code=400, detail="Invalid date")
    if body.category not in _VALID:
        raise HTTPException(status_code=400, detail="Invalid category")
    note = (body.note or "").strip()
    if not note:
        raise HTTPException(status_code=400, detail="A reason is required")
    s, e = idle_intervals.to_min(body.start), idle_intervals.to_min(body.end)
    if s is None or e is None:
        raise HTTPException(status_code=400, detail="Invalid time")
    # end == start would otherwise be carried past midnight into a silent
    # 24-hour stop — the one range no operator ever means to file.
    if s == e:
        raise HTTPException(status_code=400, detail="The end must differ from the start")
    # A day in the future can never be CLOSED (`staff.close_day` refuses one),
    # so a row filed against it could never be locked either — it would sit
    # outside the register's only guarantee for good.
    if date_t.fromisoformat(body.date) > date_t.today():
        raise HTTPException(status_code=400, detail="Cannot file a future date")
    # …nor a future TIME (the operator, 2026-11-29: at 14:00 a brigadir filed
    # today's 16:52–17:00 Tozalash — a wait that had not happened). The range's
    # end, carried past midnight like everywhere else, must have passed on the
    # plant's wall clock. Reading the clock against the row's own date can only
    # make a time look EARLIER than it was, never later, so a night shift's stop
    # is never refused by it. `FUTURE_GRACE_MIN` absorbs a phone clock a few
    # minutes fast.
    if _ends_in_future(body.date, s, idle_intervals.duration(body.start, body.end)):
        raise HTTPException(status_code=400, detail={
            "code": "future_time",
            "message": "Cannot file a time that has not happened yet",
        })
    scoped ={c.id: c for c in _scoped_cells(db, payload)}
    if body.cell_id not in scoped:
        raise HTTPException(status_code=403, detail="This cell is not in your scope")
    if not cell_archive.alive(scoped[body.cell_id], body.date):
        raise HTTPException(status_code=400, detail="This cell was archived before that day")
    # Cat H has no not-stopped half; forcing it here keeps the one category that
    # cannot answer the question from carrying a meaningless answer.
    stopped = True if body.category in _ALWAYS_STOPPED else bool(body.stopped)
    return note, stopped, idle_intervals.duration(body.start, body.end)


# The ceiling on a Tozalash count where the cell's own number is not typed yet —
# a typo guard, not a rule about people.
_CLEANERS_MAX = 200


def _people_on(db: Session, manager_id: Optional[int], day: str) -> dict[int, float]:
    """``{cell_id: people}`` — how many people stood in each of the unit's cells
    on ``day``, i.e. `idle_source.cell_headcount`, the very weight the unit's
    ojidaniya is averaged by, never a second count of its own.

    Handed EVERY cell of the unit, because `cell_people` splits a work centre
    over the cells it is given: a one-cell list would read every other group's
    people as this cell's own. A cell nobody typed is absent."""
    if not manager_id:
        return {}
    try:
        d = date_t.fromisoformat(day)
    except (TypeError, ValueError):
        return {}
    from app.services import idle_source
    # Every cell that stood in the unit on that day — including one that has
    # since moved to another brigadir (`cell_links`, 2026-10-12): the split is
    # over the cells standing at a work centre THAT day.
    cells = idle_source.cells_with_moved(
        db, db.query(Cell).filter(Cell.manager_id == manager_id).all(),
        [manager_id], d, d)
    if not cells:
        return {}
    return {cid: n for (cid, dd), n in
            idle_source.cell_headcount(db, cells, d, d).items() if dd == day}


def _crew_cap(people: Optional[float]) -> Optional[int]:
    """The most cleaners a cell may state — its people, rounded UP so a
    work centre shared evenly (2.5 each) never blocks a whole person. None
    while the cell's number is not typed."""
    if people is None:
        return None
    return math.ceil(round(float(people), 4))


def _cleaners_for(body: "IntervalIn", db: Session, cell: Optional[Cell], day: str,
                  current: Optional[int] = None) -> Optional[int]:
    """The «Tozalovchilar» count this save stores — THE entry rule
    (2026-09-29, the operator's rulings).

    Only a Tozalash entry carries one; every other category stores NULL, which
    reads as the whole cell. On a Tozalash it is REQUIRED — a whole number of
    people, never more than the cell's people that day
    (`idle_source.cell_headcount`, rounded up), and anything up to
    ``_CLEANERS_MAX`` while the brigadir has not typed that number yet.

    A body that carries NO ``cleaners`` key at all comes from a tab still open
    on a bundle from before the count existed. It cannot see the field, so it
    is never refused over it — the `wc_group` precedent: a new entry is read as
    the whole cell, as every entry was until now, and an edit keeps whatever
    count the row carries. A live record queued on such a tab would otherwise
    be refused for good and its stop lost."""
    if body.category not in CLEANERS_CATS:
        return None
    if "cleaners" not in body.model_fields_set:
        return current
    n = body.cleaners
    if n is None:
        raise HTTPException(status_code=400, detail={
            "code": "cleaners_required",
            "message": "Enter how many people cleaned"})
    # The people of the unit the cell stood in ON THE ENTRY'S DAY (`cell_links`).
    unit = cell_links.value_on(cell, "manager_id", day) if cell is not None else None
    cap = _crew_cap(_people_on(db, unit, day).get(getattr(cell, "id", None)))
    limit = cap if cap is not None else _CLEANERS_MAX
    if n < 1 or n > limit:
        raise HTTPException(status_code=400, detail={
            "code": "cleaners_above_people" if cap is not None and n > cap
                    else "cleaners_invalid",
            "max": limit,
            "message": f"The number of people who cleaned must be 1–{limit}"})
    return int(n)


def _alert(db: Session, payload: dict, cell_id: int, date: str, key: str, changes: list):
    """This page opens for non-admins only through role×page ticks or a personal
    page grant — the latter is a delegated power, so its use warns the admins."""
    if not page_grant_used(db, payload, PAGE):
        return
    cell = db.query(Cell).filter_by(id=cell_id).first()
    alert_grant_use(
        db, payload, page_cap(PAGE), key,
        details=[("cell", cell.verifix_code if cell else f"#{cell_id}"), ("date", date)],
        changes=changes, native=False,
    )


def _cell_of(db: Session, cell_id: int) -> Optional[Cell]:
    return db.query(Cell).filter(Cell.id == cell_id).first()


def _tell(db: Session, profile: Optional[str], nkey: str, params: dict,
          markup_fn=None, rich_fn=None, subject=None) -> None:
    """Tell one person what was entered on their unit — bell row plus a DM to
    every account holding that profile.

    Lazy import and swallowed failures on purpose: ``routers.staff`` pulls in
    half the app, and a Telegram outage must never be the reason an entry
    fails to save. The entry is the record; the message is about it.

    **It commits.** ``notify_profile`` only ``db.add()``s the bell row and
    documents that the caller commits — and every call here happens AFTER the
    write's own commit, so without this the request-scoped session closes and
    the bell row is rolled back. The DM would still go out, which is the worst
    version of the bug: the person is pinged about something their
    notifications list has no record of, and a profile nobody has claimed yet
    (bell-only, no DM) is told nothing at all."""
    if not profile:
        return
    try:
        from app.routers.staff import notify_profile
        notify_profile(db, profile, nkey, params,
                       markup_fn=markup_fn, rich_fn=rich_fn, subject=subject)
        db.commit()
    except Exception:
        db.rollback()
        log.exception("idle-cell: could not notify %s about %s", profile, nkey)


# ── the «new ojidaniya» Rich card ─────────────────────────────────────────────
#
# What the brigadir is DMed when a leader files an entry on their unit. The
# bell row keeps the one-line ``idle_request_new`` template; the DM is a rich
# message (sendRichMessage) laid out so the reader can judge the entry from
# the phone without opening anything: who filed it, on which cell, the cause
# in words rather than a code, the window and its length, whether the cell
# actually stood still, whether the загрузка will count it, the leader's own
# note, and where the cell's day now stands. It degrades to the classic DM on
# a client that cannot render it (``send_tg_notification``).

_TASHKENT = timezone(timedelta(hours=5))

_RICH_L = {
    "uz": {
        "title": "Yangi kutish kiritildi",
        "intro": "{who} <b>{cell}</b> yacheykasiga yangi kutish kiritdi. Yozuv hisobga olindi — kunni yopishdan oldin ko'rib chiqing.",
        "th_field": "Maydon", "th_value": "Qiymat",
        "cell": "Yacheyka", "leader": "Lider", "unit": "Brigada", "date": "Sana",
        "category": "Kategoriya", "time": "Vaqt", "duration": "Davomiyligi", "cleaners": "Tozalovchilar",
        "state": "Holat", "load": "Zagruzkada",
        "stopped": "🔴 Yacheyka to'xtagan", "not_stopped": "🟡 Yacheyka to'xtamagan",
        "load_yes": "✅ Hisobga olinadi",
        "load_no_ns": "➖ Hisobga olinmaydi (yacheyka to'xtamagan)",
        "load_no_cat": "➖ Hisobga olinmaydi («{label}» faqat Ojidaniya sahifasida)",
        "note": "Izoh", "today": "Bugun shu yacheykada",
        "today_line": "{n} ta kutish · to'xtaganda jami <b>{m} daq</b> (har daqiqa bir marta hisoblangan)",
        "hint": "Kunni yopish — kutishlarni ko'rib chiqish demakdir: xato yozuvni brigadir tuzatadi yoki o'chiradi.",
        "when": "Kiritildi: {when}", "btn": "Kutishlarni ochish", "min": "daq",
    },
    "uz_cyrl": {
        "title": "Янги кутиш киритилди",
        "intro": "{who} <b>{cell}</b> ячейкасига янги кутиш киритди. Ёзув ҳисобга олинди — кунни ёпишдан олдин кўриб чиқинг.",
        "th_field": "Майдон", "th_value": "Қиймат",
        "cell": "Ячейка", "leader": "Лидер", "unit": "Бригада", "date": "Сана",
        "category": "Категория", "time": "Вақт", "duration": "Давомийлиги", "cleaners": "Тозаловчилар",
        "state": "Ҳолат", "load": "Загрузкада",
        "stopped": "🔴 Ячейка тўхтаган", "not_stopped": "🟡 Ячейка тўхтамаган",
        "load_yes": "✅ Ҳисобга олинади",
        "load_no_ns": "➖ Ҳисобга олинмайди (ячейка тўхтамаган)",
        "load_no_cat": "➖ Ҳисобга олинмайди («{label}» фақат Ожидания саҳифасида)",
        "note": "Изоҳ", "today": "Бугун шу ячейкада",
        "today_line": "{n} та кутиш · тўхтаганда жами <b>{m} дақ</b> (ҳар дақиқа бир марта ҳисобланган)",
        "hint": "Кунни ёпиш — кутишларни кўриб чиқиш демакдир: хато ёзувни бригадир тузатади ёки ўчиради.",
        "when": "Киритилди: {when}", "btn": "Кутишларни очиш", "min": "дақ",
    },
    "ru": {
        "title": "Внесено новое ожидание",
        "intro": "{who} внёс(ла) новое ожидание по ячейке <b>{cell}</b>. Запись уже учтена — проверьте её до закрытия дня.",
        "th_field": "Поле", "th_value": "Значение",
        "cell": "Ячейка", "leader": "Лидер", "unit": "Бригада", "date": "Дата",
        "category": "Категория", "time": "Время", "duration": "Длительность", "cleaners": "Убирали (чел.)",
        "state": "Состояние", "load": "В загрузке",
        "stopped": "🔴 Ячейка стояла", "not_stopped": "🟡 Ячейка не останавливалась",
        "load_yes": "✅ Учитывается",
        "load_no_ns": "➖ Не учитывается (ячейка не останавливалась)",
        "load_no_cat": "➖ Не учитывается («{label}» — только на странице Ожидания)",
        "note": "Комментарий", "today": "Сегодня по этой ячейке",
        "today_line": "{n} ожид. · итого при остановке <b>{m} мин</b> (каждая минута учтена один раз)",
        "hint": "Закрытие дня и есть проверка ожиданий: ошибочную запись бригадир исправляет или удаляет.",
        "when": "Внесено: {when}", "btn": "Открыть ожидания", "min": "мин",
    },
    "en": {
        "title": "New idle time entered",
        "intro": "{who} entered a new idle interval for cell <b>{cell}</b>. It already counts — review it before closing the day.",
        "th_field": "Field", "th_value": "Value",
        "cell": "Cell", "leader": "Leader", "unit": "Unit", "date": "Date",
        "category": "Category", "time": "Time", "duration": "Duration", "cleaners": "Cleaners",
        "state": "State", "load": "In the load",
        "stopped": "🔴 Cell was stopped", "not_stopped": "🟡 Cell kept running",
        "load_yes": "✅ Counted",
        "load_no_ns": "➖ Not counted (the cell kept running)",
        "load_no_cat": "➖ Not counted («{label}» shows only on the Ojidaniya page)",
        "note": "Note", "today": "Today at this cell",
        "today_line": "{n} interval(s) · stopped total <b>{m} min</b> (each minute counted once)",
        "hint": "Closing the day is the review: the brigadir corrects or deletes a wrong entry.",
        "when": "Entered: {when}", "btn": "Open idle times", "min": "min",
    },
}


def _new_entry_card(db: Session, e: CellOjidaniyaInterval, cell: Optional[Cell],
                    who: str):
    """``(rich_fn, markup_fn)`` for the brigadir's «new ojidaniya» DM — both
    per-language, both built off facts gathered ONCE here so the card the
    unit's several holders read is the same card.

    The day's standing is the UNION of the cell's stopped ranges
    (``idle_intervals.merged_spans``), the same arithmetic the /idle-cell
    timeline and the загрузка use — a plain sum would double-count the very
    overlap this entry may have just created."""
    from app.services.ojidaniya_svodka import CAT_LABELS, WEEKDAYS
    from app.services.sheets_reader import OJIDANIYA_ONLY_CATS
    from app.routers.staff import _fmt_date
    from app.config import settings

    code = getattr(cell, "verifix_code", None) or f"#{e.cell_id}"
    leader = (identity.profile_display_name(
        db, identity.profile_key("leader", getattr(cell, "leader_id", None)))
        if cell is not None else None)
    unit = None
    if cell is not None and cell.manager_id:
        unit = db.query(Manager.name).filter(Manager.id == cell.manager_id).scalar()
    minutes = idle_intervals.duration(e.start, e.end)
    rows = (db.query(CellOjidaniyaInterval)
            .filter(CellOjidaniyaInterval.cell_id == e.cell_id,
                    CellOjidaniyaInterval.date == e.date,
                    CellOjidaniyaInterval.status == "approved").all())
    day_n = len(rows)
    day_m = sum(sp["minutes"] for sp in idle_intervals.merged_spans(
        [{"start": r.start, "end": r.end, "stopped": bool(r.stopped)} for r in rows]))
    try:
        wd = date_t.fromisoformat(e.date).weekday()
    except ValueError:
        wd = None
    when = datetime.now(_TASHKENT).strftime("%d.%m.%Y %H:%M")
    url = f"{settings.webapp_url.rstrip('/')}/idle-cell"

    def rich(lang: str) -> str:
        t = _RICH_L.get(lang) or _RICH_L["ru"]
        labels = CAT_LABELS.get(lang) or CAT_LABELS["uz"]
        cat_label = labels.get(e.category, e.category)
        day = _fmt_date(e.date, lang)
        if wd is not None:
            day += f", {(WEEKDAYS.get(lang) or WEEKDAYS['uz'])[wd]}"
        if e.category in OJIDANIYA_ONLY_CATS:
            load = t["load_no_cat"].format(label=escape(cat_label))
        elif not e.stopped:
            load = t["load_no_ns"]
        else:
            load = t["load_yes"]

        def row(k, v):
            return f"<tr><td>{escape(t[k])}</td><td>{v}</td></tr>"

        trs = [row("cell", f"<code>{escape(code)}</code>")]
        if leader:
            trs.append(row("leader", escape(leader)))
        if unit:
            trs.append(row("unit", escape(unit)))
        trs += [
            row("date", escape(day)),
            row("category", f"<b>{escape(cat_label)}</b> <i>({escape(e.category)})</i>"),
            row("time", f"<b>{escape(e.start)} – {escape(e.end)}</b>"),
            row("duration", f"<b>{minutes} {escape(t['min'])}</b>"),
        ]
        if e.cleaners is not None:
            trs.append(row("cleaners", f"<b>{int(e.cleaners)}</b>"))
        trs += [
            row("state", t["stopped"] if e.stopped else t["not_stopped"]),
            row("load", load),
        ]
        parts = [
            f"<h4>🕒 {escape(t['title'])}</h4>",
            "<p>" + t["intro"].format(who=escape(who), cell=escape(code)) + "</p>",
            "<table bordered striped>"
            f"<tr><th>{escape(t['th_field'])}</th><th>{escape(t['th_value'])}</th></tr>"
            + "".join(trs) + "</table>",
        ]
        if e.note:
            parts.append(f"<blockquote>📝 <b>{escape(t['note'])}:</b> {escape(e.note)}</blockquote>")
        parts.append(
            f"<p>📊 <b>{escape(t['today'])}:</b> "
            + t["today_line"].format(n=day_n, m=day_m) + "</p>")
        parts.append(f"<p><i>{escape(t['hint'])}</i></p>")
        parts.append(f"<p>🕒 {escape(t['when'].format(when=when))}</p>")
        return "".join(parts)

    def markup(lang: str):
        from telebot import types
        t = _RICH_L.get(lang) or _RICH_L["ru"]
        kb = types.InlineKeyboardMarkup()
        kb.add(types.InlineKeyboardButton(t["btn"], web_app=types.WebAppInfo(url=url)))
        return kb

    return rich, markup


def _row_facts(e: CellOjidaniyaInterval, cell: Optional[Cell]) -> dict:
    """The shared vocabulary every idle-cell notification is written in."""
    return {
        "cell": (getattr(cell, "verifix_code", None) or f"#{e.cell_id}"),
        "category": e.category,
        "time": f"{e.start}–{e.end}",
        "date": e.date,
    }


@router.post("/intervals")
def create_interval(
    body: IntervalIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Log one ojidaniya. Overlapping an existing one is ALLOWED and expected —
    a cell can genuinely be waiting on two causes at once, and the union is what
    keeps the shared minutes from being counted twice.

    The row counts from this moment, whoever files it. What differs by caller
    is only who gets TOLD: an author who could not correct the entry themselves
    (a leader) is filing onto somebody else's register, so that unit's brigadir
    is notified of it; a brigadir or admin entering their own is not told about
    their own work. The answer is the server's, because the endpoint is
    reachable without the UI."""
    _require_unlocked(db, payload)
    note, stopped, _ = _validate(body, db, payload)

    # A REPLAY of a record this server already wrote. The live recorder re-sends
    # until it gets an answer, and a reply lost on the way back is
    # indistinguishable from a request that never arrived — so without this the
    # second attempt files a second ojidaniya, and nothing about the row could
    # ever prove it was not a real one (a cell may genuinely wait on two causes
    # over the same minutes). Answered with the row already on record, and
    # deliberately BEFORE the day lock: the day may have been closed in the
    # meantime, and refusing a record that is already stored would send the
    # recorder round the loop for ever over work that is done.
    key = (body.client_key or "").strip() or None
    prior = (db.query(CellOjidaniyaInterval)
               .filter(CellOjidaniyaInterval.client_key == key).first()) if key else None
    if prior is not None:
        # `_validate` has already refused a cell outside the caller's scope, so
        # a guessed key can only ever name a row they may read anyway. A key
        # pointing at a DIFFERENT cell is not a replay of this request.
        if prior.cell_id != body.cell_id:
            raise HTTPException(status_code=409,
                                detail="This record id belongs to another cell")
        return _interval_json(
            prior, _names_for(db, [prior.entered_by_profile]),
            _row_perm(prior, _may_decide(_decider(db, payload),
                                         _cell_of(db, prior.cell_id)), True))

    cell = _cell_of(db, body.cell_id)
    idle_lock.require_open(db, _unit_on(cell, body.date), body.date)
    # After the replay answer above, never before it: a record already stored
    # must not be refused because the cell's people changed since it was sent.
    cleaners = _cleaners_for(body, db, cell, body.date)

    ctx = _decider(db, payload)
    decides = _may_decide(ctx, cell)
    # A cell with no brigadir has nobody to review a leader's entry, and no
    # listing could show it either (every view is keyed on a supervisor) — so
    # it is refused at the door rather than counted where nobody can see or
    # correct it, for the same reason a future date is.
    if not decides and not getattr(cell, "manager_id", None):
        raise HTTPException(status_code=400,
                            detail="This cell has no brigadir to review the entry")
    viewer = identity.viewer_profile_key(db, payload)

    e = CellOjidaniyaInterval(
        cell_id=body.cell_id, date=body.date, category=body.category,
        start=body.start, end=body.end, stopped=stopped, note=note,
        cleaners=cleaners,
        entered_by_profile=viewer,
        status="approved",
        client_key=key,
    )
    db.add(e)
    try:
        db.commit()
    except IntegrityError:
        # Two sends of ONE record crossed in flight — the lookup above missed
        # because neither had committed yet. The loser re-reads the winner's row
        # rather than failing: the record IS filed, and a 500 here would leave
        # the recorder retrying something that already succeeded. Same answer
        # `leader_tasks._sup_row` gives to the same race.
        db.rollback()
        won = (db.query(CellOjidaniyaInterval)
                 .filter(CellOjidaniyaInterval.client_key == key).first()) if key else None
        if won is None:
            raise
        return _interval_json(
            won, _names_for(db, [won.entered_by_profile]),
            _row_perm(won, _may_decide(_decider(db, payload),
                                       _cell_of(db, won.cell_id)), True))
    db.refresh(e)
    _alert(db, payload, e.cell_id, e.date, "idle_cell.interval_added",
           [("category", None, e.category), ("time", None, f"{e.start}–{e.end}"),
            ("note", None, e.note)]
           + ([("cleaners", None, e.cleaners)] if e.cleaners is not None else []))
    action_log.enrich(
        target_kind="interval", target_id=e.id,
        target_name=getattr(cell, "verifix_code", None),
        unit_id=getattr(cell, "manager_id", None), day=e.date,
        details=[("cell", getattr(cell, "verifix_code", None) or f"#{e.cell_id}"),
                 ("date", e.date), ("category", e.category),
                 ("start", e.start), ("end", e.end),
                 ("minutes", idle_intervals.duration(e.start, e.end)),
                 ("state", "stopped" if e.stopped else "not_stopped")]
                + ([("cleaners", e.cleaners)] if e.cleaners is not None else []),
        reason=e.note,
    )

    if not decides and cell is not None and cell.manager_id:
        # The unit's brigadir is the one who reviews it. Admins are deliberately
        # not DMed per entry: a chat carrying every cell's waits is a chat
        # nobody reads.
        who = identity.profile_display_name(db, viewer) or "—"
        rich_fn, markup_fn = _new_entry_card(db, e, cell, who)
        _tell(db, identity.profile_key("supervisor", cell.manager_id),
              "idle_request_new",
              {**_row_facts(e, cell), "leader_name": who, "cleaners": e.cleaners},
              markup_fn=markup_fn, rich_fn=rich_fn,
              # The bell opens the day the wait was filed on.
              subject=("idle", str(e.date)[:10]) if e.date else None)

    return _interval_json(e, _names_for(db, [e.entered_by_profile]),
                          _row_perm(e, decides, True))


@router.put("/intervals/{interval_id}")
def update_interval(
    interval_id: int,
    body: IntervalIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Correct one ojidaniya in place. The cell it belongs to is checked twice —
    the row's own cell and the body's — so an edit can never walk an entry into
    a cell the caller may write to from one the caller may not read.

    Status never moves here: the row was approved when it was saved and stays
    so, and a rejected leftover is read-only (``_row_perm``)."""
    e = db.query(CellOjidaniyaInterval).filter(CellOjidaniyaInterval.id == interval_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Entry not found")
    if e.cell_id not in {c.id for c in _scoped_cells(db, payload)}:
        raise HTTPException(status_code=403, detail="This cell is not in your scope")
    _require_unlocked(db, payload)
    note, stopped, _ = _validate(body, db, payload)

    cell = _cell_of(db, e.cell_id)
    idle_lock.require_open(db, _unit_on(cell, e.date), e.date)
    ctx = _decider(db, payload)
    decides = _may_decide(ctx, cell)
    perm = _row_perm(e, decides, True)
    if not perm["can_edit"]:
        # An entry belongs to the register, not to whoever filed it: its author
        # may read it, and the unit's brigadir is who corrects it.
        raise HTTPException(status_code=403, detail="Only the unit's brigadir may edit this entry")
    # Read against the ROW's own cell and day — the ones the edit keeps.
    cleaners = _cleaners_for(body, db, cell, e.date, current=e.cleaners)

    old = (e.category, f"{e.start}–{e.end}", bool(e.stopped), e.note or "", e.cleaners)
    e.category, e.start, e.end = body.category, body.start, body.end
    e.stopped, e.note, e.cleaners = stopped, note, cleaners
    db.commit()
    db.refresh(e)

    new = (e.category, f"{e.start}–{e.end}", bool(e.stopped), e.note or "", e.cleaners)
    diff = [(k, o, n) for k, o, n in
            zip(("category", "time", "stopped", "note", "cleaners"), old, new) if o != n]
    if diff:
        _alert(db, payload, e.cell_id, e.date, "idle_cell.interval_edited", diff)
    action_log.enrich(
        target_kind="interval", target_id=e.id,
        target_name=getattr(cell, "verifix_code", None),
        unit_id=getattr(cell, "manager_id", None), day=e.date,
        details=[("cell", getattr(cell, "verifix_code", None) or f"#{e.cell_id}"),
                 ("date", e.date)],
        changes=diff, reason=e.note,
    )

    return _interval_json(e, _names_for(db, [e.entered_by_profile, e.decided_by_profile]),
                          _row_perm(e, decides, True))


@router.delete("/intervals/{interval_id}", status_code=204)
def delete_interval(
    interval_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Remove one ojidaniya (scope-checked; unit editors only)."""
    _require_unlocked(db, payload)
    e = db.query(CellOjidaniyaInterval).filter(CellOjidaniyaInterval.id == interval_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Entry not found")
    if e.cell_id not in {c.id for c in _scoped_cells(db, payload)}:
        raise HTTPException(status_code=403, detail="This cell is not in your scope")
    cell = _cell_of(db, e.cell_id)
    idle_lock.require_open(db, _unit_on(cell, e.date), e.date)
    ctx = _decider(db, payload)
    if not _row_perm(e, _may_decide(ctx, cell), True)["can_delete"]:
        raise HTTPException(status_code=403, detail="Only the unit's brigadir may delete this entry")
    # Snapshot before the delete — the row is unreadable after commit.
    cell_id, date = e.cell_id, e.date
    gone_id, gone_note = e.id, e.note or ""
    changes = [("category", e.category, None), ("time", f"{e.start}–{e.end}", None),
               ("note", e.note or "", None)]
    if e.cleaners is not None:
        changes.append(("cleaners", e.cleaners, None))
    db.delete(e)
    db.commit()
    _alert(db, payload, cell_id, date, "idle_cell.interval_deleted", changes)
    action_log.enrich(
        target_kind="interval", target_id=gone_id,
        target_name=getattr(cell, "verifix_code", None),
        unit_id=getattr(cell, "manager_id", None), day=date,
        details=[("cell", getattr(cell, "verifix_code", None) or f"#{cell_id}"),
                 ("date", date)],
        changes=changes, reason=gone_note,
    )


@router.delete("/{entry_id}", status_code=204)
def delete_legacy(
    entry_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Retire one pre-2026-08-20 minutes-only row (scope-checked). There is no
    writer for that table any more: a row with no start and no end cannot be
    de-duplicated against anything, so the only honest operations left on it are
    reading it and replacing it with real ranges."""
    _require_unlocked(db, payload)
    e = db.query(CellOjidaniya).filter(CellOjidaniya.id == entry_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Entry not found")
    if e.cell_id not in {c.id for c in _scoped_cells(db, payload)}:
        raise HTTPException(status_code=403, detail="This cell is not in your scope")
    cell = _cell_of(db, e.cell_id)
    idle_lock.require_open(db, _unit_on(cell, e.date), str(e.date))
    if not _may_decide(_decider(db, payload), cell):
        raise HTTPException(status_code=403, detail="Only the unit's brigadir may retire a legacy row")
    cell_id, date = e.cell_id, str(e.date)
    gone_id, gone_cat, gone_note = e.id, e.category, e.note or ""
    changes = [("stopped", float(e.stopped or 0), None),
               ("not_stopped", float(e.not_stopped or 0), None),
               ("note", e.note or "", None)]
    db.delete(e)
    db.commit()
    _alert(db, payload, cell_id, date, "idle_cell.deleted", changes)
    action_log.enrich(
        target_kind="interval", target_id=gone_id,
        target_name=getattr(cell, "verifix_code", None),
        unit_id=getattr(cell, "manager_id", None), day=date,
        details=[("cell", getattr(cell, "verifix_code", None) or f"#{cell_id}"),
                 ("date", date), ("category", gone_cat), ("type", "legacy")],
        changes=changes, reason=gone_note,
    )
