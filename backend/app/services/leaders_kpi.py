"""«Liderlar KPI» (`/leaders-kpi`) — the leaders' five KPIs on ONE page, as a
leaderboard. THE rule for the board; each KPI's own rule stays in its module.

From 2026-10-19 (the operator: «merge the 3 KPI pages into one Leaders' KPI
page … like a leaderboard … 5 categories and one leaderboard on different
tabs») the three KPI pages — «Ishchi havotirlari», «Kadrlar qo'nimsizligi»
and «Yot jismlar» — are tabs of one page, with two more tabs holding the place
of the KPIs the platform has no source for yet. HR's July 2026 file is the
model: five KPIs per cell, each scored 1–5 and weighted, the total = Σ score
× weight:

    Obespokoennost (concerns)          0.25    live — this platform's /cell-concerns
    Tekuchest (turnover)               0.20    live — Verifix
    Inorodnye predmety (foreign obj.)  0.25    live — the Quality register
    Sootvetstvie kategorii             0.20    live — Verifix's HR journals + HR's ladder (2026-10-19)
    Audit tekhnologov                  0.10    live — `public.audit`, «Технический аудит» (2026-11-06)

A sixth, «Plan bajarish» (plan fulfilment), was added on 2026-10-23 and
REMOVED on 2026-11-06 (the operator: «it was never one of their KPI»). Plan
fulfilment is the BRIGADIRS' figure («Brigadirlar reytingi», /plan); it is not
read here.

The operator's rulings (2026-10-19, asked one by one):

* **One row per CELL, its owner named** — the reading all three pages shared
  since 2026-10-14 (`turnover.cell_map` + `turnover.owned`: an owner on the
  month's last day, standing on it). An owner of three cells is three rows.
  From 2026-11-12 every cell standing that day is a row, owner or not
  (`turnover.ranked`) — the operator, «all 80» of HR's cells.
* **One MONTH for every tab.** The concerns KPI is re-read by calendar month
  (its free date range went with the page); the current month reads «so far».
* **The total is out of 5.0 and a missing KPI counts 0** — honest about what
  is missing. When a KPI arrives its points simply join the sum — the
  category-compliance KPI did on the day the page shipped, the technologists'
  audit on 2026-11-06 (`services/tech_audit.py`; scored 0–3, so HR's own best
  total is 4.8). The audit is live only while `public.audit` can be read: a
  missing table or a revoked GRANT puts it back to «not computed», never a
  failed board.
* **Admin-only until the operator opens it on the Access tab** (page key
  `leaders-kpi`; the roles /worker-concerns had are NOT carried — the
  operator's call).
* **The concerns KPI's score is HR's bands on the page's own %**: resolved ÷
  rated, escalated («Ko'tarilgan») concerns out of the % (the 4 Oct ruling);
  above 95% → 5, above 90% → 4, above 80% → 3, above 70% → 2, else 1; weight
  0.25. `concerns_rule` is admin-editable (`concerns_rule` in app_settings,
  the shape of `turnover_rule` / `foreign_rule`).
* **A cell with NO concern in the month has no concerns score** («—», 0 in
  the total — like a missing KPI), as has a cell whose every concern was
  escalated (no %). HR's file gives such a cell no figure either.
* **Each category tab has ONE shape**: a ranking table (cell · owner · the
  figure · score · points, worst first) and the register behind a toggle
  (leavers · complaints · the concerns list); a row opens its working.

Nothing is re-measured here: the turnover, foreign-object and compliance
figures are the three modules' own month payloads (`turnover.month_payload`,
`foreign_objects.month_payload`, `category_compliance.month_payload`), the
concerns counts the worker-concerns
router's own aggregation (`_aggregate` / `_figures` — the very rows
/cell-concerns holds). This module only joins them per cell, scores the
concerns KPI and ranks. The board is derived per request; nothing is stored.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from app.models import AppSetting
from app.services import category_compliance as cc, foreign_objects, tech_audit, turnover
from app.services.turnover import (
    PAST_FROM, cell_map, last_day, local, month_start, now_aware, options, ranked, ym,
)
from app.services.factory_scope import in_plant

MAX_POINTS = 5.0

# The five, in the page's order — the platform's own numbering (concerns 1st,
# turnover 2nd, foreign objects 3rd, then category compliance and the
# technologists' audit).
KPI_KEYS = ("concerns", "turnover", "foreign", "compliance", "audit")

# Category compliance is live only for a month HR has sent its figures for
# (`category_hr`, November 2026 first — 2026-12-02); any other month it is off
# the board, 0 points for every viewer (the operator, 2026-11-30: «ours is not
# correct data … 0 for everyone for this category»), and the Muvofiqlik tab
# keeps our own ladder figure for admins only (`cut`).
LIVE = {"concerns", "turnover", "foreign"}


def hr_month(cp: Optional[dict]) -> bool:
    return (cp or {}).get("source") == "hr"

# The page opens for every role (2026-11-30); the first month anyone but an
# admin may open is November 2026 — «no previous months». Admins keep the
# earlier ones, which the comparisons with HR's files still read.
VIEW_FROM = date(2026, 11, 1)
# The first days of a month open on the month before («last month until the 3rd»).
OPEN_PREV_DAYS = 3
# The technologists' audit is live while its source can be read — `board` asks
# `tech_audit.month_payload` and adds it to the live set then.


def _slim_cc_rule(r: dict) -> dict:
    """The compliance rule's SCORING part for the board: weight, mode, how a
    person with no category counts, the score at 100 %, the bands (from an
    edge, or strictly above it → score) and the worst score. The ladders, levels and the
    job map stay on the tab's own payload (`category_compliance.rule`)."""
    return {"weight": float(r.get("weight", 0.2)), "mode": r.get("mode", "at_least"),
            "no_category": r.get("no_category", "fail"), "full": int(r.get("full", 5)),
            "bands": [dict(b) for b in (r.get("bands") or [])],
            "worst": int(r.get("worst", 0)), "max_score": 5}

