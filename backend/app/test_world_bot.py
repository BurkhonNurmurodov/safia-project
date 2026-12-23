"""Which world a bot update belongs to (docs/test-profiles.md).

The bot's chat — commands, buttons under a message, the photos and reasons a
checklist capture waits for — is handled by the webhook (routers/webhook.py) in
the REAL process, where the test plant is hidden. An update from an account
acting as a test profile is therefore handed whole to the test-world child
(app/test_world_proc.py, mode ``test``), which handles it with the same code on
the test data and replies through its outbound guard (Telegram only to accounts
holding a test profile).

:func:`route` decides, in this order — the first rule that speaks wins:

0. **What only the real world has, whichever profile is active** (2026-12-22):

   - a broadcast — the /broadcast command, its ``bc:`` buttons, and a message
     while its draft is being composed. It goes to real people by a grant the
     person holds on a REAL profile, which the child cannot see — there the
     command answered «press /start». The recipient picker and its send stay in
     the real process too (``test_world_proc._bot_broadcast``);
   - the admins' other commands (:data:`REAL_COMMANDS`) and the buttons of
     :data:`REAL_BUTTONS`, whose subject belongs to no profile;
   - a registration's two reply buttons (the form sent back, the contact
     shared): a test profile is attached by an admin, never registered for.
1. **A button that names its record** goes to the world that record lives in,
   whichever profile is active now — a card the child sent stays the test
   world's after the person switches back, and a real card (an approval, a
   container request) stays real while the test profile is active. ``lt:``
   carries the leader PROFILE, ``crv:`` and ``fc:`` the UNIT, ``eq:`` the
   child's own mark (:data:`MARK` — a list of machines names no record); the
   rest a row id (:data:`ROWS`), read for the columns that hide the row.
2. **A message while a checklist capture is open** (``leader_task_captures``,
   one row per account — the photos, the reason, the camera prompt): the world
   of the capture's leader profile, so the photos land where the flow began.
3. **A message typed while a registration waits for its contact** — the
   number written instead of the button pressed: real, like the registration.
4. **Otherwise the account's ACTIVE profile** (``telegram_users.active_role_ref``,
   what the mini app's switcher sets; an admin's unmatched ref is the admin
   identity, anybody else's the first approved profile — routers/auth.py):
   a test profile → the child.

**A new button or command must be placed in one of these** —
``tests/test_test_world_bot.py`` reads every one the bot answers and fails on
one that is not.

An account holding no test profile is decided from :func:`test_world.ids`
alone, without a query, and everything is inert while no test plant exists.

**One account, one capture row.** The capture is keyed by the Telegram account
but tied to a leader profile, so each world sees only its own: a flow begun in
one world and abandoned for the other would leave a row the second world can
neither see nor replace (its insert would collide on the key). So an update that
goes to the OTHER world than the open capture's drops that capture first — the
same thing a fresh /tasks does to a half-done capture. A button outside the
checklist (``lt:``) opens no capture and drops none: approving a card must not
cost anybody the photos they are in the middle of sending.
"""
from __future__ import annotations

import logging

from sqlalchemy import text
from telebot.util import extract_command

from app import test_world

log = logging.getLogger("app.test_world")

# Commands about the real world only: /broadcast, and the admins' own — the
# registrations waiting, claiming an admin profile, the ops door, and two that
# send an admin real people's lists to look at.
REAL_COMMANDS = frozenset({"broadcast", "pending", "adminreg", "opsdoor", "medtest", "examtest", "buttontest"})

# Buttons whose subject belongs to no profile, so to no test one: the broadcast,
# the sign-in guard's alert to an admin, the ops door, claiming an admin
# profile, the language picked at sign-up, and three one-off operator cards.
REAL_BUTTONS = frozenset({"bc", "sg", "oq", "areg", "lang", "pn", "acr", "mrr"})

# Buttons naming a row: prefix → (table, column, the reference's field in the
# data). An approval card is «ap:<kind>:<a|r>:<ref>» (approvals._KIND_CODE, and
# «reg», a registration).
ROWS = {
    "fr": ("signin_requests", "id", 2),
    "nm": ("signin_requests", "id", 1),
    "lp": ("leader_late_proofs", "id", 2),
    "ad": ("leader_ai_disputes", "id", 2),
    "cac": ("container_requests", "id", 1),
    "fa": ("forecast_call_notices", "id", 2),
    "ap:reg": ("telegram_user_roles", "id", 3),
    "ap:er": ("edit_requests", "id", 3),
    "ap:eb": ("edit_requests", "batch_id", 3),
    "ap:hr": ("hr_documents", "id", 3),
    "ap:lv": ("live_documents", "id", 3),
    "ap:lb": ("live_deletions", "batch_id", 3),
    "ap:ll": ("leader_late_requests", "id", 3),
    "ap:ld": ("leader_ai_disputes", "id", 3),
}

# The last field of an «eq:» button sent by the child.
MARK = "t"


def mark() -> str:
    """What a button that names no record adds to its data: nothing in the real
    world, ``:t`` in the test one."""
    return f":{MARK}" if test_world.mode() == test_world.TEST else ""


def _sender(update: dict) -> tuple[int | None, str, str | None]:
    """(account, kind, data): kind is ``callback`` · ``command`` · ``signup``
    (a registration's form or contact) · ``message`` · ``other``; data the
    callback's data or the message text."""
    cq = update.get("callback_query")
    if isinstance(cq, dict):
        return _int((cq.get("from") or {}).get("id")), "callback", cq.get("data") or ""
    msg = update.get("message") or update.get("edited_message")
    if isinstance(msg, dict):
        tid = _int((msg.get("from") or {}).get("id"))
        body = msg.get("text") or ""
        if msg.get("contact") or msg.get("web_app_data"):
            return tid, "signup", body
        return tid, ("command" if body.startswith("/") else "message"), body
    return None, "other", None


