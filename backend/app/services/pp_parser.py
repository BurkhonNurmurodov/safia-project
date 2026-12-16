"""
Parsers for the two daily SAP exports.

  • «фаза»     (faza ….xlsx) — operations: one row per production order + operation
                step. Carries the work center, planned qty and confirmed output,
                but NOT the material/SKU. Header row 1, data from row 2.
  • «заголовок» (zaga ….xlsx) — order headers: maps each order → material (SKU)
                + name. Header row 1, data from row 2.

The dashboard is keyed by (SKU, work center), so the two files must be JOINED on
the order number: zaga gives order→SKU, faza gives the per-order operations.

Real column layout (1-based) — фаза:
    A Заказ(order) · B Операция · C Ресурс(work center) · D Кратк.текст(name)
    E Кол-во операции(PLAN) · F unit · G Системный статус
    H СамРанДатаНчлВыполнен(DATE filter) · I СамРанЗплДатаКнцВыплн(scheduled finish)
    J ПодтвВыходПрод(ACTUAL) · K work-place
Real column layout (1-based) — заголовок:
    A Заказ(order) · B Материал(SKU) · D Завод · E Кол-во заказа · F ПоставлКол-во
    G подтв.выход · J СрокНачала/Базис (START) · K БазисСрокКонца (FINISH — the
    order's due day, found by its header) · L Краткий текст материала(name) · M статус
"""
from __future__ import annotations

import re
from datetime import date, datetime, time
from io import BytesIO

from app.services.latin_code import latin_code

# фаза (operations). FZ_DATE is the day an operation is BOOKED TO, and it is the
# operation's START (col H «СамРанДатаНчлВыполнен»), never its scheduled finish.
# A shift is credited on the day it started the work — which is what the Positions
# page reads as "today" — and an operation that begins in the evening and finishes
# the next morning is the ordinary shape of shift 2, not an exception. Anchoring on
# the finish date (col I) silently dropped every such row from its own day: on
# 29.08.2026 that was 28 operations over 17 SKUs, each reading ПЛАН 0 / ФАКТ 0 on a
# page whose own file plainly held them (order 1744141 → F00000033, 55 шт on A1431,
# started 29.08, due 30.08). Exactly ONE date may be read here — a row kept on both
# days is counted in FULL twice, in the loaded minutes as well as the quantity.
FZ_ORDER, FZ_OP, FZ_WC, FZ_NAME, FZ_PLAN, FZ_STATUS, FZ_DATE, FZ_CONF = 1, 2, 3, 4, 5, 7, 8, 10
# Col F «ЕдиницИзмеренОперац» — the unit col E and col J are counted in.
FZ_UNIT = 6

# GRAMS ARE READ AS KILOGRAMS (2026-12-08, the operator: «whenever I upload the
# file, always convert it in the kilograms»). SAP counts some steps in grams —
# 132 of the 8.12 file's steps, e.g. A2731's base for Муравейник F00002080,
# order 1860347: 16 200 «Г» beside a catalog line counted in kg (ПЛАН 19), so
# «SAP reja» read 16 200 (+16 181). A step in grams has its quantity (col E)
# and its confirmed output (col J) divided by 1000 HERE, at the read, so every
# figure downstream is kg; the stored row's «Ед.» says `GRAM_TO_KG`. A slice
# stored before this has no unit: `production._load_slices` converts its rows
# whose (SKU, work centre, step) a newer slice marks as grams. «Поставлено»
# (the заголовок) is in the ORDER's unit and is not touched.
GRAM_UNITS = frozenset({"г", "гр", "g", "gr"})
GRAM_TO_KG = "КГ ← Г"


def gram_to_kg(v) -> float:
    """A quantity in grams, in kilograms (float noise rounded off)."""
    return round(float(v or 0) / 1000.0, 6)


