"""A day cell's NIGHT people count in its night cell (2026-12-18).

The operator, on Artikova Masuda: most of cell 2811's workers stay for the
second shift and work for 2812 — «who stays for the night shift from 2811
should count to the 2812 team and for A1280 in avg load». A worker's hours go
to the unit of their Verifix CELL (`verifix_live._homes`), and those people are
2811's in Verifix, so their night hours stood against her shift-1 unit's
output while the night work (A1280) sat on her shift-2 unit.

`NIGHT_TO` is THE list: a source cell → the night cell its night people count
in. A worker of a source cell whose schedule THAT DAY starts in the evening
(`is_night` — from 17:00, or before 04:00) is placed in the target cell, so in
the target cell's unit on that day. A day schedule stays where it is, overtime
included. Applied where every live day is built (`live_staff.load`), so /staff,
the close, its copy into `attendance` and the загрузка follow; the target
unit's own read asks Verifix for the source cell's people too
(`candidates`). From `FROM` on; a past day reads as it did. Another pair is one
more entry.

Widened the same afternoon, on the operator's answers: the split counts from
the shift-day 17 Dec (the first A1280 plan/fact on her shift-2 unit), and EVERY
day cell of hers sends its night-schedule people to 2812 — «take all workers
whose work schedule is on 2nd shift to that cell» until HR moves them in
Verifix (on 18 Dec that was one person, in 7313). Several sources may share
one night cell.
"""
from __future__ import annotations

from datetime import date
from typing import Optional

# Artikova Masuda: each day cell → her night cell
NIGHT_TO = {"2811": "2812", "2312": "2812", "7311": "2812", "7312": "2812",
            "7313": "2812", "7314": "2812", "7315": "2812"}
FROM = date(2026, 12, 17)        # the first shift-day the rule places anybody
NIGHT_FROM_MIN = 17 * 60         # a schedule starting at/after 17:00 …
NIGHT_UNTIL_MIN = 4 * 60         # … or before 04:00 is a night one


def _pairs(cells: dict) -> list[tuple[str, str, int]]:
    """(source key, target key, target unit) for each pair whose two cells
    stand in DIFFERENT units on the day `cells` was taken for."""
    from app.services import verifix
    out = []
    for src, dst in NIGHT_TO.items():
        sk, dk = verifix._code_key(src), verifix._code_key(dst)
        s, t = cells.get(sk), cells.get(dk)
        if s and t and t.get("manager_id") and t["manager_id"] != s.get("manager_id"):
            out.append((sk, dk, t["manager_id"]))
    return out


def begin_min(rec: Optional[dict], day: date) -> Optional[int]:
    """The minute of the day the worker's schedule starts on `day`: the
    timesheet day's own begin, else the schedule's name («20-00 до 08-00»)."""
    from app.services import verifix_live
    if not rec:
        return None
    d = next(iter(rec.get("days") or []), None)
    begin = verifix_live._dt(d.get("begin_time")) if d else None
    if begin is None:
        begin, _ = verifix_live._schedule_window(rec.get("schedule") or "", day)
    return None if begin is None else begin.hour * 60 + begin.minute


def is_night(rec: Optional[dict], day: date) -> bool:
    m = begin_min(rec, day)
    return m is not None and (m >= NIGHT_FROM_MIN or m < NIGHT_UNTIL_MIN)


def redirect(homes: dict, cells: dict, store: dict, day: date) -> dict:
    """`homes` (employee id → (unit, cell key)) with every source cell's
    night-schedule worker placed in the target cell. `store` is the stored
    day read (employee id → {"ts": timesheet record, "m": marks}). The same dict when the
    rule moves nobody."""
    if day < FROM:
        return homes
    out = None
    for sk, dk, unit in _pairs(cells):
        for eid, (mid, code) in homes.items():
            if code == sk and is_night((store.get(eid) or {}).get("ts"), day):
                if out is None:
                    out = dict(homes)
                out[eid] = (unit, dk)
    return homes if out is None else out


def candidates(homes: dict, cells: dict, day: date, manager_id: int) -> set[str]:
    """The source cells' people a read of `manager_id`'s day must include —
    whoever of them turns out to be on a night schedule is that unit's."""
    if day < FROM:
        return set()
    keys = {sk for sk, _dk, unit in _pairs(cells) if unit == manager_id}
    if not keys:
        return set()
    return {eid for eid, (_mid, code) in homes.items() if code in keys}
