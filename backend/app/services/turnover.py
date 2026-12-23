"""«Kadrlar qo'nimsizligi» — the leaders' turnover KPI (`/turnover`). THE rule.

From 2026-10-04 (the operator: "ignore the past — from October HR calculates
the KPIs on the IMS; this is the 2nd of 5") the platform computes HR's
«Текучесть» month by month from Verifix. HR's own July file was:

    Текучесть (cell) = people who LEFT the cell in the month
                       ÷ people WORKING in it on the month's last day × 12

scored 1–5 and weighted 0.2. This module keeps that arithmetic and fixes the
places the file was ambiguous, so every figure can be explained:

* **Left («Ketganlar»)** — every employment whose Verifix dismissal date falls
  in the month, whatever the reason. It counts in the cell the person was in
  when they left (a dismissed person's directory row keeps that unit).
* **Working («Ishlayotganlar»)** — everyone employed on the month's last day
  (hired on or before it, not dismissed by it), in the cell they were in that
  day. A person who left during the month is never in this count — also when
  their order is typed in after the list was taken.
* **Cell** — the Verifix org unit's code (its `code`, else the digits its name
  starts with: 15 units carry the code only in the name), matched to /cells.
  A code /cells does not have counts toward nobody and is listed so.
* **Owner** — the KPI is the CELL's, credited to its OWNER («Egasi»,
  `cells.owner_id`: the leader Verifix seats in the cell) on the month's last
  day — never its «Boshqaruvchi» (`leader_id`, who runs it), the operator's
  rule (2026-10-13: «the KPIs will be calculated for the cell owner»). The
  ranking is one row per OWNED cell (`owned`: an owner on the last day and
  standing on it — the operator, 2026-10-14: «rank per cell … do not include
  the ones without owner»), each with its own rate and score; a leader who
  owns three cells is three rows. «Ishchi havotirlari» lists the very same
  cells through this same reading (`cell_map` + `owned`), so for one period
  the two pages name the same owners and the same cells. A leader who owns
  no cell is on neither page; a cell with no owner counts toward nobody and
  is said so. A month frozen before owners were frozen with it reads them off
  the dated links (`with_owners`), so every month — past ones included — is
  scored by the owner map.
* **× 12** — one month as a yearly rate.
* **Score** — the rate is rounded to one decimal (what the page prints) and
  judged by HR's bands: ≤ 50 → 5, ≤ 60 → 4, ≤ 70 → 3, ≤ 85 → 2, above → 1.
  KPI points = score × 0.2. No people working → no rate and no score.

**Verifix forgets the past** (it knows where a person works TODAY, and a
re-hire erases the earlier dismissal from its directory), so the platform keeps
its own history — `services/turnover_sync.py` reads the directory every night:

* the current month is computed from the last read («so far», provisional);
* the read at or after 23:00 on a month's last day TAKES that month's list of
  working people (`turnover_month_people`, kind roster) and the cell → leader
  map — the month's denominator, exact;
* the month stays open for late dismissal orders until the 5th of the next
  month at 09:00, then CLOSES (the leavers are frozen too) and never moves
  again; dismissals typed in later are shown as late, not counted. An admin
  may close earlier, or reopen — a month reopened by hand is closed by hand.

Nothing before `START_MONTH` is computed BY ITSELF (the operator's ruling,
"ignore the past"). A PAST month (from `PAST_FROM`) is computed on an admin's
press and SAVED (the operator, the same day: "a button, saved, then it says
update"): `save_past` takes today's Verifix directory — leavers by their
dismissal date (re-hired ones from the dismissal journal), working people by
their hire / dismissal dates — and freezes it like a closed month. Verifix
keeps no past placement, so the working people stand in their CURRENT unit:
such a month is approximate and says so. «Yangilash» re-runs it on a fresh read.
"""
from __future__ import annotations

import json
import re
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Iterable, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import (
    AppSetting, Cell, Manager, RoleProfile, TurnoverLeaver, TurnoverMonth,
    TurnoverMonthPerson, TurnoverPerson, TurnoverRead,
)
from app.database import lock_held
from app.services import verifix
from app.services.factory_scope import in_plant

START_MONTH = date(2026, 10, 1)
PAST_FROM = date(2025, 1, 1)      # the earliest month an admin may compute by hand
CLOSE_DAY = 5
CLOSE_HOUR = 9
CAPTURE_FROM = time(23, 0)      # a read at or after this on a month's last day takes its list
NIGHT_READ = (23, 40)
READ_STALE = timedelta(minutes=20)
READ_LOCK = 8_140_573_112_009_101    # held by the directory read (turnover_sync) while it runs

RULE_KEY = "turnover_rule"
DEFAULT_RULE = {
    "multiplier": 12,
    "weight": 0.2,
    "bands": [{"max": 50, "score": 5}, {"max": 60, "score": 4},
              {"max": 70, "score": 3}, {"max": 85, "score": 2}],
    "worst": 1,
    # Dismissal reasons (Verifix's own words) whose leavers are NOT counted as
    # «left» — an admin's call, saved on the «Ketganlar» view. Frozen into a
    # month with the rest of the rule when it closes.
    "exclude_reasons": [],
}

_PREFIX = re.compile(r"^\s*(\d{3,5})(?!\d)")


# ── time ──────────────────────────────────────────────────────────────────────

def now_aware() -> datetime:
    return datetime.now(verifix.TZ)


def local(dt: Optional[datetime]) -> Optional[datetime]:
    """An aware instant as the plant's naive wall clock."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt
    return dt.astimezone(verifix.TZ).replace(tzinfo=None)


def iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=verifix.TZ)
    return dt.astimezone(verifix.TZ).isoformat(timespec="minutes")


def month_start(d: date) -> date:
    return d.replace(day=1)


def next_month(m: date) -> date:
    return date(m.year + (m.month // 12), m.month % 12 + 1, 1)


def last_day(m: date) -> date:
    return next_month(m) - timedelta(days=1)


def close_at(m: date) -> datetime:
    """When an ended month closes by itself — naive Tashkent wall clock."""
    return datetime.combine(next_month(m).replace(day=CLOSE_DAY), time(CLOSE_HOUR, 0))


def parse_month(raw: Optional[str]) -> Optional[date]:
    s = (raw or "").strip()
    m = re.fullmatch(r"(\d{4})-(\d{1,2})(?:-\d{1,2})?", s)
    if not m:
        return None
    y, mo = int(m.group(1)), int(m.group(2))
    if not (2000 <= y <= 2100 and 1 <= mo <= 12):
        return None
    return date(y, mo, 1)


def ym(m: date) -> str:
    return f"{m.year:04d}-{m.month:02d}"


# ── codes ─────────────────────────────────────────────────────────────────────

def unit_code(raw_code: Optional[str], unit_name: Optional[str]) -> Optional[str]:
    """A Verifix unit's cell code: its `code` field, else the digits its NAME
    starts with («4722 Зона отправки…» carries no code field)."""
    s = (raw_code or "").strip()
    if s:
        return s
    m = _PREFIX.match(unit_name or "")
    return m.group(1) if m else None


def code_key(code: Optional[str]) -> Optional[str]:
    """'0028' and '28' are one cell — `cell_lookup`'s rule."""
    return verifix._code_key(code) if code else None


