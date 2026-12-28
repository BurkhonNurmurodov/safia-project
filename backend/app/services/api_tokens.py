"""Tokens for the external read API — per PROFILE and per ENDPOINT (per API
2026-11-27, per endpoint since 2026-12-01).

An owner gives a PROFILE some endpoints on the «API» page's «Profillar»
(`ApiAccess`); the page then opens to whoever holds that profile, showing only
those endpoints, and they make tokens for themselves — or an owner makes one
for them. A profile's "tabs" are the APIs its endpoints belong to (the manual
and the reference are asked per API). A token names the ENDPOINTS it opens
(within its owner's) and when it expires; it reaches an endpoint only while its
owner profile is still granted that endpoint, so taking one away stops it at
once and giving it back brings it back — and while the profile itself still
stands: deleted, ended or an archived unit, its tokens stop too.

A token is kept as a SHA-256 digest (what a call is checked against) AND
sealed with the server's key (`web_auth.seal_password`), so its owner can copy
it again at any time — only its owner, never a manager. The managers (the
owners alone, `manages`) see every token and revoke any. See docs/ext-api.md.
"""
from __future__ import annotations

import hashlib
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app import identity
from app.models import Admin, ApiAccess, ApiToken, Manager, RoleProfile

PAGE = "api"
DAYS = (30, 90, 365, 0)   # 0 = never expires (the operator's call, 2026-11-11)
# «Never» is stored as a date a century away: `expires_at` stays NOT NULL and
# every reader keeps one comparison.
NEVER_DAYS = 36500
MAX_ACTIVE = 10          # per owner profile
_SEEN_EVERY = timedelta(minutes=1)

# THE registry: an API is a group of the «API» page's endpoint picker, a part of the manual
# (`ext_api_manual.PARTS`) and a set of /api/ext/v1 endpoints. A new endpoint
# is one entry here (a test holds every ext route to it).
APIS: dict[str, tuple[str, ...]] = {
    "production": ("cells", "teams", "production", "attendance"),
    "equipment": ("equipment",),
}
ENDPOINT_API = {e: api for api, eps in APIS.items() for e in eps}
# A token made before endpoints were chosen (v4.460–4.684) reads these.
# Spelled out: an endpoint added later never reaches such a token by itself.
LEGACY_ENDPOINTS = ("cells", "production", "attendance")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def digest_of(token: str) -> str:
    return hashlib.sha256(token.strip().encode()).hexdigest()


def state(row: ApiToken, now: Optional[datetime] = None) -> str:
    """"revoked" · "expired" · "active" — the row's own answer, before its
    owner is asked about."""
    if row.revoked_at is not None:
        return "revoked"
    return "expired" if row.expires_at <= (now or _now()) else "active"


