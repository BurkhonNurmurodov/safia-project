"""The demo world: one brigadir login for tutorial videos, kept OUT of production.

The operator, 2026-11-30: «Create a test brigadir profile with full mock data to
make instruction videos» — and, asked where: «Production. But not shown
anywhere. It should be for only register as and make a tutorial videos. Its
data shouldn't effect the production data.»

So the demo brigadir is not a unit in `public` hidden by a filter in every query
that lists units. It is a WORLD of its own, isolated twice:

* **its own schema**, `demo` — every table's shape copied from `public`
  (`services/demo_world.py`), holding only invented rows;
* **its own process** — a uvicorn child the real worker starts on first use
  (`app/demo_world_proc.py`) and forwards every demo request to. Its memory,
  caches and threads are its own, so nothing a demo page computes can be read
  by a real request, and nothing real is cached for it.

This module is what makes a process THE demo process. `PROCESS` is read once
from the environment and is False in every real worker, where this module
installs NOTHING. In the demo child it is True, and `install_child` makes it:

* **demo-only in the database**: every connection of every engine runs with
  `search_path = demo` — no `public` behind it, so a table missing there fails
  the demo request instead of reading production — and short lock and
  idle-in-transaction timeouts, so it can never hold up a real worker;
* **a stranger to real tokens**: tokens are signed and checked with
  `demo_key()`, never `settings.secret_key`. A real token is refused by the
  child, and a demo token is refused by every real worker (its signature
  fails there): FAIL-CLOSED both ways;
* **silent**: outbound HTTP refuses (Telegram, Verifix, Google, the AI
  providers, Notion — each with its library's own connection error, so the
  caller's outage handling takes it) and notifications are muted, as Ghost
  Mode does. A demo click sends no message and reads no real person.

Ids: every demo table keeps its `public` sequence (`LIKE … INCLUDING ALL`
copies the `nextval('public.…')` default), so a demo row never has an id a real
row has. Hand-assigned unit ids start at `UNIT_ID_FROM`, far past any real one.
"""
from __future__ import annotations

import hashlib
import os

PROCESS = os.environ.get("SAFIA_DEMO_WORLD") == "1"
SCHEMA = "demo"
# A demo login's username starts with this; the real worker forwards a login
# POST naming one to the demo child (a login request carries no token yet).
LOGIN_PREFIX = "demo."
# Hand-assigned `managers.id` of demo units: Verifix ids (what a real unit's id
# may be) stay under 100,000.
UNIT_ID_FROM = 9_000_001


def active() -> bool:
    """Is this process the demo world?"""
    return PROCESS


def is_demo_login(username: str) -> bool:
    return (username or "").strip().lower().startswith(LOGIN_PREFIX)


def demo_key() -> str:
    from app.config import settings
    return hashlib.sha256(f"{settings.secret_key}|demo-world".encode()).hexdigest()


def demo_claims(token: str) -> dict | None:
    """The claims of a valid DEMO token, else None (a real token, an expired or
    forged one). Never raises. Called by the real worker to decide where a
    request goes; in the child `jwt.decode` is already the demo one."""
    import jwt
    from app.config import settings
    decode = _real_decode or jwt.decode
    try:
        return decode(token, demo_key(), algorithms=[settings.algorithm])
    except Exception:  # noqa: BLE001 — anything but a valid demo token
        return None


def engine_kwargs() -> dict:
    """The child's pool: two connections and one spare, on a shared Postgres."""
    return {"pool_size": 2, "max_overflow": 1} if PROCESS else {}


# ── the child's installs ─────────────────────────────────────────────────────

_real_decode = None


def _install_jwt() -> None:
    global _real_decode
    import jwt
    from app.config import settings
    real_encode, real_decode = jwt.encode, jwt.decode
    _real_decode = real_decode

    def encode(payload, key, *args, **kwargs):
        if key == settings.secret_key:
            key = demo_key()
            payload = {**payload, "demo": 1}
        return real_encode(payload, key, *args, **kwargs)

    def decode(token, key="", *args, **kwargs):
        if key == settings.secret_key:
            key = demo_key()
        return real_decode(token, key, *args, **kwargs)

    jwt.encode, jwt.decode = encode, decode


def _install_outbound() -> None:
    import urllib.request

    import httpx
    import requests

    msg = "demo world: no outbound calls"

    def send(self, request, **kwargs):
        raise requests.ConnectionError(msg, request=request)

    def hsend(self, request, *args, **kwargs):
        raise httpx.ConnectError(msg, request=request)

    async def asend(self, request, *args, **kwargs):
        raise httpx.ConnectError(msg, request=request)

    def urlopen(*args, **kwargs):
        raise ConnectionError(msg)

    requests.Session.send = send
    httpx.Client.send, httpx.AsyncClient.send = hsend, asend
    urllib.request.urlopen = urlopen


def _install_db() -> None:
    from sqlalchemy import event
    from sqlalchemy.engine import Engine

    @event.listens_for(Engine, "connect")
    def _demo_connection(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute(f'SET search_path TO "{SCHEMA}"')
        cur.execute("SET lock_timeout = '5s'")
        cur.execute("SET idle_in_transaction_session_timeout = '60s'")
        cur.close()
        dbapi_conn.commit()


def install_child() -> None:
    _install_jwt()
    _install_outbound()
    _install_db()


if PROCESS:
    install_child()
