"""«Mailing» — each person's own @safiacorp.uz mailbox inside the IMS
(docs/mailing.md, 2026-12-20; the protocol is ``services/mail_proto.py``).

What lives here: the mail server's settings (the «Pochta serveri» card), the
accounts (one per PROFILE, the password sealed), the guard that keeps the IMS
server's ONE address off the mail server's wrong-password block, and the
mailbox operations the page calls — folders, a folder's letters, one letter
with its thread, moving, flags, sending, «Javobingizni kutmoqda» and the
address suggestions.

**Nobody reads another person's mail.** Every operation takes the caller's own
profile key; there is no admin path to a mailbox, and an admin who opened the
app AS somebody else is refused (routers/mailing.py).
"""
from __future__ import annotations

import hashlib
import imaplib
import json
import logging
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from email import policy as _policy
from email.message import EmailMessage
from email.headerregistry import Address
from email.utils import formatdate, make_msgid
from html import escape
from html.parser import HTMLParser
from typing import Any, Callable, Optional

from sqlalchemy.orm import Session

from app.models import AppSetting, MailAccount, MailAuthFail, MailDone
from app.services import mail_proto as P
from app.services.mail_proto import MailError

log = logging.getLogger(__name__)

PAGE = "mailing"

# ── the server's settings (the «Pochta serveri» card) ────────────────────────

K_CONFIG = "mail_server"
K_LAST_PROBE = "mail_last_probe"

DEFAULTS = {
    "domain": "safiacorp.uz",
    "imap_host": "mail.safiacorp.uz", "imap_port": 993, "imap_security": "ssl",
    "smtp_host": "mail.safiacorp.uz", "smtp_port": 465, "smtp_security": "ssl",
    # Keep a copy of every letter sent from the IMS in the Sent folder. A
    # server that files SMTP mail there itself would show it twice — switch
    # this off on the card then.
    "save_sent": True,
    # SHA-256 fingerprints of certificates an admin trusts (mail_proto).
    "pins": [],
}
SECURITIES = ("ssl", "starttls")
_HOST = re.compile(r"^[A-Za-z0-9.-]{1,253}$")
_FP = re.compile(r"^[0-9a-f]{64}$")


def _get(db: Session, key: str) -> Optional[str]:
    row = db.query(AppSetting).filter_by(key=key).first()
    return row.value if row else None


def _put(db: Session, key: str, value: Optional[str]) -> None:
    row = db.query(AppSetting).filter_by(key=key).first()
    if value is None:
        if row is not None:
            db.delete(row)
        return
    if row is None:
        db.add(AppSetting(key=key, value=value))
    else:
        row.value = value


def config(db: Session) -> dict:
    cfg = dict(DEFAULTS)
    raw = _get(db, K_CONFIG)
    if raw:
        try:
            stored = json.loads(raw)
            if isinstance(stored, dict):
                cfg.update({k: v for k, v in stored.items() if k in DEFAULTS})
        except (TypeError, ValueError):
            pass
    cfg["pins"] = [p for p in (cfg.get("pins") or []) if isinstance(p, str) and _FP.match(p)]
    return cfg


def save_config(db: Session, patch: dict) -> dict:
    """Store the card's fields. Raises ValueError naming the bad field."""
    cfg = config(db)
    for k in ("imap_host", "smtp_host"):
        if k in patch and patch[k] is not None:
            v = str(patch[k]).strip().lower()
            if not _HOST.match(v):
                raise ValueError(f"bad_{k}")
            cfg[k] = v
    for k in ("imap_port", "smtp_port"):
        if k in patch and patch[k] is not None:
            v = int(patch[k])
            if not 1 <= v <= 65535:
                raise ValueError(f"bad_{k}")
            cfg[k] = v
    for k in ("imap_security", "smtp_security"):
        if k in patch and patch[k] is not None:
            if patch[k] not in SECURITIES:
                raise ValueError(f"bad_{k}")
            cfg[k] = patch[k]
    if patch.get("domain") is not None:
        v = str(patch["domain"]).strip().lower().lstrip("@")
        if not _HOST.match(v) or "." not in v:
            raise ValueError("bad_domain")
        cfg["domain"] = v
    if patch.get("save_sent") is not None:
        cfg["save_sent"] = bool(patch["save_sent"])
    _put(db, K_CONFIG, json.dumps(cfg))
    db.commit()
    P.POOL.reset()          # every pooled connection was made with the old settings
    return cfg


def last_probe(db: Session) -> Optional[dict]:
    raw = _get(db, K_LAST_PROBE)
    try:
        return json.loads(raw) if raw else None
    except (TypeError, ValueError):
        return None


def run_probe(db: Session) -> dict:
    res = P.probe(config(db))
    res["at"] = datetime.now(timezone.utc).isoformat()
    _put(db, K_LAST_PROBE, json.dumps(res))
    db.commit()
    return res


# The card's check, run BY ITSELF (2026-12-21). On production nobody had ever
# pressed «Tekshirish»: the IMAP port's certificate passes the public chain, so
# people connected and read, while the SMTP port's does not — and the first
# anyone learned of it was a letter refused at «Yuborish». So the check runs
# once when none was ever made, and again (at most every RECHECK_S) when a
# person's connection meets a certificate nobody trusts: the card then already
# shows that port's certificate and its «Shu sertifikatga ishonish», and the
# page warns BEFORE a letter is written (`send_ready`). Trusting stays an
# admin's act — nothing here pins anything.
RECHECK_S = 600
_CHECKING = threading.Lock()


def _probe_if(db: Session, older_than_s: Optional[float]) -> None:
    """Run the check when there is none, or (``older_than_s`` given) when the
    stored one is older than that. One at a time per process; a check already
    running is not waited for. Never raises — it only reports."""
    p = last_probe(db)
    if p:
        if older_than_s is None:
            return
        try:
            at = datetime.fromisoformat(p.get("at") or "")
            if (datetime.now(timezone.utc) - at).total_seconds() < older_than_s:
                return
        except (TypeError, ValueError):
            pass
    if not _CHECKING.acquire(blocking=False):
        return
    try:
        run_probe(db)
    except Exception:  # noqa: BLE001 — a check that fails must not fail the caller
        log.warning("mailing: the automatic server check failed", exc_info=True)
        db.rollback()
    finally:
        _CHECKING.release()


