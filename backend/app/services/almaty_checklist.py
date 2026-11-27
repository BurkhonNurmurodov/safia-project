"""Almaty's leader checklist — the operator's «Almata Leaders' checklist.docx».

The operator, 2026-11-27: «Yes, set them up. For today do not set time limits.
Check everything only when task is closed or the shift has ended, only for
today. And show the results until 28th November's shift starts, then just do
not count today's results. I mean show them, but they shouldn't affect their
selected period's avg.»

Two steps, both on the plant's ONE live unit (`almaty_plant._the_unit`):

* `apply` (at once): the eleven tasks of the file on the unit — eight of the
  platform's own (their texts are the file's, word for word, so they inherit),
  three new ones made for Almaty alone (OFF for every other unit), the five it
  does not use switched off; weights, photo counts and proof kinds as written;
  tasks submitted one by one (`per_task_close`, as on every unit). NO windows:
  on 27 November every task is open the whole Almaty day (12:00 → 04:00,
  `leader_ai.PLANT_CLOCK`) and is judged when it is closed, else at 04:00, and
  the three automatic tasks are asked at 04:00 too.
* `switch` (at 12:00 on 28 November, when that day's shift opens): the file's
  windows, counting from 28 November (`leader_rule_eras`, so 27 November keeps
  none), and 27 November taken out of every average for the unit's leaders
  (`leader_exclusions` — visible, never counted).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import Cell, LeaderTaskDef, RoleProfile
from app.services import leader_tasks

TZ = timezone(timedelta(hours=5))
SWITCH_AT = datetime(2026, 11, 28, 12, 0, tzinfo=TZ)
WINDOWS_FROM = "2026-11-28"
TRIAL_DAY = "2026-11-27"
ACTOR = "Almaty chek-list · 27.11"
REASON = ("Almaty: birinchi kun (27.11) — vaqt cheklovisiz sinov, natijalar "
          "ko'rsatiladi, o'rtachaga kirmaydi")

# The three tasks the file adds — made for Almaty alone.
NEW = [
    {"key": "sex", "weight": 15, "min_media": 2, "kind": "camera",
     "names": {"uz": "Sex tozaligi va bo'sh korobkalarni chiqarish",
               "uz_cyrl": "Цех тозалиги ва бўш коробкаларни чиқариш",
               "ru": "Чистота цеха и вынос пустых коробок",
               "en": "Workshop cleanliness and taking out empty boxes"},
     "description": "Ish jarayonida sex toza saqlanayotganini va bo'sh korobkalar taxlanib, ish joyidan chiqarib yuborilayotganini tasdiqlovchi rasmlarni otchot sifatida yuklang. Kamida 2 ta rasm: 1 tasi ish paytidagi toza sex (pol va stollarda chiqindi yoki begona buyum yo'q), 1 tasi taxlangan bo'sh korobkalar, ular chiqarilmoqda yoki chiqarishga tayyor.\nKorobkalar bo'sh bo'lishi, tartib bilan taxlangan bo'lishi va pol, stol yoki yo'lakda sochilib yotmasligi kerak.",
     "criteria": 'The proof for this task is a set of photos taken during the working day: (A) the workshop is clean while work is going on, and (B) empty boxes are being stacked and taken out of the workshop.\nPASSES if all of the following hold:\n- There is at least 1 photo of type A and at least 1 photo of type B (at least 2 photos in total).\n- Type A photo: it shows the workshop DURING work (workers working, or product or equipment in use). The floor, the tables and the equipment in view are clean: no waste, no litter, no spilled product or dough pieces on the floor, nothing unrelated to the work on the tables (phone, personal belongings, tea or water cup, bottle, towel, rag, loose paper).\n- Type B photo: it shows EMPTY boxes that are stacked in a tidy pile (or folded/flattened and put in a pile) AND the pile is being taken out of the work area or is ready to be taken out. Taken out means one of: a worker carries or pushes the stack away; the stack stands on a trolley, pallet or cart; the stack stands at the exit, in a separate place or a designated area away from the work tables.\n- In every photo there are no empty boxes lying scattered on the floor, on work tables or in walkways.\nFAILS if:\n- There are no type A photos, or no type B photos.\n- In a type A photo there is waste or litter on the floor or the table, or an unrelated item on the table.\n- In a type B photo, the boxes are not empty (they hold product, ingredients or supplies), or they are scattered and not stacked, or they stand on a work table or in the middle of the work area or block a walkway with no sign of being taken out.\n- In any photo empty boxes lie scattered on the floor, on a work table or in a walkway.\nIMPORTANT:\n- A photo may be both type A and type B (a clean workshop with a tidy stack of empty boxes being taken out). Count it for both.\n- Things the process itself needs are NOT clutter: flour, dough, product, trays, crates with product, tools, piping bags, plastic film, gloves, a recipe or technology card. A thin layer of flour dust on the floor or table is normal and is not waste.\n- A box, crate or container that holds product, ingredients or supplies is NOT an empty box and is not judged as one. Do not fail a photo because of full boxes standing in their normal place.\n- A cleaning cloth, rag or towel lying on the work table is clutter, even if it is used to wipe the table. A cloth hanging below the table top is not on the table and is not judged. Look along the edges of the photo, including under the date and time stamp, because a cloth may be partly cut off.\n- Loose paper means scrap paper or papers that have nothing to do with the work. Packaging film, used or crumpled, lying next to the worker is a supply and is not waste. Torn cardboard pieces, empty wrappers, bags of rubbish and fallen product pieces on the floor are waste.\n- Empty boxes: cardboard or plastic boxes and crates with nothing inside, or flattened boxes. Stacked: placed on top of each other or nested in a tidy pile. A pile that leans, spills over or is thrown in a heap is not stacked.\n- If you cannot clearly see whether a box is empty, judge it as not a type B proof and look for other photos. Do not fail the whole task for one unclear box if another photo clearly meets type B.\n- If there are more than 2 photos, the cleanliness rules apply to ALL of them, while type A and type B only need to be present among them.\n- Check the floor and the edges of every photo, also the background.\n- A photo may show no worker at all: this is not a fault.\nNOT JUDGED: the time between photos; who the workers are; the uniform, apron, head covering and gloves; the exact place where the boxes are taken to; how many boxes there are.\nBEFORE YOU DECIDE, for every photo write one short line: its type (A, B, both or neither), what is on the floor, what is on the tables, and for boxes whether they are empty, stacked and where they are. Fail a photo only if you can name a specific item or place that breaks a rule. In your comment always name the photo number and the exact problem (for example "photo 2: three empty boxes lie on the floor next to the left table"). If you cannot name it, do not fail the photo.'},
    {"key": "sales", "weight": 15, "min_media": 1, "kind": "screenshot",
     "names": {"uz": "Sales Portalda nakladnoylarni to'g'ri kiritish",
               "uz_cyrl": "Sales Portalда накладнойларни тўғри киритиш",
               "ru": "Правильный ввод накладных в Sales Portal",
               "en": "Entering waybills correctly in Sales Portal"},
     "description": 'Sales Portalning "Заказы на продажу" ro\'yxati skrinshotini yuklang: barcha zakazlar bo\'yicha jo\'natilgan miqdor kiritilgan va status "Отправлено" bo\'lishi kerak.',
     "criteria": 'The proof for this task is a screenshot (or several screenshots) of the Safia Sales Portal page "Заказы на продажу" (Sales orders) that shows the list of orders for the delivery day. It proves that all waybills (nakladnoy) were entered correctly: every order has a sent quantity and the status "Отправлено".\nPASSES if all of the following hold:\n- It is a real screenshot of the Sales Portal order list: the page title "Заказы на продажу" and the table with the columns Номер, Получатель, Отправитель, Категория, Кол-во (Заказ / Отпр / Получено), Поставка, Создано, Статус are visible.\n- The delivery date filter or the "Поставка" column shows one delivery date for all rows, and the list is not filtered down to hide some orders (for example, the status filter is not set to show only some of the orders).\n- Every visible order row has the status "Отправлено" (or a later status: "Доставлен", "Автодоставка").\n- Every visible order row has a sent quantity (the second number in "Кол-во", "Отпр") greater than 0.\n- In no visible row the sent quantity is greater than the ordered quantity (the first number, "Заказ").\n- If the status counters at the top are visible: "Новый" = 0 and "Принят" = 0, and "Все" equals the number of rows shown ("Показаны записи ... из ...").\nFAILS if:\n- It is not a screenshot of the Sales Portal order list (another page, a photo of a screen with unreadable content, a cropped image with no table).\n- At least one visible row has the status "Новый" or "Принят" (not sent yet), or "Провален" or "Отклонен".\n- At least one visible row has a sent quantity of 0.000, or the sent quantity is empty.\n- At least one visible row has a sent quantity greater than the ordered quantity.\n- The list shows fewer orders than the total ("Показаны записи 1-N из M" with N less than M, or "Все" greater than the number of rows) and the missing orders are not shown on another screenshot.\n- The rows have different delivery dates and the delivery date filter does not explain it.\nIMPORTANT:\n- The sent quantity is allowed to be LESS than the ordered quantity. Do not fail a row for that: the warehouse may send less than ordered.\n- "Получено" = 0.000 is normal: the receiving is done later by the store. Do not fail a row for it.\n- Statuses to read: "Отправлено" (sent) is the expected status. "Доставлен" and "Автодоставка" are later stages and are also fine.\n- The numbers in "Кол-во" are written as three numbers: Заказ / Отпр / Получено (ordered / sent / received). The first is the ordered quantity, the second is the sent quantity, the third is the received quantity. Read them in this order.\n- The recipient, the sender, the category name and the order numbers can be any. They are not judged.\n- If there are several screenshots, they may show different parts of the same list (scrolled). Judge all rows from all screenshots together. A row that is repeated on two screenshots counts once.\n- If a number or a status in a row is blurred or too small to read, do not fail the row for it. Judge only what you can clearly read. If most of the table is unreadable, the screenshot fails the first condition.\n- The status counters at the top may be faded or partly covered by the page header. If you cannot read them, judge only by the rows.\n- Interface elements (the browser window, the taskbar, the sidebar, the user name, the zoom) are not judged.\nNOT JUDGED: who entered the waybills; the user name and role; the time of creation; the warehouse or the plant; the exact delivery date (only that it is one date for the list); the total quantity\nBEFORE YOU DECIDE, write one short line for the screenshot: how many rows are visible, how many of them have the status "Отправлено", whether any row has "Новый", "Принят", "Провален" or "Отклонен", whether any row has a sent quantity of 0 or greater than the ordered one. Fail only if you can name a specific row (by its number or the recipient) and the exact problem. In your comment always name the row (for example "row 4, order 44449: sent quantity is 0.000") and the problem.'},
    {"key": "freezer", "weight": 15, "min_media": 2, "kind": "camera",
     "names": {"uz": "Morozilnik tartibi va tozaligi",
               "uz_cyrl": "Морозильник тартиби ва тозалиги",
               "ru": "Порядок и чистота морозильника",
               "en": "Freezer order and cleanliness"},
     "description": 'Morozilnikning ichki qismi toza va mahsulotlar tartib bilan joylashtirilganini tasdiqlovchi rasmlarni otchot sifatida yuklang (kamida 2 ta rasm, eshigi ochiq holda).',
     "criteria": 'The proof for this task is a set of photos of the freezer(s) taken with the door open, showing the inside: the freezer is clean and the products in it are stored in order.\nPASSES if all of the following hold:\n- There are at least 2 photos, and every photo clearly shows the inside of a freezer (shelves, drawers or racks with products). If the workshop has several freezers, the photos may show different freezers or different sections of one freezer.\n- Clean: no spilled product, cream, dough or liquid, no crumbs or fallen product pieces, no waste (wrappers, torn packaging, bags of rubbish), no dirt or stains on shelves, walls or door seal that are clearly visible, and no heavy ice build-up that covers products or shelves.\n- Order: products are placed on shelves, racks or trays, in boxes, crates or containers, stacked neatly and not thrown in a heap. Nothing stands on the floor of the freezer outside a shelf or crate, unless the floor is the normal place for crates there. Boxes and containers are closed or covered, or their product is neatly arranged.\n- No unrelated items inside: no personal belongings, food for staff, bottles, cups, tools, rags, towels or loose paper. FAILS if:\n- There are fewer than 2 photos, or a photo does not show the inside of a freezer.\n- In at least one photo there is spilled product, waste, visible dirt, heavy ice build-up, or an unrelated item.\n- In at least one photo the products are in a mess: thrown in a heap, leaning or about to fall, blocking the door, or standing outside shelves and crates, or open boxes with product spilling out.\nIMPORTANT:\n- Products, trays, crates, boxes with product, bags and film that hold product, and labels or stickers on them are normal and are NOT clutter. Product in sealed plastic bags or film is normal.\n- A thin layer of frost or a little ice on the walls or the back panel is normal and is NOT a fault. Fail for ice only when thick ice clearly covers shelves, products or the door seal.\n- Packaging that holds product, also when it is open, crumpled or dusted with frost, is not waste. Waste means empty wrappers, torn packaging pieces, empty boxes left inside, bags of rubbish, and fallen product pieces.\n- A cleaning cloth, rag or towel lying inside the freezer is an unrelated item.\n- Empty boxes left inside the freezer are clutter. A full or part-full box is not.\n- If a part of the freezer is dark, blurred or hidden, judge only what you can clearly see. Do not fail a photo for something you cannot clearly make out.\n- If there are more than 2 photos, the cleanliness and order rules apply to all of them.\n- A photo may show no worker at all: this is not a fault. Workers visible in the photo are not judged.\nNOT JUDGED: the temperature or the display on the freezer, the labels and dates on products, how much product there is, which products they are, the uniform and the people in the photo, and the outside of the freezer if the inside is clean.\nBEFORE YOU DECIDE, for every photo write one short line: which freezer or section it shows, what is on the floor and shelves (waste, spills, ice), and how the products are placed (neat / in a heap / outside shelves). Fail a photo only if you can name a specific item or place that breaks a rule. In your comment always name the photo number and the exact problem (for example "photo 2: an empty box and wrappers lie on the bottom shelf on the left"). If you cannot name it, do not fail the photo.'},
]

# The platform's own tasks, by id: (weight, photos, proof kind, the file's
# name where it differs). Their description and AI text are the file's word
# for word, so the unit inherits them.
OWN = {
    1: (10, 1, "auto", None),
    2: (5, 1, "camera", None),
    3: (10, 3, "camera", None),
    5: (5, 1, "camera", {"uz": "Siryo to'liq kelganini tekshirish",
                         "uz_cyrl": "Сирё тўлиқ келганини текшириш",
                         "ru": "Проверка полноты поступившего сырья",
                         "en": "Checking that raw materials arrived in full"}),
    7: (5, 1, "camera", None),
    8: (5, 1, "auto", {"uz": "Xavotir kiritish", "uz_cyrl": "Хавотир киритиш",
                       "ru": "Внесение обеспокоенностей", "en": "Entering concerns"}),
    11: (10, 1, "auto", None),
    12: (5, 1, "camera", None),
}
OFF = (4, 6, 9, 10, 13)     # Obxod · ichki logistika · 50% plan · SAP rejasi · smena hisoboti

# The file's windows, by task — from 28 November.
WINDOWS = {1: ("18:00", "21:00"), 2: ("17:00", "18:00"), 3: ("17:00", "04:00"),
           5: ("12:00", "19:00"), 7: ("17:00", "04:00"), 8: ("17:00", "03:00"),
           "sex": ("17:00", "03:00"), "sales": ("00:00", "04:00"),
           11: ("17:00", "04:00"), 12: ("01:00", "04:00"), "freezer": ("22:00", "03:00")}


def _new_ids(db: Session) -> dict[str, int]:
    """key → task id of the three new tasks that already exist (by Uzbek name)."""
    by_name = {td.name_uz: td.id for td in db.query(LeaderTaskDef).all()}
    return {t["key"]: by_name[t["names"]["uz"]] for t in NEW if t["names"]["uz"] in by_name}


def leaders(db: Session, unit_id: int) -> list[RoleProfile]:
    """The unit's leaders — by their profile's unit or a live cell they lead."""
    via_cells = [lid for (lid,) in db.query(Cell.leader_id).filter(
        Cell.manager_id == unit_id, Cell.leader_id.isnot(None),
        Cell.archived_at.is_(None)).all()]
    return (db.query(RoleProfile)
            .filter(RoleProfile.role == "leader",
                    (RoleProfile.manager_id == unit_id) | RoleProfile.id.in_(via_cells or [0]))
            .order_by(RoleProfile.id).all())


def apply(db: Session) -> dict:
    """The eleven tasks on the Almaty unit, no windows. Idempotent; commits
    nothing (the caller does). Raises `almaty_plant.Refused` when the plant
    has no single live unit."""
    from app.services import almaty_plant
    unit = almaty_plant._the_unit(db)
    have = _new_ids(db)
    made = []
    for t in NEW:
        if t["key"] in have:
            continue
        td = leader_tasks.create_task(
            db, names=t["names"], criteria=t["criteria"], description=t["description"],
            default_weight=t["weight"], default_min_media=t["min_media"],
            active_from=TRIAL_DAY, manager_ids=[unit.id])
        have[t["key"]] = td.id
        made.append(td.id)
    plan = {tid: (w, m, k, names) for tid, (w, m, k, names) in OWN.items()}
    for t in NEW:
        plan[have[t["key"]]] = (t["weight"], t["min_media"], t["kind"], None)
    for tid in OFF:
        leader_tasks.apply_supervisor_cell(db, unit.id, tid, False, 1, 0, None)
    for tid, (w, m, kind, names) in plan.items():
        leader_tasks.apply_supervisor_cell(db, unit.id, tid, True, m, w, names)
        db.flush()
        leader_tasks.set_proof_kind(db, task_id=tid, proof_kind=kind, manager_id=unit.id)
    leader_tasks.set_unit_settings(db, manager_id=unit.id, per_task_close=True, bot_from=None)
    return {"unit_id": unit.id, "unit_name": unit.name, "made": made,
            "new": have, "on": sorted(plan), "off": list(OFF),
            "weight": sum(w for w, *_ in plan.values())}


def switch(db: Session) -> dict:
    """At 12:00 on 28 November: the file's windows from that day on, and
    27 November out of every average for the unit's leaders. Commits as it
    goes — an exclusion is its own decision, as on «Hisobdan chiqarilgan
    kunlar»."""
    from app.services import almaty_plant, leader_exclusions, leader_reports
    unit = almaty_plant._the_unit(db)
    have = _new_ids(db)
    for key, (lo, hi) in WINDOWS.items():
        tid = have.get(key) if isinstance(key, str) else key
        if tid:
            leader_tasks.set_window(db, task_id=tid, win_from=lo, win_to=hi,
                                    manager_id=unit.id, from_day=WINDOWS_FROM, by=ACTOR)
    db.commit()
    out = {"unit_id": unit.id, "windows": len(WINDOWS), "excluded": [], "told": 0}
    for p in leaders(db, unit.id):
        row, created = leader_exclusions.exclude(
            db, leader_id=p.id, leader_name=p.name, date=TRIAL_DAY,
            manager_id=unit.id, reason=REASON, score=None, actor=ACTOR)
        if not created:
            continue
        leader_exclusions.drop_pending_reviews(db, p.id, TRIAL_DAY)
        db.commit()
        out["excluded"].append(p.name)
        try:
            out["told"] += leader_reports.notify_excluded(
                db, leader_id=p.id, leader_name=p.name, manager_id=unit.id,
                date=TRIAL_DAY, score=None, reason=REASON, actor=ACTOR, restored=False)
            db.commit()
        except Exception:  # noqa: BLE001 — a DM never undoes the decision
            db.rollback()
    return out
