"""«Uskunalar tozaligi» — the roll of rounds owed, their results, the analysis
and the round reminders (2026-12-09, docs/equipment-clean.md «Per shift, round
times, the analysis»).

Insight: a missed round leaves no sending behind, and the register keeps no
history of who answered when — so the analysis cannot be read off
`equipment_checks` alone. Every round a slot OWES on a shift-day is a row of
`equipment_rounds`, written by :func:`settle` while the day runs and frozen once
a sending answers it, its window passes, or the day ends.

- **The result** (the operator, 2026-12-09: «Clean on first try, on time»): a
  round PASSES when its first try is clean and was sent inside the window.
  The first try is the first sending the AI answered — a sending the AI could
  not read at all (`ai_failed`) is never held against anyone, the next one is
  the first. An «unclear» first try fails like a dirty one (the operator) —
  **except a sending the equipment could not be SEEN in** (blurred, dark:
  `unreadable`, no dirt seen — 2026-12-25, the operator: «don't just reject
  it, ask them to retake»): that one is not a try either (:func:`retake`),
  and the retake is the first, timed by when IT was sent. Never retaken, the
  round is `missed` at its window's end.
  `late` = the first try came after the window; `missed` = nothing by the
  window's end, or by the day's end where no window is set. A machine with no
  windows is never late, and is left out of the on-time figure.
- **Scored from :data:`SCORE_FROM`**, the first day of three rounds.
- **Only a slot that is SET UP owes** (2026-12-16): no row is written for a
  machine without its setup photos or a shift without its person and windows,
  nor for a round whose window had passed when the slot was set up
  (`equipment_clean_day.first_round`); such a row not yet frozen is dropped.
- **Reminders** (the operator: «Round opens» + «30 min before end»): to the
  slot's person, one DM per person listing their machines, once per round
  (`open_noticed_at` / `due_noticed_at`, claimed atomically), only for a round
  not sent yet, never more than :data:`CATCH_UP` late.
"""
from __future__ import annotations

import logging
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Optional

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models import Equipment, EquipmentCheck, EquipmentRound, Manager
from app.services import equipment_cells
from app.services import equipment_clean_day as ecd

log = logging.getLogger(__name__)

SCORE_FROM = date(2026, 12, 8)
RESULTS = ("pass", "dirty", "unclear", "late", "missed")
CATCH_UP = timedelta(minutes=15)      # a reminder later than this after its moment is dropped
DUE_SOON = timedelta(minutes=30)      # «30 min before end»
KEEP_DAYS = 2                         # days behind today the pass still settles


# ── the result of one round ──────────────────────────────────────────────────
def _flags(c) -> list:
    return (c.verdict or {}).get("flags") or []


def retake(c) -> bool:
    """A sending the equipment could not be SEEN in — blurred, dark — and no
    dirt was: the person is asked to take it again, and it is not a try. By
    STATUS, not the flag alone: dirt seen beside a blurred frame is «dirty»,
    and another machine or no equipment at all is still a failed try."""
    return c.status == "unclear" and "unreadable" in _flags(c)


def first_try(checks: list[EquipmentCheck]) -> Optional[EquipmentCheck]:
    """The round's first sending the AI answered or still reads — a sending it
    could not read at all, or could not see the equipment in, is skipped (the
    person was asked to send again)."""
    for c in checks:
        if "ai_failed" in _flags(c) or retake(c):
            continue
        return c
    return None


def result_of(first: Optional[EquipmentCheck], due: Optional[datetime], now: datetime,
              closed: bool, tried: bool) -> Optional[str]:
    """pass · dirty · unclear · late · missed — None while undecided, and for a
    round with no try and a sending the AI could not read at all (`tried`:
    nobody's fault). A round whose only sendings were blurred is `missed` once
    its window or day ends — a blur must never be a way out of a round."""
    if first is None:
        if tried:
            return None
        return "missed" if (due and now > due) or closed else None
    if due and first.created_at and first.created_at > due:
        return "late"
    if first.status == "clean":
        return "pass"
    if first.status in ("dirty", "unclear"):
        return first.status
    return None


# ── the roll ─────────────────────────────────────────────────────────────────
def _set(row, **kw) -> None:
    for k, v in kw.items():
        if getattr(row, k) != v:
            setattr(row, k, v)


