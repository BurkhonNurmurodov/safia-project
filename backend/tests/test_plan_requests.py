"""«Reja so'rovi» (`services/plan_requests`, 2026-12-23): on a line whose ПЛАН
is the SAP file's, an admin's approval moves ПЛАН and «SAP reja» to the asked
number — on the page and in the загрузка alike — and a withdrawal brings the
file's back. Called the way the page calls it.

    ./venv/bin/python -m unittest tests.test_plan_requests
"""
from __future__ import annotations

import os
import unittest
from datetime import date

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services import sap_qty
from app.services.pp_calc import compute_dashboard

D = date(2026, 12, 22)
ADMIN = {"sub": "1", "role": "admin", "full_name": "Test Admin", "web": True}


class LineRow(unittest.TestCase):
    def test_the_approved_plan_answers_only_on_a_sap_line(self):
        self.assertEqual(sap_qty.line_row(True, "S1", 5, 7, 100), (100.0, 7.0))
        self.assertEqual(sap_qty.line_row(True, "S1", 5, 7), (None, 7.0))
        self.assertEqual(sap_qty.line_row(False, "S1", 5, 7, 100), (5.0, 7.0))
        self.assertEqual(sap_qty.line_row(True, "~krem", 5, 7, 100), (5.0, 7.0))


