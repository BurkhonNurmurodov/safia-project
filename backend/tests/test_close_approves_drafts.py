"""A day's close APPROVES that unit-day's draft documents as «System» (2026-12-02).

A draft keeps a closed day from being confirmed (Niyozov's 25.11, transfer
#2350). From 2026-11-26 the close rejected it in the closer's name; from
2026-12-02 (the operator: «if nobody approves by the deadline the system
approves it; a rejection only by clicking») it is posted by «System» through the
same checks as a tap — and only a draft those checks refuse is rejected.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_close_approves_drafts
"""
from __future__ import annotations

import unittest
from datetime import date
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

DAY = date(2026, 11, 25)
MID, OTHER = 10, 15
CLOSER = {"sub": 777, "full_name": "Niyozov Izzatilla", "role": "supervisor", "role_id": MID}


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class CloseApprovesDrafts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.models import DayApproval, LiveDocument, LiveDocumentHistory, Manager
        db = self.pg.Session()
        db.query(LiveDocumentHistory).delete()
        db.query(LiveDocument).delete()
        db.query(DayApproval).delete()
        for mid, name in ((MID, "Niyozov Izzatilla"), (OTHER, "Yogmirov Feruz")):
            if db.get(Manager, mid) is None:
                db.add(Manager(id=mid, name=name, shift=1))
        db.flush()

        def doc(mid, day, status):
            d = LiveDocument(doc_type="people_exchange", manager_id=mid, day=day, status=status,
                             payload={"employees": [{"worker_name": "Jo'rayev Diyorbek"}],
                                      "target_type": "supervisor", "target_manager_id": OTHER},
                             created_by_telegram_id=777, created_by_name="Niyozov Izzatilla")
            db.add(d)
            db.flush()
            return d.id

        self.ids = {
            "draft": doc(MID, DAY, "draft"),
            "approved": doc(MID, DAY, "approved"),
            "other_day": doc(MID, date(2026, 11, 26), "draft"),
            "other_unit": doc(OTHER, DAY, "draft"),
        }
        db.add(DayApproval(manager_id=MID, date=DAY, approved_by_name="Niyozov Izzatilla"))
        db.commit()
        db.close()

    def _close(self, caller, refuse=None):
        from fastapi import HTTPException
        from app.routers import staff_live
        db = self.pg.Session()
        try:
            def still_here(_db, doc, _reads=None):
                if refuse is not None and doc.id == refuse:
                    raise HTTPException(status_code=409, detail={
                        "code": "not_here", "message": "Jo'rayev Diyorbek: boshqa hujjat ko'chirgan"})
            if refuse is None:            # the real checks (no stored read: nothing to refuse);
                # DAY is fixed, so the age limit is lifted or the test would expire
                with mock.patch.object(staff_live, "STALE_APPROVE_DAYS", 100000):
                    settled = staff_live._settle_drafts_at_close(db, MID, DAY)
            else:
                with mock.patch.object(staff_live, "_still_here", still_here):
                    settled = staff_live._settle_drafts_at_close(db, MID, DAY)
            db.commit()
            with mock.patch.object(staff_live, "_tell_rejected") as tell, \
                    mock.patch.object(staff_live, "_notify_doc") as notify, \
                    mock.patch.object(staff_live, "_retire") as retire, \
                    mock.patch.object(staff_live, "_recopy") as recopy, \
                    mock.patch.object(staff_live.action_log, "record") as rec, \
                    mock.patch.object(staff_live.action_log, "record_system") as rec_sys:
                staff_live._tell_drafts_settled(db, settled, caller)
            approved, refused = settled
            return ([d.id for d in approved], [d.id for d, _r in refused],
                    dict(tell=tell, notify=notify, retire=retire, recopy=recopy, rec=rec,
                         rec_sys=rec_sys))
        finally:
            db.close()

    def _status(self):
        from app.models import LiveDocument
        db = self.pg.Session()
        try:
            return {k: db.get(LiveDocument, i) for k, i in self.ids.items()}
        finally:
            db.close()

    def test_a_person_closing_has_system_approve_only_that_unit_days_drafts(self):
        from app.models import LiveDocumentHistory
        from app.services import day_state, live_staff
        ok, bad, m = self._close(CLOSER)
        self.assertEqual((ok, bad), ([self.ids["draft"]], []))
        s = self._status()
        self.assertEqual(s["draft"].status, "approved")
        self.assertEqual(s["draft"].approved_by_name, "System")
        self.assertEqual(s["draft"].approved_by_telegram_id, 0)
        self.assertEqual(s["approved"].status, "approved")
        self.assertEqual(s["other_day"].status, "draft")
        self.assertEqual(s["other_unit"].status, "draft")
        db = self.pg.Session()
        try:
            self.assertEqual(db.query(LiveDocumentHistory).filter_by(
                document_id=self.ids["draft"], action="approved").count(), 1)
            self.assertEqual(live_staff.pending_count(db, MID, DAY), 0)
            self.assertIn((MID, DAY), day_state.confirmed_pairs(db, DAY, DAY))
        finally:
            db.close()
        m["retire"].assert_called_once_with("live_document", self.ids["draft"], "approved", "System")
        m["notify"].assert_called_once()
        m["recopy"].assert_called_once_with(mock.ANY, DAY)
        m["tell"].assert_not_called()
        m["rec"].assert_not_called()
        m["rec_sys"].assert_called_once()
        self.assertEqual(m["rec_sys"].call_args.args[1], "lab.live_document_approved")
        self.assertIn(("closed_by", "Niyozov Izzatilla"), m["rec_sys"].call_args.kwargs["details"])

    def test_the_automatic_close_approves_as_system_too(self):
        from app.routers import staff_live
        ok, bad, m = self._close(staff_live._SYSTEM)
        self.assertEqual((ok, bad), ([self.ids["draft"]], []))
        self.assertEqual(self._status()["draft"].status, "approved")
        self.assertIn(("closed_by", "System"), m["rec_sys"].call_args.kwargs["details"])

    def test_a_draft_the_checks_refuse_is_the_one_rejected(self):
        from app.models import LiveDocumentHistory
        ok, bad, m = self._close(CLOSER, refuse=self.ids["draft"])
        self.assertEqual((ok, bad), ([], [self.ids["draft"]]))
        s = self._status()
        self.assertEqual(s["draft"].status, "rejected")
        self.assertEqual(s["draft"].approved_by_name, "System")
        db = self.pg.Session()
        try:
            h = db.query(LiveDocumentHistory).filter_by(
                document_id=self.ids["draft"], action="rejected").one()
            self.assertIn("boshqa hujjat", h.detail["reason"])
        finally:
            db.close()
        m["retire"].assert_called_once_with("live_document", self.ids["draft"], "rejected", "System")
        m["tell"].assert_called_once()
        m["recopy"].assert_not_called()
        self.assertEqual(m["rec_sys"].call_args.args[1], "lab.live_document_rejected")

    def test_nothing_to_settle_is_a_no_op(self):
        self._close(CLOSER)
        ok, bad, m = self._close(CLOSER)
        self.assertEqual((ok, bad), ([], []))
        for k in ("tell", "notify", "retire", "recopy", "rec", "rec_sys"):
            m[k].assert_not_called()


if __name__ == "__main__":
    unittest.main()
