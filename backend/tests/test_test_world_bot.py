"""The bot's updates and the test world (app/test_world_bot.py).

`route` sends an update to the test-world child when it comes from an account
acting as a test profile; for everybody else, and while no test plant exists,
it decides nothing and reads nothing. The Postgres half runs with
`SAFIA_TEST_PG` set (tests/pg_scratch.py).
"""
from __future__ import annotations

import pathlib
import re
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
        self.assertTrue(test_world_bot._named_record(f"fc:{TEST_UNIT}:-", the))
        self.assertFalse(test_world_bot._named_record("fc:101:2026-12-23", the))
        # a list of machines names no record: the child marks its own
        self.assertTrue(test_world_bot._named_record("eq:list:0:t", the))
        self.assertTrue(test_world_bot._named_record("eq:new:t", the))
        self.assertFalse(test_world_bot._named_record("eq:list:0", the))
        self.assertFalse(test_world_bot._named_record("eq:new", the))

    def test_the_child_marks_its_equipment_buttons(self):
        from app.services import equipment_clean_chat as chat
        items = [{"id": i, "shift": 1, "round": 1, "rounds": [1], "status": "none", "name": f"M{i:02d}"}
                 for i in range(chat.PER_PAGE + 1)]

        def sent():
            _, kb = chat.render(items, "uz")
            rows = kb.keyboard + chat.reminder_kb([("M", 1, 1)], "uz").keyboard
            return [b.callback_data for r in rows for b in r if getattr(b, "callback_data", None)]
        with test_world.using(test_world.REAL):
            self.assertEqual(sent(), ["eq:list:1", "eq:list:0", "eq:new"])
        with test_world.using(test_world.TEST):
            self.assertEqual(sent(), ["eq:list:1:t", "eq:list:0:t", "eq:new:t"])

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

    def test_the_admins_commands_stay_real(self):
        """/pending said «no requests waiting» while one was."""
        the = test_world.Ids(plants=(2,), units=(TEST_UNIT,), profiles=(12,), tids=(HOLDER,))
        with mock.patch.object(test_world, "ids", return_value=the), \
                mock.patch("app.database.engine") as eng:
            for t in ("/pending", "/pending@safia_ims_bot", "/adminreg", "/opsdoor", "/medtest", "/buttontest"):
                self.assertFalse(test_world_bot.route(_cmd(HOLDER, t)), t)
        eng.connect.assert_not_called()

    def test_what_belongs_to_no_profile_stays_real(self):
        the = test_world.Ids(plants=(2,), units=(TEST_UNIT,), profiles=(12,), tids=(HOLDER,))
        with mock.patch.object(test_world, "ids", return_value=the), \
                mock.patch("app.database.engine") as eng:
            for d in ("oq:a:abc", "oq:door:off", "sg:b:4", "areg:3", "lang:ru",
                      "pn:all", "acr:apply:1", "mrr:all:1"):
                self.assertFalse(test_world_bot.route(_cb(HOLDER, d)), d)
            for part in ({"contact": {"phone_number": "998", "user_id": HOLDER}},
                         {"web_app_data": {"data": "{}", "button_text": "x"}}):
                up = _photo(HOLDER)
                up["message"].update(part)
                self.assertFalse(test_world_bot.route(up), part)
        eng.connect.assert_not_called()


