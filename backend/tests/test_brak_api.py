"""«Brak hisoboti» — the endpoints themselves (`routers/brak.py`), called the
way the page calls them, on a throwaway SQLite database. The page guard is
replaced by an admin's browser session; everything behind it is real.
"""
import os
import unittest
from io import BytesIO
from unittest import mock

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.dialects.postgresql import JSONB  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.database import get_db  # noqa: E402
from app.models import AdminBlock, BrakRead, BrakRecord, SheetSource, SuperAdmin  # noqa: E402
from app.routers import brak as brak_router  # noqa: E402
from app.services import admin_guard, brak  # noqa: E402
from app.services import brak_parse as bp  # noqa: E402

try:
    from tests.test_brak_service import ROWS
except ImportError:  # run from inside tests/
    from test_brak_service import ROWS

ADMIN = {"sub": "1", "role": "admin", "full_name": "Test Admin", "web": True}
OCT = {"date_from": "2026-10-01", "date_to": "2026-10-31"}


@compiles(JSONB, "sqlite")
def _jsonb(element, compiler, **kw):   # noqa: ANN001 — the read log's notes, on SQLite
    return "JSON"


def make_client():
    """(client, Session, engine) — a bare app carrying only the brak router."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    # The two tables the admin guard reads on every admin request
    # (`admin_guard.owners` / `blocks`) stand here too, empty. Without them
    # these tests passed only inside the 30 s another test had left that
    # guard's cache warm — so they failed wherever the Postgres tests skip (a
    # cloud session), and the commit gate refused every deploy from there.
    for model in (BrakRecord, BrakRead, SheetSource, SuperAdmin, AdminBlock):
        model.__table__.create(engine)
    Session = sessionmaker(bind=engine)
    rows = [dict(r) for r in ROWS]
    bp.mark_unusual(rows)
    with Session() as db:
        db.bulk_insert_mappings(BrakRecord, rows)
        db.commit()

    app = FastAPI()
    app.include_router(brak_router.router)

    def _db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _db
    for route in brak_router.router.routes:
        for dep in route.dependant.dependencies:
            if getattr(dep.call, "__qualname__", "").startswith("require_page."):
                app.dependency_overrides[dep.call] = lambda: dict(ADMIN)
    return TestClient(app), Session, engine


class Api(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client, cls.Session, cls.engine = make_client()
        cls._ids = mock.patch.object(brak, "cell_ids", lambda db, codes: {})
        cls._ids.start()
        admin_guard.forget()      # this database's answer, not a neighbour's

    @classmethod
    def tearDownClass(cls):
        cls._ids.stop()
        cls.engine.dispose()
        admin_guard.forget()

    def test_every_route_is_behind_the_page(self):
        guarded = 0
        for route in brak_router.router.routes:
            names = [getattr(d.call, "__qualname__", "") for d in route.dependant.dependencies]
            self.assertTrue(any(n.startswith("require_page.") for n in names), route.path)
            guarded += 1
        self.assertEqual(guarded, 6)

    def test_the_page_opens_on_the_month_the_sheet_has_priced(self):
        out = self.client.get("/api/brak/summary").json()
        # the newest priced record is 2 Nov; nothing is stored after it
        self.assertEqual(out["period"], {"from": "2026-11-01", "to": "2026-11-02"})
        self.assertEqual(out["total"], {"cost": 400.0, "count": 1, "unpriced": 0})
        for key in ("prev", "prev_total", "unusual", "months", "decisions", "paid", "largest", "categories",
                    "trend", "cells", "products", "matrix", "options", "read", "data_from", "data_to", "priced_to"):
            self.assertIn(key, out)
        self.assertIs(out["is_admin"], True)
        self.assertEqual((out["data_from"], out["data_to"], out["priced_to"]),
                         ("2026-09-10", "2026-11-02", "2026-11-02"))
        self.assertEqual(out["read"], {"configured": False, "running": False, "last": None, "ok": None})

    def test_list_filters_arrive_as_repeated_params(self):
        # what utils/api.js sends for brigadir = ["OLISHEV", ""] («not stated»)
        out = self.client.get("/api/brak/summary",
                              params=[*OCT.items(), ("brigadir", "OLISHEV"), ("brigadir", "")]).json()
        self.assertEqual(out["total"]["count"], 3)
        self.assertEqual({o["value"] for o in out["options"]["brigadirs"]}, {"QURBONOVA", "OLISHEV", ""})

    def test_the_tile_hands_off_to_the_register(self):
        r = self.client.get("/api/brak/records", params={**OCT, "unusual": "true", "sort": "cost", "dir": "desc",
                                                         "page": 1, "size": 50})
        self.assertEqual(r.status_code, 200)
        out = r.json()
        self.assertEqual((out["total"], out["page"], out["size"]), (1, 1, 50))
        self.assertEqual((out["rows"][0]["qty"], out["rows"][0]["usual_qty"]), (6219.0, 2.0))
        out = self.client.get("/api/brak/records", params={**OCT, "q": "Эклер", "sort": "qty", "dir": "asc"}).json()
        self.assertEqual([x["qty"] for x in out["rows"]], [1.5, 2.0, 6219.0])
        self.assertEqual(out["period"], {"from": "2026-10-01", "to": "2026-10-31"})
        rid = out["rows"][0]["id"]
        self.assertEqual(self.client.get(f"/api/brak/records/{rid}").json()["qty"], 1.5)
        gone = self.client.get("/api/brak/records/99999999")
        self.assertEqual((gone.status_code, gone.json()["detail"]["code"]), (404, "record_gone"))

    def test_bad_requests_are_refused(self):
        self.assertEqual(self.client.get("/api/brak/summary", params={"date_from": "2026-10-31",
                                                                      "date_to": "2026-10-01"}).status_code, 422)
        self.assertEqual(self.client.get("/api/brak/records", params={**OCT, "size": 5000}).status_code, 422)
        self.assertEqual(self.client.get("/api/brak/records", params={**OCT, "page": 0}).status_code, 422)

    def test_a_long_range_is_cut_not_refused(self):
        out = self.client.get("/api/brak/records", params={"date_from": "2015-01-01", "date_to": "2026-12-04"}).json()
        self.assertEqual(out["total"], len(ROWS))
        self.assertEqual(out["period"]["to"], "2026-12-04")

    def test_the_read_state_and_the_button(self):
        self.assertEqual(self.client.get("/api/brak/read").json()["configured"], False)
        r = self.client.post("/api/brak/read")
        self.assertEqual((r.status_code, r.json()["detail"]["code"]), (409, "not_configured"))

    def test_excel_in_a_browser_session(self):
        from openpyxl import load_workbook
        body = {**OCT, "sort": "cost", "dir": "desc", "title": "Отчёт по браку",
                "columns": [{"key": "day", "label": "Дата"}, {"key": "time", "label": "Время"},
                            {"key": "product", "label": "Продукт"}, {"key": "qty", "label": "Кол-во"},
                            {"key": "unit", "label": "Ед."}, {"key": "cost", "label": "Сумма"},
                            {"key": "paid_by", "label": "Оплатил"}],
                "labels": {"paid_by": {"company": "Компания", "employee": "Сотрудник", "none": "Не указано"}}}
        r = self.client.post("/api/brak/export.xlsx", params={"download": "1"}, json=body)
        self.assertEqual(r.status_code, 200)
        self.assertIn("spreadsheetml", r.headers["content-type"])
        self.assertIn("brak_2026-10-01_2026-10-31.xlsx", r.headers["content-disposition"])
        rows = list(load_workbook(BytesIO(r.content)).active.iter_rows(values_only=True))
        self.assertEqual(rows[0], ("Дата", "Время", "Продукт", "Кол-во", "Ед.", "Сумма", "Оплатил"))
        self.assertEqual(len(rows), 7)
        self.assertEqual(rows[1][2:], ("Эклер", 6219, "кг", 9000, "Компания"))
        self.assertEqual(rows[-1][5:], (None, "Не указано"))

    def test_excel_inside_telegram_is_sent_by_the_bot(self):
        sent = mock.Mock()
        tg = {**ADMIN, "web": False, "sub": "42"}
        guards = [k for k in self.client.app.dependency_overrides if k is not get_db]
        saved = {k: self.client.app.dependency_overrides[k] for k in guards}
        for k in guards:
            self.client.app.dependency_overrides[k] = lambda: dict(tg)
        try:
            with mock.patch("app.telegram_bot.bot.send_document", sent):
                r = self.client.post("/api/brak/export.xlsx", json={**OCT})
        finally:
            self.client.app.dependency_overrides.update(saved)
        self.assertEqual((r.status_code, r.json()), (200, {"ok": True, "sent": True}))
        self.assertEqual(sent.call_args.kwargs["chat_id"], 42)
        self.assertEqual(sent.call_args.kwargs["document"][0], "brak_2026-10-01_2026-10-31.xlsx")


if __name__ == "__main__":
    unittest.main()
