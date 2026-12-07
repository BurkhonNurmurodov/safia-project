"""Blocking an address that asks faster than a person can (2026-12-07).

NOT IN FORCE: ``SpeedLimitMiddleware`` is not registered in ``main.py`` since
the same day, on the operator's word («Remove the block») — a page load, the
build poll and the static files carry no session, so one shared address (the
plant, the office) could be shut out of the app for 15 minutes. What stays in
use is ``client_ip``, THE rule for the caller's address. Registering the
middleware again is a decision for the operator, not a fix.

The operator, after the 4 Dec attack on the sign-in: «the simple difference
between a real user and a bot that tries everything is the speed — block the
IPs at a certain speed». Record: docs/server-operations.md «The speed limit».

WHAT IS COUNTED is the one thing a bot has and a person never does: requests
WITHOUT a session, many of them, fast. A person signed in sends a token (or
Telegram's signed initData) on every API call, so their requests are never
counted and never refused, however fast a heavy page fires them. That matters
because one address is often MANY people: the office and the plant each sit
behind one, and a limit keyed on an address alone would one day block a whole
office for the speed of its busiest morning.

So, per client address (an IPv6 one by its /64, which one machine can walk):

  * more than ``API_LIMIT`` requests to the API (/api, /admin) without a
    session in ``WINDOW`` seconds, or
  * more than ``ANY_LIMIT`` requests of any kind without a session (pages,
    files, probes of paths that do not exist) in ``WINDOW`` seconds

blocks the address for ``BLOCK_SECONDS``: its requests without a session are
answered 429 at once, before they reach any route or the database. Its signed
requests still pass — a blocked office is still an office. The admins hear of
each block in Telegram (at most ``DM_PER_HOUR`` messages an hour) and every
block is a ``SPEED-LIMIT`` line in app.log.

What it is NOT: protection against a real DDoS. A flood of thousands of
addresses is stopped at Cloudflare or nowhere — by the time a request is here
it has already cost the box a connection. And it does not catch a slow,
spread-out guesser (the 4 Dec attack: 30 addresses, a handful of tries each per
minute); the sign-in's own per-account lockout and per-address throttle answer
that one.

WHO is asking — ``client_ip`` — is THE rule for the caller's address, used by
the action register, the sign-in throttles, the report door and the oven
collector too. The server is reachable without going through Cloudflare, and a
caller who connects directly can write any ``CF-Connecting-IP`` it likes. So
that header is believed only when the connection really came FROM Cloudflare
(nginx's ``X-Real-IP``, its ``$remote_addr``, inside Cloudflare's published
ranges); otherwise the connecting address itself is the caller. Without this,
a limiter keyed on the header could be walked past by changing it per request —
or pointed at somebody else's address (the office's) to block them.

State lives in the worker's memory: a deploy that swaps the worker forgets the
blocks, and a fast bot is caught again within its first minute.

Pure ASGI, like the other middlewares here.
"""
from __future__ import annotations

import ipaddress
import json
import logging
import math
import threading
import time
from collections import deque
from datetime import datetime, timedelta

log = logging.getLogger("app.speed_limit")

# ── the limits ────────────────────────────────────────────────────────────────

WINDOW = 60.0               # seconds a count looks back
API_LIMIT = 120             # API requests without a session, per address, per WINDOW
ANY_LIMIT = 600             # requests of any kind without a session, per address, per WINDOW
BLOCK_SECONDS = 15 * 60     # how long a blocked address stays blocked
MAX_TRACKED = 20_000        # addresses remembered at once — past this, a flood; start over
DM_PER_HOUR = 6             # Telegram messages to the admins about blocks, at most

# Never counted: the hashed build files (a page load fetches dozens, and they are
# immutable), Telegram's own webhook calls, the health probe, and the four
# subtrees that carry a key of their own instead of a session (the oven
# collector, the external API, the report door, the Android app's updates).
SKIP_PREFIXES = (
    "/assets/", "/bot/", "/health",
    "/api/ovens/collector/", "/api/ext/", "/api/ops/", "/api/android/",
)

# ── who is asking ─────────────────────────────────────────────────────────────

# Cloudflare's published edge ranges, https://www.cloudflare.com/ips/ (the same
# list since 2021). If Cloudflare ever adds one, add it here: a request arriving
# from an edge NOT on this list is read as coming from that edge itself.
CLOUDFLARE_RANGES = (
    "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
    "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
    "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
    "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
    "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32",
    "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
)
_CF_NETS = tuple(ipaddress.ip_network(n) for n in CLOUDFLARE_RANGES)

_SCOPE_KEY = "safia.client_ip"


def _header(scope, name: bytes) -> str:
    for k, v in scope.get("headers") or ():
        if k.lower() == name:
            return v.decode("latin-1").strip()
    return ""


def _addr(text: str):
    try:
        return ipaddress.ip_address((text or "").strip())
    except ValueError:
        return None


def from_cloudflare(addr) -> bool:
    return addr is not None and any(addr in net for net in _CF_NETS)


