"""Special roles — «Maxsus rollar» on the Profiles page (2026-12-02).

The operator: «new tab called special roles, which shows all profiles who are
special». A special role is a NAMED set of capabilities («Ishlab chiqarish
direktori») handed to PROFILES on top of their own role. The profile keeps its
role, its tab and everything that targets that role (approvals, notices,
pickers); the set only ADDS, and editing it changes every holder at once.

How it reaches the guards: a live membership's capabilities count as the
POSITION's grants — :func:`app.capabilities.caps_for_profile` merges
:func:`for_profile` into the profile's own entries (widest scope wins), so
every check built on it (``caller_caps``, the page guards, ``grantable_caps``,
the fan-out lookups) sees them with no change of its own. The org chart and
the Personal grants baselines pass the same answer to
``org_chart.resolve_access`` as ``role_grants``.

A membership is live from the day it is saved through ``until`` (Tashkent,
inclusive; blank = no end), read on every request — an ended one stops
counting the next day with nothing run.

Since 2026-12-23 a guest's role is MADE FROM VERIFIX — their position, under
their department (`services/vfx_roles.py`); only its capabilities are an
admin's. The rest are made by hand, as before. A cause owner's too, from the
same day, and a top-manager's from 2026-12-25 (`vfx_roles.ROLES`).

A DEPARTMENT carries capabilities of its own (`special_dept_caps`, the same
day): the operator — «if I give it to the department, every profile in it has
that access». They reach whoever holds a position in it, on top of the
position's own, by the same seam (:func:`by_profile`), and — like a position's
— nobody placed there by a name alone.
"""
from __future__ import annotations

from datetime import date, datetime
from types import MappingProxyType
from typing import Optional
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app import session_memo
from app.models import SpecialDeptCap, SpecialRole, SpecialRoleCap, SpecialRoleMember

TZ = ZoneInfo("Asia/Tashkent")
SCOPES = ("own", "all")
NAME_MAX = 60


def today() -> date:
    return datetime.now(TZ).date()


def widest(a: Optional[str], b: Optional[str]) -> Optional[str]:
    """«all» over «own» over nothing — two grants of one capability."""
    if "all" in (a, b):
        return "all"
    return a or b


def merge(base: Optional[dict], extra: Optional[dict]) -> dict:
    """``base`` with ``extra`` added, the widest scope winning per capability."""
    out = dict(base or {})
    for k, v in (extra or {}).items():
        out[k] = widest(out.get(k), v)
    return out


def by_profile(db: Session):
    """``{profile_key: {capability: scope}}`` every LIVE membership adds —
    one query per request session (it sits on the guards' hot path). READ-ONLY
    mappings, as everything `session_memo` keeps must be."""
    def load():
        live = (or_(SpecialRoleMember.until.is_(None), SpecialRoleMember.until >= today()),
                # placed by a name alone — nothing opens until they are tied
                SpecialRoleMember.by_name.is_(False))
        rows = (
            db.query(SpecialRoleMember.profile_key, SpecialRoleCap.capability,
                     SpecialRoleCap.scope)
            .join(SpecialRoleCap, SpecialRoleCap.role_id == SpecialRoleMember.role_id)
            .filter(*live)
            .all()
        )
        out: dict[str, dict[str, str]] = {}
        for key, cap, scope in rows:
            row = out.setdefault(key, {})
            row[cap] = widest(row.get(cap), scope if scope in SCOPES else "own")
        # What a DEPARTMENT gives reaches everybody holding a position in it.
        depts = all_dept_caps(db)
        if depts:
            placed = (
                db.query(SpecialRoleMember.profile_key, SpecialRole.vfx_key)
                .join(SpecialRole, SpecialRole.id == SpecialRoleMember.role_id)
                .filter(SpecialRole.vfx_key.isnot(None), *live)
                .all()
            )
            for key, vfx in placed:
                for cap, scope in depts.get(dept_key(vfx) or "", {}).items():
                    row = out.setdefault(key, {})
                    row[cap] = widest(row.get(cap), scope)
        return MappingProxyType({k: MappingProxyType(v) for k, v in out.items()})
    return session_memo.get(db, ("special_roles.by_profile",), load)


def for_profile(db: Session, key: Optional[str]):
    """The capabilities one profile's live special roles add (read-only)."""
    if not key:
        return MappingProxyType({})
    return by_profile(db).get(key, MappingProxyType({}))


