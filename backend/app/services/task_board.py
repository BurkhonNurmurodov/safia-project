"""
The task-board core — ONE spelling of the rules, shared by every tier.

Three routers read and write ``leader_tasks``, one per tier:

  * ``/api/tasks``                 brigadir → lider   (``assignee_kind ==
                                   "leader"``)
  * ``/api/brigadir-tasks``        smena menejeri → brigadir (``assignee_kind
                                   == "supervisor"``)
  * ``/api/shift-manager-tasks``   top menejer → smena menejeri
                                   (``assignee_kind == "shift-manager"``,
                                   from 2026-11-14)

They ask the same question one tier apart, so everything about HOW a board
behaves — who the assignee is, what URGENT means, how a comment is owned —
lives here and is spelled once.

URGENCY. A task is urgent or it is not: ONE flag, drawn as a flame, and nothing
else (the operator's directive, 2026-09-08). ``LeaderTask.priority`` carries it
— 1 = urgent, NULL = ordinary — and ``URGENT`` / ``urgent_value`` / ``is_urgent``
below are its only spelling, so neither router can invent a third value for the
column. It replaced a dense 1..N queue per assignee (positions, swap/shift
re-insertion, close-ranks whenever a task left, a row lock per mutation), which
stated far more than anybody was answering: nobody ranks their fourteenth task
against their fifteenth, so the positions were noise carrying an invariant.
A flag needs no serialising, so the queue lock went with the queue.

What is NOT here: WHO may do what. That is the routers' business and it is
genuinely different per tier — a leader task is governed by the unit's
supervisor, a brigadir task by the shift-manager covering that unit
(``services/shift_scope``). Folding both into one predicate would mean a
function that has to be told which tier it is answering for, which is two
functions wearing one name.

THE ASSIGNEE, per kind:

  kind             assignee column          name snapshot
  ---------------  -----------------------  --------------
  "leader"         leader_profile_id        leader_name
  "supervisor"     supervisor_manager_id    leader_name
  "shift-manager"  leader_profile_id        leader_name

``supervisor_manager_id`` is populated for the two UNIT tiers and means the
same thing in both — the unit the work belongs to. For a leader task that is
the leader's unit; for a brigadir task it is the brigadir themselves. That is
what lets one scope filter (``supervisor_manager_id IN units``) answer
"everything happening in these units" across both.

A SHIFT-MANAGER task belongs to no unit: ``supervisor_manager_id`` is NULL (so
no unit filter can ever pick it up by accident) and the assignee is
``leader_profile_id`` — the column is a ``role_profiles.id``, which is exactly
what a shift-manager profile is. One table of profiles, one column naming one
of them; ids never collide across roles, so a leader's queue and a shift
manager's can not read each other's rows. Always ask ``kind_of`` first.

TASKS FROM THE TOP (2026-11-14, the operator: «the task which assigned by
admins, top managers and shift managers to brigadirs and liders should be shown
in the shift day … and the notifications should appear in the bot too, like
different, like it is a very crucial task from top»). ``MANAGER_ROLES`` are
those three roles. A task one of them sets:

  * is told to its assignee by its OWN notice — ``task_from_top``, a card that
    never reads like an ordinary «Yangi vazifa» (``created_nkey`` picks the
    key, ``notice_params`` and ``open_markup`` fill it);
  * shows on «Smena kunligi» when it was set for a brigadir or a leader
    (``set_from_above`` → ``services/task_day``).

THE FIRST DAY. Everything here that is new for somebody who is NOT an admin
waits for ``OPEN_FROM`` — the operator names the day, exactly as on «Kutish
yechimlari»; until then the constant is None. Before it: only an admin sees
the day block, a top-manager sets nothing, a shift manager sets a brigadir's
task as before (the ordinary notice) and no leader's. On it and after: top- and
shift-managers see the block and set tasks for brigadirs and leaders, a
top-manager for shift managers too, all with the loud notice, and a
top-manager is given the «Vazifalar» page (``open_page_to_top_managers``).
An ADMIN's own act never waits: a task an admin sets is from the top today.
"""
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import case
from sqlalchemy.orm import Session

