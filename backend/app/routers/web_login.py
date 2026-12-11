"""Browser login — username + password, no Telegram in the loop.

Three public endpoints (login, forgot) plus one that needs a live browser
session (change-password). Everything else about being logged in is unchanged:
the token these mint is the same JWT a Telegram login produces, with the two
extra claims described in ``app/web_auth.py``.

Delivery and recovery both run through the bot, so a person who has never
claimed a profile from a Telegram account has no web login either — that is the
intended shape, not a gap: there would be nowhere to send the password.
"""
import logging
from datetime import datetime, timedelta, timezone
from typing import Annotated, Optional

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from jwt import PyJWTError as JWTError
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app import web_auth
from app.config import settings
from app.speed_limit import client_ip
from app.routers.auth import with_boot
from app.database import get_db
from app.identity import photo_versions, profile_display_name, profile_holders, viewer_profile_key
from app.models import Admin, TelegramUser, WebCredential
from app.services import action_log, signin_guard

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth/web", tags=["web-auth"])
_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/web/login")


def _client_ip(request: Request) -> str:
    """The client address the throttles count by.

    NOT the first hop of X-Forwarded-For: nginx and Cloudflare APPEND to that
    header, so its first entry is whatever the caller typed — one request
    header and every per-IP throttle (login, forgot, impersonate) counted a new
    address each time. ``speed_limit.client_ip`` is THE rule: Cloudflare's
    header is believed only on a connection that really came from Cloudflare,
    else the connecting address."""
    return client_ip(request.scope)


class LoginBody(BaseModel):
    username: str
    password: str
    remember: bool = False
    # Sent by the Android app's pages: sign in like a phone app — stay signed in
    # until signing out (``web_auth.APP_SESSION_DAYS``). Honoured only from the
    # app's own web view; anywhere else it is an ordinary remembered login.
    app: bool = False


def _refused(ip: str, status: int, detail: str) -> HTTPException:
    """A REFUSED sign-in, counted against its address — the only kind the
    per-IP throttle counts (``web_auth.ip_throttled``). A sign-in that opens
    never counts: the plant and the office each reach us from ONE address, so
    counting every sign-in would shut a whole shift out of the login at its
    busiest minute (2026-12-07)."""
    web_auth.record_ip_attempt(ip)
    return HTTPException(status_code=status, detail=detail)


def _device_details(dev: dict, run: int | None = None) -> list:
    """What the action register keeps about the device a sign-in came from."""
    out = [("device", signin_guard.summary(dev["info"])[:120])]
    if dev["info"].get("country"):
        out.append(("country", dev["info"]["country"]))
    if run:
        out.append(("device_fails", run))
    return out


