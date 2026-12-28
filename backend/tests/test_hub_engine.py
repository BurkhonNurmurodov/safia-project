"""The Hub sync engine against a scratch Postgres (`SAFIA_TEST_PG`): an event
saved once, duplicates, 404 / 410, the reads the Hub's pull makes, and our pull."""
import unittest
import uuid
from datetime import datetime, timezone
from unittest import mock

from tests import pg_scratch

T0 = "2026-12-08T08:00:00.000Z"
T1 = "2026-12-08T08:30:00.000Z"
BY = {"name": "Цой Татьяна", "title": "Директор ДКК"}


def task(hub="h1", **kw):
    t = {"ids": {"hub": hub, "partner": None}, "number": "КР-1", "kind": "task", "title": "Проверка",
         "status": "new", "decision": None, "archived": False, "comments": [], "files": [],
         "createdAt": T0, "fieldUpdatedAt": {"title": T0, "status": T0, "archived": T0}}
    t.update(kw)
    return t


def event(type_, data, hub="h1", partner=None, at=T1, eid=None):
    return {"eventId": eid or str(uuid.uuid4()), "type": type_, "origin": "hub", "occurredAt": at,
            "actor": BY, "task": {"hub": hub, "partner": partner}, "data": data}


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class Engine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()
        cls._p = mock.patch("app.services.hub_engine.SessionLocal", cls.pg.Session)
        cls._p.start()

    @classmethod
    def tearDownClass(cls):
        cls._p.stop()
        cls.pg.drop()

    def setUp(self):
        from app import models as m
        with self.pg.Session() as db:
            for t in ("HubSeenEvent", "HubHistory", "HubComment", "HubFile", "HubDecision", "HubMarker",
                      "HubTask", "AppSetting"):
                db.query(getattr(m, t)).delete()
            db.commit()

    def recv(self, ev):
        from app.services import hub_engine
        return hub_engine.receive(ev)

    def test_created_then_updated_then_duplicate(self):
        st, out = self.recv(event("task.created", {"task": task()}))
        self.assertEqual(st, 200, out)
        local = out["localId"]
        upd = event("task.updated", {"changes": {"title": "Новое"}}, partner=local)
        self.assertEqual(self.recv(upd), (200, {"ok": True, "localId": local, "duplicate": False}))
        self.assertEqual(self.recv(upd), (200, {"ok": True, "localId": local, "duplicate": True}))
        # The same task created again (matched by the Hub's id) merges, no second row.
        st, out = self.recv(event("task.created", {"task": task(title="Ещё")}))
        self.assertEqual((st, out["localId"]), (200, local))
        from app.services import hub_engine
        with self.pg.Session() as db:
            st, full = hub_engine.get_one(db, local, "partner")
        self.assertEqual((st, full["title"], full["ids"]), (200, "Новое", {"hub": "h1", "partner": local}))

    def test_country_is_listed_only_once_known(self):
        from app.services import hub_engine
        local = self.recv(event("task.created", {"task": task()}))[1]["localId"]

        def read():
            with self.pg.Session() as db:
                return (hub_engine.get_one(db, local, "partner")[1],
                        hub_engine.list_page(db, None, 200)["tasks"][0]["fieldUpdatedAt"])
        full, fat = read()
        self.assertNotIn("country", full)                    # the Hub has not sent it: not claimed as UZ
        self.assertNotIn("country", fat)
        self.assertEqual(self.recv(event("task.updated", {"changes": {"country": "kz"}}))[0], 200)
        full, fat = read()
        self.assertEqual((full["country"], fat["country"]), ("KZ", T1))
        self.assertEqual(self.recv(event("task.updated", {"changes": {"country": "RU"}}))[0], 400)

    def test_unknown_and_deleted(self):
        st, out = self.recv(event("comment.added", {"comment": {
            "id": str(uuid.uuid4()), "author": {"name": "X"}, "text": "hi", "at": T0}}, hub="nobody"))
        self.assertEqual((st, out["error"]["code"]), (404, "task_unknown"))
        self.recv(event("task.created", {"task": task()}))
        del_ev = event("task.deleted", {"reason": "ошибка"})
        self.assertEqual(self.recv(del_ev)[0], 200)
        self.assertEqual(self.recv(del_ev)[1]["duplicate"], True)          # a retry, not a 410
        st, out = self.recv(event("task.archived", {}))
        self.assertEqual((st, out["error"]["code"]), (410, "task_deleted"))
        from app.services import hub_engine
        with self.pg.Session() as db:
            page = hub_engine.list_page(db, None, 200)
        self.assertEqual([(t["ids"]["hub"], t["deleted"]) for t in page["tasks"]], [("h1", True)])

    def test_invalid_is_400(self):
        st, out = self.recv(event("task.created", {"task": task(kind="memo")}))
        self.assertEqual((st, out["error"]["code"]), (400, "invalid_event"))
        st, _ = self.recv({"type": "task.updated"})
        self.assertEqual(st, 400)

    def test_list_pages_with_cursor(self):
        from app.services import hub_engine
        for i in range(3):
            self.recv(event("task.created", {"task": task(hub=f"h{i}")}, hub=f"h{i}"))
        seen, cursor = [], None
        with self.pg.Session() as db:
            while True:
                page = hub_engine.list_page(db, cursor, 2)
                seen += [t["ids"]["hub"] for t in page["tasks"]]
                cursor = page["nextCursor"]
                if not cursor:
                    break
        self.assertEqual(seen, ["h0", "h1", "h2"])
        with self.pg.Session() as db, self.assertRaises(ValueError):
            hub_engine.list_page(db, "garbage!", 2)

    def test_pull_creates_repairs_and_archives(self):
        from app.services import hub_engine, hub_sync
        from app.web_auth import seal_password
        with self.pg.Session() as db:
            hub_sync._put(db, hub_sync.K_BASE, "https://hub.example/hub/api/partner-sync/v1")
            hub_sync._put(db, hub_sync.K_KEY_OUT, seal_password("k" * 40))
            db.commit()
        self.recv(event("task.created", {"task": task(hub="old")}, hub="old"))
        self.recv(event("task.created", {"task": task(hub="gone")}, hub="gone"))
        hub = {"new": task(hub="new"), "old": task(hub="old", title="Исправлено",
                                                   fieldUpdatedAt={"title": T1, "status": T0, "archived": T0})}

        def fake_call(client, url, key):
            if "/tasks/" in url:
                return hub[url.rsplit("/", 1)[1].split("?")[0]]
            return {"tasks": [
                {"ids": {"hub": "new", "partner": None}, "deleted": False, "fieldUpdatedAt": {}},
                {"ids": {"hub": "old", "partner": None}, "deleted": False,
                 "fieldUpdatedAt": hub["old"]["fieldUpdatedAt"], "commentIds": [], "fileIds": [],
                 "removedFileIds": [], "decisionIds": []},
                {"ids": {"hub": "gone", "partner": None}, "deleted": True, "deletedAt": T1},
            ], "nextCursor": None}

        with mock.patch.object(hub_engine, "_call", fake_call), mock.patch.object(hub_engine, "_alert") as alert:
            rep = hub_engine.pull("test")
        self.assertEqual((rep["ok"], rep["checked"], rep["created"], rep["repaired"], rep["archived"]),
                         (True, 3, 1, 1, 1), rep)
        alert.assert_called_once()
        with self.pg.Session() as db:
            from app.models import HubTask
            self.assertEqual(db.query(HubTask).filter_by(hub_id="old").one().fields["title"], "Исправлено")
            self.assertEqual(db.query(HubTask).filter_by(hub_id="gone").one().deleted_in, "hub")
        # Run again: nothing left to repair, no alert.
        with mock.patch.object(hub_engine, "_call", fake_call), mock.patch.object(hub_engine, "_alert") as alert:
            rep = hub_engine.pull("test")
        self.assertEqual((rep["created"], rep["repaired"], rep["archived"]), (0, 0, 0))
        alert.assert_not_called()


