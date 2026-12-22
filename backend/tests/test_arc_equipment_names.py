"""ARC «Uskunalar»: the machine's name on a ticket (2026-12-21).

IT's app writes «Не найдено» as the name when nobody picked a machine — on
production all 36 such tickets carried no equipment code — and one person typed
the register's INV code 13000622 into IT's own inventory-number field, so the
card read «13000622 · Не найдено». The register (`routers/arc_legacy._R`) now
reads the placeholder as no name and names the machine from the «Uskunalar»
register by the ticket's INV code. Needs a real Postgres (`SAFIA_TEST_PG`).

2026-12-22: a machine nobody could name is not hidden — «Uskunalar» on «Tahlil»
answers it as ONE row of its own (`unnamed`), and the «Uskuna» filter opens
exactly those tickets (`_machine`).
"""
import unittest
from datetime import datetime, timezone
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class ArcEquipmentNameTest(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from sqlalchemy import text

        from app.models import ArcLegacyRequest, Equipment
        from app.routers import arc_legacy
        self.arc = arc_legacy
        self._patch = mock.patch("app.database.SessionLocal", self.pg.Session)
        self._patch.start()
        arc_legacy._REGISTER = None
        self.db = self.pg.Session()
        self.db.execute(text("TRUNCATE arc_legacy_requests, arc_requests, equipment "
                             "RESTART IDENTITY CASCADE"))
        self.db.add_all([
            Equipment(name_real="Чокотемпер", name_doc="Selmi Oborudovaniya Shok.Bel.", inv_code="13000622"),
            Equipment(name_real="", name_doc="Planetary mikser", inv_code="13000685"),
            # One INV code on two different machines names neither.
            Equipment(name_real="Миксер A", inv_code="13000591"),
            Equipment(name_real="Миксер B", inv_code="13000591"),
        ])
        at = lambda d: datetime(2026, 12, d, 9, tzinfo=timezone.utc)   # noqa: E731
        # `raw` is IT's item, as `normalize_item` stores it beside the columns.
        t = lambda rid, d, **kw: ArcLegacyRequest(remote_id=rid, created_at=at(d),   # noqa: E731
                                                   normalized_status="new", raw=dict(kw), **kw)
        self.db.add_all([
            t("none", 14, equipment_name="Не найдено"),
            t("typed", 15, equipment_name="Не найдено", inventory_number="13000622"),
            t("it_own", 15, equipment_name="Не найдено", inventory_number="507230316"),
            t("picked", 17, equipment_code="13000622", equipment_name="Чокотемпер"),
            t("it_name", 18, equipment_code="13000526", equipment_name="Печь REVENT"),
            t("doc_only", 18, equipment_code="13000685", equipment_name=" "),
            t("shared", 19, equipment_code="13000591", equipment_name="Не найдено"),
            t("plain", 19),
        ])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.arc._REGISTER = None
        self._patch.stop()

    def _names(self) -> dict:
        R = self.arc._R()
        return dict(self.db.query(R.remote_id, R.equipment_name).all())

    def test_the_placeholder_is_no_name_and_a_register_code_names_the_machine(self):
        self.assertEqual(self._names(), {
            "none": None,                 # nobody picked a machine
            "typed": "Чокотемпер",        # the INV code typed into IT's inventory field
            "it_own": None,               # IT's own numbering names nothing here
            "picked": "Чокотемпер",
            "it_name": "Печь REVENT",     # IT's name stands, register or not
            "doc_only": "Planetary mikser",   # no Real name: the Doc name
            "shared": None,               # a code two machines share names none
            "plain": None,
        })

    def test_the_mirror_keeps_what_it_sent(self):
        from app.models import ArcLegacyRequest
        row = self.db.query(ArcLegacyRequest).filter_by(remote_id="typed").one()
        self.assertEqual(row.equipment_name, "Не найдено")

    def test_an_edit_on_the_register_shows_at_once(self):
        from app.models import Equipment
        e = self.db.query(Equipment).filter_by(inv_code="13000622").one()
        e.name_real = "Шоколад темперлаш"
        self.db.commit()
        self.assertEqual(self._names()["typed"], "Шоколад темперлаш")

    def test_the_analysis_counts_no_placeholder_machine(self):
        D = self.arc._derived()
        out = self.arc._equipment(self.db, self.db.query(self.arc._R()), D)
        ids = {m["id"]: m["name"] for m in out["machines"]}
        self.assertEqual(ids, {"13000622": "Чокотемпер", "13000526": "Печь REVENT",
                               "13000685": "Planetary mikser", "13000591": None})
        self.assertNotIn("Не найдено", [t["name"] for t in out["types"]])
        self.assertEqual((out["named"], out["total"]), (5, 8))
        # The first ticket naming a machine is the 15th's typed code, not the
        # 14th's placeholder.
        self.assertTrue(out["since"].startswith("2026-12-15"))

    def test_a_machine_nobody_could_name_is_one_row_of_its_own(self):
        D = self.arc._derived()
        out = self.arc._equipment(self.db, self.db.query(self.arc._R()), D)
        # «none» and «it_own» — IT's placeholder, no INV code, no register
        # name. «typed» is the register's Чокотемпер, «shared» its code.
        self.assertEqual(out["unnamed"]["total"], 2)
        self.assertEqual(out["unnamed"]["open"], 2)
        self.assertTrue(out["unnamed"]["last_at"].startswith("2026-12-15"))
        # Not a machine: no ranking, no count of machines or types holds it.
        self.assertEqual((out["machines_n"], out["types_n"]), (4, 3))

    def test_the_equipment_filter_opens_exactly_the_cards_rows(self):
        f = lambda v: sorted(   # noqa: E731
            r.remote_id for r in self.arc._apply_filters(
                self.db.query(self.arc._R()), {"equipment": v}, self.arc._derived(), self.db).all())
        self.assertEqual(f("unnamed"), ["it_own", "none"])
        self.assertEqual(f("named"), ["doc_only", "it_name", "picked", "shared", "typed"])
        self.assertEqual(len(f("all")), 8)

    def test_search_finds_a_ticket_by_the_register_name(self):
        rows = self.arc._apply_filters(self.db.query(self.arc._R()), {"q": "Чокотемпер"},
                                       self.arc._derived(), self.db).all()
        self.assertEqual(sorted(r.remote_id for r in rows), ["picked", "typed"])


if __name__ == "__main__":
    unittest.main()
