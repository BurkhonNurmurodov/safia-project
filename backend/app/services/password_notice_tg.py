"""The 7 Dec 2026 password change told to everyone in Telegram, each in their
own language — the same words as the site's one-time notice
(`frontend/src/components/layout/PasswordNotice.jsx`, keys `pwnotice.*`).

The operator: «send them to everyone's telegrams in their current selected
language … First send me the Telegram notifications as a test. Don't forget to
format it before sending.»

1. `send_test` (a boot step, once — `FLAG` is claimed by inserting it): the four
   versions go to the operator alone (`REPORT_CHAT_BURKHON`), exactly as people
   will receive them, then ONE control message with the counts and three
   buttons: «Hammaga» (every account on the platform), «Faqat sayt logini
   borlarga» (the holders of a website login — the people the change touched),
   «Bekor qilish». Nothing reaches anybody else until the operator presses one.
2. The press (`on_callback`, «pn:» — the operator's alone) takes the recipient
   list THEN, stores it in the flag and sends each person the version in their
   own bot language (`web_auth._holder_lang` — the language the 15:00 password
   DMs used), ~20 a second, the control message edited with the progress and
   finally the result.
3. A worker swap mid-send: the flag carries the list and a cursor; the next
   worker resumes once the old one has stopped beating (`HEARTBEAT_STALE`).

⚠ TEMPORARY: remove this module, its two startup lines and its «pn» callback
once the flag reads «done» or «cancelled».
"""
from __future__ import annotations

import html
import json
import logging
import threading
import time
from datetime import datetime, timezone

from sqlalchemy.exc import IntegrityError

log = logging.getLogger(__name__)

FLAG = "password_notice_tg_2026_12_07"
LANGS = ("uz", "uz_cyrl", "ru", "en")
HEARTBEAT_STALE = 90        # seconds without progress before another worker resumes
RESUME_AFTER = 120          # how long a booting worker waits before checking
EDIT_EVERY = 3.0            # seconds between progress edits of the control message

_bot_override = None
_sync = False               # tests: send in the caller's thread


def _bot():
    if _bot_override is not None:
        return _bot_override
    from app.telegram_bot import bot
    return bot


def _operator() -> int:
    from app.startup import REPORT_CHAT_BURKHON
    return REPORT_CHAT_BURKHON


# ── the message — word for word the site's notice (translations.js pwnotice.*) ──

