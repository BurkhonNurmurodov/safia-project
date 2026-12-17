"""«Uskunalar tozaligi» — «Sozlash»: a machine registered with its own photos
before anybody owes photos of it (2026-12-16, docs/equipment-clean.md
«Setup photos»).

The operator: «To set up every equipment, first Automation Specialists must
upload 3 images of the equipment for AI to understand how the equipment looks
like. If the responsible people uploads different kind of equipments it should
reject and ask to take pictures again. After the equipment is fully set and
responsible people are assigned, the person starts to owe images to upload on
time.» The rulings, asked the same day:

- **Who** — the special role «Automation Specialist», through its one power
  `equipment.setup` (`capabilities.CAP_EQUIPMENT_SETUP`); admins always.
- **The photos** — TWO sets of :data:`PHOTOS` (the operator, the same evening:
  «To set up equipments they upload 3 clean and 3 unclean images per
  equipment»), each shot with the in-app camera like the daily ones and sent
  on its own, in either order — the machine is dirty before its cleaning and
  clean after, hours apart: «clean» (:data:`KINDS`) and «dirty» (the machine
  NOT clean). The AI reads each once (`equipment_clean.judge_setup`): ONE
  machine — the machine of the other set when that one is in force (`mixed`
  when not) — readable, and clean / showing residue (`not_dirty` when the
  unclean set shows none; traces are enough) → `ok`; anything else →
  `rejected` with its reason, shot again.
- **Once per machine, for both shifts.** An accepted set is the machine's
  (`equipment.setup_id` / `setup_dirty_id`); a newer one replaces its kind
  only once accepted, so a machine never drops out of owing while its new
  photos are read.
- **Fully set** — per shift: BOTH sets, the shift's person, its three windows
  (its own or the defaults — `equipment_clean_day.missing`). A machine set up
  with the clean set alone that afternoon paused again until its unclean set
  came. The slot then owes from the round
  still running («Immediately»; `first_round`). Every machine without setup
  photos stopped owing on the day this shipped («Pause until set up»).
- **A daily photo of another machine** (another kind, or a clearly different
  model — two identical machines of one model cannot be told apart and pass)
  is «unclear» with `other_machine`, sent again, and fails the round's first
  try like any unclear one. The daily photos are judged beside BOTH sets: the
  clean one says which machine and how it looks clean, the unclean one what
  dirt on it looks like — and that a mark in both is the machine's own.
"""
from __future__ import annotations

import hashlib
import logging
import threading
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import Equipment, EquipmentSetup, EquipmentSetupPhoto
from app.services import equipment_cells
from app.services import equipment_clean_day as ecd

log = logging.getLogger(__name__)

PHOTOS = 3
KINDS = ("clean", "dirty")          # the machine cleaned · the machine NOT clean
STATUSES = ("pending", "ok", "rejected")
SWEEP_DAYS = 7                       # how far back a waiting setup is retried
LEASE = timedelta(minutes=5)


def can_setup(db: Session, payload: Optional[dict]) -> bool:
    """May the caller register machines? Admins and `equipment.setup`."""
    from app.capabilities import CAP_EQUIPMENT_SETUP, is_admin_or
    return bool(payload) and is_admin_or(db, payload, CAP_EQUIPMENT_SETUP)


def in_force(e: Equipment, kind: str) -> Optional[int]:
    """The accepted set of `kind` the machine has — its setup id, or None."""
    return e.setup_dirty_id if kind == "dirty" else e.setup_id


def _put_in_force(e: Equipment, kind: str, setup_id: int) -> None:
    if kind == "dirty":
        e.setup_dirty_id = setup_id
    else:
        e.setup_id = setup_id


def other(kind: str) -> str:
    return "clean" if kind == "dirty" else "dirty"


# ── the photos of a setup ────────────────────────────────────────────────────
def photo_ids(db: Session, setup_ids) -> dict[int, list[int]]:
    """{setup: its photo ids, in the order shot}."""
    ids = sorted({i for i in setup_ids or () if i})
    out: dict[int, list[int]] = {}
    if not ids:
        return out
    for pid, sid in (db.query(EquipmentSetupPhoto.id, EquipmentSetupPhoto.setup_id)
                     .filter(EquipmentSetupPhoto.setup_id.in_(ids))
                     .order_by(EquipmentSetupPhoto.setup_id, EquipmentSetupPhoto.slot)):
        out.setdefault(sid, []).append(pid)
    return out


