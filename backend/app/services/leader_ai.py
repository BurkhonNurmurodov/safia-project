"""AI review of leader-checklist proof photos.

Three questions per task, all asked of the image itself:

1. **Is the photo from the right day?** Every proof photo carries a drawn-on
   date-time. The expected window is the LEADER's shift submission window —
   shift 1 is the plain calendar day, shift 2 runs 17:00 → 09:00 next morning,
   so a 02:00 photo carries tomorrow's calendar date and is still on time.
   Judging shift 2 against a bare calendar date would flag a correct photo
   every single night.
2. **Is the photo even about this task?** Measured against the task's own name
   and its `note_*` description — the line the leader is shown in the bot for
   what to photograph ("Aylanib chiqish chek-listi", "Nazorat varaqasi"). This
   question needs nothing authored: every task already has a description, so a
   photo filed under the wrong task is caught on day one. It is deliberately
   biased toward "yes" — a related photo that is merely poor is question 3's
   problem, not this one's, and a relevance check that fires on doubt turns the
   queue back into noise.
3. **Does the photo actually show the task done?** Measured against the written
   criteria an admin sets per task (global → supervisor → leader, the same
   chain as name/weight/min_media). With no criteria written yet this question
   is skipped — but 1 and 2 still run, so the feature is useful before anyone
   fills the text in and gets stricter as they do.

The queue IS the `leader_ai_reviews` table: discovery inserts `pending` rows,
a drain turns them into verdicts. Both collection layers feed it — bot entries
and Google-Form rows — keyed by a `ref` that survives the leaders sheet's
wipe-and-reload re-sync (see LeaderAiReview).

A drain is kicked by the two events that create work — the leaders-sheet
Refresh and a leader closing their bot day — and, since the platform grew a
scheduler, by a periodic job as well (`register_drain_job`). Before that timer
existed a report nobody happened to refresh stayed unreviewed indefinitely.
"""
import ipaddress
import logging
import os
import re
import socket
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import NamedTuple
from urllib.parse import urljoin, urlparse

import httpx
from sqlalchemy import (Integer, String, and_, any_, bindparam, case, cast, false, func,
                        literal, or_, text)
from sqlalchemy import select as db_select
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Session, load_only

from app.config import settings
from app.database import SessionLocal, engine
from app.models import (
    AppSetting,
    LeaderAiDispute,
    LeaderAiReview,
    LeaderChecklist,
    LeaderTaskDay,
    LeaderTaskDef,
    LeaderTaskEntry,
    LeaderTaskExample,
    LeaderTaskLeaderSetting,
    LeaderTaskMedia,
    LeaderTaskSetting,
    Manager,
    RoleProfile,
)
from app.services import (action_log, ai_review, gemini, leader_bot, leader_exclusions, leader_shift,
                          one_process)
from app.services.name_map import leader_match, relabel_supervisor, supervisor_match

log = logging.getLogger(__name__)

LANGS = ("uz", "uz_cyrl", "ru", "en")

# Images sent per task. Nearly every task asks for 1–2 photos; the cap stops a
# min_media-of-20 task from spending a whole day's free quota in one request.
MAX_IMAGES = 4
# New pending rows written per discovery pass. "Everything ever filed" is the
# chosen backfill, so the first pass over years of history is sliced rather
# than done in one transaction.
DISCOVER_CAP = 5000
# A row that keeps failing (unreachable photo, model refusal) stops being
# retried, else the queue head never clears and blocks fresh reports behind it.
MAX_ATTEMPTS = 3
# Consecutive API-level failures that end a drain. Anything the model itself
# rejects (retired model id, revoked key) fails identically for every row, so
# walking the rest of the batch only spends their retries on someone else's bug.
_ERROR_STREAK_ABORT = 5

_TIMEOUT = httpx.Timeout(60.0, connect=15.0)
_TG_API = "https://api.telegram.org"

# One drain at a time per process (cheap early-out); `_DRAIN_LOCK_KEY` extends
# that across Passenger's worker processes. Refresh and day-close both kick a
# drain, and two racing for the same rows would double-spend the free quota.
_lock = threading.Lock()
_DRAIN_LOCK_KEY = 8_140_573_112_004_331  # arbitrary, must not collide app-wide
# The test world's process (app/test_world_proc.py) drains ITS reviews — rows
# no real drain reads — on a key and a heartbeat of its own: sharing them let a
# test drain refuse the real kicks («locked») and overwrite the real heartbeat
# the stall alarm and the admin strip read.
_TEST_PROCESS = os.environ.get("SAFIA_TEST_WORLD") == "1"
if _TEST_PROCESS:
    _DRAIN_LOCK_KEY = 8_140_573_112_004_332

# The model TRANSCRIBES clocks; it does not judge them (user, 2026-08-14).
#
# It used to answer `date_ok`, which made the date verdict a frozen opinion:
# changing a window could not correct it, only a paid re-check could. Now it
# returns one entry per proof photo — the clock as READ, in numbers — and the
# window comparison happens in `date_flags()` on data we own. Consequences worth
# knowing: the prompt no longer mentions the report date, the window or the
# shift at all (nothing to anchor a "helpful" reading on), and the whole
# two-permitted-dates block that flagged correct overnight photos is gone.
#
# `day`/`month` are 0 and `time` "" when that part is not visible — the schema
# has no nulls, and "not visible" is a real answer the backend must see, not an
# absence to guess at. `raw` is what was on screen, verbatim, so an admin can
# still judge the judge; `source` is where it was read (Windows tray, macOS menu
# bar, PHONE status bar, camera stamp), which is the provenance note that says it
# read the right thing rather than a date printed inside the document.
#
# The phone status bar was missing from that list until 2026-08-14, and its
# absence was not cosmetic: the prompt enumerates the permitted sources and then
# says "no entry if none of them is visible", so the model dutifully returned no
# clock for every screenshot taken on a phone — which is what most proofs are —
# and `date_flags()` turned that into `no_date`, i.e. an automatic rejection of a
# photo whose date was sitting in plain sight at the top of the image.
#
# The SAME failure returned in a second guise (user, 2026-08-17), and the fix is
# the third state of the date rule rather than another source in the list. A task
# whose proof is a screenshot of THIS dashboard has its day printed inside the
# app — a date filter, a dated register row — and the prompt bans reading exactly
# that, because in-app text does not say when a photo was TAKEN. True, and
# irrelevant on a task the operator judges by the day alone: there the ban left no
# date at all, so an honest filing came back `no_date` = rejected. So a task may
# now be judged by the DAY only (`time_check` False), which flips two things
# together — the model may read a date off the screen, and `date_flags` compares
# days and never hours. Read `resolve_time_check` and `date_flags` as one rule.
_CLOCK_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "raw": {"type": "STRING"},
        "day": {"type": "INTEGER"},
        "month": {"type": "INTEGER"},
        "time": {"type": "STRING"},
        "source": {"type": "STRING"},
    },
    "required": ["raw", "day", "month", "time"],
}

_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "clocks": {"type": "ARRAY", "items": _CLOCK_SCHEMA},
        "matches_task": {"type": "BOOLEAN"},
        "proves_done": {"type": "BOOLEAN"},
        "readable": {"type": "BOOLEAN"},
        "reason_uz": {"type": "STRING"},
        "reason_uz_cyrl": {"type": "STRING"},
        "reason_ru": {"type": "STRING"},
        "reason_en": {"type": "STRING"},
    },
    "required": ["clocks", "matches_task", "proves_done", "readable",
                 "reason_uz", "reason_uz_cyrl", "reason_ru", "reason_en"],
}


# ── refs ─────────────────────────────────────────────────────────────────────
# A ref identifies one (report, task) across re-syncs. Bot entries have a
# durable id. Sheet rows do NOT: `leader_checklists` is wiped and reloaded on
# every Refresh, so its row ids are recycled — the form's submission id is the
# stable handle, and a date+leader composite is the fallback when the form
# never wrote one.

def bot_ref(entry_id: int) -> str:
    return f"bot:{entry_id}"


def sheet_ref(row: LeaderChecklist, task_id: int) -> str:
    if row.submission_id:
        return f"sheet:{row.submission_id}:{task_id}"
    # The date fallback is for rows the form never gave a submission id. It is
    # the one ref that moves when a night row is re-dated to the shift it
    # reports on (services/leader_tasks.filed_date) — such a row is reviewed
    # once more under its new key. Rows carrying a submission id, which is all
    # of them since the form grew the column, are unaffected.
    who = (row.leader or "").strip().lower()[:60]
    return f"sheetd:{row.date}:{who}:{task_id}"


def report_key(ref: str, day_of: dict[int, int] | None = None) -> str:
    """The REPORT a `(report, task)` ref belongs to.

    A ref names one task's photos; a report is a leader's day, which is the unit
    the register lists and the unit the range summary counts in. Sheet refs
    carry the report in the ref itself (drop the trailing task id); a bot ref
    names an ENTRY, whose report is that entry's day — hence `day_of`, a bulk
    `entry_id → day_id` lookup the caller does once.

    ONE definition because two surfaces group by it — the reviews already
    written and the census of what was never queued — and they are merged into
    a single tally. Two spellings of "same report" would count one report twice.
    """
    if ref.startswith("bot:"):
        day = (day_of or {}).get(int(ref.split(":")[1]))
        return f"bot:{day}" if day else ref     # orphan entry: its own report
    parts = ref.split(":")
    return ":".join(parts[:-1]) if len(parts) > 2 else ref


def row_uid(row: LeaderChecklist) -> str:
    """The uid /api/leaders prints for this sheet row — the key the page groups
    its verdicts by. Must stay in step with routers/leaders.py."""
    return row.submission_id or f"row-{row.id}"


# ── criteria chain ───────────────────────────────────────────────────────────

def _shifted_levels(db: Session, task_id: int, manager_id, leader_id, date,
                    own, sup):
    """`(own, sup)` as the chain must walk them for this leader-day: untouched,
    unless the leader's checklist runs on the other shift that day
    (services/leader_shift) — then the unit's level is that shift's standard."""
    if date and leader_id and leader_shift.moved(db, leader_id):
        own, sup, _ = leader_shift.chain(
            db, leader_id=leader_id, manager_id=manager_id, day=date,
            task_id=task_id, own=own, sup=sup)
    return own, sup


def criteria_for(db: Session, task_id: int, manager_id: int | None,
                 leader_id: int | None, date: str | None = None,
                 cell_id: int | None = None) -> str:
    """Effective "what makes this task truly done", resolved leader → supervisor
    → global. Blank at every level = no written definition (date check only).
    `date` names the leader-day, for a leader whose checklist runs on another
    shift than their unit's (services/leader_shift).

    Task 3 of a leader whose cells are all one-process — or of a per-cell
    checklist (`cell_id`) whose own cell is — reads the one-process text
    between the leader's own level and the unit's (services/one_process)."""
    own = (db.query(LeaderTaskLeaderSetting).filter_by(
        leader_id=leader_id, task_id=task_id).first() if leader_id else None)
    sup = (db.query(LeaderTaskSetting).filter_by(
        manager_id=manager_id, task_id=task_id).first() if manager_id else None)
    own, sup = _shifted_levels(db, task_id, manager_id, leader_id, date, own, sup)
    if own is not None and (own.criteria or "").strip():
        return own.criteria.strip()
    if one_process.applies(db, task_id=task_id, leader_id=leader_id,
                           day=date, cell_id=cell_id):
        return one_process.CRITERIA
    if sup is not None and (sup.criteria or "").strip():
        return sup.criteria.strip()
    td = db.query(LeaderTaskDef).filter_by(id=task_id).first()
    return (td.criteria or "").strip() if td and td.criteria else ""


def task_label(db: Session, task_id: int, manager_id: int | None = None,
               leader_id: int | None = None, date: str | None = None) -> str:
    """The task's name, resolved leader → supervisor → global when the caller
    knows whose report this is.

    A supervisor may rename a task for their own leaders, and the renamed text
    is what the leader was actually shown in the bot. Describing the photo to
    the model under the GLOBAL name would judge it against a wording nobody
    involved ever read. Callers that only have a task id (queue listings) pass
    neither and get the global name, which is right for a register column.
    """
    own = (db.query(LeaderTaskLeaderSetting).filter_by(
        leader_id=leader_id, task_id=task_id).first() if leader_id else None)
    sup = (db.query(LeaderTaskSetting).filter_by(
        manager_id=manager_id, task_id=task_id).first() if manager_id else None)
    own, sup = _shifted_levels(db, task_id, manager_id, leader_id, date, own, sup)
    for row in (own, sup):
        if row is not None and (row.name_ru or row.name_uz or row.name_en):
            return row.name_ru or row.name_uz or row.name_en
    td = db.query(LeaderTaskDef).filter_by(id=task_id).first()
    if not td:
        return f"#{task_id}"
    return td.name_ru or td.name_uz or td.name_en or f"#{task_id}"


def task_note(db: Session, task_id: int) -> str:
    """What the leader is told to photograph — «Foto hisobot», «Nazorat
    varaqasi», «Aylanib chiqish chek-listi».

    Global only: `note_*` lives on LeaderTaskDef alone, unlike name/criteria,
    so there is no chain to walk. This is the description the relevance
    question is judged against, and it exists for every seeded task — which is
    why that question works without an admin writing a single criterion.
    """
    td = db.query(LeaderTaskDef).filter_by(id=task_id).first()
    if not td:
        return ""
    return (td.note_ru or td.note_uz or td.note_en or "").strip()


def example_ids_map(db: Session, *, manager_id: int | None = None,
                    leader_id: int | None = None) -> dict[int, list[int]]:
    """THE example-photo chain: for one subject, the example ids in force per
    task, resolved leader → supervisor → global.

    The rule is the one `criteria_for` uses one field over: the NARROWEST level
    holding any photos wins WHOLE. A leader with an example of their own sees
    theirs INSTEAD of the unit's, and the unit's instead of the global one —
    never a union. The two fields state the same thing in two media ("here is
    what a correct proof looks like"), they are written side by side in the
    same modal, and a leader shown their own picture stacked on top of the one
    it was meant to replace has been handed two answers with nothing saying
    which is theirs.

    Ids only — no blobs — so this is cheap enough for the admin matrix and the
    «Vazifalar» tab to call it per subject. One query: the SQL narrows to the
    three levels that can possibly apply, and the pick happens in memory
    because it is per task and there are at most a handful of rows per level.
    Callers naming neither level get the global set, which is the right answer
    for any register-style listing that has no subject.
    """
    conds = [and_(LeaderTaskExample.manager_id.is_(None),
                  LeaderTaskExample.leader_id.is_(None))]
    if manager_id:
        conds.append(and_(LeaderTaskExample.manager_id == manager_id,
                          LeaderTaskExample.leader_id.is_(None)))
    if leader_id:
        conds.append(LeaderTaskExample.leader_id == leader_id)
    rows = (db.query(LeaderTaskExample.id, LeaderTaskExample.task_id,
                     LeaderTaskExample.manager_id, LeaderTaskExample.leader_id)
            .filter(or_(*conds))
            .order_by(LeaderTaskExample.id).all())

    # Three buckets per task, filled in id order so a level's own photos keep
    # the order they were uploaded in.
    lead: dict[int, list[int]] = {}
    sup: dict[int, list[int]] = {}
    glob: dict[int, list[int]] = {}
    for eid, tid, mid, lid in rows:
        if lid:
            lead.setdefault(tid, []).append(eid)
        elif mid:
            sup.setdefault(tid, []).append(eid)
        else:
            glob.setdefault(tid, []).append(eid)

    out: dict[int, list[int]] = {}
    for tid in set(lead) | set(sup) | set(glob):
        ids = lead.get(tid) or sup.get(tid) or glob.get(tid)
        if ids:
            out[tid] = ids
    return out


def example_level(row: LeaderTaskExample) -> str:
    """Which level one stored example sits at — the word the audit log and the
    admin strip both use, so a row is never described two ways."""
    return "leader" if row.leader_id else "supervisor" if row.manager_id else "global"


def task_examples(db: Session, task_id: int, manager_id: int | None = None,
                  leader_id: int | None = None) -> list[tuple[bytes, str]]:
    """Admin-uploaded EXAMPLE proof photos — "a correct proof looks like this".

    Resolved down the same chain as the written criteria beside them (see
    `example_ids_map`): the reviewer must judge a photo against the example the
    leader was actually shown, exactly as `task_label` and `criteria_for`
    already refuse to judge it against a wording nobody involved ever read.
    Already stored at the edge size the Gemini request shrinks to, so sending
    them costs no extra processing. They ride in FRONT of the proof photos on
    every review of the task; the prompt tells the model they are
    reference-only (see `_prompt`), most importantly that their own — old by
    definition — timestamps are exempt from the date question.
    """
    ids = example_ids_map(db, manager_id=manager_id,
                          leader_id=leader_id).get(task_id, [])
    if not ids:
        return []
    rows = (db.query(LeaderTaskExample)
            .filter(LeaderTaskExample.id.in_(ids))
            .order_by(LeaderTaskExample.id).all())
    return [(r.data, r.mime or "image/jpeg") for r in rows]


# ── the expected photo window ────────────────────────────────────────────────
#
# When a proof photo may have been TAKEN. Deliberately not the same thing as
# routers/leaders.WINDOW, which judges when the REPORT was filed and can void a
# whole day: this one only ever decides one `date_ok`, so it is safe to make it
# narrow and safe to make it per task.
#
# The shift defaults are the hours the crew is actually on the floor (user,
# 2026-08-14). Shift 2's used to open at 21:00 — copied from the filing window —
# which date-flagged every correct photo taken in the first four hours of the
# night, the exact hours a start-of-shift task is photographed in.
SHIFT_WINDOW = {
    1: ("07:00", "20:00"),   # same day
    2: ("17:00", "09:00"),   # crosses midnight
    3: ("12:00", "04:00"),   # Almaty's own day — PLANT_CLOCK below
}

# A plant whose checklist day is its OWN (2026-11-27, the operator: Almaty
# «keeps Shift 1, but their shift-1 is not same as our shift-1» — «set Almaty's
# shift window properly based on the tasks' times»). Its units keep their shift
# NUMBER for every scope and filter; only a checklist there runs on this clock,
# from `PLANT_CLOCK_FROM` on (`leader_shift` routes the plant's leaders onto it).
# Clock 3 is the span of Almaty's own task hours: Siryo opens at 12:00, the
# night's last tasks close at 04:00 (its crew clocks in at 17:00 and out
# around 02:00–04:00 in Verifix).
PLANT_CLOCK = {"Almaty": 3}
PLANT_CLOCK_FROM = "2026-11-27"

# The clocks whose checklist date runs past midnight: the hour that date STARTS
# (`leader_tasks.day_of` — before it, a moment belongs to the date before), the
# hour it stops accepting work (`deadline_hhmm`), and the hour its late door
# shuts on the next date (`leader_late_proof.late_until`). Every other clock is
# the calendar day, filed until 23:59, late until 24:00. Stated per clock, never
# derived from SHIFT_WINDOW: shift 2's window ends at 09:00 but its late door at
# 12:00, and shift 1's window ends at 20:00 while its day runs to 23:59.
NIGHT_CLOCK = {
    2: {"starts": 17, "files_until": "09:00", "late_until": 12},
    3: {"starts": 12, "files_until": "04:00", "late_until": 12},
}
# An unknown shift is treated as shift 1: the stricter reading, and unknown-shift
# rows are rare (an unmatched supervisor name).
DEFAULT_WINDOW = SHIFT_WINDOW[1]

# How late a task's OWN window may close where the crew stays past the shift's
# default one. Shift 1's default stays 07:00–20:00 (what a task with no hours of
# its own is judged by); its end-of-shift tasks №7, №10 and №13 are filed until
# 22:00 (Maxmurova's request, 2026-12-24).
WINDOW_LIMIT = {1: "22:00"}


def hhmm(v: str | None) -> str | None:
    """Normalise a stored/typed clock to "HH:MM", or None if it is not one.
    Blank means "inherit", never "midnight"."""
    s = str(v or "").strip()
    if not s:
        return None
    m = re.match(r"^(\d{1,2})[:.\s]?(\d{2})$", s)
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    if h > 23 or mi > 59:
        return None
    return f"{h:02d}:{mi:02d}"


def shift_window(shift: int | None) -> tuple[str, str]:
    return SHIFT_WINDOW.get(shift or 0, DEFAULT_WINDOW)


def window_limit(shift: int | None) -> tuple[str, str]:
    """The hours a task window on this shift must sit inside: the shift's own
    window, closing at `WINDOW_LIMIT` where the shift has one."""
    lo, hi = shift_window(shift)
    return lo, WINDOW_LIMIT.get(shift, hi)


def resolve_window(shift: int | None, *levels) -> tuple[str, str]:
    """The effective (from, to) for one task, given the chain's raw rows ordered
    NARROWEST FIRST (leader, supervisor, global).

    Each end resolves on its own — that is what makes both inputs optional in
    the admin form. A supervisor who sets only a closing time keeps the global
    (or shift-default) opening; a task that fills neither is judged by its
    shift's hours exactly as before this existed.
    """
    lo = hi = None
    for row in levels:
        if row is None:
            continue
        lo = lo or hhmm(getattr(row, "win_from", None))
        hi = hi or hhmm(getattr(row, "win_to", None))
    d_lo, d_hi = shift_window(shift)
    return lo or d_lo, hi or d_hi


def resolve_date_check(*levels) -> bool:
    """Is the DATE question asked for this task? The chain's rows narrowest first
    (leader, supervisor, global), same order as `resolve_window`.

    True = judge the clock against the window, which is what every task did
    before this flag existed. False = the proof does not have to prove WHEN it
    was taken, so `date_flags` returns nothing at all for it (see there).

    NULL means inherit, and NULL everywhere means checked: a box whose migration
    has not run, a row written before the column existed and a level nobody has
    touched all read as the old behaviour rather than as a silent exemption.
    Note this cannot use `resolve_deadline`'s "first non-blank" test — the value
    being resolved is FALSE at its most meaningful, and `if v` would skip it.
    """
    for row in levels:
        if row is None:
            continue
        v = getattr(row, "date_check", None)
        if v is not None:
            return bool(v)
    return True


def resolve_time_check(*levels) -> bool:
    """Given the date question IS asked, must the CLOCK be proven too? The
    chain's rows narrowest first, same order and same NULL-inherit rule as
    `resolve_date_check` — which it composes with, never replaces:

        date_check False              → nothing is asked (this answer is moot)
        date_check True  + True here  → strict: a system clock, inside the window
        date_check True  + False here → DATE ONLY: the day is judged, the hour
                                        is not, and the window is not a rule

    Read it with `resolve_date_check`, never alone: on its own, False says
    "hours are not judged", which is also true of a fully exempt task, so a
    surface that reads only this one cannot tell "the day must match" from "we
    do not ask". Every caller here resolves the pair (see `date_rule_for`).

    Defaults True for the same reason as its twin: NULL is inherit, NULL all the
    way up is the behaviour that predates this column, and a migration that has
    not run must never read as a silent relaxation.
    """
    for row in levels:
        if row is None:
            continue
        v = getattr(row, "time_check", None)
        if v is not None:
            return bool(v)
    return True


def resolve_day_check(*levels) -> bool:
    """Given the date question IS asked, must the DAY match the report's? The
    chain's rows narrowest first, same order and same NULL-inherit rule as its
    two neighbours — and read WITH them, never alone:

        date_check False                          nothing is asked;
        day_check T + time_check T                strict: a system clock,
                                                  readable and inside the window;
        day_check T + time_check F                DATE ONLY;
        day_check F + time_check T                TIME ONLY: the hour must be
                                                  inside the window, the day is
                                                  never compared;
        day_check F + time_check F                nothing is judged — the
                                                  exemption spelled with two
                                                  extra columns. Never offered,
                                                  and `date_flags` reads it as
                                                  the exemption it is.

    TIME ONLY exists for the proof whose only readable clock is a phone status
    bar (user, 2026-09-07). That clock proves the HOUR and by construction can
    never carry a date, so strict mode answered `no_date` — i.e. rejected — on
    a proof whose one legible fact was exactly what the window asks about, and
    the only escapes were exempting the question entirely or switching to
    date-only, which throws the hour away and then demands the very date the
    status bar cannot show.

    Defaults True for the twin of `resolve_time_check`'s reason: NULL is
    inherit, NULL all the way up is the behaviour that predates this column, and
    a migration that has not run must never read as a silent relaxation.
    """
    for row in levels:
        if row is None:
            continue
        v = getattr(row, "day_check", None)
        if v is not None:
            return bool(v)
    return True


MAX_DATE_PLUS = 7          # a week; past that the report day means nothing


def resolve_date_plus(*levels) -> int:
    """How many days AFTER the report day this task's proof may also be dated.
    The chain's rows narrowest first, same order and same NULL-inherit rule as
    its two neighbours; NULL everywhere is 0, i.e. only the report day — what
    every task did before this existed.

    It answers a question the other two cannot: `date_check` decides whether the
    day is asked about and `time_check` whether the hour is, but both then
    compare against exactly one day. A proof dated by what it is ABOUT rather
    than by when it was made — a work schedule filed the day before it applies —
    fails that comparison on every honest filing, and the only escapes were
    exempting the date entirely or writing a fake overnight window, which is the
    same relaxation hidden inside a field that means something else.

    Cannot use `resolve_deadline`'s "first non-blank" test either, for the twin
    of `resolve_date_check`'s reason: the value at its most meaningful is 0, and
    `if v` would skip an override that deliberately says "only the report day".
    Clamped, because the number widens what passes and arrives from an endpoint
    reachable without the UI.
    """
    for row in levels:
        if row is None:
            continue
        v = getattr(row, "date_plus", None)
        if v is not None:
            try:
                return max(0, min(MAX_DATE_PLUS, int(v)))
            except (TypeError, ValueError):
                return 0
    return 0