class Dashboard(unittest.TestCase):
    def _rows(self, on, approved):
        p = {"id": 1, "sap_code": "S1", "name": "Tort", "work_center": "A1",
             "labor_time": 60, "sort_order": 0, "line_key": "Tort|60"}
        out = compute_dashboard(
            [p], {("S1", "A1"): {"plan_qty": 1000, "actual_qty": 0, "sap_plan": 1000,
                                 "sap_actual": 0}},
            [{"code": "A1", "people": 2}], sap_qty=on, day=D,
            line_overrides={("S1", "A1", "Tort|60"): {"plan": None, "actual": None,
                                                      "plan_approved": approved}})
        return out["rows"][0]

    def test_both_columns_take_it_and_zero_is_a_number(self):
        for want in (100, 0, 1500):
            r = self._rows(True, want)
            self.assertEqual((r["plan_qty"], r["sap_plan_qty"], r["sap_plan_file"],
                              r["plan_approved"]), (want, want, 1000, True))

    def test_none_and_a_typed_unit_read_as_before(self):
        self.assertEqual(self._rows(True, None)["plan_qty"], 1000)
        r = self._rows(False, 100)
        self.assertEqual((r["plan_qty"], r["plan_approved"]), (1000, False))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Api(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        from app.database import get_db
        from app.routers import plan_requests as router

        cls.pg = ScratchDB()
        app = FastAPI()
        app.include_router(router.router)

        def _db():
            db = cls.pg.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = _db
        for dep in (router.ADMIN, router.JUDGE, router.VIEW):
            app.dependency_overrides[dep] = lambda: dict(ADMIN)
        cls.c = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from sqlalchemy import text

        from app.models import AppSetting, Manager, PPDaily, PPProduct, PPWorkCenter
        db = self.db = self.pg.Session()
        for t in ("pp_plan_requests", "pp_line_daily", "pp_daily", "pp_products",
                  "pp_work_centers", "app_settings"):
            db.execute(text(f"DELETE FROM {t}"))
        if db.get(Manager, 1) is None:
            db.add(Manager(id=1, name="Suvonov Elshod", shift=1))
            db.commit()
        db.add_all([
            PPProduct(id=1, manager_id=1, sap_code="S1", name="Tort", work_center="A1",
                      labor_time=60, sort_order=0),
            PPProduct(id=2, manager_id=1, sap_code="", name="Krem", work_center="A1",
                      labor_time=30, sort_order=1),
            PPWorkCenter(manager_id=1, code="A1"),
            PPDaily(manager_id=1, date=D, sap_code="S1", work_center="A1", plan_qty=1000,
                    actual_qty=0),
            AppSetting(key=sap_qty.KEY, value='{"1": [["2026-12-01", null]]}'),
        ])
        db.commit()
        sap_qty.forget_caches()

    def tearDown(self):
        self.db.close()

    # ── helpers ──────────────────────────────────────────────────────────
    def _row(self, code="S1"):
        from app.routers import production
        with self.pg.Session() as db:
            rows = production._build_dashboard(db, 1, D, None, ADMIN, rows_only=True)["rows"]
        return next(r for r in rows if (r["sap_code"] or "") == code)

    def _load(self):
        """The unit-day's plan minutes, as the загрузка reads them."""
        from app.services import zagruzka_source as z
        with self.pg.Session() as db:
            return z.unit_labor(db, [1], D, D)

    def _ask(self, want=100, code="S1", **kw):
        r = self._row(code)
        body = {"date": str(D), "sap_code": r["qty_key"], "work_center": "A1",
                "line_key": r["line_key"], "want": want, "reason": "materials", **kw}
        return self.c.post("/api/production/plan-requests?manager_id=1", json=body)

    def _post(self, rid, what, **body):
        return self.c.post(f"/api/production/plan-requests/{rid}/{what}", json=body)

    def _list(self):
        return self.c.get(f"/api/production/plan-requests?manager_id=1&date={D}").json()

    def _reg(self, **params):
        r = self.c.get("/api/production/plan-requests/register", params=params)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    # ── the flow ─────────────────────────────────────────────────────────
    def test_ask_approve_withdraw(self):
        before = self._load()
        a = self._ask()
        self.assertEqual(a.status_code, 200, a.text)
        rid = a.json()["id"]
        self.assertEqual(self._row()["plan_qty"], 1000)          # asking changes nothing
        self.assertEqual(self._list()["waiting_n"], 1)
        w = self._reg()["rows"][0]
        self.assertEqual((w["sap_plan"], w["was"], w["want"], w["status"]),
                         (1000, 1000, 100, "asked"))

        self.assertEqual(self._post(rid, "decide", approve=True).status_code, 200)
        r = self._row()
        self.assertEqual((r["plan_qty"], r["sap_plan_qty"], r["sap_plan_file"]),
                         (100, 100, 1000))
        after = self._load()
        self.assertNotEqual(before, after)

        # a SAP file uploaded later does not undo it
        from app.models import PPDaily
        self.db.query(PPDaily).filter_by(sap_code="S1").update({"plan_qty": 1200})
        self.db.commit()
        r = self._row()
        self.assertEqual((r["plan_qty"], r["sap_plan_file"]), (100, 1200))
        self.assertEqual(self._load(), after)

        self.assertEqual(self._post(rid, "cancel").status_code, 200)
        r = self._row()
        self.assertEqual((r["plan_qty"], r["sap_plan_qty"], r["plan_approved"]),
                         (1200, 1200, False))
        self.assertEqual(self._reg(view="done")["rows"][0]["status"], "withdrawn")

    def test_the_load_equals_the_pages_minutes(self):
        rid = self._ask(100).json()["id"]
        self._post(rid, "decide", approve=True)
        self.assertEqual(next(iter(self._load().values()))[0], 100.0)   # 100 × 60 s

    def test_reject_leaves_the_plan(self):
        rid = self._ask().json()["id"]
        self.assertEqual(self._post(rid, "decide", approve=False, note="yo'q").status_code, 200)
        self.assertEqual(self._row()["plan_qty"], 1000)
        self.assertEqual(self._reg(view="done")["rows"][0]["note"], "yo'q")
        self.assertEqual(self._post(rid, "decide", approve=True).status_code, 409)

    def test_an_increase_and_a_second_approval(self):
        first = self._ask(1500).json()["id"]
        self._post(first, "decide", approve=True)
        self.assertEqual(self._row()["plan_qty"], 1500)
        second = self._ask(300).json()["id"]
        self._post(second, "decide", approve=True)
        self.assertEqual(self._row()["plan_qty"], 300)
        r = self._post(first, "cancel")
        self.assertEqual((r.status_code, r.json()["detail"]), (409, "not_latest"))

    def test_refusals(self):
        def code(r):
            return r.status_code, r.json()["detail"]
        self.assertEqual(code(self._ask(1000)), (400, "same_plan"))
        self.assertEqual(code(self._ask(-1)), (400, "bad_qty"))
        self.assertEqual(code(self._ask(reason="other")), (400, "comment_required"))
        self.assertEqual(code(self._ask(code="")), (409, "plan_is_typed"))   # code-less line
        self.assertEqual(self._ask().status_code, 200)
        self.assertEqual(code(self._ask(200)), (409, "already_asked"))

    def test_a_unit_off_the_switch_types_its_plan(self):
        from app.models import AppSetting
        rid = self._ask().json()["id"]
        self.db.query(AppSetting).filter_by(key=sap_qty.KEY).delete()
        self.db.commit()
        sap_qty.forget_caches()
        self.assertEqual(self._ask(50).json()["detail"], "plan_is_typed")
        self.assertEqual(self._post(rid, "decide", approve=True).json()["detail"],
                         "plan_is_typed")

    def test_a_cancelled_ask_frees_the_line(self):
        rid = self._ask().json()["id"]
        self.assertEqual(self._post(rid, "cancel").status_code, 200)
        self.assertEqual(self._ask(200).status_code, 200)

    def test_the_register_filters_and_pages(self):
        first = self._ask(100).json()["id"]
        self._post(first, "decide", approve=False)
        second = self._ask(200).json()["id"]
        w = self._reg()
        self.assertEqual(([r["id"] for r in w["rows"]], w["total"], w["waiting"], w["can_decide"]),
                         ([second], 1, 1, True))
        self.assertEqual(w["units"], [{"id": 1, "name": "Suvonov Elshod"}])
        self.assertEqual(self._reg(q="tor")["total"], 1)
        self.assertEqual(self._reg(q="%")["total"], 0)               # a typed % is a character
        self.assertEqual(self._reg(reason="people")["total"], 0)
        self.assertEqual(self._reg(manager_id=2)["total"], 0)
        self.assertEqual(self._reg(date_from="2027-01-01")["total"], 1)  # a period never hides a waiting one
        self.assertEqual([r["id"] for r in self._reg(view="done")["rows"]], [first])
        self.assertEqual(self._reg(view="done", status="approved")["total"], 0)
        self.assertEqual(self._reg(view="done", date_from="2027-01-01")["total"], 0)
        self.assertEqual(self._reg(view="done", page=2)["rows"], [])
        self.assertEqual(self._reg(factory=999)["total"], 0)

    def test_the_menu_counts_what_waits(self):
        from app.routers.admin import nav_badges
        self._ask(100)
        self.assertEqual(nav_badges(self.db, dict(ADMIN))["plan-requests"], 1)

    def test_a_request_follows_its_line(self):
        from app.models import PPPlanRequest
        from app.services import plan_requests as svc
        rid = self._ask().json()["id"]
        r = self.db.get(PPPlanRequest, rid)
        old = (1, None, r.qty_key, "A1", r.line_key)
        self.assertEqual(svc.follow(self.db, {old: (1, None, "S1", "B9", "New|60")}, [1]), 1)
        self.db.commit()
        self.db.refresh(r)
        self.assertEqual((r.work_center, r.line_key, r.date), ("B9", "New|60", D))


class Guard(unittest.TestCase):
    def test_who_asks_reads_and_answers(self):
        from app.routers import plan_requests as router
        want = {("GET", ""): router.ADMIN, ("POST", ""): router.ADMIN,
                ("GET", "/register"): router.VIEW,
                ("POST", "/{rid}/decide"): router.JUDGE, ("POST", "/{rid}/cancel"): router.JUDGE}
        got = {}
        for route in router.router.routes:
            key = (next(iter(route.methods)), route.path.removeprefix(router.router.prefix))
            got[key] = [d.call for d in route.dependant.dependencies]
        self.assertEqual(set(got), set(want))
        for key, guard in want.items():
            self.assertIn(guard, got[key], key)

    def test_no_role_opens_the_page(self):
        from app.permissions import DEFAULT_PAGE_ACCESS
        self.assertEqual(DEFAULT_PAGE_ACCESS["plan-requests"], [])


if __name__ == "__main__":
    unittest.main()
