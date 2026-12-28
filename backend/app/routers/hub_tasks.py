"""«Hub vazifalari» — the tasks synced with the food-safety Hub, worked on in
the IMS (`/hub-tasks`, page key `hub-tasks`; docs/hub-sync.md, phase 3).

ADMIN-ONLY until admins grant the page (`page.view.hub-tasks`). Whoever opens
it creates, edits, moves statuses (approvals included), comments, uploads and
archives; deleting a task and removing a file are `page.admin.hub-tasks`'s
(the contract: only an administrator removes a file). Every change goes to the
Hub through the outbox (`services/hub_local.py` → `services/hub_sender.py`).
"""
import io
import logging
import os
import zipfile
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import get_db
from app.identity import viewer_profile_key
from app.models import HubComment, HubCommentRead, HubFile, HubHistory, HubOutbox, HubTask
from app.permissions import require_page
from app.services import action_log, hub_engine, hub_local, hub_sender, hub_sync
from app.services import hub_rules as rules

log = logging.getLogger(__name__)
PAGE = "hub-tasks"
router = APIRouter(prefix="/api/hub-tasks", tags=["hub-tasks"])


def _refused(exc: Exception):
    if isinstance(exc, LookupError):
        raise HTTPException(status_code=404, detail="not_found")
    raise HTTPException(status_code=400 if str(exc) != "deleted_in_hub" else 409, detail=str(exc))


def _note(row: HubTask, action: str, **kw) -> None:
    action_log.enrich(target_kind="hub_task", target_id=str(row.id),
                      target_name=f"{row.number or row.id} · {(row.fields.get('title') or '')[:80]}",
                      details=[("action", action)] + list(kw.items()))


def _admin(db: Session, payload: dict) -> None:
    if not page_admin(db, payload, PAGE):
        raise HTTPException(status_code=403, detail="admin_only")


def _sync(db: Session, ids: list[int]) -> dict:
    """task id → its outbox state: "failed" > "sending" > none."""
    out: dict[int, str] = {}
    if ids:
        for tid, st, n in (db.query(HubOutbox.task_id, HubOutbox.state, func.count(HubOutbox.id))
                           .filter(HubOutbox.task_id.in_(ids), HubOutbox.state.in_(("pending", "failed")))
                           .group_by(HubOutbox.task_id, HubOutbox.state)):
            if st == "failed" or out.get(tid) != "failed":
                out[tid] = "failed" if st == "failed" else "sending"
    return out


def _sync_of(row: HubTask, state: Optional[str]) -> str:
    if row.deleted_in:
        return "deleted_in_hub"
    if row.hub_refused_at:
        return "gone_in_hub"
    return state or ("synced" if row.hub_id else "sending")


def _others(q, me: str):
    """Of the comments in `q`, those that can be NEW to `me`: somebody else's,
    saved here since `added_at` is kept (docs/hub-sync.md, «Izohlar»)."""
    return q.filter(HubComment.added_at.isnot(None), HubComment.deleted_at.is_(None), HubComment.author["key"].astext.is_distinct_from(me))


def new_comments(db: Session, ids: list[int], me: Optional[str]) -> dict[int, int]:
    """task id → how many of its comments this profile has not seen."""
    if not ids or not me:
        return {}
    seen = dict(db.query(HubCommentRead.task_id, HubCommentRead.seen)
                .filter(HubCommentRead.profile_key == me, HubCommentRead.task_id.in_(ids)).all())
    rows = _others(db.query(HubComment.task_id, func.count(HubComment.id)), me) \
        .filter(HubComment.task_id.in_(ids)).group_by(HubComment.task_id)
    return {tid: n - seen.get(tid, 0) for tid, n in rows if n > seen.get(tid, 0)}


def mark_seen(db: Session, task_id: int, me: Optional[str], n: int) -> None:
    """`me` was just shown `n` comments of others. Never goes back: a slower
    answer of a second tab may land after a newer one."""
    if not me or not n:
        return
    ins = insert(HubCommentRead).values(task_id=task_id, profile_key=me, seen=n)
    db.execute(ins.on_conflict_do_update(index_elements=["task_id", "profile_key"], set_={"seen": ins.excluded.seen},
                                         where=HubCommentRead.seen < ins.excluded.seen))
    db.commit()


# ── reads ─────────────────────────────────────────────────────────────────────

