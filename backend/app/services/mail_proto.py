"""IMAP and SMTP for «Mailing» (docs/mailing.md, 2026-12-20).

The protocol half of the company mail inside the IMS: opening a connection to
the mail server, the certificate rule, a small connection pool, reading IMAP's
answers and turning a message's parts into text. No database here — the
accounts, the settings and the guards are ``services/mailing.py``.

Everything is synchronous (``imaplib`` / ``smtplib``) and is only ever called
from ``def`` handlers, which FastAPI runs on its thread pool — never from an
``async def`` (CLAUDE.md, docs/server-operations.md).

**The certificate rule.** A connection is trusted when the public chain checks
out for the host, OR when the server's certificate is one an admin pinned on
the «Pochta serveri» card (its SHA-256). The mail server's IMAP port answered
with a certificate Gmail refused (2026-12-19), so the pin is how the platform
talks to it without switching verification off: a certificate nobody pinned is
refused (``cert_untrusted``) and the card shows it for an admin to judge.
"""
from __future__ import annotations

import base64
import hashlib
import html as _html
import imaplib
import logging
import os
import quopri
import re
import smtplib
import socket
import ssl
import tempfile
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from email import policy
from email.parser import BytesHeaderParser
from email.utils import getaddresses, parsedate_to_datetime
from typing import Any, Callable, Iterable, Optional

log = logging.getLogger(__name__)

TIMEOUT_S = 20          # one socket operation
IDLE_S = 90             # a pooled connection older than this is replaced
NOOP_AFTER_S = 20       # a pooled connection idle longer is checked with NOOP


class MailError(Exception):
    """A refusal the page words in the reader's language (``code``).

    Codes: ``unreachable`` · ``tls`` · ``cert_untrusted`` (``cert`` says which)
    · ``auth_failed`` · ``server`` · ``busy`` · ``not_found``."""

    def __init__(self, code: str, message: str = "", cert: Optional[dict] = None):
        super().__init__(message or code)
        self.code, self.message, self.cert = code, message, cert


def _s(x: Any) -> str:
    if isinstance(x, (bytes, bytearray)):
        return bytes(x).decode("utf-8", "replace")
    if isinstance(x, BaseException) and x.args:
        return " ".join(_s(a) for a in x.args)
    return str(x)


# ── certificates ─────────────────────────────────────────────────────────────

def fingerprint(der: bytes) -> str:
    return hashlib.sha256(der).hexdigest()


def pretty_fp(fp: str) -> str:
    fp = (fp or "").upper()
    return ":".join(fp[i:i + 2] for i in range(0, len(fp), 2))


def cert_info(der: Optional[bytes]) -> Optional[dict]:
    """What a person needs to judge a certificate: its fingerprint, who it is
    for, who issued it and until when. Parsed by the ssl module's own decoder
    (the platform carries no x509 library); the fingerprint always stands."""
    if not der:
        return None
    fp = fingerprint(der)
    info = {"sha256": fp, "sha256_pretty": pretty_fp(fp), "subject": None, "issuer": None,
            "not_after": None, "names": [], "self_signed": None}
    path = None
    try:
        with tempfile.NamedTemporaryFile("w", suffix=".pem", delete=False) as f:
            f.write(ssl.DER_cert_to_PEM_cert(der))
            path = f.name
        d = ssl._ssl._test_decode_cert(path)  # noqa: SLF001 — CPython's own decoder

        def name(seq) -> str:
            return ", ".join(f"{k}={v}" for rdn in (seq or ()) for (k, v) in rdn)

        info["subject"] = name(d.get("subject")) or None
        info["issuer"] = name(d.get("issuer")) or None
        info["self_signed"] = bool(info["subject"]) and info["subject"] == info["issuer"]
        na = d.get("notAfter")
        if na:
            info["not_after"] = datetime.fromtimestamp(ssl.cert_time_to_seconds(na), tz=timezone.utc).isoformat()
        info["names"] = [v for k, v in d.get("subjectAltName", ()) if k == "DNS"]
    except Exception:  # noqa: BLE001 — the fingerprint is what matters
        log.debug("mail: certificate details unreadable", exc_info=True)
    finally:
        if path:
            try:
                os.unlink(path)
            except OSError:
                pass
    return info


def _ctx(verify: bool) -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    if not verify:
        # Only ever used to read a certificate whose fingerprint is then
        # compared with a pin — never to talk to an unchecked server.
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
    return ctx


