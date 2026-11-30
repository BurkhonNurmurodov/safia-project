"""The demo brigadir from Telegram (docs/demo-brigadir.md): the real worker's
forwarder sends an approved member's Telegram sign-in to the demo process
with the member mark, answers a waiting one itself, and leaves everybody else
— a bad signature, a non-member, a forged mark — to the real handler."""
import asyncio
import hashlib
import hmac
import json
import os
import time
import unittest
from unittest import mock
from urllib.parse import urlencode

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

TOKEN = "123456:test-token"


def _init_data(user_id: int, token: str = TOKEN) -> str:
    params = {"auth_date": str(int(time.time())), "query_id": "q",
              "user": json.dumps({"id": user_id, "first_name": "A"})}
    check = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    params["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(params)


def _run(body: dict, route, extra_headers=()):
    from app import demo_world_proc as proc
    seen = {"real": None, "forwarded": None}

    async def real_app(scope, receive, send):
        msg = await receive()
        seen["real"] = msg.get("body")
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"{}"})

    async def fake_forward(scope, raw, send, member=False):
        seen["forwarded"] = member
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"{}"})

    raw = json.dumps(body).encode()
    sent = []

    async def receive():
        return {"type": "http.request", "body": raw, "more_body": False}

    async def send(msg):
        sent.append(msg)

    scope = {"type": "http", "method": "POST", "path": "/api/auth/webapp",
             "headers": [(b"content-type", b"application/json"), *extra_headers]}
    with mock.patch("app.services.demo_world.member_route", route), \
         mock.patch.object(proc, "_forward", fake_forward), \
         mock.patch("app.config.settings.telegram_bot_token", TOKEN):
        asyncio.run(proc.DemoWorldMiddleware(real_app)(scope, receive, send))
    return seen, sent


class DemoTelegramRoute(unittest.TestCase):
    def test_approved_member_goes_to_the_demo_marked(self):
        seen, _ = _run({"init_data": _init_data(77)}, lambda tid: "demo" if tid == 77 else None)
        self.assertIs(seen["forwarded"], True)
        self.assertIsNone(seen["real"])

    def test_waiting_member_is_told_it_waits(self):
        seen, sent = _run({"init_data": _init_data(77)}, lambda tid: "pending")
        self.assertIsNone(seen["forwarded"])
        self.assertIsNone(seen["real"])
        self.assertEqual(json.loads(sent[-1]["body"])["status"], "pending")

    def test_everybody_else_reaches_the_real_handler(self):
        seen, _ = _run({"init_data": _init_data(78)}, lambda tid: None)
        self.assertIsNone(seen["forwarded"])
        self.assertIn(b"init_data", seen["real"])

    def test_a_bad_signature_never_asks_the_list(self):
        asked = []
        seen, _ = _run({"init_data": _init_data(77, token="999:other")},
                       lambda tid: asked.append(tid) or "demo")
        self.assertEqual(asked, [])
        self.assertIsNone(seen["forwarded"])

    def test_the_member_mark_is_never_passed_through(self):
        from app.demo_world_proc import MEMBER_HEADER
        captured = {}

        class Resp:
            status_code = 200
            headers = mock.Mock(multi_items=lambda: [])

            async def aiter_raw(self):
                yield b"{}"

            async def aclose(self):
                pass

        class Client:
            def build_request(self, method, path, headers, content):
                captured["headers"] = headers
                return object()

            async def send(self, req, stream):
                return Resp()

        from app import demo_world_proc as proc

        async def go():
            async def ensure():
                return True
            sent = []

            async def send(m):
                sent.append(m)
            scope = {"type": "http", "method": "GET", "path": "/api/x", "headers":
                     [(MEMBER_HEADER.encode(), b"1"), (b"authorization", b"Bearer t")]}
            with mock.patch.object(proc, "_ensure", ensure), \
                 mock.patch.object(proc, "_http", lambda: Client()):
                await proc._forward(scope, b"", send)
        asyncio.run(go())
        self.assertNotIn(MEMBER_HEADER, [k.lower() for k, _ in captured["headers"]])


if __name__ == "__main__":
    unittest.main()