# A PRODUCT WHOSE PIECE STEPS ARE READ IN KILOGRAMS (2026-12-12, the operator).
# ПФ Аморе мини S00001863 at A0081 — order 1865430: 0020 «крем» 4800 Г
# (= 4.8 kg) and 0040 «Монетка … пирожное» 600 ШТ — one product, two units.
# «Make all in kilograms … next time write all this product in kilograms».
# A ШТ step of a product named here takes the kg of its ORDER's own kg step
# per piece (4.8 / 600 = 0.008 kg): plan and confirmed output are multiplied
# at the upload, so every figure downstream is kg; the stored «Ед.» says
# `PIECE_TO_KG`. An order with no kg step is left as SAP wrote it. A product
# added here counts so from its next upload. Not every mixed order: 64 of the
# 12.12 file's orders mix Г / КГ with ШТ, and most of their lines (eclairs,
# cakes, pies) are counted in pieces.
PIECES_AS_KG = frozenset({
    "S00001863",    # ПФ Аморе мини (12.12)
    "S00001864",    # ПФ Ананас конфи на Экзот мини — 1865429: 4.84 kg / 605 ШТ (12.12)
    "S00001865",    # ПФ Конфи апельсинка мини — 1867574: 4.64 kg / 580 ШТ (14.12)
})
PIECE_TO_KG = "КГ ← ШТ"
_KG_UNITS = frozenset({"кг", "kg", GRAM_TO_KG.lower()})
_PIECE_UNITS = frozenset({"шт", "pc", "pcs"})


def pieces_as_kg(ops, order_sku: dict) -> int:
    """Convert, IN PLACE, the ШТ steps of every order whose SKU `PIECES_AS_KG`
    names into kg (`order`, `op`, `plan`, `conf`, `unit` dicts). How many
    steps changed."""
    by_order: dict[str, list] = {}
    for op in ops:
        sku = (order_sku.get(str(op.get("order"))) or op.get("sku") or "").strip().upper()
        if sku in PIECES_AS_KG:
            by_order.setdefault(str(op.get("order")), []).append(op)
    changed = 0
    for steps in by_order.values():
        steps = sorted(steps, key=lambda s: str(s.get("op") or ""))
        unit = lambda s: str(s.get("unit") or "").strip().lower().rstrip(".")
        kg = next((s for s in steps if unit(s) in _KG_UNITS and float(s.get("plan") or 0) > 0), None)
        pc = next((s for s in steps if unit(s) in _PIECE_UNITS and float(s.get("plan") or 0) > 0), None)
        if kg is None or pc is None:
            continue
        per = float(kg["plan"]) / float(pc["plan"])
        for s in steps:
            if unit(s) in _PIECE_UNITS:
                s["plan"] = round(float(s.get("plan") or 0) * per, 6)
                s["conf"] = round(float(s.get("conf") or 0) * per, 6)
                s["unit"] = PIECE_TO_KG
                changed += 1
    return changed
# заголовок (order headers)
ZG_ORDER, ZG_SKU, ZG_PLANT, ZG_ORDQTY, ZG_DELIV, ZG_CONF, ZG_DATE, ZG_NAME, ZG_STATUS = 1, 2, 4, 5, 6, 7, 11, 12, 13
# ZG_DATE is the order's FINISH day, «БазисСрокКонца». Until 2026-11-28 it was
# read from col J, which in the export is «СрокНачала/Базис» — the order's START
# (the operator confirmed J = start, K = finish). Read from J, an order looked
# due a day before its own work (Торт Барби 1848517: J 27.11, work 28.11) and
# its plan landed on a day already filled, i.e. on no day; Talipova's
# F00001225 read the 28.11 order (1560) instead of the one finishing that day
# (1847379, 1200). The column is found by its HEADER («…срок…конц…»), ZG_DATE
# only when no header names it.
_ZG_DUE_HEADS = ("конц",)

