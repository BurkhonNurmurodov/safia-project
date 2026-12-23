"""«Materiallar» on «Ta'lim» — the files and links people prepare from.

Built on 2026-11-21 as the fourth tab of «Nomzodlarni baholash» (the operator:
«another table in which I can upload the materials for candidates to
prepare»), MOVED to «Ta'lim» on 2026-12-07 (the operator: «The materials tab
that we have in Assessment Grading page should be moved to Education»). The
table, the rows, the stored files and their rules stay what they were —
`assessment_materials` / `assessment_material_parts`, `services/assessment.py`
(the five departments, the limits); only the door and who holds it moved:
`/api/education/materials`, guarded by the «Ta'lim» page and managed by whoever
manages its lessons (`page_admin(…, "education")`, so it is grantable through
«education — admin»).

**Learners READ it** (2026-12-07, the operator: «yes learners should see»):
everybody who may open «Ta'lim» is served the list, the file and «send it to
me» — the three reads. Adding (a file, its pieces, a link), editing and
deleting stay the managers'. A material has no audience of its own, unlike a
lesson: every material is every reader's.

**Readers narrowed to admins and top-managers** (2026-12-10, the operator:
«turn off the access for materials for everyone except admins and top
management»): every endpoint here asks the page key `education-materials`
(`permissions.DEFAULT_PAGE_ACCESS` — the top-manager role; admins always), so
the Access tab or a personal grant opens it to anybody else. The materials'
managers hold it through `page.admin.education`
(`capabilities.ADMIN_PAGE_ALSO_OPENS`).

**Each material has its own audience** (2026-12-22, the operator: «I should be
able to select to whom they are gonna be visible like we do with videos»): the
profiles an admin picks (`targets`), and nobody else but the managers. One
nobody picked for is read by the page key's holders, as above. The rule — for
the list, the file, «send it to me» and the guides the materials open — is
`services/material_audience`; a picked reader needs no page key, so the reads
are open to whoever opens «Ta'lim» and each is asked per material (`_readable`).
Picking somebody tells them nothing: no notification, no Telegram message.
"""
from __future__ import annotations

import json
import mimetypes
import re
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import get_db
from app.models import AssessmentMaterial, AssessmentMaterialPart
from app.permissions import require_page
from app.routers.assessment import _clean, _iso, _now, _refuse, _tg, _who
from app.routers.leaders import appeal_body, relay_uploads
from app.services import action_log
from app.services import assessment as rules
from app.services import leader_appeal_chat
from app.services import material_audience as audience

router = APIRouter(prefix="/api/education/materials", tags=["education"])
MATERIALS_PAGE = audience.PAGE
PAGE = require_page(MATERIALS_PAGE, "education")


def _is_admin(db: Session, payload: dict) -> bool:
    return page_admin(db, payload, "education")


def _require_admin(db: Session, payload: dict) -> None:
    if not _is_admin(db, payload):
        raise HTTPException(status_code=403, detail={"code": "admin_only", "message": "Only an admin can do this."})


# Every file is one row: a title, the department it belongs to (or none —
# «Umumiy») and an optional note. The file itself goes the way every attachment
# on the platform goes — into the archive channel (`relay_uploads`), streamed
# back as a download, or put into the caller's own Telegram chat, from where it
# is forwarded on.
#
# The bot API hands back no file over 20 MB, so a bigger one (up to
# `rules.MAX_MATERIAL_MB`) is stored in PIECES: the browser cuts it and sends
# the pieces one request each (`POST /parts`), then completes the upload
# (`POST /complete`) — only then does the row exist. Such a file is downloaded
# as its pieces in order and is never sent by the bot.
#
# A material may also be a LINK (`POST /link`): a video or a file kept on a
# drive, however large. Nothing is stored but the address; it is opened in the
# browser and the bot sends it as a message.



MAX_MATERIAL_FILES = 10   # one request; `relay_uploads` holds the same line


def _m_dict(m: AssessmentMaterial, targets: Optional[list[str]] = None, opened: int = 0) -> dict:
    """`targeted` / `targets`: whether an audience was chosen and who is in it,
    `opened`: how many of that audience opened it — sent to the managers alone
    (`targets` not None), like a lesson's. `url`: a
    link material's address (None for a file). `sendable`: the bot can put it
    into a chat — a link, or a file kept as ONE archive document. A file kept
    in pieces is downloaded in a browser only."""
    return {"id": m.id, "department": m.department or rules.GENERAL, "title": m.title,
            "note": m.note, "name": m.name, "mime": m.mime, "size": m.size,
            "url": m.url, "sendable": bool(m.file_id or m.url),
            "created_at": _iso(m.created_at), "created_by": m.created_by,
            "updated_at": _iso(m.updated_at), "updated_by": m.updated_by,
            **({} if targets is None else {"targeted": bool(m.targeted), "targets": targets, "opened": opened})}


