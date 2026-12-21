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
- **The units are VERIFIX's** (the operator, 2026-12-17: «On this page work
  with verifix data, not our platform's … Unit them by verifix ownership.
  Exclude AXO under one AXO unit»): a cell's unit is the working brigadir
  Verifix stands nearest above it, never the cells register's (`Org`).
- **AXO is ONE unit of its own** (the operator, 2026-12-16 and 2026-12-17): an
  area whose panel name says «Ахо» (`tasker_results.AXO_WORKSHOP`) is AXO's
  even when it carries a cell's code, and so is a cell Verifix puts under AXO
  (`Org`); neither is ever part of production's score. Every other area on no
  cell is the brigadir's whose name it carries (a «room») or «Boshqa joylar».
- The page's headline average is over the production places in scope (cells
  and the brigadirs' rooms) — AXO and the other places have their own bars on
  the units chart, and stand alone only when the filters keep nothing else.

A filter on WHAT was found (section, question, TOP, photo, inspector, day)
keeps the minuses it names and the audits holding at least one of them.
"""
from __future__ import annotations

import re
import threading
from collections import defaultdict
from datetime import date, timedelta
from statistics import mean
from typing import Optional

from sqlalchemy import exists, false, or_
from sqlalchemy.orm import Session

from app.models import Manager, PanelAuditDay, PanelAuditPhoto, PanelAuditRow, PanelAuditSection
from app.services import panel_audits as pa, verifix_org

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


# ── whose unit: Verifix's ─────────────────────────────────────────────────────

# AXO on Verifix: a subdivision named «АХО» anywhere above a cell or a
# brigadir's org unit — «Отдел АХО» (Uchtepa's washing, «Мойка N смена» under
# it, its brigadirs plain «Бригадир») and «АХО (Келес)», as Verifix stood on
# 2026-12-17 — or a job naming it («Бригадир АХО 9 час» — HR's grid in
# `category_compliance`). The panel's own «Ахо» areas are `AXO_WORKSHOP`'s.
AXO_VFX = re.compile(r"\b(?:ахо|axo)\b", re.IGNORECASE)
TREE_DEPTH = 12             # `verifix_org.plant_of`'s walk to the top
NONE = {"unit": "none", "manager_id": None, "brigadir": None, "shift": None}
AXO = {"unit": "axo", "manager_id": None, "brigadir": None, "shift": None}

# The stored org's cells and brigadirs, worked out once per Verifix read.
_org_lock = threading.Lock()
_org_memo: dict = {"at": None, "org": None, "val": None}


def _org_reads(org: dict, at) -> tuple[dict, dict]:
    with _org_lock:
        if _org_memo["at"] == at and _org_memo["org"] is org:
            return _org_memo["val"]
    divs, emps, jobs = org.get("divs") or {}, org.get("emps") or {}, org.get("jobs") or {}
    val = (verifix_org.cell_nodes(divs, emps, jobs)["nodes"], verifix_org.brigadir_holders(emps, jobs))
    with _org_lock:
        _org_memo.update(at=at, org=org, val=val)
    return val


class Org:
    """The page's units as VERIFIX draws them (the operator, 2026-12-17).

    Read off the STORED org (`verifix_org.stored`, re-read by the sync job
    every 10 minutes) — the page never waits on Verifix. A cell's unit is the
    WORKING brigadir standing nearest above its Verifix subdivision (itself and
    up to `BRIGADIR_DEPTH` ancestors — the walk of «Brigadirlar KPI» and the
    reports' scope): the unit here tied to that person (`m:<id>`, named and
    shifted as that unit — one person heading two units is read in the cell's
    own), else the person as Verifix spells them (`v:<Verifix id>`, the cell's
    shift here). It is AXO's — ONE unit, whoever its brigadirs are — when a
    subdivision named «АХО» stands anywhere above it, or every brigadir it
    reaches is AXO's (such a subdivision above their org unit, or an AXO job).
    Two production brigadirs on one level: the one heading the cell's unit
    here, if Verifix lists them there, else nobody's. A cell Verifix does not
    carry, or with no working brigadir over it, is «Brigadirsiz».

    `ok` False — no usable read stored: the cells register decides, which the
    live sync keeps to Verifix, and the page says so (`units_by`).
    """

    def __init__(self, db: Session):
        org, at = verifix_org.stored(db)
        self.ok = bool(org) and verifix_org.guard(org) is None
        self.at = at
        self.units = {m.id: m for m in db.query(Manager).filter(Manager.archived.is_(False))}
        self._memo: dict = {}
        if not self.ok:
            return
        self.divs = org.get("divs") or {}
        self.emps = org.get("emps") or {}
        self.jobs = org.get("jobs") or {}
        self.nodes, self.holders = _org_reads(org, at)
        self.by_vfx: dict[str, list[int]] = defaultdict(list)
        for m in sorted(self.units.values(), key=lambda m: m.id):
            if m.vfx_employee_id:
                self.by_vfx[m.vfx_employee_id].append(m.id)

    def _axo_above(self, nid: Optional[str]) -> bool:
        """A subdivision named «АХО» from `nid` up to the top of the tree."""
        k = ("axo", nid)
        if k not in self._memo:
            hit, cur = False, nid
            for _ in range(TREE_DEPTH):
                d = self.divs.get(cur or "")
                if not d:
                    break
                if AXO_VFX.search(d.get("name") or ""):
                    hit = True
                    break
                cur = d.get("parent")
            self._memo[k] = hit
        return self._memo[k]

    def _axo_person(self, vfx_id: Optional[str]) -> bool:
        """A Verifix brigadir of AXO's: their org unit under «АХО», or their job."""
        e = self.emps.get(vfx_id or "") or {}
        return bool(e) and (self._axo_above(e.get("unit"))
                            or bool(AXO_VFX.search(verifix_org.job_name({"jobs": self.jobs}, e.get("job")))))

    def _walk(self, nid: str) -> list:
        """The brigadirs of the nearest level from the cell upward that holds any."""
        cur = nid
        for _ in range(verifix_org.BRIGADIR_DEPTH + 1):
            if not cur:
                break
            if self.holders.get(cur):
                return self.holders[cur]
            cur = (self.divs.get(cur) or {}).get("parent")
        return []

    def _unit(self, b: dict, here: Optional[int]) -> dict:
        """A Verifix brigadir as this page's unit: the unit here tied to them
        (or, untied, the ONE untied unit named as them), else themselves."""
        k = (b["id"], here)
        if k not in self._memo:
            ids = self.by_vfx.get(b["id"]) or [
                m.id for m in self.units.values()
                if not m.vfx_employee_id and verifix_org.same_person(m.name or "", b["name"])]
            mid = here if here in ids else (ids[0] if len(ids) == 1 else None)
            if mid is not None:
                m = self.units[mid]
                self._memo[k] = {"unit": f"m:{mid}", "manager_id": mid, "brigadir": m.name, "shift": m.shift}
            else:
                self._memo[k] = {"unit": f"v:{b['id']}", "manager_id": None,
                                 "brigadir": verifix_org.profile_name(b["name"]) or b["name"], "shift": None}
        return self._memo[k]

    def of_cell(self, key: str, c: dict) -> dict:
        """{unit, manager_id, brigadir, shift} of a cell of ours (its `cmap` row)."""
        here = c.get("manager_id")
        if not self.ok:
            return ({"unit": f"m:{here}", "manager_id": here, "brigadir": c.get("brigadir"), "shift": c.get("shift")}
                    if here else NONE)
        node = self.nodes.get(key)
        if not node:
            return NONE
        if self._axo_above(node["id"]):
            return AXO
        bs = self._walk(node["id"])
        if not bs:
            return NONE
        prod = [b for b in bs if not self._axo_person(b["id"])]
        if not prod:
            return AXO
        if len(prod) > 1:
            prod = [b for b in prod if here is not None and here in (self.by_vfx.get(b["id"]) or ())]
            if len(prod) != 1:
                return NONE
        return self._unit(prod[0], here)

    def rooms(self, brigs: list) -> list[tuple[dict, str, str]]:
        """(unit, surname skeleton, first-name skeleton) of everybody an area's
        name may carry: the units here (`panel_audits._brigs`) and the working
        Verifix brigadirs tied to none of them; an AXO brigadir's is AXO."""
        out = []
        for info, sur, first in brigs:
            m = self.units.get(info["manager_id"])
            if self.ok and m is not None and self._axo_person(m.vfx_employee_id):
                out.append((AXO, sur, first))
            else:
                out.append(({"unit": f"m:{info['manager_id']}", "manager_id": info["manager_id"],
                             "brigadir": info.get("brigadir"), "shift": info.get("shift")}, sur, first))
        if not self.ok:
            return out
        named = [m.name or "" for m in self.units.values()]
        for hs in self.holders.values():
            for b in hs:
                if b["id"] in self.by_vfx or any(verifix_org.same_person(n, b["name"]) for n in named):
                    continue
                w = [pa._skel(x) for x in pa._words(verifix_org.profile_name(b["name"]) or b["name"])][:2]
                if len(w) == 2 and len(w[0]) >= 3 and w[1]:
                    u = AXO if self._axo_person(b["id"]) else self._unit(b, None)
                    out.append((u, w[0], w[1]))
        return out