def _net(fn: Callable[[], Any]):
    """Run a connect step, turning socket and TLS failures into MailError
    (a failed certificate check passes through for the caller to judge)."""
    try:
        return fn()
    except ssl.SSLCertVerificationError:
        raise
    except ssl.SSLError as exc:
        raise MailError("tls", _s(exc))
    except (socket.timeout, TimeoutError) as exc:
        raise MailError("unreachable", "timeout") from exc
    except OSError as exc:
        raise MailError("unreachable", _s(exc)) from exc
    except (imaplib.IMAP4.error, smtplib.SMTPException) as exc:
        raise MailError("server", _s(exc)) from exc


def _close(conn) -> None:
    if conn is None:
        return
    for name in ("logout", "quit", "shutdown", "close"):
        fn = getattr(conn, name, None)
        if fn:
            try:
                fn()
                return
            except Exception:  # noqa: BLE001
                continue


def _trusted(connect: Callable[[bool], Any], der_of: Callable[[Any], bytes], pins: Iterable[str]):
    """Open a connection the certificate rule trusts: a pinned certificate
    first (when there are pins), then the public chain. Returns
    ``(conn, how)`` — how = ``pinned`` | ``public``."""
    pins = {p.lower() for p in (pins or ()) if p}
    if pins:
        conn = _net(lambda: connect(False))
        if fingerprint(der_of(conn)) in pins:
            return conn, "pinned"
        _close(conn)
    try:
        return _net(lambda: connect(True)), "public"
    except ssl.SSLCertVerificationError as exc:
        der = None
        try:
            probe = _net(lambda: connect(False))
            der = der_of(probe)
            _close(probe)
        except MailError:
            pass
        raise MailError("cert_untrusted", _s(exc), cert=cert_info(der))


# ── IMAP connections ─────────────────────────────────────────────────────────

def _imap_connect(cfg: dict, verify: bool):
    host, port = cfg["imap_host"], int(cfg["imap_port"])
    if cfg.get("imap_security") == "starttls":
        conn = imaplib.IMAP4(host, port, timeout=TIMEOUT_S)
        conn.starttls(ssl_context=_ctx(verify))
        return conn
    return imaplib.IMAP4_SSL(host, port, ssl_context=_ctx(verify), timeout=TIMEOUT_S)


def _imap_der(conn) -> bytes:
    return conn.sock.getpeercert(binary_form=True)


def open_imap(cfg: dict):
    conn, _how = _trusted(lambda v: _imap_connect(cfg, v), _imap_der, cfg.get("pins"))
    return conn


def imap_login(cfg: dict, address: str, password: str):
    """A logged-in IMAP connection, or MailError(auth_failed) when the server
    refused the address and password."""
    conn = open_imap(cfg)
    try:
        if address.isascii() and password.isascii():
            conn.login(address, password)
        else:
            raw = b"\0" + address.encode("utf-8") + b"\0" + password.encode("utf-8")
            conn.authenticate("PLAIN", lambda _challenge: raw)
    except imaplib.IMAP4.abort as exc:
        _close(conn)
        raise MailError("unreachable", _s(exc))
    except imaplib.IMAP4.error as exc:
        _close(conn)
        msg = _s(exc)
        up = msg.upper()
        if any(k in up for k in ("LOGINDISABLED", "PRIVACYREQUIRED", "UNAVAILABLE", "SERVERBUG")):
            raise MailError("server", msg)
        raise MailError("auth_failed", msg)
    except (socket.timeout, TimeoutError, OSError) as exc:
        _close(conn)
        raise MailError("unreachable", _s(exc))
    return conn


