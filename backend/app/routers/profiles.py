"""
Pre-created profiles.

Admins create every identity here (Profiles tab); registration only binds one
of them to a Telegram account — nobody types a name at registration anymore.

Profile storage:
  supervisor              → the `managers` row itself (id = Verifix file id)
  top-manager / shift-manager / leader / admin / guest → `role_profiles`

Guests are created BOTH ways: an admin pre-creates one here like any other
profile, and bot registration still mints one on the spot from a typed name
(or claims an unheld profile from the picker). Guest names are deliberately
NOT unique — two real people may share one — so nothing resolves a guest by
name and the duplicate check every other role carries does not apply here.

Binding resolution (who holds a profile):
  supervisor      telegram_user_roles: role='supervisor',   role_id = manager.id
  shift-manager   telegram_user_roles: role='shift-manager',role_id = profile.id
  top-manager     telegram_user_roles: role='top-manager',  role_id = profile.id
  guest           telegram_user_roles: role='guest',        role_id = profile.id
  leader          telegram_user_roles: role='leader',
                  role_id = profile.manager_id AND full_name = profile.name
                  (leader role rows keep pointing at the unit — JWT/Concerns contract)
  admin           admins.profile_id = profile.id

Multilingual names: one canonical (Uzbek Latin) name per profile; per-language
display variants are `name.<canonical>` override keys in `translations`
(rendered by the frontend tl() helper, auto-transliterated when absent).
"""
from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Annotated, Optional

from fastapi import (
    APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile,
)
from fastapi.security import OAuth2PasswordBearer
import jwt
from jwt import PyJWTError as JWTError
from PIL import Image, ImageOps
from pydantic import BaseModel
from sqlalchemy import func, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import web_auth
from app.capability_alerts import alert_grant_use, tv, unit_name
from app.capabilities import (
    CAP_CELLS_MANAGE, CAP_PROFILES_MANAGE, CAP_USERS_MANAGE, caller_caps, page_admin,
    page_admin_cap, page_cap, require_cap, tab_cap,
)
from app.config import settings
from app.database import get_db
from app.identity import (
    find_role_row, parse_profile_key, photo_versions, profile_display_name,
    profile_holders, profile_key, viewer_profile_key,
)
from app.permissions import require_page
from app.services import admin_guard, factory_scope
from app.services import (
    action_log, cell_hours, cell_links, cell_register, hr_contact, kept_answer, leader_kind,
    leader_shift, profile_photo, supervisor_kind, wc_group,
)
from app.services.cell_lookup import norm_code
from app.services.latin_code import latin_code
from app.models import (
    Admin, Bolim, Cell, CellAttendance, CellOjidaniya, CellPerenaladka, Factory,
    LeaderConcern, LeaderTask, Manager, PPDaily, ProfilePhoto, RoleProfile,
    TelegramUser, TelegramUserRole, Translation, WebCredential,
)
from app.upload_guard import validate_avatar
from app.reg_token import validate_reg_token
from app.routers.auth import _validate_init_data
from app.xlsx_delivery import deliver_xlsx

router = APIRouter(prefix="/api/profiles", tags=["profiles"])
_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/webapp")

PROFILE_TYPES = {"top-manager", "shift-manager", "supervisor", "leader", "admin",
                 "guest", "idle-owner"}

# The columns that key on managers.id and make a unit HISTORY — a record of
# something it DID. `_manager_has_data` reads this list to decide whether a
# deleted unit is archived (history stays queryable) or dropped outright, so a
# per-unit CONFIG row must never be added here: a unit whose only trace is its
# assigned cells or its shift times is a unit with nothing to preserve, and
# listing those would make every such unit un-deletable. Config lives in
# `_MANAGER_REKEY_EXTRA_REFS` below, and only the re-key walks both.
# (JSONB payloads inside hr_documents may embed manager ids too; those are
# historical snapshots and stay untouched.)
_MANAGER_ID_REFS = [
    ("attendance", "manager_id"),
    ("comments", "manager_id"),
    ("edit_requests", "manager_id"),
    ("hr_documents", "manager_id"),
    ("day_approvals", "manager_id"),
    ("daily_submissions", "manager_id"),
    ("pp_products", "manager_id"),
    ("pp_work_centers", "manager_id"),
    ("pp_daily", "manager_id"),
    ("pp_line_daily", "manager_id"),
    ("pp_reconciliation", "manager_id"),
    ("pp_uploads", "manager_id"),
    # The unit's dated catalog — what every past day of its «Zagruzka fayli»
    # read (services/pp_catalog.py). History: a unit with versions is a unit
    # whose past figures depend on them.
    ("pp_catalog_versions", "manager_id"),
    ("leader_concerns", "brigadir_manager_id"),
    ("leader_tasks", "supervisor_manager_id"),
    # Filed leader checklists are the unit's history too. Without this line a
    # unit whose ONLY record is its leaders' daily protocols read as empty, and
    # deleting it took every one of those days down with the leader profiles.
    ("leader_task_days", "manager_id"),
    ("role_profiles", "manager_id"),
]

# The rest of what points at managers.id. A re-key DELETES the old managers row,
# so every pointer must follow it — and the two halves fail differently, which
# is why neither may be dropped. A column with a live FK (`ON DELETE NO ACTION`
# everywhere) makes that DELETE raise, so the whole re-key rolls back with a
# 500 and the admin is told nothing about why. A column WITHOUT one — the soft
# integer references below, and `cells.manager_id` on any database whose cells
# table predates the column — is silently orphaned instead, which is worse:
# these are live scope predicates, not decoration, so the unit's own supervisor
# quietly stops seeing its AI verdicts, its late proofs, its objections and its
# rows in the action register.
_MANAGER_REKEY_EXTRA_REFS = [
    # Per-unit config. Deliberately NOT history — see the comment above.
    ("cells", "manager_id"),
    ("setup_times", "manager_id"),
    ("idle_source_settings", "manager_id"),
    ("leader_task_settings", "manager_id"),
    ("leader_unit_settings", "manager_id"),
    ("leader_task_pending_changes", "manager_id"),
    ("pp_manager_settings", "manager_id"),
    # Per-day production rows: the efficiency pin and the «O. SONI» / штатка
    # pins. Orphaning these leaves the Production «Odamlar soni» tab and the
    # staffing cards silently falling back to the derived and global values.
    ("pp_day_settings", "manager_id"),
    ("pp_work_center_daily", "manager_id"),
    # Filed work and the register of it.
    ("attendance_batch_cells", "manager_id"),
    ("attendance_batch_cells", "prev_manager_id"),
    ("forecast_call_notices", "manager_id"),
    ("leader_ai_reviews", "manager_id"),
    ("leader_ai_disputes", "manager_id"),
    ("leader_day_reports", "manager_id"),
    # The brigadir's day-digest ledger: left under the old number, every
    # unit-day it already reported reads as never sent and is DMed again.
    ("leader_unit_reports", "manager_id"),
    ("leader_day_exclusions", "manager_id"),
    ("leader_cutoffs", "manager_id"),
    ("leader_late_requests", "manager_id"),
    ("leader_late_proofs", "manager_id"),
    ("leader_task_config_audit", "manager_id"),
    # The cell-move records (services/catalog_follow) — soft references, no FK:
    # left under the old number, the SAP upload and the ABC import would stop
    # knowing which positions left this unit and which arrived in it, and hand
    # them back (services/pp_catalog_moves).
    ("pp_catalog_moves", "from_unit"),
    ("pp_catalog_moves", "to_unit"),
    # The action register is append-only, and this is not an exception to that:
    # nothing is deleted and no row's SNAPSHOT is rewritten. `unit_name` still
    # says what the unit was called when it happened; `unit_id` is a pointer to
    # a unit that is about to stop existing under the old number, and leaving it
    # behind splits one unit's history across two ids the Jurnal's unit filter
    # can never join back together.
    ("action_logs", "unit_id"),
]

# What a re-key must re-point: the unit's history AND its config.
_MANAGER_REKEY_REFS = _MANAGER_ID_REFS + _MANAGER_REKEY_EXTRA_REFS


def _caller(token: Annotated[str, Depends(_oauth2)]) -> dict:
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


def _deny_admin_profile(caller: dict, *ptypes: str | None) -> None:
    """The escalation stop: someone holding `admin.profiles.manage` may run the
    Profiles tab, but ADMIN identities are off-limits to them.

    Without this, a grantee could create an admin profile (or switch their own
    to admin), claim it, and become a full admin — turning one delegated job
    into total control. Real admins pass through untouched."""
    if caller.get("role") == "admin":
        return
    if any(p == "admin" for p in ptypes):
        raise HTTPException(status_code=403, detail="Only an admin can manage admin profiles")


# ── Shared helpers ────────────────────────────────────────────────────────────

def _rekey_name_overrides(db: Session, old_name: str, new_name: str) -> None:
    """Move `name.<old>` translation overrides to `name.<new>` so per-language
    display variants survive a canonical rename."""
    if not old_name or old_name == new_name:
        return
    old_key, new_key = f"name.{old_name}", f"name.{new_name}"
    taken = {(t.lang, t.key) for t in db.query(Translation).filter(Translation.key == new_key).all()}
    for t in db.query(Translation).filter(Translation.key == old_key).all():
        if (t.lang, new_key) in taken:
            db.delete(t)  # target already customised — keep it, drop the stale source
        else:
            t.key = new_key


def _remove_role_row(db: Session, role_row: TelegramUserRole) -> None:
    """Delete one role binding, mirroring admin.delete_user_role semantics:
    the user's last role takes the whole account with it, and a deleted active
    role falls back to the first remaining approved one."""
    tid = role_row.telegram_id
    ref = role_row.id
    db.delete(role_row)
    remaining = (
        db.query(TelegramUserRole)
        .filter(TelegramUserRole.telegram_id == tid, TelegramUserRole.id != ref)
        .all()
    )
    user = db.query(TelegramUser).filter_by(telegram_id=tid).first()
    if not remaining:
        if user:
            db.delete(user)
    elif user and user.active_role_ref == ref:
        approved = [r for r in remaining if r.status == "approved"]
        user.active_role_ref = approved[0].id if approved else None


def _bound_role_rows(db: Session, ptype: str, pid: int) -> list[TelegramUserRole]:
    """Every registration that holds a profile — the accounts working as this
    person. Drives the Holders column, unassign, and the switch-role impacts.

    Leaders match on the stamped profile_key first: matching on the name alone
    meant a holder whose name drifted from the profile silently vanished from
    this list while keeping full access, so an admin could neither see nor
    unassign them. Unstamped legacy rows still fall back to the name."""
    if ptype in ("supervisor", "shift-manager", "top-manager", "guest", "idle-owner"):
        return db.query(TelegramUserRole).filter_by(role=ptype, role_id=pid).all()
    if ptype == "leader":
        p = db.query(RoleProfile).filter_by(id=pid, role="leader").first()
        if not p:
            return []
        key = f"leader:{pid}"
        return [
            r for r in db.query(TelegramUserRole).filter_by(
                role="leader", role_id=p.manager_id).all()
            if r.profile_key == key or (not r.profile_key and r.full_name == p.name)
        ]
    return []


def _rename_profile(db: Session, ptype: str, pid: int, new_name: str) -> str:
    """Canonical rename + full cascade (role rows, translation overrides).
    Returns the old name. Caller commits."""
    new_name = (new_name or "").strip()
    if not new_name:
        raise HTTPException(status_code=400, detail="Name is required")

    if ptype == "supervisor":
        mgr = db.query(Manager).filter_by(id=pid).first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Unit not found")
        old = mgr.name
        if old == new_name:
            return old
        mgr.name = new_name
        for r in db.query(TelegramUserRole).filter_by(role="supervisor", role_id=pid).all():
            r.full_name = new_name
    else:
        p = db.query(RoleProfile).filter_by(id=pid).first()
        if not p or p.role != ptype:
            raise HTTPException(status_code=404, detail="Profile not found")
        old = p.name
        if old == new_name:
            return old
        # Registration resolves profiles by name — block ambiguous duplicates
        # (leaders are scoped per unit, the rest per role). Guests are exempt:
        # their profiles resolve by id only, and two real people may share a
        # name.
        if ptype != "guest":
            dup = db.query(RoleProfile).filter(
                RoleProfile.role == ptype, RoleProfile.name == new_name, RoleProfile.id != pid,
            )
            if ptype == "leader":
                dup = dup.filter(RoleProfile.manager_id == p.manager_id)
            if dup.first():
                raise HTTPException(status_code=409, detail="Profile with this name already exists")
        for r in _bound_role_rows(db, ptype, pid):
            r.full_name = new_name
        p.name = new_name

    _rekey_name_overrides(db, old, new_name)
    return old


def _user_info(db: Session) -> dict[int, dict]:
    return {
        u.telegram_id: {"full_name": u.full_name, "username": u.username,
                        "phone": u.phone, "tg_name": u.tg_name,
                        # Can the bot DM this account? Stamped by the notifier
                        # when Telegram refuses permanently and cleared by the
                        # next delivered message (see telegram_bot
                        # _record_dm_outcome). An approved holder the bot cannot
                        # reach receives NOTHING while the app looks healthy —
                        # the Profiles tab is where that becomes visible.
                        "dm_ok": u.dm_failed_at is None,
                        "dm_error": u.dm_error,
                        "dm_failed_at": u.dm_failed_at.isoformat() if u.dm_failed_at else None}
        for u in db.query(TelegramUser).all()
    }


def _set_leader_cells(db: Session, leader_id: int, codes: list[str],
                      follow_unit: bool = True, by: Optional[str] = None) -> None:
    """Reconcile a leader's owned cells to exactly `codes`: release rows no
    longer listed (leader_id → NULL — cells are first-class rows now, their
    sap_code/workshop names survive reassignment), claim or create the rest.
    A code owned by ANOTHER leader is a 409 — cells are unique, reassign it
    from its current owner first. EVERY cell the leader ends up owning — claimed,
    created or simply kept — inherits the leader's supervisor unit; released rows
    keep their supervisor (a cell belongs to a supervisor with or without a
    leader).

    `follow_unit=False` leaves KEPT cells where they stand — the profile edit
    passes it for a save that does not MOVE the leader. A leader can be counted
    under one brigadir while their cell's load is kept in another unit
    (`cell_lookup.cells_unit_for_leader`), and re-sending the same cell list with
    a rename must not quietly carry that cell — and its загрузка — away."""
    # From 2026-10-12 (the operator's ruling 3 of the Verifix live sync) a
    # leader's cells NEVER follow the leader's unit: picking a cell for a leader,
    # keeping it or moving the leader to another brigadir moves no cell. The
    # picks and releases are DATED «Boshqaruvchi» changes (`cell_register`), so
    # no filed day moves. `follow_unit` is kept for the callers and ignored.
    from app.services import cell_register
    leader = db.query(RoleProfile).filter_by(id=leader_id).first()
    mgr_id = leader.manager_id if leader else None
    by = by or "Profile editor"
    want: list[str] = []
    for c in codes or []:
        c = latin_code(" ".join((c or "").split())) or ""
        if c and c not in want:
            want.append(c)
    existing = cell_register.held_cells(db, leader_id, "leader_id")
    for row in existing:
        if row.verifix_code not in want:
            # A RELEASE, not a person's pick of «nobody»: the cell goes back to
            # following its Verifix seat (src "release" is not an override),
            # and a pick waiting for somebody else stands.
            cell_register.release_one(db, row, leader_id, "leader_id", to=None,
                                      src="release", by=by)
    have = {row.verifix_code for row in existing}
    for code in want:
        if code in have:
            continue
        row = db.query(Cell).filter_by(verifix_code=code).first()
        held_by = None
        if row is not None:
            waiting = cell_register.cell_links.pending(db, [row.id]).get(row.id, {})
            held_by = (waiting["leader_id"]["value"] if "leader_id" in waiting
                       else row.leader_id)
        if row and held_by not in (None, leader_id):
            owner = db.query(RoleProfile).filter_by(id=held_by).first()
            raise HTTPException(
                status_code=409,
                detail=f"Cell {code} is already assigned to "
                       f"{owner.name if owner else 'another leader'}")
        if row:
            cell_register.set_manager(db, row, leader_id, src="manual", by=by, mark=True)
        else:
            cell_register.create_cell(db, code, manager_id=mgr_id, leader_id=leader_id)


def _release_leader_cells(db: Session, leader_id: int) -> None:
    """Unassign every cell the profile runs AND every cell it owns (delete +
    role switch away from leader) — both slots name a leader. The rows stay:
    cell metadata outlives its people."""
    from app.services import cell_register
    # The columns clear AT ONCE (the profile is going: the FK must not point
    # at it) while the events are dated, so every day before reads the
    # profile as it was.
    cell_register.release_profile(db, leader_id, src="manual", by="Profile editor",
                                  apply_now=True)


# ── What a profile delete actually reaches ────────────────────────────────────
#
# A leader profile id travels far past `role_profiles`. FOUR tables carry a real
# FK to it — cells, leader_task_leader_settings, leader_task_days, leader_tasks
# — so while one of their rows stands the DELETE physically cannot land, and
# Postgres raises the IntegrityError the profile page rendered as a bare
# «Internal Server Error»: a dialog that says nothing about what is in the way.
# The remaining tables carry the id with no constraint and would be left
# pointing at a profile that no longer exists.
#
# The id is only the FIRST hop, and the second is where this list keeps going
# stale: `leader_task_days` is itself the parent of five FK'd children, so a
# feature that hangs a new table off a filed day silently makes profile deletion
# impossible for every leader who ever used it. That is what the late-proof
# chain did — one proof filed on one day, and the delete 500'd. When adding a
# table that references a day, an entry or a review, add it HERE too; the count
# below is what the admin is promised, and the delete is what has to survive it.
#
# Every table gets ONE of three treatments, and which one is a judgement about
# the ROW, not about whether a constraint happens to exist:
#
#   CONFIG   per-leader overrides and half-finished bot state. They describe how
#            this profile is treated, so they mean nothing without it → deleted.
#   HISTORY  the filed checklist and everything the reviewer wrote about it. It
#            CANNOT survive the profile (leader_task_days.leader_id is NOT NULL),
#            so a delete destroys it — which is why the caller has to confirm
#            over a count of it first, rather than discovering it afterwards.
#   DETACH   rows that snapshot the leader's NAME (board tasks, concerns, late
#            requests, the config audit trail). The id goes, the record stays
#            readable — the same answer the role switch already gives them
#            («{n} ta vazifa tarixda saqlanib qoladi»).

_LEADER_CONFIG_REFS = [
    ("leader_task_leader_settings", "leader_id"),   # FK — per-leader task overrides
    ("leader_task_pending_changes", "leader_id"),   # edits scheduled for a profile that ends here
    ("leader_task_captures",        "leader_id"),   # a bot capture left mid-flow
    ("leader_task_examples",        "leader_id"),   # the example photo shown to THIS leader
    ("leader_day_sources",          "leader_profile_id"),  # which layer counted, per day
]

_LEADER_DETACH_REFS = [
    ("leader_tasks",             "leader_profile_id"),  # FK — the /tasks board
    ("leader_concerns",          "leader_profile_id"),
    ("leader_late_requests",     "leader_profile_id"),
    ("leader_task_config_audit", "leader_id"),
]

# Rows keyed by the canonical "role:id" profile key rather than by a role table.
# They follow the profile for every role, and the browser login is the reason
# this list is not optional: leaving the credential behind keeps a username
# reserved and a password alive for an identity that no longer exists.
_PROFILE_KEY_REFS = [
    "web_credentials", "profile_photos", "profile_capabilities",
    "profile_permissions", "ui_prefs",
]


def _leader_footprint(db: Session, leader_id: int) -> dict:
    """What deleting this leader profile costs — destroyed first, detached
    after. Only non-zero counts are returned, so the caller can test the dict
    itself for "is there anything to warn about"."""
    def n(table: str, col: str) -> int:
        return db.execute(text(f"SELECT count(*) FROM {table} WHERE {col} = :lid"),
                          {"lid": leader_id}).scalar() or 0

    counts = {
        "days":     n("leader_task_days", "leader_id"),
        "photos":   n("leader_task_photos", "leader_id"),
        "reviews":  n("leader_ai_reviews", "leader_id"),
        "late":     n("leader_late_proofs", "leader_id"),
        # Both slots name a leader (Boshqaruvchi and Egasi), and a delete
        # releases both — so a cell the profile only OWNS counts here too.
        "cells":    db.execute(text("SELECT count(*) FROM cells "
                                    "WHERE leader_id = :lid OR owner_id = :lid"),
                               {"lid": leader_id}).scalar() or 0,
        "tasks":    n("leader_tasks", "leader_profile_id"),
        "concerns": n("leader_concerns", "leader_profile_id"),
    }
    return {k: v for k, v in counts.items() if v}


# The half of the footprint that no undo can reach. A late proof hangs off a
# filed day by a NOT NULL FK, so it cannot outlive one either — and two people
# ruled on it, which is exactly the kind of work an admin should be told they
# are about to destroy rather than left to discover. It can never be the ONLY
# thing here (a proof needs a day), so naming it changes what the dialog says,
# never whether it appears.
_LEADER_DESTROYS = ("days", "photos", "reviews", "late")


