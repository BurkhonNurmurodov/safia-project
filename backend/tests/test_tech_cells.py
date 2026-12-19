"""«Texnologlar biriktiruvi» (/technologists/cells, 2026-12-04): the sheet's
seed (codes with their zero back, an archived or unknown cell tied to nobody,
never twice), the register read both ways, the cell page's tiles, and who may
write.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_tech_cells
"""
import unittest
from datetime import datetime
from unittest import mock

from fastapi import HTTPException

from app.services import tech_cells as T

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


class RulesTest(unittest.TestCase):
    def test_phone_is_its_digits(self):
        self.assertEqual(T.clean_phone("+998 90 919-96-82"), "909199682")
        self.assertEqual(T.clean_phone("909199682"), "909199682")
        self.assertEqual(T.clean_phone("+7 (701) 123-45-67"), "77011234567")
        self.assertEqual(T.clean_phone(None), "")

    def test_shifts_as_typed(self):
        self.assertEqual(T.clean_shifts([3, 1, 1]), "1,3")
        self.assertEqual(T.clean_shifts("1.2.3"), "1,2,3")
        self.assertEqual(T.clean_shifts("1/2"), "1,2")
        self.assertEqual(T.clean_shifts([7, "x"]), "")
        self.assertEqual(T.shift_list("1,2"), [1, 2])
        self.assertEqual(T.shift_list(""), [])

    def test_the_sheet_is_whole(self):
        self.assertEqual(len(T.SEED), 15)
        names = [r[0] for r in T.SEED]
        self.assertEqual(len(set(names)), 15)
        eids = [r[1] for r in T.SEED if r[1]]
        self.assertEqual(len(eids), len(set(eids)))            # nobody twice
        codes = [c for r in T.SEED for c in r[4].split()]
        self.assertEqual(len(codes), 141)                      # 143 rows less the two with no code
        self.assertTrue(all(len(c) == 4 for c in codes))       # Excel's lost zero is back
        self.assertIn("0811", codes)

    def test_the_dec19_list_is_whole(self):
        seeded = {r[0] for r in T.SEED}
        named = [c for _n, codes in T.RENEW_DEC19 for c in codes.split()]
        none = T.RENEW_DEC19_NONE.split()
        self.assertTrue(all(n in seeded for n, _c in T.RENEW_DEC19))   # only people already stored
        self.assertEqual(len(named), 32)
        self.assertEqual(len(none), 43)
        self.assertEqual(len(set(named) | set(none)), 75)              # no cell twice, none on both sides
        self.assertTrue(all(len(c) >= 4 for c in named + none))        # the list's lost zero is back
        self.assertIn("A0061", named)


