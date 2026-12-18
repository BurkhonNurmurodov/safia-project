"""Password login for the browser — the second door into the same session.

The app's first door is Telegram: ``initData`` proves the caller sits inside a
genuine WebView and ``security.py`` re-verifies that proof on every request.
Opening the dashboard at production.safiacorporate.uz means the proof does not
exist, so a password stands in for it and the resulting JWT carries ``web: True``
— the ONLY claim ``security.py`` accepts in place of initData. A token minted
for a Telegram session still cannot be replayed from a browser, so this opens
exactly one new door and widens nothing else.

What a browser session is NOT is a different identity. The password resolves to
a profile, the profile resolves to the very same (telegram_id, role, role_id,
role_ref) tuple a Telegram login would produce, and the JWT is otherwise
identical — so page grants, capabilities, factory locks and profile ownership
all behave exactly as they do in Telegram, with nothing to keep in sync.

Password storage is PBKDF2-HMAC-SHA256 from the standard library. passlib (and
bcrypt with it) was in requirements and imported nowhere; a hash this simple has
no business carrying a native dependency that can fail to build on a deploy that
goes straight to production, so it is gone.
Alongside the hash the password is kept a second time in a SEALED, reversible
form, so an admin can read a login back on the profile page instead of resetting
it — see ``seal_password`` for what that costs and why it is keyed off
SECRET_KEY rather than stored in the clear.
"""
import base64
import hashlib
import hmac
import html
import logging
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from sqlalchemy.orm import Session

from app.config import settings
from app.identity import parse_profile_key, profile_holders
from app.models import Admin, Manager, RoleProfile, TelegramUser, TelegramUserRole, WebCredential
from app.translit import transliterate

log = logging.getLogger(__name__)

# ── policy ────────────────────────────────────────────────────────────────────

# Lockout. Five tries is comfortably above a typo streak and far below anything
# useful to a guesser; fifteen minutes turns an online attack into years of
# waiting without giving an attacker a way to lock a real person out for long.
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES     = 15

# Session lifetimes. "Remember me" is a month on a personal machine; without it
# the token still expires the same day, so a browser left open on a shared
# factory PC is not an open account tomorrow morning (the frontend also keeps
# that token in sessionStorage, which dies with the tab).
REMEMBER_DAYS  = 30
SESSION_HOURS  = 12

# The Android app (android/) signs in like a phone app, not like a browser tab:
# once, and then it stays signed in until the person signs out. An app token
# lives a year and is RE-ISSUED at most once a day while the app is used
# (POST /api/auth/web/refresh), so only a phone left unopened for a whole year
# ever sees the login screen again. Revocation is unchanged and still immediate:
# every request re-checks the credential (``web_session_is_live``), so a
# password change, a reset, a disabled login or «sign out everywhere» ends an
# app session exactly as it ends a browser one. The shared-PC reasoning above
# does not apply — a phone is one person's — and the browser keeps both rules.
APP_SESSION_DAYS = 365
# What the app's web view appends to its user agent (MainActivity). Not a
# security boundary — a user agent is typeable — but it keeps an app-length
# session out of an ordinary browser tab, where nothing asked for one.
APP_UA_MARK = "SafiaIMS-Android/"

MIN_PASSWORD_LEN = 8

# Generated passwords avoid 0/O and 1/l/I — they are read off a phone screen and
# typed on a laptop, and an ambiguous glyph there costs a support call.
_PW_ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"

_PBKDF2_ITERATIONS = 240_000


# ── password hashing ──────────────────────────────────────────────────────────

