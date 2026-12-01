"""«Qayta hisoblash» — the ONE door that brings every source of «Liderlar KPI»
up to date (2026-11-11).

The operator, the same day: «Everything should be automatically calculated
when the page is open … The HR won't have any idea if they have to press these
buttons», then «Add one re-calculate button which reloads everything and shows
up-to-date calculation. Until [then] show the old data». The page had FOUR
admin-only buttons on three tabs, each fetching one source («Verifix'dan
yangilash», «Hisoblash» / «Yangilash», «Verifix'dan o'qish», «Reyestrni
yangilash»), and nothing told a reader which of them a figure was waiting on.
Now one run fetches all of them, SIDE BY SIDE (2026-12-01 — one after the
other the run took ~44 s; none of the reads uses another's table, they meet
only when the board is built after the run):

  1. the Quality register from its Google Sheet (the foreign-objects KPI) —
     seconds. The Quality page has no
     scheduled sync at all, so before this the KPI moved only when somebody
     pressed a refresh. A CLOSED month reads its frozen copy; the button
     takes that copy again after a good pull (`foreign_objects.freeze`,
     2026-11-17), the automatic run only for a month that has none yet.
     Beside it, on a thread of its own, the panel's technical audits of the month
     on screen («По дням», the audit KPI's source — `panel_audits.refresh`,
     2026-11-21); a month never read is read even when all else is fresh;
  2. the Verifix directory (turnover) — ~16 s. For a PAST month
     (`turnover.PAST_FROM` ≤ m < `START_MONTH`) the same read also computes the
     month and saves it, as «Hisoblash» did; for a CLOSED month the button
     (never the automatic run) closes it again over that read, with the
     reasons list in force now — the reopen / close buttons are gone
     (2026-11-12);
  3. the Verifix HR journals (category compliance) — ~28 s, the slowest. The
     nightly order (23:40 then 23:55) matters only to a board built between
     the two reads; this run's board is built after both.

Worker concerns and the technologists' audit read the database as it stands:
there is nothing to fetch for them.

**The page starts a run itself every time it opens** (`auto`: the operator
chose «every time it opens»), and the button starts one whenever pressed.
`auto` skips only what is pointless: a run already under way (joined), or
sources every one of which finished a good read in the last `AUTO_FRESH` — a
re-mount or a month flip a minute after a run would read Verifix again for
nothing. A never-computed past month is computed on `auto`; a SAVED one only
on the button (a saved month's figures do not move by themselves).

The run never blocks a request (`start` returns at once) and never raises; the
page polls `status` and asks for the board again once nothing runs, showing
the old figures until then. A read somebody else started (the nightly one, a
second worker during a deploy swap) is waited for, not doubled: the two reads
refuse to run twice and bring the same data. `on_done` drops the board's kept
answers, so the first request after a run builds from the new data.
"""
from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta, timezone
from typing import Callable, Optional

from app.database import SessionLocal
from app.models import QualitySyncMeta, SheetSource
from app.services import (action_log, category_compliance as cc, category_sync, foreign_objects, panel_audits,
                          turnover, turnover_sync)

log = logging.getLogger(__name__)

AUTO_FRESH = timedelta(minutes=5)
WAIT_POLL_S = 3.0
QUALITY_SHEET = "quality"     # = routers/quality.SHEET_NAME (a router is not imported from a service)

_lock = threading.Lock()
_run: Optional[dict] = None       # the run under way in THIS process
_last: Optional[dict] = None      # the last one that finished here
# A PRESS that came while a run was under way: run again, as the button, the
# moment it ends (2026-11-16 — presses landed under the page's own run on open
# and were lost twice in one day; October never re-closed).
_queued: Optional[tuple] = None


def _now():
    return turnover.now_aware()


def _public(run: Optional[dict]) -> Optional[dict]:
    if not run:
        return None
    return {
        "started_at": turnover.iso(run["started_at"]),
        "finished_at": turnover.iso(run.get("finished_at")),
        "auto": run["auto"], "month": run["month"], "steps": dict(run["steps"]),
    }


def _quality_synced_at(db):
    meta = db.query(QualitySyncMeta).filter_by(id=1).first()
    if not meta or not meta.ok or not meta.last_synced:
        return None
    at = meta.last_synced
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)   # written as UTC (sheets_sync)