def machine_photos(db: Session, setup_id: Optional[int]) -> list[tuple]:
    """The setup's photos as plain values [(photo id, file_id, data)] — the
    caller hands its connection back before fetching them."""
    if not setup_id:
        return []
    return [(p.id, p.file_id, p.data) for p in
            db.query(EquipmentSetupPhoto).filter_by(setup_id=setup_id).order_by(EquipmentSetupPhoto.slot)]


# The machine's photos go to the AI with every sending of it (nine a shift):
# kept here, a few machines' worth, so Telegram is asked once per machine.
_KEEP = 48
_kept: "OrderedDict[int, bytes]" = OrderedDict()
_kept_lock = threading.Lock()


def photo_bytes_of(photos: list[tuple]) -> list[tuple[bytes, str]]:
    """[(bytes, mime)] of :func:`machine_photos`' rows — a photo that cannot be
    fetched is left out (the judge then compares with what it has)."""
    from app.services.leader_ai import fetch_bot_image
    out = []
    for pid, file_id, data in photos:
        with _kept_lock:
            raw = _kept.get(pid)
            if raw is not None:
                _kept.move_to_end(pid)
        if raw is None:
            try:
                raw = data or (fetch_bot_image(file_id)[0] if file_id else None)
            except Exception:  # noqa: BLE001 — Telegram unreachable: judged without it
                log.warning("equipment setup: photo %s not fetched", pid, exc_info=True)
                raw = None
            if raw:
                with _kept_lock:
                    _kept[pid] = raw
                    while len(_kept) > _KEEP:
                        _kept.popitem(last=False)
        if raw:
            out.append((raw, "image/jpeg"))
    return out


# ── what the «Sozlash» tab reads ─────────────────────────────────────────────
def _setup_wire(s: Optional[EquipmentSetup], photos: list[int]) -> Optional[dict]:
    if s is None:
        return None
    v = s.verdict or {}
    return {"id": s.id, "kind": s.kind or "clean", "status": s.status, "photos": photos,
            "at": s.created_at.isoformat() if s.created_at else None,
            "judged_at": s.judged_at.isoformat() if s.judged_at else None,
            "by": s.author_name or "", "waiting": bool(s.status == "pending" and s.error),
            "verdict": {k: v.get(k) for k in ("flags", "level", "findings", "reasons", "alike")} if v else None}


def reach(db: Session, payload: dict) -> Optional[set[int]]:
    """The units whose machines a specialist sets up — every machine (None),
    or a plant-bound viewer's plant. Not the day's reach: a leader or a
    brigadir given the role sets up the plant's machines, not only their own."""
    from app.services import factory_scope
    ids = factory_scope.viewer_unit_ids(db, payload)
    return None if ids is None else set(ids)


def machines(db: Session, payload: dict) -> dict:
    """THE answer of `GET /api/equipment-clean/setup`: every machine in the
    caller's reach with its two sets (`sets[kind]` — the one in force `now`,
    and the latest attempt `last` when that is newer), and per shift its
    person, windows, and what it still lacks."""
    units = reach(db, payload)
    by_code = equipment_cells.cells(db)
    from app.models import Manager
    factory_of = dict(db.query(Manager.id, Manager.factory_id).all())
    rows = []
    for e in db.query(Equipment).order_by(Equipment.id):
        link, unit = ecd.unit_of(e, by_code)
        if units is not None and unit not in units:
            continue
        rows.append((e, link, unit))
    ids = [e.id for e, _, _ in rows]
    latest: dict[tuple[int, str], EquipmentSetup] = {}
    if ids:
        for s in (db.query(EquipmentSetup).filter(EquipmentSetup.equipment_id.in_(ids))
                  .order_by(EquipmentSetup.equipment_id, EquipmentSetup.id)):
            latest[(s.equipment_id, s.kind or "clean")] = s
    held = [i for e, _, _ in rows for i in (e.setup_id, e.setup_dirty_id) if i]
    current = {s.id: s for s in db.query(EquipmentSetup).filter(EquipmentSetup.id.in_(held or [0]))}
    pics = photo_ids(db, set(current) | {s.id for s in latest.values()})

    def one_set(e: Equipment, kind: str) -> dict:
        sid = in_force(e, kind)
        now_s = current.get(sid) if sid else None
        last = latest.get((e.id, kind))
        return {"now": _setup_wire(now_s, pics.get(now_s.id, [])) if now_s else None,
                "last": (_setup_wire(last, pics.get(last.id, []))
                         if last and (not now_s or last.id != now_s.id) else None)}

    out = []
    for e, link, unit in rows:
        out.append({
            "id": e.id, "name": ecd.title(e), "inv": e.inv_code or "", "serial": e.serial or "",
            "cells": link["cells"], "bolims": link["cell_bolims"], "unit": unit,
            "brigadir": link["cell_brigadir"], "factory": factory_of.get(unit) if unit else None,
            "sets": {k: one_set(e, k) for k in KINDS},
            "shifts": {str(sh): {"person": ecd.person_of(e, sh)[1] or None,
                                 "times": ecd.times_of(e, sh) or "",
                                 "needs": ecd.missing(e, sh),
                                 "since": ecd.ready_at(e, sh).isoformat() if ecd.ready_at(e, sh) else None}
                       for sh in ecd.SHIFTS},
        })
    return {"rows": out, "photos": PHOTOS, "kinds": list(KINDS)}


