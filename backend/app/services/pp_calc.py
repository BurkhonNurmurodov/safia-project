"""
Production-planning calculation engine.

Replicates the math of the "Sheet1 ..." brigadir dashboards in the ABC Excel
form. All inputs are plain Python values (the router pulls them from the pp_*
tables); the engine has no DB dependency so it is trivially testable.

Quantities are keyed by (``daily_key``, work center) — the SAP code where a line
has one, a name-derived token where it has none (see :func:`daily_key`).

Per-row (one row per catalog line = SAP code + work center + operation):
    total_labor  (Общ.трудоёмкость, col I) = labor_time * plan_qty   / 60   [minutes]
    actual_labor (col F)                    = labor_time * actual_qty / 60   [minutes]
    people       (ЛЮДИ, col E)              = N for the row's work center
    minutes      (Минут, col J)             = total_labor / people
    pareto       (Парето, col K)            = total_labor / Σ total_labor

Per work center w:
    Q_w   = Σ total_labor over the rows in w
    S_w   = capacity (productive minutes for the roster), hand-set per WC;
            falls back to W_w × PRODUCTIVE_MIN when not configured
    N_w   = ROUND( W_w × Q_w / S_w )             people needed   (U = W*R, R = Q/S)
            W_w and N_w may each be pinned for a single date (pp_work_center_daily);
            a pinned W still feeds the formula, a pinned N replaces its result.
            Under `people_typed_only` the formula is a SUGGESTION only: N is the
            pin or nothing at all (None) — see that parameter.
    load  (Загруженность, col O)             = Q_w / (SHIFT_MIN * N_w)   [IFERROR→0]

Totals (header row):
    total_plan_labor   (I1) = Σ total_labor
    total_actual_labor (F1) = Σ actual_labor
    completion         (E1) = F1 / I1

The two constants are configurable (app_settings):
    SHIFT_MIN      = 480  full clock minutes per person per shift
    PRODUCTIVE_MIN = 408  planned *productive* minutes per person = 85% × SHIFT_MIN.
                          (The Excel's «Для 85% труд» = 425 was 85% of a 500-minute
                          nominal base; dropped so the % is honest against the shift.)
"""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta
from typing import Optional

DEFAULT_SHIFT_MIN = 480.0
DEFAULT_PRODUCTIVE_MIN = 408.0


# A catalog line with no SAP code is keyed by its NAME under this prefix. It
# cannot collide with a SAP code (letter + digits) and the SAP join can never
# produce one, so a synthetic key never reaches the «unknown SKU» list.
LOCAL_PREFIX = "~"


def daily_key(sap_code, name) -> str:
    """The DURABLE identity of one catalog line's plan/fact quantities —
    ``pp_daily.sap_code``.

    A line with a SAP code is keyed by it, exactly as before. A code-less line
    (the ABC form carries several: dough mixes, «Донат», …) is keyed by a
    synthetic token built from its name, because:

      • pp_daily has to survive a catalog re-import, which deletes and re-creates
        every PPProduct row — so the row id is not a durable key; and
      • several code-less lines share one Команда in the real form, so the pair
        ("", work_center) would make them ONE row: type a ПЛАН on the dough mix
        and every other code-less line on that team would silently take it too.

    Renaming a code-less line therefore re-points which quantities it tracks,
    the same way renaming a sap_code does.
    """
    code = (sap_code or "").strip()
    if code:
        return code
    return LOCAL_PREFIX + " ".join((name or "").split()).lower()


def takes_sap(sap_code, auto_fill=True) -> bool:
    """Does this catalog line take its ПЛАН/ФАКТ from the SAP upload?

    THE predicate, and the only spelling of it: five readers ask the question —
    `compute_dashboard` (the Positions table and its export), `line_minutes`
    (`/zagruzka-cell`, `/live`, the fleet загрузка) and the upload itself
    (`production._ingest_for_manager`) — and two spellings is how the page and
    the загрузка start reporting different minutes for one day.

    Two facts, one answer:

      • **No SAP code, no SAP data.** The фаза join reaches a line through its
        code, so a code-less one (a dough mix, «Донат») could never be filled by
        the file and never was — `daily_key` mints it a synthetic key the join
        cannot produce. Its number has always been the one somebody typed.
      • **`pp_products.auto_fill` off** — an operator has said this row's
        quantities are kept by hand (models.PPProduct).

    A line that answers False goes quiet on the SAP SNAPSHOT and on nothing
    else. What a PERSON typed still answers — the line's own value
    (`PPLineDaily`), and failing that the group's hand-typed override on the
    same `pp_daily` row — because the switch is about the FILE, not about who is
    allowed to state a number. Reading it as "this row has no quantities" would
    blank a figure somebody entered, on every past date at once, which is the
    accident `production._carry_manual_quantities` exists to prevent arriving
    through a different door; and a code-less line, which has answered False
    here since before the flag existed, is exactly the row that carries such
    values today.

    So the row's number is whatever was typed for it, and an upload leaves that
    alone (`production._ingest_for_manager`).

    `auto_fill=True` by default so a caller that has not been taught the column
    behaves exactly as it did before it existed.
    """
    if not str(sap_code or "").strip():
        return False
    return auto_fill is not False


def line_numbers(products) -> dict:
    """{product id: rank of that line inside its (daily_key, work centre) group}.

    NOT the identity of a per-line quantity — `line_keys` is, and the docstring
    there says why a rank cannot be. This survives for exactly two jobs: the
    one-shot startup migration that converts the ranks v4.31.1 briefly stored
    into durable keys, and resolving a `line_no` sent by a bundle from that same
    build. Do not key anything new by it.

    `products` is an iterable of objects or dicts carrying id / sap_code / name /
    work_center / sort_order. Ordered by (sort_order, id), the catalog's own
    order — the same order `_build_dashboard` lists positions in, so rank 0 is
    the group's first line on screen.

    Pass EVERY line of the unit, active or not. The rank is a position in the
    catalog, not in what is currently displayed: computing it over the active
    lines alone would re-point a stored value the moment somebody unticks a line
    above it. A group of one always answers 0, which is why a unit with no
    duplicate lines can never grow a per-line row it did not ask for.
    """
    def field(p, k):
        return p.get(k) if isinstance(p, dict) else getattr(p, k, None)

    rows = []
    for p in products:
        rows.append((
            _f(field(p, "sort_order")),
            field(p, "id") or 0,
            field(p, "id"),
            daily_key(field(p, "sap_code"), field(p, "name")),
            field(p, "work_center") or "",
        ))
    rows.sort(key=lambda r: (r[0], r[1]))

    seen: dict[tuple[str, str], int] = {}
    out: dict = {}
    for _so, _id, pid, key, wc in rows:
        n = seen.get((key, wc), 0)
        seen[(key, wc)] = n + 1
        if pid is not None:
            out[pid] = n
    return out


# ── Which DAY a position counts on ────────────────────────────────────────────
# THE floor. From this day BOTH figures of a position — ПЛАН and ФАКТ — count on
# the order's БазисСрокКонца (заголовок col J) and on no other day, for BOTH
# shifts. The operator's directive, 2026-09-17.
#
# The defect it closes. «Поставлено» is an ORDER-header field carrying no date of
# its own, so the only thing that could ever date it was the фаза operation it is
# joined through: `faza_quantities` folds it once per order INSIDE one day, but
# the ingest runs per DATE, so an order whose operations start on two days had
# its FULL delivered quantity written to both. And the ПЛАН of an order due
# TOMORROW was counted against TODAY's delivery: on 17.09.2026 F00001895 at A1443
# read ПЛАН 680 — order 1764353 (360, due 17.09) plus order 1765394 (320, due
# 18.09) — against ФАКТ 340, i.e. 50% for a day that had in fact delivered 340 of
# the 360 it owed. The order's own basic finish date is the one field that puts
# both halves of a position on the same day.
#
# What this reopens, deliberately and with the consequence stated to the operator
# first: the 29.08.2026 ruling that a shift is credited on the day it STARTED the
# work (`pp_parser.FZ_DATE`, col H «СамРанДатаНчлВыполнен»). On shift 2 the due
# date is the morning AFTER by construction, so a night that opens 17.09 at 20:00
# is due 18.09 and its plan now lands there — on a date whose typed headcount and
# attendance belong to the next night. The загрузка divides one by the other.
# Asked and answered: "for both plan and fakt and for both shifts".
#
# What keeps the 29.08 incident from repeating is `ops_for_day`'s reach: a фаза
# row is stored under the date its own col H names, and the day that OWNS it
# reads it back out of every slice in `_SLICE_BACK`/`_SLICE_FWD`. So a row does
# not have to appear in its due day's own file to be counted there, which is
# exactly what dropped 28 operations when col I was tried.
#
# A FLOOR, never a rewrite: every day before it resolves exactly what it always
# resolved, so nothing already closed and reported moves. It must never be moved
# LATER — that would hand days back to the old rule which have already been read
# under this one.
DUE_DAY_FROM = date(2026, 9, 17)

# (2026-11-28: a «file day» rule, `OWN_DAY_FROM`, ended this at 27.11 for a few
# hours, v4.692.0. It was taken back the same day: the cause was the parser
# reading the order's START date (col J) as its finish — `pp_parser.ZG_DATE`.)


def _as_day(v):
    """A date from a date, a datetime or an ISO string; None from anything else.

    Both spellings really occur: the parser hands over `date` objects, while a
    slice rebuilt from `PPUpload.rows` carries the ISO text `_extract_zaga` and
    `_extract_faza` wrote — and the заголовок leaves БазисСрокКонца blank on some
    rows.
    """
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    if isinstance(v, str) and v.strip():
        try:
            return date.fromisoformat(v.strip()[:10])
        except ValueError:
            return None
    return None


def by_due_day(day) -> bool:
    """Is this day keyed by the order's БазисСрокКонца? THE test — never
    re-spell the comparison at a call site."""
    d = _as_day(day)
    return d is not None and d >= DUE_DAY_FROM


# From this shift-day on (the operator, 2026-11-04: «Plan and Fakt columns
# should not get numbers from SAP files … create another Plan and Fakt columns
# which do that»; asked, they chose «typed only» for every figure) ПЛАН/ФАКТ are
# what a PERSON typed and nothing else: the SAP snapshot stays stored in
# `pp_daily.plan_qty` / `actual_qty`, is shown in its own «SAP» columns, and
# moves no figure — not the Positions table's Вып %, minutes, ЛЮДИ, not the
# загрузка, Plan bajarish, the leaders' checks or any page reading
# `line_minutes`. An upload no longer clears what was typed either
# (`production._ingest_for_manager`). Days before it read exactly as they did.
# A FLOOR with no override, never to be moved LATER — that would hand days
# back to the snapshot which have already been read without it.
TYPED_ONLY_FROM = date(2026, 11, 5)


def sap_counts(day) -> bool:
    """Does the SAP snapshot answer ПЛАН/ФАКТ on this day? THE test — True only
    before `TYPED_ONLY_FROM`. A day it cannot read counts as before the floor,
    which is what every caller computed before the floor existed."""
    d = _as_day(day)
    return d is None or d < TYPED_ONLY_FROM


# Steps done a set number of days BEFORE (negative) their order's finish day —
# the operator's call per product and work centre, 2026-12-04: «A2751 does the
# plan for 1225 yesterday and A1461 does it today». Talipova's F00001225 is
# baked at A2751 the day before it is finished at A1461: order 1856090 (1,800,
# due 5.12) is A2751's plan on 4.12 and A1461's on 5.12. SAP's own step dates
# cannot say this (they move — 1854450's A1461 step was re-dated to 3.12), so
# it is a fixed offset from the finish day. A pair added here counts so from
# the next upload; a stored day changes only when it is ingested again.
STEP_DAY_SHIFT: dict = {("F00001225", "A2751"): -1}

# A work centre that makes a product in TWO STEPS over two days (the
# operator, 2026-12-07, Artikova Masuda's A1231): «for PF today's plan and for
# GP yesterday's PF's plan». At such a team every step of a product but its
# LAST one (the П/ф, e.g. 0040) counts the day BEFORE its order finishes; the
# last (the Г/П, e.g. 0060) on the finish day. ПФ-ГП Мини тарталетка S00001436:
# order 859357 (1,260; 0040 dated 7.12, 0060 dated 8.12) is the 0040 line's plan
# on 7.12 and the 0060 line's on 8.12; on 7.12 the 0060 line reads the order
# finishing that day — yesterday's 0040. A product's steps at the team are
# read off the operations in hand (`_split_steps` — the window's slices), so a
# product the team makes in ONE step keeps the finish day. Such a (SKU, work
# centre) is a PHASE-SPLIT pair: its early steps never enter the pair's shared
# snapshot (which stays the last step — what every line of the pair read
# before) and are kept beside it per step (`pp_daily.sap_by_op`), read by the
# catalog line whose «Faza» names that one step (`line_sap`). Counts from
# `STEP_OP_FROM`; a stored day changes only when it is ingested again.
SPLIT_WCS: frozenset = frozenset({"A1231"})
STEP_OP_FROM = date(2026, 12, 7)

