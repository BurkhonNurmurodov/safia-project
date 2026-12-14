"""«Texnologlar auditi» — the leaders' technologists'-audit KPI. THE rule.

The 5th of HR's five leaders' KPIs (weight 0.1, scored 0–3). **Its source is
panel.safiabakery.uz's «По дням» report** (2026-11-21, the technologists: «take
the avg for the cell from this link» — `/task-factory-reports/days?…&type=16`):
a workshop × day grid of every technical audit's rating, 100 % ones included,
kept in `panel_audit_days` by `panel_audits.refresh` (every two hours for the
current month, and by «Qayta hisoblash» for the month on screen). From
2026-11-06 to 2026-11-21 it read `public.audit`, whose division names turned
out to sit on the wrong workshops (docs/kpi.md); that table is no longer read
here (`drop_older_loads` still cleans it for the «Audit jadvali» screen).

The operator's rulings (2026-11-06, asked one by one):

* **A cell's month is the AVERAGE of that month's audits** — every audit row of
  the cell dated in the month, each counted once, mean of `avg_rating`.
* **A 0.00 rating is a real 0** — it is averaged in like any other.
* **A cell with no audit in the month has no figure** («—», 0 in the total —
  how every KPI treats a missing figure).
* **Which cell**: the FIRST code the panel workshop's name carries (3–5 digits,
  or «A» + 4) that is a cell of the month's map, resolved through
  `turnover.code_key` («0028» and «28» are one cell) — a workshop naming two
  cells («8911 бисконти, 7411 - Цех Пирог и печенье») is the first one's (the
  operator, 2026-12-02: «the 1st one is correct»; it counted for both from
  2026-11-21). Several workshops carrying one code all count for it (2026-11-21,
  chosen when the operator left the question open; HR's VLOOKUP took only the
  first). A workshop the panel still
  names by an OLD code is placed by its panel id (`PANEL_WORKSHOP_CELL`). A
  workshop that names no cell of ours counts toward nobody and is NAMED.
* **An AXO room is on no cell, whatever code its name carries** (2026-12-14,
  `_AXO`): «1 - Ахо оформления пирожный 4611 (кру)» is AXO's area at 4611,
  rated by KRU as AXO's own — not Talipova Mamura's «1 - 4611 - Оформ.Пир.глаз
  (кру)». Placed on 4611 it put two audits (91.89 %, 75.68 %) into her
  December KRU on «Tasker natijalari» — 5 audits, 90.6 % — where the panel's
  own row reads 3 audits, 96.51 % (the operator asked why the two differ,
  2026-12-14). Taking AXO rooms off every cell is my reading, not a ruling;
  this rule places every panel row, so «Auditlar», the KPI and the KRU
  figures all drop them.
* **Credited like every leaders' KPI**: one row per cell with an OWNER («Egasi»)
  on the month's last day, standing on it (`turnover.cell_map` + `owned`).
* **HR's bands on the mean as the panel prints it — TWO decimals** (2026-11-21:
  «the avg from this link»; until then one decimal, which moved no October
  band): above 90 % → 3, above 80 % → 2, above 70 % → 1, else 0.
  `audit_rule` in app_settings overrides it (weight, bands, worst); a malformed
  override never blanks a score.

**Fines («Jarimalar», 2026-11-30, the operator's rulings asked one by one)**:
a technologist takes whole percentage points off a cell's month, each with a
reason (`audit_fines`, `AuditFine`). The month's figure is the average minus
the sum of its fines, then the same bands; it may go below 0. A cell with no
audit that month but a fine starts from 0 % (−5 % → the worst score); no audit
and no fine stays «—». A fine is placed by the cell's id against the month's
map, so a code changed since still finds it.

A month the panel was never read for, a missing or refused login, or a failed
read of «По дням» leaves the KPI NOT live (`source.ok` False — the board then
counts it 0 and says so), never a failed board.
"""
from __future__ import annotations

import json
import re
from collections import defaultdict
from datetime import date, datetime
from typing import Optional

from sqlalchemy import text as sql
from sqlalchemy.orm import Session

from app.models import AppSetting
from app.services.turnover import (
    PAST_FROM, cell_map, code_key, last_day, local, next_month, now_aware, options, owned, ranked, unit_code, ym,
)
from app.services.factory_scope import in_plant