def event_key(staff_id: Optional[str], employee_id: str, dismissed: Optional[date]) -> str:
    """One ended employment: its cycle id, else the person + the date."""
    if staff_id:
        return f"s{staff_id}"
    return f"e{employee_id}:{dismissed.isoformat() if dismissed else ''}"


# ── the rule ──────────────────────────────────────────────────────────────────

def norm_reason(raw: Optional[str]) -> str:
    """A dismissal reason as a comparison key: trimmed, spaces squeezed,
    case-folded — Verifix's journal spells the same reason a few ways."""
    return re.sub(r"\s+", " ", str(raw or "")).strip().casefold()


# WHO ENDED THE JOB (the operator, 2026-11-20 — «Hisobotlar»'s workforce table,
# TopSim's «Dismissals» and «Attrition»). Verifix records every ended employment
# the same way, as a dismissal with a reason, so the two are told apart by that
# reason: a DISMISSAL is one the company ended, ATTRITION one where the person
# left — and everything this list does not name, a leaver with no reason too
# (the journal unreadable that night), is attrition. Verifix's own words,
# compared by `norm_reason`. It is read LIVE by every month, never frozen with
# one: it splits a count, it scores nothing.
#
# shortcut: only the two company-ended reasons the repo already knew (HR's file
# of 22 Oct) are here — the full list of reasons Verifix carries could not be
# read when this was built (the report door refused the session's key), so
# another company-ended reason sits under attrition until it is added.
DISMISSAL_REASONS = (
    "Дисциплинарные нарушения",
    "Черное списка",
)


def left_kind(reason: Optional[str]) -> str:
    """«dismissal» (the company ended it) or «attrition» (the person left)."""
    return "dismissal" if norm_reason(reason) in _DISMISSAL else "attrition"


MAX_EXCLUDED = 100
MAX_REASON_LEN = 200


_DISMISSAL = frozenset(norm_reason(x) for x in DISMISSAL_REASONS)


def clean_reasons(raw) -> list[str]:
    """A list of reasons as stored: text only, trimmed, one entry per
    spelling-insensitive reason (the first spelling kept), bounded."""
    if not isinstance(raw, (list, tuple)):
        return []
    out: list[str] = []
    seen: set[str] = set()
    for x in raw:
        if not isinstance(x, str):
            continue
        text = re.sub(r"\s+", " ", x).strip()[:MAX_REASON_LEN]
        k = norm_reason(text)
        if not k or k in seen:
            continue
        seen.add(k)
        out.append(text)
        if len(out) >= MAX_EXCLUDED:
            break
    return out


def _stored_rule(db: Session) -> dict:
    row = db.query(AppSetting).filter(AppSetting.key == RULE_KEY).first()
    if row and row.value:
        try:
            r = json.loads(row.value)
            if isinstance(r, dict):
                return r
        except ValueError:
            pass
    return {}


def rule(db: Session) -> dict:
    """The rule in force: the admin override in app_settings when it is
    well-formed, else HR's. A malformed scoring override can never blank a
    score; the excluded reasons are their own half and are kept either way."""
    out = json.loads(json.dumps(DEFAULT_RULE))
    r = _stored_rule(db)
    if not r:
        return out
    try:
        bands = sorted(({"max": float(b["max"]), "score": int(b["score"])} for b in r["bands"]),
                       key=lambda b: b["max"])
        if bands and all(1 <= b["score"] <= 5 for b in bands):
            out.update({"multiplier": float(r.get("multiplier", 12)) or 12,
                        "weight": float(r.get("weight", 0.2)),
                        "bands": bands, "worst": int(r.get("worst", 1))})
    except (ValueError, TypeError, KeyError):
        pass
    out["exclude_reasons"] = clean_reasons(r.get("exclude_reasons"))
    return out


def save_exclusions(db: Session, reasons) -> list[str]:
    """Store the excluded reasons beside whatever else the override holds (the
    scoring half is never touched). The caller commits. Returns the list."""
    clean = clean_reasons(reasons)
    raw = _stored_rule(db)
    if clean:
        raw["exclude_reasons"] = clean
    else:
        raw.pop("exclude_reasons", None)
    row = db.query(AppSetting).filter(AppSetting.key == RULE_KEY).first()
    if raw:
        text = json.dumps(raw, ensure_ascii=False)
        if row is None:
            db.add(AppSetting(key=RULE_KEY, value=text))
        else:
            row.value = text
    elif row is not None:
        db.delete(row)
    return clean


