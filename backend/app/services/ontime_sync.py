"""The read behind «O'z vaqtida yetkazish» (`services/ontime.py`).

FROM 2026-12-19 orders and receipts come from the database tables
`public.on_time_requests` and `public.shipment` («the database tables» below);
the sheet supplies only «заход» and «свод». What follows describes the sheet
the page was first built on; its orders and receipts are kept as history.

The logistics team keeps an «on time report» workbook: every day somebody pastes
the stores' SAP orders into «заявки» and the factory's SAP production receipts
into «поставка», and the «свод» tabs work out, per product and shipping wave,
how much of what was ordered was produced inside that wave's time window
(«заход»). The summary tabs only fill a day somebody typed into their header,
so the platform reads the RAW tabs and applies the formula itself — every day
the raw tabs hold is counted (the operator's call, 2026-10-20).

What is kept, replaced WHOLE by every complete read, in one transaction:

- `ontime_demand`   — Σ ordered quantity per order day × material × wave;
- `ontime_receipts` — Σ received quantity per entry day × second × material;
- `ontime_materials`— each material's name and group;
- `ontime_windows`  — each group's wave windows (start / end of the day);
- `ontime_tracked`  — the «свод» list: the product × wave rows the sheet
                      measures, each with the group «свод» files it under.
                      The page counts exactly these (2026-11-03 — counting
                      every ordered product made every figure differ).

Columns are found by their HEADER text (row 1), never by letter, so a column
the team inserts or moves does not break the read. Values are read UNFORMATTED:
a real date arrives as a serial number, a pasted one as text, and both parse.

The sheet is THE `SheetSource` named «ontime», set on the admin «Ma'lumotlar»
tab and shared (as Viewer) with the platform's Google service account. Read in
row chunks, paced under the Sheets API's per-minute quota, on a thread of its
own — every two hours from 07:20 to 23:20 Tashkent, ~4 minutes after a boot
whose last good read is older than two hours, and on an admin's button. A read
that finds no orders or no windows writes NOTHING: the page goes on showing the
last good read, and says the newest one failed.
"""
from __future__ import annotations

import logging
import re
import threading
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import delete, text

from app.database import SessionLocal, engine
from app.models import (
    OntimeDemand, OntimeMaterial, OntimeRead, OntimeReceipt, OntimeTracked, OntimeWindow,
    SheetSource,
)
from app import test_world

log = logging.getLogger(__name__)

SOURCE = "ontime"
TAB_ORDERS = "заявки"
TAB_RECEIPTS = "поставка"
TAB_WAVES = "заход"
TAB_SVOD = "свод"

CHUNK = 40_000              # rows per Sheets request (~5 MB of JSON for «заявки»)
PAUSE_S = 1.2               # between requests: the API allows 60 reads/min per user
MAX_ROWS = 3_000_000        # a hard stop, far above the 1.2 M rows the sheet holds
BOOT_DELAY_S = 240
BOOT_IF_OLDER = timedelta(hours=2)
SCHEDULE_HOURS = "7-23/2"   # Tashkent; minute 20
SCHEDULE_MINUTE = 20
STALE_RUNNING = timedelta(minutes=30)
MAX_WAVE = 9

_lock = threading.Lock()

# A read holds this Postgres advisory lock on a connection of its own for as
# long as it runs. A deploy that retires the worker mid-read kills the thread
# AND the connection, so Postgres drops the lock at once — which is how an open
# `ontime_reads` row is told apart from a read still going (2026-11-03: reads
# cut off at 17:20 on 2 and 3 Nov kept «reading…» up for 30 minutes and lost
# that read). Off Postgres, the 30-minute rule alone answers.
_READ_LOCK_KEY = 8_140_573_112_020_603   # arbitrary, must not collide app-wide
_NO_LOCK = object()
INTERRUPTED = "interrupted"


# ── when a read last happened ────────────────────────────────────────────────

def now_aware() -> datetime:
    return datetime.now(timezone.utc)


def sheet_id(db) -> Optional[str]:
    src = db.query(SheetSource).filter(SheetSource.name == SOURCE).first()
    sid = (src.sheet_id or "").strip() if src else ""
    return sid or None


def last_read(db, ok_only: bool = False) -> Optional[OntimeRead]:
    q = db.query(OntimeRead)
    if ok_only:
        q = q.filter(OntimeRead.ok.is_(True))
    return q.order_by(OntimeRead.id.desc()).first()