def hash_password(raw: str) -> str:
    """``pbkdf2_sha256$<iterations>$<salt_b64>$<hash_b64>`` — self-describing, so
    the iteration count can be raised later without stranding old hashes."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", raw.encode("utf-8"), salt, _PBKDF2_ITERATIONS)
    return "pbkdf2_sha256${}${}${}".format(
        _PBKDF2_ITERATIONS,
        base64.b64encode(salt).decode(),
        base64.b64encode(digest).decode(),
    )


def verify_password(raw: str, stored: str) -> bool:
    """Constant-time check against a stored hash. A malformed hash verifies as
    False rather than raising — a corrupt row must fail the login, not the app."""
    try:
        scheme, iterations, salt_b64, hash_b64 = stored.split("$")
        if scheme != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256", raw.encode("utf-8"),
            base64.b64decode(salt_b64), int(iterations),
        )
        return hmac.compare_digest(digest, base64.b64decode(hash_b64))
    except Exception:
        return False


# 12 characters of a 57-letter alphabet ≈ 70 bits. From 2026-12-07 every
# password is GENERATED — nobody types one any more, the person themself
# included (the operator, after the November–December attack on the sign-in:
# eight self-chosen passwords were weak). Ten characters until then.
PASSWORD_LENGTH = 12


def generate_password(length: int = PASSWORD_LENGTH) -> str:
    return "".join(secrets.choice(_PW_ALPHABET) for _ in range(length))


# ── the sealed copy (what an admin reads back) ────────────────────────────────

# A hash cannot be read back — that is its entire point, and it is the right
# store for VERIFYING a login. It is the wrong store for the other question an
# admin answers all day: "what is this person's password?". Until now the only
# answer was «reset it», which mints a new one, DMs it, and signs that person
# out of every browser they had open — a support question turning into an
# interruption. So the password is kept a second time, sealed.
#
# Sealed, not plaintext. The key is derived from SECRET_KEY, which lives in
# backend/.env and never in the database, so the .sql.gz the dbdump tab mails to
# Telegram carries ciphertext that is useless without the server's own secret.
# Encrypt-then-MAC built on HMAC-SHA256: HMAC is a PRF, so HMAC(key, nonce‖ctr)
# is a keystream, and a second independent key authenticates it. Stdlib only —
# the same reason the hash above is PBKDF2 and not a native library on a
# pipeline that deploys straight to production.
#
# This is a deliberate trade: an attacker holding BOTH the database and .env
# reads every browser password, where before they read none. It buys the admin
# panel the answer it actually needs, and the passwords it protects are for this
# dashboard alone.

_SEAL_SCHEME = "v1"


def _seal_keys(root_key: Optional[str] = None) -> tuple[bytes, bytes]:
    """Independent encryption/MAC subkeys; JWT signing has its own root key."""
    root = (root_key if root_key is not None else (settings.data_encryption_key or settings.secret_key)).encode("utf-8")
    return (
        hmac.new(root, b"web-login-seal-enc-v1", hashlib.sha256).digest(),
        hmac.new(root, b"web-login-seal-mac-v1", hashlib.sha256).digest(),
    )


def _keystream(key: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        out += hmac.new(key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest()
        counter += 1
    return bytes(out[:length])


def seal_password(raw: str) -> str:
    """``v1$<nonce>$<ciphertext>$<tag>``, all base64 — self-describing, so the
    construction can be replaced later without stranding old rows."""
    enc_key, mac_key = _seal_keys()
    nonce = secrets.token_bytes(16)
    data = (raw or "").encode("utf-8")
    ct = bytes(a ^ b for a, b in zip(data, _keystream(enc_key, nonce, len(data))))
    tag = hmac.new(mac_key, nonce + ct, hashlib.sha256).digest()
    return "{}${}${}${}".format(
        _SEAL_SCHEME,
        base64.b64encode(nonce).decode(),
        base64.b64encode(ct).decode(),
        base64.b64encode(tag).decode(),
    )


def open_password(sealed: Optional[str]) -> Optional[str]:
    """Read a sealed password back, or None when there is nothing honest to
    show: no sealed copy (a login last set before this existed), a corrupt row,
    or unavailable encryption key. The caller renders «unknown» — a wrong password
    displayed confidently is worse than no password at all."""
    if not sealed:
        return None
    try:
        scheme, nonce_b64, ct_b64, tag_b64 = sealed.split("$")
        if scheme != _SEAL_SCHEME:
            return None
        nonce = base64.b64decode(nonce_b64, validate=True)
        ct = base64.b64decode(ct_b64, validate=True)
        tag = base64.b64decode(tag_b64, validate=True)
        roots = [settings.data_encryption_key or settings.secret_key]
        if settings.legacy_data_encryption_key and settings.legacy_data_encryption_key not in roots:
            roots.append(settings.legacy_data_encryption_key)
        for root in roots:
            enc_key, mac_key = _seal_keys(root)
            expected = hmac.new(mac_key, nonce + ct, hashlib.sha256).digest()
            if hmac.compare_digest(expected, tag):
                plain = bytes(a ^ b for a, b in zip(ct, _keystream(enc_key, nonce, len(ct))))
                return plain.decode("utf-8")
        return None
    except Exception:
        return None


def set_password(cred: WebCredential, raw: str, *, keep_copy: bool = False) -> None:
    """THE one way to put a password on a credential. Caller commits.

    From 2026-12-07 NO readable copy is kept: `password_enc` is cleared on
    every write and the admin «reveal» is gone (the operator: «it was really bad
    idea of mine»). With a sealed copy, one admin session — or the database
    plus the server's key — read every password in plain text, and people
    reuse passwords. A password now exists in readable form only in the one
    DM / screen it is delivered to. `keep_copy` has no caller since the demo
    world was removed (2026-12-18); kept so a sealed copy is never written."""
    cred.password_hash = hash_password(raw)
    cred.password_enc = seal_password(raw) if keep_copy else None
    cred.password_set_at = _now()


# ── usernames ─────────────────────────────────────────────────────────────────

def _ascii_tokens(name: str) -> list[str]:
    """Name → lowercase ASCII word tokens. Supervisor names arrive in Cyrillic
    from Verifix and profile names in Uzbek Latin with ʻ/ʼ, so both run through
    the same transliterator that the UI uses for English."""
    latin = transliterate(name or "", "en") or ""
    tokens = []
    for raw in latin.replace("-", " ").split():
        token = "".join(ch for ch in raw.lower() if "a" <= ch <= "z")
        if token:
            tokens.append(token)
    return tokens


def suggest_username(db: Session, name: str, taken: Optional[set[str]] = None) -> str:
    """A short, readable login derived from the person's name.

    Register names are «Familiya Ism Otasining-ismi», so the surname plus a
    first initial (``aripova.m``) is both the shortest unique-enough form and
    the one people recognise as themselves. Two Aripova M.s widen it to
    ``aripova.manzura``, and only a third falls back to a numeric suffix — the
    ugly form is reached last, not first.
    """
    tokens = _ascii_tokens(name)
    if not tokens:
        return _unique(db, "user", taken)

    surname = tokens[0]
    first = tokens[1] if len(tokens) > 1 else ""

    candidates = [f"{surname}.{first[0]}" if first else surname]
    if first:
        candidates.append(f"{surname}.{first}")
    for candidate in candidates:
        if _is_free(db, candidate, taken):
            return candidate
    return _unique(db, candidates[-1], taken)


def _is_free(db: Session, username: str, taken: Optional[set[str]] = None) -> bool:
    if taken is not None and username in taken:
        return False
    return db.query(WebCredential).filter(WebCredential.username == username).first() is None


def _unique(db: Session, base: str, taken: Optional[set[str]] = None) -> str:
    if _is_free(db, base, taken):
        return base
    for n in range(2, 200):
        candidate = f"{base}{n}"
        if _is_free(db, candidate, taken):
            return candidate
    return f"{base}{secrets.randbelow(9000) + 1000}"


def normalize_username(raw: str) -> str:
    """Fold to the stored form. Case and surrounding space are the two things a
    phone keyboard adds on its own, so neither may decide a login."""
    return (raw or "").strip().lower()


def username_error(username: str) -> Optional[str]:
    if len(username) < 3:
        return "Username must be at least 3 characters"
    if len(username) > 40:
        return "Username must be at most 40 characters"
    if not all(ch.isalnum() or ch in "._-" for ch in username):
        return "Username may contain only letters, digits, dot, underscore and hyphen"
    return None


def password_error(password: str) -> Optional[str]:
    if len(password or "") < MIN_PASSWORD_LEN:
        return f"Password must be at least {MIN_PASSWORD_LEN} characters"
    if len(password) > 128:
        return "Password must be at most 128 characters"
    return None


# ── lockout ───────────────────────────────────────────────────────────────────

def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: Optional[datetime]) -> Optional[datetime]:
    """Postgres hands back tz-aware values, SQLite naive ones. Compare in UTC."""
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def lock_seconds_left(cred: WebCredential) -> int:
    until = _aware(cred.locked_until)
    if not until:
        return 0
    return max(0, int((until - _now()).total_seconds()))


def register_failure(db: Session, cred: WebCredential) -> None:
    """Count a wrong password and lock the account once the run gets long.
    Caller commits."""
    cred.failed_attempts = (cred.failed_attempts or 0) + 1
    if cred.failed_attempts >= MAX_FAILED_ATTEMPTS:
        cred.locked_until = _now() + timedelta(minutes=LOCKOUT_MINUTES)
        cred.failed_attempts = 0


def clear_failures(db: Session, cred: WebCredential) -> None:
    cred.failed_attempts = 0
    cred.locked_until = None


# Per-IP throttle. Deliberately in process memory and deliberately secondary:
# the authoritative lockout is the DB counter above, which survives a restart.
# This only blunts username enumeration and spraying across many accounts, where
# losing the counter on a deploy costs nothing.
#
# It counts REFUSED sign-ins only (routers/web_login._refused) — never one that
# opens. The plant and the office each reach us from ONE address, so a counter
# of every sign-in would shut a whole shift out of the login at its busiest
# minute; spraying and enumeration are refusals by nature, so nothing is lost
# (2026-12-07, after the speed limit shut the office out). «Forgot password»
# still counts every call: it answers the same either way and sends a DM.
_IP_WINDOW_SEC = 300
_IP_MAX_TRIES  = 30
_ip_hits: dict[str, list[float]] = {}


def ip_throttled(ip: str) -> bool:
    if not ip:
        return False
    now = time.time()
    hits = [t for t in _ip_hits.get(ip, []) if now - t < _IP_WINDOW_SEC]
    _ip_hits[ip] = hits
    if len(_ip_hits) > 5000:          # crude bound; the map is best-effort anyway
        _ip_hits.clear()
    return len(hits) >= _IP_MAX_TRIES


def record_ip_attempt(ip: str) -> None:
    if ip:
        _ip_hits.setdefault(ip, []).append(time.time())


# ── profile → session identity ────────────────────────────────────────────────

def session_identity(db: Session, key: str) -> Optional[dict]:
    """The exact (telegram_id, role, role_id, role_ref, full_name) tuple a
    Telegram login for this profile would produce.

    A profile NO Telegram account holds still signs in (2026-11-28, «we're
    moving out of Telegram»): it gets a stand-in identity (`_standin_identity`).
    None only for a profile nothing can sign in as — gone, an ended leader, an
    archived unit, or an admin profile without an `admins` row.
    """
    role, ref = parse_profile_key(key)
    if not role or not ref:
        return None

    if role == "admin":
        admin = db.query(Admin).filter(Admin.profile_id == ref).order_by(Admin.id).first()
        profile = db.query(RoleProfile).filter_by(id=ref, role="admin").first()
        if not admin or not profile:
            return None
        return {"telegram_id": admin.telegram_id, "role": "admin", "role_id": None,
                "role_ref": None, "full_name": profile.name}

    holders = profile_holders(db, key)
    if not holders:
        return _standin_identity(db, role, ref, key)

    q = db.query(TelegramUserRole).filter(
        TelegramUserRole.role == role,
        TelegramUserRole.status == "approved",
        TelegramUserRole.telegram_id.in_(holders),
    )
    if role == "leader":
        profile = db.query(RoleProfile).filter_by(id=ref, role="leader").first()
        if not profile:
            return None
        rows = [
            r for r in q.filter(TelegramUserRole.role_id == profile.manager_id)
            if r.profile_key == key or (not r.profile_key and r.full_name == profile.name)
        ]
    else:
        rows = [r for r in q.filter(TelegramUserRole.role_id == ref)
                if not r.profile_key or r.profile_key == key]

    if not rows:
        return None
    row = min(rows, key=lambda r: r.id)
    return {"telegram_id": row.telegram_id, "role": row.role, "role_id": row.role_id,
            "role_ref": row.id, "full_name": row.full_name}


def standin_id(key: str) -> int:
    """`sub` and `role_ref` of a password session whose profile no Telegram
    account holds. Negative, so never a Telegram id, a telegram_user_roles id or
    ADMIN_ROLE_REF (0) — a leader's own-concerns filter compares `role_ref`, and
    an empty one would match every concern filed without one. From the key, so
    it stays the same when the login is deleted and made again."""
    return -(int(hashlib.sha256(key.encode()).hexdigest()[:10], 16) + 1)


def stored_role_ref(payload: dict) -> Optional[int]:
    """A session's `role_ref` as a row may STORE it: a telegram_user_roles id,
    or None for a stand-in session (its negative ~1e12 overflows the Integer
    `*_role_ref` columns — 30 Nov 2026: every comment and leader concern a
    password-only profile wrote answered 500). Ownership runs on the profile
    key; the role row is only the legacy fallback, which a stand-in never had."""
    ref = payload.get("role_ref")
    return ref if isinstance(ref, int) and ref > 0 else None


def _standin_identity(db: Session, role: str, ref: int, key: str) -> Optional[dict]:
    if role == "supervisor":
        m = db.query(Manager).filter_by(id=ref).first()
        if not m or m.archived:
            return None
        name, role_id = m.name, ref
    elif role == "admin":
        # every admin door checks an `admins` row by Telegram id
        return None
    else:
        p = db.query(RoleProfile).filter_by(id=ref, role=role).first()
        if not p or p.ended_on:
            return None
        name, role_id = p.name, (p.manager_id if role == "leader" else ref)
    sid = standin_id(key)
    return {"telegram_id": sid, "role": role, "role_id": role_id,
            "role_ref": sid, "full_name": name}


def ensure_login(db: Session, key: str) -> Optional[WebCredential]:
    """A login for a NEW profile, made with it (2026-11-28): a free username
    from the name and a random password, nothing DM'd — an admin reads it on the
    profile page. In a savepoint, so a clash can never fail the profile's own
    write (the Verifix sync makes profiles inside its pass). Caller commits."""
    from app.identity import profile_display_name
    role, _ = parse_profile_key(key)
    if role in (None, "admin"):
        return None
    if db.query(WebCredential.id).filter_by(profile_key=key).first():
        return None
    name = profile_display_name(db, key)
    if not name:
        return None
    try:
        with db.begin_nested():
            cred = WebCredential(profile_key=key, username=suggest_username(db, name),
                                 token_version=new_token_version())
            set_password(cred, generate_password())
            db.add(cred)
    except Exception:
        log.warning("web-login: no login made for new profile %s", key, exc_info=True)
        return None
    return cred


# ── the token ─────────────────────────────────────────────────────────────────

def from_app(user_agent: Optional[str]) -> bool:
    """Was this request sent by the Safia IMS Android app's web view?"""
    return APP_UA_MARK in (user_agent or "")


