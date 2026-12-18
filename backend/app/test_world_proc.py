"""The test world's process: every request of a test profile runs here
(app/test_world.py is the why; docs/test-profiles.md the record).

Real-worker side — `TestWorldMiddleware`, the OUTERMOST layer of the app:

* a request whose bearer token is a TEST profile's (`test_world.is_test_payload`)
  is forwarded whole to a child process over a Unix socket private to this
  worker — except the sign-in paths (`/api/auth/…`), which stay here;
* a sign-in path runs in mode `all` when the caller holds a test profile (its
  token, its Telegram account, or the username of a test login), so the
  account's ordinary profile switcher lists the test profile beside its own.
  Everybody else's sign-in runs in mode `real` — the guest picker and the name
  search never see a test profile;
* everything else passes through untouched, in mode `real`.

The child (`SAFIA_TEST_WORLD=1`) is an ordinary copy of the app whose default
mode is `test`: it reads only the test plant, boots nothing, runs no job, and
its outbound calls are cut to the AI providers and to Telegram messages for the
accounts holding a test profile (`install_child`). It is spawned on the first
test request and ends when its parent is gone or after `IDLE_S` unused.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import signal
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import parse_qs, urlsplit

from app import test_world

log = logging.getLogger("app.test_world")

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOCK = os.path.join(tempfile.gettempdir(), f"safia-test-world-{os.getpid()}.sock")
AUTH_PREFIX = "/api/auth/"
LOGIN_PATH = "/api/auth/web/login"
IDLE_S = 30 * 60
START_S = 60
_BODY_MAX = 25 * 1024 * 1024

_proc: subprocess.Popen | None = None
_lock: asyncio.Lock | None = None
_client = None
_last_seen = time.monotonic()


# ── who is asking ────────────────────────────────────────────────────────────

def _claims(scope) -> dict | None:
    """The claims of the request's bearer token (a real worker's key), else None."""
    import jwt
    from app.config import settings
    for k, v in scope.get("headers", []):
        if k.lower() == b"authorization" and v.startswith(b"Bearer "):
            try:
                return jwt.decode(v[len(b"Bearer "):].decode("latin-1"),
                                  settings.secret_key, algorithms=[settings.algorithm])
            except Exception:  # noqa: BLE001 — not ours to judge: the route does
                return None
    return None


def _header(scope, name: bytes) -> str:
    for k, v in scope.get("headers", []):
        if k.lower() == name:
            return v.decode("latin-1")
    return ""


def _tid_of(init_data: str) -> int | None:
    from app.routers.auth import _validate_init_data
    try:
        parsed = _validate_init_data(init_data or "")
        return int(((parsed or {}).get("user") or {}).get("id") or 0) or None
    except Exception:  # noqa: BLE001
        return None


def _test_usernames() -> set[str]:
    the = test_world.ids()
    if not the:
        return set()
    from sqlalchemy import text
    from app.database import engine
    with engine.connect() as c:
        rows = c.execute(text("SELECT lower(username) FROM web_credentials WHERE profile_key = ANY(:k)"),
                         {"k": list(the.keys) or ["-"]}).all()
    return {r[0] for r in rows if r[0]}


def _auth_mode(scope, body: bytes | None) -> str:
    """`all` for a sign-in by somebody holding a test profile, else `real`."""
    the = test_world.ids()
    if not the:
        return test_world.REAL
    claims = _claims(scope)
    if claims is not None:
        if test_world.is_test_payload(claims):
            return test_world.ALL
        try:
            if int(claims.get("sub") or 0) in the.tids:
                return test_world.ALL
        except (TypeError, ValueError):
            pass
    tid = _tid_of(_header(scope, b"x-telegram-init-data"))
    if tid is None and body:
        try:
            tid = _tid_of(json.loads(body).get("init_data") or "")
        except Exception:  # noqa: BLE001
            tid = None
    if tid is not None and tid in the.tids:
        return test_world.ALL
    if body and scope["path"] == LOGIN_PATH:
        try:
            user = (json.loads(body).get("username") or "").strip().lower()
        except Exception:  # noqa: BLE001
            user = ""
        if user and user in _test_usernames():
            return test_world.ALL
    return test_world.REAL


# ── the child ────────────────────────────────────────────────────────────────

def _child_env() -> dict:
    drop = {"INVOCATION_ID", "NOTIFY_SOCKET", "LISTEN_FDS", "LISTEN_PID",
            "LISTEN_FDNAMES", "WATCHDOG_USEC", "WATCHDOG_PID", "SAFIA_SUPERVISE"}
    env = {k: v for k, v in os.environ.items() if k not in drop}
    env.update({
        "SAFIA_TEST_WORLD": "1",
        "SAFIA_WORKER": "1",
        "SAFIA_SUPERVISE": "0",
        "SAFIA_TEST_PARENT": str(os.getpid()),
        "LOG_DIR": os.path.join(BACKEND_DIR, "logs", "test_world"),
    })
    return env


def running() -> bool:
    return _proc is not None and _proc.poll() is None


def _spawn() -> None:
    global _proc
    try:
        os.unlink(SOCK)
    except FileNotFoundError:
        pass
    cmd = [sys.executable, "-m", "uvicorn", "app.main:app", "--uds", SOCK,
           "--workers", "1", "--no-access-log", "--log-level", "warning",
           "--timeout-keep-alive", "5"]
    _proc = subprocess.Popen(cmd, cwd=BACKEND_DIR, env=_child_env(),
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, start_new_session=True)
    log.info("TEST-WORLD child started | pid=%s | sock=%s", _proc.pid, SOCK)


def _http():
    global _client
    if _client is None:
        import httpx
        _client = httpx.AsyncClient(
            transport=httpx.AsyncHTTPTransport(uds=SOCK),
            base_url="http://test-world",
            timeout=httpx.Timeout(120.0, connect=5.0))
    return _client


async def _ensure() -> bool:
    global _lock
    if _lock is None:
        _lock = asyncio.Lock()
    async with _lock:
        if running() and os.path.exists(SOCK):
            return True
        _spawn()
        deadline = time.monotonic() + START_S
        while time.monotonic() < deadline:
            await asyncio.sleep(0.5)
            if not running():
                log.error("TEST-WORLD child exited at start | code=%s", _proc.returncode)
                return False
            if os.path.exists(SOCK):
                try:
                    r = await _http().get("/health")
                    if r.status_code == 200:
                        return True
                except Exception:  # noqa: BLE001 — not listening yet
                    pass
        log.error("TEST-WORLD child did not answer in %ss", START_S)
        return False


def stop() -> None:
    """End the child (the worker's shutdown). Never raises."""
    global _proc
    p, _proc = _proc, None
    if p is None or p.poll() is not None:
        return
    try:
        p.terminate()
        p.wait(10)
    except Exception:  # noqa: BLE001
        try:
            p.kill()
        except Exception:  # noqa: BLE001
            pass
    log.info("TEST-WORLD child stopped")


async def _read_body(receive) -> bytes | None:
    chunks, size = [], 0
    while True:
        msg = await receive()
        if msg["type"] == "http.disconnect":
            return None
        chunk = msg.get("body", b"")
        size += len(chunk)
        if size > _BODY_MAX:
            return None
        chunks.append(chunk)
        if not msg.get("more_body"):
            return b"".join(chunks)


def _replay(body: bytes):
    sent = False

    async def receive():
        nonlocal sent
        if sent:
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}
    return receive


