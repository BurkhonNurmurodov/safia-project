"""«Mas'ul shaxs» filled in from the operator's sheet — one-shot passes
(docs/equipment.md «Mas'ul shaxs from «Uskunalar ro'yxati — yangi» (2026-12-19)»).

On 2026-12-19 Abbos sent mr_karimoff's Google sheet «Uskunalar_royxati_Safia_-
_yangi_» with «put the people in the Mas'ul shaxs column onto the machines —
deadline today». The sheet's column F names one person per machine, sometimes
marked «1-…» / «2-smena …»; each name was matched BY HAND in a session to a
register row (serial, then name, within the sheet's room) and to ONE current
worker of the Verifix directory, and only those certain pairs are written here
as `(equipment id, shift, Verifix id)`. Cells naming several people with no
shift, or nobody the directory knows, are not here — they wait on Abbos's
answer and go in as a pass of their own.

**The sheet wins** (the operator, 2026-12-19): a machine whose shift already
had somebody else gets the sheet's person. The write is the page's own: the
directory's name copied beside the id, the shift's «Uskunalar tozaligi» slot
started afresh for a new person (`equipment_clean_day.sync_ready(reset=…)`),
the people tied to their profiles (`tie_people`) so they can open the page, and
one «equipment.updated» row in Jurnal per machine, with its changes — undoable
there like an edit on the page.

`add` and `fill_blank` (the same day, «Add the 11 machines») put the sheet's
machines the register lacked in as rows of their own and complete a row the
sheet names but the register left blank; their Jurnal entries are written by
`record` once the caller has committed.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Iterable, Optional

from sqlalchemy.orm import Session

SHIFT_COLS = {1: ("responsible", "responsible_id"), 2: ("responsible2", "responsible2_id")}
# The register's own columns a machine is added or completed with (no people:
# `apply` sets those, the page's way).
ROW_FIELDS = ("name_real", "name_doc", "serial", "status", "inv_code", "department",
              "brigadir", "leader", "cell_code")
STATUSES = ("", "a", "b", "c")   # routers/equipment.STATUSES


def _same(a: str, b: str) -> bool:
    return " ".join((a or "").split()).lower() == " ".join((b or "").split()).lower()


def add(db: Session, machines: Iterable[dict], *, reason: str) -> dict:
    """Add each machine the register does not hold yet — none with the same
    department, Doc name and serial — as «Uskuna qo'shish» would: one
    «equipment.created» row in Jurnal each, handed back in `log` for
    :func:`record` once the caller has committed (a Jurnal row is written on
    its own, so one written before a rollback would stand for nothing).
    Flushes, never commits. `machines`: dicts of :data:`ROW_FIELDS` plus a `key`.
    → {"ids": {key: equipment id}, "created": [titles], "found": [titles], "log": [...]}."""
    from app.models import Equipment

    rows = db.query(Equipment).all()
    out = {"ids": {}, "created": [], "found": [], "log": []}
    for m in machines:
        data = {k: " ".join(str(m.get(k) or "").split()) for k in ROW_FIELDS}
        if data["status"] not in STATUSES:
            raise ValueError(f"status {data['status']!r} for {m['key']}")
        title = f"{data['name_doc']} {data['serial']}".strip()
        hit = next((e for e in rows if _same(e.department, data["department"])
                    and _same(e.name_doc, data["name_doc"]) and _same(e.serial, data["serial"])), None)
        if hit is not None:
            out["ids"][m["key"]] = hit.id
            out["found"].append(f"#{hit.id} {title}")
            continue
        e = Equipment(**data)
        db.add(e)
        db.flush()
        rows.append(e)
        out["ids"][m["key"]] = e.id
        out["created"].append(f"#{e.id} {title} ({data['department']} · {data['cell_code']})")
        out["log"].append(dict(action="equipment.created", target_id=e.id,
                               target_name=data["name_doc"] or f"#{e.id}", reason=reason))
    return out


def fill_blank(db: Session, eid: int, expect: str, fields: dict, *, reason: str) -> Optional[list]:
    """Complete an existing row: each of `fields` written only where the row
    holds nothing. → the Jurnal entries for :func:`record` ([] when nothing was
    blank), or None — nothing touched — when the row is gone or its Doc name
    is no longer `expect` (somebody renamed or reused it since). Flushes,
    never commits."""
    from app.models import Equipment

    e = db.get(Equipment, eid)
    if e is None or not _same(e.name_doc, expect):
        return None
    changes = []
    for k, v in fields.items():
        if k not in ROW_FIELDS:
            raise ValueError(k)
        if not (getattr(e, k) or "").strip() and v:
            changes.append((k, getattr(e, k), v))
            setattr(e, k, v)
    db.flush()
    if not changes:
        return []
    return [dict(action="equipment.updated", target_id=e.id,
                 target_name=e.name_real or e.name_doc or f"#{e.id}", changes=changes, reason=reason)]


def record(db: Session, log: Iterable[dict]) -> None:
    """Write the Jurnal entries `add` / `fill_blank` handed back — after the
    commit."""
    from app.services import action_log

    for x in log:
        x = dict(x)
        action_log.record_system("config", x.pop("action"), db=db, target_kind="equipment", **x)


def parse(block: str) -> list[tuple[int, int, str]]:
    """«<equipment id> <shift> <Verifix id>  <anything — a note>» per line,
    blank lines and «#» lines skipped → [(eid, shift, vid)]."""
    out = []
    for line in block.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        eid, shift, vid = line.split()[:3]
        if int(shift) not in SHIFT_COLS:
            raise ValueError(f"shift {shift} in «{line}»")
        out.append((int(eid), int(shift), vid))
    return out