# The products whose every OPERATION counts on its own day (фаза col H), not
# on the order's finish — the operator's call per product, 2026-11-29: «every
# product works differently». Сан-Себастьян чизкейк F00000548 is made over two
# days: order 1848472 (4,200) has its A2751 step on 28.11, and order 1847389
# (2,100) its A1464 / A1461 steps on 28.11 — exactly what the brigadir plans
# that day. Such an order is given NO due day here, which `pp_calc.ops_for_day`
# already reads as «each operation on its own date». Every other product keeps
# the finish day (Talipova's F00001225: 1,200 on 28.11). A product added here
# counts so from the next upload; stored days change only when re-ingested.
OP_DAY_SKUS = frozenset({"F00000548"})

# render-ready headers for the view switcher (faza shows the resolved SKU)
FAZA_COLUMNS = ["Заказ", "Опер.", "Команда", "SKU", "Наименование", "План", "Статус", "Дата", "Подтв.", "Ед."]
ZAGA_COLUMNS = ["Заказ", "SKU", "Завод", "Кол-во заказа", "Поставлено", "Подтв.", "Дата", "Наименование", "Статус", "Создан"]

# «Время создания» — the clock time SAP released the order (2026-12-16,
# `services/sap_shift.py`). Found by its HEADER; stored as «HH:MM» at index 9
# of a заголовок row, "" where the file has no such column.
_ZG_MADE_HEADS = ("время создания",)

_SAP_RE = re.compile(r"^[A-Za-z]\d{5,}$")    # material / SKU: F00002310, S00000101

# A work center is a LETTER + AT LEAST FOUR DIGITS, optionally suffixed: A1431,
# A2682, and the sub-lines a team is split into — A14310/A14311/A14312 under
# A1431, A28910/A28911 under A2891, B08210…B08213 under B0821, plus lettered
# variants like A1451Z. The plant code W001 (3 digits) is still excluded, which
# is the whole reason a pattern is applied here at all.
#
# Two patterns, because ONE cannot do both jobs. A five-digit work center is
# shape-identical to a short material code — «A28910» satisfies _SAP_RE — so the
# distinction is carried by the COLUMN a value sits in, never by the value alone:
#   • _WC_RE  reads a known column (фаза col C «Ресурс», the catalog's staffing
#     block), where anything present is a work center by position. Widened.
#   • _WC4_RE is for _classify, which scans arbitrary cells to tell фаза from
#     заголовок and has only the SHAPE to go on. It must stay strict: widened,
#     every material code in a заголовок file matches, and the order→SKU export
#     is parsed as an operations file — the day then resolves no SKU at all.
#
# Widening the column gates recovers what the strict form dropped SILENTLY on
# every date: on 29.08.2026, 134 фаза rows over 10 work centers, of which
# A28910 (Abdukarimov Sanjar) and A14310 (Muxriddin aka) are named by a
# brigadir's own catalog — so those positions read ПЛАН 0 / ФАКТ 0 on a page
# whose own file plainly held them, exactly as F00000033 did before v4.12.0.
_WC_RE  = re.compile(r"^[A-Za-z]\d{4}[A-Za-z0-9]*$")   # work center, by column
_WC4_RE = re.compile(r"^[A-Za-z]\d{4}$")               # shape-only, for _classify
_ERR_RE = re.compile(r"^0x[0-9A-Fa-f]{1,2}$")  # pyxlsb renders a formula error as its code ('0x17' = #REF!)


def _str(v) -> str:
    """Cell's string form, robust to SAP exports storing numbers as text."""
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def _to_date(v) -> date | None:
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    if isinstance(v, str):
        for fmt in ("%d.%m.%Y", "%Y-%m-%d", "%d/%m/%Y"):
            try:
                return datetime.strptime(v.strip(), fmt).date()
            except ValueError:
                continue
    return None


def _clock(v) -> str:
    """A cell's clock time as «HH:MM», "" when it holds none."""
    if isinstance(v, datetime):
        return v.strftime("%H:%M")
    if isinstance(v, time):
        return v.strftime("%H:%M")
    if isinstance(v, float) and 0 <= v < 1:          # an Excel day fraction
        m = int(round(v * 24 * 60)) % (24 * 60)
        return f"{m // 60:02d}:{m % 60:02d}"
    if isinstance(v, str):
        m = re.match(r"^\s*(\d{1,2}):(\d{2})", v)
        if m and int(m.group(1)) < 24:
            return f"{int(m.group(1)):02d}:{m.group(2)}"
    return ""


