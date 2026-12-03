"""HR's own monthly «Соответствие» — the category-compliance figure «Liderlar
KPI» scores a month by once HR has sent it (2026-12-02, November first).

HR does not read a grade ladder. It judges every worker of a cell and
averages: a worker's score is the mean of the checks that apply to them —
the medical check «Годен», hired into SAFIA QANDOLAT («Фирма (прием)»), and
the month's attestation passed (only where they sat one, with a result) —
and a cell's figure is the mean of its workers' scores (0, ½, ⅔ or 1 each).
HR's workbook carries the cells' figures («Соответсвие Лидера») and the two
sheets they come from («Verifix», «Аттестация»); the workers' own scores sit
in a workbook it links to and does not send, so `from_workbook` rebuilds them
from the two sheets and REFUSES a file where any cell does not come out at
HR's figure — November: 213 of 213, to the last digit.

A month is ON once an admin has uploaded HR's workbook for it on the
Muvofiqlik tab (`POST /api/category-compliance/hr`) — a row of
`category_hr_months`, never a file in git (the operator, 2026-12-02: the
workers' medical-check status stays out of the repo). The cell's figure is
HR's own, verbatim; the people are the explanation. The record is
docs/kpi.md «HR's compliance».
"""
from __future__ import annotations

from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Iterable, Optional

from sqlalchemy.orm import Session

from app.models import CategoryHrMonth, TurnoverPerson
from app.services import turnover as tv

FIRM = "SAFIA QANDOLAT"
FIT = "Годен"
PASSED = "прошел"


def checks(med: Optional[str], firm: Optional[str], att: Optional[list]) -> dict:
    """Each check that applies: True / False; `att` None = no attestation."""
    return {"med": med == FIT, "firm": firm == FIRM,
            "att": None if not att else att[3] == PASSED}


def score(c: dict) -> float:
    vals = [v for v in c.values() if v is not None]
    return sum(vals) / len(vals)


# ── the stored month ──────────────────────────────────────────────────────────

# ym → (loaded_at, parsed): the month is read once per upload, not per request.
_CACHE: dict[str, tuple] = {}


def stamp(db: Session, m: date) -> Optional[str]:
    """When HR's month was last uploaded — part of the kept board's key."""
    at = db.query(CategoryHrMonth.loaded_at).filter(CategoryHrMonth.month == tv.ym(m)).scalar()
    return at.isoformat() if at else None


def _squeeze(s: Optional[str]) -> str:
    return " ".join((s or "").split())


def _unit_codes(db: Session) -> dict[str, str]:
    """Verifix's unit name → the cell code Verifix gives it, off the directory.
    HR's sheet names a unit by name alone, and a unit whose code is not the
    digits its name starts with is placed by Verifix's code — «0611 Обработка
    яиц» is A0061 (found on production 2026-12-02, its figure unranked)."""
    rows = (db.query(TurnoverPerson.unit_name, TurnoverPerson.code)
            .filter(TurnoverPerson.code.isnot(None)).distinct().all())
    return {_squeeze(n): c for n, c in rows if n}


def _parse(db: Session, row: CategoryHrMonth) -> dict:
    codes = _unit_codes(db)
    cells: dict[str, dict] = {}
    key_of: dict[str, str] = {}
    for c in row.data["cells"]:
        code = codes.get(_squeeze(c["unit"])) or c["code"]
        k = tv.code_key(code)
        if k in cells:                       # never fold two of HR's cells into one
            code, k = c["code"], tv.code_key(c["code"])
        key_of[tv.code_key(c["code"])] = k
        cells[k] = {**c, "code": code, "people": []}
    for p in row.data["people"]:
        c = checks(p["med"], p["firm"], p.get("att"))
        cells[key_of[tv.code_key(p["code"])]]["people"].append({**p, "checks": c, "score": score(c)})
    return {"file": row.file, "loaded_at": row.loaded_at.isoformat() if row.loaded_at else None,
            "by": row.loaded_by, "cells": cells}


