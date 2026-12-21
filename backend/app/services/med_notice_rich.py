"""«Tibbiy ko'rik» shift-start notices as Rich-HTML bodies (sendRichMessage),
and the plain HTML they degrade to (docs/med-check.md, «The shift-start
notices»).

Pure: handed `med_notice.leader_payload` / `unit_payload`, it computes
nothing — the groups, the days and the order are the payload's.

The message is the list for the gate at the start of the shift: grouped by
what to do TODAY, the most urgent first —

  🔴 no valid check            → take off the line, send to the clinic;
  🟠 last day to go has passed → goes today (the check still runs);
  🟡 last day within 5 days    → goes in the next few days;

then the two counts nobody can act on by name here (waiting for a result, no
date in Verifix), and where the list lives. A leader's message names every
worker; a brigadir's tallies each cell, names the 🔴 and 🟠 workers only and
leaves the 🟡 names with the leaders — six cells of names would run to 40 rows.

Three columns and short names, as in the day digest: it is read on a phone.
"""
from __future__ import annotations

from collections import Counter
from datetime import date
from html import escape

from app.services.leader_unit_rich import short_person
from app.translit import transliterate

ICON = {"red": "🔴", "late": "🟠", "soon": "🟡"}

# More than this many names in one group and the rest are a «+ N more» line:
# a message stays readable and inside what Telegram takes.
CAP = 15

_MONTHS = {
    "uz": ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust",
           "sentabr", "oktabr", "noyabr", "dekabr"],
    "uz_cyrl": ["январ", "феврал", "март", "апрел", "май", "июн", "июл", "август",
                "сентабр", "октабр", "ноябр", "декабр"],
    "ru": ["января", "февраля", "марта", "апреля", "мая", "июня", "июля",
           "августа", "сентября", "октября", "ноября", "декабря"],
    "en": ["January", "February", "March", "April", "May", "June", "July",
           "August", "September", "October", "November", "December"],
}
_SHORT = {
    "uz": ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
    "uz_cyrl": ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
    "ru": ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
    "en": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
}
_WEEKDAYS = {
    "uz": ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"],
    "uz_cyrl": ["Душанба", "Сешанба", "Чоршанба", "Пайшанба", "Жума", "Шанба", "Якшанба"],
    "ru": ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"],
    "en": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
}

