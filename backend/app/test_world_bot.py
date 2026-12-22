"""Which world a bot update belongs to (docs/test-profiles.md).

The bot's chat — commands, buttons under a message, the photos and reasons a
checklist capture waits for — is handled by the webhook (routers/webhook.py) in
the REAL process, where the test plant is hidden. An update from an account
acting as a test profile is therefore handed whole to the test-world child
(app/test_world_proc.py, mode ``test``), which handles it with the same code on
the test data and replies through its outbound guard (Telegram only to accounts
holding a test profile).

:func:`route` decides, in this order — the first rule that speaks wins:

0. **A broadcast is the real world's, whichever profile is active**
   (2026-12-22): the /broadcast command, its ``bc:`` buttons, and a message
   while its draft is being composed. It goes to real people by a grant the
   person holds on a REAL profile, which the child cannot see — there the
   command answered «press /start». The recipient picker and its send stay in
   the real process too (``test_world_proc._bot_broadcast``).
1. **A button that names its record.** Every ``lt:`` button (the checklist)
   carries the leader PROFILE id in its third field, and the containers'
   «Hammasi keldi» (``crv:<request>:<unit>``) its brigadir UNIT: such a button
   goes to the world that record lives in, whichever profile is active now — a
   card the child sent stays the test world's after the person switches back,
   and an old real card stays real while the test profile is active. The
   browser sign-in's «was it you?» / «Men emas» (``fr:`` / ``nm:``) name a
   ``signin_requests`` row, read for its profile key.
2. **A message while a checklist capture is open** (``leader_task_captures``,
   one row per account — the photos, the reason, the camera prompt): the world
   of the capture's leader profile, so the photos land where the flow began.
3. **Otherwise the account's ACTIVE profile** (``telegram_users.active_role_ref``,
   what the mini app's switcher sets; an admin's unmatched ref is the admin
   identity, anybody else's the first approved profile — routers/auth.py):
   a test profile → the child.

An account holding no test profile is decided from :func:`test_world.ids`
alone, without a query, and everything is inert while no test plant exists.

**One account, one capture row.** The capture is keyed by the Telegram account
but tied to a leader profile, so each world sees only its own: a flow begun in
one world and abandoned for the other would leave a row the second world can
neither see nor replace (its insert would collide on the key). So an update that
goes to the OTHER world than the open capture's drops that capture first — the
same thing a fresh /tasks does to a half-done capture.
"""
from __future__ import annotations

import logging

from sqlalchemy import text
from telebot.util import extract_command

from app import test_world

log = logging.getLogger("app.test_world")


def _sender(update: dict) -> tuple[int | None, str, str | None]:
    """(account, kind, data): kind is ``callback`` · ``command`` · ``message``
    · ``other``; data the callback's data or the message text."""
    cq = update.get("callback_query")
    if isinstance(cq, dict):
        return _int((cq.get("from") or {}).get("id")), "callback", cq.get("data") or ""
    msg = update.get("message") or update.get("edited_message")
    if isinstance(msg, dict):
        tid = _int((msg.get("from") or {}).get("id"))
        body = msg.get("text") or ""
        return tid, ("command" if body.startswith("/") else "message"), body
    return None, "other", None


def _int(v) -> int | None:
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _named_record(data: str, the: test_world.Ids, c=None) -> bool | None:
    """True / False when a button's data names a test / real record, None when
    it names none this module can read. ``c`` (a connection) is needed only for
    the sign-in buttons, whose record is a row id."""
    parts = (data or "").split(":")
    if parts[0] in ("fr", "nm") and c is not None:
        rid = _int(parts[-1])
        if rid is not None:
            key = c.execute(text("SELECT profile_key FROM signin_requests WHERE id = :i"),
                            {"i": rid}).scalar()
            if key is not None:
                return key in the.keys
    if parts[0] == "lt" and len(parts) > 2:
        pid = _int(parts[2].partition("c")[0])
        if pid is not None:
            return pid in the.profiles
    if parts[0] == "crv" and len(parts) > 2:
        unit = _int(parts[2])
        if unit is not None:
            return unit in the.units
    return None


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
    return ((row[1] in ("supervisor", "leader") and row[2] in the.units)
            or (row[3] is not None and row[3] in the.keys))


def _is_broadcast(tid: int, kind: str, data: str) -> bool:
    """Is this update a step of the bot's /broadcast? A message is one while a
    draft is being composed — before an open checklist capture, the order the
    bot's own handlers claim it in (`telegram_bot._broadcast_capture`)."""
    if kind == "command":
        return extract_command(data) == "broadcast"
    if kind == "callback":
        return data.startswith("bc:")
    from app.telegram_bot import _bc_active
    return _bc_active(tid)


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
        if _is_broadcast(tid, kind, data):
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
                to_test = _active_is_test(c, tid, the)
            if cap_test is not None and cap_test != to_test:
                c.execute(text("DELETE FROM leader_task_captures WHERE telegram_id = :t"),
                          {"t": tid})
                c.commit()
                log.info("TEST-WORLD bot: %s's open capture dropped (it was the %s world's)",
                         tid, "test" if cap_test else "real")
        return to_test
    except Exception:  # noqa: BLE001 — never stand in a real update's way
        log.exception("TEST-WORLD bot route failed for %s", tid)
        return False
