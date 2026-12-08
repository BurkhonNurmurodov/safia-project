"""«Nomzodlarni baholash» — a bank question and its expected answer may carry
their TRANSLATIONS into the other UI languages (2026-12-08, `text_tr` /
`answer_tr`). The original stays as written; a reader whose language has no
entry reads it.

What is pinned: the cleaning of a translations map (the four languages only,
blanks dropped, nothing → None); a draw copies the translations onto the
sitting with the text; an edit without the keys leaves them alone; and the
one-shot that translated the Kaizen and Production questions writes only
where the question is still the text it was translated from, fills a drawn
copy only where it IS that text, never overwrites, and runs once.
"""
import hashlib
import unittest
from types import SimpleNamespace
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from sqlalchemy import text

from app import startup
from app.models import AppSetting, Assessment, AssessmentCandidate, AssessmentItem, AssessmentQuestion
from app.services import assessment as rules


def _fp(t):
    return hashlib.sha256((t or "").encode("utf-8")).hexdigest()[:16]


class CleanTrTest(unittest.TestCase):
    def test_four_languages_only_trimmed_blanks_dropped(self):
        got = rules.clean_tr({"ru": "  Вопрос \r\n два ", "en": "", "uz": None, "de": "Frage",
                              "uz_cyrl": "Савол"}, 2000)
        self.assertEqual(got, {"ru": "Вопрос \n два", "uz_cyrl": "Савол"})

    def test_nothing_left_is_none(self):
        self.assertIsNone(rules.clean_tr({"ru": "  ", "en": ""}, 2000))
        self.assertIsNone(rules.clean_tr(None, 2000))
        self.assertIsNone(rules.clean_tr("ru", 2000))

    def test_cut_to_the_limit(self):
        self.assertEqual(rules.clean_tr({"en": "x" * 50}, 10), {"en": "x" * 10})


# Enough for one draw (rules.BLOCKS).
BANK = ([("kaizen", "theory")] * 2 + [("kaizen", "practical")] * 4
        + [("production", "theory")] * 2 + [("production", "practical")] * 4
        + [("tb", "theory")] * 3 + [("hr", "theory")] * 3 + [("okk", "theory")] * 3)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class TranslationsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        self.db = self.pg.Session()
        self.db.execute(text("TRUNCATE assessment_items, assessments, assessment_candidates, "
                             "assessment_questions RESTART IDENTITY CASCADE"))
        self.db.execute(text("DELETE FROM app_settings WHERE key LIKE 'assessment_tr_%'"))
        self.db.commit()
        self.cand = AssessmentCandidate(full_name="Test Nomzod")
        self.db.add(self.cand)
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_a_draw_copies_the_translations(self):
        from app.routers import assessment as r
        with mock.patch.object(startup, "SessionLocal", self.pg.Session):
            startup.add_assessment_ticket_numbers()
        for i, (dept, qtype) in enumerate(BANK):
            self.db.add(AssessmentQuestion(department=dept, qtype=qtype, text=f"savol {i}", answer=f"javob {i}",
                                           text_tr={"ru": f"вопрос {i}"}, answer_tr={"en": f"answer {i}"}))
        self.db.commit()
        a = Assessment(candidate_id=self.cand.id)
        self.db.add(a)
        self.db.flush()
        r._draw_into(self.db, a)
        self.db.commit()
        items = self.db.query(AssessmentItem).filter(AssessmentItem.assessment_id == a.id).all()
        self.assertEqual(len(items), 20)
        for it in items:
            n = it.text.split()[-1]
            self.assertEqual(it.text_tr, {"ru": f"вопрос {n}"})
            self.assertEqual(it.answer_tr, {"en": f"answer {n}"})
            self.assertEqual(r._item_dict(it)["text_tr"], {"ru": f"вопрос {n}"})

    def _seed(self, translations):
        module = SimpleNamespace(FLAG="assessment_tr_test_v1", LANGS=("uz_cyrl", "ru", "en"),
                                 TRANSLATIONS=translations)
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.dict("sys.modules", {"app.services.assessment_tr_kaizen_production_dec08": module}), \
                mock.patch("app.services.action_log.record_system"):
            import app.services as pkg
            with mock.patch.object(pkg, "assessment_tr_kaizen_production_dec08", module, create=True):
                startup.seed_assessment_translations()
        self.db.expire_all()

    def test_the_one_shot_writes_only_what_is_still_its_text(self):
        same = AssessmentQuestion(department="kaizen", qtype="theory", text="Savol bir", answer="Javob bir")
        edited = AssessmentQuestion(department="kaizen", qtype="theory", text="Savol ikki (tahrirlangan)")
        mine = AssessmentQuestion(department="production", qtype="theory", text="Savol uch", answer="Javob uch",
                                  text_tr={"ru": "Свой перевод"})
        self.db.add_all([same, edited, mine])
        self.db.commit()
        a = Assessment(candidate_id=self.cand.id)
        self.db.add(a)
        self.db.flush()
        copy_same = AssessmentItem(assessment_id=a.id, position=1, question_id=same.id, department="kaizen",
                                   qtype="theory", text="Savol bir", answer="Javob bir")
        copy_old = AssessmentItem(assessment_id=a.id, position=2, question_id=same.id, department="kaizen",
                                  qtype="theory", text="Savol bir (eski)", answer="Javob bir")
        self.db.add_all([copy_same, copy_old])
        self.db.commit()
        ru = {"uz_cyrl": "Савол бир", "ru": "Вопрос один", "en": "Question one"}
        ans = {"uz_cyrl": "Жавоб бир", "ru": "Ответ один", "en": "Answer one"}
        self._seed({
            same.id: (_fp("Savol bir"), ru, _fp("Javob bir"), ans),
            edited.id: (_fp("Savol ikki"), {"ru": "Вопрос два"}, None, None),
            mine.id: (_fp("Savol uch"), {"ru": "Вопрос три"}, _fp("Javob uch"), {"ru": "Ответ три"}),
            999: (_fp("yo'q"), {"ru": "нет"}, None, None),
        })
        q = {x.id: x for x in self.db.query(AssessmentQuestion).all()}
        self.assertEqual(q[same.id].text_tr, ru)
        self.assertEqual(q[same.id].answer_tr, ans)
        self.assertIsNone(q[edited.id].text_tr)                     # edited since: left alone
        self.assertEqual(q[mine.id].text_tr, {"ru": "Свой перевод"})  # never overwritten
        self.assertEqual(q[mine.id].answer_tr, {"ru": "Ответ три"})
        items = {x.position: x for x in self.db.query(AssessmentItem).all()}
        self.assertEqual(items[1].text_tr, ru)                      # the copy IS that text
        self.assertEqual(items[1].answer_tr, ans)
        self.assertIsNone(items[2].text_tr)                          # a copy of an older text
        self.assertEqual(items[2].answer_tr, ans)                    # …whose answer is the same
        self.assertTrue(self.db.query(AppSetting).filter(AppSetting.key == "assessment_tr_test_v1").first())
        # runs once: a second boot changes nothing, even with new translations
        self._seed({same.id: (_fp("Savol bir"), {"ru": "Другое"}, None, None)})
        self.assertEqual(self.db.get(AssessmentQuestion, same.id).text_tr, ru)


if __name__ == "__main__":
    unittest.main()