def _int(v) -> int | None:
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _role_is_test(role, role_id, key, the: test_world.Ids) -> bool:
    """A telegram_user_roles row's world: a leader's / brigadir's ``role_id``
    is the UNIT, any other role is tied by its profile key."""
    return ((role in ("supervisor", "leader") and role_id in the.units)
            or (key is not None and key in the.keys))


def _row_is_test(c, table: str, column: str, ref, the: test_world.Ids) -> bool | None:
    """One row's world, by the very columns that hide it (`test_world.links`);
    None when there is no such row."""
    if table == "telegram_user_roles":
        row = c.execute(text("SELECT role, role_id, profile_key FROM telegram_user_roles"
                             f" WHERE {column} = :r"), {"r": ref}).first()
        return None if row is None else _role_is_test(*row, the)
    ties = [(name, kind) for name, kind in test_world.links()[table] if kind != "emp"]
    row = c.execute(text(f"SELECT {', '.join(n for n, _ in ties)} FROM {table}"
                         f" WHERE {column} = :r LIMIT 1"), {"r": ref}).first()
    if row is None:
        return None
    return any(v is not None and v in the.of(kind) for v, (_, kind) in zip(row, ties))


def _named_record(data: str, the: test_world.Ids, c=None) -> bool | None:
    """True / False when a button's data names a test / real record, None when
    it names none this module can read. ``c`` (a connection) is needed only for
    the buttons of :data:`ROWS`, whose record is a row."""
    parts = (data or "").split(":")
    head = parts[0]
    if head == "eq":
        return parts[-1] == MARK
    if head == "lt" and len(parts) > 2:
        pid = _int(parts[2].partition("c")[0])
        return None if pid is None else pid in the.profiles
    if (head == "crv" and len(parts) > 2) or (head == "fc" and len(parts) > 1):
        unit = _int(parts[2] if head == "crv" else parts[1])
        return None if unit is None else unit in the.units
    row = ROWS.get(":".join(parts[:2]) if head == "ap" else head)
    if row is None or c is None or len(parts) <= row[2]:
        return None
    table, column, at = row
    ref = _int(parts[at]) if column == "id" else parts[at]
    return None if ref is None else _row_is_test(c, table, column, ref, the)


def _active_is_test(c, tid: int, the: test_world.Ids) -> bool:
    ref = c.execute(text("SELECT active_role_ref FROM telegram_users WHERE telegram_id = :t"),
                    {"t": tid}).scalar()
    rows = c.execute(text(
        "SELECT id, role, role_id, profile_key FROM telegram_user_roles"
        " WHERE telegram_id = :t AND status = 'approved' ORDER BY id"), {"t": tid}).all()
    if not rows:
        return False
    row = next((r for r in rows if r[0] == ref), None)
    if row is None:
        # An admin's unmatched ref is the admin identity (routers/auth.py,
        # ADMIN_ROLE_REF); anybody else's is their first approved profile.
        if c.execute(text("SELECT 1 FROM admins WHERE telegram_id = :t"), {"t": tid}).first():
            return False
        row = rows[0]
    return _role_is_test(row[1], row[2], row[3], the)


def _only_real(tid: int, kind: str, data: str) -> bool:
    """Is this update one only the real world has (rule 0)? A message is a
    step of /broadcast while a draft is being composed — before an open
    checklist capture, the order the bot's own handlers claim it in
    (`telegram_bot._broadcast_capture`)."""
    if kind == "signup":
        return True
    if kind == "command":
        return extract_command(data) in REAL_COMMANDS
    if kind == "callback":
        return data.split(":", 1)[0] in REAL_BUTTONS
    from app.telegram_bot import _bc_active
    return _bc_active(tid)


def _contact_awaited(tid: int) -> bool:
    """Is a registration of this account parked at «share your contact»?"""
    from app.telegram_bot import _awaiting_contact
    with test_world.using(test_world.REAL):
        return _awaiting_contact(tid)


def route(update: dict) -> bool:
    """Does this update belong to the test-world child? Read in mode ``all``;
    never raises (a failure answers False — the real process handles it as it
    always did)."""
    the = test_world.ids()
    if not the or not the.tids:
        return False
    tid, kind, data = _sender(update)
    if tid is None or tid not in the.tids or kind == "other":
        return False
    try:
        if _only_real(tid, kind, data):
            return False
        from app.database import engine
        with test_world.using(test_world.ALL), engine.connect() as c:
            cap = c.execute(text("SELECT leader_id FROM leader_task_captures"
                                 " WHERE telegram_id = :t"), {"t": tid}).first()
            cap_test = None if cap is None else (cap[0] in the.profiles)
            named = _named_record(data, the, c) if kind == "callback" else None
            if named is not None:
                to_test = named
            elif kind == "message" and cap_test is not None:
                to_test = cap_test
            else:
                to_test = _active_is_test(c, tid, the) and not (
                    kind == "message" and _contact_awaited(tid))
            if (cap_test is not None and cap_test != to_test
                    and (kind != "callback" or data.startswith("lt:"))):
                c.execute(text("DELETE FROM leader_task_captures WHERE telegram_id = :t"),
                          {"t": tid})
                c.commit()
                log.info("TEST-WORLD bot: %s's open capture dropped (it was the %s world's)",
                         tid, "test" if cap_test else "real")
        return to_test
    except Exception:  # noqa: BLE001 — never stand in a real update's way
        log.exception("TEST-WORLD bot route failed for %s", tid)
        return False
