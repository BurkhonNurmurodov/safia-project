"""The Kaizen app's projects (safia-kaizen.uz), KEPT — read whole every hour
(docs/kaizen.md).

    GET https://safia-kaizen.uz/api/ims/v1/projects     header X-Api-Key: <key>

The answer is one snapshot: every project of the three kinds with the Kaizen
app's OWN verdicts (health, reasons, artifacts owed, days behind the plan), and
the iterations. Nothing is recomputed here. The platform TAKES the Production
Improvement Cycle alone (``KIND``, the operator, 2026-12-25): the copy is that
part of the answer as it came, in one row (``kaizen_app_copy``), and `snapshot`
cuts once more for a copy kept before the ruling. A failed read leaves the copy
standing and says why.

The key is stored SEALED in ``app_settings`` and shown to the card's admins
(the Tasker ruling, 2026-11-12); never logged. The address is FIXED and
redirects are not followed, because it decides where the key goes.
"""
from __future__ import annotations

import logging
import os
import re
import threading
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx
from sqlalchemy.orm import Session

from app.models import KaizenAppCopy
from app.services.tasker import clean_token, token_problem
from app.services.verifix import _get, _put

log = logging.getLogger(__name__)

HOST = "https://safia-kaizen.uz"
PATH = "/api/ims/v1/projects"
# A LOCAL Kaizen app (a developer's), honoured only for localhost with a port —
# the key can never be sent anywhere else by it. Production never sets it.
ENV_BASE = "KAIZEN_APP_BASE"
_LOCAL = re.compile(r"https?://(localhost|127\.0\.0\.1):\d{2,5}")

K_KEY = "kaizen_app_key"        # SEALED — web_auth.seal_password
SCHEDULE_MINUTE = 40
BOOT_DELAY_S = 100
STALE_AFTER = timedelta(minutes=70)

# The one kind of project the IMS shows; Kaizen and Retail Improvement stay in
# the Kaizen app.
KIND = "seasonal-production"

_STATUS = {401: "unauthorized", 403: "forbidden", 404: "not_found", 429: "rate_limited"}
_lock = threading.Lock()


class KaizenError(Exception):
    """A read that failed; ``args[0]`` is the code the card words."""


def endpoint() -> str:
    local = (os.environ.get(ENV_BASE) or "").strip().rstrip("/")
    return (local if _LOCAL.fullmatch(local) else HOST) + PATH


def _key(db: Session) -> Optional[str]:
    """The key, None when none is stored. KaizenError when it no longer opens."""
    from app.web_auth import open_password

    sealed = _get(db, K_KEY)
    if not sealed:
        return None
    key = open_password(sealed)
    if key is None:
        raise KaizenError("key_unreadable")
    return key


def save_key(db: Session, key: str) -> int:
    """Store the pasted key, or clear it with an empty one. Returns its length;
    ValueError names a character that cannot go in a header."""
    from app.web_auth import seal_password

    key = clean_token(key)
    problem = token_problem(key) if key else None
    if problem:
        raise ValueError(problem.replace("token", "key"))
    _put(db, K_KEY, seal_password(key) if key else None)
    db.commit()
    return len(key)


def fetch(key: str) -> dict[str, Any]:
    try:
        with httpx.Client(timeout=httpx.Timeout(60.0, connect=10.0), follow_redirects=False) as c:
            res = c.get(endpoint(), headers={"X-Api-Key": key, "Accept": "application/json"})
    except httpx.TimeoutException:
        raise KaizenError("timeout")
    except httpx.HTTPError:
        raise KaizenError("network")
    try:
        body = res.json()
    except ValueError:
        body = None
    if res.status_code == 503 and isinstance(body, dict) and body.get("code") == "off":
        raise KaizenError("off")        # no key is set on the Kaizen server
    if res.status_code != 200:
        raise KaizenError(_STATUS.get(res.status_code)
                          or ("redirect" if res.status_code < 400 else "unavailable"))
    if not (isinstance(body, dict) and isinstance(body.get("iterations"), list)
            and isinstance(body.get("projects"), list)
            and all(isinstance(p, dict) and {"id", "type", "status", "health"} <= p.keys()
                    for p in body["projects"])):
        raise KaizenError("shape")
    return body


def _row(db: Session) -> KaizenAppCopy:
    row = db.get(KaizenAppCopy, 1)
    if row is None:
        row = KaizenAppCopy(id=1)
        db.add(row)
    return row


def read(db: Session) -> Optional[str]:
    """Read the Kaizen app now and replace the copy. Returns the failure's code,
    None when it went well; the last good copy stays after a failure."""
    if not _lock.acquire(blocking=False):
        return "busy"
    try:
        error, body = None, None
        try:
            key = _key(db)
            if key is None:
                raise KaizenError("no_key")
            body = fetch(key)
            projects, iterations = production(body)
            body = {**body, "projects": projects, "iterations": iterations}
        except KaizenError as e:
            error = e.args[0]
        row = _row(db)
        row.tried_at, row.error = datetime.now(timezone.utc), error
        if body is not None:
            row.payload, row.read_at = body, row.tried_at
        db.commit()
        log.info("kaizen app: read — %s", error or f"{len(body['projects'])} projects")
        return error
    finally:
        _lock.release()


def state(db: Session) -> dict:
    """The connection as its card and the page state it — no project in it."""
    row = db.get(KaizenAppCopy, 1)
    iso = lambda d: d.isoformat() if d else None  # noqa: E731
    return {"configured": bool(_get(db, K_KEY)),
            "tried_at": iso(row and row.tried_at), "error": row.error if row else None,
            "read_at": iso(row and row.read_at)}


def production(body: dict) -> tuple[list, list]:
    """`KIND`'s projects of an answer, and the iterations they sit in."""
    projects = [p for p in body.get("projects", []) if p.get("type") == KIND]
    used = {p.get("iteration_id") for p in projects}
    return projects, [i for i in body.get("iterations", []) if i.get("id") in used]


def snapshot(db: Session) -> dict:
    """The kept copy, cut to `KIND`: what `/api/kaizen/projects` serves."""
    row = db.get(KaizenAppCopy, 1)
    body = (row.payload if row else None) or {}
    projects, iterations = production(body)
    return {**state(db), "today": body.get("today"), "projects": projects, "iterations": iterations}


# ── the clock ─────────────────────────────────────────────────────────────────

def _job(only_if_stale: bool = False) -> None:
    from app.database import SessionLocal

    with SessionLocal() as db:
        if not _get(db, K_KEY):
            return
        row = db.get(KaizenAppCopy, 1)
        if only_if_stale and row and row.read_at and datetime.now(timezone.utc) - row.read_at < STALE_AFTER:
            return
        read(db)


def _boot() -> None:
    _job(only_if_stale=True)


def register_jobs() -> None:
    """Every hour at :40 Tashkent, and after a boot when the copy is older than
    70 minutes. Mirrored in passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler, schedule_at
        get_scheduler().add_job(
            _job, trigger=CronTrigger(minute=SCHEDULE_MINUTE, timezone=SCHEDULER_TZ),
            id="kaizen-app-read", replace_existing=True)
        schedule_at("kaizen-app-boot", datetime.now(timezone.utc) + timedelta(seconds=BOOT_DELAY_S), _boot)
    except Exception:  # noqa: BLE001
        log.exception("kaizen app: could not register the jobs")
