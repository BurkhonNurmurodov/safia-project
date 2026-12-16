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


if __name__ == "__main__":
    unittest.main()
