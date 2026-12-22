"""The test world's process: every request of a test profile runs here
(app/test_world.py is the why; docs/test-profiles.md the record).

Real-worker side — `TestWorldMiddleware`, the OUTERMOST layer of the app:

* a request whose bearer token is a TEST profile's (`test_world.is_test_payload`)
  is forwarded whole to a child process over a Unix socket private to this
  worker — except the sign-in paths (`/api/auth/…`) and the bot's /broadcast
  picker (`_bot_broadcast`), which stay here;
* a sign-in path runs in mode `all` when the caller holds a test profile (its
  token, its Telegram account, or the username of a test login), so the
  account's ordinary profile switcher lists the test profile beside its own.
  Everybody else's sign-in runs in mode `real` — the guest picker and the name
  search never see a test profile;
* everything else passes through untouched, in mode `real`.

The child (`SAFIA_TEST_WORLD=1`) is an ordinary copy of the app whose default
mode is `test`: it reads only the test plant, boots nothing, runs no job, and
its outbound calls are cut to the AI providers and to Telegram messages for the
accounts holding a test profile (`install_child`).

**While a test plant exists the child is ALWAYS UP** (2026-12-18, round 2): the
real worker starts it at boot (`start_keeper`, a `later` step) and looks every
`KEEP_S` whether it is still alive, starting it again when it died; a request
still starts it too (`_ensure`). It ends when its parent is gone, and on idling
only once no test plant exists any more. With no test plant nothing is spawned.

The child runs a scheduler of its own (`start_jobs`) holding ONLY the reminder
and digest jobs a leader or brigadir receives — `JOB_ALLOWLIST`, registered by
the very register functions the real lifespan calls, every other id dropped at
`add_job` (`_filter_jobs`). Its timers run only while it holds an advisory lock
of its own (`scheduler.TEST_JOBS_LOCK_KEY`), so two children overlapping in a
deploy never send the same reminder twice.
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
KEEP_S = 60                       # the keeper's look at the child
_BODY_MAX = 25 * 1024 * 1024

_proc: subprocess.Popen | None = None
_lock: asyncio.Lock | None = None
_spawn_lock = threading.Lock()    # the keeper thread and a request may both start it
_stopping = threading.Event()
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


def _bot_broadcast(scope) -> bool:
    """Is this the recipient picker the bot's /broadcast opened (its list or
    its send)? A broadcast goes to real people by a grant on a REAL profile, so
    it runs here whichever profile is active — like the command itself
    (`test_world_bot.route`). It opens nothing: the endpoints ask
    `verify_broadcast_admin` as for anybody. The «Xabarnoma» admin tab reads
    the same list without ``bot`` and stays the test world's."""
    path = scope["path"]
    if path == "/api/broadcast/send-draft":
        return True
    return (path == "/api/broadcast/recipients"
            and "bot" in parse_qs((scope.get("query_string") or b"").decode("latin-1")))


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


def _start_if_needed() -> bool:
    """Start the child unless it runs (under `_spawn_lock`: the keeper and a
    request never start two). False while the worker is shutting down."""
    with _spawn_lock:
        if _stopping.is_set():
            return False
        if not running():
            _spawn()
        return True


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
        if not await asyncio.to_thread(_start_if_needed):
            return False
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
    """End the child (the worker's shutdown) — the keeper starts nothing after
    this. Never raises."""
    global _proc
    _stopping.set()
    with _spawn_lock:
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


def _keep_once() -> bool:
    """One look of the keeper: start the child when a test plant exists and it
    is not running. True when it started one. Never starts anything while no
    test plant exists."""
    if _stopping.is_set() or not test_world.ids():
        return False
    if running():
        return False
    died = _proc.returncode if _proc is not None else None
    if not _start_if_needed():
        return False
    if died is not None:
        log.warning("TEST-WORLD child had exited (code=%s) — started again", died)
    return True


def start_keeper() -> None:
    """Real worker, boot step (`later`): keep the child up while a test plant
    exists — started now, looked at every KEEP_S, started again if it died. With
    no test plant each look is one cached read of `test_world.ids()` and nothing
    is spawned. Ends with the worker (`stop`)."""
    if test_world.PROCESS:
        return

    def loop():
        while not _stopping.is_set():
            try:
                _keep_once()
            except Exception:  # noqa: BLE001 — the next look tries again
                log.exception("TEST-WORLD keeper look failed")
            _stopping.wait(KEEP_S)

    threading.Thread(target=loop, name="test-world-keeper", daemon=True).start()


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