def create_web_jwt(identity: dict, cred: WebCredential, remember: bool,
                   impersonated_by: Optional[dict] = None, app: bool = False) -> str:
    """Same shape as ``auth.create_jwt`` plus the two claims that make it a
    browser session: ``web`` (what ``security.py`` accepts in place of initData)
    and ``wv`` (the token version, so an admin can revoke every browser session
    for a profile without touching anything else).

    ``impersonated_by`` adds a third, ``imp`` — who opened this session as
    somebody else. It changes NOTHING about what the session may do: the whole
    point of impersonation is to see the platform exactly as that person sees
    it, so a token that behaved differently would answer a different question.
    It is carried so the app can SAY so on screen, and so the fact survives a
    reload, a page navigation and a password change rather than living in the
    tab that opened it.

    ``app`` mints the Android app's session (``APP_SESSION_DAYS``, see above):
    claim ``app`` marks it and ``iat`` dates it, so the app knows when to renew
    it. An impersonated session is never one — it belongs to the screen that
    opened it and dies with it.
    """
    app = bool(app) and not impersonated_by
    now = datetime.utcnow()
    if app:
        ttl = timedelta(days=APP_SESSION_DAYS)
    else:
        ttl = timedelta(days=REMEMBER_DAYS) if remember else timedelta(hours=SESSION_HOURS)
    payload = _web_claims(identity, cred)
    payload["exp"] = now + ttl
    if app:
        payload["app"] = True
        payload["iat"] = now
    if impersonated_by:
        payload["imp"] = impersonated_by
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)


