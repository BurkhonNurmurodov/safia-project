"""«ПЛАН из SAP» (`services/sap_qty`, 2026-12-07): on a switched-on unit-day a
SAP-coded line's ПЛАН is the file's number and never typed, its ФАКТ typed;
a code-less line stays typed; days outside the era read as before. The page
(`compute_dashboard`) and the загрузка loop (`_line_minutes`) answer alike.

    ./venv/bin/python -m unittest tests.test_sap_qty
"""
from __future__ import annotations

import unittest
from datetime import date
from types import SimpleNamespace as NS

from app.services import sap_qty
from app.services.pp_calc import compute_dashboard, daily_key, line_minutes

WC = "A1434"
D = date(2026, 12, 7)


def _row(code, plan, actual, po=None, ao=None):
    return NS(sap_code=code, plan_qty=plan, actual_qty=actual,
              plan_override=po, actual_override=ao)


class Eras(unittest.TestCase):
    def test_parse_and_on_day(self):
        e = sap_qty._parse('{"7": [["2026-12-07", null]], "9": [["2026-12-01", "2026-12-03"]],'
                           ' "x": [], "11": [["bad", null]]}')
        self.assertEqual(set(e), {7, 9})
        self.assertTrue(sap_qty.on_day(e, 7, D))
        self.assertFalse(sap_qty.on_day(e, 7, date(2026, 12, 6)))
        self.assertTrue(sap_qty.on_day(e, 9, date(2026, 12, 3)))
        self.assertFalse(sap_qty.on_day(e, 9, date(2026, 12, 4)))
        self.assertTrue(sap_qty.is_on(e, 7))
        self.assertFalse(sap_qty.is_on(e, 9))
        self.assertEqual(sap_qty.since(e, 7), D)
        self.assertFalse(sap_qty.on_day(e, None, D))


class SharedRow(unittest.TestCase):
    def test_sap_day_reads_snapshot_flagged(self):
        self.assertEqual(sap_qty.shared_row(_row("F1", 240, 10, po=999, ao=5), True),
                         (240.0, 5.0, True, True))
        self.assertEqual(sap_qty.shared_row(_row("F1", 240, 10, po=999), True),
                         (240.0, 10.0, True, False))

    def test_codeless_line_stays_typed(self):
        key = daily_key(None, "Донат")
        self.assertEqual(sap_qty.shared_row(_row(key, 0, 0, po=30), True),
                         (30.0, 0.0, True, False))
        self.assertEqual(sap_qty.line_row(True, key, 3, 4), (3.0, 4.0))
        self.assertEqual(sap_qty.line_row(True, "F1", 3, 4), (None, 4.0))
        self.assertEqual(sap_qty.line_row(False, "F1", 3, None), (3.0, None))

    def test_other_day_unchanged(self):
        self.assertEqual(sap_qty.shared_row(_row("F1", 240, 10, po=999), False),
                         (999.0, 10.0, True, False))


class LineMinutes(unittest.TestCase):
    def test_sap_plan_counts_past_the_typed_only_floor(self):
        # 60 s per piece → minutes = qty. The per-line typed ПЛАН is dropped by
        # the reader (line_row), the typed ФАКТ counts.
        lbk = {(WC, "F1"): [("F1#1", 60.0)]}
        shared = {(WC, "F1", D): sap_qty.shared_row(_row("F1", 240, 12, po=5), True)}
        per_line = {(WC, "F1", D, "F1#1"): sap_qty.line_row(True, "F1", 7, 9)}
        pm, am = line_minutes(lbk, shared, per_line, 60.0, sap_off={(WC, "F1", "F1#1")})
        self.assertEqual(pm[(WC, D)], 240.0)
        self.assertEqual(am[(WC, D)], 9.0)


