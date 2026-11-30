"""«Nuqsonlar» (/defects, 2026-11-30) — a cell's brak per SKU per day.

The operator's paper «Контрольный лист» on the platform: a leader picks ONE
cell and ONE of its SKUs, and types, per day, how much of each defect the line
had. docs/defects.md holds every ruling; this module is the arithmetic and the
storage, `routers/defects.py` decides who may see and change what.

* **An SKU is a catalog LINE of the cell** — the line's quantity identity
  (`pp_calc.daily_key`, its work centre, `pp_calc.line_keys`), so two
  operations of one SKU are two entries, and a catalog edit carries the
  defects with the line (:func:`carry`, called from
  `production._carry_manual_quantities` beside the typed ПЛАН/ФАКТ).
* **Which lines stand in a cell** — the unit the cell stood in that day
  (`cell_links`), its work centre (`cells.sap_code`), and its letter: a
  lettered cell takes its letter's lines and the unlettered ones
  (`wc_group.in_scope`'s rule).
* **The plan and the fact are «Zagruzka fayli»'s** — resolved by the very loop
  the загрузка reads (`pp_calc.line_facts` over `zagruzka_source`'s inputs), so
  a line's numbers here are the numbers on its row there.
* **A row stands from the day it is added** (`DefectRow`, from the cell's
  today on) and a removal ends it before today: neither touches a past day.
* **Empty means 0** — a cleared value is a deleted `DefectCount`.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Iterable, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import DefectCount, DefectName, DefectRow
from app.services import cell_links, pp_calc, zagruzka_source
from app.services.cell_lookup import norm_code
from app.services.wc_group import norm_group as _norm_group
from app.translit import transliterate_text

# Units counted in tenths; every other unit (dona, qozon, none stated) is whole.
DECIMAL_UOMS = frozenset({"kg", "litr"})
SEP = "\t"   # an SKU id is its three identity parts — no part ever holds a tab


# ── identities and calendars ─────────────────────────────────────────────────

def sku_id(ident: tuple) -> str:
    return SEP.join(ident)


def parse_sku(value) -> Optional[tuple]:
    parts = str(value or "").split(SEP)
    return tuple(parts) if len(parts) == 3 and parts[0] else None


def week_of(d: date) -> list[date]:
    mon = d - timedelta(days=d.weekday())
    return [mon + timedelta(days=i) for i in range(7)]


def month_of(d: date) -> list[date]:
    first = d.replace(day=1)
    nxt = (first + timedelta(days=32)).replace(day=1)
    return [first + timedelta(days=i) for i in range((nxt - first).days)]


def norm_group(value) -> Optional[str]:
    """`wc_group.norm_group` that never raises on a stored oddity."""
    try:
        return _norm_group(value)
    except Exception:
        return (str(value or "").strip().upper() or None)


def decimals(uom: Optional[str]) -> int:
    return 1 if uom in DECIMAL_UOMS else 0


def name_key(name: str) -> str:
    """One spelling per defect: the Latin form, folded — «Катта размер» and
    «katta razmer» are one defect in the shared list."""
    return " ".join(transliterate_text(str(name or ""), "uz").lower().replace("ʻ", "'").split())


# ── the cell's lines and their quantities ────────────────────────────────────

def cell_lines(db: Session, cell, days: Iterable[date]) -> dict[tuple, dict]:
    """``{identity: {sap_code, name, op, labor, uom, days: {date: (plan, fact)}}}``
    — every catalog line standing in `cell` on any of `days`, with its ПЛАН and
    ФАКТ on each day it had a quantity row. A day missing from `days` of a
    line = nothing typed there (0)."""
    days = sorted(set(days))
    code = norm_code(cell.sap_code)
    if not days or not code:
        return {}
    unit_on = {d: cell_links.value_on(cell, "manager_id", d) for d in days}
    letter_on = {d: norm_group(cell_links.letter_on(cell, d)) for d in days}
    units = {u for u in unit_on.values() if u}
    if not units:
        return {}
    prods, shared, per_line = zagruzka_source._labor_inputs(db, units, days[0], days[-1])
    out: dict[tuple, dict] = {}
    for mid, products, sh, pl in zagruzka_source._per_span(prods, shared, per_line):
        keys = pp_calc.line_keys(products)
        mine = {}
        for p in products:
            if p.active and norm_code(p.work_center) == code:
                mine[(pp_calc.daily_key(p.sap_code, p.name), p.work_center or "",
                      keys.get(p.id, ""))] = p
        if not mine:
            continue
        # Every line of the cell, a Трудоемкость or not — a plan is a plan
        # (`_lines_of` drops the labor-less ones: they have no minutes).
        lbk, sap_off = {}, set()
        for (qk, wc, lk), p in mine.items():
            lbk.setdefault((wc, qk), []).append((lk, float(p.labor_time or 0)))
            if not pp_calc.takes_sap(p.sap_code, p.auto_fill):
                sap_off.add((wc, qk, lk))

        def emit(wc, qk, lk, d, qp, qa, _pv, _av, mid=mid, mine=mine):
            if unit_on.get(d) != mid:
                return
            p = mine[(qk, wc, lk)]
            mark, grp = letter_on.get(d), norm_group(p.wc_group)
            if mark and grp and grp != mark:
                return
            rec = out.setdefault((qk, wc, lk), {"days": {}})
            rec["days"][d] = (float(qp or 0), float(qa or 0))
            rec.update(sap_code=p.sap_code or "", name=" ".join(str(p.name or "").split()),
                       op=(p.op or "").strip() or None, uom=p.uom,
                       labor=float(p.labor_time) if p.labor_time is not None else None)

        pp_calc.line_facts(lbk, sh, pl, emit, 60.0, sap_off)
    return out


def worked(rec: dict, d: date) -> bool:
    """The line had a ПЛАН or a ФАКТ on `d` — the day it may carry defects."""
    plan, fact = rec["days"].get(d, (0.0, 0.0))
    return plan > 0 or fact > 0


def listed(lines: dict[tuple, dict], days: Iterable[date]) -> list[dict]:
    """The SKU filter: the lines with a plan or a fact on any of `days`, named
    by SKU, then operation (or Трудоемкость) where the cell has the same SKU
    twice."""
    days = list(days)
    keep = [(ident, rec) for ident, rec in lines.items() if any(worked(rec, d) for d in days)]
    twice = {}
    for ident, rec in keep:
        twice[rec["name"]] = twice.get(rec["name"], 0) + 1
    out = []
    for ident, rec in keep:
        extra = None
        if twice[rec["name"]] > 1:
            extra = rec["op"] or (("%g" % rec["labor"]) if rec["labor"] is not None else None)
        out.append({"id": sku_id(ident), "name": rec["name"], "sap_code": rec["sap_code"],
                    "op": extra, "uom": rec["uom"]})
    out.sort(key=lambda s: (s["name"].lower(), s["op"] or ""))
    return out


# ── the rows, the counts and the figures ─────────────────────────────────────

def _line_filter(q, model, cell_id: int, ident: tuple):
    return q.filter(model.cell_id == cell_id, model.qty_key == ident[0],
                    model.work_center == ident[1], model.line_key == ident[2])


def spans(db: Session, cell_id: int, ident: tuple) -> list[DefectRow]:
    return _line_filter(db.query(DefectRow), DefectRow, cell_id, ident).all()


def stands(row: DefectRow, d: date) -> bool:
    return row.from_date <= d and (row.to_date is None or d < row.to_date)


def counts(db: Session, cell_id: int, ident: tuple, lo: date, hi: date) -> dict:
    """``{(defect_id, date): value}``."""
    q = _line_filter(db.query(DefectCount.defect_id, DefectCount.date, DefectCount.value),
                     DefectCount, cell_id, ident)
    return {(r.defect_id, r.date): float(r.value)
            for r in q.filter(DefectCount.date >= lo, DefectCount.date <= hi).all()}


def figures(rows: list[DefectRow], cnt: dict, rec: Optional[dict], days: list[date]) -> dict:
    """Per day: brak (None where no defect stood — nothing was asked that day),
    the ФАКТ (None until typed) and brak % of it; plus the period's totals over
    the days a defect stood. Empty means 0."""
    per_day, tb, tf, pb = {}, 0.0, 0.0, 0.0
    for d in days:
        live = {r.defect_id for r in rows if stands(r, d)}
        brak = round(sum(cnt.get((i, d), 0.0) for i in live), 1) if live else None
        fact = (rec["days"].get(d, (0.0, 0.0))[1] if rec else 0.0) or None
        pct = (brak * 100.0 / fact) if (brak is not None and fact) else None
        per_day[d.isoformat()] = {"brak": brak, "fact": fact, "pct": pct}
        if brak is not None:
            tb += brak
            if fact:            # the % pairs a day's brak with its own ФАКТ only:
                tf += fact      # today's brak before its ФАКТ is typed would
                pb += brak      # otherwise read high all shift
    any_day = any(v["brak"] is not None for v in per_day.values())
    total = {"brak": round(tb, 1) if any_day else None, "fact": tf or None,
             "pct": (pb * 100.0 / tf) if (any_day and tf) else None}
    return {"days": per_day, "total": total}


def order(rows: list[DefectRow]) -> list[int]:
    """The defect ids in their hand-set order (a defect's latest run's `pos`)."""
    pos = {}
    for r in rows:
        pos[r.defect_id] = max(pos.get(r.defect_id, -1), r.pos or 0)
    return sorted(pos, key=lambda i: (pos[i], i))


# ── the shared list ──────────────────────────────────────────────────────────

def find_or_create_name(db: Session, name: str, by_key: Optional[str],
                        by_name: Optional[str]) -> DefectName:
    """The defect called `name` in the shared list, created with the next code
    (D01, D02, …) when nobody has it yet."""
    want = name_key(name)
    for n in db.query(DefectName).all():
        if name_key(n.name) == want:
            return n
    for _ in range(3):
        top = max((int(c[1:]) for (c,) in db.query(DefectName.code).all()
                   if c[1:].isdigit()), default=0)
        row = DefectName(code=f"D{top + 1:02d}", name=" ".join(name.split()),
                         created_by_key=by_key, created_by_name=by_name)
        try:
            with db.begin_nested():
                db.add(row)
                db.flush()
            return row
        except IntegrityError:   # another session took that code a moment ago
            continue
    raise RuntimeError("could not give the defect a code")


# ── a catalog edit moves the line: its defects go with it ────────────────────

def carry(db: Session, mid: int, moves: dict, since: Optional[date]) -> int:
    """Re-key every defect of a line whose catalog identity changed —
    `moves` = ``{old identity: new identity}`` from
    `production._carry_manual_quantities`, `since` the day the edit counts from
    (None = every date). A day before `since` keeps the identity its catalog
    had, as the typed quantities do; a run standing across `since` is split
    there. Only the cells of unit `mid` move — an identity is the unit's own,
    and another unit may carry the same one. Never fails the catalog edit: a
    clash is left where it was. Returns how many stored values moved."""
    from app.models import Cell
    cells = [c for (c,) in db.query(Cell.id).filter(Cell.manager_id == mid).all()]
    if not cells or not moves:
        return 0
    try:
        with db.begin_nested():
            return _carry(db, cells, moves, since)
    except Exception:
        import logging
        logging.getLogger(__name__).exception("defects.carry: left in place (unit %s)", mid)
        return 0


def _carry(db: Session, cells: list, moves: dict, since: Optional[date]) -> int:
    moved = 0
    for old, new in moves.items():
        q = db.query(DefectCount).filter(DefectCount.cell_id.in_(cells),
                                         DefectCount.qty_key == old[0],
                                         DefectCount.work_center == old[1],
                                         DefectCount.line_key == old[2])
        if since is not None:
            q = q.filter(DefectCount.date >= since)
        taken = {(c.cell_id, c.defect_id, c.date) for c in db.query(DefectCount).filter(
            DefectCount.cell_id.in_(cells), DefectCount.qty_key == new[0],
            DefectCount.work_center == new[1], DefectCount.line_key == new[2]).all()}
        for c in q.all():
            if (c.cell_id, c.defect_id, c.date) in taken:
                continue        # the new identity already holds that day's count
            c.qty_key, c.work_center, c.line_key = new
            moved += 1
        for r in db.query(DefectRow).filter(DefectRow.cell_id.in_(cells),
                                            DefectRow.qty_key == old[0],
                                            DefectRow.work_center == old[1],
                                            DefectRow.line_key == old[2]).all():
            if r.to_date is not None and since is not None and r.to_date <= since:
                continue
            if since is None or r.from_date >= since:
                r.qty_key, r.work_center, r.line_key = new
            else:
                db.add(DefectRow(cell_id=r.cell_id, qty_key=new[0], work_center=new[1],
                                 line_key=new[2], defect_id=r.defect_id, from_date=since,
                                 to_date=r.to_date, pos=r.pos, created_by_key=r.created_by_key))
                r.to_date = since
            moved += 1
    db.flush()
    return moved