def _identity_claims(identity: dict) -> dict:
    """Who the token says the caller is — the claims every request is answered
    from (a leader's profile is resolved off ``role_ref`` / ``role_id`` /
    ``full_name``, a supervisor's unit IS ``role_id``)."""
    return {
        "sub":       str(identity["telegram_id"]),
        "role":      identity["role"],
        "full_name": identity["full_name"],
        "role_id":   identity["role_id"],
        "role_ref":  identity["role_ref"],
    }


def _web_claims(identity: dict, cred: WebCredential) -> dict:
    """ONE claim shape for a minted token and a re-issued one."""
    return {**_identity_claims(identity), "web": True,
            "wv": cred.token_version, "wu": cred.username}


def stale_claims(identity: dict, payload: dict) -> list[str]:
    """The identity claims a live browser token carries that no longer match
    what its profile resolves to now — empty when the token is current.

    A token is minted once and read on every request, while the profile it
    names can be renamed or moved to another unit (``profiles.py`` cascades
    both onto the registration rows) underneath it. Nothing re-issued the
    token, so for up to its whole lifetime — 30 days on a «remember me» PC —
    every call was answered from the person as they were at sign-in: the
    cell-concerns PC of a renamed leader read «no cell assigned» over a cell
    that was assigned, while the header, re-derived on each load, showed the
    new name (2026-10-02)."""
    return [k for k, v in _identity_claims(identity).items() if payload.get(k) != v]


