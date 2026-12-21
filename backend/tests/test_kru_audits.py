"""«KRU auditlari» (services/kru_audits.py): an audit is ONE score for a
place's day — its minuses all carry it — a place's average is Σ scores ÷
audits, a unit's the average of its places', 100 % audits count, and AXO is
a unit of its own, never in a cell's score (the operator, 2026-12-16)."""
import unittest
from datetime import date
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.models import PanelAuditDay, PanelAuditRow
from app.services import kru_audits as kru, panel_audits as pa

D1, D2 = date(2026, 12, 1), date(2026, 12, 31)
CMAP = {
    "9422": {"id": 1, "code": "9422", "manager_id": 7, "brigadir": "Axmedova Munisa", "shift": 1, "leader": "Ali"},
    "2811": {"id": 2, "code": "2811", "manager_id": 7, "brigadir": "Axmedova Munisa", "shift": 1, "leader": "Vali"},
    "7331": {"id": 3, "code": "7331", "manager_id": 9, "brigadir": "O'razov Asqar", "shift": 2, "leader": "Soli"},
}
NOF = {"shift": None, "unit": [], "place": [], "task": [], "inspector": [], "question": None, "top": False,
       "photo": None, "day": None}


def _f(**kw):
    return {**NOF, **kw}


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class KruAuditsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from sqlalchemy import text
        self.db = self.pg.Session()
        for t in ("panel_audit_rows", "panel_audit_days"):
            self.db.execute(text(f"DELETE FROM {t}"))
        m = date(2026, 12, 1)

        def minus(w, d, total, q="Q1", task="Sanitariya", top=None):
            return PanelAuditRow(kind="kru", month=m, day=date(2026, 12, d), workshop=w, inspector="Inspektor",
                                 total=total, rating=0, task=task, question=q, top=top)

        def day(w, d, rating):
            return PanelAuditDay(kind="kru", month=m, day=date(2026, 12, d), workshop=w, rating=rating)

        cell = "1 - 9422 - Фасовка (кру)"
        self.db.add_all([
            # The operator's example: three audits of one cell — 97 (3 minuses), 92 (2), 70 (1).
            minus(cell, 3, 97, "Q1"), minus(cell, 3, 97, "Q2"), minus(cell, 3, 97, "Q3", top=1),
            minus(cell, 10, 92, "Q1"), minus(cell, 10, 92, "Q4"),
            minus(cell, 20, 70, "Q1"),
            day(cell, 3, 97.0), day(cell, 10, 92.0), day(cell, 20, 70.0),      # the grid holds the same audits
            # A 100 % audit is in the grid only.
            day("2 - 2811 - Тесто (кру)", 5, 100.0),
            # AXO's area carries 9422's code — still AXO's, never 9422's.
            minus("1 - Ахо бисконти 9422 (кру)", 3, 50, "Q9"), day("1 - Ахо бисконти 9422 (кру)", 3, 50.0),
            # A place on no cell, naming nobody.
            minus("Склад сырья (кру)", 4, 60, "Q8"),
            # The other brigadir's cell.
            minus("7331 - Крем (кру)", 6, 85, "Q1"),
        ])
        self.db.commit()
        self.p = [mock.patch.object(pa, "_cmap", return_value=CMAP), mock.patch.object(pa, "_brigs", return_value=[])]
        for p in self.p:
            p.start()

    def tearDown(self):
        for p in self.p:
            p.stop()
        self.db.close()

    def test_a_places_average_is_its_audits_not_its_minuses(self):
        A = kru.analysis(self.db, D1, D2, _f())
        row = next(r for r in A["map"] if r["key"] == "c:9422")
        self.assertEqual(row["audits"], 3)
        self.assertEqual(row["minuses"], 6)
        self.assertEqual(row["avg"], 86.3)                    # (97 + 92 + 70) ÷ 3
        self.assertEqual([v["score"] for v in row["visits"]], [97.0, 92.0, 70.0])

    def test_a_brigadirs_day_for_the_shift_report(self):
        # «Smena hisoboti»' «Audit · KRU»: a unit's day = its places' averages
        # averaged; AXO's 50 on 9422's code is never the brigadir's.
        U = kru.unit_days(self.db, D1, D2)
        self.assertEqual(U[(7, date(2026, 12, 3))]["score"], 97.0)
        self.assertEqual(U[(7, date(2026, 12, 5))]["score"], 100.0)
        self.assertEqual(U[(9, date(2026, 12, 6))]["score"], 85.0)
        self.assertNotIn((7, date(2026, 12, 4)), U)

    def test_a_100_percent_audit_counts(self):
        A = kru.analysis(self.db, D1, D2, _f())
        row = next(r for r in A["map"] if r["key"] == "c:2811")
        self.assertEqual((row["audits"], row["minuses"], row["avg"]), (1, 0, 100.0))
        self.assertEqual(A["clean"], 1)

    def test_axo_is_a_unit_of_its_own(self):
        A = kru.analysis(self.db, D1, D2, _f())
        axo = [r for r in A["map"] if r["kind"] == "axo"]
        self.assertEqual(len(axo), 1)
        self.assertEqual(axo[0]["unit"], "axo")
        units = {u["key"]: u for u in A["units"]}
        self.assertEqual(units["axo"]["avg"], 50.0)
        self.assertEqual(units["other"]["avg"], 60.0)
        # A brigadir = the average of their cells' averages: (86.33… + 100) ÷ 2.
        self.assertEqual(units["m:7"]["avg"], 93.2)
        # The headline is production's: 9422, 2811, 7331 — AXO and the store stay out.
        self.assertTrue(A["production"])
        self.assertEqual(A["places"], 3)
        self.assertEqual(A["avg"], round((86.3333333 + 100 + 85) / 3, 1))

    def test_a_shift_drops_axo_and_the_other_places(self):
        A = kru.analysis(self.db, D1, D2, _f(shift=2))
        self.assertEqual([r["key"] for r in A["map"]], ["c:7331"])
        self.assertEqual(A["avg"], 85.0)

    def test_axo_alone_is_its_own_headline(self):
        A = kru.analysis(self.db, D1, D2, _f(unit=["axo"]))
        self.assertFalse(A["production"])
        self.assertEqual(A["avg"], 50.0)

    def test_a_question_keeps_the_audits_holding_it(self):
        A = kru.analysis(self.db, D1, D2, _f(question="Q1"))
        row = next(r for r in A["map"] if r["key"] == "c:9422")
        self.assertEqual((row["audits"], row["minuses"]), (3, 3))
        self.assertNotIn("c:2811", [r["key"] for r in A["map"]])   # its 100 % audit holds no Q1

    def test_the_register_lists_every_minus_with_its_audit(self):
        R = kru.rows(self.db, D1, D2, _f(place=["c:9422"]), sort="day", desc=False)
        self.assertEqual(R["total"], 6)
        first = R["rows"][0]
        self.assertEqual((first["total"], first["in_audit"]), (97, 3))
        self.assertEqual(first["places"][0]["cell"]["code"], "9422")
        axo = kru.rows(self.db, D1, D2, _f(unit=["axo"]))
        self.assertEqual(axo["total"], 1)
        self.assertEqual(axo["rows"][0]["places"][0]["kind"], "axo")

    def test_the_filters_list_every_place_and_unit(self):
        F = kru.facets(self.db, D1, D2)
        self.assertEqual({p["key"] for p in F["places"]} - {"c:9422", "c:2811", "c:7331"},
                         {p["key"] for p in F["places"] if p["kind"] in ("axo", "other")})
        self.assertEqual({u["key"] for u in F["units"]}, {"m:7", "m:9", "axo", "other"})

    def test_a_brigadirs_filters_list_only_their_unit(self):
        F = kru.facets(self.db, D1, D2, "m:9")
        self.assertEqual({u["key"] for u in F["units"]}, {"m:9"})
        self.assertEqual({p["key"] for p in F["places"]}, {"c:7331"})
        whole = sum(x["count"] for x in kru.facets(self.db, D1, D2)["task"])
        self.assertLess(sum(x["count"] for x in F["task"]), whole)



