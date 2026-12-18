"""The test world — one hidden plant for tutorial videos (docs/test-profiles.md).

The operator, 2026-12-18: «one test leader and test brigadir profiles filled
with mock data only to make teaching videos … the same as standard profiles …
their data won't get mixed up with real data. They won't show on any
statistics.»

The test brigadir and leader are ORDINARY rows of `public` — a unit, cells and
leader profiles on a plant whose ``factories.is_test`` is true — signed into by
the ordinary sign-ins. What keeps them apart is not a schema but WHO ASKS:

* every request and job of a real process reads in mode ``real``: the
  ORM listener below adds, to every SELECT / UPDATE / DELETE, a criterion
  hiding each row tied to the test plant (its unit, cells, people, their
  profile keys, cell codes and names). Nothing changes while no test plant
  exists — :func:`ids` is empty and no criterion is added;
* a request whose token belongs to a test profile is forwarded whole to a
  process of its own (``app/test_world_proc.py``, env ``SAFIA_TEST_WORLD=1``)
  whose mode is ``test``: the same listener there shows ONLY the test plant's
  rows of every linked table. Its caches, threads and in-process state are its
  own, so nothing it computes is ever read by a real request;
* ``all`` (no criterion) is for the sign-in paths that must see a test
  profile in an account's switcher, the «Test profillar» admin page and the
  rebuild — each opts in explicitly with :func:`using`.

Raw SQL (``text()``) is not seen by the listener: every raw reader of a linked
table calls :func:`sql_hide` (tests/test_test_world.py is the gate).
"""
from __future__ import annotations

import logging
import os
import threading
import time
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass

from sqlalchemy import Integer, event, or_, text
from sqlalchemy.orm import Session, with_loader_criteria

log = logging.getLogger("app.test_world")

REAL, TEST, ALL = "real", "test", "all"
PROCESS = os.environ.get("SAFIA_TEST_WORLD") == "1"
_DEFAULT = TEST if PROCESS else REAL
_mode: ContextVar[str | None] = ContextVar("test_world_mode", default=None)

# Hand-assigned ids and keys of the test world (the plant, cells and people
# draw their ids from the shared sequences, so they never repeat a real one).
UNIT_ID_FROM = 9_000_001          # past any Verifix id (real units stay < 100,000)
EMPLOYEE_PREFIX = "TW-"           # a test worker's id — never numeric, never Verifix's
CELL_PREFIX = "T"                 # a test cell's code («T401») — never a Verifix code
PLANT_CODE = "Test"


def mode() -> str:
    """The world this code runs in: ``real`` · ``test`` · ``all``."""
    return _mode.get() or _DEFAULT


@contextmanager
def using(m: str):
    """Run a block in world ``m`` (a thread started inside inherits nothing —
    pass the mode on, or it reads its process's default)."""
    tok = _mode.set(m)
    try:
        yield
    finally:
        _mode.reset(tok)


def set_mode(m: str | None):
    return _mode.set(m)


def reset_mode(tok) -> None:
    _mode.reset(tok)


# ── the test world's ids ─────────────────────────────────────────────────────

@dataclass(frozen=True)
class Ids:
    plants: tuple = ()
    units: tuple = ()
    cells: tuple = ()
    codes: tuple = ()
    profiles: tuple = ()
    keys: tuple = ()
    names: tuple = ()
    tids: tuple = ()          # Telegram accounts holding a test profile

    def __bool__(self) -> bool:
        return bool(self.plants)

    def of(self, kind: str) -> tuple:
        return {
            "plant": self.plants, "unit": self.units, "cell": self.cells,
            "code": self.codes, "profile": self.profiles, "key": self.keys,
            "name": self.names, "unit_str": tuple(str(u) for u in self.units),
        }[kind]


EMPTY = Ids()
_TTL_S = 60.0
_cache: tuple[float, Ids] | None = None
_cache_lock = threading.Lock()


def invalidate() -> None:
    global _cache
    with _cache_lock:
        _cache = None


