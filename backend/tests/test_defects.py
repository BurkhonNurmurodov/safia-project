"""«Nuqsonlar» (/defects, 2026-11-30): a cell's defects per SKU per day —
rows that stand from today on, counts in the line's own unit, brak % of the
typed ФАКТ, and a catalog edit carrying the defects with the line.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_defects
"""
import unittest
from datetime import date, timedelta
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

D = date(2026, 11, 30)          # a Monday
ADMIN = {"role": "admin", "sub": "1", "full_name": "Admin", "role_id": None}


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class DefectsTest(unittest.TestCase):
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
        from app.routers import defects as R
        from app.services import cell_archive, cell_links, pp_calc
        cell_links.forget()
        cell_archive.forget()
        self.R = R
        self.today = mock.patch.object(R, "_today", lambda _db, _shift: self.now)
        self.today.start()
        # who is an admin is capabilities' question, tested elsewhere
        self.admin = mock.patch.object(R, "page_admin", lambda _db, p, _page: (p or {}).get("role") == "admin")
        self.admin.start()
        self.now = D
        db = self.db = self.pg.Session()
        db.add(Manager(id=1, name="Unit", shift=1))
        db.flush()
        self.cell = Cell(verifix_code="7001", sap_code="A1443", manager_id=1)
        p1 = PPProduct(manager_id=1, sap_code="S1", name="Эклер", work_center="A1443",
                       labor_time=10, uom="dona")
        p2 = PPProduct(manager_id=1, sap_code="S2", name="Хамир", work_center="A1443",
                       labor_time=5, uom="kg")
        other = PPProduct(manager_id=1, sap_code="S3", name="Торт", work_center="B2000",
                          labor_time=5, uom="dona")
        db.add_all([self.cell, p1, p2, other])
        db.flush()
        keys = pp_calc.line_keys([p1, p2, other])
        for p, plan, fact in ((p1, 720, 700), (p2, 30, 28), (other, 50, 50)):
            for day in (D - timedelta(days=1), D):
                db.add(PPLineDaily(manager_id=1, date=day, qty_key=p.sap_code,
                                   work_center=p.work_center, line_key=keys[p.id],
                                   plan_override=plan, actual_override=fact))
        db.commit()

    def tearDown(self):
        self.today.stop()
        self.admin.stop()
        self.db.rollback()
        self.db.execute(__import__("sqlalchemy").text(
            "TRUNCATE defect_counts, defect_rows, defect_names, pp_line_daily, pp_products, "
            "cells, managers RESTART IDENTITY CASCADE"))
        self.db.commit()
        self.db.close()

    def call(self, fn, *a, **kw):
        return fn(*a, db=self.db, payload=ADMIN, **kw)

    def detail(self, fn, *a, **kw):
        try:
            self.call(fn, *a, **kw)
        except Exception as e:          # HTTPException
            return e.detail["code"]
        self.fail("expected a refusal")

    def test_a_week_of_one_sku(self):
        R = self.R
        skus = self.call(R.list_skus, cell=self.cell.id, day=None)["skus"]
        self.assertEqual([s["name"] for s in skus], ["Хамир", "Эклер"])   # not B2000's Торт
        sku = next(s["id"] for s in skus if s["name"] == "Эклер")
        kg = next(s["id"] for s in skus if s["name"] == "Хамир")

        big = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=sku, name="Катта размер"))["defect"]
        self.assertEqual(big["code"], "D01")
        # the same defect spelled in Latin is the same defect — already standing
        self.assertEqual(self.detail(R.add_row, R.RowIn(cell_id=self.cell.id, sku=sku,
                                                        name="katta  razmer")), "already")
        fell = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=sku, name="Ерга тушган"))["defect"]
        self.assertEqual(fell["code"], "D02")

        put = lambda s, i, v, d=D, **_: self.call(R.put_count, R.CountIn(
            cell_id=self.cell.id, sku=s, defect_id=i, date=d.isoformat(), value=v))
        put(sku, big["id"], 9)
        put(sku, fell["id"], 5)
        self.assertEqual(self.detail(put, sku, big["id"], 1.5), "bad_value")     # dona is whole
        # the row did not stand yesterday: nothing to type there
        self.assertEqual(self.detail(put, sku, big["id"], 1, D - timedelta(days=1)), "not_standing")
        self.assertEqual(self.detail(put, sku, big["id"], 1, D + timedelta(days=1)), "future")

        w = self.call(R.get_week, cell=self.cell.id, sku=sku, day=None)
        self.assertEqual([r["code"] for r in w["rows"]], ["D01", "D02"])
        fig = w["figures"]["days"][D.isoformat()]
        self.assertEqual((fig["brak"], fig["fact"]), (14, 700))
        self.assertAlmostEqual(fig["pct"], 2.0)
        self.assertEqual(w["figures"]["total"]["brak"], 14)
        today = next(d for d in w["days"] if d["date"] == D.isoformat())
        self.assertTrue(today["editable"])

        # the order is the hand's
        self.call(R.put_order, R.OrderIn(cell_id=self.cell.id, sku=sku,
                                         defect_ids=[fell["id"], big["id"]]))
        w = self.call(R.get_week, cell=self.cell.id, sku=sku, day=None)
        self.assertEqual([r["code"] for r in w["rows"]], ["D02", "D01"])

        # a kg line takes tenths
        self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=kg, defect_id=big["id"]))
        put(kg, big["id"], 1.5)
        self.assertEqual(self.call(R.get_week, cell=self.cell.id, sku=kg, day=None)
                         ["figures"]["total"]["brak"], 1.5)

        # removal is refused while today holds a number, then ends the row
        self.assertEqual(self.detail(R.remove_row, R.RemoveIn(
            cell_id=self.cell.id, sku=sku, defect_id=fell["id"])), "has_today")
        put(sku, fell["id"], None)
        self.call(R.remove_row, R.RemoveIn(cell_id=self.cell.id, sku=sku, defect_id=fell["id"]))
        w = self.call(R.get_week, cell=self.cell.id, sku=sku, day=None)
        self.assertEqual([r["code"] for r in w["rows"]], ["D01"])

        # a month: the brak counts only where a defect stood
        m = self.call(R.get_month, cell=self.cell.id, sku=sku, month=None)
        self.assertIsNone(m["figures"]["days"]["2026-11-29"]["brak"])
        self.assertEqual(m["figures"]["total"]["brak"], 9)
        self.assertEqual(m["figures"]["total"]["fact"], 700)

    def test_rows_stand_from_today_and_carry_with_the_line(self):
        from app.services import defects as S
        R = self.R
        sku = next(s["id"] for s in self.call(R.list_skus, cell=self.cell.id, day=None)["skus"]
                   if s["name"] == "Эклер")
        big = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=sku, name="Катта размер"))["defect"]
        self.call(R.put_count, R.CountIn(cell_id=self.cell.id, sku=sku, defect_id=big["id"],
                                         date=D.isoformat(), value=3))
        # tomorrow: remove it — it stood on the 30th and stops on the 1st
        self.now = D + timedelta(days=1)
        self.call(R.remove_row, R.RemoveIn(cell_id=self.cell.id, sku=sku, defect_id=big["id"]))
        rows = S.spans(self.db, self.cell.id, S.parse_sku(sku))
        self.assertEqual([(r.from_date, r.to_date) for r in rows], [(D, D + timedelta(days=1))])

        # a labor edit from the 30th on re-keys the line: the defects follow it
        old = S.parse_sku(sku)
        new = (old[0], old[1], "эклер|12#0")
        # another unit's cell on the same identity: not touched by unit 1's edit
        from app.models import Cell, DefectCount, DefectRow, Manager
        self.db.add(Manager(id=2, name="Other", shift=1))
        self.db.flush()
        far = Cell(verifix_code="7002", sap_code="A1443", manager_id=2)
        self.db.add(far)
        self.db.flush()
        self.db.add(DefectRow(cell_id=far.id, qty_key=old[0], work_center=old[1], line_key=old[2],
                              defect_id=big["id"], from_date=D))
        self.db.add(DefectCount(cell_id=far.id, qty_key=old[0], work_center=old[1], line_key=old[2],
                                defect_id=big["id"], date=D, value=7))
        self.db.flush()
        self.assertEqual(S.carry(self.db, 1, {old: new}, D), 2)
        self.assertEqual(S.counts(self.db, self.cell.id, new, D, D), {(big["id"], D): 3.0})
        self.assertEqual(S.counts(self.db, far.id, old, D, D), {(big["id"], D): 7.0})

    def test_week_pct_pairs_brak_with_its_own_fact(self):
        """Today's brak typed before today's ФАКТ must not lift the week's %."""
        from types import SimpleNamespace
        from app.services import defects as S
        y, t = D - timedelta(days=1), D
        rows = [SimpleNamespace(defect_id=1, from_date=y, to_date=None)]
        cnt = {(1, y): 10.0, (1, t): 6.0}
        rec = {"days": {y: (500.0, 500.0), t: (500.0, 0.0)}}
        f = S.figures(rows, cnt, rec, [y, t])
        self.assertEqual(f["total"]["brak"], 16)
        self.assertAlmostEqual(f["total"]["pct"], 2.0)        # 10 ÷ 500, not 16 ÷ 500
        self.assertIsNone(f["days"][t.isoformat()]["pct"])

    def test_the_register_and_the_analysis(self):
        """«Ro'yxat» / «Tahlil»: every count as one row; a line's % is the
        sheet's; a group pools its lines; defects ranked by how often."""
        R = self.R
        skus = self.call(R.list_skus, cell=self.cell.id, day=None)["skus"]
        dona = next(s["id"] for s in skus if s["name"] == "Эклер")
        kg = next(s["id"] for s in skus if s["name"] == "Хамир")
        big = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=dona, name="Катта размер"))["defect"]
        fell = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=dona, name="Ерга тушган"))["defect"]
        self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=kg, defect_id=big["id"]))
        for s, i, v in ((dona, big["id"], 9), (dona, fell["id"], 5), (kg, big["id"], 1.4)):
            self.call(R.put_count, R.CountIn(cell_id=self.cell.id, sku=s, defect_id=i,
                                             date=D.isoformat(), value=v))

        ov = lambda **kw: R.get_overview(**{"date_from": (D - timedelta(days=1)).isoformat(),  # noqa: E731
                                            "date_to": None, "factory": None, "shift": None,
                                            "unit": [], "cell": [], "defect": [], **kw},
                                         db=self.db, payload=ADMIN)
        o = ov()
        self.assertEqual(o["period"], {"from": "2026-11-29", "to": "2026-11-30"})
        self.assertEqual(len(o["rows"]), 3)
        row = next(r for r in o["rows"] if r["sku_name"] == "Хамир")
        self.assertEqual((row["value"], row["fact"], row["uom"]), (1.4, 28, "kg"))
        self.assertAlmostEqual(row["pct"], 5.0)
        # the lines ranked by their own %: the kg line's 5 % over the dona line's 2 %
        self.assertEqual([s["name"] for s in o["skus"]], ["Хамир", "Эклер"])
        self.assertAlmostEqual(o["skus"][1]["pct"], 2.0)
        self.assertEqual(o["skus"][1]["last"], D.isoformat())
        # the cell and the whole pool their lines: (14 + 1.4) ÷ (700 + 28)
        self.assertAlmostEqual(o["total"]["pct"], 15.4 * 100 / 728)
        self.assertAlmostEqual(o["cells"][0]["pct"], 15.4 * 100 / 728)
        self.assertEqual((o["total"]["cells_brak"], o["total"]["skus_brak"], o["total"]["records"]), (1, 2, 3))
        self.assertEqual([d["date"] for d in o["trend"]], [D.isoformat()])   # nothing stood on the 29th
        # the defects by how often they were written down, never by summed units
        self.assertEqual([(d["defect_id"], d["times"]) for d in o["defects"]],
                         [(big["id"], 2), (fell["id"], 1)])
        self.assertEqual([d["code"] for d in o["facets"]["defects"]], ["D01", "D02"])

        # one defect: its own rows and its own %, the facets still whole
        one = ov(defect=[fell["id"]])
        self.assertEqual(len(one["rows"]), 1)
        self.assertAlmostEqual(one["total"]["pct"], 5 * 100 / 700)
        self.assertEqual(len(one["facets"]["defects"]), 2)
        # a unit nobody wrote in: nothing
        self.assertEqual(ov(unit=[99])["rows"], [])
        # a leader of no cell reads nothing
        leader = {"role": "leader", "sub": "9", "full_name": "L", "role_id": 1}
        self.assertEqual(R.get_overview(date_from=None, date_to=None, factory=None, shift=None,
                                        unit=[], cell=[], defect=[], db=self.db, payload=leader)["rows"], [])

    def test_a_typed_zero_is_an_answer(self):
        """The leaders' checklist (2026-12-22): every SKU the cell worked on
        wants a typed number, 0 included; an empty line is no answer."""
        from app.services import defects as S
        R = self.R
        skus = {s["name"]: s for s in self.call(R.list_skus, cell=self.cell.id, day=None)["skus"]}
        self.assertEqual([s["filled"] for s in skus.values()], [False, False])
        sku, kg = skus["Эклер"]["id"], skus["Хамир"]["id"]
        put = lambda s, i, v: self.call(R.put_count, R.CountIn(
            cell_id=self.cell.id, sku=s, defect_id=i, date=D.isoformat(), value=v))
        done = lambda d=D: {s["name"]: s["filled"] for s in S.progress(self.db, [self.cell], d)[self.cell.id]}
        one = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=sku, name="Катта"))["defect"]["id"]
        two = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=sku, name="Кичик"))["defect"]["id"]
        self.assertEqual(done(), {"Эклер": False, "Хамир": False})          # a line alone is not one
        self.assertEqual(put(sku, one, 0)["value"], 0)
        self.assertEqual(done(), {"Эклер": True, "Хамир": False})           # one line is enough
        row = self.call(R.get_week, cell=self.cell.id, sku=sku, day=None)["rows"][0]
        self.assertEqual(row["values"], {D.isoformat(): 0})
        # «none today» is no defect: not on the register, not in the counts of one
        put(sku, two, 3)
        ov = S.overview(self.db, [self.cell], D, D, {self.cell.id: D}, None)
        self.assertEqual([float(x.value) for x in ov["counts"]], [3.0])
        put(sku, two, None)
        self.assertEqual(done()["Эклер"], True)
        put(sku, one, None)                                                 # a blank clears it
        self.assertEqual(done()["Эклер"], False)
        self.assertEqual(done(D + timedelta(days=1)), {})                   # did not work: owes nothing
        self.assertIsNotNone(kg)

    def test_rename_is_admins_and_unique(self):
        R = self.R
        sku = self.call(R.list_skus, cell=self.cell.id, day=None)["skus"][0]["id"]
        a = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=sku, name="Катта разер"))["defect"]
        self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=sku, name="Кичик размер"))
        self.assertEqual(self.call(R.rename, a["id"], R.NameIn(name="Катта размер"))["name"],
                         "Катта размер")
        self.assertEqual(self.detail(R.rename, a["id"], R.NameIn(name="kichik razmer")), "name_taken")
        leader = {"role": "leader", "sub": "9", "full_name": "L", "role_id": 1}
        with self.assertRaises(Exception):
            R.rename(a["id"], R.NameIn(name="X"), db=self.db, payload=leader)


if __name__ == "__main__":
    unittest.main()
