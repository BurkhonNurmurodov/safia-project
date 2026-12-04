"""«Brak hisoboti» — the analysis and the register over stored rows
(`services/brak.py`), on a throwaway SQLite database: a small October whose
every figure can be added up by hand.
"""
import os
import unittest
from datetime import date
from io import BytesIO
from unittest import mock

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.models import BrakRecord  # noqa: E402
from app.services import brak  # noqa: E402
from app.services import brak_parse as bp  # noqa: E402

OCT = (date(2026, 10, 1), date(2026, 10, 31))


def _row(n, day, product, qty, cost, **kw):
    base = dict(sheet_row=n, day=day, secs=kw.pop("secs", 9 * 3600 + n), product=product, qty=qty, cost=cost,
                unit="кг", direction="Производство", cell_code="A1871", brigadir="QURBONOVA",
                category="остатки", decision="canteen", paid_by="company", unusual=False, usual_qty=None)
    base.update(kw)
    return base


ROWS = [
    # September — the month before
    _row(1, date(2026, 9, 10), "Эклер", 2.0, 100.0),
    _row(2, date(2026, 9, 20), "Пирог", 3.0, 300.0, unit="шт", decision="utilize", paid_by="employee"),
    # October
    _row(3, date(2026, 10, 1), "Эклер", 2.0, 200.0),
    _row(4, date(2026, 10, 1), "Эклер", 1.5, 150.0, category="обрезки", brigadir="OLISHEV", cell_code="B2948"),
    _row(5, date(2026, 10, 17), "Пирог", 2.5, 250.0, unit="шт", decision="staff_give", category="обрезки",
         brigadir="OLISHEV", cell_code="B2948"),
    _row(6, date(2026, 10, 19), "Эклер", 6219.0, 9000.0),                       # the lost comma
    _row(7, date(2026, 10, 20), "Ежевика", 0.5, 50.0, decision="utilize", paid_by="employee", category="уронили",
         brigadir=None, cell_code=None, direction="Логистика", guilty="Жаборов Хусниддин"),
    _row(8, date(2026, 10, 31), "Торт", 1.0, None, unit="шт", decision="none", paid_by="none", category=None,
         secs=None),                                                             # not priced by the sheet
    # November
    _row(9, date(2026, 11, 2), "Эклер", 2.0, 400.0),
]


