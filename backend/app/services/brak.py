"""«Brak» (`/brak`) — the defect register and its analysis.

Every figure is computed here over `brak_records`, the platform's copy of the
quality department's sheet (`services/brak_sync.py`). Two readers:

- `build`   — the analysis of a period: what the defects cost, what was done
              with the product, who paid, the largest records, the causes, the
              days, the cells and products, and brigadir × cause;
- `records` — the register itself, paged, searched and sorted on the server
              (it is tens of thousands of rows).
- `totals`  — a period's headline alone, for «Hisobotlar»' cost of defects
              (the same sums `build` states, narrowable to units' cells).

ONE rule runs through both: **money is the sheet's «Реальная стоимость», and a
record the sheet has not priced counts as a record and as no money** — its
count is stated (`unpriced`) so a total never silently looks complete.

A quantity `brak_parse.mark_unusual` marked (100× the product's usual and
more) is still counted in every total — the platform does not decide it is a
typo. Its money is stated beside the total instead, so the reader sees how
much of a month rests on rows somebody should look at.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Iterable, Optional

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from app.models import BrakRecord as R
from app.models import Cell, Manager
from app.services import brak_parse as bp

MAX_DAYS = 1100             # three years — «Barcha vaqt» over the whole sheet
LARGEST = 8
TOP = 10
MATRIX_ROWS = 10
MATRIX_COLS = 8
SPARK_MONTHS = 13
PAGE_MAX = 200
EXPORT_MAX = 200_000
SORTS = ("day", "qty", "cost")


@dataclass(frozen=True)
class Filters:
    direction: frozenset = field(default_factory=frozenset)
    brigadir: frozenset = field(default_factory=frozenset)
    cell: frozenset = field(default_factory=frozenset)
    category: frozenset = field(default_factory=frozenset)
    decision: frozenset = field(default_factory=frozenset)
    paid: frozenset = field(default_factory=frozenset)
    product: Optional[str] = None
    unusual: bool = False
    unpriced: bool = False
    q: str = ""


def _in(col, values: Iterable[str]):
    """`col IN values`, where the page's «not stated» option ("") means NULL."""
    vals = [v for v in values if v]
    cond = col.in_(vals) if vals else None
    if any(not v for v in values):
        cond = col.is_(None) if cond is None else or_(cond, col.is_(None))
    return cond


def _conds(f: Filters) -> list:
    out = []
    for col, values in ((R.direction, f.direction), (R.brigadir, f.brigadir), (R.cell_code, f.cell),
                        (R.category, f.category), (R.decision, f.decision), (R.paid_by, f.paid)):
        if values:
            out.append(_in(col, values))
    if f.product:
        out.append(R.product == f.product)
    if f.unusual:
        out.append(R.unusual.is_(True))
    if f.unpriced:
        out.append(R.cost.is_(None))
    q = (f.q or "").strip()
    if q:
        like = f"%{q}%"
        out.append(or_(R.product.ilike(like), R.cell_code.ilike(like), R.reason.ilike(like),
                       R.guilty.ilike(like), R.brigadir.ilike(like), R.sap_code.ilike(like)))
    return out


# ── periods ──────────────────────────────────────────────────────────────────

def _month_start(d: date) -> date:
    return d.replace(day=1)