@router.post("/login")
def web_login(body: LoginBody, request: Request, db: Session = Depends(get_db)):
    ip = _client_ip(request)
    username = web_auth.normalize_username(body.username)
    cred = db.query(WebCredential).filter(WebCredential.username == username).first()
    # A login the operator took out of the guard (2026-12-11, Fozilova
    # Dilafruz — ``signin_guard.exempt``): no address throttle, no device
    # block, and its wrong passwords count on nothing.
    free = signin_guard.exempt(db, cred)
    if not free and web_auth.ip_throttled(ip):
        raise HTTPException(status_code=429, detail="too_many_attempts")
    # The device this comes from (services/signin_guard): wrong passwords are
    # counted on IT — never on the login, which nobody can lock any more.
    dev = signin_guard.describe(request)

    if not free and signin_guard.is_blocked(dev):
        # Recorded and put on the admins' alert — with whether the password it
        # typed was RIGHT, the one fact that says a login is in a stranger's
        # hands. Not counted against the address: the device is already stopped.
        ok = bool(cred and cred.enabled and web_auth.verify_password(body.password, cred.password_hash))
        signin_guard.on_blocked_try(dev, username, ok)
        log.warning("WEB-LOGIN device_blocked | login=%s | ip=%s | password_ok=%s",
                    username, ip, int(ok))
        action_log.enrich(target_kind="weblogin", target_id=cred.profile_key if cred else None,
                          details=[("username", username), ("status", "device_blocked")]
                          + _device_details(dev))
        raise HTTPException(status_code=403, detail="device_blocked")

    # An unknown username and a wrong password answer identically, so the form
    # cannot be used to find out who has an account.
    if not cred or not cred.enabled:
        run = signin_guard.on_failure(dev, username, "unknown" if not cred else "disabled")
        action_log.enrich(target_kind="weblogin", target_id=cred.profile_key if cred else None,
                          details=[("username", username)] + _device_details(dev, run))
        raise _refused(ip, 401, "invalid_credentials")

    if not web_auth.verify_password(body.password, cred.password_hash):
        if free:
            log.info("WEB-LOGIN fail_exempt | login=%s | ip=%s", cred.username, ip)
            action_log.enrich(target_kind="weblogin", target_id=cred.profile_key,
                              details=[("login", cred.username), ("status", "exempt")]
                              + _device_details(dev))
            raise HTTPException(status_code=401, detail="invalid_credentials")
        run = signin_guard.on_failure(dev, username, "fail")
        action_log.enrich(target_kind="weblogin", target_id=cred.profile_key,
                          details=[("login", cred.username)] + _device_details(dev, run))
        raise _refused(ip, 401, "invalid_credentials")

    identity = web_auth.session_identity(db, cred.profile_key)
    if not identity:
        # The credential outlived its profile's registration (holder unassigned,
        # profile deleted). Nothing to log in AS, and no DM address either.
        log.warning("web login: no session identity for %s", cred.profile_key)
        raise HTTPException(status_code=403, detail="profile_unavailable")

    web_auth.clear_failures(db, cred)
    cred.last_login_at = datetime.now(timezone.utc)
    db.commit()
    app = body.app and web_auth.from_app(request.headers.get("user-agent"))
    log.info("WEB-LOGIN signin | login=%s | profile=%s | ip=%s | app=%s",
             cred.username, cred.profile_key, ip, int(app))

    token = web_auth.create_web_jwt(identity, cred, body.remember or app, app=app)
    # A device this profile never signed in from → its holders hear of it, with
    # «Men emas» (services/signin_guard).
    signin_guard.on_success(dev, cred, identity)
    # The login NAME and the profile it belongs to — never the secret that
    # opened it, in details, changes or reason.
    details = [("login", cred.username), ("role", identity["role"])] + _device_details(dev)
    if app:
        details.append(("surface", "android"))
    action_log.enrich(
        target_kind="weblogin", target_id=cred.profile_key,
        target_name=identity["full_name"],
        details=details,
    )
    user = db.query(TelegramUser).filter_by(telegram_id=identity["telegram_id"]).first()
    admin = db.query(Admin).filter_by(telegram_id=identity["telegram_id"]).first()

    return with_boot(db, {
        "status":      "approved",
        "role":        identity["role"],
        "role_id":     identity["role_id"],
        "full_name":   identity["full_name"],
        "token":       token,
        "telegram_id": identity["telegram_id"],
        "language":    (user.language if user else None) or (admin.language if admin else None) or "uz",
        # A browser session is bound to ONE profile — the credential names it.
        # Offering the Telegram role-switcher here would move the session to a
        # profile this password was never issued for.
        "roles":           [],
        "active_role_ref": identity["role_ref"],
        # The profile this session IS — the wallet keeps it beside the token so
        # the header menu can draw every signed-in profile with its own avatar.
        "profile_key":     cred.profile_key,
        "photo_ver":       photo_versions(db, [cred.profile_key]).get(cred.profile_key),
        "web":             True,
        "web_login": {
            "username":      cred.username,
            "profile":       profile_display_name(db, cred.profile_key),
            "last_login_at": cred.last_login_at.isoformat(),
        },
    })


class ImpersonateBody(BaseModel):
    code: str


