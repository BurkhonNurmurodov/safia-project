"""Is a cell WORKING today — the status on `/cells/:id` and in the `/cells`
register (the operator, 2026-12-26: «if in a product have plan then it has to
show the status working for every team yacheyka»).

- **Working** = at least one line the cell makes has a ПЛАН above 0 today.
  Nothing else decides it: no ФАКТ, no people, no clock.
- The ПЛАН is «Zagruzka fayli»'s own, typed or SAP, read through
  `defects.cells_lines` — so the letter, the dated catalog and the units whose
  ПЛАН comes from SAP are answered exactly as that page answers them.
- «Today» is the plant's production day, 08:00 → 08:00 (:func:`today`), ONE
  date for every cell: at 02:00 the night's cells still read the evening their
  shift started on, and from 08:00 everybody reads the new date.
- An archived cell has no status (absent from the answer). Computed on every
  read, never stored."""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.services import defects, pp_catalog


def today(now: Optional[datetime] = None) -> date:
    now = (now or pp_catalog.now_local()).astimezone(pp_catalog.TZ)
    return now.date() - timedelta(days=1) if now.time() < pp_catalog.SHIFT_START else now.date()


def of_cells(db: Session, cells: Iterable, now: Optional[datetime] = None) -> dict[int, dict]:
    """``{cell id: {working, planned, day}}`` — `planned` is how many of the
    cell's lines have a ПЛАН today."""
    cells = [c for c in cells if c.archived_at is None]
    if not cells:
        return {}
    day = today(now)
    lines = defects.cells_lines(db, cells, [day])
    out: dict[int, dict] = {}
    for c in cells:
        planned = sum(1 for rec in lines.get(c.id, {}).values()
                      if rec["days"].get(day, (0.0, 0.0))[0] > 0)
        out[c.id] = {"working": planned > 0, "planned": planned, "day": day.isoformat()}
    return out