def _load() -> Ids:
    from app.database import engine
    with engine.connect() as c:
        if c.dialect.name != "postgresql":
            return EMPTY
        has = c.execute(text(
            "SELECT 1 FROM information_schema.columns WHERE table_name = 'factories'"
            " AND column_name = 'is_test' AND table_schema = current_schema()")).first()
        if not has:
            return EMPTY
        plants = [r[0] for r in c.execute(text("SELECT id FROM factories WHERE is_test"))]
        if not plants:
            return EMPTY
        units = c.execute(text("SELECT id, name FROM managers WHERE factory_id = ANY(:p)"),
                          {"p": plants}).all()
        uids = [u[0] for u in units]
        cells = c.execute(text("SELECT id, verifix_code FROM cells WHERE manager_id = ANY(:u)"),
                          {"u": uids or [-1]}).all()
        profs = c.execute(text(
            "SELECT id, role, name FROM role_profiles WHERE factory_id = ANY(:p)"
            " OR manager_id = ANY(:u)"), {"p": plants, "u": uids or [-1]}).all()
        pids = [p[0] for p in profs]
        tids = [r[0] for r in c.execute(text(
            "SELECT DISTINCT telegram_id FROM telegram_user_roles WHERE"
            " (role IN ('supervisor', 'leader') AND role_id = ANY(:u))"
            " OR profile_key = ANY(:k)"),
            {"u": uids or [-1], "k": [f"supervisor:{u}" for u in uids] + [f"{p[1]}:{p[0]}" for p in profs] or ["-"]})]
    keys = [f"supervisor:{u}" for u in uids] + [f"{p[1]}:{p[0]}" for p in profs]
    names = [u[1] for u in units] + [p[2] for p in profs]
    return Ids(plants=tuple(plants), units=tuple(uids), cells=tuple(c[0] for c in cells),
               codes=tuple(c[1] for c in cells), profiles=tuple(pids), keys=tuple(keys),
               names=tuple(n for n in names if n), tids=tuple(t for t in tids if t))


def ids(force: bool = False) -> Ids:
    """The test world's ids, read at most once a minute (a rebuild keeps the
    plant, unit, cells and profiles, so they change only when an admin adds
    one). EMPTY when there is no test plant — or when it cannot be read: a
    failure must never stop a real request."""
    global _cache
    now = time.monotonic()
    c = _cache
    if not force and c is not None and now - c[0] < _TTL_S:
        return c[1]
    with _cache_lock:
        c = _cache
        if not force and c is not None and now - c[0] < _TTL_S:
            return c[1]
        try:
            val = _load()
        except Exception:  # noqa: BLE001
            log.warning("test world ids could not be read", exc_info=True)
            val = c[1] if c is not None else EMPTY
        _cache = (time.monotonic(), val)
        return val


def is_test_unit(unit_id) -> bool:
    try:
        return int(unit_id) in ids().units
    except (TypeError, ValueError):
        return False


def is_test_payload(payload: dict | None) -> bool:
    """Is this token a test profile's? Leaders and brigadirs carry their unit
    in ``role_id``; the test world has no other signable role."""
    p = payload or {}
    return p.get("role") in ("supervisor", "leader") and is_test_unit(p.get("role_id"))


# ── which columns tie a row to the test world ────────────────────────────────
# kind → what the column holds: plant / unit / unit_str (a unit id as text) /
# cell / code (a cell's verifix code) / profile (role_profiles.id) / key (a
# profile key «leader:12») / name (a person's name) / emp (a worker id).

_BY_NAME = {
    "manager_id": "unit", "supervisor_manager_id": "unit", "brigadir_manager_id": "unit",
    "prev_manager_id": "unit", "from_manager_id": "unit", "to_manager_id": "unit",
    "from_unit": "unit", "to_unit": "unit",
    "factory_id": "plant",
    "leader_id": "profile", "leader_profile_id": "profile", "owner_profile_id": "profile",
    "top_manager_profile_id": "profile", "shift_manager_profile_id": "profile",
    "owner_id": "profile",
    "cell_code": "code", "from_cell": "code", "to_cell": "code",
    "profile_key": "key", "recipient_profile": "key", "owner_key": "key",
    "author_profile": "key", "requested_by_profile": "key", "invited_by_profile": "key",
    "created_by_profile": "key", "entered_by_profile": "key", "decided_by_profile": "key",
    "leader_key": "key",
    "employee_id": "emp",
}
# Columns whose name says nothing a rule above can read.
_EXPLICIT = {
    ("factories", "id"): "plant",
    ("managers", "id"): "unit",
    ("cells", "id"): "cell",
    ("role_profiles", "id"): "profile",
    ("notification_prefs", "profile"): "key",
    ("quality_complaints", "brigadir"): "name",
    ("quality_complaints", "manager"): "name",
    ("quality_complaints", "fault_code"): "code",
    ("leader_checklists", "supervisor"): "name",
    ("leader_checklists", "leader"): "name",
    ("leader_task_overrides", "leader"): "name",
    ("setup_times", "supervisor"): "name",
    ("container_shares", "leader"): "name",
    ("attendance_batch_rows", "verifix_code"): "code",
    ("container_requests", "logistics_key"): "key",
    ("container_requests", "created_key"): "key",
}
# Columns a rule would catch but that hold something else.
_SKIP = {
    ("telegram_users", "role_id"), ("telegram_user_roles", "role_id"),
    ("arc_legacy_requests", "cell_id"),
}
# Tables read ONLY through `all`-mode paths or holding global facts.
_SKIP_TABLES: set[str] = set()