L = {
    "uz": {
        "title": "Tibbiy ko'rik — {n} xodim",
        "cell": "Yacheyka", "cells": "Yacheykalar", "unit": "Brigada",
        "shift_row": "Smena", "shift": "{n}-smena",
        "red": "Liniyadan chiqarib, klinikaga",
        "late": "Muddat o'tdi — bugun borsin",
        "soon": "{d} kun ichida borsin",
        "th_worker": "Xodim", "th_ended": "Ko'rik tugagan", "th_ago": "O'tdi",
        "th_ends": "Ko'rik tugaydi", "th_left": "Qoldi", "th_last": "Oxirgi kun",
        "th_cell": "Yacheyka", "th_cell_leader": "Yacheyka · lider",
        "by_cell": "Yacheykalar bo'yicha", "total": "Jami", "today": "bugun",
        "more": "+ yana {n} xodim",
        "waiting": "⏳ Natija kutilmoqda: {n} xodim",
        "nodate": "Verifix'da sanasi yo'q: {n} xodim",
        "soon_line": "🟡 {n} xodim {d} kun ichida borishi kerak — ro'yxati liderlarda.",
        "quote": "Klinikaga borgan xodimni ilovada «Klinikaga bordi» deb belgilang — u ro'yxatdan chiqadi.",
        "btn": "Ro'yxatni ochish",
    },
    "uz_cyrl": {
        "title": "Тиббий кўрик — {n} ходим",
        "cell": "Ячейка", "cells": "Ячейкалар", "unit": "Бригада",
        "shift_row": "Смена", "shift": "{n}-смена",
        "red": "Линиядан чиқариб, клиникага",
        "late": "Муддат ўтди — бугун борсин",
        "soon": "{d} кун ичида борсин",
        "th_worker": "Ходим", "th_ended": "Кўрик тугаган", "th_ago": "Ўтди",
        "th_ends": "Кўрик тугайди", "th_left": "Қолди", "th_last": "Охирги кун",
        "th_cell": "Ячейка", "th_cell_leader": "Ячейка · лидер",
        "by_cell": "Ячейкалар бўйича", "total": "Жами", "today": "бугун",
        "more": "+ яна {n} ходим",
        "waiting": "⏳ Натижа кутилмоқда: {n} ходим",
        "nodate": "Verifix'да санаси йўқ: {n} ходим",
        "soon_line": "🟡 {n} ходим {d} кун ичида бориши керак — рўйхати лидерларда.",
        "quote": "Клиникага борган ходимни иловада «Клиникага борди» деб белгиланг — у рўйхатдан чиқади.",
        "btn": "Рўйхатни очиш",
    },
    "ru": {
        "title": "Медосмотр — {n} сотр.",
        "cell": "Ячейка", "cells": "Ячейки", "unit": "Бригада",
        "shift_row": "Смена", "shift": "{n}-я смена",
        "red": "Снять с линии, отправить в клинику",
        "late": "Срок прошёл — пусть идёт сегодня",
        "soon": "Пройти в ближайшие {d} дн.",
        "th_worker": "Сотрудник", "th_ended": "Истёк", "th_ago": "Прошло",
        "th_ends": "Действует до", "th_left": "Осталось", "th_last": "Последний день",
        "th_cell": "Ячейка", "th_cell_leader": "Ячейка · лидер",
        "by_cell": "По ячейкам", "total": "Итого", "today": "сегодня",
        "more": "+ ещё {n} сотр.",
        "waiting": "⏳ Ждут результата: {n} сотр.",
        "nodate": "Нет даты в Verifix: {n} сотр.",
        "soon_line": "🟡 {n} сотр. должны пройти в ближайшие {d} дн. — список у лидеров.",
        "quote": "Когда сотрудник сходил в клинику, отметьте в приложении «Был в клинике» — он уйдёт из списка.",
        "btn": "Открыть список",
    },
    "en": {
        "title": "Medical check — {n} workers",
        "cell": "Cell", "cells": "Cells", "unit": "Unit",
        "shift_row": "Shift", "shift": "shift {n}",
        "red": "Take off the line, send to the clinic",
        "late": "Deadline passed — go today",
        "soon": "Go within {d} days",
        "th_worker": "Worker", "th_ended": "Expired", "th_ago": "Ago",
        "th_ends": "Valid until", "th_left": "Left", "th_last": "Last day",
        "th_cell": "Cell", "th_cell_leader": "Cell · leader",
        "by_cell": "By cell", "total": "Total", "today": "today",
        "more": "+ {n} more",
        "waiting": "⏳ Awaiting result: {n}",
        "nodate": "No date in Verifix: {n}",
        "soon_line": "🟡 {n} workers must go within {d} days — the leaders have the names.",
        "quote": "Once a worker has been to the clinic, mark «Went to the clinic» in the app — they leave the list.",
        "btn": "Open the list",
    },
}


def t_of(lang: str) -> dict:
    return L.get(lang) or L["uz"]


def _esc(v) -> str:
    """Element content only; Uzbek apostrophes stay literal (the
    `leader_unit_rich._esc` rule)."""
    return escape(str(v), quote=False)


def days(n: int, lang: str) -> str:
    n = abs(int(n))
    if lang == "ru":
        return f"{n} дн."
    if lang == "en":
        return f"{n} day" if n == 1 else f"{n} days"
    return f"{n} кун" if lang == "uz_cyrl" else f"{n} kun"


def short_date(iso: str | None, lang: str) -> str:
    if not iso:
        return "—"
    d = date.fromisoformat(iso)
    m = (_SHORT.get(lang) or _SHORT["uz"])[d.month - 1]
    return f"{m} {d.day}" if lang == "en" else f"{d.day} {m}"


def day_line(iso: str, shift, lang: str) -> str:
    """«Seshanba, 22 dekabr · 1-smena» — the day the list is for."""
    t = t_of(lang)
    d = date.fromisoformat(iso)
    wd = (_WEEKDAYS.get(lang) or _WEEKDAYS["uz"])[d.weekday()]
    m = (_MONTHS.get(lang) or _MONTHS["uz"])[d.month - 1]
    out = f"{wd}, {m} {d.day}" if lang == "en" else f"{wd}, {d.day} {m}"
    if shift is not None:
        out += f" · {t['shift'].format(n=shift)}"
    return out


def names(people, lang: str) -> dict[str, str]:
    """Stored name → how this message prints it: the script first, then the
    short form («R. Iqbol»); two people who would collapse onto one short form
    keep surname and first name in full (the `leader_unit_rich._display`
    rule)."""
    people = {str(p or "") for p in people}
    full = {n: (transliterate(n, lang) or n) for n in people}
    short = {n: (short_person(v) or v) for n, v in full.items()}
    clash = Counter(short.values())
    return {n: (short[n] if clash[short[n]] < 2 else " ".join(full[n].split()[:2]))
            for n in people}