@router.get("")
def list_tasks(db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    rows = db.query(HubTask).order_by(HubTask.id.desc()).all()
    ids = [r.id for r in rows]
    sync = _sync(db, ids)
    comments = dict(db.query(HubComment.task_id, func.count(HubComment.id))
                    .filter(HubComment.task_id.in_(ids), HubComment.deleted_at.is_(None)).group_by(HubComment.task_id).all()) if ids else {}
    new = new_comments(db, ids, viewer_profile_key(db, payload))
    files = dict(db.query(HubFile.task_id, func.count(HubFile.id))
                 .filter(HubFile.task_id.in_(ids), HubFile.removed_at.is_(None))
                 .group_by(HubFile.task_id).all()) if ids else {}
    out = []
    for r in rows:
        f = r.fields
        out.append({
            "id": r.id, "number": r.number, "hub_number": r.hub_number, "country": f.get("country"), "kind": r.kind, "origin": r.origin,
            "title": f.get("title"), "status": f.get("status"), "priority": f.get("priority"),
            "department": (f.get("department") or {}).get("name"), "owner": (f.get("owner") or {}).get("name"),
            "coowners": [p["name"] for p in (f.get("coowners") or []) if (p or {}).get("name")],
            "due": f.get("due"), "archived": bool(f.get("archived")),
            "updated": hub_engine._later(r.created_wire, *r.fat.values()),
            "comments": comments.get(r.id, 0), "new_comments": new.get(r.id, 0),
            "files": files.get(r.id, 0),
            "sync": _sync_of(r, sync.get(r.id)),
        })
    return {"tasks": out, "is_admin": page_admin(db, payload, PAGE), "takes_country": hub_sender.takes_country(db)}


@router.get("/directory")
def get_directory(db: Session = Depends(get_db), _: dict = Depends(require_page(PAGE))):
    """The Hub's people and departments, spelled as the Hub spells them."""
    return hub_sync.hub_directory(db)


def _detail(db: Session, row: HubTask, payload: dict) -> dict:
    task = hub_engine.full_task(db, row)
    task.pop("comments", None)
    hist = [{"type": h.type, "origin": h.origin, "actor": (h.actor or {}).get("name"), "at": h.at,
             "status": (h.data or {}).get("status")}
            for h in db.query(HubHistory).filter(HubHistory.task_id == row.id).order_by(HubHistory.id.desc())]
    uploading = []
    for o in db.query(HubOutbox).filter(HubOutbox.task_id == row.id, HubOutbox.kind == "upload",
                                        HubOutbox.state.in_(("pending", "failed"))).order_by(HubOutbox.id):
        m = (o.event.get("data") or {}).get("meta") or {}
        uploading.append({"id": m.get("id"), "name": m.get("name"), "size": m.get("size"),
                          "mimeType": m.get("mimeType"), "stage": m.get("stage"), "state": o.state})
    local = {f.id for f in db.query(HubFile.id).filter(HubFile.task_id == row.id, HubFile.local_path.isnot(None))}
    # Copies: the dicts are the stored rows' own. The Hub's address is never shown.
    task["files"] = [{**{k: v for k, v in f.items() if k != "url"}, "local": f["id"] in local}
                     for f in task["files"]]
    return {"task": task, "history": hist, "uploading": uploading,
            "sync": _sync_of(row, _sync(db, [row.id]).get(row.id)), "origin": row.origin,
            "hub_number": row.hub_number, "takes_country": hub_sender.takes_country(db),
            "is_admin": page_admin(db, payload, PAGE),
            "editable": not row.deleted_in and not row.hub_refused_at}


@router.get("/{task_id}")
def get_task(task_id: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    row = db.get(HubTask, task_id)
    if row is None:
        raise HTTPException(status_code=404, detail="not_found")
    return _detail(db, row, payload)


@router.get("/{task_id}/comments")
def get_comments(task_id: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    me = viewer_profile_key(db, payload)
    rows = hub_engine._by_at([{"c": c, "at": c.at} for c in db.query(HubComment)
                              .filter(HubComment.task_id == task_id, HubComment.deleted_at.is_(None))])
    task = db.get(HubTask, task_id)
    open_ = task is not None and not task.deleted_in and not task.hub_refused_at
    waiting = hub_local.waiting_comments(db, task_id)

    def mine(c):
        return bool(me) and (c.author or {}).get("key") == me

    out = [{"id": x["c"].id, "author_name": (x["c"].author or {}).get("name") or "—", "text": x["c"].text,
            "created_at": x["c"].at, "edited_at": x["c"].edited_at,
            "is_own": mine(x["c"]),
            "author_key": (x["c"].author or {}).get("key"), "can_edit": open_ and mine(x["c"]) and not hub_local.is_result(x["c"]),
            "in_hub": hub_local.maybe_in_hub(waiting.get(x["c"].id)),
            "kind": "result" if hub_local.is_result(x["c"]) else None} for x in rows]
    # Read by the person themselves only — an admin looking in as them (`imp`) reads nothing for them.
    if not payload.get("imp"):
        mark_seen(db, task_id, me, sum(1 for x in rows if x["c"].added_at and (x["c"].author or {}).get("key") != me))
    return out


@router.get("/{task_id}/files/{file_id}")
def open_file(task_id: int, file_id: str, db: Session = Depends(get_db), _: dict = Depends(require_page(PAGE))):
    """{url}: a link that opens without a key for 15 minutes (the Hub's), or
    {local: true} when the IMS holds its own copy (read it from `/raw`)."""
    f = db.get(HubFile, file_id)
    if f is None or f.task_id != task_id or f.removed_at is not None:
        raise HTTPException(status_code=404, detail="not_found")
    if f.local_path and os.path.exists(f.local_path):
        return {"local": True, "name": f.meta.get("name")}
    link = hub_sync.file_link(db, file_id)
    if not link:
        raise HTTPException(status_code=502, detail="hub_unreachable")
    return {"url": link, "name": f.meta.get("name")}


@router.get("/{task_id}/files/{file_id}/raw")
def raw_file(task_id: int, file_id: str, db: Session = Depends(get_db), _: dict = Depends(require_page(PAGE))):
    f = db.get(HubFile, file_id)
    if f is None or f.task_id != task_id or f.removed_at is not None or not f.local_path \
            or not os.path.exists(f.local_path):
        raise HTTPException(status_code=404, detail="not_found")
    return FileResponse(f.local_path, media_type=f.meta.get("mimeType"), filename=f.meta.get("name") or "file")


# ── changes ───────────────────────────────────────────────────────────────────

class Person(BaseModel):
    name: str = Field(max_length=300)


class TaskIn(BaseModel):
    title: Optional[str] = Field(default=None, max_length=300)
    description: Optional[str] = Field(default=None, max_length=20000)
    department: Optional[Person] = None
    owner: Optional[Person] = None
    coowners: Optional[list[Person]] = None
    reviewer: Optional[Person] = None
    due: Optional[str] = None
    priority: Optional[str] = None
    standard: Optional[str] = Field(default=None, max_length=300)
    recurrence: Optional[str] = None
    help: Optional[str] = Field(default=None, max_length=2000)
    country: Optional[str] = None


def _values(body: TaskIn) -> dict:
    """Only the fields the caller sent — `null` included (it clears)."""
    return body.model_dump(exclude_unset=True)


def _done(db: Session, row: Optional[HubTask], payload: dict) -> dict:
    db.commit()
    hub_sender.kick()
    return _detail(db, row, payload) if row is not None else {"ok": True}


@router.post("")
def create_task(body: TaskIn, db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    try:
        row = hub_local.create(db, payload, _values(body))
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    _note(row, "created")
    return _done(db, row, payload)


@router.patch("/{task_id}")
def update_task(task_id: int, body: TaskIn, db: Session = Depends(get_db),
                payload: dict = Depends(require_page(PAGE))):
    try:
        row = hub_local.update(db, payload, task_id, _values(body))
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    _note(row, "updated", keys=", ".join(sorted(_values(body))))
    return _done(db, row, payload)


class StatusIn(BaseModel):
    status: str = Field(pattern="^(new|progress|review|revision|done|rejected)$")
    note: str = Field(default="", max_length=20000)
    result: str = Field(default="", max_length=20000)


@router.post("/{task_id}/status")
def set_status(task_id: int, body: StatusIn, db: Session = Depends(get_db),
               payload: dict = Depends(require_page(PAGE))):
    try:
        row = hub_local.set_status(db, payload, task_id, body.status, body.note, body.result)
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    _note(row, "status", status=body.status)
    return _done(db, row, payload)


class CommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=20000)


@router.post("/{task_id}/comments")
def add_comment(task_id: int, body: CommentIn, db: Session = Depends(get_db),
                payload: dict = Depends(require_page(PAGE))):
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="empty")
    try:
        row = hub_local.comment(db, payload, task_id, body.text.strip())
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    _note(row, "commented")
    _done(db, row, payload)
    return {"ok": True}


@router.put("/{task_id}/comments/{comment_id}")
def edit_comment(task_id: int, comment_id: str, body: CommentIn, db: Session = Depends(get_db),
                 payload: dict = Depends(require_page(PAGE))):
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="empty")
    try:
        row = hub_local.edit_comment(db, payload, task_id, comment_id, body.text.strip())
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    _note(row, "comment_edited")
    _done(db, row, payload)
    return {"ok": True}


@router.delete("/{task_id}/comments/{comment_id}")
def delete_comment(task_id: int, comment_id: str, db: Session = Depends(get_db),
                   payload: dict = Depends(require_page(PAGE))):
    try:
        row = hub_local.delete_comment(db, payload, task_id, comment_id)
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    _note(row, "comment_deleted")
    _done(db, row, payload)
    return {"ok": True}


class ArchiveIn(BaseModel):
    archived: bool


@router.post("/{task_id}/archive")
def set_archived(task_id: int, body: ArchiveIn, db: Session = Depends(get_db),
                 payload: dict = Depends(require_page(PAGE))):
    try:
        row = hub_local.set_archived(db, payload, task_id, body.archived)
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    _note(row, "archived" if body.archived else "unarchived")
    return _done(db, row, payload)


class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=2000)