def _purge_leader_profile(db: Session, leader_id: int) -> None:
    """Free a leader profile of every row that points at it, so `db.delete(p)`
    can land. BOTH doors call this — the profile's own delete and the supervisor
    cascade that takes its unit's leaders along — because a leader deleted from
    the unit above hits exactly the same constraints."""
    _release_leader_cells(db, leader_id)

    def ex(sql: str) -> None:
        db.execute(text(sql), {"lid": leader_id})

    # The filed days, children first. FIVE tables hang off leader_task_days by a
    # FK of its own — entries (and media under those), photos, and both halves of
    # the late-proof chain — so every one of them has to go before the day can.
    # Miss one and the day survives, the profile DELETE is refused, and the whole
    # endpoint becomes the bare «Internal Server Error» this list exists to
    # prevent: a single late proof filed on a single day was enough.
    ex("DELETE FROM leader_task_media WHERE entry_id IN "
       "(SELECT e.id FROM leader_task_entries e "
       " JOIN leader_task_days d ON d.id = e.day_id WHERE d.leader_id = :lid)")
    ex("DELETE FROM leader_task_entries WHERE day_id IN "
       "(SELECT id FROM leader_task_days WHERE leader_id = :lid)")
    ex("DELETE FROM leader_task_photos WHERE leader_id = :lid")
    # The proof filed after the deadline, its photos, and the draft roll shot
    # before the reason was written. Keyed by leader_id like the photos above —
    # both columns are NOT NULL and a late proof is always filed on its own
    # leader's day, so the two keys select the same rows.
    ex("DELETE FROM leader_late_proof_media WHERE late_id IN "
       "(SELECT id FROM leader_late_proofs WHERE leader_id = :lid)")
    ex("DELETE FROM leader_late_proofs      WHERE leader_id = :lid")
    ex("DELETE FROM leader_late_proof_shots WHERE leader_id = :lid")
    ex("DELETE FROM leader_task_days WHERE leader_id = :lid")
    # And what the reviewer wrote about those days.
    ex("DELETE FROM leader_ai_disputes WHERE leader_id = :lid")
    ex("DELETE FROM leader_ai_reviews  WHERE leader_id = :lid")
    ex("DELETE FROM leader_day_reports WHERE leader_id = :lid")
    # The platform's own verdicts on the checklist (`leader_auto`) — NOT NULL FK
    # to role_profiles, so one auto-checked task was enough to 500 the delete.
    ex("DELETE FROM leader_auto_checks WHERE leader_id = :lid")

    for table, col in _LEADER_CONFIG_REFS:
        ex(f"DELETE FROM {table} WHERE {col} = :lid")
    for table, col in _LEADER_DETACH_REFS:
        ex(f"UPDATE {table} SET {col} = NULL WHERE {col} = :lid")


def _purge_profile_key(db: Session, ptype: str, pid: int) -> None:
    """Drop everything the profile owns by KEY — its browser login, avatar,
    granted capabilities, page permissions and saved column layouts."""
    key = profile_key(ptype, pid)
    if not key:
        return
    for table in _PROFILE_KEY_REFS:
        db.execute(text(f"DELETE FROM {table} WHERE profile_key = :k"), {"k": key})


def _rekey_profile(db: Session, old: Optional[str], new: Optional[str]) -> None:
    """A role switch changes the profile's KEY ("top-manager:360" →
    "shift-manager:360"), so everything it owns by key moves with it — its
    photo, browser login, grants and layouts. Rows already under the new key
    belong to no live profile (the key was not this profile's until now)."""
    if not old or not new or old == new:
        return
    for table in _PROFILE_KEY_REFS:
        db.execute(text(f"DELETE FROM {table} WHERE profile_key = :n"), {"n": new})
        db.execute(text(f"UPDATE {table} SET profile_key = :n WHERE profile_key = :o"),
                   {"n": new, "o": old})


def _manager_has_data(db: Session, manager_id: int) -> bool:
    for table, col in _MANAGER_ID_REFS:
        if table == "role_profiles":
            continue  # leader profiles are config, not history — deleted along
        row = db.execute(
            text(f"SELECT 1 FROM {table} WHERE {col} = :mid LIMIT 1"), {"mid": manager_id}
        ).first()
        if row:
            return True
    return False


# ── Admin: list ───────────────────────────────────────────────────────────────

@router.get("/admin/list")
def admin_list_profiles(db: Session = Depends(get_db),
                        _: dict = Depends(require_cap(CAP_PROFILES_MANAGE, CAP_CELLS_MANAGE, page_admin_cap("cells"),
                                                CAP_USERS_MANAGE, tab_cap("verifixsync")))):
    users = _user_info(db)

    def binding(r: TelegramUserRole) -> dict:
        info = users.get(r.telegram_id, {})
        return {
            "role_ref":    r.id,
            "telegram_id": r.telegram_id,
            "status":      r.status,
            "user_name":   info.get("full_name"),
            "username":    info.get("username"),
            "tg_name":     info.get("tg_name"),
            "dm_ok":       info.get("dm_ok", True),
            "dm_error":    info.get("dm_error"),
            "dm_failed_at": info.get("dm_failed_at"),
        }

    role_rows = db.query(TelegramUserRole).order_by(TelegramUserRole.id).all()
    by_key: dict[tuple, list] = {}
    for r in role_rows:
        if r.status == "rejected":
            continue
        by_key.setdefault((r.role, r.role_id), []).append(r)

    # Browser logins, attached to the profile they belong to. `deliverable` is
    # computed from the bindings already in hand rather than re-querying per
    # row: a profile with no approved holder has nowhere to receive a password.
    creds = {c.profile_key: c for c in db.query(WebCredential).all()}

    # Avatar versions per profile — the frontend fetches bytes lazily and only
    # for rows that actually have a photo, so the list stays light.
    photo_vers = photo_versions(db)

    def web_state(key: str, bindings: list[dict]) -> Optional[dict]:
        cred = creds.get(key)
        if not cred:
            return None
        return {
            "username":      cred.username,
            "enabled":       bool(cred.enabled),
            "last_login_at": cred.last_login_at.isoformat() if cred.last_login_at else None,
            "locked":        web_auth.lock_seconds_left(cred) > 0,
            "deliverable":   any(b.get("status") == "approved" for b in bindings),
            # Whether the password can be READ back at all. The value itself is
            # never in this list — it is fetched one profile at a time from the
            # reveal endpoint below, which is admin-only and audited.
            "has_password":  bool(cred.password_enc),
        }

    supervisors = []
    for m in db.query(Manager).order_by(Manager.id).all():
        sup_bindings = [binding(r) for r in by_key.get(("supervisor", m.id), [])]
        supervisors.append({
            "id": m.id, "name": m.name, "shift": m.shift, "archived": bool(m.archived),
            # A brigadir on Verifix or running the unit in one's place, where
            # that answer came from (services/supervisor_kind.py), and whether
            # the unit's загрузка is calculated at all.
            "supervisor_kind": m.supervisor_kind,
            "supervisor_kind_info": supervisor_kind.info(m),
            "zagruzka_on": bool(m.zagruzka_on),
            "has_data": _manager_has_data(db, m.id),
            "bindings": sup_bindings,
            "profile_key": f"supervisor:{m.id}",
            "web": web_state(f"supervisor:{m.id}", sup_bindings),
            "photo_ver": photo_vers.get(f"supervisor:{m.id}"),
        })

    profiles = db.query(RoleProfile).order_by(RoleProfile.id).all()
    _mgrs = db.query(Manager).all()
    mgr_names = {m.id: m.name for m in _mgrs}
    mgr_shifts = {m.id: m.shift for m in _mgrs}
    admin_rows = db.query(Admin).all()
    admins_by_profile = {a.profile_id: a for a in admin_rows if a.profile_id}
    cell_rows = db.query(Cell).order_by(Cell.verifix_code).all()
    cells_by_leader: dict[int, list[str]] = {}
    for c in cell_rows:
        if c.leader_id:
            cells_by_leader.setdefault(c.leader_id, []).append(c.verifix_code)
    # A «Boshqaruvchi» pick still waiting for its opening is the leader's too —
    # the cells `_set_leader_cells` treats as held (`cell_register.held_cells`),
    # so a profile save round-trips it instead of silently withdrawing it.
    waiting_picks = cell_links.pending(db, [c.id for c in cell_rows])
    # …and the profile page says so: {leader: {code: the shift-day it lands}},
    # or a waiting pick reads as one already in force (2026-10-14, cell 8911).
    waiting_by_leader: dict[int, dict[str, str]] = {}
    for c in cell_rows:
        w = (waiting_picks.get(c.id) or {}).get("leader_id") or {}
        if w.get("value") and c.verifix_code not in cells_by_leader.get(w["value"], []):
            cells_by_leader.setdefault(w["value"], []).append(c.verifix_code)
            waiting_by_leader.setdefault(w["value"], {})[c.verifix_code] = w["from"]

    out = {"supervisors": supervisors, "top_managers": [], "shift_managers": [],
           "leaders": [], "admins": [], "guests": [], "idle_owners": []}
    for p in profiles:
        item = {"id": p.id, "name": p.name, "name_uz_cyrl": p.name_uz_cyrl,
                "name_ru": p.name_ru, "name_en": p.name_en}
        if p.role == "top-manager":
            item["bindings"] = [binding(r) for r in by_key.get(("top-manager", p.id), [])]
            # The plant this top-manager is pinned to, or null for every plant
            # (`factory_scope.PLANT_BOUND_ROLES`, 2026-11-26) — the «Zavod» picker.
            item["factory_id"] = p.factory_id
            out["top_managers"].append(item)
        elif p.role == "guest":
            item["bindings"] = [binding(r) for r in by_key.get(("guest", p.id), [])]
            out["guests"].append(item)
        elif p.role == "idle-owner":
            item["bindings"] = [binding(r) for r in by_key.get(("idle-owner", p.id), [])]
            out["idle_owners"].append(item)
        elif p.role == "shift-manager":
            item["shift"] = p.shift
            item["bindings"] = [binding(r) for r in by_key.get(("shift-manager", p.id), [])]
            out["shift_managers"].append(item)
        elif p.role == "leader":
            item["manager_id"] = p.manager_id
            item["supervisor"] = mgr_names.get(p.manager_id)
            item["cells"] = cells_by_leader.get(p.id, [])
            item["cells_waiting"] = waiting_by_leader.get(p.id, {})
            # A leader on Verifix, or filling a leader's place — and where that
            # answer came from (services/leader_kind.py).
            item["leader_kind"] = p.leader_kind
            item["leader_kind_info"] = leader_kind.out(p)
            # «Ishdan chiqdi»: the first day they no longer work here, else null.
            item["ended_on"] = p.ended_on.isoformat() if p.ended_on else None
            # The shift this leader's checklist runs on, when not the unit's
            # (services/leader_shift) — the switch under «Chek-list smenasi».
            item["checklist_shift"] = leader_shift.info(p, mgr_shifts.get(p.manager_id))
            item["bindings"] = [
                binding(r) for r in by_key.get(("leader", p.manager_id), [])
                if r.full_name == p.name
            ]
            out["leaders"].append(item)
        elif p.role == "admin":
            a = admins_by_profile.get(p.id)
            info = users.get(a.telegram_id, {}) if a else {}
            item["bindings"] = [{
                "role_ref": None, "telegram_id": a.telegram_id, "status": "approved",
                "user_name": info.get("full_name"), "username": info.get("username"),
                "tg_name": info.get("tg_name"), "dm_ok": info.get("dm_ok", True),
                "dm_error": info.get("dm_error"),
                "dm_failed_at": info.get("dm_failed_at"),
            }] if a else []
            # pending /adminreg requests for this profile
            item["bindings"] += [
                binding(r) for r in db.query(TelegramUserRole)
                .filter_by(role="admin", role_id=p.id, status="pending").all()
            ]
            out["admins"].append(item)

        item["profile_key"] = f"{p.role}:{p.id}"
        item["web"] = web_state(item["profile_key"], item.get("bindings", []))
        item["photo_ver"] = photo_vers.get(item["profile_key"])

    out["assigned_admin_count"] = sum(1 for a in admin_rows)
    # Full cell registry (unassigned rows included) for the admin cells tab.
    prof_names = {p.id: p.name for p in profiles}
    out["cells"] = [{
        "id": c.id, "verifix_code": c.verifix_code, "sap_code": c.sap_code,
        "wc_group": c.wc_group,
        "name_workshop_uz": c.name_workshop_uz,
        "name_workshop_uz_cyrl": c.name_workshop_uz_cyrl,
        "name_workshop_ru": c.name_workshop_ru,
        "name_workshop_en": c.name_workshop_en,
        "manager_id": c.manager_id, "supervisor": mgr_names.get(c.manager_id),
        "leader_id": c.leader_id, "leader": prof_names.get(c.leader_id),
        "owner_id": c.owner_id, "owner": prof_names.get(c.owner_id),
        # A picker leaves an archived cell out (`cell_archive`).
        "archived_at": c.archived_at.isoformat() if c.archived_at else None,
    } for c in cell_rows]
    return out


# ── Admin: create ─────────────────────────────────────────────────────────────

class CreateProfilePayload(BaseModel):
    role:       str
    name:       str
    # Per-language display names (columns on role_profiles; `name` = uz Latin)
    name_uz_cyrl: Optional[str] = None
    name_ru:      Optional[str] = None
    name_en:      Optional[str] = None
    shift:      Optional[int] = None        # shift-manager | supervisor
    manager_id: Optional[int] = None        # leader → supervisor unit
    cells:      Optional[list[str]] = None  # leader → owned cell codes (optional)
    verifix_id: Optional[int] = None        # supervisor → managers.id
    # supervisor → is the unit's загрузка calculated? A new unit starts OFF
    # unless the form says otherwise (models.Manager.zagruzka_on).
    zagruzka_on: Optional[bool] = None


@router.post("/admin")
def admin_create_profile(payload: CreateProfilePayload, db: Session = Depends(get_db),
                         caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    _deny_admin_profile(caller, payload.role)
    if payload.role == "admin":
        admin_guard.guard_make_admin(db, caller)
    role = payload.role
    name = (payload.name or "").strip()
    if role not in PROFILE_TYPES:
        raise HTTPException(status_code=400, detail="Invalid profile type")
    if not name:
        raise HTTPException(status_code=400, detail="Name is required")

    if role == "supervisor":
        if not payload.verifix_id or payload.verifix_id <= 0:
            raise HTTPException(status_code=400, detail="Verifix ID is required")
        if payload.shift not in (1, 2):
            raise HTTPException(status_code=400, detail="Shift must be 1 or 2")
        if db.query(Manager).filter_by(id=payload.verifix_id).first():
            raise HTTPException(status_code=409, detail="Verifix ID already in use")
        zon = bool(payload.zagruzka_on)
        db.add(Manager(id=payload.verifix_id, name=name, shift=payload.shift, archived=False,
                       zagruzka_on=zon))
        db.flush()
        web_auth.ensure_login(db, profile_key("supervisor", payload.verifix_id))
        db.commit()
        _links_changed()
        alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.created",
                        details=[("role", tv("role.supervisor")), ("name", name),
                                 ("shift", payload.shift),
                                 ("verifix_code", payload.verifix_id),
                                 ("zagruzka_on", zon)])
        action_log.enrich(
            target_kind="profile", target_id=profile_key("supervisor", payload.verifix_id),
            target_name=name, unit_id=payload.verifix_id, unit_name=name,
            details=[("role", "supervisor"), ("name", name),
                     ("shift", payload.shift),
                     ("verifix_code", payload.verifix_id),
                     ("zagruzka_on", zon)],
        )
        return {"ok": True, "id": payload.verifix_id}

    if role == "shift-manager":
        if payload.shift not in (1, 2):
            raise HTTPException(status_code=400, detail="Shift must be 1 or 2")
        # Registration resolves shift-managers by name — duplicates would be ambiguous.
        if db.query(RoleProfile).filter_by(role=role, name=name).first():
            raise HTTPException(status_code=409, detail="Profile with this name already exists")
        p = RoleProfile(role=role, name=name, shift=payload.shift)
    elif role == "leader":
        mgr = db.query(Manager).filter_by(id=payload.manager_id).first()
        if not mgr:
            raise HTTPException(status_code=400, detail="Supervisor unit not found")
        dup = db.query(RoleProfile).filter_by(role="leader", name=name,
                                              manager_id=payload.manager_id).first()
        if dup:
            raise HTTPException(status_code=409, detail="This leader already exists")
        p = RoleProfile(role=role, name=name, manager_id=payload.manager_id)
    elif role == "guest":
        # No duplicate check, and there must never be one: the 409 the other
        # roles raise exists because registration resolves THEM by name, while
        # a guest is resolved by id at every step (the picker sends the profile
        # id, the role row stores it). Two real people may share a name, and
        # refusing the second one would leave an admin unable to pre-create a
        # profile for somebody who exists. Same exemption `_rename_profile`
        # already makes.
        p = RoleProfile(role=role, name=name)
    else:  # top-manager | admin | idle-owner
        if db.query(RoleProfile).filter_by(role=role, name=name).first():
            raise HTTPException(status_code=409, detail="Profile with this name already exists")
        p = RoleProfile(role=role, name=name)

    _apply_name_columns(p, payload)
    db.add(p)
    db.flush()  # p.id must exist before cells and the login can point at it
    if role == "leader" and payload.cells:
        _set_leader_cells(db, p.id, payload.cells, by=caller.get("full_name"))
    web_auth.ensure_login(db, profile_key(role, p.id))
    db.commit()
    _links_changed()
    create_details = [("role", tv("role." + role)), ("name", name)]
    if role == "shift-manager":
        create_details.append(("shift", payload.shift))
    if role == "leader":
        create_details.append(("unit", unit_name(db, payload.manager_id)))
        if payload.cells:
            create_details.append(("cells", ", ".join(payload.cells)))
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.created",
                    details=create_details)
    log_details = [("role", role), ("name", name)]
    if role == "shift-manager":
        log_details.append(("shift", payload.shift))
    if role == "leader":
        log_details.append(("unit", unit_name(db, payload.manager_id)))
        if payload.cells:
            log_details.append(("cells", ", ".join(payload.cells)))
    action_log.enrich(
        target_kind="profile", target_id=profile_key(role, p.id), target_name=name,
        unit_id=payload.manager_id if role == "leader" else None,
        details=log_details,
    )
    return {"ok": True, "id": p.id}


# ── Admin: cells registry ─────────────────────────────────────────────────────
# Registered BEFORE the /admin/{ptype}/{pid} routes: the static "cells" segment
# must win over the ptype catch-all.

class CellPayload(BaseModel):
    verifix_code:          Optional[str] = None   # required on create
    sap_code:              Optional[str] = None   # "" clears; None = untouched
    # The work-centre GROUP letter (services/wc_group.py): "" clears, None =
    # untouched. Only meaningful beside a SAP code another cell of the unit shares.
    wc_group:              Optional[str] = None
    name_workshop_uz:      Optional[str] = None
    name_workshop_uz_cyrl: Optional[str] = None
    name_workshop_ru:      Optional[str] = None
    name_workshop_en:      Optional[str] = None
    manager_id:            Optional[int] = None   # supervisor unit; 0 = clear; None = untouched
    leader_id:             Optional[int] = None   # «Boshqaruvchi»; 0 = unassign; None = untouched
    # «Egasi» (cells.owner_id): 0 = clear, None = untouched — so a tab from
    # before the slot, which never sends it, leaves the owner as it stands.
    owner_id:              Optional[int] = None
    # «Zagruzkada hisoblanadi» (cells.in_load). None = untouched — and on CREATE
    # the cell takes its unit's own switch (`_unit_counts`), which is what a tab
    # from before this field, or the /profile inline create, gets.
    in_load:               Optional[bool] = None
    # «Jarayonlar» (cells.one_process): True = specialised for ONE process.
    # None = untouched; a create that names none starts «Ko'p jarayon».
    one_process:           Optional[bool] = None
    # «KPI hisoblanadi» (cells.kpi, 2026-11-16): False takes the cell out of
    # every leaders' KPI. None = untouched; only an ADMIN may change it.
    kpi:                   Optional[bool] = None
    # The BO'LIM the cell works in (cells.bolim_id, 2026-11-23): 0 = clear,
    # None = untouched — so a tab from before the field leaves it as it stands.
    bolim_id:              Optional[int] = None
    # Cells of the same unit and work centre that change brigadir WITH this one
    # («Birga ko'chirish», 2026-10-26): a team leaving together takes the
    # positions it shares along (`services/catalog_refusal.py`). Read only with
    # a brigadir change of an existing cell; every cell goes to the same unit.
    move_with:             Optional[list[int]] = None


_CELL_TEXT_COLS = ("sap_code", "name_workshop_uz", "name_workshop_uz_cyrl",
                   "name_workshop_ru", "name_workshop_en")

# Workshop-name columns as they appear in a capability-alert diff. Every one is
# nullable and each is edited on its own tab, so each is audited separately —
# Russian is the register's authoritative name (the language every other one
# falls back to on display), so it carries the plain "name" label while the
# optional translations get an explicit language tag.
_CELL_NAME_DIFF = {
    "name":      "name_workshop_ru",
    "name · UZ": "name_workshop_uz",
    "name · ЎЗ": "name_workshop_uz_cyrl",
    "name · EN": "name_workshop_en",
}


