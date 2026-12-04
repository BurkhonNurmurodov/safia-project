"""«Brak» — reading one row of the defect sheet. Pure: no database, no network.

The quality department's «Отчет по браку» workbook is filled by a Telegram
form, one row per written-off product. People type into it, so every field is
folded before it is stored (`services/brak_sync.py`) — and the folding lives
here, where it can be tested without a sheet:

- the columns are found by their HEADER text, never by letter;
- a number may arrive as a number or as «21908,2» / «13 123 212,56»;
- a spreadsheet error («#N/A», «#VALUE!») is an empty cell;
- the form's cause category, the decision taken and the unit are folded onto
  one spelling each (`norm_category`, `norm_decision`, `norm_unit`);
- a quantity far above what the product usually loses in one record is MARKED,
  never corrected (`mark_unusual`): «6219 кг» of eclairs where a record is
  usually two kilograms is most often «6,219» with its comma lost, and a wrong
  guess in either direction would be the platform inventing a number.
"""
from __future__ import annotations

import re
from datetime import date, timedelta
from statistics import median
from typing import Any, Optional

# A record whose quantity is this many times the product's usual one is
# «unusual». The usual quantity is the MEDIAN over every record of the same
# product and unit, and is only stated once there are enough of them.
UNUSUAL_FACTOR = 100
USUAL_MIN_RECORDS = 5

# The decision taken, folded to these keys (the page words them).
DECISIONS = ("utilize", "canteen", "staff_give", "staff_sell", "approved", "sale", "restore", "other", "none")
PAID = ("company", "employee", "none")

_EPOCH = date(1899, 12, 30)
_DMY = re.compile(r"^\s*(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?")
_YMD = re.compile(r"^\s*(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?")
_WS = re.compile(r"\s+")


def fold(s: Any) -> str:
    """A header, folded: «Ед/изм» == «едизм», «Сап Код» == «САП код»."""
    return re.sub(r"[\s.\-_/]+", "", str(s or "")).lower().replace("ё", "е")


# field → (exact folded headers, tokens a folded header may merely contain)
_COLUMNS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "stamp":       (("дата",), ()),
    "first":       (("имя",), ()),
    "last":        (("фамиля", "фамилия"), ()),
    "direction":   (("направление",), ()),
    "branch":      (("филиал",), ()),
    "cell":        (("ячейка",), ()),
    "brigadir":    (("бригадир",), ()),
    "product":     (("продукт",), ()),
    "batch_no":    (("номерпартии",), ()),
    "unit":        (("едизм", "едиизм"), ()),
    "price":       (("цена(сум)", "цена"), ()),
    "qty":         (("количествобрака",), ()),
    "made_on":     (("датапроизводства",), ()),
    "best_before": (("срокгодностидо", "срокгодности"), ()),
    "reason":      (("причинабрака",), ()),
    "category":    (("категориябрака",), ()),
    "batch_qty":   (("количествопартии",), ()),
    "guilty":      ((), ("виновный",)),
    "decision":    (("принятоерешение",), ()),
    "sap":         (("сапкод",), ()),
    "ext_id":      (("id",), ()),
    "real_price":  (("реальныецены", "реальнаяцена"), ()),
    "cost":        (("реальнаястоимость",), ()),
    "paid":        (("whopaid",), ()),
}
REQUIRED = ("stamp", "product", "qty")


def find_columns(header: list[Any]) -> dict[str, int]:
    """Each field's column (0-based), by the header row. The FIRST column that
    carries a field's header wins: the sheet repeats «САП код» far to the right
    as a lookup, and the form's own column is the left one."""
    folded = [fold(h) for h in header]
    out: dict[str, int] = {}
    for field, (exact, tokens) in _COLUMNS.items():
        for i, h in enumerate(folded):
            if h and (h in exact or any(t in h for t in tokens)):
                out[field] = i
                break
    return out


def clean(v: Any) -> str:
    """A cell as text: trimmed, inner whitespace collapsed, a spreadsheet
    error or a lone dash as nothing."""
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = _WS.sub(" ", str(v)).strip()
    if not s or s.startswith("#") or s in ("-", "—"):
        return ""
    return s


def parse_num(v: Any) -> Optional[float]:
    """«21908,2», «13 123 212,56», 9500, 0.499 → a float; anything else None."""
    if v is None or v == "" or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        f = float(v)
        return f if f == f and abs(f) != float("inf") else None
    s = str(v).replace("\xa0", "").replace(" ", "").replace(",", ".")
    try:
        f = float(s)
    except ValueError:
        return None
    return f if f == f and abs(f) != float("inf") else None


def _hms(h: Optional[str], m: Optional[str], s: Optional[str]) -> Optional[int]:
    if h is None or m is None:
        return None
    hh, mm, ss = int(h), int(m), int(s or 0)
    if hh > 23 or mm > 59 or ss > 59:
        return None
    return hh * 3600 + mm * 60 + ss


