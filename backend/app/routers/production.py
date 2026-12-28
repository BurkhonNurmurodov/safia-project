"""
Production-planning API (ABC form).

Brigadir-facing (supervisor scoped to their own Manager via the JWT role_id;
admin may pass ?manager_id=). A LEADER opens the same page pinned to their unit
AND narrowed to the cells they own — catalog, teams, day snapshot, staffing pins,
raw SAP rows and the Excel export all follow `_leader_wc_scope`:
    GET  /api/production/dashboard?date=YYYY-MM-DD
    GET  /api/production/dates
    POST /api/production/override          {date, sap_code, work_center, field, value, line_key}
                                            field = plan | actual | container_cap
    POST /api/production/reconciliation     {date, data}

Admin-only:
    POST /api/production/wc-override        {date, work_center, people, shtatka}
    POST /admin/production/upload           file(s) + manager_id + date + mode
    GET  /admin/production/work-centers?manager_id=
    PUT  /admin/production/work-centers/{id}    {shtatka, capacity}
    GET    /admin/production/catalog?manager_id=
    POST   /admin/production/catalog            {manager_id, sap_code, name, work_center, labor_time}
    PUT    /admin/production/catalog/{id}       {labor_time, name, sap_code, work_center, active, auto_fill}
    PUT    /admin/production/catalog/bulk        {ids, work_center, labor_time, auto_fill}
    DELETE /admin/production/catalog/{id}
"""
from __future__ import annotations
import logging
import re

import statistics
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from functools import lru_cache
from io import BytesIO
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Form, Query
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import column_index_from_string, get_column_letter
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    Attendance, AttendanceBatch, AttendanceBatchCell, AttendanceBatchRow, AttendanceUploadFile,
    Manager, AppSetting, Cell, ProductionData, PPProduct, PPWorkCenter, PPWorkCenterDaily,
    PPDaily, PPLineDaily, PPDaySetting, PPReconciliation, PPUpload, PPUploadRun, PPManagerSetting, ForecastCallNotice,
    TelegramUser, TelegramUserRole, RoleProfile,
)
from app.capabilities import (CAP_CATALOG_SAP, CAP_CONTAINER_COLS, CAP_PROD_UPLOAD, SAP_SLOTS, SAP_SLOT_CAPS,
                              caller_caps, has_cap, page_admin, page_admin_cap, page_scope_is_all,
                              require_cap, require_page_admin, require_tab, sap_slot_cap, tab_cap)
from app.identity import profile_display_name, viewer_leader_profile_id, viewer_profile_key
from app.permissions import require_page
from app.upload_guard import validate_spreadsheet
from app.services import action_log
from app.services import factory_scope
from app.services import cell_archive
from app.services import forecast_autocall
from app.services import idle_lock
from app.services import sap_mirror
from app.services import sap_k3
from app.services import sap_shift
from app.services import sap_freeze
from app.services import wc_off_total
from app.services import sap_order_wc
from app.services import idle_source
from app.services import pp_catalog
from app.services import pp_uom
from app.services import sap_qty
from app.services import pp_containers
from app.services import shift_scope
from app.services import wc_group
from app.services import zagruzka_source
from app.services.pp_parser import (read_workbook_slices, parse_catalog_workbook, FAZA_COLUMNS,
                                   GRAM_TO_KG, gram_to_kg, pieces_as_kg)
from app.services.pp_calc import own_group, own_start
from app.services.pp_calc import (compute_dashboard, daily_key, is_local_key, line_numbers,
                                   line_keys, line_ident, group_sizes, faza_quantities, takes_sap,
                                   ops_for_day, by_due_day, TYPED_ONLY_FROM,
                                   sap_counts as pp_sap_counts,
                                   DEFAULT_SHIFT_MIN, DEFAULT_PRODUCTIVE_MIN)
from app.services.cell_lookup import (by_sap, resolve_sap, norm_code, sap_codes_for_leader,
                                      sap_groups_for_leader, cells_units_for_leader,
                                      unit_cells, leader_cells_on)
from app.services.latin_code import latin_code
from app.services.name_map import sheet_alias_map
from app.xlsx_delivery import deliver_xlsx

logger = logging.getLogger(__name__)

router = APIRouter(tags=["production"])

PAGE = "production"

POSITIONS_TITLE = {"uz": "Pozitsiyalar", "uz_cyrl": "Позициялар", "ru": "Позиции", "en": "Positions"}

# «ABC форма» workbook layout — the Excel export reproduces the brigadirs' manual
# ABC form («Форма ABC … 8 соатлик») sheet-for-sheet: shift totals in row 1,
# headers in row 2, position rows from row 3, the per-team block (M:O) and the
# indicator block (P:Q).
#
# Only the four true inputs are written as values — Трудоемкость (C), Команда
# (D), Факт (G), ПЛАН (H) — plus O. SONI (N), the team block's headcount.
# EVERYTHING else is a live formula, so editing any of those recalculates the
# whole sheet exactly as the manual form does. Labels stay in the template's
# original mixed ru/uz wording regardless of UI language.
# L was the form's empty spacer; from 2026-09-14 it carries the line's GROUP of
# its Команда (services/wc_group.py) — a value, like Команда beside it, and blank
# for a line of the whole work centre. The same header text is what the catalog
# import finds a «Группа» column by, so an exported form re-imports its groups.
ABC_HEADERS = ["Сап код", "SKU", "Трудоемкость", "Команда", "ЛЮДИ", "вып %",
               "Факт", "ПЛАН", "Общ.трудаёмкост", "Минут", "Парето", "Группа"]
# F is I's TWIN and must stay sized like it. Both hold minutes — F the actual
# (C*G/60), I the plan (C*H/60) — so their per-row values and their row-1 sums
# are the same magnitude. F was 8, wide enough for one position's «466,0» and
# not for the sum of 170 of them: F1 printed ######## on every exported file,
# which reads as a broken formula and was reported as one.
ABC_WIDTHS = {"A": 12.5, "B": 42, "C": 12.5, "D": 10.5, "E": 8, "F": 12.5, "G": 9.5,
              "H": 9, "I": 12.5, "J": 8.5, "K": 8.5, "L": 8, "M": 10, "N": 8.5,
              "O": 15, "P": 50, "Q": 11}
# Bordered formula rows under the data, for SKUs the brigadir adds by hand. 0 by
# the operator's call (2026-08-31): 15 of them printed a block of 0.0 / 0% rows
# under every catalog, which reads as data. Raising it again is this one number.
ABC_SPARE_ROWS = 0
# The «Pozitsiyalar» table columns the form already carries (2026-10-29, the
# operator: «keep that style, but when new columns are added add them also»).
# Every OTHER column the table shows — «Birlik», «Bajarish %», «Kontiner
# krishka», «Manba», and whatever the table gains later — is INSERTED after
# ПЛАН (H), in the table's order, exactly where the brigadirs insert their own
# columns by hand; everything from «Общ.трудаёмкост» on moves right with it.
# `seq` is the table's own row counter, which Excel's row numbers already are.
# `actual_labor` is the form's F (C*G/60 — the form heads it «вып %»).
ABC_FORM_KEYS = frozenset({"seq", "sap_code", "name", "labor", "wc", "wc_group",
                           "people", "actual_labor", "fact", "plan", "labor_total",
                           "minutes", "pareto"})
ABC_EXTRA_AT = 9      # the first inserted column — straight after ПЛАН (H)
ABC_EXTRA_MAX = 60    # a column count no table reaches; bounds the body
                      # (30 until 2026-12-23: the table has 32, the last one fell out)
ABC_DATA_START = 3    # first position row (row 1 = totals, row 2 = headers)
ABC_TEAM_START = 3    # first row of the M:O per-team block — level with the
                      # positions and the indicators. The manual form started it
                      # at 6, under a header row that lived in the departed P:W.

# Per-команда identity colour — MUST stay in sync with `WC_PALETTE` / `wcColor`
# in frontend/src/pages/Production.jsx so a team wears the same colour in the
# export as it does in the «Позиции» table (hash of the code → palette slot).
WC_PALETTE = ["6366F1", "0EA5E9", "10B981", "F59E0B", "EF4444", "EC4899",
              "8B5CF6", "14B8A6", "F97316", "84CC16", "06B6D4", "A855F7"]
WC_TINT = 0.16       # chip background = colour blended onto white, as in the app


@lru_cache(maxsize=256)
def _wc_style(code: str) -> tuple:
    """(fill, font colour) for a work-center chip — pale tint + the colour itself."""
    h = 0
    for ch in code:
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF          # JS: (h*31 + charCodeAt) >>> 0
    hexc = WC_PALETTE[h % len(WC_PALETTE)]
    rgb = (int(hexc[0:2], 16), int(hexc[2:4], 16), int(hexc[4:6], 16))
    tint = "".join(f"{round(c * WC_TINT + 255 * (1 - WC_TINT)):02X}" for c in rgb)
    return PatternFill("solid", fgColor=tint), hexc


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
# The admin panel's «production» tab (upload, catalog import, autofill, work
# centres) — an admin or a holder of `admin.tab.production`.
_verify_admin = require_tab("production")
# The admin «Ishlab chiqarish» page's own doors — the upload, the register,
# «ПЛАН из SAP», the work centres and the catalog import: the whole tab, the
# upload-only `production.sap.upload`, or a plant × shift grant
# `production.sap.<f>.<s>`. WHICH units each may touch is `_sap_reach`'s.
_verify_sap = require_cap(tab_cap("production"), CAP_PROD_UPLOAD, *SAP_SLOT_CAPS)


def _sap_reach(db: Session, payload: dict, settings: bool = False) -> Optional[set]:
    """THE plant × shift reach on the SAP page (2026-12-09). ``None`` = every
    unit: an admin or a holder of the whole tab — and, for the upload and the
    register's read alone (``settings`` False), the older upload-only
    `production.sap.upload` (2026-11-30). Else the (factory_id, shift) pairs
    the caller's `production.sap.<f>.<s>` grants name. A unit with no plant or
    no shift sits in no pair, so only a whole-tab holder reaches it."""
    held = caller_caps(db, payload)
    if tab_cap("production") in held or (not settings and CAP_PROD_UPLOAD in held):
        return None
    return {(f, sh) for f, sh in SAP_SLOTS if sap_slot_cap(f, sh) in held}


def _slot_of(db: Session, ids) -> dict:
    """{manager_id: (factory_id, shift)} for these units."""
    ids = list(ids)
    if not ids:
        return {}
    return {m: (f, sh) for m, f, sh in db.query(
        Manager.id, Manager.factory_id, Manager.shift).filter(Manager.id.in_(ids)).all()}


def _check_reach(db: Session, payload: dict, ids, settings: bool = True) -> None:
    """403 when any of these units sits outside the caller's plant × shift."""
    reach = _sap_reach(db, payload, settings)
    if reach is None:
        return
    slots = _slot_of(db, ids)
    out = [m for m in ids if slots.get(m) not in reach]
    if out:
        raise HTTPException(status_code=403, detail="Bu brigadir sizning zavod va smenangizga kirmaydi")


def _auto_targets(db: Session, payload: dict, slots) -> tuple[list, Optional[set]]:
    """(targets, the pairs they were cut to) of an upload that names nobody:
    the auto-fill set, cut to the caller's plant × shift and to the pairs the
    upload was pointed at (`slots`) — a shift's upload never re-ingests another
    shift's units. A tab opened before 2026-12-09 sends no `slots`: the whole
    reach, as it always meant."""
    reach = _sap_reach(db, payload)
    picked = _parse_slots(slots)
    limit = reach if picked is None else (picked if reach is None else picked & reach)
    auto = _autofill_manager_ids(db)
    if limit is not None:
        slot = _slot_of(db, auto)
        auto = {m for m in auto if slot.get(m) in limit}
    return sorted(auto), limit


def _parse_slots(raw) -> Optional[set]:
    """The plant × shift pairs an upload was pointed at («f:s», blank = none)."""
    if not raw or not isinstance(raw, (list, tuple)):   # a direct call passes Form(None)
        return None
    out = set()
    for v in raw:
        f, _, sh = str(v).partition(":")
        try:
            out.add((int(f) if f else None, int(sh) if sh else None))
        except ValueError:
            continue
    return out
# The catalog / staffing writes the /production page itself calls: the tab's
# holder, or a holder of the page's admin powers (`page.admin.production`).
_catalog_admin = require_cap(tab_cap("production"), page_admin_cap("production"))


def _shift_manager_units(payload: dict, db: Session) -> list[int]:
    """The units a shift-manager covers — every unit, every plant since
    2026-11-04, read from ``services/shift_scope.py`` so this page cannot
    disagree with /staff about who somebody manages.
    """
    rp = db.query(RoleProfile).filter(
        RoleProfile.id == payload.get("role_id"),
        RoleProfile.role == "shift-manager",
    ).first()
    if not rp:
        raise HTTPException(status_code=403, detail="No shift-manager profile")
    return shift_scope.unit_ids(db, payload.get("role_id"))


def _configured_manager_ids(db: Session, among=None) -> set[int]:
    """Managers whose ABC production is set up — they have a catalog (pp_products)
    or at least one uploaded daily snapshot (pp_daily). Only these have a
    meaningful dashboard, so they are the only units offered in the picker.
    `among` (a few unit ids) asks about those units alone."""
    cat, day = db.query(PPProduct.manager_id), db.query(PPDaily.manager_id)
    if among is not None:
        cat = cat.filter(PPProduct.manager_id.in_(among))
        day = day.filter(PPDaily.manager_id.in_(among))
    ids = {m for (m,) in cat.distinct()}
    ids |= {m for (m,) in day.distinct()}
    return ids


def _service_unit_ids(db: Session) -> set[int]:
    """The SERVICE units: загрузка switched off AND no production set up — the
    Verifix-made supply / kitchen / washing / cold-room brigadirs. They stay on
    KPIs and cells; a workload page leaves them out (2026-12-25). Almaty is off
    too but keeps a catalog, so it is not one; both conditions are asked so a
    counted unit with no catalog yet is never hidden."""
    off = {m for (m,) in db.query(Manager.id).filter(Manager.zagruzka_on.is_(False))}
    return off - _configured_manager_ids(db, among=off) if off else set()


def _autofill_off_ids(db: Session) -> set[int]:
    """Brigadirs an admin has switched OFF. An absent row means ON, so this is
    the whole of what the register says — never invert it into an "on" list."""
    return {m for (m,) in db.query(PPManagerSetting.manager_id).filter(
        PPManagerSetting.auto_fill.is_(False)).all()}


def _autofill_manager_ids(db: Session) -> set[int]:
    """THE set an SAP upload reaches when it names nobody: every CONFIGURED
    brigadir minus the ones switched off.

    Configured keeps the fan-out to the units that keep production at all. It
    used to be load-bearing as well: an unconfigured unit has no catalog and no
    work centers, so _ingest_for_manager's two scope filters both fell through
    and it was written the ENTIRE plant file. From 2026-10-26 `_scoped_faza`
    hands a unit with no catalog line that day nothing whatever reaches it —
    configured or not, named or not, work-centre rows or not — and the upload
    names it in `empty_targets` instead. That matters here because
    «configured» counts a unit's old pp_daily rows too: a unit whose cells all
    moved to another brigadir (their positions follow them, `catalog_follow`)
    stays in this set with no line left, and is now given 0 rows."""
    return _configured_manager_ids(db) - _autofill_off_ids(db)


def _resolve_manager_id(payload: dict, requested: Optional[int], db: Session,
                        day: Optional[date] = None) -> int:
    """Resolve the single brigadir unit a request targets, enforcing role scope:

        supervisor    → pinned to their own unit (JWT role_id); ?manager_id= ignored.
        leader        → pinned to the unit their cells stand in — their own unit
                        (a leader's JWT role_id) unless every cell they own sits
                        in one OTHER unit (`cells_units_for_leader`: a leader
                        counted under one brigadir while the cell's load is kept
                        in a unit of its own) — and narrowed to the cells they
                        own by _leader_wc_scope on top of this. Cells standing
                        in SEVERAL units (one moved to another brigadir, one
                        stayed — `catalog_follow`): ?manager_id= picks one of
                        those units, else the one holding most of their cells;
                        never the profile unit, which may hold none of them.
        shift-manager → any unit *in their own shift* (?manager_id= required).
        top-manager   → any unit (?manager_id= required).
        admin         → any unit (?manager_id= required).

    Everyone else is refused. Shift scope is enforced here (not only in the
    picker) so a shift-manager can't reach another shift by forging manager_id.

    A personal ``page.view.production`` grant at "all" is the one way out of
    those pins: it makes the caller reach every configured unit, whatever their
    role — with their own unit still the default when no manager_id is sent, so
    a granted supervisor's dashboard opens exactly where it used to.

    `day` is the day the request reads or writes: a leader is pinned to the unit
    their cells stood in ON that day (2026-10-26) — a cell's positions follow it
    from its move day (`catalog_follow`), so a day before the move is still the
    old unit's, and a day after it the new one's. Omitted (a request with no
    day), the unit the cells stand in now.
    """
    role = payload.get("role")
    sees_all = page_scope_is_all(db, payload, "production")
    if role in ("supervisor", "leader") and not (sees_all and requested):
        mid = payload.get("role_id")
        if role == "leader":
            # Their cells' unit is the only place a leader's page has anything
            # to show: the cells are all it is narrowed to. With cells in two
            # or more units the request picks one of them (the page's unit
            # switch, `leader_units` on the dashboard) — any other id is not
            # theirs to read and falls back to the first.
            units = cells_units_for_leader(db, viewer_leader_profile_id(db, payload), day)
            if requested and int(requested) in units:
                mid = int(requested)
            elif units:
                mid = units[0]
        elif requested and int(requested) != int(mid or 0):
            # A brigadir with a unit on EACH shift (services/unit_twins) picks
            # the other one by shift; any other id falls back to their own.
            from app.services import unit_twins
            if int(requested) in unit_twins.twin_ids(db, mid):
                mid = int(requested)
        if not mid:
            raise HTTPException(status_code=403, detail="No unit assigned to this profile")
        return int(mid)
    if sees_all or role in ("admin", "top-manager", "shift-manager"):
        if not requested:
            raise HTTPException(status_code=400, detail="manager_id is required")
        mid = int(requested)
        mgr = db.query(Manager).filter(Manager.id == mid, Manager.archived.is_(False)).first()
        if not mgr:
            raise HTTPException(status_code=404, detail=f"Manager {mid} not found")
        if (role == "shift-manager" and not sees_all
                and not shift_scope.covers(db, payload.get("role_id"), mid)):
            raise HTTPException(status_code=403, detail="This unit is not yours to read")
        # A top-manager pinned to one plant reads that plant's units only
        # (`factory_scope.viewer_unit_ids`, 2026-11-26).
        plant = factory_scope.viewer_unit_ids(db, payload)
        if plant is not None and mid not in plant:
            raise HTTPException(status_code=403, detail="This unit is not in your plant")
        return mid
    raise HTTPException(status_code=403, detail="Not allowed to view production data")


def _leader_cut(db: Session, pid: int, day: Optional[date],
                mid: Optional[int]) -> Optional[int]:
    """The unit a leader's scope is cut to: `mid` — the unit
    `_resolve_manager_id` pinned the request to — when their cells stand in two
    or more units that day and it is one of them, so a unit's page lists only
    the cells standing in it (a code they run in the OTHER unit may name lines
    here that are somebody else's). None otherwise: every cell of theirs, as
    always — a leader with one unit reads exactly what they read before."""
    if mid is None:
        return None
    units = cells_units_for_leader(db, pid, day)
    return int(mid) if len(units) > 1 and int(mid) in units else None


def _leader_units(db: Session, payload: dict,
                  day: Optional[date] = None) -> Optional[list[dict]]:
    """`[{id, name, cells}]` — the units a LEADER's cells stand in ON `day`,
    most cells first (`cells_units_for_leader`), each with the verifix codes
    of their cells there, when there are TWO or more: what the page's unit
    switch offers. None for a leader with one unit (or none), for a leader
    holding «see all» (they pick any unit like an admin) and for every other
    role."""
    if payload.get("role") != "leader" or page_scope_is_all(db, payload, PAGE):
        return None
    pid = viewer_leader_profile_id(db, payload)
    units = cells_units_for_leader(db, pid, day) if pid else []
    if len(units) < 2:
        return None
    from app.services import cell_archive
    from app.services.cell_lookup import leader_cells_in
    names = _unit_names(db, units)
    # The cells that exist that day — the ones the units were counted by
    # (an archived cell is not one of the leader's cells to read).
    return [{"id": u, "name": names.get(u),
             "cells": sorted({c.verifix_code
                              for c in cell_archive.alive_on(leader_cells_in(db, pid, u, day),
                                                             day or cell_archive.today())
                              if c.verifix_code})}
            for u in units]


def _leader_wc_scope(db: Session, payload: dict,
                     day: Optional[date] = None,
                     mid: Optional[int] = None) -> Optional[set[str]]:
    """The work centers a LEADER may see: the normalised SAP codes of the cells
    they own (``cells.sap_code`` = ``pp_daily.work_center`` — the join the cells
    registry was seeded for).

    ``None`` = no cell pin, i.e. the whole unit — every other role, and a leader
    holding ``page.view.production`` at "all", since that grant is the deliberate
    way out of every scope pin on this page.

    An EMPTY set is a real answer, NOT "no filter": a leader with no cells (or
    whose cells carry no SAP code yet) owns no work center, so their page shows
    nothing rather than the whole brigadir's unit.

    `day` = the cells they ran ON that day (`cell_lookup.sap_codes_for_leader`),
    the same day `_resolve_manager_id` pins the unit by. `mid` = the unit it
    pinned: a leader whose cells stand in several units is cut to the cells
    standing in that one (`_leader_cut`).
    """
    if payload.get("role") != "leader" or page_scope_is_all(db, payload, PAGE):
        return None
    pid = viewer_leader_profile_id(db, payload)
    if not pid:
        raise HTTPException(status_code=403, detail="No leader profile resolved for this account")
    return sap_codes_for_leader(db, pid, day, unit=_leader_cut(db, pid, day, mid))


def _leader_group_scope(db: Session, payload: Optional[dict],
                        day: Optional[date] = None,
                        mid: Optional[int] = None) -> Optional[set]:
    """The (work centre, GROUP) pairs a LEADER may see — `_leader_wc_scope` one
    level down (services/wc_group.py), read through `wc_group.in_scope`.

    A leader of cell 7421 (A2894 · A) sees group A and the ungrouped part of
    A2894, never group B: once a work centre is split into groups, owning one of
    its cells is no longer owning all of it. Same None / empty-set rule as the
    code scope, and the code scope still guards every code-level check.

    `day` = the cells they ran that day, each with its letter ON that day
    (`cell_lookup.sap_groups_for_leader`): the letter the day's catalog lines
    were cut by. `mid` cuts to the cells standing in that unit, as
    `_leader_wc_scope` does."""
    if not payload or payload.get("role") != "leader" or page_scope_is_all(db, payload, PAGE):
        return None
    pid = viewer_leader_profile_id(db, payload)
    if not pid:
        raise HTTPException(status_code=403, detail="No leader profile resolved for this account")
    return _whole_at_lone(db, sap_groups_for_leader(db, pid, day, unit=_leader_cut(db, pid, day, mid)),
                          mid, day)


def _lone_wcs(db: Session, mid: Optional[int], day: Optional[date]) -> set[str]:
    """The normalised work centres ONE cell of the unit stands at on `day` —
    THE single-cell rule (`wc_group.is_lone`), counted over the very cells
    `_build_dashboard` hands the engine as `wc_cells` (the unit's cells ON the
    day that carry a SAP code and are not archived). Such a work centre has no
    groups: the letter its cell, a line or a pin still carries there is read
    as none on this page and by every door behind it."""
    if mid is None:
        return set()
    day = day or cell_archive.today()
    cells = _unit_cells_on(db, int(mid), day, Cell.sap_code.isnot(None),
                           cell_archive.alive_clause(day))
    return {code for (_m, code) in wc_group.lone_codes(cells, units={c.id: int(mid) for c in cells})}


def _whole_at_lone(db: Session, pairs: Optional[set], mid: Optional[int],
                   day: Optional[date], lone: Optional[set] = None) -> Optional[set]:
    """A group scope with every single-cell work centre read WHOLE: the pair
    of a lettered cell that stands alone at its code becomes (code, None),
    which `wc_group.in_scope` reads as «the whole work centre is theirs». A
    letter tells cells apart, and there is nobody to tell this one from — so
    its leader (or a «Yacheyka» pick of it) reaches every line and every pin
    of the work centre, the ones filed under another letter included. `lone`
    = `_lone_wcs` already read by the caller. Asked only when a pair carries a
    letter, so a scope with none costs no query."""
    if not pairs or not any(g for _c, g in pairs):
        return pairs
    if lone is None:
        lone = _lone_wcs(db, mid, day)
    return {(c, None if c in lone else g) for c, g in pairs}


# Cells the «Yacheyka» pick never offers (the operator, 2026-11-24: «in
# workload file for Aripova Manzura can you remove the teams 0812 0822 2511 …
# it should not affect anything»). Service cells of her unit with no positions
# on this page; they stay in the unit, and every other page — attendance, KPI,
# the загрузка's figures — reads them exactly as before. Only this list loses
# them (and a pick naming one is dropped like any pick not offered).
PICK_HIDDEN_CODES = frozenset({"0812", "0822", "2511"})


def _pick_cells(db: Session, payload: dict, day: Optional[date], mid: int) -> list[dict]:
    """The cells the page bar's «Yacheyka» pick offers: every cell standing in
    the unit that day with a SAP code (`cell_lookup.unit_cells` — a cell with
    none names no work centre, so it has nothing on this page). A LEADER pinned
    to their own cells is offered those alone — the pick narrows a page, it
    never widens one."""
    cells = [c for c in unit_cells(db, mid, day)
             if (c.get("verifix_code") or "").strip() not in PICK_HIDDEN_CODES]
    if payload.get("role") == "leader" and not page_scope_is_all(db, payload, PAGE):
        pid = viewer_leader_profile_id(db, payload)
        own = {c.id for c in leader_cells_on(db, pid, day or cell_archive.today())} if pid else set()
        cells = [c for c in cells if c["id"] in own]
    return cells


def _cell_pick(db: Session, payload: dict, day: Optional[date], mid: int,
               cell_ids, offered: Optional[list[dict]] = None,
               lone: Optional[set] = None) -> Optional[tuple[set[str], set]]:
    """The «Yacheyka» pick (2026-11-10) as the scope a leader's page is read
    by: (work-centre codes, {(code, group|None)}) of the picked cells, handed
    to `_build_dashboard` as `wc_scope` / `group_scope`. So a picked cell's
    page is exactly its leader's page: the engine runs over the cell's work
    centres and the output loses the other groups' lines, every figure kept
    stays the brigadir's.

    `None` = no pick. A picked id that is not one of `_pick_cells` that day (a
    pick carried over from another unit or day, or another leader's cell) is
    dropped, and a pick left with nothing is no pick — the whole page, never an
    empty one. `offered` = `_pick_cells` already read by the caller.

    A picked cell standing ALONE at its work centre is picked whole
    (`_whole_at_lone`; `lone` = `_lone_wcs` already read by the caller)."""
    # A handler called directly (the tests) hands over its unresolved Query default.
    ids = {int(i) for i in cell_ids if i} if isinstance(cell_ids, (list, tuple, set)) else set()
    if not ids:
        return None
    if offered is None:
        offered = _pick_cells(db, payload, day, mid)
    cells = [c for c in offered if c["id"] in ids]
    if not cells:
        return None
    return ({norm_code(c["sap_code"]) for c in cells},
            _whole_at_lone(db, {(norm_code(c["sap_code"]), c.get("wc_group") or None)
                                for c in cells}, mid, day, lone))


def _group_or_400(value) -> Optional[str]:
    """`wc_group.norm_group`, with a refusal the client can print as it is."""
    try:
        return wc_group.norm_group(value)
    except wc_group.InvalidGroup as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def _uom_or_400(value) -> Optional[str]:
    """`pp_uom.norm_uom`, with a refusal the client can print as it is."""
    try:
        return pp_uom.norm_uom(value)
    except pp_uom.InvalidUom as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def _in_scope(scope: Optional[set[str]], code) -> bool:
    """Is this work center inside the caller's cell scope? True for everyone who
    has no scope pin, so call sites read the same for scoped and unscoped roles."""
    return scope is None or norm_code(code) in scope


def _constants(db: Session) -> tuple[float, float]:
    rows = {r.key: r.value for r in db.query(AppSetting).filter(
        AppSetting.key.in_(["pp_shift_min", "pp_productive_min"])).all()}
    def num(k, default):
        try:
            return float(rows[k])
        except (KeyError, ValueError, TypeError):
            return default
    return num("pp_shift_min", DEFAULT_SHIFT_MIN), num("pp_productive_min", DEFAULT_PRODUCTIVE_MIN)


def _day_pin(db: Session, manager_id: int, day: date) -> Optional[float]:
    """The «Odamlar soni» efficiency pinned for one (brigadir, date), if any."""
    row = db.query(PPDaySetting).filter(
        PPDaySetting.manager_id == manager_id, PPDaySetting.date == day).first()
    return float(row.productive_min) if (row and row.productive_min is not None) else None


def _unit_per_head(wcs, fallback: float) -> float:
    """The unit's own productive minutes per head — Σcapacity ÷ Σштатка.

    pp_work_centers.capacity is W × a per-head rate, and that rate differs per
    brigadir (425/head on one unit, ~407.5 on another). Averaging it back out
    gives the efficiency the unit is ACTUALLY running at, which is what the box
    must show on open — otherwise the suggestion column would contradict the
    staffing cards until the user pressed Save."""
    cap_sum = sum(float(w.capacity) for w in wcs if w.capacity and w.shtatka)
    sht_sum = sum(int(w.shtatka) for w in wcs if w.capacity and w.shtatka)
    return (cap_sum / sht_sum) if sht_sum > 0 else fallback


def _parse_date(s: Optional[str]) -> date:
    if not s:
        return date.today()
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="date must be YYYY-MM-DD")


def _unit_cells_on(db: Session, manager_id: int, day: date, *crit, order=()) -> list:
    """The unit's cells ON `day` matching `crit`, in `order` — `cell_links`
    (2026-10-12): a cell moved to another brigadir since is still the old
    unit's on the days before the move, and one moved in is not yet the new
    unit's. With no cell's unit changed after `day` it is exactly the current
    selection (`Cell.manager_id == manager_id`)."""
    from sqlalchemy import or_
    from app.services import cell_links
    moved = cell_links.changed_since("manager_id", day) if day else set()
    cond = Cell.manager_id == manager_id
    if moved:
        cond = or_(cond, Cell.id.in_(moved))
    q = db.query(Cell).filter(cond, *crit)
    if order:
        q = q.order_by(*order)
    cells = q.all()
    if moved:
        # Only a cell whose unit changed after `day` is resolved; every other
        # cell answers by its column — the fast path's own answer.
        on = cell_links.map_on([c for c in cells if c.id in moved], "manager_id", day)
        cells = [c for c in cells if on.get(c.id, c.manager_id) == manager_id]
    return cells


def _iso(v):
    return v.isoformat() if v is not None and hasattr(v, "isoformat") else v


def _archived_lines(db: Session, cat, quantities: dict,
                    manager_id: int) -> list[dict]:
    """The archived lines of the catalog this day reads, newest set aside
    first — what the «Arxiv» card lists and brings back.

    Who set a line aside and when lives on the CURRENT row only (a frozen
    catalog keeps `active`, not that), so a past day reads it from there; a
    line restored or deleted since simply has none. Looked up by ID alone,
    never by unit: a line that has since followed its cell to another brigadir
    (services/catalog_follow) is still this day's line, and its row now names
    the other unit. `manager_id` is kept for the caller's signature.
    `plan_qty` / `actual_qty` are the day's figures for the line's SKU at its
    Команда, the file's or somebody's — what tells a reader the plan is asking
    for it again.

    `twin_live` — the day's catalog has an ACTIVE line that is the same
    position (`catalog_ownership.join_ident`): the archived copy a cell's move
    JOINED into the twin the unit already had (ruling 5 — one quantity, split
    between the cells). It is not waiting to come back, so the card neither
    counts it nor offers to restore it. Only a copy a JOIN archived
    (`archived_by` is `catalog_follow.ARCHIVED_BY`): two identical lines, or
    one typed in another case, that a PERSON set aside are ordinary archived
    lines — counted, and offered back exactly as the restore door accepts."""
    from app.services.catalog_follow import ARCHIVED_BY
    from app.services.catalog_ownership import join_ident
    gone = [p for p in cat.lines if not p.active]
    if not gone:
        return []
    meta = {p.id: p for p in db.query(PPProduct).filter(
        PPProduct.id.in_([p.id for p in gone if p.id is not None]),
        PPProduct.active.is_(False)).all()} if cat.frozen else {p.id: p for p in gone}
    live = {join_ident(p) for p in cat.lines if p.active}
    out = []
    for p in gone:
        m = meta.get(p.id)
        q = quantities.get((daily_key(p.sap_code, p.name), p.work_center)) or {}
        out.append({
            "id": p.id, "sap_code": p.sap_code or "", "name": p.name or "",
            "work_center": p.work_center or "", "wc_group": p.wc_group,
            "op": p.op,
            "labor_time": float(p.labor_time) if p.labor_time is not None else None,
            "auto_fill": bool(p.auto_fill),
            "archived_at": _iso(getattr(m, "archived_at", None)),
            "archived_by": getattr(m, "archived_by", None),
            "archived_from": _iso(getattr(m, "archived_from", None)),
            "plan_qty": q.get("plan_qty") or 0.0,
            "actual_qty": q.get("actual_qty") or 0.0,
            "twin_live": (ARCHIVED_BY in (getattr(p, "archived_by", None),
                                          getattr(m, "archived_by", None))
                          and join_ident(p) in live),
        })
    out.sort(key=lambda r: (r["archived_at"] or "", r["id"] or 0), reverse=True)
    return out


def _build_dashboard(db: Session, manager_id: int, day: date,
                     wc_scope: Optional[set[str]] = None,
                     payload: Optional[dict] = None,
                     group_scope: Optional[set] = None,
                     totals_only: bool = False,
                     rows_only: bool = False) -> dict:
    """The unit's dashboard for one day, optionally narrowed to ``wc_scope`` —
    the work centers of a leader's own cells.

    The narrowing happens on the INPUTS (catalog, work centers, day snapshot,
    staffing pins), so every derived number the engine returns — totals, KPIs,
    Парето, unknown SKUs — is computed over the scoped set instead of being
    filtered afterwards, and the page adds up on its own terms.

    `group_scope` narrows a leader one level further, to the GROUPS of a work
    centre their cells are (`_leader_group_scope`) — and it is the one narrowing
    applied to the OUTPUT instead. A group's figures are a SHARE
    (`wc_group.share`) that depends on every sibling group and on the part no
    letter claims, so an engine run over one leader's groups states another
    N, load and ЛЮДИ/Минут for the same work centre than the brigadir's page
    does (A2894: 7 people for the admin, 4 for the leader of group A), and the
    leader's ABC file inherits it. So the engine runs over the leader's CODES,
    exactly as it did before groups, and only its output loses the other
    groups' entries and lines: every figure left is the brigadir's. It is
    derived from `payload` whenever a code scope is given and it is not, so a
    caller cannot hand a leader the other groups of a shared work centre by
    forgetting it.

    `totals_only` answers ``{"totals": …}`` and stops right after the engine:
    the shift report and the checklist's «Bajarish %» read nothing else, and
    the ~12 queries after it (фаза ops, reconciliation, the attendance staffing,
    the cells registry, team clocks, the day lock, the catalog's edit day) only
    dress the page (2026-11-14 speed audit: ~409k builds on production). Nothing
    after the engine touches the totals — the group cut leaves them whole.

    `rows_only` answers ``{"rows": …}`` the same way, after the group cut: the
    external API's /production reads the rows alone (2026-11-27 speed audit:
    ~540 → ~200 queries and 0.5–0.8 s → 0.2 s per all-cells call, answers
    byte-identical). Nothing after the cut touches a row field it sends —
    only `op` is added to a row below, and it does not send that.
    """
    if group_scope is None and wc_scope is not None and payload is not None and not totals_only:
        group_scope = _leader_group_scope(db, payload, day, manager_id)
    # The catalog AS IT STOOD ON THIS DAY (services/pp_catalog.py): an edit
    # counts from the shift it is made in, so a past day keeps its own lines,
    # labor times and work centres.
    cat = pp_catalog.at(db, manager_id, day)
    products = cat.active_lines
    wcs = cat.active_work_centers
    daily = db.query(PPDaily).filter(PPDaily.manager_id == manager_id, PPDaily.date == day).all()
    wc_daily = db.query(PPWorkCenterDaily).filter(
        PPWorkCenterDaily.manager_id == manager_id, PPWorkCenterDaily.date == day).all()
    # The line ranking is read off EVERY line of the unit, active or not — see
    # pp_calc.line_numbers. Computing it over the scoped/active set instead would
    # re-point a stored per-line value the moment a line above it was unticked,
    # or give a leader a different rank for the same line than the writer used.
    all_products = cat.lines
    keys = line_keys(all_products)
    sizes = group_sizes(all_products)
    line_daily = db.query(PPLineDaily).filter(
        PPLineDaily.manager_id == manager_id, PPLineDaily.date == day).all()
    if wc_scope is not None:
        products = [p for p in products if _in_scope(wc_scope, p.work_center)]
        wcs = [w for w in wcs if _in_scope(wc_scope, w.code)]
        daily = [d for d in daily if _in_scope(wc_scope, d.work_center)]
        wc_daily = [o for o in wc_daily if _in_scope(wc_scope, o.work_center)]
    # The whole-centre pins (wc_group IS NULL) feed N and the штатка exactly as
    # before; the GROUP pins travel separately — mixing them into one dict keyed
    # by the work centre would let a group row overwrite the whole-centre one.
    wc_overrides = {o.work_center: {"people": o.people, "shtatka": o.shtatka}
                    for o in wc_daily if not o.wc_group}
    group_overrides = {(o.work_center, o.wc_group): {"people": o.people}
                       for o in wc_daily if o.wc_group}

    # The unit's registry cells at each of the dashboard's own work-centre codes
    # — the cells a grouped work centre hands its minutes to. Codes meet through
    # `norm_code`, so «a2894» typed on a cell and «A2894» on the catalog are one
    # work centre. Unscoped on purpose: how many cells stand at a code is a fact
    # about the unit, and the split rule needs every one of them.
    cells_at: dict[str, list] = defaultdict(list)
    # verifix code → (normalised work centre, letter): where a worker the
    # attendance places in that cell stands on THIS page (`_verifix_staffing`).
    wc_of_code: dict[str, tuple[str, Optional[str]]] = {}
    # A cell archived before the day is not one of them (`cell_archive`): its
    # letter claims nothing, so its share falls to the cells still standing.
    # The unit's cells ON the day (`cell_links`) — the current ones when no
    # cell moved after it — each with the letter it carried ON the day
    # (`with_letters_on`, 2026-10-26): a move that re-lettered a cell, or gave
    # its lone sibling a letter, counts from the move, and the day's catalog
    # lines still carry the old letters, so a past day must split by them too.
    from app.services import cell_links
    day_cells = cell_links.with_letters_on(
        _unit_cells_on(db, manager_id, day, Cell.sap_code.isnot(None),
                       cell_archive.alive_clause(day),
                       order=(Cell.verifix_code, Cell.id)), day)
    for c in day_cells:
        n = norm_code(c.sap_code)
        if n:
            cells_at[n].append(c.wc_group or None)
            if c.verifix_code:
                wc_of_code[c.verifix_code] = (n, c.wc_group or None)
    # Every cell of the unit counted in the загрузка (`in_load`) keeps its team
    # on the page, SKUs or none (2026-12-02, the operator, after A14312's seven
    # lines were moved to A1437 and the team vanished: «don't stop showing the
    # cells even after there's not any SKU left on that cell»). Spelled as the
    # register / catalog / a pin already spells the code; a cell the catalog
    # names by its VERIFIX code (Axmedova's lines) is on the page under that
    # code already and is not added twice.
    spell = {norm_code(c): c for c in ({w.code for w in wcs} | {p.work_center for p in products}
                                       | {o.work_center for o in wc_daily}) if c}
    reg_codes = {w.code for w in wcs}
    cell_wcs: list[str] = []
    for c in day_cells:
        n = norm_code(c.sap_code)
        if (not n or not c.in_load or not _in_scope(wc_scope, n)
                or (c.verifix_code and norm_code(c.verifix_code) in spell)):
            continue
        code = spell.get(n, n)
        if code not in reg_codes and code not in cell_wcs:
            cell_wcs.append(code)
    wc_cells = {code: list(cells_at[norm_code(code)])
                for code in ({w.code for w in wcs} | {p.work_center for p in products}
                             | {o.work_center for o in wc_daily} | set(cell_wcs))
                if code and norm_code(code) in cells_at}

    line_overrides: dict[tuple[str, str, str], dict] = {}
    for lo in line_daily:
        if wc_scope is not None and not _in_scope(wc_scope, lo.work_center):
            continue
        line_overrides[(lo.qty_key, lo.work_center, lo.line_key)] = {
            "plan": (float(lo.plan_override) if lo.plan_override is not None else None),
            "actual": (float(lo.actual_override) if lo.actual_override is not None else None),
            # «Kontiner krishka» — typed for this line on this day, else None
            "container_cap": (float(lo.container_cap) if lo.container_cap is not None else None),
            # «Navbat» — the team's order for this line on this day, else None
            "priority": (int(lo.priority) if lo.priority is not None else None),
            # «Reja o'zgarishi» — the plan put in SAP's place (plan_requests)
            "plan_approved": (float(lo.plan_approved) if lo.plan_approved is not None else None),
        }

    quantities: dict[tuple[str, str], dict] = {}
    for d in daily:
        plan_eff = d.plan_override if d.plan_override is not None else d.plan_qty
        actual_eff = d.actual_override if d.actual_override is not None else d.actual_qty
        quantities[(d.sap_code, d.work_center)] = {
            "plan_qty": float(plan_eff or 0),
            "actual_qty": float(actual_eff or 0),
            "plan_overridden": d.plan_override is not None,
            "actual_overridden": d.actual_override is not None,
            # the snapshot as the file wrote it, for the «SAP» columns
            # (pp_calc.TYPED_ONLY_FROM) — never the override
            "sap_plan": float(d.plan_qty or 0),
            "sap_actual": float(d.actual_qty or 0),
            # a phase-split pair's early steps (pp_calc.SPLIT_WCS), read
            # by the line whose «Faza» names one of them (pp_calc.line_sap)
            "by_op": d.sap_by_op,
        }

    shift_min, global_pm = _constants(db)
    pinned_pm = _day_pin(db, manager_id, day)
    # pinned → that efficiency governs every cell; unpinned → each WC keeps its
    # configured capacity and the box merely reports the unit's current rate
    productive_min = pinned_pm if pinned_pm else _unit_per_head(wcs, global_pm)
    result = compute_dashboard(
        products=[{
            "id": p.id,
            "sap_code": p.sap_code, "name": p.name, "work_center": p.work_center,
            "labor_time": (float(p.labor_time) if p.labor_time is not None else None),
            "sort_order": p.sort_order,
            # its pinned «Faza» — picks a phase-split pair's step (pp_calc.line_sap)
            "op": p.op,
            # Whether the SAP upload fills this line — resolved by the engine
            # through pp_calc.takes_sap, never here, so the page and the
            # загрузка cannot disagree about which rows the file answers for.
            "auto_fill": p.auto_fill,
            "wc_group": p.wc_group,
            # «O'lchov birligi» (services/pp_uom) — read off the catalog THIS
            # DAY has, like every other field here, so a past day prints the
            # unit it was set with and a later edit never rewrites it.
            "uom": p.uom,
            **{c: (float(getattr(p, c)) if getattr(p, c) is not None else None)
               for c in pp_containers.CONTAINERS},
            "line_key": keys.get(p.id, ""),
            "group_size": sizes.get((daily_key(p.sap_code, p.name), p.work_center or ""), 1),
        } for p in products],
        quantities=quantities,
        work_centers=[{
            "code": w.code, "shtatka": w.shtatka,
            "capacity": (float(w.capacity) if w.capacity is not None else None),
            "sort_order": w.sort_order,
        } for w in wcs] + [{"code": code, "shtatka": 0, "capacity": None, "sort_order": 999}
                           for code in cell_wcs],
        shift_min=shift_min,
        productive_min=productive_min,
        wc_overrides=wc_overrides,
        ignore_capacity=pinned_pm is not None,
        line_overrides=line_overrides,
        # From `zagruzka_source.ZAGRUZKA_FROM` the TYPED «Bugungi fakt» is the
        # only headcount this page reports: the формула's ROUND(W × Q ÷ S) is a
        # suggestion and is no longer substituted for it. Same floor
        # `zagruzka_cell.o_soni` applies, so the fleet загрузка, the per-cell
        # page and the page the numbers are typed on all divide by one figure —
        # and a unit-day nobody typed reads «—» here exactly as it reads «Нет
        # данных» there, instead of the two contradicting each other. Days
        # before the floor are untouched.
        people_typed_only=zagruzka_source.uses_production(day),
        wc_cells=wc_cells,
        group_overrides=group_overrides,
        # …and the normal form codes are compared in when the engine decides
        # which work centres have a plan today (`people_locked`), so its lock
        # and `zagruzka_source.planned_wcs`' filter answer one question one way.
        norm_wc=norm_code,
        # From `pp_calc.TYPED_ONLY_FROM` ПЛАН/ФАКТ are what a person typed; the
        # SAP snapshot rides beside them in its own columns and counts nowhere.
        typed_only=not pp_sap_counts(day),
        # «ПЛАН/ФАКТ из SAP» (services/sap_qty, 2026-12-07): this unit-day's
        # SAP-coded lines read the file's numbers and nothing typed.
        sap_qty=sap_qty.on_day(sap_qty.eras(db), manager_id, day),
        # …and the LINES marked «SAP» on «Manba» (2026-12-15) — a label only.
        sap_lines=sap_qty.lines_on_day(sap_qty.line_eras(db), manager_id, day),
        # …and the marks that LOCK ПЛАН to the file (sap_qty.lock_eras).
        sap_lock_lines=sap_qty.lines_on_day(sap_qty.lock_eras(db), manager_id, day),
        # The trial «SAP reja from Manba» — one unit, every viewer (sap_mirror).
        sap_mirror_manual=sap_mirror.applies(db, manager_id, payload),
        # The day a step's share of its order is read on (pp_calc.STEP_SHARE).
        day=day,
        # A leader's page is the unit's page cut to their work centres, but «does
        # this day have a plan, and where» is still the UNIT's question — the
        # загрузка's filter and the save door both ask the whole unit. Over the
        # slice alone a work centre of theirs with no plan looked unlocked while
        # its pin counted nowhere and a new number was refused (400 wc_no_plan).
        planned_wcs=(None if wc_scope is None
                     else (_planned_at(db, manager_id, day) or frozenset())),
        # A second-shift team kept out of the unit's totals (wc_off_total).
        off_total_wcs=wc_off_total.codes(db, manager_id),
    )
    # True ⇒ on the panel ONLY as a cell of the unit: not registered, no plan
    # minutes, no typed pin — the list the page showed before 2026-12-02 is
    # every row without it (`auto_check_report.panel` reads it that way).
    pinned = {o.work_center for o in wc_daily if o.people is not None}
    for w in result["work_centers"]:
        w["cell_only"] = (w["work_center"] in cell_wcs and not w["total_labor"]
                          and w["work_center"] not in pinned)
    if totals_only:
        return {"totals": result["totals"]}
    if group_scope is not None:
        # The leader's slice is CUT from the code-scoped computation, never
        # recomputed (see the docstring): another group's lines and group
        # entries go, and everything kept — the work centre's people, load,
        # people_whole and people_overridden, each kept group's share, the kept
        # lines' ЛЮДИ/Минут and the totals over the leader's work centres —
        # stays exactly as the engine stated it for the brigadir. A line with no
        # letter is the whole work centre's and stays. Cut before
        # `missing_labor_count` below, which counts the lines the leader is
        # shown. The catalog stays whole, so another group's SKU is still a
        # catalog SKU and never surfaces as an «unknown SKU».
        result["rows"] = [r for r in result["rows"] if wc_group.in_scope(
            group_scope, r["work_center"], r.get("wc_group"))]
        for w in result["work_centers"]:
            w["groups"] = [g for g in (w.get("groups") or []) if wc_group.in_scope(
                group_scope, w["work_center"], g["group"])]
    if rows_only:
        return {"rows": result["rows"]}

    # SKUs present in the SAP snapshot but absent from the catalog. A code-less
    # line's key is synthetic (see daily_key) and can never come out of the SAP
    # join, so an orphaned one is not an «unknown SKU» — listing it would print a
    # code that exists nowhere but here.
    # Over EVERY line, archived ones included: an archived line's SKU is still
    # in the SAP scope (`_sap_scope_of` reads `cat.lines`), so the file keeps
    # filling its figures — that is what lets it come back whole — and it is
    # set aside on purpose, not unknown. It is listed in `archived` instead.
    catalog_keys = {(daily_key(p.sap_code, p.name), p.work_center) for p in cat.lines}
    unknown = sorted({k for k in quantities
                      if k not in catalog_keys and not is_local_key(k[0])})
    # The lines set aside (`active` False) on this day's catalog, for the
    # «Arxiv» card under the table. Unit-wide views only: a leader's page is
    # cut to their cells, and an archived line belongs to no cell's list.
    archived = (_archived_lines(db, cat, quantities, manager_id)
                if wc_scope is None else [])

    # Operation / phase code («Опер.») per (SKU, work center), surfaced from the
    # day's GLOBAL фаза upload (manager_id NULL) so the Positions table can show
    # it. The op lives only in the raw фаза rows ([order, op, wc, sku, …]); the
    # daily snapshot drops it. Distinct ops for one pair are joined with " / ".
    faza_up = db.query(PPUpload).filter(
        PPUpload.manager_id.is_(None), PPUpload.date == day,
        PPUpload.file_type == "faza").first()
    op_sets: dict[tuple[str, str], list[str]] = {}
    for fr in (faza_up.rows if faza_up else []):
        if len(fr) < 4:
            continue
        op, wc, sku = str(fr[1] or "").strip(), str(fr[2] or ""), str(fr[3] or "")
        if not op or not sku or sku == "—":
            continue
        ops = op_sets.setdefault((sku, wc), [])
        if op not in ops:
            ops.append(op)
    op_by_key = {k: " / ".join(sorted(v)) for k, v in op_sets.items()}
    # A catalog line may pin its own фаза (edited in the Positions modal); that
    # hand-entered value wins, so a position the upload doesn't cover still shows one.
    manual_op = {p.id: (p.op or "").strip() for p in products}
    for prow in result["rows"]:
        prow["op"] = (manual_op.get(prow.get("id"))
                      or op_by_key.get((prow["sap_code"] or "", prow["work_center"])))

    recon = db.query(PPReconciliation).filter(
        PPReconciliation.manager_id == manager_id, PPReconciliation.date == day).first()

    mgr = db.query(Manager).filter(Manager.id == manager_id).first()
    result.update({
        "manager_id": manager_id,
        "manager_name": mgr.name if mgr else None,
        "date": day.isoformat(),
        # «Сколько должна на штатке» is the WHOLE unit's manual headcount block —
        # it cannot be split per cell, so a cell-scoped view carries none of it
        # (the client hides the card too) rather than showing a leader numbers
        # that describe other people's cells.
        "reconciliation": {} if wc_scope is not None else (recon.data if recon else {}),
        "unknown_skus": [{"sap_code": s, "work_center": w} for s, w in unknown],
        "archived": archived,
        "missing_labor_count": sum(1 for r in result["rows"] if not r["has_labor"]),
        # ПЛАН/ФАКТ on this day are typed only (pp_calc.TYPED_ONLY_FROM); the
        # page drops the «Manba» column and the per-line SAP switch, which
        # answer nothing on such a day, and says where the file's numbers went.
        "typed_only": not pp_sap_counts(day),
        "typed_only_from": TYPED_ONLY_FROM.isoformat(),
        # The unit-day reads ПЛАН/ФАКТ from SAP on its SAP-coded lines
        # (`sap_locked` per row); the page locks those cells.
        "sap_qty": sap_qty.on_day(sap_qty.eras(db), manager_id, day),
        # May this viewer switch a line's «Manba» (`/api/production/sap-line`)?
        "can_sap_line": (bool(payload) and _may_sap_line(db, payload)
                         and not _manba_hidden(db, payload, manager_id)),
        # …and whether a «SAP» mark locks ПЛАН here (sap_qty.lock_eras)
        "sap_line_locks": sap_qty.locks_on(db, manager_id, day),
        # «Manba» not drawn for this viewer on this unit (sap_qty.MANBA_HIDDEN)
        "manba_hidden": _manba_hidden(db, payload, manager_id),
        # …on these work centres only (null = every one of the unit's)
        "sap_line_lock_wcs": (list(w) if (w := sap_qty.lock_wcs(db, manager_id)) is not None
                              else None),
        "today": cell_archive.today().isoformat(),
    })
    # what the «Odamlar soni» tab needs to show and reset the efficiency box
    result["constants"].update({
        "productive_min_global": global_pm,
        "productive_pinned": pinned_pm is not None,
    })

    _verifix_staffing(db, manager_id, day, wc_of_code, result, unit_wide=wc_scope is None)

    # Resolve each «Команда» (SAP work center) against the cells registry by
    # matching pp_work_centers.code → cells.sap_code, so the Positions column,
    # the Команда filter, the staffing cards and the «Odamlar soni» tab can all
    # show the canonical workshop name / owner next to the raw code. Every WC in
    # the positions rows also appears here, so this one map covers them client-
    # side. Empty until admins fill SAP codes in the Cells tab (unmatched → null).
    #
    # Scoped to THIS brigadir, because a SAP work centre is not unique: two
    # shifts stand at one, and a registry-wide lookup answered with whichever
    # cell sorted first — so this page named and linked another shift's cell.
    sap_tbl = by_sap(db, with_leader=True, manager_ids=[manager_id], day=day)
    for wc in result["work_centers"]:
        wc["cell"] = resolve_sap(sap_tbl, wc.get("work_center"), manager_id)
        # A single-cell work centre has no groups (`wc_group.is_lone`), so the
        # cell it names is named without the letter it may still carry — the
        # chip's tooltip would otherwise print «7421 · A» over a row that
        # lists no group.
        if wc["cell"] and wc["cell"].get("wc_group") and wc_group.is_lone(
                cells_at.get(norm_code(wc.get("work_center")), ())):
            wc["cell"] = {**wc["cell"], "wc_group": None}
        # A letter names ONE cell or none — an orphan letter must not borrow the
        # work centre's first cell, which is somebody else's (resolve_sap).
        for g in wc.get("groups") or []:
            g["cell"] = resolve_sap(sap_tbl, wc.get("work_center"), manager_id, g["group"])

    # The working clock each team starts from, for the «Konteynerlar · soatlik»
    # timeline (2026-11-12, CLAUDE.md «Hourly containers»): a cell's own
    # shift_start/shift_end, else its unit's shift default (`cell_hours`). Display
    # only — no figure, KPI or загрузка reads these clocks.
    _attach_team_clocks(db, mgr, result)

    # The day's lock rides on every dashboard, so the page can state it once at
    # the top instead of leaving the reader to notice that saving stopped
    # working. Same shape and same source as /idle-cell's banner — one ladder
    # (services/day_state), read through services/idle_lock, never a second
    # closing of this page's own. `payload` is optional so the export path,
    # which needs the numbers and not the lock, can go on calling this without
    # one; it only ever costs `can_reopen`, which is a question about a caller.
    result["day"] = idle_lock.day_info(db, manager_id, day, payload)
    # Which catalog this day reads, and whether an edit made now would reach
    # it. `from` is the first shift-day a catalog edit made at this moment
    # counts on (pp_catalog.unit_effective_day); a day before it keeps the
    # catalog it had, so the page offers no edit there.
    eff = pp_catalog.unit_effective_day(db, manager_id)
    result["catalog"] = {
        "from": eff.isoformat(),
        "editable": day >= eff,
        "dated": cat.frozen,
        # The «O'lchov birligi» options, served rather than held in a second
        # copy on the client: the list the picker offers and the list the
        # endpoint accepts can then never be two different lists, and a fifth
        # unit is one entry in services/pp_uom plus its four strings.
        "uoms": list(pp_uom.UOMS),
    }

    if wc_scope is not None:
        # Tell the client the page is pinned to the caller's own cells, and
        # which ones — so it can label the view and tell "no cells assigned to
        # me" (owned = 0) apart from "this unit has no data for that date".
        result["scope"] = {
            "kind": "leader",
            "cells": sorted(wc_scope),
            "work_centers": sorted(w["work_center"] for w in result["work_centers"]),
            **_leader_cell_notes(db, payload),
        }
    return result


def _leader_cell_notes(db: Session, payload: Optional[dict]) -> dict:
    """Why a leader's page may be empty, so it can say so instead of «no cell».

    `waiting`: cells picked for this leader whose «Boshqaruvchi» change has not
    landed yet. A pick counts from the day it is made (`cell_links.connected`),
    but one made while the cell's brigadir change is still waiting lands WITH
    that move, at the unit's next shift opening (`cell_links.record`), and
    until then `cells.leader_id` — what the scope reads — still names the
    previous holder. The profile page already lists such a
    pick, so the page must not say nothing is assigned (2026-10-14, cell 8911).
    `no_sap`: cells this leader runs now that carry no SAP code, so they name
    no work centre. Both empty for anyone else."""
    out: dict = {"waiting": [], "no_sap": []}
    pid = viewer_leader_profile_id(db, payload) if payload else None
    if not pid:
        return out
    from app.models import CellLinkEvent
    from app.services.cell_links import TZ as LINK_TZ
    out["no_sap"] = sorted(code for code, sap in
                           db.query(Cell.verifix_code, Cell.sap_code)
                           .filter(Cell.leader_id == pid).all()
                           if not norm_code(sap))
    rows = (db.query(Cell.verifix_code, CellLinkEvent.effective_from,
                     CellLinkEvent.effective_at)
            .join(CellLinkEvent, CellLinkEvent.cell_id == Cell.id)
            .filter(CellLinkEvent.field == "leader_id", CellLinkEvent.value == pid,
                    CellLinkEvent.applied_at.is_(None))
            .order_by(CellLinkEvent.effective_at, Cell.verifix_code).all())
    out["waiting"] = [{"code": code, "from": eff.isoformat(),
                       "at": at.astimezone(LINK_TZ).strftime("%H:%M")}
                      for code, eff, at in rows]
    return out


def _attach_team_clocks(db: Session, mgr, result: dict) -> None:
    """Put `shift_hours` ({start, end, src}) on every resolved team cell and the
    unit's own default on `constants.shift_hours`. Read by the hourly containers
    timeline only (`HourlyContainers.jsx`)."""
    from app.services import cell_hours
    defs = cell_hours.defaults(db)
    shift = getattr(mgr, "shift", None) if mgr else None
    a, b, src = cell_hours.resolve(None, None, shift, defs)
    result.setdefault("constants", {})["shift_hours"] = (
        {"start": a, "end": b, "src": src} if a else None)
    cells = []
    for wc in result.get("work_centers") or []:
        cells.append(wc.get("cell"))
        cells.extend(g.get("cell") for g in wc.get("groups") or [])
    ids = {c["id"] for c in cells if isinstance(c, dict) and c.get("id")}
    if not ids:
        return
    clocks = {cid: (s, e) for cid, s, e in db.query(
        Cell.id, Cell.shift_start, Cell.shift_end).filter(Cell.id.in_(ids)).all()}
    for c in cells:
        if not isinstance(c, dict) or c.get("id") not in clocks:
            continue
        s, e = clocks[c["id"]]
        a, b, src = cell_hours.resolve(s, e, shift, defs)
        c["shift_hours"] = {"start": a, "end": b, "src": src} if a else None


def _verifix_staffing(db: Session, manager_id: int, day: date,
                      wc_of_code: dict, result: dict, unit_wide: bool) -> None:
    """«Bugungi fakt» → «Штатка»: how many people Verifix put in each work
    centre's cells that day — READ, never typed (2026-10-05, the operator: the
    column «should take from Verifix automatically»).

    **Who counts is the загрузка's own rule.** The unit's ATTENDANCE rows for
    the day (what «Davomat» reads from Verifix and saves — the very rows
    `build_metrics_list` sums into `verifix_hc` / `verifix_labor`), filtered by
    `idle_source._counted_hc`: a direct role (Кондитер…, Фасовщик, Заготовитель,
    or no title) who actually came, never the brigadir, `hc_weight` summed so a
    worker split across two cells is a fraction in each. A row lands on the
    work centre its CELL code names (cells of THIS unit only, codes met through
    `norm_code`); a lettered cell's people are its group's.

    Publishes `verifix_hc` on every work centre and group — None when the day's
    attendance has not been read yet (no row for the unit-day at all), when no
    cell of the unit stands at the code, or for an ORPHAN letter (no cell, so
    nobody to count); a real 0 otherwise — and `verifix` on the dashboard:
    `read`, plus for the whole unit (`unit_wide`) the загрузка's headcount
    `hc` and the part of it standing in no work centre of this page
    (`unplaced`: no cell code, or a cell with no SAP code here).

    **Where the figure came from is published too** (`verifix.reads`,
    `verifix.saved_at`): every «Davomat» read that supplied one of this unit's
    cells for the day — a Verifix read (`source` "verifix", from 2026-10-04) or
    an Excel file before it — with its time and who pressed it, plus when the
    day was saved into attendance. The card prints it, and
    `/api/production/staffing-proof` lists the people behind each number, so the
    answer to «is this really Verifix's» is on the page, not taken on trust.

    It moves NO number: the engine's W is still the configured roster or the
    day's pin, and nothing reads this field but the tab that shows it.
    """
    q = (db.query(Attendance.verifix_code, Attendance.job_title, Attendance.hours_worked,
                  Attendance.is_supervisor, Attendance.worker_name, Attendance.hc_weight)
         .filter(Attendance.manager_id == manager_id, Attendance.date == day))
    by_wc: dict[str, float] = defaultdict(float)
    by_grp: dict[tuple[str, str], float] = defaultdict(float)
    read = False
    total = placed = 0.0
    for r in q.all():
        read = True
        if not idle_source._counted_hc(r):
            continue
        w = 1.0 if r.hc_weight is None else float(r.hc_weight)
        total += w
        at = wc_of_code.get(r.verifix_code) if r.verifix_code else None
        if at is None:
            continue
        by_wc[at[0]] += w
        if at[1]:
            by_grp[(at[0], at[1])] += w

    page_codes: set[str] = set()
    for w in result["work_centers"]:
        n = norm_code(w["work_center"])
        page_codes.add(n)
        has_cell = bool(w.get("cells_n"))
        w["verifix_hc"] = round(by_wc.get(n, 0.0), 2) if (read and has_cell) else None
        for g in w.get("groups") or []:
            g["verifix_hc"] = (round(by_grp.get((n, g["group"]), 0.0), 2)
                               if (read and not g.get("orphan")) else None)
    if read:
        placed = sum(v for code, v in by_wc.items() if code in page_codes)
    result["verifix"] = {"read": read, **_staffing_sources(db, day, list(wc_of_code), manager_id)}
    if unit_wide:
        result["verifix"].update({
            "hc": round(total, 2) if read else None,
            "unplaced": round(total - placed, 2) if read else None,
        })


_TZ = ZoneInfo("Asia/Tashkent")


def _local_iso(ts) -> Optional[str]:
    """A stored instant as the plant's wall clock — never the browser's zone."""
    if ts is None:
        return None
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    return ts.astimezone(_TZ).isoformat(timespec="minutes")


def _live_source(db: Session, day: date, manager_id: Optional[int]) -> Optional[dict]:
    """A LIVE day's source (`live_day.LIVE_FROM`): its attendance is the copy
    the brigadir's close on «Verifix to'g'irlash» wrote (`live_projection`),
    never a «Davomat» read — that tab refuses a live day. None on a file day.
    ``reads`` names the copy (kind "live": when it was last taken, who closed);
    empty while the day is not closed, when nothing has been copied yet."""
    from app.services import live_day
    if not live_day.is_live(day):
        return None
    from app.models import LiveDayClose, LiveProjection
    close = proj = None
    if manager_id:
        close = db.query(LiveDayClose).filter_by(manager_id=manager_id, day=day).first()
        proj = db.query(LiveProjection).filter_by(manager_id=manager_id, day=day).first()
    reads = ([{"kind": "live", "at": _local_iso(proj.copied_at),
               "by": close.closed_by_name if close else None, "file": None, "cells": None}]
             if proj is not None else [])
    return {"live": True, "reads": reads, "saved_at": None, "saved_by": None, "batch": None}


def _staffing_sources(db: Session, day: date, codes: list[str],
                      manager_id: Optional[int] = None) -> dict:
    """The «Davomat» reads that supplied ``codes`` on ``day`` — read off the
    day's batch: each batch cell points at the read that last supplied it
    (`AttendanceBatchCell.upload_id`), and the read says whether it was Verifix's
    API or an Excel file. ``saved_at`` is when the batch reached attendance.
    A live day answers with its close's copy instead (`_live_source`)."""
    live = _live_source(db, day, manager_id)
    if live is not None:
        return live
    batch = db.query(AttendanceBatch).filter(AttendanceBatch.date == day).first()
    if batch is None or not codes:
        return {"reads": [], "saved_at": None, "saved_by": None, "batch": None}
    per_upload: dict[Optional[int], int] = defaultdict(int)
    for (uid,) in (db.query(AttendanceBatchCell.upload_id)
                   .filter(AttendanceBatchCell.batch_id == batch.id,
                           AttendanceBatchCell.verifix_code.in_(codes)).all()):
        per_upload[uid] += 1
    ups = {u.id: u for u in db.query(AttendanceUploadFile).filter(
        AttendanceUploadFile.id.in_([u for u in per_upload if u is not None])).all()}
    reads = []
    for uid, n in per_upload.items():
        u = ups.get(uid)
        if u is None:
            continue
        reads.append({
            "kind": "verifix" if u.source == "verifix" else "file",
            "at": _local_iso(u.uploaded_at),
            "by": u.uploaded_by_name,
            "file": None if u.source == "verifix" else u.filename,
            "cells": n,
        })
    reads.sort(key=lambda r: r["at"] or "", reverse=True)
    return {
        "reads": reads,
        "saved_at": _local_iso(batch.saved_at),
        "saved_by": batch.saved_by_name,
        "batch": batch.status,
    }


def _not_counted_why(r) -> Optional[str]:
    """Why an attendance row is NOT in the staffing figure — the reasons of
    `idle_source._counted_hc` (= `kpi_calculator.is_direct_role` + a name), in
    that function's own order. None = counted."""
    if getattr(r, "is_supervisor", False):
        return "brigadir"
    try:
        hrs = float(r.hours_worked or 0)
    except (TypeError, ValueError):
        hrs = 0.0
    if hrs <= 0:
        return "absent"
    if not idle_source._counted_hc(r):
        name = r.worker_name
        return "no_name" if (not name or name in ("nan", "NaN")) else "role"
    return None


@router.get("/api/production/staffing-proof")
def staffing_proof(
    work_center: str = Query(...),
    group: Optional[str] = Query(None),
    date: Optional[str] = Query(None),
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    """The people behind ONE «Bugungi fakt» → ШТАТКА number: every attendance
    row of the unit-day standing in the cells of ``work_center`` (``group`` =
    the cell carrying that letter), counted or not and why, each with the read
    that supplied it — Verifix, an Excel file, an admin's edit or a hand-added
    row (off the batch row of the same worker). The counted ones add up to the
    figure on the card by construction: one filter, `idle_source._counted_hc`.
    Scoped like the dashboard — a leader only for their own cells."""
    day = _parse_date(date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    scope = _leader_wc_scope(db, payload, day, mid)
    grp = (group or "").strip().upper() or None
    if scope is not None:
        gscope = _leader_group_scope(db, payload, day, mid)
        if not _in_scope(scope, work_center) or (grp and not wc_group.in_scope(gscope, work_center, grp)):
            raise HTTPException(status_code=403, detail="This team is not one of your cells")
    want = norm_code(work_center)
    # Each cell with its letter ON the day (`with_letters_on`) — the letter the
    # dashboard's `wc_of_code` placed its people by, so the rows listed here
    # still add up to the number on the card after a move re-lettered a cell.
    from app.services import cell_links
    cells = [c for c in cell_links.with_letters_on(
                 _unit_cells_on(db, mid, day, Cell.sap_code.isnot(None),
                                cell_archive.alive_clause(day)), day)
             if norm_code(c.sap_code) == want and c.verifix_code
             and (grp is None or (c.wc_group or None) == grp)]
    codes = sorted({c.verifix_code for c in cells})
    rows = []
    if codes:
        att = (db.query(Attendance)
               .filter(Attendance.manager_id == mid, Attendance.date == day,
                       Attendance.verifix_code.in_(codes))
               .order_by(Attendance.verifix_code, Attendance.worker_name).all())
        # A live day's rows are its close's copy of the Verifix read — every
        # one of them Verifix's, stamped with the copy's time.
        live = _live_source(db, day, mid)
        live_at = live["reads"][0]["at"] if live and live["reads"] else None
        batch = (None if live is not None
                 else db.query(AttendanceBatch).filter(AttendanceBatch.date == day).first())
        by_name: dict[str, list] = defaultdict(list)
        ups: dict[int, AttendanceUploadFile] = {}
        if batch is not None and att:
            names = {a.worker_name for a in att if a.worker_name}
            for b in (db.query(AttendanceBatchRow)
                      .filter(AttendanceBatchRow.batch_id == batch.id,
                              AttendanceBatchRow.worker_name.in_(names)).all()):
                by_name[b.worker_name].append(b)
            uids = {b.upload_id for lst in by_name.values() for b in lst if b.upload_id}
            if uids:
                ups = {u.id: u for u in db.query(AttendanceUploadFile).filter(
                    AttendanceUploadFile.id.in_(uids)).all()}
        for a in att:
            cands = by_name.get(a.worker_name) or []
            b = next((x for x in cands if x.verifix_code == a.verifix_code), cands[0] if cands else None)
            if live is not None:
                src, at = "verifix", live_at
            elif b is None:
                src, at = "none", None
            elif b.manual:
                src, at = "manual", None
            else:
                u = ups.get(b.upload_id) if b.upload_id else None
                src = "edited" if b.edited else ("verifix" if (u and u.source == "verifix") else ("file" if u else "none"))
                at = _local_iso(u.uploaded_at) if u else None
            why = _not_counted_why(a)
            rows.append({
                "name": a.worker_name,
                "job": a.job_title,
                "cell": a.verifix_code,
                "clock": a.clock_in_out,
                "hours": float(a.hours_worked) if a.hours_worked is not None else None,
                "weight": 1.0 if a.hc_weight is None else float(a.hc_weight),
                "counted": why is None,
                "why": why,
                "source": src,
                "read_at": at,
            })
    rows.sort(key=lambda r: (not r["counted"], r["cell"] or "", r["name"] or ""))
    counted = round(sum(r["weight"] for r in rows if r["counted"]), 2)
    return {
        "date": day.isoformat(),
        "work_center": work_center,
        "group": grp,
        "cells": codes,
        "rows": rows,
        "counted": counted if rows or codes else None,
        "read": db.query(Attendance.id).filter(Attendance.manager_id == mid,
                                               Attendance.date == day).first() is not None,
        **_staffing_sources(db, day, codes, mid),
    }


# --------------------------------------------------------------------------- #
# brigadir-facing
# --------------------------------------------------------------------------- #
@router.get("/api/production/dashboard")
def get_dashboard(
    date: Optional[str] = Query(None),
    manager_id: Optional[int] = Query(None),
    cell: list[int] = Query(default=[]),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    # The day first: a leader's unit and cells are the ones of THAT day.
    day = _parse_date(date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    # The page bar's «Yacheyka» pick (`cell` = cells.id) reads the unit the way
    # that cell's leader reads it (`_cell_pick`); no pick, the caller's own
    # scope — the whole unit, or a leader's cells.
    offered = _pick_cells(db, payload, day, mid)
    # The work centres a single cell stands at (`_lone_wcs`) — read once, and
    # only for a unit where some offered cell carries a letter at all.
    lone = _lone_wcs(db, mid, day) if any(c.get("wc_group") for c in offered) else set()
    pick = _cell_pick(db, payload, day, mid, cell, offered, lone)
    if pick is not None:
        dash = _build_dashboard(db, mid, day, pick[0], payload, group_scope=pick[1])
        dash["scope"]["kind"] = "pick"
    else:
        dash = _build_dashboard(db, mid, day, _leader_wc_scope(db, payload, day, mid), payload)
    # What the pick offers — computed whether or not one is in force, so the
    # list never shrinks to the cell already picked. A cell alone at its work
    # centre is offered without its letter: the pick names the team card the
    # reader will find on the page, and that card prints the bare work centre.
    dash["unit_cells"] = [
        {"id": c["id"], "code": c["verifix_code"], "sap": c["sap_code"],
         "group": (None if norm_code(c["sap_code"]) in lone else c.get("wc_group")),
         "leader": c.get("leader")}
        for c in offered]
    # A leader whose cells stand in two or more units that day (one cell moved
    # to another brigadir and took its positions, one stayed): the units the
    # page's switch offers. `manager_id` above is the one being read.
    units = _leader_units(db, payload, day)
    if units:
        dash["leader_units"] = units
    # A brigadir with a unit on each shift (services/unit_twins): the page's
    # «Smena» pick. `manager_id` above is the one being read.
    if payload.get("role") == "supervisor" and not page_scope_is_all(db, payload, PAGE):
        from app.services import unit_twins
        tw = unit_twins.twins(db, payload.get("role_id"))
        if len(tw) > 1:
            dash["shift_units"] = [{"id": m.id, "shift": m.shift, "name": m.name} for m in tw]
    # «Reja o'zgarishi» — drawn for a brigadir on their own unit, on a day some
    # line's ПЛАН is the SAP file's (elsewhere every row would read «—»).
    from app.services import plan_requests
    own = plan_requests.ask_units(db, payload)
    dash["plan_ask"] = ((own is None or mid in own)
                        and any(r.get("sap_locked") for r in dash.get("rows") or ()))
    # The «SAP» columns, and the two KPI cards worked out from them («Вып % ·
    # SAP», «Ср. загруженность · SAP»), reach admins, shift managers and
    # brigadirs and leaders only (the operator: admins 2026-11-04, shift
    # managers 2026-11-06, brigadirs 2026-12-03, leaders 2026-12-12 — a
    # leader's rows are already cut to their own team's lines). The snapshot
    # leaves this door for nobody else, so hiding them on the page is not the
    # only thing keeping them from the rest.
    if payload.get("role") not in SAP_ROLES and not page_admin(db, payload, PAGE):
        for r in dash.get("rows") or ():
            r.pop("sap_plan_qty", None)
            r.pop("sap_actual_qty", None)
            r.pop("sap_plan_file", None)
        totals = dash.get("totals") or {}
        for k in SAP_TOTALS_KEYS:
            totals.pop(k, None)
    return dash


# Who is served the «SAP» columns and the totals `pp_calc.compute_dashboard`
# works out from them. The page draws the columns and the two cards for the
# same roles (Production.jsx `SAP_ROLES`).
SAP_ROLES = ("admin", "shift-manager", "supervisor", "leader")
SAP_TOTALS_KEYS = ("sap_plan_labor", "sap_actual_labor", "sap_completion", "sap_avg_load")


class PositionsExportBody(BaseModel):
    date: Optional[str] = None
    manager_id: Optional[int] = None
    lang: str = "ru"
    # PPProduct ids in the EXACT on-screen order (post search/team-filter/sort)
    # at the moment the button was pressed. Empty → full default SAP order.
    order: list[int] = []
    # The page bar's «Yacheyka» pick (cells.id); empty = the caller's own scope.
    cell: list[int] = []
    # Kept for wire compatibility (a tab from before 4.339 sends the visible keys
    # alone, and gets the form with no inserted columns).
    columns: list[str] = []
    # The table's VISIBLE columns in its order — {key, label, input} — and, for
    # every id in `order`, one cell per column as the table prints it (the page's
    # `posExport`: {t} text · {v, d} number · {v, k: "pct"} percent · {m} «—»).
    # The columns the form already carries (ABC_FORM_KEYS) are ignored here; the
    # rest are inserted after ПЛАН. A column added to the table later reaches
    # the file through this with no change on the server.
    cols: list[dict] = []
    cells: list[list] = []


@router.post("/api/production/export.xlsx")
def export_positions(
    request: Request,
    body: PositionsExportBody,
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    """Excel export = the brigadirs' manual «ABC форма» sheet, pre-filled from the
    day's dashboard and delivered to the caller's private Telegram chat.

    The layout mirrors that form cell-for-cell — totals in row 1, headers in row
    2, positions from row 3, the per-team block in M:O and the indicator block in
    P:Q. Only the true inputs are values (Трудоемкость, Команда, Факт, ПЛАН and
    O. SONI); every derived cell is a live formula — ЛЮДИ via VLOOKUP into the M:N
    team table, Общ.трудаёмкост =C*H/60, Парето against the I1 shift sum, per-team
    SUMIFS loading — so the file keeps recalculating as the brigadir edits it
    during the shift.

    Column L carries each line's GROUP (services/wc_group.py) under a «Группа»
    header on EVERY unit's file — blank for a line of the whole work centre — so
    an exported form re-imports its groups. It is the letter the line CARRIES,
    also at a work centre a single cell stands at, which the page lists no
    group under (`wc_group.is_lone`): such a team gets no X:Y entry and its
    lines look ЛЮДИ up in M:N like any ungrouped team's, but the letter stays in
    L so the round trip never erases it. Only the X:Y block depends on groups:
    a work centre whose cells carry letters adds «A2894 · A» and that group's
    O. SONI, the headcount the page divides the group's lines by, and those lines
    look ЛЮДИ up there by D&" · "&L, so file and page print one ЛЮДИ/Минут per
    row; its Загруженность divides by N. When the block holds every cell of the
    work centre AND adds up to the page's N, that N is =SUMIFS over the block, so
    an edit to a group's number reaches the team total; otherwise N is the page's
    value. A leader's file carries the brigadir's figures cut to their own groups
    (`_build_dashboard`), so both files state one X:Y value and one N — and the
    minutes of the lines that cut hides ride as constants beside I1, F1 and the
    team's SUMIFS, so the leader's load, bandlik and Парето equal their page's. A unit
    nobody grouped writes no block, and its M:N and ЛЮДИ formulas are unchanged.

    Two deliberate departures from the manual form: the indicator block carries
    five rows and not nine (see the P:Q section), and division-prone cells are
    wrapped in IFERROR, so a position with no people or no plan prints 0 instead
    of #DIV/0!. Rows render in the exact order the client sends (`body.order`).

    The table's own columns the form lacks (2026-10-29) are INSERTED after ПЛАН,
    k of them (ABC_FORM_KEYS, `body.cols`), and every column from
    «Общ.трудаёмкост» on moves right by k — the very shift a brigadir's own
    inserted columns make, formulas following. The letters named above (I, M:O,
    P:Q, X:Y, L) are those of k = 0, which is also every tab older than this
    and every table with nothing extra on screen: byte for byte the old file.
    An inserted column is the table's cell as printed — a value, green when a
    person types it on the table (`input`) — except «Bajarish %», a live
    =F/Общ.трудаёмкост like every derived cell here."""
    lang = body.lang
    day = _parse_date(body.date)
    mid = _resolve_manager_id(payload, body.manager_id, db, day)
    # A leader exports exactly what their page shows — their own cells — and so
    # does a page narrowed by its «Yacheyka» pick: that cell's leader's file.
    pick = _cell_pick(db, payload, day, mid, body.cell)
    if pick is not None:
        dash = _build_dashboard(db, mid, day, pick[0], group_scope=pick[1])
    else:
        dash = _build_dashboard(db, mid, day, _leader_wc_scope(db, payload, day, mid),
                                group_scope=_leader_group_scope(db, payload, day, mid))
    rows = dash["rows"]
    if body.order:
        by_id = {r.get("id"): r for r in rows}
        rows = [by_id[i] for i in body.order if i in by_id]

    # The inserted columns: what the table shows that the form does not carry,
    # in the table's order, and each row's cells for them (keyed by id, so a row
    # the dashboard no longer has simply leaves its cells behind).
    extras: list[tuple[int, dict]] = [
        (i, c) for i, c in enumerate(body.cols[:ABC_EXTRA_MAX])
        if isinstance(c, dict) and str(c.get("key") or "") and c.get("key") not in ABC_FORM_KEYS]
    extra_cells: dict = {}
    if extras and len(body.cells) == len(body.order):
        extra_cells = {rid: cl for rid, cl in zip(body.order, body.cells)
                       if isinstance(cl, list)}
    k = len(extras)

    def at(n: int) -> int:
        """The column a form column (its k = 0 index) lands on."""
        return n if n < ABC_EXTRA_AT else n + k

    def L(n: int) -> str:
        return get_column_letter(at(n))

    cI, cJ, cK, cL = L(9), L(10), L(11), L(12)          # Общ · Минут · Парето · Группа
    cM, cN, cO = L(13), L(14), L(15)                    # the team block
    cP, cQ = L(16), L(17)                               # the indicator block
    cX, cY = L(24), L(25)                               # the group block
    wcs = dash.get("work_centers") or []
    consts = dash.get("constants") or {}
    sm = int(consts.get("shift_min") or DEFAULT_SHIFT_MIN)
    pm = float(consts.get("productive_min") or DEFAULT_PRODUCTIVE_MIN)

    # What a LEADER's cut hides. `_build_dashboard` computes a leader's page over
    # every group of their work centres and only then drops the other groups'
    # rows, so the page's team minutes and totals still include those lines —
    # while this file's SUMs can only see the rows it writes. Their minutes ride
    # as constants beside I1, F1 and each team's SUMIFS, or a leader's
    # Загруженность, bandlik and Парето would divide their own rows' minutes by
    # the whole team's N and disagree with their page and the brigadir's file.
    # Measured against the dashboard's own rows (before `body.order`), so a
    # brigadir's search-filtered export — and every ungrouped unit's — cuts
    # nothing: 0 everywhere, formulas byte-identical.
    _row_plan: dict[str, float] = defaultdict(float)
    _row_act: dict[str, float] = defaultdict(float)
    for r in dash["rows"]:
        _row_plan[r.get("work_center") or ""] += float(r.get("total_labor") or 0.0)
        _row_act[r.get("work_center") or ""] += float(r.get("actual_labor") or 0.0)
    cut_plan: dict[str, float] = {}
    cut_act: dict[str, float] = {}
    for w in wcs:
        code = w.get("work_center") or ""
        cp = float(w.get("total_labor") or 0.0) - _row_plan.get(code, 0.0)
        ca = float(w.get("actual_labor") or 0.0) - _row_act.get(code, 0.0)
        if cp > 1e-6:
            cut_plan[code] = cp
        if ca > 1e-6:
            cut_act[code] = ca

    def _team_minutes(code: str, rn: int) -> str:
        base = f"SUMIFS(${cI}:${cI},$D:$D,${cM}{rn})"
        return f"({base}+{cut_plan[code]:.4f})" if code in cut_plan else base

    # The GROUP block (X:Y): one row per letter a CELL carries, in the order the
    # page lists them. Orphan letters stay out — their lines read the work
    # centre's N on the page (pp_calc pass 2), so they keep the M:N lookup here.
    # X:Y sits clear of everything pp_parser reads back (A–D, M, S, W and the
    # «Группа» header at L), and its header names no «групп/guruh/group», so an
    # exported form still re-imports as a catalog.
    gblock: list[tuple[str, str, Optional[float]]] = []   # (label, code, people)
    grouped_wcs: set[str] = set()      # work centres that have a block
    summed_wcs: set[str] = set()       # …whose block holds every cell ⇒ N = SUMIFS
    for w in wcs:
        code = w.get("work_center") or ""
        own = [g for g in (w.get("groups") or []) if not g.get("orphan")]
        if not code or not own:
            continue
        grouped_wcs.add(code)
        for g in own:
            gblock.append((wc_group.label(code, g["group"]), code,
                           g.get("people_counted", g.get("people"))))
        # N is the page's value unless the block provably IS that value. A
        # leader's file is cut to their own groups; a register with an unlettered
        # cell beside lettered ones shares people outside any letter; and before
        # the загрузка floor a group nobody typed counts its share of the formula
        # beside a typed sibling, which the page's N (the Σ of the typed pins)
        # does not add. In each of those a SUMIFS would print another N than the
        # page — and than the leader's file, which keeps the page's value —
        # so the block must hold every cell AND sum to N (all blank for a blank N).
        counted = [g.get("people_counted") for g in own]
        page_n = w.get("people")
        adds_up = (all(v is None for v in counted) if page_n is None
                   else abs(sum(float(v or 0.0) for v in counted) - float(page_n)) < 1e-9)
        if len(own) == (w.get("cells_n") or 0) and adds_up:
            summed_wcs.add(code)
    block_labels = {lbl for lbl, _c, _n in gblock}

    title_word = POSITIONS_TITLE.get(lang, POSITIONS_TITLE["ru"])
    mgr_name = dash.get("manager_name") or ""
    day_h = day.strftime("%d.%m.%Y")

    wb = Workbook()
    ws = wb.active
    ws.title = title_word[:31]

    green_head = PatternFill("solid", fgColor="E2EFDA")   # header band / labels
    green_cell = PatternFill("solid", fgColor="C6E0B4")   # editable data area
    yellow = PatternFill("solid", fgColor="FFFF00")       # key inputs (date, O. SONI)
    bold = Font(bold=True)
    thin = Side(style="thin")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    center = Alignment(horizontal="center", vertical="center")
    left = Alignment(horizontal="left", vertical="center")
    head_al = Alignment(horizontal="center", vertical="center", wrap_text=True)

    ds = ABC_DATA_START
    # …never above the first data row: an empty catalog with no spare rows would
    # otherwise hand row 1's SUMs a backwards range ending on the header row.
    data_end = max(ds + len(rows) + ABC_SPARE_ROWS - 1, ds)
    t0 = ABC_TEAM_START                                   # first team row
    t1 = t0 + max(len(wcs), 1) - 1                        # last team row
    ttot = t1 + 1                                         # SUM row under the block

    # --- row 1: shift totals (вып % = actual/plan minutes, and the two sums) --
    ws["E1"] = f"=IFERROR(F1/{cI}1,0)"
    ws["F1"] = f"=+SUM(F{ds}:F{data_end})" + (f"+{sum(cut_act.values()):.4f}" if cut_act else "")
    ws["H1"] = day                                        # the form's date cell
    ws[f"{cI}1"] = f"=SUM({cI}{ds}:{cI}{data_end})" + (f"+{sum(cut_plan.values()):.4f}" if cut_plan else "")
    # F1 and I1 are two sums of minutes standing side by side, so they wear ONE
    # format — the form's own space-grouped «78 000.00». F1's bare "0.00" spelled
    # a five-figure total with no separator at all.
    for coord, nf in (("E1", "0%"), ("F1", "#\\ ##0.00"), ("H1", "DD.MMM"),
                      (f"{cI}1", "#\\ ##0.00")):
        c = ws[coord]
        c.border, c.alignment, c.font, c.number_format = border, center, bold, nf
    ws["E1"].fill, ws["H1"].fill = green_cell, yellow

    # --- row 2: headers -------------------------------------------------------
    for i, h in enumerate(ABC_HEADERS, start=1):
        c = ws.cell(row=2, column=at(i), value=h)
        c.font, c.alignment, c.border = bold, head_al, border
    # The inserted columns carry the TABLE's header, in the reader's language —
    # the word they read on screen (the form's own headers stay as the form has
    # them, which was mixed ru/uz already).
    for j, (_i, col) in enumerate(extras):
        c = ws.cell(row=2, column=ABC_EXTRA_AT + j, value=str(col.get("label") or col["key"])[:60])
        c.font, c.alignment, c.border = bold, head_al, border
    for col, h in ((13, "Команда"), (14, "O. SONI"), (15, "Загруженность"),
                   (16, "Показатель"), (17, "Кол-во")):
        c = ws.cell(row=2, column=at(col), value=h)
        c.font, c.alignment, c.border = bold, head_al, border
    # The headers wrap (head_al), and the form's 25.35 fits only ~1.7 lines, so
    # the second line of «Общ.трудаёмкост» was cut off. Two
    # lines of 11pt need 30; 32 leaves margin. An explicit height is what
    # stops Excel auto-fitting, so it has to be tall enough on its own.
    ws.row_dimensions[2].height = 32

    # --- the inserted columns (I … , k of them) -------------------------------
    # A cell is what the table prints: a number keeps its decimals as the number
    # format, a percent reads 0%, a word stays a word, and the table's «—» is a
    # BLANK here — the form's way of saying «nothing yet», which is also where a
    # brigadir types the value in. «Bajarish %» is the form's own arithmetic, so
    # it is a formula off F and «Общ.трудаёмкост», as the table derives it.
    def _extra_cells(rn: int, r: dict) -> None:
        mine = extra_cells.get(r.get("id")) or []
        for j, (i, col) in enumerate(extras):
            c = ws.cell(row=rn, column=ABC_EXTRA_AT + j)
            c.border, c.alignment = border, center
            if col.get("key") == "vyp":
                c.value, c.number_format = f"=IFERROR(F{rn}/{cI}{rn},0)", "0%"
                continue
            spec = mine[i] if i < len(mine) and isinstance(mine[i], dict) else {}
            if col.get("input"):
                c.fill = green_cell
            v = spec.get("v")
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                c.value = v
                if spec.get("k") == "pct":
                    c.number_format = "0%"
                else:
                    d = spec.get("d")
                    d = int(d) if isinstance(d, (int, float)) and 0 < d <= 4 else 0
                    c.number_format = "0." + "0" * d if d else "0"
            elif spec.get("t") is not None and not spec.get("m"):
                c.value = str(spec["t"])[:500]

    # --- position rows (row 3+) ----------------------------------------------
    for idx, r in enumerate(rows):
        rn = ds + idx
        ws.cell(row=rn, column=1, value=r.get("sap_code") or "")
        ws.cell(row=rn, column=2, value=r.get("name") or "")
        ws.cell(row=rn, column=3, value=r.get("labor_time") if r.get("has_labor") else None)
        ws.cell(row=rn, column=4, value=r.get("work_center") or "")
        act, plan = r.get("actual_qty"), r.get("plan_qty")
        ws.cell(row=rn, column=7, value=act if act else None)
        ws.cell(row=rn, column=8, value=plan if plan else None)
        # L Группа — the letter the catalog line CARRIES (`wc_group_stored`), also
        # at a single-cell work centre, where the page lists no group: a
        # re-import believes this column, and a blank would erase the letter.
        ws.cell(row=rn, column=at(12),
                value=r.get("wc_group_stored", r.get("wc_group")) or None)
    for rn in range(ds, data_end + 1):
        r = rows[rn - ds] if rn - ds < len(rows) else {}
        if r.get("wc_group") and wc_group.label(r.get("work_center"), r["wc_group"]) in block_labels:
            # a line of a group some cell carries reads that GROUP's people
            ws.cell(row=rn, column=5,
                    value=f'=+IFERROR(VLOOKUP(D{rn}&" · "&{cL}{rn},${cX}:${cY},2,0),0)')   # ЛЮДИ
        else:
            ws.cell(row=rn, column=5, value=f"=+IFERROR(VLOOKUP(D{rn},${cM}:${cN},2,0),0)")  # ЛЮДИ
        ws.cell(row=rn, column=6, value=f"=C{rn}*G{rn}/60")                          # вып %
        ws.cell(row=rn, column=at(9), value=f"=C{rn}*H{rn}/60")                      # Общ.трудаёмкост
        ws.cell(row=rn, column=at(10), value=f"=IFERROR({cI}{rn}/E{rn},0)")          # Минут
        ws.cell(row=rn, column=at(11), value=f"=+IFERROR({cI}{rn}/${cI}$1,0)")       # Парето
        _extra_cells(rn, r)
        for cn in [*range(1, ABC_EXTRA_AT), *range(at(9), at(12) + 1)]:
            c = ws.cell(row=rn, column=cn)
            c.border = border
            c.alignment = left if cn in (1, 2) else center
            if cn in (3, 4, 7, 8):        # the editable inputs
                c.fill = green_cell
        # Команда wears its identity colour instead of the plain editable green,
        # so teams read at a glance exactly as the chips do in the app's table.
        code = ws.cell(row=rn, column=4).value
        if code:
            fill, colour = _wc_style(str(code))
            dc = ws.cell(row=rn, column=4)
            dc.fill, dc.font = fill, Font(color=colour, bold=True)
        for cn, nf in ((3, "0.0"), (5, "0.0"), (6, "0.0"), (7, "0.0"), (8, "0"),
                       (at(9), "0.0"), (at(10), "0.0"), (at(11), "0%")):
            ws.cell(row=rn, column=cn).number_format = nf

    # --- M:O — per-team block (feeds the ЛЮДИ VLOOKUP) ------------------------
    # P:W — the second sub-block (Команда · минут · real load · capacity · kerak ·
    # Штатка) — is gone by the operator's call (2026-08-31), and with it the chain
    # that derived O. SONI: N was =ROUND(U,0), U =W*R, R =Q/S, S =W*productive_min.
    # So N is written as a VALUE — the headcount the engine already computed — and
    # becomes the block's one input: edit it and ЛЮДИ, Минут, Парето and
    # Загруженность recalculate off the M:N VLOOKUP exactly as they did before.
    for idx in range(t1 - t0 + 1):
        rn = t0 + idx
        w = wcs[idx] if idx < len(wcs) else {}
        code = w.get("work_center") or ""
        ws.cell(row=rn, column=at(13), value=code)                                    # M Команда
        # 0 people is a real answer for a cell that ran, and stays a written 0.
        # NOTHING typed is not: the cell is left BLANK for the brigadir to fill
        # in, because writing the formula's suggestion into the one hand-edited
        # cell of the form is exactly the substitution this page stopped making
        # (see `pp_calc`'s `people_typed_only`). Everything keyed off N —
        # ЛЮДИ, Минут, Парето, Загруженность, «Nechta odam keldi», bandlik —
        # then reads 0 until it is filled in, which is what a form is for.
        # The padding row of a unit with no teams at all stays blank too.
        _n = w.get("people")
        if code in summed_wcs:
            # the team's people ARE its groups' — one edit in Y reaches N
            ws.cell(row=rn, column=at(14), value=f'=SUMIFS(${cY}:${cY},${cX}:${cX},{cM}{rn}&" · *")')
        else:
            ws.cell(row=rn, column=at(14), value=(float(_n) if (code and _n is not None) else None))
        if code in grouped_wcs:
            # The first row's ЛЮДИ is ONE group's people on a grouped team, so the
            # team's load divides by its own N, as the page's does.
            ws.cell(row=rn, column=at(15),                                            # O Загруженность
                    value=f"=+IFERROR({_team_minutes(code, rn)}/({sm}*{cN}{rn}),0)")
        else:
            ws.cell(row=rn, column=at(15), value=(                                    # O Загруженность
                f"=+IFERROR({_team_minutes(code, rn)}/({sm}*VLOOKUP(${cM}{rn},$D:$E,2,0)),0)"))
        for cn in (at(13), at(14), at(15)):
            c = ws.cell(row=rn, column=cn)
            c.border, c.alignment = border, center
        if code:                                    # M Команда — same chip colour
            mc = ws.cell(row=rn, column=at(13))
            fill, colour = _wc_style(code)
            mc.fill, mc.font = fill, Font(color=colour, bold=True)
        ws.cell(row=rn, column=at(14)).fill = yellow    # the block's one hand-editable cell
        for cn, nf in ((at(14), "0.0"), (at(15), "0%")):
            ws.cell(row=rn, column=cn).number_format = nf
    tot = ws.cell(row=ttot, column=at(14), value=f"=SUM({cN}{t0}:{cN}{t1})")
    tot.border, tot.alignment, tot.font, tot.number_format = border, center, bold, "0.0"

    # --- X:Y — per-group block (feeds a grouped line's ЛЮДИ) ------------------
    # Written only when a work centre is grouped, so an ungrouped unit's file
    # keeps its exact layout. Y is a VALUE and the block's hand-editable cell,
    # like N: the headcount the page counts the group with (its typed pin, or its
    # share of a whole-team figure), blank when nothing reaches the group.
    if gblock:
        for col, h in ((at(24), "Команда · буква"), (at(25), "O. SONI")):
            c = ws.cell(row=2, column=col, value=h)
            c.font, c.alignment, c.border = bold, head_al, border
        for idx, (lbl, code, n) in enumerate(gblock):
            rn = t0 + idx
            xc = ws.cell(row=rn, column=at(24), value=lbl)
            yc = ws.cell(row=rn, column=at(25), value=(float(n) if n is not None else None))
            xc.border = yc.border = border
            xc.alignment = yc.alignment = center
            fill, colour = _wc_style(code)
            xc.fill, xc.font = fill, Font(color=colour, bold=True)
            yc.fill, yc.number_format = yellow, "0.0"
        ws.column_dimensions[cX].width = 15
        ws.column_dimensions[cY].width = 8.5

    # --- P:Q — indicator block ------------------------------------------------
    # FIVE figures. The 2026-08-31 trim cut the manual form's nine down to three,
    # because everything it removed was computed off the hand-entered «Сколько
    # должна на штатке» counts, which nobody fills in, so each of them read 0 or
    # 100% on every exported file — that block (Z:AA) went with them. On
    # 2026-09-16 the operator asked for two of the six back, and they are exactly
    # the two that need no hand-entered count at all: both are computed off I1 and
    # the keldi row, so both print a real figure on every unit's file.
    #   keldi   = ΣO. SONI (N) — the people assigned to the cells that day, the
    #             same total the block prints under itself. A live SUM, so it
    #             follows the brigadir's own edits to N.
    #   kerak   = I1 ÷ productive_min — the people the day's plan needs, at the
    #             unit's OWN productive minutes per worker. That is `pp_calc`'s S
    #             per person — the divisor the «Odamlar soni» tab's suggestion
    #             N = ROUND(W×Q/S) already uses — so the file and the page size a
    #             shift by one rule. Its default, 408, IS the manual form's own
    #             0.85 × 480, so an unconfigured unit's file reproduces the form.
    #             Never hard-code the 0.85: `pp_shift_min` and `pp_productive_min`
    #             are per-unit settings and this row must follow them.
    #   bo`sh   = keldi − kerak. Negative means short-handed and prints RED, the
    #             one figure in this file carrying a verdict — the manual form
    #             marks it the same way. It divides nothing, so no IFERROR: on a
    #             day nobody typed N it reads −kerak, which is what a form nobody
    #             has filled in should say, and it corrects itself as N is typed.
    #   bandlik = I1 ÷ (keldi × shift_min) — the unit's average load for the day,
    #             the same arithmetic as pp_calc's `avg_load`, so the file and the
    #             page answer with one number. Divides by the row above it, so it
    #             re-reads whatever headcount the brigadir leaves in N. It reads
    #             keldi at Q{ds}, which the two new rows sit UNDER, so inserting
    #             them moved no reference.
    # The manual form's other four stay out: «kelishi kerak edi» is the штатка row
    # itself and «% абсетеизм» divides by it, while «% обеспеч» (keldi ÷ kerak) and
    # «Kerakli odam bilan o`rtacha bandlik» (I1 ÷ kerak × shift_min) were simply
    # not asked for — both are computable now that kerak is back, so wanting either
    # later is one more entry in this list, not new arithmetic.
    indicators = [
        ("Nechta odam keldi",                                   f"=SUM({cN}{t0}:{cN}{t1})",
         "0"),
        ("Nechta odam kerak",                                   f"=ROUND({cI}1/{pm:g},0)",
         "0"),
        ("Bo`sh odam/kerakli odam",                             f"=+{cQ}{ds}-{cQ}{ds + 1}",
         "0;[Red]-0"),
        ("Hozirgi odam bilan o`rtacha bandlik(smena boshida)",  f"=IFERROR({cI}1/({cQ}{ds}*{sm}),0)",
         "0%"),
        ("Общ.трудаёмкост",                                     f"={cI}1",
         "#\\ ##0.00"),
    ]
    for idx, (label, formula, nf) in enumerate(indicators):
        rn = ds + idx
        xc = ws.cell(row=rn, column=at(16), value=label)
        yc = ws.cell(row=rn, column=at(17), value=formula)
        xc.font, xc.alignment, xc.border = bold, left, border
        yc.alignment, yc.border, yc.number_format = center, border, nf
        xc.fill = yc.fill = green_head

    ws.freeze_panes = "A3"
    for col, w in ABC_WIDTHS.items():
        ws.column_dimensions[L(column_index_from_string(col))].width = w
    for j, (_i, col) in enumerate(extras):
        ws.column_dimensions[get_column_letter(ABC_EXTRA_AT + j)].width = (
            14 if len(str(col.get("label") or "")) > 18 else 11)

    bio = BytesIO()
    wb.save(bio)
    bio.seek(0)
    fname = f"{day_h} ABC форма {mgr_name}.xlsx" if mgr_name else f"{day_h} ABC форма.xlsx"
    caption = f"📊 {title_word}" + (f" — {mgr_name}" if mgr_name else "") + f"  •  {day_h}"
    try:
        blob = bio.read()
        resp = deliver_xlsx(request, payload, fname, blob, caption)
        action_log.enrich(
            target_kind="report", target_id=fname, target_name=mgr_name or None,
            unit_id=mid, unit_name=mgr_name or None, day=day,
            details=[("file", fname), ("rows", len(rows)), ("size", len(blob)),
                     ("date", str(day)), ("cells", len(wcs)),
                     ("language", lang)],
        )
        return resp
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Telegram send failed: {e}")


class TableExportBody(BaseModel):
    """The «Pozitsiyalar» table exactly as it stands on screen — built by the
    page off the very columns and rows it renders (services/table_mirror.py
    documents the shape). `date` names the day in the file name only."""
    title: str = ""
    sheet: str = ""
    lines: list[str] = []
    filename: str = ""
    caption: str = ""
    date: Optional[str] = None
    cols: list[dict] = []
    rows: list[list] = []


@router.post("/api/production/table.xlsx")
def export_positions_table(
    request: Request,
    body: TableExportBody,
    payload: dict = Depends(require_page(PAGE)),
):
    """The «Excel» button of «Pozitsiyalar» on 4.338.x ONLY: the table as a plain
    house-look sheet. The next day the operator asked for the «ABC форма» look
    back («keep that style, but when new columns are added add them also»), so
    the current page calls /api/production/export.xlsx, which inserts the
    table's extra columns into the form. Nothing in the current bundle calls
    this; it stays so a tab still open on 4.338 keeps a working button, and goes
    with services/table_mirror.py once that is no longer a concern. Delivered by
    app/xlsx_delivery.py (a download in a browser, a DM in Telegram)."""
    from app.services import table_mirror
    spec = body.model_dump()
    why = table_mirror.validate(spec)
    if why:
        raise HTTPException(status_code=400, detail=why)
    data = table_mirror.build(spec).getvalue()
    fname = re.sub(r'[\\/:*?"<>|]+', " ", (body.filename or "").strip()).strip() or "positions"
    if not fname.lower().endswith(".xlsx"):
        fname += ".xlsx"
    caption = body.caption or f"📊 {body.title}"
    resp = deliver_xlsx(request, payload, fname, data, caption)
    action_log.enrich(
        target_kind="report", target_id=fname, target_name=(body.title or "")[:200] or None,
        details=[("file", fname), ("rows", len(body.rows)), ("columns", len(body.cols)),
                 ("date", body.date or ""), ("size", len(data))],
    )
    return resp


@router.get("/api/production/dates")
def get_dates(
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    # No day here: the list is asked before any day is picked, so a leader is
    # pinned to the unit their cells stand in NOW (each day's own unit is
    # resolved when that day is opened).
    mid = _resolve_manager_id(payload, manager_id, db)
    own = db.query(PPDaily.date).filter(PPDaily.manager_id == mid).distinct().all()
    # Dates with a stored GLOBAL SAP file count for every brigadir — the raw
    # фаза/заголовок views have content even when this unit got no PPDaily
    # rows out of that day's join.
    glob = db.query(PPUpload.date).filter(PPUpload.manager_id.is_(None)).distinct().all()
    dates = sorted({r[0] for r in own} | {r[0] for r in glob}, reverse=True)
    return {"dates": [d.isoformat() for d in dates]}


@router.get("/api/production/managers")
def list_production_managers(
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    """Brigadir units to offer in the dashboard picker, scoped to the caller:
    supervisor / leader → only their own unit; shift-manager → configured units in their
    shift; top-manager / admin → every configured unit. 'Configured' = has an ABC
    catalog or an uploaded daily snapshot (see _configured_manager_ids).

    A "see all" page grant offers every configured unit whatever the role, so
    the picker matches what _resolve_manager_id will actually let through."""
    role = payload.get("role")
    sees_all = page_scope_is_all(db, payload, "production")
    q = db.query(Manager).filter(Manager.archived.is_(False))
    if role in ("supervisor", "leader") and not sees_all:
        mgrs = q.filter(Manager.id == payload.get("role_id")).all()
    elif sees_all or role in ("admin", "top-manager", "shift-manager"):
        if role == "shift-manager" and not sees_all:
            q = q.filter(Manager.id.in_(_shift_manager_units(payload, db)))
        plant = factory_scope.viewer_unit_ids(db, payload)
        if plant is not None:
            q = q.filter(Manager.id.in_(plant or [-1]))
        configured = _configured_manager_ids(db)
        mgrs = [m for m in q.order_by(Manager.name).all() if m.id in configured]
    else:
        raise HTTPException(status_code=403, detail="Not allowed to view production data")
    # `factory_id` rides along so the picker can be narrowed by plant on the
    # client — the dimension still lives in exactly one place (managers.factory_id),
    # this is only that one value being read out.
    return {"managers": [
        {"manager_id": m.id, "name": m.name, "shift": m.shift, "factory_id": m.factory_id}
        for m in mgrs
    ]}


# What a brigadir may type on a row of the «Pozitsiyalar» table, and the
# pp_line_daily column each lands on. ПЛАН/ФАКТ also exist one level up
# (pp_daily.*_override, the group's shared value); «Kontiner krishka»
# (2026-10-19) belongs to ONE line and has no group level at all.
OVERRIDE_COLS = {
    "plan": "plan_override",
    "actual": "actual_override",
    "container_cap": "container_cap",
    # «Navbat» (2026-11-12): a line's place in its team's order for the day.
    "priority": "priority",
}
# The fields that belong to ONE line and have no group level (pp_daily).
LINE_ONLY_FIELDS = ("container_cap", "priority")
PRIORITY_MAX = 999


class OverrideBody(BaseModel):
    date: str
    sap_code: str         # the row's `qty_key` = pp_daily.sap_code (see pp_calc.daily_key)
    work_center: str
    field: str            # 'plan' | 'actual' | 'container_cap' (OVERRIDE_COLS)
    value: Optional[float]  # null clears the override
    # WHICH catalog line of the (qty_key, work centre) group this is — the row's
    # own `line_key` (pp_calc.line_keys). Absent = the caller does not know about
    # lines, which is a bundle older than v4.32.0; see `_set_whole_group`.
    line_key: Optional[str] = None
    # v4.31.1 only, and briefly: that build addressed a line by its RANK. Resolved
    # to a line_key server-side so a tab still open on it keeps editing the line
    # it is pointing at, rather than falling through to the whole-group path.
    line_no: Optional[int] = None


@router.post("/api/production/override")
def set_override(
    body: OverrideBody,
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    # «Navbat» has its own door (/api/production/priority) so its Jurnal rows
    # carry their own action: every reader of `production.override_set` (the
    # leader auto-checks, the filling-times report, the objections report)
    # reads a change as a typed ПЛАН or ФАКТ.
    if body.field not in OVERRIDE_COLS or body.field == "priority":
        raise HTTPException(status_code=400,
                            detail="field must be 'plan', 'actual' or 'container_cap'")
    return _apply_override(body, manager_id, payload, db)


# ── «Navbat» — a team's order of products for the day ─────────────────────
# THE rule (the operator, 2026-11-12): inside ONE team (work centre + group
# letter) the order is 1…k with no gap and no repeat, k ≤ the team's lines on
# the table. Every write — a typed number, a cleared one, a drag, «Kechagi
# tartib» — rebuilds the team's list and renumbers it through
# `_write_team_order`, so no path can leave a gap behind.

def _team_ctx(db: Session, payload: dict, day: date, mid: int):
    """(the day's active lines as [(qty_key, wc, line_key, group)] in table
    order, the caller's (wc scope, group scope)).

    `group` is the one the PAGE lists the line under: none at a work centre a
    single cell stands at (`_lone_wcs`), whatever letter the line carries — the
    table shows that work centre as one team, so its order is one 1…k."""
    cat = pp_catalog.at(db, mid, day)
    keys = line_keys(cat.lines)
    groups = wc_group.line_groups(cat.lines)
    lone = _lone_wcs(db, mid, day) if any(groups.values()) else set()
    lines = []
    for p in cat.active_lines:
        lk = keys.get(p.id)
        if not lk:
            continue
        qk, wc = daily_key(p.sap_code, p.name), p.work_center or ""
        lines.append((qk, wc, lk, None if norm_code(wc) in lone else groups.get((wc, qk, lk))))
    scope = _leader_wc_scope(db, payload, day, mid)
    gscope = _leader_group_scope(db, payload, day, mid) if scope is not None else None
    return lines, scope, gscope


def _team_members(lines, wc: str, group) -> list:
    return [(qk, w, lk) for qk, w, lk, g in lines if w == wc and (g or None) == (group or None)]


def _require_team_scope(scope, gscope, wc: str, group) -> None:
    if not _in_scope(scope, wc) or (scope is not None and not wc_group.in_scope(gscope, wc, group)):
        raise HTTPException(status_code=403, detail="This team is not one of your cells")


def _team_rows(db: Session, mid: int, day: date, wc: str) -> dict:
    return {(r.qty_key, r.work_center or "", r.line_key): r
            for r in db.query(PPLineDaily).filter(
                PPLineDaily.manager_id == mid, PPLineDaily.date == day,
                PPLineDaily.work_center == wc).all()}


def _current_order(members: list, rows: dict) -> list:
    """The team's ordered lines as they stand, by stored number then table
    order — which also mends a gap or a repeat left by an older bundle."""
    pos = {k: i for i, k in enumerate(members)}
    have = [k for k in members if rows.get(k) is not None and rows[k].priority is not None]
    return sorted(have, key=lambda k: (rows[k].priority, pos[k]))


def _write_team_order(db: Session, mid: int, day: date, members: list,
                      rows: dict, ordered: list) -> int:
    """`ordered` gets 1…k, every other member of the team is cleared. Returns
    how many lines changed."""
    want = {k: i + 1 for i, k in enumerate(ordered)}
    changed = 0
    for k in members:
        v = want.get(k)
        r = rows.get(k)
        if r is None:
            if v is None:
                continue
            r = PPLineDaily(manager_id=mid, date=day, qty_key=k[0], work_center=k[1], line_key=k[2])
            db.add(r)
            rows[k] = r
        if r.priority != v:
            r.priority = v
            changed += 1
    return changed


def _priority_write(db: Session, mid: int, day: date, fn):
    """Run one order write under the quantities lock, with the closed-day lock
    checked and one retry on a racing insert (the /override rule)."""
    idle_lock.require_open(db, mid, day)
    for attempt in (0, 1):
        try:
            pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
            out = fn()
            db.commit()
            return out
        except IntegrityError:
            db.rollback()
            if attempt:
                raise HTTPException(status_code=409,
                                    detail="another save touched these lines — try again")


class PriorityBody(BaseModel):
    date: str
    sap_code: str           # the row's `qty_key`
    work_center: str
    line_key: str           # «Navbat» is always ONE line's
    value: Optional[float]  # 1…(ordered lines + 1), null takes it out


@router.post("/api/production/priority")
def set_priority(
    body: PriorityBody,
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    """Put ONE line at place `value` of its team's order: the lines from that
    place on move down one, and a cleared line closes its gap. A number past
    the end of the order (or past the team's line count) is refused."""
    day = _parse_date(body.date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    # Before the catalog is read, as /override does: a cell follow cannot move
    # the lines between this read and the write.
    pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
    lines, scope, gscope = _team_ctx(db, payload, day, mid)
    me = next((x for x in lines if (x[0], x[1], x[2]) ==
               (body.sap_code, body.work_center or "", body.line_key)), None)
    if me is None:
        raise HTTPException(status_code=400,
                            detail="that line is not one of this day's positions")
    wc, group = me[1], me[3]
    _require_team_scope(scope, gscope, wc, group)
    members = _team_members(lines, wc, group)
    key = (me[0], me[1], me[2])
    v = body.value
    if v is not None and v != int(v):
        raise HTTPException(status_code=400, detail="priority must be a whole number")
    holder = {}

    def run():
        rows = _team_rows(db, mid, day, wc)
        order = _current_order(members, rows)
        was = order.index(key) + 1 if key in order else None
        rest = [k for k in order if k != key]
        if v is not None:
            top = len(rest) + 1
            if not (1 <= v <= top):
                raise HTTPException(status_code=400, detail=f"priority must be 1–{top}",
                                    headers={"X-Priority-Max": str(top)})
            rest.insert(int(v) - 1, key)
        holder["was"] = was
        return _write_team_order(db, mid, day, members, rows, rest)

    _priority_write(db, mid, day, run)
    action_log.enrich(
        target_kind="priority", target_id=f"{mid}:{day}:{body.sap_code}:{wc}:{body.line_key}",
        target_name=body.sap_code, unit_id=mid, day=day,
        details=[("date", str(day)), ("sap_code", body.sap_code),
                 ("work_center", wc), ("group", group), ("line", body.line_key)],
        changes=[("priority", holder.get("was"), int(v) if v is not None else None)],
    )
    return _build_dashboard(db, mid, day, scope, payload)


class TeamLine(BaseModel):
    sap_code: str
    line_key: str


class PriorityTeamBody(BaseModel):
    date: str
    work_center: str
    group: Optional[str] = None
    lines: list[TeamLine]   # the team's lines in their new order; the rest are cleared


@router.post("/api/production/priority/team")
def set_team_priority(
    body: PriorityTeamBody,
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    """The drag-to-reorder dialog: a team's whole order at once, numbered 1…k
    in the order sent. A line of another team, or one sent twice, is refused."""
    day = _parse_date(body.date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    # Before the catalog is read, as /override does: a cell follow cannot move
    # the lines between this read and the write.
    pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
    lines, scope, gscope = _team_ctx(db, payload, day, mid)
    wc, group = body.work_center or "", (body.group or None)
    _require_team_scope(scope, gscope, wc, group)
    members = _team_members(lines, wc, group)
    if not members:
        raise HTTPException(status_code=400, detail="this team has no positions on this day")
    mset = set(members)
    ordered = [(x.sap_code, wc, x.line_key) for x in body.lines]
    if len(set(ordered)) != len(ordered):
        raise HTTPException(status_code=400, detail="a position is in the list twice")
    if any(k not in mset for k in ordered):
        raise HTTPException(status_code=400, detail="a position in the list is not this team's")
    holder = {}

    def run():
        rows = _team_rows(db, mid, day, wc)
        holder["before"] = len(_current_order(members, rows))
        return _write_team_order(db, mid, day, members, rows, ordered)

    changed = _priority_write(db, mid, day, run)
    action_log.enrich(
        target_kind="priority_team", target_id=f"{mid}:{day}:{wc}:{group or ''}",
        target_name=wc + (f" · {group}" if group else ""), unit_id=mid, day=day,
        details=[("date", str(day)), ("work_center", wc), ("group", group),
                 ("ordered", len(ordered)), ("changed", changed)],
    )
    return _build_dashboard(db, mid, day, scope, payload)


class PriorityCopyBody(BaseModel):
    date: str


@router.post("/api/production/priority/copy")
def copy_priority(
    body: PriorityCopyBody,
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    """«Kechagi tartib»: every team the caller may edit takes the order of the
    LAST earlier day (within 14) that has one — that day's lines still on
    today's table, in that day's order, renumbered 1…k (a line gone since
    leaves no gap). Only on a button press: the order is put by people."""
    day = _parse_date(body.date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    # Before the catalog is read, as /override does: a cell follow cannot move
    # the lines between this read and the write.
    pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
    lines, scope, gscope = _team_ctx(db, payload, day, mid)
    src_day = (db.query(func.max(PPLineDaily.date))
               .filter(PPLineDaily.manager_id == mid, PPLineDaily.date < day,
                       PPLineDaily.date >= day - timedelta(days=14),
                       PPLineDaily.priority.isnot(None))
               .scalar())
    if src_day is None:
        raise HTTPException(status_code=404, detail="no earlier day in the last 14 has an order")
    src = {(r.qty_key, r.work_center or "", r.line_key): r.priority
           for r in db.query(PPLineDaily).filter(
               PPLineDaily.manager_id == mid, PPLineDaily.date == src_day,
               PPLineDaily.priority.isnot(None)).all()}
    teams = []
    for wc, group in dict.fromkeys((x[1], x[3] or None) for x in lines):
        if not _in_scope(scope, wc) or (scope is not None and not wc_group.in_scope(gscope, wc, group)):
            continue
        teams.append((wc, group))

    def run():
        changed = 0
        for wc, group in teams:
            members = _team_members(lines, wc, group)
            pos = {k: i for i, k in enumerate(members)}
            ordered = sorted((k for k in members if k in src), key=lambda k: (src[k], pos[k]))
            changed += _write_team_order(db, mid, day, members, _team_rows(db, mid, day, wc), ordered)
        return changed

    changed = _priority_write(db, mid, day, run)
    action_log.enrich(
        target_kind="priority_copy", target_id=f"{mid}:{day}",
        target_name=str(day), unit_id=mid, day=day,
        details=[("date", str(day)), ("from", str(src_day)), ("changed", changed)],
    )
    out = _build_dashboard(db, mid, day, scope, payload)
    out["priority_copied"] = {"from": src_day.isoformat(), "changed": changed}
    return out


def _apply_override(body: "OverrideBody", manager_id, payload: dict, db: Session):
    # The client sends the row's `qty_key`, which is the SAP code for a coded line
    # and a name-derived token for a code-less one — never blank. A blank would
    # write a row the dashboard then looks for under a different key, i.e. an edit
    # that silently does nothing; fail loudly instead.
    if not (body.sap_code or "").strip():
        raise HTTPException(status_code=400, detail="sap_code is required")
    day = _parse_date(body.date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    # The unit's quantities, shared with every other quantity writer and
    # exclusive to the catalog follow (`catalog_follow`), which moves a cell's
    # lines and per-day rows to its new unit. Taken before the day's catalog is
    # first read, so the line checks below and the write all see one side of a
    # follow, never both (a version row read before it would stay in the
    # session as it was). Taken again in the loop: the retry's rollback
    # releases it.
    pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
    # A leader edits Факт/ПЛАН on their own cells only — the read scope pins the
    # write scope, so a cell they cannot see is a cell they cannot touch.
    scope = _leader_wc_scope(db, payload, day, mid)
    if not _in_scope(scope, body.work_center):
        raise HTTPException(status_code=403, detail="This team is not one of your cells")
    # WHICH catalog line this write is aimed at — resolved before the group
    # check below, which is a question about that line.
    line = _resolve_line(db, mid, body, day)
    if scope is not None:
        # …and inside a shared work centre, their own GROUP only (services/
        # wc_group.py): the dashboard stopped showing a leader of 7421 (A2894 · A)
        # group B's positions, so a write naming one is a write to a line they
        # cannot see. Asked per LINE (`wc_group.line_groups`) since 2026-09-18,
        # because two operations of one SKU may be made by two cells — asking
        # per SKU would hand a leader a line their own page does not list, which
        # filters on the line's own letter. A line with no letter is the whole
        # work centre's and stays theirs.
        gscope = _leader_group_scope(db, payload, day, mid)
        groups = wc_group.line_groups(pp_catalog.at(db, mid, day).lines)
        at_key = {k: g for k, g in groups.items()
                  if k[0] == (body.work_center or "") and k[1] == body.sap_code}
        # No line named: an older bundle writing the whole group (`_set_whole_group`
        # touches every line of it), so EVERY one of them must be theirs. An
        # unknown SKU the catalog does not carry has no line and no letter — the
        # whole work centre's, exactly as before.
        mine = ([at_key.get((body.work_center or "", body.sap_code, line))] if line
                else (list(at_key.values()) or [None]))
        if not all(wc_group.in_scope(gscope, body.work_center, g) for g in mine):
            raise HTTPException(status_code=403, detail="This team is not one of your cells")
    # A day the unit has signed off on is immutable here for the same reason it
    # is on /idle-cell: ПЛАН/ФАКТ is what the загрузка divides, so editing it
    # behind a closed day rewrites a number the unit has already signed. An
    # admin re-opens the day first (`can_reopen` on the payload says who may).
    idle_lock.require_open(db, mid, day)
    # «ПЛАН из SAP» (services/sap_qty): on such a unit-day a SAP-coded line's
    # ПЛАН is the file's number — a typed one would be stored and read by
    # nobody, so it is refused. ФАКТ, and a code-less line, are typed as ever.
    # …and on a unit whose «Manba» mark locks (sap_qty.lock_eras), a line
    # marked «SAP».
    if (body.field == "plan" and not is_local_key(body.sap_code)
            and (sap_qty.on_day(sap_qty.eras(db), mid, day)
                 or (line and (body.sap_code, body.work_center or "", line)
                     in sap_qty.lines_on_day(sap_qty.lock_eras(db), mid, day)))):
        raise HTTPException(status_code=409, detail="sap_qty_locked")

    col = OVERRIDE_COLS[body.field]
    # «Kontiner krishka» is a line's own number and nothing else: pp_daily has
    # no such column, so the whole-group path below — what a bundle older than
    # v4.32.0 asks for, and one that never sends this field — has nowhere to
    # write it. Refused rather than written somewhere no reader looks.
    if body.field in LINE_ONLY_FIELDS and line is None:
        raise HTTPException(status_code=400,
                            detail=f"line_key is required for {body.field}")

    # ONE writer either way, and the retry is what makes it safe to run twice.
    # Every first edit of a line on a day is an INSERT against
    # uq_pp_line_daily_key, so two saves racing — ПЛАН and ФАКТ committed in the
    # same breath, or a re-send after a dropped connection — both miss the SELECT
    # and both insert. The loser used to escape as a 500 and the operator watched
    # their number spring back out of the cell for no stated reason. Re-reading
    # the winner's row is the same answer `leader_tasks._sup_row` gives to the
    # same race on the checklist settings key.
    for attempt in (0, 1):
        try:
            # The NS_QTY lock again (above): already held on the first pass,
            # taken anew after the retry's rollback released it.
            pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
            was = (_set_whole_group(db, mid, day, body.sap_code, body.work_center,
                                    col, body.value)
                   if line is None else
                   _set_line_override(db, mid, day, body.sap_code, body.work_center,
                                      line, col, body.value))
            db.commit()
            break
        except IntegrityError:
            db.rollback()
            if attempt:
                raise HTTPException(status_code=409,
                                    detail="another save touched this line — try again")

    action_log.enrich(
        target_kind="override",
        target_id=(f"{mid}:{day}:{body.sap_code}:{body.work_center}"
                   + (f":{line}" if line else "")),
        target_name=body.sap_code, unit_id=mid, day=day,
        details=[("date", str(day)), ("sap_code", body.sap_code),
                 ("work_center", body.work_center), ("line", line)],
        changes=[({"plan": "plan", "actual": "fact"}.get(body.field, body.field),
                  float(was) if was is not None else None, body.value)],
    )
    return _build_dashboard(db, mid, day, scope, payload)


# ── «Manba» — a line marked «SAP» or «Qo'lda» (2026-12-15) ─────────────────
# The operator: «make it editable» — admins and brigadirs, from today on
# (`sap_qty.set_line`) — and, the same day, «just column for now … should not
# effect plan and actual»: the mark is a LABEL. No ПЛАН, ФАКТ or загрузка figure
# reads it; ПЛАН stays typed on every line.

def _may_sap_line(db: Session, payload: dict) -> bool:
    return (payload.get("role") in sap_qty.LINE_ROLES
            or page_admin(db, payload, PAGE))


def _manba_hidden(db: Session, payload: Optional[dict], mid) -> bool:
    """«Manba» withheld from this viewer on unit `mid` — every non-admin on a
    unit of `sap_qty.MANBA_HIDDEN` (2026-12-18)."""
    return sap_qty.manba_hidden(db, mid) and not page_admin(db, payload, PAGE)


class SapLineBody(BaseModel):
    date: str               # the day on screen — today or later
    sap_code: str           # the row's `qty_key`
    work_center: str
    line_key: str
    on: bool                # True = ПЛАН from SAP, False = typed


@router.post("/api/production/sap-line")
def set_sap_line(
    body: SapLineBody,
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    if not _may_sap_line(db, payload):
        raise HTTPException(status_code=403, detail="Only admins and brigadirs switch «Manba»")
    day = _parse_date(body.date)
    today = cell_archive.today()
    # From today on: a past day keeps the ПЛАН it was read with, so a switch
    # pressed on one would change nothing on the page it was pressed on.
    if day < today:
        raise HTTPException(status_code=400, detail="past_day")
    if is_local_key(body.sap_code):
        raise HTTPException(status_code=400, detail="no_sap_code")
    mid = _resolve_manager_id(payload, manager_id, db, day)
    if _manba_hidden(db, payload, mid):
        raise HTTPException(status_code=403, detail="«Manba» is set by an admin on this unit")
    idle_lock.require_open(db, mid, day)
    wc = body.work_center or ""
    keys = line_keys(pp_catalog.at(db, mid, day).lines)
    if not any(lk == body.line_key for lk in keys.values()):
        raise HTTPException(status_code=404, detail="line not in the catalog")
    pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
    was = (body.sap_code, wc, body.line_key) in sap_qty.lines_on_day(
        sap_qty.line_eras(db), mid, today)
    changed = sap_qty.set_line(db, mid, wc, body.sap_code, body.line_key, body.on, today)
    db.commit()
    action_log.enrich(
        target_kind="sap_line",
        target_id=f"{mid}:{body.sap_code}:{wc}:{body.line_key}",
        target_name=body.sap_code, unit_id=mid, day=today,
        details=[("from", str(today)), ("sap_code", body.sap_code),
                 ("work_center", wc), ("line", body.line_key), ("changed", changed)],
        changes=[("source", "SAP" if was else "manual", "SAP" if body.on else "manual")],
    )
    scope = _leader_wc_scope(db, payload, day, mid)
    return _build_dashboard(db, mid, day, scope, payload)


def _resolve_line(db, mid: int, body: "OverrideBody", day: date) -> Optional[str]:
    """Which catalog line this write is aimed at, or None for "the whole group".

    `line_key` is what a current bundle sends. `line_no` is the rank v4.31.1 sent
    for the few minutes that build was live; it is resolved through the catalog
    of the day being typed here so such a tab goes on editing the line it is
    pointing at.
    """
    if body.line_key:
        return body.line_key
    if body.line_no is None:
        return None
    prods = pp_catalog.at(db, mid, day).lines
    ranks, keys = line_numbers(prods), line_keys(prods)
    for p in prods:
        if (daily_key(p.sap_code, p.name) == body.sap_code
                and (p.work_center or "") == body.work_center
                and ranks.get(p.id) == body.line_no):
            return keys.get(p.id)
    raise HTTPException(status_code=400,
                        detail="that line is not one of this position's catalog lines")


def _group_lines(db, mid: int, key: str, wc: str, day: date) -> list:
    """Every catalog line of one (qty_key, work centre) group, by durable key,
    in the catalog the day being typed reads (services/pp_catalog.py).

    Read over ALL of the unit's lines, active or not — the identity must not
    depend on what is currently displayed, or unticking a line would change what
    its neighbours' stored values are attached to.
    """
    prods = pp_catalog.at(db, mid, day).lines
    keys = line_keys(prods)
    return [keys[p.id] for p in prods
            if p.id in keys
            and daily_key(p.sap_code, p.name) == key and (p.work_center or "") == wc]


def _overlay(db, mid: int, day: date, key: str, wc: str) -> dict:
    return {r.line_key: r for r in db.query(PPLineDaily).filter(
        PPLineDaily.manager_id == mid, PPLineDaily.date == day,
        PPLineDaily.qty_key == key, PPLineDaily.work_center == wc).all()}


def _row_for(db, mid: int, day: date, key: str, wc: str, line: str,
             have: dict) -> PPLineDaily:
    r = have.get(line)
    if r is None:
        r = PPLineDaily(manager_id=mid, date=day, qty_key=key,
                        work_center=wc, line_key=line)
        db.add(r)
        have[line] = r
    return r


def _set_whole_group(db, mid: int, day: date, key: str, wc: str, col: str, value):
    """Set EVERY line of the (SKU, work centre) group — what a caller that does
    not know about lines is asking for.

    This is the path a browser tab older than v4.32.0 takes, and writing
    `pp_daily.*_override` here (what the first cut did) is silently wrong in both
    directions, because the reader resolves per-line FIRST: on a line that
    already carries its own value the write is invisible — the operator types a
    number, gets a 200, and watches the cell spring back — and on the lines that
    do not, it lands on rows they never edited, which is the very bug per-line
    quantities exist to remove.

    Writing every line instead reproduces exactly what such a tab means and
    exactly what it expects to see: one figure for this position. The legacy
    shared override is cleared with it, so one level answers.
    """
    lines = _group_lines(db, mid, key, wc, day)
    shared = db.query(PPDaily).filter(
        PPDaily.manager_id == mid, PPDaily.date == day,
        PPDaily.sap_code == key, PPDaily.work_center == wc,
    ).first()

    if not lines:
        # No catalog line claims this key — an unknown SKU the SAP file carries.
        # It has no line to write, so the group row IS the only answer, exactly
        # as before per-line quantities existed.
        if not shared:
            shared = PPDaily(manager_id=mid, date=day, sap_code=key,
                             work_center=wc, plan_qty=0, actual_qty=0)
            db.add(shared)
        was = getattr(shared, col)
        setattr(shared, col, value)
        return was

    have = _overlay(db, mid, day, key, wc)
    was = None
    for line in lines:
        r = _row_for(db, mid, day, key, wc, line, have)
        if was is None:
            was = getattr(r, col)
        setattr(r, col, value)
    if was is None and shared is not None:
        was = getattr(shared, col)
    if shared is not None:
        setattr(shared, col, None)
    return was


def _set_line_override(db, mid: int, day: date, key: str, wc: str, line: str,
                       col: str, value):
    """Write ONE catalog line's own quantity, leaving every other line of the
    (SKU, work centre) group exactly where it was.

    Two rules earn their keep here.

    (1) The line is CHECKED against the catalog. `line_key` arrives over the
    wire, and a key the group does not have would store a row no reader can ever
    look up — a cell that reports success and writes nowhere, which is the worst
    thing this endpoint could do. It is a 400, not a silent insert.

    (2) The group's legacy shared override is EXPLODED onto its lines before the
    first per-line write lands, and then cleared. Without it the write would be
    invisible in one direction and destructive in the other: the shared value
    outranks nothing, so the edited line would show its new number while its
    neighbours silently fell back to the SAP figure — the reader would watch a
    number they never touched change on a row they did not edit. Exploding first
    means every line keeps precisely the number it was already showing, and only
    the edited one moves.
    """
    lines = _group_lines(db, mid, key, wc, day)
    if line not in lines:
        raise HTTPException(
            status_code=400,
            detail="that line is not one of this position's catalog lines")

    shared = db.query(PPDaily).filter(
        PPDaily.manager_id == mid, PPDaily.date == day,
        PPDaily.sap_code == key, PPDaily.work_center == wc,
    ).first()
    have = _overlay(db, mid, day, key, wc)
    was = getattr(have[line], col) if line in have else None

    # The group level carries ПЛАН/ФАКТ only: a column pp_daily does not have
    # («Kontiner krishka») has nothing to explode and nothing to clear.
    if shared is not None and hasattr(shared, col) and getattr(shared, col) is not None:
        carry = getattr(shared, col)
        for other in lines:
            r = _row_for(db, mid, day, key, wc, other, have)
            if getattr(r, col) is None:
                setattr(r, col, carry)
        setattr(shared, col, None)
        if was is None:
            was = carry

    setattr(_row_for(db, mid, day, key, wc, line, have), col, value)
    return was


class WcOverrideBody(BaseModel):
    date: str
    work_center: str
    # BOTH fields are authoritative on every call — the staffing-card modal always
    # submits its two inputs together. null = clear the pin and fall back to the
    # computed N / configured штатка.
    people: Optional[int] = None
    shtatka: Optional[int] = None
    # 2026-09-14: the GROUP of the work centre this pin belongs to
    # (services/wc_group.py). Absent/null = the whole work centre — the pin every
    # caller wrote before groups existed. A group pin carries people only.
    group: Optional[str] = None


def _pins_at(db, mid: int, day: date, code: str) -> tuple:
    """``(whole-centre row | None, {letter: group row})`` for one (unit, day,
    work centre).

    The whole-centre row is the one with NO group. Since 2026-09-14 a work
    centre may hold several pin rows for one day, so «the row for this work
    centre» is no longer an answer — every lookup of it filters on the group."""
    rows = db.query(PPWorkCenterDaily).filter(
        PPWorkCenterDaily.manager_id == mid, PPWorkCenterDaily.date == day,
        PPWorkCenterDaily.work_center == code).all()
    return (next((o for o in rows if not o.wc_group), None),
            {o.wc_group: o for o in rows if o.wc_group})


def _clear_whole_people(db, whole) -> Optional[int]:
    """The pin rule from the group side: a typed GROUP pin retires the
    whole-centre people pin, so the two never both answer (`wc_group.share`
    ignores the whole-centre pin anyway — this keeps the table saying the same).
    Its штатка stays: that pin belongs to the whole work centre. A row left with
    nothing on it goes. Returns the people value cleared, for the log."""
    if whole is None or whole.people is None:
        return None
    was = whole.people
    if whole.shtatka is None:
        db.delete(whole)
    else:
        whole.people = None
    return was


def _cell_letters(db, mid: int, day: date) -> dict[str, set]:
    """``{normalised SAP code: {letters its cells carry}}`` for ONE unit on one
    day, matched through `wc_group.cells_by_wc` — the letters a group pin may be
    typed under. A cell archived before the day carries none (`cell_archive`)."""
    # The unit's cells ON the day (`cell_links`), keyed by that unit — a cell
    # moved away since keeps its letter on the days before the move — each with
    # its letter ON the day (`with_letters_on`): the letters the dashboard of
    # that day lists its groups under, so the pins it offers are the pins
    # accepted here.
    from app.services import cell_links
    cells = cell_links.with_letters_on(
        _unit_cells_on(db, mid, day, Cell.sap_code.isnot(None),
                       cell_archive.alive_clause(day)), day)
    by = wc_group.cells_by_wc(cells, units={c.id: mid for c in cells})
    return {code: {c.wc_group for c in cs if c.wc_group} for (_m, code), cs in by.items()}


def _refuse_orphan_pin(letters_at: dict, code: str, grp: Optional[str],
                       people: Optional[int], stored: Optional[int]) -> None:
    """400 for a NEW or CHANGED people pin under a letter no cell of the unit
    carries at `code`. Such a pin reaches no cell of its own — it is only ever
    spread evenly over the real cells — so typing one is a mistake the page
    cannot show back. Re-sending the stored value (the page echoes every group it
    lists) and clearing (None) stay allowed, so a pin already stored can always
    be removed and is never a reason to refuse a save about something else."""
    if grp is None or people is None or people == stored:
        return
    n = norm_code(code)
    if grp in letters_at.get(n, set()):
        return
    raise HTTPException(
        status_code=400,
        detail=(f"{wc_group.label(code, grp)}: no cell of this unit carries group {grp} "
                f"at {n}. Give a cell that letter on the Cells page first, or type the "
                f"people on a group a cell carries."))


def _planned_at(db: Session, mid: int, day) -> Optional[frozenset]:
    """The normalised work centres this unit-day gives PLAN MINUTES to, or None
    when it plans nothing at all — `zagruzka_source.planned_wcs` for one day.

    None is «no plan has landed», and it locks nothing: a brigadir must never be
    shut out of typing their own day because the SAP file carrying it has not
    been uploaded. See that function and `pp_calc.compute_dashboard`'s
    `day_has_plan` — the rule is one rule, read here, by the page's engine and
    by the загрузка's own filter."""
    return zagruzka_source.planned_wcs(db, [int(mid)], day, day).get(
        (int(mid), day.isoformat()))


def _refuse_unplanned_pin(planned: Optional[frozenset], code: str, grp: Optional[str],
                          people: Optional[int], stored: Optional[int]) -> None:
    """400 for a NEW or CHANGED people pin on a work centre with no plan that
    day (2026-10-26, the operator: «make it only possible to write Odam soni on
    the cells with plans»).

    A headcount there divides nothing — the work centre has no minutes — and
    until this rule it still entered the fleet's ΣN while the page that collects
    it could not draw the row at all, so the загрузка divided a unit-day by a
    number nobody could see or correct. Nothing counts such a pin any more
    (`zagruzka_source.typed_pins`), and nothing may create one.

    Re-sending the stored value and CLEARING (None) stay allowed, the
    `_refuse_orphan_pin` rule and for the same two reasons: this tab re-sends
    every row on every Save, so a strict refusal would block a save about
    another work centre for as long as the stray pin stood — and a pin already
    stored must always be removable."""
    if planned is None or people is None or people == stored:
        return
    n = norm_code(code)
    if n in planned:
        return
    raise HTTPException(
        status_code=400,
        detail={"code": "wc_no_plan", "work_center": n, "group": grp,
                "message": (f"{wc_group.label(code, grp)}: no plan at {n} today, so no "
                            f"people are entered here — the headcount is typed on the "
                            f"work centres the day plans.")})


def _echoes_group_sum(pins: dict, people: Optional[int]) -> bool:
    """Is a whole-centre `people` just the Σ of the typed group pins `pins` (the
    ones the caller can see) sent back?

    The dashboard publishes that Σ as `work_centers[].people` with
    `people_overridden` True, and a tab opened on an older bundle (4.106) seeds
    its «Odamlar soni» draft from exactly those two fields and re-sends EVERY
    work centre on any Save. Read as a typed whole-centre figure it would delete
    the group pins and write their sum — the brigadir's per-cell split silently
    collapsed by a save about a штатка or another team. So an equal number
    changes no people pin; any OTHER whole-centre number still replaces the
    group pins, as a typed whole figure always did."""
    typed = [o.people for o in pins.values() if o.people is not None]
    return people is not None and bool(typed) and people == sum(typed)


@router.post("/api/production/wc-override")
def set_wc_override(
    body: WcOverrideBody,
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(_catalog_admin),
    db: Session = Depends(get_db),
):
    """Pin «O. SONI» and/or «штатка» for one work center on ONE date.

    Admin-only: everyone else sees the staffing cards read-only. The pin lives in
    pp_work_center_daily, so the master pp_work_centers config and every other
    date keep their values — clearing both fields drops the row entirely.

    With `group` it is that GROUP's people (services/wc_group.py): a штатка is
    refused, because it describes the whole work centre, and a typed group pin
    clears the whole-centre people pin. A typed whole-centre people pin, the
    other way round, deletes the day's group pins — one level answers — unless
    it only echoes their Σ (`_echoes_group_sum`), and a new group pin under a
    letter no cell carries is refused (`_refuse_orphan_pin`)."""
    day = _parse_date(body.date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    code = (body.work_center or "").strip()
    if not code:
        raise HTTPException(status_code=400, detail="work_center is required")
    grp = _group_or_400(body.group)
    if grp is not None and body.shtatka is not None:
        raise HTTPException(status_code=400,
                            detail="A group pin carries people only — the штатка "
                                   "pin belongs to the whole work centre")
    idle_lock.require_open(db, mid, day)   # a signed-off day is immutable
    # The unit's quantities, shared with the other quantity writers and
    # exclusive to the catalog follow, which moves a cell's pins (set_override).
    pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
    for name, val in (("people", body.people), ("shtatka", body.shtatka)):
        if val is not None and not (0 <= val <= 9999):
            raise HTTPException(status_code=400, detail=f"{name} must be between 0 and 9999")

    whole, pins = _pins_at(db, mid, day, code)
    # No plan at this work centre today ⇒ no headcount is typed on it. An
    # unchanged re-send and a clear stay allowed (`_refuse_unplanned_pin`), so a
    # pin stored before the rule can always be removed from here.
    _planned = _planned_at(db, mid, day)
    if grp is not None:
        _row = pins.get(grp)
        _refuse_unplanned_pin(_planned, code, grp, body.people,
                              _row.people if _row else None)
    elif not _echoes_group_sum(pins, body.people):
        _refuse_unplanned_pin(_planned, code, None, body.people,
                              whole.people if whole else None)
    cleared_whole: Optional[int] = None
    dropped: list[tuple[str, Optional[int]]] = []
    new_people = body.people
    echo = False
    if grp is not None:
        row = pins.get(grp)
        if body.people is not None:
            _refuse_orphan_pin(_cell_letters(db, mid, day), code, grp, body.people,
                               row.people if row else None)
        was = (row.people if row else None, None)
        if body.people is None:
            if row:
                db.delete(row)
        else:
            if row:
                row.people, row.shtatka = body.people, None
            else:
                db.add(PPWorkCenterDaily(manager_id=mid, date=day, work_center=code,
                                         wc_group=grp, people=body.people))
            cleared_whole = _clear_whole_people(db, whole)
    else:
        row = whole
        was = (row.people, row.shtatka) if row else (None, None)
        # The staffing card of an older bundle submits `people` prefilled with
        # the Σ of the group pins: an echo, so the save is about the штатка
        # alone (`_echoes_group_sum`).
        echo = _echoes_group_sum(pins, body.people)
        if echo:
            new_people = None
        if new_people is None and body.shtatka is None:
            if row:
                db.delete(row)
        elif row:
            row.people, row.shtatka = new_people, body.shtatka
        else:
            db.add(PPWorkCenterDaily(manager_id=mid, date=day, work_center=code,
                                     people=new_people, shtatka=body.shtatka))
        if new_people is not None:
            for g, o in sorted(pins.items()):
                dropped.append((g, o.people))
                db.delete(o)
    db.commit()
    label = wc_group.label(code, grp)
    action_log.enrich(
        target_kind="staffing", target_id=f"{mid}:{day}:{code}" + (f":{grp}" if grp else ""),
        target_name=label, unit_id=mid, day=day,
        details=[("date", str(day)), ("work_center", code), ("group", grp),
                 ("cleared_whole_pin", cleared_whole),
                 ("group_sum_echo", True if echo else None),
                 ("dropped_group_pins",
                  ", ".join(f"{wc_group.label(code, g)}={n}" for g, n in dropped) or None)],
        changes=[c for c in (("workers", was[0], new_people),
                             ("staffing", was[1], None if grp else body.shtatka))
                 if c[1] != c[2]],
    )
    return _build_dashboard(db, mid, day, None, payload)


class StaffingRow(BaseModel):
    work_center: str
    # 2026-09-14: which GROUP of the work centre this row is — one «Odamlar soni»
    # row per cell of a shared work centre (services/wc_group.py). Absent/null =
    # the whole work centre (the header row of a grouped one). A group row
    # carries people only.
    group: Optional[str] = None
    people: Optional[int] = None
    shtatka: Optional[int] = None


class StaffingBody(BaseModel):
    date: str
    # per-person productive minutes for THIS day (the efficiency box, sent as
    # minutes so the engine takes it verbatim). null = drop the pin and follow
    # the global pp_productive_min again.
    productive_min: Optional[float] = None
    # authoritative for every work center it lists; null field = clear that pin
    # and fall back to the computed N / configured штатка.
    rows: list[StaffingRow] = []


@router.post("/api/production/staffing")
def save_staffing(
    body: StaffingBody,
    manager_id: Optional[int] = Query(None),
    cell: list[int] = Query(default=[]),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    """Bulk-save one day's staffing from the «Odamlar soni» tab: the efficiency
    plus every cell's actual O. SONI / штатка, in a single commit.

    Same per-day store as the staffing-card pin (pp_work_center_daily), so the
    master pp_work_centers config and every other date stay untouched. Open to
    admins, to supervisors — a brigadir enters their own unit's real numbers;
    _resolve_manager_id pins a supervisor to their own unit regardless of the
    manager_id they send — and, from 2026-09-02, to LEADERS for their own cells,
    exactly as /override already lets them edit ПЛАН/ФАКТ on those cells.

    A leader's write is pinned by the same `_leader_wc_scope` that pins their
    read: a row naming a work center outside it is refused whole, and the
    day's efficiency pin (`productive_min`) is off limits to them altogether —
    it governs EVERY cell of the brigadir's unit, so a leader saving it would
    re-time cells that are not theirs. Their save carries rows only, and the
    unit's existing pin is left exactly as it stands (a scoped caller never
    reaches the PPDaySetting block below, so an omitted value cannot delete it
    the way it does for a brigadir's explicit save).

    **Groups (2026-09-14, services/wc_group.py).** A work centre with at least
    one row WITH a group in the body is typed per group: those rows are
    authoritative for its group pins — a listed group is set or cleared, an
    existing group pin the body does not list is deleted — its whole-centre
    people pin is cleared, and its row WITHOUT a group contributes the day's
    штатка only. A work centre with no group rows saves exactly as before, plus
    the same rule from the other side: a typed whole-centre people pin deletes
    that day's group pins. Group pins and a whole-centre people pin never both
    answer. Two exceptions, both so that a page echoing what it was shown never
    rewrites anything: a whole-centre people value equal to the Σ of the group
    pins the caller can see is that Σ sent back (`_echoes_group_sum`) and is
    saved as the штатка alone, and a group pin under a letter no cell carries
    is refused only when it is NEW or CHANGED (`_refuse_orphan_pin`).

    A leader is narrowed to their GROUPS as well as their codes
    (`_leader_group_scope`): a group row outside it is refused, «unlisted» only
    ever deletes a group pin they can see, and a whole-centre people pin that
    would delete a group pin they cannot see is refused rather than wiping the
    number another cell's leader typed."""
    if (payload.get("role") not in ("admin", "supervisor", "leader")
            and not page_admin(db, payload, PAGE)):
        raise HTTPException(status_code=403, detail="Not allowed to edit staffing")
    day = _parse_date(body.date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    scope = _leader_wc_scope(db, payload, day, mid)
    gscope = _leader_group_scope(db, payload, day, mid) if scope is not None else None
    # A page narrowed by its «Yacheyka» pick was SHOWN that cell's groups only,
    # so «a group pin the body does not list is deleted» and the echoed Σ are
    # judged against those — exactly a leader's rule — or an admin saving one
    # cell's people would wipe the sibling letter's number. Groups only: the
    # efficiency and the PPDaySetting block stay governed by `scope`, so a
    # brigadir or an admin keeps the unit's pin they always owned.
    pick = _cell_pick(db, payload, day, mid, cell)
    if pick is not None:
        gscope = pick[1]
    # (work centre, group, row) in body order; a blank work centre is skipped,
    # as it always was.
    parsed: list[tuple[str, Optional[str], StaffingRow]] = []
    for r in body.rows:
        code = (r.work_center or "").strip()
        if code:
            parsed.append((code, _group_or_400(r.group), r))
    if scope is not None:
        if body.productive_min is not None:
            raise HTTPException(status_code=403,
                                detail="Efficiency belongs to the whole unit")
        for code, grp, _r in parsed:
            if not _in_scope(scope, code) or (grp and not wc_group.in_scope(gscope, code, grp)):
                raise HTTPException(status_code=403,
                                    detail="This team is not one of your cells")
    idle_lock.require_open(db, mid, day)   # a signed-off day is immutable
    # The unit's quantities, shared with the other quantity writers and
    # exclusive to the catalog follow, which moves a cell's pins (set_override).
    # Before the pins are read, so the save never works off a set the follow
    # is rewriting.
    pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
    shift_min, _ = _constants(db)

    # An explicit save always pins — the box opens at the unit's OWN rate, not at
    # the platform default, so "equals the default" says nothing about intent.
    pm = body.productive_min
    if pm is not None:
        pm = round(float(pm), 2)
        if not (1 <= pm <= shift_min):
            raise HTTPException(status_code=400,
                                detail=f"productive_min must be between 1 and {shift_min:g}")
    for code, grp, r in parsed:
        for name, val in (("people", r.people), ("shtatka", r.shtatka)):
            if val is not None and not (0 <= val <= 9999):
                raise HTTPException(status_code=400, detail=f"{name} must be between 0 and 9999")
        if grp is not None and r.shtatka is not None:
            raise HTTPException(status_code=400,
                                detail=f"{wc_group.label(code, grp)}: a group row carries "
                                       f"people only — the штатка belongs to the whole work centre")

    existing = {(o.work_center, o.wc_group or None): o for o in db.query(PPWorkCenterDaily).filter(
        PPWorkCenterDaily.manager_id == mid, PPWorkCenterDaily.date == day).all()}
    # One slot per work centre: its group rows (the last row per letter wins, so
    # a repeated row cannot insert one pin twice) and its row without a group.
    plan: dict[str, dict] = {}
    for code, grp, r in parsed:
        slot = plan.setdefault(code, {"groups": {}, "header": None})
        if grp is None:
            slot["header"] = r
        else:
            slot["groups"][grp] = r.people

    def pins_of(code: str) -> dict:
        return {g: o for (c, g), o in existing.items() if c == code and g}

    # The echo is judged against the pins the caller was SHOWN. A leader's
    # dashboard states the WHOLE work centre's N — `_build_dashboard` narrows its
    # output to their groups but never recomputes the figures — so the Σ of every
    # group pin is what their 4.106 tab sends back, exactly as a brigadir's does;
    # a tab loaded before that change still holds the Σ of their own groups, and
    # re-sending it is an echo too. Neither writes a people pin or deletes one,
    # so accepting both widens nothing a leader may write (`_echoes_group_sum`).
    def echoes(code: str, slot: dict) -> bool:
        head = slot["header"]
        if slot["groups"] or head is None:
            return False
        pins = pins_of(code)
        return (_echoes_group_sum(pins, head.people)
                or _echoes_group_sum({g: o for g, o in pins.items()
                                      if wc_group.in_scope(gscope, code, g)}, head.people))

    # Refused BEFORE anything is touched, so a 403 leaves the session clean.
    if gscope is not None:
        for code, slot in plan.items():
            head = slot["header"]
            if (not slot["groups"] and head is not None and head.people is not None
                    and not echoes(code, slot)
                    and any(not wc_group.in_scope(gscope, code, g) for g in pins_of(code))):
                raise HTTPException(status_code=403,
                                    detail="This team is typed per group — enter your own "
                                           "group's people instead of the whole team's")
    if any(slot["groups"] for slot in plan.values()):
        letters_at = _cell_letters(db, mid, day)
        for code, slot in plan.items():
            pins = pins_of(code)
            for g, n in slot["groups"].items():
                _refuse_orphan_pin(letters_at, code, g, n,
                                   pins[g].people if g in pins else None)
    # …and a headcount on a work centre the day plans nothing at
    # (`_refuse_unplanned_pin`). Refused BEFORE anything is touched, like the
    # two checks above, so a 400 leaves the session clean. An echoed Σ is not a
    # typed figure (it is the group pins sent back), so it is not judged here
    # either; a clear and an unchanged re-send are always accepted, which is
    # what keeps a stray pin from blocking every other save until it is gone.
    planned = _planned_at(db, mid, day)
    if planned is not None:
        for code, slot in plan.items():
            head, pins = slot["header"], pins_of(code)
            if head is not None and not echoes(code, slot):
                stored = existing.get((code, None))
                _refuse_unplanned_pin(planned, code, None, head.people,
                                      stored.people if stored else None)
            for g, n in slot["groups"].items():
                _refuse_unplanned_pin(planned, code, g, n,
                                      pins[g].people if g in pins else None)

    # ONE log line per save, so the register carries the whole «Odamlar soni»
    # press instead of one row per cell: the per-cell old→new rides as changes,
    # each pin named by `wc_group.label` («A2894 · A»).
    cell_changes: list[tuple] = []
    for code, slot in plan.items():
        whole = existing.get((code, None))
        pins = pins_of(code)
        head = slot["header"]
        # An echoed Σ takes the grouped path with no group rows: the group pins
        # stand untouched and the row without a group saves its штатка alone.
        # «Unlisted ⇒ deleted» is a rule about a body that LISTS groups, so it
        # must not run for an echo, which lists none.
        if slot["groups"] or echoes(code, slot):
            for g, o in (sorted(pins.items()) if slot["groups"] else ()):
                if g not in slot["groups"] and wc_group.in_scope(gscope, code, g):
                    cell_changes.append((wc_group.label(code, g), o.people, None))
                    db.delete(o)
            for g, n in sorted(slot["groups"].items()):
                o = pins.get(g)
                prev = o.people if o is not None else None
                if prev != n:
                    cell_changes.append((wc_group.label(code, g), prev, n))
                if n is None:
                    if o is not None:
                        db.delete(o)
                elif o is not None:
                    o.people, o.shtatka = n, None
                else:
                    db.add(PPWorkCenterDaily(manager_id=mid, date=day, work_center=code,
                                             wc_group=g, people=n))
            # The whole-centre row keeps the штатка alone: from the header row
            # when the body carries one, else whatever was already pinned.
            sht = head.shtatka if head is not None else (whole.shtatka if whole else None)
            prev_w = (whole.people, whole.shtatka) if whole else (None, None)
            if prev_w != (None, sht):
                cell_changes.append((code, f"{prev_w[0]}/{prev_w[1]}", f"None/{sht}"))
            if sht is None:
                if whole is not None:
                    db.delete(whole)
            elif whole is not None:
                whole.people, whole.shtatka = None, sht
            else:
                db.add(PPWorkCenterDaily(manager_id=mid, date=day, work_center=code,
                                         people=None, shtatka=sht))
            continue

        r = head
        prev_w = (whole.people, whole.shtatka) if whole else (None, None)
        if prev_w != (r.people, r.shtatka):
            cell_changes.append((code, f"{prev_w[0]}/{prev_w[1]}",
                                 f"{r.people}/{r.shtatka}"))
        if r.people is None and r.shtatka is None:
            if whole is not None:
                db.delete(whole)
        elif whole is not None:
            whole.people, whole.shtatka = r.people, r.shtatka
        else:
            db.add(PPWorkCenterDaily(manager_id=mid, date=day, work_center=code,
                                     people=r.people, shtatka=r.shtatka))
        if r.people is not None:
            for g, o in sorted(pins.items()):
                cell_changes.append((wc_group.label(code, g), o.people, None))
                db.delete(o)

    was_pm = pm
    if scope is None:
        ds = db.query(PPDaySetting).filter(
            PPDaySetting.manager_id == mid, PPDaySetting.date == day).first()
        was_pm = float(ds.productive_min) if ds and ds.productive_min is not None else None
        if pm is None:
            if ds:
                db.delete(ds)
        elif ds:
            ds.productive_min = pm
        else:
            db.add(PPDaySetting(manager_id=mid, date=day, productive_min=pm))

    db.commit()
    action_log.enrich(
        target_kind="staffing", target_id=f"{mid}:{day}",
        unit_id=mid, day=day,
        details=[("date", str(day)), ("count", len(cell_changes)),
                 ("cells", len(body.rows))],
        changes=(cell_changes +
                 ([("minutes", was_pm, pm)] if was_pm != pm else [])),
    )
    return _build_dashboard(db, mid, day, scope, payload)


class ReconciliationBody(BaseModel):
    date: str
    data: dict


@router.post("/api/production/reconciliation")
def save_reconciliation(
    body: ReconciliationBody,
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    # The block describes the whole unit's headcount, so a cell-scoped caller (a
    # leader) neither reads nor writes it — see _build_dashboard.
    day = _parse_date(body.date)
    if _leader_wc_scope(db, payload, day) is not None:
        raise HTTPException(status_code=403, detail="Reconciliation belongs to the whole unit")
    mid = _resolve_manager_id(payload, manager_id, db, day)
    idle_lock.require_open(db, mid, day)   # a signed-off day is immutable
    # The unit's quantities, shared with the other quantity writers and
    # exclusive to the catalog follow (set_override).
    pp_catalog.lock(db, [mid], ns=pp_catalog.NS_QTY, shared=True)
    row = db.query(PPReconciliation).filter(
        PPReconciliation.manager_id == mid, PPReconciliation.date == day).first()
    was = dict(row.data or {}) if row else {}
    if not row:
        row = PPReconciliation(manager_id=mid, date=day, data=body.data or {})
        db.add(row)
    else:
        row.data = body.data or {}
    db.commit()
    now = row.data or {}
    action_log.enrich(
        target_kind="staffing", target_id=f"{mid}:{day}",
        unit_id=mid, day=day,
        details=[("date", str(day)), ("type", "reconciliation"),
                 ("count", len(now))],
        changes=[(k, was.get(k), now.get(k))
                 for k in sorted(set(was) | set(now)) if was.get(k) != now.get(k)],
    )
    return {"ok": True, "data": row.data}


# --------------------------------------------------------------------------- #
# admin
# --------------------------------------------------------------------------- #
def _as_iso_day(s):
    """A parsed фаза operation's «YYYY-MM-DD» date, or None when blank."""
    try:
        return date.fromisoformat(str(s)[:10]) if s else None
    except ValueError:
        return None


def _upsert_upload(db, manager_id, day, file_type, columns, rows, filename):
    up = db.query(PPUpload).filter(
        PPUpload.manager_id == manager_id, PPUpload.date == day,
        PPUpload.file_type == file_type).first()
    if not up:
        up = PPUpload(manager_id=manager_id, date=day, file_type=file_type)
        db.add(up)
    up.columns = columns
    up.rows = rows
    up.row_count = len(rows)
    up.filename = filename


def _unit_sap_scope(db, manager_id: int, day: date):
    """(products, own work centres, catalog SKUs) — the unit's half of the SAP
    join for ONE day, read off the catalog that day had (services/pp_catalog.py):
    re-uploading an old date's file is joined exactly as it would have been
    then. ONE spelling, read by the upload fan-out and by the targeted re-join
    below: two would let a line be filled through one door and not the other,
    which is the whole class of bug `_rejoin_lines` exists to close."""
    return _sap_scope_of(pp_catalog.at(db, manager_id, day))


def _sap_scope_of(cat) -> tuple:
    """`_unit_sap_scope` for a catalog already in hand."""
    products = cat.lines
    own_wcs = {w.code for w in cat.work_centers} | {p.work_center for p in products}
    # Only CODED lines can match a SAP order; the escape hatch below is "this
    # brigadir has no catalog at all", not "no line of it carries a code".
    return products, own_wcs, {p.sap_code for p in products if p.sap_code}


def _scoped_faza(faza_ops: list[dict], order_sku: dict, order_deliv: dict,
                 products, own_wcs: set, catalog_skus: set,
                 exclude: set = frozenset(), drop_k3: bool = False,
                 shift=None, closes: Optional[int] = None,
                 day: Optional[date] = None) -> list[tuple]:
    """Фаза operations cut to one unit and joined to their SKU, ready for
    `pp_calc.faza_quantities`.

    A unit with NO catalog line that day is handed nothing, whatever
    work-centre rows it keeps (2026-10-26). Both filters below used to fall
    through on an empty set, so such a unit was handed every operation at its
    work centres — or, with none, the entire plant file. A unit whose cells all
    moved to another brigadir reached that state the day it lost its last
    line: it is still «configured» (`_configured_manager_ids` counts its old
    pp_daily rows), so the very next upload would have written it the plan of
    positions that now belong to somebody else.

    `exclude` = (SKU, work centre) pairs the unit must not be handed although
    both halves pass the filters (`_moved_out_exclude`): the two filters are a
    cross product — SKU in the catalog AND work centre in the catalog — so a
    position that left with its cell stays reachable through the unit's other
    lines of that SKU or at that work centre.

    `drop_k3` leaves out a «К3» operation where the same (SKU, work centre)
    also has one without «К3» — that one is taken instead; a pair with «К3»
    orders alone keeps them (`services/sap_k3.py` — a unit and day it names;
    2026-12-15, Talipova Mamura's).

    `shift` (a `sap_shift.Scope`) leaves out, at a work centre the unit shares
    with its other-shift pair, an operation whose order belongs to the other
    shift by its release batch (`sap_shift.order_shifts` — the due day's
    morning batch = shift 2, the rest shift 1; 2026-12-21, Niyozov Izzatilla ·
    Olishev Islom). An order whose shift cannot be told is kept.

    `closes` (an hour) leaves out every order released on the due day from that
    hour on, at all the unit's teams (`sap_shift.late_orders`; 2026-12-23,
    Raximova Kamola's plan closes at 10:00).

    `day` is the day being filled — a product whose orders count at another
    team from a day on (`sap_order_wc.SKU_WC`) needs it."""
    if not products:
        return []
    faza_ops = sap_order_wc.apply(faza_ops, order_sku, day)   # an order / product pinned to a team
    by_batch = (sap_shift.order_shifts([op for op in faza_ops if op["wc"] in shift.shared])
                if shift is not None else {})   # the shared teams' own releases
    plain = ({(order_sku.get(op["order"]), op["wc"]) for op in faza_ops
              if not sap_k3.is_k3(op.get("name"))} if drop_k3 else set())
    out = []
    own_ops = []
    for op in faza_ops:
        if own_wcs and op["wc"] not in own_wcs:   # not this brigadir's work center
            continue
        sku = order_sku.get(op["order"])
        if not sku or sku not in catalog_skus:
            continue
        if (sku, op["wc"]) in exclude:            # left with its cell
            continue
        if (drop_k3 and sap_k3.is_k3(op.get("name"))      # a «К3» order beside
                and (sku, op["wc"]) in plain):              # a plain one (sap_k3)
            continue
        if shift is not None and op["wc"] in shift.shared:   # the other
            s = by_batch.get(str(op["order"]))               # shift's batch
            if s is not None and s != shift.shift:          # (sap_shift)
                continue
        own_ops.append(op)
        # a lone A1231 step's finish-day copy is the PAIR's figure, so it is
        # handed no step (`pp_calc.LONE_STEP_FROM`)
        out.append((sku, op["wc"], op["order"], op["plan"],
                    order_deliv.get(op["order"], 0.0),
                    None if op.get("pair") else op.get("op"), op.get("split")))
    if closes is not None:
        late = sap_shift.late_orders(own_ops, closes)
        out = [t for t in out if str(t[2]) not in late]
    return out


def _moved_out_exclude(db, manager_id: int, day: date, products) -> set:
    """The фаза pairs this unit must no longer be handed on `day`: every
    position that left it with a cell by then and has not come back
    (`pp_catalog_moves.moved_out_pairs`), minus any pair the unit's own catalog
    still carries that day — a twin of the moved line that stayed with another
    cell reads the same (SKU, work centre) record and must go on being filled.
    ONE spelling for the upload fan-out and the targeted re-join, like
    `_unit_sap_scope` beside it."""
    from app.services import pp_catalog_moves
    gone = pp_catalog_moves.moved_out_pairs(db, manager_id, day)
    if not gone:
        return set()
    here = {(daily_key(p.sap_code, p.name), p.work_center or "") for p in products}
    return gone - here


def _set_by_op(row, agg: dict, fields) -> None:
    """Write a phase-split pair's per-step numbers (`pp_calc.SPLIT_WCS`) onto
    its snapshot row, only the fields this write restates; a pair that is not
    split carries None."""
    by_op = agg.get("by_op")
    if by_op is None:
        row.sap_by_op = None
        return
    old = dict(row.sap_by_op or {}) if set(fields) != {"plan_qty", "actual_qty"} else {}
    new = {}
    for o in set(old) | set(by_op):
        v = dict(old.get(o) or {"plan_qty": 0.0, "actual_qty": 0.0})
        for f in fields:
            v[f] = float((by_op.get(o) or {}).get(f) or 0)
        new[o] = v
    row.sap_by_op = new


def _ingest_for_manager(db, manager_id: int, day: date, mode: str, *,
                        faza_ops: list[dict], order_sku: dict, order_deliv: dict) -> int:
    """Write ONE brigadir's PPDaily snapshot from the globally-parsed slices of
    an upload: filter фаза ops to their work centers, join → SKU
    (catalog-filtered), aggregate ПЛАН/ФАКТ. Returns rows written. The SAP
    export is one plant-wide file — upload_phase parses it once, stores the raw
    slices globally, and calls this per configured brigadir.

    A line the file does not answer for — auto-fill switched off, or no SAP code
    (`pp_calc.takes_sap`) — keeps whatever was typed for it: its per-line values
    are neither dropped nor cleared here, and a hand-typed value on the group row
    is written down onto it before that row is replaced. Its group's snapshot is
    still written, because the siblings that DO read it share that record.

    From `pp_calc.TYPED_ONLY_FROM` it writes the SAP SNAPSHOT and nothing else:
    ПЛАН/ФАКТ are typed only from that day, the file's numbers live in the
    «SAP» columns, and no typed value — group or line — is cleared or moved.

    The unit's quantities are held SHARED (`pp_catalog.NS_QTY`) to the end of
    the caller's transaction: a cell's positions following it to another
    brigadir (services/catalog_follow) moves these very rows and takes that
    lock exclusively, so the two never interleave — the follow waits for the
    upload's commit, or the upload for the follow's. A position that has left
    with its cell is not handed to this unit again (`_moved_out_exclude`).

    A unit-day `services/sap_freeze.py` names is written nothing."""
    if sap_freeze.frozen(db, manager_id, day):
        return 0
    pp_catalog.lock(db, [manager_id], ns=pp_catalog.NS_QTY, shared=True)
    # Scope to this brigadir: own work centers (config ∪ catalog) and catalog SKUs.
    products, own_wcs, catalog_skus = _unit_sap_scope(db, manager_id, day)
    exclude = _moved_out_exclude(db, manager_id, day, products)

    # The lines this upload must not reach — auto-fill switched off, or no SAP
    # code at all (pp_calc.takes_sap). The pp_daily record is still written for
    # their group: it is keyed by (SKU, work centre) and their siblings may well
    # read it, and it is a record of what the file said rather than any one
    # line's property. What changes is that their OWN typed values survive the
    # upload — without that, "this row is kept by hand" would last exactly until
    # somebody uploaded the day, which is the whole thing the switch is for.
    # `line_keys` is read over EVERY line of the unit, active or not, as
    # everywhere else: the identity must not move when a line is unticked.
    all_keys = line_keys(products)
    manual_lines = {(daily_key(p.sap_code, p.name), p.work_center or "",
                     all_keys.get(p.id, ""))
                    for p in products if not takes_sap(p.sap_code, p.auto_fill)}

    # Join фаза operations → SKU, then fold to (SKU, work center) through the ONE
    # rule — pp_calc.faza_quantities, which counts «Поставлено» once per order and
    # collapses operations that repeat one quantity. Folding here instead would be
    # a second spelling of it, and the startup migration that corrects already
    # stored days reads the same function.
    faza_agg = faza_quantities(_scoped_faza(faza_ops, order_sku, order_deliv,
                                           products, own_wcs, catalog_skus, exclude,
                                           sap_k3.applies(db, manager_id, day),
                                           sap_shift.unit_shift(db, manager_id, day),
                                           sap_shift.closes_at(db, manager_id, day),
                                           day=day), day)

    updated = 0
    if faza_agg and not pp_sap_counts(day):
        # From `pp_calc.TYPED_ONLY_FROM` the file states the «SAP» columns and
        # nothing else: ПЛАН/ФАКТ are what a person typed, so an upload writes
        # the snapshot fields only and never clears a typed value — the group
        # override on `pp_daily` and every `pp_line_daily` row stay exactly as
        # they are. Mode 'both' still RESTATES the day's snapshot: a pair the
        # file no longer carries reads 0, and a row left carrying neither a
        # snapshot nor a typed value is dropped, so the rows that remain are the
        # file's pairs plus whatever somebody typed.
        fields = {"plan": ("plan_qty",), "actual": ("actual_qty",),
                  "both": ("plan_qty", "actual_qty")}.get(mode, ())
        rows = {(r.sap_code, r.work_center): r for r in db.query(PPDaily).filter(
            PPDaily.manager_id == manager_id, PPDaily.date == day).all()}
        if mode == "both":
            for k, r in rows.items():
                if k not in faza_agg:
                    r.plan_qty = 0
                    r.actual_qty = 0
                    r.sap_by_op = None
        for (sap, wc), agg in faza_agg.items():
            row = rows.get((sap, wc))
            if row is None:
                row = PPDaily(manager_id=manager_id, date=day, sap_code=sap, work_center=wc,
                              plan_qty=0, actual_qty=0)
                db.add(row)
                rows[(sap, wc)] = row
            for f in fields:
                setattr(row, f, agg[f])
            _set_by_op(row, agg, fields)
            updated += 1
        if mode == "both":
            for k, r in rows.items():
                if (k not in faza_agg and r.plan_override is None
                        and r.actual_override is None):
                    db.delete(r)
        db.flush()
    elif faza_agg:
        # mode 'both' = fresh daily snapshot → replace the date (also clears overrides).
        if mode == "both":
            # A hand-typed value on the GROUP row is read by the manual lines
            # under it (pp_calc.takes_sap: the switch silences the file, never a
            # person), and this delete is the one moment it would be destroyed —
            # so it is written down onto them first, exactly as
            # `_set_line_override` explodes it before the first per-line write.
            # Only where the line has nothing of its own, which already outranks
            # it. Legacy residue by construction: no current bundle writes that
            # level, so this fires on ever fewer dates and never on a group
            # whose lines are all auto-filled.
            if manual_lines:
                by_group: dict[tuple[str, str], list[str]] = {}
                for (qk, wc0, ln) in manual_lines:
                    by_group.setdefault((qk, wc0), []).append(ln)
                keep = {(lo.qty_key, lo.work_center, lo.line_key): lo
                        for lo in db.query(PPLineDaily).filter(
                            PPLineDaily.manager_id == manager_id,
                            PPLineDaily.date == day).all()}
                for d0 in db.query(PPDaily).filter(
                        PPDaily.manager_id == manager_id, PPDaily.date == day).all():
                    if d0.plan_override is None and d0.actual_override is None:
                        continue
                    qk, wc0 = d0.sap_code, d0.work_center
                    for ln in by_group.get((qk, wc0), ()):
                        row = keep.get((qk, wc0, ln))
                        if row is None:
                            row = PPLineDaily(manager_id=manager_id, date=day,
                                              qty_key=qk, work_center=wc0, line_key=ln)
                            db.add(row)
                            keep[(qk, wc0, ln)] = row
                        if row.plan_override is None and d0.plan_override is not None:
                            row.plan_override = d0.plan_override
                        if row.actual_override is None and d0.actual_override is not None:
                            row.actual_override = d0.actual_override
                db.flush()
            db.query(PPDaily).filter(PPDaily.manager_id == manager_id, PPDaily.date == day).delete()
            # The per-line overlay is a manual value like any other, so the same
            # sentence in the docstring governs it: a SAP upload resets what was
            # typed. Leaving it behind would let a hand-typed line outlive the
            # figure it was correcting, on a date the file has just restated.
            # EXCEPT on a line the file does not answer for (`manual_lines`),
            # where there is no restatement to outlive — dropping it would empty
            # the row to 0 and leave nothing to put back.
            for lo in db.query(PPLineDaily).filter(
                    PPLineDaily.manager_id == manager_id,
                    PPLineDaily.date == day).all():
                if (lo.qty_key, lo.work_center, lo.line_key) in manual_lines:
                    continue
                # «Kontiner krishka» is not a figure the file restates — nothing
                # in SAP says how many lids a line used — so a row carrying one
                # loses its ПЛАН/ФАКТ exactly as before and KEEPS the lid count.
                # «Navbat» likewise: SAP says nothing about the order of work.
                if lo.container_cap is not None or lo.priority is not None:
                    lo.plan_override = lo.actual_override = None
                    continue
                db.delete(lo)
            db.flush()
        for (sap, wc), agg in faza_agg.items():
            row = db.query(PPDaily).filter(
                PPDaily.manager_id == manager_id, PPDaily.date == day,
                PPDaily.sap_code == sap, PPDaily.work_center == wc).first()
            if not row:
                row = PPDaily(manager_id=manager_id, date=day, sap_code=sap, work_center=wc,
                              plan_qty=0, actual_qty=0)
                db.add(row)
            if mode in ("plan", "both"):
                row.plan_qty = agg["plan_qty"]
                row.plan_override = None      # SAP upload resets the manual override
            if mode in ("actual", "both"):
                row.actual_qty = agg["actual_qty"]
                row.actual_override = None
            _set_by_op(row, agg, {"plan": ("plan_qty",), "actual": ("actual_qty",),
                                  "both": ("plan_qty", "actual_qty")}.get(mode, ()))
            updated += 1

        # A plan-only or actual-only upload does not replace the date, so the
        # overlay is cleared field by field for exactly the keys the file
        # restated — never wholesale, which would drop the other field's
        # hand-typed values on a upload that says nothing about them.
        touched = {k for k in faza_agg}
        if touched and mode in ("plan", "actual", "both"):
            col = {"plan": "plan_override", "actual": "actual_override"}.get(mode)
            for lo in db.query(PPLineDaily).filter(
                    PPLineDaily.manager_id == manager_id, PPLineDaily.date == day).all():
                if (lo.qty_key, lo.work_center) not in touched:
                    continue
                if (lo.qty_key, lo.work_center, lo.line_key) in manual_lines:
                    continue   # the file does not answer for this line
                if col:
                    setattr(lo, col, None)
    return updated


def _num(v) -> float:
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


# How far a day reaches for фаза rows filed under ANOTHER date. A row is stored
# under the date its own col H names, while the day that OWNS it is the one its
# order is due — so from `pp_calc.DUE_DAY_FROM` a day must read its neighbours'
# slices or a position whose operation started earlier would be counted nowhere.
# That is precisely what dropped 28 operations when col I was tried on 29.08.
# The window bounds the read: an ingest is not a scan of the whole history.
_SLICE_BACK = 30
_SLICE_FWD = 7


def _faza_row(op: dict, order_sku: dict) -> list:
    """A parsed фаза operation as the row a stored slice keeps:
    [order, op, wc, sku, name, plan, status, date, conf, unit] — `unit` is the
    one plan and conf are in (`pp_parser.GRAM_TO_KG` for a step SAP counts in
    grams; a slice stored before 2026-12-08 has no unit)."""
    return [op["order"], op["op"], op["wc"], order_sku.get(op["order"]) or "—",
            op["name"], op["plan"], op["status"], op["date"], op["conf"],
            op.get("unit") or ""]


def _stored_op_keys(db, day: date) -> set:
    """Every (order, operation) a stored plant-wide фаза slice of the day's
    window holds, the day's own slice excepted."""
    lo = day - timedelta(days=_SLICE_BACK)
    hi = day + timedelta(days=_SLICE_FWD)
    ups = db.query(PPUpload).filter(
        PPUpload.file_type == "faza", PPUpload.manager_id.is_(None),
        PPUpload.date >= lo, PPUpload.date <= hi, PPUpload.date != day).all()
    return {(str(r[0]), str(r[1])) for u in ups for r in (u.rows or [])
            if len(r) >= 2 and r[0]}


def merge_slice_rows(stored_rows, ops, known: set, order_sku: dict):
    """(the rows an earlier date's slice should hold, how many were added).

    `stored_rows` is the date's stored slice (None when it has none), `ops`
    this file's operations dated it, `known` every (order, operation) already
    stored anywhere in the window — updated in place. A step already stored is
    never added again (a slice counted twice counts its plan twice) and never
    rewritten (what an earlier file said about it stays)."""
    # A slice stored before the «Ед.» column is padded to it (blank = no
    # unit known), so the rows it gains line up under the same header.
    rows = [list(r) + [""] * (len(FAZA_COLUMNS) - len(r)) if len(r) < len(FAZA_COLUMNS)
            else r for r in (stored_rows or [])]
    added = 0
    for op in ops:
        key = (str(op["order"]), str(op["op"]))
        if key in known:
            continue
        known.add(key)
        rows.append(_faza_row(op, order_sku))
        added += 1
    return rows, added


def _merge_earlier_slices(db, day: date, earlier: dict, order_sku: dict, filename) -> None:
    """Put this file's operations dated an EARLIER day into that day's stored
    slice — a new slice where the day has none, the missing steps appended
    where it has one. A date holding only legacy per-brigadir crops is left
    alone (a global slice would hide them). The earlier day is not re-ingested;
    the days that pool it read the steps."""
    known = _stored_op_keys(db, day)
    ups = db.query(PPUpload).filter(
        PPUpload.file_type == "faza", PPUpload.date.in_(list(earlier))).all()
    for od, ops_d in sorted(earlier.items()):
        mine = [u for u in ups if u.date == od]
        glob = next((u for u in mine if u.manager_id is None), None)
        if glob is None and mine:
            continue
        rows, added = merge_slice_rows(glob.rows if glob else None, ops_d, known, order_sku)
        if glob is None:
            if rows:
                _upsert_upload(db, None, od, "faza", FAZA_COLUMNS, rows, filename)
        elif added:
            glob.rows = rows
            glob.row_count = len(rows)
            glob.columns = FAZA_COLUMNS


def _load_slices(db, lo: date, hi: date) -> dict:
    """Every stored фаза operation and order fact filed between two dates.

    Kept PER DATE, because below the floor a day may see nothing but its own
    slice — that is what makes `_stored_slices` return byte-for-byte what it
    always returned there — while above it the day merges the window.

    One load serves a whole loop of days: `_backfill_manager` and `_rejoin_lines`
    walk every stored date, and a per-day query of a 37-day window would re-read
    the same slices dozens of times.
    """
    ups = db.query(PPUpload).filter(PPUpload.date >= lo, PPUpload.date <= hi).all()
    by_date: dict = {}
    for up in ups:
        by_date.setdefault(up.date, []).append(up)

    # Grams read as kilograms (`pp_parser.GRAM_TO_KG`, 2026-12-08). A row
    # stored with no unit is a raw SAP figure; if a newer row of the same
    # (SKU, work centre, step) in the window was read from grams, so was it.
    grams = {(str(r[3]), str(r[2] or ""), str(r[1] or ""))
             for up in ups if up.file_type == "faza" for r in (up.rows or [])
             if len(r) > 9 and r[9] == GRAM_TO_KG}

    def _plan(r) -> float:
        p = _num(r[5])
        if grams and not (len(r) > 9 and r[9]) and \
                (str(r[3]), str(r[2] or ""), str(r[1] or "")) in grams:
            return gram_to_kg(p)
        return p

    ops: dict = {}
    orders: dict = {}
    for d, ups_d in by_date.items():
        # The global (manager_id NULL) row is the whole plant file; legacy
        # per-brigadir slices are disjoint crops, so fall back to all of them.
        faza_ups = [u for u in ups_d if u.file_type == "faza"]
        faza_ups = [u for u in faza_ups if u.manager_id is None] or faza_ups
        ops[d] = [
            # stored faza row: [order, op, wc, sku, name, plan, status, date, conf, unit]
            {"order": str(r[0]), "op": str(r[1] or ""), "wc": str(r[2] or ""), "plan": _plan(r),
             "name": str(r[4] or "") if len(r) > 4 else "",
             "sku": (str(r[3]) if len(r) > 3 and r[3] and r[3] != "—" else None),
             "date": (r[7] if len(r) > 7 and r[7] else d)}
            for up in faza_ups for r in (up.rows or [])
            if len(r) >= 6 and r[0]
        ]
        o = orders.setdefault(d, {"sku": {}, "deliv": {}, "due": {}, "made": {}})
        for up in sorted((u for u in ups_d if u.file_type == "zaga"),
                         key=lambda u: u.manager_id is not None):   # global first
            for r in (up.rows or []):  # [order, sku, plant, ordqty, deliv, conf, date, …]
                if len(r) >= 2 and r[0] and r[1]:
                    o["sku"].setdefault(str(r[0]), str(r[1]))
                    if len(r) > 4:
                        o["deliv"].setdefault(str(r[0]), _num(r[4]))
                    if len(r) > 6:
                        o["due"].setdefault(str(r[0]), r[6])
                    if len(r) > 9 and r[9]:          # «Время создания» (sap_shift)
                        o["made"].setdefault(str(r[0]), str(r[9]))
    return {"ops": ops, "orders": orders}


def _all_slices(db, days) -> dict:
    """`_load_slices` over the whole span a day LOOP walks, loaded once.

    Every day in the loop reaches `_SLICE_BACK`/`_SLICE_FWD` around itself, so
    the span is the union of those windows; one query then serves the lot.
    """
    if not days:
        return {"ops": {}, "orders": {}}
    return _load_slices(db, min(days) - timedelta(days=_SLICE_BACK),
                        max(days) + timedelta(days=_SLICE_FWD))


def _stored_slices(db, day: date, data: dict | None = None) -> tuple[list[dict], dict, dict]:
    """Rebuild (faza_ops, order_sku, order_deliv) for a date from the PPUpload
    rows kept at upload time, so a brigadir configured AFTER the SAP files
    landed can be ingested without re-uploading them.

    From `pp_calc.DUE_DAY_FROM` this is the day's OWNED operations —
    `ops_for_day`, the one filter — drawn from every slice in the window, since
    a position belongs to the day its order is due and its фаза row is filed
    under the date the operation started. Below the floor the day reads its own
    slice and its own заголовок, exactly as it always did.

    The order facts are merged newest-date-first above the floor: «Поставлено»
    is cumulative as of the moment the export was taken, so the most recent file
    naming an order is the most current statement about it — and the day that
    owns the order is often earlier than the file that finally reports its
    delivery. Below the floor only the day's own заголовок is read, or a
    historical day's ФАКТ would move the first time anything re-ingested it.
    """
    lo = day - timedelta(days=_SLICE_BACK)
    hi = day + timedelta(days=_SLICE_FWD)
    data = data if data is not None else _load_slices(db, lo, hi)

    own = data["orders"].get(day) or {"sku": {}, "deliv": {}, "due": {}}
    if not by_due_day(day):
        ops, _other = ops_for_day(data["ops"].get(day) or [], own["due"], day)
        return (sap_shift.stamp(ops, own.get("made") or {}),
                dict(own["sku"]), dict(own["deliv"]))

    order_sku: dict = {}
    order_deliv: dict = {}
    order_due: dict = {}
    order_made: dict = {}
    pool: list = []
    for d in sorted(k for k in data["ops"] if lo <= k <= hi):
        pool += data["ops"][d]
    for d in sorted(k for k in data["orders"] if lo <= k <= hi):   # latest wins
        o = data["orders"][d]
        order_sku.update(o["sku"])
        order_deliv.update(o["deliv"])
        order_due.update(o["due"])
        order_made.update(o.get("made") or {})
    ops, _other = ops_for_day(pool, order_due, day, order_sku)
    return sap_shift.stamp(ops, order_made), order_sku, order_deliv


def _backfill_manager(db, manager_id: int, since: Optional[date] = None) -> dict:
    """Ingest EVERY date whose raw SAP slices are already stored, for a brigadir
    who has just been given a catalog. Without this, a фаза/заголовок upload
    that predates the catalog import leaves the unit with no pp_daily rows and
    the files would have to be uploaded again.

    `since` bounds it to the days the new catalog counts on (services/
    pp_catalog.py): a day before it keeps the catalog it had AND every number
    on it, typed ones included — the rebuild below clears them. None = every
    stored date, which only a unit's FIRST catalog may ask for.

    A unit with auto-fill switched OFF is the second door the flag has to close:
    this writes exactly what the fan-out writes (mode 'both' — every stored date
    replaced, every manual override cleared — before `pp_calc.TYPED_ONLY_FROM`;
    from it a date keeps every typed value), so honouring the flag on the upload
    and ignoring it here would wipe a manual unit's figures the next time somebody
    re-imported its catalog. `skipped` says so; nothing is written.

    The unit's quantities are held SHARED for the whole walk, before the first
    date is read — `_ingest_for_manager` would take the lock day by day, and a
    follow landing between two of them would see half the history rebuilt."""
    if manager_id in _autofill_off_ids(db):
        return {"days": 0, "rows": 0, "skipped": True}
    pp_catalog.lock(db, [manager_id], ns=pp_catalog.NS_QTY, shared=True)
    days = [d for (d,) in db.query(PPUpload.date).filter(
        PPUpload.file_type == "faza").distinct().order_by(PPUpload.date).all()
            if since is None or d >= since]
    slices = _all_slices(db, days)
    filled_days = filled_rows = 0
    for day in days:
        faza_ops, order_sku, order_deliv = _stored_slices(db, day, slices)
        if not faza_ops:
            continue
        n = _ingest_for_manager(db, manager_id, day, "both", faza_ops=faza_ops,
                                order_sku=order_sku, order_deliv=order_deliv)
        if n:
            filled_days += 1
            filled_rows += n
    return {"days": filled_days, "rows": filled_rows, "skipped": False}


def _rejoin_lines(db, manager_id: int, pairs: set, since: Optional[date] = None,
                  commit: bool = True, force: bool = False,
                  zero_missing: bool = False) -> dict:
    """Fill the SAP snapshot for exactly these (SAP code, work centre) pairs on
    every stored date from `since` on, for a unit whose catalog has just gained
    or moved a line. A day before `since` read the catalog it had then
    (services/pp_catalog.py), which never named the new pair — filling it there
    would only put figures under a key nothing on that day reads.

    The join that produces ПЛАН/ФАКТ runs at UPLOAD time and nowhere else,
    against the catalog as it stood then — so a line added or re-pointed
    afterwards matched nothing when the file landed and reads **0 on every
    stored date**, while the raw Фаза tab plainly shows the row it should have
    matched. Re-uploading the file for each affected date was the only way back,
    and nothing on screen said so: `pp_calc` renders a missing snapshot row as
    0, which is indistinguishable from a day that genuinely produced nothing.

    Deliberately NOT `_backfill_manager` with a narrower argument. That one is
    the catalog IMPORT's tool and rebuilds the unit's every date from scratch;
    this runs on an ordinary one-line edit, so it is bounded three ways:

      * it writes ONLY these pairs, so adding one line today cannot restate the
        rest of the unit's day;
      * it never DELETES the date (mode 'both' does, to rebuild it);
      * it never clears an override. An upload does, because a file restating a
        day outranks a number typed against the old figure — but nothing is
        restated here, and `_carry_manual_quantities` may have just carried a
        typed value onto this very line. So the snapshot is filled UNDERNEATH
        whatever a person typed, which changes nothing on screen until that
        override is removed. Filling in a file's answer must not overrule a
        person's.

    A unit with auto-fill switched off is skipped, the rule `_backfill_manager`
    already applies: the file does not reach it, so neither does this.

    `zero_missing` (a one-shot's): at the teams the unit shares with its
    other-shift pair (`sap_shift.Scope.shared`), a pair the fold no longer
    hands the unit reads 0 — without it a product whose every order went to
    the other shift kept its old figure (2026-12-21, Niyozov · Olishev).

    It holds the unit's quantities SHARED (`pp_catalog.NS_QTY`), like every
    quantity writer, and hands it no position that left with a cell
    (`_moved_out_exclude`) — the upload's own rules. `commit` False leaves the
    transaction to the caller: the cell-move follow calls this INSIDE its own
    transaction, which must land whole or not at all (services/catalog_follow).
    """
    if not pairs:
        return {"days": 0, "rows": 0, "skipped": False}
    # `force`: a one-shot re-stating SAP columns the uploads already reached
    # (named per upload) — a unit off auto-fill is still filled on purpose.
    if not force and manager_id in _autofill_off_ids(db):
        return {"days": 0, "rows": 0, "skipped": True}
    pp_catalog.lock(db, [manager_id], ns=pp_catalog.NS_QTY, shared=True)
    days = [d for (d,) in db.query(PPUpload.date).filter(
        PPUpload.file_type == "faza").distinct().order_by(PPUpload.date).all()
            if since is None or d >= since]
    if not days:
        return {"days": 0, "rows": 0, "skipped": False}
    cats = pp_catalog.spans(db, [manager_id], days[0], days[-1]).get(manager_id, [])
    slices = _all_slices(db, days)
    filled_days = filled_rows = 0
    for day in days:
        faza_ops, order_sku, order_deliv = _stored_slices(db, day, slices)
        if not faza_ops:
            continue
        cat = pp_catalog.catalog_for(cats, day)
        if cat is None or sap_freeze.frozen(db, manager_id, day):
            continue
        products, own_wcs, catalog_skus = _sap_scope_of(cat)
        scope = sap_shift.unit_shift(db, manager_id, day)
        agg = faza_quantities(_scoped_faza(
            faza_ops, order_sku, order_deliv, products, own_wcs, catalog_skus,
            _moved_out_exclude(db, manager_id, day, products),
            sap_k3.applies(db, manager_id, day), scope,
            sap_shift.closes_at(db, manager_id, day), day=day), day)
        n = 0
        if zero_missing and scope is not None:
            for row in db.query(PPDaily).filter(
                    PPDaily.manager_id == manager_id, PPDaily.date == day,
                    PPDaily.work_center.in_(list(scope.shared))).all():
                k = (row.sap_code, row.work_center)
                if k in pairs and k not in agg and (row.plan_qty or row.actual_qty):
                    row.plan_qty = 0
                    row.actual_qty = 0
                    row.sap_by_op = None
                    n += 1
        for (sap, wc), a in agg.items():
            if (sap, wc) not in pairs:
                continue
            row = db.query(PPDaily).filter(
                PPDaily.manager_id == manager_id, PPDaily.date == day,
                PPDaily.sap_code == sap, PPDaily.work_center == wc).first()
            if not row:
                row = PPDaily(manager_id=manager_id, date=day, sap_code=sap,
                              work_center=wc, plan_qty=0, actual_qty=0)
                db.add(row)
            row.plan_qty = a["plan_qty"]
            row.actual_qty = a["actual_qty"]
            _set_by_op(row, a, ("plan_qty", "actual_qty"))
            n += 1
        if n:
            filled_days += 1
            filled_rows += n
    if filled_rows and commit:
        db.commit()
    return {"days": filled_days, "rows": filled_rows, "skipped": False}


def _sap_pairs(prods) -> set:
    """The (SAP code, work centre) keys `_rejoin_lines` should fill for these
    catalog lines. A code-less line is skipped: its `daily_key` is synthetic and
    can never come out of the SAP join, so asking for it would fill nothing."""
    return {((q.sap_code or "").strip(), q.work_center)
            for q in prods if (q.sap_code or "").strip() and q.work_center}


# A plain `def` (threadpool), like the catalog import below: parsing the SAP
# workbook and re-deriving every brigadir's days is seconds to minutes of
# blocking work, and as an `async def` it held the ONE event loop — every
# request on the server waited behind an admin's upload.
@router.post("/admin/production/upload")
def upload_phase(
    files: list[UploadFile] = File(...),
    manager_id: Optional[int] = Form(None),  # legacy single target; wins over manager_ids
    manager_ids: Optional[list[int]] = Form(None),  # this upload's targets; None → the auto-fill set
    date: str = Form(...),
    mode: str = Form("both"),           # 'plan' | 'actual' | 'both'
    file_type: Optional[str] = Form(None),  # 'faza' | 'zaga' | None (auto-detect)
    slots: Optional[list[str]] = Form(None),  # «f:s» plant × shift pairs to fill; None → every one in reach
    payload: dict = Depends(_verify_sap),
    db: Session = Depends(get_db),
):
    if mode not in ("plan", "actual", "both"):
        raise HTTPException(status_code=400, detail="mode must be plan|actual|both")
    force_type = file_type if file_type in ("faza", "zaga") else None
    day = _parse_date(date)

    # Target: whoever this upload names, else the standing auto-fill set. An
    # explicit list is the per-upload override — it reaches a switched-off unit
    # too, which is the deliberate way to fill a manual one from a file.
    # Resolved BEFORE the file is read: a refusal costs no parse and stores
    # nothing.
    named = [manager_id] if manager_id is not None else list(manager_ids or [])
    if named:
        targets = sorted({int(m) for m in named})
        known = {m for (m,) in db.query(Manager.id).filter(Manager.id.in_(targets)).all()}
        missing = [m for m in targets if m not in known]
        if missing:
            raise HTTPException(
                status_code=404,
                detail=f"Manager {', '.join(str(m) for m in missing)} not found")
        # A name outside the caller's plant × shift is refused, never dropped.
        _check_reach(db, payload, targets, settings=False)
        # A unit with neither catalog nor work centers has no scope to filter by.
        # `_scoped_faza` hands it nothing now (it was the whole plant file), but
        # a file sent to such a unit is still a mistake to name, loudly.
        configured = _configured_manager_ids(db)
        unconfigured = [m for m in targets if m not in configured]
        if unconfigured:
            names = {m.id: m.name for m in db.query(Manager).filter(
                Manager.id.in_(unconfigured)).all()}
            raise HTTPException(
                status_code=400,
                detail="Нет каталога у бригадира: "
                       + ", ".join(names.get(m, str(m)) for m in unconfigured)
                       + ". Сначала импортируйте каталог.",
            )
    else:
        targets, limit = _auto_targets(db, payload, slots)
        if not targets and limit is not None:
            raise HTTPException(
                status_code=400,
                detail="В выбранной смене нет бригадиров на автозаполнении — "
                       "выберите, кому загрузить этот файл.")
        if not targets:
            configured = _configured_manager_ids(db)
            raise HTTPException(
                status_code=400,
                detail=("Автозаполнение выключено у всех бригадиров — выберите, "
                        "кому загрузить этот файл.")
                if configured else
                "Нет настроенных бригадиров — сначала импортируйте каталог хотя бы одному.",
            )

    # The SAP фаза/заголовок export is ONE plant-wide file, so parse it once
    # (unfiltered — empty scope sets skip the per-brigadir filter) into global
    # slices, then fan out to each configured brigadir below.
    blobs = []
    for f in files:
        content = f.file.read()
        validate_spreadsheet(f, content)   # extension + OOXML signature (400 on mismatch)
        blobs.append((f.filename, content))
    faza_ops: list[dict] = []          # raw operation dicts (no SKU yet)
    faza_dates: set = set()
    order_sku: dict[str, str] = {}     # order → SKU, from заголовок (global)
    order_deliv: dict[str, float] = {} # order → «Поставлено» (= Excel «План пост»), drives «Факт»
    order_due: dict[str, object] = {}  # order → «БазисСрокКонца», the day that «Поставлено» counts on
    order_made: dict[str, str] = {}    # order → «Время создания» «HH:MM» (sap_shift)
    zaga_rows_all: list[list] = []
    zaga_cols = None
    faza_present = zaga_present = False
    faza_file = zaga_file = None
    file_reports = []

    # Operations the file dates BEFORE this day, by date — merged into the
    # earlier date's slice (see the gap fill below) — and AFTER it, read only by
    # this day's ingest when their order finishes on this day.
    faza_earlier: dict = {}
    faza_later: list = []
    for name, content in blobs:
        slices = read_workbook_slices(content, None, set(), set(), force_type=force_type)
        rep = {"file": name, "faza": None, "zaga": None}
        fz = slices.get("faza")
        if fz is not None:
            faza_present = True
            for op in fz["raw"]:
                od = _as_iso_day(op.get("date"))
                if od == day:
                    faza_ops.append(op)
                elif od is not None and day - timedelta(days=_SLICE_BACK) <= od < day:
                    faza_earlier.setdefault(od, []).append(op)
                elif od is not None and day < od <= day + timedelta(days=_SLICE_FWD):
                    faza_later.append(op)
            fz["raw"] = [op for op in fz["raw"] if _as_iso_day(op.get("date")) == day]
            faza_dates.update(fz["dates"])
            faza_file = name
            rep["faza"] = {"operations": len(fz["raw"]), "dates": [d.isoformat() for d in fz["dates"]]}
        zg = slices.get("zaga")
        if zg is not None:
            zaga_present = True
            order_sku.update(zg["order_sku"])
            order_deliv.update(zg.get("order_deliv", {}))
            order_due.update(zg.get("order_due", {}))
            order_made.update(zg.get("order_made", {}))
            zaga_rows_all += zg["rows"]
            zaga_cols = zg["columns"]
            zaga_file = name
            rep["zaga"] = {"orders": len(zg["order_sku"]), "rows": len(zg["rows"])}
        file_reports.append(rep)

    if not faza_present and not zaga_present:
        raise HTTPException(
            status_code=400,
            detail="Не удалось распознать тип файла автоматически. Выберите «Тип файла» (Фаза или Заголовок) и загрузите снова.",
        )

    # A фаза-only upload still needs order→SKU: fall back to the заголовок
    # already stored for this date — the global row first, then any legacy
    # per-brigadir slices (order→SKU/«Поставлено» pairs are global truth).
    if faza_present and not zaga_present:
        stored = db.query(PPUpload).filter(
            PPUpload.date == day, PPUpload.file_type == "zaga",
        ).order_by(PPUpload.manager_id.isnot(None)).all()
        for up in stored:
            # stored zaga row: [order, sku, plant, ordqty, deliv, conf, date, name, status]
            for r in (up.rows or []):
                if len(r) >= 2 and r[0] and r[1]:
                    order_sku.setdefault(str(r[0]), str(r[1]))
                    if len(r) > 4:
                        order_deliv.setdefault(str(r[0]), float(r[4] or 0))
                    if len(r) > 6:
                        order_due.setdefault(str(r[0]), r[6])
                    if len(r) > 9 and r[9]:
                        order_made.setdefault(str(r[0]), str(r[9]))

    # A product whose piece steps read in kg (`pp_parser.PIECES_AS_KG`) — its
    # order's SKU is known only now, so the steps are converted here, on every
    # day of the file at once (an order's kg step may sit on another day).
    if faza_present:
        pieces_as_kg(faza_ops + [op for v in faza_earlier.values() for op in v] + faza_later,
                     order_sku)

    # What of THIS file belongs to another day — `ops_for_day` over the file's
    # own rows, so the card can say it. The upload deliberately writes only the
    # date it was given: in mode «Reja + Fakt» an ingest DELETES the date's rows
    # and clears its overrides, so silently reaching into a neighbouring day
    # would wipe numbers somebody typed there.
    _kept_here, moved = ops_for_day(faza_ops, order_due, day, order_sku)
    moved_days = sorted(moved)
    moved_rows = sum(len(v) for v in moved.values())

    # Store the raw slices ONCE, globally (manager_id NULL) — the file is
    # plant-wide; the raw views scope it to a brigadir at read time.
    if faza_present:
        faza_rows = [_faza_row(op, order_sku) for op in faza_ops]
        _upsert_upload(db, None, day, "faza", FAZA_COLUMNS, faza_rows, faza_file)
        # GAP FILL (2026-11-30, widened 2026-12-04). A day's slice holds only
        # the operations dated that day, and a position counts on the day its
        # order FINISHES — so a step this file dates an earlier day has to be
        # in that day's slice, or the day that owns it never sees it. 30.11:
        # order 1849635 (F00001225, due 30.11) did its A1461 step «on» Sunday
        # 29.11 and no 29.11 file came. 4.12: order 1854450 (F00001225, 1,320,
        # due 4.12) had its A1461 step re-dated by SAP to 3.12 AFTER the 3.12
        # file was exported — 3.12 had a file, so the old fill skipped it and
        # «SAP reja» read «—». `_merge_earlier_slices` adds every such step
        # the window does not already hold; a stored step is never rewritten.
        if faza_earlier:
            _merge_earlier_slices(db, day, faza_earlier, order_sku, faza_file)
    if zaga_present:
        _upsert_upload(db, None, day, "zaga", zaga_cols, zaga_rows_all, zaga_file)

    # Ingest the day's OWN operations, read back out of the stored slices rather
    # than out of the file just parsed — from `pp_calc.DUE_DAY_FROM` a position
    # belongs to the day its order is due, and its фаза row is filed under the
    # date the operation started, so a day's rows commonly sit in an earlier
    # file. `_stored_slices` is that one reader, shared with the re-join and the
    # catalog backfill, so an upload and a re-ingest of the same date cannot
    # produce two different answers. Below the floor it hands back this date's
    # own slice, which is the file that was just written.
    #
    # Only when this upload actually carries a фаза. A заголовок-only upload
    # wrote nothing before — `faza_agg` was empty and `_ingest_for_manager`
    # returned without touching the date — and reading the stored фаза back here
    # would turn it into a full mode-«both» ingest that DELETES the date's rows
    # and clears every override on it. Re-stating a day is the фаза's job.
    faza_own = faza_ops
    if faza_present:
        db.flush()
        faza_own, order_sku, order_deliv = _stored_slices(db, day)
        # A step this file dates LATER than the day, of an order that finishes
        # ON the day, belongs to the day too (its finish day is the one SAP
        # gives). It is read from the file here and stored nowhere — the later
        # date's own file is what fills that date — unless a stored slice
        # already holds that step.
        if faza_later:
            known = _stored_op_keys(db, day)
            # an order's start day over the whole file (`pp_calc.own_group`)
            starts: dict = {}
            for op in list(faza_ops) + [o for v in faza_earlier.values() for o in v]:
                g = own_group(day, op.get("wc"))
                if g is None:
                    continue
                od = own_start(op.get("sku") or order_sku.get(op.get("order")),
                               op.get("wc"), _as_iso_day(op.get("date")))
                k = (op.get("order"), g)
                if od is not None and (k not in starts or od < starts[k]):
                    starts[k] = od
            extra, _later = ops_for_day(
                [op for op in faza_later
                 if (str(op["order"]), str(op["op"])) not in known], order_due, day, order_sku,
                starts)
            faza_own = list(faza_own) + sap_shift.stamp(extra, order_made)
    taken_in = max(0, len(faza_own) - len(_kept_here))
    # A target whose catalog that day holds no line is handed nothing
    # (`_scoped_faza`) — named, so a unit that lost its last position with a cell
    # reads as «nothing to fill» rather than as a quiet success of 0 rows. Every
    # target's quantities are held (shared, `_ingest_for_manager`'s own lock)
    # BEFORE the catalogs are read, so a cell's move landing now is either
    # wholly in what this names and writes, or wholly after it — never a unit
    # listed as filled whose last line left while it waited for the lock.
    pp_catalog.lock(db, targets, ns=pp_catalog.NS_QTY, shared=True)
    day_cats = pp_catalog.at_many(db, targets, day)
    empty_targets = [m for m in targets if not day_cats[m].lines]
    written: dict[int, int] = {}
    for mid in targets:
        written[mid] = _ingest_for_manager(
            db, mid, day, mode, faza_ops=faza_own, order_sku=order_sku,
            order_deliv=order_deliv)
    total_rows = sum(written.values())
    # One run per plant × shift this upload filled — what each shift's card on
    # the page reads for the day (`GET /admin/production/runs`).
    kinds = "+".join(k for k, on in (("faza", faza_present), ("zaga", zaga_present)) if on)
    by_key = viewer_profile_key(db, payload) if payload.get("sub") else None
    by_slot: dict = {}
    for m, sl in _slot_of(db, targets).items():
        by_slot.setdefault(sl, []).append(m)
    for (f, sh), ms in by_slot.items():
        db.add(PPUploadRun(date=day, factory_id=f, shift=sh, mode=mode, kinds=kinds,
                           brigadirs=len(ms), rows=sum(written.get(m, 0) for m in ms),
                           by_key=by_key, by_name=payload.get("full_name")))
    db.commit()
    action_log.enrich(
        target_kind="batch", target_id=f"pp:{day}",
        unit_id=manager_id, day=day,
        details=[("date", str(day)), ("mode", mode),
                 ("files", ", ".join(n for n, _c in blobs)),
                 ("type", "+".join(t for t, on in (("faza", faza_present),
                                                   ("zaga", zaga_present)) if on)),
                 ("rows", total_rows), ("count", len(targets)),
                 ("note", "picked" if named else "auto-fill"),
                 ("total", len(faza_ops) if faza_present else 0),
                 ("moved", moved_rows), ("taken", taken_in),
                 ("skipped", len(empty_targets) or None)],
    )
    return {
        "status": "ok", "date": day.isoformat(), "mode": mode,
        "brigadirs": len(targets), "rows_written": total_rows,
        "targets": targets, "picked": bool(named),
        # Per target: the rows its day received, and the targets whose catalog
        # that day held no line — handed nothing at all.
        "written": {str(m): n for m, n in written.items()},
        "empty_targets": empty_targets,
        "faza_operations": len(faza_ops) if faza_present else 0,
        "zaga_orders": len(order_sku),
        # What moved, both ways. A position is keyed by its order's
        # БазисСрокКонца, so part of the file just uploaded belongs to other
        # days — and part of what this day counts came out of earlier files.
        # Both are said out loud: a row that changes days must never do it
        # silently, and the days named are the ones to re-upload.
        "rows_other_days": moved_rows,
        "other_days": [d.isoformat() for d in moved_days],
        "rows_taken_in": taken_in,
        "files": file_reports,
    }


@router.get("/api/production/raw")
def get_raw(
    file_type: str = Query(...),       # 'faza' | 'zaga'
    date: Optional[str] = Query(None),
    manager_id: Optional[int] = Query(None),
    payload: dict = Depends(require_page(PAGE)),
    db: Session = Depends(get_db),
):
    if file_type not in ("faza", "zaga"):
        raise HTTPException(status_code=400, detail="file_type must be faza|zaga")
    day = _parse_date(date)
    mid = _resolve_manager_id(payload, manager_id, db, day)
    # Global row first (manager_id NULL = the plant-wide file), else the
    # brigadir's own legacy slice from before global storage.
    up = db.query(PPUpload).filter(
        PPUpload.manager_id.is_(None), PPUpload.date == day,
        PPUpload.file_type == file_type).first()
    is_global = up is not None
    if not up:
        up = db.query(PPUpload).filter(
            PPUpload.manager_id == mid, PPUpload.date == day,
            PPUpload.file_type == file_type).first()
    if not up:
        return {"present": False, "columns": [], "rows": [], "file_type": file_type, "date": day.isoformat()}
    rows = up.rows or []
    total_rows = len(rows)
    # These tabs are a view of the FILE, so the toolbar's brigadir pick — a
    # filter choice, not a property of the upload — must not narrow them. The
    # DATE is the one narrowing the file itself carries, and it was applied at
    # parse time: `_extract_faza` keeps only the operations dated to the day the
    # upload was filed under, so what is stored here already IS that day.
    #
    # What remains below is therefore a permission PIN and never a filter. The
    # export carries every unit's orders, quantities and «Поставлено», so a
    # viewer who may already read the whole plant reads the whole file, and a
    # viewer confined to part of it keeps that confinement: a supervisor and a
    # leader are pinned to their own unit by `_resolve_manager_id`, and a
    # shift-manager to their shift ∩ plant, none of which they chose. A
    # `page.view.production` grant at "all" is the documented way out of every
    # pin on this page, so it is the way out of this one too.
    unpinned = ((payload.get("role") in ("admin", "top-manager")
                 and not factory_scope.plant_bound(db, payload))
                or page_scope_is_all(db, payload, PAGE))
    # A leader's cells narrow the raw file the same way they narrow the computed
    # dashboard — and unlike the brigadir scoping below, this one applies to the
    # legacy per-manager slices too, since those are baked to the WHOLE unit.
    scope = _leader_wc_scope(db, payload, day, mid)
    if not unpinned and (is_global or scope is not None):
        # Scope the plant-wide file to this brigadir at read time — the same
        # filters legacy slices had baked in at upload time.
        # The catalog that day had (services/pp_catalog.py) — the file for an
        # old date is cut the way the day itself was joined.
        cat = pp_catalog.at(db, mid, day)
        products = cat.lines
        if scope is not None:
            products = [p for p in products if _in_scope(scope, p.work_center)]
        if file_type == "faza":
            # faza row: [order, op, wc, sku, name, plan, status, date, conf]
            own_wcs = {w.code for w in cat.work_centers} | {p.work_center for p in products}
            if scope is not None:
                own_wcs = {c for c in own_wcs if _in_scope(scope, c)}
            # An empty set means "this caller owns nothing", so it filters to
            # nothing — and so does a unit whose catalog that day holds no line
            # (`_scoped_faza`'s rule): once every cell's positions followed it
            # to another brigadir, the unit owns none of the file. It used to
            # fall through to the WHOLE plant file, every unit's orders included.
            if not cat.lines:
                rows = []
            elif own_wcs or scope is not None:
                rows = [r for r in rows if len(r) > 2 and r[2] in own_wcs]
        else:
            # zaga row: [order, sku, plant, ordqty, deliv, conf, date, name, status]
            catalog_skus = {p.sap_code for p in products if p.sap_code}
            if not cat.lines:
                rows = []
            elif products or scope is not None:
                rows = [r for r in rows if len(r) > 1 and r[1] in catalog_skus]
    return {
        "present": True, "file_type": file_type, "date": day.isoformat(),
        "columns": up.columns, "rows": rows, "row_count": len(rows),
        # What the stored file holds for this date, beside what this viewer is
        # served: a pinned viewer must be able to see that their view is a
        # slice, or a narrowed table reads as the whole upload — which is the
        # misreading this endpoint has just been fixed for.
        "total_rows": total_rows, "scoped": len(rows) != total_rows,
        "filename": up.filename,
        "uploaded_at": up.uploaded_at.isoformat() if up.uploaded_at else None,
    }


def _unit_names(db, ids) -> dict:
    ids = {int(i) for i in ids if i is not None}
    return {m.id: m.name for m in db.query(Manager).filter(Manager.id.in_(ids)).all()} if ids else {}


def _drop_moved_out(db, manager_id: int, day: date, parsed: dict,
                    by_group: bool) -> tuple[list[dict], list[str]]:
    """Take out of an imported sheet the rows of positions that have LEFT this
    unit with a cell (2026-10-26, «the catalog follows its cells»): an old
    sheet still lists them, and re-creating them here would put back the very
    lines the move took away — the unit would be handed their plan again and
    the position would stand in two catalogs at once.

    Two rules, in this order:

    * a CODE that left whole (no cell of the unit stayed at it —
      `pp_catalog_moves.moved_out_codes`) drops every sheet row at that work
      centre, and its staffing row too, unless a cell of the unit stands at it
      again on `day` (one arrived since, and the work is the unit's again);
    * every other moved-out line drops ONE sheet row with its content
      (`catalog_ownership.join_ident`), and its letter when the sheet has a
      «Группа» column — a Counter, so a twin that stayed with another cell keeps
      its row: two identical rows and one departure leave one.

    `parsed` is narrowed in place. Returns ([{name, work_center, to_unit_name}],
    [work-centre code]) — what was left out, for the import card."""
    from app.services import catalog_ownership, pp_catalog_moves
    gone = pp_catalog_moves.moved_out(db, manager_id, day)
    if not gone:
        return [], []
    codes = {norm_code(c) for c in pp_catalog_moves.moved_out_codes(db, manager_id, day)
             if not catalog_ownership.cells_standing(db, manager_id, c, day, day)}
    names = _unit_names(db, [e.get("to_unit") for e in gone])
    to_code = {}
    for e in gone:                                  # a later departure overwrites
        to_code[norm_code(e.get("code"))] = e.get("to_unit")

    def key(ident, letter):
        return (*ident, (letter or None)) if by_group else ident

    want: dict = defaultdict(int)                   # a Counter over the moved lines
    dest: dict = defaultdict(list)
    for e in gone:
        wc = norm_code(e.get("wc_n") or e.get("wc"))
        if wc in codes:
            continue                                # the code rule takes the row
        k = key((e.get("qty_key") or "", wc, e.get("base") or ""), e.get("group_from"))
        want[k] += 1
        dest[k].append(e.get("to_unit"))

    skipped: list[dict] = []
    kept: list[dict] = []
    for pr in parsed["products"]:
        ident = catalog_ownership.join_ident(pr)
        to = None
        if ident[1] in codes:
            to = to_code.get(ident[1])
        else:
            k = key(ident, pr.get("wc_group"))
            if want.get(k, 0) <= 0:
                kept.append(pr)
                continue
            want[k] -= 1
            to = dest[k].pop(0)
        skipped.append({"name": pr.get("name") or pr.get("sap_code") or "",
                        "work_center": pr.get("work_center") or "",
                        "to_unit_name": names.get(to)})

    # The LOOSE pass. The brigadir's working sheet is usually an export from
    # before the move — ruling 2 had the shared lines lettered right before it,
    # so its «Группа» cells are blank — and the same file is where Трудоемкость
    # gets re-timed: a departed line then matches no row exactly and would come
    # back. So a departure still unmatched takes a row at its quantity key and
    # work centre alone — at most as many as the sheet holds BEYOND what the
    # unit still keeps there (its own lines are its stayers'), and only a row
    # whose letter is blank or carried by no cell standing here on `day`: a row
    # lettered for a stayer is the stayer's. Named «loose» on the card, so a
    # person sees which rows were read as the departed position.
    left: dict = defaultdict(list)                  # (qty, wc) → [to_unit]
    for k, n in want.items():
        for _ in range(max(0, n)):
            left[(k[0], k[1])].append(dest[k].pop(0) if dest[k] else None)
    if left:
        own_at: dict = defaultdict(int)
        for p in db.query(PPProduct).filter(PPProduct.manager_id == manager_id,
                                            PPProduct.active.is_(True)).all():
            ident = catalog_ownership.join_ident(p)
            own_at[(ident[0], ident[1])] += 1
        at_key: dict = defaultdict(list)
        for i, pr in enumerate(kept):
            ident = catalog_ownership.join_ident(pr)
            if (ident[0], ident[1]) in left:
                at_key[(ident[0], ident[1])].append(i)
        stand: dict = {}
        drop: dict = {}
        for lk, tos in left.items():
            rows = at_key.get(lk) or []
            room = len(rows) - own_at.get(lk, 0)
            if room <= 0:
                continue
            if lk[1] not in stand:
                stand[lk[1]] = {g for g in catalog_ownership.cells_standing(
                    db, manager_id, lk[1], day, day).values() if g}
            free = [i for i in rows
                    if not (kept[i].get("wc_group") or None)
                    or kept[i].get("wc_group") not in stand[lk[1]]]
            free.sort(key=lambda i: (bool(kept[i].get("wc_group")), i))
            for i, to in zip(free[:min(room, len(tos))], tos):
                drop[i] = to
        if drop:
            for i, to in sorted(drop.items()):
                pr = kept[i]
                skipped.append({"name": pr.get("name") or pr.get("sap_code") or "",
                                "work_center": pr.get("work_center") or "",
                                "to_unit_name": names.get(to), "loose": True})
            kept = [pr for i, pr in enumerate(kept) if i not in drop]
    parsed["products"] = kept
    skipped_wc = [w["code"] for w in parsed["work_centers"] if norm_code(w["code"]) in codes]
    parsed["work_centers"] = [w for w in parsed["work_centers"]
                              if norm_code(w["code"]) not in codes]
    return skipped, skipped_wc


def _moved_in_kept(db, manager_id: int, day: date, old_lines: list,
                   products: list[dict], by_group: bool = False) -> list:
    """The unit's ACTIVE lines that came INTO it with a cell
    (`pp_catalog_moves.moved_in_ids`) and that the imported sheet does not
    carry (`catalog_ownership.join_ident`) — kept through the import's wipe,
    with their ids. The new unit's sheet is often older than the move; without
    this its first import would delete every position the cell brought, and
    the cell's minutes with them. A sheet that DOES carry the position
    re-creates it like any other row, and an archived arrival follows the
    archive's own rule."""
    from app.services import catalog_ownership, pp_catalog_moves
    ids = pp_catalog_moves.moved_in_ids(db, manager_id, day)
    if not ids:
        return []
    ident = catalog_ownership.join_ident
    sheet = Counter(ident(pr) for pr in products)
    arrivals = sorted((p for p in old_lines if p.id in ids and p.active),
                      key=lambda p: ((p.sort_order or 0), p.id))
    # The exact pass: a sheet row with the arrival's own content carries it.
    rest = []
    for p in arrivals:
        k = ident(p)
        if sheet[k] > 0:
            sheet[k] -= 1
        else:
            rest.append(p)
    # The loose pass: the unit's sheet re-timed or renamed the arrived line —
    # a row at its quantity key and work centre (and letter, when the sheet
    # carries «Группа») is that position, so keeping the arrival as well would
    # count it twice. Only rows BEYOND what the unit's own lines take there,
    # paired by rank like `pp_calc.line_keys`.
    loose = Counter()
    for k, n in sheet.items():
        if n > 0:
            loose[(k[0], k[1])] += n
    for p in old_lines:
        if p.active and p.id not in ids:
            k = ident(p)
            if loose[(k[0], k[1])] > 0:
                loose[(k[0], k[1])] -= 1
    letters = Counter((ident(pr)[0], ident(pr)[1], pr.get("wc_group") or None)
                      for pr in products) if by_group else None
    kept = []
    for p in rest:
        k = ident(p)
        lk = (k[0], k[1])
        if loose[lk] > 0 and (letters is None
                              or letters[(*lk, p.wc_group or None)] > 0):
            loose[lk] -= 1
            if letters is not None:
                letters[(*lk, p.wc_group or None)] -= 1
            continue
        kept.append(p)
    return kept


def _moved_in_sources(db, manager_id: int, day: date, ids) -> dict:
    """{line id: the unit it came from} over the unit's `moved` records by
    `day` — the latest arrival naming the id."""
    from app.models import PPCatalogMove
    from app.services import pp_catalog_moves
    want = set(ids)
    out: dict = {}
    if not want:
        return out
    for r in (db.query(PPCatalogMove)
              .filter(PPCatalogMove.to_unit == manager_id,
                      PPCatalogMove.state == pp_catalog_moves.MOVED,
                      PPCatalogMove.home_from <= day)
              .order_by(PPCatalogMove.home_from, PPCatalogMove.id).all()):
        got = {int(i) for i in (r.line_ids or []) if i is not None}
        got.update(int(e["id"]) for e in (r.lines or []) if e.get("id") is not None)
        for i in got & want:
            out[i] = r.from_unit
    return out


# A plain `def` (threadpool) — see upload_phase: a workbook parse plus a
# backfill of every stored date must not hold the event loop.
@router.post("/admin/production/catalog/import")
def import_catalog(
    file: UploadFile = File(...),
    manager_id: int = Form(...),
    sheet_name: Optional[str] = Form(None),
    payload: dict = Depends(_verify_sap),
    db: Session = Depends(get_db),
):
    """Replace a brigadir's catalog from an uploaded 'Sheet1 …' sheet: products
    (SKU, name, labor, work center) + work-center штатка/capacity. A line with no
    SAP code is imported too, keyed by its name — see parse_catalog_workbook.

    Then re-derive pp_daily for every date whose raw SAP slices are stored, so
    a catalog imported AFTER the фаза/заголовок upload still produces numbers.
    That rewrites this brigadir's snapshots (and clears their manual overrides)
    on the backfilled dates — other brigadirs are untouched. A unit with SAP
    auto-fill switched off is NOT backfilled (`backfill_skipped`): the catalog is
    replaced, its numbers stay whatever was entered by hand."""
    _check_reach(db, payload, [manager_id])
    if not db.query(Manager).filter(Manager.id == manager_id).first():
        raise HTTPException(status_code=404, detail=f"Manager {manager_id} not found")
    content = file.file.read()
    validate_spreadsheet(file, content)   # extension + OOXML signature (400 on mismatch)
    parsed = parse_catalog_workbook(content, sheet_name)
    if not parsed["products"]:
        raise HTTPException(
            status_code=400,
            detail="Каталог не найден. Укажите имя листа (напр. «Sheet1 Торт») с колонками Трудоёмкость/Команда.",
        )

    # The GROUP of each line (2026-09-14, services/wc_group.py). A sheet with a
    # «Группа» column is AUTHORITATIVE for every line — a blank cell there means
    # «no group». Two lines of one SKU may name two letters: since 2026-09-18 a
    # group belongs to the LINE, so the file is simply believed, and the refusal
    # that used to reject such a sheet whole is gone. A sheet WITHOUT the column
    # carries each line's group from the old catalog on the line's own key, as
    # the фаза pin and the auto-fill switch are carried below.
    groups_from_sheet = bool(parsed.get("has_group_column"))
    if groups_from_sheet:
        for pr in parsed["products"]:
            try:
                pr["wc_group"] = wc_group.norm_group(pr.get("wc_group"))
            except wc_group.InvalidGroup:
                raise HTTPException(status_code=400, detail=(
                    f"«Группа» у позиции {pr.get('sap_code') or pr.get('name') or '?'} "
                    f"({pr.get('work_center') or '—'}): «{pr.get('wc_group')}» — "
                    f"нужна одна латинская буква A–Z"))
    # The imported catalog counts from the shift in progress
    # (services/pp_catalog.py): the days before it keep the catalog they had
    # AND every number on them — the backfill below only rebuilds the days from
    # the start on. A unit importing its FIRST catalog has nothing to keep, so
    # that one import reaches every stored date, as the import always did.
    # The unit's catalog lock is taken FIRST (`freeze` would take it too, but
    # only after `is_empty` read the catalog): a cell's positions following it
    # here or away (services/catalog_follow) must land wholly before this reads
    # the catalog, or wholly after it is replaced — never in between.
    pp_catalog.lock(db, [manager_id])
    first_catalog = pp_catalog.is_empty(db, manager_id)
    eff = None if first_catalog else pp_catalog.freeze(db, manager_id, "import")
    # Positions that moved with a cell (2026-10-26): an old sheet of the unit
    # they LEFT must not bring them back, and a sheet of the unit they JOINED
    # that has not caught up must not delete them. Read on the day the import
    # counts from — a first catalog has none of either, and the shift's own day
    # stands in for it.
    move_day = eff or pp_catalog.unit_effective_day(db, manager_id)
    skipped_moved_out, skipped_wc = _drop_moved_out(db, manager_id, move_day, parsed,
                                                    groups_from_sheet)
    # Hand-pinned фаза values live only here (the sheet has no such column), so
    # carry them across the wipe by the line's own key (daily_key + work centre),
    # which is the SAP code unless the line has none.
    old_lines = db.query(PPProduct).filter(PPProduct.manager_id == manager_id).all()
    kept_ops = {(daily_key(p.sap_code, p.name), p.work_center): p.op
                for p in old_lines if p.op}
    # «This row is kept by hand» lives only here too, and the sheet has no such
    # column — so it rides across the wipe on the same key as the фаза pin.
    # Losing it would put a row an operator took OFF auto-fill back on it, and
    # the next upload would overwrite the number they typed.
    kept_manual = {(daily_key(p.sap_code, p.name), p.work_center)
                   for p in old_lines if not p.auto_fill}
    # A line's group rides across the wipe on the LINE's own key — its name and
    # Трудоемкость (`pp_calc.line_keys`), the identity `PPLineDaily` already
    # stores its quantities under — so a line the sheet leaves alone keeps its
    # letter exactly as it keeps the number somebody typed for it. Keyed per SKU
    # until 2026-09-18, which folded two operations' letters into one answer.
    # A line whose name or Трудоемкость the sheet CHANGED is a line this cannot
    # follow (the import may not guess by position — `pp_calc.line_keys`), so it
    # comes back ungrouped: its minutes go to the even split, which is where
    # they were before anybody lettered anything, and `startup.report_wc_groups`
    # names it at the next boot.
    kept_groups = wc_group.line_groups(old_lines)
    # «O'lchov birligi» rides across the wipe on the LINE's own key too, and for
    # the same reason as the letter: the sheet has no such column, and two
    # operations of one SKU may legitimately be counted in two different things
    # (grams of dough at one step, pieces of cake at the next), so folding them
    # per SKU would hand one line the other's answer. A line whose name or
    # Трудоемкость the sheet CHANGED cannot be followed — the import may never
    # guess by position (`pp_calc.line_keys`) — and comes back without a unit,
    # which is «not stated», exactly what it was before anybody set one.
    _old_keys = line_keys(old_lines)
    kept_uoms = {(p.work_center or "", daily_key(p.sap_code, p.name),
                  _old_keys.get(p.id, "")): p.uom
                 for p in old_lines if p.uom and p.id in _old_keys}
    # The container capacities travel the same way, on the same key.
    kept_caps = {(p.work_center or "", daily_key(p.sap_code, p.name),
                  _old_keys.get(p.id, "")): {c: getattr(p, c) for c in pp_containers.CONTAINERS}
                 for p in old_lines if p.id in _old_keys
                 and any(getattr(p, c) is not None for c in pp_containers.CONTAINERS)}
    new_keys = line_keys([{**p, "id": i, "sort_order": i}
                          for i, p in enumerate(parsed["products"])])
    # The ARCHIVE survives the import (2026-10-24): the sheet is the unit's
    # live list, and a line somebody set aside stays set aside, ready to come
    # back. The one exception is a line the sheet itself carries again — it
    # comes back live from the sheet, so its archived copy goes, or the two
    # would share one identity (`pp_calc.line_ident`). The kept ones sort after
    # the sheet's lines, which no sheet line shares an identity with, so the
    # sheet's own line keys are exactly what they would be without them.
    sheet_idents = {line_ident(pr) for pr in parsed["products"]}
    keep_archived = [p for p in old_lines
                     if not p.active and line_ident(p) not in sheet_idents]
    archived_back = sum(1 for p in old_lines
                        if not p.active and line_ident(p) in sheet_idents)
    # Live arrivals the sheet does not carry stay, with their ids, sorted after
    # the sheet's lines and before the kept archive — so no sheet line's key
    # moves, exactly as for the archive.
    keep_moved_in = _moved_in_kept(db, manager_id, move_day, old_lines, parsed["products"],
                                   groups_from_sheet)
    keep_ids = [p.id for p in keep_archived] + [p.id for p in keep_moved_in]
    q_old = db.query(PPProduct).filter(PPProduct.manager_id == manager_id)
    if keep_ids:
        q_old = q_old.filter(PPProduct.id.notin_(keep_ids))
    replaced = q_old.delete()
    tail = (sorted(keep_moved_in, key=lambda r: ((r.sort_order or 0), r.id))
            + sorted(keep_archived, key=lambda r: ((r.sort_order or 0), r.id)))
    for k, p in enumerate(tail):
        p.sort_order = len(parsed["products"]) + k
    came_from = _moved_in_sources(db, manager_id, move_day, [p.id for p in keep_moved_in])
    from_names = _unit_names(db, came_from.values())
    kept_moved_in = [{"name": p.name or p.sap_code or "", "work_center": p.work_center or "",
                      "from_unit_name": from_names.get(came_from.get(p.id))}
                     for p in keep_moved_in]
    grouped_lines = 0
    for i, p in enumerate(parsed["products"]):
        ident = (daily_key(p["sap_code"], p.get("name")), p.get("work_center") or "")
        line_at = (ident[1], ident[0], new_keys.get(i, ""))
        grp = (p.get("wc_group") if groups_from_sheet
               else kept_groups.get(line_at))
        grouped_lines += 1 if grp else 0
        db.add(PPProduct(
            manager_id=manager_id, sap_code=p["sap_code"], name=p.get("name") or "",
            work_center=p.get("work_center") or "", labor_time=p.get("labor_time"),
            op=kept_ops.get(ident),
            auto_fill=ident not in kept_manual,
            wc_group=grp,
            uom=kept_uoms.get(line_at),
            **kept_caps.get(line_at, {}),
            sort_order=i,
        ))

    existing = {w.code: w for w in db.query(PPWorkCenter).filter(
        PPWorkCenter.manager_id == manager_id).all()}
    wc_added = wc_updated = 0
    for w in parsed["work_centers"]:
        wc = existing.get(w["code"])
        if wc:
            wc.shtatka = w.get("shtatka") or 0
            if w.get("capacity") is not None:
                wc.capacity = w["capacity"]
            wc_updated += 1
        else:
            db.add(PPWorkCenter(
                manager_id=manager_id, code=w["code"], shtatka=w.get("shtatka") or 0,
                capacity=w.get("capacity"), sort_order=w.get("sort_order", 0)))
            wc_added += 1
    db.commit()   # catalog must be visible to the scope queries in the backfill

    filled = _backfill_manager(db, manager_id, since=eff)
    db.commit()
    action_log.enrich(
        target_kind="catalog", target_id=manager_id, unit_id=manager_id,
        details=[("file", file.filename), ("name", parsed["sheet"]),
                 ("added", len(parsed["products"])), ("removed", replaced or 0),
                 ("work_center", f"+{wc_added} / ~{wc_updated}"),
                 ("group", "sheet" if groups_from_sheet else "carried"),
                 ("grouped_lines", grouped_lines),
                 ("archived_kept", len(keep_archived) or None),
                 ("archived_back", archived_back or None),
                 ("skipped_moved_out", len(skipped_moved_out) or None),
                 ("skipped_wc", ", ".join(skipped_wc) or None),
                 ("kept_moved_in", len(kept_moved_in) or None),
                 ("from", eff.isoformat() if eff else "all"),
                 ("note", "auto-fill off — not backfilled" if filled["skipped"]
                          else f"backfilled {filled['days']} day(s), "
                               f"{filled['rows']} row(s)")],
    )
    return {
        "status": "ok", "manager_id": manager_id, "sheet": parsed["sheet"],
        "products": len(parsed["products"]),
        "work_centers_added": wc_added, "work_centers_updated": wc_updated,
        "backfilled_days": filled["days"], "backfilled_rows": filled["rows"],
        "backfill_skipped": filled["skipped"],
        "groups_from_sheet": groups_from_sheet, "grouped_lines": grouped_lines,
        # Archived lines kept set aside, and archived ones the sheet brought back.
        "archived_kept": len(keep_archived), "archived_back": archived_back,
        # Positions that moved with a cell: sheet rows left out because they
        # now belong to another unit (and the work centres that left whole),
        # and arrivals this sheet does not list yet, kept.
        "skipped_moved_out": skipped_moved_out, "skipped_wc": skipped_wc,
        "kept_moved_in": kept_moved_in,
        # The day the catalog counts from; None = every day (a first catalog).
        "applies_from": eff.isoformat() if eff else None,
    }


# ── a day's uploads, per plant × shift ────────────────────────────────────────

@router.get("/admin/production/runs")
def admin_runs(date: str = Query(...), payload: dict = Depends(_verify_sap),
               db: Session = Depends(get_db)):
    """Every SAP upload a day received, per plant × shift it filled, newest
    first, cut to the caller's reach — each shift's card on the page reads
    whether its ПЛАН and ФАКТ went in, when and by whom."""
    day = _parse_date(date)
    reach = _sap_reach(db, payload)
    rows = db.query(PPUploadRun).filter(PPUploadRun.date == day).order_by(PPUploadRun.at.desc()).all()
    names: dict = {}
    out = []
    for r in rows:
        if reach is not None and (r.factory_id, r.shift) not in reach:
            continue
        if r.by_key and r.by_key not in names:
            names[r.by_key] = profile_display_name(db, r.by_key)
        out.append({"factory_id": r.factory_id, "shift": r.shift, "mode": r.mode,
                    "kinds": r.kinds, "brigadirs": r.brigadirs, "rows": r.rows,
                    "by": names.get(r.by_key) or r.by_name,
                    "at": r.at.isoformat() if r.at else None})
    return {"runs": out}


# ── SAP auto-fill register ────────────────────────────────────────────────────

@router.get("/admin/production/autofill")
def admin_autofill(payload: dict = Depends(_verify_sap), db: Session = Depends(get_db)):
    """Every CONFIGURED brigadir with the flag deciding whether an unattended SAP
    upload reaches them. Only configured units are listed, because only they are
    safe to write (see _autofill_manager_ids) — so this is also the list the
    upload's own target picker is built from.

    Cut to the caller's plant × shift (`_sap_reach`). ``slots`` are the pairs
    the page shows a card for (a plant × shift grant's own, even with no unit
    yet; every pair a listed unit sits in for a whole-tab holder), ``edit`` per
    row whether its switches are the caller's, and ``others`` the units in
    reach with no catalog yet — a first catalog is how one joins the register."""
    reach = _sap_reach(db, payload)
    edit = _sap_reach(db, payload, settings=True)
    configured = _configured_manager_ids(db)
    off = _autofill_off_ids(db)
    sq = sap_qty.eras(db)
    mgrs = [m for m in db.query(Manager).filter(
        Manager.archived.is_(False), Manager.id.in_(sorted(configured))
    ).order_by(Manager.name).all() if reach is None or (m.factory_id, m.shift) in reach] \
        if configured else []
    slots = sorted({(m.factory_id, m.shift) for m in mgrs} if reach is None else reach,
                   key=lambda p: (p[0] is None, p[0] or 0, p[1] is None, p[1] or 0))
    others = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).order_by(Manager.name).all()
              if m.id not in configured and (edit is None or (m.factory_id, m.shift) in edit)]
    return {"slots": [{"factory_id": f, "shift": sh} for f, sh in slots],
            "others": [{"manager_id": m.id, "name": m.name, "shift": m.shift,
                        "factory_id": m.factory_id} for m in others],
            "managers": [
        {"manager_id": m.id, "name": m.name, "shift": m.shift,
         "factory_id": m.factory_id, "auto_fill": m.id not in off,
         "edit": edit is None or (m.factory_id, m.shift) in edit,
         # «ПЛАН/ФАКТ из SAP» (services/sap_qty) — on, and since which day
         "sap_qty": sap_qty.is_on(sq, m.id),
         "sap_qty_from": (sap_qty.since(sq, m.id).isoformat()
                          if sap_qty.since(sq, m.id) else None)}
        for m in mgrs
    ]}


class AutoFillBody(BaseModel):
    manager_ids: list[int]
    auto_fill: bool


@router.put("/admin/production/autofill")
def admin_set_autofill(body: AutoFillBody, payload: dict = Depends(_verify_sap),
                       db: Session = Depends(get_db)):
    """Switch the standing flag for one or several brigadirs. ONE endpoint for
    both, so a bulk press and a row toggle can never write the row two ways —
    and every id is written inside one transaction, never as parallel inserts
    racing the unique key.

    Switching a unit OFF changes nothing that is already stored: its existing
    pp_daily rows and overrides stay exactly as they are. Switching one ON does
    not backfill either — a file naming that unit is what fills it."""
    ids = sorted({int(m) for m in body.manager_ids})
    if not ids:
        raise HTTPException(status_code=400, detail="manager_ids is required")
    _check_reach(db, payload, ids)
    mgrs = {m.id: m for m in db.query(Manager).filter(Manager.id.in_(ids)).all()}
    missing = [m for m in ids if m not in mgrs]
    if missing:
        raise HTTPException(status_code=404,
                            detail=f"Manager {', '.join(str(m) for m in missing)} not found")

    rows = {r.manager_id: r for r in db.query(PPManagerSetting).filter(
        PPManagerSetting.manager_id.in_(ids)).all()}
    changed = []
    for mid in ids:
        row = rows.get(mid)
        was = row.auto_fill if row else True
        if bool(was) == body.auto_fill:
            continue
        if not row:
            row = PPManagerSetting(manager_id=mid)
            db.add(row)
        row.auto_fill = body.auto_fill
        changed.append(mid)
    db.commit()
    one = ids[0] if len(ids) == 1 else None
    action_log.enrich(
        target_kind="autofill",
        # Bounded on purpose: the register rides in every db-dump, so a batch is
        # a COUNT and only a single-unit press names anybody.
        target_id=str(one) if one else f"batch:{len(ids)}",
        target_name=(mgrs[one].name or str(one)) if one else None,
        unit_id=one,
        details=[("count", len(ids)), ("note", "on" if body.auto_fill else "off"),
                 ("rows", len(changed))],
        changes=[("auto_fill", not body.auto_fill, body.auto_fill)] if changed else None,
    )
    return {"status": "ok", "changed": changed, "auto_fill": body.auto_fill}


class SapQtyBody(BaseModel):
    manager_id: int
    on: bool


@router.put("/admin/production/sap-qty")
def admin_set_sap_qty(body: SapQtyBody, payload: dict = Depends(_verify_sap),
                      db: Session = Depends(get_db)):
    """«ПЛАН/ФАКТ из SAP» for one unit (services/sap_qty, 2026-12-07). ON: from
    TODAY every SAP-coded line's ПЛАН/ФАКТ is the file's number and cannot be
    typed; a code-less line stays typed. OFF: from today ПЛАН/ФАКТ are typed
    again. Days already past keep whatever they were read with — nothing stored
    is written or cleared either way."""
    _check_reach(db, payload, [body.manager_id])
    m = db.get(Manager, body.manager_id)
    if m is None:
        raise HTTPException(status_code=404, detail=f"Manager {body.manager_id} not found")
    changed = sap_qty.set_unit(db, m.id, body.on, cell_archive.today())
    db.commit()
    sq = sap_qty.eras(db)
    action_log.enrich(
        target_kind="sap_qty", target_id=str(m.id), target_name=m.name or str(m.id),
        unit_id=m.id, details=[("note", "on" if body.on else "off")],
        changes=[("sap_qty", not body.on, body.on)] if changed else None,
    )
    return {"status": "ok", "changed": changed, "sap_qty": sap_qty.is_on(sq, m.id),
            "sap_qty_from": (sap_qty.since(sq, m.id).isoformat()
                             if sap_qty.since(sq, m.id) else None)}


@router.get("/admin/production/work-centers")
def admin_work_centers(manager_id: int = Query(...), payload: dict = Depends(_verify_sap),
                       db: Session = Depends(get_db)):
    _check_reach(db, payload, [manager_id])
    wcs = db.query(PPWorkCenter).filter(PPWorkCenter.manager_id == manager_id).order_by(
        PPWorkCenter.sort_order, PPWorkCenter.id).all()
    # Resolve each work-center code against the cells registry (code → sap_code)
    # so the admin capacity table can show the workshop name / owner beside it.
    # Inside this unit only — a work centre shared with the other shift must not
    # be labelled with that shift's cell and leader.
    sap_tbl = by_sap(db, with_leader=True, manager_ids=[manager_id],
                     day=cell_archive.today())
    return [{"id": w.id, "code": w.code, "shtatka": w.shtatka,
             "capacity": (float(w.capacity) if w.capacity is not None else None),
             "active": w.active,
             "cell": resolve_sap(sap_tbl, w.code, manager_id)} for w in wcs]


class WorkCenterBody(BaseModel):
    shtatka: Optional[int] = None
    capacity: Optional[float] = None


@router.put("/admin/production/work-centers/{wc_id}")
def admin_update_work_center(wc_id: int, body: WorkCenterBody,
                             payload: dict = Depends(_verify_sap), db: Session = Depends(get_db)):
    w = db.query(PPWorkCenter).filter(PPWorkCenter.id == wc_id).first()
    if not w:
        raise HTTPException(status_code=404, detail="work center not found")
    _check_reach(db, payload, [w.manager_id])
    # A work-centre row goes with its code when a cell's move empties the code
    # here (services/catalog_follow) — read it again under the unit's catalog
    # lock (`_hold_catalog_rows`), a 409 if it moved or went.
    _hold_catalog_rows(db, [w], w.manager_id)
    was = (w.shtatka, float(w.capacity) if w.capacity is not None else None)
    # Counts from the shift in progress (services/pp_catalog.py): the days
    # before it keep the штатка and capacity they had. Kept BEFORE the row is
    # touched — the session does not autoflush, so a mutated row would be kept
    # with its new values.
    eff = pp_catalog.freeze(db, w.manager_id, "work_center")
    if body.shtatka is not None:
        w.shtatka = body.shtatka
    if body.capacity is not None:
        w.capacity = body.capacity
    db.commit()
    now = (w.shtatka, float(w.capacity) if w.capacity is not None else None)
    action_log.enrich(
        target_kind="catalog", target_id=w.id, target_name=w.code,
        unit_id=w.manager_id,
        details=[("work_center", w.code), ("from", eff.isoformat())],
        changes=[c for c in (("staffing", was[0], now[0]),
                             ("capacity", was[1], now[1])) if c[1] != c[2]],
    )
    return {"ok": True, "from": eff.isoformat()}


@router.get("/admin/production/catalog")
def admin_catalog(manager_id: int = Query(...), _: dict = Depends(_verify_admin),
                  db: Session = Depends(get_db)):
    rows = db.query(PPProduct).filter(PPProduct.manager_id == manager_id).order_by(
        PPProduct.sort_order, PPProduct.id).all()
    return [{"id": p.id, "sap_code": p.sap_code, "name": p.name,
             "work_center": p.work_center, "op": p.op,
             "labor_time": (float(p.labor_time) if p.labor_time is not None else None),
             "active": p.active, "auto_fill": p.auto_fill,
             "wc_group": p.wc_group, "uom": p.uom,
             "sap_filled": takes_sap(p.sap_code, p.auto_fill)} for p in rows]


def _line_ident(p) -> tuple[str, str]:
    """(work centre, quantity key) — where a catalog line stands, in the order
    `wc_group.line_groups` keys its first two fields by."""
    return (p.work_center or "", daily_key(p.sap_code, p.name))


def _settle_line_groups(db, mid: int, edited: list, before: dict, *,
                        explicit: bool, group: Optional[str]) -> int:
    """Apply a catalog edit's GROUP to the lines the request named — and to
    nothing else (2026-09-18, the operator's directive).

    A letter belongs to the LINE (services/wc_group.py): two operations of one
    position may be performed by two cells, so «Печенье Шрек» and «Печенье Шрек
    (предзаг.)» at one Команда may name two of them. Until this date an explicit
    letter was written to every line of the SKU («siblings follow») and a moved
    line adopted the letter already there — so setting a group on the row an
    operator was looking at silently moved rows they were not, which is how the
    old rule was found. Nothing propagates now: what the request names is what
    changes, and the count this returns is always 0 — kept so the three callers,
    the action log and the response field stay one shape.

    The ONE thing still settled for the operator is a letter that would name
    nothing: a line moved to another WORK CENTRE loses it, because a letter
    names a cell AT a work centre and carrying «B» elsewhere points at a group
    nobody has. A line staying at its work centre keeps its own letter through
    any other edit.

    `edited` are the rows the request named, their fields already applied (a new
    one flushed — the session does not autoflush); `before` their identity
    before the edit, absent for a new line. The caller commits. A group is not
    part of any quantity key, so nothing here touches what
    `_carry_manual_quantities` carries.
    """
    if explicit:
        for p in edited:
            p.wc_group = group
        return 0
    for p in edited:
        ident = _line_ident(p)
        was = before.get(p.id)
        # A NEW line (no `before`) keeps the letter it was created with, which
        # for a blank form field is none — it no longer adopts the SKU's. An
        # ORPHAN letter (one no cell of the unit carries at that work centre)
        # stays legal on a line, as it always was: its minutes are unclaimed and
        # shared evenly, and `startup.report_wc_groups` names it at boot.
        if was is not None and was[0] != ident[0]:
            p.wc_group = None
    return 0


def _lines_moved() -> HTTPException:
    return HTTPException(status_code=409, detail={
        "code": "lines_moved",
        "message": "this position has moved to another brigadir with its cell "
                   "— reload the page and edit it there"})


def _hold_catalog_rows(db, rows: list, mid: int) -> None:
    """Take the unit's catalog lock (`pp_catalog.NS_CAT`) for a writer that has
    already READ the rows it is about to change, then read them again.

    A cell's positions following it to another brigadir
    (services/catalog_follow) take the same lock and flip these rows'
    `manager_id`. A writer that read a row a moment before the follow committed
    would otherwise freeze and edit the OLD unit's catalog over a row that now
    belongs to the new one. Once the lock is held nothing can move them, so the
    second read is the truth: a row that changed unit — or that the move
    deleted (a dropped twin, a work-centre row that went with its code) — is
    refused with 409 `lines_moved`, and the page reloads. One query, whatever
    the number of rows (`populate_existing` overwrites what the session held)."""
    pp_catalog.lock(db, [mid])
    if not rows:
        return
    model = type(rows[0])
    ids = [r.id for r in rows]
    fresh = {r.id: r for r in db.query(model).filter(model.id.in_(ids))
             .populate_existing().all()}
    if any(i not in fresh or fresh[i].manager_id != mid for i in ids):
        raise _lines_moved()


class CatalogCreateBody(BaseModel):
    manager_id: int
    sap_code: Optional[str] = ""     # blank = a code-less line (then `name` carries it)
    name: Optional[str] = ""
    work_center: str
    op: Optional[str] = None
    labor_time: Optional[float] = None
    # Does the SAP upload fill this line's ПЛАН/ФАКТ? Only a CODED line can be
    # asked — see the 400 below. Omitted = the platform's default, on.
    auto_fill: Optional[bool] = None
    # 2026-09-14: the GROUP of its work centre that makes this line
    # (services/wc_group.py). A letter sets it on THIS line and on no other;
    # blank or omitted leaves the line ungrouped — it no longer adopts the
    # letter its SKU's other operations carry, because they may be made
    # elsewhere (2026-09-18).
    wc_group: Optional[str] = None
    # 2026-10-24 «O'lchov birligi» — one of services/pp_uom.UOMS, "" or omitted
    # leaves the line without one, which is what every line had before and is
    # never guessed into a default.
    uom: Optional[str] = None


@router.post("/admin/production/catalog")
def admin_create_catalog(body: CatalogCreateBody,
                         _: dict = Depends(_catalog_admin), db: Session = Depends(get_db)):
    """Add a single catalog line for a brigadir. work_center is always required;
    the SAP code is not — the ABC form carries code-less lines and so does this
    catalog, but one of code / name must be there or the line identifies nothing.
    The daily plan/fact rows join at read time on (daily_key, work_center), which
    falls back to the name when there is no code (no migration needed)."""
    return _create_catalog_line(db, body)


def _create_catalog_line(db: Session, body: CatalogCreateBody) -> dict:
    """THE create core — the admin's door above and the «SAP kodlari» grant's
    (`add_catalog_line`) both run it, so a line added through either is dated,
    Latin-coded, archive-checked and re-joined by one spelling. The caller has
    decided who may and which fields reach it; the action-log row is enriched
    here, inside the request that called it."""
    if not db.query(Manager).filter(Manager.id == body.manager_id).first():
        raise HTTPException(status_code=404, detail=f"Manager {body.manager_id} not found")
    # Codes are stored in Latin letters (services/latin_code.py): a Cyrillic А
    # typed into Команда looks right and matches nothing the SAP file writes.
    sap = latin_code((body.sap_code or "").strip())
    wc = latin_code((body.work_center or "").strip())
    name = (body.name or "").strip()
    if not wc:
        raise HTTPException(status_code=400, detail="work_center cannot be empty")
    if not sap and not name:
        raise HTTPException(status_code=400, detail="a line without a SAP code needs a name")
    # The switch is offered only on a coded line, and the endpoint says so
    # itself rather than trusting the form: a code-less line is answered by
    # `takes_sap` already and storing a choice for it would be a control that
    # reports success and decides nothing.
    if body.auto_fill is not None and not sap:
        raise HTTPException(status_code=400,
                            detail="auto-fill applies only to a line with a SAP code")
    grp_explicit = (body.wc_group or "").strip() != ""
    grp = _group_or_400(body.wc_group) if grp_explicit else None
    # Refused before anything is frozen or written: a unit outside the four is a
    # 400 naming them, never a value stored for a reader that cannot decode it.
    uom = _uom_or_400(body.uom)
    # The unit's catalog lock before anything of it is read (`_hold_catalog_rows`
    # says why): a cell's positions arriving or leaving now land before the
    # archive check below reads the unit's lines, never under it.
    pp_catalog.lock(db, [body.manager_id])
    # The same line already set aside: bring THAT one back instead. Two lines
    # sharing one identity would leave which of them reads the stored numbers
    # to their order (`pp_calc.line_ident`), and the archived one carries the
    # фаза pin, the letter and the SAP switch somebody already chose.
    ident = line_ident({"sap_code": sap, "name": name, "work_center": wc,
                        "labor_time": body.labor_time})
    for q in db.query(PPProduct).filter(PPProduct.manager_id == body.manager_id,
                                        PPProduct.active.is_(False)).all():
        if line_ident(q) == ident:
            raise HTTPException(status_code=409, detail={
                "code": "in_archive", "id": q.id,
                "message": "this position is in the archive — restore it instead"})
    # A new line counts from the shift in progress (services/pp_catalog.py):
    # the days before it keep the catalog they had, without it.
    eff = pp_catalog.freeze(db, body.manager_id, "create")
    max_sort = db.query(func.max(PPProduct.sort_order)).filter(
        PPProduct.manager_id == body.manager_id).scalar() or 0
    p = PPProduct(
        manager_id=body.manager_id, sap_code=sap, name=name,
        work_center=wc, op=((body.op or "").strip() or None),
        labor_time=body.labor_time, sort_order=max_sort + 1,
        auto_fill=(True if body.auto_fill is None else bool(body.auto_fill)),
        uom=uom,
    )
    db.add(p)
    db.flush()   # the sibling pass reads the unit's lines, this one included
    group_siblings = _settle_line_groups(db, body.manager_id, [p], {},
                                         explicit=grp_explicit, group=grp)
    db.commit()
    db.refresh(p)
    # Read out everything the log needs BEFORE the re-join commits: `enrich`'s
    # argument expressions are not protected, and a commit expires the instance.
    rec = {"id": p.id, "sap_code": p.sap_code or None, "product": p.name or None,
           "work_center": p.work_center, "phase": p.op, "auto_fill": p.auto_fill,
           "minutes": float(p.labor_time) if p.labor_time is not None else None,
           # «unit» is the BRIGADIR here, as it is everywhere in this register —
           # the measure is «uom» (services/pp_uom says why the two names).
           "unit": p.manager_id, "group": p.wc_group, "uom": p.uom}
    # The SAP join runs at UPLOAD time against the catalog as it stood then, so a
    # line added now would read 0 on the dates already uploaded until somebody
    # re-uploaded the file for each of them. Fill its snapshot from the фаза rows
    # already stored instead — from the day it counts on, never before
    # (services/pp_catalog.py) — see _rejoin_lines for what it deliberately is not.
    filled = _rejoin_lines(db, rec["unit"], _sap_pairs([p]), since=eff)
    action_log.enrich(
        target_kind="catalog", target_id=rec["id"],
        target_name=rec["sap_code"] or rec["product"], unit_id=rec["unit"],
        details=[("sap_code", rec["sap_code"]), ("product", rec["product"]),
                 ("work_center", rec["work_center"]), ("phase", rec["phase"]),
                 ("auto_fill", rec["auto_fill"]), ("minutes", rec["minutes"]),
                 ("group", rec["group"]),
                 ("uom", rec["uom"]),
                 ("group_siblings", group_siblings or None),
                 ("from", eff.isoformat()),
                 ("filled_days", filled["days"] or None),
                 ("filled_rows", filled["rows"] or None)],
    )
    return {"ok": True, "id": rec["id"], "filled": filled,
            "group_siblings": group_siblings, "from": eff.isoformat()}


def _catalog_snapshot(db, mid: int) -> list[dict]:
    """Every catalog line of one unit as plain dicts, for the identity pass.

    Plain dicts and not ORM rows on purpose: the caller reads this BEFORE it
    mutates, and the edited row is the very same session object, so anything
    lazy would come back already carrying the new values. Active or not — see
    _catalog_ids.
    """
    return [{"id": q.id, "sap_code": q.sap_code, "name": q.name,
             "work_center": q.work_center, "labor_time": q.labor_time,
             "sort_order": q.sort_order}
            for q in db.query(PPProduct).filter(PPProduct.manager_id == mid).all()]


def _catalog_ids(prods: list[dict]) -> dict:
    """{product id: (qty_key, work centre, line_key)} — the full stored identity
    of every catalog line of one unit, exactly as pp_daily and pp_line_daily key
    it. See pp_calc.daily_key and pp_calc.line_keys for why each half is what it
    is. Pass EVERY line of the unit, active or not: the `#n` suffix is ranked
    over the whole catalog, so a subset would compute a key no reader uses.
    """
    keys = line_keys(prods)
    return {p["id"]: (daily_key(p.get("sap_code"), p.get("name")),
                      p.get("work_center") or "", keys[p["id"]])
            for p in prods if p.get("id") in keys}


def _carry_manual_quantities(db, mid: int, before: list[dict],
                             after: list[dict], since: Optional[date] = None) -> int:
    """Carry every TYPED ПЛАН/ФАКТ onto the identity its catalog line now has.

    A line's quantities are keyed by its CONTENT — the group key (`daily_key`:
    the SAP code, or the name where there is none) and, for the per-line
    overlay, the line's own name and Трудоемкость (`line_keys`). That is the
    only identity that survives `import_catalog`, which deletes and re-creates
    every PPProduct row; both docstrings explain why an id or a rank cannot be
    used. The cost is that editing one of those four fields re-points which
    quantities the line reads — the lookup misses, and a number somebody typed
    reads 0 on every date at once, which is what this repairs.

    Letting it miss is the right answer for an IMPORT, which cannot know which
    line became which: matching them up by position is the one thing that would
    attribute a number to the wrong operation. An EDIT knows exactly — one row,
    one id, its fields before and after — so the values travel with the line and
    nothing is guessed.

    What travels is what a PERSON typed, and only that:

      • `pp_line_daily` — the per-line overrides, and the line's «Kontiner
        krishka» beside them. They are that line's own numbers and nobody
        else's, so they always follow it.
      • `pp_daily.*_override` — the group's shared manual value, carried only
        when the line was ALONE in its old group, and carried onto the line's
        own per-line row rather than onto the destination group. Siblings on
        either side keep reading exactly what they were reading: at the source
        because a shared value with lines still under it is never moved, at the
        destination because the moved number lands one level below the row they
        read. Nothing changes on a row nobody edited.

    The SAP snapshot (`pp_daily.plan_qty` / `actual_qty`) is deliberately left
    where the file put it. It is not a property of the catalog line but a record
    of what the фаза export said about one (code, work centre) pair on one date,
    and `_ingest_for_manager` rebuilds it from the file on the next upload of
    that date — so a moved snapshot would be a number that quietly vanished
    again later. A line moved to another Команда reads that Команда's figures,
    which is what the file actually says.

    `since` is the day the edit counts from (services/pp_catalog.py): a value
    typed for an earlier day stays exactly where it is, because that day goes on
    reading the catalog it had — under the old identity. None = every date,
    which only a one-shot rewrite of the register may ask for.

    Returns how many stored values were carried, for the action log.
    """
    old_ids, new_ids = _catalog_ids(before), _catalog_ids(after)
    moves = {old: new_ids[pid] for pid, old in old_ids.items()
             if pid in new_ids and new_ids[pid] != old}
    if not moves:
        return 0
    # «Nuqsonlar» keys a line's defects by the same identity (services/defects).
    from app.services import defects as _defects
    _defects.carry(db, mid, moves, since)
    # …and its plan requests («Reja o'zgarishi»).
    from app.services import plan_requests as _plan_requests
    _plan_requests.follow(db, {(mid, None, *old): (mid, None, *new)
                               for old, new in moves.items()}, [mid], since)

    # {(new identity, date): {"plan": v, "actual": v}} — what each moved line was
    # showing MANUALLY, gathered from both levels before anything is written.
    hold: dict = {}

    # Narrowed to the identities in play — a superset of the sources and their
    # destinations, never the unit's whole overlay. `moves` normally holds one
    # entry, so this reads a handful of rows however many dates the unit has.
    ends = list(moves) + list(moves.values())
    q_rows = db.query(PPLineDaily).filter(
        PPLineDaily.manager_id == mid,
        PPLineDaily.qty_key.in_({e[0] for e in ends}),
        PPLineDaily.work_center.in_({e[1] for e in ends}),
        PPLineDaily.line_key.in_({e[2] for e in ends}),
    )
    if since is not None:
        q_rows = q_rows.filter(PPLineDaily.date >= since)
    rows = q_rows.all()
    have = {(r.qty_key, r.work_center or "", r.line_key, r.date): r for r in rows}
    moved_rows = [r for r in rows
                  if (r.qty_key, r.work_center or "", r.line_key) in moves]
    for r in moved_rows:
        slot = hold.setdefault(
            (moves[(r.qty_key, r.work_center or "", r.line_key)], r.date), {})
        if r.plan_override is not None:
            slot["plan"] = r.plan_override
        if r.actual_override is not None:
            slot["actual"] = r.actual_override
        if r.container_cap is not None:
            slot["container_cap"] = r.container_cap
        if r.priority is not None:
            slot["priority"] = r.priority
        if r.plan_approved is not None:
            slot["plan_approved"] = r.plan_approved
        have.pop((r.qty_key, r.work_center or "", r.line_key, r.date), None)
        db.delete(r)

    # The group's shared value, for a group the edit leaves with no lines at all.
    sizes = group_sizes(before)
    emptied = {}
    for pid, old in old_ids.items():
        new = new_ids.get(pid)
        if new and (new[0], new[1]) != (old[0], old[1]) and sizes.get(old[:2]) == 1:
            emptied[old[:2]] = new
    if emptied:
        q_d = db.query(PPDaily).filter(
            PPDaily.manager_id == mid,
            PPDaily.sap_code.in_({k for k, _w in emptied}),
            PPDaily.work_center.in_({w for _k, w in emptied}),
        )
        if since is not None:
            q_d = q_d.filter(PPDaily.date >= since)
        rows_d = q_d.all()
        for d in rows_d:
            new = emptied.get((d.sap_code, d.work_center or ""))
            if new is None:
                continue
            slot = hold.setdefault((new, d.date), {})
            # The line's own per-line value outranks the shared one at read time,
            # so it outranks it here too — setdefault, never overwrite.
            if d.plan_override is not None:
                slot.setdefault("plan", d.plan_override)
            if d.actual_override is not None:
                slot.setdefault("actual", d.actual_override)
            # Cleared whether or not it was carried: no catalog line is left in
            # this group, so the value is unreadable, and a line added here later
            # would silently inherit a number typed for a different one.
            d.plan_override = d.actual_override = None

    # Every source is gone before any destination lands. An edit can SHUFFLE keys
    # as well as move one — renaming a line onto another line's name and
    # Трудоемкость re-ranks the `#n` suffix that separates the two, so one line's
    # destination is the other's source — and writing before deleting would hit
    # uq_pp_line_daily_key instead.
    if moved_rows:
        db.flush()

    carried = 0
    for ((key, wc, line), day), vals in hold.items():
        if not vals:
            continue
        dest = have.get((key, wc, line, day))
        if dest is None:
            dest = PPLineDaily(manager_id=mid, date=day, qty_key=key,
                               work_center=wc, line_key=line)
            db.add(dest)
            have[(key, wc, line, day)] = dest
        # A row already sitting at the destination can only be an orphan of an
        # earlier edit — `line_keys` gives no two live lines one key — so the
        # moving line's own number wins. A value it does not carry writes
        # nothing, rather than blanking what is there.
        if "plan" in vals:
            dest.plan_override = vals["plan"]
            carried += 1
        if "actual" in vals:
            dest.actual_override = vals["actual"]
            carried += 1
        if "container_cap" in vals:
            dest.container_cap = vals["container_cap"]
            carried += 1
        if "priority" in vals:
            dest.priority = vals["priority"]
            carried += 1
        if "plan_approved" in vals:
            dest.plan_approved = vals["plan_approved"]
            carried += 1
    return carried


class CatalogBody(BaseModel):
    labor_time: Optional[float] = None
    name: Optional[str] = None
    sap_code: Optional[str] = None
    work_center: Optional[str] = None
    op: Optional[str] = None
    active: Optional[bool] = None
    auto_fill: Optional[bool] = None   # coded lines only — see the handler
    # 2026-09-14: "A" sets the group, "" clears it, null leaves it — on THIS
    # line alone since 2026-09-18 (see _settle_line_groups).
    wc_group: Optional[str] = None
    # 2026-10-24: «dona» sets the measure, "" clears it, null leaves it alone —
    # the three states every optional field on this form carries.
    uom: Optional[str] = None


# REGISTERED BEFORE `/catalog/{prod_id}`, and it has to be: FastAPI matches
# routes in registration order, so a PUT to «/catalog/bulk» would otherwise
# bind prod_id="bulk" and die in int validation — a 422 on an endpoint that
# looks present. Same «specific before generic» rule action_log.ROUTES states.
# One press must not be able to re-file a whole unit by accident, and a batch is
# applied in ONE transaction, so it is bounded. A unit's catalog runs to a few
# hundred lines, so this is a guard against a mis-built request, not a limit an
# operator can reach by selecting rows on screen.
_CATALOG_BULK_MAX = 500


class CatalogBulkBody(BaseModel):
    ids: list[int]
    work_center: Optional[str] = None
    labor_time: Optional[float] = None
    auto_fill: Optional[bool] = None
    # 2026-09-14: "A" sets the group on every selected line, "" clears it, null
    # leaves it. The SELECTION is the whole scope since 2026-09-18 — a line
    # outside it is never touched, whatever SKU it shares (_settle_line_groups).
    wc_group: Optional[str] = None
    # 2026-10-24 «O'lchov birligi»: the one field here that reaches EVERY picked
    # line unconditionally — «these forty positions are counted in dona» is one
    # decision, not forty, and it is the fast way to fill a 99-SKU catalog in.
    # "" clears, null leaves every row alone (services/pp_uom).
    uom: Optional[str] = None


@router.put("/admin/production/catalog/bulk")
def admin_bulk_update_catalog(body: CatalogBulkBody,
                              _: dict = Depends(_catalog_admin),
                              db: Session = Depends(get_db)):
    """Set the same field on SEVERAL catalog lines at once.

    The fields are exactly the ones that can mean the same thing on many rows:
    Команда, Трудоемкость and whether the SAP upload fills the row
    (`auto_fill` — "these twenty positions are kept by hand" is one decision,
    not twenty). **SAP code and name are deliberately not among
    them** — they identify one line each, so "set them on twenty rows" is not
    an operation with a meaning, and offering it would only ever produce twenty
    lines the register cannot tell apart. `op` is left out for a subtler
    reason: on the single-row form a BLANK box clears the фаза pin, while here
    a blank field has to mean "leave every row alone", so the same control
    would carry two opposite meanings on two screens.

    A field left null is left ALONE on every row, which is what lets one modal
    change one thing without restating the other.

    `auto_fill` reaches only the CODED lines of the selection: a code-less one
    is answered by `pp_calc.takes_sap` already and has no choice to store. It is
    SKIPPED and COUNTED, never a refusal of the whole batch — the selection is
    the scope here, and an operator ticking a screenful of rows should not have
    the press bounce because one of them carries no code — and `skipped_no_code`
    is what lets the page say so instead of reporting a clean success.

    The batch is ONE unit's lines, ONE transaction and ONE action-log row. It
    refuses a mixed-unit selection rather than splitting it: units are what the
    page, the scope and the carry below are all keyed by, and a half-applied
    bulk is the state nobody can read off the register afterwards.

    The identity carry runs ONCE for the whole batch, not per row — `before` is
    taken before anything moves and `after` after everything has. Per row it
    would be both slower and wrong: `line_keys` ranks its `#n` suffix over the
    whole catalog, so row two's identity depends on what row one just became,
    and only a single pass sees the finished shape. It is also what makes two
    lines SWAPPING Команда safe (see _carry_manual_quantities).
    """
    ids = list(dict.fromkeys(body.ids or []))
    if not ids:
        raise HTTPException(status_code=400, detail="no rows selected")
    if len(ids) > _CATALOG_BULK_MAX:
        raise HTTPException(status_code=400,
                            detail=f"too many rows at once (max {_CATALOG_BULK_MAX})")

    wc = latin_code(body.work_center.strip()) if body.work_center is not None else None
    if body.work_center is not None and not wc:
        raise HTTPException(status_code=400, detail="work_center cannot be empty")
    grp = _group_or_400(body.wc_group) if body.wc_group is not None else None
    uom = _uom_or_400(body.uom) if body.uom is not None else None
    # A group alone IS a change — «these positions are group B» is the whole
    # request more often than not — and so is a measure alone.
    if (wc is None and body.labor_time is None and body.auto_fill is None
            and body.wc_group is None and body.uom is None):
        raise HTTPException(status_code=400, detail="nothing to change")

    prods = db.query(PPProduct).filter(PPProduct.id.in_(ids)).all()
    found = {p.id for p in prods}
    missing = [i for i in ids if i not in found]
    if missing:
        raise HTTPException(status_code=404,
                            detail=f"catalog line(s) not found: {missing[:5]}")
    units = {p.manager_id for p in prods}
    if len(units) > 1:
        raise HTTPException(status_code=400,
                            detail="every selected line must belong to one brigadir")
    mid = units.pop()
    _hold_catalog_rows(db, prods, mid)

    # The batch counts from the shift in progress (services/pp_catalog.py): the
    # days before it keep the catalog they had. Kept before a row is touched.
    eff = pp_catalog.freeze(db, mid, "bulk")
    # Both editable fields are part of what a line's quantities are keyed by, so
    # every batch that changes anything needs the snapshot and the carry.
    before = _catalog_snapshot(db, mid)
    edited = {}
    skipped_no_code = 0
    for p in prods:
        if body.labor_time is not None:
            p.labor_time = body.labor_time
        if wc is not None:
            p.work_center = wc
        if body.auto_fill is not None:
            if not (p.sap_code or "").strip():
                skipped_no_code += 1
            else:
                p.auto_fill = bool(body.auto_fill)
        # Every picked line, coded or not: what a position is counted in has
        # nothing to do with whether the SAP file reaches it.
        if body.uom is not None:
            p.uom = uom
        edited[p.id] = p

    after = [({**d, "work_center": edited[d["id"]].work_center,
               "labor_time": edited[d["id"]].labor_time}
              if d["id"] in edited else d) for d in before]
    carried = _carry_manual_quantities(db, mid, before, after, since=eff)
    # ONE group pass after every field is applied: a Команда change decides
    # whether a letter still names a cell, so only the finished shape answers.
    group_siblings = 0
    if body.wc_group is not None or wc is not None:
        group_siblings = _settle_line_groups(
            db, mid, prods,
            {d["id"]: (d.get("work_center") or "", daily_key(d.get("sap_code"), d.get("name")))
             for d in before},
            explicit=body.wc_group is not None, group=grp)
    # Which keys the batch has just pointed at, read while the rows are still
    # loaded. Only Команда moves a line onto a new SAP key — Трудоемкость and
    # auto_fill are not part of it, so neither can leave a line unfilled.
    moved = _sap_pairs(prods) if wc is not None else set()
    db.commit()

    filled = _rejoin_lines(db, mid, moved, since=eff)
    action_log.enrich(
        target_kind="catalog", target_id=f"{mid}:bulk:{len(prods)}",
        target_name=f"{len(prods)} × {wc or ''}".strip(), unit_id=mid,
        details=[("rows", len(prods)), ("work_center", wc),
                 ("minutes", body.labor_time),
                 ("auto_fill", body.auto_fill),
                 ("group", (grp or "—") if body.wc_group is not None else None),
                 ("uom", (uom or "—") if body.uom is not None else None),
                 ("group_siblings", group_siblings or None),
                 ("skipped_no_code", skipped_no_code or None),
                 ("from", eff.isoformat()),
                 ("carried_values", carried or None),
                 ("filled_days", filled["days"] or None),
                 ("filled_rows", filled["rows"] or None)],
    )
    return {"ok": True, "updated": len(prods), "carried": carried,
            "skipped_no_code": skipped_no_code, "filled": filled,
            "group_siblings": group_siblings, "from": eff.isoformat()}


# The ONE catalog field a BRIGADIR may set (2026-10-26, the operator: «unit
# column should be editable to all supervisors»). Every other field of a line —
# the SAP code, the name, Трудоемкость, Команда, the group letter, the SAP
# switch, adding, archiving, deleting — moves a figure or a stored quantity and
# stays admin-only behind `_verify_admin`.
# CLOSED again on 2026-11-17 (the operator: «close unit of measurement for all
# except for admins»): supervisors and shift-managers read it, admins alone set it.
# REOPENED to supervisors on 2026-11-23 (the operator: «open this page for all
# supervisors and send them a notification … to fill them all»); shift-managers
# stay out.
UOM_ROLES = ("admin", "supervisor")
# Container capacities (`set_catalog_container`): brigadirs typed them until
# 2026-11-15, when the operator closed that — the columns are now drawn for
# these roles only (`CONTAINER_ROLES` in Production.jsx), and so is the write.
CONTAINER_ROLES = ("admin", "shift-manager")


class CatalogUomBody(BaseModel):
    ids: list[int]
    # One of services/pp_uom.UOMS, or "" to clear. There is no «leave it alone»
    # here, unlike the bulk editor next door: this door carries ONE field, so an
    # omitted value would be a save that asks for nothing.
    uom: Optional[str] = ""


@router.put("/api/production/catalog/uom")
def set_catalog_uom(body: CatalogUomBody,
                    manager_id: Optional[int] = Query(None),
                    payload: dict = Depends(require_page(PAGE)),
                    db: Session = Depends(get_db)):
    """Set «O'lchov birligi» on one or several catalog lines — the door a
    BRIGADIR writes the measure through (2026-10-26, the operator: «unit column
    should be editable to all supervisors»).

    A door of its own rather than a role widened on the three admin catalog
    endpoints, because those carry the fields that move numbers — the SAP code
    and the name (which key the line's stored ПЛАН/ФАКТ), Трудоемкость and
    Команда (the загрузка's own inputs), the group letter, the SAP switch,
    `active`. Opening them to supervisors and then filtering the body per role
    is a rule every field added later has to remember; one door carrying one
    decision is the shape the platform already uses for a slot a second
    audience owns (`PUT /api/profiles/admin/cells/{id}/manager`).

    What makes the measure safe to hand over is what its own section says: no
    figure reads it. It is no part of a line's identity (`pp_calc.line_keys`),
    so changing one moves no stored quantity and needs neither the snapshot nor
    the carry every other catalog write runs; the minutes, ЛЮДИ, Парето and
    загрузка are what they were. It is a REGISTER — what this position is
    counted in — and the person who knows that is the brigadir.

    Scope is `_resolve_manager_id`'s: a supervisor is pinned to their own unit
    whatever `manager_id` they send, a shift-manager reaches only the units of
    their shift ∩ plant (2026-10-30, the operator: shift managers set it too),
    and every id must then belong to THAT unit — a line of somebody else's
    catalog is a 403, not a silent skip. Leaders
    are deliberately out: they own CELLS and a catalog line belongs to the
    unit, so a leader's write would reach a line the brigadir keeps.
    Top-managers are out: they read the unit, they do not keep its register.

    DATED like every catalog edit (services/pp_catalog.py): it counts from the
    shift in progress and the days before it keep the measure they had. The
    day's closing ladder plays no part — a catalog is configuration for every
    date, not a fact about one, which is why the admin catalog doors are not
    guarded by it either.

    A pick equal to what the rows already carry freezes NOTHING and returns 0.
    The other catalog writers always have something to change (they refuse an
    empty body), but a cell picker re-sending the value on screen is ordinary
    here, and a boundary drawn for a change that never happened would split the
    unit's history into two identical halves.
    """
    if payload.get("role") not in UOM_ROLES and not page_admin(db, payload, PAGE):
        raise HTTPException(status_code=403,
                            detail="Not allowed to set the unit of measure")
    ids = list(dict.fromkeys(body.ids or []))
    if not ids:
        raise HTTPException(status_code=400, detail="no rows selected")
    if len(ids) > _CATALOG_BULK_MAX:
        raise HTTPException(status_code=400,
                            detail=f"too many rows at once (max {_CATALOG_BULK_MAX})")
    # Refused before anything is read: a unit outside the four is a 400 naming
    # them, never a value stored for a reader that cannot decode it.
    uom = _uom_or_400(body.uom)
    mid = _resolve_manager_id(payload, manager_id, db)

    prods = db.query(PPProduct).filter(PPProduct.id.in_(ids)).all()
    found = {p.id for p in prods}
    missing = [i for i in ids if i not in found]
    if missing:
        raise HTTPException(status_code=404,
                            detail=f"catalog line(s) not found: {missing[:5]}")
    if {p.manager_id for p in prods} - {mid}:
        raise HTTPException(status_code=403,
                            detail="these positions belong to another brigadir")
    # Re-read under the unit's catalog lock, as every catalog writer does: a
    # cell's positions following it to another brigadir flip these rows'
    # manager_id under that lock, and a row read a moment before must not be
    # edited — or a boundary drawn — in the unit it has just left.
    _hold_catalog_rows(db, prods, mid)

    # Archived lines are editable here on purpose: the measure travels with the
    # row through the archive (it is kept whole), so a line brought back carries
    # what somebody set on it rather than coming back blank.
    todo = [p for p in prods if (p.uom or None) != uom]
    if not todo:
        eff = pp_catalog.unit_effective_day(db, mid)
        # Recorded anyway, and recorded as what it was: somebody pressed this,
        # and a bare middleware row (no unit, no detail) reads like a save whose
        # details were lost rather than like a save with nothing to do.
        action_log.enrich(
            target_kind="catalog", target_id=f"{mid}:uom:0", unit_id=mid,
            details=[("rows", 0), ("uom", uom or "—"),
                     ("unchanged", len(prods)), ("from", eff.isoformat())],
        )
        return {"ok": True, "updated": 0, "unchanged": len(prods),
                "from": eff.isoformat()}

    # BEFORE a single attribute moves: the session does not autoflush, so a row
    # already changed in memory would be frozen with its new value and the past
    # would read the edit after all.
    eff = pp_catalog.freeze(db, mid, "uom")
    for p in todo:
        p.uom = uom
    names = [p.sap_code or p.name or str(p.id) for p in todo]
    db.commit()
    action_log.enrich(
        target_kind="catalog", target_id=f"{mid}:uom:{len(todo)}",
        target_name=", ".join(names[:5]) + (" …" if len(names) > 5 else ""),
        unit_id=mid,
        details=[("rows", len(todo)),
                 # «—» and not a blank: the Jurnal has to tell «cleared» from
                 # «this save did not name a measure», which is not a request
                 # this door can make.
                 ("uom", uom or "—"),
                 ("unchanged", (len(prods) - len(todo)) or None),
                 ("from", eff.isoformat())],
    )
    return {"ok": True, "updated": len(todo),
            "unchanged": len(prods) - len(todo), "from": eff.isoformat()}


class CatalogContainerBody(BaseModel):
    ids: list[int]
    field: str                         # one of services/pp_containers.CONTAINERS
    value: Optional[float | str] = None  # null / "" clears


@router.put("/api/production/catalog/containers")
def set_catalog_container(body: CatalogContainerBody,
                          manager_id: Optional[int] = Query(None),
                          payload: dict = Depends(require_page(PAGE)),
                          db: Session = Depends(get_db)):
    """Set one container capacity (services/pp_containers) on one or several
    catalog lines — the measure's twin (2026-10-30): the same audience
    (UOM_ROLES until 2026-11-15, CONTAINER_ROLES since), the same scope, the
    same dating, the same «nothing changed freezes nothing». Like the measure,
    no figure reads a capacity — the page computes the container counts from
    it — so it moves no stored quantity. A person outside those roles types
    them with the personal grant `CAP_CONTAINER_COLS` (2026-11-22), in the
    units the page already lets them reach."""
    if (payload.get("role") not in CONTAINER_ROLES and not page_admin(db, payload, PAGE)
            and not has_cap(db, payload, CAP_CONTAINER_COLS)):
        raise HTTPException(status_code=403,
                            detail="Not allowed to set container capacities")
    if body.field not in pp_containers.CONTAINERS:
        raise HTTPException(status_code=400,
                            detail="field must be one of " + ", ".join(pp_containers.CONTAINERS))
    ids = list(dict.fromkeys(body.ids or []))
    if not ids:
        raise HTTPException(status_code=400, detail="no rows selected")
    if len(ids) > _CATALOG_BULK_MAX:
        raise HTTPException(status_code=400,
                            detail=f"too many rows at once (max {_CATALOG_BULK_MAX})")
    try:
        value = pp_containers.norm_capacity(body.value)
    except pp_containers.InvalidCapacity as exc:
        raise HTTPException(status_code=400,
                            detail={"code": "bad_capacity", "message": str(exc)})
    mid = _resolve_manager_id(payload, manager_id, db)

    prods = db.query(PPProduct).filter(PPProduct.id.in_(ids)).all()
    found = {p.id for p in prods}
    missing = [i for i in ids if i not in found]
    if missing:
        raise HTTPException(status_code=404,
                            detail=f"catalog line(s) not found: {missing[:5]}")
    if {p.manager_id for p in prods} - {mid}:
        raise HTTPException(status_code=403,
                            detail="these positions belong to another brigadir")
    _hold_catalog_rows(db, prods, mid)

    def _cur(p):
        v = getattr(p, body.field)
        return None if v is None else round(float(v), 4)
    todo = [p for p in prods if _cur(p) != value]
    if not todo:
        eff = pp_catalog.unit_effective_day(db, mid)
        action_log.enrich(
            target_kind="catalog", target_id=f"{mid}:{body.field}:0", unit_id=mid,
            details=[("rows", 0), (body.field, "—" if value is None else value),
                     ("unchanged", len(prods)), ("from", eff.isoformat())],
        )
        return {"ok": True, "updated": 0, "unchanged": len(prods),
                "from": eff.isoformat()}

    # BEFORE an attribute moves (see set_catalog_uom).
    eff = pp_catalog.freeze(db, mid, body.field)
    for p in todo:
        setattr(p, body.field, value)
    names = [p.sap_code or p.name or str(p.id) for p in todo]
    db.commit()
    action_log.enrich(
        target_kind="catalog", target_id=f"{mid}:{body.field}:{len(todo)}",
        target_name=", ".join(names[:5]) + (" …" if len(names) > 5 else ""),
        unit_id=mid,
        details=[("rows", len(todo)), (body.field, "—" if value is None else value),
                 ("unchanged", (len(prods) - len(todo)) or None),
                 ("from", eff.isoformat())],
    )
    return {"ok": True, "updated": len(todo),
            "unchanged": len(prods) - len(todo), "from": eff.isoformat()}


# «Zagruzka fayli — SAP kodlari» (`capabilities.CAP_CATALOG_SAP`, 2026-10-30,
# the operator: a guest who adds SAP codes on the workload file page). Two
# doors of their own, the shape the measure's door above already uses: the
# admin catalog endpoints carry every field that moves a number, and opening
# them to a second audience and filtering the body per role is a rule every
# field added later would have to remember. Each door names exactly the fields
# the grant reaches and hands them to the admin's own core, so a line added or
# re-coded here is dated, Latin-coded and re-joined exactly as an admin's is.
# An admin passes both (`require_cap`), which is what lets the page call one
# door whoever is holding it.


class CatalogLineBody(BaseModel):
    manager_id: int
    sap_code: Optional[str] = ""     # blank = a code-less line (then `name` carries it)
    name: Optional[str] = ""
    work_center: str
    labor_time: Optional[float] = None


@router.post("/api/production/catalog/line")
def add_catalog_line(body: CatalogLineBody,
                     payload: dict = Depends(require_cap(CAP_CATALOG_SAP)),
                     db: Session = Depends(get_db)):
    """Add a position — SAP code, name, Трудоемкость, Команда — to ANY unit's
    catalog: the holder picks the brigadir as an admin does (the grant reads
    /production whole, `capabilities._READS_PAGE_WHOLE`). The фаза pin, the
    group letter, the measure and the SAP switch are not in the body: a new
    line takes the platform's defaults for them (no pin, ungrouped, «not
    stated», filled by the SAP file), and setting them stays the admin's."""
    if not db.query(Manager).filter(Manager.id == body.manager_id,
                                    Manager.archived.is_(False)).first():
        raise HTTPException(status_code=404, detail=f"Manager {body.manager_id} not found")
    return _create_catalog_line(db, CatalogCreateBody(
        manager_id=body.manager_id, sap_code=body.sap_code, name=body.name,
        work_center=body.work_center, labor_time=body.labor_time))


class CatalogSapBody(BaseModel):
    # The new code; "" clears it — legal only while the line has a name to be
    # identified by, which the core decides (a code-less line is keyed by name).
    sap_code: str


@router.put("/api/production/catalog/{prod_id}/sap-code")
def set_catalog_sap_code(prod_id: int, body: CatalogSapBody,
                         payload: dict = Depends(require_cap(CAP_CATALOG_SAP)),
                         db: Session = Depends(get_db)):
    """Change the SAP code of ONE position, in any unit — and nothing else
    about it. Through the admin's edit core with a body carrying the code
    alone, so the edit is dated (it counts from the shift in progress), the
    code is stored in Latin letters, every typed ПЛАН/ФАКТ follows the line
    onto its new key and the new key reads the SAP figures already stored.

    An ARCHIVED line is refused: setting a line aside and bringing it back is
    the admin's, and a code changed on a line nobody can see on the page is a
    change nobody can check. A code equal to the one stored (after the Latin
    fold) changes nothing and freezes nothing — the measure door's rule."""
    p = db.query(PPProduct).filter(PPProduct.id == prod_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="product not found")
    mgr = db.query(Manager).filter(Manager.id == p.manager_id).first()
    if not mgr or mgr.archived:
        raise HTTPException(status_code=404, detail="product not found")
    if not p.active:
        raise HTTPException(status_code=409, detail={
            "code": "line_archived",
            "message": "this position is in the archive — only an admin can change it"})
    if latin_code((body.sap_code or "").strip()) == (p.sap_code or ""):
        eff = pp_catalog.unit_effective_day(db, p.manager_id)
        action_log.enrich(
            target_kind="catalog", target_id=p.id,
            target_name=p.sap_code or p.name, unit_id=p.manager_id,
            details=[("sap_code", p.sap_code or None), ("unchanged", 1),
                     ("from", eff.isoformat())],
        )
        return {"ok": True, "updated": 0, "carried": 0,
                "filled": {"days": 0, "rows": 0, "skipped": False}, "group_siblings": 0,
                "from": eff.isoformat()}
    out = _update_catalog_line(db, prod_id, CatalogBody(sap_code=body.sap_code), payload)
    return {**out, "updated": 1}


class CatalogArchiveBody(BaseModel):
    ids: list[int]
    archived: bool          # True = set aside, False = bring back


@router.post("/admin/production/catalog/archive")
def admin_archive_catalog(body: CatalogArchiveBody,
                          payload: dict = Depends(_catalog_admin),
                          db: Session = Depends(get_db)):
    """Set catalog lines ASIDE, or bring them back (2026-10-24, the operator:
    «sometimes we will bring it back, and it requires rewriting — we need an
    option to archive them and bring back anytime»).

    An archived line is `active` False and nothing else: the row stays, with
    its code, name, Трудоемкость, Команда, letter, фаза pin and SAP switch, so
    bringing it back is one press and nothing is typed again. `active` is what
    every reader already skips (the Positions table, the загрузка, Plan
    Bajarish, /live, /zagruzka-cell), and the line ranking reads every line
    whatever its state, so no other line's stored numbers move either way.
    Its SKU stays in the SAP scope, so the file goes on filling its figures and
    a line brought back reads them at once.

    DATED like every catalog edit (services/pp_catalog.py): it leaves — or
    returns to — the list from the shift in progress, and the days before keep
    the list they had.

    Several lines are ONE unit's, ONE transaction, ONE action-log row, like the
    bulk edit. A line already in the asked state is counted, never refused. A
    line coming back while a LIVE line of the unit is the same line (same SKU,
    Команда, name and Трудоемкость — `pp_calc.line_ident`) is SKIPPED and named:
    two of them would share one identity, and which of the two reads the stored
    numbers would hang on their order.
    """
    ids = list(dict.fromkeys(body.ids or []))
    if not ids:
        raise HTTPException(status_code=400, detail="no rows selected")
    if len(ids) > _CATALOG_BULK_MAX:
        raise HTTPException(status_code=400,
                            detail=f"too many rows at once (max {_CATALOG_BULK_MAX})")
    prods = db.query(PPProduct).filter(PPProduct.id.in_(ids)).all()
    found = {p.id for p in prods}
    missing = [i for i in ids if i not in found]
    if missing:
        raise HTTPException(status_code=404,
                            detail=f"catalog line(s) not found: {missing[:5]}")
    units = {p.manager_id for p in prods}
    if len(units) > 1:
        raise HTTPException(status_code=400,
                            detail="every selected line must belong to one brigadir")
    mid = units.pop()
    _hold_catalog_rows(db, prods, mid)

    want_active = not body.archived
    todo = [p for p in prods if bool(p.active) != want_active]
    already = len(prods) - len(todo)
    duplicates: list[str] = []
    if want_active and todo:
        live = {line_ident(q) for q in db.query(PPProduct).filter(
            PPProduct.manager_id == mid, PPProduct.active.is_(True)).all()}
        keep = []
        for p in todo:
            if line_ident(p) in live:
                duplicates.append(p.sap_code or p.name or str(p.id))
            else:
                keep.append(p)
        todo = keep

    if todo:
        # Kept BEFORE a row moves: the session does not autoflush, and a row
        # already flipped would be frozen with its new state.
        eff = pp_catalog.freeze(db, mid, "archive" if body.archived else "restore")
        stamp = datetime.now(timezone.utc)
        who = payload.get("full_name") or payload.get("sub") or "admin"
        for p in todo:
            p.active = want_active
            if body.archived:
                p.archived_at, p.archived_by, p.archived_from = stamp, who, eff
            else:
                p.archived_at = p.archived_by = p.archived_from = None
        names = [p.sap_code or p.name or str(p.id) for p in todo]
        db.commit()
    else:
        eff = pp_catalog.unit_effective_day(db, mid)
        names = []
    action_log.enrich(
        action=("production.catalog_archived" if body.archived
                else "production.catalog_restored"),
        target_kind="catalog", target_id=f"{mid}:archive:{len(names)}",
        target_name=", ".join(names[:5]) + (" …" if len(names) > 5 else ""),
        unit_id=mid,
        details=[("rows", len(names)), ("from", eff.isoformat()),
                 ("already", already or None),
                 ("skipped_duplicate", len(duplicates) or None)],
    )
    return {"ok": True, "archived": bool(body.archived), "changed": len(names),
            "already": already, "skipped_duplicate": len(duplicates),
            "duplicates": duplicates[:10], "from": eff.isoformat()}


@router.put("/admin/production/catalog/{prod_id}")
def admin_update_catalog(prod_id: int, body: CatalogBody,
                         _: dict = Depends(_catalog_admin), db: Session = Depends(get_db)):
    return _update_catalog_line(db, prod_id, body, _)


def _update_catalog_line(db: Session, prod_id: int, body: CatalogBody, _: dict) -> dict:
    """THE single-line edit core — the admin's door above and the «SAP kodlari»
    grant's (`set_catalog_sap_code`, which hands it a body carrying the code and
    nothing else) both run it: the freeze, the Latin code, the carry of typed
    quantities and the re-join are one spelling. ``_`` is the caller's payload
    (who archived a line, when the edit archives one)."""
    p = db.query(PPProduct).filter(PPProduct.id == prod_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="product not found")
    grp = _group_or_400(body.wc_group) if body.wc_group is not None else None
    uom = _uom_or_400(body.uom) if body.uom is not None else None
    _hold_catalog_rows(db, [p], p.manager_id)
    ident_before = _line_ident(p)
    was = {"sap_code": p.sap_code, "product": p.name, "work_center": p.work_center,
           "phase": p.op, "enabled": p.active, "auto_fill": p.auto_fill,
           "group": p.wc_group, "uom": p.uom,
           "minutes": float(p.labor_time) if p.labor_time is not None else None}
    # The unit's catalog as it stands BEFORE the edit. Four of these fields are
    # what the line's stored plan/fact are keyed by, so the old identity is
    # unreadable the moment they move — snapshot it here, carry the values onto
    # the new identity below (_carry_manual_quantities). `op` and `active` are
    # not part of any key, so an edit touching only those costs nothing.
    before = (_catalog_snapshot(db, p.manager_id)
              if any(v is not None for v in (body.labor_time, body.name,
                                             body.sap_code, body.work_center))
              else None)
    # The edit counts from the shift in progress (services/pp_catalog.py): the
    # days before it keep the catalog they had — this line's old labor time,
    # Команда, code and name included. Kept before a single field moves: the
    # session does not autoflush, so a mutated row would be kept with its new
    # values.
    eff = pp_catalog.freeze(db, p.manager_id, "edit")
    if body.labor_time is not None:
        p.labor_time = body.labor_time
    if body.name is not None:
        p.name = body.name
    # work_center is the (NOT NULL) other half of the daily key, so it can never
    # be blanked. The SAP code CAN — a code-less line is legitimate, and the key
    # then falls back to the name (daily_key), so the line still has an identity.
    # Re-pointing either one re-points which quantities this line reads, so the
    # values a person typed are carried onto the new key below; the OLD key's SAP
    # snapshot stays where the file put it (_carry_manual_quantities says why),
    # and the NEW key's is filled from the same stored фаза rows further down
    # (_rejoin_lines) instead of reading 0 until somebody re-uploads every date.
    if body.sap_code is not None:
        sap = latin_code(body.sap_code.strip())
        if not sap and not (p.name or "").strip():
            raise HTTPException(status_code=400, detail="a line without a SAP code needs a name")
        p.sap_code = sap
    if body.work_center is not None:
        wc = latin_code(body.work_center.strip())
        if not wc:
            raise HTTPException(status_code=400, detail="work_center cannot be empty")
        p.work_center = wc
    # op is optional metadata — an empty string clears the pin and hands the cell
    # back to whatever the day's фаза upload says.
    if body.op is not None:
        p.op = body.op.strip() or None
    # «O'lchov birligi» is no part of any key (pp_calc.line_keys), so it moves
    # no stored quantity and needs neither the snapshot above nor the carry
    # below — it is written and that is the whole of it.
    if body.uom is not None:
        p.uom = uom
    if body.active is not None and bool(body.active) != bool(p.active):
        # The same switch the «Arxiv» card presses (admin_archive_catalog),
        # reached through the edit form: keep who/when in step with it.
        p.active = body.active
        if body.active:
            p.archived_at = p.archived_by = p.archived_from = None
        else:
            p.archived_at, p.archived_by, p.archived_from = (
                datetime.now(timezone.utc), _.get("full_name") or "admin", eff)
    # Whether the SAP upload fills this line. Judged against the code the line
    # ends the request WITH, so clearing the code and asking for auto-fill in
    # one call is the contradiction it looks like rather than a stored setting
    # nothing honours.
    if body.auto_fill is not None:
        if not (p.sap_code or "").strip():
            raise HTTPException(status_code=400,
                                detail="auto-fill applies only to a line with a SAP code")
        p.auto_fill = bool(body.auto_fill)
    # Everything a person typed for this line follows it onto its new identity;
    # without this the reader misses and the cell reads 0 on every date at once.
    carried = 0
    if before is not None:
        after = [({**d, "sap_code": p.sap_code, "name": p.name,
                   "work_center": p.work_center, "labor_time": p.labor_time}
                  if d["id"] == p.id else d) for d in before]
        carried = _carry_manual_quantities(db, p.manager_id, before, after, since=eff)
    # The group is this line's own: an explicit one is written here and nowhere
    # else, and a line moved to another Команда loses a letter that would name
    # no cell there (_settle_line_groups).
    group_siblings = 0
    if body.wc_group is not None or _line_ident(p) != ident_before:
        group_siblings = _settle_line_groups(db, p.manager_id, [p], {p.id: ident_before},
                                             explicit=body.wc_group is not None, group=grp)
    mid, pid = p.manager_id, p.id
    db.commit()
    now = {"sap_code": p.sap_code, "product": p.name, "work_center": p.work_center,
           "phase": p.op, "enabled": p.active, "auto_fill": p.auto_fill,
           "group": p.wc_group, "uom": p.uom,
           "minutes": float(p.labor_time) if p.labor_time is not None else None}
    # Re-pointing either half of the SAP key aims this line at quantities the
    # upload never wrote for it — the join ran against the OLD catalog — so the
    # snapshot is filled for the new key. `op`, `active`, Трудоемкость and
    # auto_fill are not part of that key and cost nothing.
    filled = _rejoin_lines(
        db, mid,
        {(now["sap_code"].strip(), now["work_center"])}
        if (body.sap_code is not None or body.work_center is not None)
        and (now["sap_code"] or "").strip() and now["work_center"] else set(),
        since=eff)
    action_log.enrich(
        target_kind="catalog", target_id=pid,
        target_name=now["sap_code"] or now["product"], unit_id=mid,
        details=[("sap_code", now["sap_code"] or None),
                 ("work_center", now["work_center"]),
                 ("from", eff.isoformat()),
                 ("carried_values", carried or None),
                 ("group_siblings", group_siblings or None),
                 ("filled_days", filled["days"] or None),
                 ("filled_rows", filled["rows"] or None)],
        changes=[(k, was[k], now[k]) for k in now if was[k] != now[k]],
    )
    return {"ok": True, "carried": carried, "filled": filled,
            "group_siblings": group_siblings, "from": eff.isoformat()}


@router.delete("/admin/production/catalog/{prod_id}")
def admin_delete_catalog(prod_id: int,
                         _: dict = Depends(_catalog_admin), db: Session = Depends(get_db)):
    """Remove a single catalog line (SKU) FROM THE SHIFT IN PROGRESS ON
    (services/pp_catalog.py): the days before it keep the catalog they had, this
    line included. The daily plan/fact rows join on the SAP snapshot key
    (sap_code + work_center), not on this row's id, so deleting a catalog line
    only drops it from the dashboard's SKU list — no daily data is destroyed and
    nothing else references it (no FK), so a hard delete is safe."""
    p = db.query(PPProduct).filter(PPProduct.id == prod_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="product not found")
    _hold_catalog_rows(db, [p], p.manager_id)
    eff = pp_catalog.freeze(db, p.manager_id, "delete")
    # Snapshot before the delete — the row is unreadable after commit.
    gone = {"id": p.id, "unit": p.manager_id, "sap_code": p.sap_code,
            "product": p.name, "work_center": p.work_center, "phase": p.op,
            "minutes": float(p.labor_time) if p.labor_time is not None else None}
    db.delete(p)
    db.commit()
    action_log.enrich(
        target_kind="catalog", target_id=gone["id"],
        target_name=gone["sap_code"] or gone["product"], unit_id=gone["unit"],
        details=[("sap_code", gone["sap_code"] or None),
                 ("product", gone["product"] or None),
                 ("work_center", gone["work_center"]), ("phase", gone["phase"]),
                 ("minutes", gone["minutes"]), ("from", eff.isoformat())],
    )
    return {"ok": True, "from": eff.isoformat()}


# --------------------------------------------------------------------------- #
# Trudoyomkost analysis — cross-brigadir, by-weekday view + trend + Excel.
#
# Planned trudoyomkost per brigadir per day comes from wherever the загрузка
# reads it for that day (`_load_plan_by_manager`): the synced *source* Google
# Sheet (admin → "Manba", «Минут») before `zagruzka_source.ZAGRUZKA_FROM`, the
# «Zagruzka fayli» page from it on. We fold each date onto its weekday and
# aggregate. Returns minutes; the client converts to norm-hours on the unit
# toggle.
# --------------------------------------------------------------------------- #
ANALYSIS_PAGE = "trudoyomkost"

WEEKDAY_LABELS = {
    "uz":      ["Du", "Se", "Cho", "Pay", "Ju", "Sha", "Yak"],
    "uz_cyrl": ["Ду", "Се", "Чо", "Пай", "Жу", "Ша", "Як"],
    "ru":      ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
    "en":      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
}


def _date_strings(d_from: date, d_to: date) -> list[str]:
    """Inclusive list of 'DD.MM.YYYY' keys — production_data.date is stored as text."""
    out, cur = [], d_from
    while cur <= d_to:
        out.append(cur.strftime("%d.%m.%Y"))
        cur += timedelta(days=1)
    return out


def _load_plan_by_manager(db, manager_ids, shift, d_from, d_to) -> dict:
    """Planned (and actual) trudoyomkost per brigadir per day, from the source
    the загрузка reads for that day. THE loader behind this page, its Excel,
    the worker statistics, the forecast table, the call modal and the automatic
    19:00 / 06:00 call DM — so they can never read two different sources.

    Before `zagruzka_source.ZAGRUZKA_FROM`: the synced *source* sheet (admin →
    "Manba", «Минут») — production_data.prod_plan / prod_actual, rows keyed back
    to Manager.id through `sheet_alias_map`, so non-brigadir rows
    (totals/categories) are dropped.
    From the floor on: `zagruzka_source.unit_labor`, the «Zagruzka fayli» page's
    own figure and the загрузка's numerator. The 2 Sep switch moved the загрузка
    and missed this loader; the «Минут» tab stopped being filled after 6 Sep once
    nothing else read it, and every surface above went dark with it (found
    2026-09-23). On 2–4 Sep, when both were filled, the two agreed within ~1% for
    every unit, so the seam moves no level. A unit-day the catalog cannot answer
    is absent, exactly as a sheet day nobody filled was.

    An optional shift / manager_ids filter narrows the brigadir set (same as
    other endpoints).

    Returns {manager_id: {"name": str, "days": {date: {"plan": m, "actual": m}}}}.
    """
    managers = db.query(Manager).filter(Manager.archived.is_(False))
    if shift:
        managers = managers.filter(Manager.shift == shift)
    if manager_ids:
        managers = managers.filter(Manager.id.in_([int(x) for x in manager_ids]))
    managers = managers.all()
    if not managers:
        return {}

    out: dict = {}

    def put(mgr, day, plan, actual):
        e = out.setdefault(mgr.id, {"name": mgr.name, "days": {}})
        e["days"][day] = {"plan": float(plan or 0), "actual": float(actual or 0)}

    # The old half — the sheet, for the days before the floor only.
    s_end = zagruzka_source.sheet_end(d_to)
    if d_from <= s_end:
        by_name = {m.name: m for m in managers}
        # production_data spells brigadirs in either alphabet; accept every known
        # spelling and resolve each row back to its canonical Manager.
        alias = sheet_alias_map(db, by_name.keys())
        for r in db.query(ProductionData).filter(
            ProductionData.manager_name.in_(list(alias.keys())),
            ProductionData.date.in_(_date_strings(d_from, s_end)),
        ).all():
            mgr = by_name.get(alias.get(r.manager_name))
            if not mgr:
                continue
            try:
                day = datetime.strptime(r.date, "%d.%m.%Y").date()
            except ValueError:
                continue
            put(mgr, day, r.prod_plan, r.prod_actual)

    # The new half — the production page, from the floor on.
    z_lo = zagruzka_source.range_start(d_from, d_to)
    if z_lo is not None:
        by_id = {m.id: m for m in managers}
        for (mid, iso), (plan, actual) in zagruzka_source.unit_labor(
                db, by_id.keys(), z_lo, d_to).items():
            mgr = by_id.get(mid)
            if mgr is not None:
                put(mgr, date.fromisoformat(iso), plan, actual)
    return out


def _trudoyomkost_payload(db, manager_ids, d_from, d_to, shift=None) -> dict:
    # Load the current window plus the preceding equal-length window in one pass,
    # so the Δ KPI reuses the same data.
    span = (d_to - d_from).days + 1
    prev_to = d_from - timedelta(days=1)
    prev_from = prev_to - timedelta(days=span - 1)
    loaded = _load_plan_by_manager(db, manager_ids, shift, prev_from, d_to)

    matrix: list[dict] = []
    profile_avgs = [[] for _ in range(7)]   # per weekday: each brigadir's weekday-avg
    profile_tot = [0.0] * 7
    daily_out: list[dict] = []
    period_total = 0.0
    prev_total = 0.0
    distinct_dates: set = set()

    for mid, entry in loaded.items():
        wd_plan = [[] for _ in range(7)]
        in_window = False
        for day, v in entry["days"].items():
            if prev_from <= day <= prev_to:
                prev_total += v["plan"]
                continue
            if not (d_from <= day <= d_to):
                continue
            in_window = True
            wd = day.weekday()
            wd_plan[wd].append(v["plan"])
            period_total += v["plan"]
            distinct_dates.add(day)
            daily_out.append({"manager_id": mid, "date": day.isoformat(),
                              "weekday": wd, "plan": v["plan"], "actual": v["actual"]})
        if not in_window:
            continue
        by_weekday, row_vals = [], []
        for wd in range(7):
            vals = wd_plan[wd]
            avg = (sum(vals) / len(vals)) if vals else 0.0
            by_weekday.append({"avg": avg, "total": sum(vals), "count": len(vals)})
            if vals:
                profile_avgs[wd].append(avg)
                profile_tot[wd] += sum(vals)
                row_vals.extend(vals)
        matrix.append({
            "manager_id": mid, "name": entry["name"],
            "by_weekday": by_weekday,
            "row_avg": (sum(row_vals) / len(row_vals)) if row_vals else 0.0,
            "row_total": sum(row_vals),
        })

    matrix.sort(key=lambda r: r["name"].lower())

    weekday_profile = [{
        "weekday": wd,
        "avg": (sum(profile_avgs[wd]) / len(profile_avgs[wd])) if profile_avgs[wd] else 0.0,
        "total": profile_tot[wd],
    } for wd in range(7)]

    n_dates = len(distinct_dates) or 1
    nonzero = [(wd, profile_tot[wd]) for wd in range(7) if profile_tot[wd] > 0]
    busiest = max(nonzero, key=lambda x: x[1]) if nonzero else (None, 0.0)
    lightest = min(nonzero, key=lambda x: x[1]) if nonzero else (None, 0.0)
    delta_pct = ((period_total - prev_total) / prev_total * 100.0) if prev_total > 0 else None

    return {
        "range": {"from": d_from.isoformat(), "to": d_to.isoformat(), "days": span},
        "supervisors": [{"id": m["manager_id"], "name": m["name"]} for m in matrix],
        "matrix": matrix,
        "weekday_profile": weekday_profile,
        "daily": daily_out,
        "kpis": {
            "period_total": period_total,
            "daily_avg": period_total / n_dates,
            "busiest_weekday": busiest[0], "busiest_value": busiest[1],
            "lightest_weekday": lightest[0], "lightest_value": lightest[1],
            "prev_total": prev_total, "delta_pct": delta_pct,
        },
        "unit": "min",
    }


def _parse_range(date_from: Optional[str], date_to: Optional[str]) -> tuple[date, date]:
    d_from, d_to = _parse_date(date_from), _parse_date(date_to)
    if d_to < d_from:
        raise HTTPException(status_code=400, detail="date_to must be on or after date_from")
    if (d_to - d_from).days > 370:
        raise HTTPException(status_code=400, detail="Range too large (max ~1 year)")
    return d_from, d_to


@router.get("/api/production/trudoyomkost")
def trudoyomkost_analysis(
    date_from: str = Query(...),
    date_to: str = Query(...),
    manager_id: list[int] = Query(default=[]),
    shift: Optional[int] = Query(None),
    payload: dict = Depends(require_page(ANALYSIS_PAGE, PAGE)),
    db: Session = Depends(get_db),
):
    d_from, d_to = _parse_range(date_from, date_to)
    manager_id = factory_scope.cut_to_plant(db, payload, manager_id)
    return _trudoyomkost_payload(db, manager_id, d_from, d_to, shift)


@router.get("/api/production/trudoyomkost/export.xlsx")
def trudoyomkost_export(
    request: Request,
    date_from: str = Query(...),
    date_to: str = Query(...),
    manager_id: list[int] = Query(default=[]),
    mode: str = Query("avg"),       # 'avg' | 'total'
    unit: str = Query("min"),       # 'min' | 'hrs'
    lang: str = Query("uz"),
    shift: Optional[int] = Query(None),
    send: int = Query(0),           # 1 = send to caller's Telegram chat instead of streaming
    payload: dict = Depends(require_page(ANALYSIS_PAGE, PAGE)),
    db: Session = Depends(get_db),
):
    d_from, d_to = _parse_range(date_from, date_to)
    manager_id = factory_scope.cut_to_plant(db, payload, manager_id)
    data = _trudoyomkost_payload(db, manager_id, d_from, d_to, shift)

    labels = WEEKDAY_LABELS.get(lang, WEEKDAY_LABELS["uz"])
    div = 60.0 if unit == "hrs" else 1.0
    key = "total" if mode == "total" else "avg"
    rkey = "row_total" if mode == "total" else "row_avg"
    summary_label = "Jami" if mode == "total" else "O'rtacha"
    unit_label = "norm-soat" if unit == "hrs" else "min"
    # Report name follows the caller's language — English never shows «Trudoyomkost».
    report_name = {"en": "Labor hours", "ru": "Трудоёмкость", "uz_cyrl": "Трудоёмкость"}.get(lang, "Trudoyomkost")

    wb = Workbook()
    ws = wb.active
    ws.title = report_name

    gold = PatternFill("solid", fgColor="C8973F")
    head_font = Font(color="FFFFFF", bold=True)
    thin = Side(style="thin", color="D9D9D9")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    center = Alignment(horizontal="center", vertical="center")

    ws.append([f"{report_name} — {summary_label} ({unit_label})  ·  {d_from.isoformat()} → {d_to.isoformat()}"])
    ws.append([f"Brigadir"] + labels + [summary_label])
    for c in ws[2]:
        c.fill, c.font, c.alignment, c.border = gold, head_font, center, border

    for row in data["matrix"]:
        vals = [(round(row["by_weekday"][wd][key] / div, 1) if row["by_weekday"][wd]["count"] else "")
                for wd in range(7)]
        ws.append([row["name"]] + vals + [round(row[rkey] / div, 1)])

    prof = data["weekday_profile"]
    foot_vals = [(round(prof[wd][key] / div, 1) if prof[wd]["total"] > 0 else "") for wd in range(7)]
    present = [prof[wd][key] for wd in range(7) if prof[wd]["total"] > 0]
    foot_summary = round(((sum(present) / len(present)) if mode != "total" else sum(present)) / div, 1) if present else 0
    ws.append([summary_label] + foot_vals + [foot_summary])

    for r in range(3, ws.max_row + 1):
        for c in ws[r]:
            c.border = border
            if c.column > 1:
                c.alignment = center
    ws.column_dimensions["A"].width = 26
    for col in range(2, 10):
        ws.column_dimensions[ws.cell(row=2, column=col).column_letter].width = 9
    ws.freeze_panes = "B3"

    bio = BytesIO()
    wb.save(bio)
    bio.seek(0)
    fname = f"trudoyomkost_{d_from.isoformat()}_{d_to.isoformat()}.xlsx"
    if send:
        caption = f"📊 {report_name} — {summary_label} ({unit_label})  •  {d_from.isoformat()} → {d_to.isoformat()}"
        try:
            return deliver_xlsx(request, payload, fname, bio.read(), caption)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Telegram send failed: {e}")
    return StreamingResponse(
        bio,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


# --------------------------------------------------------------------------- #
# Trudoyomkost — worker prediction & statistics.
#
# Derives a *required worker count per brigadir per day* from the planned
# trudoyomkost (`_load_plan_by_manager`, minutes) and runs the full statistical
# battery on it, folded onto weekday and month-phase, so a supervisor can predict
# how many workers to call for an upcoming shift and how confident that prediction
# is.
#
# Workers N = ROUND(prod_plan_min / 480) — total planned trudoyomkost divided by
# one worker's full standard shift (480 min). Because N is a constant × prod_plan,
# the relative-dispersion stats (CV, and hence the confidence rating) measure
# *plan stability*; layering in actual attendance is a later phase.
# --------------------------------------------------------------------------- #
SHIFT_STD_MIN = 480.0
CAPACITY_PER_WORKER_MIN = SHIFT_STD_MIN  # 480 — one worker = one full standard shift
MIN_SAMPLE = 3                       # below this a cell is "insufficient data"
FULL_SAMPLE = 6                      # below this, "high" is capped to "medium"
CV_HIGH = 0.10                       # CV < 0.10 → high · ≤ 0.20 → medium · else low
CV_MED = 0.20
MONTH_PHASES = (("early", 1, 10), ("mid", 11, 20), ("late", 21, 31))


def _capacity_min(capacity_pct: float | None) -> float:
    """Productive minutes one worker covers = capacity_pct% of the 480-min shift.
    100% → 480, 85% → 408. Falls back to the full shift for bad/empty input."""
    try:
        pct = float(capacity_pct)
    except (TypeError, ValueError):
        pct = 100.0
    pct = max(1.0, min(100.0, pct))
    return SHIFT_STD_MIN * pct / 100.0


def _workers_from_plan(plan_min: float, cap_min: float = CAPACITY_PER_WORKER_MIN) -> int:
    """Required workers for one shift from planned trudoyomkost minutes."""
    cap = cap_min if (cap_min and cap_min > 0) else CAPACITY_PER_WORKER_MIN
    return int(round((plan_min or 0.0) / cap))


def _phase_of(day: date) -> str:
    for name, lo, hi in MONTH_PHASES:
        if lo <= day.day <= hi:
            return name
    return "late"


def _confidence(n: int, cv: Optional[float]) -> str:
    """High/medium/low from coefficient of variation, gated by sample size."""
    if n < MIN_SAMPLE or cv is None:
        return "insufficient"
    if cv < CV_HIGH:
        base = "high"
    elif cv <= CV_MED:
        base = "medium"
    else:
        base = "low"
    if n < FULL_SAMPLE and base == "high":
        base = "medium"              # small-sample penalty
    return base


def _cell_stats(values: list[int]) -> dict:
    """Full stat battery for one (brigadir × weekday) or month-phase sample.

    recommend = round(median) (robust 'typical day'); band = mean ± σ.
    """
    n = len(values)
    if n == 0:
        return {"n": 0, "min": None, "max": None, "range": None, "mean": None,
                "median": None, "mode": None, "variance": None, "std": None,
                "cv": None, "confidence": "insufficient",
                "recommend": None, "band_lo": None, "band_hi": None}
    mn, mx = min(values), max(values)
    mean = statistics.mean(values)
    median = statistics.median(values)
    mode = statistics.multimode(values)[0]      # integer counts → mode is meaningful
    variance = statistics.variance(values) if n >= 2 else 0.0   # sample (n−1)
    std = statistics.stdev(values) if n >= 2 else 0.0
    cv = (std / mean) if mean > 0 else None
    return {
        "n": n, "min": mn, "max": mx, "range": mx - mn,
        "mean": round(mean, 2), "median": median, "mode": mode,
        "variance": round(variance, 2), "std": round(std, 2),
        "cv": (round(cv, 4) if cv is not None else None),
        "confidence": _confidence(n, cv),
        "recommend": int(round(median)),
        "band_lo": max(0, int(round(mean - std))),
        "band_hi": int(round(mean + std)),
    }


def _explained_fraction(all_values: list[int], groups: list[list[int]]) -> Optional[float]:
    """η² — fraction of total variance explained by a grouping (between-group SS
    ÷ total SS), using population variances. Higher = the grouping is the better
    predictor of daily worker count."""
    n = len(all_values)
    if n < 2:
        return None
    total_var = statistics.pvariance(all_values)
    if total_var == 0:
        return None
    within = sum(len(g) * (statistics.pvariance(g) if len(g) >= 2 else 0.0) for g in groups) / n
    return round(max(0.0, min(1.0, 1 - within / total_var)), 3)


def _worker_stats_payload(db, manager_ids, d_from, d_to, shift=None, capacity_pct=100.0) -> dict:
    span = (d_to - d_from).days + 1
    cap_min = _capacity_min(capacity_pct)
    loaded = _load_plan_by_manager(db, manager_ids, shift, d_from, d_to)

    supervisors: list[dict] = []
    cells: list[dict] = []
    by_sup: list[dict] = []
    wd_pool = [[] for _ in range(7)]     # per weekday: every day's worker count (all brigadirs)
    wd_cvs = [[] for _ in range(7)]      # per weekday: each brigadir's cell CV
    wd_predictable = [0] * 7
    wd_total_sup = [0] * 7
    daily_total: dict[date, int] = {}    # date → workers summed over brigadirs

    for mid, entry in sorted(loaded.items(), key=lambda kv: kv[1]["name"].lower()):
        name = entry["name"]
        wd_vals = [[] for _ in range(7)]     # (date, workers) pairs per weekday
        all_vals: list[int] = []
        for day, v in entry["days"].items():
            if not (d_from <= day <= d_to):
                continue
            w = _workers_from_plan(v["plan"], cap_min)
            wd = day.weekday()
            wd_vals[wd].append((day, w))
            all_vals.append(w)
            daily_total[day] = daily_total.get(day, 0) + w
        if not all_vals:
            continue
        supervisors.append({"id": mid, "name": name})

        sup_cvs, predictable_wds, rated = [], [], []
        for wd in range(7):
            vals = [w for _, w in wd_vals[wd]]
            st = _cell_stats(vals)
            # Чақириш mirrors the forecast table: moving average (mean ± σ) over
            # the FORECAST_WEEKS most recent same-weekday values — i.e. the call
            # for the *next* occurrence of this weekday — not the full-range median.
            ma = _cell_stats([w for _, w in sorted(wd_vals[wd])[-FORECAST_WEEKS:]])
            st["recommend"] = int(round(ma["mean"])) if ma["mean"] is not None else None
            st["band_lo"], st["band_hi"] = ma["band_lo"], ma["band_hi"]
            cells.append({"manager_id": mid, "name": name, "weekday": wd, **st})
            if st["n"] > 0:
                wd_pool[wd].extend(vals)
                wd_total_sup[wd] += 1
            if st["cv"] is not None:
                sup_cvs.append(st["cv"])
                wd_cvs[wd].append(st["cv"])
                rated.append((wd, st["cv"]))
            if st["confidence"] in ("high", "medium"):
                predictable_wds.append(wd)
                wd_predictable[wd] += 1
        mean_cv = (sum(sup_cvs) / len(sup_cvs)) if sup_cvs else None
        by_sup.append({
            "manager_id": mid, "name": name,
            "n_total": len(all_vals),
            "mean_workers": round(statistics.mean(all_vals), 1),
            "mean_cv": (round(mean_cv, 4) if mean_cv is not None else None),
            "confidence": _confidence(len(all_vals), mean_cv),
            "predictable_weekdays": predictable_wds,
            "best_weekday": (min(rated, key=lambda x: x[1])[0] if rated else None),
            "worst_weekday": (max(rated, key=lambda x: x[1])[0] if rated else None),
        })

    by_weekday = []
    for wd in range(7):
        vals, cvs = wd_pool[wd], wd_cvs[wd]
        mcv = (sum(cvs) / len(cvs)) if cvs else None
        by_weekday.append({
            "weekday": wd, "n": len(vals),
            "mean_workers": (round(statistics.mean(vals), 1) if vals else None),
            "mean_cv": (round(mcv, 4) if mcv is not None else None),
            "confidence": _confidence(len(vals), mcv),
            "predictable_supervisors": wd_predictable[wd],
            "total_supervisors": wd_total_sup[wd],
        })

    # month-phase + which grouping explains daily worker count better
    dates_sorted = sorted(daily_total)
    totals = [daily_total[d] for d in dates_sorted]
    phase_groups = {name: [] for name, _, _ in MONTH_PHASES}
    wd_groups: dict[int, list[int]] = {wd: [] for wd in range(7)}
    for d in dates_sorted:
        phase_groups[_phase_of(d)].append(daily_total[d])
        wd_groups[d.weekday()].append(daily_total[d])
    phases = [{"phase": name, **{k: _cell_stats(phase_groups[name])[k]
                                 for k in ("n", "min", "max", "mean", "median", "std", "cv")}}
              for name, _, _ in MONTH_PHASES]
    exp_wd = _explained_fraction(totals, list(wd_groups.values()))
    exp_ph = _explained_fraction(totals, list(phase_groups.values()))

    rated_sup = [s for s in by_sup if s["mean_cv"] is not None]
    rated_wd = [w for w in by_weekday if w["mean_cv"] is not None]
    overall = {
        "mean_daily_total_workers": (round(statistics.mean(totals), 1) if totals else None),
        "total_supervisors": len(supervisors),
        "distinct_days": len(dates_sorted),
        "most_predictable_supervisor": (min(rated_sup, key=lambda s: s["mean_cv"])["name"] if rated_sup else None),
        "least_predictable_supervisor": (max(rated_sup, key=lambda s: s["mean_cv"])["name"] if rated_sup else None),
        "most_predictable_weekday": (min(rated_wd, key=lambda w: w["mean_cv"])["weekday"] if rated_wd else None),
        "least_predictable_weekday": (max(rated_wd, key=lambda w: w["mean_cv"])["weekday"] if rated_wd else None),
    }

    return {
        "range": {"from": d_from.isoformat(), "to": d_to.isoformat(), "days": span},
        "capacity_per_worker_min": cap_min,
        "capacity_pct": round(_capacity_min(capacity_pct) / SHIFT_STD_MIN * 100.0, 1),
        "supervisors": supervisors,
        "cells": cells,
        "by_supervisor": by_sup,
        "by_weekday": by_weekday,
        "month_phase": {
            "phases": phases,
            "explained": {"weekday": exp_wd, "month_phase": exp_ph,
                          "winner": ("weekday" if (exp_wd or 0) >= (exp_ph or 0) else "month_phase")},
        },
        "overall": overall,
        "unit": "workers",
    }


@router.get("/api/production/trudoyomkost/worker-stats")
def trudoyomkost_worker_stats(
    date_from: str = Query(...),
    date_to: str = Query(...),
    manager_id: list[int] = Query(default=[]),
    shift: Optional[int] = Query(None),
    capacity_pct: float = Query(100.0, ge=1, le=100, description="Productive % of the 480-min shift one worker covers"),
    payload: dict = Depends(require_page(ANALYSIS_PAGE, PAGE)),
    db: Session = Depends(get_db),
):
    d_from, d_to = _parse_range(date_from, date_to)
    manager_id = factory_scope.cut_to_plant(db, payload, manager_id)
    return _worker_stats_payload(db, manager_id, d_from, d_to, shift, capacity_pct)


# --------------------------------------------------------------------------- #
# Workers-to-call forecast — per brigadir × weekday, for one chosen week.
#
# For each (brigadir, weekday) of the selected week we forecast how many workers
# to call via a moving average over the SAME weekday in the FORECAST_WEEKS
# immediately-preceding weeks (default 3). The band is mean ± σ of those samples
# and the confidence reuses _confidence's CV rule (so a 3-sample MA tops out at
# "medium"). When the shown week's day already has loaded plan data we also
# return the actual worker count, letting the client compare forecast vs actual.
# --------------------------------------------------------------------------- #
FORECAST_WEEKS = 3   # moving-average window: same weekday over the last N weeks


def _monday_of(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _forecast_payload(db, manager_ids, week_start, weeks=FORECAST_WEEKS,
                      shift=None, capacity_pct=100.0) -> dict:
    week_start = _monday_of(week_start)
    week_end = week_start + timedelta(days=6)
    cap_min = _capacity_min(capacity_pct)
    # Pull the same-weekday history from the `weeks` preceding weeks together with
    # the shown week's own actuals, in one query.
    hist_start = week_start - timedelta(days=7 * weeks)
    loaded = _load_plan_by_manager(db, manager_ids, shift, hist_start, week_end)

    week_dates = [week_start + timedelta(days=i) for i in range(7)]
    supervisors: list[dict] = []
    cells: list[dict] = []

    for mid, entry in sorted(loaded.items(), key=lambda kv: kv[1]["name"].lower()):
        name = entry["name"]
        days = entry["days"]               # {date: {"plan", "actual"}}
        supervisors.append({"id": mid, "name": name})
        for day in week_dates:
            wd = day.weekday()
            # same-weekday samples from the `weeks` preceding weeks (oldest→newest)
            samples = []
            for k in range(weeks, 0, -1):
                sd = day - timedelta(days=7 * k)
                v = days.get(sd)
                if v is not None:
                    samples.append({"date": sd.isoformat(),
                                    "workers": _workers_from_plan(v["plan"], cap_min)})
            st = _cell_stats([s["workers"] for s in samples])
            forecast = int(round(st["mean"])) if st["mean"] is not None else None
            av = days.get(day)
            actual = _workers_from_plan(av["plan"], cap_min) if av is not None else None
            cells.append({
                "manager_id": mid, "weekday": wd, "date": day.isoformat(),
                "forecast": forecast,
                "band_lo": st["band_lo"], "band_hi": st["band_hi"],
                "confidence": st["confidence"], "n": st["n"],
                "mean": st["mean"], "std": st["std"], "cv": st["cv"],
                "samples": samples, "actual": actual,
            })

    return {
        "week": {"start": week_start.isoformat(), "end": week_end.isoformat(),
                 "dates": [d.isoformat() for d in week_dates]},
        "weeks": weeks,
        "capacity_per_worker_min": cap_min,
        "supervisors": supervisors,
        "cells": cells,
        "unit": "workers",
    }


@router.get("/api/production/trudoyomkost/forecast")
def trudoyomkost_forecast(
    week_start: str = Query(..., description="Any date in the target week (ISO); snapped to Monday"),
    weeks: int = Query(FORECAST_WEEKS, ge=1, le=12, description="Moving-average window in weeks"),
    manager_id: list[int] = Query(default=[]),
    shift: Optional[int] = Query(None),
    capacity_pct: float = Query(100.0, ge=1, le=100, description="Productive % of the 480-min shift one worker covers"),
    payload: dict = Depends(require_page(ANALYSIS_PAGE, PAGE)),
    db: Session = Depends(get_db),
):
    manager_id = factory_scope.cut_to_plant(db, payload, manager_id)
    return _forecast_payload(db, manager_id, _parse_date(week_start), weeks, shift, capacity_pct)


# --------------------------------------------------------------------------- #
# Call modal — one row per brigadir with the forecast for a target date (default
# tomorrow, any date pickable per shift section), whether the supervisor profile
# is claimed (can receive a Telegram DM), and the latest notice already sent for
# that date (resend guard). Deliberately UNfiltered on the page's brigadir
# filters so nobody is silently left out of the call; the ``shift`` param only
# serves the modal's per-shift sections, which together still cover everyone.
# The forecast counts DO follow the page's "Smena unumi" (shift-efficiency)
# setting via capacity_pct, so the numbers sent to supervisors match what the
# forecast/stats tables show.
# --------------------------------------------------------------------------- #
def _tomorrow() -> date:
    return date.today() + timedelta(days=1)


def _call_rows(db: Session, target: date, capacity_pct: float,
               shift: Optional[int] = None) -> list[dict]:
    """One row per brigadir for `target`: the forecast count and its band, the
    confidence, the dated samples it was averaged over, whether the supervisor
    profile is claimed, and the latest notice already sent for that date.

    THE computation behind the call modal. The endpoint below and the automatic
    19:00 / 06:00 send (services/forecast_autocall) both read this one function,
    so a count DMed by the clock can never differ from the one the modal shows.
    """
    cap_min = _capacity_min(capacity_pct)
    hist_start = target - timedelta(days=7 * FORECAST_WEEKS)
    loaded = _load_plan_by_manager(db, [], shift, hist_start, target)

    mq = db.query(Manager).filter(Manager.archived.is_(False))
    if shift is not None:
        mq = mq.filter(Manager.shift == shift)
    service = _service_unit_ids(db)      # no production → no forecast to call on
    managers = [m for m in mq.all() if m.id not in service]
    ids = [m.id for m in managers]
    # claimed supervisor profiles → a Telegram DM can actually reach someone
    claimed = {
        r.role_id for r in db.query(TelegramUserRole).filter(
            TelegramUserRole.role == "supervisor",
            TelegramUserRole.role_id.in_(ids),
            TelegramUserRole.status == "approved",
        )
    }
    # latest notice per unit for the target date (ascending order → last wins)
    last_notice: dict[int, ForecastCallNotice] = {}
    # the «Tugmalar sinovi»'s test notices (2026-10-19) are nobody's resend guard
    from app.services.forecast_answer import TEST_SENDER
    for n in db.query(ForecastCallNotice).filter(
        ForecastCallNotice.for_date == target,
        ForecastCallNotice.manager_id.in_(ids),
        ForecastCallNotice.sent_by != TEST_SENDER,
    ).order_by(ForecastCallNotice.sent_at):
        last_notice[n.manager_id] = n
    sender_names = {}
    sender_ids = {n.sent_by for n in last_notice.values()}
    if sender_ids:
        sender_names = {
            u.telegram_id: (u.tg_name or u.full_name)
            for u in db.query(TelegramUser).filter(TelegramUser.telegram_id.in_(sender_ids))
        }

    rows = []
    for m in sorted(managers, key=lambda m: m.name.lower()):
        days = loaded.get(m.id, {}).get("days", {})
        # Dated samples, oldest→newest — the same shape _forecast_payload emits,
        # plus the trudoyomkost each worker count was derived from. They ride on
        # the row so a reader can be SHOWN what the mean was taken over (the bot
        # card draws exactly these points); nothing may re-derive them, or the
        # picture and the number stop being about the same three weeks.
        samples = []
        for k in range(FORECAST_WEEKS, 0, -1):
            sd = target - timedelta(days=7 * k)
            v = days.get(sd)
            if v is None:
                continue
            samples.append({"date": sd.isoformat(),
                            "workers": _workers_from_plan(v["plan"], cap_min),
                            "plan_min": round(float(v["plan"] or 0.0), 1)})
        st = _cell_stats([s["workers"] for s in samples])
        ln = last_notice.get(m.id)
        rows.append({
            "manager_id": m.id, "name": m.name, "shift": m.shift,
            "forecast": int(round(st["mean"])) if st["mean"] is not None else None,
            "band_lo": st["band_lo"], "band_hi": st["band_hi"],
            "confidence": st["confidence"], "n": st["n"],
            "mean": st["mean"], "samples": samples,
            "registered": m.id in claimed,
            "last_notice": {
                "workers": ln.workers,
                "sent_at": ln.sent_at.isoformat() if ln.sent_at else None,
                "by": sender_names.get(ln.sent_by),
                # the platform's own send carries a sentinel actor, so the modal
                # says «Avtomatik» instead of printing an unresolvable name
                "auto": ln.sent_by == forecast_autocall.AUTO_SENDER,
            } if ln else None,
        })
    return rows


@router.get("/api/production/trudoyomkost/call-tomorrow")
def trudoyomkost_call_tomorrow(
    capacity_pct: float = Query(100.0, ge=1, le=100, description="Productive % of the 480-min shift one worker covers"),
    for_date: Optional[str] = Query(None, description="ISO target date; defaults to tomorrow"),
    shift: Optional[int] = Query(None, ge=1, le=2, description="Limit rows to one shift (the modal fetches per-shift sections)"),
    payload: dict = Depends(require_page(ANALYSIS_PAGE, PAGE)),
    db: Session = Depends(get_db),
):
    if for_date:
        try:
            target = date.fromisoformat(for_date)
        except ValueError:
            raise HTTPException(400, "Bad for_date")
    else:
        target = _tomorrow()
    rows = _call_rows(db, target, capacity_pct, shift)
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:   # a top-manager pinned to one plant calls its units only
        rows = [r for r in rows if r.get("manager_id") in set(plant)]
    return {"date": target.isoformat(), "weeks": FORECAST_WEEKS, "rows": rows}


class CallNotifyItem(BaseModel):
    manager_id: int
    workers: int                   # recommended count (editable in the modal)
    max_workers: int | None = None # upper band (band_hi) shown as "Maksimum"
    date: str | None = None        # per-item target date (shift sections pick their own); falls back to request date


class CallNotifyRequest(BaseModel):
    date: str | None = None        # fallback target date for items without their own
    capacity_pct: float = 100.0    # page "Smena unumi" — shown in the DM as "Zagruzka foizi"
    items: list[CallNotifyItem]


def _send_call_notice(db: Session, mgr: Manager, target: date, eff: int,
                      workers: int, max_workers: int, actor: int,
                      row: dict | None = None) -> None:
    """Send ONE brigadir their call forecast for `target`, and record it.

    A bell row keyed to the supervisor PROFILE (seen by every account holding
    it) + a Telegram DM to EVERY holder of that profile, each in their own
    language; an unclaimed profile queues the bell row for whoever claims it
    later. The ForecastCallNotice row is the modal's resend guard — and what
    stops the automatic send from repeating a notice a person already sent by
    hand. `actor` is the sender's telegram id, or forecast_autocall.AUTO_SENDER
    when the clock sent it.

    `row` is this unit's ``_call_rows`` row for `target`. With it the DM
    carries the CARD (``forecast_rich.card``) — a Rich message whose figure is
    the same-weekday history the count was averaged over, degrading to the card
    as a photo and then to the classic text. Without it the DM is the classic
    text alone, which is what every notice was before the card existed. The
    card states `workers` / `max_workers`, the numbers this notice SENDS, so an
    edit made in the modal is what the brigadir reads on the picture as well.
    """
    # function-level import: staff.py is heavy and imports would be circular-prone
    from app.routers.staff import _notify_supervisor_all

    card_kw = {}
    if row is not None:
        from app.services import forecast_rich

        built: dict[str, tuple] = {}

        def _card(lang: str) -> tuple:
            # One render per LANGUAGE, shared by every holder who reads it — and
            # the body and the picture always come out of the SAME call, so a
            # body can never point at a figure that failed to render.
            if lang not in built:
                built[lang] = forecast_rich.card(
                    row, target, lang, eff, FORECAST_WEEKS,
                    count=workers, max_count=max_workers)
            return built[lang]

        card_kw = {"rich_fn": lambda lang: _card(lang)[0],
                   "photo_fn": lambda lang: _card(lang)[1]}

    _notify_supervisor_all(
        db, mgr.id,
        nkey="call_forecast",
        params={"name": mgr.name, "date": target, "eff": eff,
                "count": workers, "max": max_workers},
        subject=("forecast", str(target)[:10]),
        **card_kw,
    )
    db.add(ForecastCallNotice(manager_id=mgr.id, for_date=target,
                              workers=workers, sent_by=actor))


@router.post("/api/production/trudoyomkost/call-notify")
def trudoyomkost_call_notify(
    req: CallNotifyRequest,
    payload: dict = Depends(require_page(ANALYSIS_PAGE, PAGE)),
    db: Session = Depends(get_db),
):
    if not req.items:
        raise HTTPException(400, "No supervisors selected")
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None and any(i.manager_id not in set(plant) for i in req.items):
        raise HTTPException(403, "This unit is not in your plant")
    # each item's date comes from its shift section's picker (explicit, so no
    # midnight-rollover guard needed); any calendar date is allowed by design
    targets: dict[int, date] = {}
    for i, item in enumerate(req.items):
        raw = item.date or req.date
        if not raw:
            raise HTTPException(400, "Missing date")
        try:
            targets[i] = date.fromisoformat(raw)
        except ValueError:
            raise HTTPException(400, "Bad date")

    actor = int(payload["sub"])
    eff = int(round(req.capacity_pct))   # Zagruzka % the counts were computed at
    by_id = {m.id: m for m in db.query(Manager).filter(
        Manager.id.in_([i.manager_id for i in req.items]),
        Manager.archived.is_(False),
    )}
    sent = []
    called: list[str] = []      # «who was called for how many», for the register
    # Each unit's forecast row, so its DM carries the card: computed ONCE per
    # target date, at the capacity this request states — the modal's own
    # «Smena unumi», i.e. the very rows the modal drew its numbers from.
    rows_at: dict[date, dict[int, dict]] = {}

    def _row_for(day: date, manager_id: int) -> dict | None:
        if day not in rows_at:
            try:
                rows_at[day] = {r["manager_id"]: r for r in
                                _call_rows(db, day, req.capacity_pct)}
            except Exception:
                # no card, never no DM: the notice still goes out as text
                logger.exception("call-notify: forecast rows failed for %s", day)
                rows_at[day] = {}
        return rows_at[day].get(manager_id)

    for i, item in enumerate(req.items):
        mgr = by_id.get(item.manager_id)
        if mgr is None or item.workers < 0:
            continue
        target = targets[i]
        # Maksimum = the upper band; fall back to the recommended count when the
        # client didn't send one (older client / insufficient-data row).
        max_workers = item.max_workers if item.max_workers is not None else item.workers
        _send_call_notice(db, mgr, target, eff, item.workers, max_workers, actor,
                          row=_row_for(target, mgr.id))
        sent.append(mgr.id)
        called.append(f"{mgr.name}: {item.workers} ({target})")
    db.commit()
    action_log.enrich(
        target_kind="notification", target_id=f"call:{req.date or ''}",
        unit_id=sent[0] if len(sent) == 1 else None,
        unit_name=by_id[sent[0]].name if len(sent) == 1 else None,
        day=targets.get(0),
        details=[("sent", len(sent)), ("audience", "; ".join(called)),
                 ("workers", sum(i.workers for i in req.items
                                 if i.manager_id in sent)),
                 ("value", f"{eff}%")],
    )
    return {"sent": len(sent), "manager_ids": sent}


# --------------------------------------------------------------------------- #
# The same call, sent by the clock — shift 1 at 19:00, shift 2 at 06:00, each
# for its own NEXT shift-day. services/forecast_autocall owns the schedule, the
# audience and both date rules; these two endpoints only read and write the
# switch, so nothing about WHEN or TO WHOM is spelled twice.
# --------------------------------------------------------------------------- #
@router.get("/api/production/trudoyomkost/autocall")
def trudoyomkost_autocall(
    payload: dict = Depends(require_page(ANALYSIS_PAGE, PAGE)),
    db: Session = Depends(get_db),
):
    """What the clock will do next, and whether this viewer may change it.

    Readable by everyone who can open the page — a brigadir knowing the call
    goes out by itself at 19:00 is half the point — while the switch itself is
    admin-only (``can_edit``), because it governs a plant-wide send.
    """
    from app.scheduler import next_run

    cfg = forecast_autocall.settings(db)
    shifts = []
    for s in sorted(forecast_autocall.SEND_AT):
        nr = next_run(forecast_autocall.JOB_ID.format(s))
        shifts.append({
            "shift": s,
            "at": forecast_autocall.send_at(s),
            # the shift-day a send made right now would be about, so the page
            # states the rule with a real date instead of describing it
            "date": forecast_autocall.target_date(s).isoformat(),
            "next_run": nr.isoformat() if nr else None,
        })
    return {**cfg, "can_edit": page_admin(db, payload, "trudoyomkost"), "shifts": shifts}


class AutoCallBody(BaseModel):
    enabled: bool
    capacity_pct: float = 100.0


@router.put("/api/production/trudoyomkost/autocall")
def trudoyomkost_autocall_save(
    body: AutoCallBody,
    _: dict = Depends(require_page_admin("trudoyomkost")),
    db: Session = Depends(get_db),
):
    if not 1 <= body.capacity_pct <= 100:
        raise HTTPException(400, "capacity_pct must be between 1 and 100")
    before = forecast_autocall.settings(db)
    forecast_autocall.save(db, enabled=body.enabled, capacity_pct=body.capacity_pct)
    db.commit()
    action_log.enrich(
        target_kind="setting", target_id="forecast_autocall",
        target_name="forecast_autocall",
        changes=[(k, before[k], v) for k, v in (("enabled", body.enabled),
                                                ("capacity_pct", body.capacity_pct))
                 if before[k] != v],
    )
    return forecast_autocall.settings(db)
