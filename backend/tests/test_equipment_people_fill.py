"""The «Mas'ul shaxs» one-shot's data block (services/equipment_people_fill.py)."""
from __future__ import annotations

import unittest

from app import startup
from app.services import equipment_people_fill as fill


class EquipmentPeopleBlock(unittest.TestCase):
    def test_parse_reads_id_shift_vid_and_skips_notes(self):
        block = """
        # a comment
        12 1 4321   Жаннаев А → Jonnayev Asliddin
        12 2 98     2-smena Yomg'irov Farxod

        """
        self.assertEqual(fill.parse(block), [(12, 1, "4321"), (12, 2, "98")])

    def test_parse_refuses_a_third_shift(self):
        with self.assertRaises(ValueError):
            fill.parse("5 3 777")

    def test_the_shipped_blocks_parse_and_name_each_slot_once(self):
        for flag, block in startup.EQUIPMENT_PEOPLE_BLOCKS.items():
            rows = fill.parse(block)
            # an empty pass would set its flag and write nothing
            self.assertTrue(rows, flag)
            slots = [(eid, shift) for eid, shift, _ in rows]
            self.assertEqual(len(slots), len(set(slots)), flag)


if __name__ == "__main__":
    unittest.main()