def ensure_checked(db: Session) -> None:
    """The first check, made by itself when nobody ever pressed «Tekshirish»."""
    _probe_if(db, None)


def recheck(db: Session) -> None:
    """A person's connection was refused for its certificate: check again so
    the card and `send_ready` say so (throttled to RECHECK_S)."""
    _probe_if(db, RECHECK_S)


def port_ok(db: Session, kind: str) -> Optional[bool]:
    """Whether the last check found ``kind`` ("imap" / "smtp") answering with
    a trusted certificate; None before any check."""
    p = last_probe(db)
    if not p:
        return None
    return bool((p.get(kind) or {}).get("ok"))


def trust(db: Session, sha256: str) -> dict:
    """Pin a certificate — only one the server presents RIGHT NOW (a fresh
    check), so a stale fingerprint on the card can never be trusted."""
    fp = (sha256 or "").replace(":", "").strip().lower()
    if not _FP.match(fp):
        raise ValueError("bad_fingerprint")
    probe = run_probe(db)
    seen = {((probe.get(k) or {}).get("cert") or {}).get("sha256") for k in ("imap", "smtp")}
    if fp not in seen:
        raise ValueError("not_presented")
    cfg = config(db)
    if fp not in cfg["pins"]:
        cfg["pins"] = (cfg["pins"] + [fp])[-6:]
        _put(db, K_CONFIG, json.dumps(cfg))
        db.commit()
    return run_probe(db)


def untrust(db: Session, sha256: str) -> dict:
    fp = (sha256 or "").replace(":", "").strip().lower()
    cfg = config(db)
    cfg["pins"] = [p for p in cfg["pins"] if p != fp]
    _put(db, K_CONFIG, json.dumps(cfg))
    db.commit()
    P.POOL.reset()
    return cfg


def stats(db: Session) -> dict:
    """How many mailboxes are connected — counts only, never whose."""
    rows = db.query(MailAccount.status).all()
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    return {
        "connected": sum(1 for (s,) in rows if s == "ok"),
        "needs_password": sum(1 for (s,) in rows if s != "ok"),
        "refused_24h": db.query(MailAuthFail).filter(MailAuthFail.at >= since).count(),
    }


# ── the guard: the IMS server's ONE address and the server's block ────────────
#
# The mail server stops answering an address after a few wrong passwords
# (2026-12-19: a person's own address was refused after theirs). Every mailbox
# reaches it from the IMS server, so the platform counts the refusals ITSELF,
# per person and across everybody, and stops before the server would.

PER_PROFILE_FAILS, PER_PROFILE_WINDOW = 3, timedelta(minutes=15)
PLATFORM_FAILS, PLATFORM_WINDOW = 4, timedelta(minutes=10)


def _wait_left(rows: list[datetime], limit: int, window: timedelta, now: datetime) -> int:
    recent = sorted(r for r in rows if r >= now - window)
    if len(recent) < limit:
        return 0
    oldest_counting = recent[-limit]
    return max(1, int((oldest_counting + window - now).total_seconds()))


def guard(db: Session, pk: str) -> None:
    now = datetime.now(timezone.utc)
    since = now - max(PER_PROFILE_WINDOW, PLATFORM_WINDOW)
    rows = db.query(MailAuthFail.profile_key, MailAuthFail.at).filter(MailAuthFail.at >= since).all()
    mine = _wait_left([a for (k, a) in rows if k == pk], PER_PROFILE_FAILS, PER_PROFILE_WINDOW, now)
    if mine:
        raise MailError("too_many", str(mine))
    every = _wait_left([a for (_k, a) in rows], PLATFORM_FAILS, PLATFORM_WINDOW, now)
    if every:
        raise MailError("platform_wait", str(every))


def _record_fail(db: Session, pk: str) -> None:
    db.add(MailAuthFail(profile_key=pk))
    db.query(MailAuthFail).filter(MailAuthFail.at < datetime.now(timezone.utc) - timedelta(days=7)).delete()


# ── accounts ─────────────────────────────────────────────────────────────────

