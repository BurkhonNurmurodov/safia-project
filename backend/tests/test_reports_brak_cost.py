"""«Hisobotlar» — the cost of defects (2026-12-08).

The operator: «we need to able to see cost of defects figure». It is «Brak
hisoboti»' own headline — the sheet's «Реальная стоимость» of the records FILED
in the month, `brak.totals` (the page's `_span` over `_daily`) — read through
`routers/reports._brak_cost_by_month`:

- the whole-plant report reads the WHOLE sheet (cell-less retail and logistics
  records included — the number /brak shows with only the month picked); a
  narrowed one reads the records filed on its units' cells, on its shift;
- `services/reports.compose` prints it after the cost of waiting in the
  Executive summary, and in Key figures with the two facts the page states
  beside every total: the unusual quantities' money and the records not priced;
- totals, so their change is withheld while the month runs; «—», never 0, when
  the sheet was never read.
"""
import os
import unittest
from datetime import date

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.dialects.postgresql import JSONB  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.models import BrakRecord, Cell, Manager  # noqa: E402
from app.routers import reports as reports_router  # noqa: E402
from app.services import brak, reports  # noqa: E402


@compiles(JSONB, "sqlite")
def _jsonb(element, compiler, **kw):   # noqa: ANN001 — the cells' and units' meta columns, on SQLite
    return "JSON"


def _months(partial: bool) -> list[dict]:
    return [
        {"from": date(2026, 10, 1), "to": date(2026, 10, 31), "end": date(2026, 10, 31),
         "partial": False, "ym": "2026-10"},
        {"from": date(2026, 11, 1), "to": date(2026, 11, 20 if partial else 30),
         "end": date(2026, 11, 30), "partial": partial, "ym": "2026-11"},
    ]


def _compose(brak_cost, partial=False) -> dict:
    return reports.compose({
        "months": _months(partial), "unit_ids": {1},
        "plan": {}, "eff": {}, "sload": {}, "att": {}, "vkinds": {}, "ontime": {},
        "arc": {}, "kpi": {}, "audits": {}, "turnover": {}, "idle": {}, "idle_share": {},
        "cost": None, "qual": {}, "qual_n": {}, "xav": {}, "vfx_scope": None, "brak": {},
        **({} if brak_cost is None else {"brak_cost": brak_cost}),
        "scope": {"units": 1},
    })


def _rows(out: dict, section: str) -> dict:
    sec = next(s for s in out["sections"] if s["key"] == section)
    return {r["key"]: r for b in sec["blocks"] for r in b["rows"]}


COST = {"2026-10": {"cost": 9_650_000.4, "unusual": 9_000_000.0, "unpriced": 1},
        "2026-11": {"cost": 400_000.0, "unusual": 0.0, "unpriced": 12}}


class FoldTest(unittest.TestCase):
    def test_summary_after_the_cost_of_waiting(self):
        rows = _rows(_compose(COST), "summary")
        r = rows["defects.brakCost"]
        self.assertEqual(r["values"], [9_650_000, 400_000])
        self.assertEqual(r["fmt"], "money")
        self.assertEqual(r["section"], "defects")
        self.assertEqual(r["delta"], -9_250_000)
        # Only the cost in the summary — the two facts beside it are Key figures'.
        self.assertNotIn("defects.brakUnusual", rows)
        self.assertNotIn("defects.brakUnpriced", rows)
        keys = list(rows)
        self.assertEqual(keys.index("defects.brakCost"), keys.index("quality.complaints") - 1)

    def test_key_figures_carry_the_two_facts_beside_it(self):
        rows = _rows(_compose(COST), "figures")
        keys = list(rows)
        i = keys.index("defects.brakCost")
        self.assertEqual(keys[i:i + 3], ["defects.brakCost", "defects.brakUnusual", "defects.brakUnpriced"])
        self.assertEqual(rows["defects.brakUnusual"]["values"], [9_000_000, 0])
        self.assertEqual(rows["defects.brakUnpriced"]["values"], [1, 12])
        self.assertEqual(rows["defects.brakUnpriced"]["fmt"], "int")
        # «Lider hisobotlari» stays last (the page fills it).
        self.assertEqual(keys[-2:], ["defects.brak", "checklist.avg"])

    def test_change_withheld_while_the_month_runs(self):
        out = _compose(COST, partial=True)
        for table in ("summary", "figures"):
            r = _rows(out, table)["defects.brakCost"]
            self.assertIsNone(r["delta"])
            self.assertEqual(r["no_delta"], "partial")

    def test_never_read_is_a_dash_never_zero(self):
        r = _rows(_compose({"2026-11": COST["2026-11"]}), "figures")
        self.assertEqual(r["defects.brakCost"]["values"], [None, 400_000])
        self.assertIsNone(r["defects.brakCost"]["delta"])
        r = _rows(_compose(None), "summary")["defects.brakCost"]
        self.assertEqual(r["values"], [None, None])

    def test_not_a_section(self):
        self.assertNotIn("defects", [s["key"] for s in _compose(COST)["sections"]])