def month_end(d: date) -> date:
    return (d.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


_month_end = month_end


def _add_months(d: date, n: int) -> date:
    m = d.year * 12 + (d.month - 1) + n
    return date(m // 12, m % 12 + 1, 1)


def prev_period(d0: date, d1: date) -> tuple[date, date]:
    """The period the page compares with: the calendar month before a whole
    month (September for October, whatever their lengths), else the same
    number of days just before."""
    if d0.day == 1 and d1 == _month_end(d0):
        p1 = d0 - timedelta(days=1)
        return _month_start(p1), p1
    p1 = d0 - timedelta(days=1)
    return p1 - (d1 - d0), p1


def bounds(db: Session) -> dict:
    """The days the stored read holds, and the last day the sheet has priced."""
    lo, hi = db.query(func.min(R.day), func.max(R.day)).one()
    priced = db.query(func.max(R.day)).filter(R.cost.isnot(None)).scalar()
    return {"data_from": lo, "data_to": hi, "priced_to": priced}


# ── the analysis ─────────────────────────────────────────────────────────────

_cost = func.coalesce(func.sum(R.cost), 0.0)
_count = func.count(R.id)


def _daily(db: Session, f: Filters, lo: date, hi: date, extra: Iterable = ()) -> dict[date, tuple]:
    """Per day: (cost, records, unusual cost, unusual records, unpriced records).
    `extra` — conditions beyond the page's filters (`totals`' cells)."""
    rows = db.query(
        R.day, _cost, _count,
        func.coalesce(func.sum(case((R.unusual.is_(True), R.cost), else_=0.0)), 0.0),
        func.coalesce(func.sum(case((R.unusual.is_(True), 1), else_=0)), 0),
        func.coalesce(func.sum(case((R.cost.is_(None), 1), else_=0)), 0),
    ).filter(R.day >= lo, R.day <= hi, *_conds(f), *extra).group_by(R.day).all()
    return {r[0]: (float(r[1] or 0), int(r[2]), float(r[3] or 0), int(r[4] or 0), int(r[5] or 0)) for r in rows}


def _span(days: dict[date, tuple], lo: date, hi: date) -> dict:
    cost = n = ucost = un = unp = 0
    for d, v in days.items():
        if lo <= d <= hi:
            cost += v[0]; n += v[1]; ucost += v[2]; un += v[3]; unp += v[4]
    return {"cost": cost, "count": n, "unusual_cost": ucost, "unusual_count": un, "unpriced": unp}


def cells_of(units: Optional[Iterable[int]], shift: Optional[int]):
    """The Verifix codes of the cells of `units` (their unit TODAY,
    `cells.manager_id` — «Hisobotlar»' brak %'s own reading), of the units on
    `shift` when one is given — as a SELECT, so a plant's hundred-odd codes are
    never a literal list in a query. None when neither narrows: every record."""
    if units is None and shift is None:
        return None
    sel = select(Cell.verifix_code).where(Cell.verifix_code.isnot(None), Cell.manager_id.isnot(None))
    if units is not None:
        sel = sel.where(Cell.manager_id.in_(sorted(set(units))))
    if shift is not None:
        sel = sel.join(Manager, Manager.id == Cell.manager_id).where(Manager.shift == shift)
    return sel


def totals(db: Session, d0: date, d1: date, units: Optional[Iterable[int]] = None,
           shift: Optional[int] = None) -> Optional[dict]:
    """A period's headline as `build` states it — `_span` over `_daily`, the
    page's own sums: cost, records, the unusual quantities' cost and count, the
    records not priced. «Hisobotlar»' cost of defects (2026-12-08) reads it.

    Narrowed by `units` / `shift` to the records filed on those units' cells
    (`cells_of`); neither = EVERY record, the cell-less ones (retail,
    logistics) included — the page's total with nothing but the period picked.
    None when the copy holds no record at all (the sheet never read) — «no
    answer», never a 0."""
    if db.query(R.id).limit(1).first() is None:
        return None
    sel = cells_of(units, shift)
    extra = () if sel is None else (R.cell_code.in_(sel),)
    return _span(_daily(db, Filters(), d0, d1, extra), d0, d1)


def _grouped(db: Session, col, f: Filters, d0: date, d1: date, limit: Optional[int] = None) -> list[tuple]:
    q = db.query(col, _cost, _count).filter(R.day >= d0, R.day <= d1, *_conds(f)).group_by(col) \
          .order_by(_cost.desc(), _count.desc())
    if limit:
        q = q.limit(limit)
    return [(r[0], float(r[1] or 0), int(r[2])) for r in q.all()]


def cell_ids(db: Session, codes: Iterable[Optional[str]]) -> dict[str, int]:
    """Verifix code → cells.id for the handful of codes one answer names (the
    page links a cell's code to its own page)."""
    want = sorted({c for c in codes if c})[:400]
    if not want:
        return {}
    return {code: cid for cid, code in db.query(Cell.id, Cell.verifix_code).filter(Cell.verifix_code.in_(want)).all()}


def record_out(r: R, ids: dict[str, int]) -> dict:
    return {
        "id": r.id,
        "day": r.day.isoformat(),
        "time": f"{r.secs // 3600:02d}:{r.secs % 3600 // 60:02d}" if r.secs is not None else None,
        "direction": r.direction,
        "branch": r.branch,
        "cell_code": r.cell_code,
        "cell_id": ids.get(r.cell_code) if r.cell_code else None,
        "brigadir": r.brigadir,
        "product": r.product,
        "sap_code": r.sap_code,
        "batch_no": r.batch_no,
        "qty": r.qty,
        "unit": r.unit,
        "price": r.price,
        "real_price": r.real_price,
        "cost": r.cost,
        "category": r.category,
        "reason": r.reason,
        "guilty": r.guilty,
        "decision": r.decision,
        "decision_raw": r.decision_raw,
        "paid_by": r.paid_by,
        "reporter": r.reporter,
        "made_on": r.made_on.isoformat() if r.made_on else None,
        "best_before": r.best_before.isoformat() if r.best_before else None,
        "usual_qty": r.usual_qty,
        "unusual": bool(r.unusual),
    }


def build(db: Session, d0: date, d1: date, f: Filters) -> dict:
    p0, p1 = prev_period(d0, d1)
    spark_to = _month_end(d1)
    spark_from = _add_months(_month_start(d1), -(SPARK_MONTHS - 1))
    days = _daily(db, f, min(p0, spark_from), max(d1, spark_to))

    now = _span(days, d0, d1)
    prev = _span(days, p0, p1)
    months = []
    m = spark_from
    while m <= spark_to:
        s = _span(days, m, _month_end(m))
        months.append({"month": m.strftime("%Y-%m"), "cost": s["cost"], "count": s["count"]})
        m = _add_months(m, 1)

    trend = []
    d = d0
    while d <= d1:
        v = days.get(d)
        trend.append({"d": d.isoformat(), "cost": v[0] if v else 0.0, "unusual": v[2] if v else 0.0,
                      "count": v[1] if v else 0})
        d += timedelta(days=1)

    base = [R.day >= d0, R.day <= d1, *_conds(f)]
    largest = db.query(R).filter(*base, R.cost.isnot(None)).order_by(R.cost.desc(), R.id).limit(LARGEST).all()
    odd = db.query(R).filter(*base, R.unusual.is_(True), R.cost.isnot(None)) \
            .order_by(R.cost.desc(), R.id).limit(3).all()

    cells_q = db.query(R.cell_code, func.max(R.brigadir), _cost, _count).filter(*base, R.cell_code.isnot(None)) \
                .group_by(R.cell_code).order_by(_cost.desc(), _count.desc()).limit(TOP).all()
    ids = cell_ids(db, [r.cell_code for r in largest] + [r.cell_code for r in odd] + [c[0] for c in cells_q])

    cats = _grouped(db, R.category, f, d0, d1)

    # brigadir × cause: the ten brigadirs and eight causes the period's money
    # sits in; every other cause is one «the rest» column, so a row adds up.
    pairs = db.query(R.brigadir, R.category, _cost).filter(*base, R.brigadir.isnot(None)) \
              .group_by(R.brigadir, R.category).all()
    by_brig: dict[str, dict] = {}
    for b, c, v in pairs:
        by_brig.setdefault(b, {})[c or ""] = float(v or 0)
    cols = [c or "" for c, cost, _n in cats if cost > 0][:MATRIX_COLS]
    rows = []
    for b, m_ in sorted(by_brig.items(), key=lambda kv: -sum(kv[1].values()))[:MATRIX_ROWS]:
        total = sum(m_.values())
        if total <= 0:
            continue
        vals = [m_.get(c, 0.0) for c in cols]
        rows.append({"brigadir": b, "cells": vals, "other": max(0.0, total - sum(vals)), "total": total})

    return {
        "period": {"from": d0.isoformat(), "to": d1.isoformat()},
        "prev": {"from": p0.isoformat(), "to": p1.isoformat()},
        "total": {"cost": now["cost"], "count": now["count"], "unpriced": now["unpriced"]},
        "prev_total": {"cost": prev["cost"], "count": prev["count"], "unpriced": prev["unpriced"]},
        "unusual": {
            "count": now["unusual_count"], "cost": now["unusual_cost"],
            "prev_count": prev["unusual_count"], "prev_cost": prev["unusual_cost"],
            "factor": bp.UNUSUAL_FACTOR,
            "top": [{"id": r.id, "product": r.product, "cost": r.cost} for r in odd],
        },
        "months": months,
        "decisions": [{"key": k, "cost": c, "count": n} for k, c, n in _grouped(db, R.decision, f, d0, d1)],
        "paid": [{"key": k or "none", "cost": c, "count": n} for k, c, n in _grouped(db, R.paid_by, f, d0, d1)],
        "largest": [record_out(r, ids) for r in largest],
        "categories": [{"key": k or "", "cost": c, "count": n} for k, c, n in cats],
        "trend": trend,
        "cells": [{"code": c, "cell_id": ids.get(c), "brigadir": b, "cost": float(v or 0), "count": int(n)}
                  for c, b, v, n in cells_q],
        "products": [{"name": k, "cost": c, "count": n} for k, c, n in _grouped(db, R.product, f, d0, d1, TOP)],
        "matrix": {"cols": cols, "rows": rows},
    }


# ── the register ─────────────────────────────────────────────────────────────

def _ordered(q, sort: str, desc: bool):
    if sort == "qty":
        col = R.qty
    elif sort == "cost":
        col = R.cost
    else:
        # the newest record first: the day, then the clock, then the sheet's own order
        if desc:
            return q.order_by(R.day.desc(), R.secs.is_(None), R.secs.desc(), R.sheet_row.desc())
        return q.order_by(R.day, R.secs.is_(None), R.secs, R.sheet_row)
    # a record with no figure sits last either way
    return q.order_by(col.is_(None), col.desc() if desc else col, R.day.desc(), R.id)


def records(db: Session, d0: date, d1: date, f: Filters, sort: str = "day", desc: bool = True,
            page: int = 1, size: int = 50) -> dict:
    size = max(1, min(int(size or 50), PAGE_MAX))
    page = max(1, int(page or 1))
    base = [R.day >= d0, R.day <= d1, *_conds(f)]
    total, cost, unpriced = db.query(
        _count, _cost, func.coalesce(func.sum(case((R.cost.is_(None), 1), else_=0)), 0)).filter(*base).one()
    rows = _ordered(db.query(R).filter(*base), sort if sort in SORTS else "day", desc) \
        .offset((page - 1) * size).limit(size).all()
    ids = cell_ids(db, [r.cell_code for r in rows])
    return {"total": int(total), "cost": float(cost or 0), "unpriced": int(unpriced or 0),
            "page": page, "size": size, "rows": [record_out(r, ids) for r in rows]}


def record(db: Session, rid: int) -> Optional[dict]:
    r = db.get(R, rid)
    if r is None:
        return None
    return record_out(r, cell_ids(db, [r.cell_code]))


def options(db: Session, d0: date, d1: date) -> dict:
    """What each filter can offer for the period — the values its records
    carry, the commonest first."""
    span = [R.day >= d0, R.day <= d1]

    def vals(col):
        return [(v, int(n)) for v, n in db.query(col, _count).filter(*span).group_by(col)
                .order_by(_count.desc()).all()]

    cells = db.query(R.cell_code, func.max(R.brigadir), _count).filter(*span, R.cell_code.isnot(None)) \
              .group_by(R.cell_code).order_by(_count.desc()).all()
    return {
        "directions": [{"value": v or "", "count": n} for v, n in vals(R.direction)],
        "brigadirs": [{"value": v or "", "count": n} for v, n in vals(R.brigadir)],
        "cells": [{"value": c, "brigadir": b, "count": int(n)} for c, b, n in cells],
        "categories": [{"value": v or "", "count": n} for v, n in vals(R.category)],
        "decisions": [{"value": v or "none", "count": n} for v, n in vals(R.decision)],
        "paid": [{"value": v or "none", "count": n} for v, n in vals(R.paid_by)],
    }


# ── Excel ────────────────────────────────────────────────────────────────────

EXPORT_KEYS = ("day", "time", "direction", "branch", "cell_code", "brigadir", "product", "sap_code", "batch_no",
               "qty", "unit", "usual_qty", "price", "real_price", "cost", "category", "reason", "guilty",
               "decision", "paid_by", "reporter", "made_on", "best_before")
_NUMERIC = {"qty", "usual_qty", "price", "real_price", "cost"}
_DATES = {"day", "made_on", "best_before"}


def export_workbook(db: Session, d0: date, d1: date, f: Filters, sort: str, desc: bool,
                    columns: list[dict], labels: dict, title: str):
    """Every record the page's filters leave, in the columns the table shows,
    in its order — the headers and the worded values (cause, decision, who
    paid) arrive from the page in the reader's language, so the file reads the
    way the screen does."""
    from io import BytesIO

    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    cols = [c for c in columns if c.get("key") in EXPORT_KEYS] or [{"key": k, "label": k} for k in EXPORT_KEYS]
    word = {k: (labels.get(k) or {}) for k in ("category", "decision", "paid_by")}
    wb = Workbook()
    ws = wb.active
    ws.title = (title or "Brak")[:31]
    ws.append([str(c.get("label") or c["key"])[:80] for c in cols])
    for cell in ws[1]:
        cell.font = Font(name="Segoe UI", bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="C8973F")
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.freeze_panes = "A2"

    q = _ordered(db.query(R).filter(R.day >= d0, R.day <= d1, *_conds(f)), sort if sort in SORTS else "day", desc)
    n = 0
    for r in q.limit(EXPORT_MAX).yield_per(2000):
        row = []
        for c in cols:
            k = c["key"]
            if k == "time":
                v = f"{r.secs // 3600:02d}:{r.secs % 3600 // 60:02d}" if r.secs is not None else None
            else:
                v = getattr(r, k)
            if k in word and v is not None:
                v = word[k].get(v, v)
            row.append(v)
        ws.append(row)
        n += 1
    for i, c in enumerate(cols, start=1):
        k = c["key"]
        ws.column_dimensions[get_column_letter(i)].width = 44 if k in ("product", "reason", "guilty") else \
            12 if k in _DATES or k == "time" else 16 if k in _NUMERIC else 22
        if k in _NUMERIC or k in _DATES:
            fmt = "DD.MM.YYYY" if k in _DATES else ("#,##0" if k in ("cost", "price", "real_price") else "#,##0.###")
            for (cell,) in ws.iter_rows(min_row=2, max_row=n + 1, min_col=i, max_col=i):
                cell.number_format = fmt
    if n:
        ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{n + 1}"
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf
