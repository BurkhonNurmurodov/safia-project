"""«Uskunalar tozaligi» — every machine photographed by its responsible person
each day, and the AI's word on whether it is clean (docs/equipment-clean.md,
«The daily page», 2026-12-05).

Concept: the responsible person's day is a list that empties itself — three
rounds of three photos per machine, one tap to send each, the answer on the
card; the managers' day opens on the machines that are NOT fine yet.

- **Who is responsible** is the register's «Mas'ul shaxs» (`equipment.
  responsible_id`, a Verifix employee id picked on /equipment). The person's
  PLATFORM profile is the one tied to that Verifix id (`role_profiles.
  vfx_employee_id` / `managers.vfx_employee_id` — the tie the Verifix sync keeps,
  or an admin sets by hand). Every profile so tied opens the page
  (`capabilities.capability_pages` asks :func:`responsible_keys`); a person with
  no tied profile shows on the board as such and cannot send.
- **A machine is photographed :data:`ROUNDS` times a day** (2026-12-08, the
  operator: «3 times a day, each time 3 photos. Total 9 in a day»), the rounds
  in order: a round is done once the AI finds it clean, and the next one opens
  then. The rounds' hours are the operator's to set later («We'll assign the
  times later») — :func:`round_state` is the one place a round opens; until
  then nothing but the round before holds it shut. A day before
  :data:`ROUNDS_FROM` had ONE round, and is read so.
- **A sending is exactly :data:`PHOTOS` photos** with «works» or «broken», and
  EVERY sending goes to the AI judge (`equipment_clean.judge`) on a worker
  thread — a machine reported broken too (2026-12-08, the operator: «Even if
  the machine is broken the AI should check for cleanness»); «broken» and its
  note are kept beside the verdict. «iflos» / «noaniq» is sent again — a new
  `equipment_checks` row of the same round; a round's latest row is its answer.
- **The day is Tashkent's calendar day** for now; the time rules (a deadline,
  reminders) are the operator's to set later — :func:`today` is the one place
  the day is decided.
- A photo the item was sent with before is refused (`sha`), and so is one whose
  camera clock is more than :data:`OLD_AFTER` behind the sending.
"""
from __future__ import annotations

import hashlib
import io
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from typing import Iterable, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.identity import parse_profile_key
from app.models import Equipment, EquipmentCheck, EquipmentCheckPhoto, Manager, RoleProfile
from app.services import equipment_cells

log = logging.getLogger(__name__)

TZ = ZoneInfo("Asia/Tashkent")
PAGE = "equipment-clean"
PHOTOS = 3                                  # exactly this many photos per sending
ROUNDS = 3                                  # sendings a machine owes a day, in order
ROUNDS_FROM = date(2026, 12, 8)             # the first day of three rounds; one before
MAX_BYTES = 20 * 1024 * 1024                # one photo, as sent
OLD_AFTER = timedelta(hours=12)             # a camera clock further behind = an old photo
STATUSES = ("pending", "clean", "dirty", "unclear", "broken")  # broken: rows before 2026-12-08 only
ROUND_DONE = ("clean", "broken")            # nothing more is asked of the round
AGAIN = ("dirty", "unclear")                # cleaned / re-shot, the round is sent again
NOTE_MAX = 300
MAX_TRIES = 6                               # AI failures before the sending reads «noaniq»
LEASE = timedelta(minutes=5)                # a worker's hold on one sending
SWEEP_DAYS = 2                              # how far back a waiting sending is retried
THUMB_SIDE = 360                            # a list tile, when it is cut here


def today() -> date:
    """THE day the page asks about — Tashkent's calendar day (see the module)."""
    return datetime.now(TZ).date()


def rounds_on(day: date) -> int:
    """How many rounds `day` asks of a machine (see the module)."""
    return ROUNDS if day >= ROUNDS_FROM else 1


