"""«Brigadirlar KPI» (`/brigadirs-kpi`) — the brigadirs' monthly KPI: four
yes / no criteria at 25% each, the result = the criteria passed × 25% (÷ 3
for a brigadir KRU audited nothing of, see KRU below).

Built on 2026-11-02 from HR's July 2026 workbook; **the rule is the operator's
of 2026-12-16** («Ok, now we build Brigadirs' KPI. They have 4 categories.
Each category answers yes/no … Each yes → 25%, each no → 0%. Total is the
sum»), which replaced the July one. What this module answers:

* **Qo'nimsizlik (Текучесть)** — «the same as Leaders KPI but for the whole
  unit, not for cells». The unit's cells pooled: every leaver of the month
  from them ÷ everybody working in them on its last day × 12, the leaders'
  turnover month's own figures (`turnover.month_payload` — its read, its
  frozen months, HR's excluded reasons, KPI-off cells out). YES when the
  figure, rounded to the decimal printed, is AT MOST `turnover.max` (60).
  `method: "mean"` (the July rule's mean of the cells' rates) stays in the rule.
* **Murabbiylik samaradorligi** (Эффективность наставничества) — a PLACE: the
  operator will describe it («Leave it alone for now»). It counts as «no».
* **KRU** — the KRU department's audits («КРУ Производство» on
  panel.safiabakery.uz, the «По дням» grid `panel_audits` keeps, 100 % audits
  included). A cell's month = the average of its audits (two decimals, as the
  panel prints), placed on cells by the technologists' audit rule
  (`tech_audit.division_keys`; AXO's areas on no cell, one date and one score
  on a cell = one audit — KRU's own reading, `tasker_results.by_cell`). A
  brigadir's figure = the plain average of their AUDITED cells: **a cell with
  no KRU audit in the month has no figure and is not in it** (the operator,
  2026-12-22: «Do not count 0 on the cells without any audit in a month» — it
  reversed their 0 % of 2026-12-16). Their cells = the cells their turnover
  counts (somebody working there or leaving it that month) plus any cell KRU
  audited; archived and KPI-off cells are out. YES at `kru.min` (80) or
  above. **No audited cell at all → KRU is left out of that brigadir's
  result**: the criteria passed ÷ the three others (`of`), never a «no».
  A month the panel was never read leaves KRU uncounted (`kpis[].live`).
* **DKK (ДКК — the quality department's ЖАЛОБЫ)** — every record of the
  month's quality register (`для свода`, every source: production, guest,
  store — and hair, since 2026-12-16) the brigadir answers for
  (`quality_attribution`, the Quality page's own rule: the record's cell on
  its date, else «Отв. бригадир»), the statuses that describe work
  (`shift_report.ACTIONABLE`: «Да» resolved; «Нет», waiting and repeat not):
  resolved ÷ all. YES at `okk.min` (90) or above, and YES with no record at
  all («nothing to resolve», `okk.no_records` = pass). The key stays `okk`.
* **To'lov** — a PLACE: the rates and allowances the payout multiplies are on
  no source the platform reads (Verifix's payroll lists are closed).

**Who is a brigadir here** — HR's list is wider than the platform's units:
it carries the washing, kitchen, supply, Keles and logistics brigadirs too.
Every non-archived unit with a cell or a quality record is a row — except one
run by a «Brigadir o'rnida» (`is_brigadir`; the operator, 2026-12-23: «calculate
KPI for only brigadir on the Verifix»), whose cells and records go to the
Verifix brigadir over the cell, or to nobody — AND every
WORKING Verifix brigadir (`verifix_org.brigadirs_over`, a brigadir's job) who
answers for cells or records but is tied to no unit here — keyed `v:<id>`,
named as Verifix spells them. A cell is credited by the cells register on the
month's last day (`turnover.cell_map`, which Verifix's live sync keeps); a
cell with no brigadir there, or a Verifix subdivision /cells does not carry,
by the Verifix brigadir standing over it — HR's own reading («Руководитель» in
the directory). A quality spelling is matched against the units AND those
Verifix brigadirs together, so a Verifix brigadir's records reach their row.

Nothing is stored; every figure is derived per request (and kept for a minute
by the router).
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import date, datetime
from types import SimpleNamespace
from typing import Optional

from sqlalchemy.orm import Session

from app.models import AppSetting, Manager, QualityComplaint
from app.services import foreign_objects, quality_attribution, shift_report, tech_audit, turnover, verifix_org
from app.services.name_map import register_brigadir
from app.services.turnover import (PAST_FROM, last_day, local, month_start, next_month, now_aware,
                                   round1, ym)
from app.services.factory_scope import in_plant

KPI_KEYS = ("turnover", "okk", "mentoring", "kru")
LIVE = ("turnover", "okk", "kru")      # KRU only once its month has been read
CRITERIA = len(KPI_KEYS)
# A new key on 2026-12-16: a value written under HR's July rule (mean of the
# cells, strict lines, hair left out) must not bend the operator's new one.
RULE_KEY = "brigadir_kpi_rule_v2"
DEFAULT_RULE = {
    # «Max 60%. t <= 60% yes, t > 60% no» — the whole unit, pooled.
    "turnover": {"max": 60.0, "method": "pooled"},
    # DKK: «Min is 90%, if its >= 90% yes» — hair included; no record = yes.
    "okk": {"min": 90.0, "skip_hair": False, "no_records": "pass"},
    # Murabbiylik samaradorligi — not described yet; its line is a place-holder.
    "mentoring": {"min": 80.0},
    # «Min is 80%. If p >= 80% yes» — over the audited cells only.
    "kru": {"min": 80.0},
}
RESOLVED = "done"
UNRESOLVED = ("open", "waiting")
REPEAT = "repeat"


# ── the rule ──────────────────────────────────────────────────────────────────

def rule(db: Session) -> dict:
    """The rule in force: HR's, with whatever an admin set in app_settings
    (`brigadir_kpi_rule`, written through `PUT /admin/settings`) laid over it
    field by field. A value that is not a number is ignored, never a blank."""
    out = json.loads(json.dumps(DEFAULT_RULE))
    row = db.query(AppSetting).filter(AppSetting.key == RULE_KEY).first()
    if not row or not row.value:
        return out
    try:
        given = json.loads(row.value)
    except (ValueError, TypeError):
        return out
    if not isinstance(given, dict):
        return out
    for k, defaults in DEFAULT_RULE.items():
        part = given.get(k)
        if not isinstance(part, dict):
            continue
        for f, dv in defaults.items():
            v = part.get(f)
            if isinstance(dv, bool):
                if isinstance(v, bool):
                    out[k][f] = v
            elif isinstance(dv, float):
                try:
                    if v is not None and 0 <= float(v) <= 1000:
                        out[k][f] = float(v)
                except (TypeError, ValueError):
                    pass
            elif f == "method" and v in ("mean", "pooled"):
                out[k][f] = v
            elif f == "no_records" and v in ("fail", "pass"):
                out[k][f] = v
    return out


def default_month(now: Optional[datetime] = None) -> date:
    now = now or local(now_aware())
    return month_start(now.date())


# ── who answers for a cell ────────────────────────────────────────────────────

def is_brigadir(unit) -> bool:
    """Does this unit's person earn a brigadir's KPI? Not while Verifix lists
    them under another job («Brigadir o'rnida»). A unit whose kind was never
    determined stays (a brigadir's second-shift unit is made without one)."""
    return unit.supervisor_kind != "acting"


class _Verifix:
    """The stored Verifix org, asked «which brigadir stands over this cell»."""

    def __init__(self, db: Session, units: list[Manager]):
        self.plants = verifix_org.plants(db)
        self.org, self.at = verifix_org.stored(db)
        self.ok = bool(self.org) and verifix_org.guard(self.org) is None
        self.units = units
        self.brigadirs: dict[str, dict] = {}     # vfx id → {id, name}
        if not self.ok:
            return
        divs, emps, jobs = self.org.get("divs") or {}, self.org.get("emps") or {}, self.org.get("jobs") or {}
        self.cn = verifix_org.cell_nodes(divs, emps, jobs)
        by_vfx: dict = defaultdict(list)
        for u in units:
            if u.vfx_employee_id:
                by_vfx[u.vfx_employee_id].append(u.id)
        self.over = verifix_org.brigadirs_over(divs, emps, jobs, {k: tuple(v) for k, v in by_vfx.items()})
        # Every working Verifix brigadir tied to no unit here and spelled like
        # none of them — the candidates a quality spelling may name.
        tied = set(by_vfx)
        for e in emps.values():
            if (e.get("status") or "W") != "W" or e["id"] in tied:
                continue
            if not verifix_org.is_supervisor_job(verifix_org.job_name(self.org, e.get("job"))):
                continue
            if self._unit_named(e.get("name") or "") is not None:
                continue
            self.brigadirs[e["id"]] = {"id": e["id"], "name": e.get("name") or f"#{e['id']}"}

    def plant_of(self, vfx_id: str) -> Optional[int]:
        """The plant a Verifix brigadir works in — `verifix_org.plant_of` over
        their own org unit. A brigadir with no plant would show only under «All
        factories», i.e. not on the tab the page opens on."""
        if not self.ok:
            return self.plants[0][0] if self.plants else None
        cur = ((self.org.get("emps") or {}).get(vfx_id) or {}).get("unit")
        return verifix_org.plant_of(self.org.get("divs") or {}, cur, self.plants)

    def _unit_named(self, name: str) -> Optional[int]:
        hits = [u.id for u in self.units if verifix_org.same_person(u.name or "", name)]
        return hits[0] if len(hits) == 1 else None

    def credit(self, key: str) -> tuple[Optional[str], str]:
        """(row key, how) — `m:<unit id>` or `v:<Verifix id>`, else None with why."""
        if not self.ok:
            return None, "no_org"
        node = self.cn["nodes"].get(key)
        if not node:
            return None, "no_node"
        bs = self.over(node["id"])
        if not bs:
            return None, "no_brigadir"
        if len(bs) > 1:
            return None, "several"
        b = bs[0]
        if len(b["unit"]) == 1:
            return f"m:{b['unit'][0]}", "verifix_unit"
        if len(b["unit"]) > 1:
            return None, "several_units"
        uid = self._unit_named(b["name"])
        if uid is not None:
            return f"m:{uid}", "verifix_unit"
        self.brigadirs.setdefault(b["id"], {"id": b["id"], "name": b["name"]})
        return f"v:{b['id']}", "verifix"


# ── the two live criteria ─────────────────────────────────────────────────────

def _turnover_of(cells: list[dict], mult: float, r: dict) -> dict:
    """A brigadir's turnover from their credited cells. Pooled (the rule since
    2026-12-16): the unit as ONE — every leaver ÷ everybody working, a cell
    nobody works in any more included. Mean (the July rule): the cells' rates
    averaged over the cells somebody works in."""
    rated = [c for c in cells if c["working"] > 0]
    working = sum(c["working"] for c in cells)
    left = sum(c["left"] for c in cells)
    pooled = r["method"] == "pooled"
    value = None
    if pooled:
        if working:
            value = round1(left / working * mult * 100)
    elif rated:
        value = round1(sum(c["left"] / c["working"] * mult * 100 for c in rated) / len(rated))
    return {
        "value": value, "working": working, "left": left, "cells": len(cells), "rated": len(rated),
        "left_unrated": 0 if pooled else sum(c["left"] for c in cells if c["working"] == 0),
        "pass": None if value is None else value <= r["max"],
    }


def _okk_of(counts: dict, r: dict) -> dict:
    total = counts.get("total", 0)
    done = counts.get("done", 0)
    pct = round1(done / total * 100) if total else None
    if pct is None:
        ok = True if r["no_records"] == "pass" else None
    else:
        ok = pct >= r["min"]
    return {"total": total, "done": done, "unresolved": counts.get("unresolved", 0),
            "repeat": counts.get("repeat", 0), "not_required": counts.get("not_required", 0),
            "hair": counts.get("hair", 0), "pct": pct, "pass": ok}


# ── KRU ───────────────────────────────────────────────────────────────────────

def _kru_month(db: Session, m: date, cmap: dict) -> tuple[dict, dict[str, list[dict]]]:
    """(source, {cell key: its KRU audits of month `m`}). The KRU department's
    «По дням» grid as last read (`tech_audit.read_month`, kind «kru»), every
    workshop placed by the audit KPI's rule against `cmap`; AXO's areas are no
    cell's, and on one cell a date with one score is ONE audit (KRU writes a
    department's audit onto a row per cell — `tasker_results.kru_days`).
    Never raises: a month never read or a failed read is `source.ok` False."""
    from app.services.tasker_results import AXO_WORKSHOP

    src, audits = tech_audit.read_month(db, m, kind="kru")
    per: dict[str, dict] = defaultdict(dict)
    for a in audits:
        if AXO_WORKSHOP.search(a.get("division") or ""):
            continue
        for k in tech_audit.division_keys(a, cmap):
            per[k].setdefault((a["date"], round(float(a["rating"]), 2)),
                              {"date": a["date"], "rating": float(a["rating"]), "division": a["division"]})
    return src, {k: sorted(v.values(), key=lambda a: a["date"]) for k, v in per.items()}


def _kru_cell(key: str, c: dict, audits: list[dict]) -> dict:
    """One cell's KRU month: the average of its audits, None with none."""
    vals = [a["rating"] for a in audits]
    avg = tech_audit.mean1(vals)
    return {"key": key, "code": c.get("code"), "id": c.get("id"), "audits": len(vals),
            "pct": avg,
            "min": min(vals) if vals else None, "max": max(vals) if vals else None}


def _kru_of(cells: list[dict], r: dict) -> dict:
    """A brigadir's KRU: the plain average of their AUDITED cells' months
    (`_kru_cell`); an unaudited cell is not in it, none audited → no figure."""
    pcts = [c["pct"] for c in cells if c["pct"] is not None]
    value = round1(sum(pcts) / len(pcts)) if pcts else None
    return {"value": value, "cells": len(cells), "audited": len(pcts),
            "audits": sum(c["audits"] for c in cells),
            "pass": None if value is None else value >= r["min"]}


def _place(rows: list[dict]) -> None:
    """Each row's place by its result, best first. Places never skip a
    number (1, 1, 2 — the leaders' rule, 2026-11-30): brigadirs on the same
    result share one."""
    levels = sorted({x["pct"] for x in rows}, reverse=True)
    at = {v: i + 1 for i, v in enumerate(levels)}
    for x in rows:
        x["rank"] = at[x["pct"]]


def _quality_rows(db: Session, m: date) -> list:
    return (db.query(QualityComplaint.id, QualityComplaint.date, QualityComplaint.ref_no,
                     QualityComplaint.brigadir, QualityComplaint.place, QualityComplaint.status,
                     QualityComplaint.fault_code,
                     QualityComplaint.ctype, QualityComplaint.category, QualityComplaint.product,
                     QualityComplaint.description, QualityComplaint.action)
            .filter(QualityComplaint.date >= m.isoformat(),
                    QualityComplaint.date < next_month(m).isoformat())
            .order_by(QualityComplaint.date, QualityComplaint.id)
            .all())


def _cut(s: Optional[str], n: int) -> Optional[str]:
    s = (s or "").strip()
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


# ── the month ─────────────────────────────────────────────────────────────────

def board(db: Session, m: date, scope: dict, lock: Optional[list], at: Optional[datetime] = None) -> dict:
    """Every row and every tab of month `m`. `scope` = {factory, shift,
    managers}; `lock` = the units the viewer may see (None = every unit; an
    EMPTY list is a real answer — nobody). `scope["units"]` is the plant +
    brigadir narrowing already resolved (`scoped_manager_ids`). A change to
    the SHAPE of this answer bumps `SHAPE` in `pages/BrigadirsKpi.jsx` — a
    device shows the answer it kept before the server's lands."""
    at = at or now_aware()
    now = local(at)
    d = last_day(m)
    r = rule(db)
    state = foreign_objects.month_state(m, now)     # before · future · open · ended
    kpis = [{"key": k, "live": k in LIVE} for k in KPI_KEYS]
    base = {
        "month": ym(m), "past_from": ym(PAST_FROM), "state": state,
        "period": {"from": m.isoformat(), "to": d.isoformat()},
        "as_of": (min(now.date(), d) if state == "open" else d).isoformat(),
        "now": now.isoformat(timespec="minutes"),
        "criteria": CRITERIA, "kpis": kpis, "rule": r,
        "quality_sync": foreign_objects.sync_info(db),
    }
    if state in ("before", "future"):
        return {**base, "rows": [], "turnover": None, "okk": None, "kru": None, "notes": {},
                "options": {"shifts": [], "brigadirs": []}}

    units = [u for u in db.query(Manager).filter(Manager.archived.is_(False)).order_by(Manager.name).all()
             if is_brigadir(u)]
    unit_by_id = {u.id: u for u in units}
    vfx = _Verifix(db, units)

    # ── turnover: every cell of the month, credited ─────────────────────────
    tv = turnover.month_payload(db, m, None, at)
    tstate = tv.get("state")
    have_tv = tstate not in ("before", "future", "past")
    mult = float((tv.get("rule") or turnover.rule(db)).get("multiplier") or 12)
    cells_of: dict[str, list] = defaultdict(list)
    cell_rows: list[dict] = []
    uncredited: list[dict] = []
    via_verifix = 0
    if have_tv:
        for c in tv.get("cells") or []:
            if c["working"] == 0 and c["left"] == 0:
                continue
            mid = c.get("manager_id")
            if mid and mid in unit_by_id:
                bkey, how = f"m:{mid}", "register"
            else:
                bkey, how = vfx.credit(c["key"])
                if bkey:
                    via_verifix += 1
            x = {"key": c["key"], "code": c.get("code"), "id": c.get("id"), "unit": None,
                 "working": c["working"], "left": c["left"], "how": how, "brigadir": bkey,
                 "registered": True}
            (cells_of[bkey].append(x) if bkey else uncredited.append({**x, "why": how}))
            cell_rows.append(x)
        for u in tv.get("unregistered") or []:
            bkey, how = vfx.credit(u["key"])
            x = {"key": u["key"], "code": u.get("code"), "id": None, "unit": u.get("unit"),
                 "working": u["working"], "left": u["left"], "how": how, "brigadir": bkey,
                 "registered": False}
            if bkey:
                via_verifix += 1
                cells_of[bkey].append(x)
            else:
                uncredited.append({**x, "why": how})
            cell_rows.append(x)
        for c in cell_rows:
            c["rate"] = round1(c["left"] / c["working"] * mult * 100) if c["working"] else None
    cell_owner = {c["key"]: c["brigadir"] for c in cell_rows}
    cmap = turnover.cell_map(db, d)

    def owner_of(key: str) -> Optional[str]:
        """The row a /cells cell counts for: as turnover credited it, else its
        unit on the month's last day, else the Verifix brigadir over it."""
        if key in cell_owner:
            return cell_owner[key]
        mid = (cmap.get(key) or {}).get("manager_id")
        return f"m:{mid}" if mid in unit_by_id else vfx.credit(key)[0]

    leavers_of: dict[str, list] = defaultdict(list)
    for p in tv.get("leavers") or []:
        bkey = cell_owner.get(p.get("cell_key"))
        if bkey:
            leavers_of[bkey].append({"name": p["name"], "code": p.get("code"), "job": p.get("job"),
                                     "hired": p.get("hired"), "left": p.get("left"),
                                     "days": p.get("days"), "reason": p.get("reason"),
                                     # «reason» = listed, but in no cell's `left` (HR's excluded reasons)
                                     "counted": p.get("counted")})

    # ── OKK: the month's quality register, attributed ───────────────────────
    # `quality_attribution` — the Quality page's own rule (2026-11-02): the
    # record's cell on its date, else «Отв. бригадир» matched against the units
    # AND the Verifix brigadirs tied to none (the name half only — a cell
    # always answers with a unit).
    qrows = _quality_rows(db, m)
    pseudo = [SimpleNamespace(id=f"v:{b['id']}", name=b["name"], shift=None) for b in vfx.brigadirs.values()]
    who = quality_attribution.Resolver(db, {q.brigadir for q in qrows}, extra=pseudo)
    okk_counts: dict[str, dict] = defaultdict(lambda: defaultdict(int))
    records_of: dict[str, list] = defaultdict(list)
    spelled_by: dict[str, dict] = defaultdict(lambda: defaultdict(int))
    nobody: dict[str, int] = defaultdict(int)
    no_brigadir = 0
    key_of_cell = {c["id"]: k for k, c in cmap.items()}
    for q in qrows:
        name = register_brigadir(q.place, q.brigadir, q.fault_code)
        w = who(q.place, q.brigadir, q.fault_code, q.date)
        bkey = None
        if w.unit:
            uid = w.unit["id"]
            if isinstance(uid, str):
                bkey = uid
            elif uid in unit_by_id:
                bkey = f"m:{uid}"
            elif w.cell_id in key_of_cell:      # an «o'rnida» unit's cell
                bkey = owner_of(key_of_cell[w.cell_id])
        if not bkey:
            if name:
                nobody[name] += 1
            else:
                no_brigadir += 1
            continue
        acc = okk_counts[bkey]
        hair = q.category == shift_report.SKIP_CATEGORY
        if hair and r["okk"]["skip_hair"]:
            acc["hair"] += 1
            continue
        if name:
            spelled_by[bkey][name] += 1
        if q.status == "not_required":
            acc["not_required"] += 1
        elif q.status in shift_report.ACTIONABLE:
            acc["total"] += 1
            if q.status == RESOLVED:
                acc["done"] += 1
            elif q.status == REPEAT:
                acc["repeat"] += 1
            else:
                acc["unresolved"] += 1
        else:
            acc["other"] += 1
        records_of[bkey].append({
            "id": q.id, "date": q.date, "ref": q.ref_no, "status": q.status, "ctype": q.ctype,
            "category": q.category, "product": _cut(q.product, 80), "place": _cut(q.place, 60),
            "description": _cut(q.description, 220), "action": _cut(q.action, 220),
        })

    # ── KRU: the KRU department's audits, per cell ──────────────────────────
    # A brigadir's cells are those their turnover counts (somebody working or
    # leaving there this month — a cell of nobody is not a cell KRU could audit)
    # plus every cell KRU did audit; an unaudited one is listed, not counted.
    kru_src, kru_per = _kru_month(db, m, cmap)
    kru_live = bool(kru_src.get("ok"))
    kru_cells: dict[str, dict[str, dict]] = defaultdict(dict)
    if kru_live:
        for c in cell_rows:
            if c["registered"] and c["brigadir"] and c["key"] in cmap and not cmap[c["key"]].get("archived"):
                kru_cells[c["brigadir"]][c["key"]] = _kru_cell(c["key"], cmap[c["key"]], kru_per.get(c["key"], []))
        for k, audits in kru_per.items():
            c = cmap.get(k)
            if not c or c.get("archived") or c.get("kpi") is False:
                continue
            bkey = owner_of(k)
            if bkey and k not in kru_cells[bkey]:
                kru_cells[bkey][k] = _kru_cell(k, c, audits)
    kpis = [{"key": k, "live": k in LIVE and (k != "kru" or kru_live)} for k in KPI_KEYS]
    live_keys = [x["key"] for x in kpis if x["live"]]

    # ── the rows ────────────────────────────────────────────────────────────
    live_cells = defaultdict(int)
    for c in cmap.values():
        if c.get("manager_id") and not c.get("archived"):
            live_cells[f"m:{c['manager_id']}"] += 1
    keys = (set(cells_of) | set(okk_counts) | {k for k, v in kru_cells.items() if v}
            | {k for k in live_cells if int(k[2:]) in unit_by_id})
    # A plant pick narrows every row, a Verifix brigadir's by the plant
    # `plant_of` reads; a shift or a brigadir pick (units here) leaves them out
    # — Verifix gives them neither. What counts for nobody is said only on the
    # unnarrowed view (it belongs to no shift and no brigadir).
    narrowed = scope.get("shift") is not None or bool(scope.get("managers"))
    units_ok = scope.get("units")
    plant_of: dict[str, Optional[int]] = {}

    def in_scope(bkey: str) -> bool:
        if bkey.startswith("v:"):
            if lock is not None or narrowed:
                return False
            if bkey not in plant_of:
                plant_of[bkey] = vfx.plant_of(bkey[2:])
            return in_plant(plant_of[bkey], scope.get("factory"))
        uid = int(bkey[2:])
        u = unit_by_id.get(uid)
        if u is None:
            return False
        if lock is not None and uid not in lock:
            return False
        if units_ok is not None and uid not in units_ok:
            return False
        if scope.get("shift") is not None and u.shift != scope["shift"]:
            return False
        return True

    # Every brigadir of the month is scored and PLACED (`_place`), then the
    # scope cuts the list: the place a row prints is its place among all of
    # them, as on «Liderlar KPI» («Umumiy reytingda»), whatever is picked.
    rows = []
    for bkey in keys:
        if bkey.startswith("m:") and int(bkey[2:]) not in unit_by_id:
            continue
        seen = in_scope(bkey)
        if bkey.startswith("v:"):
            b = vfx.brigadirs.get(bkey[2:]) or {"id": bkey[2:], "name": bkey}
            ident = {"kind": "verifix", "id": None, "vfx_id": b["id"],
                     "name": verifix_org.profile_name(b["name"]), "shift": None,
                     "factory_id": plant_of.get(bkey)}
        else:
            u = unit_by_id[int(bkey[2:])]
            ident = {"kind": "unit", "id": u.id, "vfx_id": u.vfx_employee_id, "name": u.name,
                     "shift": u.shift, "factory_id": u.factory_id}
        tvr = _turnover_of(cells_of.get(bkey, []), mult, r["turnover"]) if have_tv else None
        okr = _okk_of(okk_counts.get(bkey, {}), r["okk"])
        krr = _kru_of(list(kru_cells.get(bkey, {}).values()), r["kru"]) if kru_live else None
        # Each yes is 25 %, each no — and a criterion not counted — 0 %. KRU
        # with none of the brigadir's cells audited is no «no»: it is left out
        # and the result is over the other three.
        passed = sum(1 for x in (tvr, okr, krr) if x and x["pass"])
        of = CRITERIA - (1 if krr and krr["value"] is None else 0)
        rows.append({
            "key": bkey, **ident,
            "cell_count": live_cells.get(bkey, 0),
            "turnover": tvr, "okk": okr, "mentoring": None, "kru": krr,
            "passed": passed, "of": of, "pct": round(passed / of * 100),
            "payout": None, "_seen": seen,
        })
    _place(rows)
    ranked = len(rows)
    rows = [x for x in rows if x.pop("_seen")]
    rows.sort(key=lambda x: (x["rank"], (x["name"] or "").casefold()))
    shown = {x["key"] for x in rows}

    def by_score(key: str) -> dict:
        vals = [x[key] for x in rows if x[key]]
        return {"passed": sum(1 for v in vals if v["pass"]),
                "failed": sum(1 for v in vals if v["pass"] is False),
                "blank": sum(1 for v in vals if v["pass"] is None) + sum(1 for x in rows if x[key] is None)}

    return {
        **base,
        "rows": rows,
        "kpis": kpis,
        "totals": {"brigadirs": len(rows), "ranked": ranked,
                   "avg_pct": round1(sum(x["pct"] for x in rows) / len(rows)) if rows else None,
                   "best": max((x["pct"] for x in rows), default=None),
                   "turnover": by_score("turnover"), "okk": by_score("okk"),
                   "kru": by_score("kru"),
                   "by_passed": {str(n): sum(1 for x in rows if x["passed"] == n)
                                 for n in range(0, len(live_keys) + 1)}},
        "turnover": {
            "state": tstate, "read": tv.get("read"), "multiplier": mult,
            "as_of": tv.get("as_of"), "source": tv.get("roster_source"),
            "cells": [c for c in cell_rows if c["brigadir"] in shown],
            "leavers": {k: v for k, v in leavers_of.items() if k in shown},
        } if have_tv else {"state": tstate, "read": tv.get("read")},
        "okk": {
            "records": {k: v for k, v in records_of.items() if k in shown},
            "spellings": {k: dict(v) for k, v in spelled_by.items() if k in shown},
        },
        "kru": {
            "source": kru_src,
            "cells": {k: sorted(v.values(), key=lambda c: (c["pct"] is None, c["pct"] or 0, c["code"] or ""))
                      for k, v in kru_cells.items() if k in shown},
        },
        "notes": {
            "uncredited": [] if narrowed or lock is not None else sorted(
                uncredited, key=lambda c: -(c["working"] + c["left"])),
            "via_verifix": via_verifix,
            "nobody": [] if narrowed or lock is not None else sorted(
                ({"name": k, "count": v} for k, v in nobody.items()), key=lambda x: -x["count"]),
            "no_brigadir": 0 if narrowed or lock is not None else no_brigadir,
            "org": {"ok": vfx.ok, "at": local(vfx.at).isoformat(timespec="minutes") if vfx.at else None},
        },
        "options": {
            "shifts": sorted({u.shift for u in units if u.shift in (1, 2)}),
            "brigadirs": [{"id": u.id, "name": u.name, "shift": u.shift, "factory_id": u.factory_id}
                          for u in units if f"m:{u.id}" in keys
                          and (lock is None or u.id in lock)],
        },
    }
