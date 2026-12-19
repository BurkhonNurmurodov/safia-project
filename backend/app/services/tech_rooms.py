"""«Sovutish kameralari» — the cooling rooms' register (/technologists/rooms,
docs/technologists.md, 2026-12-16).

The operator, sending the first room's photo: «add a new screen … the table
list of cooling rooms». A room is a place of the temperature journal —
department · block · floor · `camera` (the name a reading types) — with the
number on its door sign («0.11»), the cell that works it (its Verifix code,
«8011»), the RANGE it must hold (the door sticker's «+2 +4» → `low` … `high`)
and its photos.

The operator's rulings, 16 Dec:
  * the list stands ALONE: the «Yangi o'lchov» form's camera field is not fed
    from it (still free text, its suggestions still the cameras the journal
    and the standards hold);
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


def seed_pending(db: Session) -> list[str]:
    """Every SEED room and photo whose own flag is not set yet: made, flagged,
    committed one by one; what was done, for the boot log. A room's photo that
    Telegram refuses leaves ITS flag unset (tried at the next boot) and never
    stops the rooms after it."""
    done = []
    for r in SEED:
        if not flagged(db, r["flag"]):
            made = seed_room(db, r)
            db.add(AppSetting(key=r["flag"], value=str(made)))
            db.commit()
            done.append(f"room {r['number']}: {'made' if made else 'place taken'}")
        if not flagged(db, r["photo_flag"]):
            try:
                stored = seed_photo(db, r)
            except Exception as exc:
                db.rollback()
                done.append(f"photo {r['number']}: not stored ({exc})")
                continue
            db.add(AppSetting(key=r["photo_flag"], value=str(stored)))
            db.commit()
            done.append(f"photo {r['number']}: {'stored' if stored else 'room has one or is gone'}")
    return done


def flagged(db: Session, key: str) -> bool:
    return db.query(AppSetting.key).filter_by(key=key).first() is not None
