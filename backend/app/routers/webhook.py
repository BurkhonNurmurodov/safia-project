import asyncio
import contextvars
import hmac
import json
import logging
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor

import telebot
from fastapi import APIRouter, Request, Response
from sqlalchemy import text

from app import test_world, test_world_bot, test_world_proc
from app.config import settings
from app.database import SessionLocal
from app.services import perf_watch
from app.telegram_bot import bot, handle_incoming_rich_message

logger = logging.getLogger(__name__)
router = APIRouter()

# ── Deduplication ─────────────────────────────────────────────────────────────
# Telegram retries webhook delivery when it doesn't receive 200 OK in time (the
# 8 Oct 2026 report shows the repeat arriving 60 s after the original, which
# was still being handled). If the handler already sent a message, the retry
# produces a duplicate.  We track the last 200 update_ids (ring-buffer) so we
# can skip updates we've already processed.
_SEEN_MAX = 200
_seen_ids: deque[int] = deque()
_seen_set: set[int] = set()


def _is_non_private(update: telebot.types.Update) -> bool:
    """True for updates originating in group/supergroup/channel chats.

    The bot is private-chat-only for now: it may be added to groups later,
    but until group features ship it must stay silent there — no replies to
    messages, commands, or button taps outside private chats.
    """
    msg = update.message or update.edited_message
    if msg is None and update.callback_query is not None:
        msg = update.callback_query.message
    return msg is not None and msg.chat.type != "private"


def _describe(update: telebot.types.Update) -> str:
    """One line of "who sent what" for the update log.

    A command that reaches no handler is dropped by telebot without a word, so
    without this line a silent command is indistinguishable from one Telegram
    never delivered. Commands are logged by name; anything else only by content
    type — message bodies (registration details, broadcast drafts) stay out of
    the log.
    """
    msg = update.message or update.edited_message
    if msg is not None:
        text = msg.text or ""
        what = text.split(maxsplit=1)[0][:32] if text.startswith("/") else msg.content_type
        return f"{what} from {msg.from_user.id if msg.from_user else '?'}"
    if update.callback_query is not None:
        return f"callback {update.callback_query.data} from {update.callback_query.from_user.id}"
    return "no message"


def _already_seen(update_id: int) -> bool:
    if update_id in _seen_set:
        return True
    _seen_set.add(update_id)
    _seen_ids.append(update_id)
    if len(_seen_ids) > _SEEN_MAX:
        evicted = _seen_ids.popleft()
        _seen_set.discard(evicted)
    return _recorded_before(update_id)


# The ring above is per PROCESS. A deploy swaps workers, and Telegram's repeat of
# a slow update (it comes ~60 s after the first) can land in the new one — whose
# ring is empty — so the update ran twice: a second reply, a second change. The
# table is the memory both workers share.
_PRUNE_EVERY_S = 3600
_KEEP_DAYS = 2
_last_prune = 0.0


def _recorded_before(update_id: int) -> bool:
    """Record the update; True when some process had recorded it already. Fails
    OPEN — a database that cannot answer must not stop the bot from answering."""
    global _last_prune
    try:
        with SessionLocal() as db:
            res = db.execute(
                text("INSERT INTO bot_updates_seen (update_id) VALUES (:u) "
                     "ON CONFLICT (update_id) DO NOTHING"), {"u": int(update_id)})
            fresh = res.rowcount == 1
            if time.monotonic() - _last_prune > _PRUNE_EVERY_S:
                _last_prune = time.monotonic()
                db.execute(text("DELETE FROM bot_updates_seen "
                                f"WHERE seen_at < now() - interval '{_KEEP_DAYS} days'"))
            db.commit()
        return not fresh
    except Exception:  # noqa: BLE001
        logger.exception("could not record update %s as seen", update_id)
        return False


# ── Where an update is handled ────────────────────────────────────────────────
# On ONE thread of its own, never on the event loop. This handler used to run
# the whole update inline in this `async def`, which was harmless under
# Passenger (one process per request) and is the opposite under uvicorn with
# `--workers 1`: every bot handler — its queries, its Telegram round-trips, the
# checklist sweeps a /tasks runs — then held the ONE event loop, and every page
# of the dashboard froze behind it on the logo-and-spinner screen until the
# handler finished. One thread keeps everything the inline call promised:
# updates are still handled one at a time and in arrival order, the reply is
# still sent before Telegram gets its 200, and a handler's exception still
# lands in the except below (see the TeleBot construction in telegram_bot.py).
# Not the shared threadpool: an update waiting its turn must not hold one of
# the tokens the dashboard's own endpoints run on.
_BOT_THREAD = ThreadPoolExecutor(max_workers=1, thread_name_prefix="bot-webhook")


