"""The OAuth 2.1 authorization server behind the Telegram MCP connector
(docs/telegram-claude.md, 2026-12-18).

claude.ai, Claude Desktop and the mobile apps add a custom connector by URL
and sign in through OAuth — the MCP authorization spec: protected-resource
metadata (RFC 9728) → authorization-server metadata (RFC 8414) → client
registration (RFC 7591 Dynamic Client Registration, or a Client ID Metadata
Document — the client id IS an https URL) → authorization code with PKCE S256
→ access + refresh tokens. The person who approves is the person signed in to
the IMS (`/connect/claude`, the SPA's own sign-in), so «who may use Claude on
this Telegram» is exactly «who holds this IMS profile and the page».

Rules kept here and nowhere else
--------------------------------
* A redirect URI is Claude's own callback (claude.ai / claude.com) or a
  loopback address (a local Claude app) — `redirect_ok`. A stranger can
  register a client, but can never have a code sent anywhere else.
* A CIMD client id is fetched only from Claude's hosts (`CIMD_HOSTS`).
* Codes live 5 minutes and are spent once; tokens are stored as SHA-256;
  a refresh rotates both tokens.
* A token is honoured only while the approving session is (`grant_live`): a
  browser login disabled or signed out everywhere, an admin removed, a role
  given up, the page taken away — each ends the Claude connection too.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode, urlsplit

from sqlalchemy.orm import Session

from app.config import settings
from app.models import McpOAuthClient, McpOAuthCode, McpOAuthToken

PAGE = "telegram-claude"
MCP_PATH = "/api/mcp/telegram"
SCOPE = "telegram"
CODE_TTL = timedelta(minutes=5)
ACCESS_TTL = timedelta(hours=1)
REFRESH_TTL = timedelta(days=90)
CIMD_TTL = timedelta(days=1)
CLAIMS = ("sub", "role", "full_name", "role_id", "role_ref", "web", "wu", "wv", "app")
CLAUDE_HOSTS = ("claude.ai", "claude.com")
CIMD_HOSTS = ("claude.ai", "claude.com", "anthropic.com")


class OAuthError(Exception):
    def __init__(self, error: str, description: str = "", status: int = 400):
        super().__init__(description or error)
        self.error = error
        self.description = description or error
        self.status = status

    def body(self) -> dict:
        return {"error": self.error, "error_description": self.description}


def now() -> datetime:
    return datetime.now(timezone.utc)


def base_url() -> str:
    """The platform's public origin — the SPA's, which is the API's too."""
    u = urlsplit((settings.webapp_url or "").strip())
    return f"{u.scheme}://{u.netloc}" if u.scheme and u.netloc else "https://production.safiacorporate.uz"


def resource_url() -> str:
    return base_url() + MCP_PATH


def prm_url() -> str:
    return base_url() + "/.well-known/oauth-protected-resource" + MCP_PATH


