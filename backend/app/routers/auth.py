import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qsl, unquote

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
import jwt
from jwt import PyJWTError as JWTError
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.identity import photo_versions, profile_key, role_row_profile_key
from app.models import Admin, Language, RegistrationNotice, RoleProfile, TelegramUser, TelegramUserRole
from app.services import action_log

router = APIRouter(prefix="/api/auth", tags=["auth"])

VALID_ROLES = {"top-manager", "shift-manager", "supervisor", "leader", "guest",
               "idle-owner"}

# Sentinel role_ref for the admin's own "admin" profile in the role switcher.
# Real telegram_user_roles ids autoincrement from 1, so 0 never collides.
ADMIN_ROLE_REF = 0
# «Demo brigadir» in the profile switcher (docs/demo-brigadir.md): not a
# telegram_user_roles row in `public` — the demo world's forwarder answers a
# switch to it and every launch while it is the active one.
DEMO_ROLE_REF = -9_000_001

_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/webapp")

SHIFT_ADMIN_SLOTS = [
    {"name": "Shift Admin 1", "shift": 1},
    {"name": "Shift Admin 2", "shift": 1},
    {"name": "Shift Admin 3", "shift": 2},
    {"name": "Shift Admin 4", "shift": 2},
]


def _validate_init_data(init_data: str) -> dict | None:
    # Fail closed with no bot token: the HMAC key would then be derived from an
    # empty secret, making every initData signature forgeable by anyone.
    if not (settings.telegram_bot_token or "").strip():
        return None
    try:
        params = dict(parse_qsl(init_data, strict_parsing=True))
    except Exception:
        return None

    recv_hash = params.pop("hash", "")
    if not recv_hash:
        return None

    data_check = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", settings.telegram_bot_token.encode(), hashlib.sha256).digest()
    calc_hash = hmac.new(secret, data_check.encode(), hashlib.sha256).hexdigest()

    if not hmac.compare_digest(calc_hash, recv_hash):
        return None

    # Freshness: initData is signed once at launch and its hash stays valid
    # forever (the bot token never changes), so without an age limit a captured
    # string is replayable indefinitely. Reject anything older than the
    # configured window. Missing/garbled auth_date is treated as invalid.
    max_age = settings.init_data_max_age_hours * 3600
    if max_age > 0:
        try:
            auth_age = time.time() - int(params.get("auth_date", ""))
        except (TypeError, ValueError):
            return None
        # A small negative skew (client clock ahead of server) is fine; a large
        # future auth_date is not.
        if auth_age > max_age or auth_age < -300:
            return None

    user_str = params.get("user")
    if user_str:
        try:
            params["user"] = json.loads(unquote(user_str))
        except Exception:
            return None

    return params


def create_jwt(telegram_id: int, role: str, full_name: str, role_id: int | None = None,
               role_ref: int | None = None) -> str:
    payload = {
        "sub":       str(telegram_id),
        "role":      role,
        "full_name": full_name,
        "role_id":   role_id,
        "role_ref":  role_ref,   # telegram_user_roles.id of the active role
        "exp":       datetime.utcnow() + timedelta(hours=settings.access_token_expire_hours),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)


def _admin_profile_name(db: Session, admin_row: Admin | None) -> str | None:
    """Canonical name of the admin's claimed profile (admins.profile_id →
    role_profiles). Profiles are the identity shown everywhere in the app;
    the Telegram account name is only a fallback for unbound legacy admins."""
    if not admin_row or not admin_row.profile_id:
        return None
    p = db.query(RoleProfile).filter_by(id=admin_row.profile_id, role="admin").first()
    return p.name if p else None


def _serialize_role(r: TelegramUserRole, key: str | None = None) -> dict:
    return {
        "id":        r.id,
        "role":      r.role,
        "role_id":   r.role_id,
        "full_name": r.full_name,
        "status":    r.status,
        # The PROFILE this registration switches into — `role_id` is not it for
        # leaders (that column holds the unit), so the key is resolved, never
        # rebuilt on the client. `photo_ver` is filled in by _switcher_rows.
        "profile_key": key,
        "photo_ver":   None,
    }


