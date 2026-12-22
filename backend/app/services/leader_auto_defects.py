"""Uchtepa's 14th checklist task — «Nuqsonlar» filled every shift — from
23 December 2026. TEMPORARY: the rollout only. The check itself is
`leader_auto._check_defects` and stays; its rules are in docs/defects.md
«The leaders' checklist task».

The operator (2026-12-22): the Uchtepa plant's leaders alone, both shifts from
the 23rd, checked at the end of the shift like task 4 — each brigade at its own
task-4 hour — worth 5 points taken out of «SOP standarti» (task 3).

Both shifts are written in ONE pass, whenever it runs before the 23rd starts:
the task is `active_from` the 23rd and the taken points are DATED from it
(`leader_rule_eras.date_weight`), so the night of 22→23 December that may be
running keeps its thirteen tasks and its ten points.

Delete this module with `startup.register_leader_auto_defects` and its calls in
BOTH entrypoints once the flag is set.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import (Factory, LeaderTaskDef, LeaderTaskLeaderSetting,
                        LeaderTaskSetting, Manager, RoleProfile)
from app.services import leader_rule_eras, leader_tasks

CHECK = "defects"
FROM_DAY = "2026-12-23"
PLANT = "uchtepa"
SOP_ID, OBXOD_ID, POINTS = 3, 4, 5
NO = 14                       # what leaders see (`leader_tasks.TASK_NO`)
HOURS = {1: "20:00", 2: "08:00"}     # only when a brigade's own hour cannot be read
NIGHT_CAP = "08:00"
BY = "«Nuqsonlar» vazifasi (№14)"

NAMES = {
    "uz": "Nuqsonlarni kiritish",
    "uz_cyrl": "Нуқсонларни киритиш",
    "ru": "Внесение дефектов",
    "en": "Entering defects",
}
# The job, for the leader; the check reads no text.
DESCRIPTION = (
    "«Nuqsonlar» sahifasida ishlagan har bir yacheykangizning har bir SKUsi "
    "bo'yicha bugungi nuqsonlar sonini yozing. Nuqson bo'lmasa — 0 yozing: "
    "bo'sh qator javob hisoblanmaydi. Har bir SKUda kamida bitta qatorda raqam "
    "bo'lishi kerak."
    "\n\nBu vazifani tizim smena oxirida o'zi tekshiradi — skrinshot yuborish "
    "shart emas. Tekshiruv vazifa ekranida yozilgan vaqtda o'tkaziladi.")


def live(db: Session) -> bool:
    """Is there a checklist to add to — False on an empty or a test database."""
    return db.query(LeaderTaskDef.id).filter(LeaderTaskDef.id == OBXOD_ID,
                                             LeaderTaskDef.auto_check == "tasker_kru").first() is not None


def units(db: Session) -> list[Manager]:
    """The Uchtepa plant's live units, by the plant's code or any of its names."""
    ids = [f.id for f in db.query(Factory).filter(
               Factory.archived.is_(False), Factory.is_test.isnot(True)).all()
           if any((n or "").strip().casefold() == PLANT
                  for n in (f.code, f.name_uz, f.name_uz_cyrl, f.name_ru, f.name_en))]
    if len(ids) != 1:
        raise RuntimeError(f"the Uchtepa plant was not found once (found {len(ids)})")
    return (db.query(Manager)
            .filter(Manager.factory_id == ids[0], Manager.archived.is_(False),
                    Manager.shift.in_((1, 2)))
            .order_by(Manager.shift, Manager.name, Manager.id).all())


def own_hour(db: Session, m: Manager, obxod: LeaderTaskDef) -> str:
    """The hour the brigade's task 4 is checked at, a night's never past 08:00."""
    from app.services import leader_auto
    got = leader_auto._unit_due(db, m, {OBXOD_ID: obxod}, FROM_DAY).get(OBXOD_ID)
    hhmm = got[1] if got else HOURS[m.shift]
    return NIGHT_CAP if m.shift == 2 and NIGHT_CAP < hhmm < "12:00" else hhmm


def apply(db: Session) -> dict:
    """Idempotent: a pass that died half way is re-run whole."""
    defs = {d.id: d for d in db.query(LeaderTaskDef).all()}
    sop, obxod = defs.get(SOP_ID), defs.get(OBXOD_ID)
    if sop is None or obxod is None:
        raise RuntimeError("task 3 or task 4 does not exist")
    per_task = set(leader_tasks.per_task_units(db))
    mine, skipped = [], []
    for m in units(db):
        (mine if m.id in per_task else skipped).append(m)
    if not mine:
        raise RuntimeError("no Uchtepa unit closes its tasks one by one")
    ids = [m.id for m in mine]
    out = {"units": {}, "skipped": [m.name for m in skipped], "leaders": [], "sop": []}

    td = next((d for d in defs.values()
               if d.auto_check == CHECK or d.name_uz == NAMES["uz"]), None)
    if td is None:
        td = leader_tasks.create_task(
            db, names=NAMES, description=DESCRIPTION, default_weight=POINTS,
            default_min_media=1, active_from=FROM_DAY, manager_ids=ids)
    out["task_id"] = td.id
    for mid in ids:             # a unit the first pass did not reach
        if not db.query(LeaderTaskSetting).filter_by(manager_id=mid, task_id=td.id).first():
            db.add(LeaderTaskSetting(manager_id=mid, task_id=td.id, enabled=True,
                                     min_media=1, weight=POINTS))
    db.commit()

    # The hour first, the check's name next, the switch last (task 4's order).
    for m in mine:
        hhmm = own_hour(db, m, obxod)
        leader_tasks.set_deadline(db, task_id=td.id, deadline=hhmm, manager_id=m.id)
        out["units"][m.id] = (m.name, m.shift, hhmm)
    # A leader whose own shift ends earlier is checked at that hour, as on task 4.
    for r, prof in (db.query(LeaderTaskLeaderSetting, RoleProfile)
                    .join(RoleProfile, RoleProfile.id == LeaderTaskLeaderSetting.leader_id)
                    .filter(LeaderTaskLeaderSetting.task_id == OBXOD_ID,
                            LeaderTaskLeaderSetting.win_to.isnot(None),
                            RoleProfile.manager_id.in_(ids),
                            RoleProfile.ended_on.is_(None)).all()):
        leader_tasks.set_window(db, task_id=td.id, win_from=r.win_from, win_to=r.win_to,
                                leader_id=prof.id, rejudge=False)
        out["leaders"].append(f"{prof.name} · {r.win_to}")

    # Five of «SOP standarti»'s points, from the 23rd.
    for m in mine:
        row = db.query(LeaderTaskSetting).filter_by(manager_id=m.id, task_id=SOP_ID).first()
        if row is None:
            row = LeaderTaskSetting(manager_id=m.id, task_id=SOP_ID,
                                    enabled=leader_tasks.def_enabled(sop),
                                    min_media=leader_tasks.def_min_media(sop),
                                    weight=sop.default_weight)
            db.add(row)
            db.flush()
        _take(db, row, out, m.name, manager_id=m.id)
    for r, prof in (db.query(LeaderTaskLeaderSetting, RoleProfile)
                    .join(RoleProfile, RoleProfile.id == LeaderTaskLeaderSetting.leader_id)
                    .filter(LeaderTaskLeaderSetting.task_id == SOP_ID,
                            LeaderTaskLeaderSetting.weight.isnot(None),
                            RoleProfile.manager_id.in_(ids)).all()):
        _take(db, r, out, prof.name, leader_id=prof.id)
    db.commit()

    if td.auto_check != CHECK:
        td.auto_check = CHECK
        db.commit()
    for m in mine:
        leader_tasks.set_proof_kind(db, task_id=td.id, proof_kind="auto", manager_id=m.id)
    return out


def _take(db: Session, row, out: dict, name: str, **scope) -> None:
    """`POINTS` off one level's own SOP weight, dated — once, whatever re-runs."""
    from app.models import LeaderTaskRuleChange
    level = "leader" if "leader_id" in scope else "unit"
    if db.query(LeaderTaskRuleChange.id).filter_by(
            task_id=SOP_ID, level=level, scope_id=next(iter(scope.values())),
            field="weight", from_day=FROM_DAY).first():
        return
    was = int(row.weight or 0)
    if leader_rule_eras.date_weight(db, row, max(0, was - POINTS), task_id=SOP_ID,
                                    from_day=FROM_DAY, before=was, by=BY, **scope):
        out["sop"].append((name, was, int(row.weight)))