def _apply_cell_fields(db: Session, row: Cell, payload: CellPayload,
                       by: Optional[str] = None, dated: bool = False) -> dict:
    """Write the form onto the cell. Returns {field: "YYYY-MM-DD"} for every
    link change that was recorded DATED (`dated=True`, an existing cell): from
    2026-10-12 a cell's brigadir and «Boshqaruvchi» change at the unit's NEXT
    shift opening (`services/cell_links.py`), so no filed day moves. A new
    cell (`dated=False`) has no past to protect and takes the values at once."""
    # A cell's leader and «Zagruzkada hisoblanadi» decide who owes a checklist
    # (`services/leader_load.py`); drop the kept answer so the bot reads the
    # new state on the next press.
    from app.services import leader_load
    leader_load.forget()
    from app.services import cell_links, cell_register
    pending = cell_links.pending(db, [row.id]).get(row.id, {}) if (dated and row.id) else {}
    # A form from before 4.272 always sends `owner_id`; the current one never
    # does. Such a tab knows nothing of a change still WAITING, sends the
    # column's brigadir on every save, fills the brigadir from a picked leader
    # (a unit move ruling 3 forbids) and offers «Egasi», which is Verifix's
    # now. So from it: the column's brigadir is «untouched» (never a
    # withdrawal), and a leader or owner pick is refused with «reload» rather
    # than half-applied behind a 200.
    old_form = dated and payload.owner_id is not None
    if old_form:
        def _moved(field: str, value) -> bool:
            if field in pending and value == pending[field]["value"]:
                return False
            return value != getattr(row, field)
        if ((payload.leader_id is not None and _moved("leader_id", payload.leader_id or None))
                or _moved("owner_id", payload.owner_id or None)):
            raise HTTPException(status_code=409, detail=(
                "Bu oyna platformaning eski versiyasida ochilgan — sahifani "
                "yangilang va qaytadan saqlang."))
    # The RU name of a cell tied to Verifix IS Verifix's while the live sync is
    # on (2026-10-19, `verifix_sync.name_locked`): the form shows it read-only
    # and it is not written from here — taken behind a 200, the next pass would
    # quietly put Verifix's back. The translations stay a person's to type.
    from app.services import verifix_sync
    ru_locked = dated and verifix_sync.name_locked(row, verifix_sync.mode(db) == "on")
    # The code and letter a brigadir change already waiting was judged by — a
    # save that changes either judges it again (below).
    placed_before = (norm_code(row.sap_code), row.wc_group or None)
    for col in _CELL_TEXT_COLS:
        if ru_locked and col == "name_workshop_ru":
            continue
        val = getattr(payload, col)
        if val is not None:
            val = val.strip() or None
            # The SAP code is a CODE and is stored in Latin letters
            # (services/latin_code.py): a Cyrillic В typed here looks right and
            # matches no work centre. The workshop names are text, kept as typed.
            setattr(row, col, latin_code(val) if col == "sap_code" else val)
    pend: dict = {}

    def unchanged(field: str, value) -> bool:
        # The brigadir: with a change waiting, only the waiting value is
        # «untouched» — sending the value in force now WITHDRAWS the change
        # (the form sends it only when the pick moved). The «Boshqaruvchi»: an
        # older form sends it on every save, so a value equal to what stands now
        # or to the waiting pick is «untouched» (a pick is withdrawn on its own
        # door, PUT …/manager).
        if field in pending:
            if value == pending[field]["value"]:
                return True
            return ((field != "manager_id" or old_form)
                    and value == getattr(row, field))
        return value == getattr(row, field)

    def team(ids, new) -> list:
        """The cells of `move_with`. Each must stand in this cell's unit at its
        work centre, and the save must change an existing cell's brigadir —
        anything else is refused (400) rather than half-applied behind a 200."""
        ids = sorted({int(i) for i in (ids or []) if i and int(i) != row.id})
        if not ids:
            return []
        code = norm_code(row.sap_code)
        if not row.id or new == row.manager_id or row.manager_id is None or not code:
            raise HTTPException(status_code=400, detail={
                "code": "move_with_invalid", "params": {"ids": ids},
                "message": "Cells move together only with a supervisor change of an existing "
                           "cell that has a unit and a SAP code."})
        found = {c.id: c for c in db.query(Cell).filter(Cell.id.in_(ids)).all()}
        bad = [i for i in ids if i not in found or found[i].manager_id != row.manager_id
               or norm_code(found[i].sap_code) != code]
        if bad:
            raise HTTPException(status_code=400, detail={
                "code": "move_with_invalid", "params": {"ids": bad},
                "message": "Cells " + ", ".join(found[i].verifix_code if i in found else f"#{i}"
                                                for i in bad)
                           + f" are not in this cell's unit at work centre {code}."})
        return [found[i] for i in ids]

    def put_letter() -> None:
        if payload.wc_group is not None:
            try:
                row.wc_group = wc_group.norm_group(payload.wc_group)
            except wc_group.InvalidGroup:
                raise HTTPException(status_code=400,
                                    detail="A group is one Latin letter A–Z (or blank for none).")

    # The letter BEFORE the brigadir: a move is judged by the letter this save
    # leaves on the cell (`catalog_refusal` — lettering the cell and moving it
    # is one save on the form); applied after, the move read the old one. A
    # save that CLEARS the brigadir is the exception: a cell with no unit
    # carries no letter (the form sends none), and what it owns in the unit it
    # leaves is read by the letter it carries there — cleared first, its own
    # lettered positions would read as orphans «shared» with the cells staying.
    clears_unit = payload.manager_id is not None and not payload.manager_id
    if not clears_unit:
        put_letter()
    leaving = None               # the team of `move_with`, for every check below
    # Supervisor unit: 0 clears, a positive id must be a real managers row.
    if payload.manager_id is not None:
        new = payload.manager_id or None
        if new and not db.query(Manager).filter_by(id=new).first():
            raise HTTPException(status_code=400, detail="Supervisor unit not found")
        if not dated:
            team(payload.move_with, new)     # a new cell has no team
            row.manager_id = new
        else:
            mates = team(payload.move_with, new)
            leaving = {**{m.id: new for m in mates}, row.id: new} if mates else None
            try:
                # The team first, then this cell — every check reads the same
                # `leaving`, so none of them counts another as staying.
                for m in mates:
                    was = m.manager_id
                    ev_m = cell_register.set_unit(db, m, new, src="manual", by=by, leaving=leaving)
                    if ev_m is not None:
                        # Named to the admins' grant alert and the Jurnal beside
                        # this cell's own change (`admin_update_cell`).
                        pend.setdefault("move_with", []).append(
                            (m.verifix_code, was, new, ev_m.effective_from.isoformat()))
                if not unchanged("manager_id", new):
                    ev = cell_register.set_unit(db, row, new, src="manual", by=by, leaving=leaving)
                    if ev is not None:
                        pend["manager_id"] = ev.effective_from.isoformat()
            except cell_register.Refused as exc:
                raise HTTPException(status_code=exc.status, detail=exc.detail())
            if mates:
                action_log.enrich(details=[("move_with", ", ".join(m.verifix_code for m in mates))])
    elif payload.move_with:
        team(payload.move_with, row.manager_id)              # refused: no move
    if clears_unit:
        put_letter()
    # «Boshqaruvchi». A pick NEVER moves the cell to the leader's unit (the
    # operator's ruling 3, 2026-10-12) — it carried the unit until then.
    if payload.leader_id is not None:
        new = payload.leader_id or None
        if new and not db.query(RoleProfile).filter_by(id=new, role="leader").first():
            raise HTTPException(status_code=400, detail="Leader profile not found")
        if not dated:
            row.leader_id = new
        elif not unchanged("leader_id", new):
            ev = cell_register.set_manager(db, row, new, src="manual", by=by, mark=True)
            if ev is not None:
                pend["leader_id"] = ev.effective_from.isoformat()
    # `owner_id` is IGNORED: «Egasi» is the Verifix seat and nothing else from
    # 2026-10-12 (ruling 3 — the manual owner is retired; the person's choice
    # lives on the «Boshqaruvchi»). A tab from before still sends it.
    # A brigadir change already WAITING was judged by the code and letter the
    # cell had when it was asked; a save that changes either — and records no
    # new change — is judged again, or un-lettering the cell behind a recorded
    # move would leave its positions shared when it lands. The team sent along
    # in this save («Birga ko'chirish» on such a refusal) leaves with it.
    if (dated and "manager_id" in pending and "manager_id" not in pend
            and (norm_code(row.sap_code), row.wc_group or None) != placed_before):
        still = cell_links.pending(db, [row.id]).get(row.id, {}).get("manager_id")
        if still is not None:
            from datetime import date as _date
            from app.services import catalog_refusal
            bad = catalog_refusal.shared_positions(db, row, still["value"],
                                                   day=_date.fromisoformat(still["from"]),
                                                   leaving=leaving)
            if bad is not None:
                raise HTTPException(status_code=bad.status, detail=bad.detail())
    if payload.in_load is not None:
        row.in_load = bool(payload.in_load)
    if payload.one_process is not None:
        # Read by task 3's AI text alone (services/one_process): nothing to
        # forget, no figure moves — the next proof reviewed reads it.
        row.one_process = bool(payload.one_process)
    if payload.kpi is not None:
        row.kpi = bool(payload.kpi)
    if payload.bolim_id is not None:
        if payload.bolim_id and not db.query(Bolim.id).filter_by(id=payload.bolim_id).first():
            raise HTTPException(status_code=400, detail="Bo'lim not found")
        row.bolim_id = payload.bolim_id or None
    return pend


def _unit_counts(db: Session, manager_id: Optional[int]) -> bool:
    """Does this unit's загрузка count (`managers.zagruzka_on`, not archived)?
    What a NEW cell's «Zagruzkada hisoblanadi» starts as when the form names no
    value of its own — a cell with no brigadir starts out of it."""
    if not manager_id:
        return False
    m = db.query(Manager).filter_by(id=manager_id).first()
    return bool(m and m.zagruzka_on and not m.archived)


def _placement(row: Cell) -> tuple:
    """What the register rule is ABOUT: the unit, the normalised SAP code and
    the letter. Nothing else a form writes can put a cell in breach."""
    return (row.manager_id, norm_code(row.sap_code), row.wc_group or None)


def _check_cell_group(db: Session, row: Cell, before: Optional[tuple] = None,
                      payload: Optional[CellPayload] = None) -> None:
    """Refuse a register write that would break the group rule. Called AFTER
    every field is applied — a leader pick moves the unit, so the destination is
    only known then.

    An update whose placement did not move is not checked: it adds no breach,
    and an unlettered sibling left behind by a leader's unit move (reported by
    the boot self-check) must not make every unrelated edit of its neighbours —
    a workshop name, a leader swap inside the unit — impossible.

    A body with NO `wc_group` key is a /cells form still open on 4.106, which has
    no letter field — so it is never refused over a letter it cannot see or
    change. A write of that kind that leaves the cell without a SAP code or
    without a unit drops the letter (a letter needs both, which is exactly what
    wc_group_needs_sap / _needs_unit refused), and one that moves the cell to
    another unit — directly or through a leader pick — settles the letter the way
    a cascade does (`wc_group.settle_moved`) instead of refusing the move. Each
    dropped letter is logged as `group_cleared`. A body that DOES send `wc_group`
    chose its letter and keeps the structured refusal below."""
    if before is not None and before == _placement(row):
        return
    if payload is not None and payload.wc_group is None:
        cleared: list[str] = []
        if row.wc_group and (row.manager_id is None or not norm_code(row.sap_code)):
            cleared.append(f"{row.verifix_code} {row.wc_group}")
            row.wc_group = None
        moved_unit = before is not None and before[0] != row.manager_id
        if moved_unit and row.manager_id is not None:
            cleared += wc_group.settle_moved(db, [row], row.manager_id)
        if cleared:
            action_log.enrich(details=[("group_cleared", c) for c in cleared])
        if moved_unit:
            # A cascade's rule, not the form's: an unlettered cell dragged beside
            # lettered ones is left for startup.report_wc_groups to name.
            return
    err = wc_group.check_cell_detail(db, cell_id=row.id, manager_id=row.manager_id,
                                     sap_code=row.sap_code, group=row.wc_group or None)
    if err:
        # The STRUCTURED refusal ({code, params, message}), so the cell forms can
        # say it in the admin's language. utils/api.js flattens a dict detail to
        # its `message` — the English sentence — and keeps the dict as
        # `detail_raw`, so a client that knows no kind still reads the reason.
        raise HTTPException(status_code=400, detail=err)


def _owner_meta_out(meta: Optional[dict]) -> dict:
    """Who set a cell's «Egasi» and, where Verifix did, what Verifix said —
    the `cells.owner_meta` blob trimmed to what /cells/:id prints. `src` is
    "verifix" (the one-shot pass) or "manual" (a person on the cell form)."""
    m = meta or {}
    vfx = m.get("vfx") or {}
    return {
        "src": m.get("src"), "at": m.get("at"), "by": m.get("by"),
        "vfx_name": vfx.get("name"), "vfx_job": vfx.get("job"),
    }


def _cells_viewer_unit(db: Session, caller: dict) -> tuple[bool, Optional[int]]:
    """Is the /cells register NARROWED for this caller, and to which unit?

    A supervisor who opens the page through the ROLE matrix reads their OWN
    unit's cells and nothing else (2026-09-14, the operator's directive) — and
    only reads them: every write below is CAP_CELLS_MANAGE. ``role_id`` is the
    unit, as on every supervisor payload (``factory_scope.viewer_factory_id``).

    Two PERSONAL grants widen it back to the whole register, both deliberate:
    the edit grant (whoever manages the register needs all of it — the form's
    unit and leader pickers and the group rule are plant-wide) and a
    ``page.view.cells`` grant, stored at "all" because "cells" is not in
    ``SCOPED_PAGES``. Every other role reads the whole register it always read.
    A supervisor payload carrying no unit is narrowed to NOTHING — an empty
    register, never the whole plant.
    """
    if caller.get("role") != "supervisor":
        return False, None
    held = caller_caps(db, caller)
    if (CAP_CELLS_MANAGE in held or held.get(page_cap("cells")) == "all"
            or page_admin(db, caller, "cells")):
        return False, None
    try:
        return True, int(caller.get("role_id"))
    except (TypeError, ValueError):
        return True, None


@router.get("/admin/cells")
def admin_list_cells(db: Session = Depends(get_db),
                     caller: dict = Depends(require_page("cells"))):
    """The /cells page's read half. Gated by PAGE access, not by the
    cells-manage capability: anyone who may SEE the page (``page.view.cells``,
    the ``admin.cells.manage`` edit grant which implies it, a role ticked for
    "cells" on the Access matrix, or a real admin) must be able to load the
    register they are allowed to look at. Every write stays on the
    POST/PUT/DELETE endpoints below, each guarded by CAP_CELLS_MANAGE.

    Deliberately lighter than /admin/list: only the cells plus the supervisor
    and leader option lists the table and edit modal need — never the full
    profile roster or the Telegram bindings that endpoint exposes. Registered
    before the /admin/{ptype}/{pid} routes so the static "cells" segment wins
    (Starlette matches in registration order).

    A supervisor reads it narrowed to their own unit (``_cells_viewer_unit``):
    that unit's cells, that unit as the only supervisor option, and its leaders
    plus any leader named on its cells, so the leader filter offers only people
    who can match a row. ``scope`` names the unit for the page's inert chip and
    is null whenever the register is whole."""
    narrowed, unit_id = _cells_viewer_unit(db, caller)
    managers = db.query(Manager).order_by(Manager.id).all()
    mgr_names = {m.id: m.name for m in managers}
    leader_profiles = (db.query(RoleProfile)
                       .filter(RoleProfile.role == "leader")
                       .order_by(RoleProfile.id).all())
    prof_names = {p.id: p.name for p in leader_profiles}
    prof_units = {p.id: p.manager_id for p in leader_profiles}
    plant = factory_scope.viewer_unit_ids(db, caller)
    if plant is not None:
        # A top-manager pinned to one plant reads that plant's cells (2026-11-26).
        cell_rows = (db.query(Cell).filter(Cell.manager_id.in_(plant or [factory_scope.NO_UNIT]))
                     .order_by(Cell.verifix_code).all())
    elif not narrowed:
        cell_rows = db.query(Cell).order_by(Cell.verifix_code).all()
    elif unit_id is None:
        cell_rows = []
    else:
        # The unit's cells, and those a dated change brings into it (they
        # join at the next shift opening — `cell_links`).
        from app.models import CellLinkEvent
        joining = [cid for (cid,) in db.query(CellLinkEvent.cell_id).filter(
            CellLinkEvent.field == "manager_id", CellLinkEvent.value == unit_id,
            CellLinkEvent.applied_at.is_(None)).all()]
        cond = Cell.manager_id == unit_id
        if joining:
            from sqlalchemy import or_ as _or
            cond = _or(cond, Cell.id.in_(joining))
        cell_rows = db.query(Cell).filter(cond).order_by(Cell.verifix_code).all()
    waiting = cell_links.pending(db, [c.id for c in cell_rows])
    modes = cell_links.manager_mode(db, [c.id for c in cell_rows])
    pick_all = _may_pick_all(db, caller)
    from app.services import verifix_sync
    names_on = verifix_sync.mode(db) == "on"
    try:
        own_unit = (int(caller.get("role_id")) if caller.get("role") == "supervisor"
                    and caller.get("role_id") is not None else None)
    except (TypeError, ValueError):
        own_unit = None
    if narrowed:
        named = {c.leader_id for c in cell_rows} | {c.owner_id for c in cell_rows} | {
            (w.get("leader_id") or {}).get("value") for w in waiting.values()}
        managers = [m for m in managers if m.id == unit_id]
        leader_profiles = [p for p in leader_profiles
                           if (unit_id is not None and p.manager_id == unit_id)
                           or p.id in named]
    return {
        "scope": ({"unit_id": unit_id, "unit": mgr_names.get(unit_id)}
                  if narrowed else None),
        "supervisors": [
            {"id": m.id, "name": m.name, "shift": m.shift, "archived": bool(m.archived),
             # What a new cell of this unit starts as (the cell form's default).
             "zagruzka_on": bool(m.zagruzka_on)}
            for m in managers
        ],
        "leaders": [
            {"id": p.id, "name": p.name, "manager_id": p.manager_id}
            for p in leader_profiles
        ],
        "cells": [{
            "id": c.id, "verifix_code": c.verifix_code, "sap_code": c.sap_code,
            "wc_group": c.wc_group,
            "name_workshop_uz": c.name_workshop_uz,
            "name_workshop_uz_cyrl": c.name_workshop_uz_cyrl,
            "name_workshop_ru": c.name_workshop_ru,
            "name_workshop_en": c.name_workshop_en,
            "manager_id": c.manager_id, "supervisor": mgr_names.get(c.manager_id),
            "leader_id": c.leader_id, "leader": prof_names.get(c.leader_id),
            # «Egasi», and the unit the owner's PROFILE stands in — which may be
            # another brigadir's, or none (the operator's 2026-10-08 rulings).
            "owner_id": c.owner_id, "owner": prof_names.get(c.owner_id),
            "owner_unit_id": prof_units.get(c.owner_id),
            "owner_unit": mgr_names.get(prof_units.get(c.owner_id)),
            "in_load": bool(c.in_load),
            "one_process": bool(c.one_process),
            "kpi": c.kpi is not False,
            "bolim_id": c.bolim_id,
            "archived_at": c.archived_at.isoformat() if c.archived_at else None,
            "archived_by": c.archived_by,
            # The Verifix live sync (2026-10-12): tied to a Verifix subdivision,
            # who decides the «Boshqaruvchi» (the seat / a person), the changes
            # recorded and not yet in force ({field: {value, name, from}}).
            "vfx_tied": bool(c.vfx_division_id),
            # The RU name is Verifix's and the form shows it read-only.
            "name_from_verifix": verifix_sync.name_locked(c, names_on),
            "manager_mode": modes.get(c.id) or "verifix",
            "pending": {f: {"value": w.get("value"), "from": w.get("from"),
                            "name": (mgr_names.get(w.get("value")) if f == "manager_id"
                                     else prof_names.get(w.get("value")))}
                        for f, w in (waiting.get(c.id) or {}).items()},
            # Whether this viewer may pick THIS cell's «Boshqaruvchi» — the
            # rule `_may_pick_manager` applies on the endpoint, per row.
            "can_pick": pick_all or (own_unit is not None and c.archived_at is None
                                     and ((waiting.get(c.id) or {}).get("manager_id") or {})
                                     .get("value", c.manager_id) == own_unit),
        } for c in cell_rows],
        # Whether this viewer may pick a «Boshqaruvchi» anywhere on the page.
        "can_pick_manager": pick_all or own_unit is not None,
        # The bo'lims (2026-11-23) — the register's column, filter and form.
        "bolims": _bolims_list(db),
    }


# ── Bo'lims: the rooms the teams work in (2026-11-23, services/bolims.py) ─────
#
# Read with the page, written with the cells-manage power — the same split as
# the cells themselves. Deleting a bo'lim un-places its cells (ON DELETE SET
# NULL) and deletes nothing else.

def _bolims_list(db: Session) -> list:
    from sqlalchemy import func as _f
    from app.services import bolims as _bolims
    counts = dict(db.query(Cell.bolim_id, _f.count(Cell.id))
                  .filter(Cell.bolim_id.isnot(None), Cell.archived_at.is_(None))
                  .group_by(Cell.bolim_id).all())
    rows = db.query(Bolim).order_by(Bolim.block, Bolim.floor.desc(), Bolim.name_ru, Bolim.id).all()
    return [_bolims.bolim_out(b, counts.get(b.id, 0)) for b in rows]


def _bolim_label(db: Session, bid: Optional[int]) -> Optional[str]:
    if not bid:
        return None
    b = db.query(Bolim).filter_by(id=bid).first()
    if not b:
        return None
    where = " · ".join(x for x in (b.block and f"{b.block}", b.floor is not None and f"{b.floor}") if x)
    return f"{b.name_ru or b.name_uz or b.name_en or b.id}{f' ({where})' if where else ''}"


class BolimPayload(BaseModel):
    name_uz:      Optional[str] = None
    name_uz_cyrl: Optional[str] = None
    name_ru:      Optional[str] = None
    name_en:      Optional[str] = None
    code:         Optional[str] = None
    block:        Optional[str] = None
    floor:        Optional[int] = None


def _apply_bolim(row: Bolim, p: BolimPayload) -> None:
    for f in ("name_uz", "name_uz_cyrl", "name_ru", "name_en", "code"):
        v = getattr(p, f)
        if v is not None:
            setattr(row, f, " ".join(v.split()) or None)
    if p.block is not None:
        row.block = latin_code(" ".join(p.block.split())).upper() or None
    row.floor = p.floor
    if not any((row.name_uz, row.name_uz_cyrl, row.name_ru, row.name_en)):
        raise HTTPException(status_code=400, detail="A bo'lim needs a name")
    if row.floor is not None and not -5 <= row.floor <= 30:
        raise HTTPException(status_code=400, detail="Floor out of range")


@router.get("/admin/bolims")
def admin_list_bolims(db: Session = Depends(get_db),
                      caller: dict = Depends(require_page("cells"))):
    return {"bolims": _bolims_list(db)}


@router.post("/admin/bolims")
def admin_create_bolim(payload: BolimPayload, db: Session = Depends(get_db),
                       caller: dict = Depends(require_cap(CAP_CELLS_MANAGE, page_admin_cap("cells")))):
    row = Bolim()
    _apply_bolim(row, payload)
    db.add(row)
    db.commit()
    action_log.enrich(target_kind="bolim", target_id=row.id, target_name=row.name_ru or row.name_uz,
                      details=[("block", row.block), ("floor", row.floor)])
    return {"ok": True, "id": row.id}


@router.put("/admin/bolims/{bid}")
def admin_update_bolim(bid: int, payload: BolimPayload, db: Session = Depends(get_db),
                       caller: dict = Depends(require_cap(CAP_CELLS_MANAGE, page_admin_cap("cells")))):
    row = db.query(Bolim).filter_by(id=bid).first()
    if not row:
        raise HTTPException(status_code=404, detail="Bo'lim not found")
    old = _bolim_label(db, bid)
    _apply_bolim(row, payload)
    db.commit()
    new = _bolim_label(db, bid)
    action_log.enrich(target_kind="bolim", target_id=bid, target_name=row.name_ru or row.name_uz,
                      changes=[("bolim", old, new)] if old != new else [])
    return {"ok": True, "id": bid}


