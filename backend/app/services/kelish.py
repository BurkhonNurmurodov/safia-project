"""«Kelish ro'yxati» — the T11 staff list, kept on the platform (from 2026-09-28).

Checklist task #11 asks a leader for their cell's staff list: every worker, and
beside each name whether they are coming — until now an Excel or Google Sheets
file screenshotted into the bot and read by Gemini. This is that list as a page:
one list per CELL per shift-day, each worker marked «keladi» (`yes`) or
«kelmaydi» (`no`). Nothing here feeds a score — task #11 is untouched until the
operator says otherwise, and the page is admin-only until then.

THE rules, all the operator's (2026-09-28):

  * From `CURRENT_FROM` (2026-11-22, the operator, 2026-11-21) WHO is on a
    cell's list is who Verifix has on it NOW — `kelish_placements`, kept by
    `track_placements` on every directory read; a worker who joined on a
    shift-day is listed from the next one. The rules below on the file stand
    for the days before it.
  * WHO is on a cell's list is the ORIGINAL Verifix upload
    (`attendance_batch_rows` — the file as uploaded, before any
    people-exchange rewrote `attendance`): every worker it filed under the cell
    in the `WINDOW_DAYS` before the day shown.
  * A worker is on exactly ONE list: the cell of their MOST RECENT row in that
    upload. Verifix itself re-files people — on the 11 Sep copy 105 of 1,487
    workers carried two cell codes within 30 days, every one of those rows an
    untouched file row, 86 of them moved once and stayed — and the latest row
    is the only reading on which nobody stands on two lists.
  * «+» puts a name on a cell's list and «−» takes one off, each until the other
    undoes it. Both count from the cell's CURRENT shift-day (`effective_from`),
    so a past day is never rewritten; the events are append-only and the state
    on day D is the last event with `effective_from` ≤ D.
  * Only TODAY and TOMORROW — the unit's shift-day frame, the rule `/live` and
    «Smena hisoboti» run on — are editable. Earlier days are read-only; later
    ones are not offered.
  * The page reads a WEEK at once (from 2026-09-29, `week`) — seven days whose
    first is the cell's TODAY (from 2026-10-04; it was Monday → Sunday, which
    put tomorrow's list in the next week every Sunday): each day's list exactly
    as a single day would be built, laid side by side as one row per worker. The file is read ONCE for the whole run of days
    (`file_workers_days`) — one window query per day cost ~0.3 s apiece.
  * A tap cycles empty → yes → no → empty (the third tap CLEARS — the
    operator's call, 2026-09-28). An unmarked worker is the absence of a row,
    so clearing deletes it.

Identity is the folded NAME (`worker_key`): the file carries no employee id,
and its spelling of a person is stable from day to day. «Same person» when a
name is typed by hand is the platform's own strict rule — surname and first
name folding to the same two tokens (`name_map._name_tokens`).

This module computes; `routers/kelish.py` decides who may see and change what.
"""
from __future__ import annotations

from app import test_world

import logging
import re
import threading
from bisect import bisect_right
from collections import OrderedDict
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from typing import Iterable, Optional

from sqlalchemy import case, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import KelishCellKind, KelishMark, KelishPlacement, KelishRosterEvent
from app.services import live_overview
from app.services.cell_lookup import norm_code
from app.services.name_map import _name_tokens

log = logging.getLogger(__name__)

WINDOW_DAYS = 30        # «every unique worker for the last 30 days»
# From this day a list is who Verifix has on the cell NOW (`kelish_placements`),
# not the last 30 days' file — the operator, 2026-11-21; from the next day so a
# list already being filled today is not changed under its leader.
CURRENT_FROM = date(2026, 11, 22)
SINCE_ALWAYS = date(2000, 1, 1)                          # the first pass: as it stood
SEEDED_AT = datetime(2000, 1, 1, tzinfo=timezone.utc)
QUIET_DAYS = 7          # no worked day for this long → the list says so
STATUSES = ("yes", "no")
NAME_MAX = 120


# ── names ─────────────────────────────────────────────────────────────────────

def clean_name(value) -> str:
    """A name as it will be stored and shown: whitespace collapsed, capped."""
    return re.sub(r"\s+", " ", str(value or "")).strip()[:NAME_MAX]


