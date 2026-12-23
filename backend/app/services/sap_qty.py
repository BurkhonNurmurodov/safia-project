"""«ПЛАН из SAP» — a unit whose ПЛАН IS the SAP file's number; ФАКТ is typed.

The operator, 2026-12-07, for Suvonov Elshod's unit: «Plan and Actual column …
not written by hand … plans should take from SAP plan, and fact from SAP fact».
Asked, they chose: a per-unit admin switch (on for Suvonov), counting from the
day it is switched on (past days keep the typed numbers they were read with),
and «in the product no sap code don't touch the plan and actual» — a code-less
line is still typed by its brigadir. The same day, once it was live: «we have
to open the actual written by hand» — ФАКТ is typed again on every line, so
only ПЛАН is SAP's.

So on a SAP day of such a unit, for every line WITH a SAP code:
  ПЛАН = the stored snapshot `pp_daily.plan_qty` for its (SAP code, Команда) —
  exactly the «SAP reja» column — and 0 where the file has no row; a typed
  ПЛАН (`pp_line_daily.plan_override`, the group's `plan_override`) is ignored,
  kept stored, and refused on write. ФАКТ is typed, read as everywhere.
A code-less line (`pp_calc.is_local_key`) reads its typed values as everywhere.

THE place the rule lives: `on_day` answers «is this unit-day SAP's», and
`shared_row` / `line_row` turn a unit's quantity reads into what
`pp_calc._line_minutes` already understands (a snapshot flagged «typed» counts
on every line, past `sap_off` and `TYPED_ONLY_FROM`). Every reader that builds
those inputs — `zagruzka_source._labor_inputs`, `/live`, `/zagruzka-cell`, the
Positions table (`compute_dashboard(sap_qty=…)`) — goes through here, so the
page and the загрузка can never answer a unit-day two ways.

Stored as ERAS per unit in ONE `app_settings` row (`KEY`):
  {"<manager id>": [["2026-12-07", null], …]}  — from, until (inclusive, null =
  still on). Switching ON opens an era from today; OFF closes it at YESTERDAY
  (today reads typed again). A past era is never rewritten, so turning the
  switch off and on again moves no day already read.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from app.models import AppSetting

KEY = "pp_sap_qty_units"
_MEMO = "sap_qty_eras"


def _parse(raw: Optional[str]) -> dict[int, list[tuple[date, Optional[date]]]]:
    out: dict[int, list[tuple[date, Optional[date]]]] = {}
    try:
        data = json.loads(raw or "{}")
    except (TypeError, ValueError):
        return out
    if not isinstance(data, dict):
        return out
    for k, spans in data.items():
        try:
            mid = int(k)
        except (TypeError, ValueError):
            continue
        got = _spans(spans)
        if got:
            out[mid] = got
    return out


def _spans(raw) -> list[tuple[date, Optional[date]]]:
    got = []
    for sp in raw or ():
        try:
            lo = date.fromisoformat(sp[0])
            hi = date.fromisoformat(sp[1]) if sp[1] else None
        except (TypeError, ValueError, IndexError):
            continue
        if hi is None or hi >= lo:
            got.append((lo, hi))
    return sorted(got)


def eras(db: Session) -> dict[int, list[tuple[date, Optional[date]]]]:
    """{unit id: [(from, until | None), …]} — read once per session."""
    if _MEMO in db.info:
        return db.info[_MEMO]
    row = db.get(AppSetting, KEY)
    got = _parse(row.value if row else None)
    db.info[_MEMO] = got
    return got


def on_day(all_eras: dict, mid, day) -> bool:
    """Is this unit's ПЛАН SAP's on this day?"""
    if mid is None or day is None:
        return False
    for lo, hi in all_eras.get(int(mid), ()):
        if lo <= day and (hi is None or day <= hi):
            return True
    return False


def is_on(all_eras: dict, mid) -> bool:
    """Is the switch on NOW (an open era)?"""
    return any(hi is None for _lo, hi in all_eras.get(int(mid), ()))


def since(all_eras: dict, mid) -> Optional[date]:
    """The day the open era started, or None when the switch is off."""
    for lo, hi in all_eras.get(int(mid), ()):
        if hi is None:
            return lo
    return None


def _switch(spans: list, on: bool, today: date) -> Optional[list]:
    """The spans after pressing the switch, or None when it changes nothing.
    ON opens an era from today; OFF closes the open one at yesterday (an era
    opened today vanishes); a past era is never rewritten."""
    if on:
        if any(hi is None for _lo, hi in spans):
            return None
        return sorted([*spans, (today, None)])
    if not any(hi is None for _lo, hi in spans):
        return None
    until = today - timedelta(days=1)
    spans = [(lo, hi if hi is not None else until) for lo, hi in spans]
    return [(lo, hi) for lo, hi in spans if hi is None or hi >= lo]


def set_unit(db: Session, mid: int, on: bool, today: date) -> bool:
    """Switch one unit; True when anything changed. Does not commit."""
    cur = {m: list(v) for m, v in eras(db).items()}
    spans = _switch(cur.get(int(mid), []), on, today)
    if spans is None:
        return False
    if spans:
        cur[int(mid)] = sorted(spans)
    else:
        cur.pop(int(mid), None)
    value = json.dumps({str(m): [[lo.isoformat(), hi.isoformat() if hi else None]
                                 for lo, hi in v] for m, v in sorted(cur.items())})
    row = db.get(AppSetting, KEY)
    if row is None:
        db.add(AppSetting(key=KEY, value=value))
    else:
        row.value = value
    db.info.pop(_MEMO, None)
    forget_caches()
    return True


# ── One LINE marked «SAP» or «Qo'lda» («Manba», 2026-12-15) ───────────────
# The operator: «Manba» made editable on «Zagruzka fayli» — and, the same day,
# «just column for now … should not effect plan and actual»: the mark is a
# LABEL. Nothing reads it but the column; ПЛАН and ФАКТ stay typed. Admins and
# the unit's brigadir set it (`LINE_ROLES`), from TODAY on, like the unit switch
# above: the same eras, in a row of their own, per line —
#   {"<manager id>": {"<work centre>\t<qty_key>\t<line_key>": [[from, until], …]}}
# A line is the identity a typed quantity is stored under (`pp_calc.line_keys`,
# `pp_line_daily`), so the switch follows the line exactly as its numbers do.
LINES_KEY = "pp_sap_qty_lines"
_LMEMO = "sap_qty_line_eras"
LINE_ROLES = ("admin", "supervisor")


def line_eras(db: Session) -> dict[int, dict[tuple[str, str, str], list]]:
    """{unit id: {(work centre, qty_key, line_key): [(from, until | None), …]}}."""
    if _LMEMO in db.info:
        return db.info[_LMEMO]
    row = db.get(AppSetting, LINES_KEY)
    out: dict[int, dict] = {}
    try:
        data = json.loads((row.value if row else None) or "{}")
    except (TypeError, ValueError):
        data = {}
    for mid, lines in (data.items() if isinstance(data, dict) else ()):
        if not isinstance(lines, dict):
            continue
        got = {}
        for k, raw in lines.items():
            parts = str(k).split("\t")
            spans = _spans(raw) if len(parts) == 3 else []
            if spans:
                got[tuple(parts)] = spans
        try:
            if got:
                out[int(mid)] = got
        except (TypeError, ValueError):
            continue
    db.info[_LMEMO] = out
    return out


def _in(spans, day) -> bool:
    return any(lo <= day and (hi is None or day <= hi) for lo, hi in spans)


def lines_on_day(all_lines: dict, mid, day) -> set:
    """{(qty_key, work centre, line_key)} whose ПЛАН is SAP's on this day — the
    order `pp_calc.compute_dashboard` keys a line by."""
    if mid is None or day is None:
        return set()
    return {(key, wc, lk) for (wc, key, lk), spans in all_lines.get(int(mid), {}).items()
            if _in(spans, day)}


def set_line(db: Session, mid: int, wc: str, key: str, lk: str, on: bool,
             today: date) -> bool:
    """Switch one line; True when anything changed. Does not commit."""
    cur = {m: {k: list(v) for k, v in ls.items()} for m, ls in line_eras(db).items()}
    unit = cur.setdefault(int(mid), {})
    spans = _switch(unit.get((wc, key, lk), []), on, today)
    if spans is None:
        return False
    if spans:
        unit[(wc, key, lk)] = spans
    else:
        unit.pop((wc, key, lk), None)
    value = json.dumps({
        str(m): {"\t".join(k): [[lo.isoformat(), hi.isoformat() if hi else None] for lo, hi in v]
                 for k, v in sorted(ls.items())}
        for m, ls in sorted(cur.items()) if ls})
    row = db.get(AppSetting, LINES_KEY)
    if row is None:
        db.add(AppSetting(key=LINES_KEY, value=value))
    else:
        row.value = value
    db.info.pop(_LMEMO, None)
    db.info.pop(_KMEMO, None)
    forget_caches()
    return True


# ── …and on ONE unit the mark LOCKS ПЛАН to the file (2026-12-16) ──────────
# The operator, for Abdukarimov Sanjar's unit: «which in manba choosed SAP close
# the plan but dont touch actual — the supervisor should not touch the plan
# except the manual ones». Asked, they chose ПЛАН = the line's own «SAP reja»
# (after the «К3» rule — it is the stored snapshot), from TODAY. So on a unit
# named in `LOCK_UNITS`, from `LOCK_FROM`, a line marked «SAP» reads its ПЛАН
# from the file, read-only, and the загрузка counts it; ФАКТ stays typed; a
# «Qo'lda» line is typed as before. Every other unit's mark is still a label.
# `lock_eras` is the marks that lock; `apply_lines` is what every загрузка
# reader runs them through (the v4.874.0 code, gated to these units).
# Erkanboyev Zafarjon's unit joined the same day («do the same for Erkanboyev
# Zafar»), from the same `LOCK_FROM`.
# Maksumov Sanjar's unit joined the same day for ONE team only («reflect the
# sap plan … to plan only for B2881 team now»): `LOCK_WCS` names the work
# centres a unit locks on; a unit not named there locks on all of its lines.
# Abdukarimov Sanjar's unit was taken out for an hour (v4.901.2) while his
# «SAP reja» read 0 — the v4.901.0 shift rule had zeroed it at a 22:41 upload —
# and put BACK in v4.901.3 once it was restated: «Abdukarimov Sanjar should
# work only with SAP, but just dont touch to the manual ones».
# Aripova Manzura's unit joined on 2026-12-19 («close the page for writing
# plan, in source which written SAP it should read sap plan, the manual part
# they have to write it by themselves») — from THAT day: `LOCK_UNIT_FROM`
# names a unit's own first day, so her 16–18 Dec keep the typed ПЛАН they
# were read with.
# Raximova Kamola's unit joined on 2026-12-21 («can you make same for RAXIMOVA
# KAMOLA») — from that day; both spellings, since «Рахимова» folds to
# «rakhimova» and «Raximova» to «raximova».
_RAXIMOVA = ("Raximova Kamola", "Rakhimova Kamola")
# Niyozov Izzatilla's unit the same day («do the same for Niyozov Izzatulla») —
# the code's spelling and the operator's.
_NIYOZOV = ("Niyozov Izzatilla", "Niyozov Izzatulla")
_ARTIKOVA = ("Artikova Masuda",)  # both her units (shift 1 №2, shift 2 №32), 2026-12-21
LOCK_UNITS = ("Abdukarimov Sanjar", "Erkanboyev Zafarjon", "Maksumov Sanjar",
              "Aripova Manzura") + _RAXIMOVA + _NIYOZOV + _ARTIKOVA
LOCK_WCS = {"Maksumov Sanjar": ("B2881",)}
LOCK_FROM = date(2026, 12, 16)
LOCK_UNIT_FROM = {"Aripova Manzura": date(2026, 12, 19),
                  **{n: date(2026, 12, 21) for n in _RAXIMOVA + _NIYOZOV + _ARTIKOVA}}
_KMEMO = "sap_qty_lock_eras"


def lock_wcs(db: Session, mid) -> Optional[tuple]:
    """The work centres unit `mid`'s marks lock on — None = every one."""
    from app.services import sap_k3
    for unit, wcs in LOCK_WCS.items():
        if sap_k3.named(db, mid, (unit,)):
            return wcs
    return None


