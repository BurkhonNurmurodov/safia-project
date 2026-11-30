"""The external read API: its key wall and the closed day's clock parser."""
import unittest
from datetime import date, datetime
from types import SimpleNamespace

from fastapi import HTTPException

from app.routers import ext_api


def _req(**headers):
    return SimpleNamespace(headers=headers, client=SimpleNamespace(host="203.0.113.9"),
                           url=SimpleNamespace(path="/api/ext/v1/cells"))


class ExtApiTest(unittest.TestCase):
    def test_no_token_is_refused_before_the_database(self):
        for req in (_req(), _req(authorization="Basic abc")):
            with self.assertRaises(HTTPException) as e:
                ext_api._client(req, None)
            self.assertEqual(e.exception.status_code, 401)

    def test_a_live_token_is_never_throttled(self):
        # ten wrong tokens on an address (typed, or shared by two systems) must
        # not lock out the live token behind it; wrong ones still wait
        from unittest import mock
        from app.services import ops_door
        ip = "198.51.100.7"
        req = lambda key: SimpleNamespace(headers={"x-api-key": key, "cf-connecting-ip": ip}, client=None,
                                          url=SimpleNamespace(path="/api/ext/v1/cells"))
        tokens_exist = SimpleNamespace(query=lambda *a: SimpleNamespace(first=lambda: 1))
        live = SimpleNamespace(owner_name="Logistika", owner_tid=1, name="logistics")
        try:
            for _ in range(ops_door.BAD_LIMIT):
                ops_door.note_bad(ip)
            with mock.patch.object(ext_api.api_tokens, "use",
                                   side_effect=lambda db, v: live if v == "sfx_good" else None), \
                    mock.patch.object(ext_api.api_tokens, "reaches", return_value=True):
                self.assertEqual(ext_api._client(req("sfx_good"), tokens_exist), "Logistika · logistics")
                with self.assertRaises(HTTPException) as e:
                    ext_api._client(req("sfx_wrong"), tokens_exist)
                self.assertEqual(e.exception.status_code, 429)
        finally:
            ops_door._BAD.pop(ip, None)

    def test_containers_need_a_stated_capacity(self):
        from decimal import Decimal
        row = {"plan_qty": 3339, "uom": "kg", "cap_yellow": Decimal("20.0000"), "cap_round": 12.5, "cap_box": None}
        self.assertEqual(ext_api._containers(row), {"yellow": {"capacity": 20.0, "count": 167},
                                                    "round": {"capacity": 12.5, "count": 268}})
        self.assertEqual(ext_api._containers({"plan_qty": None, "cap_grey": 8}),
                         {"grey": {"capacity": 8.0, "count": None}})
        self.assertEqual(ext_api._containers({"plan_qty": 10}), {})

    def test_token_state(self):
        from datetime import timedelta, timezone
        from app.services import api_tokens
        now = datetime(2026, 11, 11, tzinfo=timezone.utc)
        row = SimpleNamespace(revoked_at=None, expires_at=now + timedelta(days=1))
        self.assertEqual(api_tokens.state(row, now), "active")
        row.expires_at = now
        self.assertEqual(api_tokens.state(row, now), "expired")
        row.revoked_at = now
        self.assertEqual(api_tokens.state(row, now), "revoked")

    def test_manual_says_the_same_in_every_language(self):
        from app.services import ext_api_manual as m
        for lang in m.LANGS:
            self.assertEqual(set(m._S[lang]), set(m._S["en"]), lang)
            for part in (None, *m.PARTS):
                self.assertEqual(len(m.manual(lang, part)["blocks"]), len(m.manual("en", part)["blocks"]))
        self.assertEqual(m.manual("xx")["lang"], "ru")
        # each tab's manual names its own endpoints only; the whole one names all four
        heads = lambda part: [b["text"] for b in m.manual("en", part)["blocks"] if b["type"] == "heading" and b["text"].startswith("GET ")]
        self.assertEqual(heads("equipment"), ["GET /equipment"])
        self.assertNotIn("GET /equipment", heads("production"))
        self.assertEqual(len(heads(None)), 4)

    def test_stored_clock(self):
        d = date(2026, 11, 7)
        self.assertEqual(ext_api._stored_clock(d, "07:59 - 16:59 (8.47)"),
                         (datetime(2026, 11, 7, 7, 59), datetime(2026, 11, 7, 16, 59)))
        # a night shift leaves the next morning
        self.assertEqual(ext_api._stored_clock(d, "20:01 - 08:03 (11.1)")[1],
                         datetime(2026, 11, 8, 8, 3))
        self.assertEqual(ext_api._stored_clock(d, "X"), (None, None))
        self.assertEqual(ext_api._stored_clock(d, None), (None, None))
        self.assertEqual(ext_api._ts(datetime(2026, 11, 7, 7, 59)), "2026-11-07T07:59+05:00")

    def test_equipment_says_what_the_manual_says(self):
        from app.services import ext_api_manual as m
        # the manual documents exactly the columns the door sends, in its order
        self.assertEqual([f for f, _t, _k in m._FIELDS["equipment"]], list(ext_api.EQUIPMENT_FIELDS))
        row = SimpleNamespace(**{k: "" for k in ext_api.EQUIPMENT_FIELDS})
        row.id, row.name_doc, row.status = 7, "Food Mixer", "c"
        out = ext_api._equipment(row)
        self.assertEqual((out["id"], out["name_doc"], out["status"], out["serial"]), (7, "Food Mixer", "c", None))

    def test_the_page_reference_covers_every_endpoint_of_its_api(self):
        from app.services import api_tokens, ext_api_manual as m
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            for part, eps in api_tokens.APIS.items():
                r = m.reference(lang, part)
                self.assertEqual([e["path"] for e in r["endpoints"]], list(eps))
                self.assertTrue(all(f["text"] for e in r["endpoints"] for g in e["groups"] for f in g["fields"]))
        eq = m.reference("en", "equipment")
        self.assertEqual([f["name"] for f in eq["endpoints"][0]["groups"][0]["fields"]], list(ext_api.EQUIPMENT_FIELDS))
        self.assertEqual((eq["params"], [e["status"] for e in eq["errors"]]), ([], ["401", "403", "429"]))

    def test_every_ext_route_is_in_the_registry(self):
        from app.services import api_tokens
        ends = {r.path.rsplit("/", 1)[-1] for r in ext_api.router.routes}
        self.assertEqual(ends, set(api_tokens.ENDPOINT_API))
        self.assertEqual(set(api_tokens.APIS), set(__import__("app.services.ext_api_manual",
                                                               fromlist=["PARTS"]).PARTS))

    def test_a_token_reaches_only_its_endpoints_under_its_owners_tabs(self):
        from unittest import mock
        from app.services import api_tokens as at
        legacy = SimpleNamespace(owner_key=None, endpoints=None)
        self.assertEqual(at.endpoints_of(legacy), at.LEGACY_ENDPOINTS)
        with mock.patch.object(at, "_legacy_tabs", return_value=tuple(at.APIS)):   # an owner's
            self.assertTrue(at.reaches(None, legacy, "production"))
            self.assertFalse(at.reaches(None, legacy, "equipment"))
        with mock.patch.object(at, "_legacy_tabs", return_value=()):               # anyone else's
            self.assertFalse(at.reaches(None, legacy, "production"))
        row = SimpleNamespace(owner_key="top-manager:5", endpoints=["cells", "equipment"])
        with mock.patch.object(at, "tabs_for_key", return_value=("production",)):
            self.assertTrue(at.reaches(None, row, "cells"))
            self.assertFalse(at.reaches(None, row, "production"))    # not chosen
            self.assertFalse(at.reaches(None, row, "equipment"))     # tab taken away
            self.assertFalse(at.reaches(None, row, "nope"))
        self.assertEqual(at.clean_endpoints(["equipment", "cells", "x"], ["production"]), ["cells"])

    def test_the_door_refuses_an_endpoint_the_token_does_not_open(self):
        from unittest import mock
        req = SimpleNamespace(headers={"x-api-key": "sfx_good"}, client=None,
                              url=SimpleNamespace(path="/api/ext/v1/equipment"))
        live = SimpleNamespace(owner_name="3D", owner_tid=1, name="factory")
        with mock.patch.object(ext_api.api_tokens, "use", return_value=live), \
                mock.patch.object(ext_api.api_tokens, "reaches", return_value=False):
            with self.assertRaises(HTTPException) as e:
                ext_api._client(req, None)
        self.assertEqual(e.exception.status_code, 403)
        self.assertEqual(e.exception.detail["code"], "no_endpoint")

if __name__ == "__main__":
    unittest.main()