def may_read(db: Session, payload: dict, viewer_key: Optional[str], e: Equipment) -> bool:
    """A setup's photos: whoever sets machines up, and whoever may read the
    machine's day (its people, the board in reach)."""
    return can_setup(db, payload) or ecd.may_read_item(db, payload, viewer_key, e)


# ── a setup sent ─────────────────────────────────────────────────────────────
def send(db: Session, e: Equipment, viewer_key: Optional[str], viewer_name: str,
         files: list[bytes], taken: Optional[list[Optional[str]]] = None,
         kind: str = "clean") -> EquipmentSetup:
    """File one set of three photos a machine is registered with — the machine
    clean or NOT clean (`kind`). Raises `equipment_clean_day.Refused` (the
    daily sending's codes: `photos`, `same_photo` — also a photo already in one
    of the machine's sets — `too_big`, `invalid_image`; `kind` for an unknown
    set, and `pending` while the last set of that kind is still being read).

    NO `old_photo` here (2026-12-17): a set may be photos the specialist
    already has, uploaded from the device («it should be also possible to
    upload existing images»), and those are older than the daily rounds'
    12 hours by nature. A set shows what the machine LOOKS like, which an old
    photo shows as well; the clock it carries is still kept (`taken_at`)."""
    from app.services.leader_checklist import normalize_image
    Refused = ecd.Refused
    if kind not in KINDS:
        raise Refused("kind")
    if (db.query(EquipmentSetup.id).filter(EquipmentSetup.equipment_id == e.id,
                                           EquipmentSetup.kind == kind,
                                           EquipmentSetup.status == "pending").first()):
        raise Refused("pending", status=409)
    if len(files) != PHOTOS:
        raise Refused("photos")
    shas: list[str] = []
    for i, raw in enumerate(files):
        if not raw or len(raw) > ecd.MAX_BYTES:
            raise Refused("too_big" if raw else "invalid_image", i)
        sha = hashlib.sha256(raw).hexdigest()
        if sha in shas:
            raise Refused("same_photo", i)
        shas.append(sha)
    kept = [i for i in (e.setup_id, e.setup_dirty_id) if i]
    if kept:
        used = {sha for (sha,) in db.query(EquipmentSetupPhoto.sha)
                .filter(EquipmentSetupPhoto.setup_id.in_(kept))}
        for i, sha in enumerate(shas):
            if sha in used:              # a photo of the other set sent as this one
                raise Refused("same_photo", i)
    said = list(taken or [])
    shots = []
    for i, raw in enumerate(files):
        when = ecd.taken_at(raw) or ecd.parse_taken(said[i] if i < len(said) else None)
        try:
            data = normalize_image(raw)
        except ValueError:
            raise Refused("invalid_image", i)
        shots.append((data, shas[i], when))
    s = EquipmentSetup(equipment_id=e.id, kind=kind, status="pending", author_key=viewer_key,
                       author_name=(viewer_name or "")[:200])
    db.add(s)
    db.flush()
    for i, (data, sha, when) in enumerate(shots):
        db.add(EquipmentSetupPhoto(setup_id=s.id, slot=i, data=data, sha=sha, taken_at=when))
    db.commit()
    db.refresh(s)
    return s


