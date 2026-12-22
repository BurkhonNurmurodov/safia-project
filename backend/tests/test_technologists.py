"""«Texnologlar» (/technologists/*, 2026-12-04): the cold rooms' temperature
journal — the four-hour clock, a reading judged against the camera's standard
in force when saved, a problem per off version, the corrective-action flow,
the analysis counting one incident per reading, and who may do what.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_technologists
"""
import unittest
from datetime import date, datetime
from decimal import Decimal
from unittest import mock

from fastapi import HTTPException

from app.services import technologists as T

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


class RulesTest(unittest.TestCase):
    def test_clock_is_a_four_hour_grid(self):
        at = lambda h, m=0: datetime(2026, 12, 4, h, m)
        self.assertEqual(T.clock(at(3, 59)), (date(2026, 12, 4), "00:00"))
        self.assertEqual(T.clock(at(4)), (date(2026, 12, 4), "04:00"))
        self.assertEqual(T.clock(at(23, 30)), (date(2026, 12, 4), "20:00"))

    def test_temperature_as_typed(self):
        self.assertEqual(T.temp("-18"), Decimal("-18.0"))
        self.assertEqual(T.temp("−18,5"), Decimal("-18.5"))
        self.assertEqual(T.temp(" 4.50 "), Decimal("4.5"))
        for bad in ("-18.55", "101", "-100.1", "abc", "", None, True, "nan", "inf"):
            self.assertIsNone(T.temp(bad), bad)

    def test_off_means_either_figure_differs(self):
        self.assertFalse(T.differs(None, -30, 5))            # no standard: never off
        self.assertFalse(T.differs(Decimal("-18"), Decimal("-18.0"), -18))
        self.assertTrue(T.differs(-18, -18, -17.5))
        self.assertTrue(T.differs(-18, -20, -18))              # colder counts too

    def test_kind_of_deviation(self):
        snap = lambda s, a: {"standard": -18, "sensor": s, "actual": a}
        self.assertEqual(T.kind(snap(-16, -18)), "warmer")
        self.assertEqual(T.kind(snap(-20, -19)), "colder")
        self.assertEqual(T.kind(snap(-16, -20)), "mixed")
        self.assertIsNone(T.kind({"standard": None, "sensor": 1, "actual": 1}))

    def test_a_rooms_range_is_off_only_outside_it(self):
        # «Sovutish kameralari» (2026-12-16): +2 … +4 °C, its edges inside.
        self.assertFalse(T.differs(None, 2, 4, low=2, high=4))
        self.assertFalse(T.differs(None, Decimal("3.5"), 3, low=Decimal("2.0"), high=Decimal("4.0")))
        self.assertTrue(T.differs(None, 4.1, 3, low=2, high=4))
        self.assertTrue(T.differs(None, 3, 1.9, low=2, high=4))
        # the range wins over a single standard; a single standard is [v, v]
        self.assertFalse(T.differs(-18, 3, 3, low=2, high=4))
        self.assertEqual(T.bounds(-18), (Decimal("-18"), Decimal("-18")))
        self.assertIsNone(T.bounds(None))
        self.assertTrue(T.judged(None, 2, 4))
        self.assertFalse(T.judged(None))
        snap = lambda s, a: {"standard": None, "standard_low": 2, "standard_high": 4, "sensor": s, "actual": a}
        self.assertEqual(T.kind(snap(5, 3)), "warmer")
        self.assertEqual(T.kind(snap(1, 3)), "colder")
        self.assertEqual(T.kind(snap(1, 5)), "mixed")
        self.assertIn("filling", T.DEPARTMENTS)
        # the freezer 0.12 (2026-12-18): −18 … −16, below zero both ends
        self.assertFalse(T.differs(None, Decimal("-17"), Decimal("-16"), low=Decimal("-18.0"), high=Decimal("-16.0")))
        self.assertTrue(T.differs(None, Decimal("-15.5"), Decimal("-17"), low=Decimal("-18.0"), high=Decimal("-16.0")))
        self.assertTrue(T.differs(None, Decimal("-17"), Decimal("-19"), low=Decimal("-18.0"), high=Decimal("-16.0")))
        frz = lambda s, a: {"standard": None, "standard_low": -18, "standard_high": -16, "sensor": s, "actual": a}
        self.assertEqual(T.kind(frz(-15.5, -17)), "warmer")
        self.assertEqual(T.kind(frz(-19, -17)), "colder")
        self.assertIn("meat", T.DEPARTMENTS)
        self.assertIn("pizza", T.DEPARTMENTS)

    def test_least_finished_status_wins(self):
        self.assertEqual(T.worst_status(["closed", "submitted"]), "submitted")
        self.assertEqual(T.worst_status(["closed", "open"]), "open")
        self.assertIsNone(T.worst_status([]))

    def test_months(self):
        self.assertEqual(T.month_bounds("2026-12"), (date(2026, 12, 1), date(2027, 1, 1)))
        self.assertEqual(T.month_shift("2026-02", -5), "2025-09")
        self.assertRaises(ValueError, T.month_bounds, "2026-13")

    def test_report_grid_has_every_day_and_time(self):
        grid = T.report_grid("2026-02", [{"date": "2026-02-03", "slot": "08:00", "x": 1}])
        self.assertEqual(len(grid), 28)
        self.assertEqual(grid[2]["slots"][2], {"date": "2026-02-03", "slot": "08:00", "x": 1})
        self.assertEqual(grid[2]["slots"][0], None)

    def test_analysis(self):
        def inc(d, cam, std=-18, probs=()):
            return T.incident({"date": d, "department": "dkk", "block": "A", "floor": "1",
                               "camera": cam, "standard": std}, list(probs))
        off = lambda status, s=-16: {"status": status, "snapshot": {
            "date": None, "standard": -18, "sensor": s, "actual": -18}}
        rows = [
            inc("2026-12-01", "12", probs=[off("open")]),
            inc("2026-12-02", "12", probs=[off("closed"), off("submitted", s=-20)]),  # one incident
            inc("2026-12-02", "17"),
            inc("2026-12-03", "17", std=None),                                       # not assessed
            inc("2026-11-10", "12", probs=[off("closed")]),
            inc("2026-11-11", "17"),
        ]
        a = T.analyse(rows, "2026-12", {})
        cur = a["current"]
        self.assertEqual((cur["total"], cur["assessed"], cur["issues"]), (4, 3, 2))
        self.assertEqual((cur["open"], cur["submitted"], cur["closed"]), (1, 1, 0))
        self.assertEqual((cur["warmer"], cur["colder"], cur["mixed"]), (2, 0, 0))  # the FIRST snapshot's kind
        self.assertEqual(cur["rate"], 66.7)
        self.assertEqual(a["previous"]["rate"], 50.0)
        self.assertEqual(a["delta"]["issues_absolute"], 1)
        self.assertEqual(a["repeated_cameras"], 1)              # «12» was off on two dates
        self.assertEqual([c["camera"] for c in a["cameras"]], ["12", "17"])
        self.assertEqual(len(a["trend"]), 6)
        self.assertEqual(T.analyse(rows, "2026-12", {"camera": "17"})["current"]["issues"], 0)


