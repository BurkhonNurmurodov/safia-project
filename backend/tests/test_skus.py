"""«SKUlar» placing rule (`services/skus.place`) — no database.

    ./venv/bin/python -m unittest tests.test_skus
"""
import unittest
from types import SimpleNamespace

from app.services import skus


def L(id, code, name, wc, group=None, op=None, active=True, uom=None):
    return SimpleNamespace(id=id, sap_code=code, name=name, work_center=wc, wc_group=group,
                           op=op, active=active, uom=uom, labor_time=10)


def C(id, wc, group=None):
    return SimpleNamespace(id=id, sap_code=wc, wc_group=group, verifix_code=str(id))


class PlaceTest(unittest.TestCase):
    def test_rules(self):
        lines = {1: [
            L(1, "F1", "Tort", "A1"),                 # unlettered → both lettered cells
            L(2, "F1", "Tort", "A1", op="0040"),      # a second operation: same place
            L(3, "F2", "Eklér", "A1", group="B"),     # lettered → cell B only
            L(4, "", "Xamir", "B9"),                  # no cell at B9 → a cell-less place
            L(5, "F3", "Old", "A1", active=False),    # archived lines are not SKUs
        ]}
        out = skus.place(lines, {1: [C(10, "a1", "A"), C(11, "A1", "B")]})
        self.assertEqual(set(out), {"F1", "F2", "~xamir"})
        self.assertEqual([(p["cell"].id, len(p["lines"])) for p in out["F1"]["places"]],
                         [(10, 2), (11, 2)])
        self.assertEqual([p["cell"].id for p in out["F2"]["places"]], [11])
        self.assertIsNone(out["~xamir"]["places"][0]["cell"])
        self.assertIsNone(out["~xamir"]["sap"])

    def test_same_sku_two_units(self):
        out = skus.place({1: [L(1, "F1", "Tort", "A1")], 2: [L(2, "F1", "Tort ", "A2")]},
                         {1: [C(10, "A1")], 2: [C(20, "A2")]})
        self.assertEqual([p["unit"] for p in out["F1"]["places"]], [1, 2])
        self.assertEqual(out["F1"]["name"], "Tort")


if __name__ == "__main__":
    unittest.main()