COPY = {
    "uz": {
        "title": "Parollar yangilandi",
        "subtitle": "7-dekabr, 15:00 · xavfsizlik uchun sayt va Android ilovadagi barcha kirishlar yopildi",
        "heroTitle": "Yangi parolingiz Telegram botda",
        "heroBody": "Loginingiz o'zgarmadi. Parolni qo'lda yozmang — xato ketishi mumkin. Bot yuborgan xabardan nusxa olib kiriting.",
        "heroNote": "Telegram ichidagi ilova o'zgarishsiz ishlaydi, undan chiqarilmaysiz. Telegram bot ulanmagan bo'lsa, yangi parolni administratordan so'rang.",
        "rulesTitle": "Endi parollar qanday ishlaydi",
        "r1t": "Parolni o'zingiz o'ylab topa olmaysiz",
        "r1": "Yangi parol kerak bo'lsa: [[s|Mening profilim]] → [[s|Yangi parol yaratish]]. Parol ekranda bir marta ko'rinadi va Telegram botga ham keladi.",
        "r2t": "Parol esdan chiqsa",
        "r2": "[[s|Parolni unutdingizmi?]] → loginingiz → [[s|Telegram'ga so'rov yuborish]]. 15 daqiqa ichida botda [[y|Ha, men]] tugmasini bossangiz, yangi parol keladi. So'rovni siz yubormagan bo'lsangiz — [[n|Yo'q, men emas]]: parol o'zgarmaydi, adminlarga xabar boradi.",
        "r3t": "Boshqa telefon yoki kompyuterdan kirilsa",
        "r3": "Bot darhol xabar beradi — o'zingiz kirgan bo'lsangiz, xavotir olmang. Kirgan odam siz bo'lmasangiz, [[n|Men emas]] tugmasini bosing: begona qurilma bloklanadi, hamma joyda akkaunt yopiladi va sizga yangi parol keladi.",
        "r4t": "Bloklanib qolish",
        "r4": "Bir qurilmadan parol ko'p marta noto'g'ri terilsa, u bloklanadi. Bunday holatda administratorga yozing.",
        "never": "Parolingizni hech kimga bermang. Administratorlar uni hech qachon so'ramaydi.",
    },
    "uz_cyrl": {
        "title": "Пароллар янгиланди",
        "subtitle": "7-декабрь, 15:00 · хавфсизлик учун сайт ва Android иловадаги барча киришлар ёпилди",
        "heroTitle": "Янги паролингиз Telegram ботда",
        "heroBody": "Логинингиз ўзгармади. Паролни қўлда ёзманг — хато кетиши мумкин. Бот юборган хабардан нусха олиб киритинг.",
        "heroNote": "Telegram ичидаги илова ўзгаришсиз ишлайди, ундан чиқарилмайсиз. Telegram бот уланмаган бўлса, янги паролни администратордан сўранг.",
        "rulesTitle": "Энди пароллар қандай ишлайди",
        "r1t": "Паролни ўзингиз ўйлаб топа олмайсиз",
        "r1": "Янги парол керак бўлса: [[s|Менинг профилим]] → [[s|Янги парол яратиш]]. Парол экранда бир марта кўринади ва Telegram ботга ҳам келади.",
        "r2t": "Парол эсдан чиқса",
        "r2": "[[s|Паролни унутдингизми?]] → логинингиз → [[s|Telegram'га сўров юбориш]]. 15 дақиқа ичида ботда [[y|Ҳа, мен]] тугмасини боссангиз, янги парол келади. Сўровни сиз юбормаган бўлсангиз — [[n|Йўқ, мен эмас]]: парол ўзгармайди, админларга хабар боради.",
        "r3t": "Бошқа телефон ёки компьютердан кирилса",
        "r3": "Бот дарҳол хабар беради — ўзингиз кирган бўлсангиз, хавотир олманг. Кирган одам сиз бўлмасангиз, [[n|Мен эмас]] тугмасини босинг: бегона қурилма блокланади, ҳамма жойда аккаунт ёпилади ва сизга янги парол келади.",
        "r4t": "Блокланиб қолиш",
        "r4": "Бир қурилмадан парол кўп марта нотўғри терилса, у блокланади. Бундай ҳолатда администраторга ёзинг.",
        "never": "Паролингизни ҳеч кимга берманг. Администраторлар уни ҳеч қачон сўрамайди.",
    },
    "ru": {
        "title": "Пароли обновлены",
        "subtitle": "7 декабря, 15:00 · для безопасности завершены все входы на сайте и в Android-приложении",
        "heroTitle": "Новый пароль — в Telegram-боте",
        "heroBody": "Логин остался прежним. Не набирайте пароль вручную, чтобы не ошибиться — просто скопируйте его из сообщения бота.",
        "heroNote": "Приложение внутри Telegram работает как обычно, из него выходить не придётся. Если Telegram не подключён, попросите новый пароль у администратора.",
        "rulesTitle": "Как теперь работают пароли",
        "r1t": "Придумать свой пароль больше нельзя",
        "r1": "Если нужен новый: [[s|Мой профиль]] → [[s|Создать новый пароль]]. Он появится на экране один раз и придёт в Telegram.",
        "r2t": "Если забыли пароль",
        "r2": "[[s|Забыли пароль?]] → логин → [[s|Отправить запрос в Telegram]]. В течение 15 минут нажмите в боте [[y|Да, это я]], и вам придёт новый пароль. Если запрос отправляли не вы — [[n|Нет, не я]]: пароль не поменяется, а администраторы получат сообщение.",
        "r3t": "Если вошли с нового телефона или компьютера",
        "r3": "Бот сразу напишет вам — если заходили вы сами, всё нормально. Если это были не вы, нажмите [[n|Это не я]]: чужое устройство заблокируется, на всех устройствах аккаунт закроется, а вам придёт новый пароль.",
        "r4t": "Блокировка",
        "r4": "Если много раз подряд ввести неправильный пароль с одного устройства, оно заблокируется. В этом случае напишите администратору.",
        "never": "Никому не говорите свой пароль. Администраторы никогда его не спрашивают.",
    },
    "en": {
        "title": "Passwords have been renewed",
        "subtitle": "7 December, 15:00 · for security, every sign-in on the website and the Android app was closed",
        "heroTitle": "Your new password is in the Telegram bot",
        "heroBody": "Your login stays the same. Don't type the password manually to avoid mistakes — just copy and paste it from the bot's message.",
        "heroNote": "The mini-app inside Telegram keeps working normally and didn't log you out. If your Telegram isn't connected, ask an administrator for your new password.",
        "rulesTitle": "How passwords work from now on",
        "r1t": "You can no longer set your own password",
        "r1": "If you need a new one: [[s|My profile]] → [[s|Generate new password]]. It shows on your screen once and is also sent to Telegram.",
        "r2t": "If you forget your password",
        "r2": "[[s|Forgot your password?]] → your login → [[s|Send a request to Telegram]]. Within 15 minutes, tap [[y|Yes, it was me]] in the bot to get a new password. If you didn't make the request, tap [[n|No, not me]] — your password won't change, and admins will be alerted.",
        "r3t": "If someone signs in from a new phone or computer",
        "r3": "The bot notifies you right away — if it was you, there's nothing to worry about. If it wasn't, tap [[n|Not me]]: the unknown device is blocked, every session closes and you receive a new password.",
        "r4t": "Device lock",
        "r4": "Entering the wrong password too many times from one device locks it. If that happens, contact an administrator.",
        "never": "Never share your password with anyone. Administrators will never ask for it.",
    },
}