def probe(cfg: dict) -> dict:
    """The admin card's check: connect to both ports WITHOUT signing in and
    say what each answered — the certificate above all."""
    out = {}
    for kind, connect, der_of in (
        ("imap", lambda v: _imap_connect(cfg, v), _imap_der),
        ("smtp", lambda v: _smtp_connect(cfg, v), _smtp_der),
    ):
        host = cfg[f"{kind}_host"]
        port = int(cfg[f"{kind}_port"])
        res: dict = {"host": host, "port": port, "security": cfg.get(f"{kind}_security"),
                     "ok": False, "code": None, "message": None, "cert": None, "trust": None}
        t0 = time.monotonic()
        try:
            conn = _net(lambda: connect(False))
            res["cert"] = cert_info(der_of(conn))
            if kind == "imap":
                res["capabilities"] = sorted(_s(c) for c in (getattr(conn, "capabilities", None) or ()))
            _close(conn)
            pinned = {p.lower() for p in (cfg.get("pins") or ())}
            if res["cert"] and res["cert"]["sha256"] in pinned:
                res["trust"], res["ok"] = "pinned", True
            else:
                try:
                    c2 = _net(lambda: connect(True))
                    _close(c2)
                    res["trust"], res["ok"] = "public", True
                except ssl.SSLCertVerificationError as exc:
                    res["trust"], res["code"], res["message"] = "untrusted", "cert_untrusted", _s(exc)
        except MailError as exc:
            res["code"], res["message"] = exc.code, exc.message
        except Exception as exc:  # noqa: BLE001 — a check reports, never raises
            res["code"], res["message"] = "server", _s(exc)
        res["seconds"] = round(time.monotonic() - t0, 2)
        out[kind] = res
    return out


# ── SMTP ─────────────────────────────────────────────────────────────────────

def _smtp_connect(cfg: dict, verify: bool):
    host, port = cfg["smtp_host"], int(cfg["smtp_port"])
    if cfg.get("smtp_security") == "starttls":
        s = smtplib.SMTP(host, port, timeout=TIMEOUT_S)
        s.ehlo()
        s.starttls(context=_ctx(verify))
        s.ehlo()
        return s
    s = smtplib.SMTP_SSL(host, port, context=_ctx(verify), timeout=TIMEOUT_S)
    s.ehlo()
    return s


def _smtp_der(s) -> bytes:
    return s.sock.getpeercert(binary_form=True)


def smtp_send(cfg: dict, address: str, password: str, msg, recipients: list[str]) -> None:
    s, _how = _trusted(lambda v: _smtp_connect(cfg, v), _smtp_der, cfg.get("pins"))
    try:
        try:
            s.login(address, password)
        except smtplib.SMTPAuthenticationError as exc:
            raise MailError("smtp_auth", _s(exc.smtp_error))
        except smtplib.SMTPNotSupportedError as exc:
            raise MailError("server", _s(exc))
        try:
            refused = s.send_message(msg, from_addr=address, to_addrs=recipients)
        except smtplib.SMTPRecipientsRefused as exc:
            raise MailError("recipients", ", ".join(sorted(exc.recipients)))
        except smtplib.SMTPSenderRefused as exc:
            raise MailError("server", _s(exc.smtp_error))
        except smtplib.SMTPDataError as exc:
            raise MailError("server", _s(exc.smtp_error))
        if refused:
            raise MailError("recipients", ", ".join(sorted(refused)))
    except (socket.timeout, TimeoutError) as exc:
        raise MailError("unreachable", "timeout") from exc
    except smtplib.SMTPServerDisconnected as exc:
        raise MailError("unreachable", _s(exc)) from exc
    finally:
        _close(s)


# ── the pool: one logged-in IMAP connection per profile, reused briefly ───────

class _Slot:
    __slots__ = ("lock", "conn", "at", "sig")

    def __init__(self):
        self.lock = threading.Lock()
        self.conn = None
        self.at = 0.0
        self.sig = None


class Pool:
    """One IMAP connection per profile, kept for ``IDLE_S`` so a page that
    asks three things in a row signs in once. A profile's requests take turns
    on its connection (an IMAP connection is one conversation)."""

    def __init__(self):
        self._lock = threading.Lock()
        self._slots: dict[str, _Slot] = {}

    def _slot(self, key: str) -> _Slot:
        with self._lock:
            return self._slots.setdefault(key, _Slot())

    def reset(self) -> None:
        """Forget every connection (the server's settings changed)."""
        with self._lock:
            slots, self._slots = self._slots, {}
        for slot in slots.values():
            if slot.lock.acquire(timeout=1):
                try:
                    _close(slot.conn)
                finally:
                    slot.lock.release()

    def drop(self, key: str) -> None:
        slot = self._slot(key)
        if slot.lock.acquire(timeout=TIMEOUT_S * 2):
            try:
                _close(slot.conn)
                slot.conn, slot.sig = None, None
            finally:
                slot.lock.release()

    @contextmanager
    def use(self, key: str, sig: str, opener: Callable[[], Any]):
        slot = self._slot(key)
        if not slot.lock.acquire(timeout=TIMEOUT_S * 2):
            raise MailError("busy")
        try:
            conn = slot.conn
            age = time.monotonic() - slot.at
            if conn is not None and (slot.sig != sig or age > IDLE_S):
                _close(conn)
                conn = None
            if conn is not None and age > NOOP_AFTER_S:
                try:
                    conn.noop()
                except Exception:  # noqa: BLE001
                    _close(conn)
                    conn = None
            if conn is None:
                conn = opener()
                slot.sig = sig
            slot.conn = conn
            try:
                yield conn
            except (imaplib.IMAP4.abort, OSError):
                _close(conn)
                slot.conn = None
                raise
            slot.at = time.monotonic()
        finally:
            slot.lock.release()