@router.post("/{task_id}/delete")
def delete_task(task_id: int, body: ReasonIn, db: Session = Depends(get_db),
                payload: dict = Depends(require_page(PAGE))):
    _admin(db, payload)
    row = db.get(HubTask, task_id)
    if row is None:
        raise HTTPException(status_code=404, detail="not_found")
    _note(row, "deleted", reason=body.reason)
    try:
        hub_local.delete(db, payload, task_id, body.reason)
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    return _done(db, None, payload)


# What the contract lets travel, read off the bytes — never the browser's word.
def _sniff(data: bytes, name: str) -> Optional[str]:
    ext = os.path.splitext(name or "")[1].lower()
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"%PDF"):
        return "application/pdf"
    if data[4:8] == b"ftyp" and ext in (".mp4", ".m4v", ".mov"):
        return "video/mp4"
    if data.startswith(b"PK\x03\x04") and ext in (".docx", ".xlsx", ".pptx"):
        try:
            names = zipfile.ZipFile(io.BytesIO(data)).namelist()
        except zipfile.BadZipFile:
            return None
        if ext == ".docx" and any(n.startswith("word/") for n in names):
            return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        if ext == ".xlsx" and any(n.startswith("xl/") for n in names):
            return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        if ext == ".pptx" and any(n.startswith("ppt/") for n in names):
            return "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        return None
    if ext == ".txt":
        try:
            data.decode("utf-8")
            return "text/plain"
        except UnicodeDecodeError:
            return None
    return None


