"""Task 4 (obxod) days scored DONE while Tasker shows NO КРУ inspection —
1 September → 2 December 2026. TEMPORARY.

The operator, 2026-12-03: «Starting from the 1st September, remove the scores
from Task 4 for the days without inspection. They had been lying to us. Make
sure you do it fair.» This module LISTS; it writes nothing.

THE RULE: a leader-day loses task 4 only when Tasker shows NOT ONE КРУ
inspection of the leader's shift in any department their cells sat in that day
(the night: the evening's Tasker day from 12:00, the next day's cards before
12:00 — Tasker dates by calendar day, proven 2026-12-03). The 3 Dec «every
card» rule is NOT applied backwards: the 19 Sep criteria judged no card count
and 7 Oct only the cards on the screenshot. A partly inspected day keeps its
score (its missing cards are counted, for information only).

FAIR — never judged, the score stands:
* a day Tasker holds no КРУ inspection of that shift anywhere (`tasker_empty`);
* a leader with no cell that day, or no cell on the Tasker map (`no_cell`,
  `no_dept`);
* a department-shift before its FIRST КРУ inspection in Tasker (`before` — not
  on КРУ yet);
* a leader with two departments is judged by the more lenient one.
Listed APART for the operator's call: a department-shift with no КРУ
inspection in the whole period (`never`) and the days after its LAST one
(`after`) — Tasker cannot tell «not using Tasker» from «not inspecting».

Only a task the register COUNTS as done is a candidate, read off the register
itself with every overlay applied (`routers.leaders._leaders_feed`). Days out of
the results (exclusions, cutoffs) are skipped. A person's ruling on the task —
an admin's «done», an approved objection or late proof, a person approving the
AI's verdict, an objection still open — is listed apart and never touched.

Delete with its endpoint once the operator's decision is carried out.
"""
from __future__ import annotations

from collections import Counter
from datetime import date as _date, timedelta

from sqlalchemy.orm import Session

from app.models import Cell, LeaderAiDispute, LeaderAiReview, LeaderTaskEntry
from app.services import cell_links, tasker

FROM_DAY, TO_DAY = "2026-09-01", "2026-12-02"
TASK_ID = 4
# Most lenient first: a leader in two departments takes the first that applies.
ORDER = ("inspected", "before", "never", "after", "zero")


def _next(day: str) -> str:
    return (_date.fromisoformat(day) + timedelta(days=1)).isoformat()


def window(hist: dict, bid: str, shift: int, day: str) -> set[str]:
    """The КРУ card names of one department-shift inspected on checklist day
    `day` — shift 2's night runs into the next Tasker day before 12:00."""
    names = hist["cards"].get(bid, {}).get(shift, [])
    per = hist["days"].get(bid, {}).get(shift, {})
    on = [names[i] for i in per.get(day, [])]
    if shift == 1:
        return set(on)
    late = [names[i] for i in per.get(_next(day), [])]
    hour = tasker._start_hour
    return ({n for n in on if (hour(n) is None or hour(n) >= 12)}
            | {n for n in late if hour(n) is not None and hour(n) < 12})


def spans(hist: dict, days: list[str]) -> dict[tuple[str, int], tuple[str, str]]:
    """(branch, shift) → its first and last checklist day with an inspection."""
    out = {}
    for bid, by in hist["cards"].items():
        for shift in by:
            hit = [d for d in days if window(hist, bid, shift, d)]
            if hit:
                out[(bid, shift)] = (hit[0], hit[-1])
    return out


def judge(hist: dict, span: dict, bid: str, shift: int, day: str) -> str:
    if window(hist, bid, shift, day):
        return "inspected"
    s = span.get((bid, shift))
    if s is None:
        return "never"
    if day < s[0]:
        return "before"
    return "after" if day > s[1] else "zero"


def _missing(hist: dict, bid: str, shift: int, day: str) -> int:
    done = {k for k in map(tasker.kru_card, window(hist, bid, shift, day)) if k}
    seen = {k[1] for n in hist["cards"].get(bid, {}).get(shift, [])
            if (k := tasker.kru_card(n))}
    secs = [label for _, label in tasker.SECTIONS if label in seen] or \
        [label for _, label in tasker.SECTIONS]
    return len(tasker.kru_missing(done, secs))


def _human(db: Session, rows: list[dict]) -> dict[str, str]:
    """uid → a person's ruling on its task 4 that is not an override: an AI
    verdict a person approved, or an objection still open."""
    bot_days = {int(r["uid"][4:]) for r in rows
                if str(r["uid"]).startswith("bot-") and str(r["uid"])[4:].isdigit()}
    ref_uid = {f"bot:{e.id}": f"bot-{e.day_id}" for e in (
        db.query(LeaderTaskEntry.id, LeaderTaskEntry.day_id)
        .filter(LeaderTaskEntry.task_id == TASK_ID,
                LeaderTaskEntry.day_id.in_(bot_days)).all())} if bot_days else {}
    revs = (db.query(LeaderAiReview)
            .filter(LeaderAiReview.task_id == TASK_ID, LeaderAiReview.date >= FROM_DAY,
                    LeaderAiReview.date <= TO_DAY).all())
    from app.services import leader_ai
    ref_uid.update(leader_ai.uid_map(db, revs))
    out = {}
    for r in revs:
        if r.resolution == "approved" and ref_uid.get(r.ref):
            out[ref_uid[r.ref]] = f"AI tasdiqlandi: {r.resolved_by or '—'}"
    for d in (db.query(LeaderAiDispute)
              .filter(LeaderAiDispute.task_id == TASK_ID, LeaderAiDispute.date >= FROM_DAY,
                      LeaderAiDispute.date <= TO_DAY).all()):
        uid = ref_uid.get(d.ref)
        if uid and d.status in ("supervisor", "admin", "pending"):
            out.setdefault(uid, f"norozilik ochiq ({d.status})")
    return out