@router.delete("/admin/bolims/{bid}")
def admin_delete_bolim(bid: int, db: Session = Depends(get_db),
                       caller: dict = Depends(require_cap(CAP_CELLS_MANAGE, page_admin_cap("cells")))):
    row = db.query(Bolim).filter_by(id=bid).first()
    if not row:
        raise HTTPException(status_code=404, detail="Bo'lim not found")
    label = _bolim_label(db, bid)
    freed = db.query(Cell).filter(Cell.bolim_id == bid).update({Cell.bolim_id: None},
                                                                 synchronize_session=False)
    db.delete(row)
    db.commit()
    action_log.enrich(target_kind="bolim", target_id=bid, target_name=label,
                      details=[("cells", freed)])
    return {"ok": True, "freed": freed}


# ── /cells register → formatted Excel report ──────────────────────────────────
# The page ships what it is SHOWING (filtered + sorted, names already resolved
# to the viewer's language and transliterated by tl()), so the workbook mirrors
# the screen exactly instead of re-deriving a second, subtly different register.
# Unassigned slots arrive as "" and the placeholder label is applied here, so
# "no brigadir" stays visually distinct from a real name in the sheet.

_XLSX_TASHKENT = timezone(timedelta(hours=5))

# Report chrome, per language. Deliberately a small closed set: the workbook is
# a document, not a UI, so it needs only its own labels.
_CELLS_XLSX_T = {
    "uz": {
        "sheet": "Yacheykalar", "sum_sheet": "Umumiy",
        "title": "YACHEYKALAR REYESTRI", "sum_title": "BRIGADIRLAR BO'YICHA UMUMIY",
        "generated": "Shakllantirildi", "records": "Yozuvlar",
        "shown_of": "{n} ta ko'rsatilgan ({total} tadan)",
        "num": "№", "verifix": "Verifix kod", "sap": "SAP kod", "group": "Guruh",
        "workshop": "Sex nomi", "brigadir": "Brigadir", "leader": "Boshqaruvchi", "owner": "Egasi",
        "no_brigadir": "Brigadir yo'q", "unassigned": "Biriktirilmagan",
        "cells_cnt": "Yacheykalar", "with_leader": "Lider bilan",
        "without_leader": "Lidersiz", "coverage": "Qamrov", "total": "JAMI",
        "load": "Zagruzka", "load_on": "Hisoblanadi", "load_off": "Hisoblanmaydi",
        "proc": "Jarayonlar", "proc_one": "Bitta jarayon", "proc_many": "Ko'p jarayon",
    },
    "uz_cyrl": {
        "sheet": "Ячейкалар", "sum_sheet": "Умумий",
        "title": "ЯЧЕЙКАЛАР РЕЕСТРИ", "sum_title": "БРИГАДИРЛАР БЎЙИЧА УМУМИЙ",
        "generated": "Шакллантирилди", "records": "Ёзувлар",
        "shown_of": "{n} та кўрсатилган ({total} тадан)",
        "num": "№", "verifix": "Verifix код", "sap": "SAP код", "group": "Гуруҳ",
        "workshop": "Сех номи", "brigadir": "Бригадир", "leader": "Бошқарувчи", "owner": "Эгаси",
        "no_brigadir": "Бригадир йўқ", "unassigned": "Бириктирилмаган",
        "cells_cnt": "Ячейкалар", "with_leader": "Лидер билан",
        "without_leader": "Лидерсиз", "coverage": "Қамров", "total": "ЖАМИ",
        "load": "Загрузка", "load_on": "Ҳисобланади", "load_off": "Ҳисобланмайди",
        "proc": "Жараёнлар", "proc_one": "Битта жараён", "proc_many": "Кўп жараён",
    },
    "ru": {
        "sheet": "Ячейки", "sum_sheet": "Сводка",
        "title": "РЕЕСТР ЯЧЕЕК", "sum_title": "СВОДКА ПО БРИГАДИРАМ",
        "generated": "Сформировано", "records": "Записей",
        "shown_of": "показано {n} из {total}",
        "num": "№", "verifix": "Verifix код", "sap": "SAP код", "group": "Группа",
        "workshop": "Название цеха", "brigadir": "Бригадир", "leader": "Управляющий", "owner": "Владелец",
        "no_brigadir": "Бригадир не назначен", "unassigned": "Не закреплена",
        "cells_cnt": "Ячеек", "with_leader": "С лидером",
        "without_leader": "Без лидера", "coverage": "Покрытие", "total": "ИТОГО",
        "load": "Загрузка", "load_on": "Считается", "load_off": "Не считается",
        "proc": "Процессы", "proc_one": "Один процесс", "proc_many": "Несколько процессов",
    },
    "en": {
        "sheet": "Cells", "sum_sheet": "Summary",
        "title": "CELLS REGISTER", "sum_title": "SUMMARY BY BRIGADIR",
        "generated": "Generated", "records": "Records",
        "shown_of": "{n} of {total} shown",
        "num": "#", "verifix": "Verifix code", "sap": "SAP code", "group": "Group",
        "workshop": "Workshop", "brigadir": "Brigadir", "leader": "Manager", "owner": "Owner",
        "no_brigadir": "No brigadir", "unassigned": "Unassigned",
        "cells_cnt": "Cells", "with_leader": "With leader",
        "without_leader": "No leader", "coverage": "Coverage", "total": "TOTAL",
        "load": "Load", "load_on": "Counted", "load_off": "Not counted",
        "proc": "Processes", "proc_one": "One process", "proc_many": "Several processes",
    },
}

_XLSX_GOLD    = "C8973F"   # brand — title bands + header rows
_XLSX_ZEBRA   = "FAF9F7"   # even-row shading
_XLSX_RULE    = "E5E7EB"   # hairline grid
_XLSX_SUBBAND = "F5F2EC"   # subtitle strip under the title
_XLSX_MUTED   = "9CA3AF"   # placeholder text ("—", "not assigned")


class CellsExportRow(BaseModel):
    """One register row, as the screen shows it. The workbook mirrors /cells,
    which shows the cell's name beside its code from 2026-10-19 (the operator's
    call — Verifix's name, kept in step by the live sync)."""
    verifix_code: str = ""
    sap_code:     str = ""
    wc_group:     str = ""   # the work-centre group letter; "" = none
    # The name in the viewer's language. None = a bundle from 2026-08-29 to
    # 2026-10-19, which sent none and showed none: printed «—».
    workshop:     Optional[str] = None
    supervisor:   str = ""   # "" = unassigned; the label is applied here
    leader:       str = ""   # «Boshqaruvchi»; "" = unassigned
    # «Egasi». None = a bundle from before the slot, printed «—»; "" = none.
    owner:        Optional[str] = None
    # «Zagruzkada hisoblanadi». None = a bundle from before the column, printed «—».
    in_load:      Optional[bool] = None
    # «Jarayonlar»: True = one process. None = a bundle from before the column.
    one_process:  Optional[bool] = None


class CellsExportBody(BaseModel):
    lang:  str = "ru"
    rows:  list[CellsExportRow] = []
    total: Optional[int] = None   # register size BEFORE filtering, for the subtitle


