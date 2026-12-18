"""The test world stays apart from the real one (app/test_world.py,
docs/test-profiles.md).

The ORM listener hides every row tied to the test plant from a real request
and shows a test profile's request nothing else. What it cannot see is raw SQL,
so the gate here fails the commit when a module reads a tied table in raw SQL
without `test_world.sql_hide` — the way a new raw reader would otherwise let
the test plant into a real ranking, export or digest.

The listener itself runs against a scratch Postgres (`SAFIA_TEST_PG`, see
`pg_scratch`):

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m pytest -q tests/test_test_world.py
"""
from __future__ import annotations

import ast
import os
import re
import unittest
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app import test_world

APP = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app")
PEOPLE_TABLES = {"managers", "cells", "role_profiles", "factories"}

# Modules allowed to read a tied table in raw SQL WITHOUT sql_hide — one line
# each on why no row of the test plant can reach a real reader through them.
ALLOWLIST = {
    "startup.py": "boot one-shot data fixes, each run once and never again at runtime",
    "onetime_purge_test_units.py": "a boot one-shot that deletes named units",
    "test_world.py": "the mechanism itself (reads the test plant's own ids)",
    "routers/profiles.py": "admin deletes / merges keyed by ONE id the admin picked off a filtered list",
    "services/assistant.py": "one assistant run locked by its own id",
    "services/labor_kept.py": "reads only the unit ids its caller passes, read through the ORM",
    "services/leader_register.py": "a change fingerprint (count / xmin) over whole tables — no row is returned",
    "services/password_rotation.py": "the 7 Dec 2026 one-shot password rotation",
}

_SQL = re.compile(r"\b(FROM|JOIN|UPDATE|INTO)\s+(?:public\.)?\"?([a-z_]+)", re.I)
_VERB = re.compile(r"\b(select|update|delete|insert)\b", re.I)


def _lit(n) -> str:
    """The literal text a SQL expression is built from (f-string holes blank)."""
    if isinstance(n, ast.Constant) and isinstance(n.value, str):
        return n.value
    if isinstance(n, ast.JoinedStr):
        return "".join(" {} " if isinstance(v, ast.FormattedValue) else _lit(v) for v in n.values)
    if isinstance(n, ast.BinOp):
        return _lit(n.left) + " " + _lit(n.right)
    if isinstance(n, (ast.Tuple, ast.List)):
        return " ".join(_lit(e) for e in n.elts)
    return ""


def raw_readers() -> dict[str, set[str]]:
    """{module (relative to app/): the tied tables its raw SQL names}."""
    tied = set(test_world.links()) | {"telegram_user_roles"}
    out: dict[str, set[str]] = {}
    for root, _dirs, files in os.walk(APP):
        for f in files:
            if not f.endswith(".py"):
                continue
            path = os.path.join(root, f)
            rel = os.path.relpath(path, APP).replace(os.sep, "/")
            if rel.startswith("services/demo_") or rel.startswith("demo_"):
                continue      # the old demo world, being removed
            with open(path, encoding="utf-8") as fh:
                tree = ast.parse(fh.read())
            for node in ast.walk(tree):
                if not isinstance(node, (ast.Constant, ast.JoinedStr)):
                    continue
                s = _lit(node)
                if not s or not _VERB.search(s):
                    continue
                for m in _SQL.finditer(s):
                    if m.group(2).lower() in tied:
                        out.setdefault(rel, set()).add(m.group(2).lower())
    return out


class LinksCoverTheModel(unittest.TestCase):
    def test_every_foreign_key_to_the_world_is_a_link(self):
        from app.database import Base
        links = test_world.links()
        missing = []
        for t in Base.metadata.sorted_tables:
            for c in t.columns:
                if not {f.column.table.name for f in c.foreign_keys} & PEOPLE_TABLES:
                    continue
                if (t.name, c.name) in test_world._SKIP:
                    continue
                if c.name not in dict(links.get(t.name, ())):
                    missing.append(f"{t.name}.{c.name}")
        self.assertEqual(missing, [], "a column pointing at a unit / cell / profile / plant "
                                      "that the test world does not know")

    def test_the_four_tables_are_tied_by_their_ids(self):
        links = test_world.links()
        for table, kind in (("factories", "plant"), ("managers", "unit"),
                            ("cells", "cell"), ("role_profiles", "profile")):
            self.assertIn(("id", kind), links[table])


class RawReadersHideTheTestPlant(unittest.TestCase):
    """THE gate: raw SQL is not seen by the listener."""

    def test_every_raw_reader_hides_it_or_says_why_not(self):
        bad = []
        for rel, tables in sorted(raw_readers().items()):
            if rel in ALLOWLIST:
                continue
            with open(os.path.join(APP, rel), encoding="utf-8") as fh:
                src = fh.read()
            if "test_world" not in src:
                bad.append(f"{rel}: {', '.join(sorted(tables))}")
        self.assertEqual(bad, [], "raw SQL reading a table tied to the test plant without "
                                  "test_world.sql_hide (or a line in ALLOWLIST saying why)")

    def test_the_allowlist_has_no_dead_lines(self):
        found = raw_readers()
        dead = [k for k in ALLOWLIST if k not in found and k != "test_world.py"]
        self.assertEqual(dead, [], "an allowlisted module no longer reads a tied table")