@lru_cache(maxsize=16384)     # every tap folds the plant's ~2,000 placed names again
def worker_key(name: str) -> str:
    """THE identity of a worker on these lists — the folded name.

    Two spellings of one person in the file (a stray space, the two apostrophe
    forms of O'G'LI, Cyrillic against Latin) fold to one key; two people who
    differ anywhere in the name, patronymic included, keep two keys."""
    toks = _name_tokens(name or "")
    if toks:
        return " ".join(toks)
    return clean_name(name).upper()


def same_person(a: str, b: str) -> bool:
    """Is a hand-typed name the person already listed? Surname and first name
    folding to the same two tokens — the platform's strict sameness rule, so a
    typed «Rustamov Xurshidbek» finds RUSTAMOV XURSHIDBEK BAXTIYOR O'G'LI."""
    ta, tb = a.split(), b.split()
    if len(ta) >= 2 and len(tb) >= 2:
        return ta[:2] == tb[:2]
    return a == b


# ── which days ────────────────────────────────────────────────────────────────

def shift_days(windows: dict, shift: Optional[int], now: datetime):
    """(today, tomorrow, frame) for a unit working `shift`.

    Read off the SHIFT FRAME (`live_overview.shift_frame`): the most recent
    shift start names «today», so a night that opened at 20:00 is still today
    at 02:00, and the night that opens this evening is tomorrow. A unit with no
    shift reads the plant's calendar date. `windows` is `cell_hours.defaults`.
    """
    window = windows.get(shift) if shift in (1, 2) else None
    if window:
        frame = live_overview.shift_frame(now, shift, window)
        today = date.fromisoformat(frame["day"])
        return today, today + timedelta(days=1), frame
    today = now.date()
    return today, today + timedelta(days=1), None


def when(day: date, today: date, frame: Optional[dict], now: datetime) -> dict:
    """What the day on screen IS, in wall-clock words, so the page never has to
    guess from the browser's clock. «Tomorrow» on a night shift at 15:00 opens
    TONIGHT — printing a bare «Ertaga» there would send a leader to the wrong
    shift, so the answer carries the hour and which calendar day it falls on."""
    if day < today:
        return {"kind": "past"}
    if frame is None:
        return {"kind": "today" if day == today else "tomorrow"}
    base = {"start": frame["start"], "end": frame["end"], "shift": frame["shift"]}
    if day == today:
        return {"kind": "running" if frame["state"] == "running" else "ended", **base}
    starts = datetime.fromisoformat(frame["next_start_at"])
    return {"kind": "starts_today" if starts.date() == now.date() else "starts_tomorrow", **base}


# ── the file ──────────────────────────────────────────────────────────────────

_ROWS_SQL = text("""
    SELECT upper(trim(r.worker_name))                   AS n,
           r.verifix_code                               AS code,
           r.job_title                                  AS job,
           b.date                                       AS d,
           r.id                                         AS rid,
           (r.status = 'worked' OR r.status LIKE '%:%') AS worked
      FROM attendance_batch_rows r
      JOIN attendance_batches b ON b.id = r.batch_id
     WHERE b.date BETWEEN :lo AND :hi
       AND r.worker_name IS NOT NULL AND trim(r.worker_name) <> ''
       AND r.verifix_code IS NOT NULL AND trim(r.verifix_code) <> ''
""")
_UPLOADS_SQL = text(
    "SELECT DISTINCT date FROM attendance_batches WHERE date BETWEEN :lo AND :hi")
# The rows a list could be built from AS IT STOOD at a moment (`as_of`): a row a
# later read supplied is left out, so a worker the file named only after that
# moment is not on the list then. A row no read supplied (an admin's edit or
# hand-added row) carries no upload and is kept — there is no time to judge it by.
_AS_OF_SQL = (" AND (r.upload_id IS NULL OR r.upload_id IN ("
              "SELECT u.id FROM attendance_upload_files u WHERE u.uploaded_at <= :asof))")


def window(day: date) -> tuple[date, date]:
    """The file days a list for `day` is drawn from: the WINDOW_DAYS before it."""
    return day - timedelta(days=WINDOW_DAYS), day - timedelta(days=1)