def worst(p: dict) -> str | None:
    for k in ("red", "late", "soon"):
        if p["count"][k]:
            return k
    return None


def _code(code) -> str:
    return f"<code>{_esc(code)}</code>" if code else ""


def _head(p: dict, t: dict) -> str:
    n = p["count"]["red"] + p["count"]["late"] + p["count"]["soon"]
    return f"<h3>{ICON[worst(p)]} {_esc(t['title'].format(n=n))}</h3>"


def _facts(rows: list[tuple[str, str]]) -> str:
    return ("<table bordered striped>\n"
            + "\n".join(f'<tr><td>{k}</td><td align="right">{v}</td></tr>' for k, v in rows)
            + "\n</table>")


def _table(head: list[tuple[str, str]], rows: list[list[str]]) -> str:
    th = "".join(f'<th align="{a}">{_esc(x)}</th>' for x, a in head)
    trs = []
    for r in rows:
        trs.append("<tr>" + "".join(f'<td align="{a}">{v}</td>'
                                    for v, (_, a) in zip(r, head)) + "</tr>")
    return "<table bordered striped>\n<tr>" + th + "</tr>\n" + "\n".join(trs) + "\n</table>"


def _who(r: dict, shown: dict, with_cell: bool) -> str:
    s = ("⏳ " if r.get("waiting") else "") + _esc(shown.get(r["name"], r["name"]))
    if with_cell and r.get("cell"):
        s += f" {_code(r['cell'])}"
    return s


def _group_rows(key: str, rows: list[dict], shown: dict, lang: str, *,
                with_cell: bool, cell_col: bool) -> tuple[list, list]:
    """(the table head, its rows) of one group."""
    t = t_of(lang)
    if key == "red":
        third = (t["th_ago"], lambda r: f"<b>{_esc(days(r['ago'], lang))}</b>")
        second = (t["th_ended"], lambda r: _esc(short_date(r["exp"], lang)))
    elif key == "late":
        third = (t["th_left"], lambda r: f"<b>{_esc(days(r['left'], lang))}</b>")
        second = (t["th_ends"], lambda r: _esc(short_date(r["exp"], lang)))
    else:
        third = (t["th_left"], lambda r: f"<b>{_esc(t['today'] if r['left'] == 0 else days(r['left'], lang))}</b>")
        second = (t["th_last"], lambda r: _esc(short_date(r["go"], lang)))
    if cell_col:
        second = (t["th_cell"], lambda r: _code(r.get("cell")) or "—")
    head = [(t["th_worker"], "left"), (second[0], "left"), (third[0], "right")]
    out = [[_who(r, shown, with_cell and not cell_col), second[1](r), third[1](r)]
           for r in rows[:CAP]]
    return head, out


def _group(key: str, p: dict, shown: dict, lang: str, *, with_cell: bool,
           cell_col: bool = False) -> list[str]:
    t = t_of(lang)
    rows = p[key]
    if not rows:
        return []
    title = t[key].format(d=p.get("warn_days", 5))
    head, trs = _group_rows(key, rows, shown, lang, with_cell=with_cell, cell_col=cell_col)
    parts = [f"<h4>{ICON[key]} {_esc(title)} · {len(rows)}</h4>", _table(head, trs)]
    if len(rows) > CAP:
        parts.append(f"<p>{_esc(t['more'].format(n=len(rows) - CAP))}</p>")
    return parts


def _tail(p: dict, t: dict, *, quote: bool) -> list[str]:
    parts = []
    if p.get("waiting"):
        parts.append(f"<p>{_esc(t['waiting'].format(n=p['waiting']))}</p>")
    if p.get("nodate"):
        parts.append(f"<p>{_esc(t['nodate'].format(n=p['nodate']))}</p>")
    if quote:
        parts.append(f"<blockquote>{_esc(t['quote'])}</blockquote>")
    return parts


def leader_body(p: dict, lang: str = "uz") -> str:
    """A leader's list: every worker of their cells who is due, by group."""
    t = t_of(lang)
    people = [r["name"] for k in ("red", "late", "soon") for r in p[k]]
    shown = names(people, lang)
    codes = " ".join(_code(c["code"]) for c in p["cells"])
    many = len(p["cells"]) > 1
    parts = [_head(p, t), _facts([
        (f"🏭 {_esc(t['cells'] if many else t['cell'])}", f"<b>{codes}</b>"),
        (f"📅 {_esc(t['shift_row'])}", _esc(day_line(p["date"], p.get("shift"), lang))),
    ])]
    for key in ("red", "late", "soon"):
        parts += _group(key, p, shown, lang, with_cell=many)
    parts += _tail(p, t, quote=True)
    return "\n".join(parts)


