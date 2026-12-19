"""«Telegram → Claude» — a person's own Telegram account, used by Claude
through an MCP connector (page `/telegram-claude`, page key `telegram-claude`;
docs/telegram-claude.md, 2026-12-18).

Three doors:

* **The page** (`/api/tg-claude/*`, the IMS's own sign-in): connect a Telegram
  account (phone → code → 2FA password), the READ-ONLY switch, the chats Claude
  must never see, the Claude connections and what Claude did. The person acts
  on THEIR profile's account only; an impersonated session reads, never acts.
  The page's admins (`page.admin.telegram-claude`) also keep the platform's
  Telegram API application (api_id / api_hash).
* **OAuth** (`/.well-known/*`, `/api/mcp/oauth/*`): how claude.ai signs in —
  `services/mcp_oauth.py`. The consent itself is the SPA page
  `/connect/claude`, approved through `/api/tg-claude/oauth/approve`.
* **MCP** (`/api/mcp/telegram`): the tools — `services/tg_mcp.py`.

`/api/mcp/` is exempt from the Telegram-origin wall (`security._EXEMPT_PREFIXES`)
and from the action register (`action_log._SKIP`): Claude's servers call it with
an OAuth bearer, and every tool call is written to `tgc_log` instead.
"""
import base64
import json
import logging
from typing import Optional
from urllib.parse import unquote, urlencode, urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, RedirectResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import SessionLocal, get_db
from app.identity import viewer_profile_key
from app.models import TgcExcludedChat, TgcLog
from app.permissions import require_page
from app.services import action_log, mcp_oauth, tg_mcp, tg_userbot, tg_vault
from app.services.mcp_oauth import OAuthError
from app.services.tg_userbot import TgcError

log = logging.getLogger(__name__)
PAGE = mcp_oauth.PAGE

router = APIRouter(tags=["telegram-claude"])


# ── helpers ──────────────────────────────────────────────────────────────────

def _pk(db: Session, payload: dict) -> str:
    pk = viewer_profile_key(db, payload)
    if not pk:
        raise HTTPException(status_code=403, detail="no_profile")
    return pk


def _acting(db: Session, payload: dict) -> str:
    """The profile key of a person acting for THEMSELVES — an admin who
    opened the app as somebody else reads this page but never acts on it."""
    if payload.get("imp"):
        raise HTTPException(status_code=403, detail="impersonated")
    return _pk(db, payload)


def _refuse(db: Session, exc: TgcError):
    """A refusal as «code» or «code|extra» — the page words the code in the
    reader's language (`tgc.err.<code>`); the extra is the seconds to wait or
    Telegram's own words. (A string: `utils/api.js` flattens any object detail.)"""
    db.commit()            # keep what the attempt learned (a revoked session, the last error)
    extra = str(exc.seconds) if exc.seconds else (exc.message if exc.code in ("telegram", "error") else "")
    detail = f"{exc.code}|{extra}" if extra else exc.code
    raise HTTPException(status_code=409 if exc.code in ("already_connected", "busy") else 400, detail=detail)


def _state(db: Session, payload: dict, pk: str) -> dict:
    acc = tg_userbot.account(db, pk)
    can_admin = page_admin(db, payload, PAGE)
    api = tg_userbot.api_config(db)
    excluded = (db.query(TgcExcludedChat).filter(TgcExcludedChat.profile_key == pk)
                .order_by(TgcExcludedChat.title).all())
    return {
        "account": tg_userbot.view(db, acc),
        "api_ready": bool(api["api_id"] and api["hash_set"] and api["hash_readable"] is not False),
        "api": api if can_admin else None,
        "can_admin": can_admin,
        "impersonated": bool(payload.get("imp")),
        "connector_url": mcp_oauth.resource_url(),
        "connections": mcp_oauth.connections(db, pk),
        "excluded": [{"id": r.peer_id, "title": r.title, "type": r.kind} for r in excluded],
        "vault": tg_vault.state(db, pk),
        "profile_name": payload.get("full_name") or None,
    }