async def forward_raw(path: str, headers, body: bytes) -> tuple[int, bytes]:
    """POST ``body`` to ``path`` in the child (started if needed) and return
    (status, body) — for a caller that is not a middleware (the bot's webhook,
    app/test_world_bot.py). ``headers`` is a mapping or (name, value) pairs;
    hop-by-hop ones are dropped. 503 when the child cannot be started, 502
    when it cannot be reached. Never raises."""
    if not await _ensure():
        return 503, b'{"detail": "test_world_unavailable"}'
    items = headers.items() if hasattr(headers, "items") else headers
    out = [(str(k), str(v)) for k, v in items
           if str(k).lower() not in ("host", "content-length", "transfer-encoding", "connection")]
    try:
        r = await _http().post(path, headers=out, content=body)
        return r.status_code, r.content
    except Exception:  # noqa: BLE001
        log.exception("TEST-WORLD forward failed | POST %s", path)
        return 502, b'{"detail": "test_world_unreachable"}'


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
        if (claims is not None and test_world.is_test_payload(claims)
                and not _bot_broadcast(scope)):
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
        # A photo proof sent in the bot chat is relayed to the archive channel
        # before it is accepted (`_lt_relay_photo`): that one chat, media only.
        if method in _ARCHIVE_METHODS and _is_archive_chat(url, body, chat):
            return None
        return f"test world: Telegram {method} to a chat that holds no test profile"
    return f"test world: no outbound call to {host or url}"


_ARCHIVE_METHODS = {"sendphoto", "senddocument", "sendmediagroup", "copymessage", "forwardmessage"}
_archive_cache: tuple[float, str | None] | None = None


def _archive_chat() -> str | None:
    """The proof archive channel (`leader_tasks.channel_chat_id`), read at most
    once every five minutes."""
    global _archive_cache
    now = time.monotonic()
    if _archive_cache is not None and now - _archive_cache[0] < 300:
        return _archive_cache[1]
    val = None
    try:
        from app.database import SessionLocal
        from app.services.leader_tasks import channel_chat_id
        with SessionLocal() as db:
            val = channel_chat_id(db)
    except Exception:  # noqa: BLE001 — unknown: refused, as any other chat
        log.warning("TEST-WORLD archive channel could not be read", exc_info=True)
    _archive_cache = (now, val)
    return val


def _is_archive_chat(url: str, body: bytes | None, chat: int | None) -> bool:
    arch = _archive_chat()
    if not arch:
        return False
    if chat is not None:
        return str(chat) == arch
    # «@channel» names: compared as text wherever the request carries it.
    raw = (url or "") + " " + (body or b"")[:4096].decode("latin-1", "replace")
    return arch.startswith("@") and arch in raw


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
    """In the child: end when the parent is gone — or after IDLE_S unused once
    no test plant exists any more (while one exists the child stays up: its
    scheduler sends the test profiles' reminders) — and be the first process
    the kernel kills when memory runs out."""
    try:
        with open("/proc/self/oom_score_adj", "w") as fh:
            fh.write("1000")
    except OSError:
        pass
    parent = int(os.environ.get("SAFIA_TEST_PARENT") or 0)

    def no_plant() -> bool:
        try:
            return not test_world.ids()
        except Exception:  # noqa: BLE001 — cannot tell: stay
            return False

    def watch():
        while True:
            time.sleep(15)
            gone = parent and os.getppid() != parent
            idle = time.monotonic() - _last_seen > IDLE_S and no_plant()
            if gone or idle:
                log.info("TEST-WORLD child ending | parent_gone=%s idle=%s", bool(gone), idle)
                os.kill(os.getpid(), signal.SIGTERM)
                return

    threading.Thread(target=watch, name="test-world-watchdog", daemon=True).start()


# ── the child's scheduler: the reminders and digests a leader / brigadir gets ─

