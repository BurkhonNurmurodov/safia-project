"""The speed limit and THE client-address rule (`app/speed_limit`, 2026-12-07).
No database.

    ./venv/bin/python -m unittest tests.test_speed_limit
"""
from __future__ import annotations

import asyncio
import json
import time
import unittest
from unittest import mock

import jwt

from app import speed_limit as sl
from app.config import settings

CF_EDGE = "172.68.10.20"          # inside 172.64.0.0/13 — a Cloudflare edge
CLIENT = "198.51.100.7"
OFFICE = "203.0.113.50"


def _scope(path="/api/x", real_ip=CLIENT, cf=None, token=None, init=None, client=None):
    headers = []
    if real_ip is not None:
        headers.append((b"x-real-ip", real_ip.encode()))
    if cf is not None:
        headers.append((b"cf-connecting-ip", cf.encode()))
    if token is not None:
        headers.append((b"authorization", f"Bearer {token}".encode()))
    if init is not None:
        headers.append((b"x-telegram-init-data", init.encode()))
    s = {"type": "http", "method": "GET", "path": path, "headers": headers}
    if client is not None:
        s["client"] = (client, 1234)
    return s


def _token(**extra) -> str:
    return jwt.encode({"sub": "1", "role": "admin", "exp": int(time.time()) + 600, **extra},
                      settings.secret_key, algorithm=settings.algorithm)


class ClientIpTest(unittest.TestCase):
    def test_cloudflare_header_believed_only_from_cloudflare(self):
        self.assertEqual(sl.client_ip(_scope(real_ip=CF_EDGE, cf=CLIENT)), CLIENT)
        # A direct connection that writes the header itself is read as itself —
        # it can neither walk past the limit nor point it at somebody else.
        self.assertEqual(sl.client_ip(_scope(real_ip=CLIENT, cf=OFFICE)), CLIENT)

    def test_a_header_that_is_not_an_address_is_ignored(self):
        self.assertEqual(sl.client_ip(_scope(real_ip=CF_EDGE, cf="x" * 9000)), CF_EDGE)

    def test_socket_peer_without_nginx(self):
        self.assertEqual(sl.client_ip(_scope(real_ip=None, client="127.0.0.1")), "127.0.0.1")
        self.assertEqual(sl.client_ip(_scope(real_ip=None)), "")

    def test_ipv6_edge(self):
        self.assertEqual(sl.client_ip(_scope(real_ip="2606:4700::1", cf="2001:db8::5")), "2001:db8::5")