def lock_from(db: Session, mid) -> date:
    """The first day unit `mid`'s marks lock — its own, else `LOCK_FROM`."""
    from app.services import sap_k3
    for unit, first in LOCK_UNIT_FROM.items():
        if sap_k3.named(db, mid, (unit,)):
            return first
    return LOCK_FROM


def lock_eras(db: Session) -> dict[int, dict[tuple[str, str, str], list]]:
    """`line_eras` cut to the units of `LOCK_UNITS`, each span from the unit's
    `lock_from`."""
    if _KMEMO in db.info:
        return db.info[_KMEMO]
    from app.services import sap_k3
    out: dict[int, dict] = {}
    for mid, lines in line_eras(db).items():
        if not sap_k3.named(db, mid, LOCK_UNITS):
            continue
        wcs = lock_wcs(db, mid)
        first = lock_from(db, mid)
        got = {}
        for k, spans in lines.items():
            if wcs is not None and k[0] not in wcs:
                continue
            cut = [(max(lo, first), hi) for lo, hi in spans
                   if hi is None or hi >= first]
            if cut:
                got[k] = cut
        if got:
            out[mid] = got
    db.info[_KMEMO] = out
    return out


def locks_on(db: Session, mid, day) -> bool:
    """Does a «SAP» mark lock ПЛАН on this unit-day (the page words its switch
    by it)?"""
    if mid is None or day is None or day < LOCK_FROM:
        return False
    from app.services import sap_k3
    return sap_k3.named(db, mid, LOCK_UNITS) and day >= lock_from(db, mid)


