"""«Tibbiy ko'rik» shift-start notices — who is due, per leader and per
brigadir (docs/med-check.md, «The shift-start notices»).

The operator's brief (2026-12-21): every day, at the start of the shift, each
leader gets the list of their cells' workers whose medical check is
approaching; each brigadir gets the same list summed across their cells.

`payloads` reads the lists off `med_check.board`, so the message and the
page judge a worker by one rule; `med_notice_rich` draws them. The operator
checked the test on a phone and said «Looks good build it» (2026-12-21):

- `sweep` (every 5 minutes, on the clock) sends each leader their list and
  each brigadir theirs when THEIR shift starts — the earliest start among
  their cells (`cell_hours.resolve`: the cell's own clock, else its shift's
  default) — and at most `GRACE_MIN` after it, so a server that was down at
  08:00 does not send the morning list at noon;
- one notice per target per shift day (`MedNoticeSend`, claimed before the
  send); a target with nobody due is told nothing;
- each goes through `notify_profile`: one bell row (category «Tibbiy ko'rik»,
  opening «Bugun») and a DM to every holder in their own language, the rich
  body first, plain HTML after; the person's «Telegram xabarlari» switch for
  the category silences the DM, never the bell.

`send_test_to` stays: today's richest leader list and brigadir list to ONE
account (`/medtest` in the bot, for an admin; the guest's message follows).

**The guest's message, every day at 09:00** (2026-12-22, docs/med-check.md
«The guest's daily message»): the page's guest profile watches the whole
plant and has no shift of their own, so they get ONE message about all of it —
who is at work now without a valid check, then a tally per brigadir
(`guest_payload`, `guest_sweep`). Sent on calm days and Sundays too. OFF until
`GUEST_FROM` names its first day.

The groups — what the reader must do TODAY:

  red   — no valid check (the date passed; a «Klinikaga bordi» worker too,
          marked ⏳: they may not work while the result is on its way);
  late  — the last day to go has passed, the check still runs (a visit whose
          result did not come in 14 days joins it);
  soon  — the last day to go is within `WARN_DAYS`;
  then counts: waiting for a result, no date in Verifix.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import Optional
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

log = logging.getLogger(__name__)

FLAG = "med_notice_guest_test_dm_2026_12_22_v1"
TASHKENT = ZoneInfo("Asia/Tashkent")
# A start the sweep missed by more than this is not sent at all: the list is
# for the start of the shift, and a morning list read at noon is noise.
GRACE_MIN = 60
NKEY = {"leader": "med_check_leader", "unit": "med_check_unit", "guest": "med_check_guest"}

# ── the guest's daily message (2026-12-22) ──
# The first day it goes to the guest. None = switched OFF: the operator sees
# the test on a phone first (`send_test`, `/medtest`) and names the day.
GUEST_FROM: Optional[date] = None
GUEST_AT = 9 * 60          # 09:00 Tashkent, every day
GUEST_PAGE = "med-check"
# Who is at work is read off the live day; a read older than this says nothing
# about «now», and the message must not call an unread morning a calm one.
LIVE_MAX_MIN = 60
# …so an unread morning waits this long for the read before the message goes
# out saying that it is not known.
GUEST_WAIT_MIN = 30


def kind(r: dict) -> Optional[str]:
    """Which group a board row stands in, or None (nothing to say)."""
    st = r.get("state")
    if st == "none" or not r.get("exp"):
        # No date in Verifix — a «Klinikaga bordi» mark on one too: they stand
        # apart, as on the page, and are counted, never listed.
        return "nodate"
    if not r.get("valid"):
        return "red"
    if st in ("late", "noresult"):
        return "late"
    if st == "soon":
        return "soon"
    if st == "waiting":
        return "waiting"
    return None


def _item(r: dict, code: Optional[str], k: str) -> dict:
    dexp, dgo = r.get("dexp"), r.get("dgo")
    return {"name": r.get("name") or "", "cell": code, "exp": r.get("exp"), "go": r.get("go"),
            "ago": -dexp if (k == "red" and dexp is not None) else 0,
            "left": (dgo if k == "soon" else dexp) if k != "red" else 0,
            "waiting": r.get("state") == "waiting"}


def _fill(p: dict, rows: list[dict], cells: dict) -> dict:
    """Sort `rows` (board rows of the payload's cells) into its groups."""
    groups = {"red": [], "late": [], "soon": []}
    waiting = nodate = 0
    per_cell: dict = {}
    for r in rows:
        k = kind(r)
        if r.get("state") == "waiting" and k != "nodate":
            waiting += 1
        if k == "nodate":
            nodate += 1
        if k not in groups:
            continue
        code = (cells.get(r["cell"]) or {}).get("code")
        groups[k].append(_item(r, code, k))
        per_cell.setdefault(r["cell"], {"red": 0, "late": 0, "soon": 0})[k] += 1
    groups["red"].sort(key=lambda x: (-x["ago"], x["name"]))
    groups["late"].sort(key=lambda x: (x["left"] if x["left"] is not None else 0, x["name"]))
    groups["soon"].sort(key=lambda x: (x["left"] if x["left"] is not None else 0, x["name"]))
    p.update(groups)
    p["waiting"], p["nodate"] = waiting, nodate
    p["count"] = {k: len(v) for k, v in groups.items()}
    p["_per_cell"] = per_cell
    return p


def payloads(db: Session) -> tuple[dict, dict]:
    """({leader profile id → their payload}, {unit id → the brigadir's}),
    today, over every production cell. A payload with nothing due is left
    out: nobody is told «nothing». (None, None) while the Verifix read the
    board stands on is not there yet."""
    from app.services import med_check
    from app.services.people import Scope

    b = med_check.board(db, Scope(all_=True), can_mark=lambda c: False)
    if not b.get("ready"):
        return None, None
    cells, units = b["cells"], b["units"]
    by_cell: dict = {}
    for r in b["rows"]:
        by_cell.setdefault(r["cell"], []).append(r)
    head = {"date": b["today"], "warn_days": b.get("warn_days", med_check.WARN_DAYS)}

    leaders: dict = {}
    for c in cells.values():
        if c.get("leader_id"):
            leaders.setdefault(c["leader_id"], []).append(c)
    out_l = {}
    for lid, cs in leaders.items():
        cs = sorted(cs, key=lambda c: str(c["code"]))
        p = {**head, "kind": "leader", "who": cs[0].get("leader"), "shift": cs[0].get("shift"),
             "cells": [{"id": c["id"], "code": c["code"]} for c in cs]}
        _fill(p, [r for c in cs for r in by_cell.get(c["id"], [])], cells)
        p.pop("_per_cell", None)
        if sum(p["count"].values()):
            out_l[lid] = p

    out_u = {}
    for uid, u in units.items():
        cs = [c for c in cells.values() if c.get("unit") == uid]
        p = {**head, "kind": "unit", "who": u.get("name"), "shift": u.get("shift")}
        _fill(p, [r for c in cs for r in by_cell.get(c["id"], [])], cells)
        per = p.pop("_per_cell")
        p["cells"] = sorted(
            ({"id": c["id"], "code": c["code"], "leader": c.get("leader"), **per[c["id"]]}
             for c in cs if c["id"] in per),
            key=lambda x: (-x["red"], -x["late"], -x["soon"], str(x["code"])))
        if sum(p["count"].values()):
            out_u[uid] = p
    return out_l, out_u


# ── the guest: the whole plant, once a day ────────────────────────────────────

def guests(db: Session) -> list:
    """The guest profiles that read the WHOLE plant's «Tibbiy ko'rik» right now
    (`page.view.med-check` at «all», the page not denied). Read live, so taking
    the page away stops the message with it."""
    from app.capabilities import caps_for_profile, denied_pages_for_profile
    from app.identity import profile_key
    from app.models import RoleProfile

    out = []
    for g in (db.query(RoleProfile).filter(RoleProfile.role == "guest", RoleProfile.ended_on.is_(None))
              .order_by(RoleProfile.id).all()):
        key = profile_key("guest", g.id)
        if (caps_for_profile(db, key).get(f"page.view.{GUEST_PAGE}") == "all"
                and GUEST_PAGE not in denied_pages_for_profile(db, key)):
            out.append(g)
    return out


def _live_known(db: Session, now: datetime) -> bool:
    """Has TODAY's attendance been read within `LIVE_MAX_MIN`?"""
    from app.services import verifix_live as vl
    row = vl._row(db, vl._day_key(now.date()))
    if row is None or not row.data or row.read_at is None:
        return False
    at = row.read_at if row.read_at.tzinfo else row.read_at.replace(tzinfo=TASHKENT)
    return now - at <= timedelta(minutes=LIVE_MAX_MIN)


def guest_payload(db: Session, now: Optional[datetime] = None) -> Optional[dict]:
    """The guest's message for today, over every production cell; None while the
    Verifix read the board stands on is not there yet.

    `floor` — the workers INSIDE now whose check has ended, not on today's
    clinic trip; None = not known (today's attendance is not read). `away` —
    the rest of the ended ones, not at work now. `units` — each brigadir's
    tally, worst first (a cell with no brigadir is a row of its own, name
    None). `yday` — yesterday's day record: how many had no valid check, and
    how many of them worked; the second shift, absent at 09:00, is read there.
    A worker with no date in Verifix is counted, never listed."""
    from sqlalchemy import func
    from app.models import MedDay, MedVisit
    from app.services import med_check, med_plan
    from app.services.people import Scope

    now = now or datetime.now(TASHKENT)
    b = med_check.board(db, Scope(all_=True), can_mark=lambda c: False)
    if not b.get("ready"):
        return None
    cells, units = b["cells"], b["units"]
    live = _live_known(db, now)
    pres = med_plan.presence(db)[0] if live else {}

    floor, per = [], {}
    count = {"red": 0, "late": 0, "soon": 0}
    waiting = overdue = nodate = nodate_in = away = 0
    for r in b["rows"]:
        k = kind(r)
        at_work = pres.get(r["id"])
        here = bool(at_work and at_work["here"])
        if k == "nodate":
            nodate += 1
            nodate_in += here
            continue
        if r.get("state") in ("waiting", "noresult"):
            waiting += 1
            overdue += r["state"] == "noresult"
        if k not in count:
            continue
        count[k] += 1
        c = cells.get(r["cell"]) or {}
        per.setdefault(c.get("unit"), {"red": 0, "late": 0, "soon": 0})[k] += 1
        if k == "red":
            if not here:
                away += 1
            elif med_plan.on_floor(r, at_work, b["today"]):
                floor.append(_item(r, c.get("code"), k))
    floor.sort(key=lambda x: (-x["ago"], x["name"]))

    rows = [{"name": (units.get(u) or {}).get("name"), "shift": (units.get(u) or {}).get("shift"), **n}
            for u, n in per.items()]
    rows.sort(key=lambda x: (-x["red"], -x["late"], -x["soon"], x["name"] or "~"))

    yday = date.fromisoformat(b["today"]) - timedelta(days=1)
    n, red, worked = (db.query(func.count(MedDay.cell_id), func.sum(MedDay.dated - MedDay.valid),
                               func.sum(MedDay.came_expired)).filter(MedDay.day == yday).one())
    went = db.query(func.count(MedVisit.id)).filter(MedVisit.visit_date == yday).scalar() or 0
    return {"kind": "guest", "date": b["today"], "warn_days": b.get("warn_days", med_check.WARN_DAYS),
            "result_days": b.get("result_days", med_check.RESULT_DAYS),
            "floor": floor if live else None, "away": away, "count": count, "units": rows,
            "waiting": waiting, "overdue": overdue, "nodate": nodate, "nodate_in": nodate_in,
            "yday": {"red": int(red or 0), "worked": int(worked or 0)} if n else None,
            "went": int(went)}


# ── the test: one real leader's and one real brigadir's message, to ONE account ──

T = {
    "uz": {"intro": ("🧪 Tibbiy ko'rik xabarlari — sinov. Quyida 2 ta xabar, bugungi haqiqiy "
                     "ma'lumot bilan: lider {leader} va brigadir {unit} smena boshida "
                     "oladigan ko'rinishda. Ularning o'ziga hech narsa yuborilmadi."),
           "rich": "✅ rich ko'rinishda", "plain": "⚠️ oddiy matn ko'rinishida",
           "failed": "❌ yuborilmadi", "none": "Bugun hech kimning muddati yaqin emas — yuboradigan xabar yo'q.",
           "summary": "Natija: lider — {a}; brigadir — {b}."},
    "uz_cyrl": {"intro": ("🧪 Тиббий кўрик хабарлари — синов. Қуйида 2 та хабар, бугунги ҳақиқий "
                          "маълумот билан: лидер {leader} ва бригадир {unit} смена бошида "
                          "оладиган кўринишда. Уларнинг ўзига ҳеч нарса юборилмади."),
                "rich": "✅ rich кўринишда", "plain": "⚠️ оддий матн кўринишида",
                "failed": "❌ юборилмади", "none": "Бугун ҳеч кимнинг муддати яқин эмас — юборадиган хабар йўқ.",
                "summary": "Натижа: лидер — {a}; бригадир — {b}."},
    "ru": {"intro": ("🧪 Сообщения «Медосмотр» — тест. Ниже 2 сообщения на сегодняшних "
                     "реальных данных: как их получат в начале смены лидер {leader} и "
                     "бригадир {unit}. Им самим ничего не отправлено."),
           "rich": "✅ в rich-виде", "plain": "⚠️ обычным текстом",
           "failed": "❌ не отправлено", "none": "Сегодня ни у кого срок не близко — отправлять нечего.",
           "summary": "Итог: лидер — {a}; бригадир — {b}."},
    "en": {"intro": ("🧪 Medical-check messages — a test. Below are 2 messages on today's real "
                     "data, as leader {leader} and supervisor {unit} would get them at the "
                     "start of the shift. Nothing was sent to them."),
           "rich": "✅ as a rich message", "plain": "⚠️ as plain text",
           "failed": "❌ not sent", "none": "Nobody is due today — nothing to send.",
           "summary": "Result: leader — {a}; supervisor — {b}."},
}


def _richest(ps: dict) -> Optional[dict]:
    """The payload that shows the most of the message: every group present
    first, then the most workers."""
    if not ps:
        return None
    return max(ps.values(), key=lambda p: (sum(1 for v in p["count"].values() if v),
                                           sum(p["count"].values()), p["waiting"] + p["nodate"]))


def list_url() -> str:
    from app.config import settings
    return f"{settings.webapp_url.rstrip('/')}/med-check/today"


def _markup(lang: str):
    from telebot import types
    from app.services import med_notice_rich as rich
    kb = types.InlineKeyboardMarkup()
    kb.add(types.InlineKeyboardButton(rich.t_of(lang)["btn"],
                                      web_app=types.WebAppInfo(url=list_url())))
    return kb


def send_one(chat: int, p: dict, lang: str) -> str:
    """One notice to one chat → "rich" | "plain" | "failed"."""
    from app.services import med_notice_rich as rich
    from app.telegram_bot import send_tg_notification

    body = rich.body(p, lang)
    shape = {"kind": None}
    ok = send_tg_notification(
        chat, rich.t_of(lang)["title"].format(n=sum(p["count"].values())), "",
        html=rich.classic(p, lang), markup=_markup(lang), rich=body,
        on_sent=lambda kind, _i, _r: shape.update(kind=kind))
    if not ok:
        return "failed"
    return "rich" if shape["kind"] == "rich" else "plain"


def send_test_to(chat: int, lang: str = "uz") -> str:
    """The test: today's richest leader list and brigadir list, sent to `chat`
    alone, with an intro before and a line after saying how each went out."""
    from app.database import SessionLocal
    from app.services import med_notice_rich as rich
    from app.telegram_bot import bot

    w = T.get(lang) or T["uz"]
    with SessionLocal() as db:
        leaders, units = payloads(db)
    pl, pu = _richest(leaders or {}), _richest(units or {})
    if pl is None and pu is None:
        bot.send_message(chat, w["none"])
        return w["none"]
    shown = rich.names([pl and pl["who"] or "", pu and pu["who"] or ""], lang)
    bot.send_message(chat, w["intro"].format(
        leader=shown.get(pl and pl["who"] or "", "—") or "—",
        unit=shown.get(pu and pu["who"] or "", "—") or "—"))
    res = []
    for p in (pl, pu):
        if p is None:
            res.append(w["none"])
            continue
        try:
            res.append(w[send_one(chat, p, lang)])
        except Exception:
            log.exception("med notice test: send failed")
            res.append(w["failed"])
    summary = w["summary"].format(a=res[0], b=res[1])
    bot.send_message(chat, summary)
    return summary


# What the test says around the guest's message, and who it would go to.
TG = {
    "uz": {"intro": ("🧪 Mehmonning kunlik xabari — sinov. Quyidagi xabar bugungi haqiqiy ma'lumot "
                     "bilan, mehmon uni har kuni 09:00 da oladigan ko'rinishda. Unga hech narsa yuborilmadi."),
           "sent": "Natija: {a}.", "none": "Verifix hali o'qilmagan — xabar tuzilmadi.",
           "off": "Mehmonga yuborish hali yoqilmagan.", "on": "Mehmonga {d} dan boshlab yuboriladi.",
           "to": "Kimga boradi:", "linked": "Telegram ulangan",
           "unlinked": "Telegram ulanmagan — xabar faqat ilovadagi qo'ng'iroqchada chiqadi",
           "nobody": "⚠️ Bu sahifani butun zavod bo'yicha ko'radigan mehmon profili topilmadi — xabar hech kimga bormaydi."},
    "uz_cyrl": {"intro": ("🧪 Меҳмоннинг кунлик хабари — синов. Қуйидаги хабар бугунги ҳақиқий маълумот "
                          "билан, меҳмон уни ҳар куни 09:00 да оладиган кўринишда. Унга ҳеч нарса юборилмади."),
                "sent": "Натижа: {a}.", "none": "Verifix ҳали ўқилмаган — хабар тузилмади.",
                "off": "Меҳмонга юбориш ҳали ёқилмаган.", "on": "Меҳмонга {d} дан бошлаб юборилади.",
                "to": "Кимга боради:", "linked": "Telegram уланган",
                "unlinked": "Telegram уланмаган — хабар фақат иловадаги қўнғироқчада чиқади",
                "nobody": "⚠️ Бу саҳифани бутун завод бўйича кўрадиган меҳмон профили топилмади — хабар ҳеч кимга бормайди."},
    "ru": {"intro": ("🧪 Ежедневное сообщение гостю — тест. Сообщение ниже собрано на сегодняшних реальных "
                     "данных: таким гость будет получать его каждый день в 09:00. Гостю ничего не отправлено."),
           "sent": "Итог: {a}.", "none": "Verifix ещё не прочитан — сообщение не собрано.",
           "off": "Отправка гостю пока не включена.", "on": "Гостю отправляется с {d}.",
           "to": "Кому придёт:", "linked": "Telegram привязан",
           "unlinked": "Telegram не привязан — сообщение появится только в колокольчике приложения",
           "nobody": "⚠️ Не найден гостевой профиль, который видит эту страницу по всему заводу — сообщение никому не придёт."},
    "en": {"intro": ("🧪 The guest's daily message — a test. The message below is built on today's real data, "
                     "as the guest would get it every day at 09:00. Nothing was sent to them."),
           "sent": "Result: {a}.", "none": "Verifix is not read yet — no message was built.",
           "off": "Sending to the guest is not switched on yet.", "on": "It goes to the guest from {d}.",
           "to": "Who gets it:", "linked": "Telegram linked",
           "unlinked": "no Telegram linked — it would only show in the app's bell",
           "nobody": "⚠️ No guest profile sees this page for the whole plant — the message would reach nobody."},
}


def send_guest_test_to(chat: int, lang: str = "uz") -> str:
    """The guest's message on today's data, sent to `chat` alone, then a line
    saying how it went out, who it would go to and whether their Telegram is
    linked to the profile."""
    from app.database import SessionLocal
    from app.identity import notice_holders, profile_key
    from app.telegram_bot import bot
    from app.translit import transliterate

    w, t = TG.get(lang) or TG["uz"], T.get(lang) or T["uz"]
    with SessionLocal() as db:
        p = guest_payload(db)
        to = [(g.name, bool(notice_holders(db, profile_key("guest", g.id)))) for g in guests(db)]
    bot.send_message(chat, w["intro"])
    if p is None:
        res = w["none"]
    else:
        try:
            res = w["sent"].format(a=t[send_one(chat, p, lang)])
        except Exception:
            log.exception("med notice: the guest test failed")
            res = w["sent"].format(a=t["failed"])
    lines = [res, w["on"].format(d=GUEST_FROM.strftime("%d.%m.%Y")) if GUEST_FROM else w["off"]]
    if to:
        lines += [w["to"]] + [f"• {transliterate(n or '', lang) or '—'} — {w['linked' if ok else 'unlinked']}"
                              for n, ok in to]
    else:
        lines.append(w["nobody"])
    summary = "\n".join(lines)
    bot.send_message(chat, summary)
    return summary


def send_test() -> None:
    """Boot step (⚠ TEMPORARY, 2026-12-22): the guest's message to the operator,
    ONCE — the flag is claimed before anything is sent, so a second worker of a
    blue-green swap sends nothing. Production only. (On 2026-12-21 it carried
    the leader's and the brigadir's.) Delete this function and its calls in
    BOTH entrypoints once the guest's message is running; `/medtest` stays."""
    from app.config import settings
    from app.database import SessionLocal
    from app.models import AppSetting

    if not settings.is_production:
        return
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=FLAG).first() is not None:
            return
        try:
            db.add(AppSetting(key=FLAG, value="claimed"))
            db.commit()
        except IntegrityError:
            db.rollback()
            return
        from app.startup import REPORT_CHAT_BURKHON
        from app.telegram_bot import _get_lang
        chat = REPORT_CHAT_BURKHON
        out = send_guest_test_to(chat, _get_lang(chat) or "uz")
        row = db.query(AppSetting).filter_by(key=FLAG).first()
        row.value = f"sent: {out}"[:250]
        db.commit()
        log.warning("MED-NOTICE test sent to the operator | %s", out)
    except Exception:
        db.rollback()
        log.exception("MED-NOTICE test failed")
    finally:
        db.close()


