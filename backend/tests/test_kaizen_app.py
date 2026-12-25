"""The Kaizen app's hourly read (docs/kaizen.md): a good answer replaces the
copy, a failed one keeps it and names why, the key goes in the header alone and
never past a redirect."""
import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from app.services import kaizen_app as ka  # noqa: E402
from tests import pg_scratch  # noqa: E402

OURS = {"id": "seasonal-7", "type": "seasonal-production", "status": "active", "health": "overdue", "iteration_id": 3}
GOOD = {"today": "2026-12-23", "iterations": [{"id": 3, "type": "seasonal-production"}, {"id": 4, "type": "retail"}],
        "projects": [{"id": "kaizen-1", "type": "kaizen", "status": "active", "health": "overdue"}, OURS,
                     {"id": "retail-2", "type": "retail", "status": "active", "health": "in work", "iteration_id": 4}]}


class Server(BaseHTTPRequestHandler):
    answer = (200, GOOD, {})
    seen = []

    def do_GET(self):
        Server.seen.append((self.path, self.headers.get("X-Api-Key")))
        code, body, headers = Server.answer
        self.send_response(code)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write((body if isinstance(body, str) else json.dumps(body)).encode())

    def log_message(self, *a):
        pass


class Reading(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(("127.0.0.1", 0), Server)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.env = mock.patch.dict(os.environ, {ka.ENV_BASE: f"http://127.0.0.1:{cls.srv.server_port}"})
        cls.env.start()

    @classmethod
    def tearDownClass(cls):
        cls.env.stop()
        cls.srv.shutdown()
        cls.srv.server_close()

    def setUp(self):
        Server.answer, Server.seen = (200, GOOD, {}), []

    def code(self, *answer):
        Server.answer = answer
        with self.assertRaises(ka.KaizenError) as e:
            ka.fetch("the-key-1")
        return e.exception.args[0]

    def test_the_key_goes_in_the_header_and_not_past_a_redirect(self):
        self.assertEqual(ka.fetch("the-key-1"), GOOD)
        self.assertEqual(self.code(302, "", {"Location": "/elsewhere"}), "redirect")
        self.assertEqual(Server.seen, [(ka.PATH, "the-key-1")] * 2)

    def test_every_failure_has_its_name(self):
        self.assertEqual(self.code(503, {"code": "off"}, {}), "off")
        self.assertEqual(self.code(503, "<html>", {}), "unavailable")
        self.assertEqual(self.code(401, {}, {}), "unauthorized")
        self.assertEqual(self.code(404, "<html>", {}), "not_found")
        for body in ("<html>", [], {"projects": []}, {"projects": [{"id": 1}], "iterations": []}):
            self.assertEqual(self.code(200, body, {}), "shape")

    def test_only_the_production_cycle_is_served(self):
        projects, iterations = ka.production(GOOD)
        self.assertEqual((projects, [i["id"] for i in iterations]), ([OURS], [3]))
        self.assertEqual(ka.production({}), ([], []))

    def test_only_a_local_address_may_stand_in(self):
        with mock.patch.dict(os.environ, {ka.ENV_BASE: "https://elsewhere.example"}):
            self.assertEqual(ka.endpoint(), ka.HOST + ka.PATH)

    @unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
    def test_a_failed_read_keeps_the_copy(self):
        pg = pg_scratch.ScratchDB()
        try:
            db = pg.Session()
            self.assertEqual(ka.read(db), "no_key")
            self.assertEqual(ka.snapshot(db)["projects"], [])
            with self.assertRaises(ValueError):
                ka.save_key(db, "калит-калит")
            ka.save_key(db, " the-key-1 \n")
            self.assertIsNone(ka.read(db))
            good = ka.snapshot(db)
            self.assertEqual((good["projects"], len(good["iterations"])), ([OURS], 1))
            Server.answer = (500, "", {})
            self.assertEqual(ka.read(db), "unavailable")
            after = ka.snapshot(db)
            self.assertEqual((after["projects"], after["read_at"]), (good["projects"], good["read_at"]))
            self.assertEqual(after["error"], "unavailable")
            db.close()
        finally:
            pg.drop()


if __name__ == "__main__":
    unittest.main()
