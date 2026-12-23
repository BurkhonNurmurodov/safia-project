"""The test world's rows for «Liderlar» and «Imtihon»: checklist days, verdicts, objections, late proofs, exam attempts.

Called by `services/test_world_seed.reset` with the core world
(`test_world_seed.World`), in mode ``test``.

* The unit carries the 13 task settings every real shift-1 unit carries
  (`SETTINGS`); its camera tasks are what put its bot days on the register
  (`leader_bot.camera_units` → `merges`).
* Per-task submission (`leader_unit_settings`), as on every real unit: each
  task closes on its own clock and the day closes with its last task. Every
  past day is CLOSED; today is cut at the build moment (`TODAY`).
* The story the pages must tell is PINNED (`MISSED_DAYS`, `PINNED`, `TODAY`,
  the appeals below) and `world.rnd` only fills the rest, because the page
  seed before this one draws from the same stream.
* A flagged-but-done task counts as done in the stored `completion`: the
  register's read-time overlay takes its weight off (routers/leaders.py
  `_apply_overlays`).
* No media rows anywhere — there are no photo bytes to serve.
"""
from __future__ import annotations

from datetime import datetime, time, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import (ExamAttempt, LeaderAiDispute, LeaderAiReview, LeaderAutoCheck,
                        LeaderLateProof, LeaderTaskDay, LeaderTaskEntry, LeaderTaskSetting,
                        LeaderUnitSetting)
from app.services import leader_appeal_chat as chat
from app.services import leader_tasks
from app.services.leader_ai import bot_ref
from app.services.leader_bot import day_uid

TZ = timezone(timedelta(hours=5))
MODEL = "gemini-flash-latest"

# The real shift-1 units' 13 rows (30 Nov 2026): weights = the global defaults,
# camera on 2 3 5 6 7 12, automatic checks on 1 8 9 11, screenshots on 4 10 13.
SETTINGS = {
    1: dict(weight=10, proof_kind="auto", win_from="07:00", win_to="09:00", deadline="10:00"),
    2: dict(weight=5, proof_kind="camera", win_from="08:00", win_to="08:30"),
    3: dict(weight=10, min_media=3, proof_kind="camera"),
    4: dict(weight=15, win_from="07:00", win_to="20:00",
            date_check=True, time_check=True, day_check=True),
    5: dict(weight=5, proof_kind="camera", win_from="08:00", win_to="09:00"),
    6: dict(weight=5, proof_kind="camera"),
    7: dict(weight=5, proof_kind="camera"),
    8: dict(weight=5, proof_kind="auto", deadline="17:00", time_check=False),
    9: dict(weight=10, proof_kind="auto", win_from="12:00", win_to="14:00", deadline="14:00"),
    10: dict(weight=10),
    11: dict(weight=10, proof_kind="auto", deadline="20:00",
             date_check=True, time_check=False, day_check=True, date_plus=1),
    12: dict(weight=5, proof_kind="camera"),
    13: dict(weight=5, date_check=True, time_check=True, day_check=False),
}
AUTO_CHECK = {1: "plan_staffing", 8: "concerns", 9: "plan_pct", 11: "staff_list"}
# #11 never fails here: its report dialog re-reads the «Ish grafigi» marks
# `test_world_seed_load` wrote, and «not filled» over a filled list would contradict.
AUTO_FAIL = {1: ("no_plan", "no_staffing"), 8: ("no_concern",), 9: ("under_target",)}
OWN_REASON = {6: "Bugun ichki logistika mashinasi kelmadi",
              7: "Stend ta'mirda, yangisini kutyapmiz",
              10: "SAP ochilmadi, rejani yopib bo'lmadi",
              13: "Smena oxirida tok o'chdi, hisobot yozilmadi"}

