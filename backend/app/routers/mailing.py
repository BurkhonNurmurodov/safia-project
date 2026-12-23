"""«Mailing» — `/mailing` (page key `mailing`) and its admin card
`/panel/mail` (docs/mailing.md, 2026-12-20).

The page's doors work on the CALLER'S OWN mailbox only: every one resolves
the active profile and reads that profile's account — there is no parameter
naming whose mail to read, and an admin who opened the app AS somebody else
(`imp`) is refused, so no path in the IMS shows one person's letters to
another.

A failure of the mail server reaches the page as ``{"detail": {"code",
"extra"}}`` with a 4xx status: never 401 (the browser would take its own
session for dead) and never 5xx (the app would wait for a restart).

The action register records connecting and disconnecting a mailbox; what a
person does inside it — reading, moving, sending — is their correspondence
and is not recorded (``action_log._SKIP``).
"""
import json
import logging
from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import is_admin_or, require_tab, tab_cap
from app.database import get_db
from app.identity import viewer_profile_key
from app.permissions import require_page
from app.services import action_log, mailing
from app.services.mail_proto import MailError

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/mailing", tags=["mailing"])
admin_router = APIRouter(prefix="/api/admin/mail", tags=["mailing"])

# MailError code → status. 4xx only (see the module's note).
_STATUS = {
    "not_connected": 409, "reconnect": 409,
    "auth_failed": 400, "smtp_auth": 400, "bad_email": 400, "wrong_domain": 400,
    "bad_address": 400, "no_recipients": 400, "too_many_recipients": 400,
    "too_big": 400, "recipients": 400,
    "too_many": 429, "platform_wait": 429, "busy": 429,
    "not_found": 404,
}


def _fail(exc: MailError) -> HTTPException:
    return HTTPException(status_code=_STATUS.get(exc.code, 424),
                         detail={"code": exc.code, "extra": exc.message})


def _me(payload: dict = Depends(require_page("mailing")), db: Session = Depends(get_db)) -> dict:
    """The caller, with their profile key — the only mailbox they can reach."""
    if payload.get("imp"):
        raise HTTPException(status_code=403, detail={"code": "impersonated", "extra": None})
    pk = viewer_profile_key(db, payload)
    if not pk:
        raise HTTPException(status_code=403, detail={"code": "no_profile", "extra": None})
    return {**payload, "_pk": pk}


def _acc(db: Session, me: dict):
    acc = mailing.account(db, me["_pk"])
    if acc is None:
        raise _fail(MailError("not_connected"))
    return acc


def _ready(db: Session) -> Optional[bool]:
    """Whether the last check found both ports answering with a trusted
    certificate; None before the first check."""
    p = mailing.last_probe(db)
    if not p:
        return None
    return bool((p.get("imap") or {}).get("ok") and (p.get("smtp") or {}).get("ok"))


# ── the account ──────────────────────────────────────────────────────────────

@router.get("")
def state(db: Session = Depends(get_db), me: dict = Depends(_me)):
    cfg = mailing.config(db)
    mailing.ensure_checked(db)       # once, when nobody ever pressed «Tekshirish»
    return {"account": mailing.view(mailing.account(db, me["_pk"])),
            "domain": cfg["domain"], "ready": _ready(db),
            # sending's own verdict — reading can work while SMTP's
            # certificate is untrusted (production, 2026-12-21)
            "send_ready": mailing.port_ok(db, "smtp"),
            # may open «Pochta serveri» — the page then links there
            "server_admin": is_admin_or(db, me, tab_cap("mail")),
            "limits": {"recipients": mailing.MAX_RECIPIENTS, "attach_bytes": mailing.MAX_ATTACH_TOTAL,
                       "wait_days": mailing.WAIT_DAYS, "late_hours": mailing.WAIT_LATE_HOURS}}


class ConnectIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=500)
    name: Optional[str] = Field(default=None, max_length=200)