AUDIT_TYPE = "Технический аудит"
TABLE = "public.audit"
RULE_KEY = "audit_rule"
DEFAULT_RULE = {
    "weight": 0.1,
    # «above N%» → score, HR's IFS(>90%,3, >80%,2, >70%,1, else 0).
    "bands": [{"above": 90, "score": 3}, {"above": 80, "score": 2}, {"above": 70, "score": 1}],
    "worst": 0,
    "max_score": 3,
}
_TAIL4 = re.compile(r"(?<!\d)(\d{4})\s*$")
_CODES = re.compile(r"(?<![\d.])(\d{3,5})(?![\d.])")   # «самса,9122» is a code; «2.1» is not
# Panel workshops still named by a code the cell no longer has → today's cell.
# HR's own notes in its October file (column O of «Аудит Техн»), confirmed by the
# technologists on 21 Nov for 2322, 4324 and 8921 («7424 - Цех Печенье 4» is
# 8921 in the Tasker); and 0611, which Verifix itself names A0061.
# shortcut: a constant, changed in code — make it an admin list when it moves often.
PANEL_WORKSHOP_CELL = {11: "7315", 176: "A0061", 122: "7414", 39: "7223", 129: "7424"}
# A code no cell carries any more, split between the cells that took its work:
# every audit of a workshop the panel names by it counts for each of them, as a
# workshop naming two cells does. The operator, 2026-11-30: «8917 cell's results
# should be split into 2 — 7423 and 7425. Count its avg for both.» By the code
# in the panel's name (its workshop id was not to hand); a cell given 8917 one
# day would need this line gone. 2735 → 7321: the operator, 2026-12-01, «7321
# is 2735 on the panel for tech audits».
OLD_CODE_CELLS = {"8917": ("7423", "7425"), "2735": ("7321",)}
# An AXO room («Ахо …», the administrative-household department's area) is no
# production cell even where its name carries the code of the cell it stands
# at — the module notes. Either alphabet, any case, a word of its own.
_AXO = re.compile(r"(?<!\w)[аa][хx][оo](?!\w)", re.IGNORECASE)
# A cell scored by another cell's audits as well: every audit credited to the
# key counts for these too — here, in the KPI, only; the «Auditlar» register
# (KRU rows included) still places a row by the codes its name carries. The
# operator, 2026-11-30: «Take 9411's audit for 9412».
AUDIT_ALSO_FOR = {"9411": ("9412",)}


# ── the rule ──────────────────────────────────────────────────────────────────

def rule(db: Session) -> dict:
    """The rule in force: the admin override when it is well-formed, else HR's."""
    row = db.query(AppSetting).filter(AppSetting.key == RULE_KEY).first()
    if row and row.value:
        try:
            r = json.loads(row.value)
            bands = sorted(({"above": float(b["above"]), "score": int(b["score"])} for b in r["bands"]),
                           key=lambda b: -b["above"])
            w = float(r.get("weight", 0.1))
            worst = int(r.get("worst", 0))
            top = max([b["score"] for b in bands] + [worst])
            if bands and 0 <= w <= 1 and all(0 <= b["score"] <= 5 and 0 <= b["above"] <= 100 for b in bands) \
                    and 0 <= worst <= 5:
                return {"weight": w, "bands": bands, "worst": worst, "max_score": top}
        except (ValueError, TypeError, KeyError):
            pass
    return json.loads(json.dumps(DEFAULT_RULE))


def score_of(pct: Optional[float], r: dict) -> Optional[int]:
    """The mean as the panel prints it. None = no audit, no score."""
    if pct is None:
        return None
    for b in sorted(r["bands"], key=lambda b: -float(b["above"])):
        if pct > float(b["above"]):
            return int(b["score"])
    return int(r["worst"])


def points_of(score: Optional[int], r: dict) -> Optional[float]:
    if score is None:
        return None
    return round(score * float(r["weight"]), 2)


def mean1(vals: list[float]) -> Optional[float]:
    """The month's average as the panel prints it: two decimals, half up."""
    if not vals:
        return None
    m = sum(vals) / len(vals)
    return float(int(m * 100 + 0.5 + 1e-9)) / 100


def final_pct(avg: Optional[float], fine: int) -> float:
    """The month after its fines: the average (0 with no audit) minus their
    sum, two decimals; no floor (the operator, 2026-11-30)."""
    return round((avg or 0.0) - fine, 2)


# ── fines («Jarimalar») ───────────────────────────────────────────────────────

FINE_EDIT_DAY = 2   # a month's fines are the author's to change through the 2nd of the next


def fine_open(m: date, today: date, admin: bool = False) -> bool:
    """May a fine of month `m` be given or changed today? Never for a month
    still ahead; an admin of the page any other month; anybody else the
    current month and the one before it through the 2nd."""
    if m > today.replace(day=1):
        return False
    if admin:
        return True
    nxt = date(m.year + (m.month == 12), m.month % 12 + 1, FINE_EDIT_DAY)
    return today <= nxt


