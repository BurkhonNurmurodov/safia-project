"""«Nuqsonlar» (/defects, 2026-11-30) — a cell's brak per SKU per day.

The operator's paper «Контрольный лист» on the platform: a leader picks ONE
cell and ONE of its SKUs, and types, per day, how much of each defect the line
had. docs/defects.md holds every ruling; this module is the arithmetic and the
storage, `routers/defects.py` decides who may see and change what.

* **An SKU is a catalog LINE of the cell** — the line's quantity identity
  (`pp_calc.daily_key`, its work centre, `pp_calc.line_keys`), so two
  operations of one SKU are two entries, and a catalog edit carries the
  defects with the line (:func:`carry`, called from
  `production._carry_manual_quantities` beside the typed ПЛАН/ФАКТ).
* **Which lines stand in a cell** — the unit the cell stood in that day
  (`cell_links`), its work centre (`cells.sap_code`), and its letter: a
  lettered cell takes its letter's lines and the unlettered ones
  (`wc_group.in_scope`'s rule).
* **The plan and the fact are «Zagruzka fayli»'s** — resolved by the very loop
  the загрузка reads (`pp_calc.line_facts` over `zagruzka_source`'s inputs), so
  a line's numbers here are the numbers on its row there.
* **A row stands from the day it is added** (`DefectRow`, from the cell's
  today on) and a removal ends it before today: neither touches a past day.
* **A typed 0 is an ANSWER and is stored** (2026-12-22); a cleared value is a
  deleted `DefectCount`. The figures still read an empty line as 0, but the
  leaders' checklist does not: :func:`progress` counts an SKU as filled only
  when at least one of its defects carries a typed number that day.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Iterable, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import DefectCount, DefectName, DefectRow
from app.services import cell_links, pp_calc, zagruzka_source
from app.services.cell_lookup import norm_code
from app.services.wc_group import norm_group as _norm_group
from app.translit import transliterate_text

# Units counted in tenths; every other unit (dona, qozon, none stated) is whole.
DECIMAL_UOMS = frozenset({"kg", "litr"})
SEP = "\t"   # an SKU id is its three identity parts — no part ever holds a tab


# ── identities and calendars ─────────────────────────────────────────────────

def sku_id(ident: tuple) -> str:
    return SEP.join(ident)


def parse_sku(value) -> Optional[tuple]:
    parts = str(value or "").split(SEP)
    return tuple(parts) if len(parts) == 3 and parts[0] else None


def week_of(d: date) -> list[date]:
    mon = d - timedelta(days=d.weekday())
    return [mon + timedelta(days=i) for i in range(7)]


def month_of(d: date) -> list[date]:
    first = d.replace(day=1)
    nxt = (first + timedelta(days=32)).replace(day=1)
    return [first + timedelta(days=i) for i in range((nxt - first).days)]


def norm_group(value) -> Optional[str]:
    """`wc_group.norm_group` that never raises on a stored oddity."""
    try:
        return _norm_group(value)
    except Exception:
        return (str(value or "").strip().upper() or None)


def decimals(uom: Optional[str]) -> int:
    return 1 if uom in DECIMAL_UOMS else 0


# ── the shared list's standard (2026-12-28, docs/defects.md) ─────────────────
_APOSTROPHES = "ʻʼ’‘`´′"
NAME_MAX = 120


def standard_name(name, case: bool = True) -> str:
    """The form a defect is STORED in — Uzbek Latin, one kind of apostrophe,
    single spaces, a capital first letter and (`case`, a name typed on the
    floor) the rest small: «PAST BULGAN» and «соч чиккан» join the list as
    «Past bulgan» and «Soch chikkan». An admin's correction keeps its own
    capitals (`case=False`)."""
    s = transliterate_text(" ".join(str(name or "").split()), "uz")
    for ch in _APOSTROPHES:
        s = s.replace(ch, "'")
    if case:
        s = s.lower()
    return s[:1].upper() + s[1:]


def name_key(name) -> str:
    """One defect per spelling: the standard form folded further — case, every
    apostrophe, and the letters a Russian keyboard cannot tell apart (қ typed
    as к, ҳ as х: q = k, x = h). «Кизариб кетган», «Qizarib ketgan» and
    «qizarib  ketgan» are one defect in the shared list."""
    s = standard_name(name).lower().replace("'", "")
    return " ".join(s.replace("kh", "h").replace("x", "h").replace("q", "k").split())


# «Brak yo'q» is not a defect (the operator, 2026-12-28): within a week of the
# checklist task the floor had typed «0», «brak yuq», «брак йук» … into the
# shared list — six spellings on 1,133 of 1,573 lines — to have a row to put a
# 0 in. Words are compared in :func:`name_key`'s fold.
_DEFECT_WORDS = ("brak", "nukson", "defekt", "defect", "kamchilik", "muammo", "hato", "zamechani")
_NOT = frozenset({"yok", "yuk", "yo", "net", "netu", "no", "none", "nol", "zero", "bez", "emas", "hech",
                  "ne", "bylo", "nebylo", "nichego", "pusto", "na", "otsutstvuyet", "otsutstvuet",
                  "bolmadi", "bulmadi", "bolmagan", "bulmagan", "chikmadi", "chikmagan",
                  "mavjud", "aniklanmadi", "topilmadi"})
_FILL = frozenset({"narsa", "nima", "bugun", "umuman", "hozir", "bor", "ta", "dona", "edi", "kanday",
                   "chikdi", "boldi", "buldi"})
_FINE = frozenset({"yahshi", "toza", "normal", "norma", "norm", "normalno", "ok", "okay", "good", "zor",
                   "zur", "alo", "joyida", "hammasi", "hamma", "barchasi", "vse", "vsyo", "horosho",
                   "otlichno", "chisto", "sifatli", "standart"})


def _near(word: str, target: str) -> bool:
    """`word` is `target` give or take one letter («bbrak», «rak», «brk»)."""
    if word == target:
        return True
    a, b = (word, target) if len(word) <= len(target) else (target, word)
    if len(b) - len(a) > 1:
        return False
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i + 1:] == b[i + 1:] if len(a) == len(b) else a[i:] == b[i + 1:]


def _defect_word(w: str) -> bool:
    return _near(w, "brak") or any(w.startswith(x) for x in _DEFECT_WORDS)


def none_name(name) -> bool:
    """Does `name` say «there is no defect» instead of naming one — «0», «-»,
    «brak yuq», «брак йук», «нет брака», «yo'q», «hammasi yaxshi», the bare
    word «brak»? Such a name never joins the shared list. A defect that happens
    to hold a «no» is still a defect: «Kremi yo'q», «бисквит йук», «Toza emas»."""
    words = ["".join(ch for ch in w if ch.isalnum()) for w in name_key(name).split()]
    words = [w for w in words if w]
    if not any(ch.isalpha() for w in words for ch in w):
        return True                                  # «0», «-», «...», nothing
    fill = lambda w: w in _FILL or len(w) == 1       # noqa: E731 — «yo q», «n/a»: a lone letter says nothing
    rest = [w for w in words if not w.isdigit()]
    if all(fill(w) for w in rest):
        return True                                  # «0 ta», «bugun», «n/a»
    if all(w in _FINE or fill(w) for w in rest) and any(w in _FINE for w in rest):
        return True                                  # «hammasi yaxshi», «toza»
    if all(w in _NOT or fill(w) for w in rest) and any(w != "emas" and w in _NOT for w in rest):
        return True                                  # «yo'q», «нет», «hech narsa yo'q»
    said = [w for w in rest if _defect_word(w)]
    return bool(said) and all(w in _NOT or fill(w) for w in rest if w not in said)


