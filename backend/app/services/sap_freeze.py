"""A unit-day whose SAP snapshot no upload may touch again (2026-12-16).

The operator, on Abdukarimov Sanjar's 16.12, once his day was over: «lock it,
today's work is finished — even if a new SAP plan is added, don't touch it»,
and, asked which state: «the current state suits me, freeze it like that».

So an upload (`production._ingest_for_manager`, which the catalog backfill also
runs) and a re-join (`production._rejoin_lines`) write NOTHING for a (unit,
day) named here: its `pp_daily` rows — «SAP reja» / «SAP fakt», and the
«Manba» lock's ПЛАН read from them — stay as they were. Typed ПЛАН / ФАКТ are
not touched by an upload anyway (`pp_calc.TYPED_ONLY_FROM`). Another day is one
more date; another unit one more name.
"""
from __future__ import annotations

from datetime import date

from sqlalchemy.orm import Session

FROZEN: dict[str, tuple[date, ...]] = {
    # 17.12 … 21.12: «SAP reja» set by hand to his own shift's orders
    # (`startup.sap_set_abdukarimov_dec17` / `_dec18` / `_dec19` / `_dec20` / `_dec21`) — no later upload may undo it.
    "Abdukarimov Sanjar": (date(2026, 12, 16), date(2026, 12, 17), date(2026, 12, 18),
                           date(2026, 12, 19), date(2026, 12, 20),
                           date(2026, 12, 21)),
    # 22.12: five products' «SAP reja» set by hand (`startup.sap_set_raximova_dec22`).
    # Both spellings: the two do not fold alike (х → kh).
    "Raximova Kamola": (date(2026, 12, 22),),
    "Рахимова Камола": (date(2026, 12, 22),),
}


def frozen(db: Session, manager_id, day: date) -> bool:
    """Is this unit-day's SAP snapshot closed to every write?"""
    if day is None or manager_id is None:
        return False
    from app.services.sap_k3 import named
    return any(day in days and named(db, manager_id, (unit,))
               for unit, days in FROZEN.items())