def _room(workshop: Optional[str], rooms: list) -> Optional[dict]:
    """The ONE person an area's name carries — surname AND first name, either
    order, on the consonants (`panel_audits._room_brig`'s rule)."""
    words = {pa._skel(x) for x in pa._words(workshop)}
    hit = {u["unit"]: u for u, sur, first in rooms if sur in words and first in words}
    return next(iter(hit.values())) if len(hit) == 1 else None


# ── places ────────────────────────────────────────────────────────────────────

class Places:
    """Where each panel workshop stands — ONE cell map (as on the period's
    last day), ONE Verifix read and ONE list of brigadirs for the call, every
    workshop placed once."""

    def __init__(self, db: Session, d2: date):
        from app.services.tasker_results import AXO_WORKSHOP

        self.axo = AXO_WORKSHOP
        self.cmap = pa._cmap(db, d2)
        self.org = Org(db)
        self.rooms = self.org.rooms(pa._brigs(db))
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
                u = self.org.of_cell(k, c)
                axo = u["unit"] == "axo"
                out.append({"key": f"c:{k}", "kind": "axo" if axo else "cell", "unit": u["unit"],
                            # «Egasi» — the leader Verifix seats in the cell — names it.
                            "cell": {"key": k, "id": c.get("id"), "code": c.get("code"), "owner": c.get("owner"),
                                     "leader": c.get("leader")},
                            "name": None, "shift": None if axo else (u["shift"] or c.get("shift")),
                            "manager_id": u["manager_id"], "brigadir": u["brigadir"]})
            return out
        room = _room(w, self.rooms)
        if room and room["unit"] == "axo":
            return [{**area, "kind": "axo", "unit": "axo"}]
        if room:
            return [{**area, "kind": "room", "unit": room["unit"], "shift": room["shift"],
                     "manager_id": room["manager_id"], "brigadir": room["brigadir"]}]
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
    """A unit: a brigadir (`m:` a unit here, `v:` one only Verifix holds),
    AXO, the other places, nobody's. A brigadir's shift is settled from their
    places (`_shifts`)."""
    u = p["unit"]
    if u.startswith(("m:", "v:")):
        return {"key": u, "kind": "brig", "id": p["manager_id"], "name": p["brigadir"], "shift": p["shift"]}
    return {"key": u, "kind": u, "id": None, "name": None, "shift": None}