def round_state(checks: list[EquipmentCheck], n: int) -> tuple[list[str], Optional[int]]:
    """A machine's rounds on one day from its sendings that day (oldest first):
    each round's answer — its latest sending's status, «todo» while it has none
    — and the round owed now: the first not done, None once all `n` are. THE
    place a round opens; the rounds' hours, when the operator sets them, go
    here."""
    last: dict[int, EquipmentCheck] = {}
    for c in checks:
        last[c.round_no or 1] = c
    states = [last[r].status if r in last else "todo" for r in range(1, n + 1)]
    now = next((r for r, st in enumerate(states, start=1) if st not in ROUND_DONE), None)
    return states, now


def title(e: Equipment) -> str:
    return e.name_real or e.name_doc or f"#{e.id}"


# ── who is responsible ───────────────────────────────────────────────────────
_cache: dict = {"at": 0.0, "keys": frozenset()}
_TTL = 30.0
_lock = threading.Lock()


def profiles_by_vid(db: Session, vids: Iterable[str]) -> dict[str, list[dict]]:
    """Verifix id → the standing platform profiles tied to it, [{key, name, role}]:
    the leader / manager / admin / guest profiles (`role_profiles`, none that has
    ended) and the brigadir units (`managers`, none archived)."""
    vids = sorted({v for v in vids if v})
    out: dict[str, list[dict]] = {}
    if not vids:
        return out
    day = today()
    for pid, role, name, vid in (db.query(RoleProfile.id, RoleProfile.role, RoleProfile.name,
                                          RoleProfile.vfx_employee_id)
                                 .filter(RoleProfile.vfx_employee_id.in_(vids),
                                         or_(RoleProfile.ended_on.is_(None), RoleProfile.ended_on > day))
                                 .order_by(RoleProfile.id)):
        out.setdefault(vid, []).append({"key": f"{role}:{pid}", "name": name, "role": role})
    for mid, name, vid in (db.query(Manager.id, Manager.name, Manager.vfx_employee_id)
                           .filter(Manager.vfx_employee_id.in_(vids), Manager.archived.is_(False))
                           .order_by(Manager.id)):
        out.setdefault(vid, []).append({"key": f"supervisor:{mid}", "name": name, "role": "supervisor"})
    return out


def responsible_keys(db: Session) -> frozenset:
    """Every profile tied to the «Mas'ul shaxs» of some item — whom the page
    opens for. Read at most every 30 s: `capability_pages` asks on every
    request through a page guard; :func:`forget` after a register write."""
    now = time.monotonic()
    if now - _cache["at"] > _TTL:
        vids = [r[0] for r in db.query(Equipment.responsible_id).filter(Equipment.responsible_id != "").distinct()]
        keys = frozenset(p["key"] for ps in profiles_by_vid(db, vids).values() for p in ps)
        with _lock:
            _cache.update(at=now, keys=keys)
    return _cache["keys"]


def forget() -> None:
    _cache["at"] = 0.0


def tie_people(db: Session, vids: Iterable[str]) -> list[dict]:
    """The people «Mas'ul shaxs» names, tied to their own profiles where none
    of a role carries their Verifix id yet (`verifix_sync.tie_named`, 2026-12-07:
    an admin named himself and the page said «profili yo'q», so he could not
    send). Called after every /equipment save that names somebody, and once at
    boot for the names already there. Commits; never raises — a failure leaves
    the machine as it stood. Returns the ties made, each with its `vid`."""
    from app.services import action_log, verifix_sync
    out: list[dict] = []
    for vid in sorted({v for v in vids if v}):
        try:
            made = verifix_sync.tie_named(db, vid)
            db.commit()
        except Exception:  # noqa: BLE001
            db.rollback()
            log.exception("equipment clean: tying the profiles of %s", vid)
            continue
        for t in made:
            log.info("equipment clean: %s tied to Verifix %s (%s)", t["key"], vid, t["how"])
            role, ref = parse_profile_key(t["key"])
            action_log.record_system("org", "org.verifix_tie_named", db=db, target_kind="profile",
                                     target_id=ref, target_name=t["name"],
                                     details=[("role", role), ("vfx_id", vid), ("how", t["how"])])
            out.append({**t, "vid": vid})
    if out:
        forget()
    return out