# ── the page ─────────────────────────────────────────────────────────────────

@router.get("/api/tg-claude")
def get_state(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    return _state(db, payload, _pk(db, payload))


class PhoneIn(BaseModel):
    phone: str = Field(min_length=5, max_length=32)


@router.post("/api/tg-claude/login/start")
def login_start(body: PhoneIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    try:
        sent = tg_userbot.start_login(db, pk, body.phone)
    except TgcError as exc:
        _refuse(db, exc)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("step", "code_sent"), ("via", sent.get("kind"))])
    return {**_state(db, payload, pk), "sent": sent}


class CodeIn(BaseModel):
    code: str = Field(min_length=3, max_length=16)


@router.post("/api/tg-claude/login/code")
def login_code(body: CodeIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    try:
        res = tg_userbot.submit_code(db, pk, body.code)
    except TgcError as exc:
        _refuse(db, exc)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("step", res.get("next"))])
    return {**_state(db, payload, pk), "next": res.get("next"), "hint": res.get("hint")}


class PasswordIn(BaseModel):
    password: str = Field(min_length=1, max_length=256)


@router.post("/api/tg-claude/login/password")
def login_password(body: PasswordIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    try:
        tg_userbot.submit_password(db, pk, body.password)
    except TgcError as exc:
        _refuse(db, exc)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("step", "done")])
    return {**_state(db, payload, pk), "next": "done"}


@router.post("/api/tg-claude/login/cancel")
def login_cancel(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    tg_userbot.cancel_login(db, pk)
    db.commit()
    return _state(db, payload, pk)


@router.post("/api/tg-claude/disconnect")
def disconnect(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    told = tg_userbot.disconnect(db, pk)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("logged_out_at_telegram", "yes" if told else "no")])
    return {**_state(db, payload, pk), "logged_out": told}


class WriteIn(BaseModel):
    allow: bool


@router.put("/api/tg-claude/write")
def set_write(body: WriteIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    acc = tg_userbot.account(db, pk)
    if acc is None or acc.status != "connected":
        raise HTTPException(status_code=400, detail="not_connected")
    old = bool(acc.allow_write)
    acc.allow_write = bool(body.allow)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      changes=[("allow_write", old, bool(body.allow))])
    return _state(db, payload, pk)