def _rec(n, day, cost, cell, **kw):
    base = dict(sheet_row=n, day=day, product="Эклер", qty=2.0, cost=cost, unit="кг",
                direction="Производство", cell_code=cell, decision="none", unusual=False)
    base.update(kw)
    return base


class TotalsTest(unittest.TestCase):
    """Two units: 1 (shift 1) with cells A1 and A2, 2 (shift 2) with B1; a
    retail record on no cell; an unusual quantity; a record not priced."""

    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        for model in (Manager, Cell, BrakRecord):
            model.__table__.create(self.engine)
        self.Session = sessionmaker(bind=self.engine)
        self.db = self.Session()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def _seed(self):
        self.db.add_all([Manager(id=1, name="Bir", shift=1), Manager(id=2, name="Ikki", shift=2)])
        self.db.add_all([Cell(id=11, manager_id=1, verifix_code="A1"), Cell(id=12, manager_id=1, verifix_code="A2"),
                         Cell(id=21, manager_id=2, verifix_code="B1")])
        self.db.bulk_insert_mappings(BrakRecord, [
            _rec(1, date(2026, 11, 3), 100.0, "A1"),
            _rec(2, date(2026, 11, 4), 50.0, "A2", unusual=True),
            _rec(3, date(2026, 11, 5), None, "A2"),                        # not priced
            _rec(4, date(2026, 11, 6), 30.0, "B1"),
            _rec(5, date(2026, 11, 7), 7.0, None, direction="Розница"),   # a shop's: no cell
            _rec(6, date(2026, 10, 31), 1000.0, "A1"),                     # the month before
        ])
        self.db.commit()

    NOV = (date(2026, 11, 1), date(2026, 11, 30))

    def test_whole_sheet_counts_every_record(self):
        self._seed()
        t = brak.totals(self.db, *self.NOV)
        self.assertEqual((t["cost"], t["count"], t["unusual_cost"], t["unpriced"]), (187.0, 5, 50.0, 1))

    def test_the_page_total_with_only_the_month_picked(self):
        self._seed()
        t = brak.totals(self.db, *self.NOV)
        page = brak.build(self.db, *self.NOV, brak.Filters())
        self.assertEqual((t["cost"], t["count"], t["unpriced"]),
                         (page["total"]["cost"], page["total"]["count"], page["total"]["unpriced"]))
        self.assertEqual(t["unusual_cost"], page["unusual"]["cost"])

    def test_narrowed_by_units_and_shift(self):
        self._seed()
        self.assertEqual(brak.totals(self.db, *self.NOV, units=[1])["cost"], 150.0)
        self.assertEqual(brak.totals(self.db, *self.NOV, units=[2])["cost"], 30.0)
        self.assertEqual(brak.totals(self.db, *self.NOV, shift=2)["cost"], 30.0)
        self.assertEqual(brak.totals(self.db, *self.NOV, units=[1, 2], shift=1)["cost"], 150.0)
        self.assertEqual(brak.totals(self.db, *self.NOV, units=[1, 2])["count"], 4)   # the shop's is out

    def test_never_read_is_none(self):
        self.assertIsNone(brak.totals(self.db, *self.NOV))

    def test_the_router_per_month_and_its_link_cells(self):
        self._seed()
        out = reports_router._brak_cost_by_month(self.db, _months(False), None, None)
        self.assertEqual(out["2026-11"], {"cost": 187.0, "unusual": 50.0, "unpriced": 1})
        self.assertEqual(out["2026-10"], {"cost": 1000.0, "unusual": 0.0, "unpriced": 0})
        self.assertEqual(reports_router._brak_cost_by_month(self.db, _months(False), [2], None)["2026-11"]["cost"],
                         30.0)
        self.assertIsNone(reports_router._brak_cells(self.db, None, None))
        self.assertEqual(reports_router._brak_cells(self.db, [1], None), ["A1", "A2"])
        self.assertEqual(reports_router._brak_cells(self.db, None, 2), ["B1"])


if __name__ == "__main__":
    unittest.main()
