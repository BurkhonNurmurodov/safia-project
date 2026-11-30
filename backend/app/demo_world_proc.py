"""The demo world's process: started by the real worker on first use, forwarded
every demo request, stopped with it (app/demo_mode.py is the why).

Real-worker side — `DemoWorldMiddleware`, the OUTERMOST layer of the app:

* a request whose bearer token is a demo token (`demo_mode.demo_claims`), a
  password login POST naming a demo username, and the Telegram sign-in of an
  account an admin let into the demo (`demo_world.member_route`) go to the
  child, whole, over a Unix socket private to this worker (`SOCK`); everything
  else passes through untouched. The real worker never reads a demo row, never
  runs a demo page.
* the child is spawned on the first such request (`_ensure`) with an explicit
  environment — `SAFIA_DEMO_WORLD=1`, no systemd notify socket, its own log
  directory — and answers `/health` within seconds.

Child side — `start_watchdog` (called by the child's lifespan): the child ends
itself when its parent is gone or nobody has used it for `IDLE_S`, and asks
the kernel to kill it first under memory pressure.

A deploy swaps the worker; the old worker's child sees its parent go and ends,
and the new worker starts its own on the next demo request.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time

from app import demo_mode

log = logging.getLogger("app.demo_world")

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOCK = os.path.join(tempfile.gettempdir(), f"safia-demo-{os.getpid()}.sock")
LOGIN_PATH = "/api/auth/web/login"
WEBAPP_PATH = "/api/auth/webapp"       # the Telegram sign-in
SWITCH_PATH = "/api/auth/switch-role"  # the profile switcher
LEAVE_PREFIX = "/api/auth/roles/"      # DELETE = «Chiqish» inside Telegram
# Set by THIS forwarder alone (stripped from whatever arrives): «this Telegram
# account is an approved demo member» — the child makes its rows only then.
MEMBER_HEADER = "x-demo-member"
IDLE_S = 30 * 60          # the child ends after this long without a request
START_S = 60              # how long a first request waits for the child
_BODY_MAX = 25 * 1024 * 1024

_proc: subprocess.Popen | None = None
_lock: asyncio.Lock | None = None
_client = None
_last_seen = time.monotonic()


# ── real-worker side ─────────────────────────────────────────────────────────

def _child_env() -> dict:
    drop = {"INVOCATION_ID", "NOTIFY_SOCKET", "LISTEN_FDS", "LISTEN_PID",
            "LISTEN_FDNAMES", "WATCHDOG_USEC", "WATCHDOG_PID", "SAFIA_SUPERVISE"}
    env = {k: v for k, v in os.environ.items() if k not in drop}
    env.update({
        "SAFIA_DEMO_WORLD": "1",
        "SAFIA_WORKER": "1",
        "SAFIA_SUPERVISE": "0",
        "SAFIA_DEMO_PARENT": str(os.getpid()),
        "LOG_DIR": os.path.join(BACKEND_DIR, "logs", "demo"),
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
    log.info("DEMO-WORLD child started | pid=%s | sock=%s", _proc.pid, SOCK)


def _http():
    global _client
    if _client is None:
        import httpx
        _client = httpx.AsyncClient(
            transport=httpx.AsyncHTTPTransport(uds=SOCK),
            base_url="http://demo-world",
            timeout=httpx.Timeout(120.0, connect=5.0))
    return _client


async def _ensure() -> bool:
    """Is a child answering on SOCK? Starts one when not; False when it does not
    come up in time."""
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
                log.error("DEMO-WORLD child exited at start | code=%s", _proc.returncode)
                return False
            if os.path.exists(SOCK):
                try:
                    r = await _http().get("/health")
                    if r.status_code == 200:
                        return True
                except Exception:  # noqa: BLE001 — not listening yet
                    pass
        log.error("DEMO-WORLD child did not answer in %ss", START_S)
        return False


def stop() -> None:
    """End the child (a rebuild, the worker's shutdown). Never raises."""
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
    log.info("DEMO-WORLD child stopped")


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


async def _forward(scope, body: bytes, send, member: bool = False, patch=None) -> None:
    if not await _ensure():
        await _answer(send, 503, "demo_world_unavailable")
        return
    headers = [(k.decode("latin-1"), v.decode("latin-1")) for k, v in scope["headers"]
               if k.lower() not in (b"host", b"content-length", b"transfer-encoding",
                                    MEMBER_HEADER.encode())]
    if member:
        headers.append((MEMBER_HEADER, "1"))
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
        log.exception("DEMO-WORLD forward failed | %s %s", scope["method"], scope["path"])
        await _answer(send, 502, "demo_world_unreachable")
        return
    try:
        out = [(k.encode("latin-1"), v.encode("latin-1")) for k, v in resp.headers.multi_items()
               if k.lower() not in ("content-length", "transfer-encoding", "connection")]
        if patch is not None and resp.status_code == 200:
            data = await resp.aread()       # decoded: content-encoding goes below
            try:
                data = json.dumps(await asyncio.to_thread(patch, json.loads(data))).encode()
            except Exception:  # noqa: BLE001 — the child's own answer is still an answer
                log.exception("DEMO-WORLD answer patch failed | %s", scope["path"])
            out = [(k, v) for k, v in out if k.lower() != b"content-encoding"]
            await send({"type": "http.response.start", "status": 200, "headers": out})
            await send({"type": "http.response.body", "body": data})
            return
        await send({"type": "http.response.start", "status": resp.status_code, "headers": out})
        async for chunk in resp.aiter_raw():
            await send({"type": "http.response.body", "body": chunk, "more_body": True})
        await send({"type": "http.response.body", "body": b"", "more_body": False})
    finally:
        await resp.aclose()


def _demo_bearer(scope) -> dict | None:
    """The claims of the request's demo bearer token, else None."""
    for k, v in scope.get("headers", []):
        if k.lower() == b"authorization" and v.startswith(b"Bearer "):
            return demo_mode.demo_claims(v[len(b"Bearer "):].decode("latin-1"))
    return None


def _tid_of(init_data: str) -> int | None:
    """The Telegram account of a VERIFIED initData string; else None."""
    from app.routers.auth import _validate_init_data
    try:
        parsed = _validate_init_data(init_data or "")
        return int(((parsed or {}).get("user") or {}).get("id") or 0) or None
    except Exception:  # noqa: BLE001 — not ours to answer: the real handler does
        return None


def _telegram_id(body: bytes) -> int | None:
    """The account of a Telegram sign-in body, its initData verified; else None."""
    try:
        return _tid_of(json.loads(body or b"{}").get("init_data") or "")
    except Exception:  # noqa: BLE001
        return None


def _header_tid(scope) -> int | None:
    """The account of the request's X-Telegram-Init-Data header, verified."""
    for k, v in scope.get("headers", []):
        if k.lower() == b"x-telegram-init-data":
            return _tid_of(v.decode("latin-1"))
    return None


async def _json(send, status: int, payload: dict) -> None:
    await send({"type": "http.response.start", "status": status,
                "headers": [(b"content-type", b"application/json"),
                            (b"cache-control", b"no-store")]})
    await send({"type": "http.response.body", "body": json.dumps(payload).encode()})


async def _webapp(scope, receive, send, app) -> None:
    """A Telegram sign-in: an approved demo member's goes to the child, a
    waiting one is told it waits, everybody else's to the real handler."""
    body = await _read_body(receive)
    if body is None:
        await _answer(send, 413, "body_too_large")
        return
    tid = _telegram_id(body)
    route = None
    if tid:
        from app.services import demo_world
        try:
            route = await asyncio.to_thread(demo_world.member_route, tid)
        except Exception:  # noqa: BLE001 — never let the demo stand in a real sign-in
            log.exception("DEMO-WORLD member check failed | tid=%s", tid)
    if route == "demo":
        from app.routers.auth import demo_signin_switcher
        # The demo process knows only the demo profile: the switcher it answers
        # with is the account's own profiles plus «Demo brigadir», active.
        await _forward(scope, body, send, member=True,
                       patch=lambda out: demo_signin_switcher(tid, out)
                       if out.get("status") == "approved" else out)
    elif route == "pending":
        await _json(send, 200, {"status": "pending", "full_name": "Demo brigadir"})
    else:
        await app(scope, _replay(body), send)


async def _switch(scope, receive, send, app) -> None:
    """The profile switcher: into «Demo brigadir», or — from inside the demo —
    back to one of the account's own profiles. Answered here with no token;
    the client reloads and its sign-in lands where the switch pointed."""
    from app.routers.auth import DEMO_ROLE_REF
    from app.services import demo_world
    body = await _read_body(receive)
    if body is None:
        await _answer(send, 413, "body_too_large")
        return
    try:
        ref = int(json.loads(body or b"{}").get("role_ref"))
    except Exception:  # noqa: BLE001
        ref = None
    in_demo = _demo_bearer(scope) is not None
    if ref != DEMO_ROLE_REF and not in_demo:
        await app(scope, _replay(body), send)
        return
    tid = _header_tid(scope)
    if not tid:
        await _answer(send, 401, "Missing Telegram initData")
        return
    if ref == DEMO_ROLE_REF:
        ok = await asyncio.to_thread(demo_world.enter, tid)
        await (_json(send, 200, {}) if ok else _answer(send, 403, "demo_not_held"))
        return
    await asyncio.to_thread(demo_world.leave, tid, ref)
    await _json(send, 200, {})


async def _leave_demo(scope, receive, send) -> None:
    """«Chiqish» on «Demo brigadir»: the account stops holding the demo."""
    from app.services import demo_world
    await _read_body(receive)
    tid = _header_tid(scope)
    if not tid:
        await _answer(send, 401, "Missing Telegram initData")
        return
    await asyncio.to_thread(demo_world.drop_member, tid)
    await _json(send, 200, {})


def _demo_ref() -> int:
    from app.routers.auth import DEMO_ROLE_REF
    return DEMO_ROLE_REF


def _names_demo_login(body: bytes) -> bool:
    try:
        return demo_mode.is_demo_login(json.loads(body or b"{}").get("username") or "")
    except Exception:  # noqa: BLE001 — not JSON: the real handler answers it
        return False


class DemoWorldMiddleware:
    """OUTERMOST layer (main.py). In a real worker: forwards demo requests to
    the child. In the child: only notes the time, for the idle watchdog."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        global _last_seen
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        if demo_mode.PROCESS:
            _last_seen = time.monotonic()
            await self.app(scope, receive, send)
            return
        # Before the bearer check: a launch carries the last session's token,
        # and a removed member's old demo token must not carry them back in.
        path, method = scope["path"], scope.get("method")
        if path == WEBAPP_PATH and method == "POST":
            await _webapp(scope, receive, send, self.app)
            return
        if path == SWITCH_PATH and method == "POST":
            await _switch(scope, receive, send, self.app)
            return
        if method == "DELETE" and path == f"{LEAVE_PREFIX}{_demo_ref()}":
            await _leave_demo(scope, receive, send)
            return
        if _demo_bearer(scope) is not None:
            body = await _read_body(receive)
            if body is None:
                await _answer(send, 413, "body_too_large")
                return
            await _forward(scope, body, send)
            return
        if scope["path"] == LOGIN_PATH and scope.get("method") == "POST":
            body = await _read_body(receive)
            if body is None:
                await _answer(send, 413, "body_too_large")
                return
            if _names_demo_login(body):
                await _forward(scope, body, send)
                return
            await self.app(scope, _replay(body), send)
            return
        await self.app(scope, receive, send)


# ── child side ───────────────────────────────────────────────────────────────

def start_watchdog() -> None:
    """In the child: end when the parent is gone or after IDLE_S unused, and be
    the first process the kernel kills when memory runs out."""
    try:
        with open("/proc/self/oom_score_adj", "w") as fh:
            fh.write("1000")
    except OSError:
        pass  # not Linux, or not allowed: nothing to do
    parent = int(os.environ.get("SAFIA_DEMO_PARENT") or 0)

    def watch():
        while True:
            time.sleep(15)
            gone = parent and os.getppid() != parent
            idle = time.monotonic() - _last_seen > IDLE_S
            if gone or idle:
                log.info("DEMO-WORLD child ending | parent_gone=%s idle=%s", bool(gone), idle)
                os.kill(os.getpid(), signal.SIGTERM)
                return

    threading.Thread(target=watch, name="demo-world-watchdog", daemon=True).start()