# ── the cell's lines and their quantities ────────────────────────────────────

def cell_lines(db: Session, cell, days: Iterable[date]) -> dict[tuple, dict]:
    """``{identity: {sap_code, name, op, labor, uom, days: {date: (plan, fact)}}}``
    — every catalog line standing in `cell` on any of `days`, with its ПЛАН and
    ФАКТ on each day it had a quantity row. A day missing from `days` of a
    line = nothing typed there (0)."""
    return cells_lines(db, [cell], days).get(cell.id, {})


def cells_lines(db: Session, cells: Iterable, days: Iterable[date]) -> dict[int, dict[tuple, dict]]:
    """:func:`cell_lines` for several cells at once — ``{cell id: its lines}``,
    every unit's catalog and quantities read ONCE (`_labor_inputs` over the
    union of the units), so «Ro'yxat» and «Tahlil» cost one read, not one per
    cell. A cell is answered exactly as `cell_lines` alone answers it."""
    days = sorted(set(days))
    out: dict[int, dict[tuple, dict]] = {}
    plan, units = [], set()
    for cell in cells:
        out[cell.id] = {}
        code = norm_code(cell.sap_code)
        if not days or not code:
            continue
        unit_on = {d: cell_links.value_on(cell, "manager_id", d) for d in days}
        letter_on = {d: norm_group(cell_links.letter_on(cell, d)) for d in days}
        mids = {u for u in unit_on.values() if u}
        if mids:
            units |= mids
            plan.append((cell.id, code, unit_on, letter_on, mids))
    if not plan:
        return out
    prods, shared, per_line = zagruzka_source._labor_inputs(db, units, days[0], days[-1])
    for mid, products, sh, pl in zagruzka_source._per_span(prods, shared, per_line):
        keys = None
        for cid, code, unit_on, letter_on, mids in plan:
            if mid not in mids:
                continue
            if keys is None:
                keys = pp_calc.line_keys(products)
            mine = {}
            for p in products:
                if p.active and norm_code(p.work_center) == code:
                    mine[(pp_calc.daily_key(p.sap_code, p.name), p.work_center or "",
                          keys.get(p.id, ""))] = p
            if not mine:
                continue
            # Every line of the cell, a Трудоемкость or not — a plan is a plan
            # (`_lines_of` drops the labor-less ones: they have no minutes).
            lbk, sap_off = {}, set()
            for (qk, wc, lk), p in mine.items():
                lbk.setdefault((wc, qk), []).append((lk, float(p.labor_time or 0)))
                if not pp_calc.takes_sap(p.sap_code, p.auto_fill):
                    sap_off.add((wc, qk, lk))
            got = out[cid]

            def emit(wc, qk, lk, d, qp, qa, _pv, _av, mid=mid, mine=mine, got=got,
                     unit_on=unit_on, letter_on=letter_on):
                if unit_on.get(d) != mid:
                    return
                p = mine[(qk, wc, lk)]
                mark, grp = letter_on.get(d), norm_group(p.wc_group)
                if mark and grp and grp != mark:
                    return
                rec = got.setdefault((qk, wc, lk), {"days": {}})
                rec["days"][d] = (float(qp or 0), float(qa or 0))
                rec.update(sap_code=p.sap_code or "", name=" ".join(str(p.name or "").split()),
                           op=(p.op or "").strip() or None, uom=p.uom,
                           labor=float(p.labor_time) if p.labor_time is not None else None)

            pp_calc.line_facts(lbk, sh, pl, emit, 60.0, sap_off)
    return out