# Teams whose every фаза step counts on the date SAP gives THAT step (its own
# «Дата»), not on its order's finish day — the operator, 2026-12-08, Suvonov
# Elshod's unit: «put plan where actually it should be, if it's 8 then 8th
# plan». F00001139 on 8.12: order 1858862 (432) did its A1435/A1436 steps on
# 7.12 and only its last step (0140, A1431) on 8.12, order 1860816 (432) every
# step on 8.12 — read by the finish day, A1435 and A1436 showed 864 for the
# 8th; by the step's own date they read 432 and A1431 864. ONE rule beside
# `step_day`, read in `ops_for_day`; a stored day changes only when it is
# ingested again. The teams are Suvonov's alone (no other unit's catalog
# names them, checked 2026-12-08).
# …and the same morning, A1431 still read 864: both orders' LAST step (0140)
# is dated 8.12 there, 1858862's being the end of yesterday's order (already
# delivered). The operator: «it should be 432». So at these teams a step counts
# on the day its ORDER STARTED HERE — the earliest «Дата» among that order's
# steps at THESE teams in hand (the window's slices) — and its own date only
# when nothing earlier is in hand. Only these teams: a step another unit makes
# first does not move the order (Торт Барби F00001909, order 1860797: 0020 at
# A2682 on 7.12, every step at Suvonov's teams on 8.12 — 162 on the 8th; read
# over every team it fell to 0, «it should be 162»). 1858862 started 7.12, so every step of it is the 7th's;
# 1860816 started 8.12 — A1431, A1435, A1436 each read 432 on the 8th.
OWN_DATE_WCS: frozenset = frozenset({"A1431", "A1432", "A1433", "A1434", "A1435", "A1436"})
OWN_DATE_FROM = date(2026, 12, 8)

# …and a TEAM of its own under the same rule, from a date of its own (2026-12-12,
# the operator, Aripova Manzura's A0081 — «пригот. начинок»): «do all changes
# for A0081 for SAP plan, and do the same for SAP actual too». An order there
# often has two steps on two days — Конфитюр Малиновый F00000561, order 1864831
# (30): 0020 on 12.12, 0040 on 13.12, finishing 13.12 — and the team cooks it on
# the FIRST. So every step of an order at A0081 counts on the day its first step
# at A0081 is dated: the plan ONCE (the steps carry one quantity) and the
# order's «Поставлено» with it, on the same day — never the finish day, never
# twice. Its start is read at A0081 alone (Suvonov's teams share one start).
# Team → first day.
OWN_DATE_TEAMS: dict[str, date] = {
    "A0081": date(2026, 12, 12),
}


def own_group(day, wc) -> str | None:
    """The team set whose earliest step dates an order at `wc` on `day` —
    «S» for Suvonov's `OWN_DATE_WCS`, the team itself for `OWN_DATE_TEAMS`,
    None where the rule does not apply."""
    d = _as_day(day)
    if d is None:
        return None
    w = _key(wc)
    if d >= OWN_DATE_FROM and w in OWN_DATE_WCS:
        return "S"
    since = OWN_DATE_TEAMS.get(w)
    return w if since is not None and d >= since else None


# …and ONE product there whose order, started on a SUNDAY, counts on the Monday
# (2026-12-14, the operator): Конфитюр Малиновый F00000561, order 1865782 (30) —
# its first A0081 step dated Sunday 13.12, its 0040 Monday 14.12 — read «—» on
# the 14th: «it should be 30». The rule for the whole team (v4.865.0) moved
# F00002329's Sunday order onto Monday too and was reverted, so it is THIS
# product's alone. (SKU, team) → first day.
SUNDAY_TO_MONDAY: dict[tuple[str, str], date] = {
    ("F00000561", "A0081"): date(2026, 12, 13),
}


def own_start(sku, wc, d):
    """The day an order whose first step at `wc` is dated `d` counts on."""
    since = SUNDAY_TO_MONDAY.get((_key(sku), _key(wc)))
    if d is not None and since is not None and d >= since and d.weekday() == 6:
        return d + timedelta(days=1)
    return d


def own_date(day, wc) -> bool:
    """Does a step at `wc` count on its order's start date on `day`? THE test."""
    return own_group(day, wc) is not None


def norm_op(op) -> str | None:
    """A ONE-step «Опер.» code in its file spelling («40» → «0040»), or None for a
    blank or a several-step one («0040 / 0060»)."""
    s = str(op or "").strip()
    return s.zfill(4) if s.isdigit() else None


def _key(v) -> str:
    return str(v or "").strip().upper()


# A product with ONE step at a `SPLIT_WCS` team splits too (2026-12-09, the
# operator — «for PF today's plan», «for 0060 … yesterday's 0040's plan»).
# Тарт Ореховый F00002564 makes only its PF, 0040 «Оформление», at A1231 (its
# GP at A1464 / A1462) and carries two lines there, 0040 and 0060 «GP», so the
# split above never saw it and both read the order finishing that day. Now the
# lone step is read TWICE: on its own SAP date as that step's own figure
# (`by_op`, the line pinned to it — 9.12: order 1861553's 10, finishing 10.12),
# and on its order's finish day as the pair's figure (every other line — 9.12:
# order 1860349's 30, its 0040 on 8.12). From `LONE_STEP_FROM`.
LONE_STEP_FROM = date(2026, 12, 9)


def splits_on(day) -> bool:
    """Does `day` split the `SPLIT_WCS` products by step? From `STEP_OP_FROM`."""
    d = _as_day(day)
    return d is not None and d >= STEP_OP_FROM


def _steps_at(ops, order_sku: dict | None, wcs) -> dict:
    """{(SKU, work centre): (step, …) sorted} — every product's steps seen at
    the `wcs` teams among `ops`. A step SAP plans 0 of is no step the team
    makes (2026-12-09): order 1855786 carried a 0030 «Оформление» of 0 at A1231
    beside F00002564's real 0040, and that one row made Тарт Ореховый a PF / GP
    pair in every window holding 4.12 — its lone PF then read the order
    finishing that day (30) instead of the PF made that day (10)."""
    seen: dict = {}
    for op in ops or ():
        wc = _key(op.get("wc"))
        o = norm_op(op.get("op"))
        if wc not in wcs or not o or not _f(op.get("plan")):
            continue
        sku = _key(op.get("sku") or (order_sku or {}).get(op.get("order")))
        if sku:
            seen.setdefault((sku, wc), set()).add(o)
    return {k: tuple(sorted(v)) for k, v in seen.items()}


def _split_steps(ops, order_sku: dict | None) -> dict:
    """{(SKU, work centre): (step, …) sorted} for every product seen making two
    or more steps at a `SPLIT_WCS` team among `ops`."""
    return {k: v for k, v in _steps_at(ops, order_sku, SPLIT_WCS).items() if len(v) >= 2}


# Teams whose every step counts on the date SAP gives THAT step (col H), not on
# its order's finish day (the operator, 2026-12-08): A2731 («приготов. пф
# мел.изд. корж») bakes the base, step 0020, ahead of the finish — one day, or
# two: F00002080 Муравейник on 8.12 read 49,500 = orders 1858244 (22,500, 0020
# on 6.12) + 1859393 (27,000, 0020 on 7.12), both finishing 8.12, while the
# base baked on 8.12 is 1860347's 16,200 (finishing 9.12) — «take plan only for
# today». S00001437's 0020 line read 480 the same way while its supervisor said
# «there is no plan for today». (A fixed «one day before» rule, v4.803.0, was
# replaced the same day: it missed the two-day gap, and skipped a product with
# a second step there — F00002080's 0010 «Тесто пишириш», qty 0.) Counts from
# `STEP_DATE_FROM`; a stored day changes when ingested again.
STEP_DATE_WCS: frozenset = frozenset({"A2731"})
STEP_DATE_FROM = date(2026, 12, 8)


# …and ONE product at one team the same way (2026-12-09, the operator).
# ПФ Чизкейк Экзотик S00000182: its filling, step 0020 at A2751, is made the
# day BEFORE its order finishes — order 1861228 (240 ШТ) has 0020 at A2751 on
# 9.12 and 0040 / 0060 at A1443 / A1441 on 10.12, its finish — so its A2751
# line read nothing on 9.12. «Can you appear for them this plan for that SAP
# code and phase for this team». (SKU, team) → the step's own SAP date, from
# the date beside it; the product's steps at other teams keep the finish day.
STEP_DATE_PAIRS: dict[tuple[str, str], date] = {
    ("S00000182", "A2751"): date(2026, 12, 9),
    # Круглый Вишнёво-яблочный пирог F00002592 at A28910 (2026-12-12, the
    # operator, Abdukarimov Sanjar's unit): order 1865129's 0060 there is
    # dated 12.12 (480), its finish later; the line read 1864032's 320 — the
    # order finishing 12.12, whose A28910 step was the day before. «should be
    # 480 not 320».
    ("F00002592", "A28910"): date(2026, 12, 12),
    # Two chocolates at A2701 (2026-12-26, the operator, Sultonova Umida's
    # unit): order 1880551 (200) has its 0020 there on 25.12 and is packed at
    # A1871 on 26.12, its finish — so F00001612 read 200 on 26.12, a day it had
    # no plan. «Should show only that day's plan, if that was 25 then show it
    # in 25». Only these two; the team's other products keep the finish day.
    ("F00001612", "A2701"): date(2026, 12, 25),
    ("F00001614", "A2701"): date(2026, 12, 25),
    # (F00000561 at A0081 stood here for an hour on 2026-12-12 — the whole team
    # moved to `OWN_DATE_TEAMS` the same afternoon, which counts the order once.)
}


# …and a WHOLE team from a date of its own (2026-12-11, the operator). Talipova
# Mamura's A2751 and A1461 make the same products: «A2751 will do today's plan
# and the team A1461 will do tomorrow this plan». A1461 already read right (the
# finish day); A2751 read the orders FINISHING today — the ones it made
# yesterday — e.g. Вишневый кекс F00000297 «SAP reja» 50 beside a plan of 120.
# Every step at A2751 now counts on the date SAP gives it, like A2731 above; the
# product's steps at other teams keep their own rule. Team → first day.
# …and Abdukarimov Sanjar's A28910 (2026-12-15, the operator), where a pie's
# step is made ahead of its order's finish. Пирог творог вишня F00002591 on
# 15.12 read «SAP reja» 1 120: order 1868243's 0040 there (400, dated 15.12)
# plus 720 of an order FINISHING 15.12 whose A28910 step was dated the day
# before — the day's фаза file shows 400 alone. «Change it now for Abdukarimov
# Sanjar». F00002592 at A28910 had needed the same as a pair on 12.12
# (`STEP_DATE_PAIRS`); the second product moved the whole team.
STEP_DATE_TEAMS: dict[str, date] = {
    "A2751": date(2026, 12, 11),
    "A28910": date(2026, 12, 15),
}


# A PAIR WHOSE LINES READ EACH ITS OWN STEP (2026-12-18, the operator, Talipova
# Mamura's unit). Мадлен классический в упаковке F00002329 is made at A2751 in
# two steps of two orders a day: 18.12 holds order 1872172's 0040 (30, finishing
# 19.12) and order 1870796's 0060 (40, finishing 18.12) — both dated 18.12, so
# by `STEP_DATE_TEAMS` both count that day and the pair read their SUM, 70, on
# the 0040 line and the 0060 line alike (14.12: 50 + 30 = 80). «Just put this
# plan looking to phases, not total». At a pair named here `faza_quantities`
# also folds the day's operations per step into `by_op`, every step listed a
# key (a step with no operation that day reads 0, never the total), so a line
# whose «Faza» is one step reads that step (`line_sap`); a line naming no step,
# or both, still reads the pair's total. (SKU, team) → (first day, its steps).
# Another product is one more entry.
OWN_STEP_PAIRS: dict[tuple[str, str], tuple[date, tuple[str, ...]]] = {
    ("F00002329", "A2751"): (date(2026, 12, 14), ("0040", "0060")),
    # Торт Апельсинка at A2701 (2026-12-26, the operator, Sultonova Umida's
    # unit): order 1881065's 0020 «Заливка глазурь» is 29.16 KG (29 160 Г), its
    # 0040 «Оформ декор» 324 ШТ — the pair read their sum, 353.16, two units
    # added. «Make for this in kg not pieces, for this SAP code and phase».
    ("F00002961", "A2701"): (date(2026, 12, 26), ("0020", "0040")),
}


def own_steps(day, sku, wc) -> tuple:
    """The steps a line of (`sku`, `wc`) reads one by one on `day`
    (`OWN_STEP_PAIRS`) — () for every other pair."""
    d = _as_day(day)
    e = OWN_STEP_PAIRS.get((_key(sku), _key(wc)))
    if d is None or e is None or d < e[0]:
        return ()
    return e[1]


def step_date(day, wc, sku=None) -> bool:
    """Does a step at `wc` (of product `sku`) count on its own SAP date on
    `day`? THE test — `STEP_DATE_WCS` / `STEP_DATE_TEAMS` for a whole team,
    `STEP_DATE_PAIRS` for one product at one."""
    d = _as_day(day)
    if d is None:
        return False
    if d >= STEP_DATE_FROM and _key(wc) in STEP_DATE_WCS:
        return True
    team = STEP_DATE_TEAMS.get(_key(wc))
    if team is not None and d >= team:
        return True
    since = STEP_DATE_PAIRS.get((_key(sku), _key(wc)))
    return since is not None and d >= since


