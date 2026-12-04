"""
Telegram-native approval for staff/HR admin requests.

Every staff edit/delete request, bulk-delete batch and HR document is sent to
each admin as a Telegram message carrying inline ✅/❌ buttons plus the full
request detail in the body. A people-exchange addressed to a unit is also sent
to its RECEIVING supervisor — they confirm the incoming transfer inline exactly
like an admin. When ANY approval path runs — a Telegram tap here, or an
admin/shift-manager/supervisor deciding in the web app — the shared decision
core calls :func:`edit_admin_notices`, which edits every recipient's message
with the outcome and drops its buttons, so the buttons can never go stale.

Registrations keep their own machinery in ``telegram_bot`` (RegistrationNotice
+ notify_admins_of_decision); this module covers the kinds that previously had
no Telegram message tracking at all.

A live day of /staff (`live_day.LIVE_FROM` on, `routers.staff_live`) has the
same two cards — ``live_document`` (``lv``) and ``live_batch`` (``lb``) — over
its own tables (``LiveDocument`` / ``LiveDeletion``). They are rendered by the
/staff renderers with a «live» mark on the header line and reach, beyond the
admins, only a recipient who can open /staff (``_live_openers``). Every decision
path retires them through :func:`edit_admin_notices` exactly as /staff does.

Import discipline: this module imports ``bot``/helpers from ``telegram_bot`` at
load time, but staff cores only lazily inside functions — ``telegram_bot`` and
``routers.staff`` never import this module at load time, so there is no cycle.
"""
import logging
from datetime import date

from app.config import settings
from app.database import SessionLocal
from app.models import ApprovalNotice, Attendance, Manager, TelegramUserRole
from app.services import action_log

logger = logging.getLogger(__name__)


class AlreadyHandled(Exception):
    """Raised when a request was already decided (race between two admins, or
    decided in the web app). The callback answers with a soft toast."""


class Refused(Exception):
    """A decision the core REFUSED for a stated reason while the request is
    still open — a worker another approved document has since moved on
    (`not_here`), a move that would break one already approved (`breaks`), a
    draft past `STALE_APPROVE_DAYS` (`doc_too_old`). Not a race and not
    "already handled": nothing was decided, the card keeps its buttons, and
    the tapper is shown the endpoint's own words (`message`) — the same
    sentence the page prints for that refusal."""

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


# ── i18n ────────────────────────────────────────────────────────────────────

_KIND_CODE = {"edit_request": "er", "edit_batch": "eb", "hr_document": "hr",
              "leader_late": "ll", "leader_dispute": "ld",
              # the live «Verifix to'g'irlash» twins (codes stay 2 chars:
              # callback_data is ap:<code>:<a|r>:<ref>)
              "live_document": "lv", "live_batch": "lb"}
_CODE_KIND = {v: k for k, v in _KIND_CODE.items()}

_MONTHS = {
    "uz": ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul",
           "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
    "ru": ["января", "февраля", "марта", "апреля", "мая", "июня", "июля",
           "августа", "сентября", "октября", "ноября", "декабря"],
    "en": ["January", "February", "March", "April", "May", "June", "July",
           "August", "September", "October", "November", "December"],
}

_LABELS = {
    "uz": {
        "hdr_edit":      "✏️ Tahrirlash so'rovi",
        "hdr_delete":    "🗑 O'chirish so'rovi",
        "hdr_bulk":      "🗑 Ommaviy o'chirish so'rovi",
        "hdr_role":      "📋 Lavozim o'zgarishi hujjati",
        "hdr_exchange":  "🔄 Xodim almashinuvi hujjati",
        "hdr_late":      "⏰ Kechikkan hisobotni ochish so'rovi",
        "hdr_dispute":   "⚖️ AI qaroriga norozilik",
        "hdr_dispute_auto": "⚖️ Avtomatik tekshiruv natijasiga norozilik",
        "hdr_dispute_deadline": "⚖️ Muddat o'tgani uchun yopilgan vazifaga norozilik",
        "hdr_dispute_admin": "⚖️ Admin qaroriga norozilik",
        "admin_ruling":  "Admin qarori",
        "ruled_not_done": "bajarilmagan deb belgilandi",
        "live_mark":     "Verifix",
        "auto_verdict":  "Avtomatik tekshiruv",
        "deadline_verdict": "Muddat o'tib ketdi",
        "deadline_line": "soat {t} gacha topshirilmadi — tizim yopdi",
        "task":          "Vazifa",
        "ai_verdict":    "AI xulosasi",
        "dispute_note":  "Chatda hal qiling: tasdiqlansa, vazifa yana bajarilgan deb hisoblanadi va kun bahosi qayta hisoblanadi; rad etish uchun sabab yozish shart \u2014 u liderga yuboriladi. Avval lider va brigadirdan so'rashingiz mumkin.",
        "leader":        "Lider",
        "filed_at":      "Yuborilgan",
        "score":         "Natija",
        "reason":        "Sabab",
        "late_note":     "Bu kun ayni paytda 0% bilan hisoblanmoqda. Tasdiqlansa, o'z natijasi bilan hisoblanadi va kechikkan deb belgilanib qoladi.",
        "cancelled_by":  "↩️ So'rov qaytarib olindi",
        "unit":          "Bo'lim",
        "date":          "Sana",
        "supervisor":    "Brigadir",
        "creator":       "Yuborgan",
        "sup_case":      "Brigadir izohi",
        "worker":        "Xodim",
        "workers":       "Xodimlar",
        "new_role":      "Yangi lavozim",
        "target":        "Manzil",
        "time":          "Vaqt",
        "count":         "Soni",
        "delete_marker": "❗️ Yozuv o'chiriladi. Joriy ma'lumotlar:",
        "changes":       "O'zgarishlar",
        "f_job_title":   "Lavozim",
        "f_schedule":    "Jadval",
        "f_hours_worked": "Soatlar",
        "approve":       "✅ Tasdiqlash",
        "reject":        "❌ Rad etish",
        "open_panel":    "👥 Panelda ochish",
        "approved_by":   "✅ Tasdiqlandi",
        "rejected_by":   "❌ Rad etildi",
        "more":          "yana {n} ta",
        "toast_approved": "✅ Tasdiqlandi",
        "toast_rejected": "❌ Rad etildi",
        "toast_already":  "Bu so'rov allaqachon ko'rib chiqilgan",
        "toast_no_rights": "Sizda bu so'rovni ko'rib chiqish huquqi yo'q",
        "toast_error":    "Xatolik yuz berdi",
    },
    "ru": {
        "hdr_edit":      "✏️ Запрос на редактирование",
        "hdr_delete":    "🗑 Запрос на удаление",
        "hdr_bulk":      "🗑 Массовый запрос на удаление",
        "hdr_role":      "📋 Документ смены должности",
        "hdr_exchange":  "🔄 Документ обмена сотрудниками",
        "hdr_late":      "⏰ Запрос на открытие опоздавшего отчёта",
        "hdr_dispute":   "⚖️ Возражение на решение ИИ",
        "hdr_dispute_auto": "⚖️ Возражение на результат автоматической проверки",
        "hdr_dispute_deadline": "⚖️ Возражение: задача закрыта по истечении срока",
        "hdr_dispute_admin": "⚖️ Возражение на решение администратора",
        "admin_ruling":  "Решение администратора",
        "ruled_not_done": "отмечено как не выполненное",
        "live_mark":     "Verifix",
        "auto_verdict":  "Автоматическая проверка",
        "deadline_verdict": "Срок истёк",
        "deadline_line": "не сдано до {t} — закрыто системой",
        "task":          "Задача",
        "ai_verdict":    "Заключение ИИ",
        "dispute_note":  "Решите в чате: при одобрении задача снова засчитывается и оценка дня пересчитывается; для отказа нужна причина \u2014 её отправят лидеру. Сначала можно задать вопросы лидеру и бригадиру.",
        "leader":        "Лидер",
        "filed_at":      "Отправлено",
        "score":         "Результат",
        "reason":        "Причина",
        "late_note":     "Сейчас этот день считается как 0%. После одобрения он засчитается со своим результатом и останется отмеченным как опоздавший.",
        "cancelled_by":  "↩️ Запрос отозван",
        "unit":          "Бригада",
        "date":          "Дата",
        "supervisor":    "Бригадир",
        "creator":       "Отправитель",
        "sup_case":      "Комментарий бригадира",
        "worker":        "Сотрудник",
        "workers":       "Сотрудники",
        "new_role":      "Новая должность",
        "target":        "Назначение",
        "time":          "Время",
        "count":         "Кол-во",
        "delete_marker": "❗️ Запись будет удалена. Текущие данные:",
        "changes":       "Изменения",
        "f_job_title":   "Должность",
        "f_schedule":    "График",
        "f_hours_worked": "Часы",
        "approve":       "✅ Одобрить",
        "reject":        "❌ Отклонить",
        "open_panel":    "👥 Открыть в панели",
        "approved_by":   "✅ Одобрено",
        "rejected_by":   "❌ Отклонено",
        "more":          "ещё {n}",
        "toast_approved": "✅ Одобрено",
        "toast_rejected": "❌ Отклонено",
        "toast_already":  "Этот запрос уже обработан",
        "toast_no_rights": "У вас нет прав обрабатывать этот запрос",
        "toast_error":    "Произошла ошибка",
    },
    "en": {
        "hdr_edit":      "✏️ Edit request",
        "hdr_delete":    "🗑 Delete request",
        "hdr_bulk":      "🗑 Bulk delete request",
        "hdr_role":      "📋 Role change document",
        "hdr_exchange":  "🔄 Worker exchange document",
        "hdr_late":      "⏰ Request to open a late report",
        "hdr_dispute":   "⚖️ Objection to an AI ruling",
        "hdr_dispute_auto": "⚖️ Objection to an automatic check",
        "hdr_dispute_deadline": "⚖️ Objection: task closed when its deadline passed",
        "hdr_dispute_admin": "⚖️ Objection to an admin's ruling",
        "admin_ruling":  "Admin's ruling",
        "ruled_not_done": "marked not done",
        "live_mark":     "Verifix",
        "auto_verdict":  "Automatic check",
        "deadline_verdict": "Deadline passed",
        "deadline_line": "not submitted by {t} — closed by the system",
        "task":          "Task",
        "ai_verdict":    "AI verdict",
        "dispute_note":  "Decide in the chat: approving counts the task as done again and re-scores the day; refusing needs a reason \u2014 the leader is told it. You can ask the leader and the brigadir first.",
        "leader":        "Leader",
        "filed_at":      "Filed",
        "score":         "Score",
        "reason":        "Reason",
        "late_note":     "This day currently counts as 0%. Once approved it counts at its own score and stays flagged as late.",
        "cancelled_by":  "↩️ Request withdrawn",
        "unit":          "Unit",
        "date":          "Date",
        "supervisor":    "Supervisor",
        "creator":       "Submitted by",
        "sup_case":      "The brigadir's case",
        "worker":        "Worker",
        "workers":       "Workers",
        "new_role":      "New role",
        "target":        "Target",
        "time":          "Time",
        "count":         "Count",
        "delete_marker": "❗️ Record will be deleted. Current data:",
        "changes":       "Changes",
        "f_job_title":   "Job title",
        "f_schedule":    "Schedule",
        "f_hours_worked": "Hours",
        "approve":       "✅ Approve",
        "reject":        "❌ Reject",
        "open_panel":    "👥 Open in panel",
        "approved_by":   "✅ Approved",
        "rejected_by":   "❌ Rejected",
        "more":          "{n} more",
        "toast_approved": "✅ Approved",
        "toast_rejected": "❌ Rejected",
        "toast_already":  "This request was already handled",
        "toast_no_rights": "You are not allowed to handle this request",
        "toast_error":    "Something went wrong",
    },
}

