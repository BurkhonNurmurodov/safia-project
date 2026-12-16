"""«Uskunalar tozaligi» — every machine photographed by its responsible person
each day, and the AI's word on whether it is clean (docs/equipment-clean.md,
«The daily page», 2026-12-05).

Concept: the responsible person's day is a list that empties itself — three
rounds of three photos per machine, one tap to send each, the answer on the
card; the managers' day opens on the machines that are NOT fine yet.

- **Who is responsible** is the register's «Mas'ul shaxs» (`equipment.
  responsible_id`, a Verifix employee id picked on /equipment). The person's
  PLATFORM profile is the one tied to that Verifix id (`role_profiles.
  vfx_employee_id` / `managers.vfx_employee_id` — the tie the Verifix sync keeps,
  or an admin sets by hand). Every profile so tied opens the page
  (`capabilities.capability_pages` asks :func:`responsible_keys`); a person with
  no tied profile shows on the board as such and cannot send.
- **A machine is photographed :data:`ROUNDS` times a day** (2026-12-08, the
  operator: «3 times a day, each time 3 photos. Total 9 in a day»), the rounds
  in order: a round is done once the AI finds it clean, and the next one opens
  then. The rounds' hours are the operator's to set later («We'll assign the
  times later») — :func:`round_state` is the one place a round opens; until
  then nothing but the round before holds it shut. A day before
  :data:`ROUNDS_FROM` had ONE round, and is read so.
- **A sending is exactly :data:`PHOTOS` photos**, and EVERY sending goes to the
  AI judge (`equipment_clean.judge`) on a worker thread. «Works / broken» is no
  longer asked (2026-12-09, the operator: «we don't check if the equipment is
  broken or not … AI tells if the equipment is clean or not, that's it») — a
  tab from before still sends the field and it is ignored; rows sent 5–8 Dec
  keep theirs. «iflos» / «noaniq» is sent again — a new `equipment_checks` row
  of the same round; a round's latest row is its answer.
- **Per shift (2026-12-09)**: «Mas'ul shaxs» is a person PER SHIFT
  (`responsible_id` = 1-smena, `responsible2_id` = 2-smena), each owing the
  machine's three rounds on their own SHIFT-DAY — the platform's rule
  (`live_overview.shift_frame`: the most recent shift start names the day, so a
  night shift's 02:00 belongs to the night before) — and a slot is the pair
  (machine, shift). A shift with nobody asks nothing.
- **Round windows (2026-12-09)**: each shift's three windows are typed per
  machine (`times1` / `times2`, :func:`parse_times`). A round opens at its
  window's start — and only once the round before is clean (the rounds keep
  their order) — and a sending after the window's end is accepted but LATE
  (`due_at` on the sending). With no windows set a round is open all day and
  never late — until :data:`DEFAULT_FROM`.
- **Default windows (2026-12-16)**: a machine with no windows of its own for a
  shift follows :data:`DEFAULT_TIMES` (the operator's) on every shift-day from
  :data:`DEFAULT_FROM`; its own windows still win (:func:`times_of`). The
  rounds keep their own shift clock, :data:`SHIFT_START` — 08:00 / 17:00, not
  the cells' «Smena vaqtlari»: shift 2's first default round is at 17:10.
- A photo the item was sent with before is refused (`sha`), and so is one whose
  camera clock is more than :data:`OLD_AFTER` behind the sending.
- **A slot owes only once it is SET UP (2026-12-16, «Sozlash»)**: the machine
  has BOTH its setup sets (an Automation Specialist's three photos of it clean
  and, from that evening, three of it NOT clean — `services/equipment_setup.py`),
  the shift has its person AND its three windows (its own or the defaults,
  :func:`times_of`). The moment that became true is `equipment.ready1_at` / `ready2_at`
  (:func:`sync_ready`; a new person starts afresh). From that moment the slot
  owes the round whose window is still running and every later one — a round
  whose window had already passed is not owed (:func:`first_round`); a day
  before :data:`SETUP_FROM` is read as it was. Every daily sending of a set-up
  machine is judged BESIDE both its sets — which machine, and what it looks
  like clean and dirty: a photo of another machine comes back «unclear»
  (`other_machine`) and the round is sent again.
"""
from __future__ import annotations

import hashlib
import io
import logging
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time as dtime, timedelta, timezone
from typing import Iterable, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.identity import parse_profile_key
from app.models import Equipment, EquipmentCheck, EquipmentCheckPhoto, Manager, RoleProfile
from app.services import equipment_cells

log = logging.getLogger(__name__)

TZ = ZoneInfo("Asia/Tashkent")
PAGE = "equipment-clean"
PHOTOS = 3                                  # exactly this many photos per sending
ROUNDS = 3                                  # sendings a machine owes a day, in order
ROUNDS_FROM = date(2026, 12, 8)             # the first day of three rounds; one before
MAX_BYTES = 20 * 1024 * 1024                # one photo, as sent
OLD_AFTER = timedelta(hours=12)             # a camera clock further behind = an old photo
SHIFTS = (1, 2)                             # a machine's two slots, one person each
STATUSES = ("pending", "clean", "dirty", "unclear", "broken")  # broken: rows before 2026-12-08 only
ROUND_DONE = ("clean", "broken")            # nothing more is asked of the round
SETUP_FROM = date(2026, 12, 16)             # the first day a slot owes only once set up
NEEDS = ("photos", "dirty", "person", "times")   # what a slot lacks before it owes (:func:`missing`)
AGAIN = ("dirty", "unclear")                # cleaned / re-shot, the round is sent again
NOTE_MAX = 300
MAX_TRIES = 6                               # AI failures before the sending reads «noaniq»
LEASE = timedelta(minutes=5)                # a worker's hold on one sending
SWEEP_DAYS = 2                              # how far back a waiting sending is retried
THUMB_SIDE = 360                            # a list tile, when it is cut here

# The round windows every machine follows unless it has its own (the operator,
# 2026-12-16: «These are default times to check the cleanness of the
# equipments»), from the shift-day DEFAULT_FROM — a day already under way when
# they were named keeps its rules, so nothing sent that day turns late.
DEFAULT_TIMES = {1: "08:10-08:20, 13:00-13:10, 16:50-17:00",
                 2: "17:10-17:20, 21:00-21:10, 00:50-01:00"}
DEFAULT_FROM = date(2026, 12, 17)
# Each shift's day starts here (minutes of the day) — the rounds' own clock,
# NOT «Smena vaqtlari» (the cells' 08:00 / 20:00): shift 2's first default
# round is at 17:10, three hours before the cells' night shift, and a window
# may never cross its shift's start (:func:`check_times`). So the equipment
# shifts hand over at 17:00 (2026-12-16; until then the cells' clock).
SHIFT_START = {1: 8 * 60, 2: 17 * 60}


