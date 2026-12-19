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
"""
from __future__ import annotations

from collections import defaultdict
from typing import Iterable

from sqlalchemy.orm import Session

SHIFT_COLS = {1: ("responsible", "responsible_id"), 2: ("responsible2", "responsible2_id")}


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