ADMIN = {"role": "admin", "sub": "1", "full_name": "Admin", "key": "admin:1"}
TECH = {"role": "guest", "sub": "2", "full_name": "Kamron", "key": "guest:2"}
OTHER = {"role": "guest", "sub": "3", "full_name": "Dilnoza", "key": "guest:3"}
NOW = datetime(2026, 12, 4, 9, 15)        # control time 08:00


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class JournalTest(unittest.TestCase):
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
        from app.routers import technologists as R
        self.R = R
        self.patches = [
            mock.patch.object(R, "_me", lambda _db, p: {"key": p["key"], "name": p["full_name"],
                                                        "manager": p["role"] == "admin"}),
            mock.patch.object(R.live_overview, "now_local", lambda: NOW),
            mock.patch.object(R.action_log, "record", lambda *a, **k: None),
        ]
        for p in self.patches:
            p.start()
        self.db = self.pg.Session()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.db.rollback()
        self.db.execute(__import__("sqlalchemy").text(
            "TRUNCATE tech_files, tech_problem_events, tech_actions, tech_problems, "
            "tech_measurement_revisions, tech_measurements, tech_camera_standards, tech_rooms "
            "RESTART IDENTITY CASCADE"))
        self.db.commit()
        self.db.close()

    def refused(self, code, fn, *a, **kw):
        with self.assertRaises(HTTPException) as cm:
            fn(*a, db=self.db, **kw)
        self.assertEqual(cm.exception.detail["code"], code)
        return cm.exception

    def reading(self, who, **over):
        f = {"department": "dkk", "block": "A", "floor": "1", "camera": "12",
             "date": "2026-12-04", "slot": "08:00", "sensor": "-18", "actual": "-18", **over}
        return {"fields": f, "files": []}

    def standard(self, who, value="-18", **over):
        body = {"department": "dkk", "block": "A", "floor": "1", "camera": "12", "value": value, **over}
        return self.R.save_standard(self.R.StandardIn(**body), db=self.db, payload=who)

    def test_a_reading_at_the_control_time_now(self):
        R = self.R
        r = R.create_measurement(self.reading(TECH), db=self.db, payload=TECH)
        self.assertEqual((r["state"], r["person"], r["can_edit"]), ("none", "Kamron", True))
        # once per place and time
        self.refused("duplicate", R.create_measurement, self.reading(TECH), payload=OTHER)
        # a past interval is the manager's
        self.refused("not_now", R.create_measurement, self.reading(TECH, slot="04:00"), payload=TECH)
        self.refused("future", R.create_measurement, self.reading(ADMIN, date="2026-12-05"), payload=ADMIN)
        past = R.create_measurement(self.reading(ADMIN, slot="04:00"), db=self.db, payload=ADMIN)
        self.assertEqual(past["slot"], "04:00")
        # everybody else sees only their own readings
        rows = R.list_measurements(month="2026-12", page=1, db=self.db, payload=OTHER)["rows"]
        self.assertEqual(rows, [])
        self.assertEqual(R.list_measurements(month="2026-12", page=1, db=self.db, payload=ADMIN)["total"], 2)
        self.refused("bad_temp", R.create_measurement, self.reading(TECH, camera="13", sensor="-18.55"),
                     payload=TECH)

    def test_standards_first_by_anybody_then_by_a_manager(self):
        s = self.standard(TECH)
        self.assertEqual(s["value"], -18.0)
        self.refused("manager_only", self.R.save_standard,
                     self.R.StandardIn(department="dkk", block="A", floor="1", camera="12",
                                       value="-20", version=1), payload=TECH)
        self.refused("stale", self.R.save_standard,
                     self.R.StandardIn(department="dkk", block="A", floor="1", camera="12",
                                       value="-20", version=7), payload=ADMIN)
        s2 = self.standard(ADMIN, "-20", version=1)
        self.assertEqual((s2["value"], s2["version"]), (-20.0, 2))

    def test_off_reading_opens_a_problem_per_version(self):
        R = self.R
        self.standard(ADMIN)
        r = R.create_measurement(self.reading(TECH, sensor="-15"), db=self.db, payload=TECH)
        self.assertEqual((r["state"], r["problem_status"]), ("off", "open"))
        # a stale correction is refused, a current one still off opens a second
        self.refused("stale", R.update_measurement, r["id"],
                     {"fields": {**self.reading(TECH)["fields"], "version": "9"}, "files": []}, payload=TECH)
        fixed = R.update_measurement(r["id"], {"fields": {**self.reading(TECH, actual="-17")["fields"],
                                                         "version": "1"}, "files": []},
                                     db=self.db, payload=TECH)
        self.assertEqual((fixed["version"], fixed["state"]), (2, "off"))
        probs = R.list_problems(status="all", page=1, db=self.db, payload=TECH)
        self.assertEqual(probs["total"], 2)
        # somebody else's reading is not theirs to touch
        self.refused("not_found", R.update_measurement, r["id"],
                     {"fields": {**self.reading(OTHER)["fields"], "version": "2"}, "files": []}, payload=OTHER)
        # the analysis counts the reading ONCE
        a = R.analytics(month="2026-12", page=1, db=self.db, payload=ADMIN)
        self.assertEqual((a["current"]["total"], a["current"]["issues"], a["current"]["open"]), (1, 1, 1))
        self.refused("manager_only", R.analytics, month="2026-12", page=1, payload=TECH)
        # a later standard never re-judges it
        self.standard(ADMIN, "-15", version=1)
        row = R.list_measurements(month="2026-12", page=1, db=self.db, payload=ADMIN)["rows"][0]
        self.assertEqual(row["standard"], -18.0)

    def test_corrective_actions_then_the_managers_check(self):
        R = self.R
        self.standard(ADMIN)
        R.create_measurement(self.reading(TECH, sensor="-12"), db=self.db, payload=TECH)
        p = R.list_problems(status="active", page=1, db=self.db, payload=TECH)["problems"][0]
        self.assertEqual((p["status"], p["kind"], p["can_act"], p["can_review"]), ("open", "warmer", True, False))
        self.refused("not_found", R.add_action, p["id"],
                     {"fields": {"description": "Door closed", "version": "1"}, "files": []}, payload=OTHER)
        self.refused("bad_description", R.add_action, p["id"],
                     {"fields": {"description": "ok", "version": "1"}, "files": []}, payload=TECH)
        self.refused("not_submitted", R.review_problem, p["id"],
                     R.ReviewIn(operation="close", comment="Checked", version=1), payload=ADMIN)
        out = R.add_action(p["id"], {"fields": {"description": "Door sealed, defrosted", "version": "1"},
                                     "files": []}, db=self.db, payload=TECH)
        self.assertEqual(out["version"], 2)
        self.refused("manager_only", R.review_problem, p["id"],
                     R.ReviewIn(operation="close", comment="Checked", version=2), payload=TECH)
        done = R.review_problem(p["id"], R.ReviewIn(operation="close", comment="Checked on site", version=2),
                                db=self.db, payload=ADMIN)
        self.assertEqual(done["status"], "closed")
        self.refused("closed", R.add_action, p["id"],
                     {"fields": {"description": "More words", "version": "3"}, "files": []}, payload=TECH)
        got = R.list_problems(status="closed", page=1, db=self.db, payload=ADMIN)["problems"][0]
        self.assertEqual([e["kind"] for e in got["events"]], ["submitted", "closed"])
        self.assertEqual(got["actions"][0]["person"], "Kamron")
        periods = R.periods(db=self.db, payload=ADMIN)["periods"]
        self.assertEqual((periods[0]["month"], periods[0]["count"], periods[0]["off"], periods[0]["open"]),
                         ("2026-12", 1, 1, 0))

    def room(self, who, **over):
        from app.routers import tech_rooms as RR
        f = {"department": "filling", "block": "B", "floor": "0", "camera": "Холодильная камера",
             "number": "0.11", "cell_code": "8011", "low": "+2", "high": "4", **over}
        return RR.create_room({"fields": f, "files": []}, db=self.db, payload=who)

    def test_cooling_rooms_register_and_their_range(self):
        from app.routers import tech_rooms as RR
        R = self.R
        place = {"department": "filling", "block": "B", "floor": "0", "camera": "Холодильная камера"}
        # a manager keeps the register
        self.refused("manager_only", RR.create_room,
                     {"fields": {**place, "low": "2", "high": "4"}, "files": []}, payload=TECH)
        self.refused("bad_range", RR.create_room,
                     {"fields": {**place, "low": "5", "high": "4"}, "files": []}, payload=ADMIN)
        room = self.room(ADMIN)
        self.assertEqual((room["number"], room["cell_code"], room["low"], room["high"], room["last"]),
                         ("0.11", "8011", 2.0, 4.0, None))
        self.refused("duplicate_room", RR.create_room,
                     {"fields": {**place, "low": "0", "high": "1"}, "files": []}, payload=ADMIN)
        # the entry form picks the room from the register, with its range
        std = R.list_standards(db=self.db, payload=TECH)
        self.assertEqual(std["ranges"], [{**place, "number": "0.11", "cell_code": "8011",
                                          "low": 2.0, "high": 4.0}])
        self.assertEqual(std["places"], [])
        # a reading at the room is judged by its range, the edges inside
        reading = lambda **o: {"fields": {**place, "date": "2026-12-04", "slot": "08:00",
                                          "sensor": "2", "actual": "4", **o}, "files": []}
        ok = R.create_measurement(reading(), db=self.db, payload=TECH)
        self.assertEqual((ok["state"], ok["standard"], ok["standard_low"], ok["standard_high"]),
                         ("ok", None, 2.0, 4.0))
        off = R.create_measurement(reading(slot="04:00", sensor="5.5"), db=self.db, payload=ADMIN)
        self.assertEqual(off["state"], "off")
        p = R.list_problems(status="active", page=1, db=self.db, payload=ADMIN)["problems"][0]
        self.assertEqual((p["kind"], p["snapshot"]["standard_low"]), ("warmer", 2.0))
        # the register shows the newest reading the viewer may see
        rows = {r["id"]: r for r in RR.list_rooms(db=self.db, payload=ADMIN)["rooms"]}
        self.assertEqual((rows[room["id"]]["last"]["slot"], rows[room["id"]]["last"]["state"]), ("08:00", "ok"))
        self.assertIsNone(RR.list_rooms(db=self.db, payload=OTHER)["rooms"][0]["last"])
        # a changed range never re-judges the past
        self.refused("stale", RR.update_room, room["id"],
                     {"fields": {**place, "low": "0", "high": "1", "version": "7"}, "files": []}, payload=ADMIN)
        moved = RR.update_room(room["id"], {"fields": {**place, "number": "0.11", "low": "0", "high": "1",
                                                       "version": "1"}, "files": []},
                               db=self.db, payload=ADMIN)
        self.assertEqual((moved["low"], moved["high"], moved["version"]), (0.0, 1.0, 2))
        kept = R.list_measurements(month="2026-12", page=1, db=self.db, payload=ADMIN)["rows"]
        self.assertEqual({(r["standard_low"], r["standard_high"]) for r in kept}, {(2.0, 4.0)})
        # the report names the range in force
        rep = R.report(month="2026-12", db=self.db, payload=ADMIN, **place)
        self.assertEqual((rep["standard"], rep["standard_low"], rep["standard_high"]), (None, 0.0, 1.0))
        # removed: its readings stay, the place has no standard again
        self.refused("manager_only", RR.delete_room, room["id"], payload=TECH)
        RR.delete_room(room["id"], db=self.db, payload=ADMIN)
        self.assertEqual(RR.list_rooms(db=self.db, payload=ADMIN)["rooms"], [])
        self.assertEqual(R.list_measurements(month="2026-12", page=1, db=self.db, payload=ADMIN)["total"], 2)
        late = R.create_measurement(reading(slot="00:00"), db=self.db, payload=ADMIN)
        self.assertEqual(late["state"], "none")

    def test_the_rooms_are_seeded_one_by_one_with_their_photos(self):
        """The operator sends the rooms one at a time (16 Dec 0.11, 18 Dec 0.12,
        0.10 …): each SEED room has its own flags, so one appended later is made
        even where the earlier ones were seeded — and a room the page removed
        is never put back. Written over SEED: a new room needs no new test."""
        from app.models import AppSetting, TechRoom
        from app.routers import tech_rooms as RR
        from app.services import tech_rooms as TR
        from app.upload_guard import validate_chat_attachment
        flags = [k for r in TR.SEED for k in (r["flag"], r["photo_flag"])]
        self.assertEqual(len(set(flags)), len(flags))       # no room shares a flag
        places = {tuple(r[k] for k in TR.PLACE_KEYS) for r in TR.SEED}
        self.assertEqual(len(places), len(TR.SEED))         # one room per place
        for r in TR.SEED:
            self.assertIn(r["department"], T.DEPARTMENTS)
            self.assertLess(r["low"], r["high"])
            path = TR.DATA_DIR / r["photo"]
            self.assertEqual(validate_chat_attachment(path.name, path.read_bytes())[0], "image/webp")

        def forget_flags():
            self.db.rollback()
            self.db.query(AppSetting).filter(AppSetting.key.in_(flags)).delete(synchronize_session=False)
            self.db.commit()
        self.addCleanup(forget_flags)

        def as_listed(r):
            return {k: r[k] for k in ("department", "block", "floor", "camera", "number", "cell_code")} | {
                "low": float(r["low"]), "high": float(r["high"])}

        def place(r):                                       # a door may carry no number
            return tuple(r[k] for k in TR.PLACE_KEYS)

        def listed():
            return {place(x): {k: x[k] for k in ("department", "block", "floor", "camera", "number",
                                                 "cell_code", "low", "high")} | {"files": len(x["files"])}
                    for x in RR.list_rooms(db=self.db, payload=TECH)["rooms"]}

        first, later = TR.SEED[0], TR.SEED[1:]
        # A server where 0.11 was seeded on the 16th and then removed on the page.
        self.db.add(AppSetting(key=first["flag"], value="1"))
        self.db.add(AppSetting(key=first["photo_flag"], value="1"))
        self.db.commit()
        with mock.patch("app.services.leader_appeal_chat.relay_file", return_value=None):
            done = TR.seed_pending(self.db)                   # Telegram refuses the photos
        self.assertEqual([d.split(" (")[0] for d in done],
                         [x for r in later for x in (f"room {TR.label(r)}: made",
                                                     f"photo {TR.label(r)}: not stored")])
        self.assertFalse(any(TR.flagged(self.db, r["photo_flag"]) for r in later))   # tried again
        with mock.patch("app.services.leader_appeal_chat.relay_file", return_value=("FILE2", 8)) as relay:
            self.assertEqual(TR.seed_pending(self.db), [f"photo {TR.label(r)}: stored" for r in later])
            self.assertEqual(TR.seed_pending(self.db), [])    # all flagged: nothing more
        self.assertEqual(relay.call_count, len(later))
        self.assertEqual(listed(), {place(r): as_listed(r) | {"files": 1} for r in later})  # 0.11 not back

        # A fresh server makes every room, each with its photo, once.
        forget_flags()
        self.db.query(TechRoom).delete()
        self.db.commit()
        with mock.patch("app.services.leader_appeal_chat.relay_file", return_value=("FILE1", 7)):
            self.assertEqual(TR.seed_pending(self.db),
                             [x for r in TR.SEED for x in (f"room {TR.label(r)}: made",
                                                           f"photo {TR.label(r)}: stored")])
        self.assertEqual(listed(), {place(r): as_listed(r) | {"files": 1} for r in TR.SEED})
        self.assertEqual(listed()[place(first)]["department"], "filling")
        self.assertEqual(len({TR.label(r) for r in TR.SEED}), len(TR.SEED))   # the log names each once
        by_no = {x["number"]: x for x in listed().values() if x["number"]}
        self.assertEqual((by_no["0.10"]["department"], by_no["0.10"]["cell_code"]), ("pizza", "7811"))
        self.assertEqual((by_no["1.14"]["cell_code"], by_no["1.15"]["cell_code"]), ("3411", "3411"))
        self.assertEqual((by_no["2.12"]["department"], by_no["2.12"]["low"], by_no["2.12"]["high"]),
                         ("layer_dough", 2.0, 4.0))
        shock = listed()[("shocker", "A", "1", "Шоковая камера")]
        self.assertEqual((shock["number"], shock["low"], shock["high"]), (None, -30.0, -25.0))

    def test_report_is_one_camera_month(self):
        R = self.R
        R.create_measurement(self.reading(ADMIN), db=self.db, payload=ADMIN)
        R.create_measurement(self.reading(ADMIN, slot="04:00"), db=self.db, payload=ADMIN)
        out = R.report(month="2026-12", department="dkk", block="A", floor="1", camera="12",
                       db=self.db, payload=ADMIN)
        self.assertEqual(len(out["days"]), 31)
        day4 = out["days"][3]["slots"]
        self.assertEqual([s and s["slot"] for s in day4[:3]], [None, "04:00", "08:00"])
        # Up to the control time it is now (4 Dec 08:00): 3 whole days + 3 slots.
        self.assertEqual(out["counts"], {"readings": 2, "off": 0, "expected": 21})
        past = R.report(month="2026-11", department="dkk", block="A", floor="1", camera="12",
                        db=self.db, payload=ADMIN)
        self.assertEqual(past["counts"]["expected"], 180)


if __name__ == "__main__":
    unittest.main()