def fines_of(db: Session, m: date) -> list[dict]:
    """Month `m`'s fines, oldest first."""
    from app.models import AuditFine
    return [{"id": f.id, "cell_id": f.cell_id, "code": f.code, "pct": f.pct, "reason": f.reason,
             "author_key": f.author_key, "author_name": f.author_name,
             "created_at": f.created_at.isoformat() if f.created_at else None}
            for f in db.query(AuditFine).filter(AuditFine.month == m).order_by(AuditFine.id).all()]


def fines_stamp(db: Session, m: date) -> tuple:
    """What changes whenever a fine of month `m` is given, changed or taken
    back — the board's keep is keyed by it, so a fine shows at once."""
    row = db.execute(sql(
        "SELECT count(*), coalesce(sum(id), 0), max(coalesce(updated_at, created_at)) "
        "FROM audit_fines WHERE month = :m"), {"m": m}).first()
    return (int(row[0]), int(row[1]), row[2].isoformat() if row[2] else None) if row else (0, 0, None)


# ── the source ────────────────────────────────────────────────────────────────

def _probe(db: Session) -> dict:
    """Whether the table exists and this app may read it — off the catalog."""
    rows = db.execute(sql(
        "SELECT to_regclass(:t) IS NOT NULL AS present, "
        "CASE WHEN to_regclass(:t) IS NULL THEN false "
        "     ELSE has_table_privilege(to_regclass(:t), 'SELECT') END AS readable"), {"t": TABLE}).first()
    return {"present": bool(rows and rows.present), "readable": bool(rows and rows.readable)}


_COLS = "date, type_name, factory_id, division_name, division_group_name, foreman, avg_rating"
# shortcut: loads are told apart by xmin read as a plain number — right until
# the server's transaction counter wraps (4 billion; it stood at 5 million).
_LOAD = "xmin::text::bigint"
_MISSING = f"""
    WITH n AS (SELECT max({_LOAD}) AS m FROM public.audit),
    old AS (SELECT {_COLS}, {_LOAD} AS x, count(*) AS c FROM public.audit, n
            WHERE {_LOAD} < n.m GROUP BY {_COLS}, {_LOAD}),
    new AS (SELECT {_COLS}, count(*) AS c FROM public.audit, n
            WHERE {_LOAD} = n.m GROUP BY {_COLS}),
    missing AS (SELECT count(*) AS k FROM old o WHERE NOT EXISTS (
        SELECT 1 FROM new w WHERE w.c >= o.c AND ({", ".join("w." + c for c in _COLS.split(", "))})
            IS NOT DISTINCT FROM ({", ".join("o." + c for c in _COLS.split(", "))})))
"""


def drop_older_loads(db: Session) -> tuple[int, int]:
    """(rows deleted, older rows the newest load lacks). The outside writer
    appends a FULL copy of the history on every load; this keeps the newest
    load and deletes the older ones — and deletes NOTHING unless every older
    row has an identical twin in the newest load (all seven columns, as many
    times as it stands in its own load). One statement, so the check and the
    delete see the same rows. The caller commits."""
    missing = int(db.execute(sql(_MISSING + "SELECT k FROM missing")).scalar() or 0)
    done = db.execute(sql(
        _MISSING + f"DELETE FROM public.audit a USING n, missing "
                   f"WHERE a.{_LOAD} < n.m AND missing.k = 0"))
    return int(done.rowcount or 0), missing


def read_month(db: Session, m: date) -> tuple[dict, list[dict]]:
    """(source, month `m`'s technical audits from the panel's «По дням» as last
    read). Never raises: a month never read, a login that cannot be used or a
    failed read returns `source.ok` False and no rows."""
    from app.services import panel_audits

    src: dict = {"ok": False, "why": None, "type": AUDIT_TYPE, "first": None, "last": None, "total": 0}
    rows: list[dict] = []
    try:
        with db.begin_nested():
            slot, days = panel_audits.days_of(db, "tech", m)
            if slot is None:
                login = panel_audits.configured(db)
                bad = not login["configured"] or login["refused"] or login["readable"] is False
                src["why"] = "no_read" if bad else "missing"
                return src, rows
            src.update(ok=True, total=len(days), read_at=slot.get("days_at"),
                       stale=slot.get("days_error"),
                       first=min(d.day for d in days).isoformat() if days else None,
                       last=max(d.day for d in days).isoformat() if days else None)
            rows = [{"date": d.day.isoformat(), "division": (d.workshop or "").strip(),
                     "workshop_id": d.workshop_id, "foreman": None, "rating": float(d.rating)}
                    for d in days]
    except Exception as exc:  # noqa: BLE001 — a broken source must not break the board
        src.update(ok=False, why="error", error=f"{type(exc).__name__}: {str(exc).splitlines()[0][:200]}")
        rows = []
    return src, rows