def tie_named_at_boot() -> None:
    """Boot step (`later`): every «Mas'ul shaxs» already named, tied as a save
    would tie it. Idempotent — a person already carried is left alone."""
    from app.database import SessionLocal
    with SessionLocal() as db:
        vids = [r[0] for r in db.query(Equipment.responsible_id)
                .filter(Equipment.responsible_id != "").distinct()]
        if vids:
            tie_people(db, vids)


def own_pages(db: Session, key: Optional[str]) -> list[str]:
    """The pages a POSITION opens by being responsible for equipment — what the
    org chart adds to its access answer (`org_chart.resolve_access`)."""
    return [PAGE] if key and key in responsible_keys(db) else []


def profile_vid(db: Session, key: Optional[str]) -> Optional[str]:
    """The Verifix employee id a profile is tied to, or None."""
    role, ref = parse_profile_key(key)
    if not role or not ref:
        return None
    if role == "supervisor":
        row = db.query(Manager.vfx_employee_id).filter(Manager.id == ref).first()
    else:
        row = db.query(RoleProfile.vfx_employee_id).filter(RoleProfile.id == ref).first()
    return (row[0] or None) if row else None


# ── who sees the board ───────────────────────────────────────────────────────
def sees_board(db: Session, payload: dict) -> bool:
    """Does the viewer hold the page by role, grant or being an admin — not
    merely by being responsible? Those see every machine in their reach; a
    responsible person alone sees their own."""
    from app.capabilities import caller_caps, caller_denied_pages, page_cap
    from app.permissions import get_page_access
    if PAGE in caller_denied_pages(db, payload):
        return False
    role = payload.get("role")
    if role == "admin" or role in get_page_access(db).get(PAGE, []):
        return True
    return page_cap(PAGE) in caller_caps(db, payload)


def reach_units(db: Session, payload: dict) -> Optional[set[int]]:
    """The units whose machines a board viewer reads — None = every machine.
    A plant-bound top-manager reads their plant's; a brigadir or a leader given
    the page reads their own unit's. A machine on no platform cell belongs to no
    unit, so it is read only by those with no narrowing at all."""
    from app.services import factory_scope
    role = payload.get("role")
    if role in ("supervisor", "leader"):
        return {int(payload["role_id"])} if payload.get("role_id") else set()
    ids = factory_scope.viewer_unit_ids(db, payload)
    return None if ids is None else set(ids)


# ── the day as the page reads it ─────────────────────────────────────────────
def _check_wire(c: EquipmentCheck, photo_ids: list[int], sent: int) -> dict:
    v = c.verdict or {}
    return {
        "id": c.id, "round": c.round_no or 1, "status": c.status,
        "broken": bool(c.broken), "note": c.note or "",
        "at": c.created_at.isoformat() if c.created_at else None,
        "judged_at": c.judged_at.isoformat() if c.judged_at else None,
        "by": c.author_name or "", "by_key": c.author_key,
        "photos": photo_ids, "sent": sent,
        "waiting": bool(c.status == "pending" and c.error),
        "verdict": {k: v.get(k) for k in ("flags", "level", "place", "findings", "reasons", "inv_state")}
        if v else None,
    }


def _photo_ids(db: Session, check_ids: list[int]) -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    if not check_ids:
        return out
    for pid, cid in (db.query(EquipmentCheckPhoto.id, EquipmentCheckPhoto.check_id)
                     .filter(EquipmentCheckPhoto.check_id.in_(check_ids))
                     .order_by(EquipmentCheckPhoto.check_id, EquipmentCheckPhoto.slot)):
        out.setdefault(cid, []).append(pid)
    return out


def _day_checks(db: Session, day: date, ids: list[int]) -> dict[int, list[EquipmentCheck]]:
    """{item: its sendings that day, oldest first}."""
    out: dict[int, list[EquipmentCheck]] = {}
    if not ids:
        return out
    for c in (db.query(EquipmentCheck)
              .filter(EquipmentCheck.day == day, EquipmentCheck.equipment_id.in_(ids))
              .order_by(EquipmentCheck.equipment_id, EquipmentCheck.id)):
        out.setdefault(c.equipment_id, []).append(c)
    return out