def worked(rec: dict, d: date) -> bool:
    """The line had a ПЛАН or a ФАКТ on `d` — the day it may carry defects."""
    plan, fact = rec["days"].get(d, (0.0, 0.0))
    return plan > 0 or fact > 0


def progress(db: Session, cells: Iterable, day: date) -> dict[int, list[dict]]:
    """``{cell id: [{id, name, op, sap_code, filled}]}`` — every SKU the cell
    worked on `day` (:func:`worked`), and whether at least ONE of its defects
    carries a typed number that day. A typed 0 counts, an empty line does not
    (the operator, 2026-12-22). THE one answer for the leaders' checklist
    (`leader_auto`, check `defects`) and for the marks on «Kiritish»; a cell
    that did not work has an empty list and owes nothing."""
    cells = list(cells)
    lines = cells_lines(db, cells, [day])
    typed = set()
    if cells:
        typed = {(r.cell_id, (r.qty_key, r.work_center, r.line_key)) for r in
                 db.query(DefectCount.cell_id, DefectCount.qty_key, DefectCount.work_center,
                          DefectCount.line_key)
                 .filter(DefectCount.cell_id.in_([c.id for c in cells]),
                         DefectCount.date == day).distinct().all()}
    return {c.id: [{**s, "filled": (c.id, parse_sku(s["id"])) in typed}
                   for s in listed(lines.get(c.id, {}), [day])]
            for c in cells}