_MAX_LIST = 30  # cap long worker lists so the message stays under Telegram's 4096-char limit


def _norm(lang: str) -> str:
    if lang in ("uz", "uz_cyrl"):
        return "uz"
    return lang if lang in _LABELS else "uz"


def _L(lang: str, key: str) -> str:
    nl = _norm(lang)
    return _LABELS[nl].get(key) or _LABELS["uz"].get(key, key)


def _fmt_date(d, lang: str) -> str:
    if isinstance(d, str):
        try:
            d = date.fromisoformat(d)
        except ValueError:
            return str(d)
    nl = _norm(lang)
    month = _MONTHS[nl][d.month - 1]
    return f"{month} {d.day}, {d.year}" if nl == "en" else f"{d.day} {month} {d.year}"


def _v(value) -> str:
    """Render a field value, blank/None → em dash."""
    if value is None or value == "":
        return "—"
    return str(value)


def _capped(items: list, lang: str) -> list[str]:
    """Render a list with a '+N more' tail when it is too long for one message."""
    if len(items) <= _MAX_LIST:
        return list(items)
    head = items[:_MAX_LIST]
    head.append("… " + _L(lang, "more").format(n=len(items) - _MAX_LIST))
    return head


# ── Data builders (no localisation — pure request facts) ──────────────────────

def _edit_request_data(db, req) -> dict:
    mgr = db.query(Manager).filter_by(id=req.manager_id).first()
    changes  = req.changes or {}
    original = req.original or {}
    is_delete = changes.get("_action") == "delete"
    diffs = []
    if not is_delete:
        for f in ("job_title", "schedule", "hours_worked"):
            if f in changes:
                diffs.append((f, original.get(f), changes.get(f)))
    return {
        "action":     "delete" if is_delete else "edit",
        "unit":       mgr.name if mgr else f"#{req.manager_id}",
        "date":       req.date,
        "supervisor": req.supervisor_name,
        "worker":     req.worker_name,
        "diffs":      diffs,
        "original":   original,
    }


def _document_data(db, doc, day, transfer_time) -> dict:
    """The facts of a document card, for an HrDocument and a LiveDocument alike
    — they carry one payload shape and differ only in the day column and in
    how a move's clock is spelled, which the two callers hand in."""
    mgr = db.query(Manager).filter_by(id=doc.manager_id).first()
    payload = doc.payload or {}
    # An exchange names WHO receives the people — the supervisor, or the task
    # they are lent to. It names no CELL: a moved worker arrives with no cell at
    # all and their receiving supervisor places them on /staff afterwards, so a
    # destination printed here would be a promise the document cannot keep.
    target = (payload.get("target_manager_name")
              if payload.get("target_type") == "supervisor"
              else payload.get("task_name"))
    unit = doc.supervisor_name or (mgr.name if mgr else f"#{doc.manager_id}")
    return {
        "doc_type":  doc.doc_type,
        "kind":      doc.doc_type,
        "unit":      unit,
        "date":      day,
        "creator":   doc.created_by_name or "",
        "new_role":  payload.get("new_role"),
        "target":    target or "—",
        "transfer_time": transfer_time,
        "employees": payload.get("employees", []),
    }


def _hr_document_data(db, doc) -> dict:
    pl = doc.payload or {}
    ttime = pl.get("transfer_time") or ""
    if pl.get("return_time"):
        ttime = f"{ttime or '…'}–{pl['return_time']}"     # a return from each arrival
    return _document_data(db, doc, doc.date, ttime or None)


# ── Renderers (data dict + admin language → message body) ─────────────────────

def _render_edit_request(data, lang) -> str:
    is_del = data["action"] == "delete"
    lines = [_L(lang, "hdr_delete") if is_del else _L(lang, "hdr_edit"), ""]
    lines.append(f"🏭 {_L(lang, 'unit')}: {data['unit']}")
    lines.append(f"📅 {_L(lang, 'date')}: {_fmt_date(data['date'], lang)}")
    lines.append(f"👤 {_L(lang, 'supervisor')}: {data['supervisor']}")
    lines.append(f"🧑‍🏭 {_L(lang, 'worker')}: {data['worker']}")
    if is_del:
        lines.append("")
        lines.append(_L(lang, "delete_marker"))
        orig = data["original"] or {}
        for f in ("job_title", "schedule", "hours_worked"):
            if orig.get(f) not in (None, ""):
                lines.append(f"• {_L(lang, 'f_' + f)}: {_v(orig.get(f))}")
    else:
        lines.append("")
        lines.append(f"{_L(lang, 'changes')}:")
        for f, old, new in data["diffs"]:
            lines.append(f"• {_L(lang, 'f_' + f)}: {_v(old)} → {_v(new)}")
    return "\n".join(lines)


