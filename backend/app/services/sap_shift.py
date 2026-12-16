"""A SAP order counts for the shift it was RELEASED for — Abdukarimov Sanjar's
unit first (2026-12-16).

The operator: many brigadirs of the two shifts make the same products under
the same SAP code, so an order released for shift 1 was also counted in the
shift-2 unit's «SAP reja», and the other way round. Which shift an order is
for is told by the CLOCK TIME SAP released it — the заголовок's «Время
создания» (`pp_parser._ZG_MADE_HEADS`, stored at index 9 of a заголовок row):

  • released 00:00 … 14:59 → shift 1 (the night and morning release for the
    day shift — on 16.12 the S-codes came at 03:00–05:59);
  • released 15:00 … 23:59 → shift 2 (the evening releases — 17:xx, 21:xx).

Asked, the operator chose «00:00 till 15:00», both shifts separated, S- and
F-codes alike, and «for now only Abdukarimov Sanjar».

So, on a unit named in `UNITS`, from `FROM`, `production._scoped_faza` leaves
out every operation whose order was released for the OTHER shift than the
unit's own (`managers.shift`) — its plan and its order's «Поставлено», so
«SAP reja» and «SAP fakt» lose the same order. An order with no known release
time (a заголовок stored before this, or a file without the column) is kept,
as before. A unit with no shift set is left alone. ПЛАН and ФАКТ are typed
(or, on a «Manba» «SAP» line, read from «SAP reja» — `sap_qty`), so a locked
line's ПЛАН follows.

A day stored before the release time was kept has no times: it reads as it
did until its фаза and заголовок are uploaded again.
"""
from __future__ import annotations

from datetime import date

from sqlalchemy.orm import Session

from app.services.sap_k3 import named

# TAKEN BACK the same evening (v4.901.1): after a re-upload his «SAP reja»
# read 37 where the morning showed 94 — «ok undo that thing … make it 94».
# No unit is named; the parser still keeps «Время создания» (harmless), and
# `startup.sap_shift_undo_abdukarimov` restated his days from 16.12 once.
UNITS: tuple = ()
FROM = date(2026, 12, 16)
CUT_HOUR = 15          # released before 15:00 → shift 1, from 15:00 → shift 2


def shift_of(made) -> int | None:
    """The shift an order released at «HH:MM» is for; None when unknown."""
    try:
        hour = int(str(made or "").split(":", 1)[0])
    except ValueError:
        return None
    if not 0 <= hour <= 23:
        return None
    return 1 if hour < CUT_HOUR else 2


def unit_shift(db: Session, manager_id, day: date) -> int | None:
    """The shift whose orders alone this unit's fold takes on `day`, or None
    when the rule does not apply to it."""
    if day is None or day < FROM or not named(db, manager_id, UNITS):
        return None
    from app.models import Manager
    m = db.get(Manager, int(manager_id))
    s = getattr(m, "shift", None)
    return s if s in (1, 2) else None


def stamp(ops: list[dict], order_made: dict) -> list[dict]:
    """The operations, each carrying its order's release time as `made`
    (copies — the stored slices are shared by a whole day loop)."""
    if not order_made:
        return ops
    out = []
    for op in ops:
        made = order_made.get(str(op.get("order")))
        out.append({**op, "made": made} if made else op)
    return out