def apply(db: Session, assignments: Iterable[tuple[int, int, str]], *, reason: str) -> dict:
    """Write every assignment the register and the directory still allow.
    Commits. → a report: {set, same, replaced, missing, gone_people}."""
    from app.models import Equipment
    from app.services import action_log, equipment_clean_day, people

    by_id = people.directory(db)["by_id"]
    if not by_id:   # no directory read yet: write nothing, the flag stays unset
        raise RuntimeError("the Verifix directory is empty")
    want: dict[int, dict[int, str]] = defaultdict(dict)
    for eid, shift, vid in assignments:
        want[eid][shift] = vid
    rows = {e.id: e for e in db.query(Equipment).all()}
    rep = {"set": 0, "same": 0, "replaced": [], "missing": [], "gone_people": [], "vids": set()}
    for eid in sorted(want):
        e = rows.get(eid)
        if e is None:
            rep["missing"].append(f"#{eid}")
            continue
        title = e.name_real or e.name_doc or f"#{e.id}"
        changes, moved = [], []
        for shift, vid in sorted(want[eid].items()):
            p = by_id.get(vid)
            if not p or p.get("status") != "W":
                rep["gone_people"].append(f"#{eid} {title} · {shift}-smena: {vid}")
                continue
            name_k, id_k = SHIFT_COLS[shift]
            if getattr(e, id_k) == vid:
                rep["same"] += 1
                continue
            name = " ".join(str(p["name"] or "").split())[:120]
            old_name, old_id = getattr(e, name_k), getattr(e, id_k)
            if old_name or old_id:
                rep["replaced"].append(f"#{eid} {title} · {shift}-smena: {old_name or old_id} → {name}")
            changes += [(name_k, old_name, name), (id_k, old_id, vid)]
            setattr(e, name_k, name)
            setattr(e, id_k, vid)
            moved.append(shift)
            rep["set"] += 1
            rep["vids"].add(vid)
        if moved:
            equipment_clean_day.sync_ready(e, reset=moved)
            action_log.record_system("config", "equipment.updated", db=db, target_kind="equipment",
                                     target_id=e.id, target_name=title, changes=changes, reason=reason)
    db.commit()
    if rep["vids"]:
        equipment_clean_day.tie_people(db, rep["vids"])
    equipment_clean_day.forget()
    return rep