_EMAIL = re.compile(r"^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


def account(db: Session, pk: str) -> Optional[MailAccount]:
    return db.query(MailAccount).filter_by(profile_key=pk).first()


def view(acc: Optional[MailAccount]) -> Optional[dict]:
    if acc is None:
        return None
    return {"email": acc.email, "status": acc.status, "name": acc.display_name,
            "connected_at": acc.connected_at.isoformat() if acc.connected_at else None,
            "failed_at": acc.failed_at.isoformat() if acc.failed_at else None}


def connect(db: Session, pk: str, email: str, password: str, *, name: Optional[str], role: Optional[str]) -> MailAccount:
    from app.web_auth import seal_password

    cfg = config(db)
    email = (email or "").strip().lower()
    if not _EMAIL.match(email):
        raise MailError("bad_email")
    if not email.endswith("@" + cfg["domain"]):
        raise MailError("wrong_domain", cfg["domain"])
    if not password:
        raise MailError("auth_failed")
    guard(db, pk)
    try:
        conn = P.imap_login(cfg, email, password)
    except MailError as exc:
        if exc.code == "auth_failed":
            _record_fail(db, pk)
            db.commit()
        elif exc.code == "cert_untrusted":
            recheck(db)
        raise
    P._close(conn)
    acc = account(db, pk) or MailAccount(profile_key=pk)
    now = datetime.now(timezone.utc)
    acc.email = email
    acc.password_sealed = seal_password(password)
    acc.status = "ok"
    acc.display_name = (name or "").strip()[:200] or None
    acc.role = role
    acc.last_error = None
    acc.connected_at = now
    acc.last_ok_at = now
    acc.failed_at = None
    db.add(acc)
    db.commit()
    P.POOL.drop(pk)
    _FOLDERS.pop(pk, None)
    _PEOPLE.pop(pk, None)
    return acc


def disconnect(db: Session, pk: str) -> None:
    db.query(MailAccount).filter_by(profile_key=pk).delete()
    db.query(MailDone).filter_by(profile_key=pk).delete()
    db.commit()
    P.POOL.drop(pk)
    _FOLDERS.pop(pk, None)
    _PEOPLE.pop(pk, None)


def _creds(acc: MailAccount) -> tuple[str, str]:
    from app.web_auth import open_password
    pw = open_password(acc.password_sealed) if acc.password_sealed else None
    if not pw:
        raise MailError("reconnect")
    return acc.email, pw


def with_imap(db: Session, acc: Optional[MailAccount], fn: Callable[[Any], Any]):
    """Run ``fn(conn)`` on the profile's logged-in IMAP connection. A refused
    password turns the account to ``auth_failed`` at once and the platform
    stops trying it (``reconnect``) — never a second wrong try from here."""
    if acc is None:
        raise MailError("not_connected")
    if acc.status != "ok":
        raise MailError("reconnect")
    cfg = config(db)
    email, pw = _creds(acc)
    sig = hashlib.sha256((acc.password_sealed or "").encode() + json.dumps(cfg, sort_keys=True).encode()).hexdigest()

    def opener():
        return P.imap_login(cfg, email, pw)

    for attempt in (1, 2):
        try:
            with P.POOL.use(acc.profile_key, sig, opener) as conn:
                out = fn(conn)
            acc.last_ok_at = datetime.now(timezone.utc)
            db.commit()
            return out
        except MailError as exc:
            if exc.code == "auth_failed":
                acc.status = "auth_failed"
                acc.failed_at = datetime.now(timezone.utc)
                acc.last_error = (exc.message or "")[:300]
                _record_fail(db, acc.profile_key)
                db.commit()
                P.POOL.drop(acc.profile_key)
                raise MailError("reconnect")
            if exc.code == "cert_untrusted":
                recheck(db)
            raise
        except (imaplib.IMAP4.abort, OSError) as exc:
            if attempt == 2:
                raise MailError("unreachable", P._s(exc))
            continue                      # a pooled connection that died: once more, fresh
        except imaplib.IMAP4.error as exc:
            raise MailError("server", P._s(exc))


# ── folders ──────────────────────────────────────────────────────────────────

ROLE_NAMES = {
    "sent": ("sent", "sent items", "sent messages", "sent mail", "отправленные", "yuborilgan", "yuborilganlar"),
    "drafts": ("drafts", "draft", "черновики", "qoralamalar"),
    "trash": ("trash", "deleted", "deleted items", "deleted messages", "корзина", "удаленные", "удалённые", "savat"),
    "junk": ("junk", "spam", "junk e-mail", "junk mail", "спам"),
    "archive": ("archive", "archives", "архив", "arxiv"),
}
ROLE_FLAGS = {"\\sent": "sent", "\\drafts": "drafts", "\\trash": "trash", "\\junk": "junk", "\\archive": "archive"}
ROLE_ORDER = ("inbox", "sent", "drafts", "archive", "junk", "trash")
FOLDERS_TTL_S = 300

_FOLDERS: dict[str, tuple[float, list[dict]]] = {}
_PEOPLE: dict[str, tuple[float, list[dict]]] = {}


def _role(f: dict) -> Optional[str]:
    if f["name"].upper() == "INBOX":
        return "inbox"
    for flag, role in ROLE_FLAGS.items():
        if flag in f["flags"]:
            return role
    last = f["label"].split(f["delim"])[-1] if f["delim"] else f["label"]
    low = last.strip().lower()
    for role, names in ROLE_NAMES.items():
        if low in names:
            return role
    return None


def list_folders(conn) -> list[dict]:
    typ, data = conn.list('""', '"*"')
    if typ != "OK":
        raise MailError("server", "LIST")
    raw = [f for f in P.parse_list(data) if "\\noselect" not in f["flags"] and "\\nonexistent" not in f["flags"]]
    taken: set[str] = set()
    out = []
    for f in raw:
        role = _role(f)
        if role in taken:
            role = None                    # a second «Sent» is just a folder
        if role:
            taken.add(role)
        label = f["label"]
        if f["delim"] and label.upper().startswith("INBOX" + f["delim"]):
            label = label[len("INBOX") + len(f["delim"]):]
        out.append({"name": f["name"], "label": label.replace(f["delim"], " / ") if f["delim"] else label,
                    "role": role, "unread": 0, "total": 0, "delim": f["delim"]})
    for f in out:
        try:
            typ, data = conn.status(P.q(f["name"]), "(MESSAGES UNSEEN)")
            if typ == "OK" and data:
                s = P._s(data[0])
                m1 = re.search(r"MESSAGES\s+(\d+)", s)
                m2 = re.search(r"UNSEEN\s+(\d+)", s)
                f["total"] = int(m1.group(1)) if m1 else 0
                f["unread"] = int(m2.group(1)) if m2 else 0
        except imaplib.IMAP4.error:
            pass
    out.sort(key=lambda f: (ROLE_ORDER.index(f["role"]) if f["role"] in ROLE_ORDER else 99, f["label"].lower()))
    return out


def folders(db: Session, acc: MailAccount, fresh: bool = False) -> list[dict]:
    hit = _FOLDERS.get(acc.profile_key)
    if hit and not fresh and time.monotonic() - hit[0] < FOLDERS_TTL_S:
        return hit[1]
    out = with_imap(db, acc, list_folders)
    _FOLDERS[acc.profile_key] = (time.monotonic(), out)
    return out


def _by_role(db: Session, acc: MailAccount, role: str) -> Optional[str]:
    for f in folders(db, acc):
        if f["role"] == role:
            return f["name"]
    return None


def _known(db: Session, acc: MailAccount, name: str) -> str:
    """A folder name from the page, accepted only if the mailbox has it."""
    for f in folders(db, acc):
        if f["name"] == name:
            return name
    for f in folders(db, acc, fresh=True):
        if f["name"] == name:
            return name
    raise MailError("not_found", "folder")


def _select(conn, name: str, readonly: bool = True) -> int:
    typ, data = conn.select(P.q(name), readonly=readonly)
    if typ != "OK":
        raise MailError("not_found", "folder")
    return P.as_int(data[0] if data else 0)


def _search(conn, *criteria: str) -> list[int]:
    typ, data = conn.uid("SEARCH", *criteria)
    if typ != "OK":
        raise MailError("server", "SEARCH")
    out: list[int] = []
    for chunk in data or ():
        if isinstance(chunk, (bytes, bytearray)):
            out += [int(x) for x in chunk.split() if x.isdigit()]
    return out


def _search_text(conn, text: str, extra: tuple = ()) -> list[int]:
    raw = text.encode("utf-8")
    try:
        conn.literal = raw
        return _search(conn, "CHARSET", "UTF-8", *extra, "TEXT")
    except (imaplib.IMAP4.error, MailError):
        if not text.isascii():
            raise MailError("server", "search")
        safe = text.replace("\\", "").replace('"', "")
        return _search(conn, *extra, "TEXT", f'"{safe}"')


def _uidset(uids) -> str:
    return ",".join(str(int(u)) for u in uids)


_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def _imap_date(d) -> str:
    return f"{d.day}-{_MONTHS[d.month - 1]}-{d.year}"


# ── a folder's letters ───────────────────────────────────────────────────────

HEADER_FIELDS = ("FROM TO CC REPLY-TO SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES LIST-ID "
                 "AUTO-SUBMITTED PRECEDENCE X-AUTO-RESPONSE-SUPPRESS")
PAGE_SIZE = 40
PREVIEW_BYTES = 900


def _summaries(conn, folder: str, uids: list[int], me: str) -> list[dict]:
    if not uids:
        return []
    typ, data = conn.uid("FETCH", _uidset(uids),
                         f"(UID FLAGS INTERNALDATE RFC822.SIZE BODYSTRUCTURE BODY.PEEK[HEADER.FIELDS ({HEADER_FIELDS})])")
    if typ != "OK":
        raise MailError("server", "FETCH")
    items: dict[int, dict] = {}
    want: dict[str, list[int]] = {}
    for d in P.fetch_items(data):
        uid = P.as_int(d.get("UID"), 0)
        if not uid:
            continue
        h = P.parse_headers(P.section(d, "BODY[HEADER"), P.internal_date(d.get("INTERNALDATE")))
        parts = P.walk_structure(d.get("BODYSTRUCTURE"))
        plain, htmlp = P.text_parts(parts)
        tp = plain or htmlp
        flags = P.flags_of(d)
        frm = h["from"] or {}
        items[uid] = {
            "uid": uid, "folder": folder,
            "seen": "\\Seen" in flags, "answered": "\\Answered" in flags, "flagged": "\\Flagged" in flags,
            "draft": "\\Draft" in flags,
            "from": h["from"], "to": h["to"], "cc": h["cc"], "subject": h["subject"], "date": h["date"],
            "message_id": h["message_id"], "size": P.as_int(d.get("RFC822.SIZE")),
            "has_files": any(P.is_attachment(p) for p in parts),
            "mine": (frm.get("email") or "") == me,
            "auto": P.is_automatic(h),
            "preview": "",
            "_tp": tp,
        }
        if tp:
            want.setdefault(tp["part"], []).append(uid)
    for part, us in want.items():
        try:
            typ, data = conn.uid("FETCH", _uidset(us), f"(UID BODY.PEEK[{part}]<0.{PREVIEW_BYTES}>)")
        except imaplib.IMAP4.error:
            continue
        if typ != "OK":
            continue
        for d in P.fetch_items(data):
            uid = P.as_int(d.get("UID"), 0)
            it = items.get(uid)
            if not it:
                continue
            tp = it["_tp"]
            raw = P.section(d, f"BODY[{part}]") or b""
            text = P.to_text(P.undo_transfer(raw, tp["encoding"]), tp["params"].get("charset"))
            if tp["subtype"] == "html":
                text = P.html_to_text(text)
            it["preview"] = P.preview_of(text)
    out = []
    for uid in uids:
        it = items.get(uid)
        if it:
            it.pop("_tp", None)
            out.append(it)
    return out


def list_messages(db: Session, acc: MailAccount, folder: str, *, show: str = "all",
                  text: Optional[str] = None, before: Optional[int] = None) -> dict:
    folder = _known(db, acc, folder)
    me = acc.email

    def run(conn):
        total = _select(conn, folder, readonly=True)
        crit: list[str] = []
        if show == "unread":
            crit.append("UNSEEN")
        elif show == "files":
            crit += ["HEADER", "Content-Type", '"multipart/mixed"']
        if before:
            crit += ["UID", f"1:{max(1, int(before) - 1)}"]
        crit.append("NOT DELETED")
        if text and text.strip():
            uids = _search_text(conn, text.strip()[:200], tuple(crit))
        else:
            uids = _search(conn, *crit)
        uids = sorted(set(u for u in uids if not before or u < before), reverse=True)
        page = uids[:PAGE_SIZE]
        items = _summaries(conn, folder, page, me)
        return {"items": items, "more": len(uids) > PAGE_SIZE,
                "next_before": page[-1] if len(uids) > PAGE_SIZE and page else None,
                "matched": len(uids), "total": total}

    return with_imap(db, acc, run)


# ── one letter ───────────────────────────────────────────────────────────────

TEXT_CAP = 2_000_000
INLINE_CAP, INLINE_TOTAL = 1_500_000, 4_000_000

_BLOCKS = re.compile(r"(?is)<(script|iframe|object|applet|noscript|frameset)\b.*?</\1\s*>")
_VOIDS = re.compile(r"(?is)<\s*/?\s*(script|iframe|object|applet|embed|meta|link|base|form|frame|frameset|input|button|textarea|select)\b[^>]*>")
_TAG = re.compile(r"""(?is)<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>""")
_ON_ATTR = re.compile(r"""(?is)\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)""")
_JS_URL = re.compile(r"(?i)(href|src|action|xlink:href)\s*=\s*([\"']?)\s*(javascript|vbscript|data:text/html)[^\"'\s>]*")


def clean_html(h: str, inline: dict[str, str]) -> str:
    """Defence in depth only: the page draws a letter in a sandboxed frame
    that runs no script at all. Scripts, frames, forms and event handlers go;
    ``cid:`` pictures become the data URIs ``inline`` holds."""
    h = _BLOCKS.sub("", h or "")
    h = _VOIDS.sub("", h)
    # inside tags only: «online = 5» in a letter's own words is not a handler
    h = _TAG.sub(lambda m: _ON_ATTR.sub("", m.group(0)), h)
    h = _JS_URL.sub(lambda m: f'{m.group(1)}={m.group(2)}#', h)
    if inline:
        def cid(m):
            return inline.get(m.group(1).strip("<>"), m.group(0))
        h = re.sub(r"(?i)cid:([^\"'\s>)]+)", cid, h)
    return h


def read_message(db: Session, acc: MailAccount, folder: str, uid: int, *, mark_seen: bool = True) -> dict:
    folder = _known(db, acc, folder)
    me = acc.email

    def run(conn):
        _select(conn, folder, readonly=not mark_seen)
        typ, data = conn.uid("FETCH", str(int(uid)),
                             "(UID FLAGS INTERNALDATE RFC822.SIZE BODYSTRUCTURE BODY.PEEK[HEADER])")
        items = P.fetch_items(data) if typ == "OK" else []
        if not items:
            raise MailError("not_found", "message")
        d = items[0]
        flags = P.flags_of(d)
        h = P.parse_headers(P.section(d, "BODY[HEADER"), P.internal_date(d.get("INTERNALDATE")))
        parts = P.walk_structure(d.get("BODYSTRUCTURE"))
        plain, htmlp = P.text_parts(parts)
        inline_parts = [p for p in parts if p["cid"] and p["type"] == "image" and not P.is_attachment(p)
                        and p["size"] <= INLINE_CAP]
        specs = []
        for p in (plain, htmlp):
            if p:
                specs.append(f"BODY.PEEK[{p['part']}]<0.{TEXT_CAP}>")
        budget = INLINE_TOTAL
        chosen_inline = []
        if htmlp:
            for p in inline_parts:
                if p["size"] <= budget:
                    budget -= p["size"]
                    chosen_inline.append(p)
                    specs.append(f"BODY.PEEK[{p['part']}]")
        got: dict = {}
        if specs:
            typ, data = conn.uid("FETCH", str(int(uid)), "(UID " + " ".join(specs) + ")")
            got = (P.fetch_items(data) or [{}])[0] if typ == "OK" else {}

        def text_of(p):
            raw = P.section(got, f"BODY[{p['part']}]") or b""
            return P.to_text(P.undo_transfer(raw, p["encoding"]), p["params"].get("charset"))

        inline = {}
        for p in chosen_inline:
            raw = P.undo_transfer(P.section(got, f"BODY[{p['part']}]") or b"", p["encoding"])
            if raw:
                import base64
                inline[p["cid"]] = f"data:{p['mime']};base64,{base64.b64encode(raw).decode()}"
        text = text_of(plain) if plain else None
        html = clean_html(text_of(htmlp), inline) if htmlp else None
        if text is None and html is not None:
            text = P.html_to_text(html)
        atts = []
        for p in parts:
            if not P.is_attachment(p):
                continue
            size = p["size"] * 3 // 4 if p["encoding"] == "base64" else p["size"]
            atts.append({"part": p["part"], "name": p["filename"] or _default_name(p),
                         "mime": p["mime"], "size": size})
        if mark_seen and "\\Seen" not in flags:
            try:
                conn.uid("STORE", str(int(uid)), "+FLAGS.SILENT", "(\\Seen)")
                flags.add("\\Seen")
            except imaplib.IMAP4.error:
                pass
        frm = h["from"] or {}
        return {
            "uid": int(uid), "folder": folder,
            "seen": "\\Seen" in flags, "answered": "\\Answered" in flags, "flagged": "\\Flagged" in flags,
            "from": h["from"], "to": h["to"], "cc": h["cc"], "reply_to": h["reply_to"],
            "subject": h["subject"], "date": h["date"], "message_id": h["message_id"],
            "in_reply_to": h["in_reply_to"], "references": h["references"],
            "text": text, "html": html, "attachments": atts,
            "mine": (frm.get("email") or "") == me, "auto": P.is_automatic(h),
        }

    msg = with_imap(db, acc, run)
    msg["thread"] = thread_of(db, acc, msg)
    msg["done"] = bool(msg["message_id"]) and db.query(MailDone.id).filter_by(
        profile_key=acc.profile_key, message_id=msg["message_id"]).first() is not None
    return msg


_EXT = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif",
        "text/plain": "txt", "text/html": "html", "message/rfc822": "eml", "text/calendar": "ics"}