def settle_day(db: Session, day: date, shift: int, now: datetime, ctx: dict) -> None:
    """Bring one shift-day's roll up to date: while the day runs (or the first
    time a closed day is seen) a round nobody has answered follows the register
    — who answers, the cell, the window; then every round's result. Once the
    day is over its rows are settled and never read again here."""
    starts = ctx["starts"]
    closed = now >= ecd.day_start(day, shift, starts) + timedelta(days=1)
    have = {(r.equipment_id, r.round_no): r for r in
            db.query(EquipmentRound).filter(EquipmentRound.day == day, EquipmentRound.shift == shift)}
    if closed and have and all(r.settled for r in have.values()):
        return
    n = ecd.rounds_on(day)
    if not closed or not have:
        for e in ctx["rows"]:
            vid, name = ecd.person_of(e, shift)
            link, unit = ctx["unit"][e.id]
            wins = ecd.windows(e, shift, day, starts)
            # owed only once set up, and from the round still running then (2026-12-16)
            first = ecd.first_round(e, shift, day, starts, wins)
            for r in range(1, n + 1):
                row = have.get((e.id, r))
                frozen = row is not None and (row.first_check_id is not None
                                              or (row.due_at is not None and now > row.due_at))
                if frozen:
                    continue
                if not vid or first is None or r < first:
                    if row is not None:
                        db.delete(row)
                        del have[(e.id, r)]
                    continue
                if row is None:
                    row = EquipmentRound(day=day, equipment_id=e.id, shift=shift, round_no=r)
                    db.add(row)
                    have[(e.id, r)] = row
                opens, due = wins[r - 1] if wins and r <= len(wins) else (None, None)
                code = (link["cells"][0]["code"] if link["cells"] else e.cell_code or "")[:40]
                _set(row, person_vid=vid, person_name=(name or "")[:200], unit_id=unit,
                     factory_id=ctx["factory"].get(unit) if unit else None, cell_code=code,
                     opens_at=opens, due_at=due)
    groups: dict[tuple, list[EquipmentCheck]] = defaultdict(list)
    for c in (db.query(EquipmentCheck)
              .filter(EquipmentCheck.day == day, EquipmentCheck.shift == shift)
              .order_by(EquipmentCheck.id)):
        groups[(c.equipment_id, c.round_no or 1)].append(c)
    for k, row in have.items():
        cs = groups.get(k, [])
        first = first_try(cs)
        _set(row, first_check_id=first.id if first else None,
             first_status=first.status if first else None,
             sent_at=first.created_at if first else None,
             result=result_of(first, row.due_at, now, closed,
                              any("ai_failed" in _flags(c) for c in cs)),
             settled=closed)
    db.commit()


def _context(db: Session) -> dict:
    by_code = equipment_cells.cells(db)
    rows = db.query(Equipment).order_by(Equipment.id).all()
    return {"starts": ecd.shift_starts(db), "rows": rows,
            "unit": {e.id: ecd.unit_of(e, by_code) for e in rows},
            "factory": dict(db.query(Manager.id, Manager.factory_id).all())}


def settle(db: Session, now: Optional[datetime] = None) -> None:
    """Every shift's current day and the :data:`KEEP_DAYS` before it."""
    now = now or datetime.now(ecd.TZ)
    ctx = _context(db)
    for shift in ecd.SHIFTS:
        cur = ecd.shift_day(db, shift, now, ctx["starts"])
        for k in range(KEEP_DAYS, -1, -1):
            d = cur - timedelta(days=k)
            if d >= SCORE_FROM:
                settle_day(db, d, shift, now, ctx)


# ── the reminders ────────────────────────────────────────────────────────────
def _claim(db: Session, ids: list[int], col, now: datetime) -> set[int]:
    """Mark `ids` noticed where nobody has yet — the ids this call won."""
    if not ids:
        return set()
    got = db.execute(update(EquipmentRound).where(EquipmentRound.id.in_(ids), col.is_(None))
                     .values({col.key: now}).returning(EquipmentRound.id))
    won = {r[0] for r in got}
    db.commit()
    return won


