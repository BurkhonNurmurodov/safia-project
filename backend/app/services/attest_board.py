"""«Attestatsiya» — what the kept copy of learn's scores says, per viewer.

ONE answer feeds the page's three views (docs/attestation.md «The pages»):

* **Tayyorlik** — every person tested, a state per section (passed · failed ·
  not taken · taken without a verdict), and per section how many took it,
  passed it, passed it at the FIRST attempt, failed it;
* **Yordam kerak** — every test a person took and did not pass, the hardest
  first (most attempts, then the lowest score);
* **Zaxira** — per cell, the konditers ready to lead it, and whether its
  leader is ready to be a brigadir.

**A state is a reading of learn's own verdicts, never a threshold of ours.**
A test counts as TAKEN when learn reports an attempt (or, with no attempt
count, a verdict or a score); a section is failed when any test taken in it
is not passed, passed when every one is, «taken» when learn sent scores but
no verdict. **Ready** (the platform's reading, 2026-12-19 — the operator has
not ruled on it): a konditer who passed every section learn tests at level
`1_2_years` (or at `leader`) is ready to lead; a leader who passed every
section of level `leader` (or `brigadir`) is ready to be a brigadir — and
either only with NO test failed, at any level. The sections a level has are
the ones learn's answer holds for it.

The stored copy is read once per learn read (`_base`, keyed by the read id)
and cut per request — the viewer's reach first (`people.Scope`, «Xodim
kartasi»' rule), then the filters.
"""
from __future__ import annotations

import threading
from collections import defaultdict
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.models import AttestScore
from app.services.attest_sync import SECTIONS, last_read

LEADER_FROM = ("1_2_years", "leader")       # a konditer complete at one of these
BRIGADIR_FROM = ("leader", "brigadir")      # a leader complete at one of these

_cache: dict = {"read": None, "data": None}
_lock = threading.Lock()


def taken(t: dict) -> bool:
    a = t["attempts"]
    if a is not None:
        return a > 0
    return t["passed"] is not None or t["score"] is not None


def state(tests: Iterable[dict]) -> str:
    """pass · fail · open (scores, no verdict) · none (nothing taken)."""
    took = [t for t in tests if taken(t)]
    if not took:
        return "none"
    if any(t["passed"] is False for t in took):
        return "fail"
    if all(t["passed"] is True for t in took):
        return "pass"
    return "open"


def pct(t: dict) -> Optional[float]:
    """A test's best score as a percent: of its own maximum when learn sends
    one, else the score itself when it already reads as one (≤ 100)."""
    s, m = t["score"], t["max_score"]
    if s is None:
        return None
    if m:
        return round(100 * s / m, 1)
    return round(s, 1) if 0 <= s <= 100 else None


def _row(r: AttestScore) -> dict:
    return {"section": r.section, "level": r.level, "test": r.test, "score": r.score,
            "max_score": r.max_score, "passed": r.passed, "attempts": r.attempts,
            "last_at": r.last_at.isoformat() if r.last_at else None}


def _base(db: Session) -> Optional[dict]:
    """Everybody in the copy, grouped by person — rebuilt when a new read
    lands. None while no read ever stored anything."""
    good = last_read(db, ok=True)
    if good is None:
        return None
    with _lock:
        if _cache["read"] == good.id:
            return _cache["data"]
    people: dict[str, dict] = {}
    levels: dict[str, set] = defaultdict(set)
    for r in db.query(AttestScore).all():
        p = people.get(r.person_key)
        if p is None:
            p = people[r.person_key] = {
                "key": r.person_key, "name": r.name, "employee_id": r.employee_id,
                "positions": defaultdict(int), "cell_id": r.cell_id, "cell_code": r.cell_code,
                "unit_id": r.unit_id, "factory_id": r.factory_id, "shift": r.shift,
                "department": r.department, "tests": []}
        if r.position:
            p["positions"][r.position] += 1
        t = _row(r)
        p["tests"].append(t)
        if r.level and taken(t):
            levels[r.level].add(r.section)
    for p in people.values():
        pos = p.pop("positions")
        p["position"] = max(pos, key=pos.get) if pos else None
    data = {"read": good.id, "at": good.finished_at.isoformat() if good.finished_at else None,
            "people": people, "levels": {k: sorted(v) for k, v in levels.items()}}
    with _lock:
        _cache.update(read=good.id, data=data)
    return data


def complete(tests: list[dict], level: str, need: list[str]) -> bool:
    """Passed a test in every section `level` has."""
    if not need:
        return False
    ok = {t["section"] for t in tests if t["level"] == level and t["passed"] is True}
    return all(s in ok for s in need)


def readiness(p: dict, levels: dict) -> tuple[bool, bool]:
    """(ready to lead a cell, ready to be a brigadir) — the module note. A
    person with any test failed is ready for nothing, whatever level they
    completed: a cell's «0 passed» never names a successor."""
    if any(taken(t) and t["passed"] is not True for t in p["tests"]):
        return False, False
    pos = p["position"]
    lead = pos in (None, "konditer") and any(complete(p["tests"], lv, levels.get(lv, [])) for lv in LEADER_FROM)
    brig = pos == "lider" and any(complete(p["tests"], lv, levels.get(lv, [])) for lv in BRIGADIR_FROM)
    return lead, brig


