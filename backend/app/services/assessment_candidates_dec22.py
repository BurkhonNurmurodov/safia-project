"""⚠ TEMPORARY (2026-12-22) — December's candidates, from the operator's file
«Лидер_номзод_Декабрь.xlsx»: its sheet «Лидер номзод» (34 rows, two people
written twice → 32) and «Бригадир номзод» (3). (name, org unit) as written.
Run once by `startup.import_december_candidates`; delete with it."""
from __future__ import annotations

from typing import Optional

from app.models import Assessment, AssessmentCandidate, TurnoverPerson
from app.services import assessment as rules
from app.services import people
from app.services import turnover as tv

FLAG = "assessment_candidates_dec22"
SOURCE = "Лидер_номзод_Декабрь.xlsx"

LEADERS = (
    ("HAYDAROV DIYORBEK ILXOMJON O'G'LI", "4311 Оф.Тортов.глаз"),
    ("TOJIBOYEV ABDURAHMON ABDUVOHID O'G'LI", "4315 Оф.Тортов.смаз5"),
    ("XAMIDULLAYEV JASUR AXROL O'G'LI", "4312 Оф.Тортов.крем"),
    ("ХAMIDOV RAMAZONBEK SHAKIRJON UG'LI", "7231 Медовые коржи"),
    ("BURIBOYEV SHOXZOD RUSLANOVICH", "0921 Внутренний отдел снабжения"),
    ("NURULLAYEV SHAXZOD FARXOD O'G'LI", "6811 Замес бисквитов"),
    ("NORMANOV XURSHIDBEK MUSADDIN O'G'LI", "7214 Медовые декор"),
    ("NORMURODOV BAXROM MAXMUDJON O'G'LI", "8920 Цех Выпекания"),
    ("XAMDAMOV JASURBEK DONIYOR O'G'LI", "1511 Холодильная камера 1 смена"),
    ("MAJIDOV OZODJON XAMID O'G'LI", "7331 Безе"),
    ("UMAROV SUNNAT FAXRIDDIN O'G'LI", "0112 Склад сырья - 1 смена"),
    ("TO'RAQULOV ZUHRIDDIN HUSNIDDIN O'G'LI", "7323 Пф.Мел.изд.эклер"),
    ("TURAPOVA MUXAYYO ABBOSOVNA", "2321 Оф.Мел.Изд.Экл1"),
    ("SA'DINOV DONIYOR QAHHOR O'G'LI", "4123 Заг.прям.Тортов3"),
    ("RAJABOV SODIQ ULUQBERDI O'G'LI", "4221 Цех Приг. кремов"),
    ("RAXIMBAYEV ABDULAZIZ YERALIYEVICH", "7221 Медовые коржи"),
    ("ABDUGANIYEVA GULNORA TOXIR QIZI", "6913 Твор.цех цветы"),
    ("MUXAMEDOVA NASIBA NISHANOVNA", "2612 Спец. Тортов.оф"),
    ("ABDUJAMILOV BAXTIYOR ABDUJABBOR O'G'LI", "1612 Холодные яблоки"),
    ("HIKMATILLAYEVA ZUXRA ABDUVOSIQ QIZI", "1611 Холодная ягода"),
    ("XOLIYOROVA ZUXRA ERKINOVNA", "1611 Холодная ягода"),
    ("ZOKIROV ANVARJON ALISHER O'G'LI", "Отдел разработки"),
    ("O'ROZOV FAZLIDDIN TOJIYEVICH", "1612 Холодные яблоки"),
    ("ISMATULLAYEV DILSHODBEK ISTAMJON O'G'LI", "9423 Сдоба1"),
    ("SHERMUXAMEDOV SHODIYOR ASROR O'G'LI", "8421 Цех просеивания"),
    ("ESHMURATOV GAYRAT MURTAZAYEVICH", "8411 Цех Просеивания"),
    ("JUMAMURODOVA DURDONA OTABEK QIZI", "8210 Заг. мини самса1"),
    ("KENJAYEVA DINORA SOBIR QIZI", "8222 Цех.пол.фаб.ПФ"),
    ("ESHQUVATOVA MARJONA ZOKIR QIZI", "8613 Кухня блинчик"),
    ("ABDURAIMOV SANJAR TO'LQIN O'G'LI", "8610 Заг.Чак чак"),
    ("YODGAROVA NODIRA NORMAXMATOVNA", "9412 Пекарня1"),
    ("BERDIYAROVA GULBODOM SAPAROVNA", "9412 Пекарня1"),
)

SUPERVISORS = (
    ("NIYOZOV IZZATILLA XIKMATULLA O'G'LI", "9412 Пекарня1"),
    ("SALOMOV ELYORJON SHUHRATOVICH", "2531 Горячий цех"),
    ("OCHILOV MURODALI G'AYRAT O'G'LI", "4123 Заг.прям.Тортов3"),
)


def _pick(found: list, unit: str):
    """The one worker of that name; namesakes are told apart by the unit."""
    if len(found) > 1:
        code = tv.code_key(tv.unit_code(None, unit))
        found = [p for p in found if (
            tv.code_key(tv.unit_code(p.code, p.unit_name)) == code if code
            else (p.unit_name or "").strip() == unit)]
    return found[0] if len(found) == 1 else None


def run(db) -> Optional[dict]:
    """Open the sittings on `db` (the caller commits). None = the directory has
    not been read yet, nothing done."""
    from app.routers.assessment import _draw_into
    by_name: dict = {}
    for p in db.query(TurnoverPerson).filter(TurnoverPerson.status == "W").all():
        by_name.setdefault(people.fold_name(p.name), []).append(p)
    if not by_name:
        return None
    out = {"added": 0, "leader": 0, "supervisor": 0, "skipped": []}
    for position, rows in (("leader", LEADERS), ("supervisor", SUPERVISORS)):
        assert position in rules.POSITIONS
        for name, unit in rows:
            p = _pick(by_name.get(people.fold_name(name), []), unit)
            if p is None:
                out["skipped"].append(name)
                continue
            c = db.query(AssessmentCandidate).filter(AssessmentCandidate.employee_id == p.employee_id).first()
            if c is None:
                c = AssessmentCandidate(employee_id=p.employee_id, full_name=p.name, created_by=SOURCE)
                db.add(c)
            c.full_name, c.job, c.unit_name, c.cell_code = p.name, p.job, p.unit_name, p.code
            db.flush()
            if db.query(Assessment.id).filter(Assessment.candidate_id == c.id, Assessment.status == "open",
                                              Assessment.position == position).first():
                continue
            a = Assessment(candidate_id=c.id, position=position, held_on=None, created_by=SOURCE)
            db.add(a)
            db.flush()
            _draw_into(db, a)
            out["added"] += 1
            out[position] += 1
    return out
