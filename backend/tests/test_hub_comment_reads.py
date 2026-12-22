"""«Izohlar» on «Hub vazifalari»: a comment is new until the profile opens the
thread, one's own never, one saved before `added_at` was kept never."""
import unittest
from unittest import mock

from tests import pg_scratch


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class CommentReads(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_new_until_opened(self):
        from app.models import HubComment, HubTask
        from app.routers import hub_tasks as r
        with self.pg.Session() as db:
            task = HubTask(kind="task", origin="hub", created_wire="2026-12-08T00:00:00.000Z", fields={}, fat={})
            db.add(task)
            db.flush()
            tid = task.id

            def add(n, author, **kw):
                db.add(HubComment(id=f"c{n}", task_id=tid, author=author, text="x", at="2026-12-08T00:00:00.000Z", **kw))
                db.commit()

            def new(me):
                return r.new_comments(db, [tid], me).get(tid, 0)

            def read(me, **claims):
                with mock.patch.object(r, "viewer_profile_key", return_value=me):
                    return r.get_comments(tid, db, claims)

            add(1, {"name": "Old"})
            db.query(HubComment).update({"added_at": None})
            db.commit()
            self.assertEqual(new("admin:1"), 0)                    # here before the count began
            add(2, {"name": "Hub"})
            add(3, {"name": "Me", "key": "admin:1"})
            self.assertEqual((new("admin:1"), new("admin:2"), new(None)), (1, 2, 0))
            read("admin:1", imp=9)                                 # somebody looking in as them
            self.assertEqual(new("admin:1"), 1)
            self.assertEqual(len(read("admin:1")), 3)
            read("admin:1")
            self.assertEqual((new("admin:1"), new("admin:2")), (0, 2))
            add(4, {"name": "Me", "key": "admin:1"})
            self.assertEqual(new("admin:1"), 0)
            add(5, {"name": "Hub"})                                # dated in the past, arrived now
            self.assertEqual(new("admin:1"), 1)
            r.mark_seen(db, tid, "admin:1", 2)
            r.mark_seen(db, tid, "admin:1", 1)                     # a slower second tab
            self.assertEqual(new("admin:1"), 0)


if __name__ == "__main__":
    unittest.main()
