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
        # stored in the list's script, with the admin's own capitals
        self.assertEqual(self.call(R.rename, a["id"], R.NameIn(name="Катта  размер PVX"))["name"],
                         "Katta razmer PVX")
        self.assertEqual(self.detail(R.rename, a["id"], R.NameIn(name="kichik razmer")), "name_taken")
        self.assertEqual(self.detail(R.rename, a["id"], R.NameIn(name="Brak yo'q")), "not_a_defect")
        leader = {"role": "leader", "sub": "9", "full_name": "L", "role_id": 1}
        with self.assertRaises(Exception):
            R.rename(a["id"], R.NameIn(name="X"), db=self.db, payload=leader)

    def test_brak_yoq_is_not_a_defect_and_names_are_standard(self):
        """2026-12-28: a name that says «none» never joins the list; a real one
        joins it in the standard spelling, one entry per spelling."""
        R = self.R
        sku = self.call(R.list_skus, cell=self.cell.id, day=None)["skus"][0]["id"]
        add = lambda name: R.RowIn(cell_id=self.cell.id, sku=sku, name=name)        # noqa: E731
        for junk in ("0", "brak yuq", "брак йук", "brak yo`q", "Bbrak yuq", "нет брака", "-"):
            self.assertEqual(self.detail(R.add_row, add(junk)), "not_a_defect", junk)
        self.assertEqual(self.call(R.list_names), [])
        past = self.call(R.add_row, add("PAST  BULGAN"))["defect"]
        self.assertEqual((past["code"], past["name"]), ("D01", "Past bulgan"))
        red = self.call(R.add_row, add("Кизариб кетган"))["defect"]
        self.assertEqual(red["name"], "Kizarib ketgan")
        # қ typed as к, another script, another case: the same defect
        self.assertEqual(self.detail(R.add_row, add("QIZARIB KETGAN")), "already")
        self.assertEqual(self.call(R.add_row, add("Kremi yo'q"))["defect"]["name"], "Kremi yo'q")

    def test_the_list_is_standardised_and_no_score_moves(self):
        """The one-shot of 2026-12-28: every «none» name becomes ONE entry out
        of the list, its rows end before `NONE_END`, no number is removed — so
        a past day's task №14 reads answered exactly as before — duplicates
        become one entry, and every name takes the standard spelling."""
        from app.models import DefectCount, DefectName, DefectRow
        from app.services import defects as S, defects_standard as X
        R = self.R
        skus = {s["name"]: s["id"] for s in self.call(R.list_skus, cell=self.cell.id, day=None)["skus"]}
        dona, kg = S.parse_sku(skus["Эклер"]), S.parse_sku(skus["Хамир"])
        y = D - timedelta(days=1)
        names = {}
        for code, name in (("D01", "Katta razmer"), ("D02", "0"), ("D03", "Bbrak yuq"),
                           ("D04", "брак йук"), ("D05", "Кизариб кетган"), ("D06", "Qizarib ketgan"),
                           ("D07", "PAST BULGAN"), ("D08", "Остаткада"), ("D09", "Остаткада бор")):
            names[code] = DefectName(code=code, name=name)
            self.db.add(names[code])
        self.db.flush()
        i = {c: n.id for c, n in names.items()}

        def row(ident, code, lo, hi=None, pos=0):
            self.db.add(DefectRow(cell_id=self.cell.id, qty_key=ident[0], work_center=ident[1],
                                  line_key=ident[2], defect_id=i[code], from_date=lo, to_date=hi, pos=pos))

        def num(ident, code, day, v):
            self.db.add(DefectCount(cell_id=self.cell.id, qty_key=ident[0], work_center=ident[1],
                                    line_key=ident[2], defect_id=i[code], date=day, value=v, by_name=code))

        # Эклер: two «none» rows and nothing real; one holds real brak
        row(dona, "D02", y); row(dona, "D03", D, pos=1)
        num(dona, "D02", y, 0); num(dona, "D02", D, 0); num(dona, "D03", D, 4)
        # Хамир: a «none» row beside a real one, and one defect under two spellings
        row(kg, "D04", y); row(kg, "D01", y, pos=1); row(kg, "D05", y, pos=2); row(kg, "D06", D, pos=3)
        row(kg, "D09", D, pos=4)
        num(kg, "D04", D, 0); num(kg, "D05", D, 1.5); num(kg, "D06", D, 0.5)
        self.db.commit()

        done = lambda d: {s["name"]: s["filled"] for s in S.progress(self.db, [self.cell], d)[self.cell.id]}  # noqa: E731
        brak = lambda sku: self.call(R.get_week, cell=self.cell.id, sku=sku, day=None)["figures"]["days"][D.isoformat()]["brak"]  # noqa: E731
        before = (done(y), done(D), brak(skus["Эклер"]), brak(skus["Хамир"]))
        self.assertEqual(before, ({"Эклер": True, "Хамир": False}, {"Эклер": True, "Хамир": True}, 4, 2))

        with mock.patch.object(X, "NONE_END", D + timedelta(days=1)):
            out = X.apply(self.db)
            self.db.commit()
            # nobody's answer and no brak moved
            self.assertEqual((done(y), done(D), brak(skus["Эклер"]), brak(skus["Хамир"])), before)
            self.assertEqual(out["none"], ["D02 «0»", "D03 «Bbrak yuq»", "D04 «брак йук»"])
            self.assertEqual((out["unnamed"], out["none_lines"], out["none_counts"], out["none_brak"]),
                             ("D02", 2, 3, 1))
            self.assertEqual(out["merged"], [("D06 «Qizarib ketgan»", "D05 «Кизариб кетган»"),
                                             ("D09 «Остаткада бор»", "D08 «Остаткада»")])
            self.assertEqual({c: b for c, _a, b in out["renamed"]},
                             {"D05": "Qizarib ketgan", "D07": "Past bo'lgan", "D08": "Ostatkada"})
            # a second pass finds nothing left
            again = X.apply(self.db)
            self.assertEqual((again["none"], again["merged"], again["renamed"]), ([], [], []))
            self.assertEqual(X.sweep(self.db), 0)

        # the list: real defects only, one entry each
        self.assertEqual([(n["code"], n["name"]) for n in self.call(R.list_names)],
                         [("D01", "Katta razmer"), ("D05", "Qizarib ketgan"),
                          ("D07", "Past bo'lgan"), ("D08", "Ostatkada")])
        gone = self.db.query(DefectName).filter(DefectName.code == "D02").one()
        self.assertEqual((gone.name, gone.merged_into), (X.UNNAMED, None))
        self.assertEqual({n.code: n.merged_into for n in self.db.query(DefectName)
                          .filter(DefectName.merged_into.isnot(None))},
                         {"D03": i["D02"], "D04": i["D02"], "D06": i["D05"], "D09": i["D08"]})
        # every «none» row ended before NONE_END; the numbers were added up, not dropped
        self.assertEqual({(r.from_date, r.to_date) for r in self.db.query(DefectRow)
                          .filter(DefectRow.defect_id == i["D02"])}, {(y, D + timedelta(days=1))})
        self.assertEqual(S.counts(self.db, self.cell.id, dona, y, D), {(i["D02"], y): 0.0, (i["D02"], D): 4.0})
        self.assertEqual(S.counts(self.db, self.cell.id, kg, y, D), {(i["D02"], D): 0.0, (i["D05"], D): 2.0})
        self.assertEqual([(r.from_date, r.to_date) for r in S.spans(self.db, self.cell.id, kg)
                          if r.defect_id == i["D05"]], [(y, None)])
        # the real brak typed under «none» is still on the register, under the one entry
        ov = S.overview(self.db, [self.cell], y, D, {self.cell.id: D}, None)
        self.assertEqual(sorted((x.defect_id, float(x.value)) for x in ov["counts"]),
                         [(i["D02"], 4.0), (i["D05"], 2.0)])

        # nobody adds it again, by its id or by a new spelling
        self.assertEqual(self.detail(R.add_row, R.RowIn(cell_id=self.cell.id, sku=skus["Эклер"],
                                                        defect_id=i["D02"])), "retired")
        self.assertEqual(self.detail(R.add_row, R.RowIn(cell_id=self.cell.id, sku=skus["Эклер"],
                                                        name="brak yoq")), "not_a_defect")
        # a sheet opened before the pass still names the old ids: what it types lands on the one defect
        self.call(R.put_count, R.CountIn(cell_id=self.cell.id, sku=skus["Хамир"], defect_id=i["D06"],
                                         date=D.isoformat(), value=3))
        self.call(R.put_count, R.CountIn(cell_id=self.cell.id, sku=skus["Эклер"], defect_id=i["D03"],
                                         date=D.isoformat(), value=0))
        self.assertEqual(S.counts(self.db, self.cell.id, kg, D, D)[(i["D05"], D)], 3.0)
        self.assertEqual(S.counts(self.db, self.cell.id, dona, D, D), {(i["D02"], D): 0.0})
        self.assertEqual(self.db.query(DefectCount).filter(
            DefectCount.defect_id.in_([i["D03"], i["D04"], i["D06"], i["D09"]])).count(), 0)
        # the next day: the row shows the days it stood, takes no number, and the SKU is owed a real defect
        self.now = D + timedelta(days=1)
        from app.models import PPLineDaily
        for ident in (dona, kg):
            self.db.add(PPLineDaily(manager_id=1, date=self.now, qty_key=ident[0], work_center=ident[1],
                                    line_key=ident[2], plan_override=10, actual_override=10))
        self.db.commit()
        w = self.call(R.get_week, cell=self.cell.id, sku=skus["Эклер"], day=D.isoformat())
        self.assertEqual([(r["code"], r["retired"], r["standing"], r["live"]) for r in w["rows"]],
                         [("D02", True, False, [D.isoformat()])])      # the week starts on D
        self.assertEqual(self.detail(R.put_count, R.CountIn(
            cell_id=self.cell.id, sku=skus["Эклер"], defect_id=i["D02"],
            date=self.now.isoformat(), value=0)), "not_standing")
        self.assertEqual(done(self.now), {"Эклер": False, "Хамир": False})
        real = self.call(R.add_row, R.RowIn(cell_id=self.cell.id, sku=skus["Эклер"], defect_id=i["D01"]))
        self.call(R.put_count, R.CountIn(cell_id=self.cell.id, sku=skus["Эклер"],
                                         defect_id=real["defect"]["id"], date=self.now.isoformat(), value=0))
        self.assertEqual(done(self.now)["Эклер"], True)

    def test_a_number_typed_after_the_cutoff_keeps_its_day(self):
        """A «none» row that already holds a number on or after the cutoff
        (the pass ran late) stands through that day — no typed day is orphaned."""
        from app.models import DefectCount, DefectName, DefectRow
        from app.services import defects as S, defects_standard as X
        R = self.R
        sku = self.call(R.list_skus, cell=self.cell.id, day=None)["skus"][0]["id"]
        ident = S.parse_sku(sku)
        n = DefectName(code="D01", name="brak yuq")
        self.db.add(n)
        self.db.flush()
        y = D - timedelta(days=1)
        self.db.add(DefectRow(cell_id=self.cell.id, qty_key=ident[0], work_center=ident[1],
                              line_key=ident[2], defect_id=n.id, from_date=y))
        self.db.add(DefectCount(cell_id=self.cell.id, qty_key=ident[0], work_center=ident[1],
                                line_key=ident[2], defect_id=n.id, date=D, value=0))
        self.db.commit()
        with mock.patch.object(X, "NONE_END", D):           # the cutoff is already today
            X.apply(self.db)
            self.db.commit()
        self.assertEqual([(r.from_date, r.to_date) for r in S.spans(self.db, self.cell.id, ident)],
                         [(y, D + timedelta(days=1))])
        self.assertTrue(S.progress(self.db, [self.cell], D)[self.cell.id][0]["filled"])