@router.post("/connect")
def connect(body: ConnectIn, db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        acc = mailing.connect(db, me["_pk"], body.email, body.password,
                              name=body.name or me.get("full_name"), role=me.get("role"))
    except MailError as exc:
        raise _fail(exc)
    # The address — never the password, which never reaches a log.
    action_log.enrich(target_kind="mailbox", target_id=acc.email, target_name=acc.email)
    log.info("mailing: profile %s connected a mailbox", me["_pk"])
    return {"account": mailing.view(acc)}


@router.post("/disconnect")
def disconnect(db: Session = Depends(get_db), me: dict = Depends(_me)):
    acc = mailing.account(db, me["_pk"])
    if acc is not None:
        action_log.enrich(target_kind="mailbox", target_id=acc.email, target_name=acc.email)
    mailing.disconnect(db, me["_pk"])
    return {"account": None}


# ── reading ──────────────────────────────────────────────────────────────────

@router.get("/folders")
def folders(fresh: bool = False, db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        return {"folders": mailing.folders(db, _acc(db, me), fresh=fresh)}
    except MailError as exc:
        raise _fail(exc)


@router.get("/messages")
def messages(folder: str = Query("INBOX", max_length=300),
             show: str = Query("all", pattern="^(all|unread|files)$"),
             q: Optional[str] = Query(None, max_length=200),
             before: Optional[int] = Query(None, ge=1),
             db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        return mailing.list_messages(db, _acc(db, me), folder, show=show, text=q, before=before)
    except MailError as exc:
        raise _fail(exc)


@router.get("/message")
def message(folder: str = Query(..., max_length=300), uid: int = Query(..., ge=1),
            peek: bool = False, db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        return mailing.read_message(db, _acc(db, me), folder, uid, mark_seen=not peek)
    except MailError as exc:
        raise _fail(exc)


@router.get("/attachment")
def attachment(folder: str = Query(..., max_length=300), uid: int = Query(..., ge=1),
               part: str = Query(..., pattern=r"^[0-9]+(\.[0-9]+)*$", max_length=40),
               inline: bool = False, db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        data, mime, name = mailing.attachment(db, _acc(db, me), folder, uid, part)
    except MailError as exc:
        raise _fail(exc)
    # An image may be shown in the page; anything else is only downloaded —
    # never rendered from our origin (a letter's HTML file is a stranger's page).
    show = inline and mime.startswith("image/") and mime != "image/svg+xml"
    disp = "inline" if show else "attachment"
    ascii_name = name.encode("ascii", "replace").decode().replace('"', "'").replace("?", "_")
    return Response(content=data, media_type=mime if show else "application/octet-stream",
                    headers={"Content-Disposition": f"{disp}; filename=\"{ascii_name}\"; "
                                                    f"filename*=UTF-8''{quote(name)}",
                             "X-Content-Type-Options": "nosniff",
                             "Cache-Control": "private, no-store"})


class PartIn(BaseModel):
    folder: str = Field(max_length=300)
    uid: int = Field(ge=1)
    part: str = Field(pattern=r"^[0-9]+(\.[0-9]+)*$", max_length=40)


@router.post("/msg/attachment/send")
def attachment_send(body: PartIn, db: Session = Depends(get_db), me: dict = Depends(_me)):
    """The attachment into the caller's own Telegram chat — a mini app's
    WebView has no downloads folder (the task chats' `send_file`, same reason)."""
    tid = int(me["sub"]) if str(me.get("sub") or "").isdigit() else None
    if not tid:
        raise HTTPException(status_code=400, detail={"code": "no_chat", "extra": None})
    try:
        data, _mime, name = mailing.attachment(db, _acc(db, me), body.folder, body.uid, body.part)
    except MailError as exc:
        raise _fail(exc)
    try:
        from app.telegram_bot import bot
        bot.send_document(tid, data, visible_file_name=name)
    except Exception:  # noqa: BLE001 — Telegram's refusal, said to the person
        log.warning("mailing: Telegram refused an attachment", exc_info=True)
        raise HTTPException(status_code=424, detail={"code": "telegram", "extra": None})
    return {"ok": True}


@router.get("/waiting")
def waiting(db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        return {"items": mailing.waiting(db, _acc(db, me))}
    except MailError as exc:
        raise _fail(exc)


@router.get("/people")
def people(q: str = Query("", max_length=100), db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        return {"items": mailing.people(db, _acc(db, me), q)}
    except MailError as exc:
        raise _fail(exc)


# ── changing letters ─────────────────────────────────────────────────────────

class UidsIn(BaseModel):
    folder: str = Field(max_length=300)
    uids: list[int] = Field(min_length=1, max_length=200)


class SeenIn(UidsIn):
    seen: bool = True


@router.post("/msg/seen")
def seen(body: SeenIn, db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        mailing.set_seen(db, _acc(db, me), body.folder, body.uids, body.seen)
    except MailError as exc:
        raise _fail(exc)
    return {"ok": True}


class MoveIn(UidsIn):
    to_role: Optional[str] = Field(default=None, pattern="^(inbox|archive|trash|junk)$")
    to_name: Optional[str] = Field(default=None, max_length=300)


@router.post("/msg/move")
def move(body: MoveIn, db: Session = Depends(get_db), me: dict = Depends(_me)):
    if not body.to_role and not body.to_name:
        raise HTTPException(status_code=400, detail={"code": "no_target", "extra": None})
    try:
        return mailing.move(db, _acc(db, me), body.folder, body.uids,
                            to_role=body.to_role, to_name=body.to_name)
    except MailError as exc:
        raise _fail(exc)


class UndoIn(BaseModel):
    frm: str = Field(max_length=300)
    to: str = Field(max_length=300)
    message_ids: list[str] = Field(min_length=1, max_length=200)


@router.post("/msg/undo")
def undo(body: UndoIn, db: Session = Depends(get_db), me: dict = Depends(_me)):
    try:
        n = mailing.move_back(db, _acc(db, me), frm=body.frm, to=body.to, message_ids=body.message_ids)
    except MailError as exc:
        raise _fail(exc)
    return {"moved": n}


@router.post("/msg/delete")
def delete(body: UidsIn, db: Session = Depends(get_db), me: dict = Depends(_me)):
    """Gone for good — only from the Trash folder (anywhere else it is a move
    to Trash, which can be undone)."""
    try:
        acc = _acc(db, me)
        trash = mailing._by_role(db, acc, "trash")
        if not trash or body.folder != trash:
            raise HTTPException(status_code=400, detail={"code": "not_trash", "extra": None})
        mailing.delete_forever(db, acc, body.folder, body.uids)
    except MailError as exc:
        raise _fail(exc)
    return {"ok": True}


class DoneIn(BaseModel):
    message_id: str = Field(min_length=3, max_length=500)
    done: bool = True


@router.post("/msg/done")
def done(body: DoneIn, db: Session = Depends(get_db), me: dict = Depends(_me)):
    """«Bajarildi» — drop a letter from «Javobingizni kutmoqda» without
    answering it (kept in the IMS, the mailbox is not touched)."""
    _acc(db, me)
    mailing.mark_done(db, me["_pk"], body.message_id, body.done)
    return {"ok": True}


# ── sending ──────────────────────────────────────────────────────────────────

def _list(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    try:
        v = json.loads(raw)
        if isinstance(v, list):
            return [str(x) for x in v][:200]
    except ValueError:
        pass
    return [s for s in (p.strip() for p in raw.replace(";", ",").split(",")) if s][:200]


@router.post("/send")
def send(to: Optional[str] = Form(None), cc: Optional[str] = Form(None),
         subject: str = Form("", max_length=500), text: str = Form("", max_length=500_000),
         html: Optional[str] = Form(None, max_length=1_000_000),
         reply_folder: Optional[str] = Form(None, max_length=300),
         reply_uid: Optional[int] = Form(None, ge=1),
         files: list[UploadFile] = File(default=[]),
         db: Session = Depends(get_db), me: dict = Depends(_me)):
    attached = []
    total = 0
    for f in files[:20]:
        data = f.file.read(mailing.MAX_ATTACH_TOTAL + 1 - total)
        total += len(data)
        if total > mailing.MAX_ATTACH_TOTAL:
            raise _fail(MailError("too_big"))
        attached.append(((f.filename or "file")[:200], f.content_type or "application/octet-stream", data))
    reply = {"folder": reply_folder, "uid": reply_uid} if reply_folder and reply_uid else None
    try:
        return mailing.send(db, _acc(db, me), to=_list(to), cc=_list(cc), subject=subject,
                            text=text, html=html, reply=reply, files=attached)
    except MailError as exc:
        raise _fail(exc)


# ── the admin card «Pochta serveri» — /panel/mail ────────────────────────────

def _admin_state(db: Session) -> dict:
    return {"config": mailing.config(db), "defaults": mailing.DEFAULTS,
            "last_probe": mailing.last_probe(db), "stats": mailing.stats(db)}


@admin_router.get("")
def admin_get(db: Session = Depends(get_db), _: dict = Depends(require_tab("mail"))):
    return _admin_state(db)


class ConfigIn(BaseModel):
    domain: Optional[str] = Field(default=None, max_length=253)
    imap_host: Optional[str] = Field(default=None, max_length=253)
    imap_port: Optional[int] = None
    imap_security: Optional[str] = None
    smtp_host: Optional[str] = Field(default=None, max_length=253)
    smtp_port: Optional[int] = None
    smtp_security: Optional[str] = None
    save_sent: Optional[bool] = None


@admin_router.put("")
def admin_save(body: ConfigIn, db: Session = Depends(get_db), _: dict = Depends(require_tab("mail"))):
    patch = body.model_dump(exclude_none=True)
    try:
        mailing.save_config(db, patch)
    except (ValueError, TypeError) as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail={"code": str(exc), "extra": None})
    action_log.enrich(target_kind="setting", target_id="mail-server", target_name="mail server",
                      details=[(k, v) for k, v in patch.items()])
    return _admin_state(db)


@admin_router.post("/test")
def admin_test(db: Session = Depends(get_db), _: dict = Depends(require_tab("mail"))):
    mailing.run_probe(db)
    return _admin_state(db)


class PinIn(BaseModel):
    sha256: str = Field(max_length=120)


@admin_router.post("/trust")
def admin_trust(body: PinIn, db: Session = Depends(get_db), _: dict = Depends(require_tab("mail"))):
    try:
        mailing.trust(db, body.sha256)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail={"code": str(exc), "extra": None})
    action_log.enrich(target_kind="setting", target_id="mail-server", target_name="mail server",
                      details=[("sha256", body.sha256[:23])])
    return _admin_state(db)


@admin_router.post("/untrust")
def admin_untrust(body: PinIn, db: Session = Depends(get_db), _: dict = Depends(require_tab("mail"))):
    mailing.untrust(db, body.sha256)
    action_log.enrich(target_kind="setting", target_id="mail-server", target_name="mail server",
                      details=[("sha256", body.sha256[:23])])
    return _admin_state(db)
