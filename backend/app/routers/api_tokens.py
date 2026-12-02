"""«API» (/tokens): tokens for the external read API, per profile and per
endpoint (per API 2026-11-27, per endpoint 2026-12-01), and each API's manual
as a PDF or a Markdown file.

Whoever MANAGES the page (the owners alone, `api_tokens.manages`) sees every
token, gives profiles their endpoints on «Profillar» and makes tokens for them;
a profile with endpoints sees its own tokens, makes new ones for itself within
its endpoints, copies them again at any time and revokes them.
services/api_tokens.py is the model; routers/ext_api.py is what a token opens.
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import identity
from app.database import get_db
from app.identity import parse_profile_key
from app.models import ApiToken
from app.permissions import require_page
from app.services import action_log, admin_guard, api_tokens, assistant_documents, ext_api_manual
from app.xlsx_delivery import deliver_file

router = APIRouter(prefix="/api/api-tokens", tags=["api-tokens"])


def _refuse(status: int, code: str, message: str):
    return HTTPException(status_code=status, detail={"code": code, "message": message})


def _mine(db: Session, payload: dict):
    return int(payload["sub"]), identity.viewer_profile_key(db, payload)


def _owner_act(db: Session, payload: dict):
    """What an owner does here is an `owner.*` row in «Jurnal» — hidden from
    every other admin (routers/logs._owners_hidden); anyone else's stays plain."""
    return "owner.api" if api_tokens.manages(db, payload) else None


def _manager(db: Session, payload: dict) -> None:
    if not api_tokens.manages(db, payload):
        raise _refuse(403, "not_allowed", "Only an admin manages API access.")


def _row(r: ApiToken, tid: int, key: Optional[str], imp: bool) -> dict:
    mine = api_tokens.is_mine(r, tid, key)
    role, _ref = parse_profile_key(r.owner_key) if r.owner_key else ("admin", None)
    return {
        "id": r.id, "name": r.name, "prefix": r.prefix, "owner": r.owner_name,
        "owner_key": r.owner_key, "owner_role": role,
        "mine": mine,
        # only the owner copies it again — never inside a «log in as» session
        "copyable": mine and not imp and bool(r.sealed),
        "endpoints": list(api_tokens.endpoints_of(r)),
        "made_by": r.made_by,
        "created_at": r.created_at.isoformat(), "expires_at": r.expires_at.isoformat(),
        "last_used_at": r.last_used_at.isoformat() if r.last_used_at else None,
        "state": api_tokens.state(r), "never": api_tokens.never(r),
    }


@router.get("")
def list_tokens(payload: dict = Depends(require_page(api_tokens.PAGE)), db: Session = Depends(get_db)):
    """The caller's own tokens; a manager sees everybody's. Revoked ones are gone."""
    tid, key = _mine(db, payload)
    manages = api_tokens.manages(db, payload)
    rows = (db.query(ApiToken).filter(ApiToken.revoked_at.is_(None))
            .order_by(ApiToken.created_at.desc()).all())
    if not manages:
        rows = [r for r in rows if api_tokens.is_mine(r, tid, key)]
    imp = bool(payload.get("imp"))
    return {"tokens": [_row(r, tid, key, imp) for r in rows],
            "tabs": list(api_tokens.tabs_for(db, payload)),
            "endpoints": list(api_tokens.endpoints_for(db, payload)),
            "apis": [{"key": k, "endpoints": list(v)} for k, v in api_tokens.APIS.items()],
            "manages": manages,
            "base_url": ext_api_manual.BASE_URL, "days": list(api_tokens.DAYS)}


class TokenIn(BaseModel):
    name: str
    days: int
    # Omitted (a tab from before 2026-11-27): every endpoint the maker has.
    endpoints: Optional[list[str]] = None
    # FOR other profiles (managers only): their keys — they are granted the
    # token's endpoints. `tabs` is what a tab from before 1 Dec still sends; unread.
    profiles: Optional[list[str]] = Field(default=None, max_length=200)
    tabs: Optional[list[str]] = None