def _dash(sap_qty_on):
    local = daily_key(None, "Донат")
    products = [
        {"id": 1, "sap_code": "F1", "name": "Торт", "work_center": WC, "labor_time": 60,
         "sort_order": 0, "auto_fill": True, "line_key": "a"},
        {"id": 2, "sap_code": "F2", "name": "Пирог", "work_center": WC, "labor_time": 60,
         "sort_order": 1, "auto_fill": False, "line_key": "b"},
        {"id": 3, "sap_code": None, "name": "Донат", "work_center": WC, "labor_time": 60,
         "sort_order": 2, "auto_fill": True, "line_key": "c"},
    ]
    quantities = {
        ("F1", WC): {"plan_qty": 999, "actual_qty": 0, "plan_overridden": True,
                     "actual_overridden": False, "sap_plan": 240, "sap_actual": 30},
        (local, WC): {"plan_qty": 50, "actual_qty": 0, "plan_overridden": True,
                      "actual_overridden": False, "sap_plan": 0, "sap_actual": 0},
    }
    line_overrides = {("F1", WC, "a"): {"plan": 7, "actual": 3}}
    return compute_dashboard(
        products=products, quantities=quantities,
        work_centers=[{"code": WC, "shtatka": 4, "capacity": None, "sort_order": 0}],
        line_overrides=line_overrides, typed_only=True, sap_qty=sap_qty_on)


class Dashboard(unittest.TestCase):
    def test_on(self):
        rows = {r["id"]: r for r in _dash(True)["rows"]}
        # ПЛАН = SAP reja; ФАКТ = the typed per-line 3, not SAP fakt 30
        self.assertEqual((rows[1]["plan_qty"], rows[1]["actual_qty"]), (240.0, 3.0))
        self.assertTrue(rows[1]["sap_locked"])
        self.assertFalse(rows[1]["plan_overridden"])
        self.assertTrue(rows[1]["actual_overridden"])
        # no SAP row → ПЛАН 0, still locked; nothing typed → ФАКТ 0
        self.assertEqual((rows[2]["plan_qty"], rows[2]["actual_qty"]), (0.0, 0.0))
        self.assertTrue(rows[2]["sap_locked"])
        # code-less → typed, editable
        self.assertEqual(rows[3]["plan_qty"], 50.0)
        self.assertFalse(rows[3]["sap_locked"])
        self.assertTrue(rows[3]["plan_overridden"])

    def test_off_unchanged(self):
        rows = {r["id"]: r for r in _dash(False)["rows"]}
        self.assertEqual((rows[1]["plan_qty"], rows[1]["actual_qty"]), (7.0, 3.0))
        self.assertFalse(rows[1]["sap_locked"])
        self.assertEqual(rows[2]["plan_qty"], 0.0)


# ── One line switched on «Manba» (2026-12-15) ─────────────────────────────

class Switch(unittest.TestCase):
    def test_on_off_from_today(self):
        t = date(2026, 12, 15)
        on = sap_qty._switch([], True, t)
        self.assertEqual(on, [(t, None)])
        self.assertIsNone(sap_qty._switch(on, True, t))          # already on
        self.assertEqual(sap_qty._switch(on, False, t), [])      # opened today → gone
        later = sap_qty._switch(on, False, date(2026, 12, 18))
        self.assertEqual(later, [(t, date(2026, 12, 17))])      # past days kept
        self.assertIsNone(sap_qty._switch(later, False, date(2026, 12, 19)))


class LineEras(unittest.TestCase):
    def test_parse_and_lines_on_day(self):
        raw = ('{"7": {"A1\\tF1\\tx#0": [["2026-12-15", null]], "bad": [["2026-12-15", null]],'
               ' "A1\\tF2\\ty#0": [["2026-12-01", "2026-12-02"]]}}')
        db = NS(info={}, get=lambda _cls, _k: NS(value=raw))
        le = sap_qty.line_eras(db)
        self.assertEqual(set(le[7]), {("A1", "F1", "x#0"), ("A1", "F2", "y#0")})
        self.assertEqual(sap_qty.lines_on_day(le, 7, date(2026, 12, 15)), {("F1", "A1", "x#0")})
        self.assertEqual(sap_qty.lines_on_day(le, 7, date(2026, 12, 2)), {("F2", "A1", "y#0")})
        self.assertEqual(sap_qty.lines_on_day(le, 8, date(2026, 12, 15)), set())