OK_TEXT = (
    {"uz": "Rasmlar vazifaga mos, talab to'liq bajarilgan.",
     "uz_cyrl": "Расмлар вазифага мос, талаб тўлиқ бажарилган.",
     "ru": "Фото соответствуют задаче, требование выполнено полностью.",
     "en": "The photos match the task; the requirement is fully met."},
    {"uz": "Ish joyi toza, kerakli hujjat aniq ko'rinadi, vazifa bajarilgan.",
     "uz_cyrl": "Иш жойи тоза, керакли ҳужжат аниқ кўринади, вазифа бажарилган.",
     "ru": "Рабочее место чистое, нужный документ хорошо виден, задача выполнена.",
     "en": "The workplace is clean and the required document is clearly visible; done."},
)
FLAG_TEXT = {
    3: {"uz": "2-rasmda ishchining yengi shimarilgan, bilagi ochiq qolgan.",
        "uz_cyrl": "2-расмда ишчининг енги шимарилган, билаги очиқ қолган.",
        "ru": "На 2-м фото у работника закатан рукав, предплечье открыто.",
        "en": "In photo 2 a worker's sleeve is rolled up and the forearm is bare."},
    4: {"uz": "Skrinshotda obxod jurnalida faqat 2 ta yozuv bor, kuniga 3 marta talab qilinadi.",
        "uz_cyrl": "Скриншотда обход журналида фақат 2 та ёзув бор, кунига 3 марта талаб қилинади.",
        "ru": "На скриншоте в журнале обхода только 2 записи, требуется 3 в день.",
        "en": "The screenshot shows only 2 rounds in the log; 3 a day are required."},
    7: {"uz": "Nazorat stendi rasmida bugungi sana ustuni to'ldirilmagan.",
        "uz_cyrl": "Назорат стенди расмида бугунги сана устуни тўлдирилмаган.",
        "ru": "На фото контрольного стенда столбец за сегодня не заполнен.",
        "en": "On the control board photo today's column is not filled in."},
    12: {"uz": "Rasmda zam liderning tekshiruv varag'i ko'rinmaydi, faqat ish joyi tushirilgan.",
         "uz_cyrl": "Расмда зам лидернинг текширув варағи кўринмайди, фақат иш жойи туширилган.",
         "ru": "На фото не виден лист проверки зам. лидера, снято только рабочее место.",
         "en": "The deputy leader's check sheet is not visible; only the workplace is shown."},
}
FLAG_GENERIC = {"uz": "Rasmda vazifa bajarilganini tasdiqlovchi belgi aniq ko'rinmaydi.",
                "uz_cyrl": "Расмда вазифа бажарилганини тасдиқловчи белги аниқ кўринмайди.",
                "ru": "На фото не видно подтверждения того, что задача выполнена.",
                "en": "The photo does not clearly show that the task was done."}

# Which leader (team index) is which: 0 and 2 steady, 1 average, 3 the weak one.
FAILS_PER_DAY = {0: (0, 1), 1: (0, 2), 2: (0, 2), 3: (2, 4)}
# Days a leader filed nothing at all (no row): offsets into every fortnight
# counted back from yesterday — offset o is day (o − 14) from the end, again 14
# days before that, and so on — so the last two weeks tell the same story
# however long the world is (`_missed`).
MISSED_DAYS = {1: (4,), 2: (9,), 3: (2, 7)}


def _missed(world, ti: int, k: int) -> bool:
    return (k - len(world.days)) % 14 in MISSED_DAYS.get(ti, ())
# (team, day offset from the end, task) → how that task ended. The appeals
# below hang off these, so they never depend on the random stream.
PINNED = {
    (0, -1, 3): "flagged",       # objection waiting on the brigadir (AI)
    (2, -2, 1): "auto_fail:no_staffing",    # objection waiting on the brigadir (auto)
    (3, -3, 12): "flagged",      # objection the brigadir already refused
    (1, -1, 5): "missed",        # late proof waiting on the brigadir
    (3, -6, 4): "flagged",
    (1, -8, 7): "flagged",
    (0, -5, 10): "own",
}
# TODAY's story per leader (the tasks that do not pass; the rest pass). It is
# cut at the BUILD moment: the seed runs no job, so a task is
# closed only if its close time has already passed — the rest stay open.
# The test leader (team 0) always misses camera task 2 (08:30), so a rebuild at
# any hour leaves one overdue, unsubmitted task for the late-proof video.
TODAY = {0: {2: "missed"}, 1: {12: "flagged"}, 2: {}, 3: {1: "auto_fail:no_staffing", 2: "missed"}}


