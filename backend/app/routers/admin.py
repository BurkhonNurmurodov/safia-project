from typing import Annotated, List, Optional
from datetime import datetime, timezone
import html
import logging
import mimetypes
import os
import tempfile

import requests
from concurrent.futures import ThreadPoolExecutor
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile, File
from fastapi.responses import StreamingResponse
from fastapi.security import OAuth2PasswordBearer
import jwt
from jwt import PyJWTError as JWTError
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app import identity
from app.capability_alerts import alert_grant_use, tv
from app.capabilities import (
    CAP_CELLS_MANAGE, CAP_CLEANUP, CAP_EXAM_MANAGE, CAP_PAGE_PREFIX,
    CAP_PROFILES_MANAGE, CAP_USERS_MANAGE,
    CAPABILITIES, CAPABILITY_GROUPS, CAPABILITY_KEYS, DENIABLE_KEYS, MODE_DENY,
    SCOPES, UNGRANTABLE_ROLES,
    apply_caps, apply_profile_perms, cap_scope, caller_caps, caller_denied_pages,
    capability_pages, capability_tabs, exceeds_grantable, grantable_caps, is_admin_or,
    page_admin, page_admin_cap, page_cap, profile_unit_ids, require_cap, require_tab, tab_cap, _menus_follow,
)
from app.config import settings
from app.database import get_db
from app.models import (
    Admin, Manager, Attendance, CapabilityAudit, CapabilityUse, ProfilePermission,
    UserCapability,
    RoleProfile, SheetSource, AppSetting, TelegramUser, TelegramUserRole,
    EditRequest, HrDocument, DayApproval, DailySubmission, LeaderSyncMeta,
    VerifixSyncItem,
)
from app.services import action_log, admin_guard, leader_ai, org_chart, plan_requests
from app.services.verifix_parser import parse_verifix_file
from app.services.sheets_sync import sync_leaders_sheet, sync_quality_sheet
from app.permissions import (
    get_page_access, set_page_access, role_can_access, require_page, PAGE_KEYS, TOGGLEABLE_ROLES,
)
from app.routers.auth import VALID_ROLES
from app.security import require_auth
from app.upload_guard import check_dump_name, validate_db_dump, validate_spreadsheet

log = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/webapp")


def verify_admin(token: Annotated[str, Depends(oauth2_scheme)]):
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
        if payload.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Admin access required")
        return payload
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


def verify_refresh_access(
    name: str,
    token: Annotated[str, Depends(oauth2_scheme)],
    db: Session = Depends(get_db),
):
    """Sheet re-sync is admin-only (or the «data» tab's grant), except the
    leaders sheet: anyone who can open the Leaders page may refresh it (the refresh button is shown to every such
    profile), since they re-sync from the page and each still only reads their
    own scoped rows afterwards."""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    role = payload.get("role")
    if is_admin_or(db, payload, tab_cap("data")):
        return payload
    if name == "leaders" and role_can_access(role, ["leaders"], get_page_access(db),
                                             capability_pages(db, payload),
                                             caller_denied_pages(db, payload)):
        return payload
    raise HTTPException(status_code=403, detail="Admin access required")


# A plain `def` (threadpool): parsing the files must not hold the event loop.
@router.post("/upload")
def upload_verifix(
    files: list[UploadFile] = File(...),
    admin_payload: dict = Depends(require_tab("attendance")),
    db: Session = Depends(get_db),
):
    results = []
    landed = []          # (unit id, unit name, date, rows, file) per file that stuck
    for f in files:
        content = f.file.read()
        try:
            validate_spreadsheet(f, content)
        except HTTPException as e:
            results.append({"file": f.filename, "status": "error", "detail": e.detail})
            continue
        mgr_id, date, rows = parse_verifix_file(content, f.filename)
        if mgr_id is None or date is None:
            results.append({"file": f.filename, "status": "error", "detail": "Invalid filename format"})
            continue

        manager = db.query(Manager).filter(Manager.id == mgr_id).first()
        if not manager:
            results.append({"file": f.filename, "status": "error", "detail": f"Manager ID {mgr_id} not found"})
            continue
        mgr_name = manager.name      # snapshot, before the commit below expires it
        from app.services import live_day
        if live_day.is_live(date):
            # A live day is read live and copied at the brigadir's close — a file
            # here would wipe that copy (ruling 16, 2026-10-06).
            results.append({"file": f.filename, "status": "error",
                            "detail": "Bu kun jonli o'qiladi — «Verifix to'g'irlash» sahifasida."})
            continue

        db.query(Attendance).filter(
            Attendance.manager_id == mgr_id,
            Attendance.date == date
        ).delete()

        inserted = 0
        for r in rows:
            db.add(Attendance(manager_id=mgr_id, date=date, **r))
            inserted += 1

        # A re-upload over a day that already had approved → task exchanges brings
        # every worker's full row back while the exchange docs stay, so task-assigned
        # workers would reappear with full hours and get re-counted (zagruzka etc.).
        # Re-apply those within-unit → task effects over the fresh rows to restore
        # the intended state. (First-time uploads have no approved docs → a no-op.)
        from app.routers.staff import reapply_task_exchanges
        reapply_task_exchanges(db, mgr_id, date)

        # Tell this unit's supervisor their verifix data landed for this date so
        # they can make their changes (exchanges, role changes, deletions) and
        # close the day. The day's close-state is intentionally left untouched —
        # a re-upload over an already-closed day notifies but stays closed.
        # Best-effort: a missing supervisor or Telegram hiccup must not fail the
        # upload, and the notification commits together with the attendance rows.
        try:
            from app.routers.staff import notify_supervisor_verifix_upload
            notify_supervisor_verifix_upload(db, mgr_id, date)
        except Exception:
            pass

        db.commit()
        results.append({"file": f.filename, "status": "ok", "rows_inserted": inserted})
        landed.append((mgr_id, mgr_name, date, inserted, f.filename))

    days = {x[2] for x in landed}
    units = {(x[0], x[1]) for x in landed}
    day = next(iter(days)) if len(days) == 1 else None
    unit = next(iter(units)) if len(units) == 1 else None
    details = [("files", len(files)), ("count", len(landed)),
               ("rows", sum(x[3] for x in landed))]
    if len(landed) == 1:
        details.append(("file", landed[0][4]))
    if unit:
        details.append(("unit", unit[1]))
    if day:
        details.append(("date", str(day)))
    action_log.enrich(
        target_kind="day",
        target_id=f"{unit[0]}:{day}" if (unit and day) else None,
        target_name=unit[1] if unit else None,
        unit_id=unit[0] if unit else None,
        unit_name=unit[1] if unit else None,
        day=day, details=details,
    )
    return {"results": results}


class DeleteAttendanceBody(BaseModel):
    date: str
    manager_ids: list[int]


@router.post("/delete-attendance")
def delete_attendance(
    body: DeleteAttendanceBody,
    caller: dict = Depends(require_cap(CAP_CLEANUP)),
    db: Session = Depends(get_db),
):
    """Wipe a whole day's footprint for the given supervisors (units) — used to
    undo a verifix upload that landed on the wrong date.

    For each (manager, date) this removes the attendance rows AND everything that
    hangs off them so the day is fully reset (not left "closed but empty" or with
    orphaned edit requests / documents): EditRequest, HrDocument (+history via DB
    cascade), DayApproval, DailySubmission. A subsequent correctly-named upload
    recreates the day cleanly.
    """
    try:
        d = datetime.strptime(body.date, "%Y-%m-%d").date()
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="Invalid date format (expected YYYY-MM-DD)")

    if not body.manager_ids:
        raise HTTPException(status_code=400, detail="No supervisors selected")

    # This wipes a day irreversibly, so an "own"-scoped grant must not reach a
    # unit outside the profile's normal scoping. Refuse the whole call rather
    # than silently skipping units — a partial wipe is worse than none.
    if caller.get("role") != "admin" and cap_scope(db, caller, CAP_CLEANUP) != "all":
        allowed = profile_unit_ids(db, identity.viewer_profile_key(db, caller))
        if allowed is not None and any(m not in allowed for m in body.manager_ids):
            raise HTTPException(status_code=403, detail="Some units are outside your scope")

    results = []
    total_rows = 0
    for mgr_id in body.manager_ids:
        manager = db.query(Manager).filter(Manager.id == mgr_id).first()
        if not manager:
            results.append({"manager_id": mgr_id, "status": "error", "detail": "Manager not found"})
            continue

        rows = db.query(Attendance).filter(
            Attendance.manager_id == mgr_id, Attendance.date == d,
        ).delete(synchronize_session=False)
        db.query(EditRequest).filter(
            EditRequest.manager_id == mgr_id, EditRequest.date == d,
        ).delete(synchronize_session=False)
        db.query(HrDocument).filter(
            HrDocument.manager_id == mgr_id, HrDocument.date == d,
        ).delete(synchronize_session=False)
        db.query(DayApproval).filter(
            DayApproval.manager_id == mgr_id, DayApproval.date == d,
        ).delete(synchronize_session=False)
        from app.services import live_day
        if live_day.is_live(d):
            # A live day's close and its copy go with the day it stands for.
            from app.models import LiveDayClose, LiveProjection
            db.query(LiveDayClose).filter(LiveDayClose.manager_id == mgr_id,
                                          LiveDayClose.day == d).delete(synchronize_session=False)
            db.query(LiveProjection).filter(LiveProjection.manager_id == mgr_id,
                                            LiveProjection.day == d).delete(synchronize_session=False)
        db.query(DailySubmission).filter(
            DailySubmission.manager_id == mgr_id, DailySubmission.date == d,
        ).delete(synchronize_session=False)

        total_rows += rows
        results.append({
            "manager_id": mgr_id,
            "manager_name": manager.name,
            "status": "ok",
            "rows_deleted": rows,
        })

    db.commit()
    alert_grant_use(
        db, caller, CAP_CLEANUP, "cleanup.wipe",
        details=[("date", body.date), ("deleted_rows", total_rows)],
        changes=[(r["manager_name"], r["rows_deleted"], None)
                 for r in results if r["status"] == "ok"],
    )
    ok = [r for r in results if r["status"] == "ok"]
    one = ok[0] if len(ok) == 1 else None
    action_log.enrich(
        target_kind="unit" if one else "day",
        target_id=one["manager_id"] if one else None,
        target_name=one["manager_name"] if one else None,
        unit_id=one["manager_id"] if one else None,
        unit_name=one["manager_name"] if one else None,
        day=d,
        details=[("date", body.date), ("count", len(ok)), ("rows", total_rows)],
        changes=[(r["manager_name"], r["rows_deleted"], None) for r in ok],
    )
    return {"date": body.date, "rows_deleted": total_rows, "results": results}


# The загрузка's two sheets, DISCONNECTED on 2026-11-17 (docs/zagruzka.md): their
# rows are the frozen history, so an old admin tab may neither re-point nor
# Refresh them — a Refresh would wipe that history and reload whatever the
# sheet holds today.
RETIRED_SHEETS = ("source", "shift_report")


def _refuse_retired(name: str) -> None:
    if name in RETIRED_SHEETS:
        raise HTTPException(status_code=410, detail=(
            f"Sheet '{name}' is disconnected: its history is stored in the "
            "database and the загрузка reads the platform's own pages."))


@router.get("/sheet-sources")
def get_sheet_sources(db: Session = Depends(get_db), _: dict = Depends(require_tab("data"))):
    return db.query(SheetSource).all()


@router.get("/service-account")
def get_service_account(_: dict = Depends(require_tab("data"))):
    """The Google service account email that source sheets must be shared with."""
    from app.services.sheets_reader import get_service_account_email
    return {"email": get_service_account_email()}


@router.put("/sheet-sources/{name}")
def update_sheet_source(
    name: str,
    payload: dict,
    db: Session = Depends(get_db),
    _: dict = Depends(require_tab("data")),
):
    _refuse_retired(name)
    src = db.query(SheetSource).filter(SheetSource.name == name).first()
    old_id = src.sheet_id if src else None
    if not src:
        src = SheetSource(name=name, sheet_id=payload["sheet_id"])
        db.add(src)
    else:
        src.sheet_id = payload["sheet_id"]
    db.commit()
    db.refresh(src)
    action_log.enrich(
        target_kind="setting", target_id=name, target_name=name,
        details=[("source", name)],
        changes=[("value", old_id, src.sheet_id)],
    )
    return src