def _active_count(db: Session, key: Optional[str]) -> int:
    return sum(1 for r in db.query(ApiToken).filter(
        ApiToken.owner_key == key, ApiToken.revoked_at.is_(None)).all()
        if api_tokens.state(r) == "active")


@router.post("")
def create_token(body: TokenIn, payload: dict = Depends(require_page(api_tokens.PAGE)),
                 db: Session = Depends(get_db)):
    name = body.name.strip()[:80]
    if not name:
        raise _refuse(400, "no_name", "Name the token.")
    if body.days not in api_tokens.DAYS:
        raise _refuse(400, "bad_days", "Pick 30, 90 or 365 days, or 0 for never.")

    if body.profiles:
        return _create_for_others(db, payload, body, name)

    tid, key = _mine(db, payload)
    allowed = api_tokens.endpoints_for(db, payload)
    if not allowed:
        raise _refuse(403, "no_tabs", "No endpoint is open to this profile.")
    endpoints = api_tokens.clean_endpoints(
        body.endpoints if body.endpoints is not None else allowed, allowed)
    if not endpoints:
        raise _refuse(400, "no_endpoints", "Pick at least one endpoint.")
    if _active_count(db, key) >= api_tokens.MAX_ACTIVE:
        raise _refuse(409, "too_many", f"At most {api_tokens.MAX_ACTIVE} active tokens — revoke one first.")
    own = set(api_tokens.endpoints_for_key(db, key))
    if not api_tokens.is_admin_key(key) and api_tokens.manages(db, payload) and not set(endpoints) <= own:
        # a non-admin manager's own token lives by their profile's endpoints too
        api_tokens.set_access(db, key, set(endpoints) | own, payload.get("full_name"))
    token, row = api_tokens.mint(db, payload, name, body.days, endpoints)
    action_log.enrich(action=_owner_act(db, payload), target_kind="apitoken", target_id=str(row.id), target_name=name,
                      details=[("endpoints", ", ".join(endpoints))])
    return {"token": token, **_row(row, tid, key, bool(payload.get("imp")))}


def _target_profile(db: Session, key: str) -> str:
    """A profile a manager may give API access to: any existing one — a regular
    admin's included — but a profile that already has every endpoint. Its name."""
    role, ref = parse_profile_key(key)
    if not role or not ref:
        raise _refuse(400, "bad_profile", f"Unknown profile: {key}")
    if role == "admin" and admin_guard.holders_of_admin_profile(db, ref) & admin_guard.owners(db):
        raise _refuse(400, "admin_profile", "This profile already has every endpoint.")
    name = identity.profile_display_name(db, key)
    if not name:
        raise _refuse(400, "bad_profile", f"Unknown profile: {key}")
    return name


def _create_for_others(db: Session, payload: dict, body: TokenIn, name: str) -> dict:
    _manager(db, payload)
    endpoints = api_tokens.clean_endpoints(body.endpoints or (), api_tokens.ENDPOINT_API)
    if not endpoints:
        raise _refuse(400, "no_endpoints", "Pick at least one endpoint.")
    keys = list(dict.fromkeys(body.profiles or []))
    names = {k: _target_profile(db, k) for k in keys}
    full = [names[k] for k in keys if _active_count(db, k) >= api_tokens.MAX_ACTIVE]
    if full:
        raise _refuse(409, "too_many", f"At most {api_tokens.MAX_ACTIVE} active tokens: {', '.join(full)}")
    by = payload.get("full_name")
    made = []
    for k in keys:
        # the profile is granted the token's endpoints, on top of what it had
        api_tokens.set_access(db, k, set(endpoints) | set(api_tokens.endpoints_for_key(db, k)), by)
        _token, row = api_tokens.mint(db, payload, name, body.days, endpoints,
                                      owner_key=k, owner_name=names[k])
        made.append({"id": row.id, "profile": k, "owner": names[k]})
    action_log.enrich(action=_owner_act(db, payload), target_kind="apitoken", target_id=",".join(str(m["id"]) for m in made),
                      target_name=name,
                      details=[("profiles", ", ".join(names[k] for k in keys)),
                               ("endpoints", ", ".join(endpoints))])
    return {"made": made}