def listed(lines: dict[tuple, dict], days: Iterable[date]) -> list[dict]:
    """The SKU filter: the lines with a plan or a fact on any of `days`, named
    by SKU, then operation (or Трудоемкость) where the cell has the same SKU
    twice."""
    days = list(days)
    keep = [(ident, rec) for ident, rec in lines.items() if any(worked(rec, d) for d in days)]
    twice = _twice(rec for _i, rec in keep)
    out = []
    for ident, rec in keep:
        out.append({"id": sku_id(ident), "name": rec["name"], "sap_code": rec["sap_code"],
                    "op": _extra(rec, twice), "uom": rec["uom"]})
    out.sort(key=lambda s: (s["name"].lower(), s["op"] or ""))
    return out


def _twice(recs) -> dict:
    """{SKU name: how many of the cell's lines carry it}."""
    out: dict = {}
    for rec in recs:
        out[rec["name"]] = out.get(rec["name"], 0) + 1
    return out


def _extra(rec: dict, twice: dict) -> Optional[str]:
    """What tells one SKU from its twin in the same cell: the operation
    («Faza»), else its Трудоемкость — None for an SKU the cell has once."""
    if twice.get(rec["name"], 0) > 1:
        return rec["op"] or (("%g" % rec["labor"]) if rec["labor"] is not None else None)
    return None


# ── the rows, the counts and the figures ─────────────────────────────────────

def _line_filter(q, model, cell_id: int, ident: tuple):
    return q.filter(model.cell_id == cell_id, model.qty_key == ident[0],
                    model.work_center == ident[1], model.line_key == ident[2])


def spans(db: Session, cell_id: int, ident: tuple) -> list[DefectRow]:
    return _line_filter(db.query(DefectRow), DefectRow, cell_id, ident).all()


def stands(row: DefectRow, d: date) -> bool:
    return row.from_date <= d and (row.to_date is None or d < row.to_date)


def counts(db: Session, cell_id: int, ident: tuple, lo: date, hi: date) -> dict:
    """``{(defect_id, date): value}``."""
    q = _line_filter(db.query(DefectCount.defect_id, DefectCount.date, DefectCount.value),
                     DefectCount, cell_id, ident)
    return {(r.defect_id, r.date): float(r.value)
            for r in q.filter(DefectCount.date >= lo, DefectCount.date <= hi).all()}


def figures(rows: list[DefectRow], cnt: dict, rec: Optional[dict], days: list[date]) -> dict:
    """Per day: brak (None where no defect stood — nothing was asked that day),
    the ФАКТ (None until typed) and brak % of it; plus the period's totals over
    the days a defect stood. Empty means 0."""
    per_day, tb, tf, pb = {}, 0.0, 0.0, 0.0
    for d in days:
        live = {r.defect_id for r in rows if stands(r, d)}
        brak = round(sum(cnt.get((i, d), 0.0) for i in live), 1) if live else None
        fact = (rec["days"].get(d, (0.0, 0.0))[1] if rec else 0.0) or None
        pct = (brak * 100.0 / fact) if (brak is not None and fact) else None
        per_day[d.isoformat()] = {"brak": brak, "fact": fact, "pct": pct}
        if brak is not None:
            tb += brak
            if fact:            # the % pairs a day's brak with its own ФАКТ only:
                tf += fact      # today's brak before its ФАКТ is typed would
                pb += brak      # otherwise read high all shift
    any_day = any(v["brak"] is not None for v in per_day.values())
    total = {"brak": round(tb, 1) if any_day else None, "fact": tf or None,
             "pct": (pb * 100.0 / tf) if (any_day and tf) else None}
    return {"days": per_day, "total": total}


