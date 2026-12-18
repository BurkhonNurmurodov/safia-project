"""«Test profillar» — `/panel/test-profiles` (docs/test-profiles.md).

The test brigadir and the test leader are ordinary profiles on a hidden plant
(``factories.is_test``, ``app/test_world.py``). This card is how an admin
reaches them: the plant and its last build, «Qayta yaratish (hozir)», each
signable profile's browser login and a freshly generated password, and the
accounts it is attached to — a test profile joins an EXISTING account's
ordinary profile switcher, exactly like an approved registration.

An admin or the tab's grant (``admin.tab.test-profiles``). Every handler
reads in world ``all``: the test plant is hidden from ORM reads otherwise.
"""
import logging
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app import test_world, web_auth
from app.capabilities import require_tab
from app.database import get_db
from app.models import Admin, Cell, Factory, Manager, RoleProfile, TelegramUser, TelegramUserRole, WebCredential

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/test-profiles", tags=["test-profiles"])
_guard = require_tab("test-profiles")


def _seed():
    """The seed service, or None while it is not there (it is written apart)."""
    try:
        from app.services import test_world_seed
        return test_world_seed
    except ImportError:
        return None


def _plant(db: Session) -> Optional[Factory]:
    return db.query(Factory).filter(Factory.is_test.is_(True)).order_by(Factory.id).first()


def _signable(db: Session, plant: Optional[Factory]) -> tuple[Optional[Manager], Optional[RoleProfile]]:
    """The two profiles a person signs into: the test unit (its brigadir) and
    the unit's FIRST leader — the other leaders are data only."""
    if plant is None:
        return None, None
    unit = db.query(Manager).filter(Manager.factory_id == plant.id).order_by(Manager.id).first()
    if unit is None:
        return None, None
    leader = (db.query(RoleProfile)
              .filter(RoleProfile.role == "leader", RoleProfile.manager_id == unit.id)
              .order_by(RoleProfile.id).first())
    return unit, leader


def _target(db: Session, key: str) -> dict:
    """``key`` → the signable profile it names, or 404. Only the two signable
    profiles of the test plant — never any other profile on the platform."""
    unit, leader = _signable(db, _plant(db))
    if unit is not None and key == f"supervisor:{unit.id}":
        return {"kind": "brigadir", "key": key, "role": "supervisor", "role_id": unit.id,
                "full_name": unit.name, "unit": unit, "leader": None}
    if unit is not None and leader is not None and key == f"leader:{leader.id}":
        return {"kind": "leader", "key": key, "role": "leader", "role_id": unit.id,
                "full_name": leader.name, "unit": unit, "leader": leader}
    raise HTTPException(status_code=404, detail="not_a_test_profile")


def _row_q(db: Session, t: dict):
    q = db.query(TelegramUserRole).filter(TelegramUserRole.role == t["role"],
                                          TelegramUserRole.role_id == t["role_id"])
    if t["role"] == "leader":
        q = q.filter(TelegramUserRole.profile_key == t["key"])
    return q


def _holders(db: Session, t: dict) -> list[dict]:
    rows = _row_q(db, t).filter(TelegramUserRole.status == "approved").order_by(TelegramUserRole.id).all()
    tids = [r.telegram_id for r in rows]
    users = {u.telegram_id: u for u in db.query(TelegramUser).filter(TelegramUser.telegram_id.in_(tids or [-1]))}
    out = []
    for tid in tids:
        u = users.get(tid)
        out.append({"telegram_id": tid, "full_name": (u.full_name or u.tg_name) if u else None,
                    "username": u.username if u else None})
    return out


def _cells(db: Session, unit: Manager, leader: Optional[RoleProfile]) -> list[str]:
    q = db.query(Cell.verifix_code).filter(Cell.manager_id == unit.id)
    if leader is not None:
        q = q.filter(Cell.leader_id == leader.id)
    return [c for (c,) in q.order_by(Cell.verifix_code)]


def _profile(db: Session, t: dict) -> dict:
    cred = db.query(WebCredential).filter(WebCredential.profile_key == t["key"]).first()
    unit, leader = t["unit"], t["leader"]
    return {"kind": t["kind"], "key": t["key"], "name": t["full_name"],
            "unit": {"id": unit.id, "name": unit.name, "shift": unit.shift},
            "cells": _cells(db, unit, leader),
            "login": cred.username if cred else None,
            "login_enabled": bool(cred.enabled) if cred else None,
            "holders": _holders(db, t)}


def _state(db: Session) -> dict:
    plant = _plant(db)
    seed = _seed()
    build = None
    if seed is not None:
        try:
            build = seed.status(db)
        except Exception:  # noqa: BLE001 — the card still opens
            log.exception("test world: status could not be read")
    build = build if isinstance(build, dict) else ({} if build is None else {"summary": build})
    out = {"exists": plant is not None, "seed_ready": seed is not None,
           "plant": None, "profiles": [], "build": build,
           "built_at": build.get("built_at"), "summary": build.get("summary"),
           "running": bool(build.get("running"))}
    if plant is None:
        return out
    out["plant"] = {"id": plant.id, "code": plant.code,
                    "name": plant.name_uz or plant.name_ru or plant.code,
                    "names": {"uz": plant.name_uz, "uz_cyrl": plant.name_uz_cyrl,
                              "ru": plant.name_ru, "en": plant.name_en}}
    unit, leader = _signable(db, plant)
    if unit is not None:
        out["profiles"].append(_profile(db, _target(db, f"supervisor:{unit.id}")))
        if leader is not None:
            out["profiles"].append(_profile(db, _target(db, f"leader:{leader.id}")))
    return out


@router.get("")
def get_state(db: Session = Depends(get_db), _: dict = Depends(_guard)):
    with test_world.using(test_world.ALL):
        return _state(db)


def _need_seed():
    seed = _seed()
    if seed is None:
        raise HTTPException(status_code=503, detail="seed_unavailable")
    return seed


@router.post("/create")
def create(db: Session = Depends(get_db), _: dict = Depends(_guard)):
    """Make the plant, its unit, cells and people (idempotent), then fill
    them with mock data in the background."""
    with test_world.using(test_world.ALL):
        seed = _need_seed()
        seed.ensure_core(db)
        test_world.invalidate()
        test_world.ids(force=True)
        started = bool(seed.spawn_rebuild())
        return {**_state(db), "started": started}


@router.post("/reset")
def reset(db: Session = Depends(get_db), _: dict = Depends(_guard)):
    """Rebuild now — everything done in the test profiles since the last
    build is erased. ``started`` is false while a build already runs."""
    with test_world.using(test_world.ALL):
        seed = _need_seed()
        if _plant(db) is None:
            raise HTTPException(status_code=409, detail="no_test_plant")
        return {"started": bool(seed.spawn_rebuild())}


@router.get("/accounts")
def accounts(q: str = Query("", max_length=80), db: Session = Depends(get_db), _: dict = Depends(_guard)):
    """Existing approved Telegram accounts to attach a test profile to —
    searched on the server, 20 at most."""
    with test_world.using(test_world.ALL):
        term = (q or "").strip()
        approved = (db.query(TelegramUserRole.telegram_id)
                    .filter(TelegramUserRole.status == "approved"))
        admins = db.query(Admin.telegram_id)
        query = db.query(TelegramUser).filter(or_(TelegramUser.telegram_id.in_(approved),
                                                  TelegramUser.telegram_id.in_(admins)))
        if term:
            like = f"%{term.lstrip('@')}%"
            conds = [TelegramUser.full_name.ilike(like), TelegramUser.tg_name.ilike(like),
                     TelegramUser.username.ilike(like)]
            if term.isdigit():
                conds.append(TelegramUser.telegram_id == int(term))
            query = query.filter(or_(*conds))
        rows = query.order_by(TelegramUser.full_name).limit(20).all()
        return [{"telegram_id": u.telegram_id, "full_name": u.full_name or u.tg_name,
                 "username": u.username} for u in rows]


class AttachIn(BaseModel):
    key: str
    telegram_id: int