FAKE = test_world.Ids(plants=(77,), units=(9_000_001,), cells=(501, 502), codes=("T401", "T402"),
                      profiles=(31, 32), keys=("supervisor:9000001", "leader:31"),
                      names=("Test Brigadir", "Test Lider"), tids=(555,))


class SqlHideAndHidden(unittest.TestCase):
    def setUp(self):
        p = mock.patch.object(test_world, "ids", lambda force=False: FAKE)
        p.start()
        self.addCleanup(p.stop)

    def test_no_test_plant_hides_nothing(self):
        with mock.patch.object(test_world, "ids", lambda force=False: test_world.EMPTY):
            for m in (test_world.REAL, test_world.TEST, test_world.ALL):
                with test_world.using(m):
                    self.assertEqual(test_world.sql_hide("a.manager_id"), "TRUE")
                    self.assertFalse(test_world.hidden("unit", 9_000_001))
                    self.assertFalse(test_world.hidden("unit", 5))

    def test_real_hides_the_test_plant(self):
        with test_world.using(test_world.REAL):
            self.assertEqual(test_world.sql_hide("a.manager_id", "unit"),
                             "(a.manager_id IS NULL OR a.manager_id NOT IN (9000001))")
            self.assertEqual(test_world.sql_hide("c.cell_code", "code"),
                             "(c.cell_code IS NULL OR c.cell_code NOT IN ('T401', 'T402'))")
            self.assertEqual(test_world.sql_hide("u.unit_id", "unit_str"),
                             "(u.unit_id IS NULL OR u.unit_id NOT IN ('9000001'))")
            self.assertEqual(test_world.sql_hide("w.employee_id", "emp"),
                             "(w.employee_id IS NULL OR NOT w.employee_id LIKE 'TW-%')")
            self.assertTrue(test_world.hidden("unit", 9_000_001))
            self.assertTrue(test_world.hidden("unit", "9000001"))
            self.assertTrue(test_world.hidden("key", "leader:31"))
            self.assertTrue(test_world.hidden("emp", "TW-004"))
            self.assertFalse(test_world.hidden("unit", 12))
            self.assertFalse(test_world.hidden("key", "leader:30"))
            self.assertFalse(test_world.hidden("emp", "100234"))
            self.assertFalse(test_world.hidden("unit", None))

    def test_test_shows_only_the_test_plant(self):
        with test_world.using(test_world.TEST):
            self.assertEqual(test_world.sql_hide("manager_id"),
                             "(manager_id IS NULL OR manager_id IN (9000001))")
            self.assertEqual(test_world.sql_hide("w.employee_id", "emp"),
                             "(w.employee_id IS NULL OR w.employee_id LIKE 'TW-%')")
            self.assertFalse(test_world.hidden("unit", 9_000_001))
            self.assertTrue(test_world.hidden("unit", 12))
            self.assertTrue(test_world.hidden("key", "admin:1"))
            self.assertFalse(test_world.hidden("key", "supervisor:9000001"))

    def test_test_with_no_value_of_a_kind_shows_only_unlinked_rows(self):
        bare = test_world.Ids(plants=(77,))
        with mock.patch.object(test_world, "ids", lambda force=False: bare), \
                test_world.using(test_world.TEST):
            self.assertEqual(test_world.sql_hide("x.cell_id", "cell"), "x.cell_id IS NULL")
        with mock.patch.object(test_world, "ids", lambda force=False: bare), \
                test_world.using(test_world.REAL):
            self.assertEqual(test_world.sql_hide("x.cell_id", "cell"), "TRUE")

    def test_all_hides_nothing(self):
        with test_world.using(test_world.ALL):
            self.assertEqual(test_world.sql_hide("a.manager_id"), "TRUE")
            self.assertFalse(test_world.hidden("unit", 9_000_001))
            self.assertFalse(test_world.hidden("unit", 12))

    def test_a_quote_cannot_break_out(self):
        odd = test_world.Ids(plants=(1,), names=("O'Brien",))
        with mock.patch.object(test_world, "ids", lambda force=False: odd), \
                test_world.using(test_world.REAL):
            self.assertEqual(test_world.sql_hide("n", "name"), "(n IS NULL OR n NOT IN ('O''Brien'))")


