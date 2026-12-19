"""«Attestatsiya» — how learn's records are read (`attest_sync.normalise`) and
what the page makes of them (`attest_board` states and readiness). The real
answer's field names were not sent, so these pin the reading of every shape
the card's test may meet; no database is touched."""
import os
import unittest
from datetime import date

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from app.services import attest_board as ab  # noqa: E402
from app.services import attest_sync as sync  # noqa: E402


def t(section, level, passed, attempts=1, score=None, max_score=None):
    return {"section": section, "level": level, "passed": passed, "attempts": attempts,
            "score": score, "max_score": max_score, "last_at": None, "test": None}


class Verdicts(unittest.TestCase):
    def test_words_both_ways(self):
        for v in ("сдал", "Passed", "true", True, 1):
            self.assertIs(sync.as_passed(v), True, v)
        for v in ("не сдал", "НЕ СДАЛ", "failed", False, 0):
            self.assertIs(sync.as_passed(v), False, v)
        for v in ("не сдавал", None, "", 5):
            self.assertIsNone(sync.as_passed(v), v)

    def test_numbers_and_days(self):
        self.assertEqual(sync.as_num("85%"), 85.0)
        self.assertEqual(sync.as_num("7,5"), 7.5)
        self.assertIsNone(sync.as_num(True))
        self.assertEqual(sync.as_day("2026-12-01T10:30:00"), date(2026, 12, 1))
        self.assertEqual(sync.as_day("01.12.2026"), date(2026, 12, 1))
        self.assertIsNone(sync.as_day("yesterday"))


class Normalise(unittest.TestCase):
    def test_flat_records(self):
        rows, fields, missing = sync.normalise([
            {"full_name": "Karimov  Anvar", "position": "konditer", "level": "1-2 years", "section": "Food safety",
             "test_name": "HACCP", "best_score": 17, "max_score": 20, "status": "сдал", "attempts": 2,
             "last_attempt_at": "2026-12-01", "department": "8121 Холодный цех"},
        ])
        self.assertEqual(missing, [])
        self.assertEqual(fields["name"], "full_name")
        self.assertEqual(fields["passed"], "status")
        r = rows[0]
        self.assertEqual((r["name"], r["level"], r["section"]), ("Karimov Anvar", "1_2_years", "food_safety"))
        self.assertEqual((r["passed"], r["attempts"], r["score"]), (True, 2, 17.0))

    def test_nested_tests_carry_the_person(self):
        rows, _, missing = sync.normalise([
            {"fio": "B", "department": "7416", "tests": [
                {"section": "sap", "best_score": 40, "passed": False, "attempts": 3},
                {"section": "kaizen", "best_score": 90, "passed": True, "attempts": 1},
            ]},
        ])
        self.assertEqual(missing, [])
        self.assertEqual([(r["name"], r["section"], r["passed"]) for r in rows],
                         [("B", "sap", False), ("B", "kaizen", True)])
        self.assertTrue(all(r["department"] == "7416" for r in rows))

    def test_a_test_not_taken_is_kept(self):
        rows, _, _ = sync.normalise([
            {"full_name": "C", "section": "sap", "status": "не сдавал", "attempts": 0, "best_score": None},
        ])
        self.assertEqual(len(rows), 1)
        self.assertIsNone(rows[0]["passed"])
        self.assertFalse(ab.taken({**rows[0]}))

    def test_missing_fields_are_named_not_guessed(self):
        _, _, missing = sync.normalise([{"full_name": "D", "section": "sap", "attempts": 2}])
        self.assertEqual(missing, ["passed_or_score"])
        _, _, missing = sync.normalise([{"section": "sap", "passed": True}])
        self.assertIn("person", missing)


class States(unittest.TestCase):
    def test_section_state(self):
        self.assertEqual(ab.state([t("sap", "1_month", True), t("sap", "6_months", False, 3)]), "fail")
        self.assertEqual(ab.state([t("sap", "1_month", True)]), "pass")
        self.assertEqual(ab.state([t("sap", "1_month", None, 1, 12)]), "open")
        self.assertEqual(ab.state([t("sap", "1_month", None, 0)]), "none")

    def test_percent(self):
        self.assertEqual(ab.pct(t("sap", "1_month", True, 1, 17, 20)), 85.0)
        self.assertEqual(ab.pct(t("sap", "1_month", True, 1, 85)), 85.0)
        self.assertIsNone(ab.pct(t("sap", "1_month", True, 1, 170)))


class Readiness(unittest.TestCase):
    LEVELS = {"1_2_years": ["kaizen", "sap"], "leader": ["management", "kaizen"]}

    def person(self, position, tests):
        return {"key": "n:X", "name": "X", "employee_id": None, "position": position, "tests": tests,
                "cell_id": None, "cell_code": None, "unit_id": None, "factory_id": None, "shift": None,
                "department": None}

    def test_konditer_complete_at_1_2_years_is_ready_to_lead(self):
        p = self.person("konditer", [t("kaizen", "1_2_years", True), t("sap", "1_2_years", True)])
        self.assertEqual(ab.readiness(p, self.LEVELS), (True, False))

    def test_one_section_missing_is_not_ready(self):
        p = self.person("konditer", [t("kaizen", "1_2_years", True)])
        self.assertEqual(ab.readiness(p, self.LEVELS), (False, False))

    def test_a_failed_test_anywhere_is_not_ready(self):
        # the cell that said «0 passed» and still named a successor
        p = self.person("konditer", [t("kaizen", "1_2_years", True), t("sap", "1_2_years", True),
                                     t("sap", "1_month", False, 3)])
        self.assertEqual(ab.readiness(p, self.LEVELS), (False, False))

    def test_leader_complete_at_leader_is_ready_to_be_a_brigadir(self):
        p = self.person("lider", [t("management", "leader", True), t("kaizen", "leader", True)])
        self.assertEqual(ab.readiness(p, self.LEVELS), (False, True))

    def test_summary_reads_first_try(self):
        p = self.person("konditer", [t("kaizen", "1_2_years", True, 1), t("sap", "1_2_years", True, 2)])
        s = ab.summary(p, self.LEVELS)
        self.assertTrue(s["sections"]["kaizen"]["first_try"])
        self.assertFalse(s["sections"]["sap"]["first_try"])
        self.assertEqual(s["state"], "pass")


if __name__ == "__main__":
    unittest.main()
