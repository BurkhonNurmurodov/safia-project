"""learn's attestation scores, KEPT — read whole, placed under cells, replaced.

learn.safiabakery.uz refreshes its scores hourly; this module reads them at
:25 every hour (and after boot when the last good read is older than that),
normalises every record into ONE row per person per test, places the person
under a cell and replaces ``attest_scores`` in one transaction
(docs/attestation.md «The pages»). A failed read leaves the stored rows as
they were; every read is written to ``attest_reads`` with what it found.

**The answer's field names were not sent with learn's message**, so a record
is read through ALIAS lists — each concept (who, which section, the score,
passed, attempts…) is the first of its usual names the record carries — and
the read STORES which field fed which concept (``notes.fields``), shown on the
«Attestatsiya (learn)» card. A concept with no field is NOT guessed: without a
person, a section or a verdict (passed or a score) nothing is stored and the
read says what is missing. A record holding a LIST of tests (one per person)
is unrolled into its tests, the person's fields carried onto each.

**Placing a person** (a learn record has no plant — its ``department``):
the cell whose code the department names (`tech_audit.division_key` against
the cells register, the Tasker rule), else the Verifix directory's cell of the
person the record names (by Verifix id, else by the folded name when it names
ONE worker). The cell gives the brigadir, the shift and the plant. A person
placed nowhere is still stored and listed — never dropped, never guessed.
"""
from __future__ import annotations

import logging
import re
import threading
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models import AttestRead, AttestScore

log = logging.getLogger(__name__)

SCHEDULE_MINUTE = 25        # learn refreshes hourly; read a little after
BOOT_DELAY_S = 90
STALE_AFTER = timedelta(minutes=70)

SECTIONS = ("kaizen", "food_safety", "labour_safety", "corporate_culture",
            "sap", "management", "work_standard")
LEVELS = ("1_month", "6_months", "1_2_years", "leader", "brigadir")
POSITIONS = ("konditer", "lider", "brigadir")

# Each concept → the field names learn may use for it, in order of trust.
ALIASES: dict[str, tuple[str, ...]] = {
    "name": ("full_name", "fullname", "fio", "employee_name", "user_name", "name", "фио"),
    "employee_id": ("verifix_id", "verifix_employee_id", "employee_id", "tabel", "tab_number",
                    "personnel_number", "табельный_номер"),
    "ext_id": ("user_id", "learner_id", "person_id"),
    "position": ("position", "role", "job", "dolzhnost"),
    "level": ("level", "stage", "grade"),
    "section": ("section", "category", "module", "subject", "topic"),
    "test": ("test_name", "test_title", "test", "title", "exam", "quiz"),
    "score": ("best_score", "max_score_reached", "best", "score", "result_score", "points", "percent"),
    "max_score": ("max_score", "max_points", "total_score", "out_of"),
    "passed": ("passed", "is_passed", "status", "result", "success"),
    "attempts": ("attempts", "attempts_count", "attempt_count", "tries", "attempt"),
    "last_at": ("last_attempt_at", "last_attempt", "attempted_at", "passed_at", "completed_at",
                "finished_at", "date", "updated_at"),
    "department": ("department", "subdivision", "division", "podrazdelenie", "подразделение"),
}
# A record's list of tests (one record per person) sits under one of these.
_NESTED = ("tests", "results", "scores", "attempts", "sections", "items")

_YES = {"passed", "pass", "true", "1", "yes", "да", "сдал", "сдала", "сдано", "прошел", "прошёл",
        "прошла", "success", "successful", "ok", "o'tdi", "otdi", "topshirdi"}
_NO = {"failed", "fail", "false", "0", "no", "нет", "не сдал", "не сдала", "не сдано", "не прошел",
       "не прошёл", "непрошел", "o'tmadi", "otmadi", "unsuccessful"}

_lock = threading.Lock()


# ── reading one record ────────────────────────────────────────────────────────

def _lower_keys(r: dict) -> dict:
    return {str(k).strip().lower(): v for k, v in r.items()}


def pick(r: dict, concept: str) -> tuple[Optional[str], Any]:
    """(the field that fed `concept`, its value) — the first alias present
    with a value, else (None, None). `r`'s keys are lower-cased."""
    for k in ALIASES[concept]:
        if k in r and r[k] not in (None, "", []) and not isinstance(r[k], (dict, list)):
            return k, r[k]
    return None, None


def unroll(records: list[dict]) -> list[dict]:
    """One dict per person per test: a record holding a list of tests is
    unrolled, its own scalar fields carried onto each test."""
    out: list[dict] = []
    for raw in records:
        r = _lower_keys(raw)
        nested = next((k for k in _NESTED if isinstance(r.get(k), list)
                       and any(isinstance(x, dict) for x in r[k])), None)
        if nested is None:
            out.append(r)
            continue
        base = {k: v for k, v in r.items() if not isinstance(v, (dict, list))}
        for t in r[nested]:
            if isinstance(t, dict):
                out.append({**base, **_lower_keys(t)})
    return out


