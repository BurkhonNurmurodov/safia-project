"""«KRU auditlari» (/kru-audits) — the KRU department's audits on a page of
their own (docs/audits.md «KRU auditlari», 2026-12-16).

The operator's model of the data, stated with the page: **KRU walks into a
cell, finds every minus there and gives the cell ONE score for that day.** A
minus carries the score of the audit it was found in — three minuses of one
audit all read 97 — so a score is never counted per minus. Hence:

- **An audit** is (place, day, score). A place is a cell of ours (placed by
  `tech_audit.division_keys`, as everywhere) or a panel area on no cell.
  KRU's «По дням» grid (`panel_audit_days`, kind «kru») holds every audit,
  100 % ones included; «Минусы» (`panel_audit_rows`) holds the minuses, each
  joined to its audit by place, day and score (`SAME` apart). On one place,
  one day and one score is ONE audit — KRU writes a department's audit onto a
  row per cell — the rule «Brigadirlar KPI» reads KRU by.
- **A place's average** over a period = the sum of its audits' scores ÷ the
  number of its audits (the operator's example: 97, 92, 70 → 86.3).
- **A brigadir, a shift, the plant** = the plain average of their places'
  averages: each place weighs the same, however often it was audited. A
  place nobody audited is not in it.
- **AXO is a unit of its own** (the operator, 2026-12-16): an area whose panel
  name says «Ахо» (`tasker_results.AXO_WORKSHOP`) is AXO's even when it
  carries a cell's code, and never part of a cell's score. Every other area
  on no cell is the brigadir's whose name it carries (`panel_audits._room_brig`)
  or «Boshqa joylar».
- The page's headline average is over the production places in scope (cells
  and the brigadirs' rooms) — AXO and the other places have their own bars on
  the units chart, and stand alone only when the filters keep nothing else.

A filter on WHAT was found (section, question, TOP, photo, inspector, day)
keeps the minuses it names and the audits holding at least one of them.
"""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import date, timedelta
from statistics import mean
from typing import Optional

from sqlalchemy import exists, false, or_
from sqlalchemy.orm import Session

from app.models import PanelAuditDay, PanelAuditPhoto, PanelAuditRow, PanelAuditSection
from app.services import panel_audits as pa

KIND = "kru"
SAME = 0.11                 # a minus's «total» and the grid's score are one audit within this
TARGET = 80.0               # «Brigadirlar KPI»' KRU line (docs/kpi.md)
QUESTIONS_TOP = 12          # the Pareto's rows
SECTIONS_TOP = 11           # the treemap's tiles before «other»
SORTS = {"day": "day", "place": "workshop", "total": "total", "rating": "rating", "task": "task",
         "question": "question", "top": "top", "inspector": "inspector"}
UNIT_KINDS = ("axo", "other", "none")


def band_of(v: Optional[float]) -> Optional[str]:
    """The page's bands, lower bound INCLUDED — 80.0 passes the KPI line, so
    it is never painted below it (`kruUtil.BANDS` is the browser's twin)."""
    if v is None:
        return None
    return "a90" if v >= 90 else "a80" if v >= 80 else "a70" if v >= 70 else "low"


def _avg(xs) -> Optional[float]:
    xs = [x for x in xs if x is not None]
    return round(mean(xs), 1) if xs else None


# ── places ────────────────────────────────────────────────────────────────────

