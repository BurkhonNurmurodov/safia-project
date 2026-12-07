"""One shared address must never shut its people out (2026-12-07).

The plant and the office each reach the platform from ONE public address — the
office's 12 people as one, the plant's hundreds as one. On 2026-12-07 the speed
limit (v4.787.0) counted requests per address and shut the office out; the
operator: «We can't let it happen again». These fail the commit gate the day
something counts a whole address again:

  * no middleware refuses by address (the speed limit stays unregistered);
  * the login's per-IP throttle counts REFUSED sign-ins only — a busy shift
    start signing in from one address is never throttled.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_no_address_shut_out
"""
from __future__ import annotations

import os
import unittest
from unittest import mock

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

OFFICE = "203.0.113.7"


def _request():
    from starlette.requests import Request
    return Request({"type": "http", "method": "POST", "path": "/api/auth/web/login",
                    "headers": [], "client": (OFFICE, 1)})


class NoAddressShutOut(unittest.TestCase):
    def setUp(self):
        from app import web_auth
        web_auth._ip_hits.clear()
        self.addCleanup(web_auth._ip_hits.clear)

    def test_no_middleware_refuses_by_address(self):
        from app.main import app
        names = [f"{m.cls.__module__}.{m.cls.__name__}" for m in app.user_middleware]
        self.assertFalse([n for n in names if n.startswith("app.speed_limit")],
                         "a middleware that counts a whole address is registered again")

    def test_refusals_still_throttle(self):
        from fastapi import HTTPException
        from app import web_auth
        from app.routers import web_login

        db = mock.MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None   # unknown name
        body = web_login.LoginBody(username="nobody", password="x")
        codes = []
        for _ in range(web_auth._IP_MAX_TRIES + 1):
            with self.assertRaises(HTTPException) as e:
                web_login.web_login(body, _request(), db)
            codes.append(e.exception.status_code)
        self.assertEqual(codes[:-1], [401] * web_auth._IP_MAX_TRIES)
        self.assertEqual(codes[-1], 429)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class BusyAddressSignsIn(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app import web_auth
        web_auth._ip_hits.clear()
        self.addCleanup(web_auth._ip_hits.clear)

    def test_a_shift_start_from_one_address_is_never_throttled(self):
        from app import web_auth
        from app.models import Manager, RoleProfile
        from app.routers import web_login

        db = self.pg.Session()
        db.add(Manager(id=931, name="Unit 931", archived=False))
        p = RoleProfile(role="leader", name="Shift Start", manager_id=931)
        db.add(p)
        db.flush()
        cred = web_auth.ensure_login(db, f"leader:{p.id}")
        web_auth.set_password(cred, "right-pass-1")
        db.commit()

        body = web_login.LoginBody(username=cred.username, password="right-pass-1")
        for _ in range(web_auth._IP_MAX_TRIES * 2):          # far past the throttle's count
            out = web_login.web_login(body, _request(), db)
            self.assertEqual(out["status"], "approved")
        self.assertFalse(web_auth.ip_throttled(OFFICE))
        db.close()


if __name__ == "__main__":
    unittest.main()
