"""The header search finds the equipment register's machines (routers/search.py,
2026-12-23) — for whoever may open /equipment, and for nobody else.
"""
import unittest

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class SearchEquipmentTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import Bolim, Cell, Equipment, Manager

        cls.pg = ScratchDB()
        db = cls.pg.Session()
        db.add_all([Manager(id=1, name="Azimov Baxtiyor", shift=1),
                    Bolim(id=1, name_uz="Pirog sexi", block="A", floor=2)])
        db.flush()
        db.add(Cell(id=1, verifix_code="7314", manager_id=1, bolim_id=1))
        db.add_all([
            Equipment(id=1, name_real="Миксер китай 30 кг", name_doc="Food Mixer", serial="20246",
                      inv_code="13000757", cell_code="7314", department="old text"),
            Equipment(id=2, name_doc="Bongard pech", inv_code="13000701", department="xleb otdel"),
        ])
        db.commit()
        db.close()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        self.db = self.pg.Session()

    def tearDown(self):
        self.db.close()

    def index(self, payload):
        from app.routers.search import search_index
        return search_index(db=self.db, payload=payload)

    def test_an_admin_gets_every_machine_with_what_finds_it(self):
        got = {e["id"]: e for e in self.index({"role": "admin", "sub": "1"})["equipment"]}
        self.assertEqual(sorted(got), [1, 2])
        self.assertEqual(got[1]["names"], ["Миксер китай 30 кг", "Food Mixer"])
        self.assertEqual((got[1]["inv"], got[1]["serial"], got[1]["cell"]), ("13000757", "20246", "7314"))
        # the linked cell's bo'lim, as the register's own column prints it
        self.assertEqual([b["names"]["uz"] for b in got[1]["bolims"]], ["Pirog sexi"])
        self.assertEqual((got[2]["names"], got[2]["bolims"], got[2]["department"]),
                         (["Bongard pech"], [], "xleb otdel"))

    def test_a_role_that_cannot_open_the_register_gets_none(self):
        self.assertEqual(self.index({"role": "top-manager", "sub": "2"})["equipment"], [])


if __name__ == "__main__":
    unittest.main()
