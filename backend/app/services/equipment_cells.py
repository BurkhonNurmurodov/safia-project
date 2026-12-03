"""«Uskunalar» ↔ cells (docs/equipment.md, «An item is linked to its cell»).

A row's «Mas'ul yacheyka» (`equipment.cell_code`) names one cell, or two where
the item answers to both shifts («9412, 9423» — shift 1, then shift 2, the
sheet's own order). Every code the platform knows is the LINK: the row's
brigadir and leader are then that cell's own TODAY — its unit and its leader as
the platform names them, which the Verifix sync keeps current. A cell swap or a
new leader therefore moves every item of the cell by itself. A code the
platform does not know links nothing, and the row keeps its typed names.

Beside the two names a linked row carries the same people as a list each
(`cell_brigadirs`, `cell_leaders` — [{name, key, vid}]): `key` is the
person's profile (`supervisor:<unit id>`, `leader:<profile id>`), so the page
can draw their face (2026-12-03), and `vid` their Verifix employee id
(`vfx_employee_id`), so the name opens their «Xodim kartasi». The photo itself
is read by the page afterwards (`/api/profiles/photo-versions`, then the
avatar's own fetch), never here.
"""
from __future__ import annotations

import re
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.models import Cell, Manager, RoleProfile

_SPLIT = re.compile(r"[\s,;/]+")


def codes(cell_code: Optional[str]) -> list[str]:
    """The codes a «Mas'ul yacheyka» names, in their order."""
    return [c for c in _SPLIT.split(cell_code or "") if c]


def cells(db: Session) -> dict[str, dict]:
    """Every cell by its code (upper case): id, its unit's name and its leader's
    name, each with its profile key and Verifix employee id."""
    rows = (db.query(Cell.verifix_code, Cell.id, Manager.id, Manager.name, Manager.vfx_employee_id,
                     RoleProfile.id, RoleProfile.name, RoleProfile.vfx_employee_id)
            .outerjoin(Manager, Manager.id == Cell.manager_id)
            .outerjoin(RoleProfile, RoleProfile.id == Cell.leader_id)
            .all())
    return {str(code).upper(): {"id": cid, "brigadir": brig, "leader": lead,
                                "brigadir_key": f"supervisor:{mid}" if mid and brig else None,
                                "leader_key": f"leader:{lid}" if lid and lead else None,
                                "brigadir_vid": bvid or None, "leader_vid": lvid or None}
            for code, cid, mid, brig, bvid, lid, lead, lvid in rows if code}


def _names(xs: Iterable[Optional[str]]) -> Optional[str]:
    seen = list(dict.fromkeys(x for x in xs if x))
    return ", ".join(seen) or None


def _people(xs: Iterable[tuple[Optional[str], Optional[str], Optional[str]]]) -> list[dict]:
    """(name, key, vid) → [{name, key, vid}], each name once (as `_names` prints it)."""
    out: dict[str, dict] = {}
    for name, key, vid in xs:
        if name and name not in out:
            out[name] = {"name": name, "key": key, "vid": vid}
    return list(out.values())


def live(cell_code: Optional[str], by_code: dict[str, dict]) -> dict:
    """What a row's cell link says today. `cells` is empty when no code is a
    platform cell — the row is not linked; `cell_brigadir` / `cell_leader` are
    None then (and `cell_brigadirs` / `cell_leaders` empty), and also where the
    linked cell has nobody in that place."""
    hit = [(c, by_code[c.upper()]) for c in codes(cell_code) if c.upper() in by_code]
    return {
        "cells": [{"code": c, "id": v["id"]} for c, v in hit],
        "cell_brigadir": _names(v["brigadir"] for _, v in hit),
        "cell_leader": _names(v["leader"] for _, v in hit),
        "cell_brigadirs": _people((v["brigadir"], v.get("brigadir_key"), v.get("brigadir_vid")) for _, v in hit),
        "cell_leaders": _people((v["leader"], v.get("leader_key"), v.get("leader_vid")) for _, v in hit),
    }