def _items(db: Session, rows: list[Equipment], day: date) -> list[dict]:
    by_code = equipment_cells.cells(db)
    factory_of = dict(db.query(Manager.id, Manager.factory_id).all())
    people = profiles_by_vid(db, [e.responsible_id for e in rows])
    sent = _day_checks(db, day, [e.id for e in rows])
    photos = _photo_ids(db, [cs[-1].id for cs in sent.values()])
    n = rounds_on(day)
    out = []
    for e in rows:
        link = equipment_cells.live(e.cell_code, by_code)
        first = by_code.get(link["cells"][0]["code"].upper()) if link["cells"] else None
        unit = first.get("unit") if first else None
        profs = people.get(e.responsible_id, []) if e.responsible_id else []
        cs = sent.get(e.id, [])
        c = cs[-1] if cs else None
        states, now = round_state(cs, n)
        out.append({
            "id": e.id, "name": title(e), "inv": e.inv_code or "", "serial": e.serial or "",
            "cells": link["cells"], "bolims": link["cell_bolims"],
            "department": e.department or "",
            "unit": unit, "brigadir": link["cell_brigadir"],
            "factory": factory_of.get(unit) if unit else None,
            "person": {"vid": e.responsible_id, "name": e.responsible or "",
                       "keys": [p["key"] for p in profs]} if e.responsible_id else None,
            # the day's state: the round owed now, or the last round's answer
            "status": states[now - 1] if now else states[-1],
            "round": now, "rounds": states,
            "check": _check_wire(c, photos.get(c.id, []), len(cs)) if c else None,
        })
    return out


_ORDER = {"dirty": 0, "unclear": 1, "todo": 2, "pending": 3, "broken": 4, "clean": 5}


def day_payload(db: Session, payload: dict, viewer_key: Optional[str], day: Optional[date]) -> dict:
    """THE answer of `GET /api/equipment-clean`: the viewer's own machines
    (`mine`, today only — None when they answer for none) and the board of every
    machine in their reach for `day` (`board`, None for a responsible person
    alone)."""
    now_day = today()
    board_ok = sees_board(db, payload)
    vid = profile_vid(db, viewer_key)
    out: dict = {"today": now_day.isoformat(), "photos": PHOTOS, "rounds": rounds_on(now_day),
                 "mine": None, "board": None}
    if vid:
        rows = (db.query(Equipment).filter(Equipment.responsible_id == vid)
                .order_by(Equipment.id).all())
        if rows:
            items = _items(db, rows, now_day)
            items.sort(key=lambda i: (i["round"] is None, i["status"] == "pending", i["name"].lower()))
            out["mine"] = {"day": now_day.isoformat(), "items": items}
    if board_ok:
        d = min(day or now_day, now_day)
        units = reach_units(db, payload)
        rows = db.query(Equipment).order_by(Equipment.id).all()
        tracked = [e for e in rows if e.responsible_id]
        items = _items(db, tracked, d)
        if units is not None:
            items = [i for i in items if i["unit"] in units]
            by_code = equipment_cells.cells(db)
            untracked = 0
            for e in rows:
                if e.responsible_id:
                    continue
                link = equipment_cells.live(e.cell_code, by_code)
                first = by_code.get(link["cells"][0]["code"].upper()) if link["cells"] else None
                if first and first.get("unit") in units:
                    untracked += 1
        else:
            untracked = len(rows) - len(tracked)
        items.sort(key=lambda i: (_ORDER.get(i["status"], 9), i["name"].lower()))
        out["board"] = {"day": d.isoformat(), "items": items, "unassigned": untracked}
    return out


def item_payload(db: Session, e: Equipment, day: date) -> dict:
    """One machine on one day with EVERY sending of it (the detail dialog)."""
    item = _items(db, [e], day)[0]
    checks = (db.query(EquipmentCheck)
              .filter(EquipmentCheck.day == day, EquipmentCheck.equipment_id == e.id)
              .order_by(EquipmentCheck.id.desc()).all())
    photos = _photo_ids(db, [c.id for c in checks])
    item["history"] = [_check_wire(c, photos.get(c.id, []), len(checks)) for c in checks]
    return item


