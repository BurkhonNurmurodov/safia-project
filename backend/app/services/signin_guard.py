"""The browser sign-in's guard (2026-12-07, after the November–December
attack on the login). The operator's rulings, in his words where he gave them:

* **Wrong passwords are counted per DEVICE, never per login** — «The device,
  not a single username». No login is ever locked: every password is a
  generated 12-character one, so a lock on a NAME only lets a stranger shut its
  owner out.
* **At 5 wrong passwords from one device every admin gets ONE alert, and every
  later try EDITS that same message** — «Whenever the admin sees the message, it
  should include up-to-date information» — with Block / Unblock buttons on it.
* **At 15 the device is blocked by itself**, until an admin unblocks it.
* **A sign-in from a device the profile never used** sends its Telegram holders
  a notice with «Men emas» (not me): pressed, every sign-in of the profile ends,
  a new password is sent, the device is blocked and every admin is told.
* **«Forgot password» asks first**: the holders get «was it you?» (15 minutes).
  Yes → the new password; No → nothing changes and every admin is alerted with
  everything the device said about itself.

A DEVICE is the random id the page keeps in its own storage and sends as
``X-Device`` (``frontend/src/utils/deviceInfo.js``) — ``d:<id>``. A caller
sending none (a tab from before this, a script) is ``n:<hash of address +
browser>``. No page can read a MAC address; what is collected is the address,
its country (Cloudflare's, believed only from Cloudflare), the browser and
system, the Android model, the screen, time zone and languages.

Everything here FAILS OPEN: a guard that cannot reach its tables logs and lets
the sign-in decide by its password, exactly as before.
"""
from __future__ import annotations

import hashlib
import html
import json
import logging
import re
import threading
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import unquote
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError

log = logging.getLogger(__name__)

TZ = ZoneInfo("Asia/Tashkent")

ALERT_AT = 5           # wrong passwords from one device → every admin is told
BLOCK_AT = 15          # … → the device is blocked until an admin unblocks it
ASK_MINUTES = 15       # «was it you?» buttons live this long
RUN_RESET = timedelta(hours=24)   # a run of typos below ALERT_AT forgets itself
EDIT_DELAY = 2.0       # seconds an alert edit waits for further tries
EVENTS_KEPT = 8
MARKS_KEPT = 5

# The operator, 2026-12-11: Fozilova Dilafruz (head of AXO) was shut out of the
# browser login by the guard's «many attempts» — take it out «for her account
# only». A login whose profile is hers is never refused as a blocked device or
# by the address throttle, and its wrong passwords count on no device. Matched
# by NAME (her profile's role and id are not known to the code; she was a
# guest on 2026-11-13), every token of a set present in one of the profile's
# four spellings. Everything else about the guard (new-device notice,
# «forgot» asking first) is unchanged for her.
EXEMPT_NAMES = ({"fozilova", "dilafruz"},)


def exempt(db, cred) -> bool:
    """Is this credential's profile one the operator took out of the guard?
    False on any doubt (no credential, a unit profile, a failed read)."""
    if not cred or not getattr(cred, "profile_key", None):
        return False
    try:
        from app.models import RoleProfile
        from app.services.people import fold_name

        role, _, pid = cred.profile_key.partition(":")
        if role == "supervisor" or not pid.isdigit():
            return False
        p = db.get(RoleProfile, int(pid))
        if not p:
            return False
        names = (p.name, p.name_uz_cyrl, p.name_ru, p.name_en)
        for n in names:
            if not n:
                continue
            words = set(fold_name(n).split())
            if any(tokens <= words for tokens in EXEMPT_NAMES):
                return True
        return False
    except Exception as exc:  # noqa: BLE001
        log.warning("SIGNIN-GUARD exempt failed: %s", exc)
        return False


# Tests run the Telegram work inline and hand in a stand-in bot.
_sync = False
_bot_override = None


def _bot():
    if _bot_override is not None:
        return _bot_override
    from app.telegram_bot import bot
    return bot


def _session():
    from app import database
    return database.SessionLocal()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt):
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _clock(dt, seconds=True) -> str:
    dt = _aware(dt)
    if dt is None:
        return ""
    return dt.astimezone(TZ).strftime("%H:%M:%S" if seconds else "%H:%M")


def _when(dt) -> str:
    dt = _aware(dt)
    if dt is None:
        return ""
    loc = dt.astimezone(TZ)
    if loc.date() == datetime.now(TZ).date():
        return loc.strftime("%H:%M:%S")
    return loc.strftime("%d.%m %H:%M")


def _e(v) -> str:
    # Never inside an attribute, so quotes stay as typed («yo'q», not «yo&#x27;q»).
    return html.escape(str(v if v is not None else ""), quote=False)


# ── what a device says about itself ──────────────────────────────────────────

_ID_RE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


def _clip(v, n: int = 60) -> str:
    if v is None:
        return ""
    return re.sub(r"[\x00-\x1f]", " ", str(v)).strip()[:n]


def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return int(f) if f == int(f) else round(f, 2)


