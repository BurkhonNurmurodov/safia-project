"""«Texnologlar biriktiruvi» — which technologist answers for which cell
(/technologists/cells, docs/technologists.md, 2026-12-04).

The operator's sheet «Список технологов» is drawn by technologist: a column
per person — name, shift, phone — and under it the cells they cover. The plant
asks it the other way round («who is 7416's technologist?», «which production
cells have nobody?»), so the platform keeps it as two tables —
`technologists` and `technologist_cells` — and reads them both ways: the page
`/technologists/cells` and the technologist tiles on a cell's own page.

`SEED` is that sheet as it was read on 2026-12-04, checked against the cells
register the same day:

  * names are the Verifix directory's, in the platform's «Surname Name» form,
    with that person's `employee_id` — 14 of the 15 were found there (three by
    their first name alone: «Мархабо», «Дильмурад» and «Ибрагимов Фаррух» —
    the only Marxabo, Dilmurod and Farrux among the technologists); «Басида
    опа» was not, and keeps the sheet's words;
  * codes are the sheet's, with the leading zero Excel dropped put back
    (811 → 0811). A code that names no ACTIVE cell ties nothing: on the day of
    the seed those were 0611, 2311, 2322, 3711, 3811, 4615 and 5012 (not in the
    register) and 7016, 7621 (archived). Two rows of the sheet carry a name and
    no code («Афганка коржи», «Выпекания биск») and are not here at all.

`seed` runs once (`SEED_FLAG`); after it the page owns the data.
"""
from __future__ import annotations

from typing import Iterable, Optional

from sqlalchemy.orm import Session

SHIFTS = (1, 2, 3)

# (name, Verifix employee_id, phone, shifts, the sheet's cell codes)
SEED = (
    ("Raximova Xilola", "2673", "998576116", "1",
     "0811 0812 4411 4412 4413 4414 4415"),
    ("Sultanova Viktoriya", "2675", "998046824", "1",
     "4313 4314 4611 4612 4613 4614 4615 7511 7314 4316"),
    ("Rasulova Barno", "3318", "935419373", "1",
     "1611 1612 1613 1621 8219 0611"),
    ("Salixova Oytula", "2674", "909192122", "2",
     "7214 7211 6411 6811 6812 4315 4311 4312"),
    ("Ro'ziyeva Komila", "2265", "909841875", "1,2,3",
     "2511 2521 4511 2531 1511"),
    ("Mukimova Marxabo", "3301", "939920606", "",
     "8210 8217 8219 8222 8311 8610 8611 8213 8218 8613 8614 8011"),
    ("Yulvasxodjayeva Zarifa", "2686", "909199682", "1",
     "2611 2612 6911 6912 6913 7011 7012 7013 7014 7015 7016"),
    ("Ibragimjonov Farrux", "3172", "936866876", "1,2,3",
     "8821 9121 9122 9123 8623 9422 8920 8624 8221 8223 8225 8321 8622"),
    ("Basida opa", None, "", "1",
     "3911 4211 4111 4112 4113 4114 3811 3711"),
    ("Abayeva Sevara", "2680", "900059173", "1",
     "7418 5012 7415 7416 7417 7411 7412 7413 7414"),
    ("Raimov Dilmurod", "2341", "990445250", "2",
     "4121 4122 4123 4124 4221 7223 7521 4326 4521 7331 4422 4423 4424 7222 4321 4322 4323 4325"),
    ("Fayzullayeva Malika", "2248", "909870625", "2",
     "7425 7426 7421 7422 7423 7424 7321 2312 7311 7313 7323 2321 2322 2323 2311"),
    ("Dexqonov Kamoliddin", "2706", "999979763", "1,2,3",
     "7231 7621 8920 6821 6822 0822"),
    ("Muzaffarov Avazjon", "16797", "", "1,2",
     "9414 9423 9425 9426 9427 9429 7621 9411 9412 9413"),
    ("Kamolov Abror", "3006", "", "1",
     "8811 8812 8911"),
)

SEED_FLAG = "oneshot:technologist_cells_seed_dec04"

