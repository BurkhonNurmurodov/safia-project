"""THE Hub connection — the task sync with Safia's «Пищевая безопасность и Халяль»
Hub (docs/hub-sync.md; the agreed contract, version 4, is
docs/plan-hub-sync-contract.md). The IMS is the contract's «Partner app».

Phase 1, built here: the CONNECTION only.

- **Key A** — the key the Hub presents when it calls us. We make it (43
  URL-safe characters) the first time the card is opened, keep it SEALED in
  ``app_settings`` and show it on the card to be handed over. A rotation keeps
  two keys alive at once (current and next), as the contract asks.
- **Key B** — the key the Hub issued for our calls to it. Pasted on the card,
  sealed, shown (the operator's ruling on integration tokens, docs/tasker.md).
- **The Hub's address** — https only, the contract's fixed path, never a
  local or private address, redirects not followed: it decides where key B goes.
- **The test** — our call to the Hub's ``GET /directory`` with key B.
- **Our directory** — ``directory`` is what ``GET /directory`` publishes, and
  ``match_key`` is the one fold an incoming name will be matched with.

Nothing here stores a Hub task yet: ``POST /events`` answers 503 until the sync
engine exists (a 200 would claim a change was saved).
"""
from __future__ import annotations

import hmac
import ipaddress
import json
import logging
import secrets
import time
from datetime import datetime, timezone
from typing import Any, Optional
from urllib.parse import urlsplit

import httpx
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.services.tasker import clean_token, token_problem
from app.services.verifix import _get, _put

log = logging.getLogger(__name__)

API_PATH = "/hub/api/partner-sync/v1"     # the Hub's, fixed by the contract
OUR_PATH = "/api/ext/hub-sync/v1"         # ours — /api/ext/ has no Telegram session

K_BASE = "hub_base"
K_KEY_OUT = "hub_key_out"                 # key B, SEALED
K_KEY_IN = "hub_key_in"                   # key A, SEALED
K_KEY_IN_NEXT = "hub_key_in_next"         # key A's successor during a rotation, SEALED
K_LAST_TEST = "hub_last_test"             # JSON
K_LAST_IN = "hub_last_in"                 # JSON: the Hub's last accepted call

TEST_TIMEOUT_S = 20.0

# Who our directory lists, most senior first: a person on several profiles is
# listed once, under the first of them.
TITLES = {
    "admin": "Администратор",
    "top-manager": "Топ-менеджер",
    "shift-manager": "Начальник смены",
    "brigadir": "Бригадир",
    "leader": "Лидер",
}


# ── the Hub's address ─────────────────────────────────────────────────────────

def _private_host(host: str) -> bool:
    if host == "localhost" or host.endswith(".localhost") or host.endswith(".local"):
        return True
    try:
        ip = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        return False
    return not ip.is_global


def norm_base(raw: Optional[str]) -> Optional[str]:
    """The Hub's base URL, or None when blank. Raises ValueError for anything
    that is not https on a public host with the contract's path (the host
    alone, or the full address, may be pasted)."""
    s = (raw or "").strip().rstrip("/")
    if not s:
        return None
    if "://" not in s:
        s = "https://" + s
    try:
        u = urlsplit(s)
        port = u.port
    except ValueError:
        raise ValueError("not an address")
    host = (u.hostname or "").lower()
    if u.scheme != "https":
        raise ValueError("the Hub's address must be https")
    if not host or u.username or u.password or u.query or u.fragment:
        raise ValueError("not an address")
    if u.path.rstrip("/") not in ("", API_PATH):
        raise ValueError(f"the address must end in {API_PATH}")
    if _private_host(host):
        raise ValueError("a local or private address cannot be the Hub")
    return f"https://{host}{f':{port}' if port and port != 443 else ''}{API_PATH}"


# ── the keys ──────────────────────────────────────────────────────────────────

