"""The Hub task sync — its two doors (docs/hub-sync.md, contract: docs/plan-hub-sync-contract.md).

- ``/api/ext/hub-sync/v1`` — what the Hub calls, with key A as
  ``Authorization: Bearer``. Under ``/api/ext/``, so no Telegram session is
  involved. Every refusal is the contract's ``{"error": {"code", "message"}}``.
- ``/api/admin/hub`` — the «Hub» card: the keys, the Hub's address, the test.
  An admin or the tab's grant (``admin.tab.hub``).
"""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import require_tab
from app.database import get_db
from app.routers.verifix import _who
from app.services import action_log, hub_sync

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


@ext.post("/events")
def receive_event(request: Request, db: Session = Depends(get_db)):
    # The body is not read: until the sync engine exists nothing is saved, and
    # a 200 would say it was. A 5xx makes the Hub retry on its schedule.
    return _refused(request, db) or _error(
        503, "not_ready", "The IMS side of the sync is being built. Retry later.")


@ext.get("/tasks")
def list_tasks(request: Request, db: Session = Depends(get_db)):
    # No Hub task is held yet, and no deletion marker exists.
    return _refused(request, db) or {"tasks": [], "nextCursor": None}


@ext.get("/tasks/{task_id}")
def get_task(task_id: str, request: Request, db: Session = Depends(get_db)):
    return _refused(request, db) or _error(404, "task_unknown", "The IMS does not have this task.")


@ext.get("/directory")
def get_directory(request: Request, db: Session = Depends(get_db)):
    return _refused(request, db) or hub_sync.directory(db)


# ── the «Hub» card ────────────────────────────────────────────────────────────

router = APIRouter(prefix="/api/admin/hub", tags=["hub-sync"])


@router.get("")
def get_hub(db: Session = Depends(get_db), _: dict = Depends(require_tab("hub"))):
    return hub_sync.config(db)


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
    return hub_sync.config(db)


class KeyIn(BaseModel):
    action: str = Field(pattern="^(next|promote|cancel)$")


@router.post("/key")
def rotate_key(body: KeyIn, db: Session = Depends(get_db), admin: dict = Depends(require_tab("hub"))):
    try:
        hub_sync.rotate(db, body.action)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    action_log.enrich(target_kind="setting", target_id="hub", target_name="Hub",
                      details=[("key_a", body.action)])
    log.info("hub: %s rotated key A (%s)", _who(admin), body.action)
    return hub_sync.config(db)


@router.post("/test")
def test_hub(db: Session = Depends(get_db), admin: dict = Depends(require_tab("hub"))):
    return hub_sync.run_test(db, _who(admin))
