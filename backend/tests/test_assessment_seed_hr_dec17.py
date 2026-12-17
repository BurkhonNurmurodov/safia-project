"""The HR attestation import (2026-12-17, `services/assessment_seed_hr_dec17.py`):
every question carries three options, its expected answer is one of them as
the question prints it, and every translation keeps the same shape. Delete
with the module once its flag reads «done»."""
import unittest

from app.services import assessment_seed_hr_dec17 as seed


def _options(text):
    head, _, body = text.partition("\n\n")
    return head, body.split("\n")


class HrAttestationSeed(unittest.TestCase):
    def test_six_theory_questions_for_hr(self):
        self.assertEqual(len(seed.QUESTIONS), 6)
        self.assertEqual((seed.DEPARTMENT, seed.QTYPE), ("hr", "theory"))

    def test_answer_is_an_option_as_printed(self):
        for text, answer, _, _ in seed.QUESTIONS:
            head, opts = _options(text)
            self.assertTrue(head.strip())
            self.assertEqual(len(opts), 3)
            self.assertNotIn("✅", text)
            self.assertTrue(answer.startswith("Тўғри жавоб: "))
            self.assertIn(answer.split(": ", 1)[1], opts)

    def test_translations_keep_the_shape(self):
        for text, answer, text_tr, answer_tr in seed.QUESTIONS:
            self.assertEqual(set(text_tr), {"uz", "ru", "en"})
            self.assertEqual(set(answer_tr), {"uz", "ru", "en"})
            key = _options(text)[1].index(answer.split(": ", 1)[1])
            for lang in text_tr:
                _, opts = _options(text_tr[lang])
                self.assertEqual(len(opts), 3)
                self.assertEqual(answer_tr[lang].split(": ", 1)[1], opts[key])


if __name__ == "__main__":
    unittest.main()
