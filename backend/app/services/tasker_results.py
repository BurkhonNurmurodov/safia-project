"""«Tasker natijalari» (`/tasker-results`, 2026-12-02): one Tasker department's
КРУ score day by day over a month (docs/tasker.md, «Tasker natijalari»).

A department is a row of the stored map (`tasker.cells_map`); its cells place it
on a plant, a shift and a brigadir. The score is Tasker's own arithmetic over
the two КРУ types only — the ones task 4 reads: a shift-day is the mean of its
КРУ cards' day values, a department-day the mean over the shifts asked of each
shift-day (Tasker's «mean over task types»). A night is its day's cards starting
12:00–23:59 plus the next day's starting 00:00–11:59, as task 4 reads it. A day
with no inspection is ABSENT, never 0.
"""
from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime, timedelta
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.services import tasker
from app.services.verifix import TZ

PAST_TTL_S = 6 * 3600.0   # a month that is over changes no more
LIVE_TTL_S = 600.0        # the month in progress: task 4's own day cache


def departments(db: Session, unit_ids: Optional[Iterable[int]] = None) -> list[dict]:
    """Every department on the map with its cells — each cell's unit, the
    unit's shift and plant. `unit_ids` (None = all) keeps only cells of those
    units; a department left with none is dropped."""
    from app.models import Cell, Manager
    from app.services.leader_shift import unit_shift

    keep = set(unit_ids) if unit_ids is not None else None
    cells = {c.id: c for c in db.query(Cell.id, Cell.verifix_code, Cell.manager_id).all()}
    units = {m.id: m for m in db.query(Manager.id, Manager.name, Manager.factory_id).all()}
    out = []
    for bid, d in tasker.cells_map(db).items():
        rows = []
        for i in d.get("cells") or []:
            c = cells.get(i)
            if c is None or (keep is not None and c.manager_id not in keep):
                continue
            m = units.get(c.manager_id)
            rows.append({"id": c.id, "code": c.verifix_code, "unit_id": c.manager_id,
                         "unit": m.name if m else None, "factory_id": m.factory_id if m else None,
                         "shift": unit_shift(db, c.manager_id)})
        if rows:
            rows.sort(key=lambda r: r["code"] or "")
            out.append({"id": bid, "name": d.get("name") or bid, "cells": rows})
    out.sort(key=lambda r: r["name"].casefold())
    return out


def day_scores(branches: list[dict], branch_id: str, shifts: set[int],
               first: date, last: date) -> dict[str, float]:
    """{iso day: score} for `first`…`last` — absent days are left out."""
    per: dict[tuple[int, date], list[float]] = {}
    for b in branches:
        if str(b.get("branch_id") or "") != branch_id:
            continue
        for cl in tasker._items(b.get("checklists") or []):
            shift = tasker.KRU_TYPES.get(tasker.clean(cl.get("type_name")).casefold())
            if shift not in shifts:
                continue
            hour = tasker._start_hour(tasker.clean(cl.get("checklist_name")))
            for x in tasker._items(cl.get("daily") or []):
                v = tasker.num(x.get("value"))
                try:
                    d = date.fromisoformat(str(x.get("day"))[:10])
                except ValueError:
                    continue
                if v is None:
                    continue
                if shift == 2 and hour is not None and hour < 12:
                    d -= timedelta(days=1)   # 00:30 round of the night before
                per.setdefault((shift, d), []).append(v)
    by_day: dict[date, list[float]] = {}
    for (_, d), vals in per.items():
        if first <= d <= last:
            by_day.setdefault(d, []).append(sum(vals) / len(vals))
    return {d.isoformat(): round(sum(v) / len(v), 2) for d, v in sorted(by_day.items())}


def month(db: Session, branch_id: str, first: date, shifts: set[int]) -> dict:
    """The month's day scores and their mean. TaskerError when Tasker fails."""
    today = datetime.now(TZ).date()
    last = first.replace(day=monthrange(first.year, first.month)[1])
    days = [(first + timedelta(days=i)).isoformat() for i in range((last - first).days + 1)]
    scores: dict[str, float] = {}
    if first <= today:
        to = min(last + timedelta(days=1), today)   # the last night's 00:30 round
        live = to >= today - timedelta(days=1)
        data = tasker.cached_daily(db, first, to, LIVE_TTL_S if live else PAST_TTL_S)
        scores = day_scores(data, branch_id, shifts, first, last)
    vals = list(scores.values())
    # Today counts once it has a score — its cards may still be coming.
    elapsed = sum(1 for d in days if d < today.isoformat()) + (today.isoformat() in scores)
    return {"month": first.isoformat(), "today": today.isoformat(), "days": days,
            "scores": scores, "average": round(sum(vals) / len(vals), 2) if vals else None,
            "scored": len(vals), "elapsed": elapsed, "shifts": sorted(shifts)}