async def _answer(send, status: int, detail: str) -> None:
    body = json.dumps({"detail": detail}).encode()
    await send({"type": "http.response.start", "status": status,
                "headers": [(b"content-type", b"application/json"),
                            (b"cache-control", b"no-store")]})
    await send({"type": "http.response.body", "body": body})


async def _forward(scope, body: bytes, send) -> None:
    if not await _ensure():
        await _answer(send, 503, "test_world_unavailable")
        return
    headers = [(k.decode("latin-1"), v.decode("latin-1")) for k, v in scope["headers"]
               if k.lower() not in (b"host", b"content-length", b"transfer-encoding")]
    path = scope.get("raw_path") or scope["path"].encode()
    if isinstance(path, bytes):
        path = path.decode("latin-1")
    if scope.get("query_string"):
        path += "?" + scope["query_string"].decode("latin-1")
    client = _http()
    try:
        req = client.build_request(scope["method"], path, headers=headers, content=body)
        resp = await client.send(req, stream=True)
    except Exception:  # noqa: BLE001
        log.exception("TEST-WORLD forward failed | %s %s", scope["method"], scope["path"])
        await _answer(send, 502, "test_world_unreachable")
        return
    try:
        out = [(k.encode("latin-1"), v.encode("latin-1")) for k, v in resp.headers.multi_items()
               if k.lower() not in ("content-length", "transfer-encoding", "connection")]
        await send({"type": "http.response.start", "status": resp.status_code, "headers": out})
        async for chunk in resp.aiter_raw():
            await send({"type": "http.response.body", "body": chunk, "more_body": True})
        await send({"type": "http.response.body", "body": b"", "more_body": False})
    finally:
        await resp.aclose()


class TestWorldMiddleware:
    """OUTERMOST layer (main.py). In a real worker: forwards test profiles'
    requests to the child and decides the sign-in paths' mode. In the child:
    notes the time, for the idle watchdog."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        global _last_seen
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        if test_world.PROCESS:
            _last_seen = time.monotonic()
            await self.app(scope, receive, send)
            return
        try:
            the = await asyncio.to_thread(test_world.ids)
        except Exception:  # noqa: BLE001 — never stand in a real request's way
            the = test_world.EMPTY
        if not the:
            await self.app(scope, receive, send)
            return
        path = scope["path"]
        if path.startswith(AUTH_PREFIX):
            body = await _read_body(receive)
            if body is None:
                await _answer(send, 413, "body_too_large")
                return
            try:
                m = await asyncio.to_thread(_auth_mode, scope, body)
            except Exception:  # noqa: BLE001
                log.exception("TEST-WORLD auth mode failed")
                m = test_world.REAL
            tok = test_world.set_mode(m)
            try:
                await self.app(scope, _replay(body), send)
            finally:
                test_world.reset_mode(tok)
            return
        claims = _claims(scope)
        if claims is not None and test_world.is_test_payload(claims):
            body = await _read_body(receive)
            if body is None:
                await _answer(send, 413, "body_too_large")
                return
            await _forward(scope, body, send)
            return
        await self.app(scope, receive, send)


# ── child side ───────────────────────────────────────────────────────────────

AI_HOSTS = {"api.anthropic.com", "generativelanguage.googleapis.com"}
TG_HOST = "api.telegram.org"
# Telegram methods that send nothing to a chat.
_TG_FREE = {"getme", "getfile", "answercallbackquery", "getchat", "getupdates"}
_CHAT_RE = re.compile(rb'name="chat_id"\r?\n\r?\n(-?\d+)')


def _chat_id(url: str, body: bytes | None) -> int | None:
    q = parse_qs(urlsplit(url).query)
    if q.get("chat_id"):
        try:
            return int(q["chat_id"][0])
        except ValueError:
            return None
    if not body:
        return None
    try:
        data = json.loads(body)
        if isinstance(data, dict) and "chat_id" in data:
            return int(data["chat_id"])
    except Exception:  # noqa: BLE001
        pass
    try:
        form = parse_qs(body.decode("latin-1"))
        if form.get("chat_id"):
            return int(form["chat_id"][0])
    except Exception:  # noqa: BLE001
        pass
    m = _CHAT_RE.search(body)
    return int(m.group(1)) if m else None


def outbound_refusal(url: str, body: bytes | None) -> str | None:
    """Why the test world may not make this call, or None when it may."""
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    if host in AI_HOSTS:
        return None
    if host == TG_HOST:
        if parts.path.startswith("/file/"):
            return None
        method = parts.path.rsplit("/", 1)[-1].lower()
        if method in _TG_FREE:
            return None
        chat = _chat_id(url, body)
        if chat is not None and chat in test_world.ids().tids:
            return None
        return f"test world: Telegram {method} to a chat that holds no test profile"
    return f"test world: no outbound call to {host or url}"


def _body_bytes(content) -> bytes | None:
    if content is None:
        return None
    if isinstance(content, (bytes, bytearray)):
        return bytes(content)
    if isinstance(content, str):
        return content.encode()
    return None


def install_child() -> None:
    """In the child: cut outbound calls to the AI providers and to Telegram
    messages for the accounts holding a test profile."""
    import urllib.request

    import httpx
    import requests

    real_send = requests.Session.send
    real_hsend, real_asend = httpx.Client.send, httpx.AsyncClient.send

    def send(self, request, **kwargs):
        why = outbound_refusal(request.url, _body_bytes(request.body))
        if why:
            log.info("TEST-WORLD outbound refused | %s", why)
            raise requests.ConnectionError(why, request=request)
        return real_send(self, request, **kwargs)

    def _hbody(request):
        try:
            return request.read()
        except Exception:  # noqa: BLE001 — a stream: judged on the URL alone
            return None

    def hsend(self, request, *args, **kwargs):
        if str(request.url).startswith("http://test-world"):
            return real_hsend(self, request, *args, **kwargs)
        why = outbound_refusal(str(request.url), _hbody(request))
        if why:
            log.info("TEST-WORLD outbound refused | %s", why)
            raise httpx.ConnectError(why, request=request)
        return real_hsend(self, request, *args, **kwargs)

    async def asend(self, request, *args, **kwargs):
        why = outbound_refusal(str(request.url), _hbody(request))
        if why:
            log.info("TEST-WORLD outbound refused | %s", why)
            raise httpx.ConnectError(why, request=request)
        return await real_asend(self, request, *args, **kwargs)

    def urlopen(*args, **kwargs):
        raise ConnectionError("test world: no outbound call through urllib")

    requests.Session.send = send
    httpx.Client.send, httpx.AsyncClient.send = hsend, asend
    urllib.request.urlopen = urlopen


def start_watchdog() -> None:
    """In the child: end when the parent is gone or after IDLE_S unused, and be
    the first process the kernel kills when memory runs out."""
    try:
        with open("/proc/self/oom_score_adj", "w") as fh:
            fh.write("1000")
    except OSError:
        pass
    parent = int(os.environ.get("SAFIA_TEST_PARENT") or 0)

    def watch():
        while True:
            time.sleep(15)
            gone = parent and os.getppid() != parent
            idle = time.monotonic() - _last_seen > IDLE_S
            if gone or idle:
                log.info("TEST-WORLD child ending | parent_gone=%s idle=%s", bool(gone), idle)
                os.kill(os.getpid(), signal.SIGTERM)
                return

    threading.Thread(target=watch, name="test-world-watchdog", daemon=True).start()


if test_world.PROCESS:
    install_child()