def order(rows: list[DefectRow]) -> list[int]:
    """The defect ids in their hand-set order (a defect's latest run's `pos`)."""
    pos = {}
    for r in rows:
        pos[r.defect_id] = max(pos.get(r.defect_id, -1), r.pos or 0)
    return sorted(pos, key=lambda i: (pos[i], i))


# ── every cell at once: «Ro'yxat» and «Tahlil» (2026-12-02) ──────────────────

def line_name(ident: tuple, rec: Optional[dict], twice: dict) -> dict:
    """An SKU as the register prints it — the sheet's own naming (`listed`).
    A line the catalog no longer answers for keeps the name its key holds."""
    if rec:
        return {"name": rec["name"], "op": _extra(rec, twice), "sap_code": rec["sap_code"],
                "uom": rec["uom"]}
    qk = ident[0]
    local = qk.startswith(pp_calc.LOCAL_PREFIX)
    return {"name": qk[len(pp_calc.LOCAL_PREFIX):] if local else qk, "op": None,
            "sap_code": "" if local else qk, "uom": None}


def overview(db: Session, cells: list, lo: date, hi: date, today_of: dict,
             only: Optional[set] = None) -> dict:
    """Every defect of `cells` over ``lo … hi`` — what «Ro'yxat» lists and
    «Tahlil» draws. `today_of` = {cell id: that cell's today}: no day past it
    is read. `only` = the defect ids kept (None = every defect).

    * ``counts`` — every stored count above 0, one per line, defect and day
      (a typed 0 says «none»: it is no defect to list or to count).
    * ``lines``  — per (cell, SKU line) standing in the period: the sheet's own
      :func:`figures` over its days, so a line's % here is its «Hafta» / «Oy» %
      on the sheet for the same days.
    * a group's brak % POOLS its lines — Σ brak ÷ Σ ФАКТ over the line-days
      with a typed ФАКТ (the sheet's rule, each line in its own unit); a count
      in one unit is never added to another's, so the places are ranked by %,
      and the defects by how often they were written down.
    """
    out = {"counts": [], "lines": [], "trend": {}, "defects": [], "cells": [],
           "total": {"pct": None, "cells_tracked": 0, "cells_brak": 0,
                     "skus_tracked": 0, "skus_brak": 0, "records": 0}}
    by_id = {c.id: c for c in cells}
    if not by_id or lo > hi:
        return out
    ids = list(by_id)
    rows = [r for r in db.query(DefectRow).filter(
        DefectRow.cell_id.in_(ids), DefectRow.from_date <= hi,
        (DefectRow.to_date.is_(None)) | (DefectRow.to_date > lo)).all()
        if only is None or r.defect_id in only]
    span: dict = {}
    for r in rows:
        span.setdefault((r.cell_id, (r.qty_key, r.work_center, r.line_key)), []).append(r)
    cnt: dict = {}
    counts = []
    for x in db.query(DefectCount.id, DefectCount.cell_id, DefectCount.qty_key,
                      DefectCount.work_center, DefectCount.line_key, DefectCount.defect_id,
                      DefectCount.date, DefectCount.value, DefectCount.by_name,
                      DefectCount.updated_at).filter(
            DefectCount.cell_id.in_(ids), DefectCount.date >= lo, DefectCount.date <= hi).all():
        if only is not None and x.defect_id not in only:
            continue
        if x.date > today_of.get(x.cell_id, hi):
            continue
        key = (x.cell_id, (x.qty_key, x.work_center, x.line_key))
        cnt.setdefault(key, {})[(x.defect_id, x.date)] = float(x.value)
        if x.value > 0:
            counts.append(x)
    keys = set(span) | set(cnt)
    if not keys:
        return out

    firsts = [r.from_date for k in span for r in span[k]] + [d for v in cnt.values() for _i, d in v]
    start = max(lo, min(firsts))
    end = min(hi, max(today_of.get(cid, hi) for cid, _i in keys))
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)] if start <= end else []
    lines = cells_lines(db, [by_id[cid] for cid in {cid for cid, _i in keys}], days)
    twice = {cid: _twice(recs.values()) for cid, recs in lines.items()}

    trend: dict = {}
    per_cell: dict = {}
    for key in sorted(keys, key=lambda k: (k[0], k[1])):
        cid, ident = key
        rec = lines.get(cid, {}).get(ident)
        mine = [d for d in days if d <= today_of.get(cid, hi)]
        fig = figures(span.get(key, []), cnt.get(key, {}), rec, mine)
        pb = tf = 0.0
        tracked = False
        for ds, v in fig["days"].items():
            if v["brak"] is None:
                continue
            tracked = True
            slot = trend.setdefault(ds, [0.0, 0.0])
            if v["fact"]:
                pb += v["brak"]
                tf += v["fact"]
                slot[0] += v["brak"]
                slot[1] += v["fact"]
        hit = [d for (_i, d), v in cnt.get(key, {}).items() if v > 0]
        line = {"cell_id": cid, "ident": ident, "rec": rec,
                **line_name(ident, rec, twice.get(cid, {})),
                "tracked": tracked, "brak": bool(hit), "pb": pb, "tf": tf,
                "pct": (pb * 100.0 / tf) if tf else None,
                "last": max(hit) if hit else None}
        out["lines"].append(line)
        c = per_cell.setdefault(cid, {"cell_id": cid, "pb": 0.0, "tf": 0.0, "tracked": False,
                                      "brak": False, "skus": 0})
        c["pb"] += pb
        c["tf"] += tf
        c["tracked"] |= tracked
        c["brak"] |= bool(hit)
        c["skus"] += 1 if hit else 0

    for c in per_cell.values():
        c["pct"] = (c["pb"] * 100.0 / c["tf"]) if c["tf"] else None
    out["cells"] = list(per_cell.values())
    out["trend"] = {ds: {"brak": round(v[0], 3), "fact": round(v[1], 3)}
                    for ds, v in sorted(trend.items())}

    times: dict = {}
    for x in counts:
        t = times.setdefault(x.defect_id, {"defect_id": x.defect_id, "times": 0, "cells": set()})
        t["times"] += 1
        t["cells"].add(x.cell_id)
    out["defects"] = sorted(({"defect_id": t["defect_id"], "times": t["times"], "cells": len(t["cells"])}
                             for t in times.values()), key=lambda t: (-t["times"], t["defect_id"]))
    out["counts"] = counts

    pb = sum(c["pb"] for c in per_cell.values())
    tf = sum(c["tf"] for c in per_cell.values())
    out["total"] = {
        "pct": (pb * 100.0 / tf) if tf else None,
        "cells_tracked": sum(1 for c in per_cell.values() if c["tracked"] or c["brak"]),
        "cells_brak": sum(1 for c in per_cell.values() if c["brak"]),
        "skus_tracked": sum(1 for ln in out["lines"] if ln["tracked"] or ln["brak"]),
        "skus_brak": sum(1 for ln in out["lines"] if ln["brak"]),
        "records": len(counts),
    }
    return out


