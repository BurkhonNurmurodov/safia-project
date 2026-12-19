"""«Texnologlar» — the cold rooms' temperature journal (docs/technologists.md).

The ДКК «Журнал температур» (a separate web app until 2026-12-04) brought onto
the platform. This module holds its RULES and its ARITHMETIC, free of HTTP so
the tests reach them; `routers/technologists.py` decides who may do what.

The rules, as the source app kept them:
  * a camera is read every four hours — 00:00, 04:00 … 20:00 by Tashkent's
    clock (`clock`) — once per place and control time;
  * a reading is two figures, the sensor's and the thermometer's (`sensor`,
    `actual`), judged against the camera's standard in force when it is saved;
  * a reading is OFF its standard when EITHER figure differs from it at all
    (`differs`) — colder counts as much as warmer: the source app's rule, and
    the analysis then tells the two apart (`kind`);
  * a camera kept on «Sovutish kameralari» (`TechRoom`, 2026-12-16) holds a
    RANGE instead — +2 … +4 °C, its door sticker — and a reading is off only
    OUTSIDE it (`bounds`: a single standard is the range [v, v], so one rule
    judges both);
  * an off reading opens a problem, one per version of the reading.
"""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Iterable, Optional

# The departments that keep a journal — the source app's list, as codes (the
# words are the browser's, in four languages).
DEPARTMENTS = ("dkk", "biscuit", "hot", "cold", "cake", "warehouse",
               # 2026-12-16, with the first cooling room: «Начинка и хамирхона»
               # (fillings and the dough room), B block's basement.
               "filling",
               # 2026-12-18, with the second: «Гўшт маҳсулотлари» (meat
               # products), the freezer 0.12 in B block's basement.
               "meat",
               # 2026-12-18, with the third: «П/ф пицца и самса» (pizza and
               # samsa semi-finished), the freezer 0.10 in B block's basement.
               "pizza",
               # 2026-12-19, with A block's 18 rooms (Farrux's posts, forwarded
               # by Abbos): the operator, «Look at the captions» — each caption's
               # product is the room's department, as on B block. 2.11 and 2.12
               # share «Korj xamirlari»; the shock freezer is «Shoker».
               "dough", "tray_cake", "coated_cake", "cream", "shocker", "round_cake",
               "pastry", "eclair", "special_cake", "decor", "jam", "eggs", "pie",
               "shchedroe", "layer_dough", "fondant")
BLOCKS = ("A", "B")
FLOORS = ("0", "1", "2")
SLOTS = ("00:00", "04:00", "08:00", "12:00", "16:00", "20:00")
STATUSES = ("open", "submitted", "closed")

TEMP_MIN = Decimal("-100")
TEMP_MAX = Decimal("100")


def clock(now: datetime) -> tuple[date, str]:
    """(today, the control time now) on the clock `now` is in — Tashkent's."""
    return now.date(), f"{now.hour // 4 * 4:02d}:00"


def temp(value) -> Optional[Decimal]:
    """A temperature as typed: a number from −100 to 100 with at most one
    decimal (a thermometer's tenth), else None. A comma is a decimal point."""
    if value is None or isinstance(value, bool):
        return None
    s = str(value).strip().replace(",", ".").replace("−", "-")
    if not s:
        return None
    try:
        d = Decimal(s)
    except InvalidOperation:
        return None
    if not d.is_finite() or d < TEMP_MIN or d > TEMP_MAX:
        return None
    if d.as_tuple().exponent < -1 and d != d.quantize(Decimal("0.1")):
        return None
    return d.quantize(Decimal("0.1"))


def bounds(standard, low=None, high=None) -> Optional[tuple[Decimal, Decimal]]:
    """The temperatures a reading must stay within: a room's range when it has
    one (`low` … `high`), else its single standard as [v, v]; None = no
    standard, the reading is not judged."""
    if low is not None and high is not None:
        return Decimal(str(low)), Decimal(str(high))
    if standard is None:
        return None
    s = Decimal(str(standard))
    return s, s


def differs(standard, sensor, actual, low=None, high=None) -> bool:
    """Is a reading off its standard? Only a reading WITH a standard can be.
    With a range, a figure on its edge (+2 or +4 of +2 … +4) is within it."""
    b = bounds(standard, low, high)
    if b is None:
        return False
    lo, hi = b
    return any(not (lo <= Decimal(str(f)) <= hi) for f in (sensor, actual))


def judged(standard, low=None, high=None) -> bool:
    return bounds(standard, low, high) is not None


def kind(snapshot: dict) -> Optional[str]:
    """How an off reading was off: "warmer", "colder" or "mixed" (one figure
    each way) — a type of deviation, never its cause."""
    b = bounds(snapshot.get("standard"), snapshot.get("standard_low"), snapshot.get("standard_high"))
    if b is None:
        return None
    lo, hi = float(b[0]), float(b[1])
    figs = [float(snapshot[k]) for k in ("sensor", "actual") if snapshot.get(k) is not None]
    warm = any(f > hi for f in figs)
    cold = any(f < lo for f in figs)
    if warm and cold:
        return "mixed"
    return "warmer" if warm else "colder" if cold else None


def month_bounds(month: str) -> tuple[date, date]:
    """("YYYY-MM") → [first day, first day of the next month)."""
    y, m = (int(x) for x in month.split("-"))
    if not (1 <= m <= 12) or y < 2000 or y > 2100:
        raise ValueError(month)
    start = date(y, m, 1)
    end = date(y + 1, 1, 1) if m == 12 else date(y, m + 1, 1)
    return start, end