def parse_ua(ua: str, hints: Optional[dict] = None) -> tuple[str, str]:
    """(browser, system) in a few words, from the user agent and, where the
    page could read them, Chrome's client hints."""
    ua = ua or ""
    hints = hints or {}
    browser = ""
    m = re.search(r"SafiaIMS-Android/([\w.]+)", ua)
    if m:
        browser = f"Safia ilovasi {m.group(1)}"
    else:
        for pat, name in ((r"Edg[A-Z]?/(\d+)", "Edge"), (r"OPR/(\d+)", "Opera"),
                          (r"YaBrowser/(\d+)", "Yandex"), (r"SamsungBrowser/(\d+)", "Samsung Internet"),
                          (r"Firefox/(\d+)", "Firefox"), (r"FxiOS/(\d+)", "Firefox"),
                          (r"CriOS/(\d+)", "Chrome"), (r"Chrome/(\d+)", "Chrome"),
                          (r"Version/(\d+)[\d.]*.*Safari", "Safari")):
            m = re.search(pat, ua)
            if m:
                browser = f"{name} {m.group(1)}"
                break
        if not browser and hints.get("br"):
            browser = _clip(hints["br"], 40)
        if "; wv)" in ua and browser.startswith("Chrome"):
            browser = "Android WebView " + browser.split(" ", 1)[1]
        if not browser:
            browser = _clip(ua, 50) or "noma'lum"

    system = ""
    pv = str(hints.get("pv") or "")
    if (m := re.search(r"Android (\d+(?:\.\d+)?)", ua)):
        # Chrome's reduced user agent says «Android 10; K» on every phone;
        # only the client hint knows the real version.
        if pv:
            system = f"Android {pv.split('.')[0]}"
        elif "; K)" in ua:
            system = "Android"
        else:
            system = f"Android {m.group(1)}"
    elif (m := re.search(r"(?:iPhone|CPU) OS (\d+)_(\d+)", ua)):
        system = f"iOS {m.group(1)}.{m.group(2)}"
    elif "iPad" in ua:
        system = "iPadOS"
    elif "Windows NT 10.0" in ua:
        # The user agent says 10 on both; Chrome's platform version tells them
        # apart (13 and up is 11).
        try:
            system = "Windows 11" if int(pv.split(".")[0]) >= 13 else "Windows 10"
        except ValueError:
            system = "Windows 10/11"
    elif (m := re.search(r"Windows NT (\d+\.\d+)", ua)):
        system = f"Windows NT {m.group(1)}"
    elif "Mac OS X" in ua:
        system = "macOS"
    elif "CrOS" in ua:
        system = "ChromeOS"
    elif "Linux" in ua:
        system = "Linux"
    return browser, system


def _via_cloudflare(request) -> bool:
    from app.speed_limit import _addr, from_cloudflare
    peer = request.headers.get("x-real-ip") or (request.client.host if request.client else "")
    return from_cloudflare(_addr(peer))


def describe(request) -> dict:
    """The device a request comes from: ``key`` (what counts), ``nkey`` (the
    address + browser key, for a device first seen without an id) and
    ``info`` (what the alert shows)."""
    from app.speed_limit import client_ip
    ip = client_ip(request.scope)
    ua = (request.headers.get("user-agent") or "")[:300]
    raw = (request.headers.get("x-device") or "")[:3000]
    d: dict = {}
    if raw:
        try:
            got = json.loads(unquote(raw))
            if isinstance(got, dict):
                d = got
        except (ValueError, TypeError):
            d = {}
    did = d.get("id") if isinstance(d.get("id"), str) and _ID_RE.match(d.get("id") or "") else None
    nkey = "n:" + hashlib.sha256(f"{ip}|{ua}".encode()).hexdigest()[:24]
    hints = {"pv": _clip(d.get("pv"), 20), "br": _clip(d.get("br"), 40)}
    browser, system = parse_ua(ua, hints)
    country = ""
    try:
        if _via_cloudflare(request):
            country = _clip(request.headers.get("cf-ipcountry"), 4).upper()
    except Exception:  # noqa: BLE001 — a country is a nicety
        country = ""
    info = {
        "ip": ip, "country": country, "ua": ua,
        "browser": browser, "os": system, "model": _clip(d.get("model"), 40),
        "screen": _clip(d.get("scr"), 30), "tz": _clip(d.get("tz"), 40),
        "lang": _clip(d.get("lang"), 40), "plat": _clip(d.get("plat"), 30),
        "touch": _num(d.get("tp")), "mem": _num(d.get("mem")), "cores": _num(d.get("cores")),
        "id": did[:8] if did else "",
    }
    return {"key": ("d:" + did) if did else nkey, "nkey": nkey, "has_id": bool(did),
            "ip": ip, "info": info}


def summary(info: dict) -> str:
    """«Chrome 131 · Android 14 · SM-A546E» — the device in one line."""
    info = info or {}
    parts = [info.get("browser"), info.get("os"), info.get("model")]
    return " · ".join(p for p in parts if p) or _clip(info.get("ua"), 60) or "noma'lum qurilma"


def _ip_line(info: dict) -> str:
    ip = info.get("ip") or "?"
    return f"{ip} ({info['country']})" if info.get("country") else ip


# ── storage ──────────────────────────────────────────────────────────────────

def _device(db, dev: dict, *, make: bool = True):
    from app.models import SigninDevice
    row = db.query(SigninDevice).filter_by(key=dev["key"]).first()
    if row is not None or not make:
        return row
    try:
        with db.begin_nested():
            row = SigninDevice(key=dev["key"], info=dev["info"], fails=0, fails_total=0,
                               blocked=False, logins={}, events=[], marks=[])
            db.add(row)
            db.flush()
    except IntegrityError:
        row = db.query(SigninDevice).filter_by(key=dev["key"]).first()
    return row


def _see(row, dev: dict) -> None:
    row.info = dev["info"]
    row.last_seen = _now()
    row.updated_at = _now()


def _event(row, kind: str, login: Optional[str] = None, note: Optional[str] = None,
           ip: Optional[str] = None) -> None:
    ev = list(row.events or [])
    ev.append({"at": _now().isoformat(), "k": kind, "l": login or "", "n": note or "",
               "ip": ip or ""})
    row.events = ev[-EVENTS_KEPT:]
    row.updated_at = _now()


def _mark(row, kind: str, login: str) -> None:
    mk = list(row.marks or [])
    mk.append({"at": _now().isoformat(), "k": kind, "l": login or ""})
    row.marks = mk[-MARKS_KEPT:]


