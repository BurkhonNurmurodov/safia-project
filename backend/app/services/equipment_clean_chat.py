"""«Uskunalar tozaligi» in the bot's chat — the inline flow
(docs/equipment-clean.md «In the bot's chat», 2026-12-12).

The operator: «we need to make inline feature also just like leaders
monitoring». Concept: the chat is a DOOR to the camera, never a second place
to send from — a list of the person's machines, each button opening that
machine's camera on the page, and the AI's answer coming back as a message.

- **The list** (`/uskunalar`, «Ro'yxat» under a notice): the page's own answer
  (`equipment_clean_day.mine_items`), in the page's opening order. A machine
  that can be shot now is a `web_app` button; one being read or not open yet
  is a disabled button saying so; a finished one is only counted.
- **No photo is taken in the chat** (the operator, 2026-12-08: «No uploading.
  Just taking»), so there is no chat state: nothing waits for a next message,
  every screen is drawn from the day as it stands, and a button left in an old
  message opens the machine's live state.
- **Whose machines**: every profile the ACCOUNT is approved on — the chat has
  no active profile (`capabilities.account_profile_keys`' own rule). The page
  still answers for the profile the session is in.
- **The verdict** (`notify_verdict`, called once where a sending is judged):
  dirty / unclear always, with the AI's reason in the reader's language and a
  button back into that machine's camera; clean only as ONE message when the
  round's last machine of that person's shift is clean.
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from telebot import types

from app import test_world_bot, tg_buttons
from app.config import settings
from app.models import Admin, Equipment, EquipmentCheck
from app.services import equipment_clean_day as ecd
from app.translit import transliterate_text

PER_PAGE = 8                    # machine buttons on one screen
_LABEL = 60                     # Telegram cuts a longer button (tg_buttons._MAX)
# MyMachines.jsx's opening order: sent back or late, not sent, being read, not open
_RANK = {"dirty": 0, "unclear": 0, "late": 0, "todo": 1, "pending": 2, "wait": 3}
_MARK = {"dirty": "🔴", "unclear": "🟡", "late": "⏰", "todo": "📷", "pending": "⏳", "wait": "🕗"}
_OPEN = ("dirty", "unclear", "late", "todo")     # a tap opens the camera

_T = {
    "uz": {
        "head": "📷 Uskunalar tozaligi",
        "done": "Tayyor: {d} / {n}",
        "none": "Sizga uskuna biriktirilmagan.",
        "waiting": "{n} ta uskunangiz hali sozlanmagan — sozlangach shu yerda chiqadi.",
        "all_done": "Bugungi barcha raundlar topshirildi.",
        "refresh": "↻ Yangilash",
        "list": "Ro'yxat",
        "retake": "📷 Qayta suratga olish",
        "at": "{t} da",
        "shift": "{s}-sm",
    },
    "uz_cyrl": {
        "head": "📷 Ускуналар тозалиги",
        "done": "Тайёр: {d} / {n}",
        "none": "Сизга ускуна бириктирилмаган.",
        "waiting": "{n} та ускунангиз ҳали созланмаган — созлангач шу ерда чиқади.",
        "all_done": "Бугунги барча раундлар топширилди.",
        "refresh": "↻ Янгилаш",
        "list": "Рўйхат",
        "retake": "📷 Қайта суратга олиш",
        "at": "{t} да",
        "shift": "{s}-см",
    },
    "ru": {
        "head": "📷 Чистота оборудования",
        "done": "Готово: {d} / {n}",
        "none": "За вами не закреплено оборудование.",
        "waiting": "Ещё не настроено оборудования за вами: {n} — после настройки оно появится здесь.",
        "all_done": "Все раунды на сегодня сданы.",
        "refresh": "↻ Обновить",
        "list": "Список",
        "retake": "📷 Снять заново",
        "at": "в {t}",
        "shift": "{s} см.",
    },
    "en": {
        "head": "📷 Equipment cleanliness",
        "done": "Done: {d} / {n}",
        "none": "No equipment is assigned to you.",
        "waiting": "{n} of your machines are not set up yet — they appear here once they are.",
        "all_done": "Every round of today is sent.",
        "refresh": "↻ Refresh",
        "list": "List",
        "retake": "📷 Retake",
        "at": "at {t}",
        "shift": "shift {s}",
    },
}


def _t(lang: str, key: str) -> str:
    return _T.get(lang, _T["uz"]).get(key) or _T["uz"][key]


def slot_url(eid: int, shift: int, cam: bool = False) -> str:
    """The page on one slot — EquipmentClean.jsx reads `m`, `s` and `c`. The
    page opens the slot's camera by itself where nothing is to be read first
    (a round not sent yet); `cam` opens it on a sent-back slot too — the
    «retake» under a verdict, whose reader has the AI's reason in the chat."""
    return f"{settings.webapp_url.rstrip('/')}/equipment-clean?m={eid}&s={shift}" + ("&c=1" if cam else "")