def _inline(text: str) -> str:
    """The site's [[s|…]] key / [[y|…]] [[n|…]] bot button → «…» / «✅ …» / «🚫 …»
    (the bot's own buttons carry those marks), HTML-escaped."""
    import re
    out, last = [], 0
    for m in re.finditer(r"\[\[([syn])\|([^\]]+)\]\]", text):
        out.append(html.escape(text[last:m.start()], quote=False))
        mark = {"s": "", "y": "✅ ", "n": "🚫 "}[m.group(1)]
        out.append(f"«{mark}{html.escape(m.group(2), quote=False)}»")
        last = m.end()
    out.append(html.escape(text[last:], quote=False))
    return "".join(out)


def render(lang: str) -> str:
    c = COPY.get(lang) or COPY["uz"]
    e = lambda k: _inline(c[k])  # noqa: E731
    rules = "\n\n".join(f"<b>{n}. {e(f'r{n}t')}</b>\n{e(f'r{n}')}" for n in (1, 2, 3, 4))
    return (
        f"🔐 <b>{e('title')}</b>\n"
        f"<i>{e('subtitle')}</i>\n\n"
        f"📩 <b>{e('heroTitle')}</b>\n"
        f"{e('heroBody')}\n"
        f"{e('heroNote')}\n\n"
        f"🔑 <b>{e('rulesTitle')}</b>\n\n"
        f"{rules}\n\n"
        f"⚠️ <b>{e('never')}</b>"
    )


# ── who gets it ───────────────────────────────────────────────────────────────

def _lang_of(db, tid: int) -> str:
    from app.web_auth import _holder_lang
    try:
        lang = _holder_lang(db, tid)
    except Exception:  # noqa: BLE001
        lang = "uz"
    return lang if lang in LANGS else "uz"


def everyone(db) -> list[int]:
    """Every account on the platform: an approved profile, or an admin."""
    from app.models import Admin, TelegramUserRole
    ids = {r.telegram_id for r in db.query(TelegramUserRole.telegram_id)
           .filter(TelegramUserRole.status == "approved")}
    ids |= {a.telegram_id for a in db.query(Admin.telegram_id) if a.telegram_id}
    return sorted(i for i in ids if i)


def login_holders(db) -> list[int]:
    """The holders of a website login that can sign in — the people the 15:00
    change touched (the same set its DMs went to)."""
    from app import web_auth
    from app.identity import profile_holders
    from app.models import WebCredential
    from app.services.demo_world import LOGIN_USERNAME
    ids: set[int] = set()
    for cred in (db.query(WebCredential)
                 .filter(WebCredential.username != LOGIN_USERNAME,
                         WebCredential.enabled.is_(True))):
        try:
            if web_auth.session_identity(db, cred.profile_key):
                ids.update(profile_holders(db, cred.profile_key))
        except Exception:  # noqa: BLE001
            log.exception("PW-NOTICE holders of %s", cred.profile_key)
    return sorted(i for i in ids if i)


def _by_lang(db, ids: list[int]) -> dict[str, int]:
    out = {k: 0 for k in LANGS}
    for tid in ids:
        out[_lang_of(db, tid)] += 1
    return out


