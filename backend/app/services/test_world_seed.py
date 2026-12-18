"""The test world's mock data, written into `public` (docs/test-profiles.md).

The operator, 2026-12-18: one test brigadir and one test leader «filled with
mock data only to make teaching videos». They are ordinary rows on a hidden
plant (`factories.is_test`), kept apart by `app/test_world.py`; this module
writes them.

* :func:`ensure_core` — the plant, the brigadir's unit, four cells, four
  leaders (the FIRST is the signable test leader) and the data-only invented
  people. Created ONCE and then KEPT, ids and all: accounts and web logins are
  attached to them. Idempotent; it re-asserts the core's own fields.
* :func:`reset` — deletes every record tied to the test world BY ITS OWN IDS
  (`_purge` — never a broad delete) and writes the history again: every day
  from the 1st of last month to yesterday closed, today open, cut at the
  build moment. The page seeds are `test_world_seed_load` (people, attendance,
  загрузка), `test_world_seed_leaders` (checklists, appeals, exams) and
  `test_world_seed_records` (tasks, concerns, stops, changeovers, quality,
  containers).
* ``python -m app.services.test_world_seed rebuild`` — ensure_core + reset, one
  at a time (a Postgres advisory lock). The daily job (05:00 Tashkent) and the
  admin page's «Reset now» run it as a SUBPROCESS with ``SAFIA_TEST_WORLD=1``
  (:func:`spawn_rebuild`), so the build reads in mode ``test`` and nothing it
  computes lands in a real worker's memory.

Shared global rows are NEVER written here: no `live_verifix_reads`, no Verifix
login in `app_settings`, no quality sync stamp, no category owner. The one
`app_settings` key this module writes is its own, `test_world_last_build`.
"""
from __future__ import annotations

import importlib
import json
import logging
import os
import random
import subprocess
import sys
import time as _time
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app import test_world

log = logging.getLogger("app.test_world_seed")

# ── every invented name, in ONE place ────────────────────────────────────────
# Checked against every real person's name on production (the report door,
# 2026-12-18). Swapping one is a change here only; the next rebuild renames
# the rows (`ensure_core` re-asserts names).
BRIGADIR = "Egamberdiyeva Charos"
LEADERS = ("Qurbonov Elyor",            # the signable test leader (team 0)
           "Musayeva Dilfuza", "Toshpo'latov Behruz", "Xudoyberdiyeva Ozoda")
SHIFT_MANAGER = "Ibragimov Rustam"
CAUSE_OWNER = "Sattorov Anvar"          # not created: owners are global per category (idle_category_owners.category is unique)
LOGISTICS = "Yo'ldoshev Temur"
AXO = "Sharipova Laylo"
WORKERS = (
    "Normurodova Feruza", "Bekmurodov Islom", "Davronova Zilola", "Ergashboyev Sanjar",
    "Fozilova Muslima", "G'aniyev Jamshid", "Halimova Shaxzoda", "Inoyatov Diyor",
    "Jalilova Umida", "Hamroyev Ulug'bek", "Latipova Hilola", "Mamatqulov Asror",
    "Nazirova Mohinur", "Ochilov Firdavs", "Po'latova Marjona", "Qahhorov Sherali",
    "Rustamova Iroda", "Shodmonov Abror", "Tolibova Dinara", "Umarov Nurbek",
    "Valiyeva Sabina", "Xasanov Mirjalol", "Yoqubova Komila", "Zokirov Bahrom",
)
PLANT = {"code": test_world.PLANT_CODE, "name_uz": "Bo'ston zavodi",
         "name_uz_cyrl": "Бўстон заводи", "name_ru": "Завод Бустон",
         "name_en": "Boston plant", "sort_order": 999}

SEED = 20261218
LOCK_KEY = 8_140_573_112_018_121          # the build's advisory lock (distinct from every other key)
SETTING_KEY = "test_world_last_build"     # this module's own app_settings key
JOB_ID = "test-world-rebuild"
BACKEND_DIR = Path(__file__).resolve().parents[2]
LOG_DIR = BACKEND_DIR / "logs" / "test_world"