class DashboardLine(unittest.TestCase):
    def test_one_line_marked_moves_nothing(self):
        local = daily_key(None, "Донат")
        products = [
            {"id": 1, "sap_code": "F1", "name": "Торт", "work_center": WC, "labor_time": 60,
             "sort_order": 0, "auto_fill": True, "line_key": "a"},
            {"id": 2, "sap_code": "F2", "name": "Пирог", "work_center": WC, "labor_time": 60,
             "sort_order": 1, "auto_fill": True, "line_key": "b"},
        ]
        quantities = {
            ("F1", WC): {"plan_qty": 999, "actual_qty": 0, "plan_overridden": True,
                         "actual_overridden": False, "sap_plan": 240, "sap_actual": 30},
            ("F2", WC): {"plan_qty": 80, "actual_qty": 0, "plan_overridden": True,
                         "actual_overridden": False, "sap_plan": 60, "sap_actual": 0},
        }
        rows = {r["id"]: r for r in compute_dashboard(
            products=products, quantities=quantities,
            work_centers=[{"code": WC, "shtatka": 4, "capacity": None, "sort_order": 0}],
            line_overrides={("F1", WC, "a"): {"plan": 7, "actual": 3}},
            typed_only=True, sap_lines={("F1", WC, "a")})["rows"]}
        # a LABEL only: the marked line keeps its typed ПЛАН and stays editable
        self.assertEqual((rows[1]["plan_qty"], rows[1]["actual_qty"]), (7.0, 3.0))
        self.assertTrue(rows[1]["sap_line"])
        self.assertFalse(rows[1]["sap_locked"])
        self.assertTrue(rows[1]["plan_overridden"])
        self.assertEqual(rows[2]["plan_qty"], 80.0)
        self.assertFalse(rows[2]["sap_locked"] or rows[2]["sap_line"])
        self.assertTrue(rows[2]["plan_overridden"])
        del local

    def test_a_locking_mark_reads_sap_plan(self):
        """2026-12-16, Abdukarimov Sanjar: a line marked «SAP» on a unit whose
        mark locks reads ПЛАН = its «SAP reja», read-only; ФАКТ stays typed."""
        products = [
            {"id": 1, "sap_code": "F1", "name": "Торт", "work_center": WC, "labor_time": 60,
             "sort_order": 0, "auto_fill": True, "line_key": "a"},
            {"id": 2, "sap_code": "F2", "name": "Пирог", "work_center": WC, "labor_time": 60,
             "sort_order": 1, "auto_fill": True, "line_key": "b"},
        ]
        quantities = {
            ("F1", WC): {"plan_qty": 999, "actual_qty": 0, "plan_overridden": True,
                         "actual_overridden": False, "sap_plan": 240, "sap_actual": 30},
            ("F2", WC): {"plan_qty": 80, "actual_qty": 0, "plan_overridden": True,
                         "actual_overridden": False, "sap_plan": 60, "sap_actual": 0},
        }
        rows = {r["id"]: r for r in compute_dashboard(
            products=products, quantities=quantities,
            work_centers=[{"code": WC, "shtatka": 4, "capacity": None, "sort_order": 0}],
            line_overrides={("F1", WC, "a"): {"plan": 7, "actual": 3}},
            typed_only=True, sap_lines={("F1", WC, "a")},
            sap_lock_lines={("F1", WC, "a")})["rows"]}
        self.assertEqual((rows[1]["plan_qty"], rows[1]["actual_qty"]), (240.0, 3.0))
        self.assertTrue(rows[1]["sap_locked"])
        self.assertFalse(rows[1]["plan_overridden"])
        # the «Qo'lda» line is typed as before
        self.assertEqual(rows[2]["plan_qty"], 80.0)
        self.assertFalse(rows[2]["sap_locked"])


