"""The bot's updates and the test world (app/test_world_bot.py).

`route` sends an update to the test-world child when it comes from an account
acting as a test profile; for everybody else, and while no test plant exists,
it decides nothing and reads nothing. The Postgres half runs with
`SAFIA_TEST_PG` set (tests/pg_scratch.py).
"""
from __future__ import annotations

import unittest
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app import test_world, test_world_bot

TEST_UNIT = test_world.UNIT_ID_FROM
HOLDER, OTHER = 7001, 7002


def _cmd(tid, text="/tasks", uid=1):
    return {"update_id": uid, "message": {"message_id": 1, "date": 0, "text": text,
                                          "from": {"id": tid, "is_bot": False, "first_name": "A"},
                                          "chat": {"id": tid, "type": "private"}}}


def _photo(tid, uid=2):
    return {"update_id": uid, "message": {"message_id": 2, "date": 0, "photo": [],
                                          "from": {"id": tid, "is_bot": False, "first_name": "A"},
                                          "chat": {"id": tid, "type": "private"}}}


def _cb(tid, data, uid=3):
    return {"update_id": uid, "callback_query": {
        "id": "1", "data": data, "chat_instance": "x",
        "from": {"id": tid, "is_bot": False, "first_name": "A"},
        "message": {"message_id": 5, "date": 0, "chat": {"id": tid, "type": "private"}}}}


class InertWithoutTheWorld(unittest.TestCase):
    def test_no_test_plant_reads_nothing(self):
        with mock.patch.object(test_world, "ids", return_value=test_world.EMPTY), \
                mock.patch("app.database.engine") as eng:
            self.assertFalse(test_world_bot.route(_cmd(HOLDER)))
            self.assertFalse(test_world_bot.route(_cb(HOLDER, "lt:menu:12")))
        eng.connect.assert_not_called()

    def test_an_account_without_a_test_profile_reads_nothing(self):
        the = test_world.Ids(plants=(2,), units=(TEST_UNIT,), profiles=(12,), tids=(HOLDER,))
        with mock.patch.object(test_world, "ids", return_value=the), \
                mock.patch("app.database.engine") as eng:
            self.assertFalse(test_world_bot.route(_cmd(OTHER)))
            self.assertFalse(test_world_bot.route(_cb(OTHER, "lt:menu:12")))
            self.assertFalse(test_world_bot.route({"update_id": 9, "my_chat_member": {}}))
        eng.connect.assert_not_called()

    def test_no_holder_at_all_reads_nothing(self):
        the = test_world.Ids(plants=(2,), units=(TEST_UNIT,), profiles=(12,))
        with mock.patch.object(test_world, "ids", return_value=the), \
                mock.patch("app.database.engine") as eng:
            self.assertFalse(test_world_bot.route(_cmd(HOLDER)))
        eng.connect.assert_not_called()

    def test_a_button_names_its_world(self):
        the = test_world.Ids(plants=(2,), units=(TEST_UNIT,), profiles=(12,), tids=(HOLDER,))
        self.assertTrue(test_world_bot._named_record("lt:menu:12", the))
        self.assertTrue(test_world_bot._named_record("lt:task:12c202:4", the))
        self.assertFalse(test_world_bot._named_record("lt:menu:11", the))
        self.assertTrue(test_world_bot._named_record(f"crv:5:{TEST_UNIT}", the))
        self.assertFalse(test_world_bot._named_record("crv:5:101", the))
        self.assertIsNone(test_world_bot._named_record("lt:noop", the))
        self.assertIsNone(test_world_bot._named_record("eq:list:0", the))

    def test_a_broadcast_step_stays_real_without_a_look_at_the_profile(self):
        """22 Dec 2026: Shahzoda Maxmurova holds «Xabarnoma» on a real profile;
        with a test profile active the bot answered /broadcast «press /start»."""
        the = test_world.Ids(plants=(2,), units=(TEST_UNIT,), profiles=(12,), tids=(HOLDER,))
        with mock.patch.object(test_world, "ids", return_value=the), \
                mock.patch("app.database.engine") as eng:
            for t in ("/broadcast", "/broadcast@safia_ims_bot", "/broadcast now"):
                self.assertFalse(test_world_bot.route(_cmd(HOLDER, t)), t)
            self.assertFalse(test_world_bot.route(_cb(HOLDER, "bc:cont")))
            self.assertFalse(test_world_bot.route(_cb(HOLDER, "bc:cancel")))
        eng.connect.assert_not_called()