def _switcher_rows(db: Session, rows, first: list[dict] | None = None) -> list[dict]:
    """The role-switcher payload: every profile the account can become, each
    carrying its own avatar.

    A profile is the same person wherever it is drawn, so the switcher shows the
    same photo the header, the sidebar and /profile show. Without the key and
    the version the menu had nothing to ask the photo endpoint with, and fell
    back to initials on every row but the active one.
    """
    out = list(first or [])
    out += [_serialize_role(r, role_row_profile_key(db, r, heal=False)) for r in rows]
    vers = photo_versions(db, [e.get("profile_key") for e in out])
    for e in out:
        e["photo_ver"] = vers.get(e.get("profile_key"))
    return out


def demo_switch_row() -> dict:
    return {"id": DEMO_ROLE_REF, "role": "supervisor", "role_id": None,
            "full_name": "Demo brigadir", "status": "approved", "profile_key": None,
            "photo_ver": None, "demo": True}


def account_switcher(db: Session, telegram_id: int) -> tuple[list[dict], int | None]:
    """The account's OWN profiles as the switcher lists them (the admin profile
    first for an admin), and the one it last used — read-only."""
    admin_row = db.query(Admin).filter_by(telegram_id=telegram_id).first()
    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
    rows = (db.query(TelegramUserRole).filter_by(telegram_id=telegram_id)
            .order_by(TelegramUserRole.id).all()) if user else []
    rows = [r for r in rows if r.status != "rejected" and r.role != "admin"]
    first = []
    if admin_row:
        first = [{"id": ADMIN_ROLE_REF, "role": "admin", "role_id": None,
                  "full_name": _admin_profile_name(db, admin_row) or "Admin",
                  "status": "approved",
                  "profile_key": profile_key("admin", admin_row.profile_id)}]
    out = _switcher_rows(db, rows, first=first)
    refs = {e["id"] for e in out if e.get("status") == "approved"}
    last = user.active_role_ref if user and user.active_role_ref in refs else None
    return out, (last if last is not None else (ADMIN_ROLE_REF if admin_row else None))


def with_demo_row(db: Session, out):
    """Real worker: an approved sign-in of an account that holds the demo gets
    «Demo brigadir» as one more row of its switcher."""
    from app import demo_mode
    from app.services import demo_world
    if demo_mode.PROCESS or not isinstance(out, dict) or out.get("status") != "approved":
        return out
    tid = out.get("telegram_id")
    if not tid or (demo_world.members(db).get(str(tid)) or {}).get("status") != "approved":
        return out
    if not out.get("roles"):            # an admin with no other profile: list it too
        out["roles"], _ = account_switcher(db, tid)
        out.setdefault("active_role_ref", ADMIN_ROLE_REF)
    out["roles"] = [*out["roles"], demo_switch_row()]
    return out


def demo_signin_switcher(telegram_id: int, out: dict) -> dict:
    """Real worker, on the demo process's answer to a member's sign-in: its
    switcher is the account's own profiles plus «Demo brigadir», the active one."""
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        rows, _ = account_switcher(db, telegram_id)
    finally:
        db.close()
    out["roles"] = [*rows, demo_switch_row()]
    out["active_role_ref"] = DEMO_ROLE_REF
    return out


class WebAppLoginRequest(BaseModel):
    init_data: str


