"""Tokens for the external read API — per PROFILE and per API (2026-11-27).

The «API» page (/tokens) has one tab per API. An admin gives a PROFILE some of
those tabs on «Profillar» (`ApiAccess`); the page then opens to whoever holds
that profile, showing only those tabs, and they make tokens for themselves —
or an admin makes one for them. A token names the ENDPOINTS it opens (within
its owner's tabs) and when it expires; it reaches an endpoint only while its
owner profile still has that endpoint's tab, so taking a tab away stops the
endpoints at once and giving it back brings them back.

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
from app.models import Admin, ApiAccess, ApiToken

PAGE = "api"
DAYS = (30, 90, 365, 0)   # 0 = never expires (the operator's call, 2026-11-11)
# «Never» is stored as a date a century away: `expires_at` stays NOT NULL and
# every reader keeps one comparison.
NEVER_DAYS = 36500
MAX_ACTIVE = 10          # per owner profile
_SEEN_EVERY = timedelta(minutes=1)

# THE registry: an API is a tab of the «API» page, a part of the manual
# (`ext_api_manual.PARTS`) and a set of /api/ext/v1 endpoints. A new endpoint
# is one entry here (a test holds every ext route to it).
APIS: dict[str, tuple[str, ...]] = {
    "production": ("cells", "production", "attendance"),
    "equipment": ("equipment",),
}
ENDPOINT_API = {e: api for api, eps in APIS.items() for e in eps}
# A token made before endpoints were chosen (v4.460–4.684) reads these.
LEGACY_ENDPOINTS = APIS["production"]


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


def clean_endpoints(endpoints: Iterable[str], tabs: Iterable[str]) -> list[str]:
    """The asked endpoints that exist and sit under one of `tabs`, in registry order."""
    asked, tabs = set(endpoints), set(tabs)
    return [e for e, api in ENDPOINT_API.items() if e in asked and api in tabs]


# ── who has which tabs ───────────────────────────────────────────────────────

_access_cache: dict = {"at": 0.0, "rows": {}}
_ACCESS_TTL = 30.0


def access_rows(db: Session) -> dict[str, tuple[str, ...]]:
    """{profile_key: tabs} for every profile «Profillar» lists — read at most
    every 30 s: `capability_pages` asks on every request through a page guard."""
    now = time.monotonic()
    if now - _access_cache["at"] > _ACCESS_TTL:
        _access_cache["rows"] = {r.profile_key: tuple(t for t in (r.tabs or []) if t in APIS)
                                 for r in db.query(ApiAccess).all()}
        _access_cache["at"] = now
    return _access_cache["rows"]


def forget_access() -> None:
    _access_cache["at"] = 0.0


def set_access(db: Session, key: str, tabs: Iterable[str], by: Optional[str]) -> tuple[str, ...]:
    """Write a profile's tabs (none = the profile leaves «Profillar»)."""
    tabs = tuple(t for t in APIS if t in set(tabs))
    row = db.get(ApiAccess, key)
    if not tabs:
        if row is not None:
            db.delete(row)
    elif row is None:
        db.add(ApiAccess(profile_key=key, tabs=list(tabs), granted_by=by))
    else:
        row.tabs, row.granted_by = list(tabs), by
    db.commit()
    forget_access()
    return tabs


def is_admin_key(key: Optional[str]) -> bool:
    return bool(key) and key.startswith("admin:")


def tabs_for_key(db: Session, key: Optional[str]) -> tuple[str, ...]:
    """The APIs a PROFILE may use: an owner's admin profile every one; any
    other profile — a regular admin's included — the tabs «Profillar» gives it."""
    if not key:
        return ()
    if is_admin_key(key):
        from app.services import admin_guard
        if set(identity.profile_holders(db, key)) & set(admin_guard.owners(db)):
            return tuple(APIS)
    return access_rows(db).get(key, ())


def manages(db: Session, payload: Optional[dict]) -> bool:
    """May this viewer run «Profillar», see every token and make tokens for
    others? The owners alone (the operator, 2026-11-27 — docs/plan-owners.md):
    regular admins open the page only if an owner gives them a tab."""
    from app.services import admin_guard
    return admin_guard.is_owner(db, payload)


def tabs_for(db: Session, payload: Optional[dict]) -> tuple[str, ...]:
    """The tabs this viewer sees on the page: every API for a manager, their
    profile's otherwise."""
    if manages(db, payload):
        return tuple(APIS)
    return tabs_for_key(db, identity.viewer_profile_key(db, payload))


def owner_ok(db: Session, row: ApiToken) -> bool:
    """Is the token's owner still somebody who may hold one? A token from
    before profile keys (admin only) while its account is still an admin; any
    other while its owner profile has at least one tab."""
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
    owner still has the endpoint's tab?"""
    api = ENDPOINT_API.get(endpoint)
    if api is None or endpoint not in endpoints_of(row):
        return False
    tabs = _legacy_tabs(db, row) if row.owner_key is None else tabs_for_key(db, row.owner_key)
    return api in tabs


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