def today() -> date:
    """Tashkent's calendar day — a fallback with no database at hand; the page
    reads each shift's own day (:func:`shift_day`)."""
    return datetime.now(TZ).date()


def shift_starts(db: Optional[Session] = None) -> dict[int, int]:
    """{shift: its start, minutes of the day} — the rounds' own shift clock
    (:data:`SHIFT_START`; `db` is kept for the callers, nothing is read)."""
    return dict(SHIFT_START)


def shift_day(db: Session, shift: int, now: Optional[datetime] = None,
              starts: Optional[dict] = None) -> date:
    """The shift-day on the clock for `shift`: the date of its most recent
    start (`live_overview.shift_frame`'s rule — a night shift's small hours
    belong to the night before, and the day lasts until the next start)."""
    now = (now or datetime.now(TZ)).astimezone(TZ)
    s = (starts or shift_starts(db)).get(shift, 480)
    m = now.hour * 60 + now.minute
    return now.date() if m >= s else now.date() - timedelta(days=1)


def day_start(day: date, shift: int, starts: dict) -> datetime:
    """When `shift`'s shift-day `day` begins (its shift's start that date)."""
    return datetime.combine(day, dtime(0), tzinfo=TZ) + timedelta(minutes=starts.get(shift, 480))


def board_today(db: Session, starts: Optional[dict] = None) -> date:
    """The board's day by default — the later of the two shifts' days."""
    starts = starts or shift_starts(db)
    return max(shift_day(db, s, starts=starts) for s in SHIFTS)


def person_of(e: Equipment, shift: int) -> tuple[str, str]:
    """(Verifix id, name) of `shift`'s «Mas'ul shaxs» — ("", "") for nobody."""
    if shift == 2:
        return e.responsible2_id or "", e.responsible2 or ""
    return e.responsible_id or "", e.responsible or ""


def own_times(e: Equipment, shift: int) -> str:
    """The windows typed on the machine for `shift` ("" = none of its own)."""
    return (e.times2 if shift == 2 else e.times1) or ""


def times_of(e: Equipment, shift: int, day: Optional[date] = None) -> str:
    """The windows in force for `shift` on its shift-day `day` (None = from now
    on): the machine's own, else :data:`DEFAULT_TIMES` from :data:`DEFAULT_FROM`."""
    own = own_times(e, shift)
    if own or (day is not None and day < DEFAULT_FROM):
        return own
    return DEFAULT_TIMES.get(shift, "")


# ── the round windows ────────────────────────────────────────────────────────
_WIN = re.compile(r"^\s*(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})\s*$")


def parse_times(text: Optional[str]) -> list[tuple[int, int]]:
    """«08:00-10:00, 12:00-14:00, 16:00-18:00» → [(480, 600), …] — minutes of
    the day; [] for blank. Raises ValueError("format" | "count")."""
    parts = [p for p in re.split(r"[,;\n]", text or "") if p.strip()]
    if not parts:
        return []
    if len(parts) != ROUNDS:
        raise ValueError("count")
    out = []
    for p in parts:
        m = _WIN.match(p)
        if not m:
            raise ValueError("format")
        h1, m1, h2, m2 = (int(x) for x in m.groups())
        if h1 > 23 or h2 > 23 or m1 > 59 or m2 > 59:
            raise ValueError("format")
        out.append((h1 * 60 + m1, h2 * 60 + m2))
    return out


def canon_times(pairs: list[tuple[int, int]]) -> str:
    f = lambda t: f"{t // 60:02d}:{t % 60:02d}"   # noqa: E731
    return ", ".join(f"{f(a)}-{f(b)}" for a, b in pairs)


def check_times(text: Optional[str], start: int) -> str:
    """The windows of a shift that starts at `start` (minutes), validated and in
    canonical form ("" = none). Each window lies inside one shift-day (it may
    pass midnight, never the shift's own start), and they come in order without
    overlapping. Raises ValueError("format" | "count" | "span" | "order")."""
    pairs = parse_times(text)
    prev = -1
    for a, b in pairs:
        ra, rb = (a - start) % 1440, (b - start) % 1440
        if rb <= ra:
            raise ValueError("span")
        if ra < prev:
            raise ValueError("order")
        prev = rb
    return canon_times(pairs)


def windows(e: Equipment, shift: int, day: date, starts: dict) -> Optional[list[tuple[datetime, datetime]]]:
    """Each round's (opens, due) on `shift`'s day `day` — None when the
    machine has no windows for that shift that day, its own or the defaults
    (open all day, never late)."""
    try:
        pairs = parse_times(times_of(e, shift, day))
    except ValueError:
        return None
    if not pairs:
        return None
    s = starts.get(shift, 480)
    t0 = day_start(day, shift, starts)
    return [(t0 + timedelta(minutes=(a - s) % 1440), t0 + timedelta(minutes=(b - s) % 1440)) for a, b in pairs]


def rounds_on(day: date) -> int:
    """How many rounds `day` asks of a machine (see the module)."""
    return ROUNDS if day >= ROUNDS_FROM else 1


def round_state(checks: list[EquipmentCheck], n: int,
                first: Optional[int] = 1) -> tuple[list[str], Optional[int]]:
    """A slot's rounds on one day from its sendings that day (oldest first):
    each round's answer — its latest sending's status, «todo» while it has none
    — and the round owed now: the first not done, None once all `n` are. The
    rounds keep their order; WHEN the owed round opens is its window's
    (:func:`windows`, read by the caller). A round before `first` is not owed
    (:func:`first_round`) — «skip» where nothing was sent; `first` None owes
    none of them."""
    last: dict[int, EquipmentCheck] = {}
    for c in checks:
        last[c.round_no or 1] = c
    states = [last[r].status if r in last else "todo" for r in range(1, n + 1)]
    begin = n + 1 if first is None else first
    states = [("skip" if st == "todo" and r < begin else st) for r, st in enumerate(states, start=1)]
    now = next((r for r, st in enumerate(states, start=1) if r >= begin and st not in ROUND_DONE), None)
    return states, now


def title(e: Equipment) -> str:
    return e.name_real or e.name_doc or f"#{e.id}"


# ── is the slot owed (2026-12-16, «Sozlash») ─────────────────────────────────
def ready_at(e: Equipment, shift: int) -> Optional[datetime]:
    """When slot (`e`, `shift`) started owing its rounds — None: it owes nothing."""
    return e.ready2_at if shift == 2 else e.ready1_at