def client_ip(scope) -> str:
    """The caller's address, from a source the caller cannot write.

    ``scope`` is the ASGI scope — a route passes ``request.scope``. The
    connecting address is nginx's ``X-Real-IP`` (its ``$remote_addr``, which
    overwrites anything a caller sends), else the socket peer. Cloudflare's
    ``CF-Connecting-IP`` replaces it only when that connecting address IS one of
    Cloudflare's. NEVER the first element of ``X-Forwarded-For``: nginx appends
    to it, so that element is the caller's own text. Truncated, because a header
    is attacker-sized and a column is not. Worked out once per request."""
    cached = scope.get(_SCOPE_KEY)
    if cached is not None:
        return cached
    peer = _header(scope, b"x-real-ip")
    if not peer:
        client = scope.get("client") or (None, None)
        peer = str(client[0] or "")
    out = peer[:64]
    if from_cloudflare(_addr(peer)):
        cf = _addr(_header(scope, b"cf-connecting-ip"))
        if cf is not None:
            out = str(cf)
    scope[_SCOPE_KEY] = out
    return out


# ── whether a request carries a session ───────────────────────────────────────

def _token_ok(token: str) -> bool:
    import jwt
    from app.config import settings
    try:
        jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
        return True
    except Exception:  # noqa: BLE001 — anything but a valid token of ours
        pass
    try:
        from app.demo_mode import demo_claims
        return demo_claims(token) is not None
    except Exception:  # noqa: BLE001
        return False


def _init_data_ok(init_data: str) -> bool:
    from app.config import settings
    if init_data == "__dev__":
        return bool(settings.dev_auth)
    try:
        from app.routers.auth import _validate_init_data
        return _validate_init_data(init_data) is not None
    except Exception:  # noqa: BLE001
        return False


def signed(scope) -> bool:
    """Does the request carry a token this server signed, or Telegram's signed
    initData? Only the signatures are checked — a revoked token still counts as
    a session here; the routes refuse it as they always have."""
    auth = _header(scope, b"authorization")
    if auth[:7].lower() == "bearer ":
        token = auth[7:].strip()
        if token and _token_ok(token):
            return True
    init_data = _header(scope, b"x-telegram-init-data")
    return bool(init_data) and _init_data_ok(init_data)


# ── the counts ────────────────────────────────────────────────────────────────

_hits: dict[str, tuple[deque, deque]] = {}     # key → (any, api) timestamps
_blocked: dict[str, float] = {}                # key → monotonic time it ends
_last_prune = 0.0
_allow_cache: tuple[str, tuple] = ("", ())


def reset() -> None:
    """Forget every count and block (tests)."""
    global _last_prune
    _hits.clear()
    _blocked.clear()
    _sent.clear()
    _last_prune = 0.0
    _suppressed[0] = 0


def _allowed_nets() -> tuple:
    """``SPEED_LIMIT_ALLOW`` in backend/.env: addresses or networks never
    counted (comma-separated), for a known network that must never be refused."""
    global _allow_cache
    from app.config import settings
    raw = (getattr(settings, "speed_limit_allow", "") or "").strip()
    if raw != _allow_cache[0]:
        nets = []
        for part in raw.replace(" ", "").split(","):
            if part:
                try:
                    nets.append(ipaddress.ip_network(part, strict=False))
                except ValueError:
                    log.warning("SPEED_LIMIT_ALLOW: not an address: %r", part)
        _allow_cache = (raw, tuple(nets))
    return _allow_cache[1]


def key_of(ip: str) -> str | None:
    """What a count is kept under: the address, an IPv6 one by its /64. None for
    an address never counted — this machine itself, or one on the allow list."""
    addr = _addr(ip)
    if addr is None:
        return ip or None
    if addr.is_loopback:
        return None
    if any(addr in net for net in _allowed_nets()):
        return None
    if addr.version == 6:
        return str(ipaddress.ip_network(f"{addr}/64", strict=False))
    return str(addr)


def _is_api(path: str) -> bool:
    if path.startswith("/api/"):
        return True
    # /admin/* is the backend's, except /admin/upload — an SPA page.
    return path.startswith("/admin/") and path.rstrip("/") != "/admin/upload"


def _over(times: deque, now: float, limit: int) -> bool:
    times.append(now)
    while times and now - times[0] > WINDOW:
        times.popleft()
    return len(times) > limit


def _prune(now: float) -> None:
    global _last_prune
    if now - _last_prune < WINDOW and len(_hits) < MAX_TRACKED:
        return
    _last_prune = now
    for k in [k for k, (any_, _api) in _hits.items() if not any_ or now - any_[-1] > WINDOW]:
        del _hits[k]
    for k in [k for k, until in _blocked.items() if until <= now]:
        del _blocked[k]
    if len(_hits) >= MAX_TRACKED:   # thousands of addresses at once: not ours to stop
        _hits.clear()