def reissue_web_jwt(identity: dict, cred: WebCredential, payload: dict) -> str:
    """The same session carrying the CURRENT identity — exactly the claims a
    fresh sign-in with this credential would get now.

    Everything about the session itself is carried over unchanged: its expiry
    (a 12-hour tab stays a 12-hour tab — re-issuing must never be a way to
    extend one), the app's renewal clock (``app`` / ``iat``) and who opened an
    impersonated session (``imp``). Only call it for a session already proven
    live (``web_session_is_live``)."""
    fresh = _web_claims(identity, cred)
    for k in ("exp", "app", "iat", "imp"):
        if payload.get(k) is not None:
            fresh[k] = payload[k]
    return jwt.encode(fresh, settings.secret_key, algorithm=settings.algorithm)


def new_token_version() -> int:
    """The version a NEW credential starts at. Not 1: a credential deleted with
    its profile takes its username with it, a new profile's login can derive the
    very same username, and tokens carry `wv` — so a fresh credential starting at
    1 brought every old `wv=1` token of the deleted one back to life, with the
    old claims. Random, and well below the column's 2^31 so a bump cannot wrap."""
    return secrets.randbelow(1_000_000_000) + 1_000


def revoke_browser_sessions(db: Session, key: str) -> bool:
    """End every browser and app session of this profile's login: the token
    version moves, so each token carrying the old one stops working at once. For
    when somebody who held the profile no longer does — their token carries the
    old holder's account as `sub` and the old role, and nothing else about it
    changes when the holder row goes. The caller commits."""
    cred = db.query(WebCredential).filter(WebCredential.profile_key == key).first()
    if cred is None:
        return False
    cred.token_version = (cred.token_version or 1) + 1
    return True