def _default_name(p: dict) -> str:
    return f"{p['type']}-{p['part']}.{_EXT.get(p['mime'], 'bin')}"


def attachment(db: Session, acc: MailAccount, folder: str, uid: int, part: str) -> tuple[bytes, str, str]:
    folder = _known(db, acc, folder)
    if not re.fullmatch(r"\d+(\.\d+)*", part or ""):
        raise MailError("not_found", "part")

    def run(conn):
        _select(conn, folder, readonly=True)
        typ, data = conn.uid("FETCH", str(int(uid)), f"(UID BODYSTRUCTURE BODY.PEEK[{part}])")
        items = P.fetch_items(data) if typ == "OK" else []
        if not items:
            raise MailError("not_found", "message")
        d = items[0]
        info = next((p for p in P.walk_structure(d.get("BODYSTRUCTURE")) if p["part"] == part), None)
        if info is None:
            raise MailError("not_found", "part")
        raw = P.undo_transfer(P.section(d, f"BODY[{part}]") or b"", info["encoding"])
        return raw, info["mime"], info["filename"] or _default_name(info)

    return with_imap(db, acc, run)


def thread_of(db: Session, acc: MailAccount, msg: dict) -> list[dict]:
    """The letters around this one — those it answers (its References) and
    those that answer it — found in the inbox, Sent and its own folder."""
    ids = []
    for x in (msg.get("references") or []) + [msg.get("in_reply_to")]:
        if x and x not in ids and x != msg.get("message_id"):
            ids.append(x)
    ids = ids[-6:]
    mid = msg.get("message_id")
    if not ids and not mid:
        return []
    places = []
    for f in (msg["folder"], "INBOX", _by_role(db, acc, "sent")):
        if f and f not in places:
            places.append(f)

    def clean(i: str) -> str:
        return re.sub(r'["\\\s]', "", i)

    keys = [f'HEADER Message-ID "{clean(i)}"' for i in ids]
    if mid:
        keys += [f'HEADER In-Reply-To "{clean(mid)}"', f'HEADER References "{clean(mid)}"']

    def ors(ks: list[str]) -> str:
        return ks[0] if len(ks) == 1 else f"OR {ks[0]} {ors(ks[1:])}"

    def run(conn):
        found = []
        for f in places:
            try:
                _select(conn, f, readonly=True)
                uids = _search(conn, ors(keys))
            except (MailError, imaplib.IMAP4.error):
                continue
            uids = [u for u in uids if not (f == msg["folder"] and u == msg["uid"])][-12:]
            found += _summaries(conn, f, sorted(uids), acc.email)
        return found

    try:
        found = with_imap(db, acc, run)
    except MailError:
        return []
    seen, out = set(), []
    for it in sorted(found, key=lambda x: x.get("date") or ""):
        key = it.get("message_id") or (it["folder"], it["uid"])
        if key in seen or key == mid:
            continue
        seen.add(key)
        out.append({k: it[k] for k in ("uid", "folder", "from", "to", "date", "subject", "preview", "mine", "has_files")})
    return out


