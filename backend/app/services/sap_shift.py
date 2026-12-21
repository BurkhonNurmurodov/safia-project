"""A SAP order counts for the shift its RELEASE BATCH is for — at the work
centres two units of opposite shifts share (2026-12-21, Niyozov Izzatilla s1 ·
Olishev Islom s2).

The history. On 2026-12-16 the rule was «released 00:00 … 14:59 → shift 1,
15:00 … 23:59 → shift 2» on Abdukarimov Sanjar's unit; it zeroed his shift-1
day (every one of his orders came the evening before) and was taken back the
same evening (v4.901.1). The clock cut had the direction BACKWARDS.

What the files say (21.12, read through the report door, asked by the
operator): at Niyozov's and Olishev's shared teams B2942 / B2943 most SKUs come
as TWO orders — a large one released at 21:57 THE EVENING BEFORE and a smaller
one released at 08:31 ON THE DUE DAY (Булочка с орехом 2720 + 1532, Ватрушка
1440 + 794 …). The 08:31 batch reaches Olishev's and the shared teams only,
never Raximova Kamola's shift-1-only unit; the evening batch reaches both
shifts' teams. So:

  • an order released ON its due day from 06:00 → shift 2 (the morning batch
    for the evening shift);
  • every other order — the evening before, the night (00:00 … 05:59) of the
    due day, any earlier day → shift 1.

The stored заголовок keeps the release TIME only («Время создания», index 9),
not its date. SAP numbers orders in sequence, so the date is read off the
ORDER NUMBERS (`order_shifts`): the day's orders sorted by number, a new
calendar day begins wherever the clock falls back by more than `WRAP_MIN`
(21:57 → 02:09) — read over the orders at the SHARED teams alone (v3:
read over the whole plant's day, 17–19.12 still came out all shift 1). The
LAST such run is the due day's own releases when it
STARTS before `DAY_START_BEFORE` (12:00) — the due day's run opens with the
night or morning release (00:41 … 09:52 on 16–21.12), while a run opening in
the afternoon is the day before's. Every due-day release from 06:00 is shift
2's — the morning batch and the later ones (13:28, 17:23 top-ups, 18:37 on
17–20.12): an order released that afternoon for the same day can only be made
by the evening shift. An order with no known time or a number that is not a
number is KEPT, as is every order of a day with no fallback in its clock
(nothing tells its days apart).

Only on the work centres BOTH units of a pair hold that day (`Scope.shared`);
a team one unit alone holds keeps every order. From `FROM` (the first day the
time was stored). ПЛАН is typed, except on a «Manba» «SAP» line of a locked
unit — there it is «SAP reja» and follows.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from sqlalchemy.orm import Session

from app.services.sap_k3 import named

# (shift-1 unit, shift-2 unit) — names as `sap_k3.named` folds them.
PAIRS: tuple = (("Niyozov Izzatilla", "Olishev Islom"),)
FROM = date(2026, 12, 16)
MORNING_HOUR = 6       # the due day's releases from 06:00 → shift 2
DAY_START_BEFORE = 12  # the last run is the due day's when it starts before 12:00
WRAP_MIN = 60          # the clock falling back by more than this = a new day


@dataclass(frozen=True)
class Scope:
    shift: int
    shared: frozenset


def _minutes(made) -> int | None:
    try:
        h, m = str(made or "").split(":")[:2]
        h, m = int(h), int(m)
    except ValueError:
        return None
    return h * 60 + m if 0 <= h <= 23 and 0 <= m <= 59 else None


def order_shifts(ops: list[dict]) -> dict:
    """{order: 1 | 2} for the orders of ONE due day whose shift can be told
    (see the module text); an order left out is kept by both shifts."""
    seen: dict = {}
    for op in ops:
        o = str(op.get("order") or "")
        m = _minutes(op.get("made"))
        if m is None or not o.isdigit():
            continue
        seen[int(o)] = (o, m)
    runs: list = []
    prev = None
    for _n, (o, m) in sorted(seen.items()):
        if prev is None or m < prev - WRAP_MIN:
            runs.append([])
        runs[-1].append((o, m))
        prev = m
    if len(runs) < 2:
        return {}
    last = runs[-1]
    due_day = min(m for _o, m in last) < DAY_START_BEFORE * 60
    out = {o: 1 for run in runs[:-1] for o, _m in run}
    for o, m in last:
        out[o] = 2 if due_day and m >= MORNING_HOUR * 60 else 1
    return out


def partner_ids(db: Session, manager_id) -> tuple[int | None, list]:
    """(this unit's shift, the live units of the OTHER shift it is paired
    with on its plant) — (None, []) for a unit in no pair."""
    from app.models import Manager
    if manager_id is None:
        return None, []
    me = db.get(Manager, int(manager_id))
    s = getattr(me, "shift", None)
    if me is None or s not in (1, 2):
        return None, []
    for one, two in PAIRS:
        mine, other = (one, two) if s == 1 else (two, one)
        if not named(db, me.id, (mine,)):
            continue
        ids = [m.id for m in db.query(Manager).filter(
                   Manager.archived.is_(False), Manager.factory_id == me.factory_id).all()
               if m.id != me.id and m.shift in (1, 2) and m.shift != s
               and named(db, m.id, (other,))]
        return s, ids
    return None, []


def unit_shift(db: Session, manager_id, day: date) -> Scope | None:
    """The cut this unit's fold takes on `day`, or None when none applies."""
    if day is None or day < FROM:
        return None
    s, others = partner_ids(db, manager_id)
    if not others:
        return None
    from app.routers.production import _unit_sap_scope
    _p, mine, _s = _unit_sap_scope(db, int(manager_id), day)
    theirs: set = set()
    for oid in others:
        theirs |= _unit_sap_scope(db, oid, day)[1]
    shared = frozenset(w for w in (mine & theirs) if w)
    return Scope(s, shared) if shared else None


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