_ON: tuple = tuple(SETTINGS)      # the tasks this build seeds (`seed` narrows it to the catalogue)


def _at(day, hhmm: str, minutes: int = 0) -> datetime:
    h, m = (int(x) for x in hhmm.split(":"))
    return datetime.combine(day, time(h, m), TZ) + timedelta(minutes=minutes)


def _missed_hour(tid: int) -> str:
    s = SETTINGS[tid]
    return s.get("deadline") or (s.get("win_to") if tid in (2, 5) else None) or "20:00"


def _facts(rnd, tid: int, code: str, team, day) -> dict:
    """What the automatic check «read» — the shapes `leader_auto` stores."""
    c, d = team.code, day.strftime("%d.%m")
    if tid == 1:
        lines = 0 if code == "no_plan" else len(team.products)
        return {"cells": 1, "lines": lines, "with_plan": lines,
                "filled": [c] if code == "ok" else [], "untyped": [] if code == "ok" else [c]}
    if tid == 8:
        return {"from": f"{d} 00:00", "to": f"{d} 17:00", "cells": 1,
                "found": rnd.randint(1, 3) if code == "ok" else 0}
    if tid == 9:
        if code == "no_plan":
            return {"target": 30.0, "plan_min": 0}
        plan = round(rnd.uniform(3000, 6000), 1)
        pct = round(rnd.uniform(38, 58) if code == "ok" else rnd.uniform(18, 28), 1)
        fact = round(plan * pct / 100, 1)
        return {"pct": pct, "best": c, "target": 30.0, "best_pct": pct, "fact_min": fact,
                "plan_min": plan, "by_cell": [{"pct": pct, "cell": c, "fact_min": fact,
                                               "plan_min": plan}]}
    ok = code == "ok"
    nxt = (day + timedelta(days=1)).isoformat()
    lst = {"ok": ok, "cell": c, "kind": None, "cell_id": team.cell.id,
           "today": [6, 6] if ok else [0, 6], "tomorrow": [0, 6]}
    if ok:
        lst.update(filled_at=_at(day, "17:00", rnd.randint(0, 150)).isoformat(),
                   filled_kind="today")
    return {"days": [day.isoformat(), nxt], "empty": [], "lists": [lst],
            "checked": f"{day.isoformat()}T20:00+05:00", "no_plan": []}