class DateRule(NamedTuple):
    """The whole date rule for one row, as ONE value.

    A NamedTuple and not a bare tuple because this thing grows: it was three
    fields, then four (`plus`), and the two call sites that unpacked three died
    on every drain pass with «too many values to unpack» — no verdict, no retry
    burned, a strip reading «0 of 375 checked · AI error». Fields are readable by
    NAME here, so a fifth (`dayed`) costs a caller nothing unless it chose to
    unpack positionally.
    """
    win: tuple[str, str]
    checked: bool
    dayed: bool
    timed: bool
    plus: int


def date_rule_for(db: Session, task_id: int, manager_id: int | None,
                  leader_id: int | None, shift: int | None,
                  date: str | None = None) -> DateRule:
    """The whole date rule for one row — window, and the three questions that
    say what is compared to it — in ONE chain walk, resolved leader →
    supervisor → global → shift default.

    The five facts always travel together: a window nobody compares against is
    just a label, a comparison with no window has nothing to compare to, a
    window shown for a task whose hours are not judged is a rule the reader
    cannot tell is dead, a day shown without its tolerance names one day where
    two or more actually pass, and `dayed`/`timed` decide which HALF of "when"
    the window is being asked about at all. The per-row form; bulk readers
    preload the three config tables and call `resolve_window`/
    `resolve_date_check`/`resolve_day_check`/`resolve_time_check`/
    `resolve_date_plus` directly (see routers/leader_ai `_hydrate` — this walk
    costs three queries a row).
    """
    own = sup = None
    if leader_id:
        own = db.query(LeaderTaskLeaderSetting).filter_by(
            leader_id=leader_id, task_id=task_id).first()
    if manager_id:
        sup = db.query(LeaderTaskSetting).filter_by(
            manager_id=manager_id, task_id=task_id).first()
    td = db.query(LeaderTaskDef).filter_by(id=task_id).first()
    # A leader whose checklist runs on the other shift that day is judged by
    # that shift's hours and standard (services/leader_shift).
    if date and leader_id and leader_shift.moved(db, leader_id):
        own, sup, shift = leader_shift.chain(
            db, leader_id=leader_id, manager_id=manager_id, day=date,
            task_id=task_id, own=own, sup=sup)
    if date:
        # A day before a DATED rule change is judged by the rule it was filed
        # under (services/leader_rule_eras).
        from app.services import leader_rule_eras
        own, sup, td = leader_rule_eras.levels(
            leader_rule_eras.load(db), task_id, manager_id, shift, date,
            own, sup, td, leader_id=leader_id)
    win = resolve_window(shift, own, sup, td)
    if date:
        # A night whose hours were moved is judged by the hours it was worked
        # in (services/leader_temp_hours). Callers that name no date read the
        # configured window, exactly as before.
        from app.services import leader_temp_hours
        win = leader_temp_hours.window_on(db, leader_id, date, shift, win)
    return DateRule(win,
                    resolve_date_check(own, sup, td),
                    resolve_day_check(own, sup, td),
                    resolve_time_check(own, sup, td),
                    resolve_date_plus(own, sup, td))


def overnight(win: tuple[str, str]) -> bool:
    """Does this window cross midnight? A close at or before the open is the
    only thing that can mean it (17:00 → 09:00); a window is never 24h."""
    return win[1] <= win[0]


def window_offset(shift: int | None, win: tuple[str, str]) -> int:
    """How many days after the REPORT day the task's window opens on — 0 or 1.

    THE anchor. A shift's report day is not a calendar day: shift 2's «13.08»
    runs 13.08 17:00 → 14.08 09:00, so an hour inside that night belongs to the
    13th or to the 14th depending on nothing but which side of the shift's own
    opening it falls on. A task window is written in those same shift hours, so
    «00:00 — 02:00» on a night shift can only mean the small hours of the 14th —
    00:00 on the 13th is not in that shift at all.

    Pinning it to the report date instead produced a window no honest photo
    could ever satisfy, and a proof stamped 14.08 01:41 was flagged
    `date_mismatch` against «13.08 00:00 — 13.08 02:00» (user, 2026-08-22).

    The rule, and it is the whole rule:

        the window opens at the first `lo` of the shift, and closes at the next
        `hi` at or after that opening.

    So only an OVERNIGHT shift can push the opening a day on, and only for a
    window that opens before the shift itself does. Shift 1's day IS the
    calendar day and always answers 0 — including for a window somebody wrote to
    cross midnight, whose closing side is still moved by `overnight()` exactly as
    it always was. `date_window`, `date_days` and `clock_in_window` all read this
    one function, so what the card prints and what the flag judges cannot drift.
    """
    s_lo, s_hi = shift_window(shift)
    if not overnight((s_lo, s_hi)):
        return 0
    return 1 if win[0] < s_lo else 0


def _mins(clock: str) -> int:
    """"HH:MM" → minutes past midnight."""
    return int(clock[:2]) * 60 + int(clock[3:5])


def shift_span_min(shift: int | None) -> int:
    """How long a shift's working day is, in minutes."""
    lo, hi = shift_window(shift)
    return _mins(hi) - _mins(lo) + (1440 if overnight((lo, hi)) else 0)


def window_span(shift: int | None, win: tuple[str, str]) -> tuple[int, int]:
    """A task window as `(start, end)` MINUTES FROM ITS SHIFT'S OPENING.

    The one comparable frame for "is this window inside its shift". Raw clocks
    cannot answer it: on a night shift «08:00» is 15 hours INTO the shift while
    «18:00» is one hour in, and the smaller number is the later moment. Seated
    by `window_offset`, the same anchor the reviewer and the auto-close use.
    """
    lo, hi = win
    off = window_offset(shift, (lo, hi))
    start = _mins(lo) + off * 1440
    end = _mins(hi) + (off + (1 if overnight((lo, hi)) else 0)) * 1440
    base = _mins(shift_window(shift)[0])
    return start - base, end - base


def window_fits_shift(shift: int | None, win: tuple[str, str]) -> bool:
    """Can a leader on this shift actually work a task with these hours?

    False means the window opens before the shift does, or closes after it ends
    — a task nobody on that shift can start or finish, which the platform then
    records against them as not-done. That is the 26 Aug incident's own config:
    «08:00 — 10:00» on shift 2 sits 15 hours into a 16-hour night and closes an
    hour after it is over.

    A window ending exactly ON the shift's close fits: a task may run to the
    last minute of the shift. The close is `window_limit`'s — 22:00 on shift 1,
    the shift's own everywhere else.
    """
    start, end = window_span(shift, win)
    return start >= 0 and end <= window_span(shift, window_limit(shift))[1]


def date_window(date: str, shift: int | None,
                win: tuple[str, str] | None = None,
                plus: int = 0) -> tuple[str, str]:
    """(from, to) as "YYYY-MM-DD HH:MM" — the window pinned onto a real day.

    `win` is the task's effective clock pair; without one the shift default is
    used, which is what every caller that only knows the shift wants. A window
    that crosses midnight closes on the NEXT date, so both halves of a night are
    inside it — that is the whole reason the reviewer is shift-aware, since a
    bare calendar-date check flags a correct 02:00 photo every night.

    `plus` (the task's date tolerance) moves the CLOSING date that many days on,
    so the pair still spans everything that can pass. It is an outline, not the
    rule: with a tolerance the accepted set is the window repeated on each
    allowed day, not one continuous stretch — which is why every sentence that
    prints a tolerated window also prints the day list beside it (`date_days`).

    The OPENING date moves too, by `window_offset` — a night shift's window
    written in morning hours opens on the report day's tomorrow. Which is why
    this takes the shift at all, and why the card can print a pair that starts
    on a date the report is not filed under.
    """
    lo, hi = win or shift_window(shift)
    off = window_offset(shift, (lo, hi))
    span = off + max(0, int(plus or 0)) + (1 if overnight((lo, hi)) else 0)
    if not span:
        return f"{date} {lo}", f"{date} {hi}"
    try:
        day = datetime.strptime(str(date)[:10], "%Y-%m-%d")
        start = (day + timedelta(days=off)).strftime("%Y-%m-%d")
        end = (day + timedelta(days=span)).strftime("%Y-%m-%d")
    except ValueError:
        start = end = str(date)[:10]
    return f"{start} {lo}", f"{end} {hi}"


def date_days(date: str, plus: int = 0, shift: int | None = None,
              win: tuple[str, str] | None = None) -> list[str]:
    """The days a proof for `date` may be dated — the report day, then one per
    day of the task's tolerance. ONE definition, so the judgement
    (`clock_in_window`), the sentence (`date_prose`) and what the card prints as
    expected can never name different days.

    This is what the DATE-ONLY mode is judged by, and there a window that
    REACHES into the next date carries the day with it: an overnight window
    (17:00 → 09:00) always did, and since `window_offset` a night shift's
    morning-hours window does too. Pass the pair and the answer names both days;
    omit it and this is exactly the list it has always returned, which is what
    keeps the two-argument callers correct."""
    try:
        day = datetime.strptime(str(date)[:10], "%Y-%m-%d")
    except ValueError:
        return [str(date)[:10]]
    span = max(0, int(plus or 0))
    if win is not None and (overnight(win) or window_offset(shift, win)):
        span += 1
    return [(day + timedelta(days=k)).strftime("%Y-%m-%d")
            for k in range(span + 1)]


def _span(word: str, n: int) -> str:
    """How the prompt names a run of labels: «W 1/1», or «W 1/n» … «W n/n»."""
    return f"«{word} 1/{n}»" if n <= 1 else f"«{word} 1/{n}» … «{word} {n}/{n}»"


def _prompt(*, task: str, note: str, criteria: str,
            n_images: int, omitted: int, n_examples: int = 0,
            screen_dates: bool = False) -> str:
    # NOTE the parameters that are gone: date, shift, win. The model is not told
    # which day the report is for, which hours are allowed, or that shifts
    # exist. It transcribes clocks; `date_flags()` compares them. Two whole
    # classes of bug went with them — a model that anchored its READING on the
    # report date printed above it, and an overnight window it had to reason
    # across midnight about (which flagged a correct 02:00 photo every night).
    #
    # `screen_dates` is the ONE thing about the rule the model is now told, and
    # it is a question of what may be READ, never of what passes: with it, a date
    # printed inside the app or document counts as a date worth transcribing.
    # It rides on `time_check` being off (see `resolve_time_check`) because the
    # two are the same fact from either end — a task judged by the day alone is
    # exactly a task whose proof carries a day and no clock, and telling the
    # model to ignore that day left `date_flags` with nothing to judge, which is
    # how an honest dashboard screenshot became `no_date`. The model still is not
    # told WHICH day is expected, so it cannot anchor on one.
    # Relevance is asked against the task name plus its `note_*` description —
    # the same line the leader reads in the bot for what to photograph. It is
    # deliberately lenient: the failure it exists to catch is a photo about
    # something else entirely (yesterday's screenshot, a different form, a
    # personal picture), not a weak photo of the right thing. A strict reading
    # would double-flag every `not_proven` row and make the chip meaningless.
    what = f"«{task}»" + (f" — {note}" if note else "")
    note_line = f"TALAB QILINGAN ISBOT: {note}\n" if note else ""
    match_block = (
        "2) MAVZU MOSLIGI. Bu vazifa uchun aynan nima suratga olinishi kerakligi "
        f"yuqorida yozilgan: {what}.\n"
        "Rasm(lar) shu narsani ko'rsatyaptimi?\n"
        "- Ha, ya'ni rasm shu vazifaga aloqador — matches_task=true.\n"
        "- Yo'q, ya'ni rasm butunlay boshqa narsa: boshqa hujjat yoki shakl, "
        "boshqa jarayon, shaxsiy surat, tasodifiy ekran, vazifaga hech qanday "
        "aloqasi yo'q rasm — matches_task=false.\n"
        "MUHIM: ikkilansang matches_task=true qo'y. Rasm mavzuga aloqador "
        "bo'lsa-yu sifatsiz, chala yoki to'liq bo'lmasa — bu MAVZU muammosi "
        "EMAS, buni keyingi savolda ayt."
    )
    if criteria:
        done_block = (
            "3) ISBOT. Quyida vazifa qanday bajarilgan hisoblanishi yozilgan. "
            "Rasm(lar) shu talabni bajarilganini KO'RSATyaptimi?\n"
            f"TALAB: {criteria}\n"
            "Agar rasm talabga aloqador bo'lmasa, yarim bajarilgan bo'lsa, bo'sh "
            "shakl/jadval ko'rsatsa yoki talabni tasdiqlamasa — proves_done=false."
        )
    elif n_examples:
        # No written requirement, but examples exist — they ARE the requirement:
        # an admin who uploaded a reference photo without authoring text has
        # still said what done looks like, and the question can run against it.
        done_block = (
            "3) ISBOT. Bu vazifa uchun yozma talab kiritilmagan, lekin NAMUNA "
            "rasm(lar) berilgan. Tekshirilayotgan rasm(lar) namunadagidek "
            "bajarilgan ishni ko'rsatsa — proves_done=true; bo'sh, chala yoki "
            "namunadagidan butunlay boshqa holat ko'rinsa — proves_done=false."
        )
    else:
        done_block = (
            "3) ISBOT. Bu vazifa uchun yozma talab kiritilmagan, shuning uchun "
            "BAJARILGANLIK darajasini baholama: yuqoridagi mavzu mosligi tekshiruvi "
            "o'tgan bo'lsa — proves_done=true qo'y."
        )
    # Example reference images ride in FRONT of the proof photos. The model has
    # to be told the order and — critically — that an example's own timestamp is
    # exempt from question 1: an example is an old photo by definition, and
    # without the carve-out the date check would flag every proof against the
    # example's clock.
    # Every image arrives behind its own label (`image_labels`), and the model
    # is told to go by the labels alone. Told only the ORDER, Claude counted the
    # examples as proofs (2026-10-19): it transcribed an example's clock as the
    # proof's — a date rejection on an honest screenshot — named a «third photo»
    # on a two-photo report, and failed a proof over an example's older date.
    if n_examples:
        intro = (
            f"Senga avval {n_examples} ta NAMUNA rasm, keyin {n_images} ta "
            f"TEKSHIRILADIGAN isbot rasmi berilgan. Har bir rasmning oldida uning "
            f"yorlig'i turibdi: {_span('NAMUNA', n_examples)}, keyin "
            f"{_span('TEKSHIRILADIGAN RASM', n_images)}. Rasmlarni FAQAT shu "
            f"yorliqlarga qarab ajrat va o'zing qayta raqamlama.\n"
            f"NAMUNA rasmlar — to'g'ri topshirilgan isbot qanday ko'rinishini "
            f"ko'rsatadigan eski misollar. Ular BAHOLANMAYDI: ulardagi sana, soat "
            f"va qiymatlar tekshirilmaydi (eski bo'lishi tabiiy), ular faqat "
            f"taqqoslash uchun berilgan. Quyidagi BARCHA savollar FAQAT "
            f"«TEKSHIRILADIGAN RASM» yorlig'li {n_images} ta rasmga tegishli: "
            f"NAMUNA rasmdagi narsani, sanasini yoki kamchiligini hech qachon "
            f"isbotga yozma."
        )
        ex_date = ("\n- NAMUNA rasmlardagi sana-vaqtni image_date ga YOZMA va "
                   "tekshiruvda ishlatma — faqat TEKSHIRILADIGAN rasmlarnikini o'qi.")
        match_block += (
            "\nNAMUNA rasm(lar) shu vazifa uchun to'g'ri isbot qanday "
            "ko'rinishini ko'rsatadi — tekshirilayotgan rasmni ularga solishtir: "
            "mazmuni o'xshash bo'lishi kutiladi, sanasi va qiymatlari farq "
            "qilishi tabiiy.")
    else:
        intro = (f"Senga bitta vazifa uchun {n_images} ta isbot rasmi berilgan; "
                 f"har birining oldida {_span('TEKSHIRILADIGAN RASM', n_images)} "
                 f"yorlig'i turibdi.")
        ex_date = ""
    # How question 3 is judged, whatever the task: the three ways a correct
    # proof was refused on 19 Oct. A date is the system's question, not the
    # model's (it failed a camera proof «taken on another day» — every stamp
    # read 19.10); a fault is refused only when it is SEEN (a uniform «not
    # clearly visible» is not a missing uniform — the rule the task-3 sleeve
    # text already states for arms); and the written rule outranks the example
    # (a worker beside a vagonetka passes task 6 whatever the example shows).
    judge_rules = (
        "3-savolni qanday baholash kerak:\n"
        "- Sana va soat ISBOT savoliga TA'SIR QILMAYDI: rasm qaysi kunda yoki "
        "soatda olinganini bu yerda hisobga olma (buni tizim alohida "
        "tekshiradi). Sana sababli proves_done=false QO'YMA.\n"
        "- Kamchilik (stoldagi ortiqcha narsa, formasiz ishchi, yalang'och bilak "
        "va h.k.) uchun proves_done=false faqat o'sha kamchilik rasmda haqiqatan "
        "KO'RINSA qo'yiladi (qisman ko'rinsa ham). Biror narsani ajratib bo'lmasa "
        "— kichik, xira yoki qisman yopiq bo'lsa — buni kamchilik deb hisoblama. "
        "Lekin talab qilingan narsaning O'ZI (masalan to'ldirilgan jadval yoki "
        "bajarilgan ish) ko'rinishi shart. TALABda boshqacha yozilgan bo'lsa — "
        "TALAB ustun.")
    if criteria and n_examples:
        judge_rules += (
            "\n- Qaror TALAB bo'yicha qilinadi. NAMUNA — to'g'ri isbotning faqat "
            "BITTA misoli: rasm namunadan farq qilsa-yu TALABni bajarsa — "
            "proves_done=true.")
    omit = (f"\nEslatma: bu vazifada ko'proq rasm bor, faqat birinchi "
            f"{n_images} tasi yuborildi ({omitted} tasi yuborilmadi).") if omitted else ""
    # Question 1, in its two forms — which SOURCES may be read, and when to add
    # no entry at all. Everything after it (the field list, the day-first format,
    # the discarded year) is shared, because those are facts about transcription
    # and not about the rule.
    #
    # Strict: only a system clock or a camera stamp, and an in-app date is
    # explicitly BANNED — it does not say when a photo was taken, which is the
    # question that mode asks.
    #
    # Date-only: the same sources PLUS the date printed on screen, and EVERY
    # visible date is listed rather than one per photo. Both follow from the
    # judgement: `clock_in_window(times=False)` passes on ANY matching day
    # because one screen legitimately shows several (a register filtered to
    # today still lists last week's rows), so the model must hand over all of
    # them; withholding the one the filter shows was what left an honest proof
    # with no readable date at all.
    if screen_dates:
        date_block = """1) SANA. Sen rasmda KO'RINGAN SANANI O'QIYSAN. Bu vazifada rasm QACHON
(soat necha) olingani tekshirilmaydi — soat ko'rinmasa, bu muammo emas. Sana
quyidagilarning HAR BIRIDAN o'qilishi mumkin:
   a) TIZIM SOATI — Windows'da pastki o'ng burchakda, macOS'da yuqori o'ng
      burchakda, telefonda eng yuqori holat satridagi sana-vaqt;
   b) KAMERA MUHRI — kamera rasmga bosgan sana-vaqt yozuvi;
   c) EKRANDAGI, ya'ni ILOVA yoki HUJJAT ICHIDAGI SANA — bu vazifada BU HAM
      TO'LIQ HISOBGA OLINADI: ilovadagi sana filtri («17-avgust, 2026» kabi),
      jadval yoki ro'yxat qatoridagi sana, hujjat/shakl sarlavhasidagi sana,
      qo'lda yozilgan sana.

Ekranda BIR NECHTA sana bo'lsa — masalan yuqorida filtr sanasi, pastda
qatorlarning sanalari — HAMMASINI yoz, har biri uchun alohida yozuv qo'sh (eng
ko'p 8 ta: avval filtr yoki sarlavha sanasi, keyin qatorlardagi sanalar).
Qaysi biri to'g'ri kelishini tizim o'zi hisoblaydi.

Sen sanani BAHOLAMAYSAN — faqat O'QIYSAN va yozasan. Qaysi sana kutilayotgani
senga aytilmagan; taxmin qilma va o'zingdan sana qo'shma."""
    else:
        date_block = """1) SOAT. Sen rasm QACHON OLINGANINI O'QIYSAN. Buning uchun FAQAT quyidagi
manbalardan biri hisobga olinadi:
   a) KOMPYUTER SKRINSHOTI — operatsion tizim soati skrinshot ichida ko'rinadi:
      Windows'da pastki o'ng burchakda (masalalar panelida), macOS'da yuqori
      o'ng burchakda (menyu satrida);
   b) TELEFON SKRINSHOTI — telefonning O'Z holat satridagi (status bar) soat:
      rasmning eng yuqori chekkasidagi, batareya, signal va Wi-Fi belgilari
      turgan ingichka satr. Android'da soat va sana odatda chap tomonda
      («15:10 pay, 13 avg» yoki «15:10 чт, 13 авг»), iPhone'da chap yuqorida.
      Bu satr juda KICHIK yozilgan bo'ladi — uni diqqat bilan o'qi; u rasmda
      bor ekan, «soat ko'rinmadi» deb yozma;
   c) EKRAN SURATI — o'sha kompyuter yoki telefon soati kamera bilan olingan
      ekran suratida ko'rinadi;
   d) KAMERA MUHRI — kamera rasmga avtomatik bosgan sana-vaqt yozuvi.

MUHIM: ILOVA yoki HUJJAT ICHIDAGI vaqt — masalan ro'yxatdagi «14:30 - 15:30»
kabi jadval vaqtlari, jadval katagidagi sana, «Период» yoki «Sana» ustuni,
blank/shakl sarlavhasidagi sana, qo'lda yozilgan sana — rasm qachon olinganini
BILDIRMAYDI. Uni sana sifatida ISHLATMA. U to'g'ri ko'rinsa ham, yuqoridagi
manbalardan biri bo'lmasa — sana tasdiqlanmagan hisoblanadi. Ya'ni soat FAQAT
ekranning eng chekkasidagi tizim satridan yoki kamera muhridan o'qiladi.

Sen sanani BAHOLAMAYSAN — faqat O'QIYSAN va yozasan. To'g'ri yoki noto'g'ri
ekanini keyin tizim o'zi hisoblaydi. Qaysi sana kutilayotgani senga aytilmagan;
taxmin qilma va hisobot sanasiga moslashtirma."""
    # The "add no entry" rules, per mode: what counts as nothing to transcribe
    # differs exactly as the source list does.
    empty_rules = ("""
- Rasmda hech qanday sana ko'rinmasa — o'sha rasm uchun yozuv QO'SHMA. Hech
  qaysi rasmda sana bo'lmasa, clocks bo'sh ro'yxat bo'ladi. O'ylab yoki taxmin
  qilib sana YOZMA.
- Sana ko'rinib, soati ko'rinmasa — yozuvni qo'sh, day va month ni to'ldir,
  time ni "" qoldir. Bu vazifada bu KAMCHILIK emas."""
                   if screen_dates else """
- Yuqoridagi manbalardan hech biri ko'rinmasa (yoki faqat ilova/hujjat ichidagi
  vaqt bo'lsa) — o'sha rasm uchun yozuv QO'SHMA. Hech qaysi rasmda soat
  bo'lmasa, clocks bo'sh ro'yxat bo'ladi.
- Faqat SOAT ko'rinib, kun ham oy ham ko'rinmasa — yozuvni qo'sh, time ni to'ldir,
  day=0 va month=0 qoldir.""")
    entry_line = ("Topilgan HAR BIR sana uchun clocks ro'yxatiga bitta yozuv qo'sh:"
                  if screen_dates
                  else "Har bir TEKSHIRILADIGAN rasm uchun clocks ro'yxatiga bitta yozuv qo'sh:")
    source_line = ("  source — qayerdan o'qiding: «windows», «macos», «telefon», "
                   "«camera», «ekran» (ilova ichidagi sana)."
                   if screen_dates else
                   "  source — qayerdan o'qiding: «windows», «macos», «telefon», «camera».")
    return f"""Sen zavod liderlarining kunlik hisobotlarini tekshiruvchi auditorsan.
{intro}

VAZIFA: {task}
{note_line}{omit}

Quyidagi savollarga javob ber:

{date_block}

{entry_line}
  raw    — ekranda qanday yozilgan bo'lsa shundayligicha, butun satr (masalan
           «04.08.2026 14:22» yoki «15:10 чт, 13 авг.»);
  day    — kun raqami (1-31), ko'rinmasa 0;
  month  — oy raqami (1-12), ko'rinmasa 0;
  time   — soat «SS:DD» ko'rinishida (24 soatlik), ko'rinmasa "";
{source_line}

Mahalliy format KUN.OY.YIL, ya'ni 04.08.2026 = 4-avgust (4-yanvar emas), demak
day=4, month=8. Oy nomi qisqartma bo'lishi mumkin (Avg / Авг / Aug = 8).

YIL kerak emas — uni yozma. Bu manbalar ko'pincha yilni ko'rsatmaydi (macOS
menyu satri odatda faqat «Sesh 4 Avg 14:22» deb yozadi), va yil hisobga
olinmaydi.
{empty_rules}{ex_date}

{match_block}

{done_block}

{judge_rules}

4) O'QILISHI. Rasm juda xira, qorong'i yoki kesilgan bo'lib, hech narsani
aniqlab bo'lmasa — readable=false.

Sabablarni TO'RT tilda yoz (reason_uz — o'zbek lotin, reason_uz_cyrl — o'zbek
kirill alifbosida, reason_ru — rus, reason_en — ingliz). Har biri 1-2 qisqa jumla, oddiy
matn, markdown ishlatma. Sababda MAVZU va ISBOT haqida yoz — sana to'g'ri yoki
noto'g'ri ekani haqida HECH NARSA yozma (buni tizim o'zi hisoblaydi va o'zi
yozadi). Soatni qayerdan o'qiganingni ayta olasan («Windows soati», «macOS menyu
satri», «kamera muhri»). Rasmni tilga olsang, uning TEKSHIRILADIGAN raqamini yoz
(«1-rasm» = «TEKSHIRILADIGAN RASM 1/{n_images}»): tekshiriladigan rasm jami
{n_images} ta, undan katta raqamli rasm yo'q; NAMUNA rasmlarni sababda tilga olma.
Muammo bo'lmasa — qisqa tasdiq yoz."""