@router.post("/admin/cells/export.xlsx")
def admin_export_cells(request: Request, body: CellsExportBody, db: Session = Depends(get_db),
                       caller: dict = Depends(require_page("cells"))):
    """Send the cells register to the caller's Telegram chat as a formatted
    workbook. Read-only, so it rides PAGE access like the list endpoint — a
    view-only grantee may export exactly the register they can already read."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.properties import PageSetupProperties

    L = _CELLS_XLSX_T.get(body.lang) or _CELLS_XLSX_T["ru"]
    rows = body.rows
    total = body.total if body.total is not None else len(rows)
    now = datetime.now(_XLSX_TASHKENT)

    hair = Side(style="thin", color=_XLSX_RULE)
    grid = Border(left=hair, right=hair, top=hair, bottom=hair)
    gold_fill = PatternFill("solid", fgColor=_XLSX_GOLD)
    zebra = PatternFill("solid", fgColor=_XLSX_ZEBRA)
    head_font = Font(bold=True, color="FFFFFF", size=10)
    muted = Font(color=_XLSX_MUTED, italic=True, size=10)
    body_font = Font(size=10, color="1F2937")
    center = Alignment(horizontal="center", vertical="center")
    left_mid = Alignment(horizontal="left", vertical="center")

    def band(ws, span: str, text: str, *, height: int, fill: str,
             font: Font, align=None):
        """Merged full-width strip — the title/subtitle chrome both sheets share."""
        ws.merge_cells(span)
        c = ws[span.split(":")[0]]
        c.value = text
        c.fill = PatternFill("solid", fgColor=fill)
        c.font = font
        c.alignment = align or Alignment(horizontal="left", vertical="center", indent=1)
        ws.row_dimensions[c.row].height = height

    def finish(ws, *, landscape: bool):
        """Report finish: no gridlines, gold tab, fit-to-width printing."""
        ws.sheet_view.showGridLines = False
        ws.sheet_properties.tabColor = _XLSX_GOLD
        ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
        ws.page_setup.orientation = "landscape" if landscape else "portrait"
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0
        ws.print_options.horizontalCentered = True

    # ── Sheet 1: the register ────────────────────────────────────────────────
    wb = Workbook()
    ws = wb.active
    ws.title = L["sheet"]

    # The screen's order: the code and its name, then brigadir, who RUNS the
    # cell and who OWNS it.
    headers = [L["num"], L["verifix"], L["workshop"], L["sap"], L["group"], L["brigadir"],
               L["leader"], L["owner"], L["load"], L["proc"]]
    ncols = len(headers)
    last_col = get_column_letter(ncols)

    band(ws, f"A1:{last_col}1", L["title"], height=32, fill=_XLSX_GOLD,
         font=Font(bold=True, color="FFFFFF", size=14))
    subtitle = f"{L['generated']}: {now.strftime('%d.%m.%Y %H:%M')}   ·   {L['records']}: {len(rows)}"
    if len(rows) != total:
        subtitle += f"   ·   {L['shown_of'].format(n=len(rows), total=total)}"
    band(ws, f"A2:{last_col}2", subtitle, height=20, fill=_XLSX_SUBBAND,
         font=Font(size=9, color="6B7280"))
    ws.row_dimensions[3].height = 6          # breathing room, not an empty row

    HEAD_ROW = 4
    for i, h in enumerate(headers, 1):
        c = ws.cell(HEAD_ROW, i, h)
        c.fill, c.font, c.border = gold_fill, head_font, grid
        c.alignment = center
    ws.row_dimensions[HEAD_ROW].height = 26

    for n, r in enumerate(rows, 1):
        y = HEAD_ROW + n
        ws.cell(y, 1, n).alignment = center
        ws.cell(y, 2, r.verifix_code or "—").font = Font(bold=True, size=10, color="111827")
        ws.cell(y, 2).alignment = center
        ws.cell(y, 3, r.workshop or "—")
        ws.cell(y, 4, r.sap_code or "—").alignment = center
        # The group sits right after the code it qualifies (services/wc_group.py).
        ws.cell(y, 5, r.wc_group or "—").alignment = center
        ws.cell(y, 6, r.supervisor or L["no_brigadir"])
        ws.cell(y, 7, r.leader or L["unassigned"])
        ws.cell(y, 8, "—" if r.owner is None else (r.owner or L["unassigned"]))
        ws.cell(y, 9, "—" if r.in_load is None else L["load_on" if r.in_load else "load_off"])
        ws.cell(y, 10, "—" if r.one_process is None
                else L["proc_one" if r.one_process else "proc_many"])
        for i in range(1, ncols + 1):
            c = ws.cell(y, i)
            c.border = grid
            if i in (1, 4, 5):
                c.font = Font(size=10, color="6B7280")
            elif i == 3 or i >= 6:
                c.alignment = left_mid
                c.font = body_font
            if n % 2 == 0:
                c.fill = zebra
        # Placeholders read as absent data, never as a value.
        if not r.workshop:
            ws.cell(y, 3).font = muted
        if not r.sap_code:
            ws.cell(y, 4).font = muted
        if not r.wc_group:
            ws.cell(y, 5).font = muted
        if not r.supervisor:
            ws.cell(y, 6).font = muted
        if not r.leader:
            ws.cell(y, 7).font = muted
        if not r.owner:
            ws.cell(y, 8).font = muted
        ws.cell(y, 9).alignment = center
        if r.in_load is None:
            ws.cell(y, 9).font = muted
        ws.cell(y, 10).alignment = center
        if r.one_process is None:
            ws.cell(y, 10).font = muted

    for col, width in zip("ABCDEFGHIJ", (5, 14, 34, 13, 9, 30, 34, 34, 16, 20)):
        ws.column_dimensions[col].width = width
    if rows:
        ws.auto_filter.ref = f"A{HEAD_ROW}:{last_col}{HEAD_ROW + len(rows)}"
    ws.freeze_panes = f"A{HEAD_ROW + 1}"
    ws.print_title_rows = f"{HEAD_ROW}:{HEAD_ROW}"
    finish(ws, landscape=True)

    # ── Sheet 2: coverage per brigadir ───────────────────────────────────────
    agg: dict[str, list[int]] = {}
    for r in rows:
        name = r.supervisor or L["no_brigadir"]
        slot = agg.setdefault(name, [0, 0])
        slot[0] += 1
        if r.leader:
            slot[1] += 1
    ordered = sorted(agg.items(), key=lambda kv: (-kv[1][0], kv[0]))

    ws2 = wb.create_sheet(L["sum_sheet"])
    sum_heads = [L["brigadir"], L["cells_cnt"], L["with_leader"], L["without_leader"], L["coverage"]]
    band(ws2, "A1:E1", L["sum_title"], height=32, fill=_XLSX_GOLD,
         font=Font(bold=True, color="FFFFFF", size=14))
    band(ws2, "A2:E2", f"{L['generated']}: {now.strftime('%d.%m.%Y %H:%M')}", height=20,
         fill=_XLSX_SUBBAND, font=Font(size=9, color="6B7280"))
    ws2.row_dimensions[3].height = 6
    for i, h in enumerate(sum_heads, 1):
        c = ws2.cell(4, i, h)
        c.fill, c.font, c.border, c.alignment = gold_fill, head_font, grid, center
    ws2.row_dimensions[4].height = 26

    # Coverage keeps the platform's traffic light: ≥80% green · ≥50% amber · red.
    tone = ((0.80, "DCFCE7", "166534"), (0.50, "FEF9C3", "854D0E"), (0.0, "FEE2E2", "991B1B"))
    for n, (name, (cnt, with_l)) in enumerate(ordered, 1):
        y = 4 + n
        pct = (with_l / cnt) if cnt else 0
        ws2.cell(y, 1, name).font = body_font
        ws2.cell(y, 1).alignment = left_mid
        for i, v in enumerate((cnt, with_l, cnt - with_l), 2):
            c = ws2.cell(y, i, v)
            c.font, c.alignment = body_font, center
        pc = ws2.cell(y, 5, pct)
        pc.number_format = "0%"
        pc.alignment = center
        bg, fg = next((b, f) for lim, b, f in tone if pct >= lim)
        pc.fill = PatternFill("solid", fgColor=bg)
        pc.font = Font(bold=True, size=10, color=fg)
        for i in range(1, 6):
            ws2.cell(y, i).border = grid
            if n % 2 == 0 and i < 5:
                ws2.cell(y, i).fill = zebra

    if ordered:
        y = 5 + len(ordered)
        tot_cells = sum(v[0] for v in agg.values())
        tot_with = sum(v[1] for v in agg.values())
        top = Side(style="medium", color=_XLSX_GOLD)
        vals = [L["total"], tot_cells, tot_with, tot_cells - tot_with,
                (tot_with / tot_cells) if tot_cells else 0]
        for i, v in enumerate(vals, 1):
            c = ws2.cell(y, i, v)
            c.font = Font(bold=True, size=10, color="111827")
            c.alignment = left_mid if i == 1 else center
            c.border = Border(left=hair, right=hair, top=top, bottom=hair)
            c.fill = PatternFill("solid", fgColor=_XLSX_SUBBAND)
        ws2.cell(y, 5).number_format = "0%"
        ws2.row_dimensions[y].height = 22

    for col, width in zip("ABCDE", (34, 12, 14, 14, 12)):
        ws2.column_dimensions[col].width = width
    ws2.freeze_panes = "A5"
    finish(ws2, landscape=False)

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    fname = f"cells_register_{now.strftime('%Y-%m-%d')}.xlsx"
    caption = (f"📋 {L['sheet']} — {now.strftime('%d.%m.%Y %H:%M')}  •  "
               f"{L['records']}: {len(rows)}")
    try:
        delivered = deliver_xlsx(request, caller, fname, buf.read(), caption)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Telegram send failed: {e}")
    action_log.enrich(details=[("rows", len(rows)), ("file", fname)])
    if not isinstance(delivered, dict):
        return delivered
    return {"ok": True, "rows": len(rows)}


@router.post("/admin/cells")
def admin_create_cell(payload: CellPayload, db: Session = Depends(get_db),
                      caller: dict = Depends(require_cap(CAP_CELLS_MANAGE, page_admin_cap("cells")))):
    code = latin_code(" ".join((payload.verifix_code or "").split())) or ""
    if not code:
        raise HTTPException(status_code=400, detail="Verifix code is required")
    if db.query(Cell).filter_by(verifix_code=code).first():
        raise HTTPException(status_code=409, detail=f"Cell {code} already exists")
    if payload.kpi is False and not page_admin(db, caller, "cells"):
        raise HTTPException(status_code=403, detail="Only an admin may take a cell out of the KPI")
    row = Cell(verifix_code=code)
    _apply_cell_fields(db, row, payload,
                       by=profile_display_name(db, viewer_profile_key(db, caller)))
    if payload.in_load is None:
        row.in_load = _unit_counts(db, row.manager_id)
    # Before `db.add`: the new row is not in the session yet, so the sibling
    # SELECT inside cannot meet it (cell_id=None excludes nothing).
    _check_cell_group(db, row, payload=payload)
    db.add(row)
    unit = unit_name(db, row.manager_id)
    mid = row.manager_id
    cell_details = [("cell", code), ("unit", unit), ("in_load", bool(row.in_load))]
    if row.one_process:
        cell_details.append(("one_process", True))
    if row.kpi is False:
        cell_details.append(("kpi", False))
    if row.wc_group:
        cell_details.append(("wc_group", wc_group.label(row.sap_code, row.wc_group)))
    db.commit()
    cell_register.after_commit()
    alert_grant_use(db, caller, CAP_CELLS_MANAGE, "cell.created",
                    details=cell_details)
    action_log.enrich(target_kind="cell", target_id=row.id, target_name=code,
                      unit_id=mid, unit_name=unit, details=cell_details)
    if row.kpi is False:
        kept_answer.forget_all()
    return {"ok": True, "id": row.id, "sap_code": row.sap_code, "wc_group": row.wc_group,
            "in_load": bool(row.in_load), "one_process": bool(row.one_process),
            "kpi": row.kpi is not False}


@router.put("/admin/cells/{cid}")
def admin_update_cell(cid: int, payload: CellPayload, db: Session = Depends(get_db),
                      caller: dict = Depends(require_cap(CAP_CELLS_MANAGE, page_admin_cap("cells")))):
    row = db.query(Cell).filter_by(id=cid).first()
    if not row:
        raise HTTPException(status_code=404, detail="Cell not found")
    if (payload.kpi is not None and bool(payload.kpi) != (row.kpi is not False)
            and not page_admin(db, caller, "cells")):
        raise HTTPException(status_code=403, detail="Only an admin may change whether a cell counts in the KPI")
    old = {"verifix_code": row.verifix_code, "sap_code": row.sap_code,
           "wc_group": row.wc_group, "in_load": bool(row.in_load),
           "one_process": bool(row.one_process), "kpi": row.kpi is not False,
           "manager_id": row.manager_id, "leader_id": row.leader_id,
           "owner_id": row.owner_id, "bolim": _bolim_label(db, row.bolim_id),
           **{k: getattr(row, c) for k, c in _CELL_NAME_DIFF.items()}}
    before = _placement(row)
    if payload.verifix_code is not None:
        code = " ".join(payload.verifix_code.split())
        if not code:
            raise HTTPException(status_code=400, detail="Verifix code is required")
        dup = db.query(Cell).filter(Cell.verifix_code == code, Cell.id != cid).first()
        if dup:
            raise HTTPException(status_code=409, detail=f"Cell {code} already exists")
        row.verifix_code = code
    pend = _apply_cell_fields(db, row, payload,
                              by=profile_display_name(db, viewer_profile_key(db, caller)),
                              dated=True)
    _check_cell_group(db, row, before, payload)
    waiting = cell_links.pending(db, [row.id]).get(row.id, {})
    new = {"verifix_code": row.verifix_code, "sap_code": row.sap_code,
           "wc_group": row.wc_group, "in_load": bool(row.in_load),
           "one_process": bool(row.one_process), "kpi": row.kpi is not False,
           "manager_id": row.manager_id, "leader_id": row.leader_id,
           "owner_id": row.owner_id, "bolim": _bolim_label(db, row.bolim_id),
           **{k: getattr(row, c) for k, c in _CELL_NAME_DIFF.items()}}
    db.commit()
    diff = [(k, old[k], new[k])
            for k in ("verifix_code", "sap_code", "wc_group", "in_load", "one_process", "kpi",
                      "bolim", *_CELL_NAME_DIFF)
            if old[k] != new[k]]
    if "manager_id" in pend:
        to = (waiting.get("manager_id") or {}).get("value")
        diff.append(("unit", unit_name(db, old["manager_id"]),
                     f"{unit_name(db, to) or '—'} ({pend['manager_id']})"))
    # The team moved with it (`move_with`): one row per cell, so a grant
    # holder's team move reaches the admins whole — and is named even when
    # this cell's own move was already waiting and the save re-sent it.
    for code, was, to, eff in pend.get("move_with") or ():
        diff.append(("unit", f"{code}: {unit_name(db, was) or '—'}",
                     f"{code}: {unit_name(db, to) or '—'} ({eff})"))
    if "leader_id" in pend:
        to = (waiting.get("leader_id") or {}).get("value")
        people = [i for i in (old["leader_id"], to) if i]
        lnames = ({p.id: p.name for p in db.query(RoleProfile).filter(RoleProfile.id.in_(people))}
                  if people else {})
        diff.append(("leader", lnames.get(old["leader_id"]),
                     f"{lnames.get(to) or '—'} ({pend['leader_id']})"))
    if diff:
        alert_grant_use(db, caller, CAP_CELLS_MANAGE, "cell.updated",
                        details=[("cell", old["verifix_code"])],
                        changes=diff)
    action_log.enrich(
        target_kind="cell", target_id=cid, target_name=new["verifix_code"],
        unit_id=new["manager_id"],
        details=[("cell", old["verifix_code"])], changes=diff,
    )
    cell_register.after_commit()
    if old["kpi"] != new["kpi"]:
        # Every leaders' KPI reads the switch live: drop the kept boards.
        kept_answer.forget_all()
    return {"ok": True, "id": cid, "sap_code": new["sap_code"], "wc_group": new["wc_group"],
            "in_load": new["in_load"], "one_process": new["one_process"], "kpi": new["kpi"],
            "pending": {k: {"value": v.get("value"), "from": v.get("from")}
                        for k, v in waiting.items()}}


# ── The cell's «Boshqaruvchi», picked from Verifix (2026-10-12, ruling 3) ─────
#
# The Verifix seat is a cell's manager by default; a brigadir may change it,
# picking ONE worker Verifix places in a cell of the unit — nobody who is not
# on Verifix. The pick is DATED (the unit's next shift opening) and never moves
# the cell to another unit. Admins and cell managers may do it on any cell; a
# supervisor on the cells of their OWN unit (nothing else on the form).

def _may_pick_all(db: Session, caller: dict) -> bool:
    from app.capabilities import has_cap
    return page_admin(db, caller, "cells") or has_cap(db, caller, CAP_CELLS_MANAGE)


def _may_pick_manager(db: Session, caller: dict, cell: Cell) -> bool:
    """An admin / a cells-register manager on any cell; a brigadir on an active
    cell of their OWN unit as it stands now (a cell joining their unit at the
    next opening is not theirs yet)."""
    if _may_pick_all(db, caller):
        return True
    if caller.get("role") == "supervisor" and cell.archived_at is None:
        # The unit the pick lands in: a brigadir change already waiting is
        # the cell's next unit, and a pick made now lands with it.
        unit = cell_register.pick_unit(db, cell)
        try:
            return unit is not None and int(caller.get("role_id")) == unit
        except (TypeError, ValueError):
            return False
    return False


@router.get("/admin/cells/{cid}/manager-pool")
def cell_manager_pool(cid: int, db: Session = Depends(get_db), caller: dict = Depends(_caller)):
    row = db.query(Cell).filter_by(id=cid).first()
    if not row:
        raise HTTPException(status_code=404, detail="Cell not found")
    if not _may_pick_manager(db, caller, row):
        raise HTTPException(status_code=403, detail="Not your cell")
    pool = cell_register.manager_pool(db, row)
    mode = cell_links.manager_mode(db, [row.id]).get(row.id)
    waiting = cell_links.pending(db, [row.id]).get(row.id, {})
    cur = db.query(RoleProfile).filter_by(id=row.leader_id).first() if row.leader_id else None
    nxt_id = (waiting.get("leader_id") or {}).get("value") if "leader_id" in waiting else None
    nxt = db.query(RoleProfile).filter_by(id=nxt_id).first() if nxt_id else None
    return {
        **pool,
        "cell": {"id": row.id, "code": row.verifix_code, "tied": bool(row.vfx_division_id)},
        "mode": mode or "verifix",
        "current": ({"id": cur.id, "name": cur.name, "vfx": bool(cur.vfx_employee_id)}
                    if cur else None),
        "pending": ({"id": nxt.id if nxt else None, "name": nxt.name if nxt else None,
                     "from": waiting["leader_id"]["from"]} if "leader_id" in waiting else None),
        # When a BRIGADIR change made now would land (the cell form's own
        # date for it): the later of the two units' openings while one is
        # already waiting, else the unit's own next opening.
        "next_opening": (cell_links.opening_for_move(db, row.manager_id, waiting["manager_id"].get("value"))
                         if "manager_id" in waiting
                         else cell_links.opening(db, row.manager_id))[0].isoformat(),
        # When a «Boshqaruvchi» pick made now counts from: the day it is made
        # (`cell_links.connected`, 2026-10-17), or WITH a brigadir change
        # already waiting (`pick_with_move`) — the record's own rule.
        "pick_from": (cell_links.opening_for_move(db, row.manager_id, waiting["manager_id"].get("value"))
                      if "manager_id" in waiting
                      else cell_links.connected(db, row.manager_id))[0].isoformat(),
        "pick_with_move": "manager_id" in waiting,
    }


class CellManagerPick(BaseModel):
    # A Verifix employee id from the pool; null = back to the Verifix seat.
    employee_id: Optional[str] = None


@router.put("/admin/cells/{cid}/manager")
def cell_pick_manager(cid: int, body: CellManagerPick, db: Session = Depends(get_db),
                      caller: dict = Depends(_caller)):
    row = db.query(Cell).filter_by(id=cid).first()
    if not row:
        raise HTTPException(status_code=404, detail="Cell not found")
    if not _may_pick_manager(db, caller, row):
        raise HTTPException(status_code=403, detail="Not your cell")
    before = row.leader_id
    who = profile_display_name(db, viewer_profile_key(db, caller)) or caller.get("full_name")
    try:
        out = cell_register.pick_manager(db, row, body.employee_id, by=who)
    except cell_register.Refused as exc:
        db.rollback()
        raise HTTPException(status_code=exc.status, detail=exc.detail())
    db.commit()
    cell_register.after_commit()
    names = {p.id: p.name for p in db.query(RoleProfile).filter(
        RoleProfile.id.in_([i for i in (before, out.get("profile_id")) if i]))}
    action_log.enrich(target_kind="cell", target_id=cid, target_name=row.verifix_code,
                      unit_id=row.manager_id, unit_name=unit_name(db, row.manager_id),
                      details=[("cell", row.verifix_code), ("mode", out.get("mode")),
                               ("from", out.get("from")), ("created", out.get("created"))],
                      changes=[("leader", names.get(before), names.get(out.get("profile_id")))])
    return out


class CellArchiveBody(BaseModel):
    archived: bool = True


@router.post("/admin/cells/{cid}/archive")
def admin_archive_cell(cid: int, body: CellArchiveBody, db: Session = Depends(get_db),
                       caller: dict = Depends(require_cap(CAP_CELLS_MANAGE, page_admin_cap("cells")))):
    """Archive (close) a cell, or bring it back. Records WHEN and WHO and
    nothing else: every figure and every record the cell carries is left
    exactly as it is — the alternative, DELETE, cascades its ojidaniya
    intervals away and re-splits shared work centres over past days.
    Re-archiving an archived cell keeps its first date."""
    row = db.query(Cell).filter_by(id=cid).first()
    if not row:
        raise HTTPException(status_code=404, detail="Cell not found")
    was = row.archived_at
    who = profile_display_name(db, viewer_profile_key(db, caller))
    # Archive AT NOW; a restore CLOSES the archived span from the unit's next
    # shift opening, so the archived days stay archived (`cell_archive`).
    if body.archived:
        cell_register.archive(db, row, by=who, src="manual")
    elif was is not None:
        cell_register.restore(db, row, by=who, src="manual")
    code, mid = row.verifix_code, row.manager_id
    at = row.archived_at
    by = row.archived_by
    db.commit()
    cell_register.after_commit()        # an archived cell counts for nobody
    unit = unit_name(db, mid)
    details = [("cell", code), ("unit", unit)]
    event = "cell.archived" if body.archived else "cell.unarchived"
    if (was is None) != (at is None):
        alert_grant_use(db, caller, CAP_CELLS_MANAGE, event, details=details)
    action_log.enrich(target_kind="cell", target_id=cid, target_name=code,
                      unit_id=mid, unit_name=unit, details=details,
                      changes=[("archived_at", was.isoformat() if was else None,
                                at.isoformat() if at else None)])
    return {"ok": True, "id": cid,
            "archived_at": at.isoformat() if at else None, "archived_by": by}


@router.delete("/admin/cells/{cid}")
def admin_delete_cell(cid: int, db: Session = Depends(get_db),
                      caller: dict = Depends(require_cap(CAP_CELLS_MANAGE, page_admin_cap("cells")))):
    row = db.query(Cell).filter_by(id=cid).first()
    if not row:
        raise HTTPException(status_code=404, detail="Cell not found")
    code, mid = row.verifix_code, row.manager_id
    unit = unit_name(db, mid)
    cell_details = [("cell", code), ("unit", unit)]
    db.delete(row)
    db.commit()
    alert_grant_use(db, caller, CAP_CELLS_MANAGE, "cell.deleted",
                    details=cell_details)
    action_log.enrich(target_kind="cell", target_id=cid, target_name=code,
                      unit_id=mid, unit_name=unit, details=cell_details)
    return {"ok": True}


def _named_history(db: Session, rows: list) -> list:
    """The dated link changes with each id printed as a name (a unit for the
    brigadir, a profile for «Boshqaruvchi» / «Egasi»)."""
    units = {r["value"] for r in rows if r["field"] == "manager_id"} | \
        {r["prev"] for r in rows if r["field"] == "manager_id"}
    profs = {r["value"] for r in rows if r["field"] != "manager_id"} | \
        {r["prev"] for r in rows if r["field"] != "manager_id"}
    un = {m.id: m.name for m in db.query(Manager).filter(Manager.id.in_([u for u in units if u]))}
    pn = {p.id: p.name for p in db.query(RoleProfile).filter(RoleProfile.id.in_([p for p in profs if p]))}
    out = []
    for r in rows:
        names = un if r["field"] == "manager_id" else pn
        out.append({**r, "value_name": names.get(r["value"]), "prev_name": names.get(r["prev"])})
    return out


def _tech_faces(db: Session, techs: list[dict]) -> list[dict]:
    """`photo` on each technologist — Verifix holds their face, the answer
    «Texnologlar biriktiruvi» gives (`routers/tech_cells._photo_emps`). It only
    says a face EXISTS: the bytes stay behind that page's own door
    (`/api/technologists/staff/{id}/photo`), so the cell page draws the face
    for a viewer who may open that page and initials for everybody else."""
    if any(t.get("employee_id") for t in techs):
        from app.routers.tech_cells import _photo_emps
        emps = _photo_emps(db)
        for t in techs:
            t["photo"] = bool(t.get("employee_id")
                              and (emps.get(str(t["employee_id"])) or {}).get("photo"))
    return techs


@router.get("/cells/{cid}/details")
def cell_details(cid: int, caller: dict = Depends(_caller),
                 db: Session = Depends(get_db)):
    """Everything the /cells/:id page shows about ONE cell — the full record,
    its owners resolved to names, and its footprint across every table that
    keys on the cell. Gated by a valid session only, NOT by page.view.cells:
    cells are pressable from many pages (attendance, setup times, production),
    so anyone who can see a cell somewhere may open its card. Every write stays
    on the CAP_CELLS_MANAGE endpoints above — «Zagruzkada hisoblanadi»
    (`in_load`) included, from 2026-10-04 — so this page adds no new writer."""
    c = db.query(Cell).filter_by(id=cid).first()
    if not c:
        raise HTTPException(status_code=404, detail="Cell not found")
    # A top-manager pinned to one plant opens that plant's cells only (2026-11-26).
    plant = factory_scope.viewer_unit_ids(db, caller)
    if plant is not None and c.manager_id not in plant:
        raise HTTPException(status_code=404, detail="Cell not found")

    mgr = db.query(Manager).filter_by(id=c.manager_id).first() if c.manager_id else None
    leader = (db.query(RoleProfile).filter_by(id=c.leader_id, role="leader").first()
              if c.leader_id else None)
    # «Egasi» — the leader Verifix seats in the cell. Their PROFILE may stand in
    # another unit, or in none yet, so its unit is named beside the name.
    owner = (db.query(RoleProfile).filter_by(id=c.owner_id, role="leader").first()
             if c.owner_id else None)
    owner_unit = (db.query(Manager).filter_by(id=owner.manager_id).first()
                  if owner and owner.manager_id else None)
    factory = (db.query(Factory).filter_by(id=mgr.factory_id).first()
               if mgr and mgr.factory_id else None)

    # Attendance footprint — match by resolved id OR raw code: upload keeps a
    # row even when its «Код подразделения» had no cells match at the time, so
    # code-matched rows predating the cell's registration still count here.
    att_match = or_(CellAttendance.cell_id == c.id,
                    CellAttendance.verifix_code == c.verifix_code)
    att_days, att_first, att_last = (
        db.query(func.count(func.distinct(CellAttendance.date)),
                 func.min(CellAttendance.date), func.max(CellAttendance.date))
        .filter(att_match).one())
    att_last_people = (
        db.query(func.count(CellAttendance.id))
        .filter(att_match, CellAttendance.date == att_last).scalar()
        if att_last else 0)

    ojid_days, ojid_last = (
        db.query(func.count(func.distinct(CellOjidaniya.date)),
                 func.max(CellOjidaniya.date))
        .filter(CellOjidaniya.cell_id == c.id).one())

    peren_days, peren_last, peren_minutes = (
        db.query(func.count(CellPerenaladka.id), func.max(CellPerenaladka.date),
                 func.coalesce(func.sum(CellPerenaladka.minutes), 0))
        .filter(CellPerenaladka.cell_id == c.id).one())

    # Production joins Cell.sap_code → pp_daily.work_center (NOT pp's own
    # sap_code, which is the SKU) — same join zagruzka_cell uses, and scoped to
    # the cell's OWN unit for the same reason that one is: a work centre is not
    # unique, so two shifts hold pp_daily rows for one code and an unscoped
    # count credited each cell with the other shift's production days.
    prod = None
    if c.sap_code and c.manager_id is not None:
        prod_days, prod_last = (
            db.query(func.count(func.distinct(PPDaily.date)), func.max(PPDaily.date))
            .filter(PPDaily.work_center == c.sap_code,
                    PPDaily.manager_id == c.manager_id).one())
        prod = {"days": prod_days or 0,
                "last": prod_last.isoformat() if prod_last else None}

    # Working hours — the «Smena vaqtlari» register's read side. Resolved
    # against the cell's SUPERVISOR's shift, because a cell inherits its plant
    # and its shift from the unit running it and never carries one of its own.
    # Displayed only: nothing on this page or anywhere else computes with them.
    eff_start, eff_end, hours_source = cell_hours.resolve(
        c.shift_start, c.shift_end, mgr.shift if mgr else None,
        cell_hours.defaults(db))
    from app.services import pp_calc, pp_catalog, tech_cells, verifix_sync

    # The SKUs the cell makes NOW — its unit's current catalog at its work
    # centre and letter, the rows «Zagruzka fayli» → «Pozitsiyalar» lists.
    skus = []
    if c.sap_code and c.manager_id is not None:
        skus = [{"id": p.id, "key": pp_calc.daily_key(p.sap_code, p.name), "sap_code": p.sap_code or "",
                 "name": " ".join(str(p.name or "").split()),
                 "op": (p.op or "").strip() or None, "uom": p.uom, "wc_group": p.wc_group,
                 "labor": float(p.labor_time) if p.labor_time is not None else None}
                for p in wc_group.lines_of_cell(
                    pp_catalog.current(db, c.manager_id).lines, c.sap_code, c.wc_group)]

    return {
        "cell": {
            "id": c.id, "verifix_code": c.verifix_code, "sap_code": c.sap_code,
            "wc_group": c.wc_group,
            "name_workshop_uz": c.name_workshop_uz,
            "name_workshop_uz_cyrl": c.name_workshop_uz_cyrl,
            "name_workshop_ru": c.name_workshop_ru,
            "name_workshop_en": c.name_workshop_en,
            "manager_id": c.manager_id, "leader_id": c.leader_id,
            "owner_id": c.owner_id,
            "in_load": bool(c.in_load),
            "one_process": bool(c.one_process),
            "kpi": c.kpi is not False,
            "att_included": c.att_included,  # None = derived from supervisor
            "archived_at": c.archived_at.isoformat() if c.archived_at else None,
            "archived_by": c.archived_by,
            # The RU name is Verifix's (the shared cell form shows it read-only).
            "name_from_verifix": verifix_sync.name_locked(c, verifix_sync.mode(db) == "on"),
        },
        # The Verifix live sync (2026-10-12): the tie, the seat, who decides the
        # «Boshqaruvchi», the changes recorded and not in force yet, and every
        # dated change of the cell's links (newest first).
        "verifix": {
            "tied": bool(c.vfx_division_id),
            # The code only — a Verifix subdivision's NAME is the workshop name
            # «A cell is its CODE» keeps off every read surface.
            "code": (c.vfx_meta or {}).get("raw"),
            "state": (c.vfx_meta or {}).get("state"),
            "seat_employee": (c.vfx_meta or {}).get("seat"),
            "manager_mode": cell_links.manager_mode(db, [c.id]).get(c.id) or "verifix",
            "pending": cell_links.pending(db, [c.id]).get(c.id, {}),
            "history": _named_history(db, cell_links.history(db, c.id)[:60]),
            "archived_spans": [{"from": f.isoformat(), "to": t.isoformat() if t else None}
                               for f, t in sorted(__import__("app.services.cell_archive",
                                                             fromlist=["spans"]).spans()
                                                  .get(c.id, []))],
        },
        "hours": {
            "start": eff_start, "end": eff_end,
            "own_start": cell_hours.hhmm(c.shift_start),
            "own_end": cell_hours.hhmm(c.shift_end),
            "minutes": cell_hours.duration_min(eff_start, eff_end),
            "source": hours_source,
        },
        "supervisor": ({"id": mgr.id, "name": mgr.name, "shift": mgr.shift,
                        "archived": bool(mgr.archived)} if mgr else None),
        "leader": ({"id": leader.id, "name": leader.name} if leader else None),
        "owner": ({"id": owner.id, "name": owner.name, "manager_id": owner.manager_id,
                   "unit": owner_unit.name if owner_unit else None,
                   **_owner_meta_out(c.owner_meta)} if owner else None),
        "factory": _factory_dict(factory),
        "activity": {
            "attendance": {
                "days": att_days or 0,
                "first": att_first.isoformat() if att_first else None,
                "last": att_last.isoformat() if att_last else None,
                "last_people": att_last_people or 0,
            },
            "ojidaniya": {"days": ojid_days or 0, "last": ojid_last},
            "perenaladka": {"days": peren_days or 0, "last": peren_last,
                            "minutes": float(peren_minutes or 0)},
            "production": prod,
        },
        "skus": skus,
        # The technologists answering for the cell (services/tech_cells.py,
        # 2026-12-04) — name, shifts, phone; kept on /technologists/cells.
        "technologists": _tech_faces(db, tech_cells.of_cell(db, c.id)),
    }


# ── Admin: update ─────────────────────────────────────────────────────────────

class UpdateProfilePayload(BaseModel):
    name:           Optional[str] = None
    # Per-language name columns ("" clears; None = leave untouched)
    name_uz_cyrl:   Optional[str] = None
    name_ru:        Optional[str] = None
    name_en:        Optional[str] = None
    shift:          Optional[int] = None
    manager_id:     Optional[int] = None        # leader → move to another unit
    cells:          Optional[list[str]] = None  # leader → replace owned cell codes
    new_verifix_id: Optional[int] = None        # supervisor → re-key managers.id
    archived:       Optional[bool] = None       # supervisor only
    overrides:      Optional[dict[str, str]] = None  # lang → display name ("" clears)
    leader_kind:    Optional[str] = None        # leader → "leader" | "acting" (None = untouched)
    checklist_shift: Optional[int] = None       # leader → 1 | 2: the shift their checklist runs on from tomorrow
    supervisor_kind: Optional[str] = None       # supervisor → "supervisor" | "acting" (None = untouched)
    zagruzka_on:    Optional[bool] = None       # supervisor → is the unit's загрузка calculated
    # top-manager → the plant every page answers them for (2026-11-26,
    # `factory_scope.PLANT_BOUND_ROLES`); 0 = every plant again, None = untouched
    factory_id:     Optional[int] = None


_NAME_LANG_COLS = ("name_uz_cyrl", "name_ru", "name_en")


def _apply_name_columns(p: RoleProfile, payload) -> None:
    for col in _NAME_LANG_COLS:
        val = getattr(payload, col)
        if val is not None:
            setattr(p, col, val.strip() or None)


def _apply_overrides(db: Session, canonical: str, overrides: dict[str, str]) -> None:
    # The session runs with autoflush=False; a rename in the same request keeps
    # its rekeyed override rows pending, invisible to the SELECTs below — flush
    # first or the inserts collide with them on uq_translation_lang_key.
    db.flush()
    key = f"name.{canonical}"
    for lang, value in overrides.items():
        row = db.query(Translation).filter_by(lang=lang, key=key).first()
        value = (value or "").strip()
        if value:
            if row:
                row.value = value
            else:
                db.add(Translation(lang=lang, key=key, value=value))
        elif row:
            db.delete(row)


def _links_changed() -> None:
    """A profile write may have recorded / applied a cell link (releases, the
    unit re-key): this process's dated-link caches are dropped after the
    commit, so no past day reads a stale link for 20 s."""
    from app.services import cell_register
    cell_register.after_commit()


@router.put("/admin/{ptype}/{pid}")
def admin_update_profile(ptype: str, pid: int, payload: UpdateProfilePayload,
                         db: Session = Depends(get_db),
                         caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    _deny_admin_profile(caller, ptype)
    admin_guard.guard_admin_profile(db, caller, ptype, pid)
    if ptype not in PROFILE_TYPES:
        raise HTTPException(status_code=400, detail="Invalid profile type")

    if ptype == "supervisor":
        mgr = db.query(Manager).filter_by(id=pid).first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Unit not found")
        if payload.supervisor_kind is not None and payload.supervisor_kind not in supervisor_kind.KINDS:
            raise HTTPException(status_code=400, detail="Invalid supervisor kind")
        old = {"name": mgr.name, "shift": mgr.shift, "archived": bool(mgr.archived),
               "supervisor_kind": mgr.supervisor_kind, "zagruzka_on": bool(mgr.zagruzka_on)}
        if payload.supervisor_kind is not None and payload.supervisor_kind != mgr.supervisor_kind:
            # The person's answer, from the profile page's switch — what
            # Verifix said stays beside it (services/supervisor_kind.py).
            supervisor_kind.set_manual(mgr, payload.supervisor_kind, caller.get("full_name"))
        if payload.zagruzka_on is not None:
            mgr.zagruzka_on = bool(payload.zagruzka_on)
        if payload.name is not None:
            _rename_profile(db, "supervisor", pid, payload.name)
        if payload.shift in (1, 2):
            mgr.shift = payload.shift
        if payload.archived is not None:
            mgr.archived = bool(payload.archived)
        if payload.overrides:
            _apply_overrides(db, mgr.name, payload.overrides)
        new_id = pid
        if payload.new_verifix_id and payload.new_verifix_id != pid:
            new_id = _rekey_manager_id(db, mgr, payload.new_verifix_id)
        # Read BEFORE commit: the rekey path deleted mgr's row, so a post-commit
        # attribute refresh would explode on the vanished id.
        new_vals = (("name", mgr.name), ("shift", mgr.shift), ("archived", bool(mgr.archived)),
                    ("supervisor_kind", mgr.supervisor_kind),
                    ("zagruzka_on", bool(mgr.zagruzka_on)))
        db.commit()
        _links_changed()
        diff = [(k, old[k], v) for k, v in new_vals if old[k] != v]
        if old["shift"] != dict(new_vals)["shift"] or new_id != pid:
            leader_shift.forget()      # the cached unit → shift map (services/leader_shift)
        if new_id != pid:
            diff.append(("verifix_code", pid, new_id))
        if diff:
            # The admins' DM words the two kinds in each reader's language.
            def word(k):
                return tv(f"v.supervisor_kind.{k}") if k else None
            alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.updated",
                            details=[("role", tv("role.supervisor")),
                                     ("profile", old["name"])],
                            changes=[(f, word(o), word(n)) if f == "supervisor_kind" else (f, o, n)
                                     for f, o, n in diff])
        nv = dict(new_vals)
        action_log.enrich(
            target_kind="profile", target_id=profile_key("supervisor", new_id),
            target_name=nv["name"], unit_id=new_id, unit_name=nv["name"],
            details=[("role", "supervisor"), ("profile", old["name"])],
            changes=diff,
        )
        return {"ok": True, "id": new_id}

    p = db.query(RoleProfile).filter_by(id=pid).first()
    if not p or p.role != ptype:
        raise HTTPException(status_code=404, detail="Profile not found")
    if payload.leader_kind is not None and (ptype != "leader"
                                            or payload.leader_kind not in leader_kind.KINDS):
        raise HTTPException(status_code=400, detail="Invalid leader kind")
    if payload.checklist_shift is not None and (ptype != "leader"
                                                or payload.checklist_shift not in (1, 2)):
        raise HTTPException(status_code=400, detail="Invalid checklist shift")
    if payload.factory_id is not None:
        if ptype != "top-manager":
            raise HTTPException(status_code=400, detail="Only a top-manager is pinned to a plant here")
        if payload.factory_id and not db.query(Factory.id).filter(
                Factory.id == payload.factory_id).first():
            raise HTTPException(status_code=400, detail="Factory not found")

    old = {"name": p.name, "shift": p.shift, "manager_id": p.manager_id,
           "leader_kind": p.leader_kind}
    old_factory = p.factory_id
    cl_old = _checklist_shift_word(db, p)
    if payload.name is not None:
        _rename_profile(db, ptype, pid, payload.name)
    _apply_name_columns(p, payload)
    if ptype == "shift-manager" and payload.shift in (1, 2):
        p.shift = payload.shift
    if payload.factory_id is not None:
        # A top-manager's plant: every page answers them for it from their next
        # request on — the lock is read live (`factory_scope.viewer_factory_id`).
        p.factory_id = payload.factory_id or None
    if ptype == "leader" and payload.manager_id and payload.manager_id != p.manager_id:
        mgr = db.query(Manager).filter_by(id=payload.manager_id).first()
        if not mgr:
            raise HTTPException(status_code=400, detail="Supervisor unit not found")
        # Bound leaders move with their profile — their role rows point at the
        # unit — DATED from the new unit's first checklist day still fileable
        # (`leader_follow.move`): the days before stay with the old brigadir.
        from app.services import leader_follow, leader_owes
        leader_follow.move(db, p, payload.manager_id,
                           leader_owes.unit_day(db, payload.manager_id),
                           src="manual", by=caller.get("full_name"))
    if ptype == "leader" and payload.cells is not None:
        # No cell follows the leader's unit any more (2026-10-12, ruling 3):
        # the list only picks and releases cells, dated.
        _set_leader_cells(db, pid, payload.cells, by=caller.get("full_name"))
    if payload.overrides:
        _apply_overrides(db, p.name, payload.overrides)
    if payload.leader_kind is not None and payload.leader_kind != p.leader_kind:
        # The person's answer, from the profile page's switch — what Verifix
        # said stays beside it (services/leader_kind.py).
        leader_kind.set_manual(p, payload.leader_kind, caller.get("full_name"))
    if payload.checklist_shift is not None:
        # The shift this leader's CHECKLIST runs on, from TOMORROW — never today,
        # whose checklist may be half filed (services/leader_shift). Their unit's
        # own shift is stored as "follow the unit", so a later move of the unit
        # carries them along.
        unit_sh = db.query(Manager.shift).filter_by(id=p.manager_id).scalar()
        want = None if payload.checklist_shift == unit_sh else payload.checklist_shift
        leader_shift.set_from(p, want, leader_shift.tomorrow(),
                              by=caller.get("full_name"))
    new_vals = {"name": p.name, "shift": p.shift, "manager_id": p.manager_id,
                "leader_kind": p.leader_kind}
    db.commit()
    _links_changed()
    leader_shift.forget()
    cl_new = _checklist_shift_word(db, p)
    diff = [(k, old[k], new_vals[k]) for k in ("name", "shift") if old[k] != new_vals[k]]
    if old_factory != p.factory_id:
        def _fname(fid):
            f = db.query(Factory).filter_by(id=fid).first() if fid else None
            return (f.name_ru or f.code) if f else None
        diff.append(("factory", _fname(old_factory), _fname(p.factory_id)))
    if old["manager_id"] != new_vals["manager_id"]:
        diff.append(("unit", unit_name(db, old["manager_id"]),
                     unit_name(db, new_vals["manager_id"])))
    if ptype == "leader" and payload.cells is not None:
        diff.append(("cells", None, ", ".join(payload.cells) or None))
    if old["leader_kind"] != new_vals["leader_kind"]:
        diff.append(("leader_kind", old["leader_kind"], new_vals["leader_kind"]))
    if cl_old != cl_new:
        diff.append(("checklist_shift", cl_old, cl_new))
    if diff:
        # The admins' DM words the two kinds in each reader's language.
        def word(k):
            return tv(f"v.leader_kind.{k}") if k else None
        alert_diff = [(f, word(o), word(n)) if f == "leader_kind" else (f, o, n)
                      for f, o, n in diff]
        alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.updated",
                        details=[("role", tv("role." + ptype)),
                                 ("profile", old["name"])],
                        changes=alert_diff)
    action_log.enrich(
        target_kind="profile", target_id=profile_key(ptype, pid),
        target_name=new_vals["name"], unit_id=new_vals["manager_id"],
        details=[("role", ptype), ("profile", old["name"])], changes=diff,
    )
    return {"ok": True, "id": pid}


def _checklist_shift_word(db: Session, p: RoleProfile) -> str | None:
    """A leader's checklist shift as the change log reads it: the shift a
    switch puts in force and from when, or None while it follows the unit."""
    if p.role != "leader":
        return None
    tl = leader_shift.timeline(p.checklist_shift)
    if not tl:
        return None
    last = tl[-1]
    unit_sh = db.query(Manager.shift).filter_by(id=p.manager_id).scalar()
    sh = last["shift"] if last["shift"] in (1, 2) else unit_sh
    return f"{sh} · {last['from']}"


def _rekey_manager_id(db: Session, mgr: Manager, new_id: int) -> int:
    """Change a unit's Verifix ID: insert a fresh managers row under the new id,
    re-point every referencing table, drop the old row. One transaction —
    the caller commits."""
    if new_id <= 0:
        raise HTTPException(status_code=400, detail="Invalid Verifix ID")
    if db.query(Manager).filter_by(id=new_id).first():
        raise HTTPException(status_code=409, detail="Verifix ID already in use")

    old_id = mgr.id
    # Every column of the unit travels with it — the plant, the brigadir's
    # Verifix kind and the загрузка switch included.
    db.add(Manager(id=new_id, name=mgr.name, shift=mgr.shift, archived=mgr.archived,
                   factory_id=mgr.factory_id, supervisor_kind=mgr.supervisor_kind,
                   supervisor_kind_meta=mgr.supervisor_kind_meta,
                   zagruzka_on=bool(mgr.zagruzka_on),
                   vfx_employee_id=mgr.vfx_employee_id, vfx_meta=mgr.vfx_meta))
    db.flush()
    for table, col in _MANAGER_REKEY_REFS:
        db.execute(text(f"UPDATE {table} SET {col} = :new WHERE {col} = :old"),
                   {"new": new_id, "old": old_id})
    # A cell's DATED brigadir (`services/cell_links.py`): the unit id sits in a
    # generic integer column, so it is re-pointed by field.
    for col in ("value", "prev"):
        db.execute(text(f"UPDATE cell_link_events SET {col} = :new "
                        f"WHERE field = 'manager_id' AND {col} = :old"),
                   {"new": new_id, "old": old_id})
    db.execute(text(
        "UPDATE telegram_user_roles SET role_id = :new "
        "WHERE role IN ('supervisor', 'leader') AND role_id = :old"
    ), {"new": new_id, "old": old_id})
    db.execute(text("DELETE FROM managers WHERE id = :old"), {"old": old_id})
    return new_id


# ── Admin: switch role ────────────────────────────────────────────────────────

class SwitchRolePayload(BaseModel):
    ptype:      str                    # current type
    pid:        int                    # current id (managers.id for supervisor)
    new_role:   str
    shift:      Optional[int] = None        # → shift-manager | supervisor
    manager_id: Optional[int] = None        # → leader (unit)
    cells:      Optional[list[str]] = None  # → leader (owned cell codes, optional)
    verifix_id: Optional[int] = None        # → supervisor (new managers.id)
    confirm:    bool = False                # acknowledge the impacts from the 409


def _migrate_role_row(db: Session, row: TelegramUserRole, new_role: str,
                      new_role_id: int, new_profile_id: int | None = None) -> None:
    """Re-point one binding at the profile's new role. If the user already holds
    exactly that binding, keep the stronger row and drop the other.

    "Exactly that binding" is the PROFILE, not (role, role_id): a leader's
    role_id is the unit, so a unit-wide match would delete this holder's OTHER
    leader profile as a phantom duplicate.

    The profile key moves with the binding — a stale key would leave the holder
    attached to the profile's OLD identity, i.e. invisible under the new one."""
    # None for a leader with no known profile id: "leader:<unit>" is not a key
    # any row carries, and passing it could collide with a leader PROFILE whose
    # id happens to equal the unit id.
    new_key = (f"{new_role}:{new_profile_id}" if new_profile_id
               else (f"{new_role}:{new_role_id}" if new_role != "leader" else None))
    dup = find_role_row(db, row.telegram_id, new_role, new_role_id,
                        key=new_key, name=row.full_name, exclude_id=row.id)
    if dup:
        if row.status == "approved" and dup.status != "approved":
            _remove_role_row(db, dup)
        else:
            _remove_role_row(db, row)
            return
        db.flush()  # the DELETE must land before the UPDATE re-uses the unique key
    row.role = new_role
    row.role_id = new_role_id
    row.profile_key = new_key