def _render_edit_batch(data, lang) -> str:
    lines = [_L(lang, "hdr_bulk"), ""]
    lines.append(f"🏭 {_L(lang, 'unit')}: {data['unit']}")
    lines.append(f"📅 {_L(lang, 'date')}: {_fmt_date(data['date'], lang)}")
    lines.append(f"👤 {_L(lang, 'supervisor')}: {data['supervisor']}")
    lines.append(f"🔢 {_L(lang, 'count')}: {data['count']}")
    lines.append("")
    lines.append(f"{_L(lang, 'workers')}:")
    for w in _capped(list(data["workers"]), lang):
        lines.append(f"• {w}")
    return "\n".join(lines)


def _render_hr_document(data, lang) -> str:
    """The inline card, in the recipient's own language.

    `_MAX_LIST` is what keeps a forty-worker card under Telegram's 4096-char
    limit; raising it to make room for another line is how a card starts
    silently failing to send.
    """
    emps = data["employees"]
    kind = data.get("kind") or data["doc_type"]

    if kind == "role_change":
        lines = [_L(lang, "hdr_role"), ""]
        lines.append(f"🏭 {_L(lang, 'unit')}: {data['unit']}")
        lines.append(f"📅 {_L(lang, 'date')}: {_fmt_date(data['date'], lang)}")
        lines.append(f"👤 {_L(lang, 'creator')}: {data['creator']}")
        lines.append(f"🎯 {_L(lang, 'new_role')}: {_v(data['new_role'])}")
        lines.append("")
        lines.append(f"{_L(lang, 'workers')} ({len(emps)}):")
        rows = [f"{e.get('worker_name')}: {_v(e.get('old_role'))} → {_v(data['new_role'])}" for e in emps]
        for r in _capped(rows, lang):
            lines.append(f"• {r}")
    else:  # people_exchange
        lines = [_L(lang, "hdr_exchange"), ""]
        lines.append(f"🏭 {_L(lang, 'unit')}: {data['unit']}")
        lines.append(f"📅 {_L(lang, 'date')}: {_fmt_date(data['date'], lang)}")
        lines.append(f"👤 {_L(lang, 'creator')}: {data['creator']}")
        lines.append(f"🎯 {_L(lang, 'target')}: {data['target']}")
        if data.get("transfer_time"):
            lines.append(f"🕐 {_L(lang, 'time')}: {data['transfer_time']}")
        lines.append("")
        lines.append(f"{_L(lang, 'workers')} ({len(emps)}):")
        rows = [str(e.get("worker_name")) for e in emps]
        for r in _capped(rows, lang):
            lines.append(f"• {r}")
    return "\n".join(lines)


# ── The live «Verifix to'g'irlash» twins ─────────────────────────────────────
# Same facts, same body, one difference on the header line: the «live» mark,
# so a card about a LiveDocument is never mistaken for one about an HrDocument
# while both pages exist. The body is the /staff renderer's own — never a copy.

def _live_document_data(db, doc) -> dict:
    """`_hr_document_data` over a LiveDocument: the day column is `day`, and
    a move's clock prints «HH:MM» or «HH:MM–HH:MM» when a return time is set
    (the shape the page's own notices print)."""
    payload = doc.payload or {}
    ttime = payload.get("transfer_time") or ""
    if payload.get("return_time"):
        # «…–12:00»: a return with no transfer time runs from each worker's
        # own arrival (2026-10-09) — `staff_live._time_span`'s spelling.
        ttime = f"{ttime or '…'}–{payload['return_time']}"
    return _document_data(db, doc, doc.day, ttime)


def _with_live_mark(text: str, lang: str) -> str:
    """Append « · <live mark>» to the header (first) line of a rendered card."""
    head, sep, rest = text.partition("\n")
    return f"{head} · {_L(lang, 'live_mark')}{sep}{rest}"


def _render_live_document(data, lang) -> str:
    return _with_live_mark(_render_hr_document(data, lang), lang)


def _render_live_batch(data, lang) -> str:
    return _with_live_mark(_render_edit_batch(data, lang), lang)


def _leader_late_data(db, req) -> dict:
    """Facts of a request to open a voided leader-day. The score is the mean of
    the day's checklist rows — what the day will actually count for if opened,
    so the admin decides against the number, not a description of it."""
    from app.routers.leaders import _day_facts
    mgr = db.query(Manager).filter_by(id=req.manager_id).first() if req.manager_id else None
    facts = _day_facts(db, req)
    return {
        "unit":       mgr.name if mgr else "—",
        "date":       req.date,
        "leader":     req.leader_name,
        "supervisor": req.requested_by_name,
        # when the LEADER filed the checklist — not when the request was sent
        "filed_at":   facts["filed_at"],
        "score":      facts["score"],
        "reason":     req.reason,
    }


def _render_leader_late(data, lang) -> str:
    lines = [_L(lang, "hdr_late"), ""]
    lines.append(f"🏭 {_L(lang, 'unit')}: {_v(data['unit'])}")
    lines.append(f"📅 {_L(lang, 'date')}: {_fmt_date(data['date'], lang)}")
    lines.append(f"👤 {_L(lang, 'leader')}: {_v(data['leader'])}")
    lines.append(f"🕐 {_L(lang, 'filed_at')}: {_v(data['filed_at'])}")
    lines.append(f"📊 {_L(lang, 'score')}: {data['score']}%")
    lines.append(f"✍️ {_L(lang, 'creator')}: {_v(data['supervisor'])}")
    lines.append("")
    lines.append(f"💬 {_L(lang, 'reason')}: {_v(data['reason'])}")
    lines.append("")
    lines.append(_L(lang, "late_note"))
    return "\n".join(lines)


# ── Keyboards ─────────────────────────────────────────────────────────────────

def _panel_button(lang: str, panel: str):
    from telebot import types
    return types.InlineKeyboardButton(
        _L(lang, "open_panel"),
        web_app=types.WebAppInfo(url=f"{settings.webapp_url.rstrip('/')}{panel}"),
    )


def _approve_reject_kb(code: str, ref, lang: str, panel: str = "/staff"):
    """Approve (green) and reject (red) on one row, the panel under them.

    The two colours are the only colours a card carries (Bot API 9.4 `style`):
    they say which tap decides which way, and every other button stays the
    app's own neutral."""
    from telebot import types
    from app import tg_buttons
    kb = types.InlineKeyboardMarkup()
    kb.row(
        tg_buttons.approve(_L(lang, "approve"), f"ap:{code}:a:{ref}"),
        tg_buttons.reject(_L(lang, "reject"), f"ap:{code}:r:{ref}"),
    )
    # "Keep both" — the panel escape hatch alongside the inline actions. It lands
    # on the page the request belongs to, so an admin who would rather see the
    # full picture before deciding is one tap from it.
    kb.add(_panel_button(lang, panel))
    return kb


# ── Send to admins (records one ApprovalNotice per message) ───────────────────

def _broadcast(db, kind: str, ref, data: dict, render_fn,
               extra_recipients: set[int] | None = None,
               panel: str = "/staff", kb_fn=None) -> set[int]:
    """Send the card to every recipient and record one ApprovalNotice per
    message. Returns the Telegram ids the card actually REACHED (a failed send
    is not in it), so a caller can spare exactly those people a second DM
    about the same request; every older caller ignores the return."""
    # Ghost Mode (admin header toggle): an admin testing functions must not blast
    # approve/reject button-messages at every other admin. The record is still
    # created; nobody is pinged. See app.notify_ctx.
    from app.notify_ctx import notifications_suppressed
    if notifications_suppressed():
        return set()
    from app.telegram_bot import bot, _admin_ids, _get_lang
    code = _KIND_CODE[kind]
    # Admins always receive the message; ``extra_recipients`` are the non-admin
    # confirmers (e.g. a people-exchange's receiving supervisor). The set dedups
    # anyone who is both. ApprovalNotice.admin_telegram_id holds the recipient id
    # for either kind, so the shared cross-edit reaches all of them.
    recipients = set(_admin_ids()) | set(extra_recipients or ())
    reached: set[int] = set()
    for recipient_id in sorted(recipients):
        lang = _get_lang(recipient_id)
        text = render_fn(data, lang)
        try:
            kb = (kb_fn(lang) if kb_fn is not None
                  else _approve_reject_kb(code, ref, lang, panel))
            from app import tg_buttons
            sent = tg_buttons.send(bot.send_message, recipient_id, text, reply_markup=kb)
        except Exception:
            logger.exception("Failed to send %s notice to %s (ref=%s)", kind, recipient_id, ref)
            continue
        db.add(ApprovalNotice(
            kind=kind, ref=str(ref), admin_telegram_id=recipient_id,
            message_id=sent.message_id, text=text,
        ))
        reached.add(recipient_id)
    db.commit()
    return reached