def round1(x: float) -> float:
    return float(Decimal(str(x)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def rate_of(left: int, working: int, r: dict) -> Optional[float]:
    """Percent a year, rounded to the decimal the page prints. None when
    nobody was working — there is nothing to divide by."""
    if working <= 0:
        return None
    return round1(left / working * float(r["multiplier"]) * 100)


def score_of(rate: Optional[float], r: dict) -> Optional[int]:
    if rate is None:
        return None
    for b in sorted(r["bands"], key=lambda b: b["max"]):
        if rate <= float(b["max"]):
            return int(b["score"])
    return int(r["worst"])


def points_of(score: Optional[int], r: dict) -> Optional[float]:
    if score is None:
        return None
    return round(score * float(r["weight"]), 2)


# ── who leads what ────────────────────────────────────────────────────────────

def cell_map(db: Session, day: Optional[date] = None) -> dict[str, dict]:
    """Every /cells cell by code key, with its brigadir, its «Boshqaruvchi»
    (`leader*`) and its «Egasi» (`owner*`, whom the figure is credited to) —
    the map a month is attributed by (frozen into the month when its list is
    taken).

    With `day` (a past month's last day) each cell's brigadir, manager and
    owner are the ones in force ON that day and `archived` says whether it
    stood on it (`cell_links` / `cell_archive`, 2026-10-12): a cell handed to
    another owner since still counts for its owner of that month. With no link
    changed after `day` they are the current columns."""
    cells = db.query(Cell).order_by(Cell.verifix_code).all()
    # Only a cell whose link changed after `day` is resolved; every other cell
    # answers by its column — the fast path's own answer.
    units_on: dict = {}
    leaders_on: dict = {}
    owners_on: dict = {}
    if day is not None:
        from app.services import cell_links
        moved = cell_links.changed_since("manager_id", day)
        if moved:
            units_on = cell_links.map_on([c for c in cells if c.id in moved], "manager_id", day)
        moved = cell_links.changed_since("leader_id", day)
        if moved:
            leaders_on = cell_links.map_on([c for c in cells if c.id in moved], "leader_id", day)
        moved = cell_links.changed_since("owner_id", day)
        if moved:
            owners_on = cell_links.map_on([c for c in cells if c.id in moved], "owner_id", day)

    def mid_of(c):
        return units_on.get(c.id, c.manager_id)

    def lid_of(c):
        return leaders_on.get(c.id, c.leader_id)

    def oid_of(c):
        return owners_on.get(c.id, c.owner_id)

    if day is not None:
        from app.services import cell_archive

        def archived_of(c):
            return not cell_archive.alive(c, day)
    else:
        def archived_of(c):
            return bool(c.archived_at)
    mids = {mid_of(c) for c in cells if mid_of(c)}
    lids = {lid_of(c) for c in cells if lid_of(c)} | {oid_of(c) for c in cells if oid_of(c)}
    mans = {m.id: m for m in db.query(Manager).filter(Manager.id.in_(mids)).all()} if mids else {}
    leads = {p.id: p for p in db.query(RoleProfile).filter(RoleProfile.id.in_(lids)).all()} if lids else {}
    out: dict[str, dict] = {}
    for c in cells:
        k = code_key(c.verifix_code)
        if not k or k in out:
            continue
        mid = mid_of(c)
        m = mans.get(mid)
        p = leads.get(lid_of(c))
        o = leads.get(oid_of(c))
        out[k] = {
            "id": c.id, "code": c.verifix_code, "archived": archived_of(c),
            "manager_id": mid, "brigadir": m.name if m else None,
            "shift": m.shift if m else None, "factory_id": m.factory_id if m else None,
            # «Boshqaruvchi» — who runs the cell; shown, never scored.
            "leader_id": p.id if p else None, "leader": p.name if p else None,
            "leader_kind": p.leader_kind if p else None,
            # «Egasi» — whom the cell's turnover is credited to.
            "owner_id": o.id if o else None, "owner": o.name if o else None,
            "owner_kind": o.leader_kind if o else None,
            # «KPI hisoblanadi» (cells.kpi) — live, undated, from the KPI's
            # first month (October 2026) on; see `with_kpi`.
            "kpi": c.kpi is not False or (day is not None and day < START_MONTH),
        }
    return out


def kpi_off_keys(db: Session) -> set[str]:
    """Code keys of the cells an admin took out of the leaders' KPI."""
    return {k for (code,) in db.query(Cell.verifix_code).filter(Cell.kpi.is_(False)).all()
            if (k := code_key(code))}


def with_kpi(db: Session, cmap: Optional[dict], m: date) -> Optional[dict]:
    """A month map with each cell's «KPI hisoblanadi» as the cells register
    says it NOW — frozen maps carry no switch, and HR's list (2026-11-16, the
    operator: «re-close October too») reaches every month from START_MONTH
    alike. A saved past month keeps every cell: nobody ruled on those.
    shortcut: the switch is undated, so flipping it rewrites every month of that
    cell, closed ones too; date it through `cell_links` if HR ever needs a cell
    scored for only part of a period."""
    if not cmap or m < START_MONTH:
        return cmap
    off = kpi_off_keys(db)
    return {k: {**v, "kpi": k not in off} for k, v in cmap.items()}


def owned(c: dict) -> bool:
    """THE rule both leader KPI pages list by (this page and «Ishchi
    havotirlari»): a cell of a `cell_map` reading that has an owner on that
    day and stands on it. An archived cell keeps its owner column, and is
    still nobody's figure."""
    return bool(c.get("owner_id")) and not c.get("archived")


def ranked(c: dict) -> bool:
    """A cell the leaders' KPI rankings list: OWNED on the day (`owned` — the
    leader Verifix seats in it, standing on that day). The operator,
    2026-11-30: «do not show the leaderless cells until Verifix seats a leader
    for them» — reversing 2026-11-12's «all 80», which listed them with «—».
    A cell switched out of the KPI (`kpi` False, 2026-11-16) is on no ranking
    and no board row."""
    return owned(c) and c.get("kpi") is not False


OWNER_FIELDS = ("owner_id", "owner", "owner_kind")


def with_owners(db: Session, cmap: Optional[dict], d: date) -> Optional[dict]:
    """A frozen month map with each cell's OWNER filled in. Maps frozen before
    the owner rule (2026-10-13) carry the «Boshqaruvchi» alone, so the owner on
    the month's last day is read off the dated links — the operator's «every
    month scored by the owner map». A map frozen with owners is left as it is."""
    if not cmap or all("owner_id" in v for v in cmap.values()):
        return cmap
    now = cell_map(db, d)
    out = {}
    for k, v in cmap.items():
        if "owner_id" in v:
            out[k] = v
        else:
            o = now.get(k) or {}
            out[k] = {**v, **{f: o.get(f) for f in OWNER_FIELDS}}
    return out


# ── people ────────────────────────────────────────────────────────────────────

def employed_on(hired: Optional[date], dismissed: Optional[date], status: Optional[str], d: date) -> bool:
    """Working on day `d`: hired by it and not dismissed by it (a person whose
    dismissal date IS `d` has left — HR's July file counted them as left only)."""
    if hired is None:
        return status == "W" and (dismissed is None or dismissed > d)
    return hired <= d and (dismissed is None or dismissed > d)


def _p(row, kind: str) -> dict:
    return {
        "kind": kind, "employee_id": row.employee_id, "staff_id": row.staff_id,
        "name": row.name, "code": row.code, "unit": row.unit_name, "job": row.job,
        "hired": row.hired, "dismissed": getattr(row, "dismissed", None),
        "reason": getattr(row, "reason", None), "note": getattr(row, "note", None),
        "approx": getattr(row, "approx", None),
    }


def mirror_roster(db: Session, d: date) -> list[dict]:
    """Working on `d` by the last read of the directory (their unit as read)."""
    return [_p(r, "roster") for r in db.query(TurnoverPerson).filter(TurnoverPerson.code.isnot(None)).all()
            if employed_on(r.hired, r.dismissed, r.status, d)]


def live_leavers(db: Session, a: date, b: date) -> list[dict]:
    rows = (db.query(TurnoverLeaver)
            .filter(TurnoverLeaver.dismissed >= a, TurnoverLeaver.dismissed <= b,
                    TurnoverLeaver.cancelled_at.is_(None))
            .all())
    out = []
    for r in rows:
        p = _p(r, "leaver")
        p["first_seen"] = r.first_seen
        out.append(p)
    return out


def _frozen(db: Session, m: date, kind: str) -> list[dict]:
    return [_p(r, kind) for r in db.query(TurnoverMonthPerson)
            .filter(TurnoverMonthPerson.month == m, TurnoverMonthPerson.kind == kind).all()]


def _drop_leavers(roster: list[dict], leavers: list[dict]) -> tuple[list[dict], int]:
    """The working list minus anyone whose SAME employment ended in the month —
    a dismissal typed in after the list was taken must not count the person
    twice. A person re-hired within the month is a new employment (a new
    staff id) and stays: they did leave, and they are working at its end."""
    staff = {q["staff_id"] for q in leavers if q.get("staff_id")}
    emp_any = {q["employee_id"] for q in leavers}
    emp_nostaff = {q["employee_id"] for q in leavers if not q.get("staff_id")}
    kept, dropped = [], 0
    for p in roster:
        sid = p.get("staff_id")
        hit = (sid in staff or p["employee_id"] in emp_nostaff) if sid else p["employee_id"] in emp_any
        if hit:
            dropped += 1
            continue
        kept.append(p)
    return kept, dropped


# ── the reads ─────────────────────────────────────────────────────────────────

def last_read(db: Session, ok_only: bool = False) -> Optional[TurnoverRead]:
    q = db.query(TurnoverRead)
    if ok_only:
        q = q.filter(TurnoverRead.ok.is_(True))
    return q.order_by(TurnoverRead.id.desc()).first()


def read_alive(db: Session, row, stale_after: timedelta = READ_STALE, key: int = READ_LOCK,
               now: Optional[datetime] = None) -> bool:
    """A read's row still counts as running: unfinished, younger than
    `stale_after`, and its process still holds the read's lock — a read a
    deploy cut off dies with its worker and no longer holds anybody up for 20
    minutes (2026-12-01). THE rule — the reads themselves, the page's «running»
    and the board's key all ask it."""
    if row is None or row.finished_at is not None or row.started_at is None \
            or (now or now_aware()) - row.started_at >= stale_after:
        return False
    return lock_held(db, key) is not False     # cannot be asked: the age alone decides, as before


def read_info(db: Session) -> dict:
    last = last_read(db)
    ok = last_read(db, ok_only=True)
    running = read_alive(db, last)
    return {
        "running": running,
        # A night was missed: the figures are older than the page suggests.
        "stale": bool(ok is None or ok.finished_at is None
                      or now_aware() - ok.finished_at > timedelta(hours=30)),
        "last": None if not last else {
            "at": iso(last.finished_at or last.started_at), "ok": last.ok, "error": last.error,
            "trigger": last.trigger,
        },
        "ok": None if not ok else {
            "at": iso(ok.finished_at), "employees": ok.employees, "in_cells": ok.in_cells,
            "reasons": ok.reasons,
        },
    }


# ── a month's state ───────────────────────────────────────────────────────────

def month_state(db: Session, m: date, now: Optional[datetime] = None) -> tuple[str, Optional[TurnoverMonth]]:
    """before · past · saved · future · open · closing · closed."""
    now = now or local(now_aware())
    cur = month_start(now.date())
    if m < PAST_FROM:
        return "before", None
    if m > cur:
        return "future", None
    row = db.get(TurnoverMonth, m)
    if m < START_MONTH:
        return ("saved", row) if row and row.roster_source == "past" else ("past", row)
    if row and row.status == "closed":
        return "closed", row
    if row and row.roster_at:
        return "closing", row
    if m == cur:
        return "open", row
    return "closing", row       # ended, but no read took its list — approximate


def capture(db: Session, m: date, at: datetime, source: str = "read") -> int:
    """Take month `m`'s list of people working on its last day from the
    directory as last read, and freeze the cell → owner map beside it."""
    d = last_day(m)
    people = mirror_roster(db, d)
    row = db.get(TurnoverMonth, m)
    if row is None:
        row = TurnoverMonth(month=m, status="captured")
        db.add(row)
    db.query(TurnoverMonthPerson).filter(TurnoverMonthPerson.month == m,
                                         TurnoverMonthPerson.kind == "roster").delete()
    db.bulk_insert_mappings(TurnoverMonthPerson, [{
        "month": m, "kind": "roster", "employee_id": p["employee_id"], "staff_id": p["staff_id"],
        "name": p["name"], "code": p["code"], "unit_name": p["unit"], "job": p["job"],
        "hired": p["hired"],
    } for p in people])
    row.roster_at = at
    row.roster_source = source
    # The map in force ON the last day — a capture that runs late (the job
    # down past midnight) must not freeze a handover that took effect on the 1st.
    row.cell_map = cell_map(db, d)
    db.flush()
    return len(people)


def capture_due(db: Session, at: datetime) -> list[str]:
    """Every month from START whose last day has reached 23:00 and whose list
    nobody took yet — called by each complete read, after the directory."""
    now = local(at)
    out: list[str] = []
    m = START_MONTH
    cur = month_start(now.date())
    while m <= cur:
        if now >= datetime.combine(last_day(m), CAPTURE_FROM):
            row = db.get(TurnoverMonth, m)
            if not row or not row.roster_at:
                capture(db, m, at, "read")
                out.append(ym(m))
        m = next_month(m)
    return out


class Refused(Exception):
    def __init__(self, code: str, message: str = ""):
        super().__init__(message or code)
        self.code = code
        self.message = message or code


def close(db: Session, m: date, by: str, at: Optional[datetime] = None) -> dict:
    """Freeze an ended month: its leavers are written beside its list and the
    rule in force is stored with it. Never for a month still running."""
    at = at or now_aware()
    state, row = month_state(db, m, local(at))
    if state == "closed":
        raise Refused("already_closed")
    if state != "closing":
        raise Refused("not_ended")
    if row is None or not row.roster_at:
        capture(db, m, at, "approx")
        row = db.get(TurnoverMonth, m)
    leavers = live_leavers(db, m, last_day(m))
    db.query(TurnoverMonthPerson).filter(TurnoverMonthPerson.month == m,
                                         TurnoverMonthPerson.kind == "leaver").delete()
    db.bulk_insert_mappings(TurnoverMonthPerson, [{
        "month": m, "kind": "leaver", "employee_id": p["employee_id"], "staff_id": p["staff_id"],
        "name": p["name"], "code": p["code"], "unit_name": p["unit"], "job": p["job"],
        "hired": p["hired"], "dismissed": p["dismissed"], "reason": p["reason"], "note": p["note"],
    } for p in leavers])
    row.status = "closed"
    row.closed_at = at
    row.closed_by = by
    row.rule = rule(db)
    # The foreign-objects KPI freezes with the month (2026-11-17) — imported
    # here because foreign_objects imports this module.
    from app.services import foreign_objects
    foreign_objects.freeze(db, m, at, keep=True)
    db.flush()
    return {"month": ym(m), "leavers": len(leavers)}


def reopen(db: Session, m: date, by: str, at: Optional[datetime] = None) -> dict:
    """Take a closed month back to «closing»: its leavers are read live again.
    The list of working people stays the one taken at the month's end."""
    at = at or now_aware()
    state, row = month_state(db, m, local(at))
    if state != "closed" or row is None:
        raise Refused("not_closed")
    db.query(TurnoverMonthPerson).filter(TurnoverMonthPerson.month == m,
                                         TurnoverMonthPerson.kind == "leaver").delete()
    row.status = "captured"
    row.closed_at = None
    row.closed_by = None
    row.rule = None
    row.reopened_at = at
    row.reopened_by = by
    db.flush()
    return {"month": ym(m)}


def refreeze(db: Session, m: date, by: str, at: Optional[datetime] = None) -> dict:
    """Read a CLOSED month again and close it again: its leavers as the last
    read has them, the rule (and its excluded reasons) in force now. The
    «Qayta hisoblash» button does it (`kpi_recalc`) — it replaced the reopen /
    close buttons, the operator, 2026-11-12."""
    reopen(db, m, by, at)
    return close(db, m, by, at)


def save_past(db: Session, m: date, journal: Optional[list[dict]], by: str,
              at: Optional[datetime] = None) -> dict:
    """Compute a PAST month from the directory as just read and save it frozen,
    like a closed month. Leavers: every latest employment whose dismissal date
    falls in the month, plus the dismissal-journal lines of people re-hired
    since (`approx`: placed by today's unit). Working: everyone employed on the
    last day by their hire / dismissal dates, in their CURRENT unit."""
    at = at or now_aware()
    if not (PAST_FROM <= m < START_MONTH):
        raise Refused("not_past")
    d = last_day(m)
    roster = mirror_roster(db, d)
    rows = (db.query(TurnoverPerson)
            .filter(TurnoverPerson.dismissed >= m, TurnoverPerson.dismissed <= d).all())
    leavers = [_p(r, "leaver") for r in rows]
    by_staff = {p["staff_id"]: p for p in leavers if p.get("staff_id")}
    by_pair = {(p["employee_id"], p["dismissed"]): p for p in leavers}
    lines = [j for j in (journal or []) if j.get("date") and m <= j["date"] <= d]
    current = {}
    want = {j["employee_id"] for j in lines if j.get("employee_id")}
    if want:
        current = {r.employee_id: r for r in db.query(TurnoverPerson)
                   .filter(TurnoverPerson.employee_id.in_(want)).all()}
    extra = 0
    for j in lines:
        hit = (by_staff.get(j["staff_id"]) if j.get("staff_id") else None) \
            or by_pair.get((j.get("employee_id"), j["date"]))
        if hit is not None:
            hit["reason"] = j.get("reason") or hit.get("reason")
            hit["note"] = j.get("note") or hit.get("note")
            continue
        cur = current.get(j.get("employee_id"))
        p = {"kind": "leaver", "employee_id": j.get("employee_id") or "", "staff_id": j.get("staff_id"),
             "name": (cur.name if cur else None) or j.get("name") or "—",
             "code": cur.code if cur else None, "unit": cur.unit_name if cur else None,
             "job": cur.job if cur else None, "hired": None, "dismissed": j["date"],
             "reason": j.get("reason"), "note": j.get("note"), "approx": True}
        leavers.append(p)
        if p["staff_id"]:
            by_staff[p["staff_id"]] = p
        by_pair[(p["employee_id"], p["dismissed"])] = p
        extra += 1
    row = db.get(TurnoverMonth, m)
    if row is None:
        row = TurnoverMonth(month=m, status="closed")
        db.add(row)
    db.query(TurnoverMonthPerson).filter(TurnoverMonthPerson.month == m).delete()
    db.bulk_insert_mappings(TurnoverMonthPerson, [{
        "month": m, "kind": p["kind"], "employee_id": p["employee_id"], "staff_id": p.get("staff_id"),
        "name": p["name"], "code": p.get("code"), "unit_name": p.get("unit"), "job": p.get("job"),
        "hired": p.get("hired"), "dismissed": p.get("dismissed"), "reason": p.get("reason"),
        "note": p.get("note"), "approx": p.get("approx"),
    } for p in [*roster, *leavers]])
    row.status = "closed"
    row.roster_at = at
    row.roster_source = "past"
    row.cell_map = cell_map(db, d)
    row.closed_at = at
    row.closed_by = by
    row.rule = rule(db)
    row.reopened_at = None
    row.reopened_by = None
    db.flush()
    return {"month": ym(m), "working": len(roster), "leavers": len(leavers), "rehired": extra}


def auto_close(db: Session, at: Optional[datetime] = None) -> list[str]:
    """Close every ended month whose closing hour has passed — one reopened
    by an older tab's button too: there is no close button any more."""
    at = at or now_aware()
    now = local(at)
    out: list[str] = []
    m = START_MONTH
    cur = month_start(now.date())
    while m < cur:
        if now >= close_at(m):
            state, row = month_state(db, m, now)
            if state == "closing":
                close(db, m, "system", at)
                out.append(ym(m))
        m = next_month(m)
    return out


# ── the figures ───────────────────────────────────────────────────────────────

def _scope_ok(cell: dict, scope: dict) -> bool:
    if not in_plant(cell.get("factory_id"), scope.get("factory")):
        return False
    if scope.get("shift") is not None and cell.get("shift") != scope["shift"]:
        return False
    if scope.get("managers") and cell.get("manager_id") not in scope["managers"]:
        return False
    return True


def _tenure(hired: Optional[date], left: Optional[date]) -> Optional[int]:
    if not hired or not left:
        return None
    return max(0, (left - hired).days)


def aggregate(roster: list[dict], leavers: list[dict], cmap: dict[str, dict], r: dict,
              scope: Optional[dict] = None, month: Optional[date] = None) -> dict:
    """The month's figures from its people. ONE function for the open month,
    a month waiting to close and a closed one — so the page, the explain
    dialog and the workbook can never state two answers.

    With `month` (its first day) the totals also carry the workforce MOVEMENT
    (2026-11-20, «Hisobotlar»): `initial` + `hired` − `dismissed` − `attrition`
    = `working`, exactly, because all five are counted off the same people in
    the same cells — the working list and EVERY leaver of a counted cell, a
    reason HR keeps out of turnover included (they did leave). A person hired
    in the month is a hire, whether still working or already gone; everybody
    else on either list was there when the month began. Each is placed where
    the working list or the dismissal has them, so somebody who moved between
    a counted cell and an uncounted one within the month sits in `initial`
    where they ended — which is why `initial` can differ by a few from the
    month before's `working`."""
    scope = scope or {}
    any_scope = bool(scope.get("factory") is not None or scope.get("shift") is not None or scope.get("managers"))

    cells: dict[str, dict] = {}

    def cell(k: str) -> dict:
        if k not in cells:
            c = cmap[k]
            cells[k] = {"key": k, **c, "working": 0, "left": 0,
                        "initial": 0, "hired": 0, "gone": 0, "dismissed": 0}
        return cells[k]

    def came(p: dict) -> str:
        """`hired` for an employment that began in the month, else `initial`."""
        h = p.get("hired")
        return "hired" if month is not None and h is not None and h >= month else "initial"

    unreg: dict[str, dict] = {}

    def miss(k: str, p: dict) -> dict:
        if k not in unreg:
            unreg[k] = {"key": k, "code": p.get("code"), "unit": p.get("unit"), "working": 0, "left": 0}
        return unreg[k]

    other_left = 0
    for p in roster:
        k = code_key(p.get("code"))
        if not k:
            continue
        if k in cmap:
            if cmap[k].get("kpi") is not False:     # a cell out of the KPI counts nobody
                x = cell(k)
                x["working"] += 1
                x[came(p)] += 1
        else:
            miss(k, p)["working"] += 1

    # Reasons an admin took out of the count (the rule's `exclude_reasons`; a
    # month frozen before it carries none). Such a leaver stays on the list,
    # marked «reason», and adds to no cell's «left».
    off_reasons = {norm_reason(x) for x in (r.get("exclude_reasons") or [])} - {""}

    out_leavers: list[dict] = []
    for p in leavers:
        k = code_key(p.get("code"))
        if not k:
            other_left += 1
            continue
        off = bool(off_reasons) and norm_reason(p.get("reason")) in off_reasons
        c = cmap.get(k)
        if c is not None and c.get("kpi") is False:
            # A cell out of the KPI: listed, muted, counted nowhere — before
            # the reason, which would say no more.
            counted = "kpi_off"
            if any_scope and not _scope_ok(c, scope):
                continue
        elif c is None:
            if not off:
                miss(k, p)["left"] += 1
            counted = "reason" if off else "no_cell"
            if any_scope:
                continue
        else:
            x = cell(k)
            if not off:
                x["left"] += 1
            # The movement counts every leaver of a counted cell, whatever HR's
            # turnover list says of the reason: the person is gone either way.
            x["gone"] += 1
            x[came(p)] += 1
            if left_kind(p.get("reason")) == "dismissal":
                x["dismissed"] += 1
            counted = "reason" if off else ("owner" if owned(c) else "no_owner")
            if any_scope and not _scope_ok(c, scope):
                continue
        out_leavers.append({
            "key": event_key(p.get("staff_id"), p["employee_id"], p.get("dismissed")),
            "cell_key": k,
            "name": p["name"], "code": (c or {}).get("code") or p.get("code"), "unit": p.get("unit"),
            "cell_id": (c or {}).get("id"), "job": p.get("job"),
            "hired": p["hired"].isoformat() if p.get("hired") else None,
            "left": p["dismissed"].isoformat() if p.get("dismissed") else None,
            "days": _tenure(p.get("hired"), p.get("dismissed")),
            "reason": p.get("reason"), "note": p.get("note"), "counted": counted,
            "approx": bool(p.get("approx")),
            "owner_id": (c or {}).get("owner_id"), "owner": (c or {}).get("owner"),
            "leader_id": (c or {}).get("leader_id"), "leader": (c or {}).get("leader"),
            "brigadir": (c or {}).get("brigadir"), "manager_id": (c or {}).get("manager_id"),
        })
    out_leavers.sort(key=lambda x: (x["left"] or "", x["name"]), reverse=True)

    # Cells: every cell anybody stands in, plus every cell somebody owns or
    # runs (an empty one says a code does not match — the reader must see it
    # as 0, not miss it).
    for k, c in cmap.items():
        if (c.get("owner_id") or c.get("leader_id")) and c.get("kpi") is not False:
            cell(k)
    out_cells = []
    for k, c in cells.items():
        if any_scope and not _scope_ok(c, scope):
            continue
        if c["working"] == 0 and c["left"] == 0 and not (c.get("owner_id") or c.get("leader_id")):
            continue
        rt = rate_of(c["left"], c["working"], r)
        out_cells.append({**c, "rate": rt, "score": score_of(rt, r)})
    out_cells.sort(key=lambda c: (c["code"] or ""))

    def brigadirs_of(cs: list[dict]) -> list[dict]:
        brig, seen = [], set()
        for c in cs:
            if c.get("manager_id") and c["manager_id"] not in seen:
                seen.add(c["manager_id"])
                brig.append({"id": c["manager_id"], "name": c.get("brigadir"), "shift": c.get("shift")})
        return brig

    def cells_out(cs: list[dict]) -> list[dict]:
        return [{"key": c["key"], "id": c["id"], "code": c["code"], "working": c["working"],
                 "left": c["left"], "archived": c.get("archived")} for c in cs]

    # The ranking: one row per cell OWNED on the month's last day (`ranked`;
    # leaderless cells were listed too from 2026-11-12 to 2026-11-30), its own
    # rate and score, credited to its owner. Worst rate first, the order HR
    # reads it in.
    ranking = []
    for k, c in cmap.items():
        if not ranked(c):
            continue
        x = cell(k)
        if any_scope and not _scope_ok(x, scope):
            continue
        rt = rate_of(x["left"], x["working"], r)
        sc = score_of(rt, r)
        ranking.append({**x, "rate": rt, "score": sc, "points": points_of(sc, r)})
    ranking.sort(key=lambda x: (x["rate"] is None, -(x["rate"] or 0), x["code"] or ""))

    # The same cells grouped by owner — what a tab still open on an older
    # bundle reads (`leaders`); the current page and the workbook read
    # `ranking`.
    by_owner: dict[int, list[dict]] = defaultdict(list)
    for x in ranking:
        if x.get("owner_id"):
            by_owner[x["owner_id"]].append(x)
    out_leaders = []
    for oid, cs in by_owner.items():
        cs = sorted(cs, key=lambda c: c.get("code") or "")
        working = sum(c["working"] for c in cs)
        left = sum(c["left"] for c in cs)
        rt = rate_of(left, working, r)
        sc = score_of(rt, r)
        out_leaders.append({
            "id": oid, "name": cs[0].get("owner"), "kind": cs[0].get("owner_kind"), "owner": True,
            "brigadirs": brigadirs_of(cs), "cells": cells_out(cs),
            "working": working, "left": left, "rate": rt, "score": sc, "points": points_of(sc, r),
        })
    out_leaders.sort(key=lambda x: (x["rate"] is None, -(x["rate"] or 0), x["name"] or ""))

    scoped = out_cells
    working = sum(c["working"] for c in scoped)
    left = sum(c["left"] for c in scoped)
    left_owner = sum(c["left"] for c in scoped if owned(c))
    by_score: dict[str, int] = {str(s): 0 for s in range(1, 6)}
    for x in ranking:
        if x["score"] is not None:
            by_score[str(x["score"])] = by_score.get(str(x["score"]), 0) + 1
    unregistered = [] if any_scope else sorted(unreg.values(), key=lambda u: -(u["working"] + u["left"]))
    rt = rate_of(left, working, r)
    owners = len(by_owner)
    # The movement, over EVERY counted cell in scope — `out_cells` leaves out a
    # cell with nobody working and no counted leaver, whose leavers under a
    # reason HR does not count still left.
    moved = [c for c in cells.values() if not any_scope or _scope_ok(c, scope)]
    movement = {} if month is None else {
        "initial": sum(c["initial"] for c in moved),
        "hired": sum(c["hired"] for c in moved),
        "dismissed": sum(c["dismissed"] for c in moved),
        "attrition": sum(c["gone"] - c["dismissed"] for c in moved),
    }
    return {
        "totals": {
            "working": working, "left": left, "rate": rt, **movement,
            "left_owner": left_owner, "left_no_owner": left - left_owner,
            # The names a tab on an older bundle reads — the same figures.
            "left_leader": left_owner, "left_no_leader": left - left_owner,
            "cells": sum(1 for c in scoped if c["working"] or c["left"]),
            # The ranking's size: the distinct owners and their cells — the
            # pair «Ishchi havotirlari» prints for the same period.
            "owners": owners, "owned_cells": len(ranking),
            "leaders": owners,
            "scored": sum(1 for x in ranking if x["score"] is not None),
            "no_people": sum(1 for x in ranking if x["working"] == 0),
            "by_score": by_score,
            "unregistered_left": sum(u["left"] for u in unregistered),
            "unregistered_working": sum(u["working"] for u in unregistered),
            "other_left": 0 if any_scope else other_left,
            "kpi_off_left": sum(1 for x in out_leavers if x["counted"] == "kpi_off"),
        },
        "ranking": ranking, "leaders": out_leaders, "cells": out_cells, "leavers": out_leavers,
        "unregistered": unregistered,
    }


def _inputs(db: Session, m: date, state: str, row: Optional[TurnoverMonth], now: datetime) -> dict:
    """The people of month `m` and the map that attributes them, every cell
    carrying the register's «KPI hisoblanadi» as it stands now (`with_kpi`)."""
    inp = _read_inputs(db, m, state, row, now)
    inp["cmap"] = with_kpi(db, inp["cmap"], m)
    return inp


def open_as_of(db: Session, m: date, now: datetime) -> date:
    """The day the running month is read as of: the last complete read's —
    never past that read, never before the month began (a read from the
    previous month's last night still says who works where on the 1st)."""
    ok = last_read(db, ok_only=True)
    as_of = min(now.date(), local(ok.finished_at).date()) if ok and ok.finished_at else now.date()
    return max(as_of, m)


def _read_inputs(db: Session, m: date, state: str, row: Optional[TurnoverMonth], now: datetime) -> dict:
    if state == "open":
        as_of = open_as_of(db, m, now)
        return {"roster": mirror_roster(db, as_of), "leavers": live_leavers(db, m, as_of),
                # Read on the month's LAST day, like every other state — the
                # owner the month is credited to (scheduled links included).
                "cmap": cell_map(db, last_day(m)), "rule": rule(db), "as_of": as_of, "source": "live",
                "dropped": 0, "late": []}
    d = last_day(m)
    if state == "closing":
        leavers = live_leavers(db, m, d)
        if row and row.roster_at:
            roster, dropped = _drop_leavers(_frozen(db, m, "roster"), leavers)
            return {"roster": roster, "leavers": leavers, "cmap": with_owners(db, row.cell_map, d) or cell_map(db, d),
                    "rule": rule(db), "as_of": d, "source": row.roster_source or "read",
                    "dropped": dropped, "late": []}
        return {"roster": mirror_roster(db, d), "leavers": leavers, "cmap": cell_map(db, d),
                "rule": rule(db), "as_of": d, "source": "approx", "dropped": 0, "late": []}
    if state == "saved":
        frozen = _frozen(db, m, "leaver")
        roster, dropped = _drop_leavers(_frozen(db, m, "roster"), frozen)
        return {"roster": roster, "leavers": frozen,
                "cmap": with_owners(db, row.cell_map if row else None, d) or cell_map(db, d),
                "rule": (row.rule if row and row.rule else rule(db)), "as_of": d, "source": "past",
                "dropped": dropped, "late": []}
    # closed — everything from the frozen rows; what Verifix says SINCE the
    # close is listed beside them (added = a dismissal typed in later, gone = a
    # counted dismissal Verifix no longer has), never counted.
    frozen = _frozen(db, m, "leaver")
    roster, dropped = _drop_leavers(_frozen(db, m, "roster"), frozen)
    keys = {event_key(p.get("staff_id"), p["employee_id"], p.get("dismissed")) for p in frozen}
    live = live_leavers(db, m, d)
    late = []
    for p in live:
        k = event_key(p.get("staff_id"), p["employee_id"], p.get("dismissed"))
        if k not in keys:
            late.append({"kind": "added", "name": p["name"], "code": p.get("code"),
                         "left": p["dismissed"].isoformat() if p.get("dismissed") else None,
                         "seen": iso(p.get("first_seen"))})
    live_keys = {event_key(p.get("staff_id"), p["employee_id"], p.get("dismissed")) for p in live}
    for p in frozen:
        k = event_key(p.get("staff_id"), p["employee_id"], p.get("dismissed"))
        if k not in live_keys:
            late.append({"kind": "gone", "name": p["name"], "code": p.get("code"),
                         "left": p["dismissed"].isoformat() if p.get("dismissed") else None, "seen": None})
    return {"roster": roster, "leavers": frozen,
            "cmap": with_owners(db, row.cell_map if row else None, d) or cell_map(db, d),
            "rule": (row.rule if row and row.rule else rule(db)), "as_of": d,
            "source": (row.roster_source if row else None) or "read", "dropped": dropped, "late": late}


def options(cmap: dict[str, dict]) -> dict:
    shifts = sorted({c["shift"] for c in cmap.values() if c.get("shift") in (1, 2)})
    brig: dict[int, dict] = {}
    for c in cmap.values():
        if c.get("manager_id") and c["manager_id"] not in brig:
            brig[c["manager_id"]] = {"id": c["manager_id"], "name": c.get("brigadir"),
                                     "shift": c.get("shift"), "factory_id": c.get("factory_id")}
    return {"shifts": shifts, "brigadirs": sorted(brig.values(), key=lambda b: b["name"] or "")}


def month_payload(db: Session, m: date, scope: Optional[dict] = None,
                  at: Optional[datetime] = None) -> dict:
    """Everything the page shows for month `m`, within `scope`."""
    at = at or now_aware()
    now = local(at)
    state, row = month_state(db, m, now)
    cfg = verifix.config(db)
    base = {
        "month": ym(m), "start": ym(START_MONTH), "past_from": ym(PAST_FROM), "state": state,
        "configured": bool(cfg.get("login") and cfg.get("password_set")
                           and cfg.get("password_readable") is not False and cfg.get("filial_id")),
        "read": read_info(db),
        "period": {"from": m.isoformat(), "to": last_day(m).isoformat()},
        "close_at": close_at(m).isoformat(timespec="minutes"),
        "now": now.isoformat(timespec="minutes"),
    }
    if state in ("before", "future", "past"):
        return {**base, "rule": rule(db)}
    inp = _inputs(db, m, state, row, now)
    agg = aggregate(inp["roster"], inp["leavers"], inp["cmap"], inp["rule"], scope, month=m)
    roster_at = row.roster_at if row and row.roster_at else None
    late_days = None
    if roster_at:
        late_days = max(0, (local(roster_at).date() - last_day(m)).days)
    return {
        **base, **agg,
        "rule": inp["rule"], "as_of": inp["as_of"].isoformat(),
        "roster_source": inp["source"], "roster_at": iso(roster_at), "roster_late_days": late_days,
        "dropped": inp["dropped"], "late": inp["late"],
        "closed": None if not (row and row.status == "closed") else {"at": iso(row.closed_at), "by": row.closed_by},
        "saved": None if state != "saved" else {"at": iso(row.closed_at), "by": row.closed_by},
        "approx_left": sum(1 for x in agg["leavers"] if x.get("approx")),
        "reopened": None if not (row and row.reopened_at) else {"at": iso(row.reopened_at), "by": row.reopened_by},
        "options": options(inp["cmap"]),
    }


def people_of(db: Session, m: date, keys: Iterable[str], at: Optional[datetime] = None) -> dict:
    """Who was counted as WORKING in these cells (the explain dialog's list)."""
    at = at or now_aware()
    now = local(at)
    state, row = month_state(db, m, now)
    if state in ("before", "future", "past"):
        return {"working": {}}
    inp = _inputs(db, m, state, row, now)
    want = {k for k in keys if k}
    out: dict[str, list] = defaultdict(list)
    for p in inp["roster"]:
        k = code_key(p.get("code"))
        if k in want:
            out[k].append({"name": p["name"], "job": p.get("job"),
                           "hired": p["hired"].isoformat() if p.get("hired") else None})
    for k in out:
        out[k].sort(key=lambda x: x["name"])
    return {"working": dict(out)}


# ── the excluded reasons: what the admin's dialog reads ───────────────────────

def reasons_seen(db: Session, m: date, now: Optional[datetime] = None) -> dict:
    """Every dismissal reason the platform has seen, most used this month first,
    with how many left for it in month `m` (as that month reads them now) and
    whether it is excluded. A reason already excluded stays listed even when
    nobody carries it any more, so it can be put back. People with no reason
    are counted apart: they can never be excluded."""
    now = now or local(now_aware())
    state, row = month_state(db, m, now)
    this: dict[str, int] = defaultdict(int)
    blank_month = 0
    if state not in ("before", "future", "past"):
        for p in _inputs(db, m, state, row, now)["leavers"]:
            k = norm_reason(p.get("reason"))
            if k:
                this[k] += 1
            else:
                blank_month += 1
    spell: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    total: dict[str, int] = defaultdict(int)
    for model, extra in ((TurnoverLeaver, TurnoverLeaver.cancelled_at.is_(None)), (TurnoverMonthPerson, TurnoverMonthPerson.kind == "leaver")):
        for text, n in (db.query(model.reason, func.count()).filter(extra, model.reason.isnot(None))
                        .group_by(model.reason).all()):
            k = norm_reason(text)
            if k:
                spell[k][re.sub(r"\s+", " ", text).strip()] += int(n)
                total[k] += int(n)
    off = clean_reasons(rule(db).get("exclude_reasons"))
    off_keys = {norm_reason(x) for x in off}
    for x in off:                       # keep an excluded reason that nothing carries now
        spell[norm_reason(x)][x] += 0
    out = []
    for k, forms in spell.items():
        shown = max(forms.items(), key=lambda kv: (kv[1], len(kv[0])))[0]
        out.append({"reason": shown, "total": total.get(k, 0), "month": this.get(k, 0), "excluded": k in off_keys})
    out.sort(key=lambda x: (-x["month"], -x["total"], x["reason"].casefold()))
    return {"month": ym(m), "state": state, "applies": state in ("open", "closing"),
            "reasons": out, "blank": blank_month, "excluded": off}


def exclusion_preview(db: Session, m: date, reasons, now: Optional[datetime] = None) -> dict:
    """What month `m` would read if `reasons` were the excluded ones — the whole
    plant, against what it reads now. A closed or saved month keeps the list it
    was frozen with, so nothing is previewed for it."""
    now = now or local(now_aware())
    state, row = month_state(db, m, now)
    if state not in ("open", "closing"):
        return {"applies": False, "state": state}
    inp = _inputs(db, m, state, row, now)
    cur = {**inp["rule"], "exclude_reasons": clean_reasons(inp["rule"].get("exclude_reasons"))}
    new = {**cur, "exclude_reasons": clean_reasons(reasons)}
    a = aggregate(inp["roster"], inp["leavers"], inp["cmap"], cur)
    b = aggregate(inp["roster"], inp["leavers"], inp["cmap"], new)
    before = {x["key"]: x for x in a["ranking"]}
    changed = sum(1 for x in b["ranking"] if (before.get(x["key"]) or {}).get("score") != x["score"])
    return {
        "applies": True, "state": state,
        "rate_before": a["totals"]["rate"], "rate_after": b["totals"]["rate"],
        "left_before": a["totals"]["left"], "left_after": b["totals"]["left"],
        "people": sum(1 for x in b["leavers"] if x["counted"] == "reason"),
        "cells_changed": changed,
    }
