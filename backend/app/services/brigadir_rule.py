"""«Brigadirlar reytingi» (/leaderboard) — the SCORING rule (2026-12-08).

The operator: «I should be able to give point out of 5 for each one of the
metrics like it is in KPI», and, asked which of three readings: each figure
becomes a score out of 5 by bands the operator edits, each statistic has a
weight the operator sets, and the total is out of 5 — «Liderlar KPI»'s model.

A statistic's rule is its `weight` (a share of the total, in percent — the ten
add up to 100) and four `edges`, one per score 5 · 4 · 3 · 2; a figure that
reaches none scores `WORST`. A percent is judged STRICTLY ABOVE its edge, as
HR's own concerns scale is («> 95 % → 5»); «Ojidaniya» is minutes of waiting,
where fewer is better, so it is judged AT OR BELOW (`LOWER`).

The figures are scored in the BROWSER (the board's «Lider nazorati» only
exists there — `utils/brigadirScore.js` is the one place a figure becomes a
score); this module is what the rule IS: the defaults, the stored override
(app setting `brigadir_board_rule`), its validation. A malformed override is
never in force and never blanks a score.
"""
from __future__ import annotations

import json
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models import AppSetting

RULE_KEY = "brigadir_board_rule"
MAX_SCORE = 5
SCORES = (5, 4, 3, 2)          # one edge each, in this order
WORST = 1                      # no edge reached
# The statistics the board scores, in the page's column order. Kaizen is not
# measured and so is not here: it has no weight to give.
KEYS = ("eff", "plan", "naz", "xav", "qual", "kir", "idle", "tasker", "kru", "tech")
LOWER = frozenset({"idle"})    # minutes — «≤ edge»; every other one is a percent, «> edge»

# HR's concerns scale on «Liderlar KPI» (> 95 → 5, > 90 → 4, > 80 → 3, > 70 → 2,
# else 1) for every percent. Ojidaniya's edges are the same scale read through
# the board's former `100 − 4 × minutes` (95 ↔ 1.25 min, 90 ↔ 2.5, 80 ↔ 5,
# 70 ↔ 7.5), the first rounded to a whole minute. The weights are the shares
# the page carried in code until this day, unchanged (docs/kpi.md): the six
# first ones 24 · 19 · 12 · 12 · 14 · 19 × 0.63, Ojidaniya 7, the three audits
# 10 each. NONE of it is the operator's ruling — it is where their editing starts.
_PCT = [95, 90, 80, 70]
DEFAULT_RULE: dict[str, dict[str, Any]] = {
    "eff":    {"weight": 15.12, "edges": _PCT},
    "plan":   {"weight": 11.97, "edges": _PCT},
    "naz":    {"weight": 7.56,  "edges": _PCT},
    "xav":    {"weight": 7.56,  "edges": _PCT},
    "qual":   {"weight": 8.82,  "edges": _PCT},
    "kir":    {"weight": 11.97, "edges": _PCT},
    "idle":   {"weight": 7,     "edges": [1, 2.5, 5, 7.5]},
    "tasker": {"weight": 10,    "edges": _PCT},
    "kru":    {"weight": 10,    "edges": _PCT},
    "tech":   {"weight": 10,    "edges": _PCT},
}

# The most an edge may be: a percent can pass 100 (efficiency, plan
# fulfilment); a day has 1440 minutes.
_EDGE_MAX = {"pct": 1000.0, "min": 1440.0}


class BadRule(ValueError):
    """An override that cannot be used, naming the part that failed."""


def _num(v: Any, what: str) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise BadRule(f"{what} must be a number")
    f = float(v)
    if f != f or f in (float("inf"), float("-inf")):
        raise BadRule(f"{what} must be a number")
    return round(f, 2)


def _tidy(f: float):
    """15.0 → 15, 15.12 stays — what the page prints and the store keeps."""
    return int(f) if f == int(f) else f


