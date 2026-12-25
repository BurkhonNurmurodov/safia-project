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


class Windows(unittest.TestCase):
    """The round windows and a round's result — no database."""

    def test_windows_are_checked_against_the_shift(self):
        from app.services.equipment_clean_day import check_times
        self.assertEqual(check_times("8:00-10:00; 12.00-14:00, 16:00 - 18:00", 480),
                         "08:00-10:00, 12:00-14:00, 16:00-18:00")
        self.assertEqual(check_times("", 480), "")
        # a night shift's windows pass midnight in order
        self.assertEqual(check_times("22:00-23:00, 01:00-02:00, 05:00-07:30", 1200),
                         "22:00-23:00, 01:00-02:00, 05:00-07:30")
        for text, why in (("07:30-08:30, 09:00-10:00, 11:00-12:00", "span"),
                          ("10:00-11:00, 09:00-09:30, 12:00-13:00", "order"),
                          ("10:00-11:00", "count"), ("25:00-26:00, 1:00-2:00, 3:00-4:00", "format")):
            with self.assertRaises(ValueError) as r:
                check_times(text, 480)
            self.assertEqual(str(r.exception), why)

    def test_a_night_window_lands_on_the_next_morning(self):
        from datetime import date
        from types import SimpleNamespace
        from app.services.equipment_clean_day import windows
        e = SimpleNamespace(times1="", times2="22:00-23:00, 01:00-02:00, 05:00-07:30")
        w = windows(e, 2, date(2026, 12, 9), {1: 480, 2: 1200})
        self.assertEqual([a.strftime("%d %H:%M") for a, _ in w], ["09 22:00", "10 01:00", "10 05:00"])
        self.assertIsNone(windows(e, 1, date(2026, 12, 9), {1: 480, 2: 1200}))

    def test_the_default_windows_fit_the_rounds_clock(self):
        # 2026-12-16: the operator's defaults are valid windows of their shifts
        from app.services.equipment_clean_day import DEFAULT_TIMES, SHIFT_START, check_times, shift_starts
        self.assertEqual(shift_starts(), {1: 480, 2: 1020})
        for s in (1, 2):
            self.assertEqual(check_times(DEFAULT_TIMES[s], SHIFT_START[s]), DEFAULT_TIMES[s])

    def test_a_machine_without_windows_follows_the_defaults_from_their_day(self):
        from datetime import date
        from types import SimpleNamespace
        from app.services.equipment_clean_day import DEFAULT_FROM, SHIFT_START, own_times, times_of, windows
        e = SimpleNamespace(times1="", times2="")
        before = DEFAULT_FROM - timedelta(days=1)
        self.assertIsNone(windows(e, 1, before, SHIFT_START))           # a day before: open all day
        w = windows(e, 1, DEFAULT_FROM, SHIFT_START)
        self.assertEqual([(a.strftime("%H:%M"), b.strftime("%H:%M")) for a, b in w],
                         [("08:10", "08:20"), ("13:00", "13:10"), ("16:50", "17:00")])
        night = windows(e, 2, DEFAULT_FROM, SHIFT_START)
        self.assertEqual([a.strftime("%d %H:%M") for a, _ in night], ["17 17:10", "17 21:00", "18 00:50"])
        self.assertEqual(night[-1][1].strftime("%d %H:%M"), "18 01:00")
        # a machine's own windows win; the editor reads its own only
        e.times1 = "09:00-10:00, 12:00-14:00, 15:00-16:00"
        self.assertEqual(times_of(e, 1, DEFAULT_FROM), e.times1)
        self.assertEqual(times_of(e, 1, date(2026, 12, 1)), e.times1)
        self.assertEqual(own_times(e, 2), "")
        self.assertEqual(times_of(e, 2), "17:10-17:20, 21:00-21:10, 00:50-01:00")

    def test_a_round_passes_only_clean_on_first_try_and_on_time(self):
        from types import SimpleNamespace as C
        from app.services.equipment_clean_rounds import first_try, result_of
        due = datetime(2026, 12, 9, 10, 0)
        now = datetime(2026, 12, 9, 12, 0)
        ai_off = C(id=1, status="unclear", verdict={"flags": ["ai_failed"]}, created_at=due - timedelta(minutes=9))
        dirty = C(id=2, status="dirty", verdict={}, created_at=due - timedelta(minutes=5))
        clean = C(id=3, status="clean", verdict={}, created_at=due - timedelta(minutes=1))
        self.assertIs(first_try([ai_off, dirty, clean]), dirty)          # the AI's own failure is not a try
        self.assertEqual(result_of(dirty, due, now, False, True), "dirty")
        self.assertEqual(result_of(clean, due, now, False, True), "pass")
        late = C(id=4, status="clean", verdict={}, created_at=due + timedelta(minutes=1))
        self.assertEqual(result_of(late, due, now, False, True), "late")
        self.assertEqual(result_of(None, due, now, False, False), "missed")
        self.assertIsNone(result_of(None, due, due - timedelta(hours=1), False, False))
        self.assertIsNone(result_of(None, None, now, False, False))     # no window: open all day
        self.assertEqual(result_of(None, None, now, True, False), "missed")
        self.assertIsNone(result_of(None, None, now, True, True))       # only the AI failed
        # 2026-12-25 — a blurred sending is a request to retake, not a try
        blur = C(id=5, status="unclear", verdict={"flags": ["unreadable"]}, created_at=due - timedelta(minutes=8))
        self.assertIs(first_try([blur, clean]), clean)
        self.assertEqual(result_of(first_try([blur, clean]), due, now, False, False), "pass")
        self.assertEqual(result_of(first_try([blur, late]), due, now, False, False), "late")
        self.assertIsNone(first_try([blur]))                            # never retaken: missed, not a way out
        self.assertEqual(result_of(None, due, now, False, False), "missed")
        # dirt seen beside a blurred frame, another machine, no equipment: still a try
        for flags, status in ((["unreadable", "dirty"], "dirty"), (["other_machine"], "unclear"),
                              (["off_topic"], "unclear")):
            bad = C(id=6, status=status, verdict={"flags": flags}, created_at=due - timedelta(minutes=7))
            self.assertIs(first_try([bad, clean]), bad)
            self.assertEqual(result_of(bad, due, now, False, False), status)

    def test_each_round_reads_as_the_clock_stands(self):
        """«Nazorat»'s rounds board (2026-12-16): an answered round keeps its
        answer; an unsent one waits for its window, is open in it, late after it."""
        from app.services.equipment_clean_day import TZ, round_live
        t0 = datetime(2026, 12, 16, 8, 0, tzinfo=TZ)
        w = lambda a, b: (t0 + timedelta(minutes=a), t0 + timedelta(minutes=b))   # noqa: E731
        wins = [w(10, 20), w(300, 310), w(530, 540)]
        now = t0 + timedelta(minutes=305)
        self.assertEqual(round_live(["clean", "todo", "todo"], wins, now, t0), ["clean", "todo", "wait"])
        self.assertEqual(round_live(["todo", "todo", "skip"], wins, now, t0), ["late", "todo", "skip"])
        # no windows: open all day, late once the shift-day is over
        self.assertEqual(round_live(["todo"] * 3, None, now, t0), ["todo"] * 3)
        self.assertEqual(round_live(["todo"] * 3, None, t0 + timedelta(days=1, minutes=1), t0), ["late"] * 3)
        self.assertEqual(round_live(["todo"] * 3, None, t0 - timedelta(minutes=1), t0), ["wait"] * 3)

    def test_a_night_slot_waits_for_its_shift_without_windows(self):
        from datetime import date
        from app.services.equipment_clean_day import TZ, day_start, slot_state
        d = date(2026, 12, 9)
        start = day_start(d, 2, {1: 480, 2: 1200})                    # 20:00 that day
        morning = datetime(2026, 12, 9, 10, 0, tzinfo=TZ)
        st = slot_state([], None, d, morning, start)
        self.assertEqual((st["status"], st["opens"]), ("wait", start))
        self.assertEqual(slot_state([], None, d, start + timedelta(minutes=5), start)["status"], "todo")


