"""Task 4 (obxod) days scored DONE while Tasker shows NO КРУ inspection —
1 September → 2 December 2026. TEMPORARY.

The operator, 2026-12-03: «Starting from the 1st September, remove the scores
from Task 4 for the days without inspection. They had been lying to us. Make
sure you do it fair.» `build` only LISTS (the /t4-history preview); the
operator's button (`apply`, below) is the one write.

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

import hashlib
import io
import json
import time
from collections import Counter
from datetime import date as _date, datetime, timedelta, timezone

import requests
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (AppSetting, Cell, LeaderAiDispute, LeaderAiReview, LeaderTaskEntry,
                        LeaderTaskOverride)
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
    # A Tasker department that is NOT on the cells map and inspected that
    # shift-day may be where a leader really did the obxod — nobody of that
    # shift loses the day («Цех приготовления теста 2.21», 14 days of Oct).
    unmapped: dict[tuple[int, str], list[str]] = {}
    for bid, by in hist["cards"].items():
        if bid in bmap:
            continue
        for s in by:
            for d in days:
                if window(hist, bid, s, d):
                    unmapped.setdefault((s, d), []).append(hist["names"].get(bid, bid))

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
                "unmapped": unmapped.get((shift, day)),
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


# ── the operator's ruling (2026-12-03): every group loses the score ──────────
# Shown the four groups, the operator ruled that all of them were supposed to
# inspect: each sent a Tasker screenshot that cannot have been their own
# department's shift. Two steps, the 22 Sep give-back's (`auto_check_restore`):
# `send` builds the list on production, STORES it and DMs a summary, the Excel
# and ONE button; `apply` (the button) writes exactly the stored list.

LIST_KEY = "t4_history_list_2026_12_03"
CALLBACK = "t4h:apply"
SET_BY = "Tasker: obxod yo'q"
THIN = 0.3          # a night under this share of night departments inspecting is «quiet»
KIND = {"zero": "1 · no inspection that day", "thin": "2 · quiet night (night shift barely used КРУ)",
        "after": "3 · department stopped КРУ on that shift", "never": "4 · never on КРУ for that shift"}
_API = "https://api.telegram.org"
SEND_RETRIES = 3


def _kind(i: dict) -> str:
    if i["group"] != "zero":
        return i["group"]
    n, a = i["cov"]
    return "thin" if n < THIN * a else "zero"


def collect(db: Session) -> dict:
    """The list the button writes: every candidate day, minus a day a person
    ruled on and a day an unmapped Tasker department inspected."""
    out = build(db)
    remove, kept = [], []
    for i in out["items"]:
        i["kind"] = KIND[_kind(i)]
        if i["ruling"]:
            kept.append({**i, "why": f"a person ruled on it: {i['ruling']}"})
        elif i.get("unmapped"):
            kept.append({**i, "why": "a Tasker department not on the map inspected that day: "
                                     + ", ".join(i["unmapped"])})
        else:
            remove.append(i)
    return {"built_at": datetime.now(timezone.utc).isoformat(), "remove": remove, "kept": kept}


def list_id(items: list[dict]) -> str:
    return hashlib.sha1(json.dumps(sorted(i["uid"] for i in items)).encode()).hexdigest()[:10]


def summary_text(rep: dict) -> str:
    rm, kept = rep["remove"], rep["kept"]
    kinds = Counter(i["kind"] for i in rm)
    months = Counter(i["date"][:7] for i in rm)
    return "\n".join([
        "Task 4 (obxod), 1 Sep → 2 Dec: days scored DONE while Tasker shows NO КРУ "
        "inspection on the leader's shift in their department.",
        "",
        f"Remove: {len(rm)} day(s) — {len({i['leader_id'] for i in rm})} leader(s), "
        f"{len({i['unit'] for i in rm})} brigade(s).",
        *[f"  {k}: {n}" for k, n in sorted(kinds.items())],
        "By month: " + ", ".join(f"{m[5:7]}.{m[:4]}: {n}" for m, n in sorted(months.items())),
        "",
        f"Not touched: {len(kept)} — a person had ruled on the task, or a Tasker "
        "department missing from the cells map inspected that day (sheet «Kept»).",
        "",
        "Each removed day becomes an admin ruling «not done» on task 4: the score "
        "drops, the leader may object, no message goes to the leaders.",
    ])


def build_workbook(rep: dict) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font
    wb = Workbook()
    cols = [("Date", 11), ("Shift", 6), ("Brigadir", 24), ("Leader", 30), ("Cells", 14),
            ("Tasker department", 34), ("Group", 44), ("Departments inspecting that shift-day", 16),
            ("Report", 12)]
    for n, (title, rows) in enumerate((("Remove", rep["remove"]), ("Kept", rep["kept"]))):
        ws = wb.active if n == 0 else wb.create_sheet()
        ws.title = title
        head = [c for c, _ in cols] + (["Why kept"] if title == "Kept" else [])
        ws.append(head)
        for i in sorted(rows, key=lambda i: (i["date"], i["unit"] or "", i["leader"] or "")):
            ws.append([i["date"], i["shift"], i["unit"], i["leader"], ", ".join(i["cells"]),
                       " + ".join(i["departments"]), i["kind"], f"{i['cov'][0]} / {i['cov'][1]}",
                       i["uid"]] + ([i["why"]] if title == "Kept" else []))
        for j, (_c, width) in enumerate(cols, start=1):
            ws.column_dimensions[ws.cell(1, j).column_letter].width = width
        if title == "Kept":
            ws.column_dimensions[ws.cell(1, len(head)).column_letter].width = 70
        for c in ws[1]:
            c.font = Font(bold=True)
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _post(method: str, data: dict, files: dict | None = None) -> None:
    from app.services.auto_check_restore import _clean
    last = ""
    for attempt in range(1, SEND_RETRIES + 1):
        wait = 0
        try:
            r = requests.post(f"{_API}/bot{settings.telegram_bot_token}/{method}",
                              data=data, files=files, timeout=120)
            body = r.json()
            if body.get("ok"):
                return
            last = body.get("description") or f"HTTP {r.status_code}"
            wait = int(((body.get("parameters") or {}).get("retry_after")) or 0)
        except Exception as exc:        # noqa: BLE001
            last = f"{type(exc).__name__}: {exc}"
        if attempt < SEND_RETRIES:
            time.sleep(max(wait, 3 * attempt))
    raise RuntimeError(_clean(last or f"{method} failed")[:300])


def send(db: Session, chat_id: int, *_window) -> int:
    """Step 1: build the list, STORE it, DM it with the button."""
    if not settings.telegram_bot_token:
        raise RuntimeError("telegram bot token not configured")
    rep = collect(db)
    db.rollback()
    rm = rep["remove"]
    lid = list_id(rm)
    row = db.query(AppSetting).filter_by(key=LIST_KEY).first()
    if row and row.value and json.loads(row.value).get("applied"):
        raise RuntimeError("the task-4 list was already applied — not rebuilt")
    value = json.dumps({"list_id": lid, "built_at": rep["built_at"], "applied": None,
                        "items": [{k: i[k] for k in ("uid", "date", "leader")} for i in rm]},
                       ensure_ascii=False)
    if row is None:
        db.add(AppSetting(key=LIST_KEY, value=value))
    else:
        row.value = value
    db.commit()

    _post("sendMessage", {"chat_id": chat_id, "text": summary_text(rep)[:4000]})
    _post("sendDocument", {"chat_id": chat_id,
                           "caption": "Task 4 — every day to remove, and the days left alone."},
          files={"document": ("task4-no-inspection.xlsx", build_workbook(rep),
                              "application/vnd.openxmlformats-officedocument."
                              "spreadsheetml.sheet")})
    if not rm:
        return 2
    text = (f"Tap to remove task 4 on the {len(rm)} day(s) of the «Remove» sheet. "
            "Each becomes an admin ruling «not done» (reversible on the day report, "
            "objectable by the leader). Nothing is sent to the leaders.")
    markup = {"inline_keyboard": [[{"text": f"❌ Remove task 4 on {len(rm)} days",
                                    "callback_data": f"{CALLBACK}:{lid}"}]]}
    _post("sendMessage", {"chat_id": chat_id, "text": text,
                          "reply_markup": json.dumps(markup)})
    return 3


def apply(db: Session, *, actor_tid: int, actor_name: str, lid: str) -> dict:
    """Step 2, the button: remove task 4 on every STORED day — all at once,
    once. A day somebody has ruled on since the list was built is left alone."""
    from app.services import action_log
    row = db.query(AppSetting).filter_by(key=LIST_KEY).with_for_update().first()
    if row is None or not row.value:
        return {"status": "missing"}
    data = json.loads(row.value)
    if data.get("list_id") != lid:
        return {"status": "stale"}
    if data.get("applied"):
        return {"status": "already", **data["applied"]}
    at = datetime.now(timezone.utc)
    who = f"{actor_name} · {SET_BY}"[:160]
    done, skipped = 0, 0
    # One read, not one per day: the tap must answer inside Telegram's window.
    ruled = {u for (u,) in db.query(LeaderTaskOverride.uid).filter(
        LeaderTaskOverride.task_id == TASK_ID, LeaderTaskOverride.date >= FROM_DAY,
        LeaderTaskOverride.date <= TO_DAY).all()}
    for it in data.get("items") or []:
        if it["uid"] in ruled:
            skipped += 1
            continue
        ruled.add(it["uid"])
        db.add(LeaderTaskOverride(uid=it["uid"], task_id=TASK_ID, date=it["date"],
                                  leader=(it.get("leader") or "")[:160] or None,
                                  done=False, set_by=who, set_at=at))
        done += 1
    data["applied"] = {"at": at.astimezone(tasker.TZ).strftime("%d.%m %H:%M"),
                       "by": actor_name, "removed": done, "skipped": skipped}
    row.value = json.dumps(data, ensure_ascii=False)
    db.commit()
    action_log.record_bot(
        db, actor_tid, "leader_review", "checklist.t4_no_inspection_removed",
        actor_name=actor_name, target_kind="task", target_id=f"batch:{done}",
        details=[("count", done), ("skipped", skipped or None), ("list", lid)])
    return {"status": "done", "removed": done, "skipped": skipped}


def result_text(res: dict) -> str:
    st = res.get("status")
    if st == "done":
        return (f"✅ Task 4 removed on {res['removed']} day(s)"
                + (f"; {res['skipped']} left alone (somebody had ruled on them since)"
                   if res.get("skipped") else "") + ".")
    if st == "already":
        return (f"Already done on {res.get('at')} by {res.get('by')} — "
                f"{res.get('removed')} day(s).")
    if st == "stale":
        return "This button belongs to an older list — nothing was changed."
    return "The list is gone — nothing was changed."
