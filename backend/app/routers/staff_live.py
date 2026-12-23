"""The LIVE «Verifix to'g'irlash» API — /staff's live days, over Verifix.

From `live_day.LIVE_FROM` (2026-10-06) /staff reads every shift-day through
these doors (`TODAY_STAFF_API` in `context/StaffApiContext.jsx`), and so does
/daily. Every door here is the twin of a /api/staff door — same path under
`/api/staff-live`, same request and response shapes, same rights per role (own
unit for a supervisor, shift ∩ plant for a shift-manager). What differs:

* **the source** — a unit's day is the stored live Verifix read laid out by
  `services/live_staff` (a job reads Verifix every minute), never `attendance`;
* **a worker is a Verifix `employee_id`**, so every picker sends ids, not names
  (`worker_names` on the deletion door carries them too — it is the row key);
* **nothing is applied** — an approved document is read on every request, so
  an approve, an un-post or a delete writes the document and nothing else; the
  brigadir's close copies the finished day into `attendance` + `DayApproval`
  (`services/live_projection`);
* **who may be exchanged or re-titled**: only a worker who CAME (has a clock-in),
  whether still inside or already gone (the operator, 2026-10-04).

It also carries the Telegram one-tap approval CARDS for a draft document and a
brigadir's deletion batch (`approvals.send_live_document_to_admins` /
`send_live_batch_to_admins`, callback codes `lv` / `lb`), retired on every
decision path here through `_retire` / `_forget` / `_settle_batch_card`, and the
bell queue's items. The documents live in their own tables — `live_documents` /
`live_document_history` / `live_deletions` / `live_placements` /
`live_day_closes`. These doors were built first for the lab page `/staff-live`
(2026-10-04), retired on 2026-10-06 once /staff read live days itself; its page
key went with it, and every door is gated on /staff's.
"""
import logging
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, text
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app import identity
from app.capabilities import (
    CAP_ATTENDANCE_DELETE, CAP_DAY_REOPEN, CAP_DOCUMENTS_APPROVE, CAP_REQUESTS_APPROVE,
    cap_scope, has_cap, is_admin_or, page_admin, page_scope_is_all, profile_unit_ids,
    scope_is_all, tab_cap,
)
from app.database import get_db
from app.models import (
    Admin, DayApproval, ExchangeTask, LiveAllLeftNotice, LiveClockFix, LiveDayClose, LiveDeletion,
    LiveDocument, LiveDocumentHistory, LivePlacement, LiveVerifixRead, Manager,
)
from app.notify_ctx import notifications_suppressed
from app.permissions import get_page_access, require_page
from app.services import factory_scope
from app.services import (
    action_log, close_window, live_day, live_projection, live_staff, shift_scope, unit_twins,
    verifix_live,
)
from app.xlsx_delivery import deliver_xlsx

router = APIRouter(prefix="/api/staff-live", tags=["staff-live"])
log = logging.getLogger(__name__)
# /staff reads its live days through these doors, so whoever may open /staff
# may call them (with /staff's rights per role).
_page_of = require_page("staff")

# One brigadir, a unit on EACH shift (`services/unit_twins` — Artikova Masuda,
# 2026-12-18): her login is pinned to ONE unit, and «1-smena / 2-smena» on /staff
# picks which of her units the page works on. The pick rides on every request of
# the page as this header (`utils/actingUnit.js`), so every door below — reads,
# documents, the close, the clock fix, the placement — answers for that unit
# exactly as it would for a brigadir signed in to it. Honoured only for a
# supervisor and only for a TWIN of her own unit; anything else is refused.
ACTING_HEADER = "X-Acting-Unit"


def _page(request: Request, caller: dict = Depends(_page_of),
          db: Session = Depends(get_db)) -> dict:
    raw = request.headers.get(ACTING_HEADER)
    if not raw or caller.get("role") != "supervisor":
        return caller
    try:
        want = int(raw)
    except ValueError:
        raise HTTPException(status_code=400, detail="Bad unit")
    own = caller.get("role_id")
    if not own or want == own:
        return caller
    if want not in unit_twins.twin_ids(db, own):
        raise HTTPException(status_code=403, detail="Not your unit")
    return {**caller, "role_id": want, "acting_for": own}

_HHMM = re.compile(r"^\s*([01]?\d|2[0-3])\s*[:.\-]\s*([0-5]\d)\s*$")
# /staff's bound: a draft dated longer ago cannot be posted (staff.STALE_APPROVE_DAYS).
STALE_APPROVE_DAYS = 14
DOC_TYPES = ("people_exchange", "role_change")


# ── who is asking, and what they may see ─────────────────────────────────────

def _tg(caller: dict) -> int:
    return int(caller["sub"])


def _who(caller: dict) -> str:
    return caller.get("full_name") or caller.get("username") or str(caller.get("sub") or "")


def _sees_all(db: Session, caller: dict) -> bool:
    """A personal page grant at "all" widens a supervisor to every unit (the
    /staff rule, `staff._staff_sees_all`); admins always pass."""
    return any(page_scope_is_all(db, caller, p) for p in ("staff", "daily"))


def _adm(db: Session, caller: dict) -> bool:
    """`staff._staff_admin`: an admin, or a page admin grant on /staff or /daily.
    The doors with a dedicated grant keep asking that grant."""
    return page_admin(db, caller, "staff")   # /daily runs on the same endpoints


def _visible(db: Session, caller: dict) -> Optional[list[int]]:
    """Units the caller may read. None = every unit (admin / grant at "all")."""
    role, rid = caller.get("role"), caller.get("role_id")
    # A top-manager pinned to one plant reads that plant's units (2026-11-26).
    plant = factory_scope.viewer_unit_ids(db, caller)
    if plant is not None:
        return plant
    if role == "admin" or _sees_all(db, caller):
        return None
    if role == "supervisor":
        return [rid] if rid else []
    if role == "shift-manager":
        return shift_scope.unit_ids(db, rid)
    return []


def _read_unit(db: Session, caller: dict, manager_id: Optional[int]) -> int:
    """The unit a read targets — a supervisor is pinned to their own unless a
    grant at "all" widens them (`staff._staff_target_manager`)."""
    mid = manager_id
    if caller.get("role") == "supervisor" and not (manager_id and _sees_all(db, caller)):
        mid = caller.get("role_id")
    if not mid:
        raise HTTPException(status_code=400, detail="manager_id required")
    vis = _visible(db, caller)
    if vis is not None and mid not in vis:
        raise HTTPException(status_code=403, detail="Not allowed for this manager")
    return mid


def _caller_units(db: Session, caller: dict) -> Optional[list[int]]:
    return profile_unit_ids(db, identity.viewer_profile_key(db, caller))


def _cap_covers(db: Session, caller: dict, capability: str, manager_id: Optional[int]) -> bool:
    """An admin, or a grant that reaches the unit (`staff._cap_covers_unit`)."""
    if caller.get("role") == "admin":
        return True
    scope = cap_scope(db, caller, capability)
    if scope is None:
        return False
    if scope == "all":
        return True
    units = _caller_units(db, caller)
    return units is None or manager_id in units


def _day_of(raw: Optional[str]) -> Optional[date]:
    if not raw:
        return None
    try:
        return date.fromisoformat(str(raw)[:10])
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")


def _hhmm(raw: Optional[str]) -> Optional[str]:
    m = _HHMM.match(str(raw or ""))
    return f"{int(m.group(1)):02d}:{m.group(2)}" if m else None


def _closed(db: Session, mid: int, d: date) -> Optional[LiveDayClose]:
    return db.query(LiveDayClose).filter(LiveDayClose.manager_id == mid,
                                         LiveDayClose.day == d).first()


def _assert_open(db: Session, mid: int, d: date) -> None:
    if _closed(db, mid, d):
        raise HTTPException(status_code=409,
                            detail="Day is closed — changes can no longer be submitted for this date")


def _units(db: Session) -> dict:
    return {m.id: m for m in db.query(Manager).all()}


def _unit_name(db: Session, mid: Optional[int]) -> Optional[str]:
    m = db.query(Manager).filter(Manager.id == mid).first() if mid else None
    return m.name if m else None


# ── the unit's day ───────────────────────────────────────────────────────────

class _NoDay(HTTPException):
    """The day could not be built (no Verifix login, the read failed …)."""

    def __init__(self, rd: dict):
        code = rd.get("error")
        status = (400 if code == "future"
                  else 409 if code in ("not_configured", "no_cells", "no_unit", "busy") else 424)
        super().__init__(status_code=status, detail={
            "code": code, "message": rd.get("message") or code})


def _build(db: Session, mid: int, d: Optional[date], force: bool = False):
    """(read, ctx, unit day) — or raise `_NoDay`."""
    rd = verifix_live.day_read(db, mid, d, force=force)
    if rd.get("error"):
        raise _NoDay(rd)
    ctx = live_staff.load(db, rd["day"], rd["directory"], rd["store"], rd["now"], with_off=True)
    return rd, ctx, live_staff.unit_day(ctx, mid)


def _named(ud: dict) -> dict:
    """employee id → the worker's primary row on this unit's day."""
    return {r["employee_id"]: r for r in ud["workers"] if r.get("split_of") is None}


# ── notifications ────────────────────────────────────────────────────────────
# Bell + Telegram DM, only to people who can open /staff
# (`live_staff.can_open`) — a notice must never open onto «no access».

def _notify(db: Session, nkey: str, params: dict, *, units: tuple = (), admins: bool = True,
            supervisors: tuple = (), profiles: tuple = (), actor: Optional[int] = None,
            subject=None, ntype: str = "info", dm_skip: tuple = (),
            admins_bell_only: bool = False) -> None:
    """One bell row per addressed PROFILE + a DM per holder (the
    `_notify_all_parties` shape): admins, the shift-managers answerable for
    `units`, the supervisors of `supervisors`, and any `profiles`; the actor's
    own profile is skipped. `dm_skip` are Telegram ids that keep the bell row
    but get NO DM — they were just handed the one-tap card about the same
    request (/staff's `admin_dm=False`). Never raises — a notice must not undo
    a decision."""
    if notifications_suppressed():
        return
    try:
        from app.routers.staff import _get_user_lang, _mk_notif, _mk_notif_tg, _notify as bell
        from app.services import notification_center as notif_center
        keys: set = set(profiles)
        admin_keys: set = set()
        if admins and not notif_center.admin_quiet(nkey, params):
            admin_keys = {identity.profile_key("admin", a.profile_id)
                          for a in db.query(Admin).all() if a.profile_id}
            keys |= admin_keys
        # Only notices that wait on them (`shift_scope.sm_told`, 2026-11-11).
        for u in (units if shift_scope.sm_told(nkey, params) else ()):
            keys |= {identity.profile_key("shift-manager", rid)
                     for rid in shift_scope.role_ids_for_unit(db, u)}
        keys |= {identity.profile_key("supervisor", s) for s in supervisors if s}
        keys.discard(None)
        access = get_page_access(db)
        actor_keys = set()
        if actor:
            from app.models import TelegramUserRole
            for r in db.query(TelegramUserRole).filter(TelegramUserRole.telegram_id == actor,
                                                       TelegramUserRole.status == "approved").all():
                actor_keys.add(r.profile_key or identity.role_row_profile_key(db, r))
        dmed: set = set()
        sends: list = []
        for key in sorted(k for k in keys if live_staff.can_open(db, k, access)):
            if key in actor_keys:
                continue
            holders = identity.notice_holders(db, key)
            if not holders:
                bell(db, None, type=ntype, nkey=nkey, params=params, profile=key, subject=subject)
                continue
            bell(db, holders[0], type=ntype, dm=False, nkey=nkey, params=params,
                 profile=key, subject=subject)
            # A live day's close reaches the admins as ONE line per shift
            # (ruling 18, `verifix_live._shift_summaries`) — the bell row stays.
            if admins_bell_only and key in admin_keys:
                continue
            if notif_center.telegram_muted(db, key, nkey):
                continue
            for tid in holders:
                if tid == actor or tid in dmed or tid in dm_skip:
                    continue
                dmed.add(tid)
                lang = _get_user_lang(db, tid)
                title, body = _mk_notif(nkey, params, lang)
                sends.append((tid, title, body, _mk_notif_tg(nkey, params, lang)))
        db.commit()
        # The DMs go out AFTER the answer, one Telegram round-trip each: sent
        # inline they held the press for seconds per recipient (a bulk approval
        # took 12 s, a day close 17.6 s — the 2026-10-07 «Server was slow» DM).
        if sends:
            from app.services import tg_later
            tg_later.run(_send_dms, nkey, sends)
    except Exception:  # noqa: BLE001 — a notice that fails must not undo the decision
        db.rollback()
        log.exception("staff-live: notification %s failed", nkey)


def _send_dms(nkey: str, sends: list) -> None:
    """`_notify`'s DMs, on `tg_later`'s thread — every message built before
    the commit, so nothing here reads the request's session."""
    from app.telegram_bot import send_tg_notification
    for tid, title, body, html in sends:
        try:
            send_tg_notification(tid, title, body, html=html)
        except Exception:  # noqa: BLE001
            log.exception("staff-live: DM %s to %s failed", nkey, tid)


def _creator_profile(db: Session, doc: LiveDocument) -> Optional[str]:
    if doc.created_by_role == "supervisor":
        return identity.profile_key("supervisor", doc.manager_id)
    from app.models import TelegramUserRole
    r = (db.query(TelegramUserRole)
         .filter(TelegramUserRole.telegram_id == doc.created_by_telegram_id,
                 TelegramUserRole.role == doc.created_by_role,
                 TelegramUserRole.status == "approved").first())
    return (r.profile_key or identity.role_row_profile_key(db, r)) if r else None


def _time_span(pl: dict) -> str:
    """«10:00», «10:00–12:00», or «…–12:00» for a return from each arrival."""
    t, r = pl.get("transfer_time") or "", pl.get("return_time") or ""
    if not t and not r:
        return ""
    return (t or "…") + (f"–{r}" if r else "")


def _doc_params(doc: LiveDocument) -> dict:
    pl = doc.payload or {}
    target = (pl.get("target_manager_name") if pl.get("target_type") == "supervisor"
              else pl.get("task_name")) or "—"
    return {"actor_name": doc.created_by_name or "", "count": len(pl.get("employees") or []),
            "target": target,
            "target_kind": "supervisor" if pl.get("target_type") == "supervisor" else "task",
            "new_role": pl.get("new_role") or "", "date": doc.day,
            # A line whose one value is blank is dropped — a whole-day move.
            # «…–12:00» = from each worker's own arrival until the return.
            "time": _time_span(pl)}


def _notify_doc(db: Session, doc: LiveDocument, event: str, actor: int) -> None:
    pl = doc.payload or {}
    exch = doc.doc_type == "people_exchange"
    nkey = {
        ("people_exchange", "created"): "live_exchange_created",
        ("people_exchange", "approved"): "live_exchange_approved",
        ("people_exchange", "cancelled"): "live_exchange_cancelled",
        ("role_change", "created"): "live_role_change_new",
        ("role_change", "approved"): "live_role_change_approved",
        ("role_change", "cancelled"): "live_role_change_cancelled",
    }.get((doc.doc_type, event))
    if not nkey:
        return
    target = pl.get("target_manager_id") if exch and pl.get("target_type") == "supervisor" else None
    # A draft waits on its approvers; a decision is news to the units too.
    # A unit whose incoming transfers are handed to another brigadir
    # (`exchange_approver`, 2026-12-04): the draft waits on HIM, not on the
    # receiving brigadir; the decision is news to all three.
    from app.services import exchange_approver
    approver = exchange_approver.approver_unit(db, target) if target else None
    if event == "created":
        sups = (approver,) if approver else ()
    else:
        sups = tuple(dict.fromkeys(u for u in (doc.manager_id, target, approver) if u))
    carded: set = set()
    if event == "created":
        # The CARD first: whoever may decide the draft (admins, the receiving
        # supervisor, a documents grantee who can open the page) gets the
        # one-tap card, keeps the bell row and is spared a second DM about it
        # (`dm_skip`). A card that fails costs the card, never the notice.
        try:
            from app.approvals import send_live_document_to_admins
            carded = set(send_live_document_to_admins(db, doc) or ())
        except Exception:  # noqa: BLE001
            db.rollback()
            log.exception("staff-live: approval card for document %s failed", doc.id)
    # A decision is news to whoever holds «Ko'chirish so'rovlarini ko'rib
    # chiqish» over either end too (the operator, 2026-11-22: Abdukarimov
    # Sanjar — he gets the draft's card, so he is told how it ended). A draft
    # already reached them as the card.
    grantees = _grantee_profiles(db, doc) if event != "created" else ()
    _notify(db, nkey, _doc_params(doc), units=(doc.manager_id,), supervisors=sups,
            profiles=grantees, actor=actor, subject=("live_doc", doc.id),
            dm_skip=tuple(carded))


