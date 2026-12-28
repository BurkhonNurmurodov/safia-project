"""The Hub sync's sending half: the outbox delivered to the Hub (contract,
«Delivery», «Errors», «Files and photos»; docs/hub-sync.md, phase 3).

- A task's items go ONE AT A TIME, oldest first; a waiting item holds up only
  its own task. A `task.created` that failed holds its task until an admin
  retries it; any other failed item lets the task's next one go.
- Delivered = the Hub's `200` with the contract's body. Anything that is not
  the contract's own error JSON (an HTML 404, a proxy's page, a 3xx, a timeout)
  is TRANSIENT and retried on the ladder: 30 s, 1, 2, 5, 15, 30 min, then
  hourly — failed after 72 hours, and the admins told.
- `404 task_unknown`: the task is sent again (`task.created`, its comments, our
  own files), then the waiting item. `410 task_deleted`: the task's items are
  dropped and it is shown as deleted in the Hub — never deleted here.
- Woken after every local change (`kick`) and every 30 s by the scheduler.
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy.exc import IntegrityError

from app.database import SessionLocal
from app.models import HubComment, HubFile, HubOutbox, HubTask
from app.services import hub_engine
from app.services import hub_rules as rules
from app.services import hub_sync
from app.services.verifix import _get, _put

log = logging.getLogger(__name__)

LADDER = (30, 60, 120, 300, 900, 1800)        # then hourly
HOURLY = 3600
GIVE_UP = timedelta(hours=72)
EVENT_TIMEOUT_S = 12.0                        # the Hub answers within 10 s
FILE_TIMEOUT_S = 95.0                         # … within 90 s for a file
GAP_S = 0.11                                  # ≤ 10 requests a second
ROUNDS = 200
K_STATE = "hub_send_state"                    # JSON: alert streaks, the last send

_lock = threading.Lock()


def kick() -> None:
    """Send what is due, now, on a thread — a no-op while a run is going."""
    if not _lock.locked():
        threading.Thread(target=send_due, name="hub-send", daemon=True).start()


def wait_for(attempts: int) -> int:
    return LADDER[attempts - 1] if 1 <= attempts <= len(LADDER) else HOURLY


def _state(db) -> dict:
    try:
        return json.loads(_get(db, K_STATE) or "{}")
    except ValueError:
        return {}


def _set_state(db, **kw) -> dict:
    st = {**_state(db), **kw}
    _put(db, K_STATE, json.dumps(st))
    return st


def _conn(db) -> tuple[str | None, str | None]:
    try:
        base = hub_sync.norm_base(_get(db, hub_sync.K_BASE))
    except ValueError:
        base = None
    _, key = hub_sync._open(db, hub_sync.K_KEY_OUT)
    return base, key


def takes_country(db) -> bool:
    """Is the Hub on change 5.1? Its event answers carry `number` from then on.
    Before it, a `country` could be refused — and a refused `task.created` blocks its task."""
    return bool(_state(db).get("takes_country"))


def _heads(db, now: datetime) -> list[int]:
    """The oldest pending item of each task that may go now."""
    heads = (db.query(HubOutbox.id, HubOutbox.task_id, HubOutbox.next_at)
             .filter(HubOutbox.state == "pending")
             .order_by(HubOutbox.task_id, HubOutbox.id).distinct(HubOutbox.task_id).all())
    if not heads:
        return []
    blocked = {t for (t,) in db.query(HubOutbox.task_id).filter(
        HubOutbox.state == "failed", HubOutbox.kind == "event",
        HubOutbox.event["type"].astext == "task.created")}
    return [i for i, t, at in heads if at <= now and t not in blocked]


def send_due() -> dict:
    """Deliver every item that is due, task by task. One run at a time."""
    if not _lock.acquire(blocking=False):
        return {"busy": True}
    try:
        with SessionLocal() as db:
            base, key = _conn(db)
        if not base or not key:
            return {"configured": False}
        sent = 0
        with httpx.Client(follow_redirects=False) as client:
            for _ in range(ROUNDS):
                with SessionLocal() as db:
                    heads = _heads(db, datetime.now(timezone.utc))
                moved = False
                for oid in heads:
                    out = _send_one(client, base, key, oid)
                    moved |= out in ("sent", "replayed", "failed", "dropped")
                    sent += out == "sent"
                    if out == "stop":
                        return {"sent": sent, "stopped": True}
                if not moved:
                    break
        return {"sent": sent}
    except Exception:                                     # noqa: BLE001
        log.exception("[HUB] sender crashed")
        return {"crash": True}
    finally:
        _lock.release()


# ── one call ──────────────────────────────────────────────────────────────────

def _post(client: httpx.Client, base: str, key: str, kind: str, ev: dict, ids: dict,
          path: str | None) -> tuple[int | None, object, float | None, str]:
    """(status, JSON body or None, Retry-After, a note). status None = no answer."""
    time.sleep(GAP_S)
    headers = {"Authorization": f"Bearer {key}"}
    try:
        if kind == "upload":
            meta = ev["data"]["meta"]
            if not path or not os.path.exists(path):
                return None, None, None, "file_missing"
            with open(path, "rb") as fh:
                r = client.post(f"{base}/files", headers=headers, timeout=FILE_TIMEOUT_S,
                                data={"task": json.dumps(ids), "meta": json.dumps(meta, ensure_ascii=False)},
                                files={"file": (meta["name"], fh, meta["mimeType"])})
        else:
            body = {**ev, "task": ids}
            if ev.get("type") == "task.created":
                body["data"] = {"task": {**ev["data"]["task"], "ids": ids}}
            r = client.post(f"{base}/events", headers=headers, json=body, timeout=EVENT_TIMEOUT_S)
    except httpx.TimeoutException:
        return None, None, None, "timeout"
    except httpx.HTTPError as exc:
        return None, None, None, type(exc).__name__
    try:
        parsed = r.json()
    except ValueError:
        parsed = None
    try:
        retry_after = float(r.headers.get("retry-after") or 0) or None
    except ValueError:
        retry_after = None
    return r.status_code, parsed, retry_after, ""


def _code(body) -> tuple[str | None, str]:
    """The contract's error code and message — None when the body is not one."""
    err = body.get("error") if isinstance(body, dict) else None
    if isinstance(err, dict) and isinstance(err.get("code"), str):
        return err["code"], str(err.get("message") or "")[:250]
    return None, ""