def image_labels(n_examples: int, n_images: int) -> list[str]:
    """The line sent right BEFORE each image (`gemini.labelled`), examples
    first — the order `review_one` sends them in and `_prompt` describes."""
    return ([f"NAMUNA {i}/{n_examples} — faqat taqqoslash uchun. Bu rasm "
             f"BAHOLANMAYDI: undagi sana, soat va mazmun tekshirilmaydi."
             for i in range(1, n_examples + 1)]
            + [f"TEKSHIRILADIGAN RASM {i}/{n_images}"
               for i in range(1, n_images + 1)])


# ── image fetching ───────────────────────────────────────────────────────────

_DRIVE_ID = re.compile(r"(?:/file/d/|/d/|[?&]id=)([A-Za-z0-9_-]{16,})")


def _looks_like_image(content: bytes, ctype: str) -> bool:
    if (ctype or "").lower().startswith("image/"):
        return True
    # Drive hands back an HTML interstitial with a 200 for anything it will not
    # serve directly; sniffing the magic bytes is what catches that.
    return content[:3] == b"\xff\xd8\xff" or content[:8] == b"\x89PNG\r\n\x1a\n" \
        or content[:4] == b"RIFF" or content[:2] == b"BM"


def _host_is_public(host: str) -> bool:
    """False if the host resolves to any private / loopback / link-local /
    reserved address — the targets an SSRF would use to reach internal services
    or a cloud metadata endpoint. Every resolved address must be public."""
    if not host:
        return False
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False
    for info in infos:
        try:
            addr = ipaddress.ip_address(info[4][0])
        except ValueError:
            return False
        if (addr.is_private or addr.is_loopback or addr.is_link_local
                or addr.is_reserved or addr.is_multicast or addr.is_unspecified):
            return False
    return True


def _ssrf_safe_get(client: httpx.Client, url: str, max_redirects: int = 5) -> httpx.Response:
    """GET that follows redirects manually, re-checking at EVERY hop that the
    scheme is http(s) and the host resolves only to public addresses. httpx's
    built-in follow_redirects can't gate the intermediate request to an internal
    host after a redirect; this does. Raises httpx.HTTPError on a blocked hop."""
    current = url
    for _ in range(max_redirects + 1):
        parsed = urlparse(current)
        if parsed.scheme not in ("http", "https"):
            raise httpx.HTTPError(f"blocked URL scheme: {parsed.scheme or 'none'}")
        if not _host_is_public(parsed.hostname or ""):
            raise httpx.HTTPError("blocked non-public host")
        res = client.get(current, follow_redirects=False)
        if res.is_redirect and res.headers.get("location"):
            current = urljoin(current, res.headers["location"])
            continue
        return res
    raise httpx.HTTPError("too many redirects")


def fetch_sheet_image(url: str) -> tuple[bytes, str]:
    """Bytes for one Google-Form photo URL. Drive links are rewritten to a
    direct-content host first — the share URL the form writes returns an HTML
    viewer page, not the image.

    The URL comes from a spreadsheet/Form cell, so it is untrusted: every fetch
    goes through _ssrf_safe_get, which blocks non-http(s) schemes and any host
    resolving to an internal address at every redirect hop."""
    candidates = [url]
    m = _DRIVE_ID.search(url or "")
    if m and "drive.google.com" in url:
        fid = m.group(1)
        candidates = [f"https://lh3.googleusercontent.com/d/{fid}=w1600",
                      f"https://drive.google.com/uc?export=download&id={fid}",
                      url]
    last = ""
    with httpx.Client(timeout=_TIMEOUT) as client:
        for cand in candidates:
            try:
                res = _ssrf_safe_get(client, cand)
            except httpx.HTTPError as exc:
                last = str(exc)
                continue
            if res.status_code != 200:
                last = f"HTTP {res.status_code}"
                continue
            ctype = res.headers.get("content-type", "")
            if _looks_like_image(res.content, ctype):
                return res.content, (ctype.split(";")[0] or "image/jpeg")
            last = "not an image (Drive permissions?)"
    raise ValueError(f"photo unreachable: {last or 'unknown'}")


def fetch_bot_image(file_id: str) -> tuple[bytes, str]:
    """Bytes for one archived Telegram proof photo."""
    token = settings.telegram_bot_token
    if not token:
        raise ValueError("telegram bot token not configured")
    with httpx.Client(timeout=_TIMEOUT, follow_redirects=True) as client:
        meta = client.get(f"{_TG_API}/bot{token}/getFile", params={"file_id": file_id})
        if meta.status_code != 200:
            raise ValueError(f"getFile HTTP {meta.status_code}")
        path = ((meta.json().get("result") or {}).get("file_path")) or ""
        if not path:
            raise ValueError("file no longer on Telegram")
        res = client.get(f"{_TG_API}/file/bot{token}/{path}")
        if res.status_code != 200:
            raise ValueError(f"download HTTP {res.status_code}")
        return res.content, res.headers.get("content-type", "image/jpeg").split(";")[0]


# ── discovery ────────────────────────────────────────────────────────────────

def _existing_refs(db: Session) -> set[str]:
    return {r[0] for r in db.query(LeaderAiReview.ref).all()}


FLOOR_SETTING = "leader_ai_floor"

# Where AI review begins when nobody has moved it. The startup migration pins
# this; the admin «Tarixni tozalash» form can move it afterwards.
#
# **Deliberately the same day as `AUTO_FROM`** (user, 2026-08-14: "It should be
# 13.08, we don't need the reports from 11.08"). It sat at 11 Aug — the day the
# reworked criteria came in — which left the platform stating two different
# start dates: the activity strip said review began on the 11th while every
# scoring surface said the 13th, and nothing on screen explained that they
# answer different questions. One date now means one thing.
#
# Raising it was moved through the flag-guarded purge below rather than typed
# into the DB, so the 11–12 Aug verdicts go with it — a floor above verdicts
# that still show in the triage queue is the same contradiction in a new place.
DEFAULT_FLOOR = "2026-08-13"


def floor_date(db: Session) -> str | None:
    """The first date AI review covers ("YYYY-MM-DD"), or None for everything.

    Reports dated BEFORE the floor are out of scope: neither `discover()` nor
    `queue_report()` will queue them. This is what makes a purge of old
    verdicts permanent — discovery back-fills "everything ever filed", so
    without the floor the next pass would re-insert every deleted row as
    `pending` and the drain would re-spend the quota re-judging history nobody
    wants judged. Set by the one-shot purge in app/startup.py and, since the
    history can now be cleared from the page, by `set_floor` below.
    """
    row = db.query(AppSetting).filter_by(key=FLOOR_SETTING).first()
    return row.value if row is not None and row.value else None


def set_floor(db: Session, date: str | None) -> str | None:
    """Move (or lift) the review floor. Returns what it now is.

    Deliberately allows LOWERING it as well as raising it: an operator who
    cleared too much has to be able to widen the window again, and the only
    cost of a lower floor is that discovery re-finds the reports below it —
    which is exactly what they would be asking for.
    """
    row = db.query(AppSetting).filter_by(key=FLOOR_SETTING).first()
    value = (date or "").strip()
    if not value:
        if row is not None:
            db.delete(row)
            db.commit()
        return None
    if row is None:
        db.add(AppSetting(key=FLOOR_SETTING, value=value))
    else:
        row.value = value
    db.commit()
    log.info("leader-ai: review floor set to %s", value)
    return value


def discover(db: Session) -> int:
    """Insert `pending` rows for every reviewable (report, task) not yet known.
    Reviewable = the leader answered YES and attached at least one photo; a
    "no" with a written reason has no image to judge.

    A paused shift (`REVIEW_PAUSED_SHIFTS`) is not reviewable while the pause
    holds — skipped here rather than filtered at the drain, so the queue never
    fills with rows nothing will ever take out of it and the «N queued» figure
    on the page keeps meaning what it says. A REHEARSAL day
    (`LeaderUnitSetting.bot_from`) is skipped for the same reason and one more:
    its photos are a unit learning the buttons, they cost a Gemini call each,
    and nothing on the platform will ever show what the model said about them."""
    known = _existing_refs(db)
    floor = floor_date(db)
    added = 0
    # A day an admin took out of the results: its number counts nowhere, so a
    # verdict on it is a Gemini call spent on a photo that can move nothing —
    # the same reasoning as a rehearsal day. Both halves, from one call: the
    # day's own exclusion, and the leader's open-ended cutoff. Loaded HERE, not
    # inside the bot block, because BOTH layers below read it.
    dropped, cut = leader_exclusions.preload(db)

    # ── bot layer ────────────────────────────────────────────────────────────
    days_q = db.query(LeaderTaskDay).filter(LeaderTaskDay.closed_at.isnot(None))
    if floor:
        days_q = days_q.filter(LeaderTaskDay.date >= floor)
    days = {d.id: d for d in days_q.all()}
    if days:
        shifts = {m.id: m.shift for m in db.query(Manager).all()}
        rehearsing = leader_bot.bot_from_floors(db)
        picks = leader_bot.source_overrides(db)
        with_media ={r[0] for r in db.query(LeaderTaskMedia.entry_id).distinct().all()}
        entries = (
            db.query(LeaderTaskEntry)
            .filter(LeaderTaskEntry.day_id.in_(days.keys()),
                    LeaderTaskEntry.done.is_(True))
            .all()
        )
        for e in entries:
            if added >= DISCOVER_CAP:
                break
            ref = bot_ref(e.id)
            if ref in known or e.id not in with_media:
                continue
            d = days[e.day_id]
            if review_paused(shifts.get(d.manager_id)):
                continue
            if leader_bot.training(shifts.get(d.manager_id), d.manager_id,
                                   d.date, rehearsing,
                                   leader_id=d.leader_id, overrides=picks,
                                   per_cell=d.cell_id is not None):
                continue
            if leader_exclusions.excluded(db, d.leader_id, d.date,
                                          pairs=dropped, cuts=cut):
                continue
            db.add(LeaderAiReview(
                ref=ref, source="bot", date=d.date, task_id=e.task_id,
                leader_id=d.leader_id, manager_id=d.manager_id,
                shift=leader_shift.day_shift(db, d.leader_id, d.date,
                                             shifts.get(d.manager_id)),
                status="pending", flags=[],
            ))
            known.add(ref)
            added += 1

    # ── sheet layer ──────────────────────────────────────────────────────────
    # A review's date and shift are a SNAPSHOT of its source row taken when it
    # was first seen, and both can move underneath it: the leaders sheet re-dates
    # a night row to the shift it reports on (services/leader_tasks.filed_date),
    # and a unit can be switched between shifts in the Profiles tab. Either one
    # leaves the verdict being judged against the wrong window — a shift-2 row
    # stranded on tomorrow is checked against a window that has not opened, so
    # every real photo in it reads as the wrong date. Re-stamping known refs
    # below is what keeps the queue in step; verdicts already written are left
    # alone (the recheck modal re-runs any slice on purpose).
    drift = {
        ref: (rid, date, sh) for rid, ref, date, sh in db.query(
            LeaderAiReview.id, LeaderAiReview.ref,
            LeaderAiReview.date, LeaderAiReview.shift,
        ).filter(LeaderAiReview.source == "sheet").all()
    }
    fixed = 0
    if added < DISCOVER_CAP:
        rows_q = db.query(LeaderChecklist)
        if floor:
            rows_q = rows_q.filter(LeaderChecklist.date >= floor)
        rows = rows_q.order_by(LeaderChecklist.date.desc()).all()
        if rows:
            managers = db.query(Manager).all()
            # Relabel BEFORE matching, exactly as /api/leaders does: the unit
            # decides the shift, and the shift decides which timestamps count
            # as on time. A mismatched unit would judge every night photo of a
            # relabeled row against the wrong window.
            sup = supervisor_match(
                managers, {relabel_supervisor(r.supervisor) for r in rows if r.supervisor}
            )
            lead = leader_match(
                db.query(RoleProfile).filter(RoleProfile.role == "leader").all(),
                {(r.leader, (sup.get(relabel_supervisor(r.supervisor)) or {}).get("id"))
                 for r in rows if r.leader},
            )
            for r in rows:
                if added >= DISCOVER_CAP:
                    break
                info = sup.get(relabel_supervisor(r.supervisor)) or {}
                who = lead.get((r.leader, info.get("id"))) or {}
                # Paused shifts queue nothing — but their KNOWN refs still get
                # the drift re-stamp below, so a row that moved day or unit is
                # accurate the moment the pause lifts instead of carrying a
                # stale window into its first verdict.
                paused = review_paused(info.get("shift"))
                # …and out of the results entirely: an admin excluded the day,
                # or the leader stopped counting on or before it. Known refs
                # still fall through to the drift re-stamp below — the same
                # carve-out `paused` keeps — so a row that moved day or unit is
                # accurate the moment somebody lifts the decision.
                gone = leader_exclusions.excluded(
                    db, who.get("id"), r.date, leader_name=r.leader,
                    pairs=dropped, cuts=cut)
                for tk in (r.tasks or []):
                    if not tk.get("done") or not _sheet_photos(tk):
                        continue
                    ref = sheet_ref(r, int(tk.get("id") or 0))
                    if ref in known:
                        # Known ref: nothing to queue, but re-stamp it if its
                        # source row has moved day or unit shift since. Only
                        # while the row still RESOLVES to a unit — a transient
                        # name-matching miss must never rewrite a review's shift
                        # to "unknown", which would re-judge a night photo
                        # against shift 1's calendar day.
                        was = drift.get(ref)
                        if was and info.get("id") and (
                                was[1] != r.date or was[2] != info.get("shift")):
                            db.query(LeaderAiReview).filter_by(id=was[0]).update(
                                {"date": r.date, "shift": info.get("shift")})
                            fixed += 1
                        continue
                    if paused or gone:
                        continue
                    db.add(LeaderAiReview(
                        ref=ref, source="sheet", date=r.date,
                        task_id=int(tk.get("id") or 0),
                        leader_id=who.get("id"), manager_id=info.get("id"),
                        shift=info.get("shift"), status="pending", flags=[],
                    ))
                    known.add(ref)
                    added += 1
                    if added >= DISCOVER_CAP:
                        break

    if added or fixed:
        db.commit()
    if added:
        log.info("leader-ai: queued %s new review(s)", added)
    if fixed:
        log.info("leader-ai: re-stamped %s review(s) whose source row changed "
                 "day or shift", fixed)
        # A re-stamped row is judged against a different day — and, if its unit
        # moved shift, a different window. Both are inputs to the date verdict,
        # so it is recomputed here rather than left as an artifact that used to
        # need a paid re-check to clear.
        sync_date_flags(db)
    return added


def restamp(db: Session) -> int:
    """Re-point EXISTING sheet verdicts at the day and shift their source row
    now has, then — when any moved — re-derive the date flags. Returns how
    many moved.

    Queues NOTHING — that is the entire reason it exists as its own function.
    The sheet Refresh must be able to correct verdicts it invalidated without
    calling `discover()`, which is the one door allowed to hand new reports to
    the AI (see the «Tekshirish» rule): a Refresh that also queued would be a
    bulk auto-trigger nobody asked for.

    Why it is needed at all: `sheets_sync` re-dates a night row onto the night
    it reports on (`leader_tasks.filed_date`), and a unit can be moved between
    shifts. Both change which window a photo is judged against, and until now a
    verdict stranded on the old day stayed wrong until someone paid for a
    re-check.
    """
    known = {ref: (rid, date, sh) for rid, ref, date, sh in db.query(
        LeaderAiReview.id, LeaderAiReview.ref,
        LeaderAiReview.date, LeaderAiReview.shift,
    ).filter(LeaderAiReview.source == "sheet").all()}
    if not known:
        return 0
    floor = floor_date(db)
    rows_q = db.query(LeaderChecklist)
    if floor:
        rows_q = rows_q.filter(LeaderChecklist.date >= floor)
    rows = rows_q.all()
    if not rows:
        return 0
    managers = db.query(Manager).all()
    # Relabel BEFORE matching, exactly as /api/leaders and discover() do: the
    # unit decides the shift and the shift decides the window, so a mismatched
    # unit would re-stamp a night row onto shift 1's calendar day.
    sup = supervisor_match(
        managers, {relabel_supervisor(r.supervisor) for r in rows if r.supervisor})
    fixed = 0
    for r in rows:
        info = sup.get(relabel_supervisor(r.supervisor)) or {}
        if not info.get("id"):
            # A transient name-matching miss must never rewrite a shift to
            # "unknown" — that alone would re-judge every night photo on the row
            # against shift 1's hours.
            continue
        for tk in (r.tasks or []):
            was = known.get(sheet_ref(r, int(tk.get("id") or 0)))
            if was and (was[1] != r.date or was[2] != info.get("shift")):
                db.query(LeaderAiReview).filter_by(id=was[0]).update(
                    {"date": r.date, "shift": info.get("shift")})
                fixed += 1
    if fixed:
        db.commit()
        log.info("leader-ai: re-stamped %s verdict(s) after a sheet refresh", fixed)
        # Only a row this pass MOVED has a date input that changed, so only then
        # is the corpus re-derived — `discover()`'s own rule. Walked
        # unconditionally, every Refresh press loaded every verdict ever written
        # (most of a 19 s press on 2026-10-07, «Server was slow»); the boot
        # still walks it whole as the catch-all.
        sync_date_flags(db)
    return fixed


# Source rows walked by the census below. Every other number in the range
# summary is an exact aggregate over `leader_ai_reviews`; this one reads the two
# COLLECTION layers, and the sheet layer keeps its tasks in JSON, so it is
# bounded and says when the bound was hit rather than becoming the slowest read
# on the platform.
CENSUS_CAP = 20000


def undiscovered(db: Session, *, date_from: str | None = None,
                 date_to: str | None = None) -> dict:
    """Reviewable proof rows that have NEVER been queued, one tuple each.

    Discovery is deliberately not automatic (see `register_drain_job`): a report
    only gets a `leader_ai_reviews` row when somebody presses something. So the
    work that has never been checked is precisely the work that has no row at
    all — and a summary reading only that table answers "no proof photos in this
    range" for the exact range «Tekshirilmagan» exists to fix. That answer is
    never true, and it is the one the operator sees when they most need a
    number.

    This finds what `discover()` WOULD insert without inserting it: the same
    reviewability rule (the leader answered yes and attached a photo), the same
    floor, the same unit/leader resolution. A census taken by a looser rule
    would promise rows the button then never queues.

    Narrowed by DATE only. Each row comes back carrying its own
    `(report_key, shift, manager_id, leader_id, task_id)`, so the caller narrows
    by WHO — and by WHICH TASK — in memory and tallies the very same rows per
    dimension for the pickers — one scan, and no way for the summary and the
    option lists to disagree about what is out there.

    The task id is on the tuple for the same reason the other three are: the
    re-check modal filters by task, and a census that could not say which task
    a never-queued row belongs to would report one number under the bar and let
    the button queue another.

    Returns `{"rows": [(key, shift, manager_id, leader_id, task_id), …],
    "approx": bool}`.
    """
    floor = floor_date(db)
    known = _existing_refs(db)
    out: list[tuple[str, int | None, int | None, int | None, int | None]] = []
    approx = False
    # Loaded for BOTH layers below — the same predicate `discover()` refuses on,
    # because a census and a queue that disagree about one row make a counter
    # that never settles.
    excluded_pairs, excluded_cuts = leader_exclusions.preload(db)

    # ── bot layer ────────────────────────────────────────────────────────────
    # Unit and leader are stamped on the day row, so nothing here needs matching.
    days_q = db.query(LeaderTaskDay.id, LeaderTaskDay.manager_id,
                      LeaderTaskDay.leader_id, LeaderTaskDay.date,
                      LeaderTaskDay.cell_id).filter(
        LeaderTaskDay.closed_at.isnot(None))
    if floor:
        days_q = days_q.filter(LeaderTaskDay.date >= floor)
    if date_from:
        days_q = days_q.filter(LeaderTaskDay.date >= date_from)
    if date_to:
        days_q = days_q.filter(LeaderTaskDay.date <= date_to)
    days = {d: (m, l, dt, c) for d, m, l, dt, c in days_q.all()}

    if days:
        # A day's shift is its unit's shift — the rule discovery stamps with.
        shifts = dict(db.query(Manager.id, Manager.shift).all())
        # Rehearsal days are what `discover()` refuses to queue, so a census
        # that counted them would promise «N unchecked» rows the button then
        # never takes — and the figure would never come down.
        rehearsing = leader_bot.bot_from_floors(db)
        picks = leader_bot.source_overrides(db)
        entries = (
            db.query(LeaderTaskEntry.id, LeaderTaskEntry.day_id,
                     LeaderTaskEntry.task_id)
            .filter(LeaderTaskEntry.day_id.in_(
                        days_q.with_entities(LeaderTaskDay.id).scalar_subquery()),
                    LeaderTaskEntry.done.is_(True),
                    LeaderTaskEntry.id.in_(
                        db.query(LeaderTaskMedia.entry_id).scalar_subquery()))
            .limit(CENSUS_CAP + 1).all()
        )
        if len(entries) > CENSUS_CAP:
            approx = True
            entries = entries[:CENSUS_CAP]
        for eid, day_id, task_id in entries:
            if bot_ref(eid) in known:
                continue
            mgr, ldr, when, cell = days.get(day_id, (None, None, None, None))
            if leader_bot.training(shifts.get(mgr), mgr, when, rehearsing,
                                   leader_id=ldr, overrides=picks,
                                   per_cell=cell is not None):
                continue
            # Excluded days are not "unchecked work waiting" — counting them
            # here would promise «N tekshirilmagan» rows that «Tekshirish» then
            # refuses to take, which is the exact mismatch the rehearsal bound
            # was added to avoid.
            if leader_exclusions.excluded(db, ldr, when, pairs=excluded_pairs,
                                          cuts=excluded_cuts):
                continue
            out.append((f"bot:{day_id}",
                        leader_shift.day_shift(db, ldr, when, shifts.get(mgr)),
                        mgr, ldr, task_id))

    # ── sheet layer ──────────────────────────────────────────────────────────
    rows_q = db.query(LeaderChecklist)
    if floor:
        rows_q = rows_q.filter(LeaderChecklist.date >= floor)
    if date_from:
        rows_q = rows_q.filter(LeaderChecklist.date >= date_from)
    if date_to:
        rows_q = rows_q.filter(LeaderChecklist.date <= date_to)
    rows = (rows_q.order_by(LeaderChecklist.date.desc())
            .limit(CENSUS_CAP + 1).all())
    if len(rows) > CENSUS_CAP:
        approx = True
        rows = rows[:CENSUS_CAP]

    if rows:
        # WHO on a sheet row is a NAME. Matched once for the whole scan, and
        # relabelled BEFORE matching exactly as discovery does it: the unit
        # decides the shift, so a mismatched unit files the row under the wrong
        # one. A name that matches nothing carries NULL and belongs to no unit
        # and no leader — reachable under «All» and nowhere else, which is the
        # honest answer rather than padding it onto somebody who may not own it.
        sup = supervisor_match(
            db.query(Manager).all(),
            {relabel_supervisor(r.supervisor) for r in rows if r.supervisor},
        )
        lead = leader_match(
            db.query(RoleProfile).filter(RoleProfile.role == "leader").all(),
            {(r.leader, (sup.get(relabel_supervisor(r.supervisor)) or {}).get("id"))
             for r in rows if r.leader},
        )
        for r in rows:
            info = sup.get(relabel_supervisor(r.supervisor)) or {}
            who = lead.get((r.leader, info.get("id"))) or {}
            # Out of the results, so `discover()` refuses these — counting them
            # here would promise «N tekshirilmagan» rows the button never takes,
            # and the figure would never come down. The same bound the bot half
            # above keeps, and it has to be the same predicate: a census and a
            # queue that disagree about one row is a counter that never settles.
            if leader_exclusions.excluded(db, who.get("id"), r.date,
                                          leader_name=r.leader,
                                          pairs=excluded_pairs,
                                          cuts=excluded_cuts):
                continue
            for tk in (r.tasks or []):
                if not tk.get("done") or not _sheet_photos(tk):
                    continue
                tid = int(tk.get("id") or 0)
                ref = sheet_ref(r, tid)
                if ref in known:
                    continue
                out.append((report_key(ref), info.get("shift"),
                            info.get("id"), who.get("id"), tid or None))

    return {"rows": out, "approx": approx}


