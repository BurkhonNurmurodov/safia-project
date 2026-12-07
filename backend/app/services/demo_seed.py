"""The demo world's invented rows (services/demo_world.py builds the schema and
calls `seed`; docs/demo-brigadir.md is the record).

Runs ONLY inside a demo process, on a session whose every connection reads the
`demo` schema, right after the schema was created empty — so every row here is
new, and nothing here can reach `public`. Everything is dated from the day it
runs (`World.today`), so «yesterday» and «the last 14 days» read right on any
recording day; a fixed seed (`random.Random(SEED)`) makes two rebuilds alike.

Every name is invented and was checked against the people of the real plants
(30 Nov 2026): no person, cell code or product here is a real one.

`seed` makes the CORE — the plant, the brigadir's unit and login, four cells
with their leaders, the catalogue of four teams and their workers — and hands
it to the page seeds (`PAGE_SEEDS`), each filling what its pages read.
"""
from __future__ import annotations

import importlib
import os
import random
from dataclasses import dataclass, field
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app import demo_mode
from app.models import Cell, Factory, Manager, PPProduct, PPWorkCenter, RoleProfile, WebCredential

SEED = 20261130
# The closed days run from the 1st of LAST month up to yesterday (30–61 days),
# so the month a page opens on is full from its first column, and so is the one
# before it — a 14-day world left every month view half empty (2026-11-30).
def past_days(today: date) -> list[date]:
    start = (today.replace(day=1) - timedelta(days=1)).replace(day=1)
    return [start + timedelta(days=i) for i in range((today - start).days)]

PLANT = {"code": "Demo", "name_uz": "Namuna zavodi", "name_uz_cyrl": "Намуна заводи",
         "name_ru": "Демо завод", "name_en": "Demo plant", "sort_order": 0}
UNIT_NAME = "Fayzullayeva Mohira"
SHIFT_MANAGER = "Mavlonov Sanjar"

# (cell code, work centre, workshop, leader, [(product, seconds per piece)], job)
TEAMS = (
    ("4301", "A4301", "Торты", "Rahimov Jasur", "Кондитер", (
        ("Наполеон торт 1,2 кг", 95), ("Медовик торт 1 кг", 88),
        ("Чизкейк классический", 70), ("Торт Птичье молоко", 110),
        ("Торт Красный бархат", 120), ("Рулет бисквитный шоколадный", 45))),
    ("4302", "A4302", "Пирожные", "Tursunova Malika", "Кондитер", (
        ("Эклер ванильный", 18), ("Пирожное Картошка", 12),
        ("Корзиночка с кремом", 22), ("Тирамису в стакане", 25),
        ("Макарон ассорти", 15), ("Пирожное Муравейник", 20))),
    ("4303", "A4303", "Выпечка", "Ergashev Bekzod", "Кондитер", (
        ("Круассан с шоколадом", 14), ("Самса слоёная с мясом", 16),
        ("Булочка с корицей", 11), ("Пирожок с картошкой", 9),
        ("Хачапури по-аджарски", 30), ("Слойка с вишней", 13))),
    ("4304", "A4304", "Комплектация", "Nazarova Shahlo", "Фасовщик", (
        ("Набор пирожных 6 шт", 25), ("Коробка круассанов 4 шт", 10),
        ("Сэндвич с курицей", 35), ("Салат Цезарь 250 г", 40),
        ("Нарезка тортов порционная", 20), ("Подарочный набор макарон", 30))),
)
WORKERS = (
    "Abdullayeva Nigora", "Yusupov Sardor", "Qodirova Zarina", "Mirzayev Otabek",
    "Sobirova Feruza", "Hamidov Akmal", "Ismoilova Gulnora", "Tojiboyev Sherzod",
    "Raxmatova Dildora", "Olimov Farrux", "Sultonova Madina", "Qosimov Bobur",
    "Jo'rayeva Kamola", "Normatov Ulug'bek", "Saidova Barno", "Eshonqulov Doniyor",
    "Xolmatova Sevara", "Usmonov Javohir", "Boboyeva Munira", "Nurmatov Azizbek",
    "Ortiqova Lola", "Haydarov Ravshan", "Mahmudova Nodira", "Rajabov Shoxrux",
)
STOREKEEPER_JOB = "Заготовитель продуктов и сырья"


@dataclass
class Worker:
    eid: str          # never numeric: no Verifix id is ever one
    name: str
    job: str
    cell: str         # the cell code
    wc: str           # the team's work centre