def build(db: Session) -> dict:
    from app.routers.leaders import _leaders_feed

    frm, to = _date.fromisoformat(FROM_DAY), _date.fromisoformat(TO_DAY) + timedelta(days=1)
    hist = tasker.kru_history(db, frm, to)
    days = [(frm + timedelta(days=i)).isoformat() for i in range((to - frm).days)]
    span = spans(hist, days)
    # How many department-shifts on КРУ that day show an inspection.
    cover = {}
    for s in (1, 2):
        for d in days:
            act = [b for b in hist["cards"] if (b, s) in span and span[(b, s)][0] <= d <= span[(b, s)][1]]
            cover[(s, d)] = (sum(1 for b in act if window(hist, b, s, d)), len(act))
    # Only a day with NO inspection at all is Tasker's; a thin day is judged and
    # carries its coverage, so the operator sees it (`cov` on every item).
    fleet = {k: bool(n) for k, (n, a) in cover.items()}

    bmap = tasker.cells_map(db)
    dept_of = {i: bid for bid, d in bmap.items() for i in d.get("cells") or []}
    dname = {bid: d.get("name") or hist["names"].get(bid) or bid for bid, d in bmap.items()}
    codes = tasker.cell_codes(db)
    all_cells = db.query(Cell.id, Cell.leader_id).all()

    rows = [r for r in _leaders_feed(db, {"role": None}, True, lite=True)["data"]
            if FROM_DAY <= str(r.get("date") or "")[:10] <= TO_DAY]
    human = _human(db, rows)
    leaders_on: dict[str, dict[int, list[int]]] = {}

    stat, items = Counter(), []
    for r in rows:
        day = str(r["date"])[:10]
        t4 = next((t for t in r.get("tasks") or [] if int(t.get("id") or 0) == TASK_ID), None)
        if t4 is None or t4.get("answered") is False:
            continue
        adm = t4.get("admin_done")
        counts = adm if adm is not None else bool(t4.get("done") and not t4.get("ai_rejected"))
        if not counts:
            stat["already_zero"] += 1
            continue
        if r.get("excluded"):
            stat["excluded"] += 1
            continue
        shift, lid = r.get("shift"), r.get("leader_id")
        if r.get("cell_id"):
            cells = [int(r["cell_id"])]
        elif lid:
            if day not in leaders_on:
                by: dict[int, list[int]] = {}
                for cid, l in cell_links.map_on(all_cells, "leader_id", day).items():
                    if l:
                        by.setdefault(int(l), []).append(cid)
                leaders_on[day] = by
            cells = sorted(leaders_on[day].get(int(lid), []))
        else:
            cells = []
        depts = sorted({dept_of[c] for c in cells if c in dept_of})
        if shift not in (1, 2) or not cells:
            group = "no_cell"
        elif not depts:
            group = "no_dept"
        elif not fleet[(shift, day)]:
            group = "tasker_empty"
        else:
            per = {b: judge(hist, span, b, shift, day) for b in depts}
            group = min(per.values(), key=ORDER.index)
        ruling = (f"admin: {t4.get('admin_by') or '—'}" if adm is True
                  else human.get(r["uid"]))
        stat[(group, "ruling" if ruling else "plain")] += 1
        if group in ("inspected",):
            miss = sum(_missing(hist, b, shift, day) for b in depts if
                       window(hist, b, shift, day))
            stat["inspected_partial" if miss else "inspected_full"] += 1
            continue
        if group in ("zero", "never", "after"):
            items.append({
                "uid": r["uid"], "date": day, "shift": shift, "leader_id": lid,
                "leader": r.get("leader"), "unit": r.get("supervisor"),
                "cells": [codes.get(c, str(c)) for c in cells],
                "departments": [dname.get(b, b) for b in depts],
                "group": group, "ruling": ruling, "cov": list(cover[(shift, day)]),
            })
    return {
        "rule": "zero КРУ inspections of the shift in every department of the leader's cells",
        "from": FROM_DAY, "to": TO_DAY,
        "counts": {(k if isinstance(k, str) else f"{k[0]}:{k[1]}"): v for k, v in sorted(
            stat.items(), key=lambda kv: str(kv[0]))},
        "departments": [{"id": bid, "name": dname.get(bid, bid),
                         "cells": [codes.get(c, str(c)) for c in d.get("cells") or []],
                         "s1": span.get((bid, 1)), "s2": span.get((bid, 2)),
                         "s1_days": sum(1 for x in days if window(hist, bid, 1, x)),
                         "s2_days": sum(1 for x in days if window(hist, bid, 2, x))}
                        for bid, d in bmap.items()],
        "fleet_empty": [f"{d} s{s}" for (s, d), v in sorted(fleet.items()) if not v],
        "coverage": {f"{d} s{s}": list(v) for (s, d), v in sorted(cover.items())},
        "types": {t: {"first": min(v), "last": max(v), "total": sum(v.values())}
                  for t, v in hist["types"].items()},
        "items": items,
    }
