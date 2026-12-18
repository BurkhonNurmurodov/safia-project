"""The test world's rows for «Zagruzka fayli», «Zagruzka», «Kunlik», «Odam soni», «Ish grafigi», «Xodimlar»: typed plan/fact, people, closed days, attendance, placements.

Called by `services/test_world_seed.reset` with the core world
(`test_world_seed.World`), in mode ``test``.

The 24 workers exist only in a Verifix read built here (the directory and one
day read per shift-day, the live job's shapes), stored in `live_verifix_reads`
under the TEST keys only — «test:dir», «test:day:YYYY-MM-DD»
(`verifix_live.stored_key`, mode ``test``): the plain keys are the real plant's
and are never written, and the reset deletes only the «test:» rows
(`clear_reads`). The test-world process serves these rows as stored and never
reads Verifix (`verifix_live._test_world_served`). Each past day is
CLOSED by the platform's own close (`LiveDayClose` + `live_projection.close`,
fed that in-memory read), which writes the unit-keyed rows every page reads
afterwards — `day_approvals`, `attendance`, `live_projections` (with «Ish
grafigi»'s roster). The placements («Ish grafigi»'s list) are written as
`kelish_placements` rows of the TW- workers directly: `kelish.track_placements`
reads the WHOLE directory and would close every real placement missing from a
four-cell one. The typed «Odam soni» is who came; ПЛАН and ФАКТ follow it.

TODAY stays OPEN: its row holds the whole SCRIPTED day (`script`) and the
live engine cuts it at the clock when it is read (`verifix_live._as_of`), so
the day is mid-shift whatever hour the build ran — people arrive, a few late,
one off sick, and leave from 17:00. Plan, «Odam soni» and part of the fact are
typed.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from app.models import (DayApproval, KelishMark, KelishPlacement, LiveDayClose, LiveProjection,
                        LiveVerifixRead, PPLineDaily, PPWorkCenterDaily)
from app.services import kelish, live_projection, live_staff, pp_calc, verifix, verifix_live

SCHEDULE = "08-00 до 17-00"          # shift 1's default window (`cell_hours_shift_1`)
BEGIN, END = time(8, 0), time(17, 0)
SHIFT_MIN = 480
PLANT_DIV = "TW-DIV-0"               # the in-memory read's plant division; a cell's is TW-DIV-1…


def _tz(dt: datetime) -> datetime:
    return dt.replace(tzinfo=verifix_live.TZ)


def _vfx(dt: datetime) -> str:
    return dt.strftime("%d.%m.%Y %H:%M:%S")


def _directory(world) -> dict:
    jobs = {str(i + 1): j for i, j in enumerate(sorted({w.job for w in world.workers}))}
    divs = {PLANT_DIV: {"code": None, "raw": "", "name": world.plant.name_ru, "parent": None}}
    emps = {}
    for i, t in enumerate(world.teams):
        did = f"TW-DIV-{i + 1}"
        divs[did] = {"code": verifix._code_key(t.code), "raw": t.code,
                     "name": f"{t.code} {t.workshop}", "parent": PLANT_DIV}
        for w in t.workers:
            emps[w.eid] = {"name": w.name, "unit": did, "div": did, "job": w.job}
    return {"divs": divs, "jobs": jobs, "emps": emps}


def _attendance_plan(world) -> tuple[dict, set]:
    """{day: {eid: (in, out) | None}} — who came when. Mostly full days, a
    weak one about every week, one worker off sick for the last nine days (the
    «Ish grafigi» list then says how long they have not come)."""
    rnd = world.rnd
    weak = set(rnd.sample(range(1, len(world.days) - 2), max(2, len(world.days) // 7)))
    sick = world.teams[2].workers[3].eid
    out: dict = {}
    for n, day in enumerate(world.days + [world.today]):
        miss = 0.09 if n in weak else 0.035
        got = {}
        for w in world.workers:
            if (w.eid == sick and n >= len(world.days) - 8) or rnd.random() < miss:
                got[w.eid] = None
                continue
            r = rnd.random()
            # Σ early arrival stays under the загрузка's 110-minute flag.
            off = (rnd.randint(10, 25) if r < 0.03 else rnd.randint(0, 4) if r < 0.25
                   else -rnd.choice((0, 1, 1, 2, 2, 3, 3, 4, 5, 6, 8)))
            t_in = datetime.combine(day, BEGIN) + timedelta(minutes=off, seconds=rnd.randint(0, 59))
            stay = (rnd.randint(-90, -20) if rnd.random() < 0.02 else rnd.randint(0, 25))
            t_out = datetime.combine(day, END) + timedelta(minutes=stay, seconds=rnd.randint(0, 59))
            got[w.eid] = (t_in, t_out)
        out[day] = got
    # Today has something to show: two of those who came are late.
    today = out[world.today]
    for eid in rnd.sample(sorted(e for e, span in today.items() if span), 2):
        t_in, t_out = today[eid]
        today[eid] = (datetime.combine(world.today, BEGIN)
                      + timedelta(minutes=rnd.randint(12, 40), seconds=rnd.randint(0, 59)), t_out)
    return out, weak


def _day_read(world, day: date, got: dict, at: datetime, now: datetime) -> dict:
    """One `day:` row of `live_verifix_reads`, the job's own shape. Today's
    check-outs still ahead of `now` are not in it yet."""
    dmy = day.strftime("%d.%m.%Y")
    begin, end = datetime.combine(day, BEGIN), datetime.combine(day, END)
    at_iso = at.isoformat(timespec="seconds")
    emps = {}
    for t in world.teams:
        for w in t.workers:
            span = got.get(w.eid)
            t_in, t_out = span if span else (None, None)
            if t_out is not None and t_out > now:
                t_out = None
            facts, marks = [], []
            if t_in is not None:
                marks.append([t_in.isoformat(timespec="seconds"), "I"])
            if t_in is not None and t_out is not None:
                marks.append([t_out.isoformat(timespec="seconds"), "O"])
                on = (min(t_out, end) - max(t_in, begin)).total_seconds() / 60
                free = (max(0, (begin - t_in).total_seconds()) + max(0, (t_out - end).total_seconds())) / 60
                facts = [{"time_kind_id": 23, "fact_value": round(on, 2)}]
                if free >= 1:
                    facts.append({"time_kind_id": 27, "fact_value": round(free, 2)})
            elif t_in is None and day < world.today:
                facts = [{"time_kind_id": 26, "fact_value": 540}]
            rec = {"date": dmy, "input_time": _vfx(t_in) if t_in else None,
                   "output_time": _vfx(t_out) if t_out else None,
                   "begin_time": _vfx(begin), "end_time": _vfx(end),
                   "day_kind": "W", "plan_time": "540", "facts": facts}
            emps[w.eid] = {"at": at_iso, "ts": {"name": w.name, "job": w.job, "schedule": SCHEDULE,
                                                "days": [rec]},
                           "m": marks, "c": verifix._code_key(t.code)}
    return {"v": 2, "emps": emps, "units": {str(world.unit.id): at_iso}}


def clear_reads(db: Session) -> int:
    """Delete the test world's stored reads — the «test:» keys of
    `live_verifix_reads` and nothing else."""
    return (db.query(LiveVerifixRead)
            .filter(LiveVerifixRead.key.like(verifix_live.TEST_KEY_PREFIX + "%"))
            .delete(synchronize_session=False))


def _store_reads(db: Session, world, directory: dict, rows: dict, at: dict) -> int:
    """The directory and every day's read under the test keys (mode ``test``)."""
    from datetime import timezone
    if verifix_live.stored_key("dir") == "dir":
        raise RuntimeError("the test world's reads are stored in mode test only")
    clear_reads(db)
    db.flush()
    stamp = datetime.now(timezone.utc)
    row = verifix_live._locked_row(db, "dir")
    row.data, row.read_at, row.ms = directory, stamp, 0
    for day, data in rows.items():
        row = verifix_live._locked_row(db, verifix_live._day_key(day))
        row.data, row.read_at, row.ms = data, _tz(at[day]), 0
    db.flush()
    return len(rows) + 1


