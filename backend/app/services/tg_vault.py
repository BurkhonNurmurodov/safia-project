"""«Telegram → Claude» — the LOCK on a person's own Telegram (2026-12-19,
docs/telegram-claude.md «The lock»).

The operator: «I don't want every razrabotchik of this project to access my
own telegram» — and, asked how long an opened lock should last: «I should
start and end sessions manually. After I close it shouldn't be able to use my
telegram.»

Before this the session was sealed with the SERVER's key (`web_auth`), so
anybody holding that key — a deploy, a shell on the box — could open it at
any hour. Now:

* every profile with a connection has its own VAULT KEY (32 random bytes);
  the Telegram session and Telethon's peer cache are sealed with it (`vk1$…`);
* the vault key is stored only WRAPPED by each of the person's ways in
  (`TgcVaultKey`): a PASSKEY — WebAuthn's PRF extension, a secret the
  phone's or laptop's own hardware hands out after Face ID / a fingerprint —
  or a PASSPHRASE (scrypt). Neither secret is ever stored;
* OPEN («Ochish»): the person proves one way on the page → the vault key is
  unwrapped and kept, sealed with the server key, on `TgcVault.open_sealed`
  — so a deploy does not close it. Nothing closes it but the person;
* CLOSE («Yopish»): `open_sealed` is wiped. From then on nothing on the
  server can open the session: every tool, the page's chat list and a new
  login answer `locked`.

What it does NOT stop, said to the operator before building: code deployed
WHILE the lock is open, or an unlock page changed to catch the secret as it
is typed. A server cannot fully guard against the people who write it.

Cipher: the platform's own construction (`web_auth`'s HMAC-SHA256 keystream,
encrypt-then-MAC — no third-party crypto library is installed), keyed per use
with its own labels so a vault seal never opens as a server seal or back.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import secrets
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models import TgcAccount, TgcVault, TgcVaultKey
from app.services.tg_userbot import TgcError

SCHEME = "vk1"
PASS_MIN = 12                   # characters — what an offline guesser has to beat
PASS_MAX = 256
SCRYPT = dict(n=2 ** 15, r=8, p=1, maxmem=64 * 1024 * 1024, dklen=32)   # ~32 MB, ~0.1 s
MAX_KEYS = 10
FAILS_ALLOWED = 5               # wrong answers in a row …
FAIL_WAIT = timedelta(minutes=10)   # … then this long before the next try
KINDS = ("passkey", "passphrase")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _b64(b: bytes) -> str:
    return base64.b64encode(b).decode()


def _unb64(s: str) -> bytes:
    s = (s or "").strip().replace("-", "+").replace("_", "/")
    return base64.b64decode(s + "=" * (-len(s) % 4), validate=True)


# ── the cipher ───────────────────────────────────────────────────────────────

def _subkeys(key: bytes) -> tuple[bytes, bytes]:
    return (hmac.new(key, b"tgc-vault-enc-v1", hashlib.sha256).digest(),
            hmac.new(key, b"tgc-vault-mac-v1", hashlib.sha256).digest())


def seal(key: bytes, data: bytes) -> str:
    """``vk1$<nonce>$<ciphertext>$<tag>`` under `key`."""
    from app.web_auth import _keystream
    enc, mac = _subkeys(key)
    nonce = secrets.token_bytes(16)
    ct = bytes(a ^ b for a, b in zip(data, _keystream(enc, nonce, len(data))))
    tag = hmac.new(mac, SCHEME.encode() + nonce + ct, hashlib.sha256).digest()
    return f"{SCHEME}${_b64(nonce)}${_b64(ct)}${_b64(tag)}"


def unseal(key: bytes, sealed: Optional[str]) -> Optional[bytes]:
    """The plain bytes, or None when the key is wrong or the row is not ours."""
    from app.web_auth import _keystream
    try:
        scheme, n, c, t = (sealed or "").split("$")
        if scheme != SCHEME:
            return None
        nonce, ct, tag = base64.b64decode(n), base64.b64decode(c), base64.b64decode(t)
    except Exception:
        return None
    enc, mac = _subkeys(key)
    if not hmac.compare_digest(hmac.new(mac, SCHEME.encode() + nonce + ct, hashlib.sha256).digest(), tag):
        return None
    return bytes(a ^ b for a, b in zip(ct, _keystream(enc, nonce, len(ct))))


def is_vault_sealed(value: Any) -> bool:
    return isinstance(value, str) and value.startswith(SCHEME + "$")


# ── what a way in derives ────────────────────────────────────────────────────

def _kek_passkey(prf: bytes) -> bytes:
    if len(prf) != 32:
        raise TgcError("vault_bad_passkey", "The passkey did not hand out its secret.")
    return hmac.new(prf, b"tgc-vault-kek-passkey-v1", hashlib.sha256).digest()


def _norm_pass(passphrase: str) -> str:
    return unicodedata.normalize("NFC", passphrase or "")


def _kek_passphrase(passphrase: str, salt: bytes) -> bytes:
    raw = hashlib.scrypt(_norm_pass(passphrase).encode("utf-8"), salt=salt, **SCRYPT)
    return hmac.new(raw, b"tgc-vault-kek-pass-v1", hashlib.sha256).digest()


def user_handle(profile_key: str) -> str:
    """WebAuthn's `user.id` for this profile — stable, not secret."""
    d = hashlib.sha256(f"tgc-vault-user:{profile_key}".encode()).digest()[:16]
    return base64.urlsafe_b64encode(d).rstrip(b"=").decode()