# ── …and on Erkanboyev Zafarjon's unit «Manba» is not his (2026-12-18) ──────
# The operator: «for Erkanboyev Zafar's workload file take out only for him the
# source column, and he cannot write in the plan which in source is written
# SAP; in the manual part he has to be able to write». The plan half is the
# lock above (`LOCK_UNITS`, since 16 Dec). This half: on a unit named in
# `MANBA_HIDDEN` the «Manba» column is not drawn for anybody but an admin
# (`page_admin` on the production page), and such a viewer may not switch a
# line there either — so the brigadir cannot turn a «SAP» line «Qo'lda» to
# type its ПЛАН. The marks stay as they are; admins still see and set them.
# Aripova Manzura's unit too (2026-12-19, «take out the source column for
# them») — locked from that day above.
MANBA_HIDDEN = ("Erkanboyev Zafarjon", "Aripova Manzura") + _RAXIMOVA + _NIYOZOV + _ARTIKOVA


def manba_hidden(db: Session, mid) -> bool:
    """Is «Manba» withheld from non-admins on unit `mid`?"""
    if mid is None:
        return False
    from app.services import sap_k3
    return sap_k3.named(db, mid, MANBA_HIDDEN)


def apply_lines(unit_lines: dict, products, per_line: dict, snap: dict,
                lo: Optional[date] = None, hi: Optional[date] = None,
                approved: Optional[dict] = None) -> dict:
    """`per_line` with every LOCKING line's ПЛАН set to ITS SAP number on the
    days it is marked — the line's own «SAP reja» (`pp_calc.line_sap`: its
    step, share, pieces, batches), 0 where the file has no row; its ФАКТ
    untouched. `unit_lines` = one unit's `lock_eras`; `snap` = {(work centre,
    qty_key, date): (plan_qty, sap_by_op)} from `pp_daily`; `products` the
    catalog lines in force over [lo, hi]. A per-line value is the narrowest
    level `pp_calc._line_minutes` reads, so the line's typed ПЛАН is passed
    over and kept stored. `approved` = {(work centre, qty_key, date, line_key):
    the plan an admin approved in place of the file's} (`plan_requests`) — it
    answers before the snapshot. Returns a NEW dict when it changes anything; the
    caller's is never written."""
    if not unit_lines:
        return per_line
    from app.services.pp_calc import daily_key, line_keys, line_sap
    keys = line_keys(products)
    ops = {}
    for p in products:
        k = keys.get(p.id)
        if k:
            ops[(p.work_center, daily_key(p.sap_code, p.name), k)] = p.op
    dates: dict = {}
    for (wc, key, d) in snap:
        dates.setdefault((wc, key), set()).add(d)
    have: dict = {}
    for (wc, key, d, lk) in per_line:
        have.setdefault((wc, key, lk), set()).add(d)
    out = None
    for (wc, key, lk), spans in unit_lines.items():
        if (wc, key, lk) not in ops or _local(key):
            continue
        for d in dates.get((wc, key), set()) | have.get((wc, key, lk), set()):
            if (lo is not None and d < lo) or (hi is not None and d > hi) or not _in(spans, d):
                continue
            s = snap.get((wc, key, d))
            plan = 0.0
            if s is not None:
                q = line_sap({"sap_plan": float(s[0] or 0), "sap_actual": 0.0, "by_op": s[1]},
                             ops[(wc, key, lk)], key, wc, d)
                plan = float(q.get("sap_plan") or 0)
            ok = (approved or {}).get((wc, key, d, lk))
            if ok is not None:
                plan = float(ok)
            if out is None:
                out = dict(per_line)
            _p, a = per_line.get((wc, key, d, lk), (None, None))
            out[(wc, key, d, lk)] = (plan, a)
    return out if out is not None else per_line


