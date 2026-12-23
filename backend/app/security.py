"""Request-level origin enforcement.

Every call the web app makes to the backend carries the Telegram WebApp
``initData`` string in the ``X-Telegram-Init-Data`` header (see the axios
interceptor in ``frontend/src/utils/api.js``). This module re-verifies that
signature on every API request, so no endpoint can be reached from outside a
genuine Telegram WebView — not just at login.

There is exactly ONE other accepted proof: a **browser session token**, the JWT
minted by ``/api/auth/web/login`` against a username and password (see
``app/web_auth.py``). It is recognised only by its ``web`` claim, so a token
issued to a Telegram session still cannot be replayed from outside Telegram —
opening the dashboard on the public web adds one door and widens nothing else.
Because that token is the whole proof, it is checked against the database on
every request: a disabled login or a bumped ``token_version`` stops working
immediately rather than at expiry.

This sits *in addition to* the per-endpoint JWT/role checks: the origin guard
proves the caller is inside Telegram (or holds a live browser session); the JWT
proves which approved profile they are and what pages they may see.
``require_auth`` below is the minimal "any approved session" JWT check for
endpoints that previously had none.

Wiring (see ``main.py``):
  * ``enforce_telegram_origin_global`` is registered as an app-wide dependency.
    It guards every ``/api/*`` path. It deliberately ignores non-API paths so it
    never blocks the SPA HTML, hashed assets, ``/health`` or the Telegram
    webhook — and it ignores ``/admin/*`` so a browser navigation to an SPA
    route like ``/admin/upload`` (served by the catch-all) is never mistaken for
    an API call.
  * ``enforce_telegram_origin_admin`` is attached at ``include_router`` time to
    the three routers that expose ``/admin/*`` API routes (admin, production,
    leader_tasks). Router-level dependencies only run for that router's own
    matched routes, so there is no collision with the SPA catch-all. It guards
    only the ``/admin/*`` paths (their ``/api/*`` siblings are already covered
    by the global dep).
"""
from typing import Annotated

import hmac
import logging
import secrets

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from jwt import PyJWTError as JWTError

from app.config import settings
from app.routers.auth import _validate_init_data

log = logging.getLogger(__name__)

# Endpoints that legitimately run without the initData header. Each either
# verifies initData itself (from its request body) or must work before/without a
# Telegram session:
#   * /api/auth/webapp             — the login exchange; validates the body's initData
#   * /api/auth/bot-info           — bot username, needed by the pre-login error screens
#   * /api/auth/send-start-hint    — validates its body's initData itself
#   * /api/profiles/registration-options — accepts initData OR a bot-signed reg_token
#                                    (keyboard-button launches never receive initData)
#   * /api/boot-report             — the recovery screen's crash reporter, must work
#                                    when the app failed to boot / user isn't logged in
#   * /api/translations            — public UI strings (no user data); fetched at boot
#   * /api/auth/web/login          — the browser login exchange itself
#   * /api/auth/web/forgot         — password recovery; answers identically either way
#   * /api/auth/web/impersonate    — an admin's «open as this profile», redeemed by a
#                                    tab that has no session yet (and, when that admin
#                                    is signed in through Telegram, no initData either).
#                                    The one-time code IS the proof: minted only for an
#                                    admin, spent on first use, dead in a minute.
_EXEMPT_PATHS = frozenset({
    "/api/auth/webapp",
    "/api/auth/bot-info",
    "/api/auth/send-start-hint",
    "/api/profiles/registration-options",
    "/api/boot-report",
    "/api/translations",
    "/api/auth/web/login",
    "/api/auth/web/forgot",
    "/api/auth/web/impersonate",
})

# Whole subtrees with no session:
#   * /api/android/ — the Android app's own updates (routers/android.py): its
#                     native code has no session, the release is public, and
#                     the one write (publish) carries its own key.
#   * /api/ops/     — the report door (routers/ops_door.py): asked by a Claude
#                     session with its own ask key, every answer allowed first
#                     by a person in Telegram. Each route checks the key itself.
#   * /api/ovens/collector/ — the oven collector on the factory LAN
#                     (routers/ovens.py): no person, its own key, checked by
#                     every route; it can post oven readings and nothing else.
#   * /api/ext/     — the external read API (routers/ext_api.py): another
#                     system, its own key checked by the router; GETs only.
#   * /api/mcp/     — the Telegram MCP connector and its OAuth server
#                     (routers/tg_claude.py): Claude's servers and the person's
#                     browser mid-sign-in, never the app. The MCP endpoint
#                     checks its own OAuth bearer; the consent itself goes
#                     through /api/tg-claude/oauth/approve, which IS guarded.
#   * /api/public/education/ — «Ta'lim» for workers with no profile
#                     (routers/education_public.py): the secret code in the
#                     address is checked by every route; GETs only.
_EXEMPT_PREFIXES = ("/api/android/", "/api/ops/", "/api/ovens/collector/", "/api/ext/", "/api/mcp/",
                    "/api/public/education/")

