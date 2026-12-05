"""THE single-cell rule (`wc_group.is_lone`, 2026-12-05, the operator: «remove
the groups when there's a single cell on the workstation»).

A work centre ONE cell of the unit stands at has no groups, whatever letter
that cell, a catalog line or a typed pin there still carries: «Zagruzka fayli»
draws it as one row with one headcount, and no figure moves — `wc_group.share`
already handed a lone cell everything.

The engine half needs no database; the page half (the doors behind it) runs
against a scratch Postgres (`SAFIA_TEST_PG`, see `pg_scratch`).

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_single_cell_groups
"""
from __future__ import annotations

import unittest
from unittest import mock

from fastapi import HTTPException

try:
    from tests.test_dated_leader_scope import D, SERVER, _PG
except ImportError:  # run from inside tests/
    from test_dated_leader_scope import D, SERVER, _PG

from app.routers import ext_api, production
from app.services import pp_catalog, wc_group
from app.services.cell_lookup import norm_code
from app.services.pp_calc import compute_dashboard, line_keys

WC = "A1444"
OTHER = "A1441"


def _products(letters=("A", "A", None)):
    """Three lines at WC (60 min each) and one at OTHER."""
    ps = [{"id": i + 1, "sap_code": f"F00{i + 1}", "name": f"Line {i + 1}", "work_center": WC,
           "labor_time": 60.0, "sort_order": i, "wc_group": g}
          for i, g in enumerate(letters)]
    ps.append({"id": 9, "sap_code": "F009", "name": "Other", "work_center": OTHER,
               "labor_time": 60.0, "sort_order": 9, "wc_group": None})
    keys = line_keys(ps)
    return [{**p, "line_key": keys[p["id"]]} for p in ps]


def _quantities(ps, plan=120.0, skip=()):
    # typed by a person, which is what counts from `pp_calc.TYPED_ONLY_FROM`
    return {(p["sap_code"], p["work_center"]): {"plan_qty": plan, "actual_qty": 0.0,
                                                "plan_overridden": True}
            for p in ps if p["work_center"] not in skip}


def _dash(*, letters=("A", "A", None), cells, wc_pins=None, group_pins=None, skip=()):
    ps = _products(letters)
    return compute_dashboard(
        products=ps, quantities=_quantities(ps, skip=skip),
        work_centers=[{"code": WC, "shtatka": 4, "capacity": None, "sort_order": 0},
                      {"code": OTHER, "shtatka": 4, "capacity": None, "sort_order": 1}],
        wc_overrides=wc_pins or {}, group_overrides=group_pins or {},
        wc_cells=cells, people_typed_only=True, typed_only=True, norm_wc=norm_code)


def _wc(dash, code=WC):
    return next(w for w in dash["work_centers"] if w["work_center"] == code)


def _rows(dash, code=WC):
    return [r for r in dash["rows"] if r["work_center"] == code]


class TheRule(unittest.TestCase):

    def test_one_cell_is_lone_none_and_two_are_not(self):
        self.assertTrue(wc_group.is_lone(["A"]))
        self.assertTrue(wc_group.is_lone([None]))
        self.assertFalse(wc_group.is_lone([]))
        self.assertFalse(wc_group.is_lone(["A", "B"]))

    def test_lone_codes_are_counted_per_unit(self):
        cells = [{"id": 1, "manager_id": 1, "sap_code": "a1444 ", "wc_group": "A"},
                 {"id": 2, "manager_id": 1, "sap_code": "A1445", "wc_group": "B"},
                 {"id": 3, "manager_id": 12, "sap_code": "A1445", "wc_group": None},
                 {"id": 4, "manager_id": 1, "sap_code": "A2894", "wc_group": "A"},
                 {"id": 5, "manager_id": 1, "sap_code": "A2894", "wc_group": "B"},
                 {"id": 6, "manager_id": 1, "sap_code": None, "wc_group": None}]
        self.assertEqual(set(wc_group.lone_codes(cells)),
                         {(1, "A1444"), (1, "A1445"), (12, "A1445")})


