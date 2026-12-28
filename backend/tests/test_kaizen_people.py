"""The Kaizen app's people tied to Verifix and to their profiles (docs/kaizen.md,
services/kaizen_people.py): a name ties to ONE Verifix person or to nobody —
never a guess between two — the profile is read through the Verifix id, a hand
tie wins, and nobody named is left out of the card's count."""
import os
import unittest
from datetime import datetime, timezone

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from app.services import kaizen_people as kp  # noqa: E402
from app.services.kelish import worker_key  # noqa: E402
from tests import pg_scratch  # noqa: E402


def nm(uz):
    return {"uz": uz, "uz_cyr": uz, "ru": uz}


def project(pid, **who):
    return {"id": f"seasonal-production-{pid}", "type": "seasonal-production", "status": "completed",
            "health": "closed", "trackers": [], **who}


# The directory, as Verifix spells its people.
DIRECTORY = [
    ("101", "ALIYEVA NODIRA RUSTAMOVNA", "W"),
    ("102", "KARIMOV SARDOR KARIM O'G'LI", "W"),
    ("103", "SALIMOVA DILNOZA TOXIR QIZI", "W"),
    ("104", "TOSHEV BOBUR ANVAR O'G'LI", "W"),      # two people under one whole name
    ("105", "TOSHEV BOBUR ANVAR O'G'LI", "D"),
    ("106", "RAXIMOV ALI VALI O'G'LI", "W"),          # a surname + first name shared by two
    ("107", "RAXIMOV ALI SOBIR O'G'LI", "W"),
    ("108", "YUSUPOVA MUNIRA TEMIRBEKOVNA", "D"),  # left — her card still opens
]


def folded():
    rows = [{"employee_id": e, "name": n, "key": worker_key(n), "status": s} for e, n, s in DIRECTORY]
    by_key = {}
    for r in rows:
        by_key.setdefault(r["key"], []).append(r["employee_id"])
    return by_key, kp.short_index(rows)