def _alert_live(row) -> bool:
    return bool((row.alert_msgs or {}).get("m"))


# ── the sign-in calls these ─────────────────────────────────────────────────

def is_blocked(dev: dict) -> bool:
    try:
        from app.models import SigninDevice
        with _session() as db:
            return bool(db.query(SigninDevice.blocked).filter_by(key=dev["key"]).scalar())
    except Exception:  # noqa: BLE001 — fail open
        log.exception("SIGNIN-GUARD is_blocked failed")
        return False


_FAIL_KINDS = {"fail", "unknown", "disabled"}


def on_failure(dev: dict, typed: str, kind: str = "fail") -> int:
    """A refused sign-in (wrong password, a name that does not exist, a
    disabled login). Returns the device's run of wrong passwords."""
    try:
        with _session() as db:
            row = _device(db, dev)
            now = _now()
            last = _aware(row.last_fail_at)
            # A few typos spread over days are not an attack: a run that never
            # reached the alert forgets itself after a quiet day.
            if (last and now - last > RUN_RESET and not row.blocked
                    and (row.fails or 0) < ALERT_AT):
                row.fails = 0
            # A run that DID alert but went quiet for a day starts a fresh
            # message next time — an edit to a message days up the chat is one
            # nobody sees.
            if last and now - last > RUN_RESET and not row.blocked and _alert_live(row):
                row.fails = 0
                row.alert_msgs = None
            _see(row, dev)
            row.fails = (row.fails or 0) + 1
            row.fails_total = (row.fails_total or 0) + 1
            row.last_fail_at = now
            logins = dict(row.logins or {})
            name = _clip(typed, 40) or "—"
            if name not in logins and len(logins) >= 30:
                name = "…"
            logins[name] = int(logins.get(name, 0)) + 1
            row.logins = logins
            _event(row, kind, name, ip=dev["ip"])
            # Only a device that sends its OWN id blocks by itself. One without
            # (`n:`) is an address + browser, and Chrome on Android sends the
            # same browser string from every phone: at the plant's one address
            # every tab opened before 7 Dec is that ONE key, so its people's
            # typos add up — blocking it would shut the plant out (CLAUDE.md,
            # «Never count, limit or block by caller ADDRESS alone»). The admins
            # are alerted and may block it by hand, warned on the alert.
            if row.fails >= BLOCK_AT and not row.blocked and row.key.startswith("d:"):
                row.blocked = True
                row.blocked_by = "auto"
                row.blocked_at = now
                _event(row, "auto_block")
                log.warning("SIGNIN-GUARD auto_block | device=%s | ip=%s | fails=%s",
                            dev["key"][:14], dev["ip"], row.fails)
            db.commit()
            run, live, rid = row.fails, _alert_live(row), row.id
        if live:
            _kick(rid, EDIT_DELAY)
        elif run >= ALERT_AT:
            _kick(rid, 0)
        return run
    except Exception:  # noqa: BLE001 — fail open
        log.exception("SIGNIN-GUARD on_failure failed")
        return 0


def on_blocked_try(dev: dict, typed: str, password_ok: bool, what: str = "login") -> None:
    """A blocked device tried again — recorded, and the alert brought up to
    date. ``password_ok`` tells the admins the device KNOWS that password."""
    try:
        with _session() as db:
            row = _device(db, dev)
            _see(row, dev)
            if what == "login" and not password_ok:
                row.fails_total = (row.fails_total or 0) + 1
                row.last_fail_at = _now()
                logins = dict(row.logins or {})
                name = _clip(typed, 40) or "—"
                logins[name] = int(logins.get(name, 0)) + 1
                row.logins = logins
            kind = "forgot_blocked" if what == "forgot" else "blocked_try"
            _event(row, kind, _clip(typed, 40),
                   note="parol TO'G'RI" if password_ok else "", ip=dev["ip"])
            db.commit()
            rid, live = row.id, _alert_live(row)
        _kick(rid, EDIT_DELAY if live else 0)
    except Exception:  # noqa: BLE001
        log.exception("SIGNIN-GUARD on_blocked_try failed")


def note(dev: dict, kind: str, typed: str) -> None:
    """Something worth listing on the device's alert that counts nothing
    (a «forgot password» asked)."""
    try:
        with _session() as db:
            row = _device(db, dev)
            _see(row, dev)
            _event(row, kind, _clip(typed, 40), ip=dev["ip"])
            db.commit()
            rid, live = row.id, _alert_live(row)
        if live:
            _kick(rid, EDIT_DELAY)
    except Exception:  # noqa: BLE001
        log.exception("SIGNIN-GUARD note failed")


def _known(db, profile_key: str, dev: dict) -> bool:
    from app.models import SigninKnownDevice
    keys = [dev["key"]]
    if dev.get("has_id"):
        # A device first seen from a tab that sent no id (before this
        # existed) is the same device once it does — same address and browser.
        keys.append(dev["nkey"])
    return db.query(SigninKnownDevice.id).filter(
        SigninKnownDevice.profile_key == profile_key,
        SigninKnownDevice.device_key.in_(keys)).first() is not None


def _remember(db, profile_key: str, dev: dict) -> None:
    """Note the device as the profile's own — and, for one that sends its id,
    its address + browser too, so a tab of the same browser still running a
    page from before the id existed is not news either (7 Dec: every tab
    open at the deploy was one)."""
    from app.models import SigninKnownDevice
    keys = [dev["key"]] + ([dev["nkey"]] if dev.get("has_id") else [])
    for key in keys:
        row = db.query(SigninKnownDevice).filter_by(profile_key=profile_key,
                                                    device_key=key).first()
        if row:
            row.last_at = _now()
            continue
        try:
            with db.begin_nested():
                db.add(SigninKnownDevice(profile_key=profile_key, device_key=key,
                                         last_at=_now()))
                db.flush()
        except IntegrityError:
            pass