def as_passed(v: Any) -> Optional[bool]:
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        return bool(v) if v in (0, 1) else None
    s = re.sub(r"\s+", " ", str(v or "")).strip().lower()
    if s in _NO:          # «не сдал» holds «сдал»: the refusals first
        return False
    if s in _YES:
        return True
    return None


def as_num(v: Any) -> Optional[float]:
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace("%", "").replace(",", ".").strip())
    except ValueError:
        return None


def as_day(v: Any) -> Optional[date]:
    s = str(v or "").strip()
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s) or re.match(r"(\d{2})\.(\d{2})\.(\d{4})", s)
    if not m:
        return None
    try:
        a, b, c = (int(x) for x in m.groups())
        return date(a, b, c) if a > 31 else date(c, b, a)
    except ValueError:
        return None


def _word(v: Any, allowed: tuple[str, ...]) -> Optional[str]:
    """learn's own value for a filter field, folded to the filter's spelling
    («1-2 years», «Food safety» → «1_2_years», «food_safety»); kept as sent
    (cut) when it is none of them."""
    s = re.sub(r"[\s\-]+", "_", str(v or "").strip().lower())
    if not s:
        return None
    if s in allowed:
        return s
    aliases = {"leader": "lider", "lider": "leader"}
    if aliases.get(s) in allowed:
        return aliases[s]
    return s[:40]


def normalise(records: list[dict]) -> tuple[list[dict], dict, list[str]]:
    """(rows, the field map, what is missing). A row is one person's one test
    in the table's own words; the map names the field each concept was read
    from — the first record that carries it."""
    flat = unroll(records)
    fields: dict[str, Optional[str]] = {c: None for c in ALIASES}
    rows: list[dict] = []
    for r in flat:
        got: dict[str, Any] = {}
        for c in ALIASES:
            k, v = pick(r, c)
            if k and fields[c] is None:
                fields[c] = k
            got[c] = v
        if got["name"] is None and got["employee_id"] is None and got["ext_id"] is None:
            continue
        section = _word(got["section"], SECTIONS) or (_word(got["test"], ()) if got["test"] else None)
        if section is None:
            continue
        passed = as_passed(got["passed"])
        score = as_num(got["score"])
        att = as_num(got["attempts"])
        # Kept when it says anything: a verdict, a score, or how many attempts
        # (0 = a test the person has not taken — listed as such).
        if passed is None and score is None and att is None:
            continue
        rows.append({
            "name": re.sub(r"\s+", " ", str(got["name"] or "")).strip()[:200] or str(got["employee_id"] or got["ext_id"]),
            "employee_id": str(got["employee_id"]).strip()[:40] if got["employee_id"] is not None else None,
            "ext_id": str(got["ext_id"]).strip()[:80] if got["ext_id"] is not None else None,
            "position": _word(got["position"], POSITIONS),
            "level": _word(got["level"], LEVELS),
            "section": section,
            "test": str(got["test"]).strip()[:300] if got["test"] is not None else None,
            "score": score, "max_score": as_num(got["max_score"]),
            "passed": passed, "attempts": int(att) if att is not None else None,
            "last_at": as_day(got["last_at"]),
            "department": re.sub(r"\s+", " ", str(got["department"] or "")).strip()[:300] or None,
        })
    missing = []
    if fields["name"] is None and fields["employee_id"] is None and fields["ext_id"] is None:
        missing.append("person")
    if fields["section"] is None and fields["test"] is None:
        missing.append("section")
    if fields["passed"] is None and fields["score"] is None:
        missing.append("passed_or_score")   # attempts alone judge nobody
    if not missing and flat and not rows:
        missing.append("values")            # fields found, values none of the expected
    return rows, fields, missing


# ── placing a person ──────────────────────────────────────────────────────────

def place(db: Session, rows: list[dict]) -> dict:
    """Give every row its person key, Verifix id, cell, brigadir, shift and
    plant. Returns {people, placed, nowhere: [departments placed nowhere]}."""
    from app.services import people as people_svc
    from app.services.kelish import worker_key
    from app.services.tech_audit import code_key, division_key
    from app.services.turnover import cell_map

    cmap = cell_map(db)
    try:
        dirx = people_svc.directory(db)
    except Exception:  # noqa: BLE001 — no directory read yet (a fresh box)
        dirx = {"by_id": {}, "by_key": {}}
    dept_cell: dict[str, Optional[str]] = {}
    nowhere: Counter = Counter()
    people: set[str] = set()
    placed: set[str] = set()
    for r in rows:
        # The Verifix id: the one learn sent, when Verifix knows it; else the
        # ONE worker the name folds to.
        eid = r["employee_id"] if r["employee_id"] in dirx["by_id"] else None
        if eid is None:
            hits = dirx["by_key"].get(worker_key(r["name"]), [])
            if len(hits) == 1:
                eid = hits[0]
        r["employee_id"] = eid
        r["person_key"] = (f"e:{eid}" if eid else f"x:{r['ext_id']}" if r["ext_id"]
                           else f"n:{worker_key(r['name'])}")[:240]
        dep = r["department"] or ""
        if dep not in dept_cell:
            dept_cell[dep] = division_key(dep, cmap) if dep else None
        k = dept_cell[dep]
        if k is None and eid:
            k = code_key(dirx["by_id"][eid].get("code"))
            k = k if k in cmap else None
        c = cmap.get(k) if k else None
        r.update(cell_id=c["id"] if c else None, cell_code=c["code"] if c else None,
                 unit_id=c["manager_id"] if c else None, factory_id=c["factory_id"] if c else None,
                 shift=c["shift"] if c else None)
        people.add(r["person_key"])
        if c:
            placed.add(r["person_key"])
        elif dep:
            nowhere[dep] += 1
    return {"people": len(people), "placed": len(placed),
            "nowhere": [[d, n] for d, n in nowhere.most_common(20)]}