def forget_caches() -> None:
    """The kept minutes are stamped by the quantity rows, not by this switch —
    drop them so the next read sees the rule."""
    from app.services import labor_kept
    labor_kept.forget()


def shared_row(d, sap: bool) -> tuple:
    """The `shared` tuple `pp_calc._line_minutes` reads for one `pp_daily` row
    (plan, actual, plan typed?, actual typed?). On a SAP unit-day a SAP-coded
    row's ПЛАН is the snapshot, flagged as «typed» so no gate silences it, and
    its ФАКТ is read as typed; a code-less row, and every row of any other
    day, is read as it always was."""
    if sap and not _local(d.sap_code):
        return (float(d.plan_qty or 0),
                float((d.actual_override if d.actual_override is not None else d.actual_qty) or 0),
                True, d.actual_override is not None)
    return (
        float((d.plan_override if d.plan_override is not None else d.plan_qty) or 0),
        float((d.actual_override if d.actual_override is not None else d.actual_qty) or 0),
        d.plan_override is not None, d.actual_override is not None,
    )


def line_row(sap: bool, qty_key, plan_override, actual_override,
             plan_approved=None) -> tuple:
    """The `per_line` pair (plan, actual) for one `pp_line_daily` row — None =
    not typed. On a SAP unit-day a SAP-coded line's typed ПЛАН does not count
    (the snapshot answers, or the plan an admin approved in its place —
    `plan_requests`); its typed ФАКТ does."""
    plan = plan_approved if (sap and not _local(qty_key)) else plan_override
    return ((float(plan) if plan is not None else None),
            (float(actual_override) if actual_override is not None else None))


def _local(key) -> bool:
    from app.services.pp_calc import is_local_key
    return is_local_key(key)
