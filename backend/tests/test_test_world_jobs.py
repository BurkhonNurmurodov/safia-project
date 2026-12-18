"""The test world's own scheduler (app/test_world_proc.py, docs/test-profiles.md).

While a test plant exists its process is always up and runs ONLY the reminders
and digests a leader or brigadir receives — an explicit allowlist of job ids,
on a jobs lock of its own. These checks need no database:

    ./venv/bin/python -m unittest tests.test_test_world_jobs
"""
from __future__ import annotations

import os
import subprocess
import sys
import unittest
from unittest import mock

from apscheduler.schedulers.background import BackgroundScheduler

from app import scheduler, test_world, test_world_proc

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLANT = test_world.Ids(plants=(4,), units=(9_000_001,))


def _fresh() -> BackgroundScheduler:
    return BackgroundScheduler(timezone=scheduler.SCHEDULER_TZ)


class AllowlistTest(unittest.TestCase):
    def test_only_listed_ids_are_allowed(self):
        for jid in ("leader-per-task-autoclose", "idle-solution-reminder", "container-flow",
                    "forecast-autocall-1", "forecast-autocall-2-catchup", "exam-due-soon"):
            self.assertTrue(test_world_proc.allowed_job(jid), jid)
        for jid in ("leader-ai-drain", "leader-ai-resume", "verifix-sync", "exam-daily",
                    "equipment-clean-rounds", "equipment-clean-sweep", "test-world-rebuild",
                    "notion-tracker", "reports-keep-fresh", "cell-links-apply", "broadcast-sweep",
                    "", None):
            self.assertFalse(test_world_proc.allowed_job(jid), jid)

    def test_filter_drops_every_other_job(self):
        sched = _fresh()
        test_world_proc._filter_jobs(sched)
        test_world_proc._filter_jobs(sched)          # idempotent: one wrapper
        sched.add_job(lambda: None, "interval", minutes=5, id="container-flow")
        sched.add_job(lambda: None, "interval", minutes=5, id="verifix-sync")
        sched.add_job(lambda: None, "interval", minutes=5)          # no id at all
        self.assertEqual([j.id for j in sched.get_jobs()], ["container-flow"])

    def test_real_register_functions_keep_only_the_allowlist(self):
        """The child registers through the real lifespan's register functions;
        what they add beyond the allowlist (exam-daily, a sync) is dropped."""
        import importlib
        sched = _fresh()
        test_world_proc._filter_jobs(sched)
        with mock.patch.object(scheduler, "get_scheduler", return_value=sched):
            for mod, fn in test_world_proc._REGISTERS:
                getattr(importlib.import_module(mod), fn)()
            from app.services import verifix_sync
            verifix_sync.register_jobs()             # not ours: nothing of it may stay
        held = {j.id for j in sched.get_jobs()}
        self.assertTrue(held)
        self.assertLessEqual(held, set(test_world_proc.JOB_ALLOWLIST))
        for jid in ("leader-per-task-autoclose", "idle-solution-reminder", "container-flow",
                    "forecast-autocall-1", "forecast-autocall-2", "exam-due-soon"):
            self.assertIn(jid, held)
        self.assertNotIn("exam-daily", held)

    def test_a_kept_job_does_nothing_without_a_test_plant(self):
        calls = []
        run = test_world_proc._guarded(lambda: calls.append(test_world.mode()), "container-flow")
        with mock.patch.object(test_world, "ids", return_value=test_world.EMPTY):
            run()
        self.assertEqual(calls, [])
        from app.services import test_world_seed
        with mock.patch.object(test_world, "ids", return_value=PLANT), \
                mock.patch.object(test_world_seed, "rebuild_running", return_value=False):
            run()
        self.assertEqual(calls, [test_world.TEST])          # and in mode `test`
        with mock.patch.object(test_world, "ids", return_value=PLANT), \
                mock.patch.object(test_world_seed, "rebuild_running", return_value=True):
            run()                                            # mid-rebuild: skipped
        self.assertEqual(len(calls), 1)