def remind(db: Session, now: Optional[datetime] = None) -> int:
    """«The round opened» at a window's start and «30 minutes left» before its
    end — to the person of every slot whose round is not sent yet. One DM per
    person, kind and window; returns how many went."""
    from app.routers.staff import notify_profile
    from app.services import equipment_clean_chat as chat
    now = now or datetime.now(ecd.TZ)
    rows = (db.query(EquipmentRound)
            .filter(EquipmentRound.settled.is_(False), EquipmentRound.opens_at.isnot(None),
                    EquipmentRound.first_check_id.is_(None), EquipmentRound.person_vid != "",
                    EquipmentRound.due_at > now - CATCH_UP)
            .all())
    sent_any = {(c.equipment_id, c.shift or 1, c.day, c.round_no or 1) for c in
                db.query(EquipmentCheck).filter(EquipmentCheck.day.in_({r.day for r in rows} or {date.min}))}
    rows = [r for r in rows if (r.equipment_id, r.shift, r.day, r.round_no) not in sent_any]
    want = {
        "equipment_round_open": ([r.id for r in rows if r.open_noticed_at is None
                                  and r.opens_at <= now < r.opens_at + CATCH_UP], EquipmentRound.open_noticed_at),
        "equipment_round_due": ([r.id for r in rows if r.due_noticed_at is None
                                 and r.due_at - DUE_SOON <= now < r.due_at], EquipmentRound.due_noticed_at),
    }
    by_id = {r.id: r for r in rows}
    names = {e.id: ecd.title(e) for e in db.query(Equipment).filter(Equipment.id.in_({r.equipment_id for r in rows} or {0}))}
    n = 0
    for nkey, (ids, col) in want.items():
        won = _claim(db, ids, col, now)
        groups: dict[tuple, list[EquipmentRound]] = defaultdict(list)
        for i in sorted(won):
            r = by_id[i]
            groups[(r.person_vid, r.round_no, r.opens_at, r.due_at)].append(r)
        people = ecd.profiles_by_vid(db, {k[0] for k in groups})
        for (vid, rnd, opens, due), rs in groups.items():
            items = sorted(names.get(r.equipment_id, "") for r in rs)
            shown = items[:10] + ([f"+{len(items) - 10}"] if len(items) > 10 else [])
            params = {"round": rnd, "t1": opens.astimezone(ecd.TZ).strftime("%H:%M"),
                      "t2": due.astimezone(ecd.TZ).strftime("%H:%M"), "n": len(items),
                      "machines": "\n".join(f"• {x}" for x in shown)}
            # each machine named is a button into its camera (the inline flow, 2026-12-12)
            slots = sorted((names.get(r.equipment_id, ""), r.equipment_id, r.shift) for r in rs)
            dmed: set[int] = set()
            for p in people.get(vid, []):
                try:
                    dmed |= notify_profile(db, p["key"], nkey, params, type="warning" if nkey.endswith("due") else "info",
                                           skip_accounts=dmed, subject=("equipment_clean", "1"),
                                           markup_fn=lambda lang, s=slots: chat.reminder_kb(s, lang))
                    n += 1
                except Exception:  # noqa: BLE001 — a DM that fails must not stop the others
                    log.exception("equipment clean: %s to %s failed", nkey, p["key"])
    return n


def tick() -> None:
    """Every minute: the roll brought up to date, then the reminders."""
    from app.database import SessionLocal
    with SessionLocal() as db:
        try:
            now = datetime.now(ecd.TZ)
            ecd.sync_all(db, now)      # which slots owe (2026-12-16) — a net under the writes
            settle(db, now)
            remind(db, now)
        except Exception:  # noqa: BLE001
            db.rollback()
            log.exception("equipment clean: the rounds pass failed")


# ── the analysis ─────────────────────────────────────────────────────────────
def _pct(a: int, b: int) -> Optional[float]:
    return round(a * 100.0 / b, 1) if b else None


class _Tally:
    __slots__ = ("decided", "passed", "tried", "clean", "timed", "on_time", "by")

    def __init__(self):
        self.decided = self.passed = self.tried = self.clean = self.timed = self.on_time = 0
        self.by = dict.fromkeys(RESULTS, 0)

    def add(self, r) -> None:
        self.decided += 1
        self.by[r.result] = self.by.get(r.result, 0) + 1
        if r.result == "pass":
            self.passed += 1
        if r.first_status in ("clean", "dirty", "unclear"):
            self.tried += 1
            self.clean += r.first_status == "clean"
        if r.due_at is not None:
            self.timed += 1
            self.on_time += bool(r.sent_at and r.sent_at <= r.due_at)

    def wire(self) -> dict:
        return {"decided": self.decided, "pass": self.passed, "pass_pct": _pct(self.passed, self.decided),
                "tried": self.tried, "clean": self.clean, "clean_pct": _pct(self.clean, self.tried),
                "timed": self.timed, "on_time": self.on_time, "on_time_pct": _pct(self.on_time, self.timed),
                "results": dict(self.by)}


def _ranked(people: dict) -> list[dict]:
    """Best first; equal scores share a place and places never skip (1, 1, 2)."""
    rows = sorted(people.values(), key=lambda p: (-(p["pass_pct"] or 0), -p["decided"], p["name"].lower()))
    place, last = 0, None
    for p in rows:
        if p["pass_pct"] != last:
            place += 1
            last = p["pass_pct"]
        p["place"] = place
    return rows