def queue_report(db: Session, *, day: LeaderTaskDay | None = None,
                 row: LeaderChecklist | None = None, force: bool = False) -> int:
    """Queue ONE report's reviewable tasks, by the same rule as `discover()`.

    Exists for the per-task "check now" button: that press must not pay for a
    scan of every report ever filed, which is what `discover()` does and what
    the background drain is for. Matching is done for this row alone — a single
    fuzzy match is cheap, it is the batch of thousands that is not.

    `force` overrides the shift pause (`REVIEW_PAUSED_SHIFTS`) and the rehearsal
    window (`LeaderUnitSetting.bot_from`), and is passed by exactly one caller:
    the admin's per-task «check now», where a person is waiting on the answer
    for a photo they picked. Every other caller is the system deciding by itself
    that a report should be judged — the bot's day close, its auto-close of
    bygone days — and those are what both bounds exist to stop.
    """
    # Reports before the review floor are out of scope — see floor_date().
    floor = floor_date(db)
    when = day.date if day is not None else (row.date if row is not None else None)
    if floor and when and when < floor:
        return 0

    added = 0
    if day is not None:
        mgr = db.query(Manager).filter_by(id=day.manager_id).first()
        if not force and review_paused(mgr.shift if mgr else None):
            return 0
        # A rehearsal day: the unit is learning the bot while its fill-out row
        # is still the record. Nothing displays a verdict on it, so buying one
        # is a Gemini call spent on a photo nobody will ever be shown.
        if not force and leader_bot.training(
                mgr.shift if mgr else None, day.manager_id, day.date,
                leader_bot.bot_from_floors(db),
                leader_id=day.leader_id,
                overrides=leader_bot.source_overrides(db),
                per_cell=day.cell_id is not None):
            return 0
        # Excluded from the results by an admin: nothing this verdict could say
        # can move a number, and the day sends no report. `force` — the admin's
        # own «check now» — still opens it, the same carve-out the shift pause
        # and the rehearsal window both keep.
        if not force and leader_exclusions.excluded(db, day.leader_id, day.date):
            return 0
        entries = db.query(LeaderTaskEntry).filter_by(
            day_id=day.id, done=True).all()
        with_media = {
            r[0] for r in db.query(LeaderTaskMedia.entry_id)
            .filter(LeaderTaskMedia.entry_id.in_([e.id for e in entries] or [0]))
            .distinct().all()
        }
        for e in entries:
            ref = bot_ref(e.id)
            if e.id not in with_media or db.query(LeaderAiReview).filter_by(ref=ref).first():
                continue
            db.add(LeaderAiReview(
                ref=ref, source="bot", date=day.date, task_id=e.task_id,
                leader_id=day.leader_id, manager_id=day.manager_id,
                shift=leader_shift.day_shift(db, day.leader_id, day.date,
                                             mgr.shift if mgr else None),
                status="pending", flags=[],
            ))
            added += 1
    elif row is not None:
        name = relabel_supervisor(row.supervisor)
        info = (supervisor_match(db.query(Manager).all(), {name}) or {}).get(name) or {}
        if not force and review_paused(info.get("shift")):
            return 0
        who = {}
        if row.leader:
            who = (leader_match(
                db.query(RoleProfile).filter(RoleProfile.role == "leader").all(),
                {(row.leader, info.get("id"))},
            ) or {}).get((row.leader, info.get("id"))) or {}
        # Out of the results — see the bot branch above. Matched by profile id
        # AND by the sheet's own spelling, because ~18% of these names never
        # resolve to a profile and a cutoff must still reach those rows.
        if not force and leader_exclusions.excluded(
                db, who.get("id"), row.date, leader_name=row.leader):
            return 0
        for tk in (row.tasks or []):
            if not tk.get("done") or not _sheet_photos(tk):
                continue
            tid = int(tk.get("id") or 0)
            ref = sheet_ref(row, tid)
            if db.query(LeaderAiReview).filter_by(ref=ref).first():
                continue
            db.add(LeaderAiReview(
                ref=ref, source="sheet", date=row.date, task_id=tid,
                leader_id=who.get("id"), manager_id=info.get("id"),
                shift=info.get("shift"), status="pending", flags=[],
            ))
            added += 1
    if added:
        db.commit()
    return added


def drop_rehearsal_pending(db: Session, manager_id: int, bot_from: str | None) -> int:
    """Take a newly-declared rehearsal window's work back OUT of the queue.

    Closing the doors (`discover`, `queue_report`, `queue_task`) stops NEW rows;
    it does nothing about the ones queued in the hours before an admin opened
    the window — and those are precisely the ones this exists for, because a
    unit is usually enrolled in the morning and declared a rehearsal once
    somebody sees how the first tasks went. Left alone they would be spent on
    Gemini and then displayed nowhere, which is the whole thing the window is
    for.

    **Only never-judged rows go**, the same rule as the paused-shift purge:
    `reviewed_at IS NULL AND resolution IS NULL`. A verdict already written is
    an answer somebody may have acted on, and a human ruling is that row's
    terminal state. Nothing is lost either way — `discover()` re-finds every
    one of these refs the moment the window is cleared or moved back.
    """
    if not bot_from:
        return 0
    n = (db.query(LeaderAiReview)
         .filter(LeaderAiReview.source == "bot",
                 LeaderAiReview.manager_id == manager_id,
                 LeaderAiReview.date < bot_from,
                 LeaderAiReview.reviewed_at.is_(None),
                 LeaderAiReview.resolution.is_(None))
         .delete(synchronize_session=False))
    db.commit()
    if n:
        log.info("leader-ai: dropped %s queued row(s) for unit %s rehearsing "
                 "until %s", n, manager_id, bot_from)
    return int(n or 0)


def queue_task(db: Session, day: LeaderTaskDay, entry: LeaderTaskEntry, *,
               force: bool = False) -> int:
    """Queue ONE task's proofs for review — the per-task submission door.

    The whole-day `queue_report` cannot serve this: it queues every reviewable
    task of a day at once, and the point of per-task submission is that a task
    closed at 08:00 is judged at 08:00 while the rest of the day is still being
    worked. Same rules as its sibling, deliberately — the review floor, the
    shift pause, the rehearsal window, and "a task with no photos is not
    reviewable" all decide the same way here, or a unit would be judged by two
    different definitions of what counts as a submission.
    """
    floor = floor_date(db)
    if floor and day.date < floor:
        return 0
    if not entry.done:
        return 0                       # «Yo'q» has no proof to look at
    mgr = db.query(Manager).filter_by(id=day.manager_id).first()
    if not force and review_paused(mgr.shift if mgr else None):
        return 0
    if not force and leader_bot.training(
            mgr.shift if mgr else None, day.manager_id, day.date,
            leader_bot.bot_from_floors(db),
            leader_id=day.leader_id, overrides=leader_bot.source_overrides(db),
            per_cell=day.cell_id is not None):
        return 0                       # rehearsal — see queue_report
    if not force and leader_exclusions.excluded(db, day.leader_id, day.date):
        return 0                       # out of the results — see queue_report
    if not db.query(LeaderTaskMedia).filter_by(entry_id=entry.id).first():
        return 0
    ref = bot_ref(entry.id)
    if db.query(LeaderAiReview).filter_by(ref=ref).first():
        return 0
    db.add(LeaderAiReview(
        ref=ref, source="bot", date=day.date, task_id=entry.task_id,
        leader_id=day.leader_id, manager_id=day.manager_id,
        shift=leader_shift.day_shift(db, day.leader_id, day.date,
                                     mgr.shift if mgr else None),
        status="pending", flags=[],
    ))
    return 1


def verdicts_for(db: Session, day: LeaderTaskDay) -> dict[int, LeaderAiReview]:
    """task_id → the verdict on this day's entries, for the surfaces that print
    a running score while the day is still open (the bot's per-task menu).

    Keyed by task rather than by ref so the caller never has to know how a ref
    is built; one query for the whole menu, because the alternative is thirteen.
    """
    entries = {e.id: e.task_id for e in
               db.query(LeaderTaskEntry).filter_by(day_id=day.id).all()}
    if not entries:
        return {}
    refs = {bot_ref(eid): tid for eid, tid in entries.items()}
    out: dict[int, LeaderAiReview] = {}
    for rev in db.query(LeaderAiReview).filter(LeaderAiReview.ref.in_(list(refs))).all():
        tid = refs.get(rev.ref)
        if tid is not None:
            out[tid] = rev
    return out


def _sheet_photos(task: dict) -> list[str]:
    return [p.strip() for p in (task.get("photo") or "").split(",")
            if "http" in p]


# ── the drain ────────────────────────────────────────────────────────────────

def _images_for(db: Session, rev: LeaderAiReview) -> tuple[list[tuple[bytes, str]], int]:
    """(images, omitted). Raises ValueError when nothing could be fetched."""
    urls: list[str] = []
    file_ids: list[str] = []
    if rev.source == "bot":
        entry_id = int(rev.ref.split(":")[1])
        file_ids = [m.file_id for m in db.query(LeaderTaskMedia)
                    .filter_by(entry_id=entry_id)
                    .order_by(LeaderTaskMedia.pos).all()]
        total = len(file_ids)
        file_ids = file_ids[:MAX_IMAGES]
    else:
        row = _sheet_row(db, rev)
        if row is None:
            raise ValueError("form row is no longer in the sheet")
        task = next((t for t in (row.tasks or [])
                     if int(t.get("id") or 0) == rev.task_id), None)
        if not task:
            raise ValueError("task is no longer on the form")
        urls = _sheet_photos(task)
        total = len(urls)
        urls = urls[:MAX_IMAGES]

    out: list[tuple[bytes, str]] = []
    errs: list[str] = []
    for fid in file_ids:
        try:
            out.append(fetch_bot_image(fid))
        except Exception as exc:
            errs.append(str(exc))
    for u in urls:
        try:
            out.append(fetch_sheet_image(u))
        except Exception as exc:
            errs.append(str(exc))
    if not out:
        raise ValueError("; ".join(errs)[:300] or "no photos could be fetched")
    return out, max(0, total - len(out))


def _sheet_row(db: Session, rev: LeaderAiReview) -> LeaderChecklist | None:
    """Re-find the form row behind a sheet ref. Row ids are recycled by the
    wipe-and-reload sync, so the lookup goes through the durable handle the ref
    was built from — the submission id, or the date + leader spelling."""
    parts = rev.ref.split(":")
    if rev.ref.startswith("sheet:"):
        return db.query(LeaderChecklist).filter_by(submission_id=parts[1]).first()
    who = parts[2] if len(parts) > 3 else ""
    return next(
        (r for r in db.query(LeaderChecklist).filter_by(date=rev.date).all()
         if (r.leader or "").strip().lower()[:60] == who),
        None,
    )


def review_one(db: Session, rev: LeaderAiReview) -> str:
    """Turn one pending row into a verdict.

    Returns what happened, so the drain can tell a per-row problem from a
    systemic one: "done" | "image" (this report's photos are unreachable) |
    "model" (the API rejected the call — every other row will fail the same
    way). Raises GeminiQuotaError upward so the caller stops entirely.
    """
    rev.attempts = (rev.attempts or 0) + 1
    try:
        images, omitted = _images_for(db, rev)
    except Exception as exc:
        rev.status = "error"
        rev.error = str(exc)[:500]
        db.commit()
        return "image"

    # A leader-day on the other shift than the unit's (services/leader_shift)
    # is shown — and judged by — no unit-level example: the unit's describe the
    # unit's shift.
    ex_mid = rev.manager_id
    if leader_shift.foreign(db, rev.leader_id, rev.date, rev.manager_id):
        ex_mid = None
    examples = task_examples(db, rev.task_id, ex_mid, rev.leader_id)
    # Resolved BEFORE the call, not just after it: the rule decides what the
    # model is asked to read (a date-only task's date lives inside the app, and
    # the strict prompt forbids reading it), and the same values then judge what
    # came back. One walk, one answer, no chance of asking one question and
    # grading another.
    win, checked, dayed, timed, plus = date_rule_for(
        db, rev.task_id, rev.manager_id, rev.leader_id, rev.shift, date=rev.date)
    prompt = _prompt(
        task=task_label(db, rev.task_id, rev.manager_id, rev.leader_id,
                        date=rev.date),
        note=task_note(db, rev.task_id),
        # A per-cell checklist's task 3 is judged by its OWN cell's
        # «Jarayonlar» (services/one_process), so the day's cell rides along.
        criteria=criteria_for(db, rev.task_id, rev.manager_id, rev.leader_id,
                              date=rev.date,
                              cell_id=(one_process.day_cell(db, rev.ref)
                                       if rev.task_id == one_process.TASK else None)),
        n_images=len(images), omitted=omitted, n_examples=len(examples),
        # Only DATE-ONLY loosens what may be READ. Time-only asks about the
        # hour, which is exactly what the strict prompt already transcribes —
        # and an in-app date says nothing about it.
        screen_dates=checked and dayed and not timed,
    )
    # Resolved ONCE: the verdict is stamped with the model that answered it,
    # even when an admin moves the reviewer onto another pair mid-call.
    assign = ai_review.active()
    sent = [(raw, mime, label) for (raw, mime), label in
            zip(examples + images, image_labels(len(examples), len(images)))]
    try:
        out = ai_review.generate_json(prompt, sent, _SCHEMA, assign=assign)
    except gemini.GeminiQuotaError:
        # Leave it pending and give the attempt back — the row never got a
        # verdict, and a capped queue head would strand the whole backlog.
        rev.attempts = max(0, (rev.attempts or 1) - 1)
        db.commit()
        raise
    except gemini.GeminiError as exc:
        rev.status = "error"
        rev.error = str(exc)[:500]
        db.commit()
        return "model"

    flags: list[str] = []
    if not out.get("readable", True):
        flags.append("unreadable")
    # Ordered strongest-claim first: "this photo is about something else" is a
    # bigger statement than "it doesn't finish the job", and the chip row reads
    # in this order.
    if not out.get("matches_task", True):
        flags.append("off_topic")
    if not out.get("proves_done", True):
        flags.append("not_proven")

    # The model no longer answers the date question; it hands over what it READ
    # and the window comparison happens here, on our own data.
    #
    # For a proof shot in OUR camera the reading is not needed at all: the
    # capture instant is the server's, recorded when the shutter fired, so the
    # clocks are substituted rather than transcribed and the model is left
    # judging only what it is better at — whether the task is actually done.
    # They go into the SAME field in the same shape, deliberately: every date
    # surface downstream (`date_flags` here, `sync_date_flags` on a window edit,
    # the triage card's date rows, the day report) then reads a camera proof
    # through the code it already has, and an admin who widens a window still
    # gets every affected verdict re-derived for free.
    served = _camera_clocks(db, rev)
    rev.clocks = served if served is not None else _clean_clocks(out.get("clocks"))
    flags += date_flags(rev.clocks, rev.date, win, check=checked, days=dayed,
                        times=timed, plus=plus, shift=rev.shift)
    flags = [f for f in _FLAG_ORDER if f in set(flags)]

    rev.flags = flags
    rev.status = "flagged" if flags else "ok"
    rev.image_date = clocks_text(rev.clocks)[:200] or None
    for l in LANGS:
        setattr(rev, f"reason_{l}", (out.get(f"reason_{l}") or "").strip()[:1500] or None)
    rev.photos = len(images)
    rev.model = assign.model or ai_review.active_model()
    rev.error = None
    rev.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return "done"


# ── the active run's dates: what confines the drain ──────────────────────────
# The record is WRITTEN by the /leader-ai/recheck endpoint, which owns its
# shape; the drain only ever reads the range off it. The key lives here rather
# than in the router because the dependency runs router → service.
RUN_SETTING = "leader_ai_run"


# ── the drain's heartbeat: how "slow" is told apart from "dead" ──────────────
# A queue that is not moving looks IDENTICAL from the page whether the drain is
# grinding through a forty-photo batch, was skipped because another worker holds
# the lock, or broke on the first 429 of the day. The progress bar could only
# ever report the queue's SIZE, so "0 of 49" a minute in was consistent with all
# three — and the operator has no shell to go and read the log with, which is
# the whole reason the re-check button exists at all.
#
# So the drain leaves a note: what it is doing, since when, how far it got and
# why it stopped. ONE app_settings row, REPLACED whole on every write — a merge
# would carry a stale `quota: true` into the next healthy run and permanently
# accuse a working feature. Written cheaply enough to fire after every single
# verdict, because the timestamp IS the pulse: a number that ticks is the only
# evidence of life a bar at 0% can offer.
HEARTBEAT_SETTING = "leader_ai_drain_test" if _TEST_PROCESS else "leader_ai_drain"


def _beat(db: Session, **fields) -> None:
    """Record what the drain is doing. Never raises — a note about the work is
    not worth losing the work over, and this runs inside the drain loop."""
    import json

    try:
        payload = json.dumps({"at": datetime.now(timezone.utc).isoformat(),
                              **fields})
        row = db.query(AppSetting).filter_by(key=HEARTBEAT_SETTING).first()
        if row is None:
            db.add(AppSetting(key=HEARTBEAT_SETTING, value=payload))
        else:
            row.value = payload
        db.commit()
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass
        log.debug("leader-ai: heartbeat write failed", exc_info=True)


def _read_beat(db: Session) -> dict | None:
    """The stored heartbeat, or None. Never raises — every caller is deciding
    whether to do something extra, and a missing note is not a reason to fail."""
    import json

    try:
        row = db.query(AppSetting).filter_by(key=HEARTBEAT_SETTING).first()
        return json.loads(row.value) if row and row.value else None
    except Exception:
        return None


def _note_refused(db: Session, state: str) -> None:
    """Record a kick that lost the race WITHOUT erasing the run that won it.

    `_beat` replaces the row whole, and that is correct for the drain's own
    writes. It was wrong here. A losing kick wrote `state="busy"` over the live
    drain's `running`, over its `done`, its `errors` and its pulse timestamp —
    so pressing "Start now" during a run destroyed the only record of that run,
    and the strip could then answer only "another review is running", with no
    numbers, no age and no owner. Pressing the button for information was the
    one action that removed it, until the winner's next per-verdict beat
    rebuilt it up to three minutes later.

    So: merge the refusal in BESIDE the live record. Only the refusal keys
    move; the winner keeps `at`, and with it the seconds-since counter that is
    the strip's only proof of life. The next real beat replaces the row whole
    and drops the note, which is right — a refusal is news for one pulse.
    """
    import json

    try:
        row = db.query(AppSetting).filter_by(key=HEARTBEAT_SETTING).first()
        cur: dict = {}
        if row is not None:
            try:
                cur = json.loads(row.value) or {}
            except Exception:
                cur = {}
        now = datetime.now(timezone.utc).isoformat()
        # Nothing live to protect: the lock is held by a drain this process
        # never saw — another worker, or one whose record predates it. Then the
        # refusal IS the whole story and stands on its own.
        if cur.get("state") != "running":
            _beat(db, state=state, startedAt=now)
            return
        cur["refusedAt"] = now
        cur["refusedState"] = state
        row.value = json.dumps(cur)
        db.commit()
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass
        log.debug("leader-ai: refusal note failed", exc_info=True)


def _active_run_scope(db: Session) -> dict | None:
    """The slice an operator-started run is waiting on, or None for "anywhere".

    An operator who picks one day — or one brigadir, or shift 2 — is asking for
    that. Until this existed the pickers narrowed the progress bar's denominator
    and NOTHING else: the drain took the newest pending row anywhere, so a
    one-day run quietly walked backwards through the whole corpus spending quota
    on dates nobody asked about, while the bar read "5 of 222 · 2%" beside
    "19,998 left". The who-filters would land in exactly the same trap.

    Returns `{"date_from","date_to","shift","manager_id","leader_id",
    "task_ids"}` with the keys that are set, None for a run carrying no
    narrowing at all (that IS the whole corpus) and for one already drained, so
    a confinement can never outlive its work.
    """
    import json

    row = db.query(AppSetting).filter_by(key=RUN_SETTING).first()
    if row is None:
        return None
    try:
        run = json.loads(row.value)
    except Exception:
        return None            # a corrupt record is /progress's to clean up
    if run.get("drained_at"):
        return None
    # Records written before the who-filters existed carry only the dates; the
    # missing keys read as "no narrowing", which is exactly what they meant.
    scope = {
        "date_from": run.get("from"), "date_to": run.get("to"),
        "shift": run.get("shift"), "manager_id": run.get("manager"),
        "leader_id": run.get("leader"),
        # A LIST, unlike the other four — the modal's task pick is a set of
        # checkboxes, so the run either names some tasks or names none at all.
        # `_start_run` writes None for "every task"; an empty list would read as
        # narrowing here and then filter nothing below, which is the one shape
        # that lets a confined run quietly spend outside its slice.
        "task_ids": run.get("tasks") or None,
    }
    return scope if any(v is not None and v != "" for v in scope.values()) else None


def note_auto_run(db: Session, queued: int, by: str) -> bool:
    """Record an AUTOMATIC queueing as a run, so the progress strip shows it.

    Shift 1's proofs enter the platform on the sheet Refresh and shift 2's when
    a leader closes their bot day. Both have always kicked a drain, and both did
    it invisibly: the rows were queued, the quota was spent, and the page showed
    nothing until somebody opened the AI tab. A hand-off nobody can see is one
    nobody trusts — the operator's only evidence was that a number eventually
    changed.

    Writing the same record `_start_run` writes gives those events the bar, the
    ETA, the Stop button and the detail view for free, because everything that
    reads progress reads this one row.

    **Never displaces a live run.** An operator-started re-check owns the strip
    and, through `_active_run_scope`, the drain's confinement: overwriting it
    would silently widen a run somebody deliberately narrowed to one brigadir.
    A finished record (`drained_at`) is fair game — that run is over, and the
    drain marks it so itself the moment it empties the queue (`drain()` →
    `_release_run`), so "finished" does not depend on a `/progress` poll that
    only happens while somebody has the page open.

    Rows queued INTO a live run need no record of their own. `/progress`
    re-derives that run's total as `done + left` on every poll and reports the
    growth as `grew`, so the bar covers them and says they joined — refusing
    here costs the strip nothing. Before that held, a refusal meant the rows
    were worked under a bar sized for somebody else's 13, which read as
    «13 of 13 · 100%» beside «1,222 left».

    Carries no narrowing on purpose, so the drain stays unconfined and works the
    whole queue, oldest debt included.
    """
    import json

    if queued <= 0:
        return False
    row = db.query(AppSetting).filter_by(key=RUN_SETTING).first()
    if row is not None:
        try:
            cur = json.loads(row.value) or {}
        except Exception:
            # A record that cannot be read protects nothing — `/progress`
            # deletes it on sight, and until then it must not hold the strip.
            cur = {}
        if cur and not cur.get("drained_at"):
            return False
    # The bar measures the whole QUEUE, not just the rows this event added: the
    # run carries no narrowing, so the drain works through everything waiting
    # and ends only when nothing is left. A total of "12 new" beside a drain
    # chewing through 500 is a bar that hits 100% and keeps going.
    total = max(queued, (
        db.query(LeaderAiReview)
        .filter(LeaderAiReview.status.in_(("pending", "error")),
                LeaderAiReview.attempts < MAX_ATTEMPTS,
                # Count what the drain will actually work through — a bar whose
                # denominator includes paused rows stops short of 100% forever.
                ~paused_clause())
        .count()
    ))
    payload = json.dumps({
        "started_at": datetime.now(timezone.utc).isoformat(),
        "total": total,
        "scope": "unchecked",
        "from": None, "to": None,
        "shift": None, "manager": None, "leader": None,
        "narrow": [], "by": (by or "")[:120] or None,
    })
    if row is None:
        db.add(AppSetting(key=RUN_SETTING, value=payload))
    else:
        row.value = payload
    db.commit()
    # Work queued with nobody watching — a sheet Refresh, a bot day-close, a
    # deadline sweep, the shift-2 backlog. `by` is where it came from, which is
    # the one thing a later reader cannot reconstruct from the queue itself.
    # Only a queueing that actually took the strip lands here: the two refusals
    # above (nothing queued, a live run already owns it) return first.
    action_log.record_system(
        "leader_review", "ai.auto_queued", db=db,
        details=[("count", queued), ("total", total),
                 ("source", (by or "")[:120] or "—")],
    )
    return True


def _release_run(db: Session) -> None:
    """Mark the run drained: it stops confining the queue, and it stops owning
    the strip.

    THE stall guard. `/progress` retires a finished run, but only while somebody
    has the page open — and nobody watches a backfill overnight. A record left
    behind by a closed tab would otherwise pin the drain to a range with nothing
    in it forever, which is the entire periodic backfill dying silently.

    Called for a NARROWED run when its slice is exhausted, and for an
    UN-NARROWED one when the whole queue is — the second matters because
    `note_auto_run` will not overwrite a record that is not drained, so an
    un-retired auto run swallowed every later automatic queueing into a bar
    sized for the first one.

    The row SURVIVES: deleting it here would rob `/progress` of the one poll
    that reports the run finished. It just stops meaning "confine to this" and
    "this is the run in progress".
    """
    import json

    row = db.query(AppSetting).filter_by(key=RUN_SETTING).first()
    if row is None:
        return
    try:
        run = json.loads(row.value)
    except Exception:
        return
    if run.get("drained_at"):
        return
    run["drained_at"] = datetime.now(timezone.utc).isoformat()
    row.value = json.dumps(run)
    db.commit()