def _log_sheet_refresh(name: str, result: Optional[dict] = None, **extra) -> None:
    """Name the sheet a Refresh actually pulled, for the action register."""
    det = [("source", name)]
    rows = sum(v for k, v in (result or {}).items()
               if k.endswith("_rows") and isinstance(v, int))
    if rows:
        det.append(("rows", rows))
    det += [(k, v) for k, v in extra.items() if v]
    action_log.enrich(target_kind="setting", target_id=name, target_name=name,
                      details=det)


@router.post("/refresh-sheet/{name}")
def refresh_sheet(
    name: str,
    db: Session = Depends(get_db),
    caller: dict = Depends(verify_refresh_access),
):
    _refuse_retired(name)
    src = db.query(SheetSource).filter(SheetSource.name == name).first()
    if not src:
        raise HTTPException(status_code=404, detail=f"Sheet '{name}' not configured")

    try:
        if name == "leaders":
            result = sync_leaders_sheet(src.sheet_id, db)
            # Stamp the sync time so the Leaders page can show "last updated".
            meta = db.query(LeaderSyncMeta).filter_by(id=1).first()
            if not meta:
                meta = LeaderSyncMeta(id=1)
                db.add(meta)
            meta.last_synced = datetime.now(timezone.utc)
            meta.ok = True
            meta.message = None
            meta.row_count = result.get("leader_rows", 0)
            db.commit()
            # `restamp` queues nothing. The sync re-dates night rows onto the
            # night they report on, which changes the window their photos are
            # judged against — so the verdicts it invalidated are re-pointed and
            # their date flags recomputed here, from clocks already stored. No
            # image fetch, no Gemini call: this used to require a paid re-check
            # and so, in practice, never happened.
            leader_ai.restamp(db)

            # ── the automatic regime submits itself (user, 2026-08-14) ────────
            # Shift 1 from `leader_ai.AUTO_FROM` is checked without anyone
            # pressing anything: Refresh is what brings new submissions into the
            # platform, so it is the honest place to hand them to the reviewer.
            #
            # This is NOT the bulk auto-trigger the user banned three times, and
            # the difference is the bound, not the intent: `auto_discover` can
            # only ever reach shift-1 reports dated on or after one fixed day,
            # so its worst case is this week's checklists — never the archive
            # walk `discover()` performs, which is still reachable only from the
            # «Tekshirish» modal that counts the work and asks first. The count
            # queued is returned so the press states what it produced instead of
            # spending silently.
            #
            # Everything else stays drain-only: the kick moves rows that are
            # ALREADY queued and can never add any.
            queued = leader_ai.auto_discover(db)
            # …and it announces itself as a RUN. Queueing work invisibly is how
            # the progress strip came to describe one thing while the queue held
            # another: a hand-picked re-check would sit at «150 / 150 · 100%»
            # with nine hundred auto-queued rows behind it and nothing on screen
            # tying them together. `note_auto_run` gives this the same bar, ETA,
            # Stop button and detail view an operator-started run gets, because
            # everything that reads progress reads that one record. It refuses
            # to displace a LIVE run, so a re-check somebody deliberately
            # narrowed to one brigadir is never silently widened by a Refresh.
            if queued:
                leader_ai.note_auto_run(
                    db, queued,
                    caller.get("full_name") or caller.get("username") or "",
                )
            leader_ai.run_async(discover_first=False)
            _log_sheet_refresh(name, result, queued=queued)
            return {"status": "ok", "sheet": name, "ai_queued": queued, **result}

        if name == "quality":
            result = sync_quality_sheet(src.sheet_id, db)
            _log_sheet_refresh(name, result)
            return {"status": "ok", "sheet": name, **result}

        if name == "ontime":
            # 1.2 M order rows take minutes to read — longer than Cloudflare
            # waits — so the read runs on a thread of its own and the press
            # answers at once (services/ontime_sync.py); /ontime shows it land.
            from app.services import ontime_sync
            started = ontime_sync.start_read(
                f"admin:{caller.get('full_name') or caller.get('username') or ''}")
            _log_sheet_refresh(name, None, started=started)
            return {"status": "started" if started else "busy", "sheet": name}

        if name == "brak":
            # ~56 000 rows × 45 columns: a read of its own thread, like «ontime»
            # (services/brak_sync.py); /brak shows it land.
            from app.services import brak_sync
            started = brak_sync.start_read(
                f"admin:{caller.get('full_name') or caller.get('username') or ''}")
            _log_sheet_refresh(name, None, started=started)
            return {"status": "started" if started else "busy", "sheet": name}

        _log_sheet_refresh(name)
        return {"status": "ok", "sheet": name}

    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to sync sheet: {e}")


# A settings value goes into the action register verbatim, so anything that
# smells like a credential is masked there — an audit trail must not become
# the second place a key is readable.
_SECRET_HINTS = ("key", "token", "secret", "password")


def _log_value(key: str, value):
    if any(h in (key or "").lower() for h in _SECRET_HINTS):
        return "•••" if value else value
    return value


# The grants whose editor reads and writes settings (the /zagruzka and /ontime
# band editors, the exam's pass mark) — each limited to its own keys below.
_SETTINGS_EDITORS = (page_admin_cap("zagruzka"), page_admin_cap("ontime"), page_admin_cap("shift-daily"),
                     CAP_EXAM_MANAGE)


def _setting_keys_for(db: Session, caller: dict) -> Optional[set[str]]:
    """The keys the caller may read and write here: None (every key) for an
    admin; a grantee only the keys of the editor their grant opens. Every
    other key (the integrations' tokens and addresses among them) stays a real
    admin's: this one door covers the whole settings table."""
    if caller.get("role") == "admin":
        return None
    from app.routers.settings import STATUS_BANDS_KEY, ZAGRUZKA_BANDS
    from app.services.exam import SETTING_BADGE, SETTING_PASS_MARK
    by_cap = {
        page_admin_cap("zagruzka"): {key for fields in ZAGRUZKA_BANDS.values()
                                     for key, _d in fields.values()},
        page_admin_cap("ontime"):   {STATUS_BANDS_KEY},
        page_admin_cap("shift-daily"): {STATUS_BANDS_KEY},   # «Smena hisoboti»'s editor
        CAP_EXAM_MANAGE:            {SETTING_PASS_MARK, SETTING_BADGE},
    }
    held = caller_caps(db, caller)
    return set().union(*(keys for cap, keys in by_cap.items() if cap in held))


@router.get("/settings")
def get_settings(db: Session = Depends(get_db),
                 caller: dict = Depends(require_cap(*_SETTINGS_EDITORS))):
    keys = _setting_keys_for(db, caller)
    rows = db.query(AppSetting).all()
    # The test profiles' build summary is «Test profillar»'s alone (docs/test-profiles.md).
    return {r.key: r.value for r in rows
            if (keys is None or r.key in keys) and r.key != "test_world_last_build"}


@router.put("/settings")
def update_settings(
    payload: dict,
    db: Session = Depends(get_db),
    caller: dict = Depends(require_cap(*_SETTINGS_EDITORS)),
):
    keys = _setting_keys_for(db, caller)
    if keys is not None and any(key not in keys for key in payload):
        raise HTTPException(status_code=403, detail="Admin access required")
    changed = []
    for key, value in payload.items():
        row = db.query(AppSetting).filter(AppSetting.key == key).first()
        new = str(value)
        if row:
            old = row.value
            row.value = new
            if old != new:
                changed.append((key, _log_value(key, old), _log_value(key, new)))
        else:
            db.add(AppSetting(key=key, value=new))
            changed.append((key, None, _log_value(key, new)))
    db.commit()
    action_log.enrich(
        target_kind="setting",
        target_id=changed[0][0] if len(changed) == 1 else None,
        target_name=changed[0][0] if len(changed) == 1 else None,
        details=[("count", len(changed))],
        changes=changed,
    )
    return {"status": "ok"}


# ── HR contact for job seekers (docs/registration.md) ─────────────────────────

@router.get("/hr-contact")
def get_hr_contact(db: Session = Depends(get_db), _: dict = Depends(require_cap(CAP_USERS_MANAGE))):
    from app.services import hr_contact
    return {"contact": hr_contact.get(db)}


@router.put("/hr-contact")
def put_hr_contact(payload: dict, db: Session = Depends(get_db),
                   _: dict = Depends(require_cap(CAP_USERS_MANAGE))):
    """Save where job seekers are sent, then rewrite the bot's Telegram
    description to name it. A failed Telegram call never undoes the save —
    `bot_synced: false` tells the panel to say so."""
    from app.services import hr_contact
    from app.telegram_bot import set_bot_descriptions
    try:
        value = hr_contact.normalize(payload.get("contact"))
    except ValueError:
        raise HTTPException(status_code=422, detail="hr_contact_invalid")
    old = hr_contact.get(db)
    row = db.get(AppSetting, hr_contact.KEY)
    if row:
        row.value = value
    else:
        db.add(AppSetting(key=hr_contact.KEY, value=value))
    db.commit()
    action_log.enrich(target_kind="setting", target_id=hr_contact.KEY,
                      target_name=hr_contact.KEY,
                      changes=[(hr_contact.KEY, old or None, value or None)])
    return {"contact": value, "bot_synced": set_bot_descriptions(value)}


# ── User management ───────────────────────────────────────────────────────────

@router.get("/users")
def list_users(
    db: Session = Depends(get_db),
    _: dict = Depends(require_cap(CAP_USERS_MANAGE)),
):
    users = db.query(TelegramUser).order_by(TelegramUser.created_at.desc()).all()
    roles_by_tid: dict[int, list[TelegramUserRole]] = {}
    for r in db.query(TelegramUserRole).order_by(TelegramUserRole.id).all():
        roles_by_tid.setdefault(r.telegram_id, []).append(r)

    return [
        {
            "id":          u.id,
            "telegram_id": u.telegram_id,
            "full_name":   u.full_name,
            # Telegram account name — the only field that identifies WHICH
            # account filed a request (full_name mirrors the claimed profile).
            "tg_name":     u.tg_name,
            "username":    u.username,
            "phone":       u.phone,
            "language":    u.language,
            "active_role_ref": u.active_role_ref,
            "last_seen":   u.last_seen.isoformat()  if u.last_seen   else None,
            "created_at":  u.created_at.isoformat() if u.created_at  else None,
            "roles": [
                {
                    "id":          r.id,
                    "role":        r.role,
                    "role_id":     r.role_id,
                    "full_name":   r.full_name,
                    "status":      r.status,
                    # The profile this registration is stamped to — whose
                    # photo the row's avatar wears once it is approved. None
                    # for a row never stamped (its avatar stays initials).
                    "profile_key": r.profile_key,
                    "created_at":  r.created_at.isoformat()  if r.created_at  else None,
                    "approved_at": r.approved_at.isoformat() if r.approved_at else None,
                }
                for r in roles_by_tid.get(u.telegram_id, [])
            ],
        }
        for u in users
    ]


@router.get("/nav-badges")
def nav_badges(db: Session = Depends(get_db), payload: dict = Depends(require_auth)):
    """The admin sidebar's counts, keyed by admin page id — registrations
    waiting on «Foydalanuvchilar» and Verifix suggestions waiting on «Verifix
    sinxron». Two COUNTs: /admin/users and /api/admin/verifix-sync return whole
    registers and are far too heavy to poll. A grantee gets the counts of the
    admin pages they may open, and nothing without one."""
    tabs = None if payload.get("role") == "admin" else set(capability_tabs(db, payload))
    answers = page_admin(db, payload, "plan-requests")
    if tabs is not None and not tabs and not answers:
        raise HTTPException(status_code=403, detail="Admin access required")
    out = {}
    if tabs is None or "users" in tabs:
        out["users"] = db.query(TelegramUserRole).filter(TelegramUserRole.status == "pending").count()
    if tabs is None or "verifixsync" in tabs:
        out["verifixsync"] = db.query(VerifixSyncItem).filter(VerifixSyncItem.status == "open").count()
    # «Reja o'zgarishlari» — plan changes waiting for an answer.
    if answers:
        out["plan-requests"] = plan_requests.waiting_count(db)
    return out


class RoleUpdatePayload(BaseModel):
    status:  Optional[str] = None   # pending | approved | rejected
    role:    Optional[str] = None   # top-manager | shift-manager | supervisor
    role_id: Optional[int] = None


