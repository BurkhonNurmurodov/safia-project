"""The 14 HR questions' translations of 2026-12-17 (`services/assessment_tr_hr_dec17.py`).

TEMPORARY with its module: delete this test together with it once
`startup.translate_hr_questions`' flag reads «done».
"""

import re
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
from app.services import assessment_tr_hr_dec17 as tr

CYRILLIC = re.compile(r"[А-Яа-яЁёЎўҚқҒғҲҳ]")
PREFIX = {"uz": "Toʻgʻri javob: ", "ru": "Правильный ответ: ", "en": "Correct answer: "}


class HrTranslationsTest(unittest.TestCase):
    def test_fourteen_distinct_questions(self):
        self.assertEqual([e[0] for e in tr.TRANSLATIONS], list(range(1, 15)))
        self.assertEqual(len({e[1] for e in tr.TRANSLATIONS}), 14)
        for e in tr.TRANSLATIONS:
            self.assertRegex(e[1], r"^[0-9a-f]{16}$")
            self.assertRegex(e[3], r"^[0-9a-f]{16}$")

    def test_every_language_keeps_the_four_options_and_its_key(self):
        for n, _, text_tr, _, answer_tr in tr.TRANSLATIONS:
            self.assertEqual(set(text_tr), set(tr.LANGS), n)
            self.assertEqual(set(answer_tr), set(tr.LANGS), n)
            keys = set()
            for lang in tr.LANGS:
                head, _, body = text_tr[lang].partition("\n\n")
                self.assertTrue(head.strip(), (n, lang))
                opts = body.split("\n")
                self.assertEqual([o[:3] for o in opts], ["A) ", "B) ", "C) ", "D) "], (n, lang))
                answer = answer_tr[lang]
                self.assertTrue(answer.startswith(PREFIX[lang]), (n, lang))
                picked = answer[len(PREFIX[lang]):]
                self.assertIn(picked, opts, (n, lang))
                keys.add(picked[0])
            self.assertEqual(len(keys), 1, n)  # one key letter in every language

    def test_the_script_of_each_language(self):
        for n, _, text_tr, _, answer_tr in tr.TRANSLATIONS:
            for lang in ("uz", "en"):
                self.assertIsNone(CYRILLIC.search(text_tr[lang] + answer_tr[lang]), (n, lang))
            self.assertIsNotNone(CYRILLIC.search(text_tr["ru"]), n)
            self.assertNotIn("'", text_tr["uz"] + answer_tr["uz"], n)  # ʻ / ʼ, never a bare quote

    def test_fingerprint_folds_whitespace_and_case(self):
        self.assertEqual(tr.fingerprint("KPI  nima\n uchun?"), tr.fingerprint("kpi nima uchun?"))
        self.assertNotEqual(tr.fingerprint("KPI nima uchun?"), tr.fingerprint("KPI nima uchun"))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class TranslateHrQuestionsTest(unittest.TestCase):
    """`startup.translate_hr_questions` over a stand-in module: found by the
    folded text's fingerprint among HR's questions only, never overwriting,
    a drawn copy filled only where it IS that text, once."""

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

    def tearDown(self):
        self.db.close()

    def _run(self, translations):
        module = SimpleNamespace(FLAG="assessment_tr_hr_test_v1", DEPARTMENT="hr", LANGS=("uz", "ru", "en"),
                                 fold=tr.fold, fingerprint=tr.fingerprint, TRANSLATIONS=translations)
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.dict("sys.modules", {"app.services.assessment_tr_hr_dec17": module}), \
                mock.patch("app.services.action_log.record_system"):
            import app.services as pkg
            with mock.patch.object(pkg, "assessment_tr_hr_dec17", module, create=True):
                startup.translate_hr_questions()
        self.db.expire_all()

    def test_writes_only_what_is_still_its_text(self):
        fp = tr.fingerprint
        same = AssessmentQuestion(department="hr", qtype="theory", text="Савол  бир\n\nA) ...",
                                  answer="Жавоб бир")
        edited = AssessmentQuestion(department="hr", qtype="theory", text="Савол икки (таҳрирланган)")
        mine = AssessmentQuestion(department="hr", qtype="theory", text="Савол уч", answer="Жавоб уч",
                                  text_tr={"ru": "Свой перевод"})
        other = AssessmentQuestion(department="kaizen", qtype="theory", text="Савол бир A) ...")
        self.db.add_all([same, edited, mine, other])
        cand = AssessmentCandidate(full_name="Test Nomzod")
        self.db.add(cand)
        self.db.commit()
        a = Assessment(candidate_id=cand.id)
        self.db.add(a)
        self.db.flush()
        self.db.add_all([
            AssessmentItem(assessment_id=a.id, position=1, question_id=same.id, department="hr",
                           qtype="theory", text="Савол бир\n\nA) ...", answer="Жавоб бир"),
            AssessmentItem(assessment_id=a.id, position=2, question_id=same.id, department="hr",
                           qtype="theory", text="Савол бир (эски)", answer="Жавоб бир"),
        ])
        self.db.commit()
        t1 = {"uz": "Savol bir", "ru": "Вопрос один", "en": "Question one"}
        a1 = {"uz": "Javob bir", "ru": "Ответ один", "en": "Answer one"}
        self._run((
            (1, fp("савол бир A) ..."), t1, fp("жавоб бир"), a1),
            (2, fp("Савол икки"), {"ru": "Вопрос два"}, fp(""), {"ru": "-"}),
            (3, fp("Савол уч"), {"ru": "Вопрос три"}, fp("Жавоб уч"), {"ru": "Ответ три"}),
        ))
        q = {x.id: x for x in self.db.query(AssessmentQuestion).all()}
        self.assertEqual(q[same.id].text_tr, t1)                     # spaces and case folded
        self.assertEqual(q[same.id].answer_tr, a1)
        self.assertIsNone(q[edited.id].text_tr)                       # edited since: left alone
        self.assertEqual(q[mine.id].text_tr, {"ru": "Свой перевод"})  # never overwritten
        self.assertEqual(q[mine.id].answer_tr, {"ru": "Ответ три"})
        self.assertIsNone(q[other.id].text_tr)                        # another department
        items = {x.position: x for x in self.db.query(AssessmentItem).all()}
        self.assertEqual(items[1].text_tr, t1)                        # the copy IS that text
        self.assertEqual(items[1].answer_tr, a1)
        self.assertIsNone(items[2].text_tr)                           # a copy of an older text
        self.assertEqual(items[2].answer_tr, a1)                      # …whose answer is the same
        self.assertTrue(self.db.query(AppSetting).filter(AppSetting.key == "assessment_tr_hr_test_v1").first())
        # runs once: a second boot changes nothing
        self._run(((2, fp("Савол икки (таҳрирланган)"), {"ru": "Другое"}, fp(""), {}),))
        self.assertIsNone(self.db.get(AssessmentQuestion, edited.id).text_tr)


if __name__ == "__main__":
    unittest.main()