def _grantee_profiles(db: Session, doc: LiveDocument) -> tuple:
    """One profile per account holding CAP_DOCUMENTS_APPROVE over the document's
    sending or receiving unit (`cap_recipients`, the card's own rule) — the
    first of the account's approved profiles that can open /staff, so the
    account gets one bell row and one DM. Never raises."""
    try:
        from app.capabilities import cap_recipients
        from app.models import TelegramUserRole
        pl = doc.payload or {}
        tids = cap_recipients(db, CAP_DOCUMENTS_APPROVE, doc.manager_id,
                              pl.get("target_manager_id"))
        if not tids:
            return ()
        access = get_page_access(db)
        out: list = []
        for tid in sorted(tids):
            rows = (db.query(TelegramUserRole)
                    .filter(TelegramUserRole.telegram_id == tid,
                            TelegramUserRole.status == "approved")
                    .order_by(TelegramUserRole.id).all())
            for r in rows:
                key = r.profile_key or identity.role_row_profile_key(db, r)
                if key and live_staff.can_open(db, key, access):
                    out.append(key)
                    break
        return tuple(out)
    except Exception:  # noqa: BLE001
        db.rollback()
        log.exception("staff-live: approve grantees for document %s failed", doc.id)
        return ()


# ── the Telegram cards (`app.approvals`, codes lv / lb) ──────────────────────
# A draft document and a brigadir's deletion batch each put a one-tap card in
# front of whoever may decide them. Every decision path on this page retires
# the card — AFTER its commit, never inside the transaction, because
# `edit_admin_notices` opens a session of its own. All three never raise: a
# card that cannot be edited must not undo the decision it reports.

def _retire(kind: str, ref, status: str, who: Optional[str]) -> None:
    """Edit every recipient's card for (kind, ref) with the outcome and drop
    its buttons; the notices are forgotten with it. Runs on `tg_later`'s
    thread, after the answer: one Telegram edit per chat holding the card, and
    a bulk approval retires a card per document. A card tapped meanwhile finds
    its record already decided and says so."""
    from app.services import tg_later
    tg_later.run(_retire_now, kind, str(ref), status, who or None)


def _retire_now(kind: str, ref: str, status: str, who: Optional[str]) -> None:
    try:
        from app.approvals import edit_admin_notices
        edit_admin_notices(kind, ref, status, who)
    except Exception:  # noqa: BLE001
        log.exception("staff-live: could not retire the %s card %s", kind, ref)


def _resend_card(doc_id: int) -> None:
    """A draft was EDITED: send it a fresh one-tap card (its old one is retired
    by the `_retire` queued just before). On `tg_later`'s thread, in order behind
    that retire — `edit_admin_notices` works on every notice of (kind, ref), so
    a card sent first would be retired the moment it arrived."""
    from app.services import tg_later
    tg_later.run(_resend_card_now, int(doc_id))


def _resend_card_now(doc_id: int) -> None:
    try:
        from app.approvals import send_live_document_to_admins
        from app.database import SessionLocal
        with SessionLocal() as db:
            doc = db.query(LiveDocument).filter_by(id=doc_id).first()
            # decided meanwhile → its decision retires cards; nothing to put up
            if doc is not None and doc.status == "draft":
                send_live_document_to_admins(db, doc)
    except Exception:  # noqa: BLE001
        log.exception("staff-live: could not send the edited document %s a fresh card", doc_id)


def _forget(kind: str, ref) -> None:
    """Drop the tracked cards for (kind, ref) without editing them — the record
    itself is gone (a deleted document), so there is no outcome to print. On
    `tg_later`'s thread, in order behind any `_retire` before it."""
    from app.services import tg_later
    tg_later.run(_forget_now, kind, str(ref))


def _forget_now(kind: str, ref: str) -> None:
    try:
        from app.approvals import forget_notices
        forget_notices(kind, ref)
    except Exception:  # noqa: BLE001
        log.exception("staff-live: could not forget the %s card %s", kind, ref)


def _settle_batch_card(db: Session, token: Optional[str], who: Optional[str]) -> None:
    """Once NOTHING in a deletion batch is pending, retire its card with the
    batch's outcome as `list_documents` prints it — «approved» when any row
    was applied (approved / undone), else «rejected». A batch still waiting on
    some of its rows keeps its card. A live row always carries a batch id, so
    a card's ref is always the uuid; a `solo-` token names no card."""
    if not token or str(token).startswith("solo-"):
        return
    statuses = {st for (st,) in db.query(LiveDeletion.status)
                .filter(LiveDeletion.batch_id == str(token)).all()}
    if not statuses or "pending" in statuses:
        return
    _retire("live_batch", token,
            "approved" if statuses & {"approved", "undone"} else "rejected", who)


# ── meta ─────────────────────────────────────────────────────────────────────