def on_success(dev: dict, cred, identity: dict) -> Optional[int]:
    """A sign-in that opened. Clears a run of plain typos, brings a live alert
    up to date («then signed in as …»), and sends the «new device» notice
    when the profile never signed in from this device. Returns the notice's
    request id, if one was sent."""
    try:
        from app.models import SigninKnownDevice, SigninRequest
        with _session() as db:
            row = _device(db, dev)
            _see(row, dev)
            live = _alert_live(row)
            # A sign-in that opens clears a run of plain typos. A run that
            # alerted stays (an attacker signing in as themself between guesses
            # must not wipe it) — except on an `n:` key, which many people may
            # share: one of them signing in says those were typos.
            if ((row.fails or 0) < ALERT_AT and not live) or not row.key.startswith("d:"):
                row.fails = 0
            if live or (row.fails or 0) >= ALERT_AT:
                _event(row, "ok", cred.username, ip=dev["ip"])
            known = _known(db, cred.profile_key, dev)
            first = db.query(SigninKnownDevice.id).filter_by(
                profile_key=cred.profile_key).first() is None
            _remember(db, cred.profile_key, dev)
            req_id = None
            if not known and not first:
                req = SigninRequest(kind="newdev", profile_key=cred.profile_key,
                                    username=cred.username, device_key=dev["key"],
                                    info=dev["info"], state="pending")
                db.add(req)
                db.flush()
                req_id = req.id
            db.commit()
            rid = row.id
        if live:
            _kick(rid, EDIT_DELAY)
        if req_id:
            _later(_send_newdev, req_id)
        return req_id
    except Exception:  # noqa: BLE001
        log.exception("SIGNIN-GUARD on_success failed")
        return None


def touch(dev: dict, profile_key: str) -> None:
    """A live session reloaded: its device is the profile's, silently — so the
    first sign-in after this existed is not news about a device in use for
    months."""
    try:
        with _session() as db:
            _remember(db, profile_key, dev)
            db.commit()
    except Exception:  # noqa: BLE001
        log.exception("SIGNIN-GUARD touch failed")


# ── «forgot password»: ask first ────────────────────────────────────────────

def ask_reset(dev: dict, cred) -> str:
    """Ask the holders «was it you?». Returns "asked", or "pending" when the
    same login was asked less than ASK_MINUTES ago (one question at a time —
    anyone may type a name into «forgot», and every question is a DM)."""
    from app.models import SigninRequest
    with _session() as db:
        since = _now() - timedelta(minutes=ASK_MINUTES)
        open_ = db.query(SigninRequest.id).filter(
            SigninRequest.kind == "reset", SigninRequest.profile_key == cred.profile_key,
            SigninRequest.created_at >= since).first()
        if open_:
            return "pending"
        req = SigninRequest(kind="reset", profile_key=cred.profile_key, username=cred.username,
                            device_key=dev["key"], info=dev["info"], state="pending")
        db.add(req)
        db.commit()
        rid = req.id
    _later(_send_reset_question, rid)
    return "asked"


# ── texts the holders read ──────────────────────────────────────────────────