def _exchange_supervisor_recipients(db, doc) -> set[int]:
    """Telegram id of the receiving supervisor for a people-exchange addressed to
    a unit — they confirm the incoming transfer inline just like an admin. Empty
    for every other document kind/target. The creator (e.g. an admin who also
    supervises the target unit) is never re-pinged for their own document."""
    if doc.doc_type != "people_exchange":
        return set()
    payload = doc.payload or {}
    if payload.get("target_type") != "supervisor":
        return set()
    target_mid = payload.get("target_manager_id")
    if not target_mid:
        return set()
    from app.routers.staff import _find_supervisor
    from app.services import exchange_approver
    # A unit's incoming transfers may be handed to another brigadir (2026-12-04)
    sup = _find_supervisor(db, exchange_approver.approver_unit(db, target_mid))
    if not sup or sup.telegram_id == doc.created_by_telegram_id:
        return set()
    return {sup.telegram_id}


def _grantee_recipients(db, capability: str, *manager_ids,
                        skip_telegram_id: int | None = None) -> set[int]:
    """Holders of a capability that reaches these units — the inline card goes
    to them too, so someone granted "handle transfers" is told a transfer
    arrived instead of having to go looking for it.

    Admins are NOT replaced here: ``_broadcast`` always unions this with
    ``_admin_ids()``, so oversight stays intact and a grantee is purely an extra
    pair of hands. The requester never gets their own request back."""
    from app.capabilities import cap_recipients
    ids = cap_recipients(db, capability, *manager_ids)
    ids.discard(skip_telegram_id)
    return ids


def send_edit_request_to_admins(db, req) -> None:
    from app.capabilities import CAP_REQUESTS_APPROVE
    _broadcast(db, "edit_request", req.id, _edit_request_data(db, req), _render_edit_request,
               extra_recipients=_grantee_recipients(
                   db, CAP_REQUESTS_APPROVE, req.manager_id,
                   skip_telegram_id=req.supervisor_telegram_id))


def send_edit_batch_to_admins(db, batch_id, manager_id, attend_date, supervisor_name, worker_names) -> None:
    from app.capabilities import CAP_REQUESTS_APPROVE
    mgr = db.query(Manager).filter_by(id=manager_id).first()
    data = {
        "unit":       mgr.name if mgr else f"#{manager_id}",
        "date":       attend_date,
        "supervisor": supervisor_name,
        "count":      len(worker_names),
        "workers":    list(worker_names),
    }
    _broadcast(db, "edit_batch", batch_id, data, _render_edit_batch,
               extra_recipients=_grantee_recipients(db, CAP_REQUESTS_APPROVE, manager_id))


def send_hr_document_to_admins(db, doc) -> None:
    from app.capabilities import CAP_DOCUMENTS_APPROVE
    payload = doc.payload or {}
    # The card goes to exactly the people who may decide the document: admins
    # (unioned in by `_broadcast`), the receiving supervisor, and a
    # documents-approve grantee whose reach covers either end of the move.
    _broadcast(db, "hr_document", doc.id, _hr_document_data(db, doc), _render_hr_document,
               extra_recipients=(_exchange_supervisor_recipients(db, doc)
                                 | _grantee_recipients(
                                     db, CAP_DOCUMENTS_APPROVE, doc.manager_id,
                                     payload.get("target_manager_id"),
                                     skip_telegram_id=doc.created_by_telegram_id)))


def _live_openers(db, telegram_ids) -> set[int]:
    """Of these accounts, the ones that may OPEN /staff, where a live day is
    decided: an admin, or any approved registration of theirs resolving to a
    profile /staff is open to (`live_staff.can_open` — its role on the Access tab or a grant,
    and no personal deny). A card whose panel button lands on «no access» is
    worse than no card, which is why a non-admin confirmer is filtered here
    and never merely offered the button."""
    ids = {int(t) for t in (telegram_ids or ()) if t}
    if not ids:
        return set()
    from app import identity
    from app.permissions import get_page_access
    from app.services import live_staff
    from app.telegram_bot import _admin_ids
    out = ids & _admin_ids()
    rest = ids - out
    if not rest:
        return out
    access = get_page_access(db)
    rows = (db.query(TelegramUserRole)
            .filter(TelegramUserRole.telegram_id.in_(rest),
                    TelegramUserRole.status == "approved")
            .order_by(TelegramUserRole.id).all())
    for r in rows:
        if r.telegram_id in out:
            continue
        key = r.profile_key or identity.role_row_profile_key(db, r)
        if key and live_staff.can_open(db, key, access):
            out.add(r.telegram_id)
    return out


def send_live_document_to_admins(db, doc) -> set[int]:
    """The one-tap card for a LiveDocument draft — `send_hr_document_to_admins`
    for the live page: admins (unioned in by `_broadcast`), the receiving
    supervisor and a documents-approve grantee over either end of the move,
    the non-admins among them only where they can open /staff. Returns who the
    card reached."""
    from app.capabilities import CAP_DOCUMENTS_APPROVE
    payload = doc.payload or {}
    extra = (_exchange_supervisor_recipients(db, doc)
             | _grantee_recipients(db, CAP_DOCUMENTS_APPROVE, doc.manager_id,
                                   payload.get("target_manager_id"),
                                   skip_telegram_id=doc.created_by_telegram_id))
    return _broadcast(db, "live_document", doc.id, _live_document_data(db, doc),
                      _render_live_document, extra_recipients=_live_openers(db, extra),
                      panel=_live_panel(doc.day))


def _live_panel(day) -> str:
    """Where a live card's «Open panel» goes: /staff's requests on that day."""
    try:
        from datetime import date as _date
        d = day if isinstance(day, _date) else _date.fromisoformat(str(day)[:10])
    except (TypeError, ValueError):
        d = None
    return f"/staff?tab=requests&date={d.isoformat()}" if d else "/staff?tab=requests"


def send_live_batch_to_admins(db, batch_id, manager_id, day, supervisor_name,
                              worker_names) -> set[int]:
    """The one-tap card for a brigadir's live deletion batch —
    `send_edit_batch_to_admins` for the live page, under the same rules as
    `send_live_document_to_admins`. Returns who the card reached."""
    from app.capabilities import CAP_REQUESTS_APPROVE
    mgr = db.query(Manager).filter_by(id=manager_id).first()
    data = {
        "unit":       mgr.name if mgr else f"#{manager_id}",
        "date":       day,
        "supervisor": supervisor_name,
        "count":      len(worker_names),
        "workers":    list(worker_names),
    }
    return _broadcast(db, "live_batch", batch_id, data, _render_live_batch,
                      extra_recipients=_live_openers(
                          db, _grantee_recipients(db, CAP_REQUESTS_APPROVE, manager_id)),
                      panel=_live_panel(day))