@router.post("/{task_id}/files")
def upload_file(task_id: int, file: UploadFile = File(...), stage: str = Form("document"),
                db: Session = Depends(get_db), payload: dict = Depends(require_page(PAGE))):
    if stage not in ("before", "after", "document"):
        raise HTTPException(status_code=400, detail="stage")
    data = file.file.read(rules.MAX_FILE + 1)
    if len(data) > rules.MAX_FILE:
        raise HTTPException(status_code=413, detail="too_large")
    mime = _sniff(data, file.filename or "")
    if mime is None:
        raise HTTPException(status_code=415, detail="file_type")
    try:
        meta = hub_local.upload(db, payload, task_id, file.filename or "file", mime, data, stage)
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    row = db.get(HubTask, task_id)
    _note(row, "file_added", name=meta["name"])
    return _done(db, row, payload)


@router.post("/{task_id}/files/{file_id}/remove")
def remove_file(task_id: int, file_id: str, body: ReasonIn, db: Session = Depends(get_db),
                payload: dict = Depends(require_page(PAGE))):
    _admin(db, payload)
    try:
        row = hub_local.remove_file(db, payload, task_id, file_id, body.reason)
    except (hub_local.Refused, LookupError) as exc:
        db.rollback()
        _refused(exc)
    _note(row, "file_removed", file=file_id)
    return _done(db, row, payload)