CONCERNS_RULE_KEY = "concerns_rule"
DEFAULT_CONCERNS_RULE = {
    "weight": 0.25,
    # «above N%» → score, HR's IFS(J>95%,5, J>90%,4, J>80%,3, J>70%,2, J>=0%,1).
    "bands": [{"over": 95, "score": 5}, {"over": 90, "score": 4},
              {"over": 80, "score": 3}, {"over": 70, "score": 2}],
    "worst": 1,
}


# ── the concerns rule ─────────────────────────────────────────────────────────

def concerns_rule(db: Session) -> dict:
    """The rule in force: the admin override when it is well-formed, else HR's.
    A malformed override can never blank a score."""
    row = db.query(AppSetting).filter(AppSetting.key == CONCERNS_RULE_KEY).first()
    if row and row.value:
        try:
            r = json.loads(row.value)
            bands = sorted(({"over": float(b["over"]), "score": int(b["score"])} for b in r["bands"]),
                           key=lambda b: -b["over"])
            if bands and all(1 <= b["score"] <= 5 and 0 <= b["over"] <= 100 for b in bands):
                return {"weight": float(r.get("weight", 0.25)), "bands": bands,
                        "worst": int(r.get("worst", 1))}
        except (ValueError, TypeError, KeyError):
            pass
    return json.loads(json.dumps(DEFAULT_CONCERNS_RULE))


def concerns_score(pct0: Optional[int], r: dict) -> Optional[int]:
    """The WHOLE percent the page prints (`whole_pct`, half up), judged as
    printed — the platform's rule for every graded figure. None = no %."""
    if pct0 is None:
        return None
    for b in sorted(r["bands"], key=lambda b: -float(b["over"])):
        if pct0 > float(b["over"]):
            return int(b["score"])
    return int(r["worst"])


def points_of(score: Optional[int], weight: float) -> Optional[float]:
    if score is None:
        return None
    return round(score * float(weight), 2)


# ── the month ─────────────────────────────────────────────────────────────────

