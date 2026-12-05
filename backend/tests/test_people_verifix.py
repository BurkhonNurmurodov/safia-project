"""«Xodim kartasi» — a person's days read from Verifix by employee id
(`services/people_verifix`). No Verifix anywhere: the month read is patched,
the fold is pure. `CardTest` — the card endpoint end to end — runs where
`SAFIA_TEST_PG` names a server.

    ./venv/bin/python -m unittest tests.test_people_verifix
"""
from __future__ import annotations

import unittest
from datetime import date, datetime, timedelta
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services import people_verifix as pv
from app.services import verifix
from app.services.verifix_attendance import DEFAULT_RULE

TODAY = date(2026, 12, 5)
YDAY = TODAY - timedelta(days=1)
NOW = datetime(2026, 12, 5, 10, 30)
P = {"hired": date(2026, 6, 1), "dismissed": None, "status": "A"}


def day(d: date, begin: str = "08:00", end: str = "17:00", came: str = "", left: str = "",
        kind: str = "W", facts: dict | None = None, next_day: bool = False) -> dict:
    """A report day as `_read_month` keeps it (Verifix's own clock spelling)."""
    def at(hm: str, on: date = d) -> str:
        return f"{on:%d.%m.%Y} {hm}:00" if hm else ""
    return {"schedule": "5/2 08:00-17:00", "d": {
        "date": f"{d:%d.%m.%Y}", "day_kind": kind, "begin_time": at(begin),
        "end_time": at(end, d + timedelta(days=1) if next_day else d),
        "input_time": at(came), "output_time": at(left), "plan_time": None,
        "facts": [{"time_kind_id": k, "fact_value": v} for k, v in (facts or {}).items()]}}


def month(*days_: tuple) -> dict:
    return {date(2026, 12, 1): {"hi": TODAY, "at": "2026-12-05T10:29:00",
                                "days": {d: one for d, one in days_}}}


def fold(got: dict, p: dict = P, now: datetime = NOW) -> dict:
    return pv.fold(got, p, TODAY, now, dict(DEFAULT_RULE), None)


class PlanTest(unittest.TestCase):
    def test_default_period_reads_the_previous_one_too(self):
        a = TODAY - timedelta(days=29)
        want, prev_ok = pv.plan(a, TODAY, None, TODAY)
        self.assertEqual(want, [date(2026, 12, 1), date(2026, 11, 1), date(2026, 10, 1)])
        self.assertTrue(prev_ok)

    def test_the_calendar_month_is_asked_and_a_future_one_is_not(self):
        a = TODAY - timedelta(days=6)
        want, _ = pv.plan(a, TODAY, date(2026, 8, 1), TODAY)
        self.assertIn(date(2026, 8, 1), want)
        want, _ = pv.plan(a, TODAY, date(2027, 1, 1), TODAY)
        self.assertNotIn(date(2027, 1, 1), want)

    def test_a_long_period_is_cut_and_says_the_previous_one_is_not_whole(self):
        a = TODAY - timedelta(days=400)
        want, prev_ok = pv.plan(a, TODAY, None, TODAY)
        self.assertEqual(len(want), pv.MAX_MONTHS)
        self.assertEqual(want[0], date(2026, 12, 1))          # the period shown comes first
        self.assertFalse(prev_ok)

    def test_a_past_period_still_asks_for_today(self):
        b = date(2026, 9, 30)
        want, _ = pv.plan(b - timedelta(days=6), b, None, TODAY)
        self.assertIn(date(2026, 12, 1), want)                # the hero's «today» line