def drain(db: Session, limit: int | None = None, beat=None) -> dict:
    """Review up to `limit` pending rows, newest report first. Returns counts;
    `quota` marks a run cut short by the free tier so the UI can say so.

    Confined to the active run's slice when there is one (`_active_run_scope`)
    — dates and, since the modal offers them, shift / brigadir / leader / task.
    EVERY caller drains through here, the timer included: a periodic firing that
    ignored the confinement would undo it twenty minutes into the run.

    `beat(done, errors)` — optional, called after every row so a watcher can
    prove the drain is alive. One verdict can legitimately take two minutes
    (image fetch plus a thinking model), and without a per-row pulse a bar
    sitting at 0% cannot say whether the first row is slow or the drain never
    started. The web kick passes it; the backfill CLI has its own progress bar.
    """
    if not ai_review.available():
        return {"ok": False, "reason": "no_key", "done": 0, "flagged": 0, "errors": 0}
    limit = limit or settings.gemini_batch_size
    q = (
        db.query(LeaderAiReview)
        .filter(LeaderAiReview.status.in_(("pending", "error")),
                LeaderAiReview.attempts < MAX_ATTEMPTS,
                # The pause, enforced where the quota is actually spent. The
                # queue doors already refuse a paused shift, so this is the
                # backstop for rows that got in another way — a re-check aimed
                # at them, or a sheet row whose unit was moved to shift 2 after
                # it was queued. Never spend on a shift nobody is reviewing.
                ~paused_clause())
    )
    scope = _active_run_scope(db)
    if scope:
        if scope["date_from"]:
            q = q.filter(LeaderAiReview.date >= scope["date_from"])
        if scope["date_to"]:
            q = q.filter(LeaderAiReview.date <= scope["date_to"])
        if scope["shift"] is not None:
            q = q.filter(LeaderAiReview.shift == scope["shift"])
        if scope["manager_id"] is not None:
            q = q.filter(LeaderAiReview.manager_id == scope["manager_id"])
        if scope["leader_id"] is not None:
            q = q.filter(LeaderAiReview.leader_id == scope["leader_id"])
        if scope["task_ids"]:
            q = q.filter(LeaderAiReview.task_id.in_(scope["task_ids"]))
    # The automatic regime goes FIRST, and in the order the user asked for:
    # oldest day first, one leader finished before the next is started, tasks in
    # catalog order. It is not cosmetic — a day's report DM is sent when its
    # last task is judged, so interleaving leaders would leave every day
    # half-checked for the whole batch and send every report at the end. Walking
    # them in order means each leader's supervisor hears as that leader lands.
    #
    # The backfill's own order (newest report first) is unchanged behind it: a
    # queue nobody is waiting on is best read from the end people remember.
    auto = (
        q.filter(_auto_clause())
        .order_by(LeaderAiReview.date.asc(),
                  LeaderAiReview.manager_id.asc().nullslast(),
                  LeaderAiReview.leader_id.asc().nullslast(),
                  LeaderAiReview.task_id.asc(),
                  LeaderAiReview.id.asc())
        .limit(limit)
        .all()
    )
    rows = auto
    if len(rows) < limit:
        rest = (
            q.filter(~_auto_clause())
            .order_by(LeaderAiReview.date.desc(), LeaderAiReview.id.asc())
            .limit(limit - len(rows))
            .all()
        )
        rows = rows + rest
    if scope and not rows:
        # The run's slice is done. Release the confinement and stop for THIS
        # pass rather than rolling straight on: it leaves `/progress` a poll in
        # which to report the run finished, instead of the operator's one-day
        # run becoming twenty thousand rows in the same breath.
        _release_run(db)
        log.info("leader-ai: run slice %s drained, backfill resumes next kick",
                 " ".join(f"{k}={v}" for k, v in scope.items() if v is not None)
                 or "*")
        return {"ok": True, "done": 0, "flagged": 0, "errors": 0,
                "quota": False, "aborted": None, "runFinished": True}
    done = flagged = errors = 0
    quota = False
    quota_msg = None
    aborted = None
    streak = 0  # consecutive API-level failures
    # Reports the automatic regime touched this pass — each is checked for
    # completion below, and the finished ones DM their supervisor and leader.
    touched: set[str] = set()
    day_of = _day_of_map(db, [r.ref for r in rows])
    for rev in rows:
        if in_auto_regime(rev.date, rev.shift):
            touched.add(report_key(rev.ref, day_of))
        try:
            outcome = review_one(db, rev)
        except gemini.GeminiQuotaError as exc:
            log.warning("leader-ai: quota reached, stopping drain (%s)", exc)
            quota = True
            # Google's own words. A 429 is per-minute, per-day AND spend-cap all
            # at once, and they want opposite things done about them: the first
            # clears itself in a minute, the last does not clear this month. A
            # label we author here has to guess which; this does not.
            quota_msg = str(exc)[:300]
            break
        done += 1
        if rev.status == "flagged":
            flagged += 1
        elif rev.status == "error":
            errors += 1
        if beat:
            beat(done, errors)
        # A retired model, a revoked key or a dead network fails EVERY row
        # identically. Without this the drain would walk the whole batch
        # burning each row's retries on a fault that has nothing to do with it.
        streak = streak + 1 if outcome == "model" else 0
        if streak >= _ERROR_STREAK_ABORT:
            aborted = rev.error
            log.error("leader-ai: %s consecutive API failures, aborting drain (%s)",
                      streak, aborted)
            break
    reported = report_finished(db, touched) if touched else 0
    # …and the safety net behind that hook: anything whose one completion
    # attempt was swallowed (Ghost Mode, a Telegram outage, a restart between
    # the verdict and the DM) is picked up here instead of being lost silently.
    try:
        reported += sweep_unreported(db)
    except Exception:
        log.exception("leader-ai: report sweep failed")
    # An UN-NARROWED run — an automatic queueing's, or an operator's over the
    # whole corpus — has no slice to run out of: it is over when the queue is.
    # Retire it HERE, in the pass that emptied the queue, not in a `/progress`
    # poll that only happens while somebody has the page open. Left un-drained,
    # the record stayed «live» by the one test `note_auto_run` applies, so the
    # next automatic queueing — a leader's day-close, a sheet Refresh — was
    # refused and its rows drained under a run they had nothing to do with: a
    # strip reading «13 of 13 · 100%» beside «1,222 left», started by a leader
    # who had closed one day. A narrowed run releases at the top of the NEXT
    # pass instead (above), for the reason given there.
    if scope is None and q.with_entities(LeaderAiReview.id).first() is None:
        _release_run(db)
    # ONE row for the whole pass, never one per verdict: a batch is forty rows
    # and a per-verdict trail would bury every other thing the register holds.
    # A pass that reviewed nothing and hit nothing writes nothing — the timer
    # fires every 20 minutes and its normal answer is an empty queue. Quota and
    # an abort ARE something: they are the two states where the queue stops
    # moving for a reason nobody can see from the outside.
    if done or errors or quota or aborted:
        action_log.record_system(
            "leader_review", "ai.drain_pass", db=db,
            # A pass that judged thirty rows and THEN hit the quota did its
            # work — «refused» belongs to the pass that got nowhere.
            outcome=("error" if aborted
                     else "refused" if (quota and not done) else "done"),
            details=[("rows", done), ("flagged", flagged), ("errors", errors),
                     ("sent", reported)]
                    + ([("quota", (quota_msg or "reached")[:200])] if quota else [])
                    + ([("note", str(aborted)[:200])] if aborted else []),
        )
    return {"ok": True, "done": done, "flagged": flagged, "errors": errors,
            "quota": quota, "quotaMsg": quota_msg, "aborted": aborted,
            "reported": reported}


def _day_of_map(db: Session, refs: list[str]) -> dict[int, int]:
    """entry_id → day_id for the bot refs in `refs`, so `report_key` can group
    them. One lookup for the whole batch; `report_key` needs it per ref."""
    ids = {int(r.split(":")[1]) for r in refs if r.startswith("bot:")}
    if not ids:
        return {}
    return {e.id: e.day_id for e in db.query(LeaderTaskEntry)
            .filter(LeaderTaskEntry.id.in_(ids)).all()}


def unfinished_reports(db: Session, keys: set[str]) -> set[str]:
    """Which of these reports still have a task the drain will come back to.

    A report is FINISHED when nothing is left queued — every task carries a
    verdict, or has burned its retries. Deliberately not "no errors": a photo
    the platform cannot fetch is never going to resolve itself, and holding a
    day's report hostage to it would mean the one failure mode nobody can fix
    from the app is also the one that silences the whole notification.
    """
    if not keys:
        return set()
    # One column, and only the rolling window — this is asked after every drain
    # pass. Loading whole ORM rows (with their JSONB flags and clocks) to read
    # one string off each was the same query five times more expensive.
    rows = (db.query(LeaderAiReview.ref)
            .filter(_auto_clause(),
                    LeaderAiReview.date >= auto_window_start(),
                    LeaderAiReview.status.in_(("pending", "error")),
                    LeaderAiReview.attempts < MAX_ATTEMPTS)
            .all())
    if not rows:
        return set()
    refs = [r[0] for r in rows]
    day_of = _day_of_map(db, refs)
    return {report_key(ref, day_of) for ref in refs} & keys


def report_finished(db: Session, keys: set[str]) -> int:
    """DM the day report for every finished report among `keys`. Returns how
    many were sent. Never raises into the drain — a Telegram outage must not
    cost the verdicts of the batch it fired on."""
    from app.services import leader_reports
    pending = unfinished_reports(db, keys)
    sent = 0
    for key in sorted(keys - pending):
        try:
            if leader_reports.maybe_send_report(db, key):
                sent += 1
        except Exception:
            log.exception("leader-ai: day report failed for %s", key)
    return sent


REPORT_SWEEP_CAP = 40

# Days from this date on whose report was PARKED while the day was still open
# are retried by `sweep_unreported` once the day has closed. That park was the
# bug fixed on 2026-09-23 (`leader_reports.send_for_uid` no longer writes it),
# so the rule only matters for days parked before the fix went out. The days
# BEFORE this date were listed for the operator instead
# (`services/missed_report_resend.py`) and go out only when they approve it —
# which is why this is a floor and must never be moved earlier.
OPEN_PARK_RETRY_FROM = "2026-09-23"


def _utc(v: datetime | None) -> datetime | None:
    if v is None:
        return None
    return v if v.tzinfo else v.replace(tzinfo=timezone.utc)


def _still_open(key: str, days: dict) -> bool:
    """A bot report key whose checklist day exists and has not closed yet."""
    if not key.startswith("bot:") or not key[4:].isdigit():
        return False
    d = days.get(int(key[4:]))
    return d is not None and d[0] is None


def _parked_while_open(key: str, parked_at: datetime | None, days: dict) -> bool:
    """Was this bot day's park written BEFORE the day closed — on a day dated
    on or after `OPEN_PARK_RETRY_FROM`?

    A park is written once and never overwritten, so its `first_sent_at` is the
    moment it was parked. Every park reason but one needs the CLOSED day to be
    decided at all; the one that does not is the pre-fix «report no longer
    exists» written on a day that was simply still open. A closed day parked
    again for a real reason gets its timestamp moved past the close
    (`leader_reports._park`), so this answers False for it from then on.
    """
    if not key.startswith("bot:") or not key[4:].isdigit():
        return False
    closed_at, date = days.get(int(key[4:]), (None, None))
    if closed_at is None or parked_at is None or not date:
        return False
    if str(date)[:10] < OPEN_PARK_RETRY_FROM:
        return False
    return _utc(parked_at) < _utc(closed_at)


def sweep_unreported(db: Session, limit: int = REPORT_SWEEP_CAP) -> int:
    """Send the day reports that finished but never went out.

    The completion hook fires exactly once per report — on the drain pass that
    judged its last task. Anything that swallowed that one attempt loses the
    notification for good: Ghost Mode was on, Telegram was down, the worker was
    restarted between the verdict and the DM. Nobody would ever know, because
    the evidence of a report that should have been sent is its absence.

    So completion is a TRIGGER, not the only route. This sweeps for
    automatic-regime reports whose tasks are all judged and which have no
    ledger row, and sends them. Idempotent by construction — the ledger is
    written when the DM goes out, so a swept report is never swept twice.

    Capped per pass, and it only ever looks at the automatic window, so the
    worst case is one shift's backlog rather than a walk of the archive.
    """
    from app.models import LeaderDayReport
    from app.services import leader_reports

    rows = (db.query(LeaderAiReview.ref, LeaderAiReview.status,
                     LeaderAiReview.attempts)
            .filter(_auto_clause(),
                    # Rolling window: this fires on every drain tick, and the
                    # failures it exists to heal are minutes-to-hours old. A
                    # sweep bounded only by AUTO_FROM would re-read the whole
                    # regime every twenty minutes, forever.
                    LeaderAiReview.date >= auto_window_start())
            .all())
    if not rows:
        return 0
    day_of = _day_of_map(db, [r.ref for r in rows])
    open_keys: set[str] = set()
    all_keys: set[str] = set()
    for ref, status, attempts in rows:
        key = report_key(ref, day_of)
        all_keys.add(key)
        if status in ("pending", "error") and (attempts or 0) < MAX_ATTEMPTS:
            open_keys.add(key)
    done_keys = all_keys - open_keys
    if not done_keys:
        return 0
    # The bot days behind those keys. A day still OPEN has no report yet
    # (`send_for_uid` answers False for it and writes nothing), so it is left
    # out BEFORE the budget is applied — a shift's worth of open days would
    # otherwise take every slot, pass after pass, while the closed days behind
    # them waited.
    day_ids = {int(k[4:]) for k in done_keys
               if k.startswith("bot:") and k[4:].isdigit()}
    days = ({d.id: (d.closed_at, d.date) for d in
             db.query(LeaderTaskDay.id, LeaderTaskDay.closed_at, LeaderTaskDay.date)
             .filter(LeaderTaskDay.id.in_(day_ids)).all()}
            if day_ids else {})
    known: set[str] = set()
    for key, sends, parked_at in (
            db.query(LeaderDayReport.report_key, LeaderDayReport.sends,
                     LeaderDayReport.first_sent_at)
            .filter(LeaderDayReport.report_key.in_(done_keys)).all()):
        if (sends or 0) == 0 and _parked_while_open(key, parked_at, days):
            continue            # the pre-fix park: not a decision, retried
        known.add(key)
    ready = [k for k in done_keys - known if not _still_open(k, days)]
    # Newest first: if the budget ever binds, the report someone is actually
    # waiting on is today's, not a fortnight-old one nobody asked about.
    todo = sorted(ready, reverse=True)[:limit]
    sent = 0
    for key in todo:
        try:
            if leader_reports.maybe_send_report(db, key):
                sent += 1
        except Exception:
            log.exception("leader-ai: swept day report failed for %s", key)
    if sent:
        log.info("leader-ai: swept %s unsent day report(s)", sent)
    return sent


def counts(db: Session) -> dict:
    """Queue state for the admin strip."""
    out = {"pending": 0, "ok": 0, "flagged": 0, "error": 0}
    for status, n in (db.query(LeaderAiReview.status, func.count(LeaderAiReview.id))
                      .group_by(LeaderAiReview.status).all()):
        out[status] = n
    # Rows that burned their retries: they will never drain on their own, so
    # the strip has to say so rather than showing a queue that looks alive.
    out["stuck"] = (
        db.query(LeaderAiReview)
        .filter(LeaderAiReview.status == "error",
                LeaderAiReview.attempts >= MAX_ATTEMPTS)
        .count()
    )
    # What is actually LEFT to look at. `flagged` is a lifetime total and only
    # ever grows; the triage tab badges this instead, so the number goes to zero
    # when the work is done.
    out["open"] = (
        db.query(LeaderAiReview)
        .filter(LeaderAiReview.status == "flagged",
                LeaderAiReview.resolution.is_(None))
        .count()
    )
    for res, n in (db.query(LeaderAiReview.resolution, func.count(LeaderAiReview.id))
                   .filter(LeaderAiReview.resolution.isnot(None))
                   .group_by(LeaderAiReview.resolution).all()):
        out[res] = n
    return out


# ── triage buckets ───────────────────────────────────────────────────────────
# A flag list is not equally actionable in every combination, and the queue is
# ordered by how much a human decision is worth — not by date.
#
#   forged   a photo that is BOTH off-window and does not show the work: the
#            only combination that looks like a fabricated proof rather than a
#            mistake, so it is triaged first.
#   undone   the work is not visible, but the timestamp is fine — usually a
#            criteria argument, not a discipline one.
#   date     right work, wrong day (or no readable clock at all).
#   tech     `unreadable`, and every `error` row. NOT a person's problem: a dead
#            Drive permission or a revoked bot token. It is bucketed away from
#            the behavioural queue on purpose — technical noise mixed into a
#            discipline queue is what makes a reviewer stop trusting the queue.
BUCKETS = ("forged", "undone", "date", "tech")
_DATE_FLAGS = ("date_mismatch", "no_date")
# Both say "the picture does not back this claim" — one because it is about
# something else, one because it does not go far enough — so they bucket
# identically. Wrong subject AND wrong day is the forgery signature either way.
_CONTENT_FLAGS = ("off_topic", "not_proven")


# ── re-judging the DATE question from stored data ────────────────────────────
#
# A verdict records `image_date` — the clock the model actually read off the
# photo, verbatim — which is the expensive half of the date question. So when
# the WINDOW moves, the answer can be recomputed from the row itself: no image
# fetch, no Gemini call, no quota, no re-check run. That is what makes an
# editable window safe; without it every window change would silently leave
# every earlier verdict judged against hours nobody uses any more.
#
# Strictly bounded: it moves `date_mismatch` and nothing else. `no_date`,
# `off_topic`, `not_proven` and `unreadable` are answers to other questions and
# are never touched, a row whose stored clock will not parse is left exactly as
# it is rather than guessed at, and a row a human has already ruled on is left
# alone entirely — re-flagging under a decision would rewrite what they decided.

_MONTHS: dict[str, int] = {}
for _i, _names in enumerate((
    ("yan", "jan", "янв"), ("fev", "feb", "фев"), ("mar", "мар"),
    ("apr", "апр"), ("may", "мая", "май"), ("iyn", "jun", "июн"),
    ("iyl", "jul", "июл"), ("avg", "aug", "авг"), ("sen", "sep", "сен"),
    ("okt", "oct", "окт"), ("noy", "nov", "ноя"), ("dek", "dec", "дек"),
), start=1):
    for _n in _names:
        _MONTHS[_n] = _i

# Canonical flag order — the chip row reads strongest-claim-first, and every
# writer rebuilds through this so a recomputed verdict is byte-identical to a
# freshly written one carrying the same flags.
_FLAG_ORDER = ("unreadable", "no_date", "date_mismatch", "off_topic", "not_proven")
# The two the BACKEND owns. Stripped before the derived answer is added back, so
# a recompute can never leave both a stale and a fresh date flag on one row.
_OWNED_FLAGS = ("no_date", "date_mismatch")

# A clock is recognised ONLY with a colon. Every source the prompt allows —
# Windows tray, macOS menu bar, phone status bar, camera stamp — writes one,
# while the dot form is indistinguishable from a day.month date: "14.08" is both
# a valid 14:08 and a valid 14 August, and reading it wrong flips the verdict
# either way. No colon ⇒ undecidable ⇒ the row is left as the model judged it.
_TIME_RE = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")
_ISO_DATE_RE = re.compile(r"\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b")
_NUM_DATE_RE = re.compile(r"\b(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?\b")
_TEXT_DATE_RE = re.compile(r"\b(\d{1,2})\s*[-\s]\s*([A-Za-zА-Яа-яЁё]{3,})", re.UNICODE)
# The mirror form — "Aug 13", "Thu, Aug 13", "авг. 13" — which an English-locale
# Android and iOS write. Only ever accepted when the word IS a month name, so a
# label like "Смена 2" can never be read as a date.
_TEXT_DATE_RE2 = re.compile(r"\b([A-Za-zА-Яа-яЁё]{3,})\.?\s+(\d{1,2})\b", re.UNICODE)


def _one_clock(part: str) -> tuple[int, int, int, int] | None:
    """(month, day, hour, minute) out of one transcribed stamp, or None."""
    month = day = None
    rest = part
    m = _ISO_DATE_RE.search(rest)
    if m:
        month, day = int(m.group(2)), int(m.group(3))
        rest = rest[:m.start()] + " " + rest[m.end():]
    else:
        # Day-first, exactly as the prompt states the local format: 04.08 is
        # 4 August, never 8 April. Scanned rather than first-matched so a
        # nonsense pair (a dot-form time read as 18.32) is skipped, not accepted.
        for m in _NUM_DATE_RE.finditer(rest):
            d, mo = int(m.group(1)), int(m.group(2))
            if 1 <= mo <= 12 and 1 <= d <= 31:
                month, day = mo, d
                rest = rest[:m.start()] + " " + rest[m.end():]
                break
    t = _TIME_RE.search(rest)
    if not t:
        return None
    hh, mi = int(t.group(1)), int(t.group(2))
    if month is None:
        # No numeric date — try the written form macOS uses ("Sesh 14 Avg").
        rest = rest[:t.start()] + " " + rest[t.end():]
        for m in _TEXT_DATE_RE.finditer(rest):
            mo = _MONTHS.get(m.group(2)[:3].lower())
            if mo and 1 <= int(m.group(1)) <= 31:
                month, day = mo, int(m.group(1))
                break
        if month is None:
            for m in _TEXT_DATE_RE2.finditer(rest):
                mo = _MONTHS.get(m.group(1)[:3].lower())
                if mo and 1 <= int(m.group(2)) <= 31:
                    month, day = mo, int(m.group(2))
                    break
    if month is None or day is None:
        return None
    return month, day, hh, mi


def _date_only(s: str) -> tuple[int, int] | None:
    """(month, day) out of a stamp that carries NO clock — "17-avgust, 2026",
    "2026-08-17", "17.08" — or None.

    The date-only mode's counterpart to `_one_clock`, which by design returns
    None without a time: there, a date with no clock is undecidable, so it must
    not be read. Here the date IS the answer, and leaving it unparsed would send
    the entry through as silence — the verdict would come back "no date visible"
    on a screenshot whose date the model transcribed perfectly.

    Same rules as `_one_clock`'s date half: day-first local format, month names
    accepted abbreviated, the year read and discarded. Deliberately called only
    where the model itself said the string is a date.
    """
    m = _ISO_DATE_RE.search(s)
    if m:
        mo, d = int(m.group(2)), int(m.group(3))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            return mo, d
    for m in _NUM_DATE_RE.finditer(s):
        d, mo = int(m.group(1)), int(m.group(2))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            return mo, d
    for m in _TEXT_DATE_RE.finditer(s):
        mo = _MONTHS.get(m.group(2)[:3].lower())
        if mo and 1 <= int(m.group(1)) <= 31:
            return mo, int(m.group(1))
    for m in _TEXT_DATE_RE2.finditer(s):
        mo = _MONTHS.get(m.group(1)[:3].lower())
        if mo and 1 <= int(m.group(2)) <= 31:
            return mo, int(m.group(2))
    return None


def _stamps(s: str) -> list[str]:
    """Split a transcription into one string per CLOCK.

    The comma separates PHOTOS — but it also sits inside a single phone status
    bar in most locales ("15:10 чт, 13 авг."), and splitting there leaves a time
    with no date beside a date with no time, so a perfectly readable stamp comes
    back unparseable. A clock is anchored by its time, so fragments are merged
    until every group holds exactly one.
    """
    groups: list[str] = []
    for part in (p for p in s.split(",") if p.strip()):
        if groups and not (_TIME_RE.search(groups[-1]) and _TIME_RE.search(part)):
            groups[-1] += "," + part
        else:
            groups.append(part)
    return groups


def parse_clock(raw: str | None) -> list[tuple[int, int, int, int]] | None:
    """Every (month, day, hour, minute) the model transcribed, or None if any
    part of the string cannot be read that completely.

    `image_date` is deliberately verbatim and holds whatever the screen showed —
    "04.08.2026 14:22", "Sesh 4 Avg 14:22", "2026-08-04 14:22", or a bare
    "14:22" — comma-separated when a report carried several photos. None means
    "do not touch this row": a time with no day (which the model is told to flag
    on its own) and an unreadable transcription are both undecidable here, and
    the honest move is to leave the verdict the model gave.

    The YEAR is read but discarded, exactly as the prompt instructs: macOS never
    prints one, so demanding it would re-flag every macOS screenshot.
    """
    s = (raw or "").strip()
    if not s:
        return None
    out: list[tuple[int, int, int, int]] = []
    for part in _stamps(s):
        one = _one_clock(part)
        if one is None:
            return None
        out.append(one)
    return out or None


def _dated(clocks: list[dict] | None) -> list[dict]:
    """The entries carrying a real calendar day — the only ones that can say
    WHICH day an hour belongs to, and so the only ones a window can judge.

    ONE definition, because `clock_in_window` decides on it and `date_prose`
    explains that decision. Two spellings of "does this entry carry a day" is
    how a card ends up printing «the day and month are not visible» underneath
    a flag that was decided by a date it read perfectly well.
    """
    return [c for c in (clocks or [])
            if isinstance(c, dict) and 0 not in _clock_date(c)]