def month(db: Session, m: date) -> Optional[dict]:
    """HR's month, or None when nobody has uploaded it (the board then leaves
    compliance off for that month)."""
    ym = tv.ym(m)
    at = stamp(db, m)
    if at is None:
        return None
    kept = _CACHE.get(ym)
    if kept is None or kept[0] != at:
        kept = (at, _parse(db, db.get(CategoryHrMonth, ym)))
        _CACHE[ym] = kept
    return kept[1]


def att_month(data: dict) -> Optional[str]:
    """The month most of the workbook's attestations are dated in (YYYY-MM) —
    what the upload checks the page's month against. None: no dates."""
    from collections import Counter

    seen = Counter((p["att"][2] or "")[:7] for p in data["people"] if p.get("att") and p["att"][2])
    return seen.most_common(1)[0][0] if seen else None


def save(db: Session, m: date, data: dict, by: str, file: Optional[str]) -> dict:
    """Store HR's month whole (a re-upload replaces it). The caller commits."""
    ym = tv.ym(m)
    row = db.get(CategoryHrMonth, ym)
    if row is None:
        row = CategoryHrMonth(month=ym)
        db.add(row)
    row.file, row.loaded_by, row.data, row.loaded_at = file, by, data, tv.now_aware()
    db.flush()
    return {"month": ym, "cells": len(data["cells"]), "people": len(data["people"])}


def _pct(x: float) -> float:
    return tv.round1(x * 100)


