"""The 24 Dec one-shot that re-judges the camera proofs a stale page clock
stamped at the day's first second (`startup.camera_clock_rejudge_dec24`,
`services/proof_clock_fix`): the photo's judged time becomes its arrival, the
platform's own date rule answers again, nothing a person ruled on and no proof
that passed is touched, an open objection on a cleared verdict is settled, and
it runs once.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_proof_clock_rejudge
"""
from __future__ import annotations

import json
import pathlib
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest import mock

try:
    from tests.pg_scratch import SERVER
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER

TASHKENT = timezone(timedelta(hours=5))
ROOT = pathlib.Path(__file__).resolve().parents[1]


def at(text: str) -> datetime:
    """«2026-12-19 17:00:00» on the plant's clock, as the database keeps it."""
    return datetime.strptime(text, "%Y-%m-%d %H:%M:%S").replace(tzinfo=TASHKENT).astimezone(timezone.utc)


class FloorStamped(unittest.TestCase):
    """Which rows the repair is about — no database."""

    def _photo(self, stamped, arrived, skew):
        return SimpleNamespace(captured_at=at(stamped), received_at=at(arrived), skew_s=skew)

    def test_a_floor_stamp_is_the_day_start_with_a_page_clock_further_behind(self):
        from app.services.proof_clock_fix import floor_stamped
        self.assertTrue(floor_stamped(
            self._photo("2026-12-19 17:00:00", "2026-12-20 03:38:33", 84532), "2026-12-19"))
        self.assertTrue(floor_stamped(
            self._photo("2026-12-18 00:00:00", "2026-12-18 08:16:44", 86475), "2026-12-18"))
        self.assertTrue(floor_stamped(
            self._photo("2026-11-30 12:00:00", "2026-11-30 23:20:10", 83500), "2026-11-30"))

    def test_an_honest_shot_at_that_second_is_not_one(self):
        from app.services.proof_clock_fix import floor_stamped
        # Shot at 17:00:00 sharp, arrived two seconds later, phone agreeing.
        self.assertFalse(floor_stamped(
            self._photo("2026-12-19 17:00:00", "2026-12-19 17:00:02", 0), "2026-12-19"))
        # An offline shot delivered an hour later: a gap, but the phone agreed.
        self.assertFalse(floor_stamped(
            self._photo("2026-12-19 17:00:00", "2026-12-19 18:00:00", 3), "2026-12-19"))

    def test_any_other_second_or_day_is_not_one(self):
        from app.services.proof_clock_fix import floor_stamped
        self.assertFalse(floor_stamped(
            self._photo("2026-12-19 17:11:43", "2026-12-19 17:16:26", 160), "2026-12-19"))
        self.assertFalse(floor_stamped(
            self._photo("2026-12-19 17:00:00", "2026-12-20 03:38:33", 84532), "2026-12-20"))
        self.assertFalse(floor_stamped(
            self._photo("2026-12-19 17:00:00", "2026-12-20 03:38:33", None), "2026-12-19"))

    def test_a_corrected_row_is_no_longer_one(self):
        from app.services.proof_clock_fix import floor_stamped
        # After the repair the stored time IS the arrival — what makes a second run a no-op.
        self.assertFalse(floor_stamped(
            self._photo("2026-12-20 03:38:33", "2026-12-20 03:38:33", 84532), "2026-12-19"))

    def test_the_note_names_both_times_and_what_became_of_the_refusal(self):
        from app.services import proof_clock_fix as fix
        was, now = at("2026-12-19 17:00:00").isoformat(), at("2026-12-20 03:38:33").isoformat()
        for state in (fix.CLEARED, fix.DATE_CLEARED, fix.STANDS):
            text = fix.note_for(state, was, now)
            self.assertIn("19.12 17:00", text)
            self.assertIn("20.12 03:38", text)
        self.assertIn("bekor qilindi", fix.note_for(fix.CLEARED, was, now))
        self.assertIn("o'z kuchida", fix.note_for(fix.STANDS, was, now))