class KeeperTest(unittest.TestCase):
    def setUp(self):
        test_world_proc._stopping.clear()
        self.addCleanup(test_world_proc._stopping.clear)

    def test_nothing_is_spawned_without_a_test_plant(self):
        with mock.patch.object(test_world, "ids", return_value=test_world.EMPTY), \
                mock.patch.object(test_world_proc, "running", return_value=False), \
                mock.patch.object(test_world_proc, "_spawn") as spawn:
            self.assertFalse(test_world_proc._keep_once())
        spawn.assert_not_called()

    def test_a_test_plant_keeps_the_child_up(self):
        with mock.patch.object(test_world, "ids", return_value=PLANT), \
                mock.patch.object(test_world_proc, "running", return_value=False), \
                mock.patch.object(test_world_proc, "_spawn") as spawn:
            self.assertTrue(test_world_proc._keep_once())
        spawn.assert_called_once()
        with mock.patch.object(test_world, "ids", return_value=PLANT), \
                mock.patch.object(test_world_proc, "running", return_value=True), \
                mock.patch.object(test_world_proc, "_spawn") as spawn:
            self.assertFalse(test_world_proc._keep_once())   # alive: left alone
        spawn.assert_not_called()

    def test_nothing_is_spawned_once_the_worker_stops(self):
        test_world_proc._stopping.set()
        with mock.patch.object(test_world, "ids", return_value=PLANT), \
                mock.patch.object(test_world_proc, "running", return_value=False), \
                mock.patch.object(test_world_proc, "_spawn") as spawn:
            self.assertFalse(test_world_proc._keep_once())
            self.assertFalse(test_world_proc._start_if_needed())
        spawn.assert_not_called()

    def test_the_child_starts_no_keeper(self):
        with mock.patch.object(test_world, "PROCESS", True), \
                mock.patch("threading.Thread") as thread:
            test_world_proc.start_keeper()
        thread.assert_not_called()


class LockKeyTest(unittest.TestCase):
    def _in_child(self, expr: str) -> str:
        env = {**os.environ, "SAFIA_TEST_WORLD": "1",
               "DATABASE_URL": "postgresql://x:x@127.0.0.1:1/x"}
        out = subprocess.run([sys.executable, "-c", f"import app.scheduler as s; print({expr})"],
                             cwd=BACKEND, env=env, capture_output=True, text=True, timeout=120)
        self.assertEqual(out.returncode, 0, out.stderr[-2000:])
        return out.stdout.strip().splitlines()[-1]

    def test_the_child_scheduler_has_a_lock_key_of_its_own(self):
        self.assertNotEqual(scheduler.TEST_JOBS_LOCK_KEY, scheduler.REAL_JOBS_LOCK_KEY)
        if os.environ.get("SAFIA_TEST_WORLD") != "1":
            self.assertEqual(scheduler._JOBS_LOCK_KEY, scheduler.REAL_JOBS_LOCK_KEY)
        self.assertEqual(int(self._in_child("s._JOBS_LOCK_KEY")), scheduler.TEST_JOBS_LOCK_KEY)

    def test_the_key_collides_with_no_other_advisory_lock(self):
        from app.services import leader_ai, test_world_seed
        others = {leader_ai._DRAIN_LOCK_KEY, 8_140_573_112_004_332, test_world_seed.LOCK_KEY,
                  scheduler.REAL_JOBS_LOCK_KEY}
        self.assertNotIn(scheduler.TEST_JOBS_LOCK_KEY, others)


class SharedStateTest(unittest.TestCase):
    def test_axo_ask_mark_is_the_test_worlds_own(self):
        from app.services import container_flow
        with test_world.using(test_world.REAL):
            real = container_flow._ask_last_key()
        with test_world.using(test_world.TEST):
            test = container_flow._ask_last_key()
        self.assertEqual(real, container_flow._ASK_LAST_KEY)
        self.assertNotEqual(real, test)


if __name__ == "__main__":
    unittest.main()