def _claim():
    """The read lock: the Connection holding it, None when a read is already
    running somewhere (this copy or another), `_NO_LOCK` off Postgres."""
    if engine.dialect.name != "postgresql":
        return _NO_LOCK
    try:
        conn = engine.connect()
    except Exception:  # noqa: BLE001
        log.exception("ontime: no connection to claim the read lock on")
        return None
    try:
        got = bool(conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": _READ_LOCK_KEY}).scalar())
        conn.commit()
    except Exception:  # noqa: BLE001
        log.exception("ontime: could not ask for the read lock")
        got = False
    if got:
        return conn
    conn.close()
    return None


def _release(conn) -> None:
    """Let go of the lock ON THE CONNECTION THAT TOOK IT; a connection that
    cannot be shown to have released it is discarded, never pooled."""
    if conn is None or conn is _NO_LOCK:
        return
    try:
        released = conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": _READ_LOCK_KEY}).scalar()
        conn.commit()
        if released:
            conn.close()
            return
    except Exception:  # noqa: BLE001
        log.debug("ontime: read unlock failed", exc_info=True)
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
        log.debug("ontime: could not look at the read lock", exc_info=True)
        return None


def running(db) -> bool:
    """A read in progress (here or in the other copy during a deploy). A row
    left open by a process that died is not a read in progress: its lock went
    with its connection."""
    rd = last_read(db)
    if rd is None or rd.finished_at is not None:
        return False
    started = rd.started_at
    if started is None:
        return False
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    if now_aware() - started >= STALE_RUNNING:
        return False
    held = _lock_held(db)
    return True if held is None else held


def close_interrupted(db) -> int:
    """Close every open read no live read holds the lock for — a read a
    restart cut off — as failed («interrupted»). Returns how many."""
    if _lock_held(db) is not False:
        return 0
    rows = db.query(OntimeRead).filter(OntimeRead.finished_at.is_(None)).all()
    for r in rows:
        r.finished_at = now_aware()
        r.ok = False
        r.error = f"{INTERRUPTED}: the server restarted during the read"
    if rows:
        db.commit()
        log.warning("ontime: closed %s read(s) a restart cut off", len(rows))
    return len(rows)


def read_state(db) -> dict:
    """What the page says about the data under it."""
    rd = last_read(db)
    ok = last_read(db, ok_only=True)
    return {
        "configured": True,          # the tables are always there (2026-12-19)
        "sheet": sheet_id(db) is not None,
        "running": running(db),
        "last": _read_out(rd),
        "ok": _read_out(ok),
    }


def _read_out(rd: Optional[OntimeRead]) -> Optional[dict]:
    if rd is None:
        return None
    return {
        "started_at": rd.started_at.isoformat() if rd.started_at else None,
        "finished_at": rd.finished_at.isoformat() if rd.finished_at else None,
        "trigger": rd.trigger,
        "ok": rd.ok,
        "error": rd.error,
        "order_rows": rd.order_rows,
        "receipt_rows": rd.receipt_rows,
        "first_day": rd.first_day.isoformat() if rd.first_day else None,
        "last_day": rd.last_day.isoformat() if rd.last_day else None,
        "notes": rd.notes or {},
    }


# ── parsing the cells ────────────────────────────────────────────────────────

_EPOCH = date(1899, 12, 30)
_DMY = re.compile(r"^\s*(\d{1,2})[.\s/-](\d{1,2})[.\s/-](\d{2,4})\s*$")
_YMD = re.compile(r"^\s*(\d{4})-(\d{1,2})-(\d{1,2})")
_HMS = re.compile(r"^\s*(\d{1,2}):(\d{2})(?::(\d{2}))?")
_WAVE = re.compile(r"(\d+)")


def _norm(s: Any) -> str:
    """A header, folded: «Кол-во в ЕИ ввода» == «Кол-вовЕИввода»."""
    return re.sub(r"[\s.\-_/]+", "", str(s or "")).lower().replace("ё", "е")


def parse_day(v: Any) -> Optional[date]:
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        n = int(v)
        if 20_000 < n < 80_000:        # 1954 … 2119 — a serial, not a stray number
            return _EPOCH + timedelta(days=n)
        return None
    s = str(v).strip()
    m = _DMY.match(s)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if y < 100:
            y += 2000
        try:
            return date(y, mo, d)
        except ValueError:
            return None
    m = _YMD.match(s)
    if m:
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            return None
    return None


def parse_secs(v: Any) -> Optional[int]:
    """A clock as seconds after midnight: a day fraction (0.5 = 12:00), the
    fractional part of a date-time serial, or «4:19:29» / «04:19»."""
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        f = float(v)
        if f < 0:
            return None
        frac = f - int(f) if f >= 1 else f
        return min(86_399, int(round(frac * 86_400)))
    m = _HMS.match(str(v))
    if not m:
        return None
    h, mi, se = int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)
    if h > 24 or mi > 59 or se > 59:
        return None
    return min(86_399, h * 3600 + mi * 60 + se)