def _num(v) -> float:
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        try:
            return float(v.replace(",", ".").strip())
        except ValueError:
            return 0.0
    return 0.0


def _get(row, idx):
    return row[idx - 1] if len(row) >= idx else None


def _classify(ws) -> str | None:
    """'faza' | 'zaga' | None — by sheet name, then content. Only фаза carries
    work-center codes (letter+4 digits); a sheet with SAP/material codes but no
    work centers is заголовок. Type/position independent."""
    title = (ws.title or "").lower()
    if "фаза" in title or "faza" in title:
        return "faza"
    if "заголов" in title or "zaga" in title:
        return "zaga"
    sap_seen = False
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i > 200:
            break
        for cell in row:
            s = _str(cell)
            if not s:
                continue
            if _WC4_RE.match(s):
                return "faza"
            if _SAP_RE.match(s):
                sap_seen = True
    return "zaga" if sap_seen else None


def _best_sheet(wb, kind: str):
    key = "фаза" if kind == "faza" else "заголов"
    for ws in wb.worksheets:
        if key in (ws.title or "").lower():
            return ws
    return wb.worksheets[0]


def _extract_faza(ws, target_date: date | None, own_wcs: set[str]) -> dict:
    """Raw operation rows (SKU resolved later by the caller via the order map)."""
    raw: list[dict] = []
    dates: set[date] = set()
    seen = 0
    for row in ws.iter_rows(values_only=True):
        wc = _str(_get(row, FZ_WC))
        if not _WC_RE.match(wc):            # skips header + non-operation rows
            continue
        order = _str(_get(row, FZ_ORDER))
        if not order:
            continue
        d = _to_date(_get(row, FZ_DATE))
        if d is not None:
            dates.add(d)
        seen += 1
        if target_date is not None and d != target_date:
            continue
        if own_wcs and wc not in own_wcs:
            continue
        plan, conf = _num(_get(row, FZ_PLAN)), _num(_get(row, FZ_CONF))
        unit = _str(_get(row, FZ_UNIT))
        if unit.lower().rstrip(".") in GRAM_UNITS:      # grams → kg (GRAM_TO_KG)
            plan, conf, unit = gram_to_kg(plan), gram_to_kg(conf), GRAM_TO_KG
        raw.append({
            "order": order,
            "op": _str(_get(row, FZ_OP)),
            "wc": wc,
            "name": _str(_get(row, FZ_NAME)),
            "plan": plan,
            "status": _str(_get(row, FZ_STATUS)),
            "date": d.isoformat() if d else "",
            "conf": conf,
            "unit": unit,
        })
    return {"raw": raw, "dates": sorted(dates), "seen": seen}