# The Verifix org the next class stores: 9422 under Axmedova (tied to unit 7),
# 2811 — unit 7's on the cells register — under Karimov Bobur, whom no unit
# here holds, 7331 — unit 9's here — under a subdivision named «АХО», and the
# washing 0020 under «Мойка 1 смена» < «Отдел АХО» with a plain «Бригадир»
# (Uchtepa's own shape, 2026-12-17) whom unit 11 here is tied to.
def _org():
    def div(i, name, parent=None, code=None):
        return {"id": i, "name": name, "parent": parent, "code": code, "raw_code": code, "state": "A",
                "opened": None, "closed": None}

    def emp(i, name, job, unit):
        return {"id": i, "name": name, "status": "W", "hired": None, "dismissed": None, "job": job,
                "div": unit, "unit": unit, "photo": None}

    divs = [div("P", "Производство"), div("A", "Цех A", "P"), div("B", "Цех B", "P"), div("X", "АХО", "P"),
            div("C1", "9422 Фасовка", "A", "9422"), div("C2", "2811 Тесто", "B", "2811"),
            div("C3", "7331 Крем", "X", "7331"), div("D", "Цех D", "P"), div("C4", "9123 Сдоба", "D", "9123"),
            div("OA", "Отдел АХО", "P"), div("W1", "Мойка 1 смена", "OA"),
            div("C5", "0020 Центр. Мойка 1 смена", "W1", "0020")]
    emps = [emp("E7", "AXMEDOVA MUNISA", "JB", "A"), emp("E20", "KARIMOV BOBUR", "JB", "B"),
            emp("E30", "TOSHEV ANVAR", "JA", "X"),
            # 9123: an AXO brigadir alone over a production subdivision — AXO's too
            emp("E40", "RAHIMOV OLIM", "JA", "D"),
            emp("E50", "YULDASHEVA DILNOZA", "JB", "W1")]
    jobs = {"JB": {"id": "JB", "name": "Бригадир"}, "JA": {"id": "JA", "name": "Бригадир АХО 9 час"}}
    return {"divs": {d["id"]: d for d in divs}, "emps": {e["id"]: e for e in emps}, "jobs": jobs}


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class KruVerifixUnitsTest(unittest.TestCase):
    """The units are Verifix's (the operator, 2026-12-17: «work with verifix
    data, not our platform's … unit them by verifix ownership. Exclude AXO
    under one AXO unit»)."""

    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from datetime import datetime, timezone
        from sqlalchemy import text
        from app.models import Manager
        from app.services import verifix_org
        self.db = self.pg.Session()
        for t in ("panel_audit_rows", "panel_audit_days"):
            self.db.execute(text(f"DELETE FROM {t}"))
        self.db.query(Manager).delete()
        self.db.add_all([Manager(id=7, name="Axmedova Munisa", shift=1, vfx_employee_id="E7"),
                         Manager(id=9, name="O'razov Asqar", shift=2),
                         Manager(id=11, name="Yuldasheva Dilnoza", vfx_employee_id="E50")])
        m = date(2026, 12, 1)

        def minus(w, d, total, q="Q1"):
            return PanelAuditRow(kind="kru", month=m, day=date(2026, 12, d), workshop=w, inspector="I",
                                 total=total, rating=0, task="Sanitariya", question=q)

        def day(w, d, rating):
            return PanelAuditDay(kind="kru", month=m, day=date(2026, 12, d), workshop=w, rating=rating)

        self.db.add_all([
            minus("1 - 9422 - Фасовка (кру)", 3, 90), day("1 - 9422 - Фасовка (кру)", 3, 90.0),
            day("2 - 2811 - Тесто (кру)", 5, 100.0),
            minus("7331 - Крем (кру)", 6, 70), day("7331 - Крем (кру)", 6, 70.0),
            minus("9123 - Сдоба (кру)", 7, 60), day("9123 - Сдоба (кру)", 7, 60.0),
            minus("1 - Ахо бисконти 9422 (кру)", 3, 50, "Q9"),
            # A room naming a brigadir only Verifix holds.
            minus("Морозильник Каримов Бобур (кру)", 8, 80, "Q8"),
            # The washing: a cell under «Отдел АХО», and a room naming its brigadir.
            minus("0020 Мойка (кру)", 9, 40), day("0020 Мойка (кру)", 9, 40.0),
            minus("Мойка Юлдашева Дилноза (кру)", 9, 45, "Q7"),
        ])
        self.db.commit()
        cmap = {**CMAP, "9123": {"id": 4, "code": "9123", "manager_id": 9, "brigadir": "O'razov Asqar", "shift": 2,
                                 "leader": "Ozod", "owner": None}}
        cmap["9422"] = {**cmap["9422"], "owner": "Egasi Ali"}
        cmap["20"] = {"id": 5, "code": "0020",       # keyed as `code_key` keys it "manager_id": 11, "brigadir": "Yuldasheva Dilnoza", "shift": None,
                        "leader": None, "owner": None}
        at = datetime(2026, 12, 17, 6, 0, tzinfo=timezone.utc)
        org = _org()
        # The units' own names are read from the table (`_brigs` unpatched): unit 11's room is AXO's.
        self.p = [mock.patch.object(pa, "_cmap", return_value=cmap),
                  mock.patch.object(verifix_org, "stored", return_value=(org, at)),
                  mock.patch.object(verifix_org, "guard", return_value=None)]
        for p in self.p:
            p.start()

    def tearDown(self):
        for p in self.p:
            p.stop()
        self.db.close()

    def test_a_cell_is_the_unit_of_the_brigadir_verifix_stands_over_it(self):
        A = kru.analysis(self.db, D1, D2, _f())
        self.assertEqual(A["units_by"], "verifix")
        where = {r["key"]: r["unit"] for r in A["map"]}
        self.assertEqual(where["c:9422"], "m:7")         # Verifix's brigadir IS unit 7's
        self.assertEqual(where["c:2811"], "v:E20")       # unit 7's here, Karimov's on Verifix
        units = {u["key"]: u for u in A["units"]}
        self.assertEqual(units["v:E20"]["name"], "Karimov Bobur")
        self.assertEqual(units["v:E20"]["shift"], 1)     # the shift its one place stands in here
        self.assertEqual(units["m:7"]["avg"], 90.0)
        self.assertEqual(units["m:7"]["places"], 1)
        # The room naming Karimov is his.
        room = next(r for r in A["map"] if r["kind"] == "room")
        self.assertEqual(room["unit"], "v:E20")

    def test_axo_on_verifix_is_the_one_axo_unit_out_of_the_headline(self):
        A = kru.analysis(self.db, D1, D2, _f())
        where = {r["key"]: (r["unit"], r["kind"]) for r in A["map"]}
        self.assertEqual(where["c:7331"], ("axo", "axo"))   # under «АХО»
        self.assertEqual(where["c:9123"], ("axo", "axo"))   # only an AXO brigadir over it
        self.assertEqual(where["c:20"], ("axo", "axo"))   # «Отдел АХО» above it, its brigadir a plain one
        room = next(r for r in A["map"] if r["name"] == "Мойка Юлдашева Дилноза (кру)")
        self.assertEqual((room["unit"], room["kind"]), ("axo", "axo"))   # the AXO brigadir's room
        units = {u["key"]: u for u in A["units"]}
        # ONE AXO: 7331, 9123, 0020, the washing room and the panel's «Ахо» area
        self.assertEqual(units["axo"]["places"], 5)
        self.assertNotIn("m:9", units)
        self.assertNotIn("m:11", units)
        # The headline: production's places only — 9422, 2811 and Karimov's room.
        self.assertEqual(A["places"], 3)
        self.assertEqual(A["avg"], 90.0)

    def test_the_filters_list_verifix_units_and_the_cells_owner(self):
        F = kru.facets(self.db, D1, D2)
        self.assertEqual({u["key"] for u in F["units"]}, {"m:7", "v:E20", "axo"})
        p = next(p for p in F["places"] if p["key"] == "c:9422")
        self.assertEqual(p["cell"]["owner"], "Egasi Ali")
        R = kru.rows(self.db, D1, D2, _f(unit=["v:E20"]))
        self.assertEqual(R["total"], 1)                    # the room's minus; 2811's audit was clean
        R = kru.rows(self.db, D1, D2, _f(unit=["axo"]))
        self.assertEqual(R["total"], 5)

    def test_no_verifix_read_falls_back_to_the_cells_register(self):
        from app.services import verifix_org
        with mock.patch.object(verifix_org, "stored", return_value=(None, None)), \
                mock.patch.object(verifix_org, "guard", return_value="no_read"):
            A = kru.analysis(self.db, D1, D2, _f())
        self.assertEqual(A["units_by"], "platform")
        where = {r["key"]: r["unit"] for r in A["map"]}
        self.assertEqual((where["c:9422"], where["c:2811"], where["c:7331"]), ("m:7", "m:7", "m:9"))