# The 19 Dec renewal — the list «Yacheyki bez texnologi» (written by Мунавар,
# forwarded by Abbos on 19 Dec 2026): every active cell the page then showed
# with NOBODY, each answered with its technologist or «нет». The operator:
# where ours and the list disagree, the list wins. So a cell the list names a
# technologist for gets exactly that one; a «нет» (or «-») cell gets none; a
# row left blank says nothing and is left alone (1614, 4712–4714, 4721–4727,
# 6668, 6866). Names are the list's, matched to the people already stored
# («Farrux Ibragimov» is Ibragimjonov Farrux, «Дильмурад» Raimov Dilmurod,
# «Басида» Basida opa, «Marxabo» Mukimova Marxabo). The list writes «- no cell»
# after 0612, 1622, 3921, 0910 and 1721; the operator reads it as «a cell
# without a technologist», like every other row — all five are active cells,
# handled as the list's other rows, and nothing is archived.
# The list dropped the leading zero of 0110–0114, 0911–0933; it is put back.
RENEW_DEC19 = (
    ("Rasulova Barno", "0612 1622 A0061"),
    ("Fayzullayeva Malika", "2811 2812 7121 7131 7312 7315"),
    ("Basida opa", "3921"),
    ("Raimov Dilmurod", "4324 4421"),
    ("Kamolov Abror", "4811 7212 8411 8421"),
    ("Salixova Oytula", "4911"),
    ("Dexqonov Kamoliddin", "6611 6621 6711 7213 7611 8322"),
    ("Abayeva Sevara", "6712 7111"),
    ("Ibragimjonov Farrux", "6722 6732 7221 7427 8121 9424"),
    ("Mukimova Marxabo", "8211"),
)
RENEW_DEC19_NONE = (
    "0020 0021 0022 0023 0024 0025 0026 0027 0028 0029 0030 0031 0032 0033 0034 0035 0036 0037 "
    "0110 0111 0112 0113 0114 0910 0911 0912 0913 0921 0923 0933 1411 1412 "
    "1711 1721 1811 1821 3411 3511 7711 7721 8898 9432 9888"
)
RENEW_DEC19_FLAG = "oneshot:technologist_cells_renew_dec19"


# ── what a person types ───────────────────────────────────────────────────────

def clean_name(v) -> str:
    return " ".join(str(v or "").split())[:120]


def clean_phone(v) -> str:
    """A phone as its digits. An Uzbek number is kept as its nine national
    digits («+998 90 919-96-82» and «909199682» are one number); anything else
    keeps the digits it was typed with (≤ 15)."""
    d = "".join(ch for ch in str(v or "") if ch.isdigit())
    if len(d) == 12 and d.startswith("998"):
        d = d[3:]
    return d[:15]


def clean_shifts(v) -> str:
    """«1,2,3» from a list or a string — the known shifts, each once, in order."""
    if v is None:
        return ""
    parts = v if isinstance(v, (list, tuple, set)) else str(v).replace(".", ",").replace("/", ",").split(",")
    got = set()
    for p in parts:
        try:
            n = int(str(p).strip())
        except (TypeError, ValueError):
            continue
        if n in SHIFTS:
            got.add(n)
    return ",".join(str(n) for n in sorted(got))


def shift_list(s: Optional[str]) -> list[int]:
    return [int(x) for x in (s or "").split(",") if x.strip().isdigit()]


def person_out(t) -> dict:
    return {"id": t.id, "name": t.name, "phone": t.phone or "", "shifts": shift_list(t.shifts),
            "employee_id": t.employee_id or None}


# ── reads ─────────────────────────────────────────────────────────────────────

def of_cell(db: Session, cell_id: int) -> list[dict]:
    """The technologists answering for ONE cell, by name — the cell page's tiles."""
    from app.models import Technologist, TechnologistCell
    rows = (db.query(Technologist)
            .join(TechnologistCell, TechnologistCell.technologist_id == Technologist.id)
            .filter(TechnologistCell.cell_id == cell_id)
            .order_by(Technologist.name, Technologist.id).all())
    return [person_out(t) for t in rows]


def visible_cells(db: Session, units: Optional[Iterable[int]] = None) -> list:
    """The ACTIVE cells a viewer reaches: all of them, or — for a viewer pinned
    to one plant — that plant's units' (`factory_scope.viewer_unit_ids`)."""
    from app.models import Cell
    q = db.query(Cell).filter(Cell.archived_at.is_(None))
    if units is not None:
        q = q.filter(Cell.manager_id.in_(sorted(set(units)) or [-1]))
    return q.order_by(Cell.verifix_code).all()


def board(db: Session, units: Optional[Iterable[int]] = None) -> dict:
    """The page's whole answer: every technologist with the cells they cover,
    and every active cell with its brigadir, shift, plant and technologists.
    An archived cell's ties stay stored and are simply not read."""
    from app.models import Manager, Technologist, TechnologistCell
    cells = visible_cells(db, units)
    ids = {c.id for c in cells}
    mgr = {m.id: m for m in db.query(Manager).all()}
    by_cell: dict[int, list[int]] = {}
    by_tech: dict[int, list[int]] = {}
    for tid, cid in db.query(TechnologistCell.technologist_id, TechnologistCell.cell_id).all():
        if cid in ids:
            by_cell.setdefault(cid, []).append(tid)
            by_tech.setdefault(tid, []).append(cid)
    people = db.query(Technologist).order_by(Technologist.name, Technologist.id).all()
    return {
        "technologists": [{**person_out(t), "cells": sorted(by_tech.get(t.id, []))} for t in people],
        "cells": [{
            "id": c.id, "code": c.verifix_code, "in_load": bool(c.in_load),
            "unit_id": c.manager_id,
            "brigadir": (mgr[c.manager_id].name if c.manager_id in mgr else None),
            "shift": (mgr[c.manager_id].shift if c.manager_id in mgr else None),
            "factory_id": (mgr[c.manager_id].factory_id if c.manager_id in mgr else None),
            "technologists": sorted(by_cell.get(c.id, [])),
        } for c in cells],
    }


