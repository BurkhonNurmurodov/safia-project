"""The external read API: its key wall and the closed day's clock parser."""
import unittest
from datetime import date, datetime
from types import SimpleNamespace

from fastapi import HTTPException

from app.routers import ext_api


def _req(**headers):
    return SimpleNamespace(headers=headers, client=SimpleNamespace(host="203.0.113.9"),
                           scope={"client": ("203.0.113.9", 0)},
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
        req = lambda key: SimpleNamespace(headers={"x-api-key": key}, client=None,
                                          scope={"headers": [(b"x-real-ip", ip.encode())]},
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
        # each tab's manual names its own endpoints only; the whole one names all five
        heads = lambda part: [b["text"] for b in m.manual("en", part)["blocks"] if b["type"] == "heading" and b["text"].startswith("GET ")]
        self.assertEqual(heads("equipment"), ["GET /equipment"])
        self.assertNotIn("GET /equipment", heads("production"))
        self.assertEqual(len(heads(None)), 5)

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

    def test_equipment_follows_the_register(self):
        from unittest import mock
        from app.routers import equipment
        from app.services import ext_api_manual as m
        # the door sends the register's own columns, and the manual documents them, in that order
        self.assertEqual(ext_api.EQUIPMENT_FIELDS, ("id", *equipment.FIELDS, *equipment.DERIVED))
        self.assertEqual([f for f, _t, _k in m._rows("equipment")], list(ext_api.EQUIPMENT_FIELDS))
        row = SimpleNamespace(**{k: "" for k in ("id", *equipment.FIELDS)})
        row.id, row.name_doc, row.status = 7, "Food Mixer", "c"
        out = ext_api._equipment(row, {})
        self.assertEqual((out["id"], out["name_doc"], out["status"], out["serial"]), (7, "Food Mixer", "c", None))
        self.assertEqual((out["cell_brigadir"], out["cell_leader"]), (None, None))
        # a linked row carries its cell's brigadir and leader today, by the platform's names
        row.cell_code = "9412, 9423"
        by_code = {"9412": {"id": 1, "brigadir": "Niyozov Izzatilla", "leader": "Niyozov Izzatilla X"},
                   "9423": {"id": 2, "brigadir": "Olishev Islom", "leader": None}}
        out = ext_api._equipment(row, by_code)
        self.assertEqual((out["cell_code"], out["cell_brigadir"], out["cell_leader"]),
                         ("9412, 9423", "Niyozov Izzatilla, Olishev Islom", "Niyozov Izzatilla X"))
        # a column the register gains is listed at once, in the general words until its own are written
        with mock.patch.object(ext_api, "EQUIPMENT_FIELDS", (*ext_api.EQUIPMENT_FIELDS, "room")):
            for lang in m.LANGS:
                eq = m.reference(lang, "equipment")["endpoints"][0]["groups"][0]["fields"]
                self.assertEqual((eq[-1]["name"], eq[-1]["text"]), ("room", m._S[lang]["f_eq_any"]))

    def test_every_endpoint_says_what_the_manual_says(self):
        # each answer's keys are the manual's rows, in its order: a field added to an
        # endpoint without its words (or words without the field) fails here
        from unittest import mock
        from app.services import ext_api_manual as m, pp_containers
        names = lambda sec: [n for f, _t, _k in m._rows(sec) for n in f.split(", ")]

        class Q:                                    # db.query(…)[.filter(…)].all()
            def __init__(self, rows): self.rows = rows
            def filter(self, *a): return self
            def all(self): return self.rows
        db = lambda rows: SimpleNamespace(query=lambda *a: Q(rows))
        day = "2026-11-09"
        cell = SimpleNamespace(id=1, verifix_code="9422", sap_code="A2894", wc_group="A")
        line = {"work_center": "A2894", "wc_group": "A", "sap_code": "100", "name": "Non", "uom": "шт",
                "plan_qty": 10, "actual_qty": 8, "total_labor": 30, **{c: 5 for c in pp_containers.CONTAINERS}}
        with mock.patch.object(ext_api, "_cells", return_value=[(cell, 5, "Ali")]), \
                mock.patch("app.routers.production._build_dashboard", return_value={"rows": [line]}), \
                mock.patch.object(ext_api.zagruzka_source, "wc_group_labor", return_value={}), \
                mock.patch.object(ext_api.zagruzka_source, "cell_labor", return_value={(1, day): (30, 24)}), \
                mock.patch.object(ext_api.live_day, "is_live", return_value=False):
            c = ext_api.cells(date=day, db=db([SimpleNamespace(id=5, name="Aripova", shift=1)]))["cells"][0]
            p = ext_api.production(date=day, cell=None, db=None)["cells"][0]
            a = ext_api.attendance(date=day, cell=None, db=db([SimpleNamespace(
                manager_id=5, worker_name="Ali", job_title="Pekar", verifix_code="9422",
                clock_in_out="07:59 - 16:59 (8.47)")]))["cells"][0]
        self.assertEqual(list(c), names("cells"))
        self.assertEqual(list(p), names("production"))
        self.assertEqual(list(p["skus"][0]), names("sku"))
        self.assertEqual(list(a) + list(a["workers"][0]), names("attendance"))
        # every container type the door sends is named in each language's words
        self.assertEqual(sorted(p["skus"][0]["containers"]), sorted(pp_containers.keys()))
        for lang in m.LANGS:
            self.assertEqual([k for k in pp_containers.keys() if k not in m._S[lang]["f_sku_cont"]], [], lang)

    def test_teams_names_and_status(self):
        from unittest import mock
        from app.models import Cell, Manager
        from app.services import ext_api_manual as m
        cell = lambda i, code, **k: SimpleNamespace(**{
            "id": i, "verifix_code": code, "manager_id": 5, "vfx_division_id": "77", "vfx_meta": {"name": f"{code} Горячий пирож"},
            "name_workshop_ru": "Горячий пирож", "name_workshop_uz": None, "name_workshop_uz_cyrl": None,
            "name_workshop_en": None, "archived_at": None, **k})
        rows = [cell(1, "0811"), cell(2, "0812", name_workshop_ru=None, name_workshop_uz="Issiq"),
                cell(3, "0813", vfx_division_id=None, manager_id=None, name_workshop_ru=None),
                cell(4, "0814", archived_at=datetime(2026, 11, 1))]
        units = [SimpleNamespace(id=5, name="Aripova", shift=2)]
        found = {Cell: rows, Manager: units}
        q = lambda model: SimpleNamespace(all=lambda: found[model], order_by=lambda *a: SimpleNamespace(all=lambda: found[model]))
        with mock.patch.object(ext_api.cell_status, "of_cells", return_value={
                1: {"working": True, "planned": 2, "day": "x"}, 2: {"working": False, "planned": 0, "day": "x"},
                3: {"working": False, "planned": 0, "day": "x"}}):
            out = ext_api.teams(db=SimpleNamespace(query=q))["teams"]
        self.assertEqual(list(out[0]), [f for f, _t, _k in m._rows("teams")])
        self.assertEqual(out[0], {"code": "0811", "verifix_name": "0811 Горячий пирож", "ims_name": "Горячий пирож",
                                  "brigadir": "Aripova", "shift": 2, "working": True, "closed": False})
        self.assertEqual((out[1]["ims_name"], out[1]["working"]), ("Issiq", False))
        # an untied cell's last-seen Verifix name is not its name any more
        self.assertEqual((out[2]["verifix_name"], out[2]["ims_name"], out[2]["brigadir"]), (None, None, None))
        self.assertEqual((out[3]["working"], out[3]["closed"]), (False, True))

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
        takes = {e["path"]: e["params"] for e in m.reference("en", "production")["endpoints"]}
        self.assertEqual(takes, {"cells": ["date"], "teams": [], "production": ["date", "cell"], "attendance": ["date", "cell"]})
        self.assertEqual(eq["endpoints"][0]["params"], [])

    def test_every_ext_route_is_in_the_registry(self):
        from app.services import api_tokens
        ends = {r.path.rsplit("/", 1)[-1] for r in ext_api.router.routes}
        self.assertEqual(ends, set(api_tokens.ENDPOINT_API))
        self.assertEqual(set(api_tokens.APIS), set(__import__("app.services.ext_api_manual",
                                                               fromlist=["PARTS"]).PARTS))

    def test_a_token_reaches_only_its_endpoints_its_owner_is_granted(self):
        from unittest import mock
        from app.services import api_tokens as at
        legacy = SimpleNamespace(owner_key=None, endpoints=None)
        self.assertEqual(at.endpoints_of(legacy), at.LEGACY_ENDPOINTS)
        with mock.patch.object(at, "_legacy_tabs", return_value=tuple(at.APIS)):   # an owner's
            self.assertTrue(at.reaches(None, legacy, "production"))
            self.assertFalse(at.reaches(None, legacy, "equipment"))
            self.assertFalse(at.reaches(None, legacy, "teams"))      # added later: never by itself
        with mock.patch.object(at, "_legacy_tabs", return_value=()):               # anyone else's
            self.assertFalse(at.reaches(None, legacy, "production"))
        row = SimpleNamespace(owner_key="top-manager:5", endpoints=["cells", "attendance", "equipment"])
        with mock.patch.object(at, "endpoints_for_key", return_value=("cells", "production")):
            self.assertTrue(at.reaches(None, row, "cells"))
            self.assertFalse(at.reaches(None, row, "production"))    # granted, not chosen
            self.assertFalse(at.reaches(None, row, "attendance"))    # same API, not granted
            self.assertFalse(at.reaches(None, row, "equipment"))     # not granted
            self.assertFalse(at.reaches(None, row, "nope"))
        self.assertEqual(at.clean_endpoints(["equipment", "cells", "x"], ["cells", "production"]), ["cells"])
        # a «Profillar» row from before 1 Dec (granted per API) reads every endpoint of its APIs
        self.assertEqual(at.row_endpoints(SimpleNamespace(endpoints=None, tabs=["equipment", "production"])),
                         ["cells", "teams", "production", "attendance", "equipment"])
        self.assertEqual(at.row_endpoints(SimpleNamespace(endpoints=["equipment", "cells", "gone"], tabs=[])),
                         ["cells", "equipment"])
        self.assertEqual(at.apis_of(["equipment", "cells"]), ("production", "equipment"))

    def test_the_door_refuses_an_endpoint_the_token_does_not_open(self):
        from unittest import mock
        req = SimpleNamespace(headers={"x-api-key": "sfx_good"}, client=None, scope={},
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