@router.post("/{token_id}/reveal")
def reveal_token(token_id: int, payload: dict = Depends(require_page(api_tokens.PAGE)),
                 db: Session = Depends(get_db)):
    """The token in the clear again — for its owner only, never inside a «log
    in as» session (an admin may open any non-admin profile)."""
    tid, key = _mine(db, payload)
    row = db.get(ApiToken, token_id)
    if row is None or row.revoked_at is not None or not api_tokens.is_mine(row, tid, key):
        raise _refuse(404, "no_token", "No such token.")
    if payload.get("imp"):
        raise _refuse(403, "impersonated", "Only the token's owner can copy it.")
    token = api_tokens.reveal(row)
    if not token:
        raise _refuse(409, "not_sealed", "This token was made before it could be shown again — make a new one.")
    action_log.enrich(action=_owner_act(db, payload), target_kind="apitoken", target_id=str(row.id), target_name=row.name)
    return {"token": token}


@router.delete("/{token_id}")
def revoke_token(token_id: int, payload: dict = Depends(require_page(api_tokens.PAGE)),
                 db: Session = Depends(get_db)):
    tid, key = _mine(db, payload)
    row = db.get(ApiToken, token_id)
    mine = row is not None and api_tokens.is_mine(row, tid, key)
    if row is None or row.revoked_at is not None or not (mine or api_tokens.manages(db, payload)):
        raise _refuse(404, "no_token", "No such token.")
    if not mine and row.owner_key:
        role, ref = parse_profile_key(row.owner_key)
        admin_guard.guard_admin_profile(db, payload, role, ref)
    row.revoked_at = api_tokens._now()
    db.commit()
    action_log.enrich(action=_owner_act(db, payload), target_kind="apitoken", target_id=str(row.id), target_name=row.name)
    return {"ok": True}


# ── «Profillar»: who has the page and which endpoints ────────────────────────

def _access_list(db: Session) -> list[dict]:
    counts: dict[str, int] = {}
    for r in db.query(ApiToken).filter(ApiToken.revoked_at.is_(None)).all():
        if r.owner_key and api_tokens.state(r) == "active":
            counts[r.owner_key] = counts.get(r.owner_key, 0) + 1
    out = []
    for key, eps in api_tokens.access_rows(db, every=True).items():
        role, _ref = parse_profile_key(key)
        out.append({"key": key, "name": identity.profile_display_name(db, key) or key,
                    "role": role, "endpoints": list(eps), "tabs": list(api_tokens.apis_of(eps)),
                    "tokens": counts.get(key, 0)})
    return sorted(out, key=lambda r: (r["name"] or "").lower())


@router.get("/access")
def list_access(payload: dict = Depends(require_page(api_tokens.PAGE)), db: Session = Depends(get_db)):
    _manager(db, payload)
    api_tokens.forget_access()
    return {"profiles": _access_list(db)}


class AccessIn(BaseModel):
    profiles: list[str] = Field(min_length=1, max_length=200)
    endpoints: Optional[list[str]] = None
    tabs: list[str] = []  # a tab from before 1 Dec: every endpoint of these APIs
    mode: str = "add"     # add: these endpoints join the profile's · set: the profile has exactly these