@router.post("/attach")
def attach(body: AttachIn, db: Session = Depends(get_db), _: dict = Depends(_guard)):
    """Add the test profile to an account's ordinary profile switcher — an
    approved registration row, as the bot and the Users tab write one.
    Idempotent. Nothing is DM'd."""
    with test_world.using(test_world.ALL):
        t = _target(db, body.key)
        user = db.query(TelegramUser).filter(TelegramUser.telegram_id == body.telegram_id).first()
        # An admin's own account holds no registration row (the admin profile
        # is the `admins` table) — and attaching to it is the usual case.
        is_admin = db.query(Admin.id).filter(Admin.telegram_id == body.telegram_id).first()
        has_role = is_admin or (user is not None and db.query(TelegramUserRole.id).filter(
            TelegramUserRole.telegram_id == body.telegram_id,
            TelegramUserRole.status == "approved").first())
        if not has_role:
            raise HTTPException(status_code=404, detail="account_not_found")
        now = datetime.now(timezone.utc)
        row = _row_q(db, t).filter(TelegramUserRole.telegram_id == body.telegram_id).first()
        if row is None:
            db.add(TelegramUserRole(telegram_id=body.telegram_id, role=t["role"], role_id=t["role_id"],
                                    full_name=t["full_name"], profile_key=t["key"],
                                    status="approved", approved_at=now))
        elif row.status != "approved" or row.profile_key != t["key"]:
            row.status, row.approved_at = "approved", now
            row.full_name, row.profile_key = t["full_name"], t["key"]
        db.commit()
        test_world.invalidate()
        return _state(db)


@router.delete("/attach/{key}/{telegram_id}")
def detach(key: str, telegram_id: int, db: Session = Depends(get_db), _: dict = Depends(_guard)):
    """Take the test profile off one account — that row only. The account is
    never deleted (it holds its own profiles); if the test profile was the one
    in use, the account moves to another approved profile, as the Users tab
    does when a role is removed."""
    with test_world.using(test_world.ALL):
        t = _target(db, key)
        rows = _row_q(db, t).filter(TelegramUserRole.telegram_id == telegram_id).all()
        if not rows:
            raise HTTPException(status_code=404, detail="not_attached")
        gone = {r.id for r in rows}
        for r in rows:
            db.delete(r)
        user = db.query(TelegramUser).filter(TelegramUser.telegram_id == telegram_id).first()
        if user is not None and user.active_role_ref in gone:
            nxt = (db.query(TelegramUserRole)
                   .filter(TelegramUserRole.telegram_id == telegram_id,
                           TelegramUserRole.status == "approved",
                           TelegramUserRole.id.notin_(gone))
                   .order_by(TelegramUserRole.id).first())
            user.active_role_ref = nxt.id if nxt else None
        db.commit()
        test_world.invalidate()
        return _state(db)


class PasswordIn(BaseModel):
    key: str


@router.post("/password")
def new_password(body: PasswordIn, db: Session = Depends(get_db), _: dict = Depends(_guard)):
    """The profile's browser / Android login: made if missing (a username from
    the name, `web_auth.suggest_username`), and a NEW generated password —
    the platform's own scheme. Answered ONCE, never stored readable; every
    session on the old password ends."""
    with test_world.using(test_world.ALL):
        t = _target(db, body.key)
        if not web_auth.session_identity(db, t["key"]):
            raise HTTPException(status_code=400, detail="profile_unavailable")
        cred = db.query(WebCredential).filter(WebCredential.profile_key == t["key"]).first()
        password = web_auth.generate_password()
        if cred is None:
            cred = WebCredential(profile_key=t["key"], username=web_auth.suggest_username(db, t["full_name"]),
                                 token_version=web_auth.new_token_version())
            web_auth.set_password(cred, password)
            db.add(cred)
        else:
            web_auth.set_password(cred, password)
            cred.token_version = (cred.token_version or 1) + 1
            cred.enabled = True
            web_auth.clear_failures(db, cred)
        db.commit()
        log.info("TEST-PROFILES password | profile=%s | login=%s", t["key"], cred.username)
        return {"username": cred.username, "password": password}