def _send_one(client, base, key, oid: int) -> str:
    with SessionLocal() as db:
        o = db.get(HubOutbox, oid)
        if o is None or o.state != "pending":
            return "skip"
        row = db.get(HubTask, o.task_id)
        ids = {"hub": (row.hub_id if row else None) or o.hub_id, "partner": o.partner_id}
        kind, ev, path = o.kind, dict(o.event), o.file_path
    status, body, retry_after, note = _post(client, base, key, kind, ev, ids, path)
    code, msg = _code(body)

    if status == 200 and _delivered(kind, body):
        return _sent(oid, kind, body)
    if note == "file_missing":
        return _fail(oid, None, "file_missing", "the file's bytes are gone")
    if status in (400, 413) and code in ("invalid_event", "too_large"):
        return _fail(oid, status, code, msg)
    if status == 404 and code == "file_not_found":
        return _fail(oid, status, code, msg)
    if status == 404 and code == "task_unknown" and ev.get("type") != "task.created":
        return _replay(client, base, key, oid)
    if status == 410 and code == "task_deleted":
        return _drop_task(oid, msg)
    if status == 401:
        _unauthorized()
        _retry(oid, status, code or "unauthorized", msg)
        return "stop"
    if status == 429:
        return _retry(oid, status, "rate_limited", msg, after=retry_after or 30)
    # 5xx, a timeout, an HTML page, a 3xx, a 200 without the contract's body: transient.
    return _retry(oid, status, code or note or (f"http_{status}" if status else "no_answer"), msg)


def _delivered(kind: str, body) -> bool:
    if not isinstance(body, dict):
        return False
    if kind == "upload":
        try:
            rules.clean_file(body)
            return True
        except rules.Invalid:
            return False
    return isinstance(body.get("localId"), str) and bool(body["localId"])


def _learn_hub_id(db, task_id: int, hub_id: str, force: bool = False) -> None:
    """The Hub's id for our task, from a 200's `localId`; `force` after the task
    was sent again (the old id named nothing in the Hub)."""
    row = db.get(HubTask, task_id)
    if row is not None and (force or not row.hub_id) and row.hub_id != hub_id:
        try:
            with db.begin_nested():
                row.hub_id = hub_id
        except IntegrityError:
            log.warning("[HUB] the Hub's id %s is already another task's", hub_id)
    q = db.query(HubOutbox).filter(HubOutbox.task_id == task_id)
    if not force:
        q = q.filter(HubOutbox.hub_id.is_(None))
    q.update({HubOutbox.hub_id: hub_id}, synchronize_session=False)


