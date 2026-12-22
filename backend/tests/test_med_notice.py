"""«Tibbiy ko'rik» shift-start notices (docs/med-check.md): which group a
worker stands in, and the message drawn from it — pure, no database."""
import unittest
from datetime import date

from app.services import med_check as M
from app.services import med_notice as N
from app.services import med_notice_rich as R

NOW = date(2026, 12, 22)


def _row(eid, name, cell, next_d, visit=None):
    return {"id": eid, "name": name, "cell": cell, **M.judge(NOW, next_d, visit)}


CELLS = {1: {"id": 1, "code": "7331", "unit": 10, "leader": "Ruziyeva Iqbol"},
         2: {"id": 2, "code": "7416", "unit": 10, "leader": "Karimova Jamila"}}

ROWS = [
    _row("1", "Toshmatova Dilnoza", 1, date(2026, 12, 20)),            # expired 19 Dec
    _row("2", "Aliyev Sardor", 1, date(2026, 12, 9)),                   # expired 8 Dec
    _row("3", "Xolmatova Malika", 1, date(2027, 1, 4)),                 # late, valid to 3 Jan
    _row("4", "Nazarova Gulnora", 2, date(2027, 1, 8)),                 # soon
    _row("5", "Bek Bekzod", 2, None),                                   # no date
    _row("6", "Ok Person", 2, date(2027, 5, 1)),                        # fine
    _row("7", "Waiting Expired", 2, date(2026, 12, 21), visit=date(2026, 12, 18)),
    _row("8", "Waiting Valid", 2, date(2027, 1, 2), visit=date(2026, 12, 20)),
    _row("9", "Nodate Visited", 2, None, visit=date(2026, 12, 20)),
]


def _payload(kind="leader", cells=(1, 2)):
    p = {"date": NOW.isoformat(), "warn_days": M.WARN_DAYS, "kind": kind,
         "who": "Rahimova Nodira", "shift": 1,
         "cells": [{"id": c, "code": CELLS[c]["code"]} for c in cells]}
    N._fill(p, [r for r in ROWS if r["cell"] in cells], CELLS)
    per = p.pop("_per_cell")
    if kind == "unit":
        p["cells"] = [{"id": c, "code": CELLS[c]["code"], "leader": CELLS[c]["leader"], **per[c]}
                      for c in cells if c in per]
    return p


class Groups(unittest.TestCase):
    def test_each_worker_lands_in_one_group(self):
        p = _payload()
        self.assertEqual([r["name"] for r in p["red"]],
                         ["Aliyev Sardor", "Toshmatova Dilnoza", "Waiting Expired"])
        self.assertEqual([r["name"] for r in p["late"]], ["Xolmatova Malika"])
        self.assertEqual([r["name"] for r in p["soon"]], ["Nazarova Gulnora"])
        # No date — with or without a clinic mark — is counted, never listed.
        self.assertEqual(p["nodate"], 2)
        # Waiting: the expired one (listed ⏳ under red) and the valid one.
        self.assertEqual(p["waiting"], 2)

    def test_days(self):
        p = _payload()
        self.assertEqual(p["red"][0]["ago"], 14)      # 8 Dec → 22 Dec
        self.assertEqual(p["red"][1]["ago"], 3)       # 19 Dec
        self.assertEqual(p["late"][0]["left"], 12)    # valid to 3 Jan
        self.assertTrue(p["red"][2]["waiting"])

    def test_per_cell_tally(self):
        p = _payload("unit")
        by = {c["code"]: (c["red"], c["late"], c["soon"]) for c in p["cells"]}
        self.assertEqual(by, {"7331": (2, 1, 0), "7416": (1, 0, 1)})