@router.post("/admin/switch-role")
def admin_switch_role(payload: SwitchRolePayload, db: Session = Depends(get_db),
                      caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Move a profile to another role. Only the name (and its per-language
    display overrides, keyed by name) moves along — every role-specific value
    comes from the payload. Holders migrate in place: their binding rows switch
    to the new role, so the next app open grants the new role's access.

    Side effects that lose or hide something (leader history staying behind,
    the unit being archived/deleted on a supervisor switch) are returned as a
    409 {"code": "confirm_required", ...} until the caller re-sends confirm."""
    ptype, new_role = payload.ptype, payload.new_role
    if ptype not in PROFILE_TYPES or new_role not in PROFILE_TYPES:
        raise HTTPException(status_code=400, detail="Invalid profile type")
    # Both ends: a grantee may neither demote an admin nor promote anyone into
    # one — the latter is the self-promotion path this guard exists to close.
    _deny_admin_profile(caller, ptype, new_role)
    if "admin" in (ptype, new_role):
        admin_guard.guard_make_admin(db, caller)
        admin_guard.guard_admin_profile(db, caller, ptype, payload.pid)
    if ptype == new_role:
        raise HTTPException(status_code=400, detail="Profile already has this role")

    mgr = p = None
    if ptype == "supervisor":
        mgr = db.query(Manager).filter_by(id=payload.pid).first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Unit not found")
        name = mgr.name
    else:
        p = db.query(RoleProfile).filter_by(id=payload.pid).first()
        if not p or p.role != ptype:
            raise HTTPException(status_code=404, detail="Profile not found")
        name = p.name

    # Target-specific values are never inherited — they must be explicit.
    if new_role in ("shift-manager", "supervisor") and payload.shift not in (1, 2):
        raise HTTPException(status_code=400, detail="Shift must be 1 or 2")
    if new_role == "supervisor":
        if not payload.verifix_id or payload.verifix_id <= 0:
            raise HTTPException(status_code=400, detail="Verifix ID is required")
        if db.query(Manager).filter_by(id=payload.verifix_id).first():
            raise HTTPException(status_code=409, detail="Verifix ID already in use")
    if new_role == "leader":
        if ptype == "supervisor" and payload.manager_id == payload.pid:
            raise HTTPException(status_code=400,
                                detail="The unit is being removed — pick another unit")
        if not db.query(Manager).filter_by(id=payload.manager_id).first():
            raise HTTPException(status_code=400, detail="Supervisor unit not found")

    # Registration resolves profiles by name — same duplicate rules as create
    # (guest names are not unique, so they are exempt).
    if new_role == "leader":
        if db.query(RoleProfile).filter_by(role="leader", name=name,
                                           manager_id=payload.manager_id).first():
            raise HTTPException(status_code=409, detail="This leader already exists")
    elif new_role not in ("supervisor", "guest"):
        if db.query(RoleProfile).filter_by(role=new_role, name=name).first():
            raise HTTPException(status_code=409, detail="Profile with this name already exists")

    if ptype == "admin":
        # Approved admins live in the admins table; role rows are pending /adminreg.
        rows = db.query(TelegramUserRole).filter_by(role="admin", role_id=payload.pid).all()
        admin_holders = db.query(Admin).filter_by(profile_id=payload.pid).all()
        if admin_holders and db.query(Admin).count() - len(admin_holders) < 1:
            raise HTTPException(status_code=400, detail="Cannot remove the last admin")
    else:
        rows = _bound_role_rows(db, ptype, payload.pid)
        admin_holders = []
    approved_rows = [r for r in rows if r.status == "approved"]

    if new_role == "admin":
        # One admin profile — one account (mirrors /adminreg semantics).
        if len(approved_rows) > 1:
            raise HTTPException(status_code=409,
                                detail="An admin profile can be held by one account only — "
                                       "unassign the extra holders first")
        if approved_rows and db.query(Admin).filter_by(
                telegram_id=approved_rows[0].telegram_id).first():
            raise HTTPException(status_code=409, detail="The holder is already an admin")

    # Impacts an admin must acknowledge before the switch goes through.
    impacts: dict = {}
    if ptype == "leader":
        refs = [r.id for r in rows]
        concerns = db.query(LeaderConcern).filter(
            LeaderConcern.leader_profile_id == payload.pid).count()
        tasks = 0
        if refs:
            concerns += (
                db.query(LeaderConcern)
                .filter(LeaderConcern.leader_profile_id.is_(None),
                        LeaderConcern.leader_role_ref.in_(refs)).count()
            )
            tasks = db.query(LeaderTask).filter(LeaderTask.leader_role_ref.in_(refs)).count()
        if concerns:
            impacts["concerns"] = concerns
        if tasks:
            impacts["tasks"] = tasks
        if new_role == "supervisor":
            # This is the one switch that DESTROYS the profile row: the identity
            # moves into `managers`, so the filed checklist hanging off the old
            # role_profiles id cannot come along (see `_purge_leader_profile`).
            # Every other target keeps the row and only changes its role.
            impacts.update({k: v for k, v in _leader_footprint(db, payload.pid).items()
                            if k in _LEADER_DESTROYS})
    if ptype == "supervisor":
        if _manager_has_data(db, payload.pid):
            impacts["unit_archive"] = True
        else:
            impacts["unit_delete"] = True
            n_leaders = db.query(RoleProfile).filter_by(
                role="leader", manager_id=payload.pid).count()
            if n_leaders:
                impacts["unit_leaders"] = n_leaders
    if impacts and not payload.confirm:
        raise HTTPException(status_code=409, detail={"code": "confirm_required", **impacts})

    # ── target entity ──
    if new_role == "supervisor":
        db.add(Manager(id=payload.verifix_id, name=name, shift=payload.shift, archived=False))
        db.flush()
        target_profile = None
        target_role_id = payload.verifix_id
    else:
        if ptype == "supervisor":
            target_profile = RoleProfile(role=new_role, name=name)
            db.add(target_profile)
        else:
            target_profile = p
            target_profile.role = new_role
        target_profile.shift = payload.shift if new_role == "shift-manager" else None
        target_profile.manager_id = payload.manager_id if new_role == "leader" else None
        db.flush()
        if new_role == "leader":
            if payload.cells:
                _set_leader_cells(db, target_profile.id, payload.cells,
                                  by=caller.get("full_name"))
        else:
            # Leaving the leader role frees the profile's cells.
            _release_leader_cells(db, target_profile.id)
        target_role_id = payload.manager_id if new_role == "leader" else target_profile.id

    # ── migrate holders ──
    now = datetime.now(timezone.utc)
    if new_role == "admin":
        for r in rows:
            if r.status != "approved":
                _migrate_role_row(db, r, "admin", target_profile.id)
        for r in approved_rows:
            user = db.query(TelegramUser).filter_by(telegram_id=r.telegram_id).first()
            db.add(Admin(telegram_id=r.telegram_id, profile_id=target_profile.id,
                         language=(user.language if user else None) or "uz"))
            # The admins row is the binding — the role row goes away (see /adminreg).
            if user and user.active_role_ref == r.id:
                other = (
                    db.query(TelegramUserRole)
                    .filter(TelegramUserRole.telegram_id == r.telegram_id,
                            TelegramUserRole.status == "approved",
                            TelegramUserRole.id != r.id)
                    .first()
                )
                user.active_role_ref = other.id if other else None
            db.delete(r)
    else:
        for r in rows:
            _migrate_role_row(db, r, new_role, target_role_id,
                              target_role_id if new_role == "supervisor" else target_profile.id)
        for a in admin_holders:  # ptype == "admin": convert admins rows to role rows
            user = db.query(TelegramUser).filter_by(telegram_id=a.telegram_id).first()
            if not user:
                # Seeded admins have no telegram_users row — create the account shell.
                user = TelegramUser(telegram_id=a.telegram_id, full_name=name,
                                    role=new_role, role_id=target_role_id,
                                    status="approved", language=a.language or "uz")
                db.add(user)
            pkey = (f"{new_role}:"
                    f"{target_role_id if new_role == 'supervisor' else target_profile.id}")
            # By profile, not by (role, role_id): a unit-wide match would adopt
            # this holder's OTHER leader profile row and rename it to this one.
            row = find_role_row(db, a.telegram_id, new_role, target_role_id,
                                key=pkey, name=name)
            if row:
                row.full_name = name
                row.profile_key = pkey
                if row.status != "approved":
                    row.status, row.approved_at = "approved", now
            else:
                row = TelegramUserRole(telegram_id=a.telegram_id, role=new_role,
                                       role_id=target_role_id, full_name=name,
                                       profile_key=pkey,
                                       status="approved", approved_at=now)
                db.add(row)
            db.flush()
            if not user.active_role_ref:
                user.active_role_ref = row.id
            db.delete(a)

    # ── source cleanup ──
    if ptype == "supervisor":
        if impacts.get("unit_archive"):
            mgr.archived = True
        else:
            # No history: same cascade as delete — the unit's leader profiles go too.
            for lp in db.query(RoleProfile).filter_by(role="leader",
                                                      manager_id=payload.pid).all():
                for r in _bound_role_rows(db, "leader", lp.id):
                    _remove_role_row(db, r)
                _purge_leader_profile(db, lp.id)
                _purge_profile_key(db, "leader", lp.id)
                db.delete(lp)
            db.flush()
            db.delete(mgr)
    elif new_role == "supervisor":
        if ptype == "leader":
            _purge_leader_profile(db, p.id)   # or the FKs below hold the row down
        # NOT _purge_profile_key: this is the same PERSON continuing under a new
        # role, so their browser login moves to the new key (`_rekey_profile`
        # below), not revoked by a switch nobody said would sign them out.
        db.delete(p)  # the identity now lives in the managers row

    new_id = target_role_id if new_role == "supervisor" else target_profile.id
    _rekey_profile(db, profile_key(ptype, payload.pid), profile_key(new_role, new_id))
    db.commit()
    _links_changed()
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.role_switched",
                    details=[("profile", name),
                             ("count", len(approved_rows))],
                    changes=[("role", tv("role." + ptype), tv("role." + new_role))])
    action_log.enrich(
        target_kind="profile", target_id=profile_key(new_role, new_id),
        target_name=name,
        unit_id=new_id if new_role == "supervisor" else (
            payload.manager_id if new_role == "leader" else None),
        details=[("profile", name), ("count", len(approved_rows))],
        changes=[("role", ptype, new_role)],
    )
    return {"ok": True, "role": new_role, "id": new_id}


# ── Admin: delete / unassign ──────────────────────────────────────────────────

@router.delete("/admin/{ptype}/{pid}")
def admin_delete_profile(ptype: str, pid: int, confirm: bool = False,
                         db: Session = Depends(get_db),
                         caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Delete one profile, taking its dependencies with it.

    A leader profile that has ever filed a checklist cannot simply be dropped —
    see the treatment table above `_purge_leader_profile`. When the delete would
    destroy filed work, the first call answers 409 {"code": "confirm_required",
    ...counts} and the caller re-sends it with ?confirm=1, so an admin is told
    what the button costs BEFORE it costs it instead of after."""
    _deny_admin_profile(caller, ptype)
    admin_guard.guard_admin_profile(db, caller, ptype, pid)
    if ptype not in PROFILE_TYPES:
        raise HTTPException(status_code=400, detail="Invalid profile type")

    if ptype == "supervisor":
        mgr = db.query(Manager).filter_by(id=pid).first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Unit not found")
        mgr_name = mgr.name
        for r in _bound_role_rows(db, "supervisor", pid):
            _remove_role_row(db, r)
        if _manager_has_data(db, pid):
            mgr.archived = True   # history stays queryable; unit leaves pickers/dashboards
            db.commit()
            _links_changed()
            alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.deleted",
                            details=[("role", tv("role.supervisor")), ("profile", mgr_name)],
                            changes=[("status", None, tv("v.archived"))])
            action_log.enrich(
                target_kind="profile", target_id=profile_key("supervisor", pid),
                target_name=mgr_name, unit_id=pid, unit_name=mgr_name,
                details=[("role", "supervisor"), ("profile", mgr_name)],
                changes=[("status", None, "archived")],
            )
            return {"ok": True, "archived": True}
        # No history: take the unit's leader profiles (and their bindings) along.
        for lp in db.query(RoleProfile).filter_by(role="leader", manager_id=pid).all():
            for r in _bound_role_rows(db, "leader", lp.id):
                _remove_role_row(db, r)
            _purge_leader_profile(db, lp.id)
            _purge_profile_key(db, "leader", lp.id)
            db.delete(lp)
        _purge_profile_key(db, "supervisor", pid)
        db.delete(mgr)
        try:
            db.commit()
            _links_changed()
        except IntegrityError:
            # `_manager_has_data` lists the tables that make a unit HISTORY, not
            # every table that references it: config the tab never asks about
            # (cells, per-unit task settings, setup times) can still hold the
            # row down. Archiving is the answer this endpoint already gives a
            # unit it may not delete — far better than the 500 the raised
            # constraint would otherwise become.
            db.rollback()
            mgr = db.query(Manager).filter_by(id=pid).first()
            if not mgr:
                raise
            # The rollback took the binding removals with it — re-apply them, so
            # an archive reached this way looks exactly like the one above.
            for r in _bound_role_rows(db, "supervisor", pid):
                _remove_role_row(db, r)
            mgr.archived = True
            db.commit()
            _links_changed()
            alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.deleted",
                            details=[("role", tv("role.supervisor")), ("profile", mgr_name)],
                            changes=[("status", None, tv("v.archived"))])
            action_log.enrich(
                target_kind="profile", target_id=profile_key("supervisor", pid),
                target_name=mgr_name, unit_id=pid, unit_name=mgr_name,
                details=[("role", "supervisor"), ("profile", mgr_name)],
                changes=[("status", None, "archived")],
            )
            return {"ok": True, "archived": True}
        alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.deleted",
                        details=[("role", tv("role.supervisor")), ("profile", mgr_name)])
        action_log.enrich(
            target_kind="profile", target_id=profile_key("supervisor", pid),
            target_name=mgr_name, unit_id=pid, unit_name=mgr_name,
            details=[("role", "supervisor"), ("profile", mgr_name)],
        )
        return {"ok": True, "archived": False}

    p = db.query(RoleProfile).filter_by(id=pid).first()
    if not p or p.role != ptype:
        raise HTTPException(status_code=404, detail="Profile not found")

    # Filed work dies with a leader profile and nothing brings it back, so the
    # count is put in front of the admin before the delete, not in the log after.
    footprint = _leader_footprint(db, pid) if ptype == "leader" else {}
    if not confirm and any(footprint.get(k) for k in _LEADER_DESTROYS):
        raise HTTPException(status_code=409,
                            detail={"code": "confirm_required", **footprint})

    if ptype == "admin":
        holder = db.query(Admin).filter_by(profile_id=pid).first()
        if holder and db.query(Admin).count() <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove the last admin")
        if holder:
            db.delete(holder)
        # drop pending /adminreg requests for this profile
        for r in db.query(TelegramUserRole).filter_by(role="admin", role_id=pid).all():
            _remove_role_row(db, r)
    else:
        for r in _bound_role_rows(db, ptype, pid):
            _remove_role_row(db, r)

    if ptype == "leader":
        _purge_leader_profile(db, pid)
    _purge_profile_key(db, ptype, pid)
    p_name = p.name
    db.delete(p)
    db.commit()
    _links_changed()
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.deleted",
                    details=[("role", tv("role." + ptype)), ("profile", p_name)])
    log_details = [("role", ptype), ("profile", p_name)]
    if ptype == "leader":
        log_details += [(k, v) for k, v in footprint.items() if v]
    action_log.enrich(
        target_kind="profile", target_id=profile_key(ptype, pid),
        target_name=p_name, details=log_details,
    )
    return {"ok": True}