from app import identity
from app.models import LeaderTask, LeaderTaskComment, LeaderTaskCommentFile
from app.routers.auth import ADMIN_ROLE_REF

KIND_LEADER = "leader"
KIND_SUPERVISOR = "supervisor"
KIND_SHIFT_MANAGER = "shift-manager"
VALID_KINDS = (KIND_LEADER, KIND_SUPERVISOR, KIND_SHIFT_MANAGER)

# The platform's wall clock (Tashkent) — a task's DAY is read on it.
TZ = timezone(timedelta(hours=5))

# ── tasks from the top ────────────────────────────────────────────────────────
# The roles that set work FROM THE TOP: their task for a brigadir or a leader
# shows on «Smena kunligi», and its notice is the loud one.
MANAGER_ROLES = ("admin", "top-manager", "shift-manager")

# The first day a TOP-MANAGER sets tasks and the day block is shown to anybody
# but an admin. The operator named it on 2026-11-14 at 21:13 Tashkent: «open it
# for top managers and shift managers from tomorrow» (it was «admins only
# first» until then). ONE constant — the browser asks the server, so there is
# no twin to keep in step. Now that the day is named it never moves LATER.
OPEN_FROM: Optional[date] = date(2026, 11, 15)


def is_open(today: Optional[date] = None) -> bool:
    """Has the first day come (``OPEN_FROM``)? While no day is named: no."""
    return OPEN_FROM is not None and (today or datetime.now(TZ).date()) >= OPEN_FROM


def admin(db: Optional[Session], payload: dict) -> bool:
    """May the caller do on the task boards what an admin does there — an
    admin, or a holder of ``page.admin.tasks`` (`capabilities.page_admin`).
    The three task routers' ONE spelling of «admin» as a POWER; WHO set a task
    (`from_top`, `set_from_above`, `profile_ref`) stays the role's. Cheap per
    row: the grant reads are memoised per session (`session_memo`).
    ``db=None`` (a unit test's call) reads no grants."""
    if payload.get("role") == "admin":
        return True
    if db is None:
        return False
    from app.capabilities import page_admin
    return page_admin(db, payload, "tasks")


def top_sets(payload: dict) -> bool:
    """May this caller set and govern tasks AS A TOP-MANAGER — a top-manager,
    from the first day on. The tier above, one level up from a shift manager."""
    return payload.get("role") == "top-manager" and is_open()


def from_top(payload: dict) -> bool:
    """Is this caller acting FROM THE TOP right now — an admin always; a top-
    or shift-manager from the first day on. Decides the notice a task they set
    goes out with, and whether a manager may set and govern a LEADER's task
    (a brigadir's own tier is `routers/brigadir_tasks`, unchanged)."""
    role = payload.get("role")
    return role == "admin" or (role in ("top-manager", "shift-manager") and is_open())


def set_from_above(t) -> bool:
    """Was this task set from the top (``MANAGER_ROLES``)? A brigadir's or a
    shift manager's own task always was — nobody else can set one. A leader's
    counts only when its creator's profile says so: most are set by the unit's
    own brigadir, and a row from before profile keys cannot tell."""
    if kind_of(t) != KIND_LEADER:
        return True
    return creator_role(t.created_by_profile) in MANAGER_ROLES


# ── «Vazifalar» for a top-manager, from the first day ─────────────────────────
# The operator (2026-11-14): «the task will be given from liders part from
# tasks» — tasks are set on Liderlar → «Vazifalar», by admins, top-managers and
# shift-managers. A top-manager does not hold that page by default, and a
# stored Access matrix shadows any new default, so on the first day the role is
# ADDED to the stored "tasks" list — once. The FLAG is what protects a later
# untick on the Access tab; changing what this does needs a NEW flag key.
TOP_PAGE_FLAG = "tasks_page_top_managers_2026_11_v1"
_top_page_done = False        # this process has nothing left to do