def _set_ready(e: Equipment, shift: int, value: Optional[datetime]) -> None:
    if shift == 2:
        e.ready2_at = value
    else:
        e.ready1_at = value


def missing(e: Equipment, shift: int) -> list[str]:
    """What slot (`e`, `shift`) lacks before it owes (:data:`NEEDS`, in that
    order): the machine's setup photos — of it clean («photos») and of it not
    clean («dirty») — the shift's person, its three windows."""
    out = []
    if not e.setup_id:
        out.append("photos")
    if not getattr(e, "setup_dirty_id", None):
        out.append("dirty")
    if not person_of(e, shift)[0]:
        out.append("person")
    try:
        whole = len(parse_times(times_of(e, shift))) == ROUNDS
    except ValueError:
        whole = False
    if not whole:
        out.append("times")
    return out


def sync_ready(e: Equipment, now: Optional[datetime] = None, reset: Iterable[int] = ()) -> bool:
    """Bring `e.ready1_at` / `ready2_at` in step with the register: a slot that
    has everything starts owing NOW (or keeps the moment it started), one that
    lost anything owes nothing; a shift in `reset` — its person changed —
    starts afresh now. Never commits; True when anything changed."""
    now = now or datetime.now(TZ)
    reset = set(reset or ())
    changed = False
    for shift in SHIFTS:
        cur = ready_at(e, shift)
        new = None if missing(e, shift) else (now if cur is None or shift in reset else cur)
        if new != cur:
            _set_ready(e, shift, new)
            changed = True
    return changed


def sync_all(db: Session, now: Optional[datetime] = None) -> int:
    """Every machine brought in step (the rounds pass, each minute) — a
    safety net under the writes that call :func:`sync_ready` themselves; it
    never restarts a slot."""
    n = 0
    for e in db.query(Equipment).order_by(Equipment.id):
        n += sync_ready(e, now)
    if n:
        db.commit()
        forget()
    return n


def first_round(e: Equipment, shift: int, day: date, starts: dict,
                wins: Optional[list] = None) -> Optional[int]:
    """The first round slot (`e`, `shift`) owes on its shift-day `day` — None
    when it owes none that day. Set up before the day began: round 1. Set up
    during it: the round whose window had not ended yet (the operator,
    2026-12-16: «Immediately» — a window already passed is not owed). A day
    before :data:`SETUP_FROM` owes from round 1, as it always did."""
    if day < SETUP_FROM:
        return 1
    at = ready_at(e, shift)
    if at is None:
        return None
    t0 = day_start(day, shift, starts)
    if at <= t0:
        return 1
    if at >= t0 + timedelta(days=1):
        return None
    if not wins:
        return 1
    return next((r for r, (_a, due) in enumerate(wins, start=1) if due > at), None)


# ── who is responsible ───────────────────────────────────────────────────────
_cache: dict = {"at": 0.0, "keys": frozenset()}
_TTL = 30.0
_lock = threading.Lock()


def profiles_by_vid(db: Session, vids: Iterable[str]) -> dict[str, list[dict]]:
    """Verifix id → the standing platform profiles tied to it, [{key, name, role}]:
    the leader / manager / admin / guest profiles (`role_profiles`, none that has
    ended) and the brigadir units (`managers`, none archived)."""
    vids = sorted({v for v in vids if v})
    out: dict[str, list[dict]] = {}
    if not vids:
        return out
    day = today()
    for pid, role, name, vid in (db.query(RoleProfile.id, RoleProfile.role, RoleProfile.name,
                                          RoleProfile.vfx_employee_id)
                                 .filter(RoleProfile.vfx_employee_id.in_(vids),
                                         or_(RoleProfile.ended_on.is_(None), RoleProfile.ended_on > day))
                                 .order_by(RoleProfile.id)):
        out.setdefault(vid, []).append({"key": f"{role}:{pid}", "name": name, "role": role})
    for mid, name, vid in (db.query(Manager.id, Manager.name, Manager.vfx_employee_id)
                           .filter(Manager.vfx_employee_id.in_(vids), Manager.archived.is_(False))
                           .order_by(Manager.id)):
        out.setdefault(vid, []).append({"key": f"supervisor:{mid}", "name": name, "role": "supervisor"})
    return out


def named_vids(db: Session) -> list[str]:
    """Every Verifix id named «Mas'ul shaxs» on some machine, either shift."""
    out = {r[0] for r in db.query(Equipment.responsible_id).filter(Equipment.responsible_id != "").distinct()}
    out |= {r[0] for r in db.query(Equipment.responsible2_id).filter(Equipment.responsible2_id != "").distinct()}
    return sorted(out)


def responsible_keys(db: Session) -> frozenset:
    """Every profile tied to the «Mas'ul shaxs» of some item, either shift —
    whom the page opens for. Read at most every 30 s: `capability_pages` asks on
    every request through a page guard; :func:`forget` after a register write."""
    now = time.monotonic()
    if now - _cache["at"] > _TTL:
        vids = named_vids(db)
        keys = frozenset(p["key"] for ps in profiles_by_vid(db, vids).values() for p in ps)
        with _lock:
            _cache.update(at=now, keys=keys)
    return _cache["keys"]


def forget() -> None:
    _cache["at"] = 0.0


def tie_people(db: Session, vids: Iterable[str]) -> list[dict]:
    """The people «Mas'ul shaxs» names, tied to their own profiles where none
    of a role carries their Verifix id yet (`verifix_sync.tie_named`, 2026-12-07:
    an admin named himself and the page said «profili yo'q», so he could not
    send). Called after every /equipment save that names somebody, and once at
    boot for the names already there. Commits; never raises — a failure leaves
    the machine as it stood. Returns the ties made, each with its `vid`."""
    from app.services import action_log, verifix_sync
    out: list[dict] = []
    for vid in sorted({v for v in vids if v}):
        try:
            made = verifix_sync.tie_named(db, vid)
            db.commit()
        except Exception:  # noqa: BLE001
            db.rollback()
            log.exception("equipment clean: tying the profiles of %s", vid)
            continue
        for t in made:
            log.info("equipment clean: %s tied to Verifix %s (%s)", t["key"], vid, t["how"])
            role, ref = parse_profile_key(t["key"])
            action_log.record_system("org", "org.verifix_tie_named", db=db, target_kind="profile",
                                     target_id=ref, target_name=t["name"],
                                     details=[("role", role), ("vfx_id", vid), ("how", t["how"])])
            out.append({**t, "vid": vid})
    if out:
        forget()
    return out


def tie_named_at_boot() -> None:
    """Boot step (`later`): every «Mas'ul shaxs» already named, tied as a save
    would tie it. Idempotent — a person already carried is left alone."""
    from app.database import SessionLocal
    with SessionLocal() as db:
        vids = named_vids(db)
        if vids:
            tie_people(db, vids)