# (cell number, workshop, job, [(product, seconds per piece)]) — the cell's code
# is CELL_PREFIX + number («T401»), its work centre «A» + code («AT401»).
TEAMS = (
    ("401", "Торты", "Кондитер", (
        ("Наполеон торт 1,2 кг", 95), ("Медовик торт 1 кг", 88),
        ("Чизкейк классический", 70), ("Торт Птичье молоко", 110),
        ("Торт Красный бархат", 120), ("Рулет бисквитный шоколадный", 45))),
    ("402", "Пирожные", "Кондитер", (
        ("Эклер ванильный", 18), ("Пирожное Картошка", 12),
        ("Корзиночка с кремом", 22), ("Тирамису в стакане", 25),
        ("Макарон ассорти", 15), ("Пирожное Муравейник", 20))),
    ("403", "Выпечка", "Кондитер", (
        ("Круассан с шоколадом", 14), ("Самса слоёная с мясом", 16),
        ("Булочка с корицей", 11), ("Пирожок с картошкой", 9),
        ("Хачапури по-аджарски", 30), ("Слойка с вишней", 13))),
    ("404", "Комплектация", "Фасовщик", (
        ("Набор пирожных 6 шт", 25), ("Коробка круассанов 4 шт", 10),
        ("Сэндвич с курицей", 35), ("Салат Цезарь 250 г", 40),
        ("Нарезка тортов порционная", 20), ("Подарочный набор макарон", 30))),
)
STOREKEEPER_JOB = "Заготовитель продуктов и сырья"
PROFILE_ROLE = "guest"        # the logistics and AXO stand-ins: data-only profiles


def past_days(today: date) -> list[date]:
    """The closed days: the 1st of LAST month up to yesterday (30–61 days), so
    the month a page opens on is full from its first column (the operator saw
    a 14-day world leave /zagruzka's month half empty, 2026-11-30)."""
    start = (today.replace(day=1) - timedelta(days=1)).replace(day=1)
    return [start + timedelta(days=i) for i in range((today - start).days)]


# ── the world handed to the page seeds ───────────────────────────────────────

@dataclass
class Worker:
    eid: str          # «TW-001» — never numeric: no Verifix id is ever one
    name: str
    job: str
    cell: str         # the cell code
    wc: str           # the team's work centre


@dataclass
class Team:
    code: str
    wc: str
    workshop: str
    cell: object
    leader: object
    products: list = field(default_factory=list)
    workers: list = field(default_factory=list)


@dataclass
class World:
    today: date                         # the brigadir's shift-day now (open)
    days: list                          # the closed days before it, oldest first
    rnd: random.Random
    plant: object
    unit: object
    shift_manager: object
    logistics: object
    axo: object
    teams: list = field(default_factory=list)

    @property
    def brigadir_key(self) -> str:
        return f"supervisor:{self.unit.id}"

    @property
    def leaders(self) -> list:
        return [t.leader for t in self.teams]

    @property
    def cells(self) -> list:
        return [t.cell for t in self.teams]

    @property
    def workers(self) -> list:
        return [w for t in self.teams for w in t.workers]


def _code(num: str) -> str:
    return f"{test_world.CELL_PREFIX}{num}"


def _wc(num: str) -> str:
    return f"A{_code(num)}"


def _workers() -> list[list[Worker]]:
    """Six invented workers per team, ids TW-001…TW-024."""
    out, seq = [], 0
    for i, (num, _ws, job, _lines) in enumerate(TEAMS):
        team = []
        for k in range(6):
            seq += 1
            team.append(Worker(eid=f"{test_world.EMPLOYEE_PREFIX}{seq:03d}", name=WORKERS[seq - 1],
                               job=STOREKEEPER_JOB if k == 5 else job, cell=_code(num), wc=_wc(num)))
        out.append(team)
    return out


# ── A. the core: created once, then kept ─────────────────────────────────────

def _plant(db: Session):
    from app.models import Factory
    return (db.query(Factory).filter(Factory.is_test.is_(True), Factory.code == PLANT["code"])
            .order_by(Factory.id).first())