def default_month(now: Optional[datetime] = None) -> date:
    """The month the page opens on — the one running («so far»), except on
    its first `OPEN_PREV_DAYS` days, which open on the month just ended (the
    operator, 2026-11-30); never before `VIEW_FROM`."""
    now = now or local(now_aware())
    d = now.date()
    m = month_start(d)
    if d.day <= OPEN_PREV_DAYS:
        m = month_start(m - timedelta(days=1))
    return max(m, VIEW_FROM)


def _scope_ok(cell: dict, scope: dict) -> bool:
    if not in_plant(cell.get("factory_id"), scope.get("factory")):
        return False
    if scope.get("shift") is not None and cell.get("shift") != scope["shift"]:
        return False
    if scope.get("managers") and cell.get("manager_id") not in scope["managers"]:
        return False
    return True


def _concerns_by_cell(db: Session, m: date, d: date) -> dict[str, dict]:
    """cell code → the month's concern counts for EVERY cell, through the
    worker-concerns router's OWN filter and aggregation, so the board and
    /cell-concerns can never count one filing two ways. No viewer lock and no
    plant (2026-11-30): the board is one answer for every viewer, cut after it
    is built (`cut`) — counted inside the viewer's lock, every other cell's
    concerns read as none and every viewer ranked differently. Imported
    lazily: a service reaching into a router, on purpose (the precedent is
    `leader_tasks` → `routers.leaders`)."""
    from app.routers import worker_concerns as wc

    rows = (wc._apply_scope_and_filters(
        db, {}, date_from=m, date_to=d, factory=None,
        manager_id=[], leader_id=[], cell=[], status=[], lock=(None, None), units=None)
        .with_entities(*wc._agg_cols(db, d)).all())
    agg = wc._aggregate(db, rows, m, d, d)
    return agg["cells"]


def _concerns_row(counts: dict, rule: dict) -> dict:
    from app.routers import worker_concerns as wc

    v = {s: int(counts.get(s, 0) or 0) for s in wc.STATUSES}
    f = wc._figures(v)
    total = sum(v.values())
    # Nothing to rate (no concerns, or every one escalated) scores the worst
    # band, as HR's file does — the operator, 2026-11-12.
    score = concerns_score(f["pct0"], rule) if f["rated"] else int(rule["worst"])
    return {**v, "total": total, "rated": f["rated"], "open": f["open"],
            "pct": f["pct"], "pct0": f["pct0"], "score": score,
            "points": points_of(score, rule["weight"])}


def _order(r: dict) -> tuple:
    return (-r["total"], -(r["concerns"].get("score") or 0), r["code"] or "")


# Where a cell is placed — every group it belongs to (2026-11-30, the
# operator: «all visible: all, in the plant, in the shift, in the unit»; the
# same evening: «across the plants is the main — per plant seems not
# professional»). A cell with no shift or no unit has no place there.
PLACE_GROUPS = {
    "all": lambda r: (),
    "plant": lambda r: r.get("factory_id"),
    "shift": lambda r: (r.get("factory_id"), r["shift"]) if r.get("shift") in (1, 2) else None,
    "unit": lambda r: r.get("manager_id"),
}


def _place(rows: list[dict]) -> None:
    """Best total first, and a tie shares its place WITHOUT skipping the next
    one — 1, 1, 2 (the operator, 2026-11-30: «even after multiple 1st places
    comes 2nd place»). Each row gets its place in every group (`places`) out of
    the group's cells (`of`); `rank` (out of `rank_of`) is the place across
    ALL plants — the number every screen prints, whatever a filter leaves."""
    rows.sort(key=_order)
    for r in rows:
        r["places"], r["of"] = {}, {}
    for name, group in PLACE_GROUPS.items():
        by: dict = {}
        for r in rows:                        # already in board order
            g = group(r)
            if g is not None:
                by.setdefault(g, []).append(r)
        for members in by.values():
            place, prev = 0, None
            for r in members:
                if r["total"] != prev:
                    place, prev = place + 1, r["total"]
                r["places"][name] = place
                r["of"][name] = len(members)
    for r in rows:
        r["rank"], r["rank_of"] = r["places"]["all"], r["of"]["all"]


