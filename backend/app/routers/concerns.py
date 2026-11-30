"""
Leader concerns ("Xavotirlar") API.

A concern is owned by a leader's pre-created *profile* (role_profiles), so it
can be logged for a leader who hasn't claimed their profile yet — the leader
inherits it on registration. Every role works within its scope:

- admin         — everything, full manage, picks supervisor → leader
- top-manager   — sees everything; manages ONLY concerns escalated to them
- shift-manager — their shift's units, full manage, picks supervisor → leader
- supervisor    — their own unit's leaders, full manage, picks a leader
- leader        — their own rows only (no picker — always writes on themselves);
                  may create and edit open concerns, and once a supervisor sends
                  one DOWN to them they hold it: they set its status (including
                  done) and may send it back up. A concern they don't hold stays
                  theirs to edit but never to resolve, delete or escalate

Escalation ("uplift"): every concern starts at the "supervisor" level and moves
one step at a time along leader → supervisor → shift-manager → top-manager, each
step requiring a reason (POST /{id}/escalate, direction up|down). "leader" is
the bottom step and a DOWNGRADE destination only — nothing is created there; a
supervisor hands a concern down to the leader it was logged against (no picker,
the row already names them), and either side can move it back up. The handler at
the concern's CURRENT level and everyone above it in the chain (within their
scope) keep edit rights; levels below turn read-only. Top-management is
person-specific — the shift-manager picks one top-manager profile, and only
that person (plus admin) may act on the concern. Each move notifies the
receiving handler(s) via the bell + a Telegram DM and is recorded in
concern_escalations (the history modal).

Ownership ("Owner" column): the person who CREATED the concern, keyed by their
profile identity (owner_role + owner_profile_id) and resolved to the current
profile name at view time; concern_owner keeps a name snapshot as a fallback
(legacy rows: whatever free text was typed, without a position).

Every new concern notifies three people via the bell + a Telegram DM: whoever
HOLDS it at the step it opened on, the BRIGADIR of the cell's unit — always,
even when an admin or a shift-manager raises it straight to a level above them
— and the LEADER the cell belongs to ("a concern was added for you"). Each is
addressed as a profile, so the DM reaches every account holding it and an
unclaimed profile inherits the bell row on registration; the author is never
notified about their own action and no account is DMed twice.

Deadline ("Срок"): set by the RECEIVER, never by the creator (2026-09-23, the
operator's directive). A new concern carries none. Whoever holds it says how
many days they need at the moment they take it into work (status → doing),
the count starts that day (``deadline_from``), and while it is in work only
they — or an admin — may move it. ``_due`` is the one answer to «when does it
run out»; deadlines creators typed before this keep counting from entry_date.
Access is gated by the ``concerns`` page in the access matrix.
"""
import json
import logging
import re
from decimal import Decimal
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    Admin, Cell, ConcernEscalation, Factory, LeaderConcern, LeaderConcernComment,
    Manager, RoleProfile, TelegramUserRole,
)
from app.capabilities import page_admin, page_cap, page_scope_is_all
from app.capability_alerts import alert_grant_use, page_grant_used
from app.permissions import require_page
from app.services import (action_log, cell_archive, concerns_deck, concerns_narrative, report_week,
                          shift_scope)
from app.services.concerns_export import build_concerns_workbook
from app.services import factory_scope
from app.services.factory_scope import factory_manager_ids, resolve_factory
from app.services.ojidaniya_matrix import TZ as PLANT_TZ, today_local
from app.translit import transliterate, transliterate_text
from app.xlsx_delivery import PPTX_MIME, deliver_file, deliver_xlsx
# Reuse the shared notification helpers: notify_profile addresses a PERSON (one
# bell row on the profile + a DM to every account holding it), _notify is the
# single-account fallback for legacy rows that resolve to no profile.
from app import identity
from app.web_auth import stored_role_ref as _stored_role_ref
from app.routers.auth import ADMIN_ROLE_REF
from app.routers.staff import _notify, _profile_key, notify_profile
# The export's meta strip flattened for the action register — the same
# `meta` shape the Quality export sends, so one spelling serves both.
from app.routers.quality import _scope_line

router = APIRouter(prefix="/api/concerns", tags=["concerns"])

VALID_STATUSES = {"todo", "doing", "done"}

# Department categories a concern can fall under — the "по отделам" whitelist.
# The client renders each key's label per language (concerns.category.<key>); the
# backend only validates membership. Keep this list in sync with the frontend
# CATEGORIES array in Concerns.jsx.
CATEGORIES = {
    "ars", "inventory", "warehouse", "fridge", "procurement", "logistics",
    "it", "washing", "plan", "hr", "technologist", "raw_material",
    "security", "kitchen", "other",
}

# Escalation chain, bottom → top. New concerns still open at "supervisor" (the
# column default); "leader" is reached only by a supervisor sending one down.
LEVELS = ["leader", "supervisor", "shift-manager", "top-manager"]
LEVEL_IDX = {l: i for i, l in enumerate(LEVELS)}

# Roles that pick a leader when creating (everyone but the leader themself).
PICKER_ROLES = ("admin", "shift-manager", "supervisor")
# The roles with a step of their own in the chain — each files a new concern
# to the step above it (_resolve_target), grant or no grant.
CHAIN_CREATORS = ("leader", "supervisor", "shift-manager")


def _files_as_admin(db: Session, payload: dict) -> bool:
    """Files a new concern the way an admin does — picking the level, with the
    admin's pickers: an admin, or a holder of the page's admin grant whose own
    role has no step of its own in the chain (a top-manager, …). A brigadir or
    a shift manager holding the grant still files through their own step."""
    role = payload.get("role")
    return role == "admin" or (role not in CHAIN_CREATORS
                               and page_admin(db, payload, "concerns"))


# The longest deadline a receiver may give themselves. Wide enough for any real
# job, and a bound that keeps `deadline_from + days` inside a date — the old
# free field, typed by creators, accepted «999999».
MAX_DEADLINE_DAYS = 365
# The most concerns one export writes stage sheets for — «Barcha vaqt» holds
# ~9,000 today; the cap only stops a body nobody's register could have sent.
STAGE_EXPORT_MAX = 50000

# Pages whose grant opens the ROW-LEVEL actions on one concern — edit/status,
# escalate, history, delete and the comment thread. «Yacheyka havotirlari»
# (routers/cell_concerns.py) files into this very table at level="leader" and
# uplifts through this very escalate, so its page must reach these handlers or
# the feature would need a second spelling of "resolve a concern" and "hand a
# concern to the brigadir" — the two rules it exists to reuse.
#
# Widening these is safe because the page gate is NOT what protects a row:
# every one of these handlers re-decides access per row through _visible_concern
# / _assert_can_edit / _can_set_status, which are unchanged. What is deliberately
# NOT widened is the register (GET ""), the create endpoint and the pickers —
# those answer with rows and names the caller has not been scoped to, so a
# cell-concerns grantee reaching them would be handed the whole /concerns
# surface for a page that only ever shows their own cells' worker filings.
ROW_ACTION_PAGES = ("concerns", "cell-concerns")


def _sm_names(db: Session) -> dict:
    """manager_id → the shift-manager name(s) answerable for that unit.
    Feeds responsible_name for shift-manager-level rows (the only level whose
    holder isn't already a column on the concern); several managers covering
    one unit render comma-joined.

    The in-memory twin of ``shift_scope.role_ids_for_unit`` — same rule, one
    pass instead of a query per unit: every shift-manager answers for every
    unit since 2026-11-04.
    """
    names = [n for (n,) in db.query(RoleProfile.name)
             .filter(RoleProfile.role == "shift-manager")
             .order_by(RoleProfile.name).all()]
    if not names:
        return {}
    joined = ", ".join(names)
    return {mid: joined for (mid,) in db.query(Manager.id).all()}


def _cell_leaders(db: Session) -> dict:
    """cell code → (cell id, owning leader's name, that leader's supervisor's
    name). Cells are first-class rows (cells.verifix_code UNIQUE + leader_id →
    role_profiles.id); the Concerns table shows the leader who owns a concern's
    cell, resolved live so re-assignments stay current. The supervisor is the
    leader's unit brigadir (role_profiles.manager_id → managers), falling back
    to the cell's own owning unit for leaderless cells. The id rides along so
    the frontend's cell references can link to /cells/:id."""
    return {
        code: (cid, leader, sup)
        for cid, code, leader, sup in (
            db.query(Cell.id, Cell.verifix_code, RoleProfile.name, Manager.name)
            .outerjoin(RoleProfile, and_(RoleProfile.id == Cell.leader_id,
                                         RoleProfile.role == "leader"))
            .outerjoin(Manager, Manager.id == func.coalesce(RoleProfile.manager_id,
                                                            Cell.manager_id))
        )
    }


def _cell_leader_recipient(db: Session, cell_code: str):
    """(holder_telegram_ids, profile_key, leader_name) for the leader who owns
    ``cell_code`` — the person a concern is *about*. On create they get a
    "concern added for you" bell/DM. An empty holder list = the leader profile
    is unclaimed, so the bell row queues on the profile and is inherited on
    registration. Returns None when the cell has no owning leader."""
    code = (cell_code or "").strip()
    if not code:
        return None
    row = (
        db.query(Cell.leader_id, RoleProfile.name)
        .join(RoleProfile, RoleProfile.id == Cell.leader_id)
        .filter(Cell.verifix_code == code, RoleProfile.role == "leader")
        .first()
    )
    if not row:
        return None
    leader_id, leader_name = row
    # Every account working as this leader. A leader role row's role_id is the
    # UNIT, not the profile, so filtering role_id=leader_id matched whichever
    # unit happened to share the profile's id — delivering the concern text to
    # an unrelated leader — or nothing at all. Resolve through the profile.
    holders = identity.profile_holders(db, _profile_key("leader", leader_id))
    return (holders, _profile_key("leader", leader_id), leader_name or "")


def _cell_leader_name(db: Session, cell_code: str) -> str:
    """Display name of the leader owning a cell — the {leader_name} a
    notification names when the concern row itself carries no snapshot (admin
    and shift-manager creations don't set one)."""
    rec = _cell_leader_recipient(db, cell_code)
    return (rec[2] if rec else "") or ""


def _no(c) -> int:
    """The concern's REGISTER NUMBER — the «№» the page prints and the one the
    notifications name it by, so a DM and the register can be read side by side.
    `id` is the floor for a row written before `seq` existed, exactly as
    _serialize serves it: two spellings of this fallback would let a bell name a
    concern the table calls something else."""
    return c.seq or c.id


def _snippet(text: str) -> str:
    """Concern/reason text trimmed to one notification line."""
    text = text or ""
    return text if len(text) <= 160 else text[:157] + "…"


def _cell_manager_id(db: Session, cell_code: str) -> Optional[int]:
    """The UNIT a cell belongs to — its leader's unit, falling back to the cell's
    own owning unit for leaderless cells (the same resolution _cell_leaders uses
    for the displayed supervisor name).

    Every concern names a cell, so this is what anchors the row to a brigadir:
    it fills brigadir_manager_id for the creators who don't sit on a unit
    themselves (admin, shift-manager). Without it the row has no unit, which
    means the cell's brigadir cannot see it on the page, no factory filter
    matches it, and a step down to the supervisor level lands on nobody."""
    code = (cell_code or "").strip()
    if not code:
        return None
    # FROM the cell, explicitly: the selected column names BOTH tables, so
    # without it SQLAlchemy cannot tell which side the outer join starts from
    # and refuses the query — every concern an admin or a shift-manager filed
    # (the creators with no unit of their own, the only ones who reach this)
    # failed with «Internal Server Error» (found 2026-11-26).
    row = (
        db.query(func.coalesce(RoleProfile.manager_id, Cell.manager_id))
        .select_from(Cell)
        .outerjoin(RoleProfile, and_(RoleProfile.id == Cell.leader_id,
                                     RoleProfile.role == "leader"))
        .filter(Cell.verifix_code == code)
        .first()
    )
    return row[0] if row else None


def _level(c: LeaderConcern) -> str:
    """Escalation level, defaulting to the base a concern opens at."""
    return c.level or "supervisor"


def _due(c: LeaderConcern) -> Optional[date]:
    """THE day a concern's deadline runs out — None while it has none.

    Counted from ``deadline_from``, the day the RECEIVER took the concern into
    work and set it, or — for a deadline its creator typed on filing, before
    2026-09-23 — from ``entry_date``. The register, the cell page, its stats
    and the weekly deck all read this one answer, so none of them re-spells
    the anchor. Overdue is «still open and today is past this day»: the due
    day itself is not yet overdue."""
    if c.deadline_days is None:
        return None
    start = c.deadline_from or c.entry_date
    if start is None:
        return None
    try:
        return start + timedelta(days=int(c.deadline_days))
    except OverflowError:
        # A legacy «999999»: a deadline that never comes, so never overdue.
        return None


def _has_leader(c: LeaderConcern) -> bool:
    """There is a leader identity to hand this concern down to — the profile
    first (the canonical owner, claimed or not), the legacy role row as the
    fallback. False for rows logged without a leader: nothing to receive the
    step, so the send-down action never offers itself."""
    return c.leader_profile_id is not None or c.leader_role_ref is not None


