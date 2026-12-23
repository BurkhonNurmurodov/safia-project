"""«Nomzodlarni baholash» — the candidates' exam warnings (2026-12-23,
docs/laboratory.md «The exam warnings»). The operator's rulings:

- two messages: an exam is coming, start preparing (the sitting has no day
  yet); then its day, hour and place once the day is set — again if they
  change. A sitting that has its day from the start gets the second one only;
- one reminder 5 days before, unless the date itself was told that late;
- a candidate with a profile is told themselves; a worker without one through
  the leader of their cell, else its brigadir, else Abbos — who is told WHY it
  came to him. «Told» means somebody who is really in the bot: a profile nobody
  has claimed is passed over;
- every message names the position and carries the public «Ta'lim» link
  (`public_education`), which opens with no sign-in and can be forwarded.

`sweep` runs every 10 minutes, `HOURS` of the day, and sends one message per
recipient and occasion, listing their candidates. Each sitting's warning is
CLAIMED first (`AssessmentNotice`). `SEND_FROM` None = switched OFF; `/examtest`
in the bot shows an admin who would be told and every text, sending nothing to
anybody else."""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import Optional
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

log = logging.getLogger(__name__)

TASHKENT = ZoneInfo("Asia/Tashkent")
# The first day anything is sent; the operator approved the texts that day. None = OFF.
SEND_FROM: Optional[date] = date(2026, 12, 23)
HOURS = range(9, 20)
REMIND_DAYS = 5
ABBOS = "abbos"