def may_read_item(db: Session, payload: dict, viewer_key: Optional[str], e: Equipment) -> bool:
    """The item's responsible person, or a board viewer whose reach holds it."""
    if e.responsible_id and profile_vid(db, viewer_key) == e.responsible_id:
        return True
    if not sees_board(db, payload):
        return False
    units = reach_units(db, payload)
    if units is None:
        return True
    by_code = equipment_cells.cells(db)
    link = equipment_cells.live(e.cell_code, by_code)
    first = by_code.get(link["cells"][0]["code"].upper()) if link["cells"] else None
    return bool(first and first.get("unit") in units)


# ── a sending ────────────────────────────────────────────────────────────────
class Refused(ValueError):
    """A sending the page must say no to — `code` names why, `slot` which photo."""

    def __init__(self, code: str, slot: Optional[int] = None, status: int = 422):
        super().__init__(code)
        self.code, self.slot, self.status = code, slot, status


def taken_at(raw: bytes) -> Optional[datetime]:
    """When the camera says it took the photo (EXIF DateTimeOriginal, else
    DateTime) — naive, the phone's own wall clock; None when it does not say."""
    try:
        from PIL import Image
        exif = Image.open(io.BytesIO(raw)).getexif()
        val = exif.get_ifd(0x8769).get(0x9003) or exif.get(0x0132)
        if not val:
            return None
        return datetime.strptime(str(val).strip()[:19], "%Y:%m:%d %H:%M:%S")
    except Exception:  # noqa: BLE001 — a photo that does not say is not refused for it
        return None


def parse_taken(value: Optional[str]) -> Optional[datetime]:
    """A camera clock the page read off a photo before shrinking it (the shrink
    drops EXIF) — «YYYY:MM:DD HH:MM:SS», as EXIF writes it."""
    try:
        return datetime.strptime(str(value or "").strip()[:19], "%Y:%m:%d %H:%M:%S")
    except ValueError:
        return None


def send(db: Session, e: Equipment, viewer_key: Optional[str], viewer_name: str,
         files: list[bytes], broken: bool, note: str,
         taken: Optional[list[Optional[str]]] = None) -> EquipmentCheck:
    """File one sending of `e` for today. Raises :class:`Refused`; the caller
    then starts the worker (:func:`kick`) on the returned row. `taken` is the
    camera clock the page read off each photo before shrinking it — used where
    the bytes themselves no longer say (a deterrent, not a proof: the page is
    the one saying it)."""
    from app.services.leader_checklist import normalize_image
    if not e.responsible_id or profile_vid(db, viewer_key) != e.responsible_id:
        raise Refused("not_yours", status=403)
    day = today()
    sent = (db.query(EquipmentCheck)
            .filter(EquipmentCheck.day == day, EquipmentCheck.equipment_id == e.id)
            .order_by(EquipmentCheck.id).all())
    if sent and sent[-1].status == "pending":
        raise Refused("pending", status=409)
    _, now = round_state(sent, rounds_on(day))
    if now is None:
        raise Refused("done", status=409)
    if len(files) != PHOTOS:
        raise Refused("photos")
    shas: list[str] = []
    for i, raw in enumerate(files):
        if not raw or len(raw) > MAX_BYTES:
            raise Refused("too_big" if raw else "invalid_image", i)
        sha = hashlib.sha256(raw).hexdigest()
        if sha in shas:
            raise Refused("same_photo", i)
        shas.append(sha)
    before = {s for (s,) in (db.query(EquipmentCheckPhoto.sha)
                             .join(EquipmentCheck, EquipmentCheck.id == EquipmentCheckPhoto.check_id)
                             .filter(EquipmentCheck.equipment_id == e.id,
                                     EquipmentCheckPhoto.sha.in_(shas)))}
    now_local = datetime.now(TZ).replace(tzinfo=None)
    said = list(taken or [])
    shots = []
    for i, raw in enumerate(files):
        if shas[i] in before:
            raise Refused("sent_before", i)
        when = taken_at(raw) or parse_taken(said[i] if i < len(said) else None)
        if when is not None and now_local - when > OLD_AFTER:
            raise Refused("old_photo", i)
        try:
            data = normalize_image(raw)
        except ValueError:
            raise Refused("invalid_image", i)
        shots.append((data, shas[i], when))
    c = EquipmentCheck(equipment_id=e.id, day=day, round_no=now, broken=bool(broken),
                       note=(" ".join((note or "").split())[:NOTE_MAX] or None) if broken else None,
                       status="pending",   # broken or not, the AI reads it (2026-12-08)
                       author_key=viewer_key, author_name=(viewer_name or "")[:200])
    db.add(c)
    db.flush()
    for i, (data, sha, taken) in enumerate(shots):
        db.add(EquipmentCheckPhoto(check_id=c.id, slot=i, data=data, sha=sha, taken_at=taken))
    db.commit()
    db.refresh(c)
    return c