# ── the worker: the archive channel, then the AI ─────────────────────────────
_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="equipment-setup")


def kick(setup_id: int) -> None:
    _pool.submit(_safely, setup_id)


def _safely(setup_id: int) -> None:
    try:
        process(setup_id)
    except Exception:  # noqa: BLE001 — the sweep tries again
        log.exception("equipment setup: %s failed", setup_id)


def accept(db: Session, s: EquipmentSetup, now: Optional[datetime] = None) -> Optional[Equipment]:
    """Make an `ok` set the machine's own set of its kind and let its slots
    start owing once it has both. Commits."""
    e = db.get(Equipment, s.equipment_id)
    if e is None:
        return None
    _put_in_force(e, s.kind or "clean", s.id)
    ecd.sync_ready(e, now)
    db.commit()
    return e


def process(setup_id: int) -> None:
    """Relay a setup's photos still held here, then read it if it waits for
    the AI. Leased (`claimed_at`), like a daily sending."""
    from app.database import SessionLocal
    from app.services import equipment_clean
    from app.services.gemini import GeminiQuotaError
    with SessionLocal() as db:
        now = datetime.now(timezone.utc)
        got = (db.query(EquipmentSetup)
               .filter(EquipmentSetup.id == setup_id,
                       or_(EquipmentSetup.claimed_at.is_(None), EquipmentSetup.claimed_at < now - LEASE))
               .update({"claimed_at": now}, synchronize_session=False))
        db.commit()
        if not got:
            return
        try:
            s = db.get(EquipmentSetup, setup_id)
            e = db.get(Equipment, s.equipment_id) if s is not None else None
            if s is None or e is None:
                return
            name, inv, who = ecd.title(e), e.inv_code or "", s.author_name or ""
            kind = s.kind or "clean"
            # the machine's other set in force: the new one must be that machine
            twin_id = in_force(e, other(kind))
            twin = machine_photos(db, twin_id)
            held = [(p.id, p.data) for p in (db.query(EquipmentSetupPhoto).filter_by(setup_id=setup_id)
                                            .order_by(EquipmentSetupPhoto.slot))
                    if p.data and not p.file_id]
            db.commit()   # hand the connection back for the network waits

            for n, (pid, data) in enumerate(held, start=1):
                head = "Uskuna namunasi (iflos)" if kind == "dirty" else "Uskuna namunasi (toza)"
                caption = " · ".join(x for x in (head, inv, name, who, f"{n}/{len(held)}") if x)
                relayed = ecd._relay(data, caption)
                if relayed:
                    p = db.get(EquipmentSetupPhoto, pid)
                    p.file_id, p.thumb_id, p.tg_message_id = relayed
                    db.commit()

            s = db.get(EquipmentSetup, setup_id)
            judged = False
            if s.status == "pending" and not equipment_clean.available():
                s.error = "ai_off"
                db.commit()
            elif s.status == "pending":
                images = [(raw, "image/jpeg") for raw in
                          (ecd._photo_bytes(p) for p in db.query(EquipmentSetupPhoto).filter_by(setup_id=setup_id)
                           .order_by(EquipmentSetupPhoto.slot)) if raw]
                db.commit()
                ref = photo_bytes_of(twin) if twin else []
                try:
                    v = equipment_clean.judge_setup(
                        images, name=name, kind=kind,
                        machine=ref if kind == "dirty" else (), dirty=ref if kind == "clean" else ())
                except GeminiQuotaError as exc:
                    s = db.get(EquipmentSetup, setup_id)
                    s.error = f"quota: {exc}"[:200]
                except Exception as exc:  # noqa: BLE001 — counted; the sweep tries again
                    s = db.get(EquipmentSetup, setup_id)
                    s.tries = (s.tries or 0) + 1
                    s.error = (str(exc) or exc.__class__.__name__)[:200]
                    if s.tries >= ecd.MAX_TRIES:
                        s.status = "rejected"
                        s.verdict = {"flags": ["ai_failed"], "findings": [], "reasons": {}}
                        s.judged_at = datetime.now(timezone.utc)
                        judged = True
                else:
                    s = db.get(EquipmentSetup, setup_id)
                    s.status = "ok" if equipment_clean.setup_ok(v, kind) else "rejected"
                    s.verdict = {**v.as_dict(), "twin": twin_id if ref else None}
                    s.error = None
                    s.judged_at = datetime.now(timezone.utc)
                    judged = True
                db.commit()
                if judged and s.status == "ok":
                    accept(db, s)
                if judged:
                    _record(db, setup_id)
                    _tell(db, setup_id)
            s = db.get(EquipmentSetup, setup_id)
            if s.status != "pending":
                (db.query(EquipmentSetupPhoto)
                 .filter(EquipmentSetupPhoto.setup_id == setup_id, EquipmentSetupPhoto.file_id.isnot(None))
                 .update({"data": None}, synchronize_session=False))
                db.commit()
        finally:
            db.rollback()
            db.query(EquipmentSetup).filter(EquipmentSetup.id == setup_id).update(
                {"claimed_at": None}, synchronize_session=False)
            db.commit()


