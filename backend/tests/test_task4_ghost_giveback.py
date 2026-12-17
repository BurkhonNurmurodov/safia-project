"""The 8 Dec one-shot that gives back task 4 points lost to Tasker cards a
department does not have (`startup.task4_ghost_cards_dec08`): every failed
«kru_missing» cell checklist of a listed leader-day is granted through the
admin overlay, nothing a person ruled on or objected to is touched, and it
runs once.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_task4_ghost_giveback
"""
from __future__ import annotations

import unittest
from unittest import mock

try:
    from tests.pg_scratch import SERVER
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER

D = 1_000_000


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Task4GhostGiveback(unittest.TestCase):
    def setUp(self):
        from tests.pg_scratch import ScratchDB
        from app.models import (Cell, LeaderAiDispute, LeaderAutoCheck, LeaderTaskDay,
                                LeaderTaskEntry, LeaderTaskOverride, RoleProfile)
        self.sdb = ScratchDB()
        db = self.sdb.Session()
        db.add_all([RoleProfile(id=1, role="leader", name="Tursunboyev"),
                    RoleProfile(id=2, role="leader", name="Abdusamatov"),
                    RoleProfile(id=3, role="leader", name="Xolmirzayev")])
        db.add_all([Cell(id=1, verifix_code="2761"), Cell(id=2, verifix_code="2751")])
        db.flush()

        def put(entry_id, leader, date, outcome="failed", code="kru_missing", cell=None):
            day_id = entry_id + D              # a day id is never its entry id
            if not db.get(LeaderTaskDay, day_id):
                db.add(LeaderTaskDay(id=day_id, leader_id=leader, manager_id=9, date=date, cell_id=cell))
            db.add(LeaderTaskEntry(id=entry_id, day_id=day_id, task_id=4, done=False,
                                   reason="__auto__|08:00|" + code))
            db.add(LeaderAutoCheck(leader_id=leader, date=date, cell_id=cell, task_id=4,
                                   manager_id=9, check="tasker_kru", outcome=outcome, code=code,
                                   entry_id=entry_id))
            db.flush()

        put(150163, 1, "2026-12-03")                       # plain: granted
        put(160204, 2, "2026-12-04", cell=1)               # two cells: both granted
        put(990001, 2, "2026-12-04", cell=2)
        put(164933, 3, "2026-12-05")                       # a person ruled: left
        db.add(LeaderTaskOverride(uid=f"bot-{164933 + D}", task_id=4, date="2026-12-05", done=False))
        put(167944, 3, "2026-12-06")                       # open objection: left
        db.add(LeaderAiDispute(ref="bot:167944", date="2026-12-06", task_id=4, status="admin", reason="bor edi"))
        put(174530, 3, "2026-12-07", outcome="passed", code="ok")   # not a fail: left
        put(555555, 1, "2026-12-02")                       # not on the list: left
        db.commit()
        db.close()
        self.dms = []
        self.patches = [
            mock.patch("app.startup.SessionLocal", self.sdb.Session),
            mock.patch("app.startup._dm_report", lambda *a, **k: self.dms.append((a, k))),
            mock.patch("app.services.action_log.record_system", lambda *a, **k: None),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.sdb.drop()

    def _overrides(self):
        from app.models import LeaderTaskOverride
        db = self.sdb.Session()
        try:
            return {(o.uid, o.task_id): o.done for o in db.query(LeaderTaskOverride)}
        finally:
            db.close()

    def test_grants_exactly_the_wrong_fails_once(self):
        from app import startup
        from app.services import leader_bot
        startup.task4_ghost_cards_dec08()
        got = self._overrides()
        want = {(leader_bot.day_uid(i + D), 4): True for i in (150163, 160204, 990001)}
        want[(leader_bot.day_uid(164933 + D), 4)] = False                    # the person's ruling stands
        self.assertEqual(got, want)
        self.assertEqual(self.dms[-1][0][0], "ok", self.dms)
        startup.task4_ghost_cards_dec08()                  # once: the flag stops a second run
        self.assertEqual(self._overrides(), want)
        self.assertEqual(len(self.dms), 1)

    def test_the_card_list_giveback_runs_its_own_list_once(self):
        """17 Dec: the same give-back, its own list and its own flag — the
        8 Dec flag does not stop it, and it stops itself."""
        from app import startup
        from app.services import leader_bot
        startup.task4_ghost_cards_dec08()
        with mock.patch.object(startup, "T4_CARDS_ENTRIES", (555555, 174530)):
            startup.task4_card_list_dec17()
            startup.task4_card_list_dec17()
        got = self._overrides()
        self.assertTrue(got[(leader_bot.day_uid(555555 + D), 4)])            # on its list: granted
        self.assertNotIn((leader_bot.day_uid(174530 + D), 4), got)            # passed: left
        self.assertEqual(len(self.dms), 2)


if __name__ == "__main__":
    unittest.main()