_T = {
    "reset_q": {
        "uz": ("🔐 <b>Parolni tiklash so'raldi</b>\n\nLogin: <code>{login}</code>\n"
               "Qurilma: {device}\nIP: {ip}\nVaqt: {time}\n\n"
               "Bu sizmisiz?\n«Ha» — yangi parol yuboriladi, boshqa barcha kirishlar yopiladi.\n"
               "«Yo'q» — parol o'zgarmaydi, adminlarga xabar beriladi.\n\n"
               "<i>Tugmalar {min} daqiqa ishlaydi.</i>"),
        "uz_cyrl": ("🔐 <b>Паролни тиклаш сўралди</b>\n\nЛогин: <code>{login}</code>\n"
                    "Қурилма: {device}\nIP: {ip}\nВақт: {time}\n\n"
                    "Бу сизмисиз?\n«Ҳа» — янги парол юборилади, бошқа барча киришлар ёпилади.\n"
                    "«Йўқ» — парол ўзгармайди, админларга хабар берилади.\n\n"
                    "<i>Тугмалар {min} дақиқа ишлайди.</i>"),
        "ru": ("🔐 <b>Запрошен сброс пароля</b>\n\nЛогин: <code>{login}</code>\n"
               "Устройство: {device}\nIP: {ip}\nВремя: {time}\n\n"
               "Это вы?\n«Да» — придёт новый пароль, все остальные входы завершатся.\n"
               "«Нет» — пароль не изменится, администраторы получат уведомление.\n\n"
               "<i>Кнопки действуют {min} минут.</i>"),
        "en": ("🔐 <b>A password reset was requested</b>\n\nUsername: <code>{login}</code>\n"
               "Device: {device}\nIP: {ip}\nTime: {time}\n\n"
               "Was it you?\n«Yes» — a new password is sent and every other sign-in ends.\n"
               "«No» — the password stays; the admins are told.\n\n"
               "<i>The buttons work for {min} minutes.</i>"),
    },
    "yes": {"uz": "✅ Ha, men", "uz_cyrl": "✅ Ҳа, мен", "ru": "✅ Да, это я", "en": "✅ Yes, it was me"},
    "no": {"uz": "🚫 Yo'q, men emas", "uz_cyrl": "🚫 Йўқ, мен эмас", "ru": "🚫 Нет, не я",
           "en": "🚫 No, not me"},
    "reset_yes": {
        "uz": "✅ <b>Tasdiqlandi.</b> Yangi parol alohida xabarda.",
        "uz_cyrl": "✅ <b>Тасдиқланди.</b> Янги парол алоҳида хабарда.",
        "ru": "✅ <b>Подтверждено.</b> Новый пароль — в отдельном сообщении.",
        "en": "✅ <b>Confirmed.</b> The new password is in a separate message.",
    },
    "reset_no": {
        "uz": "🚫 <b>Rad etildi.</b> Parol o'zgarmadi, adminlarga xabar berildi.",
        "uz_cyrl": "🚫 <b>Рад этилди.</b> Парол ўзгармади, админларга хабар берилди.",
        "ru": "🚫 <b>Отклонено.</b> Пароль не изменён, администраторы уведомлены.",
        "en": "🚫 <b>Declined.</b> The password is unchanged; the admins have been told.",
    },
    "expired": {
        "uz": "⌛ <b>Muddati o'tdi.</b> Parol o'zgarmadi.",
        "uz_cyrl": "⌛ <b>Муддати ўтди.</b> Парол ўзгармади.",
        "ru": "⌛ <b>Время вышло.</b> Пароль не изменён.",
        "en": "⌛ <b>Expired.</b> The password is unchanged.",
    },
    "newdev": {
        "uz": ("🔔 <b>Hisobingizga yangi qurilmadan kirildi</b>\n\nLogin: <code>{login}</code>\n"
               "Qurilma: {device}\nIP: {ip}\nVaqt: {time}\n\n"
               "Bu siz bo'lsangiz — hech narsa qilish shart emas.\n"
               "Siz bo'lmasangiz — «Men emas»ni bosing: barcha kirishlar yopiladi, sizga yangi "
               "parol yuboriladi va bu qurilma bloklanadi."),
        "uz_cyrl": ("🔔 <b>Ҳисобингизга янги қурилмадан кирилди</b>\n\nЛогин: <code>{login}</code>\n"
                    "Қурилма: {device}\nIP: {ip}\nВақт: {time}\n\n"
                    "Бу сиз бўлсангиз — ҳеч нарса қилиш шарт эмас.\n"
                    "Сиз бўлмасангиз — «Мен эмас»ни босинг: барча киришлар ёпилади, сизга янги "
                    "парол юборилади ва бу қурилма блокланади."),
        "ru": ("🔔 <b>Вход в ваш аккаунт с нового устройства</b>\n\nЛогин: <code>{login}</code>\n"
               "Устройство: {device}\nIP: {ip}\nВремя: {time}\n\n"
               "Если это вы — ничего делать не нужно.\n"
               "Если не вы — нажмите «Это не я»: все входы завершатся, придёт новый пароль, "
               "а устройство будет заблокировано."),
        "en": ("🔔 <b>Your account was signed in from a new device</b>\n\nUsername: <code>{login}</code>\n"
               "Device: {device}\nIP: {ip}\nTime: {time}\n\n"
               "If it was you, there is nothing to do.\n"
               "If it was not — press «Not me»: every sign-in ends, a new password is sent and "
               "this device is blocked."),
    },
    "notme": {"uz": "🚫 Men emas", "uz_cyrl": "🚫 Мен эмас", "ru": "🚫 Это не я", "en": "🚫 Not me"},
    "notme_done": {
        "uz": ("🚫 <b>«Men emas» bosildi.</b> Barcha kirishlar yopildi, qurilma bloklandi, "
               "yangi parol alohida xabarda. Adminlarga xabar berildi."),
        "uz_cyrl": ("🚫 <b>«Мен эмас» босилди.</b> Барча киришлар ёпилди, қурилма блокланди, "
                    "янги парол алоҳида хабарда. Админларга хабар берилди."),
        "ru": ("🚫 <b>Нажато «Это не я».</b> Все входы завершены, устройство заблокировано, "
               "новый пароль — в отдельном сообщении. Администраторы уведомлены."),
        "en": ("🚫 <b>«Not me» pressed.</b> Every sign-in has ended, the device is blocked and "
               "the new password is in a separate message. The admins have been told."),
    },
    "not_yours": {"uz": "Bu so'rov sizniki emas.", "uz_cyrl": "Бу сўров сизники эмас.",
                  "ru": "Это не ваш запрос.", "en": "This request is not yours."},
    "done_already": {"uz": "Bu so'rovga javob berilgan.", "uz_cyrl": "Бу сўровга жавоб берилган.",
                     "ru": "На этот запрос уже ответили.", "en": "This request was already answered."},
}


def _t(key: str, lang: str, **kw) -> str:
    row = _T[key]
    s = row.get(lang) or row["uz"]
    return s.format(**kw) if kw else s


def _lang(db, tid: int) -> str:
    from app.web_auth import _holder_lang
    try:
        return _holder_lang(db, tid)
    except Exception:  # noqa: BLE001
        return "uz"


def _kb(*rows):
    from telebot import types
    kb = types.InlineKeyboardMarkup()
    for row in rows:
        kb.row(*[types.InlineKeyboardButton(text, callback_data=data) for text, data in row])
    return kb


def _fmt(req) -> dict:
    info = req.info or {}
    return {"login": _e(req.username), "device": _e(summary(info)), "ip": _e(_ip_line(info)),
            "time": _e(_when(req.created_at) or _clock(_now()))}