def _m_targets(value) -> Optional[list[str]]:
    """The audience a form sends — a list of profile keys, or that list as JSON
    in a multipart field. None (not sent) = leave it as it is; `[]` = nobody
    but the managers."""
    if value is None or value == "":
        return None
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            value = None
    if not isinstance(value, list):
        _refuse(400, "bad_targets", "The audience is a list of profiles.")
    from app.routers.education import _clean_targets   # the lessons' own reading of a picked audience
    return _clean_targets(value)


def _address(db: Session, m: AssessmentMaterial, keys: Optional[list[str]]) -> list[tuple]:
    """Store a sent audience; its lines for the Jurnal (none when none was
    sent or it changed nothing)."""
    if keys is None:
        return []
    chosen = bool(m.targeted)
    added, removed = audience.set_targets(db, m, keys)
    if chosen and not added and not removed:
        return []
    return [("audience", len(keys)), ("added", added), ("removed", removed)]


def _readable(db: Session, payload: dict, mid: int) -> AssessmentMaterial:
    """A material, for somebody it is shown to."""
    m = _material(db, mid)
    if not audience.Reader(db, payload).sees(m):
        _refuse(403, "not_your_material", "This material is not open to you.")
    return m


_UPLOAD_KEY = re.compile(r"^[0-9a-f]{32}$")


def _upload_key(value) -> str:
    """The browser's key for one upload in pieces — 32 hex digits it made up."""
    key = str(value or "").replace("-", "").lower()
    if not _UPLOAD_KEY.match(key):
        _refuse(400, "bad_upload", "Unknown upload.")
    return key


def _material(db: Session, mid: int) -> AssessmentMaterial:
    m = db.query(AssessmentMaterial).filter(AssessmentMaterial.id == mid).first()
    if not m:
        raise HTTPException(status_code=404, detail={"code": "not_found", "message": "Material not found."})
    return m


def _m_department(value) -> Optional[str]:
    try:
        return rules.material_department(value)
    except ValueError:
        _refuse(400, "bad_department", "Unknown department.")