# ── the worker: the archive channel, then the AI ─────────────────────────────
_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="equipment-clean")


def kick(check_id: int) -> None:
    """Relay and judge one sending off the request."""
    _pool.submit(_safely, check_id)


def _safely(check_id: int) -> None:
    try:
        process(check_id)
    except Exception:  # noqa: BLE001 — the sweep tries again
        log.exception("equipment clean: sending %s failed", check_id)


def _relay(data: bytes, caption: str):
    """(file_id, thumb_id, message_id) of the photo on the archive channel, or
    None (no channel set, Telegram unreachable — the bytes then stay here)."""
    try:
        from app.database import SessionLocal
        from app.services.leader_tasks import channel_chat_id
        from app.telegram_bot import bot
        with SessionLocal() as s:
            chan = channel_chat_id(s)
        if not chan:
            return None
        sent = bot.send_photo(chan, data, caption=caption[:1000] or None)
        sizes = sorted(sent.photo, key=lambda p: (p.width or 0) * (p.height or 0))
        full = sizes[-1]
        thumb = next((p for p in sizes if max(p.width or 0, p.height or 0) >= 320), full)
        return full.file_id, thumb.file_id, sent.message_id
    except Exception:  # noqa: BLE001
        log.warning("equipment clean: archive relay failed", exc_info=True)
        return None


def _photo_bytes(p: EquipmentCheckPhoto) -> Optional[bytes]:
    if p.data:
        return p.data
    if p.file_id:
        from app.services.leader_ai import fetch_bot_image
        return fetch_bot_image(p.file_id)[0]
    return None


def process(check_id: int) -> None:
    """Relay a sending's photos still held here, then judge it if it waits for
    the AI. Leased (`claimed_at`), so two workers never judge one sending."""
    from app.database import SessionLocal
    from app.services import equipment_clean
    from app.services.gemini import GeminiQuotaError
    with SessionLocal() as db:
        now = datetime.now(timezone.utc)
        got = (db.query(EquipmentCheck)
               .filter(EquipmentCheck.id == check_id,
                       or_(EquipmentCheck.claimed_at.is_(None), EquipmentCheck.claimed_at < now - LEASE))
               .update({"claimed_at": now}, synchronize_session=False))
        db.commit()
        if not got:
            return
        try:
            c = db.get(EquipmentCheck, check_id)
            e = db.get(Equipment, c.equipment_id) if c is not None else None
            if c is None or e is None:
                return
            name, inv, day, who = title(e), e.inv_code or "", c.day, c.author_name or ""
            tag = f"{c.round_no or 1}-raund" + (" · buzilgan" if c.broken else "")
            held = [(p.id, p.data) for p in (db.query(EquipmentCheckPhoto).filter_by(check_id=check_id)
                                            .order_by(EquipmentCheckPhoto.slot))
                    if p.data and not p.file_id]
            db.commit()   # hand the connection back for the network waits

            for n, (pid, data) in enumerate(held, start=1):
                caption = " · ".join(x for x in ("Uskuna tozaligi", inv, name, day.strftime("%d.%m.%Y"),
                                                 tag, who, f"{n}/{len(held)}") if x)
                relayed = _relay(data, caption)
                if relayed:
                    p = db.get(EquipmentCheckPhoto, pid)
                    p.file_id, p.thumb_id, p.tg_message_id = relayed
                    db.commit()

            c = db.get(EquipmentCheck, check_id)
            if c.status == "pending" and not equipment_clean.available():
                # the AI is switched off on «AI kalitlari»: the page says it has
                # not answered yet, and the sweep reads the photos once it is back
                c.error = "ai_off"
                db.commit()
            elif c.status == "pending":
                images = [(raw, "image/jpeg") for raw in
                          (_photo_bytes(p) for p in db.query(EquipmentCheckPhoto).filter_by(check_id=check_id)
                           .order_by(EquipmentCheckPhoto.slot)) if raw]
                db.commit()
                try:
                    v = equipment_clean.judge(images, name=name, inv_code=inv)
                except GeminiQuotaError as exc:
                    c = db.get(EquipmentCheck, check_id)
                    c.error = f"quota: {exc}"[:200]
                except Exception as exc:  # noqa: BLE001 — counted; the sweep tries again
                    c = db.get(EquipmentCheck, check_id)
                    c.tries = (c.tries or 0) + 1
                    c.error = (str(exc) or exc.__class__.__name__)[:200]
                    if c.tries >= MAX_TRIES:
                        c.status = "unclear"
                        c.verdict = {"flags": ["ai_failed"], "findings": [], "reasons": {}}
                        c.judged_at = datetime.now(timezone.utc)
                else:
                    c = db.get(EquipmentCheck, check_id)
                    c.status = v.status if v.status in STATUSES else "unclear"
                    c.verdict = v.as_dict()
                    c.error = None
                    c.judged_at = datetime.now(timezone.utc)
                db.commit()
            if c.status != "pending":
                # nothing more will read them here: the channel copy is the one kept
                (db.query(EquipmentCheckPhoto)
                 .filter(EquipmentCheckPhoto.check_id == check_id, EquipmentCheckPhoto.file_id.isnot(None))
                 .update({"data": None}, synchronize_session=False))
                db.commit()
        finally:
            db.rollback()
            db.query(EquipmentCheck).filter(EquipmentCheck.id == check_id).update(
                {"claimed_at": None}, synchronize_session=False)
            db.commit()


