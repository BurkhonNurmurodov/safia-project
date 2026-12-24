"""deploy/journal_window.py — what a deploy may print of the service's journal."""
import importlib.util
import os
import re
import unittest
from pathlib import Path
from unittest.mock import patch

_PATH = Path(__file__).resolve().parents[2] / "deploy" / "journal_window.py"
_spec = importlib.util.spec_from_file_location("journal_window", _PATH)
jw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(jw)

P = "2026-12-23T14:20:41+0000 box uvicorn[4147561]: "


class StampTests(unittest.TestCase):
    def test_reads_utc_minutes_and_seconds(self):
        self.assertEqual(jw.stamp("2026-12-23 14:20")[0], "2026-12-23 14:20:00 UTC")
        self.assertEqual(jw.stamp("2026-12-23 14:20:05 UTC")[0], "2026-12-23 14:20:05 UTC")
        self.assertEqual(jw.stamp("2026-12-23 14:21")[1] - jw.stamp("2026-12-23 14:20")[1], 60)

    def test_refuses_anything_else(self):
        for bad in ("", "yesterday", "2026-12-23", "2026-13-01 10:00", "2026-12-23 25:00",
                    "2026-12-23 14:20; rm -rf /", "-1 hour"):
            self.assertIsNone(jw.stamp(bad), bad)


class AskTests(unittest.TestCase):
    def test_file_lines(self):
        ask = jw.parse_ask("# note\nsince: 2026-12-23 14:17\nuntil: 2026-12-23 14:52\n"
                           "grep: STALL|QueuePool\nrm: -rf\n")
        self.assertEqual(ask, {"since": "2026-12-23 14:17", "until": "2026-12-23 14:52",
                               "grep": "STALL|QueuePool"})

    def test_inputs_win_over_the_file(self):
        env = {"JOURNAL_SINCE": "2026-12-23 14:00", "JOURNAL_UNTIL": "2026-12-23 15:00"}
        with patch.dict(os.environ, env), patch.object(jw, "_git", return_value="since: x\n"):
            ask, how = jw.the_ask("a" * 40)
        self.assertEqual(ask["since"], "2026-12-23 14:00")
        self.assertIn("Run workflow", how)

    def test_file_counts_only_when_this_commit_changed_it(self):
        clean = {k: "" for k in ("JOURNAL_SINCE", "JOURNAL_UNTIL", "JOURNAL_GREP",
                                 "JOURNAL_FRAMES", "JOURNAL_MAX")}
        text = "since: 2026-12-23 14:17\nuntil: 2026-12-23 14:52\n"
        with patch.dict(os.environ, clean):
            with patch.object(jw, "_git", side_effect=[text, text]):
                self.assertIsNone(jw.the_ask("a" * 40))
            with patch.object(jw, "_git", side_effect=[text, None]):
                self.assertEqual(jw.the_ask("a" * 40)[0]["since"], "2026-12-23 14:17")
            with patch.object(jw, "_git", side_effect=[None]):
                self.assertIsNone(jw.the_ask("a" * 40))


class SelectTests(unittest.TestCase):
    def test_access_lines_go_unless_they_failed(self):
        lines = [P + 'INFO:     127.0.0.1:5 - "GET /api/x?k=1 HTTP/1.1" 200 OK',
                 P + 'INFO:     127.0.0.1:5 - "POST /api/y?k=1 HTTP/1.1" 500 Internal Server Error',
                 P + "[SERVER-STALL] event loop held 269.0 s"]
        kept, n = jw.select(lines)
        self.assertEqual(n["access"], 1)
        self.assertEqual(len(kept), 2)
        self.assertIn("/api/y?…", kept[0])
        self.assertNotIn("k=1", kept[0])

    def test_traceback_frames_go_and_its_message_stays(self):
        lines = [P + "Traceback (most recent call last):",
                 P + '  File "/var/www/production/backend/app/x.py", line 7, in f',
                 P + "    return g()",
                 P + "sqlalchemy.exc.TimeoutError: QueuePool limit of size 5 overflow 10 reached",
                 P + "  busiest thread:",
                 P + "    staff_live.py:10 _notify"]
        kept, n = jw.select(lines)
        self.assertEqual(n["frames"], 2)
        self.assertEqual([jw.message(k) for k in kept],
                         ["Traceback (most recent call last):",
                          "sqlalchemy.exc.TimeoutError: QueuePool limit of size 5 overflow 10 reached",
                          "  busiest thread:", "    staff_live.py:10 _notify"])
        self.assertEqual(len(jw.select(lines, frames="keep")[0]), 6)

    def test_grep_and_limit(self):
        lines = [P + f"line {i} STALL" for i in range(5)] + [P + "other"]
        kept, n = jw.select(lines, grep=re.compile("STALL"), limit=3)
        self.assertEqual((len(kept), n["grep"], n["over"]), (3, 1, 2))


class RedactTests(unittest.TestCase):
    def test_keys_never_reach_the_job_log(self):
        out = jw.redact(P + "sendMessage 123456789:AAH" + "x" * 32 + " Authorization: Bearer abc.def.ghi-123 "
                        "password=hunter22 token: zzzzzzzz")
        for secret in ("AAH" + "x" * 32, "abc.def.ghi-123", "hunter22", "zzzzzzzz"):
            self.assertNotIn(secret, out)
        self.assertLessEqual(len(jw.redact("y" * 5000)), jw.LINE_CHARS)


if __name__ == "__main__":
    unittest.main()