def web_session_is_live(db: Session, payload: dict) -> bool:
    """Is this browser token still honoured? Signature and expiry are already
    checked by the caller; what remains is revocation — a disabled login or a
    bumped token version must stop working immediately, not at expiry."""
    username = payload.get("wu")
    if not username:
        return False
    cred = db.query(WebCredential).filter(WebCredential.username == username).first()
    if not cred or not cred.enabled:
        return False
    if int(payload.get("wv") or 0) != int(cred.token_version or 0):
        return False
    # An ADMIN token is the one that must not outlive the admin row it was minted
    # from: every `/admin/*` route trusts the `role` claim. Removing an admin
    # (however it is done) ends the token here, without a version bump to
    # remember at each place that can remove one. One cheap read, admin tokens only.
    if payload.get("role") == "admin":
        try:
            tid = int(payload.get("sub"))
        except (TypeError, ValueError):
            return False
        if db.query(Admin.id).filter(Admin.telegram_id == tid).first() is None:
            return False
    return True


# ── impersonation: opening the app AS somebody else ───────────────────────────
#
# An admin presses «open as this profile» and a new tab comes up signed in as
# that person — the fastest honest answer to "what does this page look like for
# a leader?" and to a bug nobody can reproduce from an admin account.
#
# What crosses between the two tabs is NOT a token. The admin's tab is handed a
# one-time CODE and only the tab that redeems it is ever given a session, so no
# session for another identity exists until the moment it is used. A JWT put in
# a URL instead would sit in the browser history, in the referrer of the first
# outbound request and in nginx's access log — three places a credential must
# never reach, none of which a short expiry cleans up.
#
# The store is process memory, deliberately, exactly like the per-IP throttle
# above: the unit runs a single worker, a code is redeemed within seconds of
# being minted, and a restart inside that window costs one re-press. Writing a
# credential-equivalent to the database — where it would ride in every dbdump —
# to survive a case that cannot outlive a page load is the worse trade.
#
# Two properties make the code safe to put in a URL: it is deleted on first use
# (a replayed link opens nothing) and it expires in a minute (a link copied out
# of the history bar is already dead).