# ── changing letters ─────────────────────────────────────────────────────────

def set_seen(db: Session, acc: MailAccount, folder: str, uids: list[int], seen: bool) -> None:
    folder = _known(db, acc, folder)

    def run(conn):
        _select(conn, folder, readonly=False)
        conn.uid("STORE", _uidset(uids), "+FLAGS.SILENT" if seen else "-FLAGS.SILENT", "(\\Seen)")

    with_imap(db, acc, run)
    _FOLDERS.pop(acc.profile_key, None)


def _mids(conn, uids: list[int]) -> list[str]:
    typ, data = conn.uid("FETCH", _uidset(uids), "(UID BODY.PEEK[HEADER.FIELDS (MESSAGE-ID)])")
    out = []
    for d in P.fetch_items(data) if typ == "OK" else []:
        h = P.parse_headers(P.section(d, "BODY[HEADER"))
        if h["message_id"]:
            out.append(h["message_id"])
    return out


def _move(conn, uids: list[int], dest: str) -> None:
    caps = {P._s(c).upper() for c in (conn.capabilities or ())}
    if "MOVE" in caps:
        typ, data = conn.uid("MOVE", _uidset(uids), P.q(dest))
        if typ != "OK":
            raise MailError("server", P._s(data[0] if data else "MOVE"))
        return
    typ, data = conn.uid("COPY", _uidset(uids), P.q(dest))
    if typ != "OK":
        raise MailError("server", P._s(data[0] if data else "COPY"))
    conn.uid("STORE", _uidset(uids), "+FLAGS.SILENT", "(\\Deleted)")
    if "UIDPLUS" in caps:
        conn.uid("EXPUNGE", _uidset(uids))
    else:
        conn.expunge()


