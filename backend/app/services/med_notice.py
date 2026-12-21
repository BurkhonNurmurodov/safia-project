"""«Tibbiy ko'rik» shift-start notices — who is due, per leader and per
brigadir (docs/med-check.md, «The shift-start notices»).

The operator's brief (2026-12-21): every day, at the start of the shift, each
leader gets the list of their cells' workers whose medical check is
approaching; each brigadir gets the same list summed across their cells.

What is built so far is the MESSAGE and its test: `leader_payload` /
`unit_payload` (read off `med_check.board`, so the message and the page judge a
worker by one rule), the renderer `med_notice_rich`, and `send_test_to` —
one real leader's and one real brigadir's message sent to ONE account (the
operator once at deploy, `/medtest` in the bot for an admin). NOBODY ELSE
receives anything: the shift-start schedule waits for the operator's word on
the message.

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
from typing import Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

log = logging.getLogger(__name__)

FLAG = "med_notice_test_dm_2026_12_21_v1"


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
    out: nobody is told «nothing»."""
    from app.services import med_check
    from app.services.people import Scope

    b = med_check.board(db, Scope(all_=True), can_mark=lambda c: False)
    if not b.get("ready"):
        return {}, {}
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

    body = rich.leader_body(p, lang) if p["kind"] == "leader" else rich.unit_body(p, lang)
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
    pl, pu = _richest(leaders), _richest(units)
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


def send_test() -> None:
    """Boot step (⚠ TEMPORARY, 2026-12-21): the test to the operator, ONCE —
    the flag is claimed before anything is sent, so a second worker of a
    blue-green swap sends nothing. Production only. Delete this function and
    its calls in BOTH entrypoints once the flag is set; `/medtest` stays."""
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
        out = send_test_to(chat, _get_lang(chat) or "uz")
        row = db.query(AppSetting).filter_by(key=FLAG).first()
        row.value = f"sent: {out}"[:250]
        db.commit()
        log.warning("MED-NOTICE test sent to the operator | %s", out)
    except Exception:
        db.rollback()
        log.exception("MED-NOTICE test failed")
    finally:
        db.close()
