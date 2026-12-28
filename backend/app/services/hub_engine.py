"""The Hub sync engine — the receiving half (docs/hub-sync.md; contract:
docs/plan-hub-sync-contract.md).

- `receive` — one `POST /events`: deduplicated by `eventId`, the task found
  by our id or the Hub's (row-locked), applied by `hub_rules`, answered `200`
  only once saved. Nothing applied here goes into the outbox (no echo).
- `list_page` / `full_task` — what the Hub's nightly pull reads from us.
- `pull` — ours at 03:00 Tashkent and on the card's button: pages through
  the Hub's `GET /tasks` and repairs OUR copy only.

The sending half (the outbox sender) comes with the tasks page: until a
person can change a task here, the IMS has nothing of its own to send.
"""
from __future__ import annotations

import base64
import json
import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import httpx
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.database import SessionLocal
from app.models import (HubComment, HubDecision, HubFile, HubHistory, HubMarker,
                        HubSeenEvent, HubTask)
from app.services import hub_rules as rules
from app.services import hub_sync
from app.services.verifix import _get, _put

log = logging.getLogger(__name__)

K_LAST_PULL = "hub_last_pull"          # JSON: the last pull's report
SEEN_DAYS = 30                         # an eventId is remembered at least this long
PAGE = 200
PULL_TIMEOUT_S = 30.0
PULL_GAP_S = 0.11                      # ≤ 10 requests a second (contract, «Errors»)
SHOWN_ERRORS = 20


def _err(code: str, message: str) -> dict:
    return {"error": {"code": code, "message": message}}


# ── finding a task ────────────────────────────────────────────────────────────

def _our_id(raw) -> int | None:
    return int(raw) if isinstance(raw, str) and raw.isascii() and raw.isdigit() and len(raw) < 10 else None


def find(db: Session, ids: dict, lock: bool = True) -> tuple[HubTask | None, str | None]:
    """(row, gone): our row by our id, else by the Hub's; `gone` is "deleted"
    (deleted in the Hub, archived here) or "marker" (deleted here)."""
    q = db.query(HubTask)
    if lock:
        q = q.with_for_update()
    row = None
    pid = _our_id(ids.get("partner"))
    if pid is not None:
        row = q.filter(HubTask.id == pid).first()
    if row is None and ids.get("hub"):
        row = q.filter(HubTask.hub_id == ids["hub"]).first()
    if row is not None:
        if not row.hub_id and ids.get("hub"):
            row.hub_id = ids["hub"]                      # learn the Hub's id
        return row, ("deleted" if row.deleted_in else None)
    conds = []
    if ids.get("partner"):
        conds.append(HubMarker.partner_id == ids["partner"])
    if ids.get("hub"):
        conds.append(HubMarker.hub_id == ids["hub"])
    marker = db.query(HubMarker.id).filter(or_(*conds)).first() if conds else None
    return None, ("marker" if marker else None)


def _known(db: Session, task_id: int) -> dict:
    files = db.query(HubFile.id, HubFile.removed_at).filter(HubFile.task_id == task_id).all()
    return {
        "comments": {r[0] for r in db.query(HubComment.id).filter(HubComment.task_id == task_id)},
        "files": {f for f, gone in files if gone is None},
        "removed": {f for f, gone in files if gone is not None},
        "decisions": {r[0] for r in db.query(HubDecision.id).filter(HubDecision.task_id == task_id)},
    }


def _save(db: Session, row: HubTask, fields: dict, fat: dict, delta: rules.Delta, now: datetime) -> None:
    row.fields, row.fat = fields, fat
    flag_modified(row, "fields")
    flag_modified(row, "fat")
    for c in delta.comments:
        db.add(HubComment(id=c["id"], task_id=row.id, author=c["author"], text=c["text"], at=c["at"]))
    for f in delta.files:
        db.add(HubFile(id=f["id"], task_id=row.id, meta=f))
    for d in delta.decisions:
        db.add(HubDecision(id=d["id"], task_id=row.id, data=d))
    for fid in delta.removed:
        f = db.get(HubFile, fid)
        if f is None:
            # Never seen here: kept as removed, so it is never added later.
            db.add(HubFile(id=fid, task_id=row.id, meta={"id": fid}, removed_at=now))
        elif f.removed_at is None:
            f.removed_at = now
            # shortcut: our own copies of files come with the sending half; then delete f.local_path here.


def learn_number(row: HubTask | None, number) -> None:
    """The Hub's own number of a task made HERE (change 5.1); `number` stays ours."""
    if row is not None and row.origin == "partner" and isinstance(number, str) and 0 < len(number) <= 100:
        row.hub_number = number


def _new_task(db: Session, task: dict, ids: dict, origin: str, now: datetime, strict: bool,
              removed_ids=()):
    """A task the Hub has and we do not: (row, delta). Invalid on a breach of
    what a new task needs (kind, createdAt, title)."""
    kind = task.get("kind")
    if kind not in ("task", "haccp"):
        raise rules.Invalid("task.kind: task or haccp expected")
    created = rules.check_time(task.get("createdAt"), "task.createdAt", now)
    number = task.get("number")
    if number is not None and (not isinstance(number, str) or len(number) > 100):
        raise rules.Invalid("task.number: up to 100 characters expected")
    fields, fat = {}, {}
    delta = rules.merge_full(fields, fat, task, {"comments": set(), "files": set(), "removed": set(),
                                                 "decisions": set()}, now, strict=strict,
                            removed_ids=removed_ids)
    row = HubTask(hub_id=ids.get("hub"), number=number, kind=kind, origin=origin,
                  created_wire=created, fields=rules.with_defaults(fields, kind), fat=fat)
    db.add(row)
    db.flush()
    return row, delta


# ── POST /events ──────────────────────────────────────────────────────────────

def receive(body) -> tuple[int, dict]:
    """One event, answered as (HTTP status, body). `200` only once saved."""
    now = datetime.now(timezone.utc)
    try:
        ev = rules.check_envelope(body, now)
        data = rules.check_event(ev)
    except rules.Invalid as exc:
        return 400, _err("invalid_event", str(exc))
    for attempt in (1, 2):
        db = SessionLocal()
        try:
            out = _receive(db, ev, data, now)
            db.commit() if out[0] == 200 else db.rollback()
            return out
        except rules.Invalid as exc:
            db.rollback()
            return 400, _err("invalid_event", str(exc))
        except IntegrityError:
            # The same event, or the same new task, saved by a parallel call:
            # the second pass finds it.
            db.rollback()
            if attempt == 2:
                raise
        finally:
            db.close()


def _receive(db: Session, ev: dict, data: dict, now: datetime) -> tuple[int, dict]:
    seen = db.get(HubSeenEvent, ev["eventId"])
    if seen is not None:
        return 200, {"ok": True, "localId": seen.local_id, "duplicate": True}
    t = ev["type"]
    row, gone = find(db, ev["task"])
    if gone:
        return 410, _err("task_deleted", "This task was deleted in the IMS." if gone == "marker"
                         else "This task was deleted in the Hub and is archived in the IMS.")
    if t == "task.created":
        task = data["task"]
        if row is None:
            ids = {"hub": ev["task"].get("hub") or (task.get("ids") or {}).get("hub")}
            row, delta = _new_task(db, task, ids, ev["origin"], now, strict=True)
            fields, fat = row.fields, row.fat
        else:
            fields, fat = dict(row.fields), dict(row.fat)
            delta = rules.merge_full(fields, fat, task, _known(db, row.id), now, strict=True)
    elif row is None:
        return 404, _err("task_unknown", "The IMS does not have this task.")
    elif t == "task.deleted":
        fields, fat, delta = dict(row.fields), dict(row.fat), rules.Delta()
        fields["archived"] = True
        row.deleted_in, row.deleted_at = "hub", now
    else:
        fields, fat = dict(row.fields), dict(row.fat)
        delta = rules.apply_event(fields, fat, ev, data, _known(db, row.id))
    _save(db, row, fields, fat, delta, now)
    db.add(HubHistory(task_id=row.id, event_id=ev["eventId"], type=t, origin=ev["origin"],
                      actor=ev.get("actor"), at=ev["occurredAt"], data=_history(t, data)))
    db.add(HubSeenEvent(event_id=ev["eventId"], local_id=str(row.id)))
    db.flush()
    return 200, {"ok": True, "localId": str(row.id), "duplicate": False}


def _history(t: str, data: dict) -> dict:
    """What the history keeps of an event — never a whole task or a long text."""
    if t == "task.created":
        return {}
    if t == "task.updated":
        return {"keys": sorted(data["changes"])}
    if t == "task.status_changed":
        return {k: v for k, v in data.items() if k in ("status", "decision", "note", "haccpDecision", "haccpRound")
                and v not in (None, "")}
    if t == "comment.added":
        return {"commentId": data["comment"]["id"]}
    if t == "file.added":
        return {"fileId": data["file"]["id"], "name": data["file"]["name"]}
    return {k: v for k, v in data.items() if v not in (None, "")}


# ── what the Hub reads from us ────────────────────────────────────────────────

def author_out(a) -> dict:
    """A comment's author as the contract carries it — `{name}` only; the
    IMS keeps its writer's profile key beside it (`key`) for `is_own`."""
    return {"name": (a or {}).get("name") or "—"}


def _later(*times) -> str | None:
    best = None
    for raw in times:
        t = rules.parse_time(raw)
        if t is not None and (best is None or t > best[0]):
            best = (t, raw)
    return best[1] if best else None


def _by_at(items: list[dict]) -> list[dict]:
    return sorted(items, key=lambda x: rules.parse_time(x.get("at")) or datetime.min.replace(tzinfo=timezone.utc))


def full_task(db: Session, row: HubTask) -> dict:
    f = rules.with_defaults(row.fields, row.kind)
    comments = _by_at([{"id": c.id, "author": author_out(c.author), "text": c.text, "at": c.at}
                       for c in db.query(HubComment).filter(HubComment.task_id == row.id,
                                                            HubComment.deleted_at.is_(None))])
    files = _by_at([x.meta for x in db.query(HubFile).filter(HubFile.task_id == row.id,
                                                             HubFile.removed_at.is_(None))])
    decisions = _by_at([d.data for d in db.query(HubDecision).filter(HubDecision.task_id == row.id)])
    task = {"ids": {"hub": row.hub_id, "partner": str(row.id)}, "number": row.number or "", "kind": row.kind}
    for k in ("title", "description", "department", "owner", "coowners", "reviewer", "due", "priority",
              "standard", "recurrence", "help", "status", "decision", "archived", "recurrenceOf"):
        task[k] = f.get(k)
    if "country" in f:
        task["country"] = f["country"]
    if row.kind == "haccp":
        task["haccp"] = {k: f.get(f"haccp.{k}") for k in rules.HACCP_KEYS + ("round",)}
        task["haccp"]["decisions"] = decisions
    task["comments"] = comments
    task["files"] = files
    task["createdAt"] = row.created_wire
    task["updatedAt"] = _later(row.created_wire, *row.fat.values(),
                               *(x["at"] for x in comments + files + decisions))
    task["fieldUpdatedAt"] = dict(row.fat)
    return task


def _summaries(db: Session, rows: list[HubTask]) -> list[dict]:
    ids = [r.id for r in rows if not r.deleted_in]
    kids: dict[int, dict] = {i: {"c": [], "f": [], "r": [], "d": []} for i in ids}
    if ids:
        for tid, cid in db.query(HubComment.task_id, HubComment.id).filter(HubComment.task_id.in_(ids)):
            kids[tid]["c"].append(cid)
        for tid, fid, gone in db.query(HubFile.task_id, HubFile.id, HubFile.removed_at).filter(
                HubFile.task_id.in_(ids)):
            kids[tid]["r" if gone else "f"].append(fid)
        for tid, did in db.query(HubDecision.task_id, HubDecision.id).filter(HubDecision.task_id.in_(ids)):
            kids[tid]["d"].append(did)
    out = []
    for r in rows:
        ids_ = {"hub": r.hub_id, "partner": str(r.id)}
        if r.deleted_in:
            out.append({"ids": ids_, "deleted": True, "deletedAt": rules.wire(r.deleted_at)})
            continue
        k = kids[r.id]
        out.append({"ids": ids_, "deleted": False, "archived": bool(r.fields.get("archived")),
                    "status": r.fields.get("status"),
                    "haccpRound": r.fields.get("haccp.round") if r.kind == "haccp" else None,
                    "fieldUpdatedAt": dict(r.fat), "commentIds": sorted(k["c"]),
                    "fileIds": sorted(k["f"]), "removedFileIds": sorted(k["r"]),
                    "decisionIds": sorted(k["d"])})
    return out


def _cursor(phase: str, after: int) -> str:
    return base64.urlsafe_b64encode(f"{phase}:{after}".encode()).decode().rstrip("=")


def _uncursor(raw: str | None) -> tuple[str, int]:
    if not raw:
        return "t", 0
    try:
        phase, after = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)).decode().split(":")
        if phase in ("t", "m"):
            return phase, int(after)
    except (ValueError, UnicodeDecodeError):
        pass
    raise ValueError("cursor")


def list_page(db: Session, cursor: str | None, limit: int) -> dict:
    """`GET /tasks`: every task, archived and Hub-deleted ones included, then
    every deletion marker. ValueError on a cursor we never gave."""
    phase, after = _uncursor(cursor)
    limit = max(1, min(limit, PAGE))
    out, nxt = [], None
    if phase == "t":
        rows = db.query(HubTask).filter(HubTask.id > after).order_by(HubTask.id).limit(limit).all()
        out = _summaries(db, rows)
        if len(rows) == limit:
            return {"tasks": out, "nextCursor": _cursor("t", rows[-1].id)}
        phase, after = "m", 0
    room = limit - len(out)
    marks = db.query(HubMarker).filter(HubMarker.id > after).order_by(HubMarker.id).limit(room).all()
    out += [{"ids": {"hub": m.hub_id, "partner": m.partner_id}, "deleted": True,
             "deletedAt": rules.wire(m.deleted_at)} for m in marks]
    if len(marks) == room:
        nxt = _cursor("m", marks[-1].id)
    return {"tasks": out, "nextCursor": nxt}


def get_one(db: Session, task_id: str, side: str) -> tuple[int, dict]:
    """`GET /tasks/{id}?side=hub|partner`."""
    ids = {"hub": task_id} if side == "hub" else {"partner": task_id}
    row, gone = find(db, ids, lock=False)
    if gone:
        return 410, _err("task_deleted", "This task was deleted.")
    if row is None:
        return 404, _err("task_unknown", "The IMS does not have this task.")
    return 200, full_task(db, row)


def counts(db: Session) -> dict:
    """The card's line: tasks held, those deleted in the Hub, our markers."""
    held, gone = db.query(func.count(HubTask.id), func.count(HubTask.deleted_in)).one()
    return {"held": held, "deleted_in_hub": gone, "markers": db.query(func.count(HubMarker.id)).scalar()}


# ── the nightly pull ──────────────────────────────────────────────────────────

_pull_lock = threading.Lock()


def pull_running() -> bool:
    return _pull_lock.locked()


def last_pull(db: Session) -> dict | None:
    raw = _get(db, K_LAST_PULL)
    try:
        return json.loads(raw) if raw else None
    except ValueError:
        return None


def _differs(row: HubTask, summary: dict, mine: dict) -> bool:
    """Does the Hub's summary name anything our copy does not match?"""
    theirs = summary.get("fieldUpdatedAt") or {}
    if not isinstance(theirs, dict):
        return True
    keys = set(theirs) | set(row.fat)
    if any(rules.parse_time(theirs.get(k)) != rules.parse_time(row.fat.get(k)) for k in keys):
        return True
    for k in ("commentIds", "fileIds", "removedFileIds", "decisionIds"):
        if set(summary.get(k) or []) != set(mine[k]):
            return True
    return row.kind == "haccp" and summary.get("haccpRound") != row.fields.get("haccp.round")


class _Abort(Exception):
    def __init__(self, code: str, detail: str = ""):
        super().__init__(code)
        self.code, self.detail = code, detail


def _call(client: httpx.Client, url: str, key: str) -> dict:
    """GET with key B; the JSON object back, or _Abort with what went wrong."""
    time.sleep(PULL_GAP_S)
    try:
        r = client.get(url, headers={"Authorization": f"Bearer {key}"})
    except httpx.TimeoutException:
        raise _Abort("timeout")
    except httpx.HTTPError as exc:
        raise _Abort("network", type(exc).__name__)
    if r.status_code != 200:
        try:
            msg = ((r.json() or {}).get("error") or {}).get("message") or ""
        except (ValueError, AttributeError):
            msg = ""
        raise _Abort({401: "unauthorized", 404: "not_found", 410: "task_deleted",
                      429: "rate_limited"}.get(r.status_code, "status"), f"{r.status_code} {msg}"[:200])
    try:
        body = r.json()
    except ValueError:
        raise _Abort("shape", "not JSON")
    if not isinstance(body, dict):
        raise _Abort("shape", "not a JSON object")
    return body


def _repair(summary: dict, fetch) -> str | None:
    """One TaskSummary of the Hub's, by the contract's table. Returns what was
    done ("created", "repaired", "archived") or None. `fetch(hub_id)` reads the
    full task — outside any transaction, so no connection waits on the Hub."""
    now = datetime.now(timezone.utc)
    try:
        ids = rules.clean_ids(summary.get("ids"), "ids")
    except rules.Invalid as exc:
        raise _Abort("shape", str(exc))
    with SessionLocal() as db:
        row, gone = find(db, ids, lock=False)
        if summary.get("deleted") is True:
            if row is None or gone:
                return None
            row = db.query(HubTask).filter(HubTask.id == row.id).with_for_update().one()
            fields = dict(row.fields)
            fields["archived"] = True
            row.fields, row.deleted_in, row.deleted_at = fields, "hub", now
            flag_modified(row, "fields")
            db.add(HubHistory(task_id=row.id, type="task.deleted", origin="pull", at=rules.wire(now), data={}))
            db.commit()
            return "archived"
        if gone or not ids.get("hub"):
            return None
        if row is not None and not _differs(row, summary, _mine(db, row.id)):
            db.commit()                                   # keeps a learnt hub id
            return None
    task = fetch(ids["hub"])
    with SessionLocal() as db:
        row, gone = find(db, ids)
        if gone:
            return None
        removed = [x for x in summary.get("removedFileIds") or [] if isinstance(x, str) and _uuidish(x)]
        if row is None:
            row, delta = _new_task(db, task, ids, "hub", now, strict=False, removed_ids=removed)
            fields, fat, done = row.fields, row.fat, "created"
        else:
            learn_number(row, task.get("number"))
            fields, fat = dict(row.fields), dict(row.fat)
            delta = rules.merge_full(fields, fat, task, _known(db, row.id), now, strict=False,
                                     removed_ids=removed)
            done = "repaired" if delta.changed else None
        if done:
            _save(db, row, fields, fat, delta, now)
            db.add(HubHistory(task_id=row.id, type="pull." + done, origin="pull", at=rules.wire(now),
                              data={"skipped": delta.skipped[:10]} if delta.skipped else {}))
        db.commit()
    if delta.skipped:
        log.warning("[HUB] pull skipped on %s: %s", ids["hub"], "; ".join(delta.skipped[:5]))
    return done


def _uuidish(x: str) -> bool:
    return len(x) == 36 and x.count("-") == 4


def _mine(db: Session, task_id: int) -> dict:
    k = _known(db, task_id)
    return {"commentIds": k["comments"], "fileIds": k["files"], "removedFileIds": k["removed"],
            "decisionIds": k["decisions"]}


def pull(by: str) -> dict:
    """Page through the Hub's tasks and repair our copy. One run at a time per
    process; returns the report (also kept for the card)."""
    if not _pull_lock.acquire(blocking=False):
        return {"busy": True}
    started = time.monotonic()
    rep = {"at": rules.wire(datetime.now(timezone.utc)), "by": by, "checked": 0, "created": 0,
           "repaired": 0, "archived": 0, "errors": [], "error_count": 0}
    try:
        with SessionLocal() as db:
            try:
                base = hub_sync.norm_base(_get(db, hub_sync.K_BASE))
            except ValueError:
                base = None
            out_set, key = hub_sync._open(db, hub_sync.K_KEY_OUT)
            before = last_pull(db) or {}
        if not base or not key:
            rep.update(ok=False, code="no_base" if not base else ("no_key" if not out_set else "unreadable"))
            return _finish(rep, started, before, alert=False)
        with httpx.Client(timeout=PULL_TIMEOUT_S, follow_redirects=False) as client:
            def fetch(hub_id: str) -> dict:
                return _call(client, f"{base}/tasks/{quote(hub_id, safe='')}?side=hub", key)

            cursor = None
            while True:
                url = f"{base}/tasks?limit={PAGE}" + (f"&cursor={quote(cursor, safe='')}" if cursor else "")
                page = _call(client, url, key)
                tasks = page.get("tasks")
                if not isinstance(tasks, list):
                    raise _Abort("shape", "tasks is not a list")
                for s in tasks:
                    rep["checked"] += 1
                    try:
                        done = _repair(s if isinstance(s, dict) else {}, fetch)
                    except _Abort as exc:
                        if exc.code in ("unauthorized", "rate_limited", "timeout", "network"):
                            raise                       # the Hub, not this task — stop
                        _note(rep, s, f"{exc.code} {exc.detail}".strip())
                        continue
                    except rules.Invalid as exc:
                        _note(rep, s, str(exc))
                        continue
                    except IntegrityError:
                        # An event saved the same task meanwhile: the next pull compares again.
                        _note(rep, s, "changed while read")
                        continue
                    if done:
                        rep[done] += 1
                cursor = page.get("nextCursor")
                if not cursor:
                    break
                if not isinstance(cursor, str):
                    raise _Abort("shape", "nextCursor is not a string")
        rep.update(ok=rep["error_count"] == 0, code="ok")
        with SessionLocal() as db:
            cut = datetime.now(timezone.utc) - timedelta(days=SEEN_DAYS + 1)
            db.query(HubSeenEvent).filter(HubSeenEvent.seen_at < cut).delete(synchronize_session=False)
            db.commit()
        return _finish(rep, started, before)
    except _Abort as exc:
        rep.update(ok=False, code=exc.code, message=exc.detail or None)
        return _finish(rep, started, before)
    except Exception:                                     # noqa: BLE001
        log.exception("[HUB] pull failed")
        rep.update(ok=False, code="crash")
        return _finish(rep, started, before)
    finally:
        _pull_lock.release()


def _note(rep: dict, summary, msg: str) -> None:
    rep["error_count"] += 1
    if len(rep["errors"]) < SHOWN_ERRORS:
        ids = summary.get("ids") if isinstance(summary, dict) else None
        rep["errors"].append({"hub": (ids or {}).get("hub") if isinstance(ids, dict) else None,
                              "message": msg[:300]})