def _scoped(scope: Optional[dict]) -> bool:
    scope = scope or {}
    return scope.get("factory") is not None or scope.get("shift") is not None or bool(scope.get("managers"))


def _avg(vals: list) -> Optional[float]:
    vals = [v for v in vals if v is not None]
    return round(sum(vals) / len(vals), 2) if vals else None


def totals_of(rows: list[dict]) -> dict:
    """The team figures over these rows: owners, cells, the average and best
    total, and each KPI's average score over the cells it scored."""
    return {
        "owners": len({r["owner_id"] for r in rows if r["owner_id"]}), "cells": len(rows),
        "avg_total": _avg([r["total"] for r in rows]),
        "best": max((r["total"] for r in rows), default=None),
        "by_kpi": {k: {"scored": sum(1 for r in rows if (r.get(k) or {}).get("score") is not None),
                       "avg_score": _avg([(r.get(k) or {}).get("score") for r in rows])}
                   for k in KPI_KEYS},
    }


def avg_in(full: Optional[dict], scope: Optional[dict] = None) -> Optional[float]:
    """The board's «O'rtacha jami» over the rows `scope` shows — the very
    `totals.avg_total` a board built for that scope prints (`board` with
    `full=` keeps those rows and calls `totals_of`), read off the WHOLE board
    without building the scoped one. «Hisobotlar» reads it («Liderlar KPI —
    o'rtacha ball», 2026-12-03). None where the board has no rows to average —
    a month before its first or still ahead, or a scope holding no cell."""
    if not full or full.get("state") in ("before", "future"):
        return None
    return totals_of([r for r in full.get("rows") or [] if _scope_ok(r, scope or {})])["avg_total"]


def board(db: Session, m: date, scope: Optional[dict] = None,
          at: Optional[datetime] = None, full: Optional[dict] = None) -> dict:
    """Everything the page shows for month `m`, within `scope`: the
    leaderboard rows, each KPI's month payload for its own tab, the rules.

    The ROWS are always the whole board's (2026-11-30): every ranked cell of
    every plant is scored and placed once (`_place`), and a scope only picks
    which of those rows it shows — so a cell carries one place on every
    screen, a filter never renumbers it, and every viewer reads one ranking.
    `full` is that unscoped board when the caller already holds it; a scoped
    build without it builds it first. Nothing here reads the viewer: what a
    viewer may see is `cut` after."""
    from app.identity import photo_versions

    scope = scope or {}
    if _scoped(scope) and full is None:
        full = board(db, m, {}, at)
    at = at or now_aware()
    now = local(at)
    d = last_day(m)
    tv = turnover.month_payload(db, m, scope, at)
    fo = foreign_objects.month_payload(db, m, scope, at)
    cp = cc.month_payload(db, m, scope, at)
    state = fo.get("state")      # before · future · open · ended (the calendar month)
    cmap = cell_map(db, d) if state not in ("before", "future") else None
    au = tech_audit.month_payload(db, m, scope, at, cmap=cmap)
    au_live = bool((au.get("source") or {}).get("ok"))
    rules = {
        "concerns": concerns_rule(db),
        "turnover": tv.get("rule") or turnover.rule(db),
        "foreign": fo.get("rule") or foreign_objects.rule(db),
        # The scoring part alone: the ladders and the job map ride the tab's
        # own half (`compliance.rule`), the board's rule dialog needs the bands.
        "compliance": _slim_cc_rule(cp.get("rule") or cc.rule(db)),
        "audit": au.get("rule") or tech_audit.rule(db),
    }
    cc_live = hr_month(cp)
    kpis = [{"key": k, "live": k in LIVE or (k == "audit" and au_live) or (k == "compliance" and cc_live),
             "weight": float(rules[k]["weight"]),
             "max_points": round(float(rules[k]["weight"]) * (rules[k].get("max_score") or 5), 2)}
            for k in KPI_KEYS]
    # The tabs read their own payloads; the old-bundle shapes nobody draws any
    # more are dropped here, not re-sent on every poll.
    for key in ("leaders", "cells"):
        tv.pop(key, None)
    fo.pop("cells", None)
    cp.pop("cells", None)
    arank = {x["key"]: x for x in au.pop("ranking", None) or []}
    base = {
        "month": ym(m), "past_from": ym(PAST_FROM), "state": state,
        "period": {"from": m.isoformat(), "to": d.isoformat()},
        "as_of": fo.get("as_of") or (min(now.date(), d) if state == "open" else d).isoformat(),
        "now": now.isoformat(timespec="minutes"),
        "max_points": MAX_POINTS, "kpis": kpis, "rules": rules,
        "turnover": tv, "foreign": fo, "compliance": cp, "audit": au,
    }
    if state in ("before", "future"):
        return {**base, "rows": [], "totals": None, "concerns": None,
                "options": {"shifts": [], "brigadirs": []}}

    if full is not None:
        rows = [dict(r) for r in full.get("rows") or [] if _scope_ok(r, scope)]
    else:
        rows = _rows(db, m, d, cmap, rules, tv, fo, cp, arank, au_live, cc_live)
    totals = totals_of(rows)
    # The concerns tab's own headline: the month's filings over the rows.
    c_sum = {s: sum(r["concerns"][s] for r in rows) for s in ("done", "doing", "todo", "uplifted")}
    c_total = sum(c_sum.values())
    c_rated = c_total - c_sum["uplifted"]
    concerns = {**c_sum, "total": c_total, "rated": c_rated, "open": c_sum["doing"] + c_sum["todo"],
                "pct0": cc.whole_pct(c_sum["done"], c_rated),
                "no_concern_cells": sum(1 for r in rows if r["concerns"]["total"] == 0),
                "no_pct_cells": sum(1 for r in rows if r["concerns"]["total"] and not r["concerns"]["rated"])}
    return {**base, "rows": rows, "totals": totals, "concerns": concerns,
            "options": options(cmap)}