def _extract_zaga(ws, catalog_skus: set[str]) -> dict:
    """order→SKU map (ALL orders, for the join) + order→«Поставлено» map (drives
    «Факт», = the Excel «План пост» VLOOKUP) + order→«БазисСрокКонца» map (WHICH
    DAY that «Поставлено» counts on — `pp_calc.deliv_for_day`) + display rows
    (catalog SKUs).

    Deliberately NOT date-filtered, unlike `_extract_faza`. The заголовок is the
    order→SKU dictionary the фаза is joined THROUGH, so cutting it to one day
    would leave every order due another day resolving to no SKU at all — which
    drops its ПЛАН as well as its delivery. The day question is asked of the
    `order_due` map one level up, and of the DELIVERY alone.
    """
    order_sku: dict[str, str] = {}
    order_deliv: dict[str, float] = {}
    order_due: dict[str, object] = {}
    rows: list[list] = []
    seen = 0
    order_made: dict[str, str] = {}
    due_col = ZG_DATE
    due_found = False
    made_col = None
    for row in ws.iter_rows(values_only=True):
        sku = _str(_get(row, ZG_SKU))
        if not _SAP_RE.match(sku):          # skips header + blank rows
            if seen == 0:
                for i, cell in enumerate(row or (), start=1):
                    h = _str(cell).lower()
                    if not due_found and "срок" in h and any(k in h for k in _ZG_DUE_HEADS):
                        due_col, due_found = i, True
                    if made_col is None and any(k in h for k in _ZG_MADE_HEADS):
                        made_col = i
            continue
        due = None if sku in OP_DAY_SKUS else _to_date(_get(row, due_col))
        order = _str(_get(row, ZG_ORDER))
        if order:
            order_sku[order] = sku
            # «ПоставлКол-во» (col F) — what Excel's «План пост» (col M) looks up.
            order_deliv[order] = _num(_get(row, ZG_DELIV))
            # «БазисСрокКонца» (col J) — the day that delivery belongs to.
            order_due[order] = due
            made = _clock(_get(row, made_col)) if made_col else ""
            if made:
                order_made[order] = made
        seen += 1
        if catalog_skus and sku not in catalog_skus:
            continue
        rows.append([
            order, sku, _str(_get(row, ZG_PLANT)), _num(_get(row, ZG_ORDQTY)),
            _num(_get(row, ZG_DELIV)), _num(_get(row, ZG_CONF)),
            (due.isoformat() if due else ""),
            _str(_get(row, ZG_NAME)), _str(_get(row, ZG_STATUS)),
            order_made.get(order, ""),
        ])
    return {"order_sku": order_sku, "order_deliv": order_deliv,
            "order_due": order_due, "order_made": order_made,
            "columns": ZAGA_COLUMNS, "rows": rows,
            "seen": seen}


# catalog sheet ("Sheet1 …"): main table A=SKU B=name C=labor D=WC; staffing
# block M=work center, S=capacity, W=штатка (columns 13 / 19 / 23).
CAT_SKU, CAT_NAME, CAT_LABOR, CAT_WC = 1, 2, 3, 4
CAT_WCM, CAT_CAP, CAT_SHT = 13, 19, 23

# The «Группа» column (2026-09-14, services/wc_group.py) has no fixed place on
# the form: brigadirs add it wherever there is room, so it is found by its
# HEADER text in the header row rather than by position. The fixed columns are
# skipped so a caption that happens to mention a group can never hijack the SKU,
# Команда or staffing block.
_GROUP_HEADS = ("групп", "guruh", "group")
_FIXED_COLS = {CAT_SKU, CAT_NAME, CAT_LABOR, CAT_WC, CAT_WCM, CAT_CAP, CAT_SHT}


def _group_column(header_row) -> int | None:
    """1-based index of the «Группа» column in the header row, or None."""
    for i, c in enumerate(header_row or (), start=1):
        if i in _FIXED_COLS:
            continue
        s = _str(c).lower()
        if s and any(k in s for k in _GROUP_HEADS):
            return i
    return None


def _pick_catalog_sheet(wb, sheet_name: str | None):
    if sheet_name:
        for ws in wb.worksheets:
            if ws.title.strip().lower() == sheet_name.strip().lower():
                return ws
    # else: first sheet that looks like a dashboard (header row mentions Трудоёмкость)
    for ws in wb.worksheets:
        for i, row in enumerate(ws.iter_rows(values_only=True)):
            if i > 4:
                break
            if any("трудо" in _str(c).lower() for c in row):
                return ws
    return None


def _is_xlsb(content: bytes) -> bool:
    """True for a binary .xlsb workbook. Both .xlsx and .xlsb are ZIP containers,
    but only .xlsb carries ``xl/workbook.bin`` — and openpyxl can't read .xlsb, so
    those uploads are routed to pyxlsb instead."""
    import zipfile
    try:
        with zipfile.ZipFile(BytesIO(content)) as z:
            return "xl/workbook.bin" in z.namelist()
    except zipfile.BadZipFile:
        return False