def _open(db: Session, key: str) -> tuple[bool, Optional[str]]:
    """(stored, plain) — plain is None when nothing is stored or the seal no longer opens."""
    from app.web_auth import open_password
    sealed = _get(db, key)
    return bool(sealed), (open_password(sealed) if sealed else None)


def _new_key() -> str:
    return secrets.token_urlsafe(32)


def ensure_key_in(db: Session) -> None:
    """Key A exists from the first time the card is opened. Two admins opening
    it at once: the second insert loses on the primary key and reads the first's."""
    from app.web_auth import seal_password
    if _get(db, K_KEY_IN):
        return
    try:
        _put(db, K_KEY_IN, seal_password(_new_key()))
        db.commit()
    except IntegrityError:
        db.rollback()


def typed_key(raw: str) -> str:
    """A key A the Hub issued and an admin typed in (the operator, 2026-12-10:
    the Hub sends its own PARTNER_SYNC_KEY_OUT): printable, no spaces, long enough."""
    k = (raw or "").strip()
    if not 24 <= len(k) <= 300 or not all(33 <= ord(c) <= 126 for c in k):
        raise ValueError("A key of 24–300 printable characters without spaces is expected.")
    return k


def rotate(db: Session, action: str, key: Optional[str] = None) -> str:
    """``next`` makes a successor (both keys open the door) — generated, or the
    Hub's own key when ``key`` is typed; ``promote`` makes the successor THE key
    (the old one stops), ``cancel`` drops the successor."""
    from app.web_auth import seal_password
    if action == "next":
        _put(db, K_KEY_IN_NEXT, seal_password(typed_key(key) if key else _new_key()))
    elif action == "promote":
        nxt = _get(db, K_KEY_IN_NEXT)
        if not nxt:
            raise ValueError("there is no next key to switch to")
        _put(db, K_KEY_IN, nxt)
        _put(db, K_KEY_IN_NEXT, None)
    elif action == "cancel":
        _put(db, K_KEY_IN_NEXT, None)
    else:
        raise ValueError("unknown action")
    db.commit()
    return action


def key_matches(db: Session, presented: Optional[str]) -> Optional[str]:
    """Which of our keys was presented — "current" / "next" — or None. Fails
    closed: no key stored, a seal that no longer opens, or nothing presented
    never matches."""
    if not presented:
        return None
    given = presented.encode()
    found = None
    for name, k in (("current", K_KEY_IN), ("next", K_KEY_IN_NEXT)):
        _, plain = _open(db, k)
        # Both compared every time, so the answer's timing says nothing about which.
        if plain and hmac.compare_digest(plain.encode(), given) and found is None:
            found = name
    return found


# ── the stored connection ─────────────────────────────────────────────────────

def _json(db: Session, key: str) -> Optional[dict]:
    raw = _get(db, key)
    try:
        return json.loads(raw) if raw else None
    except ValueError:
        return None


def config(db: Session) -> dict:
    ensure_key_in(db)
    _, key_in = _open(db, K_KEY_IN)
    next_set, key_next = _open(db, K_KEY_IN_NEXT)
    out_set, key_out = _open(db, K_KEY_OUT)
    try:
        base = norm_base(_get(db, K_BASE))
    except ValueError:
        base = None
    return {
        "our_path": OUR_PATH,
        "key_in": key_in,
        "key_in_next": key_next if next_set else None,
        "base": base,
        "key_out": key_out,
        "key_out_set": out_set,
        # A sealed key that no longer opens must be pasted again — say so.
        "key_out_readable": (key_out is not None) if out_set else None,
        "last_test": _json(db, K_LAST_TEST),
        "last_in": _json(db, K_LAST_IN),
    }