def status(db) -> dict:
    """What the page polls: is anything bringing the sources up to date — this
    process's run, or a read started elsewhere (the nightly one, another
    worker) — and how the last run here ended."""
    with _lock:
        run, last = _public(_run), _public(_last)
    tv_running = turnover_sync.running(db)
    cc_running = category_sync.running(db)
    return {
        "running": bool(run) or tv_running or cc_running,
        "run": run, "last": last,
        "reads": {"turnover": tv_running, "compliance": cc_running},
    }


def _all_fresh(db, now) -> bool:
    """Every source finished a GOOD read within `AUTO_FRESH` — a failed one is
    tried again on the next open."""
    tv_ok = turnover.last_read(db, ok_only=True)
    cc_ok = cc.last_read(db, ok_only=True)
    q_at = _quality_synced_at(db)
    stamps = (tv_ok.finished_at if tv_ok else None, cc_ok.finished_at if cc_ok else None, q_at)
    return all(t is not None and now - t < AUTO_FRESH for t in stamps)


def _past_compute(db, m: Optional[date], auto: bool) -> Optional[date]:
    """The past month this run must compute and save, if any: «Hisoblash» on a
    month never computed (also on `auto`), «Yangilash» on a saved one (the
    button only)."""
    if m is None or not (turnover.PAST_FROM <= m < turnover.START_MONTH):
        return None
    state, _row = turnover.month_state(db, m)
    if state == "past" or (state == "saved" and not auto):
        return m
    return None


def _list_moved(db, row) -> bool:
    """The excluded reasons a closed month was frozen with differ from the
    live list."""
    norm = lambda xs: {turnover.norm_reason(x) for x in turnover.clean_reasons(xs)}
    return norm(((row.rule if row else None) or {}).get("exclude_reasons")) != \
        norm(turnover.rule(db).get("exclude_reasons"))


def _cells_moved(db, m: date) -> bool:
    """A leaver frozen in one cell that the live read now puts in another — the
    cell they were DISMISSED from (2026-11-16: a longest-cell rule froze six
    October leavers elsewhere for an afternoon; opening the page puts them
    back)."""
    key = lambda p: turnover.event_key(p.get("staff_id"), p["employee_id"], p.get("dismissed"))
    frozen = {key(p): turnover.code_key(p.get("code")) for p in turnover._frozen(db, m, "leaver")}
    return any(key(p) in frozen and frozen[key(p)] != turnover.code_key(p.get("code"))
               for p in turnover.live_leavers(db, m, turnover.last_day(m)))


def _refreeze_month(db, m: Optional[date], auto: bool) -> Optional[date]:
    """A CLOSED month brought up to date — read again and closed again with the
    reasons list in force now (`turnover.refreeze`). The button always does
    it; the page's own run (`auto`) does it only for a KPI month (from
    START_MONTH) whose frozen list is not the live one — 2026-11-16: two
    presses on October missed (the button sat disabled under the page's own
    run) and October kept counting «Учёба» days after it was switched off."""
    if m is None or m >= turnover.month_start(turnover.local(turnover.now_aware()).date()):
        return None      # only an ended month can be closed
    state, row = turnover.month_state(db, m)
    if state != "closed":
        return None
    # …or whose leavers the live rule now places in other cells.
    if auto and (m < turnover.START_MONTH or not (_list_moved(db, row) or _cells_moved(db, m))):
        return None
    return m


def _foreign_month(db, m: Optional[date], auto: bool) -> Optional[date]:
    """A CLOSED month whose foreign objects this run takes again from the
    register it pulls: the button always; the page's own run only when the
    month has no copy yet (closed before copies existed — October 2026)."""
    if m is None or m >= turnover.month_start(turnover.local(turnover.now_aware()).date()):
        return None      # only an ended month can be closed
    if turnover.month_state(db, m)[0] != "closed":
        return None
    if auto and foreign_objects.frozen(db, m) is not None:
        return None
    return m


def _freeze_foreign(m: date) -> dict:
    db = SessionLocal()
    try:
        foreign_objects.freeze(db, m)
        db.commit()
        return {"frozen": turnover.ym(m)}
    except Exception as exc:  # noqa: BLE001 — a background step reports, never dies silently
        db.rollback()
        log.exception("kpi-recalc: freezing foreign objects of %s failed", m)
        return {"ok": False, "error": str(exc)[:300]}
    finally:
        db.close()