@dataclass
class Team:
    code: str
    wc: str
    workshop: str
    cell: Cell
    leader: RoleProfile
    products: list[PPProduct]
    workers: list[Worker]


@dataclass
class World:
    today: date                         # the brigadir's shift-day now (open)
    days: list[date]                    # the closed days before it (`past_days`), oldest first
    rnd: random.Random
    plant: Factory
    unit: Manager
    teams: list[Team] = field(default_factory=list)

    @property
    def brigadir_key(self) -> str:
        return f"supervisor:{self.unit.id}"

    @property
    def leaders(self) -> list[RoleProfile]:
        return [t.leader for t in self.teams]

    @property
    def cells(self) -> list[Cell]:
        return [t.cell for t in self.teams]

    @property
    def workers(self) -> list[Worker]:
        return [w for t in self.teams for w in t.workers]


# The page seeds, in order. Each module's `seed(db, world) -> dict` fills what
# its pages read; its dict is folded into the build's summary.
PAGE_SEEDS = ("demo_seed_load", "demo_seed_leaders", "demo_seed_records")


def _core(db: Session, today: date) -> World:
    from app import web_auth
    from app.services.demo_world import LOGIN_USERNAME

    plant = Factory(**PLANT)
    db.add(plant)
    db.flush()
    unit = Manager(id=demo_mode.UNIT_ID_FROM, name=UNIT_NAME, shift=1, archived=False,
                   factory_id=plant.id, zagruzka_on=True, supervisor_kind="supervisor")
    db.add(unit)
    db.flush()
    cred = WebCredential(profile_key=f"supervisor:{unit.id}", username=LOGIN_USERNAME,
                         token_version=web_auth.new_token_version())
    web_auth.set_password(cred, web_auth.generate_password(), keep_copy=True)
    db.add(cred)

    # The shift manager a brigadir files a concern to or moves one up to —
    # without one the dialog has nobody to pick. Demo-only, like everyone here.
    db.add(RoleProfile(role="shift-manager", name=SHIFT_MANAGER, shift=1, factory_id=plant.id))

    days = past_days(today)
    world = World(today=today, days=days, rnd=random.Random(SEED), plant=plant, unit=unit)
    names = iter(WORKERS)
    seq = 0
    for i, (code, wc, workshop, leader_name, job, lines) in enumerate(TEAMS):
        leader = RoleProfile(role="leader", name=leader_name, manager_id=unit.id, shift=1,
                             factory_id=plant.id, leader_kind="leader", owes_from=days[0])
        db.add(leader)
        db.flush()
        cell = Cell(verifix_code=code, sap_code=wc, name_workshop_ru=f"{code} {workshop}",
                    manager_id=unit.id, leader_id=leader.id, owner_id=leader.id,
                    in_load=True, kpi=True)  # hours inherit the plant's shift-1 default
        db.add(cell)
        products = [PPProduct(manager_id=unit.id, sap_code="", name=name, work_center=wc,
                              labor_time=sec, sort_order=i * 10 + k, active=True, auto_fill=True)
                    for k, (name, sec) in enumerate(lines)]
        db.add_all(products)
        db.add(PPWorkCenter(manager_id=unit.id, code=wc, shtatka=6, sort_order=i))
        workers = []
        for k in range(6):
            seq += 1
            workers.append(Worker(eid=f"DEMO-{seq:03d}", name=next(names),
                                  job=STOREKEEPER_JOB if k == 5 else job, cell=code, wc=wc))
        db.flush()
        world.teams.append(Team(code=code, wc=wc, workshop=workshop, cell=cell, leader=leader,
                                products=products, workers=workers))
    return world


def seed(db: Session, today: date | None = None) -> dict:
    if not demo_mode.PROCESS:
        raise RuntimeError("the demo world is seeded only inside a demo process")
    if today is None:
        from app.services.verifix_live import shift_day
        today = shift_day(db, 1)
    world = _core(db, today)
    db.commit()
    summary = {"unit_id": world.unit.id, "plant_id": world.plant.id, "today": today.isoformat()}
    # A developer's knob: DEMO_SEED_ONLY=a,b runs only those page seeds on a
    # scratch copy. Production never sets it (`demo_world_proc._child_env`).
    only = {s for s in os.environ.get("DEMO_SEED_ONLY", "").split(",") if s}
    for name in PAGE_SEEDS:
        if only and name not in only:
            continue
        mod = importlib.import_module(f"app.services.{name}")
        summary[name] = mod.seed(db, world) or {}
        db.commit()
    return summary