def month_shift(month: str, offset: int) -> str:
    y, m = (int(x) for x in month.split("-"))
    n = y * 12 + (m - 1) + offset
    return f"{n // 12:04d}-{n % 12 + 1:02d}"


def worst_status(statuses: Iterable[str]) -> Optional[str]:
    """A reading's problems as ONE status: the least finished wins (an open
    version keeps the reading open however many others were closed)."""
    seen = set(statuses)
    for s in STATUSES:
        if s in seen:
            return s
    return None


# ── «Tahlil» — the analysis (the source app's /api/analytics, in Python) ──────
# One INCIDENT per reading, however many corrections it had: its first
# problem's snapshot fixes its month and place, all its problems its status.

COUNTS = ("total", "assessed", "issues", "open", "submitted", "closed", "warmer", "colder", "mixed")


def _empty() -> dict:
    return {k: 0 for k in COUNTS}


def rates(c: dict) -> dict:
    """A count block plus its two shares, in percent (None where the share has
    nothing to divide by)."""
    out = dict(c)
    out["without_standard"] = c["total"] - c["assessed"]
    out["rate"] = round(c["issues"] / c["assessed"] * 100, 1) if c["assessed"] else None
    out["closed_rate"] = round(c["closed"] / c["issues"] * 100, 1) if c["issues"] else None
    return out


def incident(m: dict, problems: list[dict]) -> dict:
    """One reading as the analysis counts it. `m` carries the reading's own
    place, date and standard; `problems` its problems, oldest version first."""
    first = problems[0]["snapshot"] if problems else None
    src = first or m
    status = worst_status(p["status"] for p in problems)
    return {
        "date": str(src.get("date") or m["date"])[:10],
        "department": src.get("department") or m["department"],
        "block": src.get("block") or m["block"],
        "floor": src.get("floor") or m["floor"],
        "camera": src.get("camera") or m["camera"],
        "assessed": judged(m.get("standard"), m.get("standard_low"), m.get("standard_high"))
        or bool(problems),
        "issue": bool(problems),
        "status": status,
        "kind": kind(first) if first else None,
    }


def _add(c: dict, i: dict) -> None:
    c["total"] += 1
    c["assessed"] += 1 if i["assessed"] else 0
    if i["issue"]:
        c["issues"] += 1
        if i["status"] in ("open", "submitted", "closed"):
            c[i["status"]] += 1
        if i["kind"]:
            c[i["kind"]] += 1


def analyse(incidents: list[dict], month: str, filters: dict, page: int = 0, page_size: int = 50) -> dict:
    """The analysis of `month` over `incidents` (every reading of the six months
    ending with it): the month and the one before, the six-month trend, and the
    cameras ranked by how often they were off. `filters` (department, block,
    floor, camera — each optional) narrow it."""
    def keep(i: dict) -> bool:
        return all(not v or str(i[k]) == str(v) for k, v in filters.items())

    rows = [i for i in incidents if keep(i)]
    months = [month_shift(month, k) for k in range(-5, 1)]
    by_month = {mo: _empty() for mo in months}
    prev = months[-2]
    cams: dict[tuple, dict] = {}
    for i in rows:
        mo = i["date"][:7]
        if mo in by_month:
            _add(by_month[mo], i)
        if mo not in (month, prev):
            continue
        key = (i["department"], i["block"], i["floor"], i["camera"])
        cam = cams.setdefault(key, {"current": _empty(), "previous": _empty(), "days": set()})
        _add(cam["current" if mo == month else "previous"], i)
        if mo == month and i["issue"]:
            cam["days"].add(i["date"])
    trend = [{"month": mo, **rates(by_month[mo])} for mo in months]
    current, previous = trend[-1], trend[-2]
    ranked = sorted(
        ({"department": k[0], "block": k[1], "floor": k[2], "camera": k[3],
          "current": {**rates(v["current"]), "problem_days": len(v["days"]),
                      "first_problem": min(v["days"]) if v["days"] else None,
                      "last_problem": max(v["days"]) if v["days"] else None},
          "previous": rates(v["previous"])}
         for k, v in cams.items() if v["current"]["total"]),
        key=lambda c: (-c["current"]["issues"], -c["current"]["open"],
                       c["department"], c["block"], c["floor"], c["camera"]))
    repeated = sum(1 for c in ranked if c["current"]["problem_days"] >= 2)
    delta = {
        "rate_points": (round(current["rate"] - previous["rate"], 1)
                        if current["rate"] is not None and previous["rate"] is not None else None),
        "issues_percent": (round((current["issues"] - previous["issues"]) / previous["issues"] * 100, 1)
                           if previous["issues"] else None),
        "issues_absolute": current["issues"] - previous["issues"],
    }
    start = page * page_size
    return {
        "month": month, "previous_month": prev,
        "current": current, "previous": previous, "delta": delta, "trend": trend,
        "cameras": ranked[start:start + page_size], "cameras_total": len(ranked),
        "repeated_cameras": repeated,
        "page": page, "next": len(ranked) > start + page_size,
    }


# ── «Oylik hisobot» — one camera's month on paper ─────────────────────────────

def report_grid(month: str, readings: list[dict]) -> list[dict]:
    """Every day of `month` with its six control times: the reading taken then
    (or None). `readings` are one camera's, each with `date` and `slot`."""
    start, end = month_bounds(month)
    by = {(str(r["date"])[:10], r["slot"]): r for r in readings}
    days = []
    d = start
    from datetime import timedelta
    while d < end:
        iso = d.isoformat()
        days.append({"date": iso, "slots": [by.get((iso, s)) for s in SLOTS]})
        d += timedelta(days=1)
    return days