if __name__ == "__main__":
    unittest.main()


class Door(unittest.TestCase):
    """`POST /events` itself — no database: the key check and the engine are stubbed."""

    def setUp(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        from app.routers import hub_sync as r
        app = FastAPI()
        app.include_router(r.ext)
        self.c = TestClient(app)
        self.url = r.hub_sync.OUR_PATH + "/events"
        self._p = [mock.patch.object(r, "_key_refused", return_value=None),
                   mock.patch.object(r.hub_engine, "receive", return_value=(200, {"ok": True, "localId": "7",
                                                                                   "duplicate": False}))]
        for p in self._p:
            p.start()

    def tearDown(self):
        for p in self._p:
            p.stop()

    def test_too_large_bad_json_and_ok(self):
        big = b'{"x":"' + b"a" * (1024 * 1024) + b'"}'
        r = self.c.post(self.url, content=big, headers={"content-type": "application/json"})
        self.assertEqual((r.status_code, r.json()["error"]["code"]), (413, "too_large"))
        r = self.c.post(self.url, content=b"{nope", headers={"content-type": "application/json"})
        self.assertEqual((r.status_code, r.json()["error"]["code"]), (400, "invalid_event"))
        r = self.c.post(self.url, json={"eventId": "x"})
        self.assertEqual((r.status_code, r.json()["localId"]), (200, "7"))