def never(row: ApiToken) -> bool:
    return row.expires_at - row.created_at > timedelta(days=NEVER_DAYS // 2)


def endpoints_of(row: ApiToken) -> tuple[str, ...]:
    eps = getattr(row, "endpoints", None)
    return tuple(e for e in (eps if eps is not None else LEGACY_ENDPOINTS) if e in ENDPOINT_API)


def clean_endpoints(endpoints: Iterable[str], allowed: Iterable[str]) -> list[str]:
    """The asked endpoints that exist and are among `allowed`, in registry order."""
    asked, allowed = set(endpoints), set(allowed)
    return [e for e in ENDPOINT_API if e in asked and e in allowed]


def apis_of(endpoints: Iterable[str]) -> tuple[str, ...]:
    """The APIs these endpoints belong to, in registry order — a profile's "tabs"."""
    have = {ENDPOINT_API[e] for e in endpoints if e in ENDPOINT_API}
    return tuple(a for a in APIS if a in have)


def row_endpoints(row: ApiAccess) -> tuple[str, ...]:
    """A «Profillar» row's endpoints; NULL (granted per API, before 1 Dec, or
    written by an older worker) = every endpoint of its `tabs`."""
    eps = row.endpoints if row.endpoints is not None \
        else [e for t in (row.tabs or []) for e in APIS.get(t, ())]
    return clean_endpoints(eps, ENDPOINT_API)


# ── who has which endpoints ──────────────────────────────────────────────────

_access_cache: dict = {"at": 0.0, "rows": {}, "every": {}}
_ACCESS_TTL = 30.0


def _standing(db: Session, keys: Iterable[str]) -> set[str]:
    """The keys whose profile still stands: a `role_profiles` row not ended (a
    leader Verifix dismissed is), or — a brigadir — a unit not archived. A
    deleted profile, or a key that names none, stands for nothing."""
    parsed = {k: identity.parse_profile_key(k) for k in keys}
    units = sorted({ref for role, ref in parsed.values() if role == "supervisor" and ref})
    profs = sorted({ref for role, ref in parsed.values() if role and role != "supervisor" and ref})
    ok_units = {i for (i,) in db.query(Manager.id).filter(
        Manager.id.in_(units), Manager.archived.is_(False))} if units else set()
    ok_profs = {i for (i,) in db.query(RoleProfile.id).filter(
        RoleProfile.id.in_(profs), RoleProfile.ended_on.is_(None))} if profs else set()
    return {k for k, (role, ref) in parsed.items()
            if ref in (ok_units if role == "supervisor" else ok_profs)}


def access_rows(db: Session, every: bool = False) -> dict[str, tuple[str, ...]]:
    """{profile_key: endpoints} for every profile «Profillar» lists that still
    stands (`_standing`): a person who left takes their endpoints — and so their
    tokens — with them, and gets them back if they return. `every` = the rows
    as stored, standing or not, for «Profillar» itself to list and remove.
    Read at most every 30 s: `capability_pages` asks on every request through
    a page guard."""
    now = time.monotonic()
    if now - _access_cache["at"] > _ACCESS_TTL:
        rows = {r.profile_key: tuple(row_endpoints(r)) for r in db.query(ApiAccess).all()}
        standing = _standing(db, rows)
        _access_cache["every"] = rows
        _access_cache["rows"] = {k: v for k, v in rows.items() if k in standing}
        _access_cache["at"] = now
    return _access_cache["every" if every else "rows"]


def forget_access() -> None:
    _access_cache["at"] = 0.0


def set_access(db: Session, key: str, endpoints: Iterable[str], by: Optional[str]) -> tuple[str, ...]:
    """Write a profile's endpoints (none = the profile leaves «Profillar»)."""
    eps = tuple(clean_endpoints(endpoints, ENDPOINT_API))
    row = db.get(ApiAccess, key)
    if not eps:
        if row is not None:
            db.delete(row)
    elif row is None:
        db.add(ApiAccess(profile_key=key, endpoints=list(eps), tabs=list(apis_of(eps)), granted_by=by))
    else:
        row.endpoints, row.tabs, row.granted_by = list(eps), list(apis_of(eps)), by
    db.commit()
    forget_access()
    return eps


def is_admin_key(key: Optional[str]) -> bool:
    return bool(key) and key.startswith("admin:")


def endpoints_for_key(db: Session, key: Optional[str]) -> tuple[str, ...]:
    """The endpoints a PROFILE may read: an owner's admin profile every one;
    any other profile — a regular admin's included — those «Profillar» gives it."""
    if not key:
        return ()
    if is_admin_key(key):
        from app.services import admin_guard
        if set(identity.profile_holders(db, key)) & set(admin_guard.owners(db)):
            return tuple(ENDPOINT_API)
    return access_rows(db).get(key, ())


def tabs_for_key(db: Session, key: Optional[str]) -> tuple[str, ...]:
    """The APIs a PROFILE has an endpoint of — its manual and reference."""
    return apis_of(endpoints_for_key(db, key))


def manages(db: Session, payload: Optional[dict]) -> bool:
    """May this viewer run «Profillar», see every token and make tokens for
    others? The owners alone (the operator, 2026-11-27 — docs/plan-owners.md):
    regular admins open the page only if an owner gives them an endpoint."""
    from app.services import admin_guard
    return admin_guard.is_owner(db, payload)


def endpoints_for(db: Session, payload: Optional[dict]) -> tuple[str, ...]:
    """The endpoints this viewer sees on the page: every one for a manager,
    their profile's otherwise."""
    if manages(db, payload):
        return tuple(ENDPOINT_API)
    return endpoints_for_key(db, identity.viewer_profile_key(db, payload))


def tabs_for(db: Session, payload: Optional[dict]) -> tuple[str, ...]:
    """The APIs this viewer has an endpoint of (their manuals, their references)."""
    return apis_of(endpoints_for(db, payload))


def owner_ok(db: Session, row: ApiToken) -> bool:
    """Is the token's owner still somebody who may hold one? A token from
    before profile keys (admin only) while its account is still an admin; any
    other while its owner profile has at least one endpoint."""
    if row.owner_key is None:
        return bool(_legacy_tabs(db, row))
    return bool(tabs_for_key(db, row.owner_key))


def _legacy_tabs(db: Session, row: ApiToken) -> tuple[str, ...]:
    """A token from before profile keys was an admin's: every API while that
    account is an owner's, none otherwise."""
    from app.services import admin_guard
    p = row.payload or {}
    if p.get("role") == "admin" and row.owner_tid in admin_guard.owners(db) \
            and db.query(Admin).filter_by(telegram_id=row.owner_tid).first() is not None:
        return tuple(APIS)
    return ()


def reaches(db: Session, row: ApiToken, endpoint: str) -> bool:
    """Does this token open `endpoint`: chosen when it was made, and its
    owner still granted that endpoint?"""
    api = ENDPOINT_API.get(endpoint)
    if api is None or endpoint not in endpoints_of(row):
        return False
    if row.owner_key is None:
        return api in _legacy_tabs(db, row)
    return endpoint in endpoints_for_key(db, row.owner_key)


def is_mine(row: ApiToken, tid: Optional[int], key: Optional[str]) -> bool:
    """A token belongs to its owner PROFILE (whoever holds it); one from
    before profile keys belongs to the account that made it."""
    if row.owner_key is None:
        return tid is not None and row.owner_tid == tid
    return row.owner_key == key


def mint(db: Session, payload: dict, name: str, days: int, endpoints: Iterable[str],
         owner_key: Optional[str] = None, owner_name: Optional[str] = None) -> tuple[str, ApiToken]:
    """(the token in the clear, its row). `owner_key` makes it FOR another
    profile; `owner_tid` stays the account that made it."""
    from app import web_auth
    token = "sfx_" + secrets.token_urlsafe(32)
    keep = {k: v for k, v in payload.items() if k not in ("exp", "iat", "nbf", "jti")}
    mine = owner_key is None
    row = ApiToken(
        name=name, prefix=token[:9], digest=digest_of(token),
        owner_tid=int(payload["sub"]),
        owner_key=owner_key or identity.viewer_profile_key(db, payload),
        owner_name=(payload.get("full_name") if mine else owner_name), payload=keep,
        endpoints=list(endpoints), sealed=web_auth.seal_password(token),
        made_by=None if mine else payload.get("full_name"),
        expires_at=_now() + timedelta(days=days or NEVER_DAYS))
    db.add(row)
    db.commit()
    db.refresh(row)
    return token, row


def reveal(row: ApiToken) -> Optional[str]:
    """The token in the clear again — None for one made before tokens were sealed."""
    from app import web_auth
    return web_auth.open_password(getattr(row, "sealed", None))


def use(db: Session, token: str) -> Optional[ApiToken]:
    """The live token this string is, or None. Stamps `last_used_at` (at most
    once a minute — a write per call would be a write per poll)."""
    row = db.query(ApiToken).filter(ApiToken.digest == digest_of(token)).first()
    if row is None or state(row) != "active" or not owner_ok(db, row):
        return None
    now = _now()
    if row.last_used_at is None or now - row.last_used_at > _SEEN_EVERY:
        row.last_used_at = now
        db.commit()
    return row