def _kind(table, col) -> str | None:
    key = (table.name, col.name)
    if key in _SKIP or table.name in _SKIP_TABLES:
        return None
    if key in _EXPLICIT:
        return _EXPLICIT[key]
    targets = {f.column.table.name for f in col.foreign_keys}
    if "managers" in targets:
        return "unit"
    if "cells" in targets:
        return "cell"
    if "role_profiles" in targets:
        return "profile"
    if "factories" in targets:
        return "plant"
    is_int = isinstance(col.type, Integer)
    if col.name == "unit_id":
        return "unit" if is_int else "unit_str"
    if col.name == "cell_id":
        return "cell" if is_int else None
    k = _BY_NAME.get(col.name)
    if k in ("unit", "plant", "profile", "cell") and not is_int:
        return None
    if k in ("code", "key", "name", "emp") and is_int:
        return None
    return k


_LINKS: dict[str, list[tuple[str, str]]] | None = None


def links() -> dict[str, list[tuple[str, str]]]:
    """table name → [(column, kind)] for every mapped table tied to the world."""
    global _LINKS
    if _LINKS is None:
        from app.database import Base
        import app.models  # noqa: F401 — every table registered
        out: dict[str, list[tuple[str, str]]] = {}
        for t in Base.metadata.sorted_tables:
            cols = [(c.name, k) for c in t.columns if (k := _kind(t, c))]
            if cols:
                out[t.name] = cols
        _LINKS = out
    return _LINKS


def _expr(col, kind: str, the: Ids, want_test: bool):
    if kind == "emp":
        like = col.like(EMPLOYEE_PREFIX + "%")
        return or_(col.is_(None), like if want_test else ~like)
    vals = the.of(kind)
    if want_test:
        return or_(col.is_(None), col.in_(vals)) if vals else col.is_(None)
    return or_(col.is_(None), col.notin_(vals)) if vals else None


def _tur_expr(cls, the: Ids, want_test: bool):
    """telegram_user_roles: a leader's / brigadir's `role_id` is the UNIT; any
    other role is tied by its profile key (its `role_id` is a slot or null)."""
    unit_roles = ("supervisor", "leader")
    tied = or_(
        cls.role.in_(unit_roles) & cls.role_id.isnot(None) & cls.role_id.in_(the.units or (-1,)),
        cls.profile_key.isnot(None) & cls.profile_key.in_(the.keys or ("-",)),
    )
    return tied if want_test else ~tied


def criteria_for(cls, the: Ids, want_test: bool):
    table = getattr(cls, "__table__", None)
    if table is None:
        return None
    parts = []
    if table.name == "telegram_user_roles":
        parts.append(_tur_expr(cls, the, want_test))
    for name, kind in links().get(table.name, ()):
        col = getattr(cls, name, None)
        if col is None:
            continue
        e = _expr(col, kind, the, want_test)
        if e is not None:
            parts.append(e)
    if not parts:
        return None
    from sqlalchemy import and_
    return parts[0] if len(parts) == 1 else and_(*parts)


def _linked(table_name: str) -> bool:
    return table_name == "telegram_user_roles" or table_name in links()


_TABLE_CLASS: dict | None = None


def _table_class() -> dict:
    """table name → its mapped class, for the linked tables."""
    global _TABLE_CLASS
    if _TABLE_CLASS is None:
        from app.database import Base
        out = {}
        for mapper in Base.registry.mappers:
            t = getattr(mapper.class_, "__table__", None)
            if t is not None and _linked(t.name) and mapper.inherits is None:
                out.setdefault(t.name, mapper.class_)
        _TABLE_CLASS = out
    return _TABLE_CLASS