# AN ORDER COUNTS ON ITS LAST STEP'S DATE WHEN SAP PUSHES ITS FINISH LATER
# (2026-12-20, Aripova Manzura's unit). ПФ Пирожное Наполеон ПП S00000155 is
# made at A1444 in two steps of one order — 0020 «теста» the day before, 0040
# «# ПФ Пирожное Наполеон ПП» on the finish day. Order 1871653 did 0020 (96) on
# 18.12 and 0040 (112) on 19.12, due 19.12; in the 19.12 file SAP raised it to
# 112 and moved its finish to 20.12. So 20.12 read «SAP reja» 320 — 1872847's
# 112 (due 20.12, its 0040 that day) plus 1871653's two unequal steps summed,
# 96 + 112 — where SAP's plan for the day is 112. At a pair named here, an
# order whose FINAL step at the team is in hand and dated BEFORE its finish
# day counts on that step's date; an order whose final step is not yet in hand
# keeps its finish day, and a final step dated later never moves it. (SKU,
# team) → (first day, the final step). Another product is one more entry.
LAST_STEP_PAIRS: dict[tuple[str, str], tuple[date, str]] = {
    ("S00000155", "A1444"): (date(2026, 12, 20), "0040"),
}


def last_step_days(ops, day, order_sku: dict | None = None) -> dict:
    """{(order, SKU, team): the date of the order's final step} over `ops`, for
    the `LAST_STEP_PAIRS` in force on `day` — the latest date where a step is
    in hand more than once."""
    d = _as_day(day)
    if d is None:
        return {}
    live = {k: fin for k, (since, fin) in LAST_STEP_PAIRS.items() if d >= since}
    if not live:
        return {}
    out: dict = {}
    for op in ops or ():
        k = (_key(op.get("sku") or (order_sku or {}).get(op.get("order"))), _key(op.get("wc")))
        if k not in live or norm_op(op.get("op")) != live[k]:
            continue
        od = _as_day(op.get("date"))
        key = (op.get("order"),) + k
        if od is not None and (key not in out or od > out[key]):
            out[key] = od
    return out


def step_day(due, sku, wc):
    """The day one фаза step of an order due `due` counts on — THE rule."""
    shift = STEP_DAY_SHIFT.get((_key(sku), _key(wc)))
    return due + timedelta(days=shift) if shift and due is not None else due


# A STEP THAT IS A SHARE OF ITS ORDER (2026-12-09, the operator). Маленький
# эклер весовой F00000437 is made at A2733 in two steps of ONE order — 9.12:
# order 1861532, 600 КГ, its 0020 and 0040 both at A2733 — and both catalog
# lines read the order's 600. The operator: «for 0020 phase the plan should be
# divided by 3 … 200, and for phase 0040 … 600». A line whose «Faza» is the
# step named here reads its pair's SAP figures divided by the number (`line_sap`);
# every other line of the pair reads them whole. Read at the page, from
# `STEP_SHARE_FROM` on — nothing stored changes. Another step is one more entry.
STEP_SHARE: dict[tuple[str, str, str], float] = {
    ("F00000437", "A2733", "0020"): 3,
    # 2026-12-16, Artikova Masuda: Шоколадный эклер весовой S00001197 — its
    # 0020 line read «SAP reja» 400 (+200) beside a ПЛАН of 200; the operator:
    # «divide to 2 the plan … for this product». From its own first day.
    ("S00001197", "A2733", "0020"): 2,
}
STEP_SHARE_FROM = date(2026, 12, 9)
# An entry counting from a later day than `STEP_SHARE_FROM` — earlier days read whole.
STEP_SHARE_SINCE: dict[tuple[str, str, str], date] = {
    ("S00001197", "A2733", "0020"): date(2026, 12, 16),
}

# …and a share ROUNDED UP to a whole number (2026-12-16, the operator, on
# Artikova Masuda's unit): мини эклэры цветные п/ф S00001103 · S00001104 ·
# S00001105, their 0020 lines at A2733, read «SAP reja» 100 (+66) beside a ПЛАН
# of 34 — «divide the sap plan to 3, and round up … if it's 100 round up to 34
# … only these three products». A line pinned to the step named here reads its
# pair's SAP plan and SAP fakt divided by the number and rounded UP (`as_batches`),
# from `STEP_SHARE_UP_FROM`, at the page — nothing stored changes; the 0040
# lines of the same products read them whole.
STEP_SHARE_UP: dict[tuple[str, str, str], float] = {
    ("S00001103", "A2733", "0020"): 3,
    ("S00001104", "A2733", "0020"): 3,
    ("S00001105", "A2733", "0020"): 3,
}
STEP_SHARE_UP_FROM = date(2026, 12, 16)


def step_share_up(day, sku, wc, op) -> float | None:
    """What a line of (`sku`, `wc`) pinned to step `op` divides its pair's SAP
    figures by, ROUNDED UP, on `day` — None for every line `STEP_SHARE_UP`
    does not name."""
    d = _as_day(day)
    o = norm_op(op)
    if d is None or d < STEP_SHARE_UP_FROM or not o:
        return None
    return STEP_SHARE_UP.get((_key(sku), _key(wc), o))


# A product SAP counts in KILOGRAMS whose line is counted in PIECES (2026-12-09,
# the operator): Экзотик Чизкейк п/ф S00000368 at A2731 — order 1861873, its
# 0040 «Тесто» 2000 Г (= 2 kg, `pp_parser.GRAM_TO_KG`), the order itself in КГ —
# read «SAP reja» 2 beside a typed ПЛАН of 240 pieces. «For every kilo it should
# give 120 pieces». (SKU, team) → pieces per kg: every line of the pair reads
# its SAP plan and SAP fakt multiplied, from `STEP_PIECES_FROM`, at the page.
STEP_PIECES: dict[tuple[str, str], float] = {
    ("S00000368", "A2731"): 120,
}
STEP_PIECES_FROM = date(2026, 12, 9)


# A product counted in QOZON (cauldrons) (2026-12-12, the operator). The
# marmalades S00001974…S00001978 at A0081 come about 200 pieces to one qozon;
# their lines read «SAP reja» 192 (+191) beside a ПЛАН of 1. «When SAP plan
# comes convert this into qozon … it should be always whole … 192 should write
# 1». (SKU, team) → pieces per qozon: every line of the pair reads its SAP plan
# and SAP fakt as WHOLE qozon, ROUNDED UP (192 → 1, 201 → 2 — a part-filled
# qozon is still a qozon), from `STEP_BATCH_FROM`, at the page — nothing
# stored changes. Another product is one more entry.
STEP_BATCH: dict[tuple[str, str], float] = {
    ("S00001974", "A0081"): 200,    # Яблочный мармелад
    ("S00001975", "A0081"): 200,    # Клубничный мармелад
    ("S00001976", "A0081"): 200,    # Вишневый мармелад
    ("S00001977", "A0081"): 200,    # Апельсиновый мармелад
    ("S00001978", "A0081"): 200,    # Лимонный мармелад
    # 2026-12-14, the operator: 50 pieces to one qozon
    ("F00002310", "A0081"): 50,     # Marmelad Mishka
    ("F00002311", "A0081"): 50,     # Baby Shark
    ("S00001741", "A0081"): 200,    # ПФ Мармелад на оформление (2026-12-14)
}
STEP_BATCH_FROM = date(2026, 12, 12)


def step_batch(day, sku, wc) -> float | None:
    """Pieces per qozon a line of (`sku`, `wc`) reads its SAP figures in on
    `day` — None for every pair `STEP_BATCH` does not name."""
    d = _as_day(day)
    if d is None or d < STEP_BATCH_FROM:
        return None
    return STEP_BATCH.get((_key(sku), _key(wc)))


def as_batches(qty, per) -> int:
    """`qty` pieces as whole batches of `per`, rounded up (float noise off)."""
    return int(math.ceil(round(_f(qty) / per, 6)))


# A product whose SAP figures read MULTIPLIED (2026-12-14, the operator):
# Ягода начинка круассан F00001220 at A0081 read «SAP reja» 45 beside a ПЛАН
# of 135 — «can you always multiply this plan to 3». (SKU, team) → factor:
# every line of the pair reads its SAP plan and SAP fakt times it, from
# `STEP_MULT_FROM`, at the page — nothing stored changes.
STEP_MULT: dict[tuple[str, str], float] = {
    ("F00001220", "A0081"): 3,      # Ягода начинка круассан (шт)
    ("F00001216", "A0081"): 3,      # Миндал круассан (шт) — 39 → 117
    ("F00001218", "A0081"): 3,      # Фисташка круассан — 33 → 99
    ("F00001219", "A0081"): 3,      # Шок круассан фасовка (кз) (шт) — 153 → 459
    # 2026-12-19, Artikova Masuda's team A1232: SAP plans these two in PIECES,
    # the IMS counts them in KG — «1 piece is 140 grams» (21 шт → 2.94 kg).
    ("F00000982", "A1232"): 0.14,
    ("F00000983", "A1232"): 0.14,
}
STEP_MULT_FROM = date(2026, 12, 14)
# An entry counting from a later day than `STEP_MULT_FROM` — earlier days read as they were.
STEP_MULT_SINCE: dict[tuple[str, str], date] = {
    ("F00000982", "A1232"): date(2026, 12, 19),
    ("F00000983", "A1232"): date(2026, 12, 19),
}
# A multiplied pair whose result is ROUNDED UP to a whole number (2026-12-19,
# the operator, on A1232: 2.94 kg «make just 3»; 3.08 → 4). Only while its
# `step_mult` is in force — earlier days read as they were.
STEP_MULT_UP: frozenset[tuple[str, str]] = frozenset({
    ("F00000982", "A1232"),
    ("F00000983", "A1232"),
})


def step_mult(day, sku, wc) -> float:
    """What a line of (`sku`, `wc`) multiplies its SAP figures by on `day`."""
    d = _as_day(day)
    if d is None or d < STEP_MULT_FROM:
        return 1
    k = (_key(sku), _key(wc))
    since = STEP_MULT_SINCE.get(k)
    if since is not None and d < since:
        return 1
    return STEP_MULT.get(k) or 1


# A pair whose SAP PLAN alone is RAISED (2026-12-26, the operator, on Sultonova
# Umida's team A2701: S00001822 «increase the plan for 25% … always»). (SKU,
# team) → factor on the plan: every line of the pair reads its «SAP reja» times
# it (`line_sap`, exact, not rounded), from `STEP_PLAN_MULT_FROM`, at the page —
# nothing stored changes. NOT `STEP_MULT`: that converts a unit, so it moves
# SAP fakt too; here what SAP delivered stays as delivered.
STEP_PLAN_MULT: dict[tuple[str, str], float] = {
    ("S00001822", "A2701"): 1.25,
    ("S00002203", "A2701"): 1.25,   # the same day, the same unit
    ("S00001396", "A2701"): 1.25,   # …and these three
    ("S00001740", "A2701"): 1.25,
    ("S00001660", "A2701"): 1.25,
    ("S00001415", "A2701"): 1.25,   # …and four more
    ("S00001935", "A2701"): 1.25,
    ("S00001401", "A2701"): 1.25,
    ("S00001403", "A2701"): 1.25,
    ("S00002270", "A2701"): 1.25,
}
STEP_PLAN_MULT_FROM = date(2026, 12, 26)


def step_plan_mult(day, sku, wc) -> float:
    """What a line of (`sku`, `wc`) multiplies its SAP PLAN alone by on `day`."""
    d = _as_day(day)
    if d is None or d < STEP_PLAN_MULT_FROM:
        return 1
    return STEP_PLAN_MULT.get((_key(sku), _key(wc))) or 1


# A PAIR'S SAP FIGURES DIVIDED, whatever its step (2026-12-16, the operator, on
# Maksumov Sanjar's team B2881): «Sanjar Trudoyom kost kg.xlsx» gives each of
# the team's products a number in its column I — «divide the sap plan to the
# number which is located in the file in the I column». (SKU, team) → divisor:
# every line of the pair reads its SAP plan and SAP fakt divided by it
# (`line_sap`, exact, not rounded), from `STEP_DIV_FROM`, at the page — nothing
# stored changes. Matched to the codes through the team's catalog order and
# morning labor (`startup.MAKSUMOV_B2881_LABOR`); a column I of 1 or empty, and
# the code-less BANACHIK, have no entry. Another product is one more entry.
STEP_DIV: dict[tuple[str, str], float] = {
    ("S00000317", "B2881"): 60,    # NAPALYON
    ("S00000291", "B2881"): 60,    # ZAKRITIY
    ("S00000328", "B2881"): 60,    # YABLICHNIY
    ("S00000379", "B2881"): 28,    # NYU YORK
    ("S00000315", "B2881"): 33,    # MURAVENIK
    ("S00000355", "B2881"): 23,    # CHAK CHAK
    ("S00000329", "B2881"): 60,    # MAZAYKA
    ("S00000347", "B2881"): 19,    # TARTALETKA
    ("S00000306", "B2881"): 20,    # LUNA
    ("S00000275", "B2881"): 17,    # SHREK
    ("S00000364", "B2881"): 30,    # VOLTER SHOK
    ("S00000286", "B2881"): 30,    # VOLTER OQ
    ("F00000156", "B2881"): 12.1,  # KUKES
    ("S00000301", "B2881"): 22.5,  # KURABE
    ("S00000323", "B2881"): 21,    # TURK PAHLAVA
    ("S00000289", "B2881"): 16,    # CHUCHVARA — 1.5 in the file, 16 by the operator (16.12)
    ("S00000322", "B2881"): 11,    # SMETANI
    ("S00001820", "B2881"): 8,     # Яблочный перок кусковой
    ("S00001818", "B2881"): 8,     # Шок для тварожный кусок
    ("S00000287", "B2881"): 4.8,   # Орех Тарт
    ("S00001751", "B2881"): 29.3,  # Шок Напалеон
    ("S00001194", "B2881"): 15,    # VANILIN
    ("S00000050", "B2881"): 12.2,  # AVGANKA
    ("F00000514", "B2881"): 15,    # RAGALIK
    ("S00000292", "B2881"): 50,    # PITSA
    ("F00000133", "B2881"): 9.8,   # BISKONTE
    ("S00000270", "B2881"): 18.9,  # VISHENKA
    ("S00000370", "B2881"): 13.8,  # YUPKA
    ("S00000332", "B2881"): 20,    # RAKUSHKA
    ("S00000272", "B2881"): 10.4,  # BAKINSKIY PAHLAVA
    ("F00000129", "B2881"): 26.4,  # BAUNTI
    ("S00000293", "B2881"): 33.6,  # ZVEZDA
    ("S00000297", "B2881"): 24.6,  # KETA
    ("S00000320", "B2881"): 24.6,  # ORESHKI
    ("S00000336", "B2881"): 24.6,  # OREH RAGALIK
    ("S00000313", "B2881"): 21.6,  # MISHKA
    ("F00000180", "B2881"): 23.2,  # OVSYANKA
    ("S00000345", "B2881"): 10,    # SOCHNIK
    ("S00000354", "B2881"): 23.6,  # TRUBOCHKA
    ("F00001231", "B2881"): 10.3,  # Palochka
    ("S00001847", "B2881"): 3.7,   # florentin
    ("S00000267", "B2881"): 60,    # NYU SOMSA
    ("S00001764", "B2881"): 13.5,  # Kish
}
STEP_DIV_FROM = date(2026, 12, 16)