def _live_rosters(db: Session, lo: date, hi: date, as_of: Optional[datetime], raw: dict) -> set:
    """Fold the live days' rosters into `raw` (the file rows' shape) and return
    the days that had one. A live day counts once its brigadir has closed it —
    the roster rides the copy — and, `as_of`, only a copy taken by then."""
    from app.models import LiveProjection
    from app.services import live_day
    lo = max(lo, live_day.LIVE_FROM)
    if hi < lo:
        return set()
    q = db.query(LiveProjection.day, LiveProjection.roster).filter(
        LiveProjection.day >= lo, LiveProjection.day <= hi)
    if as_of is not None:
        q = q.filter(LiveProjection.copied_at <= as_of)   # compared in SQL, as the uploads are
    days: set = set()
    seq = 10 ** 12                     # after any file row of the same day
    for d, roster in q.all():
        days.add(d)
        for ent in roster or []:
            try:
                name, code, job, came = ent[0], ent[1], ent[2], bool(ent[3])
            except (IndexError, TypeError):
                continue
            n = str(name or "").strip().upper()
            if not n or not code:
                continue
            seq += 1
            raw.setdefault(n, []).append((d, seq, code, job, came))
    return days


# ── the file, kept between requests ──────────────────────────────────────────
#
# Every tap on the page re-checks that the worker is on the list, and a list
# is a statement about the WHOLE plant's file («the latest row places a
# worker»): ~46,000 rows read and folded in Python — 0.3 s alone, 3–5 s EACH
# when a shift's leaders tap at once, long enough to starve the one server
# process (the 7 Oct «Server was slow» DM: four taps at 3.3–4.7 s, the event
# loop held 1.4 s). So each day's answer is kept and handed out again while the
# file under its window is the same file. «The same» is checked EXACTLY on
# every call, never assumed for a while: per file date, the batch, its row
# count, its newest row and a hash of every field the reader reads (an admin's
# edit in place changes the hash), plus each close copy's roster — one GROUP BY
# of ~10 ms, in Postgres, not in Python. A day whose stamp moved is read again,
# and only one request reads it while the others wait for that answer.
#
# The maps handed out are SHARED between requests: read them, never change them.

_STAMP_SQL = text("""
    SELECT b.date, b.id, count(r.id), coalesce(max(r.id), 0),
           coalesce(sum(hashtext(concat(r.worker_name, '|', r.verifix_code, '|',
                                        r.job_title, '|', r.status, '|', r.upload_id))), 0)
      FROM attendance_batches b
      LEFT JOIN attendance_batch_rows r ON r.batch_id = b.id
     WHERE b.date BETWEEN :lo AND :hi
     GROUP BY b.date, b.id
""")
def _live_stamp_sql():
    return text(f"""
    SELECT day, count(*), coalesce(sum(hashtext(roster::text)), 0), max(copied_at)
      FROM live_projections
     WHERE day BETWEEN :lo AND :hi AND {test_world.sql_hide("manager_id", "unit")}
     GROUP BY day
""")
_KEEP = 24                       # day-maps kept (~1 MB each on the plant's file)
_kept: "OrderedDict[tuple, tuple]" = OrderedDict()   # (day, as_of) → (stamp, (fw, last))
_kept_lock = threading.Lock()
_reading: dict[tuple, threading.Lock] = {}


def _stamps(db: Session, lo: date, hi: date) -> dict[date, tuple]:
    """{file date: what the reader would find there} over lo..hi."""
    out: dict[date, list] = {}
    for d, bid, n, newest, h in db.execute(_STAMP_SQL, {"lo": lo, "hi": hi}):
        out.setdefault(d, []).append(("f", bid, n, newest, h))
    for d, n, h, at in db.execute(_live_stamp_sql(), {"lo": lo, "hi": hi}):
        out.setdefault(d, []).append(("l", n, h, at.isoformat() if at else ""))
    return {d: tuple(sorted(v)) for d, v in out.items()}


def _day_stamp(stamps: dict, day: date) -> tuple:
    lo, hi = window(day)
    return tuple((d, v) for d, v in sorted(stamps.items()) if lo <= d <= hi)


def _kept_get(key: tuple, stamp: tuple):
    with _kept_lock:
        got = _kept.get(key)
        if got is None or got[0] != stamp:
            return None
        _kept.move_to_end(key)
        return got[1]


def _kept_put(key: tuple, stamp: tuple, value) -> None:
    with _kept_lock:
        _kept[key] = (stamp, value)
        _kept.move_to_end(key)
        while len(_kept) > _KEEP:
            _kept.popitem(last=False)


def _reading_lock(key: tuple) -> threading.Lock:
    with _kept_lock:
        if len(_reading) > 200:          # a lock per day ever asked would only grow
            for k in [k for k, lk in _reading.items() if not lk.locked()]:
                del _reading[k]
        return _reading.setdefault(key, threading.Lock())