# ── the schedule: each leader and brigadir at the start of THEIR shift ────────

def _to_min(hhmm: Optional[str]) -> Optional[int]:
    try:
        h, m = str(hhmm).split(":")
        return int(h) * 60 + int(m)
    except (TypeError, ValueError):
        return None


def starts(db: Session) -> tuple[dict, dict]:
    """({leader profile id → start minute}, {unit id → start minute}): the
    earliest shift start among each one's live cells — the cell's own clock,
    else its brigadir's shift default (`cell_hours`). A cell with neither
    (no unit, no shift) starts nobody's list."""
    from app.models import Cell, Manager
    from app.services import cell_hours

    defs = cell_hours.defaults(db)
    shift_of = {m.id: m.shift for m in db.query(Manager.id, Manager.shift).all()}
    lead: dict = {}
    unit: dict = {}
    for c in db.query(Cell.id, Cell.manager_id, Cell.leader_id, Cell.shift_start,
                      Cell.shift_end, Cell.archived_at).all():
        if c.archived_at is not None or not c.manager_id:
            continue
        a, _b, _src = cell_hours.resolve(c.shift_start, c.shift_end,
                                         shift_of.get(c.manager_id), defs)
        m = _to_min(a)
        if m is None:
            continue
        unit[c.manager_id] = min(unit.get(c.manager_id, m), m)
        if c.leader_id:
            lead[c.leader_id] = min(lead.get(c.leader_id, m), m)
    return lead, unit


