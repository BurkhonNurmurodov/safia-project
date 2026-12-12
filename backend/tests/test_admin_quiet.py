"""Admins are told only what needs an admin (notification_center.ADMIN_QUIET,
2026-12-12). Pure logic — no database."""
import unittest

from app.routers.staff import _NOTIF_STRINGS
from app.services import notification_center as nc


class AdminQuietTest(unittest.TestCase):
    def test_onlooker_notices_are_quiet(self):
        for k in ("live_exchange_approved", "live_role_change_approved", "leader_dispute_filed",
                  "leader_dispute_approved", "late_proof_filed"):
            self.assertTrue(nc.admin_quiet(k), k)

    def test_appeal_waiting_on_admins_is_told(self):
        self.assertTrue(nc.admin_quiet("leader_dispute_message", {}))
        self.assertFalse(nc.admin_quiet("leader_dispute_message", {"admin_turn": True}))
        self.assertFalse(nc.admin_quiet("late_proof_uplifted", {"admin_turn": True}))

    def test_what_needs_an_admin_is_never_quiet(self):
        for k in ("live_day_auto_closed_warn", "live_day_reopened", "live_shift_summary",
                  "leader_dispute_invited", "concern_assigned", "live_exchange_created",
                  "new_edit_request", "education_lesson_new"):
            self.assertFalse(nc.admin_quiet(k), k)

    def test_every_quiet_key_is_a_real_template(self):
        self.assertEqual([k for k in nc.ADMIN_QUIET if k not in _NOTIF_STRINGS], [])


if __name__ == "__main__":
    unittest.main()