def _close(db: Session, world, day: date, directory: dict, store: dict) -> int:
    """The brigadir's evening close, by the platform's own close."""
    mid = world.unit.id
    rnd = world.rnd
    at = _tz(datetime.combine(day, END) + timedelta(minutes=rnd.randint(45, 110)))
    db.add(LiveDayClose(manager_id=mid, day=day, closed_by_name=world.unit.name, closed_at=at))
    ctx = live_staff.load(db, day, directory, store, now=datetime.combine(day + timedelta(days=1), time(7, 30)))
    rows = live_projection.close(db, mid, ctx, None, world.unit.name)
    db.flush()
    db.query(DayApproval).filter(DayApproval.manager_id == mid, DayApproval.date == day).update(
        {DayApproval.approved_at: at}, synchronize_session=False)
    db.query(LiveProjection).filter(LiveProjection.manager_id == mid, LiveProjection.day == day).update(
        {LiveProjection.copied_at: at}, synchronize_session=False)
    return rows


def _quantities(db: Session, world, day: date, came: dict, weak: bool, today: bool) -> tuple:
    """ПЛАН and ФАКТ typed per catalog line, and «Odam soni» typed per team
    (who came). A day's plan fills ~89–96 % of its people's 480 minutes —
    /zagruzka then reads ~87–105 % after the attendance correction and the
    ojidaniya `test_world_seed_records` writes (tuned with it), mostly
    green; a weak day ~66 %."""
    rnd = world.rnd
    mid = world.unit.id
    keys = pp_calc.line_keys([p for t in world.teams for p in t.products])
    plan_min = fact_min = 0.0
    base = rnd.uniform(0.80, 0.86) if weak else rnd.uniform(0.89, 0.96)
    rate = rnd.uniform(0.86, 0.92) if weak else rnd.uniform(0.95, 1.03)
    for t in world.teams:
        n = sum(1 for w in t.workers if came.get(w.eid))
        db.add(PPWorkCenterDaily(manager_id=mid, date=day, work_center=t.wc, people=n))
        load = base * rnd.uniform(0.96, 1.04)
        done = rnd.uniform(0.86, 0.92) if weak else rate * rnd.uniform(0.98, 1.02)
        wts = [rnd.uniform(0.6, 1.4) for _ in t.products]
        for k, (p, wt) in enumerate(zip(t.products, wts)):
            sec = float(p.labor_time)
            qty = load * SHIFT_MIN * n * wt / sum(wts) * 60 / sec
            plan = max(5, int(round(qty / 5)) * 5)
            if today:
                fact = int(plan * rnd.uniform(0.45, 0.65)) if k < 3 else None
            else:
                fact = int(round(plan * done * rnd.uniform(0.95, 1.05)))
            db.add(PPLineDaily(manager_id=mid, date=day, work_center=t.wc,
                               qty_key=pp_calc.daily_key(p.sap_code, p.name), line_key=keys[p.id],
                               plan_override=plan, actual_override=fact))
            plan_min += plan * sec / 60
            fact_min += (fact or 0) * sec / 60
    return plan_min, fact_min