def own_pages(db: Session, key: Optional[str]) -> list[str]:
    """The pages a POSITION opens by being responsible for equipment — what the
    org chart adds to its access answer (`org_chart.resolve_access`)."""
    return [PAGE] if key and key in responsible_keys(db) else []


def profile_vid(db: Session, key: Optional[str]) -> Optional[str]:
    """The Verifix employee id a profile is tied to, or None."""
    role, ref = parse_profile_key(key)
    if not role or not ref:
        return None
    if role == "supervisor":
        row = db.query(Manager.vfx_employee_id).filter(Manager.id == ref).first()
    else:
        row = db.query(RoleProfile.vfx_employee_id).filter(RoleProfile.id == ref).first()
    return (row[0] or None) if row else None


# ── who sees the board ───────────────────────────────────────────────────────
def sees_board(db: Session, payload: dict) -> bool:
    """Does the viewer hold the page by role, grant or being an admin — not
    merely by being responsible? Those see every machine in their reach; a
    responsible person alone sees their own."""
    from app.capabilities import caller_caps, caller_denied_pages, page_cap
    from app.permissions import get_page_access
    if PAGE in caller_denied_pages(db, payload):
        return False
    role = payload.get("role")
    if role == "admin" or role in get_page_access(db).get(PAGE, []):
        return True
    return page_cap(PAGE) in caller_caps(db, payload)


def reach_units(db: Session, payload: dict) -> Optional[set[int]]:
    """The units whose machines a board viewer reads — None = every machine.
    A plant-bound top-manager reads their plant's; a brigadir or a leader given
    the page reads their own unit's. A machine on no platform cell belongs to no
    unit, so it is read only by those with no narrowing at all."""
    from app.services import factory_scope
    role = payload.get("role")
    if role in ("supervisor", "leader"):
        return {int(payload["role_id"])} if payload.get("role_id") else set()
    ids = factory_scope.viewer_unit_ids(db, payload)
    return None if ids is None else set(ids)


# ── the day as the page reads it ─────────────────────────────────────────────
def _check_wire(c: EquipmentCheck, photo_ids: list[int], sent: int) -> dict:
    v = c.verdict or {}
    return {
        "id": c.id, "round": c.round_no or 1, "shift": c.shift or 1, "status": c.status,
        "broken": bool(c.broken), "note": c.note or "",
        "at": c.created_at.isoformat() if c.created_at else None,
        "late": bool(c.due_at and c.created_at and c.created_at > c.due_at),
        "judged_at": c.judged_at.isoformat() if c.judged_at else None,
        "by": c.author_name or "", "by_key": c.author_key,
        "photos": photo_ids, "sent": sent,
        "waiting": bool(c.status == "pending" and c.error),
        "verdict": {k: v.get(k) for k in ("flags", "level", "place", "findings", "reasons", "inv_state", "alike")}
        if v else None,
    }


def _photo_ids(db: Session, check_ids: list[int]) -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    if not check_ids:
        return out
    for pid, cid in (db.query(EquipmentCheckPhoto.id, EquipmentCheckPhoto.check_id)
                     .filter(EquipmentCheckPhoto.check_id.in_(check_ids))
                     .order_by(EquipmentCheckPhoto.check_id, EquipmentCheckPhoto.slot)):
        out.setdefault(cid, []).append(pid)
    return out


def slot_checks(db: Session, slots: list[tuple[int, int, date]]) -> dict[tuple, list[EquipmentCheck]]:
    """{(item, shift, day): its sendings, oldest first} for each slot asked."""
    out: dict[tuple, list[EquipmentCheck]] = {}
    if not slots:
        return out
    want = set(slots)
    days = sorted({d for _, _, d in slots})
    ids = sorted({i for i, _, _ in slots})
    for c in (db.query(EquipmentCheck)
              .filter(EquipmentCheck.day.in_(days), EquipmentCheck.equipment_id.in_(ids))
              .order_by(EquipmentCheck.equipment_id, EquipmentCheck.id)):
        k = (c.equipment_id, c.shift or 1, c.day)
        if k in want:
            out.setdefault(k, []).append(c)
    return out


def slot_state(cs: list[EquipmentCheck], wins, day: date, now: datetime,
               start: Optional[datetime] = None, first: Optional[int] = 1) -> dict:
    """Where a slot stands: each round's answer, the round owed now, and the
    slot's one state — the owed round's answer, «wait» while its window (or,
    with no window, its shift-day — `start`: the night shift on the day's
    board before 20:00) has not opened, «late» while it is unsent past its
    window, «clean» once all are, «off» when the day owes none of them
    (`first` None — the machine is not set up)."""
    states, owed = round_state(cs, rounds_on(day), first)
    opens = due = None
    if owed and wins and owed <= len(wins):
        opens, due = wins[owed - 1]
    elif owed and start is not None and now < start:
        opens = start
    if owed is None:
        if first is None:
            status = "off"
        else:
            status = "clean" if states[-1] == "clean" else states[-1]
    else:
        status = states[owed - 1]
        if status == "todo" and opens and now < opens:
            status = "wait"
        elif status == "todo" and due and now > due:
            status = "late"
    return {"states": states, "owed": owed, "status": status, "opens": opens, "due": due}


def round_live(states: list[str], wins, now: datetime, start: datetime) -> list[str]:
    """Each round of a slot as it stands at `now` (2026-12-16 — «Nazorat»'s
    board of the day's rounds): its answer once sent; unsent, «wait» before its
    window opens (no window: before its shift-day began), «late» once its window
    — or, with none, its shift-day — has ended, else «todo» (open now). A round
    the day did not owe stays «skip». Read off the clock alone: a round behind
    an unfinished one reads as its window says."""
    out = []
    for r, st in enumerate(states, start=1):
        if st != "todo":
            out.append(st)
            continue
        opens, due = (wins[r - 1] if wins and r <= len(wins) else (start, start + timedelta(days=1)))
        out.append("wait" if now < opens else "late" if now > due else "todo")
    return out


def unit_of(e: Equipment, by_code: dict) -> tuple[dict, Optional[int]]:
    """The machine's live cell link and its first cell's unit."""
    link = equipment_cells.live(e.cell_code, by_code)
    first = by_code.get(link["cells"][0]["code"].upper()) if link["cells"] else None
    return link, (first.get("unit") if first else None)