def summary(p: dict, levels: dict, level: Optional[str] = None) -> dict:
    """One person as the page lists them: a state per section (+ attempts and
    best percent there), the overall state, the readiness flags."""
    tests = [t for t in p["tests"] if level is None or t["level"] == level]
    by_sec: dict[str, list] = defaultdict(list)
    for t in tests:
        by_sec[t["section"]].append(t)
    secs = {}
    for s, ts in by_sec.items():
        took = [t for t in ts if taken(t)]
        best = [x for x in (pct(t) for t in took) if x is not None]
        secs[s] = {"state": state(ts), "attempts": sum(t["attempts"] or 0 for t in took),
                   "first_try": bool(took) and all(t["passed"] is True and (t["attempts"] or 1) == 1 for t in took),
                   "pct": min(best) if best else None}
    lead, brig = readiness(p, levels)
    states = [v["state"] for v in secs.values()]
    overall = ("fail" if "fail" in states else "none" if not states or all(s == "none" for s in states)
               else "pass" if all(s in ("pass", "none") for s in states) else "open")
    last = max((t["last_at"] for t in tests if t["last_at"]), default=None)
    return {"key": p["key"], "name": p["name"], "employee_id": p["employee_id"], "position": p["position"],
            "cell_id": p["cell_id"], "cell_code": p["cell_code"], "unit_id": p["unit_id"],
            "factory_id": p["factory_id"], "shift": p["shift"], "department": p["department"],
            "brigadir": None, "leader": None, "sections": secs, "state": overall, "failed": states.count("fail"),
            "ready_lead": lead, "ready_brigadir": brig, "last_at": last}


# ── the page's answer ─────────────────────────────────────────────────────────

def board(db: Session, scope, *, plants=None, units: Iterable[int] = (), cells: Iterable[int] = (),
          position: Optional[str] = None, level: Optional[str] = None) -> dict:
    from app.services.factory_scope import in_plant
    from app.services.turnover import cell_map

    from app.services.attest_sync import state as read_state
    head = read_state(db)
    base = _base(db)
    cmap = cell_map(db)
    by_id = {c["id"]: c for c in cmap.values()}
    units, cells = set(units or ()), set(cells or ())

    def keep_cell(c: Optional[dict]) -> bool:
        if not scope.covers(c):
            return False
        if c is None:
            return not (units or cells) and plants is None
        return (in_plant(c["factory_id"], plants) and (not units or c["manager_id"] in units)
                and (not cells or c["id"] in cells))

    out_cells = [c for c in cmap.values() if not c["archived"] and keep_cell(c)]
    options = _options(db, [c for c in cmap.values() if not c["archived"] and scope.covers(c)])
    if base is None:
        return {**head, "people": [], "sections": [], "coaching": [], "bench": [], "units_bench": [],
                "levels": {}, "options": options}

    levels = base["levels"]
    people = []
    for p in base["people"].values():
        c = by_id.get(p["cell_id"]) if p["cell_id"] else None
        if not keep_cell(c):
            continue
        if position and p["position"] != position:
            continue
        s = summary(p, levels, level)
        if not s["sections"]:
            continue
        if c:
            s.update(cell_code=c["code"], unit_id=c["manager_id"], brigadir=c["brigadir"],
                     leader=c["leader"], shift=c["shift"], factory_id=c["factory_id"])
        people.append(s)
    order = {"fail": 0, "open": 1, "none": 2, "pass": 3}
    people.sort(key=lambda s: (order[s["state"]], -s["failed"],
                               -sum(v["attempts"] for v in s["sections"].values()), s["name"]))
    return {**head, "levels": levels, "people": people, "sections": _sections(people),
            "coaching": _coaching(base, people, level),
            "bench": _bench(out_cells, people, base, levels),
            "units_bench": _units_bench(out_cells, people), "options": options}


def _sections(people: list[dict]) -> list[dict]:
    out = []
    for s in SECTIONS:
        took = passed = first = failed = 0
        for p in people:
            v = p["sections"].get(s)
            if not v or v["state"] == "none":
                continue
            took += 1
            passed += v["state"] == "pass"
            first += v["first_try"]
            failed += v["state"] == "fail"
        out.append({"section": s, "took": took, "passed": passed, "first_try": first, "failed": failed})
    return out


def _coaching(base: dict, people: list[dict], level: Optional[str]) -> list[dict]:
    """Every taken, not-passed test of the people listed — hardest first."""
    out = []
    for s in people:
        if s["state"] != "fail":
            continue
        for t in base["people"][s["key"]]["tests"]:
            if (level and t["level"] != level) or not taken(t) or t["passed"] is not False:
                continue
            out.append({"key": s["key"], "name": s["name"], "employee_id": s["employee_id"],
                        "position": s["position"], "cell_id": s["cell_id"], "cell_code": s["cell_code"],
                        "brigadir": s.get("brigadir"), "unit_id": s["unit_id"],
                        "section": t["section"], "level": t["level"], "test": t["test"],
                        "pct": pct(t), "attempts": t["attempts"], "last_at": t["last_at"]})
    out.sort(key=lambda r: (-(r["attempts"] or 0), r["pct"] if r["pct"] is not None else 101, r["name"]))
    return out


