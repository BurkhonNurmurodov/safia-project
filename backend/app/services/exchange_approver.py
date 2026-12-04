"""Who confirms a transfer of workers INTO a unit («Odam almashish» to a brigadir).

By default it is the receiving unit's own brigadir. The operator can hand that
right over to ANOTHER brigadir for a unit: the receiving brigadir then loses it
(no button, no card, the server refuses his tap) and the named brigadir gets it
in his place — on /staff (file and live days), on the Telegram card and in the
requests list. Admins, shift-managers' own rules and the «Ko'chirish
so'rovlarini ko'rib chiqish» grant are untouched.

First case (the operator, 2026-12-04): Suvonov Elshod's incoming transfers are
confirmed by Abdukarimov Sanjar — «take out this permission and give to
Abdukarimov Sanjar».

Stored as ONE `app_settings` row, `exchange_approver_units`: a JSON object
{"<receiving unit id>": <approving unit id>}. Unit ids, not names, so a rename
moves nothing.
"""
from __future__ import annotations

import json
from typing import Optional

SETTING_KEY = "exchange_approver_units"


def delegates(db) -> dict[int, int]:
    """{receiving unit → approving unit}. Never raises: a broken row means no
    hand-over, i.e. the receiving brigadir decides, as before."""
    from app.models import AppSetting
    try:
        row = db.query(AppSetting).filter_by(key=SETTING_KEY).first()
        raw = json.loads(row.value) if row and row.value else {}
        return {int(k): int(v) for k, v in raw.items() if v}
    except Exception:  # noqa: BLE001
        return {}


def approver_unit(db, target_manager_id: Optional[int]) -> Optional[int]:
    """The unit whose brigadir confirms a transfer INTO `target_manager_id`."""
    if not target_manager_id:
        return target_manager_id
    try:
        tid = int(target_manager_id)
    except (TypeError, ValueError):
        return target_manager_id
    return delegates(db).get(tid, tid)


def covered_units(db, manager_id: Optional[int]) -> list[int]:
    """The receiving units whose incoming transfers `manager_id`'s brigadir
    confirms: his own (unless handed away) plus every unit handed to him."""
    if not manager_id:
        return []
    d = delegates(db)
    out = [manager_id] if manager_id not in d else []
    out += [t for t, a in d.items() if a == manager_id and t != manager_id]
    return out


def handed_in(db, manager_id: Optional[int]) -> list[int]:
    """Units handed TO this brigadir (not his own) — the extra incoming
    transfers his requests list must show."""
    if not manager_id:
        return []
    return [t for t, a in delegates(db).items() if a == manager_id and t != manager_id]


def set_delegate(db, target_manager_id: int, approver_manager_id: Optional[int]) -> None:
    """Hand a unit's incoming transfers to another unit's brigadir (None = give
    them back). The caller commits."""
    from app.models import AppSetting
    d = delegates(db)
    if approver_manager_id and approver_manager_id != target_manager_id:
        d[int(target_manager_id)] = int(approver_manager_id)
    else:
        d.pop(int(target_manager_id), None)
    value = json.dumps({str(k): v for k, v in sorted(d.items())})
    row = db.query(AppSetting).filter_by(key=SETTING_KEY).first()
    if row:
        row.value = value
    else:
        db.add(AppSetting(key=SETTING_KEY, value=value))


# ── For serializers that hold no session: the map read once a minute ──────────
_CACHE: dict = {"at": 0.0, "map": {}}
_TTL = 60.0


def approver_of(target_manager_id: Optional[int]) -> Optional[int]:
    """`approver_unit` without a session — what a document's payload tells the
    page (`approver_manager_id`), so the «Tasdiqlash» button sits where the
    server will accept the tap. Read at most once a minute; never raises."""
    import time
    if not target_manager_id:
        return target_manager_id
    now = time.monotonic()
    if now - _CACHE["at"] > _TTL:
        try:
            from app.database import SessionLocal
            db = SessionLocal()
            try:
                _CACHE["map"] = delegates(db)
            finally:
                db.close()
        except Exception:  # noqa: BLE001
            pass
        _CACHE["at"] = now
    try:
        tid = int(target_manager_id)
    except (TypeError, ValueError):
        return target_manager_id
    return _CACHE["map"].get(tid, tid)