class UnassignPayload(BaseModel):
    ptype:       str
    pid:         int
    role_ref:    Optional[int] = None  # non-admin bindings
    telegram_id: Optional[int] = None  # admin bindings


@router.post("/admin/unassign")
def admin_unassign_profile(payload: UnassignPayload, db: Session = Depends(get_db),
                           caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    _deny_admin_profile(caller, payload.ptype)
    admin_guard.guard_admin_profile(db, caller, payload.ptype, payload.pid)
    if payload.ptype == "admin":
        holder = db.query(Admin).filter_by(telegram_id=payload.telegram_id,
                                           profile_id=payload.pid).first()
        if not holder:
            raise HTTPException(status_code=404, detail="Assignment not found")
        if db.query(Admin).count() <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove the last admin")
        db.delete(holder)
        # The removed admin's browser / app token carries `role: admin`: end it.
        web_auth.revoke_browser_sessions(db, profile_key("admin", payload.pid))
        db.commit()
        action_log.enrich(
            target_kind="profile", target_id=profile_key("admin", payload.pid),
            details=[("role", "admin"), ("user", payload.telegram_id)],
        )
        return {"ok": True}

    row = db.query(TelegramUserRole).filter_by(id=payload.role_ref).first()
    if not row:
        raise HTTPException(status_code=404, detail="Assignment not found")
    alert_details = [("role", tv("role." + row.role)),
                     ("profile", row.full_name),
                     ("account", row.telegram_id)]
    left_role, left_name, left_tid = row.role, row.full_name, row.telegram_id
    _remove_role_row(db, row)
    # Whoever held the profile keeps a browser / app token for up to a year that
    # names their account and the role: end it with the holder.
    web_auth.revoke_browser_sessions(db, profile_key(payload.ptype, payload.pid))
    db.commit()
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.unassigned",
                    details=alert_details)
    action_log.enrich(
        target_kind="profile", target_id=profile_key(payload.ptype, payload.pid),
        target_name=left_name,
        details=[("role", left_role), ("profile", left_name), ("user", left_tid)],
    )
    return {"ok": True}


# ── Web logins (username + password for the browser) ──────────────────────────
#
# A browser login belongs to the PROFILE, so it is managed here, in the row of
# the person it belongs to — not in a separate register that would drift out of
# step with the profiles it describes. Every new profile gets one as it is made
# (`web_auth.ensure_login`), and a profile with no Telegram holder signs in all
# the same (2026-11-28). A generated password is DM'd to the holders there are;
# with none, an admin reads it here and hands it over. No create/reset/bulk
# response carries it back.
#
# Reading one is a separate, deliberate act: `/admin/web-login/reveal`, one
# profile per call, ADMINS only, and audited. So running this tab still does not
# hand anyone a password list; asking for a specific person's password does, and
# leaves a line in the log saying who asked.

class WebLoginPayload(BaseModel):
    profile_key: str
    username: Optional[str] = None
    password: Optional[str] = None


class WebLoginBulkPayload(BaseModel):
    profile_keys: list[str]


def _web_guard(caller: dict, key: str, db: Optional[Session] = None) -> tuple[str, int]:
    """Resolve + authorize one profile key for web-login management.

    Reuses the escalation stop: someone running this tab through a grant may
    not mint a browser password for an ADMIN profile. Without it, a grantee
    could hand themselves an admin login by creating one and resetting it to a
    profile they hold."""
    role, ref = parse_profile_key(key)
    if not role or not ref or role not in PROFILE_TYPES:
        raise HTTPException(status_code=400, detail="Invalid profile")
    _deny_admin_profile(caller, role)
    if db is not None:
        # another admin's login — reveal, reset, impersonate, disable — is never
        # a regular admin's to touch (services/admin_guard.py)
        admin_guard.guard_admin_profile(db, caller, role, ref)
    return role, ref


def _web_row(db: Session, key: str) -> WebCredential:
    cred = db.query(WebCredential).filter(WebCredential.profile_key == key).first()
    if not cred:
        raise HTTPException(status_code=404, detail="No web login for this profile")
    return cred


def _web_state(db: Session, cred: WebCredential, key: str) -> dict:
    """One profile's web-login state. `deliverable`: a holder exists for the
    password to be DM'd to (with none, an admin hands it over)."""
    return {
        "username":      cred.username,
        "enabled":       bool(cred.enabled),
        "last_login_at": cred.last_login_at.isoformat() if cred.last_login_at else None,
        "locked":        web_auth.lock_seconds_left(cred) > 0,
        "deliverable":   bool(profile_holders(db, key)),
        "has_password":  bool(cred.password_enc),
    }


