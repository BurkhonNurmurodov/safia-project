"""Each Tasker department's cells (2026-11-27): a department holds several
cells, a cell sits in ONE department (`tasker.cells_problem`), and the seed
names every cell once.

    ./venv/bin/python -m unittest tests.test_tasker_cells
"""
import unittest

from app.services.tasker import cells_problem
from app.services.tasker_cells_seed import SEED

CODES = {1: "8121", 2: "8221", 3: "7411", 9: "9999"}
CUR = {"a": {"name": "8121 холодный цех", "cells": [1, 2]}, "b": {"name": "Пирог", "cells": [9]}}


class CellsProblem(unittest.TestCase):
    def test_several_cells_in_one_department(self):
        self.assertIsNone(cells_problem(CUR, "a", [1, 2, 3], CODES, {1, 2, 3}))

    def test_a_cell_in_another_department_is_refused(self):
        msg = cells_problem(CUR, "a", [1, 9], CODES, {1, 2, 9})
        self.assertIn("9999", msg)
        self.assertIn("Пирог", msg)

    def test_an_added_cell_must_be_live(self):
        self.assertIn("#3", cells_problem(CUR, "a", [1, 3], CODES, {1, 2}))

    def test_a_stored_cell_archived_since_stays(self):
        self.assertIsNone(cells_problem(CUR, "a", [1, 2], CODES, {1}))

    def test_a_new_department(self):
        self.assertIsNone(cells_problem(CUR, "c", [3], CODES, {3}))
        self.assertIsNotNone(cells_problem(CUR, "c", [1], CODES, {1}))


class Seed(unittest.TestCase):
    def test_every_cell_once(self):
        cells = [c for _bid, _name, codes in SEED for c in codes]
        self.assertEqual(len(cells), 123)
        self.assertEqual(len(cells), len(set(cells)))
        self.assertEqual(len({bid for bid, _n, _c in SEED}), len(SEED))


if __name__ == "__main__":
    unittest.main()
