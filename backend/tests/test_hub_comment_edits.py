"""A person edits or deletes their OWN comment on a Hub task: here only, since
the contract's comments are add-only (docs/hub-sync.md)."""
import unittest
from unittest import mock

from tests import pg_scratch

ADMIN = {"full_name": "Test Admin", "role": "admin"}
FORM = {"department": {"name": "Производство"}, "owner": {"name": "Маматов Максуджон"},
        "reviewer": {"name": "Цой Татьяна Вильгельмовна"}}


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class CommentEdits(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.routers import hub_tasks
        from app.services import hub_local
        self.me = "admin:1"
        for mod in (hub_local, hub_tasks):
            p = mock.patch.object(mod, "viewer_profile_key", side_effect=lambda *_: self.me)
            p.start()
            self.addCleanup(p.stop)
        self.db = self.pg.Session()
        self.addCleanup(self.db.close)
        self.tid = hub_local.create(self.db, ADMIN, {"title": "Тест", **FORM}).id
        self.db.commit()

    def say(self, text):
        from app.models import HubComment
        from app.services import hub_local
        had = {i for (i,) in self.db.query(HubComment.id)}
        hub_local.comment(self.db, ADMIN, self.tid, text)
        self.db.commit()
        return next(i for (i,) in self.db.query(HubComment.id) if i not in had)

    def do(self, name, *a):
        from app.services import hub_local
        try:
            getattr(hub_local, name)(self.db, ADMIN, self.tid, *a)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

    def item(self, cid):
        from app.models import HubOutbox
        self.db.expire_all()
        return next(o for o in self.db.query(HubOutbox).filter_by(task_id=self.tid)
                    if o.event["type"] == "comment.added" and o.event["data"]["comment"]["id"] == cid)

    def thread(self):
        from app.routers import hub_tasks
        return {c["id"]: c for c in hub_tasks.get_comments(self.tid, self.db, {})}

    def test_waiting_goes_with_the_new_text_or_not_at_all(self):
        a, b = self.say("старый"), self.say("лишний")
        self.assertEqual([(c["can_edit"], c["in_hub"]) for c in self.thread().values()], [(True, False)] * 2)
        self.do("edit_comment", a, "новый")
        self.do("delete_comment", b)
        self.assertEqual(self.item(a).event["data"]["comment"]["text"], "новый")
        self.assertEqual((self.item(a).state, self.item(b).state), ("pending", "dropped"))
        t = self.thread()
        self.assertEqual(list(t), [a])
        self.assertEqual(t[a]["text"], "новый")
        self.assertIsNotNone(t[a]["edited_at"])

    def test_sent_is_changed_here_only_and_never_comes_back(self):
        from app.models import HubComment, HubOutbox, HubTask
        from app.services import hub_engine, hub_rules, hub_sender
        a, b = self.say("старый"), self.say("лишний")
        for cid in (a, b):
            self.item(cid).state = "sent"
            self.db.commit()
        self.assertTrue(self.thread()[a]["in_hub"])
        n = self.db.query(HubOutbox).count()
        hub_copy = hub_engine.full_task(self.db, self.db.get(HubTask, self.tid))
        self.do("edit_comment", a, "новый")
        self.do("delete_comment", b)
        self.assertEqual(self.db.query(HubOutbox).count(), n)              # nothing the contract lacks is sent
        self.assertEqual(self.item(a).event["data"]["comment"]["text"], "старый")
        self.assertEqual(self.db.get(HubComment, b).text, "")
        row = self.db.get(HubTask, self.tid)
        known = hub_engine._known(self.db, self.tid)
        delta = hub_rules.merge_full(dict(row.fields), dict(row.fat), hub_copy, known,
                                     hub_rules.parse_time(row.created_wire), strict=False)
        self.assertEqual(delta.comments, [])                               # the pull brings nothing back
        self.assertEqual(set(hub_engine._summaries(self.db, [row])[0]["commentIds"]), {a, b})
        self.assertEqual([c["text"] for c in hub_engine.full_task(self.db, row)["comments"]], ["новый"])
        self.assertEqual([c["text"] for c in hub_sender.task_comments(self.db, self.tid)], ["новый"])

    def test_an_unclear_try_may_be_in_the_hub(self):
        from app.services.hub_local import maybe_in_hub
        o = self.item(self.say("x"))
        for attempts, status, want in ((0, None, False), (1, None, True), (2, 502, True), (1, 400, False)):
            o.attempts, o.last_status = attempts, status
            self.assertEqual(maybe_in_hub(o), want)

    def test_only_ones_own_and_never_a_result(self):
        from app.models import HubComment, HubTask
        from app.services import hub_local
        a = self.say("моё")
        self.me = "admin:2"
        self.assertFalse(self.thread()[a]["can_edit"])
        for call in (("edit_comment", a, "чужое"), ("delete_comment", a)):
            with self.assertRaisesRegex(hub_local.Refused, "not_yours"):
                self.do(*call)
        self.me = None                                       # a comment from the Hub has no key either
        self.db.add(HubComment(id="h1", task_id=self.tid, author={"name": "Hub"}, text="x",
                               at="2026-12-08T00:00:00.000Z"))
        self.db.commit()
        with self.assertRaisesRegex(hub_local.Refused, "not_yours"):
            self.do("delete_comment", "h1")
        self.me = "admin:1"
        self.do("set_status", "review", "", "готово")
        res = next(c for c in self.thread().values() if c["kind"] == "result")
        self.assertFalse(res["can_edit"])
        for call in (("delete_comment", res["id"]), ("edit_comment", a, "Результат: x")):
            with self.assertRaisesRegex(hub_local.Refused, "result_locked"):
                self.do(*call)
        self.do("delete_comment", a)
        with self.assertRaises(LookupError):
            self.do("edit_comment", a, "ещё")
        self.db.get(HubTask, self.tid).deleted_in = "hub"
        self.db.commit()
        self.assertFalse(any(c["can_edit"] for c in self.thread().values()))

    def test_a_deleted_one_does_not_hide_the_next_new_one(self):
        from app.routers import hub_tasks

        def new(me):
            return hub_tasks.new_comments(self.db, [self.tid], me).get(self.tid, 0)

        a = self.say("раз")
        self.me = "admin:2"
        self.thread()                                        # seen: a
        self.me = "admin:1"
        b = self.say("два")
        self.assertEqual((new("admin:2"), new("admin:3")), (1, 2))
        self.do("delete_comment", b)                         # not seen by admin:2 — their count stays
        self.assertEqual((new("admin:2"), new("admin:3")), (0, 1))
        self.do("delete_comment", a)                         # seen — one fewer
        self.say("три")
        self.assertEqual((new("admin:2"), new("admin:3")), (1, 1))


if __name__ == "__main__":
    unittest.main()