def _xlsb_val(v):
    """Normalise a pyxlsb cell value: pyxlsb renders a formula error as its code
    ('0x17' = #REF!). Blank those out so an error cell can't be mistaken for a SKU
    or name — matching how openpyxl surfaces errors as empty in data_only mode."""
    if isinstance(v, str) and _ERR_RE.match(v):
        return None
    return v


def _pick_xlsb_sheet(wb, sheet_name: str | None):
    """.xlsb twin of _pick_catalog_sheet: exact title match if given, else the
    first sheet whose header row mentions «Трудоёмкость»."""
    if sheet_name:
        for n in wb.sheets:
            if n.strip().lower() == sheet_name.strip().lower():
                return n
    for n in wb.sheets:
        with wb.get_sheet(n) as sheet:
            for i, r in enumerate(sheet.rows()):
                if i > 4:
                    break
                if any("трудо" in _str(_xlsb_val(c.v)).lower() for c in r):
                    return n
    return None


def _xlsb_catalog_rows(content: bytes, sheet_name: str | None) -> tuple[str | None, list]:
    """Read the catalog sheet of an .xlsb upload with pyxlsb, returning dense,
    0-based value rows so the shared parsing sees the same shape openpyxl's
    ``iter_rows(values_only=True)`` yields for .xlsx (pyxlsb skips blank cells, so
    each row is rebuilt by column index)."""
    from pyxlsb import open_workbook  # lazy — only .xlsb uploads need it
    with open_workbook(BytesIO(content)) as wb:
        title = _pick_xlsb_sheet(wb, sheet_name)
        if title is None:
            return None, []
        rows: list = []
        with wb.get_sheet(title) as sheet:
            for r in sheet.rows():
                if not r:
                    rows.append(())
                    continue
                dense = [None] * (max(c.c for c in r) + 1)
                for cell in r:
                    dense[cell.c] = _xlsb_val(cell.v)
                rows.append(dense)
        return title, rows


def _catalog_rows(content: bytes, sheet_name: str | None) -> tuple[str | None, list]:
    """Pick the catalog sheet and return ``(title, rows)`` from either an .xlsx
    (openpyxl) or .xlsb (pyxlsb) upload — dense, 0-based value rows either way."""
    if _is_xlsb(content):
        return _xlsb_catalog_rows(content, sheet_name)
    import openpyxl  # lazy — heavy import
    wb = openpyxl.load_workbook(BytesIO(content), data_only=True, read_only=True)
    try:
        ws = _pick_catalog_sheet(wb, sheet_name)
        if ws is None:
            return None, []
        return ws.title, list(ws.iter_rows(values_only=True))
    finally:
        wb.close()


