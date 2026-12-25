"""Uchtepa's 14th checklist task «Nuqsonlar» (2026-12-23): the check, the
points taken out of «SOP standarti» from that day only, and the rollout.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_leader_auto_defects
"""
from __future__ import annotations

import unittest
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services import leader_auto, leader_auto_defects as d14, leader_rule_eras, leader_tasks

DAY, EVE = "2026-12-23", "2026-12-22"
TZ = timezone(timedelta(hours=5))


def verdict(cells, progress, date=DAY):
    due = datetime(2026, 12, 23, 20, tzinfo=TZ)
    ctx = SimpleNamespace(db=None, cells=cells, date=date, due=due, now=due,
                          require_settled=lambda: None)
    with mock.patch("app.services.defects.progress", lambda _db, _cells, _d: progress):
        return leader_auto._check_defects(ctx, None)


class Check(unittest.TestCase):
    A = SimpleNamespace(id=1, verifix_code="7001", sap_code="A1", wc_group=None)
    B = SimpleNamespace(id=2, verifix_code="7002", sap_code="A2", wc_group=None)

    def test_every_sku_of_every_cell_that_worked(self):
        sku = lambda n, ok: {"id": n, "name": n, "filled": ok}
        v = verdict([self.A, self.B], {1: [sku("x", True)], 2: [sku("y", True), sku("z", False)]})
        self.assertEqual((v.outcome, v.code), ("failed", "defects_empty"))
        self.assertEqual(v.facts["defects"][1],
                         {"cell": "7002", "owed": 2, "done": 1, "missing": ["z"]})
        # a cell that did not work owes nothing, and none that worked passes
        self.assertTrue(verdict([self.A, self.B], {1: [sku("x", True)], 2: []}).done)
        self.assertTrue(verdict([self.A, self.B], {}).done)

    def test_words_and_floor(self):
        v = verdict([self.B], {2: [{"id": "z", "name": "Торт", "filled": False}]})
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            got = leader_auto.result_lines(v.facts, lang)
            self.assertEqual(len(got), 2)
            self.assertIn("Торт", got[1])
        self.assertEqual(leader_auto.check_floor("defects"), DAY)
        self.assertEqual(leader_tasks.task_no(17), 14)

    def test_the_card_is_whole_in_every_language(self):
        from app.services import leader_auto_rich as card
        facts = verdict([self.B], {2: [{"id": "z", "name": "Торт", "filled": False}]}).facts
        due = datetime(2026, 12, 23, 20, tzinfo=TZ)
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            kw = dict(task_id=17, task_name="n", due=due, hhmm="20:00", weight=5, lang=lang,
                      now=due - timedelta(minutes=30), snap={"facts": facts, "code": "defects_empty"})
            for text in (card.body("defects", button=True, **kw), card.classic("defects", **kw)):
                self.assertIn("№14", text)
                self.assertIn("Торт", text)
                self.assertNotIn("{", text)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class Rollout(unittest.TestCase):
    def setUp(self):
        from app import models as m
        self.pg = ScratchDB()
        self._p = mock.patch("app.database.SessionLocal", self.pg.Session)
        self._p.start()
        self.addCleanup(self.pg.drop)
        self.addCleanup(self._p.stop)
        db = self.db = self.pg.Session()
        self.addCleanup(db.close)
        db.add_all([m.Factory(id=1, code="Uchtepa"), m.Factory(id=2, code="Almaty")])
        db.flush()
        for i, sh, f in ((1, 1, 1), (2, 2, 1), (3, 1, 1), (4, 1, 2)):
            db.add(m.Manager(id=i, name=f"U{i}", shift=sh, factory_id=f))
        leader_tasks.ensure_task_defs(db)
        db.commit()
        for tid in (14, 15, 16):            # the Almaty plant's own
            leader_tasks.create_task(db, names={"uz": f"A{tid}"}, manager_ids=[4], active_from="2026-11-28")
        db.query(m.LeaderTaskDef).filter_by(id=4).update({"auto_check": "tasker_kru"})
        db.query(m.LeaderTaskDef).filter_by(id=3).update({"default_weight": 10})
        db.add_all([m.LeaderUnitSetting(manager_id=i, per_task_close=True) for i in (1, 2, 4)])
        db.add(m.LeaderTaskSetting(manager_id=1, task_id=4, enabled=True, min_media=1, weight=15,
                                   deadline="19:30"))
        db.add(m.LeaderTaskSetting(manager_id=2, task_id=4, enabled=True, min_media=1, weight=15,
                                   deadline="09:00"))
        db.add_all([m.RoleProfile(id=10 + i, name=f"L{i}", role="leader", manager_id=i) for i in (1, 2, 3, 4)])
        db.flush()
        db.add(m.LeaderTaskLeaderSetting(leader_id=12, task_id=3, weight=8))
        db.commit()
        leader_rule_eras._forget()
        self.addCleanup(leader_rule_eras._forget)

    def cfg(self, leader, day):
        from app.models import RoleProfile
        p = self.db.get(RoleProfile, leader)
        return leader_tasks.effective_leader_config(self.db, p, 1 if leader != 12 else 2, day=day)

    def test_it(self):
        from app import models as m
        out = d14.apply(self.db)
        self.assertEqual(out["task_id"], 17)
        self.assertEqual(out["skipped"], ["U3"])
        self.assertEqual({k: v[2] for k, v in out["units"].items()}, {1: "19:30", 2: "08:00"})
        leader_rule_eras._forget()
        for lead, was, now in ((11, 10, 5), (12, 8, 3)):
            before, after = self.cfg(lead, EVE), self.cfg(lead, DAY)
            self.assertEqual((before[3]["weight"], after[3]["weight"]), (was, now))
            self.assertFalse((before.get(17) or {}).get("enabled"))
            self.assertEqual((after[17]["enabled"], after[17]["weight"], after[17]["proof_kind"]),
                             (True, 5, "auto"))
            self.assertTrue(leader_auto.is_auto(after[17]))
        for lead in (13, 14):                         # no per-task closing · another plant
            after = self.cfg(lead, DAY)
            self.assertEqual(after[3]["weight"], 10)
            self.assertFalse((after.get(17) or {}).get("enabled"))
        # A second pass writes nothing twice.
        d14.apply(self.db)
        leader_rule_eras._forget()
        self.assertEqual(self.cfg(11, DAY)[3]["weight"], 5)
        self.assertEqual(self.db.query(m.LeaderTaskRuleChange).filter_by(field="weight").count(), 3)
        self.assertEqual(self.db.query(m.LeaderTaskDef).filter_by(auto_check="defects").count(), 1)

    def test_the_common_list_names_each_plants_own_tasks(self):
        d14.apply(self.db)
        got = leader_tasks.requirements_for(self.db, shift=1, day=DAY)
        own = {t["id"]: [p["code"] for p in t["plants"]] for t in got["tasks"] if t["plants"]}
        self.assertEqual(own, {17: ["Uchtepa"], 14: ["Almaty"], 15: ["Almaty"], 16: ["Almaty"]})
        ids = [t["id"] for t in got["tasks"]]
        self.assertEqual(ids[-4:], [17, 14, 15, 16])          # after the common ones, by plant
        self.assertEqual(got["total_weight"],
                         sum(t["weight"] for t in got["tasks"] if not t["plants"]))
        # a unit's own list is unchanged: its task counts, and carries no plant
        from app.models import Manager
        unit = leader_tasks.requirements_for(self.db, manager=self.db.get(Manager, 1), day=DAY)
        mine = next(t for t in unit["tasks"] if t["id"] == 17)
        self.assertEqual((mine["plants"], mine["weight"]), ([], 5))
        self.assertEqual(unit["total_weight"], sum(t["weight"] for t in unit["tasks"]))
        self.assertNotIn(14, [t["id"] for t in unit["tasks"]])

    def test_a_ruling_moves_the_weight_of_its_day(self):
        from app import models as m
        from app.routers import leaders as R
        d14.apply(self.db)
        for i, day in ((1, EVE), (2, DAY)):
            self.db.add(m.LeaderTaskDay(id=i, leader_id=11, manager_id=1, date=day))
            self.db.add(m.LeaderTaskOverride(uid=f"bot-{i}", date=day, task_id=3, done=False, set_by="a"))
        self.db.commit()
        ids = [t for t in range(1, 14)]
        row = lambda i, day, extra=(): {"uid": f"bot-{i}", "date": day, "completion": 100.0,
                                        "tasks": [{"id": t, "done": True} for t in (*ids, *extra)]}
        rows = [row(1, EVE), row(2, DAY, (17,))]
        with mock.patch.object(R.leader_ai, "rejected_by_uid", lambda *a, **k: {}):
            R._apply_overlays(self.db, rows)
        total = sum(R.leader_ai.task_weights(self.db)[t] for t in ids)
        self.assertAlmostEqual(rows[0]["completion"], 100 - 10 / total * 100)
        self.assertAlmostEqual(rows[1]["completion"], 100 - 5 / total * 100)


if __name__ == "__main__":
    unittest.main()