def parse_qty(v: Any) -> Optional[float]:
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).replace("\xa0", "").replace(" ", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def parse_wave(v: Any) -> Optional[int]:
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        n = int(v)
    else:
        m = _WAVE.search(str(v))
        if not m:
            return None
        n = int(m.group(1))
    return n if 1 <= n <= MAX_WAVE else None


def _text(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


# ── the sheet ────────────────────────────────────────────────────────────────

class SheetError(Exception):
    """A read that cannot go on — its code is what the page words."""
    def __init__(self, code: str, detail: str = ""):
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code = code
        self.detail = detail


def _col(i: int) -> str:
    """0-based column index → A1 letters."""
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def _find_tab(sh, name: str):
    want = _norm(name)
    for ws in sh.worksheets():
        if _norm(ws.title) == want:
            return ws
    raise SheetError("no_tab", name)


def _call(fn, *a, **kw):
    """One Sheets request, retried through the per-minute quota (429) and a
    transient 5xx — never more than three times."""
    from gspread.exceptions import APIError
    for attempt in range(4):
        try:
            return fn(*a, **kw)
        except APIError as exc:
            code = getattr(getattr(exc, "response", None), "status_code", None)
            if code in (429, 500, 502, 503) and attempt < 3:
                time.sleep(20 * (attempt + 1))
                continue
            if code == 403:
                raise SheetError("forbidden", str(exc)[:200]) from exc
            if code == 404:
                raise SheetError("not_found", str(exc)[:200]) from exc
            raise


def _headers(ws, wanted: dict[str, tuple[str, ...]],
             texts: Optional[dict] = None) -> dict[str, int]:
    """Row 1's columns for the fields named, by header text. A header matches
    when its folded text equals, or starts with, one of the field's names.
    `texts` gets each found field's header as the sheet spells it."""
    row = _call(ws.row_values, 1) or []
    folded = [_norm(h) for h in row]
    out: dict[str, int] = {}
    for field, names in wanted.items():
        for i, h in enumerate(folded):
            if h and any(h == n or h.startswith(n) for n in names):
                out[field] = i
                if texts is not None:
                    texts[field] = _text(row[i])[:60]
                break
    return out


def _chunks(ws, cols: dict[str, int]):
    """The tab's rows from row 2 on, `CHUNK` at a time, as dicts of the fields
    asked for, each chunk with the sheet row its first row sits on (the API
    hands an empty row inside the range back as an empty list, so a row's
    place in the chunk is its sheet row). Stops at the first empty chunk or
    the grid's last row."""
    lo, hi = min(cols.values()), max(cols.values())
    last = min(ws.row_count or MAX_ROWS, MAX_ROWS)
    start = 2
    while start <= last:
        end = min(start + CHUNK - 1, last)
        rng = f"{_col(lo)}{start}:{_col(hi)}{end}"
        vals = _call(ws.get, rng, value_render_option="UNFORMATTED_VALUE",
                     date_time_render_option="SERIAL_NUMBER")
        rows = list(vals or [])
        if not rows:
            return
        out = []
        for r in rows:
            out.append({f: (r[i - lo] if i - lo < len(r) else None) for f, i in cols.items()})
        yield start, out
        if len(rows) < end - start + 1:
            return
        start = end + 1
        time.sleep(PAUSE_S)


class _Skips:
    """The rows one tab's read left out, per reason: how many, WHICH sheet rows
    (consecutive rows folded into ranges, so a thousand rows read as a few
    lines) and a few of the values that stopped them — what the page names
    when it says rows were not read. Ranges past `MAX_RANGES` are counted in
    `rest`, never dropped silently."""
    MAX_RANGES = 150
    MAX_VALUES = 6

    def __init__(self, reasons: tuple[str, ...], field: dict[str, str], texts: dict[str, str]):
        self.n = {k: 0 for k in reasons}
        self.ranges: dict[str, list] = {k: [] for k in reasons}
        self.rest = {k: 0 for k in reasons}
        self.values: dict[str, list] = {k: [] for k in reasons}
        self.column = {k: texts.get(field.get(k, ""), "") for k in reasons}

    def add(self, reason: str, row: int, value: Any = None) -> None:
        self.n[reason] += 1
        rs = self.ranges[reason]
        if rs and rs[-1][1] == row - 1:
            rs[-1][1] = row
        elif len(rs) < self.MAX_RANGES:
            rs.append([row, row])
        else:
            self.rest[reason] += 1
        vs = self.values[reason]
        v = _text(value)[:60]
        if len(vs) < self.MAX_VALUES and v not in vs:
            vs.append(v)

    def counts(self) -> dict:
        return {k: v for k, v in self.n.items() if v}

    def detail(self, tab: str, read: int) -> dict:
        return {"tab": tab, "rows_read": read, "reasons": {
            k: {"n": self.n[k], "column": self.column[k], "rows": self.ranges[k],
                "rest": self.rest[k], "values": self.values[k]}
            for k in self.n if self.n[k]}}


def _other_cells(r: dict, but: str) -> str:
    """A row whose key cell is empty, as what it does hold — «Итого · 1234»."""
    return " · ".join(_text(v) for f, v in r.items() if f != but and v not in (None, ""))


ORDER_COLS = {
    "day": ("датадокумента",),
    "material": ("материал",),
    "name": ("краткийтекст", "краткийтекстматериала"),
    "group": ("группаматериалов",),
    "qty": ("количествозаказа", "количествовзаказе", "колвозаказа"),
    "wave": ("заход",),
    "store": ("завод",),
}
RECEIPT_COLS = {
    "material": ("материал",),
    "name": ("названиематериала", "краткийтекст"),
    "qty": ("колвовеиввода", "колвов", "количество"),
    "day": ("датаввода",),
    "time": ("времяввода",),
}


def read_orders(ws, notes: dict) -> tuple[dict, dict, int, Optional[date], Optional[date]]:
    texts: dict = {}
    cols = _headers(ws, ORDER_COLS, texts)
    missing = [f for f in ("day", "material", "qty", "wave") if f not in cols]
    if missing:
        raise SheetError("no_columns", f"{TAB_ORDERS}: {', '.join(missing)}")
    demand: dict[tuple, list] = {}
    mats: dict[str, tuple[str, str]] = {}
    rows = 0
    skip = _Skips(("no_material", "no_day", "no_qty", "no_store", "no_wave"),
                  {"no_material": "material", "no_day": "day", "no_qty": "qty",
                   "no_store": "store", "no_wave": "wave"}, texts)
    first = last = None
    for start, chunk in _chunks(ws, cols):
        for i, r in enumerate(chunk):
            row = start + i
            mat = _text(r.get("material"))
            if not mat:
                if any(v not in (None, "") for v in r.values()):
                    skip.add("no_material", row, _other_cells(r, "material"))
                continue
            rows += 1
            d = parse_day(r.get("day"))
            if d is None:
                skip.add("no_day", row, r.get("day"))
                continue
            q = parse_qty(r.get("qty"))
            if q is None:
                skip.add("no_qty", row, r.get("qty"))
                continue
            w = parse_wave(r.get("wave"))
            if w is None:
                raw = r.get("wave")
                if isinstance(raw, str) and ("#N/A" in raw or "VLOOKUP" in raw.upper()):
                    # «заявки» L looks the store («Завод») up in «заход» A:C;
                    # a store missing there leaves #N/A — the sheet's own
                    # SUMIFS skips the row too. Named by its store.
                    skip.add("no_store", row, r.get("store") or _store_of(raw))
                else:
                    skip.add("no_wave", row, raw)
                continue
            grp = _text(r.get("group"))
            name = _text(r.get("name"))
            k = (d, mat, w)
            a = demand.get(k)
            if a is None:
                demand[k] = [q, 1, grp]
            else:
                a[0] += q
                a[1] += 1
                if not a[2] and grp:
                    a[2] = grp
            if name or grp:
                old = mats.get(mat)
                mats[mat] = (name or (old[0] if old else ""), grp or (old[1] if old else ""))
            first = d if first is None or d < first else first
            last = d if last is None or d > last else last
    notes["orders_skipped"] = skip.counts()
    notes.setdefault("skipped_rows", {})["orders"] = skip.detail(ws.title, rows)
    return demand, mats, rows, first, last


_STORE_IN_ERROR = re.compile(r"value '([^']+)'")


def _store_of(err: str) -> str:
    m = _STORE_IN_ERROR.search(err or "")
    return m.group(1) if m else ""


def read_tracked(ws, notes: dict) -> list[dict]:
    """«свод» A:D from row 4 — material · name · group · wave («№ 1»): the
    product × wave rows the sheet measures. A pair written twice keeps its
    FIRST row (the sheet computes both, the page counts the pair once)."""
    last = min(ws.row_count or 2000, 20_000)
    vals = _call(ws.get, f"A4:D{last}", value_render_option="UNFORMATTED_VALUE",
                 date_time_render_option="SERIAL_NUMBER") or []
    out: list[dict] = []
    seen: set = set()
    dup: list[str] = []
    for i, r in enumerate(vals, start=4):
        r = list(r) + [None] * (4 - len(r))
        mat = _text(r[0])
        w = parse_wave(r[3]) if r[3] not in (None, "") else None
        if not mat or w is None:
            continue
        if (mat, w) in seen:
            dup.append(f"{mat} № {w} ({i})")
            continue
        seen.add((mat, w))
        out.append({"material": mat, "wave": w, "grp": _text(r[2]) or None, "pos": i})
    notes["tracked_rows"] = len(out)
    if dup:
        notes["tracked_duplicate"] = dup[:20]
    return out


def read_receipts(ws, notes: dict, mats: dict) -> tuple[dict, int]:
    texts: dict = {}
    cols = _headers(ws, RECEIPT_COLS, texts)
    missing = [f for f in ("material", "qty", "day", "time") if f not in cols]
    if missing:
        raise SheetError("no_columns", f"{TAB_RECEIPTS}: {', '.join(missing)}")
    rec: dict[tuple, float] = {}
    rows = 0
    skip = _Skips(("no_material", "no_day", "no_time", "no_qty"),
                  {"no_material": "material", "no_day": "day", "no_time": "time", "no_qty": "qty"}, texts)
    for start, chunk in _chunks(ws, cols):
        for i, r in enumerate(chunk):
            row = start + i
            mat = _text(r.get("material"))
            if not mat:
                if any(v not in (None, "") for v in r.values()):
                    skip.add("no_material", row, _other_cells(r, "material"))
                continue
            rows += 1
            d = parse_day(r.get("day"))
            if d is None:
                skip.add("no_day", row, r.get("day"))
                continue
            s = parse_secs(r.get("time"))
            if s is None:
                skip.add("no_time", row, r.get("time"))
                continue
            q = parse_qty(r.get("qty"))
            if q is None:
                skip.add("no_qty", row, r.get("qty"))
                continue
            k = (d, s, mat)
            rec[k] = rec.get(k, 0.0) + q
            name = _text(r.get("name"))
            if name and mat not in mats:
                mats[mat] = (name, "")
    notes["receipts_skipped"] = skip.counts()
    notes.setdefault("skipped_rows", {})["receipts"] = skip.detail(ws.title, rows)
    return rec, rows


def read_windows(ws, notes: dict) -> list[dict]:
    """«заход» F:I — group · wave · start · end, one row each. The small table
    above them (пирог / сдоба / … with bare clocks) names no wave and is not a
    window, so it falls out on its own. A group-wave written twice keeps its
    FIRST row (the sheet's SUMIFS would have added the two clocks together)."""
    vals = _call(ws.get, "F1:I600", value_render_option="UNFORMATTED_VALUE",
                 date_time_render_option="SERIAL_NUMBER") or []
    out: list[dict] = []
    seen: set = set()
    dup: list[str] = []
    for i, r in enumerate(vals, start=1):
        r = list(r) + [None] * (4 - len(r))
        grp = _text(r[0])
        w = parse_wave(r[1]) if isinstance(r[1], str) and "№" in r[1] else None
        s, e = parse_secs(r[2]), parse_secs(r[3])
        if not grp or w is None or s is None or e is None:
            continue
        key = (grp.casefold(), w)
        if key in seen:
            dup.append(f"{grp} № {w}")
            continue
        seen.add(key)
        out.append({"grp": grp, "wave": w, "start_s": s, "end_s": e, "pos": i})
    if dup:
        notes["windows_duplicate"] = dup[:20]
    return out


# ── the database tables (from 2026-12-19) ────────────────────────────────────
#
# The analysts load SAP's orders and receipts into two tables of the platform's
# own database (forwarded by Akhmadjon A on 2026-12-14): `public.on_time_requests`
# — the stores' orders, «заявки»'s columns — and `public.shipment` — the
# factory's production receipts, «поставка»'s. The sheet stopped at 17 Nov 2026,
# so from 2026-12-19 orders and receipts are read from these tables, every
# day they hold; days before a table's first day keep what the sheet read
# stored (2025-02-10 → 2026-11-17), so the history stays. The sheet is still
# read for its two small settings tabs — «заход» (the wave windows) and «свод»
# (what is counted) — which the tables do not carry; when it cannot be read,
# the windows and the list stored by the last read stay in force.

T_ORDERS = "public.on_time_requests"
T_RECEIPTS = "public.shipment"

SQL_ORDERS = f"""
    SELECT document_date AS d, material_number AS m, type AS w,
           sum(order_quantity) AS q, count(*) AS n, max(short_text) AS name
    FROM {T_ORDERS}
    WHERE material_number IS NOT NULL AND document_date IS NOT NULL
    GROUP BY 1, 2, 3"""
# A receipt's day is its entry day «Дата ввода» = `date`; its clock `time`.
# Only SAP movement 101 (a production receipt) — what «поставка» held.
SQL_RECEIPTS = f"""
    SELECT date AS d, time AS t, dish_code AS m, sum(unit) AS q, count(*) AS n
    FROM {T_RECEIPTS}
    WHERE dish_code IS NOT NULL AND date IS NOT NULL
      AND (vid IS NULL OR vid = '101')
    GROUP BY 1, 2, 3"""
SQL_RECEIPT_SKIPS = f"""
    SELECT count(*) FILTER (WHERE dish_code IS NULL) AS no_material,
           count(*) FILTER (WHERE dish_code IS NOT NULL AND date IS NULL) AS no_day,
           count(*) FILTER (WHERE dish_code IS NOT NULL AND date IS NOT NULL
                            AND time IS NULL AND (vid IS NULL OR vid = '101')) AS no_time,
           count(*) FILTER (WHERE vid IS NOT NULL AND vid <> '101') AS other_movement
    FROM {T_RECEIPTS}"""


def _secs_of(t: Any) -> Optional[int]:
    if t is None:
        return None
    if hasattr(t, "hour"):
        return min(86_399, t.hour * 3600 + t.minute * 60 + t.second)
    return parse_secs(t)


def read_tables(db, notes: dict) -> tuple[dict, dict, int, Optional[date], dict, int, Optional[date]]:
    """Orders and receipts out of the two tables, in the shapes the sheet's
    read produced: demand {(day, material, wave): [qty, lines, grp]},
    material names, receipts {(day, sec, material): qty}. Each table's first
    day comes back too — the day from which it replaces the stored sheet."""
    try:
        orders = db.execute(text(SQL_ORDERS)).all()
        receipts = db.execute(text(SQL_RECEIPTS)).all()
        rskip = db.execute(text(SQL_RECEIPT_SKIPS)).mappings().first() or {}
    except Exception as exc:  # noqa: BLE001 — a missing table is the page's to word
        db.rollback()
        raise SheetError("no_table", f"{type(exc).__name__}: {exc}"[:200]) from exc

    demand: dict[tuple, list] = {}
    names: dict[str, str] = {}
    o_rows = 0
    o_first = None
    bad_wave: dict[str, int] = {}
    for d, m, w_raw, q, n, name in orders:
        mat = _text(m)
        n = int(n or 0)
        w = parse_wave(w_raw)
        if w is None:
            k = _text(w_raw) or "—"
            bad_wave[k] = bad_wave.get(k, 0) + n
            continue
        if q is None:
            continue
        o_rows += n
        a = demand.get((d, mat, w))
        if a is None:
            demand[(d, mat, w)] = [float(q), n, ""]
        else:
            a[0] += float(q)
            a[1] += n
        if name and mat not in names:
            names[mat] = _text(name)
        o_first = d if o_first is None or d < o_first else o_first

    rec: dict[tuple, float] = {}
    r_rows = 0
    r_first = None
    for d, t, m, q, n in receipts:
        s = _secs_of(t)
        if s is None or q is None:
            continue
        mat = _text(m)
        k = (d, s, mat)
        rec[k] = rec.get(k, 0.0) + float(q)
        r_rows += int(n or 0)
        r_first = d if r_first is None or d < r_first else r_first

    notes["source"] = "db"
    notes["tables"] = {"orders": T_ORDERS, "receipts": T_RECEIPTS}
    if bad_wave:
        notes["orders_skipped"] = {"no_wave": sum(bad_wave.values())}
        notes["orders_bad_wave"] = dict(sorted(bad_wave.items(), key=lambda kv: -kv[1])[:10])
    rs = {k: int(v or 0) for k, v in dict(rskip).items() if v}
    if rs:
        notes["receipts_skipped"] = {k: v for k, v in rs.items() if k != "other_movement"}
        if rs.get("other_movement"):
            notes["receipts_other_movement"] = rs["other_movement"]
    return demand, names, o_rows, o_first, rec, r_rows, r_first


def _sheet_settings(db, notes: dict) -> tuple[Optional[list], Optional[list]]:
    """«заход» windows and the «свод» list from the sheet, when one is
    connected and readable; (None, None) means: keep the stored ones."""
    sid = sheet_id(db)
    if not sid:
        notes["settings"] = "stored"
        return None, None
    from app.services.sheets_reader import _reset_client, get_client
    try:
        sh = _call(get_client().open_by_key, sid)
        windows = read_windows(_find_tab(sh, TAB_WAVES), notes)
        if not windows:
            raise SheetError("no_windows", TAB_WAVES)
        try:
            tracked = read_tracked(_find_tab(sh, TAB_SVOD), notes)
        except SheetError as exc:
            if exc.code != "no_tab":
                raise
            tracked = []
        notes["settings"] = "sheet"
        return windows, tracked
    except Exception as exc:  # noqa: BLE001 — the stored settings carry on
        _reset_client()
        log.warning("ontime: sheet settings not read, stored ones kept: %s", exc)
        notes["settings"] = "stored"
        notes["settings_error"] = (getattr(exc, "code", None) or type(exc).__name__)[:60]
        return None, None


# ── one read ─────────────────────────────────────────────────────────────────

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
        rd = OntimeRead(started_at=now_aware(), trigger=trigger[:120])
        db.add(rd)
        db.commit()
        rd_id = rd.id

        notes: dict = {}
        windows, tracked = _sheet_settings(db, notes)
        if windows is None and db.query(OntimeWindow.id).first() is None:
            raise SheetError("no_windows", TAB_WAVES)
        if tracked is not None and not tracked:
            notes["tracked_missing"] = True
        elif tracked is None and db.query(OntimeTracked.id).first() is None:
            notes["tracked_missing"] = True

        demand, names, order_rows, o_first, rec, receipt_rows, r_first = read_tables(db, notes)
        if not demand or o_first is None:
            raise SheetError("no_orders", T_ORDERS)
        if r_first is None:
            r_first = o_first
        notes["tables_from"] = {"orders": o_first.isoformat(), "receipts": r_first.isoformat()}

        # A material's group stays the sheet's (the tables carry none); the
        # demand row takes it so `not_tracked` notes still name a group.
        known = {m.material: m for m in db.query(OntimeMaterial).all()}
        for k, a in demand.items():
            mrow = known.get(k[1])
            if mrow is not None and mrow.grp:
                a[2] = mrow.grp

        # The tables replace the stored sheet rows from their own first day on.
        db.execute(delete(OntimeDemand).where(OntimeDemand.day >= o_first))
        db.execute(delete(OntimeReceipt).where(OntimeReceipt.day >= r_first))
        db.bulk_insert_mappings(OntimeDemand, [
            {"day": d, "material": m, "wave": w, "qty": a[0], "lines": a[1], "grp": a[2] or None}
            for (d, m, w), a in demand.items()
        ])
        db.bulk_insert_mappings(OntimeReceipt, [
            {"day": d, "sec": s, "material": m, "qty": q} for (d, s, m), q in rec.items()
        ])
        new_mats = []
        for m, name in names.items():
            mrow = known.get(m)
            if mrow is None:
                new_mats.append({"material": m, "name": name or None, "grp": None})
            elif not mrow.name and name:
                mrow.name = name
        if new_mats:
            db.bulk_insert_mappings(OntimeMaterial, new_mats)
        if windows is not None:
            db.execute(delete(OntimeWindow))
            db.bulk_insert_mappings(OntimeWindow, windows)
            db.execute(delete(OntimeTracked))
            db.bulk_insert_mappings(OntimeTracked, tracked)
        db.flush()

        from sqlalchemy import func as _f
        first, last = db.query(_f.min(OntimeDemand.day), _f.max(OntimeDemand.day)).one()
        row = db.get(OntimeRead, rd_id)
        row.finished_at = now_aware()
        row.ok = True
        row.order_rows = order_rows
        row.receipt_rows = receipt_rows
        row.first_day = first
        row.last_day = last
        row.notes = notes
        db.commit()

        from app.services import ontime
        ontime.forget()
        from app.services import action_log
        action_log.record_system("sync_export", "sync.ontime_read", db=None, details=[
            ("trigger", trigger), ("source", "db"), ("orders", order_rows), ("receipts", receipt_rows),
            ("days", f"{first} … {last}"), ("tables_from", f"{o_first} / {r_first}"),
            ("settings", notes.get("settings")),
        ])
        log.info("ontime: read %s orders, %s receipts from the tables (%s … %s)",
                 order_rows, receipt_rows, o_first, last)
        return {"started": True, "ok": True, "orders": order_rows, "receipts": receipt_rows}
    except SheetError as exc:
        db.rollback()
        _fail(db, rd, exc.code + (f": {exc.detail}" if exc.detail else ""))
        return {"started": True, "ok": False, "error": exc.code}
    except Exception as exc:  # noqa: BLE001 — a background read must report, never die silently
        db.rollback()
        log.exception("ontime: read failed")
        _fail(db, rd, f"{type(exc).__name__}: {exc}"[:500])
        return {"started": True, "ok": False, "error": "error"}
    finally:
        db.close()
        _release(held)
        _lock.release()


def _fail(db, rd: Optional[OntimeRead], error: str) -> None:
    if rd is None:
        return
    try:
        row = db.get(OntimeRead, rd.id)
        if row is not None:
            row.finished_at = now_aware()
            row.ok = False
            row.error = (error or "error")[:500]
            db.commit()
    except Exception:  # noqa: BLE001
        db.rollback()
        log.exception("ontime: could not record the failed read")


def start_read(trigger: str) -> bool:
    """The admin's button: a read on a thread of its own."""
    if test_world.mode() == test_world.TEST:   # the test world reads no outside source (docs/test-profiles.md)
        return False
    if _lock.locked():
        return False
    threading.Thread(target=run_read, args=(trigger,), name="ontime-read", daemon=True).start()
    return True


def _boot() -> None:
    db = SessionLocal()
    try:
        ok = last_read(db, ok_only=True)
        fin = ok.finished_at if ok else None
        if fin is not None and fin.tzinfo is None:
            fin = fin.replace(tzinfo=timezone.utc)
        # the first read from the tables (2026-12-19) is due at once
        not_db = ok is None or (ok.notes or {}).get("source") != "db"
        # a read a restart cut off lost its turn: read again now
        cut = close_interrupted(db)
        due = fin is None or now_aware() - fin > BOOT_IF_OLDER or not_db or cut > 0
    finally:
        db.close()
    if due:
        run_read("boot")


def _scheduled() -> None:
    run_read("schedule")


def register_jobs() -> None:
    """Every two hours 07:20 → 23:20 Tashkent, and a catch-up read after boot
    when the last good one is older than two hours. Mirrored in
    passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler, schedule_at
        get_scheduler().add_job(
            _scheduled,
            trigger=CronTrigger(hour=SCHEDULE_HOURS, minute=SCHEDULE_MINUTE, timezone=SCHEDULER_TZ),
            id="ontime-read", replace_existing=True)
        schedule_at("ontime-boot", datetime.now(timezone.utc) + timedelta(seconds=BOOT_DELAY_S), _boot)
        log.info("ontime: jobs registered (every 2 h from 07:20)")
    except Exception:  # noqa: BLE001
        log.exception("ontime: could not register the jobs")