def _cam(text: str, eid: int, shift: int, cam: bool = False) -> types.InlineKeyboardButton:
    return types.InlineKeyboardButton(text[:_LABEL], web_app=types.WebAppInfo(url=slot_url(eid, shift, cam)))


def _list_btn(lang: str) -> types.InlineKeyboardButton:
    # «new»: the list is sent under the notice, which stays as it was sent. The
    # data names no record, so it says which world sent it (test_world_bot.mark).
    return types.InlineKeyboardButton(_t(lang, "list"), callback_data=f"eq:new{test_world_bot.mark()}")


def account_vids(db, tid: int) -> set[str]:
    """The Verifix people behind an account: every profile it is approved on,
    and its admin profile."""
    from app.capabilities import account_profile_keys
    from app.identity import profile_key
    keys = set(account_profile_keys(db, tid))
    a = db.query(Admin).filter_by(telegram_id=tid).first()
    if a is not None and a.profile_id:
        keys.add(profile_key("admin", a.profile_id))
    return {v for v in (ecd.profile_vid(db, k) for k in keys) if v}


def _label(i: dict, lang: str, two_shifts: bool) -> str:
    """One machine's button: its state's mark, its name, then what tells it
    from its neighbours and where it stands — the name is what gives way."""
    tail = []
    if i.get("inv"):
        tail.append(str(i["inv"])[:14])
    if two_shifts:
        tail.append(_t(lang, "shift").format(s=i["shift"]))
    if i["status"] == "wait" and i.get("opens_at"):
        tail.append(_t(lang, "at").format(
            t=datetime.fromisoformat(i["opens_at"]).astimezone(ecd.TZ).strftime("%H:%M")))
    elif len(i.get("rounds") or []) > 1:
        tail.append(f"{i['round']}/{len(i['rounds'])}")
    mark = _MARK.get(i["status"], "📷")
    end = "".join(f" · {x}" for x in tail)
    name = transliterate_text(i["name"], lang) or ""
    room = _LABEL - len(mark) - 1 - len(end)
    if len(name) > room:
        name = name[:max(room - 1, 1)].rstrip() + "…"
    return f"{mark} {name}{end}"