def _whole(x: float) -> int:
    return int(Decimal(str(x * 100)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def month_payload(hr: dict, cmap: dict, r: dict, scope: dict) -> dict:
    """The compliance half for an HR month, in the shape the board and the tab
    read (`category_compliance.aggregate`'s): a row per ranked cell in scope,
    worst first — HR's figure, its score by the rule's bands, the points."""
    from app.services import category_compliance as cc

    any_scope = bool(scope.get("factory") is not None or scope.get("shift") is not None or scope.get("managers"))

    def row(k: str, c: dict) -> dict:
        h = hr["cells"].get(k)
        out = {"key": k, **{f: c.get(f) for f in cc._CELL_FIELDS}, "src": "hr",
               "all": 0, "counted": 0, "compliant": 0, "failing": 0,
               "rate": None, "pct0": None, "score": None, "points": None}
        if h and h["people"]:
            n = len(h["people"])
            full = sum(1 for p in h["people"] if p["score"] >= 1)
            rate = _pct(h["rate"])
            sc = cc.score_of(rate, r)
            out.update({"all": n, "counted": n, "compliant": full, "failing": n - full,
                        "rate": rate, "pct0": _whole(h["rate"]), "score": sc, "points": cc.points_of(sc, r)})
        return out

    ranking = [row(k, c) for k, c in cmap.items()
               if tv.ranked(c) and not (any_scope and not cc._in_scope(c, scope))]
    ranking.sort(key=lambda x: (x["rate"] is None, x["rate"] if x["rate"] is not None else 0,
                                -x["counted"], x["code"] or ""))
    rated = [x for x in ranking if x["rate"] is not None]
    by_score = {str(s): 0 for s in range(0, 6)}
    for x in rated:
        by_score[str(x["score"])] += 1
    shown = {x["key"] for x in ranking}
    return {
        "source": "hr", "hr": {k: hr[k] for k in ("file", "loaded_at")},
        "totals": {
            # HR's «Среднее»: the plain mean of the cells' figures.
            "rate": tv.round1(sum(x["rate"] for x in rated) / len(rated)) if rated else None,
            "people": sum(x["counted"] for x in ranking), "counted": sum(x["counted"] for x in ranking),
            "compliant": sum(x["compliant"] for x in ranking), "failing": sum(x["failing"] for x in ranking),
            "owners": len({x["owner_id"] for x in ranking if x["owner_id"]}), "owned_cells": len(ranking),
            "scored_cells": len(rated), "no_people": len(ranking) - len(rated),
            "full_cells": sum(1 for x in rated if x["rate"] >= 100), "by_score": by_score,
        },
        "ranking": ranking,
        "notices": {
            # Ranked cells HR's file names no figure for — 0 points, listed.
            "no_hr": sorted(x["code"] for x in ranking if x["rate"] is None),
            # HR figures for cells the board does not rank (no owner, KPI off…).
            "hr_unranked": [] if any_scope else sorted(h["code"] for k, h in hr["cells"].items() if k not in shown),
        },
    }


def people_of(hr: dict, keys: Iterable[str]) -> dict:
    """Every worker HR judged in these cells, the lowest score first."""
    out: dict[str, list] = {}
    for k in keys:
        h = hr["cells"].get(k)
        if not h:
            continue
        out[k] = sorted(({x: p.get(x) for x in ("name", "job", "grade", "med", "firm", "att", "checks", "score")}
                         for p in h["people"]), key=lambda p: (p["score"], p["name"] or ""))
    return {"people": out}


# ── reading HR's workbook (the upload) ────────────────────────────────────────

def _ymd(v: Any) -> Optional[str]:
    if isinstance(v, datetime):
        return v.date().isoformat()
    if isinstance(v, date):
        return v.isoformat()
    return str(v) if v else None


def from_workbook(src: Any) -> dict:
    """HR's workbook (a path or a file object) → {cells, people} — refused
    (ValueError) unless every cell's workers average to HR's own figure."""
    import openpyxl

    wb = openpyxl.load_workbook(src, data_only=True, read_only=True)

    def rows(name: str) -> tuple[dict, list]:
        it = wb[name].iter_rows(values_only=True)
        head = {str(h).strip(): i for i, h in enumerate(next(it)) if h}
        return head, [r for r in it if any(v is not None for v in r)]

    vh, vrows = rows("Verifix")
    ah, arows = rows("Аттестация")
    lh, lrows = rows("Соответсвие Лидера")
    # By name alone, as HR matched it: an attestation's unit is often the one
    # the worker sat it in, before a transfer.
    att: dict[str, list] = {}
    for a in arows:
        if a[ah["Аттестация"]]:
            att[(a[ah["Сотрудник"]] or "").strip()] = [
                a[ah["Предыдущий разряд"]], a[ah["Новый разряд"]], _ymd(a[ah["Дата изменения"]]),
                (a[ah["Аттестация"]] or "").strip()]
    by_unit: dict[str, list] = {}
    for v in vrows:
        by_unit.setdefault((v[vh["Организационная единица"]] or "").strip(), []).append(v)

    cells, people, bad = [], [], []
    for x in lrows:
        unit, rate = (x[lh["Орг. единица"]] or "").strip(), x[lh["Соответствие"]]
        if not unit or not isinstance(rate, (int, float)):
            continue                                   # the «Среднее» line
        code = unit.split()[0]
        mine = []
        for v in by_unit.get(unit, []):
            name = (v[vh["ФИО"]] or "").strip()
            p = {"code": code, "name": name, "job": v[vh["Должность"]], "grade": v[vh["Разряд"]],
                 "med": v[vh["Наличие медосмотра"]], "firm": v[vh["Фирма (прием)"]],
                 "att": att.get(name)}
            mine.append(p)
        got = sum(score(checks(p["med"], p["firm"], p["att"])) for p in mine) / len(mine) if mine else None
        if got is None or abs(got - rate) > 1e-9 or len(mine) != x[lh["Всего сотрудников"]]:
            bad.append(f"{unit}: HR {rate} · rebuilt {got} ({len(mine)} people)")
        leader = (x[lh["Лидер ФИО"]] or "").strip() or None
        cells.append({"code": code, "unit": unit, "leader": leader, "rate": rate})
        people += mine
    if not cells:
        raise ValueError("«Соответсвие Лидера» names no cell with a figure")
    if bad:
        raise ValueError(f"{len(bad)} cells do not rebuild to HR's figure:\n" + "\n".join(bad[:10]))
    return {"cells": cells, "people": people}
