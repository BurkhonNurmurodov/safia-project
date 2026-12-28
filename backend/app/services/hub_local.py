"""Changes made IN THE IMS to a synced task (docs/hub-sync.md, phase 3).

Every change is built as the very event the Hub will receive, checked and
applied by `hub_rules` (the rule book the receiver uses, `origin: "partner"`),
and written to the outbox in the SAME transaction as the change (contract,
«Delivery»). After the commit the sender is woken (`hub_sender.kick`).

A local change is stamped strictly AFTER the time the touched keys hold: the
Hub's clock may run up to five minutes ahead of ours, and an edit stamped
earlier than the value it replaces would lose on both sides.
"""
from __future__ import annotations

import hashlib
import os
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.identity import viewer_profile_key
from app.models import HubComment, HubCommentRead, HubFile, HubHistory, HubMarker, HubOutbox, HubTask
from app.services import hub_engine, hub_sender
from app.services import hub_rules as rules
from app.services.hub_sync import TITLES

FILES_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "data", "hub"))
TICK = timedelta(milliseconds=1)


class Refused(ValueError):
    """A change the IMS will not make — its message is for the person."""


def actor(db: Session, payload: dict) -> dict:
    """The person making the change, as the event names them, plus their
    profile key (kept here, never sent)."""
    return {"name": (payload.get("full_name") or "").strip() or "IMS",
            "title": TITLES.get(payload.get("role"), payload.get("role") or ""),
            "key": viewer_profile_key(db, payload)}


def _public(a: dict) -> dict:
    return {"name": a["name"], "title": a["title"]}


def stamp(fat: dict, keys) -> str:
    """Now, or 1 ms after the latest time any of `keys` holds — whichever is later."""
    t = datetime.now(timezone.utc)
    for k in keys:
        held = rules.parse_time(fat.get(k))
        if held is not None and held + TICK > t:
            t = held + TICK
    return rules.wire(t)


def _row(db: Session, task_id: int) -> HubTask:
    row = db.query(HubTask).filter(HubTask.id == task_id).with_for_update().first()
    if row is None:
        raise LookupError("task")
    if row.deleted_in or row.hub_refused_at:      # the Hub deleted it: nothing more is sent
        raise Refused("deleted_in_hub")
    return row


def _event(row: HubTask, type_: str, data: dict, who: dict, at: str, event_id: str | None = None) -> dict:
    return {"eventId": event_id or str(uuid.uuid4()), "type": type_, "origin": "partner",
            "occurredAt": at, "actor": _public(who),
            "task": {"hub": row.hub_id, "partner": str(row.id)}, "data": data}


def _check(ev: dict) -> tuple[dict, dict]:
    """The event checked exactly as the receiver will check it."""
    try:
        ev = rules.check_envelope(ev, rules.parse_time(ev["occurredAt"]))
        return ev, rules.check_event(ev)
    except rules.Invalid as exc:
        raise Refused(str(exc))


def _queue(db: Session, row: HubTask, ev: dict, kind: str = "event", file_path: str | None = None) -> None:
    body = {k: v for k, v in ev.items() if k != "task"}      # ids are filled when sent
    db.add(HubOutbox(task_id=row.id, partner_id=str(row.id), hub_id=row.hub_id, kind=kind,
                     event=body, file_path=file_path))


def _log(db: Session, row: HubTask, ev: dict, data: dict) -> None:
    db.add(HubHistory(task_id=row.id, event_id=ev.get("eventId"), type=ev["type"], origin="partner",
                      actor=ev.get("actor"), at=ev["occurredAt"], data=hub_engine._history(ev["type"], data)))


def _apply(db: Session, row: HubTask, ev: dict, who: dict) -> rules.Delta:
    """Apply a checked local event to the row, its children and the outbox."""
    ev, data = _check(ev)
    fields, fat = dict(row.fields), dict(row.fat)
    delta = rules.apply_event(fields, fat, ev, data, hub_engine._known(db, row.id))
    now = datetime.now(timezone.utc)
    hub_engine._save(db, row, fields, fat, delta, now)
    db.flush()
    for c in delta.comments:                                  # remember who wrote it here
        db.get(HubComment, c["id"]).author = {**c["author"], "key": who["key"]}
    _log(db, row, ev, data)
    _queue(db, row, ev)
    return delta


# ── what the Hub asks of a task (its partner rules, 2026-12-10) ───────────────