@router.patch("/users/{user_id}/roles/{role_ref}")
def update_user_role(
    user_id: int,
    role_ref: int,
    payload: RoleUpdatePayload,
    db: Session = Depends(get_db),
    admin_payload: dict = Depends(require_cap(CAP_USERS_MANAGE)),
):
    user = db.query(TelegramUser).filter(TelegramUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    role_row = db.query(TelegramUserRole).filter_by(
        id=role_ref, telegram_id=user.telegram_id,
    ).first()
    if not role_row:
        raise HTTPException(status_code=404, detail="Role not found")
    if "admin" in (role_row.role, payload.role):
        admin_guard.guard_make_admin(db, admin_payload)
        admin_guard.guard_admin_account(db, admin_payload, user.telegram_id)

    old = {"role": role_row.role, "role_id": role_row.role_id, "status": role_row.status}
    # Snapshots for the register — both rows expire on the commit below.
    user_label = user.full_name or user.tg_name or f"#{user.telegram_id}"
    account_id = user.telegram_id
    profile_name = role_row.full_name

    # Role / unit reassignment (no status change) is applied directly here.
    if payload.role is not None:
        # Never let this endpoint set role='admin' (or any non-standard value):
        # admin is granted only via the Admin table, and switch_role would
        # otherwise turn a delegated CAP_USERS_MANAGE grant into full admin.
        # Mirror add_user_role's VALID_ROLES gate.
        if payload.role not in VALID_ROLES:
            raise HTTPException(status_code=400, detail="Invalid role")
        role_row.role = payload.role
    if payload.role_id is not None:
        role_row.role_id = payload.role_id

    # A change to approved/rejected is delegated to the shared decision core so
    # the panel and the Telegram approve/reject buttons behave identically (it
    # sets the status, notifies the registrant and edits every admin's message).
    # Resetting back to pending is applied directly.
    status_decision = None
    if payload.status is not None and payload.status != role_row.status:
        if payload.status in ("approved", "rejected"):
            status_decision = payload.status
        else:
            role_row.status = payload.status

    db.commit()

    if status_decision:
        try:
            from app.telegram_bot import decide_registration
            decide_registration(role_ref, status_decision,
                                decided_by=admin_payload.get("full_name"))
        except Exception:
            pass

    alert_changes = []
    if payload.role is not None and payload.role != old["role"]:
        alert_changes.append(("role", tv("role." + old["role"]), tv("role." + payload.role)))
    if payload.role_id is not None and payload.role_id != old["role_id"]:
        alert_changes.append(("profile", old["role_id"], payload.role_id))
    if payload.status is not None and payload.status != old["status"]:
        alert_changes.append(("status", old["status"], payload.status))
    if alert_changes:
        alert_grant_use(
            db, admin_payload, CAP_USERS_MANAGE, "user.role_updated",
            # snapshots: a rejected guest's rows are deleted by now
            details=[("user", user_label), ("account", account_id),
                     ("profile", profile_name)],
            changes=alert_changes,
        )

    action_log.enrich(
        target_kind="user", target_id=account_id, target_name=user_label,
        details=[("user", user_label), ("profile", profile_name),
                 ("role", payload.role or old["role"]), ("id", account_id)],
        changes=alert_changes,
    )
    return {"ok": True}


class AddRolePayload(BaseModel):
    role:    str            # top-manager | shift-manager | supervisor | leader | guest
    # supervisor→managers.id | shift-manager/top-manager/guest→role_profiles.id |
    # leader→role_profiles.id of the leader profile (stored role_id becomes
    # that profile's unit, per the leader role_id contract)
    role_id: Optional[int] = None


@router.post("/users/{user_id}/roles")
def add_user_role(
    user_id: int,
    payload: AddRolePayload,
    db: Session = Depends(get_db),
    caller: dict = Depends(require_cap(CAP_USERS_MANAGE)),
):
    """Admin-create an extra role for an existing Telegram user, approved
    immediately. Mirrors the role_id/full_name derivation the bot uses on
    self-registration; respects one-registration-per-PROFILE uniqueness by
    re-activating a previously rejected/pending instance.

    GUEST is the one role whose approval is not written here: the claim is
    filed pending and handed to ``decide_registration``, because a guest
    profile is contended — see the guest branch and the hand-off below."""
    user = db.query(TelegramUser).filter(TelegramUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if payload.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail="Invalid role")
    if payload.role == "admin":
        admin_guard.guard_make_admin(db, caller)

    # Derive role_id + role-scoped display name from the pre-created profile,
    # exactly like the bot does on self-registration.
    if payload.role == "supervisor":
        mgr = db.query(Manager).filter(Manager.id == payload.role_id,
                                       Manager.archived.is_(False)).first()
        if not mgr:
            raise HTTPException(status_code=400, detail="Unit not found")
        role_id, full_name = mgr.id, mgr.name
    elif payload.role == "leader":
        lp = db.query(RoleProfile).filter_by(id=payload.role_id, role="leader").first()
        if not lp:
            raise HTTPException(status_code=400, detail="Leader profile not found")
        role_id, full_name = lp.manager_id, lp.name
    elif payload.role == "shift-manager":
        p = db.query(RoleProfile).filter_by(id=payload.role_id, role="shift-manager").first()
        if not p:
            raise HTTPException(status_code=400, detail="Shift-manager profile not found")
        role_id, full_name = p.id, p.name
    elif payload.role == "guest":
        # A guest profile is pre-created on the Profiles tab like any other, so
        # this grant assigns an existing one — it never mints a name (that is
        # registration's own door, and only registration validates the script
        # and writes the per-language overrides).
        p = db.query(RoleProfile).filter_by(id=payload.role_id, role="guest").first()
        if not p:
            raise HTTPException(status_code=400, detail="Guest profile not found")
        role_id, full_name = p.id, p.name
        # ONE GUEST PROFILE — ONE USER. The registration picker only offers
        # unheld profiles and the bot re-checks on claim (`_held_by_other`);
        # neither of those runs on this path, so the check has to live here too.
        if (
            db.query(TelegramUserRole)
            .filter(TelegramUserRole.role == "guest",
                    TelegramUserRole.role_id == p.id,
                    TelegramUserRole.status == "approved",
                    TelegramUserRole.telegram_id != user.telegram_id)
            .first()
        ):
            raise HTTPException(status_code=409,
                                detail="Another account already holds this guest profile")
        # ONE GUEST ROLE PER ACCOUNT — the bot's guest branch refuses a second
        # one, so a grant that allowed it would put an account in a state
        # registration cannot produce and nothing downstream expects.
        if (
            db.query(TelegramUserRole)
            .filter(TelegramUserRole.telegram_id == user.telegram_id,
                    TelegramUserRole.role == "guest",
                    TelegramUserRole.role_id != p.id,
                    TelegramUserRole.status.in_(("pending", "approved")))
            .first()
        ):
            raise HTTPException(status_code=409,
                                detail="This account already has a guest profile")
    else:  # top-manager
        p = db.query(RoleProfile).filter_by(id=payload.role_id, role="top-manager").first()
        if not p:
            raise HTTPException(status_code=400, detail="Top-manager profile not found")
        role_id, full_name = p.id, p.name

    now = datetime.now(timezone.utc)
    # The profile being granted. payload.role_id already IS the profile id for
    # every role (managers.id for supervisors), so the grant records the exact
    # identity instead of leaving it to be re-derived from (unit, name) later.
    pkey = f"{payload.role}:{payload.role_id}"

    # A guest claim is FILED here and SETTLED by decide_registration after the
    # commit — see the hand-off below. Every other role is written approved
    # outright, exactly as before.
    guest = payload.role == "guest"
    filed = "pending" if guest else "approved"

    # Leaders share role_id (the unit) across every leader profile in it, so a
    # (telegram_id, role, role_id) lookup would collide with a DIFFERENT leader
    # profile the user already holds — 409ing, or silently re-pointing that
    # registration and stripping the first profile of its holder. find_role_row
    # matches the profile itself (and the table's uniqueness follows it too, so
    # the insert below no longer hits uq_user_role_instance).
    existing = identity.find_role_row(db, user.telegram_id, payload.role, role_id,
                                      key=pkey, name=full_name)

    if existing:
        if existing.status == "approved":
            raise HTTPException(status_code=409, detail="User already has this role")
        existing.status = filed
        existing.approved_at = None if guest else now
        existing.full_name = full_name
        existing.profile_key = pkey
        row = existing
    else:
        row = TelegramUserRole(
            telegram_id=user.telegram_id,
            role=payload.role,
            role_id=role_id,
            full_name=full_name,
            profile_key=pkey,
            status=filed,
            approved_at=None if guest else now,
        )
        db.add(row)
    if not guest:
        from app.services import leader_owes
        leader_owes.claim_key(db, pkey)

    telegram_id = user.telegram_id
    lang = user.language or "uz"
    user_label = user.full_name or user.tg_name or f"#{telegram_id}"
    db.commit()
    role_ref = row.id

    # Deliver any bell rows queued to this supervisor profile while it was
    # unclaimed (e.g. call-to-shift notices) — same as decide_registration.
    if payload.role == "supervisor":
        try:
            from app.routers.staff import flush_queued_supervisor_dms
            flush_queued_supervisor_dms(db, telegram_id, role_id)
        except Exception:
            pass

    if guest:
        # decide_registration is THE place a guest claim is settled: it flips
        # this row to approved AND auto-rejects every OTHER pending claim on the
        # same profile, telling each of them. Spelling that loop out here would
        # leave those claims live, and approving one later would give a single
        # guest profile two holders — the one thing this role's rules forbid.
        # It sends the registrant's own DM too, so this path must not send a
        # second one.
        try:
            from app.telegram_bot import decide_registration
            decide_registration(role_ref, "approved",
                                decided_by=caller.get("full_name"))
        except Exception:
            # The status is committed inside that call before any notification
            # goes out, so what failed here is the fan-out, not the decision. A
            # claim left pending is visible in this very table and can be
            # approved from it.
            log.warning("guest grant: decision fan-out failed for role_ref %s",
                        role_ref, exc_info=True)
    else:
        # Tell the user over Telegram, same as a normal approval.
        try:
            from app.telegram_bot import notify_status_change
            notify_status_change(telegram_id, "approved", lang, role=payload.role)
        except Exception:
            pass

    alert_grant_use(
        db, caller, CAP_USERS_MANAGE, "user.role_added",
        details=[("user", user.full_name or user.tg_name or f"#{telegram_id}"),
                 ("account", telegram_id),
                 ("role", tv("role." + payload.role)),
                 ("profile", full_name)],
        changes=[("status", None, tv("v.approved"))],
    )
    action_log.enrich(
        target_kind="user", target_id=telegram_id, target_name=user_label,
        details=[("user", user_label), ("role", payload.role),
                 ("profile", full_name), ("id", telegram_id)],
        changes=[("status", None, "approved")],
    )
    return {"ok": True}


@router.delete("/users/{user_id}/roles/{role_ref}")
def delete_user_role(
    user_id: int,
    role_ref: int,
    db: Session = Depends(get_db),
    caller: dict = Depends(require_cap(CAP_USERS_MANAGE)),
):
    """Remove a single role from a user. Removing the last role deletes the
    whole account, exactly like deleting the user."""
    user = db.query(TelegramUser).filter(TelegramUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    role_row = db.query(TelegramUserRole).filter_by(
        id=role_ref, telegram_id=user.telegram_id,
    ).first()
    if not role_row:
        raise HTTPException(status_code=404, detail="Role not found")
    if role_row.role == "admin" and not (
            caller.get("role") == "admin" and not caller.get("imp")
            and str(caller.get("sub")) == str(user.telegram_id)):
        admin_guard.guard_make_admin(db, caller)
        admin_guard.guard_admin_account(db, caller, user.telegram_id)

    # Snapshots for the grant-use warning — both rows may be gone after commit.
    alert_details = [("user", user.full_name or user.tg_name or f"#{user.telegram_id}"),
                     ("account", user.telegram_id),
                     ("role", tv("role." + role_row.role)),
                     ("profile", role_row.full_name)]

    telegram_id = user.telegram_id
    user_label = user.full_name or user.tg_name or f"#{telegram_id}"
    role_key, profile_name = role_row.role, role_row.full_name
    db.delete(role_row)

    remaining = db.query(TelegramUserRole).filter(
        TelegramUserRole.telegram_id == telegram_id,
        TelegramUserRole.id != role_ref,
    ).all()
    user_deleted = False
    if not remaining:
        db.delete(user)
        user_deleted = True
    elif user.active_role_ref == role_ref:
        approved = [r for r in remaining if r.status == "approved"]
        user.active_role_ref = approved[0].id if approved else None
    db.commit()

    try:
        from app.telegram_bot import forget_registration_notices
        if user_deleted:
            forget_registration_notices(telegram_id)
    except Exception:
        pass
    if user_deleted:
        alert_details.append(("status", tv("v.account_deleted")))
    alert_grant_use(db, caller, CAP_USERS_MANAGE, "user.role_removed",
                    details=alert_details,
                    changes=[("status", tv("v.approved"), None)])
    action_log.enrich(
        target_kind="user", target_id=telegram_id, target_name=user_label,
        details=[("user", user_label), ("role", role_key),
                 ("profile", profile_name), ("id", telegram_id)]
        + ([("status", "account_deleted")] if user_deleted else []),
        changes=[("status", "approved", None)],
    )
    return {"ok": True, "user_deleted": user_deleted}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    caller: dict = Depends(require_cap(CAP_USERS_MANAGE)),
):
    user = db.query(TelegramUser).filter(TelegramUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    telegram_id = user.telegram_id
    # "A grantee can never touch admin profiles" applies to the accounts that
    # hold them too — otherwise deleting the admins out of the way would be the
    # way around every other guard. Role assignment needs no such check:
    # VALID_ROLES has no "admin", so no user-role endpoint can mint one.
    if caller.get("role") != "admin" and db.query(Admin).filter_by(telegram_id=telegram_id).first():
        raise HTTPException(status_code=403, detail="Only an admin can remove an admin account")
    admin_guard.guard_admin_account(db, caller, telegram_id)
    user_label = user.full_name or user.tg_name or f"#{telegram_id}"
    alert_details = [("user", user.full_name or user.tg_name or f"#{telegram_id}"),
                     ("account", telegram_id)]
    roles_removed = db.query(TelegramUserRole).filter_by(telegram_id=telegram_id).delete()
    db.delete(user)
    db.commit()
    try:
        from app.telegram_bot import forget_registration_notices
        forget_registration_notices(telegram_id)
    except Exception:
        pass
    alert_details.append(("count", roles_removed))
    alert_grant_use(db, caller, CAP_USERS_MANAGE, "user.deleted",
                    details=alert_details)
    action_log.enrich(
        target_kind="user", target_id=telegram_id, target_name=user_label,
        details=[("user", user_label), ("id", telegram_id),
                 ("count", roles_removed)],
    )
    return {"ok": True}


# ── Page access matrix ────────────────────────────────────────────────────────

@router.get("/page-access")
def admin_get_page_access(db: Session = Depends(get_db), _: dict = Depends(require_tab("orgchart"))):
    return {
        "pages":            get_page_access(db),
        "page_keys":        PAGE_KEYS,
        "toggleable_roles": TOGGLEABLE_ROLES,
    }


class PageAccessPayload(BaseModel):
    pages: dict[str, list[str]]


@router.put("/page-access")
def admin_update_page_access(
    payload: PageAccessPayload,
    db: Session = Depends(get_db),
    _caller: dict = Depends(require_tab("orgchart")),
):
    before = get_page_access(db)
    # A page's role ticks move only where the caller may open that page
    # themselves (2026-11-30, capabilities.grantable_caps) — a non-admin, or an
    # admin with that page switched off. The rest are sent back as they stand:
    # a page that came back different is a change past their own access.
    limit = grantable_caps(db, _caller)
    if limit is not None:
        for page in PAGE_KEYS:
            if exceeds_grantable(limit, page_cap(page)):
                if page in payload.pages and set(payload.pages[page] or ()) != set(before.get(page) or ()):
                    raise HTTPException(status_code=403, detail="Only rights you hold can be granted")
                payload.pages[page] = before.get(page, [])
    pages = set_page_access(db, payload.pages)
    # A CELL is one (page, role) tick, so the count the register shows is the
    # number of ticks that actually moved — not the number of pages sent.
    moved = {p: (sorted(set(before.get(p) or ()) ^ set(pages.get(p) or ())))
             for p in set(before) | set(pages)}
    moved = {p: v for p, v in moved.items() if v}
    action_log.enrich(
        target_kind="page",
        details=[("changed", sum(len(v) for v in moved.values())),
                 ("page", len(moved))],
        changes=[(p, ", ".join(sorted(before.get(p) or ())) or None,
                  ", ".join(sorted(pages.get(p) or ())) or None)
                 for p in sorted(moved)],
    )
    return {"status": "ok", "pages": pages}


# ── «Ilovalar tuzilmasi» — the launcher's apps, menu tabs and screens ─────────
# Arranged on the org chart's «Ilovalar» view (services/nav_layout.py). The
# layout is READ with the page-access answer (`settings.page_access_payload`),
# so there is no GET here. The org chart's tab (admin or its grant): it moves
# every launcher role's pages, and it sits on the page that shows the whole
# permission system.

class NavLayoutPayload(BaseModel):
    layout: Optional[dict] = None    # None → back to the coded default


@router.put("/nav-layout")
def admin_set_nav_layout(
    payload: NavLayoutPayload,
    db: Session = Depends(get_db),
    _: dict = Depends(require_tab("orgchart")),
):
    from app.services import nav_layout
    before = nav_layout.get(db)
    try:
        layout = nav_layout.save(db, payload.layout)
    except nav_layout.LayoutError as e:
        raise HTTPException(status_code=400, detail=str(e))
    was, now = nav_layout.counts(before), nav_layout.counts(layout)
    action_log.enrich(
        target_kind="page",
        details=[("app", now[0]), ("page", now[2])],
        changes=[(k, a if before else None, b if layout else None)
                 for k, a, b in zip(("app", "tab", "page"), was, now)
                 if (a if before else None) != (b if layout else None)],
    )
    return {"status": "ok", "nav": layout}


# ── Per-profile capabilities ──────────────────────────────────────────────────
# The per-person half of the permission system (see app/capabilities.py). The
# power to hand out powers is grantable since 2026-11-19 (the operator: every
# page and function, the Permissions tab included). A NON-admin holder hands
# out only what they hold themselves, at no wider scope (the operator,
# 2026-11-30 — `capabilities.grantable_caps`). The org chart's «Ilovalar» view writes
# personal PAGE entries through the same door, so `admin.tab.orgchart` writes
# `page.view.*` entries there and nothing else. ADMIN identities stay out of reach
# either way: they are absent from the tree and already hold everything.
_CAPS_EDITORS = (tab_cap("permissions"), tab_cap("orgchart"))


@router.get("/capabilities")
def admin_list_capabilities(db: Session = Depends(get_db),
                            caller: dict = Depends(require_tab("permissions"))):
    """The catalog plus every entry, as a role ▸ profile ▸ user tree.

    ONE tree serves both targets and the tab chooses which leaves it shows.
    Profiles carry their own entries under ``perms`` (the POSITION's powers,
    held by whoever fills it and left behind when they switch away); each
    profile's accounts carry theirs under ``caps`` (handed to one login). It is
    the same tree the Broadcast recipient picker builds. Admin profiles are
    omitted; those accounts already hold the whole catalog.

    A profile is listed whether or not anybody has claimed it — positions exist
    before their people register, and equipping one in advance needs no second
    step when the person finally appears.

    ``grantable`` is what THIS caller may hand out ({capability: widest scope},
    ``capabilities.grantable_caps``) — null when it is the whole catalog. The
    tab locks every other row; the save refuses them either way."""
    from app.routers.broadcast import _profile_holders, _stored_names

    grants: dict[int, dict[str, str]] = {}
    denies: dict[int, list[str]] = {}
    for row in db.query(UserCapability).all():
        if row.capability not in CAPABILITY_KEYS:
            continue
        if row.mode == MODE_DENY:
            denies.setdefault(row.telegram_id, []).append(row.capability)
        else:
            grants.setdefault(row.telegram_id, {})[row.capability] = (
                row.scope if row.scope in SCOPES else "own")

    # One sweep, not one query per profile: the tree carries every profile in the
    # company (~150), and per-row lookups would turn opening the tab into 150
    # round-trips for a table that fits in memory many times over.
    p_grants: dict[str, dict[str, str]] = {}
    p_denies: dict[str, list[str]] = {}
    for row in db.query(ProfilePermission).all():
        if row.capability not in CAPABILITY_KEYS:
            continue
        if row.mode == MODE_DENY:
            p_denies.setdefault(row.profile_key, []).append(row.capability)
        else:
            p_grants.setdefault(row.profile_key, {})[row.capability] = (
                row.scope if row.scope in SCOPES else "own")

    # Reuse the Broadcast recipient structure (role → profile → holder ids) and
    # the best-stored-name resolver, so the two pickers read identically.
    blocks = _profile_holders(db)
    names = _stored_names(db, blocks)
    users = {u.telegram_id: u for u in db.query(TelegramUser).all()}
    # What each target opens WITHOUT its own page entries — a page row shows
    # YES / NO against it (org_chart.page_baseline). A login carries one per
    # position it holds; the tab merges them.
    matrix = get_page_access(db)
    # A position's special roles are part of what it opens (special_roles).
    from app.services import special_roles
    from app.services.equipment_clean_day import own_pages
    r_grants = special_roles.by_profile(db)

    def user_node(tid: int, role: str, pkey: str) -> dict:
        u = users.get(tid)
        return {
            "telegram_id": tid,
            "name":        names.get(tid) or f"#{tid}",
            "username":    u.username if u else None,
            "caps":        grants.get(tid, {}),
            "denies":      sorted(denies.get(tid, [])),
            "base":        org_chart.page_baseline(
                role, matrix, p_grants.get(pkey), p_denies.get(pkey),
                grants.get(tid), denies.get(tid), account=True,
                role_grants=r_grants.get(pkey), own_pages=own_pages(db, pkey)),
        }

    # `shift` / `unit` stay structured rather than a pre-joined caption, so the
    # frontend renders them through t()/tl() in the viewer's language.
    tree = []
    for b in blocks:
        if b["role"] in UNGRANTABLE_ROLES:   # admins already hold everything
            continue
        profiles = []
        for p in b["profiles"]:
            node = {k: p[k] for k in ("key", "name", "shift", "unit", "unit_id") if k in p}
            node["users"] = [user_node(t, b["role"], p["key"]) for t in p["user_ids"]]
            node["caps"] = p_grants.get(p["key"], {})
            node["denies"] = sorted(p_denies.get(p["key"], []))
            node["base"] = org_chart.page_baseline(
                b["role"], matrix, p_grants.get(p["key"]), p_denies.get(p["key"]),
                role_grants=r_grants.get(p["key"]), own_pages=own_pages(db, p["key"]))
            profiles.append(node)
        tree.append({"role": b["role"], "profiles": profiles})

    return {
        "capabilities": CAPABILITIES,
        "groups":       CAPABILITY_GROUPS,
        "scopes":       list(SCOPES),
        "deniable":     sorted(DENIABLE_KEYS),
        "grantable":    grantable_caps(db, caller),
        "tree":         tree,
    }


class CapabilitiesPayload(BaseModel):
    keys:     list[int] = []       # telegram ids to apply the change to
    profiles: list[str] = []       # profile keys ("supervisor:42") to apply it to
    grants:   dict[str, str] = {}  # {capability: "own" | "all"} to add / rescope
    denies:   list[str] = []       # page capabilities to BLOCK
    revokes:  list[str] = []       # entries to clear back to "inherit"
    # {page capability: "own" | "all" | "off"} — what each target should OPEN.
    # Resolved per target against its baseline (_plan_opens): an entry is
    # stored only where the answer differs from what it opens without one.
    opens:    dict[str, str] = {}


@router.put("/capabilities")
def admin_set_capabilities(
    payload: CapabilitiesPayload,
    db: Session = Depends(get_db),
    admin_payload: dict = Depends(require_cap(*_CAPS_EDITORS)),
):
    """Apply one permission DIFF to any mix of Telegram accounts and PROFILES.

    A diff rather than a whole-set replace because the Permissions tab selects
    several targets at once and they rarely hold the same entries — replacing
    would wipe whatever the admin wasn't looking at. Granting an admin account
    is a harmless no-op (they already hold everything via the role check), so no
    special rejection is needed here.

    The same three directions apply to both kinds of target and land the same
    way — on the target's next request. What differs is WHO the target is: an
    account entry moves with one login, a profile entry stays with the position
    and reaches every account acting as it, now and after the person
    changes."""
    if not payload.keys and not payload.profiles:
        raise HTTPException(status_code=400, detail="No users selected")

    if any(tid <= 0 for tid in payload.keys):
        raise HTTPException(status_code=400, detail="Invalid telegram id")
    _guard_admin_targets(db, admin_payload, payload.keys, payload.profiles)
    # Only rights the caller holds, at no wider scope than their own — every
    # entry, revokes and denies too (capabilities.grantable_caps).
    touched = list(payload.grants) + payload.revokes + payload.denies + list(payload.opens)
    limit = grantable_caps(db, admin_payload)
    if any(exceeds_grantable(limit, k, v) for k, v in payload.grants.items()) \
            or any(exceeds_grantable(limit, k) for k in payload.revokes + payload.denies) \
            or any(exceeds_grantable(limit, k, None if v == "off" else v)
                   for k, v in payload.opens.items()):
        raise HTTPException(status_code=403, detail="Only rights you hold can be granted")

    unknown = [k for k in touched if k not in CAPABILITY_KEYS]
    if unknown:
        raise HTTPException(status_code=400, detail=f"Unknown capability: {unknown[0]}")
    bad_open = [k for k, v in payload.opens.items()
                if k not in DENIABLE_KEYS or v not in (*SCOPES, "off")]
    if bad_open:
        raise HTTPException(status_code=400, detail=f"Not a page answer: {bad_open[0]}")

    # Only pages may be denied — an action's authority is checked by hardcoded
    # rules that never consult a deny list, so accepting one here would store a
    # block that silently does nothing. Rejected loudly rather than dropped.
    bad_deny = [k for k in payload.denies if k not in DENIABLE_KEYS]
    if bad_deny:
        raise HTTPException(
            status_code=400,
            detail=f"Only page access can be denied, not: {bad_deny[0]}")

    if any(":" not in key for key in payload.profiles):
        raise HTTPException(status_code=400, detail="Invalid profile key")

    # An org-chart grantee edits who opens a PAGE, nothing else in the catalog.
    if not is_admin_or(db, admin_payload, tab_cap("permissions")) and any(
            not k.startswith(CAP_PAGE_PREFIX) for k in touched):
        raise HTTPException(status_code=403, detail="Admin access required")

    actor_name = admin_payload.get("full_name")
    actor_id = int(admin_payload["sub"])

    # One diff per group of targets that need the same entries: `opens` can
    # mean a grant for one role and nothing at all for another. One commit.
    planned = _plan_opens(db, payload) if payload.opens else {}
    groups: dict = {}
    for tgt in [("u", t) for t in payload.keys] + [("p", k) for k in payload.profiles]:
        pg, pd, pr = planned.get(tgt, ({}, [], []))
        sig = (tuple(sorted({**payload.grants, **pg}.items())),
               tuple(sorted({*payload.denies, *pd})), tuple(sorted({*payload.revokes, *pr})))
        groups.setdefault(sig, ([], []))[tgt[0] == "p"].append(tgt[1])
    caps: dict = {}
    profile_caps: dict = {}
    for (g, d, r), (tids, pkeys) in groups.items():
        if tids:
            caps.update(apply_caps(db, tids, dict(g), list(r), list(d), actor_name=actor_name,
                                   actor_telegram_id=actor_id, commit=False))
        if pkeys:
            profile_caps.update(apply_profile_perms(
                db, pkeys, dict(g), list(r), list(d), actor_name=actor_name,
                actor_telegram_id=actor_id, commit=False))
    db.commit()
    _menus_follow(payload.grants, payload.revokes)
    entries = [(cap, None, scope) for cap, scope in sorted(payload.grants.items())]
    entries += [(cap, None, "deny") for cap in sorted(payload.denies)]
    entries += [(cap, None, "inherit") for cap in sorted(payload.revokes)]
    entries += [(cap, None, want) for cap, want in sorted(payload.opens.items())]
    action_log.enrich(
        target_kind="capability",
        details=[("count", len(payload.keys) + len(payload.profiles)),
                 ("user", len(payload.keys)), ("profile", len(payload.profiles)),
                 ("added", len(payload.grants) + len(payload.denies)
                  + sum(v != "off" for v in payload.opens.values())),
                 ("removed", len(payload.revokes)
                  + sum(v == "off" for v in payload.opens.values()))],
        changes=entries,
    )
    return {"status": "ok", "caps": caps, "profiles": profile_caps}


def _plan_opens(db: Session, payload: "CapabilitiesPayload") -> dict:
    """``{("u", tid) | ("p", key): (grants, denies, revokes)}`` — the page
    entries that make each target answer ``payload.opens`` as asked. Read FRESH
    (never what the tab last loaded), with this save's own action grants and
    revokes folded in, since a capability implies its page."""
    from app.capabilities import _profile_rows, _user_rows
    from app.routers.broadcast import _profile_holders
    matrix = get_page_access(db)
    meta = {c["key"]: c for c in CAPABILITIES}
    acts_g = {k: v for k, v in payload.grants.items() if not meta[k]["page"]}
    acts_r = {k for k in payload.revokes if not meta[k]["page"]}

    def entries(rows, with_save=False):
        g, d = {}, []
        for cap, scope, mode in rows:
            if cap not in meta:
                continue
            if mode == MODE_DENY:
                d.append(cap)
            else:
                g[cap] = scope if scope in SCOPES else "own"
        if with_save:
            g = {**{k: v for k, v in g.items() if k not in acts_r}, **acts_g}
        return g, d

    def plan(base: dict) -> tuple:
        pg, pd, pr = {}, [], []
        for cap, want in payload.opens.items():
            act, scope = org_chart.page_entry(base.get(meta[cap]["page"]), want,
                                              meta[cap]["scoped"])
            if act == "grant":
                pg[cap] = scope
            else:
                (pd if act == "deny" else pr).append(cap)
        return pg, pd, pr

    from app.services import special_roles
    from app.services.equipment_clean_day import own_pages
    out: dict = {}
    for key in payload.profiles:
        role, _ref = identity.parse_profile_key(key)
        g, d = entries(_profile_rows(db, key), with_save=True)
        out[("p", key)] = plan(org_chart.page_baseline(
            role, matrix, g, d, role_grants=special_roles.for_profile(db, key),
            own_pages=own_pages(db, key)))
    if payload.keys:
        held: dict[int, list] = {}
        for b in _profile_holders(db):
            if b["role"] in UNGRANTABLE_ROLES:
                continue
            for p in b["profiles"]:
                for tid in p["user_ids"]:
                    held.setdefault(tid, []).append((b["role"], p["key"]))
        for tid in payload.keys:
            ag, ad = entries(_user_rows(db, tid), with_save=True)
            out[("u", tid)] = plan(org_chart.merge_baselines([
                org_chart.page_baseline(role, matrix, *entries(_profile_rows(db, key)),
                                        ag, ad, account=True,
                                        role_grants=special_roles.for_profile(db, key),
                                        own_pages=own_pages(db, key))
                for role, key in held.get(tid, [])]))
    return out


def _guard_admin_targets(db: Session, caller: dict, tids, keys) -> None:
    """Another admin's grants are never a regular admin's to write
    (services/admin_guard.py) — by account or by their admin profile."""
    from app.identity import parse_profile_key
    for tid in tids:
        admin_guard.guard_admin_account(db, caller, tid)
    for key in keys:
        role, ref = parse_profile_key(key)
        admin_guard.guard_admin_profile(db, caller, role, ref)


class CopyCapabilitiesPayload(BaseModel):
    source_key:     Optional[int] = None   # telegram id to copy FROM
    source_profile: Optional[str] = None   # profile key ("supervisor:42") to copy FROM
    keys:     list[int] = []               # destination telegram ids
    profiles: list[str] = []               # destination profile keys


@router.post("/capabilities/copy")
def admin_copy_capabilities(
    payload: CopyCapabilitiesPayload,
    db: Session = Depends(get_db),
    admin_payload: dict = Depends(require_tab("permissions")),
):
    """MIRROR one target's entries onto others — "make these people like X".

    Equipping a second supervisor meant reading the first one's rows off the
    screen and re-ticking every one of them by hand, which is how a page gets
    missed. This is that edit expressed once — and unlike
    :func:`admin_set_capabilities` it is a whole-set REPLACE, not a diff: each
    destination ends up holding EXACTLY the source's grants, scopes and blocks,
    and whatever it held beyond them is cleared. A merge would leave two people
    the tab now presents as identical actually differing, with nothing on screen
    saying so; the honest thing to do with the extras is remove them, visibly,
    one audit row each.

    The mirror is computed HERE rather than assembled by the caller: "everything
    the source does not hold is revoked" is the dangerous half of this
    operation, and a client that got that list wrong could strip a whole role.
    The source is read fresh from the DB for the same reason — a tab left open
    since this morning must not decide what a save means.

    Revoking a capability a destination never held is a no-op that writes no
    audit row (see :func:`apply_caps`), so the complement can be sent wholesale
    and each target's trail still records only what actually changed. Admin
    profiles are absent from the tree and hold the catalog through their role,
    so they are neither a useful source nor reachable as a destination."""
    if (payload.source_key is None) == (payload.source_profile is None):
        raise HTTPException(status_code=400, detail="Pick exactly one source")
    if not payload.keys and not payload.profiles:
        raise HTTPException(status_code=400, detail="No targets selected")
    _guard_admin_targets(db, admin_payload, payload.keys, payload.profiles)
    if any(tid <= 0 for tid in payload.keys):
        raise HTTPException(status_code=400, detail="Invalid telegram id")
    if any(":" not in key for key in payload.profiles):
        raise HTTPException(status_code=400, detail="Invalid profile key")

    # A source that does not resolve is REFUSED rather than read as "holds
    # nothing": one stale id would otherwise mean an empty mirror, and an empty
    # mirror strips every destination bare.
    if payload.source_key is not None:
        if not db.query(TelegramUser).filter(
                TelegramUser.telegram_id == payload.source_key).first():
            raise HTTPException(status_code=404, detail="Source account not found")
        rows = db.query(UserCapability).filter(
            UserCapability.telegram_id == payload.source_key).all()
    else:
        if ":" not in payload.source_profile or not identity.profile_display_name(
                db, payload.source_profile):
            raise HTTPException(status_code=404, detail="Source profile not found")
        rows = db.query(ProfilePermission).filter(
            ProfilePermission.profile_key == payload.source_profile).all()

    grants: dict[str, str] = {}
    denies: list[str] = []
    for r in rows:
        if r.capability not in CAPABILITY_KEYS:
            continue
        if r.mode == MODE_DENY:
            denies.append(r.capability)
        else:
            grants[r.capability] = r.scope if r.scope in SCOPES else "own"
    revokes = [k for k in CAPABILITY_KEYS if k not in grants and k not in denies]
    # Only rights the caller holds, at no wider scope than their own
    # (capabilities.grantable_caps); the targets' other entries stay as they
    # are, and the source's entries left out are counted back as `skipped`.
    limit = grantable_caps(db, admin_payload)
    skipped = 0
    if limit is not None:
        kept = {k: v for k, v in grants.items() if not exceeds_grantable(limit, k, v)}
        kept_d = [k for k in denies if not exceeds_grantable(limit, k)]
        skipped = len(grants) - len(kept) + len(denies) - len(kept_d)
        grants, denies = kept, kept_d
        revokes = [k for k in revokes if not exceeds_grantable(limit, k)]

    # The source is never its own destination — ticking the role it sits in
    # would mirror it onto itself, and "nothing changed" would be counted back
    # as one more person equipped.
    dest_keys = [tid for tid in dict.fromkeys(payload.keys) if tid != payload.source_key]
    dest_profiles = [k for k in dict.fromkeys(payload.profiles)
                     if k != payload.source_profile]
    if not dest_keys and not dest_profiles:
        raise HTTPException(status_code=400, detail="No targets besides the source")

    # Counted BEFORE the write: what the mirror takes away is the half nobody
    # asked for by name, so the response can say it out loud.
    drop = set(revokes)
    removed = 0
    if dest_keys:
        removed += sum(1 for r in db.query(UserCapability).filter(
            UserCapability.telegram_id.in_(dest_keys)).all() if r.capability in drop)
    if dest_profiles:
        removed += sum(1 for r in db.query(ProfilePermission).filter(
            ProfilePermission.profile_key.in_(dest_profiles)).all() if r.capability in drop)

    actor_name = admin_payload.get("full_name")
    actor_id = int(admin_payload["sub"])
    if dest_keys:
        apply_caps(db, dest_keys, grants, revokes, denies,
                   actor_name=actor_name, actor_telegram_id=actor_id)
    if dest_profiles:
        apply_profile_perms(db, dest_profiles, grants, revokes, denies,
                            actor_name=actor_name, actor_telegram_id=actor_id)

    log.info(
        "CAPABILITIES copied from %s to %d account(s) + %d profile(s) by %s: "
        "%d entries, %d removed",
        payload.source_key or payload.source_profile, len(dest_keys),
        len(dest_profiles), actor_name, len(grants) + len(denies), removed,
    )
    action_log.enrich(
        target_kind="capability",
        target_id=payload.source_key or payload.source_profile,
        details=[("source", payload.source_key or payload.source_profile),
                 ("target", len(dest_keys) + len(dest_profiles)),
                 ("user", len(dest_keys)), ("profile", len(dest_profiles)),
                 ("count", len(grants) + len(denies)),
                 ("removed", removed)],
    )
    return {
        "status":  "ok",
        "targets": len(dest_keys) + len(dest_profiles),
        "entries": len(grants) + len(denies),
        "removed": removed,
        "skipped": skipped,
    }


# ── Special roles («Maxsus rollar», 2026-12-02) ───────────────────────────────
# A NAMED set of capabilities handed to profiles on top of their own role
# (services/special_roles.py). Read by whoever opens the Profiles page or the
# Personal grants tab; written with the Personal grants power, and — the
# 30 Nov rule — only with capabilities the writer holds: creating or editing a
# role touches each capability it changes, assigning or removing a holder (or
# deleting the role) touches every capability it carries. A DEPARTMENT of
# Verifix carries a set of its own (`special_dept_caps`, 2026-12-23), written
# through `PUT /special-depts/{dept_key}` by the same rule.

class SpecialRoleIn(BaseModel):
    name: str
    caps: dict[str, str] = {}      # {capability: "own" | "all"}


class SpecialMemberIn(BaseModel):
    profile_key: str
    until: Optional[str] = None    # "YYYY-MM-DD", the last day it counts; None = no end


class SpecialDeptIn(BaseModel):
    caps: dict[str, str] = {}      # {capability: "own" | "all"} — the department's whole set


def _special_caps(raw: dict[str, str]) -> dict[str, str]:
    """Validate and normalise a role's capability set (an unscoped one is
    stored at «all», as on the Personal grants tab)."""
    meta = {c["key"]: c for c in CAPABILITIES}
    out: dict[str, str] = {}
    for k, v in (raw or {}).items():
        if k not in meta:
            raise HTTPException(status_code=400, detail=f"Unknown capability: {k}")
        if v not in SCOPES:
            raise HTTPException(status_code=400, detail=f"Bad scope for {k}")
        out[k] = v if meta[k]["scoped"] else "all"
    return out


def _special_role(db: Session, role_id: int):
    from app.models import SpecialRole
    role = db.get(SpecialRole, role_id)
    if role is None:
        raise HTTPException(status_code=404, detail="Special role not found")
    return role


def _special_by_hand(role) -> None:
    """409 for a role made from Verifix: who holds it, and whether it is there,
    is Verifix's (services/vfx_roles.py)."""
    if role.vfx_key:
        raise HTTPException(status_code=409, detail="This role follows Verifix")


def _special_guard(db: Session, caller: dict, changed: dict) -> None:
    """403 unless the caller holds every capability ``changed`` names, at the
    scope it is set to (None = taken away: holding it at all is enough)."""
    limit = grantable_caps(db, caller)
    if any(exceeds_grantable(limit, k, v) for k, v in changed.items()):
        raise HTTPException(status_code=403, detail="Only rights you hold can be granted")


def _special_name(db: Session, name: str, except_id: Optional[int] = None) -> str:
    from app.services import special_roles
    clean = special_roles.clean_name(name)
    if not clean:
        raise HTTPException(status_code=400, detail="A name is required")
    if special_roles.name_taken(db, clean, except_id):
        raise HTTPException(status_code=409, detail="A special role with this name already exists")
    return clean


@router.get("/special-roles")
def admin_special_roles(db: Session = Depends(get_db),
                        caller: dict = Depends(require_cap(
                            CAP_PROFILES_MANAGE, CAP_CELLS_MANAGE, page_admin_cap("cells"),
                            CAP_USERS_MANAGE, tab_cap("verifixsync"), tab_cap("permissions")))):
    """Every special role with its capabilities and holders, the profiles one
    can be given to, and what THIS caller may do (``can_edit``, ``grantable``).
    Read by whoever opens the Profiles page (its list's own guard) or the
    Personal grants tab."""
    from app.models import SpecialRole, SpecialRoleCap, SpecialRoleMember
    from app.routers.broadcast import _profile_holders
    from app.services import special_roles, vfx_roles

    vfx_roles.sync_quietly(db)
    profiles, names = [], {}
    for b in _profile_holders(db):
        for p in b["profiles"]:
            names[p["key"]] = p["name"]
            if b["role"] not in UNGRANTABLE_ROLES:
                profiles.append({"key": p["key"], "name": p["name"], "role": b["role"]})

    caps: dict[int, dict] = {}
    for rid, cap, scope in db.query(SpecialRoleCap.role_id, SpecialRoleCap.capability,
                                    SpecialRoleCap.scope).all():
        if cap in CAPABILITY_KEYS:
            caps.setdefault(rid, {})[cap] = scope if scope in SCOPES else "own"
    today = special_roles.today()
    members: dict[int, list] = {}
    for m in db.query(SpecialRoleMember).order_by(SpecialRoleMember.granted_at).all():
        members.setdefault(m.role_id, []).append({
            "profile_key": m.profile_key,
            "role":        identity.parse_profile_key(m.profile_key)[0],
            "name":        names.get(m.profile_key) or identity.profile_display_name(db, m.profile_key),
            "until":       m.until.isoformat() if m.until else None,
            "ended":       bool(m.until and m.until < today),
            "granted_by":  m.granted_by,
            "by_name":     bool(m.by_name),
        })
    # The ones made from Verifix first, by department; the hand-made after them.
    roles = db.query(SpecialRole).all()
    roles.sort(key=lambda r: (not r.vfx_key, (r.dept or "\uffff").lower(),
                              special_roles.dept_key(r.vfx_key) or "", r.name.lower()))
    # What each DEPARTMENT gives everybody in it — one entry per department on
    # the list (a department nobody stands in keeps its set, unlisted).
    dept_caps = special_roles.all_dept_caps(db)
    depts: dict[str, dict] = {}
    for r in roles:
        dk = special_roles.dept_key(r.vfx_key)
        if dk and dk not in depts:
            depts[dk] = {"key": dk, "name": r.dept,
                         "caps": {c: s for c, s in dept_caps.get(dk, {}).items() if c in CAPABILITY_KEYS}}
    return {
        "without": vfx_roles.without_role(db),      # the profiles of vfx_roles.ROLES Verifix gives no position
        "roles": [{"id": r.id, "name": r.name, "dept": r.dept, "vfx": bool(r.vfx_key),
                   "dept_key": special_roles.dept_key(r.vfx_key), "caps": caps.get(r.id, {}),
                   "members": members.get(r.id, [])} for r in roles],
        "depts":        list(depts.values()),
        "profiles":     profiles,
        "capabilities": CAPABILITIES,
        "groups":       CAPABILITY_GROUPS,
        "grantable":    grantable_caps(db, caller),
        "can_edit":     is_admin_or(db, caller, tab_cap("permissions")),
    }


@router.post("/special-roles")
def admin_create_special_role(payload: SpecialRoleIn, db: Session = Depends(get_db),
                              caller: dict = Depends(require_cap(tab_cap("permissions")))):
    from app.models import SpecialRole, SpecialRoleCap
    name = _special_name(db, payload.name)
    caps = _special_caps(payload.caps)
    _special_guard(db, caller, caps)
    role = SpecialRole(name=name, created_by=caller.get("full_name"))
    db.add(role)
    db.flush()
    for k, v in caps.items():
        db.add(SpecialRoleCap(role_id=role.id, capability=k, scope=v))
    db.commit()
    action_log.enrich(target_kind="special_role", target_id=role.id, target_name=name,
                      details=[("name", name), ("count", len(caps))])
    return {"status": "ok", "id": role.id}


@router.put("/special-roles/{role_id}")
def admin_edit_special_role(role_id: int, payload: SpecialRoleIn, db: Session = Depends(get_db),
                            caller: dict = Depends(require_cap(tab_cap("permissions")))):
    """Rename it and REPLACE its capability set; every holder's access changes
    on their next request."""
    from app.models import SpecialRoleCap
    from app.services import special_roles
    role = _special_role(db, role_id)
    # A Verifix role is named by Verifix; only its capabilities are edited.
    name = role.name if role.vfx_key else _special_name(db, payload.name, except_id=role.id)
    new = _special_caps(payload.caps)
    old = special_roles.role_caps(db, role.id)
    changed = {k: new.get(k) for k in set(old) | set(new) if old.get(k) != new.get(k)}
    _special_guard(db, caller, changed)
    before = role.name
    role.name = name
    for k, v in changed.items():
        row = db.query(SpecialRoleCap).filter_by(role_id=role.id, capability=k).first()
        if v is None:
            if row:
                db.delete(row)
        elif row:
            row.scope = v
        else:
            db.add(SpecialRoleCap(role_id=role.id, capability=k, scope=v))
    db.commit()
    _menus_follow(changed)
    action_log.enrich(
        target_kind="special_role", target_id=role.id, target_name=name,
        details=[("name", name), ("count", len(new))],
        changes=([("name", before, name)] if before != name else [])
        + [(k, old.get(k), v) for k, v in sorted(changed.items())],
    )
    return {"status": "ok"}


@router.put("/special-depts/{dept_key}")
def admin_edit_special_dept(dept_key: str, payload: SpecialDeptIn, db: Session = Depends(get_db),
                            caller: dict = Depends(require_cap(tab_cap("permissions")))):
    """REPLACE what a department gives: every profile holding a position in it
    (the roles made from Verifix whose key opens with it) has these on top of
    the position's own, from their next request. The 30 Nov rule holds — only
    capabilities the writer holds are put in or taken out."""
    from app.models import SpecialDeptCap, SpecialRole, SpecialRoleMember
    from app.services import special_roles
    roles = [r for r in db.query(SpecialRole).filter(SpecialRole.vfx_key.isnot(None)).all()
             if special_roles.dept_key(r.vfx_key) == dept_key]
    if not dept_key or not roles:
        raise HTTPException(status_code=404, detail="Department not found")
    name = roles[0].dept or dept_key
    new = _special_caps(payload.caps)
    old = special_roles.dept_caps(db, dept_key)
    changed = {k: new.get(k) for k in set(old) | set(new) if old.get(k) != new.get(k)}
    _special_guard(db, caller, changed)
    for k, v in changed.items():
        row = db.query(SpecialDeptCap).filter_by(dept_key=dept_key, capability=k).first()
        if v is None:
            if row:
                db.delete(row)
        elif row:
            row.scope, row.set_by = v, caller.get("full_name")
        else:
            db.add(SpecialDeptCap(dept_key=dept_key, capability=k, scope=v,
                                  set_by=caller.get("full_name")))
    people = {k for (k,) in db.query(SpecialRoleMember.profile_key)
              .filter(SpecialRoleMember.role_id.in_([r.id for r in roles]),
                      SpecialRoleMember.by_name.is_(False)).all()}
    db.commit()
    _menus_follow(changed)
    action_log.enrich(
        target_kind="special_dept", target_id=dept_key, target_name=name,
        details=[("name", name), ("count", len(new)), ("profile", len(people))],
        changes=[(k, old.get(k), v) for k, v in sorted(changed.items())],
    )
    return {"status": "ok"}


@router.delete("/special-roles/{role_id}")
def admin_delete_special_role(role_id: int, db: Session = Depends(get_db),
                              caller: dict = Depends(require_cap(tab_cap("permissions")))):
    """Delete it — its holders lose its capabilities on their next request."""
    from app.models import SpecialRoleCap, SpecialRoleMember
    from app.services import special_roles
    role = _special_role(db, role_id)
    _special_by_hand(role)
    caps = special_roles.role_caps(db, role.id)
    _special_guard(db, caller, {k: None for k in caps})
    n = db.query(SpecialRoleMember).filter_by(role_id=role.id).delete()
    db.query(SpecialRoleCap).filter_by(role_id=role.id).delete()
    name = role.name
    db.delete(role)
    db.commit()
    _menus_follow(caps)
    action_log.enrich(target_kind="special_role", target_id=role_id, target_name=name,
                      details=[("name", name), ("profile", n)])
    return {"status": "ok"}


@router.put("/special-roles/{role_id}/members")
def admin_set_special_member(role_id: int, payload: SpecialMemberIn, db: Session = Depends(get_db),
                             caller: dict = Depends(require_cap(tab_cap("permissions")))):
    """Give the role to a profile, or change its end date."""
    from datetime import date as _date
    from app.models import SpecialRoleMember
    from app.services import special_roles
    role = _special_role(db, role_id)
    _special_by_hand(role)
    key = payload.profile_key
    prole, _ref = identity.parse_profile_key(key)
    if not prole or prole in UNGRANTABLE_ROLES or not identity.profile_display_name(db, key):
        raise HTTPException(status_code=400, detail="Not a profile a special role can be given to")
    try:
        until = _date.fromisoformat(payload.until) if payload.until else None
    except ValueError:
        raise HTTPException(status_code=400, detail="Bad date")
    caps = special_roles.role_caps(db, role.id)
    _special_guard(db, caller, caps)
    row = db.query(SpecialRoleMember).filter_by(role_id=role.id, profile_key=key).first()
    was = row.until.isoformat() if row and row.until else None
    if row:
        row.until = until
    else:
        db.add(SpecialRoleMember(role_id=role.id, profile_key=key, until=until,
                                 granted_by=caller.get("full_name")))
    db.commit()
    _menus_follow(caps)
    action_log.enrich(
        target_kind="special_role", target_id=role.id, target_name=role.name,
        details=[("name", role.name), ("profile", identity.profile_display_name(db, key))],
        changes=[("until", was, until.isoformat() if until else None)] if row else [],
    )
    return {"status": "ok"}


@router.delete("/special-roles/{role_id}/members")
def admin_remove_special_member(role_id: int, profile_key: str, db: Session = Depends(get_db),
                                caller: dict = Depends(require_cap(tab_cap("permissions")))):
    from app.models import SpecialRoleMember
    from app.services import special_roles
    role = _special_role(db, role_id)
    _special_by_hand(role)
    caps = special_roles.role_caps(db, role.id)
    _special_guard(db, caller, {k: None for k in caps})
    n = db.query(SpecialRoleMember).filter_by(role_id=role.id, profile_key=profile_key).delete()
    db.commit()
    if not n:
        raise HTTPException(status_code=404, detail="Not a holder of this role")
    _menus_follow(caps)
    action_log.enrich(target_kind="special_role", target_id=role.id, target_name=role.name,
                      details=[("name", role.name),
                               ("profile", identity.profile_display_name(db, profile_key))])
    return {"status": "ok"}


# ── «Tashkiliy tuzilma» — the org chart ───────────────────────────────────────
# Read-only: every profile with its place in the plant, its logins and what
# each may open. The org chart's tab (admin or its grant) — it shows the
# whole permission system, so it is never a capability.

@router.get("/org-chart")
def admin_org_chart(db: Session = Depends(get_db), caller: dict = Depends(require_tab("orgchart"))):
    """The chart, plus ``grantable`` — what THIS caller may open for a role or a
    person on its «Ilovalar» view (``capabilities.grantable_caps``; null =
    everything). The view locks the rest; the saves refuse them either way."""
    from app.services import org_chart
    return {**org_chart.build(db), "grantable": grantable_caps(db, caller)}


@router.get("/org-chart/usage")
def admin_org_chart_usage(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    _: dict = Depends(require_tab("orgchart")),
):
    """How much each screen was used in [date_from, date_to] (Tashkent days,
    the last 30 by default) — the «Ilovalar» view's heat. Per screen path:
    minutes on screen, times opened, distinct people. `since` is the first day
    anything was recorded at all, so the page can say the heat starts there."""
    from datetime import date as _date, timedelta
    from sqlalchemy import func
    from app.models import ScreenUsage
    from app.routers.activity import TZ

    today = datetime.now(TZ).date()
    try:
        d_to = _date.fromisoformat(date_to) if date_to else today
        d_from = _date.fromisoformat(date_from) if date_from else d_to - timedelta(days=29)
    except ValueError:
        raise HTTPException(status_code=422, detail="Bad date")
    if d_from > d_to:
        d_from, d_to = d_to, d_from
    rows = (
        db.query(ScreenUsage.screen, func.sum(ScreenUsage.seconds), func.sum(ScreenUsage.opens),
                 func.count(func.distinct(ScreenUsage.who)))
        .filter(ScreenUsage.day >= d_from, ScreenUsage.day <= d_to)
        .group_by(ScreenUsage.screen)
        .all()
    )
    since = db.query(func.min(ScreenUsage.day)).scalar()
    return {
        "date_from": d_from.isoformat(), "date_to": d_to.isoformat(),
        "since": since.isoformat() if since else None,
        "screens": {s: {"seconds": int(sec or 0), "opens": int(n or 0), "people": int(p or 0)}
                    for s, sec, n, p in rows},
    }


@router.get("/capabilities/audit")
def admin_capability_audit(
    limit: int = 200,
    db: Session = Depends(get_db),
    _: dict = Depends(require_tab("permissions")),
):
    """Newest-first grant/revoke history. Survives the grant itself: a revoked
    capability deletes its UserCapability row but never its audit trail.

    Each row's target is resolved to a display name. A row carrying a
    ``profile_key`` instead of a ``telegram_id`` targeted a PROFILE — either a
    pre-rollout grant or one of today's profile-level entries — and is flagged
    ``is_profile`` so the log can say which of the two kinds of target a change
    was aimed at. A profile name that no longer resolves falls back to the raw
    key rather than disappearing."""
    rows = (db.query(CapabilityAudit)
              .order_by(CapabilityAudit.id.desc())
              .limit(max(1, min(limit, 1000))).all())

    tids = {r.telegram_id for r in rows if r.telegram_id}
    names: dict[int, str] = {}
    if tids:
        for u in db.query(TelegramUser).filter(TelegramUser.telegram_id.in_(tids)).all():
            names[u.telegram_id] = (
                u.tg_name or u.full_name or (f"@{u.username}" if u.username else "") or f"#{u.telegram_id}")

    profile_names: dict[str, str] = {}
    for key in {r.profile_key for r in rows if r.profile_key and not r.telegram_id}:
        profile_names[key] = identity.profile_display_name(db, key) or key

    def target_name(r) -> str:
        if r.telegram_id:
            return names.get(r.telegram_id) or f"#{r.telegram_id}"
        return profile_names.get(r.profile_key) or r.profile_key or "—"

    return [{
        "id":          r.id,
        "telegram_id": r.telegram_id,
        "profile_key": r.profile_key,
        "is_profile":  bool(r.profile_key and not r.telegram_id),
        "target_name": target_name(r),
        "capability":  r.capability,
        "action":      r.action,
        "scope":       r.scope,
        "actor_name":  r.actor_name,
        "created_at":  r.created_at.isoformat() if r.created_at else None,
    } for r in rows]


@router.get("/capability-uses")
def admin_capability_uses(
    limit: int = 50,
    offset: int = 0,
    lang: str = "uz",
    db: Session = Depends(get_db),
    _: dict = Depends(require_tab("permissions")),
):
    """Admin «Action history» tab: the persistent log of granted-capability
    USES — capability_alerts writes one row per warned action, so this list and
    the warning DMs always agree. Gated like the Permissions tab (admin or its
    grant). Rows arrive
    pre-rendered for ``lang`` through the same 4-lang table as the DMs."""
    from app.capability_alerts import render_use
    limit = max(1, min(int(limit or 50), 200))
    offset = max(0, int(offset or 0))
    q = db.query(CapabilityUse).order_by(CapabilityUse.id.desc())
    total = q.count()
    out = []
    for r in q.offset(offset).limit(limit).all():
        try:
            out.append(render_use(r, lang))
        except Exception:
            continue   # one malformed legacy row must not blank the tab
    return {"total": total, "rows": out}


# ── Telegram file_id viewer ───────────────────────────────────────────────────
# The bot answers any media an admin sends with its file_id; the admin panel's
# «Media» tab pastes that id back here to look at the file. Telegram's file URL
# embeds the bot token, so it can never reach the browser — the backend
# resolves the id with getFile and proxies the bytes itself.

_TG_API = "https://api.telegram.org"

# Extensions Telegram serves that mimetypes doesn't know (or gets wrong).
_TG_MIME_OVERRIDES = {
    ".oga": "audio/ogg",
    ".ogg": "audio/ogg",
    ".webp": "image/webp",
    ".tgs": "application/gzip",     # animated sticker (lottie) — not renderable
    ".webm": "video/webm",
}


def _tg_get_file(file_id: str) -> dict:
    """getFile → {file_path, file_size, file_unique_id}. Raises the Telegram
    error as an HTTP error so the panel can show why an id didn't resolve."""
    if not settings.telegram_bot_token:
        raise HTTPException(status_code=503, detail="Bot token not configured")
    try:
        r = requests.get(
            f"{_TG_API}/bot{settings.telegram_bot_token}/getFile",
            params={"file_id": file_id}, timeout=20,
        )
        body = r.json()
    except (requests.RequestException, ValueError):
        raise HTTPException(status_code=502, detail="Telegram API unreachable")
    if not body.get("ok"):
        # 400 "wrong file_id" / "file is too big" — surface Telegram's wording.
        raise HTTPException(status_code=404, detail=body.get("description") or "File not found")
    return body.get("result") or {}


def _tg_media_kind(mime: str, path: str) -> str:
    """How the panel should render it: image / video / audio / file."""
    if path.lower().endswith(".tgs"):
        return "file"                      # lottie archive, no <img> can show it
    for prefix in ("image", "video", "audio"):
        if mime.startswith(prefix):
            return prefix
    return "file"


def _tg_file_meta(file_id: str) -> dict:
    result = _tg_get_file(file_id)
    path = result.get("file_path") or ""
    ext = ("." + path.rsplit(".", 1)[-1].lower()) if "." in path else ""
    mime = _TG_MIME_OVERRIDES.get(ext) or mimetypes.guess_type(path)[0] or "application/octet-stream"
    return {
        "file_id":        file_id,
        "file_unique_id": result.get("file_unique_id"),
        "file_path":      path,
        "file_name":      path.rsplit("/", 1)[-1] or "file",
        "file_size":      result.get("file_size"),
        "mime_type":      mime,
        "kind":           _tg_media_kind(mime, path),
    }


@router.get("/tg-file")
def admin_tg_file_info(file_id: str, _: dict = Depends(require_page("tg-user"))):
    """Resolve a file_id to metadata (no bytes) so the panel knows what to render."""
    return _tg_file_meta(file_id.strip())


@router.get("/tg-file/raw")
def admin_tg_file_raw(file_id: str, _: dict = Depends(require_page("tg-user"))):
    """Stream the file itself. Fetched as a blob by the panel (the JWT rides on
    the Authorization header, so this can't be a plain <img src>)."""
    meta = _tg_file_meta(file_id.strip())
    if not meta["file_path"]:
        raise HTTPException(status_code=404, detail="File has no download path")
    url = f"{_TG_API}/file/bot{settings.telegram_bot_token}/{meta['file_path']}"
    try:
        upstream = requests.get(url, stream=True, timeout=60)
    except requests.RequestException:
        raise HTTPException(status_code=502, detail="Telegram file download failed")
    if upstream.status_code != 200:
        upstream.close()
        raise HTTPException(status_code=404, detail="File no longer available")

    def _chunks():
        try:
            yield from upstream.iter_content(chunk_size=64 * 1024)
        finally:
            upstream.close()

    headers = {
        "Content-Disposition": f'inline; filename="{meta["file_name"]}"',
        "Cache-Control": "no-store",
    }
    if meta["file_size"]:
        headers["Content-Length"] = str(meta["file_size"])
    return StreamingResponse(_chunks(), media_type=meta["mime_type"], headers=headers)


# ── A registrant's Telegram profile («Profilni ko'rish») ──────────────────────
# A registrant wrote to the BOT, not to a person, so no admin can open their
# Telegram profile to see who they are. The bot can: this gathers what the Bot
# API shows a bot about a user (docs/registration.md «The registrant's Telegram
# profile»). Stories and «last seen» are not among it — no Bot API method
# returns them. Pictures go through /admin/tg-file/raw, never a token URL.

def _tg_call(method: str, **params):
    """One Bot API call → its result, or None when Telegram refuses (privacy,
    an unknown chat, nothing of that kind on the account)."""
    try:
        body = requests.post(f"{_TG_API}/bot{settings.telegram_bot_token}/{method}",
                             json=params, timeout=15).json()
    except (requests.RequestException, ValueError):
        raise HTTPException(status_code=502, detail="Telegram API unreachable")
    return body.get("result") if body.get("ok") else None


def _sticker_img(s: dict | None) -> str | None:
    """A file_id an <img> can show for a sticker: its webp thumbnail, else the
    sticker itself when it is a static webp (lottie / webm are not images)."""
    if not s:
        return None
    th = (s.get("thumbnail") or {}).get("file_id")
    if th:
        return th
    return None if s.get("is_animated") or s.get("is_video") else s.get("file_id")


def _hex(c):
    return f"#{c:06x}" if isinstance(c, int) else None   # Telegram sends RGB ints


def _gift_tile(g: dict) -> dict:
    gift = g.get("gift") or {}
    if g.get("type") == "unique":
        bd = (gift.get("backdrop") or {}).get("colors") or {}
        return {"img": _sticker_img((gift.get("model") or {}).get("sticker")),
                "name": gift.get("base_name"), "number": gift.get("number"),
                "colors": [_hex(bd.get("center_color")), _hex(bd.get("edge_color"))]}
    return {"img": _sticker_img(gift.get("sticker")), "stars": gift.get("star_count")}


@router.get("/tg-profile/{telegram_id}")
def admin_tg_profile(telegram_id: int, db: Session = Depends(get_db),
                     _: dict = Depends(require_page("tg-user"))):
    if not settings.telegram_bot_token:
        raise HTTPException(status_code=503, detail="Bot token not configured")
    chat = _tg_call("getChat", chat_id=telegram_id)
    if not chat or chat.get("type") != "private":
        raise HTTPException(status_code=404, detail="Telegram does not show this account to the bot")
    channel_id = (chat.get("personal_chat") or {}).get("id")
    emoji_ids = [i for i in (chat.get("emoji_status_custom_emoji_id"),
                             chat.get("profile_background_custom_emoji_id")) if i]
    calls = {"photos": ("getUserProfilePhotos", {"user_id": telegram_id}),
             "audios": ("getUserProfileAudios", {"user_id": telegram_id}),
             "gifts": ("getUserGifts", {"user_id": telegram_id})}
    if emoji_ids:
        calls["emoji"] = ("getCustomEmojiStickers", {"custom_emoji_ids": emoji_ids})
    if channel_id:
        calls["channel"] = ("getChat", {"chat_id": channel_id})
        calls["members"] = ("getChatMemberCount", {"chat_id": channel_id})
    with ThreadPoolExecutor(len(calls)) as pool:   # independent reads: wait once, not six times
        futs = {k: pool.submit(_tg_call, m, **p) for k, (m, p) in calls.items()}
        got = {k: f.result() for k, f in futs.items()}

    photos = (got["photos"] or {}).get("photos") or []
    gifts = got["gifts"] or {}
    emoji = {e.get("custom_emoji_id"): _sticker_img(e) for e in got.get("emoji") or []}
    ch = got.get("channel") or chat.get("personal_chat")
    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
    return {
        "user": chat,                                  # ChatFullInfo as Telegram sends it
        "phone": user.phone if user else None,         # the contact they shared at /start
        # PhotoSize lists run small → large: ~320px for the grid, the largest to zoom
        "photos": [{"thumb": p[min(1, len(p) - 1)]["file_id"], "full": p[-1]["file_id"]}
                   for p in photos if p],
        "audios": (got["audios"] or {}).get("audios") or [],
        "gifts": [_gift_tile(g) for g in gifts.get("gifts") or []],
        "gift_count": gifts.get("total_count"),
        "emoji_status": emoji.get(chat.get("emoji_status_custom_emoji_id")),
        "pattern": emoji.get(chat.get("profile_background_custom_emoji_id")),
        "channel": ch and {"id": ch.get("id"), "title": ch.get("title"),
                           "username": ch.get("username"),
                           "photo": (ch.get("photo") or {}).get("small_file_id"),
                           "description": ch.get("description"),
                           "members": got.get("members")},
    }


# ── Full database dump → Telegram DM ──────────────────────────────────────────
#
# ahost has no pg_dump binary and no psql, so the only way to get the database
# off it is from inside the app. Admin-only by default and, since 2026-11-19,
# grantable as the «Backup» tab (`admin.tab.dbdump`, the operator asked and
# answered): the file is every phone number, name and stored secret in one
# place, so that grant is all of it (see app/db_dump.py).

# Bot API caps sendDocument at 50 MB; leave headroom for the multipart envelope.
_TG_DOC_LIMIT = 45 * 1024 * 1024


def _human_bytes(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.0f} {unit}" if unit == "B" else f"{n:.1f} {unit}"
        n /= 1024.0


def _split_dump(path: str, base: str) -> list[tuple[str, str]]:
    """Cut an over-limit dump into (path, filename) parts of _TG_DOC_LIMIT."""
    parts: list[tuple[str, str]] = []
    with open(path, "rb") as src:
        idx = 1
        while True:
            chunk = src.read(_TG_DOC_LIMIT)
            if not chunk:
                break
            ppath = f"{path}.part{idx:03d}"
            with open(ppath, "wb") as out:
                out.write(chunk)
            parts.append((ppath, f"{base}.part{idx:03d}"))
            idx += 1
    return parts


def _send_db_dump(tg_id: int, include_drops: bool) -> None:
    """Build the dump and DM it. Runs after the response — never inline, since
    a large database takes longer than a gateway is willing to wait."""
    from app import db_dump
    from app.telegram_bot import bot

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M")
    base  = f"safia_db_{stamp}.sql.gz"
    fd, tmp_path = tempfile.mkstemp(prefix="safia_dump_", suffix=".sql.gz")
    os.close(fd)
    cleanup = [tmp_path]

    try:
        stats = db_dump.dump_to_file(tmp_path, include_drops=include_drops)
        size  = stats["bytes"]
        log.info("db-dump: %s tables, %s rows, %s for tg=%s",
                 stats["tables"], stats["rows"], _human_bytes(size), tg_id)
        # What was actually dumped. The endpoint hands this off to a background
        # task, so the numbers only exist here; `enrich` is a no-op if the
        # request row has already been written.
        action_log.enrich(details=[("file", base), ("size", _human_bytes(size)),
                                   ("tables", stats["tables"]),
                                   ("rows", stats["rows"])])

        caption = (f"🗄 Full database dump\n"
                   f"{stats['tables']} tables · {stats['rows']:,} rows · {_human_bytes(size)}\n"
                   f"{stamp[:4]}-{stamp[4:6]}-{stamp[6:8]} {stamp[9:11]}:{stamp[11:]} UTC")

        if size <= _TG_DOC_LIMIT:
            with open(tmp_path, "rb") as fh:
                bot.send_document(chat_id=tg_id, document=(base, fh),
                                  caption=caption, timeout=600)
            n_parts = 1
        else:
            parts = _split_dump(tmp_path, base)
            cleanup += [p for p, _ in parts]
            n_parts = len(parts)
            for i, (ppath, pname) in enumerate(parts, 1):
                with open(ppath, "rb") as fh:
                    bot.send_document(
                        chat_id=tg_id, document=(pname, fh), timeout=600,
                        caption=(f"{caption}\nPart {i}/{n_parts}" if i == 1
                                 else f"Part {i}/{n_parts}"))

        steps = ["<b>Restore on the new server</b>"]
        if n_parts > 1:
            steps.append(f"0) Rejoin the parts:\n<pre>cat {base}.part* &gt; {base}</pre>")
        steps += [
            "1) Create an empty database and role there (once).",
            f"2) Import:\n<pre>gunzip -c {base} | psql \"$DATABASE_URL\"</pre>",
            "3) Point <code>backend/.env</code> at the new DATABASE_URL and restart Passenger.",
            "The script runs in one transaction — if it fails, nothing is applied.",
            "⚠️ This file holds all personal data. Delete this message once restored.",
        ]
        if stats.get("skipped"):
            # Never let a hand-made trigger/domain vanish quietly in a move.
            items = "\n".join(f"• {s}" for s in stats["skipped"][:20])
            steps.insert(1, f"<b>Not in the dump — recreate by hand:</b>\n{items}")
        bot.send_message(tg_id, "\n\n".join(steps), parse_mode="HTML")

    except Exception as e:                                    # noqa: BLE001
        log.exception("db-dump failed for tg=%s", tg_id)
        try:
            bot.send_message(
                tg_id,
                f"❌ Database dump failed:\n<pre>{html.escape(str(e)[:900])}</pre>",
                parse_mode="HTML")
        except Exception:
            pass
    finally:
        for p in cleanup:
            try:
                os.unlink(p)
            except OSError:
                pass


class DbDumpBody(BaseModel):
    include_drops: bool = True


@router.get("/db-dump/inventory")
def admin_db_dump_inventory(_: dict = Depends(require_tab("dbdump"))):
    """What the dump would contain — estimated rows and on-disk size per table."""
    from app import db_dump

    rows = db_dump.table_inventory()
    return {"tables": rows, "total_bytes": sum(r["bytes"] for r in rows)}


@router.post("/db-dump")
def admin_db_dump(
    body: DbDumpBody,
    background: BackgroundTasks,
    caller: dict = Depends(require_tab("dbdump")),
):
    """Dump the whole database and DM it to the caller as a .sql.gz file."""
    tg_id = int(caller["sub"])
    background.add_task(_send_db_dump, tg_id, body.include_drops)
    action_log.enrich(
        target_kind="database", target_id="dump",
        details=[("mode", "with_drops" if body.include_drops else "data_only")],
    )
    return {"ok": True}


# ── Restore a dump into THIS database ─────────────────────────────────────────
#
# The other half of the server move: hostmaster gets the dump back in without a
# shell either. Only accepts a file carrying this platform's own dump marker
# (app.db_dump.DUMP_MARKER), so an upload can't turn this into a SQL console.

def _run_db_restore(tg_id: int, path: str, gzipped: bool) -> None:
    from app import db_dump
    from app.telegram_bot import bot

    try:
        stats = db_dump.restore_from_file(path, gzipped=gzipped)
        log.warning("db-restore: %s statements in %ss by tg=%s",
                    stats["statements"], stats["elapsed"], tg_id)
        bot.send_message(
            tg_id,
            "✅ <b>Database restored</b>\n\n"
            f"{stats['statements']:,} statements in {stats['elapsed']}s.\n\n"
            "Restart Passenger now so the app picks up a clean connection pool.",
            parse_mode="HTML")
    except Exception as e:                                    # noqa: BLE001
        log.exception("db-restore failed for tg=%s", tg_id)
        try:
            bot.send_message(
                tg_id,
                "❌ <b>Restore failed — nothing was changed</b>\n\n"
                f"<pre>{html.escape(str(e)[:900])}</pre>",
                parse_mode="HTML")
        except Exception:
            pass
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass


@router.post("/db-restore")
async def admin_db_restore(
    background: BackgroundTasks,
    files: List[UploadFile] = File(...),
    caller: dict = Depends(require_tab("dbdump")),
):
    """Restore an uploaded dump into this database, replacing its contents.

    Split dumps are uploaded as their .partNNN files and joined here, in
    filename order — rejoining them otherwise would need the shell this button
    exists to avoid.
    """
    tg_id = int(caller["sub"])
    if not files:
        raise HTTPException(status_code=400, detail="No file uploaded")

    ordered = sorted(files, key=lambda f: (f.filename or "").lower())
    for f in ordered:
        check_dump_name(f.filename)

    fd, tmp_path = tempfile.mkstemp(prefix="safia_restore_", suffix=".bin")
    try:
        head = b""
        written = 0
        with os.fdopen(fd, "wb") as out:
            for f in ordered:
                while True:
                    chunk = await f.read(1024 * 1024)
                    if not chunk:
                        break
                    if not head:
                        head = chunk[:4]
                    out.write(chunk)
                    written += len(chunk)
        if not head:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")
        gzipped = validate_db_dump(ordered[0].filename, head)
    except Exception:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise

    background.add_task(_run_db_restore, tg_id, tmp_path, gzipped)
    action_log.enrich(
        target_kind="database", target_id="restore",
        target_name=ordered[0].filename,
        details=[("file", ordered[0].filename), ("files", len(ordered)),
                 ("size", _human_bytes(written))],
    )
    return {"ok": True, "parts": len(ordered)}