def _submitted(rnd, tid: int, day, until: datetime):
    """When a done photo task was closed (inside its window, before `until`),
    and its photos' clocks just before that."""
    s = SETTINGS[tid]
    lo = _at(day, s.get("win_from") or "08:00")
    hi = min(_at(day, s.get("win_to") or "19:40"), until) - timedelta(minutes=2)
    span = int((hi - lo).total_seconds())
    sub = lo + timedelta(seconds=rnd.randint(span // 3, span))
    gap = int((sub - lo).total_seconds())
    shots = sorted(sub - timedelta(seconds=rnd.randint(30, min(gap, 1800)))
                   for _ in range(s.get("min_media", 1)))
    return sub, shots


def _review(db, rnd, e, day, team, unit_id: int, status: str, sub, shots) -> LeaderAiReview:
    s = SETTINGS[e.task_id]
    cam = s.get("proof_kind") == "camera"
    raw = [f"Safia · {t:%d.%m.%Y  %H:%M:%S}" if cam else f"{t:%H:%M}" for t in shots]
    text = (OK_TEXT[rnd.randrange(len(OK_TEXT))] if status == "ok"
            else FLAG_TEXT.get(e.task_id, FLAG_GENERIC))
    rev = LeaderAiReview(
        ref=bot_ref(e.id), source="bot", date=day.isoformat(), task_id=e.task_id,
        leader_id=team.leader.id, manager_id=unit_id, shift=1, status=status,
        flags=[] if status == "ok" else ["not_proven"], image_date=", ".join(raw),
        reason_uz=text["uz"], reason_uz_cyrl=text["uz_cyrl"], reason_ru=text["ru"],
        reason_en=text["en"], photos=len(shots), model=MODEL, attempts=1,
        created_at=sub + timedelta(seconds=20),
        reviewed_at=sub + timedelta(seconds=rnd.randint(60, 180)),
        clocks=[{"day": t.day, "month": t.month, "time": f"{t:%H:%M}", "raw": r,
                 "source": "app" if cam else "telefon"} for t, r in zip(shots, raw)])
    db.add(rev)
    return rev


def _story(rnd, world, ti: int, k: int) -> dict:
    """task → how it ended on past day `k`, for the tasks that did not pass."""
    lo, hi = FAILS_PER_DAY[ti]
    pinned = {tid: how for (t, off, tid), how in PINNED.items()
              if t == ti and len(world.days) + off == k and tid in _ON}
    pool = [t for t in _ON if t not in pinned and t != 11]
    fails = dict(pinned)
    for tid in rnd.sample(pool, min(len(pool), max(0, rnd.randint(lo, hi) - len(pinned)))):
        if tid in AUTO_CHECK:
            fails[tid] = "auto_fail"
        else:
            fails[tid] = rnd.choice(["missed", "missed", "flagged"]
                                    + (["own"] if tid in OWN_REASON else []))
    return fails


def _day(db, rnd, world, team, day, settings: dict, fails: dict, cut: datetime | None = None):
    """One leader's checklist day on a PER-TASK unit: every task closed on its
    own clock, the day closed by its last task. `cut` = the build moment: a task
    whose close (and AI verdict) would come after it stays open, and a day with
    nothing closed yet has no row — the bot makes it on the first saved task.
    Returns (day | None, {task: entry}, {task: review})."""
    unit_id = world.unit.id
    until = _at(day, "20:00")
    d = None
    entries, shots_of = {}, {}
    for tid in _ON:
        how = fails.get(tid)
        if tid in AUTO_CHECK:
            code = ("ok" if not how else how.split(":")[1] if ":" in how
                    else rnd.choice(AUTO_FAIL[tid]))
            at = _at(day, SETTINGS[tid]["deadline"]) + timedelta(seconds=rnd.randint(5, 40))
            e = LeaderTaskEntry(task_id=tid, done=code == "ok",
                                reason=leader_tasks.auto_reason(SETTINGS[tid]["deadline"], code))
        elif how == "missed":
            hour = _missed_hour(tid)
            at = _at(day, hour)
            e = LeaderTaskEntry(task_id=tid, done=False,
                                reason=leader_tasks.missed_reason(1, hour))
        elif how == "own":
            at = _at(day, "10:00", rnd.randint(0, 540))
            e = LeaderTaskEntry(task_id=tid, done=False, reason=OWN_REASON[tid])
        else:
            at, shots_of[tid] = _submitted(rnd, tid, day, until)
            e = LeaderTaskEntry(task_id=tid, done=True, reason=None)
        if cut is not None and at + timedelta(minutes=3) > cut:
            continue
        if d is None:
            d = LeaderTaskDay(leader_id=team.leader.id, manager_id=unit_id,
                              date=day.isoformat())
            db.add(d)
            db.flush()
        e.day_id = d.id
        e.saved_at = shots_of[tid][-1] + timedelta(seconds=30) if tid in shots_of else at
        e.closed_at = at
        db.add(e)
        entries[tid] = e
    if d is None:
        return None, {}, {}
    if len(entries) == len(_ON):        # the last task closed the day (`maybe_close_day`)
        d.closed_at = max(e.closed_at for e in entries.values())
        # Weighted over the day's enabled tasks; a flagged task still counts here.
        d.completion = leader_tasks.compute_completion(settings, list(entries.values()))
        fin = d.closed_at + timedelta(minutes=rnd.randint(3, 50))
        # «Kunni yopish» pressed on most days; else the 24:00 cut-off ended it.
        if rnd.random() < 0.8 and (cut is None or fin <= cut):
            d.finished_at, d.finished_by = fin, team.leader.name
    db.flush()
    reviews = {}
    for tid, e in entries.items():
        if tid in AUTO_CHECK:
            hour = SETTINGS[tid]["deadline"]
            code = leader_tasks.read_auto_reason(e.reason)[1]
            db.add(LeaderAutoCheck(
                leader_id=team.leader.id, date=day.isoformat(), task_id=tid,
                manager_id=unit_id, check=AUTO_CHECK[tid], due_at=_at(day, hour),
                warned_at=_at(day, hour, -30), checked_at=e.closed_at,
                outcome="passed" if e.done else "failed", code=code,
                facts=_facts(rnd, tid, code, team, day), entry_id=e.id))
        elif e.done:
            reviews[tid] = _review(db, rnd, e, day, team, unit_id,
                                   "flagged" if fails.get(tid) == "flagged" else "ok",
                                   e.closed_at, shots_of[tid])
    db.flush()
    return d, entries, reviews


def _appeals(db, world, made: dict, released: datetime) -> dict:
    """Two objections and one late proof at the brigadir's stage, one objection
    the brigadir already refused. `made` = (team, day offset, task) →
    (day, entry, review); `released` = when the late proof's unit-day was done
    (`leader_late_proof.release`)."""
    unit = world.unit
    out = {"disputes": 0, "late_proofs": 0}

    def leader(ti):
        return world.teams[ti].leader

    def dispute(key, text, at, settled=None):
        if key not in made:              # its task is not in this plant's catalogue
            return
        ti, _, tid = key
        d, e, rev = made[key]
        p = leader(ti)
        row = LeaderAiDispute(
            ref=bot_ref(e.id), review_id=rev.id if rev else None, date=d.date, task_id=tid,
            leader_id=p.id, leader_name=p.name, manager_id=unit.id, status="supervisor",
            reason=text, requested_by_profile=f"leader:{p.id}", requested_by_name=p.name,
            requested_at=at)
        db.add(row)
        db.flush()
        chat.add(db, chat.DISPUTE, row.id, kind=chat.FILED, text=text,
                 author_profile=f"leader:{p.id}", author_name=p.name, author_role="leader",
                 at=at)
        if settled:
            note, sup_at = settled
            row.status, row.sup_action, row.sup_note = "rejected", "rejected", note
            row.sup_by_name, row.sup_at = unit.name, sup_at
            chat.add(db, chat.DISPUTE, row.id, kind=chat.SUP_REJECTED, text=note,
                     author_profile=world.brigadir_key, author_name=unit.name,
                     author_role="supervisor", at=sup_at)
        out["disputes"] += 1

    days = world.days
    k = (0, -1, 3)
    dispute(k, "Hamma ishchilar narukavnikda edi, 2-rasmda yeng faqat bir lahzaga "
               "ko'tarilgan. Boshqa rasmlarda bilaklar yopiq.",
            _at(days[-1], "20:40"))
    k = (2, -2, 1)
    dispute(k, "Odam sonini 09:40 da kiritgandim, lekin internet uzilib saqlanmay "
               "qolgan ekan. 10:15 da qayta kiritdim, hammasi to'g'ri.",
            _at(days[-2], "15:10"))
    k = (3, -3, 12)
    dispute(k, "Zam lider tekshiruvni qildi, varaqni stendga ilib qo'ydim, rasmga tushmay qolgan.",
            _at(days[-3], "19:20"),
            settled=("Varaq rasmda yo'q, AI to'g'ri qaror qilgan. Keyingi safar varaqni "
                     "rasmga albatta tushiring.", _at(days[-2], "09:15")))

    if (1, -1, 5) not in made:
        return out
    d, e, _ = made[(1, -1, 5)]
    p = leader(1)
    due = _at(days[-1], "09:00")
    filed = due + timedelta(minutes=47)
    text = ("Siryo 08:50 da keldi, qabul qilib bo'lgach rasmga oldim, lekin "
            "omborxonada internet yo'q edi, o'z vaqtida yuborolmadim.")
    lp = LeaderLateProof(
        day_id=d.id, task_id=5, leader_id=p.id, leader_name=p.name, manager_id=unit.id,
        date=d.date, shift=1, uid=day_uid(d.id), deadline="09:00", due_at=due,
        status="supervisor", held=False, released_at=released, reason=text,
        created_at=filed)
    db.add(lp)
    db.flush()
    chat.add(db, chat.LATE, lp.id, kind=chat.FILED, text=text, author_profile=f"leader:{p.id}",
             author_name=p.name, author_role="leader", at=filed)
    out["late_proofs"] += 1
    return out


def _exams(db, world) -> int:
    """Three submitted exams (two passed, one failed); the fourth leader has none."""
    days = world.days
    for ti, (score, off) in enumerate(((92, -5), (84, -7), (68, -9))):   # days from the end
        start = _at(days[off], "10:30", ti * 40)
        db.add(ExamAttempt(
            profile_key=f"leader:{world.teams[ti].leader.id}", kind="exam", status="submitted",
            created_at=_at(days[-14], "09:00"), deadline=days[-4], started_at=start,
            seeded_at=start, submitted_at=start + timedelta(minutes=55 + ti * 10),
            last_active_at=start + timedelta(minutes=55 + ti * 10),
            pass_mark_pct=80, score_pct=score, passed=score >= 80, task_count=50))
    return 3


def seed(db: Session, world) -> dict:
    global _ON
    from app.models import LeaderTaskDef
    rnd, unit_id = world.rnd, world.unit.id
    # Only the tasks the plant's catalogue has (production has all 13; a
    # trimmed catalogue — a dev box — tells the rest of the story).
    have = {i for (i,) in db.query(LeaderTaskDef.id).all()}
    _ON = tuple(t for t in SETTINGS if t in have)
    for tid, kw in SETTINGS.items():
        if tid not in have:
            continue
        kw = dict(kw)
        db.add(LeaderTaskSetting(manager_id=unit_id, task_id=tid, enabled=True,
                                 min_media=kw.pop("min_media", 1), **kw))
    # Every task closes on its own clock, as on every real unit.
    db.add(LeaderUnitSetting(manager_id=unit_id, per_task_close=True))
    db.flush()

    made, n_days, n_reviews, done_at = {}, 0, 0, []
    for k, day in enumerate(world.days):
        settings = leader_tasks.effective_settings(db, unit_id, day.isoformat())
        for ti, team in enumerate(world.teams):
            if _missed(world, ti, k):
                continue
            d, entries, reviews = _day(db, rnd, world, team, day, settings,
                                       _story(rnd, world, ti, k))
            n_days += 1
            n_reviews += len(reviews)
            if k == len(world.days) - 1:     # when each leader was done with yesterday
                done_at.append(d.finished_at or _at(day + timedelta(days=1), "00:00"))
            for (t, off, tid) in PINNED:
                if t == ti and len(world.days) + off == k and tid in _ON:
                    made[(t, off, tid)] = (d, entries[tid], reviews.get(tid))
    assert set(made) == {p for p in PINNED if p[2] in _ON}, "a pinned task landed on a day nobody filed"

    built = datetime.now(TZ)        # the build moment, as test_world_seed_records cuts its day
    settings = leader_tasks.effective_settings(db, unit_id, world.today.isoformat())
    today_closed = 0
    for ti, team in enumerate(world.teams):
        _, entries, reviews = _day(db, rnd, world, team, world.today, settings, TODAY[ti],
                                   cut=built)
        n_reviews += len(reviews)
        today_closed += len(entries)

    return {"days": n_days, "today_tasks_closed": today_closed, "reviews": n_reviews,
            **_appeals(db, world, made, max(done_at)), "exams": _exams(db, world)}