def check(scope, now: float | None = None) -> int:
    """0 — let the request through. Otherwise the whole seconds its address
    stays blocked; the caller answers 429."""
    now = time.monotonic() if now is None else now
    path = scope.get("path") or "/"
    if path.startswith(SKIP_PREFIXES):
        return 0
    ip = client_ip(scope)
    key = key_of(ip)
    if key is None:
        return 0
    if signed(scope):
        return 0
    until = _blocked.get(key)
    if until is not None:
        if until > now:
            return max(1, math.ceil(until - now))
        del _blocked[key]

    _prune(now)
    any_, api = _hits.setdefault(key, (deque(), deque()))
    api_over = _is_api(path) and _over(api, now, API_LIMIT)
    any_over = _over(any_, now, ANY_LIMIT)      # every request counts here too
    if api_over:
        rule, count, limit = "api", len(api), API_LIMIT
    elif any_over:
        rule, count, limit = "any", len(any_), ANY_LIMIT
    else:
        return 0

    _blocked[key] = now + BLOCK_SECONDS
    _hits.pop(key, None)
    agent = _header(scope, b"user-agent")[:140]
    log.warning("SPEED-LIMIT block | ip=%s | key=%s | rule=%s | %d requests without a "
                "session in %ds (limit %d) | path=%s | ua=%s | %d min",
                ip, key, rule, count, int(WINDOW), limit, path[:200], agent,
                BLOCK_SECONDS // 60)
    _notify(ip, rule, count, limit, path, agent)
    return BLOCK_SECONDS


# ── telling the admins ────────────────────────────────────────────────────────

_sent: deque = deque()      # wall-clock times of the DMs sent in the last hour
_suppressed = [0]           # blocks not messaged since the last DM


def _notify(ip: str, rule: str, count: int, limit: int, path: str, agent: str) -> None:
    """One Telegram message to the admins per block, at most DM_PER_HOUR an
    hour; the ones past that are counted into the next message. Sent on a
    thread: this runs on the event loop and the bot call is blocking HTTP."""
    now = time.time()
    while _sent and now - _sent[0] > 3600:
        _sent.popleft()
    if len(_sent) >= DM_PER_HOUR:
        _suppressed[0] += 1
        return
    _sent.append(now)
    extra, _suppressed[0] = _suppressed[0], 0
    what = "API requests" if rule == "api" else "requests"
    try:
        from zoneinfo import ZoneInfo
        back = (datetime.now(ZoneInfo("Asia/Tashkent"))
                + timedelta(seconds=BLOCK_SECONDS)).strftime("%H:%M")
    except Exception:  # noqa: BLE001
        back = "?"
    import html
    lines = [
        f"🚫 <b>Address blocked for {BLOCK_SECONDS // 60} min</b>",
        f"Address: <code>{html.escape(ip)}</code>",
        f"Why: {count} {what} without a session in {int(WINDOW)} s (limit {limit})",
        f"Last path: <code>{html.escape(path[:120])}</code>",
    ]
    if agent:
        lines.append(f"Client: {html.escape(agent)}")
    lines.append(f"Let in again at {back} (Tashkent). Signed-in users from it are not affected.")
    if extra:
        lines.append(f"Also blocked since the last message: {extra} more — see SPEED-LIMIT in app.log")
    threading.Thread(target=_send, args=("\n".join(lines),), daemon=True,
                     name="speed-limit-dm").start()


def _send(text: str) -> None:
    try:
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, text, parse_mode="HTML")
            except Exception as e:  # noqa: BLE001 — one closed chat must not stop the rest
                log.warning("speed-limit DM to %s failed: %s", chat_id, e)
    except Exception:  # noqa: BLE001
        log.warning("speed-limit DM not sent", exc_info=True)


# ── the middleware ────────────────────────────────────────────────────────────

_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>429</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.25rem;color:#334155}
h1{font-size:1.1rem}p{margin:.4rem 0}</style></head><body>
<h1>Juda ko'p so'rov · Слишком много запросов · Too many requests</h1>
<p>Bu manzildan juda tez so'rovlar keldi. {m} daqiqadan keyin qayta urinib ko'ring.</p>
<p>С этого адреса пришло слишком много запросов. Попробуйте снова через {m} мин.</p>
<p>Too many requests came from this address. Try again in {m} min.</p>
</body></html>"""


async def _refuse(scope, send, seconds: int) -> None:
    minutes = max(1, math.ceil(seconds / 60))
    if _is_api(scope.get("path") or "/"):
        body = json.dumps({
            "detail": f"Too many requests from this address. Try again in {minutes} min.",
            "code": "too_fast", "retry_after": seconds,
        }).encode()
        ctype = b"application/json"
    else:
        body = _PAGE.replace("{m}", str(minutes)).encode()
        ctype = b"text/html; charset=utf-8"
    await send({"type": "http.response.start", "status": 429, "headers": [
        (b"content-type", ctype),
        (b"content-length", str(len(body)).encode()),
        (b"retry-after", str(seconds).encode()),
        (b"cache-control", b"no-store"),
    ]})
    await send({"type": "http.response.body", "body": body})


class SpeedLimitMiddleware:
    """Outermost layer: a blocked address's requests without a session are
    answered here, before any route, any body read or any database call."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            seconds = check(scope)
            if seconds:
                return await _refuse(scope, send, seconds)
        return await self.app(scope, receive, send)
