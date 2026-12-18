"""The Google-sheet read behind «Brak» (`services/brak.py`, `/brak`).

The quality department's «Отчет по браку» workbook is filled by a Telegram
form (`@safia_forma_brakBot`): one row of its first tab per written-off
product — who filed it and when, the cell and its brigadir, the product, how
much, why, who is named for it, what was done with it and what it cost. The
platform keeps a COPY of those rows in `brak_records`, replaced WHOLE by every
complete read, in one transaction; the sheet stays the place the rows are
written and corrected.

It is `services/ontime_sync.py`'s mechanism, on purpose — one way of reading a
sheet on this platform:

- the sheet is THE `SheetSource` named «brak», set on the admin «Ma'lumotlar»
  tab and shared (as Viewer) with the platform's Google service account;
- columns are found by their HEADER text (`brak_parse.find_columns`), values
  are read UNFORMATTED, in row chunks, on a thread of its own;
- every two hours from 07:40 to 23:40 Tashkent, ~5 minutes after a boot whose
  last good read is older than two hours, and on an admin's button;
- a read that finds no rows writes NOTHING: the page goes on showing the last
  good read and says the newest one failed;
- a read holds a Postgres advisory lock on a connection of its own, so a row
  left open by a worker a deploy retired is told apart from a read still going.

What a row becomes is `brak_parse`'s business; this module only moves rows.
The money is the sheet's own «Реальная стоимость» — a row the sheet has not
priced stays unpriced here (`cost` NULL), never estimated.
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import delete, text

from app.database import SessionLocal, engine
from app.models import BrakRead, BrakRecord, SheetSource
from app.services import brak_parse as bp
from app.services.latin_code import latin_code
from app.services.ontime_sync import PAUSE_S, SheetError, _call, _col, _find_tab
from app import test_world

log = logging.getLogger(__name__)

SOURCE = "brak"
TAB = "Responses"
CHUNK = 15_000              # rows per Sheets request — the tab is ~45 columns wide
MAX_ROWS = 1_000_000
INSERT_BATCH = 5_000
BOOT_DELAY_S = 300
BOOT_IF_OLDER = timedelta(hours=2)
SCHEDULE_HOURS = "7-23/2"   # Tashkent; minute 40 (the on-time read takes :20)
SCHEDULE_MINUTE = 40
STALE_RUNNING = timedelta(minutes=30)
INTERRUPTED = "interrupted"

_lock = threading.Lock()
_READ_LOCK_KEY = 8_140_573_112_020_604   # ontime's key + 1; must not collide app-wide
_NO_LOCK = object()


def now_aware() -> datetime:
    return datetime.now(timezone.utc)


def sheet_id(db) -> Optional[str]:
    src = db.query(SheetSource).filter(SheetSource.name == SOURCE).first()
    sid = (src.sheet_id or "").strip() if src else ""
    return sid or None


def last_read(db, ok_only: bool = False) -> Optional[BrakRead]:
    q = db.query(BrakRead)
    if ok_only:
        q = q.filter(BrakRead.ok.is_(True))
    return q.order_by(BrakRead.id.desc()).first()


# ── one read at a time, across processes ─────────────────────────────────────

def _claim():
    """The read lock: the Connection holding it, None when a read is already
    running somewhere, `_NO_LOCK` off Postgres."""
    if engine.dialect.name != "postgresql":
        return _NO_LOCK
    try:
        conn = engine.connect()
    except Exception:  # noqa: BLE001
        log.exception("brak: no connection to claim the read lock on")
        return None
    try:
        got = bool(conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": _READ_LOCK_KEY}).scalar())
        conn.commit()
    except Exception:  # noqa: BLE001
        log.exception("brak: could not ask for the read lock")
        got = False
    if got:
        return conn
    conn.close()
    return None


def _release(conn) -> None:
    if conn is None or conn is _NO_LOCK:
        return
    try:
        released = conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": _READ_LOCK_KEY}).scalar()
        conn.commit()
        if released:
            conn.close()
            return
    except Exception:  # noqa: BLE001
        log.debug("brak: read unlock failed", exc_info=True)
    try:
        conn.invalidate()
    except Exception:  # noqa: BLE001
        pass


def _lock_held(db) -> Optional[bool]:
    """Is a read holding the lock right now (any process)? None off Postgres."""
    if engine.dialect.name != "postgresql":
        return None
    k = _READ_LOCK_KEY
    try:
        return bool(db.execute(text(
            "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND granted "
            "AND classid = :hi AND objid = :lo AND objsubid = 1)"),
            {"hi": k >> 32, "lo": k & 0xFFFFFFFF}).scalar())
    except Exception:  # noqa: BLE001
        log.debug("brak: could not look at the read lock", exc_info=True)
        return None


def running(db) -> bool:
    rd = last_read(db)
    if rd is None or rd.finished_at is not None or rd.started_at is None:
        return False
    started = rd.started_at
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    if now_aware() - started >= STALE_RUNNING:
        return False
    held = _lock_held(db)
    return True if held is None else held


def close_interrupted(db) -> int:
    """Close every open read no live read holds the lock for — one a restart
    cut off — as failed. Returns how many."""
    if _lock_held(db) is not False:
        return 0
    rows = db.query(BrakRead).filter(BrakRead.finished_at.is_(None)).all()
    for r in rows:
        r.finished_at = now_aware()
        r.ok = False
        r.error = f"{INTERRUPTED}: the server restarted during the read"
    if rows:
        db.commit()
        log.warning("brak: closed %s read(s) a restart cut off", len(rows))
    return len(rows)


def _read_out(rd: Optional[BrakRead]) -> Optional[dict]:
    if rd is None:
        return None
    return {
        "started_at": rd.started_at.isoformat() if rd.started_at else None,
        "finished_at": rd.finished_at.isoformat() if rd.finished_at else None,
        "trigger": rd.trigger,
        "ok": rd.ok,
        "error": rd.error,
        "rows": rd.rows,
        "first_day": rd.first_day.isoformat() if rd.first_day else None,
        "last_day": rd.last_day.isoformat() if rd.last_day else None,
        "notes": rd.notes or {},
    }


def read_state(db) -> dict:
    """What the page says about the data under it."""
    return {
        "configured": sheet_id(db) is not None,
        "running": running(db),
        "last": _read_out(last_read(db)),
        "ok": _read_out(last_read(db, ok_only=True)),
    }


# ── the sheet ────────────────────────────────────────────────────────────────

def _worksheet(sh):
    try:
        return _find_tab(sh, TAB)
    except SheetError:
        return sh.get_worksheet(0)      # a copy somebody renamed: the form's tab is the first one


def row_to_record(cells: list, cols: dict[str, int], sheet_row: int) -> Optional[dict]:
    """One sheet row → one `brak_records` mapping, or None for a row that is
    not a record (no filing date or no product — the grid's empty tail)."""
    def at(field: str):
        i = cols.get(field)
        return cells[i] if i is not None and i < len(cells) else None

    day, secs = bp.parse_stamp(at("stamp"))
    product = bp.clean(at("product"))
    if day is None or not product:
        return None
    code = bp.clean(at("cell"))
    reporter = " ".join(p for p in (bp.clean(at("first")), bp.clean(at("last"))) if p)
    cost = bp.parse_num(at("cost"))
    return {
        "sheet_row": sheet_row,
        "ext_id": bp.clean(at("ext_id"))[:40] or None,
        "day": day,
        "secs": secs,
        "reporter": reporter[:160] or None,
        "direction": bp.clean(at("direction"))[:80] or None,
        "branch": bp.clean(at("branch"))[:160] or None,
        "cell_code": (latin_code(code) or "")[:40] or None,
        "brigadir": bp.clean(at("brigadir"))[:160] or None,
        "product": product[:300],
        "sap_code": bp.clean(at("sap"))[:40] or None,
        "batch_no": bp.clean(at("batch_no"))[:80] or None,
        "batch_qty": bp.parse_num(at("batch_qty")),
        "unit": bp.norm_unit(at("unit"))[:20] or None,
        "price": bp.parse_num(at("price")),
        "qty": bp.parse_num(at("qty")),
        "real_price": bp.parse_num(at("real_price")),
        "cost": cost if cost is not None and cost >= 0 else None,
        "made_on": bp.parse_day(at("made_on")),
        "best_before": bp.parse_day(at("best_before")),
        "reason": bp.clean(at("reason"))[:1000] or None,
        "category": bp.norm_category(at("category")) or None,
        "guilty": bp.clean(at("guilty"))[:500] or None,
        "decision": bp.norm_decision(at("decision")),
        "decision_raw": bp.clean(at("decision"))[:300] or None,
        "paid_by": bp.norm_paid(at("paid")),
    }


def read_rows(ws, notes: dict) -> list[dict]:
    """Every record of the tab. Raises `SheetError` when the tab is not the
    defect form (its key columns are missing)."""
    header = _call(ws.row_values, 1) or []
    cols = bp.find_columns(header)
    missing = [f for f in bp.REQUIRED if f not in cols]
    if missing:
        raise SheetError("no_columns", ", ".join(missing))
    notes["columns"] = len(cols)
    notes["missing_columns"] = sorted(f for f in bp._COLUMNS if f not in cols)
    width = max(cols.values())
    last = min(ws.row_count or MAX_ROWS, MAX_ROWS)
    out: list[dict] = []
    skipped = 0
    start = 2
    while start <= last:
        end = min(start + CHUNK - 1, last)
        vals = _call(ws.get, f"A{start}:{_col(width)}{end}",
                     value_render_option="UNFORMATTED_VALUE", date_time_render_option="SERIAL_NUMBER")
        rows = list(vals or [])
        if not rows:
            break
        for off, cells in enumerate(rows):
            if not cells:
                continue
            rec = row_to_record(cells, cols, start + off)
            if rec is None:
                skipped += 1
            else:
                out.append(rec)
        if len(rows) < end - start + 1:
            break
        start = end + 1
        time.sleep(PAUSE_S)
    notes["skipped_rows"] = skipped
    return out


# ── a read ───────────────────────────────────────────────────────────────────

def run_read(trigger: str) -> dict:
    """One complete read. Refuses while another read runs (this process or a
    second copy during a deploy). Never raises."""
    if not _lock.acquire(blocking=False):
        return {"started": False, "reason": "busy"}
    held = _claim()
    if held is None:
        _lock.release()
        return {"started": False, "reason": "busy"}
    db = SessionLocal()
    rd = None
    try:
        if held is _NO_LOCK and running(db):
            return {"started": False, "reason": "busy"}
        close_interrupted(db)       # this read holds the lock: any open row is a dead one
        sid = sheet_id(db)
        if not sid:
            return {"started": False, "reason": "not_configured"}
        rd = BrakRead(started_at=now_aware(), trigger=trigger[:120])
        db.add(rd)
        db.commit()
        rd_id = rd.id

        from app.services.sheets_reader import _reset_client, get_client
        notes: dict = {}
        try:
            sh = _call(get_client().open_by_key, sid)
            rows = read_rows(_worksheet(sh), notes)
        except Exception:
            _reset_client()
            raise
        if not rows:
            raise SheetError("no_rows", TAB)

        notes["unusual"] = bp.mark_unusual(rows)
        notes["unpriced"] = sum(1 for r in rows if r["cost"] is None)
        first: Optional[date] = min(r["day"] for r in rows)
        last: Optional[date] = max(r["day"] for r in rows)

        db.execute(delete(BrakRecord))
        for i in range(0, len(rows), INSERT_BATCH):
            db.bulk_insert_mappings(BrakRecord, rows[i:i + INSERT_BATCH])
        row = db.get(BrakRead, rd_id)
        row.finished_at = now_aware()
        row.ok = True
        row.rows = len(rows)
        row.first_day = first
        row.last_day = last
        row.notes = notes
        db.commit()

        from app.services import action_log
        action_log.record_system("sync_export", "sync.brak_read", db=None, details=[
            ("trigger", trigger), ("rows", len(rows)), ("days", f"{first} … {last}"),
            ("unusual", notes["unusual"]), ("unpriced", notes["unpriced"]),
        ])
        log.info("brak: read %s records (%s … %s)", len(rows), first, last)
        return {"started": True, "ok": True, "rows": len(rows)}
    except SheetError as exc:
        db.rollback()
        _fail(db, rd, exc.code + (f": {exc.detail}" if exc.detail else ""))
        return {"started": True, "ok": False, "error": exc.code}
    except Exception as exc:  # noqa: BLE001 — a background read must report, never die silently
        db.rollback()
        log.exception("brak: read failed")
        _fail(db, rd, f"{type(exc).__name__}: {exc}"[:500])
        return {"started": True, "ok": False, "error": "error"}
    finally:
        db.close()
        _release(held)
        _lock.release()


def _fail(db, rd: Optional[BrakRead], error: str) -> None:
    if rd is None:
        return
    try:
        row = db.get(BrakRead, rd.id)
        if row is not None:
            row.finished_at = now_aware()
            row.ok = False
            row.error = (error or "error")[:500]
            db.commit()
    except Exception:  # noqa: BLE001
        db.rollback()
        log.exception("brak: could not record the failed read")


def start_read(trigger: str) -> bool:
    """The admin's button: a read on a thread of its own."""
    if test_world.mode() == test_world.TEST:   # the test world reads no outside source (docs/test-profiles.md)
        return False
    if _lock.locked():
        return False
    threading.Thread(target=run_read, args=(trigger,), name="brak-read", daemon=True).start()
    return True


def _boot() -> None:
    db = SessionLocal()
    try:
        if not sheet_id(db):
            log.info("brak: no sheet configured — no boot read")
            return
        ok = last_read(db, ok_only=True)
        fin = ok.finished_at if ok else None
        if fin is not None and fin.tzinfo is None:
            fin = fin.replace(tzinfo=timezone.utc)
        cut = close_interrupted(db)
        due = fin is None or now_aware() - fin > BOOT_IF_OLDER or cut > 0
    finally:
        db.close()
    if due:
        run_read("boot")


def _scheduled() -> None:
    db = SessionLocal()
    try:
        ok = sheet_id(db) is not None
    finally:
        db.close()
    if ok:
        run_read("schedule")


def register_jobs() -> None:
    """Every two hours 07:40 → 23:40 Tashkent, and a catch-up read after boot
    when the last good one is older than two hours. Mirrored in
    passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler, schedule_at
        get_scheduler().add_job(
            _scheduled,
            trigger=CronTrigger(hour=SCHEDULE_HOURS, minute=SCHEDULE_MINUTE, timezone=SCHEDULER_TZ),
            id="brak-read", replace_existing=True)
        schedule_at("brak-boot", datetime.now(timezone.utc) + timedelta(seconds=BOOT_DELAY_S), _boot)
        log.info("brak: jobs registered (every 2 h from 07:40)")
    except Exception:  # noqa: BLE001
        log.exception("brak: could not register the jobs")