def step_div(day, sku, wc) -> float:
    """What a line of (`sku`, `wc`) divides its SAP figures by on `day`."""
    d = _as_day(day)
    if d is None or d < STEP_DIV_FROM:
        return 1
    return STEP_DIV.get((_key(sku), _key(wc))) or 1


# …and a pair whose SAP figures arrive in GRAMS without SAP saying so (2026-12-16,
# the operator, on the same team B2881): BISKONTE F00000133, BAKINSKIY PAHLAVA
# S00000272 and NYU SOMSA S00000267 — «convert this to kg, right now they are in
# the grams». Their SAP plan and SAP fakt read ÷ 1000 (on top of `STEP_DIV`),
# from `STEP_GRAMS_FROM`, at the page — nothing stored changes. A step SAP marks
# «Г» is already kg from the upload (`pp_parser.GRAM_TO_KG`); these were not.
STEP_GRAMS: frozenset[tuple[str, str]] = frozenset({
    ("F00000133", "B2881"),     # BISKONTE
    ("S00000272", "B2881"),     # BAKINSKIY PAHLAVA
    ("S00000267", "B2881"),     # NYU SOMSA
    ("S00000272", "B2882"),     # BAKINSKIY PAHLAVA on B2882 too («for another team B2882»)
})
STEP_GRAMS_FROM = date(2026, 12, 16)


def step_grams(day, sku, wc) -> float:
    """1000 for a pair `STEP_GRAMS` names on `day` (grams → kg), else 1."""
    d = _as_day(day)
    if d is None or d < STEP_GRAMS_FROM:
        return 1
    return 1000 if (_key(sku), _key(wc)) in STEP_GRAMS else 1


# A STEP COUNTED IN KG WHOSE «SAP fakt» ARRIVES IN PIECES (2026-12-26, the
# operator). «Поставлено» is the ORDER's, in the order's unit: Торт Апельсинка
# F00002961 is ordered in ШТ, so its 0020 line at A2701 — plan 29.16 kg — read
# «SAP fakt» 39, cakes. The step takes 90 g a cake (4 860 Г / 54 ШТ, 29 160 /
# 324), so 39 reads 3.51. (SKU, team, step) → (first day, kg a piece); SAP fakt
# alone, at the page — the plan is already kg (`pp_parser.GRAM_TO_KG`).
STEP_FAKT_KG: dict[tuple[str, str, str], tuple[date, float]] = {
    ("F00002961", "A2701", "0020"): (date(2026, 12, 26), 0.09),
}


def step_fakt_kg(day, sku, wc, op) -> float:
    """What a line of (`sku`, `wc`) pinned to step `op` multiplies its SAP FAKT
    alone by on `day` — 1 for every line `STEP_FAKT_KG` does not name."""
    d, e = _as_day(day), STEP_FAKT_KG.get((_key(sku), _key(wc), norm_op(op) or ""))
    return e[1] if d is not None and e is not None and d >= e[0] else 1


def step_pieces(day, sku, wc) -> float:
    """Pieces per kg a line of (`sku`, `wc`) reads its SAP figures in on `day`
    — 1 for every pair `STEP_PIECES` does not name."""
    d = _as_day(day)
    if d is None or d < STEP_PIECES_FROM:
        return 1
    return STEP_PIECES.get((_key(sku), _key(wc))) or 1


def step_share(day, sku, wc, op) -> float:
    """What a line of (`sku`, `wc`) pinned to step `op` divides its pair's SAP
    figures by on `day` — 1 for every line `STEP_SHARE` does not name."""
    d = _as_day(day)
    o = norm_op(op)
    if d is None or d < STEP_SHARE_FROM or not o:
        return 1
    k = (_key(sku), _key(wc), o)
    since = STEP_SHARE_SINCE.get(k)
    if since is not None and d < since:
        return 1
    return STEP_SHARE.get(k) or 1


def line_sap(q: dict, op, sku=None, wc=None, day=None) -> dict:
    """The snapshot ONE catalog line reads from its pair's `quantities` entry:
    the pair's own (`sap_plan` / `sap_actual`), except a line whose «Faza» is a
    single EARLY step of a phase-split pair (a key of `by_op`), which reads that
    step's numbers. A pair stored before the split (no `by_op`) reads as it did.
    A step `STEP_SHARE` names reads its figures divided by its number, a pair
    `STEP_PIECES` names them in pieces, a pair `STEP_BATCH` names them in
    whole qozon, a pair `STEP_PLAN_MULT` names its plan alone raised."""
    by_op = q.get("by_op") if q else None
    o = norm_op(op)
    if by_op and o and o in by_op:
        v = by_op.get(o) or {}
        q = {**q, "sap_plan": _f(v.get("plan_qty")), "sap_actual": _f(v.get("actual_qty"))}
    n = (step_share(day, sku, wc, op) * step_div(day, sku, wc) * step_grams(day, sku, wc)
         / (step_pieces(day, sku, wc) * step_mult(day, sku, wc)))
    if n != 1 and q:
        q = {**q, "sap_plan": round(_f(q.get("sap_plan")) / n, 3),
             "sap_actual": round(_f(q.get("sap_actual")) / n, 3)}
    more = step_plan_mult(day, sku, wc)
    if more != 1 and q:
        q = {**q, "sap_plan": round(_f(q.get("sap_plan")) * more, 3)}
    kg = step_fakt_kg(day, sku, wc, op)
    if kg != 1 and q:
        q = {**q, "sap_actual": round(_f(q.get("sap_actual")) * kg, 3)}
    if q and (_key(sku), _key(wc)) in STEP_MULT_UP and step_mult(day, sku, wc) != 1:
        q = {**q, "sap_plan": as_batches(q.get("sap_plan"), 1),
             "sap_actual": as_batches(q.get("sap_actual"), 1)}
    up = step_share_up(day, sku, wc, op)
    if up and q:
        q = {**q, "sap_plan": as_batches(q.get("sap_plan"), up),
             "sap_actual": as_batches(q.get("sap_actual"), up)}
    per = step_batch(day, sku, wc)
    if per and q:
        q = {**q, "sap_plan": as_batches(q.get("sap_plan"), per),
             "sap_actual": as_batches(q.get("sap_actual"), per)}
    return q


def ops_for_day(ops, order_due: dict, day, order_sku: dict | None = None,
                starts: dict | None = None) -> tuple[list, dict]:
    """(the фаза operations this day OWNS, {other day: [ops]}) — THE day filter.

    `ops` are the raw operation dicts (`order`, `wc`, `plan`, `date`), handed in
    from as many stored slices as the caller chose to reach across. Because both
    figures of a position are keyed the same way from the floor on, this is the
    ONE filter: a kept operation's delivery is this day's by construction, and a
    skipped one takes its ПЛАН and its «Поставлено» away together. There is no
    second gate on the quantity.

    Below the floor an operation belongs to the day its OWN col H names, which is
    what the parse-time filter already wrote into each slice — so a caller handing
    in one date's slice gets that slice straight back and computes exactly what it
    always computed.

    An order the заголовок gives NO readable БазисСрокКонца keeps that old rule
    too. A file that does not say when an order was due must not make a real
    position vanish, and a row whose own date is this day is the honest floor.

    What the day does not own is RETURNED, grouped by the day that does, never
    dropped in silence: an upload has to be able to say that part of the file it
    was just handed belongs somewhere else.
    """
    d = _as_day(day)
    kept: list = []
    other: dict = {}
    steps = _split_steps(ops, order_sku) if by_due_day(d) and splits_on(d) else {}
    # a product's ONLY step at a `SPLIT_WCS` team (`LONE_STEP_FROM`)
    lone = ({k: v for k, v in _steps_at(ops, order_sku, SPLIT_WCS).items() if len(v) == 1}
            if by_due_day(d) and d is not None and d >= LONE_STEP_FROM else {})
    # `OWN_DATE_WCS`: each order's start day — its earliest step date in hand
    # (`starts` = earlier start days the caller knows from ops it is not
    # handing in — the upload's later-dated steps read beside the whole file)
    # keyed (order, `own_group`) — an order's start at A0081 is not its start
    # at Suvonov's teams
    # `LAST_STEP_PAIRS`: an order's final step date, where SAP moved its finish later
    last_step = last_step_days(ops, d, order_sku) if by_due_day(d) else {}
    started: dict = dict(starts or {})
    if by_due_day(d) and d is not None:
        for op in ops or ():
            g = own_group(d, op.get("wc"))
            if g is None:
                continue
            od = own_start(op.get("sku") or (order_sku or {}).get(op.get("order")),
                           op.get("wc"), _as_day(op.get("date")))
            k = (op.get("order"), g)
            if od is not None and (k not in started or od < started[k]):
                started[k] = od
    for op in ops or ():
        early = False
        st = None
        if steps:
            k = (_key(op.get("sku") or (order_sku or {}).get(op.get("order"))), _key(op.get("wc")))
            st = steps.get(k)
            o = norm_op(op.get("op"))
            if st and o:
                # tagged copies: `split` = the product's steps at the team, read
                # by faza_quantities; the stored slice is never touched
                early = o != st[-1]
                op = {**op, "split": st, "early": early}
        own = _as_day(op.get("date"))
        if not by_due_day(d):
            if own == d:
                kept.append(op)
            continue
        if lone and not st:
            k = (_key(op.get("sku") or (order_sku or {}).get(op.get("order"))), _key(op.get("wc")))
            o = norm_op(op.get("op"))
            if o and lone.get(k) == (o,):
                # read twice — `split` (o, "") makes `o` the early step:
                # its own date as the step's own figure, and the finish day as
                # the pair's (`pair`: `faza_quantities` is handed no op for it)
                due = _as_day((order_due or {}).get(op.get("order")))
                if due is not None:
                    due = step_day(due, op.get("sku") or (order_sku or {}).get(op.get("order")),
                                   op.get("wc"))
                for t, cp in ((own, {**op, "split": (o, ""), "early": True}),
                              (due, {**op, "split": (o, ""), "pair": True})):
                    if t == d:
                        kept.append(cp)
                    elif t is not None:
                        other.setdefault(t, []).append(cp)
                continue
        due = _as_day((order_due or {}).get(op.get("order")))
        if own_date(d, op.get("wc")):
            due = None          # its order's start day answers (`OWN_DATE_WCS`)
            own = started.get((op.get("order"), own_group(d, op.get("wc"))), own)
        elif step_date(d, op.get("wc"),
                       op.get("sku") or (order_sku or {}).get(op.get("order"))):
            due = None          # the step's own date answers (`STEP_DATE_WCS`)
        if due is not None:
            due = step_day(due, op.get("sku") or (order_sku or {}).get(op.get("order")),
                           op.get("wc"))
            fin = last_step.get((op.get("order"),
                                 _key(op.get("sku") or (order_sku or {}).get(op.get("order"))),
                                 _key(op.get("wc"))))
            if fin is not None and fin < due:
                due = fin
            if early:
                due = due - timedelta(days=1)
        target = due if due is not None else own
        if target == d:
            kept.append(op)
        elif target is not None:
            other.setdefault(target, []).append(op)
    return kept, other


