"""The workforce movement by DEPARTMENT (2026-12-23) — the «Xodimlar» section of
«Hisobotlar».

The operator, on the Workforce table: «We have to have columns to be a bit
specific» — twelve departments, named in their order — then «each department
column should count all its people». So this is wider than the turnover KPI's
own movement (`turnover.aggregate`), which counts only people seated in a
registered cell with «KPI hisoblanadi» on: here everybody whose Verifix unit
sits anywhere under the department counts, in a cell or in none.

Everything else is the register's: who is employed on a day (`employed_on`),
who left (`live_leavers`' rows), dismissal or attrition (`left_kind`), HR's
reasons kept out of the RATE only, the rate itself (`rate_of`). The rows add up
for every department — initial + hired − dismissed − attrition = working —
because all five are counted off one set of people.

A month that is over is counted from the same two live tables, never from the
register's frozen lists: those hold only people with a cell code and no Verifix
unit. So a person who moved to another department since is counted where they
are now, or where they were when they left.

A department is its Verifix division ID, never its name: HR renames divisions.
"""
from __future__ import annotations

from datetime import date
from typing import Iterable, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import TurnoverLeaver, TurnoverPerson
from app.services import turnover, verifix_org

# (key, name as the operator wrote it, the Verifix divisions it is) — in the
# operator's order. The second shift is two blocks in Verifix, one column here.
# «Отдел Логистики» (Салимов Дамир's cold store) is left out on their word.
DEPARTMENTS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("axo",      "Отдел АХО",                                    ("2",)),
    ("safety",   "Отдел ТБ, ОТ и Пожарной безопасности",         ("4016",)),
    ("tech",     "Технический отдел",                            ("39",)),
    ("almaty",   "Алмата Фабрика",                               ("1761",)),
    ("korzinka", "Корзинка",                                     ("7862",)),
    ("inlog",    "Отдел внутренней логистики",                   ("4061",)),
    ("clothes",  "Отдел по обеспечению спецодеждой",             ("4011",)),
    ("shift1",   "Отдел сменного производства - 1 смена",        ("3943",)),
    ("shift2",   "Отдел сменного производства - 2 смена",        ("3942", "3944")),
    ("shift3",   "Отдел сменного производства - 3 смена",        ("3945",)),
    ("keles",    "Келес",                                        ("6701",)),
    ("tanho",    "Танхо/сеть",                                   ("3161",)),
)
FIELDS = ("initial", "hired", "dismissed", "attrition", "working")
_BY_DIV = {d: key for key, _name, ids in DEPARTMENTS for d in ids}


def department_of(unit_id: Optional[str], divs: dict) -> Optional[str]:
    """The department a Verifix unit belongs to: the nearest of the twelve on
    the way up. None = under none of them; `KeyError` = Verifix's structure
    does not have the unit at all, so nobody can say."""
    if not unit_id or unit_id not in divs:
        raise KeyError(unit_id)
    seen: set[str] = set()
    at: Optional[str] = unit_id
    while at and at not in seen:
        if at in _BY_DIV:
            return _BY_DIV[at]
        seen.add(at)
        at = (divs.get(at) or {}).get("parent")
    return None


def count(roster: Iterable[dict], leavers: Iterable[dict], divs: dict, r: dict, m: date) -> dict:
    """{"depts": {key: figures}, "total": figures, "unplaced": people}.

    `roster` = working at the month's end, `leavers` = every employment that
    ended in it. `unplaced` = people whose unit Verifix's structure does not
    have: in no column, and said on the page rather than dropped silently."""
    off = {turnover.norm_reason(x) for x in (r.get("exclude_reasons") or [])} - {""}
    acc = {key: dict.fromkeys((*FIELDS, "left"), 0) for key, _n, _i in DEPARTMENTS}
    unplaced = 0

    def slot(p: dict) -> Optional[dict]:
        nonlocal unplaced
        try:
            key = department_of(p.get("unit_id"), divs)
        except KeyError:
            unplaced += 1
            return None
        return acc.get(key) if key else None

    def came(p: dict) -> str:
        return "hired" if p.get("hired") and p["hired"] >= m else "initial"

    for p in roster:
        x = slot(p)
        if x is not None:
            x["working"] += 1
            x[came(p)] += 1
    for p in leavers:
        x = slot(p)
        if x is None:
            continue
        x[came(p)] += 1
        x["dismissed" if turnover.left_kind(p.get("reason")) == "dismissal" else "attrition"] += 1
        if turnover.norm_reason(p.get("reason")) not in off:
            x["left"] += 1

    total = {f: sum(x[f] for x in acc.values()) for f in (*FIELDS, "left")}
    for x in (*acc.values(), total):
        x["rate"] = turnover.rate_of(x["left"], x["working"], r)
    return {"depts": acc, "total": total, "unplaced": unplaced}


def _row(x) -> dict:
    return {"employee_id": x.employee_id, "staff_id": x.staff_id, "unit_id": x.unit_id,
            "hired": x.hired, "dismissed": x.dismissed, "reason": getattr(x, "reason", None)}


def people(db: Session, m: date, d: date) -> tuple[list[dict], list[dict]]:
    """(working on `d`, left between `m` and `d`), everybody of every unit.

    The directory keeps one row per person — their latest employment — so
    somebody who left after `d` and was hired again since is found by the
    leavers' register, which keeps each ended employment."""
    ended = [_row(x) for x in db.query(TurnoverLeaver).filter(
        TurnoverLeaver.dismissed >= m, TurnoverLeaver.cancelled_at.is_(None)).all()]
    leavers = [x for x in ended if x["dismissed"] <= d]
    roster = [_row(x) for x in db.query(TurnoverPerson).filter(
                  or_(TurnoverPerson.dismissed.is_(None), TurnoverPerson.dismissed > d)).all()
              if turnover.employed_on(x.hired, x.dismissed, x.status, d)]
    have = {x["employee_id"] for x in roster}
    for x in ended:
        if x["dismissed"] > d and (x["hired"] is None or x["hired"] <= d) and x["employee_id"] not in have:
            have.add(x["employee_id"])
            roster.append(x)
    return turnover._drop_leavers(roster, leavers)[0], leavers


def month(db: Session, m: date, at=None) -> Optional[dict]:
    """One month's figures (`count`), or None where the register cannot answer:
    before its first month, in the future, or no Verifix structure stored."""
    now = turnover.local(at or turnover.now_aware())
    state, row = turnover.month_state(db, m, now)
    if state not in ("open", "closing", "closed"):
        return None
    org, _read = verifix_org.stored(db)
    divs = (org or {}).get("divs") or {}
    if not divs or turnover.last_read(db, ok_only=True) is None:
        return None
    d = turnover.open_as_of(db, m, now) if state == "open" else turnover.last_day(m)
    r = row.rule if state == "closed" and row and row.rule else turnover.rule(db)
    roster, leavers = people(db, m, d)
    return count(roster, leavers, divs, r, m)