def analysis(db: Session, payload: dict, viewer_key: Optional[str], d_from: date, d_to: date,
             plants=None, shift: Optional[int] = None, unit: Optional[str] = None,
             person: Optional[str] = None) -> dict:
    """THE answer of `GET /api/equipment-clean/analysis`. A board viewer reads
    every slot in reach, narrowed by the page's filters; a responsible person
    alone reads their own rounds and their place among everyone."""
    from app.services import factory_scope
    board = ecd.sees_board(db, payload)
    vid = ecd.profile_vid(db, viewer_key)
    d_from = max(d_from, SCORE_FROM)
    cols = (EquipmentRound.day, EquipmentRound.equipment_id, EquipmentRound.shift, EquipmentRound.round_no,
            EquipmentRound.person_vid, EquipmentRound.person_name, EquipmentRound.unit_id,
            EquipmentRound.factory_id, EquipmentRound.cell_code, EquipmentRound.due_at,
            EquipmentRound.sent_at, EquipmentRound.first_status, EquipmentRound.result)
    every = (db.query(*cols).filter(EquipmentRound.day >= d_from, EquipmentRound.day <= d_to,
                                    EquipmentRound.result.isnot(None)).all()) if d_from <= d_to else []
    if board:
        units = ecd.reach_units(db, payload)
        plants = factory_scope.resolve_factory(db, payload, plants)
        scope = [r for r in every
                 if (units is None or r.unit_id in units)
                 and (r.factory_id is None or factory_scope.in_plant(r.factory_id, plants))
                 and (not shift or r.shift == shift)
                 and (not unit or (str(r.unit_id) if r.unit_id is not None else "none") == unit)
                 and (not person or r.person_vid == person)]
    else:
        scope = [r for r in every if vid and r.person_vid == vid and (not shift or r.shift == shift)]

    total = _Tally()
    days: dict[date, _Tally] = defaultdict(_Tally)
    # where and when (2026-12-16, «Nazorat»'s «Kim va qayerda»): every round
    # of the day, shift, unit, cell and machine, with how its rounds ended
    by_round: dict[int, _Tally] = defaultdict(_Tally)
    by_shift: dict[int, _Tally] = defaultdict(_Tally)
    by_unit: dict = defaultdict(_Tally)
    by_cell: dict[str, _Tally] = defaultdict(_Tally)
    by_machine: dict[int, _Tally] = defaultdict(_Tally)
    who: dict[str, _Tally] = defaultdict(_Tally)
    who_days: dict[str, dict] = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    names: dict[str, str] = {}
    machines: dict[int, list] = defaultdict(lambda: [0, 0])
    cells: dict[str, list] = defaultdict(lambda: [0, 0])
    for r in scope:
        total.add(r)
        days[r.day].add(r)
        by_round[r.round_no].add(r)
        by_shift[r.shift].add(r)
        by_unit[r.unit_id].add(r)
        by_machine[r.equipment_id].add(r)
        if r.cell_code:
            by_cell[r.cell_code.upper()].add(r)
        who[r.person_vid].add(r)
        cell = who_days[r.person_vid][r.day]
        cell[1] += 1
        cell[0] += r.result == "pass"
        names[r.person_vid] = r.person_name
        failed = r.result != "pass"
        machines[r.equipment_id][0] += failed
        machines[r.equipment_id][1] += 1
        if r.cell_code:
            cells[r.cell_code.upper()][0] += failed
            cells[r.cell_code.upper()][1] += 1

    keys = ecd.profiles_by_vid(db, who.keys())
    people = {v: {"vid": v, "name": names.get(v, ""), "keys": [p["key"] for p in keys.get(v, [])],
                  **t.wire(),
                  "days": {d.isoformat(): c for d, c in sorted(who_days[v].items())}}
              for v, t in who.items()}
    ranking = _ranked(people)

    span = (d_to - d_from).days + 1 if d_from <= d_to else 0
    series = []
    for i in range(span):
        d = d_from + timedelta(days=i)
        t = days.get(d)
        series.append({"day": d.isoformat(), **(t.wire() if t else _Tally().wire())})

    def top(src: dict, k: int = 6):
        rows = [(key, f, n) for key, (f, n) in src.items() if f]
        rows.sort(key=lambda x: (-x[1], -(x[1] / x[2]), str(x[0])))
        return rows[:k]

    titles = {e.id: (ecd.title(e), e.inv_code or "") for e in
              db.query(Equipment).filter(Equipment.id.in_([m[0] for m in top(machines)] or [0]))}
    by_code = equipment_cells.cells(db)
    out = {
        "from": d_from.isoformat(), "to": d_to.isoformat(), "scope": "board" if board else "me",
        "totals": total.wire(), "days": series, "people": ranking,
        "machines": [{"id": eid, "name": titles.get(eid, ("", ""))[0], "inv": titles.get(eid, ("", ""))[1],
                      "failed": f, "decided": n} for eid, f, n in top(machines)],
        "cells": [{"code": code, "id": (by_code.get(code) or {}).get("id"), "failed": f, "decided": n}
                  for code, f, n in top(cells)],
        "findings": _findings(db, scope),
        "by_round": [{"round": k, **t.wire()} for k, t in sorted(by_round.items())],
        "by_shift": [{"shift": k, **t.wire()} for k, t in sorted(by_shift.items())],
        "breakdown": _breakdown(db, by_unit, by_cell, by_machine, by_code),
        "fixed": _fixed(db, scope),
        "me": None,
    }
    if vid:
        allp: dict[str, _Tally] = defaultdict(_Tally)
        for r in every:
            allp[r.person_vid].add(r)
        if vid in allp:
            board_all = _ranked({v: {"vid": v, "name": v, "decided": t.decided,
                                     "pass_pct": _pct(t.passed, t.decided)} for v, t in allp.items()})
            mine = next(p for p in board_all if p["vid"] == vid)
            out["me"] = {"vid": vid, "place": mine["place"], "of": len(board_all), **allp[vid].wire()}
    return out