POOL = Pool()


# ── IMAP's wire format ───────────────────────────────────────────────────────

class _Lit(bytes):
    """A literal ``{n}`` — bytes taken as they are."""


_LIT_TAIL = re.compile(rb"\{(\d+)\+?\}\s*$")


def _chunks(data) -> list:
    out: list = []
    for item in data or ():
        if isinstance(item, tuple):
            head = item[0] if len(item) > 0 else b""
            lit = item[1] if len(item) > 1 else b""
            out.append(_LIT_TAIL.sub(b"", head or b""))
            out.append(_Lit(lit or b""))
        elif isinstance(item, (bytes, bytearray)):
            out.append(bytes(item))
    return out


def _tokens(chunks):
    for ch in chunks:
        if isinstance(ch, _Lit):
            yield ("s", bytes(ch))
            continue
        i, n = 0, len(ch)
        while i < n:
            c = ch[i:i + 1]
            if c in (b" ", b"\r", b"\n", b"\t"):
                i += 1
                continue
            if c == b"(":
                yield ("(", None)
                i += 1
                continue
            if c == b")":
                yield (")", None)
                i += 1
                continue
            if c == b'"':
                j, buf = i + 1, bytearray()
                while j < n and ch[j:j + 1] != b'"':
                    if ch[j:j + 1] == b"\\" and j + 1 < n:
                        j += 1
                    buf += ch[j:j + 1]
                    j += 1
                yield ("s", bytes(buf))
                i = j + 1
                continue
            j = i
            while j < n:
                cj = ch[j:j + 1]
                if cj == b"[":
                    k = ch.find(b"]", j)
                    j = n if k < 0 else k + 1
                    continue
                if cj in (b" ", b"(", b")", b"\r", b"\n", b"\t"):
                    break
                j += 1
            atom = ch[i:j]
            i = j if j > i else i + 1
            yield ("a", None if atom.upper() == b"NIL" else atom)


def parse_lists(data) -> list:
    stack: list[list] = [[]]
    for kind, val in _tokens(_chunks(data)):
        if kind == "(":
            stack.append([])
        elif kind == ")":
            if len(stack) > 1:
                done = stack.pop()
                stack[-1].append(done)
        else:
            stack[-1].append(val)
    while len(stack) > 1:              # an unbalanced answer: keep what was read
        done = stack.pop()
        stack[-1].append(done)
    return stack[0]


def fetch_items(data) -> list[dict]:
    """``UID FETCH``'s answer as one dict per message, keys upper-cased
    (``UID``, ``FLAGS``, ``BODYSTRUCTURE``, ``BODY[HEADER.FIELDS (…)]``…)."""
    top = parse_lists(data)
    out: list[dict] = []
    i = 0
    while i < len(top):
        cur = top[i]
        if isinstance(cur, list):
            items, i = cur, i + 1
        elif i + 1 < len(top) and isinstance(top[i + 1], list):
            items, i = top[i + 1], i + 2
        else:
            i += 1
            continue
        d: dict = {}
        for k in range(0, len(items) - 1, 2):
            key = items[k]
            if isinstance(key, (bytes, bytearray)):
                d[_s(key).upper()] = items[k + 1]
        if d:
            out.append(d)
    return out


def section(d: dict, prefix: str) -> Optional[bytes]:
    """The value of the first FETCH item whose key starts with ``prefix``
    (servers echo a section's spelling their own way)."""
    p = prefix.upper()
    for k, v in d.items():
        if k.startswith(p):
            return v if isinstance(v, (bytes, bytearray)) else None
    return None


def as_int(v, default=0) -> int:
    try:
        return int(_s(v))
    except (TypeError, ValueError):
        return default


_SYSTEM_FLAGS = {f.lower(): f for f in ("\\Seen", "\\Answered", "\\Flagged", "\\Deleted", "\\Draft", "\\Recent")}