def _roll_rounds(db: Session, slots: list[tuple[int, int, date]]) -> dict[tuple, list[int]]:
    """{(item, shift, day): the rounds its roll holds} — which rounds a past
    day OWED, whatever the register says now."""
    from app.models import EquipmentRound
    out: dict[tuple, list[int]] = {}
    if not slots:
        return out
    want = set(slots)
    for eid, shift, day, r in (db.query(EquipmentRound.equipment_id, EquipmentRound.shift,
                                        EquipmentRound.day, EquipmentRound.round_no)
                               .filter(EquipmentRound.day.in_(sorted({d for _, _, d in slots})),
                                       EquipmentRound.equipment_id.in_(sorted({i for i, _, _ in slots})))):
        if (eid, shift, day) in want:
            out.setdefault((eid, shift, day), []).append(r)
    return out


def _items(db: Session, slots: list[tuple[Equipment, int, date]], now: Optional[datetime] = None) -> list[dict]:
    """Each (machine, shift, day) slot as the page draws it."""
    from app.services import equipment_setup
    now = now or datetime.now(TZ)
    starts = shift_starts(db)
    current = {s: shift_day(db, s, now, starts) for s in SHIFTS}
    by_code = equipment_cells.cells(db)
    factory_of = dict(db.query(Manager.id, Manager.factory_id).all())
    people = profiles_by_vid(db, [person_of(e, s)[0] for e, s, _ in slots])
    sent = slot_checks(db, [(e.id, s, d) for e, s, d in slots])
    roll = _roll_rounds(db, [(e.id, s, d) for e, s, d in slots if d < current[s]])
    photos = _photo_ids(db, [cs[-1].id for cs in sent.values()])
    setups = equipment_setup.photo_ids(db, {i for e, _, _ in slots for i in (e.setup_id, e.setup_dirty_id) if i})
    f = lambda t: t.astimezone(TZ).strftime("%H:%M")   # noqa: E731
    out = []
    for e, shift, day in slots:
        link, unit = unit_of(e, by_code)
        vid, name = person_of(e, shift)
        cs = sent.get((e.id, shift, day), [])
        c = cs[-1] if cs else None
        wins = windows(e, shift, day, starts)
        first = first_round(e, shift, day, starts, wins)
        if first is None and day < current[shift] and (e.id, shift, day) in roll:
            # a past day the register no longer explains (a new person since):
            # its roll says what it owed
            first = min(roll[(e.id, shift, day)])
        t0 = day_start(day, shift, starts)
        st = slot_state(cs, wins, day, now, t0, first)
        out.append({
            "id": e.id, "shift": shift, "key": f"{e.id}:{shift}", "day": day.isoformat(),
            "name": title(e), "inv": e.inv_code or "", "serial": e.serial or "",
            "cells": link["cells"], "bolims": link["cell_bolims"],
            "department": e.department or "",
            "unit": unit, "brigadir": link["cell_brigadir"],
            "factory": factory_of.get(unit) if unit else None,
            "person": {"vid": vid, "name": name,
                       "keys": [p["key"] for p in people.get(vid, [])]} if vid else None,
            "status": st["status"], "round": st["owed"], "rounds": st["states"],
            "windows": [[f(a), f(b)] for a, b in wins] if wins else None,
            "opens_at": st["opens"].isoformat() if st["opens"] and st["status"] == "wait" else None,
            "due_at": st["due"].isoformat() if st["due"] else None,
            "check": _check_wire(c, photos.get(c.id, []), len(cs)) if c else None,
            # each round as it stands NOW (2026-12-16, «Nazorat»'s rounds board)
            "live": round_live(st["states"], wins, now, t0) if first is not None else None,
            "setup": setups.get(e.setup_id, []) if e.setup_id else [],
            "setup_dirty": setups.get(e.setup_dirty_id, []) if e.setup_dirty_id else [],
        })
    return out


_ORDER = {"dirty": 0, "unclear": 1, "late": 2, "todo": 3, "pending": 4, "wait": 5, "broken": 6, "clean": 7,
          "off": 8}


def _mine_order(i: dict) -> tuple:
    # what can be sent now first, then what is being read, then what opens later
    return (i["round"] is None, i["status"] == "pending", i["status"] == "wait",
            i.get("opens_at") or "", i["name"].lower(), i["shift"])


def _named(db: Session, vids: set[str]) -> list[tuple[Equipment, int]]:
    rows = (db.query(Equipment)
            .filter(or_(Equipment.responsible_id.in_(vids), Equipment.responsible2_id.in_(vids)))
            .order_by(Equipment.id).all())
    return [(e, s) for e in rows for s in SHIFTS if person_of(e, s)[0] in vids]


def mine_items(db: Session, vids: Iterable[str], starts: Optional[dict] = None) -> list[dict]:
    """The slots these people answer for and OWE, each on its shift's current
    day — the page's «Mening uskunalarim» and the bot's list
    (`equipment_clean_chat`) are this one answer, so the chat never names a
    machine the page does not. A slot not set up yet is :func:`waiting_items`'."""
    vids = {v for v in vids if v}
    if not vids:
        return []
    starts = starts or shift_starts(db)
    slots = [(e, s, shift_day(db, s, starts=starts)) for e, s in _named(db, vids) if ready_at(e, s)]
    items = [i for i in (_items(db, slots) if slots else []) if i["status"] != "off"]
    items.sort(key=_mine_order)
    return items


def waiting_items(db: Session, vids: Iterable[str], starts: Optional[dict] = None) -> list[dict]:
    """The slots these people are named to that owe nothing TODAY — the machine
    or the shift is not set up yet (`needs`: :func:`missing`), or it was set up
    after the day's last window («tomorrow»). Said on the page and in the chat,
    so a person named to a machine knows why it is not on their list."""
    vids = {v for v in vids if v}
    if not vids:
        return []
    starts = starts or shift_starts(db)
    out = []
    for e, s in _named(db, vids):
        day = shift_day(db, s, starts=starts)
        if ready_at(e, s) and first_round(e, s, day, starts, windows(e, s, day, starts)) is not None:
            continue                       # on :func:`mine_items`' list
        needs = missing(e, s)
        out.append({"id": e.id, "shift": s, "key": f"{e.id}:{s}", "name": title(e),
                    "inv": e.inv_code or "", "needs": needs, "tomorrow": not needs})
    out.sort(key=lambda i: (i["name"].lower(), i["shift"]))
    return out