def clean(raw: Any) -> dict:
    """The override laid over the defaults, statistic by statistic, and
    VALIDATED whole. Raises BadRule on the first bad part."""
    if raw is None:
        raw = {}
    if not isinstance(raw, dict):
        raise BadRule("the rule must be an object")
    unknown = sorted(set(raw) - set(KEYS))
    if unknown:
        raise BadRule(f"unknown statistic: {unknown[0]}")
    out: dict[str, dict[str, Any]] = {}
    for key in KEYS:
        base = DEFAULT_RULE[key]
        entry = raw.get(key)
        if entry is None:
            entry = {}
        if not isinstance(entry, dict):
            raise BadRule(f"{key}: must be an object")
        weight = _num(entry.get("weight", base["weight"]), f"{key}: weight")
        if not 0 <= weight <= 100:
            raise BadRule(f"{key}: weight must be between 0 and 100")
        edges_in = entry.get("edges", base["edges"])
        if not isinstance(edges_in, (list, tuple)) or len(edges_in) != len(SCORES):
            raise BadRule(f"{key}: edges must be {len(SCORES)} numbers, for the scores 5, 4, 3 and 2")
        edges = [_num(e, f"{key}: an edge") for e in edges_in]
        top = _EDGE_MAX["min" if key in LOWER else "pct"]
        if any(not 0 <= e <= top for e in edges):
            raise BadRule(f"{key}: an edge must be between 0 and {int(top)}")
        # 5 is the hardest to reach: the highest percent, the fewest minutes.
        steps = zip(edges, edges[1:])
        if any((a >= b) if key in LOWER else (a <= b) for a, b in steps):
            raise BadRule(f"{key}: the edges are out of order — 5 must be the hardest to reach")
        out[key] = {"weight": _tidy(weight), "edges": [_tidy(e) for e in edges]}
    total = round(sum(float(v["weight"]) for v in out.values()), 2)
    if abs(total - 100) > 0.01:
        raise BadRule(f"the weights must add up to 100 (now {_tidy(total)})")
    return out


def _row(db: Session):
    return db.query(AppSetting).filter(AppSetting.key == RULE_KEY).first()


def rule(db: Session) -> dict:
    """The rule in force: the stored override when it validates, else the
    defaults."""
    row = _row(db)
    if row and row.value:
        try:
            return clean(json.loads(row.value))
        except (ValueError, TypeError):
            pass
    return clean({})


def stored(db: Session) -> tuple[Optional[dict], Optional[str]]:
    """What is stored, and why it is not in force (None = it is, or nothing
    is stored)."""
    row = _row(db)
    if not row or not row.value:
        return None, None
    try:
        raw = json.loads(row.value)
    except ValueError:
        return None, "not JSON"
    try:
        clean(raw)
        return raw, None
    except BadRule as exc:
        return raw, str(exc)


def save(db: Session, raw: Optional[dict]) -> dict:
    """Store an override (validated first — BadRule otherwise) or, with None,
    go back to the defaults. The caller commits. Returns the rule in force.
    What is stored is the WHOLE validated rule, so a later change of a default
    never moves a rule somebody saved."""
    row = _row(db)
    if raw is None:
        if row is not None:
            db.delete(row)
        return clean({})
    ready = clean(raw)
    text = json.dumps(ready, ensure_ascii=False)
    if row is None:
        db.add(AppSetting(key=RULE_KEY, value=text))
    else:
        row.value = text
    return ready


def payload(db: Session) -> dict:
    """What the page reads: the rule in force, the defaults («Standart
    qoida»), the scale, and whether an override is stored."""
    raw, problem = stored(db)
    return {
        "rule": rule(db), "default": clean({}), "keys": list(KEYS),
        "scores": list(SCORES), "worst": WORST, "max_score": MAX_SCORE,
        "lower": sorted(LOWER), "custom": raw is not None and problem is None,
        "problem": problem,
    }
