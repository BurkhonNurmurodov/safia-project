"""`/api/category-compliance` — «Toifaga muvofiqlik», the leaders'
category-compliance KPI, month by month from Verifix's HR journals and HR's
grade ladder.

Page key ``leaders-kpi`` — the «Muvofiqlik» tab of «Liderlar KPI»
(`/leaders-kpi`), ADMIN-ONLY until the operator opens it on the Access tab
(`permissions.DEFAULT_PAGE_ACCESS`). The month's figures ride the board
(`/api/leaders-kpi`, services/leaders_kpi); what stays here is the explain
dialog's people list, and the rule — editing it is admin-only
in the endpoint. Reading Verifix belongs to «Qayta hisoblash»
(`services/kpi_recalc.py`); the old `/read` door was removed on 2026-11-16. `services/category_compliance.py` is THE rule; this
module only parses, scopes and delivers.
"""
from __future__ import annotations

import io
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.permissions import require_page
from app.capabilities import require_page_admin
from app.services import action_log, category_compliance as cc, category_hr, leaders_kpi, turnover
from app.upload_guard import validate_spreadsheet
from app.services.factory_scope import plants_query

router = APIRouter(prefix="/api/category-compliance", tags=["category-compliance"])

# The page key of «Liderlar KPI» — the compliance tab of the merged page (2026-10-19).
PAGE = "leaders-kpi"


def _month(raw: Optional[str]):
    if raw in (None, ""):
        today = turnover.local(turnover.now_aware()).date()
        return turnover.month_start(today)
    m = turnover.parse_month(raw)
    if m is None:
        raise HTTPException(status_code=400, detail={"code": "bad_month", "message": "month must be YYYY-MM"})
    return m


def _ids(raw: Optional[str]) -> set[int]:
    out: set[int] = set()
    for part in (raw or "").split(","):
        part = part.strip()
        if part.isdigit():
            out.add(int(part))
    return out


def _scope(factory: Optional[int], shift: Optional[int], managers: Optional[str]) -> dict:
    return {"factory": factory, "shift": shift if shift in (1, 2) else None, "managers": _ids(managers)}


def _who(payload: dict) -> str:
    return (payload.get("full_name") or payload.get("sub") or "admin")[:120]


@router.get("")
def month(
    month: Optional[str] = Query(None),
    factory=Depends(plants_query),
    shift: Optional[int] = Query(None),
    managers: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Everything a page shows for one month, within the scope: the ranking
    (one row per owned cell, worst first), every cell, the totals, the
    notices (jobs with no ladder, the ambiguous ones, codes not on /cells,
    cells with no owner), the rule, and the state of both Verifix reads."""
    if leaders_kpi.viewer(db, payload)["kind"] != "all":
        # No page calls this; the board serves a brigadir their unit and a
        # leader their own cells (2026-11-30) — never every cell's lists.
        raise HTTPException(status_code=403, detail={"code": "scoped_viewer", "message": "read /api/leaders-kpi"})
    return cc.month_payload(db, _month(month), _scope(factory, shift, managers))


@router.get("/people")
def people(
    month: Optional[str] = Query(None),
    keys: str = Query(""),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page(PAGE)),
):
    """Who was judged in these cells (by code key) and how — job, ladder,
    tenure, the expected and the actual category, the verdict. The explain
    dialog's list, asked only when it opens."""
    want = [k.strip() for k in keys.split(",") if k.strip()][:40]
    m = _month(month)
    # Our own figure is the admins' alone; a month HR sent is everyone's (2026-12-02).
    if category_hr.month(db, m) is None and not leaders_kpi.viewer(db, payload)["admin"]:
        return {"people": {}}
    seen = leaders_kpi.visible_keys(db, payload, m)
    if seen is not None:
        want = [k for k in want if k in seen]
    return cc.people_of(db, m, want)


@router.post("/hr")
def upload_hr(
    month: str = Query(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: dict = Depends(require_page_admin(PAGE)),
):
    """HR's own «Соответствие» workbook for `month` (2026-12-02): every cell's
    workers are rebuilt and must average to HR's figure, else nothing is
    stored and the reason comes back. A re-upload replaces the month."""
    m = _month(month)
    content = file.file.read()
    validate_spreadsheet(file, content)
    try:
        data = category_hr.from_workbook(io.BytesIO(content))
    except Exception as exc:   # a wrong or changed workbook: say why, store nothing
        raise HTTPException(status_code=400, detail={"code": "hr_file", "message": str(exc)[:2000]})
    # November's file dropped on December's tab would score December for
    # everyone: the attestations' month must be the page's.
    att = category_hr.att_month(data)
    if att and att != turnover.ym(m):
        raise HTTPException(status_code=400, detail={"code": "hr_month", "month": att,
                                                     "message": f"HR's attestations are dated {att}, not {turnover.ym(m)}"})
    out = category_hr.save(db, m, data, _who(admin), (file.filename or "")[:200])
    db.commit()
    action_log.enrich(target_kind="setting", target_id=f"category_hr:{out['month']}", target_name=file.filename,
                      details=[("by", _who(admin)), ("cells", out["cells"]), ("people", out["people"])])
    return out


@router.get("/rule")
def get_rule(db: Session = Depends(get_db), _: dict = Depends(require_page(PAGE))):
    """The rule in force, HR's defaults, and what an admin stored (with the
    reason it is not in force, when it is not)."""
    stored, problem = cc.stored_rule(db)
    return {"rule": cc.rule(db), "default": cc.DEFAULT_RULE, "stored": stored, "problem": problem}


class RuleIn(BaseModel):
    # The override — any subset of the rule's keys; absent keys keep HR's
    # defaults. `reset` drops the override altogether.
    rule: Optional[dict[str, Any]] = None
    reset: bool = False


@router.put("/rule")
def put_rule(body: RuleIn, db: Session = Depends(get_db), admin: dict = Depends(require_page_admin("leaders-kpi"))):
    """Store the override (validated whole — a bad part refuses the save with
    its reason, nothing is written) or go back to the defaults."""
    try:
        r = cc.save_rule(db, None if body.reset else (body.rule or {}))
        db.commit()
    except cc.BadRule as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail={"code": "bad_rule", "message": str(exc)})
    changed = sorted((body.rule or {}).keys()) if not body.reset else ["reset"]
    action_log.enrich(target_kind="setting", target_id=cc.RULE_KEY, target_name="category_rule",
                      details=[("by", _who(admin)), ("keys", ", ".join(changed) or "—"),
                               ("mode", r["mode"]), ("weight", r["weight"]),
                               ("ladders", len(r["ladders"])), ("jobs", len(r["jobs"]))])
    return {"rule": r, "stored": None if body.reset else body.rule, "problem": None}
