"""«Texnolog chaqirish» (services/tech_calls.py): the module's spelling of our
cell codes, the Uzbek phone rule, and which changes DM the leader."""
import os
import unittest

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from app.models import TechCall  # noqa: E402
from app.services import tech_calls as tc  # noqa: E402


class TechCalls(unittest.TestCase):
    def test_codes_match_exactly_else_without_leading_zeros_once(self):
        theirs = ["811", "812", "6732", "0110", "110"]
        self.assertEqual(tc.match_code("6732", theirs), "6732")
        self.assertEqual(tc.match_code("0811", theirs), "811")
        self.assertEqual(tc.match_code("0110", theirs), "0110")   # exact wins
        self.assertIsNone(tc.match_code("110", ["0110", "00110"]))  # two answer: no guess
        self.assertIsNone(tc.match_code("0612", theirs))

    def test_phone_is_uzbek_only(self):
        self.assertEqual(tc.norm_phone("90 123-45-67"), "+998901234567")
        self.assertEqual(tc.norm_phone("+998 (90) 123 45 67"), "+998901234567")
        self.assertIsNone(tc.norm_phone("+7 701 000 0000"))
        self.assertIsNone(tc.norm_phone("12345"))

    def test_events_follow_the_change(self):
        c = TechCall()
        self.assertEqual(tc._apply(c, {"status": "todo", "technologist": None, "token": "t1"}), [])
        t1 = {"id": "a", "given_name": "Ali", "family_name": "V"}
        self.assertEqual(tc._apply(c, {"status": "todo", "technologist": t1}), ["tech_call_assigned"])
        self.assertEqual(tc._apply(c, {"status": "todo", "technologist": t1}), [])   # same again: nothing
        self.assertEqual(tc._apply(c, {"status": "in_progress"}), ["tech_call_started"])
        t2 = {"id": "b", "given_name": "Bek", "family_name": "S"}
        self.assertEqual(tc._apply(c, {"technologist": t2}), ["tech_call_reassigned"])
        self.assertEqual(tc._apply(c, {"status": "done", "note": "ok"}), ["tech_call_done"])
        self.assertEqual(c.note, "ok")
        self.assertEqual(tc._apply(c, {"status": "todo"}), ["tech_call_reopened"])
        self.assertEqual(c.token, "t1")


if __name__ == "__main__":
    unittest.main()