@router.get("/api/tg-claude/chats")
def list_chats(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The account's chats for the «never show Claude» picker — the excluded
    ones too, so they can be ticked off again."""
    pk = _acting(db, payload)
    try:
        acc = tg_userbot.connected(db, pk)
    except TgcError as exc:
        _refuse(db, exc)
    from app.services.tg_tools import describe

    async def dialogs(client):
        out = []
        async for d in client.iter_dialogs(limit=500):
            row = describe(d.entity)
            row["title"] = row.get("title") or d.name
            out.append(row)
        async for d in client.iter_dialogs(limit=200, archived=True):
            row = describe(d.entity)
            row["title"] = row.get("title") or d.name
            row["archived"] = True
            out.append(row)
        return out

    try:
        rows = tg_userbot.run(db, acc, dialogs, timeout=60)
    except TgcError as exc:
        _refuse(db, exc)
    db.commit()
    ex = tg_userbot.excluded_ids(db, pk)
    seen, out = set(), []
    for r in rows:
        if r["id"] in seen:
            continue
        seen.add(r["id"])
        r["excluded"] = r["id"] in ex
        out.append(r)
    return {"chats": out}


class ChatRef(BaseModel):
    id: int
    title: Optional[str] = Field(default=None, max_length=200)
    type: Optional[str] = Field(default=None, max_length=10)


class ExcludedIn(BaseModel):
    chats: list[ChatRef] = Field(default_factory=list, max_length=1000)


@router.put("/api/tg-claude/excluded")
def set_excluded(body: ExcludedIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    want = {c.id: c for c in body.chats}
    have = {r.peer_id: r for r in db.query(TgcExcludedChat).filter(TgcExcludedChat.profile_key == pk)}
    added = [i for i in want if i not in have]
    removed = [i for i in have if i not in want]
    for i in removed:
        db.delete(have[i])
    for i in added:
        c = want[i]
        db.add(TgcExcludedChat(profile_key=pk, peer_id=i, title=(c.title or "")[:200] or None,
                               kind=(c.type or "")[:10] or None))
    for i, c in want.items():
        if i in have and c.title and have[i].title != c.title:
            have[i].title = c.title[:200]
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("excluded", len(want)), ("added", len(added)), ("removed", len(removed))])
    return _state(db, payload, pk)


# ── the lock (services/tg_vault.py, 2026-12-19) ─────────────────────────────
# The secrets that arrive here — a passphrase, a passkey's PRF output — are
# used and dropped: never stored, never logged, never in the action register.

class VaultKeyIn(BaseModel):
    kind: str = Field(pattern="^(passkey|passphrase)$")
    label: Optional[str] = Field(default=None, max_length=120)
    passphrase: Optional[str] = Field(default=None, max_length=256)
    credential_id: Optional[str] = Field(default=None, max_length=1400)
    salt: Optional[str] = Field(default=None, max_length=64)
    prf: Optional[str] = Field(default=None, max_length=64)


@router.post("/api/tg-claude/vault/keys")
def vault_add_key(body: VaultKeyIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The first way in creates the lock (and leaves it open); a further one
    needs the lock open."""
    pk = _acting(db, payload)
    first = not tg_vault.state(db, pk)["set"]
    try:
        k = tg_vault.add_key(db, pk, body.kind, label=body.label, passphrase=body.passphrase,
                             credential_id=body.credential_id, salt=body.salt, prf=body.prf)
    except TgcError as exc:
        _refuse(db, exc)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("kind", k.kind), ("label", k.label), ("lock_created", "yes" if first else "no")])
    return _state(db, payload, pk)


@router.delete("/api/tg-claude/vault/keys/{key_id}")
def vault_remove_key(key_id: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    try:
        k = tg_vault.remove_key(db, pk, key_id)
    except TgcError as exc:
        _refuse(db, exc)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("kind", k.kind), ("label", k.label)])
    return _state(db, payload, pk)


class VaultOpenIn(BaseModel):
    key_id: Optional[int] = None
    prf: Optional[str] = Field(default=None, max_length=64)
    passphrase: Optional[str] = Field(default=None, max_length=256)


@router.post("/api/tg-claude/vault/open")
def vault_open(body: VaultOpenIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """Open the lock — it stays open until the person closes it (the
    operator: «I should start and end sessions manually»)."""
    pk = _acting(db, payload)
    try:
        k = tg_vault.open_lock(db, pk, key_id=body.key_id, prf=body.prf, passphrase=body.passphrase)
    except TgcError as exc:
        _refuse(db, exc)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("via", k.kind), ("label", k.label)])
    return _state(db, payload, pk)


@router.post("/api/tg-claude/vault/close")
def vault_close(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """Close the lock: from here on nothing on the server opens the session."""
    pk = _acting(db, payload)
    was = tg_vault.close_lock(db, pk)
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("was_open", "yes" if was else "no")])
    return _state(db, payload, pk)