class Message(unittest.TestCase):
    def test_every_language_renders(self):
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            for kind in ("leader", "unit"):
                p = _payload(kind)
                body = R.leader_body(p, lang) if kind == "leader" else R.unit_body(p, lang)
                self.assertTrue(body.startswith("<h3>🔴 "), (lang, kind))
                self.assertIn("<table bordered striped>", body)
                self.assertTrue(R.classic(p, lang))

    def test_short_names_and_waiting_mark(self):
        body = R.leader_body(_payload(), "uz")
        self.assertIn("A. Sardor", body)
        self.assertIn("⏳ W. Expired", body)
        self.assertNotIn("Ok Person", body)

    def test_brigadir_names_only_today(self):
        body = R.unit_body(_payload("unit"), "uz")
        self.assertNotIn("G. Nazarova", body)
        self.assertNotIn("N. Gulnora", body)
        self.assertIn("🟡 1 xodim 5 kun ichida", body)

    def test_heading_icon_is_the_worst(self):
        p = _payload(cells=(2,))
        p["red"] = []
        p["count"]["red"] = 0
        self.assertTrue(R.leader_body(p, "uz").startswith("<h3>🟡 "))

    def test_long_group_is_capped(self):
        p = _payload()
        p["red"] = [dict(p["red"][0], name=f"Worker{i} X") for i in range(R.CAP + 4)]
        p["count"]["red"] = len(p["red"])
        body = R.leader_body(p, "uz")
        self.assertIn("+ yana 4 xodim", body)
        self.assertEqual(body.count("Worker"), R.CAP)

    def test_text_is_escaped(self):
        p = _payload()
        p["red"][0]["name"] = "A <b>B"
        self.assertNotIn("<b>B", R.leader_body(p, "uz").replace("<b>B.", ""))


if __name__ == "__main__":
    unittest.main()


# ── the schedule (2026-12-21): when a list is due, and sent once ──────────────

from datetime import datetime, timedelta  # noqa: E402
from unittest import mock  # noqa: E402

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB


def _at(hh, mm, day=22):
    return datetime(2026, 12, day, hh, mm, tzinfo=N.TASHKENT)


class DueRule(unittest.TestCase):
    def test_due_from_the_start_for_the_grace(self):
        self.assertEqual(N.due_day(_at(8, 0), 8 * 60), date(2026, 12, 22))
        self.assertEqual(N.due_day(_at(8, 55), 8 * 60), date(2026, 12, 22))
        self.assertIsNone(N.due_day(_at(9, 0), 8 * 60))       # an hour late: not sent
        self.assertIsNone(N.due_day(_at(7, 55), 8 * 60))      # not yet

    def test_a_start_late_in_the_evening_wraps_midnight(self):
        # A 23:30 start, read at 00:10, is the day the shift STARTED.
        self.assertEqual(N.due_day(_at(0, 10, day=23), 23 * 60 + 30), date(2026, 12, 22))
        self.assertEqual(N.due_day(_at(20, 0), 20 * 60), date(2026, 12, 22))

    def test_clock_strings(self):
        self.assertEqual(N._to_min("08:00"), 480)
        self.assertEqual(N._to_min("20:30"), 1230)
        self.assertIsNone(N._to_min(None))
        self.assertIsNone(N._to_min("x"))