def _marks(db: Session, world, plan: dict) -> int:
    """«Ish grafigi»: each leader marked their cell's list the evening before —
    every past day and today; tomorrow is left for the video."""
    rnd = world.rnd
    n = 0
    for day, got in plan.items():
        for t in world.teams:
            for w in t.workers:
                came = got.get(w.eid) is not None
                if rnd.random() < (0.06 if came else 0.3):
                    continue                      # left unmarked
                set_at = _tz(datetime.combine(day - timedelta(days=1), time(17, 20))
                             + timedelta(minutes=rnd.randint(0, 150)))
                db.add(KelishMark(cell_id=t.cell.id, day=day, worker_key=kelish.worker_key(w.name),
                                  worker_name=kelish.clean_name(w.name),
                                  status="yes" if came else "no",
                                  set_by_key=f"leader:{t.leader.id}", set_by_name=t.leader.name,
                                  set_at=set_at))
                n += 1
    return n


def _placements(db: Session, world, now: datetime) -> int:
    """«Ish grafigi»'s list: one open stint per worker on their cell, from the
    day before the first seeded day (a stint is listed from the day after
    `since`)."""
    since = world.days[0] - timedelta(days=1)
    opened = _tz(datetime.combine(since, time(7, 0)))
    for w in world.workers:
        db.add(KelishPlacement(employee_id=w.eid, code=kelish.norm_code(w.cell),
                               name=kelish.clean_name(w.name), job=w.job, since=since,
                               opened_at=opened))
    return len(world.workers)


def seed(db: Session, world) -> dict:
    now = verifix_live.now_local()
    directory = _directory(world)
    plan, weak = _attendance_plan(world)
    stores, reads, ats = {}, {}, {}
    far = datetime.combine(world.today + timedelta(days=2), time(0))
    for day in world.days + [world.today]:
        at = now if day == world.today else datetime.combine(day + timedelta(days=1), time(7, 30))
        # Today is stored WHOLE (`script`): the engine cuts it at the clock.
        reads[day] = _day_read(world, day, plan[day], at, far if day == world.today else now)
        if day == world.today:
            reads[day]["script"] = True
        ats[day] = at
        stores[day] = reads[day]["emps"]
    stored = _store_reads(db, world, directory, reads, ats)

    rows = sum(_close(db, world, day, directory, stores[day]) for day in world.days)
    plan_min = fact_min = 0.0
    for n, day in enumerate(world.days + [world.today]):
        came = {eid: span is not None for eid, span in plan[day].items()}
        p, f = _quantities(db, world, day, came, n in weak, day == world.today)
        plan_min, fact_min = plan_min + p, fact_min + f
    db.flush()
    placed = _placements(db, world, now)
    marks = _marks(db, world, plan)
    db.flush()
    return {"closed_days": len(world.days), "attendance_rows": rows, "stored_reads": stored, "kelish_placements": placed,
            "kelish_marks": marks, "plan_min": round(plan_min), "fact_min": round(fact_min),
            "weak_days": sorted(world.days[i].isoformat() for i in weak)}
