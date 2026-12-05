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

The row's DEPARTMENT is its cell's BO'LIM on the platform (2026-12-03 — the
room a team works in, with its number, block and floor, `cells.bolim_id`,
docs/cells-and-org.md «Bo'lims»): `cell_bolims` lists them for the page, which
prints each the /cells way (`utils/bolim.js` `bolimLine`), and
`cell_department` is the same in one string for the external API — the Uzbek
name, the room's number, «A blok · 2-qavat». Empty / None where no linked cell
has a bo'lim: the row then keeps its typed department.
"""
from __future__ import annotations

import re
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.models import Bolim, Cell, Manager, RoleProfile

_SPLIT = re.compile(r"[\s,;/]+")


def codes(cell_code: Optional[str]) -> list[str]:
    """The codes a «Mas'ul yacheyka» names, in their order."""
    return [c for c in _SPLIT.split(cell_code or "") if c]


def cells(db: Session) -> dict[str, dict]:
    """Every cell by its code (upper case): id, its unit's name and its leader's
    name, each with its profile key and Verifix employee id, and its bo'lim."""
    rows = (db.query(Cell.verifix_code, Cell.id, Manager.id, Manager.name, Manager.vfx_employee_id,
                     RoleProfile.id, RoleProfile.name, RoleProfile.vfx_employee_id, Bolim)
            .outerjoin(Manager, Manager.id == Cell.manager_id)
            .outerjoin(RoleProfile, RoleProfile.id == Cell.leader_id)
            .outerjoin(Bolim, Bolim.id == Cell.bolim_id)
            .all())
    return {str(code).upper(): {"id": cid, "unit": mid, "brigadir": brig, "leader": lead,
                                "brigadir_key": f"supervisor:{mid}" if mid and brig else None,
                                "leader_key": f"leader:{lid}" if lid and lead else None,
                                "brigadir_vid": bvid or None, "leader_vid": lvid or None,
                                "bolim": _bolim(b)}
            for code, cid, mid, brig, bvid, lid, lead, lvid, b in rows if code}


def _bolim(b) -> Optional[dict]:
    """A bo'lim as the page's `bolimLine` reads it — {id, names, code, block, floor}."""
    if b is None:
        return None
    names = {k: v.strip() for k, v in (("uz", b.name_uz), ("uz_cyrl", b.name_uz_cyrl),
                                       ("ru", b.name_ru), ("en", b.name_en)) if v and v.strip()}
    return {"id": b.id, "names": names, "code": b.code, "block": b.block, "floor": b.floor}


def bolim_text(b: Optional[dict]) -> Optional[str]:
    """One bo'lim in words, Uzbek: «Pirog tayyorlash sexi · 2.07 · A blok · 2-qavat»
    — the name (Uzbek, else Russian, else any), the room's number, block and floor,
    whichever are known (`utils/bolim.js` `bolimLine` in Uzbek)."""
    if not b:
        return None
    names = b.get("names") or {}
    name = next((names[k] for k in ("uz", "ru", "uz_cyrl", "en") if names.get(k)), "")
    floor = b.get("floor")
    where = " · ".join(x for x in (
        f"{b['block']} blok" if b.get("block") else "",
        (f"−{abs(int(floor))}" if int(floor) < 0 else str(floor)) + "-qavat" if floor not in (None, "") else "",
    ) if x)
    return " · ".join(x for x in (name, b.get("code") or "", where) if x) or None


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
    linked cell has nobody in that place. `cell_bolims` / `cell_department`
    likewise: empty / None where no linked cell has a bo'lim."""
    hit = [(c, by_code[c.upper()]) for c in codes(cell_code) if c.upper() in by_code]
    bolims = list({v["bolim"]["id"]: v["bolim"] for _, v in hit if v.get("bolim")}.values())
    return {
        "cells": [{"code": c, "id": v["id"]} for c, v in hit],
        "cell_brigadir": _names(v["brigadir"] for _, v in hit),
        "cell_leader": _names(v["leader"] for _, v in hit),
        "cell_brigadirs": _people((v["brigadir"], v.get("brigadir_key"), v.get("brigadir_vid")) for _, v in hit),
        "cell_leaders": _people((v["leader"], v.get("leader_key"), v.get("leader_vid")) for _, v in hit),
        "cell_bolims": bolims,
        "cell_department": "; ".join(t for t in (bolim_text(b) for b in bolims) if t) or None,
    }
