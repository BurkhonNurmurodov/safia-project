"""«Texnolog chaqirish» — a leader calls a technologist (docs/technologists.md).

Three doors over ``app.services.tech_calls``:

- ``/api/tech-call`` — the page (page key `tech-call`, leaders by default):
  what the form offers, the caller's calls, sending one, a resend with the SAME
  external_id, photos up to an hour after, and a photo back.
- ``/api/ext/tech-calls/v1/callback`` — the Technologists module's POST of
  every change, judged by `X-Callback-Secret` (outside the Telegram-origin wall
  like every /api/ext/ door); answers within its 10 s and DMs after.
- ``/api/admin/tech-calls`` — the connection card «Texnologlar API» (admin tab
  `techcalls`): the server, its key and callback secret, the owner's check.

Every handler is a plain ``def`` — the module is called over HTTP (never
sync I/O in an ``async def``, docs/server-operations.md).
"""
import logging
from datetime import timedelta
from typing import List, Optional

from fastapi import (APIRouter, BackgroundTasks, Body, Depends, File, Header, HTTPException,
                     Response, UploadFile)
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import require_tab
from app.database import get_db
from app.models import TechCall
from app.permissions import require_page
from app.routers.verifix import _who
from app.services import action_log, tech_calls as tc

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/tech-call", tags=["tech-call"])
ext = APIRouter(prefix="/api/ext/tech-calls/v1", tags=["tech-call"])
admin = APIRouter(prefix="/api/admin/tech-calls", tags=["tech-call"])

HISTORY_DAYS = 30
MAX_UPLOAD = 25 * 1024 * 1024     # one phone photo before it is shrunk


def _fail(e: "tc.CallError"):
    return HTTPException(status_code=502 if e.code in ("timeout", "network", "unavailable", "bad_json") else 400,
                         detail={"code": e.code, "message": e.message})


def _mine(db: Session, payload: dict, call_id: int) -> TechCall:
    c = db.get(TechCall, call_id)
    if c is None:
        raise HTTPException(status_code=404, detail="not found")
    me = tc.requester(db, payload)["key"]
    if c.profile_key != me and not tc.is_manager(db, payload):
        raise HTTPException(status_code=403, detail="not yours")
    return c


@router.get("")
def page(db: Session = Depends(get_db), payload: dict = Depends(require_page(tc.PAGE))):
    """Everything the page draws: the connection, the form's choices, the
    caller's cells (each with the module's code or none), who they are, and
    their calls of the last 30 days (a page admin: everybody's)."""
    env = tc.active_env(db)
    manager = tc.is_manager(db, payload)
    me = tc.requester(db, payload)
    form, theirs, problem = None, None, None
    if tc.open_to(db, payload):
        try:
            form = tc.form(env)
            theirs = tc.their_codes(env)
        except tc.CallError as e:
            problem = e.code
    cells = [{"id": c.id, "code": c.verifix_code, "shift": shift,
              "their_code": tc.match_code(c.verifix_code, theirs) if theirs is not None else None}
             for c, shift in tc.callable_cells(db, payload)]
    q = db.query(TechCall).filter(TechCall.created_at >= tc._now() - timedelta(days=HISTORY_DAYS))
    if not manager:
        q = q.filter(TechCall.profile_key == me["key"])
    calls = [{**tc.out(c), "mine": c.profile_key == me["key"]} for c in q.order_by(TechCall.id.desc()).limit(100).all()]
    return {
        "connected": tc.open_to(db, payload), "env": env, "problem": problem, "manager": manager,
        "form": form and {k: form.get(k) for k in
                          ("directions", "shifts", "current_shift", "max_photos", "max_photo_mb")},
        "cells": cells, "me": {"key": me["key"], "phone": me["phone"]}, "calls": calls,
    }


@router.get("/products")
def cell_products(cell_id: int, db: Session = Depends(get_db),
                  payload: dict = Depends(require_page(tc.PAGE))):
    cell = next((c for c, _ in tc.callable_cells(db, payload) if c.id == cell_id), None)
    if cell is None:
        raise HTTPException(status_code=404, detail="cell")
    env = tc.active_env(db)
    try:
        code = tc.match_code(cell.verifix_code, tc.their_codes(env))
        return {"products": tc.products(env, code) if code else []}
    except tc.CallError as e:
        raise _fail(e)