def open_page_to_top_managers() -> None:
    """Give top-managers the «Vazifalar» page — on the first day and after,
    once per database. Nothing before the day (while no day is named: never).

    Called at startup (`main` / `passenger_wsgi`), by the day read on «Smena
    kunligi» (`routers/tasks.day_tasks`) and before every page-access answer
    (`routers/settings.page_access_payload` — what each sign-in and each tab's
    menu reads), because the first day may come with no deploy on it: the
    first person to open the app on the day opens this, before their menu is
    drawn. Before the day — and once done in this process — it returns without
    touching the database. Own session; never raises."""
    global _top_page_done
    if _top_page_done or not is_open():
        return
    import json
    from app.database import SessionLocal
    from app.models import AppSetting
    from app.permissions import SETTING_KEY, get_page_access

    db = SessionLocal()
    try:
        if not db.query(AppSetting).filter_by(key=TOP_PAGE_FLAG).first():
            row = db.query(AppSetting).filter_by(key=SETTING_KEY).first()
            stored = None
            if row:
                try:
                    stored = json.loads(row.value or "{}")
                except (ValueError, TypeError):
                    stored = None
            if row is None or isinstance(stored, dict):
                stored = stored if isinstance(stored, dict) else {}
                roles = stored.get("tasks")
                if not isinstance(roles, list):
                    # Never stored: start from what is in force today.
                    roles = list(get_page_access(db).get("tasks", []))
                if "top-manager" not in roles:
                    stored["tasks"] = roles + ["top-manager"]
                    if row:
                        row.value = json.dumps(stored)
                    else:
                        db.add(AppSetting(key=SETTING_KEY, value=json.dumps(stored)))
                    print(f"[tasks] opened /tasks to top-managers (was {roles})")
            db.add(AppSetting(key=TOP_PAGE_FLAG, value="1"))
            db.commit()
        _top_page_done = True
    except Exception as exc:  # pragma: no cover — never block a boot or a read
        db.rollback()
        print(f"[tasks] /tasks top-manager access not opened: {exc}")
    finally:
        db.close()


# ── the notice a new task goes out with ───────────────────────────────────────
NKEY_CREATED = "task_created"        # «Yangi vazifa» — a brigadir to their leader
NKEY_FROM_TOP = "task_from_top"      # «Rahbariyatdan muhim vazifa» — the card

_OPEN_LABEL = {"uz": "Vazifani ochish", "uz_cyrl": "Вазифани очиш",
               "ru": "Открыть задачу", "en": "Open the task"}


def created_nkey(payload: dict) -> str:
    """The key a task THIS caller sets is announced with."""
    return NKEY_FROM_TOP if from_top(payload) else NKEY_CREATED


def notice_params(payload: dict, t) -> dict:
    """The one set of params both notices are written from. ``creator_role``
    becomes the reader's-language role beside the name (`staff._notif_values`)."""
    return {
        "creator_name": payload.get("full_name"),
        "creator_role": payload.get("role"),
        "date": t.due_date,
        "task": snippet(t.task_text),
    }


def notice_kwargs(payload: dict, t) -> dict:
    """What `notify_profile` is passed for a NEW task, beside the addressee:
    the key, its params, and — for a task from the top — the warning colour in
    the bell and a button under the DM that opens the task, because a card
    whose whole point is «go and look» is a dead end without one."""
    nkey = created_nkey(payload)
    kw = {"nkey": nkey, "params": notice_params(payload, t), "subject": ("task", t.id)}
    if nkey == NKEY_FROM_TOP:
        kw["type"] = "warning"
        kw["markup_fn"] = open_markup(t.id)
    return kw


# ── «did you do this or not?» — a reminder ────────────────────────────────────
# The operator (2026-11-14): «when open shift day page i have to see the task
# for brigadirs and remind them did you do this or not». One press on the shift
# day sends the assignee the task again as a question, in the bot and the bell.
NKEY_REMINDER = "task_reminder"
# One reminder per task per this long, whoever presses: a second manager
# looking at the same page a minute later must not ping the person again.
REMIND_GAP = timedelta(minutes=30)