class FoldTest(unittest.TestCase):
    def test_a_worked_day_counts_by_the_davomat_rule(self):
        d = date(2026, 12, 2)
        out = fold(month((d, day(d, came="07:58", left="17:04", facts={"23": 480}))))[d]
        self.assertEqual((out["came"], out["hours"], out["in"], out["out"]), (True, 8.0, "07:58", "17:04"))
        self.assertTrue(out["vfx"])
        self.assertFalse(out["closed"])
        self.assertNotIn("live", out)
        self.assertEqual((out["rows"], out["cells"], out["units"]), ([], [], []))

    def test_marks(self):
        absent, leave, off = date(2026, 12, 1), date(2026, 12, 2), date(2026, 12, 3)
        out = fold(month((absent, day(absent)),
                         (leave, day(leave, facts={"31": 480})),
                         (off, day(off, kind="R"))))
        self.assertEqual((out[absent]["mark"], out[absent]["came"], out[absent]["leave"]), ("X", False, False))
        self.assertEqual((out[leave]["mark"], out[leave]["leave"]), ("О", True))
        self.assertEqual((out[off]["mark"], out[off]["leave"], out[off]["came"]), ("—", False, False))

    def test_no_day_after_today_and_none_before_the_hiring_unless_clocked(self):
        before, worked, future = date(2026, 12, 1), date(2026, 12, 2), TODAY + timedelta(days=1)
        p = {"hired": date(2026, 12, 3), "dismissed": None, "status": "A"}
        out = fold(month((before, day(before)),
                         (worked, day(worked, came="08:00", left="17:00", facts={"23": 480})),
                         (future, day(future))), p)
        self.assertEqual(sorted(out), [worked])

    def test_no_day_after_a_dismissal(self):
        d = date(2026, 12, 3)
        p = {"hired": date(2026, 1, 1), "dismissed": date(2026, 12, 1), "status": "D"}
        self.assertEqual(fold(month((d, day(d))), p), {})

    def test_today_is_the_day_being_worked(self):
        out = fold(month((TODAY, day(TODAY, came="07:55"))))[TODAY]
        self.assertEqual((out["live"], out["status"], out["came"], out["in"], out["out"]),
                         (True, "inside", True, "07:55", None))
        self.assertGreater(out["hours"], 2)                    # so far
        self.assertEqual(out["read_at"], "2026-12-05T10:29:00")

    def test_today_before_the_shift_is_not_an_absence_mark(self):
        out = fold(month((TODAY, day(TODAY, begin="20:00", end="08:00", next_day=True))))[TODAY]
        self.assertEqual((out["status"], out["mark"], out["came"]), ("not_yet", None, False))

    def test_a_night_shift_begun_yesterday_is_still_running(self):
        got = month((YDAY, day(YDAY, begin="20:00", end="11:00", came="19:50", next_day=True)))
        out = fold(got)[YDAY]
        self.assertEqual((out.get("live"), out["status"]), (True, "inside"))

    def test_yesterdays_day_shift_nobody_checked_out_of_is_finished(self):
        out = fold(month((YDAY, day(YDAY, came="08:01"))))[YDAY]
        self.assertNotIn("live", out)
        self.assertEqual((out["came"], out["in"], out["out"], out["no_out"]), (False, "08:01", None, True))

    def test_a_night_with_no_check_out_yet_is_at_work_until_six(self):
        # «24 час»: the schedule's day ends at midnight, the person came at 19:21.
        got = month((YDAY, day(YDAY, begin="00:00", end="00:00", came="19:21", next_day=True)),
                    (TODAY, day(TODAY, begin="00:00", end="00:00", next_day=True)))
        night = fold(got, now=datetime(2026, 12, 5, 2, 0))
        self.assertEqual((night[YDAY].get("live"), night[YDAY]["came"], night[YDAY]["in"]), (True, True, "19:21"))
        hero = pv._hero_today(night, TODAY)
        self.assertEqual((hero["date"], hero["in"], hero["out"]), (YDAY.isoformat(), "19:21", None))
        # …and once the night is over it is a finished day with a missing check-out.
        morning = fold(got, now=datetime(2026, 12, 5, 6, 30))
        self.assertNotIn("live", morning[YDAY])
        self.assertEqual((morning[YDAY]["came"], morning[YDAY]["no_out"]), (False, True))
        self.assertEqual(pv._hero_today(morning, TODAY)["date"], TODAY.isoformat())

    def test_the_hero_names_the_shift_at_work(self):
        out = fold(month((YDAY, day(YDAY, begin="20:00", end="11:00", came="19:50", next_day=True)),
                         (TODAY, day(TODAY, begin="20:00", end="08:00", next_day=True))))
        hero = pv._hero_today(out, TODAY)
        self.assertEqual((hero["date"], hero["status"], hero["in"]), (YDAY.isoformat(), "inside", "19:50"))
        self.assertIsNone(pv._hero_today(fold(month((date(2026, 12, 1), day(date(2026, 12, 1))))), TODAY))

    def test_a_stored_day_always_wins(self):
        d = date(2026, 12, 2)
        vfx = fold(month((d, day(d, came="08:00", left="17:00", facts={"23": 480}))))
        stored = {d: {"date": d, "came": False, "closed": True}}
        self.assertIs(pv.merge(stored, vfx)[d], stored[d])
        self.assertEqual(stored, {d: {"date": d, "came": False, "closed": True}})   # untouched
        self.assertTrue(pv.merge({}, vfx)[d]["vfx"])