@router.get("")
def list_materials(db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """The preparation materials shown to the caller, newest first — every one
    to the managers, with its audience, how many of it opened the material and,
    as `default_targets`, who sees a material no audience was chosen for."""
    reader = audience.Reader(db, payload)
    rows = db.query(AssessmentMaterial).order_by(AssessmentMaterial.id.desc()).all()
    if not reader.manages:
        return {"rows": [_m_dict(m) for m in rows if reader.sees(m)], "meta": rules.meta()}
    who = audience.targets(db, [m.id for m in rows])
    defaults = audience.default_keys(db)
    opened = audience.opened_counts(db, rows, who, defaults)
    return {"rows": [_m_dict(m, who.get(m.id, []), opened[m.id]) for m in rows], "meta": rules.meta(),
            "default_targets": defaults}


@router.post("/seen/{mid}")
def mark_opened(mid: int, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """The caller opened a LINK material — its address opens in the browser, so
    the page says so. A file's opening is recorded where the file is handed
    over, a guide's on the guide's own page (`education_guides.guide_seen`).
    Telemetry: kept out of the Jurnal by its path."""
    m = _readable(db, payload, mid)
    if m.url and not audience.guide_slug(m.url):
        audience.record_open(db, payload, audience.subject_of(m))
    return {"ok": True}


@router.post("")
def add_materials(parsed: dict = Depends(appeal_body), db: Session = Depends(get_db),
                  payload: dict = Depends(PAGE)):
    """Upload materials — every file of the multipart body is one row, under
    the `department` and `note` sent with it. A `title` is taken only when
    exactly ONE file is sent (it could name no file in particular otherwise);
    a file with none is called by its own name. `targets` is who they are shown
    to (`_m_targets`). Every file is checked and stored BEFORE any row is
    written, so a refused file adds nothing."""
    _require_admin(db, payload)
    fields = parsed.get("fields") or {}
    uploads = list(parsed.get("files") or [])
    if not uploads:
        _refuse(400, "file_required", "Attach at least one file.")
    if len(uploads) > MAX_MATERIAL_FILES:
        _refuse(400, "too_many_files", f"At most {MAX_MATERIAL_FILES} files at once.")
    dept = _m_department(fields.get("department"))
    note = _clean(fields.get("note"), rules.MAX_MATERIAL_NOTE) or None
    keys = _m_targets(fields.get("targets"))
    title = _clean(fields.get("title"), rules.MAX_MATERIAL_TITLE)
    if title and len(uploads) > 1:
        _refuse(400, "title_one", "A title goes with one file at a time.")
    try:
        stored = relay_uploads(uploads)
    except HTTPException as e:
        # `relay_uploads` words its refusals in English for a chat; here each
        # becomes a code the page words in the reader's language.
        code = {413: "file_too_big", 502: "store_failed"}.get(e.status_code, "bad_file")
        _refuse(e.status_code, code, str(e.detail))
    rows = [AssessmentMaterial(department=dept, title=rules.material_title(title, f["name"]),
                               note=note, name=f["name"], mime=f["mime"], size=f["size"],
                               file_id=f["file_id"], tg_message_id=f["message_id"],
                               created_by=_who(payload)) for f in stored]
    db.add_all(rows)
    db.flush()
    for m in rows:
        said = _address(db, m, keys)
    db.commit()
    action_log.enrich(target_kind="assessment_material",
                      target_id=str(rows[0].id) if len(rows) == 1 else None,
                      target_name=rows[0].title if len(rows) == 1 else None,
                      details=[("department", dept or rules.GENERAL), ("added", len(rows)),
                               ("files", ", ".join(m.name for m in rows)), *said[:1]])
    return {"added": len(rows), "rows": [_m_dict(m) for m in rows]}


@router.post("/parts")
def add_material_part(parsed: dict = Depends(appeal_body), db: Session = Depends(get_db),
                      payload: dict = Depends(PAGE)):
    """One piece of a file too big for a single archive document: `upload` (the
    browser's key for this upload), `seq` (1 … n), `name` (the file's own) and
    the bytes. Stored in the archive channel at once; sending a piece again
    replaces it, so a retry after a lost answer is safe. The material itself
    appears only when the upload is completed."""
    _require_admin(db, payload)
    fields = parsed.get("fields") or {}
    uploads = list(parsed.get("files") or [])
    key = _upload_key(fields.get("upload"))
    try:
        seq = int(fields.get("seq"))
    except (TypeError, ValueError):
        seq = 0
    most = rules.material_part_count(rules.MAX_MATERIAL_MB * 1024 * 1024)
    if not 1 <= seq <= most or len(uploads) != 1:
        _refuse(400, "bad_part", "A piece is one file with its number.")
    up = uploads[0]
    up.file.seek(0)
    data = up.file.read(rules.MATERIAL_PART_BYTES + 1)
    if not data or len(data) > rules.MATERIAL_PART_BYTES:
        _refuse(400, "bad_part", "A piece is empty or too large.")
    row = db.query(AssessmentMaterialPart).filter(
        AssessmentMaterialPart.upload == key, AssessmentMaterialPart.seq == seq).first()
    if row is not None and row.material_id is not None:
        _refuse(409, "upload_done", "This upload is already complete.")
    name = leader_appeal_chat.safe_name(fields.get("name"))
    got = leader_appeal_chat.relay_file(data, f"{name[:100]}.part{seq:03d}")
    if not got:
        _refuse(502, "store_failed", "The piece could not be stored — send it again.")
    if row is None:
        row = AssessmentMaterialPart(upload=key, seq=seq, size=0, file_id="")
        db.add(row)
    row.size, row.file_id, row.tg_message_id, row.created_by = len(data), got[0], got[1], _who(payload)
    try:
        db.commit()
    except IntegrityError:        # the same piece sent twice at once: the other one stands
        db.rollback()
    return {"seq": seq, "size": len(data)}


@router.post("/complete")
def complete_material(body: dict = Body(...), db: Session = Depends(get_db),
                      payload: dict = Depends(PAGE)):
    """Turn an upload in pieces into a material: `upload`, the file's `name`
    and `size`, and the `department` / `title` / `note` a one-request upload
    takes. Refused until the stored pieces are exactly the file — every piece
    present and full, the last one the remainder (409 `upload_incomplete` +
    `missing`), so a material can never be listed with a hole in it."""
    _require_admin(db, payload)
    key = _upload_key(body.get("upload"))
    try:
        size = int(body.get("size"))
    except (TypeError, ValueError):
        size = 0
    if size <= 0:
        _refuse(400, "bad_file", "The file is empty.")
    if size > rules.MAX_MATERIAL_MB * 1024 * 1024:
        _refuse(413, "file_too_big", f"The file is larger than {rules.MAX_MATERIAL_MB} MB.")
    dept = _m_department(body.get("department"))
    keys = _m_targets(body.get("targets"))
    name = leader_appeal_chat.safe_name(body.get("name"))
    parts = (db.query(AssessmentMaterialPart)
             .filter(AssessmentMaterialPart.upload == key).order_by(AssessmentMaterialPart.seq).all())
    if any(p.material_id is not None for p in parts):
        _refuse(409, "upload_done", "This upload is already complete.")
    missing = rules.material_parts_missing(size, [(p.seq, p.size) for p in parts])
    if missing is None or missing:
        _refuse(409, "upload_incomplete", "Some pieces of the file did not arrive.", missing=missing or [])
    m = AssessmentMaterial(department=dept, title=rules.material_title(_clean(body.get("title"), rules.MAX_MATERIAL_TITLE), name),
                           note=_clean(body.get("note"), rules.MAX_MATERIAL_NOTE) or None,
                           name=name, mime=mimetypes.guess_type(name)[0] or "application/octet-stream",
                           size=size, file_id="", created_by=_who(payload))
    db.add(m)
    db.flush()
    for p in parts:
        p.material_id = m.id
    said = _address(db, m, keys)
    # Pieces of uploads nobody completed — a closed tab, a lost connection.
    db.query(AssessmentMaterialPart).filter(
        AssessmentMaterialPart.material_id.is_(None),
        AssessmentMaterialPart.created_at < _now() - timedelta(days=1)).delete(synchronize_session=False)
    db.commit()
    action_log.enrich(target_kind="assessment_material", target_id=str(m.id), target_name=m.title,
                      details=[("department", dept or rules.GENERAL), ("added", 1), ("files", m.name),
                               ("size", size), ("parts", len(parts)), *said[:1]])
    return _m_dict(m)


def _m_url(value) -> tuple[str, str]:
    try:
        return rules.material_url(value)
    except ValueError:
        _refuse(400, "bad_url", "This is not a web link.")


@router.post("/link")
def add_material_link(body: dict = Body(...), db: Session = Depends(get_db),
                      payload: dict = Depends(PAGE)):
    """A material that is a LINK — a video or a file kept on a drive: `url`
    (http / https), a `title` (required: a link has no name of its own to fall
    back on), and the `department` / `note` / `targets` a file takes. Nothing
    is fetched or stored but the address."""
    _require_admin(db, payload)
    url, host = _m_url(body.get("url"))
    title = _clean(body.get("title"), rules.MAX_MATERIAL_TITLE)
    if not title:
        _refuse(400, "title_required", "The material needs a title.")
    dept = _m_department(body.get("department"))
    keys = _m_targets(body.get("targets"))
    m = AssessmentMaterial(department=dept, title=" ".join(title.split()),
                           note=_clean(body.get("note"), rules.MAX_MATERIAL_NOTE) or None,
                           name=host[:255], url=url, file_id="", created_by=_who(payload))
    db.add(m)
    db.flush()
    said = _address(db, m, keys)
    db.commit()
    action_log.enrich(target_kind="assessment_material", target_id=str(m.id), target_name=m.title,
                      details=[("department", dept or rules.GENERAL), ("added", 1), ("link", host), *said[:1]])
    return _m_dict(m)


@router.put("/{mid}")
def edit_material(mid: int, body: dict = Body(...), db: Session = Depends(get_db),
                  payload: dict = Depends(PAGE)):
    """Rename a material, move it to another department, rewrite its note,
    choose who sees it (`targets`; a key left out is left alone). A file itself
    is never replaced — a new version is a new upload; a LINK's address may be
    changed (`url`), and only a link has one."""
    _require_admin(db, payload)
    m = _material(db, mid)
    dept = _m_department(body["department"]) if "department" in body else m.department
    title = _clean(body.get("title", m.title), rules.MAX_MATERIAL_TITLE)
    if not title:
        _refuse(400, "title_required", "The material needs a title.")
    note = (_clean(body["note"], rules.MAX_MATERIAL_NOTE) or None) if "note" in body else m.note
    keys = _m_targets(body.get("targets"))
    url, name = m.url, m.name
    if "url" in body and body["url"] != m.url:
        if not m.url:
            _refuse(400, "not_a_link", "A file's link cannot be set — add the link as a material of its own.")
        url, name = _m_url(body["url"])
        name = name[:255]
    changes = [(f, o, n) for f, o, n in (("department", m.department or rules.GENERAL, dept or rules.GENERAL),
                                         ("title", m.title, title), ("note", m.note, note),
                                         ("link", m.url, url)) if o != n]
    m.department, m.title, m.note, m.url, m.name = dept, title, note, url, name
    said = _address(db, m, keys)
    if changes or said:
        m.updated_at, m.updated_by = _now(), _who(payload)
    db.commit()
    action_log.enrich(target_kind="assessment_material", target_id=str(m.id), target_name=m.title,
                      changes=changes, details=said)
    return _m_dict(m)


@router.delete("/{mid}")
def delete_material(mid: int, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """Take a material off the list (its pieces go with it — ON DELETE
    CASCADE). Its copy in the archive channel stays where every archived file
    stays; nothing here points at it any more."""
    _require_admin(db, payload)
    m = _material(db, mid)
    was = {"target_id": str(m.id), "target_name": m.title,
           "details": [("department", m.department or rules.GENERAL), ("file", m.name), ("size", m.size)]}
    audience.forget_opens(db, m)
    db.delete(m)
    db.commit()
    action_log.enrich(target_kind="assessment_material", **was)
    return {"ok": True}


@router.get("/{mid}/file")
def material_file(mid: int, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """The file itself, always as a DOWNLOAD behind `nosniff` — an uploaded
    page or SVG must never run in our own origin. One archive document, or the
    pieces of a file too big to be one, in order. Whoever the material is
    shown to."""
    m = _readable(db, payload, mid)
    out = stream_file(db, m)
    audience.record_open(db, payload, audience.subject_of(m))
    return out


def stream_file(db: Session, m: AssessmentMaterial):
    """`material_file`'s bytes, for a caller already allowed to read `m` — the
    public «Ta'lim» link downloads through it too (routers/education_public.py)."""
    if m.url:
        _refuse(409, "is_link", "This material is a link — open it instead.")
    from app.routers.leader_tasks import _stream_tg_file, _stream_tg_parts
    mime = m.mime or "application/octet-stream"
    if not m.file_id:        # kept in pieces: the same bytes, stitched in order
        ids = [fid for (fid,) in db.query(AssessmentMaterialPart.file_id)
               .filter(AssessmentMaterialPart.material_id == m.id)
               .order_by(AssessmentMaterialPart.seq).all()]
        if not ids:
            raise HTTPException(status_code=404, detail={"code": "not_found", "message": "File not found."})
        return _stream_tg_parts(ids, name=m.name, mime=mime, size=m.size)
    return _stream_tg_file(m.file_id, name=m.name, mime=mime, download=True)


@router.post("/{mid}/send")
def send_material(mid: int, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """Put the file into the caller's own Telegram chat, under its title and
    note — a mini app's WebView has no downloads folder, and a chat is where a
    file is forwarded to a candidate from. A link material goes as a message:
    its title, its note, the address. Whoever the material is shown to, into
    their own chat only — nothing here sends to anybody else."""
    m = _readable(db, payload, mid)
    if not m.file_id and not m.url:
        _refuse(409, "too_big_to_send", "The bot cannot send a file this large — download it in a browser.")
    tid = _tg(payload)
    if not tid:
        _refuse(400, "no_chat", "No Telegram chat to send to.")
    caption = m.title if not m.note else f"{m.title}\n\n{m.note}"
    try:
        from app.telegram_bot import bot
        if m.url:        # a link: one message, the address on its own last line
            bot.send_message(tid, f"{caption[:1500]}\n\n{m.url}")
        else:
            bot.send_document(tid, m.file_id, caption=caption[:1024])
    except Exception:
        _refuse(502, "send_failed", "Telegram did not accept the file — open the bot and try again.")
    action_log.enrich(target_kind="assessment_material", target_id=str(m.id), target_name=m.title)
    if not m.url:        # inside Telegram this IS how a file is opened; a link is opened by its address
        audience.record_open(db, payload, audience.subject_of(m))
    return {"ok": True}
