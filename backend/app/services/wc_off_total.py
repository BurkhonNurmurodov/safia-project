"""A team that is on a unit's «Zagruzka fayli» but OUT of the unit's totals.

The operator, 2026-12-17: Artikova Masuda's second-shift team A1280 — a copy
of her A1281 lines (`startup.artikova_a1280_from_a1281`) — stands on her page
with its own row and its own load, and counts in NONE of the unit's figures:
not «Общ.трудаёмкост» (I1) or ФАКТ minutes (F1), not completion, not ΣN, not
the average load nor its SAP twin, and not the fleet загрузка
(`zagruzka_source.unit_labor` / `unit_people`).

`OFF` is THE list: a unit's name (folded) → its work-centre codes (normal
form). A new such team is one more entry here, nothing else.
"""
from __future__ import annotations

import time
from typing import Optional

from sqlalchemy.orm import Session

# Empty since 2026-12-17 (later the same day): A1280 left Artikova Masuda's
# shift-1 unit for a unit of its own on shift 2 (`startup.artikova_shift2_unit`),
# where it is the unit's whole загрузка — and a name entry would match that
# unit too.
OFF: dict[str, frozenset] = {}

_TTL = 600.0
_cache: dict = {"at": 0.0, "ids": {}}


def _norm(code) -> str:
    return str(code or "").strip().upper()


def _fold(name: str) -> str:
    from app.services.people import fold_name
    return fold_name(name or "").replace("kh", "x")


def off_ids(db: Optional[Session] = None) -> dict[int, frozenset]:
    """``{manager_id: {work centre, normal form}}`` for every unit in `OFF` —
    matched by name, re-read every ten minutes (a rename is the only change)."""
    now = time.monotonic()
    if now - _cache["at"] < _TTL:
        return _cache["ids"]
    from app.models import Manager

    own = db is None
    if own:
        from app.database import SessionLocal
        db = SessionLocal()
    want = {_fold(k): frozenset(_norm(c) for c in v) for k, v in OFF.items()}
    out: dict[int, frozenset] = {}
    try:
        for mid, name in db.query(Manager.id, Manager.name).all():
            f = _fold(name)
            for w, wcs in want.items():
                if f == w or f.startswith(w + " "):
                    out[int(mid)] = wcs
                    break
    except Exception:  # noqa: BLE001 — no database (a unit test): nobody is off
        return {}
    finally:
        if own:
            db.close()
    _cache.update(at=now, ids=out)
    return out


def codes(db: Optional[Session], manager_id: int) -> frozenset:
    """The unit's work centres (normal form) kept out of its totals; empty for
    every unit not in `OFF`."""
    return off_ids(db).get(int(manager_id), frozenset())


def is_off(db: Optional[Session], manager_id: int, wc) -> bool:
    return _norm(wc) in codes(db, manager_id)