# The report door's GET (services/ops_door.run_get): a request THIS process
# makes to itself, as the admin who allowed it, after they tapped «Ruxsat
# berish». The mark is random per process and never leaves it, so nothing
# outside can present it; it opens the Telegram-origin wall for a GET only,
# and every endpoint still checks the admin token beside it as it always does.
INTERNAL_HEADER = "X-Ops-Internal"
INTERNAL_MARK = secrets.token_urlsafe(32)


def _internal_get(request: Request) -> bool:
    if request.method != "GET":
        return False
    v = request.headers.get(INTERNAL_HEADER) or ""
    return bool(v) and hmac.compare_digest(v, INTERNAL_MARK)

_INIT_DATA_HEADER = "X-Telegram-Init-Data"


def _bearer_token(request: Request) -> str:
    auth = request.headers.get("authorization", "")
    scheme, _, token = auth.partition(" ")
    return token.strip() if scheme.lower() == "bearer" else ""


def _web_token_live(request: Request) -> bool | None:
    """The standing of a BROWSER session token on this request.

    ``None`` — the request carries no browser token (none at all, an invalid one,
    or a Telegram-issued JWT). ``True`` — a browser token that is still honoured.
    ``False`` — a browser token that is not (login disabled, password reset,
    signed out everywhere, profile gone).

    A standing that could not be READ (the DB pool full, Postgres refusing a
    connection mid-deploy) raises 503 — still refused, but never 401: the
    browser drops its token on any 401 (``utils/api.js``), so a DB hiccup used
    to sign web users out.

    Only tokens minted by ``/api/auth/web/login`` carry ``web``."""
    token = _bearer_token(request)
    if not token:
        return None
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        return None
    if not payload.get("web"):
        return None

    # Revocation is only meaningful if it is checked here: this token IS the
    # caller's whole proof of origin.
    from app.database import SessionLocal
    from app.web_auth import web_session_is_live
    db = SessionLocal()
    try:
        return bool(web_session_is_live(db, payload))
    except Exception:
        log.exception("WEB-LOGIN liveness_unreadable | login=%s", payload.get("wu"))
        raise HTTPException(status_code=503, detail="Session check unavailable, try again")
    finally:
        db.close()


def _has_live_web_session(request: Request) -> bool:
    """True when the request carries a valid, unrevoked BROWSER session token.

    A Telegram-issued JWT reaching this code path is still rejected, so the
    initData wall stands exactly where it did for every session that has one.
    """
    return _web_token_live(request) is True


def _check_init_data(request: Request) -> None:
    """Verify the request carries a valid, in-window Telegram initData header —
    or, failing that, a live browser session token. Raises 401 otherwise. The
    dev bypass ('__dev__') is honored only when DEV_AUTH is on, mirroring
    /api/auth/webapp."""
    init_data = request.headers.get(_INIT_DATA_HEADER, "")

    if init_data == "__dev__":
        if settings.dev_auth:
            return
        if _has_live_web_session(request):
            return
        raise HTTPException(status_code=401, detail="Missing Telegram initData")

    if not init_data:
        if _has_live_web_session(request):
            return
        raise HTTPException(status_code=401, detail="Missing Telegram initData")

    if _validate_init_data(init_data) is None:
        if _has_live_web_session(request):
            return
        raise HTTPException(status_code=401, detail="Invalid or expired Telegram initData")

    # Valid initData proves only that SOME Telegram user opened the mini app, and
    # anybody can. It says nothing about the bearer token riding with it, and the
    # endpoints check that token's signature and expiry alone — so a browser
    # token an admin has since revoked (login disabled, password reset, «sign out
    # everywhere») would go on working for whoever pairs it with their own
    # initData. A browser token is honoured only while it is live, whatever
    # else the request carries.
    if _web_token_live(request) is False:
        raise HTTPException(status_code=401, detail="Session no longer valid")


def enforce_telegram_origin_global(request: Request) -> None:
    """App-wide dependency: guard every real ``/api/*`` API call. Non-API paths
    (SPA HTML, assets, /health, /bot/webhook, /admin/* SPA navigations) are left
    alone — /admin/* API routes are guarded by the router-level dep below."""
    path = request.url.path
    if not path.startswith("/api/"):
        return
    if path in _EXEMPT_PATHS or path.startswith(_EXEMPT_PREFIXES):
        return
    if _internal_get(request):
        return
    _check_init_data(request)


def enforce_telegram_origin_admin(request: Request) -> None:
    """Router-level dependency for routers that expose ``/admin/*`` API routes.
    Only runs for that router's matched routes, so it never sees the SPA
    catch-all. Skips ``/api/*`` paths, already covered by the global dep."""
    if not request.url.path.startswith("/admin/"):
        return
    if _internal_get(request):
        return
    _check_init_data(request)


_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/webapp")


def require_auth(token: Annotated[str, Depends(_oauth2)]) -> dict:
    """Minimal authorization: a valid, unexpired app JWT (issued by
    /api/auth/webapp only to approved profiles). Use on shared/reference
    endpoints that need an approved session but no specific page grant."""
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
