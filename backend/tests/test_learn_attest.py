"""learn.safiabakery.uz's attestation scores — the connection test reads an
answer whose shape is not known yet (docs/attestation.md). These pin that it
finds the records wherever they sit, profiles every field, refuses a filter
learn did not name, sends the key in the header only and never follows a
redirect."""
import json
import os
import threading
import unittest
from datetime import date
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from app.services import learn_attest as la  # noqa: E402

RECORDS = [
    {"full_name": "A", "position": "konditer", "level": "1_2_years", "department": "0611",
     "tests": [{"section": "kaizen", "best_score": 85, "passed": True, "attempts": 2}]},
    {"full_name": "B", "position": "lider", "level": "leader", "department": "7416",
     "tests": [{"section": "sap", "best_score": 40, "passed": False, "attempts": 3}]},
]


class Shape(unittest.TestCase):
    def test_bare_list(self):
        records, meta, where = la.split(RECORDS)
        self.assertEqual(len(records), 2)
        self.assertEqual((meta, where), ({}, None))

    def test_object_with_data_and_pagination(self):
        body = {"data": RECORDS, "total": 2, "updated_at": "2026-12-19T10:00:00",
                "pagination": {"page": 1, "pages": 1}}
        records, meta, where = la.split(body)
        self.assertEqual((len(records), where), (2, "data"))
        self.assertEqual(meta["total"], 2)
        self.assertEqual(meta["pagination.page"], 1)

    def test_object_under_an_unusual_key(self):
        records, _meta, where = la.split({"ok": True, "attestations": RECORDS})
        self.assertEqual((len(records), where), (2, "attestations"))

    def test_not_json_records(self):
        with self.assertRaises(la.LearnError):
            la.split("nope")

    def test_profile(self):
        rows = {r["field"]: r for r in la.profile(RECORDS)}
        self.assertEqual(rows["position"]["values"], [["konditer", 1], ["lider", 1]])
        self.assertEqual(rows["tests[].best_score"]["min"], 40)
        self.assertEqual(rows["tests[].best_score"]["max"], 85)
        self.assertEqual(rows["tests[].passed"]["filled"], 2)
        self.assertIn("list", rows["tests"]["kinds"])


class Filters(unittest.TestCase):
    def test_named_values_pass(self):
        self.assertEqual(la.filters(position="konditer", level="1_2_years", section="kaizen",
                                    date_from=date(2026, 12, 1), date_to=date(2026, 12, 19)),
                         {"position": "konditer", "level": "1_2_years", "section": "kaizen",
                          "from": "2026-12-01", "to": "2026-12-19"})

    def test_unknown_value_refused(self):
        with self.assertRaises(ValueError):
            la.filters(position="konditr")
        with self.assertRaises(ValueError):
            la.filters(date_from=date(2026, 12, 2), date_to=date(2026, 12, 1))


class _Learn(BaseHTTPRequestHandler):
    seen: list = []

    def do_GET(self):  # noqa: N802
        _Learn.seen.append((self.path, self.headers.get("x-api-key")))
        if self.headers.get("x-api-key") != "k-123456789":
            return self._send(401, {"detail": "Invalid API key"})
        if "redirect" in self.path:
            self.send_response(302)
            self.send_header("Location", "https://elsewhere.example/")
            self.end_headers()
            return None
        body = RECORDS[:1] if "position=konditer" in self.path else {"data": RECORDS, "total": 2}
        return self._send(200, body)

    def _send(self, status, body):
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *a):
        pass


class Live(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(("127.0.0.1", 0), _Learn)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.srv.server_port}{la.PATH}"

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def _run(self, key):
        cfg = {"url": self.url, "key_set": True, "key_readable": True, "key": key}
        stored = {}
        with mock.patch.object(la, "URL", self.url), mock.patch.object(la, "config", return_value=cfg), \
                mock.patch.object(la, "_put", side_effect=lambda db, k, v: stored.__setitem__(k, v)):
            out = la.run_test(mock.MagicMock(), actor="t")
        return out, stored

    def test_connected(self):
        _Learn.seen.clear()
        out, stored = self._run("k-123456789")
        self.assertEqual(out["verdict"], "ok")
        all_, example = out["steps"]
        self.assertEqual((all_["total"], all_["records_at"], all_["meta"]), (2, "data", {"total": 2}))
        self.assertEqual(len(all_["samples"]), 2)
        self.assertEqual((example["total"], example["narrowed"]), (1, True))
        self.assertIn(la.K_LAST_TEST, stored)
        # The key travels in the header, never in the address.
        self.assertTrue(all("k-123456789" not in p for p, _k in _Learn.seen))
        self.assertTrue(all(k == "k-123456789" for _p, k in _Learn.seen))

    def test_refused_key(self):
        out, _ = self._run("wrong-key-1")
        self.assertEqual(out["verdict"], "unauthorized")
        self.assertEqual(out["steps"][0]["message"], "Invalid API key")

    def test_redirect_not_followed(self):
        with mock.patch.object(la, "URL", self.url + "/redirect"):
            with self.assertRaises(la.LearnError) as cm:
                la.call("k-123456789")
        self.assertEqual(cm.exception.code, "redirect")


if __name__ == "__main__":
    unittest.main()