def _shifts(units: dict, shifts: dict) -> None:
    """A brigadir's shift = the ONE shift their places stand in (a unit's own
    when it has one; a room has none), else none."""
    for k, u in units.items():
        if k.startswith(("m:", "v:")):
            s = (shifts.get(k) or set()) - {None}
            u["shift"] = next(iter(s)) if len(s) == 1 else None


def _units_by(P: "Places") -> dict:
    return {"units_by": "verifix" if P.org.ok else "platform",
            "org_at": P.org.at.isoformat() if P.org.at else None}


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
    shifts: dict[str, set] = defaultdict(set)
    for r, s in ((r, places[r["key"]]) for r in rows):
        u = units.setdefault(r["unit"], {**_unit_of(s["place"]), "dots": [], "audits": 0, "minuses": 0})
        shifts[r["unit"]].add(r["shift"])
        u["audits"] += r["audits"]
        u["minuses"] += r["minuses"]
        if r["raw"] is not None:
            u["dots"].append({"key": r["key"], "avg": r["avg"], "raw": r.pop("raw")})
        else:
            r.pop("raw")
    _shifts(units, shifts)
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
        "questions_n": len(q_sorted), "sections": sec, **_units_by(P),
    }


def unit_days(db: Session, d1: date, d2: date) -> dict[tuple[int, date], dict]:
    """«Smena hisoboti»' «Audit · KRU» column (docs/shift-report.md, 2026-12-21):
    {(unit id, day): {"score", "audits", "places"}} — a brigadir's KRU score of
    ONE day by this page's rules: each production place (a cell, a brigadir's
    room) averages its audits of the day, the brigadir is the plain average of
    those places. AXO, the other places and a brigadir only Verifix holds (no
    unit here) are left out. Scores 0–100, unrounded."""
    P = Places(db, d2)
    per: dict = defaultdict(lambda: defaultdict(list))
    for s in _audits(db, d1, d2, {}, P)["places"].values():
        p = s["place"]
        if p["kind"] not in ("cell", "room") or p.get("manager_id") is None:
            continue
        for v in s["visits"]:
            if v["score"] is not None:
                per[(p["manager_id"], v["day"])][p["key"]].append(v["score"])
    return {k: {"score": mean(sum(x) / len(x) for x in places.values()),
                "audits": sum(len(x) for x in places.values()), "places": len(places)}
            for k, places in per.items()}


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