def _what(update: telebot.types.Update) -> str:
    """What an update asks for, for the slow-request record — a command's name
    or a button's callback data, never a message body (`_describe`'s rule)."""
    msg = update.message or update.edited_message
    if msg is not None:
        text = msg.text or ""
        return text.split(maxsplit=1)[0][:32] if text.startswith("/") else (msg.content_type or "message")
    if update.callback_query is not None:
        return f"button {(update.callback_query.data or '')[:48]}"
    return "update"


def _handle(data: dict, scope=None, queued_at: float | None = None) -> None:
    update = telebot.types.Update.de_json(data)
    # The work below happens on THIS thread, which the slow-request sampler
    # cannot find by the (async) handler's frame — so it is named to it here,
    # together with what the update was and how long it waited its turn behind
    # the one before it (one thread, one update at a time).
    waited = time.monotonic() - queued_at if queued_at is not None else 0.0
    note = _what(update) + (f" · waited {waited:.1f} s for the update before it"
                            if waited >= 1.0 else "")
    with perf_watch.working_for(scope, note):
        _process(update, data, scope)


def _process(update: telebot.types.Update, data: dict, scope=None) -> None:
    if _already_seen(update.update_id):
        logger.warning("Duplicate update_id %s — skipped", update.update_id)
        # Telegram sends an update again when it got no answer in time; this
        # copy only waited out the first one, and the record must say so.
        perf_watch.add_note(scope, "a repeat of an update already handled — skipped")
        return

    if _is_non_private(update):
        return

    # Rich messages (Bot API 10.1+) carry a `rich_message` field the pinned
    # telebot can't parse — content_type=None → matches no handler → silently
    # dropped. Read from the raw update, it is taken into a /broadcast being
    # composed (see handle_incoming_rich_message).
    edited = "message" not in data
    msg = data.get("edited_message" if edited else "message")
    if (isinstance(msg, dict) and "rich_message" in msg
            and handle_incoming_rich_message(msg, edited)):
        return

    logger.info("Update %s — %s", update.update_id, _describe(update))

    # Synchronous by design: the bot is built with threaded=False, so this
    # runs the handler here and returns only once the reply has been sent
    # (see the TeleBot construction in telegram_bot.py for why).
    bot.process_new_updates([update])


def _to_test_world(data: dict) -> bool:
    try:
        return test_world_bot.route(data)
    except Exception:  # noqa: BLE001 — route never raises; belt and braces
        logger.exception("test world routing failed")
        return False


@router.post("/bot/webhook")
async def telegram_webhook(request: Request):
    # Telegram echoes the secret token we registered with setWebhook back in this
    # header on every delivery. Reject anything else so a forged POST to this
    # public URL can't drive the bot (register accounts, trigger commands, etc.).
    # This endpoint carries no Telegram initData, so it is exempt from the
    # initData guard and relies solely on this shared secret.
    provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
    if not hmac.compare_digest(provided, settings.webhook_secret):
        logger.warning("Rejected webhook POST with bad/absent secret token")
        return Response(status_code=403)

    try:
        body = await request.body()
        data = json.loads(body)
        # An update from an account acting as a TEST profile is handled by the
        # test world's own process, on the test data (app/test_world_bot.py,
        # docs/test-profiles.md) — never here, and never recorded as seen here,
        # so the child's own dedup takes it as new and a repeat is still caught
        # there. Inert while no test plant exists.
        if not test_world.PROCESS and await asyncio.to_thread(_to_test_world, data):
            status, _ = await test_world_proc.forward_raw(
                "/bot/webhook", request.headers.items(), body)
            if status != 200:
                logger.error("Update %s for the test world not handled there (%s)",
                             data.get("update_id"), status)
            return {"ok": True}
        # The handler runs with this request's context (Ghost Mode and the like
        # are ContextVars) — run_in_executor alone would hand it an empty one.
        ctx = contextvars.copy_context()
        await asyncio.get_running_loop().run_in_executor(
            _BOT_THREAD, ctx.run, _handle, data, request.scope, time.monotonic())
    except Exception:
        # Log the error but always return 200 so Telegram does NOT retry.
        # A retry would call send_message a second time if the first call
        # already succeeded before the exception was raised.
        logger.exception("Error processing webhook update")

    return {"ok": True}