def _send_reset_question(req_id: int) -> None:
    from app.identity import profile_holders
    from app.models import SigninRequest
    bot = _bot()
    with _session() as db:
        req = db.get(SigninRequest, req_id)
        if req is None:
            return
        out = []
        for tid in profile_holders(db, req.profile_key):
            lang = _lang(db, tid)
            text = _t("reset_q", lang, min=ASK_MINUTES, **_fmt(req))
            kb = _kb([(_t("yes", lang), f"fr:y:{req.id}"), (_t("no", lang), f"fr:n:{req.id}")])
            try:
                m = bot.send_message(tid, text, parse_mode="HTML", reply_markup=kb)
                out.append([tid, m.message_id])
            except Exception:  # noqa: BLE001
                log.warning("SIGNIN-GUARD reset question to %s failed", tid, exc_info=True)
        req.msgs = out
        db.commit()
    log.info("SIGNIN-GUARD reset_asked | req=%s | sent=%s", req_id, len(out))
    if not _sync:
        t = threading.Timer(ASK_MINUTES * 60 + 5, _expire, args=(req_id,))
        t.daemon = True
        t.start()


def _expire(req_id: int) -> None:
    from app.models import SigninRequest
    try:
        with _session() as db:
            req = db.get(SigninRequest, req_id)
            if req is None or req.state != "pending":
                return
            req.state = "expired"
            req.decided_at = _now()
            db.commit()
            _redraw(db, req, "expired")
    except Exception:  # noqa: BLE001
        log.exception("SIGNIN-GUARD expire failed")


def _redraw(db, req, key: str) -> None:
    """Replace the question in every holder's chat with its outcome."""
    bot = _bot()
    for tid, mid in (req.msgs or []):
        try:
            bot.edit_message_text(_t(key, _lang(db, tid)), chat_id=tid, message_id=mid,
                                  parse_mode="HTML", reply_markup=None)
        except Exception as e:  # noqa: BLE001
            if "not modified" not in str(e):
                log.warning("SIGNIN-GUARD redraw %s failed", req.id, exc_info=True)


def _send_newdev(req_id: int) -> None:
    from app.identity import profile_holders
    from app.models import SigninRequest
    bot = _bot()
    with _session() as db:
        req = db.get(SigninRequest, req_id)
        if req is None:
            return
        out = []
        for tid in profile_holders(db, req.profile_key):
            lang = _lang(db, tid)
            try:
                m = bot.send_message(tid, _t("newdev", lang, **_fmt(req)), parse_mode="HTML",
                                     reply_markup=_kb([(_t("notme", lang), f"nm:{req.id}")]))
                out.append([tid, m.message_id])
            except Exception:  # noqa: BLE001
                log.warning("SIGNIN-GUARD new-device notice to %s failed", tid, exc_info=True)
        req.msgs = out
        db.commit()
    log.info("SIGNIN-GUARD newdev_notice | req=%s | sent=%s", req_id, len(out))


# ── the buttons ─────────────────────────────────────────────────────────────

def _admin_ids(db) -> list[int]:
    from app.models import Admin
    return sorted({a.telegram_id for a in db.query(Admin) if a.telegram_id})


def _name_of(db, tid: int, profile_key: Optional[str] = None) -> str:
    """Who pressed: the profile's name for its holder, an admin's own
    profile's name, else the Telegram account's."""
    from app.models import Admin, RoleProfile, TelegramUser
    if profile_key:
        from app.identity import profile_display_name
        name = profile_display_name(db, profile_key)
        if name:
            return name
    a = db.query(Admin).filter_by(telegram_id=tid).first()
    if a and a.profile_id:
        p = db.query(RoleProfile).filter_by(id=a.profile_id).first()
        if p and p.name:
            return p.name
    u = db.query(TelegramUser).filter_by(telegram_id=tid).first()
    if u and getattr(u, "full_name", None):
        return u.full_name
    return str(tid)


def _new_password(db, cred, kind: str) -> None:
    """A fresh password for ``cred``, every sign-in of it ended, DM'd to its
    holders. Commits."""
    from app import web_auth
    pw = web_auth.generate_password()
    web_auth.set_password(cred, pw)
    cred.token_version = (cred.token_version or 1) + 1
    web_auth.clear_failures(db, cred)
    db.commit()
    web_auth.dm_credentials(db, cred.profile_key, cred.username, pw, kind=kind,
                            bot_=_bot_override)


def on_callback(tid: int, data: str) -> tuple[str, bool]:
    """A button under one of these messages was pressed. Returns the short
    answer Telegram shows the presser (text, as an alert?)."""
    parts = (data or "").split(":")
    try:
        if parts[0] == "sg" and len(parts) == 3:
            return _admin_press(tid, parts[1], int(parts[2]))
        if parts[0] == "fr" and len(parts) == 3:
            return _reset_press(tid, parts[1], int(parts[2]))
        if parts[0] == "nm" and len(parts) == 2:
            return _notme_press(tid, int(parts[1]))
    except ValueError:
        pass
    return "", False


def _admin_press(tid: int, act: str, dev_id: int) -> tuple[str, bool]:
    from app.models import SigninDevice
    with _session() as db:
        if tid not in _admin_ids(db):
            return "Faqat adminlar uchun.", True
        row = db.get(SigninDevice, dev_id)
        if row is None:
            return "Qurilma topilmadi.", True
        who = _name_of(db, tid)
        if act == "b":
            if row.blocked:
                return "Allaqachon bloklangan.", False
            row.blocked, row.blocked_by, row.blocked_at = True, who, _now()
            _event(row, "block", note=who)
            answer = "⛔ Bloklandi"
        elif act == "u":
            if not row.blocked:
                return "Bloklanmagan.", False
            row.blocked, row.unblocked_by, row.fails = False, who, 0
            _event(row, "unblock", note=who)
            answer = "✅ Blokdan chiqarildi"
        else:
            return "", False
        db.commit()
        log.warning("SIGNIN-GUARD admin_%s | device=%s | by=%s", act, row.key[:14], who)
    _kick(dev_id, 0)
    return answer, False