class Readiness(unittest.TestCase):
    """A slot owes only once its machine is SET UP (2026-12-16) — no database."""

    @staticmethod
    def _e(**kw):
        from types import SimpleNamespace
        base = dict(setup_id=7, setup_dirty_id=8, responsible_id="V1", responsible="Bir", responsible2_id="", responsible2="",
                    times1="08:00-10:00, 12:00-14:00, 16:00-18:00", times2="", ready1_at=None, ready2_at=None)
        base.update(kw)
        return SimpleNamespace(**base)

    def test_what_a_slot_lacks_is_named_in_order(self):
        from app.services.equipment_clean_day import missing
        self.assertEqual(missing(self._e(), 1), [])
        self.assertEqual(missing(self._e(), 2), ["person"])        # no windows: the defaults stand in
        self.assertEqual(missing(self._e(setup_id=None, times1="08:00-10:00"), 1), ["photos", "times"])
        self.assertEqual(missing(self._e(setup_id=None, responsible_id="", times1=""), 1), ["photos", "person"])
        # set up = BOTH sets accepted: the clean one alone owes nothing yet
        self.assertEqual(missing(self._e(setup_dirty_id=None), 1), ["dirty"])
        self.assertEqual(missing(self._e(setup_id=None, setup_dirty_id=None), 1), ["photos", "dirty"])
        with mock.patch.dict("app.services.equipment_clean_day.DEFAULT_TIMES", {1: "", 2: ""}):
            self.assertEqual(missing(self._e(times1=""), 1), ["times"])

    def test_the_register_decides_when_a_slot_starts_owing(self):
        from app.services.equipment_clean_day import TZ, sync_ready
        t1, t2 = datetime(2026, 12, 16, 9, 0, tzinfo=TZ), datetime(2026, 12, 16, 11, 0, tzinfo=TZ)
        e = self._e(setup_id=None, setup_dirty_id=None)
        self.assertFalse(sync_ready(e, t1))
        self.assertIsNone(e.ready1_at)
        e.setup_id = 7                                    # the clean set alone: still nothing
        self.assertFalse(sync_ready(e, t1))
        self.assertIsNone(e.ready1_at)
        e.setup_dirty_id = 8                              # both sets accepted: it owes from now
        self.assertTrue(sync_ready(e, t1))
        self.assertEqual((e.ready1_at, e.ready2_at), (t1, None))
        self.assertFalse(sync_ready(e, t2))               # a later pass keeps the moment
        self.assertEqual(e.ready1_at, t1)
        self.assertTrue(sync_ready(e, t2, reset=[1]))     # the person changed: afresh
        self.assertEqual(e.ready1_at, t2)
        e.times1 = ""                                     # its own windows taken away: the defaults
        self.assertFalse(sync_ready(e, t2))
        self.assertEqual(e.ready1_at, t2)
        e.responsible_id = ""                             # nobody named: owes nothing
        self.assertTrue(sync_ready(e, t2))
        self.assertIsNone(e.ready1_at)

    def test_a_slot_owes_from_the_round_open_when_it_was_set_up(self):
        from app.services.equipment_clean_day import SETUP_FROM, TZ, first_round, windows
        starts = {1: 480, 2: 1200}
        d = SETUP_FROM
        at = lambda h, m=0, k=0: datetime(d.year, d.month, d.day, h, m, tzinfo=TZ) + timedelta(days=k)  # noqa: E731
        e = self._e()
        wins = windows(e, 1, d, starts)
        self.assertIsNone(first_round(e, 1, d, starts, wins))            # not set up: nothing
        self.assertEqual(first_round(e, 1, d - timedelta(days=1), starts, wins), 1)   # a day from before
        for ready, first in ((at(7), 1), (at(8), 1), (at(9, 59), 1), (at(11), 2), (at(13, 59), 2),
                             (at(15), 3), (at(18, 1), None), (at(9, k=1), None)):
            e.ready1_at = ready
            self.assertEqual(first_round(e, 1, d, starts, wins), first, ready)
        e.ready1_at = at(11)
        self.assertEqual(first_round(e, 1, d, starts, None), 1)           # no windows: the day

    def test_a_round_before_the_first_owed_is_skipped(self):
        from types import SimpleNamespace as C
        from app.services.equipment_clean_day import round_state
        self.assertEqual(round_state([], 3, 2), (["skip", "todo", "todo"], 2))
        self.assertEqual(round_state([], 3, None), (["skip"] * 3, None))
        # something sent for a round not owed still reads as what it was
        self.assertEqual(round_state([C(round_no=1, status="clean")], 3, 3), (["clean", "skip", "todo"], 3))

    def test_a_slot_the_day_owes_nothing_is_off(self):
        from datetime import date
        from app.services.equipment_clean_day import TZ, slot_state
        d = date(2026, 12, 16)
        st = slot_state([], None, d, datetime(2026, 12, 16, 10, 0, tzinfo=TZ), None, first=None)
        self.assertEqual((st["status"], st["owed"], st["states"]), ("off", None, ["skip"] * 3))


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
        # 2026-12-16: a slot owes only once set up — these two are, from three
        # days back, so the cases below read the day as they always did
        cls.e1.ready1_at = cls.e2.ready1_at = datetime.now(ecd.TZ) - timedelta(days=3)
        db.add_all([cls.e1, cls.e2, cls.e3])
        db.commit()
        cls.lead_key = f"leader:{lead.id}"
        cls.top = {"role": "top-manager", "role_id": top.id, "sub": "1"}
        cls.shift = {"role": "shift-manager", "role_id": shift.id, "sub": "2"}
        cls.leader = {"role": "leader", "role_id": u1.id, "sub": "3"}
        ecd.forget()
        # these tests set each machine's windows themselves; a blank one is
        # open all day here, whatever the day's defaults (2026-12-16)
        cls._no_defaults = mock.patch.dict(ecd.DEFAULT_TIMES, {1: "", 2: ""})
        cls._no_defaults.start()

    @classmethod
    def tearDownClass(cls):
        cls._no_defaults.stop()
        cls.db.close()
        cls.pg.drop()

    def tearDown(self):
        from app.models import EquipmentCheck, EquipmentRound, EquipmentSetup, Notification
        self.db.rollback()
        self.db.query(EquipmentRound).delete()
        self.db.query(EquipmentCheck).delete()
        self.db.query(Notification).delete()
        self.e1.times1 = ""
        self.e1.setup_id = self.e3.setup_id = None
        self.e1.setup_dirty_id = self.e3.setup_dirty_id = None
        self.e3.responsible_id, self.e3.times1, self.e3.ready1_at = "", "", None
        self.db.flush()
        self.db.query(EquipmentSetup).delete()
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
        # per shift: nobody answers for Mikser on 1-smena, for none of the three on 2-smena
        self.assertEqual(shift["unassigned"], {"1": 1, "2": 3})
        pech = next(i for i in shift["items"] if i["name"] == "Pech")
        self.assertEqual(pech["person"]["keys"], [])          # nobody can send it yet
        # a top-manager pinned to Uchtepa reads Uchtepa's machines only
        top = self.ecd.day_payload(self.db, self.top, None, None)["board"]
        self.assertEqual([i["name"] for i in top["items"]], ["Testomes"])
        self.assertEqual(top["unassigned"], {"1": 1, "2": 2})

    def test_the_board_counts_how_far_the_machines_are_under_control(self):
        """«Nazorat»'s coverage (2026-12-16): per unit, the machines, those set
        up, and per shift those with a person, with round times, owing."""
        shift = self.ecd.day_payload(self.db, self.shift, None, None)["board"]
        cov = {r["unit"]: r for r in shift["coverage"]}
        self.assertEqual(sum(r["machines"] for r in cov.values()), shift["machines"])
        u1 = next(r for r in cov.values() if r["brigadir"] == "Brigadir Bir")
        # Testomes (V1, owing) and Mikser (nobody) at 9412
        self.assertEqual((u1["machines"], u1["setup"]), (2, 0))
        self.assertEqual((u1["person"], u1["ready"]), ({"1": 1, "2": 0}, {"1": 1, "2": 0}))
        self.assertEqual(u1["times"], {"1": 0, "2": 0})            # no windows, no defaults here
        items = {i["name"]: i for i in shift["items"]}
        self.assertEqual(len(items["Testomes"]["live"]), 3)

    def test_the_analysis_says_where_rounds_fail(self):
        """The period's breakdowns (2026-12-16): by round, shift, unit, cell and
        machine — and how many send-backs ended in a clean machine."""
        from app.models import EquipmentCheck, EquipmentRound
        from app.services import equipment_clean_rounds as ecr
        day = ecr.SCORE_FROM + timedelta(days=1)
        from app.models import Manager
        unit = self.db.query(Manager).filter_by(name="Brigadir Bir").one()
        rows = [(1, "pass", "clean"), (2, "dirty", "dirty"), (3, "missed", None)]
        for n, result, first in rows:
            self.db.add(EquipmentRound(day=day, equipment_id=self.e1.id, shift=1, round_no=n, person_vid="V1",
                                       person_name="Lider Uch", unit_id=unit.id, cell_code="9412",
                                       first_status=first, result=result, settled=True))
        self.db.add_all([EquipmentCheck(equipment_id=self.e1.id, day=day, shift=1, round_no=2, status="dirty"),
                         EquipmentCheck(equipment_id=self.e1.id, day=day, shift=1, round_no=2, status="clean")])
        self.db.commit()
        out = ecr.analysis(self.db, self.shift, None, day, day)
        self.assertEqual([(r["round"], r["pass"], r["decided"]) for r in out["by_round"]],
                         [(1, 1, 1), (2, 0, 1), (3, 0, 1)])
        self.assertEqual([(r["shift"], r["decided"]) for r in out["by_shift"]], [(1, 3)])
        b = out["breakdown"]
        self.assertEqual([(u["name"], u["results"]["missed"]) for u in b["units"]], [("Brigadir Bir", 1)])
        self.assertEqual([(c["code"], c["decided"]) for c in b["cells"]], [("9412", 3)])
        self.assertEqual([(m["name"], m["inv"], m["pass"]) for m in b["machines"]], [("Testomes", "INV-1", 1)])
        self.assertEqual(out["fixed"], {"back": 1, "cleaned": 1})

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

    def test_the_verdict_reaches_the_sender_s_chat_once(self):
        """The inline flow (2026-12-12): the pass that judges a sending DMs its
        sender — the AI's reason in their language, a button back into that
        machine's camera — and no later pass says it again."""
        from app import models as m
        from app.services.equipment_clean import Verdict
        unit = self.leader["role_id"]
        self.db.add(m.TelegramUser(telegram_id=901, full_name="Lider Uch", role="leader", role_id=unit,
                                   language="ru", status="approved"))
        self.db.add(m.TelegramUserRole(telegram_id=901, role="leader", role_id=unit, full_name="Lider Uch",
                                       profile_key=self.lead_key, status="approved"))
        self.db.commit()

        def forget_the_holder():
            self.db.rollback()
            self.db.query(m.TelegramUserRole).filter_by(telegram_id=901).delete()
            self.db.query(m.TelegramUser).filter_by(telegram_id=901).delete()
            self.db.commit()
        self.addCleanup(forget_the_holder)

        reasons = {lang: f"{lang}: " + "x" * 1400 for lang in ("uz", "uz_cyrl", "ru", "en")}
        check = self.send(self.e1, [_jpeg((31, 20, 20)), _jpeg((20, 31, 20)), _jpeg((20, 20, 31))])
        with mock.patch("app.telegram_bot.send_tg_notification", return_value=True) as dm:
            self._process(check.id, Verdict(status="dirty", flags=["dirty"], level="dirty", reasons=reasons))
            self._process(check.id, self._verdict("clean"))      # a judged sending is not judged, or told, again
        rows = self.db.query(m.Notification).filter_by(nkey="equipment_dirty").all()
        self.assertEqual([(r.recipient_profile, r.params["round"]) for r in rows], [(self.lead_key, 1)])
        self.assertEqual(dm.call_count, 1)
        self.assertEqual(dm.call_args.args[:2], (901, "Грязно: Testomes · INV-1"))
        self.assertIn("ru: xxxx", dm.call_args.kwargs["html"])
        retake = dm.call_args.kwargs["markup"].keyboard[0][0]
        self.assertTrue(retake.web_app.url.endswith(f"/equipment-clean?m={self.e1.id}&s=1&c=1"), retake.web_app.url)

        # the same round sent again, and the AI cannot read it at all: said as that
        again = self.send(self.e1, [_jpeg((32, 20, 20)), _jpeg((20, 32, 20)), _jpeg((20, 20, 32))])
        again.tries = self.ecd.MAX_TRIES - 1
        self.db.commit()
        with mock.patch("app.telegram_bot.send_tg_notification", return_value=True) as dm:
            self._process(again.id, error=RuntimeError("model down"))
        self.assertEqual(dm.call_args.args[1], "ИИ не смог проверить: Testomes · INV-1")

        # clean: nothing per machine, one message once the round's last machine is clean
        last = self.send(self.e1, [_jpeg((61, 20, 20)), _jpeg((20, 61, 20)), _jpeg((20, 20, 61))])
        with mock.patch("app.telegram_bot.send_tg_notification", return_value=True) as dm:
            self._process(last.id, self._verdict("clean"))
        self.assertEqual(dm.call_args.args[1], "Раунд 1 готов: чисто — 1 ед. оборудования")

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

    def test_broken_is_no_longer_asked(self):
        # 2026-12-09: a tab from before still sends «broken» and a note — both ignored
        from app.models import EquipmentCheck, EquipmentCheckPhoto
        check = self.send(self.e1, [_jpeg((250, 250, 0)), _jpeg((0, 250, 250)), _jpeg((250, 0, 250))],
                          broken=True, note="  motor   ishlamayapti ")
        self.assertEqual((check.status, check.note, check.broken, check.shift), ("pending", None, False, 1))
        judge = self._process(check.id, self._verdict("dirty"))
        judge.assert_called_once()
        c = self.db.get(EquipmentCheck, check.id)
        self.assertEqual((c.status, c.broken), ("dirty", False))
        self.assertFalse(any(p.data for p in self.db.query(EquipmentCheckPhoto).filter_by(check_id=check.id)))
        item = self.ecd.day_payload(self.db, self.leader, self.lead_key, None)["mine"]["items"][0]
        self.assertEqual((item["status"], item["round"], item["key"]), ("dirty", 1, f"{self.e1.id}:1"))

    def test_a_round_waits_for_its_window_and_is_late_after_it(self):
        from app.models import EquipmentCheck
        from app.services import equipment_clean_rounds as ecr
        ecd = self.ecd
        starts = ecd.shift_starts(self.db)
        day = ecd.shift_day(self.db, 1, starts=starts)
        t0 = ecd.day_start(day, 1, starts)
        f = lambda m: (t0 + timedelta(minutes=m)).strftime("%H:%M")   # noqa: E731
        now = datetime.now(ecd.TZ)
        ahead = int((now - t0).total_seconds() // 60)
        # round 1 has passed, round 2 opens later: round 1 is LATE now
        self.e1.times1 = ecd.check_times(f"{f(0)}-{f(1)}, {f(ahead + 60)}-{f(ahead + 61)}, {f(ahead + 70)}-{f(ahead + 71)}",
                                         starts[1]) if ahead > 2 and ahead < 1300 else ""
        self.db.commit()
        if not self.e1.times1:
            self.skipTest("the shift-day is too young or too old for this clock")
        item = ecd.day_payload(self.db, self.leader, self.lead_key, None)["mine"]["items"][0]
        self.assertEqual((item["status"], item["round"]), ("late", 1))
        check = self.send(self.e1, [_jpeg((11, 200, 30)), _jpeg((200, 11, 30)), _jpeg((30, 11, 200))])
        self.assertIsNotNone(check.due_at)
        check.status = "clean"
        self.db.commit()
        # round 2's window has not opened: it waits, and a sending is refused
        item = ecd.day_payload(self.db, self.leader, self.lead_key, None)["mine"]["items"][0]
        self.assertEqual((item["status"], item["round"]), ("wait", 2))
        r = self.refused("not_open", self.e1, [_jpeg((12, 90, 30)), _jpeg((90, 12, 30)), _jpeg((30, 12, 90))])
        self.assertEqual(r.at, f(ahead + 60))
        # the roll: round 1 was sent after its window — late, not a pass
        ecr.settle(self.db)
        from app.models import EquipmentRound
        got = {x.round_no: x.result for x in self.db.query(EquipmentRound).filter_by(equipment_id=self.e1.id, shift=1, day=day)}
        self.assertEqual(got, {1: "late", 2: None, 3: None})
        self.assertEqual(self.db.query(EquipmentCheck).count(), 1)

    def test_reminders_go_once_per_person_and_window(self):
        from unittest import mock
        from app.services import equipment_clean_rounds as ecr
        ecd = self.ecd
        starts = ecd.shift_starts(self.db)
        day = ecd.shift_day(self.db, 1, starts=starts)
        t0 = ecd.day_start(day, 1, starts)
        f = lambda m: (t0 + timedelta(minutes=m)).strftime("%H:%M")   # noqa: E731
        ahead = int((datetime.now(ecd.TZ) - t0).total_seconds() // 60)
        with mock.patch("app.routers.staff.notify_profile", return_value=set()) as dm:
            # no windows: nothing is ever reminded
            ecr.settle(self.db)
            self.assertEqual(ecr.remind(self.db), 0)
            self.assertFalse(dm.called)
            if not 2 < ahead < 1300:
                self.skipTest("the shift-day is too young or too old for this clock")
            # round 1 opened a minute ago and ends in 20: «opened» and «30 min left», once
            self.e1.times1 = ecd.check_times(
                f"{f(ahead - 1)}-{f(ahead + 20)}, {f(ahead + 60)}-{f(ahead + 61)}, {f(ahead + 70)}-{f(ahead + 71)}", starts[1])
            self.db.commit()
            ecr.settle(self.db)
            self.assertGreater(ecr.remind(self.db), 0)
            kinds = {c.args[2] for c in dm.call_args_list}
            self.assertEqual(kinds, {"equipment_round_open", "equipment_round_due"})
            self.assertEqual(dm.call_args_list[0].args[3]["round"], 1)
            dm.reset_mock()
            ecr.settle(self.db)
            self.assertEqual(ecr.remind(self.db), 0)
            self.assertFalse(dm.called)

    def test_the_rounds_of_a_day(self):
        from app.models import EquipmentCheck
        ecd = self.ecd
        day = ecd.shift_day(self.db, 1)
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

    def test_a_machine_owes_nothing_until_it_is_set_up(self):
        """«Pause until set up» (2026-12-16): named but not set up, a machine is
        no round of its person's, nobody is reminded and a sending is refused;
        its photos accepted, it owes from the round then open."""
        from app.models import EquipmentSetup
        from app.services import equipment_setup
        ecd = self.ecd
        starts = ecd.shift_starts(self.db)
        self.e3.responsible_id, self.e3.responsible = "V1", "Lider Uch"
        self.db.commit()
        out = ecd.day_payload(self.db, self.leader, self.lead_key, None)
        self.assertEqual([i["name"] for i in out["mine"]["items"]], ["Testomes"])
        self.assertEqual([(w["name"], w["needs"], w["tomorrow"]) for w in out["mine"]["waiting"]],
                         [("Mikser", ["photos", "dirty", "times"], False)])
        self.assertEqual(self.refused("not_ready", self.e3,
                                      [_jpeg((7, 7, 9)), _jpeg((7, 9, 7)), _jpeg((9, 7, 7))]).status, 409)
        shift = ecd.day_payload(self.db, self.shift, None, None)["board"]
        self.assertNotIn("Mikser", [i["name"] for i in shift["items"]])
        self.assertEqual((shift["setup"]["photos"], shift["setup"]["times"]["1"]), (3, 3))

        # the specialist's two sets accepted, the windows set: it owes from now
        s = EquipmentSetup(equipment_id=self.e3.id, status="ok", kind="clean")
        s2 = EquipmentSetup(equipment_id=self.e3.id, status="ok", kind="dirty")
        self.db.add_all([s, s2])
        self.db.commit()
        day = ecd.shift_day(self.db, 1, starts=starts)
        t0 = ecd.day_start(day, 1, starts)
        ahead = int((datetime.now(ecd.TZ) - t0).total_seconds() // 60)
        if not 2 < ahead < 1300:
            self.skipTest("the shift-day is too young or too old for this clock")
        f = lambda m: (t0 + timedelta(minutes=m)).strftime("%H:%M")   # noqa: E731
        # round 1's window has passed already, round 2 is open now
        self.e3.times1 = ecd.check_times(f"{f(0)}-{f(1)}, {f(ahead - 1)}-{f(ahead + 30)}, "
                                         f"{f(ahead + 40)}-{f(ahead + 50)}", starts[1])
        equipment_setup.accept(self.db, s)
        self.assertIsNone(self.e3.ready1_at)                 # the clean set alone owes nothing
        equipment_setup.accept(self.db, s2)
        self.assertIsNotNone(self.e3.ready1_at)
        out = ecd.day_payload(self.db, self.leader, self.lead_key, None)
        mik = next(i for i in out["mine"]["items"] if i["name"] == "Mikser")
        self.assertEqual((mik["status"], mik["round"], mik["rounds"]), ("todo", 2, ["skip", "todo", "todo"]))
        self.assertEqual(out["mine"]["waiting"], [])
        check = self.send(self.e3, [_jpeg((7, 7, 9)), _jpeg((7, 9, 7)), _jpeg((9, 7, 7))])
        self.assertEqual(check.round_no, 2)
        # the roll owes rounds 2 and 3 only — round 1 is nobody's miss
        from app.models import EquipmentRound
        from app.services import equipment_clean_rounds as ecr
        ecr.settle(self.db)
        got = sorted(x.round_no for x in self.db.query(EquipmentRound).filter_by(equipment_id=self.e3.id, day=day))
        self.assertEqual(got, [2, 3])

    def test_a_setup_set_may_be_photos_the_specialist_already_has(self):
        # 2026-12-17: setup photos may be uploaded from the device, so a photo
        # days old is no `old_photo` there — its clock is still kept; a daily
        # round keeps refusing the same photo
        from app.models import EquipmentSetupPhoto
        from app.services import equipment_setup
        then = datetime.now() - timedelta(days=30)
        old = [_jpeg((120, 9, 9), then), _jpeg((9, 120, 9), then), _jpeg((9, 9, 120))]
        said = ["", "", (datetime.now() - timedelta(days=5)).strftime("%Y:%m:%d %H:%M:%S")]
        s = equipment_setup.send(self.db, self.e3, "admin:1", "Avto", old, taken=said)
        self.assertEqual(s.status, "pending")
        kept = [p.taken_at for p in self.db.query(EquipmentSetupPhoto)
                .filter_by(setup_id=s.id).order_by(EquipmentSetupPhoto.slot)]
        self.assertEqual(kept[0].replace(microsecond=0), then.replace(microsecond=0))
        self.assertEqual(kept[2].date(), (datetime.now() - timedelta(days=5)).date())
        self.assertEqual(self.refused("old_photo", self.e1, old).slot, 0)

    def test_the_setup_photos_are_judged_and_become_the_machine_s(self):
        from app.models import EquipmentSetup
        from app.services import equipment_clean, equipment_setup
        from app.services.equipment_clean import Verdict
        a, b, c = _jpeg((90, 9, 9)), _jpeg((9, 90, 9)), _jpeg((9, 9, 90))
        with self.assertRaises(self.ecd.Refused) as r:
            equipment_setup.send(self.db, self.e3, "admin:1", "Avto", [a, b, a])
        self.assertEqual((r.exception.code, r.exception.slot), ("same_photo", 2))
        s = equipment_setup.send(self.db, self.e3, "admin:1", "Avto", [a, b, c])
        with self.assertRaises(self.ecd.Refused) as r:
            equipment_setup.send(self.db, self.e3, "admin:1", "Avto", [a, b, c])
        self.assertEqual(r.exception.code, "pending")

        def judge(v, sid=None, twin=None):
            with mock.patch("app.database.SessionLocal", self.pg.Session), \
                    mock.patch.object(self.ecd, "_relay", return_value=("F", "T", 7)), \
                    mock.patch.object(equipment_clean, "available", return_value=True), \
                    mock.patch.object(equipment_setup, "photo_bytes_of", return_value=twin or []), \
                    mock.patch.object(equipment_clean, "judge_setup", return_value=v) as call, \
                    mock.patch("app.routers.staff.notify_profile", return_value=set()) as dm:
                equipment_setup.process(sid or s.id)
            self.db.expire_all()
            return call, dm

        # three photos of two machines: refused, the old state stands
        call, dm = judge(Verdict(status="unclear", flags=["mixed"], alike="different"))
        kw = call.call_args.kwargs
        self.assertEqual((kw["name"], kw["kind"], list(kw["machine"]), list(kw["dirty"])), ("Mikser", "clean", [], []))
        self.assertEqual(len(call.call_args.args[0]), 3)
        self.assertEqual(self.db.get(EquipmentSetup, s.id).status, "rejected")
        self.assertIsNone(self.e3.setup_id)
        self.assertEqual(dm.call_args.args[2], "equipment_setup_rejected")
        # sent again, clean and one machine: the clean set is the machine's now
        clean = [_jpeg((91, 9, 9)), _jpeg((9, 91, 9)), _jpeg((9, 9, 91))]
        s = equipment_setup.send(self.db, self.e3, "admin:1", "Avto", clean)
        call, dm = judge(Verdict(status="clean", level="clean", alike="same"))
        self.assertEqual(self.db.get(EquipmentSetup, s.id).status, "ok")
        self.assertEqual((self.e3.setup_id, self.e3.setup_dirty_id), (s.id, None))
        self.assertEqual(dm.call_args.args[2], "equipment_setup_clean_ok")     # the unclean set still owed
        self.assertEqual(self.ecd.missing(self.e3, 1), ["dirty", "person", "times"])

        # the unclean set: one of the clean photos again is refused, an unknown kind too
        with self.assertRaises(self.ecd.Refused) as r:
            equipment_setup.send(self.db, self.e3, "admin:1", "Avto", [clean[0], _jpeg((40, 40, 9)), _jpeg((9, 40, 40))],
                                 kind="dirty")
        self.assertEqual((r.exception.code, r.exception.slot), ("same_photo", 0))
        with self.assertRaises(self.ecd.Refused) as r:
            equipment_setup.send(self.db, self.e3, "admin:1", "Avto", clean, kind="greasy")
        self.assertEqual(r.exception.code, "kind")
        d = equipment_setup.send(self.db, self.e3, "admin:1", "Avto",
                                 [_jpeg((40, 40, 9)), _jpeg((9, 40, 40)), _jpeg((40, 9, 40))], kind="dirty")
        self.assertEqual(d.kind, "dirty")
        # it looks clean: not what the set is for
        call, dm = judge(Verdict(status="unclear", flags=["not_dirty"], level="clean", alike="same"),
                         sid=d.id, twin=[(b"c", "image/jpeg")] * 3)
        kw = call.call_args.kwargs
        self.assertEqual((kw["kind"], list(kw["machine"]), list(kw["dirty"])), ("dirty", [(b"c", "image/jpeg")] * 3, []))
        self.assertEqual(self.db.get(EquipmentSetup, d.id).status, "rejected")
        self.assertIsNone(self.e3.setup_dirty_id)
        self.assertEqual(dm.call_args.args[2], "equipment_setup_dirty_rejected")
        # residue seen on the same machine: both sets in force, the machine is set up
        d = equipment_setup.send(self.db, self.e3, "admin:1", "Avto",
                                 [_jpeg((41, 41, 9)), _jpeg((9, 41, 41)), _jpeg((41, 9, 41))], kind="dirty")
        call, dm = judge(Verdict(status="dirty", flags=["dirty"], level="dirty", alike="same"),
                         sid=d.id, twin=[(b"c", "image/jpeg")] * 3)
        self.assertEqual(self.db.get(EquipmentSetup, d.id).status, "ok")
        self.assertEqual((self.e3.setup_id, self.e3.setup_dirty_id), (s.id, d.id))
        self.assertEqual(dm.call_args.args[2], "equipment_setup_ok")
        self.assertEqual(self.ecd.missing(self.e3, 1), ["person", "times"])
        rows = equipment_setup.machines(self.db, {"role": "admin", "sub": "1"})["rows"]
        mik = next(x for x in rows if x["name"] == "Mikser")
        self.assertEqual([(mik["sets"][k]["now"]["status"], mik["sets"][k]["now"]["kind"], len(mik["sets"][k]["now"]["photos"]))
                          for k in ("clean", "dirty")], [("ok", "clean", 3), ("ok", "dirty", 3)])
        self.assertIsNone(mik["sets"]["clean"]["last"])
        self.assertIsNone(mik["sets"]["dirty"]["last"])

        # a daily sending of it is judged BESIDE those photos
        self.e3.responsible_id, self.e3.responsible = "V1", "Lider Uch"
        self.e3.ready1_at = datetime.now(self.ecd.TZ) - timedelta(days=1)
        self.db.commit()
        check = self.send(self.e3, [_jpeg((5, 5, 8)), _jpeg((5, 8, 5)), _jpeg((8, 5, 5))])
        with mock.patch.object(equipment_setup, "photo_bytes_of", return_value=[(b"m", "image/jpeg")] * 3), \
                mock.patch("app.telegram_bot.send_tg_notification", return_value=True):
            got = self._process(check.id, Verdict(status="unclear", flags=["other_machine"], alike="different"))
        self.assertEqual(got.call_args.kwargs["machine"], [(b"m", "image/jpeg")] * 3)
        self.assertEqual(got.call_args.kwargs["dirty"], [(b"m", "image/jpeg")] * 3)
        from app import models as m
        self.assertEqual([n.nkey for n in self.db.query(m.Notification).filter_by(recipient_profile=self.lead_key)],
                         ["equipment_other"])

    def test_a_specialist_edits_the_round_times_and_nothing_else(self):
        """«Let Automation Specialists edit round times too» (2026-12-16): one who
        opens /equipment only through the setup grant saves a machine's windows,
        every other field as it stands; adding and deleting are refused."""
        from fastapi import HTTPException
        from app.routers import equipment as reg
        caller = {"role": "leader", "sub": "1"}
        starts = self.ecd.shift_starts(self.db)
        wins = "08:10-08:20, 13:00-13:10, 16:50-17:00"
        with mock.patch.object(reg, "_times_only", return_value=True), \
                mock.patch.object(reg.action_log, "record"):
            out = reg.update_equipment(self.e3.id, reg.EquipmentIn(name_real="Boshqa", cell_code="1111",
                                                                   responsible_id="V9", times1=wins),
                                       db=self.db, admin=caller)
            self.assertEqual((out["name_real"], out["cell_code"], out["responsible_id"]), ("Mikser", "9412", ""))
            self.assertEqual(out["times1"], self.ecd.check_times(wins, starts[1]))
            with self.assertRaises(HTTPException) as r:
                reg.update_equipment(self.e3.id, reg.EquipmentIn(times1="08:10-08:20"), db=self.db, admin=caller)
            self.assertEqual((r.exception.status_code, r.exception.detail), (422, {"code": "times_count", "shift": 1}))
            with self.assertRaises(HTTPException) as r:
                reg._whole(self.db, caller)
            self.assertEqual(r.exception.status_code, 403)
        self.db.refresh(self.e3)
        self.assertEqual(self.e3.times1, self.ecd.check_times(wins, starts[1]))

    def test_a_reader_out_of_reach_is_refused(self):
        self.assertTrue(self.ecd.may_read_item(self.db, self.leader, self.lead_key, self.e1))
        self.assertFalse(self.ecd.may_read_item(self.db, self.leader, self.lead_key, self.e2))
        self.assertTrue(self.ecd.may_read_item(self.db, self.shift, None, self.e2))
        self.assertFalse(self.ecd.may_read_item(self.db, self.top, None, self.e2))


if __name__ == "__main__":
    unittest.main()