class Places:
    """Where each panel workshop stands — ONE cell map (as on the period's
    last day) and ONE brigadir list for the call, every workshop placed once."""

    def __init__(self, db: Session, d2: date):
        from app.services.tasker_results import AXO_WORKSHOP

        self.axo = AXO_WORKSHOP
        self.cmap = pa._cmap(db, d2)
        self.brigs = pa._brigs(db)
        self._memo: dict[tuple, list[dict]] = {}

    def of(self, workshop: Optional[str], workshop_id: Optional[int]) -> list[dict]:
        k = (workshop, workshop_id)
        hit = self._memo.get(k)
        if hit is None:
            hit = self._memo[k] = self._place(workshop, workshop_id)
        return hit

    def _place(self, w: Optional[str], wid: Optional[int]) -> list[dict]:
        area = {"key": f"w:{wid}" if wid is not None else f"w:{w or '—'}", "cell": None,
                "name": _shop(w), "shift": None, "manager_id": None, "brigadir": None}
        if self.axo.search(w or ""):
            return [{**area, "kind": "axo", "unit": "axo"}]
        ks = pa._keys(w, wid, self.cmap)
        if ks:
            out = []
            for k in ks:
                c = self.cmap[k]
                mid = c.get("manager_id")
                out.append({"key": f"c:{k}", "kind": "cell", "unit": f"m:{mid}" if mid else "none",
                            "cell": {"key": k, "id": c.get("id"), "code": c.get("code"), "leader": c.get("leader")},
                            "name": None, "shift": c.get("shift"), "manager_id": mid, "brigadir": c.get("brigadir")})
            return out
        room = pa._room_brig(w, self.brigs)
        if room:
            return [{**area, "kind": "room", "unit": f"m:{room['manager_id']}", "shift": room.get("shift"),
                     "manager_id": room["manager_id"], "brigadir": room.get("brigadir")}]
        return [{**area, "kind": "other", "unit": "other"}]


def _shop(w: Optional[str]) -> str:
    """The panel names an area «1 - 2811 - Фасовка»: its list number means
    nothing outside the panel (`auditUtil.shopLabel`'s twin)."""
    return re.sub(r"^\s*\d{1,3}\s*-\s*(?=\d)", "", w or "").strip() or "—"


def _in_scope(p: dict, f: dict) -> bool:
    return ((f.get("shift") is None or p.get("shift") == f["shift"])
            and (not f.get("unit") or p["unit"] in f["unit"])
            and (not f.get("place") or p["key"] in f["place"]))


def _what(f: dict) -> bool:
    """A filter on what was found — it narrows the audits to those holding it."""
    return bool(f.get("task") or f.get("question") or f.get("top") or f.get("photo")
                or f.get("inspector") or f.get("day"))


def _minus_query(db: Session, d1: date, d2: date, f: dict, *cols):
    W = PanelAuditRow
    q = db.query(*cols) if cols else db.query(W)
    q = q.filter(W.kind == KIND, W.day >= d1, W.day <= d2)
    if f.get("day"):
        q = q.filter(W.day == f["day"])
    if f.get("inspector"):
        q = q.filter(W.inspector.in_(f["inspector"]))
    if f.get("task"):
        q = q.filter(W.task.in_(f["task"]))
    if f.get("question"):
        q = q.filter(W.question == f["question"])
    if f.get("top"):
        q = q.filter(W.top.isnot(None))
    if f.get("photo") in ("yes", "no"):
        has = exists().where(PanelAuditPhoto.question_id == W.question_id)
        if f["photo"] == "yes":
            q = q.filter(has)
        else:                                  # «none» only where the section was read
            q = q.filter(~has, exists().where(PanelAuditSection.task_id == W.task_id))
    return q


def _scope_filter(db: Session, q, d1: date, d2: date, f: dict, P: Places):
    """`q` kept to the workshops whose place is in the Smena → Bo'linma →
    Joy scope (a place is worked out in Python, so the workshops are named)."""
    if f.get("shift") is None and not f.get("unit") and not f.get("place"):
        return q
    W = PanelAuditRow
    hit = []
    for w, wid in (db.query(W.workshop, W.workshop_id).filter(W.kind == KIND, W.day >= d1, W.day <= d2)
                   .distinct()):
        if any(_in_scope(p, f) for p in P.of(w, wid)):
            hit.append(pa._shop_is(w, wid))
    return q.filter(or_(*hit) if hit else false())


# ── the audits ────────────────────────────────────────────────────────────────