class RemindRefused(Exception):
    """Why a reminder was not sent — ``code`` is what the client words."""
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def remind(db: Session, payload: dict, t: LeaderTask) -> dict:
    """Ask the assignee of an OPEN task whether it is done — one bell row and a
    DM to everybody working as them, with the button that opens the task.

    The caller decides WHO may press (each router's own right over the row);
    this refuses what no right covers: a finished task (``done``), a task
    nobody is assigned (``no_assignee``) and a second reminder inside
    ``REMIND_GAP`` (``reminded_recently``). Does not commit."""
    from app.models import Notification
    from app.routers.staff import notify_profile

    if t.status == "done":
        raise RemindRefused("done")
    who = assignee_key(t)
    if not who:
        raise RemindRefused("no_assignee")
    since = datetime.now(timezone.utc) - REMIND_GAP
    recent = (db.query(Notification.id)
              .filter(Notification.nkey == NKEY_REMINDER,
                      Notification.subject_kind == "task",
                      Notification.subject_id == str(t.id),
                      Notification.created_at >= since)
              .first())
    if recent:
        raise RemindRefused("reminded_recently")

    today = datetime.now(TZ).date()
    late = (today - t.due_date).days if t.due_date and t.due_date < today else 0
    try:
        sub = int(payload.get("sub"))
    except (TypeError, ValueError):
        sub = None
    notify_profile(
        db, who, nkey=NKEY_REMINDER, type="warning",
        params={
            "actor_name": payload.get("full_name"),
            "creator_role": payload.get("role"),
            "date": t.due_date,
            "days_late": late,
            "task": snippet(t.task_text),
        },
        exclude_account=sub, subject=("task", t.id), markup_fn=open_markup(t.id),
    )
    return {"ok": True, "days_late": late}


def open_markup(task_id: int):
    """``markup_fn(lang)`` for a task's DM: one button to its thread on
    «Vazifalar» (`/tasks?open=<id>` — the page's own deep link). Plain, never
    coloured: colour on a Telegram button means a decision (`app/tg_buttons`)."""
    def _markup(lang: str):
        from telebot import types
        from app.config import settings as cfg
        kb = types.InlineKeyboardMarkup()
        kb.add(types.InlineKeyboardButton(
            _OPEN_LABEL.get(lang) or _OPEN_LABEL["uz"],
            web_app=types.WebAppInfo(url=f"{cfg.webapp_url.rstrip('/')}/tasks?open={task_id}")))
        return kb
    return _markup


def creator_role(profile_key: Optional[str]) -> Optional[str]:
    """The creator's ROLE off their profile key (``"supervisor:12"`` →
    ``supervisor``) — what a board badges a name with. Legacy rows that predate
    ``created_by_profile`` carry none."""
    if not profile_key or ":" not in profile_key:
        return None
    return profile_key.split(":", 1)[0]

VALID_STATUSES = {"todo", "doing", "done"}


def snippet(text: str, n: int = 140) -> str:
    text = (text or "").strip()
    return text if len(text) <= n else text[: n - 1] + "…"


def kind_of(t: LeaderTask) -> str:
    """The row's tier. NULL reads as "leader" — the value every row carried
    before the column existed, and the only thing such a row can be."""
    return t.assignee_kind or KIND_LEADER


def assignee_key(t: LeaderTask) -> Optional[str]:
    """The assignee as an identity key (``app.identity``) — who to notify, and
    whose rights over the row are "it's mine"."""
    kind = kind_of(t)
    if kind == KIND_SUPERVISOR:
        return identity.profile_key("supervisor", t.supervisor_manager_id)
    if kind == KIND_SHIFT_MANAGER:
        return identity.profile_key("shift-manager", t.leader_profile_id)
    return identity.profile_key("leader", t.leader_profile_id)


# ── urgency ───────────────────────────────────────────────────────────────────
# The flame, and the only place the column's two values are written down.
# Anything reading it asks ``is_urgent``; anything writing it asks
# ``urgent_value``. There is no third value and no ordering.

URGENT = 1


