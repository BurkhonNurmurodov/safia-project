"""The test world's rows for «Vazifalar», «Xavotirlar», «Yacheyka xavotirlari», «Ojidaniya», «Kutish yechimlari», «Perenaladka», «Sifat», «Qabul»: the unit's records.

Called by `services/test_world_seed.reset` with the core world
(`test_world_seed.World`), in mode ``test``. Every row here is tied to the test
world by a unit, cell, profile or cell code — or it is not written: the
quality sync's stamp (`QualitySyncMeta`, one global row) is left alone, and the
container requests (a request has no unit of its own) are written only while
`test_world.links()` ties `container_requests` by a profile key column
(`_requests_tied`), so a real logistics screen can never list one.

The scripted rows (tasks, concerns, complaints) are written out by hand with
day offsets from `world.today`, so the overdue / urgent / late ones are always
there; `world.rnd` only fills the stops, changeovers and container counts.
Nothing is dated after the moment the seed runs (`_now`): a rebuild may run at
any hour, and a stop that «ends» in the future would read as a lie on the page.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import (CellOjidaniyaInterval, CellPerenaladka, ConcernEscalation,
                        ContainerRequest, ContainerRequestPart, IdleCategorySolution,
                        LeaderConcern, LeaderConcernComment, LeaderTask, LeaderTaskComment,
                        QualityComplaint, SetupTime)

TZ = ZoneInfo("Asia/Tashkent")


# ── «Vazifalar» ──────────────────────────────────────────────────────────────
# (team, task, status, urgent, created (days ago, "HH:MM"), due (days from today),
#  done (days ago, "HH:MM") | None, [(who, days ago, "HH:MM", text)], resolution)
# who: "b" = the brigadir, "l" = the team's leader.
TASKS = (
    (0, "Tort bezaklari uchun yangi shablonlarni ishchilarga o'rgatish", "todo", False,
     (1, "10:15"), 2, None,
     [("b", 1, "10:20", "Shablonlar texnologdan olindi, ertaga smena boshida ko'rib chiqamiz")], None),
    (1, "Ekler kremining harorat jurnalini har soatda to'ldirish", "todo", True,
     (0, "08:20"), 0, None,
     [("b", 0, "08:22", "Bugun sifat auditi bo'ladi, jurnal to'liq bo'lsin")], None),
    (2, "Pech №2 harorat datchigini texnikka ko'rsatish", "todo", False,
     (5, "09:40"), -2, None,
     [("l", 4, "11:05", "Texnik ertaga kelaman dedi"),
      ("b", 2, "09:15", "Hali ham kelmadimi? Bugun qayta chaqiring, men ham yozaman")], None),
    (3, "Qadoqlash liniyasida markirovka yorliqlarini tekshirish", "doing", False,
     (3, "08:45"), 1, None,
     [("l", 2, "15:30", "Yarmi tekshirildi, ikki xil sana yozilgan yorliq topildi"),
      ("b", 2, "15:42", "Topilganlarini alohida qo'ying, sifat bo'limiga ko'rsatamiz")], None),
    (0, "Medovik biskvit qatlamlari og'irligini tortib, jadvalga yozish", "doing", False,
     (2, "09:10"), 3, None, [], None),
    (1, "Sovutgichdagi mahsulotlarni FIFO bo'yicha joylashtirish", "done", False,
     (5, "08:50"), -3, (4, "16:20"),
     [("b", 5, "08:55", "Eski sanalilar oldinga, yangilari orqaga")],
     "Hamma javonlar sana bo'yicha joylashtirildi, yorliqlar yopishtirildi"),
    (2, "Yangi ishchi {w} bilan xavfsizlik texnikasi bo'yicha yo'riqnoma o'tkazish", "done", False,
     (5, "10:00"), -3, (2, "11:00"),
     [("l", 4, "17:10", "Ishchi kasal bo'lib qoldi, chiqqanda o'tkazaman")],
     "Yo'riqnoma o'tkazildi, jurnalga imzo qo'ydirildi"),
    (3, "Ish joyini 5S bo'yicha tartibga keltirish va rasmga olish", "done", False,
     (4, "09:30"), -2, (2, "15:40"), [],
     "Javonlar belgilandi, ortiqcha inventar skladga topshirildi, rasmlar chatda"),
    (0, "Smena oxirida qolgan krem qoldiqlarini hisobga olish", "done", False,
     (1, "08:40"), 0, (1, "19:10"), [],
     "Qoldiq 3,5 kg, ertangi plan uchun ishlatiladi, jurnalga yozildi"),
    (3, "Kartonlar zaxirasini tekshirib, skladga zayavka berish", "todo", False,
     (0, "08:35"), 1, None, [], None),
)

# ── «Xavotirlar» — filed by the leaders, opened at the brigadir's step ───────
# (key, team, category, text, entered (days ago, "HH:MM"), status,
#  deadline (days, from days ago) | None, done (days ago, "HH:MM") | None,
#  [(who, days ago, "HH:MM", text)], resolution (who, text) | None)
CONCERNS = (
    ("c1", 0, "fridge", "Sovutgich kamerasida harorat +8 gacha ko'tarilyapti, kremlar tez eriydi",
     (1, "09:30"), "todo", None, None,
     [("b", 1, "10:05", "Texnik xizmatga yozdim, javobini kutyapmiz")], None),
    ("c2", 1, "washing", "Idish yuvish bo'limi listlarni kech qaytaryapti, liniya to'xtab qolyapti",
     (3, "11:20"), "doing", (3, 2), None,
     [("b", 2, "09:00", "Yuvish bo'limi boshlig'i bilan gaplashdim, navbat belgilanadi"),
      ("l", 1, "16:40", "Kecha yaxshiroq bo'ldi, lekin kechki soatlarda yana kechikdi")], None),
    ("c3", 2, "raw_material", "Oxirgi partiya un sifati past, xamir yaxshi ko'tarilmayapti",
     (4, "08:50"), "doing", (2, 3), None,
     [("b", 3, "09:30", "Laboratoriyaga namuna berdik, xulosani kutamiz")], None),
    ("c4", 3, "warehouse", "Skladdan kartonlar har kuni smena boshlangandan keyin keladi",
     (5, "08:40"), "done", (2, 4), (3, "15:00"),
     [("b", 4, "10:00", "Sklad mudiri bilan uchrashuv belgilandi")],
     ("b", "Sklad bilan kelishildi: kartonlar smena boshlanishidan 30 daqiqa oldin keltiriladi")),
    ("c5", 0, "it", "Planshet tez-tez o'chib qolyapti, chek-listni yuborib bo'lmayapti",
     (4, "13:15"), "done", (2, 3), (2, "11:30"), [],
     ("b", "IT bo'limi planshetni almashtirdi, yangisi ishlayapti")),
    ("c7", 2, "technologist", "Yangi xachapuri retsepti bo'yicha texnolog hali ko'rsatma bermadi",
     (0, "08:30"), "todo", None, None, [], None),
)
# Sent DOWN to the leader by the brigadir (level «leader», with the move).
HANDED_DOWN = (
    ("c6", 1, "hr", "Smenada ikki ishchi yetishmayapti, plan bajarilmay qolyapti",
     (2, "08:25"), (1, "10:40"),
     "Boshqa yacheykadan vaqtincha odam o'tkazishni o'zingiz kelishing, kerak bo'lsa yordam beraman",
     (2, 1), [("l", 1, "15:10", "4303 dan bir kishi vaqtincha o'tdi, ertaga yana gaplashaman")]),
)
# A WORKER's concern the leader uplifted to the brigadir — on /concerns, gone
# from /cell-concerns (its level moved).
UPLIFTED = (
    ("c8", 3, 2, "kitchen", "Tushlik vaqtida oshxonada navbat juda uzun, 30 daqiqaga ulgurmayapmiz",
     (2, "13:10"), (2, "16:00"), "Bu masala oshxona bilan bog'liq, men hal qila olmayman"),
)

# ── «Yacheyka xavotirlari» — the workers', still at the leader's step ────────
# (team, worker index, category, text, entered, status, deadline, done,
#  [(who, days ago, "HH:MM", text)], resolution text | None)
CELL_CONCERNS = (
    (0, 0, "washing", "Qo'lqoplar yetmayapti, kuniga ikki marta almashtirish kerak",
     (0, "09:15"), "todo", None, None, [], None),
    (1, 2, "other", "Sexda ventilyatsiya yaxshi ishlamayapti, tushdan keyin juda issiq",
     (3, "14:30"), "doing", (5, 2), None,
     [("l", 2, "09:10", "Texnik xizmatga ariza berdim, filtrlar tozalanadi")], None),
    (2, 1, "inventory", "Pichoqlar o'tmas bo'lib qolgan, xamir kesish qiyin",
     (5, "10:40"), "done", (2, 4), (2, "12:00"), [],
     "Pichoqlar charxlandi, ikkita yangisi olindi"),
    (3, 4, "security", "Kiyim almashtirish xonasida shkaf qulfi buzilgan",
     (1, "17:20"), "todo", None, None, [], None),
    (0, 3, "kitchen", "Tushlikka non va choy yetmay qolyapti",
     (6, "13:40"), "done", (3, 5), (4, "12:30"), [],
     "Oshxona bilan kelishildi, smenamiz uchun alohida tayyorlanadi"),
    (2, 4, "hr", "Ish grafigi haqida oldindan aytilmayapti",
     (4, "16:05"), "doing", (7, 3), None,
     [("l", 3, "08:30", "Grafik har juma kuni chiqqan zahoti guruhga tashlanadi")], None),
)

# ── «Ojidaniya» filler ───────────────────────────────────────────────────────
# category -> (weight, minutes lo, hi, notes)
CAUSES = {
    "Cat A": (2, 10, 30, ("Xolodilnikdan krem kech chiqarildi", "Sovutilgan biskvit kutildi")),
    "Cat A2": (1, 10, 25, ("Tayyor mahsulot xolodilnikdan kech qaytdi",)),
    "Cat B": (3, 15, 55, ("Mikser to'xtab qoldi, texnik chaqirildi", "Pech harorati tushib ketdi",
                          "Qadoqlash apparati lentasi uzildi")),
    "Cat C": (2, 5, 20, ("List yetmadi", "Vaganetka bo'shamadi")),
    "Cat D": (3, 10, 40, ("Skladdan un kech keldi", "Shakar zayavkasi kechikdi")),
    "Cat D2": (1, 15, 35, ("Qo'shimcha zayavka bo'yicha qaymoq kutildi",)),
    "Cat D3": (1, 10, 30, ("Krem otdelidan krem kech keldi",)),
    "Cat E": (2, 10, 25, ("Ichki logistika xom ashyoni kech olib keldi", "Konteyner kech keldi")),
    "Cat F": (1, 15, 40, ("Yangi retsept bo'yicha texnolog qarori kutildi",)),
    "Cat G": (1, 10, 30, ("Plan o'zgardi, yangi zayavka kutildi",)),
    "Cat H": (2, 15, 30, ("Smena o'rtasida sanitariya tozalash",)),
    "Cat I": (1, 10, 25, ("Oldingi smena ishni kech tugatdi",)),
}
SOLUTIONS = {
    "Cat A": "Xolodilnik bilan kelishildi: krem smena boshlanishidan 30 daqiqa oldin chiqariladi",
    "Cat A2": "Tayyor mahsulotni qaytarish uchun alohida javon ajratildi",
    "Cat B": "Texnik xizmatdan profilaktika grafigi so'raldi, ehtiyot qism buyurtma qilindi",
    "Cat C": "Listlar soni ko'paytirildi, yuvishga navbat belgilandi",
    "Cat D": "Skladga zayavka bir kun oldin beriladigan bo'ldi",
    "Cat D2": "Qo'shimcha zayavka 10:00 gacha beriladi",
    "Cat D3": "Krem otdeli bilan soatlik grafik kelishildi",
    "Cat E": "Ichki logistika bilan soatlik yetkazish grafigi kelishildi",
    "Cat F": "Yangi retseptlar texnolog bilan bir kun oldin tasdiqlanadi",
    "Cat G": "Kunlik plan 07:30 gacha olinadigan bo'ldi",
    "Cat I": "Oldingi smena bilan topshirish vaqti 07:50 qilib kelishildi",
}       # no «Cat H»: cleaning is not a problem the page asks about (`idle_solutions.EXCLUDED`)
UNANSWERED = 2          # the newest stopped stops left for the video

STANDARDS = ((20, "Tort turi almashganda forma va krem almashtiriladi"),
             (15, "Pirojnoe turi almashganda nasadka va krem almashtiriladi"),
             (25, "Pech rejimi va listlar almashtiriladi"),
             (12, "Qadoqlash plyonkasi va yorliq almashtiriladi"))
PEREN_NOTES = ("Mahsulot turi almashdi", "Forma almashtirildi", "Yangi partiyaga o'tildi", None)

# ── «Sifat» ──────────────────────────────────────────────────────────────────
# (days ago, source, ctype, category, team, product index, description, status,
#  returned, action, place)
COMPLAINTS = (
    (12, "production", "foreign", "hair", 0, 0, "В торте обнаружен волос", "done", True,
     "Проведён инструктаж, головные уборы проверяются перед сменой", "Цех {code}"),
    (9, "store", "storage", None, 1, 0, "Крем расслоился, нарушен температурный режим",
     "open", True, None, "Магазин №3"),
    (7, "guest", "review", None, 2, 0, "Круассан пересушен, шоколад вытек", "open", False,
     None, "Магазин №7"),
    (5, "production", "labeling", None, 3, 0, "Неверная дата изготовления на этикетке",
     "done", False, "Этикетки перепечатаны, введена двойная проверка", "Цех {code}"),
    (3, "guest", "foreign", "plastic", 1, 2, "В корзиночке найден кусочек пластика",
     "waiting", True, None, "Магазин №12"),
    (1, "store", "packing", None, 3, 2, "Плёнка упаковки не запаяна", "repeat", True,
     None, "Магазин №3"),
)

# ── «Qabul» ──────────────────────────────────────────────────────────────────
FLOW_DAYS = 5                       # past days with a received history
FLOW_HOURS = (8, 10, 12, 14, 16, 18)
FLOW_TYPES = {"yellow": (30, 60), "grey": (10, 30), "box": (5, 15)}


def _requests_tied() -> bool:
    """Does the isolation tie a container request to the test world by its
    people's keys? Until it does, no request is written (a request with
    hidden parts would still be listed on a real logistics screen)."""
    from app import test_world
    return any(kind == "key" for _c, kind in test_world.links().get("container_requests", ()))


def _now() -> datetime:
    return datetime.now(TZ)


def seed(db: Session, world) -> dict:
    from app import web_auth

    now = _now()
    T = world.today
    rnd = world.rnd
    unit = world.unit
    bkey = world.brigadir_key
    bname = unit.name
    teams = world.teams

    def at(days_ago: int, hm: str) -> datetime:
        """That moment of the shift-day `days_ago` before today — never after now."""
        h, m = (int(x) for x in hm.split(":"))
        return min(datetime.combine(T - timedelta(days=days_ago), time(h, m), TZ),
                   now - timedelta(minutes=1))

    def lkey(i: int) -> str:
        return f"leader:{teams[i].leader.id}"

    def who(w: str, i: int) -> tuple:
        """(profile key, stand-in telegram id, name) of the brigadir or team i's leader.
        A comment's `author_role_ref` stays NULL: a stand-in id does not fit that
        Integer column, and `author_profile` is the ownership key anyway."""
        key = bkey if w == "b" else lkey(i)
        name = bname if w == "b" else teams[i].leader.name
        return key, web_auth.standin_id(key), name

    out = {}

    # ── «Vazifalar» ──────────────────────────────────────────────────────────
    b_key, b_sid, _ = who("b", 0)
    n_comments = 0
    for i, text, status, urgent, (c_ago, c_hm), due, done, comments, resolution in TASKS:
        lead = teams[i].leader
        created = at(c_ago, c_hm)
        t = LeaderTask(assignee_kind="leader", leader_profile_id=lead.id, leader_name=lead.name,
                       supervisor_manager_id=unit.id, supervisor_name=bname,
                       task_text=text.format(w=teams[i].workers[5].name),
                       priority=1 if urgent else None, status=status,
                       due_date=T + timedelta(days=due),
                       completed_at=at(*done) if done else None,
                       created_by=b_sid, created_by_profile=b_key, created_by_name=bname,
                       created_at=created, updated_at=at(*done) if done else created)
        db.add(t)
        db.flush()
        thread = [(w, at(d, hm), body, None) for w, d, hm, body in comments]
        if resolution:
            thread.append(("l", at(*done), resolution, "resolution"))
        for w, when, body, kind in thread:
            key, sid, name = who(w, i)
            db.add(LeaderTaskComment(task_id=t.id, author_telegram_id=sid,
                                     author_profile=key, author_name=name, text=body,
                                     created_at=when, kind=kind))
            n_comments += 1
    out["tasks"] = len(TASKS)
    out["task_comments"] = n_comments

    # ── «Xavotirlar» + «Yacheyka xavotirlari» ────────────────────────────────
    # «№» counts within the test world (the purge emptied it): 1, 2, 3, …
    seq = [db.query(func.max(LeaderConcern.seq))
           .filter(LeaderConcern.brigadir_manager_id == unit.id).scalar() or 0]

    def concern(i: int, category: str, text: str, entered: tuple, status: str,
                deadline, done, *, level="supervisor", level_since=None,
                worker: str | None = None) -> LeaderConcern:
        seq[0] += 1
        lead = teams[i].leader
        created = at(*entered)
        _, lsid, _ = who("l", i)
        c = LeaderConcern(
            seq=seq[0], leader_profile_id=lead.id, leader_name=lead.name,
            brigadir_manager_id=unit.id, brigadir_name=bname, cell_code=teams[i].code,
            category=category,
            concern_owner=worker or lead.name, worker_name=worker,
            owner_role=None if worker else "leader", owner_profile_id=None if worker else lead.id,
            concern_text=text, status=status,
            deadline_days=deadline[0] if deadline else None,
            deadline_from=T - timedelta(days=deadline[1]) if deadline else None,
            entry_date=created.date(),
            completion_date=at(*done).date() if done else None,
            done_at=at(*done) if done else None,
            level=level, level_since=level_since or created,
            created_by=lsid, created_at=created, updated_at=at(*done) if done else created)
        db.add(c)
        db.flush()
        return c

    def thread(c: LeaderConcern, i: int, comments, resolution=None, done=None) -> int:
        rows = [(w, at(d, hm), body, None) for w, d, hm, body in comments]
        if resolution:
            rows.append((resolution[0], at(*done), resolution[1], "resolution"))
        for w, when, body, kind in rows:
            key, sid, name = who(w, i)
            db.add(LeaderConcernComment(concern_id=c.id, author_telegram_id=sid,
                                        author_profile=key,
                                        author_name=name, text=body, created_at=when, kind=kind))
        return len(rows)

    def move(c: LeaderConcern, i: int, when: datetime, frm: str, to: str, reason: str) -> None:
        actor = "b" if frm == "supervisor" else "l"
        _, sid, name = who(actor, i)
        names = {"supervisor": bname, "leader": teams[i].leader.name}
        db.add(ConcernEscalation(concern_id=c.id, from_level=frm, to_level=to, reason=reason,
                                 actor_telegram_id=sid, actor_name=name,
                                 actor_role="supervisor" if actor == "b" else "leader",
                                 from_name=names[frm], target_name=names[to], created_at=when))

    n_cc = 0
    for _k, i, cat, text, entered, status, deadline, done, comments, resolution in CONCERNS:
        c = concern(i, cat, text, entered, status, deadline, done)
        n_cc += thread(c, i, comments, resolution, done)
    for _k, i, cat, text, entered, moved, reason, deadline, comments in HANDED_DOWN:
        when = at(*moved)
        c = concern(i, cat, text, entered, "doing", deadline, None,
                    level="leader", level_since=when)
        move(c, i, when, "supervisor", "leader", reason)
        n_cc += thread(c, i, comments)
    for _k, i, wk, cat, text, entered, moved, reason in UPLIFTED:
        when = at(*moved)
        c = concern(i, cat, text, entered, "todo", None, None, level_since=when,
                    worker=teams[i].workers[wk].name)
        move(c, i, when, "leader", "supervisor", reason)
    out["concerns"] = len(CONCERNS) + len(HANDED_DOWN) + len(UPLIFTED)

    for i, wk, cat, text, entered, status, deadline, done, comments, resolution in CELL_CONCERNS:
        c = concern(i, cat, text, entered, status, deadline, done, level="leader",
                    worker=teams[i].workers[wk].name)
        n_cc += thread(c, i, comments, ("l", resolution) if resolution else None, done)
    out["cell_concerns"] = len(CELL_CONCERNS)
    out["concern_comments"] = n_cc

    # ── «Ojidaniya» stops ────────────────────────────────────────────────────
    cats = list(CAUSES)
    weights = [CAUSES[c][0] for c in cats]
    stops = []                   # (interval, its end moment)
    for day in world.days + [T]:
        for k, team in enumerate(teams):
            if rnd.random() > 0.6:
                continue
            clock = 8 * 60 + rnd.randint(20, 120)
            for j in range(rnd.choice((1, 1, 2))):
                cat = rnd.choices(cats, weights)[0]
                if cat == "Cat I" and j:            # the last shift's overrun opens the day only
                    cat = "Cat B"
                _w, lo, hi, notes = CAUSES[cat]
                start = 8 * 60 + rnd.randint(0, 15) if cat == "Cat I" else clock
                length = rnd.randint(lo, hi)
                end = start + length
                ends = datetime.combine(day, time(end // 60, end % 60), TZ)
                if end > 19 * 60 + 50 or ends > now:
                    break
                stopped = cat == "Cat H" or rnd.random() > 0.2
                author = bkey if rnd.random() < 0.2 else lkey(k)
                filed = min(ends + timedelta(minutes=rnd.randint(3, 40)), now)
                e = CellOjidaniyaInterval(
                    cell_id=team.cell.id, date=day.isoformat(), category=cat,
                    start=f"{start // 60:02d}:{start % 60:02d}", end=f"{end // 60:02d}:{end % 60:02d}",
                    stopped=stopped, cleaners=rnd.randint(1, 3) if cat == "Cat H" else None,
                    note=rnd.choice(notes), entered_by_profile=author, status="approved",
                    created_at=filed, updated_at=filed)
                db.add(e)
                stops.append((e, ends))
                clock = end + rnd.randint(60, 180)
    db.flush()
    out["stops"] = len(stops)

    # ── «Kutish yechimlari»: the brigadir answers every stopped stop but the newest
    stopped = sorted((s for s in stops if s[0].stopped and s[0].category in SOLUTIONS),
                     key=lambda s: s[1], reverse=True)
    n_sol = 0
    for e, ends in stopped[UNANSWERED:]:
        ago = (T - ends.date()).days
        written = min(ends + timedelta(hours=rnd.randint(1, 20)), now)
        if ago >= 7 or (ago >= 3 and rnd.random() < 0.5):
            status = "done"
        else:
            status = rnd.choice(("open", "doing"))
        finished = min(written + timedelta(days=rnd.randint(1, 3)), now) if status == "done" else None
        db.add(IdleCategorySolution(
            category=e.category, manager_id=unit.id, event_id=e.id, text=SOLUTIONS[e.category],
            status=status, author_key=bkey, author_name=bname,
            created_at=written, updated_at=finished or written, done_at=finished,
            due_date=None if status == "done" else T + timedelta(days=rnd.randint(2, 7))))
        n_sol += 1
    out["solutions"] = n_sol
    out["waiting"] = min(UNANSWERED, len(stopped))

    # ── «Perenaladka» ────────────────────────────────────────────────────────
    for team, (minutes, reason) in zip(teams, STANDARDS):
        db.add(SetupTime(manager_id=unit.id, supervisor=bname, cell=team.code, minutes=minutes,
                         reason=reason, sku=team.products[0].name))
    n_per = 0
    for day in world.days:
        for k, team in enumerate(teams):
            if rnd.random() > 0.55:
                continue
            std = STANDARDS[k][0]
            db.add(CellPerenaladka(cell_id=team.cell.id, date=day.isoformat(),
                                   minutes=rnd.randint(std - 5, std + 20), note=rnd.choice(PEREN_NOTES),
                                   entered_by_profile=lkey(k)))
            n_per += 1
    out["perenaladka"] = n_per

    # ── «Sifat» ──────────────────────────────────────────────────────────────
    for n, (ago, source, ctype, category, i, p, text, status, returned, action, place) \
            in enumerate(COMPLAINTS, 1):
        team = teams[i]
        db.add(QualityComplaint(
            date=(T - timedelta(days=ago)).isoformat(), source=source, place=place.format(code=team.code),
            product=team.products[p].name, ctype=ctype, category=category, description=text,
            fault=True, fault_code=team.code, cell_name=team.cell.name_workshop_ru,
            brigadir=bname, manager=None, returned=returned, status=status,
            action=action, ref_no=f"НС-{1040 + n}"))
    out["complaints"] = len(COMPLAINTS)

    # ── «Qabul» ──────────────────────────────────────────────────────────────
    if not _requests_tied():
        out["container_requests"] = 0
        out["container_skipped"] = "container_requests is not tied to the test world yet"
        db.flush()
        return out
    lg, ax = world.logistics, world.axo
    lg_key, ax_key = f"{lg.role}:{lg.id}", f"{ax.role}:{ax.id}"
    codes = [t.code for t in teams]
    n_req = 0
    waiting = None
    for ago in range(FLOW_DAYS, -1, -1):
        day = T - timedelta(days=ago)
        hours = [h for h in FLOW_HOURS       # split by now: ~50 minutes before the hour
                 if datetime.combine(day, time(h), TZ) - timedelta(minutes=50) <= now]
        for h in hours:
            hs = datetime.combine(day, time(h), TZ)
            lines = {k: rnd.randint(lo, hi) for k, (lo, hi) in FLOW_TYPES.items()}
            made = hs - timedelta(minutes=rnd.randint(100, 130))
            took = made + timedelta(minutes=rnd.randint(4, 15))
            split_at = min(hs - timedelta(minutes=rnd.randint(-10, 45)), now)
            r = ContainerRequest(day=day, hour=h, lines=lines, logistics_key=lg_key,
                                 logistics_name=lg.name, status="assigned", due_at=hs,
                                 created_at=made, created_by=ax.name, created_key=ax_key,
                                 seen_at=took, accepted_at=took, accepted_by=lg.name,
                                 assigned_at=split_at, assigned_by=lg.name,
                                 late=split_at > hs)
            db.add(r)
            db.flush()
            n_req += 1
            # the newest split of today stays unconfirmed: «Qabul qilish» for the video
            last = ago == 0 and h == hours[-1]
            got_at = max(hs, split_at) + timedelta(minutes=rnd.randint(5, 25))
            short = (ago, h) == (2, 12)         # one delivery that came short, with its reason
            for k, n in lines.items():
                w = [rnd.uniform(0.7, 1.3) for _ in codes]
                shares = [int(n * x / sum(w)) for x in w]
                shares[0] += n - sum(shares)
                cells = {c: s for c, s in zip(codes, shares) if s}
                part = ContainerRequestPart(request_id=r.id, manager_id=unit.id, ctype=k,
                                            count=n, cells=cells)
                if not last and got_at <= now:
                    part.received = n - 3 if short and k == "yellow" else n
                    part.received_at, part.received_by = got_at, bname
                    if short:
                        part.received_reason, part.received_comment = "damaged", "3 ta yashik singan"
                db.add(part)
            if last:
                waiting = r.id
    out["container_requests"] = n_req
    out["container_waiting"] = waiting
    db.flush()
    return out