def render(items: list[dict], lang: str, page: int = 0, waiting: int = 0):
    """The list as (text, keyboard) from the page's own items — no database.
    `waiting` counts the person's slots not set up yet (2026-12-16), said
    under the list so a machine missing from it is not a mystery."""
    later = _t(lang, "waiting").format(n=waiting) if waiting else ""
    if not items:
        return f"{_t(lang, 'head')}\n\n{later or _t(lang, 'none')}", None
    owed = sorted((i for i in items if i["round"] is not None),
                  key=lambda i: (_RANK.get(i["status"], 4), i.get("opens_at") or "",
                                 i["name"].lower(), i["shift"]))
    lines = [_t(lang, "head"), _t(lang, "done").format(d=len(items) - len(owed), n=len(items))]
    if not owed:
        lines.append(_t(lang, "all_done"))
    if later:
        lines.append(later)
    two = len({i["shift"] for i in items}) > 1
    pages = max(1, -(-len(owed) // PER_PAGE))
    page = min(max(int(page), 0), pages - 1)
    kb = types.InlineKeyboardMarkup(row_width=1)
    for i in owed[page * PER_PAGE:(page + 1) * PER_PAGE]:
        text = _label(i, lang, two)
        kb.add(_cam(text, i["id"], i["shift"]) if i["status"] in _OPEN else tg_buttons.disabled(text))
    world = test_world_bot.mark()
    if pages > 1:
        turn = lambda mark, to: (types.InlineKeyboardButton(mark, callback_data=f"eq:list:{to}{world}")  # noqa: E731
                                 if 0 <= to < pages else tg_buttons.disabled("·"))
        kb.row(turn("‹", page - 1), tg_buttons.disabled(f"{page + 1} / {pages}"), turn("›", page + 1))
    kb.add(types.InlineKeyboardButton(_t(lang, "refresh"), callback_data=f"eq:list:{page}{world}"))
    return "\n".join(lines), kb


def screen(db, tid: int, lang: str, page: int = 0):
    """The account's list today, as (text, keyboard)."""
    vids = account_vids(db, tid)
    return render(ecd.mine_items(db, vids), lang, page, len(ecd.waiting_items(db, vids)))


def reminder_kb(slots: list[tuple[str, int, int]], lang: str) -> types.InlineKeyboardMarkup:
    """Under a round reminder: a camera button per machine it names —
    (name, machine, shift) — then the list."""
    kb = types.InlineKeyboardMarkup(row_width=1)
    for name, eid, shift in slots[:PER_PAGE]:
        kb.add(_cam(f"📷 {transliterate_text(name, lang) or ''}", eid, shift))
    kb.add(_list_btn(lang))
    return kb


def verdict_kb(eid: int, shift: int, lang: str) -> types.InlineKeyboardMarkup:
    kb = types.InlineKeyboardMarkup(row_width=1)
    kb.add(_cam(_t(lang, "retake"), eid, shift, cam=True))
    kb.add(_list_btn(lang))
    return kb


def round_clean(items: list[dict], shift: int, day: str, rnd: int) -> int:
    """How many machines of one shift-day have round `rnd` behind them — 0
    while any of them still owes it."""
    mine = [i for i in items if i["shift"] == shift and i["day"] == day]
    ok = all(len(i["rounds"]) >= rnd and i["rounds"][rnd - 1] in ecd.ROUND_DONE for i in mine)
    return len(mine) if ok else 0


def notify_verdict(db, c: Optional[EquipmentCheck]) -> None:
    """Tell the sender what the AI said about sending `c` (see the module)."""
    from app.routers.staff import notify_profile
    if c is None or not c.author_key or c.status not in ("clean", *ecd.AGAIN):
        return
    e = db.get(Equipment, c.equipment_id)
    if e is None:
        return
    eid, shift, rnd = e.id, c.shift or 1, c.round_no or 1
    subject = ("equipment_clean", "1")
    if c.status in ecd.AGAIN:
        machine = " · ".join(x for x in (ecd.title(e), e.inv_code or "") if x)
        verdict = c.verdict or {}
        # a sending the AI could not read at all is said as that, as the page says it;
        # a photo of another machine than its setup photos, as that (2026-12-16)
        flags = verdict.get("flags") or []
        nkey = ("equipment_ai_failed" if "ai_failed" in flags
                else "equipment_other" if "other_machine" in flags else f"equipment_{c.status}")
        notify_profile(db, c.author_key, nkey,
                       {"machine": machine, "round": rnd, "n": ecd.PHOTOS,
                        "reasons": verdict.get("reasons") or {}},
                       type="warning", subject=subject,
                       markup_fn=lambda lang: verdict_kb(eid, shift, lang))
        return
    n = round_clean(ecd.mine_items(db, [ecd.profile_vid(db, c.author_key)]), shift, c.day.isoformat(), rnd)
    if n:
        notify_profile(db, c.author_key, "equipment_round_clean", {"round": rnd, "n": n, "shift": shift},
                       type="success", subject=subject,
                       markup_fn=lambda lang: types.InlineKeyboardMarkup().add(_list_btn(lang)))