def day_payload(db: Session, payload: dict, viewer_key: Optional[str], day: Optional[date]) -> dict:
    """THE answer of `GET /api/equipment-clean`: the viewer's own slots (`mine`,
    each on its shift's current day — None when they answer for none) and the
    board of every slot in their reach for `day` (`board`, None for a
    responsible person alone). `unassigned` counts, per shift, the machines in
    reach nobody answers for."""
    from app.capabilities import page_admin
    from app.services import equipment_setup
    starts = shift_starts(db)
    now_day = board_today(db, starts)
    board_ok = sees_board(db, payload)
    vid = profile_vid(db, viewer_key)
    out: dict = {"today": now_day.isoformat(), "photos": PHOTOS, "rounds": rounds_on(now_day),
                 "admin": page_admin(db, payload, PAGE), "can_setup": equipment_setup.can_setup(db, payload),
                 # «Raund vaqtlari»: the page's admins and the Automation Specialists
                 "can_times": page_admin(db, payload, PAGE) or equipment_setup.can_setup(db, payload),
                 "mine": None, "board": None}
    items = mine_items(db, [vid], starts)
    waiting = waiting_items(db, [vid], starts)
    if items or waiting:
        out["mine"] = {"day": now_day.isoformat(), "items": items, "waiting": waiting}
    if board_ok:
        d = min(day or now_day, now_day)
        units = reach_units(db, payload)
        by_code = equipment_cells.cells(db)
        rows = []
        for e in db.query(Equipment).order_by(Equipment.id):
            if units is not None and unit_of(e, by_code)[1] not in units:
                continue
            rows.append(e)
        items = _items(db, [(e, s, d) for e in rows for s in SHIFTS if person_of(e, s)[0]])
        # a slot the day owed nothing (not set up) is listed only where it was sent
        items = [i for i in items if i["status"] != "off" or i["check"]]
        items.sort(key=lambda i: (_ORDER.get(i["status"], 9), i["name"].lower(), i["shift"]))
        unassigned = {str(s): sum(1 for e in rows if not person_of(e, s)[0]) for s in SHIFTS}
        # what stands between the named slots and their photos (2026-12-16)
        setup = {"photos": sum(1 for e in rows if not (e.setup_id and e.setup_dirty_id)
                               and any(person_of(e, s)[0] for s in SHIFTS)),
                 "times": {str(s): sum(1 for e in rows if person_of(e, s)[0]
                                       and "times" in missing(e, s)) for s in SHIFTS}}
        out["board"] = {"day": d.isoformat(), "items": items, "unassigned": unassigned,
                        "setup": setup, "machines": len(rows),
                        "coverage": coverage(db, rows, by_code)}
    return out


def coverage(db: Session, rows: list[Equipment], by_code: Optional[dict] = None) -> list[dict]:
    """How far the machines in reach are under control, per unit (2026-12-16,
    «Nazorat»'s first card): how many machines, how many are set up (both
    photo sets), and per shift how many have their person, their round times
    and OWE their rounds. One row per unit — a machine on no platform cell is
    the row with unit None — so the page sums the rows its filters keep."""
    by_code = by_code if by_code is not None else equipment_cells.cells(db)
    factory_of = dict(db.query(Manager.id, Manager.factory_id).all())
    out: dict = {}
    for e in rows:
        link, unit = unit_of(e, by_code)
        row = out.get(unit)
        if row is None:
            row = out[unit] = {"unit": unit, "factory": factory_of.get(unit) if unit else None,
                               "brigadir": link["cell_brigadir"] if unit else None, "machines": 0, "setup": 0,
                               **{k: {str(s): 0 for s in SHIFTS} for k in ("person", "times", "ready")}}
        row["machines"] += 1
        row["setup"] += bool(e.setup_id and getattr(e, "setup_dirty_id", None))
        for s in SHIFTS:
            need = missing(e, s)
            row["person"][str(s)] += "person" not in need
            row["times"][str(s)] += "times" not in need
            row["ready"][str(s)] += ready_at(e, s) is not None
    return sorted(out.values(), key=lambda r: (r["unit"] is None, r["unit"] or 0))


def item_payload(db: Session, e: Equipment, day: date, shift: int = 1) -> dict:
    """One slot on one day with EVERY sending of it (the detail dialog)."""
    item = _items(db, [(e, shift, day)])[0]
    checks = (db.query(EquipmentCheck)
              .filter(EquipmentCheck.day == day, EquipmentCheck.equipment_id == e.id,
                      EquipmentCheck.shift == shift)
              .order_by(EquipmentCheck.id.desc()).all())
    photos = _photo_ids(db, [c.id for c in checks])
    item["history"] = [_check_wire(c, photos.get(c.id, []), len(checks)) for c in checks]
    return item


def may_read_item(db: Session, payload: dict, viewer_key: Optional[str], e: Equipment) -> bool:
    """The item's responsible person (either shift), or a board viewer whose
    reach holds it."""
    vid = profile_vid(db, viewer_key)
    if vid and vid in (e.responsible_id, e.responsible2_id):
        return True
    if not sees_board(db, payload):
        return False
    units = reach_units(db, payload)
    if units is None:
        return True
    return unit_of(e, equipment_cells.cells(db))[1] in units


# ── a sending ────────────────────────────────────────────────────────────────
class Refused(ValueError):
    """A sending the page must say no to — `code` names why, `slot` which photo."""

    def __init__(self, code: str, slot: Optional[int] = None, status: int = 422, at: Optional[str] = None):
        super().__init__(code)
        self.code, self.slot, self.status, self.at = code, slot, status, at


def taken_at(raw: bytes) -> Optional[datetime]:
    """When the camera says it took the photo (EXIF DateTimeOriginal, else
    DateTime) — naive, the phone's own wall clock; None when it does not say."""
    try:
        from PIL import Image
        exif = Image.open(io.BytesIO(raw)).getexif()
        val = exif.get_ifd(0x8769).get(0x9003) or exif.get(0x0132)
        if not val:
            return None
        return datetime.strptime(str(val).strip()[:19], "%Y:%m:%d %H:%M:%S")
    except Exception:  # noqa: BLE001 — a photo that does not say is not refused for it
        return None


def parse_taken(value: Optional[str]) -> Optional[datetime]:
    """A camera clock the page read off a photo before shrinking it (the shrink
    drops EXIF) — «YYYY:MM:DD HH:MM:SS», as EXIF writes it."""
    try:
        return datetime.strptime(str(value or "").strip()[:19], "%Y:%m:%d %H:%M:%S")
    except ValueError:
        return None


def sender_shift(db: Session, e: Equipment, vid: Optional[str], shift: Optional[int],
                 starts: dict, now: datetime) -> Optional[int]:
    """Which of `e`'s slots a sending by `vid` answers — `shift` when the page
    names it and `vid` holds it; a tab from before names none: the one slot
    they hold, or of two the shift on the clock now. None = not theirs."""
    mine = [s for s in SHIFTS if vid and person_of(e, s)[0] == vid]
    if shift is not None:
        return shift if shift in mine else None
    if len(mine) < 2:
        return mine[0] if mine else None
    # of two, the shift whose day began last on the rounds' clock
    return max(mine, key=lambda s: day_start(shift_day(db, s, now, starts), s, starts))


