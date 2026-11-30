"""«Demo brigadir» (/panel/demo) — the demo world's card: is it built, the login
the tutorial videos are recorded with, rebuild it from today, or remove it.

docs/demo-brigadir.md is the record; app/demo_mode.py the why. Guarded like
every admin-panel page: an admin, or the `admin.tab.demo` grant. The password
is shown in plain text — an admin card never masks a secret it holds.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.capabilities import require_tab
from app.database import get_db
from app.services import action_log, demo_world

router = APIRouter(prefix="/api/admin/demo-world", tags=["demo-world"])


@router.get("")
def get_status(db: Session = Depends(get_db), _: dict = Depends(require_tab("demo"))):
    return demo_world.status(db)


@router.post("/rebuild")
def rebuild(db: Session = Depends(get_db), _: dict = Depends(require_tab("demo"))):
    db.close()  # the rebuild takes seconds in its own process; hold no connection meanwhile
    result = demo_world.run_rebuild()
    action_log.enrich(target_kind="demo_world", target_name="demo",
                      details=[("result", "ok" if result.get("ok") else result.get("error", "failed"))])
    if not result.get("ok"):
        raise HTTPException(status_code=503 if result.get("error") == "busy" else 500,
                            detail=result.get("error") or "failed")
    return demo_world.status(db)


@router.delete("")
def remove(db: Session = Depends(get_db), _: dict = Depends(require_tab("demo"))):
    demo_world.remove(db)
    db.commit()
    action_log.enrich(target_kind="demo_world", target_name="demo", details=[("result", "removed")])
    return demo_world.status(db)


@router.delete("/members/{telegram_id}")
def remove_member(telegram_id: int, db: Session = Depends(get_db),
                  _: dict = Depends(require_tab("demo"))):
    """Take one Telegram account off the demo (an approved one, or a request
    nobody decided): its next launch is the real sign-in again."""
    before = demo_world.set_member(db, telegram_id, None)
    if before is None:
        raise HTTPException(status_code=404, detail="not_found")
    action_log.enrich(target_kind="user", target_id=telegram_id, target_name=before.get("name"),
                      details=[("role", "demo"), ("status", before.get("status"))],
                      changes=[("status", before.get("status"), "removed")])
    return demo_world.status(db)
