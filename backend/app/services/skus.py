"""«SKUlar» (/skus, 2026-12-02) — every SKU of the CURRENT catalog, the cell
that makes it, that cell's «Egasi» and the unit's brigadir. One reading feeds
the list and the SKU page (`routers/skus.py`).

- An SKU is `pp_calc.daily_key` — the SAP code, or «~name» for a code-less
  line (the «SKU tarixi» identity).
- A cell makes the lines `wc_group.lines_of_cell` gives it over its unit's
  current catalog — the /cells/:id «Mahsulotlar» rule, so both pages agree.
- A PLACE is one SKU in one cell; its several lines there (operations) are
  that place's `lines`. A line no cell of its unit takes is a place with no
  cell — its work centre has no cell in the brigadir's unit."""
from collections import Counter, defaultdict
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.models import Cell, Manager, RoleProfile
from app.services import pp_calc, pp_catalog, wc_group


def _line(p) -> dict:
    return {"id": p.id, "op": (p.op or "").strip() or None, "uom": p.uom,
            "group": p.wc_group, "wc": p.work_center or "",
            "labor": float(p.labor_time) if p.labor_time is not None else None}


def place(lines_by_unit: dict, cells_by_unit: dict) -> dict:
    """``{key: {key, sap, name, uom, places: [{cell, unit, wc, lines}]}}`` —
    pure, so the rule is tested without a database. `cell` is the Cell or None."""
    out: dict = {}
    names, uoms = defaultdict(Counter), defaultdict(Counter)

    def add(p, unit, cell):
        k = pp_calc.daily_key(p.sap_code, p.name)
        s = out.setdefault(k, {"key": k, "sap": (p.sap_code or "").strip() or None, "places": {}})
        names[k][" ".join(str(p.name or "").split())] += 1
        if p.uom:
            uoms[k][p.uom] += 1
        pk = ("c", cell.id) if cell else ("u", unit, wc_group.norm_code(p.work_center))
        pl = s["places"].setdefault(pk, {"cell": cell, "unit": unit,
                                         "wc": (cell.sap_code if cell else p.work_center) or "",
                                         "lines": []})
        pl["lines"].append(_line(p))

    for unit, lines in lines_by_unit.items():
        live = [p for p in lines if p.active]
        placed = set()
        for c in cells_by_unit.get(unit, []):
            for p in wc_group.lines_of_cell(live, c.sap_code, c.wc_group):
                add(p, unit, c)
                placed.add(p.id)
        for p in live:
            if p.id not in placed:
                add(p, unit, None)

    for k, s in out.items():
        s["name"] = names[k].most_common(1)[0][0] if names[k] else ""
        s["uom"] = uoms[k].most_common(1)[0][0] if uoms[k] else None
        s["places"] = list(s["places"].values())
    return out


def build(db: Session, unit_ids: Optional[Iterable[int]]) -> dict:
    """The scope's SKUs with the cells, units and people they name. `unit_ids`
    None = every unit; archived units are left out (their catalog is history)."""
    q = db.query(Manager).filter(Manager.archived.is_(False))
    if unit_ids is not None:
        q = q.filter(Manager.id.in_(list(unit_ids) or [-1]))
    units = {m.id: m for m in q.all()}
    cats = pp_catalog._current_many(db, units)
    cells = defaultdict(list)
    if units:
        for c in db.query(Cell).filter(Cell.manager_id.in_(list(units)),
                                       Cell.archived_at.is_(None)).all():
            cells[c.manager_id].append(c)
    skus = place({m: cats[m].lines for m in units}, cells)

    used = {pl["cell"].id: pl["cell"] for s in skus.values() for pl in s["places"] if pl["cell"]}
    pids = {c.owner_id for c in used.values() if c.owner_id}
    people = {p.id: p.name for p in db.query(RoleProfile).filter(RoleProfile.id.in_(pids))} if pids else {}
    return {
        "skus": skus,
        "cells": {c.id: {"code": c.verifix_code, "wc": c.sap_code, "group": c.wc_group,
                         "owner_id": c.owner_id} for c in used.values()},
        "units": {m.id: {"name": m.name, "shift": m.shift, "factory_id": m.factory_id}
                  for m in units.values()},
        "people": people,
    }