def _audits(db: Session, d1: date, d2: date, f: dict, P: Places) -> dict:
    """{place key: {"place": place, "visits": [audit…]}} plus the minuses'
    questions and sections — every audit of the period in scope, each with
    the minuses found in it."""
    W = PanelAuditRow
    out: dict[str, dict] = {}

    def visit(p: dict, day: date, score: Optional[float]) -> dict:
        slot = out.setdefault(p["key"], {"place": p, "visits": []})
        for v in slot["visits"]:
            if v["day"] == day and (
                    (score is None or v["score"] is None) or abs(v["score"] - score) <= SAME):
                if v["score"] is None:
                    v["score"] = score
                return v
        v = {"day": day, "score": score, "minuses": 0, "top": 0}
        slot["visits"].append(v)
        return v

    what = _what(f)
    if not what:
        D = PanelAuditDay
        for w, wid, day, rating in (db.query(D.workshop, D.workshop_id, D.day, D.rating)
                                    .filter(D.kind == KIND, D.day >= d1, D.day <= d2)):
            for p in P.of(w, wid):
                if _in_scope(p, f):
                    visit(p, day, round(float(rating), 2))

    questions: dict[str, dict] = defaultdict(lambda: {"minuses": 0, "top": 0, "places": set()})
    sections: dict[str, int] = defaultdict(int)
    minuses = top = 0
    rows = _minus_query(db, d1, d2, f, W.workshop, W.workshop_id, W.day, W.total, W.task, W.question, W.top)
    for w, wid, day, total, task, question, t in rows:
        ps = [p for p in P.of(w, wid) if _in_scope(p, f)]
        if not ps or day is None:
            continue
        minuses += 1
        top += 1 if t is not None else 0
        qq = questions[question or "—"]
        qq["minuses"] += 1
        qq["top"] += 1 if t is not None else 0
        sections[task or "—"] += 1
        for p in ps:
            qq["places"].add(p["key"])
            v = visit(p, day, round(float(total), 2) if total is not None else None)
            v["minuses"] += 1
            v["top"] += 1 if t is not None else 0
    return {"places": out, "questions": questions, "sections": sections, "minuses": minuses, "top": top}


def _place_avg(slot: dict) -> Optional[float]:
    """Σ its audits' scores ÷ its audits — UNROUNDED, so an average of places
    is taken from the places' exact figures; printed to one decimal."""
    xs = [v["score"] for v in slot["visits"] if v["score"] is not None]
    return sum(xs) / len(xs) if xs else None


def _r1(v: Optional[float]) -> Optional[float]:
    return None if v is None else round(v, 1)


def _headline(places: dict) -> tuple[list[dict], bool]:
    """The places the headline is over: production's (cells and the
    brigadirs' rooms) — or every place, when the scope keeps none of them."""
    prod = [s for s in places.values() if s["place"]["kind"] in ("cell", "room") and _place_avg(s) is not None]
    if prod:
        return prod, True
    return [s for s in places.values() if _place_avg(s) is not None], False


def _unit_of(p: dict) -> dict:
    u = p["unit"]
    if u.startswith("m:"):
        return {"key": u, "kind": "brig", "id": p["manager_id"], "name": p["brigadir"], "shift": p["shift"]}
    return {"key": u, "kind": u, "id": None, "name": None, "shift": None}


def _place_out(p: dict) -> dict:
    return {"key": p["key"], "kind": p["kind"], "cell": p["cell"], "name": p["name"], "unit": p["unit"],
            "shift": p["shift"], "brigadir": p["brigadir"]}


