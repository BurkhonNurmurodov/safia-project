"""Every browser password changed at once — 7 Dec 2026, 15:00 Tashkent.

The operator, after the November–December attack on the sign-in: «Change
everyone's password at once and send them new ones at 3pm today, I'll warn them
about sign-out. No one should be able to set custom passwords anymore.»

What `run` does, once (`FLAG` is claimed by inserting it — the one worker that
inserts first runs, a worker swap at 15:00 cannot run it twice):

1. every login in the production table gets a new GENERATED password
   (`web_auth.generate_password`, 12 characters) and a bumped
   `token_version` — every browser and Android-app session ends; Telegram
   sessions carry no version and are untouched. One transaction, so either
   every password changed or none did;
2. each profile's Telegram holders get theirs by DM (`dm_credentials`,
   kind «rotation») — a disabled login, an ended leader or an archived unit
   (`session_identity` None) is changed silently: it cannot sign in anyway;
3. the logins the bot reached NOBODY for — no Telegram holder, or every DM
   refused — go into ONE Excel file sent to the operator alone
   (`REPORT_CHAT_BURKHON`), the only place those passwords exist. Nothing
   readable is kept on the server (no sealed copy since the same deploy).

The demo world's login lives in its own schema and is not touched.

`schedule` waits for `ROTATE_AT` on a daemon thread; a worker that boots after
`LATEST` does nothing, so a later deploy can never fire it by surprise. Remove
this module, its two lifespan lines and `FLAG` once the flag reads «done».
"""
from __future__ import annotations

import io
import json
import logging
import threading
import time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError

log = logging.getLogger(__name__)

TZ = ZoneInfo("Asia/Tashkent")
ROTATE_AT = datetime(2026, 12, 7, 15, 0, tzinfo=TZ)
# A worker that comes up after this does not start it: the operator warned
# people about 15:00, not about whenever a later deploy happens to land.
LATEST = datetime(2026, 12, 7, 18, 0, tzinfo=TZ)
FLAG = "password_rotation_2026_12_07"

_ROLE_UZ = {
    "supervisor": "Brigadir", "leader": "Lider", "shift-manager": "Smena boshlig'i",
    "top-manager": "Top menejer", "guest": "Mehmon", "admin": "Admin",
    "idle-owner": "Kutish mas'uli",
}


def wipe_copies() -> None:
    """Clear every sealed (readable) copy of a password — the copies the admin
    «reveal» read. Idempotent and cheap, so it runs on every boot: a row an old
    worker sealed during a swap is cleared by the next one."""
    from sqlalchemy import text
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        n = db.execute(text("UPDATE web_credentials SET password_enc = NULL "
                            "WHERE password_enc IS NOT NULL")).rowcount
        db.commit()
        if n:
            log.warning("WEB-LOGIN copies_wiped | rows=%s", n)
    except Exception:
        db.rollback()
        log.exception("WEB-LOGIN copies_wipe failed")
    finally:
        db.close()


def schedule() -> None:
    """Start the wait for `ROTATE_AT` (a `later` step). Returns at once."""
    from app.config import settings
    if not settings.is_production:
        return                     # a dev checkout never changes passwords on a timer
    now = datetime.now(TZ)
    if now >= LATEST:
        return
    if _done():
        return
    t = threading.Thread(target=_wait_and_run, name="password-rotation", daemon=True)
    t.start()
    log.info("WEB-LOGIN rotation scheduled for %s", ROTATE_AT.isoformat())


def _wait_and_run() -> None:
    while True:
        left = (ROTATE_AT - datetime.now(TZ)).total_seconds()
        if left <= 0:
            break
        time.sleep(min(left, 30))
    if datetime.now(TZ) >= LATEST:
        return
    try:
        run()
    except Exception:
        log.exception("WEB-LOGIN rotation crashed")


def _done() -> bool:
    from app.database import SessionLocal
    from app.models import AppSetting
    db = SessionLocal()
    try:
        return db.query(AppSetting.key).filter_by(key=FLAG).first() is not None
    finally:
        db.close()


def _claim(db) -> bool:
    from app.models import AppSetting
    try:
        db.add(AppSetting(key=FLAG, value=json.dumps(
            {"state": "running", "at": datetime.now(timezone.utc).isoformat()})))
        db.commit()
        return True
    except IntegrityError:
        db.rollback()
        return False