def file_workers_days(db: Session, days: Iterable[date],
                      as_of: Optional[datetime] = None) -> dict:
    """THE reader every list is built from, in `_file_days`' shape: the file
    for a day before `CURRENT_FROM`, who Verifix has on each cell from it."""
    return _placed(db, _file_days(db, days, as_of), as_of)


def _placed(db: Session, files: dict, as_of: Optional[datetime]) -> dict:
    """`files` with each day from `CURRENT_FROM` replaced by the placement log:
    an employee is on a day's list when their stint began BEFORE that day and
    had not ended before it. `came` (the «not in for N days» hint) and the
    newest file day still come from the file. `as_of` reads the log as it
    stood then. An empty log (before the first directory read) leaves the
    file standing."""
    want = [d for d in files if d >= CURRENT_FROM]
    if not want:
        return files
    P = KelishPlacement
    until, known = P.until, [P.since < max(want)]
    if as_of is not None:                   # compared in SQL, as the file's `as_of` is
        until = case((P.closed_at > as_of, None), else_=P.until)   # closed only later
        known.append(P.opened_at <= as_of)
    rows = (db.query(P.name, P.code, P.job, P.since, until)
            .filter(*known, until.is_(None) | (until >= min(want)))
            .order_by(P.opened_at, P.id).all())      # one list a day: the newest stint wins
    if not rows and db.query(P.id).first() is None:
        return files
    keyed = [(worker_key(name), clean_name(name), code, job or "", since, u)
             for name, code, job, since, u in rows]
    out = dict(files)            # the kept maps are shared: build new ones
    for d in want:
        fw_file, last = files[d]
        fw: dict = {}
        for k, name, code, job, since, until in keyed:
            if since < d and (until is None or d <= until):
                f = fw_file.get(k)
                fw[k] = {"key": k, "name": name, "code": code, "job": job,
                         "seen": d, "came": f["came"] if f else None}
        out[d] = (fw, last)
    return out


def track_placements(db: Session, directory: dict, now: Optional[datetime] = None) -> int:
    """Bring `kelish_placements` in line with a fresh Verifix directory read
    (`verifix_live._directory`): a stint opens where an employee is first seen
    in a coded org unit, and closes where they are gone from it (moved, or no
    longer working). Dates are each cell's own shift-day, so a night joiner at
    02:00 still makes the night that opens tonight. Commits; returns the
    number of stints opened or closed."""
    from app.models import Cell, Manager
    from app.services import cell_hours
    now = now or live_overview.now_local()
    divs = directory.get("divs") or {}
    seen: dict[str, tuple] = {}
    for eid, e in (directory.get("emps") or {}).items():
        raw = (divs.get(e.get("unit")) or {}).get("raw")
        name = clean_name(e.get("name"))
        if raw and name:
            seen[eid] = (norm_code(raw), name, (e.get("job") or "").strip() or None)
    open_rows: dict = {}
    for p in db.query(KelishPlacement).filter(KelishPlacement.until.is_(None)).order_by(KelishPlacement.id):
        if p.employee_id in open_rows:
            db.delete(p)         # a twin from two passes at once: one stint per person
        else:
            open_rows[p.employee_id] = p
    # A read that came back collapsed would close the whole plant and hide it
    # until tomorrow — a real plant never halves in ten minutes.
    if not seen or len(seen) < len(open_rows) // 2:
        log.warning("kelish: directory read of %d people against %d placed — not applied",
                    len(seen), len(open_rows))
        db.rollback()
        return 0
    first = not open_rows and db.query(KelishPlacement.id).first() is None
    windows = cell_hours.defaults(db)
    shifts = {norm_code(c): s for c, s in
              db.query(Cell.verifix_code, Manager.shift)
                .outerjoin(Manager, Manager.id == Cell.manager_id).all() if c}
    days: dict = {}

    def today(code: str) -> date:
        if code not in days:
            days[code] = shift_days(windows, shifts.get(code), now)[0]
        return days[code]

    changed = 0
    for eid, p in open_rows.items():
        cur = seen.get(eid)
        if cur is None or cur[0] != p.code:
            p.until, p.closed_at = today(p.code), now
            changed += 1
        elif (p.name, p.job) != cur[1:]:
            p.name, p.job = cur[1], cur[2]
    for eid, (code, name, job) in seen.items():
        p = open_rows.get(eid)
        if p is not None and p.code == code:
            continue
        db.add(KelishPlacement(employee_id=eid, code=code, name=name, job=job,
                               since=SINCE_ALWAYS if first else today(code),
                               opened_at=SEEDED_AT if first else now))
        changed += 1
    db.commit()
    return changed