class CallIn(BaseModel):
    cell_id: int
    direction: str = Field(max_length=40)
    shift_number: int
    problem: str = Field(max_length=2000)
    product: Optional[str] = Field(default=None, max_length=300)
    urgent: bool = False
    phone: str = Field(max_length=30)


@router.post("")
def send_call(body: CallIn, db: Session = Depends(get_db),
              payload: dict = Depends(require_page(tc.PAGE))):
    try:
        c = tc.create(db, payload, **body.model_dump())
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=422, detail={"code": str(e)})
    except tc.CallError as e:
        db.rollback()
        raise _fail(e)
    action_log.enrich(target_kind="tech-call", target_id=str(c.id), target_name=c.cell_code,
                      details=[("external_id", c.external_id), ("state", c.send_state)])
    return tc.out(c)


@router.post("/{call_id}/retry")
def resend(call_id: int, db: Session = Depends(get_db), payload: dict = Depends(require_page(tc.PAGE))):
    c = _mine(db, payload, call_id)
    tc.retry(db, c)
    return tc.out(c)


@router.post("/{call_id}/photos")
def add_photos(call_id: int, files: List[UploadFile] = File(...), db: Session = Depends(get_db),
               payload: dict = Depends(require_page(tc.PAGE))):
    c = _mine(db, payload, call_id)
    got = []
    for f in files:
        raw = f.file.read(MAX_UPLOAD + 1)
        if len(raw) > MAX_UPLOAD:
            raise HTTPException(status_code=413, detail={"code": "too_big"})
        got.append((f.filename or "photo", raw))
    try:
        tc.add_photos(db, c, got)
    except tc.CallError as e:
        raise _fail(e)
    return tc.out(c)


@router.get("/{call_id}/photos/{photo_id}")
def get_photo(call_id: int, photo_id: str, db: Session = Depends(get_db),
              payload: dict = Depends(require_page(tc.PAGE))):
    c = _mine(db, payload, call_id)
    try:
        data, ctype = tc.photo(c, photo_id)
    except tc.CallError as e:
        raise HTTPException(status_code=404 if e.code == "not_found" else 502, detail=e.code)
    return Response(content=data, media_type=ctype, headers={"Cache-Control": "private, max-age=86400"})


# ── the module's callback ────────────────────────────────────────────────────

@ext.post("/callback")
def callback(background: BackgroundTasks, body: dict = Body(...), db: Session = Depends(get_db),
             x_callback_secret: Optional[str] = Header(default=None)):
    """Saved, then 200 at once; the leader's DMs run after the answer (the
    module waits 10 s and retries anything but a 2xx for a day)."""
    status, events = tc.on_callback(db, x_callback_secret, body)
    if status == 403:
        raise HTTPException(status_code=403, detail="wrong callback secret")
    by_call: dict = {}
    for cid, *e in events:
        by_call.setdefault(cid, []).append(tuple(e))
    for cid, evs in by_call.items():
        background.add_task(tc.notify_later, cid, evs)
    return {"ok": True}


# ── the connection card ──────────────────────────────────────────────────────

_TARGET = {"target_kind": "setting", "target_id": "tech-calls", "target_name": "Technologists API"}


@admin.get("")
def get_card(db: Session = Depends(get_db), _: dict = Depends(require_tab("techcalls"))):
    return tc.config(db)


class CardIn(BaseModel):
    env: str
    # Sent only when edited; "" clears.
    key: Optional[str] = Field(default=None, max_length=300)
    secret: Optional[str] = Field(default=None, max_length=300)


@admin.put("")
def save_card(body: CardIn, db: Session = Depends(get_db), who: dict = Depends(require_tab("techcalls"))):
    try:
        changed = tc.save(db, env=body.env, key=body.key, secret=body.secret)
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    # THAT something changed and its length — never a value.
    action_log.enrich(**_TARGET, details=[(k, v if isinstance(v, str) else f"set ({v})")
                                          for k, v in changed.items()])
    log.info("tech calls: %s saved the card (%s)", _who(who), ", ".join(changed) or "no change")
    return tc.config(db)


@admin.post("/test")
def test_card(db: Session = Depends(get_db), _: dict = Depends(require_tab("techcalls"))):
    res = tc.run_test(db)
    action_log.enrich(**_TARGET, details=[("ok", res.get("ok")), ("missing", len(res.get("missing") or []))])
    return {**tc.config(db), "last_test": res}