def sweep() -> None:
    """Every 5 minutes: a sending still waiting for the AI or the channel (a
    restart mid-way, Telegram or the AI down) is tried again."""
    from app.database import SessionLocal
    with SessionLocal() as db:
        since = today() - timedelta(days=SWEEP_DAYS)
        waiting = {cid for (cid,) in db.query(EquipmentCheck.id)
                   .filter(EquipmentCheck.day >= since, EquipmentCheck.status == "pending")}
        waiting |= {cid for (cid,) in db.query(EquipmentCheckPhoto.check_id)
                    .join(EquipmentCheck, EquipmentCheck.id == EquipmentCheckPhoto.check_id)
                    .filter(EquipmentCheck.day >= since, EquipmentCheckPhoto.data.isnot(None),
                            EquipmentCheckPhoto.file_id.is_(None))}
    for cid in sorted(waiting):
        _safely(cid)


def register_jobs() -> None:
    """The retry sweep. Mirrored in passenger_wsgi.py."""
    try:
        from app.scheduler import schedule_interval
        schedule_interval("equipment-clean-sweep", sweep, minutes=5)
    except Exception:  # noqa: BLE001
        log.exception("equipment clean: could not register the sweep")


# ── a photo's bytes ──────────────────────────────────────────────────────────
def thumb_of(data: bytes) -> bytes:
    from PIL import Image
    img = Image.open(io.BytesIO(data))
    img.thumbnail((THUMB_SIDE, THUMB_SIDE))
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=80)
    return buf.getvalue()


def photo_bytes(file_id: Optional[str], thumb_id: Optional[str], data: Optional[bytes],
                thumb: bool) -> bytes:
    """A photo for the page: the archive's own copy, or the bytes held here.
    Plain values, so the caller can hand its connection back first."""
    from app.services.leader_ai import fetch_bot_image
    if thumb:
        if thumb_id:
            return fetch_bot_image(thumb_id)[0]
        raw = data if data else (fetch_bot_image(file_id)[0] if file_id else None)
        if raw is None:
            raise ValueError("no photo")
        return thumb_of(raw)
    if file_id:
        return fetch_bot_image(file_id)[0]
    if data:
        return data
    raise ValueError("no photo")