class Bell(unittest.TestCase):
    def test_category_and_link(self):
        from app.services import notification_center as nc
        self.assertEqual(nc.category_of("med_check_leader"), "medical")
        self.assertEqual(nc.category_of("med_check_unit"), "medical")
        self.assertEqual(nc.link_for("med_check", "today"), "/med-check/today")

    def test_bell_drops_empty_groups(self):
        from app.routers import staff
        p = _payload()
        p["late"], p["count"]["late"] = [], 0
        params = N.params_of(p)
        self.assertIsNone(params["late"])
        self.assertEqual(params["cells"], "7331 · 7416")
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            title, body = staff._mk_notif("med_check_unit", params, lang)
            self.assertIn("4", title)                         # 3 red + 1 soon
            self.assertEqual(len(body.split("\n")), 4)       # no «late» row
            self.assertNotIn("None", body)
            self.assertIn("7331", body)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Sweep(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from sqlalchemy import text
        db = self.pg.Session()
        db.execute(text("TRUNCATE med_notice_sends RESTART IDENTITY"))
        db.commit()
        db.close()
        self.sent = []
        self.ready = True
        leader, unit = _payload("leader"), _payload("unit")
        for target, value in (
            ("app.database.SessionLocal", self.pg.Session),
            # leader 5 starts at 08:00, leader 6 (nobody due) at 08:00,
            # unit 10 at 07:50 — its earliest cell.
            ("app.services.med_notice.starts", lambda db: ({5: 480, 6: 480}, {10: 470})),
            ("app.services.med_notice.payloads",
             lambda db: ({5: leader}, {10: unit}) if self.ready else (None, None)),
            ("app.services.med_notice.notify",
             lambda db, kind, tid, p: self.sent.append((kind, tid)) or set()),
        ):
            p = mock.patch(target, value)
            p.start()
            self.addCleanup(p.stop)

    def _ledger(self):
        from app.models import MedNoticeSend
        with self.pg.Session() as db:
            return sorted((r.kind, r.target_id, r.day.isoformat(), r.listed)
                          for r in db.query(MedNoticeSend).all())

    def test_each_target_once_at_its_own_start(self):
        self.assertEqual(N.sweep(_at(7, 45))["due"], 0)
        self.assertEqual(N.sweep(_at(7, 50))["sent"], 1)         # the unit first
        res = N.sweep(_at(8, 0))
        self.assertEqual((res["sent"], res["quiet"]), (1, 1))    # leader 5; 6 has nobody
        self.assertEqual(self.sent, [("unit", 10), ("leader", 5)])
        self.assertEqual(N.sweep(_at(8, 5))["due"], 0)          # nothing twice
        self.assertEqual(self.sent, [("unit", 10), ("leader", 5)])
        self.assertEqual(self._ledger(), [("leader", 5, "2026-12-22", 5),
                                          ("leader", 6, "2026-12-22", 0),
                                          ("unit", 10, "2026-12-22", 5)])
        # The next day starts afresh.
        N.sweep(_at(8, 0, day=23))
        self.assertEqual(len(self.sent), 4)

    def test_no_verifix_read_yet_waits_for_the_next_pass(self):
        self.ready = False
        self.assertEqual(N.sweep(_at(8, 0))["sent"], 0)
        self.assertEqual(self._ledger(), [])
        self.ready = True
        self.assertEqual(N.sweep(_at(8, 5))["sent"], 2)

    def test_a_failed_send_is_not_retried_but_the_rest_go(self):
        def boom(db, kind, tid, p):
            if kind == "unit":
                raise RuntimeError("telegram down")
            self.sent.append((kind, tid))
        with mock.patch("app.services.med_notice.notify", boom):
            res = N.sweep(_at(8, 0))
        self.assertEqual(res["sent"], 1)
        self.assertEqual(self.sent, [("leader", 5)])


# ── the guest's message, every day at 09:00 (2026-12-22) ──────────────────────

LANGS = ("uz", "uz_cyrl", "ru", "en")


def _guest(**kw):
    """A payload as `guest_payload` builds it."""
    p = {"kind": "guest", "date": NOW.isoformat(), "warn_days": M.WARN_DAYS, "result_days": M.RESULT_DAYS,
         "floor": [{"name": "Aliyev Sardor", "cell": "7331", "exp": "2026-12-08", "go": None,
                    "ago": 14, "left": 0, "waiting": False}],
         "away": 2, "count": {"red": 3, "late": 1, "soon": 1},
         "units": [{"name": "Rahimova Nodira", "shift": 1, "red": 3, "late": 1, "soon": 0},
                   {"name": None, "shift": None, "red": 0, "late": 0, "soon": 1}],
         "waiting": 2, "overdue": 0, "nodate": 2, "nodate_in": 1,
         "yday": {"red": 4, "worked": 2}, "went": 1}
    p.update(kw)
    return p


class GuestMessage(unittest.TestCase):
    def test_every_language_renders_rich_and_plain(self):
        for lang in LANGS:
            for p in (_guest(), _guest(floor=[]), _guest(floor=None), _guest(yday=None, went=0)):
                rich, plain = R.body(p, lang), R.classic(p, lang)
                self.assertNotIn("{", rich + plain, lang)
                self.assertNotIn("None", rich + plain, lang)
                self.assertNotIn("<table", plain)

    def test_the_heading_says_who_is_at_work(self):
        self.assertTrue(R.body(_guest()).startswith("<h3>🔴 Tibbiy ko'rik — 1 xodim ishda"))
        calm = R.body(_guest(floor=[]))
        self.assertTrue(calm.startswith("<h3>🟢 "))
        self.assertIn("2 xodim hozir ishda emas", calm)

    def test_an_unread_morning_is_never_called_calm(self):
        for lang in LANGS:
            body = R.body(_guest(floor=None), lang)
            self.assertTrue(body.startswith("<h3>🔴 "), lang)
            self.assertIn("⚠️", body)
        # …unless nobody's check has ended at all: then there is nothing to ask.
        self.assertTrue(R.body(_guest(floor=None, count={"red": 0, "late": 1, "soon": 1})).startswith("<h3>🟢 "))

    def test_yesterday_drops_where_no_day_was_kept(self):
        self.assertIn("kecha 4", R.body(_guest()))
        body = R.body(_guest(yday=None))
        self.assertNotIn("kecha 4", body)
        self.assertNotIn("🌙", body)

    def test_units_fold_past_the_cap_and_still_add_up(self):
        def units(n):
            return [{"name": f"Unit{i} Boss{i}", "shift": 1, "red": 1, "late": 2, "soon": 0} for i in range(n)]
        nine = R.body(_guest(units=units(R.UNITS_CAP + 1)))
        self.assertNotIn("brigada", nine)                     # one over: named, never folded
        body = R.body(_guest(units=units(R.UNITS_CAP + 4), count={"red": 12, "late": 24, "soon": 0}))
        self.assertIn("+ yana 4 brigada</td><td align=\"right\">4</td><td align=\"right\">8</td>", body)
        self.assertIn("<b>12</b>", body)

    def test_one_brigadir_on_both_shifts_is_told_apart(self):
        twin = [{"name": "Artikova Masuda", "shift": s, "red": 1, "late": 0, "soon": 0} for s in (1, 2)]
        body = R.body(_guest(units=twin))
        self.assertIn("A. Masuda · 1-smena", body)
        self.assertIn("A. Masuda · 2-smena", body)

    def test_long_floor_is_capped_and_escaped(self):
        one = _guest()["floor"][0]
        body = R.body(_guest(floor=[dict(one, name=f"Worker{i} <X>") for i in range(R.CAP + 3)]))
        self.assertIn("+ yana 3 xodim", body)
        self.assertNotIn("<X>", body)

    def test_the_bell(self):
        from app.routers import staff
        from app.services import notification_center as nc
        self.assertEqual(nc.category_of("med_check_guest"), "medical")
        for lang in LANGS:
            _, body = staff._mk_notif("med_check_guest", N.params_of(_guest()), lang)
            self.assertEqual(len(body.split("\n")), 5, lang)
            _, calm = staff._mk_notif("med_check_guest", N.params_of(_guest(floor=[])), lang)
            self.assertIn(": 0", calm)                        # a calm day says 0 …
            _, blind = staff._mk_notif("med_check_guest", N.params_of(_guest(floor=None)), lang)
            self.assertEqual(len(blind.split("\n")), 4)       # … an unread one says nothing


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class GuestDay(unittest.TestCase):
    """The payload read off a real database, and the once-a-day send."""
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from sqlalchemy import text
        from app.models import MedDay, MedVisit, ProfilePermission, RoleProfile
        self.db = self.pg.Session()
        self.addCleanup(self.db.close)
        self.db.execute(text("TRUNCATE med_notice_sends, med_days, med_visits, profile_permissions, "
                             "role_profiles RESTART IDENTITY CASCADE"))
        people = [("guest", "Whole Plant"), ("guest", "No Page"), ("guest", "Own Sight"),
                  ("guest", "Blocked"), ("guest", "Left"), ("top-manager", "Not A Guest")]
        for i, (role, name) in enumerate(people, 1):
            self.db.add(RoleProfile(id=i, role=role, name=name,
                                    ended_on=date(2026, 12, 1) if name == "Left" else None))
        cap = "page.view.med-check"
        for key, scope, mode in (("guest:1", "all", "grant"), ("guest:3", "own", "grant"),
                                 ("guest:4", "all", "deny"), ("guest:5", "all", "grant"),
                                 ("top-manager:6", "all", "grant")):
            self.db.add(ProfilePermission(profile_key=key, capability=cap, scope=scope, mode=mode))
        yday = NOW - timedelta(days=1)
        self.db.add_all([
            MedDay(day=yday, cell_id=1, workers=9, dated=8, valid=5, came=6, came_expired=2, came_nodate=1),
            MedDay(day=yday, cell_id=2, workers=4, dated=4, valid=3, came=3, came_expired=1, came_nodate=0),
            MedDay(day=NOW, cell_id=1, workers=9, dated=9, valid=0, came=9, came_expired=9, came_nodate=0),
            MedVisit(employee_id="7", visit_date=date(2026, 12, 18)),
            MedVisit(employee_id="8", visit_date=yday), MedVisit(employee_id="9", visit_date=yday)])
        self.db.commit()
        rows = [dict(r) for r in ROWS]
        rows[1]["plan"] = {"date": NOW.isoformat(), "source": "floor"}      # sent to the clinic today
        rows.append(_row("10", "Late Result", 3, date(2026, 12, 15), visit=date(2026, 12, 1)))
        cells = {**CELLS, 3: {"id": 3, "code": "9422", "unit": None}}
        self.board = {"today": NOW.isoformat(), "ready": True, "rows": rows, "cells": cells,
                      "units": {10: {"id": 10, "name": "Rahimova Nodira", "shift": 1}},
                      "result_days": M.RESULT_DAYS, "warn_days": M.WARN_DAYS}
        here = {"in": "08:00", "here": True, "came": True}
        self.pres = {"1": here, "2": here, "3": here, "5": here, "10": {**here, "here": False}}
        self.live, self.sent = True, []
        for target, value in (
            ("app.database.SessionLocal", self.pg.Session),
            ("app.services.med_check.board", lambda *a, **k: self.board),
            ("app.services.med_plan.presence", lambda db: (self.pres, None)),
            ("app.services.med_notice._live_known", lambda db, now: self.live),
            ("app.services.med_notice.notify", lambda db, kind, tid, p: self.sent.append((kind, tid, p))),
            ("app.services.med_notice.GUEST_FROM", NOW),
        ):
            p = mock.patch(target, value)
            p.start()
            self.addCleanup(p.stop)

    def test_who_hears_is_who_reads_the_whole_plant(self):
        self.assertEqual([g.name for g in N.guests(self.db)], ["Whole Plant"])

    def test_the_payload(self):
        p = N.guest_payload(self.db, _at(9, 0))
        # 1 is at work; 2 is on today's clinic trip; 7 and 10 are not inside.
        self.assertEqual([r["name"] for r in p["floor"]], ["Toshmatova Dilnoza"])
        self.assertEqual(p["away"], 2)
        self.assertEqual(p["count"], {"red": 4, "late": 1, "soon": 1})
        self.assertEqual([(u["name"], u["red"], u["late"], u["soon"]) for u in p["units"]],
                         [("Rahimova Nodira", 3, 1, 1), (None, 1, 0, 0)])
        self.assertEqual((p["waiting"], p["overdue"]), (3, 1))        # 7, 8 and the late 10
        self.assertEqual((p["nodate"], p["nodate_in"]), (2, 1))
        self.assertEqual((p["yday"], p["went"]), ({"red": 4, "worked": 3}, 2))
        # The table's rows add up to its total, the cell with no brigadir included.
        for k, v in p["count"].items():
            self.assertEqual(sum(u[k] for u in p["units"]), v)

    def test_unread_attendance_names_nobody(self):
        self.live = False
        p = N.guest_payload(self.db, _at(9, 0))
        self.assertIsNone(p["floor"])
        self.assertEqual(p["nodate_in"], 0)

    def test_once_a_day_at_nine(self):
        self.assertEqual(N.guest_sweep(_at(8, 55))["sent"], 0)
        self.assertEqual(N.guest_sweep(_at(9, 0))["sent"], 1)
        self.assertEqual(N.guest_sweep(_at(9, 5)), {"due": 0, "sent": 0})
        self.assertEqual(N.guest_sweep(_at(10, 0, day=23))["sent"], 0)      # an hour late: not sent
        self.assertEqual(N.guest_sweep(_at(9, 0, day=24))["sent"], 1)
        self.assertEqual([(k, t) for k, t, _ in self.sent], [("guest", 1), ("guest", 1)])

    def test_an_unread_morning_waits_then_goes(self):
        self.live = False
        self.assertEqual(N.guest_sweep(_at(9, 0))["sent"], 0)
        self.assertEqual(N.guest_sweep(_at(9, 25))["sent"], 0)
        self.assertEqual(N.guest_sweep(_at(9, 30))["sent"], 1)
        self.assertIsNone(self.sent[0][2]["floor"])

    def test_switched_off_sends_nothing(self):
        with mock.patch("app.services.med_notice.GUEST_FROM", None):
            self.assertEqual(N.guest_sweep(_at(9, 0)), {"due": 0, "sent": 0})
        with mock.patch("app.services.med_notice.GUEST_FROM", NOW + timedelta(days=1)):
            self.assertEqual(N.guest_sweep(_at(9, 0)), {"due": 0, "sent": 0})
        self.assertEqual(self.sent, [])


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class LiveKnown(unittest.TestCase):
    def test_only_a_fresh_read_of_today_counts(self):
        from app.models import LiveVerifixRead
        pg = ScratchDB()
        self.addCleanup(pg.drop)
        with pg.Session() as db:
            now = _at(9, 0)
            self.assertFalse(N._live_known(db, now))
            db.add(LiveVerifixRead(key="day:2026-12-21", data={"emps": {}}, read_at=now))
            db.commit()
            self.assertFalse(N._live_known(db, now))          # yesterday's read says nothing of today
            db.add(LiveVerifixRead(key="day:2026-12-22", data={"emps": {}}, read_at=now - timedelta(minutes=2)))
            db.commit()
            self.assertTrue(N._live_known(db, now))
            self.assertFalse(N._live_known(db, now + timedelta(minutes=70)))