def send(db: Session, e: Equipment, viewer_key: Optional[str], viewer_name: str,
         files: list[bytes], broken: bool = False, note: str = "",
         taken: Optional[list[Optional[str]]] = None, shift: Optional[int] = None) -> EquipmentCheck:
    """File one sending of slot (`e`, `shift`) for its shift-day. Raises
    :class:`Refused`; the caller then starts the worker (:func:`kick`) on the
    returned row. `broken` / `note` are a tab from before 2026-12-09 and are
    ignored. `taken` is the camera clock the page read off each photo before
    shrinking it — used where the bytes themselves no longer say (a deterrent,
    not a proof: the page is the one saying it)."""
    from app.services.leader_checklist import normalize_image
    now_tz = datetime.now(TZ)
    starts = shift_starts(db)
    shift = sender_shift(db, e, profile_vid(db, viewer_key), shift, starts, now_tz)
    if shift is None:
        raise Refused("not_yours", status=403)
    day = shift_day(db, shift, now_tz, starts)
    sent = (db.query(EquipmentCheck)
            .filter(EquipmentCheck.day == day, EquipmentCheck.equipment_id == e.id,
                    EquipmentCheck.shift == shift)
            .order_by(EquipmentCheck.id).all())
    if sent and sent[-1].status == "pending":
        raise Refused("pending", status=409)
    wins = windows(e, shift, day, starts)
    first = first_round(e, shift, day, starts, wins)
    if first is None:
        # not set up (2026-12-16): the machine's photos, the shift's person or
        # its windows are missing — or it was set up after today's last window
        raise Refused("not_ready", status=409)
    st = slot_state(sent, wins, day, now_tz, first=first)
    if st["owed"] is None:
        raise Refused("done", status=409)
    if st["status"] == "wait":
        raise Refused("not_open", status=409, at=st["opens"].astimezone(TZ).strftime("%H:%M"))
    now = st["owed"]
    if len(files) != PHOTOS:
        raise Refused("photos")
    shas: list[str] = []
    for i, raw in enumerate(files):
        if not raw or len(raw) > MAX_BYTES:
            raise Refused("too_big" if raw else "invalid_image", i)
        sha = hashlib.sha256(raw).hexdigest()
        if sha in shas:
            raise Refused("same_photo", i)
        shas.append(sha)
    before = {s for (s,) in (db.query(EquipmentCheckPhoto.sha)
                             .join(EquipmentCheck, EquipmentCheck.id == EquipmentCheckPhoto.check_id)
                             .filter(EquipmentCheck.equipment_id == e.id,
                                     EquipmentCheckPhoto.sha.in_(shas)))}
    now_local = now_tz.replace(tzinfo=None)
    said = list(taken or [])
    shots = []
    for i, raw in enumerate(files):
        if shas[i] in before:
            raise Refused("sent_before", i)
        when = taken_at(raw) or parse_taken(said[i] if i < len(said) else None)
        if when is not None and now_local - when > OLD_AFTER:
            raise Refused("old_photo", i)
        try:
            data = normalize_image(raw)
        except ValueError:
            raise Refused("invalid_image", i)
        shots.append((data, shas[i], when))
    c = EquipmentCheck(equipment_id=e.id, day=day, shift=shift, round_no=now, due_at=st["due"],
                       broken=False, note=None, status="pending",
                       author_key=viewer_key, author_name=(viewer_name or "")[:200])
    db.add(c)
    db.flush()
    for i, (data, sha, taken) in enumerate(shots):
        db.add(EquipmentCheckPhoto(check_id=c.id, slot=i, data=data, sha=sha, taken_at=taken))
    db.commit()
    db.refresh(c)
    return c


# ── the worker: the archive channel, then the AI ─────────────────────────────
_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="equipment-clean")


def kick(check_id: int) -> None:
    """Relay and judge one sending off the request."""
    _pool.submit(_safely, check_id)


def _safely(check_id: int) -> None:
    try:
        process(check_id)
    except Exception:  # noqa: BLE001 — the sweep tries again
        log.exception("equipment clean: sending %s failed", check_id)


def _relay(data: bytes, caption: str):
    """(file_id, thumb_id, message_id) of the photo on the archive channel, or
    None (no channel set, Telegram unreachable — the bytes then stay here)."""
    try:
        from app.database import SessionLocal
        from app.services.leader_tasks import channel_chat_id
        from app.telegram_bot import bot
        with SessionLocal() as s:
            chan = channel_chat_id(s)
        if not chan:
            return None
        sent = bot.send_photo(chan, data, caption=caption[:1000] or None)
        sizes = sorted(sent.photo, key=lambda p: (p.width or 0) * (p.height or 0))
        full = sizes[-1]
        thumb = next((p for p in sizes if max(p.width or 0, p.height or 0) >= 320), full)
        return full.file_id, thumb.file_id, sent.message_id
    except Exception:  # noqa: BLE001
        log.warning("equipment clean: archive relay failed", exc_info=True)
        return None


def _photo_bytes(p: EquipmentCheckPhoto) -> Optional[bytes]:
    if p.data:
        return p.data
    if p.file_id:
        from app.services.leader_ai import fetch_bot_image
        return fetch_bot_image(p.file_id)[0]
    return None