def ensure_core(db: Session) -> dict:
    """Create the test plant's core rows once; afterwards re-assert their own
    fields (names, links, flags) and keep every id. Commits. Returns
    {plant_id, unit_id, cell_ids, leader_ids, …}."""
    from app.models import Cell, Factory, Manager, RoleProfile
    with test_world.using(test_world.ALL):
        plant = _plant(db)
        if plant is None:
            plant = Factory(is_test=True, archived=False, **PLANT)
            db.add(plant)
            db.flush()
        else:
            for k, v in PLANT.items():
                setattr(plant, k, v)
            plant.is_test, plant.archived = True, False

        unit = db.get(Manager, test_world.UNIT_ID_FROM)
        if unit is not None and unit.factory_id != plant.id:
            # The id is the test world's by definition (past any Verifix id);
            # a row there on another plant is somebody's mistake, never ours.
            raise RuntimeError(f"managers.id {test_world.UNIT_ID_FROM} exists on plant "
                               f"{unit.factory_id}, not the test plant — refusing")
        if unit is None:
            unit = Manager(id=test_world.UNIT_ID_FROM)
            db.add(unit)
        unit.name, unit.shift, unit.archived = BRIGADIR, 1, False
        unit.factory_id, unit.zagruzka_on, unit.supervisor_kind = plant.id, True, "supervisor"
        db.flush()

        def profile(role: str, name: str, **kw):
            """One data-only profile of the test plant, found by role + its
            place (never by name alone: a renamed constant must rename it)."""
            q = db.query(RoleProfile).filter(RoleProfile.role == role,
                                             RoleProfile.factory_id == plant.id)
            for k, v in kw.items():
                q = q.filter(getattr(RoleProfile, k) == v)
            p = q.order_by(RoleProfile.id).first()
            if p is None:
                p = RoleProfile(role=role, name=name, factory_id=plant.id, **kw)
                db.add(p)
            p.name = name
            return p

        sm = profile("shift-manager", SHIFT_MANAGER, shift=1)
        # Logistics and AXO: data-only stand-ins the container requests name
        # (their key ties a request to the test world). Told apart by slot.
        lg = profile(PROFILE_ROLE, LOGISTICS, shift=1, manager_id=None)
        ax = profile(PROFILE_ROLE, AXO, shift=2, manager_id=None)
        db.flush()

        leaders = (db.query(RoleProfile).filter(RoleProfile.role == "leader",
                                                RoleProfile.manager_id == unit.id)
                   .order_by(RoleProfile.id).all())
        while len(leaders) < len(TEAMS):
            p = RoleProfile(role="leader", name=LEADERS[len(leaders)], manager_id=unit.id,
                            factory_id=plant.id, shift=1)
            db.add(p)
            db.flush()
            leaders.append(p)
        cells = []
        for i, ((num, workshop, _job, _lines), lead) in enumerate(zip(TEAMS, leaders)):
            lead.name, lead.factory_id, lead.shift, lead.leader_kind = LEADERS[i], plant.id, 1, "leader"
            if hasattr(lead, "ended_on"):
                lead.ended_on = None
            cell = db.query(Cell).filter(Cell.verifix_code == _code(num)).first()
            if cell is not None and cell.manager_id != unit.id:
                # A «T…» code is never Verifix's; a row holding one off the test
                # unit is not ours to take.
                raise RuntimeError(f"cell {_code(num)} is on unit {cell.manager_id} — refusing")
            if cell is None:
                cell = Cell(verifix_code=_code(num))
                db.add(cell)
            cell.sap_code, cell.name_workshop_ru = _wc(num), f"{_code(num)} {workshop}"
            cell.manager_id, cell.leader_id, cell.owner_id = unit.id, lead.id, lead.id
            cell.in_load, cell.kpi = True, True
            if hasattr(cell, "archived"):
                cell.archived = False
            cells.append(cell)
        db.flush()
        if not db.query(_pp_product()).filter_by(manager_id=unit.id).first():
            _catalogue(db, unit.id)
        out = {"plant_id": plant.id, "unit_id": unit.id, "cell_ids": [c.id for c in cells],
               "leader_ids": [p.id for p in leaders[:len(TEAMS)]], "signable_leader_id": leaders[0].id,
               "shift_manager_id": sm.id, "logistics_id": lg.id, "axo_id": ax.id}
        db.commit()
    test_world.invalidate()
    return out