def faza_quantities(rows, day=None) -> dict:
    """Fold raw «фаза» operation rows into {(SKU, work centre): {plan_qty,
    actual_qty}} — THE definition of what one day's SAP export says a position
    planned and delivered.

    `rows` is an iterable of (sku, work_centre, order, operation_qty, delivered),
    already scoped to the unit. Both figures are folded PER ORDER first, and that
    is the whole point of this function.

    **ФАКТ.** «Поставлено» is an ORDER-header field, so it is counted ONCE per
    order per work centre. Adding it per фаза row — what this did before —
    multiplied it by the number of operations the order happens to have there.
    Verified on 2026-08-28: order 1743544 delivered 102 and was stored as 204,
    1743551 delivered 714 and was stored as 1428.

    **ПЛАН.** «Кол-во операции» is per operation, and a production order reaches
    one work centre through several of them. Where every operation of one order
    at one work centre carries the SAME quantity, they are the same units passing
    through sequential steps and the quantity counts ONCE — on 2026-08-28 that
    held for 31 of the 58 multi-operation groups, and in ALL 31 that single
    quantity equals the order's own «Кол-во заказа» while their sum never does.
    S00001104 at A2733 is the case that started this: op 0020 «Замес» 120 and op
    0040 «# ПФ Эклер» 120 are one batch of 120 eclairs mixed and then finished,
    stored as 240.

    Where the quantities DIFFER the sum is kept, unchanged, because there is no
    correct single answer and this must not guess. Those 27 groups are one batch
    measured in two units — «ПФ Чизкейк песочка» 21000 (grams of dough) beside
    «# ПФ Чизкейк» 840 (cheesecakes) — and in none of them does either the sum or
    any one operation match the order quantity. A single scalar cannot describe
    them; only attributing each operation to its own catalog line can, and no
    line on the platform names its operation yet. Summing at least leaves the
    existing behaviour rather than silently substituting a different wrong number.
    """
    per_order: dict = {}
    # A phase-split pair (`SPLIT_WCS`, from `day` on, tagged by ops_for_day):
    # an EARLY step is its own figure, never part of the pair's — {(sku, wc): {op: {order: …}}}.
    shifted: dict = {}
    split: set = set()
    for row in rows:
        sku, wc, order, plan, deliv = row[:5]
        op = row[5] if len(row) > 5 else None
        st = row[6] if len(row) > 6 else None      # the product's steps at the team
        if st and day is not None and splits_on(day):
            # every early step is a key, so a day with none reads 0, never the pair's
            for s0 in st[:-1]:
                shifted.setdefault((sku, wc), {}).setdefault(s0, {})
            split.add((sku, wc))
            o = norm_op(op)
            if o and o != st[-1]:
                e = shifted[(sku, wc)].setdefault(o, {}).setdefault(
                    order, {"plan": 0.0, "deliv": 0.0})
                e["plan"] += _f(plan)
                e["deliv"] = _f(deliv)
                continue
        own = own_steps(day, sku, wc)
        if own:
            # the pair's total stays as it was; each step is ALSO its own figure
            # (`OWN_STEP_PAIRS`) — the order's «Поставлено» once per step
            for s0 in own:
                shifted.setdefault((sku, wc), {}).setdefault(s0, {})
            split.add((sku, wc))
            o = norm_op(op)
            if o:
                e = shifted[(sku, wc)].setdefault(o, {}).setdefault(
                    order, {"plan": 0.0, "deliv": 0.0})
                e["plan"] += _f(plan)
                e["deliv"] = _f(deliv)
        e = per_order.setdefault((sku, wc, order), {"plans": [], "deliv": 0.0})
        e["plans"].append(_f(plan))
        # order-level, identical on every row of the order — assigned, not added
        e["deliv"] = _f(deliv)

    out: dict = {}
    for (sku, wc, _order), e in per_order.items():
        plans = e["plans"]
        qty = plans[0] if plans and min(plans) == max(plans) else sum(plans)
        a = out.setdefault((sku, wc), {"plan_qty": 0.0, "actual_qty": 0.0})
        a["plan_qty"] += qty
        a["actual_qty"] += e["deliv"]
    for pair in split:
        a = out.setdefault(pair, {"plan_qty": 0.0, "actual_qty": 0.0})
        a["by_op"] = {o: {"plan_qty": sum(e["plan"] for e in by_order.values()),
                          "actual_qty": sum(e["deliv"] for e in by_order.values())}
                      for o, by_order in sorted(shifted.get(pair, {}).items())}
    return out


def _field(p, k):
    return p.get(k) if isinstance(p, dict) else getattr(p, k, None)


def _line_base(p) -> str:
    """A line's CONTENT — its name and Трудоемкость — the part of
    :func:`line_keys` before the ``#n`` suffix."""
    name = " ".join(str(_field(p, "name") or "").split()).lower()[:120]
    lt = _field(p, "labor_time")
    if lt is None:
        labor = ""
    else:
        labor = ("%.4f" % _f(lt)).rstrip("0").rstrip(".")
    return f"{name}|{labor}"


def line_ident(p) -> tuple[str, str, str]:
    """(quantity key, work centre, content) — the line as :func:`line_keys`
    tells it from every other, without the positional ``#n``. Two lines with
    one answer here are the SAME line to every stored quantity; an archived
    line and a live one must never share it (the live one's rank, and so the
    numbers it reads, would hang on which of the two sorts first)."""
    return (daily_key(_field(p, "sap_code"), _field(p, "name")),
            _field(p, "work_center") or "", _line_base(p))


def line_keys(products) -> dict:
    """{product id: the DURABLE identity of that catalog line inside its
    (daily_key, work centre) group} — what models.PPLineDaily stores.

    A POSITION cannot be this identity, and that was the first attempt's defect.
    `import_catalog` DELETES and re-creates every catalog row from the ABC sheet,
    so a row id does not survive; but a rank does not survive either, in a way
    that is far worse than losing the value. Insert one operation into the middle
    of a group in the sheet, or delete one, or retype a line's SAP code, and every
    rank below it shifts — so a quantity somebody typed for «Замес» silently
    becomes «Выпечка»'s number, on every historical date at once, with nothing on
    screen saying anything moved. A wrong number attributed to the wrong
    operation is worse than no number.

    So the identity is the line's own CONTENT: its name and its labor time, the
    two columns the ABC sheet actually carries. Those travel with the line
    wherever the sheet moves it, so inserting, deleting or reordering rows around
    it changes nothing.

    Ambiguity is answered honestly rather than hidden. Where several lines of one
    group share a name AND a labor time they are indistinguishable by content —
    3 of the platform's 118 duplicate groups — so a positional suffix separates
    them, ordered by (sort_order, id). That is the smallest set position can be
    responsible for, instead of all of them.

    Because the key is content, EDITING a line's name or its Трудоемкость
    re-points which quantities it tracks — the caveat daily_key already carries
    for renaming a code-less line. The value is never moved to a NEIGHBOUR;
    where it goes depends on who did the moving:

      • a catalog EDIT carries it, in the same write. The endpoint knows the one
        row that changed and both its identities, so nothing is guessed —
        production._carry_manual_quantities.
      • a catalog IMPORT does not, and must not. It cannot know which line
        became which, so the only way to follow one would be by position, which
        is exactly what the paragraph above rules out. The line falls back to
        the group's shared figure — a visible revert rather than a silent lie.
    """
    field = _field
    base = _line_base

    rows = sorted(
        ((_f(field(p, "sort_order")), field(p, "id") or 0, p) for p in products),
        key=lambda r: (r[0], r[1]),
    )
    seen: dict = {}
    out: dict = {}
    for _so, _id, p in rows:
        grp = (daily_key(field(p, "sap_code"), field(p, "name")), field(p, "work_center") or "")
        b = base(p)
        n = seen.get((grp, b), 0)
        seen[(grp, b)] = n + 1
        pid = field(p, "id")
        if pid is not None:
            out[pid] = f"{b}#{n}"
    return out


def group_sizes(products) -> dict:
    """{(daily_key, work centre): how many catalog lines share that quantity}.

    A size above 1 is the whole definition of "this number is shared", which is
    what the page tells the reader before they have split it.
    """
    def field(p, k):
        return p.get(k) if isinstance(p, dict) else getattr(p, k, None)

    out: dict = {}
    for p in products:
        k = (daily_key(field(p, "sap_code"), field(p, "name")), field(p, "work_center") or "")
        out[k] = out.get(k, 0) + 1
    return out


def line_minutes(lines_by_key, shared, per_line, sec_per_min: float = 60.0,
                 sap_off=None):
    """Planned / actual MINUTES per (work centre, date), summed per catalog LINE.

    THE second reader of the per-line quantity rule (models.PPLineDaily), after
    compute_dashboard — and the reason it is a function rather than a loop inside
    the загрузка router: the resolution order is the same three steps in both
    places, and two spellings of it is how `/zagruzka-cell` and the Positions
    table start reporting different minutes for one day.

      lines_by_key {(wc, qty_key): [(line_key, labor_seconds), …]}  active lines
      shared       {(wc, qty_key, date): (plan, actual)}            pp_daily
                   or (plan, actual, plan_typed, actual_typed), where the two
                   flags say whether that value is a person's override rather
                   than the SAP snapshot — which is what `sap_off` below has to
                   be able to tell apart. A 2-tuple reads as "not typed", so a
                   caller that has not been taught the pair behaves as before.
      per_line     {(wc, qty_key, date, line_key): (plan|None, actual|None)}
      sap_off      {(wc, qty_key, line_key)} — the lines the SAP upload does not
                   fill (`takes_sap`: auto-fill switched off, or no SAP code).
                   For those the fallback to `shared` applies only where it was
                   TYPED; the snapshot itself reads 0. Exactly the gate
                   `compute_dashboard` applies, because the Positions table and
                   this function must answer one day with one number. Omitted ⇒
                   nothing is gated, i.e. what every caller computed before the
                   flag existed.

    Minutes are Σ over LINES of labor_i × qty_i, never (Σ labor) × one quantity:
    two lines of one SKU are two operations with their own labor times, and since
    they may now carry their own quantities the product cannot be factored out.

    The day set is the UNION of both sources. A hand-typed line value can sit on a
    date the SAP file never covered, and walking the snapshot's dates alone would
    drop precisely those.
    """
    plan_min, actual_min, _pg, _ag = _line_minutes(
        lines_by_key, shared, per_line, sec_per_min, sap_off, None)
    return plan_min, actual_min


def line_minutes_by_group(lines_by_key, shared, per_line, sec_per_min: float = 60.0,
                          sap_off=None, line_group_of=None):
    """`line_minutes` one level down: planned / actual MINUTES per
    (work centre, GROUP, date), the group being the one the catalog line names
    (models.PPProduct.wc_group — services/wc_group.py).

      line_group_of {(wc, qty_key, line_key): group|None} — `wc_group.line_groups`
               over the unit's catalog. A line it does not name is None: the
               whole-work-centre part, which `wc_group.share` hands out evenly.
               Keyed per LINE since 2026-09-18, because two operations of one
               SKU may be made by two cells; it was keyed by (wc, qty_key) while
               the catalog rule forced one letter per SKU. `compute_dashboard`
               has always read `wc_group` off the line itself, so this is also
               what makes the Positions table and the per-cell pages agree.

    Same resolution, same loop, same day set as `line_minutes` — it is the SAME
    private function returning its other half — so Σ over the groups of a work
    centre is that work centre's `line_minutes` figure and the per-cell pages
    can never state different minutes from the Positions table.
    """
    _pm, _am, plan_grp, actual_grp = _line_minutes(
        lines_by_key, shared, per_line, sec_per_min, sap_off, line_group_of or {})
    return plan_grp, actual_grp


def line_facts(lines_by_key, shared, per_line, emit, sec_per_min: float = 60.0,
               sap_off=None):
    """`line_minutes` one level further down: every catalog LINE on every day,
    handed to ``emit(wc, qty_key, line_key, date, plan_qty, actual_qty,
    plan_min, actual_min)`` instead of being summed.

    The third reader of the loop, for the plan-fulfilment page
    (services/plan_fulfillment.py), which ranks PRODUCTS and has to see each
    line's own quantity. It is the same private function with a callback, never
    a copy of it: the resolution order (the line's own value → the group's typed
    value → the SAP snapshot, gated by `sap_off`) is spelled once, so Σ over the
    lines of a work centre is that work centre's `line_minutes` figure and the
    products can never add up to minutes the загрузка does not count.

    Lines whose two quantities both resolve to 0 are emitted too — the caller
    decides what an empty day means."""
    _line_minutes(lines_by_key, shared, per_line, sec_per_min, sap_off, None, emit)


def _line_minutes(lines_by_key, shared, per_line, sec_per_min, sap_off, group_of,
                  emit=None):
    """The one loop behind `line_minutes`, `line_minutes_by_group` and
    `line_facts`. The (wc, date) sums accumulate in exactly the order they
    always did, so the fleet figure stays byte-identical; the (wc, group, date)
    sums ride beside them only when `group_of` is given — keyed per LINE, so the
    letter is read inside the line loop and two operations of one SKU may
    answer differently — and `emit`, when given, is handed each line's own
    resolved quantities and minutes as they are added."""
    plan_min: dict = {}
    actual_min: dict = {}
    plan_grp: dict = {}
    actual_grp: dict = {}
    off = sap_off or ()
    grouped = group_of is not None

    days: dict = {}
    for (wc, key, d) in shared:
        days.setdefault((wc, key), set()).add(d)
    for (wc, key, d, _n) in per_line:
        days.setdefault((wc, key), set()).add(d)

    sap_day: dict = {}
    for (wc, key), lines in lines_by_key.items():
        for d in days.get((wc, key), ()):
            sv = shared.get((wc, key, d)) or (0.0, 0.0)
            sp, sa = sv[0], sv[1]
            typed_p = bool(sv[2]) if len(sv) > 2 else False
            typed_a = bool(sv[3]) if len(sv) > 3 else False
            # From `TYPED_ONLY_FROM` the snapshot answers for no line at all —
            # every line is gated as a switched-off one is, so only what a
            # person typed is counted.
            counts = sap_day.get(d)
            if counts is None:
                counts = sap_day[d] = sap_counts(d)
            for line_key, labor in lines:
                lp, la = per_line.get((wc, key, d, line_key), (None, None))
                gated = (not counts) or (bool(off) and (wc, key, line_key) in off)
                bp = sp if (typed_p or not gated) else 0.0
                ba = sa if (typed_a or not gated) else 0.0
                qp = lp if lp is not None else bp
                qa = la if la is not None else ba
                pv = labor * qp / sec_per_min
                av = labor * qa / sec_per_min
                plan_min[(wc, d)] = plan_min.get((wc, d), 0.0) + pv
                actual_min[(wc, d)] = actual_min.get((wc, d), 0.0) + av
                if grouped:
                    g = group_of.get((wc, key, line_key)) or None
                    plan_grp[(wc, g, d)] = plan_grp.get((wc, g, d), 0.0) + pv
                    actual_grp[(wc, g, d)] = actual_grp.get((wc, g, d), 0.0) + av
                if emit is not None:
                    emit(wc, key, line_key, d, qp, qa, pv, av)
    return plan_min, actual_min, plan_grp, actual_grp