def flags_of(d: dict) -> set[str]:
    """The letter's flags, system flags in their usual spelling (IMAP's are
    case-insensitive — a server may answer ``\\SEEN``)."""
    f = d.get("FLAGS")
    if not isinstance(f, list):
        return set()
    return {_SYSTEM_FLAGS.get(_s(x).lower(), _s(x)) for x in f}


# ── mailbox names (modified UTF-7, RFC 3501 §5.1.3) ──────────────────────────

def utf7_decode(s: str) -> str:
    out, i = [], 0
    while i < len(s):
        c = s[i]
        if c == "&":
            j = s.find("-", i)
            if j < 0:
                out.append(s[i:])
                break
            if j == i + 1:
                out.append("&")
            else:
                b64 = s[i + 1:j].replace(",", "/")
                b64 += "=" * (-len(b64) % 4)
                try:
                    out.append(base64.b64decode(b64).decode("utf-16-be"))
                except Exception:  # noqa: BLE001
                    out.append(s[i:j + 1])
            i = j + 1
        else:
            out.append(c)
            i += 1
    return "".join(out)


def utf7_encode(s: str) -> str:
    out, buf = [], []

    def flush():
        if buf:
            b = "".join(buf).encode("utf-16-be")
            out.append("&" + base64.b64encode(b).decode().rstrip("=").replace("/", ",") + "-")
            buf.clear()

    for c in s:
        if 0x20 <= ord(c) <= 0x7E:
            flush()
            out.append("&-" if c == "&" else c)
        else:
            buf.append(c)
    flush()
    return "".join(out)


def q(name: str) -> str:
    """A mailbox name as one quoted IMAP string."""
    return '"' + name.replace("\\", "\\\\").replace('"', '\\"') + '"'


_LIST_LINE = re.compile(rb'^\((?P<flags>[^)]*)\)\s+(?P<delim>"[^"]*"|NIL)\s+(?P<name>.+)$', re.I)


def parse_list(data) -> list[dict]:
    """``LIST "" "*"`` → [{name (wire, UTF-7), label, delim, flags}]."""
    out = []
    i = 0
    items = list(data or ())
    while i < len(items):
        it = items[i]
        i += 1
        if it is None:
            continue
        if isinstance(it, tuple):                 # a name sent as a literal
            head, lit = it[0], it[1]
            m = _LIST_LINE.match(_LIT_TAIL.sub(b"", head).strip() + b' "x"')
            name = _s(lit)
        else:
            m = _LIST_LINE.match(bytes(it).strip())
            name = None
        if not m:
            continue
        flags = {f.lower() for f in _s(m.group("flags")).split()}
        delim = _s(m.group("delim")).strip('"') if m.group("delim").upper() != b"NIL" else None
        if name is None:
            raw = m.group("name").strip()
            if raw.startswith(b'"') and raw.endswith(b'"'):
                raw = raw[1:-1].replace(b'\\"', b'"').replace(b"\\\\", b"\\")
            name = _s(raw)
        out.append({"name": name, "label": utf7_decode(name), "delim": delim or "", "flags": flags})
    return out


# ── a message's parts ────────────────────────────────────────────────────────

def _params(v) -> dict:
    out: dict = {}
    if isinstance(v, list):
        for k in range(0, len(v) - 1, 2):
            if isinstance(v[k], (bytes, bytearray)):
                out[_s(v[k]).lower()] = _s(v[k + 1]) if v[k + 1] is not None else ""
    return out


def _rfc2231(params: dict, key: str) -> Optional[str]:
    """``filename*=utf-8''%D0%…`` (and split ``filename*0*``) → text."""
    from urllib.parse import unquote
    if f"{key}*" in params:
        v = params[f"{key}*"]
        parts = v.split("'", 2)
        if len(parts) == 3:
            cs = parts[0] or "utf-8"
            try:
                return unquote(parts[2], encoding=cs, errors="replace")
            except LookupError:
                return unquote(parts[2])
        return unquote(v)
    pieces = sorted((k for k in params if k.startswith(f"{key}*") and k[len(key) + 1:].rstrip("*").isdigit()),
                    key=lambda k: int(k[len(key) + 1:].rstrip("*")))
    if pieces:
        joined = "".join(params[k] for k in pieces)
        first = params[pieces[0]]
        if pieces[0].endswith("*") and first.count("'") >= 2:
            cs, _lang, rest = joined.split("'", 2)
            try:
                return unquote(rest, encoding=cs or "utf-8", errors="replace")
            except LookupError:
                return unquote(rest)
        return joined
    return None


