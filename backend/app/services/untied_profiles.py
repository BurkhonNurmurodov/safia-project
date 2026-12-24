"""A profile with no Verifix tie is deleted 7 days after it is first seen
untied (the operator, 2026-12-24; record: docs/verifix.md, «A profile with no
Verifix tie is deleted»).

«Connected» = the row carries `vfx_employee_id` — a unit (`managers`) and every
role of `role_profiles` alike; an archived unit is past the rule. No role and
no person is exempt: tying on «Verifix sinxron» is the only way to stay.

The watch lives in `app_settings` («untied_profile:<profile key>» →
{"since", "warned"}): stamped the first pass that sees a profile untied,
dropped the pass it is tied or gone, so a profile untied later gets 7 days of
its own. Once a day in the 09:00 hour (Tashkent): whoever was stamped 7+ days
ago AND was named in a warning that reached an admin is deleted as the panel's
button deletes (`profiles.delete_profile` — a leader's filed days go with the
row; a unit with history or leaders is archived), then every admin is told who
went and who is next. Nobody else is messaged; a day with nothing to say is
silent.
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError

from app.models import AppSetting, Manager, RoleProfile

log = logging.getLogger(__name__)

TASHKENT = ZoneInfo("Asia/Tashkent")
PREFIX = "untied_profile:"
DAY_KEY = "untied_profiles:day"
DAYS = 7
AT_HOUR = 9
# More than this due at once is a wiped tie column, not a clean-up: nothing is
# deleted and the admins are told to look.
CAP = 60
_LIST = 40                         # names per block — a Telegram message holds 4096 characters


def untied(db) -> dict[str, tuple[str, int, str]]:
    """profile key → (type, id, name) of every profile with no Verifix tie."""
    from app.identity import profile_key
    from app.routers.profiles import PROFILE_TYPES

    out = {}
    for p in db.query(RoleProfile).filter(func.coalesce(RoleProfile.vfx_employee_id, "") == "",
                                          RoleProfile.role.in_(PROFILE_TYPES - {"supervisor"})):
        out[profile_key(p.role, p.id)] = (p.role, p.id, p.name)
    for m in db.query(Manager).filter(func.coalesce(Manager.vfx_employee_id, "") == "",
                                      Manager.archived.isnot(True)):
        out[profile_key("supervisor", m.id)] = ("supervisor", m.id, m.name)
    return out


def watch(db, today: date) -> dict[str, dict]:
    """Stamp who is untied, forget who is tied or gone. → key → {"since",
    "warned", "ptype", "id", "name", "row"}. Caller commits."""
    now = untied(db)
    rows = {r.key[len(PREFIX):]: r
            for r in db.query(AppSetting).filter(AppSetting.key.startswith(PREFIX, autoescape=True))}
    for key, r in rows.items():
        if key not in now:
            db.delete(r)
    out = {}
    for key, (ptype, pid, name) in now.items():
        r = rows.get(key)
        if r is None:
            r = AppSetting(key=PREFIX + key, value=json.dumps({"since": today.isoformat(), "warned": 0}))
            db.add(r)
        out[key] = {**json.loads(r.value), "ptype": ptype, "id": pid, "name": name, "row": r}
    return out


def _goes_on(v: dict) -> date:
    return date.fromisoformat(v["since"]) + timedelta(days=DAYS)


def _label(v: dict) -> str:
    from app.telegram_bot import _ROLE_LABELS
    return f"{_ROLE_LABELS['uz'].get(v['ptype'], v['ptype'])} · {v['name']}"


def _short(names: list[str]) -> list[str]:
    more = len(names) - _LIST
    return names if more <= 0 else names[:_LIST] + [f"… yana {more} ta"]


def _tell(text: str) -> int:
    """The card to EVERY admin (not the support chat: the operator asked for
    the admins). → how many it reached."""
    from telebot import types

    from app.config import settings as cfg
    from app.telegram_bot import _admin_ids, bot

    kb = types.InlineKeyboardMarkup()
    kb.add(types.InlineKeyboardButton("Verifix sinxron", web_app=types.WebAppInfo(
        url=f"{cfg.webapp_url.rstrip('/')}/panel/verifixsync")))
    sent = 0
    for chat in _admin_ids():
        try:
            bot.send_message(chat, text, parse_mode="HTML", reply_markup=kb)
            sent += 1
        except Exception:
            log.warning("untied profiles: admin %s not reached", chat, exc_info=True)
    return sent


def daily(db, today: date) -> dict:
    """Delete who is due, then tell the admins who went and who is next."""
    from fastapi import HTTPException

    from app.routers.profiles import delete_profile
    from app.services import action_log
    from app.startup import _report_text

    seen = watch(db, today)
    db.commit()
    due = [k for k, v in seen.items() if v["warned"] and _goes_on(v) <= today]
    over = len(due) > CAP
    gone, shelved, kept = [], [], []
    for key in ([] if over else due):
        v = seen.pop(key)
        try:
            res = delete_profile(db, v["ptype"], v["id"], confirm=True, spare_leaders=True)
        except Exception as exc:
            db.rollback()
            why = exc.detail if isinstance(exc, HTTPException) else type(exc).__name__
            kept.append(f"{_label(v)} — {why}")
            log.warning("untied profiles: %s not deleted", key, exc_info=True)
            continue
        (shelved if res["archived"] else gone).append(_label(v))
        action_log.record_system(
            "identity", "identity.profile_deleted", target_kind="profile", target_id=key,
            target_name=v["name"], reason=f"No Verifix tie for {DAYS} days",
            details=[("role", v["ptype"]), ("profile", v["name"])]
                    + [(k, n) for k, n in res["footprint"].items() if n],
            changes=[("status", None, "archived")] if res["archived"] else None)

    rows = [("🗑", "O'chirildi", _short(gone)),
            ("📦", "Arxivlandi (tarixi bor bo'lim)", _short(shelved)),
            ("✋", "O'chirilmadi", _short(kept))]
    for day in sorted({_goes_on(v) for v in seen.values()}):
        left = (day - today).days
        when = f"{day:%d.%m.%Y} da o'chiriladi · {left} kun qoldi" if left > 0 else "Muddati keldi — keyingi kuni o'chiriladi"
        rows.append(("⏳", when, _short(sorted(_label(v) for v in seen.values() if _goes_on(v) == day))))
    out = {"deleted": len(gone), "archived": len(shelved), "kept": len(kept), "pending": len(seen)}
    if not (gone or shelved or kept or seen):
        return out
    notes = [("🔗", "Qolishi uchun profilni «Verifix sinxron» sahifasida Verifix xodimiga bog'lang.")]
    if over:
        notes.append(("🛑", f"{len(due)} ta profilning muddati keldi — bu juda ko'p, hech biri "
                           "o'chirilmadi. Verifix bog'lanishlarini tekshiring."))
    status = f"{len(seen)} ta profil o'chirilishini kutmoqda"
    if gone or shelved:
        status = f"{len(gone) + len(shelved)} ta o'chirildi, {len(seen)} ta kutmoqda"
    if _tell(_report_text("warn", "Verifix'ga bog'lanmagan profillar", status=status,
                          rows=rows, notes=notes)):
        for v in seen.values():
            v["row"].value = json.dumps({"since": v["since"], "warned": v["warned"] + 1})
        db.commit()
    return out


def _claim(db, today: date) -> bool:
    """Take today's run: True for the one caller that moved the stored day."""
    iso = today.isoformat()
    n = db.query(AppSetting).filter(AppSetting.key == DAY_KEY, AppSetting.value != iso).update(
        {"value": iso}, synchronize_session=False)
    if not n and db.query(AppSetting).filter_by(key=DAY_KEY).first() is None:
        db.add(AppSetting(key=DAY_KEY, value=iso))
        n = 1
    try:
        db.commit()
    except IntegrityError:           # another worker made the row first
        db.rollback()
        return False
    return bool(n)


def tick(now: datetime | None = None) -> None:
    from app.database import SessionLocal

    now = now or datetime.now(TASHKENT)
    db = SessionLocal()
    try:
        if now.hour == AT_HOUR and _claim(db, now.date()):
            res = daily(db, now.date())
            log.info("untied profiles: %s", res)
        else:
            watch(db, now.date())
            db.commit()
    except Exception:
        db.rollback()
        log.exception("untied profiles: pass failed")
    finally:
        db.close()


def register_jobs() -> None:
    """Every 5 minutes: the watch each time, the day's deletions and warning
    once in the 09:00 hour. Mirrored in passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger

        from app.scheduler import SCHEDULER_TZ, get_scheduler
        get_scheduler().add_job(tick, trigger=CronTrigger(minute="*/5", timezone=SCHEDULER_TZ),
                                id="untied-profiles", replace_existing=True)
        log.info("untied profiles: job registered (every 5 min)")
    except Exception:
        log.exception("untied profiles: could not register the job")
