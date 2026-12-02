"""Checklist task #4 (obxod) becomes an AUTOMATIC check — 3 December 2026.
TEMPORARY: the rollout only. The check itself is `leader_auto._check_tasker_kru`
and stays; its rules are in docs/tasker.md «Phase 2».

The operator's rules (2026-12-02): no screenshot from shift 1's day of 3 Dec and
shift 2's night of 3→4 Dec. The platform reads the department's КРУ cards from
Tasker at the END of the shift — 20:00 for shift 1, 08:00 for shift 2.

Each shift is switched in ITS OWN gap (the 7 Oct precedent): the bot and the
checklist refuse filing on an automatic task (`leader_auto.is_auto`), so a pass
during a shift would lock its leaders out of the screenshot they still owe for
the day before the floor. Shift 1 at 00:30 on 3 Dec, shift 2 at 16:30.

WHAT `apply(shift)` WRITES — the t11 shape: per non-archived per-task unit of
the shift that has a cell on the Tasker map, the check hour DATED from 3 Dec
(`set_deadline(from_day=…)`, so no past day's closing hour moves), the
leader-facing `description`, then `LeaderTaskDef.auto_check`, and LAST
`proof_kind` = "auto". A leader of such a unit with NO cell on the map keeps
the proof kind they have now, written on their own row — no department, nothing
for the check to read. A unit with no mapped cell (Almaty, Keles' cells off the
map) is not switched at all.

Delete this module with `startup.register_leader_auto_t4`, its two jobs and
the calls in BOTH entrypoints once both flags are set.
"""
from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from app.models import Cell, LeaderTaskDef, LeaderTaskLeaderSetting, Manager, RoleProfile
from app.services import leader_tasks, tasker

log = logging.getLogger(__name__)

TASK_ID = 4
CHECK = "tasker_kru"
FROM_DAY = "2026-12-03"
# Each brigade is checked at ITS OWN closing hour (the operator, 2026-12-02:
# «Take everyone's own time») — the hour the task closes at today, read off
# `leader_auto._unit_due` before anything is written. A night hour past 08:00
# (most night brigades close at 09:00) becomes 08:00: the night checklist
# closes at 09:00 and an auto task with no verdict by then scores 0
# (`not_checked`), so an hour is left for a Tasker hiccup to be retried.
HOURS = {1: "20:00", 2: "08:00"}       # only when a brigade's own hour cannot be read
NIGHT_CAP = "08:00"


def own_hour(db: Session, m: Manager, shift: int, td: LeaderTaskDef) -> str:
    """The brigade's own closing hour for task 4, capped on a night."""
    from app.services import leader_auto
    got = leader_auto._unit_due(db, m, {TASK_ID: td}, FROM_DAY).get(TASK_ID)
    hhmm = got[1] if got else HOURS[shift]
    if shift == 2 and NIGHT_CAP < hhmm < "12:00":
        hhmm = NIGHT_CAP
    return hhmm
BY = "Tasker avtomatik tekshiruvi (#4)"

# The job, never the pass mark (docs/checklist-auto-checks.md).
DESCRIPTION = (
    "Tasker'dagi KRU obxodlarini o'z vaqtida o'tkazing: har bir raunddagi "
    "har bir kartochka to'liq to'ldirilgan bo'lsin."
    "\n\nBu vazifani endi tizim o'zi Tasker'dan tekshiradi — skrinshot yuborish "
    "shart emas. Tekshiruv smena oxirida, vazifa ekranida yozilgan vaqtda "
    "o'tkaziladi; natija darhol yuboriladi.")


def units(db: Session, shift: int) -> list[Manager]:
    return (db.query(Manager)
            .filter(Manager.shift == shift, Manager.archived.is_(False))
            .order_by(Manager.id).all())