@router.post("/impersonate")
def web_impersonate(body: ImpersonateBody, request: Request, db: Session = Depends(get_db)):
    """Redeem the one-time code an admin's «open as this profile» produced.

    Unauthenticated by construction, and exempt in ``security.py`` for the same
    reason ``/login`` is: the tab redeeming this has no session yet, and on a
    machine whose admin is signed in through TELEGRAM it has no initData either
    (a plain browser tab is not a WebView). The code IS the proof — minted only
    for an admin who passed every check on the other side, single-use, and dead
    in a minute.

    ``last_login_at`` is deliberately NOT touched. That field answers when this
    PERSON last signed in, and it is read back to them on their own profile
    page; an admin looking around is not that, and writing it there would make
    the register quietly lie to the one person it is for.
    """
    ip = _client_ip(request)
    if web_auth.ip_throttled(ip):
        raise HTTPException(status_code=429, detail="too_many_attempts")

    rec = web_auth.redeem_impersonation(body.code)
    if not rec:
        # Never spent, already spent, or older than a minute — one answer for
        # all three, because the caller can do nothing different about any of
        # them but press the button again.
        raise _refused(ip, 400, "invalid_code")

    cred = db.query(WebCredential).filter(
        WebCredential.profile_key == rec["profile_key"]).first()
    # Re-checked here and not only at minting time: a login disabled or deleted
    # in the seconds between the two presses must not still open.
    if not cred or not cred.enabled:
        raise HTTPException(status_code=403, detail="login_disabled")

    identity = web_auth.session_identity(db, cred.profile_key)
    if not identity:
        raise HTTPException(status_code=403, detail="profile_unavailable")

    # Never "remember me": an impersonated session belongs to the tab it was
    # opened in and to nothing else — see utils/session.js, which keeps it out
    # of localStorage so it can neither outlive the tab nor disturb the admin's
    # own session in the tabs beside it.
    token = web_auth.create_web_jwt(identity, cred, False, impersonated_by=rec["by"])
    log.info("WEB-LOGIN impersonate_open | login=%s | profile=%s | by=%s | ip=%s",
             cred.username, cred.profile_key, (rec["by"] or {}).get("name") or "?", ip)
    action_log.enrich(
        target_kind="weblogin", target_id=cred.profile_key,
        target_name=identity["full_name"],
        details=[("login", cred.username), ("role", identity["role"]),
                 ("by", (rec["by"] or {}).get("name") or "")],
    )

    user = db.query(TelegramUser).filter_by(telegram_id=identity["telegram_id"]).first()
    admin = db.query(Admin).filter_by(telegram_id=identity["telegram_id"]).first()
    return with_boot(db, {
        "status":      "approved",
        "role":        identity["role"],
        "role_id":     identity["role_id"],
        "full_name":   identity["full_name"],
        "token":       token,
        "telegram_id": identity["telegram_id"],
        "language":    (user.language if user else None) or (admin.language if admin else None) or "uz",
        "roles":           [],
        "active_role_ref": identity["role_ref"],
        "profile_key":     cred.profile_key,
        "photo_ver":       photo_versions(db, [cred.profile_key]).get(cred.profile_key),
        "web":             True,
        # What makes the tab say so instead of looking like an ordinary login.
        "impersonated":    rec["by"],
        "web_login": {
            "username":      cred.username,
            "profile":       profile_display_name(db, cred.profile_key),
            "last_login_at": cred.last_login_at.isoformat() if cred.last_login_at else None,
        },
    })


class ForgotBody(BaseModel):
    username: str