# ── the flag ──────────────────────────────────────────────────────────────────

def _read(db, lock: bool = False):
    from app.models import AppSetting
    q = db.query(AppSetting).filter_by(key=FLAG)
    if lock:
        q = q.with_for_update()
    row = q.first()
    return row, (json.loads(row.value) if row else None)


def _write(row, state: dict) -> None:
    row.value = json.dumps(state, ensure_ascii=False)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── 1. the test, to the operator ──────────────────────────────────────────────

def _control_text(n_all: int, n_web: int, langs: dict[str, int]) -> str:
    return (
        "🧪 <b>Sinov.</b> Yuqoridagi 4 ta xabar: lotin · кирилл · русский · English. "
        "Har kim faqat o'z tilidagisini oladi — bot tilida, 15:00 dagi parol xabari kabi.\n\n"
        f"• <b>Hammaga</b> — {n_all} ta Telegram akkaunt "
        f"(lotin {langs['uz']} · кирилл {langs['uz_cyrl']} · рус {langs['ru']} · en {langs['en']})\n"
        f"• <b>Faqat sayt logini borlarga</b> — {n_web} ta (parol o'zgarishi aynan ularga tegdi)\n\n"
        "Tugmani bosmaguningizcha hech kimga yuborilmaydi."
    )


def _control_kb(n_all: int, n_web: int):
    from telebot import types
    kb = types.InlineKeyboardMarkup()
    kb.row(types.InlineKeyboardButton(f"📤 Hammaga — {n_all}", callback_data="pn:all"))
    kb.row(types.InlineKeyboardButton(f"📤 Faqat sayt logini borlarga — {n_web}", callback_data="pn:web"))
    kb.row(types.InlineKeyboardButton("✖ Bekor qilish", callback_data="pn:no"))
    return kb


def send_test() -> None:
    """Boot step: once, the four versions and the control message to the
    operator. On a later boot it only looks after an interrupted send."""
    from app.config import settings
    from app.database import SessionLocal
    from app.models import AppSetting
    if not settings.is_production and _bot_override is None:
        return
    db = SessionLocal()
    try:
        row, state = _read(db)
        if row is not None:
            if state and state.get("state") == "sending":
                _resume_later()
            return
        try:
            db.add(AppSetting(key=FLAG, value=json.dumps({"state": "claimed", "at": _now()})))
            db.commit()
        except IntegrityError:
            db.rollback()
            return
        bot = _bot()
        chat = _operator()
        for lang in LANGS:
            bot.send_message(chat, render(lang), parse_mode="HTML", disable_web_page_preview=True)
            time.sleep(0.3)
        all_ids, web_ids = everyone(db), login_holders(db)
        m = bot.send_message(chat, _control_text(len(all_ids), len(web_ids), _by_lang(db, all_ids)),
                             parse_mode="HTML", reply_markup=_control_kb(len(all_ids), len(web_ids)))
        row, _ = _read(db)
        _write(row, {"state": "test", "at": _now(),
                     "control": [chat, getattr(m, "message_id", None)]})
        db.commit()
        log.warning("PW-NOTICE test sent to the operator | all=%s web=%s", len(all_ids), len(web_ids))
    except Exception:
        log.exception("PW-NOTICE test failed")
    finally:
        db.close()


# ── 2. the press ──────────────────────────────────────────────────────────────

def on_callback(tid: int, data: str) -> tuple[str, bool]:
    from app.database import SessionLocal
    if tid != _operator():
        return "Bu tugma faqat yuboruvchi uchun.", True
    what = (data or "").split(":", 1)[-1]
    if what not in ("all", "web", "no"):
        return "", False
    db = SessionLocal()
    try:
        row, state = _read(db, lock=True)
        if not state or state.get("state") != "test":
            db.rollback()
            s = (state or {}).get("state")
            return {"sending": "Allaqachon yuborilmoqda.", "done": "Allaqachon yuborilgan.",
                    "cancelled": "Bekor qilingan."}.get(s, "Bu xabar endi amal qilmaydi."), True
        if what == "no":
            state.update(state="cancelled", decided_at=_now())
            _write(row, state)
            db.commit()
            _edit(state, "✖ <b>Bekor qilindi.</b> Hech kimga yuborilmadi.")
            return "Bekor qilindi", False
        ids = everyone(db) if what == "all" else login_holders(db)
        state.update(state="sending", audience=what, decided_at=_now(), heartbeat=time.time(),
                     recipients=[[i, _lang_of(db, i)] for i in ids], cursor=0, sent=0, failed=[])
        _write(row, state)
        db.commit()
    finally:
        db.close()
    _edit(state, _progress_text(state))
    if _sync:
        _send_loop()
    else:
        threading.Thread(target=_send_loop, name="pw-notice", daemon=True).start()
    return "Yuborish boshlandi", False