def save(db: Session, *, base: Optional[str] = None, key_out: Optional[str] = None,
         clear_key_out: bool = False) -> dict:
    """``None`` leaves a field alone. Returns what changed for the action
    register — key B's LENGTH, never the key."""
    from app.web_auth import seal_password
    changed: dict[str, Any] = {}
    if base is not None:
        new = norm_base(base)
        try:
            old = norm_base(_get(db, K_BASE))
        except ValueError:
            old = None
        if new != old:
            _put(db, K_BASE, new)
            changed["base"] = (old, new)
    if clear_key_out:
        if _get(db, K_KEY_OUT):
            _put(db, K_KEY_OUT, None)
            changed["key_out"] = "cleared"
    elif key_out:
        key_out = clean_token(key_out)
        problem = token_problem(key_out)
        if problem:
            raise ValueError(problem.replace("token", "key"))
        _put(db, K_KEY_OUT, seal_password(key_out))
        changed["key_out"] = len(key_out)
    if changed:
        _put(db, K_LAST_TEST, None)
    db.commit()
    return changed


_noted: dict[str, float] = {}


def note_call(db: Session, path: str, key: str) -> None:
    """Remember the Hub's last ACCEPTED call (the card shows that it reached us).
    At most one write a minute per path; a refused call writes nothing."""
    now = time.monotonic()
    if now - _noted.get(path, -1e9) < 60:
        return
    _noted[path] = now
    try:
        _put(db, K_LAST_IN, json.dumps({
            "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "path": path, "key": key}))
        db.commit()
    except Exception:  # noqa: BLE001 — a note must never fail the Hub's call
        db.rollback()
        log.exception("hub: could not note the Hub's call")


# ── our directory ─────────────────────────────────────────────────────────────

def match_key(name: Optional[str]) -> str:
    """The contract's name match: exact, ignoring case and repeated spaces."""
    return " ".join((name or "").split()).casefold()


def directory(db: Session) -> dict:
    """``GET /directory``: every person on an IMS profile who may be named on a
    task — admins, top- and shift-managers, brigadirs (a live unit's name) and
    leaders not ended — once each, as the IMS spells them (the canonical Latin
    name); their department is their plant. Guests are not listed."""
    from app.models import Factory, Manager, RoleProfile

    plants = {f.id: (f.name_ru or f.name_uz or f.code)
              for f in db.query(Factory).filter(Factory.archived.is_(False)).order_by(Factory.sort_order, Factory.id)}
    units = db.query(Manager.id, Manager.name, Manager.factory_id).filter(Manager.archived.is_(False)).all()
    unit_plant = {u.id: u.factory_id for u in units}

    rows: list[tuple[str, str, Optional[int]]] = []
    profiles = (db.query(RoleProfile.role, RoleProfile.name, RoleProfile.factory_id, RoleProfile.manager_id)
                .filter(RoleProfile.role.in_([r for r in TITLES if r != "brigadir"]),
                        RoleProfile.ended_on.is_(None)).all())
    for role in TITLES:
        if role == "brigadir":
            rows += [(role, u.name, u.factory_id) for u in units]
        else:
            rows += [(role, p.name, p.factory_id or unit_plant.get(p.manager_id))
                     for p in profiles if p.role == role]

    people, seen = [], set()
    for role, name, plant in rows:
        name = " ".join((name or "").split())
        if not name or match_key(name) in seen:
            continue
        seen.add(match_key(name))
        people.append({"name": name, "department": plants.get(plant, ""), "title": TITLES[role]})
    people.sort(key=lambda p: match_key(p["name"]))
    return {"people": people, "departments": [{"name": n} for n in plants.values()]}


# ── the test: our call to the Hub ─────────────────────────────────────────────

def run_test(db: Session, by: str) -> dict:
    """Call the Hub's ``GET /directory`` with key B and keep what it said."""
    started = time.monotonic()
    res: dict[str, Any] = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "by": by}
    try:
        base = norm_base(_get(db, K_BASE))
    except ValueError:
        base = None
    out_set, key = _open(db, K_KEY_OUT)
    res["base"] = base
    if not base:
        res.update(ok=False, code="no_base")
    elif not out_set:
        res.update(ok=False, code="no_key")
    elif key is None:
        res.update(ok=False, code="unreadable")
    else:
        try:
            r = httpx.get(f"{base}/directory", headers={"Authorization": f"Bearer {key}"},
                          timeout=TEST_TIMEOUT_S, follow_redirects=False)
            res["status"] = r.status_code
            if r.status_code == 200:
                try:
                    body = r.json()
                    res.update(ok=True, code="ok", people=len(body.get("people") or []),
                               departments=len(body.get("departments") or []))
                except (ValueError, AttributeError):
                    res.update(ok=False, code="shape")
            else:
                code = {401: "unauthorized", 404: "not_found", 429: "rate_limited"}.get(r.status_code)
                if not code:
                    code = "redirect" if 300 <= r.status_code < 400 else "status"
                try:
                    msg = (r.json().get("error") or {}).get("message")
                except (ValueError, AttributeError):
                    msg = None
                res.update(ok=False, code=code, message=(msg or "")[:300] or None)
        except httpx.TimeoutException:
            res.update(ok=False, code="timeout")
        except httpx.HTTPError as exc:
            res.update(ok=False, code="network", message=type(exc).__name__)
    res["ms"] = int((time.monotonic() - started) * 1000)
    _put(db, K_LAST_TEST, json.dumps(res))
    db.commit()
    return res


# ── what the tasks page reads from the Hub ────────────────────────────────────

DIR_TTL_S = 600                          # the Hub's directory, kept 10 minutes
DIR_RETRY_S = 60                         # a failed read is tried again after a minute
_dir_cache: dict[str, Any] = {"at": -1e9, "data": None, "ok": False}


def _hub_get(db: Session, path: str, timeout: float = 10.0) -> Optional[Any]:
    """GET one of the Hub's endpoints with key B: its JSON on a 200, else None."""
    try:
        base = norm_base(_get(db, K_BASE))
    except ValueError:
        base = None
    _, key = _open(db, K_KEY_OUT)
    if not base or not key:
        return None
    try:
        r = httpx.get(f"{base}{path}", headers={"Authorization": f"Bearer {key}"},
                      timeout=timeout, follow_redirects=False)
        return r.json() if r.status_code == 200 else None
    except (httpx.HTTPError, ValueError):
        return None


def hub_directory(db: Session) -> dict:
    """The Hub's people and departments for the tasks page's pickers — the
    names a task sends must be spelled as the Hub spells them. The last good
    read is kept; `ok` False says it could not be refreshed."""
    now = time.monotonic()
    wait = DIR_TTL_S if _dir_cache["ok"] else DIR_RETRY_S
    if now - _dir_cache["at"] < wait and _dir_cache["data"] is not None:
        return {**_dir_cache["data"], "ok": _dir_cache["ok"]}
    body = _hub_get(db, "/directory")
    _dir_cache["at"] = now
    if isinstance(body, dict):
        people = [{"name": p["name"].strip(), "department": str(p.get("department") or "")[:300],
                   "title": str(p.get("title") or "")[:300]}
                  for p in body.get("people") or [] if isinstance(p, dict)
                  and isinstance(p.get("name"), str) and p["name"].strip()]
        deps = [{"name": d["name"].strip()} for d in body.get("departments") or []
                if isinstance(d, dict) and isinstance(d.get("name"), str) and d["name"].strip()]
        _dir_cache.update(data={"people": people, "departments": deps}, ok=True)
    else:
        _dir_cache["ok"] = False
        if _dir_cache["data"] is None:
            _dir_cache["data"] = {"people": [], "departments": []}
    return {**_dir_cache["data"], "ok": _dir_cache["ok"]}


def file_link(db: Session, file_id: str) -> Optional[str]:
    """A link to one of the Hub's files that opens without a key for 15 minutes."""
    from urllib.parse import quote
    body = _hub_get(db, f"/files/{quote(file_id, safe='')}/link")
    url = body.get("url") if isinstance(body, dict) else None
    return url if isinstance(url, str) and url.startswith("https://") else None