def analysis(db: Session, d1: date, d2: date, f: dict) -> dict:
    P = Places(db, d2)
    A = _audits(db, d1, d2, f, P)
    places = A["places"]
    head, prod = _headline(places)

    bands = {"a90": 0, "a80": 0, "a70": 0, "low": 0}
    for s in head:
        bands[band_of(_r1(_place_avg(s)))] += 1

    # The audit map: every place in scope, weakest first, each audit a dot.
    rows = []
    for s in places.values():
        vs = sorted(s["visits"], key=lambda v: (v["day"], v["score"] or 0))
        rows.append({**_place_out(s["place"]), "avg": _r1(_place_avg(s)), "raw": _place_avg(s), "audits": len(vs),
                     "minuses": sum(v["minuses"] for v in vs),
                     "visits": [{"day": v["day"].isoformat(), "score": v["score"], "minuses": v["minuses"],
                                 "top": v["top"]} for v in vs]})
    rows.sort(key=lambda r: (r["avg"] if r["avg"] is not None else 999, -r["minuses"]))

    # Units: a brigadir, AXO, the other places — the average of their places' averages.
    units: dict[str, dict] = {}
    for r, s in ((r, places[r["key"]]) for r in rows):
        u = units.setdefault(r["unit"], {**_unit_of(s["place"]), "dots": [], "audits": 0, "minuses": 0})
        u["audits"] += r["audits"]
        u["minuses"] += r["minuses"]
        if r["raw"] is not None:
            u["dots"].append({"key": r["key"], "avg": r["avg"], "raw": r.pop("raw")})
        else:
            r.pop("raw")
    unit_list = []
    for u in units.values():
        u["avg"] = _avg(d.pop("raw") for d in u["dots"])
        u["places"] = len(u["dots"])
        unit_list.append(u)
    unit_list.sort(key=lambda u: (u["kind"] != "brig", u["avg"] if u["avg"] is not None else 999))

    # Day by day: the mean of the day's audits over the headline's places.
    days: dict[date, list[float]] = defaultdict(list)
    for s in head:
        for v in s["visits"]:
            if v["score"] is not None:
                days[v["day"]].append(v["score"])
    trend = [{"day": d.isoformat(), "avg": _avg(xs), "audits": len(xs)} for d, xs in sorted(days.items())]

    # The Pareto of reasons and the sections' whole.
    q_sorted = sorted(A["questions"].items(), key=lambda kv: (-kv[1]["minuses"], kv[0]))
    s_sorted = sorted(A["sections"].items(), key=lambda kv: (-kv[1], kv[0]))
    sec = [{"name": k, "minuses": n} for k, n in s_sorted[:SECTIONS_TOP]]
    if len(s_sorted) > SECTIONS_TOP:
        sec.append({"name": None, "minuses": sum(n for _, n in s_sorted[SECTIONS_TOP:]),
                    "other": len(s_sorted) - SECTIONS_TOP})

    # The same span just before, for the change in the headline.
    span = (d2 - d1).days + 1
    p2 = d1 - timedelta(days=1)
    prev_head, _ = _headline(_audits(db, p2 - timedelta(days=span - 1), p2, f, P)["places"])

    all_visits = [v for s in places.values() for v in s["visits"]]
    return {
        "avg": _avg(_place_avg(s) for s in head), "prev_avg": _avg(_place_avg(s) for s in prev_head),
        "production": prod, "places": len(head), "target": TARGET,
        "audits": len(all_visits), "clean": sum(1 for v in all_visits if v["minuses"] == 0),
        "minuses": A["minuses"], "top": A["top"],
        "bands": bands, "map": rows, "units": unit_list, "trend": trend,
        "questions": [{"name": k, "minuses": v["minuses"], "top": v["top"], "places": len(v["places"])}
                      for k, v in q_sorted[:QUESTIONS_TOP]],
        "questions_n": len(q_sorted), "sections": sec,
    }


# ── the register ──────────────────────────────────────────────────────────────