def is_local_key(key) -> bool:
    """True for a key minted by :func:`daily_key` for a code-less line."""
    return str(key or "").startswith(LOCAL_PREFIX)


def _round_half_up(x: float) -> int:
    """Excel ROUND(x, 0): half away from zero. Inputs here are non-negative."""
    return int(math.floor(x + 0.5))


def _f(v) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def _opt_int(v) -> Optional[int]:
    """None / unparseable → None (no override); anything numeric → int."""
    if v is None or v == "":
        return None
    try:
        return int(round(float(v)))
    except (TypeError, ValueError):
        return None


def compute_dashboard(
    products: list[dict],
    quantities: dict[tuple[str, str], dict],
    work_centers: list[dict],
    shift_min: float = DEFAULT_SHIFT_MIN,
    productive_min: float = DEFAULT_PRODUCTIVE_MIN,
    wc_overrides: Optional[dict[str, dict]] = None,
    ignore_capacity: bool = False,
    line_overrides: Optional[dict[tuple[str, str, int], dict]] = None,
    people_typed_only: bool = False,
    wc_cells: Optional[dict[str, list]] = None,
    group_overrides: Optional[dict[tuple[str, str], dict]] = None,
    norm_wc=None,
    typed_only: bool = False,
    planned_wcs=None,
    sap_qty: bool = False,
    day=None,
    sap_lines=frozenset(),
    sap_lock_lines=frozenset(),
    sap_mirror_manual: bool = False,
    off_total_wcs=frozenset(),
) -> dict:
    """
    products:    [{sap_code, name, work_center, labor_time(None ok), sort_order}, ...]
    quantities:  {(daily_key, work_center): {plan_qty, actual_qty}}  (already
                 override-resolved by the caller; the key is pp_daily.sap_code —
                 see daily_key(), which a code-less line derives from its name)
    line_overrides: {(daily_key, work_center, line_key): {plan, actual,
                 container_cap}} — the
                 per-CATALOG-LINE manual values (models.PPLineDaily). They sit ON
                 TOP of `quantities`, which stays the group's shared answer, so a
                 line with no entry here reads exactly what it read before this
                 existed. Each product dict carries its own `line_key`
                 (see line_keys).
    norm_wc:     a callable putting a work-centre code into the platform's
                 matching normal form (`cell_lookup.norm_code`: whitespace
                 stripped, upper-cased). Read ONLY when deciding which work
                 centres have a plan today — see `people_locked` below — so the
                 page's lock and `zagruzka_source.planned_wcs`, which normalises
                 the same way, can never disagree about one work centre over a
                 spelling. Omitted ⇒ codes are compared stripped, which is what
                 this engine did before the lock existed.
    typed_only:  the day is on or after `TYPED_ONLY_FROM` (the caller asks
                 `sap_counts(day)`): the SAP snapshot answers for no line, so a
                 line's ПЛАН/ФАКТ is its own typed value, else the group's typed
                 value, else 0 — and the snapshot is published beside it as
                 `sap_plan_qty` / `sap_actual_qty`, which no figure reads. Each
                 `quantities` entry may carry `sap_plan` / `sap_actual` (the raw
                 snapshot, override not applied) for those two fields; without
                 them they read None. Default False: every caller computes
                 exactly what it did before.
    sap_qty:     the unit-day is under «ПЛАН из SAP» (`services/sap_qty`,
                 2026-12-07): every line WITH a SAP code reads its ПЛАН from
                 the snapshot (`sap_plan`, 0 where the file has no row), never
                 typed; ФАКТ and a code-less line read as under `typed_only`.
                 Such a row carries `sap_locked` — its ПЛАН cell is read-only.
    work_centers:[{code, shtatka, sort_order}, ...]
    wc_overrides:{code: {people, shtatka}} — per-DAY manual pins for the staffing
                 panel (pp_work_center_daily). A non-None штатка replaces W before
                 N is derived; a non-None people replaces the derived N outright.
    people_typed_only: the TYPED «Bugungi fakt» pin is the only answer for N, and
                 a work centre with none has no headcount at all (``people`` is
                 None, its load is None, and it is absent from ΣN).

                 **Why.** `people_calc` = ROUND(W × Q ÷ S) is a SUGGESTION, and
                 substituting it for a fact is what let this page state «34
                 людей · загруженность 83%» for a unit-day the fleet загрузка
                 marked «Нет данных» — two answers to one question, on a closed
                 day, with nothing on the KPI row saying which was which. From
                 `zagruzka_source.ZAGRUZKA_FROM` the загрузка reads the typed
                 pins alone (`typed_people`, whose whole predicate is
                 ``people IS NOT NULL``); this makes the page that COLLECTS
                 them read the same way, so the blank stays the warning it was
                 designed to be instead of being filled in by a formula.

                 The caller decides, and the caller is
                 `production._build_dashboard` off `uses_production(day)` — the
                 same floor `zagruzka_cell.o_soni` already applies, so the two
                 per-cell pages cannot divide by two different headcounts for
                 one day. Default False, so every day before the floor, and any
                 other caller, computes exactly what it always did.

                 `people_calc` is published either way: the «Расчёт (формула)»
                 table exists to show the suggestion, LABELLED as one.
    wc_cells:    {work centre code: [group letter or None, one per registry cell of
                 THIS unit standing at that code]} — the cells a work centre's
                 minutes are handed to (services/wc_group.py). Omitted ⇒ no cell
                 is known, which is what every caller computed before groups.
    group_overrides: {(work centre code, letter): {people}} — the typed GROUP
                 pins (pp_work_center_daily rows carrying a wc_group). A group pin
                 carries people only; the day's штатка pin stays in
                 `wc_overrides`.

                 **Why both.** Several cells of ONE unit can stand at one SAP
                 work centre, and until 2026-09-14 the page could only state the
                 whole line's people and minutes. A work centre is GROUPED when a
                 cell at its code, an active line there, or a typed pin for it
                 carries a letter; it then publishes `groups` — one entry per
                 letter, each with the minutes its cells carry under
                 `wc_group.share` (the one split rule, so the Positions page and
                 the per-cell pages hand out one work centre the same way), its
                 typed pin and the formula's suggestion. With nothing lettered
                 `groups` is empty and every other figure is byte-identical.

                 **Unless ONE cell stands at the code** (`wc_group.is_lone`,
                 2026-12-05): such a work centre is never grouped — `groups` is
                 empty, its rows carry no `wc_group`, and the Σ of the group
                 pins stored for it is published as its own typed `people`
                 (`people_whole` too). Every figure is what the lettered
                 reading gave: a lone cell took the whole work centre anyway.
    ignore_capacity: the day carries a pinned efficiency, so S is W × productive_min
                 for EVERY work center and the configured capacity is bypassed.
                 `capacity` is only ever W × a per-head rate anyway (the rate
                 differs per brigadir: 425/head for one unit, 407.5 for another),
                 so a pinned efficiency has to be able to replace it — otherwise
                 the pin would silently do nothing on units that have one.
    Returns a dict with `rows`, `work_centers` (staffing panel) and `totals`.
    """
    productive_min = productive_min or DEFAULT_PRODUCTIVE_MIN
    shift_min = shift_min or DEFAULT_SHIFT_MIN

    # --- pass 1: per-row labor, and accumulate Q per work center -----------
    rows: list[dict] = []
    q_by_wc: dict[str, float] = {}
    # Σ ФАКТ minutes per work centre, published beside `total_labor` so an export
    # whose rows a leader's group scope has cut can add back what the page still
    # counts (production.export_positions).
    qa_by_wc: dict[str, float] = {}
    # {wc: {group|None: minutes}} — the same Σ as q_by_wc, split by the group
    # each line names (None = the ungrouped part), which is what
    # `wc_group.share` hands out to the cells.
    q_by_wc_group: dict[str, dict] = {}
    # {wc: letters named by an active line}. Kept apart from the minutes: a
    # lettered line with no labour still makes its work centre grouped.
    line_letters: dict[str, set] = {}
    # THE single-cell rule (`wc_group.is_lone`, 2026-12-05, the operator: «remove
    # the groups when there's a single cell on the workstation»): a work centre
    # ONE cell of the unit stands at has no groups. A letter its lines, its pins
    # or the cell itself still carry there is read as none — every line is the
    # work centre's, the group pins are its headcount — so it is ONE row with
    # one typed number, like a work centre nobody lettered. No figure moves:
    # `wc_group.share` already hands a lone cell everything.
    from app.services.wc_group import is_lone  # local: wc_group imports this module
    lone_wcs = {code for code, cs in (wc_cells or {}).items() if is_lone(cs)}

    line_overrides = line_overrides or {}
    for i, p in enumerate(products, start=1):
        wc = p.get("work_center") or ""
        key = daily_key(p.get("sap_code"), p.get("name"))
        q = line_sap(quantities.get((key, wc), {}), p.get("op"), key, wc, day)
        # Three steps, narrowest first, and the last two are what the platform
        # already answered — so a line with no override of its own reads exactly
        # what it read before per-line quantities existed. The fallback is TOTAL:
        # there is no combination of catalog state and stored rows that resolves
        # to "nothing", which is the one outcome a quantity must never have.
        line_key = p.get("line_key") or ""
        lo = line_overrides.get((key, wc, line_key), {})
        plan_own = lo.get("plan")
        actual_own = lo.get("actual")
        # «ПЛАН из SAP»: a SAP-coded line's ПЛАН IS the file's number (ФАКТ typed).
        sap_line = sap_qty and not is_local_key(key)
        # «Manba» — THIS line marked «SAP» (`sap_lines`, the set of (qty_key,
        # work centre, line_key) — sap_qty.lines_on_day). A LABEL only (the
        # operator, 2026-12-15: «just column for now … should not effect plan
        # and actual»): it moves no quantity and locks no cell.
        line_on = (key, wc, line_key) in sap_lines
        # …except where the mark LOCKS (`sap_lock_lines` — sap_qty.lock_eras,
        # Abdukarimov Sanjar's unit from 2026-12-16): ПЛАН = its «SAP reja».
        if (key, wc, line_key) in sap_lock_lines and not is_local_key(key):
            sap_line = True
        mirror = sap_mirror_manual and not (line_on or sap_line)
        plan_typed = (not sap_line) and (plan_own is not None or bool(q.get("plan_overridden")))
        # …and step 3, the SAP snapshot, answers only while the line TAKES it: a
        # row switched off auto-fill, or carrying no SAP code, is not filled by
        # the file (see takes_sap). Step 2 is untouched — the group's value is
        # still read where a PERSON typed it, since the switch is about the file
        # and not about who may state a number. With neither the row resolves to
        # 0, which is what the page has always shown for a position the day's
        # upload did not mention.
        sap_ok = (not typed_only) and takes_sap(p.get("sap_code"), p.get("auto_fill", True))
        plan_grp = sap_ok or bool(q.get("plan_overridden"))
        actual_grp = sap_ok or bool(q.get("actual_overridden"))
        plan_qty = (_f(plan_own) if plan_own is not None
                    else (_f(q.get("plan_qty")) if plan_grp else 0.0))
        actual_qty = (_f(actual_own) if actual_own is not None
                      else (_f(q.get("actual_qty")) if actual_grp else 0.0))
        if sap_line:
            plan_own = None
            plan_grp = False
            plan_qty = _f(q.get("sap_plan"))
        # …unless the plan was changed for it on this day («Reja o'zgarishi»,
        # services/plan_requests): ПЛАН reads the new number, «SAP reja» keeps
        # the file's, and the difference between them is the change.
        approved = lo.get("plan_approved") if sap_line else None
        if approved is not None:
            plan_qty = _f(approved)
        sap_file = (_f(q["sap_plan"]) if str(p.get("sap_code") or "").strip()
                    and q.get("sap_plan") is not None else None)

        labor = p.get("labor_time")
        has_labor = labor is not None
        labor_f = _f(labor)

        total_labor = (labor_f * plan_qty / 60.0) if has_labor else None
        actual_labor = (labor_f * actual_qty / 60.0) if has_labor else None
        if actual_labor:
            qa_by_wc[wc] = qa_by_wc.get(wc, 0.0) + actual_labor

        # …and a line at a single-cell work centre names no group (`lone_wcs`).
        grp = None if wc in lone_wcs else (p.get("wc_group") or None)
        if grp:
            line_letters.setdefault(wc, set()).add(grp)
        if total_labor:
            q_by_wc[wc] = q_by_wc.get(wc, 0.0) + total_labor
            by_grp = q_by_wc_group.setdefault(wc, {})
            by_grp[grp] = by_grp.get(grp, 0.0) + total_labor

        rows.append({
            "id": p.get("id"),               # PPProduct id — lets the client edit this catalog line
            # «№» — the line's 1-based place in the CATALOG, which is the order
            # `products` arrives in (sort_order, id). It belongs to the line and
            # not to where the client happens to be printing it: a reader who
            # sorts by Парето still sees the number that position has in the
            # catalog, so two people looking at differently sorted tables can
            # name the same row. Never a row counter over the rendered rows.
            "seq": i,
            "sap_code": p.get("sap_code"),
            # what pp_daily is keyed by for this line (= sap_code, unless the
            # line has none) — the client echoes it back when overriding a qty
            "qty_key": key,
            "name": p.get("name") or "",
            "work_center": wc,
            # the group of its work centre this line is produced by — None for
            # a line of the whole work centre (services/wc_group.py)
            "wc_group": grp,
            # …and the letter the catalog line itself carries, whatever the rule
            # above reads it as: the ABC form's «Группа» column prints it (a
            # re-import believes that column, so a blank would erase the letter).
            "wc_group_stored": p.get("wc_group") or None,
            # «O'lchov birligi» — what this line's quantities are counted in
            # (services/pp_uom), None = not stated. Passed through untouched:
            # nothing here converts, sums or compares across units, so the
            # minutes below are Трудоемкость × quantity ÷ 60 whatever it says.
            "uom": p.get("uom") or None,
            # the four container capacities (services/pp_containers) — the
            # page computes each count; nothing here reads them.
            **{c: p.get(c) for c in ("cap_yellow", "cap_round", "cap_grey", "cap_bucket", "cap_box")},
            "labor_time": labor_f if has_labor else None,
            "has_labor": has_labor,
            "plan_qty": plan_qty,
            "actual_qty": actual_qty,
            "total_labor": total_labor,
            "actual_labor": actual_labor,
            # true = a person typed this number, at either level
            "plan_overridden": (not sap_line) and (plan_own is not None
                                                   or bool(q.get("plan_overridden"))),
            "actual_overridden": (actual_own is not None
                                  or bool(q.get("actual_overridden"))),
            # «ПЛАН из SAP» — ПЛАН is the file's; no typing it here (ФАКТ is typed).
            "sap_locked": sap_line,
            # …and the line's own «Manba» mark — a label, nothing reads it
            "sap_line": line_on and not is_local_key(key),
            # does the SAP upload fill this row (takes_sap), and the stored flag
            # behind it. Two questions: the first is what the cell reads, the
            # second is what the switch shows — a code-less line answers "no"
            # while its flag is untouched, so the client must not re-derive one
            # from the other.
            "sap_filled": sap_ok,
            "auto_fill": p.get("auto_fill", True) is not False,
            # What the SAP file said for this line's SAP code at its Команда —
            # the «SAP» columns (TYPED_ONLY_FROM). Never what a person typed,
            # and None where the file has no row for the pair or the line has
            # no SAP code (the join reaches a line through its code). Read by
            # no figure: from the floor ПЛАН/ФАКТ above are the typed numbers.
            "sap_plan_qty": (
                # the trial (`services/sap_mirror`): a line not marked «SAP» on
                # «Manba» shows its typed ПЛАН here — and the file's own number
                # where nobody typed one (2026-12-17: Aripova Manzura's
                # F00000563 at A0081 read «—» beside SAP's 30)
                plan_qty if (mirror and plan_typed) else sap_file),
            # the file's own number, whatever the column above shows — what the
            # row's ПЛАН reads again when a change is taken back
            "sap_plan_file": sap_file,
            "plan_approved": approved is not None,
            "sap_mirrored": mirror and plan_typed,
            "sap_actual_qty": (_f(q["sap_actual"]) if str(p.get("sap_code") or "").strip()
                               and q.get("sap_actual") is not None else None),
            # what the client echoes back when it overrides this line's quantity
            "line_key": line_key,
            # «Kontiner krishka» (2026-10-19): a number the brigadir typed for
            # this line on this day, or None — never 0. Nothing computes with it.
            "container_cap": (_f(lo["container_cap"])
                              if lo.get("container_cap") is not None else None),
            # «Navbat» (2026-11-12): the order this line's team makes it in on
            # this day, or None. Read by the hourly containers timeline only.
            "priority": (int(lo["priority"]) if lo.get("priority") is not None else None),
            # how many catalog lines currently share this quantity record, and
            # whether THIS row is still reading the shared one. The page says so
            # rather than leaving the reader to discover it by typing.
            "group_size": p.get("group_size", 1),
            # …and a row reading no group value at all is not sharing one,
            # however many lines the group holds.
            "plan_shared": plan_grp and plan_own is None and (p.get("group_size", 1) or 1) > 1,
            "actual_shared": actual_grp and actual_own is None and (p.get("group_size", 1) or 1) > 1,
            "sort_order": p.get("sort_order", 0),
        })

    # A team kept OUT of the unit's totals (`services/wc_off_total`, normal
    # form): its rows and its own load stand, the unit's figures skip it.
    _off = {str(c or "").strip().upper() for c in (off_total_wcs or ())}

    def _in_total(wc) -> bool:
        return str(wc or "").strip().upper() not in _off

    total_plan_labor = sum(r["total_labor"] or 0.0 for r in rows if _in_total(r["work_center"]))
    total_actual_labor = sum(r["actual_labor"] or 0.0 for r in rows if _in_total(r["work_center"]))

    # --- which work centres have a PLAN today ------------------------------
    # THE «a work centre with a plan» test (2026-10-26, the operator: «make it
    # only possible to write Odam soni on the cells with plans» and «ignore the
    # Odam soni where they're written on the cells without plan»). It is
    # `q_by_wc`'s own membership — that dict accumulates `if total_labor:`, so a
    # code is in it exactly while the day's catalog and quantities give it
    # nonzero PLAN MINUTES — read through `norm_wc` so the comparison is the one
    # `zagruzka_source.planned_wcs` makes on the загрузка side. Two spellings of
    # «has a plan» is how this page and the загрузка came to divide one unit-day
    # by two different headcounts in the first place.
    _nz = norm_wc or (lambda c: str(c or "").strip())
    # A line with NO work centre is not a work centre with a plan: counted, it put
    # `""` in the set, `day_has_plan` turned on, and every real work centre of a
    # day whose only planned lines had no Команда was locked and struck through
    # — ΣN 0, a load of 0% instead of «—». `zagruzka_source.planned_wcs` leaves
    # it out the same way.
    planned_norm = {_nz(c) for c, v in q_by_wc.items() if v and v > 0 and _nz(c)}
    # The caller narrowed `products` to a leader's work centres, but «does this
    # day have a plan» is still the UNIT's question — the загрузка's filter and
    # the save door both ask the whole unit — so it hands that set in. Over the
    # leader's slice alone, a work centre with no plan on their page looked
    # unlocked while the загрузка ignored its pin and the save was refused.
    # Empty is an answer (the unit plans nothing: locks nothing), None is «derive».
    if planned_wcs is not None:
        planned_norm = {_nz(c) for c in planned_wcs if _nz(c)}
    # **A unit-day with NO planned work centre at all locks NOTHING**, and that
    # escape is load-bearing twice over. A brigadir must never be shut out of
    # typing their own day because the SAP file carrying it has not been
    # uploaded yet — the plan usually lands a day or more ahead (`_SLICE_FWD`),
    # but «usually» is not a rule somebody can work a shift against. And the
    # same pins are the ojidaniya weight (`zagruzka_source.cell_people`), so
    # dropping every one of them on a planless day would silently read that
    # unit's whole waiting as 0 minutes. Nothing is lost by keeping them: a day
    # with no plan minutes has no загрузка either way (`no_labor`).
    day_has_plan = bool(planned_norm)

    # --- per work center: people (N) + load (Загруженность) ----------------
    # Include every configured work center, plus any that appear in products
    # but lack config (so nothing silently disappears).
    wc_codes: list[str] = []
    wc_meta: dict[str, dict] = {}
    for w in work_centers:
        code = w.get("code")
        if code and code not in wc_meta:
            cap = w.get("capacity")
            wc_meta[code] = {
                "shtatka": int(_f(w.get("shtatka"))),
                "capacity": (_f(cap) if cap is not None else None),
                "sort_order": w.get("sort_order", 999),
            }
            wc_codes.append(code)
    for code in q_by_wc:
        if code and code not in wc_meta:
            wc_meta[code] = {"shtatka": 0, "capacity": None, "sort_order": 999}
            wc_codes.append(code)
    # …and every work centre carrying a TYPED «Bugungi fakt» headcount, plan or
    # no plan (2026-10-26, the operator: «show it on the page, so it can be
    # deleted»). A code reaches the panel above from the register or from the
    # day's quantities, and the quantities admit one only `if total_labor:` —
    # so a headcount typed on a work centre with NO plan minutes that day was
    # drawn NOWHERE, while `zagruzka_source.typed_pins` went on counting it:
    # the загрузка divided by a number the page that collects it could not
    # show, and nobody could see the mistake, let alone correct it. Measured
    # over eight weeks: three unit-days, the worst Niyozov Izzatilla's 24.10 —
    # page 45 against загрузка 66, the whole gap one 21 typed on B2743 (a work
    # centre with no plan that Saturday) beside an identical 21 on B2942.
    # The predicate is `typed_pins`' own (`people IS NOT NULL`, read through
    # `_opt_int` so a blank is not a pin), which is what keeps the page's ΣN and
    # `unit_people` ONE number instead of two. Such a row prints its people
    # against 0 minutes at 0% load — the truth, and the thing a brigadir needs
    # to see; штатка-only rows are deliberately NOT admitted, since nothing
    # counts them and they would be a row saying nothing.
    typed_codes: list[str] = []
    for tcode, tov in (wc_overrides or {}).items():
        if tcode and _opt_int((tov or {}).get("people")) is not None:
            typed_codes.append(tcode)
    for (tcode, _tletter), tgv in (group_overrides or {}).items():
        if tcode and _opt_int((tgv or {}).get("people")) is not None:
            typed_codes.append(tcode)
    # `pin_only` is published per row, because a row that reached the panel this
    # way is the one thing a reader cannot work out for themselves: the
    # «Bugungi fakt» table carries no minutes column, so «B2743 · 21 · —» looks
    # exactly like a work centre that is part of the day. The SERVER knows why
    # the row is there and says so; the page must never guess it from
    # `total_labor == 0`, which an ordinary registered centre with nothing
    # planned today also reads.
    pin_only: set[str] = set()
    for code in typed_codes:
        if code not in wc_meta:
            wc_meta[code] = {"shtatka": 0, "capacity": None, "sort_order": 999}
            wc_codes.append(code)
            pin_only.add(code)

    ov_all = dict(wc_overrides or {})
    cells_all = wc_cells or {}
    # {wc: {letter: typed people}} — a group pin with no people is no pin, the
    # `people IS NOT NULL` predicate `zagruzka_source.typed_pins` reads by.
    typed_by_wc: dict[str, dict] = {}
    for (gcode, letter), gv in (group_overrides or {}).items():
        n = _opt_int((gv or {}).get("people"))
        if gcode and letter and n is not None:
            typed_by_wc.setdefault(gcode, {})[letter] = n
    # A single-cell work centre's GROUP pins are its headcount (`lone_wcs`):
    # their Σ answers as the whole-centre pin — the pin rule of `wc_group.share`,
    # under which group pins outrank a whole-centre one — and no letter is left
    # to list. What the one cell reads is that same Σ, so nothing is re-split.
    # …and the letters those pins are stored under are published per work centre
    # (`pin_groups`): the page shows one box holding their Σ, and emptying it
    # has to clear each pin by name — a whole-centre clear leaves group pins
    # standing (`routers/production.save_staffing`), so the number would come
    # straight back.
    lone_pin_letters: dict[str, list] = {}
    for lcode in lone_wcs:
        lone_pins = typed_by_wc.pop(lcode, None)
        if lone_pins:
            ov_all[lcode] = {**(ov_all.get(lcode) or {}), "people": sum(lone_pins.values())}
            lone_pin_letters[lcode] = sorted(lone_pins)

    people_by_wc: dict[str, int] = {}
    # {(wc, letter): people} for the letters a CELL carries — what a lettered
    # row reads instead of the whole work centre's N. A SHARE, so it may be a
    # fraction (one whole-centre figure of 7 over two cells is 3.5 each).
    group_people: dict[tuple[str, str], Optional[float]] = {}
    wc_panel: list[dict] = []
    for code in wc_codes:
        meta = wc_meta[code]
        ov = ov_all.get(code) or {}
        q = q_by_wc.get(code, 0.0)
        # No plan today ⇒ this work centre takes NO headcount: a pin stored on it
        # answers nowhere (`people` None, no load, absent from ΣN) and is
        # published as `people_ignored` instead, so the number a brigadir typed
        # by mistake is still READABLE on the page that collects it and can be
        # cleared. Both halves of the rule are one test: what the page refuses
        # to count here, `zagruzka_source.typed_pins` refuses to count too, and
        # `routers/production` refuses to let anybody type.
        people_locked = day_has_plan and _nz(code) not in planned_norm
        # Штатка: configured W unless the day carries a manual pin.
        shtatka_cfg = meta["shtatka"]
        shtatka_ov = _opt_int(ov.get("shtatka"))
        shtatka = shtatka_ov if shtatka_ov is not None else shtatka_cfg
        cap = meta["capacity"]
        # S (productive minutes for the roster): the WC's configured capacity,
        # unless the day pins an efficiency — then W × that, for every cell.
        use_cap = bool(cap and cap > 0) and not ignore_capacity
        s_eff = cap if use_cap else (shtatka * productive_min)
        # O. SONI. `people_calc` is the FORMULA's answer and is always
        # published — the «Расчёт (формула)» table is what it is for — but
        # whether it ANSWERS for the day is `people_typed_only`: from
        # `zagruzka_source.ZAGRUZKA_FROM` the typed pin is the only answer and
        # an untyped work centre has NO headcount (None), never the suggestion
        # wearing the actuals column. See the parameter's docstring.
        people_calc = _round_half_up(shtatka * q / s_eff) if (s_eff > 0 and shtatka > 0) else 0
        people_ov = _opt_int(ov.get("people"))
        # Set aside BEFORE anything reads it, so every figure below — N, the
        # load, each group's share, ΣN, the lines' ЛЮДИ — resolves exactly as it
        # does for a work centre nobody typed. One assignment, no second rule.
        people_ignored = people_ov if people_locked else None
        if people_locked:
            people_ov = None
        people = people_ov if (people_typed_only or people_ov is not None) else people_calc
        people_overridden = people_ov is not None

        cell_groups = list(cells_all.get(code) or [])
        if code in lone_wcs:
            # the one cell's letter tells it apart from nobody (`lone_wcs`)
            cell_groups = [None]
        cell_letters = {g for g in cell_groups if g}
        typed_groups = typed_by_wc.get(code, {})
        # …and the same for the GROUP pins of a locked centre. Their letters
        # stay in `letters`, so a row that exists only because somebody typed a
        # group pin on a planless work centre is still drawn and still shows
        # what is stored — otherwise the one thing the reader has to act on
        # would be the one thing the page hides.
        groups_ignored = dict(typed_groups) if people_locked else {}
        if people_locked:
            typed_groups = {}
        letters = sorted(cell_letters | line_letters.get(code, set())
                         | set(typed_groups) | set(groups_ignored))
        # Once the brigadir types the people per GROUP, those pins ARE the work
        # centre's headcount — the pin rule of `wc_group.share`, folded up the
        # way `zagruzka_source.fold_pins` folds it, so ΣN here and the fleet
        # загрузка count one work centre one way. With no group pin the whole
        # centre resolves exactly as it always did.
        if letters and typed_groups:
            people = sum(typed_groups.values())
            people_overridden = True
        people_by_wc[code] = people

        groups: list[dict] = []
        if letters:
            from app.services.wc_group import share  # local: wc_group imports this module
            per_grp = q_by_wc_group.get(code, {})
            # Each cell its own group's minutes plus an even share of what no
            # letter claims; a letter's figure is the Σ over the cells carrying
            # it (the register forbids two, and a sum cannot double-count one).
            own_min: dict[str, float] = {}
            if cell_groups:
                for g, v in zip(cell_groups, share(cell_groups, per_grp)):
                    if g:
                        own_min[g] = own_min.get(g, 0.0) + (v or 0.0)
            # …and the PEOPLE by the very same rule, pin rule on — exactly what
            # `zagruzka_source.cell_people` hands the ojidaniya weight and
            # /zagruzka-cell divides by. Reading the letter's own pin alone blanked
            # every lettered line on a day typed as ONE whole-centre figure (the
            # state the one-shot leaves until the brigadir retypes per group)
            # while the per-cell pages split that figure evenly.
            pin_vals: dict = dict(typed_groups)
            if people_ov is not None:
                pin_vals[None] = people_ov
            shared_ppl: dict[str, float] = {}
            if cell_groups and pin_vals:
                for g, v in zip(cell_groups, share(cell_groups, pin_vals, pins=True)):
                    if g and v is not None:
                        shared_ppl[g] = shared_ppl.get(g, 0.0) + v
            for g in letters:
                orphan = g not in cell_letters
                # An ORPHAN letter (on a line or a pin, on no cell) has no cell
                # to hand minutes to — its lines' minutes are shown as they are,
                # and `share` already spreads them over the real cells above.
                tl_g = float(per_grp.get(g, 0.0)) if orphan else own_min.get(g, 0.0)
                calc_g = (_round_half_up(shtatka * tl_g / s_eff)
                          if (s_eff > 0 and shtatka > 0) else 0)
                pin_g = typed_groups.get(g)
                if orphan:
                    counted = pin_g if pin_g is not None else (None if people_typed_only else calc_g)
                else:
                    # What the cell is COUNTED with: its share of the pins, else —
                    # before the floor only — its share of the WORK CENTRE's
                    # suggestion, handed out by `wc_group.share` exactly as
                    # /zagruzka-cell's o_soni splits `derived_o_soni`. Not the
                    # group's own formula (`calc_g`, still published as
                    # people_calc to show it): ROUND(W × the group's minutes ÷ S)
                    # rounds each group on its own — 1 and 0 where the work
                    # centre's 2 splits 1 and 1 — so this page and the per-cell
                    # page counted one cell-day with two headcounts.
                    counted = shared_ppl.get(g)
                    if counted is None and not people_typed_only:
                        counted = sum(v or 0.0 for cg, v in zip(
                            cell_groups, share(cell_groups, {None: people_calc}))
                            if cg == g)
                groups.append({
                    "group": g,
                    "cell": None,              # resolved by the router (cell_lookup)
                    "orphan": orphan,
                    # An orphan's minutes (and its pin) are already inside the
                    # cells' shares — or, with no cell at the code, inside the
                    # work centre's own total — so nothing may add this row into
                    # a sum a second time. It stays visible as what was filed.
                    "included": orphan,
                    "total_labor": tl_g,
                    # A TYPED pin is published as typed, never inflated by an
                    # orphan's even share: the «Odamlar soni» input seeds from it,
                    # and a re-save would write the share back as a pin. An untyped
                    # group publishes the share it reads (people_overridden False).
                    "people": pin_g if pin_g is not None else counted,
                    "people_overridden": pin_g is not None,
                    # the group pin a planless work centre still holds and
                    # nothing counts (see `people_locked` on the centre)
                    "people_ignored": groups_ignored.get(g),
                    "people_calc": calc_g,
                    # the headcount this group's load and its lines' ЛЮДИ divide by
                    # — differs from `people` only where an orphan pin is shared in
                    "people_counted": counted,
                    "load": (None if counted is None
                             else (tl_g / (shift_min * counted)) if counted > 0 else 0.0),
                })
                if not orphan:
                    group_people[(code, g)] = counted
        # None ⇒ the load is UNKNOWN, not 0: nothing was divided. A typed 0 is a
        # real answer (a cell that ran empty) and keeps the 0.0 it always had.
        load = (None if people is None
                else (q / (shift_min * people)) if people > 0 else 0.0)
        wc_panel.append({
            "work_center": code,
            "shtatka": shtatka,           # штатка (W) — effective
            "capacity": s_eff,            # S — productive minutes for the roster
            # per-head productive minutes this cell is running at (S ÷ W) — what
            # the «Odamlar soni» efficiency box reads and writes
            "per_head": (s_eff / shtatka) if shtatka > 0 else None,
            "people": people,             # O. SONI (N) — effective
            "total_labor": q,             # Σ Общ.трудоёмкость for this WC
            "actual_labor": qa_by_wc.get(code, 0.0),   # Σ ФАКТ minutes for this WC
            "load": load,                 # Загруженность (O)
            "sort_order": meta["sort_order"],
            # what the card falls back to when an override is cleared
            "people_calc": people_calc,
            "shtatka_cfg": shtatka_cfg,
            "people_overridden": people_overridden,
            "shtatka_overridden": shtatka_ov is not None,
            # the typed whole-centre pin as stored, whether or not it answers —
            # group pins outrank it, and the card must be able to say so
            "people_whole": people_ov,
            # how many registry cells of this unit stand at the code, and the
            # per-group rows ([] for a work centre nobody lettered)
            "cells_n": len(cell_groups),
            # True ⇒ this work centre is on the panel ONLY because somebody
            # typed a headcount on it: no active register row and no plan
            # minutes today. Kept on the payload for a tab still open on an
            # older bundle; the current page marks the row off `people_locked`,
            # which is the fact that decides what happens to the number.
            "pin_only": code in pin_only,
            # True ⇒ no plan minutes here today (and the day HAS a plan
            # elsewhere), so no headcount may be typed and none is counted.
            "people_locked": people_locked,
            # the whole-centre pin such a work centre still holds, as stored —
            # published precisely so it can be read and cleared. None on every
            # other row, and never counted anywhere.
            "people_ignored": people_ignored,
            "groups": groups,
            # A single-cell work centre lists no group (`lone_wcs`); the letters
            # of the GROUP pins it still holds — the ones its `people` (or, on a
            # locked row, `people_ignored`) is the Σ of. [] everywhere else.
            "pin_groups": lone_pin_letters.get(code, []),
            # True ⇒ a team kept out of the unit's totals (wc_off_total)
            "off_total": not _in_total(code),
        })
    wc_panel.sort(key=lambda x: (x["sort_order"], x["work_center"]))

    # --- pass 2: per-row people / minutes / pareto -------------------------
    for r in rows:
        # A line of a group some CELL carries reads that group's people; every
        # other line — ungrouped, or of an orphan letter — the work centre's.
        gkey = (r["work_center"], r.get("wc_group"))
        people = (group_people[gkey] if (r.get("wc_group") and gkey in group_people)
                  else people_by_wc.get(r["work_center"]))
        r["people"] = people
        tl = r["total_labor"]
        r["minutes"] = (tl / people) if (tl is not None and people) else None
        r["pareto"] = ((tl / total_plan_labor) if (tl and total_plan_labor > 0
                                                    and _in_total(r["work_center"])) else 0.0)

    # ΣN counts what was ANSWERED. Only the typed pins are summed and the
    # whole unit's trudoyomkost is counted against them — the same rule the
    # fleet загрузка runs on (`zagruzka_source.unit_people`), so a unit that
    # types 4 of its 6 work centres reads a load that is too HIGH and the two
    # surfaces still tell one story. With NOTHING typed there is no ΣN at all:
    # None, so every reader prints «—» rather than a 0 that looks like an idle
    # unit. Off the typed-only rule nothing is ever None, so both figures are
    # byte-identical to what they always were.
    # A LOCKED work centre is out of both counts: «nobody typed it» and
    # «nobody may type it» are different facts, and counting the second as the
    # first left «N of M typed» promising rows no box exists for. `day_has_plan`
    # guarantees at least one unlocked row whenever anything is locked, so this
    # can never empty the list.
    countable = [w for w in wc_panel
                 if not w["people_locked"] and _in_total(w["work_center"])]
    answered = [w["people"] for w in countable if w["people"] is not None]
    untyped = len(countable) - len(answered)
    total_people = sum(answered) if (answered or not untyped) else None
    completion = (total_actual_labor / total_plan_labor) if total_plan_labor > 0 else 0.0
    if total_people is None:
        avg_load = None
    else:
        avg_load = (total_plan_labor / (total_people * shift_min)) if total_people > 0 else 0.0

    # The same two figures read off the «SAP» columns (2026-11-06, the operator:
    # admins and shift managers see them beside the typed ones). Minutes are
    # each line's own Трудоемкость × the column's number ÷ 60 — exactly the
    # numbers on screen, so a line sharing its SKU and Команда with another
    # counts the shared SAP quantity once per line, as ПЛАН did before
    # TYPED_ONLY_FROM. The headcount is the page's ΣN (the typed pins), so only
    # the plan minutes differ from `avg_load`. A unit-day the file never reached
    # (no line carries a SAP number) has no SAP figure at all: None, never 0 —
    # «nothing was uploaded» is not «SAP planned nothing». The frontend's
    # `sapReached` is the same test.
    sap_reached = any(r["sap_plan_qty"] is not None or r["sap_actual_qty"] is not None
                      for r in rows)
    if sap_reached:
        sap_plan_labor = sum(r["labor_time"] * (r["sap_plan_qty"] or 0.0) / 60.0
                             for r in rows if r["has_labor"] and _in_total(r["work_center"]))
        sap_actual_labor = sum(r["labor_time"] * (r["sap_actual_qty"] or 0.0) / 60.0
                               for r in rows if r["has_labor"] and _in_total(r["work_center"]))
        sap_completion = (sap_actual_labor / sap_plan_labor) if sap_plan_labor > 0 else None
        if total_people is None:
            sap_avg_load = None
        else:
            sap_avg_load = (sap_plan_labor / (total_people * shift_min)) if total_people > 0 else 0.0
    else:
        sap_plan_labor = sap_actual_labor = sap_completion = sap_avg_load = None

    return {
        "rows": rows,
        "work_centers": wc_panel,
        "totals": {
            "total_plan_labor": total_plan_labor,        # I1
            "total_actual_labor": total_actual_labor,    # F1
            "completion": completion,                    # E1 = F1/I1
            "total_people": total_people,                # ΣN — None = nobody typed
            # how much of ΣN is an answer: the reader marks a partial sum
            # rather than presenting it as the unit's headcount
            "people_typed": len(answered),
            "people_untyped": untyped,
            "total_shtatka": sum(w["shtatka"] for w in wc_panel if _in_total(w["work_center"])),
            "avg_load": avg_load,                        # I1 / (ΣN * 480)
            # off the «SAP» columns — see above; None = the file never reached
            # this unit-day. `production.get_dashboard` serves these four to
            # admins, shift managers, brigadirs and leaders only (SAP_ROLES).
            "sap_plan_labor": sap_plan_labor,
            "sap_actual_labor": sap_actual_labor,
            "sap_completion": sap_completion,            # SAP fakt min ÷ SAP plan min
            "sap_avg_load": sap_avg_load,                # SAP plan min ÷ (ΣN * 480)
        },
        "constants": {"shift_min": shift_min, "productive_min": productive_min},
    }