# ── the texts: one body per occasion × who is told ───────────────────────────
# Templates of `staff._NOTIF_STRINGS`: a row whose one value is empty drops out,
# and a sentence carries no colon (`_html_row` would bold what stands before it).
_T = {
    "uz": {
        "title": {"start": "Imtihonga tayyorgarlik", "date": "Imtihon kuni belgilandi",
                  "moved": "Imtihon kuni, soati yoki joyi o'zgardi", "remind": "Imtihonga oz qoldi"},
        "self": {"start": "Siz imtihon topshirasiz. Tayyorgarlikni hozirdan boshlang.",
                 "date": "Imtihoningiz kuni belgilandi.", "moved": "Imtihoningiz ma'lumoti o'zgardi, yangisi quyida.",
                 "remind": "Imtihoningizga oz qoldi."},
        "team": {"start": "Quyidagi xodimlar imtihon topshiradi. Ularda profil yo'q, shuning uchun o'zingiz ayting va pastdagi havolani yuboring.",
                 "date": "Quyidagi xodimlarning imtihon kuni belgilandi. Ularga ayting.",
                 "moved": "Quyidagi xodimlarning imtihon ma'lumoti o'zgardi. Ularga yangisini ayting.",
                 "remind": "Quyidagi xodimlarning imtihoniga oz qoldi. Ularga eslating."},
        "none": "Bu xabar Sizga keldi, chunki bu xodimlarning yacheykasida lider ham, brigadir ham yo'q. Iltimos, ularga o'zingiz ayting.",
        "offline": "Bu xabar Sizga keldi, chunki bu xodimlarning lideri ham, brigadiri ham botga ulanmagan. Iltimos, ularga o'zingiz ayting.",
        "role": {"leader": "Lider", "supervisor": "Brigadir"},
        "leader": "Lider lavozimiga", "supervisor": "Brigadir lavozimiga", "position": "Lavozim",
        "day": "Kun", "later": "keyin aytiladi", "hour": "Soat", "place": "Joy",
        "link": "Materiallar va video darslar (profil kerak emas)",
    },
    "uz_cyrl": {
        "title": {"start": "Имтиҳонга тайёргарлик", "date": "Имтиҳон куни белгиланди",
                  "moved": "Имтиҳон куни, соати ёки жойи ўзгарди", "remind": "Имтиҳонга оз қолди"},
        "self": {"start": "Сиз имтиҳон топширасиз. Тайёргарликни ҳозирдан бошланг.",
                 "date": "Имтиҳонингиз куни белгиланди.", "moved": "Имтиҳонингиз маълумоти ўзгарди, янгиси қуйида.",
                 "remind": "Имтиҳонингизга оз қолди."},
        "team": {"start": "Қуйидаги ходимлар имтиҳон топширади. Уларда профил йўқ, шунинг учун ўзингиз айтинг ва пастдаги ҳаволани юборинг.",
                 "date": "Қуйидаги ходимларнинг имтиҳон куни белгиланди. Уларга айтинг.",
                 "moved": "Қуйидаги ходимларнинг имтиҳон маълумоти ўзгарди. Уларга янгисини айтинг.",
                 "remind": "Қуйидаги ходимларнинг имтиҳонига оз қолди. Уларга эслатинг."},
        "none": "Бу хабар Сизга келди, чунки бу ходимларнинг ячейкасида лидер ҳам, бригадир ҳам йўқ. Илтимос, уларга ўзингиз айтинг.",
        "offline": "Бу хабар Сизга келди, чунки бу ходимларнинг лидери ҳам, бригадири ҳам ботга уланмаган. Илтимос, уларга ўзингиз айтинг.",
        "role": {"leader": "Лидер", "supervisor": "Бригадир"},
        "leader": "Лидер лавозимига", "supervisor": "Бригадир лавозимига", "position": "Лавозим",
        "day": "Кун", "later": "кейин айтилади", "hour": "Соат", "place": "Жой",
        "link": "Материаллар ва видео дарслар (профил керак эмас)",
    },
    "ru": {
        "title": {"start": "Подготовка к экзамену", "date": "Назначен день экзамена",
                  "moved": "Изменились день, час или место экзамена", "remind": "Скоро экзамен"},
        "self": {"start": "Вам предстоит экзамен. Начните готовиться уже сейчас.",
                 "date": "Назначен день вашего экзамена.", "moved": "Данные вашего экзамена изменились, новые ниже.",
                 "remind": "До вашего экзамена осталось немного."},
        "team": {"start": "Эти сотрудники будут сдавать экзамен. У них нет профиля, поэтому скажите им сами и перешлите ссылку ниже.",
                 "date": "Этим сотрудникам назначен день экзамена. Скажите им.",
                 "moved": "У этих сотрудников изменились данные экзамена. Скажите им новые.",
                 "remind": "Скоро экзамен у этих сотрудников. Напомните им."},
        "none": "Сообщение пришло вам, потому что в ячейке этих сотрудников нет ни лидера, ни бригадира. Пожалуйста, скажите им сами.",
        "offline": "Сообщение пришло вам, потому что ни лидер, ни бригадир этих сотрудников не подключены к боту. Пожалуйста, скажите им сами.",
        "role": {"leader": "Лидер", "supervisor": "Бригадир"},
        "leader": "На должность лидера", "supervisor": "На должность бригадира", "position": "Должность",
        "day": "День", "later": "сообщим позже", "hour": "Время", "place": "Место",
        "link": "Материалы и видеоуроки (профиль не нужен)",
    },
    "en": {
        "title": {"start": "Prepare for the exam", "date": "The exam day is set",
                  "moved": "The exam's day, hour or place changed", "remind": "The exam is close"},
        "self": {"start": "You are going to take an exam. Start preparing now.",
                 "date": "The day of your exam is set.", "moved": "Your exam's details changed, the new ones are below.",
                 "remind": "Your exam is only a few days away."},
        "team": {"start": "These workers are going to take an exam. They have no profile, so please tell them yourself and send them the link below.",
                 "date": "The exam day of these workers is set. Please tell them.",
                 "moved": "The exam details of these workers changed. Please tell them the new ones.",
                 "remind": "These workers' exam is only a few days away. Please remind them."},
        "none": "This came to you because these workers' cell has neither a leader nor a brigadir. Please tell them yourself.",
        "offline": "This came to you because neither the leader nor the brigadir of these workers is connected to the bot. Please tell them yourself.",
        "role": {"leader": "Leader", "supervisor": "Brigadir"},
        "leader": "For leader", "supervisor": "For brigadir", "position": "Position",
        "day": "Day", "later": "we will tell you later", "hour": "Time", "place": "Place",
        "link": "Materials and video lessons (no profile needed)",
    },
}
OCCASIONS = ("start", "date", "moved", "remind")
AUDIENCES = ("self", "team", "none", "offline")   # none / offline = Abbos, and why


def nkey_of(occasion: str, audience: str) -> str:
    return f"assessment_notice_{occasion}_{audience}"