def _pp_product():
    from app.models import PPProduct
    return PPProduct


def _catalogue(db: Session, unit_id: int) -> None:
    """Six code-less lines per team (seconds per piece) and the team's work
    centre — written fresh on every reset, so a video's catalogue edits go."""
    from app.models import PPProduct, PPWorkCenter
    for i, (num, _ws, _job, lines) in enumerate(TEAMS):
        db.add_all(PPProduct(manager_id=unit_id, sap_code="", name=name, work_center=_wc(num),
                             labor_time=sec, sort_order=i * 10 + k, active=True, auto_fill=True)
                   for k, (name, sec) in enumerate(lines))
        db.add(PPWorkCenter(manager_id=unit_id, code=_wc(num), shtatka=6, sort_order=i))
    db.flush()


def _world(db: Session, today: date) -> World:
    from app.models import Cell, Factory, Manager, PPProduct, RoleProfile
    with test_world.using(test_world.ALL):
        plant = _plant(db)
        unit = db.get(Manager, test_world.UNIT_ID_FROM)
        role = lambda r, **kw: (db.query(RoleProfile).filter_by(role=r, factory_id=plant.id, **kw)  # noqa: E731
                                .order_by(RoleProfile.id).first())
        leaders = (db.query(RoleProfile).filter(RoleProfile.role == "leader",
                                                RoleProfile.manager_id == unit.id)
                   .order_by(RoleProfile.id).all())
        products = db.query(PPProduct).filter(PPProduct.manager_id == unit.id).all()
        world = World(today=today, days=past_days(today), rnd=random.Random(SEED), plant=plant,
                      unit=unit, shift_manager=role("shift-manager", shift=1),
                      logistics=role(PROFILE_ROLE, shift=1), axo=role(PROFILE_ROLE, shift=2))
        for (num, workshop, _job, _l), lead, workers in zip(TEAMS, leaders, _workers()):
            cell = db.query(Cell).filter(Cell.verifix_code == _code(num)).one()
            mine = sorted((p for p in products if p.work_center == _wc(num)), key=lambda p: p.sort_order)
            world.teams.append(Team(code=_code(num), wc=_wc(num), workshop=workshop, cell=cell,
                                    leader=lead, products=mine, workers=workers))
    return world


# ── B. the reset: delete by the test world's own ids, then seed ──────────────

# Tables never emptied by a reset: the core itself, and what an account or a
# login hangs on (a test profile's sign-in, photo, grants, devices), plus the
# audit logs (who did what stays told) and the category owners (global).
KEEP = frozenset({
    "factories", "managers", "cells", "role_profiles",
    "web_credentials", "telegram_user_roles", "profile_photos", "api_tokens", "api_access",
    "profile_permissions", "profile_capabilities", "special_role_members",
    "signin_known_devices", "signin_requests", "notification_prefs", "ui_prefs",
    "action_logs", "capability_audit", "user_activity",
    "idle_category_owners",
})
# Children tied by an id column with no foreign key: (table, column, parent).
_VIRTUAL_FK = (
    ("concern_escalations", "concern_id", "leader_concerns"),
    ("leader_concern_comments", "concern_id", "leader_concerns"),
    ("leader_task_comments", "task_id", "leader_tasks"),
    ("idle_category_solutions", "event_id", "cell_ojidaniya_intervals"),
)
# The appeal chat's tables point at a dispute or a late proof by (thread, id).
_APPEAL_TABLES = ("leader_appeal_messages", "leader_appeal_members", "leader_appeal_reads")
_APPEAL_THREADS = (("dispute", "leader_ai_disputes"), ("late", "leader_late_proofs"))

_INT_KINDS = ("unit", "plant", "cell", "profile")