IMPERSONATE_TTL_SEC = 60

# code → {profile_key, username, by, exp}
_imp_codes: dict[str, dict] = {}


def _prune_imp_codes(now: float) -> None:
    for code in [c for c, rec in _imp_codes.items() if rec["exp"] <= now]:
        _imp_codes.pop(code, None)


def mint_impersonation(profile_key: str, username: str, actor: dict) -> str:
    """Issue the one-time code for one (admin, profile) press. Caller has
    already checked that the admin may do this and that the login is live."""
    now = time.time()
    _prune_imp_codes(now)
    code = secrets.token_urlsafe(32)
    _imp_codes[code] = {
        "profile_key": profile_key,
        "username":    username,
        # WHO opened it — stamped into the session's own token below, so the
        # tab can say whose doing this is for as long as it is open.
        "by": {"sub": actor.get("sub"), "name": actor.get("full_name") or ""},
        "exp": now + IMPERSONATE_TTL_SEC,
    }
    return code


def redeem_impersonation(code: str) -> Optional[dict]:
    """Spend a code, or None when it never existed, has already been spent, or
    has expired. Popped BEFORE the expiry test, so a stale code cannot be
    retried while it ages out."""
    now = time.time()
    _prune_imp_codes(now)
    rec = _imp_codes.pop(code or "", None)
    if not rec or rec["exp"] <= now:
        return None
    return rec


# ── audit ─────────────────────────────────────────────────────────────────────

def audit(action: str, actor: dict, profile: str, username: str, extra: str = "") -> None:
    """Record a change to somebody's browser access.

    Handing out (or resetting, or disabling) a password creates or removes a way
    into an account, which is the same weight of event as a capability grant and
    has to stay answerable afterwards. One fixed prefix so the whole trail is one
    grep on the box: ``grep WEB-LOGIN backend/logs/app.log``.

    Passwords never appear here — not the generated one, not a hash, not a
    length. An audit trail that leaks the thing it is auditing is worse than
    none.
    """
    log.info(
        "WEB-LOGIN %s | login=%s | profile=%s | by=%s (tg=%s, role=%s)%s",
        action, username, profile,
        actor.get("full_name") or "?", actor.get("sub"), actor.get("role"),
        f" | {extra}" if extra else "",
    )


# ── Telegram delivery ─────────────────────────────────────────────────────────

# The DM a password is delivered in. Three occasions, one body: a NEW login
# (an admin made or reset it), the 7 Dec 2026 change of EVERY password
# («rotation»), and a password the person generated for themself («self»).
# Nobody types a password any more, so the last line says how to get another.
_CRED_HEAD = {
    "new": {"uz": "🔐 <b>Sayt uchun login</b>", "uz_cyrl": "🔐 <b>Сайт учун логин</b>",
            "ru": "🔐 <b>Вход на сайт</b>", "en": "🔐 <b>Website login</b>"},
    "rotation": {
        "uz": ("🔐 <b>Xavfsizlik uchun barcha sayt parollari yangilandi</b>\n\n"
               "Brauzer va ilovadagi eski kirishlar yopildi — yangi parol bilan qayta kiring."),
        "uz_cyrl": ("🔐 <b>Хавфсизлик учун барча сайт пароллари янгиланди</b>\n\n"
                    "Браузер ва иловадаги эски киришлар ёпилди — янги парол билан қайта киринг."),
        "ru": ("🔐 <b>Для безопасности все пароли сайта обновлены</b>\n\n"
               "Старые входы в браузере и приложении завершены — войдите с новым паролем."),
        "en": ("🔐 <b>For security, every website password has been changed</b>\n\n"
               "Old sign-ins in the browser and the app have ended — sign in with the new password."),
    },
    "reset": {
        "uz": ("🔐 <b>Yangi parol</b>\n\n"
               "Parolni tiklashni tasdiqladingiz. Boshqa barcha kirishlar yopildi."),
        "uz_cyrl": ("🔐 <b>Янги парол</b>\n\n"
                    "Паролни тиклашни тасдиқладингиз. Бошқа барча киришлар ёпилди."),
        "ru": ("🔐 <b>Новый пароль</b>\n\n"
               "Вы подтвердили сброс пароля. Все остальные входы завершены."),
        "en": ("🔐 <b>A new password</b>\n\n"
               "You confirmed the password reset. Every other sign-in has ended."),
    },
    "notme": {
        "uz": ("🔐 <b>Yangi parol — «Men emas» bosilgandan keyin</b>\n\n"
               "Barcha brauzer va ilova kirishlari yopildi, o'sha qurilma bloklandi."),
        "uz_cyrl": ("🔐 <b>Янги парол — «Мен эмас» босилгандан кейин</b>\n\n"
                    "Барча браузер ва илова киришлари ёпилди, ўша қурилма блокланди."),
        "ru": ("🔐 <b>Новый пароль — после «Это не я»</b>\n\n"
               "Все входы в браузере и приложении завершены, то устройство заблокировано."),
        "en": ("🔐 <b>A new password — after «Not me»</b>\n\n"
               "Every browser and app sign-in has ended, and that device is blocked."),
    },
    "self": {
        "uz": ("🔐 <b>Yangi parol yaratildi</b>\n\n"
               "Siz o'zingiz yangi parol so'radingiz. Boshqa qurilmalardagi kirishlar yopildi."),
        "uz_cyrl": ("🔐 <b>Янги парол яратилди</b>\n\n"
                    "Сиз ўзингиз янги парол сўрадингиз. Бошқа қурилмалардаги киришлар ёпилди."),
        "ru": ("🔐 <b>Создан новый пароль</b>\n\n"
               "Вы сами запросили новый пароль. Входы на других устройствах завершены."),
        "en": ("🔐 <b>A new password was created</b>\n\n"
               "You asked for a new password yourself. Sign-ins on other devices have ended."),
    },
}