def position_label(position: str, lang: str) -> str:
    return (_T.get(lang) or _T["en"])["role"].get(position, "")


def _body(w: dict, occasion: str, audience: str) -> str:
    who = "self" if audience == "self" else "team"
    rows = [w[who][occasion]]
    if audience in ("none", "offline"):
        rows.append(w[audience])
    rows.append("")
    if who == "self":
        rows.append(f"💼 {w['position']}: {{position_label}}")
    else:
        rows += [f"👤 {w['leader']}: {{to_leader}}", f"👤 {w['supervisor']}: {{to_supervisor}}"]
    if occasion == "start":
        rows.append(f"📅 {w['day']}: {w['later']}")
    else:
        rows += [f"📅 {w['day']}: {{date}}", f"🕘 {w['hour']}: {{hour}}", f"📍 {w['place']}: {{place}}"]
    return "\n".join(rows + [f"📚 {w['link']}: {{link}}"])


def strings() -> dict:
    """The keys of `staff._NOTIF_STRINGS` this module owns."""
    return {nkey_of(o, a): {lang: (w["title"][o], _body(w, o, a)) for lang, w in _T.items()}
            for o in OCCASIONS for a in AUDIENCES}


# ── what is due ──────────────────────────────────────────────────────────────

def stamp_of(a) -> str:
    return f"{a.held_on.isoformat()}|{a.held_at or ''}|{a.place or ''}"


def due(a, told: list, today: date) -> Optional[tuple[str, int, Optional[str]]]:
    """What this sitting's candidate should be told now — (occasion, seq,
    stamp) — given what was already `told` (its `AssessmentNotice` rows)."""
    if a.held_on is None:
        return None if told else ("start", 0, None)
    dates = sorted((n for n in told if n.kind == "date"), key=lambda n: n.seq)
    stamp = stamp_of(a)
    if a.held_on < today or (a.held_on == today and not told):
        return None             # held already, or opened on the spot
    if not dates or dates[-1].stamp != stamp:
        return ("moved" if dates else "date", len(dates), stamp)
    remind_on = a.held_on - timedelta(days=REMIND_DAYS)
    seq = a.held_on.toordinal()
    if (remind_on <= today < a.held_on and dates[-1].at.astimezone(TASHKENT).date() < remind_on
            and not any(n.kind == "remind" and n.seq == seq for n in told)):
        return ("remind", seq, stamp)
    return None


# ── who is told ──────────────────────────────────────────────────────────────

class Router:
    """The operator's chain, read once per pass."""

    def __init__(self, db: Session):
        from app.models import Cell, Manager, RoleProfile
        from app.services import turnover as tv
        self.db = db
        self.people = {p.id: p for p in db.query(RoleProfile).filter(RoleProfile.ended_on.is_(None)).all()}
        self.units = {m.id: m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()}
        self.cells = {tv.code_key(c.verifix_code): c for c in
                      db.query(Cell).filter(Cell.archived_at.is_(None)).all() if c.verifix_code}

    def _live(self, key: Optional[str]) -> bool:
        from app.identity import notice_holders
        return bool(notice_holders(self.db, key))

    def of(self, cand, code: Optional[str]) -> tuple[str, str]:
        """(audience, profile key) for one candidate; Abbos is (`none` |
        `offline`, ABBOS)."""
        from app.identity import profile_key
        from app.services import turnover as tv
        from app.services.people import fold_name
        cell = self.cells.get(tv.code_key(code)) if code else None
        leader = self.people.get(cell.leader_id) if cell else None
        unit = self.units.get(cell.manager_id) if cell else None
        own = []
        if cand.employee_id:
            own = ([profile_key(p.role, p.id) for p in self.people.values()
                    if p.vfx_employee_id == cand.employee_id]
                   + [profile_key("supervisor", m.id) for m in self.units.values()
                      if m.vfx_employee_id == cand.employee_id])
        # their own cell's leader, not tied to Verifix yet
        me = fold_name(cand.full_name)
        if leader and not leader.vfx_employee_id and fold_name(leader.name) == me:
            own.append(profile_key(leader.role, leader.id))
        for key in own:
            if self._live(key):
                return "self", key
        up = [k for k in (leader and profile_key(leader.role, leader.id),
                          unit and profile_key("supervisor", unit.id)) if k and k not in own]
        for key in up:
            if self._live(key):
                return "team", key
        return ("offline" if leader or unit else "none"), ABBOS