def holders(db: Session, capability: str) -> set[str]:
    """Profile keys a live special role gives ``capability`` — the fan-out
    twin of ``capabilities.cap_holder_targets``' profile half."""
    return {k for k, caps in by_profile(db).items() if capability in caps}


def names_by_profile(db: Session) -> dict[str, list[dict]]:
    """``{profile_key: [{"id", "name"}]}`` — the special roles each profile
    holds NOW, by name: the chips beside a person on the org chart. One made
    from Verifix comes first and carries ``dept``; beside it a hand-made role
    is named only where it carries capabilities — the empty ones were typed to
    say the position it now says (`SpecialRoles.jsx` `specialByProfile` is the
    browser's twin)."""
    rows = (
        db.query(SpecialRoleMember.profile_key, SpecialRole.id, SpecialRole.name,
                 SpecialRole.vfx_key, SpecialRole.dept)
        .join(SpecialRole, SpecialRole.id == SpecialRoleMember.role_id)
        .filter(or_(SpecialRoleMember.until.is_(None), SpecialRoleMember.until >= today()))
        .all()
    )
    out: dict[str, list[dict]] = {}
    made = {r[0] for r in rows if r[3]}
    with_caps = {i for (i,) in db.query(SpecialRoleCap.role_id).distinct().all()} if made else set()
    for key, rid, name, vfx, dept in sorted(rows, key=lambda r: (not r[3], r[2].lower())):
        if vfx:
            out.setdefault(key, []).append({"id": rid, "name": name, "dept": dept})
        elif key not in made or rid in with_caps:
            out.setdefault(key, []).append({"id": rid, "name": name})
    return out


def called(roles: list[dict]) -> list[str]:
    """What a profile is CALLED by, of `names_by_profile`'s roles: its position
    on Verifix alone where it has one, else every special role."""
    return [r["name"] for r in roles if "dept" in r] or [r["name"] for r in roles]


def role_caps(db: Session, role_id: int) -> dict[str, str]:
    return {c: (s if s in SCOPES else "own") for c, s in
            db.query(SpecialRoleCap.capability, SpecialRoleCap.scope)
            .filter(SpecialRoleCap.role_id == role_id).all()}


def dept_key(vfx_key: Optional[str]) -> Optional[str]:
    """The department of a role made from Verifix — the division id in front of
    its ``vfx_key`` («<division id>:<job id>»); None for a hand-made role and
    for a position Verifix files under no department."""
    return (vfx_key or "").partition(":")[0] or None


def all_dept_caps(db: Session) -> dict[str, dict[str, str]]:
    """``{dept_key: {capability: scope}}`` — what each department gives."""
    out: dict[str, dict[str, str]] = {}
    for d, cap, scope in db.query(SpecialDeptCap.dept_key, SpecialDeptCap.capability,
                                  SpecialDeptCap.scope).all():
        out.setdefault(d, {})[cap] = scope if scope in SCOPES else "own"
    return out


def dept_caps(db: Session, key: Optional[str]) -> dict[str, str]:
    """What ONE department gives ({} for none)."""
    if not key:
        return {}
    return {c: (s if s in SCOPES else "own") for c, s in
            db.query(SpecialDeptCap.capability, SpecialDeptCap.scope)
            .filter(SpecialDeptCap.dept_key == key).all()}


def reach_caps(db: Session, role: SpecialRole) -> dict[str, str]:
    """Everything standing in ``role`` hands a person: its own capabilities and
    its department's, the widest scope winning — what joining or leaving it
    changes (`vfx_roles`' journal rows, the tie's 30 Nov check)."""
    return merge(role_caps(db, role.id), dept_caps(db, dept_key(role.vfx_key)))


def name_taken(db: Session, name: str, except_id: Optional[int] = None) -> bool:
    # Among the hand-made ones: a Verifix position repeats across departments.
    q = db.query(SpecialRole.id).filter(func.lower(SpecialRole.name) == name.lower(),
                                        SpecialRole.vfx_key.is_(None))
    if except_id is not None:
        q = q.filter(SpecialRole.id != except_id)
    return q.first() is not None


def clean_name(name: Optional[str]) -> str:
    """One line, single spaces, at most NAME_MAX characters."""
    return " ".join((name or "").split())[:NAME_MAX]