class Service(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        BrakRecord.__table__.create(cls.engine)
        rows = [dict(r) for r in ROWS]
        # the usual quantity as a read would state it: five small eclair records make 6219 kg unusual
        rows += [_row(100 + i, date(2026, 8, 1 + i), "Эклер", 2.0, 0.0) for i in range(3)]
        bp.mark_unusual(rows)
        cls.Session = sessionmaker(bind=cls.engine)
        with cls.Session() as db:
            db.bulk_insert_mappings(BrakRecord, rows)
            db.commit()
        cls._ids = mock.patch.object(brak, "cell_ids", lambda db, codes: {"A1871": 7})
        cls._ids.start()

    @classmethod
    def tearDownClass(cls):
        cls._ids.stop()
        cls.engine.dispose()

    def setUp(self):
        self.db = self.Session()

    def tearDown(self):
        self.db.close()

    def test_the_month_and_the_month_before(self):
        out = brak.build(self.db, *OCT, brak.Filters())
        self.assertEqual(out["prev"], {"from": "2026-09-01", "to": "2026-09-30"})
        self.assertEqual(out["total"], {"cost": 9650.0, "count": 6, "unpriced": 1})
        self.assertEqual(out["prev_total"], {"cost": 400.0, "count": 2, "unpriced": 0})

    def test_the_unusual_record_is_counted_and_stated(self):
        out = brak.build(self.db, *OCT, brak.Filters())
        u = out["unusual"]
        self.assertEqual((u["count"], u["cost"], u["prev_count"], u["factor"]), (1, 9000.0, 0, bp.UNUSUAL_FACTOR))
        self.assertEqual([t["product"] for t in u["top"]], ["Эклер"])
        day = {p["d"]: p for p in out["trend"]}
        self.assertEqual(len(out["trend"]), 31)
        self.assertEqual((day["2026-10-19"]["cost"], day["2026-10-19"]["unusual"]), (9000.0, 9000.0))
        self.assertEqual((day["2026-10-01"]["cost"], day["2026-10-01"]["unusual"], day["2026-10-01"]["count"]),
                         (350.0, 0.0, 2))
        self.assertEqual(day["2026-10-02"]["count"], 0)
        self.assertEqual(out["largest"][0]["qty"], 6219.0)
        self.assertTrue(out["largest"][0]["unusual"])
        self.assertEqual(out["largest"][0]["usual_qty"], 2.0)
        self.assertEqual(out["largest"][0]["cell_id"], 7)

    def test_every_split_adds_up_to_the_total(self):
        out = brak.build(self.db, *OCT, brak.Filters())
        for part in ("decisions", "paid", "categories"):
            self.assertAlmostEqual(sum(x["cost"] for x in out[part]), 9650.0, msg=part)
            self.assertEqual(sum(x["count"] for x in out[part]), 6, msg=part)
        self.assertEqual({x["key"]: x["cost"] for x in out["decisions"]},
                         {"canteen": 9350.0, "staff_give": 250.0, "utilize": 50.0, "none": 0.0})
        self.assertEqual({x["key"]: x["count"] for x in out["paid"]}, {"company": 4, "employee": 1, "none": 1})
        self.assertEqual(out["categories"][0], {"key": "остатки", "cost": 9200.0, "count": 2})
        self.assertIn({"key": "", "cost": 0.0, "count": 1}, out["categories"])       # a row with no cause

    def test_thirteen_months_end_at_the_period(self):
        months = brak.build(self.db, *OCT, brak.Filters())["months"]
        self.assertEqual(len(months), brak.SPARK_MONTHS)
        self.assertEqual((months[0]["month"], months[-1]["month"]), ("2025-10", "2026-10"))
        self.assertEqual(months[-1]["cost"], 9650.0)
        self.assertEqual(months[-2]["cost"], 400.0)

    def test_brigadir_by_cause_rows_add_up(self):
        m = brak.build(self.db, *OCT, brak.Filters())["matrix"]
        self.assertEqual(m["cols"][:2], ["остатки", "обрезки"])
        rows = {r["brigadir"]: r for r in m["rows"]}
        self.assertEqual(set(rows), {"QURBONOVA", "OLISHEV"})           # the row with no brigadir is no row
        for r in m["rows"]:
            self.assertAlmostEqual(sum(r["cells"]) + r["other"], r["total"])
        self.assertEqual(rows["OLISHEV"]["total"], 400.0)

    def test_cells_and_products(self):
        out = brak.build(self.db, *OCT, brak.Filters())
        self.assertEqual([(c["code"], c["cost"], c["count"]) for c in out["cells"]],
                         [("A1871", 9200.0, 3), ("B2948", 400.0, 2)])
        self.assertEqual(out["cells"][0]["cell_id"], 7)
        self.assertEqual(out["products"][0], {"name": "Эклер", "cost": 9350.0, "count": 3})

    def test_filters_narrow_everything(self):
        f = brak.Filters(brigadir=frozenset({"OLISHEV"}))
        out = brak.build(self.db, *OCT, f)
        self.assertEqual(out["total"], {"cost": 400.0, "count": 2, "unpriced": 0})
        self.assertEqual(out["unusual"]["count"], 0)
        # «not stated» is the empty option: the logistics row has no brigadir
        out = brak.build(self.db, *OCT, brak.Filters(brigadir=frozenset({""})))
        self.assertEqual(out["total"]["count"], 1)
        out = brak.build(self.db, *OCT, brak.Filters(brigadir=frozenset({"", "OLISHEV"})))
        self.assertEqual(out["total"]["count"], 3)

    def test_a_period_that_is_not_a_month_compares_with_the_days_before(self):
        self.assertEqual(brak.prev_period(date(2026, 10, 10), date(2026, 10, 19)),
                         (date(2026, 9, 30), date(2026, 10, 9)))
        self.assertEqual(brak.prev_period(date(2026, 3, 1), date(2026, 3, 31)),
                         (date(2026, 2, 1), date(2026, 2, 28)))

    def test_the_register_pages_sorts_and_searches(self):
        page = brak.records(self.db, *OCT, brak.Filters(), "day", True, 1, 4)
        self.assertEqual((page["total"], page["cost"], page["unpriced"], page["size"]), (6, 9650.0, 1, 4))
        self.assertEqual([r["product"] for r in page["rows"]], ["Торт", "Ежевика", "Эклер", "Пирог"])
        self.assertIsNone(page["rows"][0]["time"])
        self.assertEqual(page["rows"][2]["time"], "09:00")
        last = brak.records(self.db, *OCT, brak.Filters(), "day", True, 2, 4)
        self.assertEqual(len(last["rows"]), 2)
        by_cost = brak.records(self.db, *OCT, brak.Filters(), "cost", True, 1, 50)["rows"]
        self.assertEqual(by_cost[0]["cost"], 9000.0)
        self.assertIsNone(by_cost[-1]["cost"])                         # a row with no figure sits last…
        cheap = brak.records(self.db, *OCT, brak.Filters(), "cost", False, 1, 50)["rows"]
        self.assertEqual(cheap[0]["cost"], 50.0)
        self.assertIsNone(cheap[-1]["cost"])                           # …either way
        found = brak.records(self.db, *OCT, brak.Filters(q="Жаборов"), "day", True, 1, 50)
        self.assertEqual([r["product"] for r in found["rows"]], ["Ежевика"])
        odd = brak.records(self.db, *OCT, brak.Filters(unusual=True), "cost", True, 1, 50)
        self.assertEqual([r["qty"] for r in odd["rows"]], [6219.0])
        bare = brak.records(self.db, *OCT, brak.Filters(unpriced=True), "day", True, 1, 50)
        self.assertEqual([r["product"] for r in bare["rows"]], ["Торт"])
        one = brak.records(self.db, *OCT, brak.Filters(product="Пирог"), "day", True, 1, 50)
        self.assertEqual(one["total"], 1)

    def test_options_are_the_periods_own_values(self):
        o = brak.options(self.db, *OCT)
        self.assertEqual(o["brigadirs"][0], {"value": "QURBONOVA", "count": 3})
        self.assertIn({"value": "", "count": 1}, o["brigadirs"])
        self.assertEqual({c["value"] for c in o["cells"]}, {"A1871", "B2948"})
        self.assertEqual({d["value"] for d in o["decisions"]}, {"canteen", "staff_give", "utilize", "none"})
        self.assertEqual({d["value"] for d in o["directions"]}, {"Производство", "Логистика"})

    def test_one_record_and_a_gone_one(self):
        rid = brak.records(self.db, *OCT, brak.Filters(unusual=True), "cost", True, 1, 1)["rows"][0]["id"]
        self.assertEqual(brak.record(self.db, rid)["qty"], 6219.0)
        self.assertIsNone(brak.record(self.db, 10 ** 9))

    def test_bounds(self):
        b = brak.bounds(self.db)
        self.assertEqual((b["data_from"], b["data_to"], b["priced_to"]),
                         (date(2026, 8, 1), date(2026, 11, 2), date(2026, 11, 2)))

    def test_the_workbook_carries_every_row_in_the_readers_words(self):
        from openpyxl import load_workbook
        cols = [{"key": "day", "label": "Дата"}, {"key": "product", "label": "Продукт"},
                {"key": "cost", "label": "Сумма"}, {"key": "decision", "label": "Решение"},
                {"key": "nonsense", "label": "x"}]
        buf = brak.export_workbook(self.db, *OCT, brak.Filters(), "cost", True, cols,
                                   {"decision": {"canteen": "В столовую"}}, "Отчёт по браку")
        ws = load_workbook(BytesIO(buf.getvalue())).active
        rows = list(ws.iter_rows(values_only=True))
        self.assertEqual(rows[0], ("Дата", "Продукт", "Сумма", "Решение"))        # an unknown column is dropped
        self.assertEqual(len(rows), 7)
        self.assertEqual(rows[1][1:], ("Эклер", 9000, "В столовую"))
        self.assertEqual(rows[-1][2], None)                                      # the unpriced row, blank
        self.assertEqual(rows[-1][3], "none")                                    # a key the page sent no word for


class FakeSheet:
    """A worksheet as gspread hands it over: row 1 formatted, the rest
    unformatted, the grid's empty tail trimmed off the answer."""
    def __init__(self, header, rows, grid_rows=None):
        self.header, self.rows = header, rows
        self.row_count = grid_rows or len(rows) + 1
        self.asked = []

    def row_values(self, n):
        return list(self.header)

    def get(self, rng, **kw):
        self.asked.append((rng, kw))
        lo, hi = (int("".join(ch for ch in part if ch.isdigit())) for part in rng.split(":"))
        # an empty row inside the range comes back as an empty list
        out = [list(r) if any(c not in ("", None) for c in r) else [] for r in self.rows[lo - 2:hi - 1]]
        while out and not out[-1]:
            out.pop()
        return out


class SheetRows(unittest.TestCase):
    HEADER = ["Дата", "Имя", "Фамиля", "Направление", "Филиал", "Ячейка", "Название ячейки", "Бригадир", "Продукт",
              "Ед/изм", "Цена(сум)", "Количество брака", "Причина брака", "Категория брака",
              "Ф,И,О,/Компания (виновный)", "Принятое решение", "Сап Код", "ID", "Реальные цены",
              "Реальная стоимость", "who paid"]
    # 19.10.2026 18:27:48 as a date-time serial
    STAMP = 46314 + (18 * 3600 + 27 * 60 + 48) / 86400

    def _row(self, **kw):
        base = {"Дата": self.STAMP, "Имя": "OG‘ABEK", "Фамиля": "KARIMOV", "Направление": "Производство",
                "Ячейка": "А1871", "Название ячейки": "Участок фасовки", "Бригадир": "QURBONOVA",
                "Продукт": "Эклер  Маленький вессовой", "Ед/изм": "КГ", "Цена(сум)": 94000,
                "Количество брака": 6219, "Причина брака": "ОСТАТКИ", "Категория брака": "остатки",
                "Ф,И,О,/Компания (виновный)": "компания", "Принятое решение": "в столовую (к чаю или переработка)",
                "Сап Код": "F00000437", "ID": 1796107284340.0, "Реальные цены": 94000,
                "Реальная стоимость": 584586000, "who paid": "company"}
        base.update(kw)
        return [base.get(h, "") for h in self.HEADER]

    def _read(self, rows, **kw):
        from app.services import brak_sync
        ws = FakeSheet(self.HEADER, rows, **kw)
        notes = {}
        with mock.patch.object(brak_sync.time, "sleep"):
            return brak_sync.read_rows(ws, notes), notes, ws

    def test_a_row_as_the_sheet_holds_it(self):
        out, notes, ws = self._read([self._row()])
        r = out[0]
        self.assertEqual((r["day"], r["secs"]), (date(2026, 10, 19), 18 * 3600 + 27 * 60 + 48))
        self.assertEqual(r["cell_code"], "A1871")                       # the Cyrillic «А» folded to Latin
        self.assertEqual(r["product"], "Эклер Маленький вессовой")
        self.assertEqual((r["unit"], r["qty"], r["cost"], r["real_price"]), ("кг", 6219.0, 584586000.0, 94000.0))
        self.assertEqual((r["category"], r["decision"], r["paid_by"]), ("остатки", "canteen", "company"))
        self.assertEqual((r["reporter"], r["ext_id"], r["sheet_row"]), ("OG‘ABEK KARIMOV", "1796107284340", 2))
        self.assertEqual(r["decision_raw"], "в столовую (к чаю или переработка)")
        self.assertNotIn("cell_name", r)                                # the workshop name is not kept
        self.assertEqual(ws.asked[0][1]["value_render_option"], "UNFORMATTED_VALUE")
        self.assertEqual(notes["skipped_rows"], 0)

    def test_an_unpriced_row_stays_unpriced(self):
        out, _, _ = self._read([self._row(**{"Реальная стоимость": "#N/A", "Реальные цены": "", "who paid": ""})])
        self.assertIsNone(out[0]["cost"])
        self.assertIsNone(out[0]["real_price"])
        self.assertEqual(out[0]["paid_by"], "none")

    def test_rows_that_are_not_records_are_left_out(self):
        rows = [self._row(), self._row(**{"Продукт": ""}), [""] * len(self.HEADER),
                self._row(**{"Дата": "вчера"}), self._row(**{"Дата": "31.10.2026 17:10:37", "Количество брака": "0,499"})]
        out, notes, _ = self._read(rows, grid_rows=5000)
        self.assertEqual([r["sheet_row"] for r in out], [2, 6])        # a record keeps the row it sits on
        self.assertEqual(out[1]["qty"], 0.499)
        self.assertEqual(notes["skipped_rows"], 2)

    def test_a_tab_that_is_not_the_form_is_refused(self):
        from app.services import brak_sync
        from app.services.ontime_sync import SheetError
        ws = FakeSheet(["Филиал", "Управляющий"], [["Навои", "Дилшодбек"]])
        with self.assertRaises(SheetError) as cm:
            brak_sync.read_rows(ws, {})
        self.assertEqual(cm.exception.code, "no_columns")

    def test_a_long_tab_is_read_in_chunks(self):
        from app.services import brak_sync
        rows = [self._row(**{"ID": i}) for i in range(7)]
        with mock.patch.object(brak_sync, "CHUNK", 3):
            out, _, ws = self._read(rows, grid_rows=100)
        self.assertEqual(len(out), 7)
        self.assertEqual([a[0].split(":")[0] for a in ws.asked], ["A2", "A5", "A8"])


class FakeBook:
    def __init__(self, ws, title="Responses"):
        ws.title = title
        self._ws = ws

    def worksheets(self):
        return [self._ws]

    def get_worksheet(self, i):
        return self._ws


class ReadRun(unittest.TestCase):
    """A whole read on SQLite: the copy is replaced whole, a read that finds
    nothing leaves it alone, and the page is told which happened."""

    def setUp(self):
        from sqlalchemy.dialects.postgresql import JSONB
        from sqlalchemy.ext.compiler import compiles

        from app.models import BrakRead, SheetSource
        from app.services import brak_sync

        @compiles(JSONB, "sqlite")
        def _jsonb(element, compiler, **kw):   # noqa: ANN001 — the read log's notes, on SQLite
            return "JSON"

        self.sync = brak_sync
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        for model in (BrakRecord, BrakRead, SheetSource):
            model.__table__.create(self.engine)
        self.Session = sessionmaker(bind=self.engine)
        with self.Session() as db:
            db.add(SheetSource(name="brak", sheet_id="sheet-1"))
            db.commit()
        self.book = None
        client = mock.Mock()
        client.open_by_key.side_effect = lambda sid: self.book
        self._patches = [
            mock.patch.object(brak_sync, "SessionLocal", self.Session),
            mock.patch.object(brak_sync, "engine", self.engine),
            mock.patch("app.services.sheets_reader.get_client", return_value=client),
            mock.patch("app.services.sheets_reader._reset_client"),
            mock.patch("app.services.action_log.record_system"),
            mock.patch.object(brak_sync.time, "sleep"),
        ]
        for p in self._patches:
            p.start()

    def tearDown(self):
        for p in self._patches:
            p.stop()
        self.engine.dispose()

    def _sheet(self, n, **kw):
        rows = [SheetRows._row(SheetRows, **{"ID": i, "Количество брака": 2, "Реальная стоимость": 100, **kw})
                for i in range(n)]
        return FakeSheet(SheetRows.HEADER, rows)

    def test_a_read_replaces_the_copy_whole(self):
        self.book = FakeBook(self._sheet(6))
        self.assertEqual(self.sync.run_read("test"), {"started": True, "ok": True, "rows": 6})
        self.book = FakeBook(self._sheet(4), title="Лист1")             # a renamed tab: the first one is read
        self.assertEqual(self.sync.run_read("test")["rows"], 4)
        with self.Session() as db:
            self.assertEqual(db.query(BrakRecord).count(), 4)
            state = self.sync.read_state(db)
        self.assertTrue(state["configured"])
        self.assertFalse(state["running"])
        self.assertEqual((state["ok"]["rows"], state["ok"]["first_day"], state["ok"]["last_day"]),
                         (4, "2026-10-19", "2026-10-19"))
        self.assertEqual(state["ok"]["notes"]["unpriced"], 0)

    def test_the_unusual_mark_is_set_by_the_read(self):
        ws = self._sheet(6)
        ws.rows[-1] = SheetRows._row(SheetRows, **{"ID": 99})           # 6219 кг beside five 2 кг records
        self.book = FakeBook(ws)
        self.sync.run_read("test")
        with self.Session() as db:
            odd = db.query(BrakRecord).filter(BrakRecord.unusual.is_(True)).all()
            self.assertEqual([(r.qty, r.usual_qty) for r in odd], [(6219.0, 2.0)])
            self.assertEqual(self.sync.read_state(db)["ok"]["notes"]["unusual"], 1)

    def test_an_empty_sheet_leaves_the_stored_rows(self):
        self.book = FakeBook(self._sheet(3))
        self.sync.run_read("test")
        self.book = FakeBook(FakeSheet(SheetRows.HEADER, []))
        self.assertEqual(self.sync.run_read("test"), {"started": True, "ok": False, "error": "no_rows"})
        with self.Session() as db:
            self.assertEqual(db.query(BrakRecord).count(), 3)
            state = self.sync.read_state(db)
        self.assertFalse(state["last"]["ok"])
        self.assertTrue(state["last"]["error"].startswith("no_rows"))
        self.assertEqual(state["ok"]["rows"], 3)

    def test_no_sheet_named_no_read(self):
        from app.models import SheetSource
        with self.Session() as db:
            db.query(SheetSource).delete()
            db.commit()
        self.assertEqual(self.sync.run_read("test"), {"started": False, "reason": "not_configured"})
        with self.Session() as db:
            self.assertFalse(self.sync.read_state(db)["configured"])


if __name__ == "__main__":
    unittest.main()
