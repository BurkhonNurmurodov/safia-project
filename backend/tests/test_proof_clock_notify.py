"""The 25 Dec one-shot that tells the leaders whose camera proof counts again
(`startup.camera_clock_notify_dec25`): one notice per task the re-judge
CLEARED, read off the re-judge's own flag row; nothing for a proof still
refused for another reason or no longer `ok`; the flag written before anything
is sent, so it runs once.

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_proof_clock_notify
"""
from __future__ import annotations

import json
import pathlib
import unittest
from datetime import datetime, timezone
from unittest import mock

try:
    from tests.pg_scratch import SERVER
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER

ROOT = pathlib.Path(__file__).resolve().parents[1]
KEY = "leader_proof_clock_restored"


class Template(unittest.TestCase):
    """The notice itself — no database."""

    def test_it_reads_in_all_four_languages(self):
        from app.routers.staff import _NOTIF_STRINGS, _mk_notif
        self.assertEqual(set(_NOTIF_STRINGS[KEY]), {"uz", "uz_cyrl", "ru", "en"})
        params = {"task": "Tozalik nazorati", "date": "2026-12-13", "time": "14.12 03:19"}
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            title, body = _mk_notif(KEY, params, lang)
            self.assertTrue(title)
            self.assertIn("14.12 03:19", body)          # when the photo really arrived
            self.assertNotIn("{", body)                 # every placeholder filled
        self.assertIn("platformada", _mk_notif(KEY, params, "uz")[1])   # whose fault it was

    def test_it_is_a_checklist_notice(self):
        from app.services import notification_center
        self.assertEqual(notification_center.category_of(KEY), "checklist")
        self.assertFalse(notification_center.admin_quiet(KEY))

    def test_both_boot_paths_run_it_after_the_rejudge(self):
        for name, call in (("app/main.py", "later(camera_clock_notify_dec25)"),
                           ("passenger_wsgi.py", "camera_clock_notify_dec25()")):
            src = (ROOT / name).read_text()
            self.assertIn(call, src)
            self.assertLess(src.index("camera_clock_rejudge_dec24"), src.index(call))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class Notify(unittest.TestCase):

    def setUp(self):
        from tests.pg_scratch import ScratchDB
        from app.models import LeaderTaskDef
        self.sdb = ScratchDB()
        db = self.sdb.Session()
        for tid in (5, 7, 12):
            db.add(LeaderTaskDef(id=tid, name_uz=f"Vazifa {tid}", name_uz_cyrl=f"V{tid}",
                                 name_ru=f"Задача {tid}", name_en=f"V{tid}"))
        db.commit()
        db.close()
        self.sent, self.dms = [], []

        def notify(db, profile, nkey, params, type="info", **kw):
            self.sent.append((profile, nkey, dict(params), type, kw.get("subject")))
            return {1}

        self.patches = [
            mock.patch("app.startup.SessionLocal", self.sdb.Session),
            mock.patch("app.startup._dm_report", lambda *a, **k: self.dms.append((a, k))),
            mock.patch("app.routers.staff.notify_profile", notify),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.sdb.drop()

    def verdict(self, ref, task, leader, *, status="ok", flags=(), resolution=None):
        from app.models import LeaderAiReview
        db = self.sdb.Session()
        db.add(LeaderAiReview(ref=ref, source="bot", date="2026-12-13", task_id=task,
                              leader_id=leader, manager_id=9, shift=2, status=status,
                              flags=list(flags), resolution=resolution,
                              reviewed_at=datetime.now(timezone.utc)))
        db.commit()
        db.close()

    def rejudged(self, rows):
        from app import startup
        from app.models import AppSetting
        db = self.sdb.Session()
        db.add(AppSetting(key=startup.CAMERA_CLOCK_FLAG, value=json.dumps({"at": "x", "rows": rows})))
        db.commit()
        db.close()

    @staticmethod
    def row(photo, state, ref, leader, day, task, now="2026-12-13T22:19:00+00:00"):
        return {"photo": photo, "state": state, "ref": ref, "leader_id": leader,
                "leader": f"Familiya Ism Otasi{leader}", "day": day, "task": task,
                "was": "2026-12-13T12:00:00+00:00", "now": now}

    def flag(self):
        from app import startup
        from app.models import AppSetting
        db = self.sdb.Session()
        try:
            row = db.get(AppSetting, startup.CAMERA_CLOCK_NOTIFY_FLAG)
            return json.loads(row.value) if row else None
        finally:
            db.close()

    def test_one_notice_per_restored_task_and_only_those(self):
        from app import startup
        self.verdict("bot:1", 12, 31)
        self.verdict("bot:2", 5, 31)
        self.verdict("bot:3", 7, 32, status="flagged", flags=("not_proven",))
        self.verdict("bot:4", 7, 33)
        self.rejudged([
            self.row(1, "cleared", "bot:1", 31, "2026-12-13", 12),
            self.row(2, "cleared", "bot:2", 31, "2026-12-23", 5),
            self.row(3, "date_cleared", "bot:3", 32, "2026-11-23", 7),   # still refused: not told
            self.row(4, "ruled", "bot:4", 33, "2026-12-19", 7),          # a person ruled: not ours
            {"photo": 5, "state": "gone"},
        ])
        startup.camera_clock_notify_dec25()
        self.assertEqual([(p, k, t) for p, k, _, t, _ in self.sent],
                         [("leader:31", KEY, "success"), ("leader:31", KEY, "success")])
        _, _, params, _, subject = self.sent[0]
        # The task under the name the leaders' daily checklist notices print.
        self.assertEqual(params, {"task": "Vazifa 12", "date": "2026-12-13", "time": "14.12 03:19"})
        self.assertEqual(subject, ("checklist", "31:2026-12-13:12"))     # the bell row opens that task
        (tone, _title), parts = self.dms[0]
        self.assertEqual(tone, "ok")
        self.assertEqual(parts["status"], "2 ta xabar · 1 lider")
        self.assertEqual(parts["rows"][0][:2], ("✅", "Familiya Ism"))
        self.assertEqual([n["ref"] for n in self.flag()["to"]], ["bot:1", "bot:2"])

    def test_it_runs_once(self):
        from app import startup
        self.verdict("bot:1", 12, 31)
        self.rejudged([self.row(1, "cleared", "bot:1", 31, "2026-12-13", 12)])
        startup.camera_clock_notify_dec25()
        startup.camera_clock_notify_dec25()
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(len(self.dms), 1)

    def test_a_verdict_that_moved_since_is_not_announced(self):
        from app import startup
        self.verdict("bot:1", 12, 31, status="flagged", flags=("not_proven",))
        self.verdict("bot:2", 5, 34, resolution="rejected")
        self.rejudged([self.row(1, "cleared", "bot:1", 31, "2026-12-13", 12),
                       self.row(2, "cleared", "bot:2", 34, "2026-12-23", 5),
                       self.row(3, "cleared", "bot:404", 35, "2026-12-23", 5)])
        startup.camera_clock_notify_dec25()
        self.assertEqual(self.sent, [])
        self.assertEqual(self.flag()["stale"], 3)
        self.assertEqual(self.dms[0][1]["rows"][-1][2], "3 ta")

    def test_two_photos_of_one_proof_are_one_notice(self):
        from app import startup
        self.verdict("bot:1", 12, 31)
        self.rejudged([self.row(1, "cleared", "bot:1", 31, "2026-12-13", 12),
                       self.row(2, "cleared", "bot:1", 31, "2026-12-13", 12)])
        startup.camera_clock_notify_dec25()
        self.assertEqual(len(self.sent), 1)

    def test_before_the_rejudge_ran_it_waits(self):
        from app import startup
        startup.camera_clock_notify_dec25()
        self.assertEqual(self.sent, [])
        self.assertIsNone(self.flag())                 # not claimed: it may still run later
        self.assertEqual(self.dms, [])

    def test_one_failed_send_is_named_and_the_rest_still_go(self):
        from app import startup
        self.verdict("bot:1", 12, 31)
        self.verdict("bot:2", 5, 36)
        self.rejudged([self.row(1, "cleared", "bot:1", 31, "2026-12-13", 12),
                       self.row(2, "cleared", "bot:2", 36, "2026-12-23", 5)])

        def flaky(db, profile, nkey, params, type="info", **kw):
            if profile == "leader:31":
                raise RuntimeError("telegram down")
            self.sent.append(profile)
            return set()                               # no Telegram holder: the bell row alone

        with mock.patch("app.routers.staff.notify_profile", flaky):
            startup.camera_clock_notify_dec25()
            startup.camera_clock_notify_dec25()        # claimed first: never sent twice
        self.assertEqual(self.sent, ["leader:36"])
        (tone, _), parts = self.dms[0]
        self.assertEqual(tone, "warn")
        self.assertEqual([r[0] for r in parts["rows"]], ["⛔", "🔔"])
        self.assertEqual(parts["status"], "1 ta xabar · 2 lider")
        self.assertEqual(len(self.dms), 1)


if __name__ == "__main__":
    unittest.main()
