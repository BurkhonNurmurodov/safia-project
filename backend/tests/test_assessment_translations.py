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

    def _retranslate(self, translations):
        module = SimpleNamespace(FLAG="assessment_tr_test_cases_v1", LANGS=("uz_cyrl", "ru", "en"),
                                 TRANSLATIONS=translations)
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.dict("sys.modules", {"app.services.assessment_tr_kaizen_cases_dec11": module}), \
                mock.patch("app.services.action_log.record_system"):
            import app.services as pkg
            with mock.patch.object(pkg, "assessment_tr_kaizen_cases_dec11", module, create=True):
                startup.retranslate_kaizen_cases()
        self.db.expire_all()

    def test_the_retranslation_replaces_only_a_stale_translation(self):
        """2026-12-11: the Kaizen cases edited after their translations were
        written get new ones — REPLACING the old, but only the old as read from
        production: a translation corrected by hand since, or a text edited
        again, is left; a drawn copy of the old text keeps the old one."""
        old_tr = {"uz_cyrl": "Эски", "ru": "Старый", "en": "Old"}
        old_ans = {"ru": "Старый ответ"}
        fpj = lambda d: _fp(__import__("json").dumps(d, sort_keys=True, ensure_ascii=False))
        stale = AssessmentQuestion(department="kaizen", qtype="practical", text="Yangi matn", answer="Yangi javob",
                                   text_tr=old_tr, answer_tr=old_ans)
        by_hand = AssessmentQuestion(department="kaizen", qtype="practical", text="Ikkinchi matn",
                                     text_tr={"ru": "Исправлено вручную"})
        again = AssessmentQuestion(department="kaizen", qtype="practical", text="Yana tahrirlangan",
                                   text_tr=old_tr)
        self.db.add_all([stale, by_hand, again])
        self.db.commit()
        a = Assessment(candidate_id=self.cand.id)
        self.db.add(a)
        self.db.flush()
        drawn_new = AssessmentItem(assessment_id=a.id, position=1, question_id=stale.id, department="kaizen",
                                   qtype="practical", text="Yangi matn", answer="Yangi javob",
                                   text_tr=old_tr, answer_tr=old_ans)
        drawn_old = AssessmentItem(assessment_id=a.id, position=2, question_id=stale.id, department="kaizen",
                                   qtype="practical", text="Eski matn", answer="Eski javob",
                                   text_tr=old_tr, answer_tr=old_ans)
        self.db.add_all([drawn_new, drawn_old])
        self.db.commit()
        new_tr = {"uz_cyrl": "Янги матн", "ru": "Новый текст", "en": "New text"}
        new_ans = {"uz_cyrl": "Янги жавоб", "ru": "Новый ответ", "en": "New answer"}
        self._retranslate({
            stale.id: (_fp("Yangi matn"), fpj(old_tr), new_tr, _fp("Yangi javob"), fpj(old_ans), new_ans),
            by_hand.id: (_fp("Ikkinchi matn"), fpj(old_tr), {"ru": "Второй"}, None, None, None),
            again.id: (_fp("Tahrirlangan"), fpj(old_tr), {"ru": "Не то"}, None, None, None),
        })
        q = {x.id: x for x in self.db.query(AssessmentQuestion).all()}
        self.assertEqual(q[stale.id].text_tr, new_tr)
        self.assertEqual(q[stale.id].answer_tr, new_ans)
        self.assertEqual(q[by_hand.id].text_tr, {"ru": "Исправлено вручную"})   # corrected by hand: kept
        self.assertEqual(q[again.id].text_tr, old_tr)                          # text edited again: kept
        items = {x.position: x for x in self.db.query(AssessmentItem).all()}
        self.assertEqual((items[1].text_tr, items[1].answer_tr), (new_tr, new_ans))  # a copy of the new text
        self.assertEqual((items[2].text_tr, items[2].answer_tr), (old_tr, old_ans))  # a copy of the old one
        # runs once
        self._retranslate({stale.id: (_fp("Yangi matn"), fpj(new_tr), {"ru": "Третий"}, None, None, None)})
        self.assertEqual(self.db.get(AssessmentQuestion, stale.id).text_tr, new_tr)

    def _spell(self, fixes):
        module = SimpleNamespace(FLAG="assessment_test_spelling_v1", FIXES=fixes)
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.dict("sys.modules", {"app.services.assessment_spelling_kaizen_dec11": module}), \
                mock.patch("app.services.action_log.record_system"):
            import app.services as pkg
            with mock.patch.object(pkg, "assessment_spelling_kaizen_dec11", module, create=True):
                startup.fix_kaizen_case_spelling()
        self.db.expire_all()

    def test_the_spelling_fix_corrects_only_the_text_it_was_written_for(self):
        """2026-12-11: the Latin originals' slips corrected — only where the text
        (or answer) is still the one read from production; the translations and
        a drawn copy are left; once."""
        tr = {"ru": "Перевод"}
        q = AssessmentQuestion(department="kaizen", qtype="practical", text="mahsulot tuti", answer="muddatI",
                               text_tr=tr)
        moved = AssessmentQuestion(department="kaizen", qtype="practical", text="boshqa matn")
        self.db.add_all([q, moved])
        self.db.commit()
        a = Assessment(candidate_id=self.cand.id)
        self.db.add(a)
        self.db.flush()
        self.db.add(AssessmentItem(assessment_id=a.id, position=1, question_id=q.id, department="kaizen",
                                   qtype="practical", text="mahsulot tuti", answer="muddatI"))
        self.db.commit()
        self._spell({
            q.id: (_fp("mahsulot tuti"), "mahsulot turi", _fp("muddatI"), "muddatni"),
            moved.id: (_fp("eski matn"), "tuzatilgan", None, None),
        })
        got = self.db.get(AssessmentQuestion, q.id)
        self.assertEqual((got.text, got.answer, got.text_tr), ("mahsulot turi", "muddatni", tr))
        self.assertEqual(got.updated_by, "Imlo tuzatish (tizim, 2026-12-11)")
        self.assertEqual(self.db.get(AssessmentQuestion, moved.id).text, "boshqa matn")   # edited since: left
        self.assertEqual(self.db.query(AssessmentItem).one().text, "mahsulot tuti")      # a sitting keeps its copy
        self._spell({q.id: (_fp("mahsulot turi"), "yana", None, None)})                  # runs once
        self.assertEqual(self.db.get(AssessmentQuestion, q.id).text, "mahsulot turi")


if __name__ == "__main__":
    unittest.main()