def clock_in_window(clocks: list[dict] | None,
                    date: str, win: tuple[str, str],
                    *, days: bool = True, times: bool = True, plus: int = 0,
                    shift: int | None = None) -> bool | None:
    """Are ALL of a report's photo clocks inside the window? None = undecidable
    (no clock was read at all — that is `no_date`, a different answer).

    Compares month + day only, never the year: these sources often do not print
    one (macOS never does), so demanding it would flag every macOS screenshot.
    Known, accepted loophole — a screenshot from exactly one year earlier passes.

    A clock missing its day or month cannot say which day its hour belongs to,
    so it does not get to answer: it is judged only when NOTHING on the report
    carries a day, and then it fails — the user's rule that an unprovable day is
    flagged (2026-08-14), applied where it actually applies. What it must not do
    is outvote a stamp that PROVES the day, and that pairing is the ordinary
    shape of a phone proof: one screenshot carries the status bar (an hour, and
    by construction never a date) beside the camera stamp (both). Failing the
    report on the status bar rejected proofs the stamp had already proven, and
    read backwards against the prompt besides — which tells the model to add NO
    entry for an image showing no clock, so partial evidence was punished where
    none at all was silent (user, 2026-08-25). Among the entries that DO carry a
    day every one must still be inside the window: one badly dated photo fails
    the report, which is how a multi-photo answer is read everywhere else too.

    `times=False` — the task's chain says the DAY is enough (`resolve_time_check`)
    — answers a deliberately different question, in three ways:

    * the hour is not read at all, so `win` only still decides whether the day
      after also counts (an overnight shift's morning half). Nothing else about
      the window is applied — it is not a rule in this mode;
    * ANY entry carrying the right day passes, where the strict form needs EVERY
      entry to. In this mode the dates come off the SCREEN, and one screen
      legitimately shows many: a register filtered to today still lists rows
      from last week. The user's rule is exactly this — "if at least one date in
      the screenshot is the submitted day, the task is done" (2026-08-17);
    * an entry with no day at all is not a failure, it is silence — it just
      cannot vote. All of them silent ⇒ None, and `date_flags` turns THAT into
      no flag rather than `no_date`.

    `plus` (the task's date tolerance, `resolve_date_plus`) widens WHICH day
    counts and nothing else: the report day plus that many days after it, each
    judged by the very same hour rule. 0 — the default everywhere until an admin
    says otherwise — leaves the two sets exactly the single days this compared
    before it existed, which is what makes the field free to add.

    `shift` says which day the window's own hours belong to (`window_offset`):
    on a night shift a window written in morning hours opens on the report day's
    TOMORROW, because that is where those hours are in that shift. Without it a
    «00:00 — 02:00» night task was compared against the small hours of the day
    BEFORE its shift began — a window nothing filed inside the shift can satisfy.
    It defaults to None, which reads as the calendar day and is exactly the
    comparison this made before the anchor existed; every real caller passes the
    row's own shift.

    The two modes take it differently, and deliberately. Strict mode MOVES the
    accepted day, because the hours are the rule and they sit on one date.
    Date-only mode only ever WIDENS: the day comes off the screen there, a
    shift-2 screen most often shows the report day, and shifting the accepted
    day would newly reject the honest filings that mode exists to accept — so a
    window that reaches into the next date adds it beside the report day rather
    than replacing it.

    `days=False` with `times` on — TIME ONLY (`resolve_day_check`) — is the
    mirror image of `times=False`, and the simplest of the three: the hour is
    the whole rule and the day is never compared, so neither `plus` nor `shift`
    can say anything here (both only ever move WHICH day counts). Every entry
    carrying a readable hour is judged, dated or not — which is the point, since
    the proof this mode exists for is a phone status bar, an hour that by
    construction never carries a date. `_dated` is deliberately NOT consulted:
    preferring dated entries is how strict mode stops an undated status bar
    outvoting a camera stamp that PROVES the day, and with no day to prove there
    is nothing to outvote. Nothing readable anywhere ⇒ None, i.e. `no_date` —
    an unprovable hour is exactly as unprovable as an unprovable day, and this
    mode is the one that asks about the hour.

    `days=False` with `times=False` too asks nothing at all and answers None; it
    is the exemption written with two extra columns and `date_flags` reads it as
    one. The admin never offers it.
    """
    if not clocks:
        return None
    lo, hi = win
    if not days:
        # TIME ONLY, and it is answered BEFORE the report day is parsed — this
        # mode never compares a day, so an unparseable one must not decide it.
        # `plus` and `shift` say nothing here either; the window is read as a
        # bare pair of clocks, with `overnight` its only subtlety (17:00 → 09:00
        # means late OR early, not the empty range between them).
        if not times:
            return None          # nothing is asked; `date_flags` returns []
        seen = [hhmm(c.get("time")) for c in clocks if isinstance(c, dict)]
        seen = [c for c in seen if c]
        if not seen:
            return None          # no readable hour anywhere — that is `no_date`
        over_only = overnight(win)
        return all((clock >= lo or clock <= hi) if over_only else lo <= clock <= hi
                   for clock in seen)
    try:
        day = datetime.strptime(str(date)[:10], "%Y-%m-%d")
    except ValueError:
        return None
    span = max(0, int(plus or 0))

    # The days a proof may carry, `k` days on from the report's. Sets, not two
    # values: with no tolerance each holds one day and this is the comparison it
    # always was.
    def _span_days(k0: int) -> set[tuple[int, int]]:
        return {((day + timedelta(days=k0 + k)).month,
                 (day + timedelta(days=k0 + k)).day) for k in range(span + 1)}

    d0s, d1s = _span_days(0), _span_days(1)
    over = overnight(win)
    off = window_offset(shift, win)
    if not times:
        seen = [_clock_date(c) for c in _dated(clocks)]
        if not seen:
            return None          # nothing dated anything — nobody voted
        # The window is not a rule here; it only says whether the day AFTER the
        # report's counts too. An overnight window has always reached it, and a
        # night shift's morning-hours window reaches it the same way — so this
        # ADDS that day, never trades the report's for it.
        reach = over or bool(off)
        return any(d in d0s or (reach and d in d1s) for d in seen)
    # Strict: the hours ARE the rule, so they are compared on the date those
    # hours belong to in this shift — the report day, or its tomorrow.
    a0s, a1s = (d0s, d1s) if not off else (_span_days(off), _span_days(off + 1))
    for c in _dated(clocks) or clocks:
        got = _clock_date(c)
        clock = hhmm(c.get("time"))
        if not clock or 0 in got:
            return False          # day unconfirmed — cannot be proven in-window
        ok = (((got in a0s and clock >= lo) or (got in a1s and clock <= hi))
              if over else (got in a0s and lo <= clock <= hi))
        if not ok:
            return False
    return True


def date_flags(clocks: list[dict] | None, date: str,
               win: tuple[str, str], *, check: bool = True, days: bool = True,
               times: bool = True, plus: int = 0,
               shift: int | None = None) -> list[str]:
    """THE date verdict. Derived, never stored — so it is always the answer for
    the window in force RIGHT NOW, and an admin who edits a window has every
    affected report corrected before the page finishes loading.

    This is the whole point of making the model a transcriber: a stored verdict
    was a frozen opinion that only a paid AI re-check could revise.

    `check=False` — the task's chain says its proof does not have to prove WHEN
    it was taken (`resolve_date_check`) — returns NO flags rather than a passing
    one: this function owns both `no_date` and `date_mismatch` (`_OWNED_FLAGS`),
    so an empty answer is what clears an earlier verdict's date flag when the
    exemption is switched on, exactly as a widened window does. The clocks are
    still stored and still shown; only the judgement is withheld, so switching
    the exemption back off re-decides every affected row with no AI call.

    `times=False` — the chain says the DAY is enough — keeps `date_mismatch` and
    drops `no_date` entirely. That asymmetry is the whole point of the mode and
    is deliberate on both halves:

    * a proof whose visible date is the WRONG day is still a rejection. That is
      the failure this question exists for — yesterday's screenshot re-filed
      today — and it is provable from the screen without any clock;
    * a proof with no visible date is NOT a rejection. Here the day is meant to
      come off the screen, and "the screen does not show one" is a fact about the
      screen, not misconduct. Flagging it is exactly the complaint that created
      this mode: a Xavotirlar screenshot showing «17-avgust, 2026» in the app but
      no OS clock was answered `no_date`, i.e. rejected, on a task whose own
      written rule said the time is not required (user, 2026-08-17).

    Which also makes the mode switch FREE in both directions on already-judged
    rows, like a window edit: turning it on can only clear flags from stored
    clocks, and turning it back off re-derives the strict answer from the same
    data. No Gemini call, no quota, no re-check run.

    `days=False` with `times` on — TIME ONLY — is the mirror image, and keeps
    BOTH flags: an hour outside the window is `date_mismatch`, and a proof with
    no readable hour at all is `no_date`. There is no asymmetry to make here,
    because the two failures are the same failure — this mode asks exactly one
    question, and a proof that cannot answer it has not answered it. The mode
    exists for the status-bar clock, which proves an hour and never a day, so it
    is precisely the strict rule with the unanswerable half dropped rather than
    a relaxation of what remains.

    `days=False` AND `times=False` asks nothing and returns nothing — the same
    answer as `check=False`, which is what that combination is. It is never
    written by the admin; it is reachable only by an endpoint call that clears
    both halves, and reading it as anything else would invent a rule from an
    absence.

    `plus` — the task's date tolerance — is the fourth input and the only one
    that widens rather than narrows: the day may also be up to that many days
    after the report's, for a proof dated by what it is ABOUT (a schedule filed
    the day before it applies). It composes with both modes above, because it
    changes WHICH day counts and never whether the question is asked.

    `shift` is the fifth and answers a different kind of question from the other
    four: not whether the date is judged, but which DAY the window's hours sit
    on (`window_offset`). It is not a relaxation and cannot be one — it moves
    the window onto the date the shift actually runs those hours.

    All the judgement keywords default to the old behaviour — checked, dayed,
    timed, no tolerance, calendar day — deliberately: the three callers
    (`review_one`, `sync_date_flags`, `date_prose`) all pass them explicitly, and
    a fourth one added without them should keep judging dates and clocks rather
    than quietly relax every task on the platform.
    """
    if not check or not (days or times):
        return []
    ok = clock_in_window(clocks, date, win, days=days, times=times,
                         plus=plus, shift=shift)
    if ok is None:
        # Nothing could vote. In DATE-ONLY that is a fact about the screen and
        # not misconduct (see above); in the other two the question this task
        # asks went unanswered.
        return [] if (days and not times) else ["no_date"]
    return [] if ok else ["date_mismatch"]


def _camera_clocks(db: Session, rev: LeaderAiReview) -> list[dict] | None:
    """Server-recorded capture times for a bot entry shot in the mini-app
    camera — None for everything else, which is every sheet row, every
    screenshot task and everything filed before the camera existed.

    Imported inside the call because services/leader_proof imports this module
    for the window comparison; the dependency only ever runs one way at import
    time.
    """
    if rev.source != "bot":
        return None
    try:
        from app.services.leader_proof import server_clocks
        return server_clocks(db, int(rev.ref.split(":")[1]))
    except Exception:
        return None


def clocks_text(clocks: list[dict] | None) -> str:
    """The clocks as the admin should read them — verbatim as they appeared on
    screen. What `image_date` used to hold, rebuilt from the structured form so
    the two can never disagree."""
    return ", ".join(
        (c.get("raw") or "").strip() for c in (clocks or []) if (c.get("raw") or "").strip()
    )


def _date_from_raw(raw: str) -> tuple[int, int] | None:
    """(month, day) out of a verbatim transcription, by the SAME two readings
    the rest of this module uses: the full clock first (`parse_clock`, anchored
    on a time by design), then the clock-less date (`_date_only`).

    ONE helper, because the write path and the repair pass below must recover
    exactly the same dates out of the same string — two spellings would let a
    stored verdict disagree with a freshly written one about a stamp they both
    read.

    None for a string carrying no date at all: a bare "17:06" stays day/month 0,
    i.e. "seen, but the day cannot be proven", which is the honest answer and
    the one `date_prose` already has a sentence for.
    """
    got = parse_clock(raw)
    if got:
        return got[0][0], got[0][1]
    return _date_only(raw)


def _clock_date(c: dict) -> tuple[int, int]:
    """(month, day) off one clock entry, or (0, 0) for anything that is not a
    real calendar date. THE validity gate — a generative model sends 32 for a
    day and the YEAR for a month, and both must land on the same "day cannot be
    proven" state a missing field does, or `clock_in_window` ends up comparing
    against a date nobody printed."""
    try:
        day, month = int(c.get("day") or 0), int(c.get("month") or 0)
    except (TypeError, ValueError):
        return 0, 0
    return (month, day) if 1 <= month <= 12 and 1 <= day <= 31 else (0, 0)


def fill_clock_dates(clocks: list[dict] | None) -> list[dict] | None:
    """Repair STORED clocks whose day/month never made it out of the model, from
    the `raw` transcription sitting beside them. A NEW list when anything moved,
    else None — the caller writes only on a move, and a JSONB column is marked
    dirty by reassignment anyway.

    Strictly a blank-filler: it never overwrites a day/month the model did give,
    and never touches `raw`, `time` or `source`. What it fixes is the verdict
    described on `_clean_clocks` — a proof rejected for a date printed on its
    own face — and it fixes it for FREE, from the row itself, exactly like a
    window edit: no image fetch, no Gemini call, no re-check run.
    """
    out: list[dict] = []
    moved = False
    for c in (clocks or []):
        if not isinstance(c, dict):
            out.append(c)
            continue
        month, day = _clock_date(c)
        if not month:
            if d := _date_from_raw(str(c.get("raw") or "")):
                month, day = d
        if (month, day) != (c.get("month"), c.get("day")):
            c = {**c, "month": month, "day": day}
            moved = True
        out.append(c)
    return out if moved else None


def _clean_clocks(raw) -> list[dict]:
    """Normalise what the model returned. A generative model fills a schema
    approximately: it will send 32 for a day, "14:22:05" or "2:22 PM" for a
    time, and occasionally a whole entry of nothing. Everything is squeezed into
    the three shapes `clock_in_window` understands — a complete clock; a date
    with an empty time (all a date-only task's proof carries, and undecidable in
    strict mode, which is exactly how each reads it); or an entry with day/month
    0 meaning "seen, but the day cannot be proven" — because a silently malformed
    entry would otherwise read as an in-window pass.
    """
    out: list[dict] = []
    for c in (raw or []):
        if not isinstance(c, dict):
            continue
        month, day = _clock_date(c)
        t = hhmm(c.get("time")) or ""
        if not t:
            # A time it could not normalise may still be readable in `raw`;
            # 12-hour and with-seconds forms are the common ones.
            got = parse_clock(str(c.get("raw") or ""))
            if got:
                m2, d2, hh, mi = got[0]
                t = f"{hh:02d}:{mi:02d}"
                if not month:
                    month, day = m2, d2
        # The DATE is recovered from `raw` whenever it is missing — NOT only
        # when the TIME also failed to parse, which is what the `if not t:` gate
        # above used to be the only door to (user, 2026-08-22).
        #
        # The case it missed is the ordinary one: a model reads «13 авг. 2026 г.,
        # 17:06:08» off a camera stamp, writes it verbatim into `raw` and a clean
        # "17:06" into `time`, and leaves day/month at 0 — or puts the YEAR in
        # `month`, which the range check above zeroes to the same thing. A good
        # time meant the recovery never ran, so the entry kept day/month 0,
        # `clock_in_window` could not place it on any day, and the verdict came
        # back `date_mismatch` — "the day and month are not visible" printed
        # directly beneath the very date the card was showing, on a photo taken
        # six minutes into its own window.
        #
        # The transcription IS the model's answer; throwing it away because two
        # integer fields beside it came back empty rejects an honest proof over
        # a schema slip. Only ever fills a blank, and only from a date the model
        # itself wrote down: `parse_clock` refuses a string whose stamps do not
        # all parse, and `_date_only` needs a real date pattern or a month NAME,
        # so a bare time still yields nothing.
        if not month:
            if d := _date_from_raw(str(c.get("raw") or "")):
                month, day = d
        entry = {"raw": str(c.get("raw") or "").strip()[:120],
                 "month": month, "day": day, "time": t}
        if src := str(c.get("source") or "").strip()[:16]:
            entry["source"] = src
        if entry["raw"] or t:
            out.append(entry)
    return out


def clocks_from_text(raw: str | None) -> list[dict]:
    """Legacy `image_date` free text → the structured form, for rows judged
    before the model started returning it.

    A clock we cannot read completely becomes an entry with day/month 0, i.e.
    "day unconfirmed" — the user's ruling for exactly this case. Deliberately
    NOT an empty list: that means "no clock at all", and a row whose model wrote
    «Сегодня 14:22» plainly had one.
    """
    s = (raw or "").strip()
    if not s:
        return []
    parsed = parse_clock(s)
    if parsed:
        return [{"raw": r.strip(), "month": m, "day": d, "time": f"{hh:02d}:{mi:02d}"}
                for r, (m, d, hh, mi) in zip(_stamps(s), parsed)]
    return [{"raw": s, "month": 0, "day": 0, "time": ""}]


# The date sentence, written HERE rather than by the model (user, 2026-08-14).
# The model no longer knows what the window is, so it cannot describe the
# verdict — and prose it wrote once would go stale the moment a window changed,
# which is precisely the staleness this whole change removes. One template per
# language, filled from the same three values the verdict is computed from.
_DATE_PROSE = {
    "no_date": {
        "uz": "Rasmda olingan vaqtini ko'rsatuvchi soat topilmadi, shuning uchun qachon olingani tasdiqlanmadi.",
        "uz_cyrl": "Расмда олинган вақтини кўрсатувчи соат топилмади, шунинг учун қачон олингани тасдиқланмади.",
        "ru": "На фото не найдены часы, показывающие время съёмки, поэтому подтвердить, когда оно снято, невозможно.",
        "en": "No clock showing when the photo was taken was found, so its time could not be confirmed.",
    },
    "unconfirmed": {
        "uz": "Rasmdagi soat ({seen}) o'qildi, lekin kun va oy ko'rinmagani uchun qaysi kunga tegishli ekanini tasdiqlab bo'lmadi. Ruxsat etilgan vaqt: {lo} — {hi}.",
        "uz_cyrl": "Расмдаги соат ({seen}) ўқилди, лекин кун ва ой кўринмагани учун қайси кунга тегишли эканини тасдиқлаб бўлмади. Рухсат этилган вақт: {lo} — {hi}.",
        "ru": "Время на фото ({seen}) прочитано, но день и месяц не видны, поэтому нельзя подтвердить, к какому дню оно относится. Допустимое время: {lo} — {hi}.",
        "en": "The clock on the photo ({seen}) was read, but the day and month are not visible, so which day it belongs to could not be confirmed. Allowed: {lo} — {hi}.",
    },
    "date_mismatch": {
        "uz": "Rasm {seen} da olingan — ruxsat etilgan {lo} — {hi} oralig'idan tashqarida.",
        "uz_cyrl": "Расм {seen} да олинган — рухсат этилган {lo} — {hi} оралиғидан ташқарида.",
        "ru": "Фото снято {seen} — вне допустимого интервала {lo} — {hi}.",
        "en": "The photo was taken {seen} — outside the allowed {lo} — {hi}.",
    },
    "ok": {
        "uz": "Rasm {seen} da olingan — ruxsat etilgan {lo} — {hi} oralig'ida.",
        "uz_cyrl": "Расм {seen} да олинган — рухсат этилган {lo} — {hi} оралиғида.",
        "ru": "Фото снято {seen} — в пределах допустимого интервала {lo} — {hi}.",
        "en": "The photo was taken {seen} — within the allowed {lo} — {hi}.",
    },
    # Strict mode, and the screen showed a DATE but no clock — which is what a
    # dashboard screenshot looks like once a date-only task is switched back to
    # strict. Without its own sentence it fell into `date_mismatch`, i.e. "the
    # photo was taken {a date with no time} — outside the allowed window", which
    # states a time comparison that never happened.
    "no_time": {
        "uz": "Rasmda sana ({seen}) ko'rinadi, lekin qachon olinganini ko'rsatuvchi soat topilmadi. Bu vazifada ruxsat etilgan vaqt: {lo} — {hi}.",
        "uz_cyrl": "Расмда сана ({seen}) кўринади, лекин қачон олинганини кўрсатувчи соат топилмади. Бу вазифада рухсат этилган вақт: {lo} — {hi}.",
        "ru": "На фото видна дата ({seen}), но часов, показывающих время съёмки, нет. Допустимое время для этой задачи: {lo} — {hi}.",
        "en": "The photo shows a date ({seen}) but no clock telling when it was taken. Allowed for this task: {lo} — {hi}.",
    },
    # ── date-only mode: the day is judged, the hour is not ───────────────────
    # Each of the three says WHICH question was asked, because the same row in
    # strict mode would have been answered differently — an admin comparing two
    # cards must be able to see that, not infer it from a missing window line.
    "day_ok": {
        "uz": "Rasmdagi sana ({seen}) hisobot kuniga ({day}) to'g'ri keladi. Bu vazifada olingan vaqt tekshirilmaydi.",
        "uz_cyrl": "Расмдаги сана ({seen}) ҳисобот кунига ({day}) тўғри келади. Бу вазифада олинган вақт текширилмайди.",
        "ru": "Дата на фото ({seen}) совпадает с днём отчёта ({day}). Время съёмки в этой задаче не проверяется.",
        "en": "The date on the photo ({seen}) matches the report day ({day}). The time is not checked for this task.",
    },
    "day_bad": {
        "uz": "Rasmdagi sana ({seen}) hisobot kuniga ({day}) to'g'ri kelmaydi.",
        "uz_cyrl": "Расмдаги сана ({seen}) ҳисобот кунига ({day}) тўғри келмайди.",
        "ru": "Дата на фото ({seen}) не совпадает с днём отчёта ({day}).",
        "en": "The date on the photo ({seen}) does not match the report day ({day}).",
    },
    "day_none": {
        "uz": "Rasmda sana ko'rinmadi. Bu vazifada sana majburiy emas, shuning uchun bunga belgi qo'yilmadi.",
        "uz_cyrl": "Расмда сана кўринмади. Бу вазифада сана мажбурий эмас, шунинг учун бунга белги қўйилмади.",
        "ru": "На фото не видно даты. В этой задаче дата не обязательна, поэтому метка не ставится.",
        "en": "No date is visible on the photo. It is not mandatory for this task, so nothing was flagged for it.",
    },
    # ── time-only mode: the hour is judged, the day is not ──────────────────
    # Three sentences for the same reason date-only has three: an admin reading
    # two cards side by side must be able to see WHICH question each was asked,
    # not infer it from a missing day. `{lo}`/`{hi}` here are the bare clocks —
    # `date_prose` overrides them, because the dated form names a day this mode
    # never compared anything to.
    "time_ok": {
        "uz": "Rasmdagi soat ({seen}) ruxsat etilgan {lo} — {hi} oralig'ida. Bu vazifada sana tekshirilmaydi.",
        "uz_cyrl": "Расмдаги соат ({seen}) рухсат этилган {lo} — {hi} оралиғида. Бу вазифада сана текширилмайди.",
        "ru": "Время на фото ({seen}) в пределах допустимого интервала {lo} — {hi}. Дата в этой задаче не проверяется.",
        "en": "The clock on the photo ({seen}) is within the allowed {lo} — {hi}. The date is not checked for this task.",
    },
    "time_bad": {
        "uz": "Rasmdagi soat ({seen}) ruxsat etilgan {lo} — {hi} oralig'idan tashqarida.",
        "uz_cyrl": "Расмдаги соат ({seen}) рухсат этилган {lo} — {hi} оралиғидан ташқарида.",
        "ru": "Время на фото ({seen}) вне допустимого интервала {lo} — {hi}.",
        "en": "The clock on the photo ({seen}) is outside the allowed {lo} — {hi}.",
    },
    "time_none": {
        "uz": "Rasmda olingan vaqtini ko'rsatuvchi soat topilmadi. Bu vazifada ruxsat etilgan vaqt: {lo} — {hi} (sana tekshirilmaydi).",
        "uz_cyrl": "Расмда олинган вақтини кўрсатувчи соат топилмади. Бу вазифада рухсат этилган вақт: {lo} — {hi} (сана текширилмайди).",
        "ru": "На фото не найдены часы, показывающие время съёмки. Допустимое время для этой задачи: {lo} — {hi} (дата не проверяется).",
        "en": "No clock showing when the photo was taken was found. Allowed for this task: {lo} — {hi} (the date is not checked).",
    },
    # The exemption says so IN WORDS. A card that simply omitted the date line
    # would read as "not checked yet"; one that printed the "ok" sentence would
    # claim a window was verified when nothing compared anything to it. What was
    # READ is still stated, because it is still on the row and an admin looking
    # at a suspicious proof should see it.
    "not_required": {
        "uz": "Bu vazifa uchun sana tekshirilmaydi. Rasmdan o'qilgani: {seen}.",
        "uz_cyrl": "Бу вазифа учун сана текширилмайди. Расмдан ўқилгани: {seen}.",
        "ru": "Для этой задачи дата не проверяется. Прочитано на фото: {seen}.",
        "en": "The date is not checked for this task. Read off the photo: {seen}.",
    },
}


def date_prose(clocks: list[dict] | None, date: str,
               win: tuple[str, str], *, check: bool = True, days: bool = True,
               times: bool = True, plus: int = 0,
               shift: int | None = None) -> dict[str, str]:
    """The date verdict as a sentence per language. Derived like the flag
    itself, so the two can never disagree — which is why the tolerance is here
    too: a sentence naming one day for a task that accepts three contradicts the
    very flag it exists to explain. `{day}` is therefore the day LIST
    (`date_days`), which with no tolerance is the single day it always was."""
    if not check or not (days or times):
        key = "not_required"
    elif not days:
        # Time-only: three outcomes, exactly as date-only has three — the hour
        # was in the window, it was not, or nothing readable said what it was.
        # Unlike date-only the third is a FLAG here (`date_flags`), so its
        # sentence must not read as forgiveness.
        got = clock_in_window(clocks, date, win, days=False, times=True)
        key = "time_none" if got is None else ("time_ok" if got else "time_bad")
    elif not times:
        # Date-only: three outcomes, and "no flag" covers two of them — the day
        # matched, or nothing on the screen was dated. They must not share a
        # sentence: one says the proof was verified, the other says the question
        # went unanswered and was let go.
        got = clock_in_window(clocks, date, win, times=False, plus=plus,
                              shift=shift)
        key = "day_none" if got is None else ("day_ok" if got else "day_bad")
    elif not date_flags(clocks, date, win, check=check, days=days, times=times,
                        plus=plus, shift=shift):
        key = "ok"
    elif clock_in_window(clocks, date, win, plus=plus, shift=shift) is None:
        key = "no_date"
    elif not _dated(clocks):
        # "Read a clock but not a day" reads very differently from "wrong day",
        # and one sentence for both is what made a flagged card unactionable.
        # It is the answer only when NOTHING carried a day: the entries that did
        # are what decided the flag, and printing «the day and month are not
        # visible» beneath a card showing one is exactly the contradiction
        # `_dated` exists to prevent.
        key = "unconfirmed"
    elif any(not hhmm(c.get("time")) for c in _dated(clocks)):
        key = "no_time"          # dated, but nothing says when it was taken
    else:
        key = "date_mismatch"
    lo, hi = date_window(date, shift, win, plus)
    if not days:
        # The dated form names a day, and this mode compared none. Printing
        # «2026-09-07 08:00 — 2026-09-07 10:00» under a verdict that ignored
        # every date on the photo states a comparison that never happened.
        lo, hi = win
    seen = clocks_text(clocks) or "—"
    return {l: t.format(seen=seen, lo=lo, hi=hi,
                        day=", ".join(date_days(date, plus, shift, win)))
            for l, t in _DATE_PROSE[key].items()}


def expected_text(date: str, shift: int | None, win: tuple[str, str] | None,
                  *, check: bool = True, days: bool = True, times: bool = True,
                  plus: int = 0) -> str | None:
    """What the verdict was MEASURED AGAINST, as one string — or None where
    nothing was measured.

    ONE definition, because three surfaces print it (the triage card, the day
    report's verdict, the objection queue) and it has four shapes now, one per
    mode: the dated window when both halves are judged, the accepted DAYS alone
    in date-only, the bare CLOCKS alone in time-only, and nothing at all for an
    exempt task. Three copies of that switch is how a card comes to name a rule
    its own flag was not decided by — the failure `date_prose` exists to
    prevent, one field over.
    """
    w = win or shift_window(shift)
    if not check or not (days or times):
        return None
    if not days:
        # No day was compared, so none is named: the dated form would state a
        # comparison that never happened.
        return f"{w[0]} — {w[1]}"
    if not times:
        return ", ".join(date_days(date, plus, shift, w))
    lo, hi = date_window(date, shift, w, plus)
    return f"{lo} — {hi}"