def is_urgent(t: LeaderTask) -> bool:
    """Urgent is ``priority == 1`` and NOTHING ELSE — deliberately not "not
    NULL". Rows written under the queue still carry their old position, and a
    task that happened to sit fourth in somebody's list was never a statement
    that it was urgent. Only the position that WAS the top of a queue reads as a
    flame; every write from here on stores 1 or NULL, so the old numbers go as
    the rows are touched. Nothing was erased to ship this."""
    return t.priority == URGENT


# ── who may say «done» ────────────────────────────────────────────────────────
# The operator (2026-11-15): «only shift managers, top managers and admins can
# say its done — for them [the assignees] do not have access this part». On a
# task set FROM THE TOP the person it was given to moves it between «to do» and
# «doing» only, and proves the work in the thread (a photo, a file); whoever
# runs the row marks it done — and is the only one who may reopen it. A task a
# brigadir set their own leader keeps the old rule (the leader marks it done).

TODO, DOING, DONE = "todo", "doing", "done"
ALL_STATUSES = [TODO, DOING, DONE]


def status_choices(*, finisher: bool, mover: bool, from_top: bool, current: str) -> list[str]:
    """The statuses this viewer may set on this row — the whole right.

    ``finisher`` runs the row (marks done, reopens); ``mover`` may touch its
    status at all; ``from_top`` is ``set_from_above(t)``. Empty = no control."""
    if finisher:
        return list(ALL_STATUSES)
    if not mover:
        return []
    if not from_top:
        return list(ALL_STATUSES)
    return [] if current == DONE else [TODO, DOING]


def urgent_value(flag: bool) -> Optional[int]:
    return URGENT if flag else None


def urgent_first():
    """ORDER BY term putting the flamed rows on top. Not ``priority`` itself:
    that would sort a leftover position 2 above an ordinary task."""
    return case((LeaderTask.priority == URGENT, 0), else_=1)


# ── comments ──────────────────────────────────────────────────────────────────

def profile_ref(payload: dict) -> Optional[int]:
    """Stable id of the acting profile: telegram_user_roles.id of the active
    role, or the admin sentinel (admin JWTs carry role_ref=None); None for a
    password-only stand-in session (`web_auth.stored_role_ref`)."""
    from app.web_auth import stored_role_ref
    return ADMIN_ROLE_REF if payload.get("role") == "admin" else stored_role_ref(payload)


def is_comment_author(c: LeaderTaskComment, payload: dict, db: Session) -> bool:
    """Ownership is per-PROFILE, not per-account: the profile wrote it, so any
    account working as that profile may edit or delete it — including a
    successor after a handover — while the same account switched into a
    different profile may not. Rows predating author_profile fall back to the
    old (account + role row) pair."""
    if c.author_profile:
        return identity.same_profile(c.author_profile,
                                     identity.viewer_profile_key(db, payload))
    if c.author_telegram_id != int(payload["sub"]):
        return False
    return c.author_role_ref is None or c.author_role_ref == profile_ref(payload)


# ── photos and files on a comment (2026-11-15) ────────────────────────────────
# The appeal chat's own machinery, reused whole: `routers/leaders.appeal_body`
# reads the composer's multipart, `relay_uploads` checks every file and stores
# it in the archive channel, `routers/leader_tasks._stream_tg_file` streams it
# back. Here is only what is a TASK's: the table and who may read a file.

INLINE_MIME = frozenset({"image/jpeg", "image/png", "image/gif", "image/webp"})


def comment_files(db: Session, comment_ids: list[int]) -> dict[int, list]:
    if not comment_ids:
        return {}
    out: dict[int, list] = {}
    for f in (db.query(LeaderTaskCommentFile)
              .filter(LeaderTaskCommentFile.comment_id.in_(list(comment_ids)))
              .order_by(LeaderTaskCommentFile.id).all()):
        out.setdefault(f.comment_id, []).append(f)
    return out


def file_wire(f) -> dict:
    return {"id": f.id, "name": f.name, "mime": f.mime, "size": f.size,
            "image": (f.mime or "") in INLINE_MIME}