def process(check_id: int) -> None:
    """Relay a sending's photos still held here, then judge it if it waits for
    the AI. Leased (`claimed_at`), so two workers never judge one sending."""
    from app.database import SessionLocal
    from app.services import equipment_clean
    from app.services.gemini import GeminiQuotaError
    with SessionLocal() as db:
        now = datetime.now(timezone.utc)
        got = (db.query(EquipmentCheck)
               .filter(EquipmentCheck.id == check_id,
                       or_(EquipmentCheck.claimed_at.is_(None), EquipmentCheck.claimed_at < now - LEASE))
               .update({"claimed_at": now}, synchronize_session=False))
        db.commit()
        if not got:
            return
        try:
            c = db.get(EquipmentCheck, check_id)
            e = db.get(Equipment, c.equipment_id) if c is not None else None
            if c is None or e is None:
                return
            name, inv, day, who = title(e), e.inv_code or "", c.day, c.author_name or ""
            tag = f"{c.shift or 1}-smena · {c.round_no or 1}-raund"
            held = [(p.id, p.data) for p in (db.query(EquipmentCheckPhoto).filter_by(check_id=check_id)
                                            .order_by(EquipmentCheckPhoto.slot))
                    if p.data and not p.file_id]
            db.commit()   # hand the connection back for the network waits

            for n, (pid, data) in enumerate(held, start=1):
                caption = " · ".join(x for x in ("Uskuna tozaligi", inv, name, day.strftime("%d.%m.%Y"),
                                                 tag, who, f"{n}/{len(held)}") if x)
                relayed = _relay(data, caption)
                if relayed:
                    p = db.get(EquipmentCheckPhoto, pid)
                    p.file_id, p.thumb_id, p.tg_message_id = relayed
                    db.commit()

            # the machine's own setup photos, clean and not clean: a photo of
            # another machine is sent back, its dirt is read against its own
            from app.services import equipment_setup
            setup_id, dirty_id = e.setup_id, e.setup_dirty_id
            own = equipment_setup.machine_photos(db, setup_id) if setup_id else []
            own_dirty = equipment_setup.machine_photos(db, dirty_id) if dirty_id else []
            c = db.get(EquipmentCheck, check_id)
            if c.status == "pending" and not equipment_clean.available():
                # the AI is switched off on «AI kalitlari»: the page says it has
                # not answered yet, and the sweep reads the photos once it is back
                c.error = "ai_off"
                db.commit()
            elif c.status == "pending":
                images = [(raw, "image/jpeg") for raw in
                          (_photo_bytes(p) for p in db.query(EquipmentCheckPhoto).filter_by(check_id=check_id)
                           .order_by(EquipmentCheckPhoto.slot)) if raw]
                db.commit()
                try:
                    machine = equipment_setup.photo_bytes_of(own) if own else []
                    dirty = equipment_setup.photo_bytes_of(own_dirty) if own_dirty else []
                    v = equipment_clean.judge(images, name=name, inv_code=inv,
                                              **({"machine": machine} if machine else {}),
                                              **({"dirty": dirty} if dirty else {}))
                except GeminiQuotaError as exc:
                    c = db.get(EquipmentCheck, check_id)
                    c.error = f"quota: {exc}"[:200]
                except Exception as exc:  # noqa: BLE001 — counted; the sweep tries again
                    c = db.get(EquipmentCheck, check_id)
                    c.tries = (c.tries or 0) + 1
                    c.error = (str(exc) or exc.__class__.__name__)[:200]
                    if c.tries >= MAX_TRIES:
                        c.status = "unclear"
                        c.verdict = {"flags": ["ai_failed"], "findings": [], "reasons": {}}
                        c.judged_at = datetime.now(timezone.utc)
                else:
                    c = db.get(EquipmentCheck, check_id)
                    c.status = v.status if v.status in STATUSES else "unclear"
                    c.verdict = {**v.as_dict(), "setup_id": setup_id if machine else None,
                                 "setup_dirty_id": dirty_id if dirty else None}
                    c.error = None
                    c.judged_at = datetime.now(timezone.utc)
                db.commit()
                if c.status != "pending":
                    # judged on THIS pass: a later pass over the row (the sweep
                    # relaying a photo) never reaches this line, so it is told once
                    _tell(db, check_id)
                    c = db.get(EquipmentCheck, check_id)
            if c.status != "pending":
                # nothing more will read them here: the channel copy is the one kept
                (db.query(EquipmentCheckPhoto)
                 .filter(EquipmentCheckPhoto.check_id == check_id, EquipmentCheckPhoto.file_id.isnot(None))
                 .update({"data": None}, synchronize_session=False))
                db.commit()
        finally:
            db.rollback()
            db.query(EquipmentCheck).filter(EquipmentCheck.id == check_id).update(
                {"claimed_at": None}, synchronize_session=False)
            db.commit()


def _tell(db: Session, check_id: int) -> None:
    """The AI's answer to the person who sent the photos, in the bot's chat
    (`equipment_clean_chat.notify_verdict`). Never raises: a DM that fails must
    not cost the sending its verdict."""
    try:
        from app.services import equipment_clean_chat
        equipment_clean_chat.notify_verdict(db, db.get(EquipmentCheck, check_id))
    except Exception:  # noqa: BLE001
        db.rollback()
        log.exception("equipment clean: telling the verdict of sending %s", check_id)


def sweep() -> None:
    """Every 5 minutes: a sending still waiting for the AI or the channel (a
    restart mid-way, Telegram or the AI down) is tried again."""
    from app.database import SessionLocal
    with SessionLocal() as db:
        since = today() - timedelta(days=SWEEP_DAYS)
        waiting = {cid for (cid,) in db.query(EquipmentCheck.id)
                   .filter(EquipmentCheck.day >= since, EquipmentCheck.status == "pending")}
        waiting |= {cid for (cid,) in db.query(EquipmentCheckPhoto.check_id)
                    .join(EquipmentCheck, EquipmentCheck.id == EquipmentCheckPhoto.check_id)
                    .filter(EquipmentCheck.day >= since, EquipmentCheckPhoto.data.isnot(None),
                            EquipmentCheckPhoto.file_id.is_(None))}
    for cid in sorted(waiting):
        _safely(cid)
    # the setup photos waiting for the AI or the channel (2026-12-16)
    try:
        from app.services import equipment_setup
        equipment_setup.sweep()
    except Exception:  # noqa: BLE001
        log.exception("equipment clean: the setup sweep failed")


def register_jobs() -> None:
    """The retry sweep and the rounds pass. Mirrored in passenger_wsgi.py."""
    try:
        from app.scheduler import schedule_interval
        schedule_interval("equipment-clean-sweep", sweep, minutes=5)
        # the roll of rounds owed and their results, then the round reminders
        from app.services import equipment_clean_rounds
        schedule_interval("equipment-clean-rounds", equipment_clean_rounds.tick, minutes=1)
    except Exception:  # noqa: BLE001
        log.exception("equipment clean: could not register the sweep")


# ── a photo's bytes ──────────────────────────────────────────────────────────
def thumb_of(data: bytes) -> bytes:
    from PIL import Image
    img = Image.open(io.BytesIO(data))
    img.thumbnail((THUMB_SIDE, THUMB_SIDE))
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=80)
    return buf.getvalue()


def photo_bytes(file_id: Optional[str], thumb_id: Optional[str], data: Optional[bytes],
                thumb: bool) -> bytes:
    """A photo for the page: the archive's own copy, or the bytes held here.
    Plain values, so the caller can hand its connection back first."""
    from app.services.leader_ai import fetch_bot_image
    if thumb:
        if thumb_id:
            return fetch_bot_image(thumb_id)[0]
        raw = data if data else (fetch_bot_image(file_id)[0] if file_id else None)
        if raw is None:
            raise ValueError("no photo")
        return thumb_of(raw)
    if file_id:
        return fetch_bot_image(file_id)[0]
    if data:
        return data
    raise ValueError("no photo")