def _leader_dispute_data(db, d) -> dict:
    """Facts of a brigadir's objection to an automatic rejection. The AI's own
    verdict travels with it: an admin ruling on "was the machine wrong" needs
    to read what the machine actually said, and asking them to open the panel
    first would make the inline buttons decoration."""
    from app.services import leader_ai, leader_dispute, leader_reports
    from app.models import LeaderAiReview

    mgr = db.query(Manager).filter_by(id=d.manager_id).first() if d.manager_id else None
    rev = (db.query(LeaderAiReview).filter_by(id=d.review_id).first()
           or db.query(LeaderAiReview).filter_by(ref=d.ref).first())
    verdict = ""
    auto = False
    deadline = False
    if rev is not None:
        flags = ", ".join(rev.flags or []) or "—"
        prose = (rev.reason_ru or rev.reason_uz or rev.reason_en or "").strip()
        verdict = f"[{flags}] {prose}".strip()
    else:
        # An objection to an AUTOMATIC check (#1, #8, #9) has no AI verdict at
        # all: what the admin must read is what the check found, and when.
        from app.services import leader_auto, leader_tasks
        e = leader_dispute.auto_entry(db, d)
        got = leader_tasks.read_auto_reason(e.reason) if e is not None else None
        if got:
            auto = True
            hhmm, code = got
            verdict = f"{hhmm} — {leader_auto._WHY.get(code, code)}"
            # …and what it READ at that hour — the numbers being argued with.
            res = leader_auto.results_for(db, [e.id]).get(e.id)
            for line in leader_auto.result_lines(res, "uz"):
                verdict += f"\n• {line}"
        else:
            # A task the platform closed unsubmitted when its hour ran out
            # (2026-10-30): the closing is the verdict — at what hour.
            m = leader_dispute.missed_entry(db, d)
            if m is not None:
                deadline = True
                hh = str(m.reason)[len(leader_tasks.MISSED_PREFIX):] or "—"
                verdict = hh                  # the hour; the card words it per reader
    # An objection to an ADMIN's own «not done» ruling (2026-10-14): that
    # ruling is what the admin is asked to reconsider — who made it, and when.
    ruling = None
    if leader_dispute.ruling_of(d) is not None:
        by, at = leader_dispute.ruling_label(d)
        ruling = {"by": by, "at": at}
    return {
        "auto":       auto,
        "deadline":   deadline,
        "ruling":     ruling,
        "unit":       mgr.name if mgr else "—",
        "date":       d.date,
        "leader":     d.leader_name or "—",
        "task":       leader_ai.task_label(db, d.task_id, d.manager_id, d.leader_id),
        "verdict":    verdict[:600],
        # WHOSE words the first note is. A brigadir may still file for a leader
        # who resolves to no profile, and printing that as the leader's own
        # account of their shift would be a fabrication on the card an admin
        # rules from.
        "author":     d.requested_by_name,
        "author_role": (str(d.requested_by_profile or "").split(":")[0] or ""),
        "reason":     d.reason,
        # The brigadir's case for passing it up — the middle stage, and the one
        # an admin card that showed only the first and the last note left
        # invisible. Absent when the brigadir IS the filer: `sup_case` is None
        # when the note merely echoes the text the row was filed with, which
        # is exactly that case (and every migrated legacy row). Testing
        # `sup_action == "uplifted"` instead never suppressed anything —
        # `leader_dispute.create` sets precisely that on such a filing — so the
        # card printed one sentence twice under two labels.
        "supervisor": (d.sup_by_name if leader_dispute.sup_case(d) else None),
        "sup_note":   leader_dispute.sup_case(d),
        "uid":        leader_reports.uid_of_ref(db, d.ref) or "",
    }


def _render_leader_dispute(data, lang) -> str:
    """The admin's card — the verdict, then EVERY note the chain has collected.

    Both stages are printed because the admin is the only reader who has both:
    the account of the shift from whoever was there, and the brigadir's own
    reason for believing it. A card showing one of them asks for a ruling on
    half the evidence, which is the flow this chain replaced.
    """
    auto = bool(data.get("auto"))
    ruling = data.get("ruling")
    deadline = bool(data.get("deadline"))
    lines = [_L(lang, "hdr_dispute_admin" if ruling
                else "hdr_dispute_auto" if auto
                else "hdr_dispute_deadline" if deadline else "hdr_dispute"), ""]
    lines.append(f"🏭 {_L(lang, 'unit')}: {_v(data['unit'])}")
    lines.append(f"📅 {_L(lang, 'date')}: {_fmt_date(data['date'], lang)}")
    lines.append(f"👤 {_L(lang, 'leader')}: {_v(data['leader'])}")
    lines.append(f"📋 {_L(lang, 'task')}: {_v(data['task'])}")
    lines.append("")
    if ruling:
        lines.append(f"🛡 {_L(lang, 'admin_ruling')}: {_L(lang, 'ruled_not_done')} — "
                     f"{_v(ruling.get('by'))}, {_v(ruling.get('at'))}")
    # Under an admin's ruling the AI's or the check's own verdict is context —
    # printed only where there is one.
    if auto:
        lines.append(f"⚙️ {_L(lang, 'auto_verdict')}: {_v(data['verdict'])}")
    elif deadline:
        lines.append(f"⏱ {_L(lang, 'deadline_verdict')}: "
                     + _L(lang, "deadline_line").format(t=_v(data["verdict"])))
    elif not ruling or data.get("verdict"):
        lines.append(f"🤖 {_L(lang, 'ai_verdict')}: {_v(data['verdict'])}")
    lines.append(f"✍️ {_L(lang, 'creator')}: {_v(data.get('author'))}")
    lines.append(f"💬 {_L(lang, 'reason')}: {_v(data['reason'])}")
    if data.get("supervisor"):
        lines.append("")
        lines.append(f"👷 {_L(lang, 'sup_case')} ({_v(data['supervisor'])}): "
                     f"{_v(data.get('sup_note'))}")
    lines.append("")
    lines.append(_L(lang, "dispute_note"))
    return "\n".join(lines)


def send_leader_dispute_to_admins(db, d) -> set[int]:
    """A brigadir's objection to an automatic rejection. Admins only, by the
    same rule as opening a late day: the person who wants the deduction undone
    is not the person who undoes it. The panel button lands on the day report
    itself, which is where the photo and the verdict sit side by side."""
    from app.services.leader_appeal_chat import DISPUTE, open_chat_markup
    data = _leader_dispute_data(db, d)
    # ONE button, onto the objection's chat — the ruling and its reason are
    # made there (2026-09-26); the day report is one tap away inside it.
    # «Lider nazorati — admin» holders get the admins' card (2026-10-29).
    from app.capabilities import leaders_admin_ids
    return _broadcast(db, "leader_dispute", d.id, data, _render_leader_dispute,
                      extra_recipients=leaders_admin_ids(db),
                      kb_fn=lambda lang: open_chat_markup(DISPUTE, d.id, lang))


def send_leader_late_to_admins(db, req) -> None:
    """A supervisor's request to open a voided leader-day. Admins only — the flow
    exists so that the person who wants the day open is not the person who opens
    it, which a capability grant would quietly undo."""
    from app.capabilities import leaders_admin_ids
    _broadcast(db, "leader_late", req.id, _leader_late_data(db, req),
               _render_leader_late, panel="/leaders?tab=late",
               extra_recipients=leaders_admin_ids(db))


# ── Cross-edit primitive — the single source of "decision happened" ───────────

def _outcome_key(status: str) -> str:
    return {"approved": "approved_by", "rejected": "rejected_by"}.get(status, "cancelled_by")


def _outcome_line(lang: str, status: str, decided_by: str | None) -> str:
    label = _L(lang, _outcome_key(status))
    return f"{label} — {decided_by}" if decided_by else label


def _decided_link(db, kind: str, ref, lang: str):
    """The card's way onward, still live after the decision: the page the
    request belongs to, or the appeal's chat. The SAME target `_broadcast` gave
    the card when it was sent — re-derived from the record because a notice
    stores only the text — so a decided card opens where its pending self did.
    None when the record is gone; the outcome button then stands alone."""
    if kind == "leader_dispute":
        from app.services.leader_appeal_chat import DISPUTE, open_chat_markup
        return open_chat_markup(DISPUTE, int(ref), lang).keyboard[0][0]
    if kind == "leader_late":
        return _panel_button(lang, "/leaders?tab=late")
    if kind == "live_document":
        from app.models import LiveDocument
        doc = db.query(LiveDocument).filter_by(id=int(ref)).first()
        return _panel_button(lang, _live_panel(doc.day if doc else None))
    if kind == "live_batch":
        from app.models import LiveDeletion
        row = db.query(LiveDeletion.day).filter_by(batch_id=str(ref)).first()
        return _panel_button(lang, _live_panel(row[0] if row else None))
    return _panel_button(lang, "/staff")


def decided_markup(db, kind: str, ref, lang: str, status: str,
                   decided_by: str | None):
    """What every copy of a DECIDED card shows in place of approve / reject:
    one DISABLED button carrying the outcome and who decided it (Bot API 10.3)
    — «✅ Tasdiqlandi · Aripova M.» — over the card's panel or chat link, which
    stays live. The disabled button has no callback, so no app, old or new, can
    act on a decided card; the outcome line also stays in the message text for
    an app that does not draw the button at all."""
    from telebot import types
    from app import tg_buttons
    kb = types.InlineKeyboardMarkup()
    kb.add(tg_buttons.disabled(tg_buttons.outcome_label(
        _L(lang, _outcome_key(status)), decided_by, lang)))
    try:
        link = _decided_link(db, kind, ref, lang)
    except Exception:  # noqa: BLE001 — the outcome must still land without its link
        logger.warning("decided card: no link for %s %s", kind, ref, exc_info=True)
        db.rollback()
        link = None
    if link is not None:
        kb.add(link)
    return kb