def _audit_due(db, m: Optional[date]) -> bool:
    """The month on screen has never had its panel audits read — a run on open
    reads it even when every other source is fresh."""
    return m is not None and m <= turnover.month_start(turnover.local(turnover.now_aware()).date()) \
        and panel_audits.days_read_at(db, "tech", m) is None


def _audit(m: date, by: str, auto: bool) -> dict:
    """The panel's technical audits of month `m` («По дням», the audit KPI's
    source) — the same read the two-hour job does, on a session of its own."""
    db = SessionLocal()
    try:
        res = panel_audits.refresh(db, ["tech"], [m], actor=by, auto=auto)
        if res.get("code") == "busy":
            return {"ok": True, "joined": True}
        return {"ok": bool(res.get("ok")), "error": res.get("code") or None}
    except Exception as exc:  # noqa: BLE001 — a background step reports, never dies silently
        db.rollback()
        log.exception("kpi-recalc: the panel audit read failed")
        return {"ok": False, "error": str(exc)[:300]}
    finally:
        db.close()


def _refreeze(m: date, by: str) -> dict:
    db = SessionLocal()
    try:
        turnover.refreeze(db, m, by)
        db.commit()
        return {"refrozen": turnover.ym(m)}
    except Exception as exc:  # noqa: BLE001 — a background step reports, never dies silently
        db.rollback()
        log.exception("kpi-recalc: re-closing %s failed", m)
        return {"ok": False, "error": str(exc)[:300]}
    finally:
        db.close()


def start(db, *, month: Optional[date], by: str, auto: bool,
          on_done: Optional[Callable[[], None]] = None) -> dict:
    """Start a run on a thread of its own and return at once. `started` is
    False when one is already under way (the caller then just watches it) or,
    on `auto`, when every source is already fresh."""
    global _run, _queued
    compute = _past_compute(db, month, auto)
    refreeze = _refreeze_month(db, month, auto)
    foreign = _foreign_month(db, month, auto)
    with _lock:
        busy = _run is not None
        if busy and not auto:
            _queued = (month, by, on_done)
    if busy:
        return {"started": False, "reason": "queued" if not auto else "running", **status(db)}
    if auto and compute is None and refreeze is None and foreign is None and not _audit_due(db, month) \
            and _all_fresh(db, _now()):
        return {"started": False, "reason": "fresh", **status(db)}
    # `status` takes `_lock` itself: it is read AFTER the block, never inside
    # it — two pages opening at once race here, and a non-reentrant lock
    # asked for twice by one thread never comes back.
    with _lock:
        lost = _run is not None
        if not lost:
            _run = {
                "started_at": _now(), "finished_at": None, "auto": auto,
                "month": turnover.ym(month) if month else None, "by": by,
                "steps": {"quality": None, "audit": None, "turnover": None, "compliance": None},
            }
    if lost:
        return {"started": False, "reason": "running", **status(db)}
    threading.Thread(target=_work, args=(compute, refreeze, by, auto, on_done),
                     kwargs={"foreign": foreign, "month": month}, name="kpi-recalc", daemon=True).start()
    return {"started": True, "reason": None, **status(db)}


def _set(step: str, result: dict) -> None:
    with _lock:
        if _run is not None:
            _run["steps"][step] = result


def _step(step: str, fn: Callable[[], dict]) -> None:
    """One source on a thread of its own: its outcome is recorded whatever
    happens — a step left None would read as a success."""
    try:
        _set(step, fn())
    except Exception as exc:  # noqa: BLE001 — a background step reports, never dies silently
        log.exception("kpi-recalc: step %s failed", step)
        _set(step, {"ok": False, "error": str(exc)[:300]})


def _wait_for(running_fn) -> None:
    """A read somebody else started: wait until it has finished (bounded by
    the read's own stale limit, after which `running` reads False anyway)."""
    while True:
        db = SessionLocal()
        try:
            if not running_fn(db):
                return
        finally:
            db.close()
        time.sleep(WAIT_POLL_S)


