"""The «Mas'ul shaxs» one-shot's data block (services/equipment_people_fill.py)."""
from __future__ import annotations

import unittest

from app import startup
from app.services import equipment_people_fill as fill
from tests import pg_scratch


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

    def test_the_machines_to_add_are_well_formed(self):
        keys = [m["key"] for m in startup.EQUIPMENT_ADD_2026_12_19]
        self.assertEqual(len(keys), len(set(keys)))
        for m in startup.EQUIPMENT_ADD_2026_12_19 + startup.EQUIPMENT_COMPLETE_2026_12_19:
            self.assertTrue(m["people"])
            self.assertTrue(set(m["people"]) <= set(fill.SHIFT_COLS), m)
        for m in startup.EQUIPMENT_ADD_2026_12_19:
            self.assertIn(m["status"], fill.STATUSES, m["key"])
            self.assertTrue(m["name_doc"] and m["department"] and m["cell_code"], m["key"])
            self.assertFalse(set(m) - set(fill.ROW_FIELDS) - {"key", "people"}, m["key"])


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class AddAndFill(unittest.TestCase):
    """`add` → `fill_blank` → `apply` on a real database: a new machine once,
    a found one never twice, blanks filled and nothing else, people set."""

    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.models import Equipment, TurnoverPerson
        from app.services import people
        people._DIR["data"] = None
        self.db = self.pg.Session()
        self.db.query(Equipment).delete()
        self.db.query(TurnoverPerson).delete()
        self.db.add_all([TurnoverPerson(employee_id="11", name="BIRINCHI ODAM", status="W"),
                         TurnoverPerson(employee_id="22", name="IKKINCHI ODAM", status="W")])
        self.rheon = Equipment(name_doc="Rheon", status="", department="", cell_code="",
                               brigadir="Typed by hand")
        self.db.add(self.rheon)
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_add_complete_and_name_people(self):
        from app.models import Equipment
        m = dict(key="nha", name_doc="N.H.A testodelitel", serial="NH-604-2P", status="c",
                 department="Sdoba B 3", cell_code="9412, 9423")
        made = fill.add(self.db, [m], reason="t")
        self.assertEqual(len(made["created"]), 1)
        self.assertEqual(made["log"][0]["action"], "equipment.created")
        nid = made["ids"]["nha"]
        log = fill.fill_blank(self.db, self.rheon.id, "rheon",
                              dict(status="b", department="Sdoba B 3", brigadir="X"), reason="t")
        self.assertEqual([c[0] for c in log[0]["changes"]], ["status", "department"])
        self.assertIsNone(fill.fill_blank(self.db, self.rheon.id, "Not Rheon", {}, reason="t"))
        rep = fill.apply(self.db, [(nid, 1, "11"), (self.rheon.id, 2, "22")], reason="t")
        self.assertEqual(rep["set"], 2)
        self.db.expire_all()
        new = self.db.get(Equipment, nid)
        self.assertEqual((new.responsible_id, new.responsible, new.cell_code), ("11", "BIRINCHI ODAM", "9412, 9423"))
        r = self.db.get(Equipment, self.rheon.id)
        self.assertEqual((r.status, r.department, r.brigadir, r.responsible2_id), ("b", "Sdoba B 3", "Typed by hand", "22"))
        again = fill.add(self.db, [dict(m, serial=" nh-604-2p ")], reason="t")
        self.assertEqual((again["created"], again["ids"]["nha"]), ([], nid))
        self.assertEqual(self.db.query(Equipment).count(), 2)


if __name__ == "__main__":
    unittest.main()