def _own_parts(table: str, the: test_world.Ids, params: dict) -> list[str]:
    """«this row is the test world's» by the table's own link columns —
    bound arrays of the test ids, or the TW- worker prefix."""
    parts = []
    for col, kind in test_world.links().get(table, ()):
        if kind == "emp":
            parts.append(f'"{col}" LIKE :emp_like')
            params["emp_like"] = test_world.EMPLOYEE_PREFIX + "%"
            continue
        vals = list(the.of(kind))
        if not vals:
            continue
        name = f"ids_{kind}"
        params[name] = [int(v) for v in vals] if kind in _INT_KINDS else [str(v) for v in vals]
        parts.append(f'"{col}" = ANY(:{name})')
    return parts


def _purge(db: Session, the: test_world.Ids) -> dict:
    """Delete every record row tied to the test world, children first.

    Which rows: a table's own link columns (`test_world.links()`) matched
    against the test world's ids, PLUS the rows whose parent (a foreign key, or
    one of `_VIRTUAL_FK` / the appeal threads) was selected. Every parent's
    selected keys are READ into Python first, so a child's condition is a
    plain list of ids, never a broad predicate. Returns {table: rows}."""
    from app.database import Base
    import app.models  # noqa: F401
    if not the or test_world.UNIT_ID_FROM not in the.units:
        raise RuntimeError("no test plant — nothing to purge")
    tables = {t.name: t for t in Base.metadata.sorted_tables}
    links = test_world.links()

    # Edges child → parent among the candidate tables.
    edges: dict[str, set] = {}
    fk_cols: dict[str, list] = {}         # child → [(col, parent, parent col)]
    for t in tables.values():
        for c in t.columns:
            for f in c.foreign_keys:
                p = f.column.table.name
                if p != t.name:
                    fk_cols.setdefault(t.name, []).append((c.name, p, f.column.name))
    for child, col, parent in _VIRTUAL_FK:
        fk_cols.setdefault(child, []).append((col, parent, "id"))
    for at in _APPEAL_TABLES:
        for _thread, parent in _APPEAL_THREADS:
            fk_cols.setdefault(at, []).append((None, parent, "id"))

    chosen = {t for t in links if t not in KEEP and t in tables}
    chosen.add("container_requests")      # tied through its parts and its people's keys (below)
    grew = True
    while grew:                           # every descendant of a chosen table
        grew = False
        for child, refs in fk_cols.items():
            if child in chosen or child in KEEP or child not in tables:
                continue
            if any(p in chosen for _c, p, _pc in refs):
                chosen.add(child)
                grew = True
    for t in chosen:
        edges[t] = {p for _c, p, _pc in fk_cols.get(t, ()) if p in chosen}

    from graphlib import CycleError, TopologicalSorter
    try:
        order = list(TopologicalSorter(edges).static_order())       # parents first
    except CycleError:
        order = [t.name for t in Base.metadata.sorted_tables if t.name in chosen]

    params: dict = {}
    own = {t: _own_parts(t, the, params) for t in chosen}
    picked: dict[tuple, list] = {}         # (table, column) → the selected rows' values
    conds: dict[str, tuple[str, dict]] = {}
    needed = {(p, pc) for t in chosen for _c, p, pc in fk_cols.get(t, ()) if p in chosen}

    for t in order:
        parts, local = list(own[t]), dict(params)
        for col, parent, pcol in fk_cols.get(t, ()):
            if parent not in chosen or col is None:
                continue
            vals = picked.get((parent, pcol)) or []
            if vals:
                k = f"p_{len(local)}"
                local[k] = vals
                parts.append(f'"{col}" = ANY(:{k})')
        if t in _APPEAL_TABLES:
            for thread, parent in _APPEAL_THREADS:
                vals = picked.get((parent, "id")) or []
                if vals:
                    k = f"p_{len(local)}"
                    local[k] = vals
                    parts.append(f"(thread = '{thread}' AND thread_id = ANY(:{k}))")
        if t == "container_requests":
            # A request addressed to or written by a test profile, or one whose
            # every part is the test unit's — its ids READ now, before any part
            # is deleted.
            q = {"units": [int(u) for u in the.units], "keys": [str(k) for k in the.keys] or ["-"]}
            ids = [r[0] for r in db.execute(text(
                "SELECT r.id FROM container_requests r WHERE r.logistics_key = ANY(:keys)"
                " OR r.created_key = ANY(:keys)"
                " OR (EXISTS (SELECT 1 FROM container_request_parts p WHERE p.request_id = r.id"
                "             AND p.manager_id = ANY(:units))"
                "     AND NOT EXISTS (SELECT 1 FROM container_request_parts p WHERE p.request_id = r.id"
                "             AND p.manager_id <> ALL(:units)))"), q)]
            if ids:
                k = f"p_{len(local)}"
                local[k] = ids
                parts.append(f"id = ANY(:{k})")
        if not parts:
            continue
        where = " OR ".join(f"({p})" for p in parts)
        conds[t] = (where, local)
        for (pt, pc) in needed:
            if pt == t:
                picked[(t, pc)] = [r[0] for r in db.execute(
                    text(f'SELECT DISTINCT "{pc}" FROM "{t}" WHERE {where}'), local) if r[0] is not None]

    counts = {}
    for t in reversed(order):              # children first
        if t not in conds:
            continue
        where, local = conds[t]
        n = db.execute(text(f'DELETE FROM "{t}" WHERE {where}'), local).rowcount
        if n:
            counts[t] = n
    db.flush()
    return counts