class LockEras(unittest.TestCase):
    """2026-12-16: the «SAP» mark locks ПЛАН on Abdukarimov Sanjar's unit only,
    from 16 Dec (`sap_qty.lock_eras`)."""

    def _db(self):
        from app.models import AppSetting
        raw = ('{"3": {"A1\\tF1\\tx#0": [["2026-12-15", null]],'
               ' "A1\\tF2\\ty#0": [["2026-12-15", "2026-12-15"]]},'
               ' "1": {"A1\\tF1\\tx#0": [["2026-12-15", null]]},'
               ' "7": {"B2881\\tF1\\tx#0": [["2026-12-16", null]],'
               ' "B2882\\tF2\\ty#0": [["2026-12-16", null]]}}')
        names = {3: "Абдукаримов Санжар", 1: "Арипова Манзура", 6: "Erkanboyev Zafarjon",
                 7: "Maksumov Sanjar"}

        def get(cls, k):
            if cls is AppSetting:
                return NS(value=raw) if k == sap_qty.LINES_KEY else None
            return NS(name=names[k]) if k in names else None
        return NS(info={}, get=get)

    def test_his_unit_from_the_day(self):
        le = sap_qty.lock_eras(self._db())
        self.assertEqual(set(le), {1, 3, 7})
        # Aripova Manzura's unit from ITS day, 19 Dec (`LOCK_UNIT_FROM`)
        self.assertEqual(le[1], {("A1", "F1", "x#0"): [(date(2026, 12, 19), None)]})
        # Maksumov Sanjar's unit locks on B2881 only
        self.assertEqual(le[7], {("B2881", "F1", "x#0"): [(date(2026, 12, 16), None)]})
        self.assertEqual(le[3], {("A1", "F1", "x#0"): [(date(2026, 12, 16), None)]})
        self.assertEqual(sap_qty.lines_on_day(le, 3, date(2026, 12, 15)), set())
        self.assertEqual(sap_qty.lines_on_day(le, 3, date(2026, 12, 16)), {("F1", "A1", "x#0")})

    def test_locks_on(self):
        db = self._db()
        self.assertTrue(sap_qty.locks_on(db, 3, date(2026, 12, 16)))
        self.assertFalse(sap_qty.locks_on(db, 3, date(2026, 12, 15)))
        self.assertFalse(sap_qty.locks_on(db, 1, date(2026, 12, 16)))
        self.assertTrue(sap_qty.locks_on(db, 1, date(2026, 12, 19)))
        self.assertTrue(sap_qty.locks_on(db, 6, date(2026, 12, 16)))
        self.assertFalse(sap_qty.locks_on(db, 6, date(2026, 12, 15)))