# ── the read ──────────────────────────────────────────────────────────────────

def last_read(db: Session, ok: Optional[bool] = None) -> Optional[AttestRead]:
    q = db.query(AttestRead)
    if ok is not None:
        q = q.filter(AttestRead.ok.is_(ok))
    return q.order_by(AttestRead.id.desc()).first()


def read(db: Session, trigger: str = "admin") -> AttestRead:
    """Read learn whole and replace the stored copy. Never raises: a failure
    is the returned read's `error`, and the stored rows stay."""
    from app.services import learn_attest as la

    if not _lock.acquire(blocking=False):
        rec = AttestRead(trigger=trigger, ok=False, error="busy", finished_at=datetime.now(timezone.utc))
        return rec
    try:
        rec = AttestRead(trigger=trigger)
        db.add(rec)
        db.commit()
        try:
            records, meta, _took = la.fetch(db)
            rows, fields, missing = normalise(records)
            if missing:
                raise la.LearnError("shape", "missing: " + ", ".join(missing))
            where = place(db, rows)
            db.query(AttestScore).delete(synchronize_session=False)
            db.bulk_insert_mappings(AttestScore, rows)
            rec.ok, rec.rows = True, len(rows)
            rec.people, rec.placed = where["people"], where["placed"]
            rec.notes = {"fields": fields, "records": len(records), "nowhere": where["nowhere"],
                         "meta": meta}
        except la.LearnError as e:
            db.rollback()
            rec = db.merge(rec)
            rec.ok, rec.error = False, f"{e.code}: {e.message}"[:500] if e.message else e.code
        except Exception as e:  # noqa: BLE001
            db.rollback()
            rec = db.merge(rec)
            log.exception("attest: the read failed")
            rec.ok, rec.error = False, f"error: {type(e).__name__}"
        rec.finished_at = datetime.now(timezone.utc)
        db.commit()
        log.info("attest: read (%s) — %s", trigger, "ok %s rows" % rec.rows if rec.ok else rec.error)
        return rec
    finally:
        _lock.release()


def state(db: Session) -> dict:
    """What the page and the card say about the copy: the last read, the last
    good one, and the field map it was read with."""
    from app.services import learn_attest as la

    last, good = last_read(db), last_read(db, ok=True)
    iso = lambda d: d.isoformat() if d else None  # noqa: E731
    return {
        "configured": la.config(db)["key_set"],
        "last": {"at": iso(last.finished_at or last.started_at), "ok": last.ok, "error": last.error}
        if last else None,
        "good": {"at": iso(good.finished_at), "rows": good.rows, "people": good.people,
                 "placed": good.placed, "fields": (good.notes or {}).get("fields"),
                 "nowhere": (good.notes or {}).get("nowhere") or []} if good else None,
    }


# ── the clock ─────────────────────────────────────────────────────────────────

def _scheduled() -> None:
    from app.database import SessionLocal
    from app.services import learn_attest as la

    db = SessionLocal()
    try:
        if la.config(db)["key_set"]:
            read(db, "schedule")
    finally:
        db.close()


def _boot() -> None:
    from app.database import SessionLocal
    from app.services import learn_attest as la

    db = SessionLocal()
    try:
        good = last_read(db, ok=True)
        fresh = good and good.finished_at and datetime.now(timezone.utc) - good.finished_at < STALE_AFTER
        if la.config(db)["key_set"] and not fresh:
            read(db, "boot")
    finally:
        db.close()


def register_jobs() -> None:
    """Every hour at :25 Tashkent, and a catch-up read after boot when the
    last good one is older than 70 minutes. Mirrored in passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler, schedule_at
        get_scheduler().add_job(
            _scheduled, trigger=CronTrigger(minute=SCHEDULE_MINUTE, timezone=SCHEDULER_TZ),
            id="attest-read", replace_existing=True)
        schedule_at("attest-boot", datetime.now(timezone.utc) + timedelta(seconds=BOOT_DELAY_S), _boot)
        log.info("attest: jobs registered (hourly at :%02d)", SCHEDULE_MINUTE)
    except Exception:  # noqa: BLE001
        log.exception("attest: could not register the jobs")