def parsed_comment(parsed: dict) -> tuple[str, list]:
    """(text, uploads) from `appeal_body` — multipart from the composer when
    files ride along, JSON {text} otherwise (and from every older tab). A
    message needs words or a file."""
    from fastapi import HTTPException
    text = str((parsed.get("fields") or {}).get("text") or "").strip()
    uploads = list(parsed.get("files") or [])
    if not text and not uploads:
        raise HTTPException(status_code=400, detail="Comment text is required")
    if len(text) > 4000:
        raise HTTPException(status_code=400, detail="Comment is too long")
    return text, uploads


def add_comment(db: Session, payload: dict, t: LeaderTask, text: str, uploads: list,
                kind: Optional[str] = None):
    """Store one comment and its files; (comment, files). Every file is checked
    and relayed BEFORE the comment is written, so one refused file refuses the
    whole message (`relay_uploads` raises) instead of posting it half-attached.
    Does not commit."""
    stored = []
    if uploads:
        from app.routers.leaders import relay_uploads
        stored = relay_uploads(uploads)
    c = LeaderTaskComment(
        task_id=t.id,
        author_telegram_id=int(payload["sub"]),
        author_role_ref=profile_ref(payload),
        author_profile=identity.viewer_profile_key(db, payload),
        author_name=payload.get("full_name"),
        text=text,
        kind=kind,
    )
    db.add(c)
    db.flush()
    files = []
    for f in stored:
        row = LeaderTaskCommentFile(comment_id=c.id, name=f["name"], mime=f["mime"],
                                    size=f["size"], file_id=f["file_id"],
                                    tg_message_id=f["message_id"])
        db.add(row)
        files.append(row)
    db.flush()
    return c, files


def comment_notice(text: str, files: list) -> str:
    """What a comment notice quotes: its words, or the files it carried."""
    if text:
        return snippet(text, 200)
    return snippet("📎 " + ", ".join(f.name for f in files), 200)


def task_file(db: Session, task_id: int, fid: int):
    """One file of THIS task's thread, or a 404 — a readable task must never
    become a fetcher for any attachment on the platform."""
    from fastapi import HTTPException
    f = (db.query(LeaderTaskCommentFile)
         .join(LeaderTaskComment, LeaderTaskComment.id == LeaderTaskCommentFile.comment_id)
         .filter(LeaderTaskCommentFile.id == fid, LeaderTaskComment.task_id == task_id)
         .first())
    if f is None:
        raise HTTPException(status_code=404, detail="Not found")
    return f


def stream_file(f):
    from app.routers.leader_tasks import _stream_tg_file
    image = (f.mime or "") in INLINE_MIME
    return _stream_tg_file(f.file_id, name=f.name, mime=f.mime or "application/octet-stream",
                           download=not image)


def send_file(payload: dict, f) -> dict:
    """Put one attachment into the caller's own Telegram chat — a mini app's
    WebView has no downloads folder (`leader_appeals._send_file`, same reason)."""
    from fastapi import HTTPException
    tid = int(payload["sub"]) if str(payload.get("sub") or "").isdigit() else None
    if not tid:
        raise HTTPException(status_code=400, detail="No Telegram chat to send to")
    try:
        from app.telegram_bot import bot
        bot.send_document(tid, f.file_id, visible_file_name=f.name)
    except Exception:
        raise HTTPException(status_code=502,
                            detail="Telegram did not accept the file — open the bot and try again")
    return {"ok": True}


def serialize_comment(c: LeaderTaskComment, payload: dict, db: Session, files=None) -> dict:
    if files is None:
        files = comment_files(db, [c.id]).get(c.id, [])
    return {
        "id": c.id,
        "task_id": c.task_id,
        "author_telegram_id": c.author_telegram_id,
        "author_role_ref": c.author_role_ref,
        "author_profile": c.author_profile,
        "author_name": c.author_name,
        "text": c.text,
        "kind": c.kind,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "edited_at": c.edited_at.isoformat() if c.edited_at else None,
        # Edit/delete rights of the CALLER, resolved server-side so the client
        # never has to re-derive the profile-ownership rule.
        "is_own": is_comment_author(c, payload, db),
        "files": [file_wire(f) for f in files],
    }