class TestProcessStoresNothingShared(unittest.TestCase):
    """What the test world's process builds never reaches the plant's kept answers."""

    def test_kept_store_is_off_in_test(self):
        from app.services import kept_store
        calls = []
        store = kept_store.DbStore("t-world", session_factory=lambda: calls.append(1))
        with test_world.using(test_world.TEST):
            self.assertIsNone(store.load(("k",)))
            self.assertFalse(store.save(("k",), kept_store._utcnow(), {"a": 1}))
            store.delete(("k",))
            store.clear()
            self.assertEqual(store.prune(), 0)
        self.assertEqual(calls, [], "the test process touched the shared store")

    def test_action_log_writes_nothing_in_test(self):
        from app.services import action_log
        with mock.patch.object(action_log, "_ensure_worker") as w, test_world.using(test_world.TEST):
            action_log._submit({"category": "x", "action": "y"})
        w.assert_not_called()


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class ListenerKeepsTheWorldsApart(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()
        from app.models import Cell, Factory, Manager, RoleProfile
        db = cls.pg.Session()
        try:
            with test_world.using(test_world.ALL):
                db.add_all([Factory(id=1, code="UCH", name_ru="Uchtepa"),
                            Factory(id=2, code=test_world.PLANT_CODE, name_ru="Test", is_test=True)])
                db.flush()
                db.add_all([Manager(id=101, name="Real Brigadir", factory_id=1, shift=1),
                            Manager(id=test_world.UNIT_ID_FROM, name="Test Brigadir", factory_id=2, shift=1)])
                db.flush()
                db.add_all([RoleProfile(id=11, role="leader", name="Real Lider", manager_id=101),
                            RoleProfile(id=12, role="leader", name="Test Lider",
                                        manager_id=test_world.UNIT_ID_FROM),
                            RoleProfile(id=13, role="top-manager", name="Real Top", factory_id=1)])
                db.flush()
                db.add_all([Cell(id=201, verifix_code="7416", manager_id=101, leader_id=11),
                            Cell(id=202, verifix_code="T401", manager_id=test_world.UNIT_ID_FROM,
                                 leader_id=12)])
                db.commit()
        finally:
            db.close()
        cls._engine = mock.patch("app.database.engine", cls.pg.engine)
        cls._engine.start()
        test_world.invalidate()

    @classmethod
    def tearDownClass(cls):
        cls._engine.stop()
        test_world.invalidate()
        cls.pg.drop()

    def _read(self, mode):
        from app.models import Cell, Factory, Manager, RoleProfile
        db = self.pg.Session()
        try:
            with test_world.using(mode):
                return {
                    "plants": sorted(f.id for f in db.query(Factory)),
                    "units": sorted(m.id for m in db.query(Manager)),
                    "unit_cols": sorted(i for (i,) in db.query(Manager.id)),
                    "profiles": sorted(p.id for p in db.query(RoleProfile)),
                    "cells": sorted(c.id for c in db.query(Cell)),
                    "joined": sorted((c.verifix_code, m.name) for c, m in
                                     db.query(Cell, Manager).join(Manager, Manager.id == Cell.manager_id)),
                    "joined_cols": sorted(db.query(Cell.verifix_code, RoleProfile.name)
                                          .join(RoleProfile, RoleProfile.id == Cell.leader_id).all()),
                }
        finally:
            db.close()

    def test_ids_are_read(self):
        the = test_world.ids(force=True)
        self.assertEqual(the.plants, (2,))
        self.assertEqual(the.units, (test_world.UNIT_ID_FROM,))
        self.assertEqual(the.cells, (202,))
        self.assertEqual(the.codes, ("T401",))
        self.assertEqual(the.profiles, (12,))

    def test_real_never_sees_the_test_plant(self):
        r = self._read(test_world.REAL)
        self.assertEqual(r["plants"], [1])
        self.assertEqual(r["units"], [101])
        self.assertEqual(r["unit_cols"], [101])
        self.assertEqual(r["profiles"], [11, 13])
        self.assertEqual(r["cells"], [201])
        self.assertEqual(r["joined"], [("7416", "Real Brigadir")])
        self.assertEqual([tuple(x) for x in r["joined_cols"]], [("7416", "Real Lider")])

    def test_test_sees_only_the_test_plant(self):
        r = self._read(test_world.TEST)
        self.assertEqual(r["plants"], [2])
        self.assertEqual(r["units"], [test_world.UNIT_ID_FROM])
        self.assertEqual(r["unit_cols"], [test_world.UNIT_ID_FROM])
        self.assertEqual(r["profiles"], [12])
        self.assertEqual(r["cells"], [202])
        self.assertEqual(r["joined"], [("T401", "Test Brigadir")])
        self.assertEqual([tuple(x) for x in r["joined_cols"]], [("T401", "Test Lider")])

    def test_all_sees_both(self):
        r = self._read(test_world.ALL)
        self.assertEqual(r["plants"], [1, 2])
        self.assertEqual(r["cells"], [201, 202])

    def test_raw_sql_with_sql_hide(self):
        from sqlalchemy import text
        db = self.pg.Session()
        try:
            for mode, want in ((test_world.REAL, [101]), (test_world.TEST, [test_world.UNIT_ID_FROM])):
                with test_world.using(mode):
                    got = [r[0] for r in db.execute(text(
                        f"SELECT id FROM managers m WHERE {test_world.sql_hide('m.id', 'unit')} ORDER BY id"))]
                self.assertEqual(got, want, mode)
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