# Every job id the child may hold. Anything else a register function adds is
# dropped at `add_job` — a sync, a read of an outside system, a purge, a
# one-shot, an AI drain, anything that writes shared state never runs here.
# Each runs in mode `test`: it reads only the test plant's rows and tells only
# its profiles (the bell guard in `staff._notify`, the outbound guard above).
JOB_ALLOWLIST = frozenset({
    # leader_close._sweep: the automatic checks and their warnings to the
    # leader, a task / a day closed on its deadline, late proofs, the brigadir's
    # day digest («Kunlik hisobot») — every 5 min.
    "leader-per-task-autoclose",
    # «Kutish yechimlari»: the brigadir's daily reminder (10:00 / 22:00) and the
    # shift-managers' digest.
    "idle-solution-reminder",
    # The container flow's clock: a brigadir's «confirm what came» reminder,
    # the overdue / unconfirmed alerts, the «not accepted» reminder, AXO's
    # «time to ask» (its last-hour mark is the test world's own setting).
    "container-flow",
    # The call forecast DMed to shift 1's brigadirs at 19:00, shift 2's at
    # 06:00, and its boot catch-up.
    "forecast-autocall-1", "forecast-autocall-2",
    "forecast-autocall-1-catchup", "forecast-autocall-2-catchup",
    # «Imtihon»: the leader's «your exam is due tomorrow» at 09:00.
    "exam-due-soon",
    # /staff's live day: in mode `test` it reads NO Verifix (verifix_live's
    # guard) — it is where the live day's notices to the brigadir run off the
    # seeded reads.
    "staff-live-read",
})

# The register functions the real lifespan calls for those jobs (main.py).
_REGISTERS = (
    ("app.services.leader_close", "register_autoclose_job"),
    ("app.services.idle_solution_reminder", "register_jobs"),
    ("app.services.container_flow", "register_jobs"),
    ("app.services.forecast_autocall", "register_jobs"),
    ("app.services.exam", "register_jobs"),
    ("app.services.verifix_live", "register_jobs"),
)


def allowed_job(job_id) -> bool:
    return job_id in JOB_ALLOWLIST


def _job_id_of(args: tuple, kwargs: dict):
    # add_job(func, trigger=None, args=None, kwargs=None, id=None, …)
    if "id" in kwargs:
        return kwargs["id"]
    return args[3] if len(args) > 3 else None


def _rebuilding() -> bool:
    """Is a rebuild holding the build's advisory lock? Read off `pg_locks` —
    never by trying the lock (`test_world_seed.rebuild_running`): two jobs
    firing in the same second would each see the other's probe as a rebuild.
    Cannot tell → False (run)."""
    try:
        from sqlalchemy import text
        from app.database import engine
        from app.services.test_world_seed import LOCK_KEY
        with engine.connect() as c:
            return bool(c.execute(text(
                "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND granted"
                " AND classid = :hi AND objid = :lo AND objsubid = 1"
                " AND database = (SELECT oid FROM pg_database WHERE datname = current_database()))"),
                {"hi": LOCK_KEY >> 32, "lo": LOCK_KEY & 0xFFFFFFFF}).scalar())
    except Exception:  # noqa: BLE001
        return False


def _guarded(func, job_id: str):
    """The job as the child runs it: in mode `test`, and not at all while no
    test plant exists or the test world is being rebuilt (half-written rows)."""
    import functools

    @functools.wraps(func)
    def run(*a, **kw):
        if not test_world.ids():
            return None
        if _rebuilding():
            log.info("TEST-WORLD job %s skipped — the test world is being rebuilt", job_id)
            return None
        with test_world.using(test_world.TEST):
            return func(*a, **kw)
    return run


def _filter_jobs(sched) -> None:
    """Make `sched.add_job` keep only JOB_ALLOWLIST (guarded) and drop the rest."""
    if getattr(sched, "_test_world_filtered", False):
        return
    real_add = sched.add_job

    def add_job(func, *args, **kwargs):
        jid = _job_id_of(args, kwargs)
        if not allowed_job(jid):
            log.info("TEST-WORLD job %s not kept — not on the allowlist", jid)
            return None
        return real_add(_guarded(func, jid), *args, **kwargs)

    sched.add_job = add_job
    sched._test_world_filtered = True


def start_jobs() -> list[str]:
    """In the child (its lifespan): the allowlisted jobs on a scheduler of its
    own, started under the child's own jobs lock. Returns the job ids held."""
    import importlib
    from app import scheduler
    sched = scheduler.get_scheduler()
    _filter_jobs(sched)
    for mod, fn in _REGISTERS:
        try:
            getattr(importlib.import_module(mod), fn)()
        except Exception:  # noqa: BLE001 — one feature's failure is not the next one's
            log.exception("TEST-WORLD could not register %s.%s", mod, fn)
    scheduler.start_scheduler()
    held = sorted(j.id for j in sched.get_jobs())
    log.info("TEST-WORLD scheduler | jobs=%s | leader=%s", held, scheduler.runs_jobs())
    return held


if test_world.PROCESS:
    install_child()