# ── the pass ─────────────────────────────────────────────────────────────────

def pending(db: Session, now: datetime) -> list[dict]:
    """Every sitting owing a warning, with whom to tell: open, not drawn from
    sample questions, its candidate not dismissed."""
    from app.models import (Assessment, AssessmentCandidate, AssessmentItem, AssessmentNotice,
                            AssessmentQuestion, TurnoverPerson)
    from app.services import assessment as rules
    told: dict[int, list] = {}
    for n in db.query(AssessmentNotice).all():
        told.setdefault(n.assessment_id, []).append(n)
    samples = {i for (i,) in db.query(AssessmentItem.assessment_id).join(
        AssessmentQuestion, AssessmentQuestion.id == AssessmentItem.question_id).filter(
        AssessmentQuestion.created_by == rules.SAMPLE_SOURCE).distinct().all()}
    rows = (db.query(Assessment, AssessmentCandidate, TurnoverPerson)
            .join(AssessmentCandidate, AssessmentCandidate.id == Assessment.candidate_id)
            .outerjoin(TurnoverPerson, TurnoverPerson.employee_id == AssessmentCandidate.employee_id)
            .filter(Assessment.status == "open").order_by(AssessmentCandidate.full_name).all())
    out, route = [], None
    for a, cand, person in rows:
        if a.id in samples or (person is not None and person.status == "D"):
            continue
        what = due(a, told.get(a.id, []), now.date())
        if what is None:
            continue
        route = route or Router(db)
        code = (person.code if person else None) or cand.cell_code
        audience, key = route.of(cand, code)
        out.append({"a": a, "name": cand.full_name, "where": code or cand.unit_name,
                    "occasion": what[0], "seq": what[1], "stamp": what[2],
                    "audience": audience, "key": key})
    return out


def groups(items: list[dict]) -> list[list[dict]]:
    """One message each: the same recipient, occasion, day, hour and place.
    A candidate's own message is one per sitting."""
    by: dict = {}
    for x in items:
        k = (x["key"], x["audience"], x["occasion"], x["stamp"], x["a"].id if x["audience"] == "self" else None)
        by.setdefault(k, []).append(x)
    return list(by.values())


def params_of(group: list[dict], link: str) -> dict:
    a = group[0]["a"]
    out = {"link": link}
    if a.held_on:
        out.update(date=a.held_on.isoformat(), hour=a.held_at, place=a.place)
    if group[0]["audience"] == "self":
        out["exam_position"] = a.position
        return out
    for pos in ("leader", "supervisor"):
        out[f"to_{pos}"] = "".join(
            f"\n• {x['name']}" + (f" · {x['where']}" if x["where"] else "")
            for x in group if x["a"].position == pos) or None
    return out


def _claim(db: Session, group: list[dict]) -> list[dict]:
    from app.models import AssessmentNotice
    mine = []
    for x in group:
        n = AssessmentNotice(assessment_id=x["a"].id, seq=x["seq"], stamp=x["stamp"], told=x["key"],
                             kind="date" if x["occasion"] == "moved" else x["occasion"])
        try:
            db.add(n)
            db.commit()
            mine.append({**x, "row": n.id})
        except IntegrityError:
            db.rollback()           # another worker claimed it, or the sitting is gone
    return mine


def _dm(chat: int, nkey: str, params: dict, lang: str) -> bool:
    from app.routers.staff import _mk_notif, _mk_notif_tg
    from app.telegram_bot import send_tg_notification
    title, body = _mk_notif(nkey, params, lang)
    return send_tg_notification(chat, title, body, html=_mk_notif_tg(nkey, params, lang))


def _send(db: Session, group: list[dict], link: str) -> bool:
    from app.routers.staff import _get_user_lang, notify_profile
    from app.startup import REPORT_CHAT_ABBOS
    nkey = nkey_of(group[0]["occasion"], group[0]["audience"])
    params = params_of(group, link)
    if group[0]["key"] != ABBOS:
        notify_profile(db, group[0]["key"], nkey, params)
        db.commit()
        return True
    return _dm(REPORT_CHAT_ABBOS, nkey, params, _get_user_lang(db, REPORT_CHAT_ABBOS))