# ── reading the state ────────────────────────────────────────────────────────

def vault(db: Session, profile_key: str) -> Optional[TgcVault]:
    return db.query(TgcVault).filter(TgcVault.profile_key == profile_key).first()


def keys(db: Session, profile_key: str) -> list[TgcVaultKey]:
    return (db.query(TgcVaultKey).filter(TgcVaultKey.profile_key == profile_key)
            .order_by(TgcVaultKey.created_at, TgcVaultKey.id).all())


def state(db: Session, profile_key: str) -> dict:
    """What the page shows. Salts and credential ids are not secrets — the
    passkey's secret needs the device itself."""
    v = vault(db, profile_key)
    ks = keys(db, profile_key) if v else []
    iso = lambda d: d.isoformat() if d else None  # noqa: E731
    return {
        "set": bool(v and ks),
        "open": bool(v and v.open_sealed),
        "opened_at": iso(v.opened_at) if v and v.open_sealed else None,
        "closed_at": iso(v.closed_at) if v and not v.open_sealed else None,
        "wait_until": iso(v.wait_until) if v and v.wait_until and v.wait_until > _now() else None,
        "user_handle": user_handle(profile_key),
        "keys": [{"id": k.id, "kind": k.kind, "label": k.label, "credential_id": k.credential_id,
                  "salt": k.salt if k.kind == "passkey" else None,
                  "created_at": iso(k.created_at), "last_used_at": iso(k.last_used_at),
                  "opened": bool(v and v.open_sealed and v.opened_with == k.id)} for k in ks],
    }


def key_for(db: Session, profile_key: str) -> bytes:
    """The vault key, for a call that must open the Telegram session — or
    the refusal every such call gives while the lock is closed."""
    from app.web_auth import open_password
    from app.services.mcp_oauth import base_url
    page = base_url() + "/telegram-claude"
    v = vault(db, profile_key)
    if v is None or not keys(db, profile_key):
        raise TgcError("vault_none", "This Telegram connection has no lock yet. Only its owner can set one up, "
                       f"on the IMS page «Telegram → Claude» ({page}); until then it cannot be used.")
    if not v.open_sealed:
        raise TgcError("locked", "The owner's Telegram is LOCKED. Only they can open it, on the IMS page "
                       f"«Telegram → Claude» ({page}). Tell them; do not retry until they say it is open.")
    raw = open_password(v.open_sealed)
    try:
        dk = base64.b64decode(raw or "", validate=True)
    except Exception:
        dk = b""
    if len(dk) != 32:
        v.open_sealed = None
        v.closed_at = _now()
        raise TgcError("locked", "The lock closed itself (the server could not read it back). "
                       f"Open it again on the IMS page «Telegram → Claude» ({page}).")
    return dk


# ── the stored Telegram data, sealed with the vault key ──────────────────────

def open_session(db: Session, acc: TgcAccount, dk: bytes) -> tuple[str, bool]:
    """The session string, and whether it still needs sealing with `dk`
    (one sealed with the server key before the lock existed)."""
    from app.web_auth import open_password
    if not acc.session_sealed:
        return "", False
    if is_vault_sealed(acc.session_sealed):
        raw = unseal(dk, acc.session_sealed)
        if raw is None:
            raise TgcError("session_unreadable", "The stored Telegram session cannot be opened with this lock; "
                           "disconnect and connect the account again.")
        return raw.decode("utf-8"), False
    legacy = open_password(acc.session_sealed)
    if legacy is None:
        raise TgcError("session_unreadable", "The stored Telegram session can no longer be opened; connect again.")
    return legacy, True