# ── the shared list ──────────────────────────────────────────────────────────

def find_or_create_name(db: Session, name: str, by_key: Optional[str],
                        by_name: Optional[str]) -> DefectName:
    """The defect called `name` in the shared list, created with the next code
    (D01, D02, …) and in the list's standard form (:func:`standard_name`) when
    nobody has it yet. A name merged into another is never the answer; one
    taken out of the list is — the caller refuses it."""
    want = name_key(name)
    for n in db.query(DefectName).filter(DefectName.merged_into.is_(None)).order_by(DefectName.id).all():
        if name_key(n.name) == want:
            return n
    for _ in range(3):
        top = max((int(c[1:]) for (c,) in db.query(DefectName.code).all()
                   if c[1:].isdigit()), default=0)
        row = DefectName(code=f"D{top + 1:02d}", name=standard_name(name)[:NAME_MAX],
                         created_by_key=by_key, created_by_name=by_name)
        try:
            with db.begin_nested():
                db.add(row)
                db.flush()
            return row
        except IntegrityError:   # another session took that code a moment ago
            continue
    raise RuntimeError("could not give the defect a code")


def _union(spans_: list[tuple]) -> list[tuple]:
    """Runs of days ``(from, to)`` — `to` exclusive, None = still standing —
    joined wherever they touch or overlap."""
    out: list[list] = []
    for lo, hi in sorted(spans_, key=lambda x: x[0]):
        if out and (out[-1][1] is None or lo <= out[-1][1]):
            if out[-1][1] is not None and (hi is None or hi > out[-1][1]):
                out[-1][1] = hi
        else:
            out.append([lo, hi])
    return [tuple(x) for x in out]


