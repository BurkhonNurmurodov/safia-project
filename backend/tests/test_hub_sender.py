"""The Hub sync's sending half against a scratch Postgres (`SAFIA_TEST_PG`),
with the Hub's answers scripted: per-task order, failures, the 404 resend,
410, the 72-hour ladder, uploads, and local changes stamped after the Hub."""
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

from tests import pg_scratch

ADMIN = {"full_name": "Test Admin", "role": "admin"}
# what the Hub's form demands of a new task (docs/hub-sync.md, «What a task must carry»)
FORM = {"department": {"name": "Производство"}, "owner": {"name": "Маматов Максуджон"},
        "reviewer": {"name": "Цой Татьяна Вильгельмовна"}}


def ok(local="H1"):
    return 200, {"ok": True, "localId": local, "duplicate": False}, None, ""


def err(status, code):
    return status, {"error": {"code": code, "message": "x"}}, None, ""


class HubForm(unittest.TestCase):
    """Only a task he is an assignee of goes to the Hub; the form's required fields."""

    def test_shared_only_with_him_as_owner_or_coowner(self):
        from app.services.hub_local import shared_with_hub
        him, other = {"name": "Маматов Максуджон"}, {"name": "Ёқутхонов Азизхон"}
        self.assertTrue(shared_with_hub({"owner": him}))
        self.assertTrue(shared_with_hub({"owner": other, "coowners": [{"name": "маматов  максуджон Абдуллаевич"}]}))
        self.assertFalse(shared_with_hub({"owner": other, "reviewer": him}))
        self.assertFalse(shared_with_hub({"owner": None, "coowners": []}))
        self.assertFalse(shared_with_hub({}))

    def test_required(self):
        from app.services.hub_local import Refused, _required
        keys = ("department", "owner", "reviewer", "due")
        _required({**FORM, "recurrence": "none"}, keys)
        _required({**FORM, "recurrence": "weekly", "due": "2026-12-15"}, keys)
        for bad, code in (({**FORM, "reviewer": None}, "required"),
                          ({**FORM, "recurrence": "daily", "due": None}, "due_required")):
            with self.assertRaisesRegex(Refused, code):
                _required(bad, keys)


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class Sender(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()
        cls.tmp = tempfile.TemporaryDirectory()
        cls._p = [mock.patch(f"app.services.{m}.SessionLocal", cls.pg.Session)
                  for m in ("hub_engine", "hub_sender")]
        cls._p += [mock.patch("app.services.hub_engine.tell_admins"),
                   mock.patch("app.services.hub_local.viewer_profile_key", return_value="admin:1"),
                   mock.patch("app.services.hub_local.FILES_DIR", cls.tmp.name),
                   mock.patch("app.services.hub_sender.GAP_S", 0)]
        for p in cls._p:
            p.start()

    @classmethod
    def tearDownClass(cls):
        for p in cls._p:
            p.stop()
        cls.tmp.cleanup()
        cls.pg.drop()

    def setUp(self):
        from app import models as m
        from app.services import hub_sync
        from app.web_auth import seal_password
        with self.pg.Session() as db:
            for t in ("HubOutbox", "HubSeenEvent", "HubHistory", "HubComment", "HubFile", "HubDecision",
                      "HubMarker", "HubTask", "AppSetting"):
                db.query(getattr(m, t)).delete()
            hub_sync._put(db, hub_sync.K_BASE, "https://hub.example/hub/api/partner-sync/v1")
            hub_sync._put(db, hub_sync.K_KEY_OUT, seal_password("k" * 40))
            db.commit()
        self.calls = []

    # ── helpers ──────────────────────────────────────────────────────────────

    def run_with(self, answers):
        """send_due with the Hub answering from `answers` (a list, or a function of the call)."""
        from app.services import hub_sender
        script = list(answers) if isinstance(answers, list) else None

        def fake(client, base, key, kind, ev, ids, path):
            call = (kind, ev.get("type") if kind == "event" else "upload", dict(ids))
            self.calls.append(call)
            return script.pop(0) if script is not None else answers(call)

        with mock.patch.object(hub_sender, "_post", fake):
            return hub_sender.send_due()

    def local(self, fn, *a):
        from app.services import hub_local
        with self.pg.Session() as db:
            out = fn(db, ADMIN, *a)
            db.commit()
            return out.id if hasattr(out, "id") else out

    def new_task(self, title="Тест"):
        from app.services import hub_local
        return self.local(hub_local.create, {"title": title, **FORM})

    def outbox(self):
        from app.models import HubOutbox
        with self.pg.Session() as db:
            return [(o.event.get("type") or o.kind, o.state) for o in db.query(HubOutbox).order_by(HubOutbox.id)]

    # ── tests ────────────────────────────────────────────────────────────────

    def test_created_then_updated_learns_the_hub_id(self):
        from app.models import HubTask
        from app.services import hub_local
        tid = self.new_task()
        self.local(hub_local.update, tid, {"priority": "high"})
        self.run_with([ok("H1"), ok("H1")])
        self.assertEqual([c[1] for c in self.calls], ["task.created", "task.updated"])
        self.assertEqual(self.calls[1][2], {"hub": "H1", "partner": str(tid)})
        with self.pg.Session() as db:
            self.assertEqual(db.get(HubTask, tid).hub_id, "H1")
        self.assertEqual(self.outbox(), [("task.created", "sent"), ("task.updated", "sent")])

    def test_country_waits_for_a_hub_on_5_1_and_its_number_is_kept(self):
        from app.models import HubOutbox, HubTask
        from app.services import hub_local
        tid = self.new_task()
        with self.pg.Session() as db:                         # an older Hub is never shown the new key
            made = db.query(HubOutbox).one().event["data"]["task"]
        self.assertNotIn("country", made)
        self.assertNotIn("country", made["fieldUpdatedAt"])
        self.run_with([ok("H1")])
        with self.assertRaisesRegex(hub_local.Refused, "country_off"):
            self.local(hub_local.update, tid, {"country": "KZ"})
        self.local(hub_local.update, tid, {"priority": "high"})
        self.run_with([(200, {"ok": True, "localId": "H1", "number": "КР-048-1A2B", "duplicate": False}, None, "")])
        with self.pg.Session() as db:
            row = db.get(HubTask, tid)
            self.assertEqual((row.number, row.hub_number), (f"IMS-{tid}", "КР-048-1A2B"))
        self.local(hub_local.update, tid, {"country": "KZ"})
        self.local(hub_local.create, {"title": "Второй", "country": "KZ", **FORM})
        with self.pg.Session() as db:
            upd, made = [o.event["data"] for o in db.query(HubOutbox).order_by(HubOutbox.id)][-2:]
        self.assertEqual(upd, {"changes": {"country": "KZ"}})
        self.assertEqual(made["task"]["country"], "KZ")
        self.assertIn("country", made["task"]["fieldUpdatedAt"])

    def test_order_holds_while_the_head_waits(self):
        from app.services import hub_local
        tid = self.new_task()
        self.local(hub_local.update, tid, {"priority": "high"})
        self.run_with([(503, None, None, "")])
        self.assertEqual([c[1] for c in self.calls], ["task.created"])
        self.assertEqual(self.outbox(), [("task.created", "pending"), ("task.updated", "pending")])

    def test_400_on_created_blocks_400_on_other_moves_on(self):
        from app.services import hub_local
        tid = self.new_task()
        self.local(hub_local.update, tid, {"priority": "high"})
        self.run_with([err(400, "invalid_event")])
        self.assertEqual(self.outbox(), [("task.created", "failed"), ("task.updated", "pending")])
        self.calls.clear()
        self.run_with([])                                     # blocked: nothing is sent
        self.assertEqual(self.calls, [])

        t2 = self.new_task("Второй")
        self.local(hub_local.update, t2, {"priority": "high"})
        self.local(hub_local.comment, t2, "привет")
        self.run_with([ok("H2"), err(400, "invalid_event"), ok("H2")])
        self.assertEqual(self.outbox()[2:], [("task.created", "sent"), ("task.updated", "failed"),
                                             ("comment.added", "sent")])

    def test_contract_404_resends_the_task_html_404_only_retries(self):
        from app.services import hub_local
        tid = self.new_task()
        self.local(hub_local.comment, tid, "первый")
        self.run_with([ok("H1"), ok("H1")])
        self.local(hub_local.update, tid, {"priority": "high"})
        self.calls.clear()
        self.run_with([(404, None, None, "")])                # an HTML page: transient
        self.assertEqual([c[1] for c in self.calls], ["task.updated"])
        self.assertEqual(self.outbox()[-1], ("task.updated", "pending"))

        from app.models import HubOutbox
        with self.pg.Session() as db:                         # due again now
            db.query(HubOutbox).update({HubOutbox.next_at: datetime.now(timezone.utc)})
            db.commit()
        self.calls.clear()
        self.run_with([err(404, "task_unknown"), ok("H9"), ok("H9"), ok("H9")])
        self.assertEqual([c[1] for c in self.calls],
                         ["task.updated", "task.created", "comment.added", "task.updated"])
        self.assertEqual(self.calls[1][2]["hub"], None)        # sent again as new
        self.assertEqual(self.calls[3][2]["hub"], "H9")
        self.assertEqual(self.outbox()[-1], ("task.updated", "sent"))

    def test_410_drops_and_never_deletes(self):
        from app.models import HubTask
        from app.services import hub_local
        tid = self.new_task()
        self.run_with([ok("H1")])
        self.local(hub_local.update, tid, {"priority": "high"})
        self.local(hub_local.comment, tid, "x")
        self.run_with([err(410, "task_deleted")])
        self.assertEqual(self.outbox()[1:], [("task.updated", "dropped"), ("comment.added", "dropped")])
        with self.pg.Session() as db:
            row = db.get(HubTask, tid)
            self.assertIsNotNone(row)
            self.assertIsNotNone(row.hub_refused_at)
        with self.assertRaises(hub_local.Refused):            # read-only from then on: nothing re-sent
            self.local(hub_local.comment, tid, "y")

    def test_ladder_gives_up_after_72_hours(self):
        from app.models import HubOutbox
        from app.services import hub_sender
        self.new_task()
        self.run_with([(None, None, None, "timeout")])
        with self.pg.Session() as db:
            o = db.query(HubOutbox).one()
            self.assertEqual((o.attempts, o.state), (1, "pending"))
            self.assertAlmostEqual((o.next_at - datetime.now(timezone.utc)).total_seconds(), 30, delta=5)
            o.created_at = datetime.now(timezone.utc) - timedelta(hours=73)
            o.next_at = datetime.now(timezone.utc)
            db.commit()
        self.run_with([(None, None, None, "timeout")])
        self.assertEqual(self.outbox(), [("task.created", "failed")])
        self.assertEqual([hub_sender.wait_for(n) for n in (1, 2, 6, 7, 30)], [30, 60, 1800, 3600, 3600])

    def test_upload_200_lists_the_file(self):
        from app.models import HubFile
        from app.services import hub_local
        tid = self.new_task()
        self.run_with([ok("H1")])
        with self.pg.Session() as db:
            meta = hub_local.upload(db, ADMIN, tid, "a.jpg", "image/jpeg", b"\xff\xd8\xff" + b"0" * 50, "before")
            db.commit()
            self.assertIsNone(db.get(HubFile, meta["id"]))      # not listed before the Hub's 200
        answer = {**meta, "url": f"https://hub.example/files/{meta['id']}"}
        self.run_with([(200, answer, None, "")])
        self.assertEqual(self.calls[-1][1], "upload")
        with self.pg.Session() as db:
            f = db.get(HubFile, meta["id"])
            self.assertEqual((f.task_id, f.meta["url"]), (tid, answer["url"]))
            self.assertTrue(f.local_path)

    def test_a_local_change_is_stamped_after_the_hubs_time(self):
        from app.models import HubOutbox, HubTask
        from app.services import hub_local, hub_rules
        tid = self.new_task()
        ahead = hub_rules.wire(datetime.now(timezone.utc) + timedelta(minutes=3))
        with self.pg.Session() as db:
            row = db.get(HubTask, tid)
            row.fat = {**row.fat, "title": ahead}
            db.commit()
        self.local(hub_local.update, tid, {"title": "Новое"})
        with self.pg.Session() as db:
            row = db.get(HubTask, tid)
            ev = db.query(HubOutbox).order_by(HubOutbox.id.desc()).first().event
        self.assertGreater(hub_rules.parse_time(row.fat["title"]), hub_rules.parse_time(ahead))
        self.assertEqual((row.fields["title"], ev["occurredAt"]), ("Новое", row.fat["title"]))

    def test_status_done_carries_a_decision_and_review_a_result(self):
        from app.models import HubComment, HubOutbox, HubTask
        from app.services import hub_local
        tid = self.new_task()
        self.local(hub_local.set_status, tid, "review", "", "сделано")
        self.local(hub_local.set_status, tid, "done", "ок")
        with self.pg.Session() as db:
            row = db.get(HubTask, tid)
            evs = [o.event for o in db.query(HubOutbox).order_by(HubOutbox.id)][1:]
            res = db.query(HubComment).filter_by(task_id=tid).one()
        self.assertEqual((row.fields["status"], row.fields["decision"]["action"]), ("done", "done"))
        self.assertEqual(res.id, evs[0]["eventId"])
        self.assertTrue(res.text.startswith("Результат:"))
        self.assertEqual(res.author.get("key"), "admin:1")
        self.assertEqual(evs[1]["data"]["decision"]["by"]["name"], "Test Admin")


if __name__ == "__main__":
    unittest.main()