_CRED_BODY = {
    "uz": ("Sayt: {url}\n\nLogin: <code>{username}</code>\nParol: <code>{password}</code>\n\n"
           "Parolni o'zingiz yozib bo'lmaydi. Yangisi kerak bo'lsa — «Profil» sahifasida "
           "«Yangi parol yaratish»."),
    "uz_cyrl": ("Сайт: {url}\n\nЛогин: <code>{username}</code>\nПарол: <code>{password}</code>\n\n"
                "Паролни ўзингиз ёзиб бўлмайди. Янгиси керак бўлса — «Профил» саҳифасида "
                "«Янги парол яратиш»."),
    "ru": ("Сайт: {url}\n\nЛогин: <code>{username}</code>\nПароль: <code>{password}</code>\n\n"
           "Свой пароль задать нельзя. Нужен новый — «Профиль» → «Создать новый пароль»."),
    "en": ("Website: {url}\n\nUsername: <code>{username}</code>\nPassword: <code>{password}</code>\n\n"
           "Passwords can't be typed by hand. Need a new one? «Profile» → «Generate new password»."),
}


def _cred_text(lang: str, kind: str, **kw) -> str:
    head = _CRED_HEAD.get(kind, _CRED_HEAD["new"])
    lang = lang if lang in _CRED_BODY else "uz"
    return head.get(lang, head["uz"]) + "\n\n" + _CRED_BODY[lang].format(**kw)


def _holder_lang(db: Session, telegram_id: int) -> str:
    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
    if user and user.language:
        return user.language
    admin = db.query(Admin).filter_by(telegram_id=telegram_id).first()
    if admin and admin.language:
        return admin.language
    return "uz"


def dm_credentials(db: Session, key: str, username: str, password: str,
                   kind: str = "new", bot_=None) -> int:
    """DM the login to EVERY holder of the profile — they are all that person,
    and a credential only one of them received is a credential the others will
    ask an admin for. Returns how many DMs went out; delivery failures are
    logged, never raised, so one blocked bot chat cannot fail the admin's
    action."""
    holders = profile_holders(db, key)
    if not holders:
        return 0
    bot = bot_
    if bot is None:
        try:
            from app.telegram_bot import bot
        except Exception:
            log.exception("web-login DM: bot unavailable")
            return 0

    url = settings.webapp_url or "https://production.safiacorporate.uz"
    sent = 0
    for telegram_id in holders:
        text_ = _cred_text(_holder_lang(db, telegram_id), kind, url=html.escape(url),
                           username=html.escape(username), password=html.escape(password))
        try:
            bot.send_message(telegram_id, text_, parse_mode="HTML")
            sent += 1
        except Exception:
            log.warning("web-login DM failed for %s", telegram_id, exc_info=True)
    return sent