def _who(p: dict) -> dict:
    return {"key": p["key"], "name": p["name"], "employee_id": p["employee_id"]}


def _bench(cells: list[dict], people: list[dict], base: dict, levels: dict) -> list[dict]:
    """Per cell: who could lead it, and whether its leader could be a
    brigadir. Cells with tested people and nobody ready come first, cells
    nobody in learn works in last — those say nothing about a bench."""
    from app.services.kelish import worker_key

    by_cell: dict[int, list] = defaultdict(list)
    for p in people:
        if p["cell_id"]:
            by_cell[p["cell_id"]].append(p)
    by_name: dict[str, list] = defaultdict(list)
    for p in base["people"].values():
        by_name[worker_key(p["name"])].append(p)
    out = []
    for c in cells:
        here = by_cell.get(c["id"], [])
        lead = None
        if c["leader"]:
            hits = by_name.get(worker_key(c["leader"]), [])
            if len(hits) == 1:
                lead = readiness(hits[0], levels)[1]
        out.append({"cell_id": c["id"], "cell_code": c["code"], "leader": c["leader"],
                    "brigadir": c["brigadir"], "unit_id": c["manager_id"], "shift": c["shift"],
                    "tested": len(here), "passed": sum(p["state"] == "pass" for p in here),
                    "ready": [_who(p) for p in here if p["ready_lead"]],
                    "leader_ready": lead})
    out.sort(key=lambda b: (b["tested"] == 0, len(b["ready"]) > 0, b["cell_code"] or ""))
    return out


def _units_bench(cells: list[dict], people: list[dict]) -> list[dict]:
    """Per unit: the leaders ready to be a brigadir."""
    units: dict[int, dict] = {}
    for c in cells:
        if c["manager_id"] and c["manager_id"] not in units:
            units[c["manager_id"]] = {"unit_id": c["manager_id"], "brigadir": c["brigadir"],
                                      "shift": c["shift"], "ready": []}
    for p in people:
        if p["ready_brigadir"] and p["unit_id"] in units:
            units[p["unit_id"]]["ready"].append(_who(p))
    return sorted(units.values(), key=lambda u: (-len(u["ready"]), u["brigadir"] or ""))


def _options(db: Session, cells: list[dict]) -> dict:
    """The brigadirs and cells the viewer may filter by (the plant is the
    shared switcher's)."""
    units: dict[int, dict] = {}
    for c in cells:
        if c["manager_id"] and c["manager_id"] not in units:
            units[c["manager_id"]] = {"id": c["manager_id"], "name": c["brigadir"], "shift": c["shift"],
                                      "factory_id": c["factory_id"]}
    return {"units": sorted(units.values(), key=lambda u: (u["name"] or "")),
            "cells": sorted(({"id": c["id"], "code": c["code"], "unit_id": c["manager_id"],
                              "factory_id": c["factory_id"]} for c in cells), key=lambda c: c["code"] or "")}


# ── one person, one cell ──────────────────────────────────────────────────────

def person(db: Session, *, employee_id: Optional[str] = None, name: Optional[str] = None) -> Optional[dict]:
    """A person's tests (by Verifix id, else by the folded name when it names
    ONE person in the copy), with their summary. None when learn has nothing."""
    from app.services.kelish import worker_key

    base = _base(db)
    if base is None:
        return None
    p = base["people"].get(f"e:{employee_id}") if employee_id else None
    if p is None and name:
        hits = [x for x in base["people"].values() if worker_key(x["name"]) == worker_key(name)]
        p = hits[0] if len(hits) == 1 else None
    if p is None:
        return None
    s = summary(p, base["levels"])
    tests = sorted(p["tests"], key=lambda t: (SECTIONS.index(t["section"]) if t["section"] in SECTIONS else 99,
                                              t["level"] or "", t["test"] or ""))
    return {**s, "tests": [{**t, "pct": pct(t), "taken": taken(t)} for t in tests], "at": base["at"]}


def cell(db: Session, cell_id: int) -> Optional[dict]:
    """The line on /cells/:id — the cell's tested people in three counts and
    its ready successors."""
    base = _base(db)
    if base is None:
        return None
    here = [summary(p, base["levels"]) for p in base["people"].values() if p["cell_id"] == cell_id]
    if not here:
        return {"tested": 0, "passed": 0, "failed": 0, "ready": []}
    return {"tested": len(here), "passed": sum(s["state"] == "pass" for s in here),
            "failed": sum(s["state"] == "fail" for s in here),
            "ready": [_who(s) for s in here if s["ready_lead"]]}