HUB_PERSON = "Маматов Максуджон"       # the Hub takes only the tasks he is an ASSIGNEE of


def _is_hub_person(p) -> bool:
    return isinstance(p, dict) and (p.get("name") or "").casefold().split()[:2] == HUB_PERSON.casefold().split()


def shared_with_hub(fields: dict) -> bool:
    """He is the owner or a co-owner — the reviewer alone does not count."""
    return any(_is_hub_person(p) for p in [fields.get("owner"), *(fields.get("coowners") or [])])


def _required(fields: dict, keys) -> None:
    """Department, owner and reviewer named; a due date once the task repeats.
    Only the receiver's rule book is lenient — what we SEND meets the Hub's form."""
    for k in keys:
        if k == "due":
            if fields.get("recurrence", "none") != "none" and not fields.get("due"):
                raise Refused("due_required")
        elif not fields.get(k):
            raise Refused("required")


def _country_ok(db: Session, values: dict) -> None:
    if "country" in values and not hub_sender.takes_country(db):
        raise Refused("country_off")


# ── the changes ───────────────────────────────────────────────────────────────

def create(db: Session, payload: dict, values: dict) -> HubTask:
    """A new task made in the IMS: saved, then sent as `task.created`."""
    _country_ok(db, values)
    who = actor(db, payload)
    at = stamp({}, ())
    fields, fat = {}, {}
    for k, v in values.items():
        if k not in rules.EDITABLE or k.startswith("haccp."):
            raise Refused(f"{k}: not a field a new task takes")
        try:
            fields[k] = rules.clean_field(k, v)
        except rules.Invalid as exc:
            raise Refused(str(exc))
    if not fields.get("title"):
        raise Refused("title: required")
    _required(fields, ("department", "owner", "reviewer", "due"))
    if not shared_with_hub(fields):
        raise Refused("not_shared")
    fields["status"], fields["archived"] = "new", False
    fields = rules.with_defaults(fields, "task")
    fat = {k: at for k in rules.FAT_KEYS if k in fields}
    row = HubTask(hub_id=None, kind="task", origin="partner", created_wire=at, fields=fields, fat=fat)
    db.add(row)
    db.flush()
    row.number = f"IMS-{row.id}"
    task = hub_engine.full_task(db, row)
    task["ids"] = {"hub": None, "partner": str(row.id)}
    ev = _event(row, "task.created", {"task": task}, who, at)
    ev, data = _check(ev)
    rules.merge_full({}, {}, task, {"comments": set(), "files": set(), "removed": set(), "decisions": set()},
                     rules.parse_time(at), strict=True)        # what the Hub will check
    _log(db, row, ev, data)
    _queue(db, row, ev)
    return row


def update(db: Session, payload: dict, task_id: int, changes: dict) -> HubTask:
    _country_ok(db, changes)
    row = _row(db, task_id)
    who = actor(db, payload)
    clean = {}
    for k, v in changes.items():
        if k not in rules.EDITABLE or (k.startswith("haccp.") and row.kind != "haccp"):
            raise Refused(f"{k}: not an editable field")
        try:
            v = rules.clean_field(k, v)
        except rules.Invalid as exc:
            raise Refused(str(exc))
        if row.fields.get(k) != v:
            clean[k] = v
    if row.kind == "task":                    # only what this edit touches: an older task may lack a field
        touched = [k for k in ("department", "owner", "reviewer") if k in clean]
        _required({**row.fields, **clean}, touched + (["due"] if {"due", "recurrence"} & set(clean) else []))
    if clean:
        _apply(db, row, _event(row, "task.updated", {"changes": clean}, who, stamp(row.fat, clean)), who)
    return row


def set_status(db: Session, payload: dict, task_id: int, status: str, note: str = "",
               result: str = "") -> HubTask:
    """A move to any status. `done` / `revision` / `rejected` carry this person's
    decision; `review` may carry the submitted result («Результат: …»); a HACCP
    protocol sent back to review after a revision opens its next round."""
    row = _row(db, task_id)
    who = actor(db, payload)
    at = stamp(row.fat, ("status",))
    data: dict = {"status": status, "note": note or ""}
    if status in rules.DECIDED:
        data["decision"] = {"id": str(uuid.uuid4()), "action": status, "note": note or "",
                            "by": _public(who), "at": at}
    if status == "review" and result.strip():
        data["resultText"] = result.strip()
    if row.kind == "haccp" and status == "review" and row.fields.get("status") == "revision":
        data["haccpRound"] = int(row.fields.get("haccp.round") or 1) + 1
    _apply(db, row, _event(row, "task.status_changed", data, who, at), who)
    return row


def comment(db: Session, payload: dict, task_id: int, text: str) -> HubTask:
    row = _row(db, task_id)
    who = actor(db, payload)
    at = stamp({}, ())
    c = {"id": str(uuid.uuid4()), "author": {"name": who["name"]}, "text": text, "at": at}
    _apply(db, row, _event(row, "comment.added", {"comment": c}, who, at), who)
    return row


# The contract has no event for an edited or a deleted comment (its comments are
# «only added»), so neither is SENT: a comment still waiting in the outbox goes
# with the new text, or not at all; one the Hub already holds stays there as it was.

def waiting_comments(db: Session, task_id: int) -> dict[str, HubOutbox]:
    """comment id → its outbox item not delivered yet."""
    rows = db.query(HubOutbox).filter(HubOutbox.task_id == task_id, HubOutbox.kind == "event",
                                      HubOutbox.event["type"].astext == "comment.added",
                                      HubOutbox.state.in_(("pending", "failed")))
    return {o.event["data"]["comment"]["id"]: o for o in rows}


def maybe_in_hub(o: HubOutbox | None) -> bool:
    """Does the Hub hold the comment as first sent? A try that got no clear
    answer (a timeout, a 5xx) may have been saved there."""
    return o is None or (o.attempts > 0 and not 400 <= (o.last_status or 0) < 500)


def is_result(c: HubComment) -> bool:
    """A submitted result («Результат: …») — part of the task's record, not a message."""
    return c.text.startswith(rules.RESULT_PREFIX.strip())


def _own_comment(db: Session, row: HubTask, who: dict, comment_id: str) -> HubComment:
    c = db.get(HubComment, comment_id)
    if c is None or c.task_id != row.id or c.deleted_at is not None:
        raise LookupError("comment")
    if not who["key"] or (c.author or {}).get("key") != who["key"]:
        raise Refused("not_yours")
    if is_result(c):
        raise Refused("result_locked")
    return c


def edit_comment(db: Session, payload: dict, task_id: int, comment_id: str, text: str) -> HubTask:
    row = _row(db, task_id)
    who = actor(db, payload)
    c = _own_comment(db, row, who, comment_id)
    if c.text == text:
        return row
    if text.startswith(rules.RESULT_PREFIX.strip()):      # it would turn into a result
        raise Refused("result_locked")
    c.text, c.edited_at = text, datetime.now(timezone.utc)
    o = waiting_comments(db, row.id).get(c.id)
    if o is not None:
        o.event = {**o.event, "data": {"comment": {**o.event["data"]["comment"], "text": text}}}
    _log_comment(db, row, who, "comment.edited", c.id)
    return row


def delete_comment(db: Session, payload: dict, task_id: int, comment_id: str) -> HubTask:
    row = _row(db, task_id)
    who = actor(db, payload)
    c = _own_comment(db, row, who, comment_id)
    if c.added_at is not None:
        # «New» is a COUNT per reader: whoever had seen this one has seen one fewer now.
        for r in db.query(HubCommentRead).filter(HubCommentRead.task_id == row.id,
                                                 HubCommentRead.profile_key != who["key"]).with_for_update():
            upto = db.query(func.count(HubComment.id)).filter(
                HubComment.task_id == row.id, HubComment.deleted_at.is_(None), HubComment.added_at <= c.added_at,
                HubComment.author["key"].astext.is_distinct_from(r.profile_key)).scalar()
            if r.seen >= upto:
                r.seen -= 1
    c.text, c.deleted_at = "", datetime.now(timezone.utc)
    o = waiting_comments(db, row.id).get(c.id)
    if o is not None:
        o.state = "dropped"
    _log_comment(db, row, who, "comment.deleted", c.id)
    return row


def _log_comment(db: Session, row: HubTask, who: dict, type_: str, comment_id: str) -> None:
    db.add(HubHistory(task_id=row.id, type=type_, origin="partner", actor=_public(who),
                      at=stamp({}, ()), data={"commentId": comment_id}))


def set_archived(db: Session, payload: dict, task_id: int, archived: bool) -> HubTask:
    row = _row(db, task_id)
    if bool(row.fields.get("archived")) == archived:
        return row
    who = actor(db, payload)
    _apply(db, row, _event(row, "task.archived" if archived else "task.unarchived", {}, who,
                           stamp(row.fat, ("archived",))), who)
    return row


def upload(db: Session, payload: dict, task_id: int, name: str, mime: str, data: bytes,
           stage: str) -> dict:
    """A file uploaded in the IMS: its bytes kept here (the IMS's own copy) and
    queued for the Hub's `POST /files`. Listed on the task only after the Hub's
    `200` (contract, «A failed upload»); until then it shows as sending."""
    row = _row(db, task_id)
    who = actor(db, payload)
    fid = str(uuid.uuid4())
    meta = {"id": fid, "name": name[:300] or "file", "mimeType": mime, "size": len(data),
            "sha256": hashlib.sha256(data).hexdigest(), "stage": stage,
            "uploadedBy": {"name": who["name"]}, "at": stamp({}, ())}
    try:
        rules.clean_file({**meta, "url": "https://hub/files/" + fid})   # every rule but the Hub's url
    except rules.Invalid as exc:
        raise Refused(str(exc))
    os.makedirs(FILES_DIR, exist_ok=True)
    path = os.path.join(FILES_DIR, fid)
    with open(path, "wb") as fh:
        fh.write(data)
    ev = {"eventId": str(uuid.uuid4()), "type": "file.upload", "origin": "partner",
          "occurredAt": meta["at"], "actor": _public(who), "data": {"meta": meta}}
    db.add(HubHistory(task_id=row.id, event_id=ev["eventId"], type="file.upload", origin="partner",
                      actor=ev["actor"], at=meta["at"], data={"fileId": fid, "name": meta["name"]}))
    _queue(db, row, ev, kind="upload", file_path=path)
    return meta


def remove_file(db: Session, payload: dict, task_id: int, file_id: str, reason: str) -> HubTask:
    """An administrator removes a file. One still waiting for the Hub is simply
    not sent; one the Hub holds goes as `file.removed`. Our copy is deleted."""
    row = _row(db, task_id)
    who = actor(db, payload)
    waiting = [o for o in db.query(HubOutbox).filter(HubOutbox.task_id == row.id, HubOutbox.kind == "upload",
                                                     HubOutbox.state.in_(("pending", "failed")))
               if (o.event.get("data") or {}).get("meta", {}).get("id") == file_id]
    if waiting:
        for o in waiting:
            o.state = "dropped"
            _unlink(o.file_path)
        db.add(HubHistory(task_id=row.id, type="file.removed", origin="partner", actor=_public(who),
                          at=stamp({}, ()), data={"fileId": file_id, "reason": reason, "unsent": True}))
        return row
    f = db.get(HubFile, file_id)
    if f is None or f.task_id != row.id or f.removed_at is not None:
        raise LookupError("file")
    path = f.local_path
    _apply(db, row, _event(row, "file.removed", {"fileId": file_id, "reason": reason}, who, stamp({}, ())), who)
    f.local_path = None
    _unlink(path)
    return row


def delete(db: Session, payload: dict, task_id: int, reason: str) -> None:
    """Deleted here: erased with its comments, history and file details, a
    marker kept for good, and `task.deleted` sent (the Hub archives it). The
    files stay in the Hub; our copies and unsent uploads go."""
    row = _row(db, task_id)
    who = actor(db, payload)
    ev = _event(row, "task.deleted", {"reason": reason or ""}, who, stamp({}, ()))
    _check(ev)
    _queue(db, row, ev)
    for o in db.query(HubOutbox).filter(HubOutbox.task_id == row.id, HubOutbox.kind == "upload",
                                        HubOutbox.state.in_(("pending", "failed"))):
        o.state = "dropped"
        _unlink(o.file_path)
    for f in db.query(HubFile).filter(HubFile.task_id == row.id):
        _unlink(f.local_path)
    db.add(HubMarker(partner_id=str(row.id), hub_id=row.hub_id))
    db.delete(row)                                       # comments, files, decisions, history cascade


def _unlink(path: str | None) -> None:
    if path and os.path.dirname(os.path.abspath(path)) == FILES_DIR:
        try:
            os.remove(path)
        except FileNotFoundError:
            pass
