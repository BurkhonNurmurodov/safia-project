"""A rejected proof's bot card leads with the check that FAILED.

2026-12-09: a proof refused for its clock alone printed only the model's prose
(«…reja yopilgani tasdiqlangan») under «Rad etildi · 0/10» — the date verdict
never reached the bot, and the leader read it as a system error.
"""
from __future__ import annotations

import unittest
from types import SimpleNamespace
from unittest import mock

PROSE = "1-rasmda SAP tizimidagi buyurtmalar, reja yopilgani tasdiqlangan."


def _rev(flags, seen=(12, 8, "17:20")):
    return SimpleNamespace(
        flags=flags, task_id=3, manager_id=1, leader_id=2, shift=1,
        date="2026-12-09", reason_uz=PROSE, reason_uz_cyrl=None,
        reason_ru=None, reason_en=None,
        clocks=[{"raw": f"{seen[1]:02d}.{seen[0]:02d} {seen[2]}", "month": seen[0],
                 "day": seen[1], "time": seen[2]}])


class RejectionWhy(unittest.TestCase):
    def setUp(self):
        from app import telegram_bot as tb
        from app.services import leader_ai
        self.tb = tb
        rule = leader_ai.DateRule(("08:00", "20:00"), True, True, True, 0)
        self._p = mock.patch.object(leader_ai, "date_rule_for", return_value=rule)
        self._p.start()

    def tearDown(self):
        self._p.stop()

    def test_date_rejection_leads_with_the_clock(self):
        text = self.tb._lt_why(None, _rev(["date_mismatch"]), "uz")
        when, what = text.split("\n\n")
        self.assertTrue(when.startswith("❌ Rasm olingan vaqt\n"))
        self.assertIn("08.12 17:20", when)
        self.assertEqual(what, f"✅ Rasm mazmuni\n{PROSE}")

    def test_content_rejection_leads_with_the_content(self):
        text = self.tb._lt_why(None, _rev(["not_proven"], seen=(12, 9, "10:00")), "uz")
        self.assertTrue(text.startswith(f"❌ Rasm mazmuni\n{PROSE}"))
        self.assertIn("\n\n✅ Rasm olingan vaqt\n", text)

    def test_no_flags_is_the_prose(self):
        self.assertEqual(self.tb._lt_why(None, _rev([]), "uz"), PROSE)


if __name__ == "__main__":
    unittest.main()