def _record(db: Session, setup_id: int) -> None:
    """The AI's answer as a «Jurnal» row — a machine set up moves who owes."""
    try:
        from app.services import action_log
        s = db.get(EquipmentSetup, setup_id)
        e = db.get(Equipment, s.equipment_id)
        action_log.record_system("config", f"equipment_clean.setup_{'ok' if s.status == 'ok' else 'rejected'}",
                                 db=db, target_kind="equipment", target_id=e.id, target_name=ecd.title(e),
                                 details=[("set", s.kind or "clean"), ("by", s.author_name or ""),
                                          ("flags", ", ".join((s.verdict or {}).get("flags") or []))])
    except Exception:  # noqa: BLE001
        db.rollback()
        log.exception("equipment setup: recording %s", setup_id)


def _tell(db: Session, setup_id: int) -> None:
    """The AI's answer to the specialist who shot the photos, in the bot's
    chat and the bell. Never raises."""
    try:
        from telebot import types
        from app.config import settings
        from app.routers.staff import notify_profile
        s = db.get(EquipmentSetup, setup_id)
        e = db.get(Equipment, s.equipment_id) if s else None
        if s is None or e is None or not s.author_key:
            return
        machine = " · ".join(x for x in (ecd.title(e), e.inv_code or "") if x)
        flags = (s.verdict or {}).get("flags") or []
        kind = s.kind or "clean"
        if s.status == "ok":
            # both sets in: set up; one still missing: which to shoot next
            nkey = ("equipment_setup_ok" if e.setup_id and e.setup_dirty_id
                    else f"equipment_setup_{kind}_ok")
        elif "ai_failed" in flags:
            nkey = "equipment_setup_failed"
        else:
            nkey = "equipment_setup_dirty_rejected" if kind == "dirty" else "equipment_setup_rejected"
        url = f"{settings.webapp_url.rstrip('/')}/equipment-clean?tab=setup&m={e.id}"
        label = {"uz": "Sozlash", "uz_cyrl": "Созлаш", "ru": "Настройка", "en": "Setup"}
        notify_profile(db, s.author_key, nkey,
                       {"machine": machine, "reasons": (s.verdict or {}).get("reasons") or {}},
                       type="success" if s.status == "ok" else "warning",
                       subject=("equipment_clean", "setup"),
                       markup_fn=lambda lang: types.InlineKeyboardMarkup().add(types.InlineKeyboardButton(
                           label.get(lang, label["uz"]), web_app=types.WebAppInfo(url=url))))
    except Exception:  # noqa: BLE001
        db.rollback()
        log.exception("equipment setup: telling %s", setup_id)


def sweep() -> None:
    """With the daily sweep: a setup still waiting for the AI or the channel."""
    from app.database import SessionLocal
    with SessionLocal() as db:
        since = datetime.now(timezone.utc) - timedelta(days=SWEEP_DAYS)
        waiting = {sid for (sid,) in db.query(EquipmentSetup.id)
                   .filter(EquipmentSetup.created_at >= since, EquipmentSetup.status == "pending")}
        waiting |= {sid for (sid,) in db.query(EquipmentSetupPhoto.setup_id)
                    .join(EquipmentSetup, EquipmentSetup.id == EquipmentSetupPhoto.setup_id)
                    .filter(EquipmentSetup.created_at >= since, EquipmentSetupPhoto.data.isnot(None),
                            EquipmentSetupPhoto.file_id.is_(None))}
    for sid in sorted(waiting):
        _safely(sid)