def _sent(oid: int, kind: str, body: dict) -> str:
    now = datetime.now(timezone.utc)
    learnt = {}
    with SessionLocal() as db:
        o = db.get(HubOutbox, oid)
        o.state, o.sent_at, o.last_status, o.last_error = "sent", now, 200, None
        if kind == "upload":
            meta = rules.clean_file(body)
            if db.get(HubTask, o.task_id) is not None and db.get(HubFile, meta["id"]) is None:
                db.add(HubFile(id=meta["id"], task_id=o.task_id, meta=meta, local_path=o.file_path))
        else:
            _learn_hub_id(db, o.task_id, body["localId"])
            hub_engine.learn_number(db.get(HubTask, o.task_id), body.get("number"))
            if body.get("number"):
                learnt = {"takes_country": True}
        _set_state(db, unauthorized_alerted=False, last_ok=rules.wire(now), **learnt)
        db.commit()
    return "sent"


def _retry(oid: int, status, code: str, msg: str, after: float | None = None) -> str:
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        o = db.get(HubOutbox, oid)
        o.attempts += 1
        o.last_status, o.last_error = status, f"{code} {msg}".strip()[:300]
        if now - o.created_at >= GIVE_UP:
            o.state = "failed"
            db.commit()
            _tell_failed(oid, "72h")
            return "failed"
        o.next_at = now + timedelta(seconds=after if after is not None else wait_for(o.attempts))
        db.commit()
    return "retry"


def _fail(oid: int, status, code: str, msg: str) -> str:
    with SessionLocal() as db:
        o = db.get(HubOutbox, oid)
        o.state, o.last_status, o.last_error = "failed", status, f"{code} {msg}".strip()[:300]
        o.attempts += 1
        db.commit()
    _tell_failed(oid, code)
    return "failed"


def _drop_task(oid: int, msg: str) -> str:
    """A 410: nothing more is sent for this task, and it is shown as deleted in
    the Hub. Archived only by a `task.deleted` event or our pull."""
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        o = db.get(HubOutbox, oid)
        task_id = o.task_id
        o.last_status, o.last_error = 410, f"task_deleted {msg}".strip()[:300]
        db.query(HubOutbox).filter(HubOutbox.task_id == task_id, HubOutbox.state == "pending").update(
            {HubOutbox.state: "dropped"}, synchronize_session=False)
        row = db.get(HubTask, task_id)
        label = _label(row, o)
        if row is not None and row.hub_refused_at is None:
            row.hub_refused_at = now
        db.commit()
    hub_engine.tell_admins(f"⚠️ <b>Hub</b>: {label} Hubda o'chirilgan — bu vazifa endi yuborilmaydi.")
    return "dropped"


def _replay(client, base, key, oid: int) -> str:
    """`404 task_unknown`: send the task again — `task.created`, its comments
    oldest first, our own files — then let the waiting item go."""
    with SessionLocal() as db:
        o = db.get(HubOutbox, oid)
        task_id = o.task_id
        row = db.get(HubTask, task_id)
        if row is None or row.deleted_in:
            row = None
        else:
            task = hub_engine.full_task(db, row)
            task.update(comments=[], files=[])
            comments = task_comments(db, row.id)
            files = [(f.meta, f.local_path) for f in db.query(HubFile).filter(
                HubFile.task_id == row.id, HubFile.removed_at.is_(None), HubFile.local_path.isnot(None))]
            partner = str(row.id)
    if row is None:
        return _fail(oid, 404, "task_unknown", "the Hub lacks the task and the IMS no longer has it")
    now = rules.wire(datetime.now(timezone.utc))
    ids = {"hub": None, "partner": partner}
    steps = [("event", {"eventId": str(uuid.uuid4()), "type": "task.created", "origin": "partner",
                        "occurredAt": now, "actor": {"name": "IMS", "title": ""}, "data": {"task": task}}, None)]
    steps += [("event", {"eventId": str(uuid.uuid4()), "type": "comment.added", "origin": "partner",
                         "occurredAt": now, "actor": {"name": c["author"]["name"], "title": ""},
                         "data": {"comment": c}}, None) for c in comments]
    steps += [("upload", {"data": {"meta": {k: v for k, v in meta.items() if k != "url"}}}, path)
              for meta, path in files if os.path.exists(path)]
    for i, (kind, ev, path) in enumerate(steps):
        status, body, _, note = _post(client, base, key, kind, ev, ids, path)
        code, msg = _code(body)
        if status == 200 and _delivered(kind, body):
            if i == 0:
                ids["hub"] = body["localId"]
                with SessionLocal() as db:
                    _learn_hub_id(db, task_id, body["localId"], force=True)
                    hub_engine.learn_number(db.get(HubTask, task_id), body.get("number"))
                    db.commit()
            continue
        if status in (400, 413) and code in ("invalid_event", "too_large"):
            return _fail(oid, status, code, f"resending the task: {msg}")
        if status == 410 and code == "task_deleted":
            return _drop_task(oid, msg)
        return _retry(oid, status, code or note or f"http_{status}", "while resending the task")
    with SessionLocal() as db:                    # the waiting item goes next, at once
        o = db.get(HubOutbox, oid)
        o.attempts += 1
        o.next_at = datetime.now(timezone.utc)
        o.last_status, o.last_error = 404, "task_unknown — the task was sent again"
        db.commit()
    return "replayed"


