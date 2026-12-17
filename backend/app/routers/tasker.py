"""The Tasker connection card — `/panel/tasker`.

Three doors over ``app.services.tasker``: read what is stored, store it, run
the connection test. An admin or the tab's grant (`admin.tab.tasker`; the
«/panel» doors `admin.tab.sdpanel`, 2026-11-19), like the Verifix card: the
token reads every factory department's inspections.

The GET shows the stored token to the admin (the operator's call, 2026-11-12 —
a masked token can't be checked against the one Tasker issued); the action
register records that it changed and its length — never the value.
"""
import logging
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.capabilities import require_tab
from app.routers.verifix import _who
from app.services import action_log, panel_audits, sd_panel, tasker

router = APIRouter(prefix="/api/admin/tasker", tags=["tasker"])

log = logging.getLogger(__name__)


def _state(db: Session) -> dict:
    cfg = tasker.config(db)
    return {**cfg, "default_base": tasker.PROD_BASE, "last_test": tasker.last_test(db),
            "dept_cells": tasker.cells_view(db), "cells": tasker.cell_options(db),
            "removed": tasker.removed_cards(db)}


@router.get("")
def get_tasker(db: Session = Depends(get_db), _: dict = Depends(require_tab("tasker"))):
    return _state(db)


class TaskerIn(BaseModel):
    base: Optional[str] = Field(default=None, max_length=200)
    # Sent only when edited; an emptied field sends `clear_token` instead.
    token: Optional[str] = Field(default=None, max_length=300)
    clear_token: bool = False


@router.put("")
def save_tasker(body: TaskerIn, db: Session = Depends(get_db),
                admin: dict = Depends(require_tab("tasker"))):
    try:
        changed = tasker.save(db, base=body.base, token=(body.token or "").strip() or None,
                              clear_token=body.clear_token)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))

    # THAT the token changed and its length — never the value.
    details, changes = [], []
    if "base" in changed:
        old, new = changed["base"]
        changes.append(("base", old, new))
    if "token" in changed:
        t = changed["token"]
        details.append(("token", "cleared" if t == "cleared" else "set"))
        if t != "cleared":
            details.append(("size", t))
    action_log.enrich(target_kind="setting", target_id="tasker",
                      target_name="Tasker", details=details, changes=changes)
    log.info("tasker: %s saved the connection (%s)", _who(admin),
             ", ".join(sorted(changed)) or "no change")
    return _state(db)


class CellsIn(BaseModel):
    branch_id: str = Field(min_length=1, max_length=64)
    name: str = Field(default="", max_length=200)
    cells: list[int] = Field(default_factory=list, max_length=400)


@router.put("/cells")
def save_cells(body: CellsIn, db: Session = Depends(get_db),
               admin: dict = Depends(require_tab("tasker"))):
    """One department's cells, replaced whole (`tasker.set_cells`)."""
    try:
        old, new = tasker.set_cells(db, body.branch_id, body.name, body.cells)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(exc))
    codes = tasker.cell_codes(db)
    fmt = lambda ids: ", ".join(codes.get(i, f"#{i}") for i in ids) or "—"  # noqa: E731
    action_log.enrich(target_kind="setting", target_id=f"tasker:{body.branch_id}",
                      target_name=body.name or body.branch_id, changes=[("cells", fmt(old), fmt(new))])
    log.info("tasker: %s set %s's cells: %s → %s", _who(admin), body.branch_id, fmt(old), fmt(new))
    return _state(db)


class RemovedCard(BaseModel):
    shift: int
    round: int
    section: str = Field(max_length=40)
    from_: str = Field(alias="from", max_length=10)


class RemovedIn(BaseModel):
    branch_id: str = Field(min_length=1, max_length=64)
    name: str = Field(default="", max_length=200)
    cards: list[RemovedCard] = Field(default_factory=list, max_length=24)


@router.put("/removed")
def save_removed(body: RemovedIn, db: Session = Depends(get_db),
                 admin: dict = Depends(require_tab("tasker"))):
    """One department's КРУ cards Tasker removed, replaced whole — task 4 stops
    owing each from its day (`tasker.set_removed`, docs/tasker.md)."""
    try:
        old, new = tasker.set_removed(db, body.branch_id, body.name,
                                      [c.model_dump(by_alias=True) for c in body.cards])
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    fmt = lambda cs: "; ".join(map(tasker.removed_label, cs)) or "—"  # noqa: E731
    action_log.enrich(target_kind="setting", target_id=f"tasker:{body.branch_id}",
                      target_name=body.name or body.branch_id,
                      changes=[("removed_cards", fmt(old), fmt(new))])
    log.info("tasker: %s set %s's removed cards: %s → %s", _who(admin), body.branch_id, fmt(old), fmt(new))
    return _state(db)


@router.post("/test")
def test_tasker(db: Session = Depends(get_db), admin: dict = Depends(require_tab("tasker"))):
    result = tasker.run_test(db, actor=_who(admin))
    steps = {s["key"]: s for s in result.get("steps", [])}
    details = [("verdict", result.get("verdict"))]
    for key in ("departments", "checklists"):
        if steps.get(key, {}).get("ok"):
            details.append((key, steps[key].get("total")))
    action_log.enrich(target_kind="setting", target_id="tasker",
                      target_name="Tasker", details=details)
    return result