@router.post("/forgot")
def web_forgot(body: ForgotBody, request: Request, db: Session = Depends(get_db)):
    """ASK the profile's Telegram holders «was it you?» (2026-12-07,
    ``signin_guard.ask_reset``): «Ha» sends the new password and ends every
    other sign-in, «Yo'q» changes nothing and alerts every admin with what the
    device said about itself. Nothing at all with no holder.

    Always answers ``{"ok": true}``. Whether the username exists, whether the
    profile still has a holder, whether the DM reached anyone — none of it is
    reflected back, because this endpoint is unauthenticated and the answer
    would otherwise be a membership oracle.
    """
    ip = _client_ip(request)
    username = web_auth.normalize_username(body.username)
    cred = db.query(WebCredential).filter(WebCredential.username == username).first()
    free = signin_guard.exempt(db, cred)   # 2026-12-11, see web_login
    if not free:
        if web_auth.ip_throttled(ip):
            raise HTTPException(status_code=429, detail="too_many_attempts")
        web_auth.record_ip_attempt(ip)
    dev = signin_guard.describe(request)

    if not free and signin_guard.is_blocked(dev):
        # A blocked device asks nobody anything; the admins see it tried.
        signin_guard.on_blocked_try(dev, username, False, what="forgot")
        log.info("WEB-LOGIN self_reset_skipped | login=%s | ip=%s | reason=device_blocked",
                 username, ip)
        action_log.enrich(target_kind="weblogin", target_id=cred.profile_key if cred else None,
                          details=[("username", username), ("status", "device_blocked")]
                          + _device_details(dev))
        return {"ok": True}
    signin_guard.note(dev, "forgot", username)
    # No cooldown on the password's age any more: a stranger typing a name
    # changes nothing now — only the holder's «Ha» does — and
    # `signin_guard.ask_reset` asks one question per login per 15 minutes.
    if cred and cred.enabled and not profile_holders(db, cred.profile_key):
        # No Telegram account to ask (2026-11-28, «A login without Telegram»):
        # anybody who typed the name could otherwise lock the person out. The
        # password stays; they ask an admin for a new one.
        log.info("WEB-LOGIN self_reset_skipped | login=%s | profile=%s | ip=%s | reason=no_holder",
                 cred.username, cred.profile_key, ip)
        action_log.enrich(target_kind="weblogin", target_id=cred.profile_key,
                          details=[("login", cred.username), ("status", "no_holder")]
                          + _device_details(dev))
    elif cred and cred.enabled:
        try:
            asked = signin_guard.ask_reset(dev, cred)
        except Exception:  # noqa: BLE001 — the caller hears «ok» whatever happens
            log.exception("web forgot: could not ask the holders of %s", cred.username)
            asked = "failed"
        log.info("WEB-LOGIN self_reset_asked | login=%s | profile=%s | ip=%s | state=%s",
                 cred.username, cred.profile_key, ip, asked)
        action_log.enrich(
            target_kind="weblogin", target_id=cred.profile_key,
            details=[("login", cred.username), ("status", asked)] + _device_details(dev),
        )
    else:
        # The answer to the caller is identical either way; the register still
        # says which name was tried, because that is what an audit is for.
        action_log.enrich(target_kind="weblogin",
                          details=[("username", username), ("status", "unknown")]
                          + _device_details(dev))
    return {"ok": True}


def _web_caller(token: Annotated[str, Depends(_oauth2)], db: Session = Depends(get_db)) -> dict:
    """A live BROWSER session. Deliberately narrower than the app-wide
    ``require_auth``: changing a web password from inside Telegram would be
    changing a credential the caller never had to prove they hold."""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    if not payload.get("web") or not web_auth.web_session_is_live(db, payload):
        raise HTTPException(status_code=401, detail="Not a web session")
    return payload


class ChangePasswordBody(BaseModel):
    # What a bundle from before 2026-12-07 still sends; refused below.
    current_password: Optional[str] = None
    new_password: Optional[str] = None


def _any_caller(token: Annotated[str, Depends(_oauth2)]) -> dict:
    """Any live session — browser or Telegram. The app-wide origin guard has
    already run for this request, so a Telegram-issued token here arrived with
    valid initData and a web token with nothing else; web-token revocation is
    still re-checked by the caller below."""
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


@router.post("/password")
def change_password(body: ChangePasswordBody, payload: dict = Depends(_any_caller)):
    """A password the person TYPES — refused from 2026-12-07 (the operator:
    «No one should be able to set custom passwords anymore»). The self-chosen
    ones were the weak ones the November attack went after. A new password is
    generated by `POST /password/new`; a tab from before that still offers the
    old form gets this answer and says the save failed."""
    raise HTTPException(status_code=410, detail="custom_password_off")