def sync_date_flags(db: Session, task_ids: list[int] | None = None, *,
                    review_ids: list[int] | None = None,
                    commit: bool = True) -> int:
    """Re-derive every written verdict's DATE flags from its stored clocks and
    the window in force now. Returns how many rows changed; commits once.

    `review_ids` narrows the pass to those verdicts and `commit=False` leaves
    the transaction to the caller — for a repair that corrected a few rows'
    stored clocks and must land with their re-derived answer or not at all
    (`services/proof_clock_fix`, 2026-12-24). The rule is this one function
    either way; nothing about HOW a row is judged changes with them.

    The date verdict has exactly EIGHT inputs — the clocks (frozen at review
    time), the report's day, its SHIFT (which decides the date the window's own
    hours sit on, `window_offset`), the task's window, whether the task's chain
    asks the date question at all, whether it asks about the DAY, whether it asks
    about the CLOCK, and the tolerance widening WHICH day counts — and this runs
    whenever any of them can have moved: at boot, after a window edit, after a
    date-check, day-check, time-check or tolerance edit, after a sheet Refresh or
    a discover that re-stamped a row (both re-stamp `date` AND `shift`; a press
    that moved nothing changed no input), and after a dated rule pass. There is
    no ninth input, so there is no trigger left to forget. (The AI overview
    walked it too until 2026-10-07; a read that every page open and window
    focus fetches cannot afford a walk of the whole corpus.)

    It also REPAIRS the first of those inputs on the way past
    (`fill_clock_dates`): a stored clock whose day/month never made it out of
    the model, while its `raw` transcription carries the date plainly, is
    completed from that string. Not an eighth input — the same input, read
    properly — and it rides here because this is already the door every free
    re-derive comes through, so a corpus written under the old `_clean_clocks`
    heals at the next boot with no Gemini call and no re-check run. A row a
    human has ruled on is skipped by the query above and keeps its clocks
    exactly as they were, decision and all.

    It is kept a WRITE rather than a read-time overlay because `status`/`flags`
    are what ~20 queue, count, re-check and progress queries filter on in SQL;
    deriving them per read would move all of that into memory for a number that
    changes a few times a year. The pass itself is a scan plus three small
    config tables and writes only rows whose answer actually moved — normally
    none.

    Rows a human has ruled on are skipped: re-flagging under a decision would
    rewrite what they decided and pollute the calibration stats.
    """
    # Only the columns the pass reads or writes: the whole corpus was 79 MB of
    # ORM rows per boot, 50 MB of it the `reason_*` / error text never read
    # here (2026-11-14 speed audit). Anything else asked of a row still
    # lazy-loads, so a later reader of a field gets it, just not for free.
    q = (db.query(LeaderAiReview)
         .options(load_only(LeaderAiReview.id, LeaderAiReview.date, LeaderAiReview.task_id,
                            LeaderAiReview.leader_id, LeaderAiReview.manager_id,
                            LeaderAiReview.shift, LeaderAiReview.status,
                            LeaderAiReview.flags, LeaderAiReview.clocks))
         .filter(LeaderAiReview.reviewed_at.isnot(None),
                 LeaderAiReview.resolution.is_(None)))
    if task_ids:
        q = q.filter(LeaderAiReview.task_id.in_(task_ids))
    if review_ids is not None:
        q = q.filter(LeaderAiReview.id.in_([int(i) for i in review_ids]))
    rows = q.all()
    if not rows:
        return 0

    # Preloaded like routers/leader_ai._hydrate: the per-row chain walk is three
    # queries, which over a full corpus is thousands of round trips at boot.
    defs = {t.id: t for t in db.query(LeaderTaskDef).all()}
    mgr_ids = {r.manager_id for r in rows if r.manager_id}
    lead_ids = {r.leader_id for r in rows if r.leader_id}
    sup_cfg = {(s.manager_id, s.task_id): s for s in db.query(LeaderTaskSetting)
               .filter(LeaderTaskSetting.manager_id.in_(mgr_ids)).all()} if mgr_ids else {}
    own_cfg = {(o.leader_id, o.task_id): o for o in db.query(LeaderTaskLeaderSetting)
               .filter(LeaderTaskLeaderSetting.leader_id.in_(lead_ids)).all()} if lead_ids else {}

    # Nights whose hours were moved (services/leader_temp_hours) are re-derived
    # against the hours they were worked in — read once for the whole pass.
    from app.services import leader_temp_hours
    temp = leader_temp_hours.load(db)
    # A day before a DATED rule change keeps the rule it was filed under
    # (services/leader_rule_eras) — read once for the whole pass.
    from app.services import leader_rule_eras
    eras = leader_rule_eras.load(db)

    changed = 0
    for rev in rows:
        levels = (own_cfg.get((rev.leader_id, rev.task_id)),
                  sup_cfg.get((rev.manager_id, rev.task_id)),
                  defs.get(rev.task_id))
        # A leader-day on the other shift than the unit's is re-derived against
        # that shift's standard (services/leader_shift) — the rule it was first
        # judged by. Every other row walks exactly the levels it always did.
        if rev.leader_id and leader_shift.moved(db, rev.leader_id):
            o, sp, _ = leader_shift.chain(
                db, leader_id=rev.leader_id, manager_id=rev.manager_id,
                day=rev.date, task_id=rev.task_id, own=levels[0], sup=levels[1])
            levels = (o, sp, levels[2])
        levels = leader_rule_eras.levels(eras, rev.task_id, rev.manager_id,
                                         rev.shift, rev.date, *levels,
                                         leader_id=rev.leader_id)
        win = resolve_window(rev.shift, *levels)
        if rev.leader_id in temp:
            win = leader_temp_hours.window_on(db, rev.leader_id, rev.date,
                                              rev.shift, win)
        # Repair BEFORE deriving. A clock whose day/month never made it out of
        # the model is not a row with a different answer — it is a row whose
        # stored reading is incomplete next to the `raw` string that holds the
        # date, and deriving from it produces `date_mismatch` on a proof that
        # names its own day. Reassignment, not mutation: JSONB is only marked
        # dirty when the attribute is set.
        moved = False
        if (fixed := fill_clock_dates(rev.clocks)) is not None:
            rev.clocks = fixed
            moved = True
        kept = [f for f in (rev.flags or ()) if f not in _OWNED_FLAGS]
        want = set(kept) | set(date_flags(
            rev.clocks, rev.date, win, check=resolve_date_check(*levels),
            days=resolve_day_check(*levels),
            times=resolve_time_check(*levels),
            plus=resolve_date_plus(*levels), shift=rev.shift))
        flags = [f for f in _FLAG_ORDER if f in want]
        if flags == list(rev.flags or ()) and not moved:
            continue
        rev.flags = flags
        rev.status = "flagged" if flags else "ok"
        changed += 1
    if changed and commit:
        db.commit()
    return changed


def bucket_of(flags: list[str] | None) -> str:
    f = set(flags or ())
    if "unreadable" in f:
        return "tech"
    bad_date = bool(f & set(_DATE_FLAGS))
    if f & set(_CONTENT_FLAGS):
        return "forged" if bad_date else "undone"
    return "date" if bad_date else "undone"


# Lower sorts first. Within a bucket the newest report wins — an admin acts on
# yesterday's fake before last month's. DERIVED from BUCKETS rather than written
# out again: the tuple above is already declared in severity order, and a second
# hand-kept table is one edit away from disagreeing with it.
_BUCKET_RANK = {b: i for i, b in enumerate(BUCKETS)}


def bucket_rank(bucket: str) -> int:
    """Severity of a bucket NAME — for callers that have already bucketed."""
    return _BUCKET_RANK.get(bucket, 9)


def severity(flags: list[str] | None) -> int:
    return bucket_rank(bucket_of(flags))


def uid_map(db: Session, revs: list) -> dict[str, str]:
    """ref → the uid /api/leaders prints for that verdict's report.

    THE resolver. The register badge, the triage queue and the score overlay all
    have to agree about which report a verdict belongs to; two copies of this
    would drift the first time a ref form changed, and the symptom would be a
    badge on the wrong row rather than an error.

    A `sheet:` ref already carries the submission id, which IS the uid. A
    `sheetd:` ref predates submission ids and has to be resolved back to a live
    row, because the uid for those is the (recycled) row id.

    `stats_by_uid` resolves the two forms that name their report in SQL
    (`_uid_sql`) and hands this function only the rest — a new ref form goes
    into both.
    """
    out: dict[str, str] = {}

    # Plain (id, day_id) pairs, never entry objects: the register asks this of
    # every verdict in its whole history on each request — three times — and
    # building tens of thousands of ORM objects for one integer each was most
    # of what a slow /api/leaders was doing (2026-10-07). Bound as ONE array
    # parameter: an expanding IN would render a bind per id.
    # One pass over the refs, sorting them by form — this runs over the whole
    # verdict history, so walking it once per form was most of its own time.
    bot: dict[str, int] = {}
    dated: list[str] = []
    for r in revs:
        ref = r.ref
        if ref.startswith("bot:"):
            bot[ref] = int(ref.split(":", 2)[1])
        elif ref.startswith("sheet:"):
            out[ref] = ref.split(":", 2)[1]
        elif ref.startswith("sheetd:"):
            dated.append(ref)
    if bot:
        day_of = dict(db.query(LeaderTaskEntry.id, LeaderTaskEntry.day_id)
                      .filter(LeaderTaskEntry.id == any_(
                          bindparam(None, sorted(set(bot.values())),
                                    type_=ARRAY(Integer)))).all())
        for ref, eid in bot.items():
            day = day_of.get(eid)
            if day is not None:
                out[ref] = f"bot-{day}"

    if dated:
        dates = {ref.split(":")[1] for ref in dated}
        # The three columns `row_uid` and the key read — not the row with its
        # task JSON, which this resolver never looks at.
        rows = (db.query(LeaderChecklist.id, LeaderChecklist.date,
                         LeaderChecklist.leader, LeaderChecklist.submission_id)
                .filter(LeaderChecklist.date.in_(dates)).all())
        by_key = {(row.date, (row.leader or "").strip().lower()[:60]): row for row in rows}
        for ref in dated:
            parts = ref.split(":")
            row = by_key.get((parts[1], parts[2] if len(parts) > 3 else ""))
            if row is not None:
                out[ref] = row_uid(row)
    return out


def _uid_sql():
    """`uid_map` in SQL, for an AGGREGATE over verdicts (`stats_by_uid`), which
    otherwise handed every verdict ever written to Python to be resolved one by
    one before anything was counted. `(join, uid, rest)`:

    * `bot:<entry>` → 'bot-<day>', through the entry the caller outer-joins on
      `join` (a CASE, so the cast never sees another form of ref);
    * `sheet:<sid>:<task>` → '<sid>';
    * any other ref — `sheetd:`, a bot ref whose entry is gone — is `rest`, the
      ref itself, and goes through `uid_map`, which stays THE resolver. Change
      the two together."""
    ref = LeaderAiReview.ref
    entry = case((ref.op("~")(r"^bot:[0-9]{1,9}$"), cast(func.substr(ref, 5), Integer)))
    is_bot = LeaderTaskEntry.day_id.isnot(None)
    is_sheet = ref.like("sheet:%")
    uid = case((is_bot, literal("bot-") + cast(LeaderTaskEntry.day_id, String)),
               (is_sheet, func.split_part(ref, ":", 2)))
    rest = case((and_(~is_bot, ~is_sheet), ref))
    return LeaderTaskEntry.id == entry, uid, rest


def _refs_of(uids: set[str]):
    """The verdicts that can belong to these report uids, as a filter on
    `LeaderAiReview` — `uid_map`'s rule read backwards: a `bot-<day>` report
    holds the `bot:<entry>` refs of that day's entries, a sheet report the
    `sheet:<sid>:…` refs of its submission. `sheetd:` refs name their report
    only through `uid_map`, so all of them stay in (few, and legacy); a bot
    ref whose entry is gone names no report and is left out, as `uid_map`
    leaves it.

    For a reader who sees ONE unit: the register's two verdict passes
    (`stats_by_uid`, `rejected_by_uid`) used to fold the whole plant's history
    to annotate one unit's rows — the 10 Oct «Server was slow» DM put 30–50%
    of a supervisor's /api/leaders there."""
    uids = {u for u in uids if isinstance(u, str) and u}
    days = sorted({int(u[4:]) for u in uids if u.startswith("bot-") and u[4:].isdigit()})
    sids = sorted({u for u in uids if not u.startswith("bot-")})
    ref = LeaderAiReview.ref
    conds = [ref.like("sheetd:%")]
    if days:
        mine = (db_select(literal("bot:") + cast(LeaderTaskEntry.id, String))
                .where(LeaderTaskEntry.day_id == any_(bindparam(None, days, type_=ARRAY(Integer)))))
        conds.append(ref.in_(mine))
    if sids:
        conds.append(and_(ref.like("sheet:%"),
                          func.split_part(ref, ":", 2) == any_(
                              bindparam(None, sids, type_=ARRAY(String)))))
    return or_(*conds)


# ── the automatic regime ─────────────────────────────────────────────────────
# From 13 Aug 2026 a report does not wait for a human to agree with the AI: a
# flagged proof marks its task not-done immediately, the whole day is checked
# without anyone pressing anything, and the unit's brigadir and the leader are
# told the verified score. Everything before that day keeps the original
# regime, where a flag is a note and only a human `rejected` moves a number.
#
# **Shift 2 joined on 2026-08-22** (user: full parity). It ran manual for eight
# days — reviewed by nobody while REVIEW_PAUSED_SHIFTS held it, and before that
# reviewed with a flag that cost nothing — and the two halves of the platform
# have now been merged back: one date, both shifts, one set of consequences.
# Because `AUTO_FROM` is the ONE floor and shift 2 was deliberately given no
# floor of its own, every shift-2 day filed since 13 Aug is in the regime, and
# its score is the verified one. That is the user's ruling and its cost is
# real: nights already filed re-score, and their reports go out late.
#
# ONE predicate, because five surfaces have to agree about which reports it
# covers (the score overlay, discovery, the drain's ordering, the report DM and
# the day-report page). A second spelling of "is this automatic" would show a
# leader a red badge on a day their score never moved, or the reverse.
AUTO_FROM = "2026-08-13"        # first REPORTED day judged automatically
AUTO_SHIFTS = (1, 2, 3)         # both shifts (user, 2026-08-22) and Almaty's
                                # clock (PLANT_CLOCK, 2026-11-27) — flags cost
                                # points and the day report is DMed. Whether a
                                # shift is LOOKED AT at all is the separate
                                # REVIEW_PAUSED_SHIFTS below, now empty.

# How far back the two RECURRING passes look — the Refresh's discovery and the
# drain's report sweep. `AUTO_FROM` alone is a floor, not a window: it never
# moves, so a pass bounded only by it re-reads every automatic day ever filed,
# and both of these run on a timer or on a button people press all day. A month
# in, that is a growing full scan every twenty minutes for work that is always
# a day or two old.
#
# Catching up on something older than this is a deliberate errand, not a
# background one — «Tekshirish» with scope «unchecked» does it over a stated
# count. Generous enough (a fortnight) that a week-long outage still heals
# itself.
AUTO_LOOKBACK_DAYS = 14


def auto_window_start() -> str:
    """The oldest report date the recurring passes will touch. Never earlier
    than AUTO_FROM, so the regime's own floor still holds."""
    back = (datetime.now(timezone.utc) - timedelta(days=AUTO_LOOKBACK_DAYS)).date()
    return max(AUTO_FROM, back.isoformat())


def in_auto_regime(date: str | None, shift: int | None) -> bool:
    """Is this report judged automatically? Narrow on purpose: an unmatched
    unit carries a null shift, and a name-matching miss must never be what
    costs a leader their score."""
    return bool(date) and shift in AUTO_SHIFTS and str(date)[:10] >= AUTO_FROM


def _auto_clause():
    """The same predicate in SQL, for the queries that cannot walk rows.

    **`coalesce` is load-bearing, not tidiness.** `shift` is nullable — an
    unmatched supervisor name leaves it NULL — and `shift IN (1)` on a NULL
    yields NULL, not FALSE. The drain splits its queue into `_auto_clause()`
    and `~_auto_clause()`, and under three-valued logic a NULL-shift row dated
    on or after AUTO_FROM satisfies NEITHER: `NOT(TRUE AND NULL)` is NULL, so
    it drops out of both. Such a row would sit `pending` forever — no verdict,
    no error, no retry, and invisible to every branch that looks for it.
    Folding NULL to a shift that is never automatic makes the complement total.
    """
    return and_(LeaderAiReview.date >= AUTO_FROM,
                func.coalesce(LeaderAiReview.shift, -1).in_(AUTO_SHIFTS))


# ── the shift pause (currently: nothing is paused) ───────────────────────────
# Whose photos are LOOKED AT. Deliberately NOT a second spelling of
# `AUTO_SHIFTS`, which says whose flags COST points — the pair is exactly why
# this needed its own name, and the two have now been set independently twice.
#
# Shift 2 was paused on 2026-08-14 ("stop any kind of auto ai review for the
# 2nd shift for now"): nothing queued it, the drain never picked it up, no
# Gemini quota was spent on it. **Lifted 2026-08-22** — closing a shift-2 day
# in the bot sends it to the AI again, which is the whole of that shift's
# review, because shift 2 files ONLY in the bot and there is no sheet Refresh
# behind its proofs. This tuple is the one switch: every door already consults
# it, so lifting the pause is not a hunt for call sites.
#
# Empty is the resting state and the code paths stay live for the next pause:
# `paused_clause()` answers `false()`, `review_paused()` answers False for every
# shift, and `startup.drop_paused_shift_reviews` returns without writing its
# flag. Pausing a shift again is this tuple plus a NEW flag key there — the old
# "already ran" mark would make the new pause a no-op on every box that has
# booted once.
REVIEW_PAUSED_SHIFTS: tuple[int, ...] = ()


def review_paused(shift: int | None) -> bool:
    """Is this shift's proof review paused?

    A NULL shift — an unmatched supervisor name — is NOT paused. It belongs to
    no shift at all, and the pause must never become a second way for a
    name-matching miss to make somebody's work quietly disappear.
    """
    return shift in REVIEW_PAUSED_SHIFTS


def paused_clause():
    """The same predicate in SQL, for the queries that cannot walk rows. Public
    — unlike `_auto_clause()` — because the endpoints that COUNT drainable work
    live in routers/leader_ai.py, and a queue figure the drain will never work
    through is the one number a progress bar must not print. Callers spell the
    other polarity `~paused_clause()`.

    `coalesce` for the same reason `_auto_clause()` needs it: `shift IN (2)` is
    NULL for a NULL shift, so `~paused_clause()` would drop every unmatched row
    out of the drain's queue and strand it `pending` forever — no verdict, no
    error, no retry. Folding NULL to a shift nobody paused keeps the complement
    total.
    """
    if not REVIEW_PAUSED_SHIFTS:
        return false()
    return func.coalesce(LeaderAiReview.shift, -1).in_(REVIEW_PAUSED_SHIFTS)


def rejected_by_uid(db: Session, dates: set[str] | None = None,
                    uids: set[str] | None = None) -> dict[str, set[int]]:
    """report uid → the task ids whose proof does not count.

    Two ways a task lands here, and they are deliberately different questions:

      * a human ruled `rejected` — in EVERY regime, on any day, unchanged;
      * the report is in the automatic regime and its verdict is flagged, with
        no human `approved` to lift it. Every flag counts, `unreadable`
        included (the user's ruling): a proof nobody can read is not a proof.

    A technical `error` row is NOT a flag and never appears here. A failed
    Drive fetch or a dead bot token is the platform's fault, and a rule that
    let an outage mass-fail a shift would be indefensible the first time it
    fired.

    `requeried` does not lift an automatic rejection either: it means "re-file
    this", not "the machine was wrong", so the day stands scored until someone
    approves the replacement. Only `approved` restores the weight.

    The leaders sheet is a read-only source we cannot write back to, and a bot
    day is closed and immutable, so a rejection can never be an edit — it is an
    overlay applied at read time by routers/leaders.py. That also means a
    rejection is reversible by re-ruling the verdict, which is the behaviour you
    want from a judgement call.

    `uids`: only these reports' verdicts (`_refs_of`) — the same answer for
    them, without reading the rest of the plant's.
    """
    if uids is not None and not uids:
        return {}
    # `ref` and `task_id` are all this reads — the verdict's prose and its
    # JSON clocks are dead weight on a pass the register makes per request.
    q = (db.query(LeaderAiReview.ref, LeaderAiReview.task_id)
         .filter(or_(
             LeaderAiReview.resolution == "rejected",
             and_(_auto_clause(),
                  LeaderAiReview.status == "flagged",
                  or_(LeaderAiReview.resolution.is_(None),
                      LeaderAiReview.resolution != "approved")),
         )))
    if dates:
        q = q.filter(LeaderAiReview.date.in_(dates))
    if uids is not None:
        q = q.filter(_refs_of(uids))
    revs = q.all()
    if not revs:
        return {}
    by_ref = uid_map(db, revs)
    out: dict[str, set[int]] = {}
    for rev in revs:
        uid = by_ref.get(rev.ref)
        if uid:
            out.setdefault(uid, set()).add(rev.task_id)
    return out


def auto_discover(db: Session) -> int:
    """Queue every never-seen report the automatic regime covers. Returns how
    many task-verdicts were queued.

    This is the second door into `discover()`'s territory, and it is bounded so
    it can never become the bulk auto-trigger the user banned three times: the
    regime predicate pins it to shift 1 from one fixed date, so the corpus it
    can reach is this week's reports, not the archive. It queues; the scheduled
    drain spends.

    Sheet layer only, and that is not an oversight: a bot day is queued for
    review by the close that ends it (`queue_report`), so it never needs
    discovering. This pass exists for the FORM, whose rows arrive by sync with
    nothing to trigger on.
    """
    known = _existing_refs(db)
    floor = floor_date(db)
    # The rolling window, not the fixed floor: this runs on every Refresh press,
    # and reading every automatic day ever filed to find yesterday's rows would
    # get slower every day it works correctly. See AUTO_LOOKBACK_DAYS.
    start = auto_window_start()
    if floor:
        start = max(start, floor)

    rows = (db.query(LeaderChecklist)
            .filter(LeaderChecklist.date >= start)
            .order_by(LeaderChecklist.date.asc(), LeaderChecklist.id.asc())
            .all())
    if not rows:
        return 0

    managers = db.query(Manager).all()
    sup_match = supervisor_match(
        managers, {relabel_supervisor(r.supervisor) for r in rows if r.supervisor})
    profiles = db.query(RoleProfile).filter(RoleProfile.role == "leader").all()
    lead_match = leader_match(profiles, {
        (r.leader, (sup_match.get(relabel_supervisor(r.supervisor)) or {}).get("id"))
        for r in rows if r.leader
    })

    # Out of the results: an admin excluded the day, or the leader stopped
    # counting on or before it. THE most important door to close of the four,
    # because this one fires on a button an admin presses all day — the leaders
    # sheet Refresh — so a day nothing can ever display would be re-queued and
    # re-spent on Gemini every time somebody pressed it, indefinitely. The other
    # doors are one-shots or fire once per close.
    dropped, cut = leader_exclusions.preload(db)

    added = 0
    for row in rows:
        info = sup_match.get(relabel_supervisor(row.supervisor)) or {}
        if not in_auto_regime(row.date, info.get("shift")):
            continue
        who = lead_match.get((row.leader, info.get("id"))) or {}
        if leader_exclusions.excluded(db, who.get("id"), row.date,
                                      leader_name=row.leader,
                                      pairs=dropped, cuts=cut):
            continue
        for tk in (row.tasks or []):
            if added >= DISCOVER_CAP:
                break
            if not tk.get("done") or not _sheet_photos(tk):
                continue
            tid = int(tk.get("id") or 0)
            ref = sheet_ref(row, tid)
            if ref in known:
                continue
            db.add(LeaderAiReview(
                ref=ref, source="sheet", date=row.date, task_id=tid,
                leader_id=who.get("id"), manager_id=info.get("id"),
                shift=info.get("shift"), status="pending", flags=[],
            ))
            known.add(ref)
            added += 1
    if added:
        db.commit()
        log.info("leader-ai: auto-discovery queued %s task(s) from %s", added, start)
    return added