def _finish(rep: dict, started: float, before: dict, alert: bool = True) -> dict:
    rep["ms"] = int((time.monotonic() - started) * 1000)
    # One alert per failure streak; one whenever something was repaired.
    streak = not before.get("ok", True) and bool(before.get("alerted"))
    if not rep.get("ok"):
        tell = alert and not streak
        rep["alerted"] = streak or tell
    else:
        tell = alert and bool(rep["created"] or rep["repaired"] or rep["archived"])
        rep["alerted"] = False
    try:
        with SessionLocal() as db:
            _put(db, K_LAST_PULL, json.dumps(rep, ensure_ascii=False))
            db.commit()
    except Exception:                                     # noqa: BLE001
        log.exception("[HUB] pull report not kept")
    log.info("[HUB] pull by %s: %s", rep["by"], {k: v for k, v in rep.items() if k != "errors"})
    if tell:
        _alert(rep)
    return rep


def _alert(rep: dict) -> None:
    if rep.get("ok"):
        text = (f"🔄 <b>Hub</b>: kechki tekshiruv — {rep['checked']} ta vazifa ko'rildi; "
                f"yangi {rep['created']}, tuzatildi {rep['repaired']}, arxivlandi {rep['archived']}.")
    elif rep.get("code") == "ok":
        text = (f"⚠️ <b>Hub</b>: kechki tekshiruv {rep['error_count']} ta vazifani o'qiy olmadi "
                f"({rep['checked']} ta ko'rildi; yangi {rep['created']}, tuzatildi {rep['repaired']}).")
    else:
        text = f"⚠️ <b>Hub</b>: kechki tekshiruv to'xtadi — <code>{rep.get('code')}</code>."
    tell_admins(text)


def tell_admins(text: str) -> None:
    """The support chat, or every admin, with a button onto the «Hub» card."""
    try:
        from telebot import types

        from app.config import settings
        from app.routers.boot import _recipients
        from app.telegram_bot import bot

        url = settings.webapp_url.rstrip("/") + "/panel/hub"
        for chat_id in _recipients():
            kb = types.InlineKeyboardMarkup()
            kb.add(types.InlineKeyboardButton("Hub", web_app=types.WebAppInfo(url=url)) if chat_id > 0
                   else types.InlineKeyboardButton("Hub", url=url))
            try:
                bot.send_message(chat_id, text, parse_mode="HTML", reply_markup=kb)
            except Exception:                             # noqa: BLE001
                log.warning("[HUB] alert not sent to %s", chat_id)
    except Exception:                                     # noqa: BLE001
        log.exception("[HUB] alert not delivered")


def pull_later(by: str) -> bool:
    """The card's button: the pull on a thread of its own. False when one runs."""
    if pull_running():
        return False
    threading.Thread(target=pull, args=(by,), name="hub-pull", daemon=True).start()
    return True


def _scheduled() -> None:
    pull("auto")


def register_jobs() -> None:
    """The pull at 03:00 Tashkent (the Hub pulls at 02:00) and the outbox every
    30 s. Mirrored in passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger

        from app.scheduler import SCHEDULER_TZ, get_scheduler
        from apscheduler.triggers.interval import IntervalTrigger

        from app.services import hub_sender
        get_scheduler().add_job(_scheduled, trigger=CronTrigger(hour=3, minute=0, timezone=SCHEDULER_TZ),
                                id="hub-pull", replace_existing=True)
        # The outbox: what is due goes every 30 s (a local change also wakes it at once).
        get_scheduler().add_job(hub_sender._scheduled, trigger=IntervalTrigger(seconds=30),
                                id="hub-send", replace_existing=True, max_instances=1, coalesce=True)
        log.info("hub: nightly pull (03:00) and the sender (every 30 s) registered")
    except Exception:                                     # noqa: BLE001
        log.exception("hub: could not register the nightly pull")