class MirrorTrial(unittest.TestCase):
    """`sap_mirror_manual` (services/sap_mirror, 2026-12-15): a line not marked
    «SAP» on «Manba» shows its typed ПЛАН as «SAP reja»; a marked one keeps
    the file's; ПЛАН and ФАКТ never move."""

    def _rows(self, mirror):
        local = daily_key(None, "Донат")
        products = [
            {"id": 1, "sap_code": "F1", "name": "Торт", "work_center": WC, "labor_time": 60,
             "sort_order": 0, "auto_fill": True, "line_key": "a"},
            {"id": 2, "sap_code": "F2", "name": "Пирог", "work_center": WC, "labor_time": 60,
             "sort_order": 1, "auto_fill": True, "line_key": "b"},
            {"id": 3, "sap_code": None, "name": "Донат", "work_center": WC, "labor_time": 60,
             "sort_order": 2, "auto_fill": True, "line_key": "c"},
            {"id": 4, "sap_code": "F4", "name": "Кекс", "work_center": WC, "labor_time": 60,
             "sort_order": 3, "auto_fill": True, "line_key": "d"},
        ]
        quantities = {
            ("F1", WC): {"plan_qty": 0, "actual_qty": 0, "plan_overridden": False,
                         "actual_overridden": False, "sap_plan": 120, "sap_actual": 0},
            ("F2", WC): {"plan_qty": 50, "actual_qty": 0, "plan_overridden": True,
                         "actual_overridden": False, "sap_plan": 0, "sap_actual": 0},
            (local, WC): {"plan_qty": 30, "actual_qty": 0, "plan_overridden": True,
                          "actual_overridden": False, "sap_plan": 0, "sap_actual": 0},
            ("F4", WC): {"plan_qty": 0, "actual_qty": 0, "plan_overridden": False,
                         "actual_overridden": False, "sap_plan": 70, "sap_actual": 0},
        }
        out = compute_dashboard(
            products=products, quantities=quantities,
            work_centers=[{"code": WC, "shtatka": 4, "capacity": None, "sort_order": 0}],
            line_overrides={("F1", WC, "a"): {"plan": 100}},
            typed_only=True, sap_lines={("F1", WC, "a")}, sap_mirror_manual=mirror)
        return {r["id"]: r for r in out["rows"]}, out["totals"]

    def test_mirror(self):
        rows, totals = self._rows(True)
        self.assertEqual(rows[1]["sap_plan_qty"], 120.0)     # marked SAP: the file's
        self.assertEqual(rows[1]["plan_qty"], 100.0)          # ПЛАН untouched
        self.assertEqual(rows[2]["sap_plan_qty"], 50.0)       # Qo'lda: its typed ПЛАН
        self.assertEqual(rows[3]["sap_plan_qty"], 30.0)       # code-less too
        self.assertEqual(rows[4]["sap_plan_qty"], 70.0)       # nothing typed: the file's
        self.assertFalse(rows[1]["sap_mirrored"])
        self.assertTrue(rows[2]["sap_mirrored"])
        self.assertFalse(rows[4]["sap_mirrored"])
        self.assertEqual(totals["sap_plan_labor"], 270.0)     # 120 + 50 + 30 + 70 minutes

    def test_off_unchanged(self):
        rows, _ = self._rows(False)
        self.assertEqual(rows[2]["sap_plan_qty"], 0.0)
        self.assertIsNone(rows[3]["sap_plan_qty"])
        self.assertEqual(rows[4]["sap_plan_qty"], 70.0)
        self.assertFalse(any(r["sap_mirrored"] for r in rows.values()))


class MirrorUnits(unittest.TestCase):
    def test_which_units(self):
        from app.services import sap_mirror
        names = {1: "Талипова Мамура", 6: "Эрканбоев Зафаржон", 5: "Suvonov Elshod OF",
                 7: "Erkanboyev Zafarjon OF", 3: "Абдукаримов Санжар", 2: "Арипова Манзура"}
        db = NS(get=lambda _cls, mid: NS(name=names[mid]) if mid in names else None)
        pay = {"role": "supervisor"}
        self.assertTrue(sap_mirror.applies(db, 1, pay))
        self.assertTrue(sap_mirror.applies(db, 6, pay))
        self.assertTrue(sap_mirror.applies(db, 7, pay))      # the first words, like the one-shots
        self.assertTrue(sap_mirror.applies(db, 3, pay))
        self.assertTrue(sap_mirror.applies(db, 2, pay))
        self.assertFalse(sap_mirror.applies(db, 5, pay))
        self.assertFalse(sap_mirror.applies(db, 99, pay))
        self.assertFalse(sap_mirror.applies(db, 1, None))