def open_entities(acc: TgcAccount, dk: bytes) -> Optional[list]:
    e = acc.entities
    if isinstance(e, dict) and is_vault_sealed(e.get("sealed")):
        raw = unseal(dk, e["sealed"])
        try:
            return json.loads(raw.decode("utf-8")) if raw is not None else None
        except Exception:
            return None
    return e if isinstance(e, list) else None


def seal_entities(rows: Optional[list], dk: bytes) -> Optional[dict]:
    if not rows:
        return None
    return {"sealed": seal(dk, json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))}


def _adopt(db: Session, profile_key: str, dk: bytes) -> None:
    """Seal what is still under the server key (a connection made before the
    lock) with the vault key — the server's copy is overwritten."""
    acc = db.query(TgcAccount).filter(TgcAccount.profile_key == profile_key).first()
    if acc is None:
        return
    if acc.session_sealed and not is_vault_sealed(acc.session_sealed):
        from app.web_auth import open_password
        legacy = open_password(acc.session_sealed)
        if legacy is not None:
            acc.session_sealed = seal(dk, legacy.encode("utf-8"))
    if isinstance(acc.entities, list):
        acc.entities = seal_entities(acc.entities, dk)


# ── changing it ──────────────────────────────────────────────────────────────

def _set_open(v: TgcVault, dk: bytes, key_id: Optional[int]) -> None:
    from app.web_auth import seal_password
    v.open_sealed = seal_password(_b64(dk))
    v.opened_at = _now()
    v.opened_with = key_id
    v.closed_at = None
    v.fails = 0
    v.wait_until = None


def _clean_label(label: Optional[str], kind: str) -> str:
    s = re.sub(r"\s+", " ", (label or "").strip())[:120]
    return s or ("Passkey" if kind == "passkey" else "Parol")


def _new_key(profile_key: str, kind: str, dk: bytes, *, label: Optional[str] = None,
             passphrase: Optional[str] = None, credential_id: Optional[str] = None,
             salt: Optional[str] = None, prf: Optional[str] = None) -> TgcVaultKey:
    if kind == "passphrase":
        pp = _norm_pass(passphrase or "")
        if len(pp) < PASS_MIN:
            raise TgcError("vault_pass_short", f"The passphrase needs at least {PASS_MIN} characters.")
        if len(pp) > PASS_MAX:
            raise TgcError("vault_pass_long", "The passphrase is too long.")
        s = secrets.token_bytes(16)
        kek = _kek_passphrase(pp, s)
        return TgcVaultKey(profile_key=profile_key, kind=kind, label=_clean_label(label, kind),
                           salt=_b64(s), wrapped=seal(kek, dk))
    if kind == "passkey":
        try:
            s = _unb64(salt or "")
            cid = _unb64(credential_id or "")
            secret = _unb64(prf or "")
        except Exception:
            raise TgcError("vault_bad_passkey", "The passkey's answer could not be read.")
        if len(s) != 32 or not 16 <= len(cid) <= 1023:
            raise TgcError("vault_bad_passkey", "The passkey's answer could not be read.")
        kek = _kek_passkey(secret)
        cid_txt = base64.urlsafe_b64encode(cid).rstrip(b"=").decode()
        return TgcVaultKey(profile_key=profile_key, kind=kind, label=_clean_label(label, kind),
                           credential_id=cid_txt, salt=_b64(s), wrapped=seal(kek, dk))
    raise TgcError("vault_bad_kind", "Unknown way to open the lock.")