def division_key(name: str, cmap: dict) -> Optional[str]:
    """The cell code key a division name names, if it names one of `cmap`."""
    for code in (unit_code(None, name), (_TAIL4.search(name or "") or [None, None])[1], name):
        k = code_key(code) if code else None
        if k and k in cmap:
            return k
    return None


def division_keys(a: dict, cmap: dict) -> list[str]:
    """The cell(s) of `cmap` a panel workshop counts for (the module notes): the
    FIRST code in its name that is a cell of ours — or every cell a retired
    code was split into (`OLD_CODE_CELLS`); none for an AXO room (`_AXO`)."""
    to = PANEL_WORKSHOP_CELL.get(a.get("workshop_id"))
    name = a.get("division") or ""
    if not to and _AXO.search(name):
        return []
    codes = [to] if to else (_CODES.findall(name) or [division_key(name, cmap)])
    for c in codes:
        keys: list[str] = []
        for x in (OLD_CODE_CELLS.get(c, (c,)) if c else ()):
            k = code_key(x)
            if k and k in cmap and k not in keys:
                keys.append(k)
        if keys:
            return keys
    return []


def unit_ratings(db: Session, d_from: date, d_to: date) -> tuple[dict[int, list[tuple[date, float]]], list[date]]:
    """«Brigadirlar reytingi»' «Texnik audit» (2026-12-03, the operator: «add
    Tasker, KRU and Tech audit»): ({unit: [(day, rating)]}, months never read).

    Every audit of the panel's «По дням» dated `d_from`…`d_to`, credited to the
    unit of each RANKED cell it counts for — `aggregate`'s placement
    (`division_keys`, `AUDIT_ALSO_FOR`), the map as on its month's last day —
    so a unit's month is «Hisobotlar»' «Texnik audit» with that brigadir picked
    (`totals.pct`, the audits of the scope's ranked cells pooled). Fines are
    left out, as that figure leaves them: a fine is a cell's MONTH, the board's
    period may be a week. Reads only what is kept and never raises; a month
    never read comes back in the second list (`tasker_results.warm`)."""
    out: dict[int, list[tuple[date, float]]] = {}
    missing: list[date] = []
    m = max(d_from.replace(day=1), PAST_FROM)
    while m <= d_to:
        src, audits = read_month(db, m)
        if not src["ok"]:
            if src.get("why") == "missing":
                missing.append(m)
        elif audits:
            try:
                cmap = cell_map(db, last_day(m))
            except Exception:  # noqa: BLE001 — one month's map
                db.rollback()
                cmap = {}
            for a in audits:
                day = date.fromisoformat(a["date"])
                if not d_from <= day <= d_to:
                    continue
                keys = division_keys(a, cmap)
                keys += [x for k in keys for x in AUDIT_ALSO_FOR.get(k, ()) if x in cmap and x not in keys]
                for k in keys:
                    c = cmap[k]
                    if ranked(c) and c.get("manager_id") is not None:
                        out.setdefault(c["manager_id"], []).append((day, a["rating"]))
        m = next_month(m)
    return out, missing


# ── the month ─────────────────────────────────────────────────────────────────

def _in_scope(cell: dict, scope: dict) -> bool:
    if not in_plant(cell.get("factory_id"), scope.get("factory")):
        return False
    if scope.get("shift") is not None and cell.get("shift") != scope["shift"]:
        return False
    if scope.get("managers") and cell.get("manager_id") not in scope["managers"]:
        return False
    return True