def ensure_folder(db: Session, acc: MailAccount, role: str) -> str:
    """The mailbox's folder for ``role`` — an «Archive» is made the first time
    a letter is archived in a mailbox that has none."""
    name = _by_role(db, acc, role)
    if name:
        return name
    if role != "archive":
        raise MailError("not_found", role)

    inbox = next((f for f in folders(db, acc) if f["role"] == "inbox"), None)
    delim = (inbox or {}).get("delim") or "/"

    def run(conn):
        last = ""
        # At the top level first; a server that keeps every folder under
        # INBOX («INBOX.Sent») refuses that, so then under INBOX.
        for name in ("Archive", f"INBOX{delim}Archive"):
            typ, data = conn.create(P.q(name))
            last = P._s(data[0] if data else "")
            if typ == "OK" or "ALREADYEXISTS" in last.upper():
                try:
                    conn.subscribe(P.q(name))
                except imaplib.IMAP4.error:
                    pass
                return
        raise MailError("server", last or "CREATE")

    with_imap(db, acc, run)
    _FOLDERS.pop(acc.profile_key, None)
    return _by_role(db, acc, "archive") or "Archive"


def move(db: Session, acc: MailAccount, folder: str, uids: list[int], *, to_role: Optional[str] = None,
         to_name: Optional[str] = None) -> dict:
    folder = _known(db, acc, folder)
    dest = ensure_folder(db, acc, to_role) if to_role else _known(db, acc, to_name or "")
    if dest == folder:
        return {"to": dest, "message_ids": []}

    def run(conn):
        _select(conn, folder, readonly=False)
        mids = _mids(conn, uids)
        _move(conn, uids, dest)
        return mids

    mids = with_imap(db, acc, run)
    _FOLDERS.pop(acc.profile_key, None)
    return {"from": folder, "to": dest, "message_ids": mids}


def move_back(db: Session, acc: MailAccount, *, frm: str, to: str, message_ids: list[str]) -> int:
    """Undo a move: find the letters in ``frm`` by Message-ID (their UIDs
    changed with the move) and put them back in ``to``."""
    frm, to = _known(db, acc, frm), _known(db, acc, to)
    ids = [re.sub(r'["\\\s]', "", m) for m in message_ids if m][:50]
    if not ids:
        return 0

    def run(conn):
        _select(conn, frm, readonly=False)
        uids: list[int] = []
        for i in ids:
            uids += _search(conn, f'HEADER Message-ID "{i}"')
        uids = sorted(set(uids))
        if uids:
            _move(conn, uids, to)
        return len(uids)

    n = with_imap(db, acc, run)
    _FOLDERS.pop(acc.profile_key, None)
    return n


def delete_forever(db: Session, acc: MailAccount, folder: str, uids: list[int]) -> None:
    folder = _known(db, acc, folder)

    def run(conn):
        _select(conn, folder, readonly=False)
        caps = {P._s(c).upper() for c in (conn.capabilities or ())}
        conn.uid("STORE", _uidset(uids), "+FLAGS.SILENT", "(\\Deleted)")
        if "UIDPLUS" in caps:
            conn.uid("EXPUNGE", _uidset(uids))
        else:
            conn.expunge()

    with_imap(db, acc, run)
    _FOLDERS.pop(acc.profile_key, None)


# ── «Javobingizni kutmoqda» ──────────────────────────────────────────────────
#
# A letter WAITS on its reader when a person (not a list, not a robot) sent it
# straight to them — their address in To, not only in Cc — in the last
# WAIT_DAYS days, and it has had no answer: not flagged \Answered, no letter in
# Sent replies to it, and its reader did not mark it «Bajarildi».

WAIT_DAYS = 14
WAIT_LATE_HOURS = 24
WAIT_MAX = 300