@router.get("/checklists")
def tasker_checklists(date_from: Optional[date] = None, date_to: Optional[date] = None,
                      db: Session = Depends(get_db), _: dict = Depends(require_tab("tasker"))):
    """Every checklist type and its checklists' names, read live from Tasker."""
    try:
        return tasker.checklist_catalog(db, date_from, date_to)
    except tasker.TaskerError as e:
        raise HTTPException(status_code=400 if e.code in ("no_token", "bad_period") else 502,
                            detail={"code": e.code, "message": e.message})


@router.get("/kru-cards")
def tasker_kru_cards(day: Optional[date] = None, db: Session = Depends(get_db),
                     _: dict = Depends(require_tab("tasker"))):
    """One day's КРУ cards per department, read live from Tasker."""
    try:
        return tasker.kru_cards(db, day)
    except tasker.TaskerError as e:
        raise HTTPException(status_code=400 if e.code in ("no_token", "bad_period") else 502,
                            detail={"code": e.code, "message": e.message})


@router.get("/cards")
def tasker_cards(db: Session = Depends(get_db), _: dict = Depends(require_tab("tasker"))):
    """Every department's obxod cards (Tasker's `/checklists/cards`), read live."""
    try:
        return tasker.card_overview(db)
    except tasker.TaskerError as e:
        raise HTTPException(status_code=400 if e.code == "no_token" else 502,
                            detail={"code": e.code, "message": e.message})


@router.get("/kru-history")
def tasker_kru_history(date_from: date, date_to: date, db: Session = Depends(get_db),
                       _: dict = Depends(require_tab("tasker"))):
    """Every КРУ card's inspected days over a period (≤ 100 days), read live."""
    if date_from > date_to or (date_to - date_from).days > 100:
        raise HTTPException(status_code=400, detail={"code": "bad_period"})
    try:
        return tasker.kru_history(db, date_from, date_to)
    except tasker.TaskerError as e:
        raise HTTPException(status_code=400 if e.code in ("no_token", "bad_period") else 502,
                            detail={"code": e.code, "message": e.message})


# ── panel.safiabakery.uz — the technical audit's «Минусы» (services/sd_panel.py) ──
# The same «Задачник (фабрика)», read from its web panel with a login: that
# report has no API. An admin or the «sdpanel» tab's grant; the GET shows the
# stored password to them (the 2026-11-12 ruling), the register only its length.

_PANEL = {"target_kind": "setting", "target_id": "sdpanel", "target_name": "panel.safiabakery.uz"}


def _panel_state(db: Session) -> dict:
    return {**sd_panel.config(db), "url": sd_panel.REPORT_URL, "last": sd_panel.last(db),
            "audits": panel_audits.summary(db)}


@router.get("/panel")
def get_panel(db: Session = Depends(get_db), _: dict = Depends(require_tab("sdpanel"))):
    return _panel_state(db)


class PanelIn(BaseModel):
    user: Optional[str] = Field(default=None, max_length=200)
    # Sent only when edited; an emptied field sends `clear_password` instead.
    password: Optional[str] = Field(default=None, max_length=200)
    clear_password: bool = False


@router.put("/panel")
def save_panel(body: PanelIn, db: Session = Depends(get_db),
               admin: dict = Depends(require_tab("sdpanel"))):
    changed = sd_panel.save(db, user=body.user, password=body.password or None,
                            clear_password=body.clear_password)
    details = list(changed.items())  # the password as its LENGTH
    action_log.enrich(**_PANEL, details=details)
    log.info("sd_panel: %s saved the login (%s)", _who(admin), ", ".join(sorted(changed)) or "no change")
    return _panel_state(db)


@router.get("/panel/peek")
def peek_panel(report: str, start: date, end: date, type: int = 16,
               db: Session = Depends(get_db), _: dict = Depends(require_tab("sdpanel"))):
    """One panel report's tables as text — its layout, before a parser is
    written for it (`sd_panel.peek`). Read-only."""
    try:
        return sd_panel.peek(db, report, start.isoformat(), end.isoformat(), type)
    except sd_panel.PanelError as e:
        raise HTTPException(status_code=422 if e.code == "report" else 502,
                            detail={"code": e.code, "message": e.message})


@router.post("/panel/fetch")
def fetch_panel(db: Session = Depends(get_db), admin: dict = Depends(require_tab("sdpanel"))):
    res = sd_panel.fetch(db, actor=_who(admin))
    action_log.enrich(**_PANEL, details=[("rows", len(res["rows"]))] if res["ok"]
                      else [("error", res["code"])])
    return res


@router.post("/panel/check")
def check_panel(db: Session = Depends(get_db), admin: dict = Depends(require_tab("sdpanel"))):
    """Sign in and read this month of both audit kinds — the card's one check,
    the same read «Auditlar» keeps (services/panel_audits.py)."""
    res = panel_audits.check(db, actor=_who(admin))
    action_log.enrich(**_PANEL, details=[("check", "ok" if res.get("ok") else res.get("code") or "partial")])
    return {**_panel_state(db), "check": res}