if __name__ == "__main__":
    unittest.main()


class KruBrigadirHeldTest(unittest.TestCase):
    """A brigadir reads their own unit and refreshes nothing (2026-12-19)."""

    def _own(self, who, admin=False, all_=False):
        from app.routers import kru_audits as r
        with mock.patch("app.capabilities.page_admin", return_value=admin), \
             mock.patch("app.capabilities.page_scope_is_all", return_value=all_):
            return r._own(None, who)

    def test_a_brigadir_is_held_to_their_unit(self):
        from app.routers import kru_audits as r
        own = self._own({"role": "supervisor", "role_id": 9})
        self.assertEqual(own, "m:9")
        self.assertEqual(r._held(_f(unit=["m:7", "axo"]), own)["unit"], ["m:9"])

    def test_a_brigadir_gets_no_analysis(self):
        from fastapi import HTTPException
        from app.routers import kru_audits as r
        with mock.patch("app.capabilities.page_admin", return_value=False), \
             mock.patch("app.capabilities.page_scope_is_all", return_value=False), \
             self.assertRaises(HTTPException) as e:
            r.analysis(db=None, who={"role": "supervisor", "role_id": 9}, f=_f())
        self.assertEqual(e.exception.status_code, 403)

    def test_others_and_whole_plant_grants_are_not_held(self):
        self.assertIsNone(self._own({"role": "admin"}))
        self.assertIsNone(self._own({"role": "shift_manager", "role_id": 3}))
        self.assertIsNone(self._own({"role": "supervisor", "role_id": 9}, all_=True))
        self.assertIsNone(self._own({"role": "supervisor", "role_id": 9}, admin=True))