class CardRulesTest(unittest.TestCase):
    """The card's own sums and states over a Verifix day (`routers/people`)."""

    def test_a_verifix_day_is_counted_and_painted(self):
        from app.routers import people as card
        worked, absent = date(2026, 12, 2), date(2026, 12, 3)
        days = fold(month((worked, day(worked, came="08:00", left="17:00", facts={"23": 480})),
                          (absent, day(absent))))
        s = card._sum(days, [], date(2026, 12, 1), TODAY)
        self.assertEqual((s["listed"], s["came"], s["absent"], s["hours"], s["att"]), (2, 1, 1, 8.0, 50.0))
        self.assertEqual(card._day_state(days[worked], False), "came")
        self.assertEqual(card._day_state(days[absent], False), "absent")
        # An arrival with no departure is a missing check-out, not an absence
        # — but it is not counted as come: there are no hours yet.
        open_ = date(2026, 12, 1)
        one = fold(month((open_, day(open_, came="19:21"))))
        self.assertEqual(card._day_state(one[open_], False), "no_out")
        self.assertEqual(card._sum(one, [], open_, open_)["came"], 0)
        # …a STORED day's verdict is its brigadir's and stays as it was.
        stored = {**one[open_], "vfx": False, "closed": True}
        self.assertEqual(card._day_state(stored, False), "absent")
        f = {"days": days, "plan": {}, "unit_of_day": {}}
        out = card._day_out(f, worked, {})
        self.assertEqual((out["vfx"], out["closed"], out["live"], out["unit_id"]), (True, False, False, None))

    def test_a_verifix_day_is_no_feed_event(self):
        from app.routers import people as card
        # Today, scheduled from 08:00, nobody came by 10:30: an absence on the
        # calendar, and nothing in «Oxirgi voqealar» (no unit-day to open).
        days = fold(month((TODAY, day(TODAY))))
        self.assertEqual((days[TODAY]["status"], days[TODAY]["mark"]), ("absent", "X"))
        f = {"today": TODAY, "days": days, "unit_of_day": {}, "docs": [], "career": [], "concerns": []}
        self.assertEqual(card._feed(f, [], []), [])