def _holder_name(
    c: LeaderConcern,
    level: str,
    sm_names: Optional[dict] = None,
    owner_names: Optional[dict] = None,
) -> Optional[str]:
    """Who answers for the concern at ``level`` — the level names a STEP in the
    chain, this names the PERSON on it: leader → the leader the concern was
    logged against (resolved live, so renames stay current), supervisor → the
    unit brigadir, shift-manager → the assigned manager (or that unit's shift's
    manager(s)), top-manager → the specifically assigned one.

    ONE definition, read by the row's ``responsible_name`` AND by the escalation
    trail's from/to names, so the register and the history can never disagree
    about who a concern was handed to."""
    if level == "leader":
        return (owner_names or {}).get(("leader", c.leader_profile_id)) or c.leader_name
    if level == "supervisor":
        return c.brigadir_name
    if level == "shift-manager":
        return c.shift_manager_name or (sm_names or {}).get(c.brigadir_manager_id)
    if level == "top-manager":
        return c.top_manager_name
    return None


def _serialize(
    c: LeaderConcern,
    ctx: Optional[dict] = None,
    esc_counts: Optional[dict] = None,
    sm_names: Optional[dict] = None,
    owner_names: Optional[dict] = None,
    cell_leaders: Optional[dict] = None,
    comment_counts: Optional[dict] = None,
) -> dict:
    resolution_days = None
    if c.completion_date and c.entry_date:
        resolution_days = (c.completion_date - c.entry_date).days
    # The clock the "прошло времени" column counts from: the moment the concern
    # reached the level it sits on now, so a handover hands over a fresh timer
    # and no level is charged for time it did not hold the row. A concern that
    # never moved has no stamp — created_at IS that instant.
    held_since = c.level_since or c.created_at
    # When the concern reached whoever holds it NOW, published only once it has
    # MOVED (an up or down step). It is the date a holder reads the row by: a
    # concern handed to a shift-manager on the 25th is the 25th's to them,
    # whenever it was first filed. Until a step happens that moment IS the
    # filing, and the row keeps its filing day (`entry_date`, which a creator
    # may have picked), so a never-moved row answers None. A new concern stamps
    # level_since in the INSERT that writes created_at (one now()) and every
    # step stamps it in a later transaction, so «later than created_at» is
    # exactly «has moved» — and no caller can forget to pass a count for it.
    received_at = (
        c.level_since
        if c.level_since is not None and c.created_at is not None
        and c.level_since > c.created_at
        else None
    )
    # Minute-grained "время выполнения": held_since → done_at. NULL done_at
    # (still open, or done before the column existed) renders as "—".
    resolution_minutes = None
    if c.done_at and held_since:
        resolution_minutes = max(0, int((c.done_at - held_since).total_seconds() // 60))
    level = _level(c)
    # Who answers for the concern right now (see _holder_name — the same
    # definition the escalation trail snapshots on every handover).
    responsible = _holder_name(c, level, sm_names, owner_names)
    # Owner = whoever created the concern, resolved to their CURRENT profile
    # name (renames stay live); the concern_owner snapshot / legacy typed text
    # is the fallback, without a position.
    owner_name = (owner_names or {}).get((c.owner_role, c.owner_profile_id))
    # Live cell lookup: (registry id, current leader, that leader's supervisor).
    cell_id, cell_leader, cell_sup = (cell_leaders or {}).get(
        (c.cell_code or "").strip(), (None, None, None)
    )
    due = _due(c)
    out = {
        "id": c.id,
        # The register number the «№» column prints: assigned in creation order,
        # a property of the concern rather than of the view (see models.py).
        # `id` is the floor for any row the backfill has not reached — an honest
        # number beats a blank cell.
        "seq": _no(c),
        "leader_profile_id": c.leader_profile_id,
        "leader_role_ref": c.leader_role_ref,
        "leader_name": c.leader_name,
        "brigadir_manager_id": c.brigadir_manager_id,
        "brigadir_name": c.brigadir_name,
        "cell_code": c.cell_code,
        # Registry id of that code (None when it matches no cells row) — the
        # frontend renders the code as a link to /cells/:id when present.
        "cell_id": cell_id,
        # The leader currently assigned to this concern's cell, resolved live
        # (falls back to the leader-name snapshot for legacy leader-logged rows).
        "cell_leader_name": (
            cell_leader
            or (c.leader_name or None)
        ) if (c.cell_code or c.leader_name) else None,
        # That leader's supervisor (their unit brigadir), resolved live; the
        # creation-time brigadir snapshot covers rows whose cell no longer maps.
        "cell_supervisor_name": cell_sup or c.brigadir_name or None,
        "category": c.category,
        "concern_owner": c.concern_owner,
        "owner_name": owner_name or c.concern_owner,
        "owner_role": c.owner_role if owner_name else None,
        # Set only on a row a WORKER typed in at a shop-floor PC
        # (/cell-concerns). Non-null is the whole "worker-filed" fact, so
        # /concerns can mark an uplifted row as having come from the floor
        # rather than from a manager, and the cell page can filter on it.
        "worker_name": c.worker_name,
        "concern_text": c.concern_text,
        "status": c.status,
        "deadline_days": c.deadline_days,
        # The day the count started (the receiver's «taken into work» day;
        # null = a creator's deadline from before 2026-09-23, counted from
        # entry_date) and the day it runs out — resolved HERE by _due, so no
        # reader on the client re-derives the anchor.
        "deadline_from": c.deadline_from.isoformat() if c.deadline_from else None,
        "due_date": due.isoformat() if due else None,
        "entry_date": c.entry_date.isoformat() if c.entry_date else None,
        "completion_date": c.completion_date.isoformat() if c.completion_date else None,
        "solution": c.solution,
        "resolution_days": resolution_days,
        "resolution_minutes": resolution_minutes,
        "level": level,
        "top_manager_profile_id": c.top_manager_profile_id,
        "top_manager_name": c.top_manager_name,
        "shift_manager_profile_id": c.shift_manager_profile_id,
        "shift_manager_name": c.shift_manager_name,
        "responsible_name": responsible,
        # When the CURRENT level took the concern — what the elapsed timer of an
        # open row counts from, and the elapsed cell's tooltip.
        "level_since": held_since.isoformat() if held_since else None,
        # …and the same moment as the row's DATE, but only for a concern that
        # has moved (null otherwise — see received_at above). The register's
        # date column, its sort, its period and its export all read this.
        "received_at": received_at.isoformat() if received_at else None,
        "escalation_count": (esc_counts or {}).get(c.id, 0),
        # Size of the discussion thread — the badge on the Comments column.
        "comment_count": (comment_counts or {}).get(c.id, 0),
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }
    # Per-row rights, computed for the requesting viewer (see _can_edit):
    # escalation is one step at a time, blocked on resolved concerns. A leader
    # holds only the bottom step — they may edit their own open rows anywhere in
    # the chain, but only act on the level when the concern has been sent down.
    if ctx is not None:
        manage = _can_edit(ctx, c)
        set_status = _can_set_status(ctx, c)
        is_leader = ctx["role"] == "leader"
        lvl = LEVEL_IDX.get(level, 0)
        out["can_edit"] = manage
        out["can_set_status"] = set_status
        out["can_resolve"] = set_status                       # kept for the status dropdown
        out["can_delete"] = may_delete(ctx["role"]) and (ctx["admin"] or _is_owner(ctx, c))
        # Up: whoever manages the row — a leader only while they hold it, never
        # on a concern that already sits above them.
        out["can_escalate"] = (
            manage and c.status != "done" and lvl < LEVEL_IDX["top-manager"]
            and (not is_leader or level == "leader")
        )
        # Down: never a leader (nothing sits below them), and the last step
        # needs a leader on the row to hand the concern to.
        out["can_deescalate"] = (
            manage and not is_leader and c.status != "done" and lvl > 0
            and (LEVELS[lvl - 1] != "leader" or _has_leader(c))
        )
    return out


class ConcernIn(BaseModel):
    cell_code: Optional[str] = None
    category: Optional[str] = None            # department bucket (see CATEGORIES)
    # Legacy clients still send the old free-text owner — accepted but ignored:
    # the owner is always the authenticated creator now.
    concern_owner: Optional[str] = None
    concern_text: str
    status: str = "todo"
    # The RECEIVER's (see the module docstring): required on the save that
    # takes the concern into work, movable by its holder while it is there,
    # and ignored on create — a creator no longer sets one.
    deadline_days: Optional[int] = None
    entry_date: Optional[date] = None
    completion_date: Optional[date] = None
    # The CLOSING NOTE, carried only by the save that flips a concern to done:
    # the handler writes it into the concern's comment thread and never onto the
    # row (leader_concerns.solution is legacy history). A value sent on any other
    # save is ignored — there is nothing on the row left for it to change.
    solution: Optional[str] = None
    leader_profile_id: Optional[int] = None   # picker roles: which leader to act for
    leader_ref: Optional[int] = None          # legacy clients: telegram_user_roles.id
    level: Optional[str] = None               # admin-only on create: seed the chain step
    top_manager_profile_id: Optional[int] = None    # required when the level is top-manager
    shift_manager_profile_id: Optional[int] = None  # required when the level is shift-manager


# ── role scope helpers ───────────────────────────────────────────────────────

def _shift_manager_profile(db: Session, profile_id: Optional[int],
                           unit_id: Optional[int] = None) -> Optional[RoleProfile]:
    """Validate a picked shift-manager profile, optionally constrained to the
    people answerable for one UNIT (used to keep a supervisor on their own
    shift — and, since 2026-09-02, in their own plant).

    Constrained by the same ``shift_scope.role_ids_for_unit`` the picker list is
    built from, so the list a supervisor is shown and the choice this accepts
    can never be two different sets.
    """
    if not profile_id:
        return None
    prof = db.query(RoleProfile).filter_by(id=profile_id, role="shift-manager").first()
    if not prof:
        return None
    if unit_id is not None and prof.id not in shift_scope.role_ids_for_unit(db, unit_id):
        return None
    return prof


def _shift_unit_ids(db: Session, role_id: Optional[int]) -> list[int]:
    """The units a shift-manager covers — shift AND plant, from shift_scope.
    Archived units stay in: a concern's history must not vanish the day its
    unit is archived."""
    return shift_scope.unit_ids(db, role_id, include_archived=True)


def _own_profile(db: Session, payload: dict) -> Optional[RoleProfile]:
    """The viewing leader's pre-created profile, through THE resolver
    (``identity.viewer_leader_profile_id``): the registration the token names
    first, the (unit, name) match only as its last fallback. Matching on the
    token's unit and name alone answered None for a session minted before a
    rename or a unit move — a token keeps its claims until it is re-issued —
    which emptied the leader's own register and took away their rights on it."""
    pid = identity.viewer_leader_profile_id(db, payload)
    return db.query(RoleProfile).filter_by(id=pid, role="leader").first() if pid else None


def _leader_own_filter(db: Session, payload: dict):
    """SQLAlchemy condition matching the viewing leader's own concerns: by
    profile when it resolves, plus the role-row fallback (legacy rows without a
    profile match, or a stale JWT name during a canonical rename)."""
    conds = [LeaderConcern.leader_role_ref == payload.get("role_ref")]
    prof = _own_profile(db, payload)
    if prof:
        conds.append(LeaderConcern.leader_profile_id == prof.id)
    return or_(*conds)


def _owner_filter(payload: dict):
    """SQLAlchemy condition matching concerns the caller created (non-leader
    roles — owner_profile_id is managers.id for supervisors, role_profiles.id
    for the rest). Lets a creator always see their own concern even once it
    sits at a level above their own step."""
    return and_(
        LeaderConcern.owner_role == payload.get("role"),
        LeaderConcern.owner_profile_id == payload.get("role_id"),
    )


def _scope_query(query, payload: dict, db: Session):
    """Restrict a LeaderConcern query to what the caller may see: their own
    creations, concerns assigned to them, and the chain below them in scope.

    A personal ``page.view.concerns`` grant at "all" lifts the chain filter
    entirely — that scope is what the grant means. It widens READING only;
    _can_edit / _assert_can_edit still decide who may touch a row."""
    role = payload.get("role")
    # A top-manager pinned to one plant (`factory_scope.viewer_unit_ids`,
    # 2026-11-26) reads that plant's concerns, plus whatever was raised to them
    # or filed by them — a concern waiting on them is theirs wherever it is.
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:
        return query.filter(or_(
            LeaderConcern.brigadir_manager_id.in_(plant or [factory_scope.NO_UNIT]),
            LeaderConcern.top_manager_profile_id == payload.get("role_id"),
            _owner_filter(payload),
        ))
    if role in ("admin", "top-manager") or page_scope_is_all(db, payload, "concerns"):
        return query
    if role == "shift-manager":
        unit_ids = _shift_unit_ids(db, payload.get("role_id"))
        return query.filter(or_(
            LeaderConcern.brigadir_manager_id.in_(unit_ids),
            LeaderConcern.shift_manager_profile_id == payload.get("role_id"),
            _owner_filter(payload),
        ))
    if role == "supervisor":
        return query.filter(or_(
            LeaderConcern.brigadir_manager_id == payload.get("role_id"),
            _owner_filter(payload),
        ))
    return query.filter(_leader_own_filter(db, payload))


def _viewer_ctx(db: Session, payload: dict) -> dict:
    """Everything _can_edit needs about the caller, resolved once per request
    (the list endpoint reuses it across every row)."""
    role = payload.get("role")
    ctx = {
        "role": role,
        # An admin's hand over every row — an admin or the page's admin grant.
        "admin": page_admin(db, payload, "concerns"),
        "role_id": payload.get("role_id"),
        "role_ref": payload.get("role_ref"),
        "own_profile_id": None,
        "shift_units": set(),
    }
    if role == "leader":
        prof = _own_profile(db, payload)
        ctx["own_profile_id"] = prof.id if prof else None
    elif role == "shift-manager":
        ctx["shift_units"] = set(_shift_unit_ids(db, payload.get("role_id")))
    return ctx


# Why a leader's DELETE is refused, as the dialog prints it.
LEADER_DELETE_REFUSED = (
    "A leader cannot delete a concern. Resolve it, or raise it to the brigadir, "
    "who can delete it."
)


def may_delete(role: Optional[str]) -> bool:
    """May a caller of this ROLE delete a concern at all?

    Everybody but a leader (the operator, 2026-11-20: «a leader may not delete a
    worker's concern at all»). It was «supervisor and above» before too — a
    delete is a resolve loophole for the person the concern is about — but the
    page's admin grant (`page.admin.concerns`) let a leader through; it no
    longer does. Identity, not a power, so no grant reopens it (the rule
    docs/permissions.md keeps for an admin identity). The row's own check
    (_assert_can_edit) still decides for everybody else.
    """
    return role != "leader"


def _is_owner(ctx: dict, c: LeaderConcern) -> bool:
    """The authenticated caller CREATED this concern (Owner-column identity)."""
    role = ctx["role"]
    if role == "leader":
        return (
            (c.leader_role_ref is not None and c.leader_role_ref == ctx["role_ref"])
            or (ctx["own_profile_id"] is not None and c.leader_profile_id == ctx["own_profile_id"])
        )
    return (
        c.owner_role == role
        and c.owner_profile_id is not None
        and c.owner_profile_id == ctx["role_id"]
    )


def _is_responsible(ctx: dict, c: LeaderConcern) -> bool:
    """The caller is the person who currently HOLDS the concern at its level —
    the only one (besides admin) allowed to change its STATUS. Each level names
    its holder on the row: leader → the leader it was logged against, supervisor
    → the brigadir, shift-manager → the picked shift-manager, top-manager → the
    picked top-manager."""
    role = ctx["role"]
    level = _level(c)
    if level == "leader":
        # A concern sent down to the leader is theirs to answer for — the same
        # identity match that makes it "their own row" (_is_owner).
        return role == "leader" and _is_owner(ctx, c)
    if level == "supervisor":
        return role == "supervisor" and c.brigadir_manager_id == ctx["role_id"]
    if level == "shift-manager":
        return (
            role == "shift-manager"
            and c.shift_manager_profile_id is not None
            and c.shift_manager_profile_id == ctx["role_id"]
        )
    if level == "top-manager":
        return (
            role == "top-manager"
            and c.top_manager_profile_id is not None
            and c.top_manager_profile_id == ctx["role_id"]
        )
    return False


def _can_edit(ctx: dict, c: LeaderConcern) -> bool:
    """MANAGE rights — view, edit fields, escalate/deescalate. The owner and
    everyone above them in the chain (inside their scope) may manage; changing
    the STATUS is reserved to the responsible holder (see _can_set_status).
    Admin manages everything; a leader may edit only their own still-open row;
    top-managers manage only what's assigned to them."""
    role = ctx["role"]
    if ctx["admin"]:
        return True
    if role == "leader":
        return _is_owner(ctx, c) and c.status != "done"
    if _is_owner(ctx, c) or _is_responsible(ctx, c):
        return True
    lvl = LEVEL_IDX.get(_level(c), 0)
    if role == "shift-manager":
        return c.brigadir_manager_id in ctx["shift_units"] and lvl <= LEVEL_IDX["shift-manager"]
    if role == "supervisor":
        return c.brigadir_manager_id == ctx["role_id"] and lvl <= LEVEL_IDX["supervisor"]
    return False  # top-manager (only assigned, handled above) and anything else


def _can_set_status(ctx: dict, c: LeaderConcern) -> bool:
    """Only the responsible holder at the current level (plus admin) may move
    the status between To do / Doing / Done. A leader's hold ends the moment
    they mark it done — same rule as _can_edit, so the dropdown never offers a
    reopen the PUT would then reject; reopening is the supervisor's call."""
    if ctx["admin"]:
        return True
    if not _is_responsible(ctx, c):
        return False
    return ctx["role"] != "leader" or c.status != "done"


def _assert_can_edit(payload: dict, c: LeaderConcern, db: Session):
    """403 with a scope- or level-specific message when _can_edit says no."""
    ctx = _viewer_ctx(db, payload)
    if _can_edit(ctx, c):
        return
    role = ctx["role"]
    if role == "top-manager":
        raise HTTPException(status_code=403, detail="Only concerns escalated to you can be managed")
    if role == "shift-manager" and c.brigadir_manager_id not in ctx["shift_units"]:
        raise HTTPException(status_code=403, detail="This concern is outside your shift")
    if role == "supervisor" and c.brigadir_manager_id != ctx["role_id"]:
        raise HTTPException(status_code=403, detail="This concern is outside your unit")
    if role == "leader":
        own = (c.leader_role_ref is not None and c.leader_role_ref == ctx["role_ref"]) or (
            ctx["own_profile_id"] is not None and c.leader_profile_id == ctx["own_profile_id"]
        )
        if not own:
            raise HTTPException(status_code=403, detail="You can only manage your own concerns")
        if c.status == "done":
            raise HTTPException(status_code=403, detail="A resolved concern can only be managed by the supervisor and above")
    raise HTTPException(status_code=403, detail="This concern has been escalated above your level")


def _claimed_role_row(db: Session, prof: RoleProfile) -> Optional[TelegramUserRole]:
    """The approved leader role row that claimed this profile, if any — leader
    role rows bind to profiles via (unit, canonical name)."""
    return db.query(TelegramUserRole).filter_by(
        role="leader",
        role_id=prof.manager_id,
        full_name=prof.name,
        status="approved",
    ).first()


def _creator_identity(db: Session, payload: dict):
    """(owner_role, owner_profile_id, name_snapshot) for the authenticated
    creator — what the Owner column is keyed by. Profile ids follow the bell's
    _profile_key semantics: role_profiles.id for admin/leader/shift-manager,
    managers.id for supervisors (the manager row IS the profile). The snapshot
    lands in concern_owner as the display fallback."""
    role = payload.get("role")
    prof = None
    if role == "leader":
        prof = _own_profile(db, payload)
    elif role == "supervisor":
        mgr = db.query(Manager).filter_by(id=payload.get("role_id")).first()
        return "supervisor", payload.get("role_id"), (mgr.name if mgr else payload.get("full_name"))
    elif role == "shift-manager":
        prof = db.query(RoleProfile).filter_by(id=payload.get("role_id"), role="shift-manager").first()
    elif role == "admin":
        a = db.query(Admin).filter_by(telegram_id=int(payload["sub"])).first()
        if a and a.profile_id:
            prof = db.query(RoleProfile).filter_by(id=a.profile_id, role="admin").first()
    else:
        # A grantee filing as an admin (_files_as_admin) stays THEMSELVES —
        # their own profile, never the admin's.
        _, pid = identity.parse_profile_key(identity.viewer_profile_key(db, payload))
        prof = db.query(RoleProfile).filter_by(id=pid, role=role).first() if pid else None
        if not prof:
            return None, None, payload.get("full_name")
    return role, (prof.id if prof else None), (prof.name if prof else payload.get("full_name"))


def _owner_names(db: Session, rows) -> dict:
    """(role, profile_id) → CURRENT profile name, batch-resolved for a page of
    rows (canonical renames stay live). Supervisor profiles live in managers;
    every other role in role_profiles. Covers the row's owner (the Owner column)
    and its leader, who is the responsible holder at the bottom level."""
    keys = {
        (r.owner_role, r.owner_profile_id)
        for r in rows if r.owner_role and r.owner_profile_id
    } | {
        ("leader", r.leader_profile_id) for r in rows if r.leader_profile_id
    }
    if not keys:
        return {}
    out: dict = {}
    sup_ids = [pid for role, pid in keys if role == "supervisor"]
    prof_ids = [pid for role, pid in keys if role != "supervisor"]
    if sup_ids:
        for mid, name in db.query(Manager.id, Manager.name).filter(Manager.id.in_(sup_ids)).all():
            out[("supervisor", mid)] = name
    if prof_ids:
        for p in db.query(RoleProfile).filter(RoleProfile.id.in_(prof_ids)).all():
            out[(p.role, p.id)] = p.name
    return out


def _resolve_target(payload: dict, body: ConcernIn, db: Session) -> dict:
    """Build the level + responsible-holder columns for a NEW concern from the
    creator's role — each role raises the concern to the step directly above
    them (the Owner column identity is stamped separately by _creator_identity):

      leader        → supervisor level, held by their own unit's brigadir (auto)
      supervisor    → shift-manager level, held by a shift-manager they pick
                      from their own shift
      shift-manager → top-manager level, held by a top-manager they pick
      admin         → picks the level: shift-manager (pick a shift-manager) or
                      top-manager (pick a top-manager)

    Returns a dict of LeaderConcern kwargs (level + the holder columns)."""
    role = payload.get("role")
    tgt = {
        "level": "supervisor",
        "leader_profile_id": None, "leader_role_ref": None, "leader_name": "",
        "brigadir_manager_id": None, "brigadir_name": None,
        "shift_manager_profile_id": None, "shift_manager_name": None,
        "top_manager_profile_id": None, "top_manager_name": None,
    }

    if role == "leader":
        if not payload.get("role_ref"):
            raise HTTPException(status_code=403, detail="Only a leader can create concerns")
        prof = _own_profile(db, payload)
        mgr = db.query(Manager).filter(Manager.id == payload.get("role_id")).first()
        tgt.update(
            level="supervisor",
            leader_profile_id=(prof.id if prof else None),
            leader_role_ref=_stored_role_ref(payload),
            leader_name=(payload.get("full_name") or ""),
            brigadir_manager_id=payload.get("role_id"),
            brigadir_name=(mgr.name if mgr else None),
        )
        return tgt

    if role == "supervisor":
        prof = _shift_manager_profile(db, body.shift_manager_profile_id, payload.get("role_id"))
        if not prof:
            raise HTTPException(status_code=400, detail="Select a shift-manager responsible for your unit")
        mgr = db.query(Manager).filter(Manager.id == payload.get("role_id")).first()
        tgt.update(
            level="shift-manager",
            brigadir_manager_id=payload.get("role_id"),   # own unit → keeps it in the shift's scope
            brigadir_name=(mgr.name if mgr else None),
            shift_manager_profile_id=prof.id,
            shift_manager_name=prof.name,
        )
        return tgt

    if role == "shift-manager":
        top = db.query(RoleProfile).filter_by(id=(body.top_manager_profile_id or 0), role="top-manager").first()
        if not top:
            raise HTTPException(status_code=400, detail="Select a top-manager")
        sm = db.query(RoleProfile).filter_by(id=payload.get("role_id"), role="shift-manager").first()
        tgt.update(
            level="top-manager",
            # Remember the raising shift-manager so a later step-down returns to them.
            shift_manager_profile_id=(sm.id if sm else None),
            shift_manager_name=(sm.name if sm else None),
            top_manager_profile_id=top.id,
            top_manager_name=top.name,
        )
        return tgt

    if _files_as_admin(db, payload):
        if body.level == "shift-manager":
            prof = _shift_manager_profile(db, body.shift_manager_profile_id)
            if not prof:
                raise HTTPException(status_code=400, detail="Select a shift-manager")
            tgt.update(level="shift-manager", shift_manager_profile_id=prof.id, shift_manager_name=prof.name)
        elif body.level == "top-manager":
            top = db.query(RoleProfile).filter_by(id=(body.top_manager_profile_id or 0), role="top-manager").first()
            if not top:
                raise HTTPException(status_code=400, detail="Select a top-manager")
            tgt.update(level="top-manager", top_manager_profile_id=top.id, top_manager_name=top.name)
        else:
            raise HTTPException(status_code=400, detail="Choose a level")
        return tgt

    raise HTTPException(status_code=403, detail="Read-only access")


def _apply_completion(status: str, requested: Optional[date], existing: Optional[date]) -> Optional[date]:
    """Only a done concern carries a completion date; default it to today when
    the leader marks it done without setting one."""
    if status == "done":
        return requested or existing or date.today()
    return None


def _json_default(o):
    """What `jsonable_encoder` would make of a stray non-JSON value."""
    if hasattr(o, "isoformat"):
        return o.isoformat()
    if isinstance(o, (set, frozenset, tuple)):
        return list(o)
    if isinstance(o, Decimal):
        return int(o) if o == o.to_integral_value() else float(o)
    raise TypeError(f"not JSON serialisable: {type(o).__name__}")


class _RegisterJSON(JSONResponse):
    """The register's answer serialised ONCE. Returned as a plain dict, FastAPI
    first walked all ~11.7k rows × ~45 fields through `jsonable_encoder` —
    0.53 s of the single worker's CPU per open, save and refocus, for values
    that `_serialize` already makes JSON (2026-11-14 speed audit)."""

    def render(self, content) -> bytes:
        return json.dumps(content, ensure_ascii=False, allow_nan=False,
                          separators=(",", ":"), default=_json_default).encode("utf-8")


@router.get("")
def list_concerns(
    leader_ref: Optional[int] = Query(default=None),
    status: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    # Which plant. Omitted / null = «All factories». A concern belongs to the
    # factory of the UNIT it was logged against (brigadir_manager_id) — not of
    # whoever currently holds it, which changes with every escalation step.
    factory: Optional[int] = Query(default=None),
    # The page's period start (2026-11-16). Only rows that can be in a period
    # starting then are sent: filed on or after it, or reached their holder on
    # or after it (the page's `inPeriod`, whose upper bound it applies itself —
    # the received day is taken a day early, so the Tashkent day never loses a
    # row). The whole register was ~14 MB on every open for a 7-day view.
    # Omitted = every row, byte for byte as before.
    from_: Optional[date] = Query(default=None, alias="from"),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Concerns inside the caller's scope (see module docstring). Admins may
    additionally narrow to one leader via ``leader_ref``; optional status +
    free-text filters."""
    role = payload.get("role")
    files_admin = _files_as_admin(db, payload)
    query = _scope_query(db.query(LeaderConcern), payload, db)
    if page_admin(db, payload, "concerns") and leader_ref:
        query = query.filter(LeaderConcern.leader_role_ref == leader_ref)

    # Factory narrowing rides ON TOP of the caller's own scope, never instead of
    # it: this only ever removes rows. Rows with no unit (legacy, or logged
    # against nothing) are reachable only from «All factories» — the same rule
    # unassigned supervisors follow, so nothing silently vanishes from the app.
    fac_units = factory_manager_ids(db, resolve_factory(db, payload, factory))
    if fac_units is not None:
        query = query.filter(LeaderConcern.brigadir_manager_id.in_(fac_units))

    if status in VALID_STATUSES:
        query = query.filter(LeaderConcern.status == status)

    # With a window, the page's pickers still list every brigadir and cell of
    # the WHOLE scope (they did when every row was sent): one small DISTINCT.
    facets = None
    if from_ is not None:
        facet_rows = query.with_entities(
            LeaderConcern.brigadir_manager_id, LeaderConcern.brigadir_name,
            LeaderConcern.cell_code, LeaderConcern.leader_name,
        ).distinct().all()
        since = datetime.combine(from_ - timedelta(days=1), time.min, tzinfo=timezone.utc)
        query = query.filter(or_(LeaderConcern.entry_date >= from_,
                                 LeaderConcern.level_since >= since))

    rows = query.order_by(
        LeaderConcern.entry_date.desc(), LeaderConcern.id.desc()
    ).all()

    if q:
        ql = q.strip().lower()
        rows = [
            r for r in rows
            if ql in (r.concern_text or "").lower()
            or ql in (r.concern_owner or "").lower()
            or ql in (r.cell_code or "").lower()
        ]

    picker = (
        "supervisor_leader" if role == "shift-manager" or files_admin
        else "leader" if role == "supervisor"
        else None
    )
    # Per-viewer rights + history badge, resolved once for the whole page.
    ctx = _viewer_ctx(db, payload)
    esc_counts: dict = {}
    ids = [r.id for r in rows]
    if ids:
        esc_counts = dict(
            db.query(ConcernEscalation.concern_id, func.count(ConcernEscalation.id))
            .filter(ConcernEscalation.concern_id.in_(ids))
            .group_by(ConcernEscalation.concern_id)
            .all()
        )
    sm_names = _sm_names(db)
    owner_names = _owner_names(db, rows)
    cell_leaders = _cell_leaders(db)
    comment_counts = _comment_counts(db, ids)
    if from_ is not None:
        # The same names a row would carry (`_serialize`): the brigadir as
        # filed, the cell's leader resolved live, else the filing snapshot.
        facets = []
        for mid, bname, code, lname in facet_rows:
            code_s = (code or "").strip()
            live = (cell_leaders or {}).get(code_s, (None, None, None))[1]
            facets.append({
                "brigadir_manager_id": mid, "brigadir_name": bname, "cell_code": code,
                "cell_leader_name": (live or (lname or None)) if (code or lname) else None,
            })
    return _RegisterJSON({
        "role": role,
        "picker": picker,
        "read_only": role == "top-manager" and not files_admin,
        "can_pick_leader": picker is not None,
        **({"facets": facets, "from": from_.isoformat()} if from_ is not None else {}),
        "data": [
            _serialize(r, ctx, esc_counts, sm_names, owner_names, cell_leaders,
                       comment_counts)
            for r in rows
        ],
    })


@router.get("/supervisors")
def list_supervisor_units(
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Supervisor step of the create cascade: active units for admins, the
    units a shift-manager covers (their shift, in their plant) for them."""
    role = payload.get("role")
    if role != "shift-manager" and not _files_as_admin(db, payload):
        raise HTTPException(status_code=403, detail="Admin or shift-manager only")
    q = db.query(Manager).filter(Manager.archived.is_(False))
    if role == "shift-manager":
        q = q.filter(Manager.id.in_(_shift_unit_ids(db, payload.get("role_id"))))
    return [
        {"manager_id": m.id, "name": m.name, "shift": m.shift}
        for m in q.order_by(Manager.name).all()
    ]


@router.get("/cells")
def list_cells(
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Cell picker for the create/edit form: every production cell in the
    caller's scope with the leader(s) currently assigned to it, plus the
    supervisor (unit) that leader belongs to so the form can narrow the cell
    list by brigadir. Scope mirrors the concern list — admins/top-managers see
    all cells, shift-managers their shift's units, supervisors their own unit,
    and a leader only their own."""
    role = payload.get("role")
    q = (
        db.query(Cell.verifix_code, RoleProfile.name, Manager.id, Manager.name, Manager.shift)
        .join(RoleProfile, RoleProfile.id == Cell.leader_id)
        .outerjoin(Manager, Manager.id == RoleProfile.manager_id)
        .filter(RoleProfile.role == "leader",
                cell_archive.alive_clause())    # an archived cell takes no filing
    )
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:      # a top-manager pinned to one plant
        q = q.filter(RoleProfile.manager_id.in_(plant or [factory_scope.NO_UNIT]))
    elif role == "shift-manager":
        q = q.filter(RoleProfile.manager_id.in_(_shift_unit_ids(db, payload.get("role_id"))))
    elif role == "supervisor":
        q = q.filter(RoleProfile.manager_id == payload.get("role_id"))
    elif role == "leader":
        prof = _own_profile(db, payload)
        q = q.filter(RoleProfile.id == (prof.id if prof else 0))

    return [
        {
            "cell": code,
            "leader": name,
            "supervisor_id": mid,
            "supervisor": mname,
            # The unit's shift — the form narrows the brigadir (and therefore
            # the cell) list to the shift the concern is being raised for.
            "supervisor_shift": shift,
        }
        for code, name, mid, mname, shift in sorted(q.all(), key=lambda r: (r[0] or "").lower())
    ]


@router.get("/leaders")
def list_leader_profiles(
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Leader step of the create cascade: every pre-created leader profile in
    the caller's scope (claimed or not), with its unit for client-side
    cascading. Archived units are excluded."""
    role = payload.get("role")
    if role not in PICKER_ROLES and not _files_as_admin(db, payload):
        raise HTTPException(status_code=403, detail="No leader picker for this role")

    q = db.query(RoleProfile).filter(RoleProfile.role == "leader")
    if role == "supervisor":
        q = q.filter(RoleProfile.manager_id == payload.get("role_id"))
    elif role == "shift-manager":
        q = q.filter(RoleProfile.manager_id.in_(
            _shift_unit_ids(db, payload.get("role_id"))
        ))

    mgrs = {m.id: m for m in db.query(Manager).all()}
    claimed = {
        (r.role_id, r.full_name)
        for r in db.query(TelegramUserRole).filter_by(role="leader", status="approved").all()
    }
    out = []
    for p in q.order_by(RoleProfile.name).all():
        mgr = mgrs.get(p.manager_id)
        if not mgr or mgr.archived:
            continue
        out.append({
            "profile_id": p.id,
            "name": p.name,
            "manager_id": p.manager_id,
            "brigadir_name": mgr.name,
            "registered": (p.manager_id, p.name) in claimed,
        })
    return out


@router.get("/top-managers")
def list_top_manager_profiles(
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Target list for the shift-manager → top-management uplift step: every
    pre-created top-manager profile (claimed or not — the bell row queues on an
    unclaimed profile and is inherited on registration)."""
    if payload.get("role") != "shift-manager" and not _files_as_admin(db, payload):
        raise HTTPException(status_code=403, detail="Admin or shift-manager only")
    claimed = {
        r.role_id
        for r in db.query(TelegramUserRole).filter_by(role="top-manager", status="approved").all()
    }
    return [
        {"profile_id": p.id, "name": p.name, "registered": p.id in claimed}
        for p in db.query(RoleProfile).filter_by(role="top-manager").order_by(RoleProfile.name).all()
    ]


@router.get("/shift-managers")
def list_shift_manager_profiles(
    shift: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Target list for the → shift-manager step (a supervisor uplifting/seeding,
    or an admin seeding). Supervisors are pinned to their own shift; admins see
    every shift-manager and may narrow with ?shift."""
    role = payload.get("role")
    if role != "supervisor" and not _files_as_admin(db, payload):
        raise HTTPException(status_code=403, detail="Admin or supervisor only")
    q = db.query(RoleProfile).filter(RoleProfile.role == "shift-manager")
    if role == "supervisor":
        # The people answerable for this supervisor's own unit — every
        # shift-manager since 2026-11-04 (services/shift_scope.py).
        q = q.filter(RoleProfile.id.in_(
            shift_scope.role_ids_for_unit(db, payload.get("role_id"))))
    elif shift is not None:
        q = q.filter(RoleProfile.shift == shift)
    claimed = {
        r.role_id
        for r in db.query(TelegramUserRole).filter_by(role="shift-manager", status="approved").all()
    }
    return [
        {"profile_id": p.id, "name": p.name, "shift": p.shift, "registered": p.id in claimed}
        for p in q.order_by(RoleProfile.name).all()
    ]


@router.get("/cell-codes")
def list_cell_codes(
    leader_profile_id: Optional[int] = Query(default=None),
    leader_ref: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Distinct cell codes already used by a leader — powers the code dropdown
    (with an 'add new' option on the client). Picker roles pass the leader;
    leaders get their own. Always scope-filtered."""
    query = _scope_query(db.query(LeaderConcern.cell_code), payload, db)
    if payload.get("role") in PICKER_ROLES or _files_as_admin(db, payload):
        if leader_profile_id:
            query = query.filter(LeaderConcern.leader_profile_id == leader_profile_id)
        elif leader_ref:
            query = query.filter(LeaderConcern.leader_role_ref == leader_ref)
        else:
            return []
    rows = query.filter(
        LeaderConcern.cell_code.isnot(None),
        LeaderConcern.cell_code != "",
    ).distinct().all()
    return sorted({r[0] for r in rows})


class ConcernsExportBody(BaseModel):
    """The page as it stands, computed and labelled by the page itself — see
    services/concerns_export.py for why the figures travel in the body. A block
    the page has nothing for is simply absent, and its sheet or section is
    skipped."""
    filename: Optional[str] = None
    title: str = "Concerns"
    subtitle: Optional[str] = None
    caption: Optional[str] = None
    sheets: dict[str, str] = {}          # tab names
    labels: dict[str, Any] = {}          # shared words (Total / Count / Share …)
    meta: list[dict[str, Any]] = []      # the scope: period, plant, chain, filters, time
    kpis: list[dict[str, Any]] = []      # the four status buckets + total / unresolved
    insights: list[dict[str, Any]] = []  # the three headline cards
    status: Optional[dict[str, Any]] = None
    levels: Optional[dict[str, Any]] = None
    trend: Optional[dict[str, Any]] = None
    age: Optional[dict[str, Any]] = None
    categories: Optional[dict[str, Any]] = None
    responsible: Optional[dict[str, Any]] = None
    register: Optional[dict[str, Any]] = None
    # The two stage sheets: the register's concern ids in its order plus the
    # words for them. The one block the page does NOT compute — a row's trail
    # is not on the page — so the server reads it (``_export_stages``).
    stages: Optional[dict[str, Any]] = None


@router.post("/export.xlsx")
def export_concerns(
    request: Request,
    body: ConcernsExportBody,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Excel export of the page as it stands: the register under exactly the
    filters on screen, through the columns the viewer has visible, plus the
    analysis board built over the same rows. Read-only, so it rides PAGE access
    like the list itself. It is built from what the page was served and goes to
    the caller alone — a browser session downloads it, inside Telegram it lands
    in their own chat (app/xlsx_delivery.py).

    The stage sheets are the exception to «built from what the page was
    served»: which steps each concern went through and how long each held it
    is the history modal's answer, read here per concern through the same
    ``_trail_events``."""
    p = body.model_dump()
    if body.stages:
        p["stages"] = {**body.stages, "rows": _export_stages(db, payload, body.stages)}
    bio = build_concerns_workbook(p)
    # A translated title and two dates; path separators are the one thing a
    # filename must never carry.
    fname = re.sub(r'[\\/:*?"<>|]+', " ", (body.filename or "").strip()).strip() or "concerns"
    if not fname.endswith(".xlsx"):
        fname += ".xlsx"
    caption = body.caption or f"📊 {body.title}"
    try:
        data = bio.read()
        resp = deliver_xlsx(request, payload, fname, data, caption)
        action_log.enrich(
            target_kind="report", target_id=fname, target_name=body.title,
            details=[
                ("file", fname),
                ("rows", len(((body.register or {}).get("rows")) or [])),
                ("size", len(data)),
                ("scope", _scope_line(body.meta)),
            ],
        )
        return resp
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Telegram send failed: {e}")


# ── the weekly deck («Haftalik hisobot») ─────────────────────────────────────
# A FIXED weekly report about the whole register — both plants, both shifts,
# every unit — so it reads rows the caller's scope was never asked about and
# ignores the page's filters entirely. Admin only, and checked in both
# endpoints rather than by hiding the button: they are reachable without the
# UI. Everything it shows is computed by services/concerns_deck.py from what
# `_deck_inputs` hands it; the rules are written out there.

def _deck_plants(db: Session) -> list[str]:
    """The plants the deck covers, by name — every live factory with a live
    unit, in the register's own tab order. Named on the cover and in the
    confirm, because «both plants» is a claim the file should be able to make
    about itself."""
    live = {fid for (fid,) in db.query(Manager.factory_id)
            .filter(Manager.archived.is_(False), Manager.factory_id.isnot(None)).distinct()}
    return [f.name_uz or f.code
            for f in (db.query(Factory).filter(Factory.archived.is_(False))
                      .order_by(Factory.sort_order, Factory.id).all())
            if f.id in live]


def _deck_window(body_from: Optional[str], body_to: Optional[str]) -> tuple[date, date]:
    """The week the deck is about: the one `report_week` names on the plant's
    own wall clock, or an earlier one an operator asked to re-run."""
    if body_from and body_to:
        try:
            win = (date.fromisoformat(body_from), date.fromisoformat(body_to))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date")
        if win[0] > win[1]:
            raise HTTPException(status_code=400, detail="date_from is after date_to")
        if (win[1] - win[0]).days > 31:
            raise HTTPException(status_code=400, detail="Period longer than 31 days")
        return win
    # The Tashkent date, not the box's: on a UTC box a press between midnight
    # and 05:00 on a Thursday would otherwise build the week before last.
    return report_week.window(today_local())


def _deck_inputs(db: Session, win: tuple[date, date], prev_win: tuple[date, date]) -> dict:
    """Every concern the two windows need, flattened into plain rows for
    `concerns_deck.collect` — which is where every figure is computed.

    Loaded: anything filed by the window's end that was not already closed
    before the comparison window began. That covers this week's and last
    week's filings, both weeks' closings, and every concern open at either
    week's end, however old.

    Where a concern sat when the window ENDED is read off the escalation trail:
    the first move after the end records, in its from_*, exactly who held it
    then. A concern that has not moved since holds where it holds now.
    """
    a, b = win
    pa, _pb = prev_win
    start = datetime.combine(pa, time.min, tzinfo=PLANT_TZ)
    end = datetime.combine(b + timedelta(days=1), time.min, tzinfo=PLANT_TZ)

    concerns = (
        db.query(LeaderConcern)
        .filter(LeaderConcern.entry_date <= b,
                or_(LeaderConcern.status != "done",
                    LeaderConcern.completion_date.is_(None),
                    LeaderConcern.completion_date >= pa,
                    # the page closes such a row on its filing day instead
                    LeaderConcern.completion_date < LeaderConcern.entry_date))
        .all()
    )
    ids = [c.id for c in concerns]
    moves: list = []
    notes: dict = {}
    if ids:
        moves = (db.query(ConcernEscalation)
                 .filter(ConcernEscalation.concern_id.in_(ids),
                         ConcernEscalation.created_at >= start)
                 .order_by(ConcernEscalation.created_at, ConcernEscalation.id).all())
        # The closing note lives in the thread since 2026-08-24 (kind
        # "resolution"); the newest one is the answer. `solution` is the
        # legacy column for concerns closed before that.
        for cid, text in (db.query(LeaderConcernComment.concern_id, LeaderConcernComment.text)
                          .filter(LeaderConcernComment.concern_id.in_(ids),
                                  LeaderConcernComment.kind == "resolution")
                          .order_by(LeaderConcernComment.created_at, LeaderConcernComment.id)):
            notes[cid] = text

    first_after: dict = {}
    for m in moves:
        if m.created_at and m.created_at >= end and m.concern_id not in first_after:
            first_after[m.concern_id] = m

    fac_names = {f.id: (f.name_uz or f.code) for f in db.query(Factory).all()}
    units = [{"id": mid, "name": name or "", "shift": shift,
              "plant": fac_names.get(fid), "archived": bool(archived)}
             for mid, name, shift, fid, archived in
             db.query(Manager.id, Manager.name, Manager.shift, Manager.factory_id,
                      Manager.archived).all()]
    unit_name = {u["id"]: u["name"] for u in units}

    sm_names = _sm_names(db)
    owner_names = _owner_names(db, concerns)
    rows = []
    for c in concerns:
        lvl = _level(c)
        m = first_after.get(c.id)
        lvl_end = (m.from_level or lvl) if m else lvl
        holder = ((m.from_name if m else None)
                  or _holder_name(c, lvl_end, sm_names, owner_names) or "")
        rows.append({
            "id": c.id, "no": _no(c), "text": c.concern_text or "",
            "category": c.category, "cell": (c.cell_code or "").strip(),
            "unit_id": c.brigadir_manager_id,
            "unit": unit_name.get(c.brigadir_manager_id) or c.brigadir_name or "",
            # WHETHER a worker filed it — the fact, never the name: the name
            # stops here and reaches neither the file nor the model.
            "worker": bool(c.worker_name),
            "entry": c.entry_date, "status": c.status, "completion": c.completion_date,
            # The pair _due reads: days, counted from the day the receiver took
            # the concern into work (None = a creator's deadline, from entry).
            "deadline_days": c.deadline_days, "deadline_from": c.deadline_from,
            "resolution": notes.get(c.id) or c.solution or "",
            "level_end": lvl_end, "holder_end": holder,
        })

    by_id = {c.id: c for c in concerns}
    mv = []
    for m in moves:
        if not m.created_at:
            continue
        local = m.created_at.astimezone(PLANT_TZ)
        if local.date() > b:
            continue          # after the window: only its from_* mattered, above
        c = by_id.get(m.concern_id)
        mv.append({
            "concern_id": m.concern_id, "no": _no(c) if c else m.concern_id,
            "cell": ((c.cell_code if c else "") or "").strip(),
            "day": local.date(), "at": local.strftime("%H:%M"),
            "from_level": m.from_level, "to_level": m.to_level,
            "from_name": m.from_name or "", "target_name": m.target_name or "",
            "reason": m.reason or "",
        })

    return concerns_deck.collect(rows=rows, moves=mv, units=units, win=win,
                                 prev_win=prev_win, plants=_deck_plants(db))


@router.get("/deck-window")
def get_deck_window(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """Which week the deck button is about to build, and for which plants —
    served rather than computed in the browser, because the window is a rule
    (`services/report_week`) and a JavaScript copy of it would be a second
    spelling that drifts: the confirm would name one week and the file carry
    another. Admin-only like the export it describes."""
    if not page_admin(db, payload, "concerns"):
        raise HTTPException(status_code=403, detail="Faqat administratorlar uchun")
    win = _deck_window(date_from, date_to)
    return {
        "date_from": win[0].isoformat(),
        "date_to": win[1].isoformat(),
        "label": report_week.label(win),
        "days": (win[1] - win[0]).days + 1,
        "plants": " · ".join(_deck_plants(db)),
    }


class ConcernsDeckBody(BaseModel):
    """The deck takes no filters. The two dates exist only so an operator can
    re-run an EARLIER week; left out, the week that just closed is built."""
    date_from: Optional[str] = None
    date_to: Optional[str] = None
    # Off only to skip the wait when Gemini is down; the deck already survives
    # a failure on its own.
    narrative: bool = True


@router.post("/export.pptx")
def export_concerns_deck(
    request: Request,
    body: ConcernsDeckBody,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """The weekly Concerns report as a PowerPoint deck. Admin only — the file
    carries every unit's concerns and their texts. A browser session downloads
    it; inside Telegram it lands in the caller's chat."""
    if not page_admin(db, payload, "concerns"):
        raise HTTPException(status_code=403, detail="Faqat administratorlar uchun")

    win = _deck_window(body.date_from, body.date_to)
    prev_win = report_week.previous(win)
    data = _deck_inputs(db, win, prev_win)
    narrative = concerns_narrative.write(data) if body.narrative else None
    deck = concerns_deck.build(data, narrative)
    name = concerns_deck.filename(data)

    action_log.enrich(
        target_kind="report", target_id=name, target_name=data["plants"],
        details=[("file", name), ("from_date", win[0].isoformat()),
                 ("to_date", win[1].isoformat()), ("filed", data["filed"]),
                 ("closed", data["closed"]), ("open", data["open_end"]),
                 ("overdue", data["overdue_end"]),
                 # whether the prose came out, so a thin deck can be told from
                 # one Gemini simply did not answer for
                 ("narrative", "yes" if narrative else "no"),
                 ("size", len(deck))],
    )
    return deliver_file(
        request, payload, name, deck, PPTX_MIME,
        caption=(f"📊 Xavotirlar haftalik tahlili · {data['period']}\n"
                 f"{data['plants']} · {concerns_deck.num(data['filed'])} yangi · "
                 f"{concerns_deck.num(data['open_end'])} ochiq"))


def _validate(body: ConcernIn):
    if body.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid status")
    if not (body.concern_text or "").strip():
        raise HTTPException(status_code=400, detail="Concern text is required")


@router.post("")
def create_concern(
    body: ConcernIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    _validate(body)
    # A new concern is always about a specific cell (which names its leader) and
    # a department category — both required.
    cell = (body.cell_code or "").strip()
    if not cell:
        raise HTTPException(status_code=400, detail="A cell is required")
    category = (body.category or "").strip()
    if category not in CATEGORIES:
        raise HTTPException(status_code=400, detail="A category is required")
    # Where the concern lands (level + who holds it) is derived from the
    # creator's role; the Owner column identity is the creator themselves.
    tgt = _resolve_target(payload, body, db)
    # Anchor the concern to the cell's UNIT when the creator doesn't sit on one
    # (admin, shift-manager — they raise it straight to a level above the
    # brigadir). brigadir_manager_id is what makes the row visible to the cell's
    # brigadir, places it in a factory, and gives a step down to the supervisor
    # level somebody to land on; leaving it NULL orphans all three.
    if not tgt.get("brigadir_manager_id"):
        mid = _cell_manager_id(db, cell)
        if mid:
            mgr = db.query(Manager).filter_by(id=mid).first()
            tgt["brigadir_manager_id"] = mid
            tgt["brigadir_name"] = mgr.name if mgr else None
    owner_role, owner_profile_id, owner_snapshot = _creator_identity(db, payload)
    entry = body.entry_date or date.today()

    # The register number, handed out in creation order and never reused. Read
    # inside the request (concerns are raised a handful of times a day, so two
    # inserts racing for the same number is a cosmetic tie, while a unique
    # constraint would turn that tie into a refused filing).
    next_seq = (db.query(func.max(LeaderConcern.seq)).scalar() or 0) + 1

    # A brand-new concern always opens at "todo": setting status is the
    # responsible holder's call, and the creator isn't that person. It opens
    # with NO deadline for the same reason — the receiver sets one when they
    # take it into work — so a `deadline_days` a client still sends is ignored.
    c = LeaderConcern(
        seq=next_seq,
        cell_code=cell,
        category=category,
        concern_owner=(owner_snapshot or "").strip() or "—",
        owner_role=owner_role,
        owner_profile_id=owner_profile_id,
        concern_text=body.concern_text.strip(),
        status="todo",
        deadline_days=None,
        deadline_from=None,
        entry_date=entry,
        completion_date=None,
        done_at=None,
        solution=None,
        created_by=int(payload["sub"]),
        # A new concern arrives at its opening level right now.
        level_since=func.now(),
        **tgt,
    )
    db.add(c)
    db.commit()
    db.refresh(c)

    # Concern creation is gated by the page alone, so a personal page grant is
    # the only non-native way in — its use warns the admins.
    if page_grant_used(db, payload, "concerns"):
        text = _snippet(c.concern_text)
        alert_details = [("cell", c.cell_code), ("category", c.category),
                         ("date", str(entry)), ("text", text)]
        alert_grant_use(db, payload, page_cap("concerns"), "concern.created",
                        details=alert_details, native=False)

    # Who hears about a new concern: the person who now HOLDS it (the responsible
    # one at its level), the brigadir of the cell's unit — always, whichever step
    # the concern opened at — and the leader the cell belongs to. The author is
    # never notified about their own action and no account is DMed twice.
    author = int(payload["sub"])
    snippet = _snippet(c.concern_text)
    rec = _cell_leader_recipient(db, c.cell_code)
    dmed: set[int] = set()

    created = _level_recipients(db, c, _level(c))
    # The brigadir is a recipient in their own right: a concern raised by an
    # admin or a shift-manager lands ABOVE them, so the level step alone never
    # reaches the person running the unit the concern is about.
    sup_key = _profile_key("supervisor", c.brigadir_manager_id)
    if sup_key and sup_key not in {k for _, k in created}:
        created.append((None, sup_key))
    sent = _notify_recipients(
        db, created, "concern_created",
        {
            "concern_no": _no(c),
            "leader_name": c.leader_name or (rec[2] if rec else "") or "",
            "owner": c.concern_owner,
            "date": entry,
            "concern": snippet,
            "concern_level": _level(c),
        },
        author, dmed, subject=("concern", c.id)
    )

    # Also tell the leader this concern is *about* — the owner of the cell it
    # was logged against ("a concern was added for you").
    if rec is not None:
        sent |= _notify_recipients(
            db, [(None, rec[1])], "concern_assigned",
            {
                "concern_no": _no(c),
                "actor_name": payload.get("full_name") or "",
                "owner": c.concern_owner,
                "date": entry,
                "concern": snippet,
            },
            author, dmed, subject=("concern", c.id)
        )

    if sent:
        db.commit()

    action_log.enrich(
        target_kind="concern", target_id=c.id, target_name=snippet,
        unit_id=c.brigadir_manager_id, unit_name=c.brigadir_name,
        day=entry,
        details=[("id", c.seq), ("cell", c.cell_code), ("category", c.category),
                 ("level", _level(c)), ("leader", c.leader_name),
                 ("date", str(entry)), ("text", snippet)],
    )
    return _serialize(c, _viewer_ctx(db, payload), sm_names=_sm_names(db),
                      owner_names=_owner_names(db, [c]), cell_leaders=_cell_leaders(db),
                      comment_counts=_comment_counts(db, [c.id]))


@router.put("/{concern_id}")
def update_concern(
    concern_id: int,
    body: ConcernIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(*ROW_ACTION_PAGES)),
):
    c = db.query(LeaderConcern).filter(LeaderConcern.id == concern_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Concern not found")
    _assert_can_edit(payload, c, db)
    _validate(body)
    ctx = _viewer_ctx(db, payload)
    # Changing the status is the responsible holder's call (plus admin); everyone
    # else who may edit keeps the current status untouched.
    if body.status != c.status and not _can_set_status(ctx, c):
        raise HTTPException(status_code=403, detail="Only the responsible person can change the status")

    # What the edit actually changed, captured before the mutation: the page
    # sends a FULL row on an inline status change, so comparing the payload to
    # itself would announce an "edit" every time somebody ticked a checkbox.
    was_status, was_text = c.status, c.concern_text
    was_deadline = c.deadline_days
    # The register's own before-picture: the three fields above plus everything
    # else this handler may rewrite, so the log's diff is the whole save.
    was_due = _due(c)
    was_row = {"cell": c.cell_code, "category": c.category, "status": c.status,
               "text": c.concern_text, "deadline": c.deadline_days,
               "due": str(was_due) if was_due else None,
               "date": str(c.entry_date) if c.entry_date else None}

    # The DEADLINE is the RECEIVER's promise (2026-09-23, the operator's
    # directive): whoever holds the concern says how many days they need at the
    # moment they take it into work, and the count starts that day. Nobody else
    # sets it — not its creator (create_concern stores none), not a level above
    # on edit — because only the person making a promise can make it. So:
    #   * the flip INTO doing must carry one (the page asks for it at every door
    #     that makes that flip; this is the same rule at the endpoint);
    #   * while the concern is in work its holder may move it;
    #   * any other change is refused. An UNCHANGED value passes untouched —
    #     every inline status swap and every edit round-trips the row's own,
    #     including a creator's deadline from before this rule.
    starting = body.status == "doing" and was_status != "doing"
    new_days = body.deadline_days
    set_deadline = starting or new_days != c.deadline_days
    if set_deadline:
        if not starting and not _can_set_status(ctx, c):
            raise HTTPException(status_code=403, detail="Only the person holding the concern sets its deadline")
        if body.status != "doing":
            raise HTTPException(status_code=400, detail="A deadline is set when the concern is taken into work")
        if new_days is None:
            raise HTTPException(status_code=400, detail="Set a deadline to take the concern into work")
        if not 0 <= new_days <= MAX_DEADLINE_DAYS:
            raise HTTPException(status_code=400, detail=f"The deadline must be 0–{MAX_DEADLINE_DAYS} days")

    # Closing a concern requires saying HOW it was closed. The note is not a
    # formality: it is the whole content of the DM the brigadir, the cell's
    # leader and the holder receive, and a resolution with nothing under it is
    # indistinguishable from a status pill somebody tapped by accident. The page
    # asks for one at every door; this is the same rule at the endpoint, which is
    # reachable without it.
    #
    # The note is a MESSAGE IN THE CONCERN'S THREAD (below), not a field on the
    # row: the answer belongs beside the questions that led to it, where the
    # people around the concern are already talking, instead of a 10px footnote
    # under the concern text that the comment count knows nothing about. So the
    # rule is bounded to the FLIP into done — a later edit of a closed row
    # changes nothing about how it was closed, and anything more to say about it
    # is an ordinary comment.
    closing = body.status == "done" and was_status != "done"
    note = (body.solution or "").strip()
    if closing and not note:
        raise HTTPException(status_code=400, detail="A resolution note is required")

    # Ownership (leader/brigadir) and the creator identity are never reassigned
    # on edit — only the concern fields change. Cell + category are only touched
    # when the payload carries a value, so the minimal inline status-change PUT
    # (which round-trips whatever the row already had) never blanks them.
    if body.cell_code and body.cell_code.strip():
        c.cell_code = body.cell_code.strip()
    if body.category and body.category.strip():
        if body.category not in CATEGORIES:
            raise HTTPException(status_code=400, detail="Invalid category")
        c.category = body.category
    c.concern_text = body.concern_text.strip()
    c.status = body.status
    if set_deadline:
        # Taken (back) into work, or given a first deadline: the count starts
        # today, on the plant's clock. Moving one already running keeps its
        # start, so the number goes on meaning «days from the day work began» —
        # and a creator's legacy deadline goes on counting from its filing day.
        if starting or c.deadline_days is None:
            c.deadline_from = today_local()
        c.deadline_days = new_days
    if body.entry_date:
        c.entry_date = body.entry_date
    c.completion_date = _apply_completion(body.status, body.completion_date, c.completion_date)
    # Same lifecycle as completion_date, but minute-grained and never client-set:
    # stamp the flip to done, keep it across done→done edits, clear on reopen.
    if body.status == "done":
        if c.done_at is None:
            c.done_at = datetime.now(timezone.utc)
    else:
        c.done_at = None
    # The closing note joins the thread as the acting profile's own message,
    # flagged so the thread can mark it, the trail can find it and the delete
    # guard can protect it. `c.solution` is deliberately NOT written here or
    # anywhere else any more: it is the legacy column, and the concerns closed
    # before this go on printing the note they were closed with.
    #
    # It deliberately does NOT send the `concern_comment` DM the thread's own
    # endpoint sends: the close announces itself below as `concern_resolved`,
    # with this very note in it, and one act must not DM the same people twice.
    #
    # A legacy note on the row IS cleared here, and only here: a concern closed
    # before this, reopened and closed again would otherwise print the old
    # answer as a footnote beside the new one in the thread — two resolutions
    # on one row, the older of them describing a closure that was undone. The
    # trail keeps saying how the concern was closed either way (its `resolved`
    # event falls back to the newest resolution message).
    if closing:
        c.solution = None
        db.add(LeaderConcernComment(
            concern_id=c.id,
            author_telegram_id=int(payload["sub"]),
            author_role_ref=_profile_ref(payload),
            author_profile=identity.viewer_profile_key(db, payload),
            author_name=payload.get("full_name"),
            text=note,
            kind="resolution",
        ))

    db.commit()
    db.refresh(c)

    # Tell the parties tracking this concern what happened to it. A status flip
    # is the headline: when an edit rides along with one, it stays unmentioned
    # rather than sending the same people two DMs about one save. Taking a
    # concern into work is a flip of its own now, because it is where the
    # deadline is born — until 2026-09-23 todo → doing said nothing.
    due = _due(c)
    if c.status == "done" and was_status != "done":
        nkey = "concern_resolved"
    elif was_status == "done" and c.status != "done":
        nkey = "concern_reopened"
    elif starting:
        nkey = "concern_started"
    elif c.concern_text != was_text or c.deadline_days != was_deadline:
        nkey = "concern_edited"
    else:
        nkey = None
    recipients = _interested(db, c) if nkey else []
    if nkey == "concern_started":
        # The creator no longer names a deadline, so the one they are now
        # waiting on is news to them first of all — they hear it even where
        # they hold no step of the chain (a shift-manager who raised it to the
        # top, an admin). A worker's filing has no profile to address.
        okey = _profile_key(c.owner_role, c.owner_profile_id)
        if okey and okey not in {k for _, k in recipients if k}:
            recipients.append((None, okey))
    if nkey and _notify_recipients(
        db, recipients, nkey,
        {
            "concern_no": _no(c),
            "actor_name": payload.get("full_name") or "",
            "leader_name": c.leader_name or _cell_leader_name(db, c.cell_code),
            "date": c.entry_date,
            "concern": _snippet(c.concern_text),
            # Only concern_resolved prints it, and _render_body drops the row
            # whole when it is blank — so the reopen/edit DMs and every notice
            # stored before this param existed render exactly as they did. The
            # note comes from THIS request (it is a comment now, not a column);
            # `c.solution` answers for a legacy row being re-closed.
            "solution": _snippet(note or c.solution or ""),
            # The day the deadline runs out, on the three notices that print
            # it (started / reopened / edited) and only while the concern is in
            # work — blank drops the row, the same courtesy as `solution`.
            "due": due.isoformat() if due and c.status == "doing" else "",
        },
        int(payload["sub"]), set(), subject=("concern", c.id)
    ):
        db.commit()

    now_row = {"cell": c.cell_code, "category": c.category, "status": c.status,
               "text": c.concern_text, "deadline": c.deadline_days,
               "due": str(due) if due else None,
               "date": str(c.entry_date) if c.entry_date else None}
    action_log.enrich(
        target_kind="concern", target_id=c.id, target_name=_snippet(c.concern_text),
        unit_id=c.brigadir_manager_id, unit_name=c.brigadir_name,
        day=c.entry_date,
        # The note is no longer a field the diff can carry, so a close names it
        # here — the register must still say what the concern was closed with.
        details=[("id", c.seq), ("cell", c.cell_code), ("level", _level(c))]
                + ([("note", note)] if closing else []),
        changes=[(k, was_row[k], now_row[k]) for k in now_row
                 if was_row[k] != now_row[k]],
    )

    # Resolved here and not hoisted above: nothing earlier in this function
    # needs them, and the bare names this line briefly carried belonged to
    # `escalate_concern`, where locals of those names do exist.
    return _serialize(c, _viewer_ctx(db, payload), _esc_counts_for(db, c.id),
                      _sm_names(db), _owner_names(db, [c]), _cell_leaders(db),
                      _comment_counts(db, [c.id]))


def _esc_counts_for(db: Session, concern_id: int) -> dict:
    n = db.query(func.count(ConcernEscalation.id)).filter(
        ConcernEscalation.concern_id == concern_id
    ).scalar() or 0
    return {concern_id: n}


def _comment_counts(db: Session, ids) -> dict:
    """concern_id → thread size, in one query. Every endpoint that returns a
    serialized concern feeds this in: a row re-serialized after a status change
    or an escalation would otherwise come back with an empty badge and blank the
    count the client already had."""
    ids = list(ids)
    if not ids:
        return {}
    return dict(
        db.query(LeaderConcernComment.concern_id, func.count(LeaderConcernComment.id))
        .filter(LeaderConcernComment.concern_id.in_(ids))
        .group_by(LeaderConcernComment.concern_id)
        .all()
    )


def _notify_recipients(db: Session, recipients, nkey: str, params: dict,
                       author: int, dmed: set[int], subject=None) -> bool:
    """Deliver one concern event to a list of (telegram_id, profile_key) targets.
    Returns True when anything was written (the caller commits).

    Each target is notified as a PERSON: notify_profile writes ONE bell row on
    the profile and DMs EVERY approved holder. Resolving a single registration
    instead (the old path) meant a unit whose brigadir registered twice, or
    handed the post over without the old row being revoked, had its DM sent to
    one arbitrary account — usually the one that left — while the bell row still
    showed up correctly for the person actually doing the job.

    ``dmed`` accumulates across calls so one account never gets the same concern
    twice however many of the addressed profiles it holds. A profile whose only
    holder is the actor is skipped entirely: no "you did this" bell either."""
    sent = False
    for tg, prof_key in recipients:
        if prof_key:
            holders = identity.profile_holders(db, prof_key)
            if holders and not (set(holders) - {author}):
                continue
            dmed |= notify_profile(db, prof_key, nkey=nkey, params=params,
                                   exclude_account=author, skip_accounts=dmed,
                                   subject=subject)
            sent = True
        elif tg is not None and tg != author:
            # Legacy row that resolves to no profile — the claiming account only.
            dm = tg not in dmed
            if dm:
                dmed.add(tg)
            _notify(db, tg, type="info", dm=dm, nkey=nkey, params=params,
                    subject=subject)
            sent = True
    return sent


def _interested(db: Session, c: LeaderConcern) -> list[tuple[Optional[int], Optional[str]]]:
    """Everyone who tracks a concern, deduped by profile: whoever HOLDS it at
    its current level, the BRIGADIR of the cell's unit and the cell's LEADER.

    The three roles that must not lose sight of a row — the person answering for
    it, the person running the place it is about, and the person it is about.
    Level alone is not enough: a concern raised to shift-manager or resolved by
    a top-manager would otherwise never be heard of again down at the cell."""
    out = _level_recipients(db, c, _level(c))
    seen = {k for _, k in out if k}
    rec = _cell_leader_recipient(db, c.cell_code)
    for key in (_profile_key("supervisor", c.brigadir_manager_id),
                rec[1] if rec else None):
        if key and key not in seen:
            seen.add(key)
            out.append((None, key))
    return out


def _level_recipients(db: Session, c: LeaderConcern, level: str) -> list[tuple[Optional[int], Optional[str]]]:
    """(telegram_id, profile_key) pairs for whoever holds ``level`` on this
    concern — ONE pair per profile, never one per holder: the profile is the
    person, and _notify_recipients fans the DM out to every account holding it.
    The telegram_id is only read for legacy pairs that carry no profile key."""
    out: list[tuple[Optional[int], Optional[str]]] = []
    if level == "leader":
        if c.leader_profile_id:
            out.append((None, _profile_key("leader", c.leader_profile_id)))
        elif c.leader_role_ref:
            # Legacy row with no profile match — notify the claiming account.
            row = db.query(TelegramUserRole).filter_by(
                id=c.leader_role_ref, status="approved",
            ).first()
            if row:
                out.append((row.telegram_id, None))
    elif level == "supervisor":
        if c.brigadir_manager_id:
            out.append((None, _profile_key("supervisor", c.brigadir_manager_id)))
    elif level == "shift-manager":
        if c.shift_manager_profile_id:
            # The specifically picked shift-manager holds it.
            out.append((None, _profile_key("shift-manager", c.shift_manager_profile_id)))
        elif c.brigadir_manager_id:
            # Legacy rows without a picked holder: everyone answerable for the
            # unit — the one rule in shift_scope (every shift-manager).
            for rid in shift_scope.role_ids_for_unit(db, c.brigadir_manager_id):
                out.append((None, _profile_key("shift-manager", rid)))
    elif level == "top-manager":
        if c.top_manager_profile_id:
            out.append((None, _profile_key("top-manager", c.top_manager_profile_id)))
    return out


class EscalateIn(BaseModel):
    direction: str                                  # "up" | "down"
    reason: str
    top_manager_profile_id: Optional[int] = None    # required on the → top-manager step
    shift_manager_profile_id: Optional[int] = None  # required on the → shift-manager step


@router.post("/{concern_id}/escalate")
def escalate_concern(
    concern_id: int,
    body: EscalateIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(*ROW_ACTION_PAGES)),
):
    """Move a concern one step up ("I can't solve this") or back down the
    leader → supervisor → shift-manager → top-manager chain. Gated by the same
    rights as editing; a reason is mandatory and the move lands in the
    concern_escalations trail + the receiving handler's bell/DM."""
    c = db.query(LeaderConcern).filter(LeaderConcern.id == concern_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Concern not found")
    cur = _level(c)
    # A leader holds only the bottom step, and only upwards: they hand a concern
    # that was sent down to them back to the supervisor. They never move one that
    # sits above them, and never push anything further down (nothing is below).
    if payload.get("role") == "leader" and not (cur == "leader" and body.direction == "up"):
        raise HTTPException(status_code=403, detail="Leaders can only send back a concern held at their level")
    _assert_can_edit(payload, c, db)

    reason = (body.reason or "").strip()
    if not reason:
        raise HTTPException(status_code=400, detail="A reason is required")
    if c.status == "done":
        raise HTTPException(status_code=400, detail="A resolved concern cannot be escalated")

    # Who is handing the concern over — read BEFORE the branch below rewrites
    # the shift-/top-manager columns, or a send-back would record the person it
    # was handed TO as the one who handed it over.
    sm_names = _sm_names(db)
    owner_names = _owner_names(db, [c])
    from_name = _holder_name(c, cur, sm_names, owner_names)

    idx = LEVEL_IDX.get(cur, 0)
    if body.direction == "up":
        if idx >= LEVEL_IDX["top-manager"]:
            raise HTTPException(status_code=400, detail="Already at the top level")
        new_level = LEVELS[idx + 1]
        if new_level == "shift-manager":
            # A supervisor uplifting picks one of the shift-managers answerable
            # for their own unit — their shift, in their plant.
            unit = payload.get("role_id") if payload.get("role") == "supervisor" else None
            prof = _shift_manager_profile(db, body.shift_manager_profile_id, unit)
            if not prof:
                raise HTTPException(status_code=400, detail="Select a shift-manager")
            c.shift_manager_profile_id = prof.id
            c.shift_manager_name = prof.name
        elif new_level == "top-manager":
            top = db.query(RoleProfile).filter_by(
                id=body.top_manager_profile_id or 0, role="top-manager",
            ).first()
            if not top:
                raise HTTPException(status_code=400, detail="Select a top-manager")
            c.top_manager_profile_id = top.id
            c.top_manager_name = top.name
    elif body.direction == "down":
        if idx <= 0:
            raise HTTPException(status_code=400, detail="Already at the leader level")
        new_level = LEVELS[idx - 1]
        if new_level == "leader" and not _has_leader(c):
            raise HTTPException(status_code=400, detail="This concern has no leader to send it down to")
        if cur == "top-manager":
            c.top_manager_profile_id = None
            c.top_manager_name = None
            # Back to shift-manager: the remembered holder resumes, or the actor
            # names one if none was stored (e.g. a concern seeded at the top).
            if new_level == "shift-manager" and not c.shift_manager_profile_id:
                prof = _shift_manager_profile(db, body.shift_manager_profile_id)
                if not prof:
                    raise HTTPException(status_code=400, detail="Select a shift-manager")
                c.shift_manager_profile_id = prof.id
                c.shift_manager_name = prof.name
        elif cur == "shift-manager":
            # Back to supervisor: the unit's brigadir holds it again.
            c.shift_manager_profile_id = None
            c.shift_manager_name = None
        # supervisor → leader: the leader the concern was logged against takes
        # it. The row already names them (leader_profile_id), so there is no
        # picker and nothing to assign — only the level moves.
    else:
        raise HTTPException(status_code=400, detail="Invalid direction")

    to_name = _holder_name(c, new_level, sm_names, owner_names)
    c.level = new_level
    # The move restarts the concern's clock: whoever receives it is measured
    # from this instant, not from the day it was first raised. entry_date and
    # created_at are untouched — they still carry the concern's whole life.
    c.level_since = func.now()
    db.add(ConcernEscalation(
        concern_id=c.id,
        from_level=cur,
        to_level=new_level,
        reason=reason,
        actor_telegram_id=int(payload["sub"]),
        actor_name=payload.get("full_name"),
        actor_role=payload.get("role"),
        # Both sides of the handover, by NAME and on every step — the trail's
        # whole point is answering "to whom?", and a step recorded as
        # "supervisor → shift-manager" answers it for nobody. Stamped now
        # because holders rotate: resolving them at read time would rewrite
        # the history of every concern the moment a unit changes hands.
        from_name=from_name,
        target_name=to_name,
    ))
    db.commit()
    db.refresh(c)

    # Tell whoever now holds the concern — level label renders per-viewer at
    # view time (concern_level param), the actor is never notified, and one
    # account never gets the DM twice however many profiles it holds.
    author = int(payload["sub"])
    params = {
        "concern_no": _no(c),
        "actor_name": payload.get("full_name") or "",
        "leader_name": c.leader_name or _cell_leader_name(db, c.cell_code),
        # A move notice carries TWO days, named: the day of the move (the
        # notice's «Sana», the date the register now files the row under) and
        # the day the concern was filed («Yaratilgan»). With only the filing day
        # under a bare «Sana», a shift-manager handed a two-week-old concern read
        # that as the day it reached them.
        "moved_on": (c.level_since.astimezone(PLANT_TZ).date()
                     if c.level_since else today_local()),
        "date": c.entry_date,
        "reason": _snippet(reason),
        "concern": _snippet(c.concern_text),
        "concern_level": new_level,
    }
    nkey = "concern_escalated" if body.direction == "up" else "concern_returned"
    dmed: set[int] = set()
    receiving = _level_recipients(db, c, new_level)
    sent = _notify_recipients(db, receiving, nkey, params, author, dmed, subject=("concern", c.id))

    # The step moves the concern away from the people who stay responsible for
    # the place it is about — the unit's brigadir and the cell's leader. They
    # get the move as news ("moved to X"), not as a handover addressed to them.
    held = {k for _, k in receiving if k}
    sent |= _notify_recipients(
        db, [r for r in _interested(db, c) if r[1] and r[1] not in held],
        "concern_moved", params, author, dmed, subject=("concern", c.id)
    )
    if sent:
        db.commit()

    action_log.enrich(
        target_kind="concern", target_id=c.id, target_name=_snippet(c.concern_text),
        unit_id=c.brigadir_manager_id, unit_name=c.brigadir_name,
        day=c.entry_date,
        details=[("id", c.seq), ("cell", c.cell_code), ("mode", body.direction)],
        changes=[("level", cur, new_level), ("target", from_name, to_name)],
        reason=reason,
    )
    return _serialize(c, _viewer_ctx(db, payload), _esc_counts_for(db, c.id),
                      _sm_names(db), _owner_names(db, [c]), _cell_leaders(db),
                      _comment_counts(db, [c.id]))


def _visible_concern(concern_id: int, payload: dict, db: Session) -> LeaderConcern:
    """The concern as the caller may SEE it (scope-filtered, not edit-gated) —
    what the read-side sub-resources (history, comments) hang off. A row outside
    the caller's scope is a 404, never a 403: they must not learn it exists."""
    c = _scope_query(
        db.query(LeaderConcern).filter(LeaderConcern.id == concern_id), payload, db,
    ).first()
    if not c:
        raise HTTPException(status_code=404, detail="Concern not found")
    return c


def _span_seconds(start, end) -> Optional[int]:
    """Seconds between two stamps, or None when either is missing (legacy rows
    predate created_at) — a missing span renders as nothing, never as zero."""
    if not (start and end):
        return None
    return max(0, int((end - start).total_seconds()))


def _resolution_notes(db: Session, concerns) -> dict:
    """concern id → the note a CLOSED concern was closed with, for a batch.

    The note is a message in the thread (``kind="resolution"``); ``solution``
    is the column the concerns closed before that carry. Either way it is the
    newest one, because a reopened concern is closed again with a note of its
    own. Open concerns carry none."""
    out = {c.id: c.solution for c in concerns if c.done_at and c.solution}
    need = [c.id for c in concerns if c.done_at and not c.solution]
    for chunk in _chunks(need):
        # Oldest first, so the newest note is the one left standing.
        for cid, text in (
            db.query(LeaderConcernComment.concern_id, LeaderConcernComment.text)
            .filter(LeaderConcernComment.concern_id.in_(chunk),
                    LeaderConcernComment.kind == "resolution")
            .order_by(LeaderConcernComment.created_at.asc(),
                      LeaderConcernComment.id.asc())
        ):
            out[cid] = text
    return out


def _chunks(ids: list, size: int = 1000):
    for i in range(0, len(ids), size):
        yield ids[i:i + size]


def _trail_events(c: LeaderConcern, moves: list, sm_names: dict, owner_names: dict,
                  note: Optional[str] = None) -> list[dict]:
    """THE trail of one concern — what the history modal draws and what the
    export's stage sheets are read from, so the two can never disagree.

    Raised (when, by whom, onto which step), then every uplift and send-back
    with the person on BOTH sides of the handover and how long the level it
    left actually held it, then the resolution. Creation and resolution are
    DERIVED from the concern row (created_at, done_at), not stored twice: the
    trail table keeps only the moves, so the timeline can never drift from the
    row it describes. ``moves`` are the concern's escalation rows, oldest
    first; ``note`` is its closing note (``_resolution_notes``)."""
    # The step the concern OPENED at — the first move's origin, or the one it
    # still sits on when it never moved. Its holder comes from that same move's
    # snapshot when there is one; only a never-moved row is resolved live.
    opened_at = moves[0].from_level if moves else _level(c)
    opened_holder = (moves[0].from_name if moves and moves[0].from_name
                     else _holder_name(c, opened_at, sm_names, owner_names))

    events = [{
        "key": "created",
        "kind": "created",
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "to_level": opened_at,
        "target_name": opened_holder,
        # Whoever raised it, resolved to their CURRENT profile name (renames
        # stay live), falling back to the typed snapshot on legacy rows.
        "actor_name": owner_names.get((c.owner_role, c.owner_profile_id)) or c.concern_owner,
        "actor_role": c.owner_role,
    }]

    prev = c.created_at
    for e in moves:
        events.append({
            "key": f"esc-{e.id}",
            "kind": "move",
            "id": e.id,
            "direction": ("down" if LEVEL_IDX.get(e.to_level, 0) < LEVEL_IDX.get(e.from_level, 0)
                          else "up"),
            "from_level": e.from_level,
            "to_level": e.to_level,
            "from_name": e.from_name,
            "target_name": e.target_name,
            "reason": e.reason,
            "actor_name": e.actor_name,
            "actor_role": e.actor_role,
            "created_at": e.created_at.isoformat() if e.created_at else None,
            # How long the level it LEFT actually held it — the same basis as
            # the register's elapsed column, one step back in time.
            "held_seconds": _span_seconds(prev, e.created_at),
        })
        prev = e.created_at or prev

    if c.done_at:
        events.append({
            "key": "resolved",
            "kind": "resolved",
            "created_at": c.done_at.isoformat(),
            "to_level": _level(c),
            "target_name": _holder_name(c, _level(c), sm_names, owner_names),
            "solution": note,
            "held_seconds": _span_seconds(prev, c.done_at),
        })
    return events


@router.get("/{concern_id}/history")
def concern_history(
    concern_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(*ROW_ACTION_PAGES)),
):
    """The concern's WHOLE life, oldest first (see ``_trail_events``). Readable
    by anyone who can SEE the concern (scope-filtered, not edit-gated) — a
    handover nobody can audit is a handover nobody trusts. ``kind`` names each
    event; every one carries ``created_at``, so a client that only wants
    timestamps needs to understand nothing else."""
    c = _visible_concern(concern_id, payload, db)
    rows = db.query(ConcernEscalation).filter_by(concern_id=concern_id).order_by(
        ConcernEscalation.id.asc()
    ).all()
    return _trail_events(c, rows, _sm_names(db), _owner_names(db, [c]),
                         _resolution_notes(db, [c]).get(c.id))


def _iso_dt(value: Optional[str]) -> Optional[datetime]:
    return datetime.fromisoformat(value) if value else None


def _stage_visits(c: LeaderConcern, events: list[dict], sm_names: dict,
                  owner_names: dict, now: datetime) -> list[dict]:
    """The trail read as STAYS — one entry per time the concern sat on a step:
    which step, who held it there, from when to when, how long, and how the
    stay ended (handed up, sent back down, resolved there, or still there).

    Every figure is the trail's own: a stay that ended in a move is that move's
    ``held_seconds``, one that ended in the resolution is the resolution's, so
    the export states exactly the durations the history modal prints. The one
    stay the trail cannot end — where an OPEN concern sits now — is counted up
    to ``now`` and names the live holder, as the modal's «Hozir shu yerda»
    does."""
    visits: list[dict] = []

    def close(at, outcome, seconds, note=None, actor=None, role=None):
        if not visits:
            return
        v = visits[-1]
        v.update(until=at, outcome=outcome, seconds=seconds, note=note,
                 actor=actor, actor_role=role)

    for e in events:
        at = _iso_dt(e.get("created_at"))
        if e["kind"] == "created":
            visits.append({"level": e.get("to_level"), "holder": e.get("target_name"),
                           "since": at, "until": None, "outcome": None, "seconds": None})
        elif e["kind"] == "move":
            close(at, e.get("direction") or "up", e.get("held_seconds"),
                  note=e.get("reason"), actor=e.get("actor_name"), role=e.get("actor_role"))
            visits.append({"level": e.get("to_level"), "holder": e.get("target_name"),
                           "since": at, "until": None, "outcome": None, "seconds": None})
        elif e["kind"] == "resolved":
            close(at, "resolved", e.get("held_seconds"), note=e.get("solution"))

    if visits and visits[-1]["outcome"] is None:
        last = visits[-1]
        if c.status == "done":
            # Closed before done_at existed: the stay ended, nobody knows when.
            last["outcome"] = "resolved"
        else:
            level = _level(c)
            last.update(level=level, outcome="now",
                        holder=_holder_name(c, level, sm_names, owner_names) or last.get("holder"),
                        seconds=_span_seconds(last.get("since"), now))
    return visits


def _export_stages(db: Session, payload: dict, spec: dict) -> list[dict]:
    """The stage rows of the export: every concern the page put in its register
    (``spec["ids"]``, in the register's order) that the caller may SEE — the
    ids travel from the browser, so they pass the same scope the list does and
    an id outside it is simply not written. Names and texts come out in the
    reader's script, the way the page shows them."""
    ids: list[int] = []
    seen: set[int] = set()
    for v in spec.get("ids") or []:
        try:
            i = int(v)
        except (TypeError, ValueError):
            continue
        if i not in seen:
            seen.add(i)
            ids.append(i)
    if not ids:
        return []
    if len(ids) > STAGE_EXPORT_MAX:
        raise HTTPException(status_code=400, detail="Too many concerns for one file")
    lang = str(spec.get("lang") or "uz")

    by_id: dict[int, LeaderConcern] = {}
    for chunk in _chunks(ids):
        for c in _scope_query(db.query(LeaderConcern).filter(LeaderConcern.id.in_(chunk)),
                              payload, db).all():
            by_id[c.id] = c
    concerns = [by_id[i] for i in ids if i in by_id]
    if not concerns:
        return []

    moves: dict[int, list] = {}
    for chunk in _chunks([c.id for c in concerns]):
        for e in (db.query(ConcernEscalation)
                  .filter(ConcernEscalation.concern_id.in_(chunk))
                  .order_by(ConcernEscalation.id.asc())):
            moves.setdefault(e.concern_id, []).append(e)
    sm_names = _sm_names(db)
    owner_names = _owner_names(db, concerns)
    notes = _resolution_notes(db, concerns)
    now = datetime.now(timezone.utc)

    def local(at: Optional[datetime]) -> Optional[datetime]:
        # The plant's wall clock, written as a plain date-time — what the
        # history modal prints and what Excel can sort and filter.
        if at is None:
            return None
        if at.tzinfo is None:
            at = at.replace(tzinfo=timezone.utc)
        return at.astimezone(PLANT_TZ).replace(tzinfo=None)

    out = []
    for c in concerns:
        events = _trail_events(c, moves.get(c.id, []), sm_names, owner_names, notes.get(c.id))
        visits = _stage_visits(c, events, sm_names, owner_names, now)
        out.append({
            "num": _no(c),
            "filed": c.entry_date.isoformat() if c.entry_date else None,
            "cell": c.cell_code or None,
            "text": transliterate_text(c.concern_text or "", lang),
            "status": c.status,
            "level": _level(c),
            "moves": len(moves.get(c.id, [])),
            "visits": [{
                "level": v.get("level"),
                "holder": transliterate(v.get("holder") or "", lang) or None,
                "since": local(v.get("since")),
                "until": local(v.get("until")),
                "seconds": v.get("seconds"),
                "outcome": v.get("outcome"),
                "note": transliterate_text(v.get("note") or "", lang) or None,
                "actor": transliterate(v.get("actor") or "", lang) or None,
                "actor_role": v.get("actor_role"),
            } for v in visits],
        })
    return out


@router.delete("/{concern_id}", status_code=204)
def delete_concern(
    concern_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(*ROW_ACTION_PAGES)),
):
    # A leader deletes no concern at all — see may_delete. Asked before the row
    # is read, so the answer is the same whether the id exists or not.
    if not may_delete(payload.get("role")):
        raise HTTPException(status_code=403, detail=LEADER_DELETE_REFUSED)
    c = db.query(LeaderConcern).filter(LeaderConcern.id == concern_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Concern not found")
    _assert_can_edit(payload, c, db)
    # What is being destroyed, read before the row becomes unreadable.
    gone = {"id": c.id, "seq": c.seq, "cell": c.cell_code, "category": c.category,
            "level": _level(c), "status": c.status, "unit": c.brigadir_manager_id,
            "unit_name": c.brigadir_name, "day": c.entry_date,
            "text": _snippet(c.concern_text)}
    # The thread has no meaning without the concern it hangs off, and the id is
    # reusable — an orphaned row would surface under a future concern.
    dropped = db.query(LeaderConcernComment).filter(
        LeaderConcernComment.concern_id == c.id
    ).delete(synchronize_session=False)
    db.delete(c)
    db.commit()
    action_log.enrich(
        target_kind="concern", target_id=gone["id"], target_name=gone["text"],
        unit_id=gone["unit"], unit_name=gone["unit_name"], day=gone["day"],
        details=[("id", gone["seq"]), ("cell", gone["cell"]),
                 ("category", gone["category"]), ("level", gone["level"]),
                 ("status", gone["status"]), ("text", gone["text"]),
                 ("comment", dropped or 0)],
    )


# ── comments ─────────────────────────────────────────────────────────────────
# A chat thread on a concern, same shape as the one on a leader task: anyone who
# can SEE the concern may write in it (a comment changes nothing about the row,
# and the value of the thread is exactly that the people around a concern — the
# cell's leader, the brigadir, whoever holds it now, a watching top-manager —
# can ask and answer without owning it), while editing and deleting a message
# stay with the PROFILE that wrote it.


def _profile_ref(payload: dict) -> Optional[int]:
    """Stable id of the acting profile: telegram_user_roles.id of the active
    role, or the admin sentinel (admin JWTs carry role_ref=None); None for a
    password-only stand-in session (`web_auth.stored_role_ref`)."""
    return ADMIN_ROLE_REF if payload.get("role") == "admin" else _stored_role_ref(payload)


def _is_comment_author(c: LeaderConcernComment, payload: dict, db: Session) -> bool:
    """Ownership is per-PROFILE, not per-account: any account working as the
    authoring profile may edit or delete the message — a successor after a
    handover included — while the same account switched into another profile may
    not. Rows without a profile key fall back to the (account + role row) pair."""
    if c.author_profile:
        return identity.same_profile(c.author_profile,
                                     identity.viewer_profile_key(db, payload))
    if c.author_telegram_id != int(payload["sub"]):
        return False
    return c.author_role_ref is None or c.author_role_ref == _profile_ref(payload)


def _serialize_comment(c: LeaderConcernComment, payload: dict, db: Session) -> dict:
    return {
        "id": c.id,
        "concern_id": c.concern_id,
        "author_telegram_id": c.author_telegram_id,
        "author_role_ref": c.author_role_ref,
        "author_profile": c.author_profile,
        "author_name": c.author_name,
        "text": c.text,
        # NULL for ordinary chat, "resolution" for the note this concern was
        # closed with — the thread marks it and offers no delete for it.
        "kind": c.kind,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "edited_at": c.edited_at.isoformat() if c.edited_at else None,
        # Edit/delete rights of the CALLER, resolved server-side so the client
        # never has to re-derive the profile-ownership rule.
        "is_own": _is_comment_author(c, payload, db),
    }


class CommentIn(BaseModel):
    text: str


@router.get("/{concern_id}/comments")
def list_concern_comments(
    concern_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(*ROW_ACTION_PAGES)),
):
    _visible_concern(concern_id, payload, db)
    rows = (
        db.query(LeaderConcernComment)
        .filter(LeaderConcernComment.concern_id == concern_id)
        .order_by(LeaderConcernComment.created_at, LeaderConcernComment.id)
        .all()
    )
    return [_serialize_comment(c, payload, db) for c in rows]


@router.post("/{concern_id}/comments")
def add_concern_comment(
    concern_id: int,
    body: CommentIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(*ROW_ACTION_PAGES)),
):
    if not (body.text or "").strip():
        raise HTTPException(status_code=400, detail="Comment text is required")
    c = _visible_concern(concern_id, payload, db)
    author = int(payload["sub"])
    row = LeaderConcernComment(
        concern_id=c.id,
        author_telegram_id=author,
        author_role_ref=_profile_ref(payload),
        author_profile=identity.viewer_profile_key(db, payload),
        author_name=payload.get("full_name"),
        text=body.text.strip(),
    )
    db.add(row)

    # Everyone who tracks this concern hears the message — the holder at its
    # current level, the unit's brigadir and the cell's leader — minus the
    # author's own account (_notify_recipients handles the dedupe).
    _notify_recipients(
        db, _interested(db, c), "concern_comment",
        {
            "concern_no": _no(c),
            "author_name": payload.get("full_name") or "",
            "comment": _snippet(body.text),
            "concern": _snippet(c.concern_text),
        },
        author, set(), subject=("concern", c.id)
    )
    db.commit()
    db.refresh(row)
    action_log.enrich(
        target_kind="comment", target_id=row.id, target_name=_snippet(c.concern_text),
        unit_id=c.brigadir_manager_id, unit_name=c.brigadir_name, day=c.entry_date,
        details=[("concern", c.seq), ("cell", c.cell_code), ("text", row.text)],
    )
    return _serialize_comment(row, payload, db)


def _own_comment(concern_id: int, comment_id: int, payload: dict,
                 db: Session) -> LeaderConcernComment:
    c = db.query(LeaderConcernComment).filter(
        LeaderConcernComment.id == comment_id,
        LeaderConcernComment.concern_id == concern_id,
    ).first()
    if not c:
        raise HTTPException(status_code=404, detail="Comment not found")
    if not _is_comment_author(c, payload, db):
        raise HTTPException(status_code=403, detail="Only the author profile can modify a comment")
    return c


@router.put("/{concern_id}/comments/{comment_id}")
def edit_concern_comment(
    concern_id: int,
    comment_id: int,
    body: CommentIn,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(*ROW_ACTION_PAGES)),
):
    if not (body.text or "").strip():
        raise HTTPException(status_code=400, detail="Comment text is required")
    parent = _visible_concern(concern_id, payload, db)
    c = _own_comment(concern_id, comment_id, payload, db)
    was = c.text
    c.text = body.text.strip()
    c.edited_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(c)
    action_log.enrich(
        target_kind="comment", target_id=c.id,
        target_name=_snippet(parent.concern_text),
        unit_id=parent.brigadir_manager_id, unit_name=parent.brigadir_name,
        day=parent.entry_date,
        details=[("concern", parent.seq), ("cell", parent.cell_code)],
        changes=[("text", was, c.text)],
    )
    return _serialize_comment(c, payload, db)


@router.delete("/{concern_id}/comments/{comment_id}", status_code=204)
def delete_concern_comment(
    concern_id: int,
    comment_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(*ROW_ACTION_PAGES)),
):
    parent = _visible_concern(concern_id, payload, db)
    c = _own_comment(concern_id, comment_id, payload, db)
    # The closing note is the record of HOW this concern was resolved — the one
    # message the platform demanded before it would accept "done". Deleting it
    # would leave a closed concern explaining nothing, which is exactly the state
    # that requirement exists to prevent. Editing it stays open (a typo fixed, a
    # detail added): there the note survives the edit.
    if c.kind == "resolution":
        raise HTTPException(status_code=400,
                            detail="The resolution note cannot be deleted")
    gone_id, gone_text = c.id, c.text
    db.delete(c)
    db.commit()
    action_log.enrich(
        target_kind="comment", target_id=gone_id,
        target_name=_snippet(parent.concern_text),
        unit_id=parent.brigadir_manager_id, unit_name=parent.brigadir_name,
        day=parent.entry_date,
        details=[("concern", parent.seq), ("cell", parent.cell_code),
                 ("text", gone_text)],
    )


@router.get("/one/{concern_id}")
def get_one_concern(
    concern_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("concerns")),
):
    """ONE concern as the register serializes it — what a notification's link
    (/concerns?open=<id>) opens when the row is not in the page's own list, a
    plant tab having cut it. Scope-checked like every other read: a concern the
    caller may not see is a 404, never a 403."""
    c = _visible_concern(concern_id, payload, db)
    ctx = _viewer_ctx(db, payload)
    esc = dict(
        db.query(ConcernEscalation.concern_id, func.count(ConcernEscalation.id))
        .filter(ConcernEscalation.concern_id == c.id)
        .group_by(ConcernEscalation.concern_id)
        .all()
    )
    return _serialize(c, ctx, esc, _sm_names(db), _owner_names(db, [c]),
                      _cell_leaders(db), _comment_counts(db, [c.id]))
