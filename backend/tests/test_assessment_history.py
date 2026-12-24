"""«Savollar banki» · «Tarix» (services/assessment_history.py, 2026-12-23):
the question bank's history read from the action register."""
from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.routers import assessment as router_mod
from app.services import assessment_history as hist
from tests import pg_scratch

TK = timezone(timedelta(hours=5))


def _log(**kw):
    base = dict(id=1, action=hist.EDITED, source="web", created_at=datetime(2026, 12, 23, 9, 0, tzinfo=TK),
                actor_name="Ali Valiyev", actor_role="admin", actor_profile_key="admin:1",
                target_id=None, target_name=None, details=None, changes=None)
    base.update(kw)
    return SimpleNamespace(**base)


class HistoryShape(unittest.TestCase):
    def test_route_is_the_pages_and_reads_only(self):
        route = next(r for r in router_mod.router.routes
                     if getattr(r, "path", "") == "/api/assessment/questions/history")
        self.assertEqual(route.methods, {"GET"})
        deps = [d.call for d in route.dependant.dependencies]
        self.assertTrue(any("require_page" in getattr(d, "__qualname__", "") for d in deps), deps)

    def test_every_action_has_a_kind_the_page_words(self):
        self.assertTrue(set(hist.ACTIONS.values()) <= set(hist.KINDS))
        self.assertIn("restored", hist.KINDS)      # an archive row read the other way

    def test_snippet_is_one_line_and_bounded(self):
        self.assertEqual(hist.snippet("  Bir\n  ikki   uch "), "Bir ikki uch")
        self.assertEqual(len(hist.snippet("a" * 500)), hist.SNIPPET)
        self.assertIsNone(hist.snippet("  \n "))

    def test_like_escapes_wildcards(self):
        self.assertEqual(hist._like("5%_a"), "%5\\%\\_a%")

    def test_an_edit_names_its_question_and_its_changes(self):
        q = SimpleNamespace(text="Savol bugun", text_tr={"ru": "Вопрос"}, department="hr", qtype="theory")
        r = hist.row(_log(target_id="7", target_name="Savol kecha",
                          changes=[["text", "Savol kecha", "Savol bugun"], ["broken"]]), {7: q})
        self.assertEqual((r["kind"], r["question_id"], r["exists"]), ("edited", 7, True))
        self.assertEqual((r["text"], r["name"], r["department"]), ("Savol bugun", "Savol kecha", "hr"))
        self.assertEqual(r["changes"], [{"f": "text", "old": "Savol kecha", "new": "Savol bugun"}])
        self.assertIsNone(r["count"])
        self.assertEqual(r["at"], "2026-12-23T09:00:00+05:00")

    def test_an_archive_row_is_read_both_ways(self):
        self.assertEqual(hist.row(_log(action=hist.ARCHIVED, target_id="7", details=[["archived", True]]), {})["kind"], "archived")
        gone = hist.row(_log(action=hist.ARCHIVED, target_id="7", details=[["archived", False]]), {})
        self.assertEqual((gone["kind"], gone["exists"]), ("restored", False))

    def test_an_add_says_how_many_and_which_where_recorded(self):
        new = hist.row(_log(action=hist.ADDED, details=[["department", "kaizen"], ["type", "practical"],
                                                        ["added", 3], ["skipped", 1], ["ids", [4, 5, 6]]]), {})
        self.assertEqual((new["kind"], new["count"], new["ids"]), ("added", 3, [4, 5, 6]))
        self.assertEqual((new["department"], new["qtype"], new["info"]), ("kaizen", "practical", {"skipped": 1}))
        old = hist.row(_log(action=hist.ADDED, details=[["department", "tb"], ["type", "theory"],
                                                        ["added", 12], ["skipped", 0]]), {})
        self.assertEqual((old["count"], old["ids"], old["info"]), (12, [], {}))

    def test_a_system_row_says_its_count_and_source(self):
        r = hist.row(_log(action="assessment.questions_imported", source="system", actor_name="system",
                          details=[["department", "hr"], ["added", 25], ["answered", 2], ["skipped", 0],
                                   ["source", "HR attestatsiya"]]), {})
        self.assertTrue(r["system"])
        self.assertEqual((r["kind"], r["count"]), ("added", 25))
        self.assertEqual(r["info"], {"answered": 2, "source": "HR attestatsiya"})
        moved = hist.row(_log(action="assessment.questions_moved", source="system",
                              details=[["from", "tb"], ["to", "okk"], ["moved", 9]]), {})
        self.assertEqual((moved["kind"], moved["count"], moved["info"]), ("moved", 9, {"from": "tb", "to": "okk"}))
        # «archived: true» of one question is never read as a count
        self.assertIsNone(hist.row(_log(action=hist.ARCHIVED, details=[["archived", True]]), {})["count"])


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class HistoryRead(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.models import ActionLog, AssessmentQuestion
        self.db = self.pg.Session()
        self.db.query(ActionLog).delete()
        self.db.query(AssessmentQuestion).delete()
        self.q1 = AssessmentQuestion(department="kaizen", qtype="practical", text="Lead time qanday qisqaradi?",
                                     text_tr={"ru": "Как сократить время цикла?"}, created_by="Ali Valiyev")
        self.q2 = AssessmentQuestion(department="hr", qtype="theory", text="Mehnat ta'tili necha kun?",
                                     created_by="Ali Valiyev")
        self.db.add_all([self.q1, self.q2])
        self.db.flush()
        t0 = datetime(2026, 12, 10, 9, 0, tzinfo=TK)

        def log(action, at, **kw):
            self.db.add(ActionLog(category="training", action=action, outcome=kw.pop("outcome", "done"),
                                  source=kw.pop("source", "web"), target_kind="assessment_question",
                                  created_at=at, actor_name=kw.pop("actor", "Ali Valiyev"),
                                  actor_role="admin", **kw))
        # an add from before the ids were recorded, and one with them
        log(hist.ADDED, t0, details=[["department", "kaizen"], ["type", "practical"], ["added", 12], ["skipped", 0]])
        log(hist.ADDED, t0 + timedelta(days=1), target_id=str(self.q2.id), target_name="Mehnat ta'tili necha kun?",
            details=[["department", "hr"], ["type", "theory"], ["added", 1], ["skipped", 0], ["ids", [self.q2.id]]])
        log(hist.EDITED, t0 + timedelta(days=2), target_id=str(self.q1.id),
            changes=[["text", "Takt vaqti nima?", "Lead time qanday qisqaradi?"]], actor="Sardor Usmonov")
        log(hist.ARCHIVED, t0 + timedelta(days=3), target_id=str(self.q1.id), details=[["archived", True]])
        log(hist.ARCHIVED, t0 + timedelta(days=4), target_id=str(self.q1.id), details=[["archived", False]])
        log("assessment.questions_imported", t0 + timedelta(days=5), source="system", actor="system",
            details=[["department", "tb"], ["added", 30], ["answered", 0], ["skipped", 0], ["source", "TB hujjati"]])
        # never history: a refused request, a save that changed nothing (stored
        # as SQL NULL and as JSON null), an add whose every line was a duplicate,
        # and another page's action
        log(hist.EDITED, t0 + timedelta(days=6), target_id=str(self.q1.id), outcome="refused",
            changes=[["text", "a", "b"]])
        log(hist.EDITED, t0 + timedelta(days=6), target_id=str(self.q1.id))
        log(hist.EDITED, t0 + timedelta(days=6), target_id=str(self.q1.id), changes=None, details=None)
        log(hist.ADDED, t0 + timedelta(days=6), details=[["department", "hr"], ["type", "theory"], ["added", 0], ["skipped", 4]])
        log("assessment.created", t0 + timedelta(days=6), target_id="1")
        # …nor is a job that found nothing to do
        log("assessment.questions_moved", t0 + timedelta(days=6), source="system", actor="system",
            details=[["from", "tb"], ["to", "okk"], ["moved", 0]])
        log("assessment.questions_imported", t0 + timedelta(days=6), source="system", actor="system",
            details=[["department", "hr"], ["added", 0], ["answered", 0], ["skipped", 14], ["source", "HR"]])
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def call(self, **kw):
        return hist.page(self.db, **kw)

    def test_newest_first_only_what_changed_the_bank(self):
        out = self.call()
        self.assertEqual(out["total"], 6)
        self.assertEqual([r["kind"] for r in out["rows"]],
                         ["added", "restored", "archived", "edited", "added", "added"])
        self.assertTrue(out["rows"][0]["system"])
        self.assertIsNone(out["question"])

    def test_a_row_carries_the_question_as_it_reads_today(self):
        edit = next(r for r in self.call()["rows"] if r["kind"] == "edited")
        self.assertEqual(edit["text"], "Lead time qanday qisqaradi?")
        self.assertEqual(edit["text_tr"], {"ru": "Как сократить время цикла?"})
        self.assertEqual(edit["changes"][0]["old"], "Takt vaqti nima?")

    def test_archived_and_restored_are_two_kinds(self):
        self.assertEqual(self.call(kind="archived")["total"], 1)
        self.assertEqual(self.call(kind="restored")["total"], 1)
        self.assertEqual(self.call(kind="added")["total"], 3)
        with self.assertRaises(ValueError):
            self.call(kind="bogus")

    def test_narrowed_to_one_question(self):
        out = self.call(qid=self.q1.id)
        self.assertEqual([r["kind"] for r in out["rows"]], ["restored", "archived", "edited"])
        self.assertEqual((out["question"]["exists"], out["question"]["created_by"]), (True, "Ali Valiyev"))
        self.assertIsNotNone(out["question"]["created_at"])
        # an add that recorded its questions is found from any of them
        self.assertEqual([r["kind"] for r in self.call(qid=self.q2.id)["rows"]], ["added"])

    def test_a_question_that_is_gone_keeps_the_line_its_rows_kept(self):
        from app.models import ActionLog
        self.db.add(ActionLog(category="training", action=hist.EDITED, outcome="done", source="web",
                              target_kind="assessment_question", target_id="999", target_name="Namuna savol",
                              changes=[["answer", None, "Javob"]], actor_name="Ali Valiyev"))
        self.db.commit()
        out = self.call(qid=999)
        self.assertEqual(out["total"], 1)
        self.assertEqual((out["question"]["exists"], out["question"]["text"]), (False, "Namuna savol"))
        self.assertFalse(out["rows"][0]["exists"])

    def test_period(self):
        self.assertEqual(self.call(date_from="2026-12-11", date_to="2026-12-12")["total"], 2)
        with self.assertRaises(ValueError):
            self.call(date_from="2026-12-12", date_to="2026-12-01")
        with self.assertRaises(ValueError):
            self.call(date_from="12.12.2026")

    def test_search_by_actor_by_an_old_wording_by_todays_text_and_its_translation(self):
        self.assertEqual(self.call(q="sardor")["total"], 1)          # who did it
        self.assertEqual(self.call(q="takt vaqti")["total"], 1)      # a value in the changes
        self.assertEqual(self.call(q="lead time")["total"], 3)       # the question today → its three rows
        self.assertEqual(self.call(q="время цикла")["total"], 3)     # …and by its translation
        self.assertEqual(self.call(q="ta'tili")["total"], 1)         # the line an add kept
        self.assertEqual(self.call(q="100%")["total"], 0)

    def test_paging(self):
        out = self.call(size=4, page=2)
        self.assertEqual((out["total"], len(out["rows"])), (6, 2))
        self.assertEqual([r["kind"] for r in out["rows"]], ["added", "added"])


if __name__ == "__main__":
    unittest.main()
