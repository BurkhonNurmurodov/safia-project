"""The «Attestatsiya (learn)» connection card — `/panel/attest`.

Four doors over ``app.services.learn_attest``: read what is stored, store the
key, run the connection test, and read the scores LIVE with learn's own
filters (nothing stored — for a person, and the report door, to see the
records before anything is built on them). An admin or the tab's grant
(`admin.tab.attest`): the key reads every konditer's, leader's and
brigadir's test results.

The GET shows the stored key to the card's admins (the Tasker ruling,
2026-11-12); the action register records that it changed and its length —
never the value.
"""
import logging
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.capabilities import require_tab
from app.database import get_db
from app.routers.verifix import _who
from app.services import action_log, attest_sync, learn_attest

router = APIRouter(prefix="/api/admin/attest", tags=["learn-attest"])

log = logging.getLogger(__name__)

_TARGET = {"target_kind": "setting", "target_id": "learn-attest", "target_name": "learn.safiabakery.uz"}


def _state(db: Session) -> dict:
    return {**learn_attest.config(db), "last_test": learn_attest.last_test(db),
            "filters": {"position": learn_attest.POSITIONS, "level": learn_attest.LEVELS,
                        "section": learn_attest.SECTIONS},
            # The kept copy «Attestatsiya» reads (services/attest_sync.py).
            "sync": attest_sync.state(db)}


@router.get("")
def get_attest(db: Session = Depends(get_db), _: dict = Depends(require_tab("attest"))):
    return _state(db)


class AttestIn(BaseModel):
    # Sent only when edited; an emptied field sends `clear_key` instead.
    key: Optional[str] = Field(default=None, max_length=300)
    clear_key: bool = False


@router.put("")
def save_attest(body: AttestIn, db: Session = Depends(get_db),
                admin: dict = Depends(require_tab("attest"))):
    try:
        changed = learn_attest.save(db, key=(body.key or "").strip() or None,
                                    clear_key=body.clear_key)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    # THAT the key changed and its length — never the value.
    details = []
    if "key" in changed:
        k = changed["key"]
        details.append(("key", "cleared" if k == "cleared" else "set"))
        if k != "cleared":
            details.append(("size", k))
    action_log.enrich(**_TARGET, details=details)
    log.info("learn-attest: %s saved the key (%s)", _who(admin), "changed" if changed else "no change")
    return _state(db)


@router.post("/test")
def test_attest(db: Session = Depends(get_db), admin: dict = Depends(require_tab("attest"))):
    result = learn_attest.run_test(db, actor=_who(admin))
    first = (result.get("steps") or [{}])[0]
    details = [("verdict", result.get("verdict"))]
    if first.get("ok"):
        details.append(("records", first.get("total")))
    action_log.enrich(**_TARGET, details=details)
    return result


@router.post("/read")
def read_now(db: Session = Depends(get_db), admin: dict = Depends(require_tab("attest"))):
    """Read learn whole now and replace the kept copy (the hourly read's job)."""
    rec = attest_sync.read(db, "admin")
    action_log.enrich(**_TARGET, details=[("read", "ok" if rec.ok else rec.error), ("rows", rec.rows)])
    return _state(db)


@router.get("/scores")
def attest_scores(position: Optional[str] = None, level: Optional[str] = None,
                  section: Optional[str] = None,
                  date_from: Optional[date] = Query(default=None, alias="from"),
                  date_to: Optional[date] = Query(default=None, alias="to"),
                  limit: int = Query(default=200, ge=1, le=5000),
                  db: Session = Depends(get_db), _: dict = Depends(require_tab("attest"))):
    """learn's records for these filters, read live, the first ``limit`` of
    them — plus the answer's own scalars (a total, a page) and how many came."""
    try:
        records, meta, took = learn_attest.fetch(db, position=position, level=level, section=section,
                                                 date_from=date_from, date_to=date_to)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except learn_attest.LearnError as e:
        raise HTTPException(status_code=400 if e.code in ("no_key", "key_unreadable") else 502,
                            detail={"code": e.code, "message": e.message, "status": e.status})
    return {"total": len(records), "seconds": took, "meta": meta, "records": records[:limit]}