def h(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


# ── metadata ─────────────────────────────────────────────────────────────────

def protected_resource() -> dict:
    return {"resource": resource_url(), "authorization_servers": [base_url()],
            "scopes_supported": [SCOPE], "bearer_methods_supported": ["header"],
            "resource_name": "Telegram (Safia IMS)",
            "resource_documentation": base_url() + "/telegram-claude"}


def server_metadata() -> dict:
    b = base_url()
    return {
        "issuer": b,
        "authorization_endpoint": b + "/api/mcp/oauth/authorize",
        "token_endpoint": b + "/api/mcp/oauth/token",
        "registration_endpoint": b + "/api/mcp/oauth/register",
        "revocation_endpoint": b + "/api/mcp/oauth/revoke",
        "response_types_supported": ["code"],
        "response_modes_supported": ["query"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none", "client_secret_post", "client_secret_basic"],
        "revocation_endpoint_auth_methods_supported": ["none", "client_secret_post", "client_secret_basic"],
        "scopes_supported": [SCOPE],
        "client_id_metadata_document_supported": True,
        "authorization_response_iss_parameter_supported": True,
        "service_documentation": b + "/telegram-claude",
    }


# ── clients ──────────────────────────────────────────────────────────────────

def _host_in(host: str, allowed: tuple) -> bool:
    host = (host or "").lower().rstrip(".")
    return any(host == a or host.endswith("." + a) for a in allowed)


def redirect_ok(uri: str) -> bool:
    """Claude's own https callback, or a loopback address (a local app)."""
    try:
        u = urlsplit(uri)
    except ValueError:
        return False
    if u.fragment or u.username or u.password or not u.hostname:
        return False
    if u.scheme == "https" and _host_in(u.hostname, CLAUDE_HOSTS):
        return True
    if u.scheme == "http":
        host = u.hostname.lower()
        if host == "localhost":
            return True
        try:
            return ipaddress.ip_address(host).is_loopback
        except ValueError:
            return False
    return False


def register(db: Session, body: dict) -> dict:
    """RFC 7591. Public clients get no secret; the rest get one, shown once."""
    if not isinstance(body, dict):
        raise OAuthError("invalid_client_metadata", "A JSON object is expected.")
    uris = body.get("redirect_uris")
    if not isinstance(uris, list) or not uris or len(uris) > 10 or \
            not all(isinstance(u, str) and len(u) <= 500 for u in uris):
        raise OAuthError("invalid_redirect_uri", "redirect_uris must list 1–10 URIs.")
    bad = [u for u in uris if not redirect_ok(u)]
    if bad:
        raise OAuthError("invalid_redirect_uri",
                         "This server only sends codes back to Claude (claude.ai / claude.com) or a loopback address.")
    method = body.get("token_endpoint_auth_method") or "client_secret_post"
    if method not in ("none", "client_secret_post", "client_secret_basic"):
        raise OAuthError("invalid_client_metadata", "Unsupported token_endpoint_auth_method.")
    grants = body.get("grant_types") or ["authorization_code", "refresh_token"]
    if not isinstance(grants, list) or "authorization_code" not in grants:
        raise OAuthError("invalid_client_metadata", "grant_types must include authorization_code.")
    name = str(body.get("client_name") or "Claude")[:120]
    client_id = "tgc_" + secrets.token_urlsafe(18)
    secret = None if method == "none" else secrets.token_urlsafe(32)
    db.add(McpOAuthClient(client_id=client_id, secret_hash=h(secret) if secret else None,
                          name=name, redirect_uris=uris))
    out = {"client_id": client_id, "client_id_issued_at": int(now().timestamp()),
           "client_name": name, "redirect_uris": uris, "grant_types": ["authorization_code", "refresh_token"],
           "response_types": ["code"], "token_endpoint_auth_method": method, "scope": SCOPE}
    if secret:
        out["client_secret"] = secret
        out["client_secret_expires_at"] = 0
    return out


def _cimd(db: Session, client_id: str) -> McpOAuthClient:
    """A Client ID Metadata Document client: read the document at its URL."""
    import httpx
    u = urlsplit(client_id)
    if u.scheme != "https" or not _host_in(u.hostname or "", CIMD_HOSTS) or not u.path or u.path == "/":
        raise OAuthError("invalid_client", "Unknown client.")
    row = db.get(McpOAuthClient, client_id)
    if row is not None and row.fetched_at and now() - row.fetched_at < CIMD_TTL:
        return row
    try:
        with httpx.Client(timeout=10, follow_redirects=False) as c:
            r = c.get(client_id, headers={"Accept": "application/json"})
        doc = r.json() if r.status_code == 200 and len(r.content) <= 64 * 1024 else None
    except Exception:
        doc = None
    if not isinstance(doc, dict) or doc.get("client_id") != client_id:
        if row is not None:
            return row
        raise OAuthError("invalid_client", "The client's metadata document could not be read.")
    uris = [x for x in (doc.get("redirect_uris") or []) if isinstance(x, str) and redirect_ok(x)]
    if not uris:
        raise OAuthError("invalid_client", "The client names no redirect URI this server accepts.")
    if row is None:
        row = McpOAuthClient(client_id=client_id)
        db.add(row)
    row.name = str(doc.get("client_name") or "Claude")[:120]
    row.redirect_uris = uris
    row.secret_hash = None
    row.fetched_at = now()
    return row


def client(db: Session, client_id: str) -> McpOAuthClient:
    if not client_id or len(client_id) > 500:
        raise OAuthError("invalid_client", "Unknown client.")
    if client_id.startswith("https://"):
        return _cimd(db, client_id)
    row = db.get(McpOAuthClient, client_id)
    if row is None:
        raise OAuthError("invalid_client", "Unknown client.", status=401)
    return row


def check_authorize(db: Session, q: dict) -> tuple[McpOAuthClient, str]:
    """Validate an authorization request; returns the client and the redirect
    URI. Errors here are shown, never redirected (the URI is not yet trusted)."""
    c = client(db, q.get("client_id") or "")
    uris = list(c.redirect_uris or [])
    redirect = q.get("redirect_uri") or (uris[0] if len(uris) == 1 else "")
    if redirect not in uris:
        raise OAuthError("invalid_request", "redirect_uri is not registered for this client.")
    return c, redirect


def check_params(q: dict) -> None:
    """The rest of the request — reported back to the client's redirect."""
    if q.get("response_type") != "code":
        raise OAuthError("unsupported_response_type", "Only response_type=code.")
    if q.get("code_challenge_method", "S256") != "S256" or not q.get("code_challenge"):
        raise OAuthError("invalid_request", "PKCE with code_challenge_method=S256 is required.")
    if not 43 <= len(q["code_challenge"]) <= 128:
        raise OAuthError("invalid_request", "code_challenge has the wrong length.")
    res = q.get("resource")
    if res and res.rstrip("/") != resource_url():
        raise OAuthError("invalid_target", "Unknown resource.")


def redirect_with(uri: str, params: dict) -> str:
    sep = "&" if urlsplit(uri).query else "?"
    return uri + sep + urlencode({k: v for k, v in params.items() if v is not None})


# ── consent → code ───────────────────────────────────────────────────────────

def grant_of(payload: dict) -> dict:
    return {k: payload[k] for k in CLAIMS if k in payload}


def issue_code(db: Session, q: dict, payload: dict, profile_key: str) -> str:
    """The person approved: mint a code and answer the client's redirect."""
    c, redirect = check_authorize(db, q)
    check_params(q)
    code = secrets.token_urlsafe(32)
    db.add(McpOAuthCode(code_hash=h(code), client_id=c.client_id, profile_key=profile_key,
                        grant=grant_of(payload), redirect_uri=redirect,
                        code_challenge=q["code_challenge"], scope=SCOPE,
                        resource=(q.get("resource") or None), expires_at=now() + CODE_TTL))
    return redirect_with(redirect, {"code": code, "state": q.get("state"), "iss": base_url()})


def deny_redirect(db: Session, q: dict) -> str:
    _, redirect = check_authorize(db, q)
    return redirect_with(redirect, {"error": "access_denied", "state": q.get("state"), "iss": base_url()})


# ── the token endpoint ───────────────────────────────────────────────────────

def _client_auth(db: Session, form: dict, basic: Optional[tuple[str, str]]) -> McpOAuthClient:
    cid = (basic[0] if basic else None) or form.get("client_id") or ""
    secret = (basic[1] if basic else None) or form.get("client_secret")
    c = client(db, cid)
    if c.secret_hash:
        if not secret or not hmac.compare_digest(h(secret), c.secret_hash):
            raise OAuthError("invalid_client", "Client authentication failed.", status=401)
    return c


def _pkce_ok(verifier: str, challenge: str) -> bool:
    if not verifier or not 43 <= len(verifier) <= 128:
        return False
    digest = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return hmac.compare_digest(digest, challenge)


def _mint(row: McpOAuthToken) -> dict:
    access = "tgca_" + secrets.token_urlsafe(32)
    refresh = "tgcr_" + secrets.token_urlsafe(40)
    row.access_hash = h(access)
    row.access_expires_at = now() + ACCESS_TTL
    row.refresh_hash = h(refresh)
    row.refresh_expires_at = now() + REFRESH_TTL
    return {"access_token": access, "token_type": "Bearer", "expires_in": int(ACCESS_TTL.total_seconds()),
            "refresh_token": refresh, "scope": SCOPE}


def token(db: Session, form: dict, basic: Optional[tuple[str, str]]) -> dict:
    c = _client_auth(db, form, basic)
    gt = form.get("grant_type")
    res = form.get("resource")
    if res and res.rstrip("/") != resource_url():
        raise OAuthError("invalid_target", "Unknown resource.")
    if gt == "authorization_code":
        code = form.get("code") or ""
        row = db.get(McpOAuthCode, h(code), with_for_update=True) if code else None
        if row is None or row.used or row.expires_at < now() or row.client_id != c.client_id:
            raise OAuthError("invalid_grant", "The code is invalid, used or expired.")
        row.used = True
        if form.get("redirect_uri") and form["redirect_uri"] != row.redirect_uri:
            raise OAuthError("invalid_grant", "redirect_uri does not match.")
        if not _pkce_ok(form.get("code_verifier") or "", row.code_challenge):
            raise OAuthError("invalid_grant", "PKCE verification failed.")
        t = McpOAuthToken(client_id=c.client_id, client_name=c.name, profile_key=row.profile_key,
                          grant=row.grant, scope=SCOPE)
        out = _mint(t)
        db.add(t)
        return out
    if gt == "refresh_token":
        rt = form.get("refresh_token") or ""
        t = db.query(McpOAuthToken).filter(McpOAuthToken.refresh_hash == h(rt)).with_for_update().first() if rt else None
        if t is None or t.revoked_at or not t.refresh_expires_at or t.refresh_expires_at < now() \
                or t.client_id != c.client_id:
            raise OAuthError("invalid_grant", "The refresh token is invalid or expired.")
        return _mint(t)
    raise OAuthError("unsupported_grant_type", "Only authorization_code and refresh_token.")


def revoke(db: Session, form: dict, basic: Optional[tuple[str, str]]) -> None:
    """RFC 7009 — always «done», whether or not the token was known."""
    try:
        c = _client_auth(db, form, basic)
    except OAuthError:
        return
    tok = form.get("token") or ""
    if not tok:
        return
    hh = h(tok)
    t = db.query(McpOAuthToken).filter((McpOAuthToken.access_hash == hh) | (McpOAuthToken.refresh_hash == hh)).first()
    if t is not None and t.client_id == c.client_id and t.revoked_at is None:
        t.revoked_at = now()


# ── the bearer on an MCP request ─────────────────────────────────────────────

def grant_live(db: Session, grant: dict, profile_key: str) -> bool:
    """Is the session that approved Claude still honoured, by the same
    profile, with the page still open to it?"""
    from app.identity import viewer_profile_key
    from app.models import Admin, TelegramUserRole
    from app.permissions import page_allowed
    from app.web_auth import web_session_is_live
    if not grant or not grant.get("role"):
        return False
    try:
        if grant.get("web"):
            if not web_session_is_live(db, grant):
                return False
        elif grant.get("role") == "admin":
            if db.query(Admin.id).filter(Admin.telegram_id == int(grant.get("sub"))).first() is None:
                return False
        elif grant.get("role_ref"):
            if db.query(TelegramUserRole.id).filter(
                    TelegramUserRole.id == int(grant["role_ref"]),
                    TelegramUserRole.telegram_id == int(grant.get("sub"))).first() is None:
                return False
        if viewer_profile_key(db, grant) != profile_key:
            return False
        return page_allowed(db, grant, PAGE)
    except (TypeError, ValueError):
        return False


def bearer(db: Session, raw: str) -> Optional[McpOAuthToken]:
    if not raw or not raw.startswith("tgca_"):
        return None
    t = db.query(McpOAuthToken).filter(McpOAuthToken.access_hash == h(raw)).first()
    if t is None or t.revoked_at or t.access_expires_at < now():
        return None
    if not grant_live(db, t.grant, t.profile_key):
        return None
    if t.last_used_at is None or now() - t.last_used_at > timedelta(minutes=1):
        t.last_used_at = now()
    return t


def connections(db: Session, profile_key: str) -> list[dict]:
    rows = (db.query(McpOAuthToken)
            .filter(McpOAuthToken.profile_key == profile_key, McpOAuthToken.revoked_at.is_(None))
            .order_by(McpOAuthToken.created_at.desc()).all())
    out = []
    for t in rows:
        alive = (t.refresh_expires_at and t.refresh_expires_at > now()) or t.access_expires_at > now()
        if not alive:
            continue
        out.append({"id": t.id, "client": t.client_name or "Claude",
                    "created_at": t.created_at.isoformat() if t.created_at else None,
                    "last_used_at": t.last_used_at.isoformat() if t.last_used_at else None})
    return out


def revoke_connection(db: Session, profile_key: str, token_id: int) -> bool:
    t = db.get(McpOAuthToken, token_id)
    if t is None or t.profile_key != profile_key or t.revoked_at:
        return False
    t.revoked_at = now()
    return True


def purge(db: Session) -> None:
    """Spent codes and long-dead tokens — called on the token endpoint."""
    db.query(McpOAuthCode).filter(McpOAuthCode.expires_at < now() - timedelta(days=1)).delete(synchronize_session=False)
    db.query(McpOAuthToken).filter(McpOAuthToken.refresh_expires_at < now() - timedelta(days=30)) \
        .delete(synchronize_session=False)
