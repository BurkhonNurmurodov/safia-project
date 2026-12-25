"""A SERVICE unit — загрузка off AND no production set up — leaves the workload
pages' unit lists (`production._service_unit_ids`, 2026-12-25). A unit that is
off but keeps a catalog (Almaty), and a counted unit with no catalog yet, stay.
"""
import unittest

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class ServiceUnitsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import Manager, PPProduct

        cls.pg = ScratchDB()
        db = cls.pg.Session()
        db.add_all([
            Manager(id=1, name="Counted, no catalog yet", shift=1, zagruzka_on=True),
            Manager(id=2, name="Washing brigadir", zagruzka_on=False),
            Manager(id=3, name="Almaty", shift=1, zagruzka_on=False),
        ])
        db.flush()
        db.add(PPProduct(manager_id=3, sap_code="", name="Samsa", work_center="8898"))
        db.commit()
        db.close()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        self.db = self.pg.Session()

    def tearDown(self):
        self.db.close()

    def test_only_the_off_unit_with_no_production_is_a_service_unit(self):
        from app.routers.production import _service_unit_ids
        self.assertEqual(_service_unit_ids(self.db), {2})

    def test_the_shared_unit_list_marks_it_and_keeps_listing_it(self):
        from app.routers.brigadirs import list_all_managers
        rows = list_all_managers(db=self.db, payload={"role": "admin", "sub": "1"})
        self.assertEqual({r["manager_id"]: r["service"] for r in rows}, {1: False, 2: True, 3: False})

    def test_the_container_split_does_not_offer_it(self):
        from app.routers.container_flow import get_all_units
        got = {u["id"] for u in get_all_units(db=self.db, payload={"role": "admin", "sub": "1"})["units"]}
        self.assertEqual(got, {1, 3})

    def test_the_call_list_has_no_row_for_it(self):
        from datetime import date
        from app.routers.production import _call_rows
        self.assertEqual({r["manager_id"] for r in _call_rows(self.db, date(2026, 12, 25), 85.0)}, {1, 3})

    def test_the_setup_times_form_does_not_offer_it(self):
        from app.routers.setup_times import list_setup_times
        got = list_setup_times(db=self.db, payload={"role": "admin", "sub": "1"})
        self.assertEqual({s["id"] for s in got["supervisors"]}, {1, 3})

    def test_plan_bajarish_does_not_list_it(self):
        from app.routers.plan import get_plan_analysis
        got = get_plan_analysis(date_from=None, date_to=None, factory=None, shift=None,
                                manager_id=[], leader_id=[], cell_id=[], product=[],
                                db=self.db, payload={"role": "admin", "sub": "1"})
        self.assertEqual({u["manager_id"] for u in got["scope_units"]}, {1, 3})


if __name__ == "__main__":
    unittest.main()
