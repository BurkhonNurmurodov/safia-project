"""The Hub task sync — its two doors (docs/hub-sync.md, contract: docs/plan-hub-sync-contract.md).

- ``/api/ext/hub-sync/v1`` — what the Hub calls, with key A as
  ``Authorization: Bearer``. Under ``/api/ext/``, so no Telegram session is
  involved. Every refusal is the contract's ``{"error": {"code", "message"}}``.
- ``/api/admin/hub`` — the «Hub» card: the keys, the Hub's address, the test.
  An admin or the tab's grant (``admin.tab.hub``).
"""
import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import require_tab
from app.database import SessionLocal, get_db
from app.routers.verifix import _who
from app.services import action_log, hub_engine, hub_sender, hub_sync

log = logging.getLogger(__name__)


# ── what the Hub calls ────────────────────────────────────────────────────────

ext = APIRouter(prefix=hub_sync.OUR_PATH, tags=["hub-sync"])


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


def _refused(request: Request, db: Session) -> Optional[JSONResponse]:
    """None when key A (current or next) was presented, else the 401 to send."""
    scheme, _, token = (request.headers.get("authorization") or "").partition(" ")
    key = hub_sync.key_matches(db, token.strip() if scheme.lower() == "bearer" else None)
    if key is None:
        log.warning("[HUB] key refused on %s", request.url.path)
        return _error(401, "unauthorized", "Missing or wrong key.")
    hub_sync.note_call(db, request.url.path.removeprefix(hub_sync.OUR_PATH) or "/", key)
    return None


MAX_BODY = 1024 * 1024          # the contract's request limit


def _key_refused(request: Request) -> Optional[JSONResponse]:
    with SessionLocal() as db:
        return _refused(request, db)


@ext.post("/events")
async def receive_event(request: Request):
    # async only to read the body with a cap; every DB step runs in the pool.
    refused = await run_in_threadpool(_key_refused, request)
    if refused is not None:
        return refused
    try:
        if int(request.headers.get("content-length") or 0) > MAX_BODY:
            return _error(413, "too_large", "The event is over 1 MB.")
    except ValueError:
        return _error(400, "invalid_event", "A bad Content-Length.")
    raw = bytearray()
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_BODY:
            return _error(413, "too_large", "The event is over 1 MB.")
    try:
        body = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return _error(400, "invalid_event", "The body is not UTF-8 JSON.")
    try:
        status, out = await run_in_threadpool(hub_engine.receive, body)
    except Exception:                                     # noqa: BLE001
        log.exception("[HUB] event not saved")
        return _error(500, "internal", "The IMS could not save the event. Retry later.")
    if status != 200:
        log.info("[HUB] event %s answered %s %s", (body or {}).get("eventId") if isinstance(body, dict) else None,
                 status, out["error"]["code"])
    return JSONResponse(out, status_code=status)


@ext.get("/tasks")
def list_tasks(request: Request, cursor: Optional[str] = None, limit: int = hub_engine.PAGE,
               db: Session = Depends(get_db)):
    refused = _refused(request, db)
    if refused is not None:
        return refused
    try:
        return hub_engine.list_page(db, cursor, limit)
    except ValueError:
        return _error(400, "invalid_cursor", "Pass back the nextCursor you were given.")


@ext.get("/tasks/{task_id}")
def get_task(task_id: str, request: Request, side: str = "partner", db: Session = Depends(get_db)):
    refused = _refused(request, db)
    if refused is not None:
        return refused
    if side not in ("hub", "partner"):
        return _error(400, "invalid_side", "side is hub or partner.")
    status, out = hub_engine.get_one(db, task_id, side)
    return out if status == 200 else JSONResponse(out, status_code=status)


@ext.get("/directory")
def get_directory(request: Request, db: Session = Depends(get_db)):
    return _refused(request, db) or hub_sync.directory(db)


# ── the «Hub» card ────────────────────────────────────────────────────────────

router = APIRouter(prefix="/api/admin/hub", tags=["hub-sync"])


def _config(db: Session) -> dict:
    return {**hub_sync.config(db), "last_pull": hub_engine.last_pull(db),
            "pull_running": hub_engine.pull_running(), "tasks": hub_engine.counts(db),
            "outbox": hub_sender.status(db)}


@router.get("")
def get_hub(db: Session = Depends(get_db), _: dict = Depends(require_tab("hub"))):
    return _config(db)


class HubIn(BaseModel):
    base: Optional[str] = Field(default=None, max_length=300)
    # Sent only when edited; an emptied field sends `clear_key_out` instead.
    key_out: Optional[str] = Field(default=None, max_length=300)
    clear_key_out: bool = False


@router.put("")
def save_hub(body: HubIn, db: Session = Depends(get_db), admin: dict = Depends(require_tab("hub"))):
    try:
        changed = hub_sync.save(db, base=body.base, key_out=(body.key_out or "").strip() or None,
                                clear_key_out=body.clear_key_out)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    # THAT key B changed and its length — never the value.
    details, changes = [], []
    if "base" in changed:
        changes.append(("base", *changed["base"]))
    if "key_out" in changed:
        k = changed["key_out"]
        details.append(("key_b", "cleared" if k == "cleared" else "set"))
        if k != "cleared":
            details.append(("size", k))
    action_log.enrich(target_kind="setting", target_id="hub", target_name="Hub",
                      details=details, changes=changes)
    log.info("hub: %s saved the connection (%s)", _who(admin), ", ".join(sorted(changed)) or "no change")
    return _config(db)


class KeyIn(BaseModel):
    action: str = Field(pattern="^(next|promote|cancel)$")
    key: Optional[str] = Field(default=None, max_length=300)    # with `next`: the Hub's own key A


@router.post("/key")
def rotate_key(body: KeyIn, db: Session = Depends(get_db), admin: dict = Depends(require_tab("hub"))):
    try:
        hub_sync.rotate(db, body.action, body.key if body.action == "next" else None)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    typed = body.action == "next" and bool(body.key)     # the key itself is never logged
    action_log.enrich(target_kind="setting", target_id="hub", target_name="Hub",
                      details=[("key_a", "next (Hub)" if typed else body.action)])
    log.info("hub: %s rotated key A (%s)", _who(admin), body.action)
    return _config(db)


@router.post("/test")
def test_hub(db: Session = Depends(get_db), admin: dict = Depends(require_tab("hub"))):
    return hub_sync.run_test(db, _who(admin))


@router.post("/pull")
def run_pull(db: Session = Depends(get_db), admin: dict = Depends(require_tab("hub"))):
    """The nightly pull, now — on a thread; the card polls GET for its report."""
    started = hub_engine.pull_later(_who(admin))
    action_log.enrich(target_kind="setting", target_id="hub", target_name="Hub",
                      details=[("pull", "started" if started else "running")])
    return {**_config(db), "pull_running": True}


@router.post("/outbox/{item_id}/retry")
def retry_item(item_id: int, db: Session = Depends(get_db), admin: dict = Depends(require_tab("hub"))):
    """The administrator's retry button on a failed change (contract, «Failed events»)."""
    if not hub_sender.retry(db, item_id):
        raise HTTPException(status_code=404, detail="not_failed")
    db.commit()
    hub_sender.kick()
    action_log.enrich(target_kind="setting", target_id="hub", target_name="Hub",
                      details=[("outbox", str(item_id))])
    log.info("hub: %s resent outbox item %s", _who(admin), item_id)
    return _config(db)
