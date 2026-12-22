"""«Sovutish kameralari» — the cooling rooms' register (/technologists/rooms,
docs/technologists.md, 2026-12-16).

The operator, sending the first room's photo: «add a new screen … the table
list of cooling rooms». A room is a place of the temperature journal —
department · block · floor · `camera` (the name a reading types) — with the
number on its door sign («0.11»), the cell that works it (its Verifix code,
«8011»), the RANGE it must hold (the door sticker's «+2 +4» → `low` … `high`)
and its photos.

The operator's rulings, 16 Dec:
  * the list stood ALONE until 22 Dec; since then the «Yangi o'lchov» form
    PICKS a room from it (one pick fills the whole place), and a camera that
    is not on the list is still typed by hand;
  * a room's range JUDGES its readings: a reading at a room's place is off only
    outside `low` … `high` (`technologists.bounds`), copied onto the reading at
    save (`standard_low` / `standard_high`) like a single standard, so a later
    change never re-judges the past; the range wins over a single standard
    kept for the same place;
  * the first room sits in a NEW department, «Начинка и хамирхона»
    (`technologists.DEPARTMENTS` "filling");
  * «0.11» is the room's number, «8011» the cell that works it (a link to
    /cells/:id when the code names an active cell).

18 Dec, «Lets add one by one»: the operator sends the rooms one at a time,
each a door photo and a line. So every SEED room carries its OWN two flags —
a room added later is made at the next boot even though the rooms before it
were seeded long ago, and a room the page has edited or removed is never put
back.

This module holds the reads, the checks and the one-shot seed; the router
(`routers/tech_rooms.py`) decides who may write.
"""
from __future__ import annotations

import logging
import time
from decimal import Decimal
from pathlib import Path
from typing import Optional

from sqlalchemy.orm import Session

from app.models import AppSetting, Cell, TechFile, TechRoom
from app.services import technologists as tech
from app.services.latin_code import latin_code

logger = logging.getLogger(__name__)

PLACE_KEYS = ("department", "block", "floor", "camera")