def _reset_press(tid: int, act: str, req_id: int) -> tuple[str, bool]:
    from app.identity import profile_holders
    from app.models import SigninRequest, WebCredential
    with _session() as db:
        lang = _lang(db, tid)
        req = db.get(SigninRequest, req_id)
        if req is None or req.kind != "reset":
            return "", False
        if tid not in profile_holders(db, req.profile_key):
            return _t("not_yours", lang), True
        if req.state != "pending":
            return _t("done_already", lang), True
        if _now() - _aware(req.created_at) > timedelta(minutes=ASK_MINUTES):
            req.state, req.decided_at = "expired", _now()
            db.commit()
            _redraw(db, req, "expired")
            return _t("expired", lang).replace("<b>", "").replace("</b>", ""), True
        req.decided_at, req.decided_by = _now(), tid
        if act == "y":
            req.state = "yes"
            db.commit()
            cred = db.query(WebCredential).filter_by(profile_key=req.profile_key).first()
            if cred is None or not cred.enabled:
                _redraw(db, req, "expired")
                return "", False
            _new_password(db, cred, "reset")
            _redraw(db, req, "reset_yes")
            log.info("SIGNIN-GUARD reset_yes | login=%s | by=%s", cred.username, tid)
            return "✅", False
        if act == "n":
            req.state = "no"
            db.commit()
            _redraw(db, req, "reset_no")
            dev_key, login, holder = req.device_key, req.username, _name_of(db, tid, req.profile_key)
        else:
            return "", False
    log.warning("SIGNIN-GUARD reset_no | login=%s | by=%s", login, tid)
    _flag_device(dev_key, "reset_no", login, holder, block=False)
    return "🚫", False


def _notme_press(tid: int, req_id: int) -> tuple[str, bool]:
    from app.identity import profile_holders
    from app.models import SigninRequest, WebCredential
    with _session() as db:
        lang = _lang(db, tid)
        req = db.get(SigninRequest, req_id)
        if req is None or req.kind != "newdev":
            return "", False
        if tid not in profile_holders(db, req.profile_key):
            return _t("not_yours", lang), True
        if req.state != "pending":
            return _t("done_already", lang), True
        req.state, req.decided_at, req.decided_by = "notme", _now(), tid
        db.commit()
        cred = db.query(WebCredential).filter_by(profile_key=req.profile_key).first()
        if cred is not None:
            _new_password(db, cred, "notme")
        _redraw(db, req, "notme_done")
        dev_key, login, holder = req.device_key, req.username, _name_of(db, tid, req.profile_key)
    log.warning("SIGNIN-GUARD notme | login=%s | by=%s", login, tid)
    _flag_device(dev_key, "notme", login, holder, block=True)
    return "🚫", False


def _flag_device(dev_key: Optional[str], kind: str, login: str, holder: str, *,
                 block: bool) -> None:
    """Put an owner's «not me» on the device's admin alert — sending the alert
    now if the device had none."""
    from app.models import SigninDevice
    if not dev_key:
        return
    with _session() as db:
        row = db.query(SigninDevice).filter_by(key=dev_key).first()
        if row is None:
            return
        _mark(row, kind, login)
        _event(row, kind, login, note=holder)
        if block and not row.blocked:
            row.blocked, row.blocked_by, row.blocked_at = True, f"«Men emas» — {holder}", _now()
        db.commit()
        rid = row.id
    _kick(rid, 0)


# ── the admins' alert ───────────────────────────────────────────────────────

_EVENT_UZ = {
    "fail": "noto'g'ri parol", "unknown": "bunday login yo'q", "disabled": "login o'chirilgan",
    "blocked_try": "bloklangan holda kirishga urindi", "ok": "kirdi",
    "auto_block": f"avtomatik bloklandi ({BLOCK_AT} ta xato)", "block": "bloklandi",
    "unblock": "blokdan chiqarildi", "forgot": "parolni tiklashni so'radi",
    "forgot_blocked": "bloklangan holda parol tiklashni so'radi",
    "notme": "egasi «Men emas» bosdi", "reset_no": "egasi parol tiklashni rad etdi",
}


