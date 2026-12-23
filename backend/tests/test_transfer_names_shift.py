"""A transfer to a brigadir with a unit on each shift says WHICH one: the
form's receiver list and the request itself (№3574 went to the wrong shift
under one shared name, 2026-12-23). The stored payload keeps the bare name."""
from __future__ import annotations

import unittest
from datetime import date

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

DAY = date(2026, 12, 22)
ADMIN = {"role": "admin", "sub": "1", "full_name": "Admin"}


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class TransferNamesShift(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import Cell, Factory, LiveDayClose, LiveDocument, Manager
        cls.pg = ScratchDB()
        cls.db = db = cls.pg.Session()
        db.add(Factory(id=1, code="uchtepa"))
        db.flush()
        for i, name, shift in ((2, "Artikova Masuda", 1), (32, "Artikova Masuda", 2),
                               (9, "Raximova Kamola", 1), (10, "Niyozov Izzatilla", 1)):
            db.add(Manager(id=i, name=name, shift=shift, factory_id=1, archived=False))
        db.flush()
        for i, mid in enumerate((2, 32, 9, 10), 1):
            db.add(Cell(id=i, verifix_code=f"900{i}", manager_id=mid, in_load=True))
        for i, target, name in ((1, 32, "Artikova Masuda"), (2, 10, "Niyozov Izzatilla")):
            db.add(LiveDocument(id=i, doc_type="people_exchange", manager_id=9, day=DAY, status="draft",
                                payload={"target_type": "supervisor", "target_manager_id": target,
                                         "target_manager_name": name, "employees": []}))
        db.add(LiveDocument(id=3, doc_type="people_exchange", manager_id=9, day=DAY, status="draft",
                            payload={"target_type": "task", "task_name": "Tozalash", "employees": []}))
        db.add(LiveDayClose(manager_id=2, day=date(2026, 12, 21), closed_by_name="x"))
        db.commit()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.pg.drop()

    def targets(self, day):
        from app.routers import staff_live
        return {u["manager_id"]: u["full_name"] for u in
                staff_live.exchange_targets(day, manager_id=9, db=self.db, caller=ADMIN)}

    def test_the_receiver_list_tells_her_units_apart(self):
        self.assertEqual(self.targets("2026-12-22"), {
            2: "Artikova Masuda · 1-smena", 32: "Artikova Masuda · 2-smena", 10: "Niyozov Izzatilla"})

    def test_the_one_unit_still_open_keeps_its_shift(self):
        self.assertEqual(self.targets("2026-12-21"),
                         {32: "Artikova Masuda · 2-smena", 10: "Niyozov Izzatilla"})

    def test_the_request_names_the_shift_and_the_payload_does_not(self):
        from app.routers import staff_live
        rows = {d["id"]: d for d in staff_live.list_documents(db=self.db, caller=ADMIN)}
        self.assertEqual([rows[i]["target_manager_name"] for i in (1, 2, 3)],
                         ["Artikova Masuda · 2-smena", "Niyozov Izzatilla", None])
        one = staff_live.get_document(1, db=self.db, caller=ADMIN)
        self.assertEqual(one["target_manager_name"], "Artikova Masuda · 2-smena")
        self.assertEqual(one["payload"]["target_manager_name"], "Artikova Masuda")


if __name__ == "__main__":
    unittest.main()