class OneRowOneHeadcount(unittest.TestCase):
    """`pp_calc.compute_dashboard` over a work centre one cell stands at."""

    def test_a_lone_lettered_cell_lists_no_group(self):
        d = _dash(cells={WC: ["A"], OTHER: [None]},
                  group_pins={(WC, "A"): {"people": 3}}, wc_pins={OTHER: {"people": 2}})
        w = _wc(d)
        self.assertEqual(w["groups"], [])
        self.assertEqual(w["cells_n"], 1)
        # the pin typed under the letter IS the work centre's headcount
        self.assertEqual((w["people"], w["people_overridden"], w["people_whole"]), (3, True, 3))
        self.assertEqual(w["pin_groups"], ["A"])
        # every line is the work centre's own; the catalog's letter rides apart
        self.assertEqual([r["wc_group"] for r in _rows(d)], [None, None, None])
        self.assertEqual([r["wc_group_stored"] for r in _rows(d)], ["A", "A", None])
        self.assertEqual({r["people"] for r in _rows(d)}, {3})
        self.assertEqual(d["totals"]["total_people"], 5)
        # a work centre nobody lettered publishes no pin letters
        self.assertEqual(_wc(d, OTHER)["pin_groups"], [])

    def test_no_figure_moves(self):
        """The lettered reading and the plain one state the same numbers: a
        lone cell took the whole work centre either way."""
        lettered = _dash(cells={WC: ["A"], OTHER: [None]},
                         group_pins={(WC, "A"): {"people": 3}}, wc_pins={OTHER: {"people": 2}})
        plain = _dash(letters=(None, None, None), cells={WC: [None], OTHER: [None]},
                      wc_pins={WC: {"people": 3}, OTHER: {"people": 2}})
        # 3 lines × 60 min × 120 pcs ÷ 60 = 360 min over 3 people of a 480-min shift
        self.assertEqual((_wc(lettered)["total_labor"], _wc(lettered)["load"]), (360.0, 0.25))
        for key in ("people", "load", "total_labor", "people_overridden", "people_locked"):
            self.assertEqual(_wc(lettered)[key], _wc(plain)[key], key)
        self.assertEqual(lettered["totals"], plain["totals"])
        for a, b in zip(_rows(lettered), _rows(plain)):
            for key in ("people", "minutes", "total_labor", "pareto"):
                self.assertEqual(a[key], b[key], key)

    def test_letters_no_cell_carries_fold_in_too(self):
        """Lines and pins filed under ANOTHER letter belong to the one cell as
        well — unclaimed, `share` hands them to it."""
        d = _dash(letters=("B", "B", None), cells={WC: ["A"], OTHER: [None]},
                  group_pins={(WC, "A"): {"people": 2}, (WC, "B"): {"people": 1}})
        w = _wc(d)
        self.assertEqual(w["groups"], [])
        self.assertEqual((w["people"], w["pin_groups"]), (3, ["A", "B"]))
        self.assertEqual({r["wc_group"] for r in _rows(d)}, {None})

    def test_group_pins_outrank_a_whole_centre_pin(self):
        d = _dash(cells={WC: ["A"], OTHER: [None]},
                  wc_pins={WC: {"people": 9, "shtatka": 6}},
                  group_pins={(WC, "A"): {"people": 3}})
        w = _wc(d)
        self.assertEqual((w["people"], w["shtatka"], w["shtatka_overridden"]), (3, 6, True))

    def test_a_whole_centre_pin_alone_is_untouched(self):
        d = _dash(cells={WC: ["A"], OTHER: [None]}, wc_pins={WC: {"people": 7}})
        w = _wc(d)
        self.assertEqual((w["people"], w["people_overridden"], w["pin_groups"]), (7, True, []))
        self.assertEqual(w["groups"], [])

    def test_a_planless_lone_centre_shows_its_stray(self):
        """No plan here today ⇒ nothing is counted, and the pin stored under a
        letter is still published — with its letters — so it can be cleared."""
        d = _dash(cells={WC: ["A"], OTHER: [None]}, skip=(WC,),
                  group_pins={(WC, "A"): {"people": 4}}, wc_pins={OTHER: {"people": 2}})
        w = _wc(d)
        self.assertTrue(w["people_locked"])
        self.assertEqual((w["people"], w["people_ignored"], w["pin_groups"]), (None, 4, ["A"]))
        self.assertEqual(w["groups"], [])
        self.assertEqual(d["totals"]["total_people"], 2)

    def test_two_cells_keep_their_groups(self):
        d = _dash(letters=("A", "B", None), cells={WC: ["A", "B"], OTHER: [None]},
                  group_pins={(WC, "A"): {"people": 3}, (WC, "B"): {"people": 2}})
        w = _wc(d)
        self.assertEqual([g["group"] for g in w["groups"]], ["A", "B"])
        self.assertEqual([g["people"] for g in w["groups"]], [3, 2])
        self.assertEqual((w["people"], w["pin_groups"], w["cells_n"]), (5, [], 2))
        self.assertEqual([r["wc_group"] for r in _rows(d)], ["A", "B", None])

    def test_a_work_centre_with_no_cell_keeps_its_orphans(self):
        """No cell at the code is not «one cell»: the letters are orphans and
        stay listed as what was filed."""
        d = _dash(cells={})
        w = _wc(d)
        self.assertEqual([(g["group"], g["orphan"]) for g in w["groups"]], [("A", True)])
        self.assertEqual([r["wc_group"] for r in _rows(d)], ["A", "A", None])


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class TheDoorsBehindThePage(_PG):
    """Cell 4414 alone at A1444 with letter A (its sibling was re-coded on
    23 Sep and both kept their letters) — the page and every door behind it."""

    def _world(self, pins=(("A", 3),), lines=("A", "A"), with_leader=False, planned=True):
        from app.models import PPWorkCenterDaily
        X = self.X
        self._units(X)
        lead = self._leader("Lider Bir", X) if with_leader else None
        self._cell("4414", X, sap=WC, letter="A", leader=lead)
        self._cell("4415", X, sap="A1445", letter="B")
        self._cell("4411", X, sap=OTHER)
        for i, g in enumerate(lines):
            self._line(X, f"F00{i + 1}", f"Line {i + 1}", wc=WC, group=g, sort=i)
            if planned:
                self._daily(X, D, f"F00{i + 1}", WC, 60, 0)
        self._line(X, "F009", "Other", wc=OTHER, sort=9)
        self._daily(X, D, "F009", OTHER, 60, 0)
        for g, n in pins:
            self.db.add(PPWorkCenterDaily(manager_id=X, date=D, work_center=WC,
                                          wc_group=g, people=n))
        self._commit()
        return lead

    def _pins(self):
        from app.models import PPWorkCenterDaily
        return {(r.work_center, r.wc_group): r.people
                for r in self.db.query(PPWorkCenterDaily).filter(
                    PPWorkCenterDaily.manager_id == self.X, PPWorkCenterDaily.date == D,
                    PPWorkCenterDaily.people.isnot(None)).all()}

    def _save(self, rows, payload=None):
        return production.save_staffing(
            body=production.StaffingBody(date=D.isoformat(), rows=[
                production.StaffingRow(**r) for r in rows]),
            manager_id=None, cell=[], payload=payload or self._payload("supervisor", self.X),
            db=self.db)

    def test_the_page_shows_one_row(self):
        self._world()
        with mock.patch.object(production, "page_scope_is_all", lambda db, pl, page: False):
            dash = production.get_dashboard(date=D.isoformat(), manager_id=None, cell=[],
                                            payload=self._payload("supervisor", self.X),
                                            db=self.db)
        w = next(x for x in dash["work_centers"] if x["work_center"] == WC)
        self.assertEqual(w["groups"], [])
        self.assertEqual((w["people"], w["pin_groups"]), (3, ["A"]))
        # the cell it links to is named without its letter, and so is the pick
        self.assertEqual((w["cell"]["verifix_code"], w["cell"]["wc_group"]), ("4414", None))
        self.assertEqual({c["code"]: c["group"] for c in dash["unit_cells"]},
                         {"4411": None, "4414": None, "4415": None})
        self.assertEqual({r["wc_group"] for r in dash["rows"]}, {None})

    def test_an_emptied_box_really_clears(self):
        """The page sends every stored letter null with the header (the body
        `centreStaffRows` builds) — and the number does not come back."""
        self._world()
        dash = self._save([{"work_center": WC, "people": None},
                           {"work_center": WC, "group": "A", "people": None}])
        self.assertEqual(self._pins(), {})
        w = next(x for x in dash["work_centers"] if x["work_center"] == WC)
        self.assertEqual((w["people"], w["people_overridden"], w["pin_groups"]), (None, False, []))

    def test_an_unchanged_save_writes_nothing(self):
        self._world()
        self._save([{"work_center": WC, "people": 3}])
        self.assertEqual(self._pins(), {(WC, "A"): 3})

    def test_a_typed_number_becomes_the_work_centres_own(self):
        self._world()
        dash = self._save([{"work_center": WC, "people": 5}])
        self.assertEqual(self._pins(), {(WC, None): 5})
        w = next(x for x in dash["work_centers"] if x["work_center"] == WC)
        self.assertEqual((w["people"], w["pin_groups"], w["groups"]), (5, [], []))

    def test_a_planless_stray_never_blocks_a_save(self):
        """No plan at the work centre that day: nothing is typed there, and the
        stray its row shows is the pin stored under a letter. The page re-sends
        it with every Save — an echo, never «a new headcount where the day
        plans nothing» — its ✕ clears the pin by name, and a NEW number is
        refused as it always was."""
        self._world(pins=(("A", 4),), planned=False)
        dash = self._save([{"work_center": WC, "people": 4},
                           {"work_center": OTHER, "people": 2}])
        self.assertEqual(self._pins(), {(WC, "A"): 4, (OTHER, None): 2})
        w = next(x for x in dash["work_centers"] if x["work_center"] == WC)
        self.assertEqual((w["people_locked"], w["people_ignored"], w["pin_groups"], w["groups"]),
                         (True, 4, ["A"], []))
        self._save([{"work_center": WC, "people": None},
                    {"work_center": WC, "group": "A", "people": None}])
        self.assertEqual(self._pins(), {(OTHER, None): 2})
        with self.assertRaises(HTTPException) as err:
            self._save([{"work_center": WC, "people": 5}])
        self.assertEqual(err.exception.status_code, 400)
        self.assertEqual(self._pins(), {(OTHER, None): 2})

    def test_its_leader_owns_the_whole_work_centre(self):
        """A pin filed under a letter the leader's cell does not carry is still
        the single-cell work centre's headcount — theirs to retype and clear."""
        lead = self._world(pins=(("B", 2),), with_leader=True)
        pl = self._payload("leader", self.X)
        with self._as_leader(lead):
            self.assertEqual(production._leader_group_scope(self.db, pl, D, self.X),
                             {(WC, None)})
            self._save([{"work_center": WC, "people": 4}], pl)
            self.assertEqual(self._pins(), {(WC, None): 4})
            self._save([{"work_center": WC, "people": None}], pl)
        self.assertEqual(self._pins(), {})

    def test_a_shared_work_centre_still_guards_the_other_group(self):
        """Two cells at one code: nothing above applies — the leader of A may
        not type the whole team over B's number."""
        from app.models import Cell
        lead = self._world(pins=(("B", 2),), with_leader=True)
        self.db.query(Cell).filter(Cell.verifix_code == "4415").one().sap_code = WC
        self._commit()
        pl = self._payload("leader", self.X)
        with self._as_leader(lead):
            self.assertEqual(production._leader_group_scope(self.db, pl, D, self.X),
                             {(WC, "A")})
            with self.assertRaises(HTTPException) as err:
                self._save([{"work_center": WC, "people": 4}], pl)
        self.assertEqual(err.exception.status_code, 403)
        self.assertEqual(self._pins(), {(WC, "B"): 2})

    def test_the_order_of_products_is_one_team(self):
        """«Navbat»: the page lists the work centre as ONE team (no group), so
        the whole order arrives without a letter — and lands on lines the
        catalog letters A and B alike."""
        from app.models import PPLineDaily
        self._world(lines=("A", "B"))
        keys = line_keys(pp_catalog.at(self.db, self.X, D).lines)
        by_sap = {p.sap_code: keys[p.id] for p in pp_catalog.at(self.db, self.X, D).lines}
        with mock.patch.object(production, "page_scope_is_all", lambda db, pl, page: False):
            production.set_team_priority(
                body=production.PriorityTeamBody(date=D.isoformat(), work_center=WC, group=None, lines=[
                    production.TeamLine(sap_code="F002", line_key=by_sap["F002"]),
                    production.TeamLine(sap_code="F001", line_key=by_sap["F001"])]),
                manager_id=None, payload=self._payload("supervisor", self.X), db=self.db)
        got = {r.qty_key: r.priority for r in self.db.query(PPLineDaily).filter(
            PPLineDaily.manager_id == self.X, PPLineDaily.date == D).all()}
        self.assertEqual(got, {"F002": 1, "F001": 2})

    def test_the_external_api_calls_nothing_shared(self):
        """A lone cell shares its work centre with nobody: the line the catalog
        left unlettered is its own, not `shared`."""
        self._world(lines=("A", None))
        out = ext_api.production(date=D.isoformat(), cell="4414", db=self.db)
        (c,) = out["cells"]
        self.assertEqual((c["code"], c["group"]), ("4414", "A"))
        self.assertEqual(sorted((s["sap_code"], s["shared"]) for s in c["skus"]),
                         [("F001", False), ("F002", False)])


if __name__ == "__main__":
    unittest.main()
