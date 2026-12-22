"""A brigadir who runs a unit on EACH shift — one person, two units.

The operator, 2026-12-17: Artikova Masuda got a second unit on shift 2
(`startup.artikova_shift2_unit`, team A1280) and «she have to be able to
choose the shift then see her workload file». A supervisor's login is pinned to
ONE unit (`routers/production._resolve_manager_id`); her TWINS are the other
live units carrying the same name (folded) on the same plant — the units she
may read and edit from her own login, picked by shift on «Zagruzka fayli»
(`shift_units` on the dashboard).
"""
from __future__ import annotations

from sqlalchemy.orm import Session


def _fold(name: str) -> str:
    from app.services.people import fold_name
    return fold_name(name or "").replace("kh", "x")


def twins(db: Session, manager_id) -> list:
    """The live units of the same person as `manager_id`, itself included,
    ordered by shift: ``[Manager, …]``. One unit (the usual case) → ``[it]``;
    an unknown or archived id → ``[]``."""
    from app.models import Manager

    if not manager_id:
        return []
    me = db.query(Manager).filter(Manager.id == int(manager_id),
                                  Manager.archived.is_(False)).first()
    if me is None:
        return []
    f = _fold(me.name)
    out = [m for m in db.query(Manager).filter(Manager.archived.is_(False),
                                               Manager.factory_id == me.factory_id).all()
           if _fold(m.name) == f] if me.factory_id is not None else [me]
    return sorted(out, key=lambda m: (m.shift or 9, m.id))


def twin_ids(db: Session, manager_id) -> set:
    return {m.id for m in twins(db, manager_id)}


def with_twins(db: Session, unit_ids) -> list:
    """The units a brigadir answers for: the ones named plus each one's twins —
    what a supervisor's page reads where it used to read their one unit
    (/idle-cell, «Kutish yechimlari»). A unit with no twin comes back alone."""
    out = {int(u) for u in unit_ids or () if u}
    for u in list(out):
        out |= twin_ids(db, u)
    return sorted(out)


def _groups(db: Session) -> list:
    """The live units of each person who runs more than one on a plant."""
    from collections import defaultdict

    from app.models import Manager

    groups: dict = defaultdict(list)
    for m in (db.query(Manager.id, Manager.name, Manager.shift, Manager.factory_id)
              .filter(Manager.archived.is_(False), Manager.factory_id.isnot(None)).all()):
        groups[(m.factory_id, _fold(m.name))].append(m)
    return [ms for ms in groups.values() if len(ms) > 1]


def younger_twins(db: Session) -> set:
    """The twin units whose NAME an earlier (lower-numbered) unit already
    carries, letter for letter. The «Смена отчёт» sheet speaks names and ended
    before any twin existed, so its days are the first unit's alone — never
    counted once per twin."""
    return {m.id for ms in _groups(db) for m in ms
            if any(x.id < m.id and x.name == m.name for x in ms)}


def shift_labels(db: Session) -> dict:
    """``{unit id: «Name · N-smena»}`` for every live unit that shares its
    person with another live unit on its plant — the rows a list keyed by NAME
    would otherwise fold into one (/zagruzka's heatmap: her two units' days
    overwrote each other in one row). Told apart by shift; by unit number if
    two of them share a shift. Every other unit is absent — its name is its
    label."""
    out: dict = {}
    for ms in _groups(db):
        shifts = [m.shift for m in ms]
        for m in ms:
            tag = (f"{m.shift}-smena" if m.shift and shifts.count(m.shift) == 1
                   else f"№{m.id}")
            out[m.id] = f"{m.name} · {tag}"
    return out
