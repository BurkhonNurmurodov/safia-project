"""«Nomzodlarni baholash» — what a sitting is FOR, leader or supervisor
(2026-12-22), and December's candidates imported from the operator's file.
Runs where `SAFIA_TEST_PG` names a server."""
import unittest
from datetime import date
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from fastapi import HTTPException
from sqlalchemy import text

from app import startup
from app.models import AppSetting, Assessment, AssessmentCandidate, AssessmentItem, AssessmentQuestion, TurnoverPerson
from app.services import assessment_candidates_dec22 as seed

BANK = ([("kaizen", "theory")] * 2 + [("kaizen", "practical")] * 4
        + [("production", "theory")] * 2 + [("production", "practical")] * 4
        + [("tb", "theory")] * 3 + [("hr", "theory")] * 3 + [("okk", "theory")] * 3)
ME = {"sub": "1", "full_name": "Admin"}


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class PositionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.routers import assessment as r
        self.r = r
        self.db = self.pg.Session()
        self.db.execute(text("TRUNCATE assessment_items, assessments, assessment_candidates, "
                             "assessment_questions, turnover_people RESTART IDENTITY CASCADE"))
        self.db.execute(text("DELETE FROM app_settings WHERE key = :k"), {"k": seed.FLAG})
        self.db.execute(text("CREATE SEQUENCE IF NOT EXISTS assessment_ticket_seq"))
        self.db.add_all([AssessmentQuestion(department=d, qtype=t, text=f"{d} {t} {i}")
                         for i, (d, t) in enumerate(BANK)])
        self.db.commit()
        for p in (mock.patch.object(r, "_is_admin", return_value=True),
                  mock.patch.object(r, "_judge_key", return_value="admin:1"),
                  mock.patch.object(startup, "SessionLocal", self.pg.Session),
                  mock.patch("app.services.action_log.record_system")):
            p.start()
            self.addCleanup(p.stop)

    def tearDown(self):
        self.db.close()

    def _people(self, skip=()):
        for i, (n, u) in enumerate(seed.LEADERS + seed.SUPERVISORS):
            if n not in skip:
                self.db.add(TurnoverPerson(employee_id=f"E{i}", name=n, status="W", unit_name=u, job="x"))
        self.db.commit()

    def test_create_edit_and_the_default_for_an_old_tab(self):
        self._people()
        old = self.r.create_assessment({"employee_id": "E0", "held_on": "2027-01-15"}, db=self.db, payload=ME)["id"]
        new = self.r.create_assessment({"employee_id": "E1", "position": "leader"}, db=self.db, payload=ME)["id"]
        got = {x["id"]: x["position"] for x in self.r.list_assessments(status="all", db=self.db, payload=ME)["rows"]}
        self.assertEqual(got, {old: "supervisor", new: "leader"})
        with self.assertRaises(HTTPException) as c:
            self.r.create_assessment({"employee_id": "E2", "position": "boss"}, db=self.db, payload=ME)
        self.assertEqual(c.exception.detail["code"], "bad_position")
        self.r.edit_assessment(old, {"position": "leader"}, db=self.db, payload=ME)
        a = self.db.get(Assessment, old)
        self.assertEqual(a.position, "leader")
        self.assertIsNotNone(a.held_on)                 # a key left out is left alone
        self.r.edit_assessment(old, {"held_on": "2026-12-25"}, db=self.db, payload=ME)
        self.assertEqual(self.db.get(Assessment, old).held_on, date(2026, 12, 25))

    def test_edit_is_the_admins(self):
        with mock.patch.object(self.r, "_is_admin", return_value=False), self.assertRaises(HTTPException) as c:
            self.r.edit_assessment(1, {"position": "leader"}, db=self.db, payload=ME)
        self.assertEqual(c.exception.status_code, 403)

    def test_an_unread_directory_leaves_no_flag(self):
        startup.import_december_candidates()
        self.assertIsNone(self.db.query(AppSetting).filter(AppSetting.key == seed.FLAG).first())
        self.assertEqual(self.db.query(Assessment).count(), 0)

    def test_import_once_everybody_with_a_ticket(self):
        gone = seed.LEADERS[3][0]
        self._people(skip=(gone,))
        # a namesake in another unit is told apart by the file's unit
        self.db.add(TurnoverPerson(employee_id="N", name=seed.LEADERS[0][0], status="W", unit_name="9999 Boshqa", job="x"))
        self.db.commit()
        startup.import_december_candidates()
        startup.import_december_candidates()
        rows = self.db.query(Assessment).all()
        self.assertEqual(len(rows), 34)
        self.assertEqual(sum(a.position == "leader" for a in rows), 31)
        self.assertEqual(len({a.ticket_no for a in rows}), 34)
        self.assertTrue(all(a.held_on is None and a.status == "open" for a in rows))
        self.assertEqual(self.db.query(AssessmentItem).count(), 34 * 20)
        self.assertIsNone(self.db.query(AssessmentCandidate).filter(AssessmentCandidate.employee_id == "N").first())
        self.assertIsNotNone(self.db.query(AppSetting).filter(AppSetting.key == seed.FLAG).first())

    def test_a_short_bank_opens_nobody(self):
        self._people()
        self.db.query(AssessmentQuestion).filter(AssessmentQuestion.department == "tb").delete()
        self.db.commit()
        startup.import_december_candidates()
        self.assertEqual(self.db.query(Assessment).count(), 0)
        self.assertIsNone(self.db.query(AppSetting).filter(AppSetting.key == seed.FLAG).first())


if __name__ == "__main__":
    unittest.main()
