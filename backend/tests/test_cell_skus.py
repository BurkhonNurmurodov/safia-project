"""The /cells/:id «SKU» card: which catalog lines a cell makes
(`wc_group.lines_of_cell`). Pure — no DB."""
from __future__ import annotations

import unittest
from types import SimpleNamespace as L


class CellSkus(unittest.TestCase):
    lines = [
        L(id=1, active=True, work_center="A28910", wc_group=None),
        L(id=2, active=True, work_center=" a28910 ", wc_group="B"),   # code needs normalising
        L(id=3, active=True, work_center="A28910", wc_group="A"),
        L(id=4, active=False, work_center="A28910", wc_group=None),   # archived
        L(id=5, active=True, work_center="A99999", wc_group=None),
    ]

    def ids(self, code, group):
        from app.services.wc_group import lines_of_cell
        return [p.id for p in lines_of_cell(self.lines, code, group)]

    def test_lettered_cell_takes_its_letter_and_unlettered(self):
        self.assertEqual(self.ids("A28910", "B"), [1, 2])
        self.assertEqual(self.ids("a28910", "В"), [1, 2])   # Cyrillic twin

    def test_unlettered_cell_takes_the_whole_centre(self):
        self.assertEqual(self.ids("A28910", None), [1, 2, 3])

    def test_no_code_no_lines(self):
        self.assertEqual(self.ids(None, None), [])


if __name__ == "__main__":
    unittest.main()