# The rooms as the operator sent them, one at a time, each with the photo of
# its door: the yellow sign gives the number and the name, the code on the
# door the cell, the sticker the range. The basement is the journal's floor 0
# (the sign's «0.»). `flag` marks the room made, `photo_flag` its photo stored
# (set only once Telegram took it) — each room its own, so a room appended
# here is made at the next boot. Never reuse or rename a flag.
SEED = (
    # 16 Dec: «B blok padval Xalodelnik nachinka va xamirxona» — the sign
    # «0.11 Холодильная камера», 8011 on the door, the sticker «+2 +4».
    {"department": "filling", "block": "B", "floor": "0", "camera": "Холодильная камера",
     "number": "0.11", "cell_code": "8011", "low": Decimal("2.0"), "high": Decimal("4.0"),
     "photo": "tech_room_0_11.webp",
     "flag": "oneshot:tech_rooms_seed_dec16", "photo_flag": "oneshot:tech_rooms_photo_dec16"},
    # 18 Dec: «B blok padval marazilka go'sht maxsulotlari» — the sign
    # «0.12 Морозильная камера», 7911 on the door, the sticker «-16 -18».
    {"department": "meat", "block": "B", "floor": "0", "camera": "Морозильная камера",
     "number": "0.12", "cell_code": "7911", "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_0_12.webp",
     "flag": "oneshot:tech_room_0_12_dec18", "photo_flag": "oneshot:tech_room_0_12_photo_dec18"},
    # 18 Dec: «B blok padval 0.10 marazilka п/ф pitsa va somsa» — the sign
    # «0.10 Морозильная камера», 7811 on the door, the sticker «-16 -18».
    {"department": "pizza", "block": "B", "floor": "0", "camera": "Морозильная камера",
     "number": "0.10", "cell_code": "7811", "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_0_10.webp",
     "flag": "oneshot:tech_room_0_10_dec18", "photo_flag": "oneshot:tech_room_0_10_photo_dec18"},
    # 19 Dec: A block's 18 rooms in one go — Farrux's posts forwarded by Abbos,
    # each a door photo and a caption. The department is the caption's
    # product (the operator: «Look at the captions»), the camera the sign's
    # type + № (no № → the bare type, the department tells two apart), a
    # door with no sticker takes its type's range (fridge +2 … +4, freezer
    # −18 … −16). The 0.10 / 0.11 / 0.12 posts above came again in the same batch.
    # «A blok 2 etaj 2.25 Xaladelnik xamirxona» — «2.25 Холодильная камера», 9011 on the
    # door, no sticker → a fridge's +2 … +4.
    {"department": "dough", "block": "A", "floor": "2", "camera": "Холодильная камера",
     "number": "2.25", "cell_code": "9011", "low": Decimal("2.0"), "high": Decimal("4.0"),
     "photo": "tech_room_2_25.webp",
     "flag": "oneshot:tech_room_2_25_dec19", "photo_flag": "oneshot:tech_room_2_25_photo_dec19"},
    # «A blok 1 etaj marazilka 1.14 padnos tort» — «1.14 Морозильная камера №12 (п/ф
    # прямоугольных тортов)», «3411-01-80» on the door (cell 3411, its slots 1–80), the
    # sticker «-16 -18».
    {"department": "tray_cake", "block": "A", "floor": "1", "camera": "Морозильная камера №12",
     "number": "1.14", "cell_code": "3411", "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_1_14.webp",
     "flag": "oneshot:tech_room_1_14_dec19", "photo_flag": "oneshot:tech_room_1_14_photo_dec19"},
    # «A blok 1 etaj 1.15 marazilka padnos tort» — «1.15 Морозильная камера №13 (п/ф торты
    # со смазкой)», «3411-81-125» on the door (cell 3411, its slots 81–125), the sticker
    # «-16 -18».
    {"department": "tray_cake", "block": "A", "floor": "1", "camera": "Морозильная камера №13",
     "number": "1.15", "cell_code": "3411", "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_1_15.webp",
     "flag": "oneshot:tech_room_1_15_dec19", "photo_flag": "oneshot:tech_room_1_15_photo_dec19"},
    # «A blok 1 etaj 1.16 Marazilka smaska tort» — «1.16 Морозильная камера №14 (п/ф
    # мелкоштучной продукции и масляный крем)», no code on the door, the sticker «-16
    # -18».
    {"department": "coated_cake", "block": "A", "floor": "1", "camera": "Морозильная камера №14",
     "number": "1.16", "cell_code": None, "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_1_16.webp",
     "flag": "oneshot:tech_room_1_16_dec19", "photo_flag": "oneshot:tech_room_1_16_photo_dec19"},
    # «A blok 1 etaj 1.17 marazilka slivka qaymoq» — «1.17 Морозильная камера №15
    # (заготовка сливок)», no code on the door, the sticker «-16 -18».
    {"department": "cream", "block": "A", "floor": "1", "camera": "Морозильная камера №15",
     "number": "1.17", "cell_code": None, "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_1_17.webp",
     "flag": "oneshot:tech_room_1_17_dec19", "photo_flag": "oneshot:tech_room_1_17_photo_dec19"},
    # «A blok 1 etaj shoker» — no sign and no code, the sticker «-25 -30».
    {"department": "shocker", "block": "A", "floor": "1", "camera": "Шоковая камера",
     "number": None, "cell_code": None, "low": Decimal("-30.0"), "high": Decimal("-25.0"),
     "photo": "tech_room_a1_shocker.webp",
     "flag": "oneshot:tech_room_a1_shocker_dec19", "photo_flag": "oneshot:tech_room_a1_shocker_photo_dec19"},
    # «A blok 1 etaj 1.20 Marazilka krugli tort» — «1.20 Морозильная камера №17 (п/ф
    # круглых тортов)», 4011 on the door, the sticker «-16 -18».
    {"department": "round_cake", "block": "A", "floor": "1", "camera": "Морозильная камера №17",
     "number": "1.20", "cell_code": "4011", "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_1_20.webp",
     "flag": "oneshot:tech_room_1_20_dec19", "photo_flag": "oneshot:tech_room_1_20_photo_dec19"},
    # «A blok 1 etaj 1.04 Marazilka maryam pirojni va tort» — «1.04 Морозильная камера №6
    # (п/ф пирожных и тортов)», no code on the door, the sticker «-16 -18».
    {"department": "pastry", "block": "A", "floor": "1", "camera": "Морозильная камера №6",
     "number": "1.04", "cell_code": None, "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_1_04.webp",
     "flag": "oneshot:tech_room_1_04_dec19", "photo_flag": "oneshot:tech_room_1_04_photo_dec19"},
    # «A blok padval marazilka ekler va meva» — no sign and no code, the sticker «-16 -18».
    {"department": "eclair", "block": "A", "floor": "0", "camera": "Морозильная камера",
     "number": None, "cell_code": None, "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_a0_eclair.webp",
     "flag": "oneshot:tech_room_a0_eclair_dec19", "photo_flag": "oneshot:tech_room_a0_eclair_photo_dec19"},
    # «A blok padval 0.02 marazilka spes tort» — «0.02 Морозильная камера», no code on the
    # door, the sticker «-16 -18».
    {"department": "special_cake", "block": "A", "floor": "0", "camera": "Морозильная камера",
     "number": "0.02", "cell_code": None, "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_0_02.webp",
     "flag": "oneshot:tech_room_0_02_dec19", "photo_flag": "oneshot:tech_room_0_02_photo_dec19"},
    # «A blok padval 0.03 Xaladelnik dekor» — «0.03 Холодильная камера», no code, no
    # sticker → +2 … +4.
    {"department": "decor", "block": "A", "floor": "0", "camera": "Холодильная камера",
     "number": "0.03", "cell_code": None, "low": Decimal("2.0"), "high": Decimal("4.0"),
     "photo": "tech_room_0_03.webp",
     "flag": "oneshot:tech_room_0_03_dec19", "photo_flag": "oneshot:tech_room_0_03_photo_dec19"},
    # «A blok padval 0.09 Xaladelnik nachinka va djem» — «0.09 Холодильная камера №1
    # (начинки и джема)», no code, no sticker → +2 … +4.
    {"department": "jam", "block": "A", "floor": "0", "camera": "Холодильная камера №1",
     "number": "0.09", "cell_code": None, "low": Decimal("2.0"), "high": Decimal("4.0"),
     "photo": "tech_room_0_09.webp",
     "flag": "oneshot:tech_room_0_09_dec19", "photo_flag": "oneshot:tech_room_0_09_photo_dec19"},
    # «A blok padval 0.15 Xaladelnik tuxum» — «0.15 Холодильная камера №5 (п/ф яиц)», 0611
    # on the door, no sticker → +2 … +4.
    {"department": "eggs", "block": "A", "floor": "0", "camera": "Холодильная камера №5",
     "number": "0.15", "cell_code": "0611", "low": Decimal("2.0"), "high": Decimal("4.0"),
     "photo": "tech_room_0_15.webp",
     "flag": "oneshot:tech_room_0_15_dec19", "photo_flag": "oneshot:tech_room_0_15_photo_dec19"},
    # «A blok 2 etaj 2.10 Marazilka pirok» — «2.10 Морозильная камера №19», 6011 on the
    # door, the sticker «-16 -18».
    {"department": "pie", "block": "A", "floor": "2", "camera": "Морозильная камера №19",
     "number": "2.10", "cell_code": "6011", "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_2_10.webp",
     "flag": "oneshot:tech_room_2_10_dec19", "photo_flag": "oneshot:tech_room_2_10_photo_dec19"},
    # «A blok 2 etaj 2.24 Marazilka shedreo va Buryonka» — «2.24 Морозильная камера», no
    # code, no sticker → a freezer's −18 … −16.
    {"department": "shchedroe", "block": "A", "floor": "2", "camera": "Морозильная камера",
     "number": "2.24", "cell_code": None, "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_2_24.webp",
     "flag": "oneshot:tech_room_2_24_dec19", "photo_flag": "oneshot:tech_room_2_24_photo_dec19"},
    # «A blok 2 etaj 2.11 Xaladelnik korj xamirlari» — «2.11 Морозильная камера №20» (the
    # sign says freezer, the sticker and the caption a fridge), 5811 on the door, the
    # sticker «+2 +4».
    {"department": "layer_dough", "block": "A", "floor": "2", "camera": "Морозильная камера №20",
     "number": "2.11", "cell_code": "5811", "low": Decimal("2.0"), "high": Decimal("4.0"),
     "photo": "tech_room_2_11.webp",
     "flag": "oneshot:tech_room_2_11_dec19", "photo_flag": "oneshot:tech_room_2_11_photo_dec19"},
    # «A blok 2 etaj 2.12 Xaladelnik N21» — «2.12 Морозильная камера №21» (sign freezer,
    # sticker fridge, like 2.11), no code, the sticker «+2 +4»; the caption names no
    # product, so 2.11's department.
    {"department": "layer_dough", "block": "A", "floor": "2", "camera": "Морозильная камера №21",
     "number": "2.12", "cell_code": None, "low": Decimal("2.0"), "high": Decimal("4.0"),
     "photo": "tech_room_2_12.webp",
     "flag": "oneshot:tech_room_2_12_dec19", "photo_flag": "oneshot:tech_room_2_12_photo_dec19"},
    # «A blok 2 etaj 2.13 Marazilka mastika melkatushni» — «2.13 Морозильная камера №22»,
    # 5511 on the door, the sticker «-16 -18».
    {"department": "fondant", "block": "A", "floor": "2", "camera": "Морозильная камера №22",
     "number": "2.13", "cell_code": "5511", "low": Decimal("-18.0"), "high": Decimal("-16.0"),
     "photo": "tech_room_2_13.webp",
     "flag": "oneshot:tech_room_2_13_dec19", "photo_flag": "oneshot:tech_room_2_13_photo_dec19"},
)
DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def clean_number(value) -> Optional[str]:
    """A door sign's number as typed («0.11»): trimmed, ≤ 16, «» = none."""
    s = " ".join(str(value or "").split())
    return s[:16] or None