def aggregate(audits: list[dict], cmap: dict[str, dict], r: dict, scope: Optional[dict] = None,
              fines: Optional[list[dict]] = None) -> dict:
    """The month's figures from its audits, its fines and the cell map. ONE
    function for the board, the tab, the explain dialog, the workbook and the
    «Jarimalar» view."""
    scope = scope or {}
    key_of_id = {c.get("id"): k for k, c in cmap.items()}
    fper: dict[str, list[dict]] = defaultdict(list)
    for f in fines or []:
        k = key_of_id.get(f["cell_id"])
        if k:
            fper[k].append(f)
    any_scope = bool(scope.get("factory") is not None or scope.get("shift") is not None
                     or scope.get("managers"))
    per: dict[str, list[float]] = defaultdict(list)
    unreg: dict[str, dict] = {}
    out: list[dict] = []
    tot = {"audits": 0, "owner": 0, "no_owner": 0, "no_cell": 0}
    for a in audits:
        keys = division_keys(a, cmap)
        keys += [x for k in keys for x in AUDIT_ALSO_FOR.get(k, ()) if x in cmap and x not in keys]
        cells = [(k, cmap[k]) for k in keys]
        if any_scope:
            cells = [(k, c) for k, c in cells if _in_scope(c, scope)]
            if not cells:
                continue       # a workshop on no cell belongs to no plant, shift or unit
        tot["audits"] += 1
        if not cells:
            tot["no_cell"] += 1
            u = unreg.setdefault(a["division"], {"division": a["division"], "count": 0, "ratings": []})
            u["count"] += 1
            u["ratings"].append(a["rating"])
            out.append({**a, "key": None, "code": None, "cell_id": None, "counted": "no_cell",
                        "owner": None, "brigadir": None})
            continue
        for k, c in cells:     # one row per cell the audit counts for
            counted = "owner" if owned(c) else "no_owner"
            per[k].append(a["rating"])
            tot[counted] += 1
            out.append({**a, "key": k, "code": c.get("code"), "cell_id": c.get("id"), "counted": counted,
                        "owner": c.get("owner"), "brigadir": c.get("brigadir")})

    ranking = []
    for k, c in cmap.items():
        if not ranked(c) or (any_scope and not _in_scope(c, scope)):
            continue
        vals = per.get(k) or []
        avg = mean1(vals)
        fs = fper.get(k) or []
        fine = sum(int(f["pct"]) for f in fs)
        pct = final_pct(avg, fine) if fs else avg
        sc = score_of(pct, r)
        ranking.append({
            "key": k, "id": c.get("id"), "code": c.get("code"), "owner_id": c.get("owner_id"),
            "owner": c.get("owner"), "brigadir": c.get("brigadir"), "manager_id": c.get("manager_id"),
            "shift": c.get("shift"), "factory_id": c.get("factory_id"),
            "audits": len(vals), "pct": pct, "avg": avg, "fine": fine,
            "fines": [{"id": f["id"], "pct": f["pct"], "reason": f["reason"], "author": f.get("author_name")}
                      for f in fs],
            "min": min(vals) if vals else None, "max": max(vals) if vals else None,
            "score": sc, "points": points_of(sc, r),
        })
    # Worst first: no audit last, then the lowest mean, then the code.
    ranking.sort(key=lambda x: (x["pct"] is None, x["pct"] if x["pct"] is not None else 0, x["code"] or ""))
    scored = [x for x in ranking if x["pct"] is not None]
    pooled = [v for x in ranking for v in per.get(x["key"]) or []]
    by_score: dict[str, int] = {}
    for x in scored:
        by_score[str(x["score"])] = by_score.get(str(x["score"]), 0) + 1
    return {
        "totals": {
            **tot, "owners": len({x["owner_id"] for x in ranking if x["owner_id"]}), "owned_cells": len(ranking),
            "scored_cells": len(scored), "no_audit_cells": len(ranking) - len(scored),
            # The month over the ranking's cells: the mean of every audit they had.
            "pct": mean1(pooled), "ranked_audits": len(pooled), "by_score": by_score,
        },
        "ranking": ranking,
        "audits": out,
        "unregistered": [] if any_scope else sorted(
            ({"division": u["division"], "count": u["count"], "pct": mean1(u["ratings"])}
             for u in unreg.values()), key=lambda u: (-u["count"], u["division"])),
    }


def month_payload(db: Session, m: date, scope: Optional[dict] = None,
                  at: Optional[datetime] = None, cmap: Optional[dict] = None) -> dict:
    """Everything the tab shows for month `m`, within `scope`."""
    at = at or now_aware()
    now = local(at)
    d = last_day(m)
    cur = date(now.year, now.month, 1)
    state = "before" if m < PAST_FROM else "future" if m > cur else "open" if m == cur else "ended"
    r = rule(db)
    base = {"month": ym(m), "state": state, "rule": r,
            "period": {"from": m.isoformat(), "to": d.isoformat()}}
    if state in ("before", "future"):
        return {**base, "source": {"ok": False, "why": None}}
    src, audits = read_month(db, m)
    base["source"] = src
    if not src["ok"]:
        return base
    cmap = cmap if cmap is not None else cell_map(db, d)
    return {**base, **aggregate(audits, cmap, r, scope, fines_of(db, m)), "options": options(cmap)}