def _restore_core(db: Session, world: World) -> None:
    """What a reset puts back on the kept rows: each leader owes from the
    first seeded day."""
    for lead in world.leaders:
        lead.owes_from = world.days[0]
    db.flush()


PAGE_SEEDS = ("test_world_seed_load", "test_world_seed_leaders", "test_world_seed_records")


def reset(db: Session, today: Optional[date] = None) -> dict:
    """Erase every record of the test world and write its history again.
    Run in mode ``test`` (the rebuild subprocess) or ``all``. Commits."""
    if test_world.mode() == test_world.REAL:
        raise RuntimeError("the test world is reset in mode test or all, never real")
    the = test_world.ids(force=True)
    if not the:
        raise RuntimeError("no test plant — ensure_core first")
    with test_world.using(test_world.ALL):
        deleted = _purge(db, the)
        _catalogue(db, test_world.UNIT_ID_FROM)
        db.commit()
    if today is None:
        from app.services.verifix_live import shift_day
        today = shift_day(db, 1)
    world = _world(db, today)
    _restore_core(db, world)
    db.commit()
    summary = {"unit_id": world.unit.id, "plant_id": world.plant.id, "today": today.isoformat(),
               "deleted_rows": sum(deleted.values())}
    with test_world.using(test_world.TEST):
        for name in PAGE_SEEDS:
            mod = importlib.import_module(f"app.services.{name}")
            summary[name] = mod.seed(db, world) or {}
            db.commit()
    _store_status(db, summary)
    return summary


# ── C. entry points ──────────────────────────────────────────────────────────

def _store_status(db: Session, summary: dict) -> None:
    from app.models import AppSetting
    from app.services.verifix_live import now_local
    val = json.dumps({"built_at": now_local().isoformat(timespec="seconds"),
                      "today": summary.get("today"), "summary": summary},
                     ensure_ascii=False, default=str)
    db.merge(AppSetting(key=SETTING_KEY, value=val))
    db.commit()


def status(db: Session) -> dict:
    """{exists, built_at, today, summary} for the admin page."""
    with test_world.using(test_world.ALL):
        exists = _plant(db) is not None
        from app.models import AppSetting
        row = db.get(AppSetting, SETTING_KEY)
    last = {}
    if row is not None:
        try:
            last = json.loads(row.value) or {}
        except ValueError:
            last = {}
    return {"exists": exists, "built_at": last.get("built_at"), "today": last.get("today"),
            "summary": last.get("summary"), "running": rebuild_running()}