def parse_stamp(v: Any) -> tuple[Optional[date], Optional[int]]:
    """When the record was filed: its day and the seconds after midnight
    (None when the cell carries a date alone). A date-time serial, or
    «15.09.2025 16:17:55», or an ISO text."""
    if v is None or v == "" or isinstance(v, bool):
        return None, None
    if isinstance(v, (int, float)):
        f = float(v)
        n = int(f)
        if not 20_000 < n < 80_000:
            return None, None
        frac = f - n
        secs = min(86_399, int(round(frac * 86_400))) if frac > 0 else None
        return _EPOCH + timedelta(days=n), secs
    s = str(v)
    m = _DMY.match(s)
    if m:
        y = int(m.group(3))
        if y < 100:
            y += 2000
        try:
            return date(y, int(m.group(2)), int(m.group(1))), _hms(m.group(4), m.group(5), m.group(6))
        except ValueError:
            return None, None
    m = _YMD.match(s)
    if m:
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3))), _hms(m.group(4), m.group(5), m.group(6))
        except ValueError:
            return None, None
    return None, None


def parse_day(v: Any) -> Optional[date]:
    return parse_stamp(v)[0]


_UNIT_TWINS = str.maketrans({"c": "с", "e": "е", "t": "т", "k": "к"})   # Latin look-alikes typed into «сет», «кг»
_UNITS = {"шт", "кг", "л", "г", "кусок", "сет", "пачка", "ведро", "порции", "порция", "мл", "уп"}


def norm_unit(v: Any) -> str:
    """«ШТ» / «шт » → «шт»; a number typed into the unit column is no unit."""
    s = clean(v).lower().rstrip(".")
    if not s or parse_num(s) is not None:
        return ""
    t = s.translate(_UNIT_TWINS)
    return t if t in _UNITS else s


# The form's cause picklist, one spelling each. A value outside it is kept as
# typed (lower-cased) — the page folds the rare ones into «the rest».
_CATEGORY_STARTS: tuple[tuple[str, str], ...] = (
    ("исг", "исг"), ("истек срок", "исг"),
    ("инородн", "инородный предмет"),
    ("тех карт", "техкарта"), ("техкарт", "техкарта"),
    ("производственный брак", "производственный брак"),
    ("повред", "повредили"), ("урон", "уронили"),
    ("остатк", "остатки"), ("обрезк", "обрезки"),
    ("испорч", "испорченное"), ("дегустац", "дегустация"),
    ("транспортиров", "транспортировка"), ("сырь", "сырье"),
    ("разработ", "разработка"), ("без маркиров", "без маркировки"),
    ("хранен", "хранение"),
)


def norm_category(v: Any) -> str:
    s = clean(v).lower().replace("ё", "е")
    if not s:
        return ""
    for start, key in _CATEGORY_STARTS:
        if s.startswith(start):
            return key
    return s[:60]


def norm_decision(v: Any) -> str:
    """The decision typed on the form → one of `DECISIONS`. The form offers six
    answers and people have typed forty spellings around them; the ORDER of the
    checks is the rule («с одобрением отдали на продажу (к чаю или
    переработка)» went to the canteen, whatever it was approved for)."""
    s = clean(v).lower().replace("ё", "е")
    if not s:
        return "none"
    if "утилиз" in s:
        return "utilize"
    if "реставр" in s:
        return "restore"
    if "персонал" in s:
        return "staff_sell" if "продаж" in s else "staff_give"
    if "столов" in s or "к чаю" in s or "переработ" in s:
        return "canteen"
    if "продаж" in s or "торгов" in s or "розниц" in s:
        return "sale"
    if "использован" in s or "одобрен" in s:
        return "approved"
    return "other"


def norm_paid(v: Any) -> str:
    s = clean(v).lower()
    if s in ("company", "компания"):
        return "company"
    if s in ("employee", "сотрудник"):
        return "employee"
    return "none"


def mark_unusual(rows: list[dict]) -> int:
    """Set `usual_qty` and `unusual` on every row, in place; returns how many
    are unusual. The usual quantity of a product (in one unit) is the median of
    its records' quantities, stated only from `USUAL_MIN_RECORDS` records on."""
    groups: dict[tuple[str, str], list[float]] = {}
    for r in rows:
        q = r.get("qty")
        if q is not None and q > 0:
            groups.setdefault((r.get("product") or "", r.get("unit") or ""), []).append(q)
    usual = {k: median(v) for k, v in groups.items() if len(v) >= USUAL_MIN_RECORDS}
    n = 0
    for r in rows:
        u = usual.get((r.get("product") or "", r.get("unit") or ""))
        q = r.get("qty")
        r["usual_qty"] = u
        r["unusual"] = bool(u and u > 0 and q is not None and q >= UNUSUAL_FACTOR * u)
        n += r["unusual"]
    return n
