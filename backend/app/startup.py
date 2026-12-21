"""One-time startup tasks (idempotent)."""
from collections import defaultdict
from datetime import date, datetime, timezone
from uuid import uuid4

from sqlalchemy import text
from app.config import settings
from app.database import SessionLocal
from app.models import (
    Admin, AppSetting, Attendance, CellPerenaladka, Comment, DayApproval,
    EditRequest, ExchangeTask, HrDocument, Language, LeaderAiReview,
    LeaderConcern, LeaderConcernComment, LeaderTask,
    LeaderTaskComment, Manager, RoleProfile, SheetSource,
    TelegramUser, TelegramUserRole,
)

MANAGERS = [
    (1, "Арипова Манзура", 1),
    (2, "Артикова Масуда", 1),
    (3, "Абдукаримов Санжар", 1),
    (4, "Хакимов Руслан", 1),
    (5, "Абдугамитов Мухаммад", 1),
    (6, "Сувонов Элшод", 1),
    (7, "Султонова Умида", 1),
    (8, "Максумов Санжар", 1),
    (9, "Мирмахмудова Мунира", 1),
    (10, "Рахимова Камола", 1),
    (11, "Талипова Мамура", 1),
    (12, "Эргашев Мухриддин", 2),
    (13, "Олишев Ислом", 2),
    (14, "Файзуллаева Малика", 2),
    (15, "Ёгмиров Феруз", 2),
    (16, "Ибрагимова Сайёра", 2),
    (17, "Камолова Наргиза", 2),
    (18, "Акбаров Турсунали", 2),
    (19, "Уразов Аскар", 2),
]

# «source» and «shift_report» (the загрузка's sheets) were disconnected on
# 2026-11-17 — `drop_retired_sheet_sources`; never seed them back.
SHEET_SOURCES = [
    # Quality register (complaints & non-conformances) — tab «для свода».
    ("quality", "1DtQxGyc8IByew_Hakj0HX3ZL0MigphWON8CNkjZFE3k"),
]


BACKFILL_FLAG = "day_approvals_backfilled"

BUILTIN_LANGUAGES = [
    {"code": "uz",      "name": "O‘zbekcha", "sort_order": 1},
    {"code": "uz_cyrl", "name": "Ўзбекча",   "sort_order": 2},
    {"code": "ru",      "name": "Русский",   "sort_order": 3},
    {"code": "en",      "name": "English",   "sort_order": 4},
]


def seed_languages() -> None:
    """Ensure the built-in languages exist (idempotent)."""
    db = SessionLocal()
    try:
        existing = {l.code: l for l in db.query(Language).all()}
        for lng in BUILTIN_LANGUAGES:
            row = existing.get(lng["code"])
            if row:
                row.sort_order = lng["sort_order"]   # keep ordering stable when new builtins appear
            else:
                db.add(Language(code=lng["code"], name=lng["name"],
                                is_builtin=True, sort_order=lng["sort_order"]))
        db.commit()
    except Exception as exc:  # pragma: no cover
        db.rollback()
        print(f"[startup] language seed skipped: {exc}")
    finally:
        db.close()


def backfill_day_approvals() -> None:
    """
    On first launch, mark every existing (manager, date) that already has
    worker data as APPROVED, so the dashboard stays fully populated. Guarded
    by an AppSetting flag so it runs exactly once — dates added *after* launch
    will require manual approval.
    """
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=BACKFILL_FLAG).first():
            return

        pairs = (
            db.query(Attendance.manager_id, Attendance.date)
            .filter(
                Attendance.worker_name.isnot(None),
                Attendance.worker_name.notin_(["", "nan", "NaN"]),
            )
            .distinct()
            .all()
        )

        existing = {
            (mid, d) for mid, d in db.query(DayApproval.manager_id, DayApproval.date).all()
        }

        now = datetime.now(timezone.utc)
        added = 0
        for mid, d in pairs:
            if mid is None or d is None or (mid, d) in existing:
                continue
            db.add(DayApproval(
                manager_id=mid,
                date=d,
                approved_by_name="system (backfill)",
                approved_at=now,
            ))
            added += 1

        db.add(AppSetting(key=BACKFILL_FLAG, value="1"))
        db.commit()
        print(f"[startup] backfilled {added} day approvals")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] day-approval backfill skipped: {exc}")
    finally:
        db.close()


DAY_CLOSE_FLAG = "day_close_backfilled"


def backfill_day_closures() -> None:
    """
    Rollout migration for the supervisor day-close flow: every (manager, date)
    with worker data BEFORE today starts as CLOSED, so dashboards keep showing
    history unchanged (days with still-pending requests stay hidden until those
    are processed). Days from today onward start OPEN and must be closed by
    their supervisor. Guarded by an AppSetting flag so it runs exactly once.
    """
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=DAY_CLOSE_FLAG).first():
            return

        today = date.today()
        pairs = (
            db.query(Attendance.manager_id, Attendance.date)
            .filter(
                Attendance.worker_name.isnot(None),
                Attendance.worker_name.notin_(["", "nan", "NaN"]),
                Attendance.date < today,
            )
            .distinct()
            .all()
        )
        existing = {
            (mid, d) for mid, d in db.query(DayApproval.manager_id, DayApproval.date).all()
        }

        now = datetime.now(timezone.utc)
        added = 0
        for mid, d in pairs:
            if mid is None or d is None or (mid, d) in existing:
                continue
            db.add(DayApproval(
                manager_id=mid,
                date=d,
                approved_by_name="system (rollout)",
                approved_at=now,
            ))
            added += 1

        db.add(AppSetting(key=DAY_CLOSE_FLAG, value="1"))
        db.commit()
        print(f"[startup] backfilled {added} day closures")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] day-close backfill skipped: {exc}")
    finally:
        db.close()


def add_last_seen_column() -> None:
    """Add last_seen column to telegram_users if it does not exist yet (idempotent)."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE telegram_users ADD COLUMN IF NOT EXISTS "
            "last_seen TIMESTAMP WITH TIME ZONE"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] last_seen migration skipped: {exc}")
    finally:
        db.close()


def add_tg_name_column() -> None:
    """Add tg_name to telegram_users (idempotent). full_name mirrors the claimed
    profile name, so the actual Telegram account name (first+last) gets its own
    column — written at bot registration and refreshed on every web login."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE telegram_users ADD COLUMN IF NOT EXISTS tg_name VARCHAR"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] tg_name migration skipped: {exc}")
    finally:
        db.close()


def add_notification_template_columns() -> None:
    """Add nkey + params columns to notifications (idempotent). They let each row
    store its template key + params so the bell can render it in the viewer's
    current language; legacy rows have NULL and fall back to the stored text."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS nkey VARCHAR"))
        db.execute(text("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS params JSONB"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] notification template columns migration skipped: {exc}")
    finally:
        db.close()


def add_notification_recipient_profile() -> None:
    """Add recipient_profile to notifications (idempotent). New rows address the
    recipient's PROFILE ("role:id" canonical key) so an account holding several
    profiles sees each notification only under the profile it concerns; legacy
    NULL rows stay account-keyed via recipient_telegram_id — no backfill."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS recipient_profile VARCHAR"))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_notifications_recipient_profile "
            "ON notifications (recipient_profile)"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] notification recipient_profile migration skipped: {exc}")
    finally:
        db.close()


def add_notification_center() -> None:
    """The notification centre (2026-10-01): a row's SUBJECT (what a tap opens)
    and the read floor. Idempotent; the three new tables — reads, read marks,
    prefs — come from ``create_all``.

    ``notif_read_floor_id`` is written ONCE, insert-only, at the newest row this
    box holds when the centre first boots: every row at or below it counts as
    READ for everybody. Read state used to live in each browser, so the server
    has no honest answer for those rows — and an admin opening the new bell on
    eighty thousand "unread" rows would learn exactly what the old badge
    taught: ignore it."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS subject_kind VARCHAR"))
        db.execute(text("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS subject_id VARCHAR"))
        # The Android app's phone notifications, per category (NULL = on).
        db.execute(text("ALTER TABLE notification_prefs ADD COLUMN IF NOT EXISTS push BOOLEAN"))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_notifications_profile_id "
            "ON notifications (recipient_profile, id)"
        ))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_notifications_created_at "
            "ON notifications (created_at)"
        ))
        # The two parts of the bell's address rule that are not a profile
        # (services/notification_center.viewer_branches): an account's legacy
        # rows and broadcasts. Without them the bell's every-minute reads walk
        # the primary key backwards until one row matches (2026-10-07).
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_notifications_legacy_tg "
            "ON notifications (recipient_telegram_id, id) WHERE recipient_profile IS NULL"
        ))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_notifications_broadcast "
            "ON notifications (id) WHERE recipient_profile IS NULL "
            "AND recipient_telegram_id IS NULL"
        ))
        db.execute(text(
            "INSERT INTO app_settings (key, value) "
            "SELECT 'notif_read_floor_id', COALESCE(MAX(id), 0)::text FROM notifications "
            "ON CONFLICT (key) DO NOTHING"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] notification centre migration skipped: {exc}")
    finally:
        db.close()


def add_task_comment_author_ref() -> None:
    """Add author_role_ref to leader_task_comments (idempotent). Comments are
    owned by the authoring PROFILE (telegram_user_roles.id, 0 = admin), not the
    telegram account — one account can hold several profiles via role switching.
    Legacy NULL rows fall back to account-scoped ownership in routers/tasks.py."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE leader_task_comments ADD COLUMN IF NOT EXISTS author_role_ref INTEGER"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader_task_comments author_role_ref migration skipped: {exc}")
    finally:
        db.close()


def add_task_assignee_kind_column() -> None:
    """Add assignee_kind to leader_tasks (idempotent).

    "leader" is the DEFAULT and every pre-existing row is one by construction:
    before the column existed a task could only ever be a brigadir → lider
    assignment. So nothing is migrated and nothing moves — the /tasks board
    reads exactly the rows it always read. "supervisor" is the new tier
    (smena menejeri → brigadir), written only by routers/brigadir_tasks.py.
    NOT NULL with a server default, so a row inserted by a process that has not
    seen the column still lands on the honest value."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_tasks ADD COLUMN IF NOT EXISTS "
            "assignee_kind VARCHAR NOT NULL DEFAULT 'leader'"
        ))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_leader_tasks_assignee_kind "
            "ON leader_tasks (assignee_kind)"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader_tasks assignee_kind migration skipped: {exc}")
    finally:
        db.close()


def add_concern_worker_columns() -> None:
    """leader_concerns.worker_id / worker_typed (2026-11-23, idempotent): the
    Verifix person behind a cell concern, and the name as typed when a match
    replaced it (`services/concern_workers.py`)."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS worker_id VARCHAR(32)"))
        db.execute(text("ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS worker_typed VARCHAR(120)"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_leader_concerns_worker_id "
                        "ON leader_concerns (worker_id)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader_concerns worker columns skipped: {exc}")
    finally:
        db.close()


CONCERN_WORKERS_FLAG = "oneshot:concern_workers_matched_nov23"


def match_concern_workers_nov23() -> None:
    """2026-11-23 (the operator): the cell concerns typed before the name
    picker are matched to the people who worked in their cell that day — one
    person per typed name or the row stays as typed (`concern_workers.
    match_history`). Flag-guarded; the typed text is kept in worker_typed."""
    from app.services import concern_workers
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONCERN_WORKERS_FLAG).first():
            return
        out = concern_workers.match_history(db)
        db.add(AppSetting(key=CONCERN_WORKERS_FLAG, value=str(out)))
        db.commit()
        print(f"[startup] cell concerns matched to Verifix people: {out}")
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell concern worker match failed: {exc}")
    finally:
        db.close()


def add_task_comment_kind_column() -> None:
    """Add kind to leader_task_comments (idempotent). NULL is an ordinary
    message; "resolution" is the note a leader's task was closed with."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE leader_task_comments "
                        "ADD COLUMN IF NOT EXISTS kind VARCHAR(12)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader_task_comments kind migration skipped: {exc}")
    finally:
        db.close()


def add_concern_comment_kind_column() -> None:
    """Add kind to leader_concern_comments (idempotent). NULL is an ordinary
    message; "resolution" is the mandatory note written when the concern was
    closed, which lives in the thread instead of on the row. Messages written
    before the column existed read as ordinary ones, which is what they are —
    and the concerns closed then keep their note in leader_concerns.solution,
    which nothing rewrites."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE leader_concern_comments "
                        "ADD COLUMN IF NOT EXISTS kind VARCHAR(12)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader_concern_comments kind migration skipped: {exc}")
    finally:
        db.close()


def add_leader_submission_columns() -> None:
    """Add submission_id / submitted_at to leader_checklists (idempotent). The
    leaders form export now carries a «Submission ID» and a «Submission time»;
    the timestamp is what the dashboard flags late-filed checklists with. The
    table is wipe-and-reloaded, so the columns fill on the next sheet refresh."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE leader_checklists ADD COLUMN IF NOT EXISTS submission_id VARCHAR"))
        db.execute(text("ALTER TABLE leader_checklists ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMP"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader_checklists submission columns migration skipped: {exc}")
    finally:
        db.close()


def add_pp_product_op() -> None:
    """Add op («Опер.») to pp_products (idempotent). The фаза step used to be
    readable only from the day's фаза upload; a catalog line may now pin its own,
    which wins in the Positions table — so a position that is missing from (or
    spelled differently in) the upload still shows the right operation."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE pp_products ADD COLUMN IF NOT EXISTS op VARCHAR"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] pp_products op column migration skipped: {exc}")
    finally:
        db.close()


def add_attendance_supervisor_column() -> None:
    """Add is_supervisor to attendance (idempotent). Marks the unit's own
    brigadir — a row the single-file «Davomat» upload files by NAME because the
    person clocks in with no «Код подразделения» to route on. Existing rows are
    FALSE, which is right: before this the row was never written at all."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE attendance ADD COLUMN IF NOT EXISTS "
            "is_supervisor BOOLEAN NOT NULL DEFAULT FALSE"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] attendance is_supervisor column migration skipped: {exc}")
    finally:
        db.close()


def backfill_supervisor_attendance() -> None:
    """Give already-uploaded days the brigadir row they never got.

    Cell-less rows have been parked in every batch since the single-file upload
    shipped — they were parsed, stored, and then dropped on the floor because
    _sync_manager routes on cell codes and they carry none. This walks the
    retained batches and inserts the matched ones, so a day that was saved
    months ago gains its brigadir without a re-upload.

    Additive ONLY. It never touches an existing row, so verifix corrections made
    since that day was uploaded survive — which is exactly why this is not just
    a re-run of _sync_manager, whose wipe-and-reproject would undo them.
    """
    from app.models import AttendanceBatch, AttendanceBatchRow
    from app.services.name_map import supervisor_match

    db = SessionLocal()
    try:
        batches = db.query(AttendanceBatch).all()
        if not batches:
            return
        # Active units only — same candidate set the live upload path uses.
        managers = db.query(Manager).filter(Manager.archived.is_(False)).all()
        added = 0
        for batch in batches:
            rows = db.query(AttendanceBatchRow).filter(
                AttendanceBatchRow.batch_id == batch.id,
                AttendanceBatchRow.verifix_code.is_(None),
            ).all()
            if not rows:
                continue
            hits = supervisor_match(managers, [r.worker_name for r in rows])
            for r in rows:
                hit = hits.get(r.worker_name)
                if not hit:
                    continue
                # Only a day this supervisor actually has saved. Inserting into
                # an unsaved day would stand a lone brigadir up as if the whole
                # unit had been uploaded.
                if not db.query(Attendance.id).filter(
                    Attendance.manager_id == hit["id"],
                    Attendance.date == batch.date,
                ).first():
                    continue
                if db.query(Attendance.id).filter(
                    Attendance.manager_id == hit["id"],
                    Attendance.date == batch.date,
                    Attendance.worker_name == r.worker_name,
                ).first():
                    continue
                db.add(Attendance(
                    manager_id=hit["id"],
                    date=batch.date,
                    worker_name=r.worker_name,
                    job_title=r.job_title,
                    schedule=r.schedule,
                    clock_in_out=r.clock_in_out,
                    hours_worked=r.hours_worked,
                    early_arrival_min=r.early_arrival_min,
                    effective_hours=r.effective_hours,
                    verifix_code=None,
                    is_supervisor=True,
                ))
                added += 1
        if added:
            db.commit()
            print(f"[startup] backfilled {added} brigadir attendance row(s)")
    except Exception as exc:
        db.rollback()
        print(f"[startup] brigadir attendance backfill skipped: {exc}")
    finally:
        db.close()


def add_downtime_ns_columns() -> None:
    """Add the «тўхтамаганда» half to downtime_data (idempotent). Every shift-report
    category is a column PAIR — the wait stopped the cell, or it did not — and only
    the "stopped" half was ever stored. These columns hold the other half, which the
    Ojidaniya page shows in its second tab. Existing rows stay 0 until the next
    shift-report sync (that sync wipes and reloads the table wholesale)."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE downtime_data ADD COLUMN IF NOT EXISTS total_minutes_ns NUMERIC(10, 4) DEFAULT 0.0"))
        db.execute(text("ALTER TABLE downtime_data ADD COLUMN IF NOT EXISTS by_category_ns JSONB DEFAULT '{}'"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] downtime not-stopped columns migration skipped: {exc}")
    finally:
        db.close()


def add_broadcast_rich_columns() -> None:
    """Add mode / media_names to broadcasts (idempotent). Rich broadcasts
    (sendRichMessage, Bot API 10.1+) record mode='rich' and the embedded media
    file names; pre-existing rows default to the classic 'normal' path."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS mode VARCHAR NOT NULL DEFAULT 'normal'"))
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS media_names JSONB NOT NULL DEFAULT '[]'"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] broadcasts rich columns migration skipped: {exc}")
    finally:
        db.close()


def add_broadcast_resume_columns() -> None:
    """Resumable-broadcast columns (idempotent). Passenger recycles app
    processes within seconds, killing the broadcast fan-out thread mid-run, so
    the sender persists the resolved recipient list plus a cursor and a worker
    heartbeat (claimed_at); any later process claims a stale 'sending' row and
    continues from the cursor (routers/broadcast.py resume_stuck_broadcasts)."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS recipients JSONB"))
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS send_cursor INTEGER NOT NULL DEFAULT 0"))
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS attachment_file_id VARCHAR"))
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS media_specs JSONB"))
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] broadcasts resume columns migration skipped: {exc}")
    finally:
        db.close()


def add_broadcast_failures_column() -> None:
    """Per-recipient failure detail (idempotent). failed_names records WHO did
    not get the message; this records WHY, which is what tells an admin whether
    a retry can achieve anything — a user who blocked the bot fails identically
    on every retry, a flood-wait or a network blip does not. Rows sent before
    the column exists stay NULL and render as "—"."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS failures JSONB"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] broadcasts failures column migration skipped: {exc}")
    finally:
        db.close()


def add_broadcast_pin_columns() -> None:
    """Pinned broadcasts (idempotent). `pin` asks the sender to pin each DM in
    the recipient's chat with the bot; `pin_failures` records the recipients
    who got the message but whose pin did not stick, apart from failed_count,
    because a delivered message must never be retried. Every row sent before
    this reads unpinned, which is what it was."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS pin BOOLEAN NOT NULL DEFAULT FALSE"))
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS pin_failures JSONB"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] broadcasts pin columns migration skipped: {exc}")
    finally:
        db.close()


def add_action_log_undo_column() -> None:
    """`action_logs.undo_of` — the row a reversal takes back (idempotent).

    The register is append-only, so an undo is a NEW action that happens to be
    the inverse of an old one, never an edit of the row it reverses. This is the
    link between the two, and it is indexed because the «Jurnal» tab asks "was
    this one taken back" for every row of every page it renders: the same answer
    derived from a JSONB scan would get slower every day the table worked.
    Rows written before the column exists stay NULL and read as "not undone",
    which is what they are."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS undo_of BIGINT"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_action_logs_undo_of "
                        "ON action_logs (undo_of)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] action_logs undo_of migration skipped: {exc}")
    finally:
        db.close()


def add_broadcast_schedule_column() -> None:
    """Deferred-send column (idempotent). A scheduled broadcast is a normal,
    fully-resolved row parked at status 'scheduled' until scheduled_at; the
    timer that fires it is rebuilt from this column at every boot
    (routers/broadcast.py register_scheduled_broadcasts), so the send survives
    a restart or a deploy between composing and sending."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE broadcasts ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ"))
        # Partial index: the boot sweep and the 5-minute safety net both ask
        # exactly this question, and the table grows one row per broadcast
        # forever while pending rows stay a handful.
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_broadcasts_scheduled "
                        "ON broadcasts (scheduled_at) WHERE status = 'scheduled'"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] broadcasts schedule column migration skipped: {exc}")
    finally:
        db.close()


def add_admin_language_column() -> None:
    """Add a language column to admins (idempotent). Seeded admins have no
    telegram_users row, so this is where their bot-DM language is stored, kept in
    sync with the dashboard via POST /api/auth/language (see staff._get_user_lang)."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE admins ADD COLUMN IF NOT EXISTS language VARCHAR DEFAULT 'uz'"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] admin language column migration skipped: {exc}")
    finally:
        db.close()


def add_profiles_columns() -> None:
    """Pre-created-profiles rollout columns (idempotent): managers.archived
    (units with history are archived, not deleted) and admins.profile_id
    (which admin RoleProfile the account claimed via /adminreg)."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE managers ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE"
        ))
        db.execute(text("ALTER TABLE admins ADD COLUMN IF NOT EXISTS profile_id INTEGER"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] profiles columns migration skipped: {exc}")
    finally:
        db.close()


def migrate_cells_table() -> None:
    """Cells become first-class rows: `cells` (code UNIQUE, leader_id →
    role_profiles.id), one row per Verifix cell code — a leader can own several.
    Splits the old comma-joined role_profiles.cell strings into rows, then
    drops the column. Idempotent: the backfill+drop only run while the old
    column still exists; the table itself comes from Base.metadata.create_all."""
    db = SessionLocal()
    try:
        old_col = db.execute(text(
            "SELECT 1 FROM information_schema.columns "
            "WHERE table_name='role_profiles' AND column_name='cell'"
        )).first()
        if old_col:
            rows = db.execute(text(
                "SELECT id, cell FROM role_profiles "
                "WHERE role='leader' AND cell IS NOT NULL"
            )).all()
            for pid, cell in rows:
                for code in {c.strip() for c in (cell or "").split(",") if c.strip()}:
                    db.execute(text(
                        "INSERT INTO cells (code, leader_id) VALUES (:c, :l) "
                        "ON CONFLICT (code) DO NOTHING"
                    ), {"c": code, "l": pid})
            db.execute(text("ALTER TABLE role_profiles DROP COLUMN cell"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cells table migration skipped: {exc}")
    finally:
        db.close()


def migrate_cells_leaders_columns() -> None:
    """2026-07-23 cells/leaders model: cells.code becomes verifix_code and the
    table gains nullable sap_code + per-language workshop names; role_profiles
    gain nullable per-language name columns (`name` stays canonical uz-Latin).
    Leader name columns backfill once from any existing name.{canonical}
    translation overrides. Idempotent; runs after migrate_cells_table."""
    db = SessionLocal()
    try:
        old_col = db.execute(text(
            "SELECT 1 FROM information_schema.columns "
            "WHERE table_name='cells' AND column_name='code'"
        )).first()
        if old_col:
            db.execute(text("ALTER TABLE cells RENAME COLUMN code TO verifix_code"))
        for col in ("sap_code", "name_workshop_uz", "name_workshop_uz_cyrl",
                    "name_workshop_ru", "name_workshop_en"):
            db.execute(text(f"ALTER TABLE cells ADD COLUMN IF NOT EXISTS {col} VARCHAR"))
        for col in ("name_uz_cyrl", "name_ru", "name_en"):
            db.execute(text(f"ALTER TABLE role_profiles ADD COLUMN IF NOT EXISTS {col} VARCHAR"))
        for col, lang in (("name_uz_cyrl", "uz_cyrl"), ("name_ru", "ru"), ("name_en", "en")):
            db.execute(text(
                f"UPDATE role_profiles p SET {col} = t.value FROM translations t "
                f"WHERE p.{col} IS NULL AND t.lang = :lang "
                f"AND t.key = 'name.' || p.name AND t.value <> ''"
            ), {"lang": lang})
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cells/leaders columns migration skipped: {exc}")
    finally:
        db.close()


def migrate_cell_ojidaniya_percat() -> None:
    """TEST-table redesign (2026-07-28): cell_ojidaniya moved from one JSONB row
    per (cell,date,shift) to one row per (cell,date,category) with a per-category
    required note. The table only ever held manual TEST entries (never the sheets
    pipeline), so a legacy-schema table is dropped and rebuilt. Idempotent."""
    from sqlalchemy import inspect as sa_inspect
    from app.database import engine
    from app.models import CellOjidaniya
    insp = sa_inspect(engine)
    if "cell_ojidaniya" in insp.get_table_names():
        cols = {c["name"] for c in insp.get_columns("cell_ojidaniya")}
        if "category" not in cols:  # legacy JSONB schema → rebuild
            db = SessionLocal()
            try:
                db.execute(text("DROP TABLE cell_ojidaniya"))
                db.commit()
            finally:
                db.close()
    CellOjidaniya.__table__.create(bind=engine, checkfirst=True)


def migrate_cell_perenaladka() -> None:
    """2026-08-01: the «Perenaladka» tab of the idle-cell TEST page — one
    changeover-minutes row per (cell, date). New table only, no data to move."""
    from app.database import engine
    from app.models import CellPerenaladka
    CellPerenaladka.__table__.create(bind=engine, checkfirst=True)


def migrate_idle_interval_status() -> None:
    """2026-08-21: an ojidaniya filed by a LEADER is a REQUEST until the cell's
    brigadir or an admin confirms it — ``cell_ojidaniya_intervals`` gains
    ``status`` plus who decided it, when, and why it was refused.

    Every row that already exists is ``approved``: it was filed under the
    direct-write rule this replaces, and back-dating it to "pending" would take
    a day's downtime off the register and hand a brigadir a queue of entries
    nobody ever meant to ask them about. The backfill therefore targets NULLs
    only — it must never revisit a row an operator has since decided.

    The table itself comes from ``create_all``, so only the columns are added
    here. Idempotent; safe on a box that has already run it."""
    db = SessionLocal()
    try:
        for ddl in (
            "ALTER TABLE cell_ojidaniya_intervals ADD COLUMN IF NOT EXISTS status VARCHAR DEFAULT 'approved'",
            "ALTER TABLE cell_ojidaniya_intervals ADD COLUMN IF NOT EXISTS decided_by_profile VARCHAR",
            "ALTER TABLE cell_ojidaniya_intervals ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ",
            "ALTER TABLE cell_ojidaniya_intervals ADD COLUMN IF NOT EXISTS decision_note TEXT",
        ):
            db.execute(text(ddl))
        db.execute(text(
            "UPDATE cell_ojidaniya_intervals SET status = 'approved' WHERE status IS NULL"))
        db.execute(text(
            "ALTER TABLE cell_ojidaniya_intervals ALTER COLUMN status SET NOT NULL"))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_cellojint_date_status "
            "ON cell_ojidaniya_intervals (date, status)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] idle-interval status migration skipped: {exc}")
    finally:
        db.close()


IDLE_REQUESTS_AUTO_APPROVED_FLAG = "idle_requests_auto_approved_2026_08_22_v1"


def approve_pending_idle_requests() -> None:
    """2026-08-22: the approval step on /idle-cell is REMOVED — a leader's
    ojidaniya counts the moment it is saved, and the unit's brigadir is told of
    it instead of asked about it.

    The request regime lived exactly one day (2026-08-21), and whatever it left
    ``pending`` would now sit in a state nothing reads and nothing can decide:
    the decide endpoints are gone, so those rows would be invisible to every
    listing, absent from every total, and un-fixable by anyone. They were
    honest entries that a brigadir simply had not got to, so they become
    ``approved`` — the same answer «tasdiqlash hammasini» would have given.
    ``rejected`` rows are NOT touched: a refusal somebody actually made stays a
    refusal, visible with its reason.

    Flag-guarded so it runs exactly once; the count is logged so the boot line
    says what moved. Running it twice would be harmless (nothing writes
    ``pending`` any more), but a flag keyed to the date records WHEN the rule
    changed, which is what an auditor reading the table later needs."""
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=IDLE_REQUESTS_AUTO_APPROVED_FLAG).first():
            return
        res = db.execute(text(
            "UPDATE cell_ojidaniya_intervals SET status = 'approved' WHERE status = 'pending'"))
        moved = res.rowcount if res.rowcount is not None and res.rowcount >= 0 else 0
        db.add(AppSetting(key=IDLE_REQUESTS_AUTO_APPROVED_FLAG, value="1"))
        db.commit()
        print(f"[startup] idle-cell approval removed: {moved} pending request(s) approved")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] idle-cell pending auto-approve skipped: {exc}")
    finally:
        db.close()


def migrate_cell_supervisor_column() -> None:
    """2026-07-27: cells gain a direct supervisor link (manager_id → managers.id,
    nullable). A cell now belongs to a supervisor independently of its leader —
    leaderless cells can still name their owning unit, and going forward the
    leader is optional. Existing rows backfill their supervisor from the owning
    leader's unit (role_profiles.manager_id); leaderless rows stay NULL until an
    admin sets one. Idempotent; runs after migrate_cells_leaders_columns."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE cells ADD COLUMN IF NOT EXISTS manager_id INTEGER"))
        # The backfill that copied a leader's unit onto a unit-less cell at every
        # boot is GONE (2026-10-12, the Verifix live sync's ruling 3: a leader
        # never carries a cell to their unit, and a cell's unit is a DATED link —
        # an undated column write rewrites every past day of the cell). Every
        # cell it could reach had been reached by the boots before.
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell supervisor column migration skipped: {exc}")
    finally:
        db.close()


def migrate_cell_in_load_column() -> None:
    """2026-07-31: «counts in загрузка» becomes an explicit per-cell flag instead
    of being derived from "the cell has a supervisor". Every existing row starts
    FALSE by deliberate choice — the admin ticks the cells that belong in the
    load one at a time on /cells/:id, rather than inheriting a set nobody chose.
    Idempotent; runs after migrate_cell_supervisor_column."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE cells ADD COLUMN IF NOT EXISTS in_load BOOLEAN NOT NULL DEFAULT FALSE"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell in_load column migration skipped: {exc}")
    finally:
        db.close()


def add_late_proof_provenance() -> None:
    """2026-08-30: a late proof's photos say WHICH DOOR they came through.

    Three nullable columns on `leader_late_proof_media` — `source`
    ("camera" | "upload"), `captured_at` and `stamp`. `create_all` builds the
    table on a fresh box but never ALTERs an existing one, and this feature's
    first cut shipped the table without them.

    They exist because the reviewer has to SEE the difference. A shot taken in
    the app carries a clock the leader could not author; a file they chose
    carries nothing this platform can vouch for. Rendering the two identically
    on the brigadir's card would teach reviewers that the stamp is decorative —
    the one way offering both doors could weaken the camera feature.

    NULL reads as "uploaded", which is what every row written before the camera
    door existed actually was. Idempotent, so it needs no one-shot flag; the
    draft-roll table `leader_late_proof_shots` comes from create_all.
    """
    db = SessionLocal()
    try:
        for col, typ in (("source", "VARCHAR(10)"),
                         ("captured_at", "TIMESTAMP WITH TIME ZONE"),
                         ("stamp", "VARCHAR(40)")):
            db.execute(text("ALTER TABLE leader_late_proof_media "
                            f"ADD COLUMN IF NOT EXISTS {col} {typ}"))
        db.commit()
        print("[startup] late-proof media: provenance columns present")
    except Exception as exc:
        db.rollback()
        print(f"[startup] late-proof provenance migration skipped: {exc}")
    finally:
        db.close()


LATE_PROOF_DUE_BACKFILL_FLAG = "leader_late_proof_due_at_2026_09_04_v1"


def add_late_proof_timing() -> None:
    """2026-09-04: a late proof says HOW LATE it was, and when it was sent.

    Two nullable columns and one backfill. `create_all` builds a table on a
    fresh box but never ALTERs an existing one, so without this the filing has
    nowhere to record either fact.

    1. `leader_late_proofs.due_at` — the deadline as an INSTANT. The row already
       carried `deadline` ("HH:MM"), which a human can read and nothing can
       subtract: which DAY that hour falls on is the shift anchor's answer, so
       «09:00» sits on the report day or the next depending on the task's own
       range. Snapshotted rather than re-derived, for the same reason `deadline`
       is — a window edited next week must not restate how late somebody was
       last week.

    2. `leader_late_proof_media.received_at` — when the server got that photo.
       The draft roll knew it and `create` deleted the row that held it, so an
       UPLOADED photo reached the reviewer carrying no instant at all: the one
       thing the card exists to show. Not backfillable for the same reason —
       the shot that knew the answer is gone — so old photos stay NULL and the
       card prints the filing time alone for them.

    The backfill is what the flag is for. Every row filed before this shipped is
    placed by resolving that leader's config as it stands NOW, which is the only
    source there is; where a task has since been reconfigured the instant may be
    a little off, and `late_minutes` refuses a negative result rather than
    reporting a late filing as early. A row whose leader, config or task can no
    longer be read stays NULL and reads as "we cannot say", never as "on time".

    Changing what this does needs a NEW flag key — the old "already ran" mark
    makes an edited version a no-op on every box that has booted once.
    """
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE leader_late_proofs "
                        "ADD COLUMN IF NOT EXISTS due_at TIMESTAMP WITH TIME ZONE"))
        db.execute(text("ALTER TABLE leader_late_proof_media "
                        "ADD COLUMN IF NOT EXISTS received_at TIMESTAMP WITH TIME ZONE"))
        db.commit()
        print("[startup] late-proof timing: columns present")
    except Exception as exc:
        db.rollback()
        print(f"[startup] late-proof timing migration skipped: {exc}")
        db.close()
        return

    try:
        if db.query(AppSetting).filter_by(key=LATE_PROOF_DUE_BACKFILL_FLAG).first():
            return
        from app.models import LeaderLateProof
        from app.services import leader_close, leader_tasks

        rows = (db.query(LeaderLateProof)
                .filter(LeaderLateProof.due_at.is_(None)).all())
        placed = 0
        if rows:
            profs = {p.id: p for p in db.query(RoleProfile)
                     .filter(RoleProfile.id.in_({r.leader_id for r in rows})).all()}
            cfgs: dict[tuple[int, int | None], dict] = {}
            for r in rows:
                prof = profs.get(r.leader_id)
                if not prof:
                    continue
                key = (r.leader_id, r.shift)
                if key not in cfgs:
                    try:
                        cfgs[key] = leader_tasks.effective_leader_config(
                            db, prof, r.shift)
                    except Exception:
                        cfgs[key] = {}
                entry = (cfgs[key] or {}).get(r.task_id)
                if not entry:
                    continue
                due = leader_close.due_at(entry, r.shift, r.date)
                if due is not None:
                    r.due_at = due
                    placed += 1
        db.add(AppSetting(key=LATE_PROOF_DUE_BACKFILL_FLAG, value="1"))
        db.commit()
        print(f"[startup] late-proof due_at backfilled: {placed}/{len(rows)}")
    except Exception as exc:
        db.rollback()
        print(f"[startup] late-proof due_at backfill skipped: {exc}")
    finally:
        db.close()


def merge_brigadir_tasks_page() -> None:
    """2026-09-04: the two task boards became ONE page under the one page key
    ``tasks``, and ``brigadir-tasks`` left ``permissions.PAGE_KEYS``. Two
    records still spell the old key, and each would silently cost somebody a
    page they held:

    1. The saved Access matrix. ``get_page_access`` drops unknown keys and lets
       a stored per-page list shadow the code default — so a matrix saved while
       shift managers held «brigadir-tasks» and not «tasks» would, unfolded,
       lock every shift manager out of the merged board on the next request.
       The old key's roles are folded INTO the ``tasks`` list and the old key
       is removed from the blob.
    2. Per-person page grants (``page.view.brigadir-tasks``, on profiles and on
       accounts). A GRANT is renamed to ``page.view.tasks`` where the holder
       has no such row yet (its scope carried), and dropped where they do —
       the existing row already opens the merged page and the unique key
       forbids two. A DENY is dropped, not renamed: it said «not the brigadir
       board», and the only page it could now close is the merged one, which
       would take away the leader tasks the person was never blocked from.

    No flag: the trigger state — the old key present anywhere — cannot recur,
    since nothing writes it any more, so a second pass finds nothing to do.
    """
    import json
    from app.models import ProfilePermission, UserCapability
    from app.permissions import DEFAULT_PAGE_ACCESS, SETTING_KEY

    OLD_PAGE, NEW_PAGE = "brigadir-tasks", "tasks"
    OLD_CAP, NEW_CAP = f"page.view.{OLD_PAGE}", f"page.view.{NEW_PAGE}"
    db = SessionLocal()
    try:
        folded = None
        row = db.query(AppSetting).filter(AppSetting.key == SETTING_KEY).first()
        if row:
            try:
                blob = json.loads(row.value or "{}")
            except (ValueError, TypeError):
                blob = None
            if isinstance(blob, dict) and OLD_PAGE in blob:
                old = blob.pop(OLD_PAGE)
                old = old if isinstance(old, list) else []
                cur = blob.get(NEW_PAGE)
                if not isinstance(cur, list):
                    cur = list(DEFAULT_PAGE_ACCESS.get(NEW_PAGE, []))
                folded = cur + [r for r in old if r not in cur]
                blob[NEW_PAGE] = folded
                row.value = json.dumps(blob)

        moved = {}
        for model, holder_col in ((ProfilePermission, "profile_key"),
                                  (UserCapability, "telegram_id")):
            renamed = dropped = 0
            for r in db.query(model).filter(model.capability == OLD_CAP).all():
                holder = getattr(r, holder_col)
                if r.mode == "grant":
                    has = db.query(model).filter(
                        getattr(model, holder_col) == holder,
                        model.capability == NEW_CAP,
                    ).first()
                    if has is None:
                        r.capability = NEW_CAP
                        renamed += 1
                        continue
                db.delete(r)
                dropped += 1
            moved[model.__tablename__] = (renamed, dropped)
        db.commit()
        if folded is not None or any(v != (0, 0) for v in moved.values()):
            print(f"[startup] brigadir-tasks page folded into tasks: "
                  f"matrix={folded} grants={moved}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] brigadir-tasks page merge skipped: {exc}")
    finally:
        db.close()


def merge_leader_kpi_pages() -> None:
    """2026-10-19: the three leaders' KPI pages — «Ishchi havotirlari»
    (``worker-concerns``), «Kadrlar qo'nimsizligi» (``turnover``) and «Yot
    jismlar» (``foreign-objects``) — became ONE page under the one page key
    ``leaders-kpi``, and the three keys left ``permissions.PAGE_KEYS``.

    The operator's call at the merge: the merged page is ADMIN-ONLY until it is
    opened on the Access tab, so the stored matrix's roles under the three old
    keys are DROPPED, not folded (the ``brigadir-tasks`` → ``tasks`` fold
    carried them; this one deliberately does not). Two records still spell
    the old keys and are tidied so nothing stale lingers:

    1. The saved Access matrix: the three keys are removed from the blob
       (``get_page_access`` would ignore them anyway).
    2. Per-person page grants (``page.view.<old>``, on profiles and on
       accounts). A GRANT is a person's explicit decision, so it is renamed
       to ``page.view.leaders-kpi`` where the holder has no such row yet (its
       scope carried) and dropped where they do; a DENY is dropped — the only
       page it could now close is the merged one.

    No flag: the trigger state — an old key present anywhere — cannot recur,
    since nothing writes it any more, so a second pass finds nothing to do.
    """
    import json
    from app.models import ProfilePermission, UserCapability
    from app.permissions import SETTING_KEY

    # `category-compliance` (the 4th KPI, v4.292.0) joined the merged page the
    # same day; its key never reached a nav row, so it is folded here as well.
    OLD_PAGES = ("worker-concerns", "turnover", "foreign-objects", "category-compliance")
    NEW_PAGE = "leaders-kpi"
    NEW_CAP = f"page.view.{NEW_PAGE}"
    db = SessionLocal()
    try:
        dropped_keys = []
        row = db.query(AppSetting).filter(AppSetting.key == SETTING_KEY).first()
        if row:
            try:
                blob = json.loads(row.value or "{}")
            except (ValueError, TypeError):
                blob = None
            if isinstance(blob, dict):
                for old in OLD_PAGES:
                    if old in blob:
                        blob.pop(old)
                        dropped_keys.append(old)
                if dropped_keys:
                    row.value = json.dumps(blob)

        moved = {}
        old_caps = [f"page.view.{o}" for o in OLD_PAGES]
        for model, holder_col in ((ProfilePermission, "profile_key"),
                                  (UserCapability, "telegram_id")):
            renamed = dropped = 0
            for r in db.query(model).filter(model.capability.in_(old_caps)).all():
                holder = getattr(r, holder_col)
                if r.mode == "grant":
                    has = db.query(model).filter(
                        getattr(model, holder_col) == holder,
                        model.capability == NEW_CAP,
                    ).first()
                    if has is None:
                        r.capability = NEW_CAP
                        renamed += 1
                        continue
                db.delete(r)
                dropped += 1
            moved[model.__tablename__] = (renamed, dropped)
        db.commit()
        if dropped_keys or any(v != (0, 0) for v in moved.values()):
            print(f"[startup] leaders' KPI pages merged into leaders-kpi: "
                  f"matrix_dropped={dropped_keys} grants={moved}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] leaders-kpi page merge skipped: {exc}")
    finally:
        db.close()


DISPUTE_STAGES_FLAG = "leader_dispute_stages_2026_08_30_v1"


def migrate_dispute_stages() -> None:
    """2026-08-30: an objection to an AI rejection became a THREE-stage chain —
    leader files → the unit's brigadir rejects or uplifts with their own case →
    an admin rules with both notes in front of them (`services/leader_dispute`).

    Two jobs, and the second one is the whole point of the flag.

    1. The five stage-1 columns. `create_all` builds the table on a fresh box
       but never ALTERs an existing one, so without this the brigadir's ruling
       has nowhere to be written. Idempotent on its own.

    2. Every row filed under the OLD one-stage flow is placed in the new
       vocabulary. Those rows were ALL filed by a brigadir and were ALL waiting
       on an admin, which in the new chain is exactly "entered at the admin
       stage" — so a `pending` row becomes `admin`, its text becomes the uplift
       note it always was, and the brigadir who typed it is stamped as the
       person who passed it up. Nothing is invented and nothing is lost: the
       filer stays in `requested_by_*`, so a card can still say whose words
       these are rather than printing a brigadir's paraphrase as a leader's.

       `reason` is deliberately left in place as well. It is "the text this row
       was filed with", every earlier reader knows it under that name, and
       blanking it to make room for a leader note nobody ever wrote would turn
       a readable history into an empty column.

    Settled rows (`approved` / `rejected` / `cancelled`) already mean in the new
    vocabulary exactly what they meant in the old one and are not touched.

    Flag-guarded because step 2 must not run twice: a second pass would find
    rows legitimately sitting at `supervisor` — a leader's objection waiting on
    their brigadir — and there is nothing to distinguish them from the ones it
    placed. Changing what this does needs a NEW flag key, or the old "already
    ran" mark makes it a no-op on every box that has booted once.
    """
    db = SessionLocal()
    try:
        for col, typ in (("sup_action", "VARCHAR(10)"),
                         ("sup_note", "TEXT"),
                         ("sup_by_name", "VARCHAR(160)"),
                         ("sup_by_telegram", "BIGINT"),
                         ("sup_at", "TIMESTAMP WITH TIME ZONE")):
            db.execute(text("ALTER TABLE leader_ai_disputes "
                            f"ADD COLUMN IF NOT EXISTS {col} {typ}"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] dispute stage columns skipped: {exc}")
        db.close()
        return
    try:
        if db.query(AppSetting).filter_by(key=DISPUTE_STAGES_FLAG).first():
            db.close()
            return
        moved = db.execute(text(
            "UPDATE leader_ai_disputes SET "
            "  status = 'admin', "
            "  sup_action = 'uplifted', "
            "  sup_note = reason, "
            "  sup_by_name = requested_by_name, "
            "  sup_by_telegram = requested_by_telegram, "
            "  sup_at = requested_at "
            "WHERE status = 'pending'"
        )).rowcount
        db.add(AppSetting(key=DISPUTE_STAGES_FLAG, value="1"))
        db.commit()
        print(f"[startup] dispute stages: {moved} pending objection(s) placed "
              f"at the admin stage")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] dispute stage migration skipped: {exc}")
    finally:
        db.close()


APPEAL_CHAT_FLAG = "appeal_chat_backfill_2026_09_26_v1"


def backfill_appeal_threads() -> None:
    """2026-09-26: objections and late proofs are argued as a CHAT
    (`services/leader_appeal_chat`). Every appeal filed before that already
    carries its steps in columns — the filing text, the brigadir's ruling and
    note, the admin's ruling and note — and this writes each as the thread entry
    it would have been, stamped with its original time and author, so an old
    appeal opens onto its own history instead of an empty chat.

    Nothing on the appeal rows is changed; only `leader_appeal_messages` gains
    rows, and only for threads that have none. What the columns cannot say is
    not invented: a pre-chat undo (`cancelled`) overwrote the ruling it took
    back, so it becomes one «undone» entry and the lost ruling stays lost. A
    supervisor's or admin's own filing IS its uplift, so it is not written a
    second time as one.

    Flag-guarded; changing what it writes needs a NEW flag key.
    """
    from app.models import LeaderAiDispute, LeaderAppealMessage, LeaderLateProof
    from app.services import leader_appeal_chat as chat
    from app.services import leader_dispute
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=APPEAL_CHAT_FLAG).first():
            return
        admin_tids = {a.telegram_id for a in db.query(Admin).all() if a.telegram_id}

        def role_of(tid, fallback):
            return "admin" if tid and int(tid) in admin_tids else fallback

        def has_thread(thread, tid):
            return db.query(LeaderAppealMessage.id).filter_by(
                thread=thread, thread_id=tid).first() is not None

        nd = nl = 0
        for d in db.query(LeaderAiDispute).order_by(LeaderAiDispute.id).all():
            if has_thread(chat.DISPUTE, d.id):
                continue
            filer_role = (str(d.requested_by_profile or "").split(":")[0]
                          or "supervisor")
            chat.add(db, chat.DISPUTE, d.id, kind=chat.FILED, text=d.reason,
                     author_profile=d.requested_by_profile,
                     author_name=d.requested_by_name, author_role=filer_role,
                     author_telegram=d.requested_by_telegram, at=d.requested_at)
            own_filing_uplift = (d.sup_action == "uplifted"
                                 and filer_role != "leader"
                                 and leader_dispute.sup_case(d) is None)
            if d.sup_action and not own_filing_uplift:
                chat.add(db, chat.DISPUTE, d.id,
                         kind=(chat.UPLIFTED if d.sup_action == "uplifted"
                               else chat.SUP_REJECTED),
                         text=leader_dispute.sup_case(d),
                         author_name=d.sup_by_name,
                         author_role=role_of(d.sup_by_telegram, "supervisor"),
                         author_telegram=d.sup_by_telegram, at=d.sup_at)
            if d.status in ("approved", "rejected") and d.decided_at is not None:
                chat.add(db, chat.DISPUTE, d.id, kind=d.status,
                         text=d.decision_note, author_name=d.decided_by_name,
                         author_role="admin",
                         author_telegram=d.decided_by_telegram, at=d.decided_at)
            elif d.status == "cancelled":
                chat.add(db, chat.DISPUTE, d.id, kind=chat.UNDONE, text=None,
                         author_name=d.decided_by_name, author_role="admin",
                         author_telegram=d.decided_by_telegram,
                         at=d.decided_at or d.requested_at)
            nd += 1
        for r in db.query(LeaderLateProof).order_by(LeaderLateProof.id).all():
            if has_thread(chat.LATE, r.id):
                continue
            chat.add(db, chat.LATE, r.id, kind=chat.FILED, text=r.reason,
                     author_profile=f"leader:{r.leader_id}" if r.leader_id else None,
                     author_name=r.leader_name, author_role="leader",
                     at=r.created_at)
            if r.sup_action:
                chat.add(db, chat.LATE, r.id,
                         kind=(chat.UPLIFTED if r.sup_action == "uplifted"
                               else chat.SUP_REJECTED),
                         text=r.sup_note, author_name=r.sup_by_name,
                         author_role=role_of(r.sup_by_telegram, "supervisor"),
                         author_telegram=r.sup_by_telegram, at=r.sup_at)
            if r.adm_action:
                chat.add(db, chat.LATE, r.id, kind=r.adm_action,
                         text=r.adm_note, author_name=r.adm_by_name,
                         author_role="admin", author_telegram=r.adm_by_telegram,
                         at=r.adm_at)
            nl += 1
        db.add(AppSetting(key=APPEAL_CHAT_FLAG, value="1"))
        db.commit()
        print(f"[startup] appeal chat: {nd} objection and {nl} late-proof "
              f"thread(s) written from their columns")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] appeal chat backfill skipped: {exc}")
    finally:
        db.close()


APPEAL_CHAT_REPAIR_FLAG = "appeal_chat_repair_2026_09_26_v1"


def repair_appeal_threads() -> None:
    """Fill the steps an appeal thread is MISSING, by kind — the follow-up to
    `backfill_appeal_threads`.

    The backfill skipped every thread that already held an entry, and on
    2026-09-26 the chat's service code reached production about twenty minutes
    before the backfill did: a ruling made in that window wrote its own entry,
    so its thread was skipped and has no opening message. This walks every
    appeal and adds, at their original instants, only the step entries its
    thread lacks — `filed`, the brigadir's ruling, the admin's ruling, a
    pre-chat undo — never a second copy of one it has. Threads the backfill
    wrote completely gain nothing. Flag-guarded; a change needs a NEW key.
    """
    from app.models import LeaderAiDispute, LeaderAppealMessage, LeaderLateProof
    from app.services import leader_appeal_chat as chat
    from app.services import leader_dispute
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=APPEAL_CHAT_REPAIR_FLAG).first():
            return
        admin_tids = {a.telegram_id for a in db.query(Admin).all() if a.telegram_id}

        def role_of(tid, fallback):
            return "admin" if tid and int(tid) in admin_tids else fallback

        def kinds(thread, tid):
            return {k for (k,) in db.query(LeaderAppealMessage.kind).filter_by(
                thread=thread, thread_id=tid).all()}

        added = 0
        for d in db.query(LeaderAiDispute).order_by(LeaderAiDispute.id).all():
            have = kinds(chat.DISPUTE, d.id)
            filer_role = (str(d.requested_by_profile or "").split(":")[0]
                          or "supervisor")
            if chat.FILED not in have:
                chat.add(db, chat.DISPUTE, d.id, kind=chat.FILED, text=d.reason,
                         author_profile=d.requested_by_profile,
                         author_name=d.requested_by_name, author_role=filer_role,
                         author_telegram=d.requested_by_telegram, at=d.requested_at)
                added += 1
            own_filing_uplift = (d.sup_action == "uplifted" and filer_role != "leader"
                                 and leader_dispute.sup_case(d) is None)
            if (d.sup_action and not own_filing_uplift
                    and not have & {chat.UPLIFTED, chat.SUP_REJECTED}):
                chat.add(db, chat.DISPUTE, d.id,
                         kind=(chat.UPLIFTED if d.sup_action == "uplifted"
                               else chat.SUP_REJECTED),
                         text=leader_dispute.sup_case(d), author_name=d.sup_by_name,
                         author_role=role_of(d.sup_by_telegram, "supervisor"),
                         author_telegram=d.sup_by_telegram, at=d.sup_at)
                added += 1
            if (d.status in ("approved", "rejected") and d.decided_at is not None
                    and d.status not in have):
                chat.add(db, chat.DISPUTE, d.id, kind=d.status, text=d.decision_note,
                         author_name=d.decided_by_name, author_role="admin",
                         author_telegram=d.decided_by_telegram, at=d.decided_at)
                added += 1
            if d.status == "cancelled" and chat.UNDONE not in have:
                chat.add(db, chat.DISPUTE, d.id, kind=chat.UNDONE, text=None,
                         author_name=d.decided_by_name, author_role="admin",
                         author_telegram=d.decided_by_telegram,
                         at=d.decided_at or d.requested_at)
                added += 1
        for r in db.query(LeaderLateProof).order_by(LeaderLateProof.id).all():
            have = kinds(chat.LATE, r.id)
            if chat.FILED not in have:
                chat.add(db, chat.LATE, r.id, kind=chat.FILED, text=r.reason,
                         author_profile=f"leader:{r.leader_id}" if r.leader_id else None,
                         author_name=r.leader_name, author_role="leader",
                         at=r.created_at)
                added += 1
            if r.sup_action and not have & {chat.UPLIFTED, chat.SUP_REJECTED}:
                chat.add(db, chat.LATE, r.id,
                         kind=(chat.UPLIFTED if r.sup_action == "uplifted"
                               else chat.SUP_REJECTED),
                         text=r.sup_note, author_name=r.sup_by_name,
                         author_role=role_of(r.sup_by_telegram, "supervisor"),
                         author_telegram=r.sup_by_telegram, at=r.sup_at)
                added += 1
            if r.adm_action and r.adm_action not in have:
                chat.add(db, chat.LATE, r.id, kind=r.adm_action, text=r.adm_note,
                         author_name=r.adm_by_name, author_role="admin",
                         author_telegram=r.adm_by_telegram, at=r.adm_at)
                added += 1
        db.add(AppSetting(key=APPEAL_CHAT_REPAIR_FLAG, value="1"))
        db.commit()
        print(f"[startup] appeal chat repair: {added} missing step entr(ies) written")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] appeal chat repair skipped: {exc}")
    finally:
        db.close()


PRE_SEP_APPEALS_FLAG = "pre_sep_appeals_purge_2026_09_21_v1"


def purge_pre_september_appeals() -> None:
    """2026-09-21, the operator: delete every objection to the AI about a day
    before 1 September — anything before September doesn't count — and the
    late proofs with them, reasons included.

    For every checklist day before `leader_dispute.APPEALS_FROM` this deletes:

    - every objection to an AI rejection (`leader_ai_disputes`), WHATEVER its
      state — open at either stage, approved, refused or cancelled;
    - every late proof (`leader_late_proofs`) with its photos
      (`leader_late_proof_media`, a NO ACTION FK, so the photos go first), and
      any draft roll still sitting on such a day (`leader_late_proof_shots`);
    - the `approval_notices` rows tracking their Telegram cards. Forgotten, not
      edited — the `approvals.forget_notices` rule for a record deleted
      outright: a tap on an old card finds no row and answers «already
      handled», so nothing can be ruled off one.

    **NO SCORE MOVES, and that is deliberate.** An approved objection gave its
    task the weight back through `LeaderAiReview.resolution`, an approved late
    proof through a `LeaderTaskOverride`; both are rows of their own and both
    are left exactly as they are, so a point somebody was already given stays
    given. What goes is the paper trail and the queue, which is what was asked
    for. The filing doors refuse those days from this same deploy
    (`leader_dispute.appealable`), so the two queues cannot refill.

    ONE transaction with the flag inside it: a pass that fails part-way leaves
    nothing half-deleted and is simply retried by the next boot. Changing what
    it deletes needs a NEW flag key.
    """
    from sqlalchemy import func, select

    from app.models import (
        ApprovalNotice, LeaderAiDispute, LeaderLateProof, LeaderLateProofMedia,
        LeaderLateProofShot, LeaderTaskDay,
    )
    from app.services import action_log
    from app.services.leader_dispute import APPEALS_FROM

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PRE_SEP_APPEALS_FLAG).first():
            return
        d_ids = [i for (i,) in db.query(LeaderAiDispute.id)
                 .filter(LeaderAiDispute.date < APPEALS_FROM).all()]
        l_ids = [i for (i,) in db.query(LeaderLateProof.id)
                 .filter(LeaderLateProof.date < APPEALS_FROM).all()]
        d_states = dict(db.query(LeaderAiDispute.status, func.count())
                        .filter(LeaderAiDispute.date < APPEALS_FROM)
                        .group_by(LeaderAiDispute.status).all())
        l_states = dict(db.query(LeaderLateProof.status, func.count())
                        .filter(LeaderLateProof.date < APPEALS_FROM)
                        .group_by(LeaderLateProof.status).all())

        notices = photos = drafts = 0
        # `approval_notices.ref` is a plain STRING with no FK, so the notices
        # are matched by the ids gathered above, before their rows go.
        if d_ids:
            notices += (db.query(ApprovalNotice)
                        .filter(ApprovalNotice.kind.in_(
                                    ("leader_dispute", "leader_dispute_sup")),
                                ApprovalNotice.ref.in_([str(i) for i in d_ids]))
                        .delete(synchronize_session=False))
            (db.query(LeaderAiDispute)
             .filter(LeaderAiDispute.id.in_(d_ids))
             .delete(synchronize_session=False))
        if l_ids:
            notices += (db.query(ApprovalNotice)
                        .filter(ApprovalNotice.kind.in_(
                                    ("leader_lateproof_sup", "leader_lateproof_adm")),
                                ApprovalNotice.ref.in_([str(i) for i in l_ids]))
                        .delete(synchronize_session=False))
            photos = (db.query(LeaderLateProofMedia)
                      .filter(LeaderLateProofMedia.late_id.in_(l_ids))
                      .delete(synchronize_session=False))
            (db.query(LeaderLateProof)
             .filter(LeaderLateProof.id.in_(l_ids))
             .delete(synchronize_session=False))
        drafts = (db.query(LeaderLateProofShot)
                  .filter(LeaderLateProofShot.day_id.in_(
                      select(LeaderTaskDay.id)
                      .where(LeaderTaskDay.date < APPEALS_FROM)))
                  .delete(synchronize_session=False))
        db.add(AppSetting(key=PRE_SEP_APPEALS_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] pre-September appeals purge skipped: {exc}")
        return
    finally:
        db.close()

    def fmt(states: dict) -> str:
        return ", ".join(f"{k} {v}" for k, v in sorted(states.items())) or "none"

    print(f"[startup] pre-September appeals purged (days < {APPEALS_FROM}): "
          f"{len(d_ids)} objection(s) [{fmt(d_states)}], "
          f"{len(l_ids)} late proof(s) [{fmt(l_states)}] with {photos} photo(s), "
          f"{drafts} draft shot(s), {notices} Telegram card record(s)")
    if d_ids or l_ids or drafts:
        action_log.record_system(
            "leader_review", "checklist.appeals_purged",
            details=[("disputes", len(d_ids) or None),
                     ("late_proofs", len(l_ids) or None),
                     ("photos", photos or None), ("drafts", drafts or None),
                     ("notices", notices or None), ("before", APPEALS_FROM)],
            reason=("Operator directive: nothing before 1 September 2026 "
                    "counts — objections and late proofs about those days "
                    "deleted; points already given back were left in place"),
        )


KELISH_START_FLAG = "kelish_marks_start_2026_10_04_v1"
KELISH_START_BACKUP = "kelish_marks_start_2026_10_04_backup"


def purge_kelish_marks_before_start() -> None:
    """2026-10-04, the operator: «Ish grafigi» STARTS today — every mark saved
    on an earlier day (admins trying the page out while it is admin-only) is
    cleared, so the days before the first column read empty.

    «Today» is each cell's own first column at the request (14:20 Tashkent,
    `kelish.shift_days`): 4 October for a day unit and an unassigned cell,
    3 October for a NIGHT unit — its night opened 3 Oct 20:00 and is still its
    today, editable, until 20:00. Fixed dates, never the clock at boot: a pass
    that only lands tomorrow must not clear what was filled in today.

    Marks only: the «+» / «−» roster events are left as they are. The deleted
    rows are kept as JSON in `KELISH_START_BACKUP`, so nothing is beyond
    recovery. ONE transaction with the flag inside it; changing what it
    clears needs a NEW flag key."""
    import json
    from datetime import date, timedelta

    from app.models import Cell, KelishMark, Manager
    from app.services import action_log

    start = date(2026, 10, 4)
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=KELISH_START_FLAG).first():
            return
        night = {cid for (cid,) in db.query(Cell.id)
                 .join(Manager, Manager.id == Cell.manager_id)
                 .filter(Manager.shift == 2).all()}
        gone = [m for m in db.query(KelishMark).filter(KelishMark.day < start).all()
                if m.day < (start - timedelta(days=1) if m.cell_id in night else start)]
        if gone:
            db.add(AppSetting(key=KELISH_START_BACKUP, value=json.dumps([{
                "id": m.id, "cell_id": m.cell_id, "day": m.day.isoformat(),
                "worker_key": m.worker_key, "worker_name": m.worker_name,
                "status": m.status, "set_by_key": m.set_by_key,
                "set_by_name": m.set_by_name,
                "set_at": m.set_at.isoformat() if m.set_at else None,
            } for m in gone], ensure_ascii=False)))
            (db.query(KelishMark)
             .filter(KelishMark.id.in_([m.id for m in gone]))
             .delete(synchronize_session=False))
        db.add(AppSetting(key=KELISH_START_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] kelish marks before the start skipped: {exc}")
        return
    finally:
        db.close()

    cells = len({m.cell_id for m in gone})
    print(f"[startup] kelish: {len(gone)} mark(s) before the start cleared "
          f"on {cells} cell(s)")
    if gone:
        action_log.record_system(
            "attendance", "kelish.marks_cleared",
            details=[("marks", len(gone)), ("cells", cells),
                     ("before", start.isoformat()),
                     ("night_before", (start - timedelta(days=1)).isoformat())],
            reason=("Operator directive: «Ish grafigi» starts on 4 October "
                    "2026 — marks saved on earlier days cleared (copy kept "
                    "in app_settings)"),
        )


def add_attendance_split_columns() -> None:
    """2026-08-30: one worker-day may be SPLIT across two of the unit's own
    cells, so an attendance row has to be able to say it is a FRACTION of a
    person (`hc_weight`) and which row it is the second half of (`split_of`).

    Neither column is NOT NULL and neither carries a DEFAULT, because NULL is
    what carries the meaning: NULL `hc_weight` is one whole person — every row
    that predates this and every unsplit row forever — and NULL `split_of` is
    "not the secondary half", which is true of a normal row and of the PRIMARY
    row of a split alike. A DEFAULT of 1.0 would make "unsplit" and "split whose
    other half went missing" the same stored value.

    DOUBLE PRECISION and not NUMERIC: every headcount accumulator downstream is
    a float, and psycopg hands NUMERIC back as Decimal, which cannot be summed
    into one. The index is what the /staff cell editor walks a pair on."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE attendance ADD COLUMN IF NOT EXISTS "
            "hc_weight DOUBLE PRECISION"
        ))
        db.execute(text(
            "ALTER TABLE attendance ADD COLUMN IF NOT EXISTS "
            "split_of INTEGER"
        ))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_attendance_split_of "
            "ON attendance (split_of)"
        ))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] attendance split columns migration skipped: {exc}")
    finally:
        db.close()


CELL_EXCHANGE_PURGE_FLAG = "cell_exchange_sandbox_purge_2026_08_30_v1"


def purge_cell_exchange_sandbox() -> None:
    """2026-08-30: /staff-cells and its sandbox are gone — the cell-level
    exchange became an ordinary /staff placement, so the pretend documents it
    filed have nothing left to describe.

    Those documents were TEST data by construction: `services/cell_exchange`
    filed them under their own doc types precisely so that no attendance row
    would ever be written from one, and the operator has confirmed they can go.
    What they leave behind is not inert, which is why this deletes more than the
    documents:

    - an `approval_notices` row is a LIVE BUTTON sitting in an admin's Telegram
      chat. Orphan it and the next tap resolves a document that no longer
      exists — so the notices go FIRST, while their refs still name something.
    - a `notifications` row renders through a template registered at IMPORT time
      by the deleted router, so from this deploy the bell has no text for these
      keys at all and would show a blank line in somebody's list.
    - `hr_document_history` hangs off a real ON DELETE CASCADE FK and needs no
      statement of its own.

    The doc types are spelled here as LITERALS on purpose: importing
    `app.services.cell_exchange` for its constants would make boot depend on a
    module this same deploy deletes.

    Flag-guarded because it is a one-shot destructive pass — a rerun would be a
    no-op today but a NEW flag key is required to change what it does, or the
    old "already ran" mark makes the change invisible on every box that has
    booted once. Every statement is wrapped on its own: a table or column that
    is already gone must not stop the rest, and must never block boot."""
    from app.models import ApprovalNotice, Notification

    TEST_DOC_TYPES = ["people_exchange_test", "role_change_test"]
    TEST_NKEYS = ["worker_exchange_test_created",
                  "worker_exchange_test_approved",
                  "worker_exchange_test_cancelled"]

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CELL_EXCHANGE_PURGE_FLAG).first():
            return

        notices = notifs = docs = 0

        # `approval_notices.ref` is a plain STRING with no FK — it holds the
        # document id as text — so the ids are gathered while the documents are
        # still there and matched as strings.
        try:
            ids = [str(i) for (i,) in db.query(HrDocument.id).filter(
                HrDocument.doc_type.in_(TEST_DOC_TYPES)).all()]
            if ids:
                notices = (db.query(ApprovalNotice)
                             .filter(ApprovalNotice.kind == "hr_document",
                                     ApprovalNotice.ref.in_(ids))
                             .delete(synchronize_session=False))
            db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[startup] cell-exchange sandbox notices skipped: {exc}")

        try:
            notifs = (db.query(Notification)
                        .filter(Notification.nkey.in_(TEST_NKEYS))
                        .delete(synchronize_session=False))
            db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[startup] cell-exchange sandbox notifications skipped: {exc}")

        try:
            docs = (db.query(HrDocument)
                      .filter(HrDocument.doc_type.in_(TEST_DOC_TYPES))
                      .delete(synchronize_session=False))
            db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[startup] cell-exchange sandbox documents skipped: {exc}")

        db.add(AppSetting(key=CELL_EXCHANGE_PURGE_FLAG, value="1"))
        db.commit()
        print(f"[startup] cell-exchange sandbox purged: {docs} document(s), "
              f"{notices} approval notice(s), {notifs} notification(s)")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] cell-exchange sandbox purge skipped: {exc}")
    finally:
        db.close()


def add_education_thumb_url() -> None:
    """2026-09-08: «Ta'lim» lessons store their resolved poster URL.

    Loom and Vimeo publish a thumbnail whose URL carries an opaque hash, so it
    has to be looked up per video and kept; only YouTube's is derivable. Adding
    the column is enough — an existing lesson simply reads NULL and draws the
    generic poster until it is next edited, which is the state it was already
    in. Idempotent, so it needs no one-shot flag.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE education_lessons ADD COLUMN IF NOT EXISTS thumb_url TEXT"))
        db.execute(text(
            "ALTER TABLE education_lessons ADD COLUMN IF NOT EXISTS access VARCHAR(16)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] education thumb_url/access migration skipped: {exc}")
    finally:
        db.close()


def add_cell_shift_times() -> None:
    """2026-08-21: cells gain their working START and END clock («Smena
    vaqtlari» admin tab). Two nullable "HH:MM" columns — NULL on both means the
    cell inherits the default of its supervisor's shift — plus the two platform
    defaults themselves, stored as AppSetting rows "HH:MM-HH:MM".

    The seeded pair (shift 1 = 08:00-20:00, shift 2 = 20:00-08:00) is a
    PLACEHOLDER an admin is expected to confirm; it is inserted only when the
    key is absent, so an admin's own value is never overwritten. That
    insert-if-absent is naturally idempotent, so this needs no one-shot flag.
    Runs after migrate_cell_in_load_column."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE cells ADD COLUMN IF NOT EXISTS shift_start VARCHAR(5)"))
        db.execute(text("ALTER TABLE cells ADD COLUMN IF NOT EXISTS shift_end VARCHAR(5)"))
        for key, val in (("cell_hours_shift_1", "08:00-20:00"),
                         ("cell_hours_shift_2", "20:00-08:00")):
            row = db.execute(text("SELECT 1 FROM app_settings WHERE key = :k"),
                             {"k": key}).first()
            if row is None:
                db.execute(text("INSERT INTO app_settings (key, value) VALUES (:k, :v)"),
                           {"k": key, "v": val})
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell shift times migration skipped: {exc}")
    finally:
        db.close()


def add_cell_archive() -> None:
    """2026-10-02: cells can be ARCHIVED (closed) instead of deleted —
    ``archived_at`` (when) and ``archived_by`` (who, a name snapshot). NULL =
    active, which is what every existing row is, so nothing moves. Pure DDL,
    idempotent, no flag."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE cells ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ"))
        db.execute(text("ALTER TABLE cells ADD COLUMN IF NOT EXISTS archived_by VARCHAR"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell archive migration skipped: {exc}")
    finally:
        db.close()


def add_cell_owner_columns() -> None:
    """2026-10-08: a cell carries its «Egasi» beside its «Boshqaruvchi»
    (``leader_id``) — ``cells.owner_id`` (the leader Verifix seats in the cell)
    and ``owner_meta`` (who set it, when, what Verifix said). NULL = no owner,
    which is what every existing row is until the owner pass writes them
    (services/cell_owner_pass.py). Pure DDL, idempotent, no flag. Runs FIRST at
    boot with the other column steps: every ORM read of a cell selects them."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE cells ADD COLUMN IF NOT EXISTS owner_id INTEGER "
            "REFERENCES role_profiles(id) ON DELETE SET NULL"))
        db.execute(text("ALTER TABLE cells ADD COLUMN IF NOT EXISTS owner_meta JSONB"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_cells_owner_id ON cells (owner_id)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell owner migration skipped: {exc}")
    finally:
        db.close()


_VFX_SYNC_DDL = (
    # (table, ((column, type), ...), (index, column) or None)
    ("cells", (("vfx_division_id", "VARCHAR(32)"), ("vfx_meta", "JSONB")),
     ("ix_cells_vfx_division_id", "vfx_division_id")),
    ("role_profiles", (("vfx_employee_id", "VARCHAR(32)"), ("vfx_meta", "JSONB"),
                       ("owes_from", "DATE"), ("name_aliases", "JSONB")),
     ("ix_role_profiles_vfx_employee_id", "vfx_employee_id")),
    ("managers", (("vfx_employee_id", "VARCHAR(32)"), ("vfx_meta", "JSONB"),
                  ("name_aliases", "JSONB")),
     ("ix_managers_vfx_employee_id", "vfx_employee_id")),
)


def add_verifix_sync_columns() -> None:
    """2026-10-12 (Verifix live sync, `services/verifix_sync.py`): the tie of a
    cell (`vfx_division_id`), a profile and a unit (`vfx_employee_id`) to its
    Verifix record, what the sync last saw (`vfx_meta`), a leader's
    `owes_from` and `name_aliases`. NULL everywhere = untied, which is what
    every row is until the tie run. Pure DDL, idempotent, no flag. Runs FIRST
    at boot with the other column steps: every ORM read of these rows selects
    them. The new tables come from `create_all`.

    Shaped for a blue-green boot, where the OLD copy is still serving on these
    very tables: ONE transaction PER TABLE (one transaction over all three
    took cells, then role_profiles, then managers, and lost a deadlock to an
    old-copy request reading them in another order), a `lock_timeout` so a
    waiting ALTER never stalls the old copy's readers queued behind it for
    long, a few tries, and nothing taken at all once a column or index exists
    (ALTER … IF NOT EXISTS takes its ACCESS EXCLUSIVE lock before it looks).
    **A failure is FATAL** — re-raised, so this copy never reports healthy
    without the columns every sign-in reads; the deploy keeps the old copy."""
    _ensure_columns(_VFX_SYNC_DDL, "verifix sync columns")


# 2026-10-14 (late proofs until 24:00 / 12:00, `services/leader_late_proof`):
# a leader's «Kunni yopish» on a per-task day (`finished_at` + `finished_by`),
# and a late proof whose announcement waits for the unit's day to close
# (`held`, `released_at`). Every ORM read of a checklist day or a late proof
# selects them, so they are added FIRST at boot, the lock-safe way.
_LATE_WINDOW_DDL = (
    ("leader_task_days", (("finished_at", "TIMESTAMP WITH TIME ZONE"),
                          ("finished_by", "VARCHAR(160)")), None),
    ("leader_late_proofs", (("held", "BOOLEAN NOT NULL DEFAULT FALSE"),
                            ("released_at", "TIMESTAMP WITH TIME ZONE")), None),
)


def add_late_window_columns() -> None:
    """2026-10-14: the columns the late window needs (`_LATE_WINDOW_DDL`).
    NULL / FALSE on every existing row = never pressed, never held — so a late
    proof filed before this shipped is never announced a second time. Pure
    DDL, idempotent, no flag, FATAL on failure like the Verifix columns: a copy
    that cannot read a checklist day must not report healthy."""
    _ensure_columns(_LATE_WINDOW_DDL, "late window columns")


_DISPUTE_RULING_DDL = (
    ("leader_ai_disputes", (("admin_ruling", "JSONB"),), None),
)


def add_dispute_ruling_column() -> None:
    """2026-10-14: an objection may argue with an ADMIN's «not done» ruling
    (`leader_dispute.KIND_ADMIN`), and `admin_ruling` holds that ruling — and,
    once an approval replaced it, what it replaced, so an undo restores it
    exactly. NULL on every existing row = an objection to the AI or to an
    automatic check, which is all there was. Pure DDL, idempotent, no flag,
    FATAL on failure like the late-window columns: every read of an objection
    selects this column, and the day report reads objections."""
    _ensure_columns(_DISPUTE_RULING_DDL, "dispute ruling column")


def _ensure_columns(spec, label: str) -> None:
    """Add missing columns (and one index per table) for a blue-green boot.

    ONE transaction PER TABLE (one transaction over several tables lost a
    deadlock to an old-copy request reading them in another order), a
    `lock_timeout` so a waiting ALTER never stalls the old copy's readers
    queued behind it for long, a few tries, and nothing taken at all once a
    column or index exists (ALTER … IF NOT EXISTS takes its ACCESS EXCLUSIVE
    lock before it looks). A failure is re-raised."""
    import time as _time
    from sqlalchemy.exc import DBAPIError

    tries = 6
    for table, cols, index in spec:
        for attempt in range(1, tries + 1):
            db = SessionLocal()
            try:
                have = {r[0] for r in db.execute(text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = current_schema() AND table_name = :t"),
                    {"t": table})}
                if not have:
                    break  # no such table — `create_all` makes it whole
                missing = [(c, ty) for c, ty in cols if c not in have]
                need_ix = bool(index) and not db.execute(text(
                    "SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() "
                    "AND tablename = :t AND indexname = :i"),
                    {"t": table, "i": index[0]}).first()
                db.rollback()  # the catalogue reads hold no lock worth keeping
                if not missing and not need_ix:
                    break
                db.execute(text("SET LOCAL lock_timeout = '5s'"))
                for c, ty in missing:
                    db.execute(text(
                        f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {c} {ty}"))
                if need_ix:
                    db.execute(text(
                        f"CREATE INDEX IF NOT EXISTS {index[0]} ON {table} ({index[1]})"))
                db.commit()
                print(f"[startup] {label}: {table} "
                      f"+{[c for c, _ in missing]}{' +index' if need_ix else ''}",
                      flush=True)
                break
            except DBAPIError as exc:
                db.rollback()
                code = getattr(getattr(exc, "orig", None), "pgcode", None)
                # 55P03 lock_not_available · 40P01 deadlock_detected
                if code in ("55P03", "40P01") and attempt < tries:
                    print(f"[startup] {label}: {table} busy "
                          f"({code}), try {attempt}/{tries}", flush=True)
                    _time.sleep(2 * attempt)
                    continue
                print(f"[startup] {label} FAILED on {table}: {exc}",
                      flush=True)
                raise
            finally:
                db.close()


def seed_verifix_sync() -> None:
    """Both halves of the Verifix-sync seed, each under its own flag, then the
    one-person-one-profile index."""
    _seed_verifix_sync_v1()
    _seed_verifix_sync_v2()
    _ensure_vfx_profile_unique()


def _ensure_vfx_profile_unique() -> None:
    """One Verifix person ↔ at most ONE profile per ROLE (a partial unique index
    on `role_profiles (vfx_employee_id, role)`): two writers creating a leader
    profile for one seat at once (the pass, a brigadir's pick) cannot both win.
    Until 2026-11-24 it was one profile at all; a person may now hold one per
    role, tied by hand (`verifix_sync.tie_by_hand`). Idempotent, no flag. A
    unit may share its brigadir with another unit — `managers` gets no index."""
    db = SessionLocal()
    try:
        db.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_role_profiles_vfx_employee_role "
            "ON role_profiles (vfx_employee_id, role) WHERE vfx_employee_id IS NOT NULL"))
        db.execute(text("DROP INDEX IF EXISTS uq_role_profiles_vfx_employee"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] verifix profile unique index skipped: {exc}")
    finally:
        db.close()


def _seed_verifix_sync_v1() -> None:
    """2026-10-12, once (flag claimed inside the transaction): carry what the
    4–8 Oct passes already knew onto the new columns, so the tie run starts
    from it and nothing moves.

    * a profile's / unit's Verifix id from `leader_kind_meta.vfx.id` /
      `supervisor_kind_meta.vfx.id` (made by the strict rules or the
      operator's pins) → `vfx_employee_id`;
    * every cell archived today → one OPEN archive span from the day after its
      archive day (`cell_archive`), so a later restore closes it instead of
      handing the archived days back.
    Never raises."""
    flag = "verifix_sync_seed_2026_10_12_v1"
    db = SessionLocal()
    try:
        claimed = db.execute(text(
            "INSERT INTO app_settings (key, value) VALUES (:k, '1') "
            "ON CONFLICT (key) DO NOTHING RETURNING key"), {"k": flag}).first()
        if not claimed:
            db.rollback()
            return
        prof = db.execute(text(
            "UPDATE role_profiles SET vfx_employee_id = leader_kind_meta->'vfx'->>'id' "
            "WHERE vfx_employee_id IS NULL AND leader_kind_meta->'vfx'->>'id' IS NOT NULL "
            "AND COALESCE(leader_kind_meta->'vfx'->>'found', 'true') <> 'false'")).rowcount
        units = db.execute(text(
            "UPDATE managers SET vfx_employee_id = supervisor_kind_meta->'vfx'->>'id' "
            "WHERE vfx_employee_id IS NULL AND supervisor_kind_meta->'vfx'->>'id' IS NOT NULL "
            "AND COALESCE(supervisor_kind_meta->'vfx'->>'found', 'true') <> 'false'")).rowcount
        spans = db.execute(text(
            "INSERT INTO cell_archive_spans (cell_id, from_day, src, by_name) "
            "SELECT c.id, ((c.archived_at AT TIME ZONE 'Asia/Tashkent')::date + 1), 'seed', "
            "c.archived_by FROM cells c WHERE c.archived_at IS NOT NULL "
            "AND NOT EXISTS (SELECT 1 FROM cell_archive_spans s WHERE s.cell_id = c.id)")).rowcount
        db.commit()
        print(f"[startup] verifix sync seed: {prof} profile ids, {units} unit ids, "
              f"{spans} archive spans")
    except Exception as exc:
        db.rollback()
        print(f"[startup] verifix sync seed skipped: {exc}")
    finally:
        db.close()


def _seed_verifix_sync_v2() -> None:
    """The seed's second half (its own flag, so a box that ran the first half
    gets it too):

    * a Verifix id the 4–8 Oct passes left on TWO profiles (the 4 Oct check
      wrote `vfx` on both of a `shared` pair) is promoted on neither — a pair is
      the tie run's list, never a tie the pass would follow for one of them;
    * the photos the 5 Oct one-shot wrote (its record, `outcome == "set"`, and
      the 12 Oct Kenjayeva fix) are marked as the sync's own
      (`vfx_meta.photo_set = "seeded"`), so the pass may replace them when
      Verifix's photo changes — unless a person uploaded one since (an
      `identity.profile_photo_set` row after the record), which stays theirs.
    Never raises."""
    import json as _json
    flag = "verifix_sync_seed_2026_10_12_v2"
    db = SessionLocal()
    try:
        claimed = db.execute(text(
            "INSERT INTO app_settings (key, value) VALUES (:k, '1') "
            "ON CONFLICT (key) DO NOTHING RETURNING key"), {"k": flag}).first()
        if not claimed:
            db.rollback()
            return
        shared = db.execute(text(
            "UPDATE role_profiles SET vfx_employee_id = NULL "
            "WHERE vfx_employee_id IN (SELECT vfx_employee_id FROM role_profiles "
            "  WHERE vfx_employee_id IS NOT NULL GROUP BY vfx_employee_id HAVING count(*) > 1) "
            "AND NOT EXISTS (SELECT 1 FROM verifix_ties t WHERE t.our_id = role_profiles.id "
            "  AND t.kind IN ('leader', 'profile')) "
            "RETURNING id, name")).all()
        keys = []
        for rec_key in ("verifix_profile_photos_2026_10_05", "leader_photo_kenjayeva_2026_10_12"):
            row = db.execute(text("SELECT value FROM app_settings WHERE key = :k"),
                             {"k": rec_key}).first()
            if not row or not row[0]:
                continue
            try:
                rep = _json.loads(row[0])
            except (TypeError, ValueError):
                continue
            rows = rep.get("rows") if isinstance(rep, dict) and "rows" in rep else [rep]
            for r in rows or []:
                if isinstance(r, dict) and r.get("outcome") == "set" and r.get("key"):
                    keys.append(r["key"])
        marked = 0
        for key in dict.fromkeys(keys):
            role, _, rid = key.partition(":")
            if not rid.isdigit():
                continue
            hand = db.execute(text(
                "SELECT 1 FROM action_logs WHERE action = 'identity.profile_photo_set' "
                "AND target_id = :k AND outcome = 'done' "
                "AND created_at > TIMESTAMPTZ '2026-10-05 00:00+05' LIMIT 1"), {"k": key}).first()
            if hand:
                continue
            table = "managers" if role == "supervisor" else "role_profiles"
            marked += db.execute(text(
                f"UPDATE {table} SET vfx_meta = COALESCE(vfx_meta, '{{}}'::jsonb) "
                "|| jsonb_build_object('photo_set', 'seeded') WHERE id = :i "
                "AND EXISTS (SELECT 1 FROM profile_photos ph WHERE ph.profile_key = :k)"),
                {"i": int(rid), "k": key}).rowcount or 0
        db.commit()
        print(f"[startup] verifix sync seed v2: {len(shared)} shared profile ids dropped"
              + (f" ({', '.join(f'{n} #{i}' for i, n in shared[:20])})" if shared else "")
              + f", {marked} Verifix photos marked as the sync's")
    except Exception as exc:
        db.rollback()
        print(f"[startup] verifix sync seed v2 skipped: {exc}")
    finally:
        db.close()


def add_cell_one_process() -> None:
    """2026-10-10: a cell says whether it works through several processes or is
    specialised for ONE — ``cells.one_process`` («Jarayonlar», FALSE = several,
    which every existing row is, so nothing moves until somebody ticks a cell
    or `seed_one_process_cells` marks the five the operator named).
    ``services/one_process.py`` is the rule. Pure DDL, idempotent, no flag.
    Runs FIRST at boot with the other column steps: every ORM read of a cell
    selects it."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE cells ADD COLUMN IF NOT EXISTS one_process BOOLEAN "
            "NOT NULL DEFAULT FALSE"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell one-process migration skipped: {exc}")
    finally:
        db.close()


def add_leader_ended_on() -> None:
    """2026-11-13: a leader who left is ENDED, not deleted —
    ``role_profiles.ended_on``, the first day they no longer work here. NULL =
    working, which every existing row is. Pure DDL, idempotent, no flag. Runs
    FIRST at boot and is FATAL on failure like the Verifix columns: every ORM
    read of a profile selects it, so a copy without it has no sign-in."""
    _ensure_columns((("role_profiles", (("ended_on", "DATE"),), None),),
                    "leader ended_on column")


def add_container_request_seen() -> None:
    """2026-11-14: `container_requests.seen_at` — when the addressed logistics
    person first opened the request; NULL = still new to them. Pure DDL,
    idempotent, no flag; every ORM read of a request selects it."""
    _ensure_columns((("container_requests", (("seen_at", "TIMESTAMPTZ"),
                                             ("overdue_alerted_at", "TIMESTAMPTZ")), None),),
                    "container request seen_at column")


def add_container_request_accept() -> None:
    """2026-11-23: «Qabul qilish» — `container_requests.accepted_at` /
    `accepted_by` (who took a request before splitting it; NULL = not
    accepted) and `accept_reminded_at` (the last 30-minute reminder). Pure
    DDL, idempotent, no flag; every ORM read of a request selects them."""
    _ensure_columns((("container_requests", (("accepted_at", "TIMESTAMPTZ"),
                                             ("accepted_by", "VARCHAR"),
                                             ("accept_reminded_at", "TIMESTAMPTZ")), None),),
                    "container request accept columns")


def add_container_receipt_columns() -> None:
    """2026-11-14: a brigadir confirms what reached the line —
    `container_request_parts.received*`; NULL = not confirmed. Pure DDL,
    idempotent, no flag; every ORM read of a part selects them."""
    _ensure_columns((("container_request_parts", (
        ("received", "INTEGER"), ("received_at", "TIMESTAMPTZ"), ("received_by", "VARCHAR"),
        ("received_reason", "VARCHAR(20)"), ("received_comment", "TEXT"),
        ("reminded_at", "TIMESTAMPTZ"), ("escalated_at", "TIMESTAMPTZ")), None),),
        "container receipt columns")


def add_container_part_cells() -> None:
    """2026-11-20: `container_request_parts.cells` — to which cell how many of
    a brigadir's part, fixed at the split; NULL on every older part. Pure DDL,
    idempotent, no flag; every ORM read of a part selects it. (The same
    morning's `otdels` column, the first version, is left in place unread.)"""
    _ensure_columns((("container_request_parts", (("cells", "JSONB"),), None),),
                    "container part cells column")


def add_container_send_columns() -> None:
    """2026-11-19: a request FOR a dispatch area — `container_requests.area_id`,
    `area_name` and `given` (what logistics delivered there). NULL on every
    request to the brigadirs. Pure DDL, idempotent, no flag; every ORM read of
    a request selects them."""
    _ensure_columns((("container_requests", (("area_id", "INTEGER"), ("area_name", "VARCHAR"),
                                             ("given", "JSONB")),
                      ("ix_container_requests_area_id", "area_id")),),
                    "container send columns")


UNBIND_ENDED_FLAG = "oneshot:unbind_ended_leaders_nov13"
# The operator, 2026-11-13 («Yes, remove both»): the two leaders Verifix
# dismissed before a dismissal took access away, who still held a Telegram link.
_UNBIND_ENDED = {269: "Usmonjonov G'iyosjon", 319: "Nabiyeva Gulnora"}


def unbind_ended_leaders_nov13() -> None:
    """TEMPORARY one-shot: take the Telegram registrations off leader profiles
    269 and 319, as a dismissal does from v4.502.0. Only while the profile is
    still ENDED (a person who came back keeps theirs). Once, under its flag;
    delete it and both calls once the flag is set on prod."""
    import html

    from app.routers.profiles import _bound_role_rows, _remove_role_row
    from app.services import action_log

    esc = lambda v: html.escape(str(v), quote=False)        # noqa: E731
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=UNBIND_ENDED_FLAG).first():
            return
        lines = []
        for pid, label in _UNBIND_ENDED.items():
            p = db.query(RoleProfile).filter_by(id=pid, role="leader").first()
            if p is None or p.ended_on is None:
                why = "topilmadi" if p is None else "qaytgan"
                lines.append(f"{label} (leader:{pid}) — {why}, tegilmadi")
                continue
            rows = _bound_role_rows(db, "leader", pid)
            for r in rows:
                _remove_role_row(db, r)
            lines.append(f"{label} (leader:{pid}) — {len(rows)} ta Telegram bog'lamasi olindi")
            action_log.record(db, category="identity", action="identity.profile_unassigned",
                              actor_name="system (one-shot 2026-11-13)", actor_role="system",
                              target_kind="profile", target_id=f"leader:{pid}", target_name=p.name,
                              unit_id=p.manager_id, details=[("accounts", len(rows))],
                              reason="Verifix: dismissed")
        db.add(AppSetting(key=UNBIND_ENDED_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print("[startup] unbind ended leaders: " + "; ".join(lines))
        _dm_admins_plain("✅ <b>Ishdan chiqqan liderlar — Telegram uzildi</b>\n"
                         + "\n".join(esc(l) for l in lines))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] unbind ended leaders failed: {exc}")
    finally:
        db.close()


def end_dismissed_leaders() -> None:
    """The leaders the Verifix sync dismissed BEFORE ``ended_on`` existed get
    it: the sync's own cutoff date. Idempotent — a leader returned since has no
    `cut_from` left, so nothing ends them again. Safe to delete once it has
    run on prod (the sync sets the date itself from now on)."""
    db = SessionLocal()
    try:
        n = db.execute(text(
            "UPDATE role_profiles SET ended_on = CAST(left(vfx_meta->>'cut_from', 10) AS date) "
            "WHERE role = 'leader' AND ended_on IS NULL "
            "AND vfx_meta->>'cut_from' IS NOT NULL")).rowcount
        db.commit()
        if n:
            print(f"[startup] {n} dismissed leader(s) marked ended")
    except Exception as exc:
        db.rollback()
        print(f"[startup] end_dismissed_leaders skipped: {exc}")
    finally:
        db.close()


def add_manager_kind_columns() -> None:
    """2026-10-04: a supervisor unit says whether its brigadir IS one on
    Verifix (``managers.supervisor_kind`` + ``supervisor_kind_meta`` —
    ``services/supervisor_kind.py``) and whether its загрузка is calculated at
    all (``managers.zagruzka_on``).

    ``zagruzka_on`` is added DEFAULT TRUE — so every unit that exists today keeps
    its загрузка exactly as it was, the operator's call — and only THEN is the
    default turned to FALSE, so a unit created from now on starts out of the
    загрузка until somebody switches it on. Both happen once: the column's
    absence is the guard, and a second boot finds it and does nothing. Runs
    FIRST at boot: every ORM read of a unit selects these columns."""
    db = SessionLocal()
    try:
        have = {r[0] for r in db.execute(text(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = 'managers'")).fetchall()}
        db.execute(text("ALTER TABLE managers ADD COLUMN IF NOT EXISTS supervisor_kind VARCHAR(12)"))
        db.execute(text("ALTER TABLE managers ADD COLUMN IF NOT EXISTS supervisor_kind_meta JSONB"))
        if "zagruzka_on" not in have:
            db.execute(text(
                "ALTER TABLE managers ADD COLUMN zagruzka_on BOOLEAN NOT NULL DEFAULT TRUE"))
            db.execute(text("ALTER TABLE managers ALTER COLUMN zagruzka_on SET DEFAULT FALSE"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] manager kind / zagruzka migration skipped: {exc}")
    finally:
        db.close()


def add_attendance_upload_source() -> None:
    """2026-10-04: the «Davomat» day is read from Verifix instead of an Excel
    file, so an upload record says which it was — ``attendance_upload_files.
    source`` ("verifix"; NULL = a file). Pure DDL, idempotent, no flag; a fresh
    box gets it from create_all. (This replaced the «Davomat (Verifix)» test
    tab's own column step; that tab's two tables are left in place, unread.)"""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE attendance_upload_files ADD COLUMN IF NOT EXISTS source VARCHAR(10)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] attendance upload source column skipped: {exc}")
    finally:
        db.close()


def add_arc_legacy_warehouse_columns() -> None:
    """2026-10-05: IT's new request app (/arc-legacy) sends `warehouse_id` /
    `warehouse_name` on a factory ticket from 29 Sep 2026, the cell's Verifix
    code in front of the name — what the page's «Yacheykalar bo'yicha» tab reads
    (services/arc_cells.warehouse_code_expr). Two columns, then a fill from the
    `raw` item every row already keeps, so the tab answers at once instead of
    after the next sync. The fill only touches a row whose column is still
    empty while its raw item names a warehouse, so after the first boot it
    finds nothing; no flag. A fresh box gets the columns from create_all."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE arc_legacy_requests ADD COLUMN IF NOT EXISTS warehouse_id VARCHAR"))
        db.execute(text("ALTER TABLE arc_legacy_requests ADD COLUMN IF NOT EXISTS warehouse_name VARCHAR"))
        db.execute(text(
            "UPDATE arc_legacy_requests "
            "SET warehouse_id = NULLIF(btrim(raw->>'warehouse_id'), ''), "
            "    warehouse_name = NULLIF(btrim(raw->>'warehouse_name'), '') "
            "WHERE warehouse_name IS NULL AND NULLIF(btrim(raw->>'warehouse_name'), '') IS NOT NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] arc-legacy warehouse columns skipped: {exc}")
    finally:
        db.close()


def add_arc_legacy_cell_columns() -> None:
    """2026-12-17: from 13 Nov 2026 IT's request app names the place a ticket
    is about as `cell_id` / `cell_name` («8920 Цех Выпекания», the same names
    `warehouse_name` carried, under new uuids) and stops sending
    `warehouse_name` (its last ticket 21 Nov) — so a month of tickets reached
    no cell on «Yacheykalar bo'yicha» (read off production that day: 1,655 of
    the 1,661 Uchtepa tickets since 15 Nov carry `cell_name`, one carries a
    warehouse). Two columns, then a fill from the `raw` item every row already
    keeps, so the register links them at once instead of after the next full
    walk; the register reads warehouse, else cell (routers/arc_legacy._R). The
    fill only touches a row whose column is still empty while its raw item
    names a cell, so after the first boot it finds nothing; no flag. A fresh
    box gets the columns from create_all. Schema a request needs: `run`, both
    entrypoints."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE arc_legacy_requests ADD COLUMN IF NOT EXISTS cell_id VARCHAR"))
        db.execute(text("ALTER TABLE arc_legacy_requests ADD COLUMN IF NOT EXISTS cell_name VARCHAR"))
        db.execute(text(
            "UPDATE arc_legacy_requests "
            "SET cell_id = NULLIF(btrim(raw->>'cell_id'), ''), "
            "    cell_name = NULLIF(btrim(raw->>'cell_name'), '') "
            "WHERE cell_name IS NULL AND NULLIF(btrim(raw->>'cell_name'), '') IS NOT NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] arc-legacy cell columns skipped: {exc}")
    finally:
        db.close()


def add_arc_legacy_equipment_columns() -> None:
    """2026-12-17: IT's request app names the machine a ticket is about —
    `equipment_code` (the INV code, the «Uskunalar» register's format),
    `inventory_number` (IT's own numbering) and `equipment_name` — on a few
    tickets so far (8 · 239 · 18 of the newest 3,000, read off production
    that day). The /arc register shows them as columns, so three columns,
    then a fill from the `raw` item every row already keeps: the register
    answers at once instead of after the next full walk. The fill only touches
    a row whose columns are all still empty while its raw item names one, so
    after the first boot it finds nothing; no flag. A fresh box gets the
    columns from create_all. Schema a request needs: `run`, both entrypoints."""
    db = SessionLocal()
    try:
        for col in ("equipment_code", "equipment_name", "inventory_number"):
            db.execute(text(f"ALTER TABLE arc_legacy_requests ADD COLUMN IF NOT EXISTS {col} VARCHAR"))
        db.execute(text(
            "UPDATE arc_legacy_requests "
            "SET equipment_code = NULLIF(btrim(raw->>'equipment_code'), ''), "
            "    equipment_name = NULLIF(btrim(raw->>'equipment_name'), ''), "
            "    inventory_number = NULLIF(btrim(raw->>'inventory_number'), '') "
            "WHERE equipment_code IS NULL AND equipment_name IS NULL AND inventory_number IS NULL "
            "  AND (NULLIF(btrim(raw->>'equipment_code'), '') IS NOT NULL "
            "    OR NULLIF(btrim(raw->>'equipment_name'), '') IS NOT NULL "
            "    OR NULLIF(btrim(raw->>'inventory_number'), '') IS NOT NULL)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] arc-legacy equipment columns skipped: {exc}")
    finally:
        db.close()


CELLS_IN_LOAD_FLAG = "cells_in_load_from_units_2026_10_04_v1"


def turn_on_cells_of_counted_units() -> None:
    """2026-10-04 (the operator's directive): a cell says on the /cells register
    whether it counts in the загрузка — «Zagruzkada hisoblanadi»,
    ``cells.in_load`` — and every cell of a unit whose загрузка is calculated
    (``managers.zagruzka_on``, unit not archived) starts ON, archived cells of
    such a unit included. A cell with no brigadir, or of a unit switched off,
    keeps what it holds: this only ever turns cells ON.

    Once. The flag is claimed in the same transaction as the write, so two
    copies booting together (blue-green) cannot both act; changing what this
    does needs a NEW flag key. Runs after add_manager_kind_columns and
    migrate_cell_in_load_column."""
    from app.services import action_log

    db = SessionLocal()
    try:
        claimed = db.execute(text(
            "INSERT INTO app_settings (key, value) VALUES (:k, '1') "
            "ON CONFLICT (key) DO NOTHING RETURNING key"),
            {"k": CELLS_IN_LOAD_FLAG}).first()
        if not claimed:
            db.rollback()
            return
        turned = db.execute(text(
            "UPDATE cells c SET in_load = TRUE FROM managers m "
            "WHERE c.manager_id = m.id AND m.zagruzka_on IS TRUE "
            "AND m.archived IS FALSE AND c.in_load IS FALSE "
            "RETURNING c.id")).fetchall()
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cells in загрузка not turned on: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] cells in загрузка: {len(turned)} turned on")
    action_log.record_system(
        "org", "org.cells_in_load_on",
        details=[("cells", len(turned))],
        reason=("Operator directive: every cell of a unit whose загрузка is "
                "calculated is counted in the загрузка"),
    )


CELLS_IN_LOAD_OFF_FLAG = "cells_in_load_off_2026_10_04_v1"
# The operator's list (2026-10-04): cells NOT counted in the загрузка. Their
# «Kuxnya» is read as the service kitchens — 0037 «Кухня» (АХО, Келес; its
# Verifix name carries no code) and the staff kitchen 7711 / 7721. The
# production «Кухня горячая / блинчик» cells (8611, 8613, 8622, 8623) were not
# named and are left as they are.
CELLS_IN_LOAD_OFF = ("0812", "0822", "2511", "1911", "4511", "2611", "2612", "6611",
                     "1511", "3411", "3511", "8011", "6621", "2531", "7231", "0036",
                     "0037", "7711", "7721", "1613", "1614")


def untick_cells_in_load() -> None:
    """2026-10-04 (the operator): any cell of ``CELLS_IN_LOAD_OFF`` switched on
    («Zagruzkada hisoblanadi», ``cells.in_load``) is switched off — once. Only
    ever turns OFF and touches nothing else. The flag is claimed in the same
    transaction as the write, so two copies booting together cannot both act,
    and a cell switched back on later stays on; changing the list needs a NEW
    flag key. Runs after turn_on_cells_of_counted_units."""
    from app.services import action_log
    from app.services.verifix import _code_key

    want = {_code_key(c) for c in CELLS_IN_LOAD_OFF}
    db = SessionLocal()
    try:
        claimed = db.execute(text(
            "INSERT INTO app_settings (key, value) VALUES (:k, '1') "
            "ON CONFLICT (key) DO NOTHING RETURNING key"),
            {"k": CELLS_IN_LOAD_OFF_FLAG}).first()
        if not claimed:
            db.rollback()
            return
        hits = [(cid, code) for cid, code in db.execute(text(
            "SELECT id, verifix_code FROM cells WHERE in_load IS TRUE")).fetchall()
            if code and _code_key(code) in want]
        if hits:
            db.execute(text("UPDATE cells SET in_load = FALSE WHERE id = ANY(:ids)"),
                       {"ids": [cid for cid, _ in hits]})
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cells not taken out of the загрузка: {exc}")
        return
    finally:
        db.close()
    codes = sorted(code for _, code in hits)
    print(f"[startup] cells taken out of the загрузка: {', '.join(codes) or 'none was on'}")
    action_log.record_system(
        "org", "org.cells_in_load_off",
        details=[("cells", len(codes)), ("codes", ", ".join(codes) or None)],
        reason="Operator directive: these cells are not counted in the загрузка",
    )


def add_leader_kind_columns() -> None:
    """2026-10-04: a leader profile says whether the person IS a leader on
    Verifix or fills a leader's place (``role_profiles.leader_kind``) and where
    that answer came from (``leader_kind_meta``) — ``services/leader_kind.py``.
    NULL = not determined, which every existing row is, so nothing moves. Pure
    DDL, idempotent, no flag. Runs FIRST at boot: every ORM read of a profile
    selects these columns.

    2026-10-05: also ``checklist_shift`` — the dated shift a leader's checklist
    runs on when it is not their unit's (``services/leader_shift.py``). NULL =
    the unit's shift, i.e. every existing row reads exactly as before."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE role_profiles ADD COLUMN IF NOT EXISTS leader_kind VARCHAR(10)"))
        db.execute(text("ALTER TABLE role_profiles ADD COLUMN IF NOT EXISTS leader_kind_meta JSONB"))
        db.execute(text("ALTER TABLE role_profiles ADD COLUMN IF NOT EXISTS checklist_shift JSONB"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader kind migration skipped: {exc}")
    finally:
        db.close()


def add_idle_interval_client_key() -> None:
    """2026-09-07: ``cell_ojidaniya_intervals`` gains ``client_key`` — the
    idempotency handle for the live start/finish recorder on /idle-cell.

    The recorder stamps the clock on the DEVICE and sends the finished record
    when there is signal, retrying until the server answers. A reply lost on
    the way back looks exactly like a request that never arrived, so the retry
    would otherwise file a second, identical ojidaniya — and no content test
    could tell it from a real one, because a cell waiting on two causes at once
    is legal here and overlapping ranges are expected.

    Nullable, so every row typed on the form is untouched and reads as NULL.
    The unique index is created separately: ``ADD COLUMN`` cannot carry one
    with ``IF NOT EXISTS`` semantics, and Postgres counts NULLs as distinct, so
    the constraint binds only the rows the recorder wrote. Naturally
    idempotent, so it needs no one-shot flag."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE cell_ojidaniya_intervals "
            "ADD COLUMN IF NOT EXISTS client_key VARCHAR(40)"))
        db.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_cellojint_client_key "
            "ON cell_ojidaniya_intervals (client_key)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] idle interval client_key migration skipped: {exc}")
    finally:
        db.close()


def add_turnover_month_people_approx() -> None:
    """2026-10-04: ``turnover_month_people`` gains ``approx`` — a saved PAST
    month's leaver Verifix's directory no longer shows as dismissed (re-hired
    since), found in the dismissal journal and placed by today's unit
    (`services/turnover.save_past`). The table shipped without it in v4.230.1,
    and `create_all` never adds a column. Nullable, no default: NULL is «placed
    by the unit Verifix recorded», what every row written before meant. Pure
    DDL and idempotent, so no one-shot flag."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE turnover_month_people ADD COLUMN IF NOT EXISTS approx BOOLEAN"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] turnover approx migration skipped: {exc}")
    finally:
        db.close()


def add_idle_solution_manager() -> None:
    """2026-11-03: ``idle_category_solutions`` gains ``manager_id`` — a solution
    now answers ONE problem (a brigadir's waiting in a category). NULL = the
    whole cause. Pure DDL, idempotent."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE idle_category_solutions "
            "ADD COLUMN IF NOT EXISTS manager_id INTEGER"))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_idle_category_solutions_manager_id "
            "ON idle_category_solutions (manager_id)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] idle solution manager migration skipped: {exc}")
    finally:
        db.close()


def add_idle_solution_event() -> None:
    """2026-11-05: ``idle_category_solutions`` gains ``event_id`` — a solution
    now answers ONE filed stop (``cell_ojidaniya_intervals.id``). NULL = the
    older brigadir / cause level. Pure DDL, idempotent."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE idle_category_solutions "
            "ADD COLUMN IF NOT EXISTS event_id INTEGER"))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_idle_category_solutions_event_id "
            "ON idle_category_solutions (event_id)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] idle solution event migration skipped: {exc}")
    finally:
        db.close()


def add_idle_solution_done_at() -> None:
    """2026-11-13: ``idle_category_solutions`` gains ``done_at`` — when a
    solution became «done», the day the Tahlil tab starts asking whether the
    problem came back. A row already done takes its last edit as that moment
    (the only date it has). DDL + one idempotent UPDATE."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE idle_category_solutions "
            "ADD COLUMN IF NOT EXISTS done_at TIMESTAMP WITH TIME ZONE"))
        db.execute(text(
            "UPDATE idle_category_solutions "
            "SET done_at = COALESCE(updated_at, created_at) "
            "WHERE status = 'done' AND done_at IS NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] idle solution done_at migration skipped: {exc}")
    finally:
        db.close()


def add_idle_solution_due_date() -> None:
    """2026-11-14: ``idle_category_solutions`` gains ``due_date`` — by when a
    plan is to be done; past it and still not done, the row is overdue. One
    nullable column, no backfill: a row from before simply has no date. (The
    reminder's ledger, ``idle_solution_reminders``, comes from ``create_all``.)"""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE idle_category_solutions ADD COLUMN IF NOT EXISTS due_date DATE"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] idle solution due_date migration skipped: {exc}")
    finally:
        db.close()


def add_idle_interval_cleaners() -> None:
    """2026-09-29: ``cell_ojidaniya_intervals`` gains ``cleaners`` — the
    «Tozalovchilar» count a Tozalash (Cat H) entry must now carry: how many
    people cleaned, so the cleaning is counted for them and not for the whole
    cell (`services/idle_intervals.people_pieces`).

    Nullable with no default, deliberately: NULL is «the whole cell», which is
    exactly how every existing row — Tozalash included — has always been read,
    so nothing moves when this runs (the operator's call: old entries stay whole
    cell). Pure DDL and idempotent, so it needs no one-shot flag."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE cell_ojidaniya_intervals "
            "ADD COLUMN IF NOT EXISTS cleaners INTEGER"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] idle interval cleaners migration skipped: {exc}")
    finally:
        db.close()


DEFAULT_FACTORY_SETTING = "default_factory_id"
FACTORY_ALL_TAB_SETTING = "factory_all_tab_enabled"


def migrate_factories() -> None:
    """2026-08-07: the plant dimension. ``factories`` itself comes from
    Base.metadata.create_all; this adds the supervisor→factory link and seeds
    the first plant.

    Every existing supervisor is put in ONE seeded factory rather than left
    NULL. That is the only migration that preserves today's numbers: an
    unassigned unit shows up solely on the «All factories» tab, so leaving the
    existing units NULL would empty every real factory tab on the day this
    ships. New units created afterwards start NULL on purpose — see Manager.

    The seeded factory also becomes the global default tab. Idempotent."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE managers ADD COLUMN IF NOT EXISTS factory_id INTEGER "
            "REFERENCES factories(id)"))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_managers_factory_id ON managers (factory_id)"))
        db.commit()

        row = db.execute(text("SELECT id FROM factories ORDER BY id LIMIT 1")).first()
        if row is None:
            db.execute(text(
                "INSERT INTO factories (code, name_uz, name_uz_cyrl, name_ru, name_en, "
                "sort_order, archived) VALUES "
                "('SAFIA', 'Safia', 'Сафия', 'Сафия', 'Safia', 0, FALSE)"))
            db.commit()
            row = db.execute(text("SELECT id FROM factories ORDER BY id LIMIT 1")).first()
        first_id = row[0] if row else None
        if first_id is None:
            return

        # Attach every supervisor that has never been assigned. Runs once in
        # practice; on later boots the UPDATE matches nothing. A row another
        # transaction holds is SKIPPED, never waited for (2026-10-23): a boot
        # waiting on the serving worker's row lock is a deploy that never gets
        # ready — it is attached on a later boot.
        db.execute(text("UPDATE managers SET factory_id = :fid WHERE id IN ("
                        "SELECT id FROM managers WHERE factory_id IS NULL "
                        "FOR UPDATE SKIP LOCKED)"),
                   {"fid": first_id})
        db.commit()

        if not db.query(AppSetting).filter_by(key=DEFAULT_FACTORY_SETTING).first():
            db.add(AppSetting(key=DEFAULT_FACTORY_SETTING, value=str(first_id)))
            db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] factories migration skipped: {exc}")
    finally:
        db.close()


def add_factory_is_test() -> None:
    """2026-12-18: `factories.is_test` — the test plant of «Test profillar»
    (app/test_world.py, docs/test-profiles.md). Additive; every ORM read of a
    factory selects it, so it runs before requests (`run`)."""
    db = SessionLocal()
    try:
        db.execute(text("SET LOCAL lock_timeout = '10s'"))
        db.execute(text("ALTER TABLE factories ADD COLUMN IF NOT EXISTS is_test "
                        "BOOLEAN NOT NULL DEFAULT false"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] factories.is_test skipped: {exc}")
    finally:
        db.close()


def add_role_profile_factory() -> None:
    """2026-09-02: a shift-manager belongs to a PLANT as well as to a shift.

    ``role_profiles.shift`` already answered half the question — which shift
    this person runs — and every reader intersected it with nothing else, so a
    shift-1 manager reached the shift-1 supervisors of every plant. This adds
    the other half; ``services/shift_scope.py`` is the one place the two are
    intersected.

    Deliberately NOT backfilled. NULL means "every plant", which is exactly
    today's behaviour, so this migration moves no number and locks nobody out:
    each shift-manager starts where they already were and an admin narrows them
    on «Zavodlar». Backfilling them into the first factory the way
    ``migrate_factories`` backfills UNITS would silently cut every existing
    shift-manager off from the second plant on the boot this ships.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE role_profiles ADD COLUMN IF NOT EXISTS factory_id INTEGER "
            "REFERENCES factories(id)"))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_role_profiles_factory_id "
            "ON role_profiles (factory_id)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] role_profile factory migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_criteria() -> None:
    """2026-08-05: the AI proof reviewer needs a written "what makes this task
    truly done" to judge a photo against. It rides the SAME global → supervisor
    → leader chain as name/weight/min_media, so all three config tables get the
    column; NULL means inherit the level above. Blank everywhere ⇒ the task is
    simply not reviewed. Idempotent."""
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            db.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS criteria TEXT"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task criteria migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_windows() -> None:
    """2026-08-14: a proof photo's allowed clock becomes PER TASK.

    Until now the reviewer judged every photo against one window per shift, and
    shift 2's opened at 21:00 — four hours after the crew actually starts at
    17:00 — so every correct 17:00–21:00 photo was date-flagged. The window now
    rides the same global → supervisor → leader chain as criteria/name/weight;
    NULL at every level = the shift default (leader_ai.SHIFT_WINDOW). Each end
    is independent, so a task may narrow only its open or only its close.

    Idempotent. `sync_leader_ai_dates()` re-derives the verdicts already
    written against the old window — see there for why that needs no Gemini
    call."""
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            for col in ("win_from", "win_to"):
                db.execute(text(
                    f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col} VARCHAR(5)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task window migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_deadlines() -> None:
    """2026-08-15: each checklist task gets a submission DEADLINE ("HH:MM"),
    on the same global → supervisor → leader chain as the photo window — the
    time the /leaders «Vazifalar» tab tells the leader the task is due by.

    Informational only: nothing scores or flags against it (a bot entry is
    still judged solely by the day's filing window). NULL at every level ⇒ the
    tab shows the day's filing deadline instead, marked as the day's. Idempotent.
    """
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS deadline VARCHAR(5)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task deadline migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_date_check() -> None:
    """2026-08-17: a task may declare that its proof does not need a DATE.

    Some proofs are screens that carry no clock — an in-app checklist, a printed
    system report — and for those the date question had only two outcomes, both
    wrong: reject every honest filing, or leave a flag nobody may act on. The
    answer now rides the same global → supervisor → leader chain as the photo
    window: NULL at an override level = inherit, and TRUE at the global level is
    what the platform did before this existed, so nothing changes until an admin
    unticks a task.

    Idempotent. The columns are added nullable (that is all
    `ADD COLUMN IF NOT EXISTS` can do without rewriting the table), then the
    GLOBAL level is filled in, because that one is the chain's floor and a NULL
    there would mean "inherit" with nothing left to inherit from.
    `leader_ai.resolve_date_check` reads NULL as "checked" regardless, so a box
    that never ran this still behaves exactly as before.
    """
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS date_check BOOLEAN"))
        db.execute(text(
            "UPDATE leader_task_defs SET date_check = TRUE WHERE date_check IS NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task date-check migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_description() -> None:
    """2026-09-06: the text the LEADER reads and the text the AI grades against
    become two fields, entered separately (the operator's directive).

    `criteria` was doing both jobs since 2026-08-15 and could not do them well:
    it is authored as a grader's test — "the journal must be filled and its last
    entry must belong to this shift" — and it was also the task's description on
    the «Vazifalar» tab, where a person needs an instruction instead.

    `criteria` keeps its column, its text and every reader it already had, so
    NOT ONE BYTE of what the reviewer sees changes and no stored verdict can
    move. The new `description` starts NULL everywhere and is resolved with a
    fallback to `criteria`, so on the day this ships every leader goes on
    reading exactly what they read yesterday, and a task keeps a description
    until an admin writes it one.

    Idempotent, and nullable at every level including the global one — unlike
    `date_check` there is no floor to fill in: NULL at the global level means
    "nobody has written one yet", which the fallback answers.
    """
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS description TEXT"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task description migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_time_check() -> None:
    """2026-08-17: the DATE question splits in two — is the day asked at all
    (`date_check`), and if so must the CLOCK be proven too (`time_check`).

    Deliberately a second column rather than a widened `date_check`: the boolean
    is read by five surfaces and stored at three levels, and a type change would
    have to rewrite every one of them in the same deploy — while a rollback (the
    deploy script does roll back on an unhealthy /health) would leave the old
    code reading a column it cannot parse. Two booleans compose instead:
    `date_check` False still means "not asked", and `time_check` False is the new
    middle — the day is judged, the hour never is.

    Idempotent, and shaped exactly like the date-check migration above: nullable
    columns everywhere (all `ADD COLUMN IF NOT EXISTS` can do), then TRUE filled
    in at the GLOBAL level, which is the chain's floor and has nothing to inherit
    from. `leader_ai.resolve_time_check` reads NULL as "checked", so a box that
    never ran this keeps judging clocks exactly as before.
    """
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS time_check BOOLEAN"))
        db.execute(text(
            "UPDATE leader_task_defs SET time_check = TRUE WHERE time_check IS NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task time-check migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_day_check() -> None:
    """2026-09-07: the date rule gains its fourth mode — TIME ONLY, where the
    hour must be inside the window and the day is never compared.

    A THIRD column rather than the unused (date_check False, time_check True)
    corner of the existing pair, and the reason is the chain, not taste: the two
    booleans resolve down leader → supervisor → global INDEPENDENTLY, so a unit
    that exempted the date and left `time_check` NULL already sits in that
    corner — it inherits True from the global floor — and reads as exempt today.
    Twelve supervisor rows did when this was written. Giving the corner a meaning
    would have re-armed the date question on every one of them at once, with no
    admin action and no way to see it but a leader's score moving.

    Idempotent and shaped like its two neighbours above: nullable columns
    everywhere (all `ADD COLUMN IF NOT EXISTS` can do), then TRUE filled in at
    the GLOBAL level, which is the chain's floor and inherits from nothing.
    `leader_ai.resolve_day_check` reads NULL as "the day is judged", so a box
    that never ran this keeps every task exactly as strict as it already was.
    """
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS day_check BOOLEAN"))
        db.execute(text(
            "UPDATE leader_task_defs SET day_check = TRUE WHERE day_check IS NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task day-check migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_date_plus() -> None:
    """2026-08-19: a task may accept a proof dated up to N days AFTER the report
    day — 0 (only the report day) everywhere until an admin says otherwise.

    Some proofs are dated by what they are ABOUT rather than by when they were
    made: a work schedule filed on the 18th is the schedule FOR the 19th. Under
    the plain rule every honest filing of one is `date_mismatch`, and the only
    two escapes were exempting the date entirely or giving the task a fake
    overnight window — one throws the check away, the other hides it in a field
    that means something else.

    Idempotent, and shaped exactly like the date-check migration above: nullable
    columns everywhere (all `ADD COLUMN IF NOT EXISTS` can do without rewriting
    the table), then the GLOBAL level filled in, because that level is the
    chain's floor and a NULL there would mean "inherit" with nothing left to
    inherit from. `leader_ai.resolve_date_plus` reads NULL as 0 regardless, so a
    box that never ran this judges dates exactly as before.
    """
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS date_plus INTEGER"))
        db.execute(text(
            "UPDATE leader_task_defs SET date_plus = 0 WHERE date_plus IS NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task date-plus migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_example_scope() -> None:
    """2026-09-04: an EXAMPLE proof photo belongs to a LEVEL of the same
    global → supervisor → leader chain the written criteria walks.

    Idempotent and deliberately NOT backfilled. Both columns are nullable and
    every row written before today carries NULL/NULL, which `example_ids_map`
    reads as GLOBAL — exactly what those rows already were — so a box that runs
    this migration serves precisely the photos it served yesterday, and one
    that never runs it behaves as it always did. Moving an existing row onto a
    level would be a guess about which unit an admin meant it for, and a
    picture attributed to the wrong unit is worse than one attributed to
    nobody.

    An admin who uploaded a scoped example under the OLD keying (a filtered
    column modal, where only the criteria beside it was scoped) has a global
    row that should not be one: it is deleted from the unfiltered column modal
    and re-uploaded under the filter, which is now what scopes it.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_task_examples "
            "ADD COLUMN IF NOT EXISTS manager_id INTEGER"))
        db.execute(text(
            "ALTER TABLE leader_task_examples "
            "ADD COLUMN IF NOT EXISTS leader_id INTEGER"))
        # Every read filters on these two beside task_id, and the table is
        # scanned on every admin config load and every AI review.
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_leader_task_examples_manager_id "
            "ON leader_task_examples (manager_id)"))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_leader_task_examples_leader_id "
            "ON leader_task_examples (leader_id)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task example scope migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_proof_kind() -> None:
    """2026-08-19: a task declares HOW its proof is collected — "screenshot"
    (sent to the bot chat, what every task has always done) or "camera" (taken
    in the mini-app, stamped with the server's clock).

    Idempotent, and shaped like the date-check migration above: nullable columns
    everywhere (all `ADD COLUMN IF NOT EXISTS` can do without rewriting the
    table), then the GLOBAL level filled in, because that level is the chain's
    floor and a NULL there would mean "inherit" with nothing left to inherit
    from. `leader_tasks.resolve_proof_kind` reads NULL as "screenshot"
    regardless, so a box that never ran this behaves exactly as before.
    """
    db = SessionLocal()
    try:
        for table in ("leader_task_defs", "leader_task_settings",
                      "leader_task_leader_settings"):
            db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS proof_kind VARCHAR(12)"))
        db.execute(text(
            "UPDATE leader_task_defs SET proof_kind = 'screenshot' "
            "WHERE proof_kind IS NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task proof-kind migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_catalog() -> None:
    """2026-09-07: the thirteen tasks become a CATALOG — added to, ordered,
    and retired — instead of a fixed list an admin could only rename.

    Five columns on `leader_task_defs`, and every one of them states a value
    the resolvers were already hard-coding, so nothing moves on the day this
    ships:

    * `default_enabled` / `default_min_media` — the virtual defaults a
      supervisor with no `leader_task_settings` row falls through to. They were
      literally `True` and `1` inside `effective_settings` /
      `effective_leader_config`, which meant a NEW task could not be created
      switched OFF for everybody and enabled for the two units it was written
      for. Backfilled to exactly those two values.
    * `sort_order` — where the task sits. Backfilled `= id`, i.e. the order
      every reader already saw.
    * `active_from` / `archived_from` — HARD floors, "YYYY-MM-DD", compared
      against the SHIFT's effective date (`leader_tasks.effective_date`), the
      same rule and the same string shape `LeaderUnitSetting.cell_from` uses.
      NULL on both = asked on every day there has ever been, which is what
      every existing row means.

    The sequence is also aligned. `leader_task_defs` was SEEDED with explicit
    ids 1..13 and its sequence therefore still sits at 1, so the first plain
    INSERT would collide with row 1. The create endpoint picks `max(id)+1`
    explicitly and setvals afterwards; this repairs the latent state at boot as
    well, so no other writer can trip over it.

    Idempotent. The columns are added NULLABLE — all `ADD COLUMN IF NOT EXISTS`
    can do without rewriting the table — and then filled, and every reader
    treats NULL as the pre-migration answer regardless
    (`leader_tasks.def_enabled` / `def_min_media` / `is_active`), so a box that
    never ran this behaves exactly as before.
    """
    db = SessionLocal()
    try:
        for ddl in (
            "ADD COLUMN IF NOT EXISTS default_enabled BOOLEAN",
            "ADD COLUMN IF NOT EXISTS default_min_media INTEGER",
            "ADD COLUMN IF NOT EXISTS sort_order INTEGER",
            "ADD COLUMN IF NOT EXISTS active_from VARCHAR(10)",
            "ADD COLUMN IF NOT EXISTS archived_from VARCHAR(10)",
        ):
            db.execute(text(f"ALTER TABLE leader_task_defs {ddl}"))
        db.execute(text("UPDATE leader_task_defs SET default_enabled = TRUE "
                        "WHERE default_enabled IS NULL"))
        db.execute(text("UPDATE leader_task_defs SET default_min_media = 1 "
                        "WHERE default_min_media IS NULL"))
        db.execute(text("UPDATE leader_task_defs SET sort_order = id "
                        "WHERE sort_order IS NULL"))
        # Only when the table actually holds rows: `setval(seq, 0)` is illegal,
        # and on an empty table the sequence is already right.
        db.execute(text(
            "SELECT setval(pg_get_serial_sequence('leader_task_defs', 'id'), "
            "       COALESCE(MAX(id), 0), TRUE) "
            "FROM leader_task_defs HAVING COALESCE(MAX(id), 0) > 0"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader task catalog migration skipped: {exc}")
    finally:
        db.close()


# Versioned like the AI purge flag below, and for the same reason: it records
# "this exact clean-up has been applied once". A future one needs a NEW key, or
# the old mark makes it a no-op on every box that has booted.
LEADER_CAMERA_RESET_FLAG = "leader_proof_camera_reset_v1"


def add_leader_entry_closed_at() -> None:
    """2026-08-19: per-TASK submission — a checklist entry can be closed on its
    own, not only as part of its day.

    NULL means "still a draft", which is what every existing row is and what
    every row on a unit outside this mode stays. Nothing is backfilled on
    purpose: an entry inside an already-closed DAY is immutable through the
    day's own `closed_at`, and `leader_close.locked()` reads both — so a
    backfill would write millions of rows to restate a fact already true.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_task_entries "
            "ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader entry closed_at migration skipped: {exc}")
    finally:
        db.close()


def add_leader_day_reopened() -> None:
    """2026-08-26: an admin can take ONE submitted task back.

    The list of task ids reopened on this day. It lives on the DAY rather than
    on the entry because the admin's «Tozalash» deletes the entry outright, and
    the grace has to outlive it — otherwise `autoclose_due` re-closes the
    emptied task on the deadline that already fired, as "not done", within five
    minutes, and the reopen undoes itself in front of the operator.

    NULL is "nothing was reopened", which is what every existing row is; there
    is nothing to backfill.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_task_days "
            "ADD COLUMN IF NOT EXISTS reopened JSONB"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader day reopened migration skipped: {exc}")
    finally:
        db.close()


def reset_leader_camera_pilot() -> None:
    """One-shot: take in-app camera capture back to OFF, everywhere.

    Why (user, 2026-08-19): the pilot's `proof_kind` was set at the GLOBAL level
    of the config chain, which is what every unit inherits — so five tasks of
    every leader on the platform started showing the camera prompt instead of
    accepting the photos they had always sent. A test feature reaching people
    who were never in the test is worse than the feature being off.

    Clears all three levels, not just the global one, because the spread's shape
    is not knowable from here: an admin may have written supervisor or leader
    rows through the same modal under a filter. Zero is the only state that is
    certainly right, and re-enrolling one unit is a couple of taps in the
    matrix — which, since `CAMERA_IS_PILOT`, is now the ONLY place it can be
    done.

    Destroys nothing else. Photos already shot keep their rows, their stamps and
    their verdicts; this touches configuration only, so a task switched back on
    finds its roll exactly where it was.
    """
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_CAMERA_RESET_FLAG).first():
            return
        n = 0
        for table, blank in (("leader_task_defs", "'screenshot'"),
                             ("leader_task_settings", "NULL"),
                             ("leader_task_leader_settings", "NULL")):
            res = db.execute(text(
                f"UPDATE {table} SET proof_kind = {blank} "
                f"WHERE proof_kind = 'camera'"))
            n += res.rowcount or 0
        db.add(AppSetting(key=LEADER_CAMERA_RESET_FLAG, value="1"))
        db.commit()
        if n:
            print(f"[startup] leader camera pilot: reset {n} proof_kind row(s) to screenshot")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] leader camera reset skipped: {exc}")
    finally:
        db.close()


def add_leader_ai_clocks() -> None:
    """2026-08-14: the model stops judging the date and starts transcribing it.

    `clocks` holds one entry per proof photo — {raw, month, day, time, source} —
    which is what lets the backend own the date verdict: the window comparison
    runs on stored numbers, so changing a window re-decides every affected
    report with no AI call. Verdicts written before the column existed are
    backfilled by parsing their free-text `image_date`; one that will not parse
    becomes an entry with month/day 0, i.e. «day unconfirmed» (user's ruling),
    NOT an empty list — empty means no clock was visible at all.

    Idempotent: only rows still holding the default empty list are backfilled."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE leader_ai_reviews "
                        "ADD COLUMN IF NOT EXISTS clocks JSONB NOT NULL DEFAULT '[]'::jsonb"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader-ai clocks migration skipped: {exc}")
        db.close()
        return
    try:
        from .models import LeaderAiReview
        from .services.leader_ai import clocks_from_text
        rows = (db.query(LeaderAiReview)
                .filter(LeaderAiReview.reviewed_at.isnot(None),
                        LeaderAiReview.image_date.isnot(None))
                .all())
        n = 0
        for rev in rows:
            if rev.clocks:
                continue
            got = clocks_from_text(rev.image_date)
            if got:
                rev.clocks = got
                n += 1
        if n:
            db.commit()
            print(f"[startup] leader-ai: backfilled clocks for {n} verdict(s)")
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader-ai clocks backfill skipped: {exc}")
    finally:
        db.close()


def sync_leader_ai_dates() -> None:
    """2026-08-14: bring every written verdict's DATE flags in line with the
    windows in force now. Free — it re-reads the clocks each verdict stored, so
    there is no image fetch, no Gemini call and no quota.

    Runs at every boot (and from the window-edit, Refresh and overview paths):
    the date verdict is derived data, and this is what keeps the derivation and
    the stored copy the same thing. See services/leader_ai.sync_date_flags.

    Since 2026-08-22 the same pass also COMPLETES a stored clock whose day and
    month never made it out of the model while its `raw` transcription carried
    them plainly (`leader_ai.fill_clock_dates`) — those verdicts read
    `date_mismatch` against a date printed on the photo's own face, and they
    correct themselves here at the next boot, still with no Gemini call."""
    db = SessionLocal()
    try:
        from .services.leader_ai import sync_date_flags
        n = sync_date_flags(db)
        if n:
            print(f"[startup] leader-ai: {n} verdict(s) re-derived (window + clock dates)")
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader-ai date sync skipped: {exc}")
    finally:
        db.close()


def add_leader_ai_resolution() -> None:
    """2026-08-10: an AI flag gains a terminal state.

    Until now a verdict was write-once and read-forever: nothing recorded that a
    human had looked at it, so the admin re-read the same flags every session and
    the "N suspect" counter only ever grew. These four columns turn the flag list
    into a queue that empties — and `resolution='rejected'` is what lets a bad
    proof actually cost the day its points (routers/leaders.py). Idempotent; the
    index matters because every queue read filters on `resolution IS NULL`."""
    db = SessionLocal()
    try:
        for ddl in (
            "ALTER TABLE leader_ai_reviews ADD COLUMN IF NOT EXISTS resolution VARCHAR(12)",
            "ALTER TABLE leader_ai_reviews ADD COLUMN IF NOT EXISTS resolved_by VARCHAR(160)",
            "ALTER TABLE leader_ai_reviews ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ",
            "ALTER TABLE leader_ai_reviews ADD COLUMN IF NOT EXISTS resolution_note TEXT",
            "CREATE INDEX IF NOT EXISTS ix_leader_ai_reviews_resolution "
            "ON leader_ai_reviews (resolution)",
        ):
            db.execute(text(ddl))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader-ai resolution migration skipped: {exc}")
    finally:
        db.close()


def add_leader_ai_reviewed_index() -> None:
    """2026-08-23: the progress strip started asking WHEN rows were judged.

    `/leader-ai/progress` is polled every four seconds for as long as a backfill
    takes, and two of its queries now sort or count on `reviewed_at`: the run's
    `done`, and the trailing sample the ETA is measured from (`_pace`). Without
    an index both walk the table on every poll — cheap today, and quietly worse
    every month the corpus grows, which is exactly the shape of cost nobody goes
    looking for. Idempotent."""
    db = SessionLocal()
    try:
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_leader_ai_reviews_reviewed_at "
            "ON leader_ai_reviews (reviewed_at)"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader-ai reviewed_at index skipped: {exc}")
    finally:
        db.close()


def migrate_attendance_batches() -> None:
    """2026-08-01: the single-file «Davomat» upload.

    Two additive columns — `attendance.verifix_code` (which cell a row came
    from; NULL on every historical row written by the per-supervisor verifix
    path) and `cells.att_included` (the permanent form of the tab's per-cell
    checkbox; NULL means "derive it from whether the cell has a supervisor").
    The three `attendance_batch*` tables come from `Base.metadata.create_all`,
    which both entrypoints already run. Idempotent.

    2026-09-26: `ix_attendance_manager_date` — attendance had no index on the
    (unit, day) every reader filters by, so each lookup scanned the whole
    table. /api/heatmap made ~300 of those per call (2.7 s on the 10 Sep copy,
    0.7 s with the index)."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE attendance ADD COLUMN IF NOT EXISTS verifix_code VARCHAR"
        ))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_attendance_manager_date "
            "ON attendance (manager_id, date)"
        ))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_attendance_verifix_code "
            "ON attendance (verifix_code)"
        ))
        db.execute(text(
            "ALTER TABLE cells ADD COLUMN IF NOT EXISTS att_included BOOLEAN"
        ))
        # 2026-08-01 (same day, before first production use): a date is fed by
        # SEVERAL files, one per «Орг. единица» group, so uploads MERGE instead
        # of replacing. Per-file provenance + per-cell pending tracking.
        for stmt in (
            "ALTER TABLE attendance_batch_cells ADD COLUMN IF NOT EXISTS upload_id INTEGER",
            "ALTER TABLE attendance_batch_cells ADD COLUMN IF NOT EXISTS pending BOOLEAN NOT NULL DEFAULT TRUE",
            "ALTER TABLE attendance_batch_cells ADD COLUMN IF NOT EXISTS prev_manager_id INTEGER",
            "ALTER TABLE attendance_batch_rows ADD COLUMN IF NOT EXISTS upload_id INTEGER",
            "ALTER TABLE attendance_batch_rows ADD COLUMN IF NOT EXISTS file_values JSONB",
        ):
            db.execute(text(stmt))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] attendance batch migration skipped: {exc}")
    finally:
        db.close()


ATT_TICK_SEED_FLAG = "att_tick_seed_from_last_day_2026_08_19"


def seed_att_included_from_last_day() -> None:
    """2026-08-19: the «Davomat» tick became a standing preference — every tick
    now writes `cells.att_included`, so a new day starts where the admin left
    it instead of at "does the cell have a supervisor".

    Ticks made BEFORE this change live only inside their own day's batch, so
    the first day after this deploy would still open on the old default and all
    ~139 boxes would have to be set once more. Seed the registry from the LAST
    batch that mentions each cell — the same answer the new rule would have
    given — and only where no permanent decision was ever recorded, so an
    admin's explicit «Doimiy qilish» is never overwritten. Guarded by an
    AppSetting flag so it runs exactly once; changing what it seeds needs a NEW
    flag key."""
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ATT_TICK_SEED_FLAG).first():
            return
        res = db.execute(text(
            """
            UPDATE cells c
               SET att_included = s.included
              FROM (
                    SELECT DISTINCT ON (bc.cell_id) bc.cell_id, bc.included
                      FROM attendance_batch_cells bc
                      JOIN attendance_batches b ON b.id = bc.batch_id
                     WHERE bc.cell_id IS NOT NULL
                     ORDER BY bc.cell_id, b.date DESC, bc.id DESC
                   ) s
             WHERE c.id = s.cell_id
               AND c.att_included IS NULL
            """
        ))
        db.add(AppSetting(key=ATT_TICK_SEED_FLAG, value="1"))
        db.commit()
        print(f"[startup] att tick seed: {res.rowcount} cell(s) from their last day")
    except Exception as exc:
        db.rollback()
        print(f"[startup] att tick seed skipped: {exc}")
    finally:
        db.close()


def add_concern_profile_columns() -> None:
    """Concerns re-key (shift-manager/supervisor rollout): a concern is owned by
    the leader's pre-created profile so it can be logged for a leader who hasn't
    registered yet. Adds leader_concerns.leader_profile_id and relaxes
    leader_role_ref to NULL (unclaimed profiles have no role row)."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS leader_profile_id INTEGER"
        ))
        db.execute(text(
            "ALTER TABLE leader_concerns ALTER COLUMN leader_role_ref DROP NOT NULL"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern profile columns migration skipped: {exc}")
    finally:
        db.close()


def add_concern_shift_manager() -> None:
    """Concerns can now be created/held directly at the shift-manager level with
    a specific shift-manager attached (parallel to top_manager_*), so the
    supervisor→shift-manager step and admin/supervisor seeding name a person.
    Best-effort add of the two columns."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS shift_manager_profile_id INTEGER"
        ))
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS shift_manager_name VARCHAR"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern shift_manager migration skipped: {exc}")
    finally:
        db.close()


def add_concern_category() -> None:
    """Concerns now carry a department ``category`` (fixed whitelist) and are
    keyed to a leader's production ``cell`` (reusing the pre-existing cell_code
    column). Best-effort add of the category column; cell_code already exists."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS category VARCHAR"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern category migration skipped: {exc}")
    finally:
        db.close()


def add_concern_seq() -> None:
    """2026-08-22: the concerns «№» is a REGISTER NUMBER, not a row counter.

    It used to print the row's position in the table as it happened to be sorted
    and filtered, so with the default date-desc sort the NEWEST concern read as
    "1", and the same row changed its number the moment anybody touched a
    filter. A number that describes the view cannot name the concern.

    ``seq`` numbers the concerns once, in the order they were raised, and every
    new one takes max+1. The backfill only ever fills NULLs and continues after
    the highest number already handed out, so it is idempotent and can never
    renumber a concern somebody has already quoted.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS seq INTEGER"
        ))
        db.commit()
        # Read the high-water mark FIRST: an interrupted backfill (or rows
        # created by a process that already had the column) must keep their
        # numbers, and the rest continue after them.
        base = db.execute(text(
            "SELECT COALESCE(MAX(seq), 0) FROM leader_concerns")).scalar() or 0
        # created_at is stamped by the server at insert, so this IS the order the
        # concerns were raised in; id breaks ties and carries any row whose stamp
        # predates the column (sorted first — such a row is an early one).
        db.execute(text(
            "UPDATE leader_concerns c SET seq = r.rn + :base FROM ("
            "  SELECT id, row_number() OVER (ORDER BY created_at NULLS FIRST, id) AS rn"
            "  FROM leader_concerns WHERE seq IS NULL"
            ") r WHERE c.id = r.id"
        ), {"base": base})
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_leader_concerns_seq "
            "ON leader_concerns (seq)"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern seq migration skipped: {exc}")
    finally:
        db.close()


def add_concern_worker_name() -> None:
    """2026-09-05: «Yacheyka havotirlari» — the worker who typed the concern in.

    Additive and deliberately un-backfilled. NULL is a real answer here — "this
    row was NOT filed by a worker at a shop-floor PC" — and it is what every
    concern raised through /concerns has always been, so guessing a name onto
    the existing rows would invent a person for each of them. The column is
    therefore both the name and the worker-filed marker; a separate `source`
    flag would be a second thing to keep in step and a second thing to disagree.

    `create_all` never ALTERs an existing table, so a box that already has
    leader_concerns needs this; IF NOT EXISTS makes it idempotent.
    """
    db = SessionLocal()
    try:
        try:
            db.execute(text(
                "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS worker_name VARCHAR"
            ))
            db.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_leader_concerns_worker_name "
                "ON leader_concerns (worker_name)"
            ))
            db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[startup] concern worker_name migration skipped: {exc}")
        # «Ishchi havotirlari» reads worker filings by period (and its
        # comparison reads a second period): a partial index on the filing day
        # of exactly those rows, so neither walks the whole concerns table. A
        # step of its own: built inside the ALTER TABLE's transaction it would
        # hold that statement's ACCESS EXCLUSIVE lock (reads blocked) for the
        # whole build, and a failed build would roll the column step back too.
        try:
            db.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_leader_concerns_worker_entry "
                "ON leader_concerns (entry_date) WHERE worker_name IS NOT NULL"
            ))
            db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[startup] concern worker_entry index skipped: {exc}")
    finally:
        db.close()


def add_concern_deadline_from() -> None:
    """2026-09-23: a concern's deadline is set by its RECEIVER, not its creator.

    `deadline_from` is the day the deadline's count starts — the day the person
    holding the concern took it into work (status → doing) and said how many
    days they need. Additive and deliberately un-backfilled: NULL is what every
    deadline set before this means — one its CREATOR typed on filing, which
    counted from `entry_date` and goes on counting from there
    (routers/concerns._due reads both).

    `create_all` never ALTERs an existing table, so a box that already has
    leader_concerns needs this; IF NOT EXISTS makes it idempotent.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS deadline_from DATE"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern deadline_from migration skipped: {exc}")
    finally:
        db.close()


def add_concern_done_at() -> None:
    """Concerns "время выполнения" column: done_at is the exact moment a concern
    flipped to done (completion_date is only day-grained, so minutes need a real
    timestamp). Best-effort backfill for already-done rows: when the last edit
    landed on the completion day it almost certainly WAS the done-flip, so reuse
    updated_at; anything else stays NULL and renders as "—"."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS done_at TIMESTAMPTZ"
        ))
        db.execute(text(
            "UPDATE leader_concerns SET done_at = updated_at "
            "WHERE done_at IS NULL AND status = 'done' "
            "AND completion_date IS NOT NULL AND updated_at::date = completion_date"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern done_at migration skipped: {exc}")
    finally:
        db.close()


def add_dm_reachability_columns() -> None:
    """Per-account "can the bot reach this person" state. A DM Telegram refuses
    permanently (never started the bot, blocked it, deleted account) used to be
    swallowed into the server log; these two columns carry it to the Profiles
    tab, where an admin can see WHY someone says they got no notification."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE telegram_users ADD COLUMN IF NOT EXISTS dm_failed_at TIMESTAMPTZ"
        ))
        db.execute(text(
            "ALTER TABLE telegram_users ADD COLUMN IF NOT EXISTS dm_error VARCHAR"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] dm reachability columns migration skipped: {exc}")
    finally:
        db.close()


def backfill_concern_units() -> None:
    """Anchor concerns raised by an admin or a shift-manager to the unit of the
    cell they are about.

    Those two roles don't sit on a unit, so creation left brigadir_manager_id
    NULL — and that column is what puts a concern in front of the cell's
    brigadir (the supervisor scope filter), inside a factory, and on the
    receiving end of a step down to the supervisor level. The rows were
    therefore invisible to the very person running the cell. Creation now
    stamps it; this fills in the rows written before that. Resolution matches
    _cell_manager_id: the cell's leader's unit, else the cell's own unit."""
    db = SessionLocal()
    try:
        db.execute(text(
            "UPDATE leader_concerns lc "
            "SET brigadir_manager_id = m.id, "
            "    brigadir_name = COALESCE(lc.brigadir_name, m.name) "
            "FROM cells c "
            "LEFT JOIN role_profiles rp ON rp.id = c.leader_id AND rp.role = 'leader' "
            "JOIN managers m ON m.id = COALESCE(rp.manager_id, c.manager_id) "
            "WHERE lc.brigadir_manager_id IS NULL "
            "  AND lc.cell_code IS NOT NULL "
            "  AND btrim(lc.cell_code) = c.verifix_code"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern unit backfill skipped: {exc}")
    finally:
        db.close()


def add_concern_level_since() -> None:
    """Concerns "прошло времени": the clock restarts every time a concern moves
    up or down the chain, so level_since carries the moment it reached the level
    it sits on now. Backfilled from the concern's LAST escalation — that trail
    row is exactly the instant of the move — and from created_at for rows that
    never moved, so no timer renders empty."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS level_since TIMESTAMPTZ"
        ))
        db.execute(text(
            "UPDATE leader_concerns lc SET level_since = COALESCE("
            "  (SELECT MAX(e.created_at) FROM concern_escalations e "
            "     WHERE e.concern_id = lc.id), lc.created_at) "
            "WHERE lc.level_since IS NULL"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern level_since migration skipped: {exc}")
    finally:
        db.close()


def add_concern_escalation_names() -> None:
    """Concern trail: store the handover as PEOPLE, not just levels. ``from_name``
    is whoever held the concern before a move; ``target_name`` (already there,
    but only ever filled on the top-manager step) now carries the receiver on
    every step.

    Legacy rows are backfilled only where the answer is actually on the concern
    and cannot have drifted — the leader and the unit brigadir are snapshot
    columns on ``leader_concerns``, so a past step to/from those two levels is
    recoverable exactly. Shift- and top-management rotate per concern, so a
    historic step to either is left NULL rather than stamped with today's
    holder: an empty name renders as a bare level chip, an invented one is a
    lie the trail exists to prevent."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE concern_escalations ADD COLUMN IF NOT EXISTS from_name VARCHAR"
        ))
        for col, lvl_col in (("from_name", "from_level"), ("target_name", "to_level")):
            db.execute(text(
                f"UPDATE concern_escalations e SET {col} = CASE "
                f"  WHEN e.{lvl_col} = 'supervisor' THEN lc.brigadir_name "
                f"  WHEN e.{lvl_col} = 'leader' THEN lc.leader_name END "
                "FROM leader_concerns lc "
                f"WHERE lc.id = e.concern_id AND e.{col} IS NULL "
                f"  AND e.{lvl_col} IN ('supervisor', 'leader')"
            ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern escalation names migration skipped: {exc}")
    finally:
        db.close()


def add_concern_level_columns() -> None:
    """Concern escalation rollout: ``level`` is who currently holds the concern
    (leader → supervisor → shift-manager → top-manager; every existing row is a
    leader-level concern), plus the person-specific top-management assignment.
    The concern_escalations history table itself comes from create_all."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS "
            "level VARCHAR NOT NULL DEFAULT 'leader'"
        ))
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS top_manager_profile_id INTEGER"
        ))
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS top_manager_name VARCHAR"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern level columns migration skipped: {exc}")
    finally:
        db.close()


def backfill_concern_profiles() -> None:
    """Point every legacy concern (keyed only by the leader's role row) at the
    leader's profile: role row → (unit, canonical name) → role_profiles.
    Idempotent — only touches rows with a NULL profile; rows without a profile
    match keep working through the leader_role_ref fallback in the concerns
    scope filters."""
    db = SessionLocal()
    try:
        rows = (
            db.query(LeaderConcern)
            .filter(LeaderConcern.leader_profile_id.is_(None),
                    LeaderConcern.leader_role_ref.isnot(None))
            .all()
        )
        if not rows:
            return
        refs = {r.leader_role_ref for r in rows}
        role_rows = {
            t.id: t for t in
            db.query(TelegramUserRole).filter(TelegramUserRole.id.in_(refs)).all()
        }
        profiles = {
            (p.manager_id, p.name): p.id
            for p in db.query(RoleProfile).filter_by(role="leader").all()
        }
        moved = 0
        for c in rows:
            role_row = role_rows.get(c.leader_role_ref)
            if not role_row:
                continue
            pid = profiles.get((role_row.role_id, role_row.full_name))
            if pid:
                c.leader_profile_id = pid
                moved += 1
        if moved:
            db.commit()
            print(f"[startup] backfilled {moved} concern(s) onto leader profiles")
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern profile backfill skipped: {exc}")
    finally:
        db.close()


def add_concern_owner_columns() -> None:
    """Owner-column rollout: the Owner is the concern's CREATOR, keyed by their
    profile identity (owner_role + owner_profile_id — role_profiles.id, or
    managers.id for supervisors) and resolved to the current profile name at
    view time. Also pins "supervisor" as the level a concern OPENS at.

    The one-shot ``UPDATE … SET level='supervisor' WHERE level='leader'`` that
    shipped with this migration is gone: it ran on every boot, and the leader
    step is a live chain level again (a supervisor sends a concern down to their
    leader), so re-running it would silently pull every handed-down concern back
    up on the next restart. The 2026-07 rows it was written for were migrated
    long ago."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS owner_role VARCHAR"
        ))
        db.execute(text(
            "ALTER TABLE leader_concerns ADD COLUMN IF NOT EXISTS owner_profile_id INTEGER"
        ))
        db.execute(text(
            "ALTER TABLE leader_concerns ALTER COLUMN level SET DEFAULT 'supervisor'"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern owner columns migration skipped: {exc}")
    finally:
        db.close()


def backfill_concern_owner() -> None:
    """Give legacy concerns (typed free-text owner, creator only as a telegram
    id) a profile-keyed owner where it can be resolved safely, preferring the
    roles the creator plausibly acted in ON THIS concern: the concern's own
    leader first, then the unit's approved supervisor, then a shift-manager
    role row, then an admin profile. Unresolvable rows stay NULL and keep
    rendering their typed owner text (without a position). Idempotent.

    A WORKER's filing (`worker_name IS NOT NULL`, /cell-concerns) is never
    given an owner profile: its Owner is the worker, read from
    `concern_owner`. Its `created_by` is the leader's account because the
    shop-floor PC stands open on the leader's session, so until 2026-12-08
    rule 1 below took every such row for the leader's own and the Owner
    column printed «<leader> · Leader» over what a worker wrote — re-stamped
    on every boot. Those rows are given back first (the operator: «Owner
    should show who wrote»); nothing else ever writes an owner onto one."""
    db = SessionLocal()
    try:
        given_back = db.execute(text(
            "UPDATE leader_concerns SET owner_role = NULL, owner_profile_id = NULL "
            "WHERE worker_name IS NOT NULL "
            "AND (owner_role IS NOT NULL OR owner_profile_id IS NOT NULL)"
        )).rowcount
        db.commit()
        if given_back:
            print(f"[startup] {given_back} worker concern(s) given back their worker as owner")
        rows = (
            db.query(LeaderConcern)
            .filter(LeaderConcern.owner_role.is_(None),
                    LeaderConcern.worker_name.is_(None),
                    LeaderConcern.created_by.isnot(None))
            .all()
        )
        if not rows:
            return
        # telegram_id of whoever claimed each leader profile: profile (unit,
        # name) ←→ approved leader role row (role_id = unit, full_name = name).
        leader_profiles = {
            p.id: (p.manager_id, p.name)
            for p in db.query(RoleProfile).filter_by(role="leader").all()
        }
        leader_claims = {
            (r.role_id, r.full_name): r.telegram_id
            for r in db.query(TelegramUserRole).filter_by(role="leader", status="approved").all()
        }
        leader_refs = {
            r.id: r.telegram_id
            for r in db.query(TelegramUserRole).filter_by(role="leader").all()
        }
        sup_claims = {
            (r.role_id, r.telegram_id)
            for r in db.query(TelegramUserRole).filter_by(role="supervisor", status="approved").all()
        }
        sm_claims = {
            r.telegram_id: r.role_id
            for r in db.query(TelegramUserRole).filter_by(role="shift-manager", status="approved").all()
        }
        admin_profiles = {
            a.telegram_id: a.profile_id
            for a in db.query(Admin).all() if a.profile_id
        }
        moved = 0
        for c in rows:
            tg = c.created_by
            owner = None
            # 1 ─ the concern's own leader wrote it on themselves
            prof_key = leader_profiles.get(c.leader_profile_id)
            if prof_key and leader_claims.get(prof_key) == tg:
                owner = ("leader", c.leader_profile_id)
            elif c.leader_role_ref and leader_refs.get(c.leader_role_ref) == tg:
                owner = ("leader", c.leader_profile_id)
            # 2 ─ the unit's supervisor logged it for their leader
            elif c.brigadir_manager_id and (c.brigadir_manager_id, tg) in sup_claims:
                owner = ("supervisor", c.brigadir_manager_id)
            # 3 ─ a shift-manager
            elif tg in sm_claims:
                owner = ("shift-manager", sm_claims[tg])
            # 4 ─ an admin
            elif tg in admin_profiles:
                owner = ("admin", admin_profiles[tg])
            if owner and owner[1]:
                c.owner_role, c.owner_profile_id = owner
                moved += 1
        if moved:
            db.commit()
            print(f"[startup] backfilled {moved} concern owner(s) onto profiles")
    except Exception as exc:
        db.rollback()
        print(f"[startup] concern owner backfill skipped: {exc}")
    finally:
        db.close()


def add_edit_requests_batch_id() -> None:
    """Add batch_id column to edit_requests if it does not exist yet (idempotent)."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE edit_requests ADD COLUMN IF NOT EXISTS batch_id VARCHAR"
        ))
        db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_edit_requests_batch_id ON edit_requests (batch_id)"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] batch_id migration skipped: {exc}")
    finally:
        db.close()


DELETION_BATCH_FLAG = "deletion_batch_ids_backfilled"


def backfill_deletion_batch_ids() -> None:
    """
    Group legacy deletion EditRequests (batch_id IS NULL) into per-action
    batches so they render as one row in the Requests tab. Rows inserted by
    one request share the same transaction timestamp (Postgres now()), so
    (manager_id, date, created_at) identifies the original bulk action.
    Guarded by an AppSetting flag so it runs exactly once.
    """
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=DELETION_BATCH_FLAG).first():
            return

        rows = (
            db.query(EditRequest)
            .filter(
                EditRequest.batch_id.is_(None),
                EditRequest.changes["_action"].astext == "delete",
            )
            .all()
        )

        groups: dict = defaultdict(list)
        for r in rows:
            groups[(r.manager_id, r.date, r.created_at)].append(r)

        updated = 0
        for reqs in groups.values():
            if len(reqs) < 2:
                continue  # solo rows render identically with or without batch_id
            bid = str(uuid4())
            for r in reqs:
                r.batch_id = bid
            updated += len(reqs)

        db.add(AppSetting(key=DELETION_BATCH_FLAG, value="1"))
        db.commit()
        print(f"[startup] grouped {updated} legacy deletion requests into batches")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] deletion batch backfill skipped: {exc}")
    finally:
        db.close()


EXCHANGE_TASKS_SEEDED_FLAG = "exchange_tasks_seeded"


def seed_exchange_tasks() -> None:
    """Carry the old per-day task names (collected from existing people_exchange
    documents) into the permanent exchange_tasks list, so making tasks permanent
    does not lose any task the team already uses. Flag-guarded so it runs exactly
    once — a task an admin later removes must not be resurrected on the next boot."""
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=EXCHANGE_TASKS_SEEDED_FLAG).first():
            return

        rows = db.query(HrDocument).filter(HrDocument.doc_type == "people_exchange").all()
        names = sorted({
            (r.payload or {}).get("task_name")
            for r in rows
            if (r.payload or {}).get("target_type") == "task" and (r.payload or {}).get("task_name")
        })

        existing = {t.name for t in db.query(ExchangeTask).all()}
        added = 0
        for name in names:
            if name and name not in existing:
                db.add(ExchangeTask(name=name, active=True))
                added += 1

        db.add(AppSetting(key=EXCHANGE_TASKS_SEEDED_FLAG, value="1"))
        db.commit()
        print(f"[startup] seeded {added} exchange task(s) from existing documents")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] exchange task seed skipped: {exc}")
    finally:
        db.close()


MULTI_ROLE_FLAG = "multi_roles_backfilled"


def migrate_multi_roles() -> None:
    """Multi-role rollout: add the new columns (idempotent) and copy each
    telegram_users row's single role into telegram_user_roles, pointing
    active_role_ref at it. The backfill is flag-guarded so it runs once."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE telegram_users ADD COLUMN IF NOT EXISTS active_role_ref INTEGER"
        ))
        db.execute(text(
            "ALTER TABLE registration_notices ADD COLUMN IF NOT EXISTS role_ref INTEGER"
        ))
        db.commit()

        if db.query(AppSetting).filter_by(key=MULTI_ROLE_FLAG).first():
            return

        migrated = 0
        for u in db.query(TelegramUser).all():
            if not u.role:
                continue
            exists = db.query(TelegramUserRole).filter_by(
                telegram_id=u.telegram_id, role=u.role, role_id=u.role_id,
            ).first()
            if exists:
                role_row = exists
            else:
                role_row = TelegramUserRole(
                    telegram_id=u.telegram_id,
                    role=u.role,
                    role_id=u.role_id,
                    full_name=u.full_name,
                    status=u.status or "pending",
                    created_at=u.created_at,
                    approved_at=u.approved_at,
                )
                db.add(role_row)
                db.flush()
                migrated += 1
            if not u.active_role_ref:
                u.active_role_ref = role_row.id

        db.add(AppSetting(key=MULTI_ROLE_FLAG, value="1"))
        db.commit()
        print(f"[startup] migrated {migrated} user(s) to telegram_user_roles")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] multi-role migration skipped: {exc}")
    finally:
        db.close()


def migrate_leader_role_uniqueness() -> None:
    """Re-key the registrations table off (telegram_id, role, role_id).

    That key is wrong for leaders — their role_id is the UNIT, shared by every
    leader profile in it — so ``uq_user_role_instance`` let one Telegram account
    hold exactly ONE leader profile per unit. A person claiming a second leader
    profile under the same brigadir got "already approved" from the bot and no
    row, and the admin grant path hit an IntegrityError on the insert; either
    way the profile never reached the account's profile switcher.

    Uniqueness now follows the claimed PROFILE for leaders and stays on
    (role, role_id) for every other role, whose role_id already IS the profile.
    Idempotent, and atomic: if the new indexes cannot be built (a duplicate this
    was protecting against) the old constraint is rolled back into place rather
    than left dropped."""
    db = SessionLocal()
    try:
        # create_all builds it as a table CONSTRAINT; a hand-made copy on an
        # older DB may be a plain unique INDEX. Drop whichever exists.
        db.execute(text("ALTER TABLE telegram_user_roles "
                        "DROP CONSTRAINT IF EXISTS uq_user_role_instance"))
        db.execute(text("DROP INDEX IF EXISTS uq_user_role_instance"))
        db.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_user_role_instance_nonleader "
            "ON telegram_user_roles (telegram_id, role, role_id) "
            "WHERE role <> 'leader'"
        ))
        # Unstamped legacy leader rows stay unconstrained here — they were filed
        # under the old constraint, so no unit can hold two of them anyway.
        db.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_user_role_leader_profile "
            "ON telegram_user_roles (telegram_id, profile_key) "
            "WHERE role = 'leader' AND profile_key IS NOT NULL"
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader role uniqueness migration skipped: {exc}")
    finally:
        db.close()


LEADER_PAGE_ACCESS_FLAG = "leader_page_access_backfilled"


def backfill_leader_page_access() -> None:
    """The ``leader`` role was added to TOGGLEABLE_ROLES/DEFAULT_PAGE_ACCESS after
    the page-access matrix (app_settings.page_access) had already been saved. Since
    get_page_access lets the stored per-page lists shadow the code defaults
    (``stored.get(page, DEFAULT_PAGE_ACCESS[page])``), a stored matrix that predates
    leader leaves it with zero pages — every leader then dead-ends on the NoAccess
    screen instead of landing on zagruzka/concerns.

    This one-time, flag-guarded backfill re-adds leader to the pages
    DEFAULT_PAGE_ACCESS grants it, but only where the stored matrix already lists
    that page (i.e. shadows the default) and only when leader is absent from the
    whole matrix (proof it predates the role). Pages the admin never configured
    still fall back to defaults, so they're left untouched; once this runs, admins
    fully own leader's access via the Access tab (a deliberate later uncheck is
    preserved because the flag stops this from running again)."""
    import json
    from app.permissions import SETTING_KEY, DEFAULT_PAGE_ACCESS, PAGE_KEYS

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_PAGE_ACCESS_FLAG).first():
            return

        row = db.query(AppSetting).filter_by(key=SETTING_KEY).first()
        # No stored matrix → code defaults already grant leader its pages; nothing
        # to fix. A stored matrix is what shadows the defaults.
        if row:
            try:
                stored = json.loads(row.value)
            except (ValueError, TypeError):
                stored = {}
            if not isinstance(stored, dict):
                stored = {}

            present = {
                r for roles in stored.values()
                if isinstance(roles, list) for r in roles
            }
            if "leader" not in present:
                changed = False
                for page in PAGE_KEYS:
                    if (
                        "leader" in DEFAULT_PAGE_ACCESS.get(page, [])
                        and isinstance(stored.get(page), list)
                        and "leader" not in stored[page]
                    ):
                        stored[page] = stored[page] + ["leader"]
                        changed = True
                if changed:
                    row.value = json.dumps(stored)
                    db.commit()
                    print("[startup] backfilled leader into stored page-access matrix")

        db.add(AppSetting(key=LEADER_PAGE_ACCESS_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] leader page-access backfill skipped: {exc}")
    finally:
        db.close()


CELLS_PAGE_SUPERVISOR_FLAG = "cells_page_supervisor_2026_09_14_v1"


def open_cells_page_to_supervisors() -> None:
    """2026-09-14 (the operator's directive): supervisors open /cells — their
    own unit's cells, read-only.

    ``DEFAULT_PAGE_ACCESS["cells"]`` now lists "supervisor", but a default only
    decides a matrix that never stored the page: ``get_page_access`` lets a
    stored per-page list shadow it, and every Access-tab save stores every
    page. So on a box where that tab was ever saved the constant alone changes
    nothing, silently. This adds the role to the stored list, once.

    It only ADDS "supervisor" — every role already ticked stays ticked — and
    leaves alone a box with no stored matrix, or one that never stored "cells",
    since the default already answers there. The FLAG is what protects a later
    uncheck on the Access tab: from the next boot on the page is the admin's
    again, and changing what this does needs a NEW flag key, or the old
    "already ran" mark makes it a no-op on every box that has booted once.

    Config only. The narrowing to the supervisor's own unit and the absence of
    any write belong to the endpoints (routers/profiles.py
    ``_cells_viewer_unit``, CAP_CELLS_MANAGE), so nothing here widens what
    anybody may change.
    """
    import json
    from app.permissions import SETTING_KEY

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CELLS_PAGE_SUPERVISOR_FLAG).first():
            return
        row = db.query(AppSetting).filter_by(key=SETTING_KEY).first()
        if row:
            try:
                stored = json.loads(row.value or "{}")
            except (ValueError, TypeError):
                stored = None
            roles = stored.get("cells") if isinstance(stored, dict) else None
            if isinstance(roles, list) and "supervisor" not in roles:
                stored["cells"] = roles + ["supervisor"]
                row.value = json.dumps(stored)
                print(f"[startup] opened /cells to supervisors (was {roles})")
        db.add(AppSetting(key=CELLS_PAGE_SUPERVISOR_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] /cells supervisor access not opened: {exc}")
    finally:
        db.close()


PRODUCTION_PAGE_MANAGERS_FLAG = "production_page_managers_2026_09_30_v1"
PRODUCTION_PAGE_MANAGER_ROLES = ("top-manager", "shift-manager")


def open_production_page_to_managers() -> None:
    """2026-09-30 (the operator's directive): shift- and top-managers open
    «Zagruzka fayli» (/production), so the «Smena hisoboti» board's load and
    plan-fulfilment cells lead to the page those figures come from.

    The twin of ``open_cells_page_to_supervisors`` and for the same reason: a
    stored per-page list shadows ``DEFAULT_PAGE_ACCESS``, so on a box where the
    Access tab was ever saved the new default alone changes nothing. This ADDS
    the two roles to the stored "production" list once — every role already
    ticked stays ticked — and leaves alone a box with no stored matrix, or one
    that never stored the page, since the default already answers there. The
    FLAG is what protects a later uncheck on the Access tab; changing what this
    does needs a NEW flag key.

    Config only. What they may do there is the page's own rule, unchanged:
    ПЛАН/ФАКТ is typed by whoever may open the page (the operator's call — they
    type it too), «Bugungi fakt» people stay admin / brigadir / leader, and a
    shift-manager's picker stays inside their shift ∩ plant
    (``routers/production._resolve_manager_id``).
    """
    import json
    from app.permissions import SETTING_KEY

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PRODUCTION_PAGE_MANAGERS_FLAG).first():
            return
        row = db.query(AppSetting).filter_by(key=SETTING_KEY).first()
        if row:
            try:
                stored = json.loads(row.value or "{}")
            except (ValueError, TypeError):
                stored = None
            roles = stored.get("production") if isinstance(stored, dict) else None
            if isinstance(roles, list):
                add = [r for r in PRODUCTION_PAGE_MANAGER_ROLES if r not in roles]
                if add:
                    stored["production"] = roles + add
                    row.value = json.dumps(stored)
                    print(f"[startup] opened /production to {add} (was {roles})")
        db.add(AppSetting(key=PRODUCTION_PAGE_MANAGERS_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] /production manager access not opened: {exc}")
    finally:
        db.close()


def seed_admins() -> None:
    """Seed the admins table from ADMIN_TELEGRAM_ID (comma-separated) the
    first time — i.e. only while the table is empty. Once seeded, admins are
    managed in the DB and .env changes are ignored. Emptying the table
    deliberately re-seeds from .env on next startup (lockout recovery)."""
    db = SessionLocal()
    try:
        # Seed only while the table is empty. (An earlier force-clear-every-boot
        # hack lived here; it would now wipe /adminreg-assigned admins and their
        # profile links on every restart, so the documented guarded behavior is
        # restored. Lockout recovery still works: empty the table and restart.)
        if db.query(Admin).first():
            return
        ids = settings.admin_telegram_ids
        if not ids:
            return
        for tid in ids:
            db.add(Admin(telegram_id=tid))
        db.commit()
        print(f"[startup] seeded {len(ids)} admin(s) from ADMIN_TELEGRAM_ID")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] admin seed skipped: {exc}")
    finally:
        db.close()


PP_SEED_FLAG = "pp_seed_manager5"
# Bump when backend/app/data/pp_seed_manager5.json changes so prod re-syncs the
# catalog. v2: fixed 3 junk SKU='0' rows → real product F00002812 (18.06 data).
# v3: Оф. Торт faza-yacheyka rebuild. v4: 04.07 update (A1421 → A1437).
PP_CATALOG_VERSION = "4"
PP_CATALOG_FLAG = "pp_catalog_version"


def _load_pp_seed():
    import json
    import os
    path = os.path.join(os.path.dirname(__file__), "data", "pp_seed_manager5.json")
    if not os.path.isfile(path):
        print(f"[startup] production seed file missing: {path}")
        return None
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def resync_production_catalog() -> None:
    """Re-sync manager 5's product catalog + work-center config from the bundled
    seed JSON whenever PP_CATALOG_VERSION advances past what's recorded. Replaces
    products (so stale/junk rows are dropped) and upserts work centers. pp_daily
    keys on (sap_code, work_center), not product ids, so re-inserting is safe.
    NOTE: this overwrites admin labor-time edits — acceptable in the pilot; a
    self-service catalog import will supersede it."""
    from app.models import PPProduct, PPWorkCenter

    db = SessionLocal()
    try:
        row = db.query(AppSetting).filter_by(key=PP_CATALOG_FLAG).first()
        if row and row.value == PP_CATALOG_VERSION:
            return
        seed = _load_pp_seed()
        if not seed:
            return
        mid = seed["manager_id"]

        db.query(PPProduct).filter_by(manager_id=mid).delete()
        for p in seed.get("products", []):
            db.add(PPProduct(
                manager_id=mid, sap_code=p["sap_code"], name=p.get("name") or "",
                work_center=p.get("work_center") or "", labor_time=p.get("labor_time"),
                sort_order=p.get("sort_order", 0),
            ))

        existing = {w.code: w for w in db.query(PPWorkCenter).filter_by(manager_id=mid).all()}
        seed_codes = set()
        for w in seed.get("work_centers", []):
            seed_codes.add(w["code"])
            wc = existing.get(w["code"])
            if wc:
                wc.shtatka = w.get("shtatka") or 0
                wc.capacity = w.get("capacity")
                wc.active = True
            else:
                db.add(PPWorkCenter(
                    manager_id=mid, code=w["code"], shtatka=w.get("shtatka") or 0,
                    capacity=w.get("capacity"), sort_order=w.get("sort_order", 0),
                ))
        # WCs dropped from the seed would otherwise linger as empty team cards
        for code, wc in existing.items():
            if code not in seed_codes:
                wc.active = False

        if row:
            row.value = PP_CATALOG_VERSION
        else:
            db.add(AppSetting(key=PP_CATALOG_FLAG, value=PP_CATALOG_VERSION))
        db.commit()
        print(f"[startup] re-synced production catalog to v{PP_CATALOG_VERSION} "
              f"({len(seed.get('products', []))} products)")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] production catalog resync skipped: {exc}")
    finally:
        db.close()


def seed_production_pilot() -> None:
    """Seed the pilot brigadir's (manager 5, Абдугамитов Мухаммад) production
    catalog + work centers from the ABC Excel 'Sheet1 Торт'. Flag-guarded so it
    runs exactly once; new pp_* tables are created by create_all beforehand."""
    import json
    import os
    from app.models import PPProduct, PPWorkCenter

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PP_SEED_FLAG).first():
            return
        path = os.path.join(os.path.dirname(__file__), "data", "pp_seed_manager5.json")
        if not os.path.isfile(path):
            print(f"[startup] production seed file missing: {path}")
            return
        with open(path, encoding="utf-8") as fh:
            seed = json.load(fh)
        mid = seed["manager_id"]

        existing_wc = {w.code for w in db.query(PPWorkCenter).filter_by(manager_id=mid).all()}
        for w in seed.get("work_centers", []):
            if w["code"] in existing_wc:
                continue
            db.add(PPWorkCenter(
                manager_id=mid, code=w["code"], shtatka=w.get("shtatka") or 0,
                capacity=w.get("capacity"), sort_order=w.get("sort_order", 0),
            ))

        if db.query(PPProduct).filter_by(manager_id=mid).count() == 0:
            for p in seed.get("products", []):
                db.add(PPProduct(
                    manager_id=mid, sap_code=p["sap_code"], name=p.get("name") or "",
                    work_center=p.get("work_center") or "", labor_time=p.get("labor_time"),
                    sort_order=p.get("sort_order", 0),
                ))

        db.add(AppSetting(key=PP_SEED_FLAG, value="1"))
        # Fresh install already has the current catalog → stamp version so the
        # resync step is a no-op here.
        if not db.query(AppSetting).filter_by(key=PP_CATALOG_FLAG).first():
            db.add(AppSetting(key=PP_CATALOG_FLAG, value=PP_CATALOG_VERSION))
        db.commit()
        print(f"[startup] seeded production pilot for manager {mid}: "
              f"{len(seed.get('products', []))} products, {len(seed.get('work_centers', []))} WCs")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] production pilot seed skipped: {exc}")
    finally:
        db.close()


def relax_pp_upload_manager() -> None:
    """pp_uploads.manager_id becomes nullable: a NULL row holds the GLOBAL
    plant-wide фаза/заголовок slice for a date (the SAP export is one file for
    everyone; brigadir views filter it at read time). Existing per-brigadir
    rows stay as legacy history."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE pp_uploads ALTER COLUMN manager_id DROP NOT NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] pp_uploads manager_id relax skipped: {exc}")
    finally:
        db.close()


PP_ACTUAL_DELIV_FLAG = "pp_actual_from_deliv_v1"


def backfill_pp_actual_from_deliv() -> None:
    """Re-point pp_daily.actual_qty («Факт») at the order-header «Поставлено»
    (Excel «План пост», col M) instead of the old фаза «ПодтвВыходПрод», for every
    date whose raw faza+zaga uploads are still stored. Brings already-loaded
    snapshots in line with the new «Факт» definition without a manual re-upload.

    Replays the same join the upload now does: order → «Поставлено» from the
    stored заголовок, summed once per matching фаза operation, grouped by
    (SAP, work center). Flag-guarded so it runs exactly once. Dates without a
    stored заголовок — or whose «Поставлено» sums to zero — are left untouched,
    so we never wipe a live actual when the source is missing/misaligned."""
    from app.models import PPDaily, PPUpload

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PP_ACTUAL_DELIV_FLAG).first():
            return

        # stored slices indexed by (manager, date)
        zaga = {(u.manager_id, u.date): u for u in
                db.query(PPUpload).filter(PPUpload.file_type == "zaga").all()}
        faza = {(u.manager_id, u.date): u for u in
                db.query(PPUpload).filter(PPUpload.file_type == "faza").all()}

        updated_rows = updated_days = 0
        for key, fz in faza.items():
            zg = zaga.get(key)
            if not zg or not zg.rows:
                continue  # no «Поставлено» source for this date → leave as-is
            # zaga row: [order, sku, plant, ordqty, deliv, conf, date, name, status]
            order_deliv: dict[str, float] = {}
            for r in zg.rows:
                if r and r[0] is not None and len(r) > 4:
                    try:
                        order_deliv[str(r[0])] = float(r[4] or 0)
                    except (TypeError, ValueError):
                        pass
            if not order_deliv:
                continue
            # faza row: [order, op, wc, sku, name, plan, status, date, conf]
            agg: dict[tuple[str, str], float] = defaultdict(float)
            for r in (fz.rows or []):
                if not r or len(r) < 4:
                    continue
                sku = r[3]
                if not sku or sku == "—":
                    continue
                agg[(str(sku), str(r[2]))] += order_deliv.get(str(r[0]), 0.0)
            if sum(agg.values()) <= 0:
                continue  # nothing delivered / misaligned source → don't zero actuals

            mid, day = key
            touched = False
            for d in db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date == day).all():
                new_actual = agg.get((str(d.sap_code), str(d.work_center)))
                if new_actual is None or float(d.actual_qty or 0) == new_actual:
                    continue
                d.actual_qty = new_actual
                updated_rows += 1
                touched = True
            if touched:
                updated_days += 1

        db.add(AppSetting(key=PP_ACTUAL_DELIV_FLAG, value="1"))
        db.commit()
        print(f"[startup] pp actual←Поставлено backfill: {updated_rows} row(s) across {updated_days} day(s)")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] pp actual backfill skipped: {exc}")
    finally:
        db.close()


PP_EFF_BASE_FLAG = "pp_efficiency_base_480"


def rescale_pp_efficiency_base() -> None:
    """One-time rescale of the efficiency store from the legacy 500-minute
    nominal base to the real 480-minute shift (85% is now 408 min/head).

    Only values that are PROVABLY legacy are touched — exactly 425/head, the
    Excel's «Для 85% труд» constant (85% × 500). The new UI can never produce
    425.00 (88.5% × 480 = 424.8), so re-running after fresh saves is safe, and
    already-shift-based configs (e.g. manager 5's ≈407.5/head) stay untouched.

    - pp_work_centers.capacity: rate 425/head → shtatka × 408.
    - pp_day_settings.productive_min: 425 → 408 (the pin was saved by a
      brigadir typing «85» into the old 500-base box).
    """
    from app.models import PPWorkCenter, PPDaySetting

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PP_EFF_BASE_FLAG).first():
            return
        caps = pins = 0
        for wc in db.query(PPWorkCenter).all():
            if wc.capacity and wc.shtatka:
                rate = float(wc.capacity) / int(wc.shtatka)
                if abs(rate - 425.0) < 0.05:
                    wc.capacity = int(wc.shtatka) * 408
                    caps += 1
        for ds in db.query(PPDaySetting).all():
            if ds.productive_min is not None and abs(float(ds.productive_min) - 425.0) < 0.05:
                ds.productive_min = 408
                pins += 1
        db.add(AppSetting(key=PP_EFF_BASE_FLAG, value="1"))
        db.commit()
        print(f"[startup] pp efficiency base 500→480: {caps} capacity row(s), "
              f"{pins} day pin(s) rescaled 425→408/head")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] pp efficiency base rescale skipped: {exc}")
    finally:
        db.close()


MANAGERS_SEEDED_FLAG = "managers_seeded"


def seed_managers_and_sources() -> None:
    """Ensure supervisors (managers) and sheet sources exist. The manager seed
    is flag-guarded after its first run: admins now manage units in the
    Profiles tab, and re-adding missing MANAGERS entries on every boot would
    resurrect a unit an admin deliberately deleted."""
    db = SessionLocal()
    try:
        if not db.query(AppSetting).filter_by(key=MANAGERS_SEEDED_FLAG).first():
            for mgr_id, name, shift in MANAGERS:
                existing = db.query(Manager).filter(Manager.id == mgr_id).first()
                if not existing:
                    # The original production units: their загрузка counts.
                    db.add(Manager(id=mgr_id, name=name, shift=shift, zagruzka_on=True))
                    print(f"[startup] Added manager {mgr_id}: {name}")
            db.add(AppSetting(key=MANAGERS_SEEDED_FLAG, value="1"))

        for name, sheet_id in SHEET_SOURCES:
            existing = db.query(SheetSource).filter(SheetSource.name == name).first()
            if not existing:
                db.add(SheetSource(name=name, sheet_id=sheet_id))
                print(f"[startup] Added sheet source: {name}")

        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] manager/source seed skipped: {exc}")
    finally:
        db.close()


def drop_retired_sheet_sources() -> None:
    """2026-11-17: the загрузка's two Google Sheets — «source» («Минут» +
    «Одам сони») and «shift_report» («Смена отчёт») — are disconnected. Their
    rows stay in production_data / headcount_data / downtime_data /
    cell_perenaladka as the frozen history; only the two stored links go.
    Idempotent: a second boot finds nothing to delete."""
    db = SessionLocal()
    try:
        n = (db.query(SheetSource)
             .filter(SheetSource.name.in_(("source", "shift_report")))
             .delete(synchronize_session=False))
        db.commit()
        if n:
            print(f"[startup] retired sheet sources removed: {n}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] retired sheet sources not removed: {exc}")
    finally:
        db.close()


CELL_PEREN_WIPE_FLAG = "cell_perenaladka_wipe_2026_08_06"


def wipe_cell_perenaladka_history() -> None:
    """One-shot wipe of the hand-entered TEST rows in ``cell_perenaladka``
    (2026-08-06). The /idle-cell Perenaladka tab now imports its historical
    minutes from the shift report's per-cell «Переналадка» columns, and the
    user chose to clear the trial data first so the sheet becomes the baseline
    (sheet wins on every later conflict). Flag-guarded: runs exactly once, so
    entries made on the page after the first import are never wiped again."""
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CELL_PEREN_WIPE_FLAG).first():
            return

        n = db.query(CellPerenaladka).delete()
        if n:
            print(f"[startup] cell_perenaladka: wiped {n} test row(s) before the first sheet import")

        db.add(AppSetting(key=CELL_PEREN_WIPE_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] cell_perenaladka wipe skipped: {exc}")
    finally:
        db.close()


# One flag per floor date. Bumping the date needs a NEW key: the old flag says
# "the 10 Aug purge already ran", which is true and must stay true, while the
# 11 Aug purge has not. Reusing the key would make the new floor a no-op on
# every box that had already booted once.
LEADER_AI_PURGE_FLAG = "leader_ai_purged_pre_2026_08_13"


def purge_leader_ai_history() -> None:
    """One-shot purge of every AI proof-review verdict dated before the review
    floor (`services.leader_ai.DEFAULT_FLOOR`, **13 Aug 2026** since
    2026-08-14 — the day automatic shift-1 review begins, so the platform
    states ONE start date instead of two).

    The historical backfill judged months of reports under questions the system
    no longer asks, so those verdicts are not data to repair: they are answers
    to a retired question, and nothing on the page can tell the two apart by
    looking. The same now goes for 11–12 Aug: the user does not want them, and
    a floor above verdicts that still show in the triage queue would restate
    the very contradiction moving the floor was meant to remove.

    Pins the review floor to the same date — discovery back-fills everything
    ever filed, and without the floor the next drain pass would re-insert the
    deleted history as `pending` and re-spend the Gemini quota on it. The floor
    is only ever RAISED here, never lowered.

    Flag-guarded per date, so verdicts written from the floor onward are never
    touched, and an admin who later moves the floor from the page (see
    `POST /api/leader-ai/history/clear`) is not overruled on the next boot.
    """
    from app.services.leader_ai import DEFAULT_FLOOR, FLOOR_SETTING

    FLOOR = DEFAULT_FLOOR
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_AI_PURGE_FLAG).first():
            return

        n = (db.query(LeaderAiReview)
             .filter(LeaderAiReview.date < FLOOR)
             .delete(synchronize_session=False))
        row = db.query(AppSetting).filter_by(key=FLOOR_SETTING).first()
        if row is None:
            db.add(AppSetting(key=FLOOR_SETTING, value=FLOOR))
        elif (row.value or "") < FLOOR:
            row.value = FLOOR
        db.add(AppSetting(key=LEADER_AI_PURGE_FLAG, value="1"))
        db.commit()
        if n:
            print(f"[startup] leader_ai_reviews: purged {n} verdict(s) before {FLOOR}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] leader-ai purge skipped: {exc}")
    finally:
        db.close()


# Named after the shifts it clears, and versioned, for the same reason the floor
# purge above is: the flag records "this exact pause has been applied once". If
# `REVIEW_PAUSED_SHIFTS` ever changes, this key must change WITH it, or the old
# "already ran" mark makes the new pause a no-op on every box that has booted.
LEADER_AI_PAUSE_FLAG = "leader_ai_review_paused_shift2_v1"


def drop_paused_shift_reviews() -> None:
    """Take the paused shifts' work OUT of the AI queue, once.

    Closing the doors (services/leader_ai.REVIEW_PAUSED_SHIFTS) stops new rows;
    it does nothing about the ones queued before the pause existed. Those would
    sit `pending` forever now that the drain refuses them — inflating «N queued»
    on the admin strip and holding coverage below 100% with work nothing will
    ever do. A queue figure that never moves is how an operator learns to stop
    reading the strip.

    **Only never-judged rows go.** `reviewed_at IS NULL AND resolution IS NULL`
    is the whole rule: a verdict already written is an answer somebody may have
    acted on, and a human ruling is that row's terminal state. What is deleted
    is queue debris — the platform's own words for it (`scope="unjudged"` in the
    cleanup tool) — and it is not lost: `discover()` re-finds every one of these
    refs the moment the pause lifts, because the ref is what made them known.
    """
    from app.services.leader_ai import REVIEW_PAUSED_SHIFTS

    if not REVIEW_PAUSED_SHIFTS:
        # Nothing paused — and deliberately no flag written, so the guard stays
        # honest about never having run.
        return

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_AI_PAUSE_FLAG).first():
            return
        n = (db.query(LeaderAiReview)
             .filter(LeaderAiReview.shift.in_(REVIEW_PAUSED_SHIFTS),
                     LeaderAiReview.reviewed_at.is_(None),
                     LeaderAiReview.resolution.is_(None))
             .delete(synchronize_session=False))
        db.add(AppSetting(key=LEADER_AI_PAUSE_FLAG, value="1"))
        db.commit()
        shifts = "/".join(str(s) for s in REVIEW_PAUSED_SHIFTS)
        print(f"[startup] leader-ai: shift {shifts} review paused"
              + (f", {n} unjudged row(s) dropped from the queue" if n else ""))
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] leader-ai pause cleanup skipped: {exc}")
    finally:
        db.close()


# Named after the shift and the day it was decided, and versioned, for the same
# reason every other one-shot here is: the flag records "this exact backfill has
# been applied once". Widening it later (another shift, an earlier floor) needs
# a NEW key, or the old mark makes the new backfill a no-op on every box that
# has booted.
LEADER_AI_SHIFT2_BACKLOG_FLAG = "leader_ai_shift2_backlog_2026_08_22_v1"


def queue_shift2_backlog() -> None:
    """Send shift 2's already-closed days to the AI, once.

    Lifting the pause (services/leader_ai.REVIEW_PAUSED_SHIFTS) opens the doors
    for days closed FROM NOW ON. It does nothing about the nights closed while
    the pause held, and nothing periodic will find them either: the recurring
    discovery pass is the sheet layer, and shift 2 files only in the bot. Those
    days would sit reviewed-by-nobody forever unless an admin happened to press
    «Tekshirish» — while shift 1 beside them is checked automatically.

    The user's ruling (2026-08-22) is full parity from `AUTO_FROM`, so the floor
    here is that same date and nothing earlier. Every bound that governs a live
    close still governs this: `queue_report` honours the review floor, refuses a
    rehearsal day, skips a ref already queued and only ever queues a task that
    is done AND carries media. So it is insert-only, it is idempotent, and a
    second run (a new flag key) would add exactly the rows the first could not.

    **The cost is real and is the point of the flag**: this is a one-off Gemini
    spend over every shift-2 night since 13 Aug, those nights re-score against
    the verified number, and their reports go out late (the drain's sweep sends
    newest-first, so today's report is never behind a fortnight-old one).
    """
    from app.models import LeaderTaskDay
    from app.services import leader_ai

    if leader_ai.review_paused(2):
        # The pause is back on for shift 2 — queueing its backlog now would be
        # the one thing the pause exists to stop. No flag written, so the guard
        # stays honest about never having run.
        return

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_AI_SHIFT2_BACKLOG_FLAG).first():
            return
        units = [m.id for m in db.query(Manager).filter(Manager.shift == 2).all()]
        added = 0
        if units:
            days = (db.query(LeaderTaskDay)
                    .filter(LeaderTaskDay.closed_at.isnot(None),
                            LeaderTaskDay.manager_id.in_(units),
                            LeaderTaskDay.date >= leader_ai.AUTO_FROM)
                    .order_by(LeaderTaskDay.date).all())
            for day in days:
                added += leader_ai.queue_report(db, day=day)
        db.add(AppSetting(key=LEADER_AI_SHIFT2_BACKLOG_FLAG, value="1"))
        db.commit()
        if added:
            # The same record every other automatic hand-off writes, so the
            # admin strip shows this as a run with a bar and an ETA instead of a
            # queue that grew by a thousand rows overnight with no explanation.
            leader_ai.note_auto_run(db, added, "shift 2 backlog")
        print(f"[startup] leader-ai: shift 2 un-paused"
              + (f", {added} backlog proof(s) queued for review" if added
                 else ", no backlog to queue"))
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] leader-ai shift 2 backlog skipped: {exc}")
    finally:
        db.close()


ROLE_PROFILES_FLAG = "role_profiles_backfilled_v1"


def backfill_role_profiles() -> None:
    """Pre-created-profiles rollout. One-time (flag-guarded): every existing
    role registration becomes a claimed profile — the 4 hardcoded shift-admin
    slots turn into editable shift-manager profiles (role rows re-pointed from
    slot number to profile id), top-managers' typed names become profiles
    (role_id set to the profile), leaders' typed names become leader profiles
    under their unit (role rows unchanged — they keep role_id = manager id).
    Every boot (idempotent): admins without a profile get one, named from
    their Telegram account where known, so /adminreg-era invariants hold for
    legacy .env-seeded admins too."""
    db = SessionLocal()
    try:
        if not db.query(AppSetting).filter_by(key=ROLE_PROFILES_FLAG).first():
            from app.routers.auth import SHIFT_ADMIN_SLOTS  # slots' last use — retired after this

            # Shift managers: slots → profiles, remap role rows slot→profile id.
            slot_to_profile: dict[int, int] = {}
            for idx, slot in enumerate(SHIFT_ADMIN_SLOTS, start=1):
                p = RoleProfile(role="shift-manager", name=slot["name"], shift=slot["shift"])
                db.add(p)
                db.flush()
                slot_to_profile[idx] = p.id
            for r in db.query(TelegramUserRole).filter_by(role="shift-manager").all():
                if r.role_id in slot_to_profile:
                    r.role_id = slot_to_profile[r.role_id]

            # Top managers: typed names → profiles, role rows point at them.
            tm_rows = (
                db.query(TelegramUserRole)
                .filter(TelegramUserRole.role == "top-manager",
                        TelegramUserRole.status != "rejected")
                .all()
            )
            tm_profiles: dict[str, int] = {}
            for r in tm_rows:
                name = (r.full_name or "").strip()
                if not name:
                    continue
                if name not in tm_profiles:
                    p = RoleProfile(role="top-manager", name=name)
                    db.add(p)
                    db.flush()
                    tm_profiles[name] = p.id
                r.role_id = tm_profiles[name]

            # Leaders: typed names → profiles under their unit. Role rows keep
            # role_id = the supervisor's manager id (JWT/Concerns contract).
            seen: set[tuple[str, int | None]] = set()
            for r in (
                db.query(TelegramUserRole)
                .filter(TelegramUserRole.role == "leader",
                        TelegramUserRole.status != "rejected")
                .all()
            ):
                name = (r.full_name or "").strip()
                key = (name, r.role_id)
                if not name or key in seen:
                    continue
                seen.add(key)
                db.add(RoleProfile(role="leader", name=name, manager_id=r.role_id))

            db.add(AppSetting(key=ROLE_PROFILES_FLAG, value="1"))
            db.commit()
            print(f"[startup] backfilled role profiles: {len(slot_to_profile)} shift-manager, "
                  f"{len(tm_profiles)} top-manager, {len(seen)} leader")

        # Admins → profiles (idempotent, runs every boot so .env re-seeds get one).
        users_by_tid = {u.telegram_id: u for u in db.query(TelegramUser).all()}
        created = 0
        admins = db.query(Admin).order_by(Admin.id).all()
        for n, a in enumerate(admins, start=1):
            if a.profile_id and db.query(RoleProfile).filter_by(id=a.profile_id, role="admin").first():
                continue
            u = users_by_tid.get(a.telegram_id)
            # telegram_users.full_name mirrors the LAST-CLAIMED role profile
            # (e.g. the user's leader name) — never name an admin profile after
            # it. Use the @username or a placeholder; admins rename in Settings.
            name = (f"@{u.username}" if u and u.username else "") or f"Admin {n}"
            p = RoleProfile(role="admin", name=name)
            db.add(p)
            db.flush()
            a.profile_id = p.id
            created += 1
        if created:
            db.commit()
            print(f"[startup] linked {created} admin(s) to admin profiles")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] role-profiles backfill skipped: {exc}")
    finally:
        db.close()


def seed_setup_times() -> None:
    """Seed the setup_times register from the bundled «периналадка» workbook
    extract (data/setup_times_seed.json). Flag-guarded so it runs exactly once
    — after that the register is maintained from the Setup times page and must
    not be overwritten (the seed has no SKUs; those are filled in by hand).
    The setup_times table itself comes from Base.metadata.create_all."""
    import json
    import os
    from app.models import SetupTime

    FLAG = "setup_times_seeded"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=FLAG).first():
            return
        path = os.path.join(os.path.dirname(__file__), "data", "setup_times_seed.json")
        if not os.path.isfile(path):
            print(f"[startup] setup-times seed file missing: {path}")
            return
        with open(path, encoding="utf-8") as fh:
            rows = json.load(fh)["rows"]
        for r in rows:
            db.add(SetupTime(
                manager_id=r.get("manager_id"),
                supervisor=r.get("supervisor") or "",
                cell=r["cell"],
                minutes=r.get("minutes"),
                reason=r.get("reason") or "",
            ))
        db.add(AppSetting(key=FLAG, value="1"))
        db.commit()
        print(f"[startup] seeded setup_times with {len(rows)} rows")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] setup-times seed skipped: {exc}")
    finally:
        db.close()


def seed_owners() -> None:
    """The platform's owners among the admins (services/admin_guard.py), by
    account — written once, flag-guarded, so a later edit of the table is
    never undone by a restart."""
    from app.models import SuperAdmin
    from app.services import admin_guard

    FLAG = "owners_seeded"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=FLAG).first() or not admin_guard.SEED:
            return
        have = {t for (t,) in db.query(SuperAdmin.telegram_id).all()}
        for tid in admin_guard.SEED:
            if tid not in have:
                db.add(SuperAdmin(telegram_id=tid))
        db.add(AppSetting(key=FLAG, value="1"))
        db.commit()
        admin_guard.forget()
        print(f"[startup] owners seeded: {len(admin_guard.SEED)}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] owners seed skipped: {exc}")
    finally:
        db.close()


def seed_equipment() -> None:
    """Seed the «Uskunalar» register from the bundled workbook extract
    (data/equipment_seed.json). Flag-guarded so it runs exactly once — after
    that the register is edited on the page and must never be overwritten."""
    import json
    import os
    from app.models import Equipment

    FLAG = "equipment_seeded"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=FLAG).first():
            return
        path = os.path.join(os.path.dirname(__file__), "data", "equipment_seed.json")
        if not os.path.isfile(path):
            print(f"[startup] equipment seed file missing: {path}")
            return
        with open(path, encoding="utf-8") as fh:
            rows = json.load(fh)["rows"]
        if db.query(Equipment).count() == 0:
            for r in rows:
                db.add(Equipment(**r))
        db.add(AppSetting(key=FLAG, value="1"))
        db.commit()
        print(f"[startup] seeded equipment with {len(rows)} rows")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] equipment seed skipped: {exc}")
    finally:
        db.close()


# ── «Uskunalar» items linked to their cells (docs/equipment.md) ─────────────
# 2026-12-02, the operator, after going through the register's leaders one
# question at a time: «ship the certain connections. Connect the INV to the
# cell. Display our version of the names of the leaders and supervisors.»
# 218 of the 226 rows naming a leader get the cell their answers gave (one
# cell per item; «9412, 9423» = the Sdoba items' shift-1 and shift-2 cells,
# the sheet's two-and-two rule). The other 8 — and the 93 rows naming no
# leader — stay unlinked: the rule picked no cell for them, and the operator
# reviews proposals first. A linked row's brigadir and leader are then READ off
# its cell (`services/equipment_cells.py`); every row's typed brigadir and
# leader are rewritten from the sheet's spelling to the platform's names
# (`Maksudov Alisher`, on no unit, keeps his). Once; a row whose cell was set
# to something else meanwhile is left alone and named in the report.
EQUIPMENT_CELLS_FLAG = "equipment_cells_linked_2026_12_02"
_EQUIPMENT_CELLS = {   # cell code(s) → register ids («a-b» = a run)
    "7314": "1-2",
    "7611": "3-7 9-10",
    "7511": "11-16",
    "7311": "17-25 29-33",
    "7312": "26-28 34-35",
    "7411": "36-42",
    "8920": "43-63",
    "7212": "64-66",
    "0910": "67",
    "7711": "80-87",
    "8811": "88-103",
    "7213": "104-118",
    "6411": "121-122",
    "8911": "124-128",
    "6712": "129-130",
    "4421": "131-136",
    "2521": "137-140",
    "4521": "141",
    "4614": "142-145",
    "4221": "147-160",
    "3911": "163-165",
    "6911": "166-174",
    "7011": "184-189",
    "2312": "190-197",
    "2811": "202-203",
    "0811": "206-224",
    "9412, 9423": "283-310",
}
_EQUIPMENT_BRIGADIRS = {   # the sheet's text → the platform's unit names
    "Akbarov Ali": "Akbarov Tursunali",
    "Artikova Ma'suda": "Artikova Masuda",
    "Ergashev Muhriddin": "Ergashev Muxriddin",
    "Gulnora opa": "Alimova Gulnora Ismailovna",
    "Hakimov Ruslan": "Xakimov Ruslan",
    "O'rozov Asqar": "O'razov Asqar",
    "Ortiqova Masuda": "Artikova Masuda",
    "Rahimova Kamola,Hakimov Ruslan": "Raximova Kamola, Xakimov Ruslan",
    "Rahimova Kamola,Olishov Islom": "Raximova Kamola, Olishev Islom",
    "Tolipova Ma'mura": "Talipova Mamura",
    "Tolipova Mamura": "Talipova Mamura",
}
_EQUIPMENT_LEADERS = {     # the sheet's text → the platform's profile names
    "Abduhoshimov Ixtiyor": "Abduxoshimov Ixtiyorjon Ikrom O’g'li",
    "Amirovova Elnura": "Amirova Elnora Uktamovna",
    "Ashurov Shaahzod": "Ashurov Shohzod Abdiqahhor Og'li",
    "G'iyosova Hilola": "Giyasova Xilola Taxirdjanovna",
    "Hasan": "Abdullayev Hasan Quddus O'g'li",
    "Inoyateva Habiba": "Inoyatova Xabiba Gapirovna",
    "Jonnayev Asliddin": "Jonnayev Asliddin Akromovich",
    "Karimjonova Mohinur": "Karimjonova Mohinur Sherzod Qizi",
    "Karimov Asqar": "Karimov Asqar Akrom O'g'li",
    "Ko'lboyeva Jumagul": "Kulboyeva Djumagul Satibaldiyevna",
    "Mahmudov Mirvohid": "Maxmudov Mirvoxid Zokirovich",
    "Mamajanov Sardor": "Mamajonov Sardorbek Murodjon O'g'li",
    "Nabixonov Amirxon": "Nabixonov Amirxon Ma'rupxon O'g'li",
    "Niyozova Izzatulla,Abduraxiqov Aktam": "Niyozov Izzatilla Xikmatulla O'g'li, Abdirafikov Adxamjon Abdumalik Ogli",
    "Nodir": "Turdimurodov Nodirjon Latibjon O'g'li",
    "Normonov Xurshid": "Normanov Xurshidbek Musaddin O’g'li",
    "Oysha": "Omonxonova Oisha Akbar Qizi",
    "Rajabov Shuhrat": "Radjapov Shuxrat Raxim O'g'li",
    "Ro'ziyeva Iqbola": "Ruziyeva Iqbol Jurayevna",
    "Saidova Hosiyat": "Saidova Xosiyatxon Erkabayevna",
    "Tursunboyev Abduqodir": "Tursunboyev Abduqodir Absalom O'g'li",
    "Usmonjonov G'iyosiddin": "Usmonjonov G'iyosjon G'ulom O'g'li",
    "Xidirova Zebo,Jurayeva Hulkar": "Xidirova Zebo Karimovna, Jurayeva Xulkaroy Nozimjonovna",
    "Yaxshilikov Diyor": "Yaxshilikov Diyorbek Asomiddin O'g'li",
    "Yuldashev Abbos,Majidov Olim": "Yo'ldoshev Abbos Ziyoddula O'g'li, Majidov Olimjon Xamid O'g'li",
    "Yusupova Feruza,rkanboyev Zafarjon": "Yusupova Firuza Rustamovna, Erkanboyev Zafarjon Buribay O'g'li",
}


def _id_runs(s: str) -> list[int]:
    out = []
    for part in s.split():
        a, _, b = part.partition("-")
        out += range(int(a), int(b or a) + 1)
    return out


def link_equipment_cells() -> None:
    _link_equipment(EQUIPMENT_CELLS_FLAG, _EQUIPMENT_CELLS, "Uskunalar · uskunalar yacheykalarga bog'landi")


# …and the last 8 (2026-12-02, the operator: «Why these are left without
# connection. I remember answering these questions» — they had: one cell per
# item, by machine type, within the leader's own cells). The Unifiller
# depositors go with the batter mixers on Normanov's 7213; the waffle irons make
# product, so Xidirova's 2312, not Jurayeva's packing 2811; the Robot Coupe and
# the soufflé doser fit both cakes cells, so — as with twin cells — the first
# leader named, Yusupova's 4113.
EQUIPMENT_CELLS_REST_FLAG = "equipment_cells_linked_2026_12_02_rest"
_EQUIPMENT_CELLS_REST = {"7213": "119-120", "4113": "161-162", "2312": "198-201"}


def link_equipment_cells_rest() -> None:
    _link_equipment(EQUIPMENT_CELLS_REST_FLAG, _EQUIPMENT_CELLS_REST,
                    "Uskunalar · qolgan 8 ta uskuna yacheykaga bog'landi")


# …and of the 93 rows naming no leader, the ones the operator placed when asked
# group by group (2026-12-02, «if I skip keep them unlinked»): Sultonova's three
# decor rooms and «Raskatka testo B 0». The other 82 stay unlinked.
EQUIPMENT_CELLS_NO_LEADER_FLAG = "equipment_cells_linked_2026_12_02_no_leader"
_EQUIPMENT_CELLS_NO_LEADER = {"7013": "175-177", "7014": "178-180", "6913": "181-183", "8311": "251-252"}


def link_equipment_cells_no_leader() -> None:
    _link_equipment(EQUIPMENT_CELLS_NO_LEADER_FLAG, _EQUIPMENT_CELLS_NO_LEADER,
                    "Uskunalar · lidersiz 11 ta uskuna yacheykaga bog'landi")


def _link_equipment(flag: str, links: dict, title: str) -> None:
    from app.models import Equipment

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        want = {i: code for code, runs in links.items() for i in _id_runs(runs)}
        linked = had = renamed = 0
        clash = []
        for e in db.query(Equipment).order_by(Equipment.id).all():
            code = want.pop(e.id, None)
            if code is not None:
                if e.cell_code == code:
                    had += 1
                elif not e.cell_code:
                    e.cell_code = code
                    linked += 1
                else:
                    clash.append(f"#{e.id} {e.name_real or e.name_doc}: {e.cell_code} (kutilgan {code})")
            brig = _EQUIPMENT_BRIGADIRS.get(e.brigadir, e.brigadir)
            lead = _EQUIPMENT_LEADERS.get(e.leader, e.leader)
            if (brig, lead) != (e.brigadir, e.leader):
                e.brigadir, e.leader = brig, lead
                renamed += 1
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        gone = sorted(want)
        print(f"[startup] equipment cells: linked {linked}, already {had}, renamed {renamed}, "
              f"clash {len(clash)}, missing {len(gone)}")
        _dm_report("ok" if not (clash or gone) else "warn", title,
                   status=f"{linked + had} ta uskuna yacheykasiga bog'landi",
                   rows=[("🔗", "Yangi bog'langan", str(linked)),
                         ("✔️", "Avvaldan shu yacheykada", str(had)),
                         ("✏️", "Brigadir / lider nomi platformadagidek yozildi", str(renamed)),
                         ("⚠️", "Boshqa yacheyka yozilgan — tegilmadi", clash),
                         ("❓", "Ro'yxatda topilmadi (o'chirilgan)", [f"#{i}" for i in gone])],
                   notes=[("ℹ️", "Bog'langan uskunaning brigadiri va lideri endi yacheykadan olinadi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] equipment cells link failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── «Mas'ul shaxs» from mr_karimoff's sheet (docs/equipment.md, 2026-12-19) ──
# Abbos, 2026-12-19: «Mas'ul shaxs degan columndagi odamlarni qo'yib bering
# uskunalarga — deadline bugun», with «Uskunalar_royxati_Safia_-_yangi_». Each
# line: register id · shift · Verifix id, then the sheet's text → the
# directory's name. Only the pairs a session matched with certainty; the sheet
# wins over a person already there (the operator). A further pass (Abbos's
# answers on the cells naming several people) is a NEW flag in this dict.
EQUIPMENT_PEOPLE_BLOCKS = {
    "equipment_people_2026_12_19": """
# equipment id · shift · Verifix id   sheet text → directory name [code] · machine (cell)
1 1 2901  Жаннаев А → JONNAYEV ASLIDDIN AKROMOVICH [7314] · Food Mixer HX B=30-S Hitoy 20246 (7314) REPLACES MUSTAFAQULOV ABBOS VALIJONOVICH
2 1 2901  Жаннаев А → JONNAYEV ASLIDDIN AKROMOVICH [7314] · Food Mixer B10-C  (7314)
3 1 27349  Sanginov .S → SANGINOV SOHIBXO'JA BAXODIROVICH [7611] · Bongard rastoyka AF3W001572 (7611)
3 2 25718  Yomg'irov Farxod → YOMG'IROV FARHOD IBROGIM O'G'LI [7321] · Bongard rastoyka AF3W001572 (7611)
4 1 27349  Sanginov .S → SANGINOV SOHIBXO'JA BAXODIROVICH [7611] · Bongard pech 16122020 (7611)
4 2 25718  Yomg'irov Farxod → YOMG'IROV FARHOD IBROGIM O'G'LI [7321] · Bongard pech 16122020 (7611)
5 1 27349  Sanginov .S → SANGINOV SOHIBXO'JA BAXODIROVICH [7611] · Xleborezka PD-27 O1 (7611)
5 2 25718  Yomg'irov Farxod → YOMG'IROV FARHOD IBROGIM O'G'LI [7321] · Xleborezka PD-27 O1 (7611)
6 1 27349  Sanginov .S → SANGINOV SOHIBXO'JA BAXODIROVICH [7611] · Bongard Spiral Evo 110E N:9300000000125670 (7611)
6 2 25718  Yomg'irov Farxod → YOMG'IROV FARHOD IBROGIM O'G'LI [7321] · Bongard Spiral Evo 110E N:9300000000125670 (7611)
7 1 27349  Sanginov .S → SANGINOV SOHIBXO'JA BAXODIROVICH [7611] · Panemor testodelitel YD.24.061.02 (7611)
7 2 25718  Yomg'irov Farxod → YOMG'IROV FARHOD IBROGIM O'G'LI [7321] · Panemor testodelitel YD.24.061.02 (7611)
8 1 27349  Sanginov .S → SANGINOV SOHIBXO'JA BAXODIROVICH [7611] · Pilisos Karcher 14091 ()
8 2 25718  Yomg'irov Farxod → YOMG'IROV FARHOD IBROGIM O'G'LI [7321] · Pilisos Karcher 14091 ()
9 1 27349  Sanginov .S → SANGINOV SOHIBXO'JA BAXODIROVICH [7611] · Food Mixer B30-C 20235248 (7611)
9 2 21600  Xolmirzayev Bunyod → XOLMIRZAYEV BUNYOD BAHODIR O'G'LI [7321] · Food Mixer B30-C 20235248 (7611)
10 1 27349  Sanginov .S → SANGINOV SOHIBXO'JA BAXODIROVICH [7611] · Matas SM-100 meshalka 233199 (7611)
10 2 21600  Xolmirzayev Bunyod → XOLMIRZAYEV BUNYOD BAHODIR O'G'LI [7321] · Matas SM-100 meshalka 233199 (7611)
11 1 2624  Nabixonov Amirxon → NABIXONOV AMIRXON MA'RUPXON O'G'LI [7511] · Felino PM 40 mixer № 10123 (7511)
12 1 2624  Nabixonov Amirxon → NABIXONOV AMIRXON MA'RUPXON O'G'LI [7511] · Food Mixer B 30 - C 20235240 (7511)
13 1 2624  Nabixonov Amirxon → NABIXONOV AMIRXON MA'RUPXON O'G'LI [7511] · Matas PM 30 mixer 222018 (7511)
14 1 30890  Qoshboqov Og'abek → XO'SHBOQOV OG'ABEK NURMAMATOVICH [7511] · Mikser Matas PM 30 222019 (7511)
15 1 30890  Qoshboqov Og'abek → XO'SHBOQOV OG'ABEK NURMAMATOVICH [7511] · Planetary Mikser Xitoy 10 L 7511 (7511)
16 1 30890  Qoshboqov Og'abek → XO'SHBOQOV OG'ABEK NURMAMATOVICH [7511] · Pech Abat OO110 (7511)
17 2 34140  Turaqulov Zuhriddin → TO'RAQULOV ZUHRIDDIN HUSNIDDIN O'G'LI [7323] · Matas PM 30 mixer 222016 (7311)
18 2 34140  Turaqulov Zuhriddin → TO'RAQULOV ZUHRIDDIN HUSNIDDIN O'G'LI [7323] · Matas PM 30 mixer 222008 (7311)
22 1 5376  Имомов Аброр → IMOMOV ABROR RAXIMJON O'G'LI [7313] · Felino PM 60 mixer 60123 (7311)
23 1 5376  Имомов Аброр → IMOMOV ABROR RAXIMJON O'G'LI [7313] · Felino PM 60 100124 (7311)
23 2 21016  Xoliyorov Oybek → XOLIYOROV OYBEK RAVSHAN O'G'LI [7323] · Felino PM 60 100124 (7311)
24 1 2901  Жаннаев Аслиддин → JONNAYEV ASLIDDIN AKROMOVICH [7314] · Sigma mikser IGM 2109742 (7311)
25 1 33760  Максудов Камрон → MAQSUDOV KAMRON MIRAZIZ O'G'LI [7311] · StanGrad oreshka  (7311)
26 1 47839  Хакимов Озод → XAKIMOV OZODBEK KAMOL O'G'LI [7312] · Dozator BSW GCG-3ACF150 (7312)
28 1 2866  Ахмедова Камола → AXMEDOVA KAMOLA XABIBULLA QIZI [7311] · Tart apparat M0220905001 (7312)
29 1 2866  Ахмедова Камола → AXMEDOVA KAMOLA XABIBULLA QIZI [7311] · Pech Unox 2022K0130569 (7311)
32 2 34140  Turaqulov Zuhriddin → TO'RAQULOV ZUHRIDDIN HUSNIDDIN O'G'LI [7323] · Avamo bushe apparat 420211 (7311)
36 1 27279  Inoqov Asad → INOQOV ASADBEK ASQAR O'G'LI [7415] · Matas PM 30 222013 (7411)
37 1 5474  Pardayev Johongir → PARDAYEV JAHONGIR O'KTAMQUL O'G'LI [7212] · Matas PM 30 222026 (7411)
38 1 31340  Nurimov Gulom → NURIMOV GULOM ESHNIYAZOVICH [7415] · PWG tvor. meshalka PWG7415 (7411)
39 1 3089  Usmonova Gulandon → USMONOVA GULANDOM G'AYRATOVNA [7414] · Mikser B7 LE  (7411)
40 1 3089  Usmonova Gulandon → USMONOVA GULANDOM G'AYRATOVNA [7414] · Pech Unox 2022A0003806 (7411)
41 1 3059  Xusainova Muqaddam → XUSAYINOVA MUQADDAM ABDULLAYEVNA [7415] · Raskatka Fritsch SNR SNR0014230 (7411)
42 1 3078  Kabilxodjayeva Muyassar → KABILXODJAYEVA MUYASSAR USMANDJANOVNA [7415] · Shenchen pechene WQP640 (7411)
64 1 2820  Dosmuxamedova Feruza → DUSMUXAMEDOVA FERUZA ABDUSAITOVNA [7211] · Raskatka Fritsch SNR0021420 (7212)
65 1 5474  Pardayev Johongir → PARDAYEV JAHONGIR O'KTAMQUL O'G'LI [7212] · Matas PM60 222041 (7212)
66 1 27375  Malikov Xasan → MALIKOV HASAN AVAZ O'G'LI [8911] · Matas PM60 242180 (7212)
80 1 3227  Toychiyev.S → TO'YCHIYEV SARVAR XABIBULLAYEVICH [7711] · Daribo ovoshorezka DRB-312 L. (7711)
80 2 40264  Baydavov.B → BAYDAVOV BAXRIDDIN SHERMANOVICH [7721] · Daribo ovoshorezka DRB-312 L. (7711)
81 1 3227  Toychiyev.S → TO'YCHIYEV SARVAR XABIBULLAYEVICH [7711] · Xleborezka Mildrich A0021 (7711)
81 2 40264  Baydavov.B → BAYDAVOV BAXRIDDIN SHERMANOVICH [7721] · Xleborezka Mildrich A0021 (7711)
82 1 3227  Toychiyev.S → TO'YCHIYEV SARVAR XABIBULLAYEVICH [7711] · Myasorubka BOGAZICI VKM32.02/1000000052 (7711)
82 2 40264  Baydavov.B → BAYDAVOV BAXRIDDIN SHERMANOVICH [7721] · Myasorubka BOGAZICI VKM32.02/1000000052 (7711)
83 1 3227  Toychiyev.S → TO'YCHIYEV SARVAR XABIBULLAYEVICH [7711] · Moyka Hobart ecomax 867434766 (7711)
83 2 40264  Baydavov.B → BAYDAVOV BAXRIDDIN SHERMANOVICH [7721] · Moyka Hobart ecomax 867434766 (7711)
91 1 3010  Dosmuxamedov Abdumalik → DUSMUXAMEDOV ABDUMALIK ABDUMANNOPOVICH [8811] · Mikser PROMIX O105083 (8811)
94 1 3012  Mavlonov Bekmurod → MAVLONOV BEKMUROD MUXIDDIN O'G'LI [8811] · Matas SM 130 meshalka 243157 (8811)
95 1 3004  Ergashev Sobir → ERGASHEV SOBIR G'OFURJONOVICH [8811] · Meshalka TITAN 80 L 17005 (8811)
97 1 3004  Ergashev Sobir → ERGASHEV SOBIR G'OFURJONOVICH [8811] · Matas PM30 mixer 222010 (8811)
98 1 47055  Saidxonov Jaloliddin → SAIDXONOV JALOLIDDIN JABBOR O'G'LI [8811] · Matas PM30 mixer 222024 (8811)
99 1 2842  Maksudov Jovoxir → MAXSUDOV JAVOHIR MAXSUD O'G'LI [7213] · Matas PM30 mixer 222011 (8811)
101 1 2982  Sapraov Norboy → SAPAROV NORBOY NE'MAT O'G'LI [7213] · Matas PM30 mixer 222007 (8811)
102 1 3004  Ergashev Sobir → ERGASHEV SOBIR G'OFURJONOVICH [8811] · Food Mixer B-30-C 20235239 (8811)
103 1 3033  Bekbolsinov Elbek → BEKBO'LSINOV ELBEK ELYOR O'GLI [8821] · Bogazigi myasorobka B881-2 (8811)
124 1 17644  Yomgirova Vazira → YOMG'IROVA VAZIRA SADULLAYEVNA [7424] · Sushka apparat 00784-25 (8911)
125 1 17479  Rajabov Jalil → RAJAPOV JALIL YASHNAR O'G'LI [8911] · Mildrich xleborezka  (8911)
127 1 31298  Polatov Mirjalol → PULATOV MIRJALOL SA'DULLA O'G'LI [7422] · Konomac trubochka 240926 (8911)
128 1 28546  Sharipova Muxayo → SHARIPOVA MUXAYYO ROVSHAN QIZI [7422] · Rakatka Fritsch SNR0021198 (8911)
131 1 2543  SHoxbozxonov A → SHOHBOZXONOV A'ZAMXON SAIDXON O'G'LI [4413] · Spiral Mikser Kitay HS 20  (4421)
132 1 2543  SHoxbozxonov A → SHOHBOZXONOV A'ZAMXON SAIDXON O'G'LI [4413] · Mikser B7 LE  (4421)
133 1 2543  SHoxbozxonov A → SHOHBOZXONOV A'ZAMXON SAIDXON O'G'LI [4413] · KoMo Mio blender  (4421)
134 1 2543  SHoxbozxonov A → SHOHBOZXONOV A'ZAMXON SAIDXON O'G'LI [4413] · Planetary mikser  (4421)
135 1 2543  SHoxbozxonov A → SHOHBOZXONOV A'ZAMXON SAIDXON O'G'LI [4413] · Strech apparat BX-550 202403010 (4421)
136 1 2543  SHoxbozxonov A → SHOHBOZXONOV A'ZAMXON SAIDXON O'G'LI [4413] · Mikser B7 LE  (4421)
137 1 2247  Sayfiyev A → SAYFIYEV ABDUVALI SAYDULLAYEVICH [2511] · Robot coupe CMP 350  (2521)
138 1 2247  Sayfiyev A → SAYFIYEV ABDUVALI SAYDULLAYEVICH [2511] · Robot coupe MP 550ultra  (2521)
139 1 2247  Sayfiyev A → SAYFIYEV ABDUVALI SAYDULLAYEVICH [2511] · Eron qozoni  (2521)
140 1 2247  Sayfiyev A → SAYFIYEV ABDUVALI SAYDULLAYEVICH [2511] · Eron qozoni  (2521)
141 1 2584  Mamajonov Sardor → MAMAJONOV SARDORBEK MURODJON O'G'LI [4521] · Robot coupe MP 350 ultra  (4521)
142 1 21239  Ashurov Shahzod → ASHUROV SHOHZOD ABDIQAHHOR OG'LI [4614] · NHA Ultrazvukovoy narezka 23082672 (4614)
143 1 21239  Ashurov Shahzod → ASHUROV SHOHZOD ABDIQAHHOR OG'LI [4614] · NHA Ultrazvukovoy narezka  (4614)
144 1 2609  Samikov Iskandar → SAMIKOV ISKANDAR SUNNATOVICH [4614] · Mikser B7 LE  (4614)
146 1 24935  Soipov.D → SOIPOV DILMUROD TEMIROVICH [0029] · Jeros 8150 moyka 161255 ()
146 2 3636  Xudoynazarov → XUDOYNOZAROV ABDUROXMON ALLAYAROVICH [0030] · Jeros 8150 moyka 161255 ()
147 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Matas PM 60 mixer 222050 (4221)
148 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Matas PM 30 mixer 222014 (4221)
149 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Matas PM 30 mixer 222027 (4221)
150 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Matas PM 30 mixer  (4221)
151 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser Promix 35  (4221)
152 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser Promix 35 105780 (4221)
153 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser Promix 30 40208116 (4221)
154 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser Promix 30 40208114 (4221)
155 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser Promix 30 40208113 (4221)
156 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser Promix 30 105083 (4221)
157 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Food Mixer B30-C 20235230 (4221)
158 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser HX B20-S 20234 (4221)
159 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser HX B10-S 2025/05 (4221)
160 1 2379  Xoltursunov Umidjon → XOLTURSUNOV UMIDJON O'KTAMBAY O'G'LI [4211] · Mikser Promix 70 40404074 (4221)
161 1 35380  Аноркулов Халил → ANORQULOV XALIL XOLBOY O'G'LI [4111] · Robot coupe CL 50 Ultra S4522446201 (4113)
162 1 35380  Аноркулов Халил → ANORQULOV XALIL XOLBOY O'G'LI [4111] · Bakon sufle dozator 4-70-10-20-029 (4113)
163 1 2306  To'laganov Obid → TOLAGANOV OBID BAHROM O'G'LI [3911] · PWG mikser qozon 1t 1025.4202 (3911)
164 1 2306  To'laganov Obid → TOLAGANOV OBID BAHROM O'G'LI [3911] · Promix 20L mikser 9912171 (3911)
165 1 2306  To'laganov Obid → TOLAGANOV OBID BAHROM O'G'LI [3911] · Eron qozoni  (3911)
166 1 2592  jozilov diyor → JOZILOV DIYOR YUSUPOVICH [7011] · 3D printer i7  (6911)
167 1 40357  bobomurodova sitora → BOBOMURODOVA SETORA BAXRIDDINOVNA [6911] · 3D printer Imago Vulpes pro V.14.02/25.V2.Pro (6911)
168 1 2592  jozilov diyor → JOZILOV DIYOR YUSUPOVICH [7011] · 3D printer Qidi 6911 (6911)
169 1 2592  jozilov diyor → JOZILOV DIYOR YUSUPOVICH [7011] · 3D printer Q.T. 6911 (6911)
170 1 2754  xasanova zuxra → XASANOVA ZUXRA TURG'UN QIZI [6911] · Canon printer Unic 5  (6911)
171 1 2754  xasanova zuxra → XASANOVA ZUXRA TURG'UN QIZI [6911] · Canon printer Unic 5  (6911)
172 1 40357  bobomurodova sitora → BOBOMURODOVA SETORA BAXRIDDINOVNA [6911] · Printer L1800  (6911)
173 1 2754  xasanova zuxra → XASANOVA ZUXRA TURG'UN QIZI [6911] · Printer Xitoy UV6090  (6911)
174 1 2269  xayrullayeva maxbuba → XAYRULLAYEVA MAXBUBA QOBULBOY QIZI [6911] · Mikser HX B10-S 202406 (6911)
175 1 22898  salimova gulsanam → SALIMOVA GULSANAM FURQAT QIZI [7013] · Ultra - layt UF 65545 (7013)
176 1 16677  zokirova dilrabo → ZOKIROVA DILRABO ALISHEROVNA [7013] · Mikser B7-LE A7013 (7013)
177 1 22898  salimova gulsanam → SALIMOVA GULSANAM FURQAT QIZI [7013] · Food dehydrator SS-80H (Сушилная шкаф) DL 20250426 (7013)
178 1 3074  ТУРГУНБОЕВА МУЙЯССАРХОН УЛУГБЕК КИЗИ → TURG'UNBOYEVA MUYASSARXON ULUG'BEK QIZI [7014] · Mikser Model B7-B  (7014)
179 1 3074  ТУРГУНБОЕВА МУЙЯССАРХОН УЛУГБЕК КИЗИ → TURG'UNBOYEVA MUYASSARXON ULUG'BEK QIZI [7014] · Mikser Model B7-B  (7014)
180 1 3074  ТУРГУНБОЕВА МУЙЯССАРХОН УЛУГБЕК КИЗИ → TURG'UNBOYEVA MUYASSARXON ULUG'BEK QIZI [7014] · Mikser Model B7-B  (7014)
181 1 28005  Umarjonova Barno → UMARJONOVA BARNO KOMILJON QIZI [6912] · Raskatka Bogazigi 12909 (6912)
182 1 2280  muhamedova nasiba → MUXAMEDOVA NASIBA NISHANOVNA [2612] · Polair shoker A 2611 (6913)
184 1 3756  Norqulov Abror → NORQULOV ABROR AVAZ O'G'LI [7011] · Robot coupe Mini MP 160  (7011)
185 1 3756  Norqulov Abror → NORQULOV ABROR AVAZ O'G'LI [7011] · Robot coupe MP Mini 190  (7011)
186 1 3756  Norqulov Abror → NORQULOV ABROR AVAZ O'G'LI [7011] · Chokotemper ICB T12154 (7011)
187 1 4575  elmurodov sarvar → ELMURODOV SARVAR SODIQ O'G'LI [7012] · CHocolote mashine YT-SG152 A7012-1 (7011)
188 1 4575  elmurodov sarvar → ELMURODOV SARVAR SODIQ O'G'LI [7012] · CHocolote machine YT-SG152 A7012-2 (7011)
190 2 3737  Alimqulov Asilbek → ALIMQULOV ASILBEK ABDUVAXOB O'G'LI [2323] · Matas PM 30 mixer 222022 (2312)
191 2 3737  Alimqulov Asilbek → ALIMQULOV ASILBEK ABDUVAXOB O'G'LI [2323] · Matas PM 30 mixer 222009 (2312)
192 2 39182  Bozorov Shohijohon → BOZOROV SHOXJAHON JAMSHID O'G'LI [2321] · Selmi Oborudovaniya Shok.Cher. 862 (2312)
193 2 39182  Bozorov Shohijohon → BOZOROV SHOXJAHON JAMSHID O'G'LI [2321] · Selmi Oborudovaniya Shok.Bel. FTX00001107 (2312)
194 2 39182  Bozorov Shohijohon → BOZOROV SHOXJAHON JAMSHID O'G'LI [2321] · Selmi cooling tunnel 754 (2312)
198 1 36616  Илесова Ш → ILYASOVA SHOIRAXON MIRAKMALOVNA [7311] · Vafelnitsa Hurakan GES4M230329046 (2312)
199 1 36616  Илесова Ш → ILYASOVA SHOIRAXON MIRAKMALOVNA [7311] · Vafelnitsa Hurakan GES4M230329013 (2312)
200 1 36616  Илесова Ш → ILYASOVA SHOIRAXON MIRAKMALOVNA [7311] · Vafelnitsa HCB -2 20230920005 (2312)
201 1 36616  Илесова Ш → ILYASOVA SHOIRAXON MIRAKMALOVNA [7311] · Vafelnitsa Pimak 20240413004-14 (2312)
202 1 2289  Жураева Х → JURAYEVA XULKAROY NOZIMJONOVNA [2811] · Brend apparat birka ZJTB-01 (2811)
202 2 39182  Bozorov Shohijohon → BOZOROV SHOXJAHON JAMSHID O'G'LI [2321] · Brend apparat birka ZJTB-01 (2811)
203 1 2289  Жураева Х → JURAYEVA XULKAROY NOZIMJONOVNA [2811] · IBM-250X flow pack (Makarons upakovka) DS-1188 (2811)
203 2 39182  Bozorov Shohijohon → BOZOROV SHOXJAHON JAMSHID O'G'LI [2321] · IBM-250X flow pack (Makarons upakovka) DS-1188 (2811)
204 2 3783  Soipov.N → SOIPOV NORBERDI TEMUROVICH [0021] · Feletti mashina moechnaya 828101 ()
206 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Robot coupe Mini MP 160  (0811)
207 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Robot coupe MP 240  (0811)
208 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Robot coupe MP 350 ultra  (0811)
209 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Blender LS-888 (0811)
210 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Shoker Polair 3798040122-0811 (0811)
211 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Shoker Abat A0811 (0811)
212 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Dazmol upakovka  (0811)
213 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Dazmol upakovka  (0811)
214 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Jemovarka A0811 (0811)
215 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Elektr plita A003 (0811)
216 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Mikser HX B10-S 2025/04 (0811)
217 1 2147  Qanoatov Davron → QANOATOV DAVRONBEK SHERMAMAT O'G'LI [0822] · Ultrafiolet steril FH20250110AX (0811)
218 1 2147  Qanoatov Davron → QANOATOV DAVRONBEK SHERMAMAT O'G'LI [0822] · Kofe mashina SYNCHRO A0812 (0811)
219 1 2147  Qanoatov Davron → QANOATOV DAVRONBEK SHERMAMAT O'G'LI [0822] · Zapayshik chashek ko'k JQ-303 (0811)
220 1 2147  Qanoatov Davron → QANOATOV DAVRONBEK SHERMAMAT O'G'LI [0822] · Zapayshik chashek ko'k JQ-303 (0811)
221 1 2147  Qanoatov Davron → QANOATOV DAVRONBEK SHERMAMAT O'G'LI [0822] · Zapayshik chashek Qizil JQ-303 (0811)
222 1 2143  Avazov Pavshan → AVAZOV RAVSHANBEK MUSADDIN O'G'LI [0811] · Matas PM 30 222025 (0811)
223 1 2147  Qanoatov Davron → QANOATOV DAVRONBEK SHERMAMAT O'G'LI [0822] · Kofe blender F64 Evo  (0811)
224 1 2147  Qanoatov Davron → QANOATOV DAVRONBEK SHERMAMAT O'G'LI [0822] · Universal Fritter blender oq  (0811)
231 1 22266  M.ESHQUVVATOVA → ESHQUVATOVA MARJONA ZOKIR QIZI [8613] · Foood mixer B 30-C 20235247 ()
236 1 3304  M.MIRTOJIYEVA → MIRTADJIYEVA MUNIRA TADJIBAYEVNA [8222] · Mealbox upakovka  ()
237 1 3304  M.MIRTOJIYEVA → MIRTADJIYEVA MUNIRA TADJIBAYEVNA [8222] · Dazmol upakovka . ()
238 1 34156  N.ESHPO`LATOV → ESHPO'LATOV NODIRJON XALIMOVICH [8218] · Robot coupe CL 52 E P45301685501 ()
239 1 22266  M.ESHQUVVATOVA → ESHQUVATOVA MARJONA ZOKIR QIZI [8613] · Tyorka Robot coupe CL60 E R8402129211 ()
240 1 22266  M.ESHQUVVATOVA → ESHQUVATOVA MARJONA ZOKIR QIZI [8613] · Robot coupe CL50 E ultra M4520219101 ()
241 1 22266  M.ESHQUVVATOVA → ESHQUVATOVA MARJONA ZOKIR QIZI [8613] · Myasorez Daribo 021-33311110 ()
242 1 22266  M.ESHQUVVATOVA → ESHQUVATOVA MARJONA ZOKIR QIZI [8613] · Pomidor apparat Daribo 2024.01 ()
243 1 22266  M.ESHQUVVATOVA → ESHQUVATOVA MARJONA ZOKIR QIZI [8613] · Robot coupe MP 350 Ultra  ()
247 1 22266  M.ESHQUVVATOVA → ESHQUVATOVA MARJONA ZOKIR QIZI [8613] · Zelenomoyka Kitay(Зеленомойка)  ()
251 1 26520  IZZAT → SHUXRATXO'JAYEV IZZAT QUDRAT O'G'LI [8311] · Meshalka Xitoy B8225 (8311)
253 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Rastoyka Polair 4275760825 ()
254 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Rastoyka Polair 1603740924 ()
255 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Mikser B10 Xitoy B 8222 ()
256 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Robot coupe R4;1500 P8010133101 ()
257 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Raskatka Promach 1071 ()
258 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Raskatka Promach BM-002 ()
259 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Juicer sokovijemalka 2406.13 ()
260 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Dazmol upakovka BPF-8222 ()
261 1 22830  D.KENJAYEVA → KENJAYEVA DINORA SOBIR QIZI [8222] · Slayser Fimar 181201853 ()
283 1 3419  Bobokulova Zohira → BOBOKULOVA ZOHIRA NORYIGIT QIZI [9413] · Testoraskatka Xitoy TY-435 (9412, 9423)
284 1 3419  Bobokulova Zohira → BOBOKULOVA ZOHIRA NORYIGIT QIZI [9413] · Testoraskatka Xitoy QM-20250829 (9412, 9423)
286 1 3419  Bobokulova Zohira → BOBOKULOVA ZOHIRA NORYIGIT QIZI [9413] · Konveer lenta 1 10m Doniyor aka Sayfulla aka (9412, 9423)
287 1 3419  Bobokulova Zohira → BOBOKULOVA ZOHIRA NORYIGIT QIZI [9413] · Konveer lenta 2 10m Doniyor aka Sayfulla aka (9412, 9423)
288 1 3419  Bobokulova Zohira → BOBOKULOVA ZOHIRA NORYIGIT QIZI [9413] · Konveer lenta 4m Doniyor aka Sayfulla aka (9412, 9423)
289 1 27696  Urinov Mirshod → URINOV MIRSHOD TOSHMAXMADOVICH [9411] · Testomeshalka Panemor YD.24.049-01 (9412, 9423)
290 1 27696  Urinov Mirshod → URINOV MIRSHOD TOSHMAXMADOVICH [9411] · Testomeshalka Panemor YD.24.049-02 (9412, 9423)
291 1 27696  Urinov Mirshod → URINOV MIRSHOD TOSHMAXMADOVICH [9411] · Testomeshalka Panemor YD.24.049-03 (9412, 9423)
292 1 27696  Urinov Mirshod → URINOV MIRSHOD TOSHMAXMADOVICH [9411] · Testomeshalka Panemor YD.24.049-04 (9412, 9423)
293 1 3181  Xamroyeva Bekajon → XAMRAYEVA BEKAJON UROZOVNA [9411] · Panemor testodelitel 9423 (9412, 9423)
294 1 35586  Ablayeva Nargiza → ABLAYEVA NARGIZA ABDUMUTALOVNA [9413] · Planetar Mixer B-30C 20235230 (9412, 9423)
296 1 35586  Ablayeva Nargiza → ABLAYEVA NARGIZA ABDUMUTALOVNA [9413] · Lian Pin xolodilnik 1 ta (9412, 9423)
312 1 2857  Sattorv.Bobur → SATTOROV BOBURBEK UROL O'G'LI [8821] · Raskatka Fristch SNR0016463 ()
313 1 16457  Baxodirov.Zafar → BAXODIROV ZAFAR ABDURAXMON O'G'LI [8821] · Raskatka Fristch SNR0015578 ()
315 1 41424  Sagdiyev.Ziyovuddin → SAGDIYEV ZIYOVUDDIN ANVAR O'G'LI [9122] · Shprits Dazator Danler NHA-20 O26921021047 ()
316 1 54235  Nasriddinov.Jamoliddin → NASREDDINOV JAMOLIDDIN FAXRIDDINOVICH [9122] · Sinmag HS-3S sliser 2405008 ()
317 1 5479  Bekmuhammedov.Kamol → BEKMUXAMEDOV KAMOL BOXODIROVICH [9123] · Shoker Coldline  ()
319 1 54543  Sadullayev.Shodibek → SADULLAYEV SHODIBEK JASURBEK O‘G‘LI [9122] · Vakuum upakovka ABC251224 ()
""",
}


def fill_equipment_people() -> None:
    for flag, block in EQUIPMENT_PEOPLE_BLOCKS.items():
        _fill_equipment_people(flag, block)


def _fill_equipment_people(flag: str, block: str) -> None:
    from app.services import equipment_people_fill as fill

    title = "Uskunalar · «Mas'ul shaxs» jadvaldan qo'yildi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        rep = fill.apply(db, fill.parse(block),
                         reason="mr_karimoff jadvali «Uskunalar_royxati_Safia_-_yangi_» (2026-12-19)")
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] equipment people ({flag}): set {rep['set']}, same {rep['same']}, "
              f"replaced {len(rep['replaced'])}, missing {len(rep['missing'])}, "
              f"gone {len(rep['gone_people'])}")
        bad = rep["missing"] or rep["gone_people"]
        _dm_report("warn" if bad else "ok", title,
                   status=f"{rep['set']} ta smena-joyga mas'ul qo'yildi",
                   rows=[("👤", "Qo'yildi", str(rep["set"])),
                         ("✔️", "Avvaldan shu odam", str(rep["same"])),
                         ("🔁", "Boshqa odam o'rniga (jadval ustun)", rep["replaced"]),
                         ("❓", "Uskuna ro'yxatda yo'q (o'chirilgan)", rep["missing"]),
                         ("⚠️", "Xodim Verifixda hozir ishlamaydi — qo'yilmadi", rep["gone_people"])],
                   notes=[("ℹ️", "Har o'zgarish Jurnalda «equipment.updated» — u yerdan qaytarsa bo'ladi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] equipment people ({flag}) failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# The sheet's machines the register lacked (2026-12-19, the operator: «Add the
# 11 machines»). Checked against production's register first: of the eleven,
# EIGHT are new — added here with the sheet's name, serial and «Hozirgi holati»
# and the room's department, cell, brigadir and leader copied from the room's
# other rows; Rheon IS #311 (no room filled in — completed from the sheet) and
# Speszazmastika's «Mikser HX B10-S» IS #183 «Mikser southdor» (the old
# workbook listed that room's same three machines); «Mikser Model - B7 LE beliy
# 4614» is NOT added — its 1-smena line reads «аппарат номаьлум» and «4614» is
# a cell code, so it is likely #145, the second B7 LE of cell 4614 the sheet
# leaves without a person: asked of Abbos. docs/equipment.md.
_SDOBA_B3 = dict(department="Sdoba B 3", cell_code="9412, 9423",
                 brigadir="Raximova Kamola, Olishev Islom",
                 leader="Niyozov Izzatilla Xikmatulla O'g'li, Abdirafikov Adxamjon Abdumalik Ogli")
_MAKARONS = dict(department="Makarons A 2", cell_code="7314", brigadir="Artikova Masuda",
                 leader="Jonnayev Asliddin Akromovich")
_KREM = dict(department="Krem zogatovka A 1", cell_code="4221", brigadir="O'razov Asqar",
             leader="Yaxshilikov Diyorbek Asomiddin O'g'li")
EQUIPMENT_ADD_2026_12_19 = [
    # key, the sheet's name and serial, its «Hozirgi holati», the room, people {shift: Verifix id}
    dict(key="formex", name_doc="FORMEX", serial="", status="", **_MAKARONS, people={1: "2901"}),
    dict(key="vmi", name_doc="VMI", serial="", status="", **_MAKARONS, people={1: "2901"}),
    dict(key="avamo", name_doc="AVAMO", serial="", status="", **_MAKARONS, people={1: "2901"}),
    dict(key="mp350", name_doc="Robot coupe MP 350 ultra", serial="", status="c",
         department="Goryachiy A 1", cell_code="2521", brigadir="Akbarov Tursunali",
         leader="Radjapov Shuxrat Raxim O'g'li", people={1: "2247"}),          # «1-Sayfiyev A»
    dict(key="b30c", name_doc="Food Mixer B30-C", serial="202355229", status="c", **_KREM,
         people={1: "2379"}),                                                # Xoltursunov Umidjon
    dict(key="b10s", name_doc="Mikser HX B10-S", serial="A4211", status="c", **_KREM,
         people={1: "2379"}),
    dict(key="telme", name_doc="TELME Termocrema", serial="T 150", status="a",
         department="Ekler A 2,25", cell_code="7311", brigadir="Artikova Masuda",
         leader="Ruziyeva Iqbol Jurayevna", people={2: "21016"}),           # «2 smena Xoliyorov Oybek»
    dict(key="nha", name_doc="N.H.A testodelitel", serial="NH-604-2P", status="c", **_SDOBA_B3,
         people={1: "3181"}),                                                # Xamroyeva Bekajon
]
EQUIPMENT_COMPLETE_2026_12_19 = [
    # an existing row: its id, the Doc name it must still carry, fields written where blank, people
    dict(id=311, expect="Rheon", fill=dict(status="b", **_SDOBA_B3), people={1: "3181"}),
    dict(id=183, expect="Mikser southdor", fill={}, people={1: "22837"}),     # «Turopova Gulfira»
]


def add_equipment_from_sheet() -> None:
    """The machines above added, two rows completed, and the sheet's people
    put on all of them — flag `equipment_added_2026_12_19`. All in one commit
    (`fill.apply` makes it); an empty Verifix directory writes nothing and
    leaves the flag unset."""
    from app.services import equipment_people_fill as fill

    flag = "equipment_added_2026_12_19"
    title = "Uskunalar · jadvaldagi yetishmagan uskunalar qo'shildi"
    reason = "mr_karimoff jadvali «Uskunalar_royxati_Safia_-_yangi_» (2026-12-19)"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        made = fill.add(db, [{k: v for k, v in m.items() if k != "people"} for m in EQUIPMENT_ADD_2026_12_19],
                        reason=reason)
        log = list(made["log"])
        want = [(made["ids"][m["key"]], s, v) for m in EQUIPMENT_ADD_2026_12_19 for s, v in m["people"].items()]
        skipped = []
        for x in EQUIPMENT_COMPLETE_2026_12_19:
            got = fill.fill_blank(db, x["id"], x["expect"], x["fill"], reason=reason)
            if got is None:
                skipped.append(f"#{x['id']} {x['expect']}")
                continue
            log += got
            want += [(x["id"], s, v) for s, v in x["people"].items()]
        rep = fill.apply(db, want, reason=reason)   # commits the rows and the people
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        fill.record(db, log)
        print(f"[startup] equipment added: {len(made['created'])} new, {len(made['found'])} found, "
              f"people set {rep['set']}, skipped {len(skipped)}")
        bad = skipped or rep["missing"] or rep["gone_people"]
        _dm_report("warn" if bad else "ok", title,
                   status=f"{len(made['created'])} ta uskuna qo'shildi, {rep['set']} ta smena-joyga mas'ul qo'yildi",
                   rows=[("➕", "Qo'shildi", made["created"]),
                         ("✔️", "Avvaldan bor edi", made["found"]),
                         ("👤", "Mas'ul qo'yildi", str(rep["set"])),
                         ("🔁", "Boshqa odam o'rniga", rep["replaced"]),
                         ("❓", "Uskuna o'zgargan — tegilmadi", skipped),
                         ("⚠️", "Xodim Verifixda hozir ishlamaydi — qo'yilmadi", rep["gone_people"])],
                   notes=[("ℹ️", "Jurnalda «equipment.created» / «equipment.updated» — u yerdan qaytarsa bo'ladi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] equipment added failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── profile identity ──────────────────────────────────────────────────────────
# A PROFILE is a person; a telegram_user_roles row is only a login that may act
# as that person. Anything keyed to a registration splits one person into as
# many people as they have accounts, and orphans on unassign→re-claim. These
# migrations move the remaining ownership keys onto profiles. See app/identity.py.

def add_profile_identity_columns() -> None:
    """Add the profile keys (idempotent).

    ``telegram_user_roles.profile_key`` is the keystone: it records WHICH
    profile a registration claimed. Without it, leader identity had to be
    re-derived by matching a name string on every read, so a renamed leader
    silently lost their holders and their work.
    """
    db = SessionLocal()
    stmts = [
        "ALTER TABLE telegram_user_roles ADD COLUMN IF NOT EXISTS profile_key VARCHAR",
        "CREATE INDEX IF NOT EXISTS ix_telegram_user_roles_profile_key "
        "ON telegram_user_roles (profile_key)",
        "ALTER TABLE leader_tasks ADD COLUMN IF NOT EXISTS leader_profile_id INTEGER",
        "CREATE INDEX IF NOT EXISTS ix_leader_tasks_leader_profile_id "
        "ON leader_tasks (leader_profile_id)",
        # The registration key becomes optional: a task may be assigned to a
        # profile nobody has claimed yet.
        "ALTER TABLE leader_tasks ALTER COLUMN leader_role_ref DROP NOT NULL",
        "ALTER TABLE leader_tasks ADD COLUMN IF NOT EXISTS created_by_profile VARCHAR",
        "ALTER TABLE leader_task_comments ADD COLUMN IF NOT EXISTS author_profile VARCHAR",
        "ALTER TABLE comments ADD COLUMN IF NOT EXISTS author_profile VARCHAR",
    ]
    try:
        for s in stmts:
            db.execute(text(s))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] profile identity columns migration skipped: {exc}")
    finally:
        db.close()


def backfill_role_profile_keys() -> None:
    """Stamp every registration with the profile it claimed.

    Direct roles carry their profile in role_id already; leaders are matched by
    (unit, name) — the last time that fragile match is needed, since the stamped
    key survives later renames. Rows that resolve to nothing are left NULL and
    keep working through the legacy fallbacks."""
    db = SessionLocal()
    try:
        rows = db.query(TelegramUserRole).filter(
            TelegramUserRole.profile_key.is_(None)).all()
        if not rows:
            return
        leader_profiles = {
            (p.manager_id, p.name): p.id
            for p in db.query(RoleProfile).filter_by(role="leader").all()
        }
        admin_profiles = {
            a.telegram_id: a.profile_id
            for a in db.query(Admin).all() if a.profile_id
        }
        stamped = 0
        for r in rows:
            key = None
            if r.role in ("top-manager", "shift-manager", "guest", "supervisor",
                          "idle-owner") and r.role_id:
                key = f"{r.role}:{r.role_id}"
            elif r.role == "leader":
                pid = leader_profiles.get((r.role_id, r.full_name))
                key = f"leader:{pid}" if pid else None
            elif r.role == "admin":
                pid = admin_profiles.get(r.telegram_id)
                key = f"admin:{pid}" if pid else None
            if key:
                r.profile_key = key
                stamped += 1
        if stamped:
            db.commit()
            print(f"[startup] stamped {stamped} registration(s) with their profile")
        unresolved = sum(1 for r in rows if not r.profile_key)
        if unresolved:
            print(f"[startup] {unresolved} registration(s) matched no profile "
                  f"— they keep the legacy account fallback")
    except Exception as exc:
        db.rollback()
        print(f"[startup] role profile key backfill skipped: {exc}")
    finally:
        db.close()


def backfill_task_profiles() -> None:
    """Move leader tasks and comment authorship onto profiles.

    It used to also renumber each profile's active queue to a dense 1..N —
    merging the two independent queues a leader held by two accounts once had.
    That block is GONE with the queue itself (2026-09-08): ``priority`` is now
    the urgency flag (1 = the flame, NULL = ordinary, see
    ``services/task_board``), and this function runs on EVERY boot, so leaving
    it in would have re-flamed every active task on the platform at each
    restart — the renumber wrote a 1 into whichever task sorted first for every
    single assignee.
    """
    db = SessionLocal()
    try:
        role_rows = {t.id: t for t in db.query(TelegramUserRole).all()}
        leader_profiles = {
            (p.manager_id, p.name): p.id
            for p in db.query(RoleProfile).filter_by(role="leader").all()
        }

        def _leader_pid(t):
            """Profile of a task: via its registration, else via the snapshots
            the task itself carries (which survive the role row's deletion)."""
            r = role_rows.get(t.leader_role_ref)
            if r is not None:
                if r.profile_key and r.profile_key.startswith("leader:"):
                    return int(r.profile_key.split(":", 1)[1])
                pid = leader_profiles.get((r.role_id, r.full_name))
                if pid:
                    return pid
            return leader_profiles.get((t.supervisor_manager_id, t.leader_name))

        tasks = db.query(LeaderTask).filter(LeaderTask.leader_profile_id.is_(None)).all()
        moved = 0
        for t in tasks:
            pid = _leader_pid(t)
            if pid:
                t.leader_profile_id = pid
                moved += 1

        # Creator profile: supervisor-created tasks resolve from the unit
        # (managers.id IS the supervisor profile); others from the creator's
        # registration at the time.
        by_account: dict[int, list] = {}
        for r in role_rows.values():
            if r.telegram_id:
                by_account.setdefault(r.telegram_id, []).append(r)
        creators = 0
        for t in db.query(LeaderTask).filter(LeaderTask.created_by_profile.is_(None)):
            if not t.created_by:
                continue
            held = by_account.get(t.created_by, [])
            key = None
            if t.supervisor_manager_id and any(
                r.role == "supervisor" and r.role_id == t.supervisor_manager_id for r in held
            ):
                key = f"supervisor:{t.supervisor_manager_id}"
            else:
                approved = [r for r in held if r.status == "approved" and r.profile_key]
                if len(approved) == 1:
                    key = approved[0].profile_key
            if key:
                t.created_by_profile = key
                creators += 1

        # Comment authorship: author_role_ref → the profile that role row claimed.
        authors = 0
        for c in db.query(LeaderTaskComment).filter(LeaderTaskComment.author_profile.is_(None)):
            r = role_rows.get(c.author_role_ref) if c.author_role_ref else None
            if r is not None and r.profile_key:
                c.author_profile = r.profile_key
                authors += 1

        if moved or creators or authors:
            db.commit()
            print(f"[startup] tasks → profiles: {moved} assigned, {creators} creators, "
                  f"{authors} comment authors")
    except Exception as exc:
        db.rollback()
        print(f"[startup] task profile backfill skipped: {exc}")
    finally:
        db.close()


def backfill_comment_profiles() -> None:
    """Unit-dashboard comments: attribute each to the profile that wrote it, so
    a co-holder (or a successor after handover) can edit and delete it. Only
    unambiguous authors are resolved — an account that held several profiles at
    once is left NULL and keeps the account fallback."""
    db = SessionLocal()
    try:
        rows = db.query(Comment).filter(
            Comment.author_profile.is_(None),
            Comment.author_telegram_id.isnot(None),
        ).all()
        if not rows:
            return
        # A unit comment is written by that unit's supervisor profile whenever
        # the author actually held it; managers.id IS the supervisor profile.
        sup = {
            (r.telegram_id, r.role_id)
            for r in db.query(TelegramUserRole).filter(
                TelegramUserRole.role == "supervisor").all()
        }
        done = 0
        for c in rows:
            if (c.author_telegram_id, c.manager_id) in sup:
                c.author_profile = f"supervisor:{c.manager_id}"
                done += 1
        if done:
            db.commit()
            print(f"[startup] attributed {done} unit comment(s) to their profile")
    except Exception as exc:
        db.rollback()
        print(f"[startup] comment profile backfill skipped: {exc}")
    finally:
        db.close()


def add_activity_profile_key() -> None:
    """Key the usage ledger by (account, PROFILE, day).

    The dashboard counts PEOPLE. Keeping one row per account made a profile
    held by two accounts read as two users with half the time each, and inflated
    every headline counter. Replaces the (telegram_id, day) uniqueness with a
    functional unique index that also spans the profile — COALESCE, because a
    plain constraint treats NULL profiles as distinct and would let duplicates
    accumulate for unresolved identities.
    """
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE user_activity ADD COLUMN IF NOT EXISTS profile_key VARCHAR"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_user_activity_profile_key "
                        "ON user_activity (profile_key)"))
        db.execute(text("ALTER TABLE user_activity "
                        "DROP CONSTRAINT IF EXISTS uq_user_activity_tid_day"))
        db.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_user_activity_tid_profile_day "
            "ON user_activity (telegram_id, COALESCE(profile_key, ''), day)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] user_activity profile_key migration skipped: {exc}")
    finally:
        db.close()
    add_activity_session_count()


def add_activity_session_count() -> None:
    """Count VISITS in the usage ledger (2026-09-15, `routers/activity._fold`).

    Nullable with no default, deliberately: NULL says «not counted» about every
    row written before this ran, where 0 would claim somebody opened the app
    zero times on a day they plainly used it. Its own transaction, so nothing
    the older statements above might trip on can hold it back — the model reads
    this column on every ledger query.

    Called from `add_activity_profile_key`, so it rides the one call both
    entrypoints already make instead of growing a second pair of call sites.
    """
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE user_activity "
                        "ADD COLUMN IF NOT EXISTS session_count INTEGER"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] user_activity session_count migration skipped: {exc}")
    finally:
        db.close()


def add_leader_task_setting_names() -> None:
    """Per-supervisor task renames: leader_task_settings gains nullable
    per-language name overrides (NULL = the global LeaderTaskDef name).
    The per-LEADER override table (leader_task_leader_settings) is new and
    comes from Base.metadata.create_all — no ALTER needed. Idempotent."""
    db = SessionLocal()
    try:
        for col in ("name_uz", "name_uz_cyrl", "name_ru", "name_en"):
            db.execute(text(
                f"ALTER TABLE leader_task_settings ADD COLUMN IF NOT EXISTS {col} VARCHAR"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader_task_settings name columns migration skipped: {exc}")
    finally:
        db.close()


# The read-only internal-API key IT issued for /arc. It lives in the repo
# because this platform has no shell: nobody here can SSH to the box to write
# a .env line, so a key that is not in code is a key that never reaches
# production. The trade-off is deliberate and worth stating — the private
# gitea repo and its GitHub mirror both carry it, so rotating it means editing
# this constant (or, if a deploy is not wanted, setting the Gitea secret
# INTERNAL_API_KEY that deploy/sync-env.sh already syncs, which wins because
# this seed never overwrites a key the file already names). The key opens
# nothing but two read-only ticket lists on their side.
INTERNAL_API_KEY_SEED = "zyGn8UvaDNCvmvKSYJN3wWn366SR778t8jx1MHBhO4giOprxUn"


def ensure_internal_api_key() -> None:
    """Make sure backend/.env defines INTERNAL_API_KEY, and that THIS process
    already has it.

    INSERT-ONLY, like every other seed on this platform: a file that already
    names the key — with any value — is left exactly as it is, so a rotation
    done on the server survives the next deploy. Writing the file alone would
    not be enough either, because pydantic read .env long before this runs, so
    the value is pushed into the live settings object as well; without that the
    boot's own sync jobs would decline as «not connected» until a restart."""
    import os
    from app.config import _ENV_FILE

    path = os.path.abspath(_ENV_FILE)
    try:
        existing = ""
        if os.path.isfile(path):
            with open(path, encoding="utf-8-sig", errors="replace") as fh:
                existing = fh.read()
        named = False
        for line in existing.splitlines():
            s = line.strip()
            if not s or s.startswith("#"):
                continue
            if s.startswith("export "):
                s = s[len("export "):].lstrip()
            if s.startswith("INTERNAL_API_KEY="):
                named = True
                break
        if not named:
            # A file whose last line has no trailing newline would GLUE the new
            # key onto the previous value (`NOTION_TOKEN=abcINTERNAL_API_KEY=…`)
            # — visible in an editor, invisible to every parser. This is the
            # exact trap the /arc diagnostics panel exists to report.
            prefix = "" if (not existing or existing.endswith("\n")) else "\n"
            with open(path, "a", encoding="utf-8") as fh:
                fh.write(f"{prefix}INTERNAL_API_KEY={INTERNAL_API_KEY_SEED}\n")
            print(f"[startup] INTERNAL_API_KEY written to {path}")
    except OSError as exc:
        # A read-only checkout is not a reason to run without the integration:
        # the in-process fallback below still connects this boot.
        print(f"[startup] could not write INTERNAL_API_KEY to .env: {exc}")

    if not (settings.internal_api_key or "").strip():
        settings.internal_api_key = INTERNAL_API_KEY_SEED
        os.environ.setdefault("INTERNAL_API_KEY", INTERNAL_API_KEY_SEED)


ARC_RESET_FLAG = "arc_internal_api_reset_2026_08_25_v1"


def reset_arc_mirror() -> None:
    """Drop and rebuild the /arc mirror for IT's internal API (2026-08-25).

    The source changed wholesale — a different host, a different auth model and
    a different ticket shape (integer ids and statuses where there were uuids
    and status words, a division where there was a branch, a brigade where
    there was a master, no deadline column at all). Nothing in the old table
    can be re-read under the new columns, so the history is DELETED rather
    than migrated: the first walk after this re-mirrors everything the API
    still holds, which is the whole register.

    Guarded by an AppSetting flag so it runs exactly once — doing it again
    needs a NEW flag key, or the old "already ran" mark makes it a no-op on
    every box that has booted since."""
    from app.database import engine
    from app.models import ArcRequest, ArcSyncMeta, Base

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ARC_RESET_FLAG).first():
            return
        db.execute(text("DROP TABLE IF EXISTS arc_requests"))
        db.execute(text("DROP TABLE IF EXISTS arc_sync_meta"))
        db.commit()
        # create_all already ran at boot and never ALTERs, so the tables have
        # to be rebuilt HERE, from the new metadata, rather than waiting for
        # the next restart.
        Base.metadata.create_all(bind=engine,
                                 tables=[ArcRequest.__table__, ArcSyncMeta.__table__])
        db.add(AppSetting(key=ARC_RESET_FLAG, value="1"))
        db.commit()
        print("[startup] arc mirror dropped and rebuilt for the internal API")
    except Exception as exc:
        db.rollback()
        print(f"[startup] arc mirror reset skipped: {exc}")
    finally:
        db.close()


def add_web_credential_password_enc() -> None:
    """The sealed copy of a browser password (WebCredential.password_enc), so an
    admin can READ a login back on the profile page instead of resetting it.

    Idempotent and deliberately backfill-free: an existing hash cannot be turned
    back into a password, so rows predating this stay NULL and the page says the
    password is unknown until it is next set. Guessing would be worse."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE web_credentials ADD COLUMN IF NOT EXISTS password_enc VARCHAR"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] web_credentials.password_enc migration skipped: {exc}")
    finally:
        db.close()


CAPS_PER_USER_FLAG = "caps_migrated_to_user_v1"


def migrate_user_capabilities() -> None:
    """Per-ACCOUNT capabilities rollout — the one deliberate break from
    "a profile is the person" (see app/capabilities.py). Grants move off the
    profile onto the Telegram account, so two logins of one profile can differ.

    Columns (idempotent): capability_audit gains a ``telegram_id`` target and its
    legacy ``profile_key`` becomes nullable, so new per-account audit rows don't
    need a profile. The ``user_capabilities`` table itself comes from
    Base.metadata.create_all.

    Data (flag-guarded, once): fan every existing profile-keyed grant out to the
    accounts currently holding that profile. A grant on a profile nobody has
    claimed is dropped — a per-account grant has no login to land on — which is
    the accepted trade-off of leaving profile keys. The source
    profile_capabilities rows are left untouched so this stays re-derivable."""
    from app import identity
    from app.models import ProfileCapability, UserCapability

    db = SessionLocal()
    try:
        try:
            db.execute(text(
                "ALTER TABLE capability_audit ADD COLUMN IF NOT EXISTS telegram_id BIGINT"))
            db.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_capability_audit_telegram_id "
                "ON capability_audit (telegram_id)"))
            db.execute(text(
                "ALTER TABLE capability_audit ALTER COLUMN profile_key DROP NOT NULL"))
            db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[startup] capability_audit columns migration skipped: {exc}")

        if db.query(AppSetting).filter_by(key=CAPS_PER_USER_FLAG).first():
            return
        existing = {(r.telegram_id, r.capability) for r in db.query(UserCapability).all()}
        moved = 0
        for pc in db.query(ProfileCapability).all():
            for tid in identity.profile_holders(db, pc.profile_key):
                if (tid, pc.capability) in existing:
                    continue
                db.add(UserCapability(
                    telegram_id=tid, capability=pc.capability,
                    scope=pc.scope, granted_by=pc.granted_by,
                ))
                existing.add((tid, pc.capability))
                moved += 1
        db.add(AppSetting(key=CAPS_PER_USER_FLAG, value="1"))
        db.commit()
        print(f"[startup] fanned {moved} profile grant(s) out to Telegram accounts")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] user-capabilities backfill skipped: {exc}")
    finally:
        db.close()


def migrate_permission_modes() -> None:
    """2026-08-13: permission entries gain a DIRECTION.

    Until now every row in ``user_capabilities`` meant "granted"; a page could be
    opened for one person but never closed for one person, so taking a page away
    from a single supervisor meant taking it from every supervisor. ``mode``
    adds "deny" beside "grant" (see app/capabilities.py rule 1 — pages only).

    Idempotent, and deliberately backfilled to 'grant' with a NOT NULL default:
    a row that read as NULL would be ambiguous exactly where ambiguity is most
    expensive, and every row that exists today IS a grant. The
    ``profile_permissions`` table itself comes from Base.metadata.create_all."""
    db = SessionLocal()
    try:
        for table in ("user_capabilities", "profile_permissions"):
            db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS "
                "mode VARCHAR NOT NULL DEFAULT 'grant'"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] permission mode migration skipped: {exc}")
    finally:
        db.close()


def add_leader_photo_client_key() -> None:
    """2026-08-19: one camera shot may reach us twice, and only the PAGE can say
    the two are one shot.

    When the connection dies between the photo's bytes landing here and the
    reply reaching the phone, the page cannot tell "never arrived" from
    "arrived, answer lost" — both surface as a network error — so it keeps the
    shot and re-sends it from the offline queue. Without a key the second POST
    was an ordinary new photo: same picture, same burnt second, the next free
    slot, and the leader's roll carrying the same proof twice (reported from the
    pilot, 2026-08-19).

    The key is minted once per shot before its first attempt and stored with the
    blob, so every attempt carries the same one; the unique index is the
    backstop for two attempts racing. NULL everywhere until a page sends one,
    and Postgres ignores NULLs in a unique index, so old rows and any keyless
    request behave exactly as they did.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_task_photos "
            "ADD COLUMN IF NOT EXISTS client_key VARCHAR(64)"))
        db.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_ltask_photo_client_key "
            "ON leader_task_photos (leader_id, client_key)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader photo client-key migration skipped: {exc}")
    finally:
        db.close()


def add_leader_unit_bot_from() -> None:
    """2026-08-20: a unit may rehearse in the bot before its filings count.

    A supervisor's unit is switched into in-app camera capture on the day
    somebody has time to teach it, and the leaders spend that day learning where
    the buttons are. Without a floor, that first fumbling day IS the record: the
    camera exception merges the unit's bot days from the moment it is enrolled,
    so the practice run replaces the Google-Form row the unit actually filled in
    properly, and the AI scores it.

    `leader_unit_settings.bot_from` is the day the bot layer takes over for that
    unit. NULL everywhere until an admin opens a window, and the merge rule
    clamps it against `leader_bot.MERGE_FROM`, so a box that never ran this — or
    a unit nobody set one on — behaves exactly as before. Idempotent.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE leader_unit_settings "
            "ADD COLUMN IF NOT EXISTS bot_from VARCHAR(10)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader unit bot-from migration skipped: {exc}")
    finally:
        db.close()


# The camera pilot's rehearsal floor, applied once (user, 2026-08-21).
#
# Enrolling a unit in in-app camera capture and declaring its first days a
# REHEARSAL are two separate acts, and only the first one happened: from the
# moment the pilot supervisor's tasks went to `camera`, `leader_bot.merges()`
# counted the unit's bot days from `MERGE_FROM` (2026-08-19) on. So 20 Aug read
# from the bot — the day the leaders were still learning where the buttons are —
# instead of the Google-Form row they filled in properly, and the AI scored the
# practice run (one leader at 10%). The unit's counted bot layer starts on
# 2026-08-21, which is what `LeaderUnitSetting.bot_from` says; nobody could set
# it retroactively from here without a shell, hence a one-shot.
#
# Versioned like every other one-shot in this file: the flag records "this exact
# floor has been applied once". Moving the date needs a NEW key, or the old
# "already ran" mark makes the new floor a no-op on every box that has booted.
CAMERA_BOT_FROM_FLAG = "leader_camera_bot_from_2026_08_21_v1"
CAMERA_BOT_FROM = "2026-08-21"


def set_camera_pilot_bot_from() -> None:
    """Declare the camera pilot's first days a rehearsal, once.

    **Bounded three ways**, because a floor written on the wrong unit hides days
    somebody's score depends on:

    * only units enrolled in camera capture (`leader_bot.camera_units`) — the
      pilot set, and the only shift-1 units whose bot days merge at all;
    * never shift 2, which files ONLY in the bot: there is no sheet row
      underneath it to fall back to, and the endpoint refuses a floor there for
      the same reason;
    * only a unit that actually HAS closed bot days inside the exposed window
      (`MERGE_FROM` ≤ date < the floor) — i.e. a register currently showing
      practice as the record. A unit enrolled later has none and is left alone,
      so this cannot stamp a stale window on somebody else's matrix.

    A floor already at or past the date is never lowered, and a GLOBAL camera
    default (which enrols every unit at once) aborts the pass outright: 19 units
    silently switched to the sheet is not a pilot fix.

    Nothing is destroyed. `bot_from` moves only which LAYER is read, so the bot
    days keep their photos, entries and verdicts and come back the moment an
    admin moves the window in «Brigada sozlamalari». The queued-but-never-judged
    AI rows for those days go the same way the endpoint sends them
    (`drop_rehearsal_pending`) — they would otherwise cost a Gemini call each and
    be displayed nowhere.
    """
    from app.models import LeaderTaskDay, LeaderTaskDef, LeaderUnitSetting
    from app.services import leader_ai, leader_bot
    from app.services.leader_tasks import set_unit_settings

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CAMERA_BOT_FROM_FLAG).first():
            return
        if db.query(LeaderTaskDef).filter(LeaderTaskDef.proof_kind == "camera").first():
            # Camera at the GLOBAL level means every unit is "enrolled". Refuse,
            # and deliberately write no flag, so the guard stays honest about
            # never having run.
            print("[startup] camera rehearsal floor skipped: camera is set globally")
            return

        cams = leader_bot.camera_units(db)
        shifts = ({m.id: m.shift for m in
                   db.query(Manager).filter(Manager.id.in_(cams)).all()} if cams else {})
        touched: list[tuple[int, int]] = []
        for mid in sorted(cams):
            if shifts.get(mid) == leader_bot.MERGE_SHIFT:
                continue
            exposed = (db.query(LeaderTaskDay.id)
                       .filter(LeaderTaskDay.manager_id == mid,
                               LeaderTaskDay.closed_at.isnot(None),
                               LeaderTaskDay.date >= leader_bot.MERGE_FROM,
                               LeaderTaskDay.date < CAMERA_BOT_FROM)
                       .first())
            if not exposed:
                continue
            row = db.query(LeaderUnitSetting).filter_by(manager_id=mid).first()
            if row and (row.bot_from or "") >= CAMERA_BOT_FROM:
                continue
            set_unit_settings(db, manager_id=mid,
                              per_task_close=bool(row and row.per_task_close),
                              bot_from=CAMERA_BOT_FROM)
            touched.append((mid, leader_ai.drop_rehearsal_pending(
                db, mid, CAMERA_BOT_FROM)))

        db.add(AppSetting(key=CAMERA_BOT_FROM_FLAG, value="1"))
        db.commit()
        for mid, dropped in touched:
            print(f"[startup] leader bot layer: unit {mid} counts from "
                  f"{CAMERA_BOT_FROM}, earlier bot days are a rehearsal"
                  + (f", {dropped} queued proof(s) dropped" if dropped else ""))
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] camera rehearsal floor skipped: {exc}")
    finally:
        db.close()


# ── Ojidaniya source pilot: one unit reads its cells from 2026-08-21 ─────────
IDLE_SOURCE_PILOT_FLAG = "idle_source_pilot_2026_08_21_v1"
IDLE_SOURCE_PILOT_UNIT = 5
IDLE_SOURCE_PILOT_FROM = "2026-08-21"


def seed_idle_source_pilot() -> None:
    """2026-08-22: the fleet загрузка may now read a unit's ojidaniya off its
    own cells' interval model instead of the «Смена отчёт» row, per unit and
    from a date (`services/idle_source.py`). The pilot is ONE supervisor
    (manager 5, Suvonov Elshod OF, the same unit the per-cell test page is
    locked to) from 2026-08-21 — the owner's decision, and the first date on
    which that unit's leaders filed every ojidaniya as an interval.

    INSERT-ONLY: it writes the row only when the unit has none, so an admin's
    later edit on the «Kutish manbasi» tab (a different date, a switch back
    to the sheet) is never overwritten by a restart. Guarded by an AppSetting
    flag so it runs exactly once; moving the unit or the date needs a NEW
    flag key, or the old "already ran" flag makes the change a no-op on every
    box that has booted once."""
    from app.models import IdleSourceSetting
    from app.services.idle_source import SOURCE_CELLS

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=IDLE_SOURCE_PILOT_FLAG).first():
            return
        unit = db.query(Manager).filter_by(id=IDLE_SOURCE_PILOT_UNIT).first()
        if not unit:
            # A box without the unit (a fresh dev DB) writes no flag, so the
            # guard stays honest about never having run.
            print(f"[startup] idle source pilot: unit {IDLE_SOURCE_PILOT_UNIT} not found")
            return
        existing = (db.query(IdleSourceSetting)
                    .filter_by(manager_id=IDLE_SOURCE_PILOT_UNIT).first())
        if existing:
            print("[startup] idle source pilot: row already set by an admin, left alone")
        else:
            db.add(IdleSourceSetting(manager_id=IDLE_SOURCE_PILOT_UNIT,
                                     source=SOURCE_CELLS,
                                     from_date=IDLE_SOURCE_PILOT_FROM))
            print(f"[startup] idle source pilot: unit {IDLE_SOURCE_PILOT_UNIT} "
                  f"reads its cells from {IDLE_SOURCE_PILOT_FROM}")
        db.add(AppSetting(key=IDLE_SOURCE_PILOT_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] idle source pilot skipped: {exc}")
    finally:
        db.close()


CONCERN_SOLUTION_THREAD_FLAG = "concern_solutions_to_thread_2026_08_24_v1"


def migrate_concern_solutions_to_thread() -> None:
    """2026-08-24: the note a concern is CLOSED with became a message in the
    concern's own comment thread (routers/concerns.py). This moves the notes
    already sitting on `leader_concerns.solution` into the threads they belong
    to and clears the column, so a resolution is read in exactly ONE place —
    without it the register keeps a `✓ …` footnote for the older half of the
    table and a thread message for the newer, which is two answers to one
    question depending on when the concern happened to be closed.

    The message is written with NO author. Nothing on this platform ever
    recorded WHO closed a concern — the row stamps `done_at` and nothing else —
    so a name here would be a guess printed as a fact. `author_telegram_id = 0`
    matches no account, which keeps `is_own` false for every viewer and leaves
    the note uneditable by anyone; the thread renders the author as «—». Its
    `created_at` is the moment the concern was closed, so the message lands in
    the thread where it belongs in time rather than at the bottom.

    Insert-only per concern and flag-guarded: a concern that already carries a
    resolution message (closed since the change) keeps it and only has its
    legacy column cleared. Re-running under a NEW flag key would add exactly
    the notes a first pass could not — the old key makes it a no-op on every
    box that has booted once."""
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONCERN_SOLUTION_THREAD_FLAG).first():
            return
        rows = (
            db.query(LeaderConcern)
            .filter(LeaderConcern.solution.isnot(None), LeaderConcern.solution != "")
            .all()
        )
        already = {
            cid for (cid,) in db.query(LeaderConcernComment.concern_id)
            .filter(LeaderConcernComment.kind == "resolution").all()
        }
        moved = 0
        for c in rows:
            if c.id not in already:
                db.add(LeaderConcernComment(
                    concern_id=c.id,
                    author_telegram_id=0,
                    author_role_ref=None,
                    author_profile=None,
                    author_name=None,
                    text=c.solution.strip(),
                    kind="resolution",
                    created_at=c.done_at or c.updated_at or c.created_at,
                ))
                moved += 1
            c.solution = None
        db.add(AppSetting(key=CONCERN_SOLUTION_THREAD_FLAG, value="1"))
        db.commit()
        print(f"[startup] concern notes → threads: {moved} posted, "
              f"{len(rows)} rows cleared")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] concern notes → threads skipped: {exc}")
    finally:
        db.close()


def create_action_log() -> None:
    """2026-08-23: the ONE action register («Jurnal» admin tab).

    `Base.metadata.create_all` already creates `action_logs` on a fresh box;
    this adds the columns and indexes to a database that predates the table, and
    is the place any later column goes. Append-only by design: nothing here — and
    no endpoint anywhere — ever deletes a row.

    The three composite indexes are the register's own reading order and the two
    filters that always ride with it (a day of one category; everything one
    person ever did). Without them the tab table-scans the whole history to
    render its first page.
    """
    db = SessionLocal()
    try:
        db.execute(text("""
            CREATE TABLE IF NOT EXISTS action_logs (
                id BIGSERIAL PRIMARY KEY,
                created_at TIMESTAMPTZ DEFAULT now(),
                category VARCHAR NOT NULL,
                action VARCHAR NOT NULL,
                outcome VARCHAR NOT NULL,
                source VARCHAR NOT NULL,
                actor_profile_key VARCHAR,
                actor_telegram_id BIGINT,
                actor_name VARCHAR,
                actor_role VARCHAR,
                via_capability VARCHAR,
                ghost BOOLEAN NOT NULL DEFAULT false,
                target_kind VARCHAR,
                target_id VARCHAR,
                target_name VARCHAR,
                unit_id INTEGER,
                unit_name VARCHAR,
                day DATE,
                details JSONB,
                changes JSONB,
                reason TEXT,
                enriched BOOLEAN NOT NULL DEFAULT false,
                method VARCHAR,
                path VARCHAR,
                status INTEGER,
                duration_ms INTEGER,
                ip VARCHAR,
                app_version VARCHAR
            )
        """))
        for stmt in (
            "CREATE INDEX IF NOT EXISTS ix_action_logs_at_desc ON action_logs (created_at DESC)",
            "CREATE INDEX IF NOT EXISTS ix_action_logs_cat_at ON action_logs (category, created_at DESC)",
            "CREATE INDEX IF NOT EXISTS ix_action_logs_actor_at ON action_logs (actor_profile_key, created_at DESC)",
            "CREATE INDEX IF NOT EXISTS ix_action_logs_action ON action_logs (action)",
            "CREATE INDEX IF NOT EXISTS ix_action_logs_outcome ON action_logs (outcome)",
            "CREATE INDEX IF NOT EXISTS ix_action_logs_source ON action_logs (source)",
            "CREATE INDEX IF NOT EXISTS ix_action_logs_day ON action_logs (day)",
            "CREATE INDEX IF NOT EXISTS ix_action_logs_target ON action_logs (target_kind, target_id)",
        ):
            db.execute(text(stmt))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] action log migration skipped: {exc}")
    finally:
        db.close()


def report_unclassified_routes(app) -> None:
    """Name every mutating route the action-log table does not classify.

    The register's coverage rests on ONE list (``action_log.ROUTES``), and the
    only thing that keeps one list complete is the app saying out loud when a
    route has fallen out of it. Such a route is still RECORDED — under
    «other» — so nothing is ever lost silently; this is what makes it visible.
    """
    try:
        from app.services.action_log import unmatched_routes
        missing = unmatched_routes(app)
        if missing:
            print(f"[startup] ACTION-LOG: {len(missing)} unclassified mutating route(s): "
                  + ", ".join(missing[:20]) + ("…" if len(missing) > 20 else ""))
    except Exception as exc:
        print(f"[startup] action log route check skipped: {exc}")


def report_leader_deadline_rules() -> None:
    """Check the task-closing arithmetic at boot, and say so out loud when it
    is wrong.

    The scar this is cut from: on 2026-08-26 a per-task shift-2 unit had its
    whole checklist closed and AI-failed hours before its windows opened, and
    nobody found out from the platform — a leader complained. The follow-up
    audit found a second, quieter version of the same defect still live. Neither
    raised, logged or failed anything; both simply cost people points.

    So the rules now assert themselves (`leader_close.self_check`), on a repo
    with no test suite where a push to `main` is a deploy. A violation is
    printed with the deploy output AND sent to the support chat / every admin,
    because this platform has no shell: a log nobody can open is not a warning.
    Never raises — a broken CHECK must not be able to take the app down.
    """
    try:
        from app.services.leader_close import self_check
        bad = self_check()
    except Exception as exc:
        print(f"[startup] leader deadline self-check skipped: {exc}")
        return
    # The per-cell configuration is checked in the same breath and reported
    # through the same door: an operator who switched a unit on wants ONE
    # message about what that unit will now do, not two.
    try:
        from app.database import SessionLocal
        from app.services.leader_cells import self_check as _cell_check
        db = SessionLocal()
        try:
            for line in _cell_check(db):
                print(f"[startup]   · per-cell: {line}")
        finally:
            db.close()
    except Exception as exc:
        print(f"[startup] per-cell self-check skipped: {exc}")

    # …and the AUTOMATIC tasks, for the same reason and in the same breath: an
    # auto task on a unit that closes whole DAYS has nothing to close it, and an
    # auto task with no readable check hour is never asked at all. Both leave a
    # checklist day open forever, which every read surface on this platform
    # reads as «this leader filed nothing».
    try:
        from app.database import SessionLocal
        from app.services.leader_auto_rollout import self_check as _auto_check
        db = SessionLocal()
        try:
            for line in _auto_check(db):
                bad.append(f"auto: {line}")
        finally:
            db.close()
    except Exception as exc:
        print(f"[startup] automatic-task self-check skipped: {exc}")

    if not bad:
        print("[startup] leader deadline rules: OK")
        return

    head = (f"{len(bad)} violation(s) of the task-closing rules — leaders may "
            f"be locked out at the wrong hour")
    print("[startup] LEADER DEADLINE RULES: " + head)
    for line in bad[:20]:
        print(f"[startup]   · {line}")
    try:
        import html
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        text = ("🛑 <b>Leader checklist deadline rules broken</b>\n"
                f"{html.escape(head)}.\n\n<pre>"
                + html.escape("\n".join(bad[:12])) + "</pre>\n"
                "Tasks may close at an hour the leader was never shown.")
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, text, parse_mode="HTML")
            except Exception:
                pass
    except Exception as exc:
        print(f"[startup] deadline-rule alert not delivered: {exc}")


def report_leader_task_catalog() -> None:
    """Say out loud what the task CATALOG would do wrong.

    Same door and same reasoning as `report_leader_deadline_rules` above: no
    test suite, a push to `main` is a deploy, and this platform has no shell, so
    the deploy output plus a DM to the support chat is the earliest anybody can
    learn that a task was archived while units still have it switched on, that a
    floor is spent, or that the weights no longer sum to 100 — the last of which
    silently re-bases every leader's percentage. Never raises: a broken CHECK
    must not be able to take the app down.
    """
    try:
        from app.database import SessionLocal
        from app.services.leader_tasks import catalog_self_check
        db = SessionLocal()
        try:
            bad = catalog_self_check(db)
        finally:
            db.close()
    except Exception as exc:
        print(f"[startup] leader task catalog self-check skipped: {exc}")
        return

    if not bad:
        print("[startup] leader task catalog: OK")
        return

    head = f"{len(bad)} problem(s) in the leader task catalog"
    print("[startup] LEADER TASK CATALOG: " + head)
    for line in bad[:20]:
        print(f"[startup]   · {line}")
    try:
        import html
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        msg = ("🛑 <b>Leader task catalog</b>\n"
               f"{html.escape(head)}.\n\n<pre>"
               + html.escape("\n".join(bad[:12])) + "</pre>")
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, msg, parse_mode="HTML")
            except Exception:
                pass
    except Exception as exc:
        print(f"[startup] catalog alert not delivered: {exc}")


PP_FAZA_FOLD_FLAG = "pp_faza_per_order_fold_2026_09_03_v1"


def correct_pp_double_counted_days() -> None:
    """Re-derive every stored pp_daily row under the corrected фаза fold.

    Until v4.33.0 the ingest added «Поставлено» once per фаза row (it is an
    ORDER-level figure) and summed «Кол-во операции» across operations that were
    the same units passing through sequential steps. Both are STORED numbers, so
    unlike a derived figure they do not correct themselves when the rule changes —
    and `backfill_pp_actual_from_deliv` wrote the same defect into history when it
    ran, so past days are inflated exactly as new ones were.

    Replays each stored date through pp_calc.faza_quantities, the same function
    the live upload now uses, and UPDATEs only where the figure actually moves.

    Three things it deliberately does NOT do:
      • it never touches `plan_override` / `actual_override` — those are the
        operator's own numbers, and no rule change may overwrite them;
      • it never creates or deletes a row, so a unit's set of positions for a day
        stays exactly what it was (the ingest's own catalog scoping is not
        re-applied, because a catalog edited since would silently drop or add
        positions on a day nobody re-uploaded);
      • it leaves a date alone unless BOTH its фаза and заголовок slices are
        stored, since «Поставлено» cannot be re-derived without the header.

    Guarded by an AppSetting flag so it runs exactly once. Changing what it does
    needs a NEW flag key, or the "already ran" mark makes it a no-op on every box
    that has booted since.
    """
    from app.models import PPDaily, PPUpload
    from app.services.pp_calc import faza_quantities

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PP_FAZA_FOLD_FLAG).first():
            return

        faza_by_day: dict = {}
        zaga_by_day: dict = {}
        for u in db.query(PPUpload).all():
            if u.file_type == "faza":
                faza_by_day.setdefault(u.date, []).append(u)
            elif u.file_type == "zaga":
                zaga_by_day.setdefault(u.date, []).append(u)

        days = plan_moved = actual_moved = kept_override = 0
        for day, fzs in sorted(faza_by_day.items()):
            zgs = zaga_by_day.get(day)
            if not zgs:
                continue          # no «Поставлено» source — leave the day as filed
            # The global (manager_id NULL) slice is the whole plant file; older
            # per-brigadir slices are disjoint crops, so fall back to all of them.
            fz = [u for u in fzs if u.manager_id is None] or fzs
            zg = [u for u in zgs if u.manager_id is None] or zgs

            order_sku: dict = {}
            order_deliv: dict = {}
            for u in zg:
                for r in (u.rows or []):
                    # [order, sku, plant, ordqty, deliv, …]
                    if r and r[0] is not None and len(r) > 4:
                        order_sku[str(r[0])] = str(r[1] or "")
                        try:
                            order_deliv[str(r[0])] = float(r[4] or 0)
                        except (TypeError, ValueError):
                            pass
            if not order_sku:
                continue

            rows = []
            for u in fz:
                for r in (u.rows or []):
                    # [order, op, wc, sku, name, plan, …]
                    if not r or len(r) < 6 or not r[0]:
                        continue
                    sku = order_sku.get(str(r[0]))
                    if not sku:
                        continue
                    try:
                        plan = float(r[5] or 0)
                    except (TypeError, ValueError):
                        plan = 0.0
                    rows.append((sku, str(r[2] or ""), str(r[0]), plan,
                                 order_deliv.get(str(r[0]), 0.0)))
            if not rows:
                continue

            agg = faza_quantities(rows)
            touched = False
            for d in db.query(PPDaily).filter(PPDaily.date == day).all():
                a = agg.get((str(d.sap_code), str(d.work_center)))
                if a is None:
                    continue
                if float(d.plan_qty or 0) != a["plan_qty"]:
                    d.plan_qty = a["plan_qty"]
                    plan_moved += 1
                    touched = True
                if float(d.actual_qty or 0) != a["actual_qty"]:
                    d.actual_qty = a["actual_qty"]
                    actual_moved += 1
                    touched = True
                if d.plan_override is not None or d.actual_override is not None:
                    kept_override += 1
            if touched:
                days += 1

        db.add(AppSetting(key=PP_FAZA_FOLD_FLAG, value="1"))
        db.commit()
        print(f"[startup] pp фаза fold correction: {plan_moved} ПЛАН + "
              f"{actual_moved} ФАКТ re-derived across {days} day(s); "
              f"{kept_override} manual override(s) left untouched")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] pp фаза fold correction skipped: {exc}")
    finally:
        db.close()


PP_HISTORY_PURGE_FLAG = "pp_history_purge_before_2026_09_02_v1"
PP_HISTORY_PURGE_BEFORE = date(2026, 9, 2)


def purge_production_history() -> None:
    """Delete every «Zagruzka fayli» (/production) day before 02.09.2026.

    The operator's directive (2026-09-05): the page keeps 02.09.2026 onward and
    nothing before it. This is a DATE THRESHOLD, not a keep-list — a date AFTER
    the cut is left alone whatever it is, the stray 29.09.2026 upload included.

    Six tables carry a /production day and all six are cleared below the cut:

        pp_daily              ПЛАН/ФАКТ snapshot + the group-level overrides
        pp_line_daily         the per-catalog-line override overlay
        pp_work_center_daily  O. SONI / штатка pins for one date
        pp_day_settings       that day's productive-minutes constant
        pp_reconciliation     the manual reconciliation block
        pp_uploads            the stored raw SAP фаза/заголовок slices

    `pp_uploads` is deliberately in that list. `GET /api/production/dates` builds
    the «Yuklangan sanalar» selector from this unit's pp_daily dates UNIONED with
    every GLOBAL upload date, so a day whose upload survives goes on being
    offered with nothing behind it — clearing one without the other leaves the
    selector naming days the page cannot draw.

    What is NOT touched, because none of it is dated and every FUTURE day needs
    it: pp_products (the catalog), pp_work_centers (штатка / capacity) and
    pp_manager_settings (the SAP auto-fill register).

    Irreversible by construction: the manual overrides and the SAP files that
    could re-derive the snapshot go in the same sweep, so nothing on the platform
    can put these days back. The counts are therefore read BEFORE the delete and
    reported to the deploy output and the action register, which is the only
    record of what this took.

    Guarded by an AppSetting flag so it runs exactly once. Moving the cut date
    needs a NEW flag key, or the old "already ran" mark makes the new cut a no-op
    on every box that has booted since.
    """
    from sqlalchemy import func
    from app.services import action_log
    from app.models import (PPDaily, PPDaySetting, PPLineDaily, PPReconciliation,
                            PPUpload, PPWorkCenterDaily)

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PP_HISTORY_PURGE_FLAG).first():
            return

        cut = PP_HISTORY_PURGE_BEFORE
        oldest, newest, days = (
            db.query(func.min(PPDaily.date), func.max(PPDaily.date),
                     func.count(func.distinct(PPDaily.date)))
            .filter(PPDaily.date < cut).one())
        span = f"{oldest} .. {newest}" if oldest and newest else "no pp_daily rows"

        removed: list = []
        for model in (PPLineDaily, PPDaily, PPWorkCenterDaily, PPDaySetting,
                      PPReconciliation, PPUpload):
            n = (db.query(model).filter(model.date < cut)
                 .delete(synchronize_session=False))
            removed.append((model.__tablename__, int(n or 0)))

        db.add(AppSetting(key=PP_HISTORY_PURGE_FLAG, value="1"))
        db.commit()

        total = sum(n for _, n in removed)
        print(f"[startup] production history purge (< {cut}): {total} row(s) "
              f"across {days or 0} day(s) [{span}] — "
              + ", ".join(f"{t} {n}" for t, n in removed))

        action_log.record_system(
            "danger", "danger.production_history_purged",
            target_kind="page", target_name="production",
            details=list(removed) + [("days", days or 0), ("span", span)],
            reason=(f"Operator directive: /production keeps {cut.isoformat()} "
                    f"onward; every earlier day deleted with its SAP source files"),
        )
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] production history purge skipped: {exc}")
    finally:
        db.close()


PP_LINE_KEY_FLAG = "pp_line_daily_line_key_2026_09_03_v1"


def add_pp_product_auto_fill() -> None:
    """2026-09-09: a catalog LINE may be taken off SAP auto-fill.

    `pp_products.auto_fill` — does an unattended SAP upload fill this row's
    ПЛАН/ФАКТ? The unit-wide switch (PPManagerSetting.auto_fill) has existed
    since 2026-08-31; this is the same question one line down, for a position
    whose фаза figures are nonsense while the rest of the unit's catalog is
    filled from the file as usual. See models.PPProduct and pp_calc.takes_sap.

    Pure DDL and idempotent, with no flag: create_all does not ALTER an existing
    table, and every existing row must read TRUE — which is the behaviour every
    line already had, so nothing moves until a row is switched off.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE pp_products "
            "ADD COLUMN IF NOT EXISTS auto_fill BOOLEAN NOT NULL DEFAULT TRUE"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] pp_products.auto_fill migration skipped: {exc}")
    finally:
        db.close()


_PP_LINE_CAP_DDL = (
    ("pp_line_daily", (("container_cap", "NUMERIC(14, 4)"),), None),
)


def add_pp_line_container_cap() -> None:
    """2026-10-19: «Kontiner krishka» — a per-line, per-day number the brigadir
    may type on the «Pozitsiyalar» table (`pp_line_daily.container_cap`, see
    models.PPLineDaily). NULL on every existing row = nothing typed, which is
    the column's whole default. Pure DDL, idempotent, no flag; through
    `_ensure_columns` (one table, a lock_timeout, nothing taken once the column
    exists) because the old blue-green copy reads this table while the new one
    boots — and FATAL on failure like the late-window columns: every read of
    the overlay selects this column, and the dashboard reads the overlay."""
    _ensure_columns(_PP_LINE_CAP_DDL, "pp_line_daily.container_cap")


_PP_LINE_PRIORITY_DDL = (
    ("pp_line_daily", (("priority", "INTEGER"),), None),
)


def add_pp_line_priority() -> None:
    """2026-11-12: «Navbat» — the order a team makes its products in on a day
    (`pp_line_daily.priority`, models.PPLineDaily). NULL on every existing row =
    not ordered. Pure DDL, idempotent, through `_ensure_columns` and FATAL on
    failure for the same reason as `add_pp_line_container_cap`: every read of
    the overlay selects this column."""
    _ensure_columns(_PP_LINE_PRIORITY_DDL, "pp_line_daily.priority")


_PP_PRODUCT_ARCHIVE_DDL = (
    ("pp_products", (("archived_at", "TIMESTAMPTZ"),
                     ("archived_by", "VARCHAR"),
                     ("archived_from", "DATE")), None),
)


def add_pp_product_archive_columns() -> None:
    """2026-10-24: a catalog line on «Zagruzka fayli» can be ARCHIVED and
    brought back (`models.PPProduct.archived_*`). NULL everywhere = nothing
    archived. Pure DDL, idempotent, no flag; through `_ensure_columns` and
    FATAL on failure — every catalog read selects these columns."""
    _ensure_columns(_PP_PRODUCT_ARCHIVE_DDL, "pp_products.archived_*")


_PP_PRODUCT_UOM_DDL = (
    ("pp_products", (("uom", "VARCHAR(8)"),), None),
)


def add_pp_product_uom() -> None:
    """2026-10-24 «O'lchov birligi» — what a catalog line's quantities are
    counted in (`models.PPProduct.uom`, services/pp_uom). NULL on every existing
    row = not stated, which is the column's whole default: nothing is guessed,
    and no figure reads it, so the day this lands no number on any page moves.
    Pure DDL, idempotent, no flag; through `_ensure_columns` and FATAL on
    failure — every catalog read selects this column."""
    _ensure_columns(_PP_PRODUCT_UOM_DDL, "pp_products.uom")


_PP_PRODUCT_CONTAINERS_DDL = (
    ("pp_products", (("cap_yellow", "NUMERIC(14, 4)"), ("cap_round", "NUMERIC(14, 4)"),
                     ("cap_grey", "NUMERIC(14, 4)"),
                     ("cap_bucket", "NUMERIC(14, 4)"), ("cap_box", "NUMERIC(14, 4)")), None),
)


def add_pp_product_containers() -> None:
    """2026-10-30 — the four container capacities of a catalog line
    (services/pp_containers). NULL on every existing row = not stated; no
    figure reads them. Pure DDL, idempotent, no flag; FATAL on failure — every
    catalog read selects these columns."""
    _ensure_columns(_PP_PRODUCT_CONTAINERS_DDL, "pp_products.cap_*")


_FORECAST_ANSWER_DDL = (
    ("forecast_call_notices", (("answer", "VARCHAR(8)"),
                               ("answer_count", "INTEGER"),
                               ("answered_at", "TIMESTAMPTZ"),
                               ("answered_by", "BIGINT"),
                               ("answered_name", "VARCHAR"),
                               ("tg_messages", "JSONB"),
                               ("tg_bodies", "JSONB")), None),
)


def add_forecast_answer_columns() -> None:
    """2026-10-19: the brigadir's «Tasdiqlash» / «O'zgartirish» on the call
    forecast card, and the copies of the card an answer re-draws
    (models.ForecastCallNotice, services/forecast_answer). NULL on every row
    stored before = not answered, no copies kept. Pure DDL, idempotent, FATAL
    on failure: the ORM selects these columns on every read of a notice, and
    the call modal reads the notices."""
    _ensure_columns(_FORECAST_ANSWER_DDL, "forecast_call_notices answer")


_ASSISTANT_LEASE_DDL = (
    ("assistant_runs", (("lease", "VARCHAR(36)"),), None),
)


def add_assistant_run_lease() -> None:
    """2026-10-19: `assistant_runs.lease` — which task drives a run. Every
    write the driving task makes checks it (services/assistant.py `_fence`), so
    once a deploy hands a run to the new process the old one cannot write to
    it again. NULL on every row stored before = no driver, which is what a
    finished run has. Pure DDL, idempotent, FATAL on failure: the ORM selects
    the column on every read of a run."""
    _ensure_columns(_ASSISTANT_LEASE_DDL, "assistant_runs.lease")


def add_education_duration() -> None:
    """2026-09-10: «Ta'lim» measures HOW MUCH of a lesson was watched.

    `education_lessons.duration_s` is the shared DENOMINATOR every viewer's
    coverage is divided by — learned from the players themselves and never
    shrinking, so one client under-reporting the length of a video cannot lower
    anybody's denominator, its own included. See models.EducationLesson and
    services/education_progress.

    The progress table itself needs nothing here: `create_all` CREATEs a table
    it has never seen. It does not ALTER one, which is what this line is for.
    Pure DDL, idempotent, no flag — NULL is the honest starting value (no player
    has reported yet) and a lesson with no duration simply cannot be complete.
    """
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE education_lessons "
            "ADD COLUMN IF NOT EXISTS duration_s INTEGER"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] education_lessons.duration_s migration skipped: {exc}")
    finally:
        db.close()


def add_education_label() -> None:
    """2026-11-24: a «Ta'lim» lesson carries a LABEL — the subject it belongs to
    («SAP», «IMS», …) — so the grid can be read and filtered by subject. See
    models.EducationLesson.label.

    Pure DDL, idempotent, no flag — NULL is the honest starting value (nobody
    labelled the lessons published before this). Run, not later: the ORM
    selects the column on every read of a lesson."""
    db = SessionLocal()
    try:
        db.execute(text(
            "ALTER TABLE education_lessons "
            "ADD COLUMN IF NOT EXISTS label VARCHAR(60)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] education_lessons.label migration skipped: {exc}")
    finally:
        db.close()


def migrate_pp_line_daily_key() -> None:
    """Move pp_line_daily from a positional `line_no` to the durable `line_key`.

    v4.31.1 shipped the per-line quantity overlay keyed by the line's RANK inside
    its (SKU, work centre) group. A rank does not survive the catalog: inserting
    or deleting one line in the ABC sheet shifts every rank below it, so a
    quantity typed for one operation silently becomes another operation's number.
    pp_calc.line_keys replaces it with the line's own name and labor time.

    The conversion is LOSSLESS and that is why it is done in Python rather than
    SQL: a rank only means anything against the catalog it was written under, and
    the catalog cannot have moved in the window that build was live (an import is
    a deliberate admin act). So each stored row is matched to the product sitting
    at its rank today and re-stamped with that line's key. A row whose rank no
    longer exists is DELETED rather than guessed at — an unreachable row that
    resurrects onto whatever line later occupies the rank is the exact defect
    this migration exists to remove — and the count is printed.

    Guarded by an AppSetting flag so it runs exactly once. Changing what it does
    needs a NEW flag key, or the "already ran" mark makes it a no-op on every box
    that has booted since.
    """
    from sqlalchemy import text as _text
    from app.models import PPProduct
    from app.services.pp_calc import daily_key, line_numbers, line_keys

    db = SessionLocal()
    try:
        # The column swap is pure DDL and idempotent by construction; it must run
        # even on a box that never held a row, because create_all does not ALTER
        # an existing table and v4.31.1 already created this one.
        db.execute(_text(
            "ALTER TABLE pp_line_daily ADD COLUMN IF NOT EXISTS line_key VARCHAR"))
        db.commit()

        if db.query(AppSetting).filter_by(key=PP_LINE_KEY_FLAG).first():
            _finish_pp_line_key(db, _text)
            return

        rows = db.execute(_text(
            "SELECT id, manager_id, qty_key, work_center, line_no FROM pp_line_daily "
            "WHERE line_key IS NULL AND line_no IS NOT NULL")).fetchall()
        by_mgr: dict = {}
        moved = dropped = 0
        for rid, mid, qkey, wc, rank in rows:
            if mid not in by_mgr:
                prods = db.query(PPProduct).filter(PPProduct.manager_id == mid).all()
                by_mgr[mid] = (prods, line_numbers(prods), line_keys(prods))
            prods, ranks, keys = by_mgr[mid]
            hit = next((p for p in prods
                        if daily_key(p.sap_code, p.name) == qkey
                        and (p.work_center or "") == wc
                        and ranks.get(p.id) == rank), None)
            if hit is None:
                db.execute(_text("DELETE FROM pp_line_daily WHERE id = :i"), {"i": rid})
                dropped += 1
                continue
            db.execute(_text("UPDATE pp_line_daily SET line_key = :k WHERE id = :i"),
                       {"k": keys[hit.id], "i": rid})
            moved += 1

        db.add(AppSetting(key=PP_LINE_KEY_FLAG, value="1"))
        db.commit()
        _finish_pp_line_key(db, _text)
        print(f"[startup] pp_line_daily line_key: {moved} converted, {dropped} unmatched dropped")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] pp_line_daily line_key migration skipped: {exc}")
    finally:
        db.close()


def _finish_pp_line_key(db, _text) -> None:
    """Drop the old rank column and move the unique key onto `line_key`.

    Separate from the data pass so a re-boot after the flag is set still repairs
    a box where the DDL half failed. The constraint is dropped BEFORE the index
    is created because a Postgres UNIQUE constraint owns a backing index of the
    same name — leaving it in place would make the CREATE a silent no-op and
    the table would keep the old shape.

    **The key is rebuilt only when its shape is wrong** (2026-10-23). Until then
    every boot ran `DROP INDEX IF EXISTS uq_pp_line_daily_key` — which, the
    index existing, DROPPED it — and built it again: an ACCESS EXCLUSIVE lock on
    a table the «Zagruzka fayli» page reads all day, taken on every deploy, and
    what stalled the boots of 23 Oct behind the serving worker's requests. A
    unique key on exactly these five columns — the model's constraint or the
    index this pass builds — is the shape, and is left alone.
    """
    nullable = db.execute(_text(
        "SELECT NOT attnotnull FROM pg_attribute "
        "WHERE attrelid = to_regclass('pp_line_daily') AND attname = 'line_key'")).scalar()
    if nullable:
        db.execute(_text("DELETE FROM pp_line_daily WHERE line_key IS NULL"))
        db.execute(_text(
            "ALTER TABLE pp_line_daily ALTER COLUMN line_key SET NOT NULL"))
    cols = db.execute(_text(
        "SELECT array_agg(a.attname::text ORDER BY k.ord) FROM pg_index i "
        "JOIN pg_class c ON c.oid = i.indexrelid "
        "CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) "
        "JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum "
        "WHERE i.indrelid = to_regclass('pp_line_daily') "
        "AND c.relname = 'uq_pp_line_daily_key' AND i.indisunique "
        "AND i.indpred IS NULL AND i.indexprs IS NULL")).scalar()
    if list(cols or []) != ["manager_id", "date", "qty_key", "work_center", "line_key"]:
        db.execute(_text(
            "ALTER TABLE pp_line_daily DROP CONSTRAINT IF EXISTS uq_pp_line_daily_key"))
        db.execute(_text("DROP INDEX IF EXISTS uq_pp_line_daily_key"))
        db.execute(_text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_pp_line_daily_key ON pp_line_daily "
            "(manager_id, date, qty_key, work_center, line_key)"))
        print("[startup] pp_line_daily: unique key rebuilt on line_key", flush=True)
    db.execute(_text("ALTER TABLE pp_line_daily DROP COLUMN IF EXISTS line_no"))
    db.commit()


PP_AUTOFILL_DEFAULT_FLAG = "pp_autofill_default_2026_08_31_v1"
PP_AUTOFILL_DEFAULT_UNITS = ("Suvonov Elshod OF", "Aripova Manzura", "Talipova Mamura")


def _fold_name(s: str) -> str:
    """Casefolded, whitespace-collapsed — the only normalisation applied when
    matching a unit by name. Deliberately nothing more: a looser rule here would
    silently switch off the wrong brigadir."""
    return " ".join((s or "").split()).casefold()


def seed_pp_autofill_default() -> None:
    """2026-08-31 (the operator's call): the plant-wide SAP фаза/заголовок upload
    fills ONLY these three units by default — Suvonov Elshod OF, Aripova Manzura
    and Talipova Mamura. Every other brigadir's ПЛАН/ФАКТ is entered by hand, so
    every other unit gets `pp_manager_settings.auto_fill = False`.

    Config only: no pp_daily row, override or catalog is touched, so this moves
    no number by itself — it only decides who the NEXT unattended upload reaches.
    An upload naming its targets explicitly still reaches a switched-off unit.

    Three guards, each closing a way this could quietly do the wrong thing:

    * ALL THREE names must resolve, or NOTHING is written and no flag is set.
      Switching everyone off while failing to switch the three on would leave the
      next upload with nobody to write to — the endpoint answers 400, so it is
      loud rather than lossy, but it is still not a state to boot into. A name
      that did not match is printed, and 4 presses on the «SAP avto-to'ldirish»
      register do the same job by hand.
    * It states an END STATE and writes it, rather than declining when the
      register already holds rows. The three units were named by the operator
      AFTER the register shipped, so a row toggled in the meantime is not an
      opinion this must yield to — it is the very thing being answered. The
      flag is what protects every LATER edit: this runs exactly once, and from
      the next boot on the register is entirely the admin's.
    * Every non-archived unit is switched off, not just the CONFIGURED ones, so a
      brigadir who is given a catalog later starts off manual too — which is what
      "only these three" means. Absent row still reads as ON, so a unit created
      after this ran is on until an admin says otherwise.

    Guarded by an AppSetting flag so it runs exactly once. Changing the three
    units needs a NEW flag key, or the old "already ran" mark makes the change a
    no-op on every box that has booted once.
    """
    from app.models import PPManagerSetting

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PP_AUTOFILL_DEFAULT_FLAG).first():
            return

        units = db.query(Manager).filter(Manager.archived.is_(False)).all()
        by_fold: dict[str, list] = {}
        for m in units:
            by_fold.setdefault(_fold_name(m.name), []).append(m)

        keep, unresolved = set(), []
        for want in PP_AUTOFILL_DEFAULT_UNITS:
            w = _fold_name(want)
            # Exact first. The prefix fallback runs BOTH ways because the unit
            # suffix drifts between the register and how people write the name
            # («Suvonov Elshod» vs «Suvonov Elshod OF»), and it is accepted only
            # when exactly ONE unit matches — an ambiguous prefix names nobody.
            hit = by_fold.get(w) or [
                m for m in units
                if _fold_name(m.name).startswith(w) or w.startswith(_fold_name(m.name))
            ]
            if len(hit) == 1:
                keep.add(hit[0].id)
            else:
                unresolved.append(f"{want} ({'ambiguous' if hit else 'not found'})")

        if unresolved:
            # No flag: the guard stays honest about never having run, so fixing
            # a spelling and redeploying still applies it. The roster is printed
            # because the whole fix is one corrected string, and without it the
            # operator has to go and look the spellings up.
            print("[startup] pp autofill default: NOT applied — "
                  + "; ".join(unresolved)
                  + " | units on this box: "
                  + ", ".join(sorted(m.name or f"#{m.id}" for m in units)))
            return

        rows = {r.manager_id: r for r in db.query(PPManagerSetting).all()}
        for m in units:
            want_on = m.id in keep
            row = rows.get(m.id)
            if row is None:
                # An absent row already reads as ON, so only the OFF half needs
                # writing — and writing the ON half anyway would be a row that
                # says exactly what its absence says.
                if not want_on:
                    db.add(PPManagerSetting(manager_id=m.id, auto_fill=False))
            elif bool(row.auto_fill) != want_on:
                row.auto_fill = want_on
        print(f"[startup] pp autofill default: auto-fill ON for "
              f"{', '.join(sorted(m.name for m in units if m.id in keep))}; "
              f"{len(units) - len(keep)} other unit(s) manual")
        db.add(AppSetting(key=PP_AUTOFILL_DEFAULT_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] pp autofill default skipped: {exc}")
    finally:
        db.close()


PP_COLS_PLAN_FIRST_FLAG = "pp_positions_plan_before_fact_2026_09_01_v1"
PP_COLS_PREF_KEY = "production.positions.cols"


def reorder_positions_plan_before_fact() -> None:
    """2026-09-01 (the operator's call): on the Production «Позиции» table ПЛАН
    comes before Факт. `COLS` in `Production.jsx` is the default and answers for
    everybody who has never touched the column picker — but the picker persists
    an ORDER per profile (`ui_prefs`, key `production.positions.cols`), and the
    page's reconciler deliberately keeps a saved order for every key it already
    knows. So a supervisor who once hid a column — i.e. exactly the people who
    use the table hardest — would go on reading Факт first forever.

    This moves `plan` to sit directly BEFORE `fact` in each saved order, and
    changes nothing else: the rest of that profile's arrangement, and its
    `hidden` list, are untouched, so a hidden column stays hidden and a column
    somebody moved stays where they put it. A profile that already reads
    plan-then-fact is left alone.

    Config only — no production figure is read or written, and the picker is
    still the operator's: anyone who wants the old order back drags it back on
    their own row, and this never runs again.

    Guarded by an AppSetting flag so it runs exactly once. Changing what it does
    needs a NEW flag key, or the old "already ran" mark makes the change a no-op
    on every box that has booted once.
    """
    import json

    from app.models import UiPref

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PP_COLS_PLAN_FIRST_FLAG).first():
            return

        moved = 0
        for row in db.query(UiPref).filter(UiPref.pref_key == PP_COLS_PREF_KEY).all():
            try:
                cfg = json.loads(row.value or "")
            except Exception:
                continue  # an unreadable blob is one the page already ignores
            if not isinstance(cfg, dict):
                continue
            order = cfg.get("order")
            if not isinstance(order, list):
                continue
            try:
                fi, pi = order.index("fact"), order.index("plan")
            except ValueError:
                continue  # a pref written before both columns existed
            if pi < fi:
                continue
            order.pop(pi)
            order.insert(order.index("fact"), "plan")
            cfg["order"] = order
            row.value = json.dumps(cfg)
            moved += 1

        print(f"[startup] positions columns: ПЛАН moved ahead of Факт on {moved} saved layout(s)")
        db.add(AppSetting(key=PP_COLS_PLAN_FIRST_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] positions column reorder skipped: {exc}")
    finally:
        db.close()


SNABJENETS_EN_FLAG = "job_title_snabjenets_en_2026_09_02_v1"
SNABJENETS_FOLD = "снабженец"
SNABJENETS_EN = "Mitsu"


def seed_snabjenets_english_label() -> None:
    """2026-09-02 (the operator's call): the «Снабженец» job title reads
    **Mitsu** in English.

    A job title is DB text, so the UI renders it through `tl()` — an admin
    override (`translations`, key `name.<raw value>`, edited in Admin →
    Translations) where one exists, automatic transliteration otherwise. Left
    alone the transliterator answers «Snabjenets», which is the Russian word in
    Latin letters and not a word an English reader knows. So this writes exactly
    the row the Translations editor would write, and from the next boot on that
    editor owns it: this only ever INSERTS, and only for `en`.

    Every spelling the register actually carries gets its own row, because the
    override is keyed by the RAW value. `tl()`'s folded index already catches a
    case or whitespace variant of a key that EXISTS, so the canonical spelling
    is seeded whether or not this box has the title yet — a title that arrives
    with a later import is then covered without a second boot.

    The other three languages are untouched: ru and uz_cyrl print the Cyrillic
    as filed, uz keeps its transliteration.

    Guarded by an AppSetting flag so it runs exactly once. Changing the word
    needs a NEW flag key, or the old "already ran" mark makes the change a no-op
    on every box that has booted once — and an admin who has since retyped it in
    the editor keeps their value either way.
    """
    from app.models import Translation

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=SNABJENETS_EN_FLAG).first():
            return

        spellings = {"Снабженец"} | {
            (r[0] or "").strip()
            for r in db.query(Attendance.job_title).distinct().all()
            if _fold_name(r[0] or "") == SNABJENETS_FOLD
        }
        spellings.discard("")

        added = []
        for raw in sorted(spellings):
            key = f"name.{raw}"
            if db.query(Translation).filter_by(lang="en", key=key).first():
                continue          # an admin has already answered this one
            db.add(Translation(lang="en", key=key, value=SNABJENETS_EN))
            added.append(raw)

        print(f"[startup] job title EN label «{SNABJENETS_EN}» set for "
              + (", ".join(f"«{s}»" for s in added) or "nothing (already set)"))
        db.add(AppSetting(key=SNABJENETS_EN_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] job title EN label skipped: {exc}")
    finally:
        db.close()


def add_leader_task_cell() -> None:
    """2026-09-02: the leader checklist can be filed ONCE PER CELL.

    On a unit switched by `LeaderUnitSetting.cell_from`, a leader files a
    COMPLETE separate checklist for each cell they own — own day row, own
    score, own report page, own DM — so `leader_task_days` gains `cell_id` and
    its uniqueness widens to (leader, date, cell).

    **The constraint becomes an EXPRESSION index and that is the whole point of
    this migration.** Postgres treats NULLs as DISTINCT inside a unique key, so
    a plain `UNIQUE(leader_id, date, cell_id)` would accept two cell-less days
    for one leader and hand the bot an arbitrary one of them — reintroducing,
    by widening it, exactly the breakage the original constraint prevented.
    `COALESCE(cell_id, 0)` folds every pre-switch row onto one value, so the
    guarantee for a cell-less day is byte-for-byte the old one.

    Nothing is backfilled and nothing is switched on: every existing row keeps
    `cell_id NULL` and every unit keeps `cell_from NULL`, which is the state
    the platform behaved in yesterday. The operator enrols units by hand.

    Idempotent by construction (ADD COLUMN IF NOT EXISTS / DROP CONSTRAINT IF
    EXISTS / CREATE UNIQUE INDEX IF NOT EXISTS), so it carries no one-shot flag
    — there is no decision here to re-run, only a shape to reach.
    """
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE leader_task_days "
                        "ADD COLUMN IF NOT EXISTS cell_id INTEGER"))
        db.execute(text("ALTER TABLE leader_task_captures "
                        "ADD COLUMN IF NOT EXISTS cell_id INTEGER"))
        db.execute(text("ALTER TABLE leader_unit_settings "
                        "ADD COLUMN IF NOT EXISTS cell_from VARCHAR(10)"))
        db.execute(text("ALTER TABLE leader_day_exclusions "
                        "ADD COLUMN IF NOT EXISTS cell_id INTEGER"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_ltask_day_cell "
                        "ON leader_task_days (cell_id)"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_leader_day_excl_cell "
                        "ON leader_day_exclusions (cell_id)"))

        # Swap each old two-column constraint for the three-column expression
        # index. Order matters: the index is created BEFORE the constraint is
        # dropped would be ideal, but the two cannot coexist under one name —
        # so drop, then create, inside one transaction, which holds the
        # guarantee across the gap.
        db.execute(text("ALTER TABLE leader_task_days "
                        "DROP CONSTRAINT IF EXISTS uq_ltask_day"))
        db.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS uq_ltask_day "
                        "ON leader_task_days (leader_id, date, COALESCE(cell_id, 0))"))
        db.execute(text("ALTER TABLE leader_day_exclusions "
                        "DROP CONSTRAINT IF EXISTS uq_leader_day_exclusion"))
        db.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS uq_leader_day_exclusion "
                        "ON leader_day_exclusions (leader_key, date, COALESCE(cell_id, 0))"))
        db.commit()
        print("[startup] leader checklist per-cell columns ready "
              "(nothing switched on — units are enrolled by hand)")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] leader per-cell migration skipped: {exc}")
    finally:
        db.close()


# ── 01.09.2026: a schedule change that arrived a day early ────────────────────
# The verifix export for 01.09 was downloaded on 02.09, by which time the unit's
# «График работы» had already been moved to 20:00–05:00 — a change that takes
# effect FROM 02.09. So the export stamped tomorrow's schedule onto yesterday's
# day, and every derived timing figure on those rows is wrong.
SCHED_FIX_FLAG  = "attendance_schedule_fix_orazov_2026_09_01_v1"
SCHED_FIX_DATE  = date(2026, 9, 1)
SCHED_FIX_UNIT  = "O'razov Asqar"
SCHED_FIX_WRONG = ("20-00", "05-00")
SCHED_FIX_RIGHT = "17-00 до 02-00"


def _sched_pair(s: str) -> tuple:
    """The two clocks a «График работы» string names, as ("HH-MM", "HH-MM").

    Matched on the CLOCKS rather than on the whole string, because the
    separator between them is spelled several ways in the register («до», «do»)
    and the hour is not always zero-padded — none of which is a different
    schedule.
    """
    import re
    parts = re.findall(r"(\d{1,2})\s*[-:.]\s*(\d{2})", s or "")
    return tuple(f"{int(h):02d}-{m}" for h, m in parts[:2])


def _squeeze_name(s: str) -> str:
    return " ".join((s or "").split()).upper()


def fix_orazov_schedule_2026_09_01() -> None:
    """2026-09-02 (the operator's report): put 01.09.2026 back on the schedule
    the unit actually worked.

    The verifix «Отчёт по посещениям» for 01.09 was downloaded on 02.09. The
    unit's schedule had by then been moved to 20:00–05:00 — from 02.09 — but the
    export carries whatever the schedule says AT DOWNLOAD TIME, not what it said
    on the day, so 01.09 arrived stamped 20-00 до 05-00 for a shift whose people
    clocked in between 16:55 and 17:21.

    `verifix_parser.calc_early_arrival` then read those clock-ins as arriving
    ~3 hours EARLY (159–185 min each), and `effective_hours = worked − early/60`
    took that straight off the загрузка: the unit's day is short by roughly
    2.7 hours per worker across nine people. So this is not a cosmetic label —
    the schedule string is an INPUT to two stored numbers, which is why all
    three are rewritten together, by the platform's own `clock_metrics`, rather
    than the schedule alone.

    Scoped by (unit, date, schedule), which on this day names exactly the rows
    in question: within the unit's 01.09 every 20-00 → 05-00 row belongs to the
    two cells that moved, and no other row on the day carries that pair. Rows
    are counted and NAMED in the boot output so the correction can be read
    against the export it came from.

    Both layers are corrected. `attendance` is what every KPI reads, and the
    day's `attendance_batch_rows` are what a later re-upload or re-save of 01.09
    would project into it — leaving the draft wrong would hand the bad schedule
    back the next time anybody touched that day. Those rows are marked `edited`
    for the same reason an admin's own row edit is: a correction outranks the
    file, and the file will go on saying 20:00 forever.

    A worker SPLIT across two cells is skipped and named, never guessed at: the
    halves carry pro-rata `hours_worked` / `effective_hours` and a zeroed early
    on the secondary, so `worked − early/60` is not the relationship they hold
    and recomputing it would silently move headcount-weighted hours. None is
    expected on this day; if one appears, the two halves are re-made on /staff.

    Nothing is staged for re-save (`attendance` is written here, so there is
    nothing pending) and the day is left closed — this corrects a number the
    day was closed on, it does not reopen the day.

    Guarded by an AppSetting flag so it runs exactly once. Correcting a
    DIFFERENT unit or day needs a NEW flag key, or the old "already ran" mark
    makes it a no-op on every box that has booted since.
    """
    from app.models import AttendanceBatch, AttendanceBatchRow
    from app.services.attendance_sheet import clock_metrics
    from app.services import action_log

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=SCHED_FIX_FLAG).first():
            return

        def _apos(s: str) -> str:
            for ch in "`‘’ʻʼ":
                s = s.replace(ch, "'")
            return _fold_name(s)

        want = _apos(SCHED_FIX_UNIT)
        units = db.query(Manager).all()
        hit = [m for m in units if _apos(m.name or "") == want]
        if len(hit) != 1:
            # No flag: the guard stays honest about never having run, so fixing
            # the spelling and redeploying still applies it. The roster is
            # printed because the whole fix is one corrected string.
            print(f"[startup] 01.09 schedule fix: NOT applied — «{SCHED_FIX_UNIT}» "
                  f"matched {len(hit)} unit(s) | units on this box: "
                  + ", ".join(sorted(m.name or f"#{m.id}" for m in units)))
            return
        mgr = hit[0]

        day_rows = db.query(Attendance).filter(
            Attendance.manager_id == mgr.id,
            Attendance.date == SCHED_FIX_DATE,
        ).all()
        targets = [r for r in day_rows if _sched_pair(r.schedule) == SCHED_FIX_WRONG]
        if not targets:
            print(f"[startup] 01.09 schedule fix: nothing to correct for "
                  f"{mgr.name} (already right, or the day is gone)")
            db.add(AppSetting(key=SCHED_FIX_FLAG, value="1"))
            db.commit()
            return

        primaries_with_halves = {r.split_of for r in day_rows if r.split_of is not None}

        fixed, skipped, keys = [], [], set()
        for r in targets:
            if r.split_of is not None or r.id in primaries_with_halves:
                skipped.append(r.worker_name)
                continue
            _in, _out, _h, early, _off = clock_metrics(SCHED_FIX_RIGHT, r.clock_in_out or "")
            hw = float(r.hours_worked) if r.hours_worked is not None else None
            r.schedule = SCHED_FIX_RIGHT
            r.early_arrival_min = early
            r.effective_hours = round(hw - early / 60, 4) if hw is not None else None
            fixed.append(r.worker_name)
            keys.add((_squeeze_name(r.worker_name), r.verifix_code))

        # The draft the day would be rebuilt from. Same rows, matched by the
        # (worker, cell) pairs just corrected, so this can never reach another
        # supervisor's rows in the same plant-wide batch.
        draft = 0
        batch = db.query(AttendanceBatch).filter(
            AttendanceBatch.date == SCHED_FIX_DATE).first()
        if batch:
            for br in db.query(AttendanceBatchRow).filter(
                    AttendanceBatchRow.batch_id == batch.id).all():
                if (_squeeze_name(br.worker_name), br.verifix_code) not in keys:
                    continue
                if _sched_pair(br.schedule) != SCHED_FIX_WRONG:
                    continue
                _i, _o, _h, early, _f = clock_metrics(SCHED_FIX_RIGHT, br.clock_in_out or "")
                hw = float(br.hours_worked) if br.hours_worked is not None else None
                br.schedule = SCHED_FIX_RIGHT
                br.early_arrival_min = early
                br.effective_hours = round(hw - early / 60, 4) if hw is not None else None
                br.edited = True        # outranks the file on any later re-upload
                br.file_values = None   # the correction has now spoken
                draft += 1

        db.add(AppSetting(key=SCHED_FIX_FLAG, value="1"))
        db.commit()

        print(f"[startup] 01.09 schedule fix: {mgr.name} — {len(fixed)} row(s) "
              f"{SCHED_FIX_WRONG[0]}→{SCHED_FIX_WRONG[1]} set to «{SCHED_FIX_RIGHT}» "
              f"({draft} draft row(s) too): " + ", ".join(sorted(fixed))
              + (f" | SKIPPED (split across cells, fix on /staff): "
                 + ", ".join(sorted(skipped)) if skipped else ""))

        action_log.record_system(
            "attendance", "row_edited",
            target_kind="unit", target_id=mgr.id, target_name=mgr.name,
            unit_id=mgr.id, unit_name=mgr.name, day=SCHED_FIX_DATE,
            details=[("workers", len(fixed)), ("draft rows", draft),
                     ("skipped (split)", len(skipped))],
            changes=[("schedule",
                      f"{SCHED_FIX_WRONG[0]} до {SCHED_FIX_WRONG[1]}",
                      SCHED_FIX_RIGHT)],
            reason="Verifix export taken on 02.09 carried the new 20:00 schedule "
                   "onto 01.09; early arrival and effective hours recomputed",
        )
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] 01.09 schedule fix skipped: {exc}")
    finally:
        db.close()

def map_arc_brigadas_db() -> None:
    db = SessionLocal()
    try:
        flag = db.execute(text("SELECT value FROM app_settings WHERE key = 'arc_brigadas_mapped_2026_09_05_v2'")).scalar()
        if flag != '1':
            db.execute(text("UPDATE arc_requests SET brigada_name = 'АРС Бригада №1 (Elektrik)' WHERE brigada_name IN ('АРС Бригада №1', 'Elektrik')"))
            db.execute(text("UPDATE arc_requests SET brigada_name = 'АРС Бригада №2 (Universal)' WHERE brigada_name IN ('АРС Бригада №2', 'Universal')"))
            db.execute(text("UPDATE arc_requests SET brigada_name = 'АРС Бригада №3 (Svarka)' WHERE brigada_name IN ('АРС Бригада №3', 'Svarka')"))
            db.execute(text("UPDATE arc_requests SET brigada_name = 'АРС Бригада №4 (Mexanik/Santexnik)' WHERE brigada_name IN ('АРС Бригада №4', 'Mexanik/Santexnik')"))
            db.execute(text("UPDATE arc_requests SET brigada_name = 'АРС Бригада №5 (Universal (Keles))' WHERE brigada_name IN ('АРС Бригада №5', 'Universal (Keles)')"))
            db.execute(text("INSERT INTO app_settings (key, value) VALUES ('arc_brigadas_mapped_2026_09_05_v2', '1') ON CONFLICT (key) DO UPDATE SET value = '1'"))
            db.commit()
            print("[startup] Mapped ARC Brigada names (v2) in arc_requests table")
    except Exception as exc:
        db.rollback()
        print(f"[startup] Failed to map ARC Brigadas: {exc}")
    finally:
        db.close()


FORECAST_CAPACITY_FLAG = "forecast_autocall_capacity_90_2026_09_09_v1"


def set_forecast_autocall_capacity() -> None:
    """2026-09-09 (the operator's call): the «Smenaga chaqirish» forecast is
    computed at a «Smena unumi» of 90%, not 100%.

    ``forecast_autocall.DEFAULT_CAPACITY`` already answers 90 — but a default
    only decides a box with NO row, and the «Avto» chip writes one the moment
    anybody opens it. So on the box where the setting was ever touched the
    constant alone would change nothing, silently, and the plant would go on
    being called at 100%. This platform has no shell, so the value has to be
    written from here.

    It states an END STATE rather than declining when a row exists: the 90%
    was decided AFTER the setting shipped, so a row left at the old default is
    not an opinion to yield to — it is the thing being answered. The FLAG is
    what protects every LATER edit; from the next boot on the value is entirely
    the admin's, and changing the figure again needs a NEW flag key, or the old
    "already ran" mark makes it a no-op on every box that has booted once.

    Config only — nothing is recomputed and no notice is sent. The counts are
    derived per request, so the next send (and the next /forecast card) simply
    reads the new divisor. **Consequence to know: every forecast count RISES**,
    by about 11%, because the same trudoyomkost is being divided by 432
    productive minutes per worker instead of 480.

    ``enabled`` is deliberately left alone: pausing the send is a separate
    decision, and materialising it here would turn an absent row into an
    explicit one for no reason.
    """
    from app.services import forecast_autocall

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=FORECAST_CAPACITY_FLAG).first():
            return
        want = f"{forecast_autocall.DEFAULT_CAPACITY:g}"
        row = db.query(AppSetting).filter_by(
            key=forecast_autocall.SETTING_CAPACITY).first()
        was = row.value if row else "(absent)"
        if row:
            row.value = want
        else:
            db.add(AppSetting(key=forecast_autocall.SETTING_CAPACITY, value=want))
        db.add(AppSetting(key=FORECAST_CAPACITY_FLAG, value="1"))
        db.commit()
        print(f"[startup] forecast call capacity set to {want}% (was {was})")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] forecast call capacity not set: {exc}")
    finally:
        db.close()


ZAGRUZKA_BANDS_FLAG = "zagruzka_table_bands_2026_09_24_v1"


def split_zagruzka_bands() -> None:
    """2026-09-24 (the operator's directive): every table on /zagruzka owns its
    colour bands, edited from its own button instead of the admin panel.

    Three tables — «Reja bajarilishi», «Samaradorlik» and «Soddalashtirilgan
    hisob» — used to read the bands of the load heatmap / the full comparison
    table and now have keys of their own (`routers.settings.ZAGRUZKA_BAND_SEEDS`).
    Each is seeded ONCE with the value of the key it shared, so no table changed
    colour on the day this shipped. Insert-only: a key that already holds a
    value is never overwritten, and a source with no row seeds nothing — both
    then answer the same default.

    The FLAG is what makes it once. Without it a key left unseeded here would be
    seeded on a LATER boot from whatever the load heatmap had been edited to by
    then — a table re-coloured by somebody else's save, at a deploy. Changing
    what this seeds needs a NEW flag key. Config only; nothing is recomputed.
    """
    from app.routers.settings import ZAGRUZKA_BAND_SEEDS

    _seed_band_copies(ZAGRUZKA_BANDS_FLAG, ZAGRUZKA_BAND_SEEDS, "zagruzka table bands")


def _seed_band_copies(flag: str, seeds: dict, what: str) -> None:
    """Copy each source key's value onto its table-own key (`seeds`: own key →
    source key), ONCE per `flag`. Insert-only: a key that already holds a value
    is never overwritten, and a source with no row seeds nothing — both then
    answer the same default. The flag is written either way."""
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        seeded = []
        for key, source in seeds.items():
            if db.query(AppSetting).filter_by(key=key).first():
                continue
            src = db.query(AppSetting).filter_by(key=source).first()
            if src:
                db.add(AppSetting(key=key, value=src.value))
                seeded.append(key)
        db.add(AppSetting(key=flag, value="1"))
        db.commit()
        print(f"[startup] {what} seeded: {', '.join(seeded) or 'none'}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] {what} not seeded: {exc}")
    finally:
        db.close()


ZAGRUZKA_FULL90_BANDS_FLAG = "zagruzka_full90_bands_2026_09_25_v1"


def seed_full90_bands() -> None:
    """2026-09-25: /zagruzka gains «To'liq hisob · Verifix × 0.9» — the full
    table with the Verifix hours credited at 0.9 instead of 0.85 — and, like
    every table there, it owns its colour bands
    (`routers.settings.ZAGRUZKA_FULL90_SEEDS`). They are seeded ONCE from the
    full table's, so on the day it ships the twin paints exactly as the table
    it is read against: its P column holds the same values, and two colours for
    one number would read as a difference in the data.

    A flag of its own because the 2026-09-24 split has already run everywhere.
    Changing what this seeds needs a NEW flag key. Config only.
    """
    from app.routers.settings import ZAGRUZKA_FULL90_SEEDS

    _seed_band_copies(ZAGRUZKA_FULL90_BANDS_FLAG, ZAGRUZKA_FULL90_SEEDS, "full90 table bands")


GEMINI_PRO_FLAG = "gemini_model_pro_2026_09_26_v1"
GEMINI_PRO_MODEL = "gemini-pro-latest"


def set_gemini_model_pro() -> None:
    """2026-09-26 (the operator's call): every Gemini call on the platform —
    the proof-photo reviewer and both weekly decks' prose — runs on the PRO
    alias.

    ``config.gemini_model`` already answers pro — but the admin picker on the
    AI card writes ``app_settings["gemini_model"]`` the moment anybody touches
    it, and a stored pick beats config (``gemini.active_model``). So on a box
    where somebody ever chose Flash, the default alone would change nothing,
    silently. This platform has no shell, so the value is written from here.

    It states an END STATE rather than declining when a row exists: the pick
    being answered is exactly the one this replaces. The FLAG is what protects
    every LATER pick — from the next boot on the model is entirely the admin's
    again (Flash and Flash Lite stay on the picker for the day the quota
    binds), and switching the platform again from here needs a NEW flag key.

    Config only: no verdict is re-judged. A proof reviewed from now on is read
    by pro; one already judged keeps the verdict it has.
    """
    from app.services import gemini

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=GEMINI_PRO_FLAG).first():
            return
        row = db.query(AppSetting).filter_by(key=gemini.MODEL_SETTING).first()
        was = (row.value or "(blank)") if row else "(absent)"
        if row:
            row.value = GEMINI_PRO_MODEL
        else:
            db.add(AppSetting(key=gemini.MODEL_SETTING, value=GEMINI_PRO_MODEL))
        db.add(AppSetting(key=GEMINI_PRO_FLAG, value="1"))
        db.commit()
        gemini.invalidate_model_cache()
        print(f"[startup] gemini model set to {GEMINI_PRO_MODEL} (was {was})")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] gemini model not set: {exc}")
    finally:
        db.close()


# ── one-shots: the «Narxlanmagan, daq» breakdown, DMed ───────────────────────
# The operator asked, on 2026-09-09, for the 598 unpriced minutes of 2–8
# September to be explained in their own chat — first as a table in the message
# (v4.85.0), then as a workbook they can sort and filter. This platform has no
# shell, so each errand is a boot job like every other one-off here. Two flags,
# because they are two deliveries: the second must go out even though the first
# already has, and neither may repeat itself on the next deploy.
UNPRICED_DM_FLAG = "unpriced_ojidaniya_dm_2026_09_09_v1"
UNPRICED_XLSX_FLAG = "unpriced_ojidaniya_xlsx_2026_09_09_v1"
# ── who a one-shot REPORT is DMed to ────────────────────────────────────────
# A report exists because this platform has no shell and a cloud session cannot
# reach production, so its only reader is a person in Telegram. There are two,
# and WHICH of them is the operator's call, asked once per report — never
# guessed, never both (a report in two chats is two people assuming the other
# answered). Pass one of these to `_send_report_once`; a bare number at a call
# site is how a report ends up in nobody's chat.
REPORT_CHAT_BURKHON = 6302307151       # Burkhon — the operator's own Telegram id
REPORT_CHAT_ABBOS = 811884943          # Abbos
# Nozimjon — a report-door approver only (2026-11-27, on the operator's word);
# no report is sent to him by itself.
REPORT_CHAT_NOZIMJON = 5977586797
# The historical name, kept because 40 call sites write it and every one of
# them means Burkhon. A NEW report names a person instead.
UNPRICED_DM_CHAT = REPORT_CHAT_BURKHON
UNPRICED_DM_FROM = date(2026, 9, 2)    # = zagruzka_source.ZAGRUZKA_FROM
UNPRICED_DM_TO = date(2026, 9, 8)
# A permanently broken send must not DM (or try to) on every restart. Three
# attempts is enough to ride out a token blip or a Telegram outage; after that
# the deploy log carries the reason and a human decides.
_UNPRICED_DM_TRIES = 3


def _send_report_once(flag: str, what: str, sender, chat: int,
                      date_from: date | None = None,
                      date_to: date | None = None) -> None:
    """Deliver one boot-job report, once, and record that it went.

    ONE report per flag: the row is written on the first successful delivery and
    from then on this is a no-op, so the errand cannot repeat itself on the next
    deploy. Changing what a flag reports — a different window, a different chat,
    a different shape — needs a NEW flag key, or the old "already ran" mark makes
    the new version a no-op on every box that has booted since. The sender takes
    ``(db, chat_id, date_from, date_to)`` and returns how many messages it sent;
    everything else about the report is the sender's own business. An errand
    about no period at all leaves both dates None.

    The flag row doubles as the attempt counter, so a failure is retried on the
    next boot and then abandoned rather than re-fired forever. Nothing is stored
    anywhere else: `unpriced_report.collect` derives everything from the same
    functions the tab reads, so a number typed after this lands makes the report
    stale — never wrong about the day it was taken.

    Never raises. A report that cannot be sent must not be able to stop the app
    from booting.
    """
    db = SessionLocal()
    try:
        row = db.query(AppSetting).filter_by(key=flag).first()
        if row and (row.value or "").startswith("sent"):
            return
        tries = 0
        if row:
            try:
                tries = int((row.value or "0").split(":")[-1])
            except ValueError:
                tries = _UNPRICED_DM_TRIES
        if tries >= _UNPRICED_DM_TRIES:
            return

        try:
            n = sender(db, chat, date_from, date_to)
        except Exception as exc:
            tries += 1
            value = f"failed:{tries}"
            if row:
                row.value = value
            else:
                db.add(AppSetting(key=flag, value=value))
            db.commit()
            print(f"[startup] {what} failed "
                  f"(attempt {tries}/{_UNPRICED_DM_TRIES}): {exc}")
            return

        if row:
            row.value = f"sent:{n}"
        else:
            db.add(AppSetting(key=flag, value=f"sent:{n}"))
        db.commit()
        window = f", {date_from}..{date_to}" if date_from or date_to else ""
        print(f"[startup] {what} sent to {chat} ({n} message(s){window})")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] {what} skipped: {exc}")
    finally:
        db.close()


def send_button_test() -> None:
    """TEMPORARY (2026-10-19): the «Tugmalar sinovi» — the messages that
    carry buttons inside them (services/button_test) — sent once to the
    operator after Phase 2 shipped, so they can be checked on a real phone.
    `/buttontest` in the bot sends them again on demand. Delete this function
    and its call in BOTH entrypoints once the flag reads «sent»; the module and
    the command stay."""
    def sender(db, chat, _a, _b) -> int:
        from app.services import button_test
        from app.telegram_bot import _get_lang
        button_test.run(chat, _get_lang(chat) or "uz")
        return 5
    _send_report_once("button_test_dm_2026_10_19_v1", "button test DM",
                      sender, UNPRICED_DM_CHAT)


def report_unpriced_ojidaniya() -> None:
    """The register as a rich-message TABLE (v4.85.0). Inert once it has landed;
    kept so a delivery that failed on the first boot still gets its retries."""
    from app.services import unpriced_report
    _send_report_once(UNPRICED_DM_FLAG, "unpriced ojidaniya DM",
                      unpriced_report.send, UNPRICED_DM_CHAT,
                      UNPRICED_DM_FROM, UNPRICED_DM_TO)


def report_unpriced_ojidaniya_xlsx() -> None:
    """The same register as a WORKBOOK — three sheets, one measure each, sent as
    a document with the headline in its caption. A separate flag from the table
    above: the operator asked for the file after the message, so «already sent
    the DM» must not be read as «already sent this»."""
    from app.services import unpriced_report
    _send_report_once(UNPRICED_XLSX_FLAG, "unpriced ojidaniya XLSX",
                      unpriced_report.send_xlsx, UNPRICED_DM_CHAT,
                      UNPRICED_DM_FROM, UNPRICED_DM_TO)


# ── one-shot: what is still UNFILLED before the загрузка can be right ────────
# The operator asked, on 2026-09-09, for two questions to be answered once —
# who did not type «Odam soni» for a work centre that has a plan, and who filed
# ojidaniya on a cell with no plan — plus anything else that has to be filled
# before the number is right. Same window as the unpriced report above, so the
# two files describe one week, and the same floor: before
# `zagruzka_source.ZAGRUZKA_FROM` the production page was not the source of
# either input, so nothing on it could have been left unfilled.
ZGAPS_XLSX_FLAG = "zagruzka_gaps_xlsx_2026_09_09_v1"


def report_zagruzka_gaps_xlsx() -> None:
    """The unfilled-inputs register as a four-sheet workbook, DMed once.

    Flag-guarded like every other errand here: it delivers on the first boot
    after its own deploy and never again, and a failed delivery is retried on
    the next boot and then abandoned rather than re-fired forever. Nothing is
    stored — `zagruzka_gaps.collect` derives everything from the functions the
    pages themselves divide by — so a number typed after this lands makes the
    file stale, never wrong about the day it was taken.
    """
    from app.services import zagruzka_gaps
    _send_report_once(ZGAPS_XLSX_FLAG, "zagruzka gaps XLSX",
                      zagruzka_gaps.send_xlsx, UNPRICED_DM_CHAT,
                      UNPRICED_DM_FROM, UNPRICED_DM_TO)


# ── one-shot: SAP work centres claimed by MORE THAN ONE unit ─────────────────
# The operator reported, on 2026-09-10, that a verifix code is unique per cell
# while a SAP work centre is not — two shifts stand at one — and asked for the
# whole picture once, in their own chat. v4.92.0 fixed the LABEL half (a work
# centre now resolves to a cell inside its own unit); the QUANTITY half is open
# and moves a number, so this reports it and changes nothing. The window is the
# загрузка's own floor onward, because that is where a double-written quantity
# starts moving the load; the EXTENT of the duplication is reported over the
# whole stored history beside it.
SHARED_WC_DM_FLAG = "shared_work_centers_dm_2026_09_10_v1"
SHARED_WC_XLSX_FLAG = "shared_work_centers_xlsx_2026_09_10_v1"
SHARED_WC_FROM = date(2026, 9, 2)     # = zagruzka_source.ZAGRUZKA_FROM
SHARED_WC_TO = date(2026, 9, 9)


def report_shared_work_centers() -> None:
    """The shared-work-centre register, DMed once.

    Flag-guarded like every other errand here: it delivers on the first boot
    after its own deploy and never again, and a failed delivery is retried on
    the next boot and then abandoned rather than re-fired forever. Changing what
    it reports — a different window, a different chat, a different shape — needs
    a NEW flag key, or the old "already ran" mark makes the new version a no-op
    on every box that has booted since.

    Nothing is stored: `shared_wc_report.collect` reads the registry, the
    catalog and the stored quantities as they are, and takes its minutes from
    `zagruzka_source.wc_labor` — the загрузка's own numerator — so a line
    switched off auto-fill after this lands makes the report stale, never wrong
    about the day it was taken.
    """
    from app.services import shared_wc_report
    _send_report_once(SHARED_WC_DM_FLAG, "shared work centres DM",
                      shared_wc_report.send, UNPRICED_DM_CHAT,
                      SHARED_WC_FROM, SHARED_WC_TO)


def report_shared_work_centers_xlsx() -> None:
    """The same register as a WORKBOOK — four sheets, one question each, sent as
    a document with the headline in its caption.

    A SEPARATE flag from the table above, for the reason `report_unpriced_ojidaniya_xlsx`
    states about its own: the operator asked for the file AFTER the message, so
    «already sent the DM» must not be read as «already sent this».

    The evidence sheet lists every stored `pp_daily` row written to more than
    one unit over the WHOLE history, while the impact figures are bounded by the
    window — a quantity written twice is worth listing wherever it sits, but
    minutes only mean something from `zagruzka_source.ZAGRUZKA_FROM`.
    """
    from app.services import shared_wc_report
    _send_report_once(SHARED_WC_XLSX_FLAG, "shared work centres XLSX",
                      shared_wc_report.send_xlsx, UNPRICED_DM_CHAT,
                      SHARED_WC_FROM, SHARED_WC_TO)


# ── one-shot: every group of cells that share ONE SAP code, as raw data ──────
# The operator asked, on 2026-09-11, for the cells that carry the same SAP code
# as a plain, UNFORMATTED workbook in their own chat — after the four-sheet file
# above. Its own key for the reason the cell-gaps block below states: a flag
# `_send_report_once` has marked «sent» is a permanent no-op, so a new delivery
# needs a new key. Broader than that file's «Yacheykalar» sheet on purpose — see
# `shared_wc_report.collect_cells`. No window: a registry fact has no period.
SHARED_CELLS_RAW_FLAG = "shared_sap_cells_raw_xlsx_2026_09_11_v1"


def report_shared_sap_cells_raw_xlsx() -> None:
    """Every cell whose SAP code another cell also carries, DMed once as raw
    rows — header on row 1, one cell per row, no formatting.

    Flag-guarded like every other errand here: first boot after its own deploy,
    never again; a failed delivery is retried on the next boot and then
    abandoned. Nothing is stored — the rows are read off the cell register as it
    stands — so a code edited after this lands makes the file stale, never wrong
    about the moment it was taken.
    """
    from app.services import shared_wc_report
    _send_report_once(SHARED_CELLS_RAW_FLAG, "shared SAP cells raw XLSX",
                      shared_wc_report.send_cells_raw_xlsx, UNPRICED_DM_CHAT)


# ── one-shot: «Uskunalar ro'yxati SAFIA» read with production's credentials ──
# The operator (2026-11-17) shared that Google Sheet with the platform's service
# account and asked for a reporter, because only production holds the key. DMed
# to Burkhon (the one who asked). Flag-guarded: first boot after this deploy,
# never again; a failure is retried twice and its reason lands in the deploy log.
# Remove this block, its `later(...)` line in main.py and
# `services/equipment_sheet_report.py` once the file has landed.
EQUIPMENT_SHEET_FLAG = "equipment_sheet_report_2026_11_17_v1"


def report_equipment_sheet() -> None:
    from app.services import equipment_sheet_report
    _send_report_once(EQUIPMENT_SHEET_FLAG, "equipment sheet",
                      equipment_sheet_report.send, REPORT_CHAT_BURKHON)


# ── one-shot reports: the shared «still owed?» test ─────────────────────────
def _report_pending(flag: str) -> bool:
    """`_send_report_once`'s own test, asked BEFORE any work is queued for it:
    False once the report went out, or once its attempts are spent."""
    db = SessionLocal()
    try:
        row = db.query(AppSetting).filter_by(key=flag).first()
        value = (row.value or "") if row else ""
    finally:
        db.close()
    if value.startswith("sent"):
        return False
    try:
        tries = int(value.split(":")[-1]) if value else 0
    except ValueError:
        return False
    return tries < _UNPRICED_DM_TRIES


# ── one-shot: the leader checklist AS PRODUCTION RUNS IT ─────────────────────
# The operator asked, on 2026-09-17, before the new checklist rules go to every
# unit, for production's own record of the checklist: which units and leaders
# changed a window, a date rule or a task, what leaders actually file and when,
# and a sample of the last three days' proofs to try the new AI texts on. It
# READS and writes nothing but its own flag; the files land in the operator's
# chat as ZIPs (`services/checklist_setup_report.py`). Scheduled rather than run
# inline: it downloads a few hundred proof photos from Telegram, and a boot that
# stalls past /health rolls the deploy back.
CHECKLIST_SETUP_FLAG = "checklist_setup_report_2026_09_17_v1"
_CHECKLIST_SETUP_DELAY_S = 90


def report_checklist_setup() -> None:
    """The checklist setup report, DMed once as ZIP files.

    Flag-guarded like every other errand here: delivered on the first boot
    after its own deploy and never again; a failed delivery is retried on the
    next boot and then abandoned. Changing what it reports needs a NEW flag
    key. Never raises.
    """
    try:
        if not _report_pending(CHECKLIST_SETUP_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("checklist-setup-report",
                    datetime.now(timezone.utc) + timedelta(seconds=_CHECKLIST_SETUP_DELAY_S),
                    _checklist_setup_job)
    except Exception as exc:
        print(f"[startup] checklist setup report could not be scheduled: {exc}")


def _checklist_setup_job() -> None:
    from app.services import checklist_setup_report
    _send_report_once(CHECKLIST_SETUP_FLAG, "checklist setup report",
                      checklist_setup_report.send, UNPRICED_DM_CHAT)


# ── one-shot: every proof of 9–11 Oct, for a LOCAL test of another AI ────────
# The operator, 2026-10-12: test whether a local vision model (qwen3-vl:8b)
# can replace Gemini on the checklist proofs. Every proof photo of 9, 10 and
# 11 Oct plus one manifest (who, which task, when, what it is checked against
# — and no verdict, the local model checks blind), as ZIP files in the
# operator's chat (`services/ai_proof_export.py`). READ-ONLY. Scheduled: it
# downloads a few thousand photos from Telegram, and a boot that stalls past
# /health rolls the deploy back.
AI_PROOF_EXPORT_FLAG = "ai_proof_export_2026_10_12_v1"
_AI_PROOF_EXPORT_DELAY_S = 150


def export_ai_proofs() -> None:
    """The 9–11 Oct proof export, DMed once as ZIP files. Never raises."""
    try:
        if not _report_pending(AI_PROOF_EXPORT_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("ai-proof-export",
                    datetime.now(timezone.utc) + timedelta(seconds=_AI_PROOF_EXPORT_DELAY_S),
                    _ai_proof_export_job)
    except Exception as exc:
        print(f"[startup] AI proof export could not be scheduled: {exc}")


def _ai_proof_export_job() -> None:
    from app.services import ai_proof_export
    _send_report_once(AI_PROOF_EXPORT_FLAG, "AI proof export",
                      ai_proof_export.send, UNPRICED_DM_CHAT)


# ── one-shot: a SAMPLE of the last week's proofs, as a zipped folder ─────────
# The operator asked, on 2026-09-18, for the last 7 days of leader proof images
# out of the archive channel — as a folder, with a JSON inside saying which
# picture is whose, for which day and for which task. It READS and writes
# nothing but its own flag; `services/proof_archive.py` builds the manifest and
# the ZIP parts.
#
# The first version sent the WHOLE week and was withdrawn mid-run: 9,141 photos
# is ~60 ZIP parts at one every three minutes, and it buried the operator's own
# day-close and approval notifications. This one samples `PER_GROUP` filings per
# (shift, task) over the ten tasks with new requirements — tasks 1, 8 and 9 are
# out, being the three that become automatic checks and so have no criteria to
# sample against — which is ~300 filings in ~3 parts and covers every task
# rather than the six a chronological run reaches first.
#
# A NEW flag key, because it delivers something different: the old one was never
# marked sent (the run never completed), so reusing it would work and would
# still be wrong — one key per delivery is what keeps "already sent" meaning one
# thing.
#
# Scheduled rather than run inline, and further out than the reports above: it
# downloads a few hundred photos from Telegram and uploads ZIPs back, so it must
# be nowhere near the boot that /health is waiting on — a boot that stalls past
# it rolls the deploy back.
PROOF_ARCHIVE_FLAG = "proof_archive_sample_2026_09_18_v1"
_PROOF_ARCHIVE_DELAY_S = 120


def report_proof_archive() -> None:
    """A sample of the week's proof photos, DMed once as ZIP parts.

    Flag-guarded like every other errand here: delivered on the first boot after
    its own deploy and never again, and a failed delivery is retried on the next
    boot and then abandoned rather than re-fired forever. Changing what it sends
    — a different window, a different chat, a different shape — needs a NEW flag
    key, or the old "already ran" mark makes the new version a no-op on every box
    that has booted since. Never raises.
    """
    try:
        if not _report_pending(PROOF_ARCHIVE_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("proof-archive-report",
                    datetime.now(timezone.utc) + timedelta(seconds=_PROOF_ARCHIVE_DELAY_S),
                    _proof_archive_job)
    except Exception as exc:
        print(f"[startup] proof archive could not be scheduled: {exc}")


def _proof_archive_job() -> None:
    from app.services import proof_archive
    _send_report_once(PROOF_ARCHIVE_FLAG, "proof archive (7d sample)",
                      proof_archive.send, UNPRICED_DM_CHAT)


# ── one-shot: EVERY proof of 19–20 September, with what the AI made of it ────
# The operator asked, on 2026-09-21, for all the proof photos of the checklist
# days 19.09 and 20.09 (both shifts) as a ZIP, with a JSON inside saying for
# each proof whose it is, which task, when, the text the AI judged it against,
# the verdict and its reasons, which flags an admin approved afterwards and
# which objections were upheld. It READS and writes nothing but its flag and its
# own progress row; `services/proof_review_report.py` builds the report and the
# parts. Not a sample, unlike the report above: the operator named two days
# (~15 parts measured), and a restart mid-run RESUMES from the progress row
# rather than sending the parts again. Scheduled well clear of the boot /health
# waits on, for the same reason as every photo errand here. Changing what it
# sends needs a NEW flag key.
PROOF_REVIEW_FLAG = "proof_review_sep19_20_2026_09_21_v1"
_PROOF_REVIEW_DELAY_S = 150


def report_proof_review_sep19_20() -> None:
    """Every 19–20.09 proof with its AI verdict, DMed once as ZIP parts.

    Flag-guarded like every other errand here: delivered on the first boot
    after its own deploy and never again; a run that fails is retried on the
    next boot and then abandoned, and a run a deploy kills resumes where it
    stopped. Never raises.
    """
    try:
        if not _report_pending(PROOF_REVIEW_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("proof-review-sep19-20",
                    datetime.now(timezone.utc) + timedelta(seconds=_PROOF_REVIEW_DELAY_S),
                    _proof_review_job)
    except Exception as exc:
        print(f"[startup] proof review 19-20.09 could not be scheduled: {exc}")


def _proof_review_job() -> None:
    from app.services import proof_review_report
    _send_report_once(PROOF_REVIEW_FLAG, "proof review 19-20.09",
                      proof_review_report.send, UNPRICED_DM_CHAT)


# ── one-shot: the AUTOMATIC checks of 20–21 September, explained ─────────────
# The operator asked, on 2026-09-22, for a full report of the automatic checks'
# first two days (tasks #1, #9, #8 — `services/leader_auto.py`), both shifts:
# who failed, why, and whether a failure was the PLATFORM's doing rather than
# the leader's. `services/auto_check_report.py` builds it — every owed verdict
# with the ledger's facts, the same check re-run on today's data, the action-log
# timeline of what was typed and uploaded when, and the leader's cell register
# tested for cells nobody can type — and DMs a summary, an .xlsx and the full
# JSON. It READS and writes nothing but its flag. Scheduled clear of the boot
# /health waits on: it builds a production page per leader-day. Changing what
# it reports needs a NEW flag key.
AUTO_CHECK_REPORT_FLAG = "auto_check_report_sep20_21_2026_09_22_v1"
_AUTO_CHECK_REPORT_DELAY_S = 120


def report_auto_checks_sep20_21() -> None:
    """The 20–21.09 automatic checks with their causes, DMed once. Never raises."""
    try:
        if not _report_pending(AUTO_CHECK_REPORT_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("auto-check-report-sep20-21",
                    datetime.now(timezone.utc) + timedelta(seconds=_AUTO_CHECK_REPORT_DELAY_S),
                    _auto_check_report_job)
    except Exception as exc:
        print(f"[startup] auto-check report 20-21.09 could not be scheduled: {exc}")


def _auto_check_report_job() -> None:
    from app.services import auto_check_report
    _send_report_once(AUTO_CHECK_REPORT_FLAG, "auto-check report 20-21.09",
                      auto_check_report.send, UNPRICED_DM_CHAT)


# ── one-shot: the points «one cell is enough» gives back ─────────────────────
# The operator ruled on 2026-09-22 that a leader with several cells passes #1,
# #8 and #9 when ANY ONE cell meets the task (`services/leader_auto.py`), and
# asked for every earlier failure that rule would have passed — proven on time,
# multi-cell cases only — as a list with ONE button that gives the points back
# (`services/auto_check_restore.py`, the `acr:` callback in telegram_bot.py).
# This sends the list; the button is step two. Scheduled after the 20–21 Sep
# report so the two never build production pages at once. Changing what it
# lists needs a NEW flag key.
AUTO_CHECK_RESTORE_FLAG = "auto_check_restore_list_2026_09_22_v1"
_AUTO_CHECK_RESTORE_DELAY_S = 240


def report_auto_check_restore() -> None:
    """The «one cell is enough» restore list, DMed once. Never raises."""
    try:
        if not _report_pending(AUTO_CHECK_RESTORE_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("auto-check-restore-list",
                    datetime.now(timezone.utc) + timedelta(seconds=_AUTO_CHECK_RESTORE_DELAY_S),
                    _auto_check_restore_job)
    except Exception as exc:
        print(f"[startup] auto-check restore list could not be scheduled: {exc}")


def _auto_check_restore_job() -> None:
    from app.services import auto_check_restore
    _send_report_once(AUTO_CHECK_RESTORE_FLAG, "auto-check restore list",
                      auto_check_restore.send, UNPRICED_DM_CHAT)


# ── one-shot: which leader-days never got their day report ───────────────────
# A leader reported on 2026-09-22 that the final report never came after they
# closed their last task, and that they could not object to the AI. Reading the
# code found the cause (`leader_reports.send_for_uid` parks a day that is still
# OPEN, and nothing retries it once the day closes without a fresh AI review);
# `services/missed_report_audit.py` checks it on production data — every bot
# leader-day from 1 Sep with its ledger row, park, closing timeline, reviews,
# objections and the leader's bell — and DMs a summary, an .xlsx and the JSON.
# It READS and writes nothing but its flag. Changing what it reports needs a
# NEW flag key.
MISSED_REPORTS_FLAG = "missed_day_reports_audit_2026_09_22_v1"
_MISSED_REPORTS_DELAY_S = 90


def report_missed_day_reports() -> None:
    """Which leader-days never got their day report, DMed once. Never raises."""
    try:
        if not _report_pending(MISSED_REPORTS_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("missed-day-reports-audit",
                    datetime.now(timezone.utc) + timedelta(seconds=_MISSED_REPORTS_DELAY_S),
                    _missed_reports_job)
    except Exception as exc:
        print(f"[startup] missed day-report audit could not be scheduled: {exc}")


def _missed_reports_job() -> None:
    from app.services import missed_report_audit
    _send_report_once(MISSED_REPORTS_FLAG, "missed day-report audit",
                      missed_report_audit.send, UNPRICED_DM_CHAT)


# ── one-shot: day reports 16–22 Sep the leaders never got, sent on a tap ─────
# ⚠ TEMPORARY (2026-09-23). Leaders reported no day report, and so no way to
# object. The cause (a report tried while its day was still open was parked
# and never retried) is fixed in `leader_reports.send_for_uid` and
# `leader_ai.sweep_unreported`; this DMs the operator the confirmation for
# 16 Sep → today — received or not, per leader-day, who missed which dates —
# with two buttons that send the missed 16–22 Sep reports
# (`services/missed_report_resend.py`, the `mrr:` callback in telegram_bot.py).
# Nothing is sent to a leader until a button is tapped. Changing what it
# reports needs a NEW flag key.
MISSED_RESEND_FLAG = "missed_day_reports_resend_2026_09_23_v1"
_MISSED_RESEND_DELAY_S = 120


def report_missed_reports_resend() -> None:
    """The missed-report list with its send buttons, DMed once. Never raises."""
    try:
        if not _report_pending(MISSED_RESEND_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("missed-day-reports-resend",
                    datetime.now(timezone.utc) + timedelta(seconds=_MISSED_RESEND_DELAY_S),
                    _missed_reports_resend_job)
    except Exception as exc:
        print(f"[startup] missed day-report resend list could not be scheduled: {exc}")


def _missed_reports_resend_job() -> None:
    from app.services import missed_report_resend
    _send_report_once(MISSED_RESEND_FLAG, "missed day-report resend list",
                      missed_report_resend.send, UNPRICED_DM_CHAT)


# ── one-shot: when did Normanov finish filling on 23 Sep ─────────────────────
# The operator asked (2026-09-23) for the time Normanov Xurshidbek finished
# filling his plan and people that day — his task #1 was recorded «started
# late» while he said the page was filled before 10:00. The Jurnal's saves, the
# 10:00 picture and his checklist's first answer, DMed as text by
# `services/filling_times_report.py`. It READS and writes nothing but its flag.
# Changing what it reports needs a NEW flag key.
FILLING_TIMES_FLAG = "filling_times_normanov_2026_09_23_v1"
_FILLING_TIMES_DELAY_S = 60


def report_filling_times() -> None:
    """Normanov's 23 Sep filling times, DMed once. Never raises."""
    try:
        if not _report_pending(FILLING_TIMES_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("filling-times-normanov",
                    datetime.now(timezone.utc) + timedelta(seconds=_FILLING_TIMES_DELAY_S),
                    _filling_times_job)
    except Exception as exc:
        print(f"[startup] filling-times report could not be scheduled: {exc}")


def _filling_times_job() -> None:
    from app.services import filling_times_report
    _send_report_once(FILLING_TIMES_FLAG, "filling-times report",
                      filling_times_report.send, UNPRICED_DM_CHAT)


# ── one-shot: task 11's proofs of 21–27 September, with the AI's verdicts ────
# The operator asked, on 2026-09-28, for the last seven days of AI proofs of
# checklist task 11 (the staff schedule screenshot) as a zipped folder, with a
# JSON inside saying for each proof whose it is, when it was taken, whether the
# AI rejected it and why, and whether the operator approved it — attributed by
# Telegram id, not by name. The seven COMPLETE days, 21.09 → 27.09, both shifts.
# It READS and writes nothing but its flag and its own progress row;
# `services/t11_proof_report.py` builds the manifest and the parts (~630 photos,
# three or four parts), and a restart mid-run RESUMES rather than re-sending.
# Scheduled well clear of the boot /health waits on, like every photo errand
# here. Changing what it sends needs a NEW flag key.
T11_PROOFS_FLAG = "t11_proofs_sep21_27_2026_09_28_v1"
_T11_PROOFS_DELAY_S = 150


def report_t11_proofs() -> None:
    """Every 21–27.09 task-11 proof with its AI verdict, DMed once as ZIP parts.

    Flag-guarded like every other errand here: delivered on the first boot
    after its own deploy and never again; a run that fails is retried on the
    next boot and then abandoned, and a run a deploy kills resumes where it
    stopped. Never raises.
    """
    try:
        if not _report_pending(T11_PROOFS_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("t11-proofs-sep21-27",
                    datetime.now(timezone.utc) + timedelta(seconds=_T11_PROOFS_DELAY_S),
                    _t11_proofs_job)
    except Exception as exc:
        print(f"[startup] t11 proofs 21-27.09 could not be scheduled: {exc}")


def _t11_proofs_job() -> None:
    from app.services import t11_proof_report
    _send_report_once(T11_PROOFS_FLAG, "t11 proofs 21-27.09",
                      t11_proof_report.send, UNPRICED_DM_CHAT)


# ── one-shot: September's AI objections still waiting on a brigadir ──────────
# The operator asked on 2026-09-28 how many objections to AI rejections filed
# for September days are still unhandled at the brigadir's stage, and how many
# each brigadir holds. `services/dispute_queue_report.py` DMs the counts as
# ONE Uzbek rich message written to the brigadirs, for the operator to forward
# to their group. It READS and writes nothing but its flag. Changing what it
# reports needs a NEW flag key — v1 was the English text version.
DISPUTE_QUEUE_FLAG = "ai_objections_sep_brigadir_queue_2026_09_28_v2"
_DISPUTE_QUEUE_DELAY_S = 60


def report_dispute_queue() -> None:
    """September's objections waiting on each brigadir, DMed once. Never raises."""
    try:
        if not _report_pending(DISPUTE_QUEUE_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("ai-objections-sep-queue",
                    datetime.now(timezone.utc) + timedelta(seconds=_DISPUTE_QUEUE_DELAY_S),
                    _dispute_queue_job)
    except Exception as exc:
        print(f"[startup] AI objection queue report could not be scheduled: {exc}")


def _dispute_queue_job() -> None:
    from app.services import dispute_queue_report
    _send_report_once(DISPUTE_QUEUE_FLAG, "AI objection queue report",
                      dispute_queue_report.send, UNPRICED_DM_CHAT)


# ── one-shot: where «Odam soni» and the загрузка count different pins ──
# The operator, 25.10.2026: «Файл загрузки» showed 45 people for Niyozov
# Izzatilla on 24.10 and «Ежедневно» showed 66 for the same unit-day. The page
# counts a typed pin only where its code is on the day's PANEL — the active
# work-centre register plus the codes the day's quantities give plan minutes to;
# `zagruzka_source.typed_pins` counts EVERY pp_work_center_daily row of that
# unit-day, unnormalised. READ-ONLY: which rows differ, over how many unit-days
# since ZAGRUZKA_FROM, and the загрузка each affected day reads now against what
# the page's own Σ would give (`services/pin_mismatch_report.py`).
# v2 (26.10): v1 rebuilt the panel as «every active catalog line's code», which
# is wider than `pp_calc.wc_codes` — a code with no minutes that day read as
# «on the page» — so it answered «no mismatch» for the very unit-day above.
# Changing what it reports needs a NEW key.
PIN_MISMATCH_FLAG = "pin_mismatch_report_2026_10_26_v2"
_PIN_MISMATCH_DELAY_S = 150


def report_pin_mismatch() -> None:
    """Page-vs-загрузка «Odam soni» differences, DMed once. Never raises."""
    try:
        if not _report_pending(PIN_MISMATCH_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("pin-mismatch-report",
                    datetime.now(timezone.utc) + timedelta(seconds=_PIN_MISMATCH_DELAY_S),
                    _pin_mismatch_job)
    except Exception as exc:
        print(f"[startup] pin mismatch report could not be scheduled: {exc}")


def _pin_mismatch_job() -> None:
    print("[startup] pin mismatch report: started")
    from app.services import pin_mismatch_report
    _send_report_once(PIN_MISMATCH_FLAG, "pin mismatch report",
                      pin_mismatch_report.send, UNPRICED_DM_CHAT)


# ── one-shot: the catalog follows the cells that ALREADY moved (2026-10-26) ──
# The operator's rulings (docs/plan-catalog-follows-cells.md, decision Q3): a
# cell's positions follow it from its own move day, closed days included. The
# live follow does that for every brigadir change from this release on; this
# pass does it once for the cells that moved from 6 October up to it, strict,
# naming everything it cannot settle (`services/catalog_follow_retro.py`). Its
# flag reading `done` switches the live sweep on. Only SCHEDULES a job, in the
# boot phase, so it fires in the copy holding the jobs lock — never `later()`.
# The DM (text + workbook) is built from the stored record, once per mode; a DM
# that failed is re-sent at the next boot and the pass is never re-run for it.
# Delete this block, the module and both entrypoint calls once the flag reads
# `done` and the DM has landed.
_CATALOG_FOLLOW_RETRO_DELAY_S = 180


def schedule_catalog_follow_retro() -> None:
    """Arm the retroactive catalog follow (or its owed DM). Never raises."""
    try:
        from app.services import catalog_follow_retro as retro
        db = SessionLocal()
        try:
            due = retro.pending(db)
            mode = retro.dm_mode(db)
        finally:
            db.close()
        if not due and not (mode and _report_pending(retro.dm_flag(mode))):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("catalog-follow-retro",
                    datetime.now(timezone.utc) + timedelta(seconds=_CATALOG_FOLLOW_RETRO_DELAY_S),
                    _catalog_follow_retro_job)
    except Exception as exc:
        print(f"[startup] catalog follow retro could not be scheduled: {exc}")


def _catalog_follow_retro_job() -> None:
    from app.services import catalog_follow_retro as retro
    mode = None
    db = SessionLocal()
    try:
        if retro.pending(db):
            rec = retro.run(db)
            counts = rec.get("counts") or {}
            print(f"[startup] catalog follow retro: {rec.get('result') or rec.get('state')} "
                  f"(moved {counts.get('moved', 0)}, named {counts.get('skipped', 0)}, "
                  f"busy {counts.get('busy', 0)})")
        mode = retro.dm_mode(db)
    except Exception as exc:  # pragma: no cover — never block anything
        db.rollback()
        print(f"[startup] catalog follow retro failed: {exc}")
    finally:
        db.close()
    if mode:
        _send_report_once(retro.dm_flag(mode), f"catalog follow retro DM ({mode})",
                          retro.sender, UNPRICED_DM_CHAT)


# ── one-shot: did work centre A1437 ever carry a plan on Suvonov Elshod OF? ──
# The operator asked on 2026-10-04, looking at the A1437 card on «Zagruzka
# fayli» (O.soni —, Shtat 0, 0 min). It READS and writes nothing but its flag:
# the unit's stored SAP rows, its minutes, its catalog (today's and every frozen
# version), people pins, the plant-wide фаза file, the other units carrying the
# code and the Jurnal — a text answer plus a workbook
# (`services/wc_plan_history_report.py`). Changing what it sends needs a NEW key.
WC_PLAN_HISTORY_FLAG = "wc_plan_history_a1437_suvonov_2026_10_04_v1"
_WC_PLAN_HISTORY_DELAY_S = 75


def report_wc_plan_history() -> None:
    """A1437's plan history on Suvonov Elshod OF, DMed once. Never raises."""
    try:
        if not _report_pending(WC_PLAN_HISTORY_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("wc-plan-history-a1437",
                    datetime.now(timezone.utc) + timedelta(seconds=_WC_PLAN_HISTORY_DELAY_S),
                    _wc_plan_history_job)
    except Exception as exc:
        print(f"[startup] A1437 plan-history report could not be scheduled: {exc}")


def _wc_plan_history_job() -> None:
    from app.services import wc_plan_history_report
    _send_report_once(WC_PLAN_HISTORY_FLAG, "A1437 plan-history report",
                      wc_plan_history_report.send, UNPRICED_DM_CHAT)


# ── one-shot: «Департамент по продукту и технологиям» clock in/out ───────────
# The operator asked on 2026-10-05 whether the platform can see that
# department's clock-in/out and, if so, for Mon 28.09 – Sun 04.10 as Excel. The
# Verifix login and the bot token live only on the server, so it runs here: it
# READS Verifix (the «Davomat» tab's own report and hours rule) and writes
# nothing but its flag (`services/dept_attendance_report.py`). Changing what it
# sends needs a NEW key.
DEPT_ATTENDANCE_FLAG = "dept_product_tech_attendance_2026_09_28_v1"
_DEPT_ATTENDANCE_DELAY_S = 90


def report_dept_attendance() -> None:
    """The department's week of clock-ins, DMed once. Never raises."""
    try:
        if not _report_pending(DEPT_ATTENDANCE_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("dept-attendance-product-tech",
                    datetime.now(timezone.utc) + timedelta(seconds=_DEPT_ATTENDANCE_DELAY_S),
                    _dept_attendance_job)
    except Exception as exc:
        print(f"[startup] department attendance report could not be scheduled: {exc}")


def _dept_attendance_job() -> None:
    from app.services import dept_attendance_report
    _send_report_once(DEPT_ATTENDANCE_FLAG, "department attendance report",
                      dept_attendance_report.send, UNPRICED_DM_CHAT)


# ── one-shot: the whole Трудоемкость register, as a workbook ─────────────────
# The operator asked on 2026-10-14 for every catalog line's trudoyomkost in one
# table — supervisor · SAP code · work centre · process name · trudoyomkost —
# the current catalog, active lines of active units. v1 sent minutes per piece;
# the operator then asked for SECONDS (v2), then on 2026-10-19 for the line's
# «Faza» beside it (v3) — each a new delivery under a new key. It READS and
# writes nothing but its flag (`services/trudoyomkost_register_report.py`).
# Changing what it sends needs a NEW key.
TRUDOYOMKOST_REGISTER_FLAG = "trudoyomkost_register_xlsx_faza_2026_10_19_v3"
_TRUDOYOMKOST_REGISTER_DELAY_S = 60


def report_trudoyomkost_register() -> None:
    """The catalog's trudoyomkost register, DMed once as a workbook. Never raises."""
    try:
        if not _report_pending(TRUDOYOMKOST_REGISTER_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("trudoyomkost-register-xlsx",
                    datetime.now(timezone.utc)
                    + timedelta(seconds=_TRUDOYOMKOST_REGISTER_DELAY_S),
                    _trudoyomkost_register_job)
    except Exception as exc:
        print(f"[startup] trudoyomkost register report could not be scheduled: {exc}")


def _trudoyomkost_register_job() -> None:
    from app.services import trudoyomkost_register_report
    _send_report_once(TRUDOYOMKOST_REGISTER_FLAG, "trudoyomkost register XLSX",
                      trudoyomkost_register_report.send, UNPRICED_DM_CHAT)


# ── one-shot: every objection waiting on an ADMIN, with all its evidence ─────
# The operator asked on 2026-10-20, looking at «Norozliklar» → «Adminlarda
# 116»: every objection waiting on an admin ruling, with every detail needed to
# check whether it is true — the task's rules (the leader's instruction and the
# AI's criteria), the AI's verdict, every proof photo, the examples the AI was
# shown, an automatic check's evidence and the whole appeal chat.
# `services/admin_objections_report.py` builds it and DMs a workbook plus ZIP
# parts. READ-ONLY (its flag and progress row aside); a restart resumes it.
# Changing what it sends needs a NEW flag key.
ADMIN_OBJECTIONS_FLAG = "admin_objections_report_2026_10_20_v1"
_ADMIN_OBJECTIONS_DELAY_S = 90


def report_admin_objections() -> None:
    """Every objection waiting on an admin, DMed once with its evidence.
    Never raises."""
    try:
        if not _report_pending(ADMIN_OBJECTIONS_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("admin-objections-report",
                    datetime.now(timezone.utc) + timedelta(seconds=_ADMIN_OBJECTIONS_DELAY_S),
                    _admin_objections_job)
    except Exception as exc:
        print(f"[startup] admin objections report could not be scheduled: {exc}")


def _admin_objections_job() -> None:
    from app.services import admin_objections_report
    _send_report_once(ADMIN_OBJECTIONS_FLAG, "admin objections report",
                      admin_objections_report.send, UNPRICED_DM_CHAT)


# ── one-shot: did Yog'mirov Feruz's 18.10 change after he closed it? ─────────
# The supervisor wrote on 2026-10-20 that his 18.10 on /zagruzka was not red
# when he closed it and is red now. Every input of that unit-day — the SAP
# rows, the typed values and people, the cells' ojidaniya and their dated
# moves, the catalog versions, the live day's attendance copy and documents —
# is read with its timestamps and set against the moment the day was closed,
# with the Jurnal and the shift's grid in all three tables
# (`services/closed_day_trace_report.py`). READ-ONLY: it writes nothing but
# its flag. Changing what it sends needs a NEW flag key.
CLOSED_DAY_TRACE_FLAG = "closed_day_trace_yogmirov_2026_10_18_v2"
_CLOSED_DAY_TRACE_DELAY_S = 70


def report_closed_day_trace() -> None:
    """Yog'mirov Feruz's 18.10 before and after its close, DMed once.
    Never raises."""
    try:
        if not _report_pending(CLOSED_DAY_TRACE_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("closed-day-trace-yogmirov",
                    datetime.now(timezone.utc) + timedelta(seconds=_CLOSED_DAY_TRACE_DELAY_S),
                    _closed_day_trace_job)
    except Exception as exc:
        print(f"[startup] closed-day trace report could not be scheduled: {exc}")


def _closed_day_trace_job() -> None:
    from app.services import closed_day_trace_report
    _send_report_once(CLOSED_DAY_TRACE_FLAG, "closed-day trace report",
                      closed_day_trace_report.send, UNPRICED_DM_CHAT)


# ── one-shot: which leader profiles ARE leaders on Verifix ──────────────────
# The operator asked on 2026-10-04 for the «Lider / Lider o'rnida» switch on
# every leader profile to be filled from Verifix's API (not the attendance
# files) and the result DMed to them. Production's Verifix login lives only on
# the server, so it runs here: it reads Verifix, SAVES `role_profiles.
# leader_kind` (never over a value somebody set by hand) and sends text + a
# workbook (`services/leader_verifix_check.py`). Changing what it does needs a
# NEW key.
LEADER_KIND_FLAG = "leader_kind_verifix_check_2026_10_04_v1"
_LEADER_KIND_DELAY_S = 100


def check_leader_kinds() -> None:
    """Fill every leader profile's kind from Verifix, once, and report it. Never raises."""
    try:
        if not _report_pending(LEADER_KIND_FLAG):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("leader-kind-verifix-check",
                    datetime.now(timezone.utc) + timedelta(seconds=_LEADER_KIND_DELAY_S),
                    _leader_kind_job)
    except Exception as exc:
        print(f"[startup] leader Verifix check could not be scheduled: {exc}")


def _leader_kind_job() -> None:
    from app.services import leader_verifix_check
    _send_report_once(LEADER_KIND_FLAG, "leader Verifix check",
                      leader_verifix_check.send, UNPRICED_DM_CHAT)


# ── one-shot: the operator's corrections to that check ───────────────────────
# After the first report the operator named the Verifix employee of profiles
# the strict matcher could not tie (`leader_verifix_check.PINS`). This pass
# applies ONLY those, saves each kind and DMs one short confirmation. Its flag
# is derived from the pins themselves, so a pin added later re-runs it once
# with no key to remember; deleting the module (with `check_leader_kinds`) ends it.
_LEADER_KIND_PINS_DELAY_S = 100


def check_leader_kind_pins() -> None:
    """Apply the operator's Verifix name pins, once per pin set. Never raises."""
    try:
        import hashlib
        import json
        from app.services.leader_verifix_check import PINS
        digest = hashlib.sha1(json.dumps(sorted(PINS.items()), ensure_ascii=False)
                              .encode("utf-8")).hexdigest()[:10]
        flag = f"leader_kind_verifix_pins_{digest}"
        if not PINS or not _report_pending(flag):
            return
        from datetime import timedelta
        from app.scheduler import schedule_at
        schedule_at("leader-kind-verifix-pins",
                    datetime.now(timezone.utc) + timedelta(seconds=_LEADER_KIND_PINS_DELAY_S),
                    _leader_kind_pins_job, args=(flag,))
    except Exception as exc:
        print(f"[startup] leader Verifix pins could not be scheduled: {exc}")


def _leader_kind_pins_job(flag: str) -> None:
    from app.services import leader_verifix_check
    _send_report_once(flag, "leader Verifix pins",
                      leader_verifix_check.send_pins, UNPRICED_DM_CHAT)


# ── one-shot: cells that HAD PEOPLE and were never answered on the page ──────
# The operator asked, on 2026-09-10, for the cells where the verifix attendance
# upload put people in but nobody wrote a PLAN or an «Odam soni» on the
# «Zagruzka fayli» page for that cell on that date. Deliberately NOT a widening
# of `report_zagruzka_gaps_xlsx`: that one asks its cell questions of the cells
# that FILED OJIDANIYA, so a cell where twelve people stood all shift and
# nothing was filed is invisible to it — and that is the commonest shape of this
# fault. Same window as the reports beside it, so all three files describe one
# week, and the same floor: before `zagruzka_source.ZAGRUZKA_FROM` the
# production page was not the source of either input.
# The window was re-asked on 2026-09-11 to take in the 10th, so this carries a
# SECOND key: `_send_report_once` makes a flag it has already marked «sent» a
# permanent no-op, and re-using the first one would have delivered nothing at
# all — silently, on a box that had already booted. One key per delivery.
CELL_GAPS_XLSX_FLAG = "cell_input_gaps_xlsx_2026_09_11_v1"
CELL_GAPS_FROM = date(2026, 9, 2)     # = zagruzka_source.ZAGRUZKA_FROM
CELL_GAPS_TO = date(2026, 9, 10)


def report_cell_input_gaps_xlsx() -> None:
    """The unanswered-cell register as a four-sheet workbook, DMed once.

    Flag-guarded like every other errand here: it delivers on the first boot
    after its own deploy and never again, and a failed delivery is retried on
    the next boot and then abandoned rather than re-fired forever. Changing what
    it reports — a different window, a different chat, a different shape — needs
    a NEW flag key, or the old "already ran" mark makes the new version a no-op
    on every box that has booted since.

    Nothing is stored: `cell_input_gaps.collect` counts the people straight off
    the attendance rows and reads both загрузка inputs from the functions the
    page itself divides by, so a number typed after this lands makes the file
    stale, never wrong about the day it was taken.
    """
    from app.services import cell_input_gaps
    _send_report_once(CELL_GAPS_XLSX_FLAG, "cell input gaps XLSX",
                      cell_input_gaps.send_xlsx, UNPRICED_DM_CHAT,
                      CELL_GAPS_FROM, CELL_GAPS_TO)


# ── One-off: the «Ta'lim» lesson notification, shown to the operator ─────────
# 2026-09-11: the operator asked to RECEIVE, once, the notification the only
# lesson on /education sends its audience — the same card, in their own
# language, with the same «Darsni ochish» button onto the lesson. It is a DM to
# the operator's own chat and nothing more: no bell row (those are addressed to
# a PROFILE, and this chat is an account), and the lesson's audience, targets
# and watch register are untouched, so nobody else hears anything.
EDU_LESSON_DM_FLAG = "education_lesson_dm_2026_09_11_v1"


def _send_education_lesson(db, chat: int, *_window) -> int:
    """The DM a reader of the lesson receives, rendered for ``chat`` exactly as
    `notify_profile` renders it for one holder — minus the bell row.

    «The only lesson» is checked, never assumed: the lessons a reader can see
    are the ones not archived, and anything but exactly one of them means the
    lesson the operator meant cannot be named from here. That is SAID in the
    chat rather than guessed at — a card about the wrong lesson is worse than a
    line explaining why none came — and the errand then ends (0 messages), so
    no retry repeats the line on the next boot.
    """
    from app.models import EducationLesson
    from app.routers.education import lesson_notice
    from app.routers.staff import _get_user_lang, _mk_notif, _mk_notif_tg
    from app.telegram_bot import bot, send_tg_notification

    live = (db.query(EducationLesson)
            .filter(EducationLesson.archived.is_(False))
            .order_by(EducationLesson.id).all())
    if len(live) != 1:
        bot.send_message(chat, (
            f"Ta'lim: faol video darslar {len(live)} ta — bittasi kutilgan "
            f"edi, shuning uchun xabarnoma yuborilmadi."))
        return 0

    lesson = live[0]
    params, markup_fn, rich_fn = lesson_notice(lesson)
    lang = _get_user_lang(db, chat)
    title, body = _mk_notif("education_lesson_new", params, lang)
    html = _mk_notif_tg("education_lesson_new", params, lang)
    if not send_tg_notification(chat, title, body, html=html,
                                markup=markup_fn(lang), rich=rich_fn(lang)):
        raise RuntimeError(f"Telegram refused the DM about lesson {lesson.id}")
    print(f"[startup] education lesson DM: lesson {lesson.id} "
          f"«{lesson.title}» ({lang})")
    return 1


def notify_operator_education_lesson() -> None:
    """The «Ta'lim» lesson notification, DMed to the operator once.

    Flag-guarded like every other errand here: first boot after its own deploy,
    never again; a failed delivery is retried on the next boot and then
    abandoned. Sending it again — or about another lesson — needs a NEW flag
    key, or the old "already ran" mark makes it a no-op on every box that has
    booted since.
    """
    _send_report_once(EDU_LESSON_DM_FLAG, "education lesson DM",
                      _send_education_lesson, UNPRICED_DM_CHAT)


LATIN_CODES_FLAG = "latin_twin_codes_2026_09_11_v1"
_LATIN_LOG_CAP = 20   # conversions named in the «Jurnal» row; the rest are counted


def latin_twin_codes() -> None:
    """2026-09-11 (the operator's call): every stored code spelled with CYRILLIC
    twins is rewritten in LATIN — the stored half of `services/latin_code.py`,
    whose write doors keep every new code Latin from this deploy on.

    Found on the Sep-3 copy of production: three of Suvonov Elshod OF's catalog
    lines («торт радуга круглый», F00000094) carried Команда «А1432 · А1435 ·
    А1436» with a Cyrillic А. The SAP file writes those work centres in Latin and
    the catalog↔file join is a plain string comparison, so the three lines never
    read the ПЛАН/ФАКТ the file holds for them (22 days each in that copy) — 0 on
    the Positions table and 0 trudoyomkost. Nothing else held a Cyrillic code
    then; whatever the live box holds is what this converts, and it says so.

    Four registers, each moved the way its own editor would move it:

    * CATALOG LINES go through the catalog editor's own identity carry
      (`_catalog_snapshot` → `_carry_manual_quantities`), one unit at a time, so
      a ПЛАН/ФАКТ somebody TYPED on such a line follows it onto the Latin key
      exactly as if an admin had retyped the Команда by hand. The SAP snapshot
      is already stored under the Latin key — the file wrote it there, which is
      the whole bug — so the line reads it the moment it is renamed.
      `_rejoin_lines` runs only for a pair the file has NO row for: it walks
      every stored date, and a boot is no place to spend that restating rows
      that are already there.
    * CELLS — `sap_code` is a plain rename; nothing is keyed by it.
    * The WORK-CENTRE REGISTER and the typed «BUGUNGI FAKT» PINS are unique per
      unit (and per date). A row whose Latin twin already exists is LEFT as it
      is and named in the log: two numbers for one work centre on one day is a
      decision for a person, not a merge this can guess.

    Nothing is deleted. The flag is set in the SAME commit as the renames, so a
    failure before it leaves everything as it was and the next boot tries again.
    Changing what this converts needs a NEW flag key, or the old "already ran"
    mark makes it a no-op on every box that has booted once.
    """
    from collections import Counter

    from sqlalchemy import or_

    from app.models import Cell, PPDaily, PPProduct, PPWorkCenter, PPWorkCenterDaily
    from app.services import action_log
    from app.services.latin_code import CYRILLIC_SQL, latin_code

    def cyr(col):
        # Any Cyrillic letter at all: a superset of what latin_code converts,
        # there only to keep the scan off rows that cannot qualify.
        return col.op("~")(CYRILLIC_SQL)

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LATIN_CODES_FLAG).first():
            return
        # The router imports half the application; it is reached for only once
        # the flag says this has not run.
        from app.routers.production import (
            _carry_manual_quantities, _catalog_snapshot, _rejoin_lines, _sap_pairs)

        moved: list[str] = []   # what was rewritten, «old → new»
        left: list[str] = []    # what could not be, and why

        # ── cells ────────────────────────────────────────────────────────────
        n_cells = 0
        for c in db.query(Cell).filter(Cell.sap_code.isnot(None),
                                       cyr(Cell.sap_code)).all():
            new = latin_code(c.sap_code)
            if new != c.sap_code:
                moved.append(f"cell {c.verifix_code}: {c.sap_code} → {new}")
                c.sap_code = new
                n_cells += 1

        # ── the work-centre register: one code per unit ─────────────────────
        n_wcs = 0
        wcs = [(w, latin_code(w.code)) for w in
               db.query(PPWorkCenter).filter(cyr(PPWorkCenter.code)).all()]
        wcs = [(w, new) for w, new in wcs if new != w.code]
        if wcs:
            taken = {tuple(r) for r in db.query(PPWorkCenter.manager_id,
                                                PPWorkCenter.code).all()}
            for w, new in wcs:
                if (w.manager_id, new) in taken:
                    left.append(f"work centre {w.code} (unit {w.manager_id}): "
                                f"{new} is already registered")
                    continue
                taken.add((w.manager_id, new))
                moved.append(f"work centre {w.code} → {new} (unit {w.manager_id})")
                w.code = new
                n_wcs += 1

        # ── typed «Bugungi fakt» pins: one per unit, date and work centre ────
        pins = [(p, latin_code(p.work_center)) for p in
                db.query(PPWorkCenterDaily).filter(
                    cyr(PPWorkCenterDaily.work_center)).all()]
        pins = [(p, new) for p, new in pins if new != p.work_center]
        pins_moved, pins_left = Counter(), Counter()
        if pins:
            taken = {tuple(r) for r in db.query(
                PPWorkCenterDaily.manager_id, PPWorkCenterDaily.date,
                PPWorkCenterDaily.work_center,
            ).filter(
                PPWorkCenterDaily.manager_id.in_({p.manager_id for p, _n in pins}),
                PPWorkCenterDaily.work_center.in_({n for _p, n in pins}),
            ).all()}
            for p, new in pins:
                key = (p.manager_id, p.date, new)
                if key in taken:
                    pins_left[(p.manager_id, p.work_center, new)] += 1
                    continue
                taken.add(key)
                pins_moved[(p.manager_id, p.work_center, new)] += 1
                p.work_center = new
        moved += [f"«Bugungi fakt» {old} → {new} (unit {m}): {n} day(s)"
                  for (m, old, new), n in pins_moved.items()]
        left += [f"«Bugungi fakt» {old} (unit {m}): {n} day(s) where {new} was "
                 f"typed as well" for (m, old, new), n in pins_left.items()]
        n_pins = sum(pins_moved.values())

        # ── catalog lines: the catalog editor's identity carry, per unit ────
        by_unit: dict[int, list] = defaultdict(list)
        for p in db.query(PPProduct).filter(
                or_(cyr(PPProduct.sap_code), cyr(PPProduct.work_center))).all():
            ns, nw = latin_code(p.sap_code), latin_code(p.work_center)
            if (ns, nw) != (p.sap_code, p.work_center):
                by_unit[p.manager_id].append((p, ns, nw))
        n_lines = carried = 0
        gaps: dict[int, set] = {}
        for mid, items in by_unit.items():
            before = _catalog_snapshot(db, mid)   # read BEFORE this unit moves
            for p, ns, nw in items:
                moved.append(f"line #{p.id} (unit {mid}): {p.sap_code} · "
                             f"{p.work_center} → {ns} · {nw}")
                p.sap_code, p.work_center = ns, nw
            edited = {p.id: p for p, _s, _w in items}
            after = [({**d, "sap_code": edited[d["id"]].sap_code,
                       "work_center": edited[d["id"]].work_center}
                      if d["id"] in edited else d) for d in before]
            carried += _carry_manual_quantities(db, mid, before, after)
            n_lines += len(items)
            gap = {pair for pair in _sap_pairs(edited.values())
                   if not db.query(PPDaily.id).filter(
                       PPDaily.manager_id == mid, PPDaily.sap_code == pair[0],
                       PPDaily.work_center == pair[1]).first()}
            if gap:
                gaps[mid] = gap

        db.add(AppSetting(key=LATIN_CODES_FLAG, value="1"))
        db.commit()

        filled = 0
        for mid, pairs in gaps.items():
            try:
                filled += _rejoin_lines(db, mid, pairs)["rows"]
            except Exception as exc:
                db.rollback()
                left.append(f"unit {mid}: SAP re-join failed ({exc}) — re-saving "
                            f"one of its lines fills it")

        summary = (f"{n_lines} catalog line(s), {n_cells} cell(s), {n_wcs} work "
                   f"centre(s), {n_pins} typed pin(s) rewritten in Latin; "
                   f"{carried} typed value(s) carried, {filled} SAP row(s) joined")
        print(f"[startup] latin twin codes: {summary}"
              + (" | " + "; ".join(moved) if moved else "")
              + (" | LEFT: " + "; ".join(left) if left else ""))
        if moved or left:
            named = moved[:_LATIN_LOG_CAP]
            if len(moved) > len(named):
                named.append(f"… +{len(moved) - len(named)}")
            action_log.record_system(
                "shopfloor", "production.codes_latinised",
                target_kind="catalog", target_name="codes",
                details=[("rows", n_lines or None), ("cells", n_cells or None),
                         ("work_centers", n_wcs or None), ("pins", n_pins or None),
                         ("carried_values", carried or None),
                         ("filled_rows", filled or None),
                         ("note", "; ".join(named) or None),
                         ("left", "; ".join(left[:_LATIN_LOG_CAP]) or None)],
                reason=("Operator directive: a code is stored in Latin letters; "
                        "its Cyrillic twins (А В Е К М Н О Р С Т Х) were rewritten"),
            )
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] latin twin codes skipped: {exc}")
    finally:
        db.close()


# ── Work-centre GROUPS (services/wc_group.py) ────────────────────────────────

CELL_GROUPS_AUTOLETTER_FLAG = "cell_groups_autoletter_2026_09_14_v1"


def add_wc_groups() -> None:
    """2026-09-14: a work centre's GROUP — one Latin letter on the cell, on the
    catalog line and on the typed «Bugungi fakt» pin (services/wc_group.py).

    Pure DDL, idempotent, no flag: `create_all` never ALTERs an existing table.
    Three nullable columns, so every existing row reads «no group», which is
    exactly what every row meant until now — nothing moves until a letter is
    set.

    The pin table's unique key WIDENS from (unit, date, work centre) to
    (unit, date, work centre, group), and it has to be an EXPRESSION index over
    COALESCE(wc_group, ''): Postgres treats NULLs as DISTINCT inside a unique
    key, so a plain four-column constraint would accept two whole-centre pins
    for one day. The index keeps the old constraint's name, so the constraint is
    dropped first — both in ONE transaction, so a failure leaves the old
    constraint standing. On a fresh box `create_all` has built the index
    already and the DROP is a no-op (an index is not a constraint).

    Placed right after `add_cell_shift_times` in both entrypoints: nothing
    earlier selects these models.
    """
    db = SessionLocal()
    try:
        for stmt in (
            "ALTER TABLE cells ADD COLUMN IF NOT EXISTS wc_group VARCHAR(1)",
            "ALTER TABLE pp_products ADD COLUMN IF NOT EXISTS wc_group VARCHAR(1)",
            "ALTER TABLE pp_work_center_daily ADD COLUMN IF NOT EXISTS wc_group VARCHAR(1)",
            "ALTER TABLE pp_work_center_daily DROP CONSTRAINT IF EXISTS uq_pp_wc_daily_key",
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_pp_wc_daily_key ON pp_work_center_daily "
            "(manager_id, date, work_center, COALESCE(wc_group, ''))",
        ):
            db.execute(text(stmt))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] wc_group migration skipped: {exc}")
    finally:
        db.close()


def letter_shared_cells() -> None:
    """2026-09-14 (the operator's call): letter the cells that share a work
    centre inside one unit — A, B, C … in verifix-code order — then put the
    register rule's backstop index on `cells`.

    Only a (unit, SAP code) carried by TWO OR MORE cells is lettered, and only
    when NONE of them carries a letter yet: a cell alone at its work centre
    stays unlettered (it has nobody to be told apart from), and a work centre an
    admin has already begun lettering by hand is theirs — it is left and named.
    Codes are compared the way `wc_group` compares them (whitespace stripped,
    upper-cased).

    Config only. No pin, catalog line or quantity is touched and no catalog line
    gets a group, so every lettered cell keeps exactly the even share of the
    minutes it reads today, and the typed headcount stays the whole-centre pin
    split evenly until somebody types it per group (wc_group.share). It moves
    no number by itself.

    The flag is set in the SAME commit as the letters, so a failure leaves
    everything as it was and the next boot tries again. Changing what this
    letters needs a NEW flag key, or the old "already ran" mark makes the change
    a no-op on every box that has booted once.

    The index (`uq_cells_wc_group`: partial, unique over unit + normalised code +
    letter) is created on every boot IF NOT EXISTS, whether or not the one-shot
    ran; a failure — an admin-made duplicate — is printed, never raised. The
    register refuses a duplicate on write (wc_group.check_cell); the index is
    only the backstop.
    """
    from app.models import Cell
    from app.services import action_log
    from app.services.cell_lookup import norm_code
    from app.services.wc_group import LETTERS

    db = SessionLocal()
    try:
        if not db.query(AppSetting).filter_by(key=CELL_GROUPS_AUTOLETTER_FLAG).first():
            names = {m.id: m.name for m in db.query(Manager.id, Manager.name).all()}
            by_wc: dict = defaultdict(list)
            for c in (db.query(Cell)
                      .filter(Cell.manager_id.isnot(None), Cell.sap_code.isnot(None))
                      .order_by(Cell.verifix_code, Cell.id).all()):
                code = norm_code(c.sap_code)
                if code:
                    by_wc[(int(c.manager_id), code)].append(c)
            lettered: list[str] = []
            left: list[str] = []
            n_cells = 0
            for (mid, code), cs in sorted(
                    by_wc.items(), key=lambda kv: ((names.get(kv[0][0]) or ""), kv[0][1])):
                if len(cs) < 2:
                    continue
                who = names.get(mid) or f"#{mid}"
                if any(c.wc_group for c in cs):
                    left.append(f"{who} · {code}: already lettered by hand — "
                                + ", ".join(f"{c.verifix_code}={c.wc_group or '—'}" for c in cs))
                    continue
                if len(cs) > len(LETTERS):
                    left.append(f"{who} · {code}: {len(cs)} cells, more than there are letters")
                    continue
                for letter, c in zip(LETTERS, cs):
                    c.wc_group = letter
                n_cells += len(cs)
                lettered.append(f"{who} · {code}: "
                                + ", ".join(f"{c.verifix_code}={c.wc_group}" for c in cs))
            db.add(AppSetting(key=CELL_GROUPS_AUTOLETTER_FLAG,
                              value=datetime.now(timezone.utc).isoformat()))
            db.commit()
            for line in lettered:
                print(f"[startup] wc groups lettered: {line}")
            for line in left:
                print(f"[startup] wc groups NOT lettered: {line}")
            print(f"[startup] wc groups: lettered {n_cells} cell(s) in "
                  f"{len(lettered)} shared work centre(s); {len(left)} left alone")
            note = "; ".join(lettered)
            action_log.record_system(
                "org", "org.cell_groups_lettered",
                target_kind="cell", target_name="wc_group",
                details=[("count", n_cells), ("work_center", len(lettered)),
                         ("skipped", len(left) or None),
                         ("note", (note[:900] + "…") if len(note) > 900 else (note or None))],
            )
    except Exception as exc:
        db.rollback()
        print(f"[startup] wc group lettering skipped: {exc}")
    finally:
        db.close()

    db = SessionLocal()
    try:
        db.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_cells_wc_group ON cells "
            "(manager_id, upper(regexp_replace(sap_code, '\\s', '', 'g')), wc_group) "
            "WHERE wc_group IS NOT NULL AND sap_code IS NOT NULL AND manager_id IS NOT NULL"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] uq_cells_wc_group index NOT created: {exc}")
    finally:
        db.close()


def report_wc_groups() -> None:
    """Boot self-check for work-centre groups, printed with the deploy output.

    Four things the writers refuse but a race, an import from before this
    shipped or a hand edit could still leave behind — each one named, because
    this repo has no test suite and a push to `main` is a deploy. A (work
    centre, SKU) whose lines carry DIFFERENT letters was a fifth until
    2026-09-18 and is now an ordinary catalog: two operations of one position
    may be performed by two cells (services/wc_group.py):

    * a cell whose stored SAP code is not in the normal form
      (`cell_lookup.norm_code`) — every group reader matches the normal form,
      but a plain string join elsewhere does not;

    * a (unit, SAP code) shared by several cells where one carries no letter or
      two carry the same one (the register rule);
    * active catalog lines naming a letter no cell of their unit carries at that
      work centre — their minutes are shared evenly, not given to a cell;
    * active ungrouped lines at a work centre whose cells ARE lettered — shared
      evenly too, which is the honest default and worth knowing about.

    It reports and changes nothing.
    """
    from app.models import Cell, PPProduct
    from app.services import wc_group
    from app.services.cell_lookup import norm_code

    db = SessionLocal()
    try:
        names = {m.id: m.name for m in db.query(Manager.id, Manager.name).all()}
        cells = db.query(Cell).filter(Cell.manager_id.isnot(None)).all()
        lines_out: list[str] = []
        # Unit-less cells too: the spelling is a fact about the code, and a cell
        # rejoining a unit brings it with it.
        for c in (db.query(Cell).filter(Cell.sap_code.isnot(None))
                  .order_by(Cell.verifix_code).all()):
            if c.sap_code != norm_code(c.sap_code):
                who = (names.get(c.manager_id) or f"#{c.manager_id}") if c.manager_id else "no unit"
                lines_out.append(f"{who} · cell {c.verifix_code}: SAP code stored as "
                                 f"{c.sap_code!r}, matched as {norm_code(c.sap_code)}")
        for cf in wc_group.cell_conflicts(cells):
            who = names.get(cf["manager_id"]) or f"#{cf['manager_id']}"
            if cf["unlettered"]:
                lines_out.append(f"{who} · {cf['sap_code']}: cells {', '.join(cf['unlettered'])} "
                                 f"carry no group beside {', '.join(cf['cells'])}")
            for g, codes in cf["duplicates"].items():
                lines_out.append(f"{who} · {cf['sap_code']}: group {g} on {', '.join(codes)}")
        letters: dict = defaultdict(set)
        for c in cells:
            if c.wc_group and c.sap_code:
                letters[(int(c.manager_id), norm_code(c.sap_code))].add(c.wc_group)
        by_unit: dict = defaultdict(list)
        for p in db.query(PPProduct).all():
            by_unit[int(p.manager_id)].append(p)
        n_grouped_lines = 0
        for mid, ls in sorted(by_unit.items()):
            who = names.get(mid) or f"#{mid}"
            orphan: dict = defaultdict(int)
            ungrouped: dict = defaultdict(int)
            for p in ls:
                if p.wc_group:
                    n_grouped_lines += 1
                if not p.active:
                    continue
                have = letters.get((mid, norm_code(p.work_center)), set())
                if p.wc_group and p.wc_group not in have:
                    orphan[(p.work_center, p.wc_group)] += 1
                elif not p.wc_group and have:
                    ungrouped[p.work_center] += 1
            for (wc, g), n in sorted(orphan.items()):
                lines_out.append(f"{who} · {wc}: {n} line(s) name group {g}, which no cell carries")
            for wc, n in sorted(ungrouped.items()):
                lines_out.append(f"{who} · {wc}: {n} active line(s) carry no group — shared evenly")
        n_lettered = sum(1 for c in cells if c.wc_group)
        print(f"[startup] wc groups self-check: {n_lettered} lettered cell(s), "
              f"{n_grouped_lines} grouped catalog line(s), {len(lines_out)} note(s)")
        for line in lines_out[:200]:
            print(f"[startup] wc groups: {line}")
        if len(lines_out) > 200:
            print(f"[startup] wc groups: … and {len(lines_out) - 200} more")
    except Exception as exc:
        print(f"[startup] wc groups self-check failed: {exc}")
    finally:
        db.close()


# ── one-shot: the 19 September 2026 leader-checklist rules ──────────────────
# The operator rewrote the checklist's AI criteria and the leaders' own
# instructions (agreed task by task, 14—18 Sep) and asked for them to start on
# shift 1's day of 19 Sep and shift 2's night of 19—20 Sep.
#
# TWO passes and TWO flags, because they are two deliveries at two instants and
# "shift 1 is done" must never read as "this is done" — the `shared_work_centers`
# precedent. Each fires while its own shift is NOT running, so no leader is ever
# re-judged in the middle of a checklist they are still filling.
#
# The flag is written LAST, after the writes, and not in one transaction with
# them: the chain setters in `leader_tasks` each commit for themselves, so this
# pass cannot be atomic. Every write is idempotent instead, so a pass that dies
# half-way is simply re-run whole by the next boot. Changing what either pass
# writes needs a NEW flag key, or the old "already ran" mark makes the change a
# no-op on every box that has booted once.
LEADER_RULES_FLAGS = {1: "leader_rules_2026_09_19_shift1_v1",
                      2: "leader_rules_2026_09_19_shift2_v1"}
#: The GLOBAL baseline, written by whichever per-unit pass finishes LAST — never
#: before them, or a unit not yet processed would resolve to the new text in the
#: middle of its own shift. Its own key, because it is its own delivery.
LEADER_RULES_GLOBAL_FLAG = "leader_rules_2026_09_19_global_v1"
#: Tashkent wall clock. Each sits in its shift's own gap — shift 1 works
#: 07:00—20:00, shift 2 works 17:00—09:00 — so the pass lands before the shift
#: it changes opens, never inside it.
LEADER_RULES_DUE = {1: (2026, 9, 19, 0, 30), 2: (2026, 9, 19, 16, 30)}


#: Publishing the INSTRUCTIONS early is a separate delivery from applying the
#: rules, so it carries its own key. The operator asked on 18 Sep for leaders to
#: be able to read the new texts and prepare before anything they are scored by
#: changes.
# v2: the first pass wrote unit descriptions only, so «Vazifalar» opening on
# «Umumiy standart» still showed the old text. A flag already marked done is
# a permanent no-op, so widening what this writes needs a NEW key.
LEADER_RULES_PREVIEW_FLAG = "leader_rules_2026_09_19_preview_v3"


def preview_leader_rules_sep19() -> None:
    """Put the new leader INSTRUCTIONS on the page now, scored by nothing.

    Runs inline at boot rather than on the two scheduled passes, and that is
    safe for exactly one reason: `description` is the one column here that
    cannot move a verdict, so writing it in the middle of a running shift
    changes nothing anybody is graded on. Every other field this feature
    touches waits for its shift's own pass.

    A shift whose real pass has ALREADY run is skipped — otherwise a box booting
    for the first time on the 20th would paste «starts on 19 September» back
    over texts that are already in force. Never raises.
    """
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_RULES_PREVIEW_FLAG).first():
            return
        from app.services import leader_rules_sep19 as rules
        done = []
        for shift in (1, 2):
            if db.query(AppSetting).filter_by(key=LEADER_RULES_FLAGS[shift]).first():
                continue
            out = rules.preview(db, shift)
            done.append(f"shift {shift}: {out['units']} unit(s), "
                        f"{out['texts']} instruction(s)")
        db.add(AppSetting(key=LEADER_RULES_PREVIEW_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        for line in done:
            print(f"[startup] leader rules 19.09 PREVIEW — {line}")
        if done:
            try:
                from app.services import action_log
                action_log.record_system(
                    "leader_config", "ltask.rules_previewed",
                    target_kind="task", target_name="checklist",
                    details=[("level", "unit"), ("note", "; ".join(done))],
                    reason=("Operator directive 18.09.2026: publish the new leader "
                            "instructions early so leaders can prepare. Descriptions "
                            "only — nothing that scores them changes until 19.09."),
                )
            except Exception:
                pass
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader rules 19.09 preview skipped: {exc}")
    finally:
        db.close()


def patch_task10_description_sep19() -> None:
    """Hotfix to apply the new Task 10 description to production."""
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key="task10_desc_patch_v1").first():
            return
        from app.models import LeaderTaskDef
        from app.services.leader_rules_sep19 import DESCRIPTIONS
        task = db.query(LeaderTaskDef).filter_by(id=10).first()
        if task:
            task.description = DESCRIPTIONS[10]
        db.add(AppSetting(key="task10_desc_patch_v1", value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print("[startup] Patched Task 10 description")
    except Exception as exc:
        db.rollback()
        print(f"[startup] Patched Task 10 description failed: {exc}")
    finally:
        db.close()


TASK11_DESC_FLAG = "task11_desc_no_screenshot_2026_11_09_v1"
TASK11_DESC = (
    "«Ish grafigi» sahifasida yacheykalaringiz ro'yxatini to'ldiring: "
    "ro'yxatdagi har bir xodim yonida «Keladi» yoki «Kelmaydi» belgilangan "
    "bo'lsin. Kim belgilagani muhim emas — ro'yxat to'liq bo'lsin."
    "\n\nBu vazifani tizim o'zi tekshiradi. Tekshiruv smena oxirida, vazifa "
    "ekranida yozilgan vaqtda o'tkaziladi; 30 daqiqa oldin eslatma keladi, "
    "natija esa tekshiruvdan so'ng darhol yuboriladi.")


def patch_task11_description_nov09() -> None:
    """2026-11-09 (the operator): task #11 has been an automatic check since
    5 Oct, yet its GLOBAL description still asked for a spreadsheet screenshot
    — every unit without a row of its own read that. The global text becomes
    the automatic one, and the unit / leader copies the 5 Oct rollout wrote
    (which still said «skrinshot … shart emas») are cleared so every level
    inherits this one text. `criteria` (the AI's) is left alone."""
    from app.models import LeaderTaskDef, LeaderTaskLeaderSetting, LeaderTaskSetting
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=TASK11_DESC_FLAG).first():
            return
        td = db.query(LeaderTaskDef).filter_by(id=11).first()
        if td:
            td.description = TASK11_DESC
        cleared = 0
        for model in (LeaderTaskSetting, LeaderTaskLeaderSetting):
            for r in db.query(model).filter(model.task_id == 11,
                                            model.description.ilike("%skrinshot%")).all():
                r.description = None
                cleared += 1
        db.add(AppSetting(key=TASK11_DESC_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] task 11 description patched; {cleared} override(s) cleared")
    except Exception as exc:
        db.rollback()
        print(f"[startup] task 11 description patch failed: {exc}")
    finally:
        db.close()


TASK10_SCROLL_FLAG = "leader_task10_scrollbar_nov16"
TASK10_SCROLL_OLD = ("- It is CLEARLY visible that the list continues below (the last row is cut "
                     "in half, or the scrollbar has not reached the end), but the continuation "
                     "is not in another screenshot.")
TASK10_SCROLL_NEW = ("- It is CLEARLY visible that the list continues below — the last visible "
                     "order row is cut in half — and the continuation is not in another screenshot.\n"
                     "- A SCROLLBAR IS NOT EVIDENCE either way: SAP draws a vertical scrollbar beside "
                     "the list even when every row fits, and its thumb need not reach the bottom. "
                     "If the last order row is shown whole and empty space (blank rows or the empty "
                     "table area) follows it, the list is complete — do not fail it because of the "
                     "scrollbar.")


def patch_task10_scrollbar_nov16() -> None:
    """2026-11-16 (the operator): task #10's SAP screenshot was failed for its
    scrollbar although the list ended on screen with empty space below — SAP
    shows a scrollbar even when every row fits. The 19 Sep FAILS line named the
    scrollbar as evidence; it is rewritten in place on every level that still
    carries it (an admin's own wording is left alone)."""
    from app.models import LeaderTaskDef, LeaderTaskLeaderSetting, LeaderTaskSetting
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=TASK10_SCROLL_FLAG).first():
            return
        n = 0
        for model, col in ((LeaderTaskDef, LeaderTaskDef.id),
                           (LeaderTaskSetting, LeaderTaskSetting.task_id),
                           (LeaderTaskLeaderSetting, LeaderTaskLeaderSetting.task_id)):
            for r in db.query(model).filter(col == 10,
                                            model.criteria.contains(TASK10_SCROLL_OLD)).all():
                r.criteria = r.criteria.replace(TASK10_SCROLL_OLD, TASK10_SCROLL_NEW)
                n += 1
        db.add(AppSetting(key=TASK10_SCROLL_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] task 10 scrollbar rule patched on {n} level(s)")
    except Exception as exc:
        db.rollback()
        print(f"[startup] task 10 scrollbar patch failed: {exc}")
    finally:
        db.close()


def rekey_sheet_eras_boot() -> None:
    """2026-11-12: re-file the stored sheet rows (Минут, Одам сони, the shift
    report, the leaders sheet) a brigadir change took from their unit
    (`name_map.SHEET_NAME_ERAS`). Idempotent. Since 2026-11-17 the Минут /
    Одам сони / shift-report rows are frozen (their sheets are disconnected),
    so this boot step is the only thing that re-files them when an era is
    added; the leaders sync still re-files its own reloads."""
    from app.services.name_map import rekey_sheet_eras
    db = SessionLocal()
    try:
        moved = rekey_sheet_eras(db)
        db.commit()
        if moved:
            print(f"[startup] sheet rows re-filed to their unit: {moved}")
    except Exception as exc:
        db.rollback()
        print(f"[startup] sheet-era re-file failed: {exc}")
    finally:
        db.close()


def heal_switched_profile_keys() -> None:
    """2026-11-10: a role switch kept the profile row but left what it owns BY
    KEY under the old role ("top-manager:360" while the row became a
    shift-manager — Adi Ro'ziyev's Verifix photo vanished that way). Each such
    row moves to the profile's current key, unless that key already holds one.
    Idempotent: a second run finds nothing. `_rekey_profile` stops new cases."""
    from app.routers.profiles import _PROFILE_KEY_REFS
    db = SessionLocal()
    try:
        moved = {}
        for table in _PROFILE_KEY_REFS:
            try:
                with db.begin_nested():  # two stale keys of one profile → skip the table, log it
                    n = db.execute(text(
                        f"UPDATE {table} x SET profile_key = rp.role || ':' || rp.id "
                        f"FROM role_profiles rp "
                        f"WHERE split_part(x.profile_key, ':', 1) <> 'supervisor' "
                        f"AND split_part(x.profile_key, ':', 2) ~ '^[0-9]+$' "
                        f"AND rp.id = split_part(x.profile_key, ':', 2)::int "
                        f"AND rp.role <> split_part(x.profile_key, ':', 1) "
                        f"AND NOT EXISTS (SELECT 1 FROM {table} y "
                        f"WHERE y.profile_key = rp.role || ':' || rp.id)")).rowcount
                if n:
                    moved[table] = n
            except Exception as exc:
                print(f"[startup] profile-key heal: {table} skipped: {exc}")
        db.commit()
        if moved:
            print(f"[startup] profile-key heal moved {moved}")
    except Exception as exc:
        db.rollback()
        print(f"[startup] profile-key heal failed: {exc}")
    finally:
        db.close()


def _rules_in_shift(shift: int, now) -> bool:
    """Is that shift working RIGHT NOW? Tashkent wall clock, the same hours
    `leader_ai.SHIFT_WINDOW` carries: shift 1 is a daytime range, shift 2
    crosses midnight."""
    hm = now.hour * 60 + now.minute
    if shift == 2:
        return hm >= 17 * 60 or hm < 9 * 60
    return 7 * 60 <= hm < 20 * 60


def _rules_run_at(shift: int, now, due_table=None):
    """When this shift's pass should fire, given the clock at boot.

    `due_table` is the shift → (y, m, d, H, M) map of the pass being armed;
    None is the 19 Sep one, so its callers are unchanged.

    Three cases, and the middle one is the whole point. Before the agreed
    instant: at it. After it, with the shift NOT running: in a minute — a boot
    that came up late must not lose the pass to APScheduler's 300-second
    misfire grace, which drops a fire time already in the past and leaves the
    flag unset forever with nothing on screen saying so. After it, with the
    shift RUNNING: at the first minute AFTER that shift closes, so the day
    already being filed is judged by the rules it started under and the NEXT one
    gets the new texts. Late is the acceptable failure here; mid-shift is not.
    """
    from datetime import timedelta
    y, mo, d, h, mi = (due_table or LEADER_RULES_DUE)[shift]
    due = now.replace(year=y, month=mo, day=d, hour=h, minute=mi,
                      second=0, microsecond=0)
    if now < due:
        return due
    if not _rules_in_shift(shift, now):
        return now + timedelta(minutes=1)
    # The shift is running, so wait for the NEXT day's own instant rather than
    # for the shift's closing hour. One minute after the close is still the
    # wrong moment: `leader_close._sweep` runs every five minutes and closes
    # that day's last tasks ON the hour, then hands them to the AI — so a pass
    # landing at 20:01 would rewrite the criteria while the day filed under the
    # old ones was still being judged, and one leader-day would be graded by two
    # rulebooks. 00:30 / 16:30 the following day sits well clear of both the
    # close and the drain, which is the whole reason those two hours were picked.
    nxt = due
    while nxt <= now or _rules_in_shift(shift, nxt):
        nxt += timedelta(days=1)
    return nxt


def add_leader_auto_checks() -> None:
    """2026-09-20: the schema behind automatic checklist tasks.

    Two things `create_all` cannot do on its own — it never ALTERs an existing
    table, and it does not build the expression index the ledger needs:

    * `leader_task_defs.auto_check` — WHICH check decides a task, NULL for the
      ordinary ones.
    * `leader_auto_checks`, and its `COALESCE(cell_id, 0)` unique index. A plain
      four-column constraint would NOT hold: Postgres treats NULLs as DISTINCT
      inside a unique key, so a cell-less leader-day could take two rows for one
      task and the pass would stop being idempotent. Same shape and same reason
      as `uq_ltask_day`.

    **Every statement runs in its OWN transaction, and the ALTER runs first and
    alone.** One shared transaction with one `except` is how a failure in the
    last statement silently rolls back the first: the column would be missing,
    the migration would print «skipped» into a log this platform has no shell to
    read, and every ORM read of `LeaderTaskDef` would then raise — which on this
    model means the bot's `/tasks`, the checklist config and all three sweeps.

    It also VERIFIES afterwards and says so out loud. A migration that cannot
    prove it worked is a migration nobody can tell has not.
    """
    ok = _run_ddl([
        # First, alone, and with a lock timeout: ADD COLUMN takes an ACCESS
        # EXCLUSIVE lock, so a single long-running reader can block it — and a
        # block that ends in an exception is indistinguishable from a broken
        # statement unless it is isolated like this.
        "SET LOCAL lock_timeout = '15s'",
        "ALTER TABLE leader_task_defs ADD COLUMN IF NOT EXISTS auto_check VARCHAR(24)",
    ])
    _run_ddl(["""
        CREATE TABLE IF NOT EXISTS leader_auto_checks (
            id          SERIAL PRIMARY KEY,
            leader_id   INTEGER NOT NULL REFERENCES role_profiles(id),
            date        VARCHAR(10) NOT NULL,
            cell_id     INTEGER REFERENCES cells(id),
            task_id     INTEGER NOT NULL,
            manager_id  INTEGER NOT NULL,
            "check"     VARCHAR(24) NOT NULL,
            due_at      TIMESTAMPTZ,
            warned_at   TIMESTAMPTZ,
            checked_at  TIMESTAMPTZ,
            outcome     VARCHAR(12),
            code        VARCHAR(32),
            facts       JSONB,
            entry_id    INTEGER
        )"""])
    for stmt in (
        # 2026-09-30: every surface printing an auto task's reason reads its
        # result by ENTRY (`leader_auto.results_for`) — the register included.
        "CREATE INDEX IF NOT EXISTS ix_ltask_auto_entry ON leader_auto_checks (entry_id)",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_ltask_auto ON "
        "leader_auto_checks (leader_id, date, COALESCE(cell_id, 0), task_id)",
    ):
        _run_ddl([stmt])

    present = _has_auto_check()
    if present:
        print("[startup] leader_task_defs.auto_check: present")
        return
    # Not present, so every ORM read of LeaderTaskDef is about to raise. One
    # retry without the lock timeout, then say so where somebody will see it —
    # this platform has no shell, so a log line is not a warning.
    print("[startup] leader_task_defs.auto_check MISSING after migration "
          f"(first attempt ok={ok}) — retrying")
    _run_ddl(["ALTER TABLE leader_task_defs ADD COLUMN IF NOT EXISTS auto_check VARCHAR(24)"])
    if _has_auto_check():
        print("[startup] leader_task_defs.auto_check: present after retry")
        return
    _dm_admins_plain(
        "\U0001F6D1 <b>leader_task_defs.auto_check qo'shilmadi</b>\n"
        "Avtomatik tekshiruvlar sxemasi o'rnatilmadi — chek-list vazifalari "
        "o'qilmaydi. Keyingi deploy takrorlaydi.")


def _has_auto_check() -> bool:
    """Does the column actually exist? Asked of the catalog, not of our hopes."""
    db = SessionLocal()
    try:
        return bool(db.execute(text(
            "SELECT 1 FROM information_schema.columns "
            "WHERE table_name = 'leader_task_defs' AND column_name = 'auto_check'"
        )).first())
    except Exception:
        return False
    finally:
        db.close()


def _run_ddl(statements: list[str]) -> bool:
    """Run one small group of DDL in its own transaction. Never raises."""
    db = SessionLocal()
    try:
        for stmt in statements:
            db.execute(text(stmt))
        db.commit()
        return True
    except Exception as exc:
        db.rollback()
        print(f"[startup] DDL skipped ({str(exc)[:160]}): {statements[0][:60]}…")
        return False
    finally:
        db.close()


def _dm_admins_plain(html_text: str, open=None) -> None:
    """Say something to every admin. Used where a failure would otherwise be
    invisible — the same door `report_leader_deadline_rules` uses.

    `open` = (label, path): ONE plain button under the message that opens that
    page of the platform. A tag or a button Telegram refuses falls back to the
    bare text — a report must not be lost to its own formatting."""
    import html
    import re
    try:
        from telebot import types
        from app.config import settings as cfg
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        kb = None
        if open:
            kb = types.InlineKeyboardMarkup()
            kb.add(types.InlineKeyboardButton(
                open[0], web_app=types.WebAppInfo(url=f"{cfg.webapp_url.rstrip('/')}{open[1]}")))
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, html_text, parse_mode="HTML", reply_markup=kb)
            except Exception:
                try:
                    bot.send_message(chat_id, html.unescape(re.sub(r"<[^>]+>", "", html_text)))
                except Exception:
                    pass
    except Exception as exc:
        print(f"[startup] admin alert not delivered: {exc}")


# ── The admin-report CARD (docs/notifications-and-telegram.md, «Admin reports») ─
# Every one-shot that tells the admins «done / needs you / failed» sends this
# one card through `_dm_report`: a title that names the subject, ONE italic
# line saying what happened, labelled rows (an empty value drops its row, a
# list becomes bullets), the thing to do in a quote, and a button to the page
# where it is done. Values are escaped HERE, never by the caller.
_REPORT_TONE = {                       # tone → (icon, status when none is given)
    "ok": ("✅", "Bajarildi"),
    "warn": ("⚠️", "Hech narsa o'zgarmadi — qo'lda kerak"),
    "fail": ("🛑", "Bajarilmadi — keyingi ishga tushirishda qayta uriniladi"),
    "pause": ("⏸", "To'xtatildi"),
}
_REPORT_PERMS = ("Shaxsiy vakolatlar", "/panel/permissions")
_REPORT_IDLE_OWNERS = ("Kutish mas'ullari", "/panel/idleowners")


def _report_who(prof) -> str:
    """«Davron Kulmurodov · Mehmon» — the profile as a person reads it."""
    from app.telegram_bot import _ROLE_LABELS
    return f"{prof.name} · {_ROLE_LABELS['uz'].get(prof.role, prof.role)}"


def _report_open(prof) -> tuple:
    return ("Profilni ochish", f"/profile/{prof.role}/{prof.id}")


def _report_text(tone: str, title: str, status=None, rows=(), notes=(), error=None) -> str:
    import html
    e = lambda v: html.escape(str(v), quote=False)        # noqa: E731
    icon, default = _REPORT_TONE[tone]
    out = [f"{icon} <b>{e(title)}</b>", f"<i>{e(status or default)}</i>"]
    body = []
    for ic, label, value in rows:
        if isinstance(value, (list, tuple, set)):
            value = [v for v in value if v]
            if value:
                body.append(f"{ic} {e(label)}:\n" + "\n".join(f"   • {e(v)}" for v in value))
        elif value:
            body.append(f"{ic} {e(label)} — <b>{e(value)}</b>")
    if body:
        out += ["", *body]
    if notes:
        out += ["", "<blockquote>" + "\n".join(f"{ic} {e(t)}" for ic, t in notes) + "</blockquote>"]
    if error is not None:
        out += ["", f"<pre>{e(str(error)[:600])}</pre>"]
    return "\n".join(out)


def _dm_report(tone: str, title: str, *, open=None, **parts) -> None:
    _dm_admins_plain(_report_text(tone, title, **parts), open=open)


def report_auto_schema() -> None:
    """Say ONCE, out loud, whether the automatic-check schema is really there.

    A one-shot rather than a boot-every-time report, because it exists to answer
    a single question that could not be answered any other way: this platform
    has no shell and no way to read production's catalog, so «the migration
    printed skipped» and «the migration worked» look identical from outside.
    The 05:19 deploy on 20 Sep DMed a catalog failure for exactly this column —
    from a boot whose DDL still ran AFTER the report that read it — and nothing
    available from here could tell a stale alarm from a live one.

    Flag-guarded, so it is one message and not noise on every deploy. Changing
    what it reports needs a NEW flag key.
    """
    flag = "auto_schema_report_2026_09_20_v1"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        col = _has_auto_check()
        tbl = bool(db.execute(text(
            "SELECT 1 FROM information_schema.tables "
            "WHERE table_name = 'leader_auto_checks'")).first())
        db.add(AppSetting(key=flag, value=f"col={col} tbl={tbl}"))
        db.commit()
    except Exception as exc:
        print(f"[startup] auto-schema report skipped: {exc}")
        return
    finally:
        db.close()
    mark = "\u2705" if (col and tbl) else "\U0001F6D1"
    _dm_admins_plain(
        f"{mark} <b>Avtomatik tekshiruv sxemasi</b>\n"
        f"leader_task_defs.auto_check: {'bor' if col else 'YO`Q'}\n"
        f"leader_auto_checks jadvali: {'bor' if tbl else 'YO`Q'}\n"
        + ("Hammasi joyida — 20.09 tekshiruvlari ishlaydi."
           if (col and tbl) else
           "Sxema to'liq emas — chek-list o'qilmaydi, zudlik bilan tekshiring."))


# ── 20 September 2026: tasks 1, 8 and 9 become AUTOMATIC ────────────────────
#
# TWO flags, for the reason the 19 Sep passes have two: they are two
# deliveries, and «shift 1 is switched» must never read as «this is done».
# Changing what either writes needs a NEW flag key — an old "already ran" mark
# makes a rewritten pass a no-op on every box that has booted once.
LEADER_AUTO_FLAGS = {1: "leader_auto_2026_09_20_shift1_v1",
                     2: "leader_auto_2026_09_20_shift2_v1"}
# Shift 1's day of the 20th, and shift 2's night of the 20th→21st. Each sits in
# its own shift's GAP: 06:45 is before shift 1 opens at 07:00, and 16:30 is
# after the night of the 19th→20th has closed (09:00) and before the night of
# the 20th→21st opens (17:00).
LEADER_AUTO_DUE = {1: (2026, 9, 20, 6, 45), 2: (2026, 9, 20, 16, 30)}


def _auto_run_at(shift: int, now):
    """When this shift's switch should fire — the `_rules_run_at` rule, on this
    pass's own instants. Before it, at it; after it with the shift idle, in a
    minute; after it with the shift RUNNING, at the next day's instant, so a
    checklist already being filled is never re-configured underneath it."""
    from datetime import timedelta
    due = now.replace(year=LEADER_AUTO_DUE[shift][0],
                      month=LEADER_AUTO_DUE[shift][1],
                      day=LEADER_AUTO_DUE[shift][2],
                      hour=LEADER_AUTO_DUE[shift][3],
                      minute=LEADER_AUTO_DUE[shift][4],
                      second=0, microsecond=0)
    if now < due:
        return due
    if not _rules_in_shift(shift, now):
        return now + timedelta(minutes=1)
    # ONE deliberate exception to the never-mid-shift rule, and only until the
    # first warning of the day has gone out.
    #
    # That rule exists because a criteria edit RE-JUDGES a checklist already
    # being filled. This pass judges nothing: a task the leader has already
    # answered keeps its entry untouched (`leader_auto._settle` records it
    # `already_filed` and writes nothing), so nobody can lose a point they had
    # earned. What a late switch costs is a leader who was about to photograph
    # #1 finding it decided for them — and what DEFERRING costs is the whole
    # day, because the three checks are at fixed hours and a pass landing after
    # them would switch the tasks over with every check of the day already gone.
    # So the switch is allowed to land inside the shift up to the first warning,
    # and is deferred to the next day's instant after it.
    first = min(_auto_first_check(shift), default=None)
    if first is not None and now < first:
        return now + timedelta(minutes=1)
    nxt = due
    while nxt <= now or _rules_in_shift(shift, nxt):
        nxt += timedelta(days=1)
    return nxt


def _auto_first_check(shift: int):
    """The warning instants of this shift's checks, on the day the switch is
    due — the last moments at which switching still buys that day anything."""
    from datetime import datetime as _dt, timedelta
    from app.services.leader_auto import WARN_BEFORE
    from app.services.leader_auto_rollout import TASKS
    from app.scheduler import SCHEDULER_TZ
    y, mo, d, _h, _mi = LEADER_AUTO_DUE[shift]
    out = []
    for _tid, (_check, hours) in TASKS.items():
        hh = hours.get(shift)
        if not hh:
            continue
        # A night's hours before its 17:00 opening belong to the NEXT calendar
        # day, which is the same seat `leader_ai.window_offset` gives them.
        plus = 1 if (shift == 2 and hh < "17:00") else 0
        out.append(_dt(y, mo, d, int(hh[:2]), int(hh[3:]),
                       tzinfo=SCHEDULER_TZ) + timedelta(days=plus) - WARN_BEFORE)
    return out


def register_leader_auto_sep20() -> None:
    """Arm both switches. Called on EVERY boot: the scheduler's jobstore is in
    memory and a deploy kills whatever was pending, so only the flag stops a
    second run. Never raises."""
    try:
        from app.scheduler import SCHEDULER_TZ, schedule_at
        now = datetime.now(timezone.utc).astimezone(SCHEDULER_TZ)
        db = SessionLocal()
        try:
            for shift, flag in sorted(LEADER_AUTO_FLAGS.items()):
                if db.query(AppSetting).filter_by(key=flag).first():
                    continue
                run_at = _auto_run_at(shift, now)
                schedule_at(f"leader-auto-sep20-s{shift}", run_at,
                            lambda s=shift: _leader_auto_job(s))
                print(f"[startup] auto checks 20.09: shift {shift} armed for "
                      f"{run_at:%d.%m %H:%M} ({SCHEDULER_TZ})")
        finally:
            db.close()
    except Exception as exc:
        print(f"[startup] auto checks 20.09 could not be armed: {exc}")


def _leader_auto_job(shift: int) -> None:
    """Switch one shift's units, then flag, log and report."""
    from app.services import action_log, leader_auto_rollout as roll
    flag = LEADER_AUTO_FLAGS[shift]
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        out = roll.apply(db, shift)
        left = roll.leader_overrides_left(db, shift)
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        action_log.record_system(
            "leader_config", "ltask.auto_applied", db=db,
            details=[("shift", shift), ("units", out["units"]),
                     ("tasks", ", ".join(f"#{t}" for t in sorted(roll.TASKS))),
                     ("checks", out["checks"]), ("hours", out["deadlines"]),
                     ("texts", out["texts"]), ("leader_overrides", len(left))])
        db.commit()
        print(f"[startup] auto checks 20.09 applied: shift {shift} → {out}")
        _leader_auto_dm(shift, out, left)
    except Exception as exc:
        print(f"[startup] auto checks 20.09 FAILED for shift {shift}: {exc}")
        try:
            db.rollback()
        except Exception:
            pass
        _leader_auto_dm(shift, None, [], error=str(exc))
    finally:
        db.close()


def _leader_auto_dm(shift: int, out, left, error: str | None = None) -> None:
    """Say what happened, to every admin. This platform has no shell, so a pass
    that changed how twenty-one units are scored and told nobody is a pass
    nobody can check."""
    try:
        import html
        from app.routers.boot import _recipients
        from app.services import leader_auto_rollout as roll
        from app.telegram_bot import bot
        esc = lambda v: html.escape(str(v), quote=False)        # noqa: E731
        if error:
            # «Not installed» would be a lie: the setters commit one at a
            # time, so a pass that died half way has switched some units and
            # not others. The next boot re-runs it whole (the flag is written
            # last and every write is a set-to-this-value), and the message
            # has to say so or somebody goes looking for a rollback.
            text = ("\U0001F6D1 <b>Avtomatik tekshiruv to'liq o'rnatilmadi</b>\n"
                    f"Smena {shift} — ba'zi brigadalar yoqilgan bo'lishi "
                    "mumkin. Keyingi qayta ishga tushishda pass to'liq "
                    "takrorlanadi.\n"
                    f"<pre>{esc(error[:600])}</pre>")
        else:
            rows = "\n".join(esc(x) for x in roll.preview(None, shift))
            text = ("\u2699\ufe0f <b>Avtomatik tekshiruvlar yoqildi</b>\n"
                    f"Smena {shift} · {out['units']} ta brigada\n\n"
                    f"<pre>{rows}</pre>\n"
                    f"Vazifa matnlari yangilandi: {out['texts']}\n"
                    "#1, #8 va #9 endi tizim tomonidan tekshiriladi — "
                    "liderlar ularga rasm yubormaydi.")
            if out.get("skipped"):
                text += (f"\n\u26a0\ufe0f {out['skipped']} ta brigada "
                         "o'tkazilmadi (vazifalarni bittalab yopmaydi).")
            if left:
                # NOT «they were not touched»: a leader whose only override is
                # a `deadline` IS switched to auto (the kind comes from the
                # unit) and merely keeps their own clock. What the list says is
                # which of their own values still wins.
                text += ("\n\n\u26a0\ufe0f Quyidagi liderlarda o'z sozlamasi "
                         "bor — o'sha maydon ularda o'zgarmadi:\n<pre>"
                         + esc("\n".join(left[:15])) + "</pre>")
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, text, parse_mode="HTML")
            except Exception:
                pass
    except Exception as exc:
        print(f"[startup] auto checks 20.09 report not delivered: {exc}")


def register_leader_rules_sep19() -> None:
    """Arm both passes. Called on EVERY boot, because the scheduler's jobstore
    is in memory and a deploy kills whatever was pending; only the flag stops a
    second run. Never raises."""
    try:
        from app.scheduler import SCHEDULER_TZ, schedule_at
        now = datetime.now(timezone.utc).astimezone(SCHEDULER_TZ)
        db = SessionLocal()
        try:
            for shift, flag in sorted(LEADER_RULES_FLAGS.items()):
                if db.query(AppSetting).filter_by(key=flag).first():
                    continue
                run_at = _rules_run_at(shift, now)
                # default arg, or both jobs close over the last shift
                schedule_at(f"leader-rules-sep19-s{shift}", run_at,
                            lambda s=shift: _leader_rules_job(s))
                print(f"[startup] leader rules 19.09: shift {shift} armed for "
                      f"{run_at:%d.%m %H:%M} ({SCHEDULER_TZ})")
        finally:
            db.close()
    except Exception as exc:
        print(f"[startup] leader rules 19.09 could not be armed: {exc}")


def _leader_rules_job(shift: int) -> None:
    """Write one shift's rules, then flag, re-derive, log and report."""
    from app.services import action_log, leader_ai, leader_rules_sep19 as rules

    flag = LEADER_RULES_FLAGS[shift]
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        out = rules.apply(db, shift)
        left = rules.leader_overrides_left(db, shift)
        db.add(AppSetting(key=flag,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] leader rules 19.09: shift {shift} — {out['units']} unit(s), "
              f"{out['texts']} text pair(s), date modes on {out['modes']}, "
              f"min_media on {len(out['min_media'])}, "
              f"global default {'raised' if out.get('global_min_media') else 'unchanged'}, "
              f"leader texts kept coherent: {len(out.get('kept_coherent') or [])}")

        # ONE re-derive for the whole pass, not one per unit: it is per TASK and
        # walks the entire stored corpus. It has no date bound, so every verdict
        # on tasks 11 and 13 from the review floor onward is re-judged at once —
        # scores move retroactively and NO corrected report is re-DMed, which is
        # the platform's standing rule for a date-rule edit. Say the number out
        # loud, or nobody learns a month of scores changed.
        # None, never 0, when it did not run: "0 verdicts moved" and "the
        # re-derive failed" are opposite facts and both readers must be able to
        # tell them apart.
        moved = None
        try:
            moved = leader_ai.sync_date_flags(db, [11, 13]) or 0
            print(f"[startup] leader rules 19.09: re-derived {moved} verdict(s)")
        except Exception as exc:
            print(f"[startup] leader rules 19.09: re-derive FAILED: {exc}")

        try:
            action_log.record_system(
                "leader_config", "ltask.rules_applied",
                target_kind="task", target_name="checklist",
                details=[("level", "unit"), ("shift", shift),
                         ("count", out["units"]), ("texts", out["texts"]),
                         ("moved", moved), ("modes", out["modes"]),
                         ("skipped", len(left) or None)],
                reason=("Operator directive 18.09.2026: unit-level AI criteria and "
                        "Uzbek leader descriptions for tasks 2-7, 10-13; task 11 "
                        "date_plus=1; task 13 day_check off (time only); task 3 "
                        "min_media=3."),
            )
        except Exception:
            pass
        # The GLOBAL baseline, once BOTH shifts' units carry their own texts —
        # so it is shadowed everywhere and moves nothing for anybody alive. It
        # exists for the unit that does not exist yet, which would otherwise
        # inherit «three photos» from the raised catalog default and the OLD
        # task-3 criteria explaining one.
        try:
            if (not db.query(AppSetting)
                      .filter_by(key=LEADER_RULES_GLOBAL_FLAG).first()
                    and all(db.query(AppSetting).filter_by(key=f).first()
                            for f in LEADER_RULES_FLAGS.values())):
                g = rules.apply_global(db)
                db.add(AppSetting(key=LEADER_RULES_GLOBAL_FLAG,
                                  value=datetime.now(timezone.utc).isoformat()))
                db.commit()
                out["global_tasks"] = g["tasks"]
                print(f"[startup] leader rules 19.09: global baseline written for "
                      f"task(s) {g['tasks']} (unit texts still win)")
        except Exception as exc:
            db.rollback()
            print(f"[startup] leader rules 19.09: global baseline NOT written: {exc}")

        sent = _leader_rules_dm(shift, out, left, moved)
        if not sent:
            try:
                action_log.record_system(
                    "leader_config", "ltask.rules_applied",
                    target_kind="task", target_name="checklist",
                    outcome="error",
                    details=[("shift", shift), ("note", "summary DM reached nobody")],
                )
            except Exception:
                pass
    except Exception as exc:
        # The pass is idempotent and the flag is written LAST, so a failure here
        # leaves the shift PART-converted and the next boot re-runs it whole.
        # That self-heals only if a boot follows — so say it out loud, in the
        # deploy output and in the operators' chat, rather than leaving a
        # half-written shift nobody knows about.
        db.rollback()
        print(f"[startup] leader rules 19.09 shift {shift} FAILED (partly "
              f"written; the next boot retries it whole): {exc}")
        try:
            import html as _html
            from app.routers.boot import _recipients
            from app.telegram_bot import bot
            for chat_id in _recipients():
                try:
                    bot.send_message(
                        chat_id,
                        f"🛑 <b>Chek-list qoidalari: {shift}-smena yozilmadi</b>\n"
                        + _html.escape(str(exc)[:400], quote=False)
                        + "\n\nQisman yozilgan bo'lishi mumkin — keyingi "
                          "ishga tushishda qaytadan to'liq yoziladi.",
                        parse_mode="HTML")
                except Exception:
                    pass
        except Exception:
            pass
    finally:
        db.close()


def _leader_rules_dm(shift: int, out: dict, left: list[str],
                     moved: int | None) -> int:
    """Tell the admins what just changed, including what it did NOT reach.

    Returns how many chats it reached. A pass whose summary reached NOBODY is
    a pass the operator never learns about — the flag is already set, so no
    later boot will try again — so the count is recorded on the audit row and
    printed, rather than swallowed by the per-recipient `except`.
    """
    sent = 0
    try:
        import html
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        body = [f"Smena {shift}: {out['units']} brigada, "
                f"{out['texts']} ta matn jufti (kriteriya + tavsif)",
                f"11-vazifa: faqat sana + 1 kun · 13-vazifa: faqat vaqt "
                f"({out['modes']} brigadada)",
                f"3-vazifa: 3 ta rasm — {len(out['min_media'])} brigadada o'zgardi"]
        if out.get("global_tasks"):
            body.append(f"Umumiy standart ham yangilandi: "
                        f"{len(out['global_tasks'])} ta vazifa "
                        f"(brigada matnlari ustun turadi)")
        if out.get("kept_coherent"):
            body.append(f"O'z kriteriyasi bor liderlar uchun tavsif saqlandi: "
                        f"{len(out['kept_coherent'])}")
        if out.get("global_min_media"):
            body.append("3-vazifa: global standart ham 3 ta rasmga ko'tarildi")
        body.append("Qayta hisoblash BAJARILMADI — xulosalar eski holicha"
                    if moved is None else
                    f"Qayta hisoblangan xulosa: {moved} ta "
                    f"(13-avgustdan beri, tuzatilgan hisobot yuborilmaydi)")
        if left:
            body.append(f"Tegilmagan lider sozlamalari: {len(left)}")
        # quote=False: Telegram's HTML parser decodes &lt; &gt; &amp; and
        # nothing else, so the default escaping would print «o&#x27;zgardi»
        # for every Uzbek apostrophe. Same rule as `leader_unit_rich._esc`.
        esc = lambda v: html.escape(str(v), quote=False)
        text = ("📋 <b>Chek-list qoidalari yangilandi (19.09)</b>\n"
                + esc("\n".join(body)))
        if left:
            text += "\n\n<pre>" + esc("\n".join(left[:15])) + "</pre>"
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, text, parse_mode="HTML")
                sent += 1
            except Exception:
                pass
    except Exception as exc:
        print(f"[startup] leader rules 19.09 summary not delivered: {exc}")
    if not sent:
        print("[startup] leader rules 19.09: summary reached NOBODY — the pass "
              "ran and its flag is set; read the Jurnal row for what it did")
    return sent

# ── The 25 September criteria revision (`leader_rules_sep26`) ────────────────
#
# The operator's reasons for the 50 AI flags admins lifted on 19–20 Sep, turned
# into revised AI criteria for tasks 3, 6, 7, 11 and 13 plus a leader-level
# «one-process cell» text for task 3. CRITERIA ONLY — the leader's instruction
# is not touched (the operator, 25 Sep). Same shape as the 19 Sep pass: one
# pass per shift, each in its own shift's gap, the global baseline after both,
# three flags, each written LAST. Changing what a pass writes needs a NEW key.
LEADER_RULES26_FLAGS = {1: "leader_rules_2026_09_26_shift1_v1",
                        2: "leader_rules_2026_09_26_shift2_v1"}
LEADER_RULES26_GLOBAL_FLAG = "leader_rules_2026_09_26_global_v1"
LEADER_RULES26_DUE = {1: (2026, 9, 26, 0, 30), 2: (2026, 9, 26, 16, 30)}
# The 26 Sep sleeve amendment (`leader_rules_sep26.apply_sleeve`): a little
# bare wrist is not a rolled-up sleeve, and the line is 5 cm (the operator).
# The first key, `…_t3_sleeve_v1`, wrote a hand-width wording an hour earlier
# and is spent — changing what the pass writes needs a NEW key. Runs a minute
# after boot rather than in a shift gap: it is the operator's own standard,
# asked for while they were lifting false sleeve fails by hand, and
# `set_criteria` never re-judges.
LEADER_RULES26_SLEEVE_FLAG = "leader_rules_2026_09_26_t3_sleeve_5cm_v1"


def register_leader_rules_sep26() -> None:
    """Arm both passes of the 25 Sep criteria revision. Called on EVERY boot
    (the jobstore is in memory); only the flag stops a second run. Never raises.
    """
    try:
        from datetime import timedelta
        from app.scheduler import SCHEDULER_TZ, schedule_at
        now = datetime.now(timezone.utc).astimezone(SCHEDULER_TZ)
        db = SessionLocal()
        try:
            for shift, flag in sorted(LEADER_RULES26_FLAGS.items()):
                if db.query(AppSetting).filter_by(key=flag).first():
                    continue
                run_at = _rules_run_at(shift, now, LEADER_RULES26_DUE)
                schedule_at(f"leader-rules-sep26-s{shift}", run_at,
                            lambda s=shift: _leader_rules26_job(s))
                print(f"[startup] leader criteria 26.09: shift {shift} armed for "
                      f"{run_at:%d.%m %H:%M} ({SCHEDULER_TZ})")
            if not db.query(AppSetting).filter_by(
                    key=LEADER_RULES26_SLEEVE_FLAG).first():
                run_at = now + timedelta(minutes=1)
                schedule_at("leader-rules-sep26-sleeve", run_at,
                            _leader_rules26_sleeve_job)
                print(f"[startup] leader criteria 26.09: task-3 sleeve amendment "
                      f"armed for {run_at:%d.%m %H:%M} ({SCHEDULER_TZ})")
        finally:
            db.close()
    except Exception as exc:
        print(f"[startup] leader criteria 26.09 could not be armed: {exc}")


def _leader_rules26_job(shift: int) -> None:
    """Write one shift's revised criteria, then flag, log and report."""
    from app.services import action_log, leader_rules_sep26 as rules

    flag = LEADER_RULES26_FLAGS[shift]
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        out = rules.apply(db, shift)
        left = rules.leader_overrides_left(db, shift)
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] leader criteria 26.09: shift {shift} — {out['units']} "
              f"unit(s), {out['texts']} criteria written, {len(out['kept'])} kept "
              f"(edited since 19.09), one-process on {len(out['one_process'])}")
        try:
            action_log.record_system(
                "leader_config", "ltask.rules_applied",
                target_kind="task", target_name="checklist",
                details=[("level", "unit"), ("shift", shift),
                         ("count", out["units"]), ("texts", out["texts"]),
                         ("skipped", (len(out["kept"]) + len(left)) or None),
                         ("note", "one-process: " + (", ".join(out["one_process"]) or "—"))],
                reason=("Operator rulings 22–25.09.2026 on the 50 AI flags lifted on "
                        "19–20.09: revised AI criteria for tasks 3, 6, 7, 11, 13 and a "
                        "leader-level one-process text for task 3. Leader instructions "
                        "(description) untouched, by the operator's call."),
            )
        except Exception:
            pass
        try:
            if (not db.query(AppSetting)
                      .filter_by(key=LEADER_RULES26_GLOBAL_FLAG).first()
                    and all(db.query(AppSetting).filter_by(key=f).first()
                            for f in LEADER_RULES26_FLAGS.values())):
                g = rules.apply_global(db)
                db.add(AppSetting(key=LEADER_RULES26_GLOBAL_FLAG,
                                  value=datetime.now(timezone.utc).isoformat()))
                db.commit()
                out["global"] = g
                print(f"[startup] leader criteria 26.09: global baseline — "
                      f"written {g['tasks']}, kept {g['kept']}")
        except Exception as exc:
            db.rollback()
            print(f"[startup] leader criteria 26.09: global baseline NOT written: {exc}")
        _leader_rules26_dm(shift, out, left)
    except Exception as exc:
        # Idempotent and flagged LAST: a failure leaves the shift part-written
        # and the next boot re-runs it whole. Say so where somebody will read it.
        db.rollback()
        print(f"[startup] leader criteria 26.09 shift {shift} FAILED (partly "
              f"written; the next boot retries it whole): {exc}")
        try:
            import html as _html
            from app.routers.boot import _recipients
            from app.telegram_bot import bot
            for chat_id in _recipients():
                try:
                    bot.send_message(
                        chat_id,
                        f"🛑 <b>AI kriteriyalari (26.09): {shift}-smena yozilmadi</b>\n"
                        + _html.escape(str(exc)[:400], quote=False)
                        + "\n\nQisman yozilgan bo'lishi mumkin — keyingi "
                          "ishga tushishda qaytadan to'liq yoziladi.",
                        parse_mode="HTML")
                except Exception:
                    pass
        except Exception:
            pass
    finally:
        db.close()


def _leader_rules26_dm(shift: int, out: dict, left: list[str]) -> int:
    """Tell the admins what changed and what the pass deliberately left."""
    sent = 0
    try:
        import html
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        body = [f"Smena {shift}: {out['units']} brigada, {out['texts']} ta AI kriteriyasi "
                f"yangilandi (3, 6, 7, 11, 13-vazifalar)",
                "Liderlar o'qiydigan tavsif o'zgarmadi",
                "Bitta jarayonli yacheyka matni (3-vazifa): "
                + (", ".join(out["one_process"]) or "—")]
        g = out.get("global")
        if g:
            body.append(f"Umumiy standart: {len(g['tasks'])} ta vazifa yangilandi"
                        + (f", {len(g['kept'])} tasi qo'lda o'zgartirilgan — tegilmadi"
                           if g["kept"] else ""))
        body.append("Oldingi xulosalar qayta hisoblanmaydi — yangi matn faqat "
                    "bundan keyin tekshiriladigan isbotlarga tegishli")
        kept = out["kept"] + out["one_process_skipped"]
        if kept:
            body.append(f"19.09 dan beri qo'lda o'zgartirilgani uchun tegilmadi: {len(kept)}")
        if left:
            body.append(f"O'z kriteriyasi bor liderlar (brigada matni ularga yetmaydi): {len(left)}")
        esc = lambda v: html.escape(str(v), quote=False)
        text = "📋 <b>AI kriteriyalari yangilandi (26.09)</b>\n" + esc("\n".join(body))
        extra = kept + left
        if extra:
            text += "\n\n<pre>" + esc("\n".join(extra[:20])) + "</pre>"
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, text, parse_mode="HTML")
                sent += 1
            except Exception:
                pass
    except Exception as exc:
        print(f"[startup] leader criteria 26.09 summary not delivered: {exc}")
    if not sent:
        print("[startup] leader criteria 26.09: summary reached NOBODY — the pass "
              "ran and its flag is set; read the Jurnal row for what it did")
    return sent


def _leader_rules26_sleeve_job() -> None:
    """Upgrade every task-3 text still as first shipped, then flag, log and
    report. Exact matches only, idempotent, flagged LAST — a failure is simply
    re-run whole by the next boot."""
    from app.services import action_log, leader_rules_sep26 as rules

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_RULES26_SLEEVE_FLAG).first():
            return
        out = rules.apply_sleeve(db)
        out["shift2_pending"] = not db.query(AppSetting).filter_by(
            key=LEADER_RULES26_FLAGS[2]).first()
        db.add(AppSetting(key=LEADER_RULES26_SLEEVE_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] leader criteria 26.09: task-3 sleeve amendment — "
              f"{len(out['units'])} unit(s), {len(out['leaders'])} leader(s), "
              f"global {'yes' if out['global'] else 'no'}, "
              f"{len(out['kept'])} kept (own text)")
        try:
            action_log.record_system(
                "leader_config", "ltask.rules_applied",
                target_kind="task", target_name="checklist",
                details=[("level", "all"), ("task", 3),
                         ("count", len(out["units"])),
                         ("texts", len(out["units"]) + len(out["leaders"])
                          + (1 if out["global"] else 0)),
                         ("skipped", len(out["kept"]) or None)],
                reason=("Operator, 26.09.2026: a little bare wrist is not a rolled-up "
                        "sleeve — the line is 5 cm. Task-3 AI criteria: bare forearm "
                        "= more than 5 cm of bare skin above the wrist; an arm too "
                        "unclear to tell does not fail. Earlier verdicts not re-judged."),
            )
        except Exception:
            pass
        _leader_rules26_sleeve_dm(out)
    except Exception as exc:
        db.rollback()
        print(f"[startup] leader criteria 26.09: task-3 sleeve amendment FAILED "
              f"(the next boot retries it whole): {exc}")
        try:
            import html as _html
            from app.routers.boot import _recipients
            from app.telegram_bot import bot
            for chat_id in _recipients():
                try:
                    bot.send_message(
                        chat_id,
                        "🛑 <b>3-vazifa yeng qoidasi (5 sm, 26.09) yozilmadi</b>\n"
                        + _html.escape(str(exc)[:400], quote=False)
                        + "\n\nKeyingi ishga tushishda qaytadan yoziladi.",
                        parse_mode="HTML")
                except Exception:
                    pass
        except Exception:
            pass
    finally:
        db.close()


def _leader_rules26_sleeve_dm(out: dict) -> int:
    """Tell the admins what the sleeve amendment changed and what it left."""
    sent = 0
    try:
        import html
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        body = ["Bilakdan 5 sm gacha ochiq teri — qoidabuzarlik emas. Yeng "
                "shimarilib, bilak 5 sm dan ko'proq ochilsa — rad etiladi. Aniq "
                "ko'rinmagan qo'l uchun rad etilmaydi",
                f"Yangilandi: {len(out['units'])} brigada, "
                f"{len(out['leaders'])} lider"
                + (", umumiy standart" if out["global"] else "")]
        if out.get("shift2_pending"):
            body.append("2-smena brigadalari 16:30 dagi yangilanishda yangi matnni "
                        "to'g'ridan-to'g'ri oladi")
        body.append("Oldingi xulosalar qayta hisoblanmaydi — kerak bo'lsa "
                    "«Qayta tekshirish»")
        if out["kept"]:
            body.append(f"O'z 3-vazifa matni bor, tegilmadi: {len(out['kept'])}")
        esc = lambda v: html.escape(str(v), quote=False)
        text = ("📋 <b>3-vazifa: yeng qoidasi — 5 sm (26.09)</b>\n"
                + esc("\n".join(body)))
        if out["kept"]:
            text += "\n\n<pre>" + esc("\n".join(out["kept"][:20])) + "</pre>"
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, text, parse_mode="HTML")
                sent += 1
            except Exception:
                pass
    except Exception as exc:
        print(f"[startup] leader criteria 26.09 sleeve summary not delivered: {exc}")
    return sent


# ── temporary task hours: cells working later for a few nights (28 Sep) ──────
# See `services/leader_temp_hours.py`. The FREEZE (cell → leader, once) runs
# INLINE at boot, because the rule reads it and must exist before the first
# request; the DMs go out a minute later, once, behind a flag of their own —
# two deliveries, two keys. NOT temporary: the frozen rows and REQUESTS stay
# for good, or every boot's verdict re-derive re-judges those nights against
# the ordinary hours.

def register_leader_temp_hours() -> None:
    """Freeze every request not yet frozen and arm its DMs. Never raises."""
    try:
        from datetime import timedelta
        from app.scheduler import SCHEDULER_TZ, schedule_at
        from app.services import action_log, leader_temp_hours as th
        db = SessionLocal()
        try:
            for f in th.freeze(db):
                moved = f.get("leaders") or {}
                print(f"[startup] temporary task hours {f['key']}: "
                      f"{len(moved)} leader(s) moved {f['first']} → {f['last']}; "
                      f"no leader: {', '.join(f.get('no_leader') or []) or '—'}; "
                      f"not in the register: {', '.join(f.get('missing') or []) or '—'}")
                try:
                    action_log.record_system(
                        "leader_config", "ltask.temp_hours_set",
                        target_kind="task", target_name="checklist",
                        details=[("from", f["first"]), ("to", f["last"]),
                                 ("count", len(moved)),
                                 ("cells", ", ".join(sorted(
                                     c for spec in moved.values()
                                     for c in spec.get("cells") or [])))],
                        reason=next((r.reason for r in th.REQUESTS
                                     if r.key == f["key"]), None))
                except Exception:
                    pass
            pending = [r.key for r in th.REQUESTS
                       if db.query(AppSetting).filter_by(key=r.key).first()
                       and not db.query(AppSetting).filter_by(
                           key=r.key + "_dm").first()]
        finally:
            db.close()
        if pending:
            run_at = datetime.now(timezone.utc).astimezone(SCHEDULER_TZ) + timedelta(minutes=1)
            schedule_at("leader-temp-hours-dm", run_at, _leader_temp_hours_dm_job)
            print(f"[startup] temporary task hours: DMs armed for {run_at:%d.%m %H:%M}")
    except Exception as exc:
        print(f"[startup] temporary task hours could not be armed: {exc}")


def _leader_temp_hours_dm_job() -> None:
    """Tell each moved leader their hours, each brigadir who moved, and the
    admins what was frozen. Once per request; a request whose nights are all
    over tells nobody."""
    from app.services import leader_tasks, leader_temp_hours as th
    db = SessionLocal()
    try:
        tonight = leader_tasks.effective_date(2)
        for req in th.REQUESTS:
            flag = req.key + "_dm"
            if db.query(AppSetting).filter_by(key=flag).first():
                continue
            row = db.query(AppSetting).filter_by(key=req.key).first()
            if row is None:
                continue
            sent = {"leaders": [], "units": [], "failed": []}
            if tonight <= req.last:
                sent = th.notify(db, req)
            db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
            db.commit()
            print(f"[startup] temporary task hours {req.key}: told "
                  f"{len(sent['leaders'])} leader(s), {len(sent['units'])} brigadir(s); "
                  f"failed: {', '.join(map(str, sent['failed'])) or '—'}")
            if tonight <= req.last:
                _dm_admins_plain(th.admin_summary(th._parse(row.value), req, sent))
    except Exception as exc:
        db.rollback()
        print(f"[startup] temporary task hours: DMs FAILED (next boot retries): {exc}")
    finally:
        db.close()


# ── one-shot: Jumaniyazov Sanjarbek's checklist runs on shift 1 (2026-10-06) ──
# The operator, 5 Oct 2026: his brigadir is on shift 2 while his cell works
# shift 1, so his checklist moves to shift 1's hours and standard from the day
# shift of 6 October on (services/leader_shift). Written with the same writer
# the profile page's «Chek-list smenasi» switch uses, so the page shows it and
# an admin changes it there. Never raises; refuses unless exactly one leader
# profile is him. Changing what it does needs a NEW flag key.
SANJARBEK_SHIFT_FLAG = "leader_checklist_shift_jumaniyazov_2026_10_06_v1"
SANJARBEK_SHIFT_FROM = "2026-10-06"


def move_sanjarbek_checklist_shift() -> None:
    db = SessionLocal()
    try:
        row = db.query(AppSetting).filter_by(key=SANJARBEK_SHIFT_FLAG).first()
        if row is not None and (row.value or "").startswith(("done", "blocked")):
            return
        from app.services import leader_shift

        def mark(value: str) -> None:
            nonlocal row
            if row is None:
                row = AppSetting(key=SANJARBEK_SHIFT_FLAG, value=value)
                db.add(row)
            else:
                row.value = value
            db.commit()

        found = [p for p in db.query(RoleProfile).filter(RoleProfile.role == "leader").all()
                 if "jumaniy" in (p.name or "").lower() and "sanjar" in (p.name or "").lower()]
        if len(found) != 1:
            mark("blocked")
            names = ", ".join(f"{p.name} (#{p.id})" for p in found) or "yo'q"
            print(f"[startup] Sanjarbek checklist shift refused: {len(found)} match(es): {names}")
            _nodirjon_fix_dm(
                "Jumaniyazov Sanjarbek chek-listini 1-smenaga o'tkazib bo'lmadi: "
                f"lider profili aniq topilmadi ({names}). Profil sahifasidagi "
                "«Chek-list smenasi» orqali qo'lda o'rnating.")
            return
        prof = found[0]
        unit = db.query(Manager).filter_by(id=prof.manager_id).first()
        unit_sh = unit.shift if unit else None
        start = max(SANJARBEK_SHIFT_FROM, leader_shift.tomorrow())
        leader_shift.set_from(prof, None if unit_sh == 1 else 1, start,
                              by="Operator · 2026-10-05")
        mark(f"done:{prof.id}:{start}")
        leader_shift.forget()
        print(f"[startup] Sanjarbek checklist shift: profile #{prof.id} on shift 1 "
              f"from {start} (unit {unit.name if unit else '—'}, shift {unit_sh})")
        from app.services import action_log
        action_log.record_system(
            "leader_config", "checklist.leader_shift_set",
            target_kind="profile", target_id=f"leader:{prof.id}",
            target_name=prof.name, unit_id=prof.manager_id,
            unit_name=unit.name if unit else None,
            details=[("shift", 1), ("from", start), ("unit_shift", unit_sh)],
            reason=("Operator: his cell works shift 1 while his brigadir is on "
                    "shift 2 — his checklist follows shift 1's hours and standard"),
        )
        _nodirjon_fix_dm(
            f"{prof.name}: chek-listi {start[8:10]}.{start[5:7]}.{start[:4]} dan "
            "1-smena bo'yicha ishlaydi — kun kalendar kuni, vazifa vaqtlari va "
            "AI tekshiruvi 1-smena standartiga, avtomatik tekshiruvlar 1-smena "
            "soatlarida (10:00, 14:00, 17:00, 20:00). Brigadasi o'zgarmadi: "
            f"{unit.name if unit else '—'} ({unit_sh}-smena). O'tgan kunlar qayta "
            "baholanmaydi. Profil sahifasida «Chek-list smenasi» orqali o'zgartirish "
            "mumkin.")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] Sanjarbek checklist shift skipped: {exc}")
    finally:
        db.close()


# ── a leader's cell link counts from the day it is made (2026-10-17) ─────────
#
# The operator: «count it from the day it's connected, not from the next day».
# From this build a «Boshqaruvchi» / «Egasi» change lands on the day it is made
# (`cell_links.connected`); this one-shot moves the changes still WAITING under
# the old rule (the unit's next shift opening) onto the day each was made, the
# rule every new one follows. A change waiting WITH a brigadir move is left: it
# lands with that move. Changing what it does needs a NEW flag key.

LEADER_LINKS_TODAY_FLAG = "cell_leader_links_today_2026_10_17_v1"


def land_waiting_leader_links() -> None:
    """Boot, inline, once. Re-dates the waiting leader links, then applies
    them at once (`cell_links.apply_due`, the minute job's own door). The flag
    is claimed in the same transaction as the re-dating. Never raises."""
    try:
        from app.models import Cell, CellLinkEvent
        from app.services import action_log, cell_links, cell_register
        db = SessionLocal()
        try:
            if db.query(AppSetting).filter_by(key=LEADER_LINKS_TODAY_FLAG).first():
                return
            now = datetime.now(timezone.utc)
            waiting = (db.query(CellLinkEvent).filter(CellLinkEvent.applied_at.is_(None))
                       .with_for_update().all())
            moving = {e.cell_id for e in waiting if e.field == "manager_id"}
            moved = []
            for e in waiting:
                if e.field not in ("leader_id", "owner_id") or e.cell_id in moving:
                    continue
                cell = db.query(Cell).filter_by(id=e.cell_id).first()
                if cell is None:
                    continue
                at = e.created_at or now
                day, _ = cell_links.connected(db, cell.manager_id, at)
                if day >= e.effective_from:
                    continue
                moved.append(f"{cell.verifix_code} {e.field}: "
                             f"{e.effective_from.isoformat()} → {day.isoformat()}")
                e.effective_from = day
                e.effective_at = min(at, now)
            db.add(AppSetting(key=LEADER_LINKS_TODAY_FLAG, value=now.isoformat()))
            db.commit()
            cell_links.forget()
            if moved:
                cell_links.apply_due(db)
                db.commit()
                cell_register.after_commit()
                action_log.record_system(
                    "org", "org.cell_links_applied", db,
                    details=[("count", len(moved)), ("from", "connected_day")]
                    + [("cell", m) for m in moved[:40]])
            print(f"[startup] leader cell links: {len(moved)} waiting change(s) now count "
                  f"from the day they were made")
        finally:
            db.close()
    except Exception as exc:  # pragma: no cover — never block startup
        print(f"[startup] leader cell links re-date skipped: {exc}")


def _nodirjon_fix_dm(text: str) -> None:
    try:
        import requests
        requests.post(
            f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage",
            data={"chat_id": UNPRICED_DM_CHAT, "text": text[:4000]}, timeout=20)
    except Exception as exc:
        print(f"[startup] Nodirjon unit fix DM failed: {exc}")


# ── #11 «Ish grafigi» becomes an automatic check (2026-10-05) ────────────────
#
# TEMPORARY. `services/leader_auto_t11.py` is the rollout; `leader_auto`'s
# `staff_list` check is the feature and STAYS. Three flags, three deliveries:
# the page opened, the switch, and the 4 Oct transition grant.

KELISH_PAGE_FLAG = "kelish_page_open_2026_10_05_v1"
KELISH_PAGE_ROLES = ("leader", "supervisor", "shift-manager")
LEADER_AUTO_T11_FLAG = "leader_auto_t11_switch_2026_10_05_v1"
LEADER_AUTO_T11_GRANT_FLAG = "leader_auto_t11_grant_2026_10_04_v1"


def open_kelish_page() -> None:
    """2026-10-05 (the operator): «Ish grafigi» (/kelish) opens to leaders and
    brigadirs, who fill it, and to shift-managers, who read it — the page task
    #11 is now checked on. A stored per-page list shadows
    ``DEFAULT_PAGE_ACCESS``, so this ADDS the three roles to the stored
    "kelish" list once (the ``open_production_page_to_managers`` shape); the
    FLAG protects a later uncheck on the Access tab."""
    import json
    from app.permissions import SETTING_KEY

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=KELISH_PAGE_FLAG).first():
            return
        row = db.query(AppSetting).filter_by(key=SETTING_KEY).first()
        if row:
            try:
                stored = json.loads(row.value or "{}")
            except (ValueError, TypeError):
                stored = None
            if isinstance(stored, dict):
                roles = stored.get("kelish")
                if not isinstance(roles, list):
                    roles = []
                add = [r for r in KELISH_PAGE_ROLES if r not in roles]
                if add:
                    stored["kelish"] = roles + add
                    row.value = json.dumps(stored)
                    print(f"[startup] opened /kelish to {add} (was {roles})")
        db.add(AppSetting(key=KELISH_PAGE_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] /kelish access not opened: {exc}")
    finally:
        db.close()


def register_leader_auto_t11() -> None:
    """Arm the switch (a minute after boot) and the 4 Oct transition grant
    (four minutes after). Called on EVERY boot — only the flags stop a second
    run. Never raises."""
    try:
        from datetime import timedelta
        from app.scheduler import schedule_at
        now = datetime.now(timezone.utc)
        db = SessionLocal()
        try:
            if not db.query(AppSetting).filter_by(key=LEADER_AUTO_T11_FLAG).first():
                schedule_at("leader-auto-t11-switch", now + timedelta(seconds=60),
                            _leader_auto_t11_job)
                print("[startup] #11 auto check: switch armed")
            if not db.query(AppSetting).filter_by(key=LEADER_AUTO_T11_GRANT_FLAG).first():
                schedule_at("leader-auto-t11-grant", now + timedelta(minutes=4),
                            _leader_auto_t11_grant_job)
                print("[startup] #11 auto check: 4 Oct grant armed")
        finally:
            db.close()
    except Exception as exc:
        print(f"[startup] #11 auto check could not be armed: {exc}")


def _t11_dm(text: str) -> None:
    try:
        from app.routers.boot import _recipients
        from app.telegram_bot import bot
        for chat_id in _recipients():
            try:
                bot.send_message(chat_id, text, parse_mode="HTML")
            except Exception:
                pass
    except Exception as exc:
        print(f"[startup] #11 auto check report not delivered: {exc}")


def _leader_auto_t11_job() -> None:
    import html
    from app.services import action_log, leader_auto_t11 as t11
    esc = lambda v: html.escape(str(v), quote=False)        # noqa: E731
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_AUTO_T11_FLAG).first():
            return
        out = t11.apply(db)
        db.add(AppSetting(key=LEADER_AUTO_T11_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        action_log.record_system(
            "leader_config", "ltask.auto_applied", db=db,
            details=[("tasks", "#11"), ("check", t11.CHECK),
                     ("units", out["units"]),
                     ("skipped", len(out["skipped"]) or None),
                     ("leader_overrides", len(out["leaders"]) or None)])
        db.commit()
        print(f"[startup] #11 auto check applied: {out}")
        text = ("⚙️ <b>#11 «Ish grafigi» — avtomatik tekshiruv yoqildi</b>\n"
                f"{out['units']} ta brigada · tekshiruv: smena 1 — 20:00, "
                "smena 2 — 08:00 (30 daqiqa oldin eslatma).\n"
                "Liderlar bu vazifaga endi rasm yubormaydi.")
        if out["skipped"]:
            text += ("\n⚠️ Vazifalarni bittalab yopmaydigan brigadalar "
                     "o'tkazilmadi: " + esc(", ".join(out["skipped"][:15])))
        if out["no_shift"]:
            text += ("\n⚠️ Smenasi yo'q brigadalar o'tkazilmadi: "
                     + esc(", ".join(out["no_shift"][:15])))
        if out["leaders"]:
            text += ("\n\nO'z sozlamasi bor liderlar ham o'tkazildi:\n<pre>"
                     + esc("\n".join(out["leaders"][:15])) + "</pre>")
        _t11_dm(text)
    except Exception as exc:
        print(f"[startup] #11 auto check FAILED: {exc}")
        try:
            db.rollback()
        except Exception:
            pass
        _t11_dm("\U0001F6D1 <b>#11 avtomatik tekshiruv to'liq o'rnatilmadi</b>\n"
                "Keyingi qayta ishga tushishda takrorlanadi.\n"
                f"<pre>{esc(str(exc)[:600])}</pre>")
    finally:
        db.close()


def _leader_auto_t11_grant_job() -> None:
    import html
    from app.services import action_log, leader_auto_t11 as t11
    esc = lambda v: html.escape(str(v), quote=False)        # noqa: E731
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADER_AUTO_T11_GRANT_FLAG).first():
            return
        out = t11.grant(db)
        db.add(AppSetting(key=LEADER_AUTO_T11_GRANT_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        action_log.record_system(
            "leader_review", "checklist.auto_points_restored", db=db,
            details=[("task", "#11"), ("days", "04.10 S1 · 04→05.10 S2"),
                     ("count", len(out["granted"])),
                     ("not_filled", out["not_filled"] or None),
                     ("no_checklist", len(out["no_checklist"]) or None),
                     ("reports", out["resent"] or None),
                     ("errors", out["errors"] or None)])
        db.commit()
        print(f"[startup] #11 transition grant: {out}")
        text = ("✅ <b>#11 o'tish kuni: «Ish grafigi» to'ldirganlarga ball</b>\n"
                "04.10 (smena 1) va 04→05.10 kechasi (smena 2): smena oxirigacha "
                "ro'yxatni to'ldirgan liderlarga vazifa to'liq ball bilan "
                "hisoblandi.\n"
                f"Ball berildi: {len(out['granted'])} ta lider · "
                f"allaqachon bajarilgan: {out['already']} · "
                f"to'ldirilmagan: {out['not_filled']} · "
                f"tuzatilgan hisobot yuborildi: {out['resent']}")
        if out["granted"]:
            text += "\n<pre>" + esc("\n".join(out["granted"][:40])) + "</pre>"
        if out["no_checklist"]:
            text += ("\n⚠️ Ro'yxati to'ldirilgan, lekin chek-listi yo'q "
                     "(ball berib bo'lmadi):\n<pre>"
                     + esc("\n".join(out["no_checklist"][:20])) + "</pre>")
        if out["errors"]:
            text += f"\n⚠️ O'qib bo'lmadi: {out['errors']} ta lider"
        _t11_dm(text)
    except Exception as exc:
        print(f"[startup] #11 transition grant FAILED: {exc}")
        try:
            db.rollback()
        except Exception:
            pass
        _t11_dm("\U0001F6D1 <b>#11 o'tish kuni bali berilmadi</b>\n"
                f"<pre>{esc(str(exc)[:600])}</pre>")
    finally:
        db.close()


# ── #4 obxod becomes an automatic check read from Tasker (2026-12-03) ────────
#
# TEMPORARY. `services/leader_auto_t4.py` is the rollout; `leader_auto`'s
# `tasker_kru` check is the feature and STAYS. One switch per shift, each in
# its own gap (the 7 Oct precedent): shift 1 at 00:30, shift 2 at 16:30.

LEADER_AUTO_T4_FLAG = "leader_auto_t4_switch_2026_12_03_s{}_v1"
LEADER_AUTO_T4_AT = {1: "2026-12-03T00:30:00+05:00", 2: "2026-12-03T16:30:00+05:00"}


def register_leader_auto_t4() -> None:
    """Arm each shift's switch at its hour (a minute after boot once that hour
    has passed). Called on EVERY boot — only the flags stop a second run."""
    try:
        from datetime import timedelta
        from app.scheduler import schedule_at
        now = datetime.now(timezone.utc)
        db = SessionLocal()
        try:
            for shift, at in LEADER_AUTO_T4_AT.items():
                if db.query(AppSetting).filter_by(key=LEADER_AUTO_T4_FLAG.format(shift)).first():
                    continue
                when = max(datetime.fromisoformat(at), now + timedelta(seconds=60))
                schedule_at(f"leader-auto-t4-switch-s{shift}", when,
                            _leader_auto_t4_job, (shift,))
                print(f"[startup] #4 Tasker check: shift {shift} switch armed for {when.isoformat()}")
        finally:
            db.close()
    except Exception as exc:
        print(f"[startup] #4 Tasker check could not be armed: {exc}")


def _leader_auto_t4_job(shift: int) -> None:
    import html
    from app.services import action_log, leader_auto_t4 as t4
    esc = lambda v: html.escape(str(v), quote=False)        # noqa: E731
    flag = LEADER_AUTO_T4_FLAG.format(shift)
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        out = t4.apply(db, shift)
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        action_log.record_system(
            "leader_config", "ltask.auto_applied", db=db,
            details=[("tasks", "#4"), ("check", t4.CHECK), ("shift", shift),
                     ("units", out["units"]),
                     ("unmapped_units", len(out["unmapped_units"]) or None),
                     ("kept_proof", len(out["kept_proof"]) or None),
                     ("leader_overrides", len(out["leaders"]) or None)])
        db.commit()
        print(f"[startup] #4 Tasker check applied: {out}")
        text = (f"⚙️ <b>#4 obxod — Tasker'dan avtomatik tekshiruv yoqildi (smena {shift})</b>\n"
                f"{out['units']} ta brigada · tekshiruv har brigadaning o'z vaqtida: "
                + esc(", ".join(f"{n} {h}" for n, h in sorted(out.get("hours", {}).items(), key=lambda x: x[1]))) + "\n"
                "Bu brigadalar liderlari bu vazifaga endi skrinshot yubormaydi.")
        if out["unmapped_units"]:
            text += ("\n⚠️ Yacheykasi Tasker bo'limiga bog'lanmagan brigadalar o'tkazilmadi: "
                     + esc(", ".join(out["unmapped_units"][:20])))
        if out["skipped"]:
            text += ("\n⚠️ Vazifalarni bittalab yopmaydigan brigadalar o'tkazilmadi: "
                     + esc(", ".join(out["skipped"][:15])))
        if out["kept_proof"]:
            text += ("\n\nYacheykasi Tasker'da yo'q liderlar avvalgidek yuboradi:\n<pre>"
                     + esc("\n".join(out["kept_proof"][:25])) + "</pre>")
        _t11_dm(text)
    except Exception as exc:
        print(f"[startup] #4 Tasker check shift {shift} FAILED: {exc}")
        try:
            db.rollback()
        except Exception:
            pass
        _t11_dm(f"\U0001F6D1 <b>#4 avtomatik tekshiruv (smena {shift}) o'rnatilmadi</b>\n"
                "Keyingi qayta ishga tushishda takrorlanadi.\n"
                f"<pre>{esc(str(exc)[:600])}</pre>")
    finally:
        db.close()


def seed_ai_features() -> None:
    """From 2026-10-19 every feature that calls an AI is told on the admin
    «AI kalitlari» tab which key and model it runs on (services/ai_features).
    This gives each one, ONCE (flag), what it ran on the day before — the
    reviewer its active key + model, the assistant its own key (copied into
    the key store) or the reviewer's Gemini key, voice that key on Flash, the
    two weekly decks the shared Gemini key on the shared model — so nothing
    moves on the deploy. Later boots only add a row (switched off) for a
    feature the list gains. It replaces `adopt_legacy_ai_key` (2026-10-19),
    whose copy of the single-key setting now runs inside the seed.

    Schema phase, and it RAISES on failure: every AI caller resolves through
    these rows, so a worker that could not write them must not take over.
    """
    import logging

    from app.database import SessionLocal
    from app.services import ai_features

    db = SessionLocal()
    try:
        out = ai_features.seed(db)
        if out:
            logging.getLogger(__name__).info(
                "[startup] AI features seeded: %s",
                ", ".join(f"{k}={v[0] or 'off'}·{v[1] or '—'}" for k, v in out.items()))
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


# ── «Nomzodlarni baholash» ───────────────────────────────────────────────────

_ASSESSMENT_ANSWER_DDL = (
    ("assessment_questions", (("answer", "TEXT"),), None),
    ("assessment_items", (("answer", "TEXT"),), None),
    # 2026-10-31: a candidate is a current worker from the Verifix directory.
    ("assessment_candidates", (("employee_id", "VARCHAR"), ("job", "VARCHAR"),
                               ("unit_name", "VARCHAR"), ("cell_code", "VARCHAR")), None),
)


def add_assessment_answer_columns() -> None:
    """2026-10-31: a bank question may carry its EXPECTED ANSWER, which a
    sitting copies with the question (`AssessmentQuestion.answer`,
    `AssessmentItem.answer`). NULL = none written. Pure DDL, idempotent, no
    flag; through `_ensure_columns` and FATAL on failure — every read of the
    bank and of a sitting selects these columns."""
    _ensure_columns(_ASSESSMENT_ANSWER_DDL, "assessment_*.answer + candidates.employee_id")


_ASSESSMENT_TRANSLATION_DDL = (
    ("assessment_questions", (("text_tr", "JSONB"), ("answer_tr", "JSONB")), None),
    ("assessment_items", (("text_tr", "JSONB"), ("answer_tr", "JSONB")), None),
)


def add_assessment_translation_columns() -> None:
    """2026-12-08: a bank question and its expected answer may carry their
    TRANSLATIONS into the other UI languages (`text_tr` / `answer_tr`,
    {uz | uz_cyrl | ru | en: text}; NULL = none), copied onto a sitting at the
    draw like the text. `text` / `answer` stay the original as written. Pure
    DDL, idempotent, no flag; through `_ensure_columns` and FATAL on failure —
    every read of the bank and of a sitting selects these columns."""
    _ensure_columns(_ASSESSMENT_TRANSLATION_DDL, "assessment_*.text_tr / answer_tr")


_ASSESSMENT_MATERIAL_LINK_DDL = (
    ("assessment_materials", (("url", "TEXT"),), None),
)


def add_assessment_material_links() -> None:
    """2026-11-21: a preparation material may be a LINK instead of a file
    (`AssessmentMaterial.url` — the operator: «enable me to put the link of
    the material»). NULL = a file. Pure DDL, idempotent, no flag; through
    `_ensure_columns` and FATAL on failure — every read of «Materiallar»
    selects the column. The table itself comes from `create_all`."""
    _ensure_columns(_ASSESSMENT_MATERIAL_LINK_DDL, "assessment_materials.url")


_ASSESSMENT_TICKET_DDL = (
    ("assessments", (("ticket_no", "INTEGER"),), None),
)


def add_assessment_ticket_numbers() -> None:
    """2026-11-20: a sitting's drawn set of questions is a numbered TICKET
    («Bilet №N» — the operator: «that set of random questions should be
    numbered, xuddi biletday»). `assessments.ticket_no`, and the sequence
    `assessment.TICKET_SEQ` every draw takes its number from (a redraw takes a
    new one; no number is ever handed out twice, a deleted sitting's included).
    The sequence never trails a number already printed, and a sitting without
    one — every sitting from before, or one an old worker opened during a
    deploy — is numbered here, in the order the sittings were opened.
    Idempotent, no flag; FATAL on failure, since every draw calls `nextval`."""
    import logging
    from app.services.assessment import TICKET_SEQ as seq
    _ensure_columns(_ASSESSMENT_TICKET_DDL, "assessments.ticket_no")
    db = SessionLocal()
    try:
        db.execute(text("SET LOCAL lock_timeout = '5s'"))
        db.execute(text(f"CREATE SEQUENCE IF NOT EXISTS {seq}"))
        top = db.execute(text("SELECT COALESCE(MAX(ticket_no), 0) FROM assessments")).scalar() or 0
        last, called = db.execute(text(f"SELECT last_value, is_called FROM {seq}")).one()
        handed = last if called else last - 1      # a fresh sequence has handed out none
        if top > handed:
            db.execute(text("SELECT setval(:s, :n, true)"), {"s": seq, "n": top})
        ids = [r[0] for r in db.execute(text(
            "SELECT id FROM assessments WHERE ticket_no IS NULL ORDER BY created_at NULLS FIRST, id"))]
        for aid in ids:
            db.execute(text(f"UPDATE assessments SET ticket_no = nextval('{seq}') "
                            "WHERE id = :i AND ticket_no IS NULL"), {"i": aid})
        db.commit()
        if ids:
            logging.getLogger(__name__).info("[startup] assessment tickets: %d sitting(s) numbered", len(ids))
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()




def seed_hr_kaizen_questions() -> None:
    """⚠ TEMPORARY one-shot (2026-11-09), `services/assessment_seed_hr_kaizen_nov09.py`:
    the TB department's questions become OKK's, then the HR document's 14 test
    questions and the Kaizen document's 20 test questions + 10 cases join the
    bank (each with its expected answer). A question its department already
    holds (folded text) is skipped, its answer filled in if it has none.
    Sittings already drawn keep their own copies. The move, the rows and the
    flag ride ONE transaction. Delete this function, the module and both calls
    once the flag reads «done»."""
    import re as _re
    from datetime import datetime, timezone
    from app.models import AppSetting, AssessmentQuestion
    from app.services import action_log
    from app.services import assessment_seed_hr_kaizen_nov09 as seed
    fold = lambda t: _re.sub(r"\s+", " ", (t or "").strip().lower())
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == seed.FLAG).first():
            return
        now = datetime.now(timezone.utc)
        moved = (db.query(AssessmentQuestion)
                 .filter(AssessmentQuestion.department == seed.MOVE_FROM).all())
        for q in moved:
            q.department = seed.MOVE_TO
            q.updated_at = now
            q.updated_by = seed.MOVED_BY
        db.flush()
        stats = {}
        for dept in seed.SOURCES:
            have = {fold(q.text): q for q in db.query(AssessmentQuestion).filter(
                AssessmentQuestion.department == dept).all()}
            st = stats[dept] = {"added": 0, "answered": 0, "skipped": 0}
            for d, qtype, text, answer in seed.QUESTIONS:
                if d != dept:
                    continue
                q = have.get(fold(text))
                if q is not None:
                    if not (q.answer or "").strip():
                        q.answer = answer
                        st["answered"] += 1
                    else:
                        st["skipped"] += 1
                    continue
                db.add(AssessmentQuestion(department=dept, qtype=qtype, text=text,
                                          answer=answer, created_by=seed.SOURCES[dept]))
                st["added"] += 1
        db.add(AppSetting(key=seed.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] HR / Kaizen questions import + TB→OKK move skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] assessment bank: {len(moved)} TB questions moved to OKK; "
          + "; ".join(f"{d}: {s['added']} added, {s['answered']} answers filled, "
                      f"{s['skipped']} already there" for d, s in stats.items()))
    action_log.record_system("training", "assessment.questions_moved",
                             target_kind="assessment_question",
                             details=[("from", seed.MOVE_FROM), ("to", seed.MOVE_TO),
                                      ("moved", len(moved))])
    for dept, s in stats.items():
        action_log.record_system("training", "assessment.questions_imported",
                                 target_kind="assessment_question",
                                 details=[("department", dept), ("added", s["added"]),
                                          ("answered", s["answered"]), ("skipped", s["skipped"]),
                                          ("source", seed.SOURCES[dept])])


def archive_sample_questions() -> None:
    """⚠ TEMPORARY one-shot (2026-11-09), the same module: the SAMPLE questions
    (`assessment.SAMPLE_SOURCE`) of HR, Kaizen and OKK — the departments that
    now hold real questions — are archived: out of the draw, kept, restorable
    one by one from the bank. Production keeps its samples. A sample already
    archived is left as it is. The rows and the flag ride ONE transaction.
    Delete with `seed_hr_kaizen_questions`."""
    from datetime import datetime, timezone
    from app.models import AppSetting, AssessmentQuestion
    from app.services import action_log
    from app.services.assessment import SAMPLE_SOURCE
    from app.services import assessment_seed_hr_kaizen_nov09 as seed
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == seed.ARCHIVE_FLAG).first():
            return
        now = datetime.now(timezone.utc)
        rows = (db.query(AssessmentQuestion)
                .filter(AssessmentQuestion.created_by == SAMPLE_SOURCE,
                        AssessmentQuestion.department.in_(seed.ARCHIVE_DEPARTMENTS),
                        AssessmentQuestion.archived_at.is_(None)).all())
        per = {}
        for q in rows:
            q.archived_at, q.archived_by = now, seed.ARCHIVED_BY
            per[q.department] = per.get(q.department, 0) + 1
        db.add(AppSetting(key=seed.ARCHIVE_FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] sample questions archive skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] assessment bank: {len(rows)} sample questions archived "
          + ", ".join(f"{d} {n}" for d, n in sorted(per.items())))
    action_log.record_system("training", "assessment.samples_archived",
                             target_kind="assessment_question",
                             details=[("archived", len(rows))]
                                     + [(d, per.get(d, 0)) for d in seed.ARCHIVE_DEPARTMENTS])


def seed_tb_safety_questions() -> None:
    """⚠ TEMPORARY one-shot (2026-11-17), `services/assessment_seed_tb_nov17.py`:
    the operator's document «ТБ бўйича саволлар» — 20 THEORY questions, no
    expected answers — into the TB bank, which has been empty since its earlier
    questions moved to OKK on 2026-11-09 (so no sitting could be opened). A
    question TB already holds (folded text, archived or not) is skipped. The
    rows and the flag ride ONE transaction. Runs after
    `seed_hr_kaizen_questions` (its TB → OKK move must not take these). Delete
    this function, the module and both calls once the flag reads «done»."""
    import re as _re
    from app.models import AppSetting, AssessmentQuestion
    from app.services import action_log
    from app.services import assessment_seed_tb_nov17 as seed
    fold = lambda t: _re.sub(r"\s+", " ", (t or "").strip().lower())
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == seed.FLAG).first():
            return
        have = {fold(q.text) for q in db.query(AssessmentQuestion).filter(
            AssessmentQuestion.department == seed.DEPARTMENT).all()}
        added = skipped = 0
        for text_ in seed.QUESTIONS:
            if fold(text_) in have:
                skipped += 1
                continue
            have.add(fold(text_))
            db.add(AssessmentQuestion(department=seed.DEPARTMENT, qtype=seed.QTYPE,
                                      text=text_, created_by=seed.SOURCE))
            added += 1
        db.add(AppSetting(key=seed.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] TB safety questions import skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] assessment bank: TB {added} added, {skipped} already there")
    action_log.record_system("training", "assessment.questions_imported",
                             target_kind="assessment_question",
                             details=[("department", seed.DEPARTMENT), ("added", added),
                                      ("answered", 0), ("skipped", skipped),
                                      ("source", seed.SOURCE)])


def seed_production_sap_questions() -> None:
    """⚠ TEMPORARY one-shot (2026-11-17), `services/assessment_seed_production_nov17.py`:
    the operator's SAP file — 10 THEORY questions with their expected answers —
    becomes the Production department's first real questions, and in the SAME
    transaction every SAMPLE question of Production (`assessment.SAMPLE_SOURCE`,
    not yet archived) is ARCHIVED: out of the draw, kept, restorable one by one
    from the bank. A question Production already holds (folded text) is skipped,
    its answer filled in if it has none. Production is left with no PRACTICAL
    question, so no sitting can be opened until 3 are added (the operator chose
    «archive all 12»). The rows and the flag ride ONE transaction. Delete this
    function, the module and both calls once the flag reads «done»."""
    import re as _re
    from datetime import datetime, timezone
    from app.models import AppSetting, AssessmentQuestion
    from app.services import action_log
    from app.services.assessment import SAMPLE_SOURCE
    from app.services import assessment_seed_production_nov17 as seed
    fold = lambda t: _re.sub(r"\s+", " ", (t or "").strip().lower())
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == seed.FLAG).first():
            return
        now = datetime.now(timezone.utc)
        have = {fold(q.text): q for q in db.query(AssessmentQuestion).filter(
            AssessmentQuestion.department == seed.DEPARTMENT).all()}
        added = answered = skipped = 0
        for text_, answer in seed.QUESTIONS:
            q = have.get(fold(text_))
            if q is not None:
                if not (q.answer or "").strip():
                    q.answer = answer
                    answered += 1
                else:
                    skipped += 1
                continue
            row = AssessmentQuestion(department=seed.DEPARTMENT, qtype=seed.QTYPE,
                                     text=text_, answer=answer, created_by=seed.SOURCE)
            db.add(row)
            have[fold(text_)] = row
            added += 1
        samples = (db.query(AssessmentQuestion)
                   .filter(AssessmentQuestion.department == seed.DEPARTMENT,
                           AssessmentQuestion.created_by == SAMPLE_SOURCE,
                           AssessmentQuestion.archived_at.is_(None)).all())
        for q in samples:
            q.archived_at, q.archived_by = now, seed.ARCHIVED_BY
        db.add(AppSetting(key=seed.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] Production SAP questions import skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] assessment bank: Production {added} added, {answered} answers filled, "
          f"{skipped} already there; {len(samples)} sample questions archived")
    action_log.record_system("training", "assessment.questions_imported",
                             target_kind="assessment_question",
                             details=[("department", seed.DEPARTMENT), ("added", added),
                                      ("answered", answered), ("skipped", skipped),
                                      ("source", seed.SOURCE)])
    action_log.record_system("training", "assessment.samples_archived",
                             target_kind="assessment_question",
                             details=[("archived", len(samples)),
                                      (seed.DEPARTMENT, len(samples))])


def replace_tb_questions() -> None:
    """⚠ TEMPORARY one-shot (2026-12-09), `services/assessment_seed_tb_dec09.py`:
    the TB bank is REPLACED — every TB question still in the draw is ARCHIVED
    (kept, restorable one by one from the bank), then the operator's document
    «Меҳнат мухофазаси, техник хавфсизлик, ёнғин хавфсизлик ва СанПиН бўйича
    тест саволлари» — 30 multiple-choice THEORY questions with their answer
    keys — joins it. A question of that document TB already holds in the draw
    (folded text) stays in it, its answer filled in if it has none. Sittings
    already drawn keep their own copies. Runs after `seed_tb_safety_questions`
    (so on a fresh database the 2026-11-17 questions are archived too). The
    archive, the rows and the flag ride ONE transaction. Delete this function,
    the module and both calls once the flag reads «done»."""
    import re as _re
    from datetime import datetime, timezone
    from app.models import AppSetting, AssessmentQuestion
    from app.services import action_log
    from app.services import assessment_seed_tb_dec09 as seed
    fold = lambda t: _re.sub(r"\s+", " ", (t or "").strip().lower())
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == seed.FLAG).first():
            return
        now = datetime.now(timezone.utc)
        new = {fold(t) for t, _ in seed.QUESTIONS}
        live = (db.query(AssessmentQuestion)
                .filter(AssessmentQuestion.department == seed.DEPARTMENT,
                        AssessmentQuestion.archived_at.is_(None)).all())
        have, archived = {}, 0
        for q in live:
            if fold(q.text) in new:
                have[fold(q.text)] = q
                continue
            q.archived_at, q.archived_by = now, seed.ARCHIVED_BY
            archived += 1
        added = answered = skipped = 0
        for text_, answer in seed.QUESTIONS:
            q = have.get(fold(text_))
            if q is not None:
                if not (q.answer or "").strip():
                    q.answer = answer
                    answered += 1
                else:
                    skipped += 1
                continue
            row = AssessmentQuestion(department=seed.DEPARTMENT, qtype=seed.QTYPE,
                                     text=text_, answer=answer, created_by=seed.SOURCE)
            db.add(row)
            have[fold(text_)] = row
            added += 1
        db.add(AppSetting(key=seed.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] TB questions replacement skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] assessment bank: TB {archived} archived; {added} added, "
          f"{answered} answers filled, {skipped} already there")
    action_log.record_system("training", "assessment.questions_archived",
                             target_kind="assessment_question",
                             details=[("department", seed.DEPARTMENT), ("archived", archived),
                                      ("reason", seed.ARCHIVED_BY)])
    action_log.record_system("training", "assessment.questions_imported",
                             target_kind="assessment_question",
                             details=[("department", seed.DEPARTMENT), ("added", added),
                                      ("answered", answered), ("skipped", skipped),
                                      ("source", seed.SOURCE)])


def seed_hr_attestation_questions() -> None:
    """⚠ TEMPORARY one-shot (2026-12-17), `services/assessment_seed_hr_dec17.py`:
    the operator's document «HR бўйича аттестация» — 6 multiple-choice THEORY
    questions with their answer keys and their uz · ru · en translations —
    joins the HR bank; the HR questions already there stay. A question HR
    already holds (folded text, archived or not) is not added again: its
    expected answer and translations are filled in only where it has none.
    Sittings already drawn keep their own copies. The rows and the flag ride
    ONE transaction. Delete this function, the module, its test and both
    calls once the flag reads «done»."""
    import re as _re
    from app.models import AppSetting, AssessmentQuestion
    from app.services import action_log
    from app.services import assessment_seed_hr_dec17 as seed
    fold = lambda t: _re.sub(r"\s+", " ", (t or "").strip().lower())
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == seed.FLAG).first():
            return
        have = {fold(q.text): q for q in db.query(AssessmentQuestion).filter(
            AssessmentQuestion.department == seed.DEPARTMENT).all()}
        added = answered = skipped = 0
        for text_, answer, text_tr, answer_tr in seed.QUESTIONS:
            q = have.get(fold(text_))
            if q is not None:
                touched = False
                if not (q.answer or "").strip():
                    q.answer, touched = answer, True
                if not q.text_tr:
                    q.text_tr, touched = dict(text_tr), True
                if not q.answer_tr:
                    q.answer_tr, touched = dict(answer_tr), True
                if touched:
                    answered += 1
                else:
                    skipped += 1
                continue
            row = AssessmentQuestion(department=seed.DEPARTMENT, qtype=seed.QTYPE,
                                     text=text_, answer=answer,
                                     text_tr=dict(text_tr), answer_tr=dict(answer_tr),
                                     created_by=seed.SOURCE)
            db.add(row)
            have[fold(text_)] = row
            added += 1
        db.add(AppSetting(key=seed.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] HR attestation questions import skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] assessment bank: HR attestation {added} added, "
          f"{answered} filled in, {skipped} already there")
    action_log.record_system("training", "assessment.questions_imported",
                             target_kind="assessment_question",
                             details=[("department", seed.DEPARTMENT), ("added", added),
                                      ("answered", answered), ("skipped", skipped),
                                      ("source", seed.SOURCE)])


def translate_hr_questions() -> None:
    """⚠ TEMPORARY one-shot (2026-12-17), `services/assessment_tr_hr_dec17.py`:
    the 14 HR questions of 2026-11-09 — Cyrillic Uzbek only — get their uz ·
    ru · en translations (the operator: «Translate the 14»). Found among the HR
    questions by the FINGERPRINT of the text they were translated from
    (whitespace folded, case ignored), since production's ids were not read: a
    question edited since is left as it is, an existing translation is never
    overwritten, the answer likewise. A sitting already drawn gets them where
    its copy IS that text (`assessment_items`, by `question_id`), so a judge
    reading in Russian grades in Russian. The rows and the flag ride ONE
    transaction. Delete this function, the module, its test and both calls
    once the flag reads «done»."""
    from app.models import AppSetting, AssessmentItem, AssessmentQuestion
    from app.services import action_log
    from app.services import assessment_tr_hr_dec17 as tr
    by_fp = {text_fp: (n, text_tr, answer_fp, answer_tr)
             for n, text_fp, text_tr, answer_fp, answer_tr in tr.TRANSLATIONS}
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == tr.FLAG).first():
            return
        texts = answers = items = 0
        found = set()
        for q in db.query(AssessmentQuestion).filter(
                AssessmentQuestion.department == tr.DEPARTMENT).all():
            entry = by_fp.get(tr.fingerprint(q.text))
            if entry is None:
                continue
            n, text_tr, answer_fp, answer_tr = entry
            found.add(n)
            if not q.text_tr:
                q.text_tr = dict(text_tr)
                texts += 1
            if q.answer and tr.fingerprint(q.answer) == answer_fp and not q.answer_tr:
                q.answer_tr = dict(answer_tr)
                answers += 1
            for it in db.query(AssessmentItem).filter(AssessmentItem.question_id == q.id).all():
                touched = False
                if tr.fold(it.text) == tr.fold(q.text) and not it.text_tr:
                    it.text_tr = dict(q.text_tr or {}) or None
                    touched = True
                if q.answer_tr and it.answer and tr.fold(it.answer) == tr.fold(q.answer) \
                        and not it.answer_tr:
                    it.answer_tr = dict(q.answer_tr)
                    touched = True
                items += touched
        missing = sorted({e[0] for e in tr.TRANSLATIONS} - found)
        db.add(AppSetting(key=tr.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] HR questions translation skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] assessment bank: HR translated — {texts} questions, {answers} answers, "
          f"{items} drawn copies; not found as written (edited since?): {missing}")
    action_log.record_system("training", "assessment.questions_translated",
                             target_kind="assessment_question",
                             details=[("department", tr.DEPARTMENT), ("questions", texts),
                                      ("answers", answers), ("drawn_copies", items),
                                      ("not_found", ", ".join(map(str, missing)) or "—"),
                                      ("languages", ", ".join(tr.LANGS))])

def seed_assessment_translations() -> None:
    """⚠ TEMPORARY one-shot (2026-12-08), `services/assessment_tr_kaizen_production_dec08.py`:
    the Kaizen and Production questions of the «Nomzodlarni baholash» bank —
    written in Uzbek only — get their translations into the other three UI
    languages (the operator: «translate them into other 3 languages»). Keyed
    by question id AND a fingerprint of the text the translation was made
    from: a question edited since, or not there, is left as it is (its
    translation would no longer be its own); an answer likewise. A sitting
    already drawn gets the same translations where its copy IS that text
    (`assessment_items`, by `question_id`), so a judge reading in Russian
    grades in Russian. Existing translations are never overwritten. The rows
    and the flag ride ONE transaction. Delete this function, the module and
    both calls once the flag reads «done»."""
    import hashlib
    from app.models import AppSetting, AssessmentItem, AssessmentQuestion
    from app.services import action_log
    from app.services import assessment_tr_kaizen_production_dec08 as tr
    fp = lambda t: hashlib.sha256((t or "").encode("utf-8")).hexdigest()[:16]
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == tr.FLAG).first():
            return
        qs = {q.id: q for q in db.query(AssessmentQuestion).filter(
            AssessmentQuestion.id.in_(list(tr.TRANSLATIONS))).all()}
        texts = answers = items = 0
        stale = []
        for qid, (text_fp, text_tr, answer_fp, answer_tr) in tr.TRANSLATIONS.items():
            q = qs.get(qid)
            if q is None or fp(q.text) != text_fp:
                stale.append(qid)
                continue
            if not q.text_tr:
                q.text_tr = dict(text_tr)
                texts += 1
            if answer_tr and q.answer and fp(q.answer) == answer_fp and not q.answer_tr:
                q.answer_tr = dict(answer_tr)
                answers += 1
            for it in db.query(AssessmentItem).filter(AssessmentItem.question_id == qid).all():
                touched = False
                if it.text == q.text and not it.text_tr:
                    it.text_tr = dict(q.text_tr or {}) or None
                    touched = True
                if q.answer_tr and it.answer == q.answer and not it.answer_tr:
                    it.answer_tr = dict(q.answer_tr)
                    touched = True
                items += touched
        db.add(AppSetting(key=tr.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] assessment translations skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] assessment bank translated: {texts} questions, {answers} answers, "
          f"{items} drawn copies; {len(stale)} changed since (left as they are): {stale}")
    action_log.record_system("training", "assessment.questions_translated",
                             target_kind="assessment_question",
                             details=[("questions", texts), ("answers", answers),
                                      ("drawn_copies", items), ("skipped_changed", len(stale)),
                                      ("languages", ", ".join(tr.LANGS))])


def retranslate_kaizen_cases() -> None:
    """⚠ TEMPORARY one-shot (2026-12-11), `services/assessment_tr_kaizen_cases_dec11.py`:
    the Kaizen cases edited in Latin Uzbek on 2026-12-08 — after the morning's
    translations were written — get their uz_cyrl / ru / en translations
    rewritten to the edited text (the operator: «qolgan tillarda ham ushanga
    asosan to'g'irlab yuborgin»). Unlike the 2026-12-08 seed this REPLACES a
    translation, so it writes only where the question's text is the one
    translated (fingerprint) AND its translation is still the stale one read
    from production (fingerprint of the JSON, keys sorted) — a text edited
    again, or a translation corrected by hand since, is left as it is. A
    sitting's copy is rewritten where its text IS the edited text and its
    translation the stale one or none. The rows and the flag ride ONE
    transaction. Delete this function, the module and both calls once the
    flag reads «done»."""
    import hashlib
    import json
    from app.models import AppSetting, AssessmentItem, AssessmentQuestion
    from app.services import action_log
    from app.services import assessment_tr_kaizen_cases_dec11 as tr
    fp = lambda t: hashlib.sha256((t or "").encode("utf-8")).hexdigest()[:16]
    fpj = lambda d: fp(json.dumps(d or {}, sort_keys=True, ensure_ascii=False))
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == tr.FLAG).first():
            return
        qs = {q.id: q for q in db.query(AssessmentQuestion).filter(
            AssessmentQuestion.id.in_(list(tr.TRANSLATIONS))).all()}
        texts = answers = items = 0
        left = []
        for qid, (text_fp, stale_fp, text_tr, ans_fp, ans_stale_fp, ans_tr) in tr.TRANSLATIONS.items():
            q = qs.get(qid)
            if q is None or fp(q.text) != text_fp:
                left.append(qid)
                continue
            if not q.text_tr or fpj(q.text_tr) == stale_fp:
                q.text_tr = dict(text_tr)
                texts += 1
            else:
                left.append(qid)
            ans_ok = bool(ans_tr) and fp(q.answer) == ans_fp
            if ans_ok and (not q.answer_tr or fpj(q.answer_tr) == ans_stale_fp):
                q.answer_tr = dict(ans_tr)
                answers += 1
            for it in db.query(AssessmentItem).filter(AssessmentItem.question_id == qid).all():
                touched = False
                if it.text == q.text and (not it.text_tr or fpj(it.text_tr) == stale_fp):
                    it.text_tr = dict(text_tr)
                    touched = True
                if ans_ok and it.answer == q.answer and (not it.answer_tr or fpj(it.answer_tr) == ans_stale_fp):
                    it.answer_tr = dict(ans_tr)
                    touched = True
                items += touched
        db.add(AppSetting(key=tr.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] Kaizen case retranslation skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] Kaizen cases retranslated: {texts} questions, {answers} answers, "
          f"{items} drawn copies; left as they are (changed since): {sorted(set(left))}")
    action_log.record_system("training", "assessment.questions_translated",
                             target_kind="assessment_question",
                             details=[("questions", texts), ("answers", answers),
                                      ("drawn_copies", items), ("skipped_changed", len(set(left))),
                                      ("languages", ", ".join(tr.LANGS))])


def fix_kaizen_case_spelling() -> None:
    """⚠ TEMPORARY one-shot (2026-12-11), `services/assessment_spelling_kaizen_dec11.py`:
    the spelling slips in the Latin originals of the Kaizen cases edited on
    2026-12-08 corrected (the operator: «imlo xatolarini ham lotinchada
    tuzatib yubor»). Runs AFTER `retranslate_kaizen_cases`, which is keyed by
    the uncorrected text. A text — or an answer — is replaced only where it is
    still exactly what production held on 2026-12-11 (fingerprint); one edited
    since is left. Drawn sittings keep their copies, as with every bank edit;
    the translations are untouched. The rows and the flag ride ONE
    transaction. Delete this function, the module and both calls once the
    flag reads «done»."""
    import hashlib
    from sqlalchemy import func
    from app.models import AppSetting, AssessmentQuestion
    from app.services import action_log
    from app.services import assessment_spelling_kaizen_dec11 as sp
    fp = lambda t: hashlib.sha256((t or "").encode("utf-8")).hexdigest()[:16]
    by = "Imlo tuzatish (tizim, 2026-12-11)"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter(AppSetting.key == sp.FLAG).first():
            return
        qs = {q.id: q for q in db.query(AssessmentQuestion).filter(
            AssessmentQuestion.id.in_(list(sp.FIXES))).all()}
        texts = answers = 0
        left = []
        for qid, (text_fp, text, ans_fp, answer) in sp.FIXES.items():
            q = qs.get(qid)
            if q is None:
                left.append(qid)
                continue
            touched = False
            if text is not None:
                if fp(q.text) == text_fp:
                    q.text = text
                    texts += 1
                    touched = True
                else:
                    left.append(qid)
            if answer is not None:
                if fp(q.answer) == ans_fp:
                    q.answer = answer
                    answers += 1
                    touched = True
                else:
                    left.append(qid)
            if touched:
                q.updated_at = func.now()
                q.updated_by = by
        db.add(AppSetting(key=sp.FLAG, value="done"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] Kaizen case spelling fix skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] Kaizen cases spelling fixed: {texts} questions, {answers} answers; "
          f"left as they are (changed since): {sorted(set(left))}")
    action_log.record_system("training", "assessment.question_edited",
                             target_kind="assessment_question",
                             details=[("spelling_fixed_questions", texts), ("spelling_fixed_answers", answers),
                                      ("skipped_changed", len(set(left)))])


def seed_hr_contact() -> None:
    """The HR contact job seekers are sent to (docs/registration.md «Job
    seekers go to HR») starts as the one the operator named on 2026-11-09,
    @safiahrrecruiting — written only when NO value is saved, so an admin's
    own contact (or a deliberate blank) is never overwritten, and an admin
    changes it on the Users tab («HR kontakti»). The first write also sets the
    bot's Telegram description once, as a save on that tab would. Never raises."""
    import logging

    from app.services import hr_contact

    log = logging.getLogger(__name__)
    value = hr_contact.normalize("@safiahrrecruiting")
    db = SessionLocal()
    try:
        made = db.execute(text(
            "INSERT INTO app_settings (key, value) VALUES (:k, :v) "
            "ON CONFLICT (key) DO NOTHING RETURNING key"),
            {"k": hr_contact.KEY, "v": value}).first()
        db.commit()
    except Exception:
        db.rollback()
        log.warning("[startup] hr_contact seed failed", exc_info=True)
        return
    finally:
        db.close()
    if not made:
        return
    log.info("[startup] hr_contact seeded: %s", value)
    try:
        from app.telegram_bot import set_bot_descriptions
        if not set_bot_descriptions(value):
            log.warning("[startup] bot description not updated — save «HR kontakti» to retry")
    except Exception:
        log.warning("[startup] bot description update failed", exc_info=True)


# (the index dropped, the identical index on the same column that stays).
# Each pair was one column indexed twice: by the model's `index=True`
# (create_all) and again under a second name — every write paid for both.
_DUP_INDEXES = (
    ("ix_att_batch_cells_upload", "ix_attendance_batch_cells_upload_id"),
    ("ix_att_batch_rows_upload", "ix_attendance_batch_rows_upload_id"),
    ("ix_action_logs_unit", "ix_action_logs_unit_id"),
    ("ix_action_logs_tid", "ix_action_logs_actor_telegram_id"),
    ("ix_ltask_auto_leader", "ix_leader_auto_checks_leader_id"),
    ("ix_ltask_auto_date", "ix_leader_auto_checks_date"),
    ("ix_ltask_auto_manager", "ix_leader_auto_checks_manager_id"),
    ("ix_leader_day_excl_date", "ix_leader_day_exclusions_date"),
    ("ix_leader_cutoff_from", "ix_leader_cutoffs_from_date"),
)


def drop_duplicate_indexes() -> None:
    """2026-11-10: drop nine indexes that duplicate another one exactly.

    An index goes only while its twin EXISTS, so a column is never left
    unindexed. One transaction per index: a busy table (boot_ddl's lock
    timeout) skips that one until the next boot and the rest still go.
    """
    db = SessionLocal()
    try:
        for drop, keep in _DUP_INDEXES:
            try:
                if db.execute(text("SELECT to_regclass(:k) IS NOT NULL"), {"k": keep}).scalar():
                    db.execute(text(f"DROP INDEX IF EXISTS {drop}"))
                db.commit()
            except Exception as exc:  # noqa: BLE001
                db.rollback()
                print(f"[startup] duplicate index {drop} kept: {exc}")
    finally:
        db.close()


# 2026-11-14 speed audit — production's own counters (pg_stat_user_tables):
# `hr_documents` read in full 611k times and never through an index (it had
# only its primary key), `leader_concerns` 161k times (1.75 billion rows), both
# mostly by the bell's every-minute poll and the badges. Small tables, so each
# build takes milliseconds; the boot guard reads them off the catalogue after.
_SPEED_INDEXES = (
    "CREATE INDEX IF NOT EXISTS ix_hr_documents_draft "
    "ON hr_documents (manager_id, date) WHERE status = 'draft'",
    "CREATE INDEX IF NOT EXISTS ix_hr_documents_unit_date ON hr_documents (manager_id, date)",
    "CREATE INDEX IF NOT EXISTS ix_hr_documents_date ON hr_documents (date)",
    "CREATE INDEX IF NOT EXISTS ix_leader_concerns_todo ON leader_concerns (id) WHERE status = 'todo'",
)


def add_speed_audit_indexes() -> None:
    """One transaction per index, so a busy table skips only its own until the
    next boot (boot_ddl's lock timeout). Never raises."""
    db = SessionLocal()
    try:
        for ddl in _SPEED_INDEXES:
            try:
                db.execute(text(ddl))
                db.commit()
            except Exception as exc:  # noqa: BLE001
                db.rollback()
                print(f"[startup] speed index skipped ({ddl.split()[5]}): {exc}")
    finally:
        db.close()


AUDIT_RELOADS_FLAG = "audit_reloads_cleaned_nov11"


def clean_audit_reloads() -> None:
    """`public.audit` stood three times over on 2026-11-11 — its outside
    writer had appended the whole history at each of three loads (25,171 rows,
    8,452 in the newest). Once: keep the newest load, delete the older two
    (`tech_audit.drop_older_loads`, which deletes nothing if an older row has
    no identical twin in the newest load — then the flag stays unset and the
    next start tries again). docs/data-fixes.md. Never raises."""
    from app.services import tech_audit

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=AUDIT_RELOADS_FLAG).first():
            return
        if not tech_audit._probe(db)["present"]:
            return
        deleted, missing = tech_audit.drop_older_loads(db)
        if missing:
            db.rollback()
            print(f"[startup] audit reloads NOT cleaned: {missing} older rows are not in the newest load")
            return
        db.add(AppSetting(key=AUDIT_RELOADS_FLAG, value=str(deleted)))
        db.commit()
        print(f"[startup] audit reloads cleaned: {deleted} rows of older loads deleted")
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] audit reloads clean failed: {exc}")
    finally:
        db.close()


# The operator, 2026-11-13: the new guest Fozilova Dilafruz (head of AXO) sees
# «Smena kunligi» and «Zagruzka fayli» — view only, nothing else. A guest has
# no unit, so «Zagruzka fayli» is granted at «all» (at «own» it would be empty).
# Granted on the PROFILE, so it holds from the moment her request is approved.
# Runs once (flag); finds her by folded name among guest profiles and does
# nothing unless exactly ONE matches. The admins are told either way.
DILAFRUZ_GRANT_FLAG = "oneshot:guest_dilafruz_pages_nov13"
_DILAFRUZ_TOKENS = {"fozilova", "dilafruz"}
_DILAFRUZ_GRANTS = {"page.view.shift-daily": "all", "page.view.production": "all"}


def grant_dilafruz_pages() -> None:
    from app import capabilities
    from app.services.people import fold_name

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=DILAFRUZ_GRANT_FLAG).first():
            return
        found = []
        for p in db.query(RoleProfile).filter(RoleProfile.role == "guest").all():
            names = (p.name, p.name_uz_cyrl, p.name_ru, p.name_en)
            if any(_DILAFRUZ_TOKENS <= set(fold_name(n).split()) for n in names if n):
                found.append(p)
        if len(found) != 1:
            listed = [f"{p.name} · guest:{p.id}" for p in found]
            print(f"[startup] Dilafruz grant: {len(found)} guest profiles match — nothing granted")
            _dm_report("warn", "Fozilova Dilafruz · sahifalar berilmadi",
                       rows=[("🔎", "Mehmon profillari", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da qo'lda bering: «Smena kunligi» va "
                                    "«Zagruzka fayli» (faqat ko'rish).")],
                       open=_REPORT_PERMS)
            return
        prof = found[0]
        key = f"guest:{prof.id}"
        capabilities.apply_profile_perms(
            db, [key], grants=dict(_DILAFRUZ_GRANTS),
            actor_name="system (one-shot 2026-11-13)")
        db.add(AppSetting(key=DILAFRUZ_GRANT_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        reqs = db.query(TelegramUserRole).filter(
            TelegramUserRole.role == "guest", TelegramUserRole.role_id == prof.id).all()
        status = ", ".join(sorted({r.status or "?" for r in reqs})) or "ro'yxatdan o'tmagan"
        print(f"[startup] Dilafruz grant: {key} → {sorted(_DILAFRUZ_GRANTS)}; request: {status}")
        _dm_report("ok", f"{prof.name} · sahifalar berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("🔑", "Endi ochiq", ["Smena kunligi", "Zagruzka fayli"]),
                         ("👁", "Huquq", "faqat ko'rish"),
                         ("📝", "Mehmon so'rovi", status)],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Dilafruz grant failed: {exc}")
        _dm_report("fail", "Fozilova Dilafruz · sahifalar berilmadi", error=exc)
    finally:
        db.close()


# The operator, 2026-11-13 (later the same day): Dilafruz gets «Konteynerlar»
# and nothing else — «Smena kunligi» and «Zagruzka fayli» (granted above) are
# taken back, and «Ojidaniya» (/downtime), which reached her outside those
# grants, is closed for her profile alone with a page DENY, so other guests
# keep whatever their role opens. Same lookup and same «exactly one» rule as
# `grant_dilafruz_pages`; runs once (flag); the admins are told either way.
DILAFRUZ_CONTAINERS_FLAG = "oneshot:guest_dilafruz_containers_nov13"


def _dilafruz_profiles(db) -> list:
    from app.services.people import fold_name
    return [p for p in db.query(RoleProfile).filter(RoleProfile.role == "guest").all()
            if any(_DILAFRUZ_TOKENS <= set(fold_name(n).split())
                   for n in (p.name, p.name_uz_cyrl, p.name_ru, p.name_en) if n)]


def dilafruz_containers_only() -> None:
    from app import capabilities

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=DILAFRUZ_CONTAINERS_FLAG).first():
            return
        found = _dilafruz_profiles(db)
        if len(found) != 1:
            listed = [f"{p.name} · guest:{p.id}" for p in found]
            print(f"[startup] Dilafruz containers: {len(found)} guest profiles match — nothing changed")
            _dm_report("warn", "Fozilova Dilafruz · «Konteynerlar» berilmadi",
                       rows=[("🔎", "Mehmon profillari", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da qo'lda: «Konteynerlar»ni yoqing; "
                                    "«Smena kunligi», «Zagruzka fayli», «Ojidaniya»ni o'chiring.")],
                       open=_REPORT_PERMS)
            return
        prof = found[0]
        key = f"guest:{prof.id}"
        capabilities.apply_profile_perms(
            db, [key],
            grants={"page.view.containers": "all"},
            revokes=["page.view.shift-daily", "page.view.production"],
            denies=["page.view.downtime"],
            actor_name="system (one-shot 2026-11-13)")
        db.add(AppSetting(key=DILAFRUZ_CONTAINERS_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Dilafruz containers: {key} → containers only")
        _dm_report("ok", f"{prof.name} · faqat «Konteynerlar»",
                   status="Sahifalar almashtirildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("🔑", "Berildi", "Konteynerlar"),
                         ("🚫", "Olib tashlandi", ["Smena kunligi", "Zagruzka fayli", "Ojidaniya"])],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Dilafruz containers failed: {exc}")
        _dm_report("fail", "Fozilova Dilafruz · «Konteynerlar» berilmadi", error=exc)
    finally:
        db.close()


# ── Fozilova Dilafruz → «Konteyner berish» (docs/data-fixes.md) ──────────────
# 2026-11-14, the operator: «show this page for Fozilova Dilafruz, she is the
# member of AXO and she has to create the requests». Her guest profile gets
# `page.view.container-flow`; what she already holds is untouched.
DILAFRUZ_FLOW_FLAG = "oneshot:guest_dilafruz_container_flow_nov14"


def dilafruz_container_flow() -> None:
    from app import capabilities

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=DILAFRUZ_FLOW_FLAG).first():
            return
        found = _dilafruz_profiles(db)
        if len(found) != 1:
            listed = [f"{p.name} · guest:{p.id}" for p in found]
            print(f"[startup] Dilafruz container flow: {len(found)} guest profiles match — nothing changed")
            _dm_report("warn", "Fozilova Dilafruz · «Konteyner berish» berilmadi",
                       rows=[("🔎", "Mehmon profillari", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da qo'lda «Konteyner berish» sahifasini yoqing.")],
                       open=_REPORT_PERMS)
            return
        prof = found[0]
        key = f"guest:{prof.id}"
        capabilities.apply_profile_perms(
            db, [key], grants={"page.view.container-flow": "all"},
            actor_name="system (one-shot 2026-11-14)")
        db.add(AppSetting(key=DILAFRUZ_FLOW_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Dilafruz container flow: {key} → page.view.container-flow")
        _dm_report("ok", f"{prof.name} · «Konteyner berish»",
                   status="AXO sahifasi berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("🔑", "Qila oladi", ["konteyner berish", "qo'lda so'rov",
                                                "nizoni hal qilish"])],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Dilafruz container flow failed: {exc}")
        _dm_report("fail", "Fozilova Dilafruz · «Konteyner berish» berilmadi", error=exc)
    finally:
        db.close()


# ── Nuriddin aka → «Konteyner berish» as Logistics (docs/data-fixes.md) ──────
# 2026-11-14, the operator: AXO «has to choose Nuriddin aka, he is the guy from
# logistics, and Nuriddin aka has to choose the brigadirs». His «Kutish
# mas'uli» profile gets `page.view.container-logistics` — which also makes him
# an addressee AXO can pick. What he already holds is untouched.
NURIDDIN_LOGISTICS_FLAG = "oneshot:idle_owner_nuriddin_container_logistics_nov14"
# 2026-11-16, the operator: «add the container app like for Nuriddin — Yusuf aka
# is the same person as Nuriddin, and Fozilova Dilafruz can choose two people».
# The same grant on the ONE «Kutish mas'uli» profile whose name holds «Yusuf»;
# it makes him the second addressee AXO picks from.
YUSUF_LOGISTICS_FLAG = "oneshot:idle_owner_yusuf_container_logistics_nov16"


def _idle_owner_profiles(db, token: str) -> list:
    """«Kutish mas'uli» profiles whose name (any language) holds `token` as a word."""
    from app.services.people import fold_name
    return [p for p in db.query(RoleProfile).filter(RoleProfile.role == "idle-owner").all()
            if any(token in fold_name(n).split()
                   for n in (p.name, p.name_uz_cyrl, p.name_ru, p.name_en) if n)]


def yusuf_container_logistics() -> None:
    from app import capabilities

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=YUSUF_LOGISTICS_FLAG).first():
            return
        found = _idle_owner_profiles(db, "yusuf")
        if len(found) != 1:
            listed = [f"{p.name} · idle-owner:{p.id}" for p in found]
            print(f"[startup] Yusuf logistics: {len(found)} idle-owner profiles match — nothing changed")
            _dm_report("warn", "Yusuf aka · «Konteyner berish» (logistika) berilmadi",
                       rows=[("🔎", "«Kutish mas'uli» profillari", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da qo'lda «Konteyner berish — logistika» "
                                    "sahifasini yoqing.")],
                       open=_REPORT_PERMS)
            return
        prof = found[0]
        key = f"idle-owner:{prof.id}"
        capabilities.apply_profile_perms(
            db, [key], grants={"page.view.container-logistics": "all"},
            actor_name="system (one-shot 2026-11-16)")
        db.add(AppSetting(key=YUSUF_LOGISTICS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Yusuf logistics: {key} → page.view.container-logistics")
        _dm_report("ok", f"{prof.name} · «Konteyner berish» (logistika)",
                   status="Logistika sahifasi berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("📨", "AXO so'rovni yuborishi mumkin", ["Nuriddin aka", "Yusuf aka"])],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Yusuf logistics failed: {exc}")
        _dm_report("fail", "Yusuf aka · «Konteyner berish» (logistika) berilmadi", error=exc)
    finally:
        db.close()


def _nuriddin_profiles(db) -> list:
    from app.services.people import fold_name
    return [p for p in db.query(RoleProfile).filter(RoleProfile.role == "idle-owner").all()
            if any("nuriddin" in fold_name(n).split()
                   for n in (p.name, p.name_uz_cyrl, p.name_ru, p.name_en) if n)]


def nuriddin_container_logistics() -> None:
    from app import capabilities

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=NURIDDIN_LOGISTICS_FLAG).first():
            return
        found = _nuriddin_profiles(db)
        if len(found) != 1:
            listed = [f"{p.name} · idle-owner:{p.id}" for p in found]
            print(f"[startup] Nuriddin logistics: {len(found)} idle-owner profiles match — nothing changed")
            _dm_report("warn", "Nuriddin aka · «Konteyner berish» (logistika) berilmadi",
                       rows=[("🔎", "«Kutish mas'uli» profillari", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da qo'lda «Konteyner berish — logistika» "
                                    "sahifasini yoqing.")],
                       open=_REPORT_PERMS)
            return
        prof = found[0]
        key = f"idle-owner:{prof.id}"
        capabilities.apply_profile_perms(
            db, [key], grants={"page.view.container-logistics": "all"},
            actor_name="system (one-shot 2026-11-14)")
        db.add(AppSetting(key=NURIDDIN_LOGISTICS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Nuriddin logistics: {key} → page.view.container-logistics")
        _dm_report("ok", f"{prof.name} · «Konteyner berish» (logistika)",
                   status="Logistika sahifasi berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("🔄", "Tartib", "AXO so'rovini u qabul qilib, brigadirlarga taqsimlaydi")],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Nuriddin logistics failed: {exc}")
        _dm_report("fail", "Nuriddin aka · «Konteyner berish» (logistika) berilmadi", error=exc)
    finally:
        db.close()


# ── 18 Nov: Davron Kuldimirodov → «Konteyner berish» like Nuriddin aka ──────
# The operator, 2026-11-18: «I added Davron Kuldimirodov, make the container
# app the same as Nuriddin's». Nuriddin's container access is his PERSONAL
# grants (`page.view.container-*`, the Logistics page first of all), so those
# are copied onto Davron's profile — which also makes him an addressee AXO can
# pick and one of «Hammasi» (a request to every logistics person). His profile
# is the one live profile named «Davron …» — a «Kuldimurodov» spelling first,
# leaders (Verifix's, never added by hand) last; anything else changes nothing
# and tells the admins, and the step tries again on the next start.
DAVRON_LOGISTICS_FLAG = "oneshot:davron_container_logistics_nov18"


def _davron_profile(db):
    """(profile, candidates): the one profile to grant, or None + who matched."""
    from app.services.people import fold_name

    def toks(p):
        return {t for n in (p.name, p.name_uz_cyrl, p.name_ru, p.name_en) if n
                for t in fold_name(n).split()}

    def surname(ts):        # Qo'ldimurodov / Kuldimurodov / Kuldimirodov
        return any(t.replace("q", "k").replace("o", "u").startswith("kuldim") for t in ts)

    pool = [p for p in db.query(RoleProfile).filter(RoleProfile.ended_on.is_(None)).all()
            if any(t.startswith("davron") for t in toks(p))]
    named = [p for p in pool if surname(toks(p))]
    for group in (named, [p for p in named if p.role != "leader"],
                  [] if named else [p for p in pool if p.role != "leader"]):
        if len(group) == 1:
            return group[0], pool
    return None, pool


def _nuriddin_container_grants(db) -> dict:
    """Nuriddin aka's own container grants — the Logistics page always among
    them — to copy onto another logistics person (Davron, Alisher)."""
    from app import capabilities
    from app.services import container_flow as flow
    grants = {flow.LOGISTICS_CAP: "all"}
    held = {p["key"] for p in flow.logistics_people(db)}
    nur = [k for k in (f"idle-owner:{p.id}" for p in _nuriddin_profiles(db)) if k in held]
    if len(nur) == 1:
        for cap, v in capabilities.perms_for_profile(db, nur[0]).items():
            if cap.startswith("page.view.container") and v["mode"] == "grant":
                grants[cap] = v["scope"]
    return grants


def davron_container_logistics() -> None:
    from app import capabilities
    from app.identity import profile_holders
    from app.services import container_flow as flow

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=DAVRON_LOGISTICS_FLAG).first():
            return
        prof, pool = _davron_profile(db)
        if prof is None:
            listed = [f"{p.name} · {p.role}:{p.id}" for p in pool]
            print(f"[startup] Davron logistics: {len(pool)} profiles named Davron — nothing changed")
            _dm_report("warn", "Davron Kuldimirodov · «Konteyner berish» (logistika) berilmadi",
                       rows=[("🔎", "«Davron» nomli profillar", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da qo'lda «Konteyner berish — logistika» "
                                    "sahifasini yoqing.")],
                       open=_REPORT_PERMS)
            return
        key = f"{prof.role}:{prof.id}"
        grants = _nuriddin_container_grants(db)
        capabilities.apply_profile_perms(
            db, [key], grants=grants, actor_name="system (one-shot 2026-11-18)")
        db.add(AppSetting(key=DAVRON_LOGISTICS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        tg = len(profile_holders(db, key))
        names = [p["name"] for p in flow.logistics_people(db)]
        print(f"[startup] Davron logistics: {key} → {sorted(grants)} (Telegram: {tg})")
        _dm_report("ok", f"{prof.name} · «Konteyner berish» (logistika)",
                   status="Logistika sahifasi berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("📲", "Telegram", f"{tg} ta akkaunt" if tg else "ulanmagan"),
                         ("📨", "AXO so'rovni yuborishi mumkin", names)],
                   notes=[] if tg else [("⚠️", "Profilga hali hech kim ulanmagan — xabarlar bormaydi.")],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Davron logistics failed: {exc}")
        _dm_report("fail", "Davron Kuldimirodov · «Konteyner berish» (logistika) berilmadi", error=exc)
    finally:
        db.close()


# ── 19 Nov: «Jo'natish jadvali» seeded from the workbook (docs/containers-flow.md)
# The operator sent «Отправка контейнер крышка соат бўйича день ва ночь смена»:
# six dispatch areas, their containers and lids a shift, three packing rounds.
# Written once into the empty schedule; AXO and the admins keep it from there.
CONTAINER_SEND_SEED_FLAG = "oneshot:container_send_areas_seed_nov19"


def seed_container_send_areas() -> None:
    from app.services import container_flow as flow
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_SEND_SEED_FLAG).first():
            return
        n = flow.seed_send_areas(db)
        db.add(AppSetting(key=CONTAINER_SEND_SEED_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] container send areas: {n} seeded")
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container send areas seed failed: {exc}")
    finally:
        db.close()


# ── 18 Nov: no idle time for Davron (docs/data-fixes.md) ────────────────────
# The operator, 2026-11-18, right after the container step above: «remove from
# him idle time». His profile is DENIED the two ojidaniya pages — /downtime
# (with «Kutish yechimlari» on it) and /idle-cell — whatever his role opens,
# and any ojidaniya category he answers for is released (no owner), so no
# «Kutish yechimlari» reminder reaches him either. The container access stays.
# Runs after `davron_container_logistics`; no profile found → nothing, the
# admins are told, and it tries again on the next start.
DAVRON_NO_IDLE_FLAG = "oneshot:davron_no_idle_time_nov18"
DAVRON_IDLE_PAGES = ("downtime", "idle-cell")


def davron_no_idle_time() -> None:
    from app import capabilities
    from app.services import idle_scope

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=DAVRON_NO_IDLE_FLAG).first():
            return
        prof, pool = _davron_profile(db)
        if prof is None:
            listed = [f"{p.name} · {p.role}:{p.id}" for p in pool]
            print(f"[startup] Davron idle time: {len(pool)} profiles named Davron — nothing changed")
            _dm_report("warn", "Davron Kuldimirodov · «Ojidaniya» yopilmadi",
                       rows=[("🔎", "«Davron» nomli profillar", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da «Ojidaniya» va «Yacheyka ojidaniyasi» "
                                    "sahifalarini qo'lda o'chiring.")],
                       open=_REPORT_PERMS)
            return
        key = f"{prof.role}:{prof.id}"
        capabilities.apply_profile_perms(
            db, [key], denies=[capabilities.page_cap(pg) for pg in DAVRON_IDLE_PAGES],
            actor_name="system (one-shot 2026-11-18)")
        released = idle_scope.categories_of(db, key)
        for cat in released:
            idle_scope.set_owner(db, cat, None)
        db.add(AppSetting(key=DAVRON_NO_IDLE_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        closed = sorted(capabilities.denied_pages_for_profile(db, key))
        print(f"[startup] Davron idle time: {key} denied {closed}, released {released or '—'}")
        pages = {"downtime": "Ojidaniya", "idle-cell": "Yacheyka ojidaniyasi"}
        _dm_report("ok", f"{prof.name} · «Ojidaniya» yopildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("🚫", "Yopilgan sahifalar", [pages.get(c, c) for c in closed]),
                         ("♻️", "Bo'shatilgan toifalar", released)],
                   notes=([("⚠️", "Bu admin profili — adminlarga taqiq ishlamaydi.")]
                          if prof.role == "admin" else [])
                         + [("ℹ️", "«Konteyner berish» (logistika) o'z joyida.")],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Davron idle time failed: {exc}")
        _dm_report("fail", "Davron Kuldimirodov · «Ojidaniya» yopilmadi", error=exc)
    finally:
        db.close()


# ── 20 Nov: Maksudov Alisher → «Konteyner berish» like Davron ───────────────
# The operator, 2026-11-20: «Maksudov Alisher can you add the container page
# for him» — asked which, he picked «Logistics, like Davron». Nuriddin aka's
# personal container grants (`_nuriddin_container_grants`) are copied onto
# his profile, which makes him an addressee AXO can pick and one of «Hammasi».
# He is a brigadir («Снабжение 2-смена»), so his «Qabul» stays as it is.
# A brigadir's profile is his UNIT (`supervisor:<managers.id>`, the name on
# `managers`), so he is looked for among live units AND live role profiles: the
# ONE whose name carries both «Maksudov» (any spelling: Maqsudov, Максудов) and
# «Alisher» — Verifix's leaders last; no match or several change nothing, the
# admins are told, and the step tries again on the next start. Never a bare
# «Alisher»: there are many.
ALISHER_LOGISTICS_FLAG = "oneshot:alisher_container_logistics_nov20"


def _alisher_profile(db):
    """(profile, candidates): the one profile to grant — a brigadir's unit as
    role «supervisor» with the unit's id, else a role profile — or None + who
    matched («name · key»)."""
    from types import SimpleNamespace

    from app.services.people import fold_name

    def named(*names):
        ts = {t for n in names if n for t in fold_name(n).split()}
        return (any(t.startswith("alisher") for t in ts)
                and any(t.replace("q", "k").startswith("maksud") for t in ts))

    units = [SimpleNamespace(name=m.name, role="supervisor", id=m.id)
             for m in db.query(Manager).filter(Manager.archived.is_(False)).all() if named(m.name)]
    profs = [p for p in db.query(RoleProfile).filter(RoleProfile.ended_on.is_(None)).all()
             if named(p.name, p.name_uz_cyrl, p.name_ru, p.name_en)]
    pool = units + profs
    for group in (pool, [p for p in pool if p.role != "leader"]):
        if len(group) == 1:
            return group[0], [f"{p.name} · {p.role}:{p.id}" for p in pool]
    return None, [f"{p.name} · {p.role}:{p.id}" for p in pool]


def alisher_container_logistics() -> None:
    from app import capabilities
    from app.identity import profile_holders
    from app.services import container_flow as flow

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ALISHER_LOGISTICS_FLAG).first():
            return
        prof, listed = _alisher_profile(db)
        if prof is None:
            print(f"[startup] Alisher logistics: {len(listed)} profiles named Maksudov Alisher — nothing changed")
            _dm_report("warn", "Maksudov Alisher · «Konteyner berish» (logistika) berilmadi",
                       rows=[("🔎", "«Maksudov Alisher» nomli profillar", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da qo'lda «Konteyner berish — logistika» "
                                    "sahifasini yoqing.")],
                       open=_REPORT_PERMS)
            return
        key = f"{prof.role}:{prof.id}"
        grants = _nuriddin_container_grants(db)
        capabilities.apply_profile_perms(
            db, [key], grants=grants, actor_name="system (one-shot 2026-11-20)")
        db.add(AppSetting(key=ALISHER_LOGISTICS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        tg = len(profile_holders(db, key))
        names = [p["name"] for p in flow.logistics_people(db)]
        print(f"[startup] Alisher logistics: {key} → {sorted(grants)} (Telegram: {tg})")
        _dm_report("ok", f"{prof.name} · «Konteyner berish» (logistika)",
                   status="Logistika sahifasi berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("📲", "Telegram", f"{tg} ta akkaunt" if tg else "ulanmagan"),
                         ("📨", "AXO so'rovni yuborishi mumkin", names)],
                   notes=[] if tg else [("⚠️", "Profilga hali hech kim ulanmagan — xabarlar bormaydi.")],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Alisher logistics failed: {exc}")
        _dm_report("fail", "Maksudov Alisher · «Konteyner berish» (logistika) berilmadi", error=exc)
    finally:
        db.close()


# ── 22 Nov: Karimov Asqar → containers like Maksudov Alisher, no idle time ───
# The operator, 2026-11-22: «Karimov Asqar can you make his profile same with
# Maksudov Alisher for container app, and remove IDLE time from his page».
#   - Containers: Alisher's OWN container grants as they stand today
#     (`page.view.container*` — the logistics page, the board «Konteynerlar»
#     the 21 Nov step gave every logistics person, anything since), read off
#     his live profile; Nuriddin aka's if Alisher cannot be found. The
#     logistics page is always among them, so Asqar becomes an addressee AXO
#     can pick and one of «Hammasi».
#   - No idle time: Davron's step (`DAVRON_IDLE_PAGES`) — /downtime and
#     /idle-cell DENIED to his profile whatever its role opens, and any
#     ojidaniya category he answers for released (no owner), so no «Kutish
#     yechimlari» reminder reaches him either.
# His profile is the ONE live unit or role profile whose name carries both
# «Karimov» and «Asqar» (Askar, Асқар, Аскар) — Verifix's leaders last; none
# or several change nothing, the admins are told, and it tries again on the
# next start. Never a bare «Asqar» or «Karimov»: Abdukarimov folds apart.
ASQAR_FLAG = "oneshot:asqar_containers_no_idle_nov22"


def _asqar_profile(db):
    """(profile, candidates): the one profile to change, or None + who matched
    («name · key»). A brigadir's unit counts as role «supervisor»."""
    from types import SimpleNamespace

    from app.services.people import fold_name

    def named(*names):
        ts = {t.replace("q", "k") for n in names if n for t in fold_name(n).split()}
        return any(t.startswith("karimov") for t in ts) and any(t.startswith("askar") for t in ts)

    units = [SimpleNamespace(name=m.name, role="supervisor", id=m.id)
             for m in db.query(Manager).filter(Manager.archived.is_(False)).all() if named(m.name)]
    profs = [p for p in db.query(RoleProfile).filter(RoleProfile.ended_on.is_(None)).all()
             if named(p.name, p.name_uz_cyrl, p.name_ru, p.name_en)]
    pool = units + profs
    listed = [f"{p.name} · {p.role}:{p.id}" for p in pool]
    for group in (pool, [p for p in pool if p.role != "leader"]):
        if len(group) == 1:
            return group[0], listed
    return None, listed


def asqar_containers_no_idle() -> None:
    from app import capabilities
    from app.identity import profile_holders
    from app.services import container_flow as flow
    from app.services import idle_scope

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ASQAR_FLAG).first():
            return
        prof, listed = _asqar_profile(db)
        if prof is None:
            print(f"[startup] Asqar containers/idle: {len(listed)} profiles named Karimov Asqar — nothing changed")
            _dm_report("warn", "Karimov Asqar · konteynerlar va «Ojidaniya» o'zgarmadi",
                       rows=[("🔎", "«Karimov Asqar» nomli profillar", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da Maksudov Alisherniki kabi konteyner "
                                    "sahifalarini yoqing va «Ojidaniya», «Yacheyka ojidaniyasi»ni o'chiring.")],
                       open=_REPORT_PERMS)
            return
        key = f"{prof.role}:{prof.id}"
        # Alisher's own container grants — the source the operator named
        source, grants = "Maksudov Alisher", {}
        ali, _l = _alisher_profile(db)
        if ali is not None:
            for cap, v in capabilities.perms_for_profile(db, f"{ali.role}:{ali.id}").items():
                if cap.startswith("page.view.container") and v["mode"] == "grant":
                    grants[cap] = v["scope"]
        if flow.LOGISTICS_CAP not in grants:
            source, grants = "Nuriddin aka", _nuriddin_container_grants(db)
        capabilities.apply_profile_perms(
            db, [key], grants=grants, denies=[capabilities.page_cap(pg) for pg in DAVRON_IDLE_PAGES],
            actor_name="system (one-shot 2026-11-22)")
        released = idle_scope.categories_of(db, key)
        for cat in released:
            idle_scope.set_owner(db, cat, None)
        db.add(AppSetting(key=ASQAR_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        closed = sorted(capabilities.denied_pages_for_profile(db, key))
        tg = len(profile_holders(db, key))
        print(f"[startup] Asqar containers/idle: {key} → {sorted(grants)} (as {source}), "
              f"denied {closed}, released {released or '—'} (Telegram: {tg})")
        pages = {"downtime": "Ojidaniya", "idle-cell": "Yacheyka ojidaniyasi"}
        _dm_report("ok", f"{prof.name} · konteynerlar {source}niki kabi, «Ojidaniya» yopildi",
                   status="Logistika sahifasi berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("📦", "Berilgan sahifalar", sorted(grants)),
                         ("🚫", "Yopilgan sahifalar", [pages.get(c, c) for c in closed]),
                         ("♻️", "Bo'shatilgan toifalar", released),
                         ("📲", "Telegram", f"{tg} ta akkaunt" if tg else "ulanmagan")],
                   notes=([("⚠️", "Bu admin profili — adminlarga taqiq ishlamaydi.")]
                          if prof.role == "admin" else [])
                         + ([] if tg else [("⚠️", "Profilga hali hech kim ulanmagan — xabarlar bormaydi.")]),
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Asqar containers/idle failed: {exc}")
        _dm_report("fail", "Karimov Asqar · konteynerlar va «Ojidaniya» o'zgarmadi", error=exc)
    finally:
        db.close()


# ── 1 Dec: Mamatov Jumanazar → the same access as Maksudov Alisher ───────────
# The operator, 2026-12-01: «can you give access same access for Mamatov
# Jumanazar like Maksudov Alisher». Both are guest profiles (Alisher's became
# one after 20 Nov), so what tells them apart is the PERSONAL entries on the
# position — and those are MIRRORED, as «Shaxsiy vakolatlar»'s copy does:
# Alisher's grants with their scopes and his blocks, AS THEY STAND on his live
# profile, and anything Jumanazar held beyond them cleared (he held nothing).
# That day: «Konteyner taqsimlash» (the Logistics page, so he becomes one of
# the logistics people a request reaches) and «Konteynerlar», with /downtime
# and /idle-cell closed. A profile closed out of /downtime answers for no
# ojidaniya category either (Davron's and Asqar's rule) — any he had is
# released. On the POSITION, never the login, so it holds in a browser and the
# Android app too. His profile is the ONE live unit or role profile whose name
# carries both «Mamatov» and «Jumanazar» — Verifix's leaders last; none or
# several, or no Alisher to copy from, change nothing: the admins are told and
# it tries again on the next start.
JUMANAZAR_FLAG = "oneshot:jumanazar_like_alisher_dec01"


def _jumanazar_profile(db):
    """(profile, candidates): the one profile to change, or None + who matched
    («name · key»). A brigadir's unit counts as role «supervisor»."""
    from types import SimpleNamespace

    from app.services.people import fold_name

    def named(*names):
        ts = {t for n in names if n for t in fold_name(n).split()}
        return any(t.startswith("mamatov") for t in ts) and any(t.startswith("jumanazar") for t in ts)

    units = [SimpleNamespace(name=m.name, role="supervisor", id=m.id)
             for m in db.query(Manager).filter(Manager.archived.is_(False)).all() if named(m.name)]
    profs = [p for p in db.query(RoleProfile).filter(RoleProfile.ended_on.is_(None)).all()
             if named(p.name, p.name_uz_cyrl, p.name_ru, p.name_en)]
    pool = units + profs
    listed = [f"{p.name} · {p.role}:{p.id}" for p in pool]
    for group in (pool, [p for p in pool if p.role != "leader"]):
        if len(group) == 1:
            return group[0], listed
    return None, listed


def jumanazar_like_alisher() -> None:
    from app import capabilities
    from app.identity import profile_holders
    from app.services import idle_scope

    title = "Mamatov Jumanazar · vakolatlar Maksudov Alisherniki kabi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=JUMANAZAR_FLAG).first():
            return
        prof, listed = _jumanazar_profile(db)
        ali, ali_listed = _alisher_profile(db)
        source = capabilities.perms_for_profile(db, f"{ali.role}:{ali.id}") if ali is not None else {}
        if prof is None or not source:
            # an empty source is never mirrored: it would strip the target bare
            print(f"[startup] Jumanazar like Alisher: {len(listed)} profiles named Mamatov Jumanazar, "
                  f"{len(source)} entries on Alisher — nothing changed")
            _dm_report("warn", title + " — berilmadi",
                       rows=[("🔎", "«Mamatov Jumanazar» nomli profillar", listed or "mos kelmadi"),
                             ("🔎", "«Maksudov Alisher» nomli profillar", ali_listed or "mos kelmadi"),
                             ("📋", "Alisherning shaxsiy vakolatlari", f"{len(source)} ta")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da Maksudov Alisherni tanlab, «Nusxalash» orqali "
                                    "Mamatov Jumanazarga bering.")],
                       open=_REPORT_PERMS)
            return
        key = f"{prof.role}:{prof.id}"
        grants = {cap: v["scope"] for cap, v in source.items() if v["mode"] == "grant"}
        denies = sorted(cap for cap, v in source.items() if v["mode"] == "deny")
        extra = sorted(set(capabilities.perms_for_profile(db, key)) - set(source))
        capabilities.apply_profile_perms(
            db, [key], grants=grants, denies=denies, revokes=extra,
            actor_name="system (one-shot 2026-12-01)")
        closed = sorted(capabilities.denied_pages_for_profile(db, key))
        released = idle_scope.categories_of(db, key) if "downtime" in closed else []
        for cat in released:
            idle_scope.set_owner(db, cat, None)
        db.add(AppSetting(key=JUMANAZAR_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        tg = len(profile_holders(db, key))
        print(f"[startup] Jumanazar like Alisher: {key} ← {ali.role}:{ali.id}: {sorted(grants)}, "
              f"denied {closed}, cleared {extra or '—'}, released {released or '—'} (Telegram: {tg})")
        pages = {"downtime": "Ojidaniya", "idle-cell": "Yacheyka ojidaniyasi"}
        _dm_report("ok", title,
                   status="Vakolatlar nusxalandi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("👤", "Namuna", _report_who(ali)),
                         ("📦", "Berilgan vakolatlar", sorted(grants)),
                         ("🚫", "Yopilgan sahifalar", [pages.get(c, c) for c in closed]),
                         ("🧹", "Olib tashlangan (Alisherda yo'q)", extra),
                         ("♻️", "Bo'shatilgan toifalar", released),
                         ("📲", "Telegram", f"{tg} ta akkaunt" if tg else "ulanmagan")],
                   notes=([("⚠️", "Rollari har xil — rol ochadigan sahifalar farq qilishi mumkin.")]
                          if prof.role != ali.role else [])
                         + ([] if tg else [("⚠️", "Profilga hali hech kim ulanmagan — xabarlar bormaydi.")]),
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Jumanazar like Alisher failed: {exc}")
        _dm_report("fail", title + " — berilmadi", error=exc)
    finally:
        db.close()


# ── 1 Dec: a guest profile for Abdullayev Hasan, «Oshxona» and nothing else ──
# The operator, 2026-12-01: «Create a guest account for "ABDULLAYEV HASAN
# QUDDUS O'G'LI" and block all permissions and give permission for the kitchen
# app. Only the Kitchen app nothing else.» A guest profile as the Profiles tab
# makes one (with its browser login), or the ONE live guest already bearing the
# name; on the POSITION: «Oshxona» granted, every page the guest role opens
# today blocked, any other entry cleared. He claims it at registration (the
# guest picker) or by the browser login an admin reads on his profile page.
# Several live guests of that name change nothing: the admins are told and it
# tries again on the next start.
HASAN_FLAG = "oneshot:hasan_abdullayev_kitchen_dec01"
HASAN_NAME = "Abdullayev Hasan Quddus O'g'li"


def hasan_kitchen_guest() -> None:
    from app import capabilities, web_auth
    from app.permissions import get_page_access
    from app.services import org_chart
    from app.services.people import fold_name

    title = "Abdullayev Hasan · mehmon, faqat «Oshxona»"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=HASAN_FLAG).first():
            return
        same = [p for p in db.query(RoleProfile).filter(
                    RoleProfile.role == "guest", RoleProfile.ended_on.is_(None)).all()
                if fold_name(p.name) == fold_name(HASAN_NAME)]
        if len(same) > 1:
            print(f"[startup] Hasan kitchen guest: {len(same)} guests of that name — nothing changed")
            _dm_report("warn", title + " — berilmadi",
                       rows=[("🔎", "Shu nomdagi mehmon profillari", [f"{p.name} · guest:{p.id}" for p in same])],
                       notes=[("👉", "Ortiqchasini o'chiring yoki «Shaxsiy vakolatlar»da faqat «Oshxona»ni bering.")],
                       open=_REPORT_PERMS)
            return
        made = not same
        prof = same[0] if same else RoleProfile(role="guest", name=HASAN_NAME)
        if made:
            db.add(prof)
            db.flush()
        key = f"guest:{prof.id}"
        if made:
            web_auth.ensure_login(db, key)
        kitchen = capabilities.page_cap("kitchen")
        denies = sorted(capabilities.page_cap(p)
                        for p in org_chart.page_baseline("guest", get_page_access(db)) if p != "kitchen")
        extra = sorted(set(capabilities.perms_for_profile(db, key)) - {kitchen, *denies})
        capabilities.apply_profile_perms(
            db, [key], grants={kitchen: "all"}, denies=denies, revokes=extra,
            actor_name="system (one-shot 2026-12-01)", commit=False)
        db.add(AppSetting(key=HASAN_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Hasan kitchen guest: {key} ({'created' if made else 'existing'}), "
              f"kitchen granted, denied {denies or '—'}, cleared {extra or '—'}")
        _dm_report("ok", title,
                   status="Profil yaratildi" if made else "Mavjud profil sozlandi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("📦", "Berilgan", ["Oshxona"]),
                         ("🚫", "Yopilgan sahifalar", denies),
                         ("🧹", "Olib tashlangan", extra)],
                   notes=[("👉", "U ro'yxatdan o'tishda «Mehmon» tanlab shu profilni oladi yoki "
                                "profil sahifasidagi brauzer loginidan kiradi.")],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Hasan kitchen guest failed: {exc}")
        _dm_report("fail", title + " — berilmadi", error=exc)
    finally:
        db.close()


# ── 1 Dec: Artikova Masuda's eclair lines at A2733 → group B ────────────────
# The operator, 2026-12-01: «this is the products of Artikova Masuda can you
# make this products for A2733 B team for her workload file» — the five lines
# below (SAP code at Команда A2733) carry the letter B, as the catalog's bulk
# editor would set it: the unit's catalog frozen first, so the change counts
# from the shift in progress and no past day re-splits (docs/production-catalog.md).
# A group is not part of a line's quantity key, so no typed quantity moves.
ARTIKOVA_A2733_B_FLAG = "oneshot:artikova_a2733_group_b_dec01"
ARTIKOVA_A2733_B_WC = "A2733"
ARTIKOVA_A2733_B_CODES = ("S00001104", "S00001103", "S00001105", "S00001197", "F00000437")
# Each of the five stands TWICE at A2733: the Опер. 0040 lines (341 / 288 s)
# and the Опер. 0020 lines (149 / 182 s). The operator's screenshot is the
# 0020 copy, read on production as ids 602–606; the 0040 copy keeps no letter.
ARTIKOVA_A2733_B_OP = "0020"


def artikova_a2733_group_b() -> None:
    from app.models import Cell, PPProduct
    from app.services import action_log, pp_catalog
    from app.services.people import fold_name

    title = "Artikova Masuda · A2733 pozitsiyalari B guruhiga"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ARTIKOVA_A2733_B_FLAG).first():
            return
        want = fold_name("Artikova Masuda").replace("kh", "x")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name).replace("kh", "x") == want]
        if len(units) != 1:
            print(f"[startup] Artikova A2733 → B: {len(units)} units match — nothing changed")
            _dm_report("warn", title + " — berilmadi",
                       rows=[("🔎", "«Artikova Masuda» bo'limlari", [m.name for m in units] or "topilmadi")],
                       open=_REPORT_PRODUCTION)
            return
        mid = units[0].id
        prods = (db.query(PPProduct)
                 .filter(PPProduct.manager_id == mid,
                         PPProduct.work_center == ARTIKOVA_A2733_B_WC,
                         PPProduct.sap_code.in_(ARTIKOVA_A2733_B_CODES),
                         PPProduct.op == ARTIKOVA_A2733_B_OP)
                 .all())
        found = {p.sap_code for p in prods}
        missing = [c for c in ARTIKOVA_A2733_B_CODES if c not in found]
        cells = (db.query(Cell.verifix_code, Cell.wc_group)
                 .filter(Cell.manager_id == mid, Cell.sap_code == ARTIKOVA_A2733_B_WC,
                         Cell.archived_at.is_(None)).all())
        cell_rows = [f"{c.verifix_code} · {c.wc_group or '—'}" for c in cells] or ["yo'q"]
        if not prods:
            print(f"[startup] Artikova A2733 → B: no matching lines in unit {mid} — nothing changed")
            _dm_report("warn", title + " — berilmadi",
                       rows=[("🔎", "Topilmagan SAP kodlar", missing),
                             ("🏭", "A2733 yacheykalari", cell_rows)],
                       open=_REPORT_PRODUCTION)
            return
        pp_catalog.lock(db, [mid])
        eff = pp_catalog.freeze(db, mid, "group B · A2733 (one-shot)")
        changed = []
        for p in prods:
            if p.wc_group != "B":
                changed.append(f"{p.sap_code} · {p.name} · {p.wc_group or '—'} → B")
                p.wc_group = "B"
        db.add(AppSetting(key=ARTIKOVA_A2733_B_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        action_log.record_system(
            "catalog", "catalog.group_set",
            target_kind="catalog", target_id=f"{mid}:bulk:{len(prods)}",
            target_name=f"{len(prods)} × {ARTIKOVA_A2733_B_WC}", unit_id=mid,
            details=[("rows", len(prods)), ("group", "B"), ("from", eff.isoformat())],
            reason="Operator, 2026-12-01: Artikova Masuda's A2733 lines → group B")
        has_b = any((c.wc_group or "") == "B" for c in cells)
        print(f"[startup] Artikova A2733 → B: unit {mid}, {len(changed)}/{len(prods)} lines set from "
              f"{eff}; missing {missing or '—'}; cells {cell_rows}")
        _dm_report("ok" if not missing and has_b else "warn", title,
                   status=f"{len(prods)} ta pozitsiya B guruhida, {eff.isoformat()} dan",
                   rows=[("📦", "O'zgardi", changed or ["hammasi allaqachon B edi"]),
                         ("🔎", "Topilmagan SAP kodlar", missing),
                         ("🏭", "A2733 yacheykalari", cell_rows)],
                   notes=([] if has_b else
                          [("⚠️", "A2733 da B harfli yacheyka yo'q — bu pozitsiyalar daqiqalari "
                                 "hamma A2733 yacheykalariga teng bo'linadi. /cells da yacheykaga B bering.")]),
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Artikova A2733 → B failed: {exc}")
        _dm_report("fail", title + " — berilmadi", error=exc)
    finally:
        db.close()


# ── 3 Dec: and every OTHER A2733 line of hers → group A ─────────────────────
# The operator, 2026-12-03, on cell 7315's page: «can you move products to the
# A team which is not marked with the B». Her A2733 lines carrying no letter —
# 13 that day, ids 586–598 (the Опер. 0040 eclairs, the ПП lines, the Шу and
# Рафаэлло/Тирамису lines) — take A, the letter of her cell 7313. Until then
# their minutes were unclaimed and split evenly over 7313 and 7315
# (`wc_group.share`), which read A at 43 % and B at 118 % on 3 Dec. Same writer
# as the B fix: catalog frozen first, counts from the shift in progress.
ARTIKOVA_A2733_A_FLAG = "oneshot:artikova_a2733_group_a_dec03"


def artikova_a2733_group_a() -> None:
    from app.models import PPProduct
    from app.services import action_log, pp_catalog
    from app.services.people import fold_name

    title = "Artikova Masuda · A2733 qolgan pozitsiyalari A guruhiga"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ARTIKOVA_A2733_A_FLAG).first():
            return
        want = fold_name("Artikova Masuda").replace("kh", "x")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name).replace("kh", "x") == want]
        if len(units) != 1:
            print(f"[startup] Artikova A2733 → A: {len(units)} units match — nothing changed")
            _dm_report("warn", title + " — berilmadi",
                       rows=[("🔎", "«Artikova Masuda» bo'limlari", [m.name for m in units] or "topilmadi")],
                       open=_REPORT_PRODUCTION)
            return
        mid = units[0].id
        pp_catalog.lock(db, [mid])
        prods = (db.query(PPProduct)
                 .filter(PPProduct.manager_id == mid,
                         PPProduct.work_center == ARTIKOVA_A2733_B_WC,
                         PPProduct.wc_group.is_(None))
                 .order_by(PPProduct.sort_order, PPProduct.id).all())
        if prods:
            eff = pp_catalog.freeze(db, mid, "group A · A2733 (one-shot)")
            for p in prods:
                p.wc_group = "A"
        db.add(AppSetting(key=ARTIKOVA_A2733_A_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        if not prods:
            print(f"[startup] Artikova A2733 → A: no unlettered line in unit {mid} — nothing changed")
            _dm_report("warn", title, status="Harfsiz pozitsiya qolmagan", open=_REPORT_PRODUCTION)
            return
        action_log.record_system(
            "catalog", "catalog.group_set",
            target_kind="catalog", target_id=f"{mid}:bulk:{len(prods)}",
            target_name=f"{len(prods)} × {ARTIKOVA_A2733_B_WC}", unit_id=mid,
            details=[("rows", len(prods)), ("group", "A"), ("from", eff.isoformat())],
            reason="Operator, 2026-12-03: Artikova Masuda's A2733 lines not marked B → group A")
        print(f"[startup] Artikova A2733 → A: unit {mid}, {len(prods)} lines from {eff}: "
              f"{[p.id for p in prods]}")
        _dm_report("ok", title,
                   status=f"{len(prods)} ta pozitsiya A guruhida, {eff.isoformat()} dan",
                   rows=[("📦", "A ga o'tdi", [f"{p.sap_code} · {p.op or '—'} · {p.name}" for p in prods])],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Artikova A2733 → A failed: {exc}")
        _dm_report("fail", title + " — berilmadi", error=exc)
    finally:
        db.close()


# ── 24 Nov: yesterday's plan and headcount carried into today (docs/data-fixes.md) ─
# The operator, 2026-11-24, after the 06:00 container figures came out empty:
# «put the plan and the workers for today getting information from yesterday
# to know the number of containers for Sultonova Umida, Xakimov Ruslan,
# Aripova Manzura and Talipova Mamura». ONCE, 23 Nov → 24 Nov, through
# `services/plan_carry.carry_day`: only into what 24 Nov leaves empty — a unit
# that typed any plan for the 24th keeps it, a team with a headcount typed for
# the 24th keeps it, nobody's typing is overwritten. Booting after 24 Nov
# (Tashkent) it does nothing — a past day is not refilled — and says so.
PLAN_CARRY_FLAG = "oneshot:plan_carry_nov23_to_nov24"
PLAN_CARRY_FROM = date(2026, 11, 23)
PLAN_CARRY_TO = date(2026, 11, 24)
PLAN_CARRY_LOCK = 742_011_24
# (surname prefixes, given-name prefixes) — Latin after `fold_name`, which
# turns «Хакимов» into «xakimov»
PLAN_CARRY_WHO = (
    ("Sultonova Umida", ("sultonova", "sultanova"), ("umida",)),
    ("Xakimov Ruslan", ("xakimov", "hakimov", "khakimov"), ("ruslan",)),
    ("Aripova Manzura", ("aripova",), ("manzura",)),
    ("Talipova Mamura", ("talipova",), ("mamura",)),
)
_REPORT_PRODUCTION = ("Zagruzka fayli", "/production")


def _plan_carry_units(db) -> dict:
    """{label: [Manager]} — every active unit whose name holds both the
    surname and the given name (several only when the brigadir runs several)."""
    from app.services.people import fold_name

    units = db.query(Manager).filter(Manager.archived.is_(False)).order_by(Manager.id).all()
    out = {}
    for label, sur, given in PLAN_CARRY_WHO:
        def hit(m):
            ts = fold_name(m.name).split()
            return any(t.startswith(s) for t in ts for s in sur) and any(t.startswith(g) for t in ts for g in given)
        out[label] = [m for m in units if hit(m)]
    return out


def carry_plan_nov24() -> None:
    from zoneinfo import ZoneInfo

    from app.services import plan_carry

    title = "Reja va odam soni · 23 → 24 noyabr"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PLAN_CARRY_LOCK})
        if db.query(AppSetting).filter_by(key=PLAN_CARRY_FLAG).first():
            db.rollback()
            return
        today = datetime.now(ZoneInfo("Asia/Tashkent")).date()
        if today > PLAN_CARRY_TO:
            db.add(AppSetting(key=PLAN_CARRY_FLAG, value=f"skipped {today.isoformat()}"))
            db.commit()
            print(f"[startup] plan carry 23→24 Nov: skipped, today is {today}")
            _dm_report("warn", title, status=f"O'tkazilmadi — bugun {today:%d.%m}, 24 noyabr o'tib ketgan")
            return
        found = _plan_carry_units(db)
        rows, notes = [], []
        for label, units in found.items():
            if not units:
                rows.append(("🔎", label, "bo'linma topilmadi"))
                continue
            for m in units:
                r = plan_carry.carry_day(db, m.id, PLAN_CARRY_FROM, PLAN_CARRY_TO)
                plan = (f"{r['lines']} pozitsiya ko'chirildi" if r["plan"] == "copied"
                        else "24-noyabr rejasi bor — tegilmadi" if r["plan"] == "kept"
                        else "23-noyabrda reja yo'q")
                ppl = ", ".join(f"{wc}{' · ' + g if g else ''}: {n}" for wc, g, n in r["people"])
                ppl = ppl or "ko'chirilmadi"
                parts = [f"reja: {plan}", f"odam soni: {ppl}"]
                if r["people_kept"]:
                    parts.append(f"o'zi kiritgan: {', '.join(r['people_kept'])}")
                if r["people_skipped"]:
                    parts.append(f"bugun rejasiz: {', '.join(r['people_skipped'])}")
                rows.append(("👷", f"{m.name} (#{m.id})", parts))
                print(f"[startup] plan carry 23→24 Nov: unit {m.id} {m.name} → {r}")
        db.add(AppSetting(key=PLAN_CARRY_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        if any(not u for u in found.values()):
            notes.append(("👉", "Topilmagan brigadir uchun reja va «Bugungi fakt»ni «Zagruzka fayli»da qo'lda kiriting."))
        notes.append(("ℹ️", "Faqat 24-noyabrda bo'sh joylar to'ldirildi; brigadir o'zi kiritgan reja va odam soni o'zgarmadi."))
        _dm_report("ok", title, status="Kechagi reja va odam soni bugunga ko'chirildi",
                   rows=[(ic, label, value) for ic, label, value in rows], notes=notes,
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] plan carry 23→24 Nov failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 20 Nov: the Almaty plant, its unit and its catalogue (docs/data-fixes.md) ─
# The operator, 2026-11-20, sent the Kazakhstan supervisor's form («Almata
# zagruzka», 83 positions over the teams A · B · C): «please add this
# catalogue». Production held Uchtepa and Keles and no unit for Kazakhstan, so
# — the operator's rulings, asked one at a time — the plant «Almaty», a unit
# named after it on shift 1 (nobody is named as its supervisor yet) and the
# catalogue are added here, ONCE. `services/almaty_plant.apply` is the change:
# it adds only what is absent and writes the catalogue only into a unit that
# holds none. A state it cannot write into without a guess (several units on a
# hand-made plant, a namesake unit elsewhere) changes NOTHING and the admins
# are told what to do by hand; either way the step does not repeat. Only a
# crash leaves it to try again on the next start.
ALMATY_PLANT_FLAG = "oneshot:almaty_plant_catalog_nov20"
_REPORT_FACTORIES = ("Zavodlar", "/panel/factories")


def add_almaty_plant() -> None:
    from app.services import almaty_plant

    title = "Almaty zavodi · bo'linma va katalog"
    db = SessionLocal()
    try:
        # One boot at a time: a worker starting beside this one waits here and
        # then finds the flag.
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": almaty_plant.LOCK_KEY})
        if db.query(AppSetting).filter_by(key=ALMATY_PLANT_FLAG).first():
            return
        try:
            res = almaty_plant.apply(db)
        except almaty_plant.Refused as why:
            db.rollback()
            db.add(AppSetting(key=ALMATY_PLANT_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Almaty plant: nothing changed — {why}")
            _dm_report("warn", title,
                       rows=[("🔎", "Sabab", str(why))],
                       notes=[("👉", "Katalogni qaysi bo'linmaga yozishni tanlab, "
                                    "«Ishlab chiqarish» → katalog importi orqali yuklang.")],
                       open=_REPORT_FACTORIES)
            return
        db.add(AppSetting(key=ALMATY_PLANT_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        unit = (f"{res['unit_name']} · №{res['unit_id']} · {res['unit_shift'] or '—'}-smena"
                f"{' — yangi' if res['unit_created'] else ' — mavjud edi'}")
        plant = (f"{almaty_plant.PLANT['code']} · №{res['plant_id']}"
                 f"{' — yangi' if res['plant_created'] else ' — mavjud edi'}")
        print(f"[startup] Almaty plant: plant {res['plant_id']} "
              f"(new={res['plant_created']}), unit {res['unit_id']} "
              f"(new={res['unit_created']}), catalogue written={res['written']} "
              f"({res['lines']} lines, {res['work_centers']} work centres)")
        open_ = ("Profilni ochish", f"/profile/supervisor/{res['unit_id']}")
        if not res["written"]:
            _dm_report("warn", title, status="Katalog yozilmadi — bo'linmada katalog bor",
                       rows=[("🏭", "Zavod", plant), ("👤", "Bo'linma", unit),
                             ("📦", "Bo'linmadagi katalog", f"{res['lines']} ta pozitsiya, "
                                                            f"{res['work_centers']} ta komanda")],
                       notes=[("👉", "Mavjud katalog o'zgartirilmadi. Yangi ro'yxat kerak bo'lsa, "
                                    "«Ishlab chiqarish» → katalog importi orqali yuklang.")],
                       open=open_)
            return
        teams = ", ".join(f"{c} — {n}" for c, n in almaty_plant.TEAMS)
        _dm_report("ok", title, status="Zavod, bo'linma va katalog qo'shildi",
                   rows=[("🏭", "Zavod", plant), ("👤", "Bo'linma", unit),
                         ("📦", "Katalog", f"{res['lines']} ta pozitsiya (SAP kodsiz, nomi bo'yicha)"),
                         ("👥", "Komandalar · shtatka", teams)],
                   notes=[("👉", "Brigadir tayinlangach, bo'linma nomini profil sahifasida o'zgartiring."),
                          ("ℹ️", "«Zagruzka hisoblanadi» o'chiq — yacheykalar ulangach yoqiladi.")],
                   open=open_)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Almaty plant failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 20 Nov: …and the Almaty unit is Akramova Munisa's (docs/data-fixes.md) ───
# The operator, the same day: «We dont have supervisor in Almaty, but we have
# lider who is in place of supervisor, her name is AKRAMOVA MUNISA AKMAL QIZI».
# So the unit stops carrying the plant's name: it takes hers, spelt as the
# register spells a Verifix person, through the profile page's own rename, and
# its «Lavozim» becomes «Brigadir o'rnida» as a person's answer
# (`almaty_plant.name_head`). ONCE, and after `add_almaty_plant` in both
# entrypoints. A unit that is not there, or that somebody already gave another
# name, changes nothing and the admins are told.
ALMATY_HEAD_FLAG = "oneshot:almaty_unit_akramova_nov20"


def name_almaty_unit() -> None:
    from app.identity import profile_holders
    from app.services import almaty_plant

    title = "Almaty · bo'linma rahbari"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": almaty_plant.LOCK_KEY})
        if db.query(AppSetting).filter_by(key=ALMATY_HEAD_FLAG).first():
            return
        try:
            res = almaty_plant.name_head(db, "system (one-shot 2026-11-20)")
        except almaty_plant.Refused as why:
            db.rollback()
            db.add(AppSetting(key=ALMATY_HEAD_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Almaty unit head: nothing changed — {why}")
            _dm_report("warn", title,
                       rows=[("🔎", "Sabab", str(why)),
                             ("👤", "Kerakli rahbar", almaty_plant.HEAD)],
                       notes=[("👉", "Bo'linma nomi va «Lavozim»ni uning profil sahifasida "
                                    "qo'lda o'zgartiring.")],
                       open=_REPORT_FACTORIES)
            return
        db.add(AppSetting(key=ALMATY_HEAD_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        tg = len(profile_holders(db, f"supervisor:{res['unit_id']}"))
        print(f"[startup] Almaty unit head: unit {res['unit_id']} «{res['was']}» → "
              f"«{res['name']}» (renamed={res['renamed']}), kind {res['kind_was']} → "
              f"{res['kind']} (Telegram: {tg})")
        _dm_report("ok", title, status="Bo'linma rahbar nomiga o'tkazildi",
                   rows=[("👤", "Bo'linma", f"{res['name']} · №{res['unit_id']} · "
                                           f"{res['unit_shift'] or '—'}-smena"),
                         ("✏️", "Avvalgi nomi", res["was"] if res["renamed"] else None),
                         ("🏷", "Lavozim", "Brigadir o'rnida"),
                         ("📲", "Telegram", f"{tg} ta akkaunt" if tg else "ulanmagan")],
                   notes=[] if tg else [("ℹ️", "Profilga hali hech kim ulanmagan — u botda "
                                              "ro'yxatdan o'tib, shu profilni tanlaydi.")],
                   open=("Profilni ochish", f"/profile/supervisor/{res['unit_id']}"))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Almaty unit head failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 21 Nov: the Almaty unit's second form replaces its catalogue ────────────
# (docs/data-fixes.md) The operator, 2026-11-21, with the same form sent again
# — 84 positions, Команда written 8898 · 6866 · 9888 where the first wrote
# A · B · C: «Put this Almata Catalog instead of current one». ONCE, after the
# two steps above in both entrypoints. `almaty_plant.replace_catalog` is the
# change: an edit dated from the shift in progress, a line that keeps its name
# edited in place, the teams renamed, what a person typed from that day on
# carried with its line. A plant with no unit, with several, or with positions
# that moved with a cell changes NOTHING and the admins are told.
ALMATY_FORM_FLAG = "oneshot:almaty_catalog_form_nov21"


def replace_almaty_catalog() -> None:
    from app.services import almaty_plant

    title = "Almaty · yangi katalog"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": almaty_plant.LOCK_KEY})
        if db.query(AppSetting).filter_by(key=ALMATY_FORM_FLAG).first():
            return
        try:
            res = almaty_plant.replace_catalog(db)
        except almaty_plant.Refused as why:
            db.rollback()
            db.add(AppSetting(key=ALMATY_FORM_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Almaty catalogue: nothing changed — {why}")
            _dm_report("warn", title, status="Katalog almashtirilmadi",
                       rows=[("🔎", "Sabab", str(why))],
                       notes=[("👉", "Yangi ro'yxatni «Ishlab chiqarish» → katalog importi "
                                    "orqali qo'lda yuklang.")],
                       open=_REPORT_FACTORIES)
            return
        db.add(AppSetting(key=ALMATY_FORM_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        since = res["from"].strftime("%d.%m.%Y") if res["from"] else None
        print(f"[startup] Almaty catalogue: unit {res['unit_id']} — {res['lines']} lines "
              f"from {since or 'every day'} (+{len(res['added'])} −{len(res['removed'])}, "
              f"{len(res['retimed'])} retimed), carried {res['carried']} value(s) "
              f"and {res['pins']} pin(s), unjoined teams {res['unjoined']}")
        teams = ", ".join(f"{c} — {n}" for c, n in res["teams"])
        num = lambda v: f"{v:g}" if v is not None else "—"      # noqa: E731
        typed = res["carried"] + res["pins"]
        notes = []
        if since:
            notes.append(("ℹ️", f"{since} dan oldingi kunlar avvalgi katalogni (A · B · C) "
                                "va o'z raqamlarini saqlaydi."))
        if res["unjoined"]:
            notes.append(("👉", "Komanda yacheykaga ulanishi uchun «Yacheykalar» sahifasida "
                                "har bir yacheykaning «SAP kodi»ga uning komandasini yozing: "
                                + " · ".join(res["unjoined"]) + "."))
        _dm_report("ok", title, status="Katalog yangi forma bo'yicha almashtirildi",
                   rows=[("👤", "Bo'linma", f"{res['unit_name']} · №{res['unit_id']} · "
                                           f"{res['unit_shift'] or '—'}-smena"),
                         ("📦", "Katalog", f"{res['lines']} ta pozitsiya (SAP kodsiz, nomi bo'yicha)"),
                         ("📅", "Qaysi kundan", since or "barcha kunlar"),
                         ("👥", "Komandalar · shtatka", teams),
                         ("➕", "Qo'shildi", res["added"]),
                         ("➖", "Olib tashlandi", res["removed"]),
                         ("⏱", "Trudoyomkost o'zgardi",
                          [f"{n}: {num(a)} → {num(b)}" for n, a, b in res["retimed"]]),
                         ("♻️", "Arxivdan qaytdi", f"{res['restored']} ta" if res["restored"] else None),
                         ("🗄", "Arxivda qoldi", f"{res['archived_kept']} ta" if res["archived_kept"] else None),
                         ("✍️", "Yangi komandaga ko'chirilgan kiritmalar",
                          f"{typed} ta" if typed else None)],
                   notes=notes,
                   open=("Profilni ochish", f"/profile/supervisor/{res['unit_id']}"))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Almaty catalogue failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 21 Nov: the Almaty plant's cells (docs/data-fixes.md) ───────────────────
# The operator, 2026-11-21: «we need to add the cells» of the Almaty plant —
# «Алмата Фабрика» in Verifix, four coded subdivisions, none a cell of ours yet
# (the live sync makes a cell only once people work in it) — «attach all cells
# to the unit». `almaty_plant.add_cells` is the change. ONCE, after the steps
# above in both entrypoints; a plant with no single unit changes nothing and
# the admins are told.
ALMATY_CELLS_FLAG = "oneshot:almaty_cells_nov21"


def add_almaty_cells() -> None:
    from app.services import almaty_plant, cell_register

    title = "Almaty · yacheykalar"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": almaty_plant.LOCK_KEY})
        if db.query(AppSetting).filter_by(key=ALMATY_CELLS_FLAG).first():
            return
        try:
            res = almaty_plant.add_cells(db)
        except almaty_plant.Refused as why:
            db.rollback()
            db.add(AppSetting(key=ALMATY_CELLS_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Almaty cells: nothing changed — {why}")
            _dm_report("warn", title, status="Yacheykalar qo'shilmadi",
                       rows=[("🔎", "Sabab", str(why))],
                       notes=[("👉", "Yacheykalarni «Yacheykalar» sahifasida qo'lda qo'shing: "
                                    + " · ".join(c for _, c, _, _ in almaty_plant.CELLS) + ".")],
                       open=_REPORT_FACTORIES)
            return
        db.add(AppSetting(key=ALMATY_CELLS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        cell_register.after_commit()
        print(f"[startup] Almaty cells: unit {res['unit_id']} — made {res['made']}, "
              f"already there {res['kept']}")
        _dm_report("ok", title, status="Yacheykalar bo'linmaga biriktirildi",
                   rows=[("👤", "Bo'linma", f"{res['unit_name']} · №{res['unit_id']}"),
                         ("➕", "Qo'shildi", res["made"]),
                         ("⏭", "Avvaldan bor (tegilmadi)",
                          [f"{c} · bo'linma №{m or '—'}" for c, m in res["kept"]])],
                   notes=[("ℹ️", "«Zagruzka hisoblanadi» o'chiq: yuklama hisoblanmaydi, "
                                "liderlar chek-list topshirmaydi."),
                          ("ℹ️", "8898 · 6866 · 9888 yacheykalarining «SAP kodi» o'zining "
                                "kodi — katalogdagi komandaga ulanadi.")],
                   open=("Profilni ochish", f"/profile/supervisor/{res['unit_id']}"))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Almaty cells failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 18 Nov: Cat E → Nuriddin aka (docs/data-fixes.md) ───────────────────────
# The operator, 2026-11-18: «for idle time make visible Cat E» to Nuriddin. A
# «Kutish mas'uli» reads /downtime and /idle-cell through the categories he
# OWNS (`idle_scope.viewer_categories`), so seeing Cat E = owning it. Added to
# what he already owns; one owner per category, so a previous owner of Cat E
# is replaced — the admin DM names them. Once: a later re-assignment sticks.
NURIDDIN_CAT_E_FLAG = "oneshot:idle_owner_nuriddin_cat_e_nov18"


# ── Almaty's leader checklist (2026-11-27) ───────────────────────────────────
# The operator's «Almata Leaders' checklist.docx» on the plant's one unit
# (`services/almaty_checklist.py`): the eleven tasks at once with NO windows —
# 27 November is a trial day, every task open the whole Almaty day and judged
# when closed or at 04:00 — then, from 12:00 on 28 November, the file's windows
# and 27 November out of every average. ONCE each; the switch is a 5-minute
# tick from boot that waits for its hour, so a deploy at that moment (a worker
# swap pauses the timers) cannot make it miss. Record: docs/checklist.md.
ALMATY_CHECKLIST_FLAG = "oneshot:almaty_checklist_nov27"
ALMATY_SWITCH_FLAG = "oneshot:almaty_checklist_switch_nov28"
_ALMATY_SWITCH_JOB = "almaty-checklist-switch"


def almaty_checklist_nov27() -> None:
    from app.services import almaty_checklist, almaty_plant, leader_shift

    title = "Almaty · chek-list"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": almaty_plant.LOCK_KEY})
        if not db.query(AppSetting).filter_by(key=ALMATY_CHECKLIST_FLAG).first():
            try:
                res = almaty_checklist.apply(db)
            except almaty_plant.Refused as why:
                db.rollback()
                db.add(AppSetting(key=ALMATY_CHECKLIST_FLAG, value=f"refused: {why}"[:250]))
                db.commit()
                _dm_report("warn", title, status="Chek-list qo'yilmadi",
                           rows=[("🔎", "Sabab", str(why))])
                return
            db.add(AppSetting(key=ALMATY_CHECKLIST_FLAG,
                              value=datetime.now(timezone.utc).isoformat()))
            db.commit()
            leader_shift.forget()
            print(f"[startup] Almaty checklist: unit {res['unit_id']} — tasks {res['on']}, "
                  f"off {res['off']}, new {res['made']}, weight {res['weight']}")
            _dm_report("ok", title, status="11 ta vazifa qo'yildi",
                       rows=[("👤", "Bo'linma", f"{res['unit_name']} · №{res['unit_id']}"),
                             ("✅", "Vazifalar", ", ".join(f"№{t}" for t in res["on"])),
                             ("➕", "Yangi", ", ".join(f"№{t}" for t in res["made"]) or "—"),
                             ("⏸", "O'chirildi", ", ".join(f"№{t}" for t in res["off"])),
                             ("⚖️", "Jami vazn", f"{res['weight']}%")],
                       notes=[("ℹ️", "27.11: vaqt cheklovisiz — vazifa yopilganda yoki 04:00 da "
                                    "tekshiriladi. 28.11 12:00 dan: fayldagi vaqtlar, 27.11 "
                                    "o'rtachaga kirmaydi.")],
                       open=("Chek-list sozlamalari", "/panel/ltasks"))
        else:
            db.rollback()
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Almaty checklist failed: {exc}")
        _dm_report("fail", title, error=exc)
        return
    finally:
        db.close()
    _arm_almaty_switch()


def _arm_almaty_switch() -> None:
    try:
        db = SessionLocal()
        try:
            if db.query(AppSetting).filter_by(key=ALMATY_SWITCH_FLAG).first():
                return
        finally:
            db.close()
        from app.scheduler import get_scheduler
        get_scheduler().add_job(_almaty_switch_tick, "interval", minutes=5,
                                id=_ALMATY_SWITCH_JOB, replace_existing=True)
    except Exception as exc:  # noqa: BLE001
        print(f"[startup] Almaty checklist switch could not be armed: {exc}")


def _almaty_switch_tick() -> None:
    from app.services import almaty_checklist, almaty_plant, leader_shift

    if datetime.now(timezone.utc) < almaty_checklist.SWITCH_AT:
        return
    title = "Almaty · chek-list 28.11"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": almaty_plant.LOCK_KEY})
        if db.query(AppSetting).filter_by(key=ALMATY_SWITCH_FLAG).first():
            db.rollback()
        else:
            try:
                res = almaty_checklist.switch(db)
            except almaty_plant.Refused as why:
                db.rollback()
                res = None
                _dm_report("warn", title, status="Vaqtlar qo'yilmadi",
                           rows=[("🔎", "Sabab", str(why))])
            db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": almaty_plant.LOCK_KEY})
            db.add(AppSetting(key=ALMATY_SWITCH_FLAG,
                              value=datetime.now(timezone.utc).isoformat()))
            db.commit()
            leader_shift.forget()
            if res:
                print(f"[startup] Almaty checklist switch: {res}")
                _dm_report("ok", title, status="Fayldagi vaqtlar qo'yildi",
                           rows=[("🕒", "Vaqtlar", f"{res['windows']} ta, 28.11 dan"),
                                 ("🚫", "27.11 hisobga olinmaydi",
                                  ", ".join(res["excluded"]) or "—")],
                           open=("Chek-list sozlamalari", "/panel/ltasks"))
        try:
            from app.scheduler import get_scheduler
            get_scheduler().remove_job(_ALMATY_SWITCH_JOB)
        except Exception:  # noqa: BLE001 — already gone
            pass
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Almaty checklist switch failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


def nuriddin_cat_e() -> None:
    from app.services import idle_scope

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=NURIDDIN_CAT_E_FLAG).first():
            return
        found = _nuriddin_profiles(db)
        if len(found) != 1:
            listed = [f"{p.name} · idle-owner:{p.id}" for p in found]
            print(f"[startup] Nuriddin Cat E: {len(found)} idle-owner profiles match — nothing changed")
            _dm_report("warn", "Nuriddin aka · Cat E berilmadi",
                       rows=[("🔎", "«Kutish mas'uli» profillari", listed or "mos kelmadi")],
                       notes=[("👉", "«Kutish mas'ullari»da Cat E ni qo'lda belgilang.")],
                       open=_REPORT_IDLE_OWNERS)
            return
        prof = found[0]
        key = f"idle-owner:{prof.id}"
        before = idle_scope.owners(db).get("Cat E")
        if before != key:
            idle_scope.set_owner(db, "Cat E", key, None)
        db.add(AppSetting(key=NURIDDIN_CAT_E_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        cats = idle_scope.categories_of(db, key)
        print(f"[startup] Nuriddin Cat E: {key} (was {before or '—'}) → owns {cats}")
        _dm_report("ok", f"{prof.name} · Cat E",
                   status="Ojidaniya toifasi berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("🔁", "Oldingi mas'ul", before if before != key else None),
                         ("👁", "Endi ko'radigan toifalar", cats)],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Nuriddin Cat E failed: {exc}")
        _dm_report("fail", "Nuriddin aka · Cat E berilmadi", error=exc)
    finally:
        db.close()


# ── 18 Nov: Yusuf aka sees what Nuriddin aka owns (docs/data-fixes.md) ───────
# The operator, 2026-11-18: «idle time for yusuf aka make it same with Nuriddin
# aka». One owner per category, so Yusuf is not made a second owner: his
# «Kutish mas'uli» profile READS through Nuriddin's categories as well, live
# (`idle_scope.sees_as`). The owner named everywhere stays Nuriddin.
YUSUF_SEES_NURIDDIN_FLAG = "oneshot:idle_owner_yusuf_sees_nuriddin_nov18"


def yusuf_sees_nuriddin() -> None:
    from app.services import idle_scope

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=YUSUF_SEES_NURIDDIN_FLAG).first():
            return
        yusuf, nuriddin = _idle_owner_profiles(db, "yusuf"), _nuriddin_profiles(db)
        if len(yusuf) != 1 or len(nuriddin) != 1:
            listed = [f"{p.name} · idle-owner:{p.id}" for p in yusuf + nuriddin]
            print(f"[startup] Yusuf sees Nuriddin: {len(yusuf)}/{len(nuriddin)} profiles match — nothing changed")
            _dm_report("warn", "Yusuf aka · Nuriddin aka toifalari ulanmadi",
                       rows=[("🔎", f"Mos kelgan profillar (Yusuf {len(yusuf)}, "
                                   f"Nuriddin {len(nuriddin)})", listed or "topilmadi")],
                       open=_REPORT_IDLE_OWNERS)
            return
        ykey, nkey = f"idle-owner:{yusuf[0].id}", f"idle-owner:{nuriddin[0].id}"
        idle_scope.link_sees_as(db, ykey, nkey)
        db.add(AppSetting(key=YUSUF_SEES_NURIDDIN_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        cats = sorted(set(idle_scope.categories_of(db, ykey)) | set(idle_scope.categories_of(db, nkey)))
        print(f"[startup] Yusuf sees Nuriddin: {ykey} → {nkey}, sees {cats}")
        _dm_report("ok", f"{yusuf[0].name} · ojidaniya Nuriddin aka bilan bir xil",
                   status="Nuriddin aka toifalarini ham ko'radi",
                   rows=[("🪪", "Profil", _report_who(yusuf[0])),
                         ("🔗", "Bog'langan", _report_who(nuriddin[0])),
                         ("👁", "Ko'radigan toifalar", cats)],
                   notes=[("ℹ️", "Mas'ul sifatida Nuriddin aka nomi qoladi.")],
                   open=_report_open(yusuf[0]))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Yusuf sees Nuriddin failed: {exc}")
        _dm_report("fail", "Yusuf aka · Nuriddin aka toifalari ulanmadi", error=exc)
    finally:
        db.close()


# ── 15 Nov: Telegram on for the logistics person (docs/data-fixes.md) ───────
# The operator, 2026-11-15: «turn on the telegram messages for nuriddin aka».
# The «Sozlamalar» → «Telegram xabarlari» switch (`container_flow
# .notify_logistics`) set ON once, under a flag — an admin who switches it off
# later is not overridden on the next boot.
CONTAINER_NOTIFY_FLAG = "oneshot:container_flow_notify_on_nov15"


def container_flow_notify_on() -> None:
    from app.identity import profile_holders
    from app.services import container_flow as flow

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_NOTIFY_FLAG).first():
            return
        row = db.get(AppSetting, flow._NOTIFY_KEY)
        if row is None:
            db.add(AppSetting(key=flow._NOTIFY_KEY, value="1"))
        else:
            row.value = "1"
        db.add(AppSetting(key=CONTAINER_NOTIFY_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        # who will actually hear: each addressee and their linked Telegram accounts
        people = flow.logistics_people(db)
        lines = [f"{p['name']} · Telegram: {len(profile_holders(db, p['key']))} ta"
                 for p in people]
        print(f"[startup] container flow: Telegram to logistics ON ({len(people)} addressee(s))")
        _dm_report("ok", "«Konteyner berish» · Telegram xabarlari yoqildi",
                   status="Yangi yoki bekor qilingan so'rov logistika xodimiga yuboriladi",
                   rows=[("📨", "Qabul qiluvchilar", lines or "logistika xodimi yo'q")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container flow notify on failed: {exc}")
        _dm_report("fail", "«Konteyner berish» · Telegram xabarlari yoqilmadi", error=exc)
    finally:
        db.close()


# ── 15 Nov: the «Konteynerlar» TV board for shift- and top-managers ──────────
# The operator, 2026-11-15: «add tv mode for shift managers and top managers».
# The board (`/containers`, its «TV rejimi») was admin-only; the Access tab's
# STORED matrix already names the page, so a new default alone would change
# nothing there — the two roles are added to it once, under a flag, exactly as
# ticking them on the Access tab would. Unticking them later sticks.
CONTAINERS_TV_FLAG = "oneshot:containers_tv_managers_nov15"
CONTAINERS_TV_ROLES = ("top-manager", "shift-manager")


def containers_tv_managers() -> None:
    from app.permissions import get_page_access, set_page_access

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINERS_TV_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("containers", []))
        added = [r for r in CONTAINERS_TV_ROLES if r not in roles]
        matrix["containers"] = roles + added
        db.add(AppSetting(key=CONTAINERS_TV_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the flag with the matrix
        print(f"[startup] containers TV board: + {added or 'nothing (already open)'}")
        from app.telegram_bot import _ROLE_LABELS
        _dm_report("ok", "«Konteynerlar» · TV rejimi ochildi",
                   status="Smena va top menejerlarga ochildi",
                   rows=[("➕", "Qo'shildi", [_ROLE_LABELS["uz"].get(r, r) for r in added]
                                              or "allaqachon ochiq edi")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] containers TV board failed: {exc}")
        _dm_report("fail", "«Konteynerlar» (TV rejimi) ochilmadi", error=exc)
    finally:
        db.close()


# ── 15 Nov: «Qabul» for the brigadirs, and their Telegram card ──────────────
# The operator, 2026-11-15, asked «for brigadirs how they accept it, which
# pages should be open for them» and answered «Yes, both»: the brigadir role
# gets `container-receive` in the STORED access matrix (as ticking it on the
# Access tab would — a new default alone would not reach it), and the
# «Sozlamalar» switch for the brigadirs' card goes ON. Once, under a flag:
# an untick or an «off» later sticks.
CONTAINER_RECEIVE_FLAG = "oneshot:container_receive_brigadirs_nov15"


def container_receive_brigadirs() -> None:
    from app.permissions import get_page_access, set_page_access
    from app.services import container_flow as flow

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_RECEIVE_FLAG).first():
            return
        row = db.get(AppSetting, flow._NOTIFY_BRIG_KEY)
        if row is None:
            db.add(AppSetting(key=flow._NOTIFY_BRIG_KEY, value="1"))
        else:
            row.value = "1"
        matrix = get_page_access(db)
        roles = list(matrix.get("container-receive", []))
        added = "supervisor" not in roles
        matrix["container-receive"] = roles + (["supervisor"] if added else [])
        db.add(AppSetting(key=CONTAINER_RECEIVE_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the switch and the flag with the matrix
        print(f"[startup] container receipt: brigadirs {'added' if added else 'already open'}, Telegram ON")
        _dm_report("ok", "«Konteyner berish» · brigadirlar qabul qiladi",
                   status="«Qabul» brigadirlarga ochildi",
                   rows=[("📲", "Telegram", "logistika taqsimlaganda har bir brigadirga xabar boradi"),
                         ("☑️", "Tasdiqlash", "«Hammasi keldi» tugmasi")],
                   notes=[] if added else [("ℹ️", "Allaqachon ochiq edi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container receipt for brigadirs failed: {exc}")
        _dm_report("fail", "«Konteyner berish» · brigadirlarga ochilmadi", error=exc)
    finally:
        db.close()


# ── 17 Nov: the container alerts reach the shift managers ───────────────────
# The alerts to the shift managers shipped switched OFF on 16 Nov (v4.576.0 —
# a feature that messages staff waits for the operator's word). The operator,
# 2026-11-17, to «should I switch on the alerts to shift managers?»: «Yes,
# switch on». So the «Sozlamalar» switch `notify_managers` goes ON — a request
# not split by its deadline, and a brigadir still unconfirmed 30 minutes after
# the reminder, now reach every shift-manager profile. Once, under a flag: an
# admin's «off» later sticks.
CONTAINER_SM_ALERTS_FLAG = "oneshot:container_flow_notify_managers_on_nov17"


def container_flow_managers_alerts_on() -> None:
    from app.services import container_flow as flow

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_SM_ALERTS_FLAG).first():
            return
        row = db.get(AppSetting, flow._NOTIFY_SM_KEY)
        was = row is not None and row.value == "1"
        if row is None:
            db.add(AppSetting(key=flow._NOTIFY_SM_KEY, value="1"))
        else:
            row.value = "1"
        db.add(AppSetting(key=CONTAINER_SM_ALERTS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        n = len(flow._sm_keys(db))
        print(f"[startup] container alerts to shift managers: ON ({n} profiles"
              f"{', already on' if was else ''})")
        _dm_report("ok", "«Konteyner berish» · smena menejerlariga ogohlantirishlar yoqildi",
                   status=f"Endi {n} ta smena menejeri Telegramda xabar oladi",
                   rows=[("⏰", "Qachon", ["so'rov muddati o'tib ham taqsimlanmaganda",
                                           "brigadir eslatmadan 30 daqiqa o'tib ham "
                                           "qabulni tasdiqlamaganda"])],
                   notes=([("ℹ️", "Allaqachon yoqilgan edi.")] if was else [])
                         + [("ℹ️", "O'chirish: «Sozlamalar» → «Telegram xabarlari».")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container alerts to shift managers failed: {exc}")
        _dm_report("fail", "«Konteyner berish» · smena menejerlariga ogohlantirishlar yoqilmadi", error=exc)
    finally:
        db.close()


# ── 18 Nov: brigadirs may ask AXO for extra containers ──────────────────────
# Built admin-only the same morning (v4.584.0); the operator, asked «open it
# to brigadirs now, or after you announce it?»: «Open it now». The brigadir
# role gets `container-extra` in the STORED access matrix (as ticking it on the
# Access tab would — the new default alone would not reach a stored matrix).
# Once, under a flag: an untick later sticks. The Telegram side needs nothing:
# the ask to AXO (`notify_extra`) and the answer to the brigadir
# (`notify_brigadirs`) are both ON already.
CONTAINER_EXTRA_FLAG = "oneshot:container_extra_brigadirs_nov18"


def container_extra_brigadirs() -> None:
    from app.permissions import get_page_access, set_page_access

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_EXTRA_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("container-extra", []))
        added = "supervisor" not in roles
        matrix["container-extra"] = roles + (["supervisor"] if added else [])
        db.add(AppSetting(key=CONTAINER_EXTRA_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the flag with the matrix
        print(f"[startup] container extra: brigadirs {'added' if added else 'already open'}")
        _dm_report("ok", "«Konteyner berish» · qo'shimcha so'rash ochildi",
                   status="«Qabul»da «Qo'shimcha so'rash» brigadirlarga ochildi",
                   rows=[("📨", "Tartib", ["so'rov AXOga Telegramda boradi",
                                           "AXO «So'rovlar»da tasdiqlaydi yoki rad etadi",
                                           "javob brigadirga boradi"])],
                   notes=[] if added else [("ℹ️", "Allaqachon ochiq edi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container extra for brigadirs failed: {exc}")
        _dm_report("fail", "«Konteyner berish» · qo'shimcha so'rov brigadirlarga ochilmadi", error=exc)
    finally:
        db.close()


# ── 18 Nov, later: extra requests closed to the brigadirs again ──────────────
# Opened in the morning (`container_extra_brigadirs`, v4.585.0); the same day
# the operator: «can you remove for supervisors the ask-for-more option for
# now, we will add this thing later». The brigadir role leaves the STORED
# access of `container-extra` (the default goes back to admin-only with it):
# no «Qo'shimcha so'rash» on «Qabul», no list of their asks, no Telegram about
# an answer. Everything built stays — reopening is one tick on the Access tab
# or a one-shot on his word. Asks already made stay on AXO's «So'rovlar» for
# her to answer. Once, under its own flag.
CONTAINER_EXTRA_OFF_FLAG = "oneshot:container_extra_brigadirs_off_nov18"


def container_extra_brigadirs_off() -> None:
    from app.permissions import get_page_access, set_page_access

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_EXTRA_OFF_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("container-extra", []))
        had = "supervisor" in roles
        matrix["container-extra"] = [r for r in roles if r != "supervisor"]
        db.add(AppSetting(key=CONTAINER_EXTRA_OFF_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the flag with the matrix
        print(f"[startup] container extra: brigadirs {'removed' if had else 'were not on it'}")
        _dm_report("pause", "«Konteyner berish» · qo'shimcha so'rash yopildi",
                   status="«Qabul»dagi «Qo'shimcha so'rash» brigadirlarga endi ko'rinmaydi",
                   notes=([] if had else [("ℹ️", "Ular uchun ochiq emas edi.")])
                         + [("ℹ️", "Hammasi saqlangan — «Ruxsatlar»da bitta belgi bilan "
                                   "qayta ochiladi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] closing container extra for brigadirs failed: {exc}")
        _dm_report("fail", "«Konteyner berish» · qo'shimcha so'rov brigadirlardan yopilmadi", error=exc)
    finally:
        db.close()


# ── 21 Nov: who sees which containers page (docs/containers-flow.md) ────────
# The operator, 2026-11-21: «show the containers page to the responsible
# persons: for the shift managers — just they can see, not change or edit, and
# they don't need notification; for AXO — containers and container issuing;
# for logistics — containers and container split».
#   - «Konteynerlar» (the board, `page.view.containers`) goes to every profile
#     holding AXO's page or the logistics page PERSONALLY (`axo_people`,
#     `logistics_people` — Fozilova Dilafruz; Nuriddin aka, Yusuf aka). Their
#     own page each already holds; nothing else of theirs is touched.
#   - The shift managers keep what they read — the board and «Konteyner berish»
#     as watchers (`container-watch`: every reading tab, no button) — and the
#     board is re-ticked for the role should the stored matrix have lost it.
#     Their container alerts (`notify_managers`, ON since 17 Nov) go OFF.
# Once, under a flag: a grant taken back or the switch turned on later sticks.
CONTAINERS_WHO_FLAG = "oneshot:containers_who_sees_what_nov21"


def containers_who_sees_what() -> None:
    from app import capabilities
    from app.permissions import get_page_access, set_page_access
    from app.services import container_flow as flow

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINERS_WHO_FLAG).first():
            return
        axo = list(flow.axo_people(db))
        logi = [p["key"] for p in flow.logistics_people(db)]
        keys = list(dict.fromkeys(axo + logi))
        if keys:
            capabilities.apply_profile_perms(
                db, keys, grants={"page.view.containers": "all"},
                actor_name="system (one-shot 2026-11-21)")
        row = db.get(AppSetting, flow._NOTIFY_SM_KEY)
        was_on = row is not None and row.value == "1"
        if row is None:
            db.add(AppSetting(key=flow._NOTIFY_SM_KEY, value="0"))
        else:
            row.value = "0"
        matrix = get_page_access(db)
        roles = list(matrix.get("containers", []))
        readd = "shift-manager" not in roles
        if readd:
            matrix["containers"] = roles + ["shift-manager"]
        db.add(AppSetting(key=CONTAINERS_WHO_FLAG, value=datetime.now(timezone.utc).isoformat()))
        if readd:
            set_page_access(db, matrix)          # commits the flag with the matrix
        else:
            db.commit()
        names = lambda ks: [flow.profile_name(db, k) or k for k in ks] or "hech kim topilmadi"  # noqa: E731
        print(f"[startup] containers — who sees what: board → {keys}; "
              f"shift-manager alerts OFF{' (were on)' if was_on else ''}"
              f"{'; board re-ticked for shift-manager' if readd else ''}")
        _dm_report("ok", "Konteynerlar · kim nimani ko'radi",
                   status="«Konteynerlar» sahifasi mas'ullarga ochildi",
                   rows=[("📦", "AXO: «Konteynerlar» + «Konteyner berish»", names(axo)),
                         ("🚚", "Logistika: «Konteynerlar» + «Konteyner taqsimlash»", names(logi)),
                         ("👁", "Smena menejerlari", ["faqat ko'radi — tugma yo'q",
                                                      "Telegram ogohlantirishlari o'chirildi"
                                                      + ("" if was_on else " (o'chiq edi)")])],
                   notes=[("ℹ️", "Qayta yoqish: «Konteyner berish» → «Sozlamalar» → «Telegram xabarlari».")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] containers — who sees what failed: {exc}")
        _dm_report("fail", "Konteynerlar · sahifalar mas'ullarga ochilmadi", error=exc)
    finally:
        db.close()


# ── 21 Nov, later: the shift managers see ONLY «Konteynerlar» ───────────────
# `containers_who_sees_what` (above) left them «Konteyner berish» as watchers.
# The operator, the same evening: «shift managers should see only the
# containers page». So the role leaves `container-watch` in the STORED access
# matrix (the new default alone would not reach it); top-managers keep
# watching, and the board (`containers`) is untouched. Once, under a flag: a
# tick on the Access tab later sticks.
CONTAINER_WATCH_SM_OFF_FLAG = "oneshot:container_watch_shift_managers_off_nov21"


def container_watch_shift_managers_off() -> None:
    from app.permissions import get_page_access, set_page_access

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_WATCH_SM_OFF_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("container-watch", []))
        had = "shift-manager" in roles
        matrix["container-watch"] = [r for r in roles if r != "shift-manager"]
        db.add(AppSetting(key=CONTAINER_WATCH_SM_OFF_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the flag with the matrix
        board = "shift-manager" in matrix.get("containers", [])
        print(f"[startup] container watch: shift-manager {'removed' if had else 'was not on it'}; "
              f"board {'open' if board else 'NOT open'} to shift-manager")
        _dm_report("ok", "Konteynerlar · smena menejerlari faqat «Konteynerlar»ni ko'radi",
                   status="«Konteyner berish» smena menejerlaridan olib tashlandi" if had
                   else "«Konteyner berish» smena menejerlarida yo'q edi",
                   rows=[("👁", "Smena menejerlari ko'radi", "Konteynerlar" if board else "hech narsa — «Konteynerlar» ham yopiq"),
                         ("👁", "Top menejerlar", "o'zgarmadi")],
                   notes=[("ℹ️", "Qaytarish: «Ruxsatlar» → «Konteyner berish — kuzatish».")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container watch off for shift managers failed: {exc}")
        _dm_report("fail", "Konteynerlar · smena menejerlaridan «Konteyner berish» olib tashlanmadi", error=exc)
    finally:
        db.close()


# ── 24 Nov: «Qabul qilish» opened to logistics (docs/containers-flow.md) ────
# The operator, 2026-11-24, on «Konteyner taqsimlash»: «so we had here accept
# button … can you make it visible for logistics, they have to accept when AXO
# gives them the containers». The step shipped on 23 Nov behind the
# «Sozlamalar» switch `accept_step`, the admins' alone until the operator said
# so — this is that word. ONCE: the switch goes ON and the admins are told; an
# admin may switch it off again on «Sozlamalar» and this never turns it back.
CONTAINER_ACCEPT_ON_FLAG = "oneshot:container_accept_step_on_nov24"


def container_accept_step_on() -> None:
    from app.services import container_flow as flow

    title = "Konteynerlar · «Qabul qilish» logistlarga ochildi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_ACCEPT_ON_FLAG).first():
            return
        was = flow.settings(db)["accept_step"]
        db.add(AppSetting(key=CONTAINER_ACCEPT_ON_FLAG, value=datetime.now(timezone.utc).isoformat()))
        cfg = flow.save_settings(db, accept_step=True)          # commits the flag with the switch
        people = [p["name"] for p in flow.logistics_people(db)]
        on = lambda v: "yoqiq" if v else "o'chiq"                # noqa: E731
        print(f"[startup] container accept step: {'already on' if was else 'switched on'}; "
              f"logistics {len(people)}, notify {cfg['notify']}, reminder {cfg['notify_unaccepted']}, "
              f"colleagues {cfg['notify_accepted']}")
        _dm_report("ok", title,
                   status="Avval ham yoqiq edi" if was else "«Qabul qilish» qadami hammaga yoqildi",
                   rows=[("🚚", "Logistlar", people or ["hech kim — «Konteyner taqsimlash» ruxsati yo'q"]),
                         ("📨", "Logistlarga Telegram", on(cfg["notify"])),
                         ("⏰", "Qabul qilinmaguncha har 30 daqiqada eslatma", on(cfg["notify_unaccepted"])),
                         ("👥", "Biri qabul qilsa, qolganlariga xabar", on(cfg["notify_accepted"]))],
                   notes=[("ℹ️", "Endi logist so'rovni avval «Qabul qilish» bilan oladi, keyin taqsimlaydi. "
                                 "O'chirish: «Konteyner berish» → «Sozlamalar».")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container accept step on failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 6 Dec: Akbarov Tursunali's night unit starts at 20:00 (the operator: shift
# 2 opens at 17:00, but «his job starts at 20:00 … his containers should be
# ready at 20:00»; he finishes around 07:00). Every cell of his unit gets its
# own clock 20:00–07:00 on «Smena vaqtlari» — «Soatlik» and the container flow
# time his lines from 20:00 by his plan, and the split stops when the plan ends
# (`plan_ended`), like A1283 (4 Dec). Once, under its flag; edit it later on
# «Smena vaqtlari».
AKBAROV_HOURS_FLAG = "oneshot:cell_hours_akbarov_20_07_dec06"


def cell_hours_akbarov_night() -> None:
    from app.models import Cell
    from app.services import cell_lookup
    from app.services.people import fold_name

    title = "Smena vaqtlari · Akbarov Tursunali — 20:00 dan"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=AKBAROV_HOURS_FLAG).first():
            return
        w = fold_name("Akbarov Tursunali").replace("kh", "x")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name).replace("kh", "x") == w
                 or fold_name(m.name).replace("kh", "x").startswith(w + " ")]
        cells = cell_lookup.unit_cells(db, units[0].id) if len(units) == 1 else []
        if len(units) != 1 or not cells:
            why = f"brigadir — {len(units)} ta mos; yacheykalar — {len(cells)}"
            db.add(AppSetting(key=AKBAROV_HOURS_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Akbarov 20:00: nothing set — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        done = []
        for c in db.query(Cell).filter(Cell.id.in_([c["id"] for c in cells])).all():
            was = f"{c.shift_start or '—'}–{c.shift_end or '—'}"
            c.shift_start, c.shift_end = "20:00", "07:00"
            done.append(f"{c.verifix_code} · {was} → 20:00–07:00")
        db.add(AppSetting(key=AKBAROV_HOURS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Akbarov 20:00: {done}")
        _dm_report("ok", title, status=f"{len(done)} ta yacheyka",
                   rows=[("🌙", "Yacheykalar", done)],
                   notes=[("ℹ️", "Konteynerlar endi 20:00–21:00 soatidan hisoblanadi; "
                                 "reja tugagach to'xtaydi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Akbarov 20:00 failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── «ПЛАН/ФАКТ из SAP» for Suvonov Elshod OF (docs/production-quantities.md) ──
# 2026-12-07, the operator: «for the Suvonov Elshod Plan and Actual column … not
# written by hand … plans should take from SAP plan, and fact … from SAP fact»;
# from 7 Dec, past days untouched, code-less lines still typed. The switch is
# THE register's (`services/sap_qty`, «SAP avto-to'ldirish» → «Reja / Fakt»);
# this only presses it once for the one unit. Writes no quantity.
SUVONOV_SAP_QTY_FLAG = "oneshot:sap_qty_suvonov_dec07"


def sap_qty_suvonov_on() -> None:
    from datetime import date as _date
    from app.services import sap_qty
    from app.services.people import fold_name

    title = "Reja/Fakt SAP'dan · Suvonov Elshod — 7 dekabrdan"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=SUVONOV_SAP_QTY_FLAG).first():
            return
        w = fold_name("Suvonov Elshod")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=SUVONOV_SAP_QTY_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Suvonov SAP qty: nothing set — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        changed = sap_qty.set_unit(db, m.id, True, _date(2026, 12, 7))
        db.add(AppSetting(key=SUVONOV_SAP_QTY_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Suvonov SAP qty: {m.name} (#{m.id}) on from 2026-12-07, changed={changed}")
        _dm_report("ok", title, status=m.name or str(m.id),
                   notes=[("ℹ️", "SAP kodi bor qatorlarning Reja/Fakti — SAP reja/fakt, "
                                 "qo'lda kiritilmaydi; SAP kodsiz qatorlar qo'lda.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Suvonov SAP qty failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# 8 Dec, the operator, after ФАКТ was opened again (v4.800.0): «make for him
# write the plan written» — Suvonov Elshod's ПЛАН is typed by hand again too.
# Presses the switch OFF once (`sap_qty.set_unit`), as from 8 Dec: the era
# closes at 7 Dec, so the 7th keeps the SAP ПЛАН it was read with and from the
# 8th every line is typed, like any unit. Writes no quantity — the «SAP reja»
# column (the 8th's stand-in included) stays a column beside the typed ПЛАН.
SUVONOV_SAP_QTY_OFF_FLAG = "oneshot:sap_qty_suvonov_off_dec08"


def sap_qty_suvonov_off() -> None:
    from datetime import date as _date
    from app.services import action_log, sap_qty
    from app.services.people import fold_name

    title = "Reja yana qo'lda · Suvonov Elshod — 8 dekabrdan"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=SUVONOV_SAP_QTY_OFF_FLAG).first():
            return
        w = fold_name("Suvonov Elshod")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=SUVONOV_SAP_QTY_OFF_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Suvonov SAP qty off: nothing changed — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        changed = sap_qty.set_unit(db, m.id, False, _date(2026, 12, 8))
        if changed:
            action_log.record_system(
                "shopfloor", "production.sap_qty_set", target_kind="sap_qty",
                target_id=str(m.id), target_name=m.name or str(m.id), unit_id=m.id,
                details=[("note", "off")], changes=[("sap_qty", True, False)],
                reason="Suvonov: Reja yana qo'lda, 08.12 dan (one-shot 2026-12-08)")
        db.add(AppSetting(key=SUVONOV_SAP_QTY_OFF_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Suvonov SAP qty: {m.name} (#{m.id}) off from 2026-12-08, changed={changed}")
        _dm_report("ok", title, status=m.name or str(m.id),
                   notes=[("ℹ️", "8.12 dan Reja va Fakt qo'lda kiritiladi; 7.12 SAP rejasi bilan qoldi. "
                                 "«SAP reja» ustuni joyida.")
                          if changed else ("ℹ️", "Kalit allaqachon o'chiq edi — hech narsa o'zgarmadi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Suvonov SAP qty off failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()



# 9 Dec — the operator uploaded the 9th's SAP files and asked «mirror sap
# plans for plans»: Suvonov Elshod's ПЛАН on the 9th reads the «SAP reja»
# column (the switch on for that ONE day, era [9 Dec, 9 Dec]) — coded lines
# untypeable that day, code-less lines and ФАКТ still typed; typed again
# from the 10th. Nothing had been typed for the 9th, so nothing is hidden.
SUVONOV_SAP_DEC09_FLAG = "oneshot:sap_qty_suvonov_dec09_only"


def sap_qty_suvonov_dec09() -> None:
    from datetime import date as _date, timedelta
    from app.services import action_log, sap_qty
    from app.services.people import fold_name

    title = "Reja = SAP reja · Suvonov Elshod — faqat 9 dekabr"
    day = _date(2026, 12, 9)
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=SUVONOV_SAP_DEC09_FLAG).first():
            return
        w = fold_name("Suvonov Elshod")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=SUVONOV_SAP_DEC09_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        if sap_qty.on_day(sap_qty.eras(db), m.id, day):
            db.add(AppSetting(key=SUVONOV_SAP_DEC09_FLAG, value="already on"))
            db.commit()
            _dm_report("ok", title, status=m.name,
                       notes=[("ℹ️", "9.12 uchun kalit allaqachon yoqiq — hech narsa o'zgarmadi.")])
            return
        sap_qty.set_unit(db, m.id, True, day)
        sap_qty.set_unit(db, m.id, False, day + timedelta(days=1))
        db.flush()
        all_eras = sap_qty.eras(db)
        ok = (sap_qty.on_day(all_eras, m.id, day)
              and not sap_qty.on_day(all_eras, m.id, day + timedelta(days=1))
              and not sap_qty.is_on(all_eras, m.id))
        if not ok:
            raise RuntimeError(f"eras not as meant: {all_eras.get(m.id)}")
        action_log.record_system(
            "shopfloor", "production.sap_qty_set", target_kind="sap_qty",
            target_id=str(m.id), target_name=m.name or str(m.id), unit_id=m.id,
            details=[("note", "on 2026-12-09 only")], changes=[("sap_qty", False, True)],
            reason="Suvonov: 09.12 Reja SAP rejadan (one-shot 2026-12-09)")
        db.add(AppSetting(key=SUVONOV_SAP_DEC09_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Suvonov SAP qty: {m.name} (#{m.id}) on for 2026-12-09 only")
        _dm_report("ok", title, status=m.name or str(m.id),
                   notes=[("ℹ️", "9.12 da SAP kodli pozitsiyalarning Rejasi «SAP reja»dan o'qiladi; "
                                 "kodsiz pozitsiyalar va Fakt qo'lda. 10.12 dan Reja yana qo'lda.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Suvonov SAP qty 9 Dec failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# 8 Dec — Suvonov Elshod's teams count each SAP step on its OWN date
# (`pp_calc.OWN_DATE_WCS`, the operator: «put plan where actually it should
# be, if it's 8 then 8th plan»). The 8th was stored by the finish-day rule
# (F00001139 read 864 at A1435/A1436, 432 really worked there), so its «SAP
# reja» / «SAP fakt» at those teams are re-read once from the stored file:
# a pair with steps dated the 8th takes their numbers, a pair with none reads
# 0. SAP snapshot only — no typed ПЛАН/ФАКТ is read, written or cleared.
SUVONOV_OWN_DATE_FLAG = "oneshot:sap_own_date_suvonov_dec08"


def sap_own_date_suvonov() -> None:
    _sap_own_date_reread(SUVONOV_OWN_DATE_FLAG)


# …and the same morning, by the order's START day (A1431 still read 864: both
# orders' last step is dated the 8th, 1858862's ending yesterday's order — the
# operator: «it should be 432»). The 8th re-read once more by the new rule.
SUVONOV_START_DAY_FLAG = "oneshot:sap_start_day_suvonov_dec08"


def sap_start_day_suvonov() -> None:
    _sap_own_date_reread(SUVONOV_START_DAY_FLAG)


# …the order's start read at HIS teams only: Торт Барби F00001909 (order
# 1860797, its 0020 at A2682 on 7.12) fell to 0 on the 8th — «it should be
# 162». The 8th re-read once more.
SUVONOV_START_HERE_FLAG = "oneshot:sap_start_here_suvonov_dec08"


def sap_start_here_suvonov() -> None:
    _sap_own_date_reread(SUVONOV_START_HERE_FLAG)


def _sap_own_date_reread(flag: str) -> None:
    SUVONOV_OWN_DATE_FLAG = flag
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import (_moved_out_exclude, _sap_scope_of,
                                         _scoped_faza, _stored_slices)
    from app.services import action_log, pp_catalog
    from app.services.people import fold_name
    import json
    from app.services.pp_calc import OWN_DATE_WCS, faza_quantities

    day = _date(2026, 12, 8)
    title = "SAP reja o'z sanasida · Suvonov Elshod — 8 dekabr"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=SUVONOV_OWN_DATE_FLAG).first():
            return
        w = fold_name("Suvonov Elshod")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=SUVONOV_OWN_DATE_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Suvonov own-date: nothing done — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        pp_catalog.lock(db, [m.id], ns=pp_catalog.NS_QTY, shared=True)
        faza_ops, order_sku, order_deliv = _stored_slices(db, day)
        products, own_wcs, catalog_skus = _sap_scope_of(pp_catalog.at(db, m.id, day))
        agg = faza_quantities(_scoped_faza(
            faza_ops, order_sku, order_deliv, products, own_wcs, catalog_skus,
            _moved_out_exclude(db, m.id, day, products)), day)
        agg = {k: v for k, v in agg.items() if (k[1] or "").strip().upper() in OWN_DATE_WCS}
        rows = {(r.sap_code, r.work_center): r for r in db.query(PPDaily).filter(
            PPDaily.manager_id == m.id, PPDaily.date == day)
            if (r.work_center or "").strip().upper() in OWN_DATE_WCS}
        changed = []
        for k in set(rows) | set(agg):
            a = agg.get(k) or {"plan_qty": 0.0, "actual_qty": 0.0}
            row = rows.get(k)
            if row is None:
                row = PPDaily(manager_id=m.id, date=day, sap_code=k[0], work_center=k[1],
                              plan_qty=0, actual_qty=0)
                db.add(row)
            old = (float(row.plan_qty or 0), float(row.actual_qty or 0))
            new = (float(a["plan_qty"]), float(a["actual_qty"]))
            if old != new:
                changed.append((k, old, new))
            row.plan_qty, row.actual_qty = new
        db.flush()
        if changed:
            action_log.record_system(
                "shopfloor", "production.override_set", target_kind="override",
                target_id=f"{m.id}:{day}", target_name=m.name, unit_id=m.id, day=day,
                details=[("date", str(day)), ("sap_pairs", len(changed))],
                reason="Suvonov: SAP reja har bosqich o'z sanasida (one-shot 2026-12-08)")
        db.add(AppSetting(key=SUVONOV_OWN_DATE_FLAG, value=json.dumps(
            {"at": datetime.now(timezone.utc).isoformat(),
             "changed": [[k[0], k[1], o[0], o[1], n[0], n[1]] for k, o, n in sorted(changed)]})))
        db.commit()
        print(f"[startup] Suvonov own-date 8 Dec: {len(changed)} pairs changed")
        _dm_report("ok", title, status=f"{len(changed)} ta SAP pozitsiya o'zgardi",
                   rows=[("🔁", f"{k[0]} · {k[1]}", [f"{o[0]:g} → {n[0]:g}"])
                         for k, o, n in sorted(changed) if o[0] != n[0]][:25],
                   notes=[("ℹ️", "Faqat «SAP reja / SAP fakt» ustunlari; qo'lda yozilgan "
                                 "Reja va Fakt tegilmadi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Suvonov own-date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


def add_pp_daily_by_op() -> None:
    """`pp_daily.sap_by_op` (2026-12-07, `pp_calc.SPLIT_WCS`): a
    phase-split pair's early steps beside its snapshot. Additive, nullable —
    every row reads as before. A `run` step: every PPDaily read selects it."""
    from sqlalchemy import text
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE pp_daily ADD COLUMN IF NOT EXISTS sap_by_op JSONB"))
        db.commit()
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] pp_daily.sap_by_op skipped: {exc}")
    finally:
        db.close()


# ── A1231's PF and GP steps read apart (docs/production-quantities.md) ──────
# 2026-12-07, the operator: in Artikova Masuda's unit, at team A1231, a PF line
# reads the order whose PF step is today (S00001436 0040: 859357, 1,260), a GP
# line the order finishing today (yesterday's PF). First S00001436 alone
# (v4.789.0, flag …_s00001436_dec07), the same morning every product of the
# team (`pp_calc.SPLIT_WCS`); this re-joins every A1231 pair of the unit from
# 7 Dec once, from the stored files, SAP columns only — no typed value moves.
ARTIKOVA_SPLIT_FLAG = "oneshot:sap_phase_split_a1231_dec07"


def sap_phase_split_artikova() -> None:
    from datetime import date as _date
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog
    from app.services.people import fold_name

    title = "SAP reja PF / GP bo'yicha · A1231 · Artikova Masuda — 7 dekabrdan"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ARTIKOVA_SPLIT_FLAG).first():
            return
        w = fold_name("Artikova Masuda")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=ARTIKOVA_SPLIT_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] A1231 split: nothing done — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        pairs = {p for p in _sap_pairs(pp_catalog.at(db, m.id, _date(2026, 12, 7)).lines)
                 if p[1].strip().upper() == "A1231"}
        res = _rejoin_lines(db, m.id, pairs, since=_date(2026, 12, 7), commit=False, force=True)
        db.add(AppSetting(key=ARTIKOVA_SPLIT_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] A1231 split: {m.name} (#{m.id}) {len(pairs)} pairs {res}")
        _dm_report("ok", title, status=f"{len(pairs)} SKU · {res.get('days', 0)} kun",
                   notes=[("ℹ️", "PF qatori (masalan 0040) — bugun PF qilinadigan buyurtma; "
                                 "GP qatori (0060) va «0040 / 0060» — bugun tugaydigan buyurtma.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] A1231 split failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


def _sap_row_empty(r) -> bool:
    """A restated pp_daily row carrying nothing: no SAP figure, no per-step
    figure (`sap_by_op` — a phase-split pair whose own figure is 0 can still
    hold its early step's: S00001437 at A1231 on 9.12, 0 for the pair and 240
    for 0040, was dropped by the first A1231 restate), nothing typed."""
    if float(r.plan_qty or 0) or float(r.actual_qty or 0):
        return False
    if r.plan_override is not None or r.actual_override is not None:
        return False
    return not any(float((v or {}).get(f) or 0)
                   for v in (r.sap_by_op or {}).values() for f in ("plan_qty", "actual_qty"))


# ── A2731's steps count on their own SAP date (docs/production-quantities.md)
# 2026-12-08, the operator: S00001437's 0020 line at A2731 read 480 while its
# supervisor said «there is no plan for today», and F00002080 Муравейник read
# 49,500 (two orders finishing 8.12) where the base baked on 8.12 is 16,200 —
# «take plan only for today». The rule is `pp_calc.STEP_DATE_WCS` (it replaced
# the same morning's «one day before» rule, whose run carried the flag
# …_0020_day_before_dec08); this re-joins 8 Dec on once from the stored files
# for every unit the uploads already reached there (a pp_daily row at A2731 on
# 8.12) — SAP columns, and ПЛАН/ФАКТ only where a unit reads them from SAP.
A2731_SHIFT_FLAG = "oneshot:a2731_own_date_dec08"


def a2731_base_day_before() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · A2731 — har bosqich SAP'dagi o'z sanasida, 8 dekabrdan"
    day = _date(2026, 12, 8)
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=A2731_SHIFT_FLAG).first():
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date == day, PPDaily.work_center == "A2731").distinct().all()})
        done = []
        for mid in mids:
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[1].strip().upper() == "A2731"}
            # restated like an upload: a pair the re-join no longer finds reads
            # nothing — its snapshot zeroed, the row dropped if nobody typed on it
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.work_center == "A2731").all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, len(pairs), res.get("days", 0)))
        db.add(AppSetting(key=A2731_SHIFT_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] A2731 own date: {done}")
        _dm_report("ok", title, status=f"{len(mids)} brigadir",
                   notes=[("ℹ️", "A2731 qatorlari — faqat bugun sanasi bilan "
                                 "qilinadigan bosqich (masalan 0020 korj).")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] A2731 own date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()




# ── A2751's steps on their own SAP date (2026-12-11) ────────────────────────
# `pp_calc.STEP_DATE_TEAMS`: Talipova Mamura's A2751 makes today what A1461
# finishes tomorrow, so its «SAP reja» is the steps SAP dates today, not the
# orders finishing today. 11 Dec on, already ingested, is restated once at
# A2751 for every unit the uploads reached there — as `a2731_base_day_before`.
A2751_OWN_FLAG = "oneshot:a2751_own_date_dec11"


def a2751_own_date() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · A2751 — har bosqich SAP'dagi o'z sanasida, 11 dekabrdan"
    day, wc = _date(2026, 12, 11), "A2751"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=A2751_OWN_FLAG).first():
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date >= day, PPDaily.work_center == wc).distinct().all() if m is not None})
        done = []
        for mid in mids:
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[1].strip().upper() == wc}
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.work_center == wc).all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, len(pairs), res.get("days", 0)))
        db.add(AppSetting(key=A2751_OWN_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] A2751 own date: {done}")
        _dm_report("ok", title, status=f"{len(mids)} brigadir",
                   notes=[("ℹ️", "A2751 — bugungi reja (ertaga A1461 tugatadigan buyurtmalar).")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] A2751 own date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── F00002592 at A28910 on its own SAP date (2026-12-12) ────────────────────
# `pp_calc.STEP_DATE_PAIRS`: Круглый Вишнёво-яблочный пирог's 0060 at A28910
# counts on the date SAP gives it, so order 1865129's 480 belongs to 12.12, not
# 1864032's 320 (finishing 12.12, its A28910 step on 11.12). 12.12 on is
# restated once for every unit whose catalog holds the pair — as
# `s182_a2751_own_date`.
F2592_A28910_FLAG = "oneshot:f00002592_a28910_own_date_dec12"


def f2592_a28910_own_date() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · F00002592 A28910 — SAP'dagi o'z sanasida, 12 dekabrdan"
    day = _date(2026, 12, 12)
    sku, wc = "F00002592", "A28910"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=F2592_A28910_FLAG).first():
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date >= day).distinct().all() if m is not None})
        done = []
        for mid in mids:
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[0].strip().upper() == sku and p[1].strip().upper() == wc}
            if not pairs:
                continue
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.sap_code == sku,
                                            PPDaily.work_center == wc).all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, res.get("days", 0)))
        db.add(AppSetting(key=F2592_A28910_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] F00002592 A28910 own date: {done}")
        _dm_report("ok", title, status=f"{len(done)} brigadir",
                   notes=[("ℹ️", "Круглый Вишнёво-яблочный пирог (A28910) — buyurtma 1865129, "
                                 "480, 12 dekabrda ko'rinadi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] F00002592 A28910 own date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── A28910's steps on their own SAP date (2026-12-15) ───────────────────────
# `pp_calc.STEP_DATE_TEAMS`: Abdukarimov Sanjar's A28910 — Пирог творог вишня
# F00002591 read 1 120 on 15.12 (400 of the day's step + 720 of an order
# finishing 15.12 whose step there was dated 14.12). 15 Dec on, already
# ingested, is restated once at A28910 for every unit the uploads reached
# there — as `a2751_own_date`.
A28910_OWN_FLAG = "oneshot:a28910_own_date_dec15"


def a28910_own_date() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · A28910 — har bosqich SAP'dagi o'z sanasida, 15 dekabrdan"
    day, wc = _date(2026, 12, 15), "A28910"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": A28910_OWN_FLAG})
        if db.query(AppSetting).filter_by(key=A28910_OWN_FLAG).first():
            db.rollback()
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date >= day, PPDaily.work_center == wc).distinct().all() if m is not None})
        done = []
        for mid in mids:
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.work_center == wc).all()
            # every day it clears re-joins that day's catalog pairs, never
            # one day's (the A0081 lesson, 2026-12-14)
            pairs = {p for d in ({day} | {r.date for r in rows})
                     for p in _sap_pairs(pp_catalog.at(db, mid, d).lines)
                     if p[1].strip().upper() == wc}
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, len(pairs), res.get("days", 0)))
        db.add(AppSetting(key=A28910_OWN_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] A28910 own date: {done}")
        _dm_report("ok", title, status=f"{len(mids)} brigadir",
                   notes=[("ℹ️", "Пирог творог вишня F00002591 (A28910) — 15 dekabrda 400.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] A28910 own date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── F00000561 at A0081 on its own SAP date (2026-12-12) ──────────────────────
# `pp_calc.STEP_DATE_PAIRS`: Конфитюр Малиновый's 0020 at A0081 counts on the
# date SAP gives it, so order 1864831's 30 reads on 12.12 (finishing 13.12).
# 12.12 on is restated once — as `f2592_a28910_own_date`.
F561_A0081_FLAG = "oneshot:f00000561_a0081_own_date_dec12"


def f561_a0081_own_date() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · F00000561 A0081 — SAP'dagi o'z sanasida, 12 dekabrdan"
    day = _date(2026, 12, 12)
    sku, wc = "F00000561", "A0081"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=F561_A0081_FLAG).first():
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date >= day).distinct().all() if m is not None})
        done = []
        for mid in mids:
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[0].strip().upper() == sku and p[1].strip().upper() == wc}
            if not pairs:
                continue
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.sap_code == sku,
                                            PPDaily.work_center == wc).all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, res.get("days", 0)))
        db.add(AppSetting(key=F561_A0081_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] F00000561 A0081 own date: {done}")
        _dm_report("ok", title, status=f"{len(done)} brigadir",
                   notes=[("ℹ️", "Конфитюр Малиновый (A0081) — buyurtma 1864831, 30, 12 dekabrda ko'rinadi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] F00000561 A0081 own date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── S00001863's piece steps in kilograms (2026-12-12) ───────────────────────
# `pp_parser.PIECES_AS_KG`: ПФ Аморе мини's 0040 (600 ШТ, order 1865430) reads
# 4.8 kg beside its 0020 крем. The stored фаза slices from 12.12 on are
# converted once, then every unit whose catalog holds the product is restated
# from them — as `f2592_a28910_own_date`.
S1863_KG_FLAG = "oneshot:s00001863_pieces_as_kg_dec12"


def s1863_pieces_as_kg() -> None:
    _pieces_as_kg_restate("S00001863", S1863_KG_FLAG,
                          "Faza · S00001863 — dona bosqichlari kilogrammda, 12 dekabrdan",
                          "ПФ Аморе мини — buyurtma 1865430: 0040 600 ШТ → 4.8 КГ.")


# S00001864 (ПФ Ананас конфи на Экзот мини, order 1865429: 0040 605 ШТ → 4.84
# kg) — added to `pp_parser.PIECES_AS_KG` the same afternoon, restated alike.
S1864_KG_FLAG = "oneshot:s00001864_pieces_as_kg_dec12"


def s1864_pieces_as_kg() -> None:
    _pieces_as_kg_restate("S00001864", S1864_KG_FLAG,
                          "Faza · S00001864 — dona bosqichlari kilogrammda, 12 dekabrdan",
                          "ПФ Ананас конфи на Экзот мини — buyurtma 1865429: 0040 605 ШТ → 4.84 КГ.")


# S00001865 (ПФ Конфи апельсинка мини, order 1867574: 0040 580 ШТ → 4.64 kg) —
# added to `pp_parser.PIECES_AS_KG` on 2026-12-14; its line read «SAP reja» 585
# (4.64 + 580 summed, two steps in two units). Restated alike.
S1865_KG_FLAG = "oneshot:s00001865_pieces_as_kg_dec14"


def s1865_pieces_as_kg() -> None:
    _pieces_as_kg_restate("S00001865", S1865_KG_FLAG,
                          "Faza · S00001865 — dona bosqichlari kilogrammda",
                          "ПФ Конфи апельсинка мини — buyurtma 1867574: 0040 580 ШТ → 4.64 КГ.")


def _pieces_as_kg_restate(sku: str, flag: str, title: str, note: str) -> None:
    from datetime import date as _date
    from sqlalchemy.orm.attributes import flag_modified
    from app.models import PPDaily, PPUpload
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog
    from app.services.pp_parser import pieces_as_kg

    day = _date(2026, 12, 12)
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        steps = 0
        for up in db.query(PPUpload).filter(PPUpload.file_type == "faza",
                                            PPUpload.date >= day).all():
            rows = [list(r) for r in (up.rows or [])]
            ops = [{"order": r[0], "op": r[1], "sku": r[3], "plan": r[5], "conf": r[8],
                    "unit": r[9], "i": i}
                   for i, r in enumerate(rows) if len(r) > 9 and str(r[3]).upper() == sku]
            n = pieces_as_kg(ops, {})
            if not n:
                continue
            for op in ops:
                rows[op["i"]][5], rows[op["i"]][8], rows[op["i"]][9] = op["plan"], op["conf"], op["unit"]
            up.rows = rows
            flag_modified(up, "rows")
            steps += n
        db.flush()
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date >= day).distinct().all() if m is not None})
        done = []
        for mid in mids:
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[0].strip().upper() == sku}
            if not pairs:
                continue
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.sap_code == sku).all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, res.get("days", 0)))
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] {sku} pieces as kg: {steps} steps, {done}")
        _dm_report("ok", title, status=f"{steps} bosqich · {len(done)} brigadir",
                   notes=[("ℹ️", note)])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] {sku} pieces as kg failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── A0081 on its orders' start date (2026-12-12) ──────────────────────────
# `pp_calc.OWN_DATE_TEAMS`: every step at A0081 counts on the day its order's
# first step there is dated — plan and «Поставлено» once. 12.12 on is restated
# once for every unit whose catalog holds a line at A0081, as
# `f2592_a28910_own_date` does per pair.
A0081_OWN_FLAG = "oneshot:a0081_own_date_dec12"


def a0081_own_date(flag: str = A0081_OWN_FLAG) -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja / fakt · A0081 — buyurtmaning birinchi bosqichi sanasida, 12 dekabrdan"
    day = _date(2026, 12, 12)
    wc = "A0081"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date >= day).distinct().all() if m is not None})
        done = []
        for mid in mids:
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[1].strip().upper() == wc}
            if not pairs:
                continue
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.work_center == wc).all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, len(pairs), res.get("days", 0)))
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] A0081 own date: {done}")
        _dm_report("ok", title, status=f"{len(done)} brigadir",
                   notes=[("ℹ️", "A0081: buyurtma reja va «Поставлено» bir marta, birinchi "
                                 "bosqich sanasida (masalan 1864831 — 30, 12 dekabr).")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] A0081 own date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── A product's ONLY step at A1231 on its own SAP date (2026-12-09) ─────────
# `pp_calc.LONE_STEP_FROM`: Тарт Ореховый F00002564's PF 0040 at A1231 read
# 30 (order 1860349, its 0040 on 8.12) on 9.12, where the PF made that day is
# order 1861553's 10. 9.12 on is restated once at A1231 for every unit whose
# catalog has a line there — as `s182_a2751_own_date`: the snapshot zeroed,
# re-joined from the stored files, a row left empty and untyped dropped.
# (Run again as `…_dec09b` the same day, once a zero-quantity step stopped
# counting as a step — `pp_calc._steps_at`; the first run left F00002564 at 30.)
# (And as `…_dec09c` once the lone step split like a pair: the 0040 line the
# PF made that day, the 0060 «GP» line the order finishing that day.)
# (And as `…_dec09d`: `…_dec09c` dropped S00001437's row — 0 for the pair,
# 240 for its 0040 — before `_sap_row_empty` read `sap_by_op`.)
A1231_LONE_FLAG = "oneshot:a1231_lone_step_own_date_dec09d"

# v4.865.0 (Sunday → Monday) and v4.866.0 (each step on its own date) were
# reverted on 2026-12-14 on the operator's word — «SAP plan was perfect but it
# changed to all incorrect now». Their one-shots had restated A0081 from 12.12
# under those rules; this restates it once more under the order-start rule.
A0081_BACK_FLAG = "oneshot:a0081_back_to_order_start_dec14"


def a0081_back_to_start() -> None:
    a0081_own_date(A0081_BACK_FLAG)


# `pp_calc.SUNDAY_TO_MONDAY` (2026-12-14): F00000561 at A0081 — order 1865782,
# started Sunday 13.12, counts on the 14th. Its line alone is cleared from
# 13.12 and re-joined, for every unit whose catalog held it on any of those days.
F561_SUNDAY_FLAG = "oneshot:f00000561_a0081_sunday_to_monday_dec14"


def f561_sunday_to_monday() -> None:
    from datetime import date as _date, timedelta as _td
    from app.models import Manager, PPDaily
    from app.routers.production import _autofill_off_ids, _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · F00000561 A0081 — yakshanba buyurtmasi dushanbada"
    day = _date(2026, 12, 13)
    last = datetime.now(timezone.utc).date() + _td(days=1)
    pair = ("F00000561", "A0081")
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=F561_SUNDAY_FLAG).first():
            return
        done = []
        off = _autofill_off_ids(db)
        for (mid,) in db.query(Manager.id).order_by(Manager.id).all():
            if mid in off:
                continue
            held, d = False, day
            while d <= last and not held:
                held = any(p[0].strip().upper() == pair[0] and p[1].strip().upper() == pair[1]
                           for p in _sap_pairs(pp_catalog.at(db, mid, d).lines))
                d += _td(days=1)
            if not held:
                continue
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.sap_code == pair[0],
                                            PPDaily.work_center == pair[1]).all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, {pair}, since=day, commit=False, force=True)
            db.flush()
            done.append((mid, len(rows), res.get("rows", 0)))
        db.add(AppSetting(key=F561_SUNDAY_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] F00000561 Sunday → Monday: {done}")
        _dm_report("ok", title, status=f"{len(done)} brigadir",
                   notes=[("ℹ️", "1865782 (Малиновый конфитюр, 30) — 13 dekabr (yakshanba) "
                                 "o'rniga 14 dekabrda.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] F00000561 Sunday → Monday failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# …and the A0081 restates above (`a0081_own_date`, the reverted Sunday and
# step-date ones, `a0081_back_to_start`) each ZEROED every A0081 row from 12.12
# and deleted the empty ones, but re-joined only the pairs the unit's catalog held
# ON 12.12 — a line added later (ПФ Конфи апельсинка мини S00001865, Aripova
# Manzura's) lost its stored figures and read nothing on 14.12, with both its
# steps plainly 4.64 kg on the «Faza» tab. This re-joins every A0081 pair ANY
# catalog of the unit held on any day from 12.12 on, deleting nothing.
A0081_REJOIN_FLAG = "oneshot:a0081_rejoin_every_line_dec14"


def a0081_rejoin_every_line() -> None:
    from datetime import date as _date, timedelta as _td
    from app.models import Manager
    from app.routers.production import _autofill_off_ids, _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · A0081 — 12 dekabrdan keyin qo'shilgan qatorlar qayta to'ldirildi"
    day = _date(2026, 12, 12)
    last = datetime.now(timezone.utc).date() + _td(days=1)
    wc = "A0081"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=A0081_REJOIN_FLAG).first():
            return
        done = []
        off = _autofill_off_ids(db)
        for (mid,) in db.query(Manager.id).order_by(Manager.id).all():
            if mid in off:
                continue
            pairs: set = set()
            d = day
            while d <= last:
                pairs |= {p for p in _sap_pairs(pp_catalog.at(db, mid, d).lines)
                          if p[1].strip().upper() == wc}
                d += _td(days=1)
            if not pairs:
                continue
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            done.append((mid, len(pairs), res.get("rows", 0)))
        db.add(AppSetting(key=A0081_REJOIN_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] A0081 rejoin every line: {done}")
        _dm_report("ok", title, status=f"{len(done)} brigadir",
                   notes=[("ℹ️", "A0081: 12 dekabrdan keyin katalogga qo'shilgan qatorlar "
                                 "(masalan S00001865 — 4.64 kg) SAP rejasi qayta yozildi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] A0081 rejoin every line failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


def a1231_lone_own_date() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · A1231 — yagona bosqich (PF) SAP'dagi o'z sanasida, 9 dekabrdan"
    day = _date(2026, 12, 9)
    wc = "A1231"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=A1231_LONE_FLAG).first():
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date == day).distinct().all() if m is not None})
        done = []
        for mid in mids:
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[1].strip().upper() == wc}
            if not pairs:
                continue
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.work_center == wc).all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, len(pairs), res.get("days", 0)))
        db.add(AppSetting(key=A1231_LONE_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] A1231 lone step own date: {done}")
        _dm_report("ok", title, status=f"{len(done)} brigadir",
                   notes=[("ℹ️", "A1231'da bitta bosqichi bor mahsulot (masalan F00002564 "
                                 "0040) — bugun SAP'da sanalangan buyurtma.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] A1231 lone step own date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()

# ── S00000182's filling at A2751 on its own SAP date (2026-12-09) ───────────
# `pp_calc.STEP_DATE_PAIRS`: ПФ Чизкейк Экзотик's 0020 at A2751 counts on the
# date SAP gives it, so order 1861228's 240 (0020 on 9.12, finishing 10.12)
# belongs to 9.12. That day, already ingested, is restated once for every unit
# whose catalog holds the pair — like `a2731_base_day_before`: the pair's SAP
# snapshot zeroed, re-joined from the stored files, a row left empty and
# untyped dropped.
S182_A2751_FLAG = "oneshot:s00000182_a2751_own_date_dec09"


def s182_a2751_own_date() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog

    title = "SAP reja · S00000182 A2751 — 0020 SAP'dagi o'z sanasida, 9 dekabrdan"
    day = _date(2026, 12, 9)
    sku, wc = "S00000182", "A2751"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=S182_A2751_FLAG).first():
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date == day).distinct().all() if m is not None})
        done = []
        for mid in mids:
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[0].strip().upper() == sku and p[1].strip().upper() == wc}
            if not pairs:
                continue
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.sap_code == sku,
                                            PPDaily.work_center == wc).all()
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            done.append((mid, res.get("days", 0)))
        db.add(AppSetting(key=S182_A2751_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] S00000182 A2751 own date: {done}")
        _dm_report("ok", title, status=f"{len(done)} brigadir",
                   notes=[("ℹ️", "ПФ Чизкейк Экзотик 0020 (A2751) — buyurtma 1861228, 240, "
                                 "9 dekabrda ko'rinadi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] S00000182 A2751 own date failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()

# ── the container day opens at 06:00 (docs/containers-flow.md) ──────────────
# 2026-12-01, the operator: «show 6 am and 7 am too for today» — the day of
# the container flow moved from 08:00 → 08:00 to 06:00 → 06:00
# (`container_flow.DAY_START_HOUR`). A request's (day, hour) is kept with its
# hour within 6…29 (`canon`), so every request and every brigadir's extra made
# for 06:00 or 07:00 — hour 30 or 31 of the day before — is re-keyed to the
# next day's 6 or 7 (and a stray hour before 06:00 named on its own date goes
# to the day before, 24…29). The MOMENT of each (`hour_start`) is untouched:
# only the page it is listed on changes. Once.
CONTAINER_DAY_06_FLAG = "oneshot:container_day_opens_at_06_dec01"


def container_day_opens_at_06() -> None:
    from sqlalchemy import text as _text

    title = "Konteynerlar · kun 06:00 dan boshlanadi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_DAY_06_FLAG).first():
            return
        moved = {}
        for table in ("container_requests", "container_extras"):
            fwd = db.execute(_text(f"UPDATE {table} SET day = day + 1, hour = hour - 24 WHERE hour >= 30")).rowcount
            back = db.execute(_text(f"UPDATE {table} SET day = day - 1, hour = hour + 24 WHERE hour < 6")).rowcount
            moved[table] = (int(fwd or 0), int(back or 0))
        db.add(AppSetting(key=CONTAINER_DAY_06_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] container day opens at 06:00: {moved}")
        (rf, rb), (ef, eb) = moved["container_requests"], moved["container_extras"]
        _dm_report("ok", title,
                   status="So'rovlar yangi kunga ko'chirildi",
                   rows=[("📦", "06:00 va 07:00 so'rovlari ertasi kunga", [str(rf)]),
                         ("➕", "Qo'shimcha so'rovlar", [str(ef)]),
                         ("↩️", "06:00 dan oldingi soatlar avvalgi kunga", [str(rb + eb)])],
                   notes=[("ℹ️", "So'rovlarning vaqti o'zgarmadi — faqat qaysi kun sahifasida ko'rinishi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container day at 06:00 failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── the 13 Nov window edits, dated (docs/data-fixes.md) ─────────────────────
# Written 15:36–16:09 on 13 Nov 2026, before a window write could be dated
# (docs/checklist.md «A change of a task's hours counts FROM A DAY»), so every
# earlier night of these three shift-2 leaders (unit Ergashev Muxriddin) was
# re-judged against them. None of the three had a window of their own before
# (no window edit of theirs since the register began, 23 Aug).
WINDOWS_NOV13_FLAG = "oneshot:date_window_edits_nov13"
_NOV13_WIN = {1: ("21:30", "22:00"), 2: ("20:00", "20:20"), 3: ("20:00", "05:00"),
              4: ("20:00", None), 5: ("20:00", "23:00"), 6: ("20:00", "05:00"),
              7: ("03:00", "05:00"), 8: ("20:00", "05:00"), 9: ("00:00", "01:00"),
              10: ("03:00", None), 11: ("20:00", "21:00"), 12: ("03:00", "05:00"),
              13: ("03:00", None)}
# Davlatov 270 · Abdusamatov 271 · Murodjonov 315; only Davlatov's task 4 differs.
_NOV13_LEADERS = {270: {4: ("20:00", "05:00")}, 271: {}, 315: {}}


def date_window_edits_nov13() -> None:
    """Record each of those edits as counting from 13 Nov (before = no own
    window), then re-derive the verdicts, so the nights before 13 Nov are judged
    by the unit's hours again. A pair whose live window no longer matches, or
    that already carries a dated change, is skipped and named. Once."""
    import json

    from app.models import LeaderTaskLeaderSetting, LeaderTaskRuleChange
    from app.services import leader_ai, leader_rule_eras

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=WINDOWS_NOV13_FLAG).first():
            return
        dated, skipped = 0, []
        for lid, own in _NOV13_LEADERS.items():
            for tid, (lo, hi) in {**_NOV13_WIN, **own}.items():
                row = (db.query(LeaderTaskLeaderSetting)
                       .filter_by(leader_id=lid, task_id=tid).first())
                if (row is None or (row.win_from, row.win_to) != (lo, hi)
                        or db.query(LeaderTaskRuleChange).filter_by(
                            level="leader", scope_id=lid, task_id=tid).first()):
                    skipped.append(f"{lid}/{tid}")
                    continue
                for field, val in (("win_from", lo), ("win_to", hi)):
                    if val is not None:
                        db.add(LeaderTaskRuleChange(
                            task_id=tid, level="leader", scope_id=lid,
                            field=field, before=None, after=val,
                            from_day="2026-11-13",
                            by="system (one-shot 2026-11-13)"))
                dated += 1
        db.commit()
        leader_rule_eras._forget()
        moved = leader_ai.sync_date_flags(db, list(_NOV13_WIN))
        db.add(AppSetting(key=WINDOWS_NOV13_FLAG, value=json.dumps(
            {"dated": dated, "skipped": skipped, "moved": moved})))
        db.commit()
        print(f"[startup] 13 Nov windows dated: {dated}, skipped {skipped}, "
              f"verdicts moved {moved}")
        _dm_admins_plain(
            "✅ <b>13-noyabr oyna o'zgarishlari endi 13-noyabrdan hisoblanadi</b>\n"
            f"Uch lider, {dated} ta vazifa; qayta baholangan javoblar: {moved}."
            + (f"\nO'tkazib yuborildi: {', '.join(skipped)}" if skipped else ""))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] 13 Nov windows failed: {exc}")
    finally:
        db.close()


# The operator, 2026-11-13: 1711, 1811, 4712–4714 and 4721–4727 were kept off
# /cells by the Verifix sync until v4.497.0 (each had a CLOSED coded twin the
# sync took instead), so October scored them for nobody. They existed all
# October, and our frozen 31 Oct staff list seats the same «Лидер» in each as
# Verifix does today. So October credits them: each one-leader cell's «Egasi»
# is dated from 1 Oct (a `verifix` event, so the sync still decides it from
# now on), and the 12 cells join October's frozen turnover map. Nothing after
# 1 Oct is touched; an owner who is no longer the 31 Oct person is skipped.
# Runs once (flag); before the sync has created all 12 it waits for the next
# start. docs/data-fixes.md.
OCT_DISPATCH_FLAG = "oneshot:dispatch_cells_october_nov13"
_OCT_DISPATCH_CODES = ("1711", "1811", "4712", "4713", "4714", "4721",
                       "4722", "4723", "4724", "4725", "4726", "4727")
_OCT_DISPATCH_OWNERS = {"1811": "egamshukurov", "4713": "masharipova", "4714": "nazarov",
                        "4721": "xushvaxtiyeva", "4725": "xaydarov", "4727": "qaxorov"}


def backdate_dispatch_cells_october() -> None:
    import json

    from app.models import Cell, TurnoverMonth
    from app.services import cell_links, kept_answer, turnover

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=OCT_DISPATCH_FLAG).first():
            return
        cells = {c.verifix_code: c for c in
                 db.query(Cell).filter(Cell.verifix_code.in_(_OCT_DISPATCH_CODES)).all()}
        if len(cells) != len(_OCT_DISPATCH_CODES):
            print(f"[startup] October dispatch cells: {len(cells)}/12 on /cells yet — waiting")
            return
        owners, skipped = [], []
        for code, surname in _OCT_DISPATCH_OWNERS.items():
            c = cells[code]
            p = db.get(RoleProfile, c.owner_id) if c.owner_id else None
            if p is None or surname not in (p.name or "").lower():
                skipped.append(code)
                continue
            if cell_links.record(db, c, "owner_id", c.owner_id, src="verifix",
                                 by="Verifix (31.10 ro'yxati)",
                                 vfx={"backfill": "2026-11-13", "why": "hidden by the sync until v4.497.0"},
                                 effective_from=date(2026, 10, 1)):
                owners.append(code)
        # The map below reads the links through their own session: commit first.
        db.commit()
        cell_links.forget()
        m = date(2026, 10, 1)
        row = db.get(TurnoverMonth, m)
        added = []
        if row is not None and isinstance(row.cell_map, dict):
            now = turnover.cell_map(db, turnover.last_day(m))
            cmap = dict(row.cell_map)
            for code in _OCT_DISPATCH_CODES:
                k = turnover.code_key(code)
                if k not in cmap and k in now:
                    cmap[k] = now[k]
                    added.append(code)
            row.cell_map = cmap
        db.add(AppSetting(key=OCT_DISPATCH_FLAG,
                          value=json.dumps({"owners": owners, "skipped": skipped, "turnover_map": added})))
        db.commit()
        kept_answer.forget_all()
        print(f"[startup] October dispatch cells: owners from 1 Oct {owners}, skipped {skipped}, "
              f"October turnover map +{added}")
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] October dispatch cells failed: {exc}")
    finally:
        db.close()


# 2026-11-20, the lost-workers audit (docs/data-fixes.md «Two roster fixes from
# the lost-workers audit»). Two file-era days, fixed ONCE, every row named by
# the id production returned that evening: a row that no longer reads the same
# refuses the whole run, and nothing is written but the refusal.
#  · 5 Sep, Axmedova Munisa: three workers sent home early were blanked by rule
#    (their hours kept as a nameless row) and then put back by the «repair»
#    button on 8 Sep, because documents 3705-3707 never recorded what they did.
#    The three named rows go, and the documents get the record 3702 carries —
#    without it the page calls the three lost again and one press of repair
#    doubles them again.
#  · 13 Sep, Raximova Kamola: Babayeva Umida's cell 8218 came in a late file
#    and the day closed before it was written. Her file row is copied in, the
#    way a Save would have written it.
LOST_WORKERS_FIX_FLAG = "oneshot:lost_workers_fix_nov20"
_LWF_DAY, _LWF_UNIT = date(2026, 9, 5), 20
# (the named double, its nameless leftover, the document, the worker)
_LWF_DOUBLES = (
    (140289, 138826, 3705, "MAMAYEVA RAXIMA BAXTIYAROVNA"),
    (140290, 138827, 3706, "MAXMUDOVA UGILOY SAIDALIYEVNA"),
    (140291, 138831, 3707, "SAYFULLAYEVA SHOXSANAM XAYRULLAYEVNA"),
)
_LWF_ADD = {"day": date(2026, 9, 13), "batch_row": 60822, "unit": 9, "cell": "8218",
            "worker": "BABAYEVA UMIDA KOZIM QIZI"}


def _lost_workers_fix(db) -> dict:
    """Every check first, then every write; the caller commits. ValueError =
    a row is not what production showed on 2026-11-20, and nothing was written."""
    import copy

    from sqlalchemy.orm.attributes import flag_modified

    from app.models import AttendanceBatch, AttendanceBatchCell, AttendanceBatchRow

    def need(ok, why):
        if not ok:
            raise ValueError(why)

    plan = []
    for named_id, left_id, doc_id, name in _LWF_DOUBLES:
        named, left, doc = db.get(Attendance, named_id), db.get(Attendance, left_id), db.get(HrDocument, doc_id)
        need(named is not None and (named.manager_id, named.date, named.worker_name, named.split_of)
             == (_LWF_UNIT, _LWF_DAY, name, None), f"row {named_id} changed")
        need(left is not None and (left.manager_id, left.date, left.worker_name, left.verifix_code)
             == (_LWF_UNIT, _LWF_DAY, None, named.verifix_code), f"leftover {left_id} changed")
        need(not db.query(Attendance).filter(Attendance.split_of == named_id).count(),
             f"row {named_id} is split")
        need(db.query(Attendance).filter(Attendance.date == _LWF_DAY,
                                         Attendance.worker_name == name).count() == 1,
             f"{name}: not exactly one row on the day")
        need(doc is not None and (doc.doc_type, doc.status, doc.manager_id, doc.date)
             == ("people_exchange", "approved", _LWF_UNIT, _LWF_DAY), f"document {doc_id} changed")
        payload = copy.deepcopy(doc.payload or {})
        emps = [e for e in payload.get("employees") or [] if (e or {}).get("worker_name") == name]
        need(payload.get("target_type") == "task" and len(emps) == 1 and not emps[0].get("applied"),
             f"document {doc_id} already records its effect")
        plan.append((named, left, doc, payload, emps[0]))

    a = _LWF_ADD
    br = db.get(AttendanceBatchRow, a["batch_row"])
    need(br is not None and (br.worker_name, br.verifix_code) == (a["worker"], a["cell"]), "the file row changed")
    batch = db.get(AttendanceBatch, br.batch_id)
    need(batch is not None and batch.date == a["day"], "the file row is of another day")
    cell = db.query(AttendanceBatchCell).filter_by(batch_id=br.batch_id, verifix_code=a["cell"]).first()
    need(cell is not None and cell.included and cell.manager_id == a["unit"], "cell 8218's routing changed")
    need(not db.query(Attendance).filter(Attendance.date == a["day"],
                                         Attendance.worker_name == a["worker"]).count(),
         "the worker already has a row on the day")

    cols = [c.name for c in Attendance.__table__.columns]
    removed = []
    for named, left, doc, payload, emp in plan:
        removed.append({c: getattr(named, c) for c in cols})   # the undo
        db.delete(named)
        emp["applied"] = {"side": "below_min", "leftover_id": left.id,
                          "recv_leftover_id": None, "task_blanked": True}
        doc.payload = payload   # a NEW object: these documents' own edit in place never persisted
        flag_modified(doc, "payload")
    row = Attendance(manager_id=cell.manager_id, date=a["day"], worker_name=br.worker_name,
                     job_title=br.job_title, schedule=br.schedule, clock_in_out=br.clock_in_out,
                     hours_worked=br.hours_worked, early_arrival_min=br.early_arrival_min,
                     effective_hours=br.effective_hours, verifix_code=br.verifix_code)
    db.add(row)
    db.flush()
    return {"removed": removed, "documents": [d for _n, _l, d, _w in _LWF_DOUBLES], "added": row.id}


# …and document 4027 the same evening (the operator: «Yes, clear it»):
# Sayfullayeva, 11 Sep, sent home after 46 minutes — the same unrecorded
# blanking, with nothing doubled yet: the page called her «lost» and a repair
# would have doubled her. Her 0.76 h are nameless row 147516 (147512 beside it,
# 0 h, is document 4023's). Only the document's record is written.
LOST_WORKERS_DOC_FLAG = "oneshot:lost_workers_doc4027_nov20"


def _mark_sent_home_doc(db) -> dict:
    """Every check first, then the one write; the caller commits."""
    import copy
    from decimal import Decimal

    from sqlalchemy.orm.attributes import flag_modified

    day, unit, left_id = date(2026, 9, 11), 20, 147516
    name = "SAYFULLAYEVA SHOXSANAM XAYRULLAYEVNA"

    def need(ok, why):
        if not ok:
            raise ValueError(why)

    doc, left = db.get(HrDocument, 4027), db.get(Attendance, left_id)
    need(doc is not None and (doc.doc_type, doc.status, doc.manager_id, doc.date)
         == ("people_exchange", "approved", unit, day), "document 4027 changed")
    payload = copy.deepcopy(doc.payload or {})
    emps = [e for e in payload.get("employees") or [] if (e or {}).get("worker_name") == name]
    need(payload.get("target_type") == "task" and len(emps) == 1 and not emps[0].get("applied"),
         "document 4027 already records its effect")
    need(left is not None
         and (left.manager_id, left.date, left.worker_name, left.verifix_code, left.hours_worked)
         == (unit, day, None, emps[0].get("old_verifix_code"), Decimal("0.76")),
         f"leftover {left_id} changed")
    need(not db.query(Attendance).filter(Attendance.date == day,
                                         Attendance.worker_name == name).count(),
         "the worker has a named row on the day")
    for other in db.query(HrDocument).filter(HrDocument.doc_type == "people_exchange",
                                             HrDocument.date == day).all():
        for e in (other.payload or {}).get("employees") or []:
            need(((e or {}).get("applied") or {}).get("leftover_id") != left_id,
                 f"row {left_id} belongs to document {other.id}")

    emps[0]["applied"] = {"side": "below_min", "leftover_id": left_id,
                          "recv_leftover_id": None, "task_blanked": True}
    doc.payload = payload   # a NEW object, as above
    flag_modified(doc, "payload")
    db.flush()
    return {"document": doc.id, "leftover": left_id}


def _lost_workers_once(flag: str, core, label: str) -> None:
    import json

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        try:
            record = {"done": core(db)}
        except ValueError as why:
            db.rollback()
            record = {"refused": str(why)}
        # The flag rides the same transaction: both land or neither does.
        db.add(AppSetting(key=flag, value=json.dumps(record, default=str, ensure_ascii=False)))
        db.commit()
        print(f"[startup] {label}: "
              + ("done" if "done" in record else f"REFUSED — {record['refused']}"))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] {label} failed: {exc}")
    finally:
        db.close()


def fix_lost_workers_nov20() -> None:
    _lost_workers_once(LOST_WORKERS_FIX_FLAG, _lost_workers_fix, "lost-workers fix")


def mark_sent_home_doc_nov20() -> None:
    _lost_workers_once(LOST_WORKERS_DOC_FLAG, _mark_sent_home_doc, "lost-workers document 4027")


def add_api_token_scope_columns() -> None:
    """2026-11-27: ``api_tokens.endpoints`` (the /api/ext/v1 endpoints a token
    opens; NULL = the production ones), ``sealed`` (the token sealed with the
    server key, so its owner can copy it again; NULL = made before) and
    ``made_by`` (the admin who made it for another profile). Pure DDL,
    idempotent; an old worker inserting without them leaves them NULL."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS endpoints JSONB"))
        db.execute(text("ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS sealed TEXT"))
        db.execute(text("ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS made_by VARCHAR"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] api token scope columns skipped: {exc}")
    finally:
        db.close()


def add_api_access_endpoints() -> None:
    """2026-12-01: ``api_access.endpoints`` — API access per ENDPOINT, not per
    API. A profile granted before keeps exactly what it read: every endpoint
    of its APIs, written out once, so an endpoint added to an API later is
    never granted by itself. DDL + a fill of the NULL rows; idempotent."""
    from app.models import ApiAccess
    from app.services import api_tokens
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE api_access ADD COLUMN IF NOT EXISTS endpoints JSONB"))
        db.commit()
        rows = db.query(ApiAccess).filter(ApiAccess.endpoints.is_(None)).all()
        for r in rows:
            r.endpoints = list(api_tokens.row_endpoints(r))
        db.commit()
        api_tokens.forget_access()
        if rows:
            print(f"[startup] api access per endpoint: {len(rows)} profile(s) filled")
    except Exception as exc:
        db.rollback()
        print(f"[startup] api access endpoints skipped: {exc}")
    finally:
        db.close()


def api_access_from_tokens() -> None:
    """2026-11-27, once: «Profillar» starts with every profile that already
    held a live token or the old `page.view.api` grant — each gets the
    «Ishlab chiqarish» tab, what those tokens read — so no system using one
    is cut off by the redesign (production: «3D FACTORY», top-manager:5)."""
    from app.models import ApiAccess, ApiToken, ProfileCapability
    from app.services import api_tokens

    FLAG = "api_access_from_tokens"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=FLAG).first():
            return
        keys = {r.owner_key for r in db.query(ApiToken).filter(ApiToken.revoked_at.is_(None))
                if r.owner_key and not api_tokens.is_admin_key(r.owner_key)}
        keys |= {r.profile_key for r in db.query(ProfileCapability).filter(
            ProfileCapability.capability == "page.view.api")
            if r.profile_key and not api_tokens.is_admin_key(r.profile_key)}
        for key in sorted(keys):
            row = db.get(ApiAccess, key)
            if row is None:
                db.add(ApiAccess(profile_key=key, tabs=["production"], granted_by="System",
                                 endpoints=list(api_tokens.APIS["production"])))
            elif "production" not in (row.tabs or []):
                row.tabs = list(row.tabs or []) + ["production"]
                row.endpoints = api_tokens.clean_endpoints(
                    [*api_tokens.row_endpoints(row), *api_tokens.APIS["production"]], api_tokens.ENDPOINT_API)
        db.add(AppSetting(key=FLAG, value="1"))
        db.commit()
        api_tokens.forget_access()
        print(f"[startup] api access from tokens: {len(keys)} profile(s)")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] api access from tokens skipped: {exc}")
    finally:
        db.close()


def add_equipment_responsible_column() -> None:
    """2026-11-19: ``equipment.responsible`` — «Mas'ul shaxs», a free-text
    column of the «Uskunalar» register. Blank on every existing row.
    2026-11-20: ``equipment.responsible_id`` — the Verifix employee_id the
    person is picked by (blank = typed by hand before, or nobody). Pure DDL,
    idempotent; the DB defaults cover an old worker inserting without them."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE equipment ADD COLUMN IF NOT EXISTS responsible VARCHAR(120) NOT NULL DEFAULT ''"))
        db.execute(text("ALTER TABLE equipment ADD COLUMN IF NOT EXISTS responsible_id VARCHAR(64) NOT NULL DEFAULT ''"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] equipment responsible column migration skipped: {exc}")
    finally:
        db.close()


def add_equipment_check_round_column() -> None:
    """2026-12-08: ``equipment_checks.round_no`` — which of the day's three
    rounds a sending of «Uskunalar tozaligi» answers (docs/equipment-clean.md
    «Three rounds a day»). Every row before is round 1, the day's only round
    then. Pure DDL, idempotent; the DB default covers an old worker inserting
    without it."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE equipment_checks ADD COLUMN IF NOT EXISTS round_no INTEGER NOT NULL DEFAULT 1"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] equipment_checks round column migration skipped: {exc}")
    finally:
        db.close()


def add_equipment_shift_columns() -> None:
    """2026-12-09: «Uskunalar tozaligi» per shift — ``equipment.responsible2`` /
    ``responsible2_id`` (2-smena's «Mas'ul shaxs»; the old pair is 1-smena's),
    ``times1`` / ``times2`` (each shift's round windows as text), and on
    ``equipment_checks`` the sending's ``shift`` (every row before is 1-smena)
    and ``due_at`` (its window's end; NULL = no window). The table
    ``equipment_rounds`` is new and comes from ``create_all``. Pure DDL,
    idempotent; the DB defaults cover an old worker inserting without them."""
    db = SessionLocal()
    try:
        for sql in (
            "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS responsible2 VARCHAR(120) NOT NULL DEFAULT ''",
            "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS responsible2_id VARCHAR(64) NOT NULL DEFAULT ''",
            "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS times1 VARCHAR(64) NOT NULL DEFAULT ''",
            "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS times2 VARCHAR(64) NOT NULL DEFAULT ''",
            "ALTER TABLE equipment_checks ADD COLUMN IF NOT EXISTS shift INTEGER NOT NULL DEFAULT 1",
            "ALTER TABLE equipment_checks ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ",
        ):
            db.execute(text(sql))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] equipment shift columns migration skipped: {exc}")
    finally:
        db.close()


def add_equipment_setup_columns() -> None:
    """2026-12-16: «Uskunalar tozaligi» «Sozlash» — ``equipment.setup_id``
    (the accepted setup photos in force) and ``ready1_at`` / ``ready2_at``
    (when each shift's slot started owing its rounds; NULL = owes nothing, so
    every machine pauses until it is set up). The tables ``equipment_setups``
    / ``equipment_setup_photos`` are new and come from ``create_all``. The
    same evening the setup became TWO sets — ``equipment.setup_dirty_id`` and
    ``equipment_setups.kind`` (every row before it a «clean» set). Pure DDL,
    idempotent."""
    db = SessionLocal()
    try:
        for sql in (
            "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS setup_id INTEGER",
            "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS ready1_at TIMESTAMPTZ",
            "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS ready2_at TIMESTAMPTZ",
            # the same evening: a second set, the machine NOT clean
            "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS setup_dirty_id INTEGER",
            "ALTER TABLE equipment_setups ADD COLUMN IF NOT EXISTS kind VARCHAR(8) NOT NULL DEFAULT 'clean'",
        ):
            db.execute(text(sql))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] equipment setup columns migration skipped: {exc}")
    finally:
        db.close()


def add_cell_kpi_column() -> None:
    """2026-11-16: ``cells.kpi`` — «KPI hisoblanadi». TRUE for every existing
    cell; HR's list is switched off once by `kpi_off_cells_nov16`. Pure DDL,
    idempotent."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE cells ADD COLUMN IF NOT EXISTS kpi BOOLEAN NOT NULL DEFAULT TRUE"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell kpi column migration skipped: {exc}")
    finally:
        db.close()


KPI_OFF_FLAG = "oneshot:kpi_off_cells_nov16"
# HR's «KPI не рассчитывается» list (2026-10-22 file, ruled 2026-11-16): the
# service and logistics cells whose leaders HR does not score. «Кухня» is 0037,
# «Дворники» 0035; «Снабжение 2-смена» is a department, not a cell.
KPI_OFF_CODES = ("0020", "0021", "0022", "0023", "0024", "0025", "0026", "0027", "0028",
                 "0029", "0030", "0031", "0032", "0033", "0034", "0035", "0037",
                 "0110", "0111", "0112", "0910", "0911", "0912", "0921", "1411", "1412",
                 "1721", "1811", "1821", "4712", "4713", "4714", "4721", "4725", "4727", "9432")
# HR's «Причины не учитываемые в текучке», in Verifix's own words («Р.Учёба»
# in HR's file is Verifix's «Учёба»).
KPI_OFF_REASONS = ("Стажёр (работал менее 3 дней)", "Дисциплинарные нарушения", "Черное списка",
                   "Увольнение со смертью", "Учёба", "Семейные обстоятельства - декрет")


def kpi_off_cells_nov16() -> None:
    """2026-11-16 (the operator, HR's file): switch HR's cells out of the
    leaders' KPI and make sure the six dismissal reasons are excluded — in the
    live rule AND in every frozen month (October and the saved past months:
    `aggregate` reads the reasons from the frozen rule, so nothing is re-read
    from Verifix and no saved leaver is touched). Only ever ADDS: a reason or
    cell an admin set otherwise later stays as they set it. Flag claimed in the
    same transaction as the writes."""
    import json

    from app.models import Cell, TurnoverMonth
    from app.services import action_log, kept_answer, turnover
    from app.services.verifix import _code_key

    want = {_code_key(c) for c in KPI_OFF_CODES}
    db = SessionLocal()
    try:
        claimed = db.execute(text(
            "INSERT INTO app_settings (key, value) VALUES (:k, '1') "
            "ON CONFLICT (key) DO NOTHING RETURNING key"), {"k": KPI_OFF_FLAG}).first()
        if not claimed:
            db.rollback()
            return
        hits = [c for c in db.query(Cell).all() if c.verifix_code and _code_key(c.verifix_code) in want]
        for c in hits:
            c.kpi = False
        found = {_code_key(c.verifix_code) for c in hits}
        missing = sorted(code for code in KPI_OFF_CODES if _code_key(code) not in found)
        turnover.save_exclusions(db, [*turnover.rule(db)["exclude_reasons"], *KPI_OFF_REASONS])
        months = []
        for row in db.query(TurnoverMonth).filter(TurnoverMonth.rule.isnot(None)).all():
            if not isinstance(row.rule, dict):      # a reopened month's JSON null
                continue
            r = dict(row.rule)
            r["exclude_reasons"] = turnover.clean_reasons([*(r.get("exclude_reasons") or []),
                                                           *KPI_OFF_REASONS])
            row.rule = r
            months.append(turnover.ym(row.month))
        db.execute(text("UPDATE app_settings SET value = :v WHERE key = :k"),
                   {"k": KPI_OFF_FLAG, "v": json.dumps({"cells": len(hits), "missing": missing,
                                                        "months": months}, ensure_ascii=False)})
        db.commit()
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] KPI-off cells not applied: {exc}")
        return
    finally:
        db.close()
    kept_answer.forget_all()
    codes = sorted(c.verifix_code for c in hits)
    print(f"[startup] KPI off: {len(codes)} cells (missing {missing or 'none'}); "
          f"reasons in {len(months)} frozen months")
    action_log.record_system(
        "config", "config.kpi_off_cells",
        details=[("cells", len(codes)), ("codes", ", ".join(codes) or None)],
        reason="HR's list: these cells are not scored on the leaders' KPI; six dismissal reasons excluded",
    )


# 2026-11-20 — the mini app's «no pages» screen offered «Chiqish» with no
# confirm, and inside Telegram that DELETED the account and every role. Eight of
# the ten wiped accounts were re-approved by hand; two shared cell phones were
# not. The operator: «approve only the ones which were connected and signed out
# by sudden», then «Apply all four». Each row is checked to be EXACTLY what was
# read on production at 22:22 that evening (id, account, profile, status) before
# it is touched; anything else is left alone and named in the report.
RESTORE_WIPED_FLAG = "oneshot:restore_wiped_accounts_nov20"
_RESTORE_APPROVE = [  # (role_ref, telegram_id, profile_key) — pending re-registrations
    (512, 8979389385, "leader:331"),   # «8210 Мясной» → Jumamurodova Durdona
    (515, 8618970324, "leader:265"),   # «Ofor pirojni 1.26» → Ashurov Shohzod
]
_RESTORE_CONNECT = [  # (telegram_id, role, profile id) — held before the wipe, not re-registered
    (8979389385, "leader", 332),       # Eshquvatova Marjona
    (8618970324, "supervisor", 11),    # Talipova Mamura
]


def restore_wiped_accounts() -> None:
    from fastapi import HTTPException
    from app.routers.admin import AddRolePayload, add_user_role
    from app.telegram_bot import decide_registration

    who = "system (one-shot 2026-11-20)"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=RESTORE_WIPED_FLAG).first():
            return
        # Claimed BEFORE anything is sent: approvals DM the person, and a
        # deferred step is never retried.
        db.add(AppSetting(key=RESTORE_WIPED_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        done, skipped = [], []
        for ref, tid, pkey in _RESTORE_APPROVE:
            row = db.query(TelegramUserRole).filter_by(id=ref).first()
            label = f"#{ref} {pkey} → {tid}"
            if not row or row.telegram_id != tid or row.profile_key != pkey or row.status != "pending":
                skipped.append(f"{label}: {'gone' if not row else row.status}")
                continue
            ok = decide_registration(ref, "approved", decided_by=who)
            (done if ok else skipped).append(f"{label} ({row.full_name})" + ("" if ok else ": not changed"))
            db.expire_all()
        for tid, role, pid in _RESTORE_CONNECT:
            label = f"{role}:{pid} → {tid}"
            user = db.query(TelegramUser).filter_by(telegram_id=tid).first()
            if not user:
                skipped.append(f"{label}: no account")
                continue
            try:
                add_user_role(user.id, AddRolePayload(role=role, role_id=pid), db,
                              {"role": "admin", "sub": None, "full_name": who})
                done.append(label)
            except HTTPException as exc:
                db.rollback()
                skipped.append(f"{label}: {exc.detail}")
        print(f"[startup] restore wiped accounts: done {done} · skipped {skipped}")
        _dm_report("ok" if not skipped else "warn",
                   "«Sahifa biriktirilmagan» → o'chgan akkauntlar tiklandi",
                   rows=[("✅", "Bajarildi", done or "—"), ("⏭", "O'tkazildi", skipped or "—")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] restore wiped accounts failed: {exc}")
        _dm_report("fail", "O'chgan akkauntlarni tiklash bajarilmadi", error=exc)
    finally:
        db.close()


# ── 21 Nov: Ibragimjonov Farrux stops counting from 16 Nov (docs/data-fixes.md)
# Verifix moved him out of 9123 to «Отдел технологов» (Технолог) from 16 Nov,
# but HR posted the transfer only on 20 Nov, so the sync's «no cell» cutoff
# reads 20 Nov. The operator, 2026-11-21: «His scores shouldn't be calculated
# starting from 16th». His cutoff is moved to 16 Nov as a PERSON's (the sync
# never moves or lifts one), AI reviews queued from that day are dropped, and he
# and his brigadir are told — what «Liderni hisobdan chiqarish» does. Profile
# 260, checked by name; not found → nothing, the admins are told, and the step
# tries again on the next start.
FARRUX_CUTOFF_FLAG = "oneshot:farrux_cutoff_nov16"
FARRUX_ID, FARRUX_FROM = 260, "2026-11-16"


def farrux_cutoff_nov16() -> None:
    from app.services import action_log, leader_cutoffs, leader_reports
    from app.services.people import fold_name

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=FARRUX_CUTOFF_FLAG).first():
            return
        p = db.query(RoleProfile).filter_by(id=FARRUX_ID, role="leader").first()
        folded = fold_name(p.name) if p else ""
        if "ibragim" not in folded or "farr" not in folded:
            print(f"[startup] Farrux cutoff: profile {FARRUX_ID} is {p.name if p else 'gone'} — nothing changed")
            _dm_report("warn", "Ibragimjonov Farrux · 16.11 dan hisobdan chiqarilmadi",
                       rows=[("🔎", f"Profil {FARRUX_ID}", p.name if p else "topilmadi")],
                       notes=[("👉", "«Hisobga olinmaydi» → «Liderni hisobdan chiqarish»da "
                                    "16.11.2026 dan qo'lda belgilang.")])
            return
        reason = "Verifix: 16.11.2026 dan Texnologlar bo'limiga o'tkazilgan (Технолог)"
        who = "system (one-shot 2026-11-21)"
        _, prev, _ = leader_cutoffs.set_cutoff(
            db, leader_id=p.id, leader_name=p.name, from_date=FARRUX_FROM,
            manager_id=p.manager_id, reason=reason, actor=who)
        dropped = (leader_cutoffs.drop_pending_reviews(db, p.id, FARRUX_FROM)
                   if prev is None or FARRUX_FROM < prev else 0)
        db.add(AppSetting(key=FARRUX_CUTOFF_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        told = 0
        try:
            told = leader_reports.notify_cutoff(
                db, leader_id=p.id, leader_name=p.name, manager_id=p.manager_id,
                from_date=FARRUX_FROM, reason=reason, actor=who)
            db.commit()
        except Exception as exc:  # noqa: BLE001 — a DM never undoes the cutoff
            db.rollback()
            print(f"[startup] Farrux cutoff: not notified: {exc}")
        action_log.record_system(
            "leader_review", "leader.cutoff_set", target_kind="leader", target_name=p.name,
            reason=reason, details=[("from", FARRUX_FROM), ("was", prev or "—"),
                                    ("notified", told), ("reviews_dropped", dropped)])
        print(f"[startup] Farrux cutoff: {p.id} from {FARRUX_FROM} (was {prev}), "
              f"{told} told, {dropped} reviews dropped")
        _dm_report("ok", f"{p.name} · 16.11 dan hisobdan chiqarildi",
                   rows=[("🪪", "Profil", _report_who(p)),
                         ("📅", "Hisobdan chiqarildi", f"16.11.2026 dan (oldin: {prev or '—'})"),
                         ("📨", "Xabar berildi", told),
                         ("🧹", "Navbatdan olingan AI tekshiruvlar", dropped)],
                   open=_report_open(p))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Farrux cutoff failed: {exc}")
        _dm_report("fail", "Ibragimjonov Farrux · 16.11 dan hisobdan chiqarilmadi", error=exc)
    finally:
        db.close()


# ── 22 Nov: three brigadirs get the container columns back (docs/production-quantities.md) ──
# The ten container columns of «Zagruzka fayli» left every brigadir on
# 2026-11-15 (`production.CONTAINER_ROLES`). The operator, 2026-11-22: «for now
# open the containers for Erkanboyev Zafarjon, Suvonov Elshod and Xakimov
# Ruslan». Each one's UNIT profile (`supervisor:<id>`) gets the personal grant
# `CAP_CONTAINER_COLS`, so whoever holds that profile sees and types them in it.
# A name is matched folded (Latin, no apostrophes) against the non-archived
# units, whole or as the first words («Suvonov Elshod OF»), and only when it
# names exactly ONE unit — anything else is reported, never guessed. Once,
# under a flag: a grant taken back on the Permissions tab later sticks.
CONTAINER_COLS_GRANT_FLAG = "oneshot:container_cols_three_brigadirs_nov22"
CONTAINER_COLS_GRANT_NAMES = ("Erkanboyev Zafarjon", "Suvonov Elshod", "Xakimov Ruslan")


def container_cols_three_brigadirs() -> None:
    _grant_container_cols(CONTAINER_COLS_GRANT_FLAG, CONTAINER_COLS_GRANT_NAMES,
                          "Zagruzka fayli · konteyner ustunlari uch brigadirga ochildi")


# ── 22 Nov, later: and a fourth — Aripova Manzura (the operator: «also open it
# for Aripova Manzura»). Its own flag, since the three's has already run.
CONTAINER_COLS_ARIPOVA_FLAG = "oneshot:container_cols_aripova_nov22"


def container_cols_aripova() -> None:
    _grant_container_cols(CONTAINER_COLS_ARIPOVA_FLAG, ("Aripova Manzura",),
                          "Zagruzka fayli · konteyner ustunlari Aripova Manzuraga ochildi")


# ── 22 Nov, later still: and a fifth — Abdukarimov Sanjar (the operator: «also
# open it for Abdukarimov Sanjar»). Its own flag, like Aripova's.
CONTAINER_COLS_ABDUKARIMOV_FLAG = "oneshot:container_cols_abdukarimov_nov22"


def container_cols_abdukarimov() -> None:
    _grant_container_cols(CONTAINER_COLS_ABDUKARIMOV_FLAG, ("Abdukarimov Sanjar",),
                          "Zagruzka fayli · konteyner ustunlari Abdukarimov Sanjarga ochildi")


# ── 22 Nov, later again: and the Almaty unit (the operator, the column picker's
# container columns on screen: «can you open for him container page for almata
# filial»). The plant's ONE live unit — Akramova Munisa's, «Brigadir o'rnida» —
# found by its PLANT like every Almaty step (`almaty_plant._the_unit`), never by
# the head's name: only a one-shot wrote that name, and a name match would miss
# a unit still called «Almaty». No plant, or several units on it, grants
# nothing and says so. Its own flag, once, so a close aimed at brigadirs by
# name leaves this grant standing.
CONTAINER_COLS_ALMATY_FLAG = "oneshot:container_cols_almaty_nov22"


def container_cols_almaty() -> None:
    from app import capabilities
    from app.services import almaty_plant

    failed = "Zagruzka fayli · konteyner ustunlari Almaty bo'linmasiga ochilmadi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=CONTAINER_COLS_ALMATY_FLAG).first():
            return
        try:
            unit = almaty_plant._the_unit(db)
        except almaty_plant.Refused as why:
            db.rollback()
            db.add(AppSetting(key=CONTAINER_COLS_ALMATY_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] container columns (Almaty): nothing granted — {why}")
            _dm_report("warn", failed, rows=[("🔎", "Sabab", str(why))],
                       notes=[("ℹ️", "Qo'lda: Ruxsatlar → «Zagruzka fayli — Konteynerlar».")],
                       open=_REPORT_FACTORIES)
            return
        capabilities.apply_profile_perms(
            db, [f"supervisor:{unit.id}"],
            grants={capabilities.CAP_CONTAINER_COLS: "all"},
            actor_name="system (one-shot 2026-11-22)")
        db.add(AppSetting(key=CONTAINER_COLS_ALMATY_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] container columns (Almaty) granted to unit {unit.id} «{unit.name}»")
        _dm_report("ok", "Zagruzka fayli · konteyner ustunlari Almaty bo'linmasiga ochildi",
                   status="1 / 1 bo'linma",
                   rows=[("📦", "Ochildi", [f"{unit.name} · №{unit.id}"]),
                         ("🏭", "Zavod", almaty_plant.PLANT["code"])],
                   notes=[("ℹ️", "Qo'lda: Ruxsatlar → «Zagruzka fayli — Konteynerlar».")],
                   open=("Profilni ochish", f"/profile/supervisor/{unit.id}"))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container columns (Almaty) failed: {exc}")
        _dm_report("fail", failed, error=exc)
    finally:
        db.close()


# ── 22 Nov, last: the five lose them again (the operator: «ok close for them»).
# The grant is REVOKED from the same five unit profiles; the capability itself
# stays on the Permissions tab for whoever is ticked later.
CONTAINER_COLS_CLOSE_FLAG = "oneshot:container_cols_close_five_nov22"
CONTAINER_COLS_CLOSE_NAMES = CONTAINER_COLS_GRANT_NAMES + ("Aripova Manzura", "Abdukarimov Sanjar")


def container_cols_close_five() -> None:
    _grant_container_cols(CONTAINER_COLS_CLOSE_FLAG, CONTAINER_COLS_CLOSE_NAMES,
                          "Zagruzka fayli · konteyner ustunlari besh brigadirdan yopildi",
                          revoke=True)


# ── 23 Nov: Artikova Masuda gets them (the operator: «now open this page for
# Artikova Masuda»). Her own flag; registered AFTER the five's close, which
# does not name her, so nothing takes it back.
CONTAINER_COLS_ARTIKOVA_FLAG = "oneshot:container_cols_artikova_nov23"


def container_cols_artikova() -> None:
    _grant_container_cols(CONTAINER_COLS_ARTIKOVA_FLAG, ("Artikova Masuda",),
                          "Zagruzka fayli · konteyner ustunlari Artikova Masudaga ochildi")


# ── 24 Nov: and Ochilov Murodali, a brigadir (the operator: «can you open this
# page for Murodali Ochilov too»). The unit is named «Murodali Ochilov» —
# given name first — which the matcher takes in either order. Own flag.
CONTAINER_COLS_OCHILOV_FLAG = "oneshot:container_cols_ochilov_nov24"


def container_cols_ochilov() -> None:
    _grant_container_cols(CONTAINER_COLS_OCHILOV_FLAG, ("Murodali Ochilov",),
                          "Zagruzka fayli · konteyner ustunlari Murodali Ochilovga ochildi")


def _grant_container_cols(flag: str, names: tuple, title: str, revoke: bool = False) -> None:
    """Grant (or, with `revoke`, take back) `CAP_CONTAINER_COLS` on the unit
    profiles named, once under `flag`. A name must fold to exactly ONE
    non-archived unit (whole, or its first words); anything else is reported in
    the admins' DM, never guessed."""
    from app import capabilities
    from app.services.people import fold_name

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        units = db.query(Manager).filter(Manager.archived.is_(False)).all()
        # A Cyrillic «Хакимов» folds to «khakimov»: x and kh are one letter here.
        fold = lambda s: fold_name(s).replace("kh", "x")  # noqa: E731
        found, missing = [], []
        for want in names:
            w = fold(want)
            n = len(w.split())
            # Whole, or its first words — in either order («Murodali Ochilov»
            # is a unit's name with the given name first).
            hits = [m for m in units
                    if fold(m.name) == w or fold(m.name).startswith(w + " ")
                    or sorted(fold(m.name).split()[:n]) == sorted(w.split())]
            if len(hits) == 1:
                found.append(hits[0])
            else:
                missing.append(f"{want} — {len(hits)} ta mos" if hits else f"{want} — topilmadi")
        if found:
            capabilities.apply_profile_perms(
                db, [f"supervisor:{m.id}" for m in found],
                **({"revokes": [capabilities.CAP_CONTAINER_COLS]} if revoke
                   else {"grants": {capabilities.CAP_CONTAINER_COLS: "all"}}),
                actor_name="system (one-shot 2026-11-22)")
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        verb = "revoked from" if revoke else "granted to"
        print(f"[startup] container columns ({flag}) {verb} {[m.name for m in found]}; missing {missing}")
        _dm_report("ok" if not missing else "fail", title,
                   status=f"{len(found)} / {len(names)} brigadir",
                   rows=[("📦", "Yopildi" if revoke else "Ochildi", [m.name for m in found] or ["hech kim"])]
                   + ([("⚠️", "Topilmadi", missing)] if missing else []),
                   notes=[("ℹ️", "Qo'lda: Ruxsatlar → «Zagruzka fayli — Konteynerlar».")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] container columns grant ({flag}) failed: {exc}")
        _dm_report("fail", "Zagruzka fayli · konteyner ustunlari ochilmadi", error=exc)
    finally:
        db.close()


# ── 22 Nov: cell 4412's 08:10–15:50 wait was filed «To'xtaganda» by mistake (docs/data-fixes.md) ──
# The operator, 2026-11-22, with the stop window on screen: «by mistake this is
# written in the cell stopped, can you change it to cell not stopped». The
# record is 4412's «Xolodilnikdan mahsulot kutish» (Cat A), 08:10 → 15:50
# (7 h 40), reason «MALINA 3». The screen names no date, and the build machine
# cannot read production, so the step finds the row by what the screen DOES
# name — the cell, the category, both clocks, approved, filed as stopped, on a
# day of this November — and flips it only when that names exactly ONE row.
# None stopped but one already not stopped = corrected by hand meanwhile, and
# nothing is touched. Anything else is reported with the candidates, never
# guessed. The day's close is not asked (`idle_lock`): this is the operator's
# own correction. Once, whatever it finds — a second look needs a new flag.
IDLE_4412_FLAG = "oneshot:idle_4412_not_stopped_nov22"
IDLE_4412_ROW = ("4412", "Cat A", "08:10", "15:50")
IDLE_4412_DAYS = ("2026-11-01", "2026-11-22")


def idle_4412_not_stopped() -> None:
    from app.models import Cell, CellOjidaniyaInterval as Iv
    from app.services import action_log

    code, cat, start, end = IDLE_4412_ROW
    title = f"Yacheyka {code} · {start}–{end} kutish «To'xtamaganda» qilindi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=IDLE_4412_FLAG).first():
            return
        rows = (db.query(Iv).join(Cell, Cell.id == Iv.cell_id)
                .filter(Cell.verifix_code == code, Iv.category == cat,
                        Iv.start == start, Iv.end == end, Iv.status == "approved",
                        Iv.date >= IDLE_4412_DAYS[0], Iv.date <= IDLE_4412_DAYS[1])
                .order_by(Iv.date, Iv.id).all())
        hot = [r for r in rows if r.stopped]
        seen = [f"{r.date} · №{r.id} · {'To`xtaganda' if r.stopped else 'To`xtamaganda'} · "
                f"{(r.note or '').strip()[:60]}" for r in rows]
        fixed = hot[0] if len(hot) == 1 else None
        if fixed is not None:
            fixed.stopped = False
        db.add(AppSetting(key=IDLE_4412_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        if fixed is not None:
            action_log.record_system(
                "shopfloor", "idle.interval_edited", target_kind="interval",
                target_id=fixed.id, target_name=code, day=fixed.date,
                details=[("cell", code), ("date", fixed.date), ("time", f"{start}–{end}")],
                changes=[("stopped", True, False)],
                reason="Xato bilan «To'xtaganda» deb yozilgan (one-shot 2026-11-22)")
            print(f"[startup] idle 4412: interval {fixed.id} ({fixed.date}) is not stopped now")
            _dm_report("ok", title,
                       rows=[("🏭", "Yacheyka", code), ("📅", "Kun", fixed.date),
                             ("⏱", "Vaqt", f"{start}–{end}"),
                             ("📝", "Izoh", (fixed.note or "").strip()[:120])],
                       notes=[("ℹ️", "Bu vaqt endi yacheykaning to'xtash daqiqalariga kirmaydi.")])
        elif not hot and len(rows) == 1:
            print(f"[startup] idle 4412: interval {rows[0].id} was already not stopped")
            _dm_report("ok", title, status="Allaqachon «To'xtamaganda» — hech narsa o'zgarmadi",
                       rows=[("📅", "Yozuv", seen)])
        else:
            print(f"[startup] idle 4412: {len(hot)} stopped of {len(rows)} matching — nothing changed")
            _dm_report("warn", f"Yacheyka {code} · {start}–{end} kutish o'zgartirilmadi",
                       rows=[("🔎", "Mos yozuvlar", seen or ["topilmadi"])],
                       notes=[("👉", "Kutish kiritish sahifasida kerakli yozuvni qo'lda "
                                    "«To'xtamaganda» qiling.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] idle 4412 failed: {exc}")
        _dm_report("fail", f"Yacheyka {code} · {start}–{end} kutish o'zgartirilmadi", error=exc)
    finally:
        db.close()


def add_cell_bolim_column() -> None:
    """2026-11-23: ``cells.bolim_id`` — the bo'lim (room · block · floor) a cell
    works in. The ``bolims`` table itself comes from ``create_all``, which runs
    first. NULL for every existing cell until `seed_bolims`. Pure DDL,
    idempotent; on the ORM model, so it runs before any step reads Cell."""
    db = SessionLocal()
    try:
        db.execute(text("ALTER TABLE cells ADD COLUMN IF NOT EXISTS bolim_id INTEGER "
                        "REFERENCES bolims(id) ON DELETE SET NULL"))
        db.execute(text("CREATE INDEX IF NOT EXISTS ix_cells_bolim_id ON cells (bolim_id)"))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] cell bolim column migration skipped: {exc}")
    finally:
        db.close()


def seed_bolims() -> None:
    """2026-11-23, once: the bo'lims of the «Ichki logistika» floor plans and
    the cells they place (`services/bolims.py`). Flag-guarded — after it the
    register is edited on /cells and never overwritten."""
    from app.services import bolims
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=bolims.SEED_FLAG).first():
            return
        made, placed = bolims.seed(db)
        db.add(AppSetting(key=bolims.SEED_FLAG, value="1"))
        db.commit()
        print(f"[startup] bolims seeded: {made} bo'lims, {placed} cells placed")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] bolims seed skipped: {exc}")
    finally:
        db.close()


def seed_technologist_cells() -> None:
    """2026-12-04, once: the technologists of the operator's sheet «Список
    технологов» and the cells each answers for (`services/tech_cells.py`).
    Flag-guarded — after it the register is kept on /technologists/cells and
    never overwritten."""
    from app.services import tech_cells
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=tech_cells.SEED_FLAG).first():
            return
        made, ties = tech_cells.seed(db)
        db.add(AppSetting(key=tech_cells.SEED_FLAG, value="1"))
        db.commit()
        print(f"[startup] technologists seeded: {made} people, {ties} cells tied")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] technologists seed skipped: {exc}")
    finally:
        db.close()


def renew_technologist_cells_dec19() -> None:
    """2026-12-19, once: the list «Yacheyki bez texnologi» — the cells the page
    showed with nobody, each with its technologist or «нет» — applied as the
    cells' whole answer (`tech_cells.RENEW_DEC19`, the list wins where ours
    disagrees). Runs after the seed; flag-guarded, the page owns the data after."""
    from app.services import action_log, tech_cells
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=tech_cells.RENEW_DEC19_FLAG).first():
            return
        if not db.query(AppSetting).filter_by(key=tech_cells.SEED_FLAG).first():
            return                      # the seed has not run yet; the next start does this
        got = tech_cells.renew(db)
        db.add(AppSetting(key=tech_cells.RENEW_DEC19_FLAG, value="1"))
        db.commit()
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] technologists renewal (19 Dec) skipped: {exc}")
        return
    finally:
        db.close()
    print(f"[startup] technologists renewed (19 Dec): {len(got['changed'])} cells changed, "
          f"missing {got['missing'] or 'none'}")
    action_log.record_system(
        "config", "technologists.cells_renewed",
        target_kind="technologist",
        details=[("cells", ", ".join(f"{code}: {', '.join(add) or '—'}" for code, _rm, add in got["changed"])),
                 ("missing", ", ".join(got["missing"]) or "—")],
        reason="«Yacheyki bez texnologi» (Мунавар, 19 Dec 2026): the list wins where ours disagrees",
    )


def add_tech_room_columns() -> None:
    """2026-12-16: «Sovutish kameralari» — ``tech_measurements.standard_low`` /
    ``standard_high`` (a cooling room's range, copied onto a reading at save)
    and ``tech_files.room_id`` (a room's photo). The ``tech_rooms`` table itself
    comes from ``create_all``, which runs first. Pure DDL, idempotent; on the
    ORM models, so it runs before any request reads them."""
    db = SessionLocal()
    try:
        for sql in (
            "ALTER TABLE tech_measurements ADD COLUMN IF NOT EXISTS standard_low NUMERIC(6, 1)",
            "ALTER TABLE tech_measurements ADD COLUMN IF NOT EXISTS standard_high NUMERIC(6, 1)",
            "ALTER TABLE tech_files ADD COLUMN IF NOT EXISTS room_id INTEGER "
            "REFERENCES tech_rooms(id) ON DELETE CASCADE",
            "CREATE INDEX IF NOT EXISTS ix_tech_files_room_id ON tech_files (room_id)",
        ):
            db.execute(text(sql))
        db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[startup] tech room columns migration skipped: {exc}")
    finally:
        db.close()


def seed_tech_rooms() -> None:
    """The cooling rooms the operator sends one at a time (from 2026-12-16;
    `services/tech_rooms.SEED`): each room is made once and then its door
    photo relayed to the archive channel like an upload. Every room has its
    own two flags, so a room appended to SEED is made at the next boot; a
    photo's flag is set only when Telegram stored it, so a refused relay is
    tried again. After it the register is kept on /technologists/rooms and
    never overwritten."""
    from app.services import tech_rooms
    db = SessionLocal()
    try:
        for line in tech_rooms.seed_pending(db, gap=3.0):
            print(f"[startup] cooling rooms — {line}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] cooling rooms seed skipped: {exc}")
    finally:
        db.close()


# 2026-11-24, the operator: «delete all not connected guests except PwC». The
# 29 guest profiles with no pending or approved request on production that day,
# confirmed one by one: 26 job seekers refused before 9 Nov (when a refusal
# started deleting them) and 3 an admin made on 17 Nov that nobody claimed.
UNCONNECTED_GUESTS_FLAG = "oneshot:drop_unconnected_guests_nov24"
_UNCONNECTED_GUESTS = (
    (419, 'Suyunboyeva Solixa'), (420, 'Xasanov Samandar'), (423, 'Iroda Yangiboyeva'),
    (424, 'Iroda Yangiboyeva'), (425, 'Umarova Mubina'), (426, 'Isroilov Dilshodbek'),
    (427, 'Shomurodova Nozima'), (429, 'Elmurod Mamayev'), (431, 'Sevara Toxirova'),
    (432, 'Aziza Rayimova'), (433, 'Gofurova shahrizoda'), (434, 'Xurramova Surayyo'),
    (437, 'Ilesbekova Ayjan'), (438, 'Nargiza xusanova'), (439, 'Nozimova Gulzoda'),
    (440, 'Zarina Abdumalikova'), (441, 'Ikromova nozima'), (443, 'Ibragimova Shahnoza'),
    (444, 'Goʻzal Hasanova'), (446, 'Ismoilov Begmurod'), (447, 'Mamarasulova Durdona'),
    (449, 'Samandar Mamayusupov'), (451, 'Shabbona Oʻtkitova'), (452, 'Xazratov Boxodir'),
    (453, 'Muxayyo xidayeva'), (455, 'Burxonjon Kimdir'), (463, 'Ayupov Asomiddin'),
    (464, 'Kadirov Baxodir'), (465, 'Olimjonova Odinaxon'),
)


def drop_unconnected_guests() -> None:
    """Delete the confirmed `_UNCONNECTED_GUESTS` exactly as the panel's profile
    delete does: each one's (rejected) requests — the account too when that was
    its only role — then everything keyed to the profile, then the profile. A
    profile that changed since (renamed, or a request now pending / approved)
    is left alone and named in the report. Nobody is messaged. Flag-guarded."""
    from app.routers.profiles import _remove_role_row, _purge_profile_key
    from app.telegram_bot import KEPT_GUESTS

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=UNCONNECTED_GUESTS_FLAG).first():
            return
        gone, left = [], []
        for pid, name in _UNCONNECTED_GUESTS:
            p = db.query(RoleProfile).filter_by(id=pid, role="guest").first()
            if not p:
                continue  # already deleted
            rows = db.query(TelegramUserRole).filter_by(role="guest", role_id=pid).all()
            if (p.name != name or p.name.strip().lower() in KEPT_GUESTS
                    or any(r.status != "rejected" for r in rows)):
                left.append(f"{pid} · {p.name}")
                continue
            for r in rows:
                _remove_role_row(db, r)
                db.flush()
            _purge_profile_key(db, "guest", pid)
            db.delete(p)
            gone.append(name)
        db.add(AppSetting(key=UNCONNECTED_GUESTS_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] unconnected guests: {len(gone)} deleted, {len(left)} left {left}")
        _dm_report("ok", "Bog'lanmagan mehmonlar o'chirildi",
                   status=f"{len(gone)} ta o'chirildi, {len(left)} ta qoldirildi",
                   rows=[("🗑", "O'chirildi", gone),
                         ("✋", "O'zgargani uchun qoldirildi", left)])
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] unconnected guests skipped: {exc}")
    finally:
        db.close()


# ── 24 Nov: the first shift's 24 Nov ПЛАН carried into 25 Nov (docs/data-fixes.md) ──
# The operator, 2026-11-24 evening: «copy the plan from today 24.11.2026 and put
# this plan to the 25.11.2026 too, these two days are similar and their plan
# too. make it happen for all supervisors workload file», then «do this only for
# 1st shift» — every active unit whose `managers.shift` is 1, every plant.
# The ПЛАН rule of the 23 → 24 Nov carry (`services/plan_carry.carry_day`):
# only into a unit-day with NO typed plan yet — a unit that typed even one line
# for the 25th keeps its plan exactly — each line with its «Navbat» where the
# 25th has none. The headcount is NOT copied (`people=False`), nor ФАКТ or
# «Kontiner krishka». A unit whose 25th is closed is skipped. Booting after
# 25 Nov (Tashkent) it copies nothing. Once — a second pass needs a new flag.
PLAN_COPY_FLAG = "oneshot:plan_copy_nov24_to_nov25_shift1"
PLAN_COPY_FROM = date(2026, 11, 24)
PLAN_COPY_TO = date(2026, 11, 25)


def _shift1_plan_copy(flag: str, src: date, dst: date) -> None:
    """Carry the first shift's typed ПЛАН from `src` into `dst` — every active
    unit on shift 1 whose `dst` has no typed plan yet (`plan_carry.carry_day`,
    `people=False`). Once per `flag`; nothing once `dst` has passed."""
    from zoneinfo import ZoneInfo

    from app.models import Manager
    from app.services import action_log, plan_carry
    from app.services.day_state import day_state

    title = f"1-smena reja · {src:%d.%m} → {dst:%d.%m}"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PLAN_CARRY_LOCK})
        if db.query(AppSetting).filter_by(key=flag).first():
            db.rollback()
            return
        today = datetime.now(ZoneInfo("Asia/Tashkent")).date()
        if today > dst:
            db.add(AppSetting(key=flag, value=f"skipped {today.isoformat()}"))
            db.commit()
            print(f"[startup] plan copy {src}→{dst}: skipped, today is {today}")
            _dm_report("warn", title, status=f"Ko'chirilmadi — bugun {today:%d.%m}, {dst:%d.%m} o'tib ketgan")
            return
        units = (db.query(Manager).filter(Manager.shift == 1, Manager.archived.is_(False))
                 .order_by(Manager.name).all())
        copied, kept, empty, closed = [], [], [], []
        for m in units:
            if day_state(db, m.id, dst)[0] != "open":
                closed.append(m.name)
                continue
            r = plan_carry.carry_day(db, m.id, src, dst, people=False)
            if r["plan"] == "copied":
                copied.append(f"{m.name}: {r['lines'] + r['groups']} ta pozitsiya")
                action_log.record_system(
                    "shopfloor", "production.override_set", target_kind="override",
                    target_id=f"{m.id}:{dst}", target_name=m.name, unit_id=m.id,
                    day=dst,
                    details=[("date", str(dst)), ("from", str(src)),
                             ("lines", r["lines"]), ("groups", r["groups"])],
                    reason=f"1-smena: {src:%d.%m} rejasi {dst:%d.%m} ga ko'chirildi (one-shot)")
            elif r["plan"] == "kept":
                kept.append(m.name)
            else:
                empty.append(m.name)
            print(f"[startup] plan copy {src}→{dst}: unit {m.id} {m.name} → {r['plan']} {r['lines']}+{r['groups']}")
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status=f"{len(copied)} ta bo'linmaga ko'chirildi",
                   rows=[("✅", "Ko'chirildi", copied),
                         ("✋", f"{dst:%d.%m} rejasi bor — tegilmadi", kept),
                         ("➖", f"{src:%d.%m} da reja yo'q", empty),
                         ("🔒", f"{dst:%d.%m} yopilgan", closed)],
                   notes=[("ℹ️", "Faqat 1-smena va faqat REJA (navbati bilan) ko'chirildi; "
                                "odam soni, fakt ko'chirilmadi. 2-smenaga tegilmadi.")],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] plan copy {src}→{dst} failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


def plan_copy_nov24() -> None:
    _shift1_plan_copy(PLAN_COPY_FLAG, PLAN_COPY_FROM, PLAN_COPY_TO)


# ── 25 Nov: the same, 25 Nov's first-shift ПЛАН carried into 26 Nov (docs/data-fixes.md) ──
# The operator, 2026-11-25 evening, word for word the 24 Nov request one day
# on: «copy the plan from today 25.11.2026 and put this plan to the
# 26.11.2026 too … for all supervisors for the shift 1». ПЛАН only.
PLAN_COPY_NOV25_FLAG = "oneshot:plan_copy_nov25_to_nov26_shift1"


def plan_copy_nov25() -> None:
    _shift1_plan_copy(PLAN_COPY_NOV25_FLAG, date(2026, 11, 25), date(2026, 11, 26))


# ── 24 Nov: the first shift's 24 Nov «Odam soni» carried into 25 Nov (docs/data-fixes.md) ──
# The operator, right after the plan copy above: «also copy the odam soni for
# 1st shift too». The headcount half of `plan_carry.carry_day` alone
# (`plan=False`): per work centre, only where the 25th has NO people pin for
# that centre (whole or any group), and only on a centre the 25th PLANS (the
# «Odam soni» form's rule) — then the 24th's pins as they were. The ШТАТКА pin
# is never copied. Same units as the plan copy (active, `managers.shift` 1),
# a closed 25th skipped, nothing after 25 Nov. Once — a new flag for a second.
PEOPLE_COPY_FLAG = "oneshot:people_copy_nov24_to_nov25_shift1"


def _shift1_people_copy(flag: str, src: date, dst: date, skip=frozenset()) -> None:
    """Carry the first shift's «Odam soni» from `src` into `dst` — per work
    centre, only where `dst` has no people pin and plans the centre
    (`plan_carry.carry_day`, `plan=False`). Once per `flag`."""
    from zoneinfo import ZoneInfo

    from app.models import Manager
    from app.services import action_log, plan_carry
    from app.services.day_state import day_state

    title = f"1-smena odam soni · {src:%d.%m} → {dst:%d.%m}"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PLAN_CARRY_LOCK})
        if db.query(AppSetting).filter_by(key=flag).first():
            db.rollback()
            return
        today = datetime.now(ZoneInfo("Asia/Tashkent")).date()
        if today > dst:
            db.add(AppSetting(key=flag, value=f"skipped {today.isoformat()}"))
            db.commit()
            print(f"[startup] people copy {src}→{dst}: skipped, today is {today}")
            _dm_report("warn", title, status=f"Ko'chirilmadi — bugun {today:%d.%m}, {dst:%d.%m} o'tib ketgan")
            return
        units = (db.query(Manager).filter(Manager.shift == 1, Manager.archived.is_(False))
                 .order_by(Manager.name).all())
        rows, closed, n_units = [], [], 0
        for m in units:
            if m.id in skip:                     # its supervisor had already filled `dst`
                continue
            if day_state(db, m.id, dst)[0] != "open":
                closed.append(m.name)
                continue
            r = plan_carry.carry_day(db, m.id, src, dst, plan=False)
            if not (r["people"] or r["people_kept"] or r["people_skipped"]):
                continue
            parts = []
            if r["people"]:
                n_units += 1
                parts.append("ko'chirildi: " + ", ".join(
                    f"{wc}{' · ' + g if g else ''}: {n}" for wc, g, n in r["people"]))
                action_log.record_system(
                    "shopfloor", "production.wc_override_set", target_kind="wc_override",
                    target_id=f"{m.id}:{dst}", target_name=m.name, unit_id=m.id,
                    day=dst,
                    details=[("date", str(dst)), ("from", str(src)),
                             ("people", len(r["people"]))],
                    reason=f"1-smena: {src:%d.%m} odam soni {dst:%d.%m} ga ko'chirildi (one-shot)")
            if r["people_kept"]:
                parts.append("o'zi kiritgan: " + ", ".join(r["people_kept"]))
            if r["people_skipped"]:
                parts.append(f"{dst:%d.%m} rejasiz: " + ", ".join(r["people_skipped"]))
            rows.append(("👷", m.name, parts))
            print(f"[startup] people copy {src}→{dst}: unit {m.id} {m.name} → {r['people']} "
                  f"kept {r['people_kept']} skipped {r['people_skipped']}")
        if closed:
            rows.append(("🔒", f"{dst:%d.%m} yopilgan", closed))
        db.add(AppSetting(key=flag, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status=f"{n_units} ta bo'linmaga ko'chirildi", rows=rows,
                   notes=[("ℹ️", f"Faqat 1-smena; {dst:%d.%m} da bo'sh va rejasi bor jamoalarga "
                                "ko'chirildi, o'zi kiritgan odam soni o'zgarmadi. ШТАТКА ko'chirilmadi.")],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] people copy {src}→{dst} failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


def people_copy_nov24() -> None:
    _shift1_people_copy(PEOPLE_COPY_FLAG, PLAN_COPY_FROM, PLAN_COPY_TO)


# 25 Nov, after the plan copy above: «Yes, copy it» — the first shift's
# 25 Nov «Odam soni» into 26 Nov too, by the same rule.
PEOPLE_COPY_NOV25_FLAG = "oneshot:people_copy_nov25_to_nov26_shift1"


def people_copy_nov25() -> None:
    _shift1_people_copy(PEOPLE_COPY_NOV25_FLAG, date(2026, 11, 25), date(2026, 11, 26))


# 26 Nov, late: «can you do it for tomorrow too, and the plan and the people»
# — the first shift's 26 Nov ПЛАН and «Odam soni» into 27 Nov. The plan goes
# FIRST, in the same call: the headcount lands only on a centre the 27th plans.
PLAN_COPY_NOV26_FLAG = "oneshot:plan_copy_nov26_to_nov27_shift1"
PEOPLE_COPY_NOV26_FLAG = "oneshot:people_copy_nov26_to_nov27_shift1"


def shift1_copy_nov26() -> None:
    src, dst = date(2026, 11, 26), date(2026, 11, 27)
    _shift1_plan_copy(PLAN_COPY_NOV26_FLAG, src, dst)
    _shift1_people_copy(PEOPLE_COPY_NOV26_FLAG, src, dst)


# 30 Nov, 23:00: «can you make plans for tomorrow getting from today and people
# too. dont touch the plan who already filled it» — the first shift's 30 Nov
# ПЛАН, then «Odam soni», into 1 Dec, by the same rule as every day before.
PLAN_COPY_NOV30_FLAG = "oneshot:plan_copy_nov30_to_dec01_shift1"
PEOPLE_COPY_NOV30_FLAG = "oneshot:people_copy_nov30_to_dec01_shift1"


def _shift1_copy_day(plan_flag: str, people_flag: str, src: date, dst: date) -> None:
    """The first shift's `src` ПЛАН, then its «Odam soni», into `dst` — and a
    supervisor who had already filled ANY plan for `dst` is left alone
    entirely: no plan copied and no people onto their unit either (read
    before the plan copy runs). Once per flag pair."""
    from app.models import Manager
    from app.services import plan_carry

    db = SessionLocal()
    try:
        filled = frozenset(m.id for m in db.query(Manager).filter(Manager.shift == 1,
                                                                  Manager.archived.is_(False))
                           if plan_carry.has_plan(db, m.id, dst))
    finally:
        db.close()
    _shift1_plan_copy(plan_flag, src, dst)
    _shift1_people_copy(people_flag, src, dst, skip=filled)


def shift1_copy_nov30() -> None:
    _shift1_copy_day(PLAN_COPY_NOV30_FLAG, PEOPLE_COPY_NOV30_FLAG,
                     date(2026, 11, 30), date(2026, 12, 1))


# 3 Dec, 19:00: the same words — «make plans for tomorrow getting from today
# and people too. dont touch the plan who already filled it … just for shift
# one». 3 Dec → 4 Dec by the 30 Nov rule.
PLAN_COPY_DEC03_FLAG = "oneshot:plan_copy_dec03_to_dec04_shift1"
PEOPLE_COPY_DEC03_FLAG = "oneshot:people_copy_dec03_to_dec04_shift1"


def shift1_copy_dec03() -> None:
    _shift1_copy_day(PLAN_COPY_DEC03_FLAG, PEOPLE_COPY_DEC03_FLAG,
                     date(2026, 12, 3), date(2026, 12, 4))


# 5 Dec, 00:37: «make plans for 05.12.2026 getting from 04.12.2026 and people
# too. dont touch the plan who already filled it … just for shift one».
PLAN_COPY_DEC04_FLAG = "oneshot:plan_copy_dec04_to_dec05_shift1"
PEOPLE_COPY_DEC04_FLAG = "oneshot:people_copy_dec04_to_dec05_shift1"


def shift1_copy_dec04() -> None:
    _shift1_copy_day(PLAN_COPY_DEC04_FLAG, PEOPLE_COPY_DEC04_FLAG,
                     date(2026, 12, 4), date(2026, 12, 5))


# 8 Dec, 08:20: «can you make plans for 07.12.2026 getting from 08.12.2026 only
# For Suvonov Elshod», asked which way: 7 Dec → 8 Dec. His unit reads ПЛАН from
# SAP since 7 Dec (`services/sap_qty`), so a typed ПЛАН on a SAP-coded line is
# ignored there — only his CODE-LESS lines (`pp_calc.is_local_key`) are copied.
# The standing rule holds: a code-less ПЛАН already typed for the 8th leaves
# the unit untouched; «Navbat» comes along where the 8th has none; no people.
SUVONOV_COPY_FLAG = "oneshot:suvonov_plan_dec07_to_dec08"


def suvonov_plan_dec07_to_dec08() -> None:
    from zoneinfo import ZoneInfo

    from app.models import PPLineDaily
    from app.services import action_log, pp_catalog
    from app.services.day_state import day_state
    from app.services.people import fold_name
    from app.services.pp_calc import is_local_key

    src, dst = date(2026, 12, 7), date(2026, 12, 8)
    title = "Suvonov Elshod · reja 07.12 → 08.12 (SAP kodisiz qatorlar)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PLAN_CARRY_LOCK})
        if db.query(AppSetting).filter_by(key=SUVONOV_COPY_FLAG).first():
            db.rollback()
            return
        today = datetime.now(ZoneInfo("Asia/Tashkent")).date()
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False))
                 if (lambda ts: any(t.startswith(("suvonov", "suvanov")) for t in ts)
                     and any(t.startswith(("elshod", "elshad")) for t in ts))(fold_name(m.name).split())]
        rows = []
        if today > dst:
            rows.append(("⏭", "O'tkazib yuborildi", f"bugun {today:%d.%m}, 08.12 o'tib ketgan"))
        elif not units:
            rows.append(("🔎", "Bo'linma topilmadi", "Suvonov Elshod"))
        for m in (units if today <= dst else []):
            pp_catalog.lock(db, [m.id], ns=pp_catalog.NS_QTY, shared=True)
            if day_state(db, m.id, dst)[0] != "open":
                rows.append(("🔒", m.name, "08.12 yopilgan — tegilmadi"))
                continue
            have = {(r.qty_key, r.work_center, r.line_key): r for r in db.query(PPLineDaily).filter(
                PPLineDaily.manager_id == m.id, PPLineDaily.date == dst)}
            if any(is_local_key(k[0]) and r.plan_override and r.plan_override > 0
                   for k, r in have.items()):
                rows.append(("✋", m.name, "08.12 da SAP kodisiz qatorlarga reja yozilgan — tegilmadi"))
                continue
            n = 0
            for s_ in db.query(PPLineDaily).filter(PPLineDaily.manager_id == m.id,
                                                   PPLineDaily.date == src,
                                                   PPLineDaily.plan_override > 0):
                if not is_local_key(s_.qty_key):
                    continue
                row = have.get((s_.qty_key, s_.work_center, s_.line_key))
                if row is None:
                    db.add(PPLineDaily(manager_id=m.id, date=dst, qty_key=s_.qty_key,
                                       work_center=s_.work_center, line_key=s_.line_key,
                                       plan_override=s_.plan_override, priority=s_.priority))
                else:
                    row.plan_override = s_.plan_override
                    if row.priority is None:
                        row.priority = s_.priority
                n += 1
            db.flush()
            rows.append(("✅", m.name, f"{n} ta SAP kodisiz pozitsiya ko'chirildi" if n
                         else "07.12 da SAP kodisiz qatorlarda reja yo'q — hech narsa ko'chirilmadi"))
            if n:
                action_log.record_system(
                    "shopfloor", "production.override_set", target_kind="override",
                    target_id=f"{m.id}:{dst}", target_name=m.name, unit_id=m.id, day=dst,
                    details=[("date", str(dst)), ("from", str(src)), ("lines", n)],
                    reason="Suvonov: 07.12 rejasi (SAP kodisiz) 08.12 ga ko'chirildi (one-shot 2026-12-08)")
            print(f"[startup] suvonov plan 7→8 Dec: unit {m.id} {m.name} → {n} lines")
        db.add(AppSetting(key=SUVONOV_COPY_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, rows=rows,
                   notes=[("ℹ️", "SAP kodli qatorlar rejasi SAP faylidan o'qiladi (ПЛАН из SAP) — "
                                "ularga tegilmadi. Odam soni ko'chirilmadi.")],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] suvonov plan 7→8 Dec failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# 8 Dec, 08:30 — the code-less copy above found nothing, and the 8th showed no
# plan at all: his unit reads ПЛАН from SAP and no file for the 8th had come.
# Offered «use 07.12's SAP plan until the file comes» or «wait», the operator:
# «Use 07.12 SAP plan». So the 7th's SAP snapshot ПЛАН (`pp_daily.plan_qty`, the
# «SAP reja» column) is written onto the 8th for HIS unit only, as a stand-in:
# only when the 8th holds no SAP plan yet (a file that came first wins), ПЛАН
# only (ФАКТ is typed on his unit, `actual_qty` stays 0), typed overrides never
# touched. A «both» upload for the 8th restates the day and replaces it; a
# plan-only upload overwrites the pairs it carries. The pairs written are kept
# in the flag's value, so the stand-in can be taken back exactly.
SUVONOV_SAP_FLAG = "oneshot:suvonov_sap_plan_dec07_to_dec08"


def suvonov_sap_plan_dec07_to_dec08() -> None:
    import json
    from zoneinfo import ZoneInfo

    from app.models import PPDaily
    from app.services import action_log, pp_catalog
    from app.services.day_state import day_state
    from app.services.people import fold_name

    src, dst = date(2026, 12, 7), date(2026, 12, 8)
    title = "Suvonov Elshod · 07.12 SAP rejasi 08.12 ga (vaqtincha)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PLAN_CARRY_LOCK})
        if db.query(AppSetting).filter_by(key=SUVONOV_SAP_FLAG).first():
            db.rollback()
            return
        today = datetime.now(ZoneInfo("Asia/Tashkent")).date()
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False))
                 if (lambda ts: any(t.startswith(("suvonov", "suvanov")) for t in ts)
                     and any(t.startswith(("elshod", "elshad")) for t in ts))(fold_name(m.name).split())]
        rows, written = [], {}
        if today > dst:
            rows.append(("⏭", "O'tkazib yuborildi", f"bugun {today:%d.%m}, 08.12 o'tib ketgan"))
        elif not units:
            rows.append(("🔎", "Bo'linma topilmadi", "Suvonov Elshod"))
        for m in (units if today <= dst else []):
            pp_catalog.lock(db, [m.id], ns=pp_catalog.NS_QTY, shared=True)
            if day_state(db, m.id, dst)[0] != "open":
                rows.append(("🔒", m.name, "08.12 yopilgan — tegilmadi"))
                continue
            dst_rows = {(r.sap_code, r.work_center): r for r in db.query(PPDaily).filter(
                PPDaily.manager_id == m.id, PPDaily.date == dst)}
            if any((r.plan_qty or 0) > 0 for r in dst_rows.values()):
                rows.append(("✋", m.name, "08.12 SAP rejasi allaqachon bor — tegilmadi"))
                continue
            done, total = [], 0.0
            for s_ in db.query(PPDaily).filter(PPDaily.manager_id == m.id, PPDaily.date == src,
                                               PPDaily.plan_qty > 0):
                row = dst_rows.get((s_.sap_code, s_.work_center))
                if row is None:
                    row = PPDaily(manager_id=m.id, date=dst, sap_code=s_.sap_code,
                                  work_center=s_.work_center, plan_qty=0, actual_qty=0)
                    db.add(row)
                    dst_rows[(s_.sap_code, s_.work_center)] = row
                row.plan_qty = s_.plan_qty
                done.append([s_.sap_code, s_.work_center, float(s_.plan_qty)])
                total += float(s_.plan_qty)
            db.flush()
            if done:
                written[str(m.id)] = done
                rows.append(("✅", m.name, f"{len(done)} ta SAP pozitsiya, jami reja "
                             + f"{total:,.0f}".replace(",", " ")))
                action_log.record_system(
                    "shopfloor", "production.override_set", target_kind="override",
                    target_id=f"{m.id}:{dst}", target_name=m.name, unit_id=m.id, day=dst,
                    details=[("date", str(dst)), ("from", str(src)), ("sap_pairs", len(done))],
                    reason="Suvonov: 07.12 SAP rejasi 08.12 ga vaqtincha yozildi (one-shot 2026-12-08)")
            else:
                rows.append(("➖", m.name, "07.12 da SAP rejasi yo'q — hech narsa yozilmadi"))
            print(f"[startup] suvonov SAP plan 7→8 Dec: unit {m.id} {m.name} → {len(done)} pairs, {total}")
        db.add(AppSetting(key=SUVONOV_SAP_FLAG, value=json.dumps(
            {"at": datetime.now(timezone.utc).isoformat(), "written": written})))
        db.commit()
        _dm_report("ok", title, rows=rows,
                   notes=[("ℹ️", "Bu vaqtinchalik: 08.12 SAP fayli yuklanganda uning raqamlari "
                                "o'rniga yoziladi. Fakt qo'lda yoziladi, tegilmadi.")],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] suvonov SAP plan 7→8 Dec failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# 8 Dec — task 4 (Tasker КРУ, `tasker_kru`) failed leaders for cards their
# department does not HAVE: the rule asked rounds 1–3 × every section, but
# «Хлеб отдель А2761»'s night has no «3.6 Мойка», «Цех Фасовка 2.21» numbers
# only rounds 2 and 3 (its third round is unnumbered, at 16:30) and «Кекс
# отдел А2751»'s night has only round 2 — Tasker's records since 1 Sep
# (docs/tasker.md «Cards a department does not have»). The rule is fixed in
# `tasker.kru_required`; these are the days it cost, as the operator chose
# («A + B»): each given back through the ordinary admin overlay
# (`leader_auto._grant` — done, reversible on the day report), on every cell
# checklist of the leader-day. A day a person has ruled on, or with an open
# objection, is left to them. Once.
T4_GHOST_FLAG = "oneshot:task4_ghost_cards_dec08"
T4_GHOST_ENTRIES = (150163, 154712, 160984, 165691, 172213,   # Tursunboyev · Цех Фасовка 2.21 · 3–7 Dec
                    160204, 167923, 174511,                   # Abdusamatov · Кекс отдел А2751 · 4, 6, 7 Dec
                    164933, 167944, 174530)                   # Xolmirzayev · Хлеб отдель А2761 · 5–7 Dec


def task4_ghost_cards_dec08() -> None:
    _task4_give_back(
        T4_GHOST_FLAG, T4_GHOST_ENTRIES,
        title="4-vazifa (Tasker KRU): bo'limda yo'q kartochkalar uchun olingan ballar qaytarildi",
        by="Tizim · 4-vazifa qoidasi tuzatildi (08.12)",
        reason="4-vazifa: bo'limda yo'q Tasker kartochkalari uchun olingan ballar (one-shot 2026-12-08)",
        note="Qoida tuzatildi: bo'lim endi faqat Tasker'da BOR kartochkalar uchun "
             "javob beradi. Ball oddiy admin «Bajarildi» bahosi bilan qaytarildi — "
             "kunning hisobotida bekor qilsa bo'ladi.")


# 17 Dec — Tasker now LISTS each department's cards (`/checklists/cards`), and
# task 4 owes exactly those (`tasker.kru_required`; the operator: «The leaders
# don't owe the obxods which their department doesn't have»). Re-judged on the
# stored ledger, 3–16 Dec: these leader-days failed ONLY for cards their
# department does not have in that list — every missing card absent from it, and
# every card it does list inspected (docs/tasker.md «The cards a department
# HAS»). Given back like 8 Dec's, through the same overlay. Not here: Tursunboyev
# 3–7 Dec (given back on 8 Dec), Yaxshilikov's 16 Dec night (its 03:30 round
# was inspected after his check — the cards exist).
T4_CARDS_FLAG = "oneshot:task4_card_list_dec17"
T4_CARDS_ENTRIES = (
    150191, 154743, 161014, 165667, 172242, 182599,   # Hamidov · Бисквит Смазка отдел (day, no Сырье) · 3–8 Dec
    192781, 196020, 208059, 211481, 221499,           #   … 10, 11, 14, 15, 16 Dec
    182571, 185697, 192754, 195992, 199261,           # Tursunboyev · Цех Фасовка 2.21 (day, no Мойка) · 8–12 Dec
    202565, 208031, 211453, 221473,                   #   … 13–16 Dec
    182623, 185749, 192805, 196044, 199309,           # Amirova · Бисконти Отдел (day, no 3. Сырье) · 8–12 Dec
    202619, 208083, 211505, 221523,                   #   … 13–16 Dec
    154726, 161000,                                   # Omonova · Келес - Холодный цех (no КРУ card) · 4–5 Dec
)


def task4_card_list_dec17() -> None:
    _task4_give_back(
        T4_CARDS_FLAG, T4_CARDS_ENTRIES,
        title="4-vazifa (Tasker KRU): bo'limda yo'q kartochkalar uchun olingan ballar qaytarildi (Tasker ro'yxati)",
        by="Tizim · 4-vazifa Tasker kartochkalar ro'yxati (17.12)",
        reason="4-vazifa: Tasker ro'yxatida yo'q kartochkalar uchun olingan ballar (one-shot 2026-12-17)",
        note="Qoida: bo'lim endi faqat Tasker kartochkalar ro'yxatida BOR kartochkalar uchun "
             "javob beradi (/checklists/cards). Ball oddiy admin «Bajarildi» bahosi bilan "
             "qaytarildi — kunning hisobotida bekor qilsa bo'ladi.")


def _task4_give_back(flag: str, entries: tuple, *, title: str, by: str, reason: str, note: str) -> None:
    import json

    from app.models import LeaderAiDispute, LeaderAutoCheck, LeaderTaskDay, LeaderTaskEntry
    from app.services import action_log, leader_ai, leader_auto, leader_dispute

    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": flag})
        if db.query(AppSetting).filter_by(key=flag).first():
            db.rollback()
            return
        keys = {(s.leader_id, s.date, s.task_id) for s in db.query(LeaderAutoCheck).filter(
            LeaderAutoCheck.entry_id.in_(entries), LeaderAutoCheck.check == "tasker_kru")}
        rows, granted = [], []
        for leader_id, day_s, tid in sorted(keys, key=lambda k: (k[1], k[0])):
            prof = db.query(RoleProfile).filter_by(id=leader_id).first()
            name = getattr(prof, "name", None) or f"#{leader_id}"
            for row in db.query(LeaderAutoCheck).filter_by(
                    leader_id=leader_id, date=day_s, task_id=tid, check="tasker_kru"):
                if row.outcome != "failed" or row.code != "kru_missing" or not row.entry_id:
                    rows.append(("➖", name, f"{day_s}: {row.outcome} / {row.code} — tegilmadi"))
                    continue
                entry = db.query(LeaderTaskEntry).filter_by(id=row.entry_id).first()
                day = db.query(LeaderTaskDay).filter_by(id=entry.day_id).first() if entry else None
                if day is None:
                    rows.append(("🔎", name, f"{day_s}: chek-list topilmadi"))
                    continue
                if db.query(LeaderAiDispute.id).filter(
                        LeaderAiDispute.ref == leader_ai.bot_ref(entry.id),
                        LeaderAiDispute.task_id == tid,
                        LeaderAiDispute.status.in_(leader_dispute.OPEN_STATES)).first():
                    rows.append(("✋", name, f"{day_s}: e'tiroz ko'rilmoqda — unga qoldirildi"))
                    continue
                uid = leader_auto._grant(db, day, tid, prof, by)
                if uid is None:
                    rows.append(("✋", name, f"{day_s}: bahoni odam qo'ygan — tegilmadi"))
                    continue
                granted.append([uid, tid, day_s, name])
                rows.append(("✅", name, f"{day_s}: ball qaytarildi"))
        db.add(AppSetting(key=flag, value=json.dumps(
            {"at": datetime.now(timezone.utc).isoformat(), "granted": granted}, ensure_ascii=False)))
        db.commit()
        action_log.record_system(
            "leader_review", "checklist.auto_points_restored",
            target_kind="task", target_id=f"batch:{len(granted)}",
            details=[("task", "#4 Tasker KRU"), ("count", len(granted)),
                     ("left", (len(rows) - len(granted)) or None)],
            reason=reason)
        print(f"[startup] {flag}: {len(granted)} granted, {len(rows) - len(granted)} left")
        _dm_report("ok", title, rows=rows or [("➖", "Hech narsa", "ro'yxatdagi kunlar topilmadi")],
                   notes=[("ℹ️", note)])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] {flag} failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# 26 Nov, 23:00 — minutes after the copy above: «remove the plan and odam soni
# from them» for five supervisors. Takes back ONLY what the 26 → 27 copy wrote
# for their units: a 27 Nov row the copy's own transaction stamped (its
# `updated_at` within UNDO_WINDOW before that step's flag) and still holding
# 26 Nov's value — a ПЛАН (with the «Navbat» the copy brought), a people pin.
# Anything the supervisor typed before or after the copy stays. A row left with
# nothing in it is deleted. Once — a new flag for a second look.
UNDO_NOV27_FLAG = "oneshot:undo_copy_nov27_five"
UNDO_NOV27_WHO = (
    ("Artikova Masuda", ("artikova", "ortikova"), ("masuda",)),
    ("Suvonov Elshod", ("suvonov", "suvanov"), ("elshod", "elshad")),
    ("Talipova Mamura", ("talipova",), ("mamura",)),
    ("Aripova Manzura", ("aripova",), ("manzura",)),
    ("Niyozov Izzatulla", ("niyozov", "niyazov"), ("izzatull",)),
)
UNDO_WINDOW_MIN = 10


def undo_copy_nov27_five() -> None:
    from datetime import timedelta

    from app.models import PPLineDaily, PPWorkCenterDaily
    from app.services import action_log, pp_catalog
    from app.services.people import fold_name

    src, dst = date(2026, 11, 26), date(2026, 11, 27)
    title = "27.11 rejasi va odam soni olib tashlandi · 5 brigadir"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PLAN_CARRY_LOCK})
        if db.query(AppSetting).filter_by(key=UNDO_NOV27_FLAG).first():
            db.rollback()
            return

        def stamp(key):
            row = db.query(AppSetting).filter_by(key=key).first()
            try:
                return datetime.fromisoformat(row.value) if row else None
            except ValueError:
                return None                      # «skipped …»: the copy wrote nothing

        plan_at, people_at = stamp(PLAN_COPY_NOV26_FLAG), stamp(PEOPLE_COPY_NOV26_FLAG)

        def copied(r, at):
            u = r.updated_at
            return (at is not None and u is not None
                    and at - timedelta(minutes=UNDO_WINDOW_MIN) <= u <= at + timedelta(seconds=5))

        units = db.query(Manager).filter(Manager.archived.is_(False)).order_by(Manager.id).all()
        rows, missing = [], []
        for label, sur, given in UNDO_NOV27_WHO:
            def hit(m):
                ts = fold_name(m.name).split()
                return (any(t.startswith(x) for t in ts for x in sur)
                        and any(t.startswith(g) for t in ts for g in given))
            found = [m for m in units if hit(m)]
            if not found:
                missing.append(label)
                continue
            for m in found:
                pp_catalog.lock(db, [m.id], ns=pp_catalog.NS_QTY, shared=True)
                src_plan = {(r.qty_key, r.work_center, r.line_key): r for r in db.query(PPLineDaily).filter(
                    PPLineDaily.manager_id == m.id, PPLineDaily.date == src)}
                plans = kept_p = 0
                for r in db.query(PPLineDaily).filter(PPLineDaily.manager_id == m.id,
                                                      PPLineDaily.date == dst,
                                                      PPLineDaily.plan_override.isnot(None)):
                    s_ = src_plan.get((r.qty_key, r.work_center, r.line_key))
                    if not (copied(r, plan_at) and s_ is not None and s_.plan_override == r.plan_override):
                        kept_p += 1
                        continue
                    r.plan_override = None
                    if r.priority is not None and r.priority == s_.priority:
                        r.priority = None
                    plans += 1
                    if (r.actual_override is None and r.container_cap is None
                            and r.priority is None):
                        db.delete(r)
                src_ppl = {(r.work_center, r.wc_group or ""): r.people for r in db.query(PPWorkCenterDaily).filter(
                    PPWorkCenterDaily.manager_id == m.id, PPWorkCenterDaily.date == src)}
                ppl, kept_n = [], 0
                for r in db.query(PPWorkCenterDaily).filter(PPWorkCenterDaily.manager_id == m.id,
                                                            PPWorkCenterDaily.date == dst,
                                                            PPWorkCenterDaily.people.isnot(None)):
                    if not (copied(r, people_at)
                            and src_ppl.get((r.work_center, r.wc_group or "")) == r.people):
                        kept_n += 1
                        continue
                    ppl.append(f"{r.work_center}{' · ' + r.wc_group if r.wc_group else ''}: {r.people}")
                    r.people = None
                    if r.shtatka is None:
                        db.delete(r)
                db.flush()
                parts = [f"smena {m.shift or '—'}",
                         f"reja: {plans} ta pozitsiya olib tashlandi" if plans else "reja: ko'chirilgan reja yo'q",
                         ("odam soni olib tashlandi: " + ", ".join(ppl)) if ppl else "odam soni: ko'chirilgani yo'q"]
                if kept_p or kept_n:
                    parts.append(f"o'zi kiritgani qoldi: {kept_p} reja, {kept_n} odam soni")
                rows.append(("👷", f"{m.name} (#{m.id})", parts))
                if plans or ppl:
                    action_log.record_system(
                        "shopfloor", "production.override_set", target_kind="override",
                        target_id=f"{m.id}:{dst}", target_name=m.name, unit_id=m.id, day=dst,
                        details=[("date", str(dst)), ("plan_lines", plans), ("people", len(ppl))],
                        reason="26→27.11 nusxasi olib tashlandi (one-shot 2026-11-26)")
                print(f"[startup] undo 27 Nov copy: unit {m.id} {m.name} → plan {plans}, people {ppl}, "
                      f"kept {kept_p}/{kept_n}")
        if missing:
            rows.append(("🔎", "Bo'linma topilmadi", missing))
        db.add(AppSetting(key=UNDO_NOV27_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat 26→27.11 nusxasi olib tashlandi", rows=rows,
                   notes=[("ℹ️", "Brigadir o'zi kiritgan reja va odam soni o'zgarmadi.")],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] undo 27 Nov copy failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 25 Nov: Umarbek Karimov (shift manager) → every page of «Konteynerlar» ──
# The operator, 2026-11-25: «open container app for Umarbek Karimov shift
# manager all page which has in container app», and — told that the split
# page makes its holder a logistics person (every AXO request, its Telegram
# card and the 30-minute re-send) and AXO's page an AXO — chose «All 4, full
# powers». So his profile gets PERSONAL grants of the four rows' keys:
# «Konteynerlar» (`containers`), «Konteyner berish» as AXO (`container-flow`),
# «Konteyner taqsimlash» as logistics (`container-logistics`) and «Bo'limlar»
# (`container-bolims`). `container-receive` (a brigadir's own unit) and
# `container-extra` (a brigadir's ask, closed «for now») are a brigadir's
# keys, not pages of their own, and stay as they are. His profile is the one
# live profile named «Umarbek Karimov» — the shift-manager one first; anything
# else changes nothing, tells the admins, and tries again on the next start.
UMARBEK_CONTAINERS_FLAG = "oneshot:umarbek_containers_all_nov25"
UMARBEK_CONTAINER_KEYS = ("containers", "container-flow", "container-logistics", "container-bolims")


def _umarbek_profile(db):
    """(profile, candidates): the one profile to grant, or None + who matched."""
    from app.services.people import fold_name

    def toks(p):
        return {t for n in (p.name, p.name_uz_cyrl, p.name_ru, p.name_en) if n
                for t in fold_name(n).split()}

    def surname(ts):        # Karimov / Qarimov
        return any(t.replace("q", "k").startswith("karimov") for t in ts)

    pool = [p for p in db.query(RoleProfile).filter(RoleProfile.ended_on.is_(None)).all()
            if any(t.startswith("umarbek") for t in toks(p)) and surname(toks(p))]
    for group in ([p for p in pool if p.role == "shift-manager"],
                  [p for p in pool if p.role != "leader"], pool):
        if len(group) == 1:
            return group[0], pool
    return None, pool


def umarbek_containers_all() -> None:
    from app import capabilities
    from app.identity import profile_holders
    from app.services import container_flow as flow

    title = "Umarbek Karimov · «Konteynerlar» ilovasi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=UMARBEK_CONTAINERS_FLAG).first():
            return
        prof, pool = _umarbek_profile(db)
        if prof is None:
            listed = [f"{p.name} · {p.role}:{p.id}" for p in pool]
            print(f"[startup] Umarbek containers: {len(pool)} profiles match — nothing changed")
            _dm_report("warn", f"{title} berilmadi",
                       rows=[("🔎", "«Umarbek Karimov» nomli profillar", listed or "mos kelmadi")],
                       notes=[("👉", "«Shaxsiy vakolatlar»da qo'lda Konteynerlar, Konteyner berish, "
                                    "Konteyner taqsimlash va Bo'limlar sahifalarini yoqing.")],
                       open=_REPORT_PERMS)
            return
        key = f"{prof.role}:{prof.id}"
        grants = {f"page.view.{k}": "all" for k in UMARBEK_CONTAINER_KEYS}
        capabilities.apply_profile_perms(
            db, [key], grants=grants, actor_name="system (one-shot 2026-11-25)")
        db.add(AppSetting(key=UMARBEK_CONTAINERS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        tg = len(profile_holders(db, key))
        names = [p["name"] for p in flow.logistics_people(db)]
        print(f"[startup] Umarbek containers: {key} → {sorted(grants)} (Telegram: {tg})")
        _dm_report("ok", title,
                   status="Ilovaning 4 sahifasi berildi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("📦", "Sahifalar", ["Konteynerlar", "Konteyner berish (AXO)",
                                              "Konteyner taqsimlash (logistika)", "Bo'limlar"]),
                         ("📲", "Telegram", f"{tg} ta akkaunt" if tg else "ulanmagan"),
                         ("🚚", "Logistlar endi", names)],
                   notes=[] if tg else [("⚠️", "Profilga hali hech kim ulanmagan — xabarlar bormaydi.")],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Umarbek containers failed: {exc}")
        _dm_report("fail", f"{title} berilmadi", error=exc)
    finally:
        db.close()


# ── 25 Nov: the Google Play reviewer login ────────────────────────────────────
PLAY_REVIEWER_FLAG = "oneshot:play_reviewer_nov25"
PLAY_REVIEWER_NAME = "Play Reviewer"
# The pages the exam sandbox serves — the ONLY ones this profile may open. Every
# other page key is denied to it (and these five granted), so no later edit of the
# role × page matrix can hand a reviewer a page that reads real data.
PLAY_REVIEWER_PAGES = ("tasks", "concerns", "cell-concerns", "idle-cell", "leaders")


def play_reviewer_profile() -> None:
    """The Google Play reviewer login (docs/android.md «Google Play»): a LEADER
    profile with no unit and no cells, pinned in the exam sandbox
    (`exam.SETTING_DEMO` — the client keeps it in practice mode for good) and
    denied the leader pages the sandbox does not serve. Created once; an admin
    claims it in the bot and gives it a browser login afterwards. No Verifix id
    and an invented name, so the sync's dismissed-namesake tie never takes it."""
    import json
    from app.models import ProfilePermission
    from app.permissions import PAGE_KEYS
    from app.services import exam

    title = "Google Play · sharhlovchi profili"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PLAY_REVIEWER_FLAG).first():
            return
        p = db.query(RoleProfile).filter_by(role="leader", name=PLAY_REVIEWER_NAME).first()
        if p is None:
            p = RoleProfile(role="leader", name=PLAY_REVIEWER_NAME)
            db.add(p)
            db.flush()
        key = f"leader:{p.id}"
        keys = json.dumps(sorted(exam.demo_profiles(db) | {key}))
        row = db.query(AppSetting).filter_by(key=exam.SETTING_DEMO).first()
        if row is None:
            db.add(AppSetting(key=exam.SETTING_DEMO, value=keys))
        else:
            row.value = keys
        denied = [pg for pg in PAGE_KEYS if pg not in PLAY_REVIEWER_PAGES]
        for page in PAGE_KEYS:
            cap = f"page.view.{page}"
            if not db.query(ProfilePermission).filter_by(profile_key=key, capability=cap).first():
                db.add(ProfilePermission(profile_key=key, capability=cap,
                                         mode="grant" if page in PLAY_REVIEWER_PAGES else "deny",
                                         scope="own", granted_by="Google Play"))
        db.add(AppSetting(key=PLAY_REVIEWER_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] play reviewer profile {key} pinned in the sandbox, {len(denied)} pages denied")
        _dm_report("ok", title,
                   status=f"«{PLAY_REVIEWER_NAME}» lider profili yaratildi ({key})",
                   rows=[("🧪", "Ochilganda", "har doim Imtihon «Mashq» rejimida — faqat namunaviy ma'lumot"),
                         ("✅", "Ochiq sahifalar", list(PLAY_REVIEWER_PAGES)),
                         ("🚫", "Qolgan sahifalar", f"{len(denied)} ta — yopiq")],
                   notes=[("ℹ️", "Keyin: botda shu profilni egallang, «Foydalanuvchilar»da sayt loginini bering, "
                                 "parolni Google Play «Sign in details»ga o'zingiz yozing.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] play reviewer profile failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


PLAY_REVIEWER_LOGIN_FLAG = "oneshot:play_reviewer_login_nov25"


def play_reviewer_login() -> None:
    """The reviewer profile's holder and browser login (25 Nov, the same
    evening). The bot's name search lists only leaders standing in a unit
    (`profiles.registration_options`), so the unit-less «Play Reviewer» cannot
    be claimed there: the operator's own Telegram account is made its holder
    (one more role on that account — its password sessions carry none of the
    account's grants), and a login is issued exactly as the Users tab issues one
    (`web_auth.dm_credentials` — the password goes to the holder by DM and is
    never printed or logged)."""
    from app.models import WebCredential
    from app import web_auth

    title = "Google Play · sharhlovchi logini"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=PLAY_REVIEWER_LOGIN_FLAG).first():
            return
        p = db.query(RoleProfile).filter_by(role="leader", name=PLAY_REVIEWER_NAME).first()
        if p is None:
            return                                   # the profile's own step has not run yet
        key = f"leader:{p.id}"
        tg = REPORT_CHAT_BURKHON
        if not db.query(TelegramUserRole).filter_by(telegram_id=tg, profile_key=key).first():
            db.add(TelegramUserRole(telegram_id=tg, role="leader", role_id=None, status="approved",
                                    full_name=PLAY_REVIEWER_NAME, profile_key=key))
            db.flush()
        cred = db.query(WebCredential).filter_by(profile_key=key).first()
        username = cred.username if cred else web_auth.suggest_username(db, PLAY_REVIEWER_NAME)
        password = web_auth.generate_password()
        if cred is None:
            cred = WebCredential(profile_key=key, username=username,
                                 token_version=web_auth.new_token_version())
            db.add(cred)
        web_auth.set_password(cred, password)
        cred.enabled = True
        db.add(AppSetting(key=PLAY_REVIEWER_LOGIN_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        ok = web_auth.session_identity(db, key) is not None
        sent = web_auth.dm_credentials(db, key, username, password)
        print(f"[startup] play reviewer login {username}: holder ok={ok}, dm sent={sent}")
        _dm_report("ok" if ok and sent else "fail", title,
                   status=f"Login «{username}» berildi" + ("" if sent else " — DM yuborilmadi"),
                   rows=[("👤", "Profil", f"{PLAY_REVIEWER_NAME} ({key})"),
                         ("📨", "Parol", "alohida xabarda — faqat sizga"),
                         ("▶️", "Keyin", "login va parolni Google Play «Sign in details»ga o'zingiz yozing")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] play reviewer login failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 30 Nov: the operator's own account loses its 12 Aug personal grants ───────
OPERATOR_GRANTS_FLAG = "oneshot:operator_account_grants_nov30"
# Granted to Burkhon's Telegram account on 12 Aug. An account grant follows the
# login into every profile it switches to and re-opens a page that profile
# denies (capabilities.caller_denied_pages), so acting as Islom's guest:477 he
# saw these four pages the profile blocks. The operator: «Just clear them».
OPERATOR_GRANTS = ("page.view.leaders", "page.view.cells", "page.view.quality",
                   "page.view.concerns", "admin.cells.manage")


def operator_account_grants_nov30() -> None:
    from app.capabilities import apply_caps
    from app.models import UserCapability

    title = "Shaxsiy vakolatlar · Burxon hisobi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=OPERATOR_GRANTS_FLAG).first():
            return
        held = {c for (c,) in db.query(UserCapability.capability).filter(
            UserCapability.telegram_id == REPORT_CHAT_BURKHON,
            UserCapability.capability.in_(OPERATOR_GRANTS)).all()}
        # the same diff the Permissions tab saves, so the audit trail names each row
        apply_caps(db, [REPORT_CHAT_BURKHON], revokes=sorted(held),
                   actor_name="Burxon Nurmurodov", actor_telegram_id=REPORT_CHAT_BURKHON)
        db.add(AppSetting(key=OPERATOR_GRANTS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] operator account grants cleared: {sorted(held)}")
        _dm_report("ok", title,
                   status=f"{len(held)} ta shaxsiy ruxsat olib tashlandi",
                   rows=[("🗑", "Olib tashlandi", sorted(held) or "—")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] operator account grants failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


def _make_logins(db, keys: list, have: set) -> tuple[int, int]:
    """`web_auth.ensure_login` for every key without a login — (made, not made)."""
    from app import web_auth
    made, failed = 0, 0
    for key in keys:
        if key in have:
            continue
        if web_auth.ensure_login(db, key):
            made += 1
        else:
            failed += 1
        if (made + failed) % 25 == 0:
            db.commit()
    return made, failed


WEB_LOGINS_BACKFILL_FLAG = "oneshot:web_logins_backfill_nov28"


def web_logins_backfill_nov28() -> None:
    """Every profile that can sign in and has no site login gets one (28 Nov,
    the operator's «yes, backfill all» — «we're moving out of Telegram»). The
    same login a new profile gets (`web_auth.ensure_login`): a username from the
    name, a random password, nothing DM'd — an admin reads it on the profile
    page. Units not archived, leaders not ended, top / shift managers and
    category owners; guests and admins never (guests: `web_logins_guests_nov30`).
    Idempotent, so a boot cut short carries on where it stopped; the flag is
    written only when the pass ends."""
    from app.models import WebCredential

    title = "Sayt loginlari · barcha profillarga"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=WEB_LOGINS_BACKFILL_FLAG).first():
            return
        have = {k for (k,) in db.query(WebCredential.profile_key).all()}
        keys = [f"supervisor:{i}" for (i,) in
                db.query(Manager.id).filter(Manager.archived.is_(False)).order_by(Manager.id)]
        keys += [f"{r}:{i}" for (i, r) in
                 db.query(RoleProfile.id, RoleProfile.role)
                 .filter(RoleProfile.role.in_(("top-manager", "shift-manager", "leader", "idle-owner")),
                         RoleProfile.ended_on.is_(None))
                 .order_by(RoleProfile.id)]
        made, failed = _make_logins(db, keys, have)
        db.add(AppSetting(key=WEB_LOGINS_BACKFILL_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] web logins backfill: {made} made, {failed} not made, "
              f"{len(keys)} profiles looked at")
        _dm_report("ok" if not failed else "fail", title,
                   status=f"{made} ta profilga login yaratildi",
                   rows=[("👥", "Ko'rilgan profillar", len(keys)),
                         ("✅", "Login bor edi", len(keys) - made - failed),
                         ("➕", "Yangi login", made),
                         ("⚠️", "Yaratilmadi", failed)],
                   notes=[("ℹ️", "Parollar hech kimga yuborilmadi — profil sahifasida, «Parol» maydonida.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] web logins backfill failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


WEB_LOGINS_GUESTS_FLAG = "oneshot:web_logins_guests_nov30"


def web_logins_guests_nov30() -> None:
    """The 28 Nov backfill left GUEST profiles out, and a guest is a real
    person too (30 Nov: «Islom Alixo'jayev», guest:477, still could not get a
    login). Every guest profile without one gets it now — except a sign-up the
    bot is still waiting on (a PENDING guest role row): that is a request, not
    a person yet. No DM; the count goes to admins."""
    from app.models import WebCredential

    title = "Sayt loginlari · mehmon profillar"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=WEB_LOGINS_GUESTS_FLAG).first():
            return
        have = {k for (k,) in db.query(WebCredential.profile_key).all()}
        pending = {i for (i,) in db.query(TelegramUserRole.role_id).filter(
            TelegramUserRole.role == "guest", TelegramUserRole.status == "pending")}
        keys = [f"guest:{i}" for (i,) in db.query(RoleProfile.id)
                .filter(RoleProfile.role == "guest").order_by(RoleProfile.id) if i not in pending]
        made, failed = _make_logins(db, keys, have)
        db.add(AppSetting(key=WEB_LOGINS_GUESTS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] guest web logins: {made} made, {failed} not made, {len(keys)} looked at")
        _dm_report("ok" if not failed else "fail", title,
                   status=f"{made} ta mehmon profilga login yaratildi",
                   rows=[("👥", "Ko'rilgan profillar", len(keys)),
                         ("✅", "Login bor edi", len(keys) - made - failed),
                         ("➕", "Yangi login", made),
                         ("⚠️", "Yaratilmadi", failed),
                         ("⏳", "Kutilayotgan so'rovlar (o'tkazildi)", len(pending))],
                   notes=[("ℹ️", "Parollar hech kimga yuborilmadi — profil sahifasida, «Parol» maydonida.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] guest web logins failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 26 Nov: «Yordamchi» for top-managers ─────────────────────────────────────
# The operator, 2026-11-26, approving the voice orb: «Admin + top management».
# The assistant was admin-only; the Access tab's STORED matrix already names
# the page, so the new default alone would change nothing there — the role is
# added to it once, under a flag, exactly as ticking it on the Access tab
# would. Unticking it later sticks.
ASSISTANT_TOP_FLAG = "oneshot:assistant_top_managers_nov26"


def assistant_top_managers() -> None:
    from app.permissions import get_page_access, set_page_access

    title = "«Yordamchi» top menejerlarga ochildi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ASSISTANT_TOP_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("assistant", []))
        added = "top-manager" not in roles
        matrix["assistant"] = roles + (["top-manager"] if added else [])
        db.add(AppSetting(key=ASSISTANT_TOP_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the flag with the matrix
        print(f"[startup] assistant for top-managers: {'added' if added else 'already open'}")
        _dm_report("ok", title, status="Qo'shildi" if added else "Allaqachon ochiq edi")
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] assistant for top-managers failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 26 Nov: the voice orb speaks without a setup step ────────────────────────
# The speech row («Yordamchi — ovozli javob») shipped switched OFF, waiting for
# a person to pick its key on «AI kalitlari» — and the operator's first word on
# the orb was «it's not speaking. It's answering by writing». So the row takes
# the key the VOICE feature already runs on (the same Gemini account that
# turns their voice into text) and the speech model, once, under a flag — a
# row somebody already set, and a voice feature that is itself off, are left
# alone. Switching it off later on the tab sticks.
SPEECH_ON_FLAG = "oneshot:speech_on_voice_key_nov26"


def speech_on_voice_key() -> None:
    from app.models import AiFeature
    from app.services import ai_features

    title = "«Yordamchi» · ovozli javob"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=SPEECH_ON_FLAG).first():
            return
        voice = db.get(AiFeature, "voice")
        row = db.get(AiFeature, "speech")
        if row is None:
            row = AiFeature(feature="speech")
            db.add(row)
        model = ai_features.BY_ID["speech"].defaults["gemini"]
        took = bool(voice is not None and voice.key_ref and not row.key_ref)
        if took:
            row.key_ref, row.model = voice.key_ref, model
            row.updated_at = datetime.now(timezone.utc)
            row.updated_by = "took the voice feature's key"
        db.add(AppSetting(key=SPEECH_ON_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        ai_features.invalidate()
        print(f"[startup] speech on the voice key: {'on' if took else 'left as it was'}")
        _dm_report("ok", title,
                   status=("Yoqildi — ovozli xabar kalitida" if took
                           else "O'zgarmadi (allaqachon sozlangan yoki ovozli xabar kaliti yo'q)"),
                   rows=[("🔊", "Model", model)] if took else [])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] speech on the voice key failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 26 Nov: a draft left on an already-closed day, rejected by that day's closer (docs/data-fixes.md) ──
# The operator, 2026-11-26, once v4.671.0 made a close reject its day's drafts:
# «Yes, reject them» — the drafts closed days were ALREADY holding back.
# Production held one (read through the report door): #2350, Niyozov
# Izzatilla's transfer of Jo'rayev Diyorbek to Yogmirov Feruz on 25.11, a day
# he closed at 09:40 on 26.11 — it kept that day ⏳ on /zagruzka.
DRAFTS_ON_CLOSED_FLAG = "oneshot:reject_drafts_on_closed_days_nov26"
_DRAFTS_ON_CLOSED = (2350,)


def reject_drafts_on_closed_days() -> None:
    """Reject the pinned `_DRAFTS_ON_CLOSED` as a close does since v4.671.0
    (`staff_live._reject`): decided by whoever closed the day (`DayApproval`),
    with a «rejected» history row and a Jurnal row, the admins' cards retired.
    A document no longer a draft, or whose day was reopened since, is left
    alone and named in the report. Nobody else is messaged. Flag-guarded."""
    from app.models import DayApproval, LiveDocument
    from app.routers import staff_live
    from app.services import action_log

    title = "Yopilgan kundagi qoralama hujjatlar"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=DRAFTS_ON_CLOSED_FLAG).first():
            return
        docs = (db.query(LiveDocument).filter(LiveDocument.id.in_(_DRAFTS_ON_CLOSED))
                .order_by(LiveDocument.id).with_for_update(of=LiveDocument).all())
        done, left = [], []
        for doc in docs:
            appr = db.query(DayApproval).filter_by(manager_id=doc.manager_id, date=doc.day).first()
            label = f"#{doc.id} · {doc.supervisor_name or doc.manager_id} · {doc.day:%d.%m}"
            if doc.status != "draft" or appr is None:
                left.append(f"{label} ({doc.status if appr else 'kun ochiq'})")
                continue
            closer = {"sub": appr.approved_by_telegram_id or 0,
                      "full_name": appr.approved_by_name or "System"}
            staff_live._reject(doc, closer, db)
            done.append((doc, closer, label))
        db.add(AppSetting(key=DRAFTS_ON_CLOSED_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        for doc, closer, _label in done:
            log = staff_live._log_doc(doc, [("status", "draft", "rejected")])
            log["details"].append(("closed_by", closer["full_name"]))
            action_log.record_system("documents", "lab.live_document_rejected", db, **log)
            staff_live._retire("live_document", doc.id, "rejected", closer["full_name"])
        print(f"[startup] drafts on closed days: {len(done)} rejected, {len(left)} left {left}")
        _dm_report("ok", title,
                   status=f"{len(done)} ta rad etildi, {len(left)} ta qoldirildi",
                   rows=[("✖️", "Kunni yopgan rad etdi", [f"{lb} — {c['full_name']}" for _d, c, lb in done]),
                         ("✋", "O'zgargani uchun qoldirildi", left)])
    except Exception as exc:  # noqa: BLE001 — never block startup
        db.rollback()
        print(f"[startup] drafts on closed days skipped: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 27 Nov: Thursday's S2 days reopened until 21:00, their «System» rejections back to drafts (docs/data-fixes.md) ──
# The operator, Friday 2026-11-27, after the 19:00 automatic close rejected the
# documents second-shift brigadirs filed for 26.11 minutes before it: «On
# Fridays for 2nd shift units the day should be closed at 9PM … change their
# status to pending and resend the notification as brand new. also open their
# days until 9pm.» v4.690.0 moves the clock (`close_window.AUTO_AT_FRI_S2`);
# this takes back what the old 19:00 clock did to 26.11: every S2 unit-day the
# «System» closed is reopened WITHOUT the once-only marker (so 21:00 closes it
# again), and every document the «System» rejected there is a draft again with
# a fresh card and notice. A document a PERSON rejected is left alone.
# Called from `staff_live.auto_close_due` — the copy holding the jobs lock, so
# an old worker on the 19:00 clock can never re-close behind it — and a no-op
# from 21:00 on.
S2_REOPEN_NOV26_FLAG = "oneshot:reopen_s2_nov26_until_21"
_S2_REOPEN_DAY = date(2026, 11, 26)
_s2_reopen_failed = False


def reopen_s2_nov26() -> None:
    global _s2_reopen_failed
    from app.models import LiveDayClose, LiveDayNotice, LiveDocument
    from app.routers import staff_live
    from app.services import action_log, close_window, live_projection

    d = _S2_REOPEN_DAY
    until = close_window.auto_at(2, d)
    if datetime.now(until.tzinfo) >= until:
        return
    title = "26.11 · 2-smena kunlari 21:00 gacha ochildi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=S2_REOPEN_NOV26_FLAG).first():
            return
        s2 = [m for (m,) in db.query(Manager.id).filter(Manager.shift == 2)]
        closes = (db.query(LiveDayClose)
                  .filter(LiveDayClose.day == d, LiveDayClose.closed_by_name == "System",
                          LiveDayClose.manager_id.in_(s2))
                  .order_by(LiveDayClose.manager_id).all()) if s2 else []
        mids = [c.manager_id for c in closes]
        # documents before the day — the lock order of every decision on one
        docs = (db.query(LiveDocument)
                .filter(LiveDocument.manager_id.in_(mids), LiveDocument.day == d,
                        LiveDocument.status == "rejected", LiveDocument.approved_by_name == "System")
                .order_by(LiveDocument.id).with_for_update(of=LiveDocument).all()) if mids else []
        for doc in docs:
            doc.status = "draft"
            doc.approved_by_telegram_id = doc.approved_by_name = doc.approved_at = None
            staff_live._history(db, doc, "created", staff_live._SYSTEM, {"reopened": "rejected_at_close"})
        removed = {}
        for c in closes:
            db.delete(c)
            db.query(LiveDayNotice).filter_by(kind="auto_close", manager_id=c.manager_id, day=d).delete()
            removed[c.manager_id] = live_projection.unproject(db, c.manager_id, d)
        db.add(AppSetting(key=S2_REOPEN_NOV26_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        names = {m: staff_live._unit_name(db, m) or f"#{m}" for m in mids}
        for mid in mids:
            action_log.record_system("attendance", "lab.live_day_reopened", db, target_kind="day",
                                     target_id=f"{mid}:{d}", unit_id=mid, unit_name=names[mid], day=d,
                                     details=[("date", str(d)), ("closed_by", "System"),
                                              ("rows_removed", removed[mid])],
                                     changes=[("status", "closed", "open")],
                                     reason="Juma: 2-smena kuni 21:00 da yopiladi (one-shot 2026-11-27)")
            staff_live._notify(db, "live_day_reopened", {"reopener_name": "System", "date": d},
                               units=(mid,), supervisors=(mid,), actor=0,
                               subject=("live_day", f"{mid}:{d.isoformat()}"), ntype="warning")
        for doc in docs:
            action_log.record_system("documents", "lab.live_document_created", db,
                                     **staff_live._log_doc(doc, [("status", "rejected", "draft")]))
            staff_live._notify_doc(db, doc, "created", doc.created_by_telegram_id or 0)
        print(f"[startup] S2 26.11 reopened until 21:00: {len(mids)} days, {len(docs)} documents re-sent")
        _dm_report("ok", title,
                   status=f"{len(mids)} ta kun ochildi, {len(docs)} ta hujjat qayta yuborildi",
                   rows=[("🔓", "Ochilgan kunlar (21:00 da yana yopiladi)", [names[m] for m in mids]),
                         ("📄", "Qayta kutilmoqda", [f"#{x.id} · {x.supervisor_name or x.manager_id}"
                                                     for x in docs])])
    except Exception as exc:  # noqa: BLE001 — the next minute tries again
        db.rollback()
        print(f"[startup] S2 26.11 reopen failed: {exc}")
        if not _s2_reopen_failed:
            _s2_reopen_failed = True
            _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 7 Dec: Almaty's 6 Dec day reopened until 19:00 (docs/data-fixes.md) ──
# The operator, Monday 2026-12-07 13:30: «The Almaty plant's shift is from 5PM
# to 2AM … the auto closure should be at 7PM next shift. Like today is 7th Dec.
# Today on 7PM (19:00) last shift (day) should be closed.» `close_window.
# AUTO_AT_PLANT` moves the clock; the old one (shift 1, D+1 10:00) had already
# had its turn at 6 Dec this morning. So an Almaty unit-day of 6.12 the
# «System» closed is reopened like «Qayta ochish» (the close and its copy go, a
# Jurnal row, the `live_day_reopened` notice) WITHOUT its once-only
# `auto_close` marker, so 19:00 closes it again. Documents the 10:00 close
# settled stay as it left them. A day a person closed is left alone. Called
# from `staff_live.auto_close_due` — the copy holding the jobs lock, so an old
# worker on the 10:00 clock can never re-close behind it — and a no-op from
# 19:00 on.
ALMATY_REOPEN_DEC06_FLAG = "oneshot:reopen_almaty_dec06_until_19"
_ALMATY_REOPEN_DAY = date(2026, 12, 6)
_almaty_reopen_failed = False


def reopen_almaty_dec06() -> None:
    global _almaty_reopen_failed
    from app.models import LiveDayClose, LiveDayNotice
    from app.routers import staff_live
    from app.services import action_log, close_window, live_projection

    d = _ALMATY_REOPEN_DAY
    until = close_window.auto_at(1, d, "Almaty")
    if datetime.now(until.tzinfo) >= until:
        return
    title = "Almaty · 06.12 kuni 19:00 gacha ochildi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ALMATY_REOPEN_DEC06_FLAG).first():
            return
        units = list(close_window.plant_of(db))
        closes = (db.query(LiveDayClose)
                  .filter(LiveDayClose.day == d, LiveDayClose.closed_by_name == "System",
                          LiveDayClose.manager_id.in_(units))
                  .order_by(LiveDayClose.manager_id).all()) if units else []
        mids = [c.manager_id for c in closes]
        removed = {}
        for c in closes:
            db.delete(c)
            db.query(LiveDayNotice).filter_by(kind="auto_close", manager_id=c.manager_id, day=d).delete()
            removed[c.manager_id] = live_projection.unproject(db, c.manager_id, d)
        db.add(AppSetting(key=ALMATY_REOPEN_DEC06_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        names = {m: staff_live._unit_name(db, m) or f"#{m}" for m in mids}
        for mid in mids:
            action_log.record_system("attendance", "lab.live_day_reopened", db, target_kind="day",
                                     target_id=f"{mid}:{d}", unit_id=mid, unit_name=names[mid], day=d,
                                     details=[("date", str(d)), ("closed_by", "System"),
                                              ("rows_removed", removed[mid])],
                                     changes=[("status", "closed", "open")],
                                     reason="Almaty: kun ertasi 19:00 da yopiladi (one-shot 2026-12-07)")
            staff_live._notify(db, "live_day_reopened", {"reopener_name": "System", "date": d},
                               units=(mid,), supervisors=(mid,), actor=0,
                               subject=("live_day", f"{mid}:{d.isoformat()}"), ntype="warning")
        print(f"[startup] Almaty 06.12 reopened until 19:00: {len(mids)} days (units on the plant: {len(units)})")
        if mids:
            _dm_report("ok", title, status=f"{len(mids)} ta kun ochildi",
                       rows=[("🔓", "Ochilgan kunlar (bugun 19:00 da yana yopiladi)",
                              [names[m] for m in mids])])
        else:
            _dm_report("ok", title, status="ochiladigan kun yo'q",
                       notes=[("ℹ️", "06.12 ni tizim yopmagan (kimdir qo'lda yopgan, hech kim kelmagan "
                                     "yoki hali ochiq). Yangi soat: kun ertasi 19:00.")])
    except Exception as exc:  # noqa: BLE001 — the next minute tries again
        db.rollback()
        print(f"[startup] Almaty 06.12 reopen failed: {exc}")
        if not _almaty_reopen_failed:
            _almaty_reopen_failed = True
            _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 26 Nov: the Almaty plant's top-manager sees the Almaty plant only (docs/cells-and-org.md) ──
# The operator, 2026-11-26, having created the account of the Almaty plant's
# top-manager (Almaz Khusainov) and given it several screens: «All screens
# should show only the data of Almaty plant for this account». A top-manager
# whose profile names a plant is pinned to it from v4.675.0
# (`factory_scope.PLANT_BOUND_ROLES`, the «Zavod» picker on the profile page);
# this sets that one profile's plant ONCE. Found by name — exactly one
# top-manager profile must match, else nothing is written and the admins are
# told why. A plant already set (by an admin on the picker) is left alone.
ALMATY_TOP_MANAGER_FLAG = "oneshot:almaty_top_manager_plant_nov26"


def _fold_name(s: str) -> str:
    s = (s or "").lower()
    for a, b in (("х", "x"), ("kh", "x"), ("у", "u"), ("с", "s"), ("а", "a"), ("и", "i"),
                 ("н", "n"), ("о", "o"), ("в", "v"), ("л", "l"), ("м", "m"), ("з", "z")):
        s = s.replace(a, b)
    return s


def almaty_top_manager_plant() -> None:
    """Pin the Almaty top-manager profile to the Almaty plant. Flag-guarded."""
    from sqlalchemy import func
    from app.models import Factory, RoleProfile

    title = "Olmaota top-menejeri · faqat Olmaota zavodi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ALMATY_TOP_MANAGER_FLAG).first():
            return
        plant = (db.query(Factory).filter(func.lower(Factory.code) == "almaty").first())
        found = [p for p in db.query(RoleProfile).filter(RoleProfile.role == "top-manager").all()
                 if any("xusainov" in _fold_name(n) and "almaz" in _fold_name(n)
                        for n in (p.name, p.name_ru, p.name_en, p.name_uz_cyrl) if n)]
        db.add(AppSetting(key=ALMATY_TOP_MANAGER_FLAG, value=datetime.now(timezone.utc).isoformat()))
        if plant is None or len(found) != 1:
            db.commit()
            why = ("Olmaota zavodi topilmadi" if plant is None
                   else f"{len(found)} ta top-menejer profili mos keldi (1 ta kutilgan)")
            print(f"[startup] almaty top-manager plant: nothing written — {why}")
            _dm_report("warn", title, status="Hech narsa yozilmadi",
                       rows=[("⚠️", "Sabab", why),
                             ("👤", "Mos kelganlar", [p.name for p in found] or "—")],
                       notes=[("ℹ️", "Profil sahifasida «Zavod» → «Olmaota» qo'lda tanlanadi.")])
            return
        p = found[0]
        before = p.factory_id
        if before is None:
            p.factory_id = plant.id
        db.commit()
        print(f"[startup] almaty top-manager plant: {p.name} (#{p.id}) "
              f"{'pinned to' if before is None else 'already on factory ' + str(before) + ', not'} {plant.code}")
        _dm_report("ok", title,
                   status=(f"{p.name} — endi faqat Olmaota zavodini ko'radi" if before is None
                           else f"{p.name} — zavodi oldin tanlangan, o'zgartirilmadi"),
                   rows=[("👤", "Profil", f"{p.name} · top-menejer #{p.id}"),
                         ("🏭", "Zavod", plant.name_uz or plant.code)],
                   notes=[("ℹ️", "Qaytarish: profil sahifasi → «Zavod» → «Barcha zavodlar».")])
    except Exception as exc:  # noqa: BLE001 — never block startup
        db.rollback()
        print(f"[startup] almaty top-manager plant skipped: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 27 Nov: the voice orb gets a fast model of its own ───────────────────────
# The orb heard and answered on the VOICE feature's row, taken to be a fast
# one — and production's stopwatch (the first real numbers, 27 Nov) showed
# that row on Gemini Pro: 8.4 s of model time to write down a 7-second
# question, 4.6–8 s to answer it, the first sound 20 s after the speaker
# stopped. The orb's own row («orb») takes the voice feature's KEY — the same
# account — and the fast model, once, under a flag; the voice row is left
# exactly as its admin set it (chat voice messages keep their careful
# transcription). A row somebody already set, and a voice feature that is
# itself off, are left alone.
ORB_ON_FLAG = "oneshot:orb_on_voice_key_nov27"


def orb_on_voice_key() -> None:
    from app.models import AiFeature
    from app.services import ai_features

    title = "«Yordamchi» · ovozli yordamchi tez modelga o'tdi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ORB_ON_FLAG).first():
            return
        voice = db.get(AiFeature, "voice")
        row = db.get(AiFeature, "orb")
        if row is None:
            row = AiFeature(feature="orb")
            db.add(row)
        model = ai_features.BY_ID["orb"].defaults["gemini"]
        took = bool(voice is not None and voice.key_ref and not row.key_ref)
        if took:
            row.key_ref, row.model = voice.key_ref, model
            row.updated_at = datetime.now(timezone.utc)
            row.updated_by = "took the voice feature's key"
        db.add(AppSetting(key=ORB_ON_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        ai_features.invalidate()
        print(f"[startup] orb on the voice key: {'on' if took else 'left as it was'}")
        _dm_report("ok", title,
                   status=("Yoqildi — ovozli xabar kalitida" if took
                           else "O'zgarmadi (allaqachon sozlangan yoki ovozli xabar kaliti yo'q)"),
                   rows=[("⚡", "Model", model)] if took else [])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] orb on the voice key failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── Tasker: each department's cells, stored (2026-11-27) ──────────────────────
TASKER_CELLS_SEED_FLAG = "oneshot:tasker_cells_seed_nov27"


def tasker_cells_seed() -> None:
    """Store the first Tasker department → cells map ONCE (the operator, 27 Nov:
    «Yes, store it»): the 123 cells that owe task 4, each under one department
    (`services/tasker_cells_seed.py`). A map somebody already saved is left alone."""
    import json
    from app.models import Cell
    from app.services import tasker
    from app.services.tasker_cells_seed import SEED

    title = "Tasker · bo'limlar va yacheykalar saqlandi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=TASKER_CELLS_SEED_FLAG).first():
            return
        db.add(AppSetting(key=TASKER_CELLS_SEED_FLAG, value=datetime.now(timezone.utc).isoformat()))
        if tasker.cells_map(db):
            db.commit()
            print("[startup] tasker cells seed: a map is already stored — left alone")
            return
        live = dict(db.query(Cell.verifix_code, Cell.id).filter(Cell.archived_at.is_(None)).all())
        out, missing = {}, []
        for bid, name, codes in SEED:
            ids = sorted(live[c] for c in codes if c in live)
            missing += [c for c in codes if c not in live]
            if ids:
                out[bid] = {"name": name, "cells": ids}
        db.add(AppSetting(key=tasker.K_CELLS, value=json.dumps(out, ensure_ascii=False)))
        db.commit()
        n = sum(len(d["cells"]) for d in out.values())
        print(f"[startup] tasker cells seed: {len(out)} departments, {n} cells; missing {missing or 'none'}")
        _dm_report("ok", title, status=f"{len(out)} ta bo'lim, {n} ta yacheyka",
                   rows=[("🔎", "Topilmagan yacheykalar", missing or ["yo'q"])],
                   notes=[("ℹ️", "Tahrirlash: «Tasker» kartasi → «Bo'limlar va yacheykalar» → ⋮. "
                                 "Bu ro'yxatdan hali hech narsa hisoblanmaydi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] tasker cells seed failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# 28 Nov 2026: the operator — «if the data in the file is showing today put it
# today, doesn't matter what» (Торт Барби: the 28.11 file's order 1848517 is due
# 27.11 in SAP, so its 108 showed on no day). `pp_calc.OWN_DAY_FROM` makes every
# day from 27.11 read its own file; this re-states 27.11 and 28.11 ONCE from the
# files already stored, for every unit an upload reaches, so nobody has to upload
# them again. Snapshot only — the «SAP reja» / «SAP fakt» columns; nothing typed
# is touched (`TYPED_ONLY_FROM`). A new flag for a second run.
OWN_DAY_REFILL_FLAG = "oneshot:own_day_refill_nov27_28"


TASKER_CELLS_4323_FLAG = "oneshot:tasker_cells_add_4323_dec02"
# «Оформление Тортов 1.23»'s Tasker branch_id (services/tasker_cells_seed.py).
TASKER_TORTOV_BRANCH = "cf798d75-9538-46c9-9dd2-d81aad81dc8d"


def tasker_cells_add_4323() -> None:
    """2 Dec (the operator: «Add 4323 to Оформление Тортов 1.23»): Butabekov
    Aleksey's night cell joins its department on the map, before shift 2's
    task-4 switch at 16:30 on 3 Dec (left out of the 27 Nov seed — no leader
    then). Through `tasker.set_cells`, so a cell another department already
    holds is refused, never moved. Once."""
    from app.models import Cell
    from app.services import action_log, tasker

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=TASKER_CELLS_4323_FLAG).first():
            return
        cid = (db.query(Cell.id).filter(Cell.verifix_code == "4323",
                                        Cell.archived_at.is_(None)).scalar())
        cur = tasker.cells_map(db).get(TASKER_TORTOV_BRANCH) or {}
        name = cur.get("name") or "Оформление Тортов 1.23"
        old = list(cur.get("cells") or [])
        if cid is None:
            note = "4323 not found among live cells — nothing added"
        elif cid in old:
            note = "4323 already in the department"
        else:
            try:
                tasker.set_cells(db, TASKER_TORTOV_BRANCH, name, old + [cid])
                codes = tasker.cell_codes(db)
                fmt = lambda ids: ", ".join(sorted(codes.get(i, f"#{i}") for i in ids))  # noqa: E731
                action_log.record_system(
                    "config", "config.tasker_cells_set", db=db,
                    target_kind="setting", target_id=f"tasker:{TASKER_TORTOV_BRANCH}",
                    target_name=name, changes=[("cells", fmt(old), fmt(old + [cid]))])
                note = "4323 added"
            except ValueError as exc:
                db.rollback()
                note = f"4323 refused: {exc}"
        db.add(AppSetting(key=TASKER_CELLS_4323_FLAG, value=note[:200]))
        db.commit()
        print(f"[startup] tasker cells: {note}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] tasker cells 4323 not added: {exc}")
    finally:
        db.close()


TASKER_CELLS_REST_FLAG = "oneshot:tasker_cells_add_rest_dec02"
# The cells the operator's two workbooks place in a department but the 27 Nov
# seed left out (no leader owing task 4 then) — Tasker's own spelling of each
# department; its branch_id is read off the stored map, else Tasker's list.
TASKER_CELLS_REST = (
    ("Оформление Тортов 1.23", ("4314",)),
    ("Сдоба Отдел", ("8218", "9413", "9429")),
    ("Спец Заказ A1261", ("2611", "2612")),
    ("Келес - Холодный цех", ("0612", "1611", "1612", "1621", "1622", "8219")),
    ("Заготовка торт 1.21", ("4111", "4114")),
    ("Заготовка Пирожных 1.24", ("4421", "4423")),
    ("Цех приготовления кремов 1.22", ("4124",)),
    ("Медовый Корж А2723", ("7221",)),
    ("Марьям цех А1464", ("4611",)),
)


def tasker_cells_add_rest() -> None:
    """2 Dec (the operator: «Add the other … cells too»): the rest of the
    workbooks' cells join their departments on the Tasker map, each department
    through `tasker.set_cells` (a cell another department holds is refused,
    never moved). Once; the flag's value says what each department got."""
    from app.models import Cell
    from app.services import action_log, tasker

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=TASKER_CELLS_REST_FLAG).first():
            return
        ids = {code: cid for code, cid in db.query(Cell.verifix_code, Cell.id)
               .filter(Cell.archived_at.is_(None)).all()}
        fold = lambda n: tasker.clean(n).casefold()  # noqa: E731
        live = None
        notes = []
        for name, want in TASKER_CELLS_REST:
            cur = tasker.cells_map(db)
            bid = next((b for b, d in cur.items() if fold(d.get("name")) == fold(name)), None)
            if bid is None:
                if live is None:
                    try:
                        cfg = tasker.config(db)
                        with tasker.client(cfg) as c:
                            live = {fold(d.get("branch_name")): str(d.get("branch_id") or "")
                                    for d in tasker._items(tasker.call(c, "/departments"))}
                    except Exception as exc:          # noqa: BLE001
                        live = {}
                        notes.append(f"Tasker list unread: {str(exc)[:60]}")
                bid = live.get(fold(name)) or None
            if not bid:
                notes.append(f"{name}: department not found")
                continue
            old = list((cur.get(bid) or {}).get("cells") or [])
            add = [ids[c] for c in want if c in ids and ids[c] not in old]
            gone = [c for c in want if c not in ids]
            if not add:
                notes.append(f"{name}: nothing to add" + (f" (not live: {', '.join(gone)})" if gone else ""))
                continue
            try:
                tasker.set_cells(db, bid, name, old + add)
            except ValueError as exc:
                db.rollback()
                notes.append(f"{name}: refused — {exc}")
                continue
            codes = tasker.cell_codes(db)
            fmt = lambda xs: ", ".join(sorted(codes.get(i, f"#{i}") for i in xs))  # noqa: E731
            action_log.record_system(
                "config", "config.tasker_cells_set", db=db,
                target_kind="setting", target_id=f"tasker:{bid}", target_name=name,
                changes=[("cells", fmt(old), fmt(old + add))])
            notes.append(f"{name}: +{fmt(add)}" + (f" (not live: {', '.join(gone)})" if gone else ""))
        db.add(AppSetting(key=TASKER_CELLS_REST_FLAG, value=" · ".join(notes)))
        db.commit()
        print(f"[startup] tasker cells: {' · '.join(notes)}")
    except Exception as exc:  # pragma: no cover — never block startup
        db.rollback()
        print(f"[startup] tasker cells (the rest) not added: {exc}")
    finally:
        db.close()


def own_day_refill_nov27_28() -> None:
    from app.routers.production import (_autofill_manager_ids, _ingest_for_manager,
                                        _stored_slices)
    from app.services import action_log

    title = "SAP reja: 27 va 28.11 fayl kuni bo'yicha qayta yozildi"
    days = [date(2026, 11, 27), date(2026, 11, 28)]
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": OWN_DAY_REFILL_FLAG})
        if db.query(AppSetting).filter_by(key=OWN_DAY_REFILL_FLAG).first():
            db.rollback()
            return
        targets = sorted(_autofill_manager_ids(db))
        rows = []
        for day in days:
            faza_ops, order_sku, order_deliv = _stored_slices(db, day)
            if not faza_ops:
                rows.append(("📄", str(day), "saqlangan faza yo'q — tegilmadi"))
                continue
            n = 0
            for mid in targets:
                n += _ingest_for_manager(db, mid, day, "both", faza_ops=faza_ops,
                                         order_sku=order_sku, order_deliv=order_deliv)
            rows.append(("📄", str(day), f"{len(faza_ops)} operatsiya · {len(targets)} brigadir · {n} qator"))
            action_log.record_system(
                "shopfloor", "production.phase_uploaded", db=db, target_kind="batch",
                target_id=f"pp:{day}", day=day,
                details=[("date", str(day)), ("rows", n), ("count", len(targets))],
                reason="Fayl kuni qoidasi (one-shot 2026-11-28)")
            print(f"[startup] own-day refill {day}: {len(faza_ops)} ops, {len(targets)} units, {n} rows")
        db.add(AppSetting(key=OWN_DAY_REFILL_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP ustunlari; qo'lda kiritilganlar o'zgarmadi", rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] own-day refill failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── 30 Nov: «Liderlar KPI» opened to every production role ──────────────────
# The operator, 2026-11-30: «open Leaders KPI page for everyone starting from
# November» — leaders see only their own results («Mening KPI»), brigadirs
# their unit, the managers every cell (`services/leaders_kpi.viewer`). The four
# roles get the page in the STORED access matrix, as ticking them on the org
# chart's «Ilovalar» would (a new default alone would not reach a saved
# matrix). Once, under a flag: an untick later sticks.
LEADERS_KPI_OPEN_FLAG = "oneshot:leaders_kpi_open_nov30"
LEADERS_KPI_OPEN_ROLES = ("top-manager", "shift-manager", "supervisor", "leader")


def leaders_kpi_open() -> None:
    from app.permissions import get_page_access, set_page_access

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=LEADERS_KPI_OPEN_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("leaders-kpi", []))
        added = [r for r in LEADERS_KPI_OPEN_ROLES if r not in roles]
        matrix["leaders-kpi"] = roles + added
        db.add(AppSetting(key=LEADERS_KPI_OPEN_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the flag with the matrix
        print(f"[startup] leaders-kpi opened: + {added or 'nothing (already open)'}")
        from app.telegram_bot import _ROLE_LABELS
        _dm_report("ok", "«Liderlar KPI» hamma uchun ochildi",
                   status="Liderlar — o'z natijasi, brigadirlar — o'z bo'linmasi, menejerlar — hammasi",
                   rows=[("➕", "Qo'shildi", [_ROLE_LABELS["uz"].get(r, r) for r in added]
                                              or "allaqachon ochiq edi")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] leaders-kpi open failed: {exc}")
        _dm_report("fail", "«Liderlar KPI» ochilmadi", error=exc)
    finally:
        db.close()


# ── 8 Dec: «Tasker natijalari» opened to every production role ─────────────
# The operator, 2026-12-08: «Open this page for everyone on their scope.
# Leaders only their department and shift. Supervisors only their departments
# and their shift. Shift, top managers everyone.» The cut is the router's
# (`routers/tasker_results._own`); this puts the four roles in the STORED
# access matrix, as `leaders_kpi_open` did. Once, under a flag.
TASKER_RESULTS_OPEN_FLAG = "oneshot:tasker_results_open_dec8"


def tasker_results_open() -> None:
    from app.permissions import get_page_access, set_page_access

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=TASKER_RESULTS_OPEN_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("tasker-results", []))
        added = [r for r in LEADERS_KPI_OPEN_ROLES if r not in roles]
        matrix["tasker-results"] = roles + added
        db.add(AppSetting(key=TASKER_RESULTS_OPEN_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the flag with the matrix
        print(f"[startup] tasker-results opened: + {added or 'nothing (already open)'}")
        from app.telegram_bot import _ROLE_LABELS
        _dm_report("ok", "«Tasker natijalari» hamma uchun ochildi",
                   status="Liderlar — o'z bo'limi va smenasi, brigadirlar — o'z bo'limlari va smenasi, menejerlar — hammasi",
                   rows=[("➕", "Qo'shildi", [_ROLE_LABELS["uz"].get(r, r) for r in added]
                                              or "allaqachon ochiq edi")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] tasker-results open failed: {exc}")
        _dm_report("fail", "«Tasker natijalari» ochilmadi", error=exc)
    finally:
        db.close()


# ── A technologist's guest profile for «Jarimalar» (the operator, 2026-11-30) ─
# «Make a guest profile for XASANOV ABBOSBEK ORIF O'G'LI and set the
# permissions only for Tech Audits». A guest opens nothing by its role; the one
# grant `audits.fines` opens «Auditlar» (a capability implies its page) on the
# technical kind only and lands on «Jarimalar» (routers/audits._rights — a
# fines writer who is no page admin). He claims it by name at the bot's /login,
# or signs in with the login made with it (on its profile page). Once, under a
# flag; a guest of that name already there is reused, never doubled.
GUEST_XASANOV_FLAG = "oneshot:guest_xasanov_tech_audit_nov30"
GUEST_XASANOV_NAME = "Xasanov Abbosbek Orif o'g'li"


def guest_xasanov_tech_audit() -> None:
    from app import capabilities, web_auth
    from app.identity import profile_key
    from app.services.people import fold_name

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=GUEST_XASANOV_FLAG).first():
            return
        want = fold_name(GUEST_XASANOV_NAME)
        p = next((g for g in db.query(RoleProfile).filter(RoleProfile.role == "guest").order_by(RoleProfile.id)
                  if fold_name(g.name) == want), None)
        made = p is None
        if made:
            p = RoleProfile(role="guest", name=GUEST_XASANOV_NAME)
            db.add(p)
            db.flush()
            web_auth.ensure_login(db, profile_key("guest", p.id))
        key = profile_key("guest", p.id)
        capabilities.apply_profile_perms(db, [key], grants={capabilities.CAP_AUDIT_FINES: "all"},
                                         actor_name="system (one-shot 2026-11-30)", commit=False)
        db.add(AppSetting(key=GUEST_XASANOV_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] guest {key} {'made' if made else 'found'}: audits.fines granted")
        _dm_report("ok", "Texnolog uchun mehmon profili",
                   status=f"{p.name} · {'yaratildi' if made else 'avvaldan bor edi'}",
                   rows=[("🔑", "Ruxsat", ["Auditlar — Jarimalar (faqat texnik audit)"])],
                   notes=[("ℹ️", "U botdagi /login orqali ismini topib profilni oladi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] guest xasanov failed: {exc}")
        _dm_report("fail", "Texnolog uchun mehmon profili yaratilmadi", error=exc)
    finally:
        db.close()


# ── A guest who sees only «Yacheykalar» (the operator, 2026-12-01) ──────────
# «Create a guest profile for ERKINOV ANVARJON ALISHER O'G'LI and give his
# access for only the list of cells, the whole cells page. And block anything
# else.» `page.view.cells` at «all» reads the whole register (a guest is never
# narrowed — profiles._cells_viewer_unit) and writes nothing; every other page
# the GUEST ROLE opens today (education by default) is denied on the profile.
# Same shape as guest_xasanov_tech_audit: once, under a flag, a guest of that
# name already there is reused.
GUEST_ERKINOV_FLAG = "oneshot:guest_erkinov_cells_dec01"
GUEST_ERKINOV_NAME = "Erkinov Anvarjon Alisher o'g'li"


def _guest_named(db, name: str) -> "RoleProfile | None":
    from app.services.people import fold_name
    want = fold_name(name)
    return next((g for g in db.query(RoleProfile).filter(RoleProfile.role == "guest").order_by(RoleProfile.id)
                 if fold_name(g.name) == want), None)


def _cells_only_guest(db, name: str) -> tuple[RoleProfile, bool, list[str]]:
    """A guest of `name` (reused when one is there) with a login, opening
    «Yacheykalar» whole and read-only and denied every other page the guest
    role opens today. Caller commits. → (profile, made, the denied pages)."""
    from app import capabilities, web_auth
    from app.identity import profile_key
    from app.permissions import get_page_access

    p = _guest_named(db, name)
    made = p is None
    if made:
        p = RoleProfile(role="guest", name=name)
        db.add(p)
        db.flush()
    key = profile_key("guest", p.id)
    web_auth.ensure_login(db, key)              # a no-op where the profile has one
    closed = sorted(pg for pg, roles in get_page_access(db).items() if "guest" in roles and pg != "cells")
    capabilities.apply_profile_perms(db, [key], grants={capabilities.page_cap("cells"): "all"},
                                     denies=[capabilities.page_cap(pg) for pg in closed],
                                     actor_name="system (one-shot 2026-12-01)", commit=False)
    return p, made, closed


def guest_erkinov_cells() -> None:
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=GUEST_ERKINOV_FLAG).first():
            return
        p, made, closed = _cells_only_guest(db, GUEST_ERKINOV_NAME)
        db.add(AppSetting(key=GUEST_ERKINOV_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] guest:{p.id} {'made' if made else 'found'}: cells granted, denied {closed}")
        _dm_report("ok", "Yacheykalar uchun mehmon profili",
                   status=f"{p.name} · {'yaratildi' if made else 'avvaldan bor edi'}",
                   rows=[("🔑", "Ruxsat", ["Yacheykalar — butun ro'yxat, faqat ko'rish"]),
                         ("⛔", "Yopildi", closed or ["—"])],
                   notes=[("ℹ️", "U botdagi /login orqali ismini topib profilni oladi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] guest erkinov failed: {exc}")
        _dm_report("fail", "Yacheykalar uchun mehmon profili yaratilmadi", error=exc)
    finally:
        db.close()


# ── Four more «Yacheykalar»-only guests, tied to Verifix (the operator, 2026-12-01) ─
# «Open the same pages block the same pages for» KOLMIKOVA YEKATERINA PETROVNA,
# LISENKO SELENALAYLO DMITRIYQIZI, ABDUKADIROVA NOZIMA YADGAROVNA, SHMELEV
# DMITRIY RUSLANOVICH — «they don't exist yet, open guest profiles for them»,
# «synch them with verifix, then send me the credentials on the Bot». Each is
# made as Erkinov's was (`_cells_only_guest`), then tied to its Verifix person
# only where the name alone settles it — the tie run's rule for a non-leader
# (the full name, or surname + first name, ONE working person) — through
# `tie_by_hand`, as if named on the profile page; anything else is left for the
# profile page and said so. Erkinov is tied the same way. ONE DM, to Burkhon
# alone, carries every login (Erkinov's too); a password is never printed.
GUESTS_CELLS_FLAG = "oneshot:guests_cells_verifix_dec01"
GUESTS_CELLS_NAMES = ("Kolmikova Yekaterina Petrovna", "Lisenko Selenalaylo Dmitriyqizi",
                      "Abdukadirova Nozima Yadgarovna", "Shmelev Dmitriy Ruslanovich")


def guests_cells_dec01() -> None:
    import html
    from app import web_auth
    from app.identity import profile_key
    from app.models import WebCredential
    from app.services import verifix_org, verifix_sync

    title = "Yacheykalar uchun mehmon profillari"
    by = "system (one-shot 2026-12-01)"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=GUESTS_CELLS_FLAG).first():
            return
        made = [_cells_only_guest(db, n) for n in GUESTS_CELLS_NAMES]
        db.add(AppSetting(key=GUESTS_CELLS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        people = [p for p, _, _ in made]
        erk = _guest_named(db, GUEST_ERKINOV_NAME)
        if erk is not None:
            people.append(erk)
        closed = made[0][2]
        print(f"[startup] guests {[p.id for p in people]}: cells granted, denied {closed}")

        # Verifix — its own transaction, so a refusal there never loses the profiles.
        vfx: dict[int, str] = {}
        try:
            org, at = verifix_org.stored(db)
            ctx = verifix_sync.Ctx(db, org, at) if org else None
            for p in people:
                if p.vfx_employee_id:
                    vfx[p.id] = "avvaldan bog'langan"
                    continue
                if ctx is None:
                    vfx[p.id] = "Verifix hali o'qilmagan"
                    continue
                m = verifix_org.match(verifix_sync._name_tokens(p.name), set(), set(),
                                      ctx.working, ctx.gone, ctx.working_rows)
                e = m.get("emp")
                if not (e and m.get("how") in ("full", "two")):
                    vfx[p.id] = {"ambiguous": "bir nechta odam mos keldi",
                                 "namesake": "adashi bor"}.get(m.get("reason"), "aniq topilmadi")
                    continue
                try:
                    verifix_sync.tie_by_hand(db, "profile", p.id, e["id"], by=by)
                    vfx[p.id] = "✅ " + " · ".join(x for x in (e.get("name"), e.get("job")) if x)
                except verifix_sync.Refused as r:
                    vfx[p.id] = f"bog'lanmadi: {r.message}"
            db.commit()
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            print(f"[startup] guests verifix tie failed: {exc}")
            vfx = {p.id: "xato — profil sahifasida bog'lang" for p in people}

        url = settings.webapp_url or "https://production.safiacorporate.uz"
        lines = [f"🔑 <b>{title}</b>", "Faqat «Yacheykalar» (ko'rish) ochiq, qolgani yopiq.",
                 f"Kirish: {html.escape(url)}", ""]
        for p in people:
            cred = db.query(WebCredential).filter_by(profile_key=profile_key("guest", p.id)).first()
            pw = web_auth.open_password(cred.password_enc) if cred else None
            if cred is not None and pw is None:     # no readable copy: a fresh one, so the DM is true
                pw = web_auth.generate_password()
                web_auth.set_password(cred, pw)
                db.commit()
            lines += [f"👤 <b>{html.escape(p.name)}</b>",
                      (f"Login: <code>{html.escape(cred.username)}</code>\n"
                       f"Parol: <code>{html.escape(pw)}</code>") if cred else "Login yo'q",
                      f"Verifix: {html.escape(vfx.get(p.id, '—'))}", ""]
        from app.telegram_bot import bot
        bot.send_message(REPORT_CHAT_BURKHON, "\n".join(lines), parse_mode="HTML")
        print(f"[startup] guests credentials DM'd to the operator ({len(people)} profiles)")
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] guests cells failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── 18 Dec: a guest for Ibaydullayev Kamronbek, Erkinov's permissions copied ─
# The operator: «Create a guest profile for him [IBAYDULLAYEV KAMRONBEK
# ABRORBEK O'G'LI], copy 'Erkinov Anvarjon Alisher ughli's permissions
# one-by-one. And at the end share me credentials … Make both login and
# password copyable, and hide the password with spoiler. Include the website
# link. I'll share the credentials with him.»
# - The guest is made as the Profiles tab makes one, or the ONE live guest
#   already bearing the name is reused (two → nothing changes, said so).
# - The copy is «Shaxsiy vakolatlar»'s «Nusxalash» (`/admin/capabilities/copy`):
#   an exact MIRROR of Erkinov's POSITION read fresh — every grant at its
#   scope, every block, anything the target holds beyond them cleared — plus
#   his special roles (with their end day), his «API» endpoints and his plant /
#   shift lock. Both are guests, so the role opens the same pages for both.
#   Grants on Erkinov's Telegram ACCOUNT are his login's own (a password
#   session never wields them, docs/web-clients.md): named in the report, not
#   copied. An empty source is never mirrored — it would strip the target.
# - The password: generated here, set, and delivered ONCE — to Burkhon alone,
#   in a card made to be forwarded: the site, the login as tap-to-copy code,
#   the password under a spoiler (Telegram refuses code inside a spoiler, so it
#   is copied by its own «copy» button, as the login is). No readable copy is
#   kept (docs/web-clients.md, 7 Dec). The flag is set only once the card went
#   out: a failed send leaves it unset, and the next start makes a fresh
#   password and sends again — a password delivered nowhere is never kept.
IBAYDULLAYEV_FLAG = "oneshot:guest_ibaydullayev_like_erkinov_dec18"
IBAYDULLAYEV_NAME = "Ibaydullayev Kamronbek Abrorbek o'g'li"
SITE_URL = "https://production.safiacorporate.uz"


def _named_profiles(db, first: str, second: str, guests_only: bool = False) -> list:
    """Live profiles (units as role «supervisor» unless `guests_only`) whose
    name — in any of its spellings — has a word starting `first` and a word
    starting `second`."""
    from types import SimpleNamespace

    from app.services.people import fold_name

    def named(*names):
        ts = {t for n in names if n for t in fold_name(n).split()}
        return any(t.startswith(first) for t in ts) and any(t.startswith(second) for t in ts)

    q = db.query(RoleProfile).filter(RoleProfile.ended_on.is_(None))
    if guests_only:
        q = q.filter(RoleProfile.role == "guest")
    pool = [p for p in q.order_by(RoleProfile.id).all()
            if named(p.name, p.name_uz_cyrl, p.name_ru, p.name_en)]
    if not guests_only:
        pool = [SimpleNamespace(name=m.name, role="supervisor", id=m.id)
                for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                if named(m.name)] + pool
    return pool


def _send_login_card(chat_id: int, name: str, username: str, password: str) -> None:
    """The forward-ready credentials card: site, login (tap-to-copy), password
    under a spoiler, and «copy» buttons for both. Raises when it cannot be
    delivered at all — the caller then keeps nothing as sent."""
    import html

    from telebot import types

    from app.telegram_bot import bot

    url = (settings.webapp_url or "").rstrip("/")
    if not url.startswith("https://") or "localhost" in url:
        url = SITE_URL
    e = lambda v: html.escape(str(v), quote=False)   # noqa: E731
    text_ = "\n".join([
        "🔐 <b>Sayt uchun login</b>",
        f"👤 {e(name)}",
        "",
        f"🌐 Sayt: {e(url)}",
        f"🪪 Login: <code>{e(username)}</code>",
        f"🔑 Parol: <tg-spoiler>{e(password)}</tg-spoiler>",
        "",
        "<i>Parolni ko'rish uchun ustiga bosing. Nusxalash — pastdagi tugmalar.\n"
        "Yangi parol kerak bo'lsa — «Profil» → «Yangi parol yaratish».</i>",
    ])
    kb = types.InlineKeyboardMarkup()
    kb.row(types.InlineKeyboardButton("📋 Login", copy_text=types.CopyTextButton(username)),
           types.InlineKeyboardButton("📋 Parol", copy_text=types.CopyTextButton(password)))
    kb.row(types.InlineKeyboardButton("🌐 Saytni ochish", url=url))
    try:
        bot.send_message(chat_id, text_, parse_mode="HTML", reply_markup=kb)
    except Exception as exc:  # noqa: BLE001 — a refused button never loses the card
        print(f"[startup] login card with buttons refused ({exc}); sending without them")
        bot.send_message(chat_id, text_, parse_mode="HTML")


def guest_ibaydullayev_like_erkinov() -> None:
    from app import capabilities, web_auth
    from app.identity import profile_holders, profile_key
    from app.models import (ApiAccess, SpecialRole, SpecialRoleMember, UserCapability,
                            WebCredential)
    from app.services import api_tokens

    title = "Ibaydullayev Kamronbek · mehmon profili, Erkinov Anvarjonning vakolatlari bilan"
    by = "system (one-shot 2026-12-18)"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=IBAYDULLAYEV_FLAG).first():
            return

        # ── the source: Erkinov's ONE live profile (a guest preferred) ──
        pool = _named_profiles(db, "erkinov", "anvar")
        src = next((g for g in (pool, [p for p in pool if p.role == "guest"]) if len(g) == 1), [None])[0]
        src_key = profile_key(src.role, src.id) if src is not None else None
        source = capabilities.perms_for_profile(db, src_key) if src_key else {}
        targets = _named_profiles(db, "ibaydullayev", "kamron", guests_only=True)
        if src is None or not source or len(targets) > 1:
            # an empty source is never mirrored: it would strip the target bare
            print(f"[startup] Ibaydullayev like Erkinov: {len(pool)} Erkinov profiles, "
                  f"{len(source)} entries, {len(targets)} Ibaydullayev guests — nothing changed")
            _dm_report("warn", title + " — yaratilmadi",
                       rows=[("🔎", "«Erkinov Anvarjon» nomli profillar",
                              [f"{p.name} · {p.role}:{p.id}" for p in pool] or "mos kelmadi"),
                             ("📋", "Uning shaxsiy vakolatlari", f"{len(source)} ta"),
                             ("🔎", "«Ibaydullayev Kamronbek» nomli mehmonlar",
                              [f"{p.name} · guest:{p.id}" for p in targets] or "yo'q")],
                       notes=[("👉", "«Profillar»da mehmon yarating, «Shaxsiy vakolatlar»da Erkinovni "
                                    "tanlab «Nusxalash» bilan bering.")],
                       open=_REPORT_PERMS)
            return

        # ── the target: the one live guest of that name, or a new one ──
        made = not targets
        prof = targets[0] if targets else RoleProfile(role="guest", name=IBAYDULLAYEV_NAME)
        if made:
            db.add(prof)
            db.flush()
        key = profile_key("guest", prof.id)
        src_row = db.get(RoleProfile, src.id) if src.role != "supervisor" else None
        if src_row is not None:
            prof.factory_id, prof.shift = src_row.factory_id, src_row.shift

        # ── the mirror: grants at their scopes, blocks, the target's extras cleared ──
        grants = {cap: v["scope"] for cap, v in source.items() if v["mode"] == "grant"}
        denies = sorted(cap for cap, v in source.items() if v["mode"] == "deny")
        extra = sorted(set(capabilities.perms_for_profile(db, key)) - set(source))
        capabilities.apply_profile_perms(db, [key], grants=grants, denies=denies, revokes=extra,
                                         actor_name=by, commit=False)

        # special roles, each with its end day; the target's others dropped
        src_roles = {m.role_id: m.until for m in db.query(SpecialRoleMember).filter_by(profile_key=src_key)}
        for m in db.query(SpecialRoleMember).filter_by(profile_key=key).all():
            if m.role_id not in src_roles:
                db.delete(m)
            else:
                m.until = src_roles.pop(m.role_id)
        for role_id, until in src_roles.items():
            db.add(SpecialRoleMember(role_id=role_id, profile_key=key, until=until, granted_by=by))
        role_names = [n for (n,) in db.query(SpecialRole.name).join(
            SpecialRoleMember, SpecialRoleMember.role_id == SpecialRole.id).filter(
            SpecialRoleMember.profile_key == src_key).order_by(SpecialRole.name)]

        # the «API» endpoints «Profillar» gives the source
        api_src, api_dst = db.get(ApiAccess, src_key), db.get(ApiAccess, key)
        if api_src is not None:
            if api_dst is None:
                db.add(ApiAccess(profile_key=key, tabs=list(api_src.tabs or []),
                                 endpoints=list(api_src.endpoints) if api_src.endpoints is not None else None,
                                 granted_by=by))
            else:
                api_dst.tabs = list(api_src.tabs or [])
                api_dst.endpoints = list(api_src.endpoints) if api_src.endpoints is not None else None
                api_dst.granted_by = by
        elif api_dst is not None:
            db.delete(api_dst)

        # ── the login, with a password made here and delivered once ──
        had_login = db.query(WebCredential).filter_by(profile_key=key).first() is not None
        web_auth.ensure_login(db, key)
        cred = db.query(WebCredential).filter_by(profile_key=key).first()
        if cred is None:
            raise RuntimeError(f"no login could be made for {key}")
        password = web_auth.generate_password()
        web_auth.set_password(cred, password)
        cred.enabled = True
        if had_login:                       # a reused guest: its old sign-ins end
            cred.token_version = web_auth.new_token_version()
        db.commit()
        api_tokens.forget_access()

        _send_login_card(REPORT_CHAT_BURKHON, prof.name, cred.username, password)
        db.add(AppSetting(key=IBAYDULLAYEV_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()

        closed = sorted(capabilities.denied_pages_for_profile(db, key))
        src_tids = profile_holders(db, src_key)
        acct = sorted({c for (c,) in db.query(UserCapability.capability).filter(
            UserCapability.telegram_id.in_(src_tids))}) if src_tids else []
        print(f"[startup] Ibaydullayev like Erkinov: {key} {'made' if made else 'found'} ← {src_key}: "
              f"{sorted(grants.items())}, denied {denies}, cleared {extra or '—'}, "
              f"special roles {role_names or '—'}, login {cred.username} (card sent to the operator)")
        _dm_report("ok", title,
                   status="Profil tayyor, vakolatlar nusxalandi, login sizga yuborildi",
                   rows=[("🪪", "Profil", _report_who(prof) + (" · yangi" if made else " · avvaldan bor edi")),
                         ("👤", "Namuna", _report_who(src)),
                         ("📦", "Berilgan vakolatlar", [f"{c} · {s}" for c, s in sorted(grants.items())]),
                         ("🚫", "Yopilgan sahifalar", closed),
                         ("🧹", "Olib tashlangan (Erkinovda yo'q)", extra),
                         ("🏷", "Maxsus rollar", role_names),
                         ("🔌", "API", ", ".join(api_src.endpoints or api_src.tabs or [])
                          if api_src is not None else None),
                         ("📲", "Erkinov akkauntining o'z vakolatlari (nusxalanmadi)", acct)],
                   notes=[("ℹ️", "Login va parol Burkhonga alohida xabarda yuborildi — "
                                "o'shani Kamronbekka uzatish mumkin.")],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Ibaydullayev like Erkinov failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()



# ── 4 Dec: Suvonov Elshod's incoming transfers are confirmed by Abdukarimov
# Sanjar (the operator: «take out this permission and give to Abdukarimov
# Sanjar»). `services/exchange_approver` — ONE `app_settings` row mapping the
# receiving unit to the approving one. Each name must fold to exactly ONE
# non-archived unit (`_grant_container_cols`' rule); anything else hands nothing
# over and says so in the admins' DM. Once, under its flag.
EXCHANGE_APPROVER_SUVONOV_FLAG = "oneshot:exchange_approver_suvonov_to_abdukarimov_dec04"


def exchange_approver_suvonov() -> None:
    from app.services import exchange_approver
    from app.services.people import fold_name

    title = "Odam almashish · Suvonov Elshodga kelganlarni Abdukarimov Sanjar tasdiqlaydi"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=EXCHANGE_APPROVER_SUVONOV_FLAG).first():
            return
        units = db.query(Manager).filter(Manager.archived.is_(False)).all()
        fold = lambda s: fold_name(s).replace("kh", "x")  # noqa: E731

        def one(want):
            w = fold(want)
            n = len(w.split())
            hits = [m for m in units
                    if fold(m.name) == w or fold(m.name).startswith(w + " ")
                    or sorted(fold(m.name).split()[:n]) == sorted(w.split())]
            # «Suvonov Elshod OF» was renamed away on 24 Oct; prefer the exact name
            exact = [m for m in hits if fold(m.name) == w]
            return exact if len(exact) == 1 else hits

        recv, appr = one("Suvonov Elshod"), one("Abdukarimov Sanjar")
        if len(recv) != 1 or len(appr) != 1:
            why = (f"Suvonov Elshod — {len(recv)} ta mos; "
                   f"Abdukarimov Sanjar — {len(appr)} ta mos")
            db.add(AppSetting(key=EXCHANGE_APPROVER_SUVONOV_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] exchange approver (Suvonov): nothing handed over — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        exchange_approver.set_delegate(db, recv[0].id, appr[0].id)
        db.add(AppSetting(key=EXCHANGE_APPROVER_SUVONOV_FLAG,
                          value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] exchange approver: unit {recv[0].id} «{recv[0].name}» → "
              f"unit {appr[0].id} «{appr[0].name}»")
        _dm_report("ok", title, status="1 / 1",
                   rows=[("📥", "Qabul qiluvchi", [f"{recv[0].name} · №{recv[0].id}"]),
                         ("✅", "Tasdiqlaydi", [f"{appr[0].name} · №{appr[0].id}"])],
                   notes=[("ℹ️", "Suvonov Elshod endi o'ziga kelgan ko'chirishni tasdiqlay olmaydi; "
                                 "adminlar o'z huquqini saqlaydi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] exchange approver (Suvonov) failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── 4 Dec: Abdukarimov Sanjar's team A1283 (Napoleon fasovka) starts work at
# 10:00 (the operator: «the containers … should be provided for him at 10 am»;
# end: «look at when he finishes his plan»). The team's cell(s) get their own
# clock 10:00–22:00 on «Smena vaqtlari» — «Soatlik» and the container flow
# time the team's lines from 10:00 on by its plan, and the split stops when its
# plan ends (`plan_ended`). 22:00 is only the register's required other half.
# Once, under its flag; edit it later on «Smena vaqtlari».
A1283_TEN_FLAG = "oneshot:cell_hours_a1283_abdukarimov_10_dec04"


def cell_hours_a1283_ten() -> None:
    from app.models import Cell
    from app.services import cell_lookup
    from app.services.people import fold_name

    title = "Smena vaqtlari · Abdukarimov Sanjar A1283 — 10:00 dan"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=A1283_TEN_FLAG).first():
            return
        w = fold_name("Abdukarimov Sanjar").replace("kh", "x")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name).replace("kh", "x") == w
                 or fold_name(m.name).replace("kh", "x").startswith(w + " ")]
        cells = []
        if len(units) == 1:
            cells = [c for c in cell_lookup.unit_cells(db, units[0].id)
                     if cell_lookup.norm_code(c.get("sap_code")) == "A1283"]
        if len(units) != 1 or not cells:
            why = f"brigadir — {len(units)} ta mos; A1283 yacheykalari — {len(cells)}"
            db.add(AppSetting(key=A1283_TEN_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] A1283 10:00: nothing set — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        done = []
        for c in db.query(Cell).filter(Cell.id.in_([c["id"] for c in cells])).all():
            was = f"{c.shift_start or '—'}–{c.shift_end or '—'}"
            c.shift_start, c.shift_end = "10:00", "22:00"
            done.append(f"{c.verifix_code} · {was} → 10:00–22:00")
        db.add(AppSetting(key=A1283_TEN_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] A1283 10:00: {done}")
        _dm_report("ok", title, status=f"{len(done)} ta yacheyka",
                   rows=[("🕙", "Yacheykalar", done)],
                   notes=[("ℹ️", "Konteynerlar endi 10:00–11:00 soatidan hisoblanadi; "
                                 "reja tugagach to'xtaydi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] A1283 10:00 failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── 5 Dec: the equipment-cleanliness judge starts on the proof reviewer's pair ─
# A feature this list gains after the first seed gets its row switched OFF
# (`ai_features.seed`), and the judge would then wait for somebody to find it.
# It does the proof reviewer's kind of work — photos in, a verdict out — so it
# takes that row's KEY and its MODEL, once, under a flag: the pair an admin
# already chose for judging photos. A row somebody already set, and a reviewer
# that is itself off, are left alone. Nothing calls the judge yet but the
# «Uskuna tozaligi — sinov» bench on «AI kalitlari», so the key spends nothing until a
# person presses it (docs/equipment-clean.md).
EQUIPMENT_ON_FLAG = "oneshot:equipment_on_review_key_dec05"


def equipment_on_review_key() -> None:
    from app.models import AiFeature
    from app.services import ai_features

    title = "«AI kalitlari» · uskuna tozaligini rasmdan tekshirish"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=EQUIPMENT_ON_FLAG).first():
            return
        review = db.get(AiFeature, "review")
        row = db.get(AiFeature, "equipment")
        if row is None:
            row = AiFeature(feature="equipment")
            db.add(row)
        took = bool(review is not None and review.key_ref and not row.key_ref)
        if took:
            row.key_ref, row.model = review.key_ref, review.model
            row.updated_at = datetime.now(timezone.utc)
            row.updated_by = "took the proof reviewer's key"
        db.add(AppSetting(key=EQUIPMENT_ON_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        ai_features.invalidate()
        # What the row now runs on: the resolved pair, or — where the key cannot
        # be opened from here — the model as it was written.
        model = ai_features.resolve("equipment", db).model or row.model or ""
        print(f"[startup] equipment judge on the review key: "
              f"{'on · ' + model if took else 'left as it was'}")
        _dm_report("ok", title,
                   status=("Yoqildi — isbotlarni tekshirish kaliti va modelida" if took
                           else "O'zgarmadi (allaqachon sozlangan yoki isbot tekshiruvi kaliti yo'q)"),
                   rows=[("⚡", "Model", model)] if took and model else [],
                   notes=[("ℹ️", "Rasmlarni «AI kalitlari» sahifasidagi «Uskuna tozaligi — sinov» "
                                 "bo'limida sinab ko'ring; kalit va model ham o'sha yerda almashtiriladi.")],
                   open=("AI kalitlari", "/panel/aikeys"))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] equipment judge on the review key failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


EQUIPMENT_SETUP_ROLE_FLAG = "oneshot:equipment_setup_role_dec16"
EQUIPMENT_SETUP_ROLE = "automation specialist"


def equipment_setup_role() -> None:
    """2026-12-16: the operator made the special role «Automation Specialist»
    (0 permissions) for the people who register machines with their setup
    photos — «These people. It's a special role.» Its one power,
    ``equipment.setup``, is ticked on it ONCE. A role not there yet leaves the
    flag unset, so the boot after it is made ticks it; an admin's later
    untick sticks."""
    from app.capabilities import CAP_EQUIPMENT_SETUP
    from app.models import SpecialRole, SpecialRoleCap
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=EQUIPMENT_SETUP_ROLE_FLAG).first():
            return
        role = next((r for r in db.query(SpecialRole).order_by(SpecialRole.id)
                     if " ".join((r.name or "").split()).lower() == EQUIPMENT_SETUP_ROLE), None)
        if role is None:
            print("[startup] equipment setup role: no «Automation Specialist» role yet")
            return
        have = db.query(SpecialRoleCap).filter_by(role_id=role.id, capability=CAP_EQUIPMENT_SETUP).first()
        if have is None:
            db.add(SpecialRoleCap(role_id=role.id, capability=CAP_EQUIPMENT_SETUP, scope="all"))
        db.add(AppSetting(key=EQUIPMENT_SETUP_ROLE_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] equipment setup role: {CAP_EQUIPMENT_SETUP} "
              f"{'already on' if have else 'ticked on'} «{role.name}» (#{role.id})")
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] equipment setup role failed: {exc}")
    finally:
        db.close()


SAFETY_GUIDE_FLAG = "oneshot:safety_guide_link_dec09"
SAFETY_GUIDE_TITLE = "mehnat muhofazasi va texnik xavfsizlik"
SAFETY_GUIDE_PATH = "/education/guide/mehnat-muhofazasi"
CELL_GUIDE_FLAG = "oneshot:cell_guide_link_dec09"
CELL_GUIDE_TITLES = ("yacheykani tashkil qilish bo'yicha o'quv qo'llanma",
                     "yacheyka tashkil qilish bo'yicha o'quv qo'llanma")
CELL_GUIDE_PATH = "/education/guide/yacheyka-tashkil-qilish"
KAIZEN_GUIDE_FLAG = "oneshot:kaizen_guide_link_dec09"
KAIZEN_GUIDE_TITLES = ("o'quv qo'llanma",
                       "kundalik kaizen",
                       "kundalik kaizen o'quv qo'llanma",
                       "kundalik kaizen — liderlar uchun o'quv qo'llanma",
                       "kundalik kaizen - liderlar uchun o'quv qo'llanma",
                       "kundalik kaizen liderlar uchun o'quv qo'llanma",
                       "kundalik kaizen — liderlar uchun qo'llanma",
                       "kundalik kaizen liderlar uchun qo'llanma")
KAIZEN_GUIDE_PATH = "/education/guide/kundalik-kaizen"
QUALITY_GUIDE_FLAG = "oneshot:quality_guide_link_dec10"
QUALITY_GUIDE_TITLES = ("качество и пищевая безопасность",
                        "sifat va oziq-ovqat xavfsizligi",
                        "сифат ва озиқ-овқат хавфсизлиги",
                        "quality and food safety")
QUALITY_GUIDE_PATH = "/education/guide/sifat-va-oziq-ovqat-xavfsizligi"
HACCP_GUIDE_FLAG = "oneshot:haccp_ru_uz_guide_link_dec10"
HACCP_GUIDE_TITLES = ("НАССР на русско-узбекском",)   # «HACCP» in either alphabet — lookalikes=True
HR_GUIDE_FLAG = "oneshot:hr_guide_link_dec14"
HR_GUIDE_TITLE = "HR: jamoa va kommunikatsiya"
HR_GUIDE_TITLES = ("hr: jamoa va kommunikatsiya", "hr jamoa va kommunikatsiya",
                   "hr (jamoa va kommunikatsiya)", "hr - jamoa va kommunikatsiya",
                   "hr — jamoa va kommunikatsiya", "hr. jamoa va kommunikatsiya",
                   "jamoa va kommunikatsiya",
                   "hr: жамоа ва коммуникация", "hr: команда и коммуникация",
                   "hr: teamwork and communication")
HR_GUIDE_PATH = "/education/guide/hr-jamoa-va-kommunikatsiya"

# Every apostrophe an Uzbek title is typed with — ʻ ʼ ‘ ’ ` ´ — read as one.
_APOSTROPHES = str.maketrans({c: "'" for c in "\u02bb\u02bc\u2018\u2019`\u00b4"})
# Cyrillic letters drawn like Latin ones, read as their Latin twins, so «НАССР»
# typed in Cyrillic and «HACCP» typed in Latin are one title. Both sides of a
# comparison pass through it, so the Russian words around it still match.
_LOOKALIKES = str.maketrans("АВСЕНКМОРТХУавсенкмортху", "ABCEHKMOPTXYabcehkmoptxy")


def _fold_title(text: str | None) -> str:
    """A material's title as the guide one-shots compare it: case, spaces and
    the apostrophe's spelling folded."""
    return " ".join((text or "").translate(_APOSTROPHES).split()).lower()


def _point_material_at_guide(flag: str, titles: tuple[str, ...], path: str,
                             name: str, who: str, at_most: int | None = None,
                             lookalikes: bool = False, files: bool = False,
                             create: tuple[str, str] | None = None) -> None:
    """Point the «Materiallar» LINK material(s) titled one of `titles` (folded
    — `_fold_title`) at the in-app guide `path` on the platform's own address,
    which `MaterialList` opens inside the app (`utils/openLink.appPath`) and the
    bot still sends as a link. The address it had is named in the admins'
    report, so «Tahrirlash» can put it back; none matched → the report says so
    and changes nothing; more than `at_most` matched (a title as plain as
    «O'quv qo'llanma» may name more than one) → the report lists them and
    changes nothing, an admin picks with «Tahrirlash». Once (`flag`).
    `lookalikes` compares titles with Cyrillic lookalike letters read as Latin
    (`_LOOKALIKES`). `files` takes a FILE material of that title too: it gets
    the guide's address, which every reader of a material follows before its
    file (the list opens it, the bot sends it); its file is not deleted — the
    archive copy and `file_id` stay, and the report names the file.
    `create` = (department, title): when NO material matched, a link material
    of that title is added to that department instead (no author — the card
    names none), so the guide is on «Materiallar» either way."""
    from urllib.parse import urlsplit
    from app.models import AssessmentMaterial

    title = f"«Materiallar» · «{name}» → IMS ichidagi qo'llanma"
    url = settings.webapp_url.rstrip("/") + path
    host = (urlsplit(url).hostname or "").lower()
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=flag).first():
            return
        key = (lambda t: _fold_title((t or "").translate(_LOOKALIKES))) if lookalikes else _fold_title
        want = {key(t) for t in titles}
        q = db.query(AssessmentMaterial)
        if not files:
            q = q.filter(AssessmentMaterial.url.isnot(None))
        rows = [m for m in q.all() if key(m.title) in want]
        if at_most is not None and len(rows) > at_most:
            db.add(AppSetting(key=flag, value=f"0 of {len(rows)} · too many · "
                                              f"{datetime.now(timezone.utc).isoformat()}"))
            db.commit()
            print(f"[startup] {who}: {len(rows)} materials match, none changed")
            _dm_report("warn", title,
                       status=f"Shu nomli {len(rows)} ta havola-material bor — hech biri o'zgartirilmadi",
                       rows=[("🔗", "Qo'llanma manzili", url),
                             ("📄", "Topilganlar", [f"#{m.id} «{m.title}»: {m.url}" for m in rows])],
                       notes=[("ℹ️", "Kerakli materialni «Ta'lim» → «Materiallar»da «Tahrirlash» orqali "
                                     "shu manzilga o'zgartiring.")],
                       open=("Ta'lim", "/education"))
            return
        was = [f"#{m.id}: {m.url}" if m.url else f"#{m.id}: fayl «{m.name}»"
               for m in rows if m.url != url]
        had_file = any(not m.url for m in rows)
        now = datetime.now(timezone.utc)
        made = None
        if not rows and create:
            made = AssessmentMaterial(department=create[0], title=create[1], note=None,
                                      name=(host[4:] if host.startswith("www.") else host)[:255],
                                      url=url, file_id="", created_by=None)
            db.add(made)
            db.flush()   # its id, for the flag and the report
        for m in rows:
            if m.url != url:
                m.url, m.name = url, host[4:] if host.startswith("www.") else host
                m.updated_at, m.updated_by = now, f"startup · {who}"
        db.add(AppSetting(key=flag, value=(f"added #{made.id} · {now.isoformat()}" if made is not None else
                                           f"{len(was)} of {len(rows)} · {now.isoformat()}")))
        db.commit()
        if made is not None:
            print(f"[startup] {who}: no material matched — added #{made.id} «{made.title}» → {url}")
            _dm_report("ok", title,
                       status="Shu nomli material yo'q edi — yangisi qo'shildi",
                       rows=[("🔗", "Qo'llanma manzili", url),
                             ("📄", "Yangi material", f"#{made.id} «{made.title}» · {create[0]}")],
                       notes=[("ℹ️", "U «Ta'lim» → «Materiallar»da qo'llanma kartasi bo'lib turadi: bosilganda "
                                     "IMS ichida, to'liq ekranda ochiladi. Nomini yoki bo'limini «Tahrirlash» "
                                     "orqali o'zgartirsa bo'ladi.")],
                       open=("Ta'lim", "/education"))
            return
        print(f"[startup] {who}: {len(was)} of {len(rows)} material(s) → {url}")
        if rows:
            _dm_report("ok", title,
                       status=f"{len(was)} ta havola yangilandi" if was else "Havola allaqachon shu manzilda edi",
                       rows=[("🔗", "Yangi manzil", url), ("↩️", "Avvalgi manzil", was)],
                       notes=[("ℹ️", "Endi material bosilganda qo'llanma IMS ichida, to'liq ekranda "
                                     "ochiladi: 4 til va yorug'/qorong'i rejim IMS bilan bir xil.")]
                             + ([("📎", "Material fayl edi: endi u havola, fayl esa o'chirilmadi — "
                                       "arxivda saqlanib turibdi.")] if had_file else []),
                       open=("Ta'lim", "/education"))
        else:
            _dm_report("warn", title,
                       status="Shu nomli havola-material topilmadi — hech narsa o'zgarmadi",
                       rows=[("🔗", "Qo'llanma manzili", url)],
                       notes=[("ℹ️", "«Ta'lim» → «Materiallar»da materialni «Tahrirlash» orqali shu "
                                     "manzilga o'zgartiring.")],
                       open=("Ta'lim", "/education"))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] {who} failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


def safety_guide_link() -> None:
    """«Mehnat muhofazasi va texnik xavfsizlik» → its in-app guide (2026-12-09,
    the operator: «… bosilganda shu sahifa sifatida ishlasin»)."""
    _point_material_at_guide(SAFETY_GUIDE_FLAG, (SAFETY_GUIDE_TITLE,), SAFETY_GUIDE_PATH,
                             "Mehnat muhofazasi va texnik xavfsizlik", "safety_guide_link")


def cell_guide_link() -> None:
    """«Yacheykani Tashkil Qilish Bo'yicha O'quv Qo'llanma» → its in-app guide
    (2026-12-09, the operator: «buni ham qilib ber … bosilganda»)."""
    _point_material_at_guide(CELL_GUIDE_FLAG, CELL_GUIDE_TITLES, CELL_GUIDE_PATH,
                             "Yacheykani tashkil qilish bo'yicha o'quv qo'llanma", "cell_guide_link")


def kaizen_guide_link() -> None:
    """« O'quv Qo'llanma» — the daily-kaizen handbook for leaders — → its
    in-app guide (2026-12-09, the operator: «buni ham qilib ber " O'quv
    Qo'llanma" bosilganda»). One material only: the title is plain enough to
    name another, so two or more are left for an admin to pick."""
    _point_material_at_guide(KAIZEN_GUIDE_FLAG, KAIZEN_GUIDE_TITLES, KAIZEN_GUIDE_PATH,
                             "O'quv qo'llanma · Kundalik kaizen", "kaizen_guide_link", at_most=1)


def quality_guide_link() -> None:
    """«Качество и пищевая безопасность» — the quality and food-safety handbook
    (GHP · GMP · HACCP) — → its in-app guide (2026-12-10, the operator: «buni
    ham qilib ber "Качество и пищевая безопасность" bosilganda»). One material
    only, like the kaizen guide's: two or more are left for an admin to pick."""
    _point_material_at_guide(QUALITY_GUIDE_FLAG, QUALITY_GUIDE_TITLES, QUALITY_GUIDE_PATH,
                             "Качество и пищевая безопасность", "quality_guide_link", at_most=1)


def haccp_guide_link() -> None:
    """«НАССР на русско-узбекском» → the SAME guide as «Качество и пищевая
    безопасность» (2026-12-10: the operator sent the identical zip again — «buni
    ham qilib ber "НАССР на русско-узбекском" bosilganda»). «НАССР» may be typed
    in Cyrillic or Latin letters (`lookalikes`), and the material may be a FILE
    (`files`): it then opens the guide too, its file kept. One material only."""
    _point_material_at_guide(HACCP_GUIDE_FLAG, HACCP_GUIDE_TITLES, QUALITY_GUIDE_PATH,
                             "НАССР на русско-узбекском", "haccp_guide_link", at_most=1,
                             lookalikes=True, files=True)


def hr_guide_link() -> None:
    """«HR: jamoa va kommunikatsiya» — HR's handbook on teamwork and
    communication — on «Materiallar» (2026-12-14, the operator, sending its
    zip: «Shu saytni ham joylab ber, HRniki bu»). No material was named: a link
    material of that title (any of the guide's four languages, or a plain
    spelling of it) is pointed at the guide; none → one is ADDED to the HR
    department. One material only, as for the kaizen and quality guides."""
    _point_material_at_guide(HR_GUIDE_FLAG, HR_GUIDE_TITLES, HR_GUIDE_PATH,
                             HR_GUIDE_TITLE, "hr_guide_link", at_most=1,
                             create=("hr", HR_GUIDE_TITLE))


# ── 9 Dec: «SAP fayllari» into the Production app (docs/navigation-and-shell.md) ──
SAP_PAGE_TO_PROD_FLAG = "oneshot:sap_page_to_production_app_dec09"


def sap_page_to_production_app() -> None:
    """The operator (2026-12-09): «Move this page to the production app».
    The code's default seats `/panel/production` there; a layout saved on the
    org chart names every screen's place, so it is moved there too — last
    among the Production app's own screens. Nothing else in the layout moves,
    and access is untouched."""
    from app.services import nav_layout

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=SAP_PAGE_TO_PROD_FLAG).first():
            return
        db.add(AppSetting(key=SAP_PAGE_TO_PROD_FLAG, value=datetime.now(timezone.utc).isoformat()))
        stored = nav_layout.get(db)
        moved = nav_layout.move_screen(stored, "/panel/production", "prod") if stored else None
        if moved is not None:
            nav_layout.save(db, moved)       # commits the flag with the layout
        else:
            db.commit()
        what = ("saqlangan tuzilmada ko'chirildi" if moved is not None
                else "saqlangan tuzilma yo'q — kod joylashuvi kuchda" if stored is None
                else "saqlangan tuzilmada «Ishlab chiqarish» ilovasi yo'q — ko'chirilmadi")
        print(f"[startup] SAP page → production app: {what}")
        _dm_report("ok" if stored is None or moved is not None else "warn",
                   "«SAP fayllari» «Ishlab chiqarish» ilovasida", status=what)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] SAP page → production app failed: {exc}")
        _dm_report("fail", "«SAP fayllari» «Ishlab chiqarish» ilovasiga ko'chirilmadi", error=exc)
    finally:
        db.close()


# ── 15 Dec: «К3» orders out of Talipova Mamura's «SAP reja» ──────────────────
# The operator: «Яблочный кекс new» at A1461 read 61 = 40 + a «К3» order's 21;
# it must read 40 — «only for Talipova Mamura» (`services/sap_k3.py`). The rule
# folds every upload from `sap_k3.FROM`; the days from it already stored are
# restated here ONCE — the SAP columns only (typed-only era: no typed ПЛАН/ФАКТ
# is cleared or moved), through the upload's own path (`_backfill_manager`).
# v2 (v4.881.0): a «К3» order is dropped only beside a plain one — a product
# whose orders are all «К3» keeps them; the restatement runs again under it.
SAP_K3_FLAG = "oneshot:sap_k3_talipova_dec15_v3"


def sap_k3_talipova_dec15() -> None:
    from app.models import Manager
    from app.routers.production import _backfill_manager
    from app.services import action_log, sap_k3

    title = "SAP reja: «К3» buyurtmalari chiqarildi (Talipova Mamura, Abdukarimov Sanjar)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": SAP_K3_FLAG})
        if db.query(AppSetting).filter_by(key=SAP_K3_FLAG).first():
            db.rollback()
            return
        units = [m for m in db.query(Manager).all() if sap_k3.named(db, m.id)]
        rows = []
        for m in units:
            res = _backfill_manager(db, m.id, since=sap_k3.FROM)
            rows.append(("📄", m.name, "o'chiq — tegilmadi" if res["skipped"]
                         else f"{res['days']} kun · {res['rows']} qator"))
            action_log.record_system(
                "shopfloor", "production.phase_uploaded", db=db, target_kind="batch",
                target_id=f"pp:k3:{m.id}", day=sap_k3.FROM,
                details=[("date", str(sap_k3.FROM)), ("rows", res["rows"])],
                reason="«К3» buyurtmalari SAP rejadan chiqarildi (one-shot 2026-12-15)")
            print(f"[startup] sap k3 {m.name}: {res}")
        if not units:
            rows.append(("⚠️", ", ".join(sap_k3.UNITS), "bo'lim topilmadi"))
        db.add(AppSetting(key=SAP_K3_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP ustunlari; qo'lda kiritilganlar o'zgarmadi", rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] sap k3 failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── Abdukarimov Sanjar: the shift-by-release-time rule taken back (2026-12-16)
# v4.901.0 cut his unit's «SAP reja» to the orders SAP released for his shift
# (`services/sap_shift.py`). The 16.12 files were uploaded again at 22:41 while
# it was live, and his products for 16.12 were all released the evening before
# (after 15:00), so every one of his 118 SAP rows was written 0. The rule
# names no unit now (v4.901.1). The first restate (`_backfill_manager`) did
# nothing: it skips a unit off auto-fill, and his is filled by named uploads.
# v2 (v4.901.3) re-joins every (SAP code, work centre) pair any of his
# catalogs held from 16.12 on, through `_rejoin_lines(force=True)` — the SAP
# columns only; no typed ПЛАН/ФАКТ moves.
SAP_SHIFT_UNDO_FLAG = "oneshot:sap_shift_undo_abdukarimov_dec16_v2"


def sap_shift_undo_abdukarimov() -> None:
    from datetime import date as _date, timedelta as _td
    from app.models import Manager
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog, sap_k3, sap_shift

    title = "SAP reja tiklandi: smena qoidasi bekor qilindi (Abdukarimov Sanjar)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": SAP_SHIFT_UNDO_FLAG})
        if db.query(AppSetting).filter_by(key=SAP_SHIFT_UNDO_FLAG).first():
            db.rollback()
            return
        units = [m for m in db.query(Manager).all()
                 if sap_k3.named(db, m.id, ("Abdukarimov Sanjar",))]
        today = datetime.now(timezone.utc).date() + _td(days=1)
        rows = []
        for m in units:
            pairs: set = set()
            d = sap_shift.FROM
            while d <= today:
                pairs |= _sap_pairs(pp_catalog.at(db, m.id, d).lines)
                d += _td(days=1)
            res = _rejoin_lines(db, m.id, pairs, since=sap_shift.FROM, commit=False, force=True)
            rows.append(("📄", m.name, f"{len(pairs)} SKU · {res['days']} kun · {res['rows']} qator"))
            print(f"[startup] sap shift undo v2 {m.name}: {len(pairs)} pairs {res}")
        if not units:
            rows.append(("⚠️", "Abdukarimov Sanjar", "bo'lim topilmadi"))
        db.add(AppSetting(key=SAP_SHIFT_UNDO_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP ustunlari; qo'lda kiritilganlar o'zgarmadi", rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] sap shift undo v2 failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── Abdukarimov Sanjar: 17.12 «SAP reja» of four products set by hand (2026-12-18)
# The operator: the 17.12 file counted the second shift's orders into his plan —
# F00000479 442 → 400, F00000457 417 → 400, F00000482 187 → 180, F00000519
# 993 → 900. Every work centre the code stands at on his 17.12 is set (the
# фаза grain repeats one number per team), and `sap_freeze` now names his 17.12
# so no later upload or re-join writes it again. «SAP fakt» and typed ПЛАН/ФАКТ
# are not touched; his «Manba» «SAP» lines read their ПЛАН from these rows.
SAP_SET_ABDUKARIMOV_FLAG = "oneshot:sap_set_abdukarimov_dec17"
SAP_SET_ABDUKARIMOV = {"F00000479": 400, "F00000457": 400, "F00000482": 180, "F00000519": 900}


def sap_set_abdukarimov_dec17() -> None:
    from datetime import date as _date
    from app.models import Manager, PPDaily
    from app.services import sap_k3

    day = _date(2026, 12, 17)
    title = "SAP reja 17.12 qo'lda tuzatildi (Abdukarimov Sanjar)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": SAP_SET_ABDUKARIMOV_FLAG})
        if db.query(AppSetting).filter_by(key=SAP_SET_ABDUKARIMOV_FLAG).first():
            db.rollback()
            return
        units = [m for m in db.query(Manager).all()
                 if sap_k3.named(db, m.id, ("Abdukarimov Sanjar",))]
        rows = []
        for m in units:
            for r in db.query(PPDaily).filter(
                    PPDaily.manager_id == m.id, PPDaily.date == day,
                    PPDaily.sap_code.in_(list(SAP_SET_ABDUKARIMOV))).order_by(
                    PPDaily.sap_code, PPDaily.work_center):
                was = float(r.plan_qty or 0)
                r.plan_qty = SAP_SET_ABDUKARIMOV[r.sap_code]
                rows.append(("📄", f"{r.sap_code} · {r.work_center}",
                             f"{was:g} → {SAP_SET_ABDUKARIMOV[r.sap_code]:g}"))
                print(f"[startup] sap set abdukarimov {m.name} {r.sap_code} {r.work_center}: "
                      f"{was:g} -> {SAP_SET_ABDUKARIMOV[r.sap_code]}")
        if not rows:
            rows.append(("⚠️", "Abdukarimov Sanjar · 17.12", "qator topilmadi"))
        db.add(AppSetting(key=SAP_SET_ABDUKARIMOV_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP reja; SAP fakt va qo'lda kiritilganlar o'zgarmadi",
                   rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] sap set abdukarimov failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── Abdukarimov Sanjar: 18.12 «SAP reja» of three products set by hand (2026-12-19)
# The same mistake on 18.12 — the second shift's orders in his plan:
# F00000519 1005 → 900, F00000479 503 → 480 (its 0020 and 0040 steps),
# F00000457 473 → 460. Every work centre the code stands at on his 18.12 is set (the
# фаза grain repeats one number per team), and `sap_freeze` now names his 18.12
# so no later upload or re-join writes it again. «SAP fakt» and typed ПЛАН/ФАКТ
# are not touched; his «Manba» «SAP» lines read their ПЛАН from these rows.
SAP_SET_ABDUKARIMOV18_FLAG = "oneshot:sap_set_abdukarimov_dec18"
SAP_SET_ABDUKARIMOV18 = {"F00000519": 900, "F00000479": 480, "F00000457": 460}


def sap_set_abdukarimov_dec18() -> None:
    from datetime import date as _date
    from app.models import Manager, PPDaily
    from app.services import sap_k3

    day = _date(2026, 12, 18)
    title = "SAP reja 18.12 qo'lda tuzatildi (Abdukarimov Sanjar)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": SAP_SET_ABDUKARIMOV18_FLAG})
        if db.query(AppSetting).filter_by(key=SAP_SET_ABDUKARIMOV18_FLAG).first():
            db.rollback()
            return
        units = [m for m in db.query(Manager).all()
                 if sap_k3.named(db, m.id, ("Abdukarimov Sanjar",))]
        rows = []
        for m in units:
            for r in db.query(PPDaily).filter(
                    PPDaily.manager_id == m.id, PPDaily.date == day,
                    PPDaily.sap_code.in_(list(SAP_SET_ABDUKARIMOV18))).order_by(
                    PPDaily.sap_code, PPDaily.work_center):
                was = float(r.plan_qty or 0)
                r.plan_qty = SAP_SET_ABDUKARIMOV18[r.sap_code]
                rows.append(("📄", f"{r.sap_code} · {r.work_center}",
                             f"{was:g} → {SAP_SET_ABDUKARIMOV18[r.sap_code]:g}"))
                print(f"[startup] sap set abdukarimov 18.12 {m.name} {r.sap_code} {r.work_center}: "
                      f"{was:g} -> {SAP_SET_ABDUKARIMOV18[r.sap_code]}")
        if not rows:
            rows.append(("⚠️", "Abdukarimov Sanjar · 18.12", "qator topilmadi"))
        db.add(AppSetting(key=SAP_SET_ABDUKARIMOV18_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP reja; SAP fakt va qo'lda kiritilganlar o'zgarmadi",
                   rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] sap set abdukarimov 18.12 failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── Abdukarimov Sanjar: 19.12 «SAP reja» of F00000519 set by hand (2026-12-20)
# The same mistake on 19.12 — the second shift's orders in his plan:
# F00000519 854 → 800 (54 was shift 2's). Every work centre the code stands at on his 19.12 is set (the
# фаза grain repeats one number per team), and `sap_freeze` now names his 19.12
# so no later upload or re-join writes it again. «SAP fakt» and typed ПЛАН/ФАКТ
# are not touched; his «Manba» «SAP» lines read their ПЛАН from these rows.
SAP_SET_ABDUKARIMOV19_FLAG = "oneshot:sap_set_abdukarimov_dec19"
SAP_SET_ABDUKARIMOV19 = {"F00000519": 800}


def sap_set_abdukarimov_dec19() -> None:
    from datetime import date as _date
    from app.models import Manager, PPDaily
    from app.services import sap_k3

    day = _date(2026, 12, 19)
    title = "SAP reja 19.12 qo'lda tuzatildi (Abdukarimov Sanjar)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": SAP_SET_ABDUKARIMOV19_FLAG})
        if db.query(AppSetting).filter_by(key=SAP_SET_ABDUKARIMOV19_FLAG).first():
            db.rollback()
            return
        units = [m for m in db.query(Manager).all()
                 if sap_k3.named(db, m.id, ("Abdukarimov Sanjar",))]
        rows = []
        for m in units:
            for r in db.query(PPDaily).filter(
                    PPDaily.manager_id == m.id, PPDaily.date == day,
                    PPDaily.sap_code.in_(list(SAP_SET_ABDUKARIMOV19))).order_by(
                    PPDaily.sap_code, PPDaily.work_center):
                was = float(r.plan_qty or 0)
                r.plan_qty = SAP_SET_ABDUKARIMOV19[r.sap_code]
                rows.append(("📄", f"{r.sap_code} · {r.work_center}",
                             f"{was:g} → {SAP_SET_ABDUKARIMOV19[r.sap_code]:g}"))
                print(f"[startup] sap set abdukarimov 19.12 {m.name} {r.sap_code} {r.work_center}: "
                      f"{was:g} -> {SAP_SET_ABDUKARIMOV19[r.sap_code]}")
        if not rows:
            rows.append(("⚠️", "Abdukarimov Sanjar · 19.12", "qator topilmadi"))
        db.add(AppSetting(key=SAP_SET_ABDUKARIMOV19_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP reja; SAP fakt va qo'lda kiritilganlar o'zgarmadi",
                   rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] sap set abdukarimov 19.12 failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── Abdukarimov Sanjar: 20.12 «SAP reja» of three products set by hand (2026-12-21)
# The same mistake on 20.12 — the operator: F00000457 280, F00000482 180,
# F00000469 60. Every work centre the code stands at on his 20.12 is set (the
# фаза grain repeats one number per team), and `sap_freeze` now names his 20.12
# so no later upload or re-join writes it again. «SAP fakt» and typed ПЛАН/ФАКТ
# are not touched; his «Manba» «SAP» lines read their ПЛАН from these rows.
SAP_SET_ABDUKARIMOV20_FLAG = "oneshot:sap_set_abdukarimov_dec20"
SAP_SET_ABDUKARIMOV20 = {"F00000457": 280, "F00000482": 180, "F00000469": 60}


def sap_set_abdukarimov_dec20() -> None:
    from datetime import date as _date
    from app.models import Manager, PPDaily
    from app.services import sap_k3

    day = _date(2026, 12, 20)
    title = "SAP reja 20.12 qo'lda tuzatildi (Abdukarimov Sanjar)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": SAP_SET_ABDUKARIMOV20_FLAG})
        if db.query(AppSetting).filter_by(key=SAP_SET_ABDUKARIMOV20_FLAG).first():
            db.rollback()
            return
        units = [m for m in db.query(Manager).all()
                 if sap_k3.named(db, m.id, ("Abdukarimov Sanjar",))]
        rows = []
        for m in units:
            for r in db.query(PPDaily).filter(
                    PPDaily.manager_id == m.id, PPDaily.date == day,
                    PPDaily.sap_code.in_(list(SAP_SET_ABDUKARIMOV20))).order_by(
                    PPDaily.sap_code, PPDaily.work_center):
                was = float(r.plan_qty or 0)
                r.plan_qty = SAP_SET_ABDUKARIMOV20[r.sap_code]
                rows.append(("📄", f"{r.sap_code} · {r.work_center}",
                             f"{was:g} → {SAP_SET_ABDUKARIMOV20[r.sap_code]:g}"))
                print(f"[startup] sap set abdukarimov 20.12 {m.name} {r.sap_code} {r.work_center}: "
                      f"{was:g} -> {SAP_SET_ABDUKARIMOV20[r.sap_code]}")
        if not rows:
            rows.append(("⚠️", "Abdukarimov Sanjar · 20.12", "qator topilmadi"))
        db.add(AppSetting(key=SAP_SET_ABDUKARIMOV20_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP reja; SAP fakt va qo'lda kiritilganlar o'zgarmadi",
                   rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] sap set abdukarimov 20.12 failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()


# ── S00000155 at A1444: an order counts on its last step's date (2026-12-20) ─
# `pp_calc.LAST_STEP_PAIRS`: Aripova Manzura's ПФ Пирожное Наполеон ПП read
# «SAP reja» 320 on 20.12 — order 1872847's 112 plus order 1871653, whose
# steps were made 18.12 / 19.12 and whose finish SAP moved to 20.12 (96 + 112).
# 20.12 on is restated once for every unit whose catalog holds the pair — as
# `f2592_a28910_own_date`.
S155_A1444_FLAG = "oneshot:s00000155_a1444_last_step_dec20"


def s155_a1444_last_step() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines, _sap_pairs
    from app.services import pp_catalog, sap_freeze

    title = "SAP reja · S00000155 A1444 — buyurtma oxirgi bosqichi sanasida, 20 dekabrdan"
    day = _date(2026, 12, 20)
    sku, wc = "S00000155", "A1444"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": S155_A1444_FLAG})
        if db.query(AppSetting).filter_by(key=S155_A1444_FLAG).first():
            db.rollback()
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date >= day).distinct().all() if m is not None})
        done, rows_out = [], []
        for mid in mids:
            if sap_freeze.frozen(db, mid, day):
                continue
            pairs = {p for p in _sap_pairs(pp_catalog.at(db, mid, day).lines)
                     if p[0].strip().upper() == sku and p[1].strip().upper() == wc}
            if not pairs:
                continue
            rows = db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                            PPDaily.sap_code == sku,
                                            PPDaily.work_center == wc).all()
            was = {r.date: float(r.plan_qty or 0) for r in rows}
            for r in rows:
                r.plan_qty = 0
                r.actual_qty = 0
                r.sap_by_op = None
            db.flush()
            res = _rejoin_lines(db, mid, pairs, since=day, commit=False, force=True)
            db.flush()
            for r in rows:
                if _sap_row_empty(r):
                    db.delete(r)
            for r in db.query(PPDaily).filter(PPDaily.manager_id == mid, PPDaily.date >= day,
                                              PPDaily.sap_code == sku,
                                              PPDaily.work_center == wc).all():
                rows_out.append(("📄", f"{sku} · {wc} · {r.date:%d.%m}",
                                 f"{was.get(r.date, 0):g} → {float(r.plan_qty or 0):g}"))
            done.append((mid, res.get("days", 0)))
        db.add(AppSetting(key=S155_A1444_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] S00000155 A1444 last step: {done}")
        _dm_report("ok", title, status=f"{len(done)} brigadir",
                   rows=rows_out or [("⚠️", f"{sku} · {wc}", "qator topilmadi")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] S00000155 A1444 last step failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── Maksumov Sanjar's team B2881: this morning's labor back (2026-12-16) ────
# Between 11:23 and 13:21 the B2881 lines' «Trudoyomkost» were rewritten by
# hand (46 lines, 99 edits — action_logs 1360438 … 1362160), and with the
# «Manba» lock of v4.891.0 the team's load left the 112 % it read in the
# morning. The operator: «give back all change for Maksumov Sanjar for that
# team B2881 even labor … can you give back the labors too». Each line goes
# back to the value it had before its first edit of the day; a line whose
# labor is no longer the value the last logged edit left is skipped and named
# (somebody changed it since). product id → (code, value the edits left,
# the morning's value). The catalog boundary for 16 Dec was drawn by those
# edits, so the restore counts from 16 Dec and earlier days are untouched.
MAKSUMOV_B2881_LABOR_FLAG = "oneshot:maksumov_b2881_labor_back_dec16"
MAKSUMOV_B2881_LABOR: dict[int, tuple[str, float, float]] = {
    2530: ('S00000317', 5.63, 338.0),
    2531: ('S00000291', 13.15, 789.0),
    2532: ('S00000328', 13.15, 789.0),
    2533: ('S00000379', 12.57, 704.0),
    2535: ('S00000133', 1.4, 613.0),
    2536: ('S00000315', 34.27, 1131.0),
    2537: ('S00000355', 54.6, 1256.0),
    2538: ('S00000329', 6.1, 366.0),
    2539: ('S00000347', 100.57, 1911.0),
    2540: ('S00000306', 7.86, 629.0),
    2541: ('S00000275', 26.17, 1335.0),
    2542: ('S00000364', 54.96, 1649.0),
    2543: ('S00000286', 49.86, 1496.0),
    2544: ('F00000156', 44.42, 1075.0),
    2545: ('S00000301', 30.31, 682.0),
    2546: ('S00000323', 11.9, 750.0),
    2547: ('S00000289', 147.77, 665.0),
    2548: ('S00000322', 21.63, 476.0),
    2550: ('S00001820', 12.5, 300.0),
    2551: ('S00001818', 12.5, 300.0),
    2552: ('S00000287', 278.1, 1335.0),
    2553: ('S00001751', 5.76, 338.0),
    2554: ('S00001194', 8.4, 127.0),
    2555: ('S00000050', 15.04, 364.0),
    2556: ('F00000514', 14.36, 862.0),
    2557: ('S00000292', 22.6, 1130.0),
    2558: ('F00000133', 195.61, 1917.0),
    2559: ('S00000270', 35.5, 671.0),
    2560: ('S00000370', 49.56, 684.0),
    2561: ('S00000332', 11.37, 455.0),
    2562: ('S00000272', 20.26, 1054.0),
    2563: ('BANACHIK', 70.41, 845.0),
    2565: ('F00000129', 10.33, 1091.0),
    2566: ('S00000293', 39.76, 1336.0),
    2567: ('S00000297', 48.94, 1204.0),
    2568: ('S00000320', 61.38, 1510.0),
    2569: ('S00000336', 48.94, 1204.0),
    2570: ('S00000313', 21.8, 943.0),
    2571: ('F00000180', 25.86, 1200.0),
    2572: ('S00000345', 31.42, 1257.0),
    2573: ('S00000354', 27.52, 1299.0),
    2574: ('F00001231', 64.85, 668.0),
    2575: ('S00001847', 167.56, 620.0),
    2576: ('S00000267', 14.28, 857.0),
    2577: ('S00001764', 53.48, 1444.0),
    2580: ('tyorka kroshka', 13.76, 34.0),
}


def maksumov_b2881_labor_back() -> None:
    import json
    from app.models import PPProduct
    from app.services import action_log, pp_catalog
    from app.services.people import fold_name

    title = "Trudoyomkost qaytarildi · Maksumov Sanjar — B2881"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=MAKSUMOV_B2881_LABOR_FLAG).first():
            return
        w = fold_name("Maksumov Sanjar")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=MAKSUMOV_B2881_LABOR_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Maksumov B2881 labor: nothing done — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        eff = pp_catalog.freeze(db, m.id, "labor back (one-shot 2026-12-16)")
        prods = {p.id: p for p in db.query(PPProduct).filter(
            PPProduct.id.in_(list(MAKSUMOV_B2881_LABOR)), PPProduct.manager_id == m.id)}
        done, skipped = [], []
        for pid, (code, left, morning) in sorted(MAKSUMOV_B2881_LABOR.items()):
            p = prods.get(pid)
            if p is None or (p.work_center or "").strip().upper() != "B2881":
                skipped.append((pid, code, "yo'q"))
                continue
            cur = float(p.labor_time) if p.labor_time is not None else None
            if cur is None or abs(cur - left) > 1e-6:
                skipped.append((pid, code, f"hozir {cur}"))
                continue
            p.labor_time = morning
            done.append((pid, code, left, morning))
        db.add(AppSetting(key=MAKSUMOV_B2881_LABOR_FLAG, value=json.dumps(
            {"at": datetime.now(timezone.utc).isoformat(), "from": eff.isoformat(),
             "done": done, "skipped": skipped})))
        if done:
            action_log.record_system(
                "shopfloor", "production.catalog_bulk_edited", target_kind="catalog",
                target_id=str(m.id), target_name=m.name, unit_id=m.id, day=eff,
                details=[("work_center", "B2881"), ("from", eff.isoformat()),
                         ("lines", len(done)), ("skipped", len(skipped) or None)],
                reason="B2881: ertalabki trudoyomkost qaytarildi (one-shot 2026-12-16)")
        db.commit()
        print(f"[startup] Maksumov B2881 labor: {len(done)} back, {len(skipped)} skipped")
        _dm_report("ok", title, status=f"{len(done)} ta pozitsiya qaytarildi",
                   rows=[("🔁", c, [f"{a:g} → {b:g}"]) for _, c, a, b in done][:25]
                   + [("⚠️", c, [why]) for _, c, why in skipped],
                   notes=[("ℹ️", f"{eff:%d.%m} dan; oldingi kunlar tegilmadi.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Maksumov B2881 labor failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# …and the ПЛАН typed by hand follows the lines back (2026-12-16). A line's
# typed quantities are keyed by its name AND labor (`pp_calc.line_keys` —
# «napalyon|338#0»): each labor edit of the day carried them onto the new key
# («napalyon|5.63#0»), and `maksumov_b2881_labor_back` set the labor back
# WITHOUT carrying, so the restored lines read no typed ПЛАН — the operator:
# «give them back the plan which they wrote manual». This carries them, with
# the catalog edit's own `_carry_manual_quantities`, from the keys the edits
# left onto the morning's, from 16 Dec, for exactly the lines that one-shot
# put back (its flag's `done`). Runs only once that one has.
MAKSUMOV_B2881_PLAN_FLAG = "oneshot:maksumov_b2881_plan_back_dec16"


def maksumov_b2881_plan_back() -> None:
    import json
    from datetime import date as _date
    from app.routers.production import _carry_manual_quantities, _catalog_snapshot
    from app.services import action_log
    from app.services.people import fold_name

    title = "Qo'lda yozilgan reja qaytarildi · Maksumov Sanjar — B2881"
    day = _date(2026, 12, 16)
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=MAKSUMOV_B2881_PLAN_FLAG).first():
            return
        first = db.query(AppSetting).filter_by(key=MAKSUMOV_B2881_LABOR_FLAG).first()
        if first is None or not (first.value or "").startswith("{"):
            print("[startup] Maksumov B2881 plan: the labor one-shot has not run — waiting")
            return
        done = {int(r[0]): float(r[2]) for r in json.loads(first.value).get("done") or []}
        w = fold_name("Maksumov Sanjar")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1 or not done:
            why = f"brigadir — {len(units)} ta mos, {len(done)} ta qator"
            db.add(AppSetting(key=MAKSUMOV_B2881_PLAN_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Maksumov B2881 plan: nothing done — {why}")
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        after = _catalog_snapshot(db, m.id)
        before = [({**d, "labor_time": done[d["id"]]} if d["id"] in done else d)
                  for d in after]
        carried = _carry_manual_quantities(db, m.id, before, after, since=day)
        db.add(AppSetting(key=MAKSUMOV_B2881_PLAN_FLAG, value=json.dumps(
            {"at": datetime.now(timezone.utc).isoformat(), "lines": len(done),
             "carried": carried})))
        action_log.record_system(
            "shopfloor", "production.override_set", target_kind="override",
            target_id=f"{m.id}:{day}", target_name=m.name, unit_id=m.id, day=day,
            details=[("work_center", "B2881"), ("lines", len(done)),
                     ("carried_values", carried)],
            reason="B2881: qo'lda yozilgan reja ertalabki qatorlarga qaytarildi (one-shot 2026-12-16)")
        db.commit()
        print(f"[startup] Maksumov B2881 plan: {carried} typed values carried back")
        _dm_report("ok", title, status=f"{carried} ta qo'lda yozilgan qiymat qaytarildi",
                   notes=[("ℹ️", f"{len(done)} ta pozitsiya, 16.12 dan.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Maksumov B2881 plan failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── 16 Dec 2026: B2881's two midday ПЛАН edits taken back to the morning's ──
# The carry (maksumov_b2881_plan_back) moved every typed value back onto the
# morning's labor, including two Maksumov Sanjar typed at midday ON THE CUT
# labor: BISKONTE (F00000133) 20 → 179 at labor 195.61, and TRI SHOK
# (S00000133) 2 → 10. On the morning labor (1917 / 613) they read ~9× the
# work, so B2881 did not come back to the morning's 112 %. The operator asked
# for the plan the brigadir typed for 112 %: the morning's 20 and 2. A value
# changed again since (not 179 / 10) is left alone and reported.
MAKSUMOV_B2881_MIDDAY_FLAG = "oneshot:maksumov_b2881_midday_plan_dec16"
MAKSUMOV_B2881_MIDDAY = (           # (qty_key, line name, now, morning)
    ("F00000133", "biskonte", 179.0, 20.0),
    ("S00000133", "tri shok", 10.0, 2.0),
)


def maksumov_b2881_midday_plan() -> None:
    import json
    from datetime import date as _date
    from app.models import PPLineDaily
    from app.services import action_log
    from app.services.people import fold_name

    title = "Kunduzgi reja ertalabkiga qaytarildi · Maksumov Sanjar — B2881"
    day = _date(2026, 12, 16)
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=MAKSUMOV_B2881_MIDDAY_FLAG).first():
            return
        w = fold_name("Maksumov Sanjar")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=MAKSUMOV_B2881_MIDDAY_FLAG, value=f"refused: {why}"))
            db.commit()
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        rows = db.query(PPLineDaily).filter(
            PPLineDaily.manager_id == m.id, PPLineDaily.date == day,
            PPLineDaily.work_center == "B2881").all()
        done, skipped = [], []
        for code, name, now, morning in MAKSUMOV_B2881_MIDDAY:
            hits = [r for r in rows
                    if (r.qty_key or "").strip().upper() == code
                    and (r.line_key or "").lower().startswith(name + "|")
                    and r.plan_override is not None]
            match = [r for r in hits if abs(float(r.plan_override) - now) < 1e-6]
            if len(match) != 1:
                skipped.append([code, [(r.line_key, float(r.plan_override)) for r in hits]])
                continue
            match[0].plan_override = morning
            done.append([code, match[0].line_key, now, morning])
        db.add(AppSetting(key=MAKSUMOV_B2881_MIDDAY_FLAG, value=json.dumps(
            {"at": datetime.now(timezone.utc).isoformat(), "done": done,
             "skipped": skipped}, ensure_ascii=False)))
        if done:
            action_log.record_system(
                "shopfloor", "production.override_set", target_kind="override",
                target_id=f"{m.id}:{day}", target_name=m.name, unit_id=m.id, day=day,
                changes=[("plan", d[2], d[3]) for d in done],
                details=[("work_center", "B2881"),
                         ("lines", ", ".join(f"{d[0]} {d[1]}" for d in done))],
                reason="B2881: kunduzgi ПЛАН ertalabki qiymatga qaytarildi (one-shot 2026-12-16)")
        db.commit()
        print(f"[startup] Maksumov B2881 midday plan: {len(done)} back, {len(skipped)} skipped")
        _dm_report("ok" if done and not skipped else "fail", title,
                   status=f"{len(done)} ta ПЛАН ertalabkiga qaytarildi",
                   rows=[("✅", f"{d[0]} · {d[1]}", [f"{d[2]:g} → {d[3]:g}"]) for d in done]
                        + [("⚠️", f"{s[0]} — o'tkazildi", [str(s[1])]) for s in skipped])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Maksumov B2881 midday plan failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── 16 Dec 2026: 33 new positions for Abdukarimov Sanjar's cell A1871 ──
# The operator sent «lyuks boks.xlsx» (cell, faza, SAP code, name, Трудоемкость)
# and asked to open them in Abdukarimov Sanjar's catalog. Each line goes through
# THE create core (`routers.production._create_catalog_line`), so it is dated
# from the shift in progress, Latin-coded, archive-checked and re-joined to the
# фаза rows already stored. A line already live at the same code and Команда is
# left alone; one in the archive is reported, never duplicated.
ABDUKARIMOV_A1871_FLAG = "oneshot:abdukarimov_a1871_lines_dec16"
ABDUKARIMOV_A1871_WC = "A1871"
ABDUKARIMOV_A1871_LINES = (         # (faza, SAP code, name, Трудоемкость)
    (20, "F00002715", "Draje assorti lyuks", 60),
    (20, "F00002714", "Keks assorti lyuks", 144),
    (20, "F00002728", "Kukis assorti lyuks", 62),
    (20, "F00002713", "Pecheni assorti nabor lyuks", 180),
    (60, "F00002719", "Plitka dubayskiy shokolad lyuks", 24),
    (20, "F00002716", "Varene assorti nabor lyuks", 110),
    (60, "F00002725", "Mini turbichka so sgushenko lyuks", 9),
    (60, "F00002724", "Mini turbichka so fistashkoviye lyuks", 9),
    (60, "F00002726", "Oreshki lyuks", 18),
    (60, "F00002723", "Orexoviy tart lyuks", 12),
    (100, "F00001548", "Mishka pirog PP", 60),
    (60, "F00001550", "TV chiya chernosliv PP", 60),
    (100, "F00001547", "Vishnoviy pirog PP", 60),
    (60, "F00001549", "TV klyukva pirog PP", 60),
    (80, "F00001551", "Yablochniy pirog PP", 60),
    (100, "F00001546", "Vish yabl pirog PP", 60),
    (60, "F00001544", "Rogalik orex PP", 60),
    (80, "F00001543", "Rogalik vishnya PP", 60),
    (60, "F00001529", "Lochira PP", 60),
    (60, "F00001531", "Biskonti PP", 60),
    (60, "F00001538", "Beze pecheniye PP", 60),
    (60, "F00001545", "Sushki PP", 60),
    (100, "F00001530", "Oreshki PP", 60),
    (60, "F00001539", "Kunjitniy pecheniye PP", 60),
    (60, "F00001537", "Apelsin pecheniye PP", 60),
    (60, "F00001534", "Kofe pecheniye PP", 60),
    (100, "F00001542", "Yablochniy pecheniye(1.p) PP", 60),
    (60, "F00001541", "Funduk pecheniye (2.p) PP", 60),
    (60, "F00001528", "Keta PP", 60),
    (80, "F00001535", "Mindal pecheniye (1.p) PP", 60),
    (100, "F00001536", "Ovsyanka pecheniya (1.p) PP", 60),
    (60, "F00001532", "Detskiy qorasi(1.p) PP", 60),
    (60, "F00001540", "Pecheni fistashka PP", 60),
)


def abdukarimov_a1871_lines() -> None:
    import json
    from fastapi import HTTPException
    from app.models import PPProduct
    from app.services.people import fold_name
    from app.routers.production import CatalogCreateBody, _create_catalog_line

    title = "Yangi pozitsiyalar · Abdukarimov Sanjar — A1871"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=ABDUKARIMOV_A1871_FLAG).first():
            return
        w = fold_name("Abdukarimov Sanjar")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=ABDUKARIMOV_A1871_FLAG, value=f"refused: {why}"))
            db.commit()
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        mid = units[0].id
        added, skipped = [], []
        for faza, code, name, labor in ABDUKARIMOV_A1871_LINES:
            live = db.query(PPProduct).filter(
                PPProduct.manager_id == mid, PPProduct.active.is_not(False),
                PPProduct.sap_code == code,
                PPProduct.work_center == ABDUKARIMOV_A1871_WC).first()
            if live:
                skipped.append([code, "bor"])
                continue
            try:
                _create_catalog_line(db, CatalogCreateBody(
                    manager_id=mid, sap_code=code, name=name,
                    work_center=ABDUKARIMOV_A1871_WC, op=str(faza).zfill(4),
                    labor_time=float(labor)))
                added.append(code)
            except HTTPException as exc:
                db.rollback()
                skipped.append([code, str(exc.detail)])
        db.add(AppSetting(key=ABDUKARIMOV_A1871_FLAG, value=json.dumps(
            {"at": datetime.now(timezone.utc).isoformat(), "unit": mid,
             "added": added, "skipped": skipped}, ensure_ascii=False)))
        db.commit()
        print(f"[startup] Abdukarimov A1871: {len(added)} added, {len(skipped)} skipped")
        _dm_report("ok" if not skipped else "fail", title,
                   status=f"{len(added)} ta pozitsiya qo'shildi",
                   rows=[("⚠️", f"{s[0]} — o'tkazildi", [s[1]]) for s in skipped])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Abdukarimov A1871 failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── 16 Dec 2026: B2881's lines switched to «SAP» on «Manba» ──────────────────
# The operator, after B2881's «SAP reja» was brought to the brigadir's units
# (pp_calc.STEP_DIV / STEP_GRAMS, v4.896.x): «for this team change the source
# to the SAP from manual». Every SAP-coded line of Maksumov Sanjar's B2881 is
# marked «SAP» from today — what pressing «SAP» on each row does — and with
# `sap_qty.LOCK_WCS` back its ПЛАН reads the line's «SAP reja», read-only.
# Code-less lines stay «Qo'lda»; his other teams are untouched.
MAKSUMOV_B2881_SAP_FLAG = "oneshot:maksumov_b2881_source_sap_dec16"


def maksumov_b2881_source_sap() -> None:
    import json
    from app.services import action_log, cell_archive, pp_catalog, sap_qty
    from app.services.pp_calc import daily_key, is_local_key, line_keys
    from app.services.people import fold_name

    title = "«Manba» → SAP · Maksumov Sanjar — B2881"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=MAKSUMOV_B2881_SAP_FLAG).first():
            return
        w = fold_name("Maksumov Sanjar")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name) == w or fold_name(m.name).startswith(w + " ")]
        if len(units) != 1:
            why = f"brigadir — {len(units)} ta mos"
            db.add(AppSetting(key=MAKSUMOV_B2881_SAP_FLAG, value=f"refused: {why}"))
            db.commit()
            _dm_report("fail", title, rows=[("⚠️", "Topilmadi", [why])])
            return
        m = units[0]
        today = cell_archive.today()
        prods = pp_catalog.at(db, m.id, today).lines
        keys = line_keys(prods)
        pp_catalog.lock(db, [m.id], ns=pp_catalog.NS_QTY, shared=True)
        marked, already = [], 0
        for p in prods:
            if (p.work_center or "") != "B2881":
                continue
            k = daily_key(p.sap_code, p.name)
            if is_local_key(k) or not keys.get(p.id):
                continue
            if sap_qty.set_line(db, m.id, "B2881", k, keys[p.id], True, today):
                marked.append(f"{k} · {keys[p.id]}")
            else:
                already += 1
        db.add(AppSetting(key=MAKSUMOV_B2881_SAP_FLAG, value=json.dumps(
            {"at": datetime.now(timezone.utc).isoformat(), "from": today.isoformat(),
             "marked": len(marked), "already": already}, ensure_ascii=False)))
        action_log.record_system(
            "shopfloor", "production.sap_line_set", target_kind="sap_line",
            target_id=f"{m.id}:B2881", target_name=m.name, unit_id=m.id, day=today,
            changes=[("source", "manual", "SAP")],
            details=[("work_center", "B2881"), ("from", str(today)),
                     ("lines", len(marked)), ("already", already)],
            reason="B2881: «Manba» SAP ga o'tkazildi (one-shot 2026-12-16)")
        db.commit()
        print(f"[startup] Maksumov B2881 source SAP: {len(marked)} marked, {already} already")
        _dm_report("ok", title, status=f"{len(marked)} ta pozitsiya SAP ga o'tkazildi",
                   notes=[("ℹ️", f"{today:%d.%m} dan; ПЛАН «SAP reja» dan o'qiladi, ФАКТ qo'lda.")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Maksumov B2881 source SAP failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── 16 Dec: «KRU auditlari» — whoever opened «Auditlar»' KRU tab opens the new page
# The operator, 2026-12-16: «Build one specific page for KRU audits» — and,
# asked, «new page, take KRU off /audits». KRU's tab could be opened by the
# page key `audits` (a role tick, a personal or account grant, a special
# role), except by a fines writer who is no admin of the page (a
# technologist: the technical kind only). Each of those is copied onto
# `kru-audits` once — a copy, so «Auditlar» keeps them all. Under a flag.
KRU_AUDITS_GRANTS_FLAG = "oneshot:kru_audits_grants_dec16"


def kru_audits_grants() -> None:
    from app.models import ProfilePermission, SpecialRoleCap, UserCapability
    from app.permissions import get_page_access, set_page_access

    OLD, NEW = "page.view.audits", "page.view.kru-audits"
    FINES, ADMIN = "audits.fines", "page.admin.audits"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=KRU_AUDITS_GRANTS_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("kru-audits", []))
        added_roles = [r for r in matrix.get("audits", []) if r not in roles]
        matrix["kru-audits"] = roles + added_roles

        copied = {}
        for model, holder_col in ((ProfilePermission, "profile_key"), (UserCapability, "telegram_id")):
            col = getattr(model, holder_col)
            caps: dict = {}
            for h, cap, mode in (db.query(col, model.capability, model.mode)
                                 .filter(model.capability.in_([OLD, NEW, FINES, ADMIN]))):
                caps.setdefault(h, {})[cap] = mode
            n = 0
            for h, c in caps.items():
                if c.get(OLD) != "grant" or NEW in c:
                    continue
                if c.get(FINES) == "grant" and c.get(ADMIN) != "grant":
                    continue                  # a technologist never saw KRU
                scope = (db.query(model.scope).filter(col == h, model.capability == OLD).scalar()) or "all"
                db.add(model(**{holder_col: h}, capability=NEW, mode="grant", scope=scope,
                             granted_by="KRU auditlari (16.12)"))
                n += 1
            copied[model.__tablename__] = n
        n_roles = 0
        for rid, scope in (db.query(SpecialRoleCap.role_id, SpecialRoleCap.scope)
                           .filter(SpecialRoleCap.capability == OLD).all()):
            if not db.query(SpecialRoleCap).filter_by(role_id=rid, capability=NEW).first():
                db.add(SpecialRoleCap(role_id=rid, capability=NEW, scope=scope or "all"))
                n_roles += 1
        copied["special_roles"] = n_roles
        db.add(AppSetting(key=KRU_AUDITS_GRANTS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the grants and the flag with the matrix
        print(f"[startup] kru-audits grants: roles + {added_roles or 'none'}, copied {copied}")
        from app.telegram_bot import _ROLE_LABELS
        _dm_report("ok", "«KRU auditlari» — alohida sahifa ochildi",
                   status="KRU auditlari «Auditlar»dan o'z sahifasiga ko'chdi; KRU yorlig'ini ochganlarga yangi sahifa ham ochildi",
                   rows=[("➕", "Rollar", [_ROLE_LABELS["uz"].get(r, r) for r in added_roles] or "faqat adminlar"),
                         ("👤", "Shaxsiy ruxsatlar", str(copied.get("profile_permissions", 0) + copied.get("user_capabilities", 0))),
                         ("🧩", "Maxsus rollar", str(n_roles))])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] kru-audits grants failed: {exc}")
        _dm_report("fail", "«KRU auditlari» ruxsatlari ko'chirilmadi", error=exc)
    finally:
        db.close()


# ── 19 Dec: «KRU auditlari» opens to every brigadir, their own unit only ────
# The operator, 2026-12-19: «open KRU Auditlar page in quality app for all
# supervisors, they have just see not edit, just see the scores of their own».
# The role tick on the page matrix; the router holds a brigadir to `m:<unit>`
# and refuses «Yangilash» (routers/kru_audits._own). Once, under a flag.
KRU_AUDITS_SUPERVISORS_FLAG = "oneshot:kru_audits_supervisors_dec19"


def kru_audits_supervisors() -> None:
    from app.permissions import get_page_access, set_page_access

    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=KRU_AUDITS_SUPERVISORS_FLAG).first():
            return
        matrix = get_page_access(db)
        roles = list(matrix.get("kru-audits", []))
        added = [] if "supervisor" in roles else ["supervisor"]
        matrix["kru-audits"] = roles + added
        db.add(AppSetting(key=KRU_AUDITS_SUPERVISORS_FLAG, value=datetime.now(timezone.utc).isoformat()))
        set_page_access(db, matrix)          # commits the flag with the matrix
        print(f"[startup] kru-audits opened to supervisors: + {added or 'nothing (already open)'}")
        _dm_report("ok", "«KRU auditlari» brigadirlarga ochildi",
                   status="Har bir brigadir faqat o'z bo'linmasining ballarini ko'radi, tahrirlay olmaydi",
                   rows=[("➕", "Qo'shildi", "Brigadir" if added else "allaqachon ochiq edi")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] kru-audits supervisors failed: {exc}")
        _dm_report("fail", "«KRU auditlari» brigadirlarga ochilmadi", error=exc)
    finally:
        db.close()


# ── 17 Dec: Artikova Masuda's second-shift team A1280 = a copy of A1281 ─────
# The operator, 2026-12-17: «open new team for Artikova Masuda for her workload
# file, and copy all her products from A1281 team … the new team should be
# A1280 … same SAP code, phase, names, labor time, everything», and «it should
# not add to her avg load because it's her 2 shift». Every ACTIVE A1281 line of
# her unit (38 on 17 Dec, all Опер. 0020) is copied field for field to Команда
# A1280 — code, name, Faza, Трудоемкость, SAP switch, letter, unit, container
# capacities — placed after her last line in A1281's order; A1281's register
# row (штатка, capacity) too, if it has one. The catalog is frozen first, so
# the team stands from the shift in progress and no past day changes. A1280 is
# kept OUT of her unit's totals by `services/wc_off_total.py` (`OFF`).
ARTIKOVA_A1280_FLAG = "oneshot:artikova_a1280_from_a1281_dec17"
ARTIKOVA_A1280_SRC = "A1281"
ARTIKOVA_A1280_DST = "A1280"


def artikova_a1280_from_a1281() -> None:
    from sqlalchemy import func
    from app.models import PPProduct, PPWorkCenter
    from app.services import action_log, pp_catalog
    from app.services.people import fold_name

    title = "Artikova Masuda · yangi jamoa A1280 (A1281 nusxasi, 2-smena)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": ARTIKOVA_A1280_FLAG})
        if db.query(AppSetting).filter_by(key=ARTIKOVA_A1280_FLAG).first():
            db.rollback()
            return
        want = fold_name("Artikova Masuda").replace("kh", "x")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name).replace("kh", "x") == want]
        if len(units) != 1:
            print(f"[startup] Artikova A1280: {len(units)} units match — nothing changed")
            _dm_report("warn", title + " — berilmadi",
                       rows=[("🔎", "«Artikova Masuda» bo'limlari", [m.name for m in units] or "topilmadi")],
                       open=_REPORT_PRODUCTION)
            return
        mid = units[0].id
        pp_catalog.lock(db, [mid])
        src = (db.query(PPProduct)
               .filter(PPProduct.manager_id == mid, PPProduct.active.is_(True),
                       func.upper(func.trim(PPProduct.work_center)) == ARTIKOVA_A1280_SRC)
               .order_by(PPProduct.sort_order, PPProduct.id).all())
        have = (db.query(PPProduct.id)
                .filter(PPProduct.manager_id == mid,
                        func.upper(func.trim(PPProduct.work_center)) == ARTIKOVA_A1280_DST)
                .count())
        if not src or have:
            why = ("A1281 da faol pozitsiya yo'q" if not src
                   else f"A1280 da allaqachon {have} ta pozitsiya bor")
            db.add(AppSetting(key=ARTIKOVA_A1280_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Artikova A1280: nothing done — {why}")
            _dm_report("warn", title + " — berilmadi", rows=[("⚠️", "Sabab", [why])],
                       open=_REPORT_PRODUCTION)
            return
        eff = pp_catalog.freeze(db, mid, "A1280 = A1281 copy (one-shot)")
        top = (db.query(func.max(PPProduct.sort_order))
               .filter(PPProduct.manager_id == mid).scalar()) or 0
        fields = ("sap_code", "name", "op", "labor_time", "auto_fill", "wc_group", "uom",
                  "cap_yellow", "cap_round", "cap_grey", "cap_bucket", "cap_box")
        for i, p in enumerate(src, start=1):
            db.add(PPProduct(manager_id=mid, work_center=ARTIKOVA_A1280_DST,
                             sort_order=top + i, active=True,
                             **{f: getattr(p, f) for f in fields}))
        wc_note = "yo'q"
        w_src = (db.query(PPWorkCenter)
                 .filter(PPWorkCenter.manager_id == mid,
                         func.upper(func.trim(PPWorkCenter.code)) == ARTIKOVA_A1280_SRC).first())
        w_dst = (db.query(PPWorkCenter)
                 .filter(PPWorkCenter.manager_id == mid,
                         func.upper(func.trim(PPWorkCenter.code)) == ARTIKOVA_A1280_DST).first())
        if w_src is not None and w_dst is None:
            db.add(PPWorkCenter(manager_id=mid, code=ARTIKOVA_A1280_DST, shtatka=w_src.shtatka,
                                capacity=w_src.capacity, sort_order=w_src.sort_order,
                                active=w_src.active))
            wc_note = f"shtatka {w_src.shtatka}"
        db.add(AppSetting(key=ARTIKOVA_A1280_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        action_log.record_system(
            "catalog", "catalog.copy_team",
            target_kind="catalog", target_id=f"{mid}:{ARTIKOVA_A1280_DST}:{len(src)}",
            target_name=f"{len(src)} × {ARTIKOVA_A1280_SRC} → {ARTIKOVA_A1280_DST}", unit_id=mid,
            details=[("rows", len(src)), ("from", eff.isoformat())],
            reason="Operator, 2026-12-17: Artikova Masuda's 2nd-shift team A1280 = A1281's lines")
        print(f"[startup] Artikova A1280: unit {mid}, {len(src)} lines copied from "
              f"{ARTIKOVA_A1280_SRC}, from {eff}; register row: {wc_note}")
        _dm_report("ok", title,
                   status=f"{len(src)} ta pozitsiya A1280 da, {eff.isoformat()} dan",
                   rows=[("📦", "Nusxa", [f"{p.sap_code} · {p.name}" for p in src]),
                         ("🏭", "A1281 sozlamasi (shtatka)", [wc_note])],
                   notes=[("ℹ️", "A1280 bo'limning umumiy ko'rsatkichlariga (o'rtacha yuklama, "
                                 "Общ.трудаёмкост, ΣN, загрузка) qo'shilmaydi — 2-smena.")],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Artikova A1280 failed: {exc}")
        _dm_report("fail", title + " — berilmadi", error=exc)
    finally:
        db.close()


# ── 17 Dec (2): Artikova Masuda's SECOND unit, on shift 2, with team A1280 ──
# The operator, 2026-12-17, after A1280 was copied into her shift-1 unit: «open
# for her a 2nd workload file and it should go to the 2nd shift. And put her
# name in 2 shift too and put A1280 team in the 2nd shift and remove it from
# the 1 shift». So:
#   * a new unit «Artikova Masuda» on shift 2, on her plant, загрузка ON,
#     id = the next free managers.id, no Verifix tie (the sync leaves an
#     untied unit alone, as it does Almaty's), a browser login made for it;
#   * every active A1280 line of her shift-1 unit is copied into it field for
#     field (A1281's own copy, made this morning), with today's SAP figures
#     re-joined from the stored files;
#   * those A1280 lines are ARCHIVED on the shift-1 unit (kept, restorable),
#     the catalog frozen first, so the change counts from the shift in progress.
ARTIKOVA_SHIFT2_FLAG = "oneshot:artikova_shift2_unit_dec17"


def artikova_shift2_unit() -> None:
    from datetime import date as _date
    from sqlalchemy import func
    from app import web_auth
    from app.models import PPProduct
    from app.services import action_log, pp_catalog
    from app.services.people import fold_name

    title = "Artikova Masuda · 2-smena bo'limi (A1280)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": ARTIKOVA_SHIFT2_FLAG})
        if db.query(AppSetting).filter_by(key=ARTIKOVA_SHIFT2_FLAG).first():
            db.rollback()
            return
        want = fold_name("Artikova Masuda").replace("kh", "x")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name).replace("kh", "x") == want]
        one = [m for m in units if m.shift == 1]
        if len(units) != 1 or len(one) != 1:
            why = f"«Artikova Masuda» bo'limlari: {[(m.id, m.name, m.shift) for m in units]}"
            db.add(AppSetting(key=ARTIKOVA_SHIFT2_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Artikova shift 2: nothing done — {why}")
            _dm_report("warn", title + " — berilmadi", rows=[("⚠️", "Sabab", [why])],
                       open=_REPORT_PRODUCTION)
            return
        src_unit = one[0]
        mid1 = src_unit.id
        pp_catalog.lock(db, [mid1])
        lines = (db.query(PPProduct)
                 .filter(PPProduct.manager_id == mid1, PPProduct.active.is_(True),
                         func.upper(func.trim(PPProduct.work_center)) == "A1280")
                 .order_by(PPProduct.sort_order, PPProduct.id).all())
        if not lines:
            why = "1-smena bo'limida A1280 pozitsiyasi yo'q"
            db.add(AppSetting(key=ARTIKOVA_SHIFT2_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            _dm_report("warn", title + " — berilmadi", rows=[("⚠️", "Sabab", [why])],
                       open=_REPORT_PRODUCTION)
            return
        new_id = int(db.query(func.coalesce(func.max(Manager.id), 0)).scalar() or 0) + 1
        unit = Manager(id=new_id, name=src_unit.name, shift=2, archived=False,
                       zagruzka_on=True, factory_id=src_unit.factory_id)
        db.add(unit)
        db.flush()
        web_auth.ensure_login(db, f"supervisor:{new_id}")
        fields = ("sap_code", "name", "work_center", "op", "labor_time", "auto_fill",
                  "wc_group", "uom", "cap_yellow", "cap_round", "cap_grey", "cap_bucket",
                  "cap_box")
        for i, p in enumerate(lines, start=1):
            db.add(PPProduct(manager_id=new_id, sort_order=i, active=True,
                             **{f: getattr(p, f) for f in fields}))
        # off the shift-1 unit: archived, never deleted
        eff = pp_catalog.freeze(db, mid1, "A1280 → shift-2 unit (one-shot)")
        now = datetime.now(timezone.utc)
        for p in lines:
            p.active = False
            p.archived_at = now
            p.archived_by = "system · A1280 → 2-smena"
            p.archived_from = eff
        db.add(AppSetting(key=ARTIKOVA_SHIFT2_FLAG, value=f"unit {new_id} · {now.isoformat()}"))
        db.commit()
        rejoin = {}
        try:
            from app.routers.production import _rejoin_lines
            pairs = {(p.sap_code, "A1280") for p in lines if (p.sap_code or "").strip()}
            rejoin = _rejoin_lines(db, new_id, pairs, since=_date(2026, 12, 17),
                                   commit=True, force=True)
        except Exception as exc:  # noqa: BLE001 — the unit stands; SAP fills on the next upload
            db.rollback()
            rejoin = {"error": str(exc)[:200]}
        try:
            from app.services import cell_register
            cell_register.after_commit()
        except Exception:  # noqa: BLE001
            pass
        action_log.record_system(
            "catalog", "unit.created_shift2",
            target_kind="profile", target_id=f"supervisor:{new_id}",
            target_name=src_unit.name, unit_id=new_id, unit_name=src_unit.name,
            details=[("shift", 2), ("lines", len(lines)), ("from_unit", mid1),
                     ("archived_from", eff.isoformat())],
            reason="Operator, 2026-12-17: Artikova Masuda's 2nd-shift unit with team A1280")
        print(f"[startup] Artikova shift 2: unit {new_id} made, {len(lines)} A1280 lines moved "
              f"from unit {mid1} (archived there from {eff}); SAP rejoin {rejoin}")
        _dm_report("ok", title,
                   status=f"Yangi bo'lim №{new_id} (2-smena) · {len(lines)} ta pozitsiya A1280 da",
                   rows=[("🏭", "1-smena bo'limi №" + str(mid1), [f"A1280 arxivlandi, {eff.isoformat()} dan"]),
                         ("🔁", "SAP (17.12 dan)", [str(rejoin)])],
                   notes=[("ℹ️", "Brigadir o'z Telegramida bu bo'limni ko'rishi uchun profilni "
                                 "unga biriktirish kerak (Profillar).")],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Artikova shift 2 failed: {exc}")
        _dm_report("fail", title + " — berilmadi", error=exc)
    finally:
        db.close()


# ── 17 Dec: a guest profile for Soy Tatyana — the Quality app, read-only ────
# The operator, 2026-12-17: «Create a profile for SOY TATYANA VILGELMOVNA,
# connect her to her verifix profile and open quality app for her with view
# only permission. Hide anything outside of it. Create a guest profile but
# first turn off all permissions which guests get by default.» and, a minute
# later, «Hide concerns from her also».
#
# Read off production first (the report door, 17 Dec): no profile of that name
# existed; Verifix holds ONE working person of it — id 4067, «Директор
# департамента по контролю качества»; the guest role opened «downtime» alone;
# the Quality app on the launcher is /quality /concerns /audits /defects /brak,
# plus /kru-audits and /hub-tasks, which the stored layout does not place and
# so sit in their coded home (utils/navLayout.js).
#
# On the POSITION (Hasan's shape — «block all permissions» meant on him, not on
# the 29 other guests): `page.view` at «all» on the five Quality screens whose
# reader can change nothing there — «Sifat» (export and a re-read of the sheet
# only), «Auditlar» (fines need `audits.fines`), «KRU auditlari» (a re-read
# only), «Nuqsonlar» (a guest at «all» reads, never edits — routers/defects
# `_viewer`), «Brak hisoboti» (its re-read is the page admin's); a DENY on every
# page the guest role opens now; every other entry cleared. Left closed:
# «Murojaatlar» (concerns — the operator's word) and «Hub vazifalari», where
# whoever opens the page creates and edits Hub tasks — no view-only form there.
# Tied to Verifix 4067 by hand (`tie_by_hand`), only while that record still
# reads as her and is working; its own transaction, so a refusal never loses
# the profile. Once, under its flag; a live guest of that name is reused.
SOY_FLAG = "oneshot:guest_soy_tatyana_quality_dec17"
SOY_NAME = "Soy Tatyana Vilgelmovna"
SOY_VFX_ID = "4067"
SOY_PAGES = ("quality", "audits", "kru-audits", "defects", "brak")
SOY_CLOSED = ("concerns", "hub-tasks")


def guest_soy_quality() -> None:
    from app import capabilities, web_auth
    from app.identity import profile_key
    from app.permissions import get_page_access
    from app.services import org_chart, verifix_org, verifix_sync
    from app.services.people import fold_name

    title = "Soy Tatyana · mehmon, «Sifat» faqat ko'rish"
    by = "system (one-shot 2026-12-17)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": SOY_FLAG})
        if db.query(AppSetting).filter_by(key=SOY_FLAG).first():
            db.rollback()
            return
        want = fold_name(SOY_NAME)
        same = [p for p in db.query(RoleProfile).filter(
                    RoleProfile.role == "guest", RoleProfile.ended_on.is_(None)).order_by(RoleProfile.id).all()
                if fold_name(p.name) == want]
        if len(same) > 1:
            db.rollback()
            print(f"[startup] Soy guest: {len(same)} guests of that name — nothing changed")
            _dm_report("warn", title + " — berilmadi",
                       rows=[("🔎", "Shu nomdagi mehmon profillari", [f"{p.name} · guest:{p.id}" for p in same])],
                       notes=[("👉", "Ortiqchasini o'chiring — keyingi ishga tushishda qayta uriniladi.")],
                       open=_REPORT_PERMS)
            return
        made = not same
        prof = same[0] if same else RoleProfile(role="guest", name=SOY_NAME)
        if made:
            db.add(prof)
            db.flush()
        key = profile_key("guest", prof.id)
        web_auth.ensure_login(db, key)            # a no-op where the profile has one
        grants = {capabilities.page_cap(p): "all" for p in SOY_PAGES}
        baseline = sorted(org_chart.page_baseline("guest", get_page_access(db)))
        denies = sorted({capabilities.page_cap(p) for p in baseline if p not in SOY_PAGES}
                        | {capabilities.page_cap(p) for p in SOY_CLOSED if p in baseline})
        extra = sorted(set(capabilities.perms_for_profile(db, key)) - set(grants) - set(denies))
        capabilities.apply_profile_perms(db, [key], grants=grants, denies=denies, revokes=extra,
                                         actor_name=by, commit=False)
        db.add(AppSetting(key=SOY_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] Soy guest: {key} ({'created' if made else 'existing'}), "
              f"granted {sorted(grants)}, denied {denies or '—'}, cleared {extra or '—'}")

        # Verifix — its own transaction, so a refusal there never loses the profile.
        try:
            org, _at = verifix_org.stored(db)
            e = ((org or {}).get("emps") or {}).get(SOY_VFX_ID)
            if prof.vfx_employee_id:
                vfx = ("avvaldan bog'langan" if prof.vfx_employee_id == SOY_VFX_ID
                       else f"boshqa Verifix yozuviga bog'langan ({prof.vfx_employee_id}) — tekshiring")
            elif not org:
                vfx = "Verifix hali o'qilmagan — profil sahifasida bog'lang"
            elif not e:
                vfx = f"Verifix'da {SOY_VFX_ID} topilmadi — profil sahifasida bog'lang"
            elif fold_name(e.get("name")) != want or e.get("status") != "W":
                vfx = (f"{SOY_VFX_ID} endi «{e.get('name')}» ({e.get('status')}) — bog'lanmadi, "
                       f"profil sahifasida bog'lang")
            else:
                verifix_sync.tie_by_hand(db, "profile", prof.id, SOY_VFX_ID, by=by)
                db.commit()
                vfx = f"✅ {e.get('name')} · {SOY_VFX_ID}"
        except verifix_sync.Refused as r:
            db.rollback()
            vfx = f"bog'lanmadi: {r.message}"
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            print(f"[startup] Soy guest verifix tie failed: {exc}")
            vfx = "xato — profil sahifasida bog'lang"
        print(f"[startup] Soy guest verifix: {vfx}")

        _dm_report("ok", title,
                   status="Profil yaratildi" if made else "Mavjud profil sozlandi",
                   rows=[("🪪", "Profil", _report_who(prof)),
                         ("👁", "Faqat ko'rish", ["Sifat", "Auditlar", "KRU auditlari",
                                                  "Nuqsonlar", "Brak hisoboti"]),
                         ("🙈", "Yopiq qoldi", ["Murojaatlar", "Hub vazifalari (faqat ko'rish rejimi yo'q)"]),
                         ("🚫", "Mehmonga standart ochiq, unga yopildi", denies or ["—"]),
                         ("🧹", "Olib tashlangan", extra or ["—"]),
                         ("🔗", "Verifix", [vfx])],
                   notes=[("👉", "U botdagi /login orqali ismini topib profilni oladi yoki admin profil "
                                "sahifasida «Yangi parol yaratish» bilan brauzer loginini beradi.")],
                   open=_report_open(prof))
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Soy guest failed: {exc}")
        _dm_report("fail", title + " — berilmadi", error=exc)
    finally:
        db.close()


# ── F00002329 at A2751 — each phase line its own step (2026-12-18) ─────────
# `pp_calc.OWN_STEP_PAIRS`: Мадлен классический в упаковке's 0040 and 0060
# lines at A2751 (Talipova Mamura's unit) both read the day's SUM of the two
# steps (18.12: 30 + 40 = 70, 14.12: 50 + 30 = 80). The pair is re-joined once
# from 14.12 for every unit whose snapshot holds it, so each line reads its
# own step. Nothing is deleted; a typed figure stays on top.
F2329_OWN_STEP_FLAG = "oneshot:f00002329_a2751_own_steps_dec18"


def f2329_a2751_own_steps() -> None:
    from datetime import date as _date
    from app.models import PPDaily
    from app.routers.production import _rejoin_lines

    title = "SAP reja · F00002329 / A2751 — har faza o'z rejasi, 14 dekabrdan"
    day, sku, wc = _date(2026, 12, 14), "F00002329", "A2751"
    db = SessionLocal()
    try:
        if db.query(AppSetting).filter_by(key=F2329_OWN_STEP_FLAG).first():
            return
        mids = sorted({m for (m,) in db.query(PPDaily.manager_id).filter(
            PPDaily.date >= day, PPDaily.sap_code == sku,
            PPDaily.work_center == wc).distinct().all() if m is not None})
        done = []
        for mid in mids:
            res = _rejoin_lines(db, mid, {(sku, wc)}, since=day, commit=False, force=True)
            done.append((mid, res.get("days", 0)))
        db.add(AppSetting(key=F2329_OWN_STEP_FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        print(f"[startup] F00002329 A2751 own steps: {done}")
        _dm_report("ok", title, status=f"{len(mids)} brigadir",
                   notes=[("ℹ️", "0040 qatori — 0040 rejasi, 0060 qatori — 0060 rejasi (yig'indi emas).")])
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] F00002329 A2751 own steps failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
    finally:
        db.close()


# ── 18 Dec: Artikova Masuda's night cell 2812 → her shift-2 unit (A1280) ────
# The operator, 2026-12-18, on why her shift-1 row stays red on /zagruzka after
# the 17 Dec split: «yes move it too please i mean davomat». The split moved
# her night team's WORK (A1280) to the shift-2 unit (№32), but a worker's hours
# go to the unit of their Verifix CELL, and every one of her cells stayed on
# the shift-1 unit (№2) — so ~24 night workers' hours (~170 h a day, read off
# production 14–16 Dec) still stood against the shift-1 unit's output, and A
# fell 7–24 points under P.
#
# Cell 2812 is her NIGHT cell — everybody in it on «20-00 до 08-00» — and the
# shift-2 unit is untied from Verifix, so the sync leaves a cell there alone
# (`verifix_sync`: a cell whose unit is untied is never suggested back). So:
#   * its SAP code A1281 → A1280: A1281 is shared with the day cell 2811 and a
#     shared team follows no single cell (`catalog_refusal`); A1280 is the night
#     team's own copy, archived on №2, live on №32;
#   * its brigadir → №32, DATED from №32's next opening (tonight's night is
#     shift-day 18.12), not the cell form's «later of the two openings» (№2's
#     tomorrow morning): 2812 has nobody on the day shift, so nothing of №2's
#     running day leaves with it.
# 2811's 7 night workers and 7313's 1 stay on №2 — they sit in day cells;
# moving them into 2812 on Verifix (HR) brings them along by itself.
ARTIKOVA_NIGHT_CELL_FLAG = "oneshot:artikova_2812_to_shift2_dec18"


def artikova_night_cell_to_shift2() -> None:
    from app.models import Cell
    from app.services import action_log, catalog_refusal, cell_links, cell_register
    from app.services.latin_code import latin_code
    from app.services.people import fold_name

    title = "Artikova Masuda · 2812 → 2-smena bo'limi (davomat)"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"),
                   {"k": ARTIKOVA_NIGHT_CELL_FLAG})
        if db.query(AppSetting).filter_by(key=ARTIKOVA_NIGHT_CELL_FLAG).first():
            db.rollback()
            return

        def refuse(why: str) -> None:
            db.rollback()
            db.add(AppSetting(key=ARTIKOVA_NIGHT_CELL_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Artikova 2812: nothing done — {why}")
            _dm_report("warn", title + " — berilmadi", rows=[("⚠️", "Sabab", [why])],
                       open=_REPORT_PRODUCTION)

        want = fold_name("Artikova Masuda").replace("kh", "x")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name).replace("kh", "x") == want]
        one = [m for m in units if m.shift == 1]
        two = [m for m in units if m.shift == 2]
        if len(one) != 1 or len(two) != 1:
            return refuse(f"bo'limlar: {[(m.id, m.shift) for m in units]}")
        mid1, mid2 = one[0].id, two[0].id
        cell = db.query(Cell).filter(Cell.verifix_code == "2812").with_for_update().first()
        if cell is None or cell.archived_at is not None:
            return refuse("2812 yacheykasi topilmadi")
        if cell.manager_id != mid1:
            return refuse(f"2812 №{cell.manager_id} bo'limida, №{mid1} emas")
        if cell_register.norm_code(cell.sap_code or "") != "A1281":
            return refuse(f"2812 SAP kodi {cell.sap_code}, A1281 emas")
        old_code = cell.sap_code
        cell.sap_code = latin_code("A1280")
        db.flush()
        eff, eff_at = cell_links.opening(db, mid2)
        bad = catalog_refusal.shared_positions(db, cell, mid2, day=eff)
        if bad is not None:
            return refuse(f"katalog: {getattr(bad, 'message', bad)}")
        ev = cell_links.record(db, cell, "manager_id", mid2, src="manual",
                               by="system · 2812 → 2-smena",
                               vfx={"sap_code_at_request": cell.sap_code},
                               effective_from=eff, effective_at=eff_at)
        db.add(AppSetting(key=ARTIKOVA_NIGHT_CELL_FLAG,
                          value=f"2812 → unit {mid2} from {eff.isoformat()} · event "
                                f"{getattr(ev, 'id', None)}"))
        db.commit()
        try:
            cell_register.after_commit()
        except Exception:  # noqa: BLE001
            pass
        action_log.record_system(
            "cells", "cell.unit_night_to_shift2",
            target_kind="cell", target_id=str(cell.id), target_name="2812",
            unit_id=mid2, unit_name=two[0].name,
            details=[("sap_code", f"{old_code} → A1280"), ("from_unit", mid1),
                     ("to_unit", mid2), ("effective_from", eff.isoformat())],
            reason="Operator, 2026-12-18: Artikova Masuda's night workers' attendance "
                   "to her shift-2 unit")
        print(f"[startup] Artikova 2812: A1281 → A1280, unit {mid1} → {mid2} from {eff}")
        _dm_report("ok", title,
                   status=f"2812: №{mid1} → №{mid2} (2-smena), {eff.strftime('%d.%m')} dan",
                   rows=[("🔁", "SAP kodi", [f"{old_code} → A1280"]),
                         ("🌙", "Davomat", ["2812 dagi tungi ishchilar soati 2-smena bo'limiga"])],
                   notes=[("ℹ️", "2811 dagi 7 ta va 7313 dagi 1 ta tungi ishchi 1-smenada "
                                 "qoladi — Verifix'da 2812 ga o'tkazilsa, o'zi ergashadi.")],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Artikova 2812 failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)


# 2026-12-18 (afternoon) — the operator's answers on Artikova Masuda's split
# (docs/data-fixes.md «Artikova Masuda's shift split from 17 Dec»): the split
# counts from the shift-day 17 Dec (the first A1280 plan/fact on №32), not 18;
# 2812 has NO leader at night («we'll assign the leader later»); the «Odam soni»
# typed under A1281 · B on №2 is 2812's people, counted on №32 already; and the
# cell «should stay manual» — №32 held untied from Verifix by hand, the queued
# «2812 → №2» suggestion and the rename of №2 (which would break the two units'
# pairing by name, `unit_twins`) dismissed. Works whether the morning's move
# (event for 18 Dec) is still waiting or has landed.
ARTIKOVA_FROM17_FLAG = "oneshot:artikova_split_from_dec17"
ARTIKOVA_SPLIT_DAY = date(2026, 12, 17)


def artikova_split_from_dec17() -> None:
    from datetime import time as _time, timedelta
    from zoneinfo import ZoneInfo

    from sqlalchemy import and_, or_

    from app.models import Cell, PPWorkCenterDaily, VerifixSyncItem, VerifixTie
    from app.services import (action_log, catalog_refusal, cell_links, cell_register,
                              verifix_sync)
    from app.services.people import fold_name

    title = "Artikova Masuda · 2-smena 17.12 dan"
    tz = ZoneInfo("Asia/Tashkent")
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"),
                   {"k": ARTIKOVA_FROM17_FLAG})
        if db.query(AppSetting).filter_by(key=ARTIKOVA_FROM17_FLAG).first():
            db.rollback()
            return

        def refuse(why: str) -> None:
            db.rollback()
            db.add(AppSetting(key=ARTIKOVA_FROM17_FLAG, value=f"refused: {why}"[:250]))
            db.commit()
            print(f"[startup] Artikova from 17 Dec: nothing done — {why}")
            _dm_report("warn", title + " — berilmadi", rows=[("⚠️", "Sabab", [why])],
                       open=_REPORT_PRODUCTION)

        want = fold_name("Artikova Masuda").replace("kh", "x")
        units = [m for m in db.query(Manager).filter(Manager.archived.is_(False)).all()
                 if fold_name(m.name).replace("kh", "x") == want]
        one = [m for m in units if m.shift == 1]
        two = [m for m in units if m.shift == 2]
        if len(one) != 1 or len(two) != 1:
            return refuse(f"bo'limlar: {[(m.id, m.shift) for m in units]}")
        mid1, mid2 = one[0].id, two[0].id
        cell = db.query(Cell).filter(Cell.verifix_code == "2812").with_for_update().first()
        if cell is None or cell.archived_at is not None:
            return refuse("2812 yacheykasi topilmadi")
        if cell.manager_id not in (mid1, mid2):
            return refuse(f"2812 №{cell.manager_id} bo'limida")
        if cell_register.norm_code(cell.sap_code or "") != "A1280":
            return refuse(f"2812 SAP kodi {cell.sap_code}, A1280 emas")
        eff = ARTIKOVA_SPLIT_DAY
        eff_at = datetime.combine(eff, _time(17, 0), tzinfo=tz)   # the night of 17 Dec opens
        bad = catalog_refusal.shared_positions(db, cell, mid2, day=eff)
        if bad is not None:
            return refuse(f"katalog: {getattr(bad, 'message', bad)}")

        # 1 · the brigadir from the shift-day 17 Dec. Recorded as not yet due and
        # landed by `apply_due`, the minute job's own path (the letter settled,
        # `letter_before` kept for the catalog follow); a still-waiting 18 Dec
        # event is REPLACED by it, a landed one stays and reads the same unit.
        was_unit = cell.manager_id
        ev = cell_links.record(db, cell, "manager_id", mid2, src="manual",
                               by="system · 2812 → 2-smena (17.12)",
                               effective_from=eff, effective_at=eff_at,
                               now=eff_at - timedelta(seconds=1))
        landed = cell_links.apply_due(db)
        # 2 · nobody runs 2812 at night until the operator names a leader.
        leader_was = cell.leader_id
        cell_links.record(db, cell, "leader_id", None, src="manual",
                          by="system · 2812: tungi lider keyin",
                          effective_from=eff, effective_at=datetime.now(timezone.utc))
        # 3 · №2's A1281 · B «Odam soni» on 17 and 18 Dec — 2812's people, on №32.
        dropped = []
        for o in (db.query(PPWorkCenterDaily)
                  .filter(PPWorkCenterDaily.manager_id == mid1,
                          PPWorkCenterDaily.date.in_([eff, eff + timedelta(days=1)]))
                  .all()):
            if (cell_register.norm_code(o.work_center or "") == "A1281"
                    and (o.wc_group or "").upper() == "B"):
                dropped.append(f"{o.date:%d.%m} A1281·B={o.people}")
                db.delete(o)
        # 4 · Verifix: №32 held untied by hand (the sync never suggests its
        # cells back to №2), and the two queued suggestions dismissed.
        by = "system · Artikova 2-smena"
        try:
            verifix_sync.tie_by_hand(db, "unit", mid2, None, by=by)
        except Exception:  # noqa: BLE001 — no stored Verifix read: write the hold itself
            t = db.query(VerifixTie).filter_by(kind="unit", our_id=mid2).first()
            if t is None:
                db.add(VerifixTie(kind="unit", our_id=mid2, vfx_id=verifix_sync.UNTIED,
                                  how="untied", by_name=by))
            else:
                t.vfx_id, t.how, t.by_name = verifix_sync.UNTIED, "untied", by
        dismissed = []
        now = datetime.now(timezone.utc)
        for it in (db.query(VerifixSyncItem)
                   .filter(VerifixSyncItem.status == "open",
                           or_(and_(VerifixSyncItem.kind == "brigadir_differs",
                                    VerifixSyncItem.key == f"cell:{cell.id}"),
                               and_(VerifixSyncItem.kind == "rename",
                                    VerifixSyncItem.key.in_([f"unit:{mid1}", f"unit:{mid2}"]))))
                   .all()):
            it.status, it.decided_at, it.decided_by = "dismissed", now, by
            it.note = "Operator 2026-12-18: 2812 stays on the shift-2 unit; both units keep one name"
            dismissed.append(f"{it.kind} {it.key}")
        db.add(AppSetting(key=ARTIKOVA_FROM17_FLAG,
                          value=(f"2812 unit {was_unit} → {mid2} from {eff} · event "
                                 f"{getattr(ev, 'id', None)} · leader {leader_was} → none · "
                                 f"pins {dropped} · dismissed {dismissed}")[:900]))
        db.commit()
        try:
            cell_register.after_commit()
        except Exception:  # noqa: BLE001
            pass
        if landed or ev is not None:
            try:
                from app.services import catalog_follow, leader_follow
                catalog_follow.kick()
                leader_follow.kick()
            except Exception:  # noqa: BLE001 — the minute sweeps follow anyway
                pass
        action_log.record_system(
            "cells", "cell.unit_night_to_shift2",
            target_kind="cell", target_id=str(cell.id), target_name="2812",
            unit_id=mid2, unit_name=two[0].name,
            details=[("from_unit", was_unit), ("to_unit", mid2), ("effective_from", eff.isoformat()),
                     ("leader_was", leader_was), ("pins_dropped", ", ".join(dropped) or None),
                     ("verifix", f"№{mid2} untied by hand; dismissed: {', '.join(dismissed) or '—'}")],
            reason="Operator, 2026-12-18: the split counts from 17 Dec; 2812 has no leader at "
                   "night; №2's A1281 · B people are 2812's; the cell stays manual")
        print(f"[startup] Artikova: 2812 → №{mid2} from {eff}, leader {leader_was} → none, "
              f"pins {dropped}, dismissed {dismissed}")
        _dm_report("ok", title,
                   status=f"2812: №{mid2} (2-smena) {eff.strftime('%d.%m')} dan",
                   rows=[("🌙", "2812", [f"№{was_unit} → №{mid2}, {eff:%d.%m} kechasidan",
                                         "Boshqaruvchi: yo'q (keyin tayinlanadi)"]),
                         ("👥", "Odam soni №2", dropped or ["A1281 · B — yo'q edi"]),
                         ("🔗", "Verifix", [f"№{mid2} qo'lda bog'lanmagan"] + (dismissed or []))],
                   open=_REPORT_PRODUCTION)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] Artikova from 17 Dec failed: {exc}")
        _dm_report("fail", title + " — xato", error=exc)
# 2026-12-18 — the old demo world (a `demo` schema of its own, a process of its
# own, the `demo.brigadir` login) is REMOVED; test profiles live in `public`
# (app/test_world.py). Its schema is dropped whole and the one `public` row it
# wrote — the Telegram members list — deleted. Idempotent, so no flag: a second
# run finds nothing to drop.
DEMO_WORLD_SCHEMA = "demo"
DEMO_WORLD_SETTINGS = ("demo_world_members",)


def drop_demo_world_schema() -> None:
    db = SessionLocal()
    try:
        if db.get_bind().dialect.name != "postgresql":
            return
        db.execute(text("SET LOCAL lock_timeout = '10s'"))
        had = db.execute(text("SELECT to_regnamespace(:s)"), {"s": DEMO_WORLD_SCHEMA}).scalar()
        db.execute(text(f'DROP SCHEMA IF EXISTS "{DEMO_WORLD_SCHEMA}" CASCADE'))
        gone = db.execute(text("DELETE FROM app_settings WHERE key = ANY(:keys)"),
                          {"keys": list(DEMO_WORLD_SETTINGS)}).rowcount
        db.commit()
        if had or gone:
            print(f"[startup] demo world dropped: schema={'yes' if had else 'none'}, settings={gone}")
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] demo world drop failed: {exc}")
    finally:
        db.close()