ADMIN = {"role": "admin", "sub": "1", "full_name": "Admin"}
READER = {"role": "guest", "sub": "2", "full_name": "Kamron"}


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class RegisterTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()
        cls._patch = mock.patch("app.database.SessionLocal", cls.pg.Session)
        cls._patch.start()

    @classmethod
    def tearDownClass(cls):
        cls._patch.stop()
        cls.pg.drop()

    def setUp(self):
        from app.models import Cell, Manager
        from app.routers import tech_cells as R
        self.R = R
        self.patches = [
            mock.patch.object(R, "page_admin", lambda _db, p, _page: p["role"] == "admin"),
            mock.patch.object(R.factory_scope, "viewer_unit_ids", lambda _db, _p: None),
            mock.patch.object(R.action_log, "record", lambda *a, **k: None),
            mock.patch.object(R.people, "directory", lambda _db: {"by_id": {"2673": {"name": "RAXIMOVA XILOLA"}}}),
        ]
        for p in self.patches:
            p.start()
        self.db = self.pg.Session()
        self.db.add(Manager(id=1, name="Aripova Manzura", shift=1))
        self.db.flush()
        for code, unit, arch in (("0811", 1, None), ("0812", 1, None), ("4411", 1, None),
                                 ("7016", None, datetime(2026, 11, 1)), ("9999", None, None)):
            self.db.add(Cell(verifix_code=code, manager_id=unit, archived_at=arch, in_load=unit is not None))
        self.db.commit()
        self.cell = {c.verifix_code: c.id for c in self.db.query(Cell)}

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.db.rollback()
        self.db.execute(__import__("sqlalchemy").text(
            "TRUNCATE technologist_cells, technologists, cells, managers RESTART IDENTITY CASCADE"))
        self.db.commit()
        self.db.close()

    def call(self, fn, who=ADMIN, **kw):
        return fn(db=self.db, payload=who, **kw)

    def board(self):
        b = self.call(self.R.read_board)
        return ({t["name"]: t for t in b["technologists"]}, {c["code"]: c for c in b["cells"]}, b)

    def test_seed_ties_the_active_cells_once(self):
        made, ties = T.seed(self.db)
        self.db.commit()
        self.assertEqual(made, 15)
        people, cells, _ = self.board()
        xilola = people["Raximova Xilola"]
        self.assertEqual(sorted(xilola["cells"]), sorted([self.cell["0811"], self.cell["0812"], self.cell["4411"]]))
        self.assertEqual((xilola["phone"], xilola["shifts"], xilola["employee_id"]), ("998576116", [1], "2673"))
        self.assertEqual(people["Yulvasxodjayeva Zarifa"]["cells"], [])      # 7016 is archived
        self.assertNotIn("7016", cells)                                      # and is not on the board
        self.assertEqual(ties, 3)
        self.assertEqual(T.seed(self.db), (0, 0))                            # a second run adds nothing

    def test_a_list_renews_the_cells_it_names(self):
        T.seed(self.db)
        self.db.commit()
        people, cells, _ = self.board()
        xilola, barno = people["Raximova Xilola"]["id"], people["Rasulova Barno"]["id"]
        self.assertEqual(cells["0811"]["technologists"], [xilola])
        got = T.renew(self.db, ties=(("Rasulova Barno", "0811 9999 7016 5555"), ("Nobody", "4411")),
                      none="0812 4411")
        self.db.commit()
        people, cells, _ = self.board()
        self.assertEqual(cells["0811"]["technologists"], [barno])       # the list wins over ours
        self.assertEqual(cells["9999"]["technologists"], [barno])
        self.assertEqual(cells["0812"]["technologists"], [])            # «нет» — nobody
        self.assertEqual(cells["4411"]["technologists"], [])            # «нет»; the unknown name tied nothing
        self.assertEqual(sorted(got["missing"]), ["cell 5555", "cell 7016", "technologist Nobody"])
        self.assertIn(("0811", ["Raximova Xilola"], ["Rasulova Barno"]), got["changed"])
        again = T.renew(self.db, ties=(("Rasulova Barno", "0811 9999"),), none="0812 4411")
        self.assertEqual(again["changed"], [])                          # a second run changes nothing

    def test_board_reads_both_ways(self):
        t = self.call(self.R.create_technologist, body=self.R.TechIn(
            name="  Abayeva   Sevara ", phone="+998 90 005-91-73", shifts=[2, 1],
            cell_ids=[self.cell["0811"], self.cell["9999"], self.cell["7016"]]))
        people, cells, b = self.board()
        self.assertTrue(b["manager"])
        self.assertEqual(people["Abayeva Sevara"]["phone"], "900059173")
        self.assertEqual(people["Abayeva Sevara"]["shifts"], [1, 2])
        self.assertEqual(sorted(people["Abayeva Sevara"]["cells"]),
                         sorted([self.cell["0811"], self.cell["9999"]]))     # never an archived cell
        self.assertEqual(cells["0811"]["technologists"], [t["id"]])
        self.assertEqual((cells["0811"]["brigadir"], cells["0811"]["shift"], cells["0811"]["in_load"]),
                         ("Aripova Manzura", 1, True))
        self.assertEqual((cells["9999"]["brigadir"], cells["9999"]["technologists"]), (None, [t["id"]]))
        self.assertEqual(cells["0812"]["technologists"], [])

    def test_edit_replaces_the_cells_only_when_asked(self):
        t = self.call(self.R.create_technologist, body=self.R.TechIn(name="A B", cell_ids=[self.cell["0811"]]))
        self.call(self.R.update_technologist, tid=t["id"], body=self.R.TechIn(name="A B", phone="901112233"))
        self.assertEqual(self.board()[0]["A B"]["cells"], [self.cell["0811"]])        # untouched
        self.call(self.R.update_technologist, tid=t["id"],
                  body=self.R.TechIn(name="A B", cell_ids=[self.cell["0812"]]))
        self.assertEqual(self.board()[0]["A B"]["cells"], [self.cell["0812"]])

    def test_a_cell_can_have_two(self):
        a = self.call(self.R.create_technologist, body=self.R.TechIn(name="A A"))
        b = self.call(self.R.create_technologist, body=self.R.TechIn(name="B B"))
        self.call(self.R.set_cell_technologists, cid=self.cell["0811"],
                  body=self.R.CellTechsIn(technologist_ids=[a["id"], b["id"]]))
        self.assertEqual([p["name"] for p in T.of_cell(self.db, self.cell["0811"])], ["A A", "B B"])
        self.call(self.R.set_cell_technologists, cid=self.cell["0811"],
                  body=self.R.CellTechsIn(technologist_ids=[b["id"]]))
        self.assertEqual([p["name"] for p in T.of_cell(self.db, self.cell["0811"])], ["B B"])
        self.call(self.R.delete_technologist, tid=b["id"])
        self.assertEqual(T.of_cell(self.db, self.cell["0811"]), [])                   # the ties go with them

    def refused(self, code, fn, **kw):
        with self.assertRaises(HTTPException) as e:
            self.call(fn, **kw)
        self.assertEqual(e.exception.detail["code"], code)

    def test_what_is_refused(self):
        R = self.R
        self.call(R.create_technologist, body=R.TechIn(name="Raximova Xilola", employee_id="2673"))
        self.refused("no_name", R.create_technologist, body=R.TechIn(name="  "))
        self.refused("duplicate_name", R.create_technologist, body=R.TechIn(name="raximova xilola"))
        self.refused("duplicate_person", R.create_technologist, body=R.TechIn(name="X Y", employee_id="2673"))
        self.refused("unknown_person", R.create_technologist, body=R.TechIn(name="X Y", employee_id="1"))
        self.refused("unknown_technologist", R.set_cell_technologists, cid=self.cell["0811"],
                     body=R.CellTechsIn(technologist_ids=[999]))
        self.refused("not_found", R.set_cell_technologists, cid=self.cell["7016"],
                     body=R.CellTechsIn(technologist_ids=[]))                          # archived
        # A holder who is not the page's manager reads, and writes nothing.
        self.assertFalse(self.call(R.read_board, who=READER)["manager"])
        self.refused("forbidden", R.create_technologist, who=READER, body=R.TechIn(name="X Y"))
        self.refused("forbidden", R.delete_technologist, who=READER, tid=1)
        self.refused("forbidden", R.set_cell_technologists, who=READER, cid=self.cell["0811"],
                     body=R.CellTechsIn(technologist_ids=[]))

    def test_a_face_only_where_verifix_holds_one(self):
        R = self.R
        a = self.call(R.create_technologist, body=R.TechIn(name="Raximova Xilola", employee_id="2673"))
        b = self.call(R.create_technologist, body=R.TechIn(name="Basida opa"))
        self.assertEqual([t["photo"] for t in self.board()[2]["technologists"]], [False, False])
        with mock.patch.object(R, "_photo_emps", lambda _db: {"2673": {"photo": "abc"}}):
            faces = {t["name"]: t["photo"] for t in self.board()[2]["technologists"]}
        self.assertEqual(faces, {"Raximova Xilola": True, "Basida opa": False})
        # The door is keyed by the technologist: it serves THEIR Verifix photo
        # and nothing for somebody the directory does not know.
        with mock.patch("app.routers.people.photo_response", lambda _db, eid, size: (eid, size)):
            self.assertEqual(R.technologist_photo(tid=a["id"], size=96, db=self.db, _=ADMIN), ("2673", 96))
            for tid in (b["id"], 999):
                with self.assertRaises(HTTPException) as e:
                    R.technologist_photo(tid=tid, size=96, db=self.db, _=ADMIN)
                self.assertEqual((e.exception.status_code, e.exception.detail["code"]), (404, "no_photo"))

    def test_a_plant_bound_writer_keeps_the_other_plants_ties(self):
        from app.models import Manager, Cell
        self.db.add(Manager(id=2, name="Axmedova Munisa", shift=1))
        self.db.flush()
        other = Cell(verifix_code="1611", manager_id=2)
        self.db.add(other)
        self.db.commit()
        t = self.call(self.R.create_technologist, body=self.R.TechIn(name="A B", cell_ids=[other.id, self.cell["0811"]]))
        with mock.patch.object(self.R.factory_scope, "viewer_unit_ids", lambda _db, _p: [1]):
            b = self.call(self.R.read_board)
            self.assertNotIn("1611", [c["code"] for c in b["cells"]])
            self.call(self.R.update_technologist, tid=t["id"], body=self.R.TechIn(name="A B", cell_ids=[]))
        self.assertEqual(self.board()[0]["A B"]["cells"], [other.id])                  # 1611 stayed


if __name__ == "__main__":
    unittest.main()