# ── writes ────────────────────────────────────────────────────────────────────

def set_cells(db: Session, tech_id: int, cell_ids: Iterable[int], scope: Iterable[int]) -> tuple[list[int], list[int]]:
    """Make `cell_ids` the technologist's cells WITHIN `scope` (the cells the
    writer can see): a tie to a cell outside it — another plant's, an archived
    one — is left as it was. → (added, removed) cell ids."""
    from app.models import TechnologistCell
    scope = set(scope)
    want = {int(c) for c in cell_ids if int(c) in scope}
    rows = db.query(TechnologistCell).filter(TechnologistCell.technologist_id == tech_id).all()
    have = {r.cell_id for r in rows}
    removed = sorted((have & scope) - want)
    for r in rows:
        if r.cell_id in removed:
            db.delete(r)
    added = sorted(want - have)
    for cid in added:
        db.add(TechnologistCell(technologist_id=tech_id, cell_id=cid))
    return added, removed


def set_technologists(db: Session, cell_id: int, tech_ids: Iterable[int]) -> tuple[list[int], list[int]]:
    """Make `tech_ids` the cell's technologists. → (added, removed) ids."""
    from app.models import TechnologistCell
    want = {int(t) for t in tech_ids}
    rows = db.query(TechnologistCell).filter(TechnologistCell.cell_id == cell_id).all()
    have = {r.technologist_id for r in rows}
    removed = sorted(have - want)
    for r in rows:
        if r.technologist_id in removed:
            db.delete(r)
    added = sorted(want - have)
    for tid in added:
        db.add(TechnologistCell(technologist_id=tid, cell_id=cell_id))
    return added, removed


# ── the one-time seed ─────────────────────────────────────────────────────────

def seed(db: Session) -> tuple[int, int]:
    """Create the sheet's technologists (by name, never twice) and tie each to
    the ACTIVE cells its codes name. → (technologists created, ties made). A
    code with no active cell ties nothing; a tie that exists is left alone."""
    from app.models import Cell, Technologist, TechnologistCell
    have = {t.name: t for t in db.query(Technologist).all()}
    made = 0
    for name, eid, phone, shifts, _codes in SEED:
        if name in have:
            continue
        t = Technologist(name=name, employee_id=eid, phone=clean_phone(phone),
                         shifts=clean_shifts(shifts), updated_by="seed")
        db.add(t)
        have[name] = t
        made += 1
    db.flush()
    cells = {c.verifix_code: c.id
             for c in db.query(Cell.verifix_code, Cell.id).filter(Cell.archived_at.is_(None)).all()}
    tied = {(a, b) for a, b in db.query(TechnologistCell.technologist_id, TechnologistCell.cell_id).all()}
    ties = 0
    for name, _eid, _phone, _shifts, codes in SEED:
        t = have[name]
        for code in codes.split():
            cid = cells.get(code)
            if cid is None or (t.id, cid) in tied:
                continue
            db.add(TechnologistCell(technologist_id=t.id, cell_id=cid))
            tied.add((t.id, cid))
            ties += 1
    return made, ties


def renew(db: Session, ties=RENEW_DEC19, none: str = RENEW_DEC19_NONE) -> dict:
    """Make a list's answer each named cell's whole answer: `ties` gives a
    stored technologist (by name) the ACTIVE cells its codes name, as that
    cell's ONLY technologist; `none` codes are left with nobody. A code with no
    active cell, or a name nobody holds, ties nothing and is reported.
    → {"changed": [(code, removed names, added names)], "missing": [...]}"""
    from app.models import Cell, Technologist
    people = {t.name: t for t in db.query(Technologist).all()}
    names = {t.id: t.name for t in people.values()}
    cells = {c.verifix_code: c.id
             for c in db.query(Cell.verifix_code, Cell.id).filter(Cell.archived_at.is_(None)).all()}
    want: dict[str, list[int]] = {code: [] for code in none.split()}
    missing: list[str] = []
    for name, codes in ties:
        t = people.get(name)
        if t is None:
            missing.append(f"technologist {name}")
            continue
        for code in codes.split():
            want[code] = [t.id]
    changed = []
    for code, tids in want.items():
        cid = cells.get(code)
        if cid is None:
            missing.append(f"cell {code}")
            continue
        added, removed = set_technologists(db, cid, tids)
        if added or removed:
            changed.append((code, [names.get(i, str(i)) for i in removed],
                            [names.get(i, str(i)) for i in added]))
    db.flush()
    return {"changed": changed, "missing": missing}