def _file_days(db: Session, days: Iterable[date],
               as_of: Optional[datetime] = None) -> dict:
    """THE file reader: for each of `days`, every worker the original upload
    filed in that day's window, keyed by `worker_key`, each on the cell of their
    MOST RECENT row:

        {day: ({key: {"key", "name", "code", "job", "seen", "came"}}, last_upload)}

    `came` is the last day they actually came (a clocked row), None when every
    row in the window is an absence marker; `last_upload` is the newest file
    day in the window. Fleet-wide on purpose: «the latest row» is a question
    about every cell at once.

    The file is read ONCE for the whole run of days and each day's window is
    cut from it in memory — a week of lists used to be seven window queries.
    Per raw spelling the latest row is the greatest (date, row id), as the
    window query's `ORDER BY date DESC, id DESC` had it; spellings folding to
    one key are then merged exactly as before (the later row places the
    worker, the later of the two «came» days stands), walked in name order so
    a tie always resolves the same way.

    `as_of` builds the lists as the file stood at that moment (`_AS_OF_SQL`) —
    what checklist task #11's check reads when it judges an hour already gone
    (`leader_auto`, check `staff_list`).

    Answers come from the kept maps (above) while the file under a day's
    window is unchanged — the same maps for every caller, so read-only."""
    want = sorted(set(days))
    if not want:
        return {}
    lo, hi = window(want[0])[0], window(want[-1])[1]
    stamps = _stamps(db, lo, hi)
    out: dict = {}
    miss: list = []
    for d in want:
        st = _day_stamp(stamps, d)
        got = _kept_get((d, as_of), st)
        if got is None:
            miss.append((d, st))
        else:
            out[d] = got
    if not miss:
        return out
    # One reader per day: the others wait for its answer instead of all reading
    # the same file at once. Locks are taken in day order, so two requests
    # asking overlapping days can never hold each other up.
    locks = [_reading_lock((d, as_of)) for d, _ in miss]
    for lk in locks:
        lk.acquire()
    try:
        todo = []
        for d, st in miss:
            got = _kept_get((d, as_of), st)
            if got is None:
                todo.append((d, st))
            else:
                out[d] = got
        if todo:
            read = _read_days(db, [d for d, _ in todo], as_of)
            for d, st in todo:
                out[d] = read[d]
                _kept_put((d, as_of), st, read[d])
    finally:
        for lk in reversed(locks):
            lk.release()
    return out


def _read_days(db: Session, want: list[date], as_of: Optional[datetime]) -> dict:
    """The read itself, for `want` (sorted) — see `file_workers_days`."""
    lo, hi = window(want[0])[0], window(want[-1])[1]
    raw: dict[str, list] = {}
    if as_of is not None:
        sql = text(str(_ROWS_SQL.text) + _AS_OF_SQL)
        params = {"lo": lo, "hi": hi, "asof": as_of}
    else:
        sql, params = _ROWS_SQL, {"lo": lo, "hi": hi}
    for n, code, job, d, rid, worked in db.execute(sql, params):
        raw.setdefault(n, []).append((d, rid, code, job, bool(worked)))
    uploads = sorted(r[0] for r in db.execute(_UPLOADS_SQL, {"lo": lo, "hi": hi}))
    # From live_day.LIVE_FROM no file arrives: a live day is filed by its close
    # copy (`live_projection`), whose roster is the read's own placement.
    live_days = _live_rosters(db, lo, hi, as_of, raw)
    if live_days:
        uploads = sorted(set(uploads) | live_days)

    people = []
    for n in sorted(raw):
        rows = sorted(raw[n], key=lambda r: (r[0], r[1]))
        people.append((worker_key(n), clean_name(n), rows, [r[0] for r in rows],
                       sorted({r[0] for r in rows if r[4]})))

    out: dict = {}
    for day in want:
        wlo, whi = window(day)
        fw: dict = {}
        for k, name, rows, dates, came_days in people:
            i = bisect_right(dates, whi) - 1
            if i < 0 or dates[i] < wlo:
                continue
            d, _rid, code, job, _w = rows[i]
            j = bisect_right(came_days, whi) - 1
            came = came_days[j] if j >= 0 and came_days[j] >= wlo else None
            prev = fw.get(k)
            if prev is not None:
                # Two raw spellings of one person: the later row places them,
                # and the later of the two «came» days stands.
                best_came = max([c for c in (prev["came"], came) if c], default=None)
                if d <= prev["seen"]:
                    prev["came"] = best_came
                    continue
                came = best_came
            fw[k] = {"key": k, "name": name, "code": norm_code(code),
                     "job": (job or "").strip(), "seen": d, "came": came}
        u = bisect_right(uploads, whi) - 1
        out[day] = (fw, uploads[u] if u >= 0 and uploads[u] >= wlo else None)
    return out