@router.post("/password/new")
def new_own_password(payload: dict = Depends(_any_caller), db: Session = Depends(get_db)):
    """Generate a new password for the caller's OWN login, from EITHER surface.

    Nothing is typed, not even the current password: the session itself is the
    proof — a browser session was opened with the password, a Telegram session
    with initData, which is the very proof every password is DELIVERED against.
    Every other session on the login ends (``token_version``); a browser caller
    gets a fresh token so the device it asked from stays signed in.

    The password reaches the person and nobody else: it is DM'd to the
    profile's Telegram holders, and a BROWSER caller also gets it in this one
    answer, shown once with a copy button (the operator, 2026-12-07: «They
    should be able to generate new secure passwords anytime for only
    themselves»). A Telegram caller gets ``sent`` only — the bot carries it.
    """
    is_web = bool(payload.get("web"))
    if is_web:
        if not web_auth.web_session_is_live(db, payload):
            raise HTTPException(status_code=401, detail="Not a live web session")
        cred = db.query(WebCredential).filter(
            WebCredential.username == payload.get("wu")).first()
    else:
        key = viewer_profile_key(db, payload)
        cred = db.query(WebCredential).filter(
            WebCredential.profile_key == key).first() if key else None
    if not cred:
        raise HTTPException(status_code=404, detail="no_web_login")
    if not cred.enabled:
        # An admin disabled this login on purpose; a new password must not be a
        # way to argue with that (and it would not log in anyway).
        raise HTTPException(status_code=403, detail="login_disabled")
    if payload.get("imp"):
        # An admin's «open as» tab is not the person: it may look, never take
        # their password. An admin resets one on the profile page instead.
        raise HTTPException(status_code=403, detail="impersonated")

    password = web_auth.generate_password()
    web_auth.set_password(cred, password)
    cred.token_version = (cred.token_version or 1) + 1
    web_auth.clear_failures(db, cred)
    db.commit()
    sent = web_auth.dm_credentials(db, cred.profile_key, cred.username, password, kind="self")
    log.info("WEB-LOGIN self_new | login=%s | profile=%s | via=%s | dm_sent=%s",
             cred.username, cred.profile_key, "web" if is_web else "telegram", sent)
    action_log.enrich(
        target_kind="weblogin", target_id=cred.profile_key,
        details=[("login", cred.username), ("source", "web" if is_web else "telegram"),
                 ("sent", bool(sent))],
    )
    if not is_web:
        # The bot carries it. When it could not (a chat the person closed),
        # the answer does — this caller IS the person, proven by initData — so
        # the old password is never gone with the new one delivered nowhere.
        return {"ok": True, "sent": sent, **({} if sent else {"password": password})}

    identity = web_auth.session_identity(db, cred.profile_key)
    if not identity:
        raise HTTPException(status_code=403, detail="profile_unavailable")
    remember = _is_long_session(payload)
    # The re-issued token inherits ``imp`` and ``app``: an impersonated tab
    # must not turn into an ordinary session of the person, and the phone
    # that asked stays signed in like an app.
    return {"ok": True, "sent": sent, "username": cred.username, "password": password,
            "token": web_auth.create_web_jwt(
                identity, cred, remember, impersonated_by=payload.get("imp"),
                app=bool(payload.get("app")))}


def _is_long_session(payload: dict) -> bool:
    """Preserve the caller's "remember me" choice across a password change:
    anything valid for more than a day was a remembered session."""
    exp = payload.get("exp")
    if not exp:
        return False
    remaining = datetime.fromtimestamp(exp, tz=timezone.utc) - datetime.now(timezone.utc)
    return remaining.total_seconds() > web_auth.SESSION_HOURS * 3600