def rebuild() -> dict:
    """ensure_core + reset, one at a time (an advisory lock held on its own
    connection for the whole build). Never run in a real worker."""
    from app.database import SessionLocal, engine
    if not test_world.PROCESS:
        raise RuntimeError("the test world is rebuilt only in a SAFIA_TEST_WORLD=1 process")
    with engine.connect() as lock:
        if not lock.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": LOCK_KEY}).scalar():
            return {"ok": False, "error": "busy"}
        try:
            t0 = _time.monotonic()
            db = SessionLocal()
            try:
                core = ensure_core(db)
                out = reset(db)
            finally:
                db.close()
            return {"ok": True, "seconds": round(_time.monotonic() - t0, 1), **core, **out}
        finally:
            lock.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": LOCK_KEY})
            lock.commit()


_proc: Optional[subprocess.Popen] = None


def rebuild_running() -> bool:
    """Is a rebuild running — this process's child, or one anywhere holding
    the build's lock?"""
    if _proc is not None and _proc.poll() is None:
        return True
    try:
        from app.database import engine
        with engine.connect() as c:
            got = c.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": LOCK_KEY}).scalar()
            if got:
                c.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": LOCK_KEY})
            c.commit()
            return not got
    except Exception:  # noqa: BLE001
        return False


def spawn_rebuild() -> bool:
    """Start the rebuild subprocess, detached (env SAFIA_TEST_WORLD=1, cwd
    backend/, this interpreter), logging to logs/test_world/rebuild.log.
    False when no test plant exists or a rebuild is already running."""
    global _proc
    if not test_world.ids(force=True):
        return False
    if rebuild_running():
        return False
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "SAFIA_TEST_WORLD": "1"}
    with open(LOG_DIR / "rebuild.log", "ab") as out:
        _proc = subprocess.Popen(
            [sys.executable, "-m", "app.services.test_world_seed", "rebuild"],
            cwd=str(BACKEND_DIR), env=env, stdout=out, stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL, start_new_session=True)
    log.info("TEST-WORLD rebuild started | pid=%s", _proc.pid)
    return True


def _daily() -> None:
    try:
        spawn_rebuild()
    except Exception:  # noqa: BLE001
        log.exception("TEST-WORLD daily rebuild could not start")


def register_jobs() -> None:
    """The daily rebuild at 05:00 Tashkent (a no-op while no test plant)."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler
        get_scheduler().add_job(_daily, trigger=CronTrigger(hour=5, minute=0, timezone=SCHEDULER_TZ),
                                id=JOB_ID, replace_existing=True)
        log.info("test world: daily rebuild registered (05:00)")
    except Exception:  # noqa: BLE001
        log.exception("test world: could not register the daily rebuild")


def ensure() -> None:
    """Boot step (`later`). No test plant → nothing at all. Otherwise, when
    the last build is from an earlier day and today's 05:00 has passed (the
    server was down at 05:00), rebuild once."""
    try:
        if not test_world.ids(force=True):
            return
        from app.database import SessionLocal
        from app.services.verifix_live import now_local, shift_day
        db = SessionLocal()
        try:
            st = status(db)
            day = shift_day(db, 1)
        finally:
            db.close()
        if now_local().hour >= 5 and (st.get("today") or "") < day.isoformat():
            spawn_rebuild()
    except Exception:  # noqa: BLE001
        log.exception("test world: boot check failed")


def _main(argv: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    if argv[1:2] != ["rebuild"]:
        print("usage: python -m app.services.test_world_seed rebuild", file=sys.stderr)
        return 2
    try:
        out = rebuild()
    except Exception as exc:  # noqa: BLE001
        log.exception("TEST-WORLD rebuild failed")
        print(json.dumps({"ok": False, "error": str(exc)[:500]}))
        return 1
    short = {k: v for k, v in out.items() if not isinstance(v, dict)}
    log.info("TEST-WORLD rebuilt | %s", json.dumps(short, default=str))
    print(json.dumps(out, default=str, ensure_ascii=False))
    return 0 if out.get("ok") else 1


if __name__ == "__main__":
    sys.exit(_main(sys.argv))