def decode_words(s: Optional[str]) -> Optional[str]:
    if not s:
        return s
    try:
        from email.header import decode_header, make_header
        return str(make_header(decode_header(s)))
    except Exception:  # noqa: BLE001
        return s


def walk_structure(bs, prefix: tuple = ()) -> list[dict]:
    """BODYSTRUCTURE → the leaf parts: {part, type, subtype, params, cid,
    encoding, size, disposition, filename}. A forwarded message (message/rfc822)
    is one leaf — an attachment — never opened up."""
    if not isinstance(bs, list) or not bs:
        return []
    if isinstance(bs[0], list):                                    # multipart
        parts = []
        for x in bs:
            if isinstance(x, list):
                parts.append(x)
            else:
                break
        out: list[dict] = []
        for i, p in enumerate(parts, 1):
            out += walk_structure(p, prefix + (i,))
        return out
    t = _s(bs[0]).lower() if bs[0] is not None else "application"
    st = _s(bs[1]).lower() if len(bs) > 1 and bs[1] is not None else "octet-stream"
    params = _params(bs[2]) if len(bs) > 2 else {}
    cid = _s(bs[3]).strip("<>") if len(bs) > 3 and bs[3] is not None else None
    enc = _s(bs[5]).lower() if len(bs) > 5 and bs[5] is not None else None
    size = as_int(bs[6]) if len(bs) > 6 else 0
    if t == "text":
        disp_at = 9
    elif t == "message" and st == "rfc822":
        disp_at = 11
    else:
        disp_at = 8
    disp, dparams = None, {}
    if len(bs) > disp_at and isinstance(bs[disp_at], list) and bs[disp_at]:
        disp = _s(bs[disp_at][0]).lower() if bs[disp_at][0] is not None else None
        dparams = _params(bs[disp_at][1]) if len(bs[disp_at]) > 1 else {}
    filename = (_rfc2231(dparams, "filename") or dparams.get("filename")
                or _rfc2231(params, "name") or params.get("name"))
    filename = decode_words(filename) if filename else None
    part = ".".join(str(i) for i in prefix) if prefix else "1"
    return [{"part": part, "type": t, "subtype": st, "mime": f"{t}/{st}", "params": params,
             "cid": cid, "encoding": enc, "size": size, "disposition": disp, "filename": filename}]


def is_attachment(p: dict) -> bool:
    if p["disposition"] == "attachment":
        return True
    if p["type"] == "text" and p["subtype"] in ("plain", "html") and not p["filename"]:
        return False
    if p["type"] == "multipart":
        return False
    if p["cid"] and p["type"] == "image" and p["disposition"] != "attachment":
        return False                                   # drawn inside the letter
    return p["type"] != "text" or bool(p["filename"])


def text_parts(parts: list[dict]) -> tuple[Optional[dict], Optional[dict]]:
    plain = next((p for p in parts if p["mime"] == "text/plain" and not is_attachment(p)), None)
    html = next((p for p in parts if p["mime"] == "text/html" and not is_attachment(p)), None)
    return plain, html