def waiting(db: Session, acc: MailAccount) -> list[dict]:
    me = acc.email
    since = _imap_date(datetime.now(timezone.utc).date() - timedelta(days=WAIT_DAYS))
    sent = _by_role(db, acc, "sent")

    def run(conn):
        _select(conn, "INBOX", readonly=True)
        uids = sorted(_search(conn, "UNANSWERED", "NOT", "DELETED", "SINCE", since))[-WAIT_MAX:]
        cand = []
        if uids:
            typ, data = conn.uid("FETCH", _uidset(uids),
                                 f"(UID FLAGS INTERNALDATE BODY.PEEK[HEADER.FIELDS ({HEADER_FIELDS})])")
            for d in P.fetch_items(data) if typ == "OK" else []:
                h = P.parse_headers(P.section(d, "BODY[HEADER"), P.internal_date(d.get("INTERNALDATE")))
                frm = (h["from"] or {}).get("email") or ""
                if not h["message_id"] or frm == me or not frm:
                    continue
                if me not in {a["email"] for a in h["to"]}:
                    continue
                if P.is_automatic(h):
                    continue
                cand.append({"uid": P.as_int(d.get("UID")), "folder": "INBOX", "from": h["from"],
                             "subject": h["subject"], "date": h["date"], "message_id": h["message_id"],
                             "seen": "\\Seen" in P.flags_of(d)})
        replied: set[str] = set()
        if cand and sent:
            try:
                _select(conn, sent, readonly=True)
                s_uids = _search(conn, "SINCE", since)[-WAIT_MAX * 2:]
                if s_uids:
                    typ, data = conn.uid("FETCH", _uidset(s_uids),
                                         "(UID BODY.PEEK[HEADER.FIELDS (IN-REPLY-TO REFERENCES)])")
                    for d in P.fetch_items(data) if typ == "OK" else []:
                        h = P.parse_headers(P.section(d, "BODY[HEADER"))
                        if h["in_reply_to"]:
                            replied.add(h["in_reply_to"])
                        replied.update(h["references"][-1:])
            except (MailError, imaplib.IMAP4.error):
                pass
        return cand, replied

    cand, replied = with_imap(db, acc, run)
    if not cand:
        return []
    done = {m for (m,) in db.query(MailDone.message_id).filter(
        MailDone.profile_key == acc.profile_key,
        MailDone.message_id.in_([c["message_id"] for c in cand])).all()}
    now = datetime.now(timezone.utc)
    out = []
    for c in cand:
        if c["message_id"] in replied or c["message_id"] in done:
            continue
        try:
            at = datetime.fromisoformat(c["date"]) if c["date"] else now
        except ValueError:
            at = now
        hours = max(0, int((now - at).total_seconds() // 3600))
        c["waited_hours"] = hours
        c["late"] = hours >= WAIT_LATE_HOURS
        out.append(c)
    out.sort(key=lambda c: c["date"] or "")
    return out


def mark_done(db: Session, pk: str, message_id: str, done: bool) -> None:
    mid = (message_id or "").strip()[:500]
    if not mid:
        raise MailError("not_found", "message")
    row = db.query(MailDone).filter_by(profile_key=pk, message_id=mid).first()
    if done and row is None:
        db.add(MailDone(profile_key=pk, message_id=mid))
    elif not done and row is not None:
        db.delete(row)
    db.commit()


# ── whom to write to ─────────────────────────────────────────────────────────

PEOPLE_TTL_S = 600
PEOPLE_SCAN = 200


def _recent_people(db: Session, acc: MailAccount) -> list[dict]:
    hit = _PEOPLE.get(acc.profile_key)
    if hit and time.monotonic() - hit[0] < PEOPLE_TTL_S:
        return hit[1]
    sent = _by_role(db, acc, "sent")

    def run(conn):
        seen: dict[str, dict] = {}
        # Robots are no suggestion: a list, an auto-reply, a no-reply sender.
        auto = "LIST-ID AUTO-SUBMITTED PRECEDENCE X-AUTO-RESPONSE-SUPPRESS"
        for f, fields in (("INBOX", "FROM " + auto), (sent, "TO CC")):
            if not f:
                continue
            try:
                _select(conn, f, readonly=True)
                uids = sorted(_search(conn, "ALL"))[-PEOPLE_SCAN:]
                if not uids:
                    continue
                typ, data = conn.uid("FETCH", _uidset(uids), f"(UID BODY.PEEK[HEADER.FIELDS ({fields})])")
                for d in P.fetch_items(data) if typ == "OK" else []:
                    h = P.parse_headers(P.section(d, "BODY[HEADER"))
                    if P.is_automatic(h):
                        continue
                    for a in ([h["from"]] if h["from"] else []) + h["to"] + h["cc"]:
                        e = a["email"]
                        if e == acc.email or P.is_automatic({"from": a}):
                            continue
                        cur = seen.setdefault(e, {"email": e, "name": a["name"], "count": 0})
                        cur["count"] += 1
                        if not cur["name"] and a["name"]:
                            cur["name"] = a["name"]
            except (MailError, imaplib.IMAP4.error):
                continue
        return sorted(seen.values(), key=lambda x: -x["count"])

    try:
        out = with_imap(db, acc, run)
    except MailError:
        out = []
    _PEOPLE[acc.profile_key] = (time.monotonic(), out)
    return out


def people(db: Session, acc: MailAccount, text: str = "", limit: int = 8) -> list[dict]:
    """Suggestions for «Kimga»: colleagues who connected their mailbox in the
    IMS (their name and role as the IMS knows them), then the addresses this
    person wrote to or heard from most."""
    needle = (text or "").strip().lower()
    out: dict[str, dict] = {}
    for a in db.query(MailAccount).filter(MailAccount.profile_key != acc.profile_key).all():
        out[a.email] = {"email": a.email, "name": a.display_name, "role": a.role, "colleague": True, "count": 0}
    for p in _recent_people(db, acc):
        cur = out.get(p["email"])
        if cur:
            cur["count"] = p["count"]
        else:
            out[p["email"]] = {"email": p["email"], "name": p["name"], "role": None, "colleague": False,
                               "count": p["count"]}
    rows = list(out.values())
    if needle:
        rows = [r for r in rows if needle in r["email"] or needle in (r["name"] or "").lower()]
    rows.sort(key=lambda r: (-r["count"], not r["colleague"], (r["name"] or r["email"]).lower()))
    return rows[:limit]


# ── sending ──────────────────────────────────────────────────────────────────

MAX_RECIPIENTS = 50
MAX_ATTACH_TOTAL = 20 * 1024 * 1024


def _addrs(values: list[str]) -> list[str]:
    out = []
    for v in values or []:
        v = (v or "").strip().lower()
        if not v:
            continue
        if not _EMAIL.match(v):
            raise MailError("bad_address", v)
        if v not in out:
            out.append(v)
    return out


_OUT_VOID = {"br", "hr"}
_OUT_ATTRS: dict[str, set[str]] = {
    **{t: set() for t in ("div", "br", "hr", "b", "i", "u", "s", "sub", "sup", "mark", "code", "pre",
                          "blockquote", "ul", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6")},
    "a": {"href"}, "ol": {"start"}, "table": set(),
    "td": {"colspan", "rowspan", "align"}, "th": {"colspan", "rowspan", "align"},
}
_OUT_HREF = re.compile(r"(?i)^(https?://|mailto:|tel:)")
_OUT_URL = re.compile(r"""(https?://[^\s<>"']*[^\s<>"'.,;:!?)\]])""")


class _Outgoing(HTMLParser):
    """What the composer may put in a letter: the tags above and nothing else;
    any other tag goes, its words stay. A typed address becomes a link."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self.formatted = False
        self.skip = self.link = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        if tag not in _OUT_ATTRS:
            return
        self.formatted |= tag not in ("div", "br")
        self.link += tag == "a"
        kept = "".join(f' {k}="{escape(v)}"' for k, v in attrs
                       if v and k in _OUT_ATTRS[tag] and (k != "href" or _OUT_HREF.match(v)))
        if tag == "table":
            kept = ' border="1" cellspacing="0" cellpadding="4"'
        self.out.append(f"<{tag}{kept}>")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
        if tag in _OUT_ATTRS and tag not in _OUT_VOID:
            self.link = max(0, self.link - (tag == "a"))
            self.out.append(f"</{tag}>")

    def handle_data(self, data):
        if self.skip:
            return
        for i, s in enumerate([data] if self.link else _OUT_URL.split(data)):
            s = escape(s)
            self.out.append(f'<a href="{s}">{s}</a>' if i % 2 else s)


def outgoing_html(h: Optional[str]) -> Optional[str]:
    """The composer's HTML made safe to send, or None when the letter carries
    no formatting — it then goes as plain text alone."""
    p = _Outgoing()
    p.feed(h or "")
    p.close()
    if not p.formatted:
        return None
    # pre-wrap: the editor shows typed spaces as they are, and so must the letter
    return f'<html><body><div style="white-space:pre-wrap">{"".join(p.out)}</div></body></html>'


def fill_body(msg: EmailMessage, text: str, html: Optional[str], files: list[tuple[str, str, bytes]]) -> None:
    msg.set_content(text or "", charset="utf-8")
    rich = outgoing_html(html)
    if rich:                              # before any file: the two are ONE body
        msg.add_alternative(rich, subtype="html", charset="utf-8")
    for name, ctype, data in files:
        main, _, sub = (ctype or "application/octet-stream").partition("/")
        if not sub:
            main, sub = "application", "octet-stream"
        msg.add_attachment(data, maintype=main, subtype=sub, filename=name)


def send(db: Session, acc: MailAccount, *, to: list[str], cc: list[str], subject: str, text: str,
         html: Optional[str] = None, reply: Optional[dict] = None, files: Optional[list[tuple[str, str, bytes]]] = None) -> dict:
    if acc is None:
        raise MailError("not_connected")
    if acc.status != "ok":
        raise MailError("reconnect")
    to_l, cc_l = _addrs(to), _addrs(cc)
    if not to_l and not cc_l:
        raise MailError("no_recipients")
    if len(to_l) + len(cc_l) > MAX_RECIPIENTS:
        raise MailError("too_many_recipients", str(MAX_RECIPIENTS))
    files = files or []
    if sum(len(b) for (_n, _t, b) in files) > MAX_ATTACH_TOTAL:
        raise MailError("too_big")
    cfg = config(db)
    email, pw = _creds(acc)
    domain = email.split("@", 1)[1]

    orig = None
    reply_folder = None
    if reply and reply.get("folder") and reply.get("uid"):
        reply_folder = _known(db, acc, reply["folder"])

        def head(conn):
            _select(conn, reply_folder, readonly=True)
            typ, data = conn.uid("FETCH", str(int(reply["uid"])),
                                 "(UID BODY.PEEK[HEADER.FIELDS (MESSAGE-ID REFERENCES IN-REPLY-TO)])")
            items = P.fetch_items(data) if typ == "OK" else []
            return P.parse_headers(P.section(items[0], "BODY[HEADER")) if items else None

        orig = with_imap(db, acc, head)

    sent_folder = _by_role(db, acc, "sent") if cfg.get("save_sent") else None
    msg = EmailMessage()
    local, _, dom = email.partition("@")
    msg["From"] = Address(display_name=acc.display_name or "", username=local, domain=dom)
    if to_l:
        msg["To"] = ", ".join(to_l)
    if cc_l:
        msg["Cc"] = ", ".join(cc_l)
    msg["Subject"] = (subject or "").strip()[:500]
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain=domain)
    msg["X-Mailer"] = "Safia IMS Mailing"
    if orig and orig.get("message_id"):
        refs = (orig.get("references") or [])[-20:] + [orig["message_id"]]
        msg["In-Reply-To"] = orig["message_id"]
        msg["References"] = " ".join(refs)
    fill_body(msg, text, html, files)

    guard(db, acc.profile_key)            # SMTP signs in too — the same block applies
    try:
        P.smtp_send(cfg, email, pw, msg, to_l + cc_l)
    except MailError as exc:
        if exc.code == "smtp_auth":
            _record_fail(db, acc.profile_key)
            db.commit()
        elif exc.code == "cert_untrusted":
            recheck(db)
        raise

    def after(conn):
        if sent_folder:
            try:
                conn.append(P.q(sent_folder), "(\\Seen)", imaplib.Time2Internaldate(time.time()),
                            msg.as_bytes(policy=_policy.SMTP))
            except imaplib.IMAP4.error:
                log.warning("mailing: the copy for Sent was refused", exc_info=True)
        if orig is not None:
            try:
                _select(conn, reply_folder, readonly=False)
                conn.uid("STORE", str(int(reply["uid"])), "+FLAGS.SILENT", "(\\Answered \\Seen)")
            except (MailError, imaplib.IMAP4.error):
                pass

    try:
        with_imap(db, acc, after)
    except MailError:
        log.warning("mailing: sent, but the Sent copy / answered flag failed", exc_info=True)
    _FOLDERS.pop(acc.profile_key, None)
    _PEOPLE.pop(acc.profile_key, None)
    return {"message_id": msg["Message-ID"]}