def task_comments(db, task_id: int) -> list[dict]:
    return hub_engine._by_at([{"id": c.id, "author": hub_engine.author_out(c.author), "text": c.text, "at": c.at}
                              for c in db.query(HubComment).filter(HubComment.task_id == task_id,
                                                                   HubComment.deleted_at.is_(None))])


# ── admins ────────────────────────────────────────────────────────────────────

def _label(row, o) -> str:
    if row is not None:
        return f"«{row.number or row.id} · {(row.fields.get('title') or '')[:60]}»"
    return f"«IMS-{o.partner_id}»"


def _tell_failed(oid: int, why: str) -> None:
    with SessionLocal() as db:
        o = db.get(HubOutbox, oid)
        row = db.get(HubTask, o.task_id)
        what = (o.event or {}).get("type") if o.kind == "event" else "file upload"
        text = (f"⚠️ <b>Hub</b> {_label(row, o)} — o'zgarish yetkazilmadi "
                f"(<code>{what}</code>, {o.last_error or why}). «Hub» sahifasida qayta yuborish mumkin.")
    hub_engine.tell_admins(text)


def _unauthorized() -> None:
    """Hub refused key B: admins hear once, until a delivery succeeds again."""
    with SessionLocal() as db:
        if _state(db).get("unauthorized_alerted"):
            return
        _set_state(db, unauthorized_alerted=True)
        db.commit()
    hub_engine.tell_admins("⚠️ <b>Hub</b> kalit B ni qabul qilmadi — IMS o'zgarishlari yuborilmayapti.")


def retry(db, oid: int) -> bool:
    """The admin's retry button: a failed item goes again from the start."""
    o = db.get(HubOutbox, oid)
    if o is None or o.state != "failed":
        return False
    o.state, o.attempts, o.last_error = "pending", 0, None
    o.next_at, o.created_at = datetime.now(timezone.utc), datetime.now(timezone.utc)
    return True


def status(db) -> dict:
    """The card's view: what waits, what failed (with a retry button)."""
    from sqlalchemy import func
    counts = dict(db.query(HubOutbox.state, func.count(HubOutbox.id)).group_by(HubOutbox.state).all())
    oldest = db.query(func.min(HubOutbox.created_at)).filter(HubOutbox.state == "pending").scalar()
    failed = []
    for o in db.query(HubOutbox).filter(HubOutbox.state == "failed").order_by(HubOutbox.id.desc()).limit(50):
        row = db.get(HubTask, o.task_id)
        failed.append({"id": o.id, "task_id": o.task_id if row else None, "number": row.number if row else None,
                       "title": (row.fields.get("title") if row else None),
                       "what": (o.event or {}).get("type") if o.kind == "event" else "file.upload",
                       "status": o.last_status, "error": o.last_error,
                       "at": o.created_at.isoformat() if o.created_at else None})
    st = _state(db)
    return {"pending": counts.get("pending", 0), "failed_count": counts.get("failed", 0),
            "sent": counts.get("sent", 0), "oldest_pending": oldest.isoformat() if oldest else None,
            "last_ok": st.get("last_ok"), "unauthorized": bool(st.get("unauthorized_alerted")),
            "failed": failed}


def _scheduled() -> None:
    with SessionLocal() as db:
        due = db.query(HubOutbox.id).filter(HubOutbox.state == "pending",
                                            HubOutbox.next_at <= datetime.now(timezone.utc)).first()
    if due:
        send_due()