def due_day(now: datetime, start_min: int) -> Optional[date]:
    """The shift day whose start at `start_min` fell within the last
    `GRACE_MIN` minutes of `now` (Tashkent), or None. Wraps midnight: a
    23:30 start is still due at 00:10, for the day it started."""
    now_min = now.hour * 60 + now.minute
    delta = (now_min - start_min) % 1440
    if delta >= GRACE_MIN:
        return None
    return (now - timedelta(minutes=delta)).date()


def _profile(db: Session, kind: str, target_id: int) -> Optional[str]:
    from app.identity import profile_key
    if kind == "unit":
        return profile_key("supervisor", target_id)
    from app.models import RoleProfile
    prof = db.get(RoleProfile, target_id)
    return profile_key(prof.role or "leader", prof.id) if prof is not None else None


def params_of(p: dict) -> dict:
    """The bell row's values: the counts and the cells, never the names (a list
    read days later must not pass for today's). An empty group is None, so its
    row drops."""
    c = p["count"]
    if p["kind"] == "guest":
        return {"floor": None if p["floor"] is None else len(p["floor"]), "red": c["red"] or None,
                "late": c["late"] or None, "soon": c["soon"] or None, "date": p["date"]}
    return {"n": c["red"] + c["late"] + c["soon"], "red": c["red"] or None,
            "late": c["late"] or None, "soon": c["soon"] or None, "date": p["date"],
            "cells": " · ".join(str(x["code"]) for x in p["cells"]) or None}