class Wired(unittest.TestCase):
    """The step is registered in both boot paths, and the re-derive it leans on
    keeps the two switches it is called with."""

    def test_both_boot_paths_run_it(self):
        self.assertIn("later(camera_clock_rejudge_dec24)", (ROOT / "app" / "main.py").read_text())
        self.assertIn("camera_clock_rejudge_dec24()", (ROOT / "passenger_wsgi.py").read_text())

    def test_the_date_pass_can_be_narrowed_and_left_uncommitted(self):
        import inspect
        from app.services import leader_ai
        sig = inspect.signature(leader_ai.sync_date_flags)
        self.assertIn("review_ids", sig.parameters)
        self.assertIs(sig.parameters["commit"].default, True)

    def test_the_real_list_is_the_thirty_six(self):
        from app import startup
        # Every photo the read found stamped at its day's first second; the
        # rule, not this list, decides which of them it moves.
        self.assertEqual(len(startup.CAMERA_CLOCK_PHOTOS), 36)
        self.assertEqual(len(set(startup.CAMERA_CLOCK_PHOTOS)), 36)

    def test_it_never_writes_a_ruling(self):
        src = (ROOT / "app" / "services" / "proof_clock_fix.py").read_text()
        body = src.split('"""', 2)[2]                      # the code, not its docstring
        self.assertNotIn("resolution =", body)
        self.assertNotIn(".stamp =", body)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Rejudge(unittest.TestCase):
    BY = "Tizim · sinov"

    def setUp(self):
        from tests.pg_scratch import ScratchDB
        from app.models import LeaderTaskDef, RoleProfile
        from app.services import leader_rule_eras
        leader_rule_eras._forget()
        self.sdb = ScratchDB()
        db = self.sdb.Session()
        for i in range(1, 13):
            db.add(RoleProfile(id=i, role="leader", name=f"Lider {i}"))
        # Task 7: a night round, 03:00–05:00. Task 5: the shift's own hours.
        for tid, lo, hi in ((7, "03:00", "05:00"), (5, None, None)):
            db.add(LeaderTaskDef(id=tid, name_uz=f"V{tid}", name_uz_cyrl=f"V{tid}",
                                 name_ru=f"V{tid}", name_en=f"V{tid}", win_from=lo, win_to=hi))
        db.commit()
        db.close()
        self.dms = []
        self.patches = [
            mock.patch("app.startup.SessionLocal", self.sdb.Session),
            mock.patch("app.startup._dm_report", lambda *a, **k: self.dms.append((a, k))),
            mock.patch("app.services.action_log.record_system", lambda *a, **k: None),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.sdb.drop()

    # ── building one proof ──────────────────────────────────────────────

    def put(self, pid, leader, day, task, stamped, arrived, *, flags=("date_mismatch",),
            skew=86400, shift=2, resolution=None, reviewed=True, extra=None):
        """One camera proof: day, entry, its floor-stamped photo and the verdict
        written from it. `extra` = (stamped, arrived) of an honest second photo."""
        from app.models import LeaderAiReview, LeaderTaskDay, LeaderTaskEntry, LeaderTaskPhoto
        from app.services import leader_ai, leader_proof
        db = self.sdb.Session()
        day_id, entry_id = pid + 1_000_000, pid + 2_000_000
        db.add(LeaderTaskDay(id=day_id, leader_id=leader, manager_id=9, date=day))
        db.add(LeaderTaskEntry(id=entry_id, day_id=day_id, task_id=task, done=True))
        shots = [(pid, 0, stamped, arrived, skew)]
        if extra:
            shots.append((pid + 500_000, 1, extra[0], extra[1], 0))
        for i, slot, s, a, k in shots:
            db.add(LeaderTaskPhoto(id=i, day_id=day_id, leader_id=leader, task_id=task, slot=slot,
                                   file_id=f"f{i}", captured_at=at(s), received_at=at(a),
                                   stamp=leader_proof.stamp_text(at(s)), late=True,
                                   deferred=True, skew_s=k))
        clocks = [leader_proof.as_clock(at(s)) for _, _, s, _, _ in shots]
        db.add(LeaderAiReview(
            ref=leader_ai.bot_ref(entry_id), source="bot", date=day, task_id=task,
            leader_id=leader, manager_id=9, shift=shift,
            status="flagged" if flags else "ok", flags=list(flags), clocks=clocks,
            image_date=leader_ai.clocks_text(clocks), photos=len(shots),
            resolution=resolution,
            reviewed_at=datetime.now(timezone.utc) if reviewed else None))
        db.commit()
        db.close()
        return leader_ai.bot_ref(entry_id)

    def dispute(self, ref, status="supervisor", **kw):
        from app.models import LeaderAiDispute
        db = self.sdb.Session()
        d = LeaderAiDispute(ref=ref, date=kw.pop("date", "2026-12-19"), task_id=kw.pop("task", 7),
                            status=status, reason="rasm to'g'ri edi", **kw)
        db.add(d)
        db.commit()
        got = d.id
        db.close()
        return got

    def run_fix(self, ids):
        from app.services import proof_clock_fix as fix
        db = self.sdb.Session()
        try:
            out = fix.rejudge(db, ids, by=self.BY)
            db.commit()
            return {r["photo"]: r for r in out}
        finally:
            db.close()

    def photo(self, pid):
        from app.models import LeaderTaskPhoto
        db = self.sdb.Session()
        try:
            p = db.get(LeaderTaskPhoto, pid)
            return SimpleNamespace(captured_at=p.captured_at, received_at=p.received_at,
                                   stamp=p.stamp, late=p.late, deferred=p.deferred, skew_s=p.skew_s)
        finally:
            db.close()

    def review(self, ref):
        from app.models import LeaderAiReview
        db = self.sdb.Session()
        try:
            r = db.query(LeaderAiReview).filter_by(ref=ref).one()
            return SimpleNamespace(status=r.status, flags=list(r.flags or []), clocks=list(r.clocks or []),
                                   image_date=r.image_date, resolution=r.resolution)
        finally:
            db.close()

    # ── what the rule answers ───────────────────────────────────────────

    def test_a_real_time_inside_the_window_clears_the_refusal(self):
        from app.services import proof_clock_fix as fix
        ref = self.put(1, 1, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33")
        out = self.run_fix([1])
        self.assertEqual(out[1]["state"], fix.CLEARED)
        self.assertEqual(out[1]["before"], ["date_mismatch"])
        self.assertEqual(out[1]["after"], [])
        p, r = self.photo(1), self.review(ref)
        self.assertEqual(p.captured_at, p.received_at)           # judged by its arrival
        self.assertEqual(p.captured_at, at("2026-12-20 03:38:33"))
        self.assertIn("19.12.2026  17:00:00", p.stamp)           # the burnt text is untouched
        self.assertFalse(p.late)
        self.assertFalse(p.deferred)
        self.assertEqual((r.status, r.flags), ("ok", []))
        self.assertIsNone(r.resolution)                          # corrected, never ruled
        self.assertEqual(r.clocks[0]["time"], "03:38")
        self.assertEqual((r.clocks[0]["month"], r.clocks[0]["day"]), (12, 20))
        self.assertIn("20.12.2026  03:38:33", r.image_date)

    def test_a_real_time_outside_the_window_leaves_the_refusal(self):
        from app.services import proof_clock_fix as fix
        ref = self.put(2, 2, "2026-12-23", 7, "2026-12-23 17:00:00", "2026-12-23 21:48:34")
        out = self.run_fix([2])
        self.assertEqual(out[2]["state"], fix.STANDS)
        p, r = self.photo(2), self.review(ref)
        self.assertEqual(p.captured_at, at("2026-12-23 21:48:34"))   # still the true time now
        self.assertTrue(p.late)
        self.assertEqual((r.status, r.flags), ("flagged", ["date_mismatch"]))
        self.assertEqual(r.clocks[0]["time"], "21:48")

    def test_a_day_shift_floor_is_midnight(self):
        from app.services import proof_clock_fix as fix
        ref = self.put(3, 3, "2026-12-18", 5, "2026-12-18 00:00:00", "2026-12-18 08:16:44", shift=1)
        self.assertEqual(self.run_fix([3])[3]["state"], fix.CLEARED)   # 08:16 is inside 07:00–20:00
        self.assertEqual(self.review(ref).status, "ok")

    def test_another_flag_keeps_the_task_refused(self):
        from app.services import proof_clock_fix as fix
        ref = self.put(4, 4, "2026-11-30", 7, "2026-11-30 17:00:00", "2026-12-01 03:27:03",
                       flags=("date_mismatch", "not_proven"))
        out = self.run_fix([4])
        self.assertEqual(out[4]["state"], fix.DATE_CLEARED)
        r = self.review(ref)
        self.assertEqual((r.status, r.flags), ("flagged", ["not_proven"]))
        self.assertFalse(self.photo(4).late)

    def test_an_honest_second_photo_keeps_its_time(self):
        ref = self.put(5, 5, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33",
                       extra=("2026-12-20 03:39:10", "2026-12-20 03:39:12"))
        self.run_fix([5])
        self.assertEqual(self.photo(500_005).captured_at, at("2026-12-20 03:39:10"))
        r = self.review(ref)
        self.assertEqual([c["time"] for c in r.clocks], ["03:38", "03:39"])
        self.assertEqual(r.status, "ok")

    # ── what it leaves alone ────────────────────────────────────────────

    def _untouched(self, pid, stamped="2026-12-19 17:00:00"):
        self.assertEqual(self.photo(pid).captured_at, at(stamped))

    def test_a_verdict_a_person_ruled_on_is_left(self):
        from app.services import proof_clock_fix as fix
        ref = self.put(6, 6, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33",
                       resolution="rejected")
        self.assertEqual(self.run_fix([6])[6]["state"], fix.RULED)
        self._untouched(6)
        self.assertEqual(self.review(ref).flags, ["date_mismatch"])

    def test_a_task_under_an_admin_ruling_is_left(self):
        from app.models import LeaderTaskOverride
        from app.services import leader_bot, proof_clock_fix as fix
        self.put(7, 7, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33")
        db = self.sdb.Session()
        db.add(LeaderTaskOverride(uid=leader_bot.day_uid(7 + 1_000_000), task_id=7,
                                  date="2026-12-19", done=False))
        db.commit()
        db.close()
        self.assertEqual(self.run_fix([7])[7]["state"], fix.RULED)
        self._untouched(7)

    def test_a_brigadir_who_refused_the_objection_is_not_overruled(self):
        from app.services import proof_clock_fix as fix
        ref = self.put(8, 8, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33")
        self.dispute(ref, status="rejected", sup_action="rejected")
        self.assertEqual(self.run_fix([8])[8]["state"], fix.RULED)
        self._untouched(8)

    def test_a_proof_that_passed_is_left(self):
        from app.services import proof_clock_fix as fix
        # The floor sat inside the shift's own hours; its real time may not.
        ref = self.put(9, 9, "2026-12-18", 5, "2026-12-18 17:00:00", "2026-12-18 19:07:08", flags=())
        self.assertEqual(self.run_fix([9])[9]["state"], fix.NOT_REFUSED)
        self._untouched(9, "2026-12-18 17:00:00")
        self.assertEqual(self.review(ref).status, "ok")

    def test_an_honest_shot_at_the_floor_second_is_left(self):
        from app.services import proof_clock_fix as fix
        self.put(10, 10, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-19 17:00:02", skew=0)
        self.assertEqual(self.run_fix([10])[10]["state"], fix.NOT_FLOOR)
        self._untouched(10)

    def test_a_missing_photo_and_an_unjudged_one_are_named(self):
        from app.services import proof_clock_fix as fix
        self.put(11, 11, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33", reviewed=False)
        out = self.run_fix([11, 999])
        self.assertEqual(out[11]["state"], fix.NO_REVIEW)
        self.assertEqual(out[999]["state"], fix.GONE)
        self._untouched(11)

    def test_no_other_verdict_of_the_task_is_re_derived(self):
        """The pass is narrowed to the repaired verdicts: a neighbour whose
        stored answer the rule would change is not this repair's to move."""
        self.put(1, 1, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33")
        # An honest 21:00 shot, outside 03:00–05:00, stored as passed.
        other = self.put(12, 12, "2026-12-19", 7, "2026-12-19 21:00:00", "2026-12-19 21:00:01",
                         flags=(), skew=0)
        self.run_fix([1])
        self.assertEqual(self.review(other).status, "ok")

    # ── objections ──────────────────────────────────────────────────────

    def _dispute_row(self, did):
        from app.models import LeaderAiDispute, LeaderAppealMessage
        db = self.sdb.Session()
        try:
            d = db.get(LeaderAiDispute, did)
            msgs = [(m.kind, m.text, m.author_name) for m in db.query(LeaderAppealMessage)
                    .filter_by(thread="dispute", thread_id=did).order_by(LeaderAppealMessage.id)]
            return SimpleNamespace(status=d.status, note=d.decision_note, by=d.decided_by_name,
                                   decided_at=d.decided_at, msgs=msgs)
        finally:
            db.close()

    def test_an_open_objection_on_a_cleared_verdict_is_settled_for_the_leader(self):
        ref = self.put(1, 1, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33")
        did = self.dispute(ref)
        out = self.run_fix([1])
        self.assertEqual(out[1]["objections"], [did])
        d = self._dispute_row(did)
        self.assertEqual(d.status, "approved")
        self.assertEqual(d.by, self.BY)
        self.assertIsNotNone(d.decided_at)
        self.assertIn("20.12 03:38", d.note)
        self.assertEqual([(k, a) for k, _, a in d.msgs], [("approved", self.BY)])
        self.assertIsNone(self.review(ref).resolution)           # the verdict is clean, not ruled

    def test_an_open_objection_on_a_verdict_that_still_stands_stays_open_with_a_note(self):
        ref = self.put(4, 4, "2026-11-30", 7, "2026-11-30 17:00:00", "2026-12-01 03:27:03",
                       flags=("date_mismatch", "not_proven"))
        did = self.dispute(ref, date="2026-11-30")
        self.run_fix([4])
        d = self._dispute_row(did)
        self.assertEqual(d.status, "supervisor")
        self.assertIsNone(d.decided_at)
        self.assertEqual([k for k, _, _ in d.msgs], ["message"])
        self.assertIn("davom etadi", d.msgs[0][1])

    # ── once ────────────────────────────────────────────────────────────

    def test_a_second_run_finds_nothing(self):
        from app.services import proof_clock_fix as fix
        ref = self.put(1, 1, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33")
        self.run_fix([1])
        self.assertEqual(self.run_fix([1])[1]["state"], fix.NOT_FLOOR)
        self.assertEqual(self.review(ref).status, "ok")

    def test_the_startup_step_runs_its_list_once_and_reports(self):
        from app import startup
        from app.models import AppSetting
        from app.services import proof_clock_fix as fix
        ref = self.put(1, 1, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33")
        self.put(2, 2, "2026-12-23", 7, "2026-12-23 17:00:00", "2026-12-23 21:48:34")
        self.put(6, 6, "2026-12-19", 7, "2026-12-19 17:00:00", "2026-12-20 03:38:33",
                 resolution="rejected")
        with mock.patch.object(startup, "CAMERA_CLOCK_PHOTOS", (1, 2, 6, 999)):
            startup.camera_clock_rejudge_dec24()
            startup.camera_clock_rejudge_dec24()             # the flag stops a second run
        self.assertEqual(len(self.dms), 1)
        (tone, _title), parts = self.dms[0]
        self.assertEqual(tone, "ok")
        # A line per re-judged proof, then one line per reason something was left.
        self.assertEqual([r[0] for r in parts["rows"]], ["✅", "⛔", "✋", "🔎"])
        self.assertEqual(parts["rows"][0][1], "Lider 1")
        self.assertIn("20.12 03:38", parts["rows"][0][2])
        self.assertEqual(parts["rows"][2][2], "1 ta")
        self.assertEqual(self.review(ref).status, "ok")
        db = self.sdb.Session()
        try:
            kept = json.loads(db.get(AppSetting, startup.CAMERA_CLOCK_FLAG).value)
        finally:
            db.close()
        self.assertEqual([r["state"] for r in kept["rows"]],
                         [fix.CLEARED, fix.STANDS, fix.RULED, fix.GONE])
        # What the photo's time WAS is kept — the way back.
        self.assertEqual(datetime.fromisoformat(kept["rows"][0]["was"]), at("2026-12-19 17:00:00"))

if __name__ == "__main__":
    unittest.main()