def clean_code(value) -> Optional[str]:
    """A cell's Verifix code as typed — stored in Latin (`latin_code`), ≤ 16."""
    s = "".join(str(value or "").split())
    return (latin_code(s) or "")[:16] or None


def room_range(db: Session, place: dict) -> Optional[tuple[Decimal, Decimal]]:
    """The range a room at this place holds, or None when no room is kept there."""
    row = (db.query(TechRoom.low, TechRoom.high)
           .filter_by(**{k: place[k] for k in PLACE_KEYS}).first())
    return (row[0], row[1]) if row else None


def cell_ids(db: Session, codes) -> dict:
    """{verifix code: cells.id} for the codes naming an ACTIVE cell — the rest
    stay plain text (a room may name a cell that was archived or not yet made)."""
    codes = sorted({c for c in codes if c})
    if not codes:
        return {}
    rows = (db.query(Cell.verifix_code, Cell.id)
            .filter(Cell.verifix_code.in_(codes), Cell.archived_at.is_(None)).all())
    return {str(code): cid for code, cid in rows}


# ── the seed ──────────────────────────────────────────────────────────────────

def seed_room(db: Session, r: dict) -> int:
    """One SEED room, unless its place already has a room; 1 when made. After
    it the page owns the room — the caller's flag keeps it from coming back."""
    place = {k: r[k] for k in PLACE_KEYS}
    if db.query(TechRoom.id).filter_by(**place).first():
        return 0
    db.add(TechRoom(**place, number=r["number"], cell_code=r["cell_code"], low=r["low"],
                    high=r["high"], version=1))
    db.flush()
    return 1


