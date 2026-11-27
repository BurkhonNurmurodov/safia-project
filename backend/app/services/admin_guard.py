"""Who may act on an ADMIN — the one answer for every door that touches one.

Two kinds of admin (2026-11-27, the operator): regular admins, and the
OWNERS of the platform (`super_admins`, seeded by account). Between regular
admins nothing changes on ordinary pages, but on PERMISSIONS and PROFILES no
admin acts on another: nobody logs in as another admin, reads or resets their
browser password, edits, deletes or unassigns their admin profile, changes
its photo, writes their grants or undoes their profile/permission actions.
An owner may do all of that to a regular admin — never to another owner —
and only an owner makes somebody an admin or takes it away.

Regular admins are never told owners exist: no response to them carries the
word, a refusal reads like the admin-vs-admin rule it also is, and the owners'
own record is kept out of everything «Yordamchi» reads (docs/plan-owners.md).

`is_owner` asks the ACCOUNT behind a real admin session; an impersonated
session (`imp`) is never an owner's, whoever opened it.
"""
from __future__ import annotations

import time
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Admin, AdminBlock, SuperAdmin

# The first owners, by Telegram account — seeded once (startup.seed_owners):
# Burxon Nurmurodov (admin profile 17) and Abbos Mustafakulov (14), as
# production's `admins` names them on 2026-11-27.
SEED = (6302307151, 811884943)

_TTL = 30.0
_cache: dict = {"at": 0.0, "ids": frozenset()}

# The refusal every regular admin meets at another admin's profile. It states
# the rule they live under and nothing more.
REFUSAL = "Another admin's profile cannot be changed"


def owners(db: Session) -> frozenset[int]:
    """The owners' Telegram ids — read at most every `_TTL` seconds (every
    request through a guard asks)."""
    now = time.monotonic()
    if now - _cache["at"] > _TTL:
        _cache["ids"] = frozenset(t for (t,) in db.query(SuperAdmin.telegram_id).all())
        _cache["at"] = now
    return _cache["ids"]


def forget() -> None:
    """Drop the caches (after a write to `super_admins` or `admin_blocks`)."""
    _cache["at"] = 0.0
    _blocks["at"] = 0.0


# ── blocks: rights an owner switched off for a regular admin ─────────────────

ALL = "*"     # the target meaning every regular admin, later ones included
_blocks: dict = {"at": 0.0, "rows": {}}


def blocks(db: Session) -> dict[str, frozenset]:
    """{target: caps} — read at most every `_TTL` seconds (asked on every
    request an admin makes through a guard)."""
    now = time.monotonic()
    if now - _blocks["at"] > _TTL:
        rows: dict[str, set] = {}
        for b in db.query(AdminBlock).all():
            rows.setdefault(b.target, set()).add(b.capability)
        _blocks["rows"] = {k: frozenset(v) for k, v in rows.items()}
        _blocks["at"] = now
    return _blocks["rows"]


def blocked_caps(db: Session, payload: Optional[dict]) -> frozenset:
    """The rights switched off for this admin session — none for a non-admin
    and none for an owner's own session. An impersonated session is the
    impersonated admin's, blocks included."""
    if not payload or payload.get("role") != "admin":
        return frozenset()
    tid = _tid(payload)
    if tid is None or (tid in owners(db) and not payload.get("imp")):
        return frozenset()
    rows = blocks(db)
    if not rows:
        return frozenset()
    return rows.get(ALL, frozenset()) | rows.get(str(tid), frozenset())


def blocked_pages(db: Session, payload: Optional[dict]) -> set[str]:
    """The pages whose `page.view.<page>` is switched off for this admin."""
    return {c[len("page.view."):] for c in blocked_caps(db, payload) if c.startswith("page.view.")}


def _tid(payload: Optional[dict]) -> Optional[int]:
    try:
        return int((payload or {}).get("sub"))
    except (TypeError, ValueError):
        return None


def is_owner(db: Session, payload: Optional[dict]) -> bool:
    """A real admin session (never an impersonated one) on an owner's account."""
    if not payload or payload.get("role") != "admin" or payload.get("imp"):
        return False
    tid = _tid(payload)
    return tid is not None and tid in owners(db)


def holders_of_admin_profile(db: Session, pid) -> set[int]:
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return set()
    return {a.telegram_id for a in db.query(Admin).filter(Admin.profile_id == pid) if a.telegram_id}


def own_admin_profile(db: Session, payload: Optional[dict]) -> Optional[int]:
    tid = _tid(payload)
    if tid is None or (payload or {}).get("role") != "admin":
        return None
    a = db.query(Admin).filter_by(telegram_id=tid).first()
    return a.profile_id if a else None


def may_touch_admin_profile(db: Session, payload: Optional[dict], pid) -> bool:
    """May this caller change the ADMIN profile `pid`? Their own: yes. Another
    admin's: only an owner's session, and only when that profile is no
    owner's. A non-admin caller: never (`profiles._deny_admin_profile`)."""
    if not payload or payload.get("role") != "admin":
        return False
    try:
        if own_admin_profile(db, payload) == int(pid) and not payload.get("imp"):
            return True
    except (TypeError, ValueError):
        return False
    if not is_owner(db, payload):
        return False
    return not (holders_of_admin_profile(db, pid) & owners(db))


def may_touch_admin_account(db: Session, payload: Optional[dict], tid) -> bool:
    """The same question asked of an ACCOUNT that holds an admin profile (the
    Users tab, account-level grants). An account holding none is not guarded
    here."""
    try:
        tid = int(tid)
    except (TypeError, ValueError):
        return True
    a = db.query(Admin).filter_by(telegram_id=tid).first()
    if a is None:
        return True
    if _tid(payload) == tid and payload.get("role") == "admin" and not payload.get("imp"):
        return True
    return is_owner(db, payload) and tid not in owners(db)


def guard_admin_profile(db: Session, payload: Optional[dict], ptype: Optional[str], pid) -> None:
    """403 unless the caller may change this profile — a no-op for any profile
    that is not an ADMIN one (those stay every admin's to manage)."""
    if ptype == "admin" and payload and payload.get("role") == "admin" \
            and not may_touch_admin_profile(db, payload, pid):
        raise HTTPException(status_code=403, detail=REFUSAL)


def guard_admin_account(db: Session, payload: Optional[dict], tid) -> None:
    if payload and payload.get("role") == "admin" and not may_touch_admin_account(db, payload, tid):
        raise HTTPException(status_code=403, detail=REFUSAL)


def guard_make_admin(db: Session, payload: Optional[dict]) -> None:
    """Making somebody an admin (or taking it away) is an owner's alone."""
    if not is_owner(db, payload):
        raise HTTPException(status_code=403, detail="Only an admin can manage admin profiles")