class Fold(unittest.TestCase):
    def tie(self, name):
        return kp.match(name, *folded())

    def test_a_whole_name_ties_to_its_one_person(self):
        self.assertEqual(self.tie("ALIYEVA NODIRA RUSTAMOVNA"), ("101", "exact"))
        # the Kaizen app's own spellings of one name: Cyrillic, the other apostrophe
        self.assertEqual(self.tie("КАРИМОВ САРДОР КАРИМ ЎҒЛИ"), ("102", "exact"))
        self.assertEqual(self.tie("Karimov Sardor Karim o‘g‘li"), ("102", "exact"))
        self.assertEqual(self.tie("YUSUPOVA MUNIRA TEMIRBEKOVNA"), ("108", "exact"))

    def test_a_name_without_a_patronymic_ties_by_surname_and_first_name(self):
        self.assertEqual(self.tie("Salimova Dilnoza"), ("103", "short"))

    def test_two_people_under_one_name_tie_to_nobody(self):
        # not even to the one still working: a project may be the other's
        self.assertEqual(self.tie("TOSHEV BOBUR ANVAR O'G'LI"), (None, "namesakes"))
        self.assertEqual(self.tie("Raximov Ali"), (None, "namesakes"))

    def test_another_patronymic_is_another_person(self):
        self.assertEqual(self.tie("ALIYEVA NODIRA SOBIROVNA"), (None, "unknown"))
        self.assertEqual(self.tie("BEKOV JASUR OLIM OGLI"), (None, "unknown"))

    def test_every_named_person_is_counted_once_a_project(self):
        people = kp.named([
            project(1, responsible=nm("A B C"), supervisor=nm("D E F"), orderer=nm("A B C")),
            project(2, responsible=nm(" A B C "), co_leader=None, trackers=[nm("G H"), nm("D E F")]),
            project(3, responsible=nm("X Y, Z W")),        # Retail writes several in one line
        ])
        self.assertEqual(people["A B C"], {"fields": {"responsible": 2, "orderer": 1}, "projects": 2})
        self.assertEqual(people["D E F"], {"fields": {"supervisor": 1, "trackers": 1}, "projects": 2})
        self.assertEqual(sorted(people), ["A B C", "D E F", "G H", "X Y", "Z W"])

    def test_the_profile_drawn_is_the_one_with_a_photo_then_the_named_role(self):
        both = [{"key": "leader:241", "role": "leader"}, {"key": "supervisor:6", "role": "supervisor"}]
        pick = lambda fields, vers: kp.pick_profile(both, fields, vers)["key"]  # noqa: E731
        self.assertEqual(pick({"responsible": 6}, {}), "leader:241")
        self.assertEqual(pick({"supervisor": 17, "responsible": 3}, {}), "supervisor:6")
        self.assertEqual(pick({"responsible": 6}, {"supervisor:6": 5}), "supervisor:6")
        self.assertIsNone(kp.pick_profile([], {"responsible": 1}, {}))


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class Tied(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import KaizenAppCopy, Manager, ProfilePhoto, RoleProfile, TurnoverPerson
        from app.services import people as people_svc

        cls.pg = pg_scratch.ScratchDB()
        people_svc._DIR.update(at=0.0, read=-1, data=None)      # another class's directory
        kp.forget()
        db = cls.pg.Session()
        for e, n, s in DIRECTORY:
            db.add(TurnoverPerson(employee_id=e, name=n, status=s, job="Лидер", code="7315"))
        db.add(Manager(id=32, name="Aliyeva Nodira", shift=1, vfx_employee_id="101"))
        db.add(RoleProfile(id=7, role="shift-manager", name="Karimov Sardor", vfx_employee_id="102"))
        db.add(RoleProfile(id=8, role="leader", name="Karimov Sardor", vfx_employee_id="102"))
        db.add(ProfilePhoto(profile_key="leader:8", data=b"x", updated_at=datetime(2026, 12, 1, tzinfo=timezone.utc)))
        db.add(KaizenAppCopy(id=1, read_at=datetime(2026, 12, 28, tzinfo=timezone.utc), payload={
            "today": "2026-12-28", "iterations": [], "projects": [
                project(1, responsible=nm("KARIMOV SARDOR KARIM O'G'LI"), supervisor=nm("ALIYEVA NODIRA RUSTAMOVNA"),
                        orderer=nm("Salimova Dilnoza"), iteration_id=None),
                project(2, responsible=nm("TOSHEV BOBUR ANVAR O'G'LI"), supervisor=nm("ALIYEVA NODIRA RUSTAMOVNA"),
                        shift_manager=nm("KARIMOV SARDOR KARIM O'G'LI"), iteration_id=None),
                project(3, responsible=nm("BEKOV JASUR OLIM OGLI"), iteration_id=None),
            ]}))
        db.commit()
        db.close()

    @classmethod
    def tearDownClass(cls):
        from app.services import people as people_svc
        people_svc._DIR.update(at=0.0, read=-1, data=None)
        kp.forget()
        cls.pg.drop()

    def setUp(self):
        self.db = self.pg.Session()

    def tearDown(self):
        self.db.close()

    def page(self):
        from app.services import kaizen_app
        return kp.for_page(self.db, kaizen_app.snapshot(self.db))

    def test_1_the_page_gets_the_tied_people_alone(self):
        people = self.page()
        self.assertEqual(sorted(people), ["ALIYEVA NODIRA RUSTAMOVNA", "KARIMOV SARDOR KARIM O'G'LI", "Salimova Dilnoza"])
        # a brigadir is her unit; of two profiles, the one whose photo is on file
        self.assertEqual(people["ALIYEVA NODIRA RUSTAMOVNA"],
                         {"id": "101", "photo": False, "profile": "supervisor:32", "ver": None})
        karimov = people["KARIMOV SARDOR KARIM O'G'LI"]
        self.assertEqual((karimov["id"], karimov["profile"]), ("102", "leader:8"))
        self.assertEqual(karimov["ver"], int(datetime(2026, 12, 1, tzinfo=timezone.utc).timestamp()))
        # in Verifix, on no profile: her card opens, her face is Verifix's
        self.assertEqual(people["Salimova Dilnoza"], {"id": "103", "photo": False, "profile": None, "ver": None})
        self.assertEqual(kp.face_ids(self.db), {"101", "102", "103"})

    def test_2_the_card_leaves_nobody_out(self):
        rep = kp.report(self.db)
        self.assertEqual((rep["total"], rep["verifix"], rep["profiles"]), (5, 3, 2))
        self.assertEqual([(r["name"], r["how"], r["employee_id"], r["profile"]) for r in rep["rows"]], [
            ("BEKOV JASUR OLIM OGLI", "unknown", None, False),
            ("TOSHEV BOBUR ANVAR O'G'LI", "namesakes", None, False),
            ("Salimova Dilnoza", "short", "103", False),
        ])

    def test_3_a_hand_tie_wins_and_is_undone(self):
        name = "TOSHEV BOBUR ANVAR O'G'LI"
        self.assertEqual(kp.tie(self.db, "Somebody Else", "104", "Admin"), "not_named")
        self.assertEqual(kp.tie(self.db, name, "999", "Admin"), "no_employee")
        self.assertIsNone(kp.tie(self.db, name, "105", "Admin"))
        self.assertEqual(self.page()[name]["id"], "105")           # the page follows at once
        rep = kp.report(self.db)
        self.assertEqual((rep["verifix"], [r["how"] for r in rep["rows"]][:2]), (4, ["unknown", "hand"]))
        self.assertEqual(rep["rows"][1]["status"], "D")
        self.assertIsNone(kp.tie(self.db, name, "104", "Admin"))   # picked again: replaced, not doubled
        self.assertEqual(self.page()[name]["id"], "104")
        self.assertIsNone(kp.tie(self.db, name, None, "Admin"))
        self.assertNotIn(name, self.page())
        self.assertEqual(kp.report(self.db)["rows"][1]["how"], "namesakes")

    def test_4_the_picker_finds_whoever_left_too(self):
        self.assertEqual(kp.search(self.db, "m"), [])
        found = kp.search(self.db, "мунира")
        self.assertEqual([(e["employee_id"], e["status"]) for e in found], [("108", "D")])
        self.assertEqual([e["employee_id"] for e in kp.search(self.db, "toshev bobur")], ["104", "105"])


if __name__ == "__main__":
    unittest.main()