def with_boot(db: Session, out):
    """An approved sign-in answer, carrying what every route waits on — the
    page-access matrix and the caller's capabilities — so the client need not
    ask for them in a second round trip (routers/settings.boot_extras). The
    caller is the TOKEN being handed out, decoded exactly as require_auth would
    decode it on the next request."""
    if not isinstance(out, dict) or out.get("status") != "approved" or not out.get("token"):
        return out
    try:
        caller = jwt.decode(out["token"], settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        return out
    from app.routers.settings import boot_extras  # lazy: settings imports nothing of auth
    extras = boot_extras(db, caller)
    if extras:
        out["boot"] = extras
    return out


@router.post("/webapp")
def webapp_login(body: WebAppLoginRequest, request: Request, db: Session = Depends(get_db)):
    from app import demo_mode
    from app.demo_world_proc import MEMBER_HEADER
    # Only the real worker's forwarder sets it, and only in the demo process
    # does it mean anything: an approved demo member (docs/demo-brigadir.md).
    member = demo_mode.PROCESS and request.headers.get(MEMBER_HEADER) == "1"
    return with_boot(db, with_demo_row(db, _webapp_login(body, db, demo_member=member)))


def _webapp_login(body: WebAppLoginRequest, db: Session, demo_member: bool = False):
    import logging; _log = logging.getLogger(__name__)

    # Dev bypass: empty init_data when running outside Telegram.
    # Gated behind DEV_AUTH=1 — in production, missing initData must never
    # grant access (this endpoint is public).
    if not body.init_data or body.init_data == "__dev__":
        if not settings.dev_auth:
            raise HTTPException(status_code=401, detail="Missing Telegram initData")
        first_admin = db.query(Admin).order_by(Admin.id).first()
        _log.warning("AUTH: __dev__ bypass fired, returning admin_id=%s",
                     first_admin.telegram_id if first_admin else None)
        if first_admin:
            dev_name = _admin_profile_name(db, first_admin) or "Dev Admin"
            token = create_jwt(first_admin.telegram_id, "admin", dev_name)
            return {"status": "approved", "role": "admin", "full_name": dev_name, "token": token, "telegram_id": first_admin.telegram_id}
        return {"status": "not_registered"}

    parsed = _validate_init_data(body.init_data)
    if not parsed:
        raise HTTPException(status_code=401, detail="Invalid Telegram initData")

    tg_user = parsed.get("user", {})
    telegram_id = tg_user.get("id")
    if not telegram_id:
        raise HTTPException(status_code=400, detail="No user ID in initData")
    # Telegram account name from initData — refreshed on every login so the
    # admin profiles list can show who actually holds each profile.
    tg_name = " ".join(
        p for p in (tg_user.get("first_name"), tg_user.get("last_name")) if p
    ).strip() or None
    if demo_member:
        from app.services import demo_world
        demo_world.ensure_member(db, telegram_id, tg_user.get("username"), tg_name)

    admin_row = db.query(Admin).filter_by(telegram_id=telegram_id).first()
    is_admin = admin_row is not None
    _log.warning("AUTH: telegram_id=%s  is_admin=%s", telegram_id, is_admin)

    # Admin check — no telegram_users record needed
    if is_admin:
        # The admin's display name is their claimed profile, never the
        # Telegram account name (that lives in tg_name for the holder chips).
        full_name = _admin_profile_name(db, admin_row) or tg_name or "Admin"

        # An admin may also have registered regular roles (via /register). If so,
        # expose an "admin" profile alongside them so they can switch in the app.
        user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
        roles = (
            db.query(TelegramUserRole)
            .filter_by(telegram_id=telegram_id)
            .order_by(TelegramUserRole.id)
            .all()
            if user else []
        )
        # role='admin' rows are /adminreg plumbing (pending requests only —
        # approvals delete the row and write the admins table instead); the
        # switcher's "admin" entry is the ADMIN_ROLE_REF sentinel below.
        visible = [r for r in roles if r.status != "rejected" and r.role != "admin"]

        if user and tg_name and user.tg_name != tg_name:
            user.tg_name = tg_name
            db.commit()

        if not visible:
            token = create_jwt(telegram_id, "admin", full_name)
            action_log.enrich(
                target_kind="user", target_id=telegram_id, target_name=full_name,
                details=[("status", "approved"), ("role", "admin")],
            )
            return {"status": "approved", "role": "admin", "full_name": full_name,
                    "token": token, "telegram_id": telegram_id,
                    "language": (user.language if user else None) or admin_row.language or "uz"}

        admin_profile = {"id": ADMIN_ROLE_REF, "role": "admin", "role_id": None,
                         "full_name": full_name, "status": "approved",
                         "profile_key": profile_key("admin", admin_row.profile_id)}
        approved = [r for r in visible if r.status == "approved"]
        valid_refs = {ADMIN_ROLE_REF} | {r.id for r in approved}

        active_ref = user.active_role_ref if user.active_role_ref in valid_refs else ADMIN_ROLE_REF

        if active_ref == ADMIN_ROLE_REF:
            active_role, active_role_id, active_name = "admin", None, full_name
        else:
            ar = next(r for r in approved if r.id == active_ref)
            active_role, active_role_id, active_name = ar.role, ar.role_id, ar.full_name

        user.last_seen = datetime.now(timezone.utc)
        user.active_role_ref = active_ref
        db.commit()

        token = create_jwt(telegram_id, active_role, active_name, active_role_id,
                           None if active_ref == ADMIN_ROLE_REF else active_ref)
        action_log.enrich(
            target_kind="user", target_id=telegram_id, target_name=active_name,
            details=[("status", "approved"), ("role", active_role)],
        )
        return {
            "status":      "approved",
            "role":        active_role,
            "role_id":     active_role_id,
            "full_name":   active_name,
            "token":       token,
            "telegram_id": telegram_id,
            "language":    user.language or "uz",
            "roles":       _switcher_rows(db, visible, first=[admin_profile]),
            "active_role_ref": active_ref,
        }

    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()

    if not user:
        action_log.enrich(target_kind="user", target_id=telegram_id,
                          target_name=tg_name,
                          details=[("status", "not_registered")])
        return {"status": "not_registered"}

    roles = (
        db.query(TelegramUserRole)
        .filter_by(telegram_id=telegram_id)
        .order_by(TelegramUserRole.id)
        .all()
    )
    if not roles:
        action_log.enrich(target_kind="user", target_id=telegram_id,
                          target_name=tg_name,
                          details=[("status", "not_registered")])
        return {"status": "not_registered"}

    approved = [r for r in roles if r.status == "approved"]
    pending  = [r for r in roles if r.status == "pending"]

    if not approved:
        if pending:
            action_log.enrich(
                target_kind="user", target_id=telegram_id,
                target_name=pending[-1].full_name,
                details=[("status", "pending"), ("role", pending[-1].role)],
            )
            return {"status": "pending", "full_name": pending[-1].full_name}
        action_log.enrich(target_kind="user", target_id=telegram_id,
                          target_name=tg_name,
                          details=[("status", "rejected")])
        return {"status": "rejected"}

    # Active role: the one last used, as long as it is still approved
    active = next((r for r in approved if r.id == user.active_role_ref), approved[0])

    user.last_seen = datetime.now(timezone.utc)
    user.active_role_ref = active.id
    user.tg_name = tg_name or user.tg_name
    db.commit()

    token = create_jwt(telegram_id, active.role, active.full_name, active.role_id, active.id)
    action_log.enrich(
        target_kind="user", target_id=telegram_id, target_name=active.full_name,
        details=[("status", "approved"), ("role", active.role)],
        unit_id=active.role_id if active.role in ("supervisor", "leader") else None,
    )
    return {
        "status":    "approved",
        "role":      active.role,
        "role_id":   active.role_id,
        "full_name": active.full_name,
        "token":     token,
        "telegram_id": telegram_id,
        "language":  user.language or "uz",
        "roles":     _switcher_rows(db, [r for r in roles if r.status != "rejected"]),
        "active_role_ref": active.id,
    }


def _decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")


def _telegram_session_only(payload: dict) -> None:
    """Refuse a browser login (username + password, `web` claim).

    Such a token is the session of ONE profile; its `sub` is merely the Telegram
    account that holds that profile. Everything below acts on the ACCOUNT — it
    moves to another of its roles (the admin one included), drops roles or
    deletes the registration — and that is Telegram's door. Whoever merely knew a
    leader's browser password must not be able to step into an admin session of
    the account that holds the leader profile, or wipe that account's roles.
    (A browser session has no role switcher: `roles: []`.)"""
    if payload.get("web"):
        raise HTTPException(status_code=403, detail="Not available in a browser session")


class SwitchRoleBody(BaseModel):
    role_ref: int


@router.post("/switch-role")
def switch_role(body: SwitchRoleBody, token: str = Depends(_oauth2), db: Session = Depends(get_db)):
    """Re-issue the JWT for another approved role the caller holds, and
    remember it as the last-used role for the next login."""
    payload = _decode_token(token)
    _telegram_session_only(payload)
    telegram_id = int(payload["sub"])

    # Switch into the admin's own "admin" profile (not a telegram_user_roles row).
    if body.role_ref == ADMIN_ROLE_REF:
        admin_row = db.query(Admin).filter_by(telegram_id=telegram_id).first()
        if not admin_row:
            raise HTTPException(status_code=403, detail="Not an admin")
        user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
        if user:
            user.active_role_ref = ADMIN_ROLE_REF
            db.commit()
        full_name = _admin_profile_name(db, admin_row) or "Admin"
        new_token = create_jwt(telegram_id, "admin", full_name)
        action_log.enrich(
            target_kind="profile",
            target_id=profile_key("admin", admin_row.profile_id),
            target_name=full_name,
            changes=[("role", payload.get("role"), "admin")],
        )
        return {
            "token":     new_token,
            "role":      "admin",
            "role_id":   None,
            "full_name": full_name,
            "active_role_ref": ADMIN_ROLE_REF,
        }

    target = db.query(TelegramUserRole).filter_by(id=body.role_ref, telegram_id=telegram_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Role not found")
    if target.status != "approved":
        raise HTTPException(status_code=403, detail="Role is not approved")
    # Defence in depth: a telegram_user_roles row must never mint an admin
    # session. Admin is reachable only through the ADMIN_ROLE_REF branch above,
    # which checks the Admin table; a row whose role was somehow set to "admin"
    # (e.g. via a misused users-manage grant) cannot be switched into.
    if target.role == "admin":
        raise HTTPException(status_code=403, detail="Role is not switchable")

    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
    if user:
        user.active_role_ref = target.id
        db.commit()

    new_token = create_jwt(telegram_id, target.role, target.full_name, target.role_id, target.id)
    action_log.enrich(
        target_kind="profile", target_id=profile_key(target.role, target.role_id),
        target_name=target.full_name,
        details=[("profile", target.full_name)],
        changes=[("role", payload.get("role"), target.role)],
    )
    return {
        "token":     new_token,
        "role":      target.role,
        "role_id":   target.role_id,
        "full_name": target.full_name,
        "active_role_ref": target.id,
    }


class SetLanguageBody(BaseModel):
    language: str


@router.post("/language")
def set_language(body: SetLanguageBody, token: str = Depends(_oauth2), db: Session = Depends(get_db)):
    """Persist the caller's UI-selected language to their profile so the Telegram
    bot DMs them in the same language as the dashboard. The in-app bell is rendered
    at view time per request, but DMs are rendered once at send time from this
    stored value (see staff._get_user_lang)."""
    payload = _decode_token(token)
    telegram_id = int(payload["sub"])

    lang = (body.language or "").strip()
    valid = {row.code for row in db.query(Language.code).all()} or {"uz", "uz_cyrl", "ru", "en"}
    if lang not in valid:
        raise HTTPException(status_code=400, detail="Unknown language")

    # Persist to whichever profile(s) the caller has. Seeded admins have no
    # telegram_users row, so their language lives on the admins row instead —
    # _get_user_lang reads both, so the bot DMs them in this language too.
    persisted = False
    before = None
    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
    if user:
        before = user.language
        user.language = lang
        persisted = True
    admin = db.query(Admin).filter_by(telegram_id=telegram_id).first()
    if admin:
        before = before or admin.language
        admin.language = lang
        persisted = True
    if persisted:
        db.commit()
    action_log.enrich(
        target_kind="user", target_id=telegram_id,
        target_name=payload.get("full_name"),
        changes=[("language", before, lang)],
    )
    return {"ok": True, "language": lang, "persisted": persisted}


@router.delete("/roles/{role_ref}")
def leave_role(role_ref: int, token: str = Depends(_oauth2), db: Session = Depends(get_db)):
    """Drop one of the caller's own roles. Removing the last role deletes the
    whole account (same as full sign-out)."""
    payload = _decode_token(token)
    _telegram_session_only(payload)
    telegram_id = int(payload["sub"])

    target = db.query(TelegramUserRole).filter_by(id=role_ref, telegram_id=telegram_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Role not found")

    left_role, left_name = target.role, target.full_name
    db.delete(target)
    db.query(RegistrationNotice).filter_by(role_ref=role_ref).delete()

    remaining = (
        db.query(TelegramUserRole)
        .filter(TelegramUserRole.telegram_id == telegram_id, TelegramUserRole.id != role_ref)
        .order_by(TelegramUserRole.id)
        .all()
    )
    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()

    if not remaining:
        if user:
            db.delete(user)
        db.query(RegistrationNotice).filter_by(target_telegram_id=telegram_id).delete()
        db.commit()
        action_log.enrich(
            target_kind="user", target_id=telegram_id, target_name=left_name,
            details=[("role", left_role), ("profile", left_name),
                     ("mode", "account_deleted")],
        )
        return {"ok": True, "roles": [], "account_deleted": True}

    approved = [r for r in remaining if r.status == "approved"]
    response_token = None
    if user and user.active_role_ref == role_ref:
        if approved:
            user.active_role_ref = approved[0].id
            response_token = create_jwt(
                telegram_id, approved[0].role, approved[0].full_name,
                approved[0].role_id, approved[0].id,
            )
        else:
            user.active_role_ref = None
    db.commit()

    action_log.enrich(
        target_kind="user", target_id=telegram_id, target_name=left_name,
        details=[("role", left_role), ("profile", left_name),
                 ("count", len(remaining))],
    )
    return {
        "ok": True,
        "roles": _switcher_rows(db, [r for r in remaining if r.status != "rejected"]),
        "account_deleted": False,
        "token": response_token,
    }


# The old public /shift-admins endpoint is gone: shift-manager profiles are
# admin-created now and the registration picker reads them from the
# initData-gated /api/profiles/registration-options instead. SHIFT_ADMIN_SLOTS
# above survives only as the source for the one-time profiles backfill.


@router.get("/bot-info")
def bot_info():
    return {"bot_username": settings.telegram_bot_username}


class SendStartHintBody(BaseModel):
    init_data: str
    language: str = "uz"


@router.post("/send-start-hint")
def send_start_hint(body: SendStartHintBody):
    """Validate initData and send the /start hint message to the user via bot."""
    parsed = _validate_init_data(body.init_data)
    if not parsed:
        raise HTTPException(status_code=401, detail="Invalid initData")

    telegram_id = parsed.get("user", {}).get("id")
    if not telegram_id:
        raise HTTPException(status_code=400, detail="No user ID")

    messages = {
        "uz": "Ro'yxatdan o'tish uchun quyidagi buyruqni bosing: /start",
        "uz_cyrl": "Рўйхатдан ўтиш учун қуйидаги буйруқни босинг: /start",
        "ru": "Для регистрации нажмите: /start",
        "en": "Tap the command below to register: /start",
    }
    try:
        from app.telegram_bot import bot
        bot.send_message(telegram_id, messages.get(body.language, messages["uz"]))
    except Exception:
        pass
    action_log.enrich(target_kind="user", target_id=telegram_id,
                      details=[("language", body.language)])
    return {"ok": True}


@router.delete("/me")
def delete_me(token: str = Depends(_oauth2)):
    """REFUSED since 2026-11-20. It deleted the account and every role, and its
    one caller — «Chiqish» on the mini app's «no pages» screen, unconfirmed —
    wiped 11 accounts of people who only pressed it to get past that screen.
    Nothing current calls it; a bundle loaded before v4.614.0 still can, and
    it swallows the error and closes the mini app, so the account survives.
    Signing out of the mini app is leaving a role (`DELETE /roles/{id}`)."""
    payload = _decode_token(token)
    _telegram_session_only(payload)
    raise HTTPException(status_code=410, detail="Leave a role instead: DELETE /api/auth/roles/{role_ref}")
