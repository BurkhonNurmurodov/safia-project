"""Almaty's leader checklist (`services/almaty_checklist.py`, 2026-11-27).

27 November is a trial day — eleven tasks, no windows, judged when closed or at
04:00; from 12:00 on 28 November the file's windows count from that day on and
27 November leaves every average. Against a scratch Postgres (`SAFIA_TEST_PG`).

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_almaty_checklist
"""
from __future__ import annotations

import unittest
from unittest import mock

from tests import pg_scratch

A = 3


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class AlmatyChecklist(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import Cell, Factory, Manager, RoleProfile
        from app.services import leader_shift, leader_tasks
        cls.pg = pg_scratch.ScratchDB()
        cls._patch = mock.patch("app.database.SessionLocal", cls.pg.Session)
        cls._patch.start()
        s = cls.pg.Session()
        leader_tasks.ensure_task_defs(s)
        uch, alm = Factory(code="Uchtepa"), Factory(code="Almaty")
        s.add_all([uch, alm]); s.flush()
        s.add_all([Manager(id=1, name="U1", shift=1, factory_id=uch.id),
                   Manager(id=31, name="Karimov", shift=1, factory_id=alm.id)])
        s.flush()
        s.add_all([RoleProfile(id=406, role="leader", name="Akramova", manager_id=31),
                   RoleProfile(id=405, role="leader", name="Zuxra", manager_id=None),
                   RoleProfile(id=7, role="leader", name="Uchtepa", manager_id=1)])
        s.flush()
        s.add_all([Cell(verifix_code="8898", manager_id=31, leader_id=406),
                   Cell(verifix_code="1111", manager_id=1, leader_id=7)])
        s.commit(); s.close()
        leader_shift.forget()

    @classmethod
    def tearDownClass(cls):
        from app.services import leader_shift
        cls._patch.stop()
        leader_shift.forget()
        cls.pg.drop()

    def setUp(self):
        from app.services import leader_rule_eras, leader_shift
        leader_shift.forget()
        if hasattr(leader_rule_eras, "forget"):
            leader_rule_eras.forget()
        self.db = self.pg.Session()

    def tearDown(self):
        self.db.close()

    def _cfg(self, pid, day):
        from app.models import RoleProfile
        from app.services import leader_shift, leader_tasks
        leader_shift.forget()
        prof = self.db.get(RoleProfile, pid)
        sh = leader_shift.shift_on(self.db, pid, day, 1)
        return sh, leader_tasks.effective_leader_config(self.db, prof, sh, day=day)

    def test_1_apply_then_trial_day_then_switch(self):
        from app.models import LeaderTaskDef, LeaderUnitSetting
        from app.services import almaty_checklist as ac, leader_exclusions, leader_shift
        res = ac.apply(self.db); self.db.commit()
        self.assertEqual(res["weight"], 100)
        self.assertEqual(len(res["on"]), 11)
        self.assertEqual(len(res["made"]), 3)
        again = ac.apply(self.db); self.db.commit()          # idempotent
        self.assertEqual(again["made"], [])
        self.assertTrue(self.db.get(LeaderUnitSetting, 31).per_task_close)
        new = [self.db.get(LeaderTaskDef, i) for i in res["made"]]
        self.assertTrue(all(td.default_enabled is False and td.proof_kind == "screenshot" for td in new))

        # Uchtepa does not see the new tasks; Almaty sees exactly its eleven.
        _, uch = self._cfg(7, "2026-11-27")
        self.assertFalse(any(uch[t]["enabled"] for t in res["made"] if t in uch))
        sh, cfg = self._cfg(406, "2026-11-27")
        self.assertEqual(sh, A)
        on = sorted(t for t, c in cfg.items() if c["enabled"])
        self.assertEqual(on, res["on"])
        self.assertEqual(sum(cfg[t]["weight"] for t in on), 100)
        self.assertEqual(cfg[5]["name"]["uz"] if isinstance(cfg[5].get("name"), dict)
                         else cfg[5].get("names", {}).get("uz"), "Siryo to'liq kelganini tekshirish")
        # 27.11 — no windows: every task open the whole Almaty day.
        for t in on:
            self.assertEqual(tuple(cfg[t]["window"]), ("12:00", "04:00"), t)

        # 28.11 12:00 — the switch.
        out = ac.switch(self.db)
        self.assertEqual(out["excluded"], ["Akramova"])
        self.assertTrue(leader_exclusions.excluded(self.db, 406, "2026-11-27"))
        self.assertFalse(leader_exclusions.excluded(self.db, 7, "2026-11-27"))
        leader_shift.forget()
        _, d28 = self._cfg(406, "2026-11-28")
        self.assertEqual(tuple(d28[5]["window"]), ("12:00", "19:00"))
        self.assertEqual(tuple(d28[res["new"]["sales"]]["window"]), ("00:00", "04:00"))
        self.assertEqual(tuple(d28[12]["window"]), ("01:00", "04:00"))
        # …and 27.11 keeps no windows, even read after the switch.
        _, d27 = self._cfg(406, "2026-11-27")
        self.assertEqual(tuple(d27[5]["window"]), ("12:00", "04:00"))