def edit_admin_notices(kind: str, ref, status: str, decided_by: str | None = None) -> None:
    """Edit every admin's tracked message for (kind, ref) with the outcome (in
    each admin's own language), turn its buttons into the decided keyboard
    (`decided_markup`: the outcome, disabled, over the live panel link), and
    forget the notices. Best-effort per message — a single unreachable admin
    must not block others.

    Called from BOTH the Telegram callbacks and the web-app decision endpoints,
    so any decision keeps all admin messages consistent."""
    from app import tg_buttons
    from app.telegram_bot import bot, _get_lang
    with SessionLocal() as db:
        notices = db.query(ApprovalNotice).filter_by(kind=kind, ref=str(ref)).all()
        marks: dict[str, object] = {}
        for n in notices:
            lang = _get_lang(n.admin_telegram_id)
            if lang not in marks:
                marks[lang] = decided_markup(db, kind, ref, lang, status, decided_by)
            try:
                tg_buttons.send(
                    bot.edit_message_text,
                    f"{n.text}\n\n{_outcome_line(lang, status, decided_by)}",
                    chat_id=n.admin_telegram_id, message_id=n.message_id,
                    reply_markup=marks[lang],
                )
            except Exception:
                logger.warning("Could not edit %s notice msg %s for admin %s",
                               kind, n.message_id, n.admin_telegram_id)
            db.delete(n)
        db.commit()


def forget_notices(kind: str, ref) -> None:
    """Drop tracked notices without editing the messages (e.g. the underlying
    record was deleted outright)."""
    with SessionLocal() as db:
        db.query(ApprovalNotice).filter_by(kind=kind, ref=str(ref)).delete()
        db.commit()


# ── The action register ───────────────────────────────────────────────────────
# An inline tap decides a real request and passes no HTTP route the action-log
# middleware can see, so every decision records itself here — under the SAME
# action key the web endpoint carries, so "who approved this, and what did it
# say" reads identically whether it was settled in a DM or in the panel.
#
# Best-effort throughout: each helper wraps its own body, because a decision
# that has already committed must never fail on the row that describes it.

def _tid(caller: dict) -> int | None:
    """The tapping account's Telegram id off a staff caller dict."""
    try:
        return int(caller.get("sub"))
    except (TypeError, ValueError):
        return None


def _unit_name(db, manager_id) -> str | None:
    """Snapshot of the unit's name for an audit row. Never raises."""
    try:
        mgr = db.query(Manager).filter_by(id=manager_id).first() if manager_id else None
        return mgr.name if mgr else None
    except Exception:
        return None


def _log_edit_request(db, caller: dict, req_id: int, status: str) -> None:
    try:
        from app.models import EditRequest
        req = db.query(EditRequest).filter_by(id=req_id).first()
        unit_id = req.manager_id if req else None
        action_log.record_bot(
            db, _tid(caller), "attendance",
            "attendance.request_approved" if status == "approved"
            else "attendance.request_rejected",
            actor_name=caller.get("full_name"), actor_role=caller.get("role"),
            target_kind="request", target_id=req_id,
            target_name=req.worker_name if req else None,
            unit_id=unit_id, unit_name=_unit_name(db, unit_id),
            day=req.date if req else None,
            details=[("worker", req.worker_name), ("brigadir", req.supervisor_name)]
            if req else None,
            changes=[("status", "pending", status)],
        )
    except Exception:
        logger.debug("action log: edit-request decision not recorded", exc_info=True)


def _log_edit_batch(db, caller: dict, batch_token, status: str, count: int) -> None:
    try:
        from app.models import EditRequest
        from app.routers.staff import _batch_id_filter
        # Any row of the batch names the unit and the day — they are the same
        # for every request in it, which is what makes it a batch.
        req = db.query(EditRequest).filter(_batch_id_filter(batch_token)).first()
        unit_id = req.manager_id if req else None
        action_log.record_bot(
            db, _tid(caller), "attendance",
            "attendance.request_batch_approved" if status == "approved"
            else "attendance.request_batch_rejected",
            actor_name=caller.get("full_name"), actor_role=caller.get("role"),
            target_kind="batch", target_id=batch_token,
            unit_id=unit_id, unit_name=_unit_name(db, unit_id),
            day=req.date if req else None,
            details=[("count", count),
                     ("brigadir", req.supervisor_name if req else None)],
            changes=[("status", "pending", status)],
        )
    except Exception:
        logger.debug("action log: edit-batch decision not recorded", exc_info=True)


def _log_hr_document(db, caller: dict, doc, status: str) -> None:
    try:
        employees = (doc.payload or {}).get("employees") or []
        action_log.record_bot(
            db, _tid(caller), "documents",
            "document.approved" if status == "approved" else "document.rejected",
            actor_name=caller.get("full_name"), actor_role=caller.get("role"),
            target_kind="document", target_id=doc.id,
            unit_id=doc.manager_id,
            unit_name=doc.supervisor_name or _unit_name(db, doc.manager_id),
            day=doc.date,
            details=[("doc_type", doc.doc_type), ("workers", len(employees))],
            changes=[("status", "draft", status)],
        )
    except Exception:
        logger.debug("action log: HR-document decision not recorded", exc_info=True)


def _log_live_document(db, caller: dict, doc, status: str) -> None:
    """The live twin of `_log_hr_document`, under the SAME action keys the
    page's own approve / reject endpoints carry (`action_log.ROUTES`), built
    from the page's own row fields (`staff_live._log_doc`)."""
    try:
        from app.routers.staff_live import _log_doc
        action_log.record_bot(
            db, _tid(caller), "documents",
            "lab.live_document_approved" if status == "approved"
            else "lab.live_document_rejected",
            actor_name=caller.get("full_name"), actor_role=caller.get("role"),
            **_log_doc(doc, [("status", "draft", status)]),
        )
    except Exception:
        logger.debug("action log: live-document decision not recorded", exc_info=True)


def _log_live_batch(db, caller: dict, batch_token, status: str, count: int) -> None:
    """The live twin of `_log_edit_batch`, under the page's own batch keys."""
    try:
        from app.models import LiveDeletion
        from app.routers.staff_live import _batch_filter
        r = db.query(LiveDeletion).filter(_batch_filter(str(batch_token))).first()
        unit_id = r.manager_id if r else None
        action_log.record_bot(
            db, _tid(caller), "attendance",
            "lab.live_request_batch_approved" if status == "approved"
            else "lab.live_request_batch_rejected",
            actor_name=caller.get("full_name"), actor_role=caller.get("role"),
            target_kind="batch", target_id=batch_token,
            unit_id=unit_id, unit_name=_unit_name(db, unit_id),
            day=r.day if r else None,
            details=[("count", count),
                     ("brigadir", r.supervisor_name if r else None)],
            changes=[("status", "pending", status)],
        )
    except Exception:
        logger.debug("action log: live-batch decision not recorded", exc_info=True)


def _log_leader_late(db, call, req, status: str, decided_by: str) -> None:
    try:
        action_log.record_bot(
            db, call.from_user.id, "leader_review", "lateday.decided",
            actor_name=decided_by, actor_role="admin",
            target_kind="lateday", target_id=req.id, target_name=req.leader_name,
            unit_id=req.manager_id, unit_name=_unit_name(db, req.manager_id),
            day=req.date,
            details=[("leader", req.leader_name)],
            changes=[("status", "pending", status)],
            reason=req.reason,
        )
    except Exception:
        logger.debug("action log: late-day decision not recorded", exc_info=True)


def _log_leader_dispute(db, call, d, status: str, decided_by: str,
                        note: str | None = None) -> None:
    try:
        action_log.record_bot(
            db, call.from_user.id, "leader_review", "dispute.decided",
            actor_name=decided_by, actor_role="admin",
            target_kind="dispute", target_id=d.id, target_name=d.leader_name,
            unit_id=d.manager_id, unit_name=_unit_name(db, d.manager_id),
            day=d.date,
            details=[("leader", d.leader_name), ("task_id", d.task_id)],
            changes=[("status", "pending", status)],
            # The admin's own reason where there is one — the web door records
            # exactly that (`note or d.reason`), so one ruling reads one way in
            # «Jurnal» whichever door it came through.
            reason=(note or "").strip() or d.reason,
        )
    except Exception:
        logger.debug("action log: dispute ruling not recorded", exc_info=True)