@router.get("/supervisors")
def list_supervisors(db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """The units this page covers — those owning a cell counted in the загрузка
    — that the caller may read (`staff.list_supervisors`'s shape)."""
    cells, units = verifix_live._registry(db)
    with_cells = {c["manager_id"] for c in cells.values() if c["manager_id"] in units}
    vis = _visible(db, caller)
    out = [{"manager_id": mid, "full_name": u["name"], "shift": u["shift"]}
           for mid, u in units.items() if mid in with_cells and (vis is None or mid in vis)]
    return sorted(out, key=lambda u: (u["shift"] or 9, u["full_name"] or ""))


@router.get("/field-options")
def field_options(db: Session = Depends(get_db), _: dict = Depends(_page)):
    """The file days' list (`staff.file_field_options`) — the titles the
    загрузка cells carry. It was Verifix's whole job directory (every job of
    the company, «1C Bukhgalter», «AI Projects Lead» …) until 2026-11-04."""
    from app.routers.staff import file_field_options
    return file_field_options(db)


@router.get("/exchange-targets")
def exchange_targets(attend_date: str, manager_id: Optional[int] = None,
                     db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """Units a worker may move INTO on the day: every unit this page covers,
    except the sender and any unit whose day is already closed. A person's two
    units are told apart by shift («Artikova Masuda · 2-smena»): under one name
    a transfer for her shift 1 went to her shift 2 (№3574, 2026-12-23)."""
    adm = _adm(db, caller)
    if caller.get("role") != "supervisor" and not adm:
        raise HTTPException(status_code=403, detail="Admin or supervisor only")
    d = _day_of(attend_date)
    sender = (caller.get("role_id") if caller.get("role") == "supervisor"
              and not (adm and manager_id) else manager_id)
    cells, units = verifix_live._registry(db, d)
    with_cells = {c["manager_id"] for c in cells.values() if c["manager_id"] in units}
    closed = {m for (m,) in db.query(LiveDayClose.manager_id).filter(LiveDayClose.day == d)}
    labels = unit_twins.shift_labels(db)
    out = [{"manager_id": mid, "full_name": labels.get(mid, u["name"]), "shift": u["shift"]}
           for mid, u in units.items() if mid in with_cells and mid != sender and mid not in closed]
    return sorted(out, key=lambda u: (u["shift"] or 9, u["full_name"] or ""))


@router.get("/tasks")
def list_tasks(db: Session = Depends(get_db), _: dict = Depends(_page)):
    """The shared task list a worker may be sent to (/staff's — one register)."""
    names = [t.name for t in db.query(ExchangeTask).filter(ExchangeTask.active.is_(True))
             .order_by(func.lower(ExchangeTask.name)).all()]
    return {"tasks": names}


class TaskDeleteBody(BaseModel):
    name: str


@router.post("/tasks/delete")
def delete_task(body: TaskDeleteBody, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """Admin-only, the same soft removal as /staff's (it is one shared list)."""
    if not _adm(db, caller):
        raise HTTPException(status_code=403, detail="Admin only")
    name = (body.name or "").strip()
    t = db.query(ExchangeTask).filter(ExchangeTask.name == name).first()
    if not t or not t.active:
        raise HTTPException(status_code=404, detail="Task not found")
    t.active = False
    db.commit()
    action_log.enrich(target_kind="task", target_id=t.id, target_name=name,
                      details=[("task", name)], changes=[("enabled", True, False)])
    return {"ok": True}


# ── the day the page opens on ────────────────────────────────────────────────

def _unit_today(db: Session, mid: int) -> tuple[date, int]:
    """THE unit's shift-day on the clock, and the seconds until its next one
    opens — 404 for a unit that does not exist (no shift is ever assumed)."""
    unit = db.query(Manager).filter(Manager.id == mid).first()
    if not unit:
        raise HTTPException(status_code=404, detail="Unit not found")
    now = datetime.now(verifix_live.TZ)
    fr = verifix_live.day_frame(db, unit.shift, now)
    nxt = datetime.fromisoformat(fr["next_start_at"])
    return date.fromisoformat(fr["day"]), max(0, int((nxt - now).total_seconds()))


@router.get("/twins")
def my_twins(db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """The units a brigadir with a unit on each shift switches between on
    /staff (`unit_twins`): ``{"own", "units": [{id, shift, name}]}`` — empty
    `units` for everybody else (one unit, or not a supervisor)."""
    if caller.get("role") != "supervisor":
        return {"own": None, "units": []}
    own = caller.get("acting_for") or caller.get("role_id")
    us = unit_twins.twins(db, own)
    return {"own": own,
            "units": [{"id": m.id, "shift": m.shift, "name": m.name} for m in us]
            if len(us) > 1 else []}


@router.get("/live-from")
def live_from(_: dict = Depends(_page)):
    """The first shift-day /staff reads live (`live_day.LIVE_FROM`) and today on
    the plant's clock — what tells the page which source a day it shows has."""
    return {"live_from": live_day.iso(), "today": verifix_live.now_local().date().isoformat()}


@router.get("/today")
def unit_today(manager_id: Optional[int] = None, db: Session = Depends(get_db),
               caller: dict = Depends(_page)):
    """The unit's shift-day on the clock — the day the page opens on. The
    browser cannot say it: the plant runs on Tashkent's clock, and a night
    unit's day is yesterday's date until its next shift opens. `next_in_s`
    is when that changes, so the page asks again then instead of polling.
    Reads nothing from Verifix."""
    mid = _read_unit(db, caller, manager_id)
    d, next_in = _unit_today(db, mid)
    return {"manager_id": mid, "date": d.isoformat(), "next_in_s": next_in}


# ── attendance (the Workers tab) ─────────────────────────────────────────────

@router.get("/attendance")
def get_attendance(attend_date: Optional[str] = None, manager_id: Optional[int] = None,
                   force: bool = False, db: Session = Depends(get_db),
                   caller: dict = Depends(_page)):
    """The unit's live day in /staff's `GET /attendance` shape, plus `live` —
    what only a live source can say (the read's age, the counts, the close).
    `force` = «Verifix'dan yangilash» (any day, past ones too): the unit read
    from Verifix now, the directory with it (`day_read(fresh_dir=…)`)."""
    mid = _read_unit(db, caller, manager_id)
    d = _day_of(attend_date)
    # A CLOSED past day's copy froze when the next shift opened (ruling 13):
    # re-reading it would set the table against the загрузка it was copied
    # into. Reopening it is the way to read it again (the close re-reads).
    if force and d is not None and d < _unit_today(db, mid)[0] and _closed(db, mid, d):
        force = False
    rd = verifix_live.day_read(db, mid, d, force=force, fresh_dir=force)
    if rd.get("error"):
        return {"manager_id": mid, "manager_name": _unit_name(db, mid), "error": rd["error"],
                "message": rd.get("message"), "workers": [], "cells": [], "extra_hours": 0}
    day = rd["day"]
    ctx = live_staff.load(db, day, rd["directory"], rd["store"], rd["now"], with_off=True)
    ud = live_staff.unit_day(ctx, mid)
    close_rec = _closed(db, mid, day)
    notice = (db.query(LiveAllLeftNotice)
              .filter(LiveAllLeftNotice.manager_id == mid, LiveAllLeftNotice.day == day).first())
    pending = live_staff.pending_count(db, mid, day)
    unplaced = live_staff.unplaced(ud["workers"])
    is_admin = _adm(db, caller)
    workers = ud["workers"] if is_admin else [{k: v for k, v in r.items() if k != "raw"}
                                              for r in ud["workers"]]
    formula = ctx.formula
    return {
        "manager_id": mid, "manager_name": rd["unit"]["name"], "date": day.isoformat(),
        "workers": workers,
        "cells": live_staff.cells_catalog(db, ctx, mid, ud["workers"]),
        "extra_hours": ud["extra_hours"], "extras": ud["extras"],
        "live": {
            "day": day.isoformat(), "today": rd["today"].isoformat(),
            "is_today": day == rd["today"], "shift": rd["unit"]["shift"],
            "now": live_staff._iso(rd["now"]),
            "pulled_at": live_staff._iso(rd["covered"]),
            "directory_at": live_staff._iso(rd["dir_at"]),
            "read_error": rd["read_error"],
            "auto": {"on": day == rd["today"], "every": verifix_live.HOT_S},
            "counts": ud["counts"],
            "close": live_staff.close_state(ud, day, close_rec, notice, pending),
            "needs_cell": len(unplaced),
            "formula": ({"names": formula["names"], "share": formula["share"]} if formula else None),
            "rules": {"missing_after": verifix_live.MISSING_AFTER_MIN,
                      "late_grace": verifix_live.LATE_GRACE_MIN,
                      "early_grace": verifix_live.EARLY_GRACE_MIN,
                      "min_moved_hours": live_staff.MIN_MOVED_HOURS},
            # What the read held — admins only. Nothing on screen prints it since
            # the lab page /staff-live was retired (2026-10-06); a tab still open
            # on that bundle does, so it stays for now.
            "diag": live_staff.diag(ctx, mid, ud["workers"]) if is_admin else None,
        },
    }


# ── documents ────────────────────────────────────────────────────────────────

def _scope_docs(q, caller: dict, db: Session):
    """`staff._scope_documents`: own unit + exchanges addressed TO it for a
    supervisor, shift ∩ plant for a shift-manager, everything for an admin, a
    top-manager (READ only — every write door checks its own rights, none of
    which a top-manager holds) or a documents grant at "all"."""
    plant = factory_scope.viewer_unit_ids(db, caller)
    if plant is not None:       # a top-manager pinned to one plant (2026-11-26)
        return q.filter(LiveDocument.manager_id.in_(plant or [factory_scope.NO_UNIT]))
    if scope_is_all(db, caller, CAP_DOCUMENTS_APPROVE) or _adm(db, caller):
        return q
    role, rid = caller.get("role"), caller.get("role_id")
    if role == "top-manager":
        return q
    if role == "supervisor":
        if not rid:
            return q.filter(LiveDocument.created_by_telegram_id == _tg(caller))
        from app.services import exchange_approver
        receiving = [rid] + exchange_approver.handed_in(db, rid)
        incoming = (LiveDocument.doc_type == "people_exchange") & (
            LiveDocument.payload["target_manager_id"].astext.in_([str(u) for u in receiving]))
        return q.filter((LiveDocument.manager_id == rid) | incoming)
    if role == "shift-manager":
        return q.filter(LiveDocument.manager_id.in_(shift_scope.unit_ids(db, rid) or [-1]))
    if role == "admin":
        return q
    return q.filter(LiveDocument.id < 0)


def _native_can_approve(doc: LiveDocument, caller: dict, db: Session) -> bool:
    """`staff._native_can_approve_doc`: role change → admin or shift-manager;
    exchange → to a supervisor: admin or the RECEIVING supervisor; to a task:
    admin or a shift-manager answerable for the sending unit."""
    role = caller.get("role")
    if role == "admin":
        return True
    if doc.doc_type != "people_exchange":
        return role == "shift-manager"
    pl = doc.payload or {}
    if pl.get("target_type") == "supervisor":
        from app.services import exchange_approver
        return (role == "supervisor" and caller.get("role_id") is not None
                and caller.get("role_id") == exchange_approver.approver_unit(
                    db, pl.get("target_manager_id")))
    return role == "shift-manager" and shift_scope.covers(db, caller.get("role_id"), doc.manager_id)


def _granted_over(doc: LiveDocument, caller: dict, db: Session) -> bool:
    scope = cap_scope(db, caller, CAP_DOCUMENTS_APPROVE)
    if scope is None:
        return False
    if scope == "all":
        return True
    units = _caller_units(db, caller)
    if units is None or doc.manager_id in units:
        return True
    pl = doc.payload or {}
    from app.services import exchange_approver
    return (doc.doc_type == "people_exchange"
            and exchange_approver.approver_unit(db, pl.get("target_manager_id")) in units)


def _can_approve(doc: LiveDocument, caller: dict, db: Session) -> bool:
    return _native_can_approve(doc, caller, db) or _granted_over(doc, caller, db)


def _is_creator(doc: LiveDocument, caller: dict) -> bool:
    if caller.get("role") == "supervisor" and caller.get("role_id") == doc.manager_id:
        return True
    return doc.created_by_telegram_id == _tg(caller)


def _may_reject(doc: LiveDocument, caller: dict, db: Session) -> bool:
    return (_can_approve(doc, caller, db) or caller.get("role") == "shift-manager"
            or _adm(db, caller) or _is_creator(doc, caller))


def _history(db: Session, doc: LiveDocument, action: str, caller: dict, detail: Optional[dict] = None):
    db.add(LiveDocumentHistory(document_id=doc.id, action=action, actor_telegram_id=_tg(caller),
                               actor_name=_who(caller), detail=detail))


def _exchange_approver_of(target):
    from app.services import exchange_approver
    return exchange_approver.approver_of(target)


def _serialize(doc: LiveDocument, unit_name: Optional[str] = None, detailed: bool = False,
               labels: Optional[dict] = None) -> dict:
    """`labels` (`unit_twins.shift_labels`): the receiver who runs a unit on
    each shift is named with the shift. The stored payload keeps the bare name."""
    pl = doc.payload or {}
    emps = pl.get("employees") or []
    out = {
        "id": doc.id, "doc_type": doc.doc_type, "doc_type_label": doc.doc_type,
        "manager_id": doc.manager_id, "supervisor_name": doc.supervisor_name or unit_name,
        "date": doc.day.isoformat() if doc.day else None,
        "status": doc.status, "approved": doc.status == "approved",
        "new_role": pl.get("new_role"),
        "target_type": pl.get("target_type"), "target_manager_id": pl.get("target_manager_id"),
        "approver_manager_id": _exchange_approver_of(pl.get("target_manager_id")),
        "target_manager_name": ((labels or {}).get(pl.get("target_manager_id"))
                                or pl.get("target_manager_name")),
        "task_name": pl.get("task_name"),
        "transfer_time": pl.get("transfer_time"), "return_time": pl.get("return_time"),
        "employee_count": len(emps),
        "created_by_telegram_id": doc.created_by_telegram_id,
        "created_by_name": doc.created_by_name,
        "approved_by_name": doc.approved_by_name,
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
        "approved_at": doc.approved_at.isoformat() if doc.approved_at else None,
    }
    if detailed:
        out["employees"] = emps
        out["payload"] = pl
    return out


def _log_doc(doc: LiveDocument, changes: Optional[list] = None) -> dict:
    pl = doc.payload or {}
    names = [e.get("worker_name") or "" for e in pl.get("employees") or []]
    details = [("doc_type", doc.doc_type), ("unit", doc.supervisor_name or "—"),
               ("date", str(doc.day))]
    if pl.get("target_type"):
        details.append(("target", pl.get("target_manager_name") or pl.get("task_name") or "—"))
    if pl.get("transfer_time") or pl.get("return_time"):
        details.append(("time", _time_span(pl)))
    if pl.get("new_role"):
        details.append(("role", pl["new_role"]))
    if names:
        details.append(("workers", f"{len(names)}: " + ", ".join(names[:10])
                        + (f" +{len(names) - 10}" if len(names) > 10 else "")))
    return {"target_kind": "live_document", "target_id": doc.id,
            "target_name": names[0] if len(names) == 1 else None,
            "unit_id": doc.manager_id, "unit_name": doc.supervisor_name, "day": doc.day,
            "details": details, "changes": list(changes or [])}


def _scope_deletions(caller: dict, db: Session) -> list:
    q = db.query(LiveDeletion)
    plant = factory_scope.viewer_unit_ids(db, caller)
    if plant is not None:       # a top-manager pinned to one plant (2026-11-26)
        q = q.filter(LiveDeletion.manager_id.in_(plant or [factory_scope.NO_UNIT]))
    elif not (scope_is_all(db, caller, CAP_REQUESTS_APPROVE) or _adm(db, caller)):
        role, rid = caller.get("role"), caller.get("role_id")
        if role == "supervisor":
            q = q.filter(LiveDeletion.manager_id == rid) if rid else \
                q.filter(LiveDeletion.supervisor_telegram_id == _tg(caller))
        elif role == "shift-manager":
            q = q.filter(LiveDeletion.manager_id.in_(shift_scope.unit_ids(db, rid) or [-1]))
        elif role not in ("admin", "top-manager"):   # a top-manager reads, never decides
            return []
    return q.order_by(LiveDeletion.day.desc(), LiveDeletion.id).all()


def _since(raw: Optional[str]) -> Optional[date]:
    """/staff asks for its live days only (`since` = `live_day.LIVE_FROM`):
    the lab page's test filings of the days before are not /staff's register."""
    return _day_of(raw) if raw else None


@router.get("/documents")
def list_documents(since: Optional[str] = None, db: Session = Depends(get_db),
                   caller: dict = Depends(_page)):
    """Documents + deletion batches, newest first (`staff.list_documents`)."""
    names = {m.id: m.name for m in db.query(Manager).all()}
    lo = _since(since)
    q = _scope_docs(db.query(LiveDocument), caller, db)
    if lo:
        q = q.filter(LiveDocument.day >= lo)
    labels = unit_twins.shift_labels(db)
    docs = [_serialize(d, names.get(d.manager_id), labels=labels) for d in
            q.order_by(LiveDocument.created_at.desc()).all()]
    batches: dict = defaultdict(list)
    for r in _scope_deletions(caller, db):
        if lo and r.day < lo:
            continue
        batches[r.batch_id or f"solo-{r.id}"].append(r)
    items = []
    for key, reqs in batches.items():
        reqs.sort(key=lambda r: r.id)
        first = reqs[0]
        has_pending = any(r.status == "pending" for r in reqs)
        applied = any(r.status in ("approved", "undone") for r in reqs)
        status = "pending" if has_pending else ("approved" if applied else "rejected")
        created = min((r.created_at for r in reqs if r.created_at), default=None)
        items.append({
            "id": first.id, "batch_id": first.batch_id, "_source": "deletion",
            "doc_type": "deletion", "doc_type_label": "Deletion request",
            "manager_id": first.manager_id, "manager_name": names.get(first.manager_id, "—"),
            "supervisor_name": names.get(first.manager_id) or first.supervisor_name or "—",
            "supervisor_telegram_id": first.supervisor_telegram_id,
            "date": first.day.isoformat(), "status": status, "approved": status == "approved",
            "new_role": None, "employee_count": len(reqs),
            "created_by_name": first.supervisor_name,
            "approved_by_name": next((r.processed_by_name for r in reqs if r.processed_by_name), None)
            if status != "pending" else None,
            "created_at": created.isoformat() if created else first.day.isoformat(),
            "workers": [{"id": r.id, "worker_name": r.worker_name, "employee_id": r.employee_id,
                         "status": r.status, "approved_by_name": r.processed_by_name,
                         "original": r.original or {}} for r in reqs],
        })
    combined = docs + items
    combined.sort(key=lambda x: x.get("created_at") or x.get("date") or "", reverse=True)
    return combined


@router.get("/documents/pending-count")
def documents_pending_count(since: Optional[str] = None, db: Session = Depends(get_db),
                            caller: dict = Depends(_page)):
    lo = _since(since)
    q = _scope_docs(db.query(LiveDocument), caller, db).filter(LiveDocument.status == "draft")
    if lo:
        q = q.filter(LiveDocument.day >= lo)
    n = q.count()
    batches = {r.batch_id or f"solo-{r.id}" for r in _scope_deletions(caller, db)
               if r.status == "pending" and not (lo and r.day < lo)}
    return {"count": n + len(batches)}


def _doc_or_404(db: Session, caller: dict, doc_id: int, lock: bool = False) -> LiveDocument:
    """`lock=True` for every door that DECIDES or CHANGES the document: the row
    is locked until the commit, so a second decision on it waits and then reads
    what the first one wrote. Without it an approve and a reject (the web page
    and a Telegram card, say) both read `draft`, both committed, and the last
    write won — after the approval's re-copy had already put the move into a
    closed past day."""
    q = _scope_docs(db.query(LiveDocument), caller, db).filter(LiveDocument.id == doc_id)
    if lock:
        q = q.with_for_update(of=LiveDocument)
    doc = q.first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


# Decisions that read OTHER documents of the day — «is the worker still where
# this move starts» (`_still_here`), «does a later move depend on this one»
# (`_refuse_if_depended`) — are serialised per day. The row lock cannot do it:
# exchanges A→B and A→C of one worker are two rows, approved by two people at
# the same moment, and each saw the worker still in A. Always taken AFTER the
# document rows, and in day order by the bulk door, so two doors never wait on
# each other. Held to the commit.
_DAY_LOCK_NS = 61_006_203


def _day_lock(db: Session, day: Optional[date]) -> None:
    if day is None or db.get_bind().dialect.name != "postgresql":
        return
    db.execute(text("SELECT pg_advisory_xact_lock(:ns, :k)"),
               {"ns": _DAY_LOCK_NS, "k": day.toordinal()})


@router.get("/documents/{doc_id}")
def get_document(doc_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    doc = _doc_or_404(db, caller, doc_id)
    return _serialize(doc, _unit_name(db, doc.manager_id), detailed=True,
                      labels=unit_twins.shift_labels(db))


@router.get("/documents/{doc_id}/history")
def document_history(doc_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    _doc_or_404(db, caller, doc_id)
    rows = (db.query(LiveDocumentHistory).filter(LiveDocumentHistory.document_id == doc_id)
            .order_by(LiveDocumentHistory.created_at.asc()).all())
    return [{"id": h.id, "action": h.action, "actor_name": h.actor_name, "detail": h.detail,
             "created_at": h.created_at.isoformat() if h.created_at else None} for h in rows]


class DocCreateBody(BaseModel):
    doc_type: str = "role_change"
    attend_date: str
    manager_id: Optional[int] = None
    employees: List[str]                      # Verifix employee ids
    new_role: Optional[str] = None
    target_type: Optional[str] = None         # "supervisor" | "task"
    target_manager_id: Optional[int] = None
    task_name: Optional[str] = None
    transfer_time: Optional[str] = None       # "HH:MM"
    return_time: Optional[str] = None         # "HH:MM"


def _resolve_unit(caller: dict, db: Session, manager_id: Optional[int]) -> tuple[int, Optional[str]]:
    """The unit a document is filed for: a supervisor's own, else `manager_id`
    (a supervisor with a page admin grant too, when they name one)."""
    if caller.get("role") == "supervisor" and not (manager_id and _adm(db, caller)):
        mid = caller.get("role_id")
        if not mid:
            raise HTTPException(status_code=400, detail="Supervisor has no linked manager")
    else:
        if not manager_id:
            raise HTTPException(status_code=400, detail="manager_id required")
        mid = manager_id
    return mid, _unit_name(db, mid)


def _picked(ud: dict, ids: List[str], *, came: bool) -> list:
    """The picked workers' rows on the unit's day; with `came`, every one of
    them must have a clock-in (the operator: only those can be exchanged or
    re-titled)."""
    rows = _named(ud)
    out = []
    for eid in dict.fromkeys(str(i) for i in ids):
        r = rows.get(eid)
        if not r:
            continue
        if came and not r.get("clock_in"):
            raise HTTPException(status_code=400, detail=f"{r['worker_name']}: ishga kelmagan — "
                                                        f"faqat kelgan xodimni ko'chirish yoki lavozimini o'zgartirish mumkin")
        out.append(r)
    if not out:
        raise HTTPException(status_code=400, detail="None of the selected workers are on this unit's day")
    return out


def _move_label(d: LiveDocument) -> str:
    """«№80 · 09:03–12:30 → Raximova Kamola» — an approved move as a refusal
    names it, so the operator can find the document that stands in the way."""
    pl = d.payload or {}
    target = (pl.get("target_manager_name") if pl.get("target_type") == "supervisor"
              else pl.get("task_name")) or "—"
    return f"№{d.id} · {_time_span(pl) or 'butun kun'} → {target}"


def _own_moves(ctx, eid: str, mid: int, R: Optional[datetime]) -> list:
    """This unit's approved exchanges naming the worker — with R, only those
    whose stretch overlaps a return-from-arrival move ending at R (the move
    being filed runs from the worker's clock-in, or wherever their day opens,
    to R). One that starts after R (the worker sent elsewhere later in the
    day) does not overlap and may stand beside it; one AT R would need the
    worker back here and gone in the same minute (the engine keeps only the
    last point of an instant), and a whole-day one always overlaps. A move INTO this unit is another brigadir's document, and `where_at`
    already says where the worker stands at arrival."""
    C = live_staff.person(ctx, eid).p["in"]
    out = []
    for d in ctx.docs:
        if (d.doc_type != "people_exchange" or d.manager_id != mid
                or eid not in live_staff._doc_eids(d)):
            continue
        t0 = live_staff._at(ctx, (ctx.units.get(mid) or {}).get("shift"),
                            (d.payload or {}).get("transfer_time"))
        if R is None or t0 is None or (max(t0, C) if C is not None else t0) <= R:
            out.append(d)
    return out


def _movers(ctx, ud: dict, mid: int, ids: List[str], T: Optional[datetime],
            R: Optional[datetime] = None) -> list:
    """The picked workers a people-exchange from THIS unit may move — each must
    have come, and must stand in this unit at the move's time (the operator,
    2026-10-04: the unit where the worker IS files the next move — from its
    named rows or from the nameless hours it carries). A whole-day move (no
    time, no return) is for a worker nobody has moved yet; a return from each
    worker's own arrival (no time, return R) for one no approved move already
    covers before R — the refusal names that document, since the way out is to
    edit it (un-posted first when it is approved), not to file a second one."""
    rows = _named(ud)
    extras = {x["employee_id"]: x for x in ud["extras"]}
    out = []
    for eid in dict.fromkeys(str(i) for i in ids):
        r = rows.get(eid) or extras.get(eid)
        if not r:
            continue
        w = live_staff.person(ctx, eid)
        # A worker who has not clocked in (yet) may be named (the operator,
        # 2026-10-09): `where_at` answers with the unit their day will open in,
        # and the engine counts them from whenever they come.
        if T is None:
            over = _own_moves(ctx, eid, mid, R) if (R is not None or w.moved) else []
            if over:
                many = len(over) > 1
                names = ", ".join(_move_label(d) for d in over)
                doc_word = "o'sha hujjatlarni" if many else "o'sha hujjatni"
                fix = (f"{doc_word} tahrirlang (tasdiqlangan bo'lsa, avval tasdiqni bekor qiling)"
                       if R is not None else
                       f"ko'chirish vaqtini ko'rsating yoki {doc_word} tahrirlang")
                raise HTTPException(status_code=400, detail=(
                    f"{w.name}: shu kuni {names} {'hujjatlari' if many else 'hujjati'} "
                    f"uni allaqachon ko'chiradi — {fix}"))
            if R is None and w.moved:
                raise HTTPException(status_code=400, detail=(
                    f"{w.name}: shu kuni allaqachon ko'chirilgan — ko'chirish vaqtini ko'rsating"))
        at = live_staff.where_at(ctx, eid, T)
        if at is None or at.unit != mid:
            when = live_staff._hm(T) if T else "kun boshida"
            raise HTTPException(status_code=400, detail=(
                f"{w.name}: {when} «{live_staff.stint_name(ctx, at)}»da — uni o'sha yerdan "
                f"ko'chirish hujjatini o'sha brigadir tuzadi"))
        came = w.p["in"] is not None
        out.append({"employee_id": eid, "worker_name": w.name, "job_title": w.role,
                    "verifix_code": r.get("verifix_code"),
                    "clock_in": live_staff._hm(at.start) if came else None,
                    "in_at": live_staff._iso(at.start) if came else None,
                    "clock_out": r.get("clock_out")})
    if not out:
        raise HTTPException(status_code=400, detail="None of the selected workers are on this unit's day")
    return out


def _ctx_for(db: Session, doc: LiveDocument, reads: Optional[dict] = None):
    """The doc's day as stored (cached per unit-day inside one request), or None
    when there is no read to check against."""
    reads = reads if reads is not None else {}
    key = (doc.manager_id, doc.day)
    # Stored read only: this runs inside a write (an approval, an un-post),
    # and a Verifix read here would roll the caller's pending changes back.
    rd = reads.get(key) or verifix_live.day_read(db, doc.manager_id, doc.day, stored_only=True,
                                                 memo=reads.setdefault("rows", {}))
    if rd.get("error"):
        return None
    reads[key] = rd
    db.flush()
    return live_staff.load(db, rd["day"], rd["directory"], rd["store"], rd["now"], with_off=True)


def _doc_list(ids) -> str:
    return ", ".join("№" + str(i) for i in sorted(ids))


def _still_here(db: Session, doc: LiveDocument, reads: Optional[dict] = None) -> None:
    """At approval: the move still holds — every worker stands in the sender's
    unit at the move's time (a document approved since it was filed may have
    moved them on: 409 `not_here`), and approving it breaks no move already
    approved (one that sends the worker on from the unit this one takes them
    out of: 409 `breaks`)."""
    if doc.doc_type != "people_exchange":
        return
    ctx = _ctx_for(db, doc, reads)
    if ctx is None:
        return                      # nothing to check against — creation already did
    eids = live_staff._doc_eids(doc)
    pl = doc.payload or {}
    shift = (ctx.units.get(doc.manager_id) or {}).get("shift")
    # A return with no transfer time runs from each worker's own arrival: one
    # who has since clocked in at or after it is refused by name, as filing
    # would have refused them (the operator's rule 4, 2026-10-09).
    R = live_staff._at(ctx, shift, pl.get("return_time"))
    if R is not None and not pl.get("transfer_time"):
        for e in pl.get("employees") or []:
            eid = str(e.get("employee_id"))
            if eid not in ctx.store and eid not in ctx.homes:
                continue
            came = live_staff.person(ctx, eid).p["in"]
            if came is not None and came >= R:
                raise HTTPException(status_code=409, detail={
                    "code": "late_arrival", "worker": e.get("worker_name"),
                    "message": (f"{e.get('worker_name')}: {live_staff._hm(came)} da kelgan — "
                                f"«{pl.get('return_time')}» da qaytish uchun kech")})
    before = live_staff.broken_moves(ctx, eids)
    after = live_staff.broken_moves(ctx, eids, add=doc)
    if doc.id in after:
        T = live_staff._at(ctx, shift, pl.get("transfer_time"))
        for e in pl.get("employees") or []:
            at = live_staff.where_at(ctx, str(e.get("employee_id")), T)
            if at is not None and at.unit != doc.manager_id:
                raise HTTPException(status_code=409, detail={
                    "code": "not_here", "worker": e.get("worker_name"),
                    "message": (f"{e.get('worker_name')}: {pl.get('transfer_time') or 'kun boshida'} "
                                f"«{live_staff.stint_name(ctx, at)}»da — bu hujjat tuzilgandan keyin "
                                f"boshqa hujjat uni ko'chirgan")})
        bad = _return_elsewhere(ctx, doc)
        if bad:
            raise HTTPException(status_code=409, detail={"code": "not_here", **bad})
    newly = after - before - {doc.id}
    if newly:
        raise HTTPException(status_code=409, detail={
            "code": "breaks", "ids": sorted(newly),
            "message": (f"Bu ko'chirish {_doc_list(newly)} hujjatni buzadi: o'sha hujjat xodimni "
                        f"keyinroq shu brigadirdan ko'chiradi. Vaqtni yoki qaytish vaqtini tekshiring.")})


def _return_elsewhere(ctx, doc) -> Optional[dict]:
    """The first worker whose RETURN this document cannot fire — at the return
    time another document has them somewhere the document did not put them."""
    pl = doc.payload or {}
    if not pl.get("return_time"):
        return None
    for e in pl.get("employees") or []:
        eid = str(e.get("employee_id"))
        if eid not in ctx.store and eid not in ctx.homes:
            continue
        at = live_staff.return_holder(ctx, doc, eid)
        if not live_staff._gives_to(doc, at):
            return {"worker": e.get("worker_name"), "message": (
                f"{e.get('worker_name')}: {pl.get('return_time')} da «{live_staff.stint_name(ctx, at)}»da "
                f"bo'ladi — u yerdan qaytarib bo'lmaydi. Qaytish vaqtini tekshiring.")}
    return None


def _dependents(db: Session, doc: LiveDocument) -> set:
    """Approved moves that hold only because THIS one does — the receiver moved
    the worker on. Un-posting this one would leave them moving a worker who was
    never there, so the un-post is refused until they are un-posted first."""
    if doc.doc_type != "people_exchange" or doc.status != "approved":
        return set()
    ctx = _ctx_for(db, doc)
    if ctx is None:
        return set()
    eids = live_staff._doc_eids(doc)
    return (live_staff.broken_moves(ctx, eids, drop=(doc.id,))
            - live_staff.broken_moves(ctx, eids))


def _refuse_if_depended(db: Session, doc: LiveDocument) -> None:
    deps = _dependents(db, doc)
    if deps:
        raise HTTPException(status_code=409, detail={
            "code": "depended_on", "ids": sorted(deps),
            "message": ("Bu ko'chirishdan keyin xodimni qabul qilgan brigadir uni yana ko'chirgan "
                        f"(hujjat {_doc_list(deps)}). Avval o'shani bekor qiling.")})


def _resolve_target(db: Session, sender: int, d: date, ttype: Optional[str],
                    tgt: Optional[int], task: Optional[str]):
    if ttype not in ("supervisor", "task"):
        raise HTTPException(status_code=400, detail="target_type must be 'supervisor' or 'task'")
    if ttype == "supervisor":
        if not tgt:
            raise HTTPException(status_code=400, detail="target_manager_id is required")
        if tgt == sender:
            raise HTTPException(status_code=400, detail="Cannot exchange workers to the same unit")
        m = db.query(Manager).filter(Manager.id == tgt).first()
        if not m or m.archived:
            raise HTTPException(status_code=404, detail="Target supervisor not found")
        if tgt not in {c["manager_id"] for c in verifix_live._registry(db, d)[0].values()}:
            raise HTTPException(status_code=400, detail="The target unit has no cell counted in the загрузка")
        _assert_open(db, tgt, d)
        return ttype, m.id, m.name, None
    name = (task or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="task_name is required")
    return ttype, None, None, name


def _check_times(ctx, unit_shift: Optional[int], rows: list, ttime: Optional[str],
                 rtime: Optional[str]) -> None:
    """A transfer time must not fall before the earliest arrival among the
    picked workers, nor after a departed worker's exit; a return comes after
    it. Either may be AHEAD of now (a planned move, the operator 2026-10-09):
    the engine applies it the minute it comes. A return WITHOUT a transfer
    time runs from each worker's own clock-in, so it must be after every
    picked worker's arrival — a worker who came at or after it is named."""
    T = live_staff._at(ctx, unit_shift, ttime) if ttime else None
    if ttime and T is None:
        raise HTTPException(status_code=400, detail="time must be HH:MM")
    ins = [datetime.fromisoformat(r["in_at"]) for r in rows if r.get("in_at")]
    if T is not None:
        if ins and T < min(ins):
            raise HTTPException(status_code=400, detail=f"«{ttime}» — tanlangan xodimlar hali kelmagan vaqt")
        # A worker who has LEFT cannot be moved from a time after they went
        # out — /staff clamps such a time silently and the document changes
        # nothing. The minute they went out counts as after: a document's
        # time has no seconds, and a move «17:01» for a worker gone at
        # 17:01:40 is one the engine voids (the 6–7 Oct exit-minute moves,
        # 2026-10-08). One out on a BREAK is expected back: a time after that
        # exit is a planned move the engine applies once they return.
        for r in rows:
            p = live_staff.person(ctx, r["employee_id"]).p
            if p["status"] == "left" and p["out"] is not None \
                    and T >= p["out"].replace(second=0, microsecond=0):
                raise HTTPException(status_code=400, detail=(
                    f"{r['worker_name']}: {live_staff._hm(p['out'])} da chiqib ketgan — "
                    f"«{ttime}» dan ko'chirib bo'lmaydi"))
    if rtime:
        R = live_staff._at(ctx, unit_shift, rtime)
        if R is None:
            raise HTTPException(status_code=400, detail="time must be HH:MM")
        if T is not None and R <= T:
            raise HTTPException(status_code=400, detail="Return time must be after the transfer time")
        if T is None:
            for r in rows:
                if r.get("in_at") and datetime.fromisoformat(r["in_at"]) >= R:
                    raise HTTPException(status_code=400, detail=(
                        f"{r['worker_name']}: {r['clock_in']} da kelgan — "
                        f"«{rtime}» da qaytish uchun kech"))


def _exchange_payload(db: Session, caller: dict, body, d: date, mid: int, *, ctx, ud) -> dict:
    ttype, tgt_id, tgt_name, task_name = _resolve_target(
        db, mid, d, body.target_type, body.target_manager_id, body.task_name)
    ttime = _hhmm(body.transfer_time) if body.transfer_time else None
    if body.transfer_time and not ttime:
        raise HTTPException(status_code=400, detail="time must be HH:MM")
    # A return with no transfer time (2026-10-09): each worker is at the
    # receiver from their own clock-in until the return.
    rtime = _hhmm(body.return_time) if body.return_time else None
    if body.return_time and not rtime:
        raise HTTPException(status_code=400, detail="time must be HH:MM")
    shift = (ctx.units.get(mid) or {}).get("shift")
    T = live_staff._at(ctx, shift, ttime) if ttime else None
    if ttime and T is None:
        raise HTTPException(status_code=400, detail="time must be HH:MM")
    R = live_staff._at(ctx, shift, rtime) if (rtime and not ttime) else None
    rows = _movers(ctx, ud, mid, body.employees, T, R)
    _check_times(ctx, shift, rows, ttime, rtime)
    # Said at filing, not only at approval: a move that would take the worker
    # away from the unit an approved later move sends them on from.
    hypo = LiveDocument(id=-1, doc_type="people_exchange", manager_id=mid, day=d, payload={
        "target_type": ttype, "target_manager_id": tgt_id, "task_name": task_name,
        "transfer_time": ttime, "return_time": rtime,
        "employees": [{"employee_id": r["employee_id"], "worker_name": r["worker_name"]} for r in rows]})
    eids = {r["employee_id"] for r in rows}
    bad = _return_elsewhere(ctx, hypo)
    if bad:
        raise HTTPException(status_code=400, detail=bad["message"])
    newly = live_staff.broken_moves(ctx, eids, add=hypo) - live_staff.broken_moves(ctx, eids) - {-1}
    if newly:
        raise HTTPException(status_code=400, detail=(
            f"Bu ko'chirish {_doc_list(newly)} hujjatni buzadi: o'sha hujjat xodimni keyinroq "
            f"shu brigadirdan ko'chiradi. Vaqtni yoki qaytish vaqtini tekshiring."))
    if ttype == "task":
        from app.routers.staff import _ensure_exchange_task
        _ensure_exchange_task(db, task_name, caller)
    return {
        "target_type": ttype, "target_manager_id": tgt_id, "target_manager_name": tgt_name,
        "task_name": task_name, "transfer_time": ttime, "return_time": rtime,
        "employees": [{"employee_id": r["employee_id"], "worker_name": r["worker_name"],
                       "old_manager_id": mid, "old_role": r.get("job_title") or "",
                       "old_verifix_code": r.get("verifix_code"),
                       "clock_in": r.get("clock_in"), "clock_out": r.get("clock_out")}
                      for r in rows],
    }


def _role_payload(body, ud) -> dict:
    from app.routers.staff import is_assignable_target_role
    if not body.new_role:
        raise HTTPException(status_code=400, detail="new_role is required")
    if not is_assignable_target_role(body.new_role):
        raise HTTPException(status_code=400, detail="A role change can only name Лидер, Снабженец, Кондитер or Пекарь")
    rows = _picked(ud, body.employees, came=True)
    return {"new_role": body.new_role,
            "employees": [{"employee_id": r["employee_id"], "worker_name": r["worker_name"],
                           "old_role": r.get("job_title") or ""} for r in rows]}


def _approve(doc: LiveDocument, caller: dict, db: Session, reads: Optional[dict] = None) -> None:
    if doc.status == "approved":
        return
    if doc.status == "rejected":
        raise HTTPException(status_code=409, detail="Rejected documents cannot be posted")
    _still_here(db, doc, reads)
    if doc.day:
        age = (verifix_live.now_local().date() - doc.day).days
        if age > STALE_APPROVE_DAYS:
            raise HTTPException(status_code=409, detail={
                "code": "doc_too_old", "date": doc.day.isoformat(), "age_days": age,
                "max_age_days": STALE_APPROVE_DAYS,
                "message": f"Hujjat sanasi {age} kun oldin ({doc.day}). {STALE_APPROVE_DAYS} kundan "
                           f"eski hujjatni tasdiqlab bo'lmaydi."})
    doc.status = "approved"
    doc.approved_by_telegram_id = _tg(caller)
    doc.approved_by_name = _who(caller)
    doc.approved_at = datetime.now(timezone.utc)
    _history(db, doc, "approved", caller)


def _cancel(doc: LiveDocument, caller: dict, db: Session) -> None:
    if doc.status != "approved":
        return
    doc.status = "draft"
    doc.approved_by_telegram_id = doc.approved_by_name = doc.approved_at = None
    _history(db, doc, "cancelled", caller)


def _reject(doc: LiveDocument, caller: dict, db: Session) -> None:
    if doc.status != "draft":
        raise HTTPException(status_code=409, detail="Only draft documents can be rejected")
    doc.status = "rejected"
    doc.approved_by_telegram_id = _tg(caller)
    doc.approved_by_name = _who(caller)
    doc.approved_at = datetime.now(timezone.utc)
    _history(db, doc, "rejected", caller)


def _tell_rejected(db: Session, doc: LiveDocument, caller: dict) -> None:
    if doc.created_by_telegram_id == _tg(caller):
        return
    key = _creator_profile(db, doc)
    if key:
        _notify(db, "live_document_rejected",
                {"actor_name": _who(caller), "doc_type": doc.doc_type, "date": doc.day},
                admins=False, profiles=(key,), actor=_tg(caller), subject=("live_doc", doc.id),
                ntype="error")


# The automatic close's actor (`_auto_close_one`) — the `DayApproval` it writes
# says «System» with telegram id 0 too (`live_projection.close`).
_SYSTEM = {"sub": 0, "full_name": "System", "role": "system"}


def _settle_drafts_at_close(db: Session, mid: int, d: date) -> tuple:
    """A document still a draft when its day closes is APPROVED by «System»
    (the operator, 2026-12-02: «if nobody approves by the deadline the system
    approves it; a rejection only by clicking»). Until then the close REJECTED
    it in the closer's name (2026-11-26, Niyozov's 25.11, document #2350) —
    and a transfer nobody had looked at yet was thrown away with the day.

    A draft keeps a closed day from being confirmed, so none may outlive the
    close. Each one goes through `_approve` — the same checks a tap runs: the
    workers still stand where the move takes them from, it breaks no approved
    move, the day is not past `STALE_APPROVE_DAYS`. A draft those checks
    REFUSE cannot be posted by anybody, so that one alone is rejected by
    «System», with the refusal's own sentence in its history.

    Inside the close's own transaction, so the day is confirmed the moment it
    closes; the drafts are locked (`FOR UPDATE`) before the day
    (`_day_lock`) — the order a tapped approval takes — so a tap in the same
    second either lands first or finds the document decided.
    Returns (approved, [(rejected, reason)])."""
    docs = (db.query(LiveDocument)
            .filter(LiveDocument.manager_id == mid, LiveDocument.day == d,
                    LiveDocument.status == "draft")
            .order_by(LiveDocument.id).with_for_update(of=LiveDocument).all())
    if not docs:
        return [], []
    _day_lock(db, d)
    approved, refused = [], []
    for doc in docs:
        try:
            _approve(doc, _SYSTEM, db)
            db.flush()                  # the next draft's checks see this one posted
            approved.append(doc)
        except HTTPException as e:      # raised before `_approve` wrote anything
            det = e.detail
            reason = (det.get("message") or det.get("code")) if isinstance(det, dict) else str(det)
            doc.status = "rejected"
            doc.approved_by_telegram_id = _tg(_SYSTEM)
            doc.approved_by_name = _who(_SYSTEM)
            doc.approved_at = datetime.now(timezone.utc)
            _history(db, doc, "rejected", _SYSTEM, {"reason": reason, "at_close": True})
            db.flush()
            refused.append((doc, reason))
    return approved, refused


def _tell_drafts_settled(db: Session, settled: tuple, closer: dict) -> None:
    """After the close's commit: per document what `approve_document` /
    `reject_document` does — the journal row (actor «System», the closer named
    in its details), the notices, the retired approval cards — then a re-copy
    of every closed unit of the day, since a posted transfer moves hours into
    the receiving unit too, which may have closed already."""
    approved, refused = settled
    for doc in approved:
        log = _log_doc(doc, [("status", "draft", "approved")])
        log["details"].append(("closed_by", _who(closer)))
        action_log.record_system("documents", "lab.live_document_approved", db, **log)
        _notify_doc(db, doc, "approved", _tg(_SYSTEM))
        _retire("live_document", doc.id, "approved", _who(_SYSTEM))
    for doc, reason in refused:
        log = _log_doc(doc, [("status", "draft", "rejected")])
        log["details"] += [("closed_by", _who(closer)), ("reason", reason)]
        action_log.record_system("documents", "lab.live_document_rejected", db, **log)
        _tell_rejected(db, doc, _SYSTEM)
        _retire("live_document", doc.id, "rejected", _who(_SYSTEM))
    if approved:
        _recopy(db, approved[0].day)


@router.post("/documents", status_code=201)
def create_document(body: DocCreateBody, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    if caller.get("role") != "supervisor" and not _adm(db, caller):
        raise HTTPException(status_code=403, detail="Not allowed to create documents")
    if body.doc_type not in DOC_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported document type")
    if not body.employees:
        raise HTTPException(status_code=400, detail="Select at least one employee")
    mid, mgr_name = _resolve_unit(caller, db, body.manager_id)
    _assert_open(db, mid, _day_of(body.attend_date))
    rd, ctx, ud = _build(db, mid, _day_of(body.attend_date))
    d = rd["day"]
    _assert_open(db, mid, d)            # the day BUILT — an empty date means today
    payload = (_exchange_payload(db, caller, body, d, mid, ctx=ctx, ud=ud)
               if body.doc_type == "people_exchange" else _role_payload(body, ud))
    doc = LiveDocument(doc_type=body.doc_type, manager_id=mid, supervisor_name=mgr_name, day=d,
                       payload=payload, status="draft", created_by_telegram_id=_tg(caller),
                       created_by_name=_who(caller), created_by_role=caller.get("role"))
    db.add(doc)
    db.flush()
    _history(db, doc, "created", caller, {"employee_count": len(payload["employees"])})
    # An admin's own filing IS the approval (/staff's rule) — nobody above them
    # to ask; the parties are told it is done, not asked to decide it.
    if caller.get("role") == "admin":
        _approve(doc, caller, db)
        db.commit()
        action_log.enrich(**_log_doc(doc, [("status", None, "approved")]))
        _notify_doc(db, doc, "approved", _tg(caller))
        _recopy(db, doc.day)
        return {"id": doc.id, "status": doc.status}
    db.commit()
    action_log.enrich(**_log_doc(doc, [("status", None, "draft")]))
    _notify_doc(db, doc, "created", _tg(caller))
    return {"id": doc.id, "status": doc.status}


class DocUpdateBody(BaseModel):
    employees: List[str]
    new_role: Optional[str] = None
    target_type: Optional[str] = None
    target_manager_id: Optional[int] = None
    task_name: Optional[str] = None
    transfer_time: Optional[str] = None
    return_time: Optional[str] = None


@router.put("/documents/{doc_id}")
def update_document(doc_id: int, body: DocUpdateBody, db: Session = Depends(get_db),
                    caller: dict = Depends(_page)):
    doc = _doc_or_404(db, caller, doc_id, lock=True)
    if doc.status != "draft":
        raise HTTPException(status_code=409, detail="Only draft (Нет) documents can be edited")
    if (caller.get("role") != "shift-manager" and not _adm(db, caller)
            and not _is_creator(doc, caller)):
        raise HTTPException(status_code=403, detail="Not allowed to edit this document")
    if not body.employees:
        raise HTTPException(status_code=400, detail="Select at least one employee")
    _assert_open(db, doc.manager_id, doc.day)
    rd, ctx, ud = _build(db, doc.manager_id, doc.day)
    if doc.doc_type == "people_exchange":
        prev = doc.payload or {}
        merged = DocCreateBody(
            doc_type=doc.doc_type, attend_date=doc.day.isoformat(), employees=body.employees,
            target_type=body.target_type or prev.get("target_type"),
            target_manager_id=(body.target_manager_id if body.target_manager_id is not None
                               else prev.get("target_manager_id")),
            task_name=body.task_name if body.task_name is not None else prev.get("task_name"),
            transfer_time=(body.transfer_time if body.transfer_time is not None
                           else prev.get("transfer_time")),
            return_time=body.return_time if body.return_time is not None else prev.get("return_time"))
        doc.payload = _exchange_payload(db, caller, merged, doc.day, doc.manager_id, ctx=ctx, ud=ud)
    else:
        doc.payload = _role_payload(body, ud)
    flag_modified(doc, "payload")
    _history(db, doc, "edited", caller, {"employee_count": len(doc.payload["employees"])})
    db.commit()
    # The one-tap card sent when this draft was filed still shows the OLD
    # payload — «3 workers → B at 10:00» — and its ✅ approves the document as it
    # stands NOW, the 8-worker whole-day version nobody read there. Retire it and
    # put the edited draft in front of its approvers again; both go through
    # `tg_later`, in this order, so the retire cannot catch the new card.
    _retire("live_document", doc.id, "cancelled", None)
    _resend_card(doc.id)
    action_log.enrich(**_log_doc(doc))
    return {"ok": True}


@router.post("/documents/{doc_id}/approve")
def approve_document(doc_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    doc = _doc_or_404(db, caller, doc_id, lock=True)
    if not _can_approve(doc, caller, db):
        raise HTTPException(status_code=403, detail="Not authorised to post this document")
    if doc.status == "approved":
        return {"ok": True, "status": doc.status}
    _day_lock(db, doc.day)
    _approve(doc, caller, db)
    db.commit()
    action_log.enrich(**_log_doc(doc, [("status", "draft", "approved")]))
    _notify_doc(db, doc, "approved", _tg(caller))
    _retire("live_document", doc_id, "approved", _who(caller))
    _recopy(db, doc.day)
    return {"ok": True, "status": doc.status}


@router.post("/documents/{doc_id}/reject")
def reject_document(doc_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    doc = _doc_or_404(db, caller, doc_id, lock=True)
    if not _may_reject(doc, caller, db):
        raise HTTPException(status_code=403, detail="Not authorised to reject this document")
    _reject(doc, caller, db)
    db.commit()
    action_log.enrich(**_log_doc(doc, [("status", "draft", "rejected")]))
    _tell_rejected(db, doc, caller)
    _retire("live_document", doc_id, "rejected", _who(caller))
    return {"ok": True, "status": doc.status}


@router.post("/documents/{doc_id}/cancel")
def cancel_document(doc_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    doc = _doc_or_404(db, caller, doc_id, lock=True)
    if not _can_approve(doc, caller, db):
        raise HTTPException(status_code=403, detail="Not authorised to un-post this document")
    if doc.status != "approved":
        return {"ok": True, "status": doc.status}
    _day_lock(db, doc.day)
    _refuse_if_depended(db, doc)
    _cancel(doc, caller, db)
    db.commit()
    action_log.enrich(**_log_doc(doc, [("status", "approved", "draft")]))
    _notify_doc(db, doc, "cancelled", _tg(caller))
    _recopy(db, doc.day)
    return {"ok": True, "status": doc.status}


@router.post("/documents/{doc_id}/delete")
def delete_document(doc_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    doc = _doc_or_404(db, caller, doc_id, lock=True)
    if doc.status == "approved":
        if not _can_approve(doc, caller, db):
            raise HTTPException(status_code=403, detail="Approved documents can only be deleted by an approver")
        _day_lock(db, doc.day)
        _refuse_if_depended(db, doc)
    elif doc.status == "draft":
        # Deleting a pending draft IS its rejection — the record stays (/staff).
        if not _may_reject(doc, caller, db):
            raise HTTPException(status_code=403, detail="Not allowed to reject this document")
        _reject(doc, caller, db)
        db.commit()
        action_log.enrich(action="lab.live_document_rejected", **_log_doc(doc, [("status", "draft", "rejected")]))
        _tell_rejected(db, doc, caller)
        _retire("live_document", doc_id, "rejected", _who(caller))
        return {"ok": True, "status": doc.status}
    elif (caller.get("role") != "shift-manager" and not _adm(db, caller)
          and not _is_creator(doc, caller)):
        raise HTTPException(status_code=403, detail="Not allowed to delete this document")
    log_fields = _log_doc(doc, [("status", doc.status, None)])
    was_approved = doc.status == "approved"
    snapshot = LiveDocument(id=doc.id, doc_type=doc.doc_type, manager_id=doc.manager_id,
                            day=doc.day, payload=dict(doc.payload or {}),
                            created_by_name=doc.created_by_name, supervisor_name=doc.supervisor_name)
    db.query(LiveDocumentHistory).filter(LiveDocumentHistory.document_id == doc.id).delete()
    db.delete(doc)
    db.commit()
    action_log.enrich(**log_fields)
    if was_approved:
        _notify_doc(db, snapshot, "cancelled", _tg(caller))
        _recopy(db, snapshot.day)
    # The record is gone: nothing to print on a card that may still stand
    # (an approved document's card was retired at its approval; this is the
    # backstop for one that was not).
    _forget("live_document", doc_id)
    return {"ok": True}


class DocBulkBody(BaseModel):
    ids: List[int]
    action: str                       # approve | reject | cancel | delete


@router.post("/documents/bulk")
def bulk_documents(body: DocBulkBody, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    # Row locks in id order, then (below) the days' locks in day order: two bulk
    # calls over overlapping documents queue up instead of deadlocking.
    docs = (_scope_docs(db.query(LiveDocument), caller, db).filter(LiveDocument.id.in_(body.ids))
            .order_by(LiveDocument.id).with_for_update(of=LiveDocument).all())
    if body.action in ("approve", "cancel", "delete"):
        for _day in sorted({x.day for x in docs if x.day}):
            _day_lock(db, _day)
    done, refused, notify, rejected = 0, [], [], []
    forgotten: list[int] = []        # deleted outright — their cards are dropped
    reads: dict = {}
    # The days whose copy THIS call moved: a document approved, un-posted, or
    # deleted while approved — never every day the ids name. On 20.10 at 17:51
    # seven calls in 3 s asked to approve one document; one did, six skipped
    # it, and all seven re-copied 18.10 at once.
    moved_days: set = set()
    if body.action in ("cancel", "delete"):
        # Newest approval first: a move that depends on another was approved
        # after it, so un-posting in this order never trips over a dependent.
        docs.sort(key=lambda x: x.approved_at or datetime.min.replace(tzinfo=timezone.utc),
                  reverse=True)

    def _depended(doc) -> bool:
        db.flush()
        if _dependents(db, doc):
            refused.append({"doc_id": doc.id, "date": doc.day.isoformat() if doc.day else None,
                            "reason": "depended_on"})
            return True
        return False

    for doc in docs:
        if body.action == "approve":
            if doc.status != "draft" or not _can_approve(doc, caller, db):
                continue
            try:
                _approve(doc, caller, db, reads)
            except HTTPException as exc:
                refused.append({"doc_id": doc.id, "date": doc.day.isoformat() if doc.day else None,
                                "reason": exc.detail.get("code") if isinstance(exc.detail, dict) else "refused"})
                continue
            notify.append((doc, "approved"))
            moved_days.add(doc.day)
        elif body.action == "reject":
            if doc.status != "draft" or not _may_reject(doc, caller, db):
                continue
            _reject(doc, caller, db)
            rejected.append(doc)
        elif body.action == "cancel":
            if doc.status != "approved" or not _can_approve(doc, caller, db):
                continue
            if _depended(doc):
                continue
            _cancel(doc, caller, db)
            notify.append((doc, "cancelled"))
            moved_days.add(doc.day)
        elif body.action == "delete":
            if doc.status == "approved":
                if not _can_approve(doc, caller, db) or _depended(doc):
                    continue
                db.query(LiveDocumentHistory).filter(LiveDocumentHistory.document_id == doc.id).delete()
                forgotten.append(doc.id)
                moved_days.add(doc.day)
                db.delete(doc)
            elif doc.status == "draft":
                if not _may_reject(doc, caller, db):
                    continue
                _reject(doc, caller, db)
                rejected.append(doc)
            else:
                if (caller.get("role") != "shift-manager" and not _adm(db, caller)
                        and not _is_creator(doc, caller)):
                    continue
                db.query(LiveDocumentHistory).filter(LiveDocumentHistory.document_id == doc.id).delete()
                forgotten.append(doc.id)
                db.delete(doc)
        else:
            raise HTTPException(status_code=400, detail="Unknown action")
        done += 1
    # Ids before the commit expires the instances — the cards are settled after it.
    approved_ids = [doc.id for doc, event in notify if event == "approved"]
    rejected_ids = [doc.id for doc in rejected]
    db.commit()
    for doc, event in notify:
        _notify_doc(db, doc, event, _tg(caller))
    for doc in rejected:
        _tell_rejected(db, doc, caller)
    who = _who(caller)
    for doc_id in approved_ids:
        _retire("live_document", doc_id, "approved", who)
    for doc_id in rejected_ids:
        _retire("live_document", doc_id, "rejected", who)
    for doc_id in forgotten:
        _forget("live_document", doc_id)
    action_log.enrich(target_kind="batch", target_id=",".join(str(i) for i in body.ids[:20]),
                      details=[("mode", body.action), ("count", done),
                               ("skipped", max(len(body.ids) - done, 0))])
    for d in sorted(x for x in moved_days if x):
        _recopy(db, d)
    return {"ok": True, "affected": done, "refused": refused}


# ── deletion requests ────────────────────────────────────────────────────────

class BulkDeleteBody(BaseModel):
    manager_id: Optional[int] = None
    attend_date: str
    # The page's row key — on this page a Verifix employee id. Named after
    # /staff's field so the shared deletion dialog sends one shape to both.
    worker_names: List[str] = Field(default_factory=list)
    employee_ids: List[str] = Field(default_factory=list)
    replace_batch_id: Optional[str] = None


def _original(r: dict) -> dict:
    return {"job_title": r.get("job_title") or "", "schedule": r.get("schedule") or "",
            "hours_worked": r.get("hours_worked"), "clock_in": r.get("clock_in"),
            "clock_out": r.get("clock_out"), "verifix_code": r.get("verifix_code")}


@router.post("/attendance/bulk-delete")
def bulk_delete(body: BulkDeleteBody, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """A brigadir files a batch of deletion requests; an admin (or a
    `staff.attendance.delete` grantee) deletes at once (`staff.bulk_delete_attendance`)."""
    role = caller.get("role")
    granted = has_cap(db, caller, CAP_ATTENDANCE_DELETE)
    if role not in ("admin", "supervisor") and not granted:
        raise HTTPException(status_code=403, detail="Not allowed")
    ids = list(dict.fromkeys([str(x) for x in (body.employee_ids or body.worker_names) if str(x).strip()]))
    if not ids:
        raise HTTPException(status_code=400, detail="No workers specified")
    direct = role == "admin" or granted
    if direct:
        mid = body.manager_id or caller.get("role_id")
        if not mid:
            raise HTTPException(status_code=400, detail="manager_id required for admin")
        if not _cap_covers(db, caller, CAP_ATTENDANCE_DELETE, mid):
            raise HTTPException(status_code=403, detail="Admin only")
    else:
        mid = caller.get("role_id")
        if not mid:
            raise HTTPException(status_code=400, detail="Supervisor has no linked manager")
    d = _day_of(body.attend_date)
    _assert_open(db, mid, d)
    rd, ctx, ud = _build(db, mid, d)
    d = rd["day"]
    _assert_open(db, mid, d)            # the day BUILT — an empty date means today
    rows = _named(ud)
    batch = str(uuid4())
    now = datetime.now(timezone.utc)
    sup = _unit_name(db, mid)
    created: list[str] = []
    if not direct and body.replace_batch_id:
        for r in db.query(LiveDeletion).filter(LiveDeletion.batch_id == body.replace_batch_id,
                                               LiveDeletion.manager_id == mid,
                                               LiveDeletion.status == "pending").all():
            r.status = "rejected"
        db.flush()
    pending = {r.employee_id: r for r in db.query(LiveDeletion).filter(
        LiveDeletion.manager_id == mid, LiveDeletion.day == d, LiveDeletion.status == "pending")}
    touched: set = set()      # pending batches a direct delete answered rows of
    for eid in ids:
        r = rows.get(eid)
        if not r:
            continue
        if not direct and eid in pending:
            continue
        if direct and eid in pending:
            # The brigadir already asked for this one: the direct delete IS the
            # answer to that request. A second, approved row beside it would
            # leave the pending one to be approved later — two approved
            # deletions of one worker, and undoing one would not restore them.
            req = pending[eid]
            req.status = "approved"
            req.processed_by_telegram_id = _tg(caller)
            req.processed_by_name = _who(caller)
            req.processed_at = now
            if req.batch_id:
                touched.add(req.batch_id)
            created.append(r["worker_name"])
            continue
        db.add(LiveDeletion(
            batch_id=batch, manager_id=mid, day=d, employee_id=eid, worker_name=r["worker_name"],
            original=_original(r), status="approved" if direct else "pending",
            supervisor_telegram_id=_tg(caller) if not direct else None,
            supervisor_name=_who(caller) if not direct else sup,
            initiated_by="admin" if direct else None,
            processed_by_telegram_id=_tg(caller) if direct else None,
            processed_by_name=_who(caller) if direct else None,
            processed_at=now if direct else None))
        created.append(r["worker_name"])
    db.commit()
    if created:
        action_log.enrich(
            action=None if direct else "lab.live_delete_requested",
            target_kind="batch", target_id=batch, unit_id=mid, unit_name=sup, day=d,
            details=[("date", d.isoformat()), ("count", len(created)),
                     ("workers", ", ".join(created[:10]) + (f" +{len(created) - 10}" if len(created) > 10 else "")),
                     ("status", "approved" if direct else "pending")])
        params = {"supervisor_name": _who(caller), "count": len(created), "date": d,
                  "admin_name": _who(caller), "worker_name": ", ".join(created[:3])
                  + (f" +{len(created) - 3}" if len(created) > 3 else "")}
        if direct:
            _notify(db, "live_record_deleted", params, units=(mid,), supervisors=(mid,),
                    actor=_tg(caller), subject=("live_day", f"{mid}:{d.isoformat()}"))
        else:
            # The CARD first: admins and the requests grantees who can open the
            # page get the one-tap card and keep the bell row, with no second
            # DM about it (`dm_skip`). A card that fails costs the card, never
            # the notice.
            carded: set = set()
            try:
                from app.approvals import send_live_batch_to_admins
                carded = set(send_live_batch_to_admins(db, batch, mid, d, _who(caller), created) or ())
            except Exception:  # noqa: BLE001
                db.rollback()
                log.exception("staff-live: approval card for deletion batch %s failed", batch)
            _notify(db, "live_delete_request", params, units=(mid,), actor=_tg(caller),
                    subject=("live_batch", batch), dm_skip=tuple(carded))
    # A replaced batch's requests were just rejected: its card says so.
    if not direct and body.replace_batch_id:
        _settle_batch_card(db, body.replace_batch_id, _who(caller))
    # A direct delete that answered a pending request: once nothing in that
    # request's batch is pending, its card is settled (as applied).
    for token in sorted(touched):
        _settle_batch_card(db, token, _who(caller))
    return {"ok": True, "affected": len(created)}


class BatchBody(BaseModel):
    ids: Optional[List[int]] = None


def _batch_filter(token: str):
    if token.startswith("solo-"):
        try:
            return LiveDeletion.id == int(token[5:])
        except ValueError:
            return LiveDeletion.id == -1
    return LiveDeletion.batch_id == token


def _decide_deletions(reqs: list, action: str, caller: dict, db: Session) -> None:
    if caller.get("role") not in ("admin", "shift-manager") and not has_cap(db, caller, CAP_REQUESTS_APPROVE):
        raise HTTPException(status_code=403, detail="Not authorised")
    for r in reqs:
        if caller.get("role") == "shift-manager" and not shift_scope.covers(db, caller.get("role_id"), r.manager_id):
            raise HTTPException(status_code=403, detail="Not responsible for this unit")
        if (caller.get("role") not in ("admin", "shift-manager")
                and not scope_is_all(db, caller, CAP_REQUESTS_APPROVE)):
            units = _caller_units(db, caller)
            if units is not None and r.manager_id not in units:
                raise HTTPException(status_code=403, detail="Not authorised")
        if r.status == "pending" and _closed(db, r.manager_id, r.day) and action == "approved":
            pass   # /staff decides requests on a closed day too — that is what «confirmed» waits on
    now = datetime.now(timezone.utc)
    for r in reqs:
        r.status = action
        r.processed_by_telegram_id = _tg(caller)
        r.processed_by_name = _who(caller)
        r.processed_at = now


def _tell_decided(db: Session, reqs: list, action: str, caller: dict) -> None:
    by_unit: dict = defaultdict(list)
    for r in reqs:
        by_unit[(r.manager_id, r.day, r.batch_id or f"solo-{r.id}")].append(r.worker_name or "")
    for (mid, d, token), names in by_unit.items():
        _notify(db, "live_delete_approved" if action == "approved" else "live_delete_rejected",
                {"processor_name": _who(caller), "count": len(names), "date": d,
                 "worker_name": ", ".join(names[:3]) + (f" +{len(names) - 3}" if len(names) > 3 else "")},
                units=(mid,), supervisors=(mid,), actor=_tg(caller),
                subject=("live_batch", token), ntype="success" if action == "approved" else "warning")


def process_batch(token: str, status: str, caller: dict, db: Session,
                  ids: Optional[List[int]] = None) -> int:
    """THE decision on a deletion batch, shared by the two HTTP doors and the
    Telegram card (`approvals._decide_live_batch`): decide every pending row of
    the batch (or the `ids` among them — 404 with none), commit, tell the unit,
    and settle the card once nothing in the batch is pending. Returns how many
    rows were decided. Rights are `_decide_deletions`' (403 is the caller's)."""
    q = db.query(LiveDeletion).filter(_batch_filter(token), LiveDeletion.status == "pending")
    if ids:
        q = q.filter(LiveDeletion.id.in_(ids))
    # Locked until the commit: a withdraw (or a second decision) on the same rows
    # waits, and Postgres re-reads `status = 'pending'` once it has the lock — the
    # rows another decision just settled drop out instead of being decided twice.
    reqs = q.order_by(LiveDeletion.id).with_for_update().all()
    if not reqs:
        raise HTTPException(status_code=404, detail="No pending requests found in batch")
    days = {r.day for r in reqs}
    _decide_deletions(reqs, status, caller, db)
    db.commit()
    _tell_decided(db, reqs, status, caller)
    _settle_batch_card(db, token, _who(caller))
    if status == "approved":
        for d in sorted(days):
            _recopy(db, d)
    return len(reqs)


@router.post("/requests/batch/{batch_id}/approve")
def approve_batch(batch_id: str, body: BatchBody, db: Session = Depends(get_db),
                  caller: dict = Depends(_page)):
    n = process_batch(batch_id, "approved", caller, db, ids=body.ids)
    action_log.enrich(target_kind="batch", target_id=batch_id,
                      details=[("count", n)], changes=[("status", "pending", "approved")])
    return {"ok": True, "approved": n}


@router.post("/requests/batch/{batch_id}/reject")
def reject_batch(batch_id: str, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    n = process_batch(batch_id, "rejected", caller, db)
    action_log.enrich(target_kind="batch", target_id=batch_id,
                      details=[("count", n)], changes=[("status", "pending", "rejected")])
    return {"ok": True, "rejected": n}


@router.post("/requests/batch/{batch_id}/withdraw")
def withdraw_batch(batch_id: str, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    role, rid = caller.get("role"), caller.get("role_id")
    adm = _adm(db, caller)
    if role != "supervisor" and not adm:
        raise HTTPException(status_code=403, detail="Not authorised")
    q = db.query(LiveDeletion).filter(_batch_filter(batch_id), LiveDeletion.status == "pending")
    if role == "supervisor" and not adm:
        q = q.filter(LiveDeletion.manager_id == rid) if rid else \
            q.filter(LiveDeletion.supervisor_telegram_id == _tg(caller))
    reqs = q.order_by(LiveDeletion.id).with_for_update().all()
    if not reqs:
        raise HTTPException(status_code=404, detail="No pending requests found in batch")
    for r in reqs:
        r.status = "rejected"
    db.commit()
    action_log.enrich(target_kind="batch", target_id=batch_id,
                      details=[("count", len(reqs))], changes=[("status", "pending", "withdrawn")])
    _settle_batch_card(db, batch_id, _who(caller))
    return {"ok": True, "withdrawn": len(reqs)}


def _one_request(db: Session, req_id: int) -> LiveDeletion:
    """Locked until the commit: every caller reads `status` next and writes it."""
    r = db.query(LiveDeletion).filter(LiveDeletion.id == req_id).with_for_update().first()
    if not r:
        raise HTTPException(status_code=404, detail="Request not found")
    return r


@router.post("/requests/{req_id}/withdraw")
def withdraw_request(req_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    role, rid = caller.get("role"), caller.get("role_id")
    adm = _adm(db, caller)
    if role != "supervisor" and not adm:
        raise HTTPException(status_code=403, detail="Not authorised")
    r = _one_request(db, req_id)
    if r.status != "pending":
        raise HTTPException(status_code=409, detail="Can only withdraw pending requests")
    if role == "supervisor" and not adm and not ((rid and r.manager_id == rid) or r.supervisor_telegram_id == _tg(caller)):
        raise HTTPException(status_code=403, detail="Not your request")
    token = r.batch_id
    r.status = "rejected"
    db.commit()
    action_log.enrich(target_kind="request", target_id=req_id, target_name=r.worker_name,
                      unit_id=r.manager_id, day=r.day, changes=[("status", "pending", "withdrawn")])
    _settle_batch_card(db, token, _who(caller))
    return {"ok": True}


@router.post("/requests/{req_id}/approve")
def approve_request(req_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    r = _one_request(db, req_id)
    if r.status != "pending":
        raise HTTPException(status_code=409, detail="Request already processed")
    token = r.batch_id
    day = r.day
    _decide_deletions([r], "approved", caller, db)
    db.commit()
    action_log.enrich(target_kind="request", target_id=req_id, target_name=r.worker_name,
                      unit_id=r.manager_id, day=r.day, changes=[("status", "pending", "approved")])
    _tell_decided(db, [r], "approved", caller)
    _settle_batch_card(db, token, _who(caller))
    _recopy(db, day)
    return {"ok": True, "status": "approved"}


@router.post("/requests/{req_id}/reject")
def reject_request(req_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    r = _one_request(db, req_id)
    if r.status != "pending":
        raise HTTPException(status_code=409, detail="Request already processed")
    token = r.batch_id
    _decide_deletions([r], "rejected", caller, db)
    db.commit()
    action_log.enrich(target_kind="request", target_id=req_id, target_name=r.worker_name,
                      unit_id=r.manager_id, day=r.day, changes=[("status", "pending", "rejected")])
    _tell_decided(db, [r], "rejected", caller)
    _settle_batch_card(db, token, _who(caller))
    return {"ok": True, "status": "rejected"}


@router.post("/requests/{req_id}/undo")
def undo_request(req_id: int, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """Put a deleted worker back on the unit's day (admin / shift-manager)."""
    role = caller.get("role")
    adm = _adm(db, caller)
    if role != "shift-manager" and not adm:
        raise HTTPException(status_code=403, detail="Not authorised")
    r = _one_request(db, req_id)
    if r.status != "approved":
        raise HTTPException(status_code=409, detail="Can only undo approved requests")
    if role == "shift-manager" and not adm and not shift_scope.covers(db, caller.get("role_id"), r.manager_id):
        raise HTTPException(status_code=403, detail="Not responsible for this unit")
    r.status = "undone"
    db.commit()
    action_log.enrich(target_kind="request", target_id=req_id, target_name=r.worker_name,
                      unit_id=r.manager_id, day=r.day, changes=[("status", "approved", "undone")])
    _notify(db, "live_request_undone", {"worker_name": r.worker_name or "", "date": r.day,
                                        "undoer": _who(caller)},
            units=(r.manager_id,), supervisors=(r.manager_id,), actor=_tg(caller),
            subject=("live_day", f"{r.manager_id}:{r.day.isoformat()}"), ntype="warning")
    _recopy(db, r.day)
    return {"ok": True}


# ── the day close (the Tasdiqlash tab) ───────────────────────────────────────

def live_unplaced(db: Session, mid: int, d: date) -> list:
    """Who on this live unit-day has no cell — off the STORED read only (a
    badge never starts a Verifix read). The close re-checks on a full read."""
    rd = verifix_live.day_read(db, mid, d, stored_only=True)
    if rd.get("error"):
        return []
    ctx = live_staff.load(db, rd["day"], rd["directory"], rd["store"], rd["now"])
    return live_staff.unplaced(live_staff.unit_day(ctx, mid)["workers"])


@router.get("/approvals/day")
def approval_day(attend_date: Optional[str] = None, manager_id: Optional[int] = None,
                 db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """The day-close state of one unit-day (`staff.approval_day`)."""
    mid = _read_unit(db, caller, manager_id)
    d = _day_of(attend_date) or _unit_today(db, mid)[0]   # no date: the shift-day now
    closure = _closed(db, mid, d)
    pending = live_staff.pending_count(db, mid, d)
    unplaced: list = []
    if closure is None:
        # The STORED read only: a status badge must never start a Verifix read
        # (a day nobody has read yet simply counts nobody unplaced — the close
        # itself re-checks against a full read).
        rd = verifix_live.day_read(db, mid, d, stored_only=True)
        if not rd.get("error"):
            ctx = live_staff.load(db, rd["day"], rd["directory"], rd["store"], rd["now"])
            unplaced = live_staff.unplaced(live_staff.unit_day(ctx, mid)["workers"])
    state = "open" if closure is None else ("closed" if pending else "confirmed")
    return {
        "manager_id": mid, "date": d.isoformat(), "state": state, "closed": closure is not None,
        "closed_by": closure.closed_by_name if closure else None,
        "closed_at": closure.closed_at.isoformat() if closure and closure.closed_at else None,
        "pending_requests": pending,
        "can_reopen": _cap_covers(db, caller, CAP_DAY_REOPEN, mid),
        "needs_cell": len(unplaced),
        "needs_cell_names": [r["worker_name"] for r in unplaced[:20]],
        # Before the brigadir's clock their close is greyed out (`close_window`).
        "close_lock": None if closure is not None else close_window.lock(db, caller, mid, d),
    }


@router.get("/approvals/calendar")
def approvals_calendar(year: int = Query(..., ge=2000, le=2100), month: int = Query(..., ge=1, le=12),
                       manager_id: Optional[int] = None,
                       db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """Per-day close state for a month (`staff.approvals_calendar`): a day with
    a stored Verifix read is «open» until closed by hand; closed with nothing
    pending is «confirmed»."""
    mid = _read_unit(db, caller, manager_id)
    start = date(year, month, 1)
    end = date(year + (month == 12), (month % 12) + 1, 1)
    read_days = set()
    # A read covers this unit when it stamped the unit (`units`: its own read,
    # or a job pass that read it) — a v1 row's `all_at` still means the job read
    # every unit then — and only a unit with workload cells has any read at all.
    covers = or_(LiveVerifixRead.data["units"].has_key(str(mid)),
                 and_(LiveVerifixRead.data.has_key("all_at"),
                      ~LiveVerifixRead.data.contains({"v": 2})))
    lo, hi = verifix_live.day_key_range(start, end)
    q = db.query(LiveVerifixRead.key).filter(LiveVerifixRead.key >= lo, LiveVerifixRead.key < hi, covers)
    for (key,) in (q if verifix_live.had_cells(db, mid, start, end) else []):
        try:
            read_days.add(verifix_live.day_of_key(key))
        except ValueError:
            continue
    closes = {c.day: c for c in db.query(LiveDayClose).filter(
        LiveDayClose.manager_id == mid, LiveDayClose.day >= start, LiveDayClose.day < end)}
    pending_days = {d for (d,) in db.query(LiveDocument.day).filter(
        LiveDocument.manager_id == mid, LiveDocument.status == "draft",
        LiveDocument.day >= start, LiveDocument.day < end)} | {d for (d,) in db.query(LiveDeletion.day).filter(
            LiveDeletion.manager_id == mid, LiveDeletion.status == "pending",
            LiveDeletion.day >= start, LiveDeletion.day < end)}
    days = {}
    for d in sorted(read_days | set(closes)):
        if d in closes:
            c = closes[d]
            days[d.isoformat()] = {"status": "closed" if d in pending_days else "confirmed",
                                   "closed_by": c.closed_by_name,
                                   "closed_at": c.closed_at.isoformat() if c.closed_at else None}
        else:
            days[d.isoformat()] = {"status": "open"}
    return {"manager_id": mid, "manager_name": _unit_name(db, mid), "year": year, "month": month,
            "days": days}


class ApprovalBody(BaseModel):
    manager_id: Optional[int] = None
    date: str


# How old the stored read may be when Verifix cannot be reached at the close
# (ruling 14, 2026-10-06): the close goes ahead on it, its time named.
CLOSE_READ_MAX_MIN = 15


def _close_unit(db: Session, caller: dict, body_mid: Optional[int]) -> int:
    role = caller.get("role")
    adm = _adm(db, caller)
    if role == "supervisor" and not (adm and body_mid):
        mid = caller.get("role_id")
        if not mid:
            raise HTTPException(status_code=400, detail="Supervisor has no assigned manager")
        return mid
    if adm:
        if not body_mid:
            raise HTTPException(status_code=400, detail="manager_id required")
        return body_mid
    raise HTTPException(status_code=403, detail="Only supervisors or admins can close a day")


def _names(rows: list, n: int = 5) -> str:
    names = [r.get("worker_name") or "—" for r in rows[:n]]
    more = f" +{len(rows) - len(names)}" if len(rows) > len(names) else ""
    return f"{', '.join(names)}{more}"


def _no_checkout(ctx, ud: dict, mid: int) -> list:
    """Who has come and has no exit while the shift is OVER — the people the
    close names for the brigadir to answer (ruling 6): their named rows here,
    and the people standing here under another unit's name. Before the shift's
    end a worker still inside is simply inside, and the close waits."""
    now = ctx.now
    out, seen = [], set()
    cands = [r for r in ud["workers"] if r.get("split_of") is None] + [
        x for x in ud.get("extras") or [] if x.get("here")]
    for r in cands:
        eid = r["employee_id"]
        if eid in seen or not r.get("clock_in"):
            continue
        if r.get("status") not in ("inside", "break", "no_out"):
            continue
        w = live_staff.person(ctx, eid)
        p = w.p
        if p["end"] is None or now < p["end"]:
            continue
        seen.add(eid)
        # Where Verifix stands them (their org unit's cell) and their schedule:
        # what tells the brigadir a worker is on this day by Verifix's mistake
        # — fixed in Verifix, then «Verifix'dan yangilash».
        out.append({"employee_id": eid, "worker_name": r.get("worker_name"),
                    "clock_in": r.get("clock_in"), "end": p["end"].strftime("%H:%M"),
                    "status": r.get("status"), "here_as_extra": r.get("named_at") is not None,
                    "cell": live_staff._cell_of(ctx, w.home_cell), "schedule": w.schedule or None})
    return out


def _close_check(db: Session, mid: int, d: date, force: bool, stored_only: bool = False,
                 fresh_dir: bool = False, force_min_s: float = verifix_live.FORCE_MIN_S) -> dict:
    """What a live day's close waits on — THE gate, read by the dialog and
    re-checked by the close itself. `stored_only` inside a write: a Verifix
    read owns the session's transaction and would roll the write back."""
    rd = verifix_live.day_read(db, mid, d, force=force, stored_only=stored_only,
                               fresh_dir=fresh_dir, force_min_s=force_min_s)
    if rd.get("error"):
        raise _NoDay(rd)
    ctx = live_staff.load(db, rd["day"], rd["directory"], rd["store"], rd["now"])
    ud = live_staff.unit_day(ctx, mid)
    fixable = _no_checkout(ctx, ud, mid)
    fix_ids = {f["employee_id"] for f in fixable}
    busy = [r for r in live_staff.busy(ud) if r.get("employee_id") not in fix_ids]
    unplaced = live_staff.unplaced(ud["workers"])
    covered = rd.get("covered")
    age_min = ((rd["now"] - covered).total_seconds() / 60.0) if covered else None
    stale = bool(rd.get("read_error")) and (age_min is None or age_min > CLOSE_READ_MAX_MIN)
    fixes = [{"employee_id": f.employee_id, "worker_name": f.worker_name, "action": f.action,
              "out_time": f.out_time, "by": f.created_by}
             for f in ctx.fixes.values() if f.manager_id == mid]
    return {
        "ctx": ctx, "ud": ud, "rd": rd,
        "out": {
            "manager_id": mid, "date": rd["day"].isoformat(), "live": live_day.is_live(rd["day"]),
            "read_at": verifix_live._iso(covered), "read_error": (rd.get("read_error") or {}).get("message"),
            "stale": stale, "max_read_age_min": CLOSE_READ_MAX_MIN,
            "busy": [{"worker_name": r.get("worker_name"), "status": r.get("status")} for r in busy[:30]],
            "busy_count": len(busy),
            "no_checkout": fixable, "fixes": fixes,
            "unplaced": len(unplaced), "unplaced_names": [r["worker_name"] for r in unplaced[:20]],
            "came": ud["counts"]["came"], "pending": live_staff.pending_count(db, mid, rd["day"]),
            "closable": not (busy or fixable or unplaced or stale),
            "closed": _closed(db, mid, rd["day"]) is not None,
        },
    }


@router.get("/daily/close-check")
def close_check(attend_date: Optional[str] = None, manager_id: Optional[int] = None,
                force: bool = False, db: Session = Depends(get_db),
                caller: dict = Depends(_page)):
    """The close dialog's facts for one unit-day: the read it would close on,
    who keeps it open, who has no check-out (with what the brigadir answered),
    who has no cell. `force` = the dialog's «Verifix'dan yangilash»: the unit
    and the directory read from Verifix now — a past day's read stops when the
    next shift opens, and a cell corrected in Verifix since must reach it."""
    mid = _read_unit(db, caller, manager_id)
    d = _day_of(attend_date) or _unit_today(db, mid)[0]
    out = _close_check(db, mid, d, force=force, fresh_dir=force)["out"]
    # The brigadir's clock (`close_window`) keeps the confirm unarmed too; the
    # close itself refuses on the same answer.
    lk = close_window.lock(db, caller, mid, date.fromisoformat(out["date"]))
    out["close_lock"] = lk
    if lk:
        out["closable"] = False
    return out


class ClockFixBody(BaseModel):
    manager_id: Optional[int] = None
    date: str
    employee_id: str
    action: str                          # "exit" | "absent" | "clear"
    out_time: Optional[str] = None


@router.post("/daily/clock-fix")
def clock_fix(body: ClockFixBody, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """The brigadir's answer for a worker with no check-out (ruling 6): the
    exit time, or «did not come»; `clear` takes it back. Only on an OPEN day,
    only for somebody the close names."""
    mid = _close_unit(db, caller, body.manager_id)
    d = _day_of(body.date)
    if d is None:
        raise HTTPException(status_code=400, detail="Sana ko'rsatilmagan")
    _assert_open(db, mid, d)
    eid = str(body.employee_id)
    row = db.query(LiveClockFix).filter(LiveClockFix.day == d, LiveClockFix.employee_id == eid).first()
    if body.action == "clear":
        if row is not None:
            if row.manager_id != mid and not _adm(db, caller):
                raise HTTPException(status_code=403, detail="Boshqa brigada kiritgan javob")
            db.delete(row)
            db.commit()
            action_log.enrich(target_kind="worker", target_id=eid, unit_id=mid, day=d,
                              details=[("date", str(d)), ("worker", row.worker_name or eid)],
                              changes=[("clock_fix", row.action, None)])
        return {"ok": True}
    if body.action not in ("exit", "absent"):
        raise HTTPException(status_code=400, detail="Unknown action")
    if row is not None:
        # The answer belongs to the unit that gave it, replaced or cleared. A
        # dialog opened before another brigade answered for a worker lent
        # between the two would delete that answer on «exit» / «absent» — and the
        # answer is per person, so the other unit's CLOSED day lost the worker's
        # hours at its next re-copy. `clear` always refused this; so does replace.
        if row.manager_id != mid and not _adm(db, caller):
            raise HTTPException(status_code=403, detail="Boshqa brigada kiritgan javob")
        db.delete(row)
        db.flush()
    chk = _close_check(db, mid, d, force=False, stored_only=True)
    cand = next((f for f in chk["out"]["no_checkout"] if f["employee_id"] == eid), None)
    if cand is None:
        db.rollback()
        raise HTTPException(status_code=409, detail=(
            "Bu xodimning chiqishi Verifix'da bor yoki smena hali tugamagan."))
    out_time = None
    if body.action == "exit":
        out_time = _hhmm(body.out_time)
        if not out_time:
            db.rollback()
            raise HTTPException(status_code=400, detail="Chiqish vaqtini kiriting (SS:DD)")
        ctx = chk["ctx"]
        w = live_staff.person(ctx, eid)
        t = live_staff._at(ctx, (ctx.units.get(mid) or {}).get("shift"), out_time)
        if t is None or w.p["in"] is None or t <= w.p["in"] or t > ctx.now:
            db.rollback()
            raise HTTPException(status_code=400, detail=(
                f"Chiqish vaqti kelgan vaqtdan ({cand['clock_in']}) keyin va hozirgacha bo'lishi kerak."))
    db.add(LiveClockFix(manager_id=mid, day=d, employee_id=eid, worker_name=cand.get("worker_name"),
                        action=body.action, out_time=out_time, created_by=_who(caller),
                        created_tg=_tg(caller)))
    db.commit()
    action_log.enrich(target_kind="worker", target_id=eid, unit_id=mid,
                      unit_name=_unit_name(db, mid), day=d,
                      details=[("date", str(d)), ("worker", cand.get("worker_name") or eid)]
                              + ([("out_time", out_time)] if out_time else []),
                      changes=[("clock_fix", None, body.action)])
    return {"ok": True}


def _recopy(db: Session, d: Optional[date], only: Optional[int] = None) -> None:
    """A document of a live day was decided: re-copy every CLOSED unit of that
    day whose rows moved (ruling 13 — the receiving unit may have closed
    already). Best effort: a decision is never undone by its copy failing.
    `only` narrows it to one unit — the close's own check, below."""
    if d is None or not live_day.is_live(d):
        return
    try:
        closed = [m for (m,) in db.query(LiveDayClose.manager_id).filter(LiveDayClose.day == d)
                  if only is None or m == only]
        if not closed:
            return
        rd = None
        for mid in closed:
            rd = verifix_live.day_read(db, mid, d, stored_only=True)
            if not rd.get("error"):
                break
        if not rd or rd.get("error"):
            return
        ctx = live_staff.load(db, rd["day"], rd["directory"], rd["store"], rd["now"])
        live_projection.refresh(db, ctx, closed)
    except Exception:  # noqa: BLE001
        db.rollback()
        log.exception("staff-live: re-copying %s after a decision failed", d)


@router.post("/daily/close")
def close_day(body: ApprovalBody, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """A supervisor closes their own day, an admin anybody's (`staff.close_day`).

    On a LIVE day (`live_day.LIVE_FROM` on) the close takes the job's stored
    read (Verifix once more when the job is not keeping the day, or when that
    read would refuse — `close_fresh_s`),
    refuses while anybody is inside / on a break / due, while somebody has no
    check-out the brigadir has not answered, while a counted worker has no
    cell, or when Verifix cannot be reached and the stored read is older than
    `CLOSE_READ_MAX_MIN` — then writes the close, `DayApproval` and the copy
    into `attendance` (`live_projection`), so the загрузка exists at once."""
    role = caller.get("role")
    mid = _close_unit(db, caller, body.manager_id)
    d = _day_of(body.date)
    if d is None:
        raise HTTPException(status_code=400, detail="Sana ko'rsatilmagan")
    if d > _unit_today(db, mid)[0]:
        raise HTTPException(status_code=400, detail="Cannot close a future date")
    if _closed(db, mid, d):
        raise HTTPException(status_code=409, detail="Day is already closed")
    # A brigadir closes from the shift's clock on (`close_window`) — said before
    # any Verifix read, which would only be thrown away.
    lk = close_window.lock(db, caller, mid, d)
    if lk:
        action_log.enrich(target_kind="day", target_id=f"{mid}:{d}", unit_id=mid, day=d,
                          details=[("date", str(d)), ("blocked", "close_time"),
                                   ("close_after", lk["close_from"])])
        raise HTTPException(status_code=409, detail=close_window.refusal(lk))
    live = live_day.is_live(d)
    # «Reads Verifix once more» — unless the job is keeping this unit's day
    # (`close_fresh_s`: its pace for the day plus STALE_S), which it re-copies
    # whenever Verifix moves once the day is closed. Re-reading here was most
    # of every close: 7.5–11.7 s, then 9.1 s median on the 13 Oct DM.
    fresh_s = verifix_live.close_fresh_s(db, mid, d) if live else verifix_live.CLOSE_FRESH_S
    chk = _close_check(db, mid, d, force=live, force_min_s=fresh_s)
    # …but never REFUSE on the stored read alone: somebody it still shows
    # inside, due or without a check-out may have left a minute ago. Read
    # Verifix once (as every close did before) and judge the fresh read.
    rd0 = chk["rd"]
    if (live and fresh_s > verifix_live.CLOSE_FRESH_S
            and (chk["out"]["busy_count"] or chk["out"]["no_checkout"])
            and rd0.get("covered") is not None
            and (rd0["now"] - rd0["covered"]).total_seconds() >= verifix_live.CLOSE_FRESH_S):
        chk = _close_check(db, mid, d, force=True, force_min_s=verifix_live.CLOSE_FRESH_S)
    out, ctx, ud = chk["out"], chk["ctx"], chk["ud"]

    def refuse(reason: str, n: int, msg: str):
        action_log.enrich(target_kind="day", target_id=f"{mid}:{d}", unit_id=mid, day=d,
                          details=[("date", str(d)), ("blocked", reason), ("workers", n)])
        raise HTTPException(status_code=409, detail=msg)

    left = live_staff.unplaced(ud["workers"])
    if left:
        refuse("cells_missing", len(left),
               f"{len(left)} ta xodim yacheykaga biriktirilmagan: {_names(left)}. "
               f"«Yacheykalar» bo'limida ularni joylashtiring.")
    # The live day still moves while anybody is inside, out on a break or due:
    # the close waits for them (a closed day must not keep changing under it).
    on = [r for r in live_staff.busy(ud)
          if r.get("employee_id") not in {f["employee_id"] for f in out["no_checkout"]}]
    if on:
        refuse("still_on_shift", len(on),
               f"{len(on)} ta xodim hali smenada (ichkarida, tanaffusda yoki hali kelmagan): "
               f"{_names(on)}. Hamma chiqib ketgach kunni yoping.")
    if out["no_checkout"]:
        refuse("no_checkout", len(out["no_checkout"]),
               f"{len(out['no_checkout'])} ta xodimning chiqishi Verifix'da yo'q: "
               f"{_names(out['no_checkout'])}. Kunni yopish oynasida har biriga chiqish vaqtini "
               f"kiriting yoki «Kelmagan» deb belgilang.")
    if live and out["stale"]:
        refuse("verifix_unreachable", 0,
               f"Verifix'ga ulanib bo'lmadi, oxirgi o'qish {CLOSE_READ_MAX_MIN} daqiqadan eski "
               f"({(out['read_at'] or '—')[11:16]}). Birozdan keyin qayta urinib ko'ring.")
    settled = _settle_drafts_at_close(db, mid, d)
    db.add(LiveDayClose(manager_id=mid, day=d, closed_by_name=_who(caller)))
    copied = None
    if live:
        copied = live_projection.close(db, mid, ctx, _tg(caller), _who(caller))
    db.commit()
    _tell_drafts_settled(db, settled, caller)
    if live:
        # A document decided while this close was being built re-copied the
        # CLOSED units it could see, and this one's close was not committed yet:
        # its copy was built before that decision and nothing would copy it
        # again. Anything decided before this commit is visible now, anything
        # after it finds the close and re-copies by itself — so look once, now.
        # Best effort and one unit only; unchanged is a digest compare.
        _recopy(db, d, only=mid)
    pending = live_staff.pending_count(db, mid, d)
    action_log.enrich(target_kind="day", target_id=f"{mid}:{d}", unit_id=mid,
                      unit_name=_unit_name(db, mid), day=d,
                      details=[("date", str(d))] + ([("pending", pending)] if pending else [])
                              + ([("rows", copied)] if copied is not None else [])
                              + ([("read_at", (out["read_at"] or "")[11:16])] if live else []),
                      changes=[("status", "open", "closed")])
    _notify(db, "live_day_closed", {"closer_name": _who(caller), "date": d}, units=(mid,),
            # closed on the brigadir's behalf → they hear about it (`staff.close_day`)
            supervisors=() if role == "supervisor" and mid == caller.get("role_id") else (mid,),
            actor=_tg(caller),
            subject=("live_day", f"{mid}:{d.isoformat()}"), admins_bell_only=live)
    return {"ok": True, "state": "closed" if pending else "confirmed", "manager_id": mid,
            "date": body.date, "pending_requests": pending, "rows": copied,
            "read_at": out["read_at"]}


def _mark_auto_judged(db: Session, mid: int, d: date) -> None:
    """Record that the platform's own close has had its one turn at this
    unit-day (`live_day_notices` kind «auto_close»), uncommitted — the caller's
    transaction carries it. Idempotent."""
    from app.models import LiveDayNotice
    if not db.query(LiveDayNotice.id).filter_by(kind="auto_close", manager_id=mid, day=d).first():
        db.add(LiveDayNotice(kind="auto_close", manager_id=mid, day=d))


def _auto_close_one(db: Session, mid: int, d: date, name: str) -> int:
    """Close one unit-day on the platform's clock, whatever it still waits on
    (the operator, 2026-11-21 — «close it anyway and warn»). Reads the stored
    day, never Verifix: a pass of ~100 forced 7–11 s reads would starve the
    minute job. 1 = closed, 0 = nothing to close or retry next minute."""
    from sqlalchemy.exc import IntegrityError
    from app.services.verifix_live import _claim
    try:
        chk = _close_check(db, mid, d, force=False, stored_only=True)
    except _NoDay:
        _claim(db, "auto_close", mid, d)        # nothing was ever stored: nothing will be
        return 0
    out, ctx, ud = chk["out"], chk["ctx"], chk["ud"]
    if not (ud["counts"]["came"] or ud["counts"].get("extra_came")):
        _claim(db, "auto_close", mid, d)        # nobody came: no day to close
        return 0
    settled = _settle_drafts_at_close(db, mid, d)
    db.add(LiveDayClose(manager_id=mid, day=d, closed_by_name="System"))
    # The once-only marker rides in the close's own transaction: without it a
    # day an admin reopened was closed again by the next minute's pass.
    _mark_auto_judged(db, mid, d)
    try:
        copied = live_projection.close(db, mid, ctx, None, "System")
        db.commit()
    except IntegrityError:                       # a brigadir closed it in the same second
        db.rollback()
        return 0
    _tell_drafts_settled(db, settled, _SYSTEM)
    _recopy(db, d, only=mid)
    no_out, inside, no_cell = len(out["no_checkout"]), out["busy_count"], out["unplaced"]
    bad = no_out + inside + no_cell
    action_log.record_system("attendance", "lab.live_day_closed", db, target_kind="day",
                             target_id=f"{mid}:{d}", unit_id=mid, unit_name=name, day=d,
                             details=[("date", str(d)), ("closed_by", "System"), ("rows", copied),
                                      ("no_checkout", no_out), ("inside", inside), ("no_cell", no_cell)],
                             changes=[("status", "open", "closed")])
    names = ", ".join(f["worker_name"] or "—" for f in out["no_checkout"][:10])
    _notify(db, "live_day_auto_closed_warn" if bad else "live_day_auto_closed",
            {"date": d.strftime("%d.%m.%Y"), "unit": name, "no_exit": no_out, "inside": inside,
             "no_cell": no_cell, "missing": names or "—"},
            units=(mid,), supervisors=(mid,), ntype="warning" if bad else "info",
            subject=("live_day", f"{mid}:{d.isoformat()}"), admins_bell_only=not bad)
    return 1


def auto_close_due(db: Session, units: dict, with_cells: set) -> int:
    """The platform's own close (`close_window.auto_at`): shift-day D closes at
    D+1 10:00 (S1) / 19:00 (S2) — 21:00 for S2 when D+1 is a Friday, the
    plant's own clock where it has one (Almaty 19:00, `AUTO_AT_PLANT`) — for
    every unit nobody closed by hand, from the shift-day `AUTO_FROM`. The last 3
    days are looked at, so a stopped job catches up; each unit-day is judged
    ONCE (`live_day_notices` kind «auto_close»), so a day an admin reopens stays open."""
    from app.models import LiveDayNotice
    from app.startup import reopen_almaty_dec06, reopen_s2_nov26
    reopen_s2_nov26()     # 27 Nov only, until 21:00 — in the jobs-lock holder, never an old worker
    reopen_almaty_dec06()  # 7 Dec only, until 19:00 — the same reason
    plants = close_window.plant_of(db)
    now = datetime.now(verifix_live.TZ)
    n = 0
    for back in (1, 2, 3):
        d = now.date() - timedelta(days=back)
        if d < close_window.AUTO_FROM or not live_day.is_live(d):
            continue
        done = {m for (m,) in db.query(LiveDayClose.manager_id).filter(LiveDayClose.day == d)}
        tried = {m for (m,) in db.query(LiveDayNotice.manager_id).filter(
            LiveDayNotice.kind == "auto_close", LiveDayNotice.day == d)}
        for mid in sorted(with_cells - done - tried):
            if not close_window.auto_due(units[mid]["shift"], d, now, plants.get(mid)):
                continue
            try:
                n += _auto_close_one(db, mid, d, units[mid]["name"] or f"#{mid}")
            except Exception:  # noqa: BLE001 — the next minute tries again
                db.rollback()
                log.exception("staff-live: the automatic close of %s on %s failed", mid, d)
    return n


@router.post("/approvals/reopen")
def reopen_day(body: ApprovalBody, db: Session = Depends(get_db), caller: dict = Depends(_page)):
    if not body.manager_id:
        raise HTTPException(status_code=400, detail="manager_id required")
    if not (_cap_covers(db, caller, CAP_DAY_REOPEN, body.manager_id)
            or is_admin_or(db, caller, tab_cap("attendance"))):   # the attendance admin tab reopens too
        raise HTTPException(status_code=403, detail="Only an admin can re-open a closed day")
    d = _day_of(body.date)
    if d is None:
        raise HTTPException(status_code=400, detail="Sana ko'rsatilmagan")
    row = _closed(db, body.manager_id, d)
    appr = None
    if row is None and live_day.is_live(d):
        # A live day closed by the FILE flow only (a `DayApproval` with no live
        # close — closed on /staff before the floor reached this day) is still
        # locked on /production, /idle-cell and every KPI; the reopen lifts it.
        appr = db.query(DayApproval).filter_by(manager_id=body.manager_id, date=d).first()
    if row or appr:
        closer = row.closed_by_name if row else appr.approved_by_name
        if row:
            db.delete(row)
        # A reopened day stays open: the automatic close never takes it again
        # (days it closed before its own marker existed included).
        _mark_auto_judged(db, body.manager_id, d)
        removed = None
        if live_day.is_live(d):
            # The copy goes with the close (ruling 1); the next close copies again.
            removed = live_projection.unproject(db, body.manager_id, d)
        db.commit()
        action_log.enrich(target_kind="day", target_id=f"{body.manager_id}:{d}", unit_id=body.manager_id,
                          day=d, details=[("date", str(d)), ("closed_by", closer or "—")]
                          + ([("rows_removed", removed)] if removed is not None else []),
                          changes=[("status", "closed", "open")])
        _notify(db, "live_day_reopened", {"reopener_name": _who(caller), "date": d},
                units=(body.manager_id,), supervisors=(body.manager_id,), actor=_tg(caller),
                subject=("live_day", f"{body.manager_id}:{d.isoformat()}"), ntype="warning")
    return {"ok": True, "state": "open", "manager_id": body.manager_id, "date": body.date}


# ── cell placement (the Yacheykalar tab) ─────────────────────────────────────

def _can_place(db: Session, caller: dict, mid: int) -> bool:
    return _adm(db, caller) or (caller.get("role") == "supervisor"
                                and caller.get("role_id") == mid)


@router.get("/cell-placement")
def cell_placement(attend_date: Optional[str] = None, manager_id: Optional[int] = None,
                   db: Session = Depends(get_db), caller: dict = Depends(_page)):
    """The unit's day grouped by cell, the cell-less first (`staff.cell_placement`)."""
    from app.services.kpi_calculator import is_direct_role
    mid = _read_unit(db, caller, manager_id)
    rd, ctx, ud = _build(db, mid, _day_of(attend_date))
    d = rd["day"]
    closed = _closed(db, mid, d)

    def w_json(r: dict) -> dict:
        counted = not r.get("off_load") and is_direct_role(r.get("job_title"), r.get("hours_worked"), False)
        return {"id": r["id"], "worker_name": r["worker_name"], "job_title": r.get("job_title") or "",
                "hours": r.get("hours_worked") or 0.0, "clock_in_out": r.get("clock_in_out") or "",
                "counted": counted, "hc_weight": r.get("hc_weight"), "split_of": r.get("split_of"),
                "split_at": (r.get("clock_in") if r.get("split_of") is not None
                             else (r.get("clock_out") if r.get("hc_weight") is not None else None)),
                "from_unit": (r.get("moved") or {}).get("unit") if (r.get("moved") or {}).get("dir") == "in" else None}

    def hc(r: dict) -> float:
        if r.get("off_load") or not is_direct_role(r.get("job_title"), r.get("hours_worked"), False):
            return 0.0
        return 1.0 if r.get("hc_weight") is None else float(r["hc_weight"])

    by_code: dict = defaultdict(list)
    unplaced = []
    for r in ud["workers"]:
        if r.get("verifix_code"):
            by_code[r["verifix_code"]].append(r)
        elif r.get("clock_in"):
            unplaced.append(w_json(r))
    catalog = live_staff.cells_catalog(db, ctx, mid, ud["workers"])
    cells_out = []
    for c in catalog:
        rows = by_code.pop(c["verifix_code"], [])
        if not rows and not c.get("in_load"):
            continue
        cells_out.append({"verifix_code": c["verifix_code"], "cell_id": c["cell_id"],
                          "leader_name": c["leader_name"], "workers": [w_json(r) for r in rows],
                          "counted": round(sum(hc(r) for r in rows), 2), "total": len(rows),
                          "hours": round(sum(float(r.get("hours_worked") or 0) for r in rows), 1)})
    for code, rows in by_code.items():
        cells_out.append({"verifix_code": code, "cell_id": None, "leader_name": None,
                          "workers": [w_json(r) for r in rows],
                          "counted": round(sum(hc(r) for r in rows), 2), "total": len(rows),
                          "hours": round(sum(float(r.get("hours_worked") or 0) for r in rows), 1)})
    cells_out.sort(key=lambda c: c["verifix_code"])
    return {
        "manager_id": mid, "manager_name": rd["unit"]["name"], "shift": rd["unit"]["shift"],
        "date": d.isoformat(), "day_closed": closed is not None, "cells_required": True,
        "can_edit": closed is None and _can_place(db, caller, mid),
        "unplaced": unplaced, "cells": cells_out,
        "totals": {"cells": len(cells_out),
                   "workers": sum(1 for r in ud["workers"] if r.get("split_of") is None),
                   "counted": sum(c["counted"] for c in cells_out),
                   "hours": round(sum(c["hours"] for c in cells_out), 1),
                   "unplaced": len(unplaced)},
    }


class PlacementMove(BaseModel):
    attendance_id: int
    verifix_code: str


class PlacementSplit(BaseModel):
    attendance_id: int
    verifix_code: str
    second_code: str
    split_at: str


class PlacementBody(BaseModel):
    manager_id: Optional[int] = None
    date: str
    moves: List[PlacementMove] = []
    splits: List[PlacementSplit] = []
    unsplits: List[int] = []


@router.put("/cell-placement")
def save_cell_placement(body: PlacementBody, db: Session = Depends(get_db),
                        caller: dict = Depends(_page)):
    """Write a batch of placements, splits and un-splits (`staff.save_cell_placement`)."""
    mid = _read_unit(db, caller, body.manager_id)
    if not _can_place(db, caller, mid):
        raise HTTPException(status_code=403, detail="Only this unit's supervisor or an admin may place workers")
    d = _day_of(body.date)
    if _closed(db, mid, d):
        raise HTTPException(status_code=409, detail="Day is already closed")
    rd, ctx, ud = _build(db, mid, d)
    d = rd["day"]
    _assert_open(db, mid, d)            # the day BUILT — an empty date means today
    by_id = {r["id"]: r for r in ud["workers"]}
    valid = {c["code"] for c in ctx.cells.values() if c["manager_id"] == mid} | \
            {r["verifix_code"] for r in ud["workers"] if r.get("verifix_code") and not r.get("off_load")}

    def row(att_id: int) -> dict:
        r = by_id.get(att_id)
        if not r:
            raise HTTPException(status_code=404, detail="Worker row not found for this unit and date")
        return r

    def code_ok(code: str) -> str:
        code = (code or "").strip()
        if code not in valid:
            raise HTTPException(status_code=400, detail=f"«{code}» — bu brigadaning yacheykasi emas")
        return code

    def placement(eid: str) -> LivePlacement:
        p = (db.query(LivePlacement).filter(LivePlacement.manager_id == mid, LivePlacement.day == d,
                                            LivePlacement.employee_id == eid).first())
        if p is None:
            p = LivePlacement(manager_id=mid, day=d, employee_id=eid, verifix_code="")
            db.add(p)
        return p

    moved = split_n = unsplit_n = 0
    for sec_id in dict.fromkeys(body.unsplits):
        r = row(sec_id)
        if r.get("split_of") is None:
            raise HTTPException(status_code=400, detail="That row is not the second half of a split")
        p = placement(r["employee_id"])
        p.second_code = p.split_at = None
        p.updated_by = _who(caller)
        unsplit_n += 1
    for m in body.moves:
        r = row(m.attendance_id)
        p = placement(r["employee_id"])
        p.verifix_code = code_ok(m.verifix_code)
        p.second_code = p.split_at = None
        p.updated_by = _who(caller)
        moved += 1
    for sp in body.splits:
        r = row(sp.attendance_id)
        if r.get("split_of") is not None or r.get("hc_weight") is not None:
            raise HTTPException(status_code=400, detail="That worker is already split")
        first, second = code_ok(sp.verifix_code), code_ok(sp.second_code)
        if first == second:
            raise HTTPException(status_code=400, detail="Ikkala yacheyka bir xil bo'lishi mumkin emas")
        at = _hhmm(sp.split_at)
        t = live_staff._at(ctx, (ctx.units.get(mid) or {}).get("shift"), at) if at else None
        start = datetime.fromisoformat(r["in_at"]) if r.get("in_at") else None
        stop = datetime.fromisoformat(r["out_at"]) if r.get("out_at") else ctx.now
        if not (t and start and start < t < stop):
            raise HTTPException(status_code=400,
                                detail=f"{r['worker_name']}: «{sp.split_at}» bu xodimning ish vaqtidan tashqarida")
        p = placement(r["employee_id"])
        p.verifix_code, p.second_code, p.split_at = first, second, at
        p.updated_by = _who(caller)
        split_n += 1
    db.commit()
    _, ctx2, ud2 = _build(db, mid, d)
    left = live_staff.unplaced(ud2["workers"])
    action_log.enrich(target_kind="day", target_id=f"{mid}:{d}", unit_id=mid, day=d,
                      details=[("date", str(d)), ("moved", moved), ("split", split_n),
                               ("unsplit", unsplit_n), ("still_unplaced", len(left))])
    return {"ok": True, "moved": moved, "split": split_n, "unsplit": unsplit_n, "unplaced": len(left)}


# ── Excel ────────────────────────────────────────────────────────────────────

class ExportRow(BaseModel):
    worker_name: Optional[str] = None
    job_title: Optional[str] = None
    cell: Optional[str] = None
    schedule: Optional[str] = None
    clock_in: Optional[str] = None
    clock_out: Optional[str] = None
    status: Optional[str] = None
    hours_worked: Optional[float] = None
    early_arrival_min: Optional[float] = None
    effective_hours: Optional[float] = None


class ExportBody(BaseModel):
    manager_id: int
    attend_date: str
    rows: List[ExportRow] = Field(..., max_length=5000)
    extra_hours: Optional[float] = None


@router.post("/attendance/export")
def export_attendance(request: Request, body: ExportBody, db: Session = Depends(get_db),
                      caller: dict = Depends(_page)):
    """/staff's workbook, with the clock split in two and the live status — the
    rows on screen, filtered and in the viewer's alphabet."""
    import openpyxl
    from io import BytesIO
    from openpyxl.styles import Alignment, Font, PatternFill
    _read_unit(db, caller, body.manager_id)
    manager = _unit_name(db, body.manager_id) or f"#{body.manager_id}"
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Attendance"
    has_cell = any((r.cell or "").strip() for r in body.rows)
    headers = (["Date", "Manager", "Worker", "Lavozim"] + (["Yacheyka"] if has_cell else [])
               + ["Jadval", "Keldi", "Ketdi", "Holat", "Soat", "Early Arrival (min)", "Eff. Hours"])
    ws.append(headers)
    fill = PatternFill(fill_type="solid", fgColor="1C4ED8")
    for i in range(1, len(headers) + 1):
        c = ws.cell(1, i)
        c.font, c.fill = Font(bold=True, color="FFFFFF", size=10), fill
        c.alignment = Alignment(horizontal="center", vertical="center")
    even = PatternFill(fill_type="solid", fgColor="F1F5F9")
    for n, r in enumerate(body.rows, 2):
        row = [body.attend_date, manager, r.worker_name or "", r.job_title or ""]
        if has_cell:
            row.append(r.cell or "")
        row += [r.schedule or "", r.clock_in or "", r.clock_out or "", r.status or "",
                r.hours_worked, r.early_arrival_min, r.effective_hours]
        ws.append(row)
        if n % 2 == 0:
            for i in range(1, len(headers) + 1):
                ws.cell(n, i).fill = even
    if body.extra_hours:
        ws.append([])
        ws.append(["", "", "Qo'shimcha soat", "", *([""] if has_cell else []), "", "", "", "",
                   round(body.extra_hours, 2)])
    widths = [13, 30, 42, 26] + ([12] if has_cell else []) + [18, 9, 9, 16, 8, 18, 12]
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = w
    buf = BytesIO()
    wb.save(buf)
    fname = f"verifix_live_{body.attend_date}.xlsx"
    resp = deliver_xlsx(request, caller, fname, buf.getvalue(),
                        f"📊 Verifix davomat — {body.attend_date} • {manager} • {len(body.rows)}",
                        chat_id=_tg(caller))
    action_log.enrich(target_kind="day", target_id=f"{body.manager_id}:{body.attend_date}",
                      unit_id=body.manager_id, unit_name=manager,
                      details=[("date", body.attend_date), ("rows", len(body.rows)), ("file", fname)])
    return resp