def _options(stmt, the: Ids, want_test: bool) -> list:
    """with_loader_criteria for every linked table ANYWHERE in the statement
    — its subqueries and a Query's count() included."""
    from sqlalchemy.sql import visitors
    from sqlalchemy.sql.schema import Table
    classes = _table_class()
    from sqlalchemy.sql.selectable import Select
    found = {}
    nested = False
    for el in visitors.iterate(stmt):
        if isinstance(el, Table) and el.name in classes:
            found[el.name] = classes[el.name]
        elif isinstance(el, Select) and el is not stmt:
            nested = True
    _NESTED.set(nested)
    key = (id(the), want_test, frozenset(found))
    hit = _OPTS.get(key)
    if hit is not None and hit[0] is the:
        return hit[1]
    opts = []
    for cls in found.values():
        crit = criteria_for(cls, the, want_test)
        if crit is not None:
            opts.append(with_loader_criteria(cls, crit, include_aliases=True))
    if len(_OPTS) > 4096:
        _OPTS.clear()
    _OPTS[key] = (the, opts)
    return opts


# Did the statement `_options` just read nest a SELECT (a subquery, a count)?
_NESTED: ContextVar[bool] = ContextVar("test_world_nested", default=True)
# (ids object, mode, tables) → the options — built once per ids read.
_OPTS: dict = {}


def _apply(stmt, opts):
    """The statement with `opts` on itself and on every SELECT nested in it
    (a nested SELECT is compiled with its own options only)."""
    from sqlalchemy.sql import visitors
    from sqlalchemy.sql.selectable import Select

    def repl(el, **kw):
        if isinstance(el, Select) and el is not stmt:
            inner = visitors.replacement_traverse(el, {}, lambda e, **k: repl(e) if e is not el else None)
            return inner.options(*opts)
        return None
    out = visitors.replacement_traverse(stmt, {}, repl)
    return out.options(*opts)


@event.listens_for(Session, "do_orm_execute")
def _world_filter(state):
    m = mode()
    if m == ALL:
        return
    if not (state.is_select or state.is_update or state.is_delete):
        return
    if state.is_column_load:          # refreshing an object already held
        return
    the = ids()
    if not the:
        return
    try:
        opts = _options(state.statement, the, m == TEST)
        if opts:
            stmt = state.statement
            state.statement = _apply(stmt, opts) if _NESTED.get() else stmt.options(*opts)
    except Exception:  # noqa: BLE001 — never break a real request over the filter
        log.exception("test world filter could not be built")


# ── raw SQL ──────────────────────────────────────────────────────────────────

def sql_hide(col: str, kind: str = "unit") -> str:
    """A WHERE fragment for raw SQL: the rows of ``col`` this world may read
    («TRUE» when there is nothing to hide). ``col`` is the column as the query
    names it («a.manager_id»); the ids are integers or quoted literals, never
    user input."""
    m = mode()
    the = ids()
    if m == ALL or not the:
        return "TRUE"
    want_test = m == TEST
    if kind == "emp":
        like = f"{col} LIKE '{EMPLOYEE_PREFIX}%'"
        return f"({col} IS NULL OR {'' if want_test else 'NOT '}{like})"
    vals = the.of(kind)
    if not vals:
        return "TRUE" if not want_test else f"{col} IS NULL"
    if kind in ("unit", "plant", "cell", "profile"):
        lit = ", ".join(str(int(v)) for v in vals)
    else:
        lit = ", ".join("'" + str(v).replace("'", "''") + "'" for v in vals)
    op = "IN" if want_test else "NOT IN"
    return f"({col} IS NULL OR {col} {op} ({lit}))"


def hidden(kind: str, value) -> bool:
    """Is this single value outside the world this code runs in? For
    in-memory lists built off something the listener does not see (a JSON
    blob, a Verifix read)."""
    m = mode()
    the = ids()
    if m == ALL or not the or value is None:
        return False
    if kind == "emp":
        inside = str(value).startswith(EMPLOYEE_PREFIX)
    else:
        vals = the.of(kind)
        try:
            inside = (int(value) if kind in ("unit", "plant", "cell", "profile") else value) in vals
        except (TypeError, ValueError):
            inside = False
    return inside if m == REAL else not inside


# The test world's process — the child server AND a rebuild subprocess — cuts
# its outbound calls the moment this module is imported (test_world_proc).
if PROCESS:
    from app import test_world_proc  # noqa: E402,F401 — installs the outbound guard
