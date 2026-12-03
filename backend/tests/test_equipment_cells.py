"""«Uskunalar» ↔ cells: what a row's «Mas'ul yacheyka» links (services/equipment_cells.py)."""
import unittest

from app.services.equipment_cells import codes, live

BY_CODE = {"4421": {"id": 5, "brigadir": "Ergashev Muxriddin", "leader": None,
                    "brigadir_key": "supervisor:40", "leader_key": None, "brigadir_vid": "1077"},
           "9412": {"id": 1, "brigadir": "Niyozov Izzatilla", "leader": "Niyozov Izzatilla"},
           "9414": {"id": 3, "brigadir": "Niyozov Izzatilla", "leader": "Yo'ldoshev Abbos"},
           "A0061": {"id": 9, "brigadir": "Axmedova Munisa", "leader": "Umarov Komiljon"}}


class EquipmentCellsTest(unittest.TestCase):
    def test_codes(self):
        self.assertEqual(codes("9412, 9423"), ["9412", "9423"])
        self.assertEqual(codes(" 7314 "), ["7314"])
        self.assertEqual(codes(""), [])
        self.assertEqual(codes(None), [])

    def test_not_linked(self):
        self.assertEqual(live("", BY_CODE), {"cells": [], "cell_brigadir": None, "cell_leader": None,
                                             "cell_brigadirs": [], "cell_leaders": []})
        self.assertEqual(live("0000", BY_CODE)["cells"], [])          # a code the platform does not know

    def test_one_cell_without_a_leader(self):
        out = live("4421", BY_CODE)
        self.assertEqual(out, {"cells": [{"code": "4421", "id": 5}],
                               "cell_brigadir": "Ergashev Muxriddin", "cell_leader": None,
                               "cell_brigadirs": [{"name": "Ergashev Muxriddin", "key": "supervisor:40", "vid": "1077"}],
                               "cell_leaders": []})

    def test_two_cells_keep_order_and_name_a_person_once(self):
        out = live("9414, 9412", BY_CODE)
        self.assertEqual([c["code"] for c in out["cells"]], ["9414", "9412"])
        self.assertEqual(out["cell_brigadir"], "Niyozov Izzatilla")
        self.assertEqual(out["cell_leader"], "Yo'ldoshev Abbos, Niyozov Izzatilla")
        self.assertEqual([p["name"] for p in out["cell_brigadirs"]], ["Niyozov Izzatilla"])
        self.assertEqual([p["name"] for p in out["cell_leaders"]], ["Yo'ldoshev Abbos", "Niyozov Izzatilla"])

    def test_code_case_is_ignored(self):
        self.assertEqual(live("a0061", BY_CODE)["cells"], [{"code": "a0061", "id": 9}])


if __name__ == "__main__":
    unittest.main()