def add_key(db: Session, profile_key: str, kind: str, **way) -> TgcVaultKey:
    """The first way in CREATES the lock (a fresh vault key, the lock left
    OPEN — the person just proved it — and an existing connection sealed
    with it). A further way needs the lock open: it wraps the same key."""
    v = vault(db, profile_key)
    have = keys(db, profile_key) if v else []
    if v is not None and have:
        if not v.open_sealed:
            raise TgcError("locked", "Open the lock first; a new way in wraps the key the open lock holds.")
        if len(have) >= MAX_KEYS:
            raise TgcError("vault_too_many", "Remove a way in before adding another.")
        if kind == "passkey":
            cid = way.get("credential_id")
            if cid and any(k.credential_id and k.credential_id == cid.rstrip("=") for k in have):
                raise TgcError("vault_dup", "This passkey is already a way in.")
        dk = key_for(db, profile_key)
        k = _new_key(profile_key, kind, dk, **way)
        db.add(k)
        db.flush()
        return k
    # no lock yet (or a vault row left with no way in) — a new vault key
    dk = secrets.token_bytes(32)
    if v is None:
        v = TgcVault(profile_key=profile_key)
        db.add(v)
    k = _new_key(profile_key, kind, dk, **way)
    db.add(k)
    db.flush()
    acc = db.query(TgcAccount).filter(TgcAccount.profile_key == profile_key).first()
    if acc is not None and is_vault_sealed(acc.session_sealed):
        # sealed with a lost key (a reset vault): nothing can open it any more
        acc.session_sealed = None
        acc.entities = None
        if acc.status == "connected":
            acc.status = "revoked"
    _set_open(v, dk, k.id)
    _adopt(db, profile_key, dk)
    return k


def remove_key(db: Session, profile_key: str, key_id: int) -> TgcVaultKey:
    k = db.get(TgcVaultKey, key_id)
    if k is None or k.profile_key != profile_key:
        raise TgcError("vault_no_key", "No such way in.")
    if len(keys(db, profile_key)) <= 1:
        raise TgcError("vault_last_key", "The last way in cannot be removed — the lock would be lost.")
    v = vault(db, profile_key)
    if v is not None and v.opened_with == key_id:
        v.opened_with = None
    db.delete(k)
    return k


def open_lock(db: Session, profile_key: str, *, key_id: Optional[int] = None, prf: Optional[str] = None,
              passphrase: Optional[str] = None) -> TgcVaultKey:
    """Prove one way in → the lock stays OPEN until the person closes it.
    Wrong answers are slowed down: FAILS_ALLOWED in a row, then FAIL_WAIT."""
    v = vault(db, profile_key)
    have = keys(db, profile_key) if v else []
    if v is None or not have:
        raise TgcError("vault_none", "There is no lock to open yet.")
    if v.wait_until and v.wait_until > _now():
        secs = int((v.wait_until - _now()).total_seconds()) + 1
        raise TgcError("vault_wait", "Too many wrong answers; wait a little.", seconds=secs)
    hit: Optional[TgcVaultKey] = None
    dk: Optional[bytes] = None
    if passphrase is not None:
        for k in have:
            if k.kind != "passphrase":
                continue
            raw = unseal(_kek_passphrase(passphrase, base64.b64decode(k.salt)), k.wrapped)
            if raw is not None and len(raw) == 32:
                hit, dk = k, raw
                break
    elif prf is not None and key_id is not None:
        k = next((x for x in have if x.id == key_id and x.kind == "passkey"), None)
        if k is not None:
            try:
                raw = unseal(_kek_passkey(_unb64(prf)), k.wrapped)
            except TgcError:
                raw = None
            except Exception:
                raw = None
            if raw is not None and len(raw) == 32:
                hit, dk = k, raw
    else:
        raise TgcError("vault_bad_kind", "Name a passkey or type the passphrase.")
    if hit is None or dk is None:
        v.fails = (v.fails or 0) + 1
        if v.fails >= FAILS_ALLOWED:
            v.fails = 0
            v.wait_until = _now() + FAIL_WAIT
        raise TgcError("vault_wrong", "That did not open the lock.")
    _set_open(v, dk, hit.id)
    hit.last_used_at = _now()
    _adopt(db, profile_key, dk)
    return hit


def close_lock(db: Session, profile_key: str) -> bool:
    """Wipe the readable key. Returns whether it was open."""
    v = vault(db, profile_key)
    if v is None:
        return False
    was = bool(v.open_sealed)
    v.open_sealed = None
    v.opened_with = None
    if was:
        v.closed_at = _now()
    return was


def reset(db: Session, profile_key: str) -> None:
    """Forget the lock — every way in and the key. Only with no Telegram
    account stored: what the key sealed would be lost with it."""
    acc = db.query(TgcAccount).filter(TgcAccount.profile_key == profile_key).first()
    if acc is not None and acc.session_sealed:
        raise TgcError("vault_has_account", "Disconnect the Telegram account first; the lock guards it.")
    for k in keys(db, profile_key):
        db.delete(k)
    v = vault(db, profile_key)
    if v is not None:
        db.delete(v)
