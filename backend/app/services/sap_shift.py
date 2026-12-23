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


def _runs(ops: list[dict]) -> list:
    """The orders of ONE due day by number, cut into calendar days:
    [[(order, minutes), …], …]. An order with no time or number is left out."""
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
    return runs


def order_shifts(ops: list[dict]) -> dict:
    """{order: 1 | 2} for the orders of ONE due day whose shift can be told
    (see the module text); an order left out is kept by both shifts."""
    runs = _runs(ops)
    if len(runs) < 2:
        return {}
    last = runs[-1]
    due_day = min(m for _o, m in last) < DAY_START_BEFORE * 60
    out = {o: 1 for run in runs[:-1] for o, _m in run}
    for o, m in last:
        out[o] = 2 if due_day and m >= MORNING_HOUR * 60 else 1
    return out


# ── A unit whose day's plan CLOSES at an hour (2026-12-23) ────────────────────
# The operator, on Raximova Kamola (shift 1): «for today's plan after 10:00 do
# not add, even after renewing the sap plan». An order SAP released on its due
# day from that hour — or later still — is never hers, whichever upload brings
# it; her earlier orders go on being corrected by every upload. At ALL her
# teams: shift 2's orders reach ones no shift-2 unit here holds (B0823, B0914).
CLOSES: dict = {("Raximova Kamola", "Рахимова Камола"): 10}   # names → hour
MAIN_FROM_HOUR = 20    # the evening-before batch her plan is released in …
MAIN_MIN = 10          # … is at least this many orders


def closes_at(db: Session, manager_id, day: date) -> int | None:
    """The hour this unit's plan for `day` closes at, None when it does not."""
    if day is None or day < FROM:
        return None
    return next((h for names, h in CLOSES.items() if named(db, manager_id, names)), None)


def late_orders(ops: list[dict], hour: int) -> set:
    """The orders released after ONE due day's plan closed at `hour`.

    The due day is told by the MAIN batch, released the evening before (21:00 …
    23:30, ~50 orders): the run (`WRAP_MIN`) with the most releases from
    `MAIN_FROM_HOUR`. The run after it is the due day — late from `hour` on —
    and any run after that is later still. So a file taken the evening before
    or that night, which holds no due-day release yet, loses nothing; nor does
    a day with no main batch in hand."""
    runs = _runs(ops)
    main = [sum(m >= MAIN_FROM_HOUR * 60 for _o, m in run) for run in runs]
    if not main or max(main) < MAIN_MIN:
        return set()
    after = runs[main.index(max(main)) + 1:]
    return ({o for o, m in after[0] if m >= hour * 60}
            | {o for run in after[1:] for o, _m in run}) if after else set()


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