def _rows(db: Session, m: date, d: date, cmap: dict, rules: dict, tv: dict, fo: dict, cp: dict,
          arank: dict, au_live: bool, cc_live: bool = False) -> list[dict]:
    """Every ranked cell of every plant, scored and placed — the board's rows."""
    from app.identity import photo_versions

    per_cell = _concerns_by_cell(db, m, d)
    trank = {x["key"]: x for x in tv.get("ranking") or []}
    frank = {x["key"]: x for x in fo.get("ranking") or []}
    crank = {x["key"]: x for x in cp.get("ranking") or []}
    w_t = float(rules["turnover"]["weight"])
    w_f = float(rules["foreign"]["weight"])
    w_c = float(rules["compliance"]["weight"])
    w_a = float(rules["audit"]["weight"])

    rows: list[dict] = []
    for k, c in cmap.items():
        if not ranked(c):
            continue
        t = trank.get(k)
        f = frank.get(k)
        concerns = _concerns_row(per_cell.get(c.get("code")) or {}, rules["concerns"])
        turn = None
        if t is not None:
            turn = {"working": t.get("working", 0), "left": t.get("left", 0), "rate": t.get("rate"),
                    "score": t.get("score"), "points": points_of(t.get("score"), w_t)}
        foreign = None
        if f is not None:
            foreign = {"count": f.get("count", 0), "all": f.get("all", 0), "kinds": f.get("kinds") or {},
                       "score": f.get("score"), "points": points_of(f.get("score"), w_f)}
        cm = crank.get(k)
        compliance = None
        if cc_live and cm is not None:
            compliance = {"all": cm.get("all", 0), "counted": cm.get("counted", 0),
                          "compliant": cm.get("compliant", 0), "failing": cm.get("failing", 0),
                          "rate": cm.get("rate"), "pct0": cm.get("pct0"), "src": cm.get("src"),
                          "score": cm.get("score"), "points": points_of(cm.get("score"), w_c)}
        am = arank.get(k)
        audit = None
        if au_live and am is not None:
            audit = {"audits": am.get("audits", 0), "pct": am.get("pct"), "min": am.get("min"),
                     "max": am.get("max"), "score": am.get("score"), "points": points_of(am.get("score"), w_a),
                     # «Jarimalar»: the panel's average and the fines `pct` is after.
                     "avg": am.get("avg"), "fine": am.get("fine") or 0, "fines": am.get("fines") or []}
        parts = [concerns.get("points"), (turn or {}).get("points"), (foreign or {}).get("points"),
                 (compliance or {}).get("points"), (audit or {}).get("points")]
        total = round(sum(p for p in parts if p is not None), 2)
        rows.append({
            "key": k, "id": c.get("id"), "code": c.get("code"),
            "owner_id": c.get("owner_id"), "owner": c.get("owner"), "owner_kind": c.get("owner_kind"),
            "owner_key": f"leader:{c['owner_id']}" if c.get("owner_id") else None,
            "leader_id": c.get("leader_id"), "leader": c.get("leader"),
            "manager_id": c.get("manager_id"), "brigadir": c.get("brigadir"),
            "shift": c.get("shift"), "factory_id": c.get("factory_id"),
            "concerns": concerns, "turnover": turn, "foreign": foreign,
            "compliance": compliance, "audit": audit,
            "total": total, "pct": int(round(total / MAX_POINTS * 100)),
        })
    _place(rows)

    photos = photo_versions(db, [r["owner_key"] for r in rows])
    for r in rows:
        r["photo_ver"] = photos.get(r["owner_key"]) if r["owner_key"] else None
    return rows