def live(db: Session, defect_id) -> Optional[DefectName]:
    """The defect `defect_id` IS now — itself, or the entry it was merged into.
    A sheet opened before a merge still names the old id; what it writes
    belongs to the one defect the two became."""
    n = db.query(DefectName).filter(DefectName.id == defect_id).first()
    seen: set = set()
    while n is not None and n.merged_into and n.id not in seen:
        seen.add(n.id)
        n = db.query(DefectName).filter(DefectName.id == n.merged_into).first()
    return n


def merge(db: Session, sources: Iterable[DefectName], into: DefectName) -> dict:
    """Make `sources` ONE defect with `into` — the same defect under several
    spellings. On every line their runs of days become `into`'s (joined where
    they touch) and their numbers are added onto its own, day by day; the
    sources then hold nothing, leave the list and point at `into`
    (`merged_into`). Nothing a day carried is lost: a line's brak reads the
    same before and after. Flushes, never commits."""
    src = [n for n in sources if n.id != into.id]
    if not src:
        return {"names": 0, "rows": 0, "counts": 0}
    ids = [n.id for n in src]
    line = lambda r: (r.cell_id, r.qty_key, r.work_center, r.line_key)      # noqa: E731
    moved_rows = moved_counts = 0

    by_line: dict = {}
    for r in db.query(DefectRow).filter(DefectRow.defect_id.in_(ids + [into.id])).all():
        by_line.setdefault(line(r), []).append(r)
    for rows in by_line.values():
        if not any(r.defect_id != into.id for r in rows):
            continue
        rows.sort(key=lambda r: (r.defect_id != into.id, r.from_date, r.id))
        pos = max(r.pos or 0 for r in rows if r.defect_id == rows[0].defect_id)
        runs = _union([(r.from_date, r.to_date) for r in rows])
        moved_rows += sum(1 for r in rows if r.defect_id != into.id)
        for r, (lo, hi) in zip(rows, runs):
            r.defect_id, r.from_date, r.to_date, r.pos = into.id, lo, hi, pos
        for r in rows[len(runs):]:
            db.delete(r)

    by_day: dict = {}
    for c in db.query(DefectCount).filter(DefectCount.defect_id.in_(ids + [into.id])).all():
        by_day.setdefault((line(c), c.date), []).append(c)
    for cs in by_day.values():
        if not any(c.defect_id != into.id for c in cs):
            continue
        moved_counts += sum(1 for c in cs if c.defect_id != into.id)
        # the number's author is whoever typed the most of it
        lead = max(cs, key=lambda c: (float(c.value), c.updated_at or datetime.min.replace(tzinfo=timezone.utc)))
        keep = next((c for c in cs if c.defect_id == into.id), cs[0])
        total = sum(float(c.value) for c in cs)
        by = (lead.by_key, lead.by_name)
        for c in cs:
            if c is not keep:
                db.delete(c)
        db.flush()                       # the unique key (line, defect, day) is free again
        keep.defect_id, keep.value = into.id, total
        keep.by_key, keep.by_name = by
    now = datetime.now(timezone.utc)
    for n in src:
        n.merged_into, n.retired_at = into.id, n.retired_at or now
    db.flush()
    return {"names": len(src), "rows": moved_rows, "counts": moved_counts}


