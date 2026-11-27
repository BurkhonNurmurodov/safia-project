"""The owners' screen (2026-11-27): switch rights OFF for one regular admin or
for every regular admin («*», later ones included). Lives as a view of the
Permissions tab that only an owner is offered (`owner` in /api/my-capabilities).

Anyone else gets 404 — the routes answer as if they did not exist. Writes are
recorded as `owner.rights` in «Jurnal», which hides every `owner.*` row from a
non-owner (routers/logs._owners_hidden). See docs/plan-owners.md.
"""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import CAPABILITIES, CAPABILITY_GROUPS, CAPABILITY_KEYS, _decode, _oauth2
from app.database import get_db
from app.identity import profile_key
from app.models import Admin, AdminBlock, RoleProfile
from app.services import action_log, admin_guard

router = APIRouter(prefix="/api/admin/rights", tags=["admin"])

# The «API» page is no page-view grant (it opens per profile), but an admin's
# sight of it can still be switched off — so it is offered here as one.
EXTRA = [{"key": "page.view.api", "group": "pages", "pages": ["api"], "tab": None,
          "scoped": False, "page": "api"}]
KEYS = set(CAPABILITY_KEYS) | {c["key"] for c in EXTRA}


def _owner(token: Annotated[str, Depends(_oauth2)], db: Session = Depends(get_db)) -> dict:
    payload = _decode(token)
    if not admin_guard.is_owner(db, payload):
        raise HTTPException(status_code=404, detail="Not Found")
    return payload


def _admins(db: Session) -> list[dict]:
    """Every regular admin (owners never appear: they cannot be blocked)."""
    own = admin_guard.owners(db)
    names = {p.id: p.name for p in db.query(RoleProfile).filter(RoleProfile.role == "admin")}
    out = [{"tid": str(a.telegram_id), "name": names.get(a.profile_id) or f"#{a.telegram_id}",
            "key": profile_key("admin", a.profile_id)}
           for a in db.query(Admin).all() if a.telegram_id not in own]
    return sorted(out, key=lambda r: r["name"].lower())


def _state(db: Session) -> dict:
    admin_guard.forget()
    rows = admin_guard.blocks(db)
    return {"admins": _admins(db),
            "capabilities": CAPABILITIES + EXTRA,
            "groups": CAPABILITY_GROUPS,
            "blocks": {k: sorted(v) for k, v in rows.items()}}


@router.get("")
def rights(db: Session = Depends(get_db), _: dict = Depends(_owner)):
    return _state(db)


class BlocksIn(BaseModel):
    target: str                                    # an admin's account id, or "*"
    caps: list[str] = Field(default_factory=list, max_length=1000)


@router.put("")
def set_rights(body: BlocksIn, db: Session = Depends(get_db), payload: dict = Depends(_owner)):
    """Replace the rights switched off for `target`."""
    admins = {a["tid"]: a["name"] for a in _admins(db)}
    if body.target != admin_guard.ALL and body.target not in admins:
        raise HTTPException(status_code=400, detail="Unknown admin")
    caps = sorted({c for c in body.caps if c in KEYS})
    db.query(AdminBlock).filter(AdminBlock.target == body.target).delete()
    by = payload.get("full_name")
    db.add_all([AdminBlock(target=body.target, capability=c, created_by=by) for c in caps])
    db.commit()
    admin_guard.forget()
    action_log.enrich(action="owner.rights", target_kind="rights", target_id=body.target,
                      target_name=admins.get(body.target, "*"),
                      details=[("count", len(caps))])
    return _state(db)