@router.post("/api/tg-claude/vault/reset")
def vault_reset(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """Forget the lock — only with no Telegram account stored under it."""
    pk = _acting(db, payload)
    try:
        tg_vault.reset(db, pk)
    except TgcError as exc:
        _refuse(db, exc)
    db.commit()
    return _state(db, payload, pk)


@router.get("/api/tg-claude/log")
def get_log(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _pk(db, payload)
    rows = (db.query(TgcLog).filter(TgcLog.profile_key == pk)
            .order_by(TgcLog.at.desc()).limit(200).all())
    return {"rows": [{"id": r.id, "at": r.at.isoformat() if r.at else None, "tool": r.tool, "chat": r.chat,
                      "ok": r.ok, "error": r.error, "ms": r.ms, "client": r.client_name} for r in rows]}


@router.delete("/api/tg-claude/connections/{token_id}")
def revoke_connection(token_id: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    if not mcp_oauth.revoke_connection(db, pk, token_id):
        raise HTTPException(status_code=404, detail="not_found")
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("connection", token_id)])
    return _state(db, payload, pk)


class ApiIn(BaseModel):
    api_id: Optional[int] = None
    api_hash: Optional[str] = Field(default=None, max_length=64)
    clear: bool = False


@router.put("/api/tg-claude/api")
def save_api(body: ApiIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """The platform's Telegram API application — the page's admins only."""
    if not page_admin(db, payload, PAGE):
        raise HTTPException(status_code=403, detail="admin_only")
    try:
        changed = tg_userbot.save_api(db, api_id=body.api_id, api_hash=(body.api_hash or "").strip() or None,
                                      clear=body.clear)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    db.commit()
    # THAT it changed — never the hash.
    action_log.enrich(target_kind="setting", target_id="tgc_api", target_name="Telegram API",
                      details=[("changed", ", ".join(changed) or "nothing")])
    return _state(db, payload, _pk(db, payload))


# ── the consent page's two calls ─────────────────────────────────────────────

_OAUTH_KEYS = ("response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method",
               "state", "scope", "resource")


def _q(src: dict) -> dict:
    return {k: str(src[k]) for k in _OAUTH_KEYS if src.get(k) not in (None, "")}


@router.get("/api/tg-claude/oauth/client")
def consent_info(request: Request, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    """What the consent page shows: who asks, where the answer goes, whose
    Telegram it reaches. A request that cannot be trusted is shown as an error;
    a malformed one is sent back to the client (`redirect`)."""
    q = _q(dict(request.query_params))
    try:
        c, redirect = mcp_oauth.check_authorize(db, q)
    except OAuthError as exc:
        db.commit()
        return {"error": exc.error, "message": exc.description}
    db.commit()
    try:
        mcp_oauth.check_params(q)
    except OAuthError as exc:
        return {"redirect": mcp_oauth.redirect_with(redirect, {"error": exc.error,
                "error_description": exc.description, "state": q.get("state"), "iss": mcp_oauth.base_url()})}
    pk = _pk(db, payload)
    acc = tg_userbot.account(db, pk)
    return {"client": c.name or "Claude", "redirect_host": urlsplit(redirect).hostname,
            "account": tg_userbot.view(db, acc), "impersonated": bool(payload.get("imp")),
            "who": payload.get("full_name")}


class ApproveIn(BaseModel):
    params: dict
    approve: bool


@router.post("/api/tg-claude/oauth/approve")
def consent_answer(body: ApproveIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    pk = _acting(db, payload)
    q = _q(body.params or {})
    try:
        url = mcp_oauth.issue_code(db, q, payload, pk) if body.approve else mcp_oauth.deny_redirect(db, q)
    except OAuthError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"oauth|{exc.description}")
    db.commit()
    action_log.enrich(target_kind="telegram", target_id=pk, target_name="Telegram → Claude",
                      details=[("claude", "approved" if body.approve else "denied")])
    return {"redirect": url}


# ── OAuth: metadata and endpoints (no IMS session — Claude's own) ────────────

_NO_STORE = {"Cache-Control": "no-store", "Pragma": "no-cache"}


@router.get("/.well-known/oauth-protected-resource")
@router.get("/.well-known/oauth-protected-resource/api/mcp/telegram")
def prm():
    return JSONResponse(mcp_oauth.protected_resource())


@router.get("/.well-known/oauth-authorization-server")
@router.get("/.well-known/oauth-authorization-server/api/mcp/telegram")
def asm():
    return JSONResponse(mcp_oauth.server_metadata())


def _with_db(fn):
    db = SessionLocal()
    try:
        return fn(db)
    finally:
        db.close()


def _oauth_fail(exc: OAuthError) -> JSONResponse:
    headers = dict(_NO_STORE)
    if exc.status == 401:
        headers["WWW-Authenticate"] = 'Basic realm="oauth"'
    return JSONResponse(exc.body(), status_code=exc.status, headers=headers)


@router.post("/api/mcp/oauth/register")
async def oauth_register(request: Request):
    try:
        body = json.loads(await request.body() or b"{}")
    except ValueError:
        return _oauth_fail(OAuthError("invalid_client_metadata", "A JSON body is expected."))

    def work(db):
        try:
            out = mcp_oauth.register(db, body)
        except OAuthError as exc:
            return _oauth_fail(exc)
        db.commit()
        return JSONResponse(out, status_code=201, headers=_NO_STORE)

    return await run_in_threadpool(_with_db, work)


@router.get("/api/mcp/oauth/authorize")
def oauth_authorize(request: Request):
    """Hand the request to the consent page, where the IMS sign-in is."""
    q = _q(dict(request.query_params))
    return RedirectResponse("/connect/claude?" + urlencode(q), status_code=302, headers=_NO_STORE)


def _basic(request: Request) -> Optional[tuple[str, str]]:
    auth = request.headers.get("authorization", "")
    scheme, _, raw = auth.partition(" ")
    if scheme.lower() != "basic" or not raw:
        return None
    try:
        user, _, pw = base64.b64decode(raw.strip()).decode().partition(":")
    except Exception:
        return None
    return unquote(user), unquote(pw)


@router.post("/api/mcp/oauth/token")
async def oauth_token(request: Request):
    form = {k: str(v) for k, v in (await request.form()).items()}
    basic = _basic(request)

    def work(db):
        try:
            out = mcp_oauth.token(db, form, basic)
        except OAuthError as exc:
            db.commit()          # a code that failed its check stays spent
            return _oauth_fail(exc)
        mcp_oauth.purge(db)
        db.commit()
        return JSONResponse(out, headers=_NO_STORE)

    return await run_in_threadpool(_with_db, work)


@router.post("/api/mcp/oauth/revoke")
async def oauth_revoke(request: Request):
    form = {k: str(v) for k, v in (await request.form()).items()}
    basic = _basic(request)

    def work(db):
        mcp_oauth.revoke(db, form, basic)
        db.commit()
        return Response(status_code=200, headers=_NO_STORE)

    return await run_in_threadpool(_with_db, work)


# ── MCP ──────────────────────────────────────────────────────────────────────

def _unauthorized(bad_token: bool) -> JSONResponse:
    www = f'Bearer resource_metadata="{mcp_oauth.prm_url()}", scope="{mcp_oauth.SCOPE}"'
    if bad_token:
        www += ', error="invalid_token"'
    return JSONResponse({"error": "invalid_token" if bad_token else "unauthorized"}, status_code=401,
                        headers={"WWW-Authenticate": www})


@router.post("/api/mcp/telegram")
async def mcp_post(request: Request):
    auth = request.headers.get("authorization", "")
    scheme, _, raw = auth.partition(" ")
    raw = raw.strip() if scheme.lower() == "bearer" else ""
    if not raw:
        return _unauthorized(False)
    try:
        body = json.loads(await request.body() or b"null")
    except ValueError:
        return JSONResponse(tg_mcp._rpc_error(None, -32700, "Parse error"), status_code=400)

    def work(db):
        tok = mcp_oauth.bearer(db, raw)
        if tok is None:
            db.rollback()
            return None, True
        db.commit()
        return tg_mcp.handle(db, tok, body), False

    out, denied = await run_in_threadpool(_with_db, work)
    if denied:
        return _unauthorized(True)
    if out is None:
        return Response(status_code=202)
    return JSONResponse(out, headers={"Cache-Control": "no-store"})


@router.get("/api/mcp/telegram")
@router.delete("/api/mcp/telegram")
def mcp_other():
    return Response(status_code=405, headers={"Allow": "POST"})