def rows(db: Session, d1: date, d2: date, f: dict, q: str = "", sort: str = "day", desc: bool = True,
         page: int = 1, size: int = 50) -> dict:
    W = PanelAuditRow
    P = Places(db, d2)
    query = _scope_filter(db, _minus_query(db, d1, d2, f), d1, d2, f, P)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(or_(W.workshop.ilike(like), W.inspector.ilike(like), W.task.ilike(like),
                                 W.question.ilike(like), W.comment.ilike(like)))
    total = query.count()
    col = getattr(W, SORTS.get(sort, "day"))
    order = [col.desc().nullslast() if desc else col.asc().nullsfirst(), W.id.desc()]
    page = max(1, page)
    items = query.order_by(*order).offset((page - 1) * size).limit(size).all()

    photos: dict[int, list[str]] = defaultdict(list)
    qids = [r.question_id for r in items if r.question_id is not None]
    if qids:
        for qid, path in (db.query(PanelAuditPhoto.question_id, PanelAuditPhoto.path)
                          .filter(PanelAuditPhoto.question_id.in_(qids))
                          .order_by(PanelAuditPhoto.question_id, PanelAuditPhoto.n)):
            photos[qid].append(path)

    # How many minuses each row's audit holds — the record says «n minuses in this audit».
    per_audit: dict[tuple, int] = defaultdict(int)
    days = {r.day for r in items if r.day}
    shops = {(r.workshop, r.workshop_id) for r in items}
    if items and days:
        for w, wid, day, score in (db.query(W.workshop, W.workshop_id, W.day, W.total)
                                   .filter(W.kind == KIND, W.day.in_(days))):
            if (w, wid) in shops:
                per_audit[(w, wid, day, score)] += 1

    out = []
    for r in items:
        ps = P.of(r.workshop, r.workshop_id)
        out.append({
            "id": r.id, "day": r.day.isoformat() if r.day else None, "workshop": r.workshop,
            "places": [_place_out(p) for p in ps], "inspector": r.inspector, "total": r.total, "rating": r.rating,
            "task": r.task, "task_id": r.task_id, "question": r.question, "comment": r.comment, "top": r.top,
            "photos": photos.get(r.question_id, []),
            "in_audit": per_audit.get((r.workshop, r.workshop_id, r.day, r.total), 1),
        })
    return {"total": total, "page": page, "size": size, "rows": out}


# ── the filters' lists ────────────────────────────────────────────────────────

def facets(db: Session, d1: date, d2: date) -> dict:
    """Every place and unit the period's audits and minuses reach, with what
    the Smena → Bo'linma → Joy filters list them by, and the sections and
    inspectors of its minuses."""
    from sqlalchemy import func

    W, D = PanelAuditRow, PanelAuditDay
    P = Places(db, d2)
    places: dict[str, dict] = {}
    units: dict[str, dict] = {}

    def add(w, wid, n):
        for p in P.of(w, wid):
            x = places.setdefault(p["key"], {**_place_out(p), "minuses": 0})
            x["minuses"] += n
            u = units.setdefault(p["unit"], {**_unit_of(p), "minuses": 0})
            u["minuses"] += n

    for w, wid, n in (db.query(W.workshop, W.workshop_id, func.count())
                      .filter(W.kind == KIND, W.day >= d1, W.day <= d2).group_by(W.workshop, W.workshop_id)):
        add(w, wid, n)
    for w, wid in (db.query(D.workshop, D.workshop_id).filter(D.kind == KIND, D.day >= d1, D.day <= d2)
                   .distinct()):
        add(w, wid, 0)

    def counts(col):
        return [{"value": v, "count": n} for v, n in
                db.query(col, func.count()).filter(W.kind == KIND, W.day >= d1, W.day <= d2, col.isnot(None))
                .group_by(col).order_by(func.count().desc()).all()]

    return {"places": sorted(places.values(), key=lambda p: ((p["cell"] or {}).get("code") or "~" + p["name"])),
            "units": list(units.values()), "task": counts(W.task), "inspector": counts(W.inspector)}


def coverage(db: Session, d1: date, d2: date) -> dict:
    """The minuses' coverage (`panel_audits.coverage`) plus the months whose
    «По дням» grid — the 100 % audits — was never read."""
    cov = pa.coverage(db, KIND, d1, d2)
    st = pa.state(db)["months"].get(KIND) or {}
    cov["days_missing"] = [m for m in cov["months"] if not (st.get(m) or {}).get("days_at")]
    return cov
