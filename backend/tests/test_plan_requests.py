"""«Reja o'zgarishi» (`services/plan_requests`, 2026-12-23): on a line whose
ПЛАН is the SAP file's, a change moves ПЛАН at once — on the page and in the
загрузка alike — «SAP reja» keeps the file's number, taking it back brings the
file's ПЛАН back, and every brigadir's changes add up in the report. Called the
way the page calls it.

    ./venv/bin/python -m unittest tests.test_plan_requests
"""
from __future__ import annotations

import os
import unittest
from unittest import mock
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
BRIGADIR = {"sub": "2", "role": "supervisor", "role_id": 1, "full_name": "Suvonov Elshod"}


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

    def test_the_plan_takes_it_sap_keeps_its_own_and_zero_is_a_number(self):
        for want in (100, 0, 1500):
            r = self._rows(True, want)
            self.assertEqual((r["plan_qty"], r["sap_plan_qty"], r["sap_plan_file"],
                              r["plan_approved"]), (want, 1000, 1000, True))

    def test_none_and_a_typed_unit_read_as_before(self):
        self.assertEqual(self._rows(True, None)["plan_qty"], 1000)
        r = self._rows(False, 100)
        self.assertEqual((r["plan_qty"], r["plan_approved"]), (1000, False))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Api(unittest.TestCase):
    who = ADMIN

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
        for dep in (router.ASK, router.JUDGE, router.UNDO, router.VIEW):
            app.dependency_overrides[dep] = lambda: dict(cls.who)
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
                "line_key": r["line_key"], "want": want, "comment": "xomashyo yo'q", **kw}
        return self.c.post("/api/production/plan-requests?manager_id=1", json=body)

    def _change(self, want=100, **kw):
        """Asked and approved: the plan has moved."""
        a = self._ask(want, **kw)
        self.assertEqual(a.status_code, 200, a.text)
        ok = self._post(a.json()["id"], "decide", approve=True)
        self.assertEqual(ok.status_code, 200, ok.text)
        return a

    def _post(self, rid, what, **body):
        return self.c.post(f"/api/production/plan-requests/{rid}/{what}", json=body)

    def _list(self):
        return self.c.get(f"/api/production/plan-requests?manager_id=1&date={D}").json()

    def _reg(self, **params):
        r = self.c.get("/api/production/plan-requests/register", params=params)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def _report(self, **params):
        r = self.c.get("/api/production/plan-requests/report", params=params)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()["rows"]

    # ── a brigadir (2026-12-23, «open it to supervisors») ────────────────
    def _as(self, payload):
        type(self).who = payload
        self.addCleanup(setattr, type(self), "who", ADMIN)

    def _other_unit(self):
        from app.models import Manager
        if self.db.get(Manager, 2) is None:
            self.db.add(Manager(id=2, name="Aripova Manzura", shift=1))
            self.db.commit()

    def test_a_brigadir_asks_and_the_plan_waits_for_an_admin(self):
        self._as(BRIGADIR)
        a = self._ask(100)
        self.assertEqual(a.status_code, 200, a.text)
        self.assertEqual(self._row()["plan_qty"], 1000)
        out = self._list()
        self.assertEqual((out["can_decide"], out["can_undo"], out["day"][0]["mine"]),
                         (False, False, True))
        self._as(ADMIN)
        self.assertEqual(self._post(a.json()["id"], "decide", approve=True).status_code, 200)
        self.assertEqual(self._row()["plan_qty"], 100)

    def test_a_brigadir_drops_their_own_only_while_it_waits(self):
        self._as(BRIGADIR)
        rid = self._ask(100).json()["id"]
        self.assertEqual(self._post(rid, "cancel").status_code, 200)
        rid = self._ask(100).json()["id"]
        self._as(ADMIN)
        self._post(rid, "decide", approve=True)
        self._as(BRIGADIR)
        r = self._post(rid, "cancel")
        self.assertEqual((r.status_code, r.json()["detail"]), (409, "already_decided"))
        self.assertEqual(self._row()["plan_qty"], 100)

    def test_a_brigadir_leaves_an_admins_request_alone(self):
        rid = self._ask(100).json()["id"]
        self._as(BRIGADIR)
        self.assertFalse(self._list()["day"][0]["mine"])
        self.assertEqual(self._post(rid, "cancel").status_code, 404)

    def test_another_brigadir_reaches_nothing_of_it(self):
        self._other_unit()
        rid = self._ask(100).json()["id"]
        self._as({**BRIGADIR, "sub": "3", "role_id": 2})
        self.assertEqual(self._list()["day"], [])
        self.assertEqual(self._post(rid, "cancel").status_code, 404)
        with mock.patch("app.routers.production._resolve_manager_id", return_value=1):
            self.assertEqual(self._ask(50).status_code, 403)

    def test_whose_plan_each_role_may_ask_about(self):
        from app.services import plan_requests as svc
        self._other_unit()
        with self.pg.Session() as db:
            self.assertIsNone(svc.ask_units(db, ADMIN))
            self.assertEqual(svc.ask_units(db, BRIGADIR), {1})
            for role in ("leader", "shift-manager", "top-manager"):
                self.assertEqual(svc.ask_units(db, {"sub": "4", "role": role, "role_id": 1}), set())

    # ── the flow ─────────────────────────────────────────────────────────
    def test_change_and_take_back(self):
        before = self._load()
        a = self._change()
        self.assertEqual(a.status_code, 200, a.text)
        rid = a.json()["id"]
        r = self._row()
        self.assertEqual((r["plan_qty"], r["sap_plan_qty"], r["sap_plan_file"]),
                         (100, 1000, 1000))
        after = self._load()
        self.assertNotEqual(before, after)
        w = self._reg(view="all")["rows"][0]
        self.assertEqual((w["sap_plan"], w["was"], w["want"], w["status"], w["decided_at"]),
                         (1000, 1000, 100, "approved", w["decided_at"]))
        self.assertEqual(w["decided_by"], w["asked_by"])

        # a SAP file uploaded later does not undo it
        from app.models import PPDaily
        self.db.query(PPDaily).filter_by(sap_code="S1").update({"plan_qty": 1200})
        self.db.commit()
        r = self._row()
        self.assertEqual((r["plan_qty"], r["sap_plan_qty"]), (100, 1200))
        self.assertEqual(self._load(), after)

        self.assertEqual(self._post(rid, "cancel").status_code, 200)
        r = self._row()
        self.assertEqual((r["plan_qty"], r["sap_plan_qty"], r["plan_approved"]),
                         (1200, 1200, False))
        self.assertEqual(self._reg(view="all")["rows"][0]["status"], "withdrawn")
        self.assertEqual(self._report(), [])

    def test_the_load_equals_the_pages_minutes(self):
        self._change(100)
        self.assertEqual(next(iter(self._load().values()))[0], 100.0)   # 100 × 60 s

    def test_the_saps_own_completion_counts_from_saps_plan(self):
        from app.models import PPDaily
        from app.routers import production
        self.db.query(PPDaily).filter_by(sap_code="S1").update({"actual_qty": 100})
        self.db.commit()
        self._change(100)
        with self.pg.Session() as db:
            t = production._build_dashboard(db, 1, D, None, ADMIN)["totals"]
        self.assertEqual((t["total_plan_labor"], t["sap_plan_labor"]), (100, 1000))
        self.assertAlmostEqual(t["sap_completion"], 0.1)

    def test_a_second_change_and_only_the_latest_is_taken_back(self):
        first = self._change(1500).json()["id"]
        second = self._change(300).json()["id"]
        self.assertEqual(self._row()["plan_qty"], 300)
        r = self._post(first, "cancel")
        self.assertEqual((r.status_code, r.json()["detail"]), (409, "not_latest"))
        self.assertEqual(self._post(second, "cancel").status_code, 200)
        self.assertEqual(self._row()["plan_qty"], 1000)
        self.assertEqual(self._post(first, "cancel").json()["detail"], "not_latest")
        self.assertEqual(self._report(), [])        # the first is not in force again

    def test_refusals(self):
        def code(r):
            return r.status_code, r.json()["detail"]
        self.assertEqual(code(self._ask(1000)), (400, "same_plan"))
        self.assertEqual(code(self._ask(-1)), (400, "bad_qty"))
        self.assertEqual(code(self._ask(comment="  ")), (400, "comment_required"))
        self.assertEqual(code(self._ask(code="")), (409, "plan_is_typed"))   # code-less line
        self.assertEqual(self._ask(comment=None, reason="people").status_code, 200)   # an old tab

    def test_a_unit_off_the_switch_types_its_plan(self):
        from app.models import AppSetting
        self.db.query(AppSetting).filter_by(key=sap_qty.KEY).delete()
        self.db.commit()
        sap_qty.forget_caches()
        self.assertEqual(self._ask(50).json()["detail"], "plan_is_typed")

    # ── the report ───────────────────────────────────────────────────────
    def test_the_report_counts_a_line_once_by_its_latest(self):
        self._change(1500, comment="buyurtma")
        self._change(100)
        r = self._report()
        self.assertEqual([(x["id"], x["lines"], x["down"], x["up"], x["sap_min"], x["new_min"],
                           x["comments"], x["no_labor"]) for x in r],
                         [(1, 1, 1, 0, 1000.0, 100.0, ["xomashyo yo'q"], 0)])
        self.assertEqual(len(self._report(shift=1, manager_id=1,
                                          date_from=str(D), date_to=str(D))), 1)
        for off in ({"shift": 2}, {"manager_id": 2}, {"date_from": "2027-01-01"},
                    {"date_to": "2026-01-01"}, {"factory": 999}):
            self.assertEqual(self._report(**off), [], off)
        self._change(1000)                                        # back to SAP's own number
        self.assertEqual(self._report(), [])

    def test_the_report_carries_the_changes_themselves(self):
        self._change(1500, comment="buyurtma")
        self._change(100)
        out = self.c.get("/api/production/plan-requests/report").json()
        g = out["rows"][0]
        self.assertEqual([(i["name"], i["sap_plan"], i["want"], i["comment"], i["unit"])
                          for i in g["items"]],
                         [("Tort", 1000, 100, "xomashyo yo'q", "Suvonov Elshod")])
        self.assertEqual((g["added"], out["can_decide"], out["can_undo"]), (0, True, True))

    def test_a_product_sap_had_no_plan_for_is_counted_as_added(self):
        from app.models import PPPlanRequest
        self._change(1500)
        self.db.query(PPPlanRequest).update({"sap_plan": 0})
        self.db.commit()
        g = self._report()[0]
        self.assertEqual((g["lines"], g["down"], g["up"], g["added"]), (1, 0, 1, 1))

    def test_the_report_sends_no_more_than_its_limit(self):
        from app.services import plan_requests as svc
        self._change(100)
        with mock.patch.object(svc, "ITEMS", 0):
            g = self._report()[0]
        self.assertEqual((g["lines"], g["items"]), (1, []))

    def test_a_change_from_before_the_column_reads_the_catalog(self):
        from app.models import PPPlanRequest
        self._change(100)
        self.db.query(PPPlanRequest).update({"labor_time": None})
        self.db.commit()
        self.assertEqual(self._report()[0]["new_min"], 100.0)

    # ── the analysis ─────────────────────────────────────────────────────
    def _analysis(self, **params):
        r = self.c.get("/api/production/plan-requests/analysis", params=params)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_the_analysis_counts_what_the_report_counts(self):
        self._change(1500, comment="buyurtma")
        self._change(100)
        a = self._analysis()
        t = a["total"]
        self.assertEqual((t["lines"], t["down"], t["up"], t["added"], t["no_labor"]), (1, 1, 0, 0, 0))
        self.assertEqual((t["sap_min"], t["new_min"], t["down_min"], t["up_min"]), (1000.0, 100.0, 900.0, 0.0))
        self.assertEqual([(d["day"], d["down"], d["down_min"]) for d in a["days"]], [(str(D), 1, 900.0)])
        self.assertEqual([(u["id"], u["name"], u["lines"], u["down_min"]) for u in a["units"]],
                         [(1, "Suvonov Elshod", 1, 900.0)])
        self.assertEqual([(p["name"], p["times"], p["down"], p["new_min"]) for p in a["products"]],
                         [("Tort", 1, 1, 100.0)])
        self.assertEqual((a["products_n"], a["can_decide"]), (1, True))
        # the requests themselves: both were approved, and answered at once
        self.assertEqual((a["outcome"]["approved"], a["outcome"]["asked"], a["answered"]), (2, 0, 2))
        self.assertGreaterEqual(a["answer_min"], 0)
        self.assertEqual((a["oldest_wait"], a["oldest_wait_min"]), (None, None))

    def test_the_analysis_follows_the_filters_and_what_waits(self):
        self._change(1500)
        for off in ({"shift": 2}, {"manager_id": 2}, {"date_from": "2027-01-01"},
                    {"date_to": "2026-01-01"}, {"factory": 999}):
            a = self._analysis(**off)
            self.assertEqual((a["total"]["lines"], a["days"], a["units"], a["products"],
                              a["outcome"]["approved"], a["answer_min"]), (0, [], [], [], 0, None), off)
        a = self._analysis(shift=1, manager_id=1, date_from=str(D), date_to=str(D))
        self.assertEqual((a["total"]["up"], a["total"]["up_min"], a["waiting"]), (1, 500.0, 0))
        self._ask(100)                              # waits: the plan has not moved
        a = self._analysis()
        self.assertEqual((a["total"]["lines"], a["outcome"]["asked"], a["waiting"]), (1, 1, 1))
        self.assertIsNotNone(a["oldest_wait"])
        self.assertTrue(0 <= a["oldest_wait_min"] < 5)
        for scope in ({"date_from": "2027-01-01"}, {"shift": 2}):        # as the tab's number
            self.assertIsNotNone(self._analysis(**scope)["oldest_wait"], scope)
        self.assertIsNone(self._analysis(factory=999)["oldest_wait"])

    def test_the_analysis_ranks_a_product_once_across_its_days(self):
        from app.models import PPPlanRequest
        self._change(100)
        self.db.query(PPPlanRequest).update({"sap_plan": 0})
        self.db.commit()
        a = self._analysis()
        self.assertEqual((a["total"]["added"], a["total"]["up"], a["total"]["down"]), (1, 1, 0))
        with mock.patch.object(__import__("app.services.plan_requests", fromlist=["x"]), "TOP", 0):
            b = self._analysis()
        self.assertEqual((b["products"], b["products_n"]), ([], 1))

    # ── the approval ─────────────────────────────────────────────────────
    def test_the_old_plan_counts_until_it_is_approved(self):
        before = self._load()
        rid = self._ask(100).json()["id"]
        r = self._row()
        self.assertEqual((r["plan_qty"], r["plan_approved"]), (1000, False))
        self.assertEqual(self._load(), before)
        self.assertEqual(self._report(), [])
        self.assertEqual(self._reg(view="all", date_from="2027-01-01")["total"], 1)
        self.assertEqual(self._post(rid, "decide", approve=True).status_code, 200)
        self.assertEqual(self._row()["plan_qty"], 100)
        self.assertEqual(self._report()[0]["lines"], 1)
        self.assertEqual(self._post(rid, "decide", approve=False).status_code, 409)

    def test_a_rejected_one_changes_nothing(self):
        rid = self._ask(100).json()["id"]
        self._post(rid, "decide", approve=False, note="yo'q")
        self.assertEqual(self._row()["plan_qty"], 1000)
        self.assertEqual(self._reg(view="done")["rows"][0]["note"], "yo'q")
        self.assertEqual(self._ask(200).status_code, 200)       # may be asked again

    def test_rejecting_a_second_one_keeps_the_first_in_force(self):
        self._change(300)
        rid = self._ask(100).json()["id"]
        self.assertEqual(self._row()["plan_qty"], 300)
        self._post(rid, "decide", approve=False)
        self.assertEqual(self._row()["plan_qty"], 300)

    def test_one_waits_per_line_and_may_be_dropped(self):
        rid = self._ask(100).json()["id"]
        again = self._ask(200)
        self.assertEqual((again.status_code, again.json()["detail"]), (409, "already_asked"))
        self.assertEqual(self._list()["waiting_n"], 1)
        self.assertEqual(self._post(rid, "cancel").status_code, 200)
        self.assertEqual(self._list()["waiting_n"], 0)
        self.assertEqual(self._reg(view="all")["rows"][0]["status"], "cancelled")
        self.assertEqual(self._row()["plan_qty"], 1000)

    def test_the_menu_counts_what_waits(self):
        from app.routers.admin import nav_badges
        self._ask()
        self.assertEqual(nav_badges(self.db, dict(ADMIN))["plan-requests"], 1)

    # ── the notice ───────────────────────────────────────────────────────
    def test_only_one_admin_is_told_and_the_link_opens_it(self):
        from app.models import Admin, Notification, RoleProfile, TelegramUserRole
        from app.services import notification_center as nc
        from app.startup import REPORT_CHAT_NOZIMJON as ME
        for t in (Notification, Admin, TelegramUserRole, RoleProfile):
            self.db.query(t).delete()
        for n, tid in ((901, ME), (902, 111), (903, 222)):
            self.db.add(RoleProfile(id=n, role="admin", name=f"Admin {n}"))
            self.db.add(Admin(telegram_id=tid, profile_id=n))
        self.db.commit()
        with mock.patch("app.telegram_bot.send_tg_notification") as send:
            rid = self._ask(100).json()["id"]
        self.assertEqual([c.args[0] for c in send.call_args_list], [ME])
        self.assertIsNotNone(send.call_args.kwargs["markup"])
        rows = self.db.query(Notification).all()
        self.assertEqual([(n.recipient_profile, n.nkey, n.type) for n in rows],
                         [("admin:901", "plan_change_asked", "warning")])
        for part in ("Tort · S1 · A1", "100 (−90%)", "1 000", "xomashyo yo'q"):
            self.assertIn(part, rows[0].body)
        self.assertEqual(nc.category_of("plan_change_asked"), "approvals")
        self.assertEqual(nc.link_for(rows[0].subject_kind, rows[0].subject_id),
                         f"/plan-requests?open={rid}")
        got = self.c.get(f"/api/production/plan-requests/{rid}").json()
        self.assertEqual((got["row"]["id"], got["row"]["unit"], got["can_decide"]),
                         (rid, "Suvonov Elshod", True))
        self.assertEqual(self.c.get("/api/production/plan-requests/999999").status_code, 404)
        with mock.patch("app.telegram_bot.send_tg_notification") as send:
            self._post(rid, "decide", approve=True)
        self.assertEqual((send.call_count, self.db.query(Notification).count()), (0, 1))

    def test_a_notice_that_fails_keeps_the_request(self):
        with mock.patch("app.routers.staff._notify", side_effect=RuntimeError), \
                mock.patch("app.routers.staff.notify_profile", side_effect=RuntimeError), \
                self.assertLogs("app.services.plan_requests", "ERROR"):
            self.assertEqual(self._ask().status_code, 200)
        self.assertEqual(self._list()["waiting_n"], 1)

    def test_the_list_filters_and_pages(self):
        first = self._change(100).json()["id"]
        second = self._change(200).json()["id"]
        w = self._reg(view="all")
        self.assertEqual(([r["id"] for r in w["rows"]], w["total"], w["can_decide"], w["can_undo"]),
                         ([second, first], 2, True, True))
        self.assertEqual(w["units"], [{"id": 1, "name": "Suvonov Elshod", "shift": 1}])
        for n, params in ((2, {"q": "tor"}), (2, {"q": "XOMASHYO"}), (0, {"q": "%"}), (0, {"reason": "people"}),
                          (0, {"manager_id": 2}), (0, {"shift": 2}), (2, {"shift": 1}),
                          (0, {"date_from": "2027-01-01"}), (0, {"status": "withdrawn"}),
                          (0, {"factory": 999})):
            self.assertEqual(self._reg(view="all", **params)["total"], n, params)
        self.assertEqual(self._reg(view="all", page=2)["rows"], [])
        self.assertEqual(self._reg()["total"], 0)               # an old tab's «waiting»
        self.assertEqual(self._reg(view="done")["total"], 2)

    def test_a_change_follows_its_line(self):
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
    def test_who_changes_reads_and_takes_back(self):
        from app.routers import plan_requests as router
        want = {("GET", ""): router.ASK, ("POST", ""): router.ASK,
                ("GET", "/{rid}"): router.VIEW, ("GET", "/register"): router.VIEW, ("GET", "/report"): router.VIEW,
                ("GET", "/analysis"): router.VIEW,
                ("POST", "/{rid}/decide"): router.JUDGE, ("POST", "/{rid}/cancel"): router.UNDO}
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