def unit_body(p: dict, lang: str = "uz") -> str:
    """A brigadir's list: each cell's tally, then the 🔴 and 🟠 names."""
    t = t_of(lang)
    people = [r["name"] for k in ("red", "late") for r in p[k]]
    people += [c.get("leader") or "" for c in p["cells"]]
    people.append(p.get("who") or "")
    shown = names(people, lang)
    parts = [_head(p, t), _facts([
        (f"👥 {_esc(t['unit'])}", f"<b>{_esc(shown.get(p.get('who') or '', p.get('who') or '—'))}</b>"),
        (f"📅 {_esc(t['shift_row'])}", _esc(day_line(p["date"], p.get("shift"), lang))),
    ])]
    head = [(t["th_cell_leader"], "left"), (ICON["red"], "right"),
            (ICON["late"], "right"), (ICON["soon"], "right")]

    def n(v: int) -> str:
        return str(v) if v else "—"
    trs = []
    for c in p["cells"]:
        who = shown.get(c.get("leader") or "", "") if c.get("leader") else ""
        trs.append([f"{_code(c['code'])} {_esc(who)}".strip(),
                    n(c["red"]), n(c["late"]), n(c["soon"])])
    cnt = p["count"]
    trs.append([f"<b>{_esc(t['total'])}</b>", f"<b>{n(cnt['red'])}</b>",
                f"<b>{n(cnt['late'])}</b>", f"<b>{n(cnt['soon'])}</b>"])
    parts += [f"<h4>{_esc(t['by_cell'])}</h4>", _table(head, trs)]
    for key in ("red", "late"):
        parts += _group(key, p, shown, lang, with_cell=True, cell_col=True)
    if cnt["soon"]:
        parts.append(f"<p>{_esc(t['soon_line'].format(n=cnt['soon'], d=p.get('warn_days', 5)))}</p>")
    parts += _tail(p, t, quote=False)
    return "\n".join(parts)


def classic(p: dict, lang: str = "uz") -> str:
    """The plain HTML a client without rich messages gets: the same groups as
    bullet lines."""
    t = t_of(lang)
    unit = p.get("kind") == "unit"
    keys = ("red", "late") if unit else ("red", "late", "soon")
    shown = names([r["name"] for k in keys for r in p[k]] + [p.get("who") or ""], lang)
    n = p["count"]["red"] + p["count"]["late"] + p["count"]["soon"]
    where = (shown.get(p.get("who") or "", "") if unit
             else " · ".join(c["code"] for c in p["cells"]))
    lines = [f"<b>{ICON[worst(p)]} {_esc(t['title'].format(n=n))}</b>",
             _esc(f"{where} · {day_line(p['date'], p.get('shift'), lang)}")]
    for key in keys:
        rows = p[key]
        if not rows:
            continue
        lines.append("")
        lines.append(f"<b>{ICON[key]} {_esc(t[key].format(d=p.get('warn_days', 5)))} · {len(rows)}</b>")
        for r in rows[:CAP]:
            if key == "red":
                tail = f"{short_date(r['exp'], lang)} ({days(r['ago'], lang)})"
            elif key == "late":
                tail = f"{short_date(r['exp'], lang)} ({days(r['left'], lang)})"
            else:
                tail = f"{short_date(r['go'], lang)} ({t['today'] if r['left'] == 0 else days(r['left'], lang)})"
            cell = f" · {r['cell']}" if r.get("cell") and (unit or len(p["cells"]) > 1) else ""
            mark = "⏳ " if r.get("waiting") else ""
            lines.append(f"• {mark}{_esc(shown.get(r['name'], r['name']))}{_esc(cell)} — {_esc(tail)}")
        if len(rows) > CAP:
            lines.append(_esc(t["more"].format(n=len(rows) - CAP)))
    if unit and p["count"]["soon"]:
        lines += ["", _esc(t["soon_line"].format(n=p["count"]["soon"], d=p.get("warn_days", 5)))]
    extra = [x for x in (_tail(p, t, quote=False)) if x]
    if extra:
        lines.append("")
        lines += [x.replace("<p>", "").replace("</p>", "") for x in extra]
    return "\n".join(lines)