def retire(db: Session, name: DefectName, end: date) -> int:
    """Take `name` out of the shared list: nobody adds it to a line again, and
    on every line it stands on its run ends before `end` — or after the last
    day that holds a number for it, whichever is later, so no typed day is
    left standing on nothing. Past days keep reading. → the lines it ended on.
    Flushes, never commits."""
    last: dict = {}
    for c in db.query(DefectCount.cell_id, DefectCount.qty_key, DefectCount.work_center,
                      DefectCount.line_key, DefectCount.date).filter(
            DefectCount.defect_id == name.id, DefectCount.date >= end).all():
        k = (c.cell_id, c.qty_key, c.work_center, c.line_key)
        last[k] = max(last.get(k, c.date), c.date)
    ended = set()
    for r in db.query(DefectRow).filter(DefectRow.defect_id == name.id).all():
        k = (r.cell_id, r.qty_key, r.work_center, r.line_key)
        stop = max(end, last[k] + timedelta(days=1)) if k in last else end
        if r.from_date >= stop:
            db.delete(r)                 # it never stood a day it may keep
            ended.add(k)
        elif r.to_date is None or r.to_date > stop:
            r.to_date = stop
            ended.add(k)
    name.retired_at = name.retired_at or datetime.now(timezone.utc)
    db.flush()
    return len(ended)


# ── a catalog edit moves the line: its defects go with it ────────────────────

def carry(db: Session, mid: int, moves: dict, since: Optional[date]) -> int:
    """Re-key every defect of a line whose catalog identity changed —
    `moves` = ``{old identity: new identity}`` from
    `production._carry_manual_quantities`, `since` the day the edit counts from
    (None = every date). A day before `since` keeps the identity its catalog
    had, as the typed quantities do; a run standing across `since` is split
    there. Only the cells of unit `mid` move — an identity is the unit's own,
    and another unit may carry the same one. Never fails the catalog edit: a
    clash is left where it was. Returns how many stored values moved."""
    from app.models import Cell
    cells = [c for (c,) in db.query(Cell.id).filter(Cell.manager_id == mid).all()]
    if not cells or not moves:
        return 0
    try:
        with db.begin_nested():
            return _carry(db, cells, moves, since)
    except Exception:
        import logging
        logging.getLogger(__name__).exception("defects.carry: left in place (unit %s)", mid)
        return 0


def _carry(db: Session, cells: list, moves: dict, since: Optional[date]) -> int:
    moved = 0
    for old, new in moves.items():
        q = db.query(DefectCount).filter(DefectCount.cell_id.in_(cells),
                                         DefectCount.qty_key == old[0],
                                         DefectCount.work_center == old[1],
                                         DefectCount.line_key == old[2])
        if since is not None:
            q = q.filter(DefectCount.date >= since)
        taken = {(c.cell_id, c.defect_id, c.date) for c in db.query(DefectCount).filter(
            DefectCount.cell_id.in_(cells), DefectCount.qty_key == new[0],
            DefectCount.work_center == new[1], DefectCount.line_key == new[2]).all()}
        for c in q.all():
            if (c.cell_id, c.defect_id, c.date) in taken:
                continue        # the new identity already holds that day's count
            c.qty_key, c.work_center, c.line_key = new
            moved += 1
        for r in db.query(DefectRow).filter(DefectRow.cell_id.in_(cells),
                                            DefectRow.qty_key == old[0],
                                            DefectRow.work_center == old[1],
                                            DefectRow.line_key == old[2]).all():
            if r.to_date is not None and since is not None and r.to_date <= since:
                continue
            if since is None or r.from_date >= since:
                r.qty_key, r.work_center, r.line_key = new
            else:
                db.add(DefectRow(cell_id=r.cell_id, qty_key=new[0], work_center=new[1],
                                 line_key=new[2], defect_id=r.defect_id, from_date=since,
                                 to_date=r.to_date, pos=r.pos, created_by_key=r.created_by_key))
                r.to_date = since
            moved += 1
    db.flush()
    return moved