class ReadTest(unittest.TestCase):
    CFG = {"login": "a@b", "password": "x", "filial_id": "1", "host": "app.verifix.com"}

    def setUp(self):
        pv._kept.clear()
        pv._failed.clear()
        pv._down[0], pv._down[1] = 0.0, ""
        self.calls: list = []
        patch = mock.patch.object(verifix, "config", lambda db, with_password=False: dict(self.CFG))
        patch.start()
        self.addCleanup(patch.stop)

    def _reader(self, fail: str | None = None):
        def read_month(cfg, eid, m, hi, deadline):
            self.calls.append((eid, m, hi))
            if fail:
                raise verifix.VerifixError(fail)
            return {"hi": hi, "days": {}, "at": "x"}
        return mock.patch.object(pv, "_read_month", read_month)

    def test_an_id_that_is_no_number_asks_nothing(self):
        with self._reader():
            self.assertEqual(pv.read(None, "", [date(2026, 12, 1)], TODAY), ({}, "no_id"))
            self.assertEqual(pv.read(None, "abc", [date(2026, 12, 1)], TODAY), ({}, "no_id"))
        self.assertEqual(self.calls, [])

    def test_a_month_is_read_once_and_only_through_today(self):
        want = [date(2026, 12, 1), date(2026, 11, 1)]
        with self._reader():
            got, code = pv.read(None, "2341", want, TODAY)
            again, _ = pv.read(None, "2341", want, TODAY)
        self.assertIsNone(code)
        self.assertEqual(sorted(got), sorted(want))
        self.assertEqual(sorted(again), sorted(want))
        self.assertEqual(sorted(self.calls), [("2341", date(2026, 11, 1), date(2026, 11, 30)),
                                              ("2341", date(2026, 12, 1), TODAY)])

    def test_a_kept_month_that_ends_before_today_is_read_again(self):
        with self._reader():
            pv.read(None, "2341", [date(2026, 12, 1)], YDAY)
            pv.read(None, "2341", [date(2026, 12, 1)], TODAY)
        self.assertEqual([c[2] for c in self.calls], [YDAY, TODAY])

    def test_a_failure_is_remembered_and_the_last_read_is_served(self):
        with self._reader():
            pv.read(None, "2341", [date(2026, 11, 1)], TODAY)
        key = ("2341", date(2026, 11, 1))
        pv._kept[key] = (pv._kept[key][0] - 2 * pv.COLD_S, pv._kept[key][1])     # gone stale
        with self._reader(fail="slow"):
            got, code = pv.read(None, "2341", [date(2026, 11, 1)], TODAY)
            self.assertEqual((sorted(got), code), ([date(2026, 11, 1)], "slow"))
            n = len(self.calls)
            got, code = pv.read(None, "2341", [date(2026, 11, 1)], TODAY)
            self.assertEqual((sorted(got), code, len(self.calls)), ([date(2026, 11, 1)], "slow", n))
            # …one person's slow read is not everybody's.
            pv.read(None, "77", [date(2026, 11, 1)], TODAY)
            self.assertEqual(len(self.calls), n + 1)

    def test_an_unreachable_verifix_is_not_asked_for_the_next_person(self):
        with self._reader(fail="timeout"):
            self.assertEqual(pv.read(None, "2341", [date(2026, 12, 1)], TODAY), ({}, "timeout"))
            n = len(self.calls)
            self.assertEqual(pv.read(None, "77", [date(2026, 12, 1)], TODAY), ({}, "timeout"))
            self.assertEqual(len(self.calls), n)

    def test_not_connected_reads_nothing(self):
        self.CFG = {**self.CFG, "password": None}
        self.addCleanup(lambda: setattr(type(self), "CFG", ReadTest.CFG))
        with self._reader():
            self.assertEqual(pv.read(None, "2341", [date(2026, 12, 1)], TODAY), ({}, "not_configured"))
        self.assertEqual(self.calls, [])

    def test_days_never_raises(self):
        with mock.patch.object(pv, "read", side_effect=RuntimeError("boom")):
            out = pv.days(None, "2341", P, TODAY - timedelta(days=29), TODAY, None, TODAY, NOW)
        self.assertEqual((out["days"], out["error"], out["prev_ok"]), ({}, "error", False))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class CardTest(unittest.TestCase):
    """`GET /api/people/{id}` for a technologist on no brigadir's list, and for
    a worker of a counted cell — who must never cause a Verifix read."""
    ADMIN = {"role": "admin", "role_id": None, "sub": "1"}

    @classmethod
    def setUpClass(cls):
        from app.models import Attendance, Cell, Manager, TurnoverPerson
        cls.pg = ScratchDB()
        db = cls.pg.Session()
        db.add(Manager(id=19, name="Brigadir Bir", shift=1))
        db.flush()
        db.add_all([
            Cell(verifix_code="4121", manager_id=19, in_load=True),
            Cell(verifix_code="5005", manager_id=19, in_load=False),      # off the загрузка
            Cell(verifix_code="6006", manager_id=None, in_load=True),     # nobody runs it
            TurnoverPerson(employee_id="2341", name="RAIMOV DILMUROD", status="W", hired=date(2026, 6, 1),
                           unit_id="7005", unit_name="Отдел технологов", code=None, job="Технолог"),
            TurnoverPerson(employee_id="900", name="KONDITER BIR", status="W", hired=date(2026, 1, 5),
                           unit_id="1", unit_name="4121", code="4121", job="Кондитер"),
            TurnoverPerson(employee_id="901", name="KONDITER IKKI", status="W", hired=date(2026, 1, 5),
                           unit_id="2", unit_name="5005", code="5005", job="Кондитер"),
            TurnoverPerson(employee_id="902", name="KONDITER UCH", status="W", hired=date(2026, 1, 5),
                           unit_id="3", unit_name="6006", code="6006", job="Кондитер"),
            # A day the technologist worked in a cell, months ago: stored, and it stays as it is.
            Attendance(manager_id=19, date=date(2026, 8, 25), worker_name="RAIMOV DILMUROD",
                       job_title="Кондитер", clock_in_out="08:00 - 17:00 (8.00)", hours_worked=8.0,
                       verifix_code="4121"),
        ])
        db.commit()
        db.close()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.routers import people as card
        from app.services import people, verifix_parity
        self.card = card
        self.db = self.pg.Session()
        pv._kept.clear()
        pv._failed.clear()
        pv._down[0], pv._down[1] = 0.0, ""
        card._KEPT._kept.clear()
        people._DIR.update(at=0.0, read=-1, data=None)
        people._ATT.update(max_id=0, by_key={})
        self.calls: list = []
        self.fail: str | None = None
        self.today = card._today()

        def read_month(cfg, eid, m, hi, deadline):
            self.calls.append((eid, m))
            if self.fail:
                raise verifix.VerifixError(self.fail)
            days_, d = {}, m
            while d <= hi:
                if d.weekday() < 5:
                    days_[d] = day(d, came="08:02", left="17:05", facts={"23": 480})
                else:
                    days_[d] = day(d, kind="R")
                d += timedelta(days=1)
            return {"hi": hi, "days": days_, "at": "2026-12-05T10:29:00"}

        for patch in (mock.patch.object(pv, "_read_month", read_month),
                      mock.patch.object(verifix, "config",
                                        lambda db, with_password=False: dict(ReadTest.CFG)),
                      mock.patch.object(verifix_parity, "last_parity", lambda db: None),
                      mock.patch.object(card, "_has_photo", lambda db, eid: False)):
            patch.start()
            self.addCleanup(patch.stop)

    def tearDown(self):
        self.db.close()

    def _card(self, eid, **kw):
        kw = {"date_from": None, "date_to": None, "month": None, "tab": "attendance", **kw}
        return self.card.card(eid, db=self.db, payload=dict(self.ADMIN), **kw)

    def test_a_person_on_no_list_gets_verifix_days(self):
        out = self._card("2341")
        self.assertEqual(out["hero"]["verifix_days"], {"error": None})
        rows = out["attendance"]["rows"]
        self.assertEqual(len(rows), 30)                         # every day of the period
        past = [r for r in rows if r["date"] < self.today.isoformat()]
        self.assertTrue(all(r["vfx"] and not r["closed"] and r["unit_id"] is None for r in past))
        worked = [r for r in past if r["state"] == "came"]
        self.assertTrue(worked and all((r["in"], r["out"], r["hours"]) == ("08:02", "17:05", 8.0)
                                       for r in worked))
        self.assertEqual({r["state"] for r in past}, {"came", "off"})
        cur = out["tiles"]["cur"]
        self.assertEqual(cur["listed"], 30)
        self.assertEqual(cur["came"], len(worked) + (1 if self.today.weekday() < 5 else 0))
        self.assertGreater(out["tiles"]["prev"]["listed"], 0)   # the previous period was read too
        self.assertFalse(any(x.get("p") for x in out["tiles"]["days"]))
        self.assertEqual(out["hero"]["schedule"], "5/2 08:00-17:00")
        self.assertEqual(out["hero"]["today"]["date"], self.today.isoformat())
        # …and nobody is asked about anybody else.
        self.assertEqual({eid for eid, _m in self.calls}, {"2341"})

    def test_a_stored_day_stays_as_it_is(self):
        out = self._card("2341", date_from=date(2026, 8, 24), date_to=date(2026, 8, 26), month="2026-08")
        by = {r["date"]: r for r in out["attendance"]["rows"]}
        self.assertEqual((by["2026-08-25"]["vfx"], by["2026-08-25"]["cells"], by["2026-08-25"]["in"]),
                         (False, ["4121"], "08:00"))
        self.assertTrue(by["2026-08-24"]["vfx"] and by["2026-08-26"]["vfx"])

    def test_a_worker_of_a_counted_cell_is_never_read(self):
        out = self._card("900")
        self.assertIsNone(out["hero"]["verifix_days"])
        self.assertEqual(out["attendance"]["rows"], [])
        self.assertEqual(self.calls, [])

    def test_a_cell_off_the_load_or_run_by_nobody_is_read(self):
        for eid in ("901", "902"):
            out = self._card(eid)
            self.assertEqual(out["hero"]["verifix_days"], {"error": None}, eid)
            self.assertTrue(out["attendance"]["rows"], eid)

    def test_a_dead_verifix_never_breaks_the_card(self):
        self.fail = "timeout"
        out = self._card("2341")
        self.assertEqual(out["hero"]["verifix_days"], {"error": "timeout"})
        self.assertEqual(out["attendance"]["rows"], [])
        n = len(self.calls)
        self.assertEqual(self._card("901")["hero"]["verifix_days"], {"error": "timeout"})
        self.assertEqual(len(self.calls), n)                    # not asked again within the backoff

    def test_the_overview_tab_reads_no_calendar_month(self):
        self._card("2341", tab="overview", date_from=self.today - timedelta(days=6), date_to=self.today)
        asked = {m for _e, m in self.calls}
        self.assertLessEqual(asked, set(pv.plan(self.today - timedelta(days=6), self.today, None, self.today)[0]))


if __name__ == "__main__":
    unittest.main()