def _breakdown(db: Session, by_unit: dict, by_cell: dict, by_machine: dict, by_code: dict) -> dict:
    """Every unit, cell and machine of the scope with how its rounds ended —
    the page sorts and cuts them («Kim va qayerda»)."""
    names = dict(db.query(Manager.id, Manager.name)
                 .filter(Manager.id.in_([u for u in by_unit if u is not None] or [0])))
    titles = {e.id: (ecd.title(e), e.inv_code or "") for e in
              db.query(Equipment).filter(Equipment.id.in_(list(by_machine) or [0]))}
    return {
        "units": [{"unit": u, "name": names.get(u, "") if u is not None else "", **t.wire()}
                  for u, t in by_unit.items()],
        "cells": [{"code": c, "id": (by_code.get(c) or {}).get("id"), **t.wire()} for c, t in by_cell.items()],
        "machines": [{"id": m, "name": titles.get(m, ("", ""))[0], "inv": titles.get(m, ("", ""))[1], **t.wire()}
                     for m, t in by_machine.items()],
    }


def _fixed(db: Session, scope: list) -> dict:
    """The rounds whose first try came back «dirty» or «unclear» (`back`) and
    how many of them were sent again and judged clean the same round
    (`cleaned`) — whether a send-back ends in a clean machine."""
    back = [r for r in scope if r.first_status in ("dirty", "unclear")]
    if not back:
        return {"back": 0, "cleaned": 0}
    days = {r.day for r in back}
    clean = {(d, e, s or 1, n or 1) for d, e, s, n in
             db.query(EquipmentCheck.day, EquipmentCheck.equipment_id, EquipmentCheck.shift, EquipmentCheck.round_no)
             .filter(EquipmentCheck.day >= min(days), EquipmentCheck.day <= max(days),
                     EquipmentCheck.status == "clean")}
    return {"back": len(back),
            "cleaned": sum((r.day, r.equipment_id, r.shift, r.round_no) in clean for r in back)}


def _findings(db: Session, scope: list) -> dict:
    """What the AI saw on the dirty sendings of the rounds in scope — each
    residue counted once per sending, most often first."""
    want = {(r.day, r.equipment_id, r.shift) for r in scope}
    if not want:
        return {"sendings": 0, "residues": []}
    days = {k[0] for k in want}
    count: dict[str, int] = defaultdict(int)
    n = 0
    for day, eid, shift, verdict in (db.query(EquipmentCheck.day, EquipmentCheck.equipment_id,
                                              EquipmentCheck.shift, EquipmentCheck.verdict)
                                     .filter(EquipmentCheck.day >= min(days), EquipmentCheck.day <= max(days),
                                             EquipmentCheck.status == "dirty")):
        if (day, eid, shift or 1) not in want:
            continue
        n += 1
        for res in {f.get("residue") for f in ((verdict or {}).get("findings") or []) if f.get("residue")}:
            count[res] += 1
    return {"sendings": n, "residues": [{"residue": k, "n": v} for k, v in
                                        sorted(count.items(), key=lambda x: (-x[1], x[0]))]}