class K3Orders(unittest.TestCase):
    def test_which_names(self):
        from app.services.sap_k3 import is_k3
        for n in ("Яблочный кекс new К3", "# Яблочный кекс new К3", "Кекс КЗ",
                  "кекс к3", "Keks K3", "К3 кекс"):
            self.assertTrue(is_k3(n), n)
        for n in ("Яблочный кекс new", "# Яблочный кекс new", "Кекс К30", "АК3",
                  "К3А", "", None, "Кекс 3"):
            self.assertFalse(is_k3(n), n)

    def test_the_fold_drops_k3_only_when_asked(self):
        from app.routers.production import _scoped_faza
        from app.services.pp_calc import faza_quantities
        ops = [{"order": "1867298", "op": "0080", "wc": "A1461", "plan": 40.0,
                "name": "# Яблочный кекс new"},
               {"order": "1867860", "op": "0080", "wc": "A1461", "plan": 21.0,
                "name": "# Яблочный кекс new К3"}]
        sku = {"1867298": "F00000303", "1867860": "F00000303"}
        deliv = {"1867298": 30.0, "1867860": 20.0}
        args = (ops, sku, deliv, [object()], {"A1461"}, {"F00000303"})
        both = faza_quantities(_scoped_faza(*args))[("F00000303", "A1461")]
        self.assertEqual((both["plan_qty"], both["actual_qty"]), (61.0, 50.0))
        one = faza_quantities(_scoped_faza(*args, drop_k3=True))[("F00000303", "A1461")]
        self.assertEqual((one["plan_qty"], one["actual_qty"]), (40.0, 30.0))

    def test_a_lone_k3_order_stays(self):
        from app.routers.production import _scoped_faza
        from app.services.pp_calc import faza_quantities
        ops = [{"order": "1867912", "op": "0060", "wc": "A1463", "plan": 120.0,
                "name": "# Рулет Меренговый Кз"},
               {"order": "1867860", "op": "0080", "wc": "A1461", "plan": 21.0,
                "name": "# Яблочный кекс new К3"},
               {"order": "1867298", "op": "0060", "wc": "A1464", "plan": 40.0,
                "name": "Яблочный кекс new"}]
        sku = {"1867912": "F00001293", "1867860": "F00000303", "1867298": "F00000303"}
        agg = faza_quantities(_scoped_faza(
            ops, sku, {}, [object()], {"A1463", "A1461", "A1464"},
            {"F00001293", "F00000303"}, drop_k3=True))
        self.assertEqual(agg[("F00001293", "A1463")]["plan_qty"], 120.0)
        # a plain order of the SKU at ANOTHER team does not drop this team's К3
        self.assertEqual(agg[("F00000303", "A1461")]["plan_qty"], 21.0)
        self.assertEqual(agg[("F00000303", "A1464")]["plan_qty"], 40.0)

    def test_her_unit_from_the_day(self):
        from datetime import date
        from app.services import sap_k3
        names = {11: "Талипова Мамура", 6: "Erkanboyev Zafarjon",
                 3: "Абдукаримов Санжар", 1: "Арипова Манзура"}
        db = NS(get=lambda _cls, mid: NS(name=names[mid]) if mid in names else None)
        self.assertTrue(sap_k3.applies(db, 11, date(2026, 12, 15)))
        self.assertFalse(sap_k3.applies(db, 11, date(2026, 12, 14)))
        self.assertTrue(sap_k3.applies(db, 3, date(2026, 12, 15)))
        self.assertFalse(sap_k3.applies(db, 3, date(2026, 12, 14)))
        self.assertFalse(sap_k3.applies(db, 6, date(2026, 12, 15)))
        self.assertFalse(sap_k3.applies(db, 1, date(2026, 12, 15)))


if __name__ == "__main__":
    unittest.main()


class ManbaHidden(unittest.TestCase):
    """A unit whose «Manba» is withheld from its brigadir must be a LOCK unit:
    hiding the switch only means something where a «SAP» mark locks ПЛАН."""

    def test_hidden_units_are_locked(self):
        self.assertTrue(set(sap_qty.MANBA_HIDDEN) <= set(sap_qty.LOCK_UNITS))
        self.assertIn("Erkanboyev Zafarjon", sap_qty.MANBA_HIDDEN)

    def test_no_unit_no_hiding(self):
        self.assertFalse(sap_qty.manba_hidden(None, None))


