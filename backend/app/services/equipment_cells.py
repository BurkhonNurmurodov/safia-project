"""«Uskunalar» ↔ cells (docs/equipment.md, «An item is linked to its cell»).

A row's «Mas'ul yacheyka» (`equipment.cell_code`) names one cell, or two where
the item answers to both shifts («9412, 9423» — shift 1, then shift 2, the
sheet's own order). Every code the platform knows is the LINK: the row's
brigadir and leader are then that cell's own TODAY — its unit and its leader as
the platform names them, which the Verifix sync keeps current. A cell swap or a
new leader therefore moves every item of the cell by itself. A code the
platform does not know links nothing, and the row keeps its typed names.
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
    """Every cell by its code (upper case): id, its unit's name, its leader's name."""
    rows = (db.query(Cell.verifix_code, Cell.id, Manager.name, RoleProfile.name)
            .outerjoin(Manager, Manager.id == Cell.manager_id)
            .outerjoin(RoleProfile, RoleProfile.id == Cell.leader_id)
            .all())
    return {str(code).upper(): {"id": cid, "brigadir": brig, "leader": lead}
            for code, cid, brig, lead in rows if code}


def _names(xs: Iterable[Optional[str]]) -> Optional[str]:
    seen = list(dict.fromkeys(x for x in xs if x))
    return ", ".join(seen) or None


def live(cell_code: Optional[str], by_code: dict[str, dict]) -> dict:
    """What a row's cell link says today. `cells` is empty when no code is a
    platform cell — the row is not linked; `cell_brigadir` / `cell_leader` are
    None then, and also where the linked cell has nobody in that place."""
    hit = [(c, by_code[c.upper()]) for c in codes(cell_code) if c.upper() in by_code]
    return {
        "cells": [{"code": c, "id": v["id"]} for c, v in hit],
        "cell_brigadir": _names(v["brigadir"] for _, v in hit),
        "cell_leader": _names(v["leader"] for _, v in hit),
    }
