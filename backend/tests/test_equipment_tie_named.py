"""«Mas'ul shaxs» names a Verifix person → their own profiles are tied
(`verifix_sync.tie_named`, 2026-12-07): an admin who named himself on
/equipment read «profili yo'q» on /equipment-clean and could not send, because
the tie run takes a non-leader on the full name or surname + first name only
and his profile reads first-name-first."""
import unittest
from datetime import date, timedelta
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


def _org():
    emps = {
        "501": {"id": "501", "name": "MUSTAFAKULOV ABBOS VALIJONOVICH", "status": "W"},
        "502": {"id": "502", "name": "KARIMOV JASUR", "status": "W"},
        "503": {"id": "503", "name": "TOSHEV BEKZOD", "status": "D", "dismissed": "2026-10-01"},
        "504": {"id": "504", "name": "RAHIMOVA DILNOZA", "status": "W"},
        "505": {"id": "505", "name": "QODIROV SARDOR", "status": "W"},
        "506": {"id": "506", "name": "SODIQOVA MALIKA", "status": "W"},
    }
    return {"divs": {}, "emps": emps, "jobs": {}}


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class TieNamedDB(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_named_person_tied_per_role(self):
        from app.models import RoleProfile, VerifixTie
        from app.services import verifix_org, verifix_sync

        db = self.pg.Session()
        rp = lambda role, name, **kw: RoleProfile(role=role, name=name, **kw)  # noqa: E731
        admin = rp("admin", "Abbos Mustafakulov")              # first-name-first: «swap»
        guest = rp("guest", "Mustafakulov Abbos")              # surname first: «two»
        leader = rp("leader", "Abbos Mustafakulov")            # leaders are the tie run's
        top_a, top_b = rp("top-manager", "Karimov Jasur"), rp("top-manager", "Karimov Jasur")
        gone = rp("shift-manager", "Toshev Bekzod")            # dismissed in Verifix
        held = rp("admin", "Rahimova Dilnoza")                 # untied by hand
        carried = rp("shift-manager", "Qodirov Sardor", vfx_employee_id="505")
        second = rp("shift-manager", "Sardor Qodirov")         # the role already carries 505
        ended = rp("guest", "Sodiqova Malika", ended_on=date.today() - timedelta(days=1))
        db.add_all([admin, guest, leader, top_a, top_b, gone, held, carried, second, ended])
        db.flush()
        db.add(VerifixTie(kind="profile", our_id=held.id, vfx_id=verifix_sync.UNTIED, how="untied"))
        db.commit()

        with mock.patch.object(verifix_org, "stored", return_value=(_org(), None)), \
                mock.patch.object(verifix_org, "guard", return_value=None):
            made = {vid: verifix_sync.tie_named(db, vid) for vid in ("501", "502", "503", "504", "505", "506")}
            db.commit()
            again = verifix_sync.tie_named(db, "501")

        self.assertEqual(sorted((t["key"], t["how"]) for t in made["501"]),
                         sorted([(f"admin:{admin.id}", "swap"), (f"guest:{guest.id}", "two")]))
        for vid in ("502", "503", "504", "505", "506"):
            self.assertEqual(made[vid], [], vid)
        self.assertEqual(again, [])

        db.expire_all()
        self.assertEqual(db.get(RoleProfile, admin.id).vfx_employee_id, "501")
        self.assertTrue(db.get(RoleProfile, admin.id).vfx_meta["named"])
        self.assertEqual(db.get(RoleProfile, guest.id).vfx_employee_id, "501")
        for p in (leader, top_a, top_b, gone, held, second, ended):
            self.assertIsNone(db.get(RoleProfile, p.id).vfx_employee_id, p.name)
        db.close()

    def test_page_opens_for_the_named_admin(self):
        """After the tie the admin's own machines are on their page («mine»)."""
        from app.models import Admin, Equipment, RoleProfile
        from app.services import equipment_clean_day as ecd
        from app.services import verifix_org

        db = self.pg.Session()
        p = RoleProfile(role="admin", name="Zokirov Anvar")
        db.add(p)
        db.flush()
        db.add(Admin(telegram_id=990001, profile_id=p.id))
        # set up (2026-12-16: a machine owes, and is listed, only once it is)
        from datetime import datetime, timedelta
        db.add(Equipment(name_real="Mikser", responsible_id="601", responsible="ZOKIROV ANVAR",
                         ready1_at=datetime.now(ecd.TZ) - timedelta(days=1)))
        db.commit()
        org = {"divs": {}, "jobs": {}, "emps": {"601": {"id": "601", "name": "ZOKIROV ANVAR", "status": "W"}}}
        caller = {"role": "admin", "sub": "990001"}
        key = f"admin:{p.id}"

        self.assertIsNone(ecd.day_payload(db, caller, key, None)["mine"])
        with mock.patch.object(verifix_org, "stored", return_value=(org, None)), \
                mock.patch.object(verifix_org, "guard", return_value=None):
            made = ecd.tie_people(db, ["601"])
        self.assertEqual([t["key"] for t in made], [key])
        mine = ecd.day_payload(db, caller, key, None)["mine"]
        self.assertEqual([i["name"] for i in mine["items"]], ["Mikser"])
        self.assertIn(key, ecd.responsible_keys(db))
        db.close()


if __name__ == "__main__":
    unittest.main()
