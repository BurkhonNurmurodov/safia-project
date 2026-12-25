"""
Staff (Xodimlar) — attendance editing & approval workflow.

Access:
  supervisor    → view workers, creates edit/delete requests
  shift-manager → sees requests for their shift, approves/rejects
  admin         → view/edit/delete directly, actions logged as processed requests
"""
import logging
import string
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from html import escape as _html_escape
from io import BytesIO
from typing import Annotated, List, Optional
from uuid import uuid4

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from jwt import PyJWTError as JWTError
from pydantic import BaseModel
from sqlalchemy import distinct, func, or_, and_
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app import identity
from app import test_world
from app.capability_alerts import alert_grant_use, tv, unit_name
from app.capabilities import (
    CAP_ATTENDANCE_DELETE, CAP_ATTENDANCE_EDIT, CAP_CLEANUP, CAP_DAY_REOPEN,
    CAP_DOCUMENTS_APPROVE, CAP_REQUESTS_APPROVE,
    cap_scope, capability_pages, caller_denied_pages, has_cap, is_admin_or, page_admin,
    page_scope_is_all, profile_unit_ids, scope_is_all, tab_cap,
)
from app.config import settings
from app.database import get_db
from app.notify_ctx import notifications_suppressed
from app.permissions import get_page_access, role_can_access, require_page
from app.translit import transliterate, transliterate_text
from app.models import (
    Admin, Attendance, Cell, DayApproval, EditRequest, ExchangeTask, HrDocument,
    HrDocumentHistory, Manager, Notification, RoleProfile, TelegramUser,
    TelegramUserRole,
)
from app.services import assessment_notice, factory_scope
from app.services import action_log, close_window, live_day, shift_scope
from app.services.day_state import confirmed_pairs, day_state
from app.xlsx_delivery import deliver_xlsx

def _plant_today() -> date:
    """Today on the plant's wall clock (Tashkent) — never the box's zone."""
    from app.services import verifix_live
    return verifix_live.now_local().date()


router = APIRouter(prefix="/api/staff", tags=["staff"])

logger = logging.getLogger(__name__)

_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/webapp")

STAFF_ROLES = {"admin", "supervisor", "shift-manager"}


# "Which units does this shift-manager cover" is services/shift_scope.py and
# nothing else — shift AND plant, in one place. The six sites below used to
# spell it as `Manager.shift == _sm_shift(...)`, which reached the same shift in
# every factory; see that module's docstring.

# The ONLY job titles a Role Change document may name, in the order the picker
# lists them (the operator, 2026-11-05: «only 4 options should be there»).
# «Снабженец» is the title the floor calls «Мицу» (its English label, see
# startup.SNABJENETS_EN). Every other title the attendance files carry — a
# composite such as «Лидер/крем-тесто» or «Грузчик/Снабженец», «Фасовщик»,
# «Бригадир», an office job — still imports and shows everywhere else (the
# staff filter, the tables); it is only never a role-change TARGET.
ROLE_CHANGE_TARGETS = ("Лидер", "Снабженец", "Кондитер", "Пекарь")


def _fold_title(job_title: str) -> str:
    return " ".join((job_title or "").split()).casefold()


_TARGET_FOLDS = frozenset(_fold_title(t) for t in ROLE_CHANGE_TARGETS)


def is_assignable_target_role(job_title: str) -> bool:
    """True if `job_title` may be selected as the target of a Role Change
    document — one of `ROLE_CHANGE_TARGETS`, case and spacing aside."""
    return _fold_title(job_title) in _TARGET_FOLDS


def role_change_targets(job_titles) -> list:
    """The picker's list: all four targets, always, each in the spelling the
    attendance files carry where one folds to it, else the canonical one."""
    filed = {}
    for j in job_titles:
        filed.setdefault(_fold_title(j), j)
    return [filed.get(_fold_title(t), t) for t in ROLE_CHANGE_TARGETS]


# ── Auth helpers ───────────────────────────────────────────────────────────────

def _get_caller(token: Annotated[str, Depends(_oauth2)]):
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")


def _require_staff(caller=Depends(_get_caller), db: Session = Depends(get_db)):
    # Staff endpoints back both the Staff and Daily pages; allow the caller if
    # their role may access either page (admin always passes) — or if a personal
    # capability grant unlocks one of them, so a granted approver can reach the
    # queue they were given without opening /staff for their whole role.
    if not role_can_access(caller.get("role"), ["staff", "daily"], get_page_access(db),
                           capability_pages(db, caller), caller_denied_pages(db, caller)):
        raise HTTPException(status_code=403, detail="Access denied")
    return caller


def _cap_covers_unit(caller, db: Session, capability: str, manager_id: int | None) -> bool:
    """True if the caller may perform an otherwise admin-only action on one
    unit — as a real admin, or through a capability grant that reaches it.

    "all" reaches every unit; "own" only the units the profile's normal row
    scoping already covers (see ``_caller_unit_ids``)."""
    if caller.get("role") == "admin":
        return True
    scope = cap_scope(db, caller, capability)
    if scope is None:
        return False
    if scope == "all":
        return True
    units = _caller_unit_ids(caller, db)
    return units is None or manager_id in units


def _require_cap_over_unit(caller, db: Session, capability: str, manager_id: int | None) -> None:
    """``_cap_covers_unit`` as a guard. Keeps the original 403 wording so a
    caller with no grant sees exactly what they saw before."""
    if not _cap_covers_unit(caller, db, capability, manager_id):
        raise HTTPException(status_code=403, detail="Admin only")


# ── Notification helpers ───────────────────────────────────────────────────────

_MONTHS = {
    "uz": ["yanvar","fevral","mart","aprel","may","iyun","iyul","avgust","sentabr","oktabr","noyabr","dekabr"],
    "uz_cyrl": ["январ","феврал","март","апрел","май","июн","июл","август","сентабр","октабр","ноябр","декабр"],
    "ru": ["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"],
    "en": ["January","February","March","April","May","June","July","August","September","October","November","December"],
}

# «Tibbiy ko'rik» at the start of a shift (services/med_notice.py), the same
# for a leader and a brigadir: the bell keeps the counts and the cells, the DM
# carries the names. A group nobody is in is None, and its row drops.
_MED_CHECK_STRINGS: dict[str, tuple[str, str]] = {
    "uz": ("Tibbiy ko'rik — {n} xodim",
           "🔴 Ko'rigi tugagan, lekin ishda: {red}\n"
           "🟠 Muddat o'tdi — bugun borsin: {late}\n"
           "🟡 Yaqin kunlarda borsin: {soon}\n"
           "🏭 Yacheykalar: {cells}\n"
           "📅 {date}"),
    "uz_cyrl": ("Тиббий кўрик — {n} ходим",
                "🔴 Кўриги тугаган, лекин ишда: {red}\n"
                "🟠 Муддат ўтди — бугун борсин: {late}\n"
                "🟡 Яқин кунларда борсин: {soon}\n"
                "🏭 Ячейкалар: {cells}\n"
                "📅 {date}"),
    "ru": ("Медосмотр — {n} сотр.",
           "🔴 Осмотр истёк, но на работе: {red}\n"
           "🟠 Срок прошёл — сегодня: {late}\n"
           "🟡 В ближайшие дни: {soon}\n"
           "🏭 Ячейки: {cells}\n"
           "📅 {date}"),
    "en": ("Medical check — {n} workers",
           "🔴 Check expired, but at work: {red}\n"
           "🟠 Deadline passed — go today: {late}\n"
           "🟡 In the next few days: {soon}\n"
           "🏭 Cells: {cells}\n"
           "📅 {date}"),
}

# The guest's daily «Tibbiy ko'rik» message (services/med_notice.py, 09:00): the
# counts alone, worded for a bell read later in the day — «this morning», never
# «now». `floor` None = the morning's attendance was not read, and its row drops.
_MED_CHECK_GUEST_STRINGS: dict[str, tuple[str, str]] = {
    "uz": ("Tibbiy ko'rik — kunlik hisobot",
           "🔴 Ertalab ishda edi, ko'rigi yaroqsiz: {floor}\n"
           "🔴 Ko'rigi yaroqsiz, jami: {red}\n"
           "🟠 Muddat o'tdi — bugun borsin: {late}\n"
           "🟡 Yaqin kunlarda borsin: {soon}\n"
           "📅 {date}"),
    "uz_cyrl": ("Тиббий кўрик — кунлик ҳисобот",
                "🔴 Эрталаб ишда эди, кўриги яроқсиз: {floor}\n"
                "🔴 Кўриги яроқсиз, жами: {red}\n"
                "🟠 Муддат ўтди — бугун борсин: {late}\n"
                "🟡 Яқин кунларда борсин: {soon}\n"
                "📅 {date}"),
    "ru": ("Медосмотр — отчёт за день",
           "🔴 Утром на работе с истёкшим осмотром: {floor}\n"
           "🔴 Осмотр истёк, всего: {red}\n"
           "🟠 Срок прошёл — сегодня: {late}\n"
           "🟡 В ближайшие дни: {soon}\n"
           "📅 {date}"),
    "en": ("Medical check — daily report",
           "🔴 At work this morning with an expired check: {floor}\n"
           "🔴 Expired, total: {red}\n"
           "🟠 Deadline passed — go today: {late}\n"
           "🟡 In the next few days: {soon}\n"
           "📅 {date}"),
}

_NOTIF_STRINGS: dict[str, dict[str, tuple[str, str]]] = {
    # A unit changed brigadir (2026-10-24, services/brigadir_change_oct24): to
    # the unit's leaders (`unit` = the unit's OLD name, i.e. the brigadir who
    # left; `name` = the brigadir now) and to the brigadir themself.
    "brigadir_changed": {
        "uz": ("Brigadiringiz o'zgardi",
               "«{unit}» bo'linmasining brigadiri {date} dan boshlab {name}. Bo'linma endi uning nomi bilan "
               "yuritiladi; chek-list, isbotlar va murojaatlar unga boradi."),
        "uz_cyrl": ("Бригадирингиз ўзгарди",
                    "«{unit}» бўлинмасининг бригадири {date} дан бошлаб {name}. Бўлинма энди унинг номи билан "
                    "юритилади; чек-лист, исботлар ва мурожаатлар унга боради."),
        "ru": ("Ваш бригадир изменился",
               "Бригадиром участка «{unit}» с {date} является {name}. Участок теперь носит это имя; "
               "чек-лист, подтверждения и обращения идут к нему."),
        "en": ("Your brigadir has changed",
               "From {date} the brigadir of «{unit}» is {name}. The unit now carries that name; "
               "the checklist, proofs and appeals go to them."),
    },
    "brigadir_appointed": {
        "uz": ("Siz brigadir etib belgilandingiz",
               "{date} dan boshlab siz «{unit}» bo'linmasining brigadirisiz. Platformada bo'linma endi «{name}» "
               "deb nomlanadi: liderlar, davomat, chek-list va hisobotlar sizga ko'rinadi."),
        "uz_cyrl": ("Сиз бригадир этиб белгиландингиз",
                    "{date} дан бошлаб сиз «{unit}» бўлинмасининг бригадирисиз. Платформада бўлинма энди «{name}» "
                    "деб номланади: лидерлар, давомат, чек-лист ва ҳисоботлар сизга кўринади."),
        "ru": ("Вы назначены бригадиром",
               "С {date} вы бригадир участка «{unit}». На платформе участок теперь называется «{name}»: "
               "лидеры, посещаемость, чек-лист и отчёты видны вам."),
        "en": ("You are now the brigadir",
               "From {date} you are the brigadir of «{unit}». On the platform the unit is now called «{name}»: "
               "its leaders, attendance, checklist and reports are yours."),
    },
    # A unit joined another (2026-11-02, services/unit_merge_nov02): to the
    # brigadir who takes the cell (`leader` = its leader; `concerns` / `docs` =
    # the numbers handed over, rows dropped when blank) and to the brigadir who
    # stays the cell's leader (`unit` = the unit it joined, `name` = his own
    # unit's name, now archived).
    "cell_unit_merged": {
        "uz": ("Bo'linmangizga yacheyka qo'shildi",
               "{date} dan boshlab {cell} yacheyka (lider {leader}) sizning bo'linmangizda. Bugungi kunni "
               "uning xodimlari bilan birga siz yopasiz; davomat, xodim almashinuvi, «Ish grafigi», "
               "kutishlar va pozitsiyalar endi sizniki.\n"
               "📌 Sizga o'tdi — xavotir: {concerns}\n"
               "📝 Sizga o'tdi — so'rov: {docs}"),
        "uz_cyrl": ("Бўлинмангизга ячейка қўшилди",
                    "{date} дан бошлаб {cell} ячейка (лидер {leader}) сизнинг бўлинмангизда. Бугунги кунни "
                    "унинг ходимлари билан бирга сиз ёпасиз; давомат, ходим алмашинуви, «Иш графиги», "
                    "кутишлар ва позициялар энди сизники.\n"
                    "📌 Сизга ўтди — хавотир: {concerns}\n"
                    "📝 Сизга ўтди — сўров: {docs}"),
        "ru": ("К вашему участку добавлена ячейка",
               "С {date} ячейка {cell} (лидер {leader}) входит в ваш участок. Сегодняшний день вместе с её "
               "работниками закрываете вы; посещаемость, перемещения, «График работы», простои и позиции "
               "теперь ваши.\n"
               "📌 Передано вам — обращение: {concerns}\n"
               "📝 Передано вам — заявка: {docs}"),
        "en": ("A cell has joined your unit",
               "From {date} cell {cell} (leader {leader}) is part of your unit. You close today's day with "
               "its workers too; its attendance, transfers, «Work schedule», idle time and positions are "
               "now yours.\n"
               "📌 Handed to you — concern: {concerns}\n"
               "📝 Handed to you — request: {docs}"),
    },
    "cell_unit_merged_leader": {
        "uz": ("Brigadirlik vazifangiz yakunlandi",
               "{date} dan boshlab {cell} yacheyka {unit} bo'linmasida, siz esa uning lideri bo'lib qolasiz: "
               "chek-list, reja, fakt va odam soni avvalgidek sizda. «{name}» bo'linmasi arxivlandi, "
               "bugungi kunni {unit} yopadi.\n"
               "Telegram ilovasini to'liq yopib, qayta oching — shundan keyin u sizni lider sifatida ochadi."),
        "uz_cyrl": ("Бригадирлик вазифангиз якунланди",
                    "{date} дан бошлаб {cell} ячейка {unit} бўлинмасида, сиз эса унинг лидери бўлиб "
                    "қоласиз: чек-лист, режа, факт ва одам сони аввалгидек сизда. «{name}» бўлинмаси "
                    "архивланди, бугунги кунни {unit} ёпади.\n"
                    "Телеграм иловасини тўлиқ ёпиб, қайта очинг — шундан кейин у сизни лидер сифатида "
                    "очади."),
        "ru": ("Ваша роль бригадира завершена",
               "С {date} ячейка {cell} входит в участок {unit}, а вы остаётесь её лидером: чек-лист, план, "
               "факт и число людей по-прежнему ваши. Участок «{name}» архивирован, сегодняшний день "
               "закрывает {unit}.\n"
               "Полностью закройте приложение в Telegram и откройте снова — после этого оно откроется для "
               "вас как для лидера."),
        "en": ("Your brigadir role has ended",
               "From {date} cell {cell} is part of {unit}'s unit, and you stay its leader: the checklist, "
               "plan, fact and headcount are yours as before. The unit «{name}» is archived; {unit} "
               "closes today's day.\n"
               "Close the Telegram app completely and open it again — it will then open for you as a "
               "leader."),
    },
    # The settings dialog's «Sinov xabari» (routers/push.py): a row to the
    # person themself, proving the Android app's phone notifications work.
    "push_test": {
        "uz": ("Sinov bildirishnomasi",
               "Bildirishnomalar telefoningizga yetib kelmoqda."),
        "uz_cyrl": ("Синов билдиришномаси",
                    "Билдиришномалар телефонингизга етиб келмоқда."),
        "ru": ("Тестовое уведомление",
               "Уведомления приходят на ваш телефон."),
        "en": ("Test notification",
               "Notifications are reaching your phone."),
    },
    # «Imtihon» — the dashboard exam (services/exam.py). Addressed to the
    # leader's PROFILE; the unit result goes to the brigadir's.
    "exam_assigned": {
        "uz": ("Sizga imtihon tayinlandi",
               "🎓 Dashboard bo'yicha imtihon\n⏳ Muddat: {deadline}\n«{note}»"),
        "uz_cyrl": ("Сизга имтиҳон тайинланди",
                    "🎓 Дашборд бўйича имтиҳон\n⏳ Муддат: {deadline}\n«{note}»"),
        "ru": ("Вам назначен экзамен",
               "🎓 Экзамен по дашборду\n⏳ Срок: {deadline}\n«{note}»"),
        "en": ("An exam has been assigned to you",
               "🎓 The dashboard exam\n⏳ Deadline: {deadline}\n«{note}»"),
    },
    # «Uskunalar tozaligi» (2026-12-09): a round's window opened / ends in
    # 30 minutes and these machines are not sent yet (equipment_clean_rounds.remind).
    "equipment_round_open": {
        "uz": ("{round}-raund boshlandi: {n} ta uskuna",
               "📷 Uskunalar tozaligi · {t1}–{t2}\n{machines}"),
        "uz_cyrl": ("{round}-раунд бошланди: {n} та ускуна",
                    "📷 Ускуналар тозалиги · {t1}–{t2}\n{machines}"),
        "ru": ("Раунд {round} начался: {n} ед. оборудования",
               "📷 Чистота оборудования · {t1}–{t2}\n{machines}"),
        "en": ("Round {round} is open: {n} machines",
               "📷 Equipment cleanliness · {t1}–{t2}\n{machines}"),
    },
    "equipment_round_due": {
        "uz": ("{round}-raund {t2} da tugaydi — {n} ta uskuna yuborilmagan",
               "📷 Uskunalar tozaligi · {t1}–{t2}\n{machines}"),
        "uz_cyrl": ("{round}-раунд {t2} да тугайди — {n} та ускуна юборилмаган",
                    "📷 Ускуналар тозалиги · {t1}–{t2}\n{machines}"),
        "ru": ("Раунд {round} заканчивается в {t2} — не отправлено: {n}",
               "📷 Чистота оборудования · {t1}–{t2}\n{machines}"),
        "en": ("Round {round} ends at {t2} — {n} machines not sent",
               "📷 Equipment cleanliness · {t1}–{t2}\n{machines}"),
    },
    # «Uskunalar tozaligi» in the bot's chat (2026-12-12): the AI's answer to a
    # sending (equipment_clean_chat.notify_verdict). `reason` is the AI's own
    # sentence in the reader's language (`reasons` → _notif_values); blank, its
    # row drops out.
    "equipment_dirty": {
        "uz": ("Iflos: {machine}",
               "🔁 {round}-raund — tozalab, {n} ta yangi rasm yuboring\n«{reason}»"),
        "uz_cyrl": ("Ифлос: {machine}",
                    "🔁 {round}-раунд — тозалаб, {n} та янги расм юборинг\n«{reason}»"),
        "ru": ("Грязно: {machine}",
               "🔁 Раунд {round} — очистите и отправьте {n} новых фото\n«{reason}»"),
        "en": ("Dirty: {machine}",
               "🔁 Round {round} — clean it and send {n} new photos\n«{reason}»"),
    },
    "equipment_unclear": {
        "uz": ("Noaniq: {machine}",
               "🔁 {round}-raund — uskuna aniq ko'rinadigan qilib, yorug'da qayta suratga oling\n«{reason}»"),
        "uz_cyrl": ("Ноаниқ: {machine}",
                    "🔁 {round}-раунд — ускуна аниқ кўринадиган қилиб, ёруғда қайта суратга олинг\n«{reason}»"),
        "ru": ("Неясно: {machine}",
               "🔁 Раунд {round} — переснимите при хорошем свете, оборудование должно быть чётко видно\n«{reason}»"),
        "en": ("Unclear: {machine}",
               "🔁 Round {round} — shoot again in good light, with the equipment clearly seen\n«{reason}»"),
    },
    # 2026-12-16: the photos show ANOTHER machine than its setup photos.
    "equipment_other": {
        "uz": ("Boshqa uskuna: {machine}",
               "🔁 {round}-raund — aynan shu uskunani suratga oling, {n} ta yangi rasm\n«{reason}»"),
        "uz_cyrl": ("Бошқа ускуна: {machine}",
                    "🔁 {round}-раунд — айнан шу ускунани суратга олинг, {n} та янги расм\n«{reason}»"),
        "ru": ("Другое оборудование: {machine}",
               "🔁 Раунд {round} — снимите именно это оборудование, {n} новых фото\n«{reason}»"),
        "en": ("Another machine: {machine}",
               "🔁 Round {round} — photograph this very machine, {n} new photos\n«{reason}»"),
    },
    # «Sozlash» (2026-12-16): the AI's answer on a machine's setup photos, to
    # the Automation Specialist who shot them (equipment_setup._tell).
    "equipment_setup_ok": {
        "uz": ("Uskuna sozlandi: {machine}",
               "✅ Toza va iflos holatdagi namuna rasmlari qabul qilindi — mas'ul shaxslar endi rasm yuboradi"),
        "uz_cyrl": ("Ускуна созланди: {machine}",
                    "✅ Тоза ва ифлос ҳолатдаги намуна расмлари қабул қилинди — масъул шахслар энди расм юборади"),
        "ru": ("Оборудование настроено: {machine}",
               "✅ Фото-образцы чистого и грязного состояния приняты — теперь ответственные отправляют фото"),
        "en": ("Machine set up: {machine}",
               "✅ The clean and unclean setup photos are accepted — its responsible people now send photos"),
    },
    # one set accepted, the other still missing (the setup became two sets the
    # same evening): what to shoot next
    "equipment_setup_clean_ok": {
        "uz": ("Toza holat rasmlari qabul qilindi: {machine}",
               "✅ Endi uskuna toza bo'lmaganda — tozalashdan oldin — 3 ta rasm oling"),
        "uz_cyrl": ("Тоза ҳолат расмлари қабул қилинди: {machine}",
                    "✅ Энди ускуна тоза бўлмаганда — тозалашдан олдин — 3 та расм олинг"),
        "ru": ("Фото чистого состояния приняты: {machine}",
               "✅ Теперь снимите 3 фото оборудования до мойки — в грязном состоянии"),
        "en": ("Clean photos accepted: {machine}",
               "✅ Now take 3 photos of the machine before its cleaning, when it is not clean"),
    },
    "equipment_setup_dirty_ok": {
        "uz": ("Iflos holat rasmlari qabul qilindi: {machine}",
               "✅ Endi uskunani tozalab, 3 ta rasm oling"),
        "uz_cyrl": ("Ифлос ҳолат расмлари қабул қилинди: {machine}",
                    "✅ Энди ускунани тозалаб, 3 та расм олинг"),
        "ru": ("Фото грязного состояния приняты: {machine}",
               "✅ Теперь вымойте оборудование и снимите 3 фото"),
        "en": ("Unclean photos accepted: {machine}",
               "✅ Now clean the machine and take 3 photos of it"),
    },
    "equipment_setup_dirty_rejected": {
        "uz": ("Iflos holat rasmlari qaytarildi: {machine}",
               "🔁 Uskuna toza bo'lmagan holatda 3 ta rasmni qayta oling\n«{reason}»"),
        "uz_cyrl": ("Ифлос ҳолат расмлари қайтарилди: {machine}",
                    "🔁 Ускуна тоза бўлмаган ҳолатда 3 та расмни қайта олинг\n«{reason}»"),
        "ru": ("Фото грязного состояния не приняты: {machine}",
               "🔁 Снимите 3 фото оборудования до мойки заново\n«{reason}»"),
        "en": ("Unclean photos sent back: {machine}",
               "🔁 Take 3 photos of the machine before its cleaning again\n«{reason}»"),
    },
    "equipment_setup_rejected": {
        "uz": ("Namuna rasmlari qaytarildi: {machine}",
               "🔁 Toza uskunaning 3 ta rasmini qayta oling\n«{reason}»"),
        "uz_cyrl": ("Намуна расмлари қайтарилди: {machine}",
                    "🔁 Тоза ускунанинг 3 та расмини қайта олинг\n«{reason}»"),
        "ru": ("Фото-образцы не приняты: {machine}",
               "🔁 Снимите 3 фото чистого оборудования заново\n«{reason}»"),
        "en": ("Setup photos sent back: {machine}",
               "🔁 Take 3 photos of the clean machine again\n«{reason}»"),
    },
    "equipment_setup_failed": {
        "uz": ("AI tekshira olmadi: {machine}",
               "🔁 Namuna rasmlarini qayta yuboring"),
        "uz_cyrl": ("AI текшира олмади: {machine}",
                    "🔁 Намуна расмларини қайта юборинг"),
        "ru": ("ИИ не смог проверить: {machine}",
               "🔁 Отправьте фото-образцы ещё раз"),
        "en": ("The AI could not check: {machine}",
               "🔁 Send the setup photos again"),
    },
    "equipment_ai_failed": {
        "uz": ("AI tekshira olmadi: {machine}",
               "🔁 {round}-raund — rasmlarni qayta yuboring"),
        "uz_cyrl": ("AI текшира олмади: {machine}",
                    "🔁 {round}-раунд — расмларни қайта юборинг"),
        "ru": ("ИИ не смог проверить: {machine}",
               "🔁 Раунд {round} — отправьте фото ещё раз"),
        "en": ("The AI could not check: {machine}",
               "🔁 Round {round} — send the photos again"),
    },
    "equipment_round_clean": {
        "uz": ("{round}-raund tayyor: {n} ta uskuna toza",
               "📷 Uskunalar tozaligi · {shift}-smena"),
        "uz_cyrl": ("{round}-раунд тайёр: {n} та ускуна тоза",
                    "📷 Ускуналар тозалиги · {shift}-смена"),
        "ru": ("Раунд {round} готов: чисто — {n} ед. оборудования",
               "📷 Чистота оборудования · смена {shift}"),
        "en": ("Round {round} is done: {n} machines clean",
               "📷 Equipment cleanliness · shift {shift}"),
    },
    "exam_due_soon": {
        "uz": ("Imtihon muddati ertaga tugaydi",
               "🎓 Dashboard imtihoni\n⏳ Muddat: {deadline}\n📋 Qolgan vazifalar: {left}"),
        "uz_cyrl": ("Имтиҳон муддати эртага тугайди",
                    "🎓 Дашборд имтиҳони\n⏳ Муддат: {deadline}\n📋 Қолган вазифалар: {left}"),
        "ru": ("Срок экзамена истекает завтра",
               "🎓 Экзамен по дашборду\n⏳ Срок: {deadline}\n📋 Осталось задач: {left}"),
        "en": ("Your exam is due tomorrow",
               "🎓 The dashboard exam\n⏳ Deadline: {deadline}\n📋 Tasks left: {left}"),
    },
    "exam_result": {
        "uz": ("Imtihon natijasi: {score}%",
               "🎓 Dashboard imtihoni yakunlandi\n🎯 Natija: {score}% (o'tish balli {pass_mark}%)"),
        "uz_cyrl": ("Имтиҳон натижаси: {score}%",
                    "🎓 Дашборд имтиҳони якунланди\n🎯 Натижа: {score}% (ўтиш балли {pass_mark}%)"),
        "ru": ("Результат экзамена: {score}%",
               "🎓 Экзамен по дашборду завершён\n🎯 Результат: {score}% (проходной балл {pass_mark}%)"),
        "en": ("Exam result: {score}%",
               "🎓 The dashboard exam is finished\n🎯 Score: {score}% (pass mark {pass_mark}%)"),
    },
    "exam_unit_result": {
        "uz": ("Lider imtihonni topshirdi: {score}%",
               "🎓 {leader_name}\n🎯 Natija: {score}% (o'tish balli {pass_mark}%)"),
        "uz_cyrl": ("Лидер имтиҳонни топширди: {score}%",
                    "🎓 {leader_name}\n🎯 Натижа: {score}% (ўтиш балли {pass_mark}%)"),
        "ru": ("Лидер сдал экзамен: {score}%",
               "🎓 {leader_name}\n🎯 Результат: {score}% (проходной балл {pass_mark}%)"),
        "en": ("A leader took the exam: {score}%",
               "🎓 {leader_name}\n🎯 Score: {score}% (pass mark {pass_mark}%)"),
    },
    # «Ta'lim» — a video lesson was published to this profile (routers/education.py).
    # Addressed to the PROFILE, so a lesson assigned to a post reaches whoever
    # holds it and waits in the bell for a post nobody has claimed yet.
    "education_lesson_new": {
        "uz": ("Yangi video dars",
               "🎓 Dars: {title}\n"
               "👤 Qo'shdi: {author}\n"
               "▶️ Manba: {provider}\n"
               "«{excerpt}»"),
        "uz_cyrl": ("Янги видео дарс",
                    "🎓 Дарс: {title}\n"
                    "👤 Қўшди: {author}\n"
                    "▶️ Манба: {provider}\n"
                    "«{excerpt}»"),
        "ru": ("Новый видеоурок",
               "🎓 Урок: {title}\n"
               "👤 Добавил(а): {author}\n"
               "▶️ Источник: {provider}\n"
               "«{excerpt}»"),
        "en": ("New video lesson",
               "🎓 Lesson: {title}\n"
               "👤 Added by: {author}\n"
               "▶️ Source: {provider}\n"
               "«{excerpt}»"),
    },
    "med_check_leader": _MED_CHECK_STRINGS,
    "med_check_unit": _MED_CHECK_STRINGS,
    "med_check_guest": _MED_CHECK_GUEST_STRINGS,
    # «Nomzodlarni baholash»: the candidates' exam warnings
    **assessment_notice.strings(),
    "day_closed": {
        "uz": ("Kun yopildi", "Sana: {date} | Yopdi: {closer_name}"),
        "uz_cyrl": ("Кун ёпилди", "Сана: {date} | Ёпди: {closer_name}"),
        "ru": ("День закрыт", "Дата: {date} | Закрыл(а): {closer_name}"),
        "en": ("Day closed", "Date: {date} | Closed by: {closer_name}"),
    },
    # A live day of «Verifix to'g'irlash» (services/verifix_live):
    # told once per unit-day when everybody who came has left — the day is
    # closed by hand, never by itself.
    "live_all_left": {
        "uz": ("Kelganlarning hammasi ishdan ketdi", "Sana: {date} | Kelganlar: {came} | Oxirgi ketgan: {last_out}\nChiqish belgisi yo'q: {missing}\nTasdiq kutayotgan o'zgarishlar: {pending}\nKunni yopish mumkin."),
        "uz_cyrl": ("Келганларнинг ҳаммаси ишдан кетди", "Сана: {date} | Келганлар: {came} | Охирги кетган: {last_out}\nЧиқиш белгиси йўқ: {missing}\nТасдиқ кутаётган ўзгаришлар: {pending}\nКунни ёпиш мумкин."),
        "ru": ("Все пришедшие ушли с работы", "Дата: {date} | Пришли: {came} | Последний ушёл: {last_out}\nНет отметки ухода: {missing}\nИзменений ждут подтверждения: {pending}\nДень можно закрыть."),
        "en": ("Everybody who came has left", "Date: {date} | Came: {came} | Last left: {last_out}\nNo check-out: {missing}\nChanges awaiting approval: {pending}\nThe day can be closed."),
    },
    # /staff's live days (live_day.LIVE_FROM, the operator's ruling 18 of
    # 2026-10-06). `{no_people}` is the date when nobody typed «Bugungi fakt»
    # (blank otherwise, which drops the line): the close copies attendance and
    # never the typed people, so such a unit's load stays blank (ruling 20).
    "live_all_left_staff": {
        "uz": ("Kelganlarning hammasi ishdan ketdi", "Sana: {date} | Kelganlar: {came} | Oxirgi ketgan: {last_out}\nChiqish belgisi yo'q: {missing}\nTasdiq kutayotgan o'zgarishlar: {pending}\n«Bugungi fakt» kiritilmagan ({no_people}) — kun yopilsa ham zagruzka bo'sh qoladi.\nKunni «Verifix to'g'irlash»da yoping — yopilishi bilan zagruzka hisoblanadi."),
        "uz_cyrl": ("Келганларнинг ҳаммаси ишдан кетди", "Сана: {date} | Келганлар: {came} | Охирги кетган: {last_out}\nЧиқиш белгиси йўқ: {missing}\nТасдиқ кутаётган ўзгаришлар: {pending}\n«Бугунги факт» киритилмаган ({no_people}) — кун ёпилса ҳам загрузка бўш қолади.\nКунни «Verifix тўғирлаш»да ёпинг — ёпилиши билан загрузка ҳисобланади."),
        "ru": ("Все пришедшие ушли с работы", "Дата: {date} | Пришли: {came} | Последний ушёл: {last_out}\nНет отметки ухода: {missing}\nИзменений ждут подтверждения: {pending}\n«Bugungi fakt» не заполнен ({no_people}) — загрузка останется пустой и после закрытия.\nЗакройте день в «Verifix to'g'irlash» — загрузка посчитается сразу."),
        "en": ("Everybody who came has left", "Date: {date} | Came: {came} | Last left: {last_out}\nNo check-out: {missing}\nChanges awaiting approval: {pending}\n«Bugungi fakt» not typed ({no_people}) — the load stays blank even once the day is closed.\nClose the day on «Verifix to'g'irlash» — the load is counted at once."),
    },
    # …the same notice when everybody left BEFORE the brigadir's close clock
    # (`close_window`, the operator's rule of 2026-10-22): it still goes at
    # once, and says from when the day can be closed.
    "live_all_left_staff_early": {
        "uz": ("Kelganlarning hammasi ishdan ketdi", "Sana: {date} | Kelganlar: {came} | Oxirgi ketgan: {last_out}\nChiqish belgisi yo'q: {missing}\nTasdiq kutayotgan o'zgarishlar: {pending}\n«Bugungi fakt» kiritilmagan ({no_people}) — kun yopilsa ham zagruzka bo'sh qoladi.\nKunni {close_from} dan keyin «Verifix to'g'irlash»da yoping — yopilishi bilan zagruzka hisoblanadi."),
        "uz_cyrl": ("Келганларнинг ҳаммаси ишдан кетди", "Сана: {date} | Келганлар: {came} | Охирги кетган: {last_out}\nЧиқиш белгиси йўқ: {missing}\nТасдиқ кутаётган ўзгаришлар: {pending}\n«Бугунги факт» киритилмаган ({no_people}) — кун ёпилса ҳам загрузка бўш қолади.\nКунни {close_from} дан кейин «Verifix тўғирлаш»да ёпинг — ёпилиши билан загрузка ҳисобланади."),
        "ru": ("Все пришедшие ушли с работы", "Дата: {date} | Пришли: {came} | Последний ушёл: {last_out}\nНет отметки ухода: {missing}\nИзменений ждут подтверждения: {pending}\n«Bugungi fakt» не заполнен ({no_people}) — загрузка останется пустой и после закрытия.\nЗакройте день в «Verifix to'g'irlash» после {close_from} — загрузка посчитается сразу."),
        "en": ("Everybody who came has left", "Date: {date} | Came: {came} | Last left: {last_out}\nNo check-out: {missing}\nChanges awaiting approval: {pending}\n«Bugungi fakt» not typed ({no_people}) — the load stays blank even once the day is closed.\nClose the day on «Verifix to'g'irlash» after {close_from} — the load is counted at once."),
    },
    "live_list_open": {
        "uz": ("Bugungi davomat jonli", "Sana: {date} | Kelganlar: {came}\nAlmashinuv va yacheykalar shu kunning o'zida «Verifix to'g'irlash» sahifasida — ertangi faylni kutish shart emas."),
        "uz_cyrl": ("Бугунги давомат жонли", "Сана: {date} | Келганлар: {came}\nАлмашинув ва ячейкалар шу куннинг ўзида «Verifix тўғирлаш» саҳифасида — эртанги файлни кутиш шарт эмас."),
        "ru": ("Сегодняшняя посещаемость — вживую", "Дата: {date} | Пришли: {came}\nОбмен и ячейки — в тот же день на «Verifix to'g'irlash», файла на завтра ждать не нужно."),
        "en": ("Today's attendance is live", "Date: {date} | Came: {came}\nExchanges and cells are made the same day on «Verifix to'g'irlash» — no waiting for tomorrow's file."),
    },
    "live_day_still_open": {
        "uz": ("Kun yopilmagan", "Sana: {date} | Brigada: {unit}\nKeyingi smena boshlandi. Kunni «Verifix to'g'irlash»da yoping — shundan keyin zagruzka hisoblanadi."),
        "uz_cyrl": ("Кун ёпилмаган", "Сана: {date} | Бригада: {unit}\nКейинги смена бошланди. Кунни «Verifix тўғирлаш»да ёпинг — шундан кейин загрузка ҳисобланади."),
        "ru": ("День не закрыт", "Дата: {date} | Бригада: {unit}\nСледующая смена началась. Закройте день в «Verifix to'g'irlash» — после этого посчитается загрузка."),
        "en": ("The day is not closed", "Date: {date} | Brigade: {unit}\nThe next shift has begun. Close the day on «Verifix to'g'irlash» — the load is counted after that."),
    },
    "live_shift_summary": {
        "uz": ("Smena {shift} · {date}: {closed} / {total} brigada kunni yopdi", "Yopilmagan: {open_units}"),
        "uz_cyrl": ("Смена {shift} · {date}: {closed} / {total} бригада кунни ёпди", "Ёпилмаган: {open_units}"),
        "ru": ("Смена {shift} · {date}: день закрыли {closed} из {total} бригад", "Не закрыли: {open_units}"),
        "en": ("Shift {shift} · {date}: {closed} of {total} brigades closed the day", "Not closed: {open_units}"),
    },
    # ── a live day of «Verifix to'g'irlash» (routers/staff_live) ────────────────
    # /staff's documents, deletions and day close over the live Verifix read.
    # Own keys, each title marked «Verifix» (it was «Jonli», which named no
    # place — the operator, 2026-10-07), so a live-day document is never read
    # as one of the file register's. Sent only to people who can open /staff. `{time}` is
    # the exchange's clock («14:30» or «14:30–16:00»); blank for a whole-day
    # move, which drops the line.
    "live_exchange_created": {
        "uz": ("Verifix · {actor_name} xodim almashinuvi yaratdi", "{count} xodim → {target} | Sana: {date}\nVaqt: {time}"),
        "uz_cyrl": ("Verifix · {actor_name} ходим алмашинуви яратди", "{count} ходим → {target} | Сана: {date}\nВақт: {time}"),
        "ru": ("Verifix · новый обмен сотрудниками от {actor_name}", "{count} сотр. → {target} | Дата: {date}\nВремя: {time}"),
        "en": ("Verifix · new worker exchange from {actor_name}", "{count} worker(s) → {target} | Date: {date}\nTime: {time}"),
    },
    "live_exchange_approved": {
        "uz": ("Verifix · xodim almashinuvi tasdiqlandi", "{count} xodim → {target} | Sana: {date}\nVaqt: {time}"),
        "uz_cyrl": ("Verifix · ходим алмашинуви тасдиқланди", "{count} ходим → {target} | Сана: {date}\nВақт: {time}"),
        "ru": ("Verifix · обмен сотрудниками одобрен", "{count} сотр. → {target} | Дата: {date}\nВремя: {time}"),
        "en": ("Verifix · worker exchange approved", "{count} worker(s) → {target} | Date: {date}\nTime: {time}"),
    },
    "live_exchange_cancelled": {
        "uz": ("Verifix · xodim almashinuvi bekor qilindi", "{count} xodim → {target} | Sana: {date}\nVaqt: {time}"),
        "uz_cyrl": ("Verifix · ходим алмашинуви бекор қилинди", "{count} ходим → {target} | Сана: {date}\nВақт: {time}"),
        "ru": ("Verifix · обмен сотрудниками отменён", "{count} сотр. → {target} | Дата: {date}\nВремя: {time}"),
        "en": ("Verifix · worker exchange cancelled", "{count} worker(s) → {target} | Date: {date}\nTime: {time}"),
    },
    "live_role_change_new": {
        "uz": ("Verifix · {actor_name} lavozim o'zgarishi hujjati yubordi", "{count} xodim → {new_role} | Sana: {date}"),
        "uz_cyrl": ("Verifix · {actor_name} лавозим ўзгариши ҳужжати юборди", "{count} ходим → {new_role} | Сана: {date}"),
        "ru": ("Verifix · документ смены должности от {actor_name}", "{count} сотр. → {new_role} | Дата: {date}"),
        "en": ("Verifix · role change document from {actor_name}", "{count} employee(s) → {new_role} | Date: {date}"),
    },
    "live_role_change_approved": {
        "uz": ("Verifix · lavozim o'zgarishi tasdiqlandi", "{count} xodim → {new_role} | Sana: {date}"),
        "uz_cyrl": ("Verifix · лавозим ўзгариши тасдиқланди", "{count} ходим → {new_role} | Сана: {date}"),
        "ru": ("Verifix · смена должности проведена", "{count} сотр. → {new_role} | Дата: {date}"),
        "en": ("Verifix · role change posted", "{count} employee(s) → {new_role} | Date: {date}"),
    },
    "live_role_change_cancelled": {
        "uz": ("Verifix · lavozim o'zgarishi bekor qilindi", "{count} xodim → {new_role} | Sana: {date}"),
        "uz_cyrl": ("Verifix · лавозим ўзгариши бекор қилинди", "{count} ходим → {new_role} | Сана: {date}"),
        "ru": ("Verifix · смена должности отменена", "{count} сотр. → {new_role} | Дата: {date}"),
        "en": ("Verifix · role change cancelled", "{count} employee(s) → {new_role} | Date: {date}"),
    },
    "live_document_rejected": {
        "uz": ("Verifix · {actor_name} hujjatingizni rad etdi", "{doc_label} | Sana: {date}"),
        "uz_cyrl": ("Verifix · {actor_name} ҳужжатингизни рад этди", "{doc_label} | Сана: {date}"),
        "ru": ("Verifix · {actor_name} отклонил(а) ваш документ", "{doc_label} | Дата: {date}"),
        "en": ("Verifix · {actor_name} rejected your document", "{doc_label} | Date: {date}"),
    },
    "live_record_deleted": {
        "uz": ("Verifix · admin xodimni kundan o'chirdi", "{count} xodim: {worker_name} | Sana: {date} | Kim: {admin_name}"),
        "uz_cyrl": ("Verifix · админ ходимни кундан ўчирди", "{count} ходим: {worker_name} | Сана: {date} | Ким: {admin_name}"),
        "ru": ("Verifix · администратор удалил сотрудника из дня", "{count} сотр.: {worker_name} | Дата: {date} | Кто: {admin_name}"),
        "en": ("Verifix · an admin removed workers from the day", "{count} worker(s): {worker_name} | Date: {date} | By: {admin_name}"),
    },
    "live_delete_request": {
        "uz": ("Verifix · {supervisor_name} o'chirish so'rovi yubordi", "{count} xodim: {worker_name} | Sana: {date}"),
        "uz_cyrl": ("Verifix · {supervisor_name} ўчириш сўрови юборди", "{count} ходим: {worker_name} | Сана: {date}"),
        "ru": ("Verifix · запрос на удаление от {supervisor_name}", "{count} сотр.: {worker_name} | Дата: {date}"),
        "en": ("Verifix · delete request from {supervisor_name}", "{count} worker(s): {worker_name} | Date: {date}"),
    },
    "live_delete_approved": {
        "uz": ("Verifix · o'chirish so'rovi tasdiqlandi", "{count} xodim: {worker_name} | Sana: {date} | Tasdiqladi: {processor_name}"),
        "uz_cyrl": ("Verifix · ўчириш сўрови тасдиқланди", "{count} ходим: {worker_name} | Сана: {date} | Тасдиқлади: {processor_name}"),
        "ru": ("Verifix · запрос на удаление одобрен", "{count} сотр.: {worker_name} | Дата: {date} | Одобрил(а): {processor_name}"),
        "en": ("Verifix · delete request approved", "{count} worker(s): {worker_name} | Date: {date} | By: {processor_name}"),
    },
    "live_delete_rejected": {
        "uz": ("Verifix · o'chirish so'rovi rad etildi", "{count} xodim: {worker_name} | Sana: {date} | Rad etdi: {processor_name}"),
        "uz_cyrl": ("Verifix · ўчириш сўрови рад этилди", "{count} ходим: {worker_name} | Сана: {date} | Рад этди: {processor_name}"),
        "ru": ("Verifix · запрос на удаление отклонён", "{count} сотр.: {worker_name} | Дата: {date} | Отклонил(а): {processor_name}"),
        "en": ("Verifix · delete request rejected", "{count} worker(s): {worker_name} | Date: {date} | By: {processor_name}"),
    },
    "live_request_undone": {
        "uz": ("Verifix · o'chirish bekor qilindi", "Xodim: {worker_name} | Sana: {date} | Bekor qildi: {undoer} — xodim kunga qaytdi"),
        "uz_cyrl": ("Verifix · ўчириш бекор қилинди", "Ходим: {worker_name} | Сана: {date} | Бекор қилди: {undoer} — ходим кунга қайтди"),
        "ru": ("Verifix · удаление отменено", "Сотрудник: {worker_name} | Дата: {date} | Отменил(а): {undoer} — сотрудник снова в дне"),
        "en": ("Verifix · deletion undone", "Worker: {worker_name} | Date: {date} | By: {undoer} — the worker is back on the day"),
    },
    "live_day_closed": {
        "uz": ("Verifix · kun yopildi", "Sana: {date} | Yopdi: {closer_name}"),
        "uz_cyrl": ("Verifix · кун ёпилди", "Сана: {date} | Ёпди: {closer_name}"),
        "ru": ("Verifix · день закрыт", "Дата: {date} | Закрыл(а): {closer_name}"),
        "en": ("Verifix · day closed", "Date: {date} | Closed by: {closer_name}"),
    },
    # The platform closed a day on its own clock (`close_window.AUTO_AT`), clean
    # or with what it did not wait for — told to the brigadir, shift manager, admins.
    "live_day_auto_closed": {
        "uz": ("Verifix · kun avtomatik yopildi", "Sana: {date} | Brigada: {unit}\nKun vaqti kelgani uchun tizim tomonidan yopildi."),
        "uz_cyrl": ("Verifix · кун автоматик ёпилди", "Сана: {date} | Бригада: {unit}\nКун вақти келгани учун тизим томонидан ёпилди."),
        "ru": ("Verifix · день закрыт автоматически", "Дата: {date} | Бригада: {unit}\nДень закрыт системой по времени."),
        "en": ("Verifix · day closed automatically", "Date: {date} | Brigade: {unit}\nThe system closed the day on its clock."),
    },
    "live_day_auto_closed_warn": {
        "uz": ("Verifix · kun avtomatik yopildi — tekshiring", "Sana: {date} | Brigada: {unit}\nChiqish belgisi yo'q: {no_exit} ({missing}) | Hali ichkarida: {inside} | Yacheykasiz: {no_cell}\nKun vaqti kelgani uchun yopildi. Kerak bo'lsa admin kunni qayta ochadi."),
        "uz_cyrl": ("Verifix · кун автоматик ёпилди — текширинг", "Сана: {date} | Бригада: {unit}\nЧиқиш белгиси йўқ: {no_exit} ({missing}) | Ҳали ичкарида: {inside} | Ячейкасиз: {no_cell}\nКун вақти келгани учун ёпилди. Керак бўлса админ кунни қайта очади."),
        "ru": ("Verifix · день закрыт автоматически — проверьте", "Дата: {date} | Бригада: {unit}\nНет отметки ухода: {no_exit} ({missing}) | Ещё внутри: {inside} | Без ячейки: {no_cell}\nДень закрыт по времени. При необходимости админ откроет день заново."),
        "en": ("Verifix · day closed automatically — please check", "Date: {date} | Brigade: {unit}\nNo check-out: {no_exit} ({missing}) | Still inside: {inside} | No cell: {no_cell}\nClosed on its clock. An admin can reopen the day if needed."),
    },
    "live_day_reopened": {
        "uz": ("Verifix · kun qayta ochildi: {reopener_name}", "Sana: {date} — kun yana ochiq, o'zgarishlar kiritish mumkin"),
        "uz_cyrl": ("Verifix · кун қайта очилди: {reopener_name}", "Сана: {date} — кун яна очиқ, ўзгаришлар киритиш мумкин"),
        "ru": ("Verifix · день переоткрыт: {reopener_name}", "Дата: {date} — день снова открыт, изменения можно вносить"),
        "en": ("Verifix · day re-opened by {reopener_name}", "Date: {date} — the day is open again and can be changed"),
    },
    "day_reopened": {
        "uz": ("Kun qayta ochildi: {reopener_name}", "Sana: {date} — kun yana ochiq, ma'lumotlar yopilgunga qadar ko'rinmaydi"),
        "uz_cyrl": ("Кун қайта очилди: {reopener_name}", "Сана: {date} — кун яна очиқ, маълумотлар ёпилгунга қадар кўринмайди"),
        "ru": ("День переоткрыт: {reopener_name}", "Дата: {date} — день снова открыт, данные скрыты до закрытия"),
        "en": ("Day re-opened by {reopener_name}", "Date: {date} — the day is open again, data is hidden until it is closed"),
    },
    # Per-cell ojidaniya entries (/idle-cell). A leader's entry counts the
    # moment it is saved (from 2026-08-22 — no approval step); the cell's
    # brigadir is TOLD of each one so the register is reviewed before the day
    # is closed. The old approved/rejected/batch-approved templates went with
    # the queue — nothing sends them.
    # The «Tozalovchilar» line is its own row so `_render_body` drops it on
    # every entry that carries no count (every cause but Tozalash, and every
    # bell row stored before the count existed).
    "idle_request_new": {
        "uz": ("Yangi kutish kiritildi", "{cell} · {category} · {time} | Sana: {date} | Kiritdi: {leader_name}\nTozalovchilar: {cleaners}"),
        "uz_cyrl": ("Янги кутиш киритилди", "{cell} · {category} · {time} | Сана: {date} | Киритди: {leader_name}\nТозаловчилар: {cleaners}"),
        "ru": ("Новое ожидание внесено", "{cell} · {category} · {time} | Дата: {date} | Внёс(ла): {leader_name}\nУбирали (чел.): {cleaners}"),
        "en": ("New idle time entered", "{cell} · {category} · {time} | Date: {date} | Entered by: {leader_name}\nCleaners: {cleaners}"),
    },
    # «Konteyner berish» (services/container_flow.notify_request, behind the
    # page's «Sozlamalar» switch): a request addressed to a logistics person
    # arrived / was cancelled. The DM itself is `_tg_body`, per language.
    "container_request_new": {
        "uz": ("Yangi konteyner so'rovi: {hour}", "{counts} | Muddat: {due} | Yubordi: {by}\n{note}"),
        "uz_cyrl": ("Янги контейнер сўрови: {hour}", "{counts} | Муддат: {due} | Юборди: {by}\n{note}"),
        "ru": ("Новая заявка на контейнеры: {hour}", "{counts} | Срок: {due} | Отправил(а): {by}\n{note}"),
        "en": ("New container request: {hour}", "{counts} | Due: {due} | Sent by: {by}\n{note}"),
    },
    # …and the brigadir's card when a request is split to their unit
    # (`notify_split`; the DM is `_brig_body` with «Hammasi keldi» in the bot).
    "container_split": {
        "uz": ("Konteyner yuborildi: {hour}", "{counts} | Yubordi: {by}"),
        "uz_cyrl": ("Контейнер юборилди: {hour}", "{counts} | Юборди: {by}"),
        "ru": ("Отправлены контейнеры: {hour}", "{counts} | Отправил(а): {by}"),
        "en": ("Containers sent: {hour}", "{counts} | Sent by: {by}"),
    },
    # …a brigadir who has not confirmed yet (`remind_unconfirmed`, once), and a
    # brigadir whose split was withdrawn (`notify_split_cancelled`).
    "container_split_remind": {
        "uz": ("Konteynerlar hali tasdiqlanmagan: {hour}", "{counts} | Yubordi: {by}"),
        "uz_cyrl": ("Контейнерлар ҳали тасдиқланмаган: {hour}", "{counts} | Юборди: {by}"),
        "ru": ("Контейнеры ещё не подтверждены: {hour}", "{counts} | Отправил(а): {by}"),
        "en": ("Containers not confirmed yet: {hour}", "{counts} | Sent by: {by}"),
    },
    # …an admin's «Eslatish»: ONE message for all the hours a brigadir has not
    # confirmed (`container_flow.nudge_unconfirmed`, 2026-12-01).
    "container_waiting": {
        "uz": ("Tasdiqlanmagan konteynerlar: {n} ta soat", "{hours}"),
        "uz_cyrl": ("Тасдиқланмаган контейнерлар: {n} та соат", "{hours}"),
        "ru": ("Неподтверждённые контейнеры — часов: {n}", "{hours}"),
        "en": ("Containers not confirmed: {n} hour(s)", "{hours}"),
    },
    "container_split_cancelled": {
        "uz": ("Konteyner so'rovi bekor qilindi: {hour}", "{counts}\n{note}"),
        "uz_cyrl": ("Контейнер сўрови бекор қилинди: {hour}", "{counts}\n{note}"),
        "ru": ("Заявка на контейнеры отменена: {hour}", "{counts}\n{note}"),
        "en": ("Container request cancelled: {hour}", "{counts}\n{note}"),
    },
    # …several new requests in one message (a prepared day sent in one go),
    # and the alerts to AXO / the shift managers (`container_flow.alert_*`).
    "container_requests_new": {
        "uz": ("Yangi konteyner so'rovlari: {n} ta", "{hours} | Yubordi: {by}"),
        "uz_cyrl": ("Янги контейнер сўровлари: {n} та", "{hours} | Юборди: {by}"),
        "ru": ("Новые заявки на контейнеры: {n}", "{hours} | Отправил(а): {by}"),
        "en": ("New container requests: {n}", "{hours} | Sent by: {by}"),
    },
    "container_extra_new": {
        "uz": ("Brigadirdan qo'shimcha so'rov: {hour}", "{name} | {counts}"),
        "uz_cyrl": ("Бригадирдан қўшимча сўров: {hour}", "{name} | {counts}"),
        "ru": ("Бригадир просит доп. контейнеры: {hour}", "{name} | {counts}"),
        "en": ("A brigadir asks for extra containers: {hour}", "{name} | {counts}"),
    },
    "container_extra_approved": {
        "uz": ("Qo'shimcha so'rovingiz tasdiqlandi: {hour}", "Tasdiqlandi: {counts}"),
        "uz_cyrl": ("Қўшимча сўровингиз тасдиқланди: {hour}", "Тасдиқланди: {counts}"),
        "ru": ("Ваша доп. заявка одобрена: {hour}", "Одобрено: {counts}"),
        "en": ("Your extra request was approved: {hour}", "Approved: {counts}"),
    },
    "container_extra_rejected": {
        "uz": ("Qo'shimcha so'rovingiz rad etildi: {hour}", "Sabab: {note}"),
        "uz_cyrl": ("Қўшимча сўровингиз рад этилди: {hour}", "Сабаб: {note}"),
        "ru": ("Ваша доп. заявка отклонена: {hour}", "Причина: {note}"),
        "en": ("Your extra request was refused: {hour}", "Reason: {note}"),
    },
    "container_short_split": {
        "uz": ("Kam taqsimlandi: {hour}", "Taqsimlangan: {counts} | Logistika: {by}"),
        "uz_cyrl": ("Кам тақсимланди: {hour}", "Тақсимланган: {counts} | Логистика: {by}"),
        "ru": ("Распределено меньше заявленного: {hour}", "Распределено: {counts} | Логистика: {by}"),
        "en": ("Split short of the request: {hour}", "Split: {counts} | Logistics: {by}"),
    },
    "container_short_receipt": {
        "uz": ("Brigadirga kam keldi: {hour}", "{name} | Keldi: {counts}"),
        "uz_cyrl": ("Бригадирга кам келди: {hour}", "{name} | Келди: {counts}"),
        "ru": ("Бригадиру пришло меньше: {hour}", "{name} | Пришло: {counts}"),
        "en": ("A brigadir received fewer: {hour}", "{name} | Arrived: {counts}"),
    },
    # «Texnolog chaqirish» (services/tech_calls.py, 2026-12-22): to the leader
    # who called, as the Technologists module reports the call moving on (its
    # bot never writes to the requester). `name` = the technologist, `note` =
    # what they wrote with the change, already «\n«…»» or "".
    "tech_call_assigned": {
        "uz": ("Texnolog biriktirildi — {cell}", "{name} chaqiruvingizni oldi.{note}"),
        "uz_cyrl": ("Технолог бириктирилди — {cell}", "{name} чақирувингизни олди.{note}"),
        "ru": ("Технолог назначен — {cell}", "{name} принял(а) ваш вызов.{note}"),
        "en": ("Technologist assigned — {cell}", "{name} took your call.{note}"),
    },
    "tech_call_reassigned": {
        "uz": ("Texnolog almashdi — {cell}", "Chaqiruvingiz endi {name}da.{note}"),
        "uz_cyrl": ("Технолог алмашди — {cell}", "Чақирувингиз энди {name}да.{note}"),
        "ru": ("Технолог сменился — {cell}", "Ваш вызов теперь у: {name}.{note}"),
        "en": ("Technologist changed — {cell}", "Your call is now with {name}.{note}"),
    },
    "tech_call_started": {
        "uz": ("Texnolog ishga kirishdi — {cell}", "{name} chaqiruvingizni boshladi.{note}"),
        "uz_cyrl": ("Технолог ишга киришди — {cell}", "{name} чақирувингизни бошлади.{note}"),
        "ru": ("Технолог приступил — {cell}", "{name} взял(а) вызов в работу.{note}"),
        "en": ("Technologist on it — {cell}", "{name} started on your call.{note}"),
    },
    "tech_call_done": {
        "uz": ("Chaqiruv yakunlandi — {cell}", "{name} chaqiruvni yakunladi.{note}"),
        "uz_cyrl": ("Чақирув якунланди — {cell}", "{name} чақирувни якунлади.{note}"),
        "ru": ("Вызов завершён — {cell}", "{name} завершил(а) вызов.{note}"),
        "en": ("Call finished — {cell}", "{name} finished your call.{note}"),
    },
    "tech_call_reopened": {
        "uz": ("Chaqiruv qayta ochildi — {cell}", "Chaqiruv yana ochiq.{note}"),
        "uz_cyrl": ("Чақирув қайта очилди — {cell}", "Чақирув яна очиқ.{note}"),
        "ru": ("Вызов открыт снова — {cell}", "Вызов снова в работе.{note}"),
        "en": ("Call reopened — {cell}", "The call is open again.{note}"),
    },
    "tech_call_reply": {
        "uz": ("Texnolog javob yozdi — {cell}", "{name}{note}"),
        "uz_cyrl": ("Технолог жавоб ёзди — {cell}", "{name}{note}"),
        "ru": ("Ответ технолога — {cell}", "{name}{note}"),
        "en": ("The technologist replied — {cell}", "{name}{note}"),
    },
    "tech_call_failed": {
        "uz": ("Chaqiruv yuborilmadi — {cell}",
               "Texnologlar tizimi javob bermadi. Sahifada «Qayta yuborish»ni bosing."),
        "uz_cyrl": ("Чақирув юборилмади — {cell}",
                    "Технологлар тизими жавоб бермади. Саҳифада «Қайта юбориш»ни босинг."),
        "ru": ("Вызов не отправлен — {cell}",
               "Система технологов не ответила. Нажмите на странице «Отправить снова»."),
        "en": ("Call not sent — {cell}",
               "The technologists' system did not answer. Press «Send again» on the page."),
    },
    "container_ask_due": {
        "uz": ("Konteyner so'rash vaqti: {hour}", "{counts} | Logistikaga {due} gacha"),
        "uz_cyrl": ("Контейнер сўраш вақти: {hour}", "{counts} | Логистикага {due} гача"),
        "ru": ("Пора заявить контейнеры: {hour}", "{counts} | Логистике до {due}"),
        "en": ("Time to ask for containers: {hour}", "{counts} | To logistics by {due}"),
    },
    "container_request_overdue": {
        "uz": ("So'rov muddati o'tdi: {hour}", "{counts} | Logistika: {by}"),
        "uz_cyrl": ("Сўров муддати ўтди: {hour}", "{counts} | Логистика: {by}"),
        "ru": ("Срок заявки прошёл: {hour}", "{counts} | Логистика: {by}"),
        "en": ("Request past its deadline: {hour}", "{counts} | Logistics: {by}"),
    },
    "container_unconfirmed": {
        "uz": ("Brigadir konteynerlarni tasdiqlamadi: {hour}", "{name} | {counts}"),
        "uz_cyrl": ("Бригадир контейнерларни тасдиқламади: {hour}", "{name} | {counts}"),
        "ru": ("Бригадир не подтвердил контейнеры: {hour}", "{name} | {counts}"),
        "en": ("A brigadir has not confirmed containers: {hour}", "{name} | {counts}"),
    },
    "container_request_edited": {
        "uz": ("Konteyner so'rovi o'zgartirildi: {hour}", "{counts} | Muddat: {due}"),
        "uz_cyrl": ("Контейнер сўрови ўзгартирилди: {hour}", "{counts} | Муддат: {due}"),
        "ru": ("Заявка на контейнеры изменена: {hour}", "{counts} | Срок: {due}"),
        "en": ("Container request changed: {hour}", "{counts} | Due: {due}"),
    },
    "container_request_accepted": {
        "uz": ("Konteyner so'rovi qabul qilindi: {hour}", "{counts} | Qabul qildi: {name} · {at}"),
        "uz_cyrl": ("Контейнер сўрови қабул қилинди: {hour}", "{counts} | Қабул қилди: {name} · {at}"),
        "ru": ("Заявка на контейнеры принята: {hour}", "{counts} | Принял(а): {name} · {at}"),
        "en": ("Container request accepted: {hour}", "{counts} | Accepted by {name} · {at}"),
    },
    "container_request_remind": {
        "uz": ("Konteyner so'rovi hali qabul qilinmagan: {hour}", "{counts} | Muddat: {due}"),
        "uz_cyrl": ("Контейнер сўрови ҳали қабул қилинмаган: {hour}", "{counts} | Муддат: {due}"),
        "ru": ("Заявка на контейнеры ещё не принята: {hour}", "{counts} | Срок: {due}"),
        "en": ("Container request still not accepted: {hour}", "{counts} | Due: {due}"),
    },
    "container_request_moved": {
        "uz": ("Konteyner so'rovi boshqa logistga o'tkazildi: {hour}", "{counts}"),
        "uz_cyrl": ("Контейнер сўрови бошқа логистга ўтказилди: {hour}", "{counts}"),
        "ru": ("Заявка на контейнеры передана другому логисту: {hour}", "{counts}"),
        "en": ("Container request moved to another logistics person: {hour}", "{counts}"),
    },
    "container_request_cancelled": {
        "uz": ("Konteyner so'rovi bekor qilindi: {hour}", "{counts}\n{note}"),
        "uz_cyrl": ("Контейнер сўрови бекор қилинди: {hour}", "{counts}\n{note}"),
        "ru": ("Заявка на контейнеры отменена: {hour}", "{counts}\n{note}"),
        "en": ("Container request cancelled: {hour}", "{counts}\n{note}"),
    },
    # «Kutish yechimlari» — the daily reminder (services/idle_solution_reminder):
    # what waits on a brigadir or a cause's owner. One row per kind, so
    # `_render_body` drops the kind that has nothing; the DM carries the list.
    "idle_solution_reminder": {
        "uz": ("Kutish yechimlari: {n} ta to'xtash sizni kutmoqda", "Yechim yozilmagan: {unanswered}\nRejangiz muddati o'tgan: {overdue}"),
        "uz_cyrl": ("Кутиш ечимлари: {n} та тўхташ сизни кутмоқда", "Ечим ёзилмаган: {unanswered}\nРежангиз муддати ўтган: {overdue}"),
        "ru": ("Решения по ожиданиям: вас ждут остановки — {n}", "Решение не написано: {unanswered}\nСрок вашего плана прошёл: {overdue}"),
        "en": ("Idle solutions: stops waiting for you — {n}", "No solution written: {unanswered}\nYour plan's date has passed: {overdue}"),
    },
    # …and its digest for the shift-managers: the brigadirs who left stops
    # waiting for {days} days or more. `lines` = «name — stops; …» (names).
    "idle_solution_behind": {
        "uz": ("Kutish yechimlari: {n} nafar brigadir javob yozmayapti", "{days} kundan beri javobsiz to'xtashlar: {stops}\n{lines}"),
        "uz_cyrl": ("Кутиш ечимлари: {n} нафар бригадир жавоб ёзмаяпти", "{days} кундан бери жавобсиз тўхташлар: {stops}\n{lines}"),
        "ru": ("Решения по ожиданиям: бригадиры без ответа — {n}", "Остановок без ответа {days} дн. и дольше: {stops}\n{lines}"),
        "en": ("Idle solutions: brigadirs not answering — {n}", "Stops unanswered for {days} days or more: {stops}\n{lines}"),
    },
    "verifix_uploaded": {
        "uz": ("Verifix ma'lumotlari yuklandi", "Sana: {date}. O'zgartirishlarni kiriting (xodim almashtirish, lavozim o'zgartirish, o'chirish) va kunni yoping."),
        "uz_cyrl": ("Verifix маълумотлари юкланди", "Сана: {date}. Ўзгартиришларни киритинг (ходим алмаштириш, лавозим ўзгартириш, ўчириш) ва кунни ёпинг."),
        "ru": ("Данные Verifix загружены", "Дата: {date}. Внесите изменения (обмен сотрудниками, смена должности, удаление) и закройте день."),
        "en": ("Verifix data uploaded", "Date: {date}. Make your changes (people exchange, role change, deletion), then close the day."),
    },
    "new_role_change": {
        "uz": ("{actor_name} lavozim o'zgarishi hujjati yubordi", "{count} xodim → {new_role} | Sana: {date}"),
        "uz_cyrl": ("{actor_name} лавозим ўзгариши ҳужжати юборди", "{count} ходим → {new_role} | Сана: {date}"),
        "ru": ("Новый документ смены должности от {actor_name}", "{count} сотр. → {new_role} | Дата: {date}"),
        "en": ("New Role Change document from {actor_name}", "{count} employee(s) → {new_role} | Date: {date}"),
    },
    # An admin's own role-change filing is already posted when the parties hear
    # about it, so this says what HAPPENED — `new_role_change` announces a draft
    # somebody still has to decide, and the two must never read alike. The
    # people-exchange twin is `worker_exchange_approved`.
    "role_change_approved": {
        "uz": ("Lavozim o'zgarishi tasdiqlandi", "{count} xodim → {new_role} | Sana: {date}"),
        "uz_cyrl": ("Лавозим ўзгариши тасдиқланди", "{count} ходим → {new_role} | Сана: {date}"),
        "ru": ("Смена должности проведена", "{count} сотр. → {new_role} | Дата: {date}"),
        "en": ("Role change posted", "{count} employee(s) → {new_role} | Date: {date}"),
    },
    # A leader's late checklist day was opened by an admin: it counts again, at
    # its own score. The day stays flagged as late on the dashboard, so the text
    # says "counted", never "on time".
    "leader_late_approved": {
        "uz": ("Kechikkan hisobot qabul qilindi", "Sana: {date} | Ochdi: {decided_by} | Bu kun endi {score}% bilan hisoblanadi (kechikkan deb belgilangan)"),
        "uz_cyrl": ("Кечиккан ҳисобот қабул қилинди", "Сана: {date} | Очди: {decided_by} | Бу кун энди {score}% билан ҳисобланади (кечиккан деб белгиланган)"),
        "ru": ("Опоздавший отчёт засчитан", "Дата: {date} | Открыл(а): {decided_by} | День теперь считается с результатом {score}% (отмечен как опоздавший)"),
        "en": ("Late report accepted", "Date: {date} | Opened by: {decided_by} | The day now counts at {score}% (still flagged as late)"),
    },
    # An admin reviewed the AI's doubt about a proof photo and agreed with it.
    # `rejected` costs the task its weight for that day; `requeried` costs
    # nothing yet and asks for a replacement — so the two texts must NOT be
    # interchangeable, or a leader re-uploads thinking they still have time when
    # the day is already scored.
    "leader_proof_rejected": {
        "uz": ("Dalil rasmi qabul qilinmadi", "Sana: {date} | Vazifa: {task} | Tekshirdi: {by} | Bu vazifa shu kun uchun bajarilmagan deb hisoblanadi."),
        "uz_cyrl": ("Далил расми қабул қилинмади", "Сана: {date} | Вазифа: {task} | Текширди: {by} | Бу вазифа шу кун учун бажарилмаган деб ҳисобланади."),
        "ru": ("Фото-подтверждение не принято", "Дата: {date} | Задача: {task} | Проверил(а): {by} | Задача засчитана как невыполненная за этот день."),
        "en": ("Proof photo rejected", "Date: {date} | Task: {task} | Reviewed by: {by} | The task now counts as not done for that day."),
    },
    # ── automatic day verification (shift 1, from leader_ai.AUTO_FROM) ────────
    # Every task of a leader's day has been judged. Two audiences, two things
    # they need: the brigadir gets the unit's number, the leader gets their own
    # receipt. A clean day and a day with rejections are SEPARATE templates on
    # purpose — one sentence carrying "0 rejected" reads as an accusation the
    # reader then has to disprove, and whole-sentence templates are the house
    # rule anyway (word order differs per language).
    "leader_day_report_clean": {
        "uz": ("{leader}: kun tasdiqlandi — {score}%", "Sana: {date} | Barcha {checked} ta dalil qabul qilindi. Batafsil hisobotni quyidagi tugmadan oching."),
        "uz_cyrl": ("{leader}: кун тасдиқланди — {score}%", "Сана: {date} | Барча {checked} та далил қабул қилинди. Батафсил ҳисоботни қуйидаги тугмадан очинг."),
        "ru": ("{leader}: день подтверждён — {score}%", "Дата: {date} | Все {checked} подтверждений приняты. Подробный отчёт — по кнопке ниже."),
        "en": ("{leader}: day verified — {score}%", "Date: {date} | All {checked} proofs accepted. Open the full report with the button below."),
    },
    "leader_day_report_flagged": {
        "uz": ("{leader}: {rejected} ta vazifa o'tmadi — {score}%", "Sana: {date} | Topshirilgan: {raw}% → tasdiqlangan: {score}% | Qabul qilinmagan vazifalar: {tasks}. Sabablarini hisobotdan ko'ring."),
        "uz_cyrl": ("{leader}: {rejected} та вазифа ўтмади — {score}%", "Сана: {date} | Топширилган: {raw}% → тасдиқланган: {score}% | Қабул қилинмаган вазифалар: {tasks}. Сабабларини ҳисоботдан кўринг."),
        "ru": ("{leader}: не прошло задач — {rejected}, итог {score}%", "Дата: {date} | Сдано: {raw}% → подтверждено: {score}% | Не принято: {tasks}. Причины — в отчёте."),
        "en": ("{leader}: {rejected} task(s) failed — {score}%", "Date: {date} | Submitted: {raw}% → verified: {score}% | Not accepted: {tasks}. The reasons are in the report."),
    },
    # The score MOVED after the first report — a re-review, an admin ruling or
    # an upheld dispute. Says what it was and what it is now: a bare new number
    # is indistinguishable from the notification arriving twice.
    "leader_day_report_corrected": {
        "uz": ("{leader}: baho yangilandi — {before}% → {score}%", "Sana: {date} | Qayta ko'rib chiqilgandan so'ng kun bahosi o'zgardi. Hozir qabul qilinmagan: {rejected} ta vazifa."),
        "uz_cyrl": ("{leader}: баҳо янгиланди — {before}% → {score}%", "Сана: {date} | Қайта кўриб чиқилгандан сўнг кун баҳоси ўзгарди. Ҳозир қабул қилинмаган: {rejected} та вазифа."),
        "ru": ("{leader}: оценка изменена — {before}% → {score}%", "Дата: {date} | После пересмотра результат дня изменился. Сейчас не принято задач: {rejected}."),
        "en": ("{leader}: score updated — {before}% → {score}%", "Date: {date} | The day's result changed after review. Currently not accepted: {rejected} task(s)."),
    },
    # The leader's own copy. They are told on EVERY verified day, clean or not
    # (user, 2026-08-14): points come off automatically now, and a deduction
    # somebody discovers at the end of the month is how trust in the whole
    # system dies. The clean receipt is also what makes the flagged message
    # legible as a verdict rather than as an accusation out of nowhere.
    "leader_day_clean": {
        "uz": ("Kun hisobotingiz tasdiqlandi — {score}%", "Sana: {date} | Barcha {checked} ta dalil rasmingiz qabul qilindi. Rahmat."),
        "uz_cyrl": ("Кун ҳисоботингиз тасдиқланди — {score}%", "Сана: {date} | Барча {checked} та далил расмингиз қабул қилинди. Раҳмат."),
        "ru": ("Ваш отчёт за день подтверждён — {score}%", "Дата: {date} | Все ваши {checked} фото-подтверждений приняты. Спасибо."),
        "en": ("Your day report is verified — {score}%", "Date: {date} | All {checked} of your proof photos were accepted. Thank you."),
    },
    "leader_day_flagged": {
        "uz": ("{rejected} ta vazifangiz qabul qilinmadi — {score}%", "Sana: {date} | Topshirilgan: {raw}% → tasdiqlangan: {score}% | Vazifalar: {tasks}. Har biri uchun sababni hisobotdan ko'ring; rozi bo'lmasangiz, o'sha vazifaga hisobotda «Norozilik bildirish» tugmasini bosing."),
        "uz_cyrl": ("{rejected} та вазифангиз қабул қилинмади — {score}%", "Сана: {date} | Топширилган: {raw}% → тасдиқланган: {score}% | Вазифалар: {tasks}. Ҳар бири учун сабабни ҳисоботдан кўринг; рози бўлмасангиз, ўша вазифага ҳисоботда «Норозилик билдириш» тугмасини босинг."),
        "ru": ("Не принято задач: {rejected} — итог {score}%", "Дата: {date} | Сдано: {raw}% → подтверждено: {score}% | Задачи: {tasks}. Причина по каждой — в отчёте; если не согласны, нажмите там у этой задачи «Возразить»."),
        "en": ("{rejected} of your tasks were not accepted — {score}%", "Date: {date} | Submitted: {raw}% → verified: {score}% | Tasks: {tasks}. The reason for each is in the report; if you disagree, press «Object» under that task there."),
    },
    "leader_day_corrected": {
        "uz": ("Bahoyingiz yangilandi — {before}% → {score}%", "Sana: {date} | Qayta ko'rib chiqilgandan so'ng kun bahosi o'zgardi. Hozir qabul qilinmagan: {rejected} ta vazifa."),
        "uz_cyrl": ("Баҳоингиз янгиланди — {before}% → {score}%", "Сана: {date} | Қайта кўриб чиқилгандан сўнг кун баҳоси ўзгарди. Ҳозир қабул қилинмаган: {rejected} та вазифа."),
        "ru": ("Ваша оценка изменена — {before}% → {score}%", "Дата: {date} | После пересмотра результат дня изменился. Сейчас не принято задач: {rejected}."),
        "en": ("Your score was updated — {before}% → {score}%", "Date: {date} | The day's result changed after review. Currently not accepted: {rejected} task(s)."),
    },
    # ── a day taken OUT of the results ───────────────────────────────────────
    # Not a correction: the number does not move to something else, it stops
    # existing. Both people who were told a score for this day are told it no
    # longer counts, because a figure that quietly vanishes from an average is
    # exactly the change neither of them could otherwise explain.
    "leader_day_report_excluded": {
        "uz": ("{leader}: kun hisobdan chiqarildi", "Sana: {date} | Bu kun ({score}%) endi natijalarga kirmaydi — na ortiqcha, na kamchilik. Sabab: {reason} | Kim: {by}"),
        "uz_cyrl": ("{leader}: кун ҳисобдан чиқарилди", "Сана: {date} | Бу кун ({score}%) энди натижаларга кирмайди — на ортиқча, на камчилик. Сабаб: {reason} | Ким: {by}"),
        "ru": ("{leader}: день исключён из результатов", "Дата: {date} | Этот день ({score}%) больше не входит в результаты — ни в плюс, ни в минус. Причина: {reason} | Кто: {by}"),
        "en": ("{leader}: day excluded from results", "Date: {date} | This day ({score}%) no longer counts either way. Reason: {reason} | By: {by}"),
    },
    "leader_day_excluded": {
        "uz": ("Kuningiz hisobdan chiqarildi", "Sana: {date} | Bu kun ({score}%) endi natijalaringizga kirmaydi — na ortiqcha, na kamchilik. Sabab: {reason} | Kim: {by}"),
        "uz_cyrl": ("Кунингиз ҳисобдан чиқарилди", "Сана: {date} | Бу кун ({score}%) энди натижаларингизга кирмайди — на ортиқча, на камчилик. Сабаб: {reason} | Ким: {by}"),
        "ru": ("Ваш день исключён из результатов", "Дата: {date} | Этот день ({score}%) больше не влияет на ваши результаты — ни в плюс, ни в минус. Причина: {reason} | Кто: {by}"),
        "en": ("Your day was excluded from the results", "Date: {date} | This day ({score}%) no longer affects your results either way. Reason: {reason} | By: {by}"),
    },
    # Put back: the day counts again, at the score it always had.
    "leader_day_report_restored": {
        "uz": ("{leader}: kun yana hisobga olinadi", "Sana: {date} | Bu kun ({score}%) natijalarga qaytarildi. Kim: {by}"),
        "uz_cyrl": ("{leader}: кун яна ҳисобга олинади", "Сана: {date} | Бу кун ({score}%) натижаларга қайтарилди. Ким: {by}"),
        "ru": ("{leader}: день снова учитывается", "Дата: {date} | Этот день ({score}%) возвращён в результаты. Кто: {by}"),
        "en": ("{leader}: day counts again", "Date: {date} | This day ({score}%) is back in the results. By: {by}"),
    },
    "leader_day_restored": {
        "uz": ("Kuningiz yana hisobga olinadi", "Sana: {date} | Bu kun ({score}%) natijalaringizga qaytarildi. Kim: {by}"),
        "uz_cyrl": ("Кунингиз яна ҳисобга олинади", "Сана: {date} | Бу кун ({score}%) натижаларингизга қайтарилди. Ким: {by}"),
        "ru": ("Ваш день снова учитывается", "Дата: {date} | Этот день ({score}%) возвращён в ваши результаты. Кто: {by}"),
        "en": ("Your day counts again", "Date: {date} | This day ({score}%) is back in your results. By: {by}"),
    },
    # ── the brigadir's DAY DIGEST (services/leader_unit_report.py) ───────────
    # From DIGEST_FROM a brigadir hears about a unit's whole day in ONE message
    # instead of one per leader. A bell row is a one-liner by design, so it
    # carries the counts; the DM is the rich table (services/leader_unit_rich),
    # with the _NOTIF_TG_HTML twins below as its classic fallback. The update
    # names what changed — a bare second table reads as the first one, twice.
    "leader_unit_report": {
        "uz": ("Liderlar hisoboti — brigada natijasi {score}", "Sana: {date} | Topshirildi: {submitted}/{owed} | Rad etilgan vazifasi bor: {rejected} | Topshirilmagan: {missing}"),
        "uz_cyrl": ("Лидерлар ҳисоботи — бригада натижаси {score}", "Сана: {date} | Топширилди: {submitted}/{owed} | Рад этилган вазифаси бор: {rejected} | Топширилмаган: {missing}"),
        "ru": ("Отчёт лидеров — итог бригады {score}", "Дата: {date} | Сдано: {submitted}/{owed} | С непринятыми задачами: {rejected} | Не сдано: {missing}"),
        "en": ("Leaders' report — unit result {score}", "Date: {date} | Filed: {submitted}/{owed} | With rejected tasks: {rejected} | Not filed: {missing}"),
    },
    "leader_unit_report_corrected": {
        "uz": ("Liderlar hisoboti yangilandi — brigada natijasi {score}", "Sana: {date} | O'zgardi: {changes}"),
        "uz_cyrl": ("Лидерлар ҳисоботи янгиланди — бригада натижаси {score}", "Сана: {date} | Ўзгарди: {changes}"),
        "ru": ("Отчёт лидеров обновлён — итог бригады {score}", "Дата: {date} | Изменилось: {changes}"),
        "en": ("Leaders' report updated — unit result {score}", "Date: {date} | Changed: {changes}"),
    },
    # ── a LEADER taken out of the results from a date on ─────────────────────
    # Not one day: everything from `{date}` onwards, days that do not exist yet
    # included. Sent once, at the decision, because "one message per affected
    # day" would be a message a morning forever about one fact — and both people
    # are told, since a leader who quietly stops appearing in a ranking and a
    # brigadir whose unit average changes shape are exactly the two who cannot
    # work out why on their own.
    "leader_cutoff_report_set": {
        "uz": ("{leader}: natijalar hisoblanmaydi", "Sana: {date} dan boshlab | Bu liderning kunlari endi o'rtacha natijaga umuman kirmaydi. Sabab: {reason} | Kim: {by}"),
        "uz_cyrl": ("{leader}: натижалар ҳисобланмайди", "Сана: {date} дан бошлаб | Бу лидернинг кунлари энди ўртача натижага умуман кирмайди. Сабаб: {reason} | Ким: {by}"),
        "ru": ("{leader}: результаты больше не учитываются", "С {date} | Дни этого лидера больше не входят в средний результат. Причина: {reason} | Кто: {by}"),
        "en": ("{leader}: results no longer count", "From {date} | This leader's days no longer enter the average at all. Reason: {reason} | By: {by}"),
    },
    # The Verifix live sync (2026-10-12): a leader dismissed on Verifix — their
    # cells are let go and their results stop counting; and back again.
    "vfx_leader_dismissed": {
        "uz": ("{leader} Verifixda ishdan bo'shatilgan", "Bo'shatilgan sana: {date}\nNatijalari {cut} dan hisoblanmaydi\nBo'shatilgan yacheykalar: {cells}\nYacheykaga boshqaruvchi tanlang (Yacheykalar sahifasi)."),
        "uz_cyrl": ("{leader} Verifixда ишдан бўшатилган", "Бўшатилган сана: {date}\nНатижалари {cut} дан ҳисобланмайди\nБўшатилган ячейкалар: {cells}\nЯчейкага бошқарувчи танланг (Ячейкалар саҳифаси)."),
        "ru": ("{leader} уволен(а) в Verifix", "Дата увольнения: {date}\nРезультаты не учитываются с {cut}\nОсвобождённые ячейки: {cells}\nВыберите управляющего ячейки (страница «Ячейки»)."),
        "en": ("{leader} was dismissed on Verifix", "Dismissed on: {date}\nResults no longer count from {cut}\nCells released: {cells}\nPick the cells' manager (the Cells page)."),
    },
    "vfx_leader_returned": {
        "uz": ("{leader} Verifixda yana ishlayapti", "Natijalari yana hisoblanadi."),
        "uz_cyrl": ("{leader} Verifixда яна ишлаяпти", "Натижалари яна ҳисобланади."),
        "ru": ("{leader} снова работает в Verifix", "Результаты снова учитываются."),
        "en": ("{leader} works on Verifix again", "Their results count again."),
    },
    "leader_cutoff_set": {
        "uz": ("Natijalaringiz hisoblanmaydi", "Sana: {date} dan boshlab | Kunlaringiz endi o'rtacha natijaga umuman kirmaydi — na ortiqcha, na kamchilik. Sabab: {reason} | Kim: {by}"),
        "uz_cyrl": ("Натижаларингиз ҳисобланмайди", "Сана: {date} дан бошлаб | Кунларингиз энди ўртача натижага умуман кирмайди — на ортиқча, на камчилик. Сабаб: {reason} | Ким: {by}"),
        "ru": ("Ваши результаты больше не учитываются", "С {date} | Ваши дни больше не входят в средний результат — ни в плюс, ни в минус. Причина: {reason} | Кто: {by}"),
        "en": ("Your results no longer count", "From {date} | Your days no longer enter the average either way. Reason: {reason} | By: {by}"),
    },
    "leader_cutoff_report_lifted": {
        "uz": ("{leader}: natijalar yana hisoblanadi", "Sana: {date} dan boshlangan cheklov bekor qilindi — kunlar o'z bahosi bilan qaytarildi. Kim: {by}"),
        "uz_cyrl": ("{leader}: натижалар яна ҳисобланади", "Сана: {date} дан бошланган чеклов бекор қилинди — кунлар ўз баҳоси билан қайтарилди. Ким: {by}"),
        "ru": ("{leader}: результаты снова учитываются", "Ограничение с {date} снято — дни вернулись со своими оценками. Кто: {by}"),
        "en": ("{leader}: results count again", "The cutoff from {date} was lifted — the days are back at the scores they always had. By: {by}"),
    },
    # A cell's shift moved for a few nights (services/leader_temp_hours): the
    # leader's checklist hours moved with it. The DM carries the per-task hours
    # (`html_fn`); the bell row only what stays true for the whole period.
    "leader_temp_hours": {
        "uz": ("Ish vaqtingiz vaqtincha o'zgardi", "Yacheyka: {cell} | Kechalar: {first} – {last} | Ish vaqti: {start} – {end} | Chek-list vazifalari va avtomatik tekshiruvlar vaqti ham {hours} soatga surildi. {first} kechasi eski vaqtda yuborilgan isbot ham hisoblanadi. {back} kechasidan boshlab vaqtlar odatdagidek."),
        "uz_cyrl": ("Иш вақтингиз вақтинча ўзгарди", "Ячейка: {cell} | Кечалар: {first} – {last} | Иш вақти: {start} – {end} | Чек-лист вазифалари ва автоматик текширувлар вақти ҳам {hours} соатга сурилди. {first} кечаси эски вақтда юборилган исбот ҳам ҳисобланади. {back} кечасидан бошлаб вақтлар одатдагидек."),
        "ru": ("Ваше рабочее время временно изменено", "Ячейка: {cell} | Ночи: {first} – {last} | Рабочее время: {start} – {end} | Время задач чек-листа и автоматических проверок тоже сдвинуто на {hours} ч. В ночь {first} засчитывается и подтверждение, отправленное в прежнее время. С ночи {back} время снова обычное."),
        "en": ("Your working hours have changed for a few nights", "Cell: {cell} | Nights: {first} – {last} | Working hours: {start} – {end} | Checklist task hours and automatic checks moved {hours} hours later too. On the night of {first}, a proof sent at the old time counts as well. From the night of {back} the hours are back to normal."),
    },
    "leader_temp_hours_unit": {
        "uz": ("Liderlar ish vaqti vaqtincha o'zgardi", "Kechalar: {first} – {last} | {lines} | Shu liderlarning chek-list vazifalari va avtomatik tekshiruvlari vaqti surildi. Qolgan liderlar odatdagi vaqtda."),
        "uz_cyrl": ("Лидерлар иш вақти вақтинча ўзгарди", "Кечалар: {first} – {last} | {lines} | Шу лидерларнинг чек-лист вазифалари ва автоматик текширувлари вақти сурилди. Қолган лидерлар одатдаги вақтда."),
        "ru": ("Рабочее время лидеров временно изменено", "Ночи: {first} – {last} | {lines} | Время задач чек-листа и автоматических проверок этих лидеров сдвинуто. Остальные лидеры — в обычное время."),
        "en": ("Leaders' working hours changed for a few nights", "Nights: {first} – {last} | {lines} | These leaders' checklist task hours and automatic checks moved. Your other leaders keep their usual hours."),
    },
    "leader_cutoff_lifted": {
        "uz": ("Natijalaringiz yana hisoblanadi", "Sana: {date} dan boshlangan cheklov bekor qilindi — kunlaringiz o'z bahosi bilan qaytarildi. Kim: {by}"),
        "uz_cyrl": ("Натижаларингиз яна ҳисобланади", "Сана: {date} дан бошланган чеклов бекор қилинди — кунларингиз ўз баҳоси билан қайтарилди. Ким: {by}"),
        "ru": ("Ваши результаты снова учитываются", "Ограничение с {date} снято — ваши дни вернулись со своими оценками. Кто: {by}"),
        "en": ("Your results count again", "The cutoff from {date} was lifted — your days are back at the scores they always had. By: {by}"),
    },
    # An admin ruled on the brigadir's objection to an automatic rejection.
    # A proof filed after the task's own deadline. The leader is told at EVERY
    # terminal stage, rejection included: somebody who explained themselves and
    # heard nothing back learns that explaining is pointless, which is the one
    # outcome that makes the whole flow worthless.
    "late_proof_uplifted": {
        "uz": ("Kechikkan isbot adminlarga yuborildi", "Sana: {date} | Vazifa: {task} | Brigadir: {by}\nIzoh: {note}"),
        "uz_cyrl": ("Кечиккан исбот админларга юборилди", "Сана: {date} | Вазифа: {task} | Бригадир: {by}\nИзоҳ: {note}"),
        "ru": ("Позднее подтверждение передано администраторам", "Дата: {date} | Задача: {task} | Бригадир: {by}\nКомментарий: {note}"),
        "en": ("Late proof passed to the admins", "Date: {date} | Task: {task} | Brigadir: {by}\nComment: {note}"),
    },
    "late_proof_approved": {
        "uz": ("Kechikkan isbot tasdiqlandi", "Sana: {date} | Vazifa: {task} | Hal qildi: {by} | Vazifa to'liq ballini oldi.\nIzoh: {note}"),
        "uz_cyrl": ("Кечиккан исбот тасдиқланди", "Сана: {date} | Вазифа: {task} | Ҳал қилди: {by} | Вазифа тўлиқ баллини олди.\nИзоҳ: {note}"),
        "ru": ("Позднее подтверждение принято", "Дата: {date} | Задача: {task} | Решил(а): {by} | Задача получила полный балл.\nКомментарий: {note}"),
        "en": ("Late proof approved", "Date: {date} | Task: {task} | Decided by: {by} | The task got its full weight.\nComment: {note}"),
    },
    # The REASON is on it, because a refusal is the end of this chain — the
    # leader has explained themselves to two people, lost the point for good and
    # has no route left, so a rejection with nothing beside it is the platform
    # declining to say why on the one decision that cannot be argued with. An
    # admin's refusal cannot be made without one; a brigadir's stage-1 refusal
    # still may (they are not the last word), and prints «—» when it was.
    "late_proof_rejected": {
        "uz": ("Kechikkan isbot rad etildi", "Sana: {date} | Vazifa: {task} | Hal qildi: {by} | Bu vazifa uchun ball berilmaydi.\nSabab: {note}"),
        "uz_cyrl": ("Кечиккан исбот рад этилди", "Сана: {date} | Вазифа: {task} | Ҳал қилди: {by} | Бу вазифа учун балл берилмайди.\nСабаб: {note}"),
        "ru": ("Позднее подтверждение отклонено", "Дата: {date} | Задача: {task} | Решил(а): {by} | Балл за эту задачу не начислен.\nПричина: {note}"),
        "en": ("Late proof rejected", "Date: {date} | Task: {task} | Decided by: {by} | No point is given for this task.\nReason: {note}"),
    },
    # A late proof was filed — its chat opened. To the brigadir (who also got
    # the card with the photos) and every admin.
    "late_proof_filed": {
        "uz": ("{leader} kechikkan isbot yubordi", "Sana: {date} | Vazifa: {task} | Muddat: {deadline}\n«{reason}»"),
        "uz_cyrl": ("{leader} кечиккан исбот юборди", "Сана: {date} | Вазифа: {task} | Муддат: {deadline}\n«{reason}»"),
        "ru": ("{leader} прислал(а) позднее подтверждение", "Дата: {date} | Задача: {task} | Срок: {deadline}\n«{reason}»"),
        "en": ("{leader} filed a late proof", "Date: {date} | Task: {task} | Due: {deadline}\n«{reason}»"),
    },
    "late_proof_message": {
        "uz": ("{author}: kechikkan isbot chatida yangi xabar", "Lider: {leader} | Sana: {date} | Vazifa: {task}\n«{text}»\n\U0001F4CE Fayllar: {files}"),
        "uz_cyrl": ("{author}: кечиккан исбот чатида янги хабар", "Лидер: {leader} | Сана: {date} | Вазифа: {task}\n«{text}»\n\U0001F4CE Файллар: {files}"),
        "ru": ("{author}: новое сообщение в чате позднего подтверждения", "Лидер: {leader} | Дата: {date} | Задача: {task}\n«{text}»\n\U0001F4CE Файлы: {files}"),
        "en": ("{author}: new message in a late-proof chat", "Leader: {leader} | Date: {date} | Task: {task}\n«{text}»\n\U0001F4CE Files: {files}"),
    },
    # An admin @mentioned somebody new in an appeal chat and brought them in.
    # They may write there and hear about every message until the ruling is
    # final; they never rule. `text` is the message that named them.
    "late_proof_invited": {
        "uz": ("{author} sizni kechikkan isbot chatiga qo'shdi", "Lider: {leader} | Sana: {date} | Vazifa: {task}\n«{text}»\nChatda yozishingiz mumkin, har bir xabar haqida xabar olasiz."),
        "uz_cyrl": ("{author} сизни кечиккан исбот чатига қўшди", "Лидер: {leader} | Сана: {date} | Вазифа: {task}\n«{text}»\nЧатда ёзишингиз мумкин, ҳар бир хабар ҳақида хабар оласиз."),
        "ru": ("{author} добавил(а) вас в чат позднего подтверждения", "Лидер: {leader} | Дата: {date} | Задача: {task}\n«{text}»\nВы можете писать в чате и будете получать уведомления о каждом сообщении."),
        "en": ("{author} added you to a late-proof chat", "Leader: {leader} | Date: {date} | Task: {task}\n«{text}»\nYou can write in the chat and will hear about every message."),
    },
    "late_proof_undone": {
        "uz": ("Kechikkan isbot bo'yicha qaror bekor qilindi", "Sana: {date} | Vazifa: {task} | Bekor qildi: {by} | Yana adminlar qarorini kutmoqda, chat qayta ochildi."),
        "uz_cyrl": ("Кечиккан исбот бўйича қарор бекор қилинди", "Сана: {date} | Вазифа: {task} | Бекор қилди: {by} | Яна админлар қарорини кутмоқда, чат қайта очилди."),
        "ru": ("Решение по позднему подтверждению отменено", "Дата: {date} | Задача: {task} | Отменил(а): {by} | Снова ждёт решения администраторов, чат открыт заново."),
        "en": ("The ruling on a late proof was undone", "Date: {date} | Task: {task} | Undone by: {by} | It is waiting on the admins again and its chat is open."),
    },
    "late_proof_undone_sup": {
        "uz": ("Kechikkan isbot bo'yicha qaror bekor qilindi", "Sana: {date} | Vazifa: {task} | Bekor qildi: {by} | Yana brigadir ko'rib chiqishini kutmoqda, chat qayta ochildi."),
        "uz_cyrl": ("Кечиккан исбот бўйича қарор бекор қилинди", "Сана: {date} | Вазифа: {task} | Бекор қилди: {by} | Яна бригадир кўриб чиқишини кутмоқда, чат қайта очилди."),
        "ru": ("Решение по позднему подтверждению отменено", "Дата: {date} | Задача: {task} | Отменил(а): {by} | Снова у бригадира, чат открыт заново."),
        "en": ("The ruling on a late proof was undone", "Date: {date} | Task: {task} | Undone by: {by} | It is back with the brigadir and its chat is open."),
    },
    # ── objections to an AI rejection: the three-stage chain ────────────────
    # A leader files their account of the shift, their brigadir refuses it or
    # makes the case for it, an admin rules. Everybody is told at every stage
    # that takes the decision out of their hands — somebody who explained
    # themselves and heard nothing back learns that explaining is pointless,
    # which is the one outcome that makes the whole chain worthless.
    # From 2026-09-26 the filing opens a CHAT and every party hears about it —
    # the brigadir whose turn it is, every admin, the leader when their
    # brigadir filed it — so the body names no reader's job. The button onto
    # the chat rides on the DM.
    "leader_dispute_filed": {
        "uz": ("{leader} AI qaroriga norozilik bildirdi", "Sana: {date} | Vazifa: {task}\n«{reason}»"),
        "uz_cyrl": ("{leader} AI қарорига норозилик билдирди", "Сана: {date} | Вазифа: {task}\n«{reason}»"),
        "ru": ("{leader} возражает против решения ИИ", "Дата: {date} | Задача: {task}\n«{reason}»"),
        "en": ("{leader} objects to an AI ruling", "Date: {date} | Task: {task}\n«{reason}»"),
    },
    # The same filing when the verdict argued with was an AUTOMATIC check
    # (#1, #8, #9 — services/leader_auto.py), never the AI. One chain for both
    # (leader_dispute.auto_entry); only the words have to tell them apart.
    "leader_dispute_filed_auto": {
        "uz": ("{leader} avtomatik tekshiruv natijasiga norozilik bildirdi", "Sana: {date} | Vazifa: {task}\n«{reason}»"),
        "uz_cyrl": ("{leader} автоматик текширув натижасига норозилик билдирди", "Сана: {date} | Вазифа: {task}\n«{reason}»"),
        "ru": ("{leader} возражает против результата автоматической проверки", "Дата: {date} | Задача: {task}\n«{reason}»"),
        "en": ("{leader} objects to an automatic check result", "Date: {date} | Task: {task}\n«{reason}»"),
    },
    # …and when what was argued with is an ADMIN's own «not done» ruling, made
    # by hand from the register (leader_dispute.KIND_ADMIN, 2026-10-14).
    "leader_dispute_filed_admin": {
        "uz": ("{leader} admin qaroriga norozilik bildirdi", "Sana: {date} | Vazifa: {task}\n«{reason}»"),
        "uz_cyrl": ("{leader} админ қарорига норозилик билдирди", "Сана: {date} | Вазифа: {task}\n«{reason}»"),
        "ru": ("{leader} возражает против решения администратора", "Дата: {date} | Задача: {task}\n«{reason}»"),
        "en": ("{leader} objects to an admin's ruling", "Date: {date} | Task: {task}\n«{reason}»"),
    },
    # …and when what was argued with is the PLATFORM closing the task
    # unsubmitted when its hour ran out (leader_dispute.KIND_DEADLINE, 2026-10-30).
    "leader_dispute_filed_deadline": {
        "uz": ("{leader} muddat o'tgani uchun yopilgan vazifaga norozilik bildirdi", "Sana: {date} | Vazifa: {task}\n«{reason}»"),
        "uz_cyrl": ("{leader} муддат ўтгани учун ёпилган вазифага норозилик билдирди", "Сана: {date} | Вазифа: {task}\n«{reason}»"),
        "ru": ("{leader} возражает: задача закрыта по истечении срока", "Дата: {date} | Задача: {task}\n«{reason}»"),
        "en": ("{leader} objects to a task closed when its deadline passed", "Date: {date} | Task: {task}\n«{reason}»"),
    },
    # One free message in an appeal's chat, to the other two parties.
    "leader_dispute_message": {
        "uz": ("{author}: norozilik chatida yangi xabar", "Lider: {leader} | Sana: {date} | Vazifa: {task}\n«{text}»\n\U0001F4CE Fayllar: {files}"),
        "uz_cyrl": ("{author}: норозилик чатида янги хабар", "Лидер: {leader} | Сана: {date} | Вазифа: {task}\n«{text}»\n\U0001F4CE Файллар: {files}"),
        "ru": ("{author}: новое сообщение в чате возражения", "Лидер: {leader} | Дата: {date} | Задача: {task}\n«{text}»\n\U0001F4CE Файлы: {files}"),
        "en": ("{author}: new message in an objection chat", "Leader: {leader} | Date: {date} | Task: {task}\n«{text}»\n\U0001F4CE Files: {files}"),
    },
    "leader_dispute_invited": {
        "uz": ("{author} sizni norozilik chatiga qo'shdi", "Lider: {leader} | Sana: {date} | Vazifa: {task}\n«{text}»\nChatda yozishingiz mumkin, har bir xabar haqida xabar olasiz."),
        "uz_cyrl": ("{author} сизни норозилик чатига қўшди", "Лидер: {leader} | Сана: {date} | Вазифа: {task}\n«{text}»\nЧатда ёзишингиз мумкин, ҳар бир хабар ҳақида хабар оласиз."),
        "ru": ("{author} добавил(а) вас в чат возражения", "Лидер: {leader} | Дата: {date} | Задача: {task}\n«{text}»\nВы можете писать в чате и будете получать уведомления о каждом сообщении."),
        "en": ("{author} added you to an objection chat", "Leader: {leader} | Date: {date} | Task: {task}\n«{text}»\nYou can write in the chat and will hear about every message."),
    },
    "leader_dispute_uplifted": {
        "uz": ("Norozilik adminlarga yuborildi", "Sana: {date} | Vazifa: {task} | Brigadir: {by}\nIzoh: {note}"),
        "uz_cyrl": ("Норозилик админларга юборилди", "Сана: {date} | Вазифа: {task} | Бригадир: {by}\nИзоҳ: {note}"),
        "ru": ("Возражение передано администраторам", "Дата: {date} | Задача: {task} | Бригадир: {by}\nКомментарий: {note}"),
        "en": ("Objection passed to the admins", "Date: {date} | Task: {task} | Brigadir: {by}\nComment: {note}"),
    },
    # Refused by the BRIGADIR — it never reached an admin, and saying so is the
    # difference between "nobody agreed with you" and "nobody read it".
    "leader_dispute_sup_rejected": {
        "uz": ("Norozilikni brigadir rad etdi", "Sana: {date} | Vazifa: {task} | Rad etdi: {by} | AI qarori kuchida qoladi.\nIzoh: {note}"),
        "uz_cyrl": ("Норозиликни бригадир рад этди", "Сана: {date} | Вазифа: {task} | Рад этди: {by} | AI қарори кучида қолади.\nИзоҳ: {note}"),
        "ru": ("Возражение отклонил бригадир", "Дата: {date} | Задача: {task} | Отклонил(а): {by} | Решение ИИ остаётся в силе.\nКомментарий: {note}"),
        "en": ("The brigadir refused the objection", "Date: {date} | Task: {task} | Refused by: {by} | The AI ruling stands.\nComment: {note}"),
    },
    "leader_dispute_sup_rejected_auto": {
        "uz": ("Norozilikni brigadir rad etdi", "Sana: {date} | Vazifa: {task} | Rad etdi: {by} | Avtomatik tekshiruv natijasi kuchida qoladi.\nIzoh: {note}"),
        "uz_cyrl": ("Норозиликни бригадир рад этди", "Сана: {date} | Вазифа: {task} | Рад этди: {by} | Автоматик текширув натижаси кучида қолади.\nИзоҳ: {note}"),
        "ru": ("Возражение отклонил бригадир", "Дата: {date} | Задача: {task} | Отклонил(а): {by} | Результат автоматической проверки остаётся в силе.\nКомментарий: {note}"),
        "en": ("The brigadir refused the objection", "Date: {date} | Task: {task} | Refused by: {by} | The automatic check result stands.\nComment: {note}"),
    },
    "leader_dispute_sup_rejected_admin": {
        "uz": ("Norozilikni brigadir rad etdi", "Sana: {date} | Vazifa: {task} | Rad etdi: {by} | Admin qarori kuchida qoladi.\nIzoh: {note}"),
        "uz_cyrl": ("Норозиликни бригадир рад этди", "Сана: {date} | Вазифа: {task} | Рад этди: {by} | Админ қарори кучида қолади.\nИзоҳ: {note}"),
        "ru": ("Возражение отклонил бригадир", "Дата: {date} | Задача: {task} | Отклонил(а): {by} | Решение администратора остаётся в силе.\nКомментарий: {note}"),
        "en": ("The brigadir refused the objection", "Date: {date} | Task: {task} | Refused by: {by} | The admin's ruling stands.\nComment: {note}"),
    },
    "leader_dispute_sup_rejected_deadline": {
        "uz": ("Norozilikni brigadir rad etdi", "Sana: {date} | Vazifa: {task} | Rad etdi: {by} | Vazifa bajarilmagan bo'lib qoladi.\nIzoh: {note}"),
        "uz_cyrl": ("Норозиликни бригадир рад этди", "Сана: {date} | Вазифа: {task} | Рад этди: {by} | Вазифа бажарилмаган бўлиб қолади.\nИзоҳ: {note}"),
        "ru": ("Возражение отклонил бригадир", "Дата: {date} | Задача: {task} | Отклонил(а): {by} | Задача остаётся невыполненной.\nКомментарий: {note}"),
        "en": ("The brigadir refused the objection", "Date: {date} | Task: {task} | Refused by: {by} | The task stays not done.\nComment: {note}"),
    },
    # ── automatic checklist tasks (services/leader_auto.py) ──────────────────
    # Three messages, and the two result ones go out on a PASS as well as a
    # fail. Points now come off without anybody pressing anything, and a
    # deduction discovered at the end of the month is how trust in the platform
    # dies — the pass is the receipt that makes the failure readable as a
    # verdict rather than an accusation out of nowhere.
    "leader_auto_soon": {
        "uz": ("Avtomatik tekshiruv yaqinlashdi",
               "⏳ Vazifa: {task}\n🕐 Tekshiruv: {time} · {date}\n"
               "Bu vazifani tizim o'zi tekshiradi — rasm yubormaysiz. "
               "Ma'lumotlarni belgilangan vaqtgacha kiriting."),
        "uz_cyrl": ("Автоматик текширув яқинлашди",
                    "⏳ Вазифа: {task}\n🕐 Текширув: {time} · {date}\n"
                    "Бу вазифани тизим ўзи текширади — расм юбормайсиз. "
                    "Маълумотларни белгиланган вақтгача киритинг."),
        "ru": ("Скоро автоматическая проверка",
               "⏳ Задача: {task}\n🕐 Проверка: {time} · {date}\n"
               "Эту задачу проверяет система — фото отправлять не нужно. "
               "Внесите данные до указанного времени."),
        "en": ("Automatic check coming up",
               "⏳ Task: {task}\n🕐 Check: {time} · {date}\n"
               "The system checks this task itself — no photo needed. "
               "Enter the data before that hour."),
    },
    # From 2026-09-21 the warning is PER CHECK, because the three checks are
    # three different jobs and "enter the data before that hour" named none of
    # them. These rows are the BELL (and the DM fallback of last resort): what
    # to do, where, by when — and no live figures, since a bell row is read at
    # view time and a completion printed an hour ago is no longer true. The DM
    # itself is the card in `services/leader_auto_rich.py`. Page and control
    # names are the UI's own per language (`nav.*` / `production.*` /
    # `concerns.*` in translations.js) — rename one there, rename it here.
    # «leader_auto_soon» above stays for bell rows written before the split.
    "leader_auto_soon_plan_pct": {
        "uz": ("Avtomatik tekshiruv: {time}",
               "📋 Vazifa: {task}\n🕐 Tekshiruv: {time} · {date}\n"
               "📍 Qayerda: «Zagruzka fayli» → «Pozitsiyalar»\n"
               "1. Har bir pozitsiyaning «Fakt» katagiga hozirgacha ishlab chiqarilgan miqdorni kiriting.\n"
               "2. Sahifa tepasidagi «Bajarish %» 50% dan kam bo'lmasin.\n"
               "Tizim {time} da sahifani o'zi o'qiydi — rasm yubormaysiz."),
        "uz_cyrl": ("Автоматик текширув: {time}",
                    "📋 Вазифа: {task}\n🕐 Текширув: {time} · {date}\n"
                    "📍 Қаерда: «Загрузка файли» → «Позициялар»\n"
                    "1. Ҳар бир позициянинг «Факт» катагига ҳозиргача ишлаб чиқарилган миқдорни киритинг.\n"
                    "2. Саҳифа тепасидаги «Бажариш %» 50% дан кам бўлмасин.\n"
                    "Тизим {time} да саҳифани ўзи ўқийди — расм юбормайсиз."),
        "ru": ("Автоматическая проверка: {time}",
               "📋 Задача: {task}\n🕐 Проверка: {time} · {date}\n"
               "📍 Где: «Файл загрузки» → «Позиции»\n"
               "1. В «Факт» каждой позиции внесите объём, произведённый к этому часу.\n"
               "2. «Вып %» вверху страницы — не ниже 50%.\n"
               "В {time} система сама прочитает страницу — фото не нужно."),
        "en": ("Automatic check at {time}",
               "📋 Task: {task}\n🕐 Check: {time} · {date}\n"
               "📍 Where: «Workload file» → «Positions»\n"
               "1. In each position's «Actual» enter the quantity produced so far.\n"
               "2. «Compl. %» at the top of the page must be at least 50%.\n"
               "At {time} the system reads the page itself — no photo needed."),
    },
    "leader_auto_soon_plan_staffing": {
        "uz": ("Avtomatik tekshiruv: {time}",
               "📋 Vazifa: {task}\n🕐 Tekshiruv: {time} · {date}\n"
               "📍 Qayerda: «Zagruzka fayli» → «Pozitsiyalar» va «Odamlar soni»\n"
               "1. «Pozitsiyalar»: bugungi pozitsiyalarda «REJA» 0 dan katta bo'lsin.\n"
               "2. «Odamlar soni»: har bir yacheykangizning «Bugungi fakt» katagiga bugun ishlayotgan odam sonini kiriting.\n"
               "Tizim {time} da sahifani o'zi o'qiydi — rasm yubormaysiz."),
        "uz_cyrl": ("Автоматик текширув: {time}",
                    "📋 Вазифа: {task}\n🕐 Текширув: {time} · {date}\n"
                    "📍 Қаерда: «Загрузка файли» → «Позициялар» ва «Одамлар сони»\n"
                    "1. «Позициялар»: бугунги позицияларда «РЕЖА» 0 дан катта бўлсин.\n"
                    "2. «Одамлар сони»: ҳар бир ячейкангизнинг «Бугунги факт» катагига бугун ишлаётган одам сонини киритинг.\n"
                    "Тизим {time} да саҳифани ўзи ўқийди — расм юбормайсиз."),
        "ru": ("Автоматическая проверка: {time}",
               "📋 Задача: {task}\n🕐 Проверка: {time} · {date}\n"
               "📍 Где: «Файл загрузки» → «Позиции» и «Количество людей»\n"
               "1. «Позиции»: у сегодняшних позиций «ПЛАН» больше 0.\n"
               "2. «Количество людей»: в «Факт на день» каждой вашей ячейки — число работающих сегодня.\n"
               "В {time} система сама прочитает страницу — фото не нужно."),
        "en": ("Automatic check at {time}",
               "📋 Task: {task}\n🕐 Check: {time} · {date}\n"
               "📍 Where: «Workload file» → «Positions» and «Headcount»\n"
               "1. «Positions»: today's positions carry a «PLAN» above 0.\n"
               "2. «Headcount»: in «Today's actual» of each of your cells, enter the people working today.\n"
               "At {time} the system reads the page itself — no photo needed."),
    },
    "leader_auto_soon_concerns": {
        "uz": ("Avtomatik tekshiruv: {time}",
               "📋 Vazifa: {task}\n🕐 Tekshiruv: {time} · {date}\n"
               "📍 Qayerda: «Xavotirlar» sahifasi\n"
               "1. «Xavotir qo'shish» — yacheykada ishga nima to'sqinlik qilayotganini yozing.\n"
               "2. Xodimlaringiz yacheykangizga yozgan xavotir ham hisobga olinadi.\n"
               "Tizim {time} da o'zi tekshiradi — rasm yubormaysiz."),
        "uz_cyrl": ("Автоматик текширув: {time}",
                    "📋 Вазифа: {task}\n🕐 Текширув: {time} · {date}\n"
                    "📍 Қаерда: «Хавотирлар» саҳифаси\n"
                    "1. «Хавотир қўшиш» — ячейкада ишга нима тўсқинлик қилаётганини ёзинг.\n"
                    "2. Ходимларингиз ячейкангизга ёзган хавотир ҳам ҳисобга олинади.\n"
                    "Тизим {time} да ўзи текширади — расм юбормайсиз."),
        "ru": ("Автоматическая проверка: {time}",
               "📋 Задача: {task}\n🕐 Проверка: {time} · {date}\n"
               "📍 Где: страница «Обеспокоенности»\n"
               "1. «Добавить обеспокоенность» — опишите, что мешает работе в ячейке.\n"
               "2. Обеспокоенность, которую ваши работники написали на вашу ячейку, тоже учитывается.\n"
               "В {time} система проверит сама — фото не нужно."),
        "en": ("Automatic check at {time}",
               "📋 Task: {task}\n🕐 Check: {time} · {date}\n"
               "📍 Where: the «Concerns» page\n"
               "1. «Add concern» — write what is holding up work in the cell.\n"
               "2. A concern your workers wrote to your cell counts as well.\n"
               "At {time} the system checks it itself — no photo needed."),
    },
    "leader_auto_soon_staff_list": {
        "uz": ("Avtomatik tekshiruv: {time}",
               "📋 Vazifa: {task}\n🕐 Tekshiruv: {time} · {date}\n"
               "📍 Qayerda: «Ish grafigi» sahifasi\n"
               "1. Yacheykangiz kartasini oching.\n"
               "2. Ro'yxatdagi har bir xodim uchun «Keladi» yoki «Kelmaydi» ni belgilang — rejasi bor har bir yacheykangizda.\n"
               "Tizim {time} da ro'yxatni o'zi tekshiradi — rasm yubormaysiz."),
        "uz_cyrl": ("Автоматик текширув: {time}",
                    "📋 Вазифа: {task}\n🕐 Текширув: {time} · {date}\n"
                    "📍 Қаерда: «Иш графиги» саҳифаси\n"
                    "1. Ячейкангиз картасини очинг.\n"
                    "2. Рўйхатдаги ҳар бир ходим учун «Келади» ёки «Келмайди» ни белгиланг — режаси бор ҳар бир ячейкангизда.\n"
                    "Тизим {time} да рўйхатни ўзи текширади — расм юбормайсиз."),
        "ru": ("Автоматическая проверка: {time}",
               "📋 Задача: {task}\n🕐 Проверка: {time} · {date}\n"
               "📍 Где: страница «График работы»\n"
               "1. Откройте карточку своей ячейки.\n"
               "2. Отметьте каждого работника в списке: «Выйдет» или «Не выйдет» — в каждой вашей ячейке с планом.\n"
               "В {time} система сама проверит список — фото не нужно."),
        "en": ("Automatic check at {time}",
               "📋 Task: {task}\n🕐 Check: {time} · {date}\n"
               "📍 Where: the «Work schedule» page\n"
               "1. Open your cell's card.\n"
               "2. Mark every worker on the list «Coming» or «Not coming» — in each of your cells that has a plan.\n"
               "At {time} the system checks the list itself — no photo needed."),
    },
    "leader_auto_soon_defects": {
        "uz": ("Avtomatik tekshiruv: {time}",
               "📋 Vazifa: {task}\n🕐 Tekshiruv: {time} · {date}\n"
               "📍 Qayerda: «Nuqsonlar» sahifasi\n"
               "1. Ishlagan har bir yacheykangizni va undagi har bir SKUni oching.\n"
               "2. Kamida bitta qatorga nuqsonlar sonini yozing. Nuqson bo'lmasa — 0. Bo'sh qator javob emas.\n"
               "Tizim {time} da o'zi tekshiradi — rasm yubormaysiz."),
        "uz_cyrl": ("Автоматик текширув: {time}",
                    "📋 Вазифа: {task}\n🕐 Текширув: {time} · {date}\n"
                    "📍 Қаерда: «Нуқсонлар» саҳифаси\n"
                    "1. Ишлаган ҳар бир ячейкангизни ва ундаги ҳар бир SKUни очинг.\n"
                    "2. Камида битта қаторга нуқсонлар сонини ёзинг. Нуқсон бўлмаса — 0. Бўш қатор жавоб эмас.\n"
                    "Тизим {time} да ўзи текширади — расм юбормайсиз."),
        "ru": ("Автоматическая проверка: {time}",
               "📋 Задача: {task}\n🕐 Проверка: {time} · {date}\n"
               "📍 Где: страница «Браки»\n"
               "1. Откройте каждую свою работавшую ячейку и каждый её SKU.\n"
               "2. Впишите количество дефектов хотя бы в одну строку. Нет дефектов — впишите 0. Пустая строка — не ответ.\n"
               "В {time} система проверит сама — фото не нужно."),
        "en": ("Automatic check at {time}",
               "📋 Task: {task}\n🕐 Check: {time} · {date}\n"
               "📍 Where: the «Defects» page\n"
               "1. Open each of your cells that worked, and every SKU in it.\n"
               "2. Type the number of defects on at least one line. No defects — type 0. An empty line is not an answer.\n"
               "At {time} the system checks it itself — no photo needed."),
    },
    # `{facts}` is one line for #1 / #8 / #9 and several labelled lines for
    # #11 (`leader_auto.staff_list_lines`), so it sits under the reason.
    "leader_auto_passed": {
        "uz": ("Vazifa bajarildi", "✅ {task}\n🕐 {time} · {date}\n{why}\n{facts}"),
        "uz_cyrl": ("Вазифа бажарилди", "✅ {task}\n🕐 {time} · {date}\n{why}\n{facts}"),
        "ru": ("Задача выполнена", "✅ {task}\n🕐 {time} · {date}\n{why}\n{facts}"),
        "en": ("Task passed", "✅ {task}\n🕐 {time} · {date}\n{why}\n{facts}"),
    },
    "leader_auto_failed": {
        "uz": ("Vazifa bajarilmadi", "✖️ {task}\n🕐 {time} · {date}\n{why}\n{facts}"),
        "uz_cyrl": ("Вазифа бажарилмади", "✖️ {task}\n🕐 {time} · {date}\n{why}\n{facts}"),
        "ru": ("Задача не выполнена", "✖️ {task}\n🕐 {time} · {date}\n{why}\n{facts}"),
        "en": ("Task not done", "✖️ {task}\n🕐 {time} · {date}\n{why}\n{facts}"),
    },
    # The follow-up to a failed #11 verdict: the «Ish grafigi» list has been
    # completed since the check — when, and how long after the hour
    # (`leader_auto.stamp_late_fills`). The verdict itself does not move.
    "leader_auto_filled_late": {
        "uz": ("Ro'yxat tekshiruvdan keyin to'ldirildi",
               "📋 {task}\n🕐 {time} · {date}\n{facts}\n«Ish grafigi» tekshiruv vaqtidan keyin to'liq to'ldirildi — tekshiruv natijasi o'z-o'zidan o'zgarmaydi."),
        "uz_cyrl": ("Рўйхат текширувдан кейин тўлдирилди",
                    "📋 {task}\n🕐 {time} · {date}\n{facts}\n«Иш графиги» текширув вақтидан кейин тўлиқ тўлдирилди — текширув натижаси ўз-ўзидан ўзгармайди."),
        "ru": ("Список заполнен после проверки",
               "📋 {task}\n🕐 {time} · {date}\n{facts}\n«График работы» заполнен полностью после проверки — результат проверки сам по себе не меняется."),
        "en": ("List filled after the check",
               "📋 {task}\n🕐 {time} · {date}\n{facts}\nThe work schedule was fully filled after the check — the verdict does not change by itself."),
    },
    # A camera proof refused for its date because the camera PAGE showed an old
    # time (docs/checklist-camera.md «The clock»), counted again once its real
    # arrival time was judged — one notice per restored task, sent once by
    # `startup.camera_clock_notify_dec25`. `{time}` is when the photo arrived.
    "leader_proof_clock_restored": {
        "uz": ("Vazifa hisobga qaytarildi",
               "✅ {task}\n📅 {date}\nRasm sana bo'yicha rad etilgan edi: kamera sahifasi eski vaqtni ko'rsatgan. Rasm aslida {time} da kelgan — vazifa bajarilgan deb hisoblanadi.\nXato platformada edi, sizda emas."),
        "uz_cyrl": ("Вазифа ҳисобга қайтарилди",
                    "✅ {task}\n📅 {date}\nРасм сана бўйича рад этилган эди: камера саҳифаси эски вақтни кўрсатган. Расм аслида {time} да келган — вазифа бажарилган деб ҳисобланади.\nХато платформада эди, сизда эмас."),
        "ru": ("Задача снова засчитана",
               "✅ {task}\n📅 {date}\nФото было отклонено по дате: страница камеры показывала старое время. На самом деле фото пришло {time} — задача засчитана как выполненная.\nОшибка была на стороне платформы, не вашей."),
        "en": ("Task counted again",
               "✅ {task}\n📅 {date}\nThe photo was refused for its date: the camera page showed an old time. The photo really arrived at {time} — the task counts as done.\nThe fault was the platform's, not yours."),
    },
    "leader_dispute_approved": {
        "uz": ("Norozilik qabul qilindi", "Sana: {date} | Vazifa: {task} | Hal qildi: {by} | Vazifa yana bajarilgan deb hisoblanadi.\nIzoh: {note}"),
        "uz_cyrl": ("Норозилик қабул қилинди", "Сана: {date} | Вазифа: {task} | Ҳал қилди: {by} | Вазифа яна бажарилган деб ҳисобланади.\nИзоҳ: {note}"),
        "ru": ("Возражение принято", "Дата: {date} | Задача: {task} | Решил(а): {by} | Задача снова засчитана как выполненная.\nКомментарий: {note}"),
        "en": ("Objection upheld", "Date: {date} | Task: {task} | Decided by: {by} | The task counts as done again.\nComment: {note}"),
    },
    # «Sabab» and not «Izoh»: an admin's refusal cannot be made without one, so
    # the word says it is the reason and not an optional remark. The stage-1
    # twin above keeps «Izoh», because there it really is optional.
    "leader_dispute_rejected": {
        "uz": ("Norozilik rad etildi", "Sana: {date} | Vazifa: {task} | Hal qildi: {by} | Vazifa bajarilmagan bo'lib qoladi.\nSabab: {note}"),
        "uz_cyrl": ("Норозилик рад этилди", "Сана: {date} | Вазифа: {task} | Ҳал қилди: {by} | Вазифа бажарилмаган бўлиб қолади.\nСабаб: {note}"),
        "ru": ("Возражение отклонено", "Дата: {date} | Задача: {task} | Решил(а): {by} | Задача остаётся незачтённой.\nПричина: {note}"),
        "en": ("Objection refused", "Date: {date} | Task: {task} | Decided by: {by} | The task stays not done.\nReason: {note}"),
    },
    # The ruling above taken back. From 2026-09-26 an undo REOPENS the
    # objection at the stage the ruling was made at, and its chat with it —
    # `_sup` when it goes back to the brigadir. `{by}` is who took it back.
    "leader_dispute_undone": {
        "uz": ("Norozilik bo'yicha qaror bekor qilindi", "Sana: {date} | Vazifa: {task} | Bekor qildi: {by} | Norozilik yana adminlar qarorini kutmoqda, chat qayta ochildi."),
        "uz_cyrl": ("Норозилик бўйича қарор бекор қилинди", "Сана: {date} | Вазифа: {task} | Бекор қилди: {by} | Норозилик яна админлар қарорини кутмоқда, чат қайта очилди."),
        "ru": ("Решение по возражению отменено", "Дата: {date} | Задача: {task} | Отменил(а): {by} | Возражение снова ждёт решения администраторов, чат открыт заново."),
        "en": ("The ruling on the objection was undone", "Date: {date} | Task: {task} | Undone by: {by} | The objection is waiting on the admins again and its chat is open."),
    },
    "leader_dispute_undone_sup": {
        "uz": ("Norozilik bo'yicha qaror bekor qilindi", "Sana: {date} | Vazifa: {task} | Bekor qildi: {by} | Norozilik yana brigadir ko'rib chiqishini kutmoqda, chat qayta ochildi."),
        "uz_cyrl": ("Норозилик бўйича қарор бекор қилинди", "Сана: {date} | Вазифа: {task} | Бекор қилди: {by} | Норозилик яна бригадир кўриб чиқишини кутмоқда, чат қайта очилди."),
        "ru": ("Решение по возражению отменено", "Дата: {date} | Задача: {task} | Отменил(а): {by} | Возражение снова у бригадира, чат открыт заново."),
        "en": ("The ruling on the objection was undone", "Date: {date} | Task: {task} | Undone by: {by} | The objection is back with the brigadir and its chat is open."),
    },
    "leader_proof_requeried": {
        "uz": ("Dalil rasmini qayta yuboring", "Sana: {date} | Vazifa: {task} | So'radi: {by} | Hozircha baho o'zgargani yo'q — yangi rasm yuklang."),
        "uz_cyrl": ("Далил расмини қайта юборинг", "Сана: {date} | Вазифа: {task} | Сўради: {by} | Ҳозирча баҳо ўзгаргани йўқ — янги расм юкланг."),
        "ru": ("Нужно переснять подтверждение", "Дата: {date} | Задача: {task} | Запросил(а): {by} | Оценка пока не изменена — загрузите новое фото."),
        "en": ("Please re-file your proof", "Date: {date} | Task: {task} | Requested by: {by} | Nothing has been deducted yet — upload a new photo."),
    },
    "new_edit_request": {
        "uz": ("{supervisor_name} tahrirlash so'rovi yubordi", "Xodim: {worker_name} | Sana: {date}"),
        "uz_cyrl": ("{supervisor_name} таҳрирлаш сўрови юборди", "Ходим: {worker_name} | Сана: {date}"),
        "ru": ("Запрос на редактирование от {supervisor_name}", "Сотрудник: {worker_name} | Дата: {date}"),
        "en": ("New edit request from {supervisor_name}", "Worker: {worker_name} | Date: {date}"),
    },
    "new_delete_request": {
        "uz": ("{supervisor_name} o'chirish so'rovi yubordi", "Xodim: {worker_name} | Sana: {date}"),
        "uz_cyrl": ("{supervisor_name} ўчириш сўрови юборди", "Ходим: {worker_name} | Сана: {date}"),
        "ru": ("Запрос на удаление от {supervisor_name}", "Сотрудник: {worker_name} | Дата: {date}"),
        "en": ("New delete request from {supervisor_name}", "Worker: {worker_name} | Date: {date}"),
    },
    "bulk_delete_request": {
        "uz": ("{supervisor_name} ommaviy o'chirish so'rovi yubordi", "{count} xodim | Sana: {date}"),
        "uz_cyrl": ("{supervisor_name} оммавий ўчириш сўрови юборди", "{count} ходим | Сана: {date}"),
        "ru": ("Массовый запрос на удаление от {supervisor_name}", "{count} сотр. | Дата: {date}"),
        "en": ("Bulk delete request from {supervisor_name}", "{count} worker(s) | Date: {date}"),
    },
    "request_approved_supervisor": {
        "uz": ("So'rovingiz tasdiqlandi", "Xodim: {worker_name} | Sana: {date} | Tasdiqladi: {processor_name}"),
        "uz_cyrl": ("Сўровингиз тасдиқланди", "Ходим: {worker_name} | Сана: {date} | Тасдиқлади: {processor_name}"),
        "ru": ("Ваш запрос одобрен", "Сотрудник: {worker_name} | Дата: {date} | Одобрил(а): {processor_name}"),
        "en": ("Your request was approved", "Worker: {worker_name} | Date: {date} | By: {processor_name}"),
    },
    "request_rejected_supervisor": {
        "uz": ("So'rovingiz rad etildi", "Xodim: {worker_name} | Sana: {date} | Rad etdi: {processor_name}"),
        "uz_cyrl": ("Сўровингиз рад этилди", "Ходим: {worker_name} | Сана: {date} | Рад этди: {processor_name}"),
        "ru": ("Ваш запрос отклонён", "Сотрудник: {worker_name} | Дата: {date} | Отклонил(а): {processor_name}"),
        "en": ("Your request was rejected", "Worker: {worker_name} | Date: {date} | By: {processor_name}"),
    },
    "request_approved_others": {
        "uz": ("{processor_name} so'rovni tasdiqladi", "Brigadir: {supervisor_name} | Xodim: {worker_name} | Sana: {date}"),
        "uz_cyrl": ("{processor_name} сўровни тасдиқлади", "Бригадир: {supervisor_name} | Ходим: {worker_name} | Сана: {date}"),
        "ru": ("Запрос одобрен: {processor_name}", "Бригадир: {supervisor_name} | Сотрудник: {worker_name} | Дата: {date}"),
        "en": ("Request approved by {processor_name}", "Supervisor: {supervisor_name} | Worker: {worker_name} | Date: {date}"),
    },
    "request_rejected_others": {
        "uz": ("{processor_name} so'rovni rad etdi", "Brigadir: {supervisor_name} | Xodim: {worker_name} | Sana: {date}"),
        "uz_cyrl": ("{processor_name} сўровни рад этди", "Бригадир: {supervisor_name} | Ходим: {worker_name} | Сана: {date}"),
        "ru": ("Запрос отклонён: {processor_name}", "Бригадир: {supervisor_name} | Сотрудник: {worker_name} | Дата: {date}"),
        "en": ("Request rejected by {processor_name}", "Supervisor: {supervisor_name} | Worker: {worker_name} | Date: {date}"),
    },
    "request_undone": {
        "uz": ("So'rov bekor qilindi", "Xodim: {worker_name} | Sana: {date} | Bekor qildi: {undoer}"),
        "uz_cyrl": ("Сўров бекор қилинди", "Ходим: {worker_name} | Сана: {date} | Бекор қилди: {undoer}"),
        "ru": ("Запрос отменён", "Сотрудник: {worker_name} | Дата: {date} | Отменил(а): {undoer}"),
        "en": ("A request was undone", "Worker: {worker_name} | Date: {date} | By: {undoer}"),
    },
    "admin_record_edited": {
        "uz": ("Admin xodim yozuvini tahrirladi", "Xodim: {worker_name} | Sana: {date} | Kim: {admin_name}"),
        "uz_cyrl": ("Админ ходим ёзувини таҳрирлади", "Ходим: {worker_name} | Сана: {date} | Ким: {admin_name}"),
        "ru": ("Администратор отредактировал запись", "Сотрудник: {worker_name} | Дата: {date} | Кто: {admin_name}"),
        "en": ("Admin edited a worker record", "Worker: {worker_name} | Date: {date} | By: {admin_name}"),
    },
    "admin_record_deleted": {
        "uz": ("Admin xodim yozuvini o'chirdi", "Xodim: {worker_name} | Sana: {date} | Kim: {admin_name}"),
        "uz_cyrl": ("Админ ходим ёзувини ўчирди", "Ходим: {worker_name} | Сана: {date} | Ким: {admin_name}"),
        "ru": ("Администратор удалил запись", "Сотрудник: {worker_name} | Дата: {date} | Кто: {admin_name}"),
        "en": ("Admin deleted a worker record", "Worker: {worker_name} | Date: {date} | By: {admin_name}"),
    },
    "worker_exchange_created": {
        "uz": ("{actor_name} xodim almashinuvi yaratdi", "{count} xodim → {target} | Sana: {date}"),
        "uz_cyrl": ("{actor_name} ходим алмашинуви яратди", "{count} ходим → {target} | Сана: {date}"),
        "ru": ("Новый обмен сотрудниками от {actor_name}", "{count} сотр. → {target} | Дата: {date}"),
        "en": ("New worker exchange from {actor_name}", "{count} worker(s) → {target} | Date: {date}"),
    },
    "worker_exchange_approved": {
        "uz": ("Xodim almashinuvi tasdiqlandi", "{count} xodim → {target} | Sana: {date}"),
        "uz_cyrl": ("Ходим алмашинуви тасдиқланди", "{count} ходим → {target} | Сана: {date}"),
        "ru": ("Обмен сотрудниками одобрен", "{count} сотр. → {target} | Дата: {date}"),
        "en": ("Worker exchange approved", "{count} worker(s) → {target} | Date: {date}"),
    },
    "worker_exchange_cancelled": {
        "uz": ("Xodim almashinuvi bekor qilindi", "{count} xodim → {target} | Sana: {date}"),
        "uz_cyrl": ("Ходим алмашинуви бекор қилинди", "{count} ходим → {target} | Сана: {date}"),
        "ru": ("Обмен сотрудниками отменён", "{count} сотр. → {target} | Дата: {date}"),
        "en": ("Worker exchange cancelled", "{count} worker(s) → {target} | Date: {date}"),
    },
    "document_rejected": {
        "uz": ("{actor_name} hujjatingizni rad etdi", "{doc_label} | Sana: {date}"),
        "uz_cyrl": ("{actor_name} ҳужжатингизни рад этди", "{doc_label} | Сана: {date}"),
        "ru": ("{actor_name} отклонил(а) ваш документ", "{doc_label} | Дата: {date}"),
        "en": ("{actor_name} rejected your document", "{doc_label} | Date: {date}"),
    },
    # The concern family shares ONE body shape, and every row is written the same
    # way: «quoted content» on its own line, then a blank line, then one
    #   {emoji} {Label}: {placeholder}
    # fact per line. The old single-line «Label: v | Label: v | Label: v» run-on
    # wrapped into three lines of names on a phone before the reader reached the
    # thing that had happened.
    #
    # That row shape is a contract, not decoration: _render_body reads it to
    # build the rich Telegram DM (<blockquote> for the quoted words, <b> for the
    # label — see _NOTIF_TG_ICON), so the DM and the bell come from THIS string
    # and cannot drift the way two hand-kept tables would. A row whose value is
    # empty (no leader snapshot, no reason) drops out whole, so every label here
    # is optional.
    #
    # The REGISTER NUMBER leads the facts on every one of them (`concern_no`,
    # _no() in routers/concerns.py — the same «№» the page prints). A DM quoting
    # 160 characters of somebody's free text is not an address: the reader who
    # goes looking for it in the register had nothing to search by, and two
    # concerns about the same jam read identically. It is a row and not part of
    # the TITLE for one reason — _mk_notif formats the title with .format(**values)
    # and would KeyError on every notice stored before this param existed, while
    # a single-placeholder row simply drops out for them.
    "concern_created": {
        "uz": ("Yangi xavotir qo'shildi", "«{concern}»\n\n🔢 №: {concern_no}\n👤 Lider: {leader_name}\n🙋 Xavotir egasi: {owner}\n📅 Sana: {date}"),
        "uz_cyrl": ("Янги хавотир қўшилди", "«{concern}»\n\n🔢 №: {concern_no}\n👤 Лидер: {leader_name}\n🙋 Хавотир эгаси: {owner}\n📅 Сана: {date}"),
        "ru": ("Добавлено новое опасение", "«{concern}»\n\n🔢 №: {concern_no}\n👤 Лидер: {leader_name}\n🙋 Владелец: {owner}\n📅 Дата: {date}"),
        "en": ("New concern added", "“{concern}”\n\n🔢 No: {concern_no}\n👤 Leader: {leader_name}\n🙋 Owner: {owner}\n📅 Date: {date}"),
    },
    "concern_assigned": {
        "uz": ("{actor_name} nomingizga xavotir qo'shdi", "«{concern}»\n\n🔢 №: {concern_no}\n🙋 Xavotir egasi: {owner}\n📅 Sana: {date}"),
        "uz_cyrl": ("{actor_name} номингизга хавотир қўшди", "«{concern}»\n\n🔢 №: {concern_no}\n🙋 Хавотир эгаси: {owner}\n📅 Сана: {date}"),
        "ru": ("{actor_name} добавил(а) опасение на ваше имя", "«{concern}»\n\n🔢 №: {concern_no}\n🙋 Владелец: {owner}\n📅 Дата: {date}"),
        "en": ("{actor_name} added a concern for you", "“{concern}”\n\n🔢 No: {concern_no}\n🙋 Owner: {owner}\n📅 Date: {date}"),
    },
    # A concern's level changed and the reader is NOT the receiving handler —
    # the brigadir of the unit it is about, and the cell's leader, stay in the
    # loop instead of watching it vanish upwards. The receiving handler gets
    # concern_escalated / concern_returned ("… to you") instead.
    "concern_moved": {
        "uz": ("Xavotir {level_label} darajasiga o'tdi", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Sabab: {reason}\n✍️ Kim: {actor_name}\n👤 Lider: {leader_name}\n📅 Sana: {moved_on}\n🗓 Yaratilgan: {date}"),
        "uz_cyrl": ("Хавотир {level_label} даражасига ўтди", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Сабаб: {reason}\n✍️ Ким: {actor_name}\n👤 Лидер: {leader_name}\n📅 Сана: {moved_on}\n🗓 Яратилган: {date}"),
        "ru": ("Опасение передано на уровень «{level_label}»", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Причина: {reason}\n✍️ Кто: {actor_name}\n👤 Лидер: {leader_name}\n📅 Дата: {moved_on}\n🗓 Создано: {date}"),
        "en": ("A concern moved to {level_label}", "“{concern}”\n\n🔢 No: {concern_no}\n📝 Reason: {reason}\n✍️ By: {actor_name}\n👤 Leader: {leader_name}\n📅 Date: {moved_on}\n🗓 Created: {date}"),
    },
    # The concern's holder took it into work — and, since 2026-09-23, that is the
    # moment its DEADLINE is set: the receiver says how many days they need, the
    # creator no longer does. So the notice is about the deadline, printed as
    # the day it runs out (`due`, formatted per viewer in _notif_values).
    "concern_started": {
        "uz": ("{actor_name} xavotirni ishga oldi", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Muddat: {due}\n👤 Lider: {leader_name}\n📅 Sana: {date}"),
        "uz_cyrl": ("{actor_name} хавотирни ишга олди", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Муддат: {due}\n👤 Лидер: {leader_name}\n📅 Сана: {date}"),
        "ru": ("{actor_name} взял(а) опасение в работу", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Срок: {due}\n👤 Лидер: {leader_name}\n📅 Дата: {date}"),
        "en": ("{actor_name} started work on a concern", "“{concern}”\n\n🔢 No: {concern_no}\n⏳ Deadline: {due}\n👤 Leader: {leader_name}\n📅 Date: {date}"),
    },
    # The resolution note leads the body for the same reason the move reason does
    # on concern_moved: "X closed it" without HOW is a line nobody can act on,
    # and the note is mandatory at every door that flips a concern to done.
    # Legacy notices carry no solution param, so the row simply drops out.
    "concern_resolved": {
        "uz": ("{actor_name} xavotirni hal qildi", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Yechim: {solution}\n👤 Lider: {leader_name}\n📅 Sana: {date}"),
        "uz_cyrl": ("{actor_name} хавотирни ҳал қилди", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Ечим: {solution}\n👤 Лидер: {leader_name}\n📅 Сана: {date}"),
        "ru": ("{actor_name} закрыл(а) опасение", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Решение: {solution}\n👤 Лидер: {leader_name}\n📅 Дата: {date}"),
        "en": ("{actor_name} resolved a concern", "“{concern}”\n\n🔢 No: {concern_no}\n📝 Solution: {solution}\n👤 Leader: {leader_name}\n📅 Date: {date}"),
    },
    # Both carry the deadline row too — reopened straight into work, or its
    # holder moving the deadline — and it drops out whenever `due` is blank,
    # which it is for every notice stored before it existed.
    "concern_reopened": {
        "uz": ("{actor_name} xavotirni qayta ochdi", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Muddat: {due}\n👤 Lider: {leader_name}\n📅 Sana: {date}"),
        "uz_cyrl": ("{actor_name} хавотирни қайта очди", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Муддат: {due}\n👤 Лидер: {leader_name}\n📅 Сана: {date}"),
        "ru": ("{actor_name} переоткрыл(а) опасение", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Срок: {due}\n👤 Лидер: {leader_name}\n📅 Дата: {date}"),
        "en": ("{actor_name} reopened a concern", "“{concern}”\n\n🔢 No: {concern_no}\n⏳ Deadline: {due}\n👤 Leader: {leader_name}\n📅 Date: {date}"),
    },
    "concern_edited": {
        "uz": ("{actor_name} xavotirni tahrirladi", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Muddat: {due}\n👤 Lider: {leader_name}\n📅 Sana: {date}"),
        "uz_cyrl": ("{actor_name} хавотирни таҳрирлади", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Муддат: {due}\n👤 Лидер: {leader_name}\n📅 Сана: {date}"),
        "ru": ("{actor_name} изменил(а) опасение", "«{concern}»\n\n🔢 №: {concern_no}\n⏳ Срок: {due}\n👤 Лидер: {leader_name}\n📅 Дата: {date}"),
        "en": ("{actor_name} edited a concern", "“{concern}”\n\n🔢 No: {concern_no}\n⏳ Deadline: {due}\n👤 Leader: {leader_name}\n📅 Date: {date}"),
    },
    "concern_escalated": {
        "uz": ("{actor_name} xavotirni sizga yo'naltirdi", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Sabab: {reason}\n📍 Daraja: {level_label}\n👤 Lider: {leader_name}\n📅 Sana: {moved_on}\n🗓 Yaratilgan: {date}"),
        "uz_cyrl": ("{actor_name} хавотирни сизга йўналтирди", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Сабаб: {reason}\n📍 Даража: {level_label}\n👤 Лидер: {leader_name}\n📅 Сана: {moved_on}\n🗓 Яратилган: {date}"),
        "ru": ("{actor_name} передал(а) вам опасение", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Причина: {reason}\n📍 Уровень: {level_label}\n👤 Лидер: {leader_name}\n📅 Дата: {moved_on}\n🗓 Создано: {date}"),
        "en": ("{actor_name} escalated a concern to you", "“{concern}”\n\n🔢 No: {concern_no}\n📝 Reason: {reason}\n📍 Level: {level_label}\n👤 Leader: {leader_name}\n📅 Date: {moved_on}\n🗓 Created: {date}"),
    },
    "concern_returned": {
        "uz": ("{actor_name} xavotirni sizga qaytardi", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Sabab: {reason}\n📍 Daraja: {level_label}\n👤 Lider: {leader_name}\n📅 Sana: {moved_on}\n🗓 Yaratilgan: {date}"),
        "uz_cyrl": ("{actor_name} хавотирни сизга қайтарди", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Сабаб: {reason}\n📍 Даража: {level_label}\n👤 Лидер: {leader_name}\n📅 Сана: {moved_on}\n🗓 Яратилган: {date}"),
        "ru": ("{actor_name} вернул(а) вам опасение", "«{concern}»\n\n🔢 №: {concern_no}\n📝 Причина: {reason}\n📍 Уровень: {level_label}\n👤 Лидер: {leader_name}\n📅 Дата: {moved_on}\n🗓 Создано: {date}"),
        "en": ("{actor_name} returned a concern to you", "“{concern}”\n\n🔢 No: {concern_no}\n📝 Reason: {reason}\n📍 Level: {level_label}\n👤 Leader: {leader_name}\n📅 Date: {moved_on}\n🗓 Created: {date}"),
    },
    "concern_comment": {
        "uz": ("{author_name} xavotirga izoh qoldirdi", "«{comment}»\n\n🔢 №: {concern_no}\n📄 Xavotir: {concern}"),
        "uz_cyrl": ("{author_name} хавотирга изоҳ қолдирди", "«{comment}»\n\n🔢 №: {concern_no}\n📄 Хавотир: {concern}"),
        "ru": ("{author_name} оставил(а) комментарий к опасению", "«{comment}»\n\n🔢 №: {concern_no}\n📄 Опасение: {concern}"),
        "en": ("{author_name} commented on a concern", "“{comment}”\n\n🔢 No: {concern_no}\n📄 Concern: {concern}"),
    },
    "task_created": {
        "uz": ("Yangi vazifa: {creator_name}", "Muddat: {date}\n{task}"),
        "uz_cyrl": ("Янги вазифа: {creator_name}", "Муддат: {date}\n{task}"),
        "ru": ("Новая задача от {creator_name}", "Срок: {date}\n{task}"),
        "en": ("New task from {creator_name}", "Due: {date}\n{task}"),
    },
    # A task set FROM THE TOP — by an admin, a top-manager or a shift-manager
    # (2026-11-14, the operator: «like different, like it is a very crucial task
    # from top»). Its own key, so the DM is its own card (_NOTIF_TG_ICON below)
    # and never reads like an ordinary «Yangi vazifa». `services/task_board`
    # decides who sends it (`created_nkey`) and with what (`notice_kwargs`).
    "task_from_top": {
        "uz": ("Rahbariyatdan muhim vazifa", "«{task}»\n\n👤 Kim berdi: {creator_name} · {creator_role_label}\n📅 Muddat: {date}\n❗️ Nazoratda: bajarilishini rahbariyat kuzatadi\n📎 Bajarganda: izohga rasm yoki fayl yuboring — «Bajarildi»ni rahbariyat belgilaydi"),
        "uz_cyrl": ("Раҳбариятдан муҳим вазифа", "«{task}»\n\n👤 Ким берди: {creator_name} · {creator_role_label}\n📅 Муддат: {date}\n❗️ Назоратда: бажарилишини раҳбарият кузатади\n📎 Бажарганда: изоҳга расм ёки файл юборинг — «Бажарилди»ни раҳбарият белгилайди"),
        "ru": ("Важная задача от руководства", "«{task}»\n\n👤 Поставил: {creator_name} · {creator_role_label}\n📅 Срок: {date}\n❗️ На контроле: выполнение отслеживает руководство\n📎 Когда выполните: пришлите фото или файл в комментарии — «Выполнено» отмечает руководство"),
        "en": ("Important task from management", "“{task}”\n\n👤 Set by: {creator_name} · {creator_role_label}\n📅 Due: {date}\n❗️ Watched: management follows its progress\n📎 When done: send a photo or file in the comments — management marks it done"),
    },
    # «Did you do this or not?» — a manager's reminder about an OPEN task,
    # pressed on «Smena kunligi» (`task_board.remind`). The «late» row is there
    # only when the deadline has passed (`late_label` is blank otherwise and the
    # row drops out).
    "task_reminder": {
        "uz": ("Eslatma: vazifa bajarildimi?", "«{task}»\n\n👤 So'ramoqda: {actor_name} · {creator_role_label}\n📅 Muddat: {date}\n⏰ Kechikdi: {late_label}\n✅ Javob: vazifani ochib, izohga rasm yoki fayl bilan javob yozing"),
        "uz_cyrl": ("Эслатма: вазифа бажарилдими?", "«{task}»\n\n👤 Сўрамоқда: {actor_name} · {creator_role_label}\n📅 Муддат: {date}\n⏰ Кечикди: {late_label}\n✅ Жавоб: вазифани очиб, изоҳга расм ёки файл билан жавоб ёзинг"),
        "ru": ("Напоминание: задача выполнена?", "«{task}»\n\n👤 Спрашивает: {actor_name} · {creator_role_label}\n📅 Срок: {date}\n⏰ Просрочено: {late_label}\n✅ Ответ: откройте задачу и ответьте в комментарии — с фото или файлом"),
        "en": ("Reminder: is this task done?", "“{task}”\n\n👤 Asked by: {actor_name} · {creator_role_label}\n📅 Due: {date}\n⏰ Overdue: {late_label}\n✅ Answer: open the task and reply in its comments, with a photo or file"),
    },
    # A plan change waits for an answer (services/plan_requests) — sent to ONE
    # person, whatever admin answers it.
    "plan_change_asked": {
        "uz": ("Reja o'zgarishi tasdiq kutmoqda", "«{comment}»\n\n🍰 Mahsulot: {product}\n👤 Brigadir: {supervisor_name}\n📅 Sana: {date}\n📄 SAP reja: {sap}\n📊 Hozirgi reja: {was}\n✏️ Yangi reja: {want}\n🙋 So'radi: {actor_name}"),
        "uz_cyrl": ("Режа ўзгариши тасдиқ кутмоқда", "«{comment}»\n\n🍰 Маҳсулот: {product}\n👤 Бригадир: {supervisor_name}\n📅 Сана: {date}\n📄 SAP режа: {sap}\n📊 Ҳозирги режа: {was}\n✏️ Янги режа: {want}\n🙋 Сўради: {actor_name}"),
        "ru": ("Изменение плана ждёт решения", "«{comment}»\n\n🍰 Продукт: {product}\n👤 Бригадир: {supervisor_name}\n📅 Дата: {date}\n📄 План SAP: {sap}\n📊 План сейчас: {was}\n✏️ Новый план: {want}\n🙋 Запросил(а): {actor_name}"),
        "en": ("A plan change is waiting for approval", "“{comment}”\n\n🍰 Product: {product}\n👤 Supervisor: {supervisor_name}\n📅 Date: {date}\n📄 SAP plan: {sap}\n📊 Plan now: {was}\n✏️ New plan: {want}\n🙋 Asked by: {actor_name}"),
    },
    "task_status_changed": {
        "uz": ("{actor_name} vazifa holatini o'zgartirdi", "Yangi holat: {status_label}\n{task}\n📝 Izoh: {note}"),
        "uz_cyrl": ("{actor_name} вазифа ҳолатини ўзгартирди", "Янги ҳолат: {status_label}\n{task}\n📝 Изоҳ: {note}"),
        "ru": ("{actor_name} изменил(а) статус задачи", "Новый статус: {status_label}\n{task}\n📝 Комментарий: {note}"),
        "en": ("{actor_name} changed a task status", "New status: {status_label}\n{task}\n📝 Comment: {note}"),
    },
    "task_comment": {
        "uz": ("{author_name} vazifaga izoh qoldirdi", "{comment}\nVazifa: {task}"),
        "uz_cyrl": ("{author_name} вазифага изоҳ қолдирди", "{comment}\nВазифа: {task}"),
        "ru": ("{author_name} оставил(а) комментарий к задаче", "{comment}\nЗадача: {task}"),
        "en": ("{author_name} commented on a task", "{comment}\nTask: {task}"),
    },
    # Trudoyomkost call-tomorrow modal → per-brigadir "invite N workers" notice.
    # Body carries a date row, the recommended count, the upper-band maximum, and
    # an inexactness disclaimer (by design). The bell renders this plain text;
    # the Telegram DM gets an HTML variant with a real blockquote (see
    # ``_mk_notif_tg``). Keep the two structurally in sync.
    "call_forecast": {
        "uz": ("Xodim chaqirish uchun prognozlar:",
               "👤 Brigadir: {name}\n📅 Sana: {date}\n📊 Zagruzka foizi: {eff}%\n🧑‍🍳 Chaqirish tavsiya qilinadi: {count} nafar\n⚠️ Maksimum: {max} nafar\n\n"
               "Ko'rsatilgan sonlar faqat zagruzka hisobiga kiritiladigan ishchilar soni — bu barcha ishchilarning umumiy soni emas.\n\n"
               "Ushbu prognoz faqat oldingi kunlarning tarixiy ma'lumotlari asosida shakllantirilgan. "
               "Shu sababli, amaldagi vaziyat va boshqa omillarni ham inobatga olib, kerakli miqdorda odam chaqirishingizni so'raymiz!"),
        "uz_cyrl": ("Ходим чақириш учун прогнозлар:",
                    "👤 Бригадир: {name}\n📅 Сана: {date}\n📊 Загрузка фоизи: {eff}%\n🧑‍🍳 Чақириш тавсия қилинади: {count} нафар\n⚠️ Максимум: {max} нафар\n\n"
                    "Кўрсатилган сонлар фақат загрузка ҳисобига киритиладиган ишчилар сони — бу барча ишчиларнинг умумий сони эмас.\n\n"
                    "Ушбу прогноз фақат олдинги кунларнинг тарихий маълумотлари асосида шакллантирилган. "
                    "Шу сабабли, амалдаги вазият ва бошқа омилларни ҳам инобатга олиб, керакли миқдорда одам чақиришингизни сўраймиз!"),
        "ru": ("Прогноз по вызову сотрудников:",
               "👤 Бригадир: {name}\n📅 Дата: {date}\n📊 Процент загрузки: {eff}%\n🧑‍🍳 Рекомендуется вызвать: {count} чел.\n⚠️ Максимум: {max} чел.\n\n"
               "Указанные числа — это количество работников, учитываемых в загрузке, а не общее число всех работников.\n\n"
               "Этот прогноз сформирован только на основе исторических данных за предыдущие дни. "
               "Поэтому, учитывая текущую ситуацию и другие факторы, просим вызвать необходимое количество людей!"),
        "en": ("Staff call forecast:",
               "👤 Supervisor: {name}\n📅 Date: {date}\n📊 Load percentage: {eff}%\n🧑‍🍳 Recommended to call: {count} workers\n⚠️ Maximum: {max} workers\n\n"
               "The numbers shown are the count of workers included in the Workload calculation — not the total number of all workers.\n\n"
               "This forecast is based only on historical data from previous days. "
               "Therefore, taking the actual situation and other factors into account, please call the number of people you need!"),
    },
}

# Leader-task status labels for notification text — resolved from the raw
# ``task_status`` param at view time so the label follows the *viewer's*
# language (same mechanism as doc_type → doc_label). Wording matches the
# tasks page's status pills.
_TASK_STATUS_LABELS = {
    "todo":  {"uz": "Bajarilishi kerak", "uz_cyrl": "Бажарилиши керак", "ru": "К выполнению", "en": "To do"},
    "doing": {"uz": "Jarayonda",         "uz_cyrl": "Жараёнда",         "ru": "В процессе",   "en": "Doing"},
    "done":  {"uz": "Bajarildi",         "uz_cyrl": "Бажарилди",        "ru": "Выполнено",    "en": "Done"},
}

# Concern escalation-level labels — resolved from the raw ``concern_level``
# param at view time (same mechanism as task_status). Wording matches the
# concerns page's level pills.
# Who set a task FROM THE TOP, said beside their name in the reader's language
# (the `task_from_top` card). Only the three roles that can — `task_board
# .MANAGER_ROLES`; any other value prints nothing after the name.
_TASK_SETTER_LABELS = {
    "admin":         {"uz": "administrator",  "uz_cyrl": "администратор",  "ru": "администратор",    "en": "administrator"},
    "top-manager":   {"uz": "top menejer",    "uz_cyrl": "топ менежер",    "ru": "топ-менеджер",     "en": "top manager"},
    "shift-manager": {"uz": "smena menejeri", "uz_cyrl": "смена менежери", "ru": "менеджер смены",   "en": "shift manager"},
}

# «N days», for a task reminder's overdue row.
_DAYS_LABEL = {"uz": "{n} kun", "uz_cyrl": "{n} кун", "ru": "{n} дн.", "en": "{n} d"}

_CONCERN_LEVEL_LABELS = {
    "leader":        {"uz": "Lider",           "uz_cyrl": "Лидер",           "ru": "Лидер",            "en": "Leader"},
    "supervisor":    {"uz": "Brigadir",        "uz_cyrl": "Бригадир",        "ru": "Бригадир",         "en": "Supervisor"},
    "shift-manager": {"uz": "Smena menejeri",  "uz_cyrl": "Смена менежери",  "ru": "Сменный менеджер", "en": "Shift manager"},
    "top-manager":   {"uz": "Top-menejment",   "uz_cyrl": "Топ-менежмент",   "ru": "Топ-менеджмент",   "en": "Top management"},
}


def _fmt_date(d, lang: str) -> str:
    if isinstance(d, str):
        try:
            d = date.fromisoformat(d)
        except ValueError:
            return str(d)
    months = _MONTHS.get(lang, _MONTHS["en"])
    month_name = months[d.month - 1]
    if lang == "en":
        return f"{month_name} {d.day}, {d.year}"
    return f"{d.day} {month_name} {d.year}"


def _get_user_lang(db: Session, telegram_id: int) -> str:
    """The recipient's saved language, used to render their Telegram DM. Seeded
    admins have no telegram_users row, so fall back to the admins table."""
    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
    if user and user.language:
        return user.language
    admin = db.query(Admin).filter_by(telegram_id=telegram_id).first()
    if admin and admin.language:
        return admin.language
    return "uz"


def _same_person(a, b) -> bool:
    """Do two name params denote the same person? Compared through the English
    transliteration, so a Cyrillic snapshot matches its Latin twin and the
    tutuq-belgi variants ("O'g'li" / "Oʻgʻli" / "O‘g‘li") fold together."""
    if not isinstance(a, str) or not isinstance(b, str) or not a.strip() or not b.strip():
        return False
    fold = lambda s: " ".join(transliterate(s, "en").split()).casefold()
    return fold(a) == fold(b)


def _html_row(line: str) -> str:
    """One body TEMPLATE line → its Telegram HTML form, markup only.

    «quoted» / “quoted” (the words a person typed) becomes a real
    <blockquote>; an ``{emoji} {Label}: {value}`` row keeps its emoji outside a
    <b>bold label</b>, matching the leader day-report DMs. Anything else is
    passed through untouched. Applied to the TEMPLATE, so the label split can
    never be thrown off by a colon inside somebody's own text."""
    body = line.strip()
    if body[:1] in ("«", "“") and body[-1:] in ("»", "”"):
        return f"<blockquote>{body[1:-1]}</blockquote>"
    icon, _, rest = line.partition(" ")
    label, sep, value = rest.partition(":")
    if not sep or "{" in label:
        return line
    return f"{icon} <b>{label}:</b>{value}"


def _render_body(tmpl: str, values: dict, *, html: bool = False) -> str:
    """Format a notification body, dropping whole rows whose one value is empty.

    Notification params are optional by nature: a legacy concern carries no
    leader snapshot, a level change may have no reason, and _notif_values blanks
    a leader who IS the owner. A dangling «Лидер:» with nothing after it reads as
    missing data; no row at all reads as "not applicable", which is what it is.

    The decision is made on the TEMPLATE, one line at a time — never by pattern-
    matching the rendered text, which would let a concern the user happened to
    type as "Muammo:\\njuva ishlamayapti" lose its own first line. Only rows
    carrying EXACTLY ONE placeholder can be dropped, so the older single-line
    «Label: v | Label: v» bodies keep every field they ever showed. A missing
    key drops its row instead of raising, the same back-compat courtesy the
    ``setdefault`` fallbacks in _notif_values extend to params added after the
    fact.

    ``html=True`` returns the same rows as Telegram HTML (see _html_row); pass
    HTML-escaped values with it."""
    out: list[str] = []
    for line in tmpl.split("\n"):
        fields = [f for _, f, _, _ in string.Formatter().parse(line) if f]
        if len(fields) == 1:
            v = values.get(fields[0])
            if v is None or (isinstance(v, str) and not v.strip()):
                continue
        rendered = (_html_row(line) if html else line).format(**values)
        # Collapse the separator a dropped row leaves stranded.
        if not rendered.strip() and (not out or not out[-1].strip()):
            continue
        out.append(rendered)
    return "\n".join(out).strip("\n")


# The params that carry a PERSON's name. Only these get the English name
# convention (x→kh, q→k, oʻ→u — Burxon → Burkhon); every other param is Uzbek
# DB text (a task, a job title, a reason, a concern's own words) and keeps its
# Uzbek Latin spelling in English (the operator's rule, 2026-09-21 — «qayd
# qilish» printed «kayd kilish»). `lines` / `changes*` are the unit digest's
# «glyph leader · cell — score» rows, i.e. mostly names; `target` is left OUT
# on purpose: an exchange's target is a task name («Uyga qaytarilgan») three
# times out of four, a receiving supervisor the rest — `target_kind` on the row
# says which (see _notif_values).
_NAME_PARAMS = frozenset({
    "actor_name", "admin_name", "author", "author_name", "by", "closer_name",
    "creator_name", "decided_by", "leader", "leader_name", "name", "owner",
    "processor_name", "reopener_name", "supervisor", "supervisor_name",
    "undoer", "worker_name", "lines", "changes", "changes_lines",
    # the live day's notices (unit names are brigadirs' names; `missing` names
    # the workers with no check-out)
    "unit", "open_units", "missing",
    # an exam warning's candidates (services/assessment_notice.py)
    "to_leader", "to_supervisor",
})


def _notif_values(params: dict, lang: str, *, escape: bool = False) -> dict:
    """The interpolation values behind BOTH notification renderers — the plain
    bell/DM text and the HTML Telegram body. One prep step, so an HTML DM can
    never quietly lose a language-derived label the bell resolves.

    ``escape`` HTML-escapes the interpolated free text (names, a concern's own
    words) so a stray & or < in a DB value can't break the markup; ints pass
    through untouched."""
    params = params or {}
    # Latinise embedded DB values (names, job titles) for uz/en so notifications
    # match the dashboard; ru/uz_cyrl keep the original Cyrillic. No-op on the
    # already-Latin/non-string params (count, etc.). Names only take the English
    # name remap (_NAME_PARAMS); everything else stays Uzbek Latin.
    values = {k: (transliterate(v, lang) if k in _NAME_PARAMS
                  else transliterate_text(v, lang))
              for k, v in params.items()}
    # An exchange's `target` is a receiving supervisor OR a task. Rows written
    # since 2026-09-21 carry `target_kind` saying which; older rows carry none
    # and stay on the text rule, which task targets dominate.
    if params.get("target_kind") == "supervisor":
        values["target"] = transliterate(params.get("target"), lang)
    if "date" in params:
        values["date"] = _fmt_date(params["date"], lang)
    # The day a concern MOVED (concern_escalated / _returned / _moved). Absent on
    # every move notice stored before it existed, whose «Sana» row then drops
    # out and leaves the «Yaratilgan» one — the filing day those always carried.
    if params.get("moved_on"):
        values["moved_on"] = _fmt_date(params["moved_on"], lang)
    # A concern's deadline day (concern_started / _reopened / _edited). Blank is
    # a real value there — «no deadline to print» — and must stay blank so
    # _render_body drops the row instead of formatting nothing.
    if params.get("due"):
        values["due"] = _fmt_date(params["due"], lang)
    # Back-compat: call_forecast gained ``eff`` (Zagruzka %) then ``name``
    # (supervisor) fields after some notices were already stored; fall back so
    # those old rows still render at view time.
    values.setdefault("eff", "—")
    values.setdefault("name", "—")
    # Language-derived params: resolve from the raw value so the label localises
    # to the *viewer's* language, not the creator's (doc_type → doc_label).
    if "doc_type" in params:
        values["doc_label"] = _doc_label(params["doc_type"], lang)
    if "task_status" in params:
        by_lang = _TASK_STATUS_LABELS.get(params["task_status"], {})
        values["status_label"] = by_lang.get(lang) or by_lang.get("en") or params["task_status"]
    if "exam_position" in params:
        values["position_label"] = assessment_notice.position_label(params["exam_position"], lang)
    if "concern_level" in params:
        by_lang = _CONCERN_LEVEL_LABELS.get(params["concern_level"], {})
        values["level_label"] = by_lang.get(lang) or by_lang.get("en") or params["concern_level"]
    if "creator_role" in params:
        by_lang = _TASK_SETTER_LABELS.get(params["creator_role"], {})
        values["creator_role_label"] = by_lang.get(lang) or by_lang.get("en") or ""
    if isinstance(params.get("reasons"), dict):
        # The equipment AI writes its reason in all four languages
        # (equipment_dirty / _unclear / _other / _setup_rejected): the reader gets their own.
        by_lang = params["reasons"]
        values["reason"] = by_lang.get(lang) or by_lang.get("ru") or ""
    if "days_late" in params:
        # A task reminder's «overdue by» — blank while the deadline is ahead,
        # which drops its row (`_render_body`).
        try:
            n = int(params["days_late"] or 0)
        except (TypeError, ValueError):
            n = 0
        values["late_label"] = (_DAYS_LABEL.get(lang) or _DAYS_LABEL["en"]).format(n=n) if n > 0 else ""
    # A concern raised by the cell's own leader printed the one name twice, under
    # two labels ("Лидер: X … Хавотир эгаси: X"), which told the reader nothing
    # the first row hadn't. Blank the duplicate and let _render_body take the
    # line out. Done here, at RENDER time, so notifications already in the bell
    # lose the repetition too.
    if _same_person(params.get("leader_name"), params.get("owner")):
        values["leader_name"] = ""
    if escape:
        values = {k: (_html_escape(v) if isinstance(v, str) else v)
                  for k, v in values.items()}
    return values


def _mk_notif(nkey: str, params: dict, lang: str) -> tuple[str, str]:
    """Render a notification template (title, body) in ``lang``. Pure — given the
    same key + raw params it produces the same output, so the bell can call it at
    *view time* in each viewer's current language (see routers/notifications.py)."""
    strings = _NOTIF_STRINGS.get(nkey, {})
    title_tmpl, body_tmpl = strings.get(lang) or strings.get("en") or (nkey, "")
    values = _notif_values(params, lang)
    return title_tmpl.format(**values), _render_body(body_tmpl, values)


# The second, cheaper door to a rich DM: a key listed here is rendered in HTML
# straight from its _NOTIF_STRINGS row shape — «quoted» content becomes a
# <blockquote>, each "{emoji} Label: value" row gets a <b>bold label</b>, and
# this emoji leads the bold title. Same look as the hand-written templates
# below, but ONE string per language stays the source for both the bell and the
# DM, which is what keeps a typo fixed in one of them from surviving in the
# other. Reach for _NOTIF_TG_HTML instead only when the DM must say something
# the bell does not (a greeting, an advisory paragraph, a premium emoji).
_NOTIF_TG_ICON = {
    "education_lesson_new": "🎓",
    **{assessment_notice.nkey_of(o, a): icon for a in assessment_notice.AUDIENCES
       for o, icon in (("start", "🎓"), ("date", "📅"), ("moved", "🔁"), ("remind", "⏰"))},
    "equipment_round_open": "📷",
    "equipment_round_due": "⏰",
    "equipment_dirty": "🔴",
    "equipment_unclear": "🟡",
    "equipment_ai_failed": "⚠️",
    "equipment_other": "🟠",
    "equipment_setup_ok": "✅",
    "equipment_setup_rejected": "🔁",
    "equipment_setup_clean_ok": "✅",
    "equipment_setup_dirty_ok": "✅",
    "equipment_setup_dirty_rejected": "🔁",
    "equipment_setup_failed": "⚠️",
    "equipment_round_clean": "✅",
    "concern_created": "🔔",
    "concern_assigned": "📌",
    "concern_moved": "🔀",
    "concern_started": "⏳",
    "concern_resolved": "✅",
    "concern_reopened": "🔄",
    "concern_edited": "✏️",
    "concern_escalated": "⬆️",
    "concern_returned": "↩️",
    "concern_comment": "💬",
    # The task notices that are cards: a task set from the top, and a
    # manager's «did you do this?» about one.
    "task_from_top": "🚨",
    "task_reminder": "🔔",
    "plan_change_asked": "📝",
}

# HTML-formatted Telegram bodies for notifications whose DM should render richer
# than the plain bell text — bold labels and a real <blockquote> the legacy
# Markdown parse mode can't produce. Only keys present here (or in
# _NOTIF_TG_ICON above) send in HTML mode; every other notification keeps the
# plain Markdown DM. Params are ints + a pre-formatted date (no user free-text),
# so no HTML escaping is needed.
_NOTIF_TG_HTML = {
    # Verifix upload reminder → a warm, personal DM: greeting by the brigadir's
    # name, the day-close ask, and a premium (custom) emoji sign-off. The
    # <tg-emoji> renders animated for Telegram Premium recipients and degrades
    # to the plain 🌤 for everyone else. The in-app bell keeps the terse
    # ``verifix_uploaded`` text in _NOTIF_STRINGS — only the DM is enriched.
    "verifix_uploaded": {
        "uz": ("🔔 <b>Verifix ma'lumotlari yuklandi</b> — 📅 <b>{date}</b>\n\n"
               "Assalomu alaykum, hurmatli <b>{name}</b>!\n\n"
               "Iltimos, bugungi o'zgarishlarni (xodim almashinuvi, lavozim o'zgarishi, o'chirish) "
               "kiritib, kunni yopishingizni so'raymiz ✅\n\n"
               "Samarali ish kuni tilaymiz! <tg-emoji emoji-id=\"5402477260982731644\">🌤</tg-emoji>"),
        "uz_cyrl": ("🔔 <b>Verifix маълумотлари юкланди</b> — 📅 <b>{date}</b>\n\n"
                    "Ассалому алайкум, ҳурматли <b>{name}</b>!\n\n"
                    "Илтимос, бугунги ўзгаришларни (ходим алмашинуви, лавозим ўзгариши, ўчириш) "
                    "киритиб, кунни ёпишингизни сўраймиз ✅\n\n"
                    "Самарали иш куни тилаймиз! <tg-emoji emoji-id=\"5402477260982731644\">🌤</tg-emoji>"),
        "ru": ("🔔 <b>Данные Verifix загружены</b> — 📅 <b>{date}</b>\n\n"
               "Здравствуйте, уважаемый <b>{name}</b>!\n\n"
               "Пожалуйста, внесите сегодняшние изменения (обмен сотрудниками, смена должности, удаление) "
               "и закройте день ✅\n\n"
               "Продуктивного рабочего дня! <tg-emoji emoji-id=\"5402477260982731644\">🌤</tg-emoji>"),
        "en": ("🔔 <b>Verifix data uploaded</b> — 📅 <b>{date}</b>\n\n"
               "Hello, dear <b>{name}</b>!\n\n"
               "Please make today's changes (people exchange, role change, deletion) "
               "and close the day ✅\n\n"
               "Have a productive day! <tg-emoji emoji-id=\"5402477260982731644\">🌤</tg-emoji>"),
    },
    "call_forecast": {
        "uz": ("<b>Xodim chaqirish uchun prognozlar:</b>\n\n"
               "👤 <b>Brigadir:</b> {name}\n📅 <b>Sana:</b> {date}\n📊 <b>Zagruzka foizi:</b> {eff}%\n🧑‍🍳 <b>Chaqirish tavsiya qilinadi:</b> {count} nafar\n⚠️ <b>Maksimum:</b> {max} nafar\n\n"
               "<blockquote>Ko'rsatilgan sonlar faqat zagruzka hisobiga kiritiladigan ishchilar soni — bu barcha ishchilarning umumiy soni emas.\n\n"
               "Ushbu prognoz faqat oldingi kunlarning tarixiy ma'lumotlari asosida shakllantirilgan. "
               "Shu sababli, amaldagi vaziyat va boshqa omillarni ham inobatga olib, kerakli miqdorda odam chaqirishingizni so'raymiz!</blockquote>"),
        "uz_cyrl": ("<b>Ходим чақириш учун прогнозлар:</b>\n\n"
                    "👤 <b>Бригадир:</b> {name}\n📅 <b>Сана:</b> {date}\n📊 <b>Загрузка фоизи:</b> {eff}%\n🧑‍🍳 <b>Чақириш тавсия қилинади:</b> {count} нафар\n⚠️ <b>Максимум:</b> {max} нафар\n\n"
                    "<blockquote>Кўрсатилган сонлар фақат загрузка ҳисобига киритиладиган ишчилар сони — бу барча ишчиларнинг умумий сони эмас.\n\n"
                    "Ушбу прогноз фақат олдинги кунларнинг тарихий маълумотлари асосида шакллантирилган. "
                    "Шу сабабли, амалдаги вазият ва бошқа омилларни ҳам инобатга олиб, керакли миқдорда одам чақиришингизни сўраймиз!</blockquote>"),
        "ru": ("<b>Прогноз по вызову сотрудников:</b>\n\n"
               "👤 <b>Бригадир:</b> {name}\n📅 <b>Дата:</b> {date}\n📊 <b>Процент загрузки:</b> {eff}%\n🧑‍🍳 <b>Рекомендуется вызвать:</b> {count} чел.\n⚠️ <b>Максимум:</b> {max} чел.\n\n"
               "<blockquote>Указанные числа — это количество работников, учитываемых в загрузке, а не общее число всех работников.\n\n"
               "Этот прогноз сформирован только на основе исторических данных за предыдущие дни. "
               "Поэтому, учитывая текущую ситуацию и другие факторы, просим вызвать необходимое количество людей!</blockquote>"),
        "en": ("<b>Staff call forecast:</b>\n\n"
               "👤 <b>Supervisor:</b> {name}\n📅 <b>Date:</b> {date}\n📊 <b>Load percentage:</b> {eff}%\n🧑‍🍳 <b>Recommended to call:</b> {count} workers\n⚠️ <b>Maximum:</b> {max} workers\n\n"
               "<blockquote>The numbers shown are the count of workers included in the Workload calculation — not the total number of all workers.\n\n"
               "This forecast is based only on historical data from previous days. "
               "Therefore, taking the actual situation and other factors into account, please call the number of people you need!</blockquote>"),
    },
    # ── automatic day verification: the DM a person is JUDGED by ──────────────
    # These six arrive daily and carry a number that costs points, so the plain
    # one-line DM was the wrong shape for them: «Сдано: 100% → подтверждено:
    # 55% | Не принято: №2, №4, №7, №8, №11, №13. Причины — в отчёте.» is one
    # pipe-separated wall in which the verdict, its arithmetic and the way back
    # all have the same weight. Here each fact gets its own labelled line, the
    # score leads (it is what the phone's preview shows), and the recourse sits
    # apart in a blockquote. The in-app bell keeps the terse _NOTIF_STRINGS
    # text — a bell row is a one-liner by design.
    # Two audiences, two voices: the *_report_* keys go to the unit's brigadir
    # and name the leader; the bare keys are the leader's own copy, in the
    # second person, and end on who to talk to rather than on how to object.
    "leader_day_report_clean": {
        "uz": ("✅ <b>Kun tasdiqlandi — {score}%</b>\n\n"
               "👤 <b>Lider:</b> {leader}\n"
               "📅 <b>Sana:</b> {date}\n"
               "📸 <b>Tekshirildi:</b> {total} tadan {checked} ta — barchasi qabul qilindi\n\n"
               "<blockquote>Batafsil hisobot — quyidagi tugmada.</blockquote>"),
        "uz_cyrl": ("✅ <b>Кун тасдиқланди — {score}%</b>\n\n"
                    "👤 <b>Лидер:</b> {leader}\n"
                    "📅 <b>Сана:</b> {date}\n"
                    "📸 <b>Текширилди:</b> {total} тадан {checked} та — барчаси қабул қилинди\n\n"
                    "<blockquote>Батафсил ҳисобот — қуйидаги тугмада.</blockquote>"),
        "ru": ("✅ <b>День подтверждён — {score}%</b>\n\n"
               "👤 <b>Лидер:</b> {leader}\n"
               "📅 <b>Дата:</b> {date}\n"
               "📸 <b>Проверено:</b> {checked} из {total} — все подтверждения приняты\n\n"
               "<blockquote>Подробный отчёт — по кнопке ниже.</blockquote>"),
        "en": ("✅ <b>Day verified — {score}%</b>\n\n"
               "👤 <b>Leader:</b> {leader}\n"
               "📅 <b>Date:</b> {date}\n"
               "📸 <b>Checked:</b> {checked} of {total} — all proofs accepted\n\n"
               "<blockquote>The full report is behind the button below.</blockquote>"),
    },
    "leader_day_report_flagged": {
        "uz": ("⚠️ <b>Kun tekshirildi — {score}%</b>\n\n"
               "👤 <b>Lider:</b> {leader}\n"
               "📅 <b>Sana:</b> {date}\n\n"
               "📤 <b>Topshirilgan:</b> {raw}%\n"
               "✅ <b>Tasdiqlangan:</b> {score}%\n"
               "❌ <b>Qabul qilinmadi:</b> {total} tadan {rejected} ta\n\n"
               "🔻 <b>Vazifalar:</b> {tasks}\n\n"
               "<blockquote>Har bir vazifa bo'yicha sabab — quyidagi tugmadagi hisobotda. "
               "Qaror noto'g'ri deb hisoblasangiz, o'sha yerdan e'tiroz yuborishingiz mumkin.</blockquote>"),
        "uz_cyrl": ("⚠️ <b>Кун текширилди — {score}%</b>\n\n"
                    "👤 <b>Лидер:</b> {leader}\n"
                    "📅 <b>Сана:</b> {date}\n\n"
                    "📤 <b>Топширилган:</b> {raw}%\n"
                    "✅ <b>Тасдиқланган:</b> {score}%\n"
                    "❌ <b>Қабул қилинмади:</b> {total} тадан {rejected} та\n\n"
                    "🔻 <b>Вазифалар:</b> {tasks}\n\n"
                    "<blockquote>Ҳар бир вазифа бўйича сабаб — қуйидаги тугмадаги ҳисоботда. "
                    "Қарор нотўғри деб ҳисобласангиз, ўша ердан эътироз юборишингиз мумкин.</blockquote>"),
        "ru": ("⚠️ <b>День проверен — {score}%</b>\n\n"
               "👤 <b>Лидер:</b> {leader}\n"
               "📅 <b>Дата:</b> {date}\n\n"
               "📤 <b>Сдано:</b> {raw}%\n"
               "✅ <b>Подтверждено:</b> {score}%\n"
               "❌ <b>Не принято:</b> {rejected} из {total}\n\n"
               "🔻 <b>Задачи:</b> {tasks}\n\n"
               "<blockquote>Причина по каждой задаче — в отчёте по кнопке ниже. "
               "Если решение кажется ошибочным, оттуда же можно отправить возражение.</blockquote>"),
        "en": ("⚠️ <b>Day verified — {score}%</b>\n\n"
               "👤 <b>Leader:</b> {leader}\n"
               "📅 <b>Date:</b> {date}\n\n"
               "📤 <b>Submitted:</b> {raw}%\n"
               "✅ <b>Verified:</b> {score}%\n"
               "❌ <b>Not accepted:</b> {rejected} of {total}\n\n"
               "🔻 <b>Tasks:</b> {tasks}\n\n"
               "<blockquote>The reason for each task is in the report behind the button below. "
               "If a decision looks wrong, you can file an objection from there.</blockquote>"),
    },
    "leader_day_report_corrected": {
        "uz": ("🔄 <b>Baho qayta ko'rib chiqildi — {score}%</b>\n\n"
               "👤 <b>Lider:</b> {leader}\n"
               "📅 <b>Sana:</b> {date}\n\n"
               "📊 <b>Avval:</b> {before}% → <b>hozir:</b> {score}%\n"
               "❌ <b>Hozir qabul qilinmagan:</b> {rejected} ta vazifa\n\n"
               "<blockquote>Nima o'zgargani — quyidagi tugmadagi hisobotda.</blockquote>"),
        "uz_cyrl": ("🔄 <b>Баҳо қайта кўриб чиқилди — {score}%</b>\n\n"
                    "👤 <b>Лидер:</b> {leader}\n"
                    "📅 <b>Сана:</b> {date}\n\n"
                    "📊 <b>Аввал:</b> {before}% → <b>ҳозир:</b> {score}%\n"
                    "❌ <b>Ҳозир қабул қилинмаган:</b> {rejected} та вазифа\n\n"
                    "<blockquote>Нима ўзгаргани — қуйидаги тугмадаги ҳисоботда.</blockquote>"),
        "ru": ("🔄 <b>Оценка пересмотрена — {score}%</b>\n\n"
               "👤 <b>Лидер:</b> {leader}\n"
               "📅 <b>Дата:</b> {date}\n\n"
               "📊 <b>Было:</b> {before}% → <b>стало:</b> {score}%\n"
               "❌ <b>Сейчас не принято:</b> {rejected} задач(и)\n\n"
               "<blockquote>Что именно изменилось — в отчёте по кнопке ниже.</blockquote>"),
        "en": ("🔄 <b>Score reviewed — {score}%</b>\n\n"
               "👤 <b>Leader:</b> {leader}\n"
               "📅 <b>Date:</b> {date}\n\n"
               "📊 <b>Was:</b> {before}% → <b>now:</b> {score}%\n"
               "❌ <b>Currently not accepted:</b> {rejected} task(s)\n\n"
               "<blockquote>What changed is in the report behind the button below.</blockquote>"),
    },
    "leader_day_clean": {
        "uz": ("✅ <b>Kun hisobotingiz tasdiqlandi — {score}%</b>\n\n"
               "📅 <b>Sana:</b> {date}\n"
               "📸 <b>Tekshirildi:</b> {total} tadan {checked} ta — barcha rasmlaringiz qabul qilindi\n\n"
               "<blockquote>Rahmat! Batafsil hisobot — quyidagi tugmada.</blockquote>"),
        "uz_cyrl": ("✅ <b>Кун ҳисоботингиз тасдиқланди — {score}%</b>\n\n"
                    "📅 <b>Сана:</b> {date}\n"
                    "📸 <b>Текширилди:</b> {total} тадан {checked} та — барча расмларингиз қабул қилинди\n\n"
                    "<blockquote>Раҳмат! Батафсил ҳисобот — қуйидаги тугмада.</blockquote>"),
        "ru": ("✅ <b>Ваш отчёт за день подтверждён — {score}%</b>\n\n"
               "📅 <b>Дата:</b> {date}\n"
               "📸 <b>Проверено:</b> {checked} из {total} — все ваши фото приняты\n\n"
               "<blockquote>Спасибо! Подробный отчёт — по кнопке ниже.</blockquote>"),
        "en": ("✅ <b>Your day report is verified — {score}%</b>\n\n"
               "📅 <b>Date:</b> {date}\n"
               "📸 <b>Checked:</b> {checked} of {total} — all your photos were accepted\n\n"
               "<blockquote>Thank you! The full report is behind the button below.</blockquote>"),
    },
    "leader_day_flagged": {
        "uz": ("⚠️ <b>Kuningiz tekshirildi — {score}%</b>\n\n"
               "📅 <b>Sana:</b> {date}\n\n"
               "📤 <b>Topshirilgan:</b> {raw}%\n"
               "✅ <b>Tasdiqlangan:</b> {score}%\n"
               "❌ <b>Qabul qilinmadi:</b> {total} tadan {rejected} ta\n\n"
               "🔻 <b>Vazifalar:</b> {tasks}\n\n"
               "<blockquote>Har bir vazifa bo'yicha sabab — quyidagi tugmadagi hisobotda. "
               "Rozi bo'lmasangiz, o'sha vazifa ostidagi «Norozilik bildirish» tugmasini bosing.</blockquote>"),
        "uz_cyrl": ("⚠️ <b>Кунингиз текширилди — {score}%</b>\n\n"
                    "📅 <b>Сана:</b> {date}\n\n"
                    "📤 <b>Топширилган:</b> {raw}%\n"
                    "✅ <b>Тасдиқланган:</b> {score}%\n"
                    "❌ <b>Қабул қилинмади:</b> {total} тадан {rejected} та\n\n"
                    "🔻 <b>Вазифалар:</b> {tasks}\n\n"
                    "<blockquote>Ҳар бир вазифа бўйича сабаб — қуйидаги тугмадаги ҳисоботда. "
                    "Рози бўлмасангиз, ўша вазифа остидаги «Норозилик билдириш» тугмасини босинг.</blockquote>"),
        "ru": ("⚠️ <b>Ваш день проверен — {score}%</b>\n\n"
               "📅 <b>Дата:</b> {date}\n\n"
               "📤 <b>Сдано:</b> {raw}%\n"
               "✅ <b>Подтверждено:</b> {score}%\n"
               "❌ <b>Не принято:</b> {rejected} из {total}\n\n"
               "🔻 <b>Задачи:</b> {tasks}\n\n"
               "<blockquote>Причина по каждой задаче — в отчёте по кнопке ниже. "
               "Если вы не согласны, нажмите «Возразить» под этой задачей.</blockquote>"),
        "en": ("⚠️ <b>Your day was verified — {score}%</b>\n\n"
               "📅 <b>Date:</b> {date}\n\n"
               "📤 <b>Submitted:</b> {raw}%\n"
               "✅ <b>Verified:</b> {score}%\n"
               "❌ <b>Not accepted:</b> {rejected} of {total}\n\n"
               "🔻 <b>Tasks:</b> {tasks}\n\n"
               "<blockquote>The reason for each task is in the report behind the button below. "
               "If you disagree, press «Object» under that task.</blockquote>"),
    },
    "leader_day_report_excluded": {
        "uz": ("⊘ <b>Kun hisobdan chiqarildi</b>\n\n"
               "👤 <b>Lider:</b> {leader}\n"
               "📅 <b>Sana:</b> {date}\n"
               "📊 <b>Kun bahosi edi:</b> {score}%\n"
               "✍️ <b>Kim:</b> {by}\n\n"
               "💬 <b>Sabab:</b> {reason}\n\n"
               "<blockquote>Bu kun endi o'rtacha natijaga umuman kirmaydi — na ortiqcha, na kamchilik.</blockquote>"),
        "uz_cyrl": ("⊘ <b>Кун ҳисобдан чиқарилди</b>\n\n"
                    "👤 <b>Лидер:</b> {leader}\n"
                    "📅 <b>Сана:</b> {date}\n"
                    "📊 <b>Кун баҳоси эди:</b> {score}%\n"
                    "✍️ <b>Ким:</b> {by}\n\n"
                    "💬 <b>Сабаб:</b> {reason}\n\n"
                    "<blockquote>Бу кун энди ўртача натижага умуман кирмайди — на ортиқча, на камчилик.</blockquote>"),
        "ru": ("⊘ <b>День исключён из результатов</b>\n\n"
               "👤 <b>Лидер:</b> {leader}\n"
               "📅 <b>Дата:</b> {date}\n"
               "📊 <b>Результат дня был:</b> {score}%\n"
               "✍️ <b>Кто:</b> {by}\n\n"
               "💬 <b>Причина:</b> {reason}\n\n"
               "<blockquote>Этот день больше не входит в средний результат — ни в плюс, ни в минус.</blockquote>"),
        "en": ("⊘ <b>Day excluded from the results</b>\n\n"
               "👤 <b>Leader:</b> {leader}\n"
               "📅 <b>Date:</b> {date}\n"
               "📊 <b>The day scored:</b> {score}%\n"
               "✍️ <b>By:</b> {by}\n\n"
               "💬 <b>Reason:</b> {reason}\n\n"
               "<blockquote>This day is now out of the average entirely — neither a plus nor a minus.</blockquote>"),
    },
    "leader_day_excluded": {
        "uz": ("⊘ <b>Kuningiz hisobdan chiqarildi</b>\n\n"
               "📅 <b>Sana:</b> {date}\n"
               "📊 <b>Kun bahosi edi:</b> {score}%\n"
               "✍️ <b>Kim:</b> {by}\n\n"
               "💬 <b>Sabab:</b> {reason}\n\n"
               "<blockquote>Bu kun natijalaringizga umuman ta'sir qilmaydi — na ortiqcha, na kamchilik. "
               "Ballaringiz qolgan kunlar bo'yicha hisoblanadi.</blockquote>"),
        "uz_cyrl": ("⊘ <b>Кунингиз ҳисобдан чиқарилди</b>\n\n"
                    "📅 <b>Сана:</b> {date}\n"
                    "📊 <b>Кун баҳоси эди:</b> {score}%\n"
                    "✍️ <b>Ким:</b> {by}\n\n"
                    "💬 <b>Сабаб:</b> {reason}\n\n"
                    "<blockquote>Бу кун натижаларингизга умуман таъсир қилмайди — на ортиқча, на камчилик. "
                    "Балларингиз қолган кунлар бўйича ҳисобланади.</blockquote>"),
        "ru": ("⊘ <b>Ваш день исключён из результатов</b>\n\n"
               "📅 <b>Дата:</b> {date}\n"
               "📊 <b>Результат дня был:</b> {score}%\n"
               "✍️ <b>Кто:</b> {by}\n\n"
               "💬 <b>Причина:</b> {reason}\n\n"
               "<blockquote>Этот день никак не влияет на ваши результаты — ни в плюс, ни в минус. "
               "Средний балл считается по остальным дням.</blockquote>"),
        "en": ("⊘ <b>Your day was excluded from the results</b>\n\n"
               "📅 <b>Date:</b> {date}\n"
               "📊 <b>The day scored:</b> {score}%\n"
               "✍️ <b>By:</b> {by}\n\n"
               "💬 <b>Reason:</b> {reason}\n\n"
               "<blockquote>This day does not affect your results either way. "
               "Your average is taken over the remaining days.</blockquote>"),
    },
    "leader_day_report_restored": {
        "uz": ("↩️ <b>Kun yana hisobga olinadi</b>\n\n"
               "👤 <b>Lider:</b> {leader}\n"
               "📅 <b>Sana:</b> {date}\n"
               "📊 <b>Kun bahosi:</b> {score}%\n"
               "✍️ <b>Kim:</b> {by}"),
        "uz_cyrl": ("↩️ <b>Кун яна ҳисобга олинади</b>\n\n"
                    "👤 <b>Лидер:</b> {leader}\n"
                    "📅 <b>Сана:</b> {date}\n"
                    "📊 <b>Кун баҳоси:</b> {score}%\n"
                    "✍️ <b>Ким:</b> {by}"),
        "ru": ("↩️ <b>День снова учитывается</b>\n\n"
               "👤 <b>Лидер:</b> {leader}\n"
               "📅 <b>Дата:</b> {date}\n"
               "📊 <b>Результат дня:</b> {score}%\n"
               "✍️ <b>Кто:</b> {by}"),
        "en": ("↩️ <b>Day counts again</b>\n\n"
               "👤 <b>Leader:</b> {leader}\n"
               "📅 <b>Date:</b> {date}\n"
               "📊 <b>The day scores:</b> {score}%\n"
               "✍️ <b>By:</b> {by}"),
    },
    "leader_day_restored": {
        "uz": ("↩️ <b>Kuningiz yana hisobga olinadi</b>\n\n"
               "📅 <b>Sana:</b> {date}\n"
               "📊 <b>Kun bahosi:</b> {score}%\n"
               "✍️ <b>Kim:</b> {by}"),
        "uz_cyrl": ("↩️ <b>Кунингиз яна ҳисобга олинади</b>\n\n"
                    "📅 <b>Сана:</b> {date}\n"
                    "📊 <b>Кун баҳоси:</b> {score}%\n"
                    "✍️ <b>Ким:</b> {by}"),
        "ru": ("↩️ <b>Ваш день снова учитывается</b>\n\n"
               "📅 <b>Дата:</b> {date}\n"
               "📊 <b>Результат дня:</b> {score}%\n"
               "✍️ <b>Кто:</b> {by}"),
        "en": ("↩️ <b>Your day counts again</b>\n\n"
               "📅 <b>Date:</b> {date}\n"
               "📊 <b>The day scores:</b> {score}%\n"
               "✍️ <b>By:</b> {by}"),
    },
    "leader_cutoff_report_set": {
        "uz": ("⊘ <b>Lider natijalari hisoblanmaydi</b>\n\n"
               "👤 <b>Lider:</b> {leader}\n"
               "📅 <b>Qachondan:</b> {date}\n"
               "✍️ <b>Kim:</b> {by}\n\n"
               "💬 <b>Sabab:</b> {reason}\n\n"
               "<blockquote>Shu kundan boshlab bu liderning kunlari o'rtacha natijaga umuman kirmaydi — "
               "na ortiqcha, na kamchilik. Undan oldingi kunlar o'z bahosi bilan qoladi.</blockquote>"),
        "uz_cyrl": ("⊘ <b>Лидер натижалари ҳисобланмайди</b>\n\n"
                    "👤 <b>Лидер:</b> {leader}\n"
                    "📅 <b>Қачондан:</b> {date}\n"
                    "✍️ <b>Ким:</b> {by}\n\n"
                    "💬 <b>Сабаб:</b> {reason}\n\n"
                    "<blockquote>Шу кундан бошлаб бу лидернинг кунлари ўртача натижага умуман кирмайди — "
                    "на ортиқча, на камчилик. Ундан олдинги кунлар ўз баҳоси билан қолади.</blockquote>"),
        "ru": ("⊘ <b>Результаты лидера не учитываются</b>\n\n"
               "👤 <b>Лидер:</b> {leader}\n"
               "📅 <b>С какого дня:</b> {date}\n"
               "✍️ <b>Кто:</b> {by}\n\n"
               "💬 <b>Причина:</b> {reason}\n\n"
               "<blockquote>С этого дня дни этого лидера не входят в средний результат — ни в плюс, "
               "ни в минус. Более ранние дни остаются со своими оценками.</blockquote>"),
        "en": ("⊘ <b>This leader's results no longer count</b>\n\n"
               "👤 <b>Leader:</b> {leader}\n"
               "📅 <b>From:</b> {date}\n"
               "✍️ <b>By:</b> {by}\n\n"
               "💬 <b>Reason:</b> {reason}\n\n"
               "<blockquote>From this day on their days are out of the average entirely — neither a "
               "plus nor a minus. Everything before it keeps the score it always had.</blockquote>"),
    },
    "leader_cutoff_set": {
        "uz": ("⊘ <b>Natijalaringiz hisoblanmaydi</b>\n\n"
               "📅 <b>Qachondan:</b> {date}\n"
               "✍️ <b>Kim:</b> {by}\n\n"
               "💬 <b>Sabab:</b> {reason}\n\n"
               "<blockquote>Shu kundan boshlab kunlaringiz o'rtacha natijaga umuman kirmaydi — "
               "na ortiqcha, na kamchilik. Undan oldingi kunlaringiz o'z bahosi bilan qoladi.</blockquote>"),
        "uz_cyrl": ("⊘ <b>Натижаларингиз ҳисобланмайди</b>\n\n"
                    "📅 <b>Қачондан:</b> {date}\n"
                    "✍️ <b>Ким:</b> {by}\n\n"
                    "💬 <b>Сабаб:</b> {reason}\n\n"
                    "<blockquote>Шу кундан бошлаб кунларингиз ўртача натижага умуман кирмайди — "
                    "на ортиқча, на камчилик. Ундан олдинги кунларингиз ўз баҳоси билан қолади.</blockquote>"),
        "ru": ("⊘ <b>Ваши результаты не учитываются</b>\n\n"
               "📅 <b>С какого дня:</b> {date}\n"
               "✍️ <b>Кто:</b> {by}\n\n"
               "💬 <b>Причина:</b> {reason}\n\n"
               "<blockquote>С этого дня ваши дни не входят в средний результат — ни в плюс, ни в "
               "минус. Более ранние дни остаются со своими оценками.</blockquote>"),
        "en": ("⊘ <b>Your results no longer count</b>\n\n"
               "📅 <b>From:</b> {date}\n"
               "✍️ <b>By:</b> {by}\n\n"
               "💬 <b>Reason:</b> {reason}\n\n"
               "<blockquote>From this day on your days are out of the average entirely — neither a "
               "plus nor a minus. Everything before it keeps the score it always had.</blockquote>"),
    },
    "leader_cutoff_report_lifted": {
        "uz": ("↩️ <b>Lider natijalari yana hisoblanadi</b>\n\n"
               "👤 <b>Lider:</b> {leader}\n"
               "📅 <b>Cheklov qachondan edi:</b> {date}\n"
               "✍️ <b>Kim:</b> {by}"),
        "uz_cyrl": ("↩️ <b>Лидер натижалари яна ҳисобланади</b>\n\n"
                    "👤 <b>Лидер:</b> {leader}\n"
                    "📅 <b>Чеклов қачондан эди:</b> {date}\n"
                    "✍️ <b>Ким:</b> {by}"),
        "ru": ("↩️ <b>Результаты лидера снова учитываются</b>\n\n"
               "👤 <b>Лидер:</b> {leader}\n"
               "📅 <b>Ограничение было с:</b> {date}\n"
               "✍️ <b>Кто:</b> {by}"),
        "en": ("↩️ <b>This leader's results count again</b>\n\n"
               "👤 <b>Leader:</b> {leader}\n"
               "📅 <b>The cutoff was from:</b> {date}\n"
               "✍️ <b>By:</b> {by}"),
    },
    "leader_cutoff_lifted": {
        "uz": ("↩️ <b>Natijalaringiz yana hisoblanadi</b>\n\n"
               "📅 <b>Cheklov qachondan edi:</b> {date}\n"
               "✍️ <b>Kim:</b> {by}"),
        "uz_cyrl": ("↩️ <b>Натижаларингиз яна ҳисобланади</b>\n\n"
                    "📅 <b>Чеклов қачондан эди:</b> {date}\n"
                    "✍️ <b>Ким:</b> {by}"),
        "ru": ("↩️ <b>Ваши результаты снова учитываются</b>\n\n"
               "📅 <b>Ограничение было с:</b> {date}\n"
               "✍️ <b>Кто:</b> {by}"),
        "en": ("↩️ <b>Your results count again</b>\n\n"
               "📅 <b>The cutoff was from:</b> {date}\n"
               "✍️ <b>By:</b> {by}"),
    },
    "leader_day_corrected": {
        "uz": ("🔄 <b>Bahoyingiz yangilandi — {score}%</b>\n\n"
               "📅 <b>Sana:</b> {date}\n\n"
               "📊 <b>Avval:</b> {before}% → <b>hozir:</b> {score}%\n"
               "❌ <b>Hozir qabul qilinmagan:</b> {rejected} ta vazifa\n\n"
               "<blockquote>Nima o'zgargani — quyidagi tugmadagi hisobotda.</blockquote>"),
        "uz_cyrl": ("🔄 <b>Баҳоингиз янгиланди — {score}%</b>\n\n"
                    "📅 <b>Сана:</b> {date}\n\n"
                    "📊 <b>Аввал:</b> {before}% → <b>ҳозир:</b> {score}%\n"
                    "❌ <b>Ҳозир қабул қилинмаган:</b> {rejected} та вазифа\n\n"
                    "<blockquote>Нима ўзгаргани — қуйидаги тугмадаги ҳисоботда.</blockquote>"),
        "ru": ("🔄 <b>Ваша оценка изменена — {score}%</b>\n\n"
               "📅 <b>Дата:</b> {date}\n\n"
               "📊 <b>Было:</b> {before}% → <b>стало:</b> {score}%\n"
               "❌ <b>Сейчас не принято:</b> {rejected} задач(и)\n\n"
               "<blockquote>Что именно изменилось — в отчёте по кнопке ниже.</blockquote>"),
        "en": ("🔄 <b>Your score was updated — {score}%</b>\n\n"
               "📅 <b>Date:</b> {date}\n\n"
               "📊 <b>Was:</b> {before}% → <b>now:</b> {score}%\n"
               "❌ <b>Currently not accepted:</b> {rejected} task(s)\n\n"
               "<blockquote>What changed is in the report behind the button below.</blockquote>"),
    },
    # ── the brigadir's DAY DIGEST, as a classic DM ───────────────────────────
    # What a client or API refusing the rich table gets instead. `{lines}` is
    # the table as plain lines — glyphs, names, scores and task numbers, one
    # string for all four languages — so the legend in the quote is what makes
    # the glyphs readable. `{changes_lines}` is the update's before → after.
    "leader_unit_report": {
        "uz": ("📋 <b>Liderlar hisoboti</b>\n\n"
               "👥 <b>Brigadir:</b> {supervisor}\n"
               "📅 <b>Sana:</b> {date} · {shift}-smena\n"
               "🎯 <b>Brigada natijasi:</b> {score}\n"
               "📨 <b>Topshirildi:</b> {submitted} / {owed}\n\n"
               "{lines}\n\n"
               "<blockquote>✅ qabul qilindi · ⚠️ rad etilgan vazifa bor · ⏳ tekshirilmoqda · "
               "🚫 topshirilmadi · ✏️ yopilmagan · ⚙️ tekshirib bo'lmadi · ➖ dalil yo'q · "
               "⏸ hisobga olinmaydi\n\n"
               "Batafsil hisobot — quyidagi tugmada.</blockquote>"),
        "uz_cyrl": ("📋 <b>Лидерлар ҳисоботи</b>\n\n"
                    "👥 <b>Бригадир:</b> {supervisor}\n"
                    "📅 <b>Сана:</b> {date} · {shift}-смена\n"
                    "🎯 <b>Бригада натижаси:</b> {score}\n"
                    "📨 <b>Топширилди:</b> {submitted} / {owed}\n\n"
                    "{lines}\n\n"
                    "<blockquote>✅ қабул қилинди · ⚠️ рад этилган вазифа бор · ⏳ текширилмоқда · "
                    "🚫 топширилмади · ✏️ ёпилмаган · ⚙️ текшириб бўлмади · ➖ далил йўқ · "
                    "⏸ ҳисобга олинмайди\n\n"
                    "Батафсил ҳисобот — қуйидаги тугмада.</blockquote>"),
        "ru": ("📋 <b>Отчёт лидеров</b>\n\n"
               "👥 <b>Бригадир:</b> {supervisor}\n"
               "📅 <b>Дата:</b> {date} · {shift}-я смена\n"
               "🎯 <b>Итог бригады:</b> {score}\n"
               "📨 <b>Сдано:</b> {submitted} / {owed}\n\n"
               "{lines}\n\n"
               "<blockquote>✅ принято · ⚠️ есть непринятые задачи · ⏳ на проверке · "
               "🚫 не сдан · ✏️ не закрыт · ⚙️ не проверено · ➖ нет фото · "
               "⏸ не учитывается\n\n"
               "Подробный отчёт — по кнопке ниже.</blockquote>"),
        "en": ("📋 <b>Leaders' report</b>\n\n"
               "👥 <b>Supervisor:</b> {supervisor}\n"
               "📅 <b>Date:</b> {date} · shift {shift}\n"
               "🎯 <b>Unit result:</b> {score}\n"
               "📨 <b>Filed:</b> {submitted} / {owed}\n\n"
               "{lines}\n\n"
               "<blockquote>✅ accepted · ⚠️ has rejected tasks · ⏳ in review · "
               "🚫 not filed · ✏️ not closed · ⚙️ not checked · ➖ no proofs · "
               "⏸ not counted\n\n"
               "The full report is behind the button below.</blockquote>"),
    },
    "leader_unit_report_corrected": {
        "uz": ("🔄 <b>Liderlar hisoboti yangilandi</b>\n\n"
               "👥 <b>Brigadir:</b> {supervisor}\n"
               "📅 <b>Sana:</b> {date} · {shift}-smena\n"
               "🎯 <b>Brigada natijasi:</b> {score}\n\n"
               "🔻 <b>Nima o'zgardi:</b>\n{changes_lines}\n\n"
               "{lines}\n\n"
               "<blockquote>✅ qabul qilindi · ⚠️ rad etilgan vazifa bor · ⏳ tekshirilmoqda · "
               "🚫 topshirilmadi · ✏️ yopilmagan · ⚙️ tekshirib bo'lmadi · ➖ dalil yo'q · "
               "⏸ hisobga olinmaydi\n\n"
               "Batafsil hisobot — quyidagi tugmada.</blockquote>"),
        "uz_cyrl": ("🔄 <b>Лидерлар ҳисоботи янгиланди</b>\n\n"
                    "👥 <b>Бригадир:</b> {supervisor}\n"
                    "📅 <b>Сана:</b> {date} · {shift}-смена\n"
                    "🎯 <b>Бригада натижаси:</b> {score}\n\n"
                    "🔻 <b>Нима ўзгарди:</b>\n{changes_lines}\n\n"
                    "{lines}\n\n"
                    "<blockquote>✅ қабул қилинди · ⚠️ рад этилган вазифа бор · ⏳ текширилмоқда · "
                    "🚫 топширилмади · ✏️ ёпилмаган · ⚙️ текшириб бўлмади · ➖ далил йўқ · "
                    "⏸ ҳисобга олинмайди\n\n"
                    "Батафсил ҳисобот — қуйидаги тугмада.</blockquote>"),
        "ru": ("🔄 <b>Отчёт лидеров обновлён</b>\n\n"
               "👥 <b>Бригадир:</b> {supervisor}\n"
               "📅 <b>Дата:</b> {date} · {shift}-я смена\n"
               "🎯 <b>Итог бригады:</b> {score}\n\n"
               "🔻 <b>Что изменилось:</b>\n{changes_lines}\n\n"
               "{lines}\n\n"
               "<blockquote>✅ принято · ⚠️ есть непринятые задачи · ⏳ на проверке · "
               "🚫 не сдан · ✏️ не закрыт · ⚙️ не проверено · ➖ нет фото · "
               "⏸ не учитывается\n\n"
               "Подробный отчёт — по кнопке ниже.</blockquote>"),
        "en": ("🔄 <b>Leaders' report updated</b>\n\n"
               "👥 <b>Supervisor:</b> {supervisor}\n"
               "📅 <b>Date:</b> {date} · shift {shift}\n"
               "🎯 <b>Unit result:</b> {score}\n\n"
               "🔻 <b>What changed:</b>\n{changes_lines}\n\n"
               "{lines}\n\n"
               "<blockquote>✅ accepted · ⚠️ has rejected tasks · ⏳ in review · "
               "🚫 not filed · ✏️ not closed · ⚙️ not checked · ➖ no proofs · "
               "⏸ not counted\n\n"
               "The full report is behind the button below.</blockquote>"),
    },
}


def _mk_notif_tg(nkey: str, params: dict, lang: str) -> str | None:
    """The HTML-formatted Telegram body for a notification, or None when the key
    has neither kind of rich variant and the caller should send the plain DM.

    Two sources, in order: a hand-written _NOTIF_TG_HTML template (the DM says
    more than the bell), else an icon in _NOTIF_TG_ICON, which promotes the key's
    own _NOTIF_STRINGS row shape to HTML. The result is self-contained — it
    carries its own title, because the HTML send path has no separate title
    line."""
    tmpls = _NOTIF_TG_HTML.get(nkey)
    icon = _NOTIF_TG_ICON.get(nkey)
    if not tmpls and not icon:
        return None                      # plain-DM key: don't prep values for nothing
    values = _notif_values(params, lang, escape=True)
    if tmpls:
        return (tmpls.get(lang) or tmpls.get("en")).format(**values)

    strings = _NOTIF_STRINGS.get(nkey, {})
    title_tmpl, body_tmpl = strings.get(lang) or strings.get("en") or ("", "")
    if not title_tmpl:
        return None
    title = title_tmpl.format(**values)
    body = _render_body(body_tmpl, values, html=True)
    return f"{icon} <b>{title}</b>\n\n{body}" if body else f"{icon} <b>{title}</b>"


def _jsonify_params(params: dict) -> dict:
    """Make a template params dict JSON-storable: dates → ISO strings; everything
    else (names, counts, slugs) is already JSON-safe."""
    return {
        k: (v.isoformat() if isinstance(v, (date, datetime)) else v)
        for k, v in (params or {}).items()
    }


def _notify(
    db: Session, telegram_id: int | None, title: str | None = None, body: str | None = None,
    type: str = "info", dm: bool = True, *,
    nkey: str | None = None, params: dict | None = None, lang: str | None = None,
    profile: str | None = None, subject=None,
):
    # Ghost Mode (admin header toggle): the change still applies and is recorded
    # in the audit trail, but no bell/Telegram notification is pushed to anyone.
    if notifications_suppressed():
        return
    # The test world tells only its own profiles (docs/test-profiles.md): a
    # row for anybody else would sit in a real person's bell.
    if test_world.mode() == test_world.TEST and (profile is None or test_world.hidden("key", profile)):
        return
    # What the row is ABOUT — (kind, id), the record a tap on the bell opens and
    # the thread its updates fold into (services/notification_center).
    from app.services import notification_center as notif_center
    skind, sid = notif_center.subject_cols(subject)
    # telegram_id None = the addressee profile is UNCLAIMED: the bell row queues
    # on the profile (whoever claims it inherits the history) and no DM goes out.
    if telegram_id is None:
        if profile is None:
            return
        dm = False
    if nkey is not None:
        # Template row: store the key + raw params so the bell renders it in each
        # viewer's current language. title/body are also stored, rendered in the
        # recipient's language, for the Telegram DM and as a legacy fallback.
        if lang is None:
            lang = _get_user_lang(db, telegram_id)
        title, body = _mk_notif(nkey, params or {}, lang)
        db.add(Notification(
            recipient_telegram_id=telegram_id, recipient_profile=profile, nkey=nkey,
            params=_jsonify_params(params or {}), title=title, body=body, type=type,
            subject_kind=skind, subject_id=sid,
        ))
    else:
        title, body = title or "", body or ""
        db.add(Notification(recipient_telegram_id=telegram_id, recipient_profile=profile,
                            title=title, body=body, type=type,
                            subject_kind=skind, subject_id=sid))
    # A person who switched this category to «app only» keeps the bell row and
    # loses the DM — their own choice, made on the notifications page.
    if dm and notif_center.telegram_muted(db, profile, nkey):
        dm = False
    if dm:
        try:
            from app.telegram_bot import send_tg_notification
            html = _mk_notif_tg(nkey, params, lang) if nkey else None
            send_tg_notification(telegram_id, title, body, html=html)
        except Exception:
            pass


def flush_queued_supervisor_dms(db: Session, telegram_id: int, manager_id: int) -> None:
    """A brigadir just got approved for a unit. Bell rows that were queued to the
    supervisor PROFILE while it was still unclaimed (e.g. a call-to-shift notice)
    were written with recipient_telegram_id NULL and never sent as a Telegram DM.
    Deliver them now and stamp them with the new holder's id so they are sent
    once and never replayed on a later re-claim. Bounded to the last 2 days so a
    fresh claim never dumps stale history into the chat. Called from the approval
    paths (decide_registration / admin add-role); guards its own errors there."""
    if notifications_suppressed():
        return
    key = _profile_key("supervisor", manager_id)
    if not key:
        return
    cutoff = datetime.now(timezone.utc) - timedelta(days=2)
    rows = db.query(Notification).filter(
        Notification.recipient_profile == key,
        Notification.recipient_telegram_id.is_(None),
        Notification.created_at >= cutoff,
    ).order_by(Notification.created_at).all()
    if not rows:
        return
    lang = _get_user_lang(db, telegram_id)
    from app.telegram_bot import send_tg_notification
    for r in rows:
        html = None
        if r.nkey:
            try:
                title, body = _mk_notif(r.nkey, r.params or {}, lang)
                html = _mk_notif_tg(r.nkey, r.params or {}, lang)
            except Exception:
                title, body = r.title or r.nkey, r.body or ""
        else:
            title, body = r.title or "", r.body or ""
        send_tg_notification(telegram_id, title, body, html=html)
        r.recipient_telegram_id = telegram_id   # delivered — don't replay
    db.commit()


def notify_profile(db: Session, profile: str | None, nkey: str, params: dict,
                   type: str = "info", exclude_account: int | None = None,
                   skip_accounts: set[int] | None = None,
                   markup_fn=None, rich_fn=None, photo_fn=None,
                   html_fn=None, subject=None, sent_fn=None) -> set[int]:
    """Notify a PROFILE — the person — wherever they are.

    Writes ONE bell row addressed to the profile (so every account holding it
    sees exactly one copy, and a future claimer inherits it) plus a Telegram DM
    to EVERY approved holder, each rendered in that account's own language.
    A profile nobody has claimed yet queues the bell row with no DM; it is
    delivered on claim (see flush_queued_supervisor_dms).

    This is the ONLY correct way to notify a person. A single-recipient _notify
    picks one registration, which means: co-holders never hear about work
    addressed to them, and after a handover the DM goes to whoever registered
    first — typically the person who left the post.

    ``exclude_account`` suppresses the DM to the account that triggered the
    event (no "you did this" buzz) while STILL writing the profile's bell row,
    so the person's colleagues are not silenced by the actor's own action.

    ``skip_accounts`` suppresses the DM to accounts already DMed about the SAME
    event through another profile — one person may hold two of the profiles an
    event addresses (a leader who also stands in as their unit's brigadir). The
    return value is the set of accounts this call DMed, so a caller notifying
    several profiles about one event accumulates it and passes it back in.

    ``markup_fn(lang)`` attaches an inline keyboard to the DM, built per
    recipient language — a notification whose whole point is "go and look at
    this" is a dead end without the button, and the bell row (which carries no
    keyboard) is not a substitute on a phone.

    ``rich_fn(lang)`` returns a Rich-HTML body (the sendRichMessage dialect:
    headings, tables, blockquotes) rendered per recipient language. It is
    tried FIRST and degrades to the classic DM when the client or the API
    refuses it (see ``send_tg_notification``), so a key that defines one is
    never worse off than a key that does not. The bell row is unchanged — it
    still reads the ``_NOTIF_STRINGS`` template.

    ``photo_fn(lang)`` returns an image for the DM, ``{"id", "name", "data"}``
    (the call forecast's card). With a rich body it rides as that body's
    figure; without one, or when rich is refused, it goes as a photo carrying
    the classic HTML as its caption, and only after that as the classic text.
    Built per language because a card prints words, and guarded like
    ``rich_fn``: the bell row never carries it.

    ``html_fn(lang)`` replaces the classic HTML DM body the template would
    produce — for a DM that carries LIVE figures the stored bell row must not
    (the auto-check warning: its bell says what to do, its DM also says where
    the leader stands right now, which an hour later is no longer true). It is
    what a client refusing ``rich_fn`` receives, so the two DMs can carry one
    card. Guarded like the others: a failure falls back to the template's HTML.

    ``rich_fn`` may also return a list of ``telegram_bot.RichTry`` — a body
    with buttons inside it, then the same body without them (see there).
    ``sent_fn(tid, lang, kind, index, result)`` is told what reached each
    holder (``send_tg_notification``'s ``on_sent``), for a caller that edits
    its copies later.
    """
    if notifications_suppressed() or not profile:
        return set()
    from app.identity import notice_holders

    # `notice_holders`: a twin unit's notices reach its person (`unit_twins`).
    holder_ids = notice_holders(db, profile)
    if not holder_ids:
        # unclaimed profile → queue the bell row only; no account to DM yet
        _notify(db, None, nkey=nkey, params=params, type=type, profile=profile,
                subject=subject)
        return set()
    # one profile-addressed bell row (DMs handled per-holder below) …
    _notify(db, holder_ids[0], nkey=nkey, params=params, type=type, dm=False,
            profile=profile, subject=subject)
    # … unless this person asked for this category in the app only …
    from app.services import notification_center as notif_center
    if notif_center.telegram_muted(db, profile, nkey):
        return set()
    # … then a DM to each holder in their own language (HTML variant when the
    # notification defines one, e.g. the call-forecast blockquote)
    from app.telegram_bot import send_tg_notification
    skip = set(skip_accounts or ())
    if exclude_account is not None:
        skip.add(exclude_account)
    dmed: set[int] = set()
    for tid in holder_ids:
        if tid in skip:
            continue
        lang = _get_user_lang(db, tid)
        title, body = _mk_notif(nkey, params, lang)
        html = None
        if html_fn is not None:
            try:
                html = html_fn(lang)
            except Exception:
                logger.exception("notify_profile: html build failed for %s", nkey)
        if html is None:
            html = _mk_notif_tg(nkey, params, lang)
        markup = None
        if markup_fn is not None:
            try:
                markup = markup_fn(lang)
            except Exception:
                logger.exception("notify_profile: markup build failed for %s", nkey)
        rich = None
        if rich_fn is not None:
            try:
                rich = rich_fn(lang)
            except Exception:
                # A broken card must cost the reader the CARD, never the DM.
                logger.exception("notify_profile: rich build failed for %s", nkey)
        photo = None
        if photo_fn is not None:
            try:
                photo = photo_fn(lang)
            except Exception:
                logger.exception("notify_profile: photo build failed for %s", nkey)
        on_sent = None
        if sent_fn is not None:
            def on_sent(kind, index, result, _tid=tid, _lang=lang):
                sent_fn(_tid, _lang, kind, index, result)
        try:
            send_tg_notification(tid, title, body, html=html, markup=markup,
                                 rich=rich, photo=photo, on_sent=on_sent)
        except Exception:
            pass
        dmed.add(tid)
    return dmed


def _notify_supervisor_all(db: Session, manager_id: int, nkey: str,
                           params: dict, type: str = "info", **kw) -> None:
    """Notify the supervisor profile of a unit (managers.id IS its profile id).
    ``kw`` rides through to ``notify_profile`` — ``rich_fn`` / ``photo_fn``."""
    notify_profile(db, _profile_key("supervisor", manager_id), nkey, params,
                   type, **kw)


# ── profile addressing ────────────────────────────────────────────────────────
# Bell rows are addressed to PROFILES (notifications.recipient_profile), not
# telegram accounts: one account can hold several profiles via role switching,
# and an unclaimed profile inherits its rows when claimed. The canonical key is
# "role:id" over the stable profile namespaces — role_profiles.id for
# admin / top-manager / shift-manager / leader / guest, managers.id for
# supervisor — never telegram_user_roles.id (role rows churn on re-claim).

# The implementations live in app/identity.py — THE single answer to "who is
# this person" for the whole app. These names are kept as the historical import
# surface (tasks.py, concerns.py and the bot import them from here).
_profile_key = identity.profile_key
_role_row_profile_key = identity.role_row_profile_key
_viewer_profile_key = identity.viewer_profile_key


def _assert_day_open(db: Session, manager_id: int, d: date):
    """Supervisors may not submit changes once they have closed the day."""
    if db.query(DayApproval).filter_by(manager_id=manager_id, date=d).first():
        raise HTTPException(
            status_code=409,
            detail="Day is closed — changes can no longer be submitted for this date",
        )


def _unit_has_attendance(db: Session, manager_id: int, d: date) -> bool:
    """True once the unit's verifix data for the date has landed (≥1 named row).
    Nameless hours-only leftovers created by split exchanges don't count."""
    return db.query(Attendance.id).filter(
        Attendance.manager_id == manager_id,
        Attendance.date == d,
        Attendance.worker_name.isnot(None),
        Attendance.worker_name.notin_(["", "nan", "NaN"]),
    ).first() is not None


class ExchangeTargetNoData(HTTPException):
    """A people-exchange may only target a unit whose verifix attendance for the
    date is already uploaded: upload_verifix wipes (manager, date) wholesale, so
    rows transferred into a data-less unit would be destroyed by its eventual
    upload. approvals.py re-raises this instead of folding it into the generic
    409 → "already handled" toast."""
    def __init__(self):
        super().__init__(
            status_code=409,
            detail="Target unit has no attendance data for this date yet — upload its verifix file first",
        )


def _find_supervisor(db: Session, manager_id: int) -> Optional[TelegramUserRole]:
    """The approved supervisor role instance for a unit. Role instances live in
    telegram_user_roles (a person may hold several roles); the returned row
    carries the telegram_id and the role-scoped full_name.

    Turnover leaves the former holder's approved row in place — nothing revokes
    it — so a unit can carry several approved supervisor rows. Pick the MOST
    RECENTLY approved one so notifications and their Telegram DMs reach the
    current brigadir; a stale row would send the DM to an old/blocked account
    while the bell (addressed to the stable profile) still shows correctly."""
    return db.query(TelegramUserRole).filter(
        TelegramUserRole.role == "supervisor",
        TelegramUserRole.role_id == manager_id,
        TelegramUserRole.status == "approved",
    ).order_by(
        TelegramUserRole.approved_at.desc().nullslast(),
        TelegramUserRole.id.desc(),
    ).first()


def _notify_all_parties(
    db: Session,
    manager_id: int,
    nkey: str,
    params: dict,
    ntype: str = "info",
    actor_tg_id: int = None,
    include_supervisor: bool = True,
    admin_dm: bool = True,
    subject=None,
):
    """Notify admins + relevant shift-managers + optionally supervisor, excluding
    the actor. Each recipient receives the notification in their own language.

    When ``admin_dm`` is False, admins still get the in-app (bell) notification
    but NOT the plain Telegram DM — used on request-creation events where admins
    instead receive the rich approve/reject button-message (see app.approvals)."""
    # ONE bell row per addressed PROFILE — per person. Building the recipient
    # set out of registrations instead gave a profile held by two accounts two
    # identical bell rows (three holders → three), because each holder
    # contributed its own row for the same person.
    from app.services import notification_center as notif_center
    admin_rows = db.query(Admin).all()
    admin_ids: set[int] = {a.telegram_id for a in admin_rows}
    # An admin is not told what they would only watch (`ADMIN_QUIET`).
    profiles: set[str] = set() if notif_center.admin_quiet(nkey, params) else {
        _profile_key("admin", a.profile_id) for a in admin_rows if a.profile_id
    }

    # Shift-managers answerable for THIS unit — every shift-manager since
    # 2026-11-04 (services/shift_scope.py) — as profiles, so a profile is
    # addressed once whether it is held by nobody, one person or three.
    # Only notices that wait on them (`shift_scope.sm_told`, 2026-11-11).
    if shift_scope.sm_told(nkey, params):
        role_ids = shift_scope.role_ids_for_unit(db, manager_id)
        profiles.update(_profile_key("shift-manager", rid) for rid in role_ids)

    # Supervisor
    if include_supervisor:
        profiles.add(_profile_key("supervisor", manager_id))
    profiles.discard(None)

    # The actor's own profile is skipped (no "you did this" notice), but their
    # COLLEAGUES on that same profile are not: excluding by account used to
    # silence the whole profile whenever one of its holders acted.
    actor_profiles = {
        r.profile_key or _role_row_profile_key(db, r)
        for r in db.query(TelegramUserRole).filter(
            TelegramUserRole.telegram_id == actor_tg_id,
            TelegramUserRole.status == "approved",
        ).all()
    } if actor_tg_id else set()

    dmed: set[int] = set()
    for prof in sorted(profiles):
        holders = identity.notice_holders(db, prof)
        if not holders:
            # unclaimed profile → queue the bell row, nobody to DM yet
            _notify(db, None, type=ntype, nkey=nkey, params=params, profile=prof,
                    subject=subject)
            continue
        # One bell row for the profile …
        _notify(db, holders[0], type=ntype, dm=False, nkey=nkey, params=params,
                profile=prof, subject=subject)
        # … then at most one DM per ACCOUNT, however many profiles it holds —
        # none at all for a person who keeps this category in the app.
        if prof in actor_profiles or notif_center.telegram_muted(db, prof, nkey):
            continue
        for tg_id in holders:
            if tg_id == actor_tg_id or tg_id in dmed:
                continue
            if not admin_dm and tg_id in admin_ids:
                continue
            dmed.add(tg_id)
            lang = _get_user_lang(db, tg_id)
            title, body = _mk_notif(nkey, params, lang)
            html = _mk_notif_tg(nkey, params, lang)
            try:
                from app.telegram_bot import send_tg_notification
                send_tg_notification(tg_id, title, body, html=html)
            except Exception:
                pass


def notify_supervisor_verifix_upload(db: Session, manager_id: int, d: date):
    """Tell a unit's supervisor that fresh verifix attendance data was uploaded
    for ``d``, so they can make their changes (people exchange, role change,
    deletion) and close the day. Called by the /admin/upload handler after each
    file is inserted — ONLY the supervisor is notified (no admins/shift-managers),
    and the day's close-state is left untouched.

    Verifix uploads are admin-only (/admin/upload is verify_admin-gated), so the
    supervisor is never the person who uploaded — the notification always fires
    for the unit's current brigadir. Addressed to the PROFILE, so EVERY account
    working as that brigadir is told the data landed; picking one registration
    meant only the earliest-approved holder heard about it, which after a
    handover is the person who left the post. An unclaimed supervisor profile
    still gets the bell queued — delivered as a DM once it is claimed.
    The caller must commit; the bell row is added to ``db``, DMs sent inline."""
    prof = _profile_key("supervisor", manager_id)
    if not identity.profile_holders(db, prof):
        logger.warning(
            "verifix upload for manager %s on %s: no approved supervisor to notify",
            manager_id, d,
        )
    # The DM greets the brigadir by name (see the verifix_uploaded HTML variant);
    # the plain bell text ignores the extra param.
    mgr = db.query(Manager).filter_by(id=manager_id).first()
    params = {"date": d}
    if mgr and mgr.name:
        params["name"] = mgr.name
    notify_profile(db, prof, nkey="verifix_uploaded", params=params,
                   subject=("unit_day", f"{manager_id}:{str(d)[:10]}"))


def _log_admin_action(
    db: Session,
    manager_id: int,
    attend_date: date,
    worker_name: str,
    action: str,          # "edit" | "delete"
    changes: dict,
    original: dict,
    admin_tg_id: int,
    admin_name: str,
    batch_id: Optional[str] = None,
):
    """Create a pre-approved EditRequest to log an admin's direct action."""
    supervisor = _find_supervisor(db, manager_id)
    sup_tg_id  = supervisor.telegram_id if supervisor else 0
    sup_name   = supervisor.full_name   if supervisor else ""

    logged_changes = {"_initiated_by": "admin", **changes}
    if action == "delete":
        logged_changes["_action"] = "delete"

    now = datetime.now(timezone.utc)
    req = EditRequest(
        manager_id=manager_id,
        supervisor_telegram_id=sup_tg_id,
        supervisor_name=sup_name,
        date=attend_date,
        worker_name=worker_name,
        changes=logged_changes,
        original=original,
        status="approved",
        processed_by_telegram_id=admin_tg_id,
        processed_by_name=admin_name,
        processed_at=now,
        batch_id=batch_id,
    )
    db.add(req)

    nkey = "admin_record_deleted" if action == "delete" else "admin_record_edited"
    _notify_all_parties(
        db, manager_id,
        nkey,
        {"worker_name": worker_name, "date": attend_date, "admin_name": admin_name},
        ntype="info",
        actor_tg_id=admin_tg_id,
        include_supervisor=True,
        subject=("unit_day", f"{manager_id}:{str(attend_date)[:10]}"),
    )


# ── Field options ──────────────────────────────────────────────────────────────

def file_field_options(db: Session) -> dict:
    """Job titles and schedules as the attendance FILES carried them — the
    загрузка cells' own titles, never the company's whole Verifix job list —
    and the subset a role change may name. A live day's dialog reads this too
    (`staff_live.field_options`); a live close copies its titles into
    `attendance`, so a title new since 6 Oct joins once a day is closed."""
    job_titles = [
        r[0] for r in db.query(distinct(Attendance.job_title))
        .filter(Attendance.job_title.isnot(None), Attendance.job_title != "nan", Attendance.job_title != "")
        .order_by(Attendance.job_title).all()
    ]
    schedules = [
        r[0] for r in db.query(distinct(Attendance.schedule))
        .filter(Attendance.schedule.isnot(None), Attendance.schedule != "nan", Attendance.schedule != "")
        .order_by(Attendance.schedule).all()
    ]
    return {
        "job_titles": job_titles,
        "schedules": schedules,
        # The four titles a Role Change may name (`ROLE_CHANGE_TARGETS`).
        "assignable_job_titles": role_change_targets(job_titles),
    }


@router.get("/field-options")
def field_options(db: Session = Depends(get_db), caller=Depends(_require_staff)):
    return file_field_options(db)


# ── Supervisors list (admin picker) ───────────────────────────────────────────

@router.get("/supervisors")
def list_supervisors(caller=Depends(_get_caller), db: Session = Depends(get_db)):
    """Unit reference list — names and shifts only, no attendance data.

    Deliberately NOT behind `_require_staff`: it is also the unit picker the
    admin panel's Cleanup tab needs, and a cleanup grantee has no business
    holding the whole /staff page just to read unit names. That grant is the
    ONLY new way in — every other caller goes through the original two checks
    (staff/daily page access, then admin-or-shift-manager) unchanged."""
    cleanup_scope = cap_scope(db, caller, CAP_CLEANUP)
    # A staff/daily page grant at "all" is the unit picker's whole point: the
    # person may read every unit's day, so they must be able to list the units.
    sees_all_units = _staff_sees_all(db, caller)
    # A top-manager pinned to one plant lists that plant's units — their grant
    # «all» reads as their plant (`factory_scope.viewer_unit_ids`, 2026-11-26).
    plant_bound = factory_scope.plant_bound(db, caller)
    if cleanup_scope is None and not sees_all_units:
        if not role_can_access(caller.get("role"), ["staff", "daily"], get_page_access(db),
                               capability_pages(db, caller), caller_denied_pages(db, caller)):
            raise HTTPException(status_code=403, detail="Access denied")
        if caller.get("role") not in ("admin", "shift-manager") and not plant_bound:
            raise HTTPException(status_code=403, detail="Admin or shift-manager only")
    q = db.query(Manager).filter(Manager.archived.is_(False)).order_by(Manager.shift, Manager.name)
    vis = _visible_manager_ids(db, caller)  # None = all (admin); shift-managers see their shift only
    # A cleanup grant at "all" is admin reach by definition — the tab exists to
    # undo an upload that landed on the wrong unit, which needs every unit.
    if cleanup_scope == "all" or sees_all_units:
        vis = None
    if vis is not None:
        q = q.filter(Manager.id.in_(vis))
    # `zagruzka_on` lets /daily's and /staff's pickers drop a unit whose
    # загрузка is switched off; the Cleanup tab keeps listing every unit.
    return [{"manager_id": m.id, "full_name": m.name, "shift": m.shift,
             "zagruzka_on": bool(m.zagruzka_on)} for m in q.all()]


# ── Attendance fetch ───────────────────────────────────────────────────────────

@router.get("/attendance")
def get_attendance(
    attend_date: str,
    manager_id: Optional[int] = None,
    caller=Depends(_require_staff),
    db: Session = Depends(get_db),
):
    role    = caller.get("role")
    role_id = caller.get("role_id")
    # A personal staff/daily page grant at "all" reads like admin: any unit, with
    # a supervisor's own still the default when the page sends no manager_id.
    sees_all = _staff_sees_all(db, caller)

    if role == "supervisor" and not (sees_all and manager_id):
        manager_id = role_id
        if not manager_id:
            raise HTTPException(status_code=400, detail="Supervisor has no linked manager")
    elif factory_scope.plant_bound(db, caller):
        # a top-manager pinned to one plant: any unit of it (2026-11-26)
        if not manager_id:
            raise HTTPException(status_code=400, detail="manager_id required")
        if not _can_touch_manager(db, caller, manager_id):
            raise HTTPException(status_code=403, detail="Not allowed for this manager")
    elif role == "admin" or sees_all:
        if not manager_id:
            raise HTTPException(status_code=400, detail="manager_id required for admin")
    elif role == "shift-manager":
        if not manager_id:
            raise HTTPException(status_code=400, detail="manager_id required")
        if not _can_touch_manager(db, caller, manager_id):
            raise HTTPException(status_code=403, detail="Not allowed for this manager")
    else:
        raise HTTPException(status_code=403, detail="Not allowed")

    try:
        d = date.fromisoformat(attend_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")

    rows = db.query(Attendance).filter(
        Attendance.manager_id == manager_id,
        Attendance.date == d,
        Attendance.worker_name.isnot(None),
        Attendance.worker_name.notin_(["", "nan", "NaN"]),
    ).order_by(Attendance.worker_name).all()

    pending = db.query(EditRequest).filter(
        EditRequest.manager_id == manager_id,
        EditRequest.date == d,
        EditRequest.status == "pending",
    ).all()
    pending_map = {r.worker_name: r for r in pending}

    # Workers moved onto a task (approved people-exchange) stay on this page but
    # show "not came" + a task pill. Map worker_name → task_name.
    #
    # below_min_eff: → task workers whose split cleared 2h on NEITHER side (e.g. sent
    # home ~1h in via the "Uyga qaytarilgan" task) don't count as anyone's worker.
    # Newly-applied exchanges already blank them off the roster (_apply_split_exchange),
    # but a doc applied under the old rule — or restored by a verifix re-upload — leaves
    # the worker named with her before-T hours, so drop her here too and fold her
    # effective before-T hours into extra_hours (mirrors the blanking, at read time).
    task_map: dict[str, str] = {}
    below_min_eff: dict[str, float] = {}
    for ex in db.query(HrDocument).filter(
        HrDocument.doc_type   == "people_exchange",
        HrDocument.manager_id == manager_id,
        HrDocument.date       == d,
        HrDocument.status     == "approved",
    ).all():
        pl = ex.payload or {}
        if pl.get("target_type") != "task":
            continue
        ttime = pl.get("transfer_time")
        for emp in pl.get("employees", []):
            wn = emp.get("worker_name")
            if not wn:
                continue
            task_map[wn] = pl.get("task_name")
            if ttime or pl.get("return_time"):
                plan = _compute_split(emp.get("snapshot") or {}, ttime, pl.get("return_time"))
                if plan and max(plan["part1"], plan["part2"]) < MIN_MOVED_ZAGRUZKA_HOURS:
                    below_min_eff[wn] = plan["part1_eff"]

    def _serialize(row: Attendance):
        pr = pending_map.get(row.worker_name)
        return {
            "id":                row.id,
            "worker_name":       row.worker_name,
            "job_title":         row.job_title,
            "schedule":          row.schedule,
            "clock_in_out":      row.clock_in_out,
            "hours_worked":      float(row.hours_worked)      if row.hours_worked      is not None else None,
            "early_arrival_min": float(row.early_arrival_min) if row.early_arrival_min is not None else None,
            "effective_hours":   float(row.effective_hours)   if row.effective_hours   is not None else None,
            # Which cell the single-file «Davomat» upload filed the row under.
            # NULL on days that came in through the older per-supervisor files.
            "verifix_code":      row.verifix_code,
            # A worker split across two of this unit's cells («Yacheykalar»):
            # both halves keep the NAME — the worker is on this roster either
            # way — and `hc_weight` is what stops the per-cell headcount
            # counting them twice. NULL stays NULL on the wire rather than
            # being normalised to 1.0: only the null tells an unsplit row from
            # a half that happens to be worth a whole person.
            "hc_weight":         float(row.hc_weight) if row.hc_weight is not None else None,
            "split_of":          row.split_of,
            # The unit's own brigadir — on the roster, never in the load.
            "is_supervisor":     bool(row.is_supervisor),
            "on_task":           task_map.get(row.worker_name),
            "pending_request":   {"id": pr.id, "changes": pr.changes, "original": pr.original} if pr else None,
        }

    # Sum of hours for rows that have no worker name (hidden from table but counted in totals)
    extra_hours = db.query(func.sum(Attendance.hours_worked)).filter(
        Attendance.manager_id == manager_id,
        Attendance.date == d,
        or_(
            Attendance.worker_name.is_(None),
            Attendance.worker_name.in_(["", "nan", "NaN"]),
        ),
        Attendance.hours_worked.isnot(None),
        Attendance.hours_worked > 0,
    ).scalar() or 0.0
    extra_hours = float(extra_hours)   # func.sum on a Numeric col returns Decimal

    mgr = db.query(Manager).filter_by(id=manager_id).first()

    # Drop below-min → task workers that are still named (old-rule doc or post
    # re-upload) and credit their effective before-T hours to the unit's extra_hours,
    # so the count/table/totals match a freshly-blanked worker without a re-approval.
    workers = []
    for r in rows:
        if r.worker_name in below_min_eff:
            extra_hours += below_min_eff[r.worker_name]
            continue
        workers.append(_serialize(r))

    # Name catalog for the codes present today, so the page can label the cell
    # column in the viewer's language. Codes with no Cell record (e.g. a brand
    # new «Код подразделения») still render — as the bare code.
    codes = sorted({r.verifix_code for r in rows if r.verifix_code})
    cells = []
    if codes:
        by_code = {c.verifix_code: c for c in db.query(Cell).filter(Cell.verifix_code.in_(codes)).all()}
        # The cell's LEADER — what the Yacheyka column and its filter print
        # beside the code, since a cell is never written out by its workshop
        # name (frontend `utils/cellName.js`). One query for the whole day.
        lids = {c.leader_id for c in by_code.values() if c.leader_id}
        lead_names = {
            p.id: p.name
            for p in db.query(RoleProfile).filter(RoleProfile.id.in_(lids)).all()
        } if lids else {}
        for code in codes:
            c = by_code.get(code)
            cells.append({
                # cell_id lets the Yacheyka column link to /cells/:id; None for
                # codes the registry doesn't know (they render as inert text).
                "cell_id":      c.id if c else None,
                "verifix_code": code,
                "leader_name":  lead_names.get(c.leader_id) if c else None,
                "name_uz":      c.name_workshop_uz      if c else None,
                "name_uz_cyrl": c.name_workshop_uz_cyrl if c else None,
                "name_ru":      c.name_workshop_ru      if c else None,
                "name_en":      c.name_workshop_en      if c else None,
            })

    return {
        "manager_id":   manager_id,
        "manager_name": mgr.name if mgr else None,
        "date":         attend_date,
        "workers":      workers,
        "cells":        cells,
        "extra_hours":  round(float(extra_hours), 2),
    }


# ── Admin direct update ────────────────────────────────────────────────────────

class DirectUpdateBody(BaseModel):
    manager_id:   int
    attend_date:  str
    worker_name:  str
    job_title:    Optional[str]   = None
    schedule:     Optional[str]   = None
    hours_worked: Optional[float] = None


@router.post("/attendance/update")
def admin_update(body: DirectUpdateBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    _require_cap_over_unit(caller, db, CAP_ATTENDANCE_EDIT, body.manager_id)

    d = date.fromisoformat(body.attend_date)
    row = db.query(Attendance).filter(
        Attendance.manager_id == body.manager_id,
        Attendance.date == d,
        Attendance.worker_name == body.worker_name,
        Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Attendance record not found")

    row_id = row.id      # snapshot: the commit below expires the instance
    original = {
        "job_title":    row.job_title   or "",
        "schedule":     row.schedule    or "",
        "hours_worked": _whole_day_hours(db, row),
    }
    changes = {}
    if body.job_title    is not None: changes["job_title"]    = body.job_title
    if body.schedule     is not None: changes["schedule"]     = body.schedule
    if body.hours_worked is not None: changes["hours_worked"] = body.hours_worked

    # A split worker is TWO rows. `job_title` and `schedule` describe the person
    # and belong on both — leaving one behind puts the halves on opposite sides
    # of `is_direct_role`, i.e. in and out of the load at once. `hours_worked`
    # is different: it restates the whole DAY, and a division of the old total
    # cannot describe the new one, so the split is folded back first and the
    # supervisor re-makes it. Both are done BEFORE the write, so the edit lands
    # on a row that means what the admin thinks it means.
    if body.hours_worked is not None:
        _merge_split_halves(db, row)
    sec = _split_secondary(db, row)
    if body.job_title    is not None: row.job_title    = body.job_title
    if body.schedule     is not None: row.schedule     = body.schedule
    if body.hours_worked is not None: row.hours_worked = body.hours_worked
    if sec is not None:
        if body.job_title is not None: sec.job_title = body.job_title
        if body.schedule  is not None: sec.schedule  = body.schedule

    if changes:
        _log_admin_action(
            db, body.manager_id, d, body.worker_name,
            "edit", changes, original,
            int(caller["sub"]), caller.get("full_name", "Admin"),
        )
    db.commit()
    if changes:
        unit = unit_name(db, body.manager_id)
        diff = [(f, original.get(f), v) for f, v in changes.items()]
        alert_grant_use(
            db, caller, CAP_ATTENDANCE_EDIT, "attendance.edit",
            details=[("unit", unit),
                     ("worker", body.worker_name),
                     ("date", body.attend_date)],
            changes=diff,
        )
        action_log.enrich(
            target_kind="worker", target_id=row_id, target_name=body.worker_name,
            unit_id=body.manager_id, unit_name=unit, day=d,
            details=[("unit", unit), ("worker", body.worker_name),
                     ("date", body.attend_date)],
            changes=diff,
        )
    return {"ok": True}


# ── Admin direct delete ────────────────────────────────────────────────────────

class AdminDeleteBody(BaseModel):
    manager_id:  int
    attend_date: str
    worker_name: str


@router.post("/attendance/delete")
def admin_delete(body: AdminDeleteBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    _require_cap_over_unit(caller, db, CAP_ATTENDANCE_DELETE, body.manager_id)

    d = date.fromisoformat(body.attend_date)
    row = db.query(Attendance).filter(
        Attendance.manager_id == body.manager_id,
        Attendance.date == d,
        Attendance.worker_name == body.worker_name,
        Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Attendance record not found")

    row_id = row.id      # snapshot: the row is gone after the delete below
    original = {
        "job_title":    row.job_title   or "",
        "schedule":     row.schedule    or "",
        "hours_worked": _whole_day_hours(db, row),
    }

    _log_admin_action(
        db, body.manager_id, d, body.worker_name,
        "delete", {}, original,
        int(caller["sub"]), caller.get("full_name", "Admin"),
    )
    _drop_split_secondary(db, row)
    db.delete(row)
    db.commit()
    unit = unit_name(db, body.manager_id)
    diff = [(f, v, None) for f, v in original.items()]
    alert_grant_use(
        db, caller, CAP_ATTENDANCE_DELETE, "attendance.delete",
        details=[("unit", unit),
                 ("worker", body.worker_name),
                 ("date", body.attend_date)],
        changes=diff,
    )
    action_log.enrich(
        target_kind="worker", target_id=row_id, target_name=body.worker_name,
        unit_id=body.manager_id, unit_name=unit, day=d,
        details=[("unit", unit), ("worker", body.worker_name),
                 ("date", body.attend_date)],
        changes=diff,
    )
    return {"ok": True}


# ── Admin / Supervisor bulk delete from attendance ────────────────────────────

class BulkDeleteBody(BaseModel):
    manager_id:       Optional[int]  = None   # required for admin
    attend_date:      str
    worker_names:     List[str]
    replace_batch_id: Optional[str]  = None   # supervisor: withdraw old batch before creating new


@router.post("/attendance/bulk-delete")
def bulk_delete_attendance(
    body: BulkDeleteBody,
    caller=Depends(_require_staff),
    db: Session = Depends(get_db),
):
    role = caller.get("role")
    # `direct` = delete the rows outright instead of filing pending requests.
    # Admins always did; a staff.attendance.delete grant is precisely the power
    # to do the same, so a granted supervisor stops queueing their own requests
    # and deletes — which is what "fix attendance directly" was granted for.
    granted = has_cap(db, caller, CAP_ATTENDANCE_DELETE)
    if role not in ("admin", "supervisor") and not granted:
        raise HTTPException(status_code=403, detail="Not allowed")
    if not body.worker_names:
        raise HTTPException(status_code=400, detail="No workers specified")

    direct = role == "admin" or granted
    if direct:
        # Grantees act from their own unit's page, which sends no manager_id —
        # fall back to their unit before demanding one.
        manager_id = body.manager_id or caller.get("role_id")
        if not manager_id:
            raise HTTPException(status_code=400, detail="manager_id required for admin")
        _require_cap_over_unit(caller, db, CAP_ATTENDANCE_DELETE, manager_id)
    else:
        manager_id = caller.get("role_id")
        if not manager_id:
            raise HTTPException(status_code=400, detail="Supervisor has no linked manager")

    try:
        d = date.fromisoformat(body.attend_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")

    affected = 0
    pending_admin_batch = None   # (batch_id, manager_id, date, supervisor_name, names) for supervisor batches

    if direct:
        # One batch_id per bulk action so the logged requests appear as a
        # single grouped row in the Requests tab.
        admin_batch_id = str(uuid4())
        deleted_rows: list[tuple] = []   # (worker, job_title, None) for the grant alert
        for worker_name in body.worker_names:
            row = db.query(Attendance).filter(
                Attendance.manager_id  == manager_id,
                Attendance.date        == d,
                Attendance.worker_name == worker_name,
                Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
            ).first()
            if not row:
                continue
            original = {
                "job_title":    row.job_title   or "",
                "schedule":     row.schedule    or "",
                "hours_worked": _whole_day_hours(db, row),
            }
            _log_admin_action(
                db, manager_id, d, worker_name,
                "delete", {}, original,
                int(caller["sub"]), caller.get("full_name", "Admin"),
                batch_id=admin_batch_id,
            )
            deleted_rows.append((worker_name, original["job_title"], None))
            _drop_split_secondary(db, row)
            db.delete(row)
            affected += 1
    else:
        # Supervisor → create pending delete requests
        _assert_day_open(db, manager_id, d)
        supervisor_tg_id = int(caller["sub"])
        supervisor_name  = caller.get("full_name", "")

        # If editing an existing batch: withdraw all its pending requests first
        if body.replace_batch_id:
            old_reqs = db.query(EditRequest).filter(
                EditRequest.batch_id == body.replace_batch_id,
                EditRequest.status   == "pending",
            ).all()
            for req in old_reqs:
                req.status = "rejected"

        # Generate one batch_id for all requests created in this call
        new_batch_id = str(uuid4())
        created_names: list[str] = []

        for worker_name in body.worker_names:
            row = db.query(Attendance).filter(
                Attendance.manager_id  == manager_id,
                Attendance.date        == d,
                Attendance.worker_name == worker_name,
                Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
            ).first()
            if not row:
                continue
            # Skip if there's already an active pending request for this worker
            # (outside of the batch being replaced)
            existing = db.query(EditRequest).filter(
                EditRequest.manager_id  == manager_id,
                EditRequest.date        == d,
                EditRequest.worker_name == worker_name,
                EditRequest.status      == "pending",
            ).first()
            if existing:
                continue
            original = {
                "job_title":    row.job_title   or "",
                "schedule":     row.schedule    or "",
                "hours_worked": _whole_day_hours(db, row),
            }
            db.add(EditRequest(
                manager_id=manager_id,
                supervisor_telegram_id=supervisor_tg_id,
                supervisor_name=supervisor_name,
                date=d,
                worker_name=worker_name,
                changes={"_action": "delete"},
                original=original,
                status="pending",
                batch_id=new_batch_id,
            ))
            created_names.append(worker_name)
            affected += 1

        if affected > 0:
            _notify_all_parties(
                db, manager_id,
                "bulk_delete_request",
                {"supervisor_name": supervisor_name, "count": affected, "date": body.attend_date},
                ntype="info",
                actor_tg_id=supervisor_tg_id,
                include_supervisor=False,
                admin_dm=False,        # admins get the rich approve/reject message instead
                subject=("edit_batch", new_batch_id),
            )
            pending_admin_batch = (new_batch_id, manager_id, d, supervisor_name, created_names)

    print(f"[bulk-delete] role={role} manager_id={manager_id} date={body.attend_date} requested={len(body.worker_names)} affected={affected} — committing")
    db.commit()
    print(f"[bulk-delete] commit OK")
    if direct and affected:
        unit = unit_name(db, manager_id)
        alert_grant_use(
            db, caller, CAP_ATTENDANCE_DELETE, "attendance.bulk_delete",
            details=[("unit", unit),
                     ("date", body.attend_date),
                     ("count", affected)],
            changes=deleted_rows,
        )
        action_log.enrich(
            target_kind="batch", target_id=admin_batch_id,
            unit_id=manager_id, unit_name=unit, day=d,
            details=[("unit", unit), ("date", body.attend_date),
                     ("count", affected)],
            changes=deleted_rows,
        )
    elif pending_admin_batch:
        # The supervisor branch deletes nothing — it FILES a batch of delete
        # requests, so this row must not read as a deletion that happened.
        _b_id, _b_mid, _b_date, _b_sup, _b_names = pending_admin_batch
        action_log.enrich(
            action="attendance.request_filed",
            target_kind="batch", target_id=_b_id,
            unit_id=manager_id, day=d,
            details=[("date", body.attend_date), ("count", affected),
                     ("workers", ", ".join(_b_names[:10])
                      + (f" +{len(_b_names) - 10}" if len(_b_names) > 10 else "")),
                     ("status", "pending")],
        )
    # A replaced batch's old requests were just rejected — clear its admin message.
    if body.replace_batch_id:
        try:
            from app.approvals import edit_admin_notices
            edit_admin_notices("edit_batch", str(body.replace_batch_id), "rejected",
                               caller.get("full_name", ""))
        except Exception:
            pass
    # Supervisor batch → send one approve/reject button-message to admins.
    if pending_admin_batch:
        try:
            from app.approvals import send_edit_batch_to_admins
            send_edit_batch_to_admins(db, *pending_admin_batch)
        except Exception:
            pass
    return {"ok": True, "affected": affected}


# ── Deleted workers (restorable) ─────────────────────────────────────────────

@router.get("/attendance/deleted")
def get_deleted_workers(
    manager_id: Optional[int] = None,
    caller=Depends(_require_staff),
    db: Session = Depends(get_db),
):
    """
    Returns all approved delete-requests that have NOT been undone yet.
    Admin: optional manager_id filter; omit to see all managers' deletions.
    Supervisor: always scoped to their own manager.
    """
    role    = caller.get("role")
    role_id = caller.get("role_id")
    adm     = _staff_admin(db, caller)

    if role == "supervisor" and not (adm and manager_id):
        manager_id = role_id
        if not manager_id:
            raise HTTPException(status_code=400, detail="Supervisor has no linked manager")
    elif adm:
        pass  # manager_id is an optional filter; None → all managers
    else:
        raise HTTPException(status_code=403, detail="Not allowed")

    q = db.query(EditRequest).filter(
        EditRequest.status == "approved",
        EditRequest.changes["_action"].astext == "delete",
    )
    if manager_id:
        q = q.filter(EditRequest.manager_id == manager_id)

    rows = q.order_by(EditRequest.processed_at.desc().nullslast()).all()

    mgr_names = {m.id: m.name for m in db.query(Manager).all()}

    return [
        {
            "id":            r.id,
            "manager_id":    r.manager_id,
            "manager_name":  mgr_names.get(r.manager_id, "—"),
            "worker_name":   r.worker_name,
            "date":          r.date.isoformat(),
            "original":      r.original or {},
            "deleted_by":    r.processed_by_name or r.supervisor_name or "—",
            "deleted_at":    r.processed_at.isoformat() if r.processed_at else None,
        }
        for r in rows
    ]


# ── Create request (supervisor — edit or delete) ───────────────────────────────

class CreateRequestBody(BaseModel):
    attend_date: str
    worker_name: str
    action:      str  = "edit"   # "edit" | "delete"
    changes:     dict = {}
    original:    dict


@router.post("/requests", status_code=201)
def create_request(body: CreateRequestBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    if caller.get("role") != "supervisor":
        raise HTTPException(status_code=403, detail="Supervisors only")

    manager_id       = caller.get("role_id")
    supervisor_tg_id = int(caller["sub"])
    supervisor_name  = caller.get("full_name", "")

    if not manager_id:
        raise HTTPException(status_code=400, detail="Supervisor has no linked manager")

    d = date.fromisoformat(body.attend_date)
    _assert_day_open(db, manager_id, d)

    existing = db.query(EditRequest).filter(
        EditRequest.manager_id == manager_id,
        EditRequest.date == d,
        EditRequest.worker_name == body.worker_name,
        EditRequest.status == "pending",
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="A pending request already exists for this row")

    changes  = {"_action": "delete"} if body.action == "delete" else body.changes
    req = EditRequest(
        manager_id=manager_id,
        supervisor_telegram_id=supervisor_tg_id,
        supervisor_name=supervisor_name,
        date=d,
        worker_name=body.worker_name,
        changes=changes,
        original=body.original,
        status="pending",
    )
    db.add(req)
    db.flush()

    req_nkey = "new_delete_request" if body.action == "delete" else "new_edit_request"
    _notify_all_parties(
        db, manager_id,
        req_nkey,
        {"supervisor_name": supervisor_name, "worker_name": body.worker_name, "date": body.attend_date},
        ntype="info",
        actor_tg_id=supervisor_tg_id,
        include_supervisor=False,  # supervisor created it, no need to notify them
        admin_dm=False,            # admins get the rich approve/reject message instead
        subject=("edit_request", req.id),
    )

    req_id = req.id      # snapshot: the commit below expires the instance
    db.commit()
    action_log.enrich(
        target_kind="request", target_id=req_id, target_name=body.worker_name,
        unit_id=manager_id, day=d,
        details=[("worker", body.worker_name), ("date", body.attend_date),
                 ("mode", body.action), ("status", "pending")],
        changes=[(f, (body.original or {}).get(f), v)
                 for f, v in changes.items() if not f.startswith("_")],
    )
    # Admins get an approve/reject button-message with the full request detail.
    try:
        from app.approvals import send_edit_request_to_admins
        send_edit_request_to_admins(db, req)
    except Exception:
        pass
    return {"id": req_id}


# ── Pending count ──────────────────────────────────────────────────────────────

@router.get("/requests/pending-count")
def pending_count(caller=Depends(_require_staff), db: Session = Depends(get_db)):
    role   = caller.get("role")
    tg_id  = int(caller["sub"])

    q = db.query(EditRequest).filter(EditRequest.status == "pending")

    if _staff_admin(db, caller):
        pass   # every unit's, as an admin's
    elif role == "supervisor":
        # The unit IS the supervisor profile (managers.id), so scoping by it
        # counts everything the PERSON filed — from any of their logins — and
        # nothing from the other units a multi-role user also supervises.
        # Counting by account instead gave two people running one unit two
        # different pending totals.
        if caller.get("role_id"):
            q = q.filter(EditRequest.manager_id == caller["role_id"])
        else:
            q = q.filter(EditRequest.supervisor_telegram_id == tg_id)
    elif role == "shift-manager":
        sm_slot = caller.get("role_id")
        if not sm_slot:
            return {"count": 0}
        q = q.filter(EditRequest.manager_id.in_(shift_scope.unit_ids(db, sm_slot)))

    return {"count": q.count()}


# ── List requests ──────────────────────────────────────────────────────────────

@router.get("/requests")
def list_requests(caller=Depends(_require_staff), db: Session = Depends(get_db)):
    role    = caller.get("role")
    role_id = caller.get("role_id")
    tg_id   = int(caller["sub"])

    q = db.query(EditRequest)

    if _staff_admin(db, caller):
        pass   # every unit's, as an admin's
    elif role == "supervisor":
        # Everything filed for the unit — the unit IS this person's profile, so
        # a co-holder's requests are this person's requests. (Previously each
        # account saw only what it had personally filed, so the other holder's
        # pending requests were invisible while still blocking the day.)
        # Includes admin's logged actions on the unit's workers.
        if role_id:
            q = q.filter(EditRequest.manager_id == role_id)
        else:
            q = q.filter(EditRequest.supervisor_telegram_id == tg_id)
    elif role == "shift-manager":
        if not role_id:
            return []
        # The shift comes from the PROFILE (the old id<=2 guess sent every
        # shift-1 profile created after the original four slots to shift 2),
        # and so does the plant.
        q = q.filter(EditRequest.manager_id.in_(shift_scope.unit_ids(db, role_id)))
    # admin sees all

    rows = q.order_by(EditRequest.created_at.desc()).all()

    def _ser(r: EditRequest):
        return {
            "id":                       r.id,
            "manager_id":               r.manager_id,
            "supervisor_name":          r.supervisor_name,
            "date":                     r.date.isoformat(),
            "worker_name":              r.worker_name,
            "changes":                  r.changes,
            "original":                 r.original,
            "status":                   r.status,
            "processed_by_name":        r.processed_by_name,
            "processed_by_telegram_id": r.processed_by_telegram_id,
            "created_at":               r.created_at.isoformat() if r.created_at else None,
            "processed_at":             r.processed_at.isoformat() if r.processed_at else None,
        }

    return [_ser(r) for r in rows]


# ── Approve / Reject ───────────────────────────────────────────────────────────

def _process_request(req_id: int, action: str, caller: dict, db: Session):
    granted = has_cap(db, caller, CAP_REQUESTS_APPROVE)
    if caller.get("role") not in ("admin", "shift-manager") and not granted:
        raise HTTPException(status_code=403, detail="Not authorised")

    req = db.query(EditRequest).filter_by(id=req_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=409, detail="Request already processed")

    # A grant at "own" scope adds the ACTION but not the reach: the request must
    # still sit inside the rows this profile already sees. Roles that could
    # already approve (admin, shift-manager) are unaffected — grants are
    # additive and never narrow an existing authority.
    if (granted and caller.get("role") not in ("admin", "shift-manager")
            and not scope_is_all(db, caller, CAP_REQUESTS_APPROVE)):
        units = _caller_unit_ids(caller, db)
        if units is not None and req.manager_id not in units:
            raise HTTPException(status_code=403, detail="Not authorised")

    # A native shift-manager may act only on their own units' requests — the
    # same rule undo_request enforces. Without this, approve/reject was looser
    # than undo, letting a shift-1 manager edit shift-2 attendance.
    if caller.get("role") == "shift-manager":
        sm_slot = caller.get("role_id")
        if not sm_slot:
            raise HTTPException(status_code=403, detail="No shift assigned")
        if not shift_scope.covers(db, sm_slot, req.manager_id):
            raise HTTPException(status_code=403, detail="Not responsible for this unit")

    processor_tg_id = int(caller["sub"])
    processor_name  = caller.get("full_name", "")
    now = datetime.now(timezone.utc)

    req.status                   = action
    req.processed_by_telegram_id = processor_tg_id
    req.processed_by_name        = processor_name
    req.processed_at             = now

    if action == "approved":
        changes = req.changes or {}
        att_row = db.query(Attendance).filter(
            Attendance.manager_id == req.manager_id,
            Attendance.date       == req.date,
            Attendance.worker_name == req.worker_name,
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if att_row:
            if changes.get("_action") == "delete":
                _drop_split_secondary(db, att_row)
                db.delete(att_row)
            else:
                field_changes = {k: v for k, v in changes.items() if not k.startswith("_")}
                if "job_title"    in field_changes: att_row.job_title    = field_changes["job_title"]
                if "schedule"     in field_changes: att_row.schedule     = field_changes["schedule"]
                if "hours_worked" in field_changes: att_row.hours_worked = float(field_changes["hours_worked"])

    is_approved = action == "approved"
    ntype       = "success" if is_approved else "warning"
    sup_nkey    = "request_approved_supervisor" if is_approved else "request_rejected_supervisor"
    others_nkey = "request_approved_others"     if is_approved else "request_rejected_others"

    # Notify supervisor about their request result (different message). The
    # request belongs to a unit, so it addresses that unit's supervisor profile.
    if req.supervisor_telegram_id:
        _notify(
            db, req.supervisor_telegram_id,
            type="success" if is_approved else "error",
            nkey=sup_nkey,
            params={"worker_name": req.worker_name, "date": req.date, "processor_name": processor_name},
            profile=_profile_key("supervisor", req.manager_id),
            subject=("edit_request", req.id),
        )

    # Notify admin + shift-managers (supervisor already notified above)
    _notify_all_parties(
        db, req.manager_id,
        others_nkey,
        {"processor_name": processor_name, "supervisor_name": req.supervisor_name,
         "worker_name": req.worker_name, "date": req.date},
        ntype=ntype,
        actor_tg_id=processor_tg_id,
        include_supervisor=False,
        subject=("edit_request", req.id),
    )

    db.commit()
    # Grant-use warning (covers the web app AND the Telegram inline tap — both
    # funnel through this core). Native admins/shift-managers are filtered out
    # inside; a diff only accompanies an APPLIED change.
    req_changes = req.changes or {}
    if action == "approved":
        if req_changes.get("_action") == "delete":
            alert_changes = [(f, v, None) for f, v in (req.original or {}).items()]
        else:
            alert_changes = [(f, (req.original or {}).get(f), v)
                             for f, v in req_changes.items() if not f.startswith("_")]
    else:
        alert_changes = None
    unit = unit_name(db, req.manager_id)
    alert_details = [("unit", unit),
                     ("supervisor", req.supervisor_name),
                     ("worker", req.worker_name),
                     ("date", str(req.date))]
    if req_changes.get("_action") == "delete":
        alert_details.insert(0, ("request", tv("v.request_delete")))
    alert_grant_use(db, caller, CAP_REQUESTS_APPROVE, f"request.{action}",
                    details=alert_details, changes=alert_changes)
    action_log.enrich(
        target_kind="request", target_id=req_id, target_name=req.worker_name,
        unit_id=req.manager_id, unit_name=unit, day=req.date,
        details=[("unit", unit), ("brigadir", req.supervisor_name),
                 ("worker", req.worker_name), ("date", str(req.date)),
                 ("mode", "delete" if req_changes.get("_action") == "delete" else "edit")],
        changes=(alert_changes or []) + [("status", "pending", action)],
    )
    # Edit every admin's Telegram approve/reject message with the outcome,
    # whoever decided (this runs for both the web app and the Telegram tap).
    try:
        from app.approvals import edit_admin_notices
        edit_admin_notices("edit_request", str(req_id), action, processor_name)
    except Exception:
        pass
    return {"ok": True, "status": action}


@router.post("/requests/{req_id}/withdraw")
def withdraw_request(req_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    """Supervisor withdraws their own pending deletion request before it is confirmed."""
    role  = caller.get("role")
    tg_id = int(caller["sub"])
    adm   = _staff_admin(db, caller)
    if role != "supervisor" and not adm:
        raise HTTPException(status_code=403, detail="Not authorised")

    req = db.query(EditRequest).filter_by(id=req_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "pending":
        raise HTTPException(status_code=409, detail="Can only withdraw pending requests")

    # A supervisor may withdraw anything filed for their own unit: the unit IS
    # their profile, so a co-holder's request is this same person's request.
    # Comparing accounts here 403'd two people who run one unit together.
    if role == "supervisor" and not adm and not (
        (caller.get("role_id") and req.manager_id == caller["role_id"])
        or req.supervisor_telegram_id == tg_id
    ):
        raise HTTPException(status_code=403, detail="Not your request")

    was_delete = (req.changes or {}).get("_action") == "delete"
    w_name, w_mid, w_date = req.worker_name, req.manager_id, req.date
    req.status = "rejected"
    db.commit()
    action_log.enrich(
        target_kind="request", target_id=req_id, target_name=w_name,
        unit_id=w_mid, day=w_date,
        details=[("worker", w_name), ("date", str(w_date)),
                 ("mode", "delete" if was_delete else "edit")],
        changes=[("status", "pending", "withdrawn")],
    )
    try:
        from app.approvals import edit_admin_notices
        edit_admin_notices("edit_request", str(req_id), "rejected", caller.get("full_name", ""))
    except Exception:
        pass
    return {"ok": True}


@router.post("/requests/{req_id}/approve")
def approve_request(req_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    return _process_request(req_id, "approved", caller, db)


@router.post("/requests/{req_id}/reject")
def reject_request(req_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    return _process_request(req_id, "rejected", caller, db)


@router.post("/requests/{req_id}/undo")
def undo_request(req_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    role   = caller.get("role")
    tg_id  = int(caller["sub"])
    undoer = caller.get("full_name", "")
    adm    = _staff_admin(db, caller)

    if role != "shift-manager" and not adm:
        raise HTTPException(status_code=403, detail="Not authorised")

    req = db.query(EditRequest).filter_by(id=req_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != "approved":
        raise HTTPException(status_code=409, detail="Can only undo approved requests")

    # Shift-manager: verify they're responsible for this unit (shift AND plant)
    if role == "shift-manager" and not adm:
        sm_slot = caller.get("role_id")
        if not sm_slot:
            raise HTTPException(status_code=403, detail="No shift assigned")
        if not shift_scope.covers(db, sm_slot, req.manager_id):
            raise HTTPException(status_code=403, detail="Not responsible for this unit")

    changes  = req.changes  or {}
    original = req.original or {}
    is_delete = changes.get("_action") == "delete"

    if is_delete:
        # Recreate the deleted attendance row from original data
        exists = db.query(Attendance).filter(
            Attendance.manager_id  == req.manager_id,
            Attendance.date        == req.date,
            Attendance.worker_name == req.worker_name,
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if not exists:
            try:
                hw = float(original["hours_worked"]) if original.get("hours_worked") is not None else None
            except (TypeError, ValueError):
                hw = None
            db.add(Attendance(
                manager_id   = req.manager_id,
                date         = req.date,
                worker_name  = req.worker_name,
                job_title    = original.get("job_title")  or "",
                schedule     = original.get("schedule")   or "",
                hours_worked = hw,
            ))
    else:
        # Restore original field values
        att = db.query(Attendance).filter(
            Attendance.manager_id  == req.manager_id,
            Attendance.date        == req.date,
            Attendance.worker_name == req.worker_name,
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if att:
            field_changes = {k: v for k, v in changes.items() if not k.startswith("_")}
            if "job_title"    in field_changes: att.job_title    = original.get("job_title",    "")
            if "schedule"     in field_changes: att.schedule     = original.get("schedule",     "")
            if "hours_worked" in field_changes:
                try:
                    att.hours_worked = float(original["hours_worked"]) if original.get("hours_worked") is not None else None
                except (TypeError, ValueError):
                    pass

    req.status = "undone"

    _notify_all_parties(
        db, req.manager_id,
        "request_undone",
        {"worker_name": req.worker_name, "date": req.date, "undoer": undoer},
        ntype="warning",
        actor_tg_id=tg_id,
        include_supervisor=True,
        subject=("edit_request", req.id),
    )

    u_name, u_mid, u_date = req.worker_name, req.manager_id, req.date
    db.commit()
    action_log.enrich(
        target_kind="request", target_id=req_id, target_name=u_name,
        unit_id=u_mid, day=u_date,
        details=[("worker", u_name), ("date", str(u_date)),
                 ("mode", "delete" if is_delete else "edit")],
        changes=[("status", "approved", "undone")]
                + [(f, changes.get(f), original.get(f))
                   for f in changes if not f.startswith("_")],
    )
    return {"ok": True}


# ── Export attendance to Excel → send to Telegram ─────────────────────────────

class ExportRow(BaseModel):
    worker_name:       Optional[str]   = None
    job_title:         Optional[str]   = None
    cell:              Optional[str]   = None
    schedule:          Optional[str]   = None
    clock_in_out:      Optional[str]   = None
    hours_worked:      Optional[float] = None
    early_arrival_min: Optional[float] = None
    effective_hours:   Optional[float] = None


class ExportBody(BaseModel):
    manager_id:  int
    attend_date: str
    rows:        List[ExportRow]


@router.post("/attendance/export")
def export_attendance(request: Request, body: ExportBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment

    tg_id = int(caller["sub"])

    # Resolve manager name
    mgr = db.query(Manager).filter_by(id=body.manager_id).first()
    manager_name = mgr.name if mgr else f"Manager {body.manager_id}"

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Attendance"

    # Yacheyka mirrors the page: the column exists only when the day's rows
    # actually carry a cell code (legacy per-supervisor days have none).
    has_cell = any((r.cell or "").strip() for r in body.rows)
    headers = ["Date", "Manager", "Worker", "Lavozim"] \
        + (["Yacheyka"] if has_cell else []) \
        + ["Jadval", "Clock In/Out", "Soat", "Early Arrival (min)", "Eff. Hours"]
    ws.append(headers)

    # Style header row
    hdr_fill = PatternFill(fill_type="solid", fgColor="1C4ED8")
    for col_i in range(1, len(headers) + 1):
        cell = ws.cell(1, col_i)
        cell.font      = Font(bold=True, color="FFFFFF", size=10)
        cell.fill      = hdr_fill
        cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 22

    # Data rows with alternating shading
    even_fill = PatternFill(fill_type="solid", fgColor="F1F5F9")
    for row_i, r in enumerate(body.rows, 2):
        row = [
            body.attend_date,
            manager_name,
            r.worker_name        or "",
            r.job_title          or "",
        ]
        if has_cell:
            row.append(r.cell or "")
        row += [
            r.schedule           or "",
            r.clock_in_out       or "",
            r.hours_worked,
            r.early_arrival_min,
            r.effective_hours,
        ]
        ws.append(row)
        if row_i % 2 == 0:
            for col_i in range(1, len(headers) + 1):
                ws.cell(row_i, col_i).fill = even_fill

    # Column widths: Date, Manager, Worker, Lavozim, [Yacheyka], Jadval, Clock, Soat, Early, Eff
    widths = [13, 30, 42, 26] + ([12] if has_cell else []) + [18, 18, 8, 18, 12]
    for col_i, width in enumerate(widths, 1):
        ws.column_dimensions[ws.cell(1, col_i).column_letter].width = width

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)

    filename = f"attendance_{body.attend_date}.xlsx"
    caption  = f"📊 Attendance — {body.attend_date}  •  {manager_name}  •  {len(body.rows)} workers"

    try:
        resp = deliver_xlsx(request, caller, filename, buf.read(), caption, chat_id=tg_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Telegram send failed: {e}")
    action_log.enrich(
        target_kind="day", target_id=f"{body.manager_id}:{body.attend_date}",
        unit_id=body.manager_id, unit_name=manager_name, day=body.attend_date,
        details=[("unit", manager_name), ("date", body.attend_date),
                 ("rows", len(body.rows)), ("file", filename)],
    )
    return resp


# ── Batch-level request endpoints ─────────────────────────────────────────────

class BatchApproveBody(BaseModel):
    ids: Optional[List[int]] = None  # subset of req_ids to approve; None/empty = all pending


def _batch_id_filter(batch_id: str):
    """Resolve a batch token to an EditRequest filter.

    Requests created via the bulk delete modal share a UUID `batch_id`.
    Single per-row requests have `batch_id = NULL` and are addressed by the
    frontend as 'solo-{request_id}'. Without this, canceling/approving a
    null-batch request hit `batch_id == 'null'` and silently matched nothing.
    """
    if batch_id.startswith("solo-"):
        try:
            return EditRequest.id == int(batch_id[len("solo-"):])
        except ValueError:
            return EditRequest.id == -1  # matches nothing → clean 404
    return EditRequest.batch_id == batch_id


def _process_batch(batch_token: str, action: str, caller: dict, db: Session, ids=None) -> int:
    """Approve/reject every pending request in a batch (or the ``ids`` subset).
    Shared by the HTTP endpoints and the Telegram callback; on approval of a
    delete-batch the attendance rows are removed. Returns the count processed
    and edits each admin's Telegram message with the outcome.

    Bulk batches are always deletions (created by bulk_delete_attendance), so
    an approval deletes the attendance row exactly like the old endpoint did."""
    # Who may decide: `_process_request`'s rule — admin, shift-manager or a
    # ``staff.requests.approve`` grantee, the grantee within its scope below.
    granted = has_cap(db, caller, CAP_REQUESTS_APPROVE)
    if caller.get("role") not in ("admin", "shift-manager") and not granted:
        raise HTTPException(status_code=403, detail="Not authorised")

    q = db.query(EditRequest).filter(
        _batch_id_filter(batch_token),
        EditRequest.status == "pending",
    )
    if ids:
        q = q.filter(EditRequest.id.in_(ids))
    reqs = q.all()
    if not reqs:
        raise HTTPException(status_code=404, detail="No pending requests found in batch")
    if (granted and caller.get("role") not in ("admin", "shift-manager")
            and not scope_is_all(db, caller, CAP_REQUESTS_APPROVE)):
        units = _caller_unit_ids(caller, db)
        if units is not None and any(r.manager_id not in units for r in reqs):
            raise HTTPException(status_code=403, detail="Not authorised")

    processor_name  = caller.get("full_name", "")
    processor_tg_id = int(caller["sub"])
    now = datetime.now(timezone.utc)

    for req in reqs:
        req.status                   = action
        req.processed_by_telegram_id = processor_tg_id
        req.processed_by_name        = processor_name
        req.processed_at             = now
        if action == "approved":
            att_row = db.query(Attendance).filter(
                Attendance.manager_id  == req.manager_id,
                Attendance.date        == req.date,
                Attendance.worker_name == req.worker_name,
                Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
            ).first()
            if att_row:
                _drop_split_secondary(db, att_row)
                db.delete(att_row)

    # Snapshot before the commit expires the instances — the register must not
    # cost one re-SELECT per request in the batch.
    b_mids  = {r.manager_id for r in reqs}
    b_days  = {r.date for r in reqs}
    b_names = [r.worker_name for r in reqs]

    db.commit()
    action_log.enrich(
        target_kind="batch", target_id=batch_token,
        unit_id=next(iter(b_mids)) if len(b_mids) == 1 else None,
        day=next(iter(b_days)) if len(b_days) == 1 else None,
        details=[("count", len(reqs)),
                 ("workers", ", ".join(b_names[:10])
                  + (f" +{len(b_names) - 10}" if len(b_names) > 10 else ""))],
        changes=[("status", "pending", action)],
    )
    # The grant-use warning `_process_request` sends (native roles filtered inside).
    alert_grant_use(db, caller, CAP_REQUESTS_APPROVE, f"request.{action}",
                    details=[("count", len(reqs))])
    try:
        from app.approvals import edit_admin_notices
        edit_admin_notices("edit_batch", str(batch_token), action, processor_name)
        # A solo token addresses a single request that may instead have been
        # tracked as an "edit_request" notice (create_request path) — edit that
        # key too so the admin buttons clear whichever way the notice was filed.
        if str(batch_token).startswith("solo-"):
            edit_admin_notices("edit_request", str(batch_token)[len("solo-"):], action, processor_name)
    except Exception:
        pass
    return len(reqs)


@router.post("/requests/batch/{batch_id}/approve")
def approve_batch(
    batch_id: str,
    body: BatchApproveBody,
    caller=Depends(_require_staff),
    db: Session = Depends(get_db),
):
    """Admin/shift-manager approves selected (or all) pending requests in a batch."""
    n = _process_batch(batch_id, "approved", caller, db, ids=body.ids)
    return {"ok": True, "approved": n}


@router.post("/requests/batch/{batch_id}/reject")
def reject_batch(
    batch_id: str,
    caller=Depends(_require_staff),
    db: Session = Depends(get_db),
):
    """Admin/shift-manager rejects all pending requests in a batch."""
    n = _process_batch(batch_id, "rejected", caller, db)
    return {"ok": True, "rejected": n}


@router.post("/requests/batch/{batch_id}/withdraw")
def withdraw_batch(
    batch_id: str,
    caller=Depends(_require_staff),
    db: Session = Depends(get_db),
):
    """Supervisor withdraws all their own pending requests in a batch."""
    role    = caller.get("role")
    role_id = caller.get("role_id")
    tg_id   = int(caller["sub"])
    adm     = _staff_admin(db, caller)
    if role != "supervisor" and not adm:
        raise HTTPException(status_code=403, detail="Not authorised")

    q = db.query(EditRequest).filter(
        _batch_id_filter(batch_id),
        EditRequest.status   == "pending",
    )
    if role == "supervisor" and not adm:
        # Scope to the unit (= the profile), not the login, so a batch filed by
        # the other holder of this brigadir profile can still be withdrawn.
        q = q.filter(EditRequest.manager_id == role_id) if role_id else \
            q.filter(EditRequest.supervisor_telegram_id == tg_id)

    reqs = q.all()
    if not reqs:
        raise HTTPException(status_code=404, detail="No pending requests found in batch")

    w_mids  = {r.manager_id for r in reqs}
    w_days  = {r.date for r in reqs}
    w_names = [r.worker_name for r in reqs]
    for req in reqs:
        req.status = "rejected"

    db.commit()
    action_log.enrich(
        target_kind="batch", target_id=batch_id,
        unit_id=next(iter(w_mids)) if len(w_mids) == 1 else None,
        day=next(iter(w_days)) if len(w_days) == 1 else None,
        details=[("count", len(reqs)),
                 ("workers", ", ".join(w_names[:10])
                  + (f" +{len(w_names) - 10}" if len(w_names) > 10 else ""))],
        changes=[("status", "pending", "withdrawn")],
    )
    try:
        from app.approvals import edit_admin_notices
        name = caller.get("full_name", "")
        edit_admin_notices("edit_batch", str(batch_id), "rejected", name)
        if str(batch_id).startswith("solo-"):
            edit_admin_notices("edit_request", str(batch_id)[len("solo-"):], "rejected", name)
    except Exception:
        pass
    return {"ok": True, "withdrawn": len(reqs)}


# ════════════════════════════════════════════════════════════════════════════════
# HR Documents — document-driven change workflow (Role Change, …)
# ════════════════════════════════════════════════════════════════════════════════

DOC_TYPE_LABELS = {
    "role_change":     "Role Change",
    "people_exchange": "People Exchange",
    "graphic_change":  "Graphic Change",
}

# Per-language doc-type labels, used when the label is baked into a notification
# string sent to a specific recipient (the serialized API field above stays the
# English key — the frontend localizes it via its own t() keys).
DOC_TYPE_LABELS_I18N = {
    "role_change":     {"uz": "Lavozimni o'zgartirish", "uz_cyrl": "Лавозимни ўзгартириш", "ru": "Смена должности",   "en": "Role Change"},
    "people_exchange": {"uz": "Xodimlarni almashtirish", "uz_cyrl": "Ходимларни алмаштириш", "ru": "Обмен сотрудниками", "en": "People Exchange"},
    "graphic_change":  {"uz": "Jadvalni o'zgartirish",   "uz_cyrl": "Жадвални ўзгартириш",   "ru": "Смена графика",      "en": "Graphic Change"},
}


def _doc_label(doc_type: str, lang: str) -> str:
    """Localized doc-type label for notification text (falls back en → key)."""
    by_lang = DOC_TYPE_LABELS_I18N.get(doc_type)
    if not by_lang:
        return doc_type
    return by_lang.get(lang) or by_lang.get("en") or doc_type


def _caller_unit_ids(caller, db: Session) -> list[int] | None:
    """Unit ids the caller's OWN row scoping covers; None = no restriction.

    Delegates to the shared definition in app/capabilities so an "own"-scoped
    grant reaches exactly the rows the person already sees — and exactly the
    rows they get notified about. Mirrors ``_scope_documents`` /
    ``_scope_deletion_requests``, with one deliberate difference: a supervisor
    with no unit gets the empty list rather than a fallback to "rows I created",
    because a grant must never be broader than the scoping it claims to reuse."""
    return profile_unit_ids(db, identity.viewer_profile_key(db, caller))


def _scope_deletion_requests(caller, db: Session):
    """Return deletion EditRequests visible to the caller — the FULL history:
    pending, approved, rejected (incl. withdrawn) and undone, so processed
    requests stay visible on the Requests tab instead of disappearing."""
    role    = caller.get("role")
    role_id = caller.get("role_id")
    tg_id   = int(caller["sub"])

    q = db.query(EditRequest).filter(
        EditRequest.changes["_action"].astext == "delete",
        EditRequest.status.in_(["pending", "approved", "rejected", "undone"]),
    )
    # An "all"-scoped grant means admin reach: the queue this person was given
    # is the whole factory's, so lift the role filters entirely.
    if scope_is_all(db, caller, CAP_REQUESTS_APPROVE) or _staff_admin(db, caller):
        return q.order_by(EditRequest.date.desc()).all()
    if role == "supervisor":
        if role_id:
            q = q.filter(EditRequest.manager_id == role_id)
        else:
            q = q.filter(EditRequest.supervisor_telegram_id == tg_id)
    elif role == "shift-manager":
        if not role_id:
            return []
        # from the profile, not an id guess — and their plant with it
        q = q.filter(EditRequest.manager_id.in_(shift_scope.unit_ids(db, role_id)))
    # admin → all
    return q.order_by(EditRequest.date.desc()).all()


_REAL_DOC_TYPES = ("people_exchange", "role_change")


def _real_docs(db: Session):
    """THE starting query for every /staff document read — real documents only.

    /staff is the LIVE register: approving a row here runs ``_apply_doc_effects``
    and writes attendance. The clause used to exclude the cell-level rehearsal
    page's sandbox doc types; that page and its types are gone (2026-08-30), so
    every document is real now. The WHITELIST stays, because it answers a second
    question the sandbox never owned: this register serves every type, so an
    unanticipated one would appear in the list, in the sidebar pending badge and
    on the approve door with no reader having decided what it means there.

    Every ``_scope_documents(...)`` call site starts here so the rule has ONE
    spelling and no door can be forgotten. ``services/day_state`` hand-copies
    the same tuple on purpose — see the comment there.

    TRAP: a whitelist DEFAULTS TO HIDING. That is the safe default for the
    day-state queries but the wrong one for a register, so a fifth real
    doc_type (``graphic_change`` is a placeholder today, with no writer) must be
    added here or it will silently not show on this page.
    """
    return db.query(HrDocument).filter(HrDocument.doc_type.in_(_REAL_DOC_TYPES))


def _scope_documents(q, caller, db: Session):
    """Restrict a HrDocument query to what the caller is allowed to see."""
    role    = caller.get("role")
    role_id = caller.get("role_id")
    tg_id   = int(caller["sub"])

    plant = factory_scope.viewer_unit_ids(db, caller)
    if plant is not None:       # a top-manager pinned to one plant (2026-11-26)
        return q.filter(HrDocument.manager_id.in_(plant or [factory_scope.NO_UNIT]))
    # An "all"-scoped grant means admin reach — the transfer queue this person
    # handles is every unit's, not just their own.
    if scope_is_all(db, caller, CAP_DOCUMENTS_APPROVE) or _staff_admin(db, caller):
        return q
    if role == "supervisor":
        if not role_id:
            return q.filter(HrDocument.created_by_telegram_id == tg_id)
        # Own unit's documents + people-exchange documents addressed TO this
        # supervisor's unit, so the receiving supervisor can see and approve
        # incoming worker moves.
        from app.services import exchange_approver
        receiving = [role_id] + exchange_approver.handed_in(db, role_id)
        incoming = and_(
            HrDocument.doc_type == "people_exchange",
            HrDocument.payload["target_manager_id"].astext.in_([str(u) for u in receiving]),
        )
        return q.filter(or_(HrDocument.manager_id == role_id, incoming))
    if role == "shift-manager":
        if not role_id:
            return q.filter(HrDocument.id < 0)   # always-empty
        # from the profile, not an id guess — and their plant with it
        return q.filter(HrDocument.manager_id.in_(shift_scope.unit_ids(db, role_id)))
    # admin → everything
    return q


def _can_approve(caller) -> bool:
    return caller.get("role") in ("admin", "shift-manager")


def _granted_over_doc(doc: HrDocument, caller: dict, db: Session) -> bool:
    """True if a ``staff.documents.approve`` grant covers THIS document.

    "all" covers everything; "own" covers only documents inside the profile's
    normal unit scoping — including a transfer addressed TO their unit, which
    is the incoming leg a receiving supervisor already sees."""
    scope = cap_scope(db, caller, CAP_DOCUMENTS_APPROVE)
    if scope is None:
        return False
    if scope == "all":
        return True
    units = _caller_unit_ids(caller, db)
    if units is None:
        return True
    if doc.manager_id in units:
        return True
    payload = doc.payload or {}
    from app.services import exchange_approver
    return (doc.doc_type == "people_exchange"
            and payload.get("target_type") == "supervisor"
            and exchange_approver.approver_unit(db, payload.get("target_manager_id")) in units)


def _native_can_approve_doc(doc: HrDocument, caller: dict, db: Session) -> bool:
    """Approval authority the caller's ROLE carries on its own — no grants.

    role_change     → admin or shift-manager (the existing rule).
    people_exchange → • to a supervisor: admin OR the RECEIVING supervisor.
                      • to a task:        admin OR a shift-manager of the
                        sending unit's shift.
    """
    role = caller.get("role")
    if role == "admin":
        return True
    if doc.doc_type != "people_exchange":
        return _can_approve(caller)
    payload = doc.payload or {}
    if payload.get("target_type") == "supervisor":
        from app.services import exchange_approver
        return (role == "supervisor" and caller.get("role_id") is not None
                and caller.get("role_id") == exchange_approver.approver_unit(
                    db, payload.get("target_manager_id")))
    # task target → a shift-manager answerable for the SENDING unit
    if role == "shift-manager":
        return shift_scope.covers(db, caller.get("role_id"), doc.manager_id)
    return False


def _can_approve_doc(doc: HrDocument, caller: dict, db: Session) -> bool:
    """Approval authority, per document type. One approval is always enough.

    The role's own authority (_native_can_approve_doc), plus, additively,
    anyone granted ``staff.documents.approve``: at "all" scope over every
    document, at "own" scope only over documents inside their normal reach.
    The grant never removes an authority — it is the mechanism for "this
    person handles transfers", without making them an admin.
    """
    return (_native_can_approve_doc(doc, caller, db)
            or _granted_over_doc(doc, caller, db))


def _doc_via_grant(doc: HrDocument, caller: dict, db: Session) -> bool:
    """True when the caller's authority over THIS document exists only through
    the ``staff.documents.approve`` grant — the trigger for the admin warning
    DM (capability_alerts). Evaluate BEFORE mutating: the answer is what
    authorized the action, not what would authorize it afterwards."""
    return (not _native_can_approve_doc(doc, caller, db)
            and _granted_over_doc(doc, caller, db))


def _doc_alert_details(db: Session, doc: HrDocument) -> list:
    # An unknown type falls back to its raw column value rather than a missing
    # translation: the warning DM must still name what it is about.
    kind = (tv("doc." + doc.doc_type)
            if doc.doc_type in _REAL_DOC_TYPES else doc.doc_type)
    details = [("document", kind),
               ("unit", unit_name(db, doc.manager_id)),
               ("date", str(doc.date))]
    emps = [e.get("worker_name") or "?" for e in (doc.payload or {}).get("employees") or []]
    if emps:
        names = ", ".join(emps[:10]) + (f" +{len(emps) - 10}" if len(emps) > 10 else "")
        details.append(("workers", f"{len(emps)}: {names}"))
    return details


def _doc_log_fields(doc: HrDocument, changes: list | None = None) -> dict:
    """Action-log identification of an HR document — `action_log.enrich(**…)`.

    Costs no query: ``supervisor_name`` is the unit's name snapshotted when the
    document was filed and the employees ride in the payload. Call it BEFORE a
    delete — a removed row's attributes cannot be read back after the commit.
    A → supervisor exchange also states the move itself (old_unit → new_unit),
    which is the one fact the status transition alone never carries.
    """
    payload = doc.payload or {}
    emps = [(e.get("worker_name") or "").strip()
            for e in payload.get("employees") or []]
    emps = [e for e in emps if e]
    unit = doc.supervisor_name
    details = [("doc_type", doc.doc_type), ("unit", unit or "—"),
               ("date", str(doc.date))]
    if payload.get("target_type"):
        details.append(("target", _exchange_target_label(payload)))
    if payload.get("new_role"):
        details.append(("role", payload["new_role"]))
    if emps:
        details.append(("workers", f"{len(emps)}: " + ", ".join(emps[:10])
                                   + (f" +{len(emps) - 10}" if len(emps) > 10 else "")))
    chg = list(changes or [])
    if payload.get("target_type") == "supervisor":
        # old_unit → new_unit, as ONE old→new row: `changes` is already that table.
        chg.append(("unit", unit, payload.get("target_manager_name")))
    return {
        "target_kind": "document", "target_id": doc.id,
        "target_name": emps[0] if len(emps) == 1 else None,
        "unit_id": doc.manager_id, "unit_name": unit,
        "day": doc.date, "details": details, "changes": chg,
    }


def _record_history(db: Session, doc: HrDocument, action: str, caller: dict, detail: dict | None = None):
    db.add(HrDocumentHistory(
        document_id=doc.id,
        action=action,
        actor_telegram_id=int(caller["sub"]) if caller.get("sub") else None,
        actor_name=caller.get("full_name", ""),
        detail=detail,
    ))


def _apply_role_change(db: Session, doc: HrDocument):
    """Set job_title → new_role for every employee in the document's date/unit."""
    payload   = doc.payload or {}
    new_role  = payload.get("new_role")
    for emp in payload.get("employees", []):
        att = db.query(Attendance).filter(
            Attendance.manager_id  == doc.manager_id,
            Attendance.date        == doc.date,
            Attendance.worker_name == emp.get("worker_name"),
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if att:
            att.job_title = new_role
            # Both halves of a split are the same person doing the same job —
            # retitling one would leave the other counted under the old role by
            # `is_direct_role`, i.e. in or out of the load at random.
            sec = _split_secondary(db, att)
            if sec is not None:
                sec.job_title = new_role


def _revert_role_change(db: Session, doc: HrDocument):
    """Restore each employee's job_title back to its stored old_role."""
    for emp in (doc.payload or {}).get("employees", []):
        att = db.query(Attendance).filter(
            Attendance.manager_id  == doc.manager_id,
            Attendance.date        == doc.date,
            Attendance.worker_name == emp.get("worker_name"),
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if att:
            att.job_title = emp.get("old_role") or ""
            sec = _split_secondary(db, att)
            if sec is not None:
                sec.job_title = emp.get("old_role") or ""


# ── People exchange (worker move) ────────────────────────────────────────────────

# ── Transfer-time split helpers (admin-only people-exchange feature) ─────────────
# When an admin sets a transfer time T on an exchange, each worker's day is split
# so the TOTAL worked hours are conserved:
#   part1 = (T - clock_in)/60        → before-T worked time, INCLUDES early arrival
#   part2 = total_worked - part1     → after-T remainder (the day's lunch/break
#                                       deduction therefore stays inside part2)
# The worker's NAME goes to whichever side is larger (tie → original unit); the
# smaller side keeps only a nameless "hours-only" row (folded into extra_hours).
# Early arrival belongs to the worker's REAL (named) row only:
#   → if the name STAYS (before-T side wins), the original unit keeps the early on
#     the worker's row (effective_hours nets it out, early_arrival_min preserved).
#   → if the name MOVES (after-T side wins), the before-T remainder becomes the
#     nameless leftover and is credited EFFECTIVE hours (part1_eff) — early is
#     dropped, since no real row claims it. The receiving side's early is always 0.
#   → supervisor: the receiving side is the target unit, so part2 lands there.
#   → task:       there is no receiving unit, so part2 is simply DROPPED (the worker
#                 isn't credited for on-task time); only the before-T portion
#                 survives on the sending unit. If the name stays it's her own row
#                 (clock C-T, early kept); if the name leaves she is removed from the
#                 roster and the before-T effective hours become a nameless leftover.
#                 (A → task move with NO transfer time still marks the worker X/0.)
#
# Minimum bar: a MOVED (split) worker must have cleared MIN_MOVED_ZAGRUZKA_HOURS on
# her larger/named side to count as a real worker for any unit. If she reached it on
# neither side (e.g. sent home ~1h into the shift, an hour before-T and nothing/half
# an hour after), she is credited to NO ONE: her name leaves the roster and each side
# becomes a nameless hours-only leftover — the same blanking the "worked more away"
# case already uses, just also triggered when both sides fall short.
MIN_MOVED_ZAGRUZKA_HOURS = 2.0

def _parse_hhmm(s) -> Optional[int]:
    """'08:00' / '8-00' / '08.00' / '17:04 (8.43)' → minutes from midnight, else None.

    Tolerates the verifix clock format which carries a trailing ' (8.43)' worked-
    hours suffix and spaces around the dash (e.g. '07:49 - 17:04 (8.43)')."""
    if not s:
        return None
    txt = str(s).split("(")[0].strip().replace(".", ":").replace("-", ":")
    parts = txt.split(":")
    try:
        h = int(parts[0])
        m = int(parts[1]) if len(parts) > 1 and parts[1] != "" else 0
        return h * 60 + m
    except (ValueError, IndexError):
        return None


def _fmt_hhmm(mins) -> str:
    # Wrap to a wall-clock time so an overnight-normalised minute (e.g. 1478 for a
    # 00:38 clock-out carried past midnight) formats as "00:38", not "24:38".
    mins = int(round(mins)) % 1440
    return f"{mins // 60:02d}:{mins % 60:02d}"


def _schedule_start_min(schedule) -> Optional[int]:
    if not schedule:
        return None
    return _parse_hhmm(str(schedule).split("до")[0])


def _clock_bounds_min(clock_in_out):
    """'08:00-19:47' → (clock_in_min, clock_out_min); (None, None) if unparseable."""
    if not clock_in_out or "-" not in str(clock_in_out):
        return None, None
    left, _, right = str(clock_in_out).strip().partition("-")
    return _parse_hhmm(left), _parse_hhmm(right)


def _night_window(db: Session, manager_id: int) -> Optional[tuple]:
    """(start, end) minutes of the unit's shift when it crosses midnight — what
    seats a bare «HH:MM» on the shift-day (the live `_at` rule) — else None."""
    from app.services import cell_hours
    m = db.query(Manager).filter(Manager.id == manager_id).first()
    win = cell_hours.defaults(db).get(getattr(m, "shift", None) or 0)
    if not win:
        return None
    s, e = cell_hours._to_min(win[0]), cell_hours._to_min(win[1])
    return (s, e) if s is not None and e is not None and e <= s else None


def _check_return_from_arrival(payload: dict, night: Optional[tuple] = None) -> None:
    """A return WITHOUT a transfer time runs each worker's away stint from their
    own clock-in — so a worker who clocked in at or after the return time has
    none, and the document is refused naming them (the operator, 2026-10-09)
    rather than clamped into a whole-day move. A worker with no clock (did not
    come, or not yet) is left in: their day splits nowhere. On a night shift
    (`night` = its window) the return and the clock-in are seated on the
    shift-day as the live flow seats them: a time before the shift's start is
    the next morning — so «20:15» for a 20:30 arrival is refused, while «02:00»
    is the small hours after it, whatever the snapshot's own end says (a
    worker split across two cells snapshots only the first half)."""
    if payload.get("transfer_time") or not payload.get("return_time"):
        return
    R = _parse_hhmm(payload["return_time"])
    if R is None:
        return
    for emp in payload.get("employees") or []:
        snap = emp.get("snapshot") or {}
        C, O = _clock_bounds_min(snap.get("clock_in_out"))
        if C is None:
            continue
        r = R
        if night is not None:
            s, e = night
            if r < s:
                r += 1440                             # the next morning
            if C <= e:
                C += 1440                             # clocked in after midnight
        elif O is not None and O <= C and r < C:
            r += 1440                                 # an overnight return, the next morning
        if r <= C:
            raise HTTPException(status_code=400, detail=(
                f"{emp.get('worker_name')}: {_fmt_hhmm(C % 1440)} da kelgan — "
                f"«{payload['return_time']}» da qaytish uchun kech"))


def _normalize_transfer_time(caller: dict, ttype: Optional[str], raw) -> Optional[str]:
    """Honour a transfer time for admins and supervisors, moving to a supervisor
    OR a task. Returns a canonical 'HH:MM' string or None."""
    if not raw or ttype not in ("supervisor", "task"):
        return None
    mins = _parse_hhmm(raw)
    return _fmt_hhmm(mins) if mins is not None else None


def _normalize_return_time(ttype: Optional[str], transfer_time: Optional[str], raw) -> Optional[str]:
    """A return time R is the END of the away stint (→ supervisor or task). With
    a transfer time T the stint is [T, R]; WITHOUT one (2026-10-09, the
    operator) it runs from the worker's OWN clock-in — several workers who
    came at different times are each at the receiver from the moment they
    started. Returns a canonical 'HH:MM' string or None."""
    if not raw or ttype not in ("supervisor", "task"):
        return None
    mins = _parse_hhmm(raw)
    return _fmt_hhmm(mins) if mins is not None else None


def _compute_split(snapshot: dict, transfer_time: Optional[str], return_time: Optional[str] = None) -> Optional[dict]:
    """Resolve how a single worker's day splits around the transfer time T, and —
    when a return time R is given — the moment they come back (the carve-out).

    FROM ARRIVAL (a return time and NO transfer time, 2026-10-09): T is the
    worker's own clock-in, so the away stint is [C, R] and the home side is
    [R, O] alone. The receiver is then the FIRST unit of the day, and the early
    arrival is credited there (`early_side` = "away", `part2_eff` strips it);
    every other shape keeps early on the home side as before.

    TWO-WAY (no return) — the worker leaves at T and never returns:
      part1 = (T - clock_in)/60     → before-T worked time, INCLUDES early arrival
      part2 = total_worked - part1  → after-T remainder

    CARVE-OUT (return time R, C ≤ T ≤ R ≤ O) — the worker is away only for [T, R]
    and ends the day back home, so the two home slices [C,T]+[R,O] are one side:
      away = (R - T)/60             → the away stint, at clock duration
      part1 = total_worked - away   → HOME side (both slices), keeps early + break
      part2 = away                  → AWAY side
    The home named row therefore keeps its full C–O clock (two slices can't be one
    HH:MM range) while the away row, if the name moves, shows T–R.

    Either way the NAME goes to the bigger of part1/part2 (tie → original unit), and
    early arrival is only ever credited to the original unit (receiving side = 0).
    Returns None when the worker can't be split (missing/invalid times or hours) so
    the caller can fall back to a plain full move. Hours are in decimal hours.
    """
    C, O  = _clock_bounds_min(snapshot.get("clock_in_out"))
    from_arrival = (not transfer_time) and bool(return_time)
    T     = C if from_arrival else _parse_hhmm(transfer_time)
    total = snapshot.get("hours_worked")
    early = float(snapshot.get("early_arrival_min") or 0)
    if T is None or C is None or O is None or total is None:
        return None
    # Overnight shift: a clock-out at/under the clock-in crossed midnight, so carry
    # it (and a post-midnight transfer time) into the next day to keep C ≤ T ≤ O.
    if O <= C:
        O += 1440
    if T < C:
        T += 1440
    if O <= C:                                         # still degenerate → can't split
        return None
    total = float(total)
    T     = max(C, min(T, O))                          # clamp into the worked window

    R = _parse_hhmm(return_time) if return_time else None
    if R is not None:
        # ── Carve-out: the away stint is [T, R]; everything else stays home. ──
        if R < C:                                      # return crossed midnight too
            R += 1440
        R = max(T, min(R, O))                          # clamp into [T, O]
        away  = max(0.0, min((R - T) / 60.0, total))   # away stint at clock duration
        part1 = max(0.0, total - away)                 # home side (both slices), incl. break+early
        part2 = away                                   # away side
        if from_arrival:
            # The receiver opened the day: early arrival is its, and the home
            # side is the one slice [R, O].
            p1e, p2e, side = part1, max(0.0, part2 - early / 60.0), "away"
            home_clock = f"{_fmt_hhmm(R)}-{_fmt_hhmm(O)}"
        else:
            p1e, p2e, side = max(0.0, part1 - early / 60.0), part2, "home"
            home_clock = f"{_fmt_hhmm(C)}-{_fmt_hhmm(O)}"  # name stays → full C–O span
        return {
            "T":          _fmt_hhmm(T),
            "C":          _fmt_hhmm(C),
            "O":          _fmt_hhmm(O),
            "R":          _fmt_hhmm(R),
            "from_arrival": from_arrival,
            "early_side": side,
            "stay":       part1 >= part2,              # tie → stays on the original unit
            "part1":      round(part1, 4),             # home-side hours (incl. early)
            "part2":      round(part2, 4),             # away-side hours
            "part1_eff":  round(p1e, 4),
            "part2_eff":  round(p2e, 4),
            "home_clock": home_clock,
            "away_clock": f"{_fmt_hhmm(T)}-{_fmt_hhmm(R)}",  # name moves → just the [T,R] stint
            "early_min":  early,
        }

    part1 = max(0.0, min((T - C) / 60.0, total))       # before-T (incl. early), capped at total
    part2 = max(0.0, total - part1)                    # after-T remainder; total conserved
    return {
        "T":         _fmt_hhmm(T),
        "C":         _fmt_hhmm(C),
        "O":         _fmt_hhmm(O),
        "stay":      part1 >= part2,                   # tie → stays on the original unit
        "part1":     round(part1, 4),                  # original-side hours (incl. early)
        "part2":     round(part2, 4),                  # receiving-side hours (early already on orig)
        "part1_eff": round(max(0.0, part1 - early / 60.0), 4),  # original effective (early removed)
        "part2_eff": round(part2, 4),                  # nothing early on the away side here
        "early_side": "home",
        "from_arrival": False,
        "early_min": early,
    }


def _apply_split_exchange(db: Session, doc: HrDocument):
    """Apply an exchange that carries a transfer time, splitting each worker's day
    at T. For a → supervisor move the task/receiving side is handed to the other
    unit; for a → task move that side is simply dropped. Records what it did back
    into the payload so a later cancel/delete can revert precisely."""
    payload = doc.payload or {}
    is_task = payload.get("target_type") == "task"
    target  = payload.get("target_manager_id")
    ttime   = payload.get("transfer_time")
    rtime   = payload.get("return_time")
    for emp in payload.get("employees", []):
        att = db.query(Attendance).filter(
            Attendance.manager_id  == doc.manager_id,
            Attendance.date        == doc.date,
            Attendance.worker_name == emp.get("worker_name"),
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if not att:
            continue
        # Same rule as the plain apply: a cell split inside the sending unit is
        # folded back before a transfer-time split divides the day between two
        # UNITS. Two splits on one row cannot both be true.
        #
        # And the fold-back CHANGES the row the snapshot describes — h1 becomes
        # h1+h2 and the cut clock "C-T" becomes the whole "C-O". The snapshot
        # was taken when the document was FILED, so it must be re-taken here or
        # `_compute_split` divides half a day: it clamps T into the snapshot's
        # window instead of refusing, so part1+part2 sums to h1 and the writes
        # below silently destroy h2 with no leftover row to show for it.
        if _merge_split_halves(db, att):
            emp["snapshot"] = _snapshot_row(att)
            emp["old_verifix_code"] = att.verifix_code
        plan = _compute_split(emp.get("snapshot") or {}, ttime, rtime)
        if not plan or (not is_task and not target):
            # Can't split → fall back to a plain full move.
            if is_task:
                att.clock_in_out      = "X"
                att.hours_worked      = 0
                att.effective_hours   = None
                att.early_arrival_min = None
            else:
                att.manager_id = target
                # The worker arrives at the SUPERVISOR, not at one of their
                # cells — the sender is not asked to guess inside somebody
                # else's unit. The receiving supervisor places them on the
                # /staff «Yacheykalar» tab, and their day will not close until
                # they have (`_unplaced_workers`).
                att.verifix_code = None
            emp["applied"] = {"side": "move", "leftover_id": None, "plain": True}
            continue

        leftover_id = None
        # Neither side cleared the minimum worked-hours bar → the worker counts as
        # nobody's worker. Her name leaves the roster and each side becomes a nameless
        # hours-only leftover: her own row is repurposed into the before-T effective
        # leftover on the sending unit (mirrors the → task blanking below, so revert
        # restores it in place by id), and a → supervisor move also drops the after-T
        # hours as a nameless leftover on the receiving unit (→ task drops them).
        if max(plan["part1"], plan["part2"]) < MIN_MOVED_ZAGRUZKA_HOURS:
            recv_leftover_id = None
            if not is_task and target and plan["part2"] > 0:
                # Cell-less like every arrival, and NAMELESS besides — so no
                # placement can ever reach it. `_unplaced_workers` deliberately
                # counts named rows only: the day-close gate must not demand a
                # cell for a row the placement tab cannot show.
                row = Attendance(manager_id=target, date=doc.date, worker_name=None,
                                 hours_worked=plan.get("part2_eff", plan["part2"]),
                                 verifix_code=None)
                db.add(row); db.flush()
                recv_leftover_id = row.id
            att.worker_name       = None
            att.job_title         = None
            att.schedule          = None
            att.clock_in_out      = None
            att.hours_worked      = plan["part1_eff"]
            att.effective_hours   = None
            att.early_arrival_min = None
            emp["applied"] = {"side": "below_min", "leftover_id": att.id,
                              "recv_leftover_id": recv_leftover_id, "task_blanked": True}
            continue
        if plan["stay"]:
            # Home side wins: worker keeps their name on the sending unit. No return
            # → clock-out trimmed to T; carve-out (return) → full C–O span, since the
            # home slices [C,T]+[R,O] can't be one HH:MM range. Early stays here.
            att.clock_in_out    = plan.get("home_clock") or f'{plan["C"]}-{plan["T"]}'
            att.hours_worked    = plan["part1"]
            att.effective_hours = plan["part1_eff"]
            # early_arrival_min unchanged — early belongs to the unit that opened
            # the day; from arrival that is the receiver, so none is left here.
            if plan.get("early_side") == "away":
                att.early_arrival_min = 0
            if not is_task and plan["part2"] > 0:
                # → supervisor: the after-T hours land on the receiving unit,
                # cell-less and nameless (see the below-min branch above).
                # → task: dropped (no row).
                row = Attendance(manager_id=target, date=doc.date, worker_name=None,
                                 hours_worked=plan.get("part2_eff", plan["part2"]),
                                 verifix_code=None)
                db.add(row); db.flush()
                leftover_id = row.id
            emp["applied"] = {"side": "stay", "leftover_id": leftover_id}
        else:
            # After-T side wins: the worker's name leaves the sending unit's roster.
            if is_task:
                # → task: part2 is dropped and there is no receiving unit, so she is
                # REMOVED from the roster. Her own row is repurposed into the nameless
                # before-T leftover — blanking the name drops her from the table and
                # folds the hours into extra_hours. Value-only, exactly like a
                # supervisor leftover: effective before-T hours (part1_eff, early
                # stripped), no clock / title / early.
                att.worker_name       = None
                att.job_title         = None
                att.schedule          = None
                att.clock_in_out      = None
                att.hours_worked      = plan["part1_eff"]
                att.effective_hours   = None
                att.early_arrival_min = None
                emp["applied"] = {"side": "move", "leftover_id": att.id, "task_blanked": True}
            else:
                # → supervisor: the row moves to the target with the after-T hours,
                # and the before-T remainder stays as a nameless hours-only row on
                # the sending unit. Credited the EFFECTIVE hours (part1_eff = early
                # stripped): once the name has left, the original unit isn't credited
                # for the worker clocking in before their scheduled start.
                att.manager_id        = target
                att.verifix_code      = None      # placed by the receiving supervisor
                # No return → away runs T–O; carve-out → just the [T,R] stint.
                att.clock_in_out      = plan.get("away_clock") or f'{plan["T"]}-{plan["O"]}'
                att.hours_worked      = plan["part2"]
                # early stays on the unit that opened the day — the original
                # one, unless the move runs from the worker's own arrival
                att.early_arrival_min = plan["early_min"] if plan.get("early_side") == "away" else 0
                att.effective_hours   = plan.get("part2_eff", plan["part2"])
                if plan["part1_eff"] > 0:
                    # The before-T remainder stays credited to the worker's ORIGINAL cell.
                    row = Attendance(manager_id=doc.manager_id, date=doc.date, worker_name=None,
                                     hours_worked=plan["part1_eff"],
                                     verifix_code=emp.get("old_verifix_code"))
                    db.add(row); db.flush()
                    leftover_id = row.id
                emp["applied"] = {"side": "move", "leftover_id": leftover_id}
    flag_modified(doc, "payload")


def _revert_split_exchange(db: Session, doc: HrDocument):
    """Undo an applied transfer-time split: restore the worker's full row from the
    snapshot and delete the nameless leftover row it created. For a → task move the
    worker's own row was blanked into the leftover, so it is restored in place by id
    (re-attach name + snapshot) rather than deleted."""
    payload = doc.payload or {}
    is_task = payload.get("target_type") == "task"
    target  = payload.get("target_manager_id")
    for emp in payload.get("employees", []):
        applied = emp.get("applied") or {}
        snap    = emp.get("snapshot") or {}
        wname   = emp.get("worker_name")
        side    = applied.get("side", "move")
        if applied.get("task_blanked"):
            # → task move: her own row was blanked into a nameless leftover. Restore
            # it in place by id (re-attach the name + snapshot); never delete it.
            row = db.query(Attendance).filter(Attendance.id == applied.get("leftover_id")).first()
            if row:
                row.worker_name       = wname
                row.manager_id        = emp.get("old_manager_id") or doc.manager_id
                row.job_title         = snap.get("job_title")
                row.schedule          = snap.get("schedule")
                row.clock_in_out      = snap.get("clock_in_out")
                row.hours_worked      = snap.get("hours_worked")
                row.early_arrival_min = snap.get("early_arrival_min")
                row.effective_hours   = snap.get("effective_hours")
                if "old_verifix_code" in emp:
                    row.verifix_code  = emp.get("old_verifix_code")
            # A below-min → supervisor move also parked the after-T hours as a nameless
            # leftover on the receiving unit — drop it as the full row is restored.
            recv_lid = applied.get("recv_leftover_id")
            if recv_lid:
                recv = db.query(Attendance).filter(Attendance.id == recv_lid).first()
                if recv:
                    db.delete(recv)
            emp.pop("applied", None)
            continue
        # For a → supervisor move the full row lives on the target if it moved,
        # else on the sending unit. A → task move never relocates the row.
        cur_mgr = target if (side == "move" and not is_task) else doc.manager_id
        att = db.query(Attendance).filter(
            Attendance.manager_id  == cur_mgr,
            Attendance.date        == doc.date,
            Attendance.worker_name == wname,
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if att:
            # The fourth of four exchange paths, and the one the round-1 fix
            # missed: the RECEIVING supervisor may have split the arrived worker
            # across two of THEIR cells, so those halves are folded back before
            # the row returns to the sender. Without it the secondary is
            # orphaned on a unit whose roster no longer names the worker, and
            # the returned row keeps a stale `hc_weight` — a fraction of a
            # person on a unit that holds them whole.
            _merge_split_halves(db, att)
            att.hc_weight         = None
            att.manager_id        = emp.get("old_manager_id") or doc.manager_id
            att.job_title         = snap.get("job_title")
            att.schedule          = snap.get("schedule")
            att.clock_in_out      = snap.get("clock_in_out")
            att.hours_worked      = snap.get("hours_worked")
            att.early_arrival_min = snap.get("early_arrival_min")
            att.effective_hours   = snap.get("effective_hours")
            if "old_verifix_code" in emp:
                att.verifix_code  = emp.get("old_verifix_code")
        lid = applied.get("leftover_id")
        if lid:
            row = db.query(Attendance).filter(Attendance.id == lid).first()
            if row:
                db.delete(row)
        emp.pop("applied", None)
    flag_modified(doc, "payload")


def _apply_people_exchange(db: Session, doc: HrDocument):
    """Apply an approved worker move for the document's date.

    → supervisor: reassign the attendance row to the receiving unit (the worker
                  leaves the sender's grid/KPI and is counted as the receiver's).
    → task:       keep the row on the sending supervisor's page but mark the
                  worker "not came" (clock_in_out="X", hours_worked=0). The KPI
                  filter only counts hours_worked > 0, so a marked worker drops
                  out of every calculation while staying visible on the roster.
                  job_title and schedule are preserved; a snapshot in the payload
                  lets a later cancel restore the original came-state.
    """
    payload = doc.payload or {}
    ttype   = payload.get("target_type")
    target  = payload.get("target_manager_id")
    if (payload.get("transfer_time") or payload.get("return_time")) and \
            ((ttype == "supervisor" and target) or ttype == "task"):
        _apply_split_exchange(db, doc)
        return
    for emp in payload.get("employees", []):
        att = db.query(Attendance).filter(
            Attendance.manager_id  == doc.manager_id,
            Attendance.date        == doc.date,
            Attendance.worker_name == emp.get("worker_name"),
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if not att:
            continue
        # A worker split across two of the SENDER's cells cannot be half-moved:
        # the halves are a fact about this unit, so they are folded back before
        # the row goes anywhere. Not a legacy case — a draft filed today can be
        # approved after the sender split the worker tomorrow — so it is checked
        # here and not only at filing time.
        if _merge_split_halves(db, att) and emp.get("snapshot"):
            # Same reason as the split path: a → task revert restores from this
            # snapshot, and after the fold-back the old one is half a day.
            emp["snapshot"] = _snapshot_row(att)
            emp["old_verifix_code"] = att.verifix_code
            flag_modified(doc, "payload")
        if ttype == "supervisor" and target:
            att.manager_id = target
            # Cell-less on arrival, unconditionally — including for a document
            # filed under the old rule with a `target_cell` still in its
            # payload. Honouring that key would drop the worker into a cell the
            # RECEIVING supervisor never chose, which is exactly the guess this
            # change removed; the sender-side `old_verifix_code` is untouched,
            # so a revert still restores the original cell.
            att.verifix_code = None
        else:
            att.clock_in_out      = "X"
            att.hours_worked      = 0
            att.effective_hours   = None
            att.early_arrival_min = None


def _revert_people_exchange(db: Session, doc: HrDocument):
    """Undo an applied worker move (cancel / delete of an approved exchange)."""
    payload = doc.payload or {}
    ttype   = payload.get("target_type")
    target  = payload.get("target_manager_id")
    if (payload.get("transfer_time") or payload.get("return_time")) and \
            ((ttype == "supervisor" and target) or ttype == "task"):
        _revert_split_exchange(db, doc)
        return
    for emp in payload.get("employees", []):
        wname = emp.get("worker_name")
        if ttype == "supervisor" and target:
            att = db.query(Attendance).filter(
                Attendance.manager_id  == target,
                Attendance.date        == doc.date,
                Attendance.worker_name == wname,
                Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
            ).first()
            if att:
                # The RECEIVING supervisor may have split the arrived worker
                # across two of THEIR cells. Those halves belong to that unit,
                # so they are folded back before the row returns to the sender —
                # otherwise the second half is orphaned on a unit whose roster
                # no longer names the worker.
                _merge_split_halves(db, att)
                att.manager_id = emp.get("old_manager_id") or doc.manager_id
                if "old_verifix_code" in emp:
                    att.verifix_code = emp.get("old_verifix_code")
        else:
            # Restore the worker's original came-state from the snapshot.
            snap = emp.get("snapshot") or {}
            att = db.query(Attendance).filter(
                Attendance.manager_id  == doc.manager_id,
                Attendance.date        == doc.date,
                Attendance.worker_name == wname,
                Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
            ).first()
            if att:
                att.job_title         = snap.get("job_title")
                att.schedule          = snap.get("schedule")
                att.clock_in_out      = snap.get("clock_in_out")
                att.hours_worked      = snap.get("hours_worked")
                att.early_arrival_min = snap.get("early_arrival_min")
                att.effective_hours   = snap.get("effective_hours")
            else:
                # robustness: if the row is gone, recreate it from the snapshot
                db.add(Attendance(
                    manager_id        = doc.manager_id,
                    date              = doc.date,
                    worker_name       = wname,
                    job_title         = snap.get("job_title"),
                    schedule          = snap.get("schedule"),
                    clock_in_out      = snap.get("clock_in_out"),
                    hours_worked      = snap.get("hours_worked"),
                    early_arrival_min = snap.get("early_arrival_min"),
                    effective_hours   = snap.get("effective_hours"),
                    verifix_code      = emp.get("old_verifix_code"),
                ))


def _resolve_exchange_target(db: Session, sender_id: int, d: date, ttype: Optional[str],
                             target_manager_id_in: Optional[int], task_name_in: Optional[str]):
    """Validate the move target; returns (ttype, target_manager_id,
    target_manager_name, task_name). Enforces: real target unit, not the sender,
    and the receiving unit's day must still be open.

    It no longer resolves a destination CELL (2026-08-30). The sender was being
    asked which of the RECEIVING unit's cells the worker would land in — a guess
    about somebody else's shopfloor, made before the shift had run. The worker
    now arrives cell-less and the receiving supervisor places them on the /staff
    «Yacheykalar» tab, where the day-close gate makes it unskippable."""
    if ttype not in ("supervisor", "task"):
        raise HTTPException(status_code=400, detail="target_type must be 'supervisor' or 'task'")
    if ttype == "supervisor":
        if not target_manager_id_in:
            raise HTTPException(status_code=400, detail="target_manager_id is required")
        if target_manager_id_in == sender_id:
            raise HTTPException(status_code=400, detail="Cannot exchange workers to the same unit")
        target = db.query(Manager).filter_by(id=target_manager_id_in).first()
        if not target:
            raise HTTPException(status_code=404, detail="Target supervisor not found")
        _assert_day_open(db, target.id, d)   # can't move into a closed unit
        if not _unit_has_attendance(db, target.id, d):
            raise ExchangeTargetNoData()     # can't move into a unit with no data yet
        return ttype, target.id, target.name, None
    name = (task_name_in or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="task_name is required")
    return ttype, None, None, name


def _build_exchange_payload(db: Session, manager_id: int, d: date, target_type: str,
                            target_manager_id: Optional[int], target_manager_name: Optional[str],
                            task_name: Optional[str], employees: List[str],
                            transfer_time: Optional[str] = None, return_time: Optional[str] = None):
    emp_rows = []
    for wname in employees:
        att = db.query(Attendance).filter(
            Attendance.manager_id  == manager_id,
            Attendance.date        == d,
            Attendance.worker_name == wname,
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        if not att:
            continue   # "worker must be present" — silently drop rows with no record
        row = {
            "worker_name":    wname,
            "old_manager_id": manager_id,
            "old_role":       att.job_title or "",
            # The worker's cell BEFORE the move — restored on cancel/revert.
            "old_verifix_code": att.verifix_code,
        }
        # A full snapshot lets a later cancel restore the original row. Needed for
        # task moves (which blank the row) and for transfer-time splits (which
        # mutate clock-out / hours and may relocate the row to the receiver).
        if target_type == "task" or transfer_time or return_time:
            row["snapshot"] = _snapshot_row(att)
        emp_rows.append(row)
    return {
        "target_type":         target_type,
        "target_manager_id":   target_manager_id,
        "target_manager_name": target_manager_name,
        "task_name":           task_name,
        "transfer_time":       transfer_time,
        "return_time":         return_time,
        "employees":           emp_rows,
    }


def _exchange_target_label(payload: dict) -> str:
    """Who the workers are moving to, for a notification.

    The receiving SUPERVISOR and nothing else: a move no longer names a
    destination cell, because the receiving supervisor chooses it after the
    shift has actually run."""
    if (payload or {}).get("target_type") == "supervisor":
        return payload.get("target_manager_name") or "—"
    return (payload or {}).get("task_name") or "—"


def _notify_exchange(db: Session, doc: HrDocument, event: str, actor_tg_id: int, admin_dm: bool = True):
    """Notify the parties for a worker-exchange action. _notify_all_parties covers
    the sending unit's admins/shift-managers/supervisor; the receiving supervisor
    sits in another unit, so notify them separately."""
    payload   = doc.payload or {}
    nkey_map  = {
        "created":   "worker_exchange_created",
        "approved":  "worker_exchange_approved",
        "cancelled": "worker_exchange_cancelled",
    }
    nkey   = nkey_map.get(event, "worker_exchange_created")
    params = {
        "actor_name": doc.created_by_name or "",
        "count":      len(payload.get("employees", [])),
        "target":     _exchange_target_label(payload),
        # Says whether `target` is a PERSON (the receiving supervisor) or a task
        # name, so _notif_values can give only the person the English name remap.
        "target_kind": ("supervisor" if payload.get("target_type") == "supervisor"
                        else "task"),
        "date":       doc.date,
    }
    _notify_all_parties(db, doc.manager_id, nkey, params, ntype="info",
                        actor_tg_id=actor_tg_id, include_supervisor=True, admin_dm=admin_dm,
                        subject=("hr_doc", doc.id))
    if payload.get("target_type") == "supervisor" and payload.get("target_manager_id"):
        sup = _find_supervisor(db, payload["target_manager_id"])
        if sup and sup.telegram_id != actor_tg_id:
            # On creation the receiving supervisor also gets a rich inline
            # approve/reject message (app.approvals.send_hr_document_to_admins),
            # so skip the duplicate plain DM here — keep only the in-app bell.
            # approved/cancelled events carry no inline message, so DM as usual.
            _notify(db, sup.telegram_id, type="info", dm=event != "created",
                    nkey=nkey, params=params,
                    profile=_profile_key("supervisor", sup.role_id),
                    subject=("hr_doc", doc.id))
        # The brigadir this unit's incoming transfers are handed to
        # (`exchange_approver`, 2026-12-04) decides it, so he hears of it too.
        from app.services import exchange_approver
        appr = exchange_approver.approver_unit(db, payload["target_manager_id"])
        if appr and appr != payload["target_manager_id"]:
            asup = _find_supervisor(db, appr)
            if asup and asup.telegram_id != actor_tg_id:
                _notify(db, asup.telegram_id, type="info", dm=event != "created",
                        nkey=nkey, params=params,
                        profile=_profile_key("supervisor", asup.role_id),
                        subject=("hr_doc", doc.id))


def _exchange_approver_of(target):
    from app.services import exchange_approver
    return exchange_approver.approver_of(target)


def _serialize_doc(doc: HrDocument, mgr_name: str | None = None, detailed: bool = False):
    payload   = doc.payload or {}
    employees = payload.get("employees", [])
    out = {
        "id":               doc.id,
        "doc_type":         doc.doc_type,
        "doc_type_label":   DOC_TYPE_LABELS.get(doc.doc_type, doc.doc_type),
        "manager_id":       doc.manager_id,
        "supervisor_name":  doc.supervisor_name or mgr_name,
        "date":             doc.date.isoformat() if doc.date else None,
        "status":           doc.status,                       # draft | approved | rejected
        "approved":         doc.status == "approved",         # → Да / Нет
        "new_role":         payload.get("new_role"),
        "target_type":          payload.get("target_type"),
        "target_manager_id":    payload.get("target_manager_id"),
        # whose brigadir confirms it — the receiving unit's, unless handed over
        "approver_manager_id":  _exchange_approver_of(payload.get("target_manager_id")),
        "target_manager_name":  payload.get("target_manager_name"),
        "task_name":            payload.get("task_name"),
        "transfer_time":        payload.get("transfer_time"),
        "return_time":          payload.get("return_time"),
        "employee_count":   len(employees),
        "created_by_telegram_id": doc.created_by_telegram_id,
        "created_by_name":  doc.created_by_name,
        "approved_by_name": doc.approved_by_name,
        "created_at":       doc.created_at.isoformat() if doc.created_at else None,
        "approved_at":      doc.approved_at.isoformat() if doc.approved_at else None,
    }
    if detailed:
        out["employees"] = employees
        out["payload"]   = payload
    return out


def _resolve_manager(caller, db: Session, manager_id: Optional[int]):
    """Determine which manager (unit) a document belongs to + its display name.
    A supervisor files for their own unit — unless a page admin grant lets
    them act for the unit they asked for, as an admin does."""
    role = caller.get("role")
    if role == "supervisor" and not (manager_id and _staff_admin(db, caller)):
        mid = caller.get("role_id")
        if not mid:
            raise HTTPException(status_code=400, detail="Supervisor has no linked manager")
    else:
        if not manager_id:
            raise HTTPException(status_code=400, detail="manager_id required")
        mid = manager_id
    mgr = db.query(Manager).filter_by(id=mid).first()
    return mid, (mgr.name if mgr else None)


# ── People-exchange option sources (targets + tasks) ─────────────────────────────

@router.get("/exchange-targets")
def exchange_targets(attend_date: str, manager_id: Optional[int] = None,
                     caller=Depends(_require_staff), db: Session = Depends(get_db)):
    """Supervisors a worker exchange may move INTO for a date — every unit except
    the sender, excluding any unit that has already closed that day or has no
    attendance data uploaded for it yet (rows moved into a data-less unit would
    be destroyed by that unit's eventual verifix upload).

    A target is a SUPERVISOR and nothing more. It used to carry that unit's cell
    codes so the sender could pick a destination cell; the receiving supervisor
    places the worker themselves now (/staff «Yacheykalar»), so the sender is no
    longer asked to guess inside another unit."""
    adm = _staff_admin(db, caller)
    if caller.get("role") != "supervisor" and not adm:
        raise HTTPException(status_code=403, detail="Admin or supervisor only")
    d = date.fromisoformat(attend_date)
    sender_id = (caller.get("role_id") if caller.get("role") == "supervisor"
                 and not (adm and manager_id) else manager_id)
    closed = {
        c.manager_id for c in db.query(DayApproval).filter(DayApproval.date == d).all()
    }
    has_data = {
        mid for (mid,) in db.query(Attendance.manager_id).filter(
            Attendance.date == d,
            Attendance.worker_name.isnot(None),
            Attendance.worker_name.notin_(["", "nan", "NaN"]),
        ).distinct().all()
    }
    out = []
    for m in db.query(Manager).filter(Manager.archived.is_(False)).order_by(Manager.shift, Manager.name).all():
        if m.id == sender_id or m.id in closed or m.id not in has_data:
            continue
        out.append({"manager_id": m.id, "full_name": m.name, "shift": m.shift})
    return out


def _ensure_exchange_task(db: Session, name: Optional[str], caller: dict) -> None:
    """Persist a task name to the permanent shared list (create, or reactivate a
    previously removed one). Called whenever a people-exchange targets a task, so
    the '＋ Yangi vazifa' name an admin types sticks around for everyone on every
    date. No-op for blank names. Caller commits.

    Adding a task to the shared list is admin-only: supervisors may target an
    existing, active task but cannot introduce a new one (nor revive a removed
    one). Referencing an already-active task is a no-op, so it stays open to all."""
    n = (name or "").strip()
    if not n:
        return
    t = db.query(ExchangeTask).filter(ExchangeTask.name == n).first()
    if t is not None and t.active:
        return
    if not _staff_admin(db, caller):
        raise HTTPException(status_code=403, detail="Only an admin can add a new task")
    if t is None:
        db.add(ExchangeTask(name=n, active=True, created_by_telegram_id=int(caller["sub"])))
    else:
        t.active = True


@router.get("/tasks")
def list_exchange_tasks(attend_date: Optional[str] = None,
                        caller=Depends(_require_staff), db: Session = Depends(get_db)):
    """Permanent, shared list of worker-exchange task names. Tasks persist across
    every date until an admin removes them; any supervisor or admin who creates
    one makes it an option for the rest. (attend_date is accepted but ignored —
    kept for backward compatibility with older clients.)"""
    names = [
        t.name for t in db.query(ExchangeTask)
        .filter(ExchangeTask.active.is_(True))
        .order_by(func.lower(ExchangeTask.name))
        .all()
    ]
    return {"tasks": names}


class TaskDeleteBody(BaseModel):
    name: str


@router.post("/tasks/delete")
def delete_exchange_task(body: TaskDeleteBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    """Admin-only soft removal of a task from the shared picker. The row is kept
    (active=False) so existing exchange documents that reference the name keep
    resolving — it simply stops being offered for new exchanges."""
    if not _staff_admin(db, caller):
        raise HTTPException(status_code=403, detail="Admin only")
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    t = db.query(ExchangeTask).filter(ExchangeTask.name == name).first()
    if not t or not t.active:
        raise HTTPException(status_code=404, detail="Task not found")
    task_id = t.id
    t.active = False
    db.commit()
    action_log.enrich(
        target_kind="task", target_id=task_id, target_name=name,
        details=[("task", name)],
        changes=[("enabled", True, False)],
    )
    return {"ok": True}


# ── List / Get ─────────────────────────────────────────────────────────────────

@router.get("/documents")
def list_documents(pending: bool = False, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    # `pending`: only what still waits — a draft document, a deletion batch with
    # a pending request. A live /staff day polls this register every minute
    # just to name what the FILE register still has waiting (2026-11-16); the
    # whole list was ~2.7 MB a poll.
    q = _scope_documents(_real_docs(db), caller, db)
    if pending:
        q = q.filter(HrDocument.status == "draft")
    rows = q.order_by(HrDocument.created_at.desc()).all()
    mgr_names = {m.id: m.name for m in db.query(Manager).all()}
    docs = [_serialize_doc(d, mgr_names.get(d.manager_id)) for d in rows]

    # Deletion EditRequests — group by batch_id, appear alongside role-change documents
    del_rows = _scope_deletion_requests(caller, db)

    # Group by batch_id (or solo-{id} for legacy/null batch_id requests)
    batch_map: dict = defaultdict(list)
    for r in del_rows:
        key = r.batch_id if r.batch_id else f"solo-{r.id}"
        batch_map[key].append(r)

    del_items = []
    for batch_key, reqs in batch_map.items():
        reqs.sort(key=lambda r: r.id)
        first       = reqs[0]
        has_pending = any(r.status == "pending" for r in reqs)
        # "undone" counts as applied for history purposes — the deletion WAS
        # approved, then the worker was restored. A batch is 'approved' when
        # at least one row was applied; fully-rejected batches show 'rejected'.
        any_applied  = any(r.status in ("approved", "undone") for r in reqs)
        batch_status = "pending" if has_pending else ("approved" if any_applied else "rejected")
        if pending and not has_pending:
            continue
        processed_by = next((r.processed_by_name for r in reqs if r.processed_by_name), None)

        # Use earliest created_at as the sort key for the batch
        earliest_created = min(
            (r.created_at for r in reqs if r.created_at),
            default=None,
        )

        del_items.append({
            "id":               first.id,
            "batch_id":         first.batch_id,
            "_source":          "deletion",
            "doc_type":         "deletion",
            "doc_type_label":   "Deletion request",
            "manager_id":       first.manager_id,
            "manager_name":     mgr_names.get(first.manager_id, "—"),
            "supervisor_name":  first.supervisor_name or mgr_names.get(first.manager_id, "—"),
            "supervisor_telegram_id": first.supervisor_telegram_id,
            "date":             first.date.isoformat(),
            "status":           batch_status,
            "approved":         batch_status == "approved",
            "new_role":         None,
            "employee_count":   len(reqs),
            "created_by_name":  first.supervisor_name,
            "approved_by_name": processed_by if batch_status != "pending" else None,
            "created_at":       earliest_created.isoformat() if earliest_created else first.date.isoformat(),
            "workers": [
                {
                    "id":              r.id,
                    "worker_name":     r.worker_name,
                    "status":          r.status,
                    "approved_by_name": r.processed_by_name,
                    "original":        r.original or {},
                }
                for r in reqs
            ],
        })

    combined = docs + del_items
    combined.sort(key=lambda x: x.get("created_at") or x.get("date") or "", reverse=True)
    return combined


@router.get("/documents/pending-count")
def documents_pending_count(caller=Depends(_require_staff), db: Session = Depends(get_db)):
    # Must match the "Requests" tab badge, which counts BOTH pending role-change
    # documents AND pending deletion-request batches from /documents. Counting
    # only HrDocument drafts (the old behaviour) ignored deletion requests, so
    # the sidebar badge was smaller than the tab badge.

    # 1) Pending role-change documents (HrDocument drafts)
    doc_count = _scope_documents(_real_docs(db), caller, db) \
        .filter(HrDocument.status == "draft").count()

    # 2) Pending deletion-request batches — grouped by batch_id exactly like
    #    /documents, counted once per batch that has any pending request.
    pending_batches = set()
    for r in _scope_deletion_requests(caller, db):
        if r.status == "pending":
            pending_batches.add(r.batch_id if r.batch_id else f"solo-{r.id}")

    # 3) The live days' requests (live_day.LIVE_FROM on) — the same page's
    #    register for its live days, so the badge counts both.
    live_n = 0
    try:
        from app.routers import staff_live
        live_n = staff_live.documents_pending_count(since=live_day.iso(), db=db, caller=caller)["count"]
    except Exception:  # noqa: BLE001 — a badge never fails over its second half
        logger.exception("staff: live pending count failed")
    return {"count": doc_count + len(pending_batches) + live_n}


@router.get("/documents/{doc_id}")
def get_document(doc_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    doc = _scope_documents(_real_docs(db), caller, db).filter(HrDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    mgr = db.query(Manager).filter_by(id=doc.manager_id).first()
    return _serialize_doc(doc, mgr.name if mgr else None, detailed=True)


@router.get("/documents/{doc_id}/history")
def document_history(doc_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    doc = _scope_documents(_real_docs(db), caller, db).filter(HrDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    rows = db.query(HrDocumentHistory).filter_by(document_id=doc_id) \
        .order_by(HrDocumentHistory.created_at.asc()).all()
    return [{
        "id":         h.id,
        "action":     h.action,
        "actor_name": h.actor_name,
        "detail":     h.detail,
        "created_at": h.created_at.isoformat() if h.created_at else None,
    } for h in rows]


# ── Create / Update ─────────────────────────────────────────────────────────────

class DocCreateBody(BaseModel):
    doc_type:    str            = "role_change"
    attend_date: str
    manager_id:  Optional[int]  = None      # required for admin (sending unit)
    employees:   List[str]                  # worker_name list
    # role_change
    new_role:    Optional[str]  = None
    # people_exchange
    target_type:       Optional[str] = None   # "supervisor" | "task"
    target_manager_id: Optional[int] = None
    task_name:         Optional[str] = None
    transfer_time:     Optional[str] = None   # "HH:MM" — split (→ supervisor or task)
    return_time:       Optional[str] = None   # "HH:MM" — carve-out end (the away stint is [T,R])


def _build_role_payload(db: Session, manager_id: int, d: date, new_role: str, employees: List[str]):
    emp_rows = []
    for wname in employees:
        att = db.query(Attendance).filter(
            Attendance.manager_id  == manager_id,
            Attendance.date        == d,
            Attendance.worker_name == wname,
            Attendance.split_of.is_(None),   # the PRIMARY half of a split is canonical
        ).first()
        emp_rows.append({
            "worker_name": wname,
            "old_role":    (att.job_title if att else "") or "",
        })
    return {"new_role": new_role, "employees": emp_rows}


@router.post("/documents", status_code=201)
def create_document(body: DocCreateBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    if caller.get("role") != "supervisor" and not _staff_admin(db, caller):
        raise HTTPException(status_code=403, detail="Not allowed to create documents")
    if body.doc_type not in ("role_change", "people_exchange"):
        raise HTTPException(status_code=400, detail="Unsupported document type")
    if not body.employees:
        raise HTTPException(status_code=400, detail="Select at least one employee")

    d = date.fromisoformat(body.attend_date)
    manager_id, mgr_name = _resolve_manager(caller, db, body.manager_id)

    if body.doc_type == "people_exchange":
        return _create_people_exchange(db, caller, body, d, manager_id, mgr_name)

    # ── role_change ──
    if not body.new_role:
        raise HTTPException(status_code=400, detail="new_role is required")
    if not is_assignable_target_role(body.new_role):
        raise HTTPException(status_code=400, detail="A role change can only name Лидер, Снабженец, Кондитер or Пекарь")
    if caller.get("role") == "supervisor":
        _assert_day_open(db, manager_id, d)
    payload = _build_role_payload(db, manager_id, d, body.new_role, body.employees)

    doc = HrDocument(
        doc_type="role_change",
        manager_id=manager_id,
        supervisor_name=mgr_name,
        date=d,
        payload=payload,
        status="draft",
        created_by_telegram_id=int(caller["sub"]),
        created_by_name=caller.get("full_name", ""),
        created_by_role=caller.get("role"),
    )
    db.add(doc)
    db.flush()
    _record_history(db, doc, "created", caller, {
        "new_role": body.new_role, "employee_count": len(payload["employees"]),
    })
    # An ADMIN's own filing IS the approval. There is nobody above them to ask,
    # so a draft waiting on its author's second tap is a step that decides
    # nothing — and Ghost Mode auto-approved for exactly that reason already.
    # The two branches differ ONLY in whether anyone is told: Ghost Mode is
    # silent by definition (notify + broadcast are gated), an ordinary admin
    # filing is announced as a DONE deed. No approve/reject card follows either
    # way, because there is nothing left for anyone to decide.
    ghost = notifications_suppressed()
    if ghost or caller.get("role") == "admin":
        _approve_doc(doc, caller, db)
        log = _doc_log_fields(doc, [("status", None, "approved")])
        if not ghost:
            # include_supervisor: the roles are already changed on their unit's
            # day, so the brigadir hears about it — the draft path leaves them
            # out because there is still a decision pending. admin_dm stays on:
            # the rich approve/reject message this create path normally defers
            # to is never sent on this branch.
            _notify_all_parties(
                db, manager_id,
                "role_change_approved",
                {"actor_name": caller.get("full_name", ""), "count": len(payload["employees"]),
                 "new_role": body.new_role, "date": body.attend_date},
                ntype="info",
                actor_tg_id=int(caller["sub"]),
                subject=("hr_doc", doc.id),
            )
        db.commit()
        action_log.enrich(**log)
        return {"id": doc.id, "status": doc.status}
    log = _doc_log_fields(doc, [("status", None, "draft")])
    _notify_all_parties(
        db, manager_id,
        "new_role_change",
        {"actor_name": caller.get("full_name", ""), "count": len(payload["employees"]),
         "new_role": body.new_role, "date": body.attend_date},
        ntype="info",
        actor_tg_id=int(caller["sub"]),
        include_supervisor=False,
        admin_dm=False,            # admins get the rich approve/reject message instead
        subject=("hr_doc", doc.id),
    )
    db.commit()
    action_log.enrich(**log)
    try:
        from app.approvals import send_hr_document_to_admins
        send_hr_document_to_admins(db, doc)
    except Exception:
        pass
    return {"id": doc.id}


def _create_people_exchange(db: Session, caller: dict, body: "DocCreateBody",
                            d: date, manager_id: int, mgr_name: Optional[str]):
    # The sending unit's day must still be open
    _assert_day_open(db, manager_id, d)
    ttype, tgt_id, tgt_name, task_name = _resolve_exchange_target(
        db, manager_id, d, body.target_type, body.target_manager_id, body.task_name,
    )
    ttime = _normalize_transfer_time(caller, ttype, body.transfer_time)
    rtime = _normalize_return_time(ttype, ttime, body.return_time)
    payload = _build_exchange_payload(db, manager_id, d, ttype, tgt_id, tgt_name, task_name,
                                      body.employees, transfer_time=ttime, return_time=rtime)
    if not payload["employees"]:
        raise HTTPException(status_code=400, detail="None of the selected workers have a record on this date")
    _check_return_from_arrival(payload, _night_window(db, manager_id))
    if ttype == "task":
        _ensure_exchange_task(db, task_name, caller)

    doc = HrDocument(
        doc_type="people_exchange",
        manager_id=manager_id,
        supervisor_name=mgr_name,
        date=d,
        payload=payload,
        status="draft",
        created_by_telegram_id=int(caller["sub"]),
        created_by_name=caller.get("full_name", ""),
        created_by_role=caller.get("role"),
    )
    db.add(doc)
    db.flush()
    _record_history(db, doc, "created", caller, {
        "target": _exchange_target_label(payload), "employee_count": len(payload["employees"]),
    })
    # An admin's own filing IS the approval, exactly as in create_document
    # above; Ghost Mode auto-approves for anyone and stays silent.
    ghost = notifications_suppressed()
    if ghost or caller.get("role") == "admin":
        _approve_doc(doc, caller, db)
        log = _doc_log_fields(doc, [("status", None, "approved")])
        if not ghost:
            # "approved", not "created": the parties are told what happened, not
            # asked to decide it. admin_dm defaults on — the rich approve/reject
            # message the draft path defers to is not sent on this branch, so
            # withholding the plain DM would leave admins with a bell row only.
            _notify_exchange(db, doc, "approved", int(caller["sub"]))
        db.commit()
        action_log.enrich(**log)
        return {"id": doc.id, "status": doc.status}
    log = _doc_log_fields(doc, [("status", None, "draft")])
    _notify_exchange(db, doc, "created", int(caller["sub"]), admin_dm=False)
    db.commit()
    action_log.enrich(**log)
    try:
        from app.approvals import send_hr_document_to_admins
        send_hr_document_to_admins(db, doc)
    except Exception:
        pass
    return {"id": doc.id}


class DocUpdateBody(BaseModel):
    employees: List[str]
    new_role:  Optional[str] = None           # role_change
    target_type:       Optional[str] = None   # people_exchange
    target_manager_id: Optional[int] = None
    task_name:         Optional[str] = None
    transfer_time:     Optional[str] = None
    return_time:       Optional[str] = None


def _is_doc_creator(doc: HrDocument, caller: dict) -> bool:
    """Was this document created by the caller's PROFILE?

    A document belongs to the unit that filed it, and the unit IS the
    supervisor's profile — so every account working as that brigadir may edit,
    withdraw or reject its own unit's draft. Comparing Telegram accounts made
    two people running one unit unable to touch each other's drafts even though
    the org model says they are the same person. Non-supervisor callers keep the
    account comparison (their profile is not the unit).
    """
    if (caller.get("role") == "supervisor" and caller.get("role_id")
            and doc.manager_id == caller["role_id"]):
        return True
    return doc.created_by_telegram_id == int(caller["sub"])


@router.put("/documents/{doc_id}")
def update_document(doc_id: int, body: DocUpdateBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    doc = _scope_documents(_real_docs(db), caller, db).filter(HrDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.status != "draft":
        raise HTTPException(status_code=409, detail="Only draft (Нет) documents can be edited")
    is_creator = _is_doc_creator(doc, caller)
    if (caller.get("role") != "shift-manager" and not _staff_admin(db, caller)
            and not is_creator):
        raise HTTPException(status_code=403, detail="Not allowed to edit this document")
    if not body.employees:
        raise HTTPException(status_code=400, detail="Select at least one employee")

    if doc.doc_type == "people_exchange":
        _assert_day_open(db, doc.manager_id, doc.date)   # sender's day must be open
        prev    = doc.payload or {}
        ttype   = body.target_type or prev.get("target_type")
        tgt_in  = body.target_manager_id if body.target_manager_id is not None else prev.get("target_manager_id")
        task_in = body.task_name if body.task_name is not None else prev.get("task_name")
        ttype, tgt_id, tgt_name, task_name = _resolve_exchange_target(
            db, doc.manager_id, doc.date, ttype, tgt_in, task_in)
        ttime_in = body.transfer_time if body.transfer_time is not None else prev.get("transfer_time")
        ttime    = _normalize_transfer_time(caller, ttype, ttime_in)
        rtime_in = body.return_time if body.return_time is not None else prev.get("return_time")
        rtime    = _normalize_return_time(ttype, ttime, rtime_in)
        payload = _build_exchange_payload(db, doc.manager_id, doc.date, ttype, tgt_id, tgt_name, task_name,
                                          body.employees, transfer_time=ttime, return_time=rtime)
        if not payload["employees"]:
            raise HTTPException(status_code=400, detail="None of the selected workers have a record on this date")
        _check_return_from_arrival(payload, _night_window(db, doc.manager_id))
        if ttype == "task":
            _ensure_exchange_task(db, task_name, caller)
        doc.payload = payload
        _record_history(db, doc, "edited", caller, {
            "target": _exchange_target_label(payload), "employee_count": len(payload["employees"]),
        })
        log = _doc_log_fields(doc)
        db.commit()
        action_log.enrich(**log)
        return {"ok": True}

    # ── role_change ──
    if caller.get("role") == "supervisor":
        _assert_day_open(db, doc.manager_id, doc.date)
    if not body.new_role:
        raise HTTPException(status_code=400, detail="new_role is required")
    if not is_assignable_target_role(body.new_role):
        raise HTTPException(status_code=400, detail="A role change can only name Лидер, Снабженец, Кондитер or Пекарь")
    doc.payload = _build_role_payload(db, doc.manager_id, doc.date, body.new_role, body.employees)
    _record_history(db, doc, "edited", caller, {
        "new_role": body.new_role, "employee_count": len(body.employees),
    })
    log = _doc_log_fields(doc)
    db.commit()
    action_log.enrich(**log)
    return {"ok": True}


# ── Approve (Провести) / Cancel (Отменить) / Delete (Удалить) ────────────────────

def _apply_doc_effects(db: Session, doc: HrDocument):
    if doc.doc_type == "role_change":
        _apply_role_change(db, doc)
    elif doc.doc_type == "people_exchange":
        _apply_people_exchange(db, doc)


def _revert_doc_effects(db: Session, doc: HrDocument):
    if doc.doc_type == "role_change":
        _revert_role_change(db, doc)
    elif doc.doc_type == "people_exchange":
        _revert_people_exchange(db, doc)


def reapply_task_exchanges(db: Session, manager_id: int, d: date) -> int:
    """Re-apply approved → task people-exchange effects after a verifix re-upload
    (admin.upload_verifix) wiped and re-inserted a unit's attendance for the date.

    A re-upload restores every worker's full row while the approved exchange docs
    stay in place, so a worker sent to a task would otherwise reappear with full
    hours + the task pill and get re-counted (zagruzka, «came», etc.) — exactly the
    thing that move was meant to remove. A → task effect lives entirely inside the
    sending unit (part2 is dropped, no receiving row), so re-applying it over the
    fresh rows is idempotent and safe: a supervisor-majority split is re-trimmed to
    its before-T hours, a task-majority worker is re-blanked off the roster, and a
    plain full move is re-marked X/0. → supervisor moves are intentionally skipped —
    they touch a second unit that this upload did not wipe, so re-applying them would
    duplicate the receiving-side rows; the receiver's own re-upload handles its side.
    Returns the number of docs re-applied."""
    docs = db.query(HrDocument).filter(
        HrDocument.doc_type   == "people_exchange",
        HrDocument.manager_id == manager_id,
        HrDocument.date       == d,
        HrDocument.status     == "approved",
    ).all()
    applied = 0
    for doc in docs:
        if (doc.payload or {}).get("target_type") != "task":
            continue
        _apply_people_exchange(db, doc)
        applied += 1
    return applied


# How old a document's DATE may be and still be posted. Approving a stale draft
# is not a paperwork detail: it APPLIES the document, rewriting a day whose
# attendance was uploaded, confirmed and counted weeks ago — and every
# lost-worker incident traced on 2026-08-22 came from exactly that shape, an
# exchange landing on a unit-day long after the upload that built it.
#
# On 2026-08-22 a backlog of June drafts was posted in one burst, silently
# moving workers across June days. This is the stop: one bound, checked in
# `_approve_doc`, so EVERY door inherits it — the API, the bulk action and the
# Telegram ✅ button — instead of three places that have to agree.
#
# A draft older than this is not deleted and not rejected; it simply cannot be
# posted any more. Raise the number here if a genuinely old correction has to
# go through.
STALE_APPROVE_DAYS = 14


class StaleDocument(HTTPException):
    """A document whose date is too far in the past to post."""

    def __init__(self, doc_date, age_days: int):
        super().__init__(status_code=409, detail={
            "code": "doc_too_old",
            "date": doc_date.isoformat() if doc_date else None,
            "age_days": age_days,
            "max_age_days": STALE_APPROVE_DAYS,
            "message": (f"Hujjat sanasi {age_days} kun oldin "
                        f"({doc_date}). {STALE_APPROVE_DAYS} kundan eski hujjatni "
                        f"tasdiqlab bo'lmaydi — u o'sha kungi davomatni qayta yozadi."),
        })


def _approve_doc(doc: HrDocument, caller: dict, db: Session):
    if doc.status == "approved":
        return
    if doc.status == "rejected":
        raise HTTPException(status_code=409, detail="Rejected documents cannot be posted")
    # Stale drafts cannot be posted — see STALE_APPROVE_DAYS. Checked before any
    # effect is applied, so a refused document is left exactly as it was.
    if doc.date:
        age = (_plant_today() - doc.date).days
        if age > STALE_APPROVE_DAYS:
            logger.warning("DOC-STALE refused approve of #%s (%s, %s days old) by %s",
                           doc.id, doc.date, age, caller.get("full_name") or caller.get("sub"))
            raise StaleDocument(doc.date, age)
    # A → supervisor exchange must not land in a unit whose verifix data for the
    # date isn't uploaded yet — that unit's eventual upload would wipe the
    # transferred rows. Creation already enforces this; re-check here for drafts
    # created before the guard existed (or if the target's rows were deleted).
    payload = doc.payload or {}
    if (doc.doc_type == "people_exchange"
            and payload.get("target_type") == "supervisor"
            and payload.get("target_manager_id")
            and not _unit_has_attendance(db, payload["target_manager_id"], doc.date)):
        raise ExchangeTargetNoData()
    _apply_doc_effects(db, doc)
    doc.status                  = "approved"
    doc.approved_by_telegram_id = int(caller["sub"])
    doc.approved_by_name        = caller.get("full_name", "")
    doc.approved_at             = datetime.now(timezone.utc)
    _record_history(db, doc, "approved", caller)


def _cancel_doc(doc: HrDocument, caller: dict, db: Session):
    if doc.status != "approved":
        return
    _revert_doc_effects(db, doc)
    doc.status                  = "draft"
    doc.approved_by_telegram_id = None
    doc.approved_by_name        = None
    doc.approved_at             = None
    _record_history(db, doc, "cancelled", caller)


def _reject_document(doc: HrDocument, caller: dict, db: Session):
    """Reject a *draft* HR document — keep the row as a rejected record (the
    processor lands in the approved_by_* columns, exactly like deletion batches
    surface their processor) and notify its creator. This is the Telegram/app
    counterpart of approving (posting) a draft. Approved documents cannot be
    rejected; cancel or delete them instead."""
    if doc.status != "draft":
        raise HTTPException(status_code=409, detail="Only draft documents can be rejected")
    doc.status                  = "rejected"
    doc.approved_by_telegram_id = int(caller["sub"])
    doc.approved_by_name        = caller.get("full_name", "")
    doc.approved_at             = datetime.now(timezone.utc)
    _record_history(db, doc, "rejected", caller)
    if doc.created_by_telegram_id and doc.created_by_telegram_id != int(caller["sub"]):
        _notify(db, doc.created_by_telegram_id, type="error",
                nkey="document_rejected",
                params={
                    "actor_name": caller.get("full_name", ""),
                    "doc_type":   doc.doc_type,
                    "date":       doc.date,
                },
                subject=("hr_doc", doc.id))


def _may_reject_doc(doc: HrDocument, caller: dict, db: Session) -> bool:
    """Who may reject a draft: anyone with approval authority for it, an
    admin/shift-manager (who could always delete the draft), or its creator
    (rejecting your own draft = withdrawing it)."""
    return (_can_approve_doc(doc, caller, db)
            or caller.get("role") == "shift-manager" or _staff_admin(db, caller)
            or _is_doc_creator(doc, caller))


def _doc_reject_via_grant(doc: HrDocument, caller: dict, db: Session) -> bool:
    """_doc_via_grant for the wider reject/withdraw authority: rejecting your
    own draft or acting as admin/shift-manager is native, so only a pure
    grantee trips the warning."""
    return (_granted_over_doc(doc, caller, db)
            and not _native_can_approve_doc(doc, caller, db)
            and caller.get("role") not in ("admin", "shift-manager")
            and not _is_doc_creator(doc, caller))


@router.post("/documents/{doc_id}/approve")
def approve_document(doc_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    doc = _scope_documents(_real_docs(db), caller, db).filter(HrDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if not _can_approve_doc(doc, caller, db):
        raise HTTPException(status_code=403, detail="Not authorised to post this document")
    if doc.status == "approved":
        # Idempotent, and deliberately silent: _approve_doc would return without
        # touching anything, so a second press must not re-DM the parties, warn
        # about a grant use that changed nothing, or re-stamp the inline admin
        # card with the name of someone who did not approve it.
        return {"ok": True, "status": doc.status}
    via_grant = _doc_via_grant(doc, caller, db)
    _approve_doc(doc, caller, db)
    if doc.doc_type == "people_exchange":
        _notify_exchange(db, doc, "approved", int(caller["sub"]))
    log = _doc_log_fields(doc, [("status", "draft", "approved")])
    db.commit()
    action_log.enrich(**log)
    alert_grant_use(db, caller, CAP_DOCUMENTS_APPROVE, "document.approved",
                    details=_doc_alert_details(db, doc),
                    changes=[("status", tv("v.draft"), tv("v.approved"))],
                    native=not via_grant)
    try:
        from app.approvals import edit_admin_notices
        edit_admin_notices("hr_document", str(doc_id), "approved", caller.get("full_name", ""))
    except Exception:
        pass
    return {"ok": True, "status": doc.status}


@router.post("/documents/{doc_id}/reject")
def reject_document(doc_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    """Reject a pending (draft) document — the webapp counterpart of the
    Telegram ❌ button. The record stays visible with a rejected status."""
    doc = _scope_documents(_real_docs(db), caller, db).filter(HrDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if not _may_reject_doc(doc, caller, db):
        raise HTTPException(status_code=403, detail="Not authorised to reject this document")
    via_grant = _doc_reject_via_grant(doc, caller, db)
    _reject_document(doc, caller, db)
    log = _doc_log_fields(doc, [("status", "draft", "rejected")])
    db.commit()
    action_log.enrich(**log)
    alert_grant_use(db, caller, CAP_DOCUMENTS_APPROVE, "document.rejected",
                    details=_doc_alert_details(db, doc),
                    changes=[("status", tv("v.draft"), tv("v.rejected"))],
                    native=not via_grant)
    try:
        from app.approvals import edit_admin_notices
        edit_admin_notices("hr_document", str(doc_id), "rejected", caller.get("full_name", ""))
    except Exception:
        pass
    return {"ok": True, "status": doc.status}


@router.post("/documents/{doc_id}/cancel")
def cancel_document(doc_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    doc = _scope_documents(_real_docs(db), caller, db).filter(HrDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if not _can_approve_doc(doc, caller, db):
        raise HTTPException(status_code=403, detail="Not authorised to un-post this document")
    if doc.status != "approved":
        # Nothing to un-post — idempotent and silent, as on the approve side.
        return {"ok": True, "status": doc.status}
    via_grant = _doc_via_grant(doc, caller, db)
    _cancel_doc(doc, caller, db)
    if doc.doc_type == "people_exchange":
        _notify_exchange(db, doc, "cancelled", int(caller["sub"]))
    log = _doc_log_fields(doc, [("status", "approved", "draft")])
    db.commit()
    action_log.enrich(**log)
    alert_grant_use(db, caller, CAP_DOCUMENTS_APPROVE, "document.cancelled",
                    details=_doc_alert_details(db, doc),
                    changes=[("status", tv("v.approved"), tv("v.draft"))],
                    native=not via_grant)
    return {"ok": True, "status": doc.status}


@router.post("/documents/{doc_id}/delete")
def delete_document(doc_id: int, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    doc = _scope_documents(_real_docs(db), caller, db).filter(HrDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    is_creator = _is_doc_creator(doc, caller)
    # Details snapshot BEFORE the delete below: expired attributes of a deleted
    # row can't be read back after commit.
    grant_alert = None   # (details, changes) when a grant authorized this
    # Approved docs may only be removed by an approver (reverts effects first).
    if doc.status == "approved":
        if not _can_approve_doc(doc, caller, db):
            raise HTTPException(status_code=403, detail="Approved documents can only be deleted by an approver")
        if _doc_via_grant(doc, caller, db):
            grant_alert = (_doc_alert_details(db, doc),
                           [("status", tv("v.approved"), None)])
        _revert_doc_effects(db, doc)
    elif doc.status == "draft":
        # Deleting a pending draft IS its rejection — keep the record instead of
        # erasing it, same as the Telegram ❌ button. Clears the admins' buttons.
        if not _may_reject_doc(doc, caller, db):
            raise HTTPException(status_code=403, detail="Not allowed to reject this document")
        via_grant = _doc_reject_via_grant(doc, caller, db)
        _reject_document(doc, caller, db)
        log = _doc_log_fields(doc, [("status", "draft", "rejected")])
        db.commit()
        # Deleting a DRAFT rejects it — the register must say what happened,
        # not what the button was called.
        action_log.enrich(action="document.rejected", **log)
        alert_grant_use(db, caller, CAP_DOCUMENTS_APPROVE, "document.rejected",
                        details=_doc_alert_details(db, doc),
                        changes=[("status", tv("v.draft"), tv("v.rejected"))],
                        native=not via_grant)
        try:
            from app.approvals import edit_admin_notices
            edit_admin_notices("hr_document", str(doc_id), "rejected", caller.get("full_name", ""))
        except Exception:
            pass
        return {"ok": True, "status": doc.status}
    elif (caller.get("role") != "shift-manager" and not _staff_admin(db, caller)
          and not is_creator):
        raise HTTPException(status_code=403, detail="Not allowed to delete this document")

    log = _doc_log_fields(doc, [("status", doc.status, None)])
    db.delete(doc)
    db.commit()
    action_log.enrich(**log)
    if grant_alert:
        alert_grant_use(db, caller, CAP_DOCUMENTS_APPROVE, "document.deleted",
                        details=grant_alert[0], changes=grant_alert[1],
                        native=False)
    return {"ok": True}


# ── Bulk toolbar (Провести / Отменить / Удалить on many) ─────────────────────────

class DocBulkBody(BaseModel):
    ids:    List[int]
    # approve | reject | cancel | delete.
    #   reject — refuse a PENDING request; the record stays, marked rejected.
    #   delete — erase the record for good (an approved one is reverted first).
    # They are two acts and the toolbar names them separately, so neither has to
    # stand in for the other. "delete" keeps its historical draft→reject branch
    # for a browser tab still open on a bundle that had only three buttons.
    action: str


@router.post("/documents/bulk")
def bulk_documents(body: DocBulkBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    docs = _scope_documents(_real_docs(db), caller, db) \
        .filter(HrDocument.id.in_(body.ids)).all()
    adm = _staff_admin(db, caller)

    done = 0
    resolved: list[tuple[int, str]] = []   # (doc_id, outcome) for admin-message cross-edit
    # (label, old, new) per grant-authorized doc — ONE aggregated warning DM
    # after the commit instead of one per document. Built before mutation, so
    # deleted rows are still readable.
    grant_rows: list[tuple] = []
    # Exchange notifications are fired AFTER the commit, never inside the loop.
    # A Telegram DM is not transactional: sent mid-transaction it survives a
    # rollback, so a batch that fails half-way notifies people about approvals
    # that never happened — and does it again on every retry.
    pending_notify: list[tuple] = []
    refused: list[dict] = []

    def _grant_row(doc, old_key, new_key):
        if _doc_via_grant(doc, caller, db):
            grant_rows.append((f"#{doc.id} · {unit_name(db, doc.manager_id)} · {doc.date}",
                               tv(old_key), tv(new_key) if new_key else None))

    for doc in docs:
        # Approval authority is per-document (e.g. a receiving supervisor may
        # post their own incoming exchange but not someone else's role change).
        if body.action == "approve":
            # Only a DRAFT can be posted. An already-approved document is a
            # silent no-op inside _approve_doc, so everything below it would
            # record an approval that never happened — the exchange DM most of
            # all, which is what turned one «Провести» over a select-all (the
            # header checkbox takes every visible row, posted ones included)
            # into a fresh announcement of the whole day's exchanges to every
            # admin. Rejected documents cannot be posted at all.
            if doc.status != "draft" or not _can_approve_doc(doc, caller, db):
                continue
            try:
                _approve_doc(doc, caller, db)
            except (StaleDocument, ExchangeTargetNoData) as exc:
                # One un-postable document must not abort the batch. Raising here
                # rolled the WHOLE transaction back — so nothing was saved, while
                # every Telegram DM already sent for the documents processed
                # before it had gone out for real, and each retry re-sent them.
                refused.append({
                    "doc_id": doc.id,
                    "date":   doc.date.isoformat() if doc.date else None,
                    "reason": exc.detail.get("code") if isinstance(exc.detail, dict) else "refused",
                })
                continue
            # Recorded only once the approval actually stuck.
            _grant_row(doc, "v.draft", "v.approved")
            pending_notify.append((doc, "approved"))
            resolved.append((doc.id, "approved"))
        elif body.action == "reject":
            # Refusing a PENDING request. Same core as the row button and the
            # bot's ❌, so one refusal means one thing everywhere: the row is
            # marked rejected and KEPT (the 2026-07-11 rule), never erased.
            if doc.status != "draft" or not _may_reject_doc(doc, caller, db):
                continue
            if _doc_reject_via_grant(doc, caller, db):
                grant_rows.append((f"#{doc.id} · {unit_name(db, doc.manager_id)} · {doc.date}",
                                   tv("v.draft"), tv("v.rejected")))
            _reject_document(doc, caller, db)
            resolved.append((doc.id, "rejected"))
        elif body.action == "cancel":
            # Mirror of the approve branch: only an APPROVED document can be
            # un-posted. _cancel_doc no-ops on a draft, so without this a
            # select-all «Отменить» announces the cancellation of exchanges
            # that were never posted.
            if doc.status != "approved" or not _can_approve_doc(doc, caller, db):
                continue
            _grant_row(doc, "v.approved", "v.draft")
            _cancel_doc(doc, caller, db)
            if doc.doc_type == "people_exchange":
                pending_notify.append((doc, "cancelled"))
        elif body.action == "delete":
            is_creator = _is_doc_creator(doc, caller)
            if doc.status == "approved":
                if not _can_approve_doc(doc, caller, db):
                    continue
                _grant_row(doc, "v.approved", None)
                _revert_doc_effects(db, doc)
                db.delete(doc)
            elif doc.status == "draft":
                # Deleting a pending draft IS its rejection — keep the record
                # instead of erasing it, same as the Telegram ❌ button.
                if not _may_reject_doc(doc, caller, db):
                    continue
                if _doc_reject_via_grant(doc, caller, db):
                    grant_rows.append((f"#{doc.id} · {unit_name(db, doc.manager_id)} · {doc.date}",
                                       tv("v.draft"), tv("v.rejected")))
                _reject_document(doc, caller, db)
                resolved.append((doc.id, "rejected"))
            else:  # rejected — permanent cleanup of the record
                if (caller.get("role") != "shift-manager" and not adm
                        and not is_creator):
                    continue
                db.delete(doc)
        else:
            raise HTTPException(status_code=400, detail="Unknown action")
        done += 1

    db.commit()

    # Now that the batch is durable, tell people about it. Best-effort: a
    # Telegram hiccup must never undo approvals that are already saved.
    for doc, event in pending_notify:
        if doc.doc_type != "people_exchange":
            continue
        try:
            _notify_exchange(db, doc, event, int(caller["sub"]))
        except Exception:
            logger.exception("bulk %s: notification failed for doc %s", body.action, doc.id)
    if pending_notify:
        try:
            db.commit()
        except Exception:
            db.rollback()
            logger.exception("bulk %s: could not persist notifications", body.action)

    if grant_rows:
        alert_grant_use(db, caller, CAP_DOCUMENTS_APPROVE, "document.bulk",
                        details=[("count", len(grant_rows))],
                        changes=grant_rows, native=False)
    # ONE row for the whole toolbar press, naming the operation and the count —
    # never one per document.
    action_log.enrich(
        target_kind="batch",
        target_id=",".join(str(i) for i in body.ids[:20]),
        details=[("mode", body.action), ("count", done),
                 ("skipped", max(len(body.ids) - done, 0))],
    )
    if resolved:
        try:
            from app.approvals import edit_admin_notices
            name = caller.get("full_name", "")
            for doc_id, outcome in resolved:
                edit_admin_notices("hr_document", str(doc_id), outcome, name)
        except Exception:
            pass
    return {"ok": True, "affected": done, "refused": refused}


# ══════════════════════════════════════════════════════════════════════════════
#  DAY CLOSE — supervisors close their own day (no admin approval needed).
#  Existence of a DayApproval row = day CLOSED. The day becomes CONFIRMED once
#  every request for that date is processed (approved or rejected). Only
#  confirmed (manager, date) pairs are calculated/shown anywhere on dashboards.
#  Only an admin can re-open a closed day (deletes the row → back to OPEN).
# ══════════════════════════════════════════════════════════════════════════════

def _staff_sees_all(db: Session, caller) -> bool:
    """True when a personal page grant lifts this caller's unit pin on the
    staff/daily reads.

    Both pages share these endpoints, so either grant at "all" counts — the
    scope means "reads every unit's day", and which of the two pages the person
    was handed doesn't change what that sentence promises."""
    return (page_scope_is_all(db, caller, "staff")
            or page_scope_is_all(db, caller, "daily"))


def _staff_admin(db: Session, caller) -> bool:
    """An admin, or a holder of «everything an admin does» on /staff or /daily
    (``page.admin.*``, 2026-11-19). Either page counts, as in `_staff_sees_all`:
    both call these endpoints. The doors with a dedicated grant of their own
    (attendance edit/delete, day reopen, documents / requests approve) keep
    asking THAT grant, not this one."""
    return page_admin(db, caller, "staff")   # /daily runs on the same endpoints


def _visible_manager_ids(db: Session, caller) -> Optional[List[int]]:
    """Manager ids a caller may see/approve. None = all (admin).

    A personal staff/daily page grant at "all" is admin reach by definition —
    the whole point of that scope is that this person reads every unit's day."""
    role    = caller.get("role")
    role_id = caller.get("role_id")
    # A top-manager pinned to one plant reads that plant's units (2026-11-26).
    plant = factory_scope.viewer_unit_ids(db, caller)
    if plant is not None:
        return plant
    if role == "admin" or _staff_sees_all(db, caller):
        return None
    if role == "supervisor":
        return [role_id] if role_id else []
    if role == "shift-manager":
        return shift_scope.unit_ids(db, role_id)
    return []


def _can_touch_manager(db: Session, caller, manager_id: int) -> bool:
    vis = _visible_manager_ids(db, caller)
    return vis is None or manager_id in vis


def _staff_target_manager(db: Session, caller, manager_id: Optional[int]) -> Optional[int]:
    """The unit a staff/daily READ targets.

    A supervisor is pinned to their own unit, so their pages never need to send
    manager_id — except when a staff/daily page grant at "all" widens them, in
    which case an explicitly requested unit wins and their own stays the
    default. ``_can_touch_manager`` still has the last word on the result."""
    if caller.get("role") == "supervisor" and not (
            manager_id and _staff_sees_all(db, caller)):
        return caller.get("role_id")
    return manager_id


@router.get("/approvals/calendar")
def approvals_calendar(
    year: int,
    month: int,
    manager_id: Optional[int] = None,
    caller=Depends(_require_staff),
    db: Session = Depends(get_db),
):
    """
    Per-day status for one manager across a calendar month:
      confirmed → day closed and all its requests processed
      closed    → day closed but requests still await review
      open      → the day has worker data but is not closed yet
      (absent)  → no worker data that day
    """
    manager_id = _staff_target_manager(db, caller, manager_id)
    if not manager_id:
        raise HTTPException(status_code=400, detail="manager_id required")
    if not _can_touch_manager(db, caller, manager_id):
        raise HTTPException(status_code=403, detail="Not allowed for this manager")

    start = date(year, month, 1)
    end   = date(year + (month == 12), (month % 12) + 1, 1)  # first day of next month

    # Dates with real worker data
    data_dates = {
        d for (d,) in db.query(distinct(Attendance.date)).filter(
            Attendance.manager_id == manager_id,
            Attendance.date >= start, Attendance.date < end,
            Attendance.worker_name.isnot(None),
            Attendance.worker_name.notin_(["", "nan", "NaN"]),
        ).all()
    }

    closures = db.query(DayApproval).filter(
        DayApproval.manager_id == manager_id,
        DayApproval.date >= start, DayApproval.date < end,
    ).all()
    closed_map = {a.date: a for a in closures}

    # Dates still blocked by unprocessed requests / draft documents
    pending_dates = {
        d for (d,) in db.query(distinct(EditRequest.date)).filter(
            EditRequest.manager_id == manager_id,
            EditRequest.date >= start, EditRequest.date < end,
            EditRequest.status == "pending",
        ).all()
    } | {
        # Only a REAL document blocks a day here — the twin of the same clause in
        # `services/day_state.pending_counts`. An unrecognised type must not hold
        # a day at «closed» on this calendar on the strength of a reader nobody
        # has written yet.
        d for (d,) in db.query(distinct(HrDocument.date)).filter(
            HrDocument.manager_id == manager_id,
            HrDocument.date >= start, HrDocument.date < end,
            HrDocument.status == "draft",
            HrDocument.doc_type.in_(_REAL_DOC_TYPES),
        ).all()
    }

    all_dates = data_dates | set(closed_map.keys())
    days = {}
    for d in sorted(all_dates):
        iso = d.isoformat()
        if d in closed_map:
            a = closed_map[d]
            days[iso] = {
                "status":    "closed" if d in pending_dates else "confirmed",
                "closed_by": a.approved_by_name,
                "closed_at": a.approved_at.isoformat() if a.approved_at else None,
            }
        else:
            days[iso] = {"status": "open"}

    mgr = db.query(Manager).filter_by(id=manager_id).first()
    return {
        "manager_id": manager_id,
        "manager_name": mgr.name if mgr else None,
        "year": year, "month": month,
        "days": days,
    }


@router.get("/approvals/day")
def approval_day(
    attend_date: str,
    manager_id: Optional[int] = None,
    caller=Depends(_require_staff),
    db: Session = Depends(get_db),
):
    """Day-close state for a single (manager, date) — used by the Daily/Staff pages."""
    manager_id = _staff_target_manager(db, caller, manager_id)
    if not manager_id:
        raise HTTPException(status_code=400, detail="manager_id required")
    if not _can_touch_manager(db, caller, manager_id):
        raise HTTPException(status_code=403, detail="Not allowed for this manager")
    try:
        d = date.fromisoformat(attend_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")

    state, closure, counts = day_state(db, manager_id, d)
    # What the close will REFUSE on, published before the press — the same
    # `_unplaced_workers` the endpoint enforces with, so the warning and the
    # refusal can never name different people.
    if closure is not None:
        unplaced = []
    elif live_day.is_live(d):
        # A live day has no attendance until its close: who has no cell is read
        # off the live day (the stored read — never a Verifix read here).
        from app.routers import staff_live
        unplaced = staff_live.live_unplaced(db, manager_id, d)
    else:
        unplaced = _unplaced_workers(db, manager_id, d)
    return {
        "manager_id":       manager_id,
        "date":             attend_date,
        "state":            state,   # open | closed | confirmed
        "closed":           closure is not None,
        "closed_by":        closure.approved_by_name if closure else None,
        "closed_at":        closure.approved_at.isoformat() if closure and closure.approved_at else None,
        "pending_requests": counts["pending_requests"] + counts["draft_docs"],
        "can_reopen":       _cap_covers_unit(caller, db, CAP_DAY_REOPEN, manager_id),
        "needs_cell":       len(unplaced),
        "needs_cell_names": [getattr(r, "worker_name", None) or (r.get("worker_name") if isinstance(r, dict) else None)
                             for r in unplaced[:20]],
        "live":             live_day.is_live(d),
        # Before the brigadir's clock their close is greyed out (`close_window`;
        # the live close refuses on the same answer).
        "close_lock":       None if closure is not None else close_window.lock(db, caller, manager_id, d),
    }


class ApprovalBody(BaseModel):
    manager_id: Optional[int] = None
    date: str


# ── Cell placement («Yacheykalar» tab on /staff) ──────────────────────────────
#
# Where a supervisor says WHICH CELL each of their people actually worked in.
# It exists because an accepted people-exchange no longer names a destination
# cell (2026-08-30): the sender was guessing about somebody else's shopfloor
# before the shift had run, so the worker now arrives on the SUPERVISOR and the
# supervisor places them here. `_unplaced_workers` is the gate that makes it
# unskippable, and it is the same predicate this tab clears.
#
# Everything is STAGED on the client and written by one PUT, the admin «Davomat»
# tab's model: a supervisor rearranging people should be able to change their
# mind before anything is real, and one write means one action-log row.


def _whole_day_hours(db: Session, pri: Attendance) -> Optional[float]:
    """The worker-day's hours with BOTH halves of a split counted.

    What an admin edit or delete must record as "before": the secondary is
    dropped with the primary and the undo recreates ONE unsplit row, so the
    primary's own `hours_worked` — h1 alone, once a split has been made — is
    only ever part of the answer, and restoring it would put the worker back
    with a fraction of their day and the rest existing nowhere.
    """
    if pri.hours_worked is None:
        return None
    sec = _split_secondary(db, pri)
    return float(pri.hours_worked) + (float(sec.hours_worked or 0) if sec is not None else 0.0)


def _snapshot_row(att: Attendance) -> dict:
    """The row as an exchange payload records it.

    ONE spelling, because it is taken at TWO moments: when the document is
    filed, and again at apply time if folding a cell split back changed the row
    underneath it. A second spelling is how those two snapshots would come to
    describe different shapes of the same worker-day.
    """
    return {
        "job_title":         att.job_title,
        "schedule":          att.schedule,
        "clock_in_out":      att.clock_in_out,
        "hours_worked":      float(att.hours_worked)      if att.hours_worked      is not None else None,
        "early_arrival_min": float(att.early_arrival_min) if att.early_arrival_min is not None else None,
        "effective_hours":   float(att.effective_hours)   if att.effective_hours   is not None else None,
    }


def _split_secondary(db: Session, pri: Attendance) -> Optional[Attendance]:
    """The SECOND half of a split, or None. Keyed on the primary's id."""
    return db.query(Attendance).filter(Attendance.split_of == pri.id).first()


def _split_moment(r: Attendance) -> Optional[str]:
    """The clock a split worker changed cell at, derived from their own row.

    The SECOND half starts at it; the FIRST half ends at it. A row that is
    neither half of a split has no such moment and answers None.
    """
    if getattr(r, "hc_weight", None) is None:
        return None
    c_o = (r.clock_in_out or "").strip()
    if "-" not in c_o:
        return None
    left, _, right = c_o.partition("-")
    return (left if r.split_of is not None else right).strip() or None


def _drop_split_secondary(db: Session, pri: Attendance) -> None:
    """Delete the second half when the PRIMARY row is being deleted.

    Not a merge: the worker-day is going away entirely, so there is nothing to
    fold the hours back into. Left behind, the orphan keeps its name, its hours
    and its fraction of a person in a cell whose worker the register says was
    removed — and `split_of` would point at an id that no longer exists, so
    nothing could ever find it again.
    """
    sec = _split_secondary(db, pri)
    if sec is not None:
        db.delete(sec)


def _merge_split_halves(db: Session, pri: Attendance) -> bool:
    """Fold a split worker back into ONE row. Returns True if a half was folded.

    THE one spelling of "undo a split", called from three very different places
    and for one reason: a split is a fact about a worker inside ONE unit, so the
    moment that worker's row leaves the unit — or stops existing — the halves
    must stop existing too. Miss it and the same worker-day is named on two
    units at once, each counting a FRACTION of them: the receiving unit holds
    0.6 of a person it has whole, and the sending unit holds 0.4 of a person it
    lent away, with nothing on any screen saying so.

    The halves were scaled to sum to the recorded hours and their clocks were
    cut "C-T" / "T-O", so both restore exactly without a stored copy of either —
    the same arithmetic `save_cell_placement`'s un-split runs.
    """
    sec = _split_secondary(db, pri)
    if sec is None:
        return False
    # The rejoined clock is CANONICAL "HH:MM-HH:MM": the split re-spelled both
    # ends through `_fmt_hhmm`, so a verifix original like "08:03 - 16:13 (7.46)"
    # comes back as "08:03-16:13". The times are identical and both spellings
    # parse, so nothing reads differently — but the trailing worked-hours
    # annotation does not survive a split→unsplit round trip, and `hours_worked`
    # is the authority for hours in any case.
    pri.hours_worked = float(pri.hours_worked or 0) + float(sec.hours_worked or 0)
    if pri.effective_hours is not None or sec.effective_hours is not None:
        pri.effective_hours = (float(pri.effective_hours or 0)
                               + float(sec.effective_hours or 0))
    pri.hc_weight    = None
    pri_start = (pri.clock_in_out or "").partition("-")[0]
    sec_end   = (sec.clock_in_out or "").rpartition("-")[2]
    if pri_start and sec_end:
        pri.clock_in_out = f"{pri_start}-{sec_end}"
    db.delete(sec)
    return True


def _split_hours(att: Attendance, hhmm: str):
    """Split one attendance row's hours at a wall-clock time → (h1, h2).

    Deliberately NOT `_compute_split`: that one answers a different question —
    how a day divides between two UNITS, with an early-arrival rule, a
    return/carve-out window and a minimum-hours test that can strip the worker's
    name off the smaller side. None of that applies inside one unit, where both
    halves stay named and stay on the same roster.

    The two halves are scaled to sum to EXACTLY `hours_worked`, so no unit total
    moves: the clock is only used for the RATIO. Returns None when the row
    carries no usable clock or the time falls outside it — the caller refuses
    rather than inventing a division.
    """
    total = float(att.hours_worked or 0)
    if total <= 0:
        return None
    # `_clock_bounds_min` / `_parse_hhmm` are the file's ONE clock parser and
    # already tolerate the verifix formats («07:49 - 17:04 (8.43)», '8-00',
    # '08.00'). A second spelling here is how the split and the transfer-time
    # arithmetic would start disagreeing about the same string.
    t = _parse_hhmm(hhmm)
    c, o = _clock_bounds_min(att.clock_in_out)
    if t is None or c is None or o is None:
        return None
    if o <= c:
        o += 1440                       # crossed midnight — the house rule
    if t <= c:
        t += 1440
    if not (c < t < o):
        return None
    frac = (t - c) / (o - c)
    h1 = round(total * frac, 4)
    h2 = round(total - h1, 4)
    if h1 <= 0 or h2 <= 0:
        return None
    return h1, h2


def _placement_cells(db: Session, manager_id: int, codes_in_use: set,
                     day: date) -> list:
    """The cells this supervisor may place somebody INTO.

    The unit's REGISTRY cells (cells.manager_id) unioned with whatever codes the
    day's rows already carry. The registry half is what lets an EMPTY cell be a
    destination — /api/staff/attendance derives its catalog from the codes
    present in today's rows, so on its own it can only ever offer a cell that
    already has somebody standing in it. The in-use half is what keeps a code
    the registry has never heard of visible instead of silently unplaceable:
    the two registers are allowed to disagree, in public.

    A registry cell archived before the day is no destination (`cell_archive`);
    a code somebody already stands in stays shown, archived or not.

    The registry half is the unit's cells ON the day (`cell_links`,
    2026-10-12): a cell moved to another brigadir since is still this unit's
    on the days before the move. With no cell's unit changed after the day it
    is the current column, as before.
    """
    from app.services import cell_archive, cell_links
    moved = cell_links.changed_since("manager_id", day)
    in_unit = Cell.manager_id == manager_id
    if moved:
        in_unit = or_(in_unit, Cell.id.in_(moved))
    clauses = [and_(in_unit, cell_archive.alive_clause(day))]
    if codes_in_use:
        clauses.append(Cell.verifix_code.in_(list(codes_in_use)))
    cells = db.query(Cell).filter(or_(*clauses)).all()
    if moved:
        # Only a cell whose unit changed after `day` is resolved; every other
        # cell answers by its column — the fast path's own answer.
        on = cell_links.map_on([c for c in cells if c.id in moved], "manager_id", day)
        cells = [c for c in cells
                 if on.get(c.id, c.manager_id) == manager_id or c.verifix_code in codes_in_use]
    return cells


def _lender_names(db: Session, manager_id: int, d: date) -> dict:
    """worker_name → the unit that LENT them here, off the approved exchange.

    Only for display: it answers "why is this person in my list at all", which
    is the first question a supervisor asks of a name they do not recognise.
    """
    out: dict = {}
    docs = db.query(HrDocument).filter(
        HrDocument.date == d,
        HrDocument.doc_type == "people_exchange",
        HrDocument.status == "approved",
    ).all()
    for doc in docs:
        payload = doc.payload or {}
        if payload.get("target_manager_id") != manager_id:
            continue
        sender = doc.supervisor_name or unit_name(db, doc.manager_id)
        for emp in payload.get("employees") or []:
            wn = (emp.get("worker_name") or "").strip()
            if wn:
                out[wn] = sender
    return out


@router.get("/cell-placement")
def cell_placement(attend_date: str, manager_id: Optional[int] = None,
                   caller=Depends(_require_staff), db: Session = Depends(get_db)):
    """The unit's day, grouped by cell, with the cell-less workers first."""
    manager_id = _staff_target_manager(db, caller, manager_id)
    if not manager_id:
        raise HTTPException(status_code=400, detail="manager_id required")
    if not _can_touch_manager(db, caller, manager_id):
        raise HTTPException(status_code=403, detail="Not allowed for this manager")
    try:
        d = date.fromisoformat(attend_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")

    from app.services.kpi_calculator import is_direct_role
    rows = db.query(Attendance).filter(
        Attendance.manager_id == manager_id,
        Attendance.date == d,
        Attendance.worker_name.isnot(None),
        Attendance.worker_name.notin_(["", "nan", "NaN"]),
    ).order_by(Attendance.worker_name).all()

    closed = db.query(DayApproval).filter_by(manager_id=manager_id, date=d).first()
    lenders = _lender_names(db, manager_id, d)

    def _hc(r) -> float:
        """This row's contribution to its cell's headcount N.

        The SAME rule `idle_source` and `kpi_calculator` now weigh a cell by:
        a split worker is named in both of their cells and is worth their share
        of a person in each, so the two halves add back to exactly 1.0 and no
        UNIT total moves. Printing a plain row count here instead would put a
        number on screen that no KPI agrees with.
        """
        if not is_direct_role(r.job_title, r.hours_worked, bool(r.is_supervisor)):
            return 0.0
        return 1.0 if r.hc_weight is None else float(r.hc_weight)

    def w_json(r):
        return {
            "id":            r.id,
            "worker_name":   r.worker_name,
            "job_title":     r.job_title or "",
            "hours":         float(r.hours_worked) if r.hours_worked is not None else 0.0,
            "clock_in_out":  r.clock_in_out or "",
            "counted":       is_direct_role(r.job_title, r.hours_worked, bool(r.is_supervisor)),
            "hc_weight":     float(r.hc_weight) if getattr(r, "hc_weight", None) is not None else None,
            "split_of":      getattr(r, "split_of", None),
            # WHEN the worker changed cell. Not stored: a saved split cut the
            # clocks "C-T" / "T-O", so T is the second half's own clock-in and
            # the first half's clock-out — deriving it keeps one source of truth
            # and survives an operator editing either clock afterwards.
            "split_at":      _split_moment(r),
            "from_unit":     lenders.get(r.worker_name),
        }

    by_code: dict = {}
    unplaced = []
    for r in rows:
        code = (r.verifix_code or "").strip()
        # The unit's own brigadir is cell-less by construction and no placement
        # can ever give them one — they are neither unplaced nor in a cell.
        if not code:
            if r.is_supervisor:
                continue
            unplaced.append(w_json(r))
        else:
            by_code.setdefault(code, []).append(r)

    cells_out = []
    for c in _placement_cells(db, manager_id, set(by_code), d):
        crows = by_code.pop(c.verifix_code, [])
        cells_out.append({
            "verifix_code": c.verifix_code,
            "cell_id":      c.id,
            "leader_name":  _cell_leader_name(db, c),
            "workers":      [w_json(r) for r in crows],
            "counted":      round(sum(_hc(r) for r in crows), 2),
            "total":        len(crows),
            "hours":        round(sum(float(r.hours_worked or 0) for r in crows), 1),
        })
    # A code on a row that the registry does not know — shown, never dropped.
    for code, crows in by_code.items():
        cells_out.append({
            "verifix_code": code, "cell_id": None, "leader_name": None,
            "workers":      [w_json(r) for r in crows],
            "counted":      round(sum(_hc(r) for r in crows), 2),
            "total":        len(crows),
            "hours":        round(sum(float(r.hours_worked or 0) for r in crows), 1),
        })
    cells_out.sort(key=lambda c: c["verifix_code"])

    mgr = db.query(Manager).filter_by(id=manager_id).first()
    return {
        "manager_id":   manager_id,
        "manager_name": mgr.name if mgr else "",
        "shift":        mgr.shift if mgr else None,
        "date":         attend_date,
        "day_closed":   closed is not None,
        # Before CELLS_REQUIRED_FROM every row is cell-less by construction, so
        # the whole roster lands in «Yacheykasiz» while the close gate ignores
        # the day entirely. Without this the tab would alarm about a block that
        # does not exist on any historical day an admin steps back to.
        "cells_required": d >= CELLS_REQUIRED_FROM,
        "can_edit":     closed is None and _can_edit_placement(db, caller, manager_id),
        "unplaced":     unplaced,
        "cells":        cells_out,
        "totals": {
            "cells":    len(cells_out),
            "workers":  len(rows),
            "counted":  sum(c["counted"] for c in cells_out),
            "hours":    round(sum(c["hours"] for c in cells_out), 1),
            "unplaced": len(unplaced),
        },
    }


def _cell_leader_name(db: Session, c: Cell) -> Optional[str]:
    """The cell's leader — the second fact a code is allowed to carry.
    A cell is its CODE; the workshop name is never printed (utils/cellName.js)."""
    if not c.leader_id:
        return None
    p = db.query(RoleProfile).filter_by(id=c.leader_id).first()
    # RoleProfile's display column is `name` — there is no `full_name` on this
    # model (that is the CALLER dict's key, from the JWT). Reading the wrong one
    # is an AttributeError, i.e. a 500 on every unit whose cells have a leader.
    return p.name if p else None


def _can_edit_placement(db: Session, caller: dict, manager_id: int) -> bool:
    """Who may WRITE a placement. Reading follows the page's ordinary scope, but
    writing is the unit's own business: a supervisor widened by a page grant can
    BROWSE another unit and must not rearrange its people — the same rule
    `canCreateHere` already applies to documents on this page."""
    if _staff_admin(db, caller):
        return True
    if caller.get("role") == "supervisor":
        return caller.get("role_id") == manager_id
    return False


class PlacementMove(BaseModel):
    attendance_id: int
    verifix_code:  str


class PlacementSplit(BaseModel):
    attendance_id: int
    verifix_code:  str          # the cell the FIRST half stays in
    second_code:   str          # the cell the second half moves to
    split_at:      str          # "HH:MM"


class PlacementBody(BaseModel):
    manager_id: Optional[int] = None
    date:       str
    moves:      List[PlacementMove]  = []
    splits:     List[PlacementSplit] = []
    unsplits:   List[int]            = []   # the SECONDARY row's id


@router.put("/cell-placement")
def save_cell_placement(body: PlacementBody, caller=Depends(_require_staff),
                        db: Session = Depends(get_db)):
    """Write a batch of placements, splits and un-splits for one unit-day."""
    manager_id = _staff_target_manager(db, caller, body.manager_id)
    if not manager_id:
        raise HTTPException(status_code=400, detail="manager_id required")
    if not _can_touch_manager(db, caller, manager_id):
        raise HTTPException(status_code=403, detail="Not allowed for this manager")
    if not _can_edit_placement(db, caller, manager_id):
        raise HTTPException(status_code=403, detail="Only this unit's supervisor or an admin may place workers")
    try:
        d = date.fromisoformat(body.date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")
    # A closed day is frozen like everything else on this page. 409 so the
    # client can tell "somebody closed it under me" from a validation refusal.
    if db.query(DayApproval).filter_by(manager_id=manager_id, date=d).first():
        raise HTTPException(status_code=409, detail="Day is already closed")

    # The SAME set the GET published as destinations, or the tab offers cells the
    # save refuses. `_placement_cells` can only return codes that have a Cell row,
    # so the in-use half must be unioned back in explicitly — that is exactly the
    # pseudo-cell the GET emits for a code the registry has never heard of.
    # Read BEFORE the loops run, so no rewritten verifix_code can widen it.
    in_use = {
        (c or "").strip()
        for (c,) in db.query(Attendance.verifix_code).filter(
            Attendance.manager_id == manager_id,
            Attendance.date == d,
            Attendance.verifix_code.isnot(None),
        ).distinct()
        if (c or "").strip()
    }
    valid_codes = {c.verifix_code for c in _placement_cells(db, manager_id, in_use, d)} | in_use

    def _own_row(att_id: int) -> Attendance:
        r = db.query(Attendance).filter_by(id=att_id).first()
        # Re-checked per row: an id is typeable, and the caller's authority is
        # over a UNIT-DAY, not over an arbitrary attendance row.
        if not r or r.manager_id != manager_id or r.date != d:
            raise HTTPException(status_code=404, detail="Worker row not found for this unit and date")
        return r

    def _check_code(code: str) -> str:
        code = (code or "").strip()
        if code not in valid_codes:
            raise HTTPException(status_code=400,
                                detail=f"«{code}» — bu brigadaning yacheykasi emas")
        return code

    moved = split_n = unsplit_n = 0

    # SessionLocal is autoflush=False, so a `db.delete(sec)` that has not been
    # flushed is still returned by the next query and re-mapped onto the same
    # instance — a repeated id would fold the same hours in again (5+3+3=11).
    for u in dict.fromkeys(body.unsplits):
        sec = _own_row(u)
        if sec.split_of is None:
            raise HTTPException(status_code=400, detail="That row is not the second half of a split")
        # The PRIMARY is resolved through the same ownership check as the
        # secondary, not by bare id. The two can be on different units — an
        # exchange moves the primary and (before the fold-back landed) could
        # leave the secondary behind — and this endpoint is reachable without
        # the UI, so an un-owned id would let one unit rewrite another unit's
        # hours and clock, on a day it may already have closed.
        pri = _own_row(sec.split_of)
        # `_merge_split_halves` is THE fold-back, shared with the exchange and
        # revert paths, so "undo a split" has one spelling and one arithmetic.
        _merge_split_halves(db, pri)
        unsplit_n += 1

    for m in body.moves:
        r = _own_row(m.attendance_id)
        r.verifix_code = _check_code(m.verifix_code)
        moved += 1

    for sp in body.splits:
        r = _own_row(sp.attendance_id)
        if r.split_of is not None:
            raise HTTPException(status_code=400, detail="Cannot split a half of an existing split")
        if db.query(Attendance).filter_by(split_of=r.id).first():
            raise HTTPException(status_code=400, detail="That worker is already split")
        first  = _check_code(sp.verifix_code)
        second = _check_code(sp.second_code)
        if first == second:
            raise HTTPException(status_code=400, detail="Ikkala yacheyka bir xil bo'lishi mumkin emas")
        parts = _split_hours(r, sp.split_at)
        if not parts:
            raise HTTPException(
                status_code=400,
                detail=f"{r.worker_name}: «{sp.split_at}» bu xodimning ish vaqtidan tashqarida")
        h1, h2 = parts
        total = h1 + h2
        eff = float(r.effective_hours) if r.effective_hours is not None else None
        # The verifix clock arrives in several shapes («07:49 - 17:04 (8.43)»),
        # so the two ends are re-canonicalised rather than sliced raw — a
        # half-clock reading "07:49 -13:00" would be printed at the operator.
        c_in, c_out = _clock_bounds_min(r.clock_in_out)
        start_s = _fmt_hhmm(c_in)  if c_in  is not None else ""
        end_s   = _fmt_hhmm(c_out) if c_out is not None else ""
        # The SECOND half is a new row carrying the same name — the worker is on
        # this supervisor's roster either way, so stripping the name off the
        # smaller side (what a cross-unit split does) would be a lie here. What
        # keeps the arithmetic honest instead is `hc_weight`: the two halves sum
        # to 1.0, so every per-cell N sees a fraction and every UNIT total is
        # unmoved.
        second_row = Attendance(
            manager_id        = manager_id,
            date              = d,
            worker_name       = r.worker_name,
            job_title         = r.job_title,
            schedule          = r.schedule,
            clock_in_out      = f"{sp.split_at}-{end_s}" if end_s else None,
            hours_worked      = h2,
            early_arrival_min = 0,          # early belongs to the first half
            effective_hours   = (round(eff - round(eff * (h1 / total), 4), 4)
                                 if eff is not None else None),
            verifix_code      = second,
            is_supervisor     = bool(r.is_supervisor),
            hc_weight         = round(1.0 - round(h1 / total, 6), 6),
            split_of          = r.id,
        )
        r.verifix_code    = first
        r.hours_worked    = h1
        # `effective_hours` (hours with early arrival netted out) is divided in
        # the same proportion, not blanked: it is what the загрузка reads where
        # it is set, so dropping it on a split would quietly change a cell's
        # load the moment somebody was placed. The two halves sum back to the
        # original exactly, like the hours they mirror.
        r.effective_hours = round(eff * (h1 / total), 4) if eff is not None else None
        r.hc_weight       = round(h1 / total, 6)
        if start_s:
            r.clock_in_out = f"{start_s}-{sp.split_at}"
        db.add(second_row)
        split_n += 1

    db.commit()

    left = _unplaced_workers(db, manager_id, d)
    action_log.enrich(
        target_kind="day", target_id=f"{manager_id}:{body.date}",
        unit_id=manager_id, unit_name=unit_name(db, manager_id), day=d,
        details=[("date", body.date), ("moved", moved), ("split", split_n),
                 ("unsplit", unsplit_n), ("still_unplaced", len(left))],
    )
    return {"ok": True, "moved": moved, "split": split_n,
            "unsplit": unsplit_n, "unplaced": len(left)}



# The day a worker's row first carried a cell («Код подразделения», the
# single-file «Davomat» upload — models.Attendance.verifix_code). EVERY row
# before it is cell-less by construction, and an admin can reopen any historical
# day from four surfaces, so without this floor re-opening one would make it
# permanently unclosable — on a platform with no shell.
CELLS_REQUIRED_FROM = date(2026, 8, 1)


def _unplaced_workers(db: Session, manager_id: int, d: date) -> list:
    """Named, counted workers in this unit-day who still have no cell.

    THE predicate behind the day-close gate and behind the «Yacheykalar» tab —
    one spelling, so the button that refuses and the page that clears the
    refusal can never disagree about who is missing.

    Three exclusions, each of which makes the gate unclearable if dropped:
      · `is_supervisor` — the unit's OWN brigadir is written cell-less on every
        re-projection (attendance_batch._cellless_by_manager) and no placement
        can ever give them one. Counting them locks every unit out forever.
      · nameless rows — the hours-only leftovers a transfer-time split writes
        (`worker_name IS NULL`). /api/staff/attendance folds them into
        `extra_hours` and the tab cannot show them, so nobody could name one
        into a cell.
      · rows that did not come — `CALC_ROWS_FILTER` already demands hours > 0.
        An absent worker belongs to no cell that day.

    An empty-string code counts as no cell: the parser writes `code or None`,
    but nothing forces that shape on every writer, and a stray "" would
    otherwise pass the gate while still counting towards no cell anywhere.
    """
    if d < CELLS_REQUIRED_FROM:
        return []
    from app.routers.workers import CALC_ROWS_FILTER
    rows = db.query(Attendance).filter(
        Attendance.manager_id == manager_id,
        Attendance.date == d,
        Attendance.worker_name.isnot(None),
        Attendance.worker_name.notin_(["", "nan", "NaN"]),
        CALC_ROWS_FILTER,
        or_(Attendance.verifix_code.is_(None), Attendance.verifix_code == ""),
    ).order_by(Attendance.worker_name).all()
    return rows


def _unplaced_detail(rows: list) -> str:
    """The 409 body, as a PLAIN STRING.

    `utils/api.js` rewrites any non-string `detail` (a dict without
    msg/message/detail becomes JSON.stringify), and both close dialogs render
    `detail` only when `typeof d === "string"` — so a structured refusal arrives
    as the generic "save failed" with the reason stripped off, which is the one
    outcome a hard gate must never produce. Capped at five names because
    ConfirmDialog's card has no max-height and no scroll: an uncapped list
    pushes the buttons off-screen and the operator can neither read the reason
    nor dismiss the dialog.
    """
    names = [r.worker_name for r in rows[:5]]
    more  = len(rows) - len(names)
    tail  = f" +{more}" if more > 0 else ""
    return (f"{len(rows)} ta xodim yacheykaga biriktirilmagan: "
            f"{', '.join(names)}{tail}. "
            f"«Yacheykalar» bo'limida ularni joylashtiring.")


@router.post("/daily/close")
def close_day(body: ApprovalBody, caller=Depends(_require_staff), db: Session = Depends(get_db)):
    """
    Supervisor closes their own day (final — no approval needed), or an admin
    closes a day on behalf of a supervisor (manager_id required in the body;
    the supervisor gets notified). After closing, the supervisor can no longer
    submit changes for this date. Data appears on dashboards once every request
    for the date is processed (the day becomes 'confirmed').
    """
    role = caller.get("role")
    adm = _staff_admin(db, caller)
    if role == "supervisor" and not (adm and body.manager_id):
        manager_id = caller.get("role_id")
        if not manager_id:
            raise HTTPException(status_code=400, detail="Supervisor has no assigned manager")
    elif adm:
        manager_id = body.manager_id
        if not manager_id:
            raise HTTPException(status_code=400, detail="manager_id required")
    else:
        raise HTTPException(status_code=403, detail="Only supervisors or admins can close a day")
    try:
        d = date.fromisoformat(body.date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")
    # A LIVE day (live_day.LIVE_FROM on) is closed by the live door — the gates,
    # the fresh read and the copy into attendance live there. Every door that
    # closes a day (/staff, Kunlik) reaches it through here.
    if live_day.is_live(d):
        from app.routers import staff_live
        return staff_live.close_day(staff_live.ApprovalBody(manager_id=body.manager_id, date=body.date),
                                    db=db, caller=caller)
    if d > _plant_today():
        raise HTTPException(status_code=400, detail="Cannot close a future date")

    if db.query(DayApproval).filter_by(manager_id=manager_id, date=d).first():
        raise HTTPException(status_code=409, detail="Day is already closed")

    # A worker with no cell is a worker whose hours belong to no cell's load and
    # to no cell's headcount — Σ(Nᵢ·Tᵢ)/ΣNᵢ simply never sees them. Since
    # 2026-08-30 an accepted people-exchange lands its workers on the SUPERVISOR
    # rather than on a cell, so this is the step that makes the receiving
    # supervisor say where they actually worked, while the day is still fresh in
    # their head. HARD, and for an admin closing on behalf too: an override
    # would be used, and the number it protects is one nobody can reconstruct
    # afterwards.
    unplaced = _unplaced_workers(db, manager_id, d)
    if unplaced:
        # enrich() BEFORE the raise — the middleware has already opened an
        # `attendance.day_closed` row for this request and will stamp it
        # 'refused'; without this it names no reason at all.
        action_log.enrich(
            target_kind="day", target_id=f"{manager_id}:{body.date}",
            unit_id=manager_id, unit_name=unit_name(db, manager_id), day=d,
            details=[("date", body.date), ("blocked", "cells_missing"),
                     ("workers", len(unplaced))],
        )
        raise HTTPException(status_code=409, detail=_unplaced_detail(unplaced))

    # Per-cell ojidaniya never blocks a close (from 2026-08-22): a leader's entry
    # counts the moment it is saved, so nothing on /idle-cell can be pending.
    # The close dialog asks the brigadir whether they have looked at what their
    # leaders entered (`GET /api/idle-cell/day-summary`) — a question, not a
    # gate — and the day's lock then freezes those rows with everything else.

    closer_name = caller.get("full_name", "")
    db.add(DayApproval(
        manager_id=manager_id,
        date=d,
        approved_by_telegram_id=int(caller["sub"]),
        approved_by_name=closer_name,
        approved_at=datetime.now(timezone.utc),
    ))
    _notify_all_parties(
        db, manager_id,
        "day_closed",
        {"closer_name": closer_name, "date": body.date},
        ntype="info",
        actor_tg_id=int(caller["sub"]),
        # closed on the brigadir's behalf → they hear about it
        include_supervisor=not (role == "supervisor" and manager_id == caller.get("role_id")),
        subject=("unit_day", f"{manager_id}:{str(body.date)[:10]}"),
    )
    db.commit()

    state, _, counts = day_state(db, manager_id, d)
    left = counts["pending_requests"] + counts["draft_docs"]
    action_log.enrich(
        target_kind="day", target_id=f"{manager_id}:{body.date}",
        unit_id=manager_id, unit_name=unit_name(db, manager_id), day=d,
        details=[("date", body.date), ("state", state)]
                + ([("pending", left)] if left else []),
        changes=[("status", "open", "closed")],
    )
    return {
        "ok": True, "state": state, "manager_id": manager_id, "date": body.date,
        "pending_requests": counts["pending_requests"] + counts["draft_docs"],
    }


@router.post("/approvals/reopen")
def reopen_day(body: ApprovalBody, caller=Depends(_get_caller), db: Session = Depends(get_db)):
    # `_get_caller`, not `_require_staff`: the check below IS the door (a reopen
    # grant implies /staff), and the attendance admin tab reopens through here.
    if not body.manager_id:
        raise HTTPException(status_code=400, detail="manager_id required")
    if not (_cap_covers_unit(caller, db, CAP_DAY_REOPEN, body.manager_id)
            or is_admin_or(db, caller, tab_cap("attendance"))):
        raise HTTPException(status_code=403, detail="Only an admin can re-open a closed day")
    try:
        d = date.fromisoformat(body.date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format")
    # A live day's close is the live close + its copy: the reopen takes both
    # back (/production, /idle-cell and the admin tab reopen through here).
    if live_day.is_live(d):
        from app.routers import staff_live
        return staff_live.reopen_day(staff_live.ApprovalBody(manager_id=body.manager_id, date=body.date),
                                     db=db, caller=caller)

    existing = db.query(DayApproval).filter_by(manager_id=body.manager_id, date=d).first()
    if existing:
        # Snapshot before the delete: the row that says who closed this day is
        # about to be gone, and the register becomes its only remaining trace.
        closer = existing.approved_by_name
        db.delete(existing)
        _notify_all_parties(
            db, body.manager_id,
            "day_reopened",
            {"reopener_name": caller.get("full_name", "admin"), "date": body.date},
            ntype="warning",
            actor_tg_id=int(caller["sub"]),
            include_supervisor=True,
            subject=("unit_day", f"{body.manager_id}:{str(body.date)[:10]}"),
        )
        db.commit()
        unit = unit_name(db, body.manager_id)
        alert_grant_use(db, caller, CAP_DAY_REOPEN, "day.reopened",
                        details=[("unit", unit), ("date", body.date)])
        action_log.enrich(
            target_kind="day", target_id=f"{body.manager_id}:{body.date}",
            unit_id=body.manager_id, unit_name=unit, day=d,
            details=[("unit", unit), ("date", body.date),
                     ("closed_by", closer or "—")],
            changes=[("status", "closed", "open")],
        )
    return {"ok": True, "state": "open", "manager_id": body.manager_id, "date": body.date}


@router.get("/approvals/cells")
def approved_cells(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    _: dict = Depends(require_page("zagruzka", "staff", "daily")),
):
    """
    Open endpoint (mirrors /api/heatmap): the CONFIRMED (manager_id, date)
    pairs in a range — closed days with no unprocessed requests left. The
    dashboard treats everything else as having no data. Returns ISO dates.
    """
    def _parse(s, fallback):
        try:
            return date.fromisoformat(s) if s else fallback
        except ValueError:
            return fallback

    d_from = _parse(date_from, date(2000, 1, 1))
    d_to   = _parse(date_to,   date(2100, 1, 1))
    pairs  = confirmed_pairs(db, d_from, d_to)
    return {"cells": [{"manager_id": mid, "date": d.isoformat()} for mid, d in sorted(pairs)]}