@router.post("/admin/web-login")
def admin_set_web_login(payload: WebLoginPayload, db: Session = Depends(get_db),
                        caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Create a browser login for a profile, or reset the password of an
    existing one. Either way the credential is DM'd to every holder there is.
    `no_holder` now means only a profile nothing can sign in as
    (`web_auth.session_identity`)."""
    key = payload.profile_key
    _web_guard(caller, key, db)

    name = profile_display_name(db, key)
    if not name:
        raise HTTPException(status_code=404, detail="Profile not found")
    if not web_auth.session_identity(db, key):
        raise HTTPException(status_code=400, detail="no_holder")

    cred = db.query(WebCredential).filter(WebCredential.profile_key == key).first()

    username = web_auth.normalize_username(payload.username or "") or (
        cred.username if cred else web_auth.suggest_username(db, name)
    )
    err = web_auth.username_error(username)
    if err:
        raise HTTPException(status_code=400, detail=err)
    clash = db.query(WebCredential).filter(WebCredential.username == username).first()
    if clash and (not cred or clash.id != cred.id):
        raise HTTPException(status_code=409, detail="username_taken")

    password = (payload.password or "").strip() or web_auth.generate_password()
    err = web_auth.password_error(password)
    if err:
        raise HTTPException(status_code=400, detail=err)

    if cred:
        cred.username = username
        web_auth.set_password(cred, password)
        # A reset ends every browser session that held the old password.
        cred.token_version = (cred.token_version or 1) + 1
        cred.enabled = True
        web_auth.clear_failures(db, cred)
        action = "weblogin.reset"
    else:
        cred = WebCredential(profile_key=key, username=username,
                             token_version=web_auth.new_token_version())
        web_auth.set_password(cred, password)
        db.add(cred)
        action = "weblogin.created"
    db.commit()

    sent = web_auth.dm_credentials(db, key, username, password)
    web_auth.audit(action.split(".")[1], caller, name, username, f"dm_sent={sent}")
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, action,
                    details=[("profile", name), ("login", username)])
    # One route, two acts — the row says which. The password itself never
    # enters details, changes or reason: only the NAME of the login does.
    action_log.enrich(
        action=action, target_kind="weblogin", target_id=key, target_name=name,
        details=[("profile", name), ("login", username), ("sent", bool(sent))],
    )
    return {"ok": True, "username": username, "sent": sent,
            "web": _web_state(db, cred, key)}


@router.post("/admin/web-login/reveal")
def admin_reveal_web_login(payload: WebLoginPayload, db: Session = Depends(get_db),
                           caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Read one profile's browser password back.

    ADMINS ONLY — a deliberate step narrower than the rest of this tab. Everything
    else here is grantable through ``admin.profiles.manage`` because it CHANGES a
    credential and is therefore visible to the person it belongs to (a reset
    arrives as a DM, a disable stops their login). Reading a password leaves no
    trace the owner can see, so it stays with the role that already answers for
    the whole platform rather than with a delegated one.

    Deliberately one profile per call, never a column on the register: a list
    endpoint would put every password in one response and in the browser's query
    cache, where this feature would stop being «look up a login» and start being
    «export the password file».

    Answers 200 with ``password: null`` when the credential predates the sealed
    copy (or SECRET_KEY was rotated) — the page then says «unknown» and offers a
    reset, which is the honest state. It never guesses.
    """
    key = payload.profile_key
    _web_guard(caller, key, db)
    if caller.get("role") != "admin":
        raise HTTPException(status_code=403, detail="admin_only")
    cred = _web_row(db, key)

    password = web_auth.open_password(cred.password_enc)
    # Audited like every other credential event — reading one is the only way to
    # use a login without touching it, so the trail has to record it too.
    pname = profile_display_name(db, key) or ""
    web_auth.audit("revealed", caller, pname,
                   cred.username, "known" if password else "unavailable")
    # WHO asked and WHOSE login — never the password, not even partially.
    action_log.enrich(
        target_kind="weblogin", target_id=key, target_name=pname,
        details=[("profile", pname), ("login", cred.username),
                 ("status", "known" if password else "unavailable")],
    )
    return {"ok": True, "username": cred.username, "password": password}


@router.post("/admin/web-login/impersonate")
def admin_impersonate_web_login(payload: WebLoginPayload, db: Session = Depends(get_db),
                                caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Open the platform AS this profile — the code half of it.

    ADMINS ONLY, the same step narrower than the rest of this tab that
    ``reveal`` takes, and for a stronger version of the same reason: reading a
    password hands somebody the ability to sign in as this person, and this IS
    that sign-in, without the password ever being typed. Everything else here
    CHANGES a credential and is therefore visible to its owner; this leaves the
    owner nothing to notice, so it stays with the role that already answers for
    the whole platform rather than with a delegated one.

    Nothing that could open a session is returned: the answer is a one-time code
    (see ``web_auth.mint_impersonation``), and only the tab that redeems it at
    ``/api/auth/web/impersonate`` is ever given a token.

    The login must EXIST and be ENABLED. A disabled login is an admin's standing
    decision that this profile may not be entered from a browser, and a door
    that ignored it would not be a shortcut past a password — it would be a
    shortcut past that decision.
    """
    key = payload.profile_key
    _web_guard(caller, key, db)
    if caller.get("role") != "admin":
        raise HTTPException(status_code=403, detail="admin_only")
    cred = _web_row(db, key)
    if not cred.enabled:
        raise HTTPException(status_code=403, detail="login_disabled")
    # Same refusal the login itself makes: with no approved holder there is no
    # (telegram_id, role, role_ref) tuple to BE, so there is nothing to open.
    if not web_auth.session_identity(db, key):
        raise HTTPException(status_code=400, detail="no_holder")

    pname = profile_display_name(db, key) or ""
    code = web_auth.mint_impersonation(key, cred.username, caller)
    # Audited exactly like a reveal — entering somebody's account without
    # touching it is the other way to use a login while leaving no mark on it.
    web_auth.audit("impersonated", caller, pname, cred.username)
    action_log.enrich(
        target_kind="weblogin", target_id=key, target_name=pname,
        details=[("profile", pname), ("login", cred.username)],
    )
    return {"ok": True, "code": code, "expires_in": web_auth.IMPERSONATE_TTL_SEC,
            "username": cred.username, "name": pname}


@router.post("/admin/web-login/bulk")
def admin_bulk_web_login(payload: WebLoginBulkPayload, db: Session = Depends(get_db),
                         caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Generate logins for everyone who does not have one yet — the rollout
    path. Profiles that already have a login are left ALONE (a bulk action must
    never silently reset a password someone is using), and profiles with no
    Telegram holder are reported back rather than skipped in silence."""
    created, skipped, no_holder = [], [], []
    # Names claimed within this batch are not in the DB yet, so collisions
    # between two new logins have to be tracked here as well.
    taken: set[str] = set()

    for key in payload.profile_keys:
        role, ref = parse_profile_key(key)
        if not role or not ref or role not in PROFILE_TYPES:
            continue
        if role == "admin" and not admin_guard.may_touch_admin_profile(db, caller, ref):
            continue
        if role == "admin" and caller.get("role") != "admin":
            continue
        name = profile_display_name(db, key)
        if not name:
            continue
        if db.query(WebCredential).filter(WebCredential.profile_key == key).first():
            skipped.append(name)
            continue
        if not web_auth.session_identity(db, key):
            no_holder.append(name)
            continue

        username = web_auth.suggest_username(db, name, taken)
        taken.add(username)
        password = web_auth.generate_password()
        cred = WebCredential(profile_key=key, username=username,
                             token_version=web_auth.new_token_version())
        web_auth.set_password(cred, password)
        db.add(cred)
        db.commit()
        web_auth.dm_credentials(db, key, username, password)
        web_auth.audit("created", caller, name, username, "bulk")
        created.append({"profile": name, "username": username})

    if created:
        alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "weblogin.bulk",
                        details=[("count", len(created))])
    # ONE row for the batch, with the counts — never one per login minted.
    action_log.enrich(
        target_kind="weblogin",
        details=[("total", len(payload.profile_keys)), ("count", len(created)),
                 ("skipped", len(skipped)), ("no_holder", len(no_holder))],
    )
    return {"ok": True, "created": created, "skipped": skipped, "no_holder": no_holder}


@router.put("/admin/web-login")
def admin_rename_web_login(payload: WebLoginPayload, db: Session = Depends(get_db),
                           caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Change the username without touching the password."""
    key = payload.profile_key
    _web_guard(caller, key, db)
    cred = _web_row(db, key)

    username = web_auth.normalize_username(payload.username or "")
    err = web_auth.username_error(username)
    if err:
        raise HTTPException(status_code=400, detail=err)
    clash = db.query(WebCredential).filter(WebCredential.username == username).first()
    if clash and clash.id != cred.id:
        raise HTTPException(status_code=409, detail="username_taken")

    old = cred.username
    pname = profile_display_name(db, key) or ""
    web_auth.audit("renamed", caller, pname, old,
                   f"new_login={username}")
    cred.username = username
    # Sessions carry the username as their handle, so a rename must re-key them
    # — bumping the version signs the old ones out rather than orphaning them.
    cred.token_version = (cred.token_version or 1) + 1
    db.commit()
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "weblogin.renamed",
                    changes=[("login", old, username)])
    action_log.enrich(
        target_kind="weblogin", target_id=key, target_name=pname,
        details=[("profile", pname)], changes=[("login", old, username)],
    )
    return {"ok": True, "web": _web_state(db, cred, key)}


@router.post("/admin/web-login/toggle")
def admin_toggle_web_login(payload: WebLoginPayload, db: Session = Depends(get_db),
                           caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Enable/disable browser access without destroying the credential — the
    reversible half of «this person should not be logging in from home»."""
    key = payload.profile_key
    _web_guard(caller, key, db)
    cred = _web_row(db, key)
    cred.enabled = not cred.enabled
    if not cred.enabled:
        cred.token_version = (cred.token_version or 1) + 1
    db.commit()
    pname = profile_display_name(db, key) or ""
    web_auth.audit("enabled" if cred.enabled else "disabled", caller,
                   pname, cred.username)
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE,
                    "weblogin.enabled" if cred.enabled else "weblogin.disabled",
                    details=[("login", cred.username)])
    action_log.enrich(
        target_kind="weblogin", target_id=key, target_name=pname,
        details=[("profile", pname), ("login", cred.username)],
        changes=[("enabled", not cred.enabled, bool(cred.enabled))],
    )
    return {"ok": True, "web": _web_state(db, cred, key)}


@router.post("/admin/web-login/revoke")
def admin_revoke_web_sessions(payload: WebLoginPayload, db: Session = Depends(get_db),
                              caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Sign out every browser holding this login, keeping the password valid —
    the answer to a laptop left logged in somewhere."""
    key = payload.profile_key
    _web_guard(caller, key, db)
    cred = _web_row(db, key)
    cred.token_version = (cred.token_version or 1) + 1
    db.commit()
    pname = profile_display_name(db, key) or ""
    web_auth.audit("sessions_revoked", caller, pname, cred.username)
    action_log.enrich(
        target_kind="weblogin", target_id=key, target_name=pname,
        details=[("profile", pname), ("login", cred.username)],
    )
    return {"ok": True, "web": _web_state(db, cred, key)}


@router.delete("/admin/web-login")
def admin_delete_web_login(payload: WebLoginPayload, db: Session = Depends(get_db),
                           caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    key = payload.profile_key
    _web_guard(caller, key, db)
    cred = _web_row(db, key)
    username = cred.username
    pname = profile_display_name(db, key) or ""
    web_auth.audit("deleted", caller, pname, username)
    db.delete(cred)
    db.commit()
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "weblogin.deleted",
                    details=[("login", username)])
    action_log.enrich(
        target_kind="weblogin", target_id=key, target_name=pname,
        details=[("profile", pname), ("login", username)],
    )
    return {"ok": True}


# ── Profile photos ────────────────────────────────────────────────────────────

_AVATAR_MAX_BYTES = 10 * 1024 * 1024


def _photo_version(row: ProfilePhoto) -> int:
    return int(row.updated_at.timestamp()) if row.updated_at else 1


@router.get("/photo-versions")
def profile_photo_versions(roles: str = "leader,supervisor",
                           db: Session = Depends(get_db),
                           _: dict = Depends(_caller)) -> dict:
    """Every profile of these roles that HAS a photo → its photo version, so a
    board drawn from names (the /leaders ranking) can show each person's face
    without a key per row in its own payload. Any approved session may read it,
    for the reason the bytes behind it are open (`/photo/{key}`); a profile
    with no photo is absent, and is therefore never asked for bytes."""
    wanted = [r for r in (s.strip() for s in roles.split(",")) if r in PROFILE_TYPES]
    if not wanted:
        return {"versions": {}}
    q = db.query(ProfilePhoto.profile_key, ProfilePhoto.updated_at).filter(
        or_(*[ProfilePhoto.profile_key.like(f"{r}:%") for r in wanted]))
    return {"versions": {k: int(ts.timestamp()) if ts else 1 for k, ts in q.all()}}


@router.get("/photo/{key}")
def get_profile_photo(key: str, s: Optional[int] = None,
                      db: Session = Depends(get_db),
                      _: dict = Depends(_caller)):
    """One profile's avatar bytes. Any approved session may read it — photos
    are org-internal exactly like the names they sit next to. The frontend
    fetches this as a blob (the auth headers ride along) and names the photo's
    version in the URL (``?v=``), so the browser may keep the answer for good:
    this is the ONE /api route whose ``Cache-Control`` reaches the browser
    (`main.NoStoreAPIMiddleware`) — until 2026-11-13 it was overwritten with
    ``no-store`` like every other, and every face was downloaded again in
    every session.

    ``s`` is the size the caller draws at, in px: the answer is the photo
    scaled to the smallest served size that covers it (`profile_photo.sized`),
    the stored picture without it.

    Named ``get_…`` so the module `profile_photo` keeps its name in here: as
    ``profile_photo`` this function shadowed it, and `admin_set_photo` below
    called `.store` on a function."""
    side = profile_photo.snap(s)
    if side is None:
        row = db.query(ProfilePhoto).filter_by(profile_key=key).first()
        if not row:
            raise HTTPException(status_code=404, detail="No photo")
        data, mime = row.data, row.mime
    else:
        # The version first, without the bytes: a size already made needs none.
        head = (db.query(ProfilePhoto.updated_at, ProfilePhoto.mime)
                .filter_by(profile_key=key).first())
        if head is None:
            raise HTTPException(status_code=404, detail="No photo")
        data = profile_photo.sized(
            key, head.updated_at, side,
            lambda: db.query(ProfilePhoto.data).filter_by(profile_key=key).scalar())
        if data is None:
            raise HTTPException(status_code=404, detail="No photo")
        mime = head.mime
    return Response(
        content=data,
        media_type=mime or "image/jpeg",
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


@router.post("/admin/photo")
def admin_set_photo(profile_key: str = Form(...), file: UploadFile = File(...),
                    db: Session = Depends(get_db),
                    caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    """Set (or replace) a profile's photo. Admin surface only — users see their
    photo on /profile but the upload lives with the identity register.

    The stored bytes are NEVER the upload: the image is decoded, EXIF-rotated,
    centre-cropped square and re-encoded to a ≤512px JPEG, which both bounds the
    row size and strips anything a crafted file might carry."""
    role, ref = parse_profile_key(profile_key)
    if not role or not ref or role not in PROFILE_TYPES:
        raise HTTPException(status_code=400, detail="Invalid profile")
    _deny_admin_profile(caller, role)
    admin_guard.guard_admin_profile(db, caller, role, ref)
    name = profile_display_name(db, profile_key)
    if not name:
        raise HTTPException(status_code=404, detail="Profile not found")

    content = file.file.read(_AVATAR_MAX_BYTES + 1)
    if len(content) > _AVATAR_MAX_BYTES:
        raise HTTPException(status_code=400, detail="photo_too_large")
    validate_avatar(file, content)
    try:
        img = Image.open(BytesIO(content))
        img = ImageOps.exif_transpose(img)
        img = img.convert("RGB")
    except Exception:
        raise HTTPException(status_code=400, detail="invalid_image")

    row = profile_photo.store(db, profile_key, profile_photo.square_jpeg(img))
    _photo_mark(db, role, ref, keep=True)
    db.commit()
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.photo_set",
                    details=[("profile", name)])
    action_log.enrich(target_kind="profile", target_id=profile_key,
                      target_name=name, details=[("role", role), ("profile", name)])
    return {"ok": True, "photo_ver": _photo_version(row)}


class PhotoDeletePayload(BaseModel):
    profile_key: str


def _photo_mark(db: Session, role: str, ref, *, keep: bool) -> None:
    """What the Verifix sync may do with this profile's photo: a person's
    upload is theirs (`photo_kept`, never replaced); a deleted photo hands the
    profile back to Verifix's (the next pass sets it again)."""
    try:
        rid = int(ref)
    except (TypeError, ValueError):
        return
    row = (db.query(Manager).filter_by(id=rid).first() if role == "supervisor"
           else db.query(RoleProfile).filter_by(id=rid, role=role).first())
    if row is None:
        return
    meta = dict(row.vfx_meta or {})
    meta.pop("photo_set", None)
    if keep:
        meta["photo_kept"] = True
    else:
        meta.pop("photo_kept", None)
    row.vfx_meta = meta or None


@router.delete("/admin/photo")
def admin_delete_photo(payload: PhotoDeletePayload, db: Session = Depends(get_db),
                       caller: dict = Depends(require_cap(CAP_PROFILES_MANAGE))):
    role, ref = parse_profile_key(payload.profile_key)
    if not role or not ref or role not in PROFILE_TYPES:
        raise HTTPException(status_code=400, detail="Invalid profile")
    _deny_admin_profile(caller, role)
    admin_guard.guard_admin_profile(db, caller, role, ref)
    row = db.query(ProfilePhoto).filter_by(profile_key=payload.profile_key).first()
    if not row:
        raise HTTPException(status_code=404, detail="No photo")
    db.delete(row)
    _photo_mark(db, role, ref, keep=False)
    db.commit()
    pname = profile_display_name(db, payload.profile_key) or payload.profile_key
    alert_grant_use(db, caller, CAP_PROFILES_MANAGE, "profile.photo_removed",
                    details=[("profile", pname)])
    action_log.enrich(target_kind="profile", target_id=payload.profile_key,
                      target_name=pname, details=[("role", role), ("profile", pname)])
    return {"ok": True}


# ── Registration options (pre-login, Telegram-initData-gated) ─────────────────

class RegistrationOptionsPayload(BaseModel):
    init_data: str
    reg_token: Optional[str] = None  # bot-signed ?rt= from the register button


@router.post("/registration-options")
def registration_options(payload: RegistrationOptionsPayload, db: Session = Depends(get_db)):
    """Name lists for the registration pickers. Gated so anonymous web
    visitors get 401 (per the privacy decision). Two accepted credentials:
    Telegram initData (menu/inline/direct-link launches), or the bot-signed
    reg_token — the register page opens from a keyboard button (required for
    sendData()) and keyboard-button launches never receive initData."""
    # The details are codes the register page turns into the reader's reason
    # (pages/Login.jsx `REFUSALS`): an old button and a page opened outside the
    # bot need different words, and «retry» fixes neither.
    if payload.init_data and payload.init_data != "__dev__":
        if not _validate_init_data(payload.init_data):
            raise HTTPException(status_code=401, detail="reg_initdata_invalid")
    elif payload.reg_token:
        if not validate_reg_token(payload.reg_token):
            raise HTTPException(status_code=401, detail="reg_link_expired")
    elif not settings.dev_auth:
        raise HTTPException(status_code=401, detail="reg_no_proof")

    managers = (
        db.query(Manager)
        .filter(Manager.archived.is_(False))
        .order_by(Manager.shift, Manager.name)
        .all()
    )
    mgr_names = {m.id: m.name for m in managers}
    mgr_shifts = {m.id: m.shift for m in managers}

    # archived units keep their leaders out of the picker
    leader_profiles = [
        p for p in db.query(RoleProfile)
        .filter(RoleProfile.role == "leader", RoleProfile.ended_on.is_(None))
        .order_by(RoleProfile.name).all()
        if p.manager_id in mgr_names
    ]
    leaders: dict[str, list[str]] = {}
    for p in leader_profiles:
        leaders.setdefault(mgr_names[p.manager_id], []).append(p.name)

    top_profiles = (
        db.query(RoleProfile).filter(RoleProfile.role == "top-manager")
        .order_by(RoleProfile.name).all()
    )
    shift_profiles = (
        db.query(RoleProfile).filter(RoleProfile.role == "shift-manager")
        .order_by(RoleProfile.shift, RoleProfile.name).all()
    )

    # «Kutish mas'uli» — the person answerable for an ojidaniya category. A
    # pre-created profile claimed by NAME like the two manager tiers; WHICH
    # categories they own is an admin's decision on «Kutish mas'ullari» and is
    # deliberately not asked here (services/idle_scope).
    idle_owner_profiles = (
        db.query(RoleProfile).filter(RoleProfile.role == "idle-owner")
        .order_by(RoleProfile.name).all()
    )

    # Guest profiles without an approved holder are offered for re-claiming in
    # the registration picker. Guest names are NOT unique — a typed name always
    # gets its own fresh profile, so there is no taken-name list to check.
    guest_profiles = (
        db.query(RoleProfile).filter(RoleProfile.role == "guest")
        .order_by(RoleProfile.name).all()
    )

    # Every approved holder in ONE scan. profile_holders() is the canonical
    # predicate but costs a query or two per profile — a few hundred
    # round-trips here — so its rules are reproduced in bulk below.
    approved = (
        db.query(TelegramUserRole)
        .filter(TelegramUserRole.status == "approved").all()
    )
    # The re-claim picker offers only guest profiles NOBODY has a request on:
    # «no approved holder» listed every waiting and refused request too, which
    # on 9 Nov 2026 was 27 job seekers' full names, shown to anyone who
    # pressed Start (docs/registration.md). A guest re-trying their own
    # refused request types their name — the bot re-uses their profile.
    claimed_guest_ids = {
        rid for (rid,) in db.query(TelegramUserRole.role_id)
        .filter(TelegramUserRole.role == "guest").all()
    }
    held_direct: set[tuple[str, int]] = set()
    held_leader_keys: set[str] = set()
    held_leader_named: set[tuple[int, str]] = set()
    for r in approved:
        if r.role == "leader":
            # A leader row's role_id is the BRIGADIR's unit, shared by every
            # leader in it, so the profile is named by the stamped key — or,
            # on unstamped legacy rows, by full_name.
            if r.profile_key:
                held_leader_keys.add(r.profile_key)
            elif r.full_name:
                held_leader_named.add((r.role_id, r.full_name))
        elif r.role_id is not None:
            key = f"{r.role}:{r.role_id}"
            if not r.profile_key or r.profile_key == key:
                held_direct.add((r.role, r.role_id))

    # Per-language spellings, so the search matches whatever script is typed.
    # role_profiles carry name_* columns; managers have none, so a supervisor's
    # other spellings live only in the legacy name.<canonical> overrides.
    canonicals = ({m.name for m in managers} |
                  {p.name for p in leader_profiles + top_profiles + shift_profiles
                   + idle_owner_profiles})
    tr_names: dict[str, dict[str, str]] = {}
    if canonicals:
        tr_keys = {f"name.{n}": n for n in canonicals}
        for t in db.query(Translation).filter(Translation.key.in_(list(tr_keys))).all():
            val = (t.value or "").strip()
            if val and t.lang in ("uz_cyrl", "ru", "en"):
                tr_names.setdefault(tr_keys[t.key], {})[t.lang] = val

    def _names(canonical: str, prof: Optional[RoleProfile] = None) -> dict[str, str]:
        """Columns first, legacy translation overrides second — the same
        resolution order tl() renders by."""
        out: dict[str, str] = {}
        if prof is not None:
            for lang, col in (("uz_cyrl", prof.name_uz_cyrl),
                              ("ru", prof.name_ru), ("en", prof.name_en)):
                if col and col.strip():
                    out[lang] = col.strip()
        for lang, val in tr_names.get(canonical, {}).items():
            out.setdefault(lang, val)
        return out

    # The name-first catalogue: one flat row per claimable profile. The page
    # searches names instead of asking for a role first, so somebody who
    # cannot name their own role can no longer file under the wrong one —
    # their name simply does not exist under any other role. Guests are
    # deliberately absent: that path is for people who are NOT staff.
    entries = [
        {
            "key": f"supervisor:{m.id}", "role": "supervisor", "name": m.name,
            "names": _names(m.name), "shift": m.shift, "supervisor": None,
            "taken": ("supervisor", m.id) in held_direct,
        }
        for m in managers
    ] + [
        {
            "key": f"leader:{p.id}", "role": "leader", "name": p.name,
            "names": _names(p.name, p), "shift": mgr_shifts.get(p.manager_id),
            "supervisor": mgr_names.get(p.manager_id),
            "taken": (f"leader:{p.id}" in held_leader_keys
                      or (p.manager_id, p.name) in held_leader_named),
        }
        for p in leader_profiles
    ] + [
        {
            "key": f"shift-manager:{p.id}", "role": "shift-manager", "name": p.name,
            "names": _names(p.name, p), "shift": p.shift, "supervisor": None,
            "taken": ("shift-manager", p.id) in held_direct,
        }
        for p in shift_profiles
    ] + [
        {
            "key": f"top-manager:{p.id}", "role": "top-manager", "name": p.name,
            "names": _names(p.name, p), "shift": None, "supervisor": None,
            "taken": ("top-manager", p.id) in held_direct,
        }
        for p in top_profiles
    ] + [
        {
            "key": f"idle-owner:{p.id}", "role": "idle-owner", "name": p.name,
            "names": _names(p.name, p), "shift": None, "supervisor": None,
            "taken": ("idle-owner", p.id) in held_direct,
        }
        for p in idle_owner_profiles
    ]

    return {
        # Legacy per-role lists — kept so a cached older bundle still renders
        # during the seconds between the static swap and the backend restart.
        "top_managers": [p.name for p in top_profiles],
        "shift_managers": [{"name": p.name, "shift": p.shift} for p in shift_profiles],
        "supervisors": [{"name": m.name, "shift": m.shift} for m in managers],
        "leaders": leaders,
        "guests": [
            {"id": p.id, "name": p.name}
            for p in guest_profiles if p.id not in claimed_guest_ids
        ],
        "entries": entries,
        # Where /login sends a job seeker ({text, link}; link null for a phone).
        "hr_contact": hr_contact.payload(db),
    }


# ── Self-service: my profile names ────────────────────────────────────────────

@router.get("/mine")
def my_profiles(caller: dict = Depends(_caller), db: Session = Depends(get_db)):
    """The caller's approved profiles with their canonical names and stored
    per-language overrides — the settings-modal name editor's data source."""
    tid = int(caller["sub"])
    entries = []

    for r in (
        db.query(TelegramUserRole)
        .filter_by(telegram_id=tid, status="approved")
        .order_by(TelegramUserRole.id)
        .all()
    ):
        if r.role == "admin":
            continue  # surfaced via the admins-table entry below
        entries.append({
            "kind": "role", "role": r.role, "role_ref": r.id, "canonical": r.full_name,
        })

    admin_row = db.query(Admin).filter_by(telegram_id=tid).first()
    if admin_row and admin_row.profile_id:
        p = db.query(RoleProfile).filter_by(id=admin_row.profile_id, role="admin").first()
        if p:
            entries.append({"kind": "admin", "role": "admin",
                            "role_ref": None, "canonical": p.name})

    names = {e["canonical"] for e in entries if e["canonical"]}
    overrides: dict[str, dict[str, str]] = {n: {} for n in names}
    if names:
        keys = [f"name.{n}" for n in names]
        for t in db.query(Translation).filter(Translation.key.in_(keys)).all():
            overrides[t.key[len("name."):]][t.lang] = t.value
    for e in entries:
        e["overrides"] = overrides.get(e["canonical"], {})
    return {"profiles": entries}


class MyNamePayload(BaseModel):
    kind:      str                       # "role" | "admin"
    role_ref:  Optional[int] = None      # kind="role"
    name:      Optional[str] = None      # new canonical (uz) — rename cascade
    overrides: Optional[dict[str, str]] = None  # lang → display ("" clears)


@router.put("/mine")
def update_my_name(payload: MyNamePayload, caller: dict = Depends(_caller),
                   db: Session = Depends(get_db)):
    """Self-service rename: users edit their own profile's canonical name and
    per-language display variants once approved. Immediate, app-wide."""
    tid = int(caller["sub"])

    if payload.kind == "admin":
        admin_row = db.query(Admin).filter_by(telegram_id=tid).first()
        if not admin_row or not admin_row.profile_id:
            raise HTTPException(status_code=403, detail="No admin profile")
        p = db.query(RoleProfile).filter_by(id=admin_row.profile_id).first()
        if not p:
            raise HTTPException(status_code=404, detail="Profile not found")
        was = p.name
        if payload.name is not None:
            _rename_profile(db, "admin", p.id, payload.name)
        if payload.overrides:
            _apply_overrides(db, p.name, payload.overrides)
        db.commit()
        action_log.enrich(
            target_kind="profile", target_id=profile_key("admin", p.id),
            target_name=p.name, details=[("role", "admin")],
            changes=[("name", was, p.name)] if p.name != was else None,
        )
        return {"ok": True, "canonical": p.name}

    row = db.query(TelegramUserRole).filter_by(id=payload.role_ref, telegram_id=tid).first()
    if not row or row.status != "approved":
        raise HTTPException(status_code=403, detail="Not your approved profile")

    canonical = row.full_name
    was = canonical
    if payload.name is not None and (payload.name or "").strip() != canonical:
        if row.role == "supervisor":
            _rename_profile(db, "supervisor", row.role_id, payload.name)
        elif row.role in ("shift-manager", "top-manager", "guest", "idle-owner"):
            if row.role_id:
                _rename_profile(db, row.role, row.role_id, payload.name)
            else:  # legacy row without a profile — rename the row itself
                _rekey_name_overrides(db, canonical, payload.name.strip())
                row.full_name = payload.name.strip()
        else:  # leader — bind via (manager_id, name)
            p = db.query(RoleProfile).filter_by(
                role="leader", manager_id=row.role_id, name=canonical,
            ).first()
            if p:
                _rename_profile(db, "leader", p.id, payload.name)
            else:
                _rekey_name_overrides(db, canonical, payload.name.strip())
                row.full_name = payload.name.strip()
        db.refresh(row)
        canonical = row.full_name

    if payload.overrides:
        _apply_overrides(db, canonical, payload.overrides)
    db.commit()
    log_details = [("role", row.role), ("profile", canonical)]
    if payload.overrides:
        log_details.append(("language", ", ".join(sorted(payload.overrides))))
    action_log.enrich(
        target_kind="profile",
        target_id=profile_key(row.role, row.role_id) if row.role != "leader" else None,
        target_name=canonical,
        unit_id=row.role_id if row.role == "leader" else None,
        details=log_details,
        changes=[("name", was, canonical)] if canonical != was else None,
    )
    return {"ok": True, "canonical": canonical}


# ── Self-service: my profile card (/profile page) ─────────────────────────────

def _factory_dict(f: Optional[Factory]) -> Optional[dict]:
    if not f:
        return None
    return {"code": f.code, "name_uz": f.name_uz, "name_uz_cyrl": f.name_uz_cyrl,
            "name_ru": f.name_ru, "name_en": f.name_en}


def _cell_dict(c: Cell) -> dict:
    # id rides along so the profile page's cell chips can link to /cells/:id.
    return {"id": c.id, "verifix_code": c.verifix_code, "sap_code": c.sap_code,
            "wc_group": c.wc_group,
            "name_workshop_uz": c.name_workshop_uz,
            "name_workshop_uz_cyrl": c.name_workshop_uz_cyrl,
            "name_workshop_ru": c.name_workshop_ru,
            "name_workshop_en": c.name_workshop_en}


@router.get("/me/details")
def my_profile_details(caller: dict = Depends(_caller), db: Session = Depends(get_db)):
    """Everything the /profile page shows about the caller's ACTIVE profile.

    Read-only by design: the page's edit surface is admin-only, and the one
    thing a user changes themselves (the web password) has its own endpoint.
    Resolved live from the profile so a rename or reassignment shows up on the
    next open, never from a JWT snapshot.
    """
    key = viewer_profile_key(db, caller)
    role = caller.get("role")
    out = {
        "role": role,
        "profile_key": key,
        "name": caller.get("full_name"),
        "names": {},
        "shift": None,
        "unit": None,
        "cells": [],
        "verifix_id": None,
        "factory": None,
        "holders": [],
        "web": None,
        "photo_ver": None,
    }
    if not key:
        return out  # legacy unresolvable identity — JWT basics only

    ptype, ref = parse_profile_key(key)
    canonical = out["name"]
    factory_id = None

    if ptype == "supervisor":
        m = db.query(Manager).filter_by(id=ref).first()
        if m:
            canonical = m.name
            out.update(shift=m.shift, verifix_id=m.id)
            factory_id = m.factory_id
    else:
        p = db.query(RoleProfile).filter_by(id=ref).first()
        if p:
            canonical = p.name
            out["names"] = {"uz_cyrl": p.name_uz_cyrl or "", "ru": p.name_ru or "",
                            "en": p.name_en or ""}
            if ptype == "shift-manager":
                out["shift"] = p.shift
            if ptype == "top-manager" and p.factory_id:
                factory_id = p.factory_id       # the plant they are pinned to
            if ptype == "leader" and p.manager_id:
                m = db.query(Manager).filter_by(id=p.manager_id).first()
                if m:
                    out["unit"] = m.name
                    out["shift"] = m.shift
                    factory_id = m.factory_id
                from app.services import cell_archive
                out["cells"] = [            # an archived cell is no longer theirs
                    _cell_dict(c) for c in db.query(Cell)
                    .filter(Cell.leader_id == p.id, cell_archive.alive_clause())
                    .order_by(Cell.verifix_code).all()
                ]

    out["name"] = canonical

    # Per-language display names: profile columns first, the legacy
    # translation overrides second — the same resolution tl() renders by.
    if canonical:
        for t in db.query(Translation).filter(Translation.key == f"name.{canonical}").all():
            if t.lang in ("uz_cyrl", "ru", "en") and not out["names"].get(t.lang):
                out["names"][t.lang] = t.value

    if factory_id:
        out["factory"] = _factory_dict(db.query(Factory).filter_by(id=factory_id).first())

    me = int(caller["sub"])
    holder_ids = profile_holders(db, key)
    if holder_ids:
        users = {u.telegram_id: u for u in db.query(TelegramUser)
                 .filter(TelegramUser.telegram_id.in_(holder_ids)).all()}
        out["holders"] = [{
            "telegram_id": tid,
            "tg_name": users[tid].tg_name if tid in users else None,
            "username": users[tid].username if tid in users else None,
            "is_me": tid == me,
            # Same reachability flag the Profiles tab shows — a person sharing a
            # profile can see that their colleague's account gets no DMs.
            "dm_ok": users[tid].dm_failed_at is None if tid in users else True,
            "status": "approved",
        } for tid in holder_ids]

    cred = db.query(WebCredential).filter_by(profile_key=key).first()
    if cred:
        out["web"] = {
            "username": cred.username,
            "enabled": bool(cred.enabled),
            "locked": web_auth.lock_seconds_left(cred) > 0,
            "last_login_at": cred.last_login_at.isoformat() if cred.last_login_at else None,
        }

    photo = db.query(ProfilePhoto).filter_by(profile_key=key).first()
    if photo:
        out["photo_ver"] = _photo_version(photo)
    return out