def file_workers(db: Session, day: date) -> tuple[dict, Optional[date]]:
    """`file_workers_days` for one day — the map and the newest file day."""
    return file_workers_days(db, [day])[day]


# ── overrides and marks ───────────────────────────────────────────────────────

def load_events(db: Session, cell_ids: Iterable[int]) -> dict[int, list]:
    """{cell_id: [KelishRosterEvent…]} in the order they apply."""
    ids = list(set(cell_ids))
    out: dict[int, list] = {}
    if not ids:
        return out
    for ev in (db.query(KelishRosterEvent)
               .filter(KelishRosterEvent.cell_id.in_(ids))
               .order_by(KelishRosterEvent.effective_from, KelishRosterEvent.id)):
        out.setdefault(ev.cell_id, []).append(ev)
    return out


def load_marks_days(db: Session, cell_ids: Iterable[int],
                    days: Iterable[date]) -> dict[int, dict]:
    """{cell_id: {day: {worker_key: KelishMark}}} for a run of days."""
    ids, ds = list(set(cell_ids)), list(set(days))
    out: dict[int, dict] = {}
    if not ids or not ds:
        return out
    for m in (db.query(KelishMark)
              .filter(KelishMark.cell_id.in_(ids), KelishMark.day.in_(ds))):
        out.setdefault(m.cell_id, {}).setdefault(m.day, {})[m.worker_key] = m
    return out


def load_marks(db: Session, cell_ids: Iterable[int], day: date) -> dict[int, dict]:
    """{cell_id: {worker_key: KelishMark}} for one day."""
    return {cid: by_day.get(day, {})
            for cid, by_day in load_marks_days(db, cell_ids, [day]).items()}


def _state(events: list, day: Optional[date] = None) -> dict:
    """worker_key → the last event in force on `day` (every event when None)."""
    st: dict = {}
    for ev in events or ():
        if day is None or ev.effective_from <= day:
            st[ev.worker_key] = ev
    return st


def removed(events: list) -> list[dict]:
    """The workers «−» has taken off this cell and nobody has put back — what
    «+» offers as suggestions."""
    rows = [{"key": ev.worker_key, "name": ev.worker_name, "job": ev.job_title or ""}
            for ev in _state(events).values() if ev.action == "remove"]
    return sorted(rows, key=lambda r: r["name"].casefold())


# ── the list ──────────────────────────────────────────────────────────────────

def by_code(fw: dict) -> dict[str, dict]:
    """The file map bucketed by cell code, for callers building many lists."""
    out: dict[str, dict] = {}
    for k, w in fw.items():
        out.setdefault(w["code"], {})[k] = w
    return out


def roster(code: str, day: date, fw: dict, last_upload: Optional[date],
           events: list, marks: dict, bucket: Optional[dict] = None) -> list[dict]:
    """One cell's list for one day, marks attached, sorted by name.

    file workers on this cell − those «−» took off + those «+» put on, plus
    anybody already MARKED on this day whom the list no longer names (the
    window moved, a file was re-uploaded) — a mark somebody set must never
    silently disappear from the day it was set on. `bucket` is `by_code(fw)`
    when the caller builds several lists off one file map."""
    ncode = norm_code(code)
    st = _state(events, day)
    rows: dict[str, dict] = {}
    mine = (bucket.get(ncode, {}) if bucket is not None
            else {k: w for k, w in fw.items() if w["code"] == ncode})

    def _row(key, name, job, source, came=None):
        quiet = (last_upload - came).days if (came and last_upload) else None
        return {"key": key, "aliases": [], "name": name, "job": job or "",
                "source": source, "came": came.isoformat() if came else None,
                "quiet": quiet,
                "never": source == "file" and came is None}

    for k, w in mine.items():
        ev = st.get(k)
        if ev is not None and ev.action == "remove":
            continue
        rows[k] = _row(k, w["name"], w["job"], "file", w["came"])

    for k, ev in st.items():
        if ev.action != "add" or k in rows:
            continue
        # A name typed by hand that is the same person the file already lists
        # here is that worker, not a second row for them.
        twin = next((r for r in rows.values()
                     if r["source"] == "file" and same_person(r["key"], k)), None)
        if twin is not None:
            twin["aliases"].append(k)
            continue
        w = fw.get(k)
        came = w["came"] if (w and w["code"] == ncode) else None
        rows[k] = _row(k, ev.worker_name, ev.job_title or (w["job"] if w else ""),
                       "manual", came)

    for k, m in marks.items():
        if k in rows or any(k in r["aliases"] for r in rows.values()):
            continue
        rows[k] = _row(k, m.worker_name, "", "kept")

    for r in rows.values():
        m = marks.get(r["key"]) or next(
            (marks[a] for a in r["aliases"] if a in marks), None)
        r["mark"] = m.status if m else None
        r["by"] = m.set_by_name if m else None
        r["by_key"] = m.set_by_key if m else None
        r["at"] = m.set_at.isoformat() if (m and m.set_at) else None

    return sorted(rows.values(), key=lambda r: r["name"].casefold())