def apply(db: Session, shift: int) -> dict:
    """Switch task #4 to `tasker_kru` on one shift's units. Idempotent: every
    write sets a value, so a pass that dies half way is re-run whole."""
    out = {"shift": shift, "check": False, "units": 0, "skipped": [],
           "unmapped_units": [], "kept_proof": [], "leaders": []}
    td = db.query(LeaderTaskDef).filter(LeaderTaskDef.id == TASK_ID).first()
    if td is None:
        raise RuntimeError("task 4 does not exist")
    per_task = leader_tasks.per_task_units(db)
    mapped, codes = set(tasker.branch_of_cells(db)), tasker.cell_codes(db)
    plan: list[tuple[Manager, list[tuple[int, int | None]]]] = []
    for m in units(db, shift):
        cells = (db.query(Cell.id, Cell.leader_id)
                 .filter(Cell.manager_id == m.id, Cell.archived_at.is_(None)).all())
        if m.id not in per_task:
            out["skipped"].append(m.name)
        elif not any(cid in mapped for cid, _ in cells):
            out["unmapped_units"].append(m.name)
        else:
            plan.append((m, cells))

    # A leader with no cell on the map keeps the task as they file it today —
    # its proof kind, instruction and closing hour, read BEFORE the unit
    # changes and written on their own row (the hour dated like the unit's).
    from app.services import leader_close
    keep: dict[int, tuple[str, str, str]] = {}
    for m, cells in plan:
        for prof in (db.query(RoleProfile)
                     .filter(RoleProfile.role == "leader", RoleProfile.manager_id == m.id,
                             RoleProfile.ended_on.is_(None)).all()):
            own = [cid for cid, lid in cells if lid == prof.id]
            if not any(cid in mapped for cid in own):
                cfg = leader_tasks.effective_leader_config(db, prof, shift).get(TASK_ID) or {}
                keep[prof.id] = (cfg.get("proof_kind") or "screenshot",
                                 cfg.get("description") or "",
                                 leader_close.closing_time(cfg, shift)[0])
                out["kept_proof"].append(
                    f"{prof.name} · {', '.join(codes.get(c, str(c)) for c in own) or '—'}")
    for pid, (kind, text, hhmm) in keep.items():
        leader_tasks.set_proof_kind(db, task_id=TASK_ID, proof_kind=kind, leader_id=pid)
        if text:
            leader_tasks.set_description(db, task_id=TASK_ID, description=text, leader_id=pid)
        leader_tasks.set_deadline(db, task_id=TASK_ID, deadline=hhmm, leader_id=pid,
                                  from_day=FROM_DAY, by=BY)

    # ORDER (the 20 Sep lesson): the hour and the instruction first, the check
    # name next, the switch last.
    hours = {m.id: own_hour(db, m, shift, td) for m, _ in plan}
    out["hours"] = {m.name: hours[m.id] for m, _ in plan}
    for m, _ in plan:
        leader_tasks.set_deadline(db, task_id=TASK_ID, deadline=hours[m.id],
                                  manager_id=m.id, from_day=FROM_DAY, by=BY)
        leader_tasks.set_description(db, task_id=TASK_ID, description=DESCRIPTION,
                                     manager_id=m.id)
    if (td.auto_check or "") != CHECK:
        td.auto_check = CHECK
        db.commit()
        out["check"] = True
    for m, _ in plan:
        leader_tasks.set_proof_kind(db, task_id=TASK_ID, proof_kind="auto", manager_id=m.id)
        out["units"] += 1

    # A leader row shadows the unit row under it (unless it is one kept above).
    unit_ids = [m.id for m, _ in plan]
    for r, prof in (db.query(LeaderTaskLeaderSetting, RoleProfile)
                    .join(RoleProfile, RoleProfile.id == LeaderTaskLeaderSetting.leader_id)
                    .filter(LeaderTaskLeaderSetting.task_id == TASK_ID,
                            RoleProfile.manager_id.in_(unit_ids)).all()):
        if prof.id in keep:
            continue
        touched = []
        if (r.description or "").strip() and r.description != DESCRIPTION:
            leader_tasks.set_description(db, task_id=TASK_ID, description=DESCRIPTION,
                                         leader_id=prof.id)
            touched.append("description")
        if (r.proof_kind or "") not in ("", "auto"):
            leader_tasks.set_proof_kind(db, task_id=TASK_ID, proof_kind="auto",
                                        leader_id=prof.id)
            touched.append("proof_kind")
        if touched:
            out["leaders"].append(f"{prof.name} · {', '.join(touched)}")
    return out