def sweep(now: Optional[datetime] = None) -> dict:
    from app.database import SessionLocal
    from app.models import AssessmentNotice
    from app.services import public_education
    now = now or datetime.now(TASHKENT)
    res = {"due": 0, "sent": 0}
    if SEND_FROM is None or now.date() < SEND_FROM or now.hour not in HOURS:
        return res
    with SessionLocal() as db:
        items = pending(db, now)
        if not items:
            return res
        res["due"] = len(items)
        link = public_education.link(db)
        for group in groups(items):
            group = _claim(db, group)
            if not group:
                continue
            try:
                ok = _send(db, group, link)
            except Exception:
                db.rollback()
                log.exception("assessment notice: %s failed", group[0]["key"])
                continue
            if ok:
                res["sent"] += 1
            else:                   # Telegram refused Abbos's: the next pass tries again
                db.query(AssessmentNotice).filter(
                    AssessmentNotice.id.in_([x["row"] for x in group])).delete(synchronize_session=False)
                db.commit()
    return res


# ── the test: `/examtest` ────────────────────────────────────────────────────

def _names(db: Session, key: str) -> str:
    from app.models import Manager, RoleProfile
    if key == ABBOS:
        return "Abbos"
    role, _, ref = key.partition(":")
    who = db.get(Manager if role == "supervisor" else RoleProfile, int(ref))
    return who.name if who else key


def preview(db: Session, now: datetime) -> tuple[str, list[tuple[str, dict]]]:
    """(who would be told about whom, one real example of each text)."""
    from app.services import public_education
    link = public_education.link(db)
    gs = groups(pending(db, now))
    arrow = {"self": "o'ziga", "team": "xodimi haqida", "none": "lider ham, brigadir ham yo'q",
             "offline": "lider va brigadir botda yo'q"}
    lines = [f"🧪 Imtihon xabarlari: {len(gs)} ta xabar. Hech kimga yuborilmadi."]
    for g in sorted(gs, key=lambda g: AUDIENCES.index(g[0]["audience"])):
        lines.append(f"\n{_names(db, g[0]['key'])} ({arrow[g[0]['audience']]}):\n"
                     + "\n".join(f"• {x['name']} · {x['where'] or '—'}" for x in g))
    texts, shown = [], set()
    for g in gs:
        nkey = nkey_of(g[0]["occasion"], g[0]["audience"])
        if nkey not in shown:
            shown.add(nkey)
            texts.append((nkey, params_of(g, link)))
    # the later messages, on an invented day
    for aud in AUDIENCES:
        g = next((g for g in gs if g[0]["audience"] == aud), None)
        if g:
            base = {**params_of(g, link), "date": (now.date() + timedelta(days=REMIND_DAYS)).isoformat(),
                    "hour": "10:00", "place": "Konferens-zal"}
            texts += [(nkey_of(o, aud), base) for o in ("date", "moved", "remind") if nkey_of(o, aud) not in shown]
    return "\n".join(lines), texts


def send_test_to(chat: int, lang: str = "uz") -> None:
    """The whole preview to ONE admin."""
    from app.database import SessionLocal
    from app.telegram_bot import bot
    with SessionLocal() as db:
        table, texts = preview(db, datetime.now(TASHKENT))
    for i in range(0, len(table), 4000):
        bot.send_message(chat, table[i:i + 4000])
    for nkey, params in texts:
        _dm(chat, nkey, params, lang)


def _job() -> None:
    try:
        res = sweep()
        if res["due"]:
            log.info("assessment notice: %s sittings due, %s messages sent", res["due"], res["sent"])
    except Exception:
        log.exception("assessment notice: pass failed")


def register_jobs() -> None:
    """Every 10 minutes. Mirrored in passenger_wsgi.py."""
    try:
        from apscheduler.triggers.cron import CronTrigger
        from app.scheduler import SCHEDULER_TZ, get_scheduler
        get_scheduler().add_job(_job, trigger=CronTrigger(minute="*/10", timezone=SCHEDULER_TZ),
                                id="assessment-notice", replace_existing=True)
        log.info("assessment notice: job registered (every 10 min)")
    except Exception:
        log.exception("assessment notice: could not register the job")
