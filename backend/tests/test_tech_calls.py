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
        self.assertEqual(tc._apply(c, {"status": "todo", "technologist": None, "token": "t1", "offered": 3}), [])
        self.assertEqual(c.offered, 3)
        t1 = {"id": "a", "given_name": "Ali", "family_name": "V"}
        self.assertEqual(tc._apply(c, {"status": "todo", "technologist": t1}), [("tech_call_assigned", "")])
        self.assertEqual(c.offered, 0)                    # somebody has it
        self.assertEqual(tc._apply(c, {"status": "todo", "technologist": t1}), [])   # same again: nothing
        self.assertEqual(tc._apply(c, {"status": "in_progress"}), [("tech_call_started", "")])
        t2 = {"id": "b", "given_name": "Bek", "family_name": "S"}
        self.assertEqual(tc._apply(c, {"technologist": t2}), [("tech_call_reassigned", "")])
        self.assertEqual(tc._apply(c, {"status": "done", "note": "ok"}), [("tech_call_done", "ok")])
        self.assertEqual(c.note, "ok")
        self.assertEqual(tc._apply(c, {"status": "todo"}), [("tech_call_reopened", "")])
        self.assertEqual(c.token, "t1")

    def test_a_reply_is_told_and_outlives_a_reassignment(self):
        t1 = {"id": "a", "given_name": "Ali", "family_name": "V"}
        t2 = {"id": "b", "given_name": "Bek", "family_name": "S"}
        c = TechCall(status="todo", technologist=t1)
        said = {"status": "todo", "technologist": t1, "note": "10 minut"}
        self.assertEqual(tc._apply(c, said, said_at=tc._now()), [("tech_call_reply", "10 minut")])
        self.assertEqual(tc._apply(c, said), [])          # the poll repeats it: not a new reply
        self.assertEqual(tc._apply(c, said, said_at=tc._now()), [("tech_call_reply", "10 minut")])  # said again
        moved = {"status": "todo", "technologist": t2, "note": None}
        self.assertEqual(tc._apply(c, moved, said_at=tc._now()), [("tech_call_reassigned", "")])
        self.assertEqual((c.note, c.note_by["given_name"]), ("10 minut", "Ali"))   # still Ali's words
        # A poll with a new person and new words cannot say whose they are.
        self.assertEqual(tc._apply(c, {"technologist": t1, "note": "keldim"}), [("tech_call_reassigned", "keldim")])
        self.assertEqual(c.note_by["given_name"], "")

    def test_refusal_code(self):
        code = lambda **k: tc.refused_code(TechCall(**k))  # noqa: E731
        self.assertEqual(code(send_state="failed", send_error="invalid: problem: too short"), "invalid")
        self.assertEqual(code(send_state="failed", send_error="no_key"), "no_key")
        self.assertEqual(code(send_state="failed", send_error="forbidden: This key has no access to calls:urgent"), "urgent")
        self.assertEqual(code(send_state="failed", send_error="forbidden: Unknown or switched-off X-Api-Key"), "forbidden")
        self.assertIsNone(code(send_state="failed", send_error="timeout: x"))
        self.assertIsNone(code(send_state="pending", send_error="invalid: x"))

    def test_photo_parts(self):
        heic = b"\0\0\0\x18ftypheic" + b"\0" * 40
        self.assertEqual(tc._part(heic, 3), (heic, "heic", "image/heic"))
        with self.assertRaises(tc.CallError) as e:
            tc._part(heic, 0.00001)
        self.assertEqual(e.exception.code, "too_big")
        with self.assertRaises(tc.CallError) as e:
            tc._part(b"not a picture", 3)
        self.assertEqual(e.exception.code, "bad_type")

    def test_the_form_is_read_again_after_a_clock_mark(self):
        reads = []
        key, load = ("x", "test"), lambda: reads.append(1) or len(reads)
        self.addCleanup(tc._cache.pop, key, None)
        self.assertEqual(tc._cached(key, 100, load), 1)
        self.assertEqual(tc._cached(key, 100, load), 1)   # kept inside its five minutes
        self.assertEqual(tc._cached(key, 0, load), 2)     # a mark has passed since


if __name__ == "__main__":
    unittest.main()