def stats_by_uid(db: Session, dates: set[str] | None = None,
                 uids: set[str] | None = None) -> dict[str, dict[str, int]]:
    """report uid → what the reviewer has actually done to THAT report.

    The register header used to print platform-wide totals beside a filtered
    table: «101 flagged · 888 queued» never moved when the filter did, and read
    as a description of rows it had nothing to do with. Per-report counts let
    the client sum exactly the rows on screen, which is the only figure a
    reader can check against what they can see.

    Aggregated in SQL and scoped to the dates the register is shipping, so this
    map can never outgrow the row set it annotates. The pending queue is a
    backfill of everything ever filed — it must never be walked row by row for
    a header.

    `uids`: only the verdicts that can belong to these reports (`_refs_of`) —
    a reader who sees one unit. The answer for those reports is the same.
    """
    if (dates is not None and not dates) or (uids is not None and not uids):
        return {}
    # Counted PER REPORT in SQL (`_uid_sql`): one row per report and outcome,
    # not one per verdict ever written. The register asks this on every build,
    # and resolving each verdict in Python first was a fifth of it (2026-10-07).
    join, uid_col, rest_col = _uid_sql()
    q = (db.query(uid_col.label("uid"), rest_col.label("rest"),
                  LeaderAiReview.status.label("status"),
                  LeaderAiReview.resolution.label("resolution"),
                  func.count(LeaderAiReview.id).label("n"))
         .select_from(LeaderAiReview)
         .outerjoin(LeaderTaskEntry, join)
         .group_by(uid_col, rest_col, LeaderAiReview.status,
                   LeaderAiReview.resolution))
    if dates is not None:
        q = q.filter(LeaderAiReview.date.in_(dates))
    if uids is not None:
        q = q.filter(_refs_of(uids))
    rows = q.all()
    if not rows:
        return {}

    rest = [_RefOnly(r.rest) for r in rows if r.rest]
    more = uid_map(db, rest) if rest else {}
    out: dict[str, dict[str, int]] = {}
    for r in rows:
        uid = r.uid or (more.get(r.rest) if r.rest else None)
        if not uid:
            continue
        s = out.setdefault(uid, {"checked": 0, "flagged": 0, "open": 0,
                                 "pending": 0, "error": 0, "disputed": 0})
        if r.status in ("ok", "flagged"):
            # A verdict exists either way — "checked" is the machine's work,
            # not its opinion, so a clean pass counts exactly like a flag.
            s["checked"] += r.n
        if r.status == "flagged":
            s["flagged"] += r.n
            # Still owed a human decision. `flagged` only grows; this is the
            # one that can reach zero, so it is what the header calls a to-do.
            if r.resolution is None:
                s["open"] += r.n
        elif r.status == "pending":
            s["pending"] += r.n
        elif r.status == "error":
            s["error"] += r.n

    # Live objections, so the register can say a rejection is being argued
    # rather than settled. Without this the «Norozilik» filter would be an
    # option that can never match anything — worse than not offering it.
    # BOTH open stages — with the brigadir, and uplifted to the admins. Neither
    # has produced a ruling, so counting only one of them would tell the
    # register a rejection is settled while somebody is still arguing it.
    from app.services import leader_dispute
    dq = (db.query(LeaderAiDispute.ref, func.count(LeaderAiDispute.id))
          .filter(LeaderAiDispute.status.in_(leader_dispute.OPEN_STATES)))
    if dates is not None:
        dq = dq.filter(LeaderAiDispute.date.in_(dates))
    drows = dq.group_by(LeaderAiDispute.ref).all()
    if drows:
        duids = uid_map(db, [_RefOnly(ref) for ref, _ in drows])
        for ref, n in drows:
            uid = duids.get(ref)
            if uid and uid in out:
                out[uid]["disputed"] += n
    return out


class _RefOnly:
    """A ref in the shape `uid_map` reads (`.ref`) — it resolves verdicts and
    dispute rows through one function so both can never disagree about which
    report a ref belongs to."""
    __slots__ = ("ref",)

    def __init__(self, ref: str):
        self.ref = ref


def task_weights(db: Session) -> dict[int, int]:
    """task_id → the catalog weight, for the rejection deduction.

    Deliberately the GLOBAL catalog, not the per-supervisor override chain: the
    deduction is a task's share of its own report (weight ÷ the weights actually
    on that report), and both collection layers seed from this one set. Reading
    the override chain here would mean resolving a supervisor per row for a
    number that moves a percentage by a point or two.
    """
    return {td.id: (td.default_weight or 0) for td in db.query(LeaderTaskDef).all()}


# ── background kick ──────────────────────────────────────────────────────────

# What `_claim_db_lock` hands back on a database that has no advisory locks
# (a SQLite dev box): the slot is "held" and there is nothing to release.
_NO_DB_LOCK = object()


def _claim_db_lock():
    """Claim the platform-wide drain slot via a Postgres advisory lock.

    Returns the Connection that HOLDS the lock (pass it to `_release_db_lock`),
    None when another holder has it, or `_NO_DB_LOCK` on a database without
    advisory locks.

    The in-process lock below is not enough on its own: two processes (a
    blue-green deploy's two copies, the backfill CLI beside the app) would both
    drain the SAME pending rows — paying twice for one verdict out of a quota
    that is the whole constraint here.

    **The lock lives on a connection of its own, for the whole pass.** It used
    to be taken on the drain's Session, and a Session hands its connection back
    to the pool at every commit — `_beat` commits right after the claim — so the
    unlock at the end ran on whichever pooled connection the session held by
    then. `pg_advisory_unlock` answers false there and the lock stayed on a
    pooled connection, refusing every later kick («locked») until pool_recycle
    happened to close that connection; reproduced locally on 2026-10-02, the day
    the reviewer checked nothing. If the process dies outright the connection
    dies with it and Postgres drops the lock, so a crash can never strand the
    queue.
    """
    if engine.dialect.name != "postgresql":
        return _NO_DB_LOCK
    try:
        conn = engine.connect()
    except Exception:
        log.exception("leader-ai: no connection to claim the drain lock on")
        return None
    try:
        got = bool(conn.execute(
            text("SELECT pg_try_advisory_lock(:k)"), {"k": _DRAIN_LOCK_KEY}
        ).scalar())
        conn.commit()
    except Exception:
        log.exception("leader-ai: could not ask for the drain lock")
        got = False
    if got:
        return conn
    conn.close()
    return None


def _release_db_lock(conn) -> None:
    """Let go of the slot ON THE CONNECTION THAT TOOK IT. A connection that
    cannot be shown to have released it is discarded rather than pooled —
    Postgres drops a session's locks with the session."""
    if conn is None or conn is _NO_DB_LOCK:
        return
    try:
        released = conn.execute(
            text("SELECT pg_advisory_unlock(:k)"), {"k": _DRAIN_LOCK_KEY}
        ).scalar()
        conn.commit()
        if released:
            conn.close()
            return
    except Exception:
        log.debug("leader-ai: advisory unlock failed", exc_info=True)
    try:
        conn.invalidate()
    except Exception:
        pass


# A drain pass stops after `gemini_batch_size` rows. It used to wait for the
# 20-minute timer to take the next bite, which is why a queue appeared to stop
# dead at an arbitrary row and sit there — the batch cap is invisible, so what
# the operator saw was "it gave up". Pacing the whole queue against the free
# tier's daily cap was the reason, but it paced by STALLING, and a plant
# waiting on today's verdicts cannot tell a deliberate pause from a dead drain.
#
# So a pass that leaves work behind now chains straight into the next one after
# this many seconds (user, 2026-08-14). The timer stays exactly as it was: the
# fallback for a queue nobody kicked, not the thing that advances a live one.
DRAIN_CONTINUE_S = 5

# Backstop only. The queue strictly shrinks — a row goes pending → ok/flagged/
# error and errors burn `attempts` — so a chain ends on its own. This is here
# so that if that ever stops being true, the loop is bounded and says so in the
# log instead of spinning quota forever.
DRAIN_MAX_CHAIN = 500


def _should_chain(db: Session, res: dict) -> bool:
    """Is there more to do, and is it safe to go straight on?

    Three reasons never to chain, all of them cases where continuing makes
    things worse rather than slower:
      * `quota`  — a 429. Hammering it every five seconds is how a per-minute
                   limit turns into a per-day one.
      * `aborted` — consecutive API-level failures (retired model, revoked
                   key). The next pass fails identically; the operator has to
                   fix something first.
      * nothing left queued.
    """
    if not res.get("ok") or res.get("quota") or res.get("aborted"):
        return False
    return bool(
        db.query(LeaderAiReview)
        .filter(LeaderAiReview.status.in_(("pending", "error")),
                LeaderAiReview.attempts < MAX_ATTEMPTS,
                # Same filter as the drain's own queue, and load-bearing here:
                # "work left" that the drain cannot take would chain a new pass
                # every 5 seconds, around the clock, to find nothing to do.
                ~paused_clause())
        .first()
    )


def run_async(discover_first: bool = False, _chain: int = 0) -> None:
    """Fire a drain — and, only if asked, a discovery first — on a daemon thread.

    Called from request paths and bot callbacks, none of which may block on a
    minutes-long queue. Passenger can reap the process mid-drain; that costs
    nothing, because unfinished rows are still `pending` and the next kick picks
    them up.

    `discover_first` DEFAULTS TO FALSE, and the default is the point. Discovery
    walks the corpus and submits every unreviewed report to the AI; that is a
    decision with a quota bill behind it, and it was removed from the sheet
    Refresh, the periodic drain and the key form precisely so it stops happening
    to people. A caller that wants it says so out loud — forgetting the kwarg
    now costs nothing instead of silently reinstating a bulk submit.
    """
    if not ai_review.available():
        return

    def _work():
        # The "already draining in this worker" check lives INSIDE the thread
        # now. As a pre-check it returned before anything could be written down,
        # so the single most confusing outcome — a kick that did nothing because
        # the previous one is still going — was the one outcome that left no
        # trace anywhere. A thread that exits after two cheap statements costs
        # nothing next to the batch it is guarding.
        db = SessionLocal()
        started = datetime.now(timezone.utc).isoformat()
        got = False
        holding = None
        chain = False
        try:
            got = _lock.acquire(blocking=False)
            if not got:
                log.debug("leader-ai: drain already running in this worker")
                _note_refused(db, "busy")
                return
            holding = _claim_db_lock()
            if holding is None:
                log.debug("leader-ai: another worker is draining, skipping kick")
                _note_refused(db, "locked")
                return
            _beat(db, state="running", startedAt=started, done=0, errors=0)
            if discover_first:
                discover(db)
            res = drain(db, beat=lambda d, e: _beat(
                db, state="running", startedAt=started, done=d, errors=e))
            log.info("leader-ai: drain finished %s", res)
            chain = _chain < DRAIN_MAX_CHAIN and _should_chain(db, res)
            if _chain >= DRAIN_MAX_CHAIN:
                log.warning("leader-ai: drain chain hit %s passes, stopping — "
                            "the timer takes it from here", DRAIN_MAX_CHAIN)
            # `running` while another pass is already booked, so the strip does
            # not blink through "idle" between bites of one continuous drain —
            # an idle state the operator can catch is what "it stopped" looks
            # like, and that is the whole complaint this chaining answers.
            _beat(db, state="running" if chain else "idle", startedAt=started,
                  done=res.get("done", 0), errors=res.get("errors", 0),
                  quota=bool(res.get("quota")), quotaMsg=res.get("quotaMsg"),
                  aborted=res.get("aborted"), reason=res.get("reason"))
        except Exception as exc:
            log.exception("leader-ai: drain crashed")
            # A crash used to be a log line on a box nobody can open. It is the
            # state most worth showing: everything else eventually retries.
            _beat(db, state="crashed", startedAt=started, error=str(exc)[:300])
        finally:
            # Released on the connection that took it (`_claim_db_lock`) — a
            # lock left on a pooled connection refuses every later kick.
            _release_db_lock(holding)
            db.close()
            # Guarded: this thread may have exited because it never got the
            # lock, and releasing one it does not hold both raises and frees
            # the drain that DOES hold it.
            if got:
                _lock.release()

        # AFTER the finally, so both locks are already released — the next pass
        # has to be able to claim them, and a chain that handed itself a lock it
        # still held would deadlock on its own success.
        if chain:
            time.sleep(DRAIN_CONTINUE_S)
            run_async(discover_first=False, _chain=_chain + 1)

    threading.Thread(target=_work, name="leader-ai-drain", daemon=True).start()


# The FALLBACK heartbeat — not the thing that advances a live queue. A pass
# with work left chains itself (`DRAIN_CONTINUE_S`), so this exists for the
# queue nobody kicked: rows left `pending` by a restart, a swallowed kick, a
# chain cut short by quota. Twenty minutes is right for that job and wrong as a
# step size, which is what it used to be.
#
# It is deliberately NOT five seconds. A timer that short fires a thread, takes
# two locks and writes a heartbeat around the clock to discover an empty queue
# — churn the chaining already makes unnecessary.
DRAIN_EVERY_MIN = 20


def register_drain_job() -> None:
    """Put the drain on the scheduler at boot.

    It DRAINS ONLY — `discover_first=False`. The timer used to walk the whole
    corpus every 20 minutes, which made it a bulk submitter: any report that
    reached the platform, from any source, was queued and judged without anyone
    asking for it. Submission is now a decision somebody makes (the sheet
    Refresh, a bot day-close, the re-check modal, «Tekshirish»), and this job
    only finishes work those actions already queued.

    That still closes the gap it was built for. A drain can die mid-batch —
    Passenger reaps the process, the unit restarts, a kick is swallowed — and
    its unfinished rows stay `pending` with nothing behind them; without a timer
    they wait for the next person to press something. What the timer no longer
    does is decide, on its own, that a report should be reviewed at all.

    Safe as an in-process timer for the same reason the broadcast fan-out is:
    the drain claims a Postgres advisory lock before doing any work, so even if
    the unit ever moves off `--workers 1` the extra firings no-op instead of
    double-spending quota.

    The stall alarm (`watch_stall`) is armed FIRST and with or without a key:
    "no key" is one of the stops it exists to report.
    """
    from app.scheduler import schedule_interval
    schedule_interval("leader-ai-watch", watch_stall, minutes=WATCH_EVERY_MIN)
    if not ai_review.available():
        log.info("leader-ai: no API key, periodic drain not scheduled")
        return
    schedule_interval("leader-ai-drain", lambda: run_async(discover_first=False),
                      minutes=DRAIN_EVERY_MIN)
    log.info("leader-ai: periodic drain scheduled every %s min", DRAIN_EVERY_MIN)
    _arm_resume(RESUME_FIRST_S, 0)


# The resume is NOT done during the boot. A deploy swaps workers: this one boots
# while the old one is still alive, often in the middle of a drain pass that
# holds the drain lock — so a resume here found the lock taken, cleared the
# old pass's (true) heartbeat to «restarted», gave up on the kick («locked»),
# and the old pass then died with its process: pending rows with nobody behind
# them until the 20-minute timer. A scheduled job fires only in the copy that
# holds the jobs lock, i.e. once the old one has let go.
RESUME_FIRST_S = 60       # after the boot began; the old copy retires within ~60 s
RESUME_RETRY_S = 120      # the drain lock is still taken: look again
RESUME_TRIES = 4


def _arm_resume(delay_s: int, tries: int) -> None:
    from app.scheduler import schedule_at
    schedule_at("leader-ai-resume",
                datetime.now(timezone.utc) + timedelta(seconds=delay_s),
                resume_after_boot, (tries,))


def resume_after_boot(tries: int = 0) -> None:
    """Pick the queue back up NOW, instead of leaving it for the timer.

    **A restart is the normal case, not the rare one.** Every push to `main`
    deploys and restarts this unit, which kills whatever drain thread was
    running — and until now nothing at boot did anything about that: the rows
    stayed `pending`, no chain was in flight to resume them, and the queue sat
    still until the 20-minute timer came round. Deploy twice in an afternoon
    and the reviewer looks like it stops dead at arbitrary rows and sulks,
    which is exactly what it looked like.

    Two things to put right, both of which only a boot can know:

    * **A `running` heartbeat cannot have survived.** The thread that wrote it
      is gone with the old process, so the strip goes on showing a live drain
      and then a "stalled" one — the one state that makes an operator wait
      rather than act. At boot it is a lie by construction, so it is cleared.
    * **Queued work has nobody behind it.** A kick costs nothing when the queue
      is empty and saves up to twenty minutes when it is not. It only ever
      DRAINS — never discovers — so this can add no work of its own.
    """
    # A drain pass that is RUNNING holds the lock, and its heartbeat is true: do
    # not clear it, and do not kick (the kick would be refused). Look again soon.
    probe = _claim_db_lock()
    if probe is None:
        if tries < RESUME_TRIES:
            log.info("leader-ai: a drain pass still holds the lock — resume looked at again "
                     "in %s s (%s/%s)", RESUME_RETRY_S, tries + 1, RESUME_TRIES)
            _arm_resume(RESUME_RETRY_S, tries + 1)
        return
    _release_db_lock(probe)
    db = SessionLocal()
    try:
        beat = _read_beat(db)
        cleared = (beat or {}).get("state") == "running"
        if cleared:
            log.info("leader-ai: clearing a drain heartbeat left running by a "
                     "previous process")
            _beat(db, state="idle", reason="restarted")
        n = (db.query(LeaderAiReview)
             .filter(LeaderAiReview.status.in_(("pending", "error")),
                     LeaderAiReview.attempts < MAX_ATTEMPTS)
             .count())
        # A boot that found nothing to fix says nothing — every deploy restarts
        # this unit, and a row per boot would make the register a deploy log.
        # A queue picked back up, or a `running` heartbeat that was a lie by
        # construction, are both real repairs and both get named.
        if n or cleared:
            action_log.record_system(
                "leader_review", "ai.resumed_at_boot", db=db,
                details=[("rows", n)]
                        + ([("state", "heartbeat_cleared")] if cleared else []),
            )
        if n:
            log.info("leader-ai: %s row(s) still queued at boot, resuming now", n)
            run_async(discover_first=False)
    except Exception:
        log.exception("leader-ai: boot resume failed")   # never block startup
    finally:
        db.close()


# ── the stall alarm ──────────────────────────────────────────────────────────
# A reviewer that stops is SILENT. Every state it can stop in — no key, a quota
# answer, an API that rejects every call, a crashed pass, kicks refused by the
# lock — leaves at most a heartbeat on a page nobody has open, and costs nothing
# on the Gemini bill. On 2026-10-02 the plant learned that no proof had been
# checked all day from AI Studio's spend page.
#
# So the queue is watched: proofs that have waited STALL_AFTER_MIN, with no
# verdict written in as long, are a stall, and the admins are told what is
# waiting and Google's own words for why — once per reason, again every
# STALL_REPEAT_H while it lasts, and once more when verdicts flow again. It
# only REPORTS; the drain timer is still what moves the queue.
STALL_AFTER_MIN = 60
STALL_REPEAT_H = 6
STALL_SETTING = "leader_ai_stall_alert"
WATCH_EVERY_MIN = 20

_STALL_WHY = {
    "no_key":  "Tekshiruvga AI kaliti tanlanmagan — tekshiruv o'chiq.",
    "quota":   "AI so'rovlarni limit (kvota) bilan rad etmoqda.",
    "api":     "AI har bir so'rovni xato bilan rad etmoqda.",
    "crashed": "Tekshiruv jarayoni xato bilan to'xtadi.",
    "refused": "Tekshiruvni ishga tushirish rad etildi — qulf band.",
    "silent":  "Tekshiruv boshlangan, lekin javob bermayapti.",
    "idle":    "Tekshiruvni hech narsa ishga tushirmadi.",
}
_STALL_DO = {
    "no_key":  "Admin panel → Vositalar → «AI kalitlari»da tekshiruvga kalit tanlang.",
    "quota":   ("Provayderda limit va to'lovni tekshiring yoki «AI kalitlari»da "
                "boshqa kalit yoki modelni tanlang."),
    "api":     "«AI kalitlari»da kalitni, modelni va provayderdagi to'lovni tekshiring.",
    "crashed": "Xato matnini dasturchiga yuboring.",
    "refused": "Boshqa tekshiruv jarayoni ishlayaptimi — tekshiring.",
    "silent":  "Serverni qayta ishga tushirish (deploy) jarayonni tiklaydi.",
    "idle":    "«AI tekshiruvi» sahifasida «Hozir boshlash»ni bosing.",
}


def stall_state(db: Session) -> dict | None:
    """Is proof review stalled, and why? None when it is moving, or has nothing
    to move. Rows filed in the last 24 h only: the alarm is about today's work,
    not about rows that gave up last week."""
    now = datetime.now(timezone.utc)
    recent = (db.query(LeaderAiReview.attempts, LeaderAiReview.created_at)
              .filter(LeaderAiReview.status.in_(("pending", "error")),
                      LeaderAiReview.created_at >= now - timedelta(hours=24),
                      ~paused_clause())
              .all())
    if not recent:
        return None
    last = _utc(db.query(func.max(LeaderAiReview.reviewed_at)).scalar())
    if last is not None and now - last < timedelta(minutes=STALL_AFTER_MIN):
        return None
    late = now - timedelta(minutes=STALL_AFTER_MIN)
    queued = sum(1 for a, _ in recent if (a or 0) < MAX_ATTEMPTS)
    waiting = [_utc(c) for a, c in recent
               if (a or 0) < MAX_ATTEMPTS and c is not None]
    beat = _read_beat(db) or {}
    if not ai_review.available():
        code, detail = "no_key", ""
    elif beat.get("quota"):
        code, detail = "quota", str(beat.get("quotaMsg") or "")
    elif beat.get("aborted"):
        code, detail = "api", str(beat.get("aborted"))
    elif beat.get("state") == "crashed":
        code, detail = "crashed", str(beat.get("error") or "")
    elif beat.get("state") in ("locked", "busy") or beat.get("refusedState"):
        code, detail = "refused", ""
    elif beat.get("state") == "running":
        code, detail = "silent", ""
    else:
        code, detail = "idle", ""
    # A row still queued an hour later is a stall whatever the reason. Rows that
    # only GAVE UP count when the drain itself reports a failure: one proof whose
    # photos cannot be fetched burns its retries on a healthy reviewer, and on a
    # quiet night that alone must not read as «the reviewer stopped».
    if any(c <= late for c in waiting):
        oldest = min(waiting)
    elif code in ("no_key", "quota", "api", "crashed"):
        stamps = [_utc(c) for _, c in recent if c is not None and _utc(c) <= late]
        if not stamps:
            return None
        oldest = min(stamps)
    else:
        return None
    err = (db.query(LeaderAiReview.error, func.count(LeaderAiReview.id))
           .filter(LeaderAiReview.status == "error",
                   LeaderAiReview.error.isnot(None),
                   LeaderAiReview.created_at >= now - timedelta(hours=24))
           .group_by(LeaderAiReview.error)
           .order_by(func.count(LeaderAiReview.id).desc())
           .first())
    return {"code": code, "detail": detail, "queued": queued,
            "gave_up": len(recent) - queued, "oldest": oldest, "last": last,
            "beat_at": beat.get("at"), "model": ai_review.active_model(),
            "error": err[0] if err else None, "error_n": err[1] if err else 0}


def _tk(v: datetime | None) -> str:
    """A moment on the plant's clock, for the admins' message."""
    if v is None:
        return "—"
    from zoneinfo import ZoneInfo
    return v.astimezone(ZoneInfo("Asia/Tashkent")).strftime("%d.%m %H:%M")


def _stall_text(st: dict) -> str:
    import html

    esc = lambda v: html.escape(str(v), quote=False)          # noqa: E731
    mins = int((datetime.now(timezone.utc) - (st["last"] or st["oldest"]))
               .total_seconds() // 60)
    lines = ["🛑 <b>AI tekshiruvi to'xtab qoldi</b>",
             (f"Isbotlar navbatda, lekin {mins} daqiqadan beri bitta ham xulosa "
              f"yozilmadi." if st["last"] else
              "Isbotlar navbatda, lekin hali bitta ham xulosa yozilmadi."),
             "",
             f"• Navbatda: <b>{st['queued']}</b> ta"]
    if st["gave_up"]:
        lines.append(f"• Urinishlari tugagan: <b>{st['gave_up']}</b> ta")
    lines += [f"• Eng eskisi: {_tk(st['oldest'])}",
              f"• Oxirgi xulosa: {_tk(st['last'])}",
              f"• Model: {esc(st['model'])}",
              "",
              f"Sabab: {esc(_STALL_WHY.get(st['code'], st['code']))}"]
    if st["detail"]:
        lines.append(f"Gemini javobi: <code>{esc(st['detail'][:400])}</code>")
    if st["error"] and st["error"] != st["detail"]:
        lines.append(f"Oxirgi xato ({st['error_n']} ta): "
                     f"<code>{esc(st['error'][:400])}</code>")
    lines.append(f"Nima qilish kerak: {esc(_STALL_DO.get(st['code'], ''))}")
    return "\n".join(lines)


def _tell_admins(text_html: str) -> int:
    """The support chat, or every admin — the door the boot self-checks and
    `leader_auto._alert_admins` use. Returns how many chats took it."""
    sent = 0
    try:
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, text_html, parse_mode="HTML")
                sent += 1
            except Exception:                                 # noqa: BLE001
                pass
    except Exception:                                         # noqa: BLE001
        log.exception("leader-ai: stall alert not delivered")
    return sent


def watch_stall() -> None:
    """The timer body: compare the queue with the last alert, say what changed.

    The alert row is written whether or not Telegram took the message — a DM
    that failed is retried by the next repeat, never every 20 minutes."""
    import json

    db = SessionLocal()
    try:
        st = stall_state(db)
        row = db.query(AppSetting).filter_by(key=STALL_SETTING).first()
        try:
            prev = json.loads(row.value) if row is not None and row.value else {}
        except ValueError:
            prev = {}
        now = datetime.now(timezone.utc)
        try:
            sent_at = datetime.fromisoformat(prev["sent"]) if prev.get("sent") else None
        except ValueError:
            sent_at = None

        def save(value: dict) -> None:
            nonlocal row
            if row is None:
                row = AppSetting(key=STALL_SETTING, value=json.dumps(value))
                db.add(row)
            else:
                row.value = json.dumps(value)
            db.commit()

        if st is None:
            if prev.get("open"):
                last = _utc(db.query(func.max(LeaderAiReview.reviewed_at)).scalar())
                if last is not None and sent_at is not None and last > sent_at:
                    _tell_admins("✅ <b>AI tekshiruvi yana ishlayapti</b>\n"
                                 f"Oxirgi xulosa: {_tk(last)}")
                    log.info("leader-ai: stall over, verdicts flowing since %s", last)
                save({"open": False, "code": prev.get("code"), "closed": now.isoformat()})
            return
        if (prev.get("open") and prev.get("code") == st["code"] and sent_at is not None
                and now - sent_at < timedelta(hours=STALL_REPEAT_H)):
            return
        log.warning("leader-ai: STALLED (%s) — %s queued, oldest %s, last verdict %s: %s",
                    st["code"], st["queued"], st["oldest"], st["last"],
                    st["detail"] or st["error"] or "")
        n = _tell_admins(_stall_text(st))
        save({"open": True, "code": st["code"], "sent": now.isoformat(), "chats": n})
    except Exception:
        log.exception("leader-ai: stall watch failed")
        db.rollback()
    finally:
        db.close()