def _quality() -> dict:
    """The Quality register from its sheet — `routers/quality.refresh_quality`'s
    body, on a session of its own, its failure recorded where the page reads it."""
    from app.services.sheets_sync import sync_quality_sheet

    db = SessionLocal()
    try:
        src = db.query(SheetSource).filter(SheetSource.name == QUALITY_SHEET).first()
        if not src:
            return {"ok": False, "error": "not_configured"}
        out = sync_quality_sheet(src.sheet_id, db)
        action_log.record_system("sync_export", "sync.foreign_refresh", db=None,
                                 details=[("trigger", "recalc"), ("rows", out.get("quality_rows"))])
        return {"ok": True}
    except Exception as exc:  # noqa: BLE001 — a background step reports, never dies silently
        db.rollback()
        log.exception("kpi-recalc: the Quality register sync failed")
        try:
            meta = db.query(QualitySyncMeta).filter_by(id=1).first()
            if not meta:
                meta = QualitySyncMeta(id=1)
                db.add(meta)
            meta.ok = False
            meta.message = str(exc)[:500]
            db.commit()
        except Exception:  # noqa: BLE001
            db.rollback()
        return {"ok": False, "error": str(exc)[:300]}
    finally:
        db.close()


def _read(run_fn, running_fn, *args) -> dict:
    """One Verifix read; joined when another is under way, then run again only
    when this one carries a job of its own (a past month to compute)."""
    res = run_fn(*args)
    if res.get("reason") == "not_configured":
        return {"ok": False, "error": "not_configured"}
    if res.get("reason") == "busy":
        _wait_for(running_fn)
        if len(args) > 1 and args[1] is not None:
            res = run_fn(*args)
        else:
            return {"ok": True, "joined": True}
    if res.get("reason") == "busy":
        return {"ok": True, "joined": True}
    return {"ok": bool(res.get("ok")), "error": res.get("error")}


def _work(compute: Optional[date], refreeze: Optional[date], by: str, auto: bool, on_done,
          foreign: Optional[date] = None, month: Optional[date] = None) -> None:
    global _run, _last, _queued
    trigger = f"{'auto' if auto else 'recalc'}:{by}"[:120]
    try:
        audit_m = month or turnover.month_start(turnover.local(turnover.now_aware()).date())
        if compute is not None:
            tv_args = (f"compute:{turnover.ym(compute)}", compute, by)
        else:
            tv_args = (trigger, None, None)

        def directory() -> dict:
            tv = _read(turnover_sync.run_read, turnover_sync.running, *tv_args)
            if refreeze is not None and tv.get("ok"):
                tv = {**tv, **_refreeze(refreeze, by)}
            return tv

        # The four sources write tables of their own and meet only when the
        # board is built, after all of them (`on_done`) — so they are read side
        # by side and the run lasts as long as its slowest read (the HR
        # journals, ~28 s), not the sum (the directory and the journals one
        # after the other took ~44 s). The pool's exit waits for every one.
        with ThreadPoolExecutor(max_workers=4, thread_name_prefix="kpi-recalc") as pool:
            pool.submit(_step, "quality", _quality)
            pool.submit(_step, "audit", lambda: _audit(audit_m, by, auto))
            pool.submit(_step, "turnover", directory)
            pool.submit(_step, "compliance", lambda: _read(category_sync.run_read, category_sync.running, trigger))
        if foreign is not None:   # only over a good pull: a failed one keeps the copy
            with _lock:
                qs = dict(((_run or {}).get("steps") or {}).get("quality") or {})
            if qs.get("ok"):
                _set("quality", {**qs, **_freeze_foreign(foreign)})
    except Exception:  # noqa: BLE001
        log.exception("kpi-recalc: run failed")
    finally:
        if on_done is not None:
            try:
                on_done()
            except Exception:  # noqa: BLE001
                log.exception("kpi-recalc: on_done failed")
        with _lock:
            if _run is not None:
                _run["finished_at"] = _now()
            _last, _run = _run, None
            nxt, _queued = _queued, None
        if nxt is not None:
            _start_queued(*nxt)


def _start_queued(month, by, on_done) -> None:
    db = SessionLocal()
    try:
        start(db, month=month, by=by, auto=False, on_done=on_done)
    except Exception:  # noqa: BLE001
        log.exception("kpi-recalc: the queued press failed to start")
    finally:
        db.close()