# ── 3. the send ───────────────────────────────────────────────────────────────

_AUDIENCE = {"all": "hammaga", "web": "sayt logini borlarga"}


def _progress_text(state: dict) -> str:
    total = len(state.get("recipients") or [])
    return (f"⏳ <b>Yuborilmoqda</b> ({_AUDIENCE.get(state.get('audience'), '')}): "
            f"{state.get('cursor', 0)} / {total}")


def _done_text(state: dict) -> str:
    total = len(state.get("recipients") or [])
    failed = state.get("failed") or []
    text = (f"✅ <b>Yuborildi</b> ({_AUDIENCE.get(state.get('audience'), '')}): "
            f"{state.get('sent', 0)} / {total}")
    if failed:
        text += (f"\nYetib bormadi: {len(failed)} — botni bloklagan, /start bosmagan "
                 "yoki akkaunti o'chgan.")
    return text


def _edit(state: dict, text: str) -> None:
    chat, mid = (state.get("control") or [None, None])[:2]
    if not chat or not mid:
        return
    try:
        _bot().edit_message_text(text, chat, mid, parse_mode="HTML", reply_markup=None)
    except Exception:  # noqa: BLE001
        log.debug("PW-NOTICE could not edit the control message", exc_info=True)


def _retry_after(exc: Exception) -> int | None:
    if getattr(exc, "error_code", None) != 429:
        return None
    try:
        return int(exc.result_json["parameters"]["retry_after"])
    except Exception:  # noqa: BLE001
        return 5


def _send_one(bot, tid: int, text: str) -> str | None:
    """None when delivered, else the reason."""
    for _ in range(3):
        try:
            bot.send_message(tid, text, parse_mode="HTML", disable_web_page_preview=True)
            return None
        except Exception as exc:  # noqa: BLE001
            wait = _retry_after(exc)
            if wait is None:
                return str(getattr(exc, "description", None) or exc)[:120]
            time.sleep(wait + 1)
    return "flood"


def _save(db, state: dict) -> None:
    row, _ = _read(db)
    state["heartbeat"] = time.time()
    _write(row, state)
    db.commit()


def _send_loop() -> None:
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        _, state = _read(db)
        if not state or state.get("state") != "sending":
            return
        bot = _bot()
        texts = {lang: render(lang) for lang in LANGS}
        recipients = state.get("recipients") or []
        last_edit = 0.0
        i = int(state.get("cursor") or 0)
        while i < len(recipients):
            tid, lang = recipients[i]
            why = _send_one(bot, tid, texts.get(lang) or texts["uz"])
            if why is None:
                state["sent"] = int(state.get("sent") or 0) + 1
            else:
                state.setdefault("failed", []).append([tid, why])
            i += 1
            state["cursor"] = i
            if i % 20 == 0 or i == len(recipients):
                _save(db, state)
            if time.monotonic() - last_edit >= EDIT_EVERY:
                _edit(state, _progress_text(state))
                last_edit = time.monotonic()
            time.sleep(0.05)              # Telegram's 30-a-second limit, with room
        state.update(state="done", done_at=_now())
        _save(db, state)
        _edit(state, _done_text(state))
        log.warning("PW-NOTICE sent | audience=%s sent=%s failed=%s",
                    state.get("audience"), state.get("sent"), len(state.get("failed") or []))
    except Exception:
        log.exception("PW-NOTICE send crashed")
    finally:
        db.close()


def _resume_later() -> None:
    def _check():
        time.sleep(RESUME_AFTER)
        from app.database import SessionLocal
        db = SessionLocal()
        try:
            _, state = _read(db)
            stale = state and time.time() - float(state.get("heartbeat") or 0) > HEARTBEAT_STALE
        finally:
            db.close()
        if state and state.get("state") == "sending" and stale:
            log.warning("PW-NOTICE resuming at %s", state.get("cursor"))
            _send_loop()
    threading.Thread(target=_check, name="pw-notice-resume", daemon=True).start()