def counts(rows: list[dict]) -> dict:
    yes = sum(1 for r in rows if r["mark"] == "yes")
    no = sum(1 for r in rows if r["mark"] == "no")
    return {"yes": yes, "no": no, "none": len(rows) - yes - no, "total": len(rows)}


def find(rows: list[dict], key: str) -> Optional[dict]:
    """The row a key names — its own key or a hand-typed alias of it."""
    return next((r for r in rows if r["key"] == key or key in r["aliases"]), None)


# ── the week ──────────────────────────────────────────────────────────────────

def week_of(day: date) -> list[date]:
    """The calendar week `day` falls in, Monday → Sunday (a 4.216 tab's week)."""
    return days_from(day - timedelta(days=day.weekday()))


def days_from(first: date) -> list[date]:
    """Seven days from `first` — the page's week, whose first day is TODAY."""
    return [first + timedelta(days=i) for i in range(7)]


def week(code: str, days: list[date], files: dict, events: list, marks: dict,
         leader_key: Optional[str]) -> tuple[list[dict], list[Optional[dict]]]:
    """One cell's lists over a run of days, laid side by side: ONE row per
    worker, a slot per day.

    Each day's list is `roster` for that day, byte for byte what a single day
    shows — so a square the week draws is a square the mark endpoint accepts.
    `files` is `file_workers_days` for the days that HAVE a list (none after
    tomorrow); a day missing from it is not open yet. A worker is one row
    across days by their key and the hand-typed aliases it carries, and each
    slot keeps the key that day's list uses (`k`), which is what a tap sends.

    `current` is «on the list of the last day that has one»: the rows the
    reader is filling. The rest — taken off, or out of the file's window
    during the week — sort after them.

    Returns (rows, per-day counts; None for a day with no list)."""
    n = len(days)
    rows: dict[str, dict] = {}
    canon: dict[str, str] = {}
    per_day: list[Optional[dict]] = [None] * n
    last_i = None
    for i, d in enumerate(days):
        if d not in files:
            continue
        last_i = i
        fw, last = files[d]
        lst = roster(code, d, fw, last, events, marks.get(d, {}), by_code(fw))
        per_day[i] = counts(lst)
        for r in lst:
            ids = [r["key"], *r["aliases"]]
            ck = next((canon[k] for k in ids if k in canon), None)
            if ck is None:
                ck = r["key"]
                rows[ck] = {"key": ck, "job": "", "days": [None] * n}
            u = rows[ck]
            for k in ids:
                canon[k] = ck
            # Walked in date order, so the latest day's facts are the ones shown.
            u.update(name=r["name"], job=r["job"] or u["job"], source=r["source"],
                     came=r["came"], quiet=r["quiet"], never=r["never"])
            u["days"][i] = {"k": r["key"], "mark": r["mark"], "by": r["by"],
                            "by_other": bool(r["by_key"]) and r["by_key"] != leader_key,
                            "at": r["at"]}
    for u in rows.values():
        u["current"] = last_i is not None and u["days"][last_i] is not None
    out = sorted(rows.values(), key=lambda u: (not u["current"], u["name"].casefold()))
    return out, per_day


# ── writes ────────────────────────────────────────────────────────────────────