# ── who sees what (2026-11-30) ────────────────────────────────────────────────
# The operator: a LEADER sees only their own results («Mening KPI» — their
# owned cells, their places, the plant's average, the month before); a
# BRIGADIR the board filtered to their own unit; shift managers, top managers
# and admins every cell. A personal «see all» grant on the page widens a
# brigadir or a leader to every cell, as it always did on scoped pages.

PAGE = "leaders-kpi"


def viewer(db: Session, payload: dict) -> dict:
    """{kind: all | unit | own, admin, factory (a plant-bound top-manager's
    plant, else None), unit (a brigadir's)}."""
    from app.capabilities import page_admin, page_scope_is_all
    from app.services.factory_scope import plant_bound, viewer_factory_id

    role = (payload or {}).get("role")
    admin = page_admin(db, payload, "leaders-kpi")
    factory = viewer_factory_id(db, payload) if plant_bound(db, payload) else None
    if admin or role not in ("supervisor", "leader") or page_scope_is_all(db, payload, PAGE):
        kind = "all"
    else:
        kind = "unit" if role == "supervisor" else "own"
    return {"kind": kind, "admin": admin, "factory": factory,
            "unit": payload.get("role_id") if kind == "unit" else None}


def _cc_stub(cp: dict) -> dict:
    """The compliance half for everyone but an admin in a month HR's figures
    are not in for: its rule (for «Qanday hisoblanadi?») and nothing measured."""
    return {**{k: cp[k] for k in ("month", "state", "rule", "configured") if k in cp},
            "hr_pending": True, "ranking": [], "totals": None, "notes": []}


def cut(out: dict, view: dict) -> dict:
    """The board as this viewer may see it. The scope was already forced to
    their plant or unit before the build (the router); what is left is the
    compliance half, which only an admin sees in a month HR's figures are not
    in for. A NEW dict: the answer it is cut from is kept and shared."""
    if view["admin"] or hr_month(out.get("compliance")) or not out.get("compliance"):
        return out
    return {**out, "compliance": _cc_stub(out["compliance"])}


def _pick(d: Optional[dict], *keys) -> dict:
    d = d or {}
    return {k: d[k] for k in keys if k in d}