class DefectNamesTest(unittest.TestCase):
    """The shared list's rules need no database."""

    # production's list on 2026-12-28, as the floor typed it
    LIST = ("Katta razmer", "Cheti singan", "Yorilgan", "соч чиккан", "nostandart ezilgan",
            "yerga tushgan", "Korj shishib ketgan", "лист кири чиккан", "Sami itil brak", "0",
            "PAST BULGAN", "QIYSHIQ YOPILGAN", "PISHMAGAN", "Kuyib ketgan", "Bbrak yuq", "Rak yuq",
            "Ganaj oqib ketgan", "Guli kotta siqilgan", "Кизариб кетган", "Теги тешилган",
            "Tagi yorilgan", "Qolibga yopishib qolgan", "brak yuq", "брак йук", "yog'ga tushgan",
            "brak yo`q", "НОСТАНДАРТ", "Olchani danagi bor", "Qizarib ketgan", "BISKVIT QOTIB QOLGAN",
            "Остаткада", "Остаткада бор болган", "Остаткада бор", "krem aralashib ketgan",
            "meyordan ortiq vaznda", "Karamel oqqan", "бисквит йук", "krem chirigan", "suyuq bolgan",
            "krem suyuq", "meyordan ortiq", "Xamirda erimagan margarini bor",
            "Kroshkasi yaxshi sepilmagan", "Lenta yaxshi kesilmagan", "Каймок приход камайтирилган",
            "MUSS SUYUQ CHIQGAN", "Каймокни приходи камайтилган")

    def test_which_names_say_none(self):
        from app.services import defects as S
        self.assertEqual([n for n in self.LIST if S.none_name(n)],
                         ["0", "Bbrak yuq", "Rak yuq", "brak yuq", "брак йук", "brak yo`q"])
        for junk in ("-", "...", "", "Brak yo'q", "нет брака", "без брака", "брака нет", "nuqson yo'q",
                     "yo'q", "йўқ", "нет", "hech narsa", "hammasi yaxshi", "toza", "brak", "Nuqson",
                     "brak bo'lmadi", "brak chiqmadi", "0 brak", "Brak 0 ta", "BRAK YOQ",
                     "defekt yo'q", "brak mavjud emas", "Nuqson aniqlanmadi",
                     # the wider sweep of 2026-12-28: Russian forms, «fine», a lone filler
                     "нет дефектов", "без дефектов", "брака не было", "браков нет", "muammo yo'q",
                     "xato yo'q", "braksiz", "nuqsonsiz", "brak yo'q edi", "ноль", "zero", "пусто",
                     "брак отсутствует", "нормально", "всё хорошо", "все ок", "зур", "аъло",
                     "hech qanday nuqson yo'q", "нет замечаний", "hammasi yaxshi chiqdi",
                     "brak yo q", "brakyoq", "бракйук", "ничего нет", "n/a", "0 ta", "0 dona", "bugun"):
            self.assertTrue(S.none_name(junk), junk)
        # a defect that holds a «no» is still a defect
        for real in ("Kremi yo'q", "Toza emas", "Shakli yaxshi emas", "Rangi yo'q", "Qopqog'i yo'q",
                     "Brak yorlig'i yo'q", "0,5 kg kam", "Nuqson turi yozilmagan", "Boshqa",
                     "Yog' bor", "Teshik bor", "Yorliq xato", "Xato yorliq", "Brak qadoq", "Standart emas",
                     "Normal emas", "Yaxshi pishmagan", "Нет начинки", "Без крема", "Пустой внутри",
                     "A sort emas", "Bo'sh qadoq", "Hech narsa yozilmagan yorliq"):
            self.assertFalse(S.none_name(real), real)

    def test_the_standard_form_and_the_key(self):
        from app.services import defects as S
        self.assertEqual(S.standard_name("  PAST   BULGAN "), "Past bulgan")
        self.assertEqual(S.standard_name("соч чиккан"), "Soch chikkan")
        self.assertEqual(S.standard_name("yog`ga  tushgan"), "Yog'ga tushgan")
        self.assertEqual(S.standard_name("pVX qoldig‘i", case=False), "PVX qoldig'i")
        self.assertEqual(S.standard_name(None), "")
        same = [S.name_key(x) for x in ("Кизариб кетган", "Qizarib ketgan", "qizarib  KETGAN")]
        self.assertEqual(len(set(same)), 1)
        self.assertEqual(S.name_key("yo`q"), S.name_key("yo'q"))
        self.assertNotEqual(S.name_key("Krem suyuq"), S.name_key("Suyuq bo'lgan"))
        # production's list holds exactly one pair under two spellings
        keys = [S.name_key(n) for n in self.LIST if not S.none_name(n)]
        self.assertEqual(len(keys) - len(set(keys)), 1)

    def test_runs_of_days_join_where_they_touch(self):
        from app.services import defects as S
        d = lambda n: date(2026, 12, n)                                           # noqa: E731
        self.assertEqual(S._union([(d(5), d(7)), (d(1), d(3)), (d(3), d(4)), (d(6), None), (d(9), d(12))]),
                         [(d(1), d(4)), (d(5), None)])


if __name__ == "__main__":
    unittest.main()
