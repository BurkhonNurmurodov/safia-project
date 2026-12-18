"""The test world's outbound guard (app/test_world_proc.outbound_refusal,
docs/test-profiles.md): its process reaches the AI providers, Telegram chats
of accounts holding a test profile, and the proof archive channel for media
only — nothing else, no real person."""
import json
import unittest
from unittest import mock

from app import test_world, test_world_proc as twp

HOLDER = 111
STRANGER = 222
ARCHIVE = "-100500"
TG = "https://api.telegram.org/bot123:abc/"


class OutboundGuard(unittest.TestCase):
    def setUp(self):
        fake = test_world.Ids(plants=(1,), units=(9000001,), tids=(HOLDER,))
        self.p1 = mock.patch.object(test_world, "ids", return_value=fake)
        self.p2 = mock.patch.object(twp, "_archive_chat", return_value=ARCHIVE)
        self.p1.start()
        self.p2.start()

    def tearDown(self):
        self.p1.stop()
        self.p2.stop()

    def _send(self, method, chat):
        return twp.outbound_refusal(TG + method, json.dumps({"chat_id": chat, "text": "x"}).encode())

    def test_the_holder_is_reached(self):
        self.assertIsNone(self._send("sendMessage", HOLDER))

    def test_nobody_else_is(self):
        self.assertIsNotNone(self._send("sendMessage", STRANGER))

    def test_a_multipart_send_is_judged_by_its_chat(self):
        body = (b'--b\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n'
                + str(STRANGER).encode() + b'\r\n--b--')
        self.assertIsNotNone(twp.outbound_refusal(TG + "sendPhoto", body))

    def test_the_archive_takes_media_only(self):
        self.assertIsNone(self._send("sendPhoto", int(ARCHIVE)))
        self.assertIsNotNone(self._send("sendMessage", int(ARCHIVE)))

    def test_no_archive_configured_refuses_it(self):
        with mock.patch.object(twp, "_archive_chat", return_value=None):
            self.assertIsNotNone(self._send("sendPhoto", int(ARCHIVE)))

    def test_ai_passes_and_outside_systems_do_not(self):
        self.assertIsNone(twp.outbound_refusal("https://api.anthropic.com/v1/messages", b"{}"))
        self.assertIsNotNone(twp.outbound_refusal("https://safia.verifix.com/b/x", b"{}"))
        self.assertIsNotNone(twp.outbound_refusal("https://sheets.googleapis.com/v4/x", None))


if __name__ == "__main__":
    unittest.main()