class LimitTest(unittest.TestCase):
    def setUp(self):
        sl.reset()
        p = mock.patch.object(sl, "_notify")
        self.notify = p.start()
        self.addCleanup(p.stop)

    def _run(self, n, now=1000.0, **kw):
        """n requests spread over 30 s; the last verdict."""
        out = 0
        for i in range(n):
            out = sl.check(_scope(**kw), now=now + i * 30.0 / max(n, 1))
        return out

    def test_api_without_a_session_blocks_past_the_limit(self):
        self.assertEqual(self._run(sl.API_LIMIT), 0)
        self.assertEqual(sl.check(_scope(), now=1031.0), sl.BLOCK_SECONDS)
        self.notify.assert_called_once()
        # Still blocked a minute later, for any path…
        self.assertGreater(sl.check(_scope(path="/"), now=1090.0), 0)
        # …and let in again once the block ends.
        self.assertEqual(sl.check(_scope(), now=1031.0 + sl.BLOCK_SECONDS + 1), 0)

    def test_slow_requests_never_block(self):
        for i in range(sl.API_LIMIT * 3):
            self.assertEqual(sl.check(_scope(), now=1000.0 + i * 1.0), 0)   # one a second

    def test_pages_have_the_higher_limit(self):
        self.assertEqual(self._run(sl.ANY_LIMIT, path="/zagruzka"), 0)
        self.assertEqual(sl.check(_scope(path="/zagruzka"), now=1031.0), sl.BLOCK_SECONDS)

    def test_signed_requests_are_never_counted_nor_refused(self):
        tok = _token()
        self.assertEqual(self._run(sl.API_LIMIT * 5, token=tok), 0)
        # A blocked address: its signed-in people still get through.
        self._run(sl.API_LIMIT + 1)
        self.assertGreater(sl.check(_scope(), now=1040.0), 0)
        self.assertEqual(sl.check(_scope(token=tok), now=1040.0), 0)

    def test_a_forged_token_is_not_a_session(self):
        forged = jwt.encode({"sub": "1"}, "not-our-key", algorithm="HS256")
        self.assertEqual(self._run(sl.API_LIMIT, token=forged), 0)
        self.assertEqual(sl.check(_scope(token=forged), now=1031.0), sl.BLOCK_SECONDS)

    def test_a_demo_token_is_a_session(self):
        from app.demo_mode import demo_key
        demo = jwt.encode({"sub": "1", "exp": int(time.time()) + 600}, demo_key(),
                          algorithm=settings.algorithm)
        self.assertEqual(self._run(sl.API_LIMIT * 3, token=demo), 0)

    def test_junk_init_data_is_not_a_session(self):
        self._run(sl.API_LIMIT, init="user=1&hash=00")
        self.assertEqual(sl.check(_scope(init="user=1&hash=00"), now=1031.0), sl.BLOCK_SECONDS)

    def test_keyed_paths_and_build_files_are_not_counted(self):
        for path in ("/assets/index-abc.js", "/bot/webhook", "/api/ext/v1/cells",
                     "/api/ovens/collector/push", "/api/ops/ask", "/api/android/latest", "/health"):
            self.assertEqual(self._run(sl.ANY_LIMIT + 50, path=path), 0, path)

    def test_this_machine_and_the_allow_list_are_never_counted(self):
        self.assertEqual(self._run(sl.API_LIMIT * 2, real_ip="127.0.0.1"), 0)
        with mock.patch.object(settings, "speed_limit_allow", "203.0.113.0/24"):
            self.assertEqual(self._run(sl.API_LIMIT * 2, real_ip=OFFICE), 0)

    def test_addresses_are_counted_apart_and_ipv6_by_its_64(self):
        self._run(sl.API_LIMIT + 1)
        self.assertEqual(sl.check(_scope(real_ip=OFFICE), now=1031.0), 0)
        sl.reset()
        for i in range(sl.API_LIMIT + 1):     # one machine walking its /64
            v = sl.check(_scope(real_ip=f"2001:db8:1:2::{i + 1:x}"), now=1000.0 + i * 0.1)
        self.assertEqual(v, sl.BLOCK_SECONDS)

    def test_a_spoofed_cloudflare_header_blocks_the_connection_not_the_victim(self):
        self._run(sl.API_LIMIT + 1, real_ip=CLIENT, cf=OFFICE)
        self.assertEqual(sl.check(_scope(real_ip=CF_EDGE, cf=OFFICE), now=1031.0), 0)


class MiddlewareTest(unittest.TestCase):
    def setUp(self):
        sl.reset()
        p = mock.patch.object(sl, "_notify")
        p.start()
        self.addCleanup(p.stop)

    def _call(self, path):
        sent = []

        async def app(scope, receive, send):
            await send({"type": "http.response.start", "status": 200, "headers": []})
            await send({"type": "http.response.body", "body": b"ok"})

        async def send(msg):
            sent.append(msg)

        asyncio.run(sl.SpeedLimitMiddleware(app)(_scope(path=path), None, send))
        return sent

    def test_refusal_is_json_on_the_api_and_a_page_elsewhere(self):
        self.assertEqual(self._call("/api/x")[0]["status"], 200)
        sl._blocked[CLIENT] = time.monotonic() + 600
        api = self._call("/api/x")
        self.assertEqual(api[0]["status"], 429)
        self.assertIn((b"content-type", b"application/json"), api[0]["headers"])
        self.assertEqual(json.loads(api[1]["body"])["code"], "too_fast")
        page = self._call("/")
        self.assertEqual(page[0]["status"], 429)
        self.assertIn(b"Too many requests", page[1]["body"])


if __name__ == "__main__":
    unittest.main()