def seed_photo(db: Session, r: dict) -> int:
    """One SEED room's door photo, relayed to the archive channel like an
    upload — only onto that room with no photo yet; 1 when stored. A relay
    Telegram refuses raises, stores nothing, and is tried at the next boot."""
    from app.services.leader_appeal_chat import relay_file
    from app.upload_guard import validate_chat_attachment
    room = db.query(TechRoom).filter_by(**{k: r[k] for k in PLACE_KEYS}).first()
    if room is None or db.query(TechFile.id).filter(TechFile.room_id == room.id).first():
        return 0
    path = DATA_DIR / r["photo"]
    data = path.read_bytes()
    mime, _kind = validate_chat_attachment(path.name, data)
    got = relay_file(data, path.name)
    if not got:
        raise RuntimeError(f"relay refused {path.name}")
    db.add(TechFile(room_id=room.id, name=path.name, mime=mime, size=len(data),
                    file_id=got[0], tg_message_id=got[1]))
    db.flush()
    return 1


def label(r: dict) -> str:
    """A SEED room as the boot log names it: its door number, or — for a door
    with none (A block's shock freezer, the eclair freezer) — block · floor and
    the camera."""
    return r["number"] or f"{r['block']}·{r['floor']} {r['camera']}"


def seed_pending(db: Session, gap: float = 0.0) -> list[str]:
    """Every SEED room and photo whose own flag is not set yet: made, flagged,
    committed one by one; what was done, for the boot log. A room's photo that
    Telegram refuses leaves ITS flag unset (tried at the next boot) and never
    stops the rooms after it. `gap` seconds pass between two photos relayed —
    the boot passes 3, so a batch (18 rooms on 19 Dec) stays under Telegram's
    20 messages a minute to one channel."""
    done = []
    relayed = 0
    for r in SEED:
        if not flagged(db, r["flag"]):
            made = seed_room(db, r)
            db.add(AppSetting(key=r["flag"], value=str(made)))
            db.commit()
            done.append(f"room {label(r)}: {'made' if made else 'place taken'}")
        if not flagged(db, r["photo_flag"]):
            if relayed and gap:
                time.sleep(gap)
            try:
                stored = seed_photo(db, r)
            except Exception as exc:
                db.rollback()
                done.append(f"photo {label(r)}: not stored ({exc})")
                relayed += 1
                continue
            relayed += stored
            db.add(AppSetting(key=r["photo_flag"], value=str(stored)))
            db.commit()
            done.append(f"photo {label(r)}: {'stored' if stored else 'room has one or is gone'}")
    return done


def flagged(db: Session, key: str) -> bool:
    return db.query(AppSetting.key).filter_by(key=key).first() is not None