def undo_transfer(raw: bytes, enc: Optional[str]) -> bytes:
    enc = (enc or "").lower()
    if enc == "base64":
        clean = re.sub(rb"[^A-Za-z0-9+/=]", b"", raw or b"")
        clean = clean[: len(clean) // 4 * 4]
        try:
            return base64.b64decode(clean)
        except Exception:  # noqa: BLE001
            return b""
    if enc == "quoted-printable":
        return quopri.decodestring(raw or b"")
    return raw or b""


def to_text(raw: bytes, charset: Optional[str]) -> str:
    cs = (charset or "utf-8").strip().lower() or "utf-8"
    if cs in ("us-ascii", "ascii", "unknown-8bit", "x-unknown"):
        cs = "utf-8"
    try:
        return raw.decode(cs, "replace")
    except LookupError:
        return raw.decode("utf-8", "replace")


_TAGS = re.compile(r"<[^>]+>")
_DROP = re.compile(r"(?is)<(script|style|head|title)\b[^>]*>.*?</\1\s*>")
_BREAK = re.compile(r"(?i)<br\s*/?>|</(p|div|tr|li|h[1-6]|blockquote)\s*>")


def html_to_text(h: str) -> str:
    h = _DROP.sub(" ", h or "")
    h = _BREAK.sub("\n", h)
    h = _TAGS.sub(" ", h)
    return _html.unescape(h)


def preview_of(text: str, limit: int = 160) -> str:
    lines = []
    for line in (text or "").splitlines():
        s = line.strip()
        if not s or s.startswith(">"):
            continue
        lines.append(s)
        if sum(len(x) for x in lines) > limit * 2:
            break
    out = re.sub(r"\s+", " ", " ".join(lines)).strip()
    return out[:limit].rstrip() + ("…" if len(out) > limit else "")


# ── headers ──────────────────────────────────────────────────────────────────

_HP = BytesHeaderParser(policy=policy.default)


def _addresses(m, name: str) -> list[dict]:
    out: list[dict] = []
    try:
        for h in m.get_all(name) or ():
            for a in getattr(h, "addresses", ()) or ():
                if a.addr_spec and "@" in a.addr_spec:
                    out.append({"name": a.display_name or None, "email": a.addr_spec.lower()})
    except Exception:  # noqa: BLE001 — a malformed header: read it the old way
        out = []
        try:
            raw = [str(v) for v in (m.get_all(name) or ())]
            for nm, ad in getaddresses(raw):
                if ad and "@" in ad:
                    out.append({"name": decode_words(nm) or None, "email": ad.lower()})
        except Exception:  # noqa: BLE001
            pass
    return out


def _header(m, name: str) -> Optional[str]:
    try:
        v = m.get(name)
    except Exception:  # noqa: BLE001
        return None
    if v is None:
        return None
    s = str(v).strip()
    return s or None


_MID = re.compile(r"<[^<>\s]+>")


def ids_in(s: Optional[str]) -> list[str]:
    return _MID.findall(s or "")


def parse_headers(raw: Optional[bytes], internal: Optional[datetime] = None) -> dict:
    try:
        m = _HP.parsebytes(raw or b"")
    except Exception:  # noqa: BLE001
        m = _HP.parsebytes(b"")
    date = None
    try:
        dh = m.get("Date")
        date = getattr(dh, "datetime", None) if dh is not None else None
    except Exception:  # noqa: BLE001
        date = None
    if date is None and _header(m, "Date"):
        try:
            date = parsedate_to_datetime(_header(m, "Date"))
        except Exception:  # noqa: BLE001
            date = None
    if date is not None and date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    date = date or internal
    frm = _addresses(m, "From")
    mid = ids_in(_header(m, "Message-ID"))
    return {
        "from": frm[0] if frm else None,
        "to": _addresses(m, "To"),
        "cc": _addresses(m, "Cc"),
        "reply_to": _addresses(m, "Reply-To"),
        "subject": _header(m, "Subject") or "",
        "date": date.astimezone(timezone.utc).isoformat() if date else None,
        "message_id": mid[0] if mid else None,
        "in_reply_to": (ids_in(_header(m, "In-Reply-To")) or [None])[0],
        "references": ids_in(_header(m, "References")),
        "list_id": _header(m, "List-Id"),
        "auto_submitted": (_header(m, "Auto-Submitted") or "").lower() or None,
        "precedence": (_header(m, "Precedence") or "").lower() or None,
        "auto_suppress": _header(m, "X-Auto-Response-Suppress"),
    }


def internal_date(v) -> Optional[datetime]:
    if v is None:
        return None
    try:
        t = imaplib.Internaldate2tuple(b'INTERNALDATE "' + bytes(v) + b'"')
        if t:
            return datetime.fromtimestamp(time.mktime(t), tz=timezone.utc)
    except Exception:  # noqa: BLE001
        pass
    return None


_NOREPLY = re.compile(r"^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer-daemon|postmaster|bounce[s]?|notification[s]?|"
                      r"alerts?|robot|daemon|system)([-+_.].*)?$", re.I)


def is_automatic(h: dict) -> bool:
    """A letter nobody waits a reply to: a list, an auto-reply, a robot."""
    if h.get("list_id"):
        return True
    if h.get("auto_submitted") and h["auto_submitted"] != "no":
        return True
    if h.get("precedence") in ("bulk", "list", "junk", "auto_reply"):
        return True
    if h.get("auto_suppress"):
        return True
    frm = (h.get("from") or {}).get("email") or ""
    local = frm.split("@", 1)[0]
    return bool(local and _NOREPLY.match(local))