def strip_admin_holdings(db) -> int:
    """Every profile an ADMIN's Telegram account holds, except the admin's own
    admin profile (the `admins` row — not a role row), is taken off it: the
    account's role rows (any status, as «leave role» does), their registration
    notices, the demo world membership; the account opens as admin. Caller
    commits. Returns how many profiles were taken off."""
    from app.models import Admin, AppSetting, RegistrationNotice, TelegramUser, TelegramUserRole
    admin_ids = {a.telegram_id for a in db.query(Admin) if a.telegram_id}
    if not admin_ids:
        return 0
    rows = (db.query(TelegramUserRole)
            .filter(TelegramUserRole.telegram_id.in_(admin_ids),
                    TelegramUserRole.role != "admin").all())
    for r in rows:
        log.warning("WEB-LOGIN admin_profile_off | admin=%s | role=%s | profile=%s | status=%s",
                    r.telegram_id, r.role, r.profile_key or r.full_name, r.status)
        db.query(RegistrationNotice).filter_by(role_ref=r.id).delete()
        db.delete(r)
    for u in db.query(TelegramUser).filter(TelegramUser.telegram_id.in_(admin_ids)):
        u.active_role_ref = 0            # ADMIN_ROLE_REF — the admin profile
    n = len(rows)
    try:
        from app.services.demo_world import MEMBERS_KEY
        row = db.query(AppSetting).filter_by(key=MEMBERS_KEY).first()
        if row and row.value:
            members = json.loads(row.value)
            gone = [k for k in members if str(k).isdigit() and int(k) in admin_ids]
            for k in gone:
                members.pop(k)
            if gone:
                row.value = json.dumps(members)
                n += len(gone)
                log.warning("WEB-LOGIN admin_profile_off | demo members=%s", len(gone))
    except Exception:  # noqa: BLE001 — the demo row is not worth stopping 15:00 for
        log.exception("WEB-LOGIN admin demo membership not cleared")
    db.flush()
    return n


def run(*, dry_bot=None) -> dict | None:
    """Change every password now. Returns the summary, or None when another
    worker already claimed it. `dry_bot` replaces the Telegram bot (tests)."""
    from app import web_auth
    from app.database import SessionLocal
    from app.identity import parse_profile_key, profile_display_name, profile_holders
    from app.models import AppSetting, WebCredential
    from app.services.demo_world import LOGIN_USERNAME

    db = SessionLocal()
    try:
        if not _claim(db):
            return None
        # The operator, 7 Dec: «At 15:00 also sign-out every-single profile
        # from the admins' Telegrams except their own admin profiles». FIRST,
        # in the same transaction: an admin then receives no other profile's
        # new password, and a profile only an admin held goes into the file.
        stripped = strip_admin_holdings(db)
        creds = (db.query(WebCredential)
                 .filter(WebCredential.username != LOGIN_USERNAME)
                 .order_by(WebCredential.id).all())
        issued = []
        for cred in creds:
            pw = web_auth.generate_password()
            web_auth.set_password(cred, pw)
            cred.token_version = (cred.token_version or 1) + 1
            web_auth.clear_failures(db, cred)
            issued.append((cred.profile_key, cred.username, pw, bool(cred.enabled)))
        db.commit()
        log.warning("WEB-LOGIN rotation | changed=%s", len(issued))

        sent_n, silent, to_file = 0, 0, []
        for key, username, pw, enabled in issued:
            if not enabled or not web_auth.session_identity(db, key):
                silent += 1
                continue
            holders = profile_holders(db, key)
            sent = web_auth.dm_credentials(db, key, username, pw, kind="rotation",
                                           bot_=dry_bot) if holders else 0
            if sent:
                sent_n += 1
                time.sleep(0.05)          # Telegram's 30-a-second limit, with room
                continue
            role, _ = parse_profile_key(key)
            to_file.append({
                "name": profile_display_name(db, key) or key,
                "role": _ROLE_UZ.get(role, role or ""),
                "login": username, "password": pw,
                "why": "Telegram'ga yetmadi" if holders else "Telegram ulanmagan",
            })

        summary = {"state": "done", "stripped": stripped, "changed": len(issued), "sent": sent_n,
                   "silent": silent, "file": len(to_file),
                   "at": datetime.now(timezone.utc).isoformat()}
        delivered = _send_file(to_file, summary, dry_bot)
        summary["file_sent"] = delivered
        row = db.query(AppSetting).filter_by(key=FLAG).first()
        row.value = json.dumps(summary)
        db.commit()
        log.warning("WEB-LOGIN rotation done | %s", json.dumps(summary))
        return summary
    finally:
        db.close()