@router.post("/refresh")
def web_refresh(request: Request, payload: dict = Depends(_web_caller),
                db: Session = Depends(get_db)):
    """Re-issue the Android app's session so it never runs out while in use.

    The app calls this at most once a day (``utils/appSession.js``), with the
    token it holds — an app token, or one minted before the app signed in like
    an app (a 12-hour or 30-day browser token), which this turns into an app
    token so nobody already signed in is ever asked for a password again.

    Re-derived from the profile, never copied from the old token: the claims a
    year-long session carries must not go stale. A token that is no longer live
    (password changed, login disabled, signed out everywhere) is refused by
    ``_web_caller`` with 401, exactly as every other request refuses it.

    Two refusals, both 403: a browser tab (its sessions keep their own rules —
    a shared PC must still forget an unticked login with the tab), and an
    impersonated session, which belongs to the screen that opened it.
    """
    if payload.get("imp"):
        raise HTTPException(status_code=403, detail="not_refreshable")
    if not web_auth.from_app(request.headers.get("user-agent")):
        raise HTTPException(status_code=403, detail="not_app")
    cred = db.query(WebCredential).filter(WebCredential.username == payload.get("wu")).first()
    if not cred:
        raise HTTPException(status_code=401, detail="No web login")
    identity = web_auth.session_identity(db, cred.profile_key)
    if not identity:
        raise HTTPException(status_code=403, detail="profile_unavailable")
    if not payload.get("app"):
        log.info("WEB-LOGIN app_upgrade | login=%s | profile=%s",
                 cred.username, cred.profile_key)
    return {"ok": True, "app": True,
            "token": web_auth.create_web_jwt(identity, cred, True, app=True)}


@router.get("/session")
def web_session(request: Request, payload: dict = Depends(_web_caller),
                db: Session = Depends(get_db)):
    """Rebuild the full auth payload for a browser that already holds a token.

    The reload path. It re-derives everything from the profile rather than
    restoring a snapshot the browser kept, so a rename, a role change or a
    revoked login takes effect on the next page load instead of persisting in
    somebody's tab until the token expires.

    That has to include the TOKEN, because every API call is answered from the
    claims inside it, not from this payload: re-deriving only the payload put
    the new name in the header while the pages went on asking as the person
    the token was minted for. A token whose identity claims went stale comes
    back re-issued (``token``) with its own lifetime unchanged, and the browser
    swaps it in — so «sign out and in again» is never the fix.
    """
    cred = db.query(WebCredential).filter(WebCredential.username == payload.get("wu")).first()
    if not cred:
        raise HTTPException(status_code=401, detail="No web login")

    identity = web_auth.session_identity(db, cred.profile_key)
    if not identity:
        raise HTTPException(status_code=403, detail="profile_unavailable")
    if not payload.get("imp"):
        # A device already signed in is the profile's own, silently — so its
        # next sign-in is not reported as a new device (services/signin_guard).
        signin_guard.touch(signin_guard.describe(request), cred.profile_key)

    stale = web_auth.stale_claims(identity, payload)
    if stale:
        log.info("WEB-LOGIN claims_refreshed | login=%s | profile=%s | stale=%s",
                 cred.username, cred.profile_key, ",".join(stale))

    user = db.query(TelegramUser).filter_by(telegram_id=identity["telegram_id"]).first()
    admin = db.query(Admin).filter_by(telegram_id=identity["telegram_id"]).first()
    out = {
        "status":      "approved",
        "role":        identity["role"],
        "role_id":     identity["role_id"],
        "full_name":   identity["full_name"],
        "telegram_id": identity["telegram_id"],
        "language":    (user.language if user else None) or (admin.language if admin else None) or "uz",
        "roles":           [],
        "active_role_ref": identity["role_ref"],
        "profile_key":     cred.profile_key,
        "photo_ver":       photo_versions(db, [cred.profile_key]).get(cred.profile_key),
        "web":             True,
        # Re-derived from the TOKEN, so an impersonated tab goes on saying so
        # after a reload and a navigation. Nothing about what the session may do
        # depends on it — only what the screen admits to being.
        "impersonated":    payload.get("imp") or None,
        "web_login": {
            "username":      cred.username,
            "profile":       profile_display_name(db, cred.profile_key),
            "last_login_at": cred.last_login_at.isoformat() if cred.last_login_at else None,
        },
    }
    caller = payload
    if stale:
        out["token"] = web_auth.reissue_web_jwt(identity, cred, payload)
        try:
            caller = jwt.decode(out["token"], settings.secret_key, algorithms=[settings.algorithm])
        except JWTError:
            caller = None
    # What every route waits on, in this same answer (routers/settings.boot_extras).
    if caller:
        from app.routers.settings import boot_extras
        extras = boot_extras(db, caller)
        if extras:
            out["boot"] = extras
    return out