class AripovaLock(unittest.TestCase):
    """Aripova Manzura's unit locks from 19 Dec, not from `LOCK_FROM`, and her
    «Manba» is withheld like Erkanboyev's."""

    def _db(self):
        names = {1: "Арипова Манзура", 6: "Erkanboyev Zafarjon", 9: "Someone Else"}
        return NS(get=lambda _cls, mid: NS(name=names[mid]) if mid in names else None,
                  info={})

    def test_her_first_day(self):
        from datetime import date
        db = self._db()
        self.assertEqual(sap_qty.lock_from(db, 1), date(2026, 12, 19))
        self.assertEqual(sap_qty.lock_from(db, 6), sap_qty.LOCK_FROM)
        self.assertFalse(sap_qty.locks_on(db, 1, date(2026, 12, 18)))
        self.assertTrue(sap_qty.locks_on(db, 1, date(2026, 12, 19)))
        self.assertTrue(sap_qty.locks_on(db, 6, date(2026, 12, 16)))
        self.assertFalse(sap_qty.locks_on(db, 9, date(2026, 12, 19)))

    def test_her_manba_hidden(self):
        db = self._db()
        self.assertTrue(sap_qty.manba_hidden(db, 1))
        self.assertFalse(sap_qty.manba_hidden(db, 9))


class RaximovaLock(unittest.TestCase):
    """Raximova Kamola's unit locks from 21 Dec and her «Manba» is withheld,
    whichever script her unit's name is stored in."""

    def test_both_spellings(self):
        for name in ("Рахимова Камола", "Raximova Kamola"):
            db = NS(get=lambda _cls, mid, n=name: NS(name=n) if mid == 10 else None, info={})
            self.assertEqual(sap_qty.lock_from(db, 10), date(2026, 12, 21), name)
            self.assertFalse(sap_qty.locks_on(db, 10, date(2026, 12, 20)), name)
            self.assertTrue(sap_qty.locks_on(db, 10, date(2026, 12, 21)), name)
            self.assertTrue(sap_qty.manba_hidden(db, 10), name)


class RaximovaMirror(unittest.TestCase):
    def test_both_spellings(self):
        from app.services import sap_mirror
        for name in ("Рахимова Камола", "Raximova Kamola"):
            db = NS(get=lambda _cls, mid, n=name: NS(name=n) if mid == 10 else None)
            self.assertTrue(sap_mirror.applies(db, 10, {"role": "supervisor"}), name)


class NiyozovLock(unittest.TestCase):
    """Niyozov Izzatilla's unit: locked from 21 Dec, «Manba» withheld, «SAP reja»
    mirrored — whichever script his unit's name is stored in."""

    def test_all_three(self):
        from app.services import sap_mirror
        for name in ("Ниёзов Иззатилла", "Niyozov Izzatilla", "Niyozov Izzatulla OF"):
            db = NS(get=lambda _cls, mid, n=name: NS(name=n) if mid == 10 else None, info={})
            self.assertFalse(sap_qty.locks_on(db, 10, date(2026, 12, 20)), name)
            self.assertTrue(sap_qty.locks_on(db, 10, date(2026, 12, 21)), name)
            self.assertTrue(sap_qty.manba_hidden(db, 10), name)
            self.assertTrue(sap_mirror.applies(db, 10, {"role": "supervisor"}), name)


class ArtikovaLock(unittest.TestCase):
    """Artikova Masuda's units (both shifts): locked from 21 Dec, «Manba»
    withheld, «SAP reja» mirrored — Cyrillic or Latin, with or without a suffix."""

    def test_all_three(self):
        from app.services import sap_mirror
        for name in ("Артикова Масуда", "Artikova Masuda", "Artikova Masuda 2-smena"):
            db = NS(get=lambda _cls, mid, n=name: NS(name=n) if mid == 10 else None, info={})
            self.assertFalse(sap_qty.locks_on(db, 10, date(2026, 12, 20)), name)
            self.assertTrue(sap_qty.locks_on(db, 10, date(2026, 12, 21)), name)
            self.assertTrue(sap_qty.manba_hidden(db, 10), name)
            self.assertTrue(sap_mirror.applies(db, 10, {"role": "supervisor"}), name)