class BroadcastPickerStaysReal(unittest.TestCase):
    """The recipient list and the send of the bot's /broadcast run in the real
    process whichever profile the token names; nothing else of it does."""

    def _forwarded(self, method, path, query=b"", role="leader", unit=TEST_UNIT):
        import asyncio
        from app import test_world_proc as twp
        the = test_world.Ids(plants=(2,), units=(TEST_UNIT,), profiles=(12,), tids=(HOLDER,))
        app, fwd = mock.AsyncMock(), mock.AsyncMock()
        scope = {"type": "http", "method": method, "path": path, "query_string": query, "headers": []}
        claims = {"sub": str(HOLDER), "role": role, "role_id": unit}

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}
        with mock.patch.object(test_world, "ids", return_value=the), \
                mock.patch.object(twp, "_claims", return_value=claims), \
                mock.patch.object(twp, "_forward", fwd):
            asyncio.run(twp.TestWorldMiddleware(app)(scope, receive, mock.AsyncMock()))
        self.assertEqual(app.await_count + fwd.await_count, 1)
        return fwd.await_count == 1

    def test_only_the_bots_picker(self):
        self.assertFalse(self._forwarded("GET", "/api/broadcast/recipients", b"bot=1"))
        self.assertFalse(self._forwarded("POST", "/api/broadcast/send-draft"))
        # the «Xabarnoma» tab under a test profile: the test world's, as before
        self.assertTrue(self._forwarded("GET", "/api/broadcast/recipients"))
        self.assertTrue(self._forwarded("POST", "/api/broadcast/send"))
        self.assertTrue(self._forwarded("GET", "/api/broadcast/history"))
        self.assertTrue(self._forwarded("GET", "/api/tasks", b"bot=1"))
        self.assertFalse(self._forwarded("GET", "/api/tasks", unit=101))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class RoutesByTheActingProfile(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()
        from app.models import Factory, Manager, RoleProfile, TelegramUser, TelegramUserRole
        db = cls.pg.Session()
        try:
            with test_world.using(test_world.ALL):
                db.add_all([Factory(id=1, code="UCH", name_ru="Uchtepa"),
                            Factory(id=2, code=test_world.PLANT_CODE, name_ru="Test", is_test=True)])
                db.flush()
                db.add_all([Manager(id=101, name="Real Brigadir", factory_id=1, shift=1),
                            Manager(id=TEST_UNIT, name="Test Brigadir", factory_id=2, shift=1)])
                db.flush()
                db.add_all([RoleProfile(id=11, role="leader", name="Real Lider", manager_id=101),
                            RoleProfile(id=12, role="leader", name="Test Lider", manager_id=TEST_UNIT)])
                db.add_all([TelegramUser(telegram_id=HOLDER, full_name="Holder", role="leader"),
                            TelegramUser(telegram_id=OTHER, full_name="Other", role="leader")])
                db.add_all([
                    TelegramUserRole(id=1, telegram_id=HOLDER, role="leader", role_id=101,
                                     full_name="Real Lider", status="approved"),
                    TelegramUserRole(id=2, telegram_id=HOLDER, role="leader", role_id=TEST_UNIT,
                                     full_name="Test Lider", status="approved"),
                    TelegramUserRole(id=3, telegram_id=OTHER, role="leader", role_id=101,
                                     full_name="Real Lider", status="approved"),
                ])
                db.commit()
        finally:
            db.close()
        cls._engine = mock.patch("app.database.engine", cls.pg.engine)
        cls._engine.start()
        from app import telegram_bot
        cls._sessions = mock.patch.object(telegram_bot, "SessionLocal", cls.pg.Session)
        cls._sessions.start()
        test_world.invalidate()

    @classmethod
    def tearDownClass(cls):
        cls._sessions.stop()
        cls._engine.stop()
        test_world.invalidate()
        cls.pg.drop()

    def setUp(self):
        test_world.ids(force=True)
        self._sql("DELETE FROM leader_task_captures")
        self._sql("DELETE FROM broadcast_drafts")

    def _sql(self, q, **kw):
        from sqlalchemy import text
        with self.pg.engine.begin() as c:
            return c.execute(text(q), kw)

    def _active(self, ref):
        self._sql("UPDATE telegram_users SET active_role_ref = :r WHERE telegram_id = :t",
                  r=ref, t=HOLDER)

    def _capture(self, leader_id):
        self._sql("INSERT INTO leader_task_captures (telegram_id, stage, leader_id, task_id, chat_id,"
                  " min_media, media) VALUES (:t, 'photos', :l, 1, :t, 1, '[]')",
                  t=HOLDER, l=leader_id)

    def test_holder_is_known(self):
        self.assertEqual(test_world.ids().tids, (HOLDER,))

    def test_active_test_profile_goes_to_the_child(self):
        self._active(2)
        self.assertTrue(test_world_bot.route(_cmd(HOLDER)))
        self.assertTrue(test_world_bot.route(_cb(HOLDER, "eq:list:0")))
        self.assertTrue(test_world_bot.route(_photo(HOLDER)))

    def test_switched_back_stays_real(self):
        self._active(1)
        self.assertFalse(test_world_bot.route(_cmd(HOLDER)))
        self.assertFalse(test_world_bot.route(_photo(HOLDER)))
        self.assertFalse(test_world_bot.route(_cb(OTHER, "lt:menu:12")))

    def test_no_active_ref_reads_the_first_profile(self):
        self._active(None)
        self.assertFalse(test_world_bot.route(_cmd(HOLDER)))

    def test_an_admin_on_the_admin_identity_stays_real(self):
        self._sql("INSERT INTO admins (telegram_id) VALUES (:t)", t=HOLDER)
        try:
            self._active(0)                      # routers/auth.py ADMIN_ROLE_REF
            self.assertFalse(test_world_bot.route(_cmd(HOLDER)))
            self._active(2)
            self.assertTrue(test_world_bot.route(_cmd(HOLDER)))
        finally:
            self._sql("DELETE FROM admins WHERE telegram_id = :t", t=HOLDER)

    def test_a_test_button_goes_to_the_child_after_switching_back(self):
        self._active(1)
        self.assertTrue(test_world_bot.route(_cb(HOLDER, "lt:menu:12")))
        self.assertTrue(test_world_bot.route(_cb(HOLDER, f"crv:4:{TEST_UNIT}")))
        self._active(2)
        self.assertFalse(test_world_bot.route(_cb(HOLDER, "lt:menu:11")))

    def test_a_signin_button_follows_its_profile(self):
        self._active(1)
        self._sql("INSERT INTO signin_requests (id, kind, profile_key, state) VALUES"
                  " (501, 'reset', 'leader:12', 'pending'), (502, 'newdev', 'leader:11', 'pending')")
        try:
            self.assertTrue(test_world_bot.route(_cb(HOLDER, "fr:y:501")))
            self.assertTrue(test_world_bot.route(_cb(HOLDER, "nm:501")))
            self._active(2)
            self.assertFalse(test_world_bot.route(_cb(HOLDER, "nm:502")))
            self.assertTrue(test_world_bot.route(_cb(HOLDER, "nm:999")))  # unknown → active
        finally:
            self._sql("DELETE FROM signin_requests")

    def test_photos_follow_the_open_capture(self):
        self._active(1)
        self._capture(12)
        self.assertTrue(test_world_bot.route(_photo(HOLDER)))
        self._sql("DELETE FROM leader_task_captures")
        self._active(2)
        self._capture(11)
        self.assertFalse(test_world_bot.route(_photo(HOLDER)))

    def _draft(self, status, minutes_old=0):
        self._sql("DELETE FROM broadcast_drafts")
        self._sql("INSERT INTO broadcast_drafts (admin_telegram_id, token, from_chat_id, message_ids,"
                  " status, updated_at) VALUES (:t, 'tok', :t, '[]', :s,"
                  " now() - make_interval(mins => :m))", t=HOLDER, s=status, m=minutes_old)

    def test_the_message_of_an_open_broadcast_stays_real(self):
        self._active(2)
        self._draft("awaiting_message")
        self.assertFalse(test_world_bot.route(_photo(HOLDER)))
        self.assertFalse(test_world_bot.route(_cmd(HOLDER, "Ertaga yig'ilish")))
        self._draft("awaiting_continue")
        self.assertFalse(test_world_bot.route(_photo(HOLDER)))
        self.assertTrue(test_world_bot.route(_cmd(HOLDER, "/tasks")))     # its own command
        self._draft("awaiting_recipients")                                # picked: composing is over
        self.assertTrue(test_world_bot.route(_photo(HOLDER)))
        self._draft("awaiting_message", minutes_old=31)                   # abandoned
        self.assertTrue(test_world_bot.route(_photo(HOLDER)))

    def test_a_broadcast_leaves_the_open_capture_alone(self):
        self._active(2)
        self._capture(12)
        self._draft("awaiting_message")
        self.assertFalse(test_world_bot.route(_cmd(HOLDER, "/broadcast")))
        self.assertFalse(test_world_bot.route(_photo(HOLDER)))
        self.assertEqual(self._sql("SELECT count(*) FROM leader_task_captures").scalar(), 1)

    def test_the_grant_on_a_real_profile_counts_while_a_test_one_is_active(self):
        """The whole of 22 Dec: the grant sits on the real profile, the test
        leader is active — the real process says yes, the child could not."""
        from app import telegram_bot as tb
        from app.capabilities import tab_cap
        self._active(2)
        self._sql("UPDATE telegram_user_roles SET profile_key = 'leader:11' WHERE id = 1")
        self._sql("INSERT INTO profile_permissions (profile_key, capability, scope, mode)"
                  " VALUES ('leader:11', :c, 'all', 'grant')", c=tab_cap("broadcast"))
        try:
            self.assertFalse(test_world_bot.route(_cmd(HOLDER, "/broadcast")))
            with test_world.using(test_world.REAL):
                self.assertTrue(tb._may_broadcast(HOLDER))
            with test_world.using(test_world.TEST):
                self.assertFalse(tb._may_broadcast(HOLDER))
        finally:
            self._sql("DELETE FROM profile_permissions")
            self._sql("UPDATE telegram_user_roles SET profile_key = NULL WHERE id = 1")

    def test_the_other_world_drops_the_open_capture(self):
        self._active(1)
        self._capture(12)
        self.assertFalse(test_world_bot.route(_cmd(HOLDER)))       # /tasks in the real world
        n = self._sql("SELECT count(*) FROM leader_task_captures").scalar()
        self.assertEqual(n, 0)
        self._capture(12)
        self.assertTrue(test_world_bot.route(_cb(HOLDER, "lt:menu:12")))  # the same world keeps it
        n = self._sql("SELECT count(*) FROM leader_task_captures").scalar()
        self.assertEqual(n, 1)


if __name__ == "__main__":
    unittest.main()