@router.put("/access")
def put_access(body: AccessIn, payload: dict = Depends(require_page(api_tokens.PAGE)),
               db: Session = Depends(get_db)):
    _manager(db, payload)
    asked = body.endpoints if body.endpoints is not None \
        else [e for t in body.tabs for e in api_tokens.APIS.get(t, ())]
    eps = api_tokens.clean_endpoints(asked, api_tokens.ENDPOINT_API)
    if body.mode not in ("add", "set") or (body.mode == "add" and not eps):
        raise _refuse(400, "no_endpoints", "Pick at least one endpoint.")
    keys = list(dict.fromkeys(body.profiles))
    names = {k: _target_profile(db, k) for k in keys}
    by = payload.get("full_name")
    for k in keys:
        now = set(eps) | (set(api_tokens.endpoints_for_key(db, k)) if body.mode == "add" else set())
        api_tokens.set_access(db, k, now, by)
    action_log.enrich(action=_owner_act(db, payload), target_kind="apiaccess", target_id=",".join(keys),
                      target_name=", ".join(names.values()),
                      details=[("endpoints", ", ".join(eps) or "—"), ("mode", body.mode)])
    return {"profiles": _access_list(db)}


@router.delete("/access/{key}")
def remove_access(key: str, payload: dict = Depends(require_page(api_tokens.PAGE)),
                  db: Session = Depends(get_db)):
    """The profile leaves «Profillar»: its page closes and its tokens stop
    (they come back if it is added again before they expire)."""
    _manager(db, payload)
    name = identity.profile_display_name(db, key) or key
    api_tokens.set_access(db, key, (), payload.get("full_name"))
    action_log.enrich(action=_owner_act(db, payload), target_kind="apiaccess", target_id=key, target_name=name)
    return {"profiles": _access_list(db)}


@router.get("/profiles")
def profile_tree(payload: dict = Depends(require_page(api_tokens.PAGE)), db: Session = Depends(get_db)):
    """The role → profile tree the pickers list (the broadcast picker's, with
    the PROFILE as the leaf; the owners' own admin profiles are left out)."""
    _manager(db, payload)
    from app.routers.broadcast import _profile_holders
    own = set(admin_guard.owners(db))
    return {"tree": [{
        "role": b["role"],
        "profiles": [{"key": p["key"], "name": p["name"], "shift": p.get("shift"),
                      "unit": p.get("unit"), "unit_id": p.get("unit_id"),
                      "users": [{"telegram_id": t} for t in p["user_ids"]]}
                     for p in b["profiles"]
                     if not (b["role"] == "admin" and own & set(p["user_ids"]))],
    } for b in _profile_holders(db)]}


@router.get("/reference")
def reference(part: str = Query(...), lang: str = Query("ru"),
              payload: dict = Depends(require_page(api_tokens.PAGE)), db: Session = Depends(get_db)):
    """One API's endpoints, fields, parameters and errors for the page's tab —
    the manual's words (`ext_api_manual.reference`), only for an API this
    profile has, like the manual's `part`."""
    if part not in ext_api_manual.PARTS:
        raise _refuse(400, "bad_part", "production or equipment.")
    if part not in api_tokens.tabs_for(db, payload):
        raise _refuse(403, "no_tab", "This API is not open to this profile.")
    return ext_api_manual.reference(lang, part)


@router.get("/manual")
def manual(request: Request, lang: str = Query("ru"), format: str = Query("pdf"),  # noqa: A002
           part: Optional[str] = Query(None),
           payload: dict = Depends(require_page(api_tokens.PAGE)), db: Session = Depends(get_db)):
    """The manual in `lang`, as `pdf` or `md` — downloaded in a browser, sent
    to the caller's chat inside Telegram (xlsx_delivery). `part` is one API —
    the page's tab (`ext_api_manual.PARTS`); without it, every endpoint."""
    if format not in ("pdf", "md"):
        raise _refuse(400, "bad_format", "pdf or md.")
    if part is not None and part not in ext_api_manual.PARTS:
        raise _refuse(400, "bad_part", "production or equipment.")
    if part is not None and part not in api_tokens.tabs_for(db, payload):
        raise _refuse(403, "no_tab", "This API is not open to this profile.")
    doc = ext_api_manual.manual(lang, part)
    ext, mime, data = assistant_documents.build(
        format, doc["title"], doc["subtitle"], assistant_documents.normalise(doc["blocks"]))
    return deliver_file(request, payload, f"safia-ims-api-{part + '-' if part else ''}{doc['lang']}.{ext}", data, mime,
                        caption=doc["title"])