class EveryButtonIsPlaced(unittest.TestCase):
    """A button this module does not know follows the active profile — the bug
    of 22 Dec 2026 (an approval card answered «already reviewed» and nothing
    was approved). So a new one must be placed: REAL_BUTTONS, ROWS, or a rule of
    its own in `_named_record`."""

    def test_every_prefix_the_bot_answers(self):
        app = pathlib.Path(test_world_bot.__file__).parent
        answered = set()
        for f in app.rglob("*.py"):
            for line in re.findall(r"@bot\.callback_query_handler\((.*)\)", f.read_text(encoding="utf-8")):
                found = (re.findall(r'startswith\("(\w+):"\)', line)
                         or re.findall(r'"(\w+)"', line.partition(" in (")[2]))
                self.assertTrue(found, f"{f.name}: cannot read the prefix of {line}")
                answered.update(found)
        self.assertGreaterEqual(len(answered), 18)
        placed = (test_world_bot.REAL_BUTTONS | {k.partition(":")[0] for k in test_world_bot.ROWS}
                  | {"lt", "crv", "fc", "eq"})
        self.assertEqual(answered, placed)

    def test_every_command_the_bot_answers(self):
        """Real only, or one a leader / brigadir uses as the profile they are on."""
        by_profile = {"start", "register", "android", "tasks", "uskunalar", "ojidaniya", "forecast"}
        app = pathlib.Path(test_world_bot.__file__).parent
        answered = set()
        for f in app.rglob("*.py"):
            for cmds in re.findall(r"message_handler\(commands=\[(.*?)\]", f.read_text(encoding="utf-8")):
                answered.update(re.findall(r'"(\w+)"', cmds))
        self.assertEqual(answered, test_world_bot.REAL_COMMANDS | by_profile)

    def test_every_approval_kind(self):
        from app.approvals import _CODE_KIND
        self.assertEqual({k[3:] for k in test_world_bot.ROWS if k.startswith("ap:")},
                         set(_CODE_KIND) | {"reg"})

    def test_every_row_can_tell_its_world(self):
        for table, column, _ in test_world_bot.ROWS.values():
            ties = [k for _, k in test_world.links()[table] if k != "emp"]
            self.assertTrue(ties, table)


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
        for t in ("/tasks", "/start", "/uskunalar", "/ojidaniya", "/forecast", "/register", "/pendings"):
            self.assertTrue(test_world_bot.route(_cmd(HOLDER, t)), t)
        self.assertTrue(test_world_bot.route(_cb(HOLDER, "lt:noop")))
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

    # what a button's data starts with → the column tying the row it names to a
    # world, and that column's value on a real row and on a test one
    _TIED = {
        "lp:ok": ("leader_id", 11, 12),
        "ad:ok": ("leader_id", 11, 12),
        "cac": ("created_key", "guest:5", "leader:12"),
        "fa:ok": ("manager_id", 101, TEST_UNIT),
        "fr:y": ("profile_key", "leader:11", "leader:12"),
        "nm": ("profile_key", "leader:11", "leader:12"),
        "ap:reg:a": ("role_id", 101, TEST_UNIT),
        "ap:er:a": ("manager_id", 101, TEST_UNIT),
        "ap:eb:r": ("manager_id", 101, TEST_UNIT),
        "ap:hr:a": ("manager_id", 101, TEST_UNIT),
        "ap:lv:a": ("manager_id", 101, TEST_UNIT),
        "ap:lb:r": ("manager_id", 101, TEST_UNIT),
        "ap:ll:a": ("leader_profile_id", 11, 12),
        "ap:ld:a": ("leader_id", 11, 12),
    }

    def _put(self, table, **vals):
        """One row, every other required column filled with something."""
        from app.database import Base
        from sqlalchemy import Boolean, Date, DateTime, Integer
        for col in Base.metadata.tables[table].columns:
            if col.nullable or col.name in vals or col.server_default is not None:
                continue
            t = col.type
            vals[col.name] = (False if isinstance(t, Boolean) else 1 if isinstance(t, Integer)
                              else "2026-12-21" if isinstance(t, (Date, DateTime))
                              else "{}" if "JSON" in str(t) else "x")
        self._sql(f"INSERT INTO {table} ({', '.join(vals)}) VALUES ({', '.join(':' + k for k in vals)})", **vals)

    def test_a_card_goes_where_its_record_lives(self):
        """Whichever profile is active: a real approval is decided on the real
        side, a card of the test world on the test side."""
        key = {d: ":".join(d.split(":")[:2 if d.startswith("ap:") else 1]) for d in self._TIED}
        self.assertEqual(set(key.values()), set(test_world_bot.ROWS))         # none left out
        own = {"leader_late_proofs": "day_id", "leader_ai_disputes": "ref"}   # unique per row
        for ref in (900, 901):
            self._put("leader_task_days", id=ref, leader_id=11, date=f"2026-12-{ref - 880}")
        self.addCleanup(self._sql, "DELETE FROM leader_task_days WHERE id IN (900, 901)")
        for start, (tie, real, test) in self._TIED.items():
            table, column, _ = test_world_bot.ROWS[key[start]]
            try:
                for ref, val, is_test in ((900, real, False), (901, test, True)):
                    row = {"id": ref, tie: val}
                    if column != "id":
                        row[column] = f"b{ref}"
                    if table in own:
                        row[own[table]] = ref
                    if table == "telegram_user_roles":
                        row["role"] = "leader"
                    self._put(table, **row)
                    data = f"{start}:{row[column]}"
                    for active in (1, 2):
                        self._active(active)
                        self.assertIs(test_world_bot.route(_cb(HOLDER, data)), is_test, (data, active))
                self._active(2)
                self.assertTrue(test_world_bot.route(_cb(HOLDER, f"{start}:999")), start)  # gone → active
            finally:
                self._sql(f"DELETE FROM {table} WHERE id IN (900, 901)")

    def test_a_card_costs_nobody_their_open_capture(self):
        self._active(2)
        self._capture(12)
        self._put("edit_requests", id=900, manager_id=101)
        try:
            self.assertFalse(test_world_bot.route(_cb(HOLDER, "ap:er:a:900")))
            self.assertFalse(test_world_bot.route(_cb(HOLDER, "eq:new")))
            self.assertEqual(self._sql("SELECT count(*) FROM leader_task_captures").scalar(), 1)
            self.assertTrue(test_world_bot.route(_photo(HOLDER)))     # the photos still land there
        finally:
            self._sql("DELETE FROM edit_requests WHERE id = 900")

    def test_a_number_typed_for_a_registration_stays_real(self):
        self._active(2)
        self._sql("INSERT INTO telegram_user_roles (id, telegram_id, role, role_id, full_name, status)"
                  " VALUES (900, :t, 'admin', 3, 'Free Admin', 'pending')", t=HOLDER)
        try:
            self.assertFalse(test_world_bot.route(_cmd(HOLDER, "901234567")))
            self.assertTrue(test_world_bot.route(_cmd(HOLDER, "/tasks")))
            self._capture(12)                                         # a checklist reason comes first
            self.assertTrue(test_world_bot.route(_cmd(HOLDER, "sabab")))
            self._sql("DELETE FROM leader_task_captures")
            self._sql("UPDATE telegram_users SET phone = '+1' WHERE telegram_id = :t", t=HOLDER)
            self.assertTrue(test_world_bot.route(_cmd(HOLDER, "901234567")))
        finally:
            self._sql("DELETE FROM telegram_user_roles WHERE id = 900")
            self._sql("UPDATE telegram_users SET phone = NULL WHERE telegram_id = :t", t=HOLDER)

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