# ── Callback handling (Telegram tap → shared staff core) ──────────────────────

def _display_name(u) -> str:
    """Admin tapper's display name — their claimed profile name; the Telegram
    account name only covers unbound legacy admins."""
    from app.telegram_bot import admin_profile_name
    name = admin_profile_name(u.id) \
        or " ".join(p for p in (u.first_name, u.last_name) if p).strip()
    if not name:
        name = f"@{u.username}" if u.username else "Admin"
    return name


def _caller_from_call(call) -> dict:
    """Synthetic admin caller for the staff cores, built from the tapping admin.
    Admins satisfy every authority check, so this flows through unchanged. Used
    for the admin-only er/eb kinds."""
    return {"sub": str(call.from_user.id), "role": "admin", "full_name": _display_name(call.from_user)}


def _grantee_caller(call, capability: str) -> dict | None:
    """The tapping account as a staff caller, when it holds ``capability``.

    A non-admin only ever reaches an er/eb button by holding an ApprovalNotice
    addressed to them, which we only create for a grant whose scope covered the
    unit. Even so, build their REAL caller rather than borrowing the admin one:
    the staff core then re-checks the grant server-side (defence in depth, in
    case a grant was revoked between the send and the tap) and the audit trail
    records the role they actually acted as.

    A capability reaches this account through either axis — handed to the login
    itself, or attached to a POSITION it holds — so both are checked, and the
    profile that actually carries it is the one attached as the caller's role.
    Picking any approved row instead would scope "own" against a position that
    never held the grant, and the staff core's own re-check would then refuse a
    tap the notification correctly offered."""
    from app.capabilities import account_cap_scope, caps_for_profile
    u = call.from_user
    with SessionLocal() as db:
        if account_cap_scope(db, u.id, capability) is None:
            return None
        rows = db.query(TelegramUserRole).filter_by(
            telegram_id=u.id, status="approved").order_by(TelegramUserRole.id).all()
        r = next((x for x in rows if x.profile_key
                  and capability in caps_for_profile(db, x.profile_key)), None)
        r = r or (rows[0] if rows else None)
        if r is None:
            return None
        return {"sub": str(u.id), "role": r.role, "role_id": r.role_id,
                "full_name": r.full_name or _display_name(u)}


def _caller_for_request(call) -> dict | None:
    """Caller for an er/eb tap: the admin path, else a requests-approve grantee."""
    from app.capabilities import CAP_REQUESTS_APPROVE
    from app.telegram_bot import _admin_ids
    if call.from_user.id in _admin_ids():
        return _caller_from_call(call)
    return _grantee_caller(call, CAP_REQUESTS_APPROVE)


def _caller_for_doc(call, doc, db) -> dict | None:
    """Build the staff caller for whoever tapped an hr_document button.

    Admins get an admin caller. The only non-admin approver a document has is
    the **receiving supervisor**, who must hold the approved supervisor role
    for the document's target unit. The role-scoped name is used so the audit
    trail and the outcome line read like a web-app decision.
    """
    from app.telegram_bot import _admin_ids
    u = call.from_user
    if u.id in _admin_ids():
        return {"sub": str(u.id), "role": "admin", "full_name": _display_name(u)}

    from app.services import exchange_approver
    target_mid = exchange_approver.approver_unit(db, (doc.payload or {}).get("target_manager_id"))
    if target_mid:
        role_row = db.query(TelegramUserRole).filter_by(
            telegram_id=u.id, role="supervisor", role_id=target_mid, status="approved",
        ).first()
        if role_row:
            return {"sub": str(u.id), "role": "supervisor", "role_id": target_mid,
                    "full_name": role_row.full_name}
    return None


def recipient_has_notice_for_code(code: str, ref, telegram_id: int) -> bool:
    """True when ``telegram_id`` has a tracked confirm button (an ApprovalNotice
    addressed to them) for this request. The callback gate uses this to let the
    receiving supervisor act while keeping every kind we never send them out of
    reach — we only ever create a non-admin notice for a legitimate confirmer."""
    kind = _CODE_KIND.get(code)
    if not kind:
        return False
    with SessionLocal() as db:
        return db.query(ApprovalNotice).filter_by(
            kind=kind, ref=str(ref), admin_telegram_id=telegram_id,
        ).first() is not None


def handle_approval_callback(call, code: str, status: str, ref: str) -> None:
    """Dispatch a staff/HR approval tap. ``code`` ∈ er|eb|hr|ll|ld (the /staff
    and leader kinds) or lv|lb (the live page's document / deletion batch),
    ``status`` ∈ approved|rejected. Answers the callback with a toast in every
    outcome."""
    from app.telegram_bot import bot
    lang = _get_caller_lang(call)
    try:
        if code in ("er", "eb", "lb"):
            caller = _caller_for_request(call)
            if caller is None:
                bot.answer_callback_query(call.id, _L(lang, "toast_no_rights"), show_alert=True)
                return
            if code == "er":
                _decide_edit_request(int(ref), status, caller)
            elif code == "eb":
                _decide_edit_batch(ref, status, caller)
            else:
                _decide_live_batch(ref, status, caller)
        elif code == "hr":
            _decide_hr_document(int(ref), status, call)
        elif code == "lv":
            _decide_live_document(int(ref), status, call)
        elif code == "ll":
            _decide_leader_late(int(ref), status, call)
        elif code == "ld":
            # From 2026-09-26 objections are ruled on in their CHAT (the
            # operator's ruling), where the reason is written and the leader
            # and brigadir can be asked first. The admin card carries only the
            # chat button now; a card minted before that still shows approve /
            # reject, and a tap on either is pointed into the chat — never
            # ruled on — so no door can skip the conversation.
            from app.telegram_bot import _appeal_redirect
            _appeal_redirect(call, "dispute", int(ref))
            return
        else:
            bot.answer_callback_query(call.id)
            return
        toast = _L(lang, "toast_approved") if status == "approved" else _L(lang, "toast_rejected")
        bot.answer_callback_query(call.id, toast)
    except Refused as r:
        # Telegram caps a callback answer at 200 characters; the reason is
        # the server's own sentence, cut at a word when it is longer.
        bot.answer_callback_query(call.id, _short(r.message) or _L(lang, "toast_error"),
                                  show_alert=True)
    except AlreadyHandled:
        bot.answer_callback_query(call.id, _L(lang, "toast_already"), show_alert=True)
    except Exception:
        logger.exception("approval callback failed (code=%s ref=%s status=%s)", code, ref, status)
        try:
            bot.answer_callback_query(call.id, _L(lang, "toast_error"), show_alert=True)
        except Exception:
            pass


def _get_caller_lang(call) -> str:
    from app.telegram_bot import _get_lang
    return _get_lang(call.from_user.id)


_CALLBACK_TEXT_MAX = 200   # Telegram's limit on answerCallbackQuery.text


def _short(text, limit: int = _CALLBACK_TEXT_MAX) -> str:
    """``text`` cut to ``limit`` characters at a word boundary with an
    ellipsis, for a callback answer. Never raises on a non-string."""
    t = str(text or "").strip()
    if len(t) <= limit:
        return t
    cut = t[: limit - 1]
    sp = cut.rfind(" ")
    if sp > limit // 2:
        cut = cut[:sp]
    return cut.rstrip() + "…"


def _decide_edit_request(req_id: int, status: str, caller: dict) -> None:
    from fastapi import HTTPException
    from app.routers.staff import _process_request
    with SessionLocal() as db:
        try:
            _process_request(req_id, status, caller, db)
        except HTTPException as e:
            if e.status_code in (404, 409):
                raise AlreadyHandled()
            raise
        _log_edit_request(db, caller, req_id, status)


def _decide_edit_batch(batch_token: str, status: str, caller: dict) -> None:
    from fastapi import HTTPException
    from app.routers.staff import _process_batch
    with SessionLocal() as db:
        try:
            n = _process_batch(batch_token, status, caller, db)
        except HTTPException as e:
            if e.status_code in (404, 409):
                raise AlreadyHandled()
            raise
        _log_edit_batch(db, caller, batch_token, status, n)


