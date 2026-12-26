"""«Ishlayapti» on a cell (services/cell_status.py): a product of it has a ПЛАН
today — read off «Zagruzka fayli», on the plant's 08:00 → 08:00 day."""
import unittest
from datetime import date, datetime, timedelta
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

D = date(2026, 12, 26)


def at(day, hour):
    from app.services import pp_catalog
    return datetime(day.year, day.month, day.day, hour, tzinfo=pp_catalog.TZ)


class TodayTest(unittest.TestCase):
    def test_the_day_turns_at_eight(self):
        from app.services import cell_status
        self.assertEqual(cell_status.today(at(D, 7)), D - timedelta(days=1))
        self.assertEqual(cell_status.today(at(D, 8)), D)
        self.assertEqual(cell_status.today(at(D, 23)), D)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class CellStatusTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()
        cls._patch = mock.patch("app.database.SessionLocal", cls.pg.Session)
        cls._patch.start()

    @classmethod
    def tearDownClass(cls):
        cls._patch.stop()
        cls.pg.drop()

    def setUp(self):
        from app.models import Cell, Manager, PPLineDaily, PPProduct
        from app.services import cell_archive, cell_links, pp_calc
        cell_links.forget()
        cell_archive.forget()
        db = self.db = self.pg.Session()
        db.add_all([Manager(id=1, name="Day", shift=1), Manager(id=2, name="Night", shift=2)])
        db.flush()

        def cell(code, sap, unit, **kw):
            c = Cell(verifix_code=code, sap_code=sap, manager_id=unit, **kw)
            db.add(c)
            return c
        self.a = cell("7001", "A1443", 1, wc_group="A")
        self.b = cell("7002", "A1443", 1, wc_group="B")
        self.zero = cell("7003", "A1500", 1)
        self.fact = cell("7004", "A1600", 1)
        self.bare = cell("0040", None, 1)
        self.night = cell("8001", "A1443", 2)      # the same work centre, another unit
        self.gone = cell("7009", "A1443", 1, archived_at=at(D - timedelta(days=9), 9))
        prods = [PPProduct(manager_id=m, sap_code=s, name=s, work_center=wc, wc_group=g,
                           labor_time=5, uom="dona")
                 for m, s, wc, g in ((1, "S1", "A1443", "A"), (1, "S2", "A1443", "B"),
                                     (1, "S3", "A1500", None), (1, "S4", "A1600", None),
                                     (2, "S1", "A1443", None))]
        db.add_all(prods)
        db.flush()
        keys = {**pp_calc.line_keys(prods[:4]), **pp_calc.line_keys(prods[4:])}

        def qty(i, day, plan, fact):
            p = prods[i]
            db.add(PPLineDaily(manager_id=p.manager_id, date=day, qty_key=p.sap_code,
                               work_center=p.work_center, line_key=keys[p.id],
                               plan_override=plan, actual_override=fact))
        qty(0, D, 100, None)
        qty(2, D, 0, None)          # a typed 0 is no plan
        qty(3, D, None, 40)         # a ФАКТ alone is no plan either
        qty(4, D - timedelta(days=1), 60, None)
        db.commit()

    def tearDown(self):
        from sqlalchemy import text
        self.db.rollback()
        self.db.execute(text("TRUNCATE pp_line_daily, pp_products, cells, managers "
                             "RESTART IDENTITY CASCADE"))
        self.db.commit()
        self.db.close()

    def working(self, now):
        from app.models import Cell
        from app.services import cell_status
        got = cell_status.of_cells(self.db, self.db.query(Cell).all(), now)
        self.assertNotIn(self.gone.id, got)
        self.assertEqual(len(got), 6)
        return {c.verifix_code for c in self.db.query(Cell).all()
                if (got.get(c.id) or {}).get("working")}, got

    def test_a_plan_on_one_product_makes_its_cell_work(self):
        names, got = self.working(at(D, 10))
        self.assertEqual(names, {"7001"})     # not 7002: the plan is group A's
        self.assertEqual(got[self.a.id], {"working": True, "planned": 1, "day": D.isoformat()})
        self.assertEqual(got[self.b.id]["planned"], 0)

    def test_a_night_after_midnight_is_still_its_evenings(self):
        self.assertEqual(self.working(at(D, 2))[0], {"8001"})

    def test_no_cells_asks_nothing(self):
        from app.services import cell_status
        self.assertEqual(cell_status.of_cells(None, []), {})
        self.assertEqual(cell_status.of_cells(None, [self.gone]), {})


if __name__ == "__main__":
    unittest.main()