def mine(full: dict, keys: set, prev: Optional[dict] = None) -> dict:
    """«Mening KPI» — a leader's own results, read off the whole board: their
    cells' rows (every place, out of how many), each plant's team figures for
    the average beside every score, the month before for the same cells, and
    each KPI's working for THEIR cells only — built by keeping, never by
    deleting, so nothing about another cell can ride along."""
    rows = [r for r in full.get("rows") or [] if r["key"] in keys]
    plants = {}
    for fid in {r.get("factory_id") for r in rows}:
        plants[str(fid)] = totals_of([r for r in full.get("rows") or [] if r.get("factory_id") == fid])
    tv, fo, au = full.get("turnover") or {}, full.get("foreign") or {}, full.get("audit") or {}
    cp = full.get("compliance") or {}
    own = lambda items, field="key": [x for x in items or [] if x.get(field) in keys]  # noqa: E731
    out = {
        **_pick(full, "month", "past_from", "state", "period", "as_of", "now", "max_points", "kpis", "rules"),
        "rows": rows,
        "plants": plants,
        "plant_count": len({r.get("factory_id") for r in full.get("rows") or []}),
        "totals": full.get("totals"),
        "turnover": {**_pick(tv, "month", "state", "as_of", "rule"),
                     "ranking": own(tv.get("ranking")), "leavers": own(tv.get("leavers"), "cell_key")},
        "foreign": {**_pick(fo, "month", "state", "as_of", "rule"),
                    "ranking": own(fo.get("ranking")), "complaints": own(fo.get("complaints"), "cell_key")},
        "audit": {**_pick(au, "month", "rule", "source"), "audits": own(au.get("audits"))},
        "compliance": ({**_pick(cp, "month", "state", "rule", "source", "hr"), "ranking": own(cp.get("ranking"))}
                       if hr_month(cp) else _cc_stub(cp)),
        "prev": None,
    }
    if prev and prev.get("rows"):
        out["prev"] = {**_pick(prev, "month", "kpis"),
                       "rows": [r for r in prev["rows"] if r["key"] in keys],
                       "totals": {"by_kpi": (prev.get("totals") or {}).get("by_kpi") or {}}}
    return out


def visible_keys(db: Session, payload: dict, m: date) -> Optional[set]:
    """The cells (by code key) whose people this viewer may be shown for
    month `m` — None = every cell. The explain dialogs' people lists ask it."""
    view = viewer(db, payload)
    if view["kind"] == "all" and view["factory"] is None:
        return None
    cmap = cell_map(db, last_day(m))
    if view["kind"] == "all":
        return {k for k, c in cmap.items() if in_plant(c.get("factory_id"), view["factory"])}
    if view["kind"] == "unit":
        return {k for k, c in cmap.items() if c.get("manager_id") == view["unit"]}
    from app.identity import viewer_leader_profile_ids

    ids = set(viewer_leader_profile_ids(db, payload))
    return {k for k, c in cmap.items() if c.get("owner_id") in ids}


def concerns_register(db: Session, payload: dict, m: date, scope: Optional[dict] = None,
                      limit: int = 5000) -> list[dict]:
    """The month's concern filings in the scope, newest first — the workbook's
    register sheet (the page reads the same rows paged from
    `/api/worker-concerns/list`)."""
    from app.models import LeaderConcern
    from app.routers import worker_concerns as wc
    from app.services.factory_scope import scoped_manager_ids

    scope = scope or {}
    d = last_day(m)
    managers = sorted(scope.get("managers") or [])
    units = scoped_manager_ids(db, payload, scope.get("factory"), managers)
    query = wc._apply_scope_and_filters(
        db, payload, date_from=m, date_to=d, factory=scope.get("factory"),
        manager_id=managers, leader_id=[], cell=[], status=[], units=units)
    items = (query.with_entities(LeaderConcern, wc._bucket(d, db), wc._owner(db, d))
             .order_by(*wc._ORDER["date_desc"]).limit(limit).all())
    rows = wc._register_rows(db, items)
    if scope.get("shift") is not None:
        shifts = {c.get("code"): c.get("shift") for c in cell_map(db, d).values()}
        rows = [r for r in rows if shifts.get(r.get("cell")) == scope["shift"]]
    return rows