def build_file(rows: list[dict]) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    wb = Workbook()
    ws = wb.active
    ws.title = "Yangi parollar"
    head = ["№", "Ism", "Rol", "Login", "Yangi parol", "Nega bu yerda"]
    ws.append(head)
    for c in ws[1]:
        c.font = Font(bold=True)
        c.fill = PatternFill("solid", fgColor="F2E6CF")
    for i, r in enumerate(sorted(rows, key=lambda r: (r["role"], r["name"])), 1):
        ws.append([i, r["name"], r["role"], r["login"], r["password"], r["why"]])
    for col, w in zip("ABCDEF", (5, 34, 16, 22, 18, 22)):
        ws.column_dimensions[col].width = w
    for row in ws.iter_rows(min_row=2, min_col=4, max_col=5):
        for c in row:
            c.font = Font(name="Consolas")
    ws.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


LATE_FLAG = "password_rotation_2026_12_07_admins"


def strip_admins_late(*, dry_bot=None) -> int | None:
    """Boot step, once: the admins' other profiles taken off AFTER the rotation.

    The 15:00 rotation ran on 4.795.1 — the deploy runner was stuck from 13:41,
    so 4.797.0, which strips first, was still queued. The operator's «At 15:00
    also sign-out every-single profile from the admins' Telegrams except their
    own admin profiles» is therefore done at the first boot of the new code:
    only when the rotation reads «done» WITHOUT «stripped» (a rotation that did
    strip needs nothing). The flag row and the strip are ONE transaction, so a
    second worker booting beside this one finds the flag and changes nothing.
    The count is DM'd to the operator and added to the rotation's summary.
    Returns the count, or None when there was nothing to do."""
    from app.config import settings
    from app.database import SessionLocal
    from app.models import AppSetting
    if not settings.is_production and dry_bot is None:
        return None
    db = SessionLocal()
    try:
        rot = db.query(AppSetting).filter_by(key=FLAG).first()
        if rot is None or db.query(AppSetting.key).filter_by(key=LATE_FLAG).first():
            return None
        state = json.loads(rot.value or "{}")
        if state.get("state") != "done" or "stripped" in state:
            return None
        n = strip_admin_holdings(db)
        at = datetime.now(timezone.utc).isoformat()
        db.add(AppSetting(key=LATE_FLAG, value=json.dumps({"state": "done", "stripped": n, "at": at})))
        state.update(stripped=n, stripped_at=at)
        rot.value = json.dumps(state)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            return None
        log.warning("WEB-LOGIN admin profiles taken off after the rotation | n=%s", n)
    finally:
        db.close()
    try:
        from app.startup import REPORT_CHAT_BURKHON
        bot = dry_bot
        if bot is None:
            from app.telegram_bot import bot
        bot.send_message(
            REPORT_CHAT_BURKHON,
            "🔐 <b>Adminlarning Telegramidan boshqa profillar olib tashlandi: "
            f"{n}</b>\nHar bir admin endi faqat o'z admin profili bilan kiradi.",
            parse_mode="HTML")
    except Exception:  # noqa: BLE001
        log.exception("WEB-LOGIN admin strip DM failed")
    return n


def _send_file(rows: list[dict], s: dict, dry_bot) -> bool:
    """The operator's copy of the passwords nobody else could be given, and
    the count. Only to the operator (`REPORT_CHAT_BURKHON`)."""
    from app.startup import REPORT_CHAT_BURKHON
    if dry_bot is not None:
        bot = dry_bot
    else:
        from app.telegram_bot import bot
    caption = (f"🔐 Barcha sayt parollari almashtirildi (15:00)\n\n"
               f"Adminlarning Telegramidan olib tashlangan profillar: {s.get('stripped', 0)}\n"
               f"Jami loginlar: {s['changed']}\n"
               f"Telegram orqali yuborildi: {s['sent']}\n"
               f"Faylda (Telegram'ga yetmagan): {s['file']}\n"
               f"Kira olmaydiganlar (o'chirilgan / ketgan / arxiv): {s['silent']}\n\n"
               "Fayldagi parollar boshqa hech qayerda saqlanmagan. Tarqatib bo'lgach, "
               "faylni chatdan o'chiring.")
    data = build_file(rows) if rows else None
    # These passwords exist nowhere else, so a failed send is retried before
    # it is given up on (then those people get theirs by an admin's reset).
    for attempt in range(5):
        try:
            if data:
                bot.send_document(REPORT_CHAT_BURKHON, io.BytesIO(data),
                                  visible_file_name="yangi-parollar-2026-12-07.xlsx",
                                  caption=caption)
            else:
                bot.send_message(REPORT_CHAT_BURKHON, caption)
            return True
        except Exception:
            log.exception("WEB-LOGIN rotation: file to the operator failed (try %s)", attempt + 1)
            time.sleep(5 * (attempt + 1) if dry_bot is None else 0)
    return False
