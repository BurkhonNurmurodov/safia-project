"""The Android app's repeated failure reports are one message (25 Dec 2026: a
phone short of memory sent a DM for every stop of its page engine).

    ./venv/bin/python -m unittest tests.test_boot_report_repeats
"""
from __future__ import annotations

import os
import unittest
from unittest import mock

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

DEVICE = "Safia IMS 1.8.3 (pages 4.1028.0 downloaded) · Xiaomi M2003J15SC · Android 12 (API 31)"
STAGE = "Android app · page engine stopped"


class BootReportRepeats(unittest.TestCase):
    def setUp(self):
        from app.routers import boot
        self.boot = boot
        boot._RECENT.clear()
        boot._BOOT_SEEN.clear()
        self.addCleanup(boot._RECENT.clear)
        self.addCleanup(boot._BOOT_SEEN.clear)
        self.bot = mock.MagicMock()
        self.bot.send_message.return_value.message_id = 7
        self.now = 1_000_000.0
        for p in (mock.patch.object(boot, "bot", self.bot),
                  mock.patch.object(boot, "_recipients", lambda: [1]),
                  mock.patch.object(boot.time, "time", lambda: self.now)):
            p.start()
            self.addCleanup(p.stop)

    def post(self, what="didCrash=false · priority=2", facts="", device=DEVICE, stage=STAGE):
        details = f"{device}\n\n{what}" + (f"\n\n{facts}" if facts else "")
        return self.boot.boot_report(self.boot.BootReport(stage=stage, details=details))

    def test_repeats_fold_into_the_first_message(self):
        self.post(facts="memory: 300 MB free")
        for i in range(40):                    # past the 20-a-minute throttle
            self.assertTrue(self.post(facts=f"memory: {i} MB free")["ok"])
        self.assertEqual(self.bot.send_message.call_count, 1)
        self.assertEqual(self.bot.edit_message_text.call_count, 1)   # not 40 edits at once
        self.now += 11
        self.post()
        text = self.bot.edit_message_text.call_args.args[0]
        self.assertIn("Repeated 41×", text)
        self.assertIn("300 MB free", text)

    def test_other_failures_and_phones_are_told_apart(self):
        self.post()
        self.post(device=DEVICE.replace("M2003J15SC", "Other"))
        self.post(stage="Android app · crash", what="NullPointerException\n\tat A")
        self.post(stage="Android app · crash", what="NullPointerException\n\tat B")
        self.assertEqual(self.bot.send_message.call_count, 4)

    def test_a_new_message_after_the_hour(self):
        self.post()
        self.now += 3600
        self.post()
        self.assertEqual(self.bot.send_message.call_count, 2)

    def test_an_undelivered_report_is_not_remembered(self):
        from fastapi import HTTPException
        self.bot.send_message.side_effect = RuntimeError("telegram down")
        with self.assertRaises(HTTPException):
            self.post()
        self.bot.send_message.side_effect = None
        self.post()
        self.assertEqual(self.bot.send_message.call_count, 2)

    def test_a_pressed_report_is_never_folded(self):
        self.post(stage="boot")
        self.post(stage="boot")
        self.assertEqual(self.bot.send_message.call_count, 2)


if __name__ == "__main__":
    unittest.main()