def facets(db: Session, d1: date, d2: date, unit: Optional[str] = None) -> dict:
    """Every place and unit the period's audits and minuses reach, with what
    the Smena → Bo'linma → Joy filters list them by, and the sections and
    inspectors of its minuses. `unit` holds it to one unit (a brigadir's
    own view): only its places, and only its minuses counted."""
    from sqlalchemy import func

    W, D = PanelAuditRow, PanelAuditDay
    P = Places(db, d2)
    places: dict[str, dict] = {}
    units: dict[str, dict] = {}
    shifts: dict[str, set] = defaultdict(set)

    def add(w, wid, n):
        for p in P.of(w, wid):
            if unit and p["unit"] != unit:
                continue
            x = places.setdefault(p["key"], {**_place_out(p), "minuses": 0})
            x["minuses"] += n
            u = units.setdefault(p["unit"], {**_unit_of(p), "minuses": 0})
            u["minuses"] += n
            shifts[p["unit"]].add(p["shift"])

    for w, wid, n in (db.query(W.workshop, W.workshop_id, func.count())
                      .filter(W.kind == KIND, W.day >= d1, W.day <= d2).group_by(W.workshop, W.workshop_id)):
        add(w, wid, n)
    for w, wid in (db.query(D.workshop, D.workshop_id).filter(D.kind == KIND, D.day >= d1, D.day <= d2)
                   .distinct()):
        add(w, wid, 0)

    def counts(col):
        q = db.query(col, func.count()).filter(W.kind == KIND, W.day >= d1, W.day <= d2, col.isnot(None))
        if unit:
            q = _scope_filter(db, q, d1, d2, {"unit": [unit]}, P)
        return [{"value": v, "count": n} for v, n in q.group_by(col).order_by(func.count().desc()).all()]

    _shifts(units, shifts)
    return {"places": sorted(places.values(), key=lambda p: ((p["cell"] or {}).get("code") or "~" + p["name"])),
            "units": list(units.values()), "task": counts(W.task), "inspector": counts(W.inspector),
            **_units_by(P)}


def coverage(db: Session, d1: date, d2: date) -> dict:
    """The minuses' coverage (`panel_audits.coverage`) plus the months whose
    «По дням» grid — the 100 % audits — was never read."""
    cov = pa.coverage(db, KIND, d1, d2)
    st = pa.state(db)["months"].get(KIND) or {}
    cov["days_missing"] = [m for m in cov["months"] if not (st.get(m) or {}).get("days_at")]
    return cov