def render_alert(row) -> tuple[str, object]:
    info = row.info or {}
    blocks: list[list[str]] = [["🚨 <b>Saytga kirish: shubhali qurilma</b>"]]

    owners = []
    for mk in (row.marks or []):
        try:
            at = _when(datetime.fromisoformat(mk["at"]))
        except (KeyError, ValueError):
            at = ""
        if mk.get("k") == "notme":
            owners.append(f"🚫 <code>{_e(mk.get('l'))}</code> egasi: «bu kirish men emasman» ({_e(at)})")
        elif mk.get("k") == "reset_no":
            owners.append(f"🚫 <code>{_e(mk.get('l'))}</code> egasi: «parolni tiklashni men "
                          f"so'ramadim» ({_e(at)})")
    blocks.append(owners)

    dev = [f"📱 {_e(summary(info))}", f"🌐 IP: {_e(_ip_line(info))}"]
    extra = []
    if info.get("screen"):
        extra.append(f"ekran {info['screen']}")
    if info.get("tz"):
        extra.append(info["tz"])
    if info.get("lang"):
        extra.append(f"til {info['lang']}")
    if extra:
        dev.append("🖥 " + _e(" · ".join(extra)))
    hw = []
    if info.get("plat"):
        hw.append(str(info["plat"]))
    if info.get("cores"):
        hw.append(f"{info['cores']} yadro")
    if info.get("mem"):
        hw.append(f"{info['mem']} GB")
    if info.get("touch"):
        hw.append("sensorli")
    if hw:
        dev.append("⚙️ " + _e(" · ".join(hw)))
    if row.key.startswith("d:"):
        dev.append(f"🔑 Qurilma ID: <code>{_e(row.key[2:10])}…</code>")
    else:
        dev.append("🔑 Qurilma ID yo'q (7-dekabrgacha ochilgan sahifa yoki skript) — shu IP va "
                   "brauzerdan kelgan hammasi bitta qurilma deb sanaladi. O'zi bloklanmaydi; "
                   "⚠️ qo'lda bloklash shu manzildagi eski sahifali hammani to'xtatadi")
    if info.get("ua"):
        dev.append(f"<i>{_e(info['ua'][:200])}</i>")
    blocks.append(dev)

    tries = []
    if row.fails_total:
        tries.append(f"❌ Noto'g'ri parol: <b>{row.fails_total}</b> marta"
                     + (f" · oxirgisi {_e(_when(row.last_fail_at))}" if row.last_fail_at else ""))
    logins = sorted((row.logins or {}).items(), key=lambda kv: -int(kv[1]))
    if logins:
        shown = ", ".join(f"<code>{_e(k)}</code> ×{int(v)}" for k, v in logins[:8])
        more = f" va yana {len(logins) - 8} ta" if len(logins) > 8 else ""
        tries.append(f"👤 Sinalgan loginlar: {shown}{more}")
    blocks.append(tries)

    evs = list(row.events or [])
    if evs:
        recent = ["<b>So'nggi harakatlar</b>"]
        for ev in evs[-EVENTS_KEPT:]:
            try:
                at = _when(datetime.fromisoformat(ev["at"]))
            except (KeyError, ValueError):
                at = ""
            bits = [at]
            if ev.get("l"):
                bits.append(f"<code>{_e(ev['l'])}</code>")
            what = _EVENT_UZ.get(ev.get("k"), ev.get("k") or "")
            if ev.get("n"):
                what += f" — {ev['n']}"
            bits.append(_e(what))
            if ev.get("ip") and ev.get("ip") != info.get("ip"):
                bits.append(_e(ev["ip"]))
            recent.append(" · ".join(b for b in bits if b))
        blocks.append(recent)

    if row.blocked and row.blocked_by == "auto":
        state = (f"Holat: ⛔ <b>Avtomatik bloklandi</b> ({BLOCK_AT} ta noto'g'ri parol) — "
                 "admin blokdan chiqarmaguncha")
    elif row.blocked:
        state = f"Holat: ⛔ <b>Bloklangan</b> — {_e(row.blocked_by)}"
    elif row.unblocked_by:
        state = (f"Holat: ✅ Blokdan chiqarildi — {_e(row.unblocked_by)}. Kuzatilmoqda: "
                 f"yana {BLOCK_AT} ta xatoda avtomatik bloklanadi")
    elif not row.key.startswith("d:"):
        state = "Holat: 👀 Kuzatilmoqda — ID'siz qurilma o'zi bloklanmaydi"
    else:
        state = f"Holat: 👀 Kuzatilmoqda — {BLOCK_AT} ta noto'g'ri parolda avtomatik bloklanadi"
    blocks.append([state, f"<i>Yangilandi: {_e(_clock(_now()))}</i>"])

    text = "\n\n".join("\n".join(b) for b in blocks if b)
    if len(text) > 4000:
        text = text[:3990] + "…"
    if row.blocked:
        kb = _kb([("✅ Blokdan chiqarish", f"sg:u:{row.id}")])
    else:
        kb = _kb([("⛔ Bloklash", f"sg:b:{row.id}")])
    return text, kb


_pending: dict[int, threading.Timer] = {}
_locks: dict[int, threading.Lock] = {}
_mu = threading.Lock()


def _later(fn, *args) -> None:
    if _sync:
        fn(*args)
        return

    def job():
        try:
            fn(*args)
        except Exception:  # noqa: BLE001
            log.exception("SIGNIN-GUARD %s failed", getattr(fn, "__name__", fn))
    threading.Thread(target=job, name="signin-guard", daemon=True).start()


def _kick(dev_id: int, delay: float) -> None:
    """Send or bring up to date the device's alert in every admin's chat —
    after ``delay`` seconds, so a burst of tries is ONE edit with all of them."""
    if _sync:
        _alert_job(dev_id)
        return
    with _mu:
        if dev_id in _pending:
            return
        t = threading.Timer(delay, _fire, args=(dev_id,))
        t.daemon = True
        _pending[dev_id] = t
    t.start()


def _fire(dev_id: int) -> None:
    with _mu:
        _pending.pop(dev_id, None)
    try:
        _alert_job(dev_id)
    except Exception:  # noqa: BLE001
        log.exception("SIGNIN-GUARD alert failed")


def _alert_job(dev_id: int) -> None:
    from app.models import SigninDevice
    with _mu:
        lock = _locks.setdefault(dev_id, threading.Lock())
    with lock:
        bot = _bot()
        with _session() as db:
            row = db.get(SigninDevice, dev_id)
            if row is None:
                return
            text, kb = render_alert(row)
            sent = (row.alert_msgs or {}).get("m") or []
            if not sent:
                out = []
                for chat in _admin_ids(db):
                    try:
                        m = bot.send_message(chat, text, parse_mode="HTML", reply_markup=kb,
                                             disable_web_page_preview=True)
                        out.append([chat, m.message_id])
                    except Exception:  # noqa: BLE001
                        log.warning("SIGNIN-GUARD alert to %s failed", chat, exc_info=True)
                row.alert_msgs = {"at": _now().isoformat(), "m": out}
                db.commit()
                log.warning("SIGNIN-GUARD alert_sent | device=%s | admins=%s",
                            row.key[:14], len(out))
                return
            for chat, mid in sent:
                try:
                    bot.edit_message_text(text, chat_id=chat, message_id=mid, parse_mode="HTML",
                                          reply_markup=kb, disable_web_page_preview=True)
                except Exception as e:  # noqa: BLE001
                    if "not modified" not in str(e):
                        log.warning("SIGNIN-GUARD alert edit in %s failed", chat, exc_info=True)
