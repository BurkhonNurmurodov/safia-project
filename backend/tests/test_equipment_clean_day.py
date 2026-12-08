"""«Uskunalar tozaligi» — the daily page (services/equipment_clean_day.py,
docs/equipment-clean.md «The daily page»): who it opens for, what a sending
must be, and what the worker makes of one."""
from __future__ import annotations

import io
import unittest
from datetime import datetime, timedelta
from unittest import mock

from tests import pg_scratch


def _jpeg(color, taken: datetime | None = None) -> bytes:
    from PIL import Image
    img = Image.new("RGB", (64, 48), color)
    buf = io.BytesIO()
    if taken is None:
        img.save(buf, format="JPEG")
    else:
        exif = Image.Exif()
        exif.get_ifd(0x8769)[0x9003] = taken.strftime("%Y:%m:%d %H:%M:%S")
        img.save(buf, format="JPEG", exif=exif)
    return buf.getvalue()


class Rules(unittest.TestCase):
    def test_the_page_is_the_managers_by_role(self):
        from app.permissions import DEFAULT_PAGE_ACCESS, PAGE_KEYS
        from app.services.equipment_clean_day import PAGE
        self.assertIn(PAGE, PAGE_KEYS)
        self.assertEqual(DEFAULT_PAGE_ACCESS[PAGE], ["top-manager", "shift-manager"])

    def test_the_camera_clock_is_read(self):
        from app.services.equipment_clean_day import taken_at
        when = datetime(2026, 12, 5, 9, 30, 0)
        self.assertEqual(taken_at(_jpeg((1, 2, 3), when)), when)
        self.assertIsNone(taken_at(_jpeg((1, 2, 3))))
        self.assertIsNone(taken_at(b"not a photo"))

    def test_a_sending_is_on_the_register(self):
        from app.services import action_log
        self.assertEqual(action_log.classify("POST", "/api/equipment-clean/12/send"),
                         ("shopfloor", "equipment_clean.sent"))
        self.assertTrue(action_log.should_record("POST", "/api/equipment-clean/12/send"))

    def test_the_browser_keeps_a_photo(self):
        from app.browser_cache import kept_headers
        asked = [(b"cache-control", b"private, max-age=31536000, immutable")]
        self.assertIsNotNone(kept_headers("/api/equipment-clean/photo/5", 200, asked))
        self.assertIsNone(kept_headers("/api/equipment-clean/photo/5", 404, asked))

    def test_the_org_chart_repeats_the_rule(self):
        from app.services.equipment_clean_day import PAGE
        from app.services.org_chart import page_baseline, resolve_access
        opened = resolve_access("leader", {}, own_pages=[PAGE])
        self.assertIn({"page": PAGE, "role": False, "grant": None, "caps": [], "own": True},
                      opened["pages"])
        self.assertNotIn(PAGE, [r["page"] for r in resolve_access("leader", {})["pages"]])
        self.assertIn(PAGE, page_baseline("leader", {}, own_pages=[PAGE]))


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class Day(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import Cell, Equipment, Factory, Manager, RoleProfile
        from app.services import equipment_clean_day as ecd
        cls.ecd = ecd
        cls.pg = pg_scratch.ScratchDB()
        db = cls.db = cls.pg.Session()
        f1, f2 = Factory(code="uch", name_uz="Uchtepa"), Factory(code="alm", name_uz="Almaty")
        db.add_all([f1, f2])
        db.flush()
        u1 = Manager(name="Brigadir Bir", factory_id=f1.id)
        u2 = Manager(name="Brigadir Ikki", factory_id=f2.id)
        db.add_all([u1, u2])
        db.flush()
        db.add_all([Cell(verifix_code="9412", manager_id=u1.id), Cell(verifix_code="7001", manager_id=u2.id)])
        lead = RoleProfile(role="leader", name="Lider Uch", manager_id=u1.id, vfx_employee_id="V1")
        top = RoleProfile(role="top-manager", name="Top Uch", factory_id=f1.id)
        shift = RoleProfile(role="shift-manager", name="Smena", shift=1)
        db.add_all([lead, top, shift])
        db.flush()
        cls.e1 = Equipment(name_real="Testomes", inv_code="INV-1", cell_code="9412",
                           responsible="Lider Uch", responsible_id="V1")
        cls.e2 = Equipment(name_real="Pech", inv_code="INV-2", cell_code="7001",
                           responsible="Profilsiz", responsible_id="V2")
        cls.e3 = Equipment(name_real="Mikser", inv_code="INV-3", cell_code="9412")
        db.add_all([cls.e1, cls.e2, cls.e3])
        db.commit()
        cls.lead_key = f"leader:{lead.id}"
        cls.top = {"role": "top-manager", "role_id": top.id, "sub": "1"}
        cls.shift = {"role": "shift-manager", "role_id": shift.id, "sub": "2"}
        cls.leader = {"role": "leader", "role_id": u1.id, "sub": "3"}
        ecd.forget()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.pg.drop()

    def tearDown(self):
        from app.models import EquipmentCheck
        self.db.rollback()
        self.db.query(EquipmentCheck).delete()
        self.db.commit()

    def send(self, e, files, key=None, broken=False, note=""):
        return self.ecd.send(self.db, e, key or self.lead_key, "Lider Uch", files, broken, note)

    def refused(self, code, *args, **kw):
        with self.assertRaises(self.ecd.Refused) as r:
            self.send(*args, **kw)
        self.assertEqual(r.exception.code, code)
        return r.exception

    def test_the_tie_opens_the_page(self):
        ecd = self.ecd
        ecd.forget()
        self.assertEqual(ecd.responsible_keys(self.db), frozenset({self.lead_key}))
        self.assertEqual(ecd.own_pages(self.db, self.lead_key), [ecd.PAGE])
        self.assertEqual(ecd.own_pages(self.db, "leader:999"), [])
        self.assertEqual(ecd.profile_vid(self.db, self.lead_key), "V1")

    def test_a_responsible_leader_sees_their_own_machines_only(self):
        out = self.ecd.day_payload(self.db, self.leader, self.lead_key, None)
        self.assertIsNone(out["board"])
        self.assertEqual([i["name"] for i in out["mine"]["items"]], ["Testomes"])
        self.assertEqual(out["mine"]["items"][0]["status"], "todo")

    def test_the_board_reach(self):
        shift = self.ecd.day_payload(self.db, self.shift, None, None)["board"]
        self.assertEqual(sorted(i["name"] for i in shift["items"]), ["Pech", "Testomes"])
        self.assertEqual(shift["unassigned"], 1)
        pech = next(i for i in shift["items"] if i["name"] == "Pech")
        self.assertEqual(pech["person"]["keys"], [])          # nobody can send it yet
        # a top-manager pinned to Uchtepa reads Uchtepa's machines only
        top = self.ecd.day_payload(self.db, self.top, None, None)["board"]
        self.assertEqual([i["name"] for i in top["items"]], ["Testomes"])
        self.assertEqual(top["unassigned"], 1)

    def test_what_a_sending_must_be(self):
        a, b, c = _jpeg((200, 0, 0)), _jpeg((0, 200, 0)), _jpeg((0, 0, 200))
        self.assertEqual(self.refused("not_yours", self.e2, [a, b, c]).status, 403)
        self.refused("not_yours", self.e1, [a, b, c], key="leader:999")
        self.refused("photos", self.e1, [a, b])
        self.assertEqual(self.refused("same_photo", self.e1, [a, b, a]).slot, 2)
        old = _jpeg((60, 60, 60), datetime.now() - timedelta(days=3))
        self.assertEqual(self.refused("old_photo", self.e1, [a, old, c]).slot, 1)
        # a shrunk photo no longer says: the clock the page read off it counts
        said = (datetime.now() - timedelta(days=2)).strftime("%Y:%m:%d %H:%M:%S")
        with self.assertRaises(self.ecd.Refused) as r:
            self.ecd.send(self.db, self.e1, self.lead_key, "", [a, b, c], False, "", ["", "", said])
        self.assertEqual((r.exception.code, r.exception.slot), ("old_photo", 2))
        self.refused("invalid_image", self.e1, [a, b, b"\xff\xd8 not a jpeg"])

        check = self.send(self.e1, [a, b, c])
        self.assertEqual(check.status, "pending")
        self.assertEqual(self.refused("pending", self.e1, [a, b, c]).status, 409)
        check.status = "dirty"
        self.db.commit()
        self.assertEqual(self.refused("sent_before", self.e1, [_jpeg((128, 128, 128)), b, c]).slot, 1)
        again = self.send(self.e1, [_jpeg((90, 30, 30)), _jpeg((30, 90, 30)), _jpeg((30, 30, 90))])
        self.assertEqual(again.round_no, 1)                   # a dirty round is sent again
        again.status = "clean"
        self.db.commit()
        # three rounds a day, in order: a clean round opens the next
        for r, tone in ((2, 40), (3, 70)):
            nxt = self.send(self.e1, [_jpeg((tone, 200, 10)), _jpeg((200, tone, 10)), _jpeg((10, tone, 200))])
            self.assertEqual(nxt.round_no, r)
            nxt.status = "clean"
            self.db.commit()
        self.refused("done", self.e1, [_jpeg((160, 80, 80)), _jpeg((80, 160, 80)), _jpeg((80, 80, 160))])

    def _process(self, check_id, verdict=None, error=None, available=True):
        from app.services import equipment_clean
        judge = mock.Mock(side_effect=error) if error else mock.Mock(return_value=verdict)
        with mock.patch("app.database.SessionLocal", self.pg.Session), \
                mock.patch.object(self.ecd, "_relay", return_value=("F", "T", 7)), \
                mock.patch.object(equipment_clean, "available", return_value=available), \
                mock.patch.object(equipment_clean, "judge", judge):
            self.ecd.process(check_id)
        self.db.expire_all()
        return judge

    def test_the_worker_relays_and_judges(self):
        from app.models import EquipmentCheck, EquipmentCheckPhoto
        from app.services.equipment_clean import Verdict
        check = self.send(self.e1, [_jpeg((240, 20, 20)), _jpeg((20, 240, 20)), _jpeg((20, 20, 240))])
        judge = self._process(check.id, Verdict(status="dirty", flags=["dirty"], level="dirty"))
        self.assertEqual(judge.call_args.kwargs, {"name": "Testomes", "inv_code": "INV-1"})
        self.assertEqual(len(judge.call_args.args[0]), 3)
        c = self.db.get(EquipmentCheck, check.id)
        self.assertEqual((c.status, c.verdict["level"], c.claimed_at), ("dirty", "dirty", None))
        photos = self.db.query(EquipmentCheckPhoto).filter_by(check_id=check.id).all()
        self.assertEqual({(p.file_id, p.thumb_id, p.data) for p in photos}, {("F", "T", None)})
        item = self.ecd.day_payload(self.db, self.leader, self.lead_key, None)["mine"]["items"][0]
        self.assertEqual((item["status"], len(item["check"]["photos"]), item["check"]["sent"]), ("dirty", 3, 1))

    @staticmethod
    def _verdict(status):
        from app.services.equipment_clean import Verdict
        return Verdict(status=status, flags=[status], level=status)

    def test_an_ai_that_keeps_failing_reads_unclear(self):
        from app.models import EquipmentCheck
        check = self.send(self.e1, [_jpeg((120, 60, 0)), _jpeg((0, 120, 60)), _jpeg((60, 0, 120))])
        self._process(check.id, error=RuntimeError("model down"))
        c = self.db.get(EquipmentCheck, check.id)
        self.assertEqual((c.status, c.tries, c.error), ("pending", 1, "model down"))
        c.tries = self.ecd.MAX_TRIES - 1
        self.db.commit()
        self._process(check.id, error=RuntimeError("model down"))
        c = self.db.get(EquipmentCheck, check.id)
        self.assertEqual((c.status, c.verdict["flags"]), ("unclear", ["ai_failed"]))

    def test_an_ai_switched_off_says_it_has_not_answered(self):
        from app.models import EquipmentCheck
        check = self.send(self.e1, [_jpeg((200, 100, 0)), _jpeg((0, 200, 100)), _jpeg((100, 0, 200))])
        self._process(check.id, available=False).assert_not_called()
        c = self.db.get(EquipmentCheck, check.id)
        self.assertEqual((c.status, c.error, c.claimed_at), ("pending", "ai_off", None))
        item = self.ecd.day_payload(self.db, self.leader, self.lead_key, None)["mine"]["items"][0]
        self.assertTrue(item["check"]["waiting"])
        # back on, the sweep's next pass judges it
        self._process(check.id, self._verdict("clean"))
        self.assertEqual(self.db.get(EquipmentCheck, check.id).status, "clean")

    def test_a_broken_machine_is_judged_too(self):
        from app.models import EquipmentCheck, EquipmentCheckPhoto
        check = self.send(self.e1, [_jpeg((250, 250, 0)), _jpeg((0, 250, 250)), _jpeg((250, 0, 250))],
                          broken=True, note="  motor   ishlamayapti ")
        self.assertEqual((check.status, check.note, check.broken), ("pending", "motor ishlamayapti", True))
        judge = self._process(check.id, self._verdict("dirty"))
        judge.assert_called_once()
        c = self.db.get(EquipmentCheck, check.id)
        self.assertEqual((c.status, c.broken, c.note), ("dirty", True, "motor ishlamayapti"))
        self.assertFalse(any(p.data for p in self.db.query(EquipmentCheckPhoto).filter_by(check_id=check.id)))
        item = self.ecd.day_payload(self.db, self.leader, self.lead_key, None)["mine"]["items"][0]
        self.assertEqual((item["status"], item["round"], item["check"]["broken"]), ("dirty", 1, True))

    def test_the_rounds_of_a_day(self):
        from app.models import EquipmentCheck
        ecd = self.ecd
        day = ecd.today()
        out = ecd.day_payload(self.db, self.leader, self.lead_key, None)
        self.assertEqual(out["rounds"], 3)
        item = out["mine"]["items"][0]
        self.assertEqual((item["status"], item["round"], item["rounds"]), ("todo", 1, ["todo"] * 3))
        self.db.add_all([EquipmentCheck(equipment_id=self.e1.id, day=day, round_no=1, status="dirty"),
                         EquipmentCheck(equipment_id=self.e1.id, day=day, round_no=1, status="clean"),
                         EquipmentCheck(equipment_id=self.e1.id, day=day, round_no=2, status="pending")])
        self.db.commit()
        item = ecd.day_payload(self.db, self.leader, self.lead_key, None)["mine"]["items"][0]
        self.assertEqual((item["status"], item["round"], item["rounds"], item["check"]["sent"]),
                         ("pending", 2, ["clean", "pending", "todo"], 3))
        self.db.add_all([EquipmentCheck(equipment_id=self.e1.id, day=day, round_no=2, status="clean"),
                         EquipmentCheck(equipment_id=self.e1.id, day=day, round_no=3, status="clean")])
        self.db.query(EquipmentCheck).filter_by(status="pending").update({"status": "dirty"})
        self.db.commit()
        item = ecd.day_payload(self.db, self.leader, self.lead_key, None)["mine"]["items"][0]
        self.assertEqual((item["status"], item["round"], item["rounds"]), ("clean", None, ["clean"] * 3))
        # a day before the rounds had one: its broken sending (not judged then) ended it
        before = ecd.ROUNDS_FROM - timedelta(days=1)
        self.db.add(EquipmentCheck(equipment_id=self.e1.id, day=before, status="broken", broken=True))
        self.db.commit()
        old = ecd.item_payload(self.db, self.e1, before)
        self.assertEqual((old["status"], old["round"], old["rounds"]), ("broken", None, ["broken"]))

    def test_a_reader_out_of_reach_is_refused(self):
        self.assertTrue(self.ecd.may_read_item(self.db, self.leader, self.lead_key, self.e1))
        self.assertFalse(self.ecd.may_read_item(self.db, self.leader, self.lead_key, self.e2))
        self.assertTrue(self.ecd.may_read_item(self.db, self.shift, None, self.e2))
        self.assertFalse(self.ecd.may_read_item(self.db, self.top, None, self.e2))


if __name__ == "__main__":
    unittest.main()