def parse_catalog_workbook(content: bytes, sheet_name: str | None = None) -> dict:
    """Parse a brigadir's catalog from a 'Sheet1 …' dashboard sheet:
    products (SKU, name, labor, work center) + work centers (штатка, capacity).
    Reads .xlsx and .xlsb uploads.

    **A line with NO SAP code is still a product.** The real form carries several
    (dough mixes, «Донат», «пирог с творогом» …) — the brigadir works to them and
    they belong on the page, so only the code is missing, not the row. A '0' in
    the code cell is read the same way: it is what a failed lookup leaves behind,
    never a code, and the row is then judged on its content like any other
    code-less one.

    A row is a product when it carries a SAP code, or — code-less — a name PLUS
    something to work with (a трудоёмкость or a Команда). A spacer, a caption or
    a stray note has neither, and 5 such rows in a row end the table."""
    title, rows = _catalog_rows(content, sheet_name)
    if title is None:
        return {"products": [], "work_centers": [], "sheet": None,
                "has_group_column": False}

    # header row = the one mentioning Трудоёмкость; data starts after it
    header_i = 0
    for i, row in enumerate(rows[:6]):
        if any("трудо" in _str(c).lower() for c in row):
            header_i = i
            break
    # Raw text only: whether it is a valid letter is the importer's decision
    # (wc_group.norm_group) — it has to name the offending row, and a parser
    # that dropped it could not. Two lines of one SKU may carry two letters
    # (2026-09-18): a group belongs to the LINE, so nothing here compares them.
    grp_col = _group_column(rows[header_i]) if rows else None

    products = []
    order = 0
    blanks = 0
    for row in rows[header_i + 1:]:
        # The codes are typed by hand, and a Cyrillic А in «А1432» is a
        # different string from the Latin one the SAP file writes. An import
        # re-creates every line, so without this each re-import would bring the
        # Cyrillic spelling straight back (services/latin_code.py).
        sku = latin_code(_str(_get(row, CAT_SKU)))
        name = _str(_get(row, CAT_NAME))
        labor = _get(row, CAT_LABOR)
        wc = latin_code(_str(_get(row, CAT_WC)))
        has_labor = isinstance(labor, (int, float))
        if sku == "0":                      # a failed lookup, not a code
            sku = ""
        if not sku and not (name and (has_labor or wc)):
            blanks += 1
            if blanks > 4:
                break
            continue
        blanks = 0
        products.append({
            "sap_code": sku,
            "name": name,
            "work_center": wc,
            "labor_time": (_num(labor) if has_labor else None),
            "sort_order": order,
            "wc_group": ((_str(_get(row, grp_col)) or None) if grp_col else None),
        })
        order += 1

    # staffing block — work centers may be listed more than once; keep the
    # first occurrence that carries a real штатка.
    wc_by_code: dict[str, dict] = {}
    so = 0
    for row in rows:
        # Latin BEFORE the shape test: _WC_RE reads Latin letters only, so a
        # work centre typed with a Cyrillic twin was silently left off the
        # register rather than registered under its real code.
        code = latin_code(_str(_get(row, CAT_WCM)))
        if not _WC_RE.match(code):
            continue
        cap = _get(row, CAT_CAP)
        sht = _get(row, CAT_SHT)
        entry = {
            "code": code,
            "shtatka": int(_num(sht)) if isinstance(sht, (int, float)) else 0,
            "capacity": (_num(cap) if isinstance(cap, (int, float)) else None),
            "sort_order": so,
        }
        prev = wc_by_code.get(code)
        if prev is None or (prev["shtatka"] == 0 and entry["shtatka"] > 0):
            if prev is None:
                so += 1
            else:
                entry["sort_order"] = prev["sort_order"]
            wc_by_code[code] = entry

    work_centers = sorted(wc_by_code.values(), key=lambda x: x["sort_order"])
    # `has_group_column` is what makes a blank group cell mean «no group» rather
    # than «the sheet does not say» — see production.import_catalog.
    return {"products": products, "work_centers": work_centers, "sheet": title,
            "has_group_column": grp_col is not None}


def read_workbook_slices(content: bytes, target_date: date | None,
                         own_wcs: set[str], catalog_skus: set[str],
                         force_type: str | None = None) -> dict:
    """Read an uploaded workbook once; return whichever of faza/zaga it holds.

    faza → {"raw": [op dicts], "dates": [...]}  (SKU resolved by the caller)
    zaga → {"order_sku": {...}, "order_deliv": {...}, "order_due": {...},
            "rows": [...], "columns": [...]}
    force_type ('faza'|'zaga') skips auto-detection."""
    import openpyxl  # lazy — heavy import

    wb = openpyxl.load_workbook(BytesIO(content), data_only=True, read_only=True)
    out: dict = {"faza": None, "zaga": None}
    try:
        if force_type == "faza":
            out["faza"] = _extract_faza(_best_sheet(wb, "faza"), target_date, own_wcs)
        elif force_type == "zaga":
            out["zaga"] = _extract_zaga(_best_sheet(wb, "zaga"), catalog_skus)
        else:
            for ws in wb.worksheets:
                kind = _classify(ws)
                if kind == "faza" and out["faza"] is None:
                    out["faza"] = _extract_faza(ws, target_date, own_wcs)
                elif kind == "zaga" and out["zaga"] is None:
                    out["zaga"] = _extract_zaga(ws, catalog_skus)
    finally:
        wb.close()
    return out