def notify(db: Session, kind: str, target_id: int, p: dict) -> set[int]:
    """One target's notice: the bell row and the DMs (`notify_profile`)."""
    from app.routers.staff import notify_profile
    from app.services import med_notice_rich as rich

    key = _profile(db, kind, target_id)
    if not key:
        return set()
    # The guest hears every day: a warning only when somebody is at work now.
    bad = p["floor"] if kind == "guest" else p["count"]["red"]
    return notify_profile(
        db, key, NKEY[kind], params_of(p), type="warning" if bad else "info",
        markup_fn=_markup, rich_fn=lambda lang: rich.body(p, lang),
        html_fn=lambda lang: rich.classic(p, lang), subject=("med_check", "today"))


def sweep(now: Optional[datetime] = None) -> dict:
    """Send every list whose shift has just started (see `due_day`). The board
    is read only when somebody is due and not yet sent."""
    from app.database import SessionLocal
    from app.models import MedNoticeSend

    now = now or datetime.now(TASHKENT)
    res = {"due": 0, "sent": 0, "quiet": 0}
    with SessionLocal() as db:
        lead, unit = starts(db)
        due = [(kind, tid, d)
               for kind, table in (("leader", lead), ("unit", unit))
               for tid, m in table.items()
               if (d := due_day(now, m)) is not None]
        if not due:
            return res
        days = {d for _, _, d in due}
        done = {(r.kind, r.target_id, r.day) for r in
                db.query(MedNoticeSend.kind, MedNoticeSend.target_id, MedNoticeSend.day)
                .filter(MedNoticeSend.day.in_(days)).all()}
        due = [x for x in due if x not in done]
        res["due"] = len(due)
        if not due:
            return res
        leaders, units = payloads(db)
        if leaders is None:
            return res              # no Verifix read yet: the next pass tries again
        for kind, tid, d in due:
            p = (leaders if kind == "leader" else units).get(tid)
            listed = sum(p["count"].values()) if p else 0
            try:
                db.add(MedNoticeSend(kind=kind, target_id=tid, day=d, listed=listed))
                db.commit()
            except IntegrityError:
                db.rollback()       # another worker claimed it
                continue
            if p is None:
                res["quiet"] += 1
                continue
            try:
                notify(db, kind, tid, p)
                db.commit()
                res["sent"] += 1
            except Exception:
                db.rollback()
                log.exception("med notice: %s %s failed", kind, tid)
    return res