def _decide_leader_late(req_id: int, status: str, call) -> None:
    """Open (or refuse) a voided leader-day from the inline card. Admin-only and
    re-checked here: notices for this kind are only ever sent to admins, but the
    check is cheap and the alternative is a day opened by whoever holds a
    forwarded message. Runs the SAME core as the web app, so an approval from a
    DM notifies the leader exactly like one from the panel."""
    from app.capabilities import leaders_admin_account
    from app.models import LeaderLateRequest
    from app.routers.leaders import decide_late_request
    from app.telegram_bot import _admin_ids

    with SessionLocal() as db:
        if (call.from_user.id not in _admin_ids()
                and not leaders_admin_account(db, call.from_user.id)):
            raise AlreadyHandled()
        req = db.query(LeaderLateRequest).filter_by(id=req_id).first()
        if req is None or req.status != "pending":
            raise AlreadyHandled()   # withdrawn, or another admin got there first
        decided_by = _display_name(call.from_user)
        decide_late_request(db, req, status, decided_by, call.from_user.id)
        _log_leader_late(db, call, req, status, decided_by)
    edit_admin_notices("leader_late", req_id, status, decided_by)


def _decide_leader_dispute(dispute_id: int, status: str, call,
                           note: str | None = None) -> None:
    """Rule on an objection from the inline card. Admin-only and re-checked
    here — notices for this kind only ever go to admins, but a forwarded
    message must not be able to restore a leader's points.

    Runs the SAME core as the web endpoint, so a dispute settled from a DM
    re-scores the day and re-sends its report exactly like one settled in the
    panel.

    `note` is the admin's own reason, which a REFUSAL cannot be made without —
    `leader_dispute.decide_admin` refuses a wordless one and the leader is told
    it. The button cannot carry text, so the reject path collects it first (see
    `telegram_bot._ad_ask_admin_reason`) and calls back in here with it; an
    approval still settles on the tap.
    """
    from app.models import LeaderAiDispute
    from app.routers.leaders import _report_after_ruling, _settle_dispute
    from app.services import leader_dispute
    from app.telegram_bot import _admin_ids

    if call.from_user.id not in _admin_ids():
        raise AlreadyHandled()
    with SessionLocal() as db:
        d = db.query(LeaderAiDispute).filter_by(id=dispute_id).first()
        # Stage 2 is the only one this card rules on — a row still sitting with
        # its brigadir, or already settled, is "somebody got there first".
        if d is None or d.status != leader_dispute.ADMIN:
            raise AlreadyHandled()   # withdrawn, or another admin got there first
        decided_by = _display_name(call.from_user)
        # `_settle_dispute` absorbs `Refused` and answers False — which is also
        # what a wordless refusal now produces. Treating that as "somebody got
        # there first" is the honest reading for a caller with no text to add.
        if not _settle_dispute(db, d, status, decided_by, call.from_user.id,
                               note=note):
            raise AlreadyHandled()
        _log_leader_dispute(db, call, d, status, decided_by, note=note)
        leader_dispute.notify_decided(db, d, stage="admin")
        db.commit()
        _report_after_ruling(db, d)
    edit_admin_notices("leader_dispute", dispute_id, status, decided_by)


def _decide_hr_document(doc_id: int, status: str, call) -> None:
    """Settle an hr_document from its inline card, through `routers.staff`'s
    own cores — one core per action, so the Telegram door and the API door can
    never disagree about the same document."""
    from fastapi import HTTPException
    from app.models import HrDocument
    from app.routers import staff
    with SessionLocal() as db:
        doc = db.query(HrDocument).filter_by(id=doc_id).first()
        if not doc:
            raise AlreadyHandled()
        caller = _caller_for_doc(call, doc, db)
        # No caller, or a non-admin who no longer holds authority over this
        # document → they may not decide it (role changed, or a stale tap).
        if caller is None or (caller["role"] != "admin"
                              and not staff._can_approve_doc(doc, caller, db)):
            raise AlreadyHandled()
        try:
            if status == "approved":
                if doc.status == "approved":
                    raise AlreadyHandled()
                staff._approve_doc(doc, caller, db)
                if doc.doc_type == "people_exchange":
                    staff._notify_exchange(db, doc, "approved", int(caller["sub"]))
            else:  # rejected → keep the draft as a rejected record
                staff._reject_document(doc, caller, db)
        except staff.ExchangeTargetNoData:
            # Not a stale tap: the target unit's verifix data isn't uploaded yet.
            # Let it reach the generic handler so the tapper sees an error toast
            # rather than the "already handled" one.
            raise
        except HTTPException as e:
            if e.status_code in (404, 409):
                raise AlreadyHandled()
            raise
        db.commit()
        _log_hr_document(db, caller, doc, status)
    edit_admin_notices("hr_document", doc_id, status, caller.get("full_name"))


def _decide_live_document(doc_id: int, status: str, call) -> None:
    """Settle a LiveDocument from its inline card through `routers.staff_live`'s
    own cores (`_approve` / `_reject`, then the page's own notices), so the
    Telegram door and the page can never disagree about one document. The
    caller is `_caller_for_doc`'s — an admin, else the RECEIVING supervisor of
    an exchange (it reads only `doc.payload`, which a LiveDocument carries in
    /staff's shape) — else a documents-approve GRANTEE, built as
    `_grantee_caller` builds one for an er/eb tap: `send_live_document_to_admins`
    addresses the card to such a grantee (through `_live_openers`), and a
    button sent to somebody whose tap can only ever answer «already handled»
    is worse than no button. Whoever it is, the page's own `_can_approve`
    (`_native_can_approve` or `_granted_over`) is the server-side authority."""
    from fastapi import HTTPException
    from app.capabilities import CAP_DOCUMENTS_APPROVE
    from app.models import LiveDocument
    from app.routers import staff_live
    with SessionLocal() as db:
        # Locked until the commit — the page's doors lock the row too, so a card
        # tap and a click on the same document queue up and the second one reads
        # what the first wrote (and answers «already handled»).
        doc = db.query(LiveDocument).filter_by(id=doc_id).with_for_update().first()
        if not doc:
            raise AlreadyHandled()
        caller = (_caller_for_doc(call, doc, db)
                  or _grantee_caller(call, CAP_DOCUMENTS_APPROVE))
        if caller is None or (caller["role"] != "admin"
                              and not staff_live._can_approve(doc, caller, db)):
            raise AlreadyHandled()
        try:
            if status == "approved":
                if doc.status == "approved":
                    raise AlreadyHandled()
                staff_live._day_lock(db, doc.day)   # «still where it starts» is a question about the day
                staff_live._approve(doc, caller, db)
                db.commit()
                staff_live._notify_doc(db, doc, "approved", int(caller["sub"]))
                staff_live._recopy(db, doc.day)
            else:  # rejected → the draft stays, as a rejected record
                staff_live._reject(doc, caller, db)
                db.commit()
                staff_live._tell_rejected(db, doc, caller)
        except HTTPException as e:
            # A STRUCTURED 409 (`{code, message}`: `not_here`, `breaks`,
            # `late_arrival`, `doc_too_old`) is a refusal of a document still open — nothing
            # was decided, the card stays, the tapper reads the reason the
            # page would print. A plain-string 409 («Rejected documents cannot
            # be posted», «Only draft documents can be rejected») or a 404 is
            # a race: somebody got there first. Anything else is a real error
            # and reaches the generic toast.
            if e.status_code == 409 and isinstance(e.detail, dict) and e.detail.get("message"):
                raise Refused(str(e.detail["message"]))
            if e.status_code in (404, 409):
                raise AlreadyHandled()
            raise
        _log_live_document(db, caller, doc, status)
    edit_admin_notices("live_document", doc_id, status, caller.get("full_name"))


def _decide_live_batch(batch_token: str, status: str, caller: dict) -> None:
    """Settle a live deletion batch from its inline card through the page's
    one batch core (`staff_live.process_batch`), which decides every pending
    row, tells the unit and retires the card itself; the retirement here is
    the belt to that brace (a no-op once the notices are gone)."""
    from fastapi import HTTPException
    from app.routers import staff_live
    with SessionLocal() as db:
        try:
            n = staff_live.process_batch(batch_token, status, caller, db)
        except HTTPException as e:
            if e.status_code in (404, 409):
                raise AlreadyHandled()
            raise
        _log_live_batch(db, caller, batch_token, status, n)
    edit_admin_notices("live_batch", batch_token, status, caller.get("full_name"))