def set_mark(db: Session, cell_id: int, day: date, row: dict, status: str,
             by_key: Optional[str], by_name: Optional[str]) -> KelishMark:
    """Upsert one mark. The mark lands on the row's own key and replaces any
    left under a hand-typed alias, so one person never carries two answers."""
    keys = [row["key"], *row["aliases"]]
    now = datetime.now(timezone.utc)
    for attempt in (1, 2):
        existing = (db.query(KelishMark)
                    .filter(KelishMark.cell_id == cell_id, KelishMark.day == day,
                            KelishMark.worker_key.in_(keys)).all())
        m = next((x for x in existing if x.worker_key == row["key"]), None)
        for x in existing:
            if x is not m:
                db.delete(x)
        if m is None:
            m = KelishMark(cell_id=cell_id, day=day, worker_key=row["key"],
                           worker_name=row["name"])
            db.add(m)
        m.status = status
        m.worker_name = row["name"]
        m.set_by_key = by_key
        m.set_by_name = by_name
        m.set_at = now
        try:
            db.commit()
            return m
        except IntegrityError:
            # Two people tapped the same worker at once and both inserted: the
            # other insert won — re-read it and write this answer over it.
            db.rollback()
            if attempt == 2:
                raise
    return m


def clear_mark(db: Session, cell_id: int, day: date, row: dict) -> int:
    """The third tap: the worker goes back to «not filled yet», which is the
    absence of a row — under the row's own key and any hand-typed alias."""
    n = (db.query(KelishMark)
         .filter(KelishMark.cell_id == cell_id, KelishMark.day == day,
                 KelishMark.worker_key.in_([row["key"], *row["aliases"]]))
         .delete(synchronize_session=False))
    db.commit()
    return n


def add_event(db: Session, cell_id: int, key: str, name: str, job: str,
              action: str, today: date, by_key: Optional[str],
              by_name: Optional[str]) -> KelishRosterEvent:
    ev = KelishRosterEvent(cell_id=cell_id, worker_key=key, worker_name=name,
                           job_title=job or None, action=action,
                           effective_from=today, by_key=by_key, by_name=by_name)
    db.add(ev)
    return ev


def drop_marks(db: Session, cell_id: int, keys: list[str], since: date) -> int:
    """A worker taken off the list takes their answers for today and tomorrow
    with them; earlier days keep theirs."""
    if not keys:
        return 0
    return (db.query(KelishMark)
            .filter(KelishMark.cell_id == cell_id, KelishMark.day >= since,
                    KelishMark.worker_key.in_(keys))
            .delete(synchronize_session=False))


# ── which list task #11 judges (`KelishCellKind`) ─────────────────────────────

KINDS = ("today", "tomorrow")


def load_kinds(db: Session, cell_ids: Iterable[int]) -> dict[int, KelishCellKind]:
    """{cell_id: KelishCellKind} — the cells an ADMIN pinned to one list. A
    cell with no such row passes #11 on EITHER list (the operator, 2026-10-17).

    Rows the check wrote by itself (src «auto», 5—7 Oct 2026: its guess from a
    cell's first check day) are left in the table as history and read by
    nobody: they guessed wrong for many cells and cost leaders the point for a
    list they had filled. Only `set_kind` writes a row now."""
    ids = list(set(cell_ids))
    if not ids:
        return {}
    return {k.cell_id: k for k in
            db.query(KelishCellKind).filter(KelishCellKind.cell_id.in_(ids),
                                            KelishCellKind.src == "manual")}


def kind_out(k: Optional[KelishCellKind]) -> Optional[dict]:
    """A cell's type as the page reads it."""
    if k is None:
        return None
    return {"kind": k.kind, "src": k.src,
            "decided_on": k.decided_on.isoformat() if k.decided_on else None,
            "by": k.by_name,
            "at": k.set_at.isoformat() if k.set_at else None}


def set_kind(db: Session, cell_id: int, kind: Optional[str],
             by_key: Optional[str], by_name: Optional[str]) -> Optional[KelishCellKind]:
    """An admin setting (or clearing, `kind=None`) a cell's type. Commits."""
    row = db.query(KelishCellKind).filter_by(cell_id=cell_id).first()
    if kind is None:
        if row is not None:
            db.delete(row)
        db.commit()
        return None
    if row is None:
        row = KelishCellKind(cell_id=cell_id)
        db.add(row)
    row.kind, row.src = kind, "manual"
    row.by_key, row.by_name = by_key, by_name
    row.set_at = datetime.now(timezone.utc)
    db.commit()
    return row