def guest_sweep(now: Optional[datetime] = None) -> dict:
    """The guest's message, once a day from 09:00 (`due_day`'s grace after it),
    from `GUEST_FROM` on. Unlike a leader's list it goes on a calm day too: a
    daily message that stops arriving reads as a fault. An unread morning waits
    `GUEST_WAIT_MIN` for the attendance, then goes out saying so."""
    from app.database import SessionLocal
    from app.models import MedNoticeSend

    now = now or datetime.now(TASHKENT)
    res = {"due": 0, "sent": 0}
    d = due_day(now, GUEST_AT)
    if GUEST_FROM is None or d is None or d < GUEST_FROM:
        return res
    with SessionLocal() as db:
        done = {t for (t,) in db.query(MedNoticeSend.target_id)
                .filter(MedNoticeSend.kind == "guest", MedNoticeSend.day == d).all()}
        ids = [g.id for g in guests(db) if g.id not in done]
        res["due"] = len(ids)
        if not ids:
            return res
        p = guest_payload(db, now)
        if p is None:
            return res
        waited = now.hour * 60 + now.minute - GUEST_AT
        if p["floor"] is None and waited < GUEST_WAIT_MIN:
            return res
        for gid in ids:
            try:
                db.add(MedNoticeSend(kind="guest", target_id=gid, day=d, listed=len(p["floor"] or [])))
                db.commit()
            except IntegrityError:
                db.rollback()       # another worker claimed it
                continue
            try:
                notify(db, "guest", gid, p)
                db.commit()
                res["sent"] += 1
            except Exception:
                db.rollback()
                log.exception("med notice: guest %s failed", gid)
    return res


def _job() -> None:
    try:
        res = guest_sweep()
        if res["due"]:
            log.info("med notice: the guest's message — %s due, %s sent", res["due"], res["sent"])
    except Exception:
        log.exception("med notice: the guest's pass failed")
    try:
        res = sweep()
        if res["due"]:
            log.info("med notice: %s due, %s sent, %s with nobody due",
                     res["due"], res["sent"], res["quiet"])
    except Exception:
        log.exception("med notice: pass failed")


def register_jobs() -> None:
    """Every 5 minutes on the clock (:00, :05 …), so an 08:00 shift hears at
    08:00. Mirrored in passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler
        get_scheduler().add_job(_job, trigger=CronTrigger(minute="*/5", timezone=SCHEDULER_TZ),
                                id="med-check-notice", replace_existing=True)
        log.info("med notice: job registered (every 5 min)")
    except Exception:
        log.exception("med notice: could not register the job")
