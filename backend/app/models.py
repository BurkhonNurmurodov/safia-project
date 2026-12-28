from sqlalchemy import Column, Index, Integer, BigInteger, Boolean, String, Numeric, Float, Date, DateTime, LargeBinary, Text, ForeignKey, func, text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from app.database import Base


class Factory(Base):
    """A physical plant. The company now runs more than one, so every page that
    reports production reality needs to say WHICH plant it is reporting on.

    The factory dimension is deliberately attached in exactly ONE place — a
    supervisor unit's ``managers.factory_id`` — and everything else derives from
    there: a cell follows its supervisor, a leader follows their unit, a
    downtime/quality row follows the supervisor its name resolves to. Storing it
    twice would let a cell claim factory A while the supervisor running it sits
    in factory B, and there is no correct way to render that.

    Names are per-language like every other DB-held name (Russian is what the
    plant actually fills in and is the display fallback — see
    ``utils/cellName.js``). ``sort_order`` fixes the tab order on the six
    factory-aware pages, so it never depends on insertion order or on an id.
    """
    __tablename__ = "factories"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    # Short human code shown in dense places (tabs on a 390px phone, exports).
    code       = Column(String, nullable=False, unique=True)
    name_uz      = Column(String, nullable=True)
    name_uz_cyrl = Column(String, nullable=True)
    name_ru      = Column(String, nullable=True)
    name_en      = Column(String, nullable=True)
    sort_order = Column(Integer, nullable=False, server_default="0", default=0)
    # Archived factories keep their supervisors (and therefore their history)
    # but stop appearing as a tab — same "archive, never delete, once it holds
    # data" rule the supervisor units follow.
    archived   = Column(Boolean, nullable=False, server_default="false", default=False)
    # The test plant (2026-12-18, docs/test-profiles.md): every row tied to it
    # is hidden from real requests and shown alone to the test profiles
    # (app/test_world.py). Set by «Test profillar» only.
    is_test    = Column(Boolean, nullable=False, server_default="false", default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Manager(Base):
    """A supervisor unit. Doubles as the supervisor *profile* in the admin
    Profiles tab: id IS the Verifix file id attendance uploads are keyed by.
    Archived units keep their history but disappear from registration pickers
    and dashboards (units with data are archived instead of deleted)."""
    __tablename__ = "managers"

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    shift = Column(Integer)  # 1 or 2
    archived = Column(Boolean, default=False, nullable=False)
    # THE factory dimension (see Factory). Nullable so a newly seeded unit is
    # never silently attributed to the wrong plant: an unassigned supervisor is
    # visible only on the «All factories» tab, where an admin can see it needs
    # assigning, rather than padding some factory's numbers.
    factory_id = Column(Integer, ForeignKey("factories.id"), nullable=True, index=True)
    # 2026-10-04 (the operator's directive), the brigadir's twin of
    # `role_profiles.leader_kind`: is the person a BRIGADIR on Verifix
    # ("supervisor") or running the unit while Verifix lists them under another
    # job ("acting")? NULL = not determined. `services/supervisor_kind.py` is THE
    # definition; the meta says who set it and what Verifix said.
    supervisor_kind      = Column(String(12), nullable=True)
    supervisor_kind_meta = Column(JSONB, nullable=True)
    # 2026-10-04: is this unit's загрузка calculated at all? OFF = the unit takes
    # no part in it — `build_metrics_list` (every загрузка table, Overview, the
    # brigadir profile, /summary), the shift report and /zagruzka-cell leave it
    # out; nothing is deleted. Every unit that existed that day was switched ON
    # (`startup.add_manager_kind_columns`); a unit created later starts OFF until
    # somebody says its загрузка counts.
    zagruzka_on = Column(Boolean, nullable=False, server_default="false", default=False)
    # 2026-10-12 (Verifix live sync): the brigadir's Verifix employee id — THE
    # tie (`services/verifix_sync.py`), promoted once from
    # supervisor_kind_meta.vfx.id — and what the sync last saw of them.
    vfx_employee_id = Column(String(32), nullable=True, index=True)
    vfx_meta        = Column(JSONB, nullable=True)
    # The unit's earlier spellings, kept when the Verifix sync renames it —
    # the sheet-era rows (headcount, downtime, production) are keyed by the
    # sheet's spelling and resolve through `name_map.sheet_alias_map`.
    name_aliases    = Column(JSONB, nullable=True)

    attendance = relationship("Attendance", back_populates="manager")
    comments = relationship("Comment", back_populates="manager")


class Attendance(Base):
    __tablename__ = "attendance"

    id = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=False)
    date = Column(Date, nullable=False)
    worker_name = Column(String)
    job_title = Column(String)
    schedule = Column(String)
    clock_in_out = Column(String)
    hours_worked = Column(Numeric(10, 4))
    early_arrival_min = Column(Numeric(10, 2))
    effective_hours = Column(Numeric(10, 4))
    # 2026-08-01: which production cell («Код подразделения») the row came from,
    # set by the single-file «Davomat» upload. NULL on rows from the older
    # per-supervisor verifix files — those days simply group under "no cell".
    verifix_code = Column(String, nullable=True, index=True)
    # 2026-08-14: the unit's OWN brigadir. They clock in with no «Код
    # подразделения», so no cell routes their row to a supervisor — the single-
    # file upload matches them by NAME instead (see _cellless_by_manager). The
    # flag is what keeps them OFF the load: their job title is whatever the HR
    # export happens to spell, and a blank one would otherwise be counted by the
    # "no title + hours" fallback in is_direct_role.
    is_supervisor = Column(Boolean, nullable=False, server_default="false", default=False)
    # 2026-08-30: one worker-day SPLIT across two of the unit's own cells. The
    # supervisor names the split on /staff; the platform then has to count the
    # person once, not twice, so each half carries the FRACTION of a person it
    # represents — pro-rata by the hours placed in that cell, the two halves
    # summing to exactly 1.0.
    #
    # NULL means ONE WHOLE PERSON: every row that predates this, and every
    # unsplit row forever after. The readers spell that as
    # ``1.0 if hc_weight is None else float(hc_weight)`` rather than defaulting
    # the column, because a stored 1.0 would be indistinguishable from "somebody
    # split this worker and the other half is missing".
    #
    # Float and NOT Numeric on purpose: hours_worked is Numeric(10,4), so
    # SQLAlchemy hands it back as Decimal and every reader already wraps it in
    # float(). A Decimal summed into a float accumulator — which is what every
    # headcount total on this platform is — raises TypeError, and the one place
    # it would surface is inside a KPI nobody re-reads by hand.
    hc_weight = Column(Float, nullable=True)
    # The PRIMARY row's attendance.id, set only on the SECONDARY row of a split
    # pair — so the pair is walkable in one direction and there is exactly one
    # row that owns the worker-day. NULL on every normal row AND on the primary
    # row of a split; "is this the second half" is therefore a NOT NULL test and
    # never a comparison against a sentinel. Indexed because the /staff cell
    # editor looks the secondary up by its primary on every save.
    split_of  = Column(Integer, nullable=True, index=True)

    manager = relationship("Manager", back_populates="attendance")


class SheetSource(Base):
    __tablename__ = "sheet_sources"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, unique=True, nullable=False)  # 'quality' | 'ontime' | 'leaders' (source/shift_report retired 2026-11-17)
    sheet_id = Column(String, nullable=False)


class Comment(Base):
    __tablename__ = "comments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=False)
    date = Column(Date, nullable=False)
    text = Column(Text)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    author_telegram_id = Column(BigInteger, nullable=True)
    # Author PROFILE key ("role:id"). The profile owns the comment: any account
    # holding it — including a successor after handover — may edit/delete, while
    # the same account switched into a DIFFERENT profile may not. NULL rows
    # predate the column and fall back to author_telegram_id.
    author_profile = Column(String, nullable=True, index=True)
    author_name = Column(String, nullable=True)

    manager = relationship("Manager", back_populates="comments")


class ProductionData(Base):
    __tablename__ = "production_data"

    id = Column(Integer, primary_key=True, autoincrement=True)
    manager_name = Column(String, nullable=False, index=True)
    date = Column(String(10), nullable=False)   # "DD.MM.YYYY"
    prod_plan = Column(Numeric(14, 4), default=0.0)
    prod_actual = Column(Numeric(14, 4), default=0.0)

    __table_args__ = (UniqueConstraint("manager_name", "date", name="uq_production_manager_date"),)


class HeadcountData(Base):
    __tablename__ = "headcount_data"

    id = Column(Integer, primary_key=True, autoincrement=True)
    manager_name = Column(String, nullable=False, index=True)
    date = Column(String(10), nullable=False)
    official_hc = Column(Numeric(10, 2), default=0.0)

    __table_args__ = (UniqueConstraint("manager_name", "date", name="uq_headcount_manager_date"),)


class DowntimeData(Base):
    __tablename__ = "downtime_data"

    id = Column(Integer, primary_key=True, autoincrement=True)
    manager_name = Column(String, nullable=False, index=True)
    date = Column(String(10), nullable=False)
    # Every shift-report category is a column PAIR: the wait stopped the cell
    # («тўхтаганда» → total_minutes / by_category) or it did not («тўхтамаганда»
    # → the _ns pair below). One row carries both halves for a (brigadir, date);
    # the Ojidaniya page shows one half per tab.
    total_minutes = Column(Numeric(10, 4), default=0.0)
    by_category = Column(JSONB, default=dict)
    total_minutes_ns = Column(Numeric(10, 4), default=0.0)
    by_category_ns = Column(JSONB, default=dict)

    __table_args__ = (UniqueConstraint("manager_name", "date", name="uq_downtime_manager_date"),)


class LeaderChecklist(Base):
    """One leader's daily checklist submission, parsed from the leaders Google
    Sheet ("Data" tab); columns are resolved by header in sheets_reader, because
    the form gains questions and shifts everything to their right. The whole
    table is wiped and reloaded on each admin refresh, so no unique constraint —
    a leader may legitimately submit twice for the same day, and both rows count."""
    __tablename__ = "leader_checklists"

    id = Column(Integer, primary_key=True, autoincrement=True)
    date = Column(String(10), nullable=False, index=True)   # ISO "YYYY-MM-DD" — the day reported on
    supervisor = Column(String, nullable=False, index=True)  # brigadir («Бригадир ФИО»)
    leader = Column(String, nullable=False, index=True)      # («Name», else the brigadir's branch column)
    completion = Column(Numeric(6, 2), default=0.0)          # 0–100, weighted score straight from the sheet
    tasks = Column(JSONB, default=list)                      # [{id, done, answered, photo, reason}]
    # The form's own submission identity. submitted_at is the wall-clock moment the
    # leader filed the checklist — compared against `date`, it exposes the ones
    # backfilled a day or more after the shift they describe.
    submission_id = Column(String, nullable=True, index=True)
    submitted_at = Column(DateTime, nullable=True)


class LeaderLateRequest(Base):
    """A supervisor's request to count one leader-day that the shift-1 submission
    window voided (see routers/leaders.py), and the admin decision on it.

    Keyed by (leader, day), NOT by submission row: leader_checklists is wiped and
    reloaded on every sheet refresh, so anything keyed to a row id would lose its
    decision on the next sync. The leader is held BOTH ways — the profile id when
    the name resolved to one (the person, immune to the sheet's spelling) and the
    raw sheet spelling as the fallback for a leader who never resolved, so a day
    can still be opened for them.

    One live row per (leader, day): a rejected request may be re-filed, and the
    re-file replaces it. `status` is pending → approved | rejected; an approved
    row makes the day count at its full checklist score while still flagging it
    as late, which is the whole point of the flow (the day is opened, not
    laundered)."""
    __tablename__ = "leader_late_requests"

    id = Column(Integer, primary_key=True, autoincrement=True)
    date = Column(String(10), nullable=False, index=True)   # the REPORTED day
    leader_profile_id = Column(Integer, nullable=True, index=True)  # role_profiles.id
    leader_name = Column(String, nullable=False)            # raw sheet spelling
    manager_id = Column(Integer, nullable=True, index=True)  # the unit that owns the day
    status = Column(String, nullable=False, default="pending", index=True)

    # Why the day should count. Required — an opened day has to explain itself.
    reason = Column(Text, nullable=False)
    requested_by_profile = Column(String, nullable=True)     # "supervisor:12"
    requested_by_name = Column(String, nullable=True)
    requested_by_telegram = Column(BigInteger, nullable=True)
    requested_at = Column(DateTime(timezone=True), server_default=func.now())

    decided_by_name = Column(String, nullable=True)
    decided_by_telegram = Column(BigInteger, nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)


class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String, primary_key=True)
    value = Column(String, nullable=False)


class UiPref(Base):
    """Per-profile UI preferences (table column visibility/order, …). Keyed by
    the viewer's ACTIVE profile key ("role:id"); accounts without a bound
    profile degrade to "acct:<telegram id>" so persistence still works."""
    __tablename__ = "ui_prefs"

    profile_key = Column(String, primary_key=True)
    pref_key = Column(String, primary_key=True)
    value = Column(String, nullable=False)  # JSON blob


class Admin(Base):
    """Telegram IDs with admin rights. Seeded once from ADMIN_TELEGRAM_ID in
    .env (comma-separated); after that the table is the source of truth and
    .env changes are ignored. An empty table re-seeds on next startup, so a
    lockout is always recoverable from .env."""
    __tablename__ = "admins"

    id = Column(Integer, primary_key=True, autoincrement=True)
    telegram_id = Column(BigInteger, unique=True, nullable=False, index=True)
    # Seeded admins have no telegram_users row, so their bot-DM language lives here
    # (kept in sync with the dashboard via POST /api/auth/language). See _get_user_lang.
    language = Column(String, default="uz")  # uz | uz_cyrl | ru | en
    # The admin RoleProfile this account claimed (via /adminreg or backfill).
    # One admin profile — one account; NULL only transiently for legacy rows
    # until backfill_role_profiles links them.
    profile_id = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SuperAdmin(Base):
    """The platform's OWNERS among the admins, by account (2026-11-27,
    services/admin_guard.py). Never named to a regular admin: no screen lists
    this table and no response to a non-owner carries it. Seeded once
    (startup.seed_owners); a change is a deliberate edit, never a screen."""
    __tablename__ = "super_admins"

    telegram_id = Column(BigInteger, primary_key=True)
    added_at = Column(DateTime(timezone=True), server_default=func.now())


class AdminBlock(Base):
    """A right an OWNER switched off for a regular admin (2026-11-27,
    services/admin_guard.py): `target` is that admin's account id as text, or
    "*" for every regular admin, later ones included; `capability` a catalog
    key (`page.view.<page>` for any page). Never applies to an owner."""
    __tablename__ = "admin_blocks"

    target     = Column(String, primary_key=True)
    capability = Column(String, primary_key=True)
    created_by = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RegistrationNotice(Base):
    """One row per admin notification message sent for a pending registration.
    The stored text + message_id let the panel edit every admin's message with
    the outcome once a decision is made; rows are deleted after that."""
    __tablename__ = "registration_notices"

    id                 = Column(Integer, primary_key=True, autoincrement=True)
    target_telegram_id = Column(BigInteger, nullable=False, index=True)  # the registrant
    role_ref           = Column(Integer, nullable=True, index=True)      # telegram_user_roles.id the notice is about
    admin_telegram_id  = Column(BigInteger, nullable=False)
    message_id         = Column(BigInteger, nullable=False)
    text               = Column(Text, nullable=False)
    created_at         = Column(DateTime(timezone=True), server_default=func.now())


class BotUpdateSeen(Base):
    """The Telegram updates this bot has already handled — the webhook's memory
    that survives a restart. Telegram sends an update again when it got no 200 in
    time (the 8 Oct report: a repeat 60 s after an update still running), and a
    process remembers only its own: the repeat that lands in the NEXT worker of a
    deploy swap ran the command or the button a second time. Pruned after two
    days (`routers/webhook._recorded_before`)."""
    __tablename__ = "bot_updates_seen"

    update_id = Column(BigInteger, primary_key=True, autoincrement=False)
    seen_at   = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class ApprovalNotice(Base):
    """One row per admin notification message sent for a pending staff/HR request
    (edit/delete request, bulk-delete batch, or HR document). Mirrors
    RegistrationNotice but generalised across request kinds: the stored text +
    message_id let any decision path edit every admin's message with the outcome
    and drop its buttons; rows are deleted once the decision is recorded.

    Registrations keep their own RegistrationNotice table — this one covers the
    kinds that previously had no Telegram message tracking at all."""
    __tablename__ = "approval_notices"

    id                = Column(Integer, primary_key=True, autoincrement=True)
    kind              = Column(String, nullable=False)      # edit_request | edit_batch | hr_document
    ref               = Column(String, nullable=False, index=True)  # request id / batch token / doc id
    admin_telegram_id = Column(BigInteger, nullable=False)
    message_id        = Column(BigInteger, nullable=False)
    text              = Column(Text, nullable=False)
    created_at        = Column(DateTime(timezone=True), server_default=func.now())


class TelegramUser(Base):
    """One row per Telegram account (the person). The roles the person holds
    live in telegram_user_roles — a user may hold several (e.g. supervisor of
    two units). The legacy role/role_id/status columns mirror the most recent
    registration only; all reads go through telegram_user_roles."""
    __tablename__ = "telegram_users"

    id = Column(Integer, primary_key=True)
    telegram_id = Column(BigInteger, unique=True, nullable=False, index=True)
    username = Column(String, nullable=True)
    full_name = Column(String, nullable=False)
    tg_name = Column(String, nullable=True)  # Telegram account name (first+last), refreshed on login
    role    = Column(String, nullable=False)   # LEGACY mirror — see class docstring
    role_id = Column(Integer, nullable=True)   # LEGACY mirror — see class docstring
    phone   = Column(String, nullable=True)
    language = Column(String, default="uz")  # uz | ru | en
    status = Column(String, default="pending")  # LEGACY mirror — see class docstring
    active_role_ref = Column(Integer, nullable=True)  # telegram_user_roles.id last used in the web app
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    approved_at = Column(DateTime(timezone=True), nullable=True)
    last_seen = Column(DateTime(timezone=True), nullable=True)
    # Can the bot actually DM this account? Set when Telegram permanently
    # refuses a notification (never pressed /start, blocked the bot, account
    # deleted) and cleared by the next delivered one. Without it a bell row
    # with no DM behind it is invisible — the failure only ever reached the
    # server log, which nobody reads (see routers/profiles.py "DM" column).
    dm_failed_at = Column(DateTime(timezone=True), nullable=True)
    dm_error     = Column(String, nullable=True)


class TelegramUserRole(Base):
    """One role instance held (or requested) by a Telegram user. A user may
    hold any mix, including several instances of the same role pointing at
    different units/slots. full_name is the role-scoped display name: the
    unit (manager) name for supervisors, the slot name for shift-managers,
    the person's own name for top-managers."""
    __tablename__ = "telegram_user_roles"

    id = Column(Integer, primary_key=True, autoincrement=True)
    telegram_id = Column(BigInteger, nullable=False, index=True)
    role    = Column(String, nullable=False)   # top-manager | shift-manager | supervisor
    role_id = Column(Integer, nullable=True)   # supervisor→managers.id | shift-manager→slot 1-4 | top-manager→null
    full_name = Column(String, nullable=False)
    # Canonical key of the PROFILE this registration claimed ("role:id" — see
    # app/identity.py). A profile is a person: several accounts may hold the
    # same one and they are all that person, so every people-list, assignment
    # and row-level permission keys off this, never off the row's own id.
    # Derivable for supervisor/shift-manager/top-manager/guest (role_id IS the
    # profile), but NOT for leaders — their role_id is the unit and the profile
    # was matched by name string, which silently broke on any rename. Stamped
    # at claim time; NULL only for rows a backfill could not resolve.
    profile_key = Column(String, nullable=True, index=True)
    status = Column(String, default="pending")  # pending | approved | rejected
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    approved_at = Column(DateTime(timezone=True), nullable=True)

    # One registration per (account, profile) — but "profile" is not role_id for
    # leaders: theirs is the UNIT, shared by every leader profile in it, so a
    # single (telegram_id, role, role_id) key allowed an account exactly ONE
    # leader profile per unit and silently swallowed the second claim. Leaders
    # are keyed on the profile they claimed; everyone else keeps the old key
    # (their role_id IS the profile). Live DBs get the same shape from
    # startup.migrate_leader_role_uniqueness.
    # Both predicates are given per dialect: a dialect that drops the WHERE turns
    # a partial index into a full one, i.e. back into the cap this removes.
    __table_args__ = (
        Index("uq_user_role_instance_nonleader", "telegram_id", "role", "role_id",
              unique=True,
              postgresql_where=text("role <> 'leader'"),
              sqlite_where=text("role <> 'leader'")),
        Index("uq_user_role_leader_profile", "telegram_id", "profile_key",
              unique=True,
              postgresql_where=text("role = 'leader' AND profile_key IS NOT NULL"),
              sqlite_where=text("role = 'leader' AND profile_key IS NOT NULL")),
    )


class RoleProfile(Base):
    """An admin-pre-created profile a Telegram user claims at registration.
    Registration never creates identities anymore — users only bind one of
    these to their account. Supervisor profiles are NOT here: they are the
    `managers` rows themselves (managers.id = Verifix file id). role_id
    semantics per role: top-manager/shift-manager role rows point at this
    table's id; leader role rows keep pointing at the supervisor's manager id
    (JWT/Concerns compatibility) and bind to a profile via (manager_id, name).
    Admin profiles are bound via admins.profile_id."""
    __tablename__ = "role_profiles"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    role       = Column(String, nullable=False, index=True)  # top-manager | shift-manager | leader | admin
    name       = Column(String, nullable=False)              # canonical (Uzbek Latin) display name
    # Per-language display names (uz Latin stays in `name`). Nullable — filled
    # in as values become known; migrate_cells_leaders_columns backfills them
    # from any existing name.{canonical} translation overrides.
    name_uz_cyrl = Column(String, nullable=True)
    name_ru      = Column(String, nullable=True)
    name_en      = Column(String, nullable=True)
    shift      = Column(Integer, nullable=True)              # shift-managers only: 1 | 2
    # shift-managers only: the PLANT they run that shift in. NULL = every plant
    # — the pre-factory behaviour, and the default, so nothing moves until an
    # admin assigns one (see services/shift_scope.py). This is not a second
    # copy of the data dimension: managers.factory_id still decides which plant
    # a ROW belongs to; this says where a PERSON works, exactly as `shift` does.
    factory_id = Column(Integer, ForeignKey("factories.id"), nullable=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=True)  # leaders only: their supervisor's unit
    # leaders only (2026-10-04): is this person a LEADER on Verifix, or filling
    # a leader's place while Verifix lists them under another job? "leader" |
    # "acting"; NULL = not determined yet. `services/leader_kind.py` is THE
    # definition — the switch on the profile page writes it, and so did the
    # one-shot Verifix check.
    leader_kind      = Column(String(10), nullable=True)
    # Where that answer came from and what Verifix said, for the profile page:
    # {"src": "verifix" | "manual", "at", "by", "vfx": {...}} — see leader_kind.out.
    leader_kind_meta = Column(JSONB, nullable=True)
    # leaders only (2026-10-05): the shift this leader's CHECKLIST runs on, as a
    # dated timeline — [{"from": "YYYY-MM-DD", "shift": 1 | 2 | null, "at",
    # "by"}], oldest first; null (or no entry yet) = their unit's shift. For a
    # leader whose unit is on one shift while they work the other.
    # `services/leader_shift.py` is THE definition.
    checklist_shift  = Column(JSONB, nullable=True)
    # 2026-10-12 (Verifix live sync, every role): the person's Verifix
    # employee id — THE tie (`services/verifix_sync.py`), promoted once from
    # leader_kind_meta.vfx.id — and what the sync last saw of them (status,
    # job, org unit, hired / dismissed, photo sha).
    vfx_employee_id = Column(String(32), nullable=True, index=True)
    vfx_meta        = Column(JSONB, nullable=True)
    # leaders: the day the checklist obligation and every ranking start — the
    # day the person CLAIMED the profile in the bot (a brigadir's pick: the pick
    # day). NULL = owes as it always did (a profile claimed before 2026-10-12).
    owes_from       = Column(Date, nullable=True)
    # leaders: the first day the person no longer works here («Ishdan chiqdi»,
    # by an admin or a Verifix dismissal). NULL = working. An ended profile
    # keeps every past day and leaves today's pickers and lists.
    ended_on        = Column(Date, nullable=True)
    # Earlier spellings of the name (a Verifix rename accepted on the sync page
    # keeps the old one here), so days filed under it stay the same person.
    name_aliases    = Column(JSONB, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class WebCredential(Base):
    """A username+password login for the browser, keyed by PROFILE.

    The app's own front door is Telegram: ``initData`` proves the caller sits
    inside a genuine WebView, and ``security.py`` re-verifies it on every
    request. Opening the dashboard at production.safiacorporate.uz means that
    proof does not exist, so a password stands in for it.

    The credential belongs to the PROFILE, not to a Telegram account, because a
    profile IS the person (see ``app/identity.py``). Several accounts holding
    one profile share this one login exactly as they already share that
    profile's work, and a generated password is DM'd to every holder. The key
    is the canonical ``"role:id"`` string, so supervisors (``managers.id``) and
    everyone else (``role_profiles.id``) live in one table.

    ``token_version`` is the revocation handle: bumping it invalidates every
    browser session issued for this profile ("sign out everywhere") while
    leaving Telegram sessions alone — those carry no version claim and are
    gated by initData anyway.
    """
    __tablename__ = "web_credentials"

    id              = Column(Integer, primary_key=True, autoincrement=True)
    profile_key     = Column(String, nullable=False, unique=True, index=True)
    # Stored lowercase. The login form folds case before comparing, so a phone
    # keyboard's automatic capital never locks anyone out of their own account.
    username        = Column(String, nullable=False, unique=True, index=True)
    password_hash   = Column(String, nullable=False)
    # A SEALED, reversible copy of the same password (``web_auth.seal_password``).
    # The hash answers "is this the password?"; an admin managing logins also has
    # to answer "what IS it?" — people lose the DM, and the only other answer,
    # "reset it", signs that person out of every browser they are working in.
    # Sealed rather than plaintext because the key is derived from SECRET_KEY,
    # which lives in backend/.env and NOT in the database, so the .sql.gz the
    # dbdump tab mails to Telegram carries ciphertext and nothing more. NULL on
    # credentials last set before this column existed — those read as "unknown"
    # on the profile page, never as a guess.
    password_enc    = Column(String, nullable=True)
    enabled         = Column(Boolean, nullable=False, default=True)
    token_version   = Column(Integer, nullable=False, default=1)
    # Lockout state lives in the DB, not in process memory: an attacker who can
    # cause a restart must not be able to reset the counter.
    failed_attempts = Column(Integer, nullable=False, default=0)
    locked_until    = Column(DateTime(timezone=True), nullable=True)
    last_login_at   = Column(DateTime(timezone=True), nullable=True)
    password_set_at = Column(DateTime(timezone=True), nullable=True)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())


class SigninDevice(Base):
    """One device the browser sign-in has seen (2026-12-07,
    ``services/signin_guard.py``). ``key`` is ``d:<id>`` — the random id the
    page keeps in its own storage and sends as ``X-Device`` — or, for a caller
    that sends none (an old tab, a script), ``n:<hash of address + browser>``.

    Wrong passwords are counted HERE, per device, never per login (the
    operator: «The device, not a single username»): ``fails`` is the run that
    the thresholds read (an alert to every admin at 5, a block at 15), and
    ``fails_total`` every wrong password the device ever typed. The alert sent
    to each admin is EDITED as tries continue — ``alert_msgs`` holds where."""
    __tablename__ = "signin_devices"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    key          = Column(String, nullable=False, unique=True, index=True)
    info         = Column(JSONB, nullable=True)      # the latest description (signin_guard.describe)
    first_seen   = Column(DateTime(timezone=True), server_default=func.now())
    last_seen    = Column(DateTime(timezone=True), nullable=True)
    fails        = Column(Integer, nullable=False, default=0)
    fails_total  = Column(Integer, nullable=False, default=0)
    last_fail_at = Column(DateTime(timezone=True), nullable=True)
    logins       = Column(JSONB, nullable=True)      # {typed name: wrong-password count}
    events       = Column(JSONB, nullable=True)      # the last few things it did, newest last
    marks        = Column(JSONB, nullable=True)      # owners' «not me» / «I did not ask», kept apart
    blocked      = Column(Boolean, nullable=False, default=False)
    blocked_by   = Column(String, nullable=True)     # an admin's name, or "auto"
    blocked_at   = Column(DateTime(timezone=True), nullable=True)
    unblocked_by = Column(String, nullable=True)
    alert_msgs   = Column(JSONB, nullable=True)      # [[chat_id, message_id], …]
    updated_at   = Column(DateTime(timezone=True), nullable=True)


class SigninKnownDevice(Base):
    """A device a profile has signed in from — a sign-in from one NOT here
    sends the profile's holders a «new device» notice with «Not me»."""
    __tablename__ = "signin_known_devices"
    __table_args__ = (UniqueConstraint("profile_key", "device_key", name="uq_signin_known"),)

    id          = Column(Integer, primary_key=True, autoincrement=True)
    profile_key = Column(String, nullable=False, index=True)
    device_key  = Column(String, nullable=False)
    first_at    = Column(DateTime(timezone=True), server_default=func.now())
    last_at     = Column(DateTime(timezone=True), nullable=True)


class SigninRequest(Base):
    """A question the bot asked a profile's holders about a sign-in:
    ``kind`` «reset» — «was it you who asked for a new password?» (Yes / No,
    15 minutes) — or «newdev» — «a new device signed in» (Not me). ``state``
    pending → yes · no · expired (reset) or notme (newdev)."""
    __tablename__ = "signin_requests"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    kind        = Column(String, nullable=False)
    profile_key = Column(String, nullable=False, index=True)
    username    = Column(String, nullable=True)
    device_key  = Column(String, nullable=True)
    info        = Column(JSONB, nullable=True)
    state       = Column(String, nullable=False, default="pending")
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    decided_at  = Column(DateTime(timezone=True), nullable=True)
    decided_by  = Column(BigInteger, nullable=True)
    msgs        = Column(JSONB, nullable=True)       # [[chat_id, message_id], …]


class ProfilePhoto(Base):
    """A profile's avatar, keyed by the canonical profile key like the web
    credential above — several Telegram accounts holding one profile share one
    photo, exactly as they share everything else the profile owns.

    Bytes live in the DB rather than on disk on purpose: the prod checkout is
    hard-reset on every deploy, so server-side files are state that has to be
    remembered about — a DB row survives deploys, restores and the dbdump tab
    for free. Images are re-encoded server-side (Pillow, ≤512px JPEG) before
    they land here, so a row is small and never carries the original upload."""
    __tablename__ = "profile_photos"

    profile_key = Column(String, primary_key=True)
    mime        = Column(String, nullable=False, default="image/jpeg")
    data        = Column(LargeBinary, nullable=False)
    updated_at  = Column(DateTime(timezone=True), server_default=func.now(),
                         onupdate=func.now())


class Bolim(Base):
    """2026-11-23: a BO'LIM — a room of the plant where teams work, named with
    its block and floor («Pirog tayyorlash sexi · A blok · 2-qavat»). The
    operator: logistics must know where each team is located, and one brigadir's
    teams sit in different rooms, buildings and floors. A cell belongs to at
    most one bo'lim (`cells.bolim_id`); the brigadir link is untouched. Seeded
    once from the «Ichki logistika» floor plans (`services/bolims.py`), edited on
    /cells afterwards. Read by the container split («Konteyner taqsimlash»),
    which prints each cell's bo'lim under its workshop name."""
    __tablename__ = "bolims"

    id        = Column(Integer, primary_key=True, autoincrement=True)
    name_uz      = Column(String, nullable=True)
    name_uz_cyrl = Column(String, nullable=True)
    name_ru      = Column(String, nullable=True)
    name_en      = Column(String, nullable=True)
    # The room's own number on the plan («2.07»), when it has one.
    code      = Column(String(16), nullable=True)
    block     = Column(String(8), nullable=True)      # «A», «B»
    floor     = Column(Integer, nullable=True)        # −1 = basement
    # The «Ichki logistika» room this row was seeded from («r9»), so a later
    # read of the plan can find it again. NULL for a bo'lim added by hand.
    sim_room  = Column(String(32), nullable=True, unique=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Cell(Base):
    """A production cell, first-class entity: Verifix code (unique), optional
    SAP code and per-language workshop names, owned by a supervisor unit and,
    optionally, by one leader profile (a leader can own several; leader_id NULL
    = no leader — releasing a cell keeps the row so its metadata survives
    reassignment). manager_id is the primary owner link: a cell always belongs
    to a supervisor, with or without a leader. When a leader owns the cell its
    supervisor follows that leader's unit (kept in sync in profiles.py).

    2026-08-21: the cell also carries its working START and END clock. NULL =
    inherit the shift default of its supervisor's shift (the AppSetting rows
    cell_hours_shift_1 / cell_hours_shift_2); both-or-neither, a half-set pair
    is rejected on write and read as "inherit". Values are Tashkent wall-clock
    "HH:MM" strings, and ``shift_end <= shift_start`` means the window CROSSES
    MIDNIGHT — the duration is always DERIVED, never stored. NOTHING consumes
    these yet: they are a register only (no загрузка, no idle-cell, no
    checklist, no attendance)."""
    __tablename__ = "cells"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    verifix_code = Column(String, nullable=False, unique=True)
    sap_code     = Column(String, nullable=True)
    # Workshop name per language — all nullable until the values are known.
    name_workshop_uz      = Column(String, nullable=True)
    name_workshop_uz_cyrl = Column(String, nullable=True)
    name_workshop_ru      = Column(String, nullable=True)
    name_workshop_en      = Column(String, nullable=True)
    # Owning supervisor unit — a cell may belong to a supervisor with no leader.
    manager_id   = Column(Integer, ForeignKey("managers.id"), nullable=True, index=True)
    # «Boshqaruvchi» — the leader who RUNS the cell: its checklist, the
    # automatic checks, «Ish grafigi», ojidaniya, the concerns box.
    leader_id    = Column(Integer, ForeignKey("role_profiles.id"), nullable=True, index=True)
    # 2026-10-08: «Egasi» — the leader Verifix SEATS in the cell (a working
    # employee with a leader's job whose org unit is this cell). Usually the
    # same person as leader_id, and it moves nothing on its own: no unit, no
    # checklist, no figure follows it. The two leader KPIs («Kadrlar
    # qo'nimsizligi», «Ishchi havotirlari») are to read it. Filled once from
    # Verifix (services/cell_owner_pass.py), set by hand on /cells afterwards.
    # owner_meta: {"src": "verifix"|"manual", "at", "by", "vfx": {...}}.
    owner_id     = Column(Integer, ForeignKey("role_profiles.id", ondelete="SET NULL"),
                          nullable=True, index=True)
    owner_meta   = Column(JSONB, nullable=True)
    # 2026-10-12 (Verifix live sync): the Verifix subdivision this cell IS —
    # its division id, the tie the sync follows (a code can change, the id
    # cannot) — and what the sync last saw of it (name, raw code, state,
    # parent, opened / closed, the seat).
    vfx_division_id = Column(String(32), nullable=True, index=True)
    vfx_meta        = Column(JSONB, nullable=True)
    # 2026-07-31: does this cell count toward the production load (загрузка)?
    # Until now that was DERIVED from "the cell has a supervisor"; it is now an
    # explicit admin decision, ticked on the cell's own page (/cells/:id).
    # Default off — a newly registered cell counts only once an admin says so.
    in_load      = Column(Boolean, nullable=False, server_default="false", default=False)
    # 2026-08-01: permanent answer to "do this cell's people count toward its
    # supervisor's attendance?" on the «Davomat» tab. NULL = derive it (a cell
    # with a supervisor counts, an orphan cell does not), TRUE/FALSE = an admin
    # made it permanent. Each upload day may still override it for that day
    # alone; this is only the starting state a new day inherits.
    att_included = Column(Boolean, nullable=True)
    # 2026-08-21: the cell's own working hours, "HH:MM" Tashkent wall clock.
    # NULL on BOTH = inherit the supervisor's shift default; see the docstring.
    shift_start  = Column(String(5), nullable=True)
    shift_end    = Column(String(5), nullable=True)
    # 2026-10-02: ARCHIVED — a cell that closed. Archiving changes no figure
    # and deletes nothing (deleting a cell CASCADES its ojidaniya intervals and
    # re-splits shared work centres over past days), it only records WHEN the
    # cell was closed and by whom, and hides it from the /cells register by
    # default. NULL = active.
    archived_at  = Column(DateTime(timezone=True), nullable=True)
    archived_by  = Column(String, nullable=True)
    # 2026-09-14: which GROUP of its SAP work centre this cell is — one Latin
    # capital letter, NULL = none. Inside ONE unit a (sap_code, wc_group) names
    # one cell: either a code has a single cell, or every cell sharing it is
    # lettered and no two alike. services/wc_group.py is the rule and the why.
    wc_group     = Column(String(1), nullable=True)
    # 2026-10-10: «Jarayonlar» — does the cell work through several processes
    # (FALSE, the default) or is it specialised for ONE (TRUE: crêpes,
    # cream-coating, boxing…)? Read by checklist task 3 alone: a leader whose
    # cells are all one-process is not asked for 3 DIFFERENT processes.
    # services/one_process.py is the rule.
    one_process  = Column(Boolean, nullable=False, server_default="false", default=False)
    # 2026-11-16: «KPI hisoblanadi» — FALSE takes the cell out of every leaders'
    # KPI (no board row, no ranking, its people out of the turnover counts and
    # «Brigadirlar KPI»). HR's list of service / logistics cells; admin-only.
    # Read LIVE by every month, the frozen ones too (`turnover.with_kpi`).
    kpi          = Column(Boolean, nullable=False, server_default="true", default=True)
    # 2026-11-23: the BO'LIM (room · block · floor) the cell works in — `Bolim`.
    # NULL = not placed yet. Nothing is computed from it; the container split
    # prints it so logistics knows where to carry the containers.
    bolim_id     = Column(Integer, ForeignKey("bolims.id", ondelete="SET NULL"),
                          nullable=True, index=True)


class CellOjidaniya(Base):
    """Manual per-cell idle-time (ojidaniya) TEST entry — one row per
    (cell, date, category): To'xtaganda (cell stopped) + To'xtamaganda (cell
    kept running) minutes with a REQUIRED per-category note. Kept SEPARATE from
    and additive to the sheets-import ``downtime_data`` table; a TEST input
    toward per-cell загрузка, never in the production pipeline. The shift is a
    property of the cell (its supervisor's shift), so it is derived on read, not
    stored. Cat H has no To'xtamaganda value (its real 2nd source column is a
    people-count). ``entered_by_profile`` = "role:id" of the last writer."""
    __tablename__ = "cell_ojidaniya"

    id                 = Column(Integer, primary_key=True, autoincrement=True)
    cell_id            = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), nullable=False, index=True)
    date               = Column(String(10), nullable=False, index=True)  # ISO "YYYY-MM-DD"
    category           = Column(String, nullable=False)                  # "Cat A" … "Cat I"
    stopped            = Column(Numeric(10, 4), default=0.0)             # To'xtaganda minutes
    not_stopped        = Column(Numeric(10, 4), default=0.0)             # To'xtamaganda minutes (0 for Cat H)
    note               = Column(Text, nullable=False)                    # REQUIRED per-category reason
    entered_by_profile = Column(String, nullable=True)                   # "role:id" of the last writer
    created_at         = Column(DateTime(timezone=True), server_default=func.now())
    updated_at         = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("cell_id", "date", "category", name="uq_cellojid_cell_date_cat"),)


class CellOjidaniyaInterval(Base):
    """One ojidaniya EVENT on a cell: a start -> end wall-clock range, its
    category, whether the cell STOPPED working for it, and a required reason.
    Several per (cell, date, category) — a cell may wait on the same cause more
    than once in a day, and each stint is its own event with its own reason.

    Supersedes the minutes-only :class:`CellOjidaniya` (kept read-only for rows
    filed before 2026-08-20). Recording only a duration made overlapping causes
    unrepresentable, so two categories waiting on the same stretch were added
    together and the day's downtime was over-reported. With endpoints on record
    the total is the UNION of the ranges — see ``services/idle_intervals.py``,
    which is THE definition and the only place that arithmetic lives.

    ``stopped`` is a property of THIS event (did the cell stop working for it),
    not a second measure: only stopped ranges enter the union, a not-stopped one
    is kept for its reason alone. Cat H is always stopped — it never had a
    not-stopped half.

    Times are wall clock "HH:MM" as picked. An ``end`` at or before ``start``
    crossed midnight and is carried into the next day on read, so shift 2
    (17:00 -> 09:00) needs no special case; ``end == start`` is rejected at the
    API rather than becoming a silent 24-hour stop. The shift is a property of
    the cell (its supervisor's), so it is derived on read, never stored.

    ``status``: every entry is written ``approved`` — it counts the moment it
    is saved (the one-day request regime of 2026-08-21 was removed on
    2026-08-22; ``startup.approve_pending_idle_requests`` flipped what it left
    ``pending``). Only ``approved`` rows are ever fed to
    ``services/idle_intervals.summarize``, the per-cell загрузка or
    ``services/idle_source``. A ``rejected`` row from that day is KEPT, with
    the reason on it: deleting a refusal would read to the leader exactly like
    an entry they never filed.

    ``entered_by_profile`` is the AUTHOR and stops being rewritten by whoever
    touched the row last; ``decided_by_profile`` names whoever refused a
    leftover ``rejected`` row. A leader never edits or deletes their own entry
    — the unit's brigadir, an admin or a grantee does — so the brigadir is
    TOLD of each leader entry rather than asked about it."""
    __tablename__ = "cell_ojidaniya_intervals"

    id                 = Column(Integer, primary_key=True, autoincrement=True)
    cell_id            = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), nullable=False, index=True)
    date               = Column(String(10), nullable=False, index=True)  # ISO "YYYY-MM-DD"
    category           = Column(String, nullable=False)                  # "Cat A" … "Cat I"
    start              = Column(String(5), nullable=False)               # "HH:MM"
    end                = Column(String(5), nullable=False)               # "HH:MM" (<= start ⇒ next day)
    stopped            = Column(Boolean, nullable=False, default=True)   # did the cell stop for this one
    # «Tozalovchilar» (2026-09-29): how many people CLEANED — required on a
    # Tozalash (Cat H, `sheets_reader.CLEANERS_CATS`) entry and NULL on every
    # other one. NULL means THE WHOLE CELL, which is also what every Tozalash
    # entry filed before this column existed goes on meaning: history is read
    # exactly as it was. `services/idle_intervals.people_pieces` is THE reader.
    cleaners           = Column(Integer, nullable=True)
    note               = Column(Text, nullable=False)                    # REQUIRED reason
    # Set ONLY by the live start/finish recorder (/idle-cell «Jonli»): the id
    # the device minted when the stop was FINISHED, sent with every retry. A
    # record filed with no signal is re-sent until the server answers, and a
    # connection that dies after the row was written but before the answer got
    # home is indistinguishable from one that never carried it — so without a
    # key the retry is an ordinary second ojidaniya: same cell, same clock, same
    # cause, filed twice. Overlap is legal here (a cell may wait on two causes
    # at once), so no content test could ever tell that duplicate from a real
    # pair. Globally unique because it is a random uuid; NULL for every row a
    # human typed on the form, which is what makes `live` derivable from it.
    client_key         = Column(String(40), nullable=True, unique=True, index=True)
    entered_by_profile = Column(String, nullable=True)                   # "role:id" of the REQUESTER
    # pending | approved | rejected — only "approved" is an ojidaniya.
    status             = Column(String, nullable=False, server_default="approved", default="approved")
    decided_by_profile = Column(String, nullable=True)                   # "role:id" of the confirmer
    decided_at         = Column(DateTime(timezone=True), nullable=True)
    decision_note      = Column(Text, nullable=True)                     # rejection reason; cleared on resend
    created_at         = Column(DateTime(timezone=True), server_default=func.now())
    updated_at         = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # No unique key: several ranges per (cell, date, category) is the point.
    # The status index carries the day with it — every read of this table is
    # "this cell-day, approved" or "this unit-day, still pending".
    __table_args__ = (
        Index("ix_cellojint_cell_date", "cell_id", "date"),
        Index("ix_cellojint_date_status", "date", "status"),
    )


class CellPerenaladka(Base):
    """Manual per-cell CHANGEOVER (перenaладка) minutes — the second tab of the
    same TEST page as :class:`CellOjidaniya`. ONE row per (cell, date): how many
    minutes that cell spent changing over that day, with an OPTIONAL note. No
    categories, no stopped/not-stopped split.

    Distinct from :class:`SetupTime`, which is a hand-maintained REFERENCE of the
    *average* changeover time per cell with no date — this table is the daily
    actual. Like ``cell_ojidaniya`` it is isolated TEST data: nothing else reads
    it, and it is neither additive to nor a replacement for the sheets import.

    Blank means "not entered" — a 0 is never stored (clearing deletes the row),
    so a row's existence always means a real reported value. The shift is a
    property of the cell (its supervisor's shift), so it is derived on read.
    ``entered_by_profile`` = "role:id" of the last writer."""
    __tablename__ = "cell_perenaladka"

    id                 = Column(Integer, primary_key=True, autoincrement=True)
    cell_id            = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), nullable=False, index=True)
    date               = Column(String(10), nullable=False, index=True)  # ISO "YYYY-MM-DD"
    minutes            = Column(Numeric(10, 4), default=0.0)             # changeover minutes (> 0)
    note               = Column(Text, nullable=True)                     # OPTIONAL reason
    entered_by_profile = Column(String, nullable=True)                   # "role:id" of the last writer
    created_at         = Column(DateTime(timezone=True), server_default=func.now())
    updated_at         = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("cell_id", "date", name="uq_cellperen_cell_date"),)


class CellAttendance(Base):
    """Per-CELL attendance ingested from the «Отчёт по посещениям сотрудников»
    export — one row per (worker, cell, day). This is a TEST-MODE, fully isolated
    table: it feeds the future per-cell zagruzka (load) calculation and does NOT
    touch the existing per-manager `attendance` flow.

    The source sheet tags every worker with «Код подразделения» = the cell's
    `verifix_code`, and can span multiple days (each day is its own column whose
    cell holds either a clock string "07:55 - 17:02 (8.4)" or a status marker
    like "X" / "О"). We fan those out to one row per day. `cell_id` resolves the
    code to a `cells` row when known, but a row is kept even if the code has no
    matching cell (raw `verifix_code` is always stored)."""
    __tablename__ = "cell_attendance"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    date         = Column(Date, nullable=False, index=True)     # the specific day
    verifix_code = Column(String, nullable=True, index=True)    # raw «Код подразделения»
    cell_id      = Column(Integer, ForeignKey("cells.id"), nullable=True, index=True)
    worker_name  = Column(String)
    job_title    = Column(String)                               # Должность
    schedule     = Column(String)                               # График работы
    day_raw      = Column(String)                               # raw day-cell text
    clock_in     = Column(String, nullable=True)
    clock_out    = Column(String, nullable=True)
    hours_worked = Column(Numeric(10, 4), nullable=True)        # parsed from "(h.hh)"
    early_arrival_min = Column(Numeric(10, 2), nullable=True)
    effective_hours   = Column(Numeric(10, 4), nullable=True)
    status       = Column(String, nullable=True)                # 'worked' | marker (X/О/…)
    # Provenance — the period date is authoritative; the filename only carries the
    # export timestamp, kept for audit.
    source_filename = Column(String, nullable=True)
    export_ts       = Column(DateTime(timezone=True), nullable=True)
    uploaded_at     = Column(DateTime(timezone=True), server_default=func.now())

    cell = relationship("Cell")


class AttendanceBatch(Base):
    """One DAY of «Отчёт по посещениям сотрудников» data, staged for review.

    The single-file attendance flow is deliberately two-phase: the admin reads
    the day in, ADJUSTS (ticks cells in/out, drags cells between supervisors,
    edits worker rows), and only then presses Save — which is the moment
    anything reaches the `attendance` table and the supervisors get their
    Telegram notification. Nothing here is visible to a supervisor before that.

    One batch per DATE (unique), but a date is fed by MANY reads. Until
    2026-10-04 they were Excel exports (one per «Орг. единица» group); from then
    on they are reads of Verifix's API for the cells the admin picked
    (`services/verifix_attendance.py`). Either way a read MERGES into the day's
    batch — it never replaces it. Cells a read doesn't name are left completely
    alone, with their routing, ticks and row edits intact. `AttendanceUploadFile`
    records each contributing read so one can be pulled back out on its own.

    After Save the batch is KEPT: it stays the editable source of truth for that
    day, which is what lets an unticked cell be re-ticked later — its worker rows
    are still here, so the attendance is simply re-projected, never re-uploaded.
    """
    __tablename__ = "attendance_batches"

    id              = Column(Integer, primary_key=True, autoincrement=True)
    date            = Column(Date, nullable=False, unique=True, index=True)
    status          = Column(String, nullable=False, default="draft")  # draft | saved
    # First file's name — kept for continuity; the authoritative per-file list
    # lives in `uploads`.
    source_filename = Column(String, nullable=True)
    export_ts       = Column(DateTime(timezone=True), nullable=True)
    uploaded_by     = Column(BigInteger, nullable=True)   # telegram id, audit
    uploaded_by_name = Column(String, nullable=True)
    uploaded_at     = Column(DateTime(timezone=True), server_default=func.now())
    saved_at        = Column(DateTime(timezone=True), nullable=True)
    saved_by_name   = Column(String, nullable=True)

    cells   = relationship("AttendanceBatchCell", back_populates="batch",
                           cascade="all, delete-orphan")
    rows    = relationship("AttendanceBatchRow", back_populates="batch",
                           cascade="all, delete-orphan")
    uploads = relationship("AttendanceUploadFile", back_populates="batch",
                           cascade="all, delete-orphan")


class AttendanceUploadFile(Base):
    """One read contributed to a day — an Excel workbook until 2026-10-04, a
    Verifix read since. Cells and rows point back at the read that last supplied
    them, which is what makes «remove this upload» able to take out exactly its
    cells and leave every other read's alone."""
    __tablename__ = "attendance_upload_files"

    id            = Column(Integer, primary_key=True, autoincrement=True)
    batch_id      = Column(Integer, ForeignKey("attendance_batches.id", ondelete="CASCADE"),
                           nullable=False, index=True)
    filename      = Column(String, nullable=True)
    export_ts     = Column(DateTime(timezone=True), nullable=True)
    uploaded_by   = Column(BigInteger, nullable=True)
    uploaded_by_name = Column(String, nullable=True)
    uploaded_at   = Column(DateTime(timezone=True), server_default=func.now())
    cells_added   = Column(Integer, nullable=False, default=0)
    cells_replaced = Column(Integer, nullable=False, default=0)
    rows_added    = Column(Integer, nullable=False, default=0)
    # "verifix" for a read of Verifix's API; NULL = an Excel file (every read
    # before 2026-10-04).
    source        = Column(String(10), nullable=True)

    batch = relationship("AttendanceBatch", back_populates="uploads")


class AttendanceBatchCell(Base):
    """Per-day routing decision for ONE «Код подразделения» in a batch.

    `manager_id` is the supervisor this cell's people count for ON THIS DAY —
    seeded from the cell registry and changed by dragging the row into another
    supervisor's section. `included` is the row's checkbox. Both start from the
    registry (`Cell.manager_id` / `Cell.att_included`). A MOVE overrides the
    registry for this date only (making it permanent writes back to `cells`); a
    TICK always writes back, so the next day starts from the last decision.
    """
    __tablename__ = "attendance_batch_cells"
    __table_args__ = (UniqueConstraint("batch_id", "verifix_code", name="uq_batch_cell_code"),)

    id           = Column(Integer, primary_key=True, autoincrement=True)
    batch_id     = Column(Integer, ForeignKey("attendance_batches.id", ondelete="CASCADE"),
                          nullable=False, index=True)
    verifix_code = Column(String, nullable=False, index=True)
    cell_id      = Column(Integer, ForeignKey("cells.id"), nullable=True, index=True)
    manager_id   = Column(Integer, ForeignKey("managers.id"), nullable=True, index=True)
    included     = Column(Boolean, nullable=False, default=False)
    # Label to fall back on when the cell record carries no workshop name —
    # taken from the file's «Орг. единица» header line.
    source_name  = Column(String, nullable=True)
    # The file that last supplied this cell (NULL once that file is removed but
    # hand-added rows keep the cell alive). Drives per-upload undo.
    upload_id    = Column(Integer, ForeignKey("attendance_upload_files.id", ondelete="SET NULL"),
                          nullable=True, index=True)
    # Has this cell changed since it was last projected into `attendance`?
    # Save only touches supervisors that own (or just lost) a pending cell, so a
    # second upload can't rewrite a supervisor whose data did not change — and
    # only those supervisors get notified.
    pending          = Column(Boolean, nullable=False, server_default="true", default=True)
    # The supervisor this cell was last SAVED under. When a cell is dragged, both
    # the old and the new owner must be re-projected; this is how the old one is
    # found after `manager_id` has already moved on.
    prev_manager_id  = Column(Integer, nullable=True)

    batch = relationship("AttendanceBatch", back_populates="cells")


class AttendanceBatchRow(Base):
    """One worker's day inside a batch — same shape as an `attendance` row plus
    the cell code it belongs to. These stay editable (and addable/deletable) on
    the «Davomat» tab; every Save re-projects them into `attendance` for the
    supervisors whose cells are ticked and whose day is still open."""
    __tablename__ = "attendance_batch_rows"

    id                = Column(Integer, primary_key=True, autoincrement=True)
    batch_id          = Column(Integer, ForeignKey("attendance_batches.id", ondelete="CASCADE"),
                               nullable=False, index=True)
    verifix_code      = Column(String, nullable=True, index=True)
    worker_name       = Column(String)
    job_title         = Column(String)
    schedule          = Column(String)
    clock_in_out      = Column(String)
    hours_worked      = Column(Numeric(10, 4), nullable=True)
    early_arrival_min = Column(Numeric(10, 2), nullable=True)
    effective_hours   = Column(Numeric(10, 4), nullable=True)
    status            = Column(String, nullable=True)   # 'worked' | marker (X/О/…)
    # Set once an admin edits or hand-adds the row. An edited row SURVIVES a
    # re-upload of its cell — the admin's correction outranks the file's value.
    edited            = Column(Boolean, nullable=False, default=False)
    manual            = Column(Boolean, nullable=False, default=False)
    # The file that supplied this row; NULL for hand-added rows, which is what
    # keeps them alive when that upload is removed.
    upload_id         = Column(Integer, ForeignKey("attendance_upload_files.id", ondelete="SET NULL"),
                               nullable=True, index=True)
    # What a LATER file said about this worker while an admin edit was winning.
    # Without it the newer export's value would be lost silently; with it the tab
    # can flag the row and offer a one-click revert.
    file_values       = Column(JSONB, nullable=True)

    batch = relationship("AttendanceBatch", back_populates="rows")


class Notification(Base):
    __tablename__ = "notifications"

    id                    = Column(Integer, primary_key=True, autoincrement=True)
    recipient_telegram_id = Column(BigInteger, nullable=True)   # null = broadcast; set = user-specific
    # Canonical key of the addressee PROFILE ("role:id" — role_profiles.id for
    # admin/top-manager/shift-manager/leader/guest, managers.id for supervisor).
    # One account can hold several profiles via role switching, so delivery is
    # per-profile: a keyed row shows only under that profile and follows the
    # profile if it is re-claimed. NULL = legacy account-keyed row (delivered by
    # recipient_telegram_id) or broadcast — no backfill, both models coexist.
    recipient_profile     = Column(String, nullable=True, index=True)
    # Template-based, view-time-localizable text: nkey + params let the bell render
    # each row in the *viewer's* current language (and re-render on switch). title/
    # body still hold the text rendered in the recipient's language at creation —
    # used for the Telegram DM and as a fallback for legacy/free-form rows (nkey null).
    nkey                  = Column(String, nullable=True)        # template key (see _NOTIF_STRINGS); null = free-form
    params                = Column(JSONB, nullable=True)         # JSON params for the template
    title                 = Column(String, nullable=False)
    body                  = Column(Text, nullable=False)
    type                  = Column(String, default="info")      # info | success | warning | error
    created_at            = Column(DateTime(timezone=True), server_default=func.now())
    # WHAT the row is about — the record a tap on it opens and the thread its
    # updates fold into (services/notification_center: SUBJECTS + link_for).
    # NULL on every row written before 2026-10-01: those carry display text
    # only, so they stay readable history and link nowhere.
    subject_kind          = Column(String, nullable=True)
    subject_id            = Column(String, nullable=True)


class NotificationRead(Base):
    """One reader's read mark on one bell row. Read state lives HERE, per
    reader, and never in the browser: the old localStorage list gave a phone, a
    desktop and the Android app three different answers for one person.
    ``reader`` is the viewer's PROFILE key (``acct:<id>`` for a profile-less
    session) — the person, so co-holders of one profile share it."""
    __tablename__ = "notification_reads"
    __table_args__ = (UniqueConstraint("notification_id", "reader", name="uq_notification_read"),)

    id              = Column(Integer, primary_key=True, autoincrement=True)
    notification_id = Column(Integer, ForeignKey("notifications.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    reader          = Column(String, nullable=False, index=True)
    read_at         = Column(DateTime(timezone=True), server_default=func.now())


class NotificationReadMark(Base):
    """Two watermarks per reader. ``upto_id``: every row at or below it is READ
    («Hammasini o'qildi» — one row, never one per notification). ``seen_upto``:
    the newest row the reader had when they last opened the bell, which is what
    the bell's «something new» dot is measured against."""
    __tablename__ = "notification_read_marks"

    reader     = Column(String, primary_key=True)
    upto_id    = Column(Integer, nullable=False, default=0)
    seen_upto  = Column(Integer, nullable=False, default=0)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class NotificationPref(Base):
    """Where one PROFILE wants one notification CATEGORY delivered. The app
    always shows everything; this decides whether Telegram also DMs it, and
    whether the Android app also shows it as a phone notification (``push``,
    NULL = on — services/notification_center.push_entries). No row = both on,
    so nothing changes for anyone who never opens the settings."""
    __tablename__ = "notification_prefs"

    profile    = Column(String, primary_key=True)
    category   = Column(String, primary_key=True)
    telegram   = Column(Boolean, nullable=False, default=True)
    push       = Column(Boolean, nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ForecastCallNotice(Base):
    """One "invite N workers tomorrow" notification sent to a supervisor for a
    specific shift date (Trudoyomkost call-tomorrow modal). Powers the resend
    guard: the modal shows the latest notice per (manager, date) and asks for
    confirmation before notifying the same brigadir twice."""
    __tablename__ = "forecast_call_notices"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    for_date   = Column(Date, nullable=False, index=True)   # the shift date the count is for
    workers    = Column(Integer, nullable=False)             # the (possibly hand-edited) number sent
    sent_by    = Column(BigInteger, nullable=False)          # actor's telegram id
    sent_at    = Column(DateTime(timezone=True), server_default=func.now())
    # The brigadir's answer from the card's «Tasdiqlash» / «O'zgartirish» —
    # 19 Oct 2026 only (v4.305–4.306), retired the same day: nothing writes or
    # reads these any more except `forecast_answer.retire`, which takes the
    # buttons off cards sent with them (it reads `tg_messages` / `tg_bodies`).
    # Kept: dropping columns is a separate decision.
    answer          = Column(String(8), nullable=True)
    answer_count    = Column(Integer, nullable=True)
    answered_at     = Column(DateTime(timezone=True), nullable=True)
    answered_by     = Column(BigInteger, nullable=True)   # telegram id
    answered_name   = Column(String, nullable=True)       # snapshot
    # Every copy of the card that went out — [{chat, mid, lang, kind, photo}],
    # kind rich_btn (buttons in the body) · rich · photo · text — so an answer
    # re-draws them all; and per language the rich body with a token where its
    # buttons go (`forecast_rich.TOKEN`), which an edit re-sends.
    tg_messages     = Column(JSONB, nullable=True)
    tg_bodies       = Column(JSONB, nullable=True)


class EditRequest(Base):
    __tablename__ = "edit_requests"

    id                       = Column(Integer, primary_key=True, autoincrement=True)
    manager_id               = Column(Integer, ForeignKey("managers.id"), nullable=False)
    supervisor_telegram_id   = Column(BigInteger, nullable=False)
    supervisor_name          = Column(String, nullable=False)
    date                     = Column(Date, nullable=False)
    worker_name              = Column(String, nullable=False)
    changes                  = Column(JSONB, nullable=False)   # {field: new_value}
    original                 = Column(JSONB, nullable=False)   # {field: old_value}
    status                   = Column(String, default="pending")  # pending | approved | rejected
    processed_by_telegram_id = Column(BigInteger, nullable=True)
    processed_by_name        = Column(String, nullable=True)
    created_at               = Column(DateTime(timezone=True), server_default=func.now())
    processed_at             = Column(DateTime(timezone=True), nullable=True)
    batch_id                 = Column(String, nullable=True, index=True)


class HrDocument(Base):
    """
    Document-driven HR change (1C/Datalab style).

    doc_type:
      role_change     → batch reassignment of job_title for N employees
      people_exchange → (placeholder)
      graphic_change  → (placeholder)

    status:
      draft     → "Нет" (not posted, no effect on attendance)
      approved  → "Да"  (posted, effects applied to attendance)
      rejected  → declined while draft (bot ❌ / webapp reject); kept as a
                  visible record, never applied, cannot be posted afterwards

    payload (role_change):
      { "new_role": str,
        "employees": [ { "worker_name": str, "old_role": str }, ... ] }
    """
    __tablename__ = "hr_documents"

    id                      = Column(Integer, primary_key=True, autoincrement=True)
    doc_type                = Column(String, nullable=False, default="role_change")
    manager_id              = Column(Integer, ForeignKey("managers.id"), nullable=False)
    supervisor_name         = Column(String, nullable=True)   # display name of the unit / supervisor
    date                    = Column(Date, nullable=False)     # effective / selected date
    payload                 = Column(JSONB, nullable=False, default=dict)
    status                  = Column(String, nullable=False, default="draft")  # draft | approved | rejected
    created_by_telegram_id  = Column(BigInteger, nullable=True)
    created_by_name         = Column(String, nullable=True)
    created_by_role         = Column(String, nullable=True)
    approved_by_telegram_id = Column(BigInteger, nullable=True)
    approved_by_name        = Column(String, nullable=True)
    approved_at             = Column(DateTime(timezone=True), nullable=True)
    created_at              = Column(DateTime(timezone=True), server_default=func.now())
    updated_at              = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    history = relationship(
        "HrDocumentHistory",
        back_populates="document",
        cascade="all, delete-orphan",
        order_by="HrDocumentHistory.created_at",
    )


class HrDocumentHistory(Base):
    """Audit trail for an HrDocument — drives the 'История изменений' view."""
    __tablename__ = "hr_document_history"

    id                = Column(Integer, primary_key=True, autoincrement=True)
    document_id       = Column(Integer, ForeignKey("hr_documents.id", ondelete="CASCADE"), nullable=False)
    action            = Column(String, nullable=False)   # created | edited | approved | cancelled | rejected
    actor_telegram_id = Column(BigInteger, nullable=True)
    actor_name        = Column(String, nullable=True)
    detail            = Column(JSONB, nullable=True)      # snapshot / note
    created_at        = Column(DateTime(timezone=True), server_default=func.now())

    document = relationship("HrDocument", back_populates="history")


class Language(Base):
    """Available UI languages. uz/ru/en are seeded as built-ins; admins may
    add more from the translation editor."""
    __tablename__ = "languages"

    code       = Column(String, primary_key=True)   # "uz" | "ru" | "en" | ...
    name       = Column(String, nullable=False)      # display name e.g. "O'zbekcha"
    is_builtin = Column(Boolean, default=False)
    sort_order = Column(Integer, default=100)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Translation(Base):
    """A single translated string override (lang, key) → value.

    The built-in defaults live in the frontend's translations.js. The DB only
    stores admin overrides and brand-new keys/languages; the runtime merges
    these on top of the static defaults.
    """
    __tablename__ = "translations"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    lang       = Column(String, nullable=False)
    key        = Column(String, nullable=False)
    value      = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("lang", "key", name="uq_translation_lang_key"),)


class DayApproval(Base):
    """
    Per-(manager, date) day-close marker.

    The mere existence of a row means the supervisor CLOSED the day — final,
    no admin/shift-manager approval required (they are only notified). After
    closing, the supervisor can no longer submit edit/delete requests or
    role-change documents for that date. Only an admin can re-open a closed
    day (deletes the row, returning the day to 'open').

    Gating: a manager's data for a date is calculated/shown anywhere only when
    the day is CONFIRMED — closed AND every EditRequest / HrDocument for that
    (manager, date) is processed (approved or rejected). See
    app/services/day_state.py. Historical data is backfilled as closed on
    rollout (see backfill_day_closures).
    """
    __tablename__ = "day_approvals"

    id                      = Column(Integer, primary_key=True, autoincrement=True)
    manager_id              = Column(Integer, ForeignKey("managers.id"), nullable=False)
    date                    = Column(Date, nullable=False)
    approved_by_telegram_id = Column(BigInteger, nullable=True)
    approved_by_name        = Column(String, nullable=True)
    approved_at             = Column(DateTime(timezone=True), server_default=func.now())
    created_at              = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("manager_id", "date", name="uq_day_approval_manager_date"),)


class DailySubmission(Base):
    """
    LEGACY — the old 'submit for admin review' step, replaced by the
    supervisor day-close flow (DayApproval row = closed, no admin approval).
    Kept only so historical rows remain readable; nothing writes to it.
    """
    __tablename__ = "daily_submissions"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    manager_id   = Column(Integer, ForeignKey("managers.id"), nullable=False)
    date         = Column(Date, nullable=False)
    submitted_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("manager_id", "date", name="uq_daily_submission_manager_date"),)


class ExchangeTask(Base):
    """
    Permanent, shared list of worker-exchange task names (the "🗂 vazifa"
    options). Unlike the old per-date derivation from documents, a task created
    here is offered on every date until an admin removes it. Removal is a soft
    delete (active=False): the name stays so existing exchange documents that
    reference it keep resolving, it just disappears from the picker.
    """
    __tablename__ = "exchange_tasks"

    id                     = Column(Integer, primary_key=True, autoincrement=True)
    name                   = Column(String, nullable=False, unique=True)
    active                 = Column(Boolean, nullable=False, server_default="true")
    created_at             = Column(DateTime(timezone=True), server_default=func.now())
    created_by_telegram_id = Column(BigInteger, nullable=True)


# ---------------------------------------------------------------------------
# Production planning (ABC form) — replicates the SAP-driven Excel dashboard
# ("Sheet1 ..." per brigadir). All pp_* tables key on managers.id, since a
# brigadir is the supervisor of a Manager (unit). New tables only — created by
# Base.metadata.create_all, no ALTERs needed.
# ---------------------------------------------------------------------------

class PPProduct(Base):
    """Catalog line. One row per (brigadir, SAP code, work center, operation):
    the same SAP code at one work center may appear several times, each a
    distinct operation with its own labor_time (seconds per unit)."""
    __tablename__ = "pp_products"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    manager_id  = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    sap_code    = Column(String, nullable=False, index=True)
    name        = Column(String, nullable=False, default="")
    work_center = Column(String, nullable=False, index=True)
    op          = Column(String, nullable=True)           # «Опер.» / фаза step, hand-pinned; wins over the фаза upload
    labor_time  = Column(Numeric(12, 4), nullable=True)   # seconds/unit; NULL → warn
    sort_order  = Column(Integer, default=0)
    active      = Column(Boolean, nullable=False, server_default="true")
    # Does an unattended SAP upload fill THIS line's ПЛАН/ФАКТ? A unit-wide
    # switch already exists (PPManagerSetting.auto_fill); this is the same
    # question one level down, for the lines whose фаза figures are nonsense
    # (a mix measured in grams against a code the file counts in pieces) while
    # the rest of the unit's catalog is filled from the file as usual.
    #
    # It cannot be expressed by skipping a write: pp_daily is keyed by (SKU,
    # work centre) and several catalog lines share one row, so an upload has to
    # go on writing the group's record for the siblings that still read it.
    # What the flag governs is whether this LINE reads that record —
    # `pp_calc.takes_sap` is the one predicate, and it answers False for a
    # code-less line too, since the фаза join can never reach one.
    #
    # False ⇒ the line's number is what somebody typed for it (PPLineDaily) and
    # nothing else, and an upload leaves that value alone. Absent/True = the
    # behaviour every line has always had, so nothing moves until a row is
    # switched off.
    auto_fill   = Column(Boolean, nullable=False, server_default="true")
    # 2026-09-14: the GROUP of its work centre that produces this line — one
    # Latin letter, NULL = the whole work centre (shared evenly by its cells).
    # Every line of one SKU at one work centre carries the same group, because
    # the SAP file writes one quantity per (SKU, work centre). NOT part of the
    # line's identity: changing it moves no quantity. services/wc_group.py.
    wc_group    = Column(String(1), nullable=True)
    # 2026-10-24 «O'lchov birligi»: what this line's ПЛАН/ФАКТ are counted in —
    # one of services/pp_uom.UOMS (kg · dona · litr · qozon), NULL = not stated,
    # which is every row that existed before and is never guessed into a
    # default. A property of the LINE and not of a day, so an admin sets it once
    # and `pp_catalog` dates it like Трудоемкость beside it; two operations of
    # one SKU may legitimately differ (grams of dough, then pieces of cake).
    # NOT part of the line's identity (pp_calc.line_keys), so changing it moves
    # no stored quantity, and no figure reads it. startup.add_pp_product_uom.
    uom         = Column(String(8), nullable=True)
    # 2026-10-30: how much ONE container of each kind holds (services/
    # pp_containers) — grams when `uom` is kg, the line's own unit otherwise.
    # NULL = not stated. Dated by pp_catalog like `uom`; no figure reads it.
    # startup.add_pp_product_containers.
    cap_yellow  = Column(Numeric(14, 4), nullable=True)   # rectangle
    cap_round   = Column(Numeric(14, 4), nullable=True)   # circular yellow
    cap_grey    = Column(Numeric(14, 4), nullable=True)
    cap_bucket  = Column(Numeric(14, 4), nullable=True)
    cap_box     = Column(Numeric(14, 4), nullable=True)
    # 2026-10-24: an ARCHIVED line is `active` = False — set aside, never
    # deleted, so it comes back whole (code, name, Трудоемкость, Команда,
    # letter, фаза pin, the SAP switch) with one press. `active` was already
    # what every reader skips; these three only say who set it aside, when, and
    # the shift-day it left the list on (pp_catalog dates it like any edit).
    # NULL on a line that is not archived, and on one set inactive before this.
    archived_at   = Column(DateTime(timezone=True), nullable=True)
    archived_by   = Column(String, nullable=True)
    archived_from = Column(Date, nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


class PPCatalogVersion(Base):
    """A unit's catalog AS IT STOOD over a closed run of days (2026-09-24, the
    operator's directive): every catalog line and every work centre of one
    brigadir, frozen the moment an edit made from «now» on replaced them.

    `pp_products` / `pp_work_centers` stay THE catalog from the unit's latest
    boundary on; a day before it reads the first version whose `valid_to` is on
    or after that day. services/pp_catalog.py is the one reader and the one
    writer — never query this table anywhere else. `valid_from` NULL = every day
    before `valid_to` (the catalog as it stood when dating began). Nothing here
    is ever edited: a past day is not something a catalog edit may reach.

    ONE deliberate exception (2026-10-26, «the catalog follows its cells»): when
    a cell changes brigadir its positions go with it from the cell's own move
    day `h` (the operator's rulings 3 and 4), and a move followed late — or the
    retroactive one-shot — finds both units already frozen past `h`. Then
    `services/catalog_follow` rewrites the two units' versions for the days
    [h, S) and nothing else: it splits them at `h` (`pp_catalog.split_at`, which
    changes no day's content) and takes that one cell's entries out of the old
    unit's versions into the new unit's (`pp_catalog.rewrite_version`). Every
    rewrite is listed on the move record (`pp_catalog_moves.versions`: the
    entries removed whole, the ids added, each field changed) so it can be
    undone. No other writer may touch a version's content."""
    __tablename__ = "pp_catalog_versions"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    manager_id   = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    valid_from   = Column(Date, nullable=True)
    valid_to     = Column(Date, nullable=False)          # inclusive
    lines        = Column(JSONB, nullable=False, default=list)
    work_centers = Column(JSONB, nullable=False, default=list)
    reason       = Column(String, nullable=True)        # which write closed it
    created_at   = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("manager_id", "valid_to",
                                       name="uq_pp_catalog_version_to"),)


class PPCatalogMove(Base):
    """One cell's positions FOLLOWING it to another brigadir (2026-10-26, the
    operator's rulings: «cells own the catalog»; docs/plan-catalog-follows-cells.md).

    One row per transfer — a cell from `from_unit` to `to_unit`, counting from
    `home_from` (its move day `h`) — written by `services/catalog_follow` (the
    sweep after a brigadir change lands, kind live | late) or by the
    retroactive one-shot (kind retro). `state` says how it ended: `moved`
    (positions changed unit), `nothing` (the cell owned none), `named` (left
    alone for a stated reason, see `named`), `failed` / `busy` (retried at
    `next_try_at`), `gave_up`, `dry` (a rehearsal that wrote nothing else).

    It is the AUDIT of the one exception to «a catalog version is never edited»
    (`versions`: every rewrite of [h, S), undoable), and the evidence later
    readers use: `services/pp_catalog_moves` reads the `moved` rows so an SAP
    upload or an ABC import into the old unit never re-creates a position that
    left, and the new unit's import keeps one its sheet lacks.

    Soft integer references only — no foreign keys — so creating this table
    takes no lock on `managers`, `cells` or `cell_link_events`, which every
    request reads; a unit re-keyed later is re-pointed by the re-key lists."""
    __tablename__ = "pp_catalog_moves"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    created_at   = Column(DateTime(timezone=True), server_default=func.now())
    updated_at   = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    kind         = Column(String(8), nullable=False)        # live | late | retro
    state        = Column(String(12), nullable=False)       # moved | nothing | named | failed | busy | gave_up | dry
    event_id     = Column(Integer, nullable=True)           # cell_link_events.id
    cell_id      = Column(Integer, nullable=False)
    code         = Column(String(32), nullable=False)       # the cell's normalised SAP code at landing (C)
    from_unit    = Column(Integer, nullable=True)
    to_unit      = Column(Integer, nullable=True)
    home_from    = Column(Date, nullable=False)             # h — the cell's move day
    storage_from = Column(Date, nullable=True)              # S — NULL when nothing moved
    letter_from  = Column(String(1), nullable=True)
    letter_to    = Column(String(1), nullable=True)
    # Whole(X): no cell of the old unit stayed at the code, so the code left it entirely.
    whole_code   = Column(Boolean, nullable=False, server_default="false", default=False)
    # The union of every PPProduct id that changed unit (an import inside [h, S)
    # re-creates ids, so one span's ids are not another's).
    line_ids     = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"), default=list)
    # [{id, qty_key, wc, wc_n, base, group_from, group_to, active_after,
    #   joined_into, takes_sap}] — what moved, as it was.
    lines        = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"), default=list)
    wc_ids       = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"), default=list)
    wc_dropped   = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"), default=list)
    versions     = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"), default=list)
    letters      = Column(JSONB, nullable=False, server_default=text("'{}'::jsonb"), default=dict)
    rekey        = Column(JSONB, nullable=False, server_default=text("'{}'::jsonb"), default=dict)
    named        = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"), default=list)
    impact       = Column(JSONB, nullable=False, server_default=text("'{}'::jsonb"), default=dict)
    tries        = Column(Integer, nullable=False, server_default="0", default=0)
    next_try_at  = Column(DateTime(timezone=True), nullable=True)
    error        = Column(Text, nullable=True)
    by_name      = Column(String, nullable=True)

    __table_args__ = (
        # At most one row per landing event — what makes the sweep idempotent.
        Index("uq_pp_catalog_moves_event", "event_id", unique=True,
              postgresql_where=text("event_id IS NOT NULL")),
        Index("ix_pp_catalog_moves_from", "from_unit"),
        Index("ix_pp_catalog_moves_to", "to_unit"),
        Index("ix_pp_catalog_moves_cell", "cell_id", "home_from"),
        Index("ix_pp_catalog_moves_retry", "state", "next_try_at",
              postgresql_where=text("state IN ('failed','busy')")),
    )


class PPWorkCenter(Base):
    """Per-brigadir work-center config.

    shtatka (W)  — establishment headcount for the work center.
    capacity (S) — planned productive minutes the roster can deliver ("Для 85%
                   труд", ≈ W × 0.85 × 480). Hand-tuned per work center; when
                   NULL the engine falls back to W × productive_min (default 408).
    People needed (N) = ROUND(W × Σlabor / S); see services/pp_calc.py."""
    __tablename__ = "pp_work_centers"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    code       = Column(String, nullable=False)
    shtatka    = Column(Integer, nullable=False, default=0)
    capacity   = Column(Numeric(12, 2), nullable=True)
    sort_order = Column(Integer, default=0)
    active     = Column(Boolean, nullable=False, server_default="true")

    __table_args__ = (UniqueConstraint("manager_id", "code", name="uq_pp_wc_manager_code"),)


class PPWorkCenterDaily(Base):
    """Per-day manual overrides for the staffing panel of one work center.

    O. SONI (N) is normally derived — ROUND(W × Σlabor / S) — and штатка (W) is
    global config on pp_work_centers. From the Production staffing cards an admin
    may pin either for a SINGLE date; NULL means "use the computed / configured
    value". Same semantics as pp_daily.*_override, so a day can always be reset
    back to the formula and neither past days nor the master config are touched."""
    __tablename__ = "pp_work_center_daily"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    manager_id  = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    date        = Column(Date, nullable=False, index=True)
    work_center = Column(String, nullable=False)
    people      = Column(Integer, nullable=True)   # N override (O. SONI)
    shtatka     = Column(Integer, nullable=True)   # W override (штатка)
    updated_at  = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # 2026-09-14: a pin may belong to ONE group of the work centre — the
    # «Odamlar soni» row per cell (services/wc_group.py). NULL = the whole work
    # centre, which is every pin stored before groups existed. A group pin
    # carries `people` only; the day's штатка pin stays on the whole-centre row.
    # Group pins and a whole-centre people pin never both answer: the writers
    # delete the other kind, and wc_group.share ignores the whole-centre pin the
    # moment any group pin exists.
    wc_group    = Column(String(1), nullable=True)

    # One pin per (unit, date, work centre, group) — an EXPRESSION index over
    # COALESCE(wc_group, ''), not a plain constraint, and that is load-bearing:
    # Postgres treats NULLs as DISTINCT inside a unique key, so a four-column
    # constraint would accept two whole-centre pins for one day. The index keeps
    # the old constraint's name; `startup.add_wc_groups` swaps one for the other
    # on an existing box and `create_all` builds the index on a new one.
    __table_args__ = (
        Index("uq_pp_wc_daily_key", "manager_id", "date", "work_center",
              func.coalesce(wc_group, ""), unique=True),
    )


class PPDaySetting(Base):
    """Per-(brigadir, date) planning constants for the staffing math.

    Holds the day's efficiency: `productive_min` = productive minutes ONE person
    contributes in the shift (the «Для 85% труд» figure), which is the S per head
    behind N = ROUND(W × Σlabor / S). Set from the Production «Odamlar soni» tab;
    no row (or NULL) = fall back to the global pp_productive_min app-setting, so
    untouched days keep the platform default."""
    __tablename__ = "pp_day_settings"

    id             = Column(Integer, primary_key=True, autoincrement=True)
    manager_id     = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    date           = Column(Date, nullable=False, index=True)
    productive_min = Column(Numeric(8, 2), nullable=True)
    updated_at     = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("manager_id", "date", name="uq_pp_day_setting_key"),)


class PPDaily(Base):
    """Daily snapshot of plan/actual quantities per (brigadir, date, SAP code,
    work center). Grain matches the фаза SUMIFS (SKU + work center + date), so
    all operations of one SKU+WC share the same quantity. *_override holds a
    brigadir's manual value and is cleared on the next SAP upload of that field."""
    __tablename__ = "pp_daily"

    id              = Column(Integer, primary_key=True, autoincrement=True)
    manager_id      = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    date            = Column(Date, nullable=False, index=True)
    sap_code        = Column(String, nullable=False)
    work_center     = Column(String, nullable=False)
    plan_qty        = Column(Numeric(14, 4), default=0)   # фаза «Кол-во операции» (Excel col F)
    actual_qty      = Column(Numeric(14, 4), default=0)   # заголовок «Поставлено» (Excel «План пост», col M)
    plan_override   = Column(Numeric(14, 4), nullable=True)
    actual_override = Column(Numeric(14, 4), nullable=True)
    # A phase-split pair's EARLY steps (pp_calc.SPLIT_WCS, 2026-12-07):
    # {"0040": {"plan_qty", "actual_qty"}}, never part of plan_qty/actual_qty
    # above. None for every other pair.
    sap_by_op       = Column(JSONB, nullable=True)
    updated_at      = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("manager_id", "date", "sap_code", "work_center", name="uq_pp_daily_key"),
    )


class PPLineDaily(Base):
    """Per-CATALOG-LINE plan/fact override — the overlay that makes two lines of
    one (SKU, work centre) independently editable.

    `pp_daily` is keyed by (brigadir, date, SAP code, work centre) because that is
    the grain the SAP «фаза» export answers at: the file aggregates by SKU and
    work centre and knows nothing about which catalog line did which step. But the
    CATALOG is finer — "one row per (brigadir, SAP code, work center, operation)",
    so 313 of the platform's 2,158 lines sit in 118 groups that share one quantity
    record. Typing a ПЛАН on one of them moved every other line in the group,
    because they are literally the same row.

    So the manual value moves DOWN a level and the SAP snapshot stays where it is.
    Nothing about pp_daily changes: no new column, no widened key, no migration,
    and no re-ingest. A line resolves its quantity in three steps, and the last
    two are exactly what the platform already answered:

        1. this line's own override (here)
        2. the group's legacy shared override (pp_daily.*_override)
        3. the SAP snapshot (pp_daily.*_qty)

    The fallback is TOTAL, which is the whole safety argument: a unit that never
    touches the feature reads byte-for-byte what it read before, and no lookup
    here can ever miss into a zero.

    `line_key` is the line's DURABLE identity inside its (qty_key, work centre)
    group — its name and labor time, plus a positional suffix only where those
    two are identical on several lines. See pp_calc.line_keys, which explains why
    a rank cannot be used: the catalog is deleted and re-created on every import,
    and a rank shifts whenever a line above it is added or removed, silently
    handing one operation's quantity to another."""
    __tablename__ = "pp_line_daily"

    id              = Column(Integer, primary_key=True, autoincrement=True)
    manager_id      = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    date            = Column(Date, nullable=False, index=True)
    qty_key         = Column(String, nullable=False)   # pp_calc.daily_key — SAP code, or ~name
    work_center     = Column(String, nullable=False)
    line_key        = Column(String, nullable=False)   # pp_calc.line_keys — name|labor#n
    plan_override   = Column(Numeric(14, 4), nullable=True)
    actual_override = Column(Numeric(14, 4), nullable=True)
    # 2026-10-19 «Kontiner krishka» (ru «Крышка контейнера», en «Container
    # cap»): a number the brigadir types for THIS line on THIS day on the
    # «Pozitsiyalar» table, through the same /override door as ПЛАН/ФАКТ. NULL =
    # nothing typed, which is the column's whole default — never 0. Nothing
    # computes with it (no load, no minutes, no export); a SAP upload leaves it
    # where it is (the file says nothing about lids) and a catalog edit carries
    # it with the line like the two quantities. startup.add_pp_line_container_cap.
    container_cap   = Column(Numeric(14, 4), nullable=True)
    # 2026-11-12 «Navbat»: which product this line's team makes FIRST, second…
    # on this day — typed by the supervisor or the leader on «Pozitsiyalar»
    # through the same /override door. Counted inside ONE team (work centre +
    # group): two cells may both hold a 1. NULL = not ordered. Read by the
    # hourly containers timeline only; no load or KPI figure moves with it.
    # startup.add_pp_line_priority.
    priority        = Column(Integer, nullable=True)
    # 2026-12-23 «Reja o'zgarishi»: the plan put in place of the SAP file's for
    # this line on this day (services/plan_requests). Read only while the line's
    # ПЛАН is the file's (`sap_locked`), as its ПЛАН — «SAP reja» keeps the
    # file's; a SAP upload never touches it. startup.add_pp_line_plan_approved.
    plan_approved   = Column(Numeric(14, 4), nullable=True)
    updated_at      = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Every component is NOT NULL, so a plain UniqueConstraint is enough — the
    # COALESCE-expression index the leader per-cell key needs (Postgres treats
    # NULLs as DISTINCT inside a unique key) has nothing to guard against here.
    __table_args__ = (
        UniqueConstraint("manager_id", "date", "qty_key", "work_center", "line_key",
                         name="uq_pp_line_daily_key"),
    )


class PPPlanRequest(Base):
    """«Reja o'zgarishi» (2026-12-23) — a change of ONE line's plan on ONE day
    where the plan is the SAP file's and cannot be typed. The number in force
    lives on `pp_line_daily.plan_approved`; this row is who changed it, from
    what, to what and why. Rules: `services/plan_requests`."""
    __tablename__ = "pp_plan_requests"

    id            = Column(Integer, primary_key=True)
    manager_id    = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    date          = Column(Date, nullable=False, index=True)
    # the line, spelled as `pp_line_daily` spells it
    qty_key       = Column(String, nullable=False)
    work_center   = Column(String, nullable=False)
    line_key      = Column(String, nullable=False)
    # what the line was called at the ask
    sap_code      = Column(String, nullable=True)
    name          = Column(String, nullable=True)
    uom           = Column(String, nullable=True)
    sap_plan      = Column(Numeric(14, 4), nullable=True)    # the file's own number
    plan_was      = Column(Numeric(14, 4), nullable=False)   # ПЛАН on the page
    plan_want     = Column(Numeric(14, 4), nullable=False)
    # the line's Трудоемкость at the change (seconds a piece) — the report adds
    # MINUTES, never kilograms to pieces. startup.add_plan_request_labor.
    labor_time    = Column(Numeric(14, 4), nullable=True)
    reason        = Column(String(20), nullable=False)
    comment       = Column(Text, nullable=True)
    status        = Column(String(10), nullable=False, default="asked")
    asked_at      = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    asked_by      = Column(String, nullable=True)
    asked_key     = Column(String, nullable=True)
    decided_at    = Column(DateTime(timezone=True), nullable=True)
    decided_by    = Column(String, nullable=True)
    decided_key   = Column(String, nullable=True)
    decision_note = Column(Text, nullable=True)
    # cancelled while it waited, or withdrawn after an approval
    closed_at     = Column(DateTime(timezone=True), nullable=True)
    closed_by     = Column(String, nullable=True)
    closed_key    = Column(String, nullable=True)

    __table_args__ = (
        Index("ix_pp_plan_requests_line", "manager_id", "date", "qty_key", "work_center",
              "line_key"),
    )


class PPReconciliation(Base):
    """Manual reconciliation block per (brigadir, date): По штатке / Бригадир /
    Лидер / Мицу / Отдихает and people-present figures. Stored as a JSONB blob
    while the block stabilises (attendance auto-wiring is a later phase)."""
    __tablename__ = "pp_reconciliation"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    date       = Column(Date, nullable=False, index=True)
    data       = Column(JSONB, nullable=False, default=dict)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("manager_id", "date", name="uq_pp_recon_manager_date"),)


class PPUpload(Base):
    """Raw slice of an uploaded SAP file, kept so the dashboard's view switcher
    can show the source rows behind the numbers.

    file_type: 'faza' (План … фаза — operations detail, drives the dashboard)
               'zaga' (План заголовок — order headers, reference only).
    manager_id NULL = the GLOBAL plant-wide file for that date (the SAP export
    is one file for everyone; brigadir views filter it at read time). Non-NULL
    rows are legacy per-brigadir slices from before global storage."""
    __tablename__ = "pp_uploads"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    manager_id  = Column(Integer, ForeignKey("managers.id"), nullable=True, index=True)
    date        = Column(Date, nullable=False, index=True)
    file_type   = Column(String, nullable=False)   # 'faza' | 'zaga'
    filename    = Column(String, nullable=True)
    columns     = Column(JSONB, nullable=False, default=list)  # [header, ...]
    rows        = Column(JSONB, nullable=False, default=list)  # [[cell, ...], ...]
    row_count   = Column(Integer, default=0)
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("manager_id", "date", "file_type", name="uq_pp_upload_key"),
    )


class PPUploadRun(Base):
    """One SAP upload as one plant × shift received it (2026-12-09) — what the
    admin «Ishlab chiqarish» page shows each shift for a day: whether its ПЛАН
    and ФАКТ went in, when and by whom. One row per (upload, plant × shift it
    filled); the stored file itself stays the plant-wide `pp_uploads` slice."""
    __tablename__ = "pp_upload_runs"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    date       = Column(Date, nullable=False, index=True)
    factory_id = Column(Integer, nullable=True)
    shift      = Column(Integer, nullable=True)
    mode       = Column(String, nullable=False)              # plan | actual | both
    kinds      = Column(String, nullable=False)              # faza | zaga | faza+zaga
    brigadirs  = Column(Integer, nullable=False, default=0)
    rows       = Column(Integer, nullable=False, default=0)
    by_key     = Column(String, nullable=True)               # the uploader's profile key
    by_name    = Column(String, nullable=True)               # their name at the time
    at         = Column(DateTime(timezone=True), server_default=func.now())


class PPManagerSetting(Base):
    """Per-brigadir production-planning switches. Today exactly one:

    ``auto_fill`` — does an UNATTENDED SAP upload reach this unit? The фаза /
    заголовок export is one plant-wide file and used to fan out to every
    configured brigadir, which in mode 'both' deletes the date's pp_daily rows
    and clears their overrides — so a unit whose ПЛАН/ФАКТ is kept by hand had
    its figures wiped by somebody else's upload. Switched off, the unit is
    skipped by the fan-out and by the catalog-import backfill, and its numbers
    are entered on the Production page.

    Absent row = ON, so nothing moves until an admin switches a unit off. This
    is a DEFAULT, not a lock: an upload may still name the unit explicitly
    (``manager_ids``), which is how a manual unit is filled deliberately."""
    __tablename__ = "pp_manager_settings"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=False, unique=True, index=True)
    auto_fill  = Column(Boolean, nullable=False, server_default="true", default=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class KaizenAppCopy(Base):
    """The Kaizen app's projects as its last good read brought them — ONE row
    (id=1), its answer whole (services/kaizen_app.py, docs/kaizen.md)."""
    __tablename__ = "kaizen_app_copy"

    id       = Column(Integer, primary_key=True)
    payload  = Column(JSONB, nullable=True)
    read_at  = Column(DateTime(timezone=True), nullable=True)   # the last GOOD read
    tried_at = Column(DateTime(timezone=True), nullable=True)
    error    = Column(String, nullable=True)                    # the last try's failure code


class KaizenPersonTie(Base):
    """A person of the Kaizen app tied to their Verifix record BY HAND, on the
    «Kaizen ilovasi» card (services/kaizen_people.py, docs/kaizen.md): the
    Kaizen app sends a name and no id, so a name Verifix spells differently —
    or shares between two people — is settled here once. Keyed by the folded
    name (`kelish.worker_key`); it wins over the automatic match."""
    __tablename__ = "kaizen_person_ties"

    name_key    = Column(String(240), primary_key=True)
    name        = Column(String(240), nullable=False)           # as the Kaizen app spells it
    employee_id = Column(String(32), nullable=False)            # Verifix employee id
    set_by_name = Column(String(200), nullable=True)
    set_at      = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class QualityComplaint(Base):
    """One non-conformance / complaint from the quality register (tab «для
    свода» of the QA workbook). Wipe-and-reload on every admin refresh, like
    the leader checklists — the sheet stays the source of truth.

    The sheet's Russian labels are normalized to stable slugs at sync time
    (source/ctype/category/status) so the frontend can translate them into all
    four platform languages; a value the map doesn't know is stored verbatim
    and falls back to transliteration in the UI.
    """
    __tablename__ = "quality_complaints"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    date        = Column(String(10), index=True)      # ISO "YYYY-MM-DD"
    source      = Column(String, index=True)          # production | guest | store
    place       = Column(String)                      # store / workshop the complaint came from
    product     = Column(String)                      # Наименование изделия
    ctype       = Column(String, index=True)          # risk | foreign | storage | sanitation | …
    category    = Column(String, index=True)          # hair | metal | plastic | … (foreign-object kind)
    description = Column(Text)                        # Описание жалобы
    fault       = Column(Boolean)                     # Есть ли вина цеха/магазина
    fault_code  = Column(String)                      # Номер виновного цеха/магазина
    cell_name   = Column(String)                      # code → name, from the «код производ.» tab
    brigadir    = Column(String, index=True)          # Отв. бригадир / ТМ
    manager     = Column(String, index=True)          # Отв. руководитель
    returned    = Column(Boolean)                     # Поступил возврат?
    status      = Column(String, index=True)          # done | open | not_required | repeat | waiting
    comment     = Column(Text)                        # комментарии
    action      = Column(Text)                        # Корректирующие действия
    ref_no      = Column(String)                      # № не соответствия


class QualitySyncMeta(Base):
    """Singleton row (id=1) tracking the last quality-register sheet sync."""
    __tablename__ = "quality_sync_meta"

    id          = Column(Integer, primary_key=True)
    last_synced = Column(DateTime(timezone=True), nullable=True)
    ok          = Column(Boolean, default=True)
    message     = Column(Text, nullable=True)
    row_count   = Column(Integer, default=0)


class QualityOpenBaseline(Base):
    """The quality records that were OPEN when a month's «solved since» count
    began — `services/quality_baseline.py` is the rule and says why it must be
    kept (the register is wipe-and-reload and carries no solve date).

    One row per open record, found again after a reload by `ref_no` or by `fp`
    (a fingerprint of the fields a status change never touches), plus ONE
    marker row per month with `fp == ""` saying the list was taken — so a month
    that began with nothing open is not taken a second time."""
    __tablename__ = "quality_open_baseline"

    id       = Column(Integer, primary_key=True, autoincrement=True)
    month    = Column(String(7), index=True, nullable=False)   # "YYYY-MM"
    ref_no   = Column(String, nullable=True)                   # № не соответствия
    fp       = Column(String(40), nullable=False, default="")  # "" = the marker
    taken_on = Column(String(10), nullable=False)              # ISO date, the plant's


class LeaderSyncMeta(Base):
    """Singleton row (id=1) tracking the last leaders-checklist sheet sync — the
    "last updated" time shown on the Leaders page header."""
    __tablename__ = "leader_sync_meta"

    id          = Column(Integer, primary_key=True)
    last_synced = Column(DateTime(timezone=True), nullable=True)
    ok          = Column(Boolean, default=True)
    message     = Column(Text, nullable=True)
    row_count   = Column(Integer, default=0)


class LeaderTaskDef(Base):
    """Global catalog of the daily leader-checklist tasks, collected in-bot.
    id = the historic sheet question number (1..13) so bot submissions and
    Google-Form rows share task ids on the /leaders dashboard. Seeded lazily
    from the dashboard's task list (services/leader_tasks.py); names are
    editable via the admin column modal, per-language."""
    __tablename__ = "leader_task_defs"

    id           = Column(Integer, primary_key=True)  # question number, 1-based
    name_uz      = Column(String, nullable=False)
    name_uz_cyrl = Column(String, nullable=False)
    name_ru      = Column(String, nullable=False)
    name_en      = Column(String, nullable=False)
    note_uz      = Column(String, nullable=True)
    note_uz_cyrl = Column(String, nullable=True)
    note_ru      = Column(String, nullable=True)
    note_en      = Column(String, nullable=True)
    # "What makes this task truly done" — read by the AI proof reviewer.
    # Single free text in any language: it started as prompt material, so it is
    # not translated. Blank ⇒ the task is not reviewable, and its photos are
    # left unjudged rather than measured against nothing.
    #
    # From 2026-09-06 this is the AI's text ALONE. Between 2026-08-15 and that
    # date it was also what the leader read as the task's description on the
    # /leaders «Vazifalar» tab, and one field could not serve both: a grader's
    # test ("the journal must be filled and its last entry must belong to this
    # shift") is not an instruction to a person. `description` below is the
    # leader's half of that split.
    criteria     = Column(Text, nullable=True)
    # What the LEADER is told to do, in their own terms — shown in the bot and
    # on the «Vazifalar» tab, and NEVER sent to the reviewer (leader_ai._prompt
    # does not know this column exists). Same chain and same single-text
    # convention as `criteria`.
    #
    # Blank at every level falls back to `criteria`, which is what every leader
    # was already reading, so nothing goes missing on the day this ships and a
    # task keeps a description until somebody writes it one. The fallback lives
    # in the RESOLVERS (effective_leader_config / requirements_for), never in
    # the raw admin layer — the matrix must go on showing an unwritten
    # description as unwritten.
    description  = Column(Text, nullable=True)
    # When a proof photo for THIS task may have been taken, "HH:MM" wall clock.
    # Either end NULL = fall back to the shift default (services/leader_ai.py
    # SHIFT_WINDOW: shift 1 07:00–20:00, shift 2 17:00–09:00), resolved per
    # field, so a task can narrow only its opening or only its deadline.
    win_from     = Column(String(5), nullable=True)
    win_to       = Column(String(5), nullable=True)
    # By when THIS task should be submitted, "HH:MM" wall clock in the shift's
    # day — INFORMATIONAL: shown to the leader on the /leaders «Vazifalar» tab,
    # never judged (a bot entry is still only measured against the day's filing
    # window, routers/leaders.WINDOW). NULL = no task-specific deadline; the
    # chain falls through supervisor → global and, blank everywhere, the tab
    # shows the day's filing deadline marked as such. Distinct from `win_to`:
    # that is when a photo may have been TAKEN, this is when the answer is DUE.
    deadline     = Column(String(5), nullable=True)
    # Is the DATE question asked for this task AT ALL? False = the proof does
    # not have to prove WHEN it was taken. The reviewer still transcribes any
    # clock it can see (so the flag can be flipped back and every stored verdict
    # re-decided for free), but `leader_ai.date_flags` returns nothing, so
    # `no_date`/`date_mismatch` can never be raised and — under the automatic
    # regime — can never deduct. For tasks whose proof is a screen that carries
    # no clock at all (an in-app checklist, a printed system report): the only
    # other options there are rejecting every honest filing, or leaving a
    # permanent flag nobody may act on. NULL at the two override levels below =
    # inherit; True everywhere is what the platform did before this existed.
    date_check   = Column(Boolean, nullable=False, default=True)
    # And if it IS asked — which HALF of "when" is judged? Two booleans under
    # `date_check`, which dominates both, giving one four-way rule:
    #   date_check F                             the question is not asked;
    #   day_check T + time_check T  STRICT       a SYSTEM clock must be readable
    #                                            and inside `win_from..win_to`;
    #   day_check T + time_check F  DATE ONLY    the day must be the report's
    #                                            day, the hour is never judged
    #                                            and the window is not a rule; a
    #                                            date printed ON SCREEN (an
    #                                            in-app date filter, a dated
    #                                            register row) counts, and a
    #                                            proof with no readable date at
    #                                            all is NOT flagged;
    #   day_check F + time_check T  TIME ONLY    the HOUR must be inside the
    #                                            window and the day is never
    #                                            compared — the answer for a
    #                                            proof whose clock is a phone
    #                                            status bar, which by
    #                                            construction carries no date.
    # (day_check F + time_check F judges nothing, i.e. `date_check` False said
    # with two extra columns; the admin never offers it and `date_flags` reads
    # it as the exemption it is.)
    #
    # Why DATE ONLY exists (user, 2026-08-17): most proofs here are screenshots
    # of THIS dashboard, where the day is plainly on screen but no OS clock is —
    # so strict mode answered `no_date` on honest filings, and the only escape
    # was exempting the day as well, i.e. losing the one fact the screen does
    # prove. TIME ONLY (user, 2026-09-07) is the same argument from the other
    # end: a status-bar clock proves the hour and can never prove the day, so
    # strict mode rejected proofs whose one readable fact was the very thing the
    # window asks about.
    #
    # `day_check` is a THIRD column rather than the free (date_check F,
    # time_check T) corner of the existing pair, and that is load-bearing: the
    # two resolve down the chain INDEPENDENTLY, so a unit that exempts the date
    # while inheriting `time_check` True from the global level already sits in
    # that corner and reads as exempt. Twelve supervisor rows did on the day
    # this shipped. Reusing the corner would have re-armed the date question on
    # every one of them, silently, as a deduction.
    #
    # NULL at the two override levels below = inherit; True everywhere is what
    # the platform did before either column existed.
    time_check   = Column(Boolean, nullable=False, default=True)
    # Must the DAY match the report's day? See `time_check` above for the whole
    # four-way rule — these two are read together and never alone.
    day_check    = Column(Boolean, nullable=False, default=True)
    # How many days AFTER the report day the proof's date may also be. 0 — only
    # the report day itself, which is what every task did before this existed
    # and what every task still resolves to unless an admin says otherwise.
    #
    # It exists because some proofs are dated by what they are ABOUT, not by
    # when they were made: a work schedule filed on the 18th is the schedule
    # FOR the 19th, so its only visible date is tomorrow's (T11, user
    # 2026-08-19). Under the plain rule that is `date_mismatch` on every honest
    # filing, and the only escapes were exempting the date entirely or giving
    # the task a fake overnight window — one throws the check away, the other
    # hides it in a field that means something else.
    #
    # Deliberately NOT expressible in `criteria`: `leader_ai._prompt` never
    # tells the model which day the report is for, so a written "+1 kun" rule
    # is a rule nothing can evaluate. The day question is the backend's, and
    # this is where its answer widens. NULL at the two override levels below =
    # inherit; 0 here is the chain's floor.
    date_plus    = Column(Integer, nullable=False, default=0)
    # HOW the proof is collected. "screenshot" — the leader sends images to the
    # bot chat, which is every task's behaviour and the platform's only mode
    # before 2026-08-19. "camera" — the bot offers a mini-app button instead and
    # the photo is TAKEN in our own camera page, which stamps it with the
    # SERVER's clock: the leaders this was built for were editing the timestamp
    # a third-party camera app wrote, and a stamp the phone can author proves
    # nothing. A camera task therefore has no upload path at all — that is the
    # whole point, so it must never become "camera, but you may also send a
    # file". Same global → supervisor → leader chain as `min_media`; NULL at the
    # two override levels below = inherit, and "screenshot" at this level is the
    # floor, so nothing changes anywhere until an admin picks camera.
    proof_kind   = Column(String(12), nullable=False, default="screenshot")
    # WHICH automatic check decides this task, or NULL for the ordinary case:
    # a proof somebody files and a person or Gemini judges.
    #
    # GLOBAL and not on the global → supervisor → leader chain, deliberately.
    # The chain answers questions a unit may reasonably differ on (how many
    # photos, which hours, what a correct proof looks like); WHAT «Kunlik plan»
    # means is not one of them — it is the same question about the same
    # dashboard for every unit on the platform, and a per-unit answer would be
    # a per-unit definition of a word. What IS per unit is WHEN it is asked,
    # and that is the chain `deadline` beside it, so a night shift can be asked
    # at 23:00 what a day shift is asked at 10:00.
    #
    # Reading it is `leader_auto.check_of`; the values are its CHECKS keys.
    auto_check   = Column(String(24), nullable=True)
    # Virtual-default weight: a supervisor with no leader_task_settings row for
    # this task uses this (the seeded weights sum to 100, so untouched
    # supervisors never trip the ≠100 warning).
    default_weight = Column(Integer, nullable=False, default=0)
    # ── the catalog: where a task sits, whether it is on, and when it lives ──
    # Added 2026-09-07, when tasks stopped being a fixed thirteen an admin could
    # only rename and became a register an admin can add to, put in order and
    # retire.
    #
    # The virtual-default `enabled` the chain never had. Every resolver read a
    # supervisor with no row as `True`; a task created FOR two units has to be
    # able to read as False for everybody else, and there was no level that
    # could say so. TRUE here is exactly what the resolvers hard-coded, so
    # every existing row and every box that never ran the migration behaves
    # byte-for-byte as before.
    default_enabled   = Column(Boolean, nullable=False, default=True)
    # The same story for the photo count: `1` is the number the resolvers
    # hard-coded, now stated where an admin can change it.
    default_min_media = Column(Integer, nullable=False, default=1)
    # Where this task sits in the checklist. Backfilled `= id`, so the order
    # every reader already saw is the order it starts with; every catalog read
    # orders by `(sort_order, id)`, the id being the tiebreaker that keeps the
    # sequence total when two rows are handed the same position.
    sort_order        = Column(Integer, nullable=False, default=0)
    # WHEN this task is asked, "YYYY-MM-DD" — the same shape and the same rule
    # as `LeaderUnitSetting.cell_from`, and a plain string for the same reason:
    # the comparison is against `leader_tasks.effective_date(shift)`, which is
    # an ISO string, and one type on both sides is what keeps the two from
    # drifting.
    #
    # HARD floors, compared against the SHIFT's effective date and NEVER
    # `date.today()`: shift 2's night belongs to the date its 17:00 boundary
    # opened, so a floor read off the calendar starts a night shift a day late —
    # the class of bug that closed shift-2 tasks before their windows opened on
    # 26 Aug. NULL on both = the task has always been asked and still is, which
    # is what every row that predates this holds.
    active_from       = Column(String(10), nullable=True)
    # …and when it stops being asked. `>=` this date the task leaves the ACTIVE
    # set — the bot menu, the day close, the score and the «Vazifalar» tab — but
    # NOTHING is deleted: `ensure_task_defs` still returns it, so a past day's
    # report keeps its task names and `task_weights` keeps its historical
    # completions. Archiving is never a DELETE: three FKs and nine plain-integer
    # `task_id` tables (entries, photos, AI reviews, disputes, late proofs,
    # overrides, captures, pending changes, the config audit) would dangle.
    archived_from     = Column(String(10), nullable=True)


class LeaderTaskSetting(Base):
    """Per-supervisor override of one task's config. Absent row = the virtual
    default (enabled, min_media 1, LeaderTaskDef.default_weight). The name_*
    columns rename the task for this supervisor's whole team; NULL = the
    global LeaderTaskDef name."""
    __tablename__ = "leader_task_settings"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=False, index=True)
    task_id    = Column(Integer, ForeignKey("leader_task_defs.id"), nullable=False)
    enabled    = Column(Boolean, nullable=False, default=True)
    min_media  = Column(Integer, nullable=False, default=1)
    weight     = Column(Integer, nullable=False, default=0)
    name_uz      = Column(String, nullable=True)
    name_uz_cyrl = Column(String, nullable=True)
    name_ru      = Column(String, nullable=True)
    name_en      = Column(String, nullable=True)
    # Per-supervisor "definition of done" for the AI reviewer. NULL = inherit
    # the global LeaderTaskDef.criteria.
    criteria     = Column(Text, nullable=True)
    # Per-supervisor instruction to the leader. NULL = inherit the global one.
    # Never reaches the reviewer — see LeaderTaskDef.description.
    description  = Column(Text, nullable=True)
    # Per-supervisor proof-photo window. NULL = inherit the global one (and
    # through it the shift default). Each end inherits on its own.
    win_from     = Column(String(5), nullable=True)
    win_to       = Column(String(5), nullable=True)
    # Per-supervisor submission deadline (informational). NULL = inherit global.
    deadline     = Column(String(5), nullable=True)
    # Per-supervisor "is the date checked at all". NULL = inherit the global
    # answer; False exempts this unit's filings from the date question.
    date_check   = Column(Boolean, nullable=True)
    # Per-supervisor "must the CLOCK be proven". NULL = inherit; False with
    # `day_check` True = date-only for this unit (see LeaderTaskDef.time_check).
    time_check   = Column(Boolean, nullable=True)
    # Per-supervisor "must the DAY match". NULL = inherit; False with
    # `time_check` True = time-only for this unit.
    day_check    = Column(Boolean, nullable=True)
    # Per-supervisor tolerance: how many days after the report day the proof's
    # date may also be. NULL = inherit the global answer (see
    # LeaderTaskDef.date_plus).
    date_plus    = Column(Integer, nullable=True)
    # Per-supervisor proof collection mode. NULL = inherit the global one. This
    # is the level the camera pilot is switched on at (see
    # LeaderTaskDef.proof_kind).
    proof_kind   = Column(String(12), nullable=True)

    __table_args__ = (UniqueConstraint("manager_id", "task_id", name="uq_ltask_setting"),)


class LeaderTaskLeaderSetting(Base):
    """Per-LEADER override of one task's config — the third level of the
    global → supervisor → leader chain. Every field is nullable: NULL means
    "inherit from the supervisor's effective value"; the whole row absent
    means full inherit. Supervisor/column edits never touch these rows."""
    __tablename__ = "leader_task_leader_settings"

    id        = Column(Integer, primary_key=True, autoincrement=True)
    leader_id = Column(Integer, ForeignKey("role_profiles.id"), nullable=False, index=True)
    task_id   = Column(Integer, ForeignKey("leader_task_defs.id"), nullable=False)
    enabled   = Column(Boolean, nullable=True)
    min_media = Column(Integer, nullable=True)
    weight    = Column(Integer, nullable=True)
    name_uz      = Column(String, nullable=True)
    name_uz_cyrl = Column(String, nullable=True)
    name_ru      = Column(String, nullable=True)
    name_en      = Column(String, nullable=True)
    # Per-leader "definition of done" for the AI reviewer. NULL = inherit the
    # supervisor's effective criteria.
    criteria     = Column(Text, nullable=True)
    # Per-leader instruction to the leader. NULL = inherit the supervisor's
    # effective description. Never reaches the reviewer.
    description  = Column(Text, nullable=True)
    # Per-leader proof-photo window. NULL = inherit the supervisor's effective
    # one, per field.
    win_from     = Column(String(5), nullable=True)
    win_to       = Column(String(5), nullable=True)
    # Per-leader submission deadline (informational). NULL = inherit.
    deadline     = Column(String(5), nullable=True)
    # Per-leader "is the date checked at all". NULL = inherit the supervisor's
    # effective answer.
    date_check   = Column(Boolean, nullable=True)
    # Per-leader "must the CLOCK be proven". NULL = inherit (see
    # LeaderTaskDef.time_check for the whole four-way rule).
    time_check   = Column(Boolean, nullable=True)
    # Per-leader "must the DAY match". NULL = inherit.
    day_check    = Column(Boolean, nullable=True)
    # Per-leader tolerance in days after the report day. NULL = inherit the
    # supervisor's effective answer (see LeaderTaskDef.date_plus).
    date_plus    = Column(Integer, nullable=True)
    # Per-leader proof collection mode. NULL = inherit the supervisor's
    # effective one (see LeaderTaskDef.proof_kind).
    proof_kind   = Column(String(12), nullable=True)

    __table_args__ = (UniqueConstraint("leader_id", "task_id", name="uq_ltask_leader_setting"),)


class LeaderTaskExample(Base):
    """An admin-uploaded EXAMPLE proof photo for one checklist task — "a correct
    proof looks like this". Read by the AI proof reviewer as reference images
    beside the written criteria, and shown to the leader on the /leaders
    «Vazifalar» tab. Bytes live in the DB for the same reason ProfilePhoto's do
    — a row survives deploys, restores and the dbdump tab — and are re-encoded
    to a ≤1280px JPEG before landing here, the exact size the Gemini request
    would shrink them to anyway.

    2026-09-04: an example belongs to a LEVEL of the same global → supervisor
    → leader chain `criteria` walks, because the two are one statement of what
    a correct proof looks like — one written, one shown — and they are edited
    in the same block of the same modal. Keyed by task alone, they could not
    be: an admin who wrote a definition of done for two leaders and uploaded
    the matching screenshot beside it got the text scoped and the PICTURE on
    every leader on the platform, which is precisely the shape of the camera
    setting that reached everybody on 2026-08-19.

    `manager_id` / `leader_id` say which level a row sits at — both NULL =
    global, which is what every row written before this carried and why the
    migration moves nothing. Resolved by `leader_ai.example_ids_map`, whose one
    rule is that the NARROWEST level holding any photos wins WHOLE: a leader
    with their own example sees theirs INSTEAD of the global one, never both,
    mirroring `criteria_for`'s first-non-blank. A union would hand the leader
    two answers to "what should this look like" and no way to tell which of
    them was meant for them."""
    __tablename__ = "leader_task_examples"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    task_id    = Column(Integer, ForeignKey("leader_task_defs.id"), nullable=False, index=True)
    # The level this example sits at. Both NULL = global (the chain's floor);
    # manager_id alone = that supervisor's whole unit; leader_id set = that one
    # leader. Nullable on purpose — an ADD COLUMN cannot be anything else, and
    # NULL is exactly the "global" every pre-existing row already meant.
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=True, index=True)
    leader_id  = Column(Integer, ForeignKey("role_profiles.id"), nullable=True, index=True)
    mime       = Column(String, nullable=False, default="image/jpeg")
    data       = Column(LargeBinary, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class LeaderTaskDay(Base):
    """One leader's in-bot checklist day. Created lazily on the first saved
    task; closed_at set by «KUNNI YOPISH», or auto-set when a bygone open day
    is finalized on the leader's next /tasks (its unanswered tasks recorded as
    not-done, reason "-"). Once closed, entries are immutable and the day
    surfaces on the /leaders dashboard — where a Google-Sheet row for the same
    (leader, date) still wins over this one. The `date` follows the leader's
    shift boundary (services/leader_tasks.effective_date): shift 1 is the plain
    calendar day, shift 2 turns at 17:00 — the hour that shift starts, and the
    hour its 17:00 → 09:00 filing window opens.

    2026-09-02: a day may also belong to ONE CELL. On a unit switched to
    per-cell filing (`LeaderUnitSetting.cell_from`), a leader files a COMPLETE
    separate checklist for each cell they own — own day row, own score, own
    report page, own DM — so `cell_id` is what tells those days apart. NULL =
    filed before the unit's floor, or on a unit that was never switched: those
    rows are exactly what they always were, which is why the switch can be
    cleared and why history never moves. See `services/leader_cells.py`."""
    __tablename__ = "leader_task_days"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    leader_id  = Column(Integer, ForeignKey("role_profiles.id"), nullable=False, index=True)
    manager_id = Column(Integer, nullable=False, index=True)  # supervisor unit at save time
    date       = Column(String(10), nullable=False, index=True)  # ISO "YYYY-MM-DD"
    # The cell this checklist is FOR — NULL on every pre-switch day. Read
    # through `leader_cells.expected_days()`; never derived from the leader's
    # current cell list, because a cell reassigned tomorrow must not rewrite
    # which cell yesterday's checklist was filed against.
    cell_id    = Column(Integer, ForeignKey("cells.id"), nullable=True, index=True)
    closed_at  = Column(DateTime(timezone=True), nullable=True)
    completion = Column(Numeric(6, 2), nullable=True)  # weighted %, stamped at close
    # Task ids an ADMIN took back on this day (leader_close.reopen_task). Kept
    # on the DAY and not on the entry because the admin's «Tozalash» DELETES
    # the entry, and the grace has to outlive it: without that, the per-task
    # deadline sweep re-closes an emptied task as "not done" within five
    # minutes and the reopen silently undoes itself. Read through
    # `leader_close.reopened_tasks()`; it moves a task onto the DAY's filing
    # deadline, never off a deadline altogether.
    reopened   = Column(JSONB, nullable=True)
    # «Kunni yopish» on a PER-TASK unit (2026-10-14): the leader says they are
    # done with the day, late proofs included. `closed_at` stays what it always
    # was — the moment the last task closed, which everything downstream reads
    # — and this is the second, later act: it shuts the late door for this
    # checklist (`leader_late_proof.eligible`) and lets the unit's held late
    # proofs go to the brigadir once every leader is done. NULL = not pressed;
    # the 24:00 / 12:00 cut-off ends the window without writing here.
    finished_at = Column(DateTime(timezone=True), nullable=True)
    finished_by = Column(String(160), nullable=True)

    # ONE checklist per (leader, date, cell) — an EXPRESSION index, not a plain
    # UniqueConstraint, and that is load-bearing. Postgres treats NULLs as
    # DISTINCT inside a unique key, so `UNIQUE(leader_id, date, cell_id)` would
    # cheerfully accept two cell-less days for one leader and hand the bot an
    # arbitrary one of them — the exact breakage this constraint exists to
    # prevent, reintroduced by widening it naively. `COALESCE(cell_id, 0)`
    # folds every pre-switch row onto one value, so the guarantee for a
    # cell-less day is byte-for-byte the old one and no data migration is
    # needed. `startup.add_leader_task_cell` swaps the constraint for this
    # index on an existing box; `create_all` builds it directly on a new one.
    __table_args__ = (
        Index("uq_ltask_day", "leader_id", "date",
              func.coalesce(cell_id, 0), unique=True),
    )


class LeaderTaskEntry(Base):
    """One task's answer within a LeaderTaskDay: done (Ha) with proof media, or
    not done (Yo'q) with a reason. Deleted wholesale when the leader resets the
    task before closing the day (channel posts stay as the audit trail)."""
    __tablename__ = "leader_task_entries"

    id       = Column(Integer, primary_key=True, autoincrement=True)
    day_id   = Column(Integer, ForeignKey("leader_task_days.id"), nullable=False, index=True)
    task_id  = Column(Integer, nullable=False)
    done     = Column(Boolean, nullable=False)
    reason   = Column(Text, nullable=True)
    saved_at = Column(DateTime(timezone=True), server_default=func.now())
    # PER-TASK submission only (see LeaderUnitSetting.per_task_close): when the
    # leader closed THIS task. NULL = still a draft — the answer is saved, the
    # photos are on the roll, and both can still be changed. Set = locked
    # forever and handed to the AI on its own.
    #
    # Read through `leader_close.locked()`, never directly: on a unit that does
    # not use per-task submission this column stays NULL and the DAY's own
    # `closed_at` is what makes an entry immutable, exactly as before.
    closed_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (UniqueConstraint("day_id", "task_id", name="uq_ltask_entry"),)


class LeaderAutoCheck(Base):
    """One automatic checklist verdict — the ledger of `services/leader_auto.py`.

    A task whose `proof_kind` is "auto" is not filed by anybody: at a fixed hour
    the platform reads the dashboard (or the concerns register), decides, writes
    the leader's `LeaderTaskEntry` itself and closes the task. This table is
    what makes that pass idempotent and, more importantly, ANSWERABLE — a score
    that moved because of a machine has to be explainable months later, and the
    entry alone carries only a verdict.

    One row per (leader, date, cell, task), the key every per-cell surface on
    this platform uses, with the same COALESCE expression index `uq_ltask_day`
    needs and for the same reason: Postgres treats NULLs as DISTINCT inside a
    unique key, so a plain four-column constraint would accept two cell-less
    rows for one leader-day.

    A row is written at the WARNING (30 minutes before), so `warned_at` with
    `checked_at` NULL is «told, not yet checked». Code `no_day` (outcome
    «skipped», no entry) is «at the check there was no checklist to write on» —
    and from 2026-09-23 such a row still carries the verdict the page gave AT
    the hour, in `facts.at_hour`, which is written onto the checklist the moment
    it appears (`leader_auto`, «MEASURED AT THE HOUR»). A `no_day` row without
    it predates that: its hour went unmeasured.
    """
    __tablename__ = "leader_auto_checks"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    leader_id  = Column(Integer, ForeignKey("role_profiles.id"), nullable=False, index=True)
    date       = Column(String(10), nullable=False, index=True)   # the CHECKLIST day
    cell_id    = Column(Integer, ForeignKey("cells.id"), nullable=True, index=True)
    task_id    = Column(Integer, nullable=False)
    manager_id = Column(Integer, nullable=False, index=True)       # the unit at check time
    check      = Column(String(24), nullable=False)                # leader_auto.CHECKS key
    due_at     = Column(DateTime(timezone=True), nullable=True)    # the instant it was asked at
    warned_at  = Column(DateTime(timezone=True), nullable=True)
    checked_at = Column(DateTime(timezone=True), nullable=True)
    # passed | failed | skipped — never NULL once `checked_at` is set
    outcome    = Column(String(12), nullable=True)
    # WHY, as a stable key the four locales render: no_plan, no_staffing,
    # no_concern, under_target, no_sap_code, started_late, no_data …
    code       = Column(String(32), nullable=True)
    # The numbers the verdict was taken on — the whole reason this row exists.
    facts      = Column(JSONB, nullable=True)
    entry_id   = Column(Integer, nullable=True)   # indexed by startup (ix_ltask_auto_entry)

    __table_args__ = (
        Index("uq_ltask_auto", "leader_id", "date",
              text("COALESCE(cell_id, 0)"), "task_id", unique=True),
    )


class LeaderTaskCapture(Base):
    """In-flight /tasks capture state — the leader is mid-answer, sending proof
    photos or a failure reason. DB-backed, NOT in-memory: Passenger runs several
    worker processes and consecutive webhook updates land on different workers,
    so process memory loses the flow between the button tap and the next message
    (the same reason broadcast_drafts exists). One row per Telegram account;
    stale rows expire via updated_at."""
    __tablename__ = "leader_task_captures"

    telegram_id = Column(BigInteger, primary_key=True)
    stage       = Column(String, nullable=False)  # photos | reason | confirm_reason
    leader_id   = Column(Integer, nullable=False)  # role_profiles.id
    task_id     = Column(Integer, nullable=False)
    # WHICH CELL's checklist this capture belongs to on a per-cell unit. NULL =
    # a cell-less day, i.e. every capture before the switch. It must be stored
    # rather than re-derived when the photos land: the leader can leave the
    # capture open, walk to another cell's menu and come back, and a capture
    # that re-resolved the cell at save time would file the shots against
    # whichever cell was touched last.
    cell_id     = Column(Integer, nullable=True)
    chat_id     = Column(BigInteger, nullable=False)
    message_id  = Column(BigInteger, nullable=True)   # counter / prompt message
    min_media   = Column(Integer, nullable=False, default=1)
    media       = Column(JSONB, default=list)         # [[channel file_id, channel msg id], …]
    reason      = Column(Text, nullable=True)
    updated_at  = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class LeaderTaskMedia(Base):
    """A proof photo re-uploaded (as bytes) to the archive channel. file_id /
    message_id are the CHANNEL copy's — the private-chat original is never
    stored, per spec."""
    __tablename__ = "leader_task_media"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    entry_id   = Column(Integer, ForeignKey("leader_task_entries.id"), nullable=False, index=True)
    file_id    = Column(String, nullable=False)
    message_id = Column(BigInteger, nullable=True)
    pos        = Column(Integer, nullable=False, default=0)


class LeaderUnitSetting(Base):
    """Per-supervisor settings for the in-bot checklist that belong to the UNIT
    rather than to any one task.

    `per_task_close` is the first: with it on, that supervisor's leaders never
    close a DAY — they close each task on its own, which locks it irreversibly
    and sends only that task's proofs to the AI. The day then closes itself when
    the last enabled task is closed.

    `bot_from` is the second: the day this unit's BOT filings start COUNTING.
    Before it the unit is REHEARSING — its leaders fill the checklist in the bot
    to learn it, while the register, the score and the day report all keep
    reading the Google-Form sheet row for the same day. It exists because a unit
    is switched into camera capture on the day somebody has time to teach it,
    and that day's fumbling must not become the day's record. NULL = no
    rehearsal window, which is every unit until an admin opens one.

    Deliberately NOT on the global → supervisor → leader task chain: neither is
    a property of a task, and putting them there would let one be set at a level
    that means "everybody" — which is exactly how the camera pilot reached every
    leader on the platform twice (2026-08-19). An absent row means off / no
    rehearsal, so a unit is only ever in either state because somebody said so.
    """
    __tablename__ = "leader_unit_settings"

    manager_id     = Column(Integer, ForeignKey("managers.id"), primary_key=True)
    per_task_close = Column(Boolean, nullable=False, default=False)
    # "YYYY-MM-DD" — read through `leader_bot.bot_from_floors()`, which is
    # where the merge rule lives; a floor earlier than the camera pilot's own
    # MERGE_FROM cannot resurrect bot days that predate it.
    bot_from       = Column(String(10), nullable=True)
    # `cell_from` is the third, and the same shape for the same reason: the day
    # this unit's leaders start filing ONE CHECKLIST PER CELL instead of one per
    # day. NULL = not switched, which is every unit until an admin turns one on
    # — the operator's standing instruction (2026-09-02) is that nobody is
    # switched by default and units are enrolled by hand.
    #
    # A DATE and not a boolean, because the switch must not reach backwards:
    # days before it were filed as one-per-leader and are read exactly as they
    # always were, so turning a unit on cannot move a score anybody has already
    # been told. Clearing it is the rollback and needs no migration — new days
    # go back to being cell-less from the next effective date, and the per-cell
    # days already filed stay readable and scored.
    #
    # Compared against `leader_tasks.effective_date(shift)`, never against the
    # calendar day: shift 2's night belongs to the date its 17:00 boundary
    # opened, so a floor of "today" set at 15:00 makes tonight the first
    # per-cell night. `services/leader_cells.py` is THE reader.
    cell_from      = Column(String(10), nullable=True)


class IdleSourceSetting(Base):
    """Where a supervisor unit's ojidaniya minutes come from — per UNIT, dated.

    ``cells`` makes the figure the headcount-weighted mean of the unit's cells'
    interval unions (``services/idle_source.py`` is THE definition) FROM
    ``from_date`` onward; ``sheet`` (what an absent row means) is the «Смена
    отчёт» row the brigadir types at end of shift.

    **From ``idle_source.CELLS_FROM`` (2026-08-27) this table governs the days
    BEFORE that floor only**: every unit reads its cells from the floor on, so
    a row can still start one EARLIER (the pilot's 2026-08-21) and still keep a
    unit's earlier days on the sheet, but neither value reaches a day the floor
    covers. The date is what keeps history honest: an admin flipping the toggle
    moves the rule for the days it can reach and never rewrites the days behind,
    and where the cells answer a day the sheet is not read even though a row
    exists — two sources answering one day is how a figure stops being
    explainable.

    Per SUPERVISOR, like `LeaderUnitSetting`, and for the same reason it is not
    on a global → unit chain: a level that means "everybody" is one mis-tap away
    from switching every unit on the platform mid-shift — which is exactly why
    the fleet-wide rule is a constant in code and not a row anybody can save. A
    `cells` row without a from-date is refused on write and read as NOT
    switched.
    """
    __tablename__ = "idle_source_settings"

    manager_id = Column(Integer, ForeignKey("managers.id"), primary_key=True)
    source     = Column(String(10), nullable=False, server_default="sheet", default="sheet")
    from_date  = Column(String(10), nullable=True)      # ISO "YYYY-MM-DD"
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class LeaderTaskPhoto(Base):
    """One proof photo TAKEN in the mini-app camera (`proof_kind == "camera"`).

    The roll a leader builds up for one (day, task) while the day is open: slot
    0..N-1 are the required shots, anything above is an extra. A slot is
    RETAKEN, never emptied — a required proof cannot be deleted back into a gap,
    which is the one destructive move a stray tap could otherwise make. The row
    is deleted only when its slot is retaken or an extra is removed; the archive
    channel keeps every version, exactly as the bot flow's channel posts do.

    Why a table of its own rather than more `LeaderTaskMedia` rows: those hang
    off a LeaderTaskEntry, which only exists once the task is ANSWERED, and this
    roll has to survive a leader who shot two of three photos and closed the
    app. When the roll reaches `min_media` the entry is written and these rows
    are mirrored into `leader_task_media` in slot order, so every existing
    reader — dashboard rows, the media proxy, the AI reviewer, the day report —
    keeps working with no knowledge of this table.

    `captured_at` is the shot's own clock and the ONLY time anything is judged
    by: it is the server's, handed to the page at open and advanced there by a
    MONOTONIC counter, so editing the phone's clock (the abuse this whole
    feature exists to stop) moves nothing. `received_at` is when the bytes
    arrived — later than `captured_at` by minutes when the shot was taken with
    no signal and flushed from the offline queue afterwards, which is what
    `deferred` marks. `late` is the capture falling outside the task's photo
    window; it is recorded here for the UI, while the DEDUCTION comes from the
    ordinary date machinery (services/leader_ai.date_flags), which reads the
    same instant out of `LeaderAiReview.clocks`.
    """
    __tablename__ = "leader_task_photos"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    day_id      = Column(Integer, ForeignKey("leader_task_days.id"), nullable=False, index=True)
    leader_id   = Column(Integer, nullable=False, index=True)   # role_profiles.id
    task_id     = Column(Integer, nullable=False)
    slot        = Column(Integer, nullable=False, default=0)
    file_id     = Column(String, nullable=False)                # archive-channel copy
    message_id  = Column(BigInteger, nullable=True)
    captured_at = Column(DateTime(timezone=True), nullable=False)
    received_at = Column(DateTime(timezone=True), server_default=func.now())
    # Exactly the text burnt into the image, so what a reviewer reads on the
    # picture and what the register prints can never drift apart.
    stamp       = Column(String(40), nullable=True)
    late        = Column(Boolean, nullable=False, default=False)
    deferred    = Column(Boolean, nullable=False, default=False)
    # Phone clock − server clock at capture, seconds. Diagnostic only: nothing
    # is judged by it, but a fleet of phones suddenly hours off is worth seeing.
    skew_s      = Column(Integer, nullable=True)
    # The PAGE's own id for the shot, minted before the first upload attempt and
    # carried with the blob into the offline queue. It is what makes the upload
    # idempotent, and the roll only reads right because of it: when the signal
    # dies between the bytes landing here and the reply reaching the phone, the
    # page cannot tell "never arrived" from "arrived, answer lost", so it re-
    # sends — and without a key the second POST wrote a SECOND row holding the
    # same picture with the same burnt stamp. NULL on rows written before this
    # column existed and on any request that sends no key; Postgres ignores
    # NULLs in a unique index, so those behave exactly as they always did.
    client_key  = Column(String(64), nullable=True)

    __table_args__ = (
        UniqueConstraint("day_id", "task_id", "slot", name="uq_ltask_photo_slot"),
        # Per LEADER rather than per day: a shot queued across the day boundary
        # is still the same shot, while two leaders' keys are none of each
        # other's business — a collision between them must never cost anybody a
        # photo. This is the backstop for two copies of one upload racing (the
        # drain can fire from the mount effect and from `online` at the same
        # moment); the lookup in save_photo handles the ordinary replay.
        Index("uq_ltask_photo_client_key", "leader_id", "client_key", unique=True),
    )


class LeaderAiReview(Base):
    """One AI verdict on one task's proof photos, for either collection layer.

    Keyed by `ref`, a stable string built in services/leader_ai.py — the bot
    entry id, or the form's submission id + task number. It deliberately does
    NOT key on leader_checklists.id: the leaders sheet syncs by wipe-and-reload,
    so a row id changes on every Refresh and would re-review the whole history.

    A row exists from the moment the report is discovered (`status="pending"`),
    so the queue IS this table — a drain looks for pending rows rather than
    diffing two datasets. Verdicts are never recomputed once written; only
    `error` rows are retried, bounded by `attempts`.
    """
    __tablename__ = "leader_ai_reviews"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    ref        = Column(String, nullable=False, unique=True, index=True)
    source     = Column(String(8), nullable=False)          # "bot" | "sheet"
    date       = Column(String(10), nullable=False, index=True)
    task_id    = Column(Integer, nullable=False)
    leader_id  = Column(Integer, nullable=True, index=True)  # role_profiles id when resolved
    manager_id = Column(Integer, nullable=True)
    shift      = Column(Integer, nullable=True)              # decides the date window

    # pending → ok | flagged | skipped | error
    status     = Column(String(10), nullable=False, default="pending", index=True)
    # Machine-readable reasons, rendered as chips: "date_mismatch" | "no_date" |
    # "off_topic" | "not_proven" | "unreadable". Empty on a clean pass.
    flags      = Column(JSONB, nullable=False, default=list)
    # The timestamp the model actually read off the image, verbatim, so an
    # admin can judge the judge without opening the photo. DERIVED from `clocks`
    # (leader_ai.clocks_text) — kept as a column because every list, export and
    # legacy row already reads it.
    image_date = Column(String, nullable=True)
    # The same clocks in NUMBERS, one entry per proof photo:
    #   {raw, month, day, time, source?}   month/day 0 and time "" = not visible
    # This is what makes the date verdict re-derivable. The model transcribes
    # here and judges nothing; `leader_ai.date_flags` compares these against the
    # task's window, so changing a window corrects every affected verdict with
    # no AI call. A verdict written before this column existed is backfilled by
    # parsing `image_date` (see startup.add_leader_ai_clocks).
    clocks     = Column(JSONB, nullable=False, default=list)
    # The verdict prose, per language — the page renders it in the viewer's own.
    reason_uz      = Column(Text, nullable=True)
    reason_uz_cyrl = Column(Text, nullable=True)
    reason_ru      = Column(Text, nullable=True)
    reason_en      = Column(Text, nullable=True)

    photos     = Column(Integer, nullable=False, default=0)  # images actually sent
    model      = Column(String, nullable=True)
    attempts   = Column(Integer, nullable=False, default=0)
    error      = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    reviewed_at = Column(DateTime(timezone=True), nullable=True)

    # ── the human decision ───────────────────────────────────────────────────
    # A flag with no terminal state is a flag the admin re-reads forever: the
    # triage queue has no bottom, and "12 suspect" means "12 ever", not "12 left
    # to look at". These four columns are what give a verdict an end.
    #   NULL       → still in the queue
    #   approved   → a human looked and the AI was wrong; flag retired
    #   rejected   → the AI was right; the task stops counting toward the day
    #   requeried  → the leader was asked to re-file; no penalty yet
    # `rejected` is the only value that changes a number anywhere (see
    # routers/leaders.py `_apply_overlays`), which is why it is stored as a
    # decision and never inferred from `flags`.
    resolution      = Column(String(12), nullable=True, index=True)
    resolved_by     = Column(String(160), nullable=True)   # actor's display name
    resolved_at     = Column(DateTime(timezone=True), nullable=True)
    resolution_note = Column(Text, nullable=True)


class LeaderDayReport(Base):
    """The ledger of verification reports already DMed for one leader-day.

    The automatic regime (shift 1, from `leader_ai.AUTO_FROM`) DMs the unit's
    supervisor and the leader once every task of a day has been judged, and
    again whenever a later ruling MOVES the day's score. `score_sent` is what
    makes the second half possible: without a record of the number the last DM
    carried, "did this change?" is unanswerable and the choice is between never
    correcting a stale figure and re-sending on every drain pass.

    Keyed by `report_key` — `leader_ai.report_key()`, the same grouping the
    queue and the census use — never by checklist row: leader_checklists is
    wiped and reloaded on every sheet refresh, so a row-keyed ledger would
    forget what it had sent and re-notify the whole week on the next sync.
    """
    __tablename__ = "leader_day_reports"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    report_key = Column(String, nullable=False, unique=True, index=True)
    uid        = Column(String, nullable=True)     # what /api/leaders prints
    date       = Column(String(10), nullable=False, index=True)
    shift      = Column(Integer, nullable=True)
    leader_id  = Column(Integer, nullable=True, index=True)
    leader_name = Column(String(160), nullable=True)
    manager_id = Column(Integer, nullable=True, index=True)

    # The day's adjusted score as of the last DM, and what it was made of. A
    # later re-review or human ruling is a "correction" only when it moves this.
    score_sent    = Column(Integer, nullable=False, default=0)
    rejected_sent = Column(Integer, nullable=False, default=0)
    tasks_total   = Column(Integer, nullable=False, default=0)

    sends        = Column(Integer, nullable=False, default=0)
    first_sent_at = Column(DateTime(timezone=True), server_default=func.now())
    last_sent_at  = Column(DateTime(timezone=True), nullable=True)


class LeaderUnitReport(Base):
    """The ledger of the BRIGADIR's day digest — one row per (unit, date).

    From `leader_unit_report.DIGEST_FROM` a brigadir is no longer DMed once per
    leader-day. The unit's whole day arrives as ONE message — every leader who
    owed a checklist, what each scored, what was rejected, who never filed —
    and this row is what makes "once" and "again only when it changed" true.

    `state_sent` is the table as it stood in the last DM (row key → [state,
    printed score], plus the names, so a row that later leaves the table can
    still be named in the update). `dirty_at` is when something first changed
    after that DM: the sweep sends the update once the unit has been quiet for a
    few minutes, so an admin ruling on five objections in a row sends one
    message, not five. `parked` says why a unit-day will never be digested, so
    the sweep stops asking — `sends = 0` keeps a park distinguishable from a
    send, the `LeaderDayReport` rule.
    """
    __tablename__ = "leader_unit_reports"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, nullable=False, index=True)
    date       = Column(String(10), nullable=False, index=True)
    shift      = Column(Integer, nullable=True)

    state_sent = Column(JSONB, nullable=True)
    dirty_at   = Column(DateTime(timezone=True), nullable=True)
    parked     = Column(String(120), nullable=True)

    sends         = Column(Integer, nullable=False, default=0)
    first_sent_at = Column(DateTime(timezone=True), nullable=True)
    last_sent_at  = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("uq_leader_unit_report", "manager_id", "date", unique=True),
    )


class LeaderAiDispute(Base):
    """An objection to one automatic AI rejection, and the two rulings on it.

    A flag costs its task the whole weight the moment it is written and nobody
    presses anything to make that happen, so the way back has to be at least as
    reliable as the deduction. Until 2026-08-30 it was not: only the unit's
    BRIGADIR could object, in one step, straight to an admin — so the person
    who was actually judged could not speak, and the admin ruled on a
    second-hand paraphrase of an argument nobody had recorded.

    It now runs the same three-stage chain as a late proof (`LeaderLateProof`),
    because a leader who missed a deadline and a leader the machine misjudged
    are the same person asking the same thing:

      leader     files with their own note, off the day report they were sent
      supervisor the unit's brigadir REJECTS it (final) or UPLIFTS it with
                 their own mandatory written case — they cannot restore the
                 weight themselves
      admin      reads BOTH notes and decides whether it is pointed

    `status` is the stage AND the outcome, one column: "supervisor" → "admin"
    → "approved" | "rejected", plus "cancelled" for a settled ruling taken
    back. `services/leader_dispute.py` is THE definition of the chain — which
    stage a filing enters at is decided by who filed it, which is also what
    makes every row written under the old one-stage flow read correctly
    unchanged: those were all filed by a brigadir and all waiting on an admin,
    i.e. they entered at the admin stage.

    Keyed by the verdict's `ref`, not by `review_id`: a review row is
    re-creatable from its ref (discovery re-inserts a deleted row, «stop and
    clear» deletes never-judged ones), so a dispute hung off the numeric id
    would lose its subject. One LIVE row per ref — a re-filed objection after a
    refusal replaces the old one, exactly like a late request.

    Approval writes `resolution="approved"` on the review, which is what
    actually restores the task's weight; this table is the paper trail and the
    queue the two deciders work from. Any ruling re-runs the day's report DM,
    so a corrected score announces itself.
    """
    __tablename__ = "leader_ai_disputes"

    id        = Column(Integer, primary_key=True, autoincrement=True)
    ref       = Column(String, nullable=False, index=True)
    review_id = Column(Integer, nullable=True, index=True)
    date      = Column(String(10), nullable=False, index=True)
    task_id   = Column(Integer, nullable=False)
    leader_id = Column(Integer, nullable=True, index=True)
    leader_name = Column(String(160), nullable=True)
    manager_id = Column(Integer, nullable=True, index=True)

    # supervisor | admin | approved | rejected | cancelled
    status = Column(String(12), nullable=False, default="supervisor", index=True)

    # THE FILER'S OWN ACCOUNT — normally the leader's, since they are who the
    # verdict judged. Required: an overturned rejection has to explain itself
    # to the calibration stats as much as to the next reader. `requested_by_*`
    # says whose words these are, which is what lets a row filed by a brigadir
    # (the only route open to the ~18% of leaders who resolve to no profile)
    # be labelled honestly instead of being printed as the leader's.
    reason = Column(Text, nullable=False)
    requested_by_profile = Column(String, nullable=True)     # "leader:34"
    requested_by_name = Column(String(160), nullable=True)
    requested_by_telegram = Column(BigInteger, nullable=True)
    requested_at = Column(DateTime(timezone=True), server_default=func.now())

    # ── stage 1: the unit's brigadir ─────────────────────────────────────────
    # "rejected" (final) | "uplifted" (to the admins, note REQUIRED). Filled in
    # at filing time when a supervisor or an admin files it themselves — their
    # text IS the uplift, so the admin card never prints an empty block.
    sup_action   = Column(String(10), nullable=True)
    sup_note     = Column(Text, nullable=True)
    sup_by_name  = Column(String(160), nullable=True)
    sup_by_telegram = Column(BigInteger, nullable=True)
    sup_at       = Column(DateTime(timezone=True), nullable=True)

    # ── stage 2: the admins — the only place the weight comes back ───────────
    # Named `decided_*` and not `adm_*` because these columns predate the chain
    # and already hold every admin ruling ever made here. Renaming them would
    # orphan that history to buy a symmetry nobody reads.
    decided_by_name = Column(String(160), nullable=True)
    decided_by_telegram = Column(BigInteger, nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)
    decision_note = Column(Text, nullable=True)

    # ── an objection to an ADMIN's own ruling (2026-10-14) ───────────────────
    # Set only when the task was refused by an admin's «not done» ruling
    # (LeaderTaskOverride) — the third judge beside the AI and the automatic
    # checks (`leader_dispute.KIND_ADMIN`). {"by", "at"}: the ruling argued
    # with, as it stood at filing. An approval adds "before" — the ruling as it
    # stood just before the approval replaced it, null when there was none —
    # and an undo puts exactly that back. NULL = the AI or an automatic check.
    admin_ruling = Column(JSONB, nullable=True)


class LeaderLateProof(Base):
    """A proof filed AFTER its task's own deadline, and the two rulings on it.

    The task itself is already over: the deadline sweep force-closed it, locked
    it forever and recorded it not-done, and none of that is undone here. What
    this row adds is the one thing the platform had no way to express — a
    leader who did the work, missed the hour, and has something to show for it.
    It carries its own photos and its own reason precisely so the locked entry
    is never touched: `leader_close.locked()` goes on answering exactly what it
    always answered, the AI queue never learns this exists, and the day's score
    is moved only at the very end, by an admin, through the ordinary
    LeaderTaskOverride overlay.

    **It never reaches the AI.** A late proof is judged on WHY it is late, which
    is a question about a person and not about a photograph, so the decision is
    human at both stages by construction — there is no queue door to close
    because no `LeaderAiReview` row is ever written for it.

    The chain is two-stage and deliberately asymmetric (the operator's spec):

      supervisor → the unit's own brigadir, who may REJECT (final, no points)
                   or UPLIFT to the admins with a written case for it. They
                   cannot grant points themselves — the person closest to the
                   leader is the one best placed to say whether the excuse is
                   true, and the least well placed to be the only one who says
                   it counts.
      admin      → approves (full weight, via LeaderTaskOverride) or rejects.

    `status` is the stage AND the outcome, one column: "supervisor" → waiting on
    the brigadir · "admin" → uplifted, waiting on an admin · "approved" ·
    "rejected". Nothing expires it: an undecided row sits in both queues with a
    badge until a person acts, because the default is already 0 points and a
    silent auto-reject would take the decision away from the two people the
    whole flow exists to put it in front of.

    One live row per (day, task) — `uq_ltask_late`. A rejected late proof is not
    re-filable: the leader had their say, two people ruled on it, and a second
    attempt at the same missed hour is a different feature.
    """
    __tablename__ = "leader_late_proofs"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    day_id     = Column(Integer, ForeignKey("leader_task_days.id"), nullable=False, index=True)
    task_id    = Column(Integer, nullable=False)
    leader_id  = Column(Integer, nullable=False, index=True)   # role_profiles.id
    leader_name = Column(String(160), nullable=True)           # spelling at filing time
    manager_id = Column(Integer, nullable=True, index=True)    # the unit that owns the day
    date       = Column(String(10), nullable=False, index=True)
    shift      = Column(Integer, nullable=True)
    # The report uid `/api/leaders` prints for this day ("bot-{day_id}") — held
    # here so approval can write its LeaderTaskOverride without re-deriving an
    # identity two surfaces would then have to agree about.
    uid        = Column(String, nullable=True, index=True)
    # The hour that had already gone by when this was filed, for the card: a
    # reviewer judging "how late is late" should not have to look the rule up.
    deadline   = Column(String(5), nullable=True)
    # That same hour as an INSTANT — `leader_close.due_at`, Tashkent, seated on
    # the day the shift anchor puts it on. The clock alone cannot answer "how
    # late", and the answer is not derivable from it later: a shift's report day
    # is not a calendar day, so «09:00» sits on this date or the next depending
    # on the task's own range, which only `closing_time` knows. Snapshotted for
    # the same reason `deadline` is — a window an admin edits next week must not
    # silently restate how late somebody was last week.
    #
    # NULL where the config could not be read, and on rows filed before this
    # column existed that a backfill could not place. The card then prints the
    # filing time with no lateness rather than a figure it cannot stand behind.
    due_at     = Column(DateTime(timezone=True), nullable=True)

    status = Column(String(12), nullable=False, default="supervisor", index=True)
    # Filed, and not yet ANNOUNCED (2026-10-14, the operator: «when everyone
    # closes the day, then send»). The brigadir's card and the chat's first
    # notice wait until every leader of the unit is done with that day —
    # «Kunni yopish», nothing left to file late, or the 24:00 / 12:00 cut-off —
    # then go out together (`leader_late_proof.release`). FALSE on every row
    # filed before this existed, so none of them is announced twice.
    held        = Column(Boolean, nullable=False, default=False,
                         server_default=text("false"))
    released_at = Column(DateTime(timezone=True), nullable=True)

    # The leader's own explanation. Mandatory — a late proof with no reason is
    # exactly the thing the brigadir has nothing to rule on.
    reason     = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # ── stage 1: the unit's brigadir ─────────────────────────────────────────
    sup_action   = Column(String(10), nullable=True)   # "rejected" | "uplifted"
    sup_note     = Column(Text, nullable=True)         # required to uplift
    sup_by_name  = Column(String(160), nullable=True)
    sup_by_telegram = Column(BigInteger, nullable=True)
    sup_at       = Column(DateTime(timezone=True), nullable=True)

    # ── stage 2: the admins ──────────────────────────────────────────────────
    adm_action   = Column(String(10), nullable=True)   # "approved" | "rejected"
    adm_note     = Column(Text, nullable=True)
    adm_by_name  = Column(String(160), nullable=True)
    adm_by_telegram = Column(BigInteger, nullable=True)
    adm_at       = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (UniqueConstraint("day_id", "task_id", name="uq_ltask_late"),)


class LeaderLateProofMedia(Base):
    """One photo of a late proof — the ARCHIVE-CHANNEL copy, as everywhere else.

    A table of its own rather than more `LeaderTaskMedia` rows: those hang off a
    LeaderTaskEntry, and the whole point of this flow is that the entry is
    locked and must not gain, lose or appear to gain anything. Keeping the
    pixels apart is what lets an approved late proof move the score through the
    override overlay while every existing reader of the day — the register, the
    media proxy, the AI reviewer, the day report — goes on seeing the submission
    the deadline actually caught.
    """
    __tablename__ = "leader_late_proof_media"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    late_id    = Column(Integer, ForeignKey("leader_late_proofs.id"), nullable=False, index=True)
    file_id    = Column(String, nullable=False)
    message_id = Column(BigInteger, nullable=True)
    pos        = Column(Integer, nullable=False, default=0)
    # WHICH DOOR this photo came through — "camera" (taken in the app, clock
    # server-authored) or "upload" (a file the leader chose). Nullable because
    # rows written before the camera door existed came through the upload one
    # and are read as such.
    #
    # It is on the row rather than derived because the reviewer has to SEE it.
    # A stamped camera shot and a hand-picked file that look identical on the
    # brigadir's card teach reviewers that the stamp is decorative, which is
    # the one way offering both doors could weaken the camera feature.
    source      = Column(String(10), nullable=True)
    # The server's own instant for a camera shot, and the text burnt into it.
    # NULL for an upload: a file the leader chose has no instant this platform
    # can vouch for, and inventing one is exactly what the camera exists to stop.
    captured_at = Column(DateTime(timezone=True), nullable=True)
    # When the SERVER received this photo — carried over from the draft roll's
    # `received_at`, for BOTH doors. `captured_at` answers "when was this taken"
    # and only a camera shot can; this answers "when did the leader send it",
    # which is the question the reviewer is actually asking and which an upload
    # can answer too. Without it an uploaded photo carried no instant at all, so
    # the one thing the card could not say was the one thing it was for.
    #
    # NULL on rows written before this column existed: the draft shot that knew
    # the answer is deleted by `create`, so there is nothing to backfill from.
    received_at = Column(DateTime(timezone=True), nullable=True)
    stamp       = Column(String(40), nullable=True)


class LeaderLateProofShot(Base):
    """The DRAFT roll of a late filing — shots taken (or sent) before the
    leader has written their reason and pressed send.

    Three separate arguments put this in a table of its own, and each one alone
    would be enough:

    1. **It must survive the app closing.** That is `LeaderTaskPhoto`'s own
       reason for existing: a leader who shot two of three and closed Telegram
       comes back to two. The late flow staged its photos in
       `LeaderTaskCapture.media` — one row per Telegram ACCOUNT, deleted by any
       `_lt_clear`, and expiring after 30 minutes — so a leader who opened
       /tasks again, or simply took too long writing the reason, silently lost
       every photo they had taken.

    2. **It must not be reachable from `leader_task_photos`.** Sharing that
       table would be actively dangerous, not merely untidy:
       `leader_close.force_answer` turns ANY photo on a (day, task) roll into a
       `done` LeaderTaskEntry via `sync_entry` — awarding the point with no
       ruling at all — and `leader_proof.server_clocks` feeds that same roll
       into `LeaderAiReview.clocks`. A late shot sharing the key would be
       auto-submitted, scored AND sent to Gemini: all three of the rules this
       feature is named for, broken at once. It would also collide on
       `uq_ltask_photo_slot` with whatever the on-time roll already holds.

    3. **One store for BOTH doors.** A camera shot and a chat upload land here
       alike (`source`), so the count on screen, the durability and the submit
       all read one place. Two stores would be two answers to "how many photos
       does this filing have".

    `client_key` is carried for the same reason `LeaderTaskPhoto` carries it:
    the page cannot tell a request that never arrived from one whose answer
    died on the way back, so it re-sends, and without the key the same picture
    lands twice.

    Rows live only until the filing is submitted (`leader_late_proof.create`
    consumes them) or its window shuts — see `clear_draft` / `drop_drafts`.
    """
    __tablename__ = "leader_late_proof_shots"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    day_id      = Column(Integer, ForeignKey("leader_task_days.id"), nullable=False, index=True)
    leader_id   = Column(Integer, nullable=False, index=True)   # role_profiles.id
    task_id     = Column(Integer, nullable=False)
    slot        = Column(Integer, nullable=False, default=0)
    source      = Column(String(10), nullable=False, default="upload")  # camera | upload
    file_id     = Column(String, nullable=False)                # archive-channel copy
    message_id  = Column(BigInteger, nullable=True)
    # Server-authored, camera only. An uploaded file carries no instant this
    # platform can vouch for, so it carries none here either.
    captured_at = Column(DateTime(timezone=True), nullable=True)
    received_at = Column(DateTime(timezone=True), server_default=func.now())
    stamp       = Column(String(40), nullable=True)
    skew_s      = Column(Integer, nullable=True)
    client_key  = Column(String(64), nullable=True)

    __table_args__ = (
        UniqueConstraint("day_id", "task_id", "slot", name="uq_late_shot_slot"),
        # Per LEADER, exactly as the camera roll's key is: the backstop for two
        # copies of one upload racing out of the offline queue.
        Index("uq_late_shot_client_key", "leader_id", "client_key", unique=True),
    )


class LeaderAppealMessage(Base):
    """One entry in the conversation around an objection or a late proof.

    From 2026-09-26 both appeal flows are argued as a CHAT (the operator's
    directive): the leader's filing, every free message from the leader, their
    brigadir or an admin, and every ruling are rows here, in order. `thread`
    says which flow ("dispute" → `leader_ai_disputes.id`, "late" →
    `leader_late_proofs.id`); `services/leader_appeal_chat.py` is THE
    definition of what may be written and by whom.

    `kind` is what the entry IS. "message" is free chat — the only kind its
    author may edit or delete. Everything else is the record of a step in the
    chain ("filed", "sup_rejected", "uplifted", "approved", "rejected",
    "undone") and is permanent: the ruling columns on the appeal row say where
    it stands NOW, these rows say how it got there — which is the only place
    that history survives once an undo reopens a ruling.
    """
    __tablename__ = "leader_appeal_messages"

    id        = Column(Integer, primary_key=True, autoincrement=True)
    thread    = Column(String(8), nullable=False)
    thread_id = Column(Integer, nullable=False)
    kind      = Column(String(16), nullable=False, default="message")
    text      = Column(Text, nullable=True)
    author_profile  = Column(String, nullable=True)       # "leader:34"
    author_name     = Column(String(160), nullable=True)
    author_role     = Column(String(20), nullable=True)
    author_telegram = Column(BigInteger, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    edited_at  = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_appeal_msg_thread", "thread", "thread_id", "id"),
    )


class LeaderAppealFile(Base):
    """A file attached to one chat message — the ARCHIVE-CHANNEL copy, like
    every proof on this platform. Any type, up to 20 MB (the most the bot API
    will hand back), streamed through `/files/{id}` with its own name and
    type. The pixels never live in this database."""
    __tablename__ = "leader_appeal_files"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    message_id = Column(Integer, ForeignKey("leader_appeal_messages.id",
                                            ondelete="CASCADE"),
                        nullable=False, index=True)
    name       = Column(String(255), nullable=False)
    mime       = Column(String(160), nullable=True)
    size       = Column(Integer, nullable=True)
    file_id    = Column(String, nullable=False)
    tg_message_id = Column(BigInteger, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class LeaderAppealRead(Base):
    """How far one PERSON (profile) has read one appeal chat — what the unread
    badge on a card counts from. Keyed by profile, never by account: a message
    read by one holder of a profile is read for the person."""
    __tablename__ = "leader_appeal_reads"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    thread      = Column(String(8), nullable=False)
    thread_id   = Column(Integer, nullable=False)
    profile_key = Column(String, nullable=False)
    last_read_id = Column(Integer, nullable=False, default=0)
    updated_at  = Column(DateTime(timezone=True), server_default=func.now(),
                         onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("thread", "thread_id", "profile_key",
                         name="uq_appeal_read"),
    )


class LeaderAppealMember(Base):
    """Somebody an ADMIN brought into one appeal chat by @mentioning them
    (2026-09-30, the operator's rulings of 2026-09-26).

    The three parties — the leader, the unit's brigadir, the admins — are
    implied by the appeal row and are never stored here. A member WRITES like
    them and is told about every entry, but never rules: the stage rights are
    decided by role and unit, which an invitation does not change. There is no
    removal — once in, they stay — so a row is only ever inserted.
    """
    __tablename__ = "leader_appeal_members"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    thread      = Column(String(8), nullable=False)
    thread_id   = Column(Integer, nullable=False)
    profile_key = Column(String, nullable=False, index=True)
    name        = Column(String(160), nullable=True)   # snapshot at the invite
    invited_by_profile = Column(String, nullable=True)
    invited_by_name    = Column(String(160), nullable=True)
    message_id  = Column(Integer, nullable=True)       # the message that named them
    created_at  = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("thread", "thread_id", "profile_key",
                         name="uq_appeal_member"),
    )


class LeaderTaskOverride(Base):
    """An admin's manual ruling on ONE task of ONE report — done or not done,
    regardless of what the leader answered or what the AI thought.

    Keyed by the report uid /api/leaders prints (the form's submission id for a
    sheet row, ``bot-{day_id}`` for a bot day) — the same identity the AI
    overlay resolves its verdicts to, so both rulings land on the same card.
    Neither source can be written back (the leaders sheet is wipe-and-reloaded,
    a closed bot day is immutable), so this is a read-time overlay exactly like
    the AI rejection in routers/leaders.py, and deleting the row restores the
    leader's own answer. Where both exist for one task, this one wins: it is
    the explicit human statement of the task's state.
    """
    __tablename__ = "leader_task_overrides"
    __table_args__ = (UniqueConstraint("uid", "task_id", name="uq_leader_task_override"),)

    id      = Column(Integer, primary_key=True, autoincrement=True)
    uid     = Column(String, nullable=False, index=True)
    task_id = Column(Integer, nullable=False)
    date    = Column(String(10), nullable=False, index=True)  # narrows the read-time scan
    leader  = Column(String(160), nullable=True)              # display/audit only
    done    = Column(Boolean, nullable=False)
    set_by  = Column(String(160), nullable=True)              # actor's display name
    set_at  = Column(DateTime(timezone=True), nullable=True)


class LeaderTaskPendingChange(Base):
    """A config edit STAGED to take effect from a future checklist day
    ("apply from next day"). The live config tables (leader_task_settings /
    _leader_settings / _defs) always mean "in effect right now" — the bot and
    scoring never learn about staging — so a staged edit sits here until the
    day boundary, when the first bot request that observes the new date
    promotes it (services.leader_tasks.promote_due, lazy: there is no
    scheduler). `shift` tags which day boundary applies — a supervisor/leader
    change carries its unit's shift (1 = midnight, 2 = 17:00) so it flips
    exactly at that shift's rollover; a global_task change (names / default
    weight, cosmetic or rarely-governing) is shift-agnostic (NULL) and promotes
    at the first crossing. One pending change per target — re-staging the same
    target replaces it (handled in stage_change)."""
    __tablename__ = "leader_task_pending_changes"

    id             = Column(Integer, primary_key=True, autoincrement=True)
    kind           = Column(String, nullable=False)   # supervisor | leader | global_task
    task_id        = Column(Integer, nullable=True)   # NULL for a supervisor batch
    manager_id     = Column(Integer, nullable=True, index=True)
    leader_id      = Column(Integer, nullable=True, index=True)
    shift          = Column(Integer, nullable=True)   # 1 | 2, NULL = shift-agnostic
    effective_date = Column(String(10), nullable=False, index=True)  # ISO, ≥ tomorrow
    payload        = Column(JSONB, nullable=False)    # exact apply-function args
    created_by     = Column(String, nullable=True)    # admin profile key / name
    created_at     = Column(DateTime(timezone=True), server_default=func.now())


class LeaderTaskConfigAudit(Base):
    """Append-only history of every leader-task CONFIG change (not submissions).
    This config sets people's KPI scores, so edits need receipts: who changed
    what, when, and the before→after so the History drawer can show it and
    Revert can restore it. `action` covers the staged lifecycle too."""
    __tablename__ = "leader_task_config_audit"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    ts         = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    actor      = Column(String, nullable=True)   # admin profile key / name
    # scheduled | applied | cancelled | superseded | reverted | failed
    action     = Column(String, nullable=False)
    kind       = Column(String, nullable=False)  # supervisor | leader | global_task
    task_id    = Column(Integer, nullable=True)
    manager_id = Column(Integer, nullable=True, index=True)
    leader_id  = Column(Integer, nullable=True, index=True)
    effective_date = Column(String(10), nullable=True)   # set for scheduled/applied
    before     = Column(JSONB, nullable=True)    # payload-shaped prior state
    after      = Column(JSONB, nullable=True)    # payload-shaped new state


class LeaderTaskRuleChange(Base):
    """One field of a task's HOURS or DATE RULE changed at one level, counting
    from `from_day` (inclusive). A day before it is judged by `before` — the
    value the field held when the change was written — so an admin edit of a
    window, a deadline or the date rule never re-scores the days before it
    (services/leader_rule_eras). History every boot re-derives against: never
    delete a row."""
    __tablename__ = "leader_task_rule_changes"

    id       = Column(Integer, primary_key=True, autoincrement=True)
    task_id  = Column(Integer, nullable=False)
    level    = Column(String, nullable=False)       # global | unit | leader
    scope_id = Column(Integer, nullable=True)       # manager_id | leader_id | NULL
    field    = Column(String, nullable=False)       # win_from, win_to, deadline, …
    before   = Column(JSONB, nullable=True)
    after    = Column(JSONB, nullable=True)
    from_day = Column(String(10), nullable=False)   # ISO, the first day on `after`
    at       = Column(DateTime(timezone=True), server_default=func.now())
    by       = Column(String, nullable=True)


class UserActivity(Base):
    """One row per (Telegram account, profile, day) — a rolling daily usage
    aggregate that powers the Users-Activity dashboard (active users, average
    time-in-app, GitHub-style contribution grid), read per PROFILE on one tab
    and per ACCOUNT on the other (routers/activity.py).

    Filled by the heartbeat endpoint (POST /api/activity/ping): while the web app
    is open and visible it pings every ~60 s. Each ping folds into that row for
    the current day — the Tashkent wall-clock day from 2026-09-15, the UTC day
    on every row written before it:

      • ``active_seconds`` accumulates the gap since the previous ping *only* when
        that gap is short enough to count as continuous engagement (≤ PING_MAX_GAP
        in services-less router logic) — long gaps start a fresh segment and add
        nothing, so idle/backgrounded time is never counted.
      • ``event_count`` counts pings (a rough interaction volume — NOT visits).
      • ``session_count`` counts VISITS: the row's first ping, and every ping
        after a gap longer than PING_MAX_GAP.
      • ``full_name`` / ``role`` snapshot the active JWT identity so the dashboard
        can name the account even for seeded admins (who have no telegram_users
        row).

    A per-day grain keeps the table tiny (≈ users × days) while giving exact
    daily/monthly rollups and a natural contribution calendar. Data only exists
    from the day tracking ships forward — there is no historical backfill."""
    __tablename__ = "user_activity"

    id             = Column(Integer, primary_key=True, autoincrement=True)
    telegram_id    = Column(BigInteger, nullable=False, index=True)
    # The PROFILE that was active for these pings ("role:id"). The dashboard
    # reports PEOPLE, so rows aggregate by profile: two accounts working as one
    # profile are one person with one combined time-in-app, while one account
    # switching profiles mid-day splits into a row per profile instead of having
    # the whole day relabelled by whichever profile pinged last.
    # NULL for identities that cannot be resolved (seeded admins) — those still
    # aggregate by account.
    profile_key    = Column(String, nullable=True, index=True)
    day            = Column(Date, nullable=False, index=True)   # Tashkent day (UTC before 2026-09-15)
    full_name      = Column(String, nullable=True)              # snapshot from JWT
    role           = Column(String, nullable=True)              # snapshot from JWT
    first_seen     = Column(DateTime(timezone=True), nullable=True)
    last_seen      = Column(DateTime(timezone=True), nullable=True)
    active_seconds = Column(Integer, nullable=False, default=0)
    event_count    = Column(Integer, nullable=False, default=0)
    # NULL on every row written before visits were counted (2026-09-15) — never
    # 0, which would claim nobody opened the app on a day somebody plainly did.
    session_count  = Column(Integer, nullable=True)

    __table_args__ = (
        # Uniqueness now spans the profile too. Enforced in the DB by a unique
        # INDEX over COALESCE(profile_key, '') — a plain constraint would treat
        # NULL profiles as distinct and let duplicate rows accumulate.
        UniqueConstraint("telegram_id", "profile_key", "day",
                         name="uq_user_activity_tid_profile_day"),
    )



class ScreenUsage(Base):
    """How much each SCREEN is used — one row per (day, screen, person), the
    heat on «Tashkiliy tuzilma»'s «Ilovalar» view (2026-11-15, the operator:
    «easily see how much each screen is being used, like a heatmap»).

    Filled by the same heartbeat as ``user_activity`` (POST /api/activity/ping):
    the browser keeps a tally of the seconds each screen was on screen and
    VISIBLE, and how many times it was opened, and sends it with every ping
    (``useActivityPing``). ``screen`` is the screen's path as the launcher's
    layout names it (``link.to`` — "/zagruzka", "/panel/orgchart"); ``who`` is
    the profile key, else ``tg:<telegram id>`` for an identity with none. The
    day is the Tashkent day. Forward-only: nothing recorded which page anybody
    was on before it shipped.
    """
    __tablename__ = "screen_usage"

    id      = Column(Integer, primary_key=True, autoincrement=True)
    day     = Column(Date, nullable=False, index=True)
    screen  = Column(String(160), nullable=False)
    who     = Column(String(80), nullable=False)
    seconds = Column(Integer, nullable=False, default=0)
    opens   = Column(Integer, nullable=False, default=0)

    __table_args__ = (
        UniqueConstraint("day", "screen", "who", name="uq_screen_usage_day_screen_who"),
    )

# ---------------------------------------------------------------------------
# Leader concerns ("Xavotirlar") — replicates the per-brigadir concern log
# (Sanjar.xlsx). A leader logs concerns raised on the floor; each row is owned
# by the leader's pre-created profile (role_profiles), so admins, shift
# managers, and supervisors can log a concern for a leader who hasn't claimed
# their profile yet — the leader inherits it on registration. Each row carries
# a snapshot of the leader + their brigadir (the supervisor of the leader's
# unit). Visibility is role-scoped in routers/concerns.py: admin/top-manager
# everything, shift-manager their shift's units, supervisor their unit,
# leader their own rows.
# ---------------------------------------------------------------------------

class LeaderConcern(Base):
    __tablename__ = "leader_concerns"

    id                  = Column(Integer, primary_key=True, autoincrement=True)
    # The concern's REGISTER NUMBER — the «№» column. Handed out in creation
    # order (max+1) and never reused, so the number is a property of the CONCERN
    # and not of the view: one row is «42» to its leader, to its brigadir and to
    # an admin, under every sort, filter and period. A deleted concern leaves its
    # number unused rather than renumbering everything raised after it — a number
    # that shifts under rows nobody touched cannot be used to name a row. NULL
    # only until the one-shot backfill runs (startup.add_concern_seq); readers
    # fall back to `id`, never to a blank.
    seq                 = Column(Integer, nullable=True, index=True)
    # Ownership key: the owning leader's role_profiles.id. Profiles exist for
    # every leader (claimed or not), so this is the stable canonical owner.
    leader_profile_id   = Column(Integer, nullable=True, index=True)
    # The owning leader's telegram_user_roles.id when the profile was already
    # claimed at creation — NULL for concerns logged for unregistered leaders,
    # kept as a scope fallback for legacy rows without a profile match.
    leader_role_ref     = Column(Integer, nullable=True, index=True)
    leader_name         = Column(String, nullable=False)          # snapshot of the leader's name
    brigadir_manager_id = Column(Integer, nullable=True)          # managers.id (leader's unit/brigadir)
    brigadir_name       = Column(String, nullable=True)           # snapshot of the brigadir's name
    cell_code           = Column(String, nullable=True)           # Ячейка (the leader's production cell the concern is about)
    # Department category the concern falls under (fixed whitelist in
    # routers/concerns.py CATEGORIES). Required on new rows; NULL on legacy rows
    # created before categories existed.
    category            = Column(String, nullable=True)
    # Creator-name snapshot. New rows stamp the creator's name here as a
    # fallback; the Owner column resolves the CURRENT profile name from
    # owner_role/owner_profile_id at view time. Pre-owner-rollout rows keep
    # whatever free text was typed ("worker who raised it").
    concern_owner       = Column(String, nullable=False)
    # The WORKER who typed this concern in on the shop-floor PC — set only by
    # /cell-concerns, NULL on every row raised through /concerns. That NULL is
    # also the marker: "worker-filed" is `worker_name IS NOT NULL`, so no second
    # source column can disagree with it and every pre-existing row reads
    # correctly as not-worker-filed with nothing migrated.
    #
    # From 2026-11-23 it is the VERIFIX name the worker picked off their cell's
    # list (`services/concern_workers.py`); before, it was typed by hand (the
    # 2026-09-04 ruling) and the typed rows were matched to the people in the
    # cell that day — a match replaced the name and kept the typing in
    # `worker_typed`; a row nobody fits still holds what was typed.
    # `concern_owner` carries the same string, which is what the Owner column
    # and the notifications print; owner_role/owner_profile_id stay NULL on
    # these rows precisely so _serialize falls back to it instead of naming the
    # leader whose session the PC happened to be logged in as.
    worker_name         = Column(String, nullable=True, index=True)
    # The worker's Verifix employee id — the identity «Kim yozgan» groups by.
    # NULL on a typed name nobody fits, and on a match two namesakes share.
    worker_id           = Column(String(32), nullable=True, index=True)
    worker_typed        = Column(String(120), nullable=True)   # the name as typed, when a match replaced it
    concern_text        = Column(Text, nullable=False)            # Хавотир
    status              = Column(String, nullable=False, server_default="todo")  # todo | doing | done
    deadline_days       = Column(Integer, nullable=True)          # Срок (days)
    # The day the deadline's count STARTS. From 2026-09-23 a deadline is set by
    # the concern's RECEIVER — whoever holds it, at the moment they take it into
    # work (status → doing) — and never by its creator, so it counts from that
    # day. NULL on every deadline set before: those were typed by the creator
    # on filing and count from entry_date. routers/concerns._due is the one
    # reader of the pair.
    deadline_from       = Column(Date, nullable=True)
    entry_date          = Column(Date, nullable=False)            # Дата заполнения
    completion_date     = Column(Date, nullable=True)             # Дата завершения (set when done)
    # Exact moment the status flipped to done (cleared on reopen) — powers the
    # created→done "время выполнения" minutes column; completion_date is only
    # day-grained.
    done_at             = Column(DateTime(timezone=True), nullable=True)
    solution            = Column(Text, nullable=True)             # Решение
    # Escalation level — who currently holds the concern. Every concern OPENS at
    # "supervisor" and each level uplifts one step when they can't solve it:
    # leader → supervisor → shift-manager → top-manager. "leader" is the bottom
    # step and a downgrade destination only — a supervisor hands a concern down
    # to the leader it was logged against, who then holds it (status + send-back).
    # The handler at the current level AND everyone above it in the chain keep
    # edit rights; levels below turn read-only (see routers/concerns.py).
    level               = Column(String, nullable=False, server_default="supervisor")
    # When the concern arrived at the level it currently sits on — stamped on
    # every escalation step, up OR down. The "прошло времени" clock counts from
    # here, so each level is measured on the time IT held the concern and a
    # handover hands over a fresh timer. NULL on rows that never moved (and on
    # anything predating the column) ⇒ falls back to created_at, which is the
    # same instant. created_at / entry_date keep the concern's whole life.
    level_since         = Column(DateTime(timezone=True), nullable=True)
    # Top-management is person-specific: the shift-manager picks ONE top-manager
    # profile on the last uplift step; only that person (plus admin) may act.
    # Cleared when the concern is sent back down.
    top_manager_profile_id = Column(Integer, nullable=True)
    top_manager_name       = Column(String, nullable=True)        # snapshot of the chosen top-manager
    # Shift-management is person-specific too (parallel to top_manager_*): the
    # shift-manager who holds the concern at the shift-manager level — picked on
    # the supervisor → shift-manager uplift and when a supervisor/admin seeds a
    # concern straight at that level. Cleared when sent back down to supervisor.
    shift_manager_profile_id = Column(Integer, nullable=True)
    shift_manager_name       = Column(String, nullable=True)      # snapshot of the chosen shift-manager
    created_by          = Column(BigInteger, nullable=True)       # telegram_id of author (leader or admin)
    # The creator's PROFILE identity — the Owner column resolves the current
    # profile name from these at view time (renames stay live). owner_role:
    # leader|supervisor|shift-manager|admin; owner_profile_id: role_profiles.id
    # (managers.id for supervisors). NULL pair = legacy row → the typed
    # concern_owner text renders without a position.
    owner_role          = Column(String, nullable=True)
    owner_profile_id    = Column(Integer, nullable=True)
    created_at          = Column(DateTime(timezone=True), server_default=func.now())
    updated_at          = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ConcernEscalation(Base):
    """One uplift / send-back event on a concern — the trail the history modal
    reads. ``reason`` is mandatory ("why I can't solve this").

    A step is stored as a HANDOVER BETWEEN PEOPLE, not just between levels:
    ``from_name`` is whoever held the concern before the move and ``target_name``
    whoever receives it at ``to_level`` — both snapshotted at the instant of the
    move, on EVERY step (they used to name only the top-manager, so the trail
    could not answer "handed to whom?" for any other step, and a level whose
    holder later changed rewrote its own history). Both are resolved through
    ``routers/concerns._holder_name``, the one definition of who sits on a
    level, so the trail and the row's responsible_name can never disagree.
    Legacy rows carry NULL and render as a bare level chip."""
    __tablename__ = "concern_escalations"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    concern_id  = Column(Integer, nullable=False, index=True)     # leader_concerns.id
    from_level  = Column(String, nullable=False)
    to_level    = Column(String, nullable=False)
    reason      = Column(Text, nullable=False)
    actor_telegram_id = Column(BigInteger, nullable=True)
    actor_name  = Column(String, nullable=True)                   # snapshot of the escalator's name
    actor_role  = Column(String, nullable=True)
    from_name   = Column(String, nullable=True)                   # who HELD it before this move
    target_name = Column(String, nullable=True)                   # who RECEIVES it at to_level
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


class LeaderConcernComment(Base):
    """Chat-style comment thread on a concern — the discussion between the
    people a concern passes through (its cell's leader, the unit brigadir and
    whoever holds it now). Same shape and ownership rule as
    ``LeaderTaskComment``: editable/deletable only by the authoring PROFILE
    (enforced in routers/concerns.py)."""
    __tablename__ = "leader_concern_comments"

    id                 = Column(Integer, primary_key=True, autoincrement=True)
    concern_id         = Column(Integer, nullable=False, index=True)   # leader_concerns.id
    author_telegram_id = Column(BigInteger, nullable=False)
    # telegram_user_roles.id of the authoring PROFILE (0 = admin sentinel), kept
    # for parity with the task thread; ``author_profile`` below is THE ownership
    # key — any account holding the authoring profile may edit or delete.
    author_role_ref    = Column(Integer, nullable=True)
    author_profile     = Column(String, nullable=True, index=True)     # "role:id"
    author_name        = Column(String, nullable=True)                 # snapshot of the author's display name
    text               = Column(Text, nullable=False)
    created_at         = Column(DateTime(timezone=True), server_default=func.now())
    edited_at          = Column(DateTime(timezone=True), nullable=True)  # set on every edit
    # What the message IS: NULL for ordinary chat, "resolution" for the
    # mandatory note written when the concern was CLOSED. That note is a message
    # in this thread and nowhere else — the answer belongs beside the questions
    # that led to it, not in a 10px footnote on the register — so the flag is
    # what lets the thread mark it, the trail find it, and the delete guard
    # protect it (routers/concerns.py). ``LeaderConcern.solution`` is the legacy
    # column: concerns closed before this carry their note there, untouched.
    kind               = Column(String(12), nullable=True)


class LeaderTask(Base):
    """A supervisor→leader assignment (the "DAILY протокол" board that used to
    live in Google Sheets). ``priority`` is the URGENCY FLAG and nothing else:
    1 = urgent (the flame on /tasks), NULL = ordinary. It is not an ordering —
    it was a dense per-assignee 1..N queue until 2026-09-08, and the column is
    reused rather than replaced so no row had to move. ``services/task_board``
    owns both values; never write anything else into it."""
    __tablename__ = "leader_tasks"

    id                    = Column(Integer, primary_key=True, autoincrement=True)
    # WHICH TIER this task belongs to — the one field that says who the assignee
    # column is. "leader" (every row that predates the column, hence the server
    # default): the assignee is ``leader_profile_id`` and ``supervisor_manager_id``
    # is merely their unit — the /tasks board, brigadir → lider. "supervisor":
    # the assignee IS ``supervisor_manager_id`` (the brigadir's own unit),
    # ``leader_profile_id`` is NULL, and ``leader_name`` carries the brigadir's
    # name snapshot — the /brigadir-tasks board, smena menejeri → brigadir.
    # "shift-manager" (2026-11-14, routers/shift_manager_tasks.py, top menejer →
    # smena menejeri): the assignee is a shift-manager PROFILE, stored in
    # ``leader_profile_id`` (a role_profiles.id, which is what such a profile
    # is); ``supervisor_manager_id`` is NULL — the task belongs to no unit.
    # A row is READ on both boards where the scope reaches it, but MUTATED only
    # on its own: one task, one board that owns it.
    assignee_kind         = Column(String, nullable=False, server_default="leader", index=True)
    # OWNERSHIP KEY: the assigned leader PROFILE (role_profiles.id). The profile
    # is the person — every account holding it sees and works the same queue,
    # and the task survives an unassign→re-claim (role rows churn, profiles do
    # not). ``leader_role_ref`` below is the legacy registration key, kept only
    # as a read fallback for rows the backfill could not resolve.
    leader_profile_id     = Column(Integer, ForeignKey("role_profiles.id"), nullable=True, index=True)
    leader_role_ref       = Column(Integer, nullable=True, index=True)
    leader_name           = Column(String, nullable=False)         # snapshot of the leader's name
    supervisor_manager_id = Column(Integer, nullable=True)         # managers.id (leader's unit)
    supervisor_name       = Column(String, nullable=True)          # snapshot of the unit/brigadir name
    task_text             = Column(Text, nullable=False)           # Задача
    priority              = Column(Integer, nullable=True)         # urgency: 1 = urgent (flame), NULL = ordinary
    status                = Column(String, nullable=False, server_default="todo")  # todo | doing | done
    due_date              = Column(Date, nullable=False)           # Срок выполнения
    completed_at          = Column(DateTime(timezone=True), nullable=True)  # set when flipped to done
    created_by            = Column(BigInteger, nullable=True)      # telegram_id of creator (supervisor or admin)
    # Creator PROFILE key ("role:id"). Creator rights (edit/delete, "your task
    # was completed" notices) belong to the profile, so a co-holder of the same
    # brigadir profile can act on it and a role switch does not carry the rights
    # into an unrelated profile. NULL rows fall back to ``created_by``.
    created_by_profile    = Column(String, nullable=True, index=True)
    created_by_name       = Column(String, nullable=True)          # snapshot of the creator's display name
    created_at            = Column(DateTime(timezone=True), server_default=func.now())
    updated_at            = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class LeaderTaskComment(Base):
    """Chat-style comment thread on a leader task. Editable/deletable only by
    the authoring profile (enforced in routers/tasks.py)."""
    __tablename__ = "leader_task_comments"

    id                 = Column(Integer, primary_key=True, autoincrement=True)
    task_id            = Column(Integer, nullable=False, index=True)   # leader_tasks.id
    author_telegram_id = Column(BigInteger, nullable=False)
    # telegram_user_roles.id of the authoring PROFILE (0 = admin sentinel). One
    # account can hold several profiles, so ownership is per-profile; NULL rows
    # predate the column and fall back to account-scoped ownership.
    author_role_ref    = Column(Integer, nullable=True)
    # Author PROFILE key ("role:id") — THE ownership key: any account holding
    # the authoring profile may edit/delete, and rights survive a re-claim.
    # ``author_role_ref`` above stays as the legacy fallback for NULL rows.
    author_profile     = Column(String, nullable=True, index=True)
    author_name        = Column(String, nullable=True)                 # snapshot of the author's display name
    text               = Column(Text, nullable=False)
    created_at         = Column(DateTime(timezone=True), server_default=func.now())
    edited_at          = Column(DateTime(timezone=True), nullable=True)  # set on every edit
    # NULL for ordinary chat, "resolution" for the mandatory note written when
    # a LEADER's task was marked done (routers/tasks.py), as on a concern.
    kind               = Column(String(12), nullable=True)


class LeaderTaskCommentFile(Base):
    """A photo or file attached to one task comment (2026-11-15, the operator:
    «add for comments the uploading the picture or file»). The ARCHIVE-CHANNEL
    copy, exactly as an appeal chat's file (`LeaderAppealFile`): any type, up to
    20 MB, streamed through the task router's `/comments/files/{id}`. The
    pixels never live in this database. Goes with its comment (ON DELETE
    CASCADE), and so with its task."""
    __tablename__ = "leader_task_comment_files"

    id            = Column(Integer, primary_key=True, autoincrement=True)
    comment_id    = Column(Integer, ForeignKey("leader_task_comments.id", ondelete="CASCADE"),
                           nullable=False, index=True)
    name          = Column(String(255), nullable=False)
    mime          = Column(String(160), nullable=True)
    size          = Column(Integer, nullable=True)
    file_id       = Column(String, nullable=False)
    tg_message_id = Column(BigInteger, nullable=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())


class Broadcast(Base):
    """One admin broadcast delivered to selected profiles as Telegram DMs.
    The row is created up-front with status 'sending'; a background thread
    performs the sends (routers/broadcast.py) and bumps sent/failed counts as
    it goes, flipping status to 'done' at the end — the admin history table
    polls this row to show live progress."""
    __tablename__ = "broadcasts"

    id                 = Column(Integer, primary_key=True, autoincrement=True)
    sender_telegram_id = Column(BigInteger, nullable=False)
    sender_name        = Column(String, nullable=True)      # admin profile name snapshot
    # normal → sendMessage/HTML parse mode; rich → sendRichMessage (Bot API 10.1+)
    mode               = Column(String, nullable=False, server_default="normal")
    text_html          = Column(Text, nullable=False)       # sanitized Telegram HTML
    text_plain         = Column(Text, nullable=False)       # entity-stripped text (snippets/length)
    attachment_kind    = Column(String, nullable=True)      # normal mode: photo | video | document
    attachment_name    = Column(String, nullable=True)
    media_names        = Column(JSONB, nullable=False, server_default="[]")  # rich mode: embedded media file names
    target_keys        = Column(JSONB, nullable=False, default=list)  # ["role:id", …] as selected
    recipient_total    = Column(Integer, nullable=False, default=0)   # deduped Telegram accounts
    sent_count         = Column(Integer, nullable=False, default=0)
    failed_count       = Column(Integer, nullable=False, default=0)
    failed_names       = Column(JSONB, nullable=False, default=list)  # profile names whose DM failed
    # Per-recipient failure detail — [[telegram_id, name, reason], …]. failed_names
    # above stays the name/count surface every existing consumer reads; this adds
    # WHY, which is the only thing that tells an admin whether retrying is worth
    # anything at all ("bot was blocked by the user" fails again every time).
    # NULL on rows that predate the column — the record page renders those as "—"
    # rather than inventing a reason.
    failures           = Column(JSONB, nullable=True)
    status             = Column(String, nullable=False, default="sending")  # scheduled | sending | done | canceled
    created_at         = Column(DateTime(timezone=True), server_default=func.now())
    finished_at        = Column(DateTime(timezone=True), nullable=True)
    # Resumable fan-out state. Passenger recycles app processes within seconds,
    # so the send loop cannot rely on its thread surviving: the resolved
    # recipient list [[telegram_id, name], …] and a cursor into it live on the
    # row, committed after every recipient. Any later process claims a row
    # whose worker heartbeat (claimed_at) went stale and continues from the
    # cursor (see routers/broadcast.py resume_stuck_broadcasts).
    recipients         = Column(JSONB, nullable=True)
    send_cursor        = Column(Integer, nullable=False, default=0, server_default="0")
    attachment_file_id = Column(String, nullable=True)   # harvested after the 1st successful media send
    media_specs        = Column(JSONB, nullable=True)    # rich mode: reusable media specs, ditto
    claimed_at         = Column(DateTime(timezone=True), nullable=True)
    # Deferred send. NULL = went out immediately (every row before scheduling
    # existed). A 'scheduled' row is already FULLY resolved — recipients,
    # sanitized HTML, and for media the harvested file_id/media_specs — so
    # firing it is just a status flip into the same resumable fan-out; nothing
    # about the send needs the process that composed it, which is what lets it
    # survive a deploy. app/scheduler.py holds the timer, this column is the
    # truth that timer is rebuilt from at every boot.
    scheduled_at       = Column(DateTime(timezone=True), nullable=True)
    # Pin the message at the top of each recipient's chat with the bot once it
    # lands (pinChatMessage). A PIN IS NOT DELIVERY: a recipient whose DM went
    # out and whose pin did not HAS the message — counting them failed would
    # make a retry send it to them twice — so the misses live apart,
    # [[telegram_id, name, reason], …], and never enter failed_count.
    pin                = Column(Boolean, nullable=False, default=False, server_default="false")
    pin_failures       = Column(JSONB, nullable=True)


class BroadcastDraft(Base):
    """A /broadcast in progress, keyed to the admin composing it (one active
    draft per admin — a new /broadcast replaces the old one). The admin's own
    message(s) stay in their private chat; we only remember their message_ids
    and copy them to each recipient at send time (copyMessage/copyMessages),
    so any Telegram content — rich text, media, an album — is preserved
    exactly, and in-place edits are picked up automatically.

    Flow / status: awaiting_message → awaiting_continue (message captured, the
    "review & continue" warning is up) → awaiting_recipients (the mini-app
    picker button is shown) → sent. `warn_message_id` is the bot message that
    is edited across those steps (warning → picker → final "sent X/Y")."""
    __tablename__ = "broadcast_drafts"

    id                = Column(Integer, primary_key=True, autoincrement=True)
    admin_telegram_id = Column(BigInteger, nullable=False, unique=True, index=True)
    token             = Column(String, nullable=False, unique=True, index=True)  # opaque, → mini-app URL
    from_chat_id      = Column(BigInteger, nullable=False)                        # where the message(s) live (the admin's chat)
    message_ids       = Column(JSONB, nullable=False, default=list)              # captured message id(s), in order
    media_group_id    = Column(String, nullable=True)                            # set when the draft is an album
    preview_text      = Column(Text, nullable=True)                             # first text/caption, for the history row
    # The captured message's `rich_message` as Telegram sent it (tables, headings —
    # Bot API 10.1+), NULL for any other kind. The message is still COPIED; this
    # is what it is rebuilt from if Telegram refuses the copy (services/rich_copy).
    rich_message      = Column(JSONB, nullable=True)
    warn_message_id   = Column(BigInteger, nullable=True)                        # bot message edited through the flow
    status            = Column(String, nullable=False, default="awaiting_message")
    created_at        = Column(DateTime(timezone=True), server_default=func.now())
    updated_at        = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CustomEmoji(Base):
    """A saved premium (custom) Telegram emoji for the Broadcast composer's
    palette. Telegram identifies a premium emoji by a numeric custom_emoji_id,
    not an image; the composer inserts it as
    ``<tg-emoji emoji-id="…">fallback</tg-emoji>`` — rendered animated for
    Premium recipients, the plain fallback char for everyone else. Admins add
    each one once; the id is obtained by forwarding the emoji to the bot, which
    echoes it back (see telegram_bot._custom_emoji_echo)."""
    __tablename__ = "custom_emojis"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    emoji_id   = Column(String, nullable=False, unique=True)   # Telegram custom_emoji_id (numeric string)
    fallback   = Column(String, nullable=False)                # plain emoji shown to non-Premium users
    label      = Column(String, nullable=True)                 # admin's note, e.g. "sun"
    created_by = Column(BigInteger, nullable=True)             # admin telegram id who added it
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SetupTime(Base):
    """Average changeover («переналадка») time of one production cell, as
    reported by its supervisor. Seeded once from the «периналадка» workbook
    (data/setup_times_seed.json), maintained from the Setup times page after
    that. manager_id links the row to a supervisor unit (display name/shift
    come from the live managers row); `supervisor` is the fallback display
    name for rows whose sheet doesn't match a platform unit. The workbook has
    no SKU column, so `sku` starts empty and is filled in from the UI."""
    __tablename__ = "setup_times"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, ForeignKey("managers.id"), nullable=True, index=True)
    supervisor = Column(String, nullable=False, default="")
    cell       = Column(String, nullable=False)
    minutes    = Column(Numeric(6, 2), nullable=True)
    reason     = Column(Text, nullable=False, default="")
    sku        = Column(String, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ProfileCapability(Base):
    """One admin capability granted to ONE profile.

    Capabilities are the per-person half of the permission system: the
    page-access matrix (app/permissions.py) decides which PAGES a ROLE may
    open, this decides which admin-only ACTIONS a single PROFILE may perform.
    Grants are additive — every hardcoded rule (admin, shift-manager, the
    receiving supervisor of a transfer…) keeps working untouched; a grant only
    widens the set of people who may act.

    Keyed by ``profile_key`` ("supervisor:42" — see app/identity.py), never by
    telegram_user_roles.id: a profile is a person, so every holder of that
    profile wields the grant and it survives an unassign→re-claim. A person
    switched into a DIFFERENT profile does not carry it over.

    ``scope`` decides how much data the action reaches:
      own → the profile's normal row scoping (supervisor→their unit,
            shift-manager→their shift); the grant only adds the action.
      all → admin reach: every unit, shift and date.

    The ``page.view.<page>`` family stores PAGE access in the same rows: one
    person may be given a page their role was never ticked for on the Access
    matrix, and — on the pages whose data narrows to the viewer — ``scope``
    says whether they read only their own rows or the whole factory.

    LEGACY as of the per-account rollout: capabilities are now granted to a
    Telegram ACCOUNT (see :class:`UserCapability`), so two accounts holding one
    profile can differ. These rows are read only once, by the one-time
    ``migrate_user_capabilities`` startup fan-out that seeds UserCapability from
    them; nothing writes here anymore. Kept so that migration is re-runnable and
    the history is not destroyed.

    NOT to be confused with :class:`ProfilePermission`, the LIVE profile-level
    table: this one is a frozen pre-rollout snapshot, that one holds pending
    grants and permanent page denies written by the Permissions tab today.
    """
    __tablename__ = "profile_capabilities"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    profile_key = Column(String, nullable=False, index=True)
    capability  = Column(String, nullable=False)
    scope       = Column(String, nullable=False, default="own")   # own | all
    granted_by  = Column(String, nullable=True)                   # admin's display name
    granted_at  = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("profile_key", "capability", name="uq_profile_capability"),
    )


class ProfilePermission(Base):
    """One permission entry attached to a PROFILE — the POSITION, not a login.

    :class:`UserCapability` answers "what may this Telegram ACCOUNT do"; this
    answers "what may WHOEVER RUNS THIS UNIT do". Both are read live on every
    request (``capabilities.caller_caps``), and the admin Permissions tab picks
    between them with a switch above the tree.

      * **mode="grant".** Every account holding the profile wields it from the
        moment it is saved — including accounts that already held it — and an
        account that switches to another profile leaves it behind, because
        nothing is ever copied onto the login. That is the point: the power
        belongs to the job. It also equips a position NOBODY has claimed yet
        (profiles exist before their people register, see `pre-created
        profiles`), with no second step when the person finally appears.

      * **mode="deny".** The one subtractive entry in the whole permission
        system: it CLOSES a page the profile's role opens on the Access matrix,
        for every account holding the profile. Only the ``page.view.*`` family
        may be denied; role-native ACTIONS stay purely additive, so no hardcoded
        authority check has to consult a deny list.

    Resolution (``capabilities.caller_caps`` / ``caller_denied_pages``): grants
    union, with the account's own scope winning where both carry a capability;
    for the subtractive half, the account entry decides if it has one, else a
    profile deny closes the page, else the role × page matrix. An account-level
    grant is therefore the escape hatch from a profile deny for exactly one
    login.
    """
    __tablename__ = "profile_permissions"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    profile_key = Column(String, nullable=False, index=True)       # "role:id"
    capability  = Column(String, nullable=False)
    mode        = Column(String, nullable=False, default="grant")  # grant | deny
    scope       = Column(String, nullable=False, default="own")    # own | all (grant only)
    granted_by  = Column(String, nullable=True)                    # admin's display name
    granted_at  = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("profile_key", "capability", name="uq_profile_permission"),
    )


class SpecialRole(Base):
    """A SPECIAL role (2026-12-02, «Maxsus rollar» on the Profiles page): a
    NAMED set of capabilities — «Ishlab chiqarish direktori» — handed to
    profiles ON TOP of their own role. Their own role, tab and everything that
    targets it stay as they are; the set only adds, and editing it changes
    every holder at once (`services/special_roles.py`)."""
    __tablename__ = "special_roles"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    name       = Column(String, nullable=False)
    created_by = Column(String, nullable=True)                 # display name
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    # A role MADE FROM VERIFIX (2026-12-23, `services/vfx_roles.py`): «<division
    # id>:<job id>», its name the position, `dept` the department it is grouped
    # under. NULL = made by hand.
    vfx_key    = Column(String, nullable=True, unique=True)
    dept       = Column(String, nullable=True)


class SpecialRoleCap(Base):
    """One capability of a special role, at its scope (own | all)."""
    __tablename__ = "special_role_caps"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    role_id    = Column(Integer, ForeignKey("special_roles.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    capability = Column(String, nullable=False)
    scope      = Column(String, nullable=False, default="own")

    __table_args__ = (UniqueConstraint("role_id", "capability", name="uq_special_role_cap"),)


class SpecialRoleMember(Base):
    """A PROFILE holding a special role — the position, like a
    ProfilePermission, so it reaches whoever acts as that profile. ``until`` is
    the last day it counts (Tashkent); blank = no end."""
    __tablename__ = "special_role_members"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    role_id     = Column(Integer, ForeignKey("special_roles.id", ondelete="CASCADE"),
                         nullable=False, index=True)
    profile_key = Column(String, nullable=False, index=True)   # "top-manager:5"
    until       = Column(Date, nullable=True)
    granted_by  = Column(String, nullable=True)
    granted_at  = Column(DateTime(timezone=True), server_default=func.now())
    # Placed here by a NAME alone, tied to nobody on Verifix: listed and called
    # by the role, but its capabilities do not count until they are tied.
    by_name     = Column(Boolean, nullable=False, default=False, server_default="false")

    __table_args__ = (UniqueConstraint("role_id", "profile_key", name="uq_special_role_member"),)


class SpecialDeptCap(Base):
    """One capability a DEPARTMENT gives (2026-12-23): the operator — «if I give
    it to the department, every profile in it has that access». ``dept_key`` is
    the Verifix division id, the part of ``special_roles.vfx_key`` before the
    colon, so everybody whose position stands in that department holds it on
    top of the position's own (`special_roles.by_profile`). It follows the
    department through a rename and waits while nobody stands in it."""
    __tablename__ = "special_dept_caps"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    dept_key   = Column(String, nullable=False, index=True)
    capability = Column(String, nullable=False)
    scope      = Column(String, nullable=False, default="own")
    set_by     = Column(String, nullable=True)                 # display name
    set_at     = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("dept_key", "capability", name="uq_special_dept_cap"),)


class UserCapability(Base):
    """One admin capability granted to ONE Telegram account.

    The per-person half of the permission system, keyed by the ACCOUNT
    (``telegram_id``) rather than the profile. This is the deliberate exception
    to the "a profile is the person" rule (app/identity.py): everywhere else one
    person's several logins are one identity, but permissions are handed out per
    login — so a supervisor profile held by two accounts can grant the transfer
    power to just one of them. Every guard resolves the JWT's ``sub`` (the
    telegram id) straight to these rows via ``capabilities.caller_caps``.

    Still ADDITIVE and read LIVE: a grant only ever widens who may act, and a
    revoke takes effect on the holder's next request with no re-login.

    ``scope`` decides how much data the action reaches:
      own → the account's normal row scoping (derived at request time from the
            profile it is acting as: supervisor→their unit, shift-manager→their
            shift); the grant only adds the action.
      all → admin reach: every unit, shift and date.

    The ``page.view.<page>`` family stores PAGE access in the same rows: one
    account may be given a page its role was never ticked for on the Access
    matrix, and — on the pages whose data narrows to the viewer — ``scope`` says
    whether it reads only its own rows or the whole factory.

    ``mode`` is "grant" for every row the system ever wrote before the deny
    rollout, and stays the default. "deny" CLOSES a ``page.view.*`` page for
    this one login — the account-level counterpart of a
    :class:`ProfilePermission` deny, and the more specific of the two, so it
    also overrides a deny (or an opening) inherited from the profile. Only the
    page family may carry it; an action capability is either granted or absent.
    """
    __tablename__ = "user_capabilities"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    telegram_id = Column(BigInteger, nullable=False, index=True)
    capability  = Column(String, nullable=False)
    mode        = Column(String, nullable=False, default="grant")  # grant | deny
    scope       = Column(String, nullable=False, default="own")   # own | all
    granted_by  = Column(String, nullable=True)                   # admin's display name
    granted_at  = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("telegram_id", "capability", name="uq_user_capability"),
    )


class CapabilityAudit(Base):
    """Append-only log of every capability grant / revoke / scope change.

    Grants hand out admin-level powers, so who widened whose access — and when
    — must stay answerable long after the grant itself was revoked and its
    UserCapability row deleted.

    Per-account rollout: new rows record the ``telegram_id`` the change targeted.
    ``profile_key`` is the legacy target column — nullable now, still populated on
    the pre-rollout history rows so nothing in the trail is lost."""
    __tablename__ = "capability_audit"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    profile_key = Column(String, nullable=True, index=True)         # legacy target
    telegram_id = Column(BigInteger, nullable=True, index=True)     # per-account target
    capability  = Column(String, nullable=False)
    action      = Column(String, nullable=False)   # granted | revoked | rescoped
    scope       = Column(String, nullable=True)    # the scope after the change
    actor_name  = Column(String, nullable=True)
    actor_telegram_id = Column(BigInteger, nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


class CapabilityUse(Base):
    """Append-only log of every EXERCISE of a granted capability.

    The persistent half of the grant-use warning DMs (app/capability_alerts):
    the DM pings the admins in the moment, this row keeps who/what/old→new
    answerable later on the admin «Action history» tab. Rows exist only for
    grant-authorized actions — native admin/role authority never logs here.

    ``details`` ([label_key, value] pairs) and ``changes`` ([field, old, new]
    triples) hold the language-NEUTRAL alert payload; values may be
    ["__t__", key] markers. Rendering translates per viewer language through
    the same 4-lang table the DMs use (capability_alerts.render_use)."""
    __tablename__ = "capability_uses"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    telegram_id = Column(BigInteger, nullable=False, index=True)
    actor_name  = Column(String, nullable=True)
    actor_role  = Column(String, nullable=True)
    capability  = Column(String, nullable=False)
    scope       = Column(String, nullable=True)    # grant scope at use time
    granted_by  = Column(String, nullable=True)    # who handed out the grant
    action      = Column(String, nullable=False)   # capability_alerts action key
    details     = Column(JSONB, nullable=True)
    changes     = Column(JSONB, nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class ArcRequest(Base):
    """One «АРС Фабрика» ticket mirrored from IT's internal API.

    ``remote_id`` is the ticket's own id as text and the ONLY identity — the
    row is upserted on it every sync, so the local copy always reads as the
    API's latest state (there is no updated_at anywhere, so every walk
    re-writes every row it sees). ``request_num`` is the same number as an
    integer, because «заявка №491» is what everybody upstream calls it.

    The LIST endpoint is thin: it carries the ticket, its author, division,
    category and brigade, but not the description, the deny reason, the files
    or the status timeline. Those come one call at a time from the card
    endpoint — ``detail_at`` is when that call last landed, and NULL means the
    row is list-only so far (see services/arc_sync.hydrate_details).

    ``missing_since`` is set ONLY by a full walk that finished (page reached
    pages, no exception) for rows the API stopped returning, and cleared the
    moment a row is seen again. A quick pass (first N pages) never touches it —
    it cannot tell "gone" from "further down than I looked". Missing rows stay
    in the table (never deleted) and are hidden by default on the page."""
    __tablename__ = "arc_requests"

    id              = Column(Integer, primary_key=True, autoincrement=True)
    remote_id       = Column(String, unique=True, nullable=False)
    request_num     = Column(Integer, index=True)
    status          = Column(Integer, index=True)      # 0 new · 1 doing · 3 done · 4 denied · 6 handled
    # who filed it
    user_id         = Column(Integer, index=True)
    user_name       = Column(String, index=True)
    user_phone      = Column(String, nullable=True)
    user_manager    = Column(String, nullable=True)
    # where
    division_id     = Column(String, index=True)       # uuid, the API's «fillial_id» filter
    division_name   = Column(String, index=True)
    manager_name    = Column(String, nullable=True)    # the division's manager block
    # who works it
    brigada_id      = Column(Integer, index=True)
    brigada_name    = Column(String, index=True)
    # what kind of job
    category_id     = Column(Integer, index=True)
    category_name   = Column(String, index=True)
    category_urgent = Column(Boolean, nullable=True)
    category_ftime  = Column(Float, nullable=True)     # hours allowed → the derived due moment
    department      = Column(Integer, nullable=True)   # 1 = АРС, per their section split
    sphere_status   = Column(Integer, nullable=True)
    is_bot          = Column(Boolean, nullable=True)   # filed from the Telegram bot
    # when
    created_at      = Column(DateTime(timezone=True), index=True)
    started_at      = Column(DateTime(timezone=True), nullable=True)   # taken into work
    finished_at     = Column(DateTime(timezone=True), nullable=True)   # closed / denied
    # card-only fields (see detail_at)
    description     = Column(Text, nullable=True)
    deny_reason     = Column(Text, nullable=True)
    files           = Column(JSONB, nullable=True)     # [{id, url, href}]
    update_time     = Column(JSONB, nullable=True)     # {status: moment it was entered}
    comments        = Column(JSONB, nullable=True)
    comment_count   = Column(Integer, nullable=True)
    detail_at       = Column(DateTime(timezone=True), nullable=True)   # last card fetch
    raw             = Column(JSONB, nullable=True)     # the full list item
    detail_raw      = Column(JSONB, nullable=True)     # the full card
    first_seen_at   = Column(DateTime(timezone=True), server_default=func.now())
    synced_at       = Column(DateTime(timezone=True), nullable=True)   # every upsert
    missing_since   = Column(DateTime(timezone=True), nullable=True)   # completed full walk only


class ArcSyncMeta(Base):
    """Singleton row (id=1) tracking the ARC mirror: the claim that keeps two
    passes from overlapping (``running`` + ``heartbeat``; a heartbeat older
    than the stale window is a dead process's claim), the progress feed the
    page polls, and the last outcome. ``mode`` says what the last pass was —
    «quick» (first pages, every 15 min) or «full» (every page, nightly / on
    Refresh). ``status_catalog`` is the distinct statuses with counts,
    recomputed after every pass so the filter never offers a value the table
    doesn't hold. ``detail_pending`` is how many mirrored tickets still have no
    card fetched — the one number that says the mirror is still filling in."""
    __tablename__ = "arc_sync_meta"

    id              = Column(Integer, primary_key=True)
    last_synced     = Column(DateTime(timezone=True), nullable=True)
    ok              = Column(Boolean, default=True)
    message         = Column(Text, nullable=True)
    row_count       = Column(Integer, default=0)
    remote_total    = Column(Integer, default=0)
    running         = Column(Boolean, default=False, nullable=False)
    started_at      = Column(DateTime(timezone=True), nullable=True)
    heartbeat       = Column(DateTime(timezone=True), nullable=True)
    progress_done   = Column(Integer, default=0)
    progress_total  = Column(Integer, default=0)
    last_full_at    = Column(DateTime(timezone=True), nullable=True)
    mode            = Column(String, nullable=True)     # "full" | "quick"
    status_catalog  = Column(JSONB, nullable=True)      # [{status, count}]
    detail_pending  = Column(Integer, default=0)
    detail_done     = Column(Integer, default=0)        # cards fetched by the last pass


class ArcLegacyRequest(Base):
    """One service ticket mirrored from ARC's OLD login API («requests/factory»,
    page /arc-legacy) — the shape /arc itself stored until 25 Aug 2026, in a
    table of its own so the two mirrors never share a row.

    ``remote_id`` is the API's uuid and the ONLY identity — the row is upserted
    on it every sync, so the local copy always reads as the API's latest state
    (the API carries no updated_at, so every page walk re-writes every row).
    ``raw`` keeps the full item: a field the API adds later must not be lost
    until someone adds a column for it.

    ``missing_since`` is set ONLY by a full walk that finished for rows the API
    stopped returning, and cleared the moment a row is seen again. A quick pass
    never touches it — it cannot tell "gone" from "further down than I looked".
    Missing rows stay in the table (never deleted) and are hidden by default."""
    __tablename__ = "arc_legacy_requests"

    id                      = Column(Integer, primary_key=True, autoincrement=True)
    remote_id               = Column(String, unique=True, nullable=False)
    request_num             = Column(Integer, index=True)
    branch_id               = Column(String, nullable=True)
    branch_name             = Column(String, index=True)
    country_id              = Column(String, nullable=True)
    description             = Column(Text, nullable=True)
    category_id             = Column(String, nullable=True)
    category_name           = Column(String, index=True)
    category_is_urgent      = Column(Boolean, nullable=True)
    category_deadline_hours = Column(Integer, nullable=True)
    deadline                = Column(DateTime(timezone=True), nullable=True)
    deadline_time           = Column(DateTime(timezone=True), nullable=True)
    master_id               = Column(String, nullable=True)
    master_name             = Column(String, index=True)
    status                  = Column(Integer, nullable=True)
    normalized_status       = Column(String, index=True)
    status_color            = Column(String, nullable=True)
    is_overdue              = Column(Boolean, nullable=True)
    created_at              = Column(DateTime(timezone=True), index=True)
    cancelled_at            = Column(DateTime(timezone=True), nullable=True)
    finished_at             = Column(DateTime(timezone=True), nullable=True)
    completed_at            = Column(DateTime(timezone=True), nullable=True)
    extra_phone             = Column(String, nullable=True)
    latitude                = Column(Float, nullable=True)
    longitude               = Column(Float, nullable=True)
    deny_reason             = Column(Text, nullable=True)
    sended_to_sap           = Column(Boolean, nullable=True)
    photo_report            = Column(Text, nullable=True)
    comment_report          = Column(Text, nullable=True)
    document_url            = Column(Text, nullable=True)
    has_other_active        = Column(Boolean, nullable=True)
    other_active_count      = Column(Integer, nullable=True)
    client_name             = Column(String, nullable=True)
    # From 29 Sep 2026: the workshop the ticket is about, its cell's Verifix
    # code in front («8920 Цех Выпекания» — services/arc_cells.warehouse_code).
    # NULL on every ticket filed before IT added it.
    warehouse_id            = Column(String, nullable=True)
    warehouse_name          = Column(String, nullable=True)
    # From 13 Nov 2026 IT's app names the same place as `cell_id` /
    # `cell_name` instead («8920 Цех Выпекания» — the same names, under new
    # uuids), and `warehouse_name` stops (its last ticket 21 Nov). Kept as IT
    # sends it; the register reads warehouse, else cell, as ONE «Bo'linma»
    # (routers/arc_legacy._R).
    cell_id                 = Column(String, nullable=True)
    cell_name               = Column(String, nullable=True)
    # The machine the ticket is about, as IT's app names it (seen 2026-12-17,
    # on few tickets so far): `equipment_code` is the INV code in the format of
    # the «Uskunalar» register («13000551»), `inventory_number` IT's own
    # inventory number («00000828» — another numbering), `equipment_name` its
    # name («Печь REVENT»). NULL on the old app's rows and on most new ones.
    equipment_code          = Column(String, nullable=True)
    equipment_name          = Column(String, nullable=True)
    inventory_number        = Column(String, nullable=True)
    raw                     = Column(JSONB, nullable=True)         # the full API item
    first_seen_at           = Column(DateTime(timezone=True), server_default=func.now())
    synced_at               = Column(DateTime(timezone=True), nullable=True)   # every upsert
    missing_since           = Column(DateTime(timezone=True), nullable=True)   # completed full walk only


class ArcLegacySyncMeta(Base):
    """Singleton row (id=1) tracking the /arc-legacy mirror: the claim that
    keeps two passes from overlapping (``running`` + ``heartbeat``; a stale
    heartbeat is a dead process's claim), the progress feed the page polls, and
    the last outcome. ``status_catalog`` is the distinct (status,
    normalized_status, status_color) triples with counts. ``spec`` is the API's
    own openapi document, fetched best-effort. ``probe`` / ``filters`` are what
    services/arc_legacy_discovery.py measured: the report, and the parameter
    set the walk sends because it made the API hand over MORE than its defaults
    did (NULL = defaults)."""
    __tablename__ = "arc_legacy_sync_meta"

    id              = Column(Integer, primary_key=True)
    last_synced     = Column(DateTime(timezone=True), nullable=True)
    ok              = Column(Boolean, default=True)
    message         = Column(Text, nullable=True)
    row_count       = Column(Integer, default=0)
    remote_total    = Column(Integer, default=0)
    running         = Column(Boolean, default=False, nullable=False)
    started_at      = Column(DateTime(timezone=True), nullable=True)
    heartbeat       = Column(DateTime(timezone=True), nullable=True)
    progress_done   = Column(Integer, default=0)
    progress_total  = Column(Integer, default=0)
    last_full_at    = Column(DateTime(timezone=True), nullable=True)
    mode            = Column(String, nullable=True)     # "full" | "quick"
    status_catalog  = Column(JSONB, nullable=True)      # [{status, normalized_status, status_color, count}]
    spec            = Column(JSONB, nullable=True)      # openapi doc, best-effort
    spec_fetched_at = Column(DateTime(timezone=True), nullable=True)
    probe           = Column(JSONB, nullable=True)
    probe_at        = Column(DateTime(timezone=True), nullable=True)
    filters         = Column(JSONB, nullable=True)


class ActionLog(Base):
    """THE register of everything that happens on this platform.

    Six partial trails existed before this one — capability uses (grant-authorised
    actions only, and it returns early for admins), the capability grant audit,
    HR document history, the ltasks config audit, concern escalations, and a
    presence heartbeat that says a person was in the app but never what they did.
    Between them, an admin uploading attendance, closing a day, restoring the
    database or revealing a browser password left no queryable trace anywhere.

    This table is the one place that answers "what happened, who did it, and what
    changed". It is APPEND-ONLY: no endpoint deletes from it, and there is no
    purge tool. At the platform's real rate (a few hundred changes a day) that is
    ~100k rows a year, which Postgres does not notice.

    Two writers feed it, deliberately:

      * ``ActionLogMiddleware`` records an AUTOMATIC row for every mutating
        HTTP request (POST/PUT/PATCH/DELETE) under /api and /admin — actor,
        category, action key, outcome, duration. Nothing has to be remembered
        for a new endpoint to be covered, which is precisely the discipline
        ``capability_uses`` lacked.
      * ``action_log.enrich()``, called from inside the handlers that know
        something the request line cannot say: the unit's NAME, the day, the
        old→new values, the operator's reason. It fills in the SAME row.
        ``enriched`` says which rows got that treatment, so a thin row is never
        displayed as if it were a rich one.

    Bot taps (``source="bot"``) and scheduled jobs (``source="system"``) call
    ``action_log.record()`` directly — they never pass through an HTTP route a
    middleware could see, and an auto-close at 09:00 is as much an action as a
    button press.

    Every label is a KEY (``category``, ``action``), never a translated string:
    the tab renders per viewer language through one 4-language table, exactly
    like the capability-use DMs. Names of people, units and targets ARE
    snapshotted — a rename must not silently rewrite what the log says happened.
    """
    __tablename__ = "action_logs"

    id            = Column(BigInteger, primary_key=True, autoincrement=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    # ── what ──────────────────────────────────────────────────────────────────
    category      = Column(String, nullable=False, index=True)   # action_log.CATEGORIES
    action        = Column(String, nullable=False, index=True)   # "attendance.day_closed"
    outcome       = Column(String, nullable=False, index=True)   # done|refused|denied|error
    source        = Column(String, nullable=False, index=True)   # telegram|web|bot|system

    # ── who ───────────────────────────────────────────────────────────────────
    # BOTH keys: the profile is the person (one person may hold two accounts),
    # the account is what actually authenticated. capability_uses keys only by
    # account, which cannot answer "everything this person did".
    actor_profile_key = Column(String, nullable=True, index=True)
    actor_telegram_id = Column(BigInteger, nullable=True, index=True)
    actor_name    = Column(String, nullable=True)                # snapshot
    actor_role    = Column(String, nullable=True)                # snapshot
    via_capability = Column(String, nullable=True)               # acted through a grant
    ghost         = Column(Boolean, nullable=False, server_default=text("false"))

    # ── on what ───────────────────────────────────────────────────────────────
    target_kind   = Column(String, nullable=True, index=True)    # day|document|profile|cell|task…
    target_id     = Column(String, nullable=True, index=True)
    target_name   = Column(String, nullable=True)                # snapshot
    unit_id       = Column(Integer, nullable=True, index=True)   # managers.id
    unit_name     = Column(String, nullable=True)                # snapshot
    day           = Column(Date, nullable=True, index=True)      # business date acted on

    # ── the detail ────────────────────────────────────────────────────────────
    details       = Column(JSONB, nullable=True)   # [[label_key, value], …]
    changes       = Column(JSONB, nullable=True)   # [[field_key, old, new], …]
    reason        = Column(Text, nullable=True)    # operator's own words
    enriched      = Column(Boolean, nullable=False, server_default=text("false"))

    # ── taken back ────────────────────────────────────────────────────────────
    # The row this one REVERSES. The register stays append-only: an undo is a
    # new action that happens to be the inverse of an old one, never an edit of
    # it. Indexed because the tab asks "was this undone" for every row of every
    # page — a JSONB scan for that answer would grow with the table forever.
    undo_of       = Column(BigInteger, nullable=True, index=True)

    # ── the request it rode in on ─────────────────────────────────────────────
    method        = Column(String, nullable=True)
    path          = Column(String, nullable=True)
    status        = Column(Integer, nullable=True)
    duration_ms   = Column(Integer, nullable=True)
    ip            = Column(String, nullable=True)
    app_version   = Column(String, nullable=True)

    __table_args__ = (
        # The register's own reading order, and the two filters that always ride
        # with it: a day of one category, and everything one person ever did.
        Index("ix_action_logs_at_desc", created_at.desc()),
        Index("ix_action_logs_cat_at", "category", created_at.desc()),
        Index("ix_action_logs_actor_at", "actor_profile_key", created_at.desc()),
    )


class LeaderDaySource(Base):
    """WHICH of the two collection layers counts for ONE (leader, day).

    The Google Form (→ `leader_checklists`) and the in-bot /tasks checklist are
    two doors onto the same daily checklist, and `leader_bot.merges()` decides
    between them by RULE — shift 2 from the bot, shift 1 from the sheet, plus
    the bounded camera-pilot exception. That rule is right for the general case
    and cannot be right for every case: a leader who filed through both doors on
    one day leaves two honest submissions, and only a person can say which of
    them is the record.

    This is that person's answer, and it is the ONLY thing that outranks the
    rule. `source` is "bot" or "sheet" — never null; clearing the choice DELETES
    the row, so "no opinion" is the absence of a record rather than a third
    value every reader would have to spell out.

    Keyed by the leader PROFILE and the day, because that pair is the register's
    own dedupe key (`get_leaders`: a bot day replaces the sheet row for the same
    `(leader_id, date)`). Keying it by bot-day id instead would lose the choice
    the moment the day was deleted and re-filed, and could never express "take
    the sheet row" for a day whose bot twin does not exist yet.

    Bounded on write, not here: an override is only accepted for a pair that
    genuinely holds BOTH submissions, so it can never point the register at a
    row that does not exist (a shift-2 day forced to "sheet" would otherwise
    vanish from every surface — that shift files only in the bot).
    """
    __tablename__ = "leader_day_sources"
    __table_args__ = (
        UniqueConstraint("leader_profile_id", "date", name="uq_leader_day_source"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    leader_profile_id = Column(Integer, nullable=False, index=True)  # role_profiles.id
    date = Column(String(10), nullable=False, index=True)            # "YYYY-MM-DD"
    source = Column(String(8), nullable=False)                       # "bot" | "sheet"
    set_by = Column(String(160), nullable=True)
    set_at = Column(DateTime, nullable=True)


class LeaderDayExclusion(Base):
    """ONE leader-day taken OUT of the results — neither a plus nor a minus.

    Every other "this day does not count" on the platform is really one of two
    other things: it scores the day 0 while the day still occupies a slot in the
    denominator (the filing-window void), or it switches WHICH layer supplies
    the number (`LeaderDaySource`, `bot_from`). Neither can express the thing an
    operator actually needs when the platform itself was at fault — a day that
    is not green, not red, and simply absent from the average, so nobody is
    rewarded or punished for a night the system got wrong.

    That is this. An excluded day leaves the numerator AND the denominator: the
    leader's mean is taken over the days that remain, their consistency counts
    neither a filing nor a miss, and the brigadir's unit mean loses that
    leader's contribution to it. Removing it from the denominator is the whole
    point — scoring it 0 was always possible and is exactly what makes an
    incident night cost the leader their month.

    Keyed by leader-day the way `LeaderLateRequest` is, through
    `leader_exclusions.key()`: the profile id when the sheet name resolved to a
    person, else the folded raw name. `leader_checklists` is wiped and reloaded
    on every sheet refresh and ~18% of its names never resolve to a profile, so
    a key built from a row id would not survive the next Refresh and a key built
    from the profile alone could never reach an unlinked leader's day.

    The `reason` is mandatory at the endpoint, not here: a score that changed
    with no button behind it is precisely the change an operator later cannot
    explain, and this one is visible to the leader it belongs to.

    Lifting an exclusion DELETES the row — "counts again" is the absence of a
    record, never a third state every reader would have to spell out.
    """
    __tablename__ = "leader_day_exclusions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    # `leader_exclusions.key()` — "p<profile_id>" or "n<folded name>"
    leader_key = Column(String(200), nullable=False, index=True)
    date = Column(String(10), nullable=False, index=True)            # "YYYY-MM-DD"
    # WHICH of that leader's cell-checklists this forgives, on a per-cell unit.
    # NULL = the whole leader-day, which is every exclusion recorded before
    # per-cell filing existed and every one on an un-switched unit.
    #
    # Per CELL because a per-cell day is a submission of its own: an incident
    # that cost cell 6722 its night says nothing about 6732, and forgiving both
    # would take a real filing out of the average. Excluding one is
    # arithmetically free on the client — `slotsBy` marks a date `off` only
    # when it has NO surviving slot, so the day stands on the cell that
    # counted. The «all this leader's cells» shortcut is the tab sending one
    # batch of per-cell rows, not a second kind of record.
    cell_id = Column(Integer, nullable=True, index=True)
    # Snapshotted so the register can name who was excluded even after a rename
    # or a profile deletion — the log's rule: a rename must not rewrite what the
    # record says happened.
    leader_profile_id = Column(Integer, nullable=True, index=True)
    leader_name = Column(String(160), nullable=True)
    manager_id = Column(Integer, nullable=True, index=True)          # the unit at the time
    reason = Column(Text, nullable=False)
    # What the day was worth when it was excluded, so the register can say what
    # was taken out of the average without re-deriving a score the sheet may no
    # longer hold.
    score_at = Column(Float, nullable=True)
    set_by = Column(String(160), nullable=True)
    set_at = Column(DateTime, nullable=True)

    # Expression index for the same reason `uq_ltask_day` is one: NULLs are
    # DISTINCT in a Postgres unique key, so a plain three-column constraint
    # would let one leader-day be excluded twice over. Declared after the
    # columns because it names one of them.
    __table_args__ = (
        Index("uq_leader_day_exclusion", "leader_key", "date",
              func.coalesce(cell_id, 0), unique=True),
    )


class LeaderCutoff(Base):
    """A leader whose results STOP COUNTING from one day on — open-ended.

    `LeaderDayExclusion` beside it answers a question about a NAMED DAY: the
    platform got that night wrong, so nobody is scored on it. This answers a
    question about a PERSON: from this date they are not a leader here any more
    — they left, they moved to another job, their unit was handed over — and
    every day from that one on is a day they were never expected to file.

    The two cannot be spelled as each other. An exclusion is one row per day and
    the future has no days in it yet, so expressing "from 21 August onwards" as
    exclusions means writing rows for days that do not exist, then writing more
    of them every morning forever — and the moment the writer stops, the person
    starts scoring 0 again with nothing on screen saying why. One record per
    decision is the only shape that keeps answering after the person who made it
    has stopped looking.

    **The date is the FLOOR and there is no ceiling.** A leader who comes back
    has their cutoff LIFTED (or moved later); a gap in the middle of a career is
    a run of day exclusions, which is exactly what that tool is for. Two dates
    here would make "is this day counted" a question with four answers, and
    every reader would have to spell all four.

    Keyed by PERSON, through `leader_cutoffs.person_key()` — the same "p<id> or
    n<folded name>" spelling `leader_exclusions.key()` puts before its date, so
    a leader who is one person to the day-exclusion tool cannot be two people to
    this one. ~18% of sheet names never resolve to a profile, and a
    profile-only key could not reach those leaders at all.

    Nothing is written onto a score. Every consumer asks this module, so lifting
    a cutoff restores every affected day everywhere at once, with no migration
    and no re-sync — the property that already makes a window edit free.
    """
    __tablename__ = "leader_cutoffs"
    __table_args__ = (
        UniqueConstraint("leader_key", name="uq_leader_cutoff"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    # `leader_cutoffs.person_key()` — "p<profile_id>" or "n<folded name>". The
    # uniqueness (and the index behind it) is the named constraint above; a
    # `unique=True, index=True` here as well would be three indexes on one
    # column, all answering the same question.
    leader_key = Column(String(200), nullable=False)
    # INCLUSIVE: this day and every day after it are out of the results.
    from_date = Column(String(10), nullable=False, index=True)        # "YYYY-MM-DD"
    # Snapshotted for the same reason the exclusion snapshots them — a rename or
    # a profile deletion must not rewrite what the record says happened.
    leader_profile_id = Column(Integer, nullable=True, index=True)
    leader_name = Column(String(160), nullable=True)
    manager_id = Column(Integer, nullable=True, index=True)           # the unit at the time
    reason = Column(Text, nullable=False)
    set_by = Column(String(160), nullable=True)
    set_at = Column(DateTime, nullable=True)


class LeaderUnitMove(Base):
    """A leader moved to another brigadir's unit, DATED (2026-10-29).

    A leader's unit is one column (`role_profiles.manager_id`) and a checklist
    day is stamped with it when the day is created («the supervisor unit at save
    time»), so a move used to say nothing about WHEN: the days already stamped
    stayed with the old brigadir and every reader of the roster put the leader
    in the new unit for every day of history. This is the move's date.

    Written by `services/leader_follow.py` only — the automatic follow (every
    cell the leader runs changed brigadir together: «cell_follow»), the profile
    editor and the Verifix «leader_moved» tap. Append-only: a move is history,
    and a later move back is a second row. `restamped` keeps what the move
    re-pointed (counts per table) so it can be explained, and undone by hand.
    """
    __tablename__ = "leader_unit_moves"
    __table_args__ = (
        UniqueConstraint("leader_id", "effective_from", "to_unit", name="uq_leader_unit_move"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    leader_id = Column(Integer, nullable=False, index=True)       # role_profiles.id
    leader_name = Column(String(160), nullable=True)              # snapshot
    from_unit = Column(Integer, nullable=True)
    to_unit = Column(Integer, nullable=False)
    # The first checklist day (a shift-day, "YYYY-MM-DD") the leader counts in
    # `to_unit`; every day before it stays with `from_unit`.
    effective_from = Column(String(10), nullable=False, index=True)
    src = Column(String(20), nullable=False)                      # cell_follow · manual · verifix
    cells = Column(JSONB, nullable=True)                          # the codes that took them along
    restamped = Column(JSONB, nullable=True)                      # table → rows re-pointed
    note = Column(Text, nullable=True)
    by = Column(String(160), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


# ── «Ta'lim» — video lessons (/education) ────────────────────────────────────
# An admin publishes a lesson (a video link, a title, an optional formatted
# description) and names WHO it is for. The audience is a set of PROFILES, not
# of Telegram accounts — the same rule `Notification.recipient_profile` already
# follows and for the same reason: a lesson is addressed to a POSITION, so one
# person holding two profiles sees it once, a colleague sharing the profile sees
# it too, and a profile re-claimed by somebody new inherits the lessons that
# were assigned to it. Targeting accounts would tie a training programme to
# whoever happened to be registered on the day it was published.

class EducationLesson(Base):
    """One published video lesson."""
    __tablename__ = "education_lessons"

    id = Column(Integer, primary_key=True, autoincrement=True)
    title = Column(String(300), nullable=False)
    # The link exactly as the admin pasted it — kept verbatim so the record says
    # what was entered, while `provider`/`video_id` (parsed by
    # services/education_video) are what every player and thumbnail is built
    # from. The embed URL is deliberately NOT stored: rebuilding it on read is
    # what lets a player-parameter change reach lessons published last month.
    url = Column(Text, nullable=False)
    provider = Column(String(20), nullable=False)          # youtube | loom | vimeo
    video_id = Column(String(120), nullable=False)
    # The description in BOTH shapes the RichTextEditor emits: the HTML the page
    # renders, and the plain text used for search and for the notification
    # preview. Optional — a clear title is often the whole lesson.
    description_html = Column(Text, nullable=True)
    description_text = Column(Text, nullable=True)
    # The lesson's LABEL — the subject it belongs to («SAP», «IMS», …), picked
    # or typed by the admin who publishes it (2026-11-24). One per lesson, free
    # text, and NULL is an ordinary state (a lesson nobody labelled). The set of
    # labels is READ off the lessons, never kept in a table of its own: a label
    # exists while some lesson carries it. A typed label that matches an
    # existing one up to case is stored in the existing spelling
    # (routers/education._clean_label), so «sap» never becomes a second «SAP».
    label = Column(String(60), nullable=True)
    # The poster, RESOLVED once at publish time (services/education_video
    # .fetch_thumb) and stored, because Loom's and Vimeo's real thumbnail URLs
    # carry an opaque hash no amount of reading the share link yields. NULL is
    # an ordinary state — a private video, a provider that did not answer — and
    # the card draws its own poster for it. Never fetched on a read path.
    thumb_url = Column(Text, nullable=True)
    # Whether the video resolves for an ANONYMOUS viewer, probed once at publish
    # time — "public" | "restricted" | "unknown" (see services/education_video).
    # A Loom video is workspace-private by default and a private embed renders
    # as a black rectangle for everyone except the admin who published it, whose
    # browser holds a Loom session. Storing the answer is what lets the register
    # say which lessons are broken for their audience, instead of each leader
    # discovering it alone.
    access = Column(String(16), nullable=True)

    # How long the video is, in seconds — the DENOMINATOR every viewer's
    # coverage is measured against (services/education_progress). No provider
    # tells us this without an API call the read path must not make, so it is
    # learned from the players themselves: the longest duration any viewer has
    # ever reported, and it never shrinks. That monotonicity is the point — a
    # client can lie about the length of the video it is watching, and a viewer
    # who reported ten seconds for a ten-minute lesson would otherwise reach
    # "100%" in one flush. NULL until the first player reports metadata, and a
    # lesson with no duration can never be complete, because an unknown
    # denominator is unknown rather than satisfied.
    duration_s = Column(Integer, nullable=True)

    created_by_profile = Column(String(80), nullable=True)  # "role:id" of the author
    created_by_name = Column(String(160), nullable=True)    # snapshotted; a rename must not rewrite history
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=True)
    # Soft-retire. A lesson people have already watched is a record of what they
    # were taught, so it is hidden rather than deleted.
    archived = Column(Boolean, nullable=False, default=False, server_default="false")

    targets = relationship("EducationLessonTarget", back_populates="lesson",
                           cascade="all, delete-orphan")


class EducationLessonTarget(Base):
    """One PROFILE this lesson is published to. The audience is exactly the set
    of these rows — there is no "everyone" flag, because an audience nobody
    listed is an audience nobody can review."""
    __tablename__ = "education_lesson_targets"
    __table_args__ = (
        UniqueConstraint("lesson_id", "profile_key", name="uq_edu_target"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    lesson_id = Column(Integer, ForeignKey("education_lessons.id", ondelete="CASCADE"),
                       nullable=False, index=True)
    # `identity.profile_key` — "leader:12", "supervisor:5", …
    profile_key = Column(String(80), nullable=False, index=True)

    lesson = relationship("EducationLesson", back_populates="targets")


class EducationLessonView(Base):
    """A profile opened a lesson. Powers the «Yangi» mark and the per-lesson
    watched count, so an admin can see whether a lesson actually landed.

    Keyed by PROFILE like the target beside it: watching is an act of the
    position, so a person who watched under one login has watched, and the mark
    does not come back when they open the app on another device."""
    __tablename__ = "education_lesson_views"
    __table_args__ = (
        UniqueConstraint("lesson_id", "profile_key", name="uq_edu_view"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    lesson_id = Column(Integer, ForeignKey("education_lessons.id", ondelete="CASCADE"),
                       nullable=False, index=True)
    profile_key = Column(String(80), nullable=False, index=True)
    first_seen_at = Column(DateTime(timezone=True), server_default=func.now())


class EducationLessonProgress(Base):
    """HOW MUCH of a lesson a profile has watched, and which parts.

    The row beside this one (`EducationLessonView`) answers whether somebody
    OPENED a lesson, which is what the «Yangi» mark needs and all the register
    could say until 2026-09-10. This answers whether they watched it, which is a
    different question with a different answer for most people.

    **`spans` is a UNION of one-second bucket ranges** — ``[[0, 42], [90, 310]]``
    — merged on every write by ``services/education_progress``, which is THE
    definition of the arithmetic and the only place it lives. Storing the union
    rather than a play-time counter is the whole feature: it is what makes a
    skipped passage stay unwatched no matter how long the person sat on the
    page, and what stops a re-watched opening minute counting twice.

    **`covered_s` and `pct` are DERIVED and stored anyway.** They are recomputed
    from `spans` on every write and never edited by hand, so they cannot drift;
    they are columns because the register sorts and filters on them across every
    profile on the platform, and unpacking a JSON union per row to answer "who
    is under 50%" would make the one read that matters the slowest.

    **Keyed by PROFILE**, like the target and view rows beside it: watching is an
    act of the position, so a leader who watched under one login has watched, and
    the progress does not reset when they open the app on another device.

    `completed_at` is stamped the first time coverage reaches 100% and is never
    cleared — a lesson whose duration is later corrected upward can drop a
    finished viewer below the line, and un-completing somebody who genuinely
    watched the whole video as it was then known would be a rewrite of their
    record rather than a correction of ours.
    """
    __tablename__ = "education_lesson_progress"
    __table_args__ = (
        UniqueConstraint("lesson_id", "profile_key", name="uq_edu_progress"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    lesson_id = Column(Integer, ForeignKey("education_lessons.id", ondelete="CASCADE"),
                       nullable=False, index=True)
    profile_key = Column(String(80), nullable=False, index=True)

    # The union of watched bucket ranges. Merged, sorted, non-overlapping.
    spans = Column(JSONB, nullable=False, default=list)
    covered_s = Column(Integer, nullable=False, default=0, server_default="0")
    # 0.0–1.0 against the LESSON's duration, not this viewer's report of it.
    pct = Column(Float, nullable=False, default=0.0, server_default="0")

    # Real seconds the SERVER has observed between flushes of a live session.
    # `education_progress.allowance` bounds coverage against it, which is what
    # a client claiming the whole video in one POST runs into.
    watch_time_s = Column(Float, nullable=False, default=0.0, server_default="0")
    # The client-minted id of the flushing session. Only a flush continuing the
    # SAME session earns wall-clock credit; a fresh one starts from the grace.
    session_id = Column(String(64), nullable=True)
    # Flushes refused by that bound. Not a verdict on the person — a dropped
    # connection replaying an old buffer lands here too — but a row with many of
    # them is worth an admin's eye, so it is counted rather than discarded.
    anomalies = Column(Integer, nullable=False, default=0, server_default="0")

    first_at = Column(DateTime(timezone=True), server_default=func.now())
    last_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)


class WageRatePeriod(Base):
    """One period of the HOURLY WAGE that prices ojidaniya on /downtime →
    «Xarajat» — the ``w`` in ``daqiqa ÷ 60 × odam soni × w``.

    The rows form a CONTIGUOUS timeline with no gaps: each opens on its
    ``effective_from`` and runs until the next one opens, the last open-ended.
    ``effective_from IS NULL`` is the first period, "from the beginning", and
    there is at most one of those. An admin never creates a period directly —
    they put a BORDER on a date, which splits whichever period contains it in
    two, so a gap is unrepresentable by construction.

    **Why the rate is dated at all.** A cost figure that is read, quoted and
    forwarded must not change afterwards. A single settings row would re-price
    every day ever recorded the moment somebody typed a raise, so last month's
    report would silently stop matching the number people acted on. Each DAY is
    priced at the rate in force ON that day (``services/wage_rate.resolve``),
    which is the one shape that lets a raise be entered without rewriting
    history. Editing a PAST period's rate is still a rewrite — deliberately
    possible, because a rate typed wrong has to be fixable — so that Save
    confirms and names how many days it moves.

    **``rate_uzs`` NULL means UNSET, never zero.** "Nobody has said what this
    period costs" and "this period cost nothing" are different facts, and only
    the first is true of a period an admin has not filled in. Days inside such
    a period carry NO cost: they print «—» and their minutes are counted and
    named as unpriced, the same rule ``idle_source.cell_headcount`` already
    applies to a cell nobody typed a headcount for. A 0 there would quietly
    understate the plant's whole bill.

    Nothing is stored per day and nothing is denormalised onto an ojidaniya
    row, so correcting the timeline re-prices every affected surface at once
    with no migration and no re-sync — the property ``idle_source`` already
    has.
    """
    __tablename__ = "wage_rate_periods"

    id             = Column(Integer, primary_key=True, autoincrement=True)
    # NULL = the open first period ("Boshidan"). At most one such row.
    effective_from = Column(Date, nullable=True)
    # UZS per person per hour. NULL = not set yet ⇒ those days are unpriced.
    rate_uzs       = Column(Numeric(14, 2), nullable=True)

    # Expression index for the reason `uq_ltask_day` is one: NULLs are DISTINCT
    # inside a Postgres unique key, so a plain UniqueConstraint on a nullable
    # column would happily accept two "from the beginning" rows and leave the
    # resolver picking one of them arbitrarily. COALESCE folds the open row onto
    # a single value, so "one first period" is a guarantee of the schema rather
    # than of whoever last edited the writer.
    __table_args__ = (
        Index("uq_wage_rate_from",
              text("coalesce(effective_from, '0001-01-01'::date)"), unique=True),
    )


class IdleCategoryOwner(Base):
    """WHO is answerable for an ojidaniya category — «Kutish mas'uli».

    The plant runs twelve waiting categories (``sheets_reader.SHIFT_CATEGORY_ORDER``)
    and, from 2026-09-10, each one has a named person responsible for driving it
    down. That person reads the register through their own page
    (``routers/idle_owner.py``) and their name is printed beside the category on
    every by-category surface, so «Cat D3 · 1 240 daq · 3.1 mln so'm» stops being
    a number nobody owns.

    **``category`` is UNIQUE, and that unique key IS the rule.** «One for each
    category» is the operator's own wording, so it is a guarantee of the schema
    rather than of whoever last edited the writer — the same reasoning
    ``uq_wage_rate_from`` is an expression index for. Re-assigning a category
    REPLACES its row; there is never a second owner to disambiguate between, and
    no reader has to decide which of two names to print.

    **The owner is a PROFILE, keyed by ``identity.profile_key``** (``"role:id"``)
    — a person, not a Telegram account, so every holder of that profile sees the
    category's page and is named on it (``app/identity.py``, THE identity rule).
    Keying by the string rather than by ``role_profiles.id`` is what lets a
    supervisor own a category too: supervisors are ``managers`` rows and live in
    a different namespace, exactly as ``WebCredential`` already has to handle.

    A person may own SEVERAL categories (twelve categories, fewer people) — that
    is simply several rows pointing at one key, and their page answers for all
    of them at once. The inverse is what the unique key forbids.

    Nothing is denormalised onto an interval, a cost row or a report: the owner
    is resolved on read through ``services/idle_scope``, so re-assigning a
    category re-labels every past surface at once with no migration and no
    re-sync — the property ``wage_rate`` and ``idle_source`` already have. It
    therefore moves NO figure, ever: it decides who is named and what their own
    page is allowed to show, never what anything costs.
    """
    __tablename__ = "idle_category_owners"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    # "Cat A" … "Cat I" — the sheet's own key, as every category column on the
    # platform spells it. A key that does not match its column is a key nobody
    # can look up (services/sheets_reader).
    category    = Column(String, nullable=False, unique=True, index=True)
    # identity.profile_key — "idle-owner:7", "supervisor:5", …
    profile_key = Column(String, nullable=False, index=True)
    assigned_at = Column(DateTime(timezone=True), server_default=func.now())
    # The admin who made the assignment. A Telegram id and not a profile key:
    # this is an audit stamp of an ACT, and the action register keys actors the
    # same way.
    assigned_by = Column(BigInteger, nullable=True)


class IdleCategorySolution(Base):
    """A written SOLUTION for an ojidaniya category — what the person answerable
    for it (``IdleCategoryOwner``) intends to do about the waiting it causes.

    Several rows per category are normal: a solution is a short log
    (open → doing → done), newest first, not one editable box. The author is a
    PROFILE key, like the owner, and their name is snapshotted — a rename must
    not rewrite who said what. Nothing here moves a figure: it is a register of
    intent, read on «Kutish yechimlari» (``routers/idle_solutions.py``).
    """
    __tablename__ = "idle_category_solutions"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    category    = Column(String, nullable=False, index=True)
    # The PROBLEM this answers: the brigadir's unit that lost minutes to the
    # category. NULL = a general solution for the whole cause.
    manager_id  = Column(Integer, nullable=True, index=True)
    # 2026-11-05: a solution may answer ONE filed stop (cell_ojidaniya_intervals.id)
    # — every stop is its own problem. NULL = answers the brigadir / the cause.
    event_id    = Column(Integer, nullable=True, index=True)
    text        = Column(Text, nullable=False)
    # open | doing | done
    status      = Column(String, nullable=False, default="open")
    # 2026-11-13: everybody who reads the page writes their OWN solution to a
    # stop, so the author is who a row belongs to — only they (and an admin)
    # edit it. "role:id", the profile, like the owner register.
    author_key  = Column(String, nullable=True)
    author_name = Column(String, nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    updated_at  = Column(DateTime(timezone=True), server_default=func.now(),
                         onupdate=func.now())
    # 2026-11-13: WHEN the row became «done» — the day the «did the problem come
    # back» clock of the Tahlil tab starts. NULL while open / doing, cleared when
    # a done row is reopened (`startup.add_idle_solution_done_at`).
    done_at     = Column(DateTime(timezone=True), nullable=True)
    # 2026-11-14: BY WHEN a plan («Rejada» / «Bajarilmoqda») is to be done — the
    # author's own promise. Past it while still not done, the row is «overdue»:
    # marked on the page and named in the author's daily reminder. NULL = no
    # date given (every row from before, and a row saved by an older tab).
    due_date    = Column(Date, nullable=True)


class IdleSolutionReminder(Base):
    """The ledger of the «Kutish yechimlari» daily reminder — one row per
    (profile, day), written BEFORE the message goes out.

    A brigadir and a cause's owner are told once a day what waits on them
    (`services/idle_solution_reminder`). The scheduler is a memory jobstore that
    is re-armed on every deploy, and a job may be caught up by the next copy, so
    «once a day» is this row's unique key and nothing else. A row with
    ``sent = False`` is a day the profile was asked about and had nothing
    waiting (or nobody holding it) — written so the day is not asked again.
    """
    __tablename__ = "idle_solution_reminders"
    __table_args__ = (UniqueConstraint("profile_key", "day", name="uq_idle_solution_reminder"),)

    id          = Column(Integer, primary_key=True, autoincrement=True)
    profile_key = Column(String, nullable=False, index=True)
    day         = Column(Date, nullable=False, index=True)
    sent        = Column(Boolean, nullable=False, default=False)
    unanswered  = Column(Integer, nullable=False, default=0)
    overdue     = Column(Integer, nullable=False, default=0)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


# ── The dashboard exam («Imtihon») — services/exam*.py, routers/exam*.py ──────
#
# Leaders take an exam ON the dashboard: fifty tasks that make them use the
# real pages, checked by the platform itself. Nothing a leader does during an
# exam may change real data (the operator's first ruling, 2026-09-18), so every
# write an exam page makes lands in the ONE sandbox table below — keyed by the
# attempt, wiped with it — and never in the resource's own table. The sandbox
# router re-implements the leader-facing subset of each page over these rows.

class ExamAssignment(Base):
    """One admin act of assigning the exam to N leaders. Each leader gets an
    ``ExamAttempt`` pointing back here, so a retake is simply a new
    assignment (the operator's ruling: one attempt per assignment)."""
    __tablename__ = "exam_assignments"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    created_by = Column(String, nullable=True)        # profile key of the admin
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    deadline   = Column(Date, nullable=False)
    note       = Column(Text, nullable=True)


class ExamAttempt(Base):
    """A leader's exam (``kind="exam"``, assigned by an admin, scored) or their
    open practice (``kind="practice"``, unlimited, unrecorded — same sandbox).

    ``status``: assigned → running → submitted | expired | cancelled. Practice
    is created running and only ever restarted. ``profile_key`` is the person
    (app/identity.py), so every account holding the profile continues the same
    attempt."""
    __tablename__ = "exam_attempts"

    id            = Column(Integer, primary_key=True, autoincrement=True)
    assignment_id = Column(Integer, ForeignKey("exam_assignments.id", ondelete="SET NULL"), nullable=True, index=True)
    profile_key   = Column(String, nullable=False, index=True)
    kind          = Column(String, nullable=False, default="exam")     # exam | practice
    status        = Column(String, nullable=False, default="assigned")
    created_at    = Column(DateTime(timezone=True), server_default=func.now())
    started_at    = Column(DateTime(timezone=True), nullable=True)
    submitted_at  = Column(DateTime(timezone=True), nullable=True)
    deadline      = Column(Date, nullable=True)
    note          = Column(Text, nullable=True)
    # Scoring, written once at submit/expiry and never re-derived.
    pass_mark_pct = Column(Integer, nullable=True)
    score_pct     = Column(Integer, nullable=True)
    passed        = Column(Boolean, nullable=True)
    task_count    = Column(Integer, nullable=False, default=0)
    # The task the strip is showing, and since when — what feeds the per-task
    # time record (the only proctoring the operator asked for).
    current_task  = Column(String, nullable=True)
    current_since = Column(DateTime(timezone=True), nullable=True)
    seeded_at     = Column(DateTime(timezone=True), nullable=True)
    last_active_at = Column(DateTime(timezone=True), nullable=True)
    due_notified_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_by  = Column(String, nullable=True)
    purged_at     = Column(DateTime(timezone=True), nullable=True)


class ExamTaskResult(Base):
    """One row per task of an attempt. ``status``: open · passed · skipped ·
    unavailable (``reason`` = page | no_data — the page the task needs is one
    this leader cannot open, or its expected value cannot be computed for
    them). ``opened_at`` is when the task first became the current one; a
    sandbox check only counts evidence dated after it, so one concern cannot
    pass two tasks."""
    __tablename__ = "exam_task_results"
    __table_args__ = (UniqueConstraint("attempt_id", "task_key", name="uq_exam_task_result"),)

    id         = Column(Integer, primary_key=True, autoincrement=True)
    attempt_id = Column(Integer, ForeignKey("exam_attempts.id", ondelete="CASCADE"), nullable=False, index=True)
    task_key   = Column(String, nullable=False)
    status     = Column(String, nullable=False, default="open")
    reason     = Column(String, nullable=True)
    opened_at  = Column(DateTime(timezone=True), nullable=True)
    passed_at  = Column(DateTime(timezone=True), nullable=True)
    checks     = Column(Integer, nullable=False, default=0)
    answer     = Column(Text, nullable=True)
    seconds    = Column(Integer, nullable=False, default=0)


class ExamEvent(Base):
    """What the client observed while the mode was on: route visits, the
    persisted UI state of the page (filters, view tabs, language, theme) and
    mode transitions. The ui/visit checkers read these."""
    __tablename__ = "exam_events"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    attempt_id = Column(Integer, ForeignKey("exam_attempts.id", ondelete="CASCADE"), nullable=False, index=True)
    kind       = Column(String, nullable=False)        # visit | ui | mode
    path       = Column(String, nullable=True)
    payload    = Column(JSONB, nullable=True)
    at         = Column(DateTime(timezone=True), server_default=func.now())


class ExamSandboxRow(Base):
    """THE test table. Every record an exam page reads or writes — a task, a
    comment, a concern, a move, an ojidaniya interval, an objection, a bell
    row, a ui-pref — is one row here: ``kind`` names the resource, ``data`` is
    the record as JSON, ``id`` is the record's id on the wire. Keyed by the
    attempt, so two leaders never see each other's sandbox and deleting an
    attempt deletes its world."""
    __tablename__ = "exam_sandbox_rows"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    attempt_id = Column(Integer, ForeignKey("exam_attempts.id", ondelete="CASCADE"), nullable=False, index=True)
    kind       = Column(String, nullable=False, index=True)
    data       = Column(JSONB, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=True)


class KelishMark(Base):
    """ONE answer on the «Kelish ro'yxati» (the T11 staff list, from 2026-09-28):
    is this worker coming on this shift-day — `yes` or `no`.

    A row exists only once somebody tapped. An unmarked worker has NO row, so
    «not filled yet» is the absence of a record, never a third status every
    reader would have to spell out.

    Keyed by (cell, day, worker_key). The Verifix file carries no employee id,
    so the key is the folded NAME (`services/kelish.worker_key`) — the file's
    spelling of a person is stable from day to day, and a hand-added name folds
    by the same rule.

    `set_by_key` is the PROFILE that set the mark (identity.profile_key) and
    `set_by_name` its snapshot: the list says who marked a worker whenever that
    was not the cell's own leader — a brigadir filling in for them.
    """
    __tablename__ = "kelish_marks"
    __table_args__ = (UniqueConstraint("cell_id", "day", "worker_key", name="uq_kelish_mark"),)

    id          = Column(Integer, primary_key=True, autoincrement=True)
    cell_id     = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), nullable=False, index=True)
    day         = Column(Date, nullable=False, index=True)
    worker_key  = Column(String, nullable=False)
    worker_name = Column(String, nullable=False)
    status      = Column(String, nullable=False)          # "yes" | "no"
    set_by_key  = Column(String, nullable=True)
    set_by_name = Column(String, nullable=True)
    set_at      = Column(DateTime(timezone=True), server_default=func.now(), nullable=True)


class KelishRosterEvent(Base):
    """A person changing the list the Verifix file gives a cell: «+» puts a name
    on it, «−» takes one off — each until the other undoes it.

    The file decides who is on a cell's list; these rows are the only way a
    person overrides it. They are APPEND-ONLY, so a past day's list can always
    be rebuilt exactly as it stood: the state of (cell, worker) on day D is the
    LAST event whose `effective_from` ≤ D, and no event at all means «as the
    file says». Every event is stamped with the cell's CURRENT shift-day, so
    nothing done today can reach a day that has already passed.
    """
    __tablename__ = "kelish_roster_events"

    id             = Column(Integer, primary_key=True, autoincrement=True)
    cell_id        = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), nullable=False, index=True)
    worker_key     = Column(String, nullable=False, index=True)
    worker_name    = Column(String, nullable=False)
    job_title      = Column(String, nullable=True)
    action         = Column(String, nullable=False)       # "add" | "remove"
    effective_from = Column(Date, nullable=False)
    by_key         = Column(String, nullable=True)
    by_name        = Column(String, nullable=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now())


class KelishPlacement(Base):
    """Who Verifix has on a cell NOW, dated (from 2026-11-21) — what «Ish
    grafigi» lists from `kelish.CURRENT_FROM` instead of the last 30 days'
    file (the operator, 2026-11-21).

    Kept by `kelish.track_placements` on every Verifix directory read: one row
    per stint of an employee in an org unit carrying a code. `since` is the
    cell's shift-day the employee was first seen there — they are listed from
    the NEXT day («joined today → from tomorrow»); `until` is the cell's
    shift-day they were first seen gone, and they stay listed THROUGH it, so a
    move is never two lists on one day nor none. The first pass ever is the
    plant as it stood, so its rows are dated `SINCE_ALWAYS` / `SEEDED_AT`.
    `opened_at` / `closed_at` let task #11's check rebuild a list as it stood.
    """
    __tablename__ = "kelish_placements"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    employee_id = Column(String, nullable=False, index=True)
    code        = Column(String, nullable=False)          # cell_lookup.norm_code
    name        = Column(String, nullable=False)
    job         = Column(String, nullable=True)
    since       = Column(Date, nullable=False)
    until       = Column(Date, nullable=True, index=True)
    opened_at   = Column(DateTime(timezone=True), nullable=False)
    closed_at   = Column(DateTime(timezone=True), nullable=True)


class KelishCellKind(Base):
    """Which list a cell's staff list is JUDGED on by checklist task #11's
    automatic check (`leader_auto`, check `staff_list`, from 2026-10-05):
    «today» (the shift-day being checked) or «tomorrow» (the one after).

    Only an ADMIN's row counts (`src` "manual", set on «Ish grafigi»): the cell
    is judged on that list alone. No such row = either list passes (the
    operator, 2026-10-17). Rows with `src` "auto" are the check's own guess from
    a cell's first check day (5—7 Oct 2026: tomorrow's list filled → «tomorrow»,
    only today's → «today»); they guessed wrong for many cells and are kept as
    history, read by nothing (`kelish.load_kinds`), and nothing writes one now.
    """
    __tablename__ = "kelish_cell_kinds"

    cell_id    = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), primary_key=True)
    kind       = Column(String(10), nullable=False)          # "today" | "tomorrow"
    decided_on = Column(Date, nullable=True)                 # the check day it was fixed on
    src        = Column(String(10), nullable=False, default="auto")   # auto | manual
    by_key     = Column(String, nullable=True)
    by_name    = Column(String, nullable=True)
    set_at     = Column(DateTime(timezone=True), server_default=func.now())


class LiveStaffEvent(Base):
    """RETIRED 2026-10-04 — read and written by nothing since the lab page took
    /staff's documents (`LiveDocument`, `LiveDeletion`, `LivePlacement`). The
    table and its test rows are left in place; dropping them is a decision of
    its own.

    A change made on the LAB copy of «Verifix to'g'irlash» (`/staff-live`,
    admin-only, from 2026-10-01): a worker moved to another unit, their role
    changed, or their cell changed — from a stated wall-clock moment of one
    shift-day. NOTHING on the platform reads this table except that page: real
    attendance, documents and the загрузка are untouched.

    It is the live flow the operator agreed (memory: verifix-api-integration,
    decisions 4 and 6) tried out before it is built for real: a change counts
    from `at` — the time the brigadir states — never from its approval; a
    `pending` one is shown and holds the unit's day close; a move is approved
    with the receiving CELL, so nobody arrives cell-less.

    `employee_id` is Verifix's — the API carries one, unlike the Excel file.
    `kind`: move | role | cell. `status`: pending | approved | rejected.
    """
    __tablename__ = "live_staff_events"

    id              = Column(Integer, primary_key=True, autoincrement=True)
    day             = Column(Date, nullable=False, index=True)       # the shift-day
    employee_id     = Column(String, nullable=False, index=True)
    worker_name     = Column(String, nullable=True)                  # snapshot
    kind            = Column(String, nullable=False)
    at              = Column(DateTime, nullable=False)               # Tashkent wall clock
    from_manager_id = Column(Integer, nullable=True, index=True)
    to_manager_id   = Column(Integer, nullable=True, index=True)
    from_cell       = Column(String, nullable=True)                  # verifix code
    to_cell         = Column(String, nullable=True)
    from_role       = Column(String, nullable=True)
    to_role         = Column(String, nullable=True)
    note            = Column(String, nullable=True)
    status          = Column(String, nullable=False, default="pending")
    created_by_name = Column(String, nullable=True)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    decided_by_name = Column(String, nullable=True)
    decided_at      = Column(DateTime(timezone=True), nullable=True)


class LiveDayClose(Base):
    """A unit's day closed BY HAND on the live page (`/staff-live`) — the only way
    a day closes there (from 2026-10-04 nothing closes one by itself; the
    brigadir is TOLD instead, `LiveAllLeftNotice`). The real day-close ladder
    (`/staff`, `DayApproval`) knows nothing about this table yet."""
    __tablename__ = "live_day_closes"
    __table_args__ = (UniqueConstraint("manager_id", "day", name="uq_live_day_close"),)

    id             = Column(Integer, primary_key=True, autoincrement=True)
    manager_id     = Column(Integer, nullable=False, index=True)
    day            = Column(Date, nullable=False)
    closed_by_name = Column(String, nullable=True)
    closed_at      = Column(DateTime(timezone=True), server_default=func.now())


class LiveVerifixRead(Base):
    """The LAST read of Verifix behind `/staff-live`, kept in the database
    (from 2026-10-04) so the page opens on it at once and every app copy reads
    the same answer. A job reads Verifix every minute
    (`verifix_live.run_pass`); the page's «Yangilash» reads one unit now.

    `key`: "dir" — the directory (divisions · jobs · working employees), or
    "day:YYYY-MM-DD" — one shift-day of every workload cell's people: per
    employee the report row and the marks, each with the time it was read
    (`data.emps[eid].at`), so an older read never overwrites a newer one.
    Nothing but that page reads it."""
    __tablename__ = "live_verifix_reads"

    key        = Column(String, primary_key=True)
    data       = Column(JSONB, nullable=False, default=dict)
    read_at    = Column(DateTime(timezone=True), nullable=True)   # last successful whole read
    ms         = Column(Integer, nullable=True)                    # how long it took
    error      = Column(String, nullable=True)                     # the last failed read, if newer
    error_at   = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class LiveAllLeftNotice(Base):
    """«Everybody who came has left» — told ONCE per (unit, shift-day) to the
    unit's brigadir by the `/staff-live` job (from 2026-10-04, the operator:
    the day is never closed by itself, the brigadir is told when to close it).
    The row is written before the message goes, so two passes can never send
    it twice."""
    __tablename__ = "live_all_left_notices"
    __table_args__ = (UniqueConstraint("manager_id", "day", name="uq_live_all_left"),)

    id         = Column(Integer, primary_key=True, autoincrement=True)
    manager_id = Column(Integer, nullable=False, index=True)
    day        = Column(Date, nullable=False)
    came       = Column(Integer, nullable=True)
    missing    = Column(Integer, nullable=True)                    # no check-out
    pending    = Column(Integer, nullable=True)                    # changes awaiting approval
    last_out   = Column(DateTime, nullable=True)                   # Tashkent wall clock
    sent_at    = Column(DateTime(timezone=True), server_default=func.now())


class LiveDocument(Base):
    """A document filed on «Verifix to'g'irlash · Jonli» (`/staff-live`) — the
    twin of `HrDocument` over the LIVE Verifix source (from 2026-10-04, the
    operator: «structure this page just like Verifix edit … the only difference
    should be the source»). Built to replace the real one: the page, its
    Telegram approval cards and the bell queue read it, the загрузка does not
    yet, and the shapes are `HrDocument`'s so the switch is a change of table,
    not of rule.

    `doc_type`: people_exchange | role_change. `status`: draft | approved |
    rejected — HrDocument's three. `day` is the SENDING unit's shift-day.
    The payload names workers by Verifix `employee_id` (the API carries one,
    the Excel never did) with `worker_name` as a snapshot; an exchange carries
    `target_type` (supervisor | task), `target_manager_id` / `task_name`,
    `transfer_time` and `return_time` ("HH:MM" on the shift-day) exactly as
    HrDocument's does. Nothing is APPLIED: an approved document is read on
    every request (`services/live_staff`), so the live day re-derives itself
    each minute — that is what lets a moved worker's name follow the bigger
    side while the shift is still running."""
    __tablename__ = "live_documents"

    id                      = Column(Integer, primary_key=True, autoincrement=True)
    doc_type                = Column(String, nullable=False)
    manager_id              = Column(Integer, nullable=False, index=True)
    supervisor_name         = Column(String, nullable=True)
    day                     = Column(Date, nullable=False, index=True)
    payload                 = Column(JSONB, nullable=False, default=dict)
    status                  = Column(String, nullable=False, default="draft")
    created_by_telegram_id  = Column(BigInteger, nullable=True)
    created_by_name         = Column(String, nullable=True)
    created_by_role         = Column(String, nullable=True)
    approved_by_telegram_id = Column(BigInteger, nullable=True)
    approved_by_name        = Column(String, nullable=True)
    approved_at             = Column(DateTime(timezone=True), nullable=True)
    created_at              = Column(DateTime(timezone=True), server_default=func.now())
    updated_at              = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class LiveDocumentHistory(Base):
    """`HrDocumentHistory`'s twin for `live_documents` — created · edited ·
    approved · cancelled · rejected, with who and when."""
    __tablename__ = "live_document_history"

    id                = Column(Integer, primary_key=True, autoincrement=True)
    document_id       = Column(Integer, nullable=False, index=True)
    action            = Column(String, nullable=False)
    actor_telegram_id = Column(BigInteger, nullable=True)
    actor_name        = Column(String, nullable=True)
    detail            = Column(JSONB, nullable=True)
    created_at        = Column(DateTime(timezone=True), server_default=func.now())


class LiveDeletion(Base):
    """A worker taken OFF a unit's live day — the twin of a deletion
    `EditRequest` (`changes._action = "delete"`) on the live page. A brigadir
    files `pending` rows in a batch; an admin / shift-manager approves or
    rejects them; an admin's own deletion is written `approved` at once.
    `undone` restores the worker. Keyed by Verifix `employee_id` for one
    (unit, shift-day): an approved row hides the worker — named or nameless
    hours — from that unit's day and from no other."""
    __tablename__ = "live_deletions"

    id                       = Column(Integer, primary_key=True, autoincrement=True)
    batch_id                 = Column(String, nullable=True, index=True)
    manager_id               = Column(Integer, nullable=False, index=True)
    day                      = Column(Date, nullable=False, index=True)
    employee_id              = Column(String, nullable=False)
    worker_name              = Column(String, nullable=True)
    original                 = Column(JSONB, nullable=True)
    status                   = Column(String, nullable=False, default="pending")
    supervisor_telegram_id   = Column(BigInteger, nullable=True)
    supervisor_name          = Column(String, nullable=True)
    initiated_by             = Column(String, nullable=True)          # "admin" for a direct deletion
    processed_by_telegram_id = Column(BigInteger, nullable=True)
    processed_by_name        = Column(String, nullable=True)
    processed_at             = Column(DateTime(timezone=True), nullable=True)
    created_at               = Column(DateTime(timezone=True), server_default=func.now())


class LivePlacement(Base):
    """Which cell a worker stood in on a unit's live day, when the Verifix org
    unit does not say it — an exchange arrival (who comes cell-less, the /staff
    rule) or a worker the brigadir moved — and a split across two of the unit's
    cells at a clock time. The twin of `attendance.verifix_code` + the split
    halves on /staff's «Yacheykalar» tab, one row per (unit, day, worker)."""
    __tablename__ = "live_placements"
    __table_args__ = (UniqueConstraint("manager_id", "day", "employee_id", name="uq_live_placement"),)

    id           = Column(Integer, primary_key=True, autoincrement=True)
    manager_id   = Column(Integer, nullable=False, index=True)
    day          = Column(Date, nullable=False)
    employee_id  = Column(String, nullable=False)
    verifix_code = Column(String, nullable=False)                     # the cell (the FIRST half's when split)
    second_code  = Column(String, nullable=True)                      # the cell the second half moved to
    split_at     = Column(String, nullable=True)                      # "HH:MM"
    updated_by   = Column(String, nullable=True)
    updated_at   = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class LiveClockFix(Base):
    """A brigadir's answer, at the day's close, for a worker Verifix shows with
    NO check-out (the operator, 2026-10-06, ruling 6: «hold the close and name
    them»): the exit time they set, or that the worker did not count as having
    come. One per (shift-day, worker) — a check-out is a fact about the PERSON,
    whichever unit their name ends on. Read on every request
    (`live_staff.person`), so a later Verifix check-out does not override it
    and deleting the row puts Verifix's answer back."""
    __tablename__ = "live_clock_fixes"
    __table_args__ = (UniqueConstraint("day", "employee_id", name="uq_live_clock_fix"),)

    id          = Column(Integer, primary_key=True, autoincrement=True)
    manager_id  = Column(Integer, nullable=False, index=True)          # the unit that answered
    day         = Column(Date, nullable=False, index=True)
    employee_id = Column(String, nullable=False)
    worker_name = Column(String, nullable=True)
    action      = Column(String, nullable=False)                       # "exit" | "absent"
    out_time    = Column(String, nullable=True)                        # "HH:MM" (exit only)
    created_by  = Column(String, nullable=True)
    created_tg  = Column(BigInteger, nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


class LiveProjection(Base):
    """The copy of a closed LIVE unit-day into `attendance` (services/
    live_projection, from 2026-10-06): what was written, so a re-copy writes
    only when something moved, and the two facts the copy itself cannot keep —
    the rows the exchanged workers would have had on their OWN unit (what
    `/workers` reads, `exchange_rewind`) and every worker the read filed under
    the unit's cells (the «Ish grafigi» list, `kelish`). Deleted with the copy
    on a reopen."""
    __tablename__ = "live_projections"
    __table_args__ = (UniqueConstraint("manager_id", "day", name="uq_live_projection"),)

    id          = Column(Integer, primary_key=True, autoincrement=True)
    manager_id  = Column(Integer, nullable=False, index=True)
    day         = Column(Date, nullable=False, index=True)
    digest      = Column(String, nullable=False)
    rows        = Column(Integer, nullable=False, default=0)
    original    = Column(JSONB, nullable=False, default=list)          # rewind rows (/workers)
    roster      = Column(JSONB, nullable=False, default=list)          # [[name, cell code], …]
    copied_at   = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class LiveDayNotice(Base):
    """A once-per-(kind, unit, shift-day) notice of the live «Verifix
    to'g'irlash» — «your list is live» at the day's first clock-in, the
    reminder at the next shift's opening, the admins' per-shift line (unit 0).
    Written BEFORE the message goes, so two passes can never send it twice."""
    __tablename__ = "live_day_notices"
    __table_args__ = (UniqueConstraint("kind", "manager_id", "day", name="uq_live_day_notice"),)

    id         = Column(Integer, primary_key=True, autoincrement=True)
    kind       = Column(String, nullable=False)        # "first_in" | "still_open" | "shift_summary:<shift>"
    manager_id = Column(Integer, nullable=False)
    day        = Column(Date, nullable=False)
    sent_at    = Column(DateTime(timezone=True), server_default=func.now())


class VerifixProbe(Base):
    """What one Verifix API method answered the last time the «Verifix (test)»
    section asked it (`services/verifix_explore.py`) — one row per method,
    overwritten on every probe. A cache of Verifix's answer, not a record of
    anything on the platform: counts, field NAMES and the error text only,
    never a row of data, so nothing personal lands here (or in a backup)."""
    __tablename__ = "verifix_probes"

    method    = Column(String, primary_key=True)          # the API path
    status    = Column(String, nullable=False)            # ok · empty · forbidden · missing · bad_request · error · needs_input
    rows      = Column(Integer, nullable=True)            # rows on the first page
    more      = Column(Boolean, nullable=False, default=False)
    fields    = Column(JSONB, nullable=True)              # field names, one level deep
    ms        = Column(Integer, nullable=True)
    http      = Column(Integer, nullable=True)
    error     = Column(Text, nullable=True)
    probed_by = Column(String, nullable=True)
    probed_at = Column(DateTime(timezone=True), server_default=func.now())


# ── «Kadrlar qo'nimsizligi» — the leaders' turnover KPI (/turnover) ──────────
# From 2026-10-04 (the operator: "ignore the past — from October HR calculates
# the KPIs on the IMS"): HR's «Текучесть» = people who LEFT a cell in a month ÷
# people WORKING there on the month's last day × 12, scored 1–5 per leader.
# Verifix keeps only where a person works TODAY, so the platform keeps the
# history itself: a nightly copy of the directory, every dismissal it has seen,
# and each month's end-of-month list frozen once. `services/turnover.py` is THE
# rule; `services/turnover_sync.py` fills these tables. Nothing here stores a
# phone, a birthday, a passport, a PINFL or pay — names, dates, unit, job only.

class TurnoverPerson(Base):
    """The Verifix directory as the last complete read gave it — one row per
    employee (their latest employment). Replaced whole by every read; what
    the current month counts as «working now»."""
    __tablename__ = "turnover_people"

    employee_id = Column(String, primary_key=True)
    staff_id    = Column(String, nullable=True)      # the employment cycle
    name        = Column(String, nullable=False)
    status      = Column(String(2), nullable=True)   # W working · D dismissed · U hired for a future date
    hired       = Column(Date, nullable=True)
    dismissed   = Column(Date, nullable=True)
    unit_id     = Column(String, nullable=True)      # Verifix org unit («отдел»)
    unit_name   = Column(String, nullable=True)
    code        = Column(String, nullable=True, index=True)   # the unit's cell code as Verifix gives it
    job         = Column(String, nullable=True)


class TurnoverLeaver(Base):
    """One ended employment, as soon as a read sees it — kept even when the
    person is re-hired later (Verifix's directory then forgets the earlier
    dismissal). Keyed by the employment cycle (`s<staff_id>`), so a dismissal
    that is UNDONE in Verifix (same cycle working again) is marked cancelled
    rather than counted."""
    __tablename__ = "turnover_leavers"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    key          = Column(String, nullable=False, unique=True)
    employee_id  = Column(String, nullable=False, index=True)
    staff_id     = Column(String, nullable=True)
    name         = Column(String, nullable=False)
    hired        = Column(Date, nullable=True)
    dismissed    = Column(Date, nullable=False, index=True)
    unit_id      = Column(String, nullable=True)
    unit_name    = Column(String, nullable=True)
    code         = Column(String, nullable=True)
    job          = Column(String, nullable=True)
    reason       = Column(String, nullable=True)     # from Verifix's dismissal journal, when it answers
    note         = Column(Text, nullable=True)
    first_seen   = Column(DateTime(timezone=True), server_default=func.now())
    last_seen    = Column(DateTime(timezone=True), server_default=func.now())
    cancelled_at = Column(DateTime(timezone=True), nullable=True)


class TurnoverMonth(Base):
    """A month whose end-of-month list has been taken and/or that is closed.
    `cell_map` freezes who led and owned each cell at the month's end, so a
    later reassignment on /cells never moves a closed month."""
    __tablename__ = "turnover_months"

    month         = Column(Date, primary_key=True)          # the month's first day
    roster_at     = Column(DateTime(timezone=True), nullable=True)
    roster_source = Column(String(10), nullable=True)       # "read" | "approx" | "past"
    cell_map      = Column(JSONB, nullable=True)
    status        = Column(String(10), nullable=False, default="captured")   # captured | closed
    closed_at     = Column(DateTime(timezone=True), nullable=True)
    closed_by     = Column(String, nullable=True)
    rule          = Column(JSONB, nullable=True)            # the rule a closed month was scored by
    reopened_at   = Column(DateTime(timezone=True), nullable=True)
    reopened_by   = Column(String, nullable=True)


class ForeignMonth(Base):
    """A CLOSED month's foreign-object complaints as the Quality register held
    them when it was frozen (`foreign_objects.freeze`, 2026-11-17) — a code
    typed or changed in the sheet later never moves a closed month."""
    __tablename__ = "foreign_months"

    month     = Column(Date, primary_key=True)                  # the month's first day
    frozen_at = Column(DateTime(timezone=True), nullable=False)
    sync      = Column(JSONB, nullable=True)                    # the register's last pull, then
    rows      = Column(JSONB, nullable=False)                   # complaints_of(), as it answered


class TurnoverMonthPerson(Base):
    """A closed or captured month's people: `roster` = working on the last day
    (taken by the read at the month's end), `leaver` = left in the month
    (written when the month closes). Every figure of such a month is derived
    from these rows, so each one can be listed name by name."""
    __tablename__ = "turnover_month_people"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    month       = Column(Date, nullable=False, index=True)
    kind        = Column(String(8), nullable=False)          # roster | leaver
    employee_id = Column(String, nullable=False)
    staff_id    = Column(String, nullable=True)
    name        = Column(String, nullable=False)
    code        = Column(String, nullable=True)
    unit_name   = Column(String, nullable=True)
    job         = Column(String, nullable=True)
    hired       = Column(Date, nullable=True)
    dismissed   = Column(Date, nullable=True)
    reason      = Column(String, nullable=True)
    note        = Column(Text, nullable=True)
    # A past month's leaver Verifix's directory no longer shows as dismissed
    # (re-hired since): found in the dismissal journal, placed by TODAY's unit.
    approx      = Column(Boolean, nullable=True)

    __table_args__ = (Index("ix_turnover_month_people_mk", "month", "kind"),)


class TurnoverRead(Base):
    """One read of Verifix's directory for the turnover KPI — when, why, how
    many people, and what failed. The page names the last one."""
    __tablename__ = "turnover_reads"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    started_at  = Column(DateTime(timezone=True), server_default=func.now())
    finished_at = Column(DateTime(timezone=True), nullable=True)
    trigger     = Column(String, nullable=True)       # night · boot · admin:<name>
    ok          = Column(Boolean, nullable=True)
    error       = Column(Text, nullable=True)
    employees   = Column(Integer, nullable=True)
    in_cells    = Column(Integer, nullable=True)
    leavers     = Column(Integer, nullable=True)      # ended employments seen from START on
    reasons     = Column(String(12), nullable=True)   # ok · closed · error
    captured    = Column(String, nullable=True)       # months whose list this read took



# ── «Toifaga muvofiqlik» — the leaders' category-compliance KPI ───────────────
# The 4th of HR's five leader KPIs («Соответствие категории», weight 0.2):
# per cell, the share of workers whose Verifix CATEGORY («разряд») is the one
# HR's grade ladder («тарифная сетка») prescribes for their job and tenure.
# Verifix's directory carries no category and no history, so the platform keeps
# the three HR journals that do — every hiring (the category a person starts
# on), every transfer (the cell and job they moved to) and every rank change —
# as one dated event table, replaced whole by each read (nightly, after boot,
# the admin's button). `services/category_compliance.py` is THE rule;
# `services/category_sync.py` fills these tables. Names, dates, unit, job and
# category only — no phone, birthday, passport, PINFL or pay.

class CategoryEvent(Base):
    """One line of an HR journal, dated: a hiring, a transfer or a rank
    change, with the category it names (`rank_*`), the job and the unit it
    put the person in (a hiring / transfer). Placement and category on a day
    are the last events dated on or before it."""
    __tablename__ = "category_events"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    employee_id = Column(String, nullable=False)
    staff_id    = Column(String, nullable=True)      # the employment cycle
    kind        = Column(String(8), nullable=False)  # hire | transfer | rank
    date        = Column(Date, nullable=False)       # hiring_date · transfer_begin · change_date
    date_end    = Column(Date, nullable=True)        # a temporary transfer's end
    journal_id  = Column(String, nullable=True)
    page_id     = Column(String, nullable=True)
    rank_id     = Column(String, nullable=True)
    rank_name   = Column(String, nullable=True)      # the category as Verifix names it
    job_id      = Column(String, nullable=True)
    job_name    = Column(String, nullable=True)
    unit_id     = Column(String, nullable=True)      # the org unit («отдел») the line names
    unit_name   = Column(String, nullable=True)
    code        = Column(String, nullable=True)      # that unit's cell code; None = not a cell

    __table_args__ = (Index("ix_category_events_emp_date", "employee_id", "date"),)


class CategoryRead(Base):
    """One read of the three journals and the rank dictionary — when, why,
    how much, what failed. The page names the last one."""
    __tablename__ = "category_reads"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    started_at  = Column(DateTime(timezone=True), server_default=func.now())
    finished_at = Column(DateTime(timezone=True), nullable=True)
    trigger     = Column(String, nullable=True)       # night · boot · admin:<name>
    ok          = Column(Boolean, nullable=True)
    error       = Column(Text, nullable=True)
    journals    = Column(Integer, nullable=True)      # posted journals read, all three kinds
    skipped     = Column(Integer, nullable=True)      # unposted journals left out
    events      = Column(Integer, nullable=True)      # lines stored
    employees   = Column(Integer, nullable=True)      # distinct people the lines name
    sources     = Column(JSONB, nullable=True)        # {hire: "pro"|"start"|"closed", transfer: …, rank: …}
    ranks       = Column(JSONB, nullable=True)        # rank_id → name (Verifix's category dictionary)

class CategoryHrMonth(Base):
    """HR's own monthly «Соответствие» for «Liderlar KPI» (services/category_hr.py,
    2026-12-02): one row per month, uploaded by an admin from HR's workbook on
    the Muvofiqlik tab — the cells' figures and every worker behind them.
    Replaced whole by a re-upload. It lives here and never in git (the
    operator's call: workers' medical-check status stays out of the repo)."""
    __tablename__ = "category_hr_months"

    month     = Column(String(7), primary_key=True)          # YYYY-MM
    file      = Column(String, nullable=True)                # the uploaded file's name
    loaded_at = Column(DateTime(timezone=True), server_default=func.now())
    loaded_by = Column(String, nullable=True)
    data      = Column(JSONB, nullable=False)                # {cells: [...], people: [...]}


# ── «Yordamchi» — the AI assistant (services/assistant.py) ────────────────────
# A chat that answers questions about the platform and does the user's work
# THROUGH THE USER'S OWN SESSION: every read and every change it makes is an
# ordinary request to an ordinary endpoint, carrying the user's own token, so
# it can never reach further than the person typing. Four tables, all owned
# by the acting PROFILE (`owner_key`, identity.profile_key) — and, in a tab an
# admin opened AS somebody else, also by that admin (`opened_by`), so a test
# chat never lands in the real person's history.

class AssistantThread(Base):
    """One conversation. Its title is the first question, cut short."""
    __tablename__ = "assistant_threads"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    owner_key  = Column(String, nullable=False, index=True)
    # The admin's Telegram id when the session was opened «as» this profile
    # («Shu profil sifatida ochish»); NULL for the person's own session.
    opened_by  = Column(String, nullable=True, index=True)
    title      = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now())


class AssistantMessage(Base):
    """What the chat SHOWS: a user's message, or the assistant's reply.

    An assistant message is a live object while its run works — `data` carries
    the steps it has taken, a plan waiting for Confirm, page links and files —
    so a poll reads one row per reply and never reassembles anything.
    """
    __tablename__ = "assistant_messages"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    thread_id  = Column(Integer, ForeignKey("assistant_threads.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    run_id     = Column(Integer, nullable=True)
    role       = Column(String, nullable=False)          # user | assistant
    text       = Column(Text, nullable=True)
    data       = Column(JSONB, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now())


class AssistantRun(Base):
    """The engine's state for ONE reply: the Gemini transcript of this turn
    (model parts kept verbatim — function calls carry thought signatures the
    model demands back), a plan waiting on the user, and what it cost."""
    __tablename__ = "assistant_runs"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    thread_id    = Column(Integer, ForeignKey("assistant_threads.id", ondelete="CASCADE"),
                          nullable=False, index=True)
    message_id   = Column(Integer, nullable=True)        # the assistant message it writes
    owner_key    = Column(String, nullable=False, index=True)
    # running | awaiting_confirm | executing | done | error | cancelled | interrupted
    status       = Column(String, nullable=False, default="running", index=True)
    contents     = Column(JSONB, nullable=True)
    plan         = Column(JSONB, nullable=True)
    context      = Column(JSONB, nullable=True)
    usage        = Column(JSONB, nullable=True)
    model        = Column(String, nullable=True)
    error        = Column(Text, nullable=True)
    cancel_asked = Column(Boolean, nullable=False, default=False)
    heartbeat_at = Column(DateTime(timezone=True), server_default=func.now())
    # The task driving it (a uuid): every write it makes checks this, so after
    # a deploy hands the run on, the old process can no longer write to it.
    lease        = Column(String(36), nullable=True)
    created_at   = Column(DateTime(timezone=True), server_default=func.now())
    finished_at  = Column(DateTime(timezone=True), nullable=True)


class AssistantFile(Base):
    """A file in a chat: one the user ATTACHED (`upload`) or one the assistant
    MADE or fetched for them (`export`). Bytes in the database, not on disk:
    both blue-green copies read the same rows. Owner-only, always."""
    __tablename__ = "assistant_files"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    owner_key  = Column(String, nullable=False, index=True)
    opened_by  = Column(String, nullable=True)
    thread_id  = Column(Integer, ForeignKey("assistant_threads.id", ondelete="CASCADE"),
                        nullable=True, index=True)
    kind       = Column(String, nullable=False)          # upload | export
    name       = Column(String, nullable=False)
    mime       = Column(String, nullable=False)
    size       = Column(Integer, nullable=False)
    data       = Column(LargeBinary, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


# ── Verifix live sync (2026-10-12) ────────────────────────────────────────────

class CellLinkEvent(Base):
    """A DATED change of one of a cell's links — its brigadir (`manager_id`),
    its «Boshqaruvchi» (`leader_id`) or its «Egasi» (`owner_id`). APPEND-ONLY,
    so a past day reads the links it had (`services/cell_links.py` is THE
    reader): the value on day D is the latest event with `effective_from` ≤ D;
    a day before every event reads the first event's `prev`. The `cells`
    columns stay the CURRENT mirror — an event lands on them at
    `effective_at` (a brigadir change: the unit's next shift opening; a
    leader's link: at once, from the day it is made), by `cell_links.apply_due`.

    `src`: "verifix" (the sync), "manual" (a person on /cells), "grandfather"
    (the first build's mark that a manager differing from the Verifix seat was
    a person's choice — value == prev, so it moves nothing)."""
    __tablename__ = "cell_link_events"

    id             = Column(Integer, primary_key=True, autoincrement=True)
    cell_id        = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), nullable=False, index=True)
    field          = Column(String(16), nullable=False)          # manager_id | leader_id | owner_id
    value          = Column(Integer, nullable=True)
    prev           = Column(Integer, nullable=True)
    effective_from = Column(Date, nullable=False)
    effective_at   = Column(DateTime(timezone=True), nullable=False)
    applied_at     = Column(DateTime(timezone=True), nullable=True)
    src            = Column(String(16), nullable=False)
    by_name        = Column(String, nullable=True)
    vfx            = Column(JSONB, nullable=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("ix_cell_link_events_field", "field", "cell_id", "effective_from", "id"),
    )


class CellArchiveSpan(Base):
    """A run of days a cell did NOT exist (`services/cell_archive.py`): from
    `from_day` (the day after its archive day) up to, not including, `to_day`
    (the day a restore took effect; NULL = still archived). A restore closes
    the span instead of clearing it, so the archived days stay archived."""
    __tablename__ = "cell_archive_spans"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    cell_id     = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), nullable=False, index=True)
    from_day    = Column(Date, nullable=False)
    to_day      = Column(Date, nullable=True)
    src         = Column(String(16), nullable=True)               # manual | verifix | seed
    by_name     = Column(String, nullable=True)
    restored_by = Column(String, nullable=True)
    restored_src = Column(String(16), nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    restored_at = Column(DateTime(timezone=True), nullable=True)


class VerifixTie(Base):
    """A row of ours tied to its Verifix record BY HAND (the operator naming the
    pair on «Verifix sinxron»), the old PINS as rows. A hand tie wins over every
    matching rule. `kind`: cell (our id = cells.id, vfx id = division id) |
    leader / profile (role_profiles.id, employee id) | unit (managers.id,
    employee id)."""
    __tablename__ = "verifix_ties"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    kind       = Column(String(16), nullable=False)
    our_id     = Column(Integer, nullable=False)
    vfx_id     = Column(String(32), nullable=False)
    how        = Column(String(32), nullable=True)
    by_name    = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("kind", "our_id", name="uq_verifix_tie_row"),)


class VerifixSyncItem(Base):
    """Something Verifix changed that does NOT follow by itself — a suggestion
    an admin approves or dismisses on «Verifix sinxron» (and in the bell's
    «Sizdan kutilmoqda»). One OPEN item per (kind, key). A dismissal remembers
    the fact it dismissed (`value_hash`) and the item does not come back until
    Verifix says something else."""
    __tablename__ = "verifix_sync_items"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    kind        = Column(String(32), nullable=False)
    key         = Column(String(160), nullable=False)
    payload     = Column(JSONB, nullable=True)
    value_hash  = Column(String(64), nullable=True)
    status      = Column(String(16), nullable=False, default="open", server_default="open")
    first_seen  = Column(DateTime(timezone=True), server_default=func.now())
    last_seen   = Column(DateTime(timezone=True), server_default=func.now())
    decided_at  = Column(DateTime(timezone=True), nullable=True)
    decided_by  = Column(String, nullable=True)
    note        = Column(String, nullable=True)

    __table_args__ = (
        Index("ix_verifix_sync_items_kind_key", "kind", "key"),
        Index("ix_verifix_sync_items_status", "status"),
    )


class VerifixSyncRun(Base):
    """One pass of the sync (or one tie run): what it read, what it wrote,
    what it refused and why. Read by «Verifix sinxron»'s log."""
    __tablename__ = "verifix_sync_runs"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    kind        = Column(String(16), nullable=False, default="pass")   # pass | tie | dry
    mode        = Column(String(16), nullable=True)                    # off | report | on
    started_at  = Column(DateTime(timezone=True), server_default=func.now())
    finished_at = Column(DateTime(timezone=True), nullable=True)
    org_at      = Column(DateTime(timezone=True), nullable=True)
    ok          = Column(Boolean, nullable=True)
    guard       = Column(String, nullable=True)
    counts      = Column(JSONB, nullable=True)
    changes     = Column(JSONB, nullable=True)
    error       = Column(Text, nullable=True)
    ms          = Column(Integer, nullable=True)



class AiKey(Base):
    """A saved AI API key (services/ai_keys.py) — any number per provider, the
    VALUE sealed (`web_auth.seal_password`, keyed off SECRET_KEY, which lives
    in .env) so a dbdump carries ciphertext. Never read back whole: the UI gets
    `hint`, the last four characters. WHICH feature runs on which key and model
    is `ai_features` (from 2026-10-19); `active` / `model` here are the
    reviewer's single-choice era and are read by nothing any more. `models`
    caches the provider's live list from the last test, so a picker offers
    what the key can actually reach."""
    __tablename__ = "ai_keys"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    provider    = Column(String, nullable=False, index=True)            # "gemini" | "claude"
    label       = Column(String, nullable=True)
    key_enc     = Column(Text, nullable=False)                          # sealed — never logged, never returned
    hint        = Column(String, nullable=True)                         # the last 4 characters
    model       = Column(String, nullable=True)                         # the model picked for THIS key
    active      = Column(Boolean, nullable=False, default=False, server_default=text("false"), index=True)
    source      = Column(String, nullable=False, default="ui", server_default="ui")   # "ui" | "legacy"
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    created_by  = Column(String, nullable=True)
    created_tg  = Column(BigInteger, nullable=True)
    tested_at   = Column(DateTime(timezone=True), nullable=True)
    test_ok     = Column(Boolean, nullable=True)
    test_note   = Column(String, nullable=True)
    models      = Column(JSONB, nullable=True)                          # [{id, label}] from the last test


class AiFeature(Base):
    """ONE platform feature that calls an AI — which saved key (`key_ref`:
    "env" = backend/.env's GEMINI_API_KEY, else an `ai_keys.id`; NULL = the
    feature is switched off) and which model it runs on, picked on the admin
    «AI kalitlari» tab (services/ai_features.py). The rest is what the tab
    shows about it: the last call, the last error in its own words, the
    alert DM that is open, and the check that ran when the pair was saved."""
    __tablename__ = "ai_features"

    feature         = Column(String, primary_key=True)    # review · assistant · voice · deck_ojidaniya · deck_concerns
    key_ref         = Column(String, nullable=True)
    model           = Column(String, nullable=True)
    updated_at      = Column(DateTime(timezone=True), nullable=True)
    updated_by      = Column(String, nullable=True)
    updated_tg      = Column(BigInteger, nullable=True)
    check_at        = Column(DateTime(timezone=True), nullable=True)
    check_ok        = Column(Boolean, nullable=True)
    check_note      = Column(String, nullable=True)
    last_at         = Column(DateTime(timezone=True), nullable=True)
    last_ok_at      = Column(DateTime(timezone=True), nullable=True)
    last_error_at   = Column(DateTime(timezone=True), nullable=True)
    last_error      = Column(String, nullable=True)       # the kind: quota · key · credit · model · …
    last_error_text = Column(Text, nullable=True)         # the provider's own sentence
    fail_streak     = Column(Integer, nullable=False, default=0, server_default=text("0"))
    first_fail_at   = Column(DateTime(timezone=True), nullable=True)
    alert_kind      = Column(String, nullable=True)       # the kind an open alert DM named
    alert_ref       = Column(String, nullable=True)       # the key·model it named
    alert_at        = Column(DateTime(timezone=True), nullable=True)


class AiUsage(Base):
    """What each feature spent, per plant day × key × model — the «Shu oy»
    column of the «AI kalitlari» tab. Upserted by every AI call
    (`ai_features.record`); tokens IN = the prompt (cached reads included),
    OUT = the answer plus thinking, as both providers bill it."""
    __tablename__ = "ai_usage"
    __table_args__ = (UniqueConstraint("day", "feature", "key_ref", "model", name="uq_ai_usage_day"),)

    id         = Column(Integer, primary_key=True, autoincrement=True)
    day        = Column(Date, nullable=False, index=True)
    feature    = Column(String, nullable=False)
    key_ref    = Column(String, nullable=False, default="")
    provider   = Column(String, nullable=True)
    model      = Column(String, nullable=False, default="")
    calls      = Column(Integer, nullable=False, default=0)
    ok         = Column(Integer, nullable=False, default=0)
    failed     = Column(Integer, nullable=False, default=0)
    tokens_in  = Column(BigInteger, nullable=False, default=0)
    tokens_out = Column(BigInteger, nullable=False, default=0)


# ── «O'z vaqtida yetkazish» — the on-time delivery report (services/ontime.py) ──
# The logistics team's «on time report» Google sheet, read by the server: the
# stores' orders («заявки»), the factory's SAP production receipts («поставка»)
# and the shipping waves' time windows («заход»). Stored as the aggregates the
# sheet's own formula reads, replaced WHOLE by every read
# (services/ontime_sync.py), so the page computes nothing the sheet would not.

class OntimeDemand(Base):
    """What the stores ordered: Σ «Количествозаказа» per order day × material
    × wave («заход»), with the material group the order lines name."""
    __tablename__ = "ontime_demand"

    id       = Column(Integer, primary_key=True, autoincrement=True)
    day      = Column(Date, nullable=False)          # «Дата документа»
    material = Column(String, nullable=False)        # «Материал» (F00000002)
    wave     = Column(Integer, nullable=False)       # «заход» № 1 / 2 / 3
    grp      = Column(String, nullable=True)         # «Группа материалов»
    qty      = Column(Float, nullable=False, default=0)
    stores   = Column(Integer, nullable=True)        # distinct «Завод» (stores) ordering it
    lines    = Column(Integer, nullable=True)        # order lines summed

    __table_args__ = (Index("ix_ontime_demand_day", "day"),)


class OntimeReceipt(Base):
    """What production posted: Σ «Кол-вовЕИввода» per entry day × second of the
    day × material (SAP movement 101 receipts into the factory's stores)."""
    __tablename__ = "ontime_receipts"

    id       = Column(Integer, primary_key=True, autoincrement=True)
    day      = Column(Date, nullable=False)          # «Дата ввода»
    sec      = Column(Integer, nullable=False)       # «Время ввода», seconds after midnight
    material = Column(String, nullable=False)
    qty      = Column(Float, nullable=False, default=0)

    __table_args__ = (Index("ix_ontime_receipts_day", "day"),)


class OntimeMaterial(Base):
    """A material's name and group, as the sheet's rows last named them."""
    __tablename__ = "ontime_materials"

    material = Column(String, primary_key=True)
    name     = Column(String, nullable=True)
    grp      = Column(String, nullable=True)


class OntimeWindow(Base):
    """One wave's time window for one material group («заход» F:I): products
    posted between `start_s` and `end_s` count for that wave. Wave 3 runs after
    midnight, on the day AFTER the order day."""
    __tablename__ = "ontime_windows"

    id      = Column(Integer, primary_key=True, autoincrement=True)
    grp     = Column(String, nullable=False)
    wave    = Column(Integer, nullable=False)
    start_s = Column(Integer, nullable=False)
    end_s   = Column(Integer, nullable=False)
    pos     = Column(Integer, nullable=True)         # the row it was read from — the sheet's own order


class OntimeTracked(Base):
    """One row of the sheet's «свод» list (A material · C group · D wave): the
    product × wave the sheet measures. The page counts exactly these, each with
    the windows «заход» gives the group «свод» names (the sheet's E:F SUMIFS)."""
    __tablename__ = "ontime_tracked"

    id       = Column(Integer, primary_key=True, autoincrement=True)
    material = Column(String, nullable=False)
    wave     = Column(Integer, nullable=False)
    grp      = Column(String, nullable=True)
    pos      = Column(Integer, nullable=True)         # the «свод» row it was read from


class OntimeRead(Base):
    """One read of the sheet — when, why, how much, what failed. The page
    names the last one; a failed read leaves the stored data as it was."""
    __tablename__ = "ontime_reads"

    id            = Column(Integer, primary_key=True, autoincrement=True)
    started_at    = Column(DateTime(timezone=True), server_default=func.now())
    finished_at   = Column(DateTime(timezone=True), nullable=True)
    trigger       = Column(String, nullable=True)    # schedule · boot · admin:<name>
    ok            = Column(Boolean, nullable=True)
    error         = Column(Text, nullable=True)
    order_rows    = Column(Integer, nullable=True)   # «заявки» rows read
    receipt_rows  = Column(Integer, nullable=True)   # «поставка» rows read
    first_day     = Column(Date, nullable=True)
    last_day      = Column(Date, nullable=True)
    notes         = Column(JSONB, nullable=True)     # rows left out and why, duplicate windows


class BrakRecord(Base):
    """One row of the quality department's «Отчет по браку» sheet — a
    written-off product (`services/brak_sync.py` reads the sheet; docs/brak.md).
    The table is a COPY, replaced whole by every complete read, so an id does
    not outlive a read; `sheet_row` is the row it came from. Every text is as
    the form's author typed it, folded only where the page groups by it
    (`unit`, `category`, `decision`, `paid_by` — `services/brak_parse.py`).
    `cost` is the sheet's own «Реальная стоимость», NULL where the sheet has
    not priced the row. `unusual` marks a quantity 100× the product's usual
    one (`usual_qty`, the median over its records) — marked, never corrected."""
    __tablename__ = "brak_records"

    # BIGINT: every read replaces ~56 000 rows, twelve times a day — an INTEGER
    # sequence would run out within a decade. (SQLite, in the tests, only
    # autoincrements an INTEGER key.)
    id           = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    sheet_row    = Column(Integer, nullable=False)
    ext_id       = Column(String(40), nullable=True)      # the form's own «ID»
    day          = Column(Date, nullable=False, index=True)   # the day it was filed
    secs         = Column(Integer, nullable=True)         # …and the clock, seconds after midnight
    reporter     = Column(String(160), nullable=True)     # who filed it (quality inspector)
    direction    = Column(String(80), nullable=True)      # Производство · Логистика · Розница …
    branch       = Column(String(160), nullable=True)     # the shop, retail records only
    cell_code    = Column(String(40), nullable=True, index=True)   # Verifix code, in Latin
    brigadir     = Column(String(160), nullable=True, index=True)  # as the sheet names them
    product      = Column(String(300), nullable=False, index=True)
    sap_code     = Column(String(40), nullable=True)
    batch_no     = Column(String(80), nullable=True)
    batch_qty    = Column(Float, nullable=True)
    unit         = Column(String(20), nullable=True)      # «шт» · «кг» …
    price        = Column(Float, nullable=True)           # the form's price
    qty          = Column(Float, nullable=True)
    real_price   = Column(Float, nullable=True)           # «Реальные цены»
    cost         = Column(Float, nullable=True)           # «Реальная стоимость»; NULL = not priced
    made_on      = Column(Date, nullable=True)
    best_before  = Column(Date, nullable=True)
    reason       = Column(Text, nullable=True)            # the cause, in the author's words
    category     = Column(String(60), nullable=True, index=True)   # the cause picklist, folded
    guilty       = Column(Text, nullable=True)            # who it is put on — a person or «компания»
    decision     = Column(String(20), nullable=False, default="none")   # brak_parse.DECISIONS
    decision_raw = Column(String(300), nullable=True)
    paid_by      = Column(String(20), nullable=False, default="none")   # company · employee · none
    usual_qty    = Column(Float, nullable=True)
    unusual      = Column(Boolean, nullable=False, default=False)


class BrakRead(Base):
    """One read of the defect sheet — when, why, how much, what failed. The
    page names the last one; a failed read leaves the stored rows as they were."""
    __tablename__ = "brak_reads"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    started_at  = Column(DateTime(timezone=True), server_default=func.now())
    finished_at = Column(DateTime(timezone=True), nullable=True)
    trigger     = Column(String, nullable=True)      # schedule · boot · admin:<name>
    ok          = Column(Boolean, nullable=True)
    error       = Column(Text, nullable=True)
    rows        = Column("n_rows", Integer, nullable=True)   # records stored
    first_day   = Column(Date, nullable=True)
    last_day    = Column(Date, nullable=True)
    notes       = Column(JSONB, nullable=True)       # columns found, rows skipped, unusual / unpriced counts


class OpsAsk(Base):
    """One question asked of production through the report door
    (services/ops_door.py, CLAUDE.md «The report door»): a read-only SQL query
    or a GET of an existing endpoint, put to ONE person (Burkhon or Abbos) as a
    Telegram card. Nothing runs until that person taps «Ruxsat berish»; the
    answer is handed over ONCE and is never stored — only its size."""
    __tablename__ = "ops_asks"

    id            = Column(Integer, primary_key=True, autoincrement=True)
    token         = Column(String(32), nullable=False, unique=True, index=True)  # the public id; random
    verb          = Column(String(8), nullable=False)          # sql · get
    query         = Column(Text, nullable=False)               # the SQL text, or the GET path
    params        = Column(JSONB, nullable=True)               # a GET's query string
    why           = Column(Text, nullable=True)
    asker         = Column(String(80), nullable=True)          # «laptop» · «cloud» · a session note
    as_app        = Column(Boolean, nullable=False, default=False, server_default=text("false"))
    # Which database role the CARD promised: «reader» (safia_ops_reader) or
    # «app» (the app's own user — asked for, or no reader role exists). Decided
    # once, at the ask; the take runs as it and as nothing else.
    run_as        = Column(String(8), nullable=True)
    approver_tg   = Column(BigInteger, nullable=False)
    approver_name = Column(String, nullable=True)
    # pending → approved | denied | expired;  approved → running → done | failed;
    # approved → expired when nobody took it in time.
    status        = Column(String(12), nullable=False, default="pending", server_default="pending", index=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())
    expires_at    = Column(DateTime(timezone=True), nullable=False)
    decided_at    = Column(DateTime(timezone=True), nullable=True)
    taken_at      = Column(DateTime(timezone=True), nullable=True)
    done_at       = Column(DateTime(timezone=True), nullable=True)
    chat_id       = Column(BigInteger, nullable=True)          # the card
    message_id    = Column(BigInteger, nullable=True)
    result_rows   = Column(Integer, nullable=True)
    result_bytes  = Column(Integer, nullable=True)
    result_ms     = Column(Integer, nullable=True)
    truncated     = Column(String(16), nullable=True)          # rows · bytes · None
    error         = Column(Text, nullable=True)
    ip            = Column(String(64), nullable=True)


# ── «Nomzodlarni baholash» — supervisor-candidate assessments (/assessment) ──
# A panel of five judges (OKK · HR · Production · TB · Kaizen) grades one
# candidate against 20 questions drawn at random from the bank
# (services/assessment.py is THE draw rule). Nothing here scores a KPI.

class AssessmentCandidate(Base):
    """A person being assessed for the Supervisor role — one of the plant's
    CURRENT WORKERS, picked from the Verifix directory (`turnover_people`),
    never typed in (the operator, 2026-10-31). `employee_id` is the Verifix id
    and makes the candidate one row however often they are assessed; the name,
    job and unit are a snapshot of the directory at the last pick. Rows from
    before that rule carry no `employee_id`."""
    __tablename__ = "assessment_candidates"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    full_name   = Column(String, nullable=False)
    employee_id = Column(String, nullable=True, index=True)   # Verifix employee id
    job         = Column(String, nullable=True)
    unit_name   = Column(String, nullable=True)   # Verifix org unit
    cell_code   = Column(String, nullable=True)   # its cell code, when it is a cell
    note        = Column(Text, nullable=True)          # anything else that helps the panel
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    created_by  = Column(String, nullable=True)        # a name snapshot


class AssessmentQuestion(Base):
    """One question of the bank. Never deleted — an assessment keeps its own
    copy of the text (`AssessmentItem.text`), so editing or archiving a
    question here changes no assessment already drawn."""
    __tablename__ = "assessment_questions"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    department  = Column(String(16), nullable=False, index=True)   # okk · hr · production · tb · kaizen
    qtype       = Column(String(16), nullable=False)               # theory · practical
    text        = Column(Text, nullable=False)
    # The model answer the judges grade against (optional; never shown to a
    # candidate — no candidate-facing view exists).
    answer      = Column(Text, nullable=True)
    # The question and its answer in the OTHER UI languages (2026-12-08):
    # {uz | uz_cyrl | ru | en: text}. `text` / `answer` stay the original as
    # written; a reader whose language has no entry reads the original.
    text_tr     = Column(JSONB, nullable=True)
    answer_tr   = Column(JSONB, nullable=True)
    archived_at = Column(DateTime(timezone=True), nullable=True)   # NULL = in the draw
    archived_by = Column(String, nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    created_by  = Column(String, nullable=True)
    updated_at  = Column(DateTime(timezone=True), nullable=True)
    updated_by  = Column(String, nullable=True)


class Assessment(Base):
    """One sitting of one candidate: its 20 drawn questions are its items, its
    judges' scorecards are its evaluations. open → closed (by an admin, or by
    itself once all five scorecards are submitted)."""
    __tablename__ = "assessments"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    candidate_id = Column(Integer, ForeignKey("assessment_candidates.id"), nullable=False, index=True)
    held_on      = Column(Date, nullable=True)
    status       = Column(String(12), nullable=False, default="open", server_default="open", index=True)
    created_at   = Column(DateTime(timezone=True), server_default=func.now())
    created_by   = Column(String, nullable=True)
    closed_at    = Column(DateTime(timezone=True), nullable=True)
    closed_by    = Column(String, nullable=True)                 # a name, or «auto» (all five submitted)
    # «Bilet №» — the drawn set's number (2026-11-20, the operator: «xuddi
    # biletday»). Taken from `assessment_ticket_seq` at EVERY draw, so a redraw
    # is a new ticket and no number is handed out twice; NULL only for a
    # sitting an old worker opened mid-deploy (the next boot numbers it).
    ticket_no    = Column(Integer, nullable=True)
    # The position the candidate is assessed FOR (2026-12-22): leader ·
    # supervisor (`assessment.POSITIONS`). A property of the sitting, not of the
    # person — today's leader candidate may sit for supervisor next year. Every
    # sitting from before the column was the brigadir panel's: supervisor.
    position     = Column(String(16), nullable=False, default="supervisor", server_default="supervisor")
    # The exam's hour («HH:MM») and place (2026-12-23), told to the candidate
    # with the day (services/assessment_notice.py). NULL = not said.
    held_at      = Column(String(5), nullable=True)
    place        = Column(String(200), nullable=True)


class AssessmentNotice(Base):
    """One warning about a sitting (services/assessment_notice.py): `start`
    (an exam is coming), `date` (its day · hour · place, again when they
    change) or `remind` (5 days before). CLAIMED before anything is sent, so
    two workers never tell twice: `seq` is 0 for the start, the running number
    of a date message, the exam day's ordinal for a reminder."""
    __tablename__ = "assessment_notices"
    __table_args__ = (UniqueConstraint("assessment_id", "kind", "seq", name="uq_assessment_notice"),)

    id            = Column(Integer, primary_key=True, autoincrement=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id", ondelete="CASCADE"), nullable=False, index=True)
    kind          = Column(String(8), nullable=False)
    seq           = Column(Integer, nullable=False)
    stamp         = Column(String(240), nullable=True)      # «day|hour|place» a date message said
    told          = Column(String(80), nullable=False)      # the profile key told, or «abbos»
    at            = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class AssessmentItem(Base):
    """One of an assessment's 20 questions, in the order the panel reads them.
    The text, department and type are COPIED at the draw: the bank may change
    afterwards, the sitting may not."""
    __tablename__ = "assessment_items"
    __table_args__ = (UniqueConstraint("assessment_id", "position", name="uq_assessment_item_pos"),)

    id            = Column(Integer, primary_key=True, autoincrement=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id", ondelete="CASCADE"), nullable=False, index=True)
    position      = Column(Integer, nullable=False)
    question_id   = Column(Integer, ForeignKey("assessment_questions.id", ondelete="SET NULL"), nullable=True)
    department    = Column(String(16), nullable=False)
    qtype         = Column(String(16), nullable=False)
    text          = Column(Text, nullable=False)
    answer        = Column(Text, nullable=True)     # the expected answer, copied at the draw too
    text_tr       = Column(JSONB, nullable=True)    # the translations, copied at the draw too
    answer_tr     = Column(JSONB, nullable=True)


class JudgeEvaluation(Base):
    """One judge's scorecard: one department seat of one assessment. The seat
    belongs to a PROFILE (`judge_key`). One person may hold several seats of a
    sitting (2026-11-23): the first under their own key, each further one under
    «<key>#<department>», so `uq_assessment_eval_judge` holds either way.
    Submitted = final; drafts are visible to their judge only."""
    __tablename__ = "assessment_evaluations"
    __table_args__ = (
        UniqueConstraint("assessment_id", "department", name="uq_assessment_eval_seat"),
        UniqueConstraint("assessment_id", "judge_key", name="uq_assessment_eval_judge"),
    )

    id               = Column(Integer, primary_key=True, autoincrement=True)
    assessment_id    = Column(Integer, ForeignKey("assessments.id", ondelete="CASCADE"), nullable=False, index=True)
    department       = Column(String(16), nullable=False)
    judge_key        = Column(String, nullable=False)       # identity.viewer_profile_key, else «tg:<id>»
    judge_name       = Column(String, nullable=True)
    judge_tg         = Column(BigInteger, nullable=True)
    overall_feedback = Column(Text, nullable=True)          # mandatory to submit
    submitted_at     = Column(DateTime(timezone=True), nullable=True)
    created_at       = Column(DateTime(timezone=True), server_default=func.now())
    updated_at       = Column(DateTime(timezone=True), nullable=True)


class AssessmentGrade(Base):
    """A judge's verdict on one question: pass · fail (NULL = not graded yet)
    plus an optional note."""
    __tablename__ = "assessment_grades"
    __table_args__ = (UniqueConstraint("evaluation_id", "item_id", name="uq_assessment_grade"),)

    id            = Column(Integer, primary_key=True, autoincrement=True)
    evaluation_id = Column(Integer, ForeignKey("assessment_evaluations.id", ondelete="CASCADE"), nullable=False, index=True)
    item_id       = Column(Integer, ForeignKey("assessment_items.id", ondelete="CASCADE"), nullable=False)
    verdict       = Column(String(8), nullable=True)        # pass · fail
    note          = Column(Text, nullable=True)
    updated_at    = Column(DateTime(timezone=True), nullable=True)


class AssessmentMaterial(Base):
    """One file a candidate prepares from («Materiallar», 2026-11-21, the
    operator: «another table in which I can upload the materials for
    candidates to prepare»). The ARCHIVE-CHANNEL copy, like a chat's file
    (`LeaderTaskCommentFile`), streamed through
    `/api/assessment/materials/{id}/file`. The bytes never live in this
    database. `department` NULL = for every department («Umumiy»).

    A file of up to 20 MB is ONE archive document, `file_id` — the bot can
    hand it back and send it on. A bigger one is stored in pieces
    (`AssessmentMaterialPart`) and `file_id` is "" — downloaded as the pieces
    in order, never sent by the bot.

    A material may instead be a LINK (`url` — a video or a file kept on a
    drive; the operator, 2026-11-21: «enable me to put the link of the
    material»): nothing is stored, `file_id` is "", `name` is the link's host,
    `size` NULL. Opened in the browser, sent by the bot as a message."""
    __tablename__ = "assessment_materials"

    id            = Column(Integer, primary_key=True, autoincrement=True)
    department    = Column(String(16), nullable=True, index=True)   # okk · hr · production · tb · kaizen · NULL = general
    title         = Column(String(200), nullable=False)
    note          = Column(Text, nullable=True)
    name          = Column(String(255), nullable=False)             # the file's own name
    mime          = Column(String(160), nullable=True)
    size          = Column(Integer, nullable=True)
    file_id       = Column(String, nullable=False)                  # "" = stored in parts, or a link
    url           = Column(Text, nullable=True)                     # a link material's address; NULL = a file
    tg_message_id = Column(BigInteger, nullable=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())
    created_by    = Column(String, nullable=True)
    updated_at    = Column(DateTime(timezone=True), nullable=True)
    updated_by    = Column(String, nullable=True)
    # True once an admin chose who sees it (`AssessmentMaterialTarget`); False =
    # whoever holds the page key `education-materials` (services/material_audience.py)
    targeted      = Column(Boolean, nullable=False, default=False, server_default="false")


class AssessmentMaterialTarget(Base):
    """One PROFILE a material is shown to (2026-12-22, the operator: «I should
    be able to select to whom they are gonna be visible like we do with
    videos») — `EducationLessonTarget`'s twin. Read only while the material is
    `targeted`: then its audience is exactly these rows, none meaning nobody
    but the managers."""
    __tablename__ = "assessment_material_targets"
    __table_args__ = (UniqueConstraint("material_id", "profile_key", name="uq_assessment_material_target"),)

    id          = Column(Integer, primary_key=True, autoincrement=True)
    material_id = Column(Integer, ForeignKey("assessment_materials.id", ondelete="CASCADE"),
                         nullable=False, index=True)
    profile_key = Column(String(80), nullable=False, index=True)   # identity.profile_key — «leader:12»


class AssessmentMaterialPart(Base):
    """One piece of a material too big for a single archive document (over
    20 MB — the most the bot API hands back; 2026-11-21, the operator: «I have
    a file over 20mb, what can I do»). The browser cuts the file, sends the
    pieces one request each under its own `upload` key, and completes the
    upload; only then is the material's row made and `material_id` set. A
    piece whose upload was never completed is swept a day later."""
    __tablename__ = "assessment_material_parts"
    __table_args__ = (UniqueConstraint("upload", "seq", name="uq_assessment_material_part"),)

    id            = Column(Integer, primary_key=True, autoincrement=True)
    upload        = Column(String(40), nullable=False, index=True)   # the browser's key for one upload
    material_id   = Column(Integer, ForeignKey("assessment_materials.id", ondelete="CASCADE"),
                           nullable=True, index=True)
    seq           = Column(Integer, nullable=False)                  # 1 … n, the order of the bytes
    size          = Column(Integer, nullable=False)
    file_id       = Column(String, nullable=False)
    tg_message_id = Column(BigInteger, nullable=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())
    created_by    = Column(String, nullable=True)


# ── A «Ta'lim» guide's feedback (2026-12-21) ────────────────────────────────
# The operator: «at the end of each guide website, we should let readers to
# leave feedback if they wanna suggest or saw some errors, and rating out of 5
# star». Keyed by the guide's SLUG (`frontend/src/guides/index.js`), never by
# a material: two materials may open one guide, and the feedback is about the
# guide. routers/education_guides.py.

class GuideRating(Base):
    """A reader's stars for one guide — ONE per profile per guide, changed in
    place when they rate again. The guide's score is the plain mean of these."""
    __tablename__ = "guide_ratings"
    __table_args__ = (UniqueConstraint("slug", "profile_key", name="uq_guide_rating"),)

    id          = Column(Integer, primary_key=True, autoincrement=True)
    slug        = Column(String(64), nullable=False, index=True)
    profile_key = Column(String(64), nullable=False)    # identity.viewer_profile_key (or «tg:<id>»)
    author      = Column(String, nullable=True)         # a name snapshot
    rating      = Column(Integer, nullable=False)       # 1 … 5
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    updated_at  = Column(DateTime(timezone=True), nullable=True)


class GuideNote(Base):
    """A reader's written remark on a guide — a suggestion (`idea`) or an
    error they saw (`error`). A reader may send any number; the guide's
    managers read them and mark each one handled (`done_at`)."""
    __tablename__ = "guide_notes"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    slug        = Column(String(64), nullable=False, index=True)
    profile_key = Column(String(64), nullable=False, index=True)
    author      = Column(String, nullable=True)
    kind        = Column(String(8), nullable=False)     # idea · error
    text        = Column(Text, nullable=False)
    lang        = Column(String(8), nullable=True)      # the language the guide was read in
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    done_at     = Column(DateTime(timezone=True), nullable=True)
    done_by     = Column(String, nullable=True)


class MaterialView(Base):
    """A profile opened a «Materiallar» material (2026-12-23, the operator:
    «can we also see how many profiles opened it, like it is in Videos») —
    `EducationLessonView`'s twin, its FIRST opening only. `subject` is a
    guide's slug (two materials may open one guide, like its feedback) or
    «material:<id>» for a file or any other link
    (`services/material_audience.subject_of`). Everybody's opening is kept; the
    count on a card reads only the material's own audience."""
    __tablename__ = "education_material_views"
    __table_args__ = (UniqueConstraint("subject", "profile_key", name="uq_education_material_view"),)

    id            = Column(Integer, primary_key=True, autoincrement=True)
    subject       = Column(String(80), nullable=False, index=True)
    profile_key   = Column(String(80), nullable=False, index=True)   # identity.viewer_profile_key
    first_seen_at = Column(DateTime(timezone=True), server_default=func.now())


# ── «Xodim kartasi» — one person's card (/people/:employee_id) ──────────────
# Everything on the card is read from tables that already exist; this is the
# ONE register the page adds (services/people.py, routers/people.py).

class EmployeeHonour(Base):
    """An honour given to one person of the plant, keyed by their Verifix
    employee id (never a name — names collide). Added by an admin or the
    person's own brigadir, read by everyone who may open the card; a property
    of the person, never a status. `kind` is one of `people.HONOUR_KINDS`."""
    __tablename__ = "employee_honours"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    employee_id = Column(String(32), nullable=False, index=True)
    title       = Column(String, nullable=False)
    kind        = Column(String(24), nullable=False)
    given_on    = Column(Date, nullable=False)
    given_by    = Column(String, nullable=True)        # identity.viewer_profile_key of the giver
    given_by_name = Column(String, nullable=True)      # a name snapshot
    note        = Column(Text, nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


# ── «Trello» — a Trello board's analytics (/trello) ─────────────────────────
# services/trello.py reads each board through Trello's REST API and keeps ONE
# compact snapshot per board; services/trello_analytics.py computes the page
# from it per request. The API key and the (sealed) token live in app_settings.

class TrelloBoard(Base):
    """A Trello board the platform reads. `data` is the last good read —
    lists, labels, members, every card (archived ones included) and each
    card's list moves from the board's action history — replaced whole by
    each read; a failed read keeps it and names the failure in `error`."""
    __tablename__ = "trello_boards"

    id            = Column(String(32), primary_key=True)       # Trello's board id
    short_link    = Column(String(16), nullable=True)
    name          = Column(String, nullable=True)
    url           = Column(String, nullable=True)
    position      = Column(Integer, nullable=False, server_default=text("0"))
    # The lists that mean «done». NULL = recognised by their names
    # (trello_analytics.DONE_RE); a list an admin picked wins.
    done_lists    = Column(JSONB, nullable=True)
    # Whether an archived card counts as finished (teams that archive their
    # «Done» column) or simply leaves the figures.
    archived_done = Column(Boolean, nullable=False, server_default=text("true"))
    data          = Column(JSONB, nullable=True)
    read_at       = Column(DateTime(timezone=True), nullable=True)   # the last GOOD read
    tried_at      = Column(DateTime(timezone=True), nullable=True)   # the last attempt
    error         = Column(Text, nullable=True)                      # the last attempt's failure
    added_by      = Column(String, nullable=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())


class NotionTrackerSent(Base):
    """«Notion vazifalari»: every reminder message already sent, so a retry or
    a restart never sends one twice (services/notion_tracker.py). One row per
    key — "daily|<day>|<chat>" for a group's whole day, "…|<person>" for one
    person's message, "…|rich|<n>" / "…|plain|<n>" for each part. Kept 60 days."""
    __tablename__ = "notion_tracker_sent"

    key = Column(String, primary_key=True)
    day = Column(String(10), nullable=False, index=True)
    sent_at = Column(DateTime(timezone=True), server_default=func.now())


class VerifixMonthKind(Base):
    """Verifix's time kinds per month and brigade — `core/timesheet$export`
    summed by `services/verifix_month_kinds.py` for «Hisobotlar»' Personnel
    section (Явка, Отсутствие, Свободное время, Сверхурочные…). One row per
    (month, unit, kind), the month replaced whole on every read. A person is
    placed by their CURRENT Verifix org unit → its cell → that cell's brigadir:
    Verifix keeps only today's placement."""
    __tablename__ = "verifix_month_kinds"

    id = Column(Integer, primary_key=True, autoincrement=True)
    ym = Column(String(7), nullable=False, index=True)
    manager_id = Column(Integer, nullable=False, index=True)
    kind_id = Column(String(16), nullable=False)
    kind_name = Column(String(160))
    minutes = Column(Float, nullable=False, default=0)
    person_days = Column(Integer, nullable=False, default=0)
    read_at = Column(DateTime(timezone=True), nullable=False)

    __table_args__ = (UniqueConstraint("ym", "manager_id", "kind_id", name="uq_vfx_month_kind"),)


# ── «Pechlar» — Revent rack ovens (/ovens) ──────────────────────────────────
# The ovens sit on the factory LAN, which the server cannot reach, so a
# COLLECTOR there (a laptop for the test, later a small device) reads each oven
# with the three read-only calls of tools/revent-oven/revent_oven.py and posts
# what it got to /api/ovens/collector/*. services/revent_ovens.py stores it and
# services/revent_log.py decodes the logs per request. Nothing is ever sent to
# an oven from here.

class ReventOven(Base):
    """One oven: where the collector finds it (an admin sets it on
    /panel/ovens), and the last thing the collector read from it."""
    __tablename__ = "revent_ovens"

    id          = Column(Integer, primary_key=True)
    name        = Column(String, nullable=False)
    ip          = Column(String(64), nullable=False)
    port        = Column(Integer, nullable=False, server_default=text("8080"))
    active      = Column(Boolean, nullable=False, server_default=text("true"))
    position    = Column(Integer, nullable=False, server_default=text("0"))
    note        = Column(Text, nullable=True)
    # The live status: the oven's own lines (31, or 39 with a prover), as read.
    status      = Column(JSONB, nullable=True)
    status_at   = Column(DateTime(timezone=True), nullable=True)   # the last status that answered
    tried_at    = Column(DateTime(timezone=True), nullable=True)   # the last attempt, either way
    error       = Column(Text, nullable=True)                      # the last attempt's failure
    collector   = Column(String, nullable=True)                    # which collector saw it last
    # getSettings (OvenSettings.xml), zlib-compressed, and getLogs' ServiceData.txt.
    settings    = Column(LargeBinary, nullable=True)
    settings_sha = Column(String(64), nullable=True)
    settings_at = Column(DateTime(timezone=True), nullable=True)
    service     = Column(Text, nullable=True)
    service_at  = Column(DateTime(timezone=True), nullable=True)
    logs_at     = Column(DateTime(timezone=True), nullable=True)   # the last log upload
    added_by    = Column(String, nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


class ReventOvenLog(Base):
    """One of an oven's day log files (NNNNNN.log, 20-byte records), kept
    forever although the oven keeps only seven. `data` is the file as the oven
    sent it, zlib-compressed; `size` and `sha256` describe the RAW file, so the
    collector can tell what is already here and send only what grew."""
    __tablename__ = "revent_oven_logs"

    id         = Column(Integer, primary_key=True)
    oven_id    = Column(Integer, ForeignKey("revent_ovens.id", ondelete="CASCADE"), nullable=False, index=True)
    name       = Column(String(64), nullable=False)
    day        = Column(Date, nullable=True, index=True)   # the date of its first record
    size       = Column(Integer, nullable=False, default=0)
    sha256     = Column(String(64), nullable=False)
    data       = Column(LargeBinary, nullable=False)
    first_at   = Column(DateTime, nullable=True)           # the oven's own clock, no zone
    last_at    = Column(DateTime, nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("oven_id", "name", name="uq_revent_oven_log"),)


class ReventCollector(Base):
    """A device reading the ovens (the board, the test laptop): when IMS last
    heard from it and what it said about itself. One row per collector key
    name (revent_ovens.COLLECTOR_KEYS), written on every collector request."""
    __tablename__ = "revent_collectors"

    name       = Column(String(40), primary_key=True)
    last_seen  = Column(DateTime(timezone=True), nullable=False)
    last_path  = Column(String(20), nullable=True)    # plan · status · file · ping
    remote_ip  = Column(String(64), nullable=True)    # as IMS saw it (the factory's way out)
    user_agent = Column(String(120), nullable=True)
    info       = Column(JSONB, nullable=True)         # firmware, Wi-Fi, uptime, memory — as sent


class ApiToken(Base):
    """A personal token for the external read API (/api/ext/v1) — made by its
    owner on /api-access, shown once, kept as a SHA-256 digest
    (services/api_tokens.py). `payload` is the owner's session as it stood when
    the token was made: who to ask the page gate about on every call, so the
    token stops the moment its owner loses the page or the profile."""
    __tablename__ = "api_tokens"

    id           = Column(Integer, primary_key=True)
    name         = Column(String(80), nullable=False)
    prefix       = Column(String(16), nullable=False)
    digest       = Column(String(64), nullable=False, unique=True, index=True)
    owner_tid    = Column(BigInteger, nullable=False, index=True)
    owner_key    = Column(String, nullable=True)
    owner_name   = Column(String, nullable=True)
    payload      = Column(JSONB, nullable=False)
    created_at   = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at   = Column(DateTime(timezone=True), nullable=False)
    last_used_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at   = Column(DateTime(timezone=True), nullable=True)
    # 2026-11-27: the /api/ext/v1 endpoints it opens (NULL = made before they
    # were chosen → the production ones, `api_tokens.LEGACY_ENDPOINTS`), the
    # token sealed with the server key so its OWNER can copy it again (NULL =
    # made before), and the admin who made it FOR this profile (NULL = its own).
    endpoints    = Column(JSONB, nullable=True)
    sealed       = Column(Text, nullable=True)
    made_by      = Column(String, nullable=True)


class ApiAccess(Base):
    """Which /api/ext/v1 ENDPOINTS a PROFILE may read (per API 2026-11-27, per
    endpoint since 2026-12-01), given on the «API» page's «Profillar» tab: the
    page opens to whoever holds the profile, and the profile's tokens reach
    only these endpoints (services/api_tokens.py). No row = no page (admins
    excepted). `tabs` = the APIs those endpoints belong to, kept in step for a
    reader from before; `endpoints` NULL = every endpoint of `tabs` (a row an
    older worker wrote — `add_api_access_endpoints` fills them at boot)."""
    __tablename__ = "api_access"

    profile_key = Column(String, primary_key=True)
    tabs        = Column(JSONB, nullable=False, default=list)
    endpoints   = Column(JSONB, nullable=True)
    granted_by  = Column(String, nullable=True)
    granted_at  = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class KitchenHistory(Base):
    """«Oshxona» history — one PAST day of the whole factory's attendance, per
    shift window, as COUNTS (services/kitchen_history.py, read from Verifix's
    «Отчёт по посещениям»). What the kitchen's forecast learns from: how many
    of a shift's people usually come, when they clock in and when they leave.
    Never a person, a name or a department.

    One row per (day, shift window). `starts` / `ends` are the shift's PLANNED
    clock («08:00» – «17:00»; a night's end is the next morning's); both "" is
    the day's people with no window — a day off somebody came on, or a schedule
    without hours — and that row is written for EVERY day read, so a day with a
    row is a day that was read. `arr` / `dep` count clock-ins / clock-outs per
    10 minutes, keyed by the minutes since the day's 00:00 (past 1440 = the
    next day)."""
    __tablename__ = "kitchen_history"

    day     = Column(Date, primary_key=True)
    starts  = Column(String(5), primary_key=True)
    ends    = Column(String(5), primary_key=True)
    planned = Column(Integer, nullable=False)     # scheduled to work that day
    came    = Column(Integer, nullable=False)     # …of them (or, without a window, of anybody) clocked in
    no_out  = Column(Integer, nullable=False)     # …of those, with no clock-out
    arr     = Column(JSONB, nullable=False)
    dep     = Column(JSONB, nullable=False)
    read_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class KeptAnswerRow(Base):
    """An expensive answer KEPT ACROSS RESTARTS (services/kept_store.py) — what
    a `KeptAnswers` given a store writes after every build and reads when a
    process that has just started is asked for an answer it does not hold yet.
    First, and so far only, «Hisobotlar»' months (2026-11-13): a deploy swaps
    the worker and a month built in the old one's memory took 4–5 s to build
    again inside the first reader's request.

    One row per (store, key): `name` is the KeptAnswers instance, `key` the
    SHA-256 of the answer's key, `label` that key as text for a person reading
    the table. `built_at` is when the build STARTED (what `KeptAnswers` ages an
    answer by), `value` the answer in `kept_store`'s typed JSON. Nothing here
    is a source of truth: every row can be deleted and is simply built again."""
    __tablename__ = "kept_answers"

    name     = Column(String(40), primary_key=True)
    key      = Column(String(64), primary_key=True)
    label    = Column(String(200))
    built_at = Column(DateTime(timezone=True), nullable=False)
    value    = Column(Text, nullable=False)


# ── Container flow: AXO → Logistics → Leader (docs/containers-flow.md) ───────

class ContainerBatch(Base):
    """One hour's containers for one unit, on their way from AXO to its teams
    (services/container_flow.py). `hour` counts from the DAY's midnight and
    runs past 23 for a night shift (the production day it started on), like
    `hourly_containers`. `kind`: regular (drafted by the clock) · topup (the
    plan grew after the draft) · manual (asked for by hand).

    `status`: requested → issued (AXO) → delivered (Logistics; the split
    between teams is made in the same step) → closed, or disputed while a team
    took fewer than it was sent. The NEED is frozen on the lines when the batch
    is drafted and never re-read. `due_at` is the delivery deadline; `late` is
    set at delivery (None while not delivered — «overdue» is read off the
    clock)."""
    __tablename__ = "container_batches"

    id           = Column(Integer, primary_key=True)
    manager_id   = Column(Integer, nullable=False, index=True)
    day          = Column(Date, nullable=False, index=True)
    hour         = Column(Integer, nullable=False)
    kind         = Column(String(10), nullable=False, default="regular")
    status       = Column(String(12), nullable=False, default="requested")
    drafted_at   = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    due_at       = Column(DateTime(timezone=True), nullable=False)
    issued_at    = Column(DateTime(timezone=True), nullable=True)
    issued_by    = Column(String, nullable=True)
    delivered_at = Column(DateTime(timezone=True), nullable=True)
    delivered_by = Column(String, nullable=True)
    closed_at    = Column(DateTime(timezone=True), nullable=True)
    closed_by    = Column(String, nullable=True)
    close_note   = Column(Text, nullable=True)
    forced       = Column(Boolean, nullable=False, default=False)   # closed by an admin while stuck
    late         = Column(Boolean, nullable=True)
    returned     = Column(Integer, nullable=False, default=0)       # times Logistics sent it back
    note         = Column(Text, nullable=True)                      # a manual request's own words
    created_by   = Column(String, nullable=True)

    __table_args__ = (Index("ix_container_batches_unit_day_hour", "manager_id", "day", "hour"),)


class ContainerBatchLine(Base):
    """A batch's count of ONE container type: the frozen need, what AXO issued
    and what Logistics confirmed at the unit, each lower number with its
    reason."""
    __tablename__ = "container_batch_lines"

    id              = Column(Integer, primary_key=True)
    batch_id        = Column(Integer, ForeignKey("container_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    ctype           = Column(String(10), nullable=False)
    need            = Column(Integer, nullable=False, default=0)
    issued          = Column(Integer, nullable=True)
    delivered       = Column(Integer, nullable=True)
    issue_reason    = Column(String(20), nullable=True)
    issue_comment   = Column(Text, nullable=True)
    deliver_reason  = Column(String(20), nullable=True)
    deliver_comment = Column(Text, nullable=True)

    __table_args__ = (UniqueConstraint("batch_id", "ctype", name="uq_container_batch_lines"),)


class ContainerShare(Base):
    """One TEAM's part of a batch, per container type: `due` is the team's
    frozen need, `sent` what the split gave it at delivery, `accepted` what its
    leader took. A team is a work centre, one group of it, or (`rest`) its
    unlettered lines — the «Jamoalar» card's own split. The cell and leader are
    the team's on the day the batch was drafted, kept as text."""
    __tablename__ = "container_shares"

    id          = Column(Integer, primary_key=True)
    batch_id    = Column(Integer, ForeignKey("container_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    work_center = Column(String, nullable=False)
    wc_group    = Column(String(4), nullable=False, default="")
    rest        = Column(Boolean, nullable=False, default=False)
    cell_id     = Column(Integer, nullable=True)
    cell_code   = Column(String, nullable=True)
    leader      = Column(String, nullable=True)
    ctype       = Column(String(10), nullable=False)
    due         = Column(Integer, nullable=False, default=0)
    sent        = Column(Integer, nullable=True)
    accepted    = Column(Integer, nullable=True)
    status      = Column(String(10), nullable=False, default="pending")  # pending · accepted · disputed · settled
    reason      = Column(String(20), nullable=True)
    comment     = Column(Text, nullable=True)
    answered_at = Column(DateTime(timezone=True), nullable=True)
    answered_by = Column(String, nullable=True)


class ContainerEvent(Base):
    """Every step a batch took — who, when, what — the batch's own history
    (the «Jurnal» row of the same request is written by the action log)."""
    __tablename__ = "container_events"

    id       = Column(Integer, primary_key=True)
    batch_id = Column(Integer, ForeignKey("container_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    at       = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    actor    = Column(String, nullable=True)
    action   = Column(String(24), nullable=False)
    detail   = Column(JSONB, nullable=True)


class ContainerRequest(Base):
    """A container request AXO addresses to ONE logistics person
    (2026-11-14, the operator: AXO «should not choose the brigadirs, she has
    to choose Nuriddin aka … and Nuriddin aka has to choose the brigadirs»).
    AXO states the counts and the production hour; the logistics person splits
    them across brigadirs (`ContainerRequestPart`), which closes it — nobody
    confirms the arrival yet. Due an hour before `hour` (counted from the
    day's midnight, past 23 for a night shift), like a batch.

    `status`: requested → assigned, or cancelled (AXO / an admin, with a note).
    `lines` is {ctype: count}. `logistics_key` is the addressee's PROFILE key."""
    __tablename__ = "container_requests"

    id             = Column(Integer, primary_key=True)
    day            = Column(Date, nullable=False, index=True)
    hour           = Column(Integer, nullable=False)
    lines          = Column(JSONB, nullable=False)
    note           = Column(Text, nullable=True)
    logistics_key  = Column(String, nullable=False, index=True)
    logistics_name = Column(String, nullable=True)
    status         = Column(String(10), nullable=False, default="requested")
    due_at         = Column(DateTime(timezone=True), nullable=False)
    created_at     = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    created_by     = Column(String, nullable=True)
    created_key    = Column(String, nullable=True)
    assigned_at    = Column(DateTime(timezone=True), nullable=True)
    assigned_by    = Column(String, nullable=True)
    late           = Column(Boolean, nullable=True)
    short_reason   = Column(String(20), nullable=True)
    short_comment  = Column(Text, nullable=True)
    cancelled_at   = Column(DateTime(timezone=True), nullable=True)
    cancelled_by   = Column(String, nullable=True)
    cancel_note    = Column(Text, nullable=True)
    # When the addressee first opened it (2026-11-14, the operator: a request
    # Nuriddin aka has not opened yet must look NEW). NULL = not opened.
    seen_at        = Column(DateTime(timezone=True), nullable=True)
    # When «still not split at its deadline» was told to AXO / the shift
    # managers (2026-11-17, `container_flow.alert_overdue`). NULL = not told.
    overdue_alerted_at = Column(DateTime(timezone=True), nullable=True)
    # «Qabul qilish» (2026-11-23, the operator: a logistics person ACCEPTS a
    # request, then splits it): when and by whom it was accepted — from that
    # moment it is theirs (`logistics_key` becomes the acceptor's). NULL = not
    # accepted. `accept_reminded_at` is the last «still not accepted» reminder
    # (`container_flow.remind_unaccepted`, every 30 minutes).
    accepted_at        = Column(DateTime(timezone=True), nullable=True)
    accepted_by        = Column(String, nullable=True)
    accept_reminded_at = Column(DateTime(timezone=True), nullable=True)
    # A request FOR a dispatch area («Jo'natish», 2026-11-19, the operator:
    # «sending containers are not like the inside containers, but we have to
    # add them together»): the area of `ContainerSendArea` it is for (its name
    # kept as it was, so a renamed or removed area still reads), and what the
    # logistics person DELIVERED there {ctype: n} — such a request has no
    # brigadir parts and nobody confirms it; `given` is what left AXO. NULL on
    # every request to the brigadirs.
    area_id   = Column(Integer, nullable=True, index=True)
    area_name = Column(String, nullable=True)
    given     = Column(JSONB, nullable=True)


class ContainerRequestPart(Base):
    """What one brigadir's unit got of a request, per container type."""
    __tablename__ = "container_request_parts"

    id         = Column(Integer, primary_key=True)
    request_id = Column(Integer, ForeignKey("container_requests.id", ondelete="CASCADE"), nullable=False, index=True)
    manager_id = Column(Integer, nullable=False, index=True)
    ctype      = Column(String(10), nullable=False)
    count      = Column(Integer, nullable=False)
    # The brigadir's receipt (2026-11-14): what actually arrived, per type.
    # NULL = not confirmed yet. Fewer than `count` carries a reason.
    received         = Column(Integer, nullable=True)
    received_at      = Column(DateTime(timezone=True), nullable=True)
    received_by      = Column(String, nullable=True)
    received_reason  = Column(String(20), nullable=True)
    received_comment = Column(Text, nullable=True)
    # The one reminder a brigadir gets while this unit's part is unconfirmed
    # (2026-11-15, `container_flow.remind_unconfirmed`). NULL = not reminded.
    reminded_at      = Column(DateTime(timezone=True), nullable=True)
    # …and when the shift managers were told it is STILL unconfirmed after it
    # (`container_flow.escalate_unconfirmed`). NULL = not escalated.
    escalated_at     = Column(DateTime(timezone=True), nullable=True)
    # To which CELL how many of `count` (2026-11-20, the operator: «for this
    # supervisor he has to send this amount of containers» — per yacheyka):
    # {cell verifix code (or work centre for a team with no cell): n}, fixed at
    # the split — the count shared across the unit's cells by the hour's need
    # (`container_flow.cell_split`). NULL = a split from before, or no plan.
    # (An `otdels` column from the same morning's first version stays in the
    # table unread — migrations are additive.)
    cells            = Column(JSONB, nullable=True)


class ContainerExtra(Base):
    """A brigadir's ask for EXTRA containers (2026-11-18, the operator: «add the
    request page for supervisors if they need extra containers, and this
    request goes through AXO»). Their limit (`container_flow.unit_limits`)
    keeps logistics from giving more than the plan's figure, so an extra goes
    to AXO first: `asked` → `approved` (AXO turned it into a request to a
    logistics person — `request_id`, split to THIS unit only, past the limit by
    exactly `approved`) or `rejected` (with AXO's note), or `cancelled` by the
    brigadir while it waited. `lines` is what the brigadir asked {ctype: n},
    `approved` what AXO allowed. The request it became keeps its own state;
    deleting that request leaves `request_id` NULL."""
    __tablename__ = "container_extras"

    id            = Column(Integer, primary_key=True)
    day           = Column(Date, nullable=False, index=True)
    hour          = Column(Integer, nullable=False)
    manager_id    = Column(Integer, nullable=False, index=True)
    lines         = Column(JSONB, nullable=False)
    reason        = Column(String(20), nullable=False)
    comment       = Column(Text, nullable=True)
    status        = Column(String(10), nullable=False, default="asked")
    asked_at      = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    asked_by      = Column(String, nullable=True)
    asked_key     = Column(String, nullable=True)
    decided_at    = Column(DateTime(timezone=True), nullable=True)
    decided_by    = Column(String, nullable=True)
    decided_key   = Column(String, nullable=True)
    decision_note = Column(Text, nullable=True)
    approved      = Column(JSONB, nullable=True)
    request_id    = Column(Integer, ForeignKey("container_requests.id", ondelete="SET NULL"),
                           nullable=True, index=True)


class ContainerStockMove(Base):
    """AXO's own stock of containers, as a log (2026-11-17, the operator: «add
    for AXO how many containers they have»). Nothing on the platform knew it,
    so AXO states it: `count` — «I counted, we have this many of each type» —
    sets the stock; `in` — containers that came back or were added — raises
    it. What leaves is NOT written here: it is read off the split requests and
    the issued batches (`container_flow.stock`), so a cancelled or deleted
    request gives its containers back by itself. `counts` is {ctype: n}; a
    `count` names every type."""
    __tablename__ = "container_stock_moves"

    id      = Column(Integer, primary_key=True)
    at      = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
    kind    = Column(String(8), nullable=False)          # count · in
    counts  = Column(JSONB, nullable=False)
    note    = Column(Text, nullable=True)
    by_name = Column(String, nullable=True)
    by_key  = Column(String, nullable=True)


class ContainerSendArea(Base):
    """A dispatch area («Jo'natish jadvali», 2026-11-19): where finished goods
    are packed for sending, and the containers + lids it needs a shift —
    packaging that LEAVES with the product and never comes back, so it is
    counted apart from the reusable crates (types `send` · `lid`). The shift's
    figure is used in `rounds` (3-hour packing rounds, [["20:00", "23:00"], …]),
    each round's share spread over its three hours (`container_flow
    .area_hours`). Seeded once from the operator's workbook
    (`startup.seed_container_send_areas`), kept on «Sozlamalar» by AXO and the
    admins; a removed area is `archived`, its requests keep their name."""
    __tablename__ = "container_send_areas"

    id         = Column(Integer, primary_key=True)
    name       = Column(String, nullable=False)
    shift      = Column(Integer, nullable=False, default=1)        # 1 day · 2 night
    send       = Column(Integer, nullable=False, default=0)        # containers a shift
    lid        = Column(Integer, nullable=False, default=0)        # lids a shift
    rounds     = Column(JSONB, nullable=False)
    position   = Column(Integer, nullable=False, default=0)
    archived   = Column(Boolean, nullable=False, default=False, server_default="false")
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_by = Column(String, nullable=True)


class Equipment(Base):
    """«Uskunalar» — the plant's equipment register (/equipment, admin-only).
    Seeded once from «Uskunalar ro'yxati SAFIA.xlsx» (data/equipment_seed.json,
    startup.seed_equipment) and kept by hand on the page after that. Every
    column is plain text as the sheet had it: a serial may be «2025/05», a cell
    code is the Verifix code. `status` is the sheet's grade letter a · b · c."""
    __tablename__ = "equipment"

    id         = Column(Integer, primary_key=True)
    name_real  = Column(String(200), nullable=False, default="")   # Uskuna nomi (Real)
    name_doc   = Column(String(200), nullable=False, default="")   # Uskuna nomi (Doc)
    serial     = Column(String(100), nullable=False, default="")   # Seriya raqami
    status     = Column(String(1), nullable=False, default="")     # Hozirgi holati: a · b · c
    inv_code   = Column(String(50), nullable=False, default="", index=True)  # INV-kodi
    department = Column(String(120), nullable=False, default="")   # Otdel
    brigadir   = Column(String(120), nullable=False, default="")   # Mas'ul brigadir
    leader     = Column(String(120), nullable=False, default="")   # Mas'ul lider
    cell_code  = Column(String(40), nullable=False, default="")    # Mas'ul yacheyka (Verifix code)
    responsible = Column(String(120), nullable=False, default="")  # Mas'ul shaxs (2026-11-19) — the name as shown
    responsible_id = Column(String(64), nullable=False, default="")  # …its Verifix employee_id (2026-11-20); "" = typed by hand / nobody
    # 2026-12-09: «Mas'ul shaxs» is PER SHIFT — the two above are 1-smena's,
    # these 2-smena's; and each shift's three round windows of «Uskunalar
    # tozaligi» as text, «08:00-10:00, 12:00-14:00, 16:00-18:00» ("" = none of
    # its own: the machine follows equipment_clean_day.DEFAULT_TIMES from
    # 2026-12-17; before that day its rounds opened all day, never late)
    responsible2 = Column(String(120), nullable=False, default="", server_default="")
    responsible2_id = Column(String(64), nullable=False, default="", server_default="")
    times1 = Column(String(64), nullable=False, default="", server_default="")
    times2 = Column(String(64), nullable=False, default="", server_default="")
    # 2026-12-16 «Sozlash»: the machine's setup photos in force — two
    # accepted `equipment_setups` rows, an Automation Specialist's three photos
    # of it CLEAN (`setup_id`) and three of it NOT clean (`setup_dirty_id`, the
    # second set asked the same evening), that every daily photo is judged
    # beside — and the moment each shift's slot started OWING its rounds: set
    # once the machine has BOTH sets, that shift's person and that shift's
    # three windows, reset when the person changes, cleared when any of them
    # goes (equipment_clean_day.sync_ready). NULL = the slot owes nothing.
    setup_id = Column(Integer, nullable=True)
    setup_dirty_id = Column(Integer, nullable=True)
    ready1_at = Column(DateTime(timezone=True), nullable=True)
    ready2_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class EquipmentRound(Base):
    """One round a machine OWED on one shift-day — «Uskunalar tozaligi»'s roll
    and its result, what the analysis reads (2026-12-09, services/
    equipment_clean_rounds.py). Written by the settle pass while the shift-day
    runs (who answers, the window, from the register as it stands) and frozen
    once a sending answers it or the day is over, so a later edit of the
    register never rewrites a past day. `result`: pass (the FIRST try clean and
    on time) · dirty · unclear · late (first sent after the window) · missed
    (none sent by the window's end / the day's end); None while undecided."""
    __tablename__ = "equipment_rounds"
    __table_args__ = (UniqueConstraint("day", "equipment_id", "shift", "round_no", name="uq_equipment_round"),)

    id = Column(Integer, primary_key=True)
    day = Column(Date, nullable=False, index=True)            # the shift-day
    equipment_id = Column(Integer, ForeignKey("equipment.id", ondelete="CASCADE"), nullable=False, index=True)
    shift = Column(Integer, nullable=False)
    round_no = Column(Integer, nullable=False)
    person_vid = Column(String(64), nullable=False, default="")
    person_name = Column(String(200), nullable=False, default="")
    unit_id = Column(Integer, nullable=True)                  # the machine's first cell's unit then
    factory_id = Column(Integer, nullable=True)
    cell_code = Column(String(40), nullable=False, default="")
    opens_at = Column(DateTime(timezone=True), nullable=True)  # None = no window set
    due_at = Column(DateTime(timezone=True), nullable=True)
    first_check_id = Column(Integer, nullable=True)
    first_status = Column(String(12), nullable=True)           # the first try's answer (pending · clean · dirty · unclear)
    sent_at = Column(DateTime(timezone=True), nullable=True)   # the first try's
    result = Column(String(12), nullable=True)
    settled = Column(Boolean, nullable=False, default=False)
    open_noticed_at = Column(DateTime(timezone=True), nullable=True)   # «the round opened» DM
    due_noticed_at = Column(DateTime(timezone=True), nullable=True)    # «30 min left» DM


class EquipmentCheck(Base):
    """One SENDING of an item's daily photos — «Uskunalar tozaligi»
    (/equipment-clean, services/equipment_clean_day.py, docs/equipment-clean.md).
    Who sent it for which day, whether they said the machine is broken, and what
    the AI made of the photos. From 2026-12-08 a machine is photographed in
    THREE rounds a day (`round_no` 1 · 2 · 3, `equipment_clean_day.ROUNDS`); a
    round sent again (after «iflos» or «noaniq») is a NEW row of the same round:
    a round's latest row is its answer, the earlier ones its history. `status`:
    pending (the AI has not answered) · clean · dirty · unclear — a machine
    reported broken (`broken`) is judged like a working one since 2026-12-08;
    `broken` as a STATUS is only on rows sent before, when it was not judged."""
    __tablename__ = "equipment_checks"
    __table_args__ = (Index("ix_equipment_checks_day_item", "day", "equipment_id"),)

    id = Column(Integer, primary_key=True)
    equipment_id = Column(Integer, ForeignKey("equipment.id", ondelete="CASCADE"), nullable=False, index=True)
    day = Column(Date, nullable=False)
    round_no = Column(Integer, nullable=False, default=1, server_default="1")  # the day's round, 1…ROUNDS
    shift = Column(Integer, nullable=False, default=1, server_default="1")     # 2026-12-09: whose shift; `day` is its shift-day
    due_at = Column(DateTime(timezone=True), nullable=True)   # the round's window end when sent; None = no window
    broken = Column(Boolean, nullable=False, default=False)
    note = Column(Text, nullable=True)                 # what is broken, in the sender's words
    status = Column(String(12), nullable=False, default="pending")
    verdict = Column(JSONB, nullable=True)             # equipment_clean.Verdict.as_dict()
    tries = Column(Integer, nullable=False, default=0)  # AI calls that failed
    error = Column(String(200), nullable=True)         # the last failure, for the admins
    claimed_at = Column(DateTime(timezone=True), nullable=True)  # a worker's lease on it
    author_key = Column(String(64), nullable=True)
    author_name = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    judged_at = Column(DateTime(timezone=True), nullable=True)


class EquipmentSetup(Base):
    """One SETUP set of a machine — three photos an Automation Specialist
    registers it with (2026-12-16, «Sozlash» on /equipment-clean,
    services/equipment_setup.py), of one `kind`: the machine clean, or the same
    machine not clean. The AI reads them once: ONE machine (the machine of the
    other set, when it has one), readable, and clean / showing residue → `ok`,
    and the machine's `setup_id` / `setup_dirty_id` points here — its daily
    photos are then judged beside both sets (a photo of another machine is sent
    back). Anything else → `rejected`, and the specialist shoots again. A newer
    set replaces the one of its kind in force only once it is `ok`."""
    __tablename__ = "equipment_setups"

    id = Column(Integer, primary_key=True)
    equipment_id = Column(Integer, ForeignKey("equipment.id", ondelete="CASCADE"), nullable=False, index=True)
    # which of the machine's two sets (2026-12-16, evening): «clean» — the
    # machine cleaned, `equipment.setup_id` once ok; «dirty» — the same machine
    # NOT clean, before its cleaning, `equipment.setup_dirty_id` once ok
    kind = Column(String(8), nullable=False, default="clean", server_default="clean")
    status = Column(String(12), nullable=False, default="pending")   # pending · ok · rejected
    verdict = Column(JSONB, nullable=True)             # equipment_clean.Verdict.as_dict() («setup» mode)
    tries = Column(Integer, nullable=False, default=0)
    error = Column(String(200), nullable=True)
    claimed_at = Column(DateTime(timezone=True), nullable=True)
    author_key = Column(String(64), nullable=True)
    author_name = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    judged_at = Column(DateTime(timezone=True), nullable=True)


class EquipmentSetupPhoto(Base):
    """One of a setup's three photos — kept on the archive channel like a
    sending's (`file_id`, `thumb_id`); `data` only until it is relayed, or for
    good where no channel is set."""
    __tablename__ = "equipment_setup_photos"

    id = Column(Integer, primary_key=True)
    setup_id = Column(Integer, ForeignKey("equipment_setups.id", ondelete="CASCADE"), nullable=False, index=True)
    slot = Column(Integer, nullable=False)
    file_id = Column(String, nullable=True)
    thumb_id = Column(String, nullable=True)
    tg_message_id = Column(BigInteger, nullable=True)
    data = Column(LargeBinary, nullable=True)
    sha = Column(String(64), nullable=False, index=True)
    taken_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class EquipmentCheckPhoto(Base):
    """One of a sending's three photos. Kept on the archive channel like every
    proof photo (`file_id`, `thumb_id` — Telegram's ~320 px copy for the lists);
    `data` holds the photo only until it is relayed, or for good where no channel
    is set. `sha` is of the bytes as SENT: a photo this item was sent with before
    is refused."""
    __tablename__ = "equipment_check_photos"

    id = Column(Integer, primary_key=True)
    check_id = Column(Integer, ForeignKey("equipment_checks.id", ondelete="CASCADE"), nullable=False, index=True)
    slot = Column(Integer, nullable=False)             # 0 · 1 · 2, the order they were sent in
    file_id = Column(String, nullable=True)
    thumb_id = Column(String, nullable=True)
    tg_message_id = Column(BigInteger, nullable=True)
    data = Column(LargeBinary, nullable=True)
    sha = Column(String(64), nullable=False, index=True)
    taken_at = Column(DateTime, nullable=True)         # the camera's own clock (EXIF), as written
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class PanelAuditRow(Base):
    """One row of panel.safiabakery.uz's «Минусы» report — ONE checklist
    question that lost points in one inspection (services/panel_audits.py,
    docs/audits.md). `kind` is 'kru' («КРУ Производство», type 10) or 'tech'
    («Технический аудит», type 16). A month of one kind is REPLACED whole on
    every read, so these rows are always the panel's answer as last read."""
    __tablename__ = "panel_audit_rows"
    __table_args__ = (Index("ix_panel_audit_rows_kind_day", "kind", "day"),)

    id = Column(Integer, primary_key=True)
    kind = Column(String(8), nullable=False)
    month = Column(Date, nullable=False)          # the first of the month it was read for
    day = Column(Date, nullable=True)
    workshop_id = Column(Integer, nullable=True)  # the panel's own workshop id
    workshop = Column(String(300), nullable=True)
    inspector = Column(String(200), nullable=True)
    total = Column(Float, nullable=True)          # the inspection's overall %
    rating = Column(Float, nullable=True)         # this question's %
    task_id = Column(Integer, nullable=True)
    task = Column(String(500), nullable=True)
    question_id = Column(Integer, nullable=True)  # the row's data-id
    question = Column(Text, nullable=True)
    comment = Column(Text, nullable=True)
    top = Column(Integer, nullable=True)
    read_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class PanelAuditDay(Base):
    """One audit of the panel's «По дням» report — a workshop's rating on one
    day, 100 % ones too (services/panel_audits.py). The technologists' source
    for a cell's month («Texnologlar auditi», services/tech_audit.py). A month
    of one kind is REPLACED whole on every read, like `panel_audit_rows`."""
    __tablename__ = "panel_audit_days"
    __table_args__ = (Index("ix_panel_audit_days_kind_month", "kind", "month"),)

    id = Column(Integer, primary_key=True)
    kind = Column(String(8), nullable=False)
    month = Column(Date, nullable=False)
    day = Column(Date, nullable=False)
    workshop_id = Column(Integer, nullable=True)  # the panel's own workshop id
    workshop = Column(String(300), nullable=True)
    rating = Column(Float, nullable=False)
    read_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class PanelAuditSection(Base):
    """One inspection SECTION page of the panel (`/task-scheduler/view?id=`,
    a «Минусы» row's `task_id`) as last read for its photos
    (services/panel_audits.py «photos»). Kept apart from `panel_audit_rows`,
    which a read replaces whole: a page is read once, again only while young."""
    __tablename__ = "panel_audit_sections"

    task_id = Column(Integer, primary_key=True)
    day = Column(Date, nullable=True)
    photos = Column(Integer, nullable=False, default=0)
    read_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class PanelAuditPhoto(Base):
    """One photo on a panel inspection question — `question_id` is the
    question's item id, the same as a «Минусы» row's `question_id`; `path` is
    the panel's own file (`/uploads/tasks/…`), served through
    `/api/audits/photo/…`, never copied."""
    __tablename__ = "panel_audit_photos"
    __table_args__ = (Index("ix_panel_audit_photos_question", "question_id"),
                      Index("ix_panel_audit_photos_task", "task_id"),
                      Index("ix_panel_audit_photos_path", "path"))

    id = Column(Integer, primary_key=True)
    task_id = Column(Integer, nullable=False)
    question_id = Column(Integer, nullable=False)
    n = Column(Integer, nullable=False, default=0)   # its place among the question's photos
    path = Column(String(200), nullable=False)


class AuditFine(Base):
    """A technologist's fine on a cell's month of the technical audit
    («Jarimalar», docs/audits.md): `pct` percentage points off the month's
    average, with the reason. A cell's fines in one month add up; the result
    may go below 0 (services/tech_audit.py is THE arithmetic)."""
    __tablename__ = "audit_fines"
    __table_args__ = (Index("ix_audit_fines_month", "month"),)

    id = Column(Integer, primary_key=True)
    month = Column(Date, nullable=False)          # the first of the month it counts in
    cell_id = Column(Integer, nullable=False)     # cells.id — a code may change, the id does not
    code = Column(String(32), nullable=True)      # the cell's code when fined
    pct = Column(Integer, nullable=False)         # whole percentage points off
    reason = Column(Text, nullable=False)
    author_key = Column(String(64), nullable=True)
    author_name = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=True)


# ── «Nuqsonlar» (/defects, 2026-11-30) — a cell's brak per SKU per day ───────
# services/defects.py, routers/defects.py, docs/defects.md. A catalog LINE is
# named by the identity its quantities carry (`pp_calc.daily_key`, the line's
# work centre, `pp_calc.line_keys`), so a defect follows the line exactly as a
# typed ПЛАН does (`production._carry_manual_quantities` carries both).

class DefectName(Base):
    """One defect in the SHARED list every cell picks from. `code` (D01, D02…)
    is given on creation and never changes; an admin may correct `name`, and
    the correction reads everywhere, past days included (same defect).

    `retired_at` takes a name OUT of the list (2026-12-28): nobody can add it
    to a line again, while the days it stood keep reading. `merged_into` names
    the defect a duplicate's rows and counts were moved onto — such a name
    holds nothing any more and is never matched by a typed spelling."""
    __tablename__ = "defect_names"

    id = Column(Integer, primary_key=True)
    code = Column(String(16), nullable=False, unique=True)
    name = Column(String(120), nullable=False)
    created_by_key = Column(String(64), nullable=True)
    created_by_name = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    retired_at = Column(DateTime(timezone=True), nullable=True)
    merged_into = Column(Integer, nullable=True)


class DefectRow(Base):
    """A defect standing on one cell's line over a run of days: from
    `from_date` up to, not including, `to_date` (None = still standing).
    Adding counts from the cell's today on, removing ends it before today, so
    neither ever touches a day already past. A defect removed and added back is
    a second run of the SAME defect. `pos` is the hand-set order of the rows."""
    __tablename__ = "defect_rows"
    __table_args__ = (Index("ix_defect_rows_cell_line", "cell_id", "qty_key", "work_center", "line_key"),)

    id = Column(Integer, primary_key=True)
    cell_id = Column(Integer, ForeignKey("cells.id"), nullable=False)
    qty_key = Column(String, nullable=False)
    work_center = Column(String, nullable=False)
    line_key = Column(String, nullable=False)
    defect_id = Column(Integer, ForeignKey("defect_names.id"), nullable=False)
    from_date = Column(Date, nullable=False)
    to_date = Column(Date, nullable=True)
    pos = Column(Integer, nullable=False, default=0)
    created_by_key = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class DefectCount(Base):
    """How much of one defect one cell's line had on one day, in the line's own
    unit («O'lchov birligi»). A typed 0 is stored — it is the leader's answer
    «none today» (checklist task «Nuqsonlar», 2026-12-22); a cleared value is a
    deleted row."""
    __tablename__ = "defect_counts"
    __table_args__ = (
        UniqueConstraint("cell_id", "qty_key", "work_center", "line_key", "defect_id", "date",
                         name="uq_defect_counts"),
        Index("ix_defect_counts_cell_date", "cell_id", "date"),
    )

    id = Column(Integer, primary_key=True)
    cell_id = Column(Integer, ForeignKey("cells.id"), nullable=False)
    qty_key = Column(String, nullable=False)
    work_center = Column(String, nullable=False)
    line_key = Column(String, nullable=False)
    defect_id = Column(Integer, ForeignKey("defect_names.id"), nullable=False)
    date = Column(Date, nullable=False)
    value = Column(Numeric(14, 1), nullable=False)
    by_key = Column(String(64), nullable=True)
    by_name = Column(String(200), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


# ── «Texnologlar» — the cold rooms' temperature journal (2026-12-04) ──────────
# The ДКК «Журнал температур» brought onto the platform (docs/technologists.md):
# a reading every four hours per cold room, judged against the room's own
# standard; a reading off its standard opens a PROBLEM that is closed by
# corrective actions a manager checks. Locations are codes — department
# (`services/technologists.DEPARTMENTS`), block A / B, floor 0 / 1 / 2 — and a
# camera's free-text name; the words are the browser's.

class TechCameraStandard(Base):
    """The temperature one cold room must hold, °C. A reading is judged against
    the standard in force when it was SAVED (copied onto the reading), so a
    later change never re-judges the past."""
    __tablename__ = "tech_camera_standards"
    __table_args__ = (UniqueConstraint("department", "block", "floor", "camera",
                                       name="uq_tech_camera_standards_place"),)

    id = Column(Integer, primary_key=True)
    department = Column(String(32), nullable=False)
    block = Column(String(2), nullable=False)
    floor = Column(String(2), nullable=False)
    camera = Column(String(80), nullable=False)
    value = Column(Numeric(6, 1), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    updated_by_key = Column(String(64), nullable=True)
    updated_by_name = Column(String(200), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TechMeasurement(Base):
    """One reading: one camera at one control time (`slot`, every four hours,
    Tashkent clock) — never two for the same place and time. `standard` is the
    camera's standard when it was saved (None = none set). `person` is the
    name of the profile that took it, kept through every correction."""
    __tablename__ = "tech_measurements"
    __table_args__ = (
        UniqueConstraint("department", "block", "floor", "camera", "date", "slot",
                         name="uq_tech_measurements_slot"),
        Index("ix_tech_measurements_date", "date", "slot"),
    )

    id = Column(Integer, primary_key=True)
    owner_key = Column(String(64), nullable=True, index=True)
    department = Column(String(32), nullable=False)
    block = Column(String(2), nullable=False)
    floor = Column(String(2), nullable=False)
    camera = Column(String(80), nullable=False)
    date = Column(Date, nullable=False)
    slot = Column(String(5), nullable=False)
    standard = Column(Numeric(6, 1), nullable=True)
    # 2026-12-16: a camera kept on «Sovutish kameralari» (`TechRoom`) is judged
    # by its RANGE, copied here at save like `standard` (which then stays
    # NULL). Both NULL = the single standard, or none.
    standard_low = Column(Numeric(6, 1), nullable=True)
    standard_high = Column(Numeric(6, 1), nullable=True)
    sensor = Column(Numeric(6, 1), nullable=False)
    actual = Column(Numeric(6, 1), nullable=False)
    person = Column(String(200), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    saved_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TechRoom(Base):
    """2026-12-16: a cooling room — «Sovutish kameralari», the register of the
    plant's cold rooms: its place (department · block · floor · `camera`, the
    name a reading types), the number on its door sign («0.11»), the cell that
    works it (`cell_code`, a Verifix code — «8011»), and the RANGE it must hold
    (`low` … `high`, °C — the door sticker's «+2 +4»). A reading at the same
    place is judged by this range instead of `TechCameraStandard`; the range is
    copied onto the reading at save, so a later change never re-judges the
    past. Its photos are `TechFile.room_id`."""
    __tablename__ = "tech_rooms"
    __table_args__ = (UniqueConstraint("department", "block", "floor", "camera",
                                       name="uq_tech_rooms_place"),)

    id = Column(Integer, primary_key=True)
    department = Column(String(32), nullable=False)
    block = Column(String(2), nullable=False)
    floor = Column(String(2), nullable=False)
    camera = Column(String(80), nullable=False)
    number = Column(String(16), nullable=True)
    cell_code = Column(String(16), nullable=True)
    low = Column(Numeric(6, 1), nullable=False)
    high = Column(Numeric(6, 1), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    updated_by_key = Column(String(64), nullable=True)
    updated_by_name = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TechMeasurementRevision(Base):
    """A reading as it stood before one correction — the history is kept, never
    rewritten."""
    __tablename__ = "tech_measurement_revisions"

    id = Column(Integer, primary_key=True)
    measurement_id = Column(Integer, ForeignKey("tech_measurements.id", ondelete="CASCADE"),
                            nullable=False, index=True)
    actor_key = Column(String(64), nullable=True)
    actor_name = Column(String(200), nullable=True)
    changed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    previous = Column(JSONB, nullable=False)


class TechProblem(Base):
    """A reading saved off its standard — one per VERSION of the reading, so a
    correction that is still off opens a new one beside the first. `snapshot`
    is the reading as judged. open → submitted (corrective actions written) →
    closed (a manager checked them, with a comment); a manager may reopen."""
    __tablename__ = "tech_problems"
    __table_args__ = (
        UniqueConstraint("measurement_id", "record_version", name="uq_tech_problems_version"),
        Index("ix_tech_problems_status", "status", "opened_at"),
    )

    id = Column(Integer, primary_key=True)
    measurement_id = Column(Integer, ForeignKey("tech_measurements.id", ondelete="CASCADE"),
                            nullable=False, index=True)
    record_version = Column(Integer, nullable=False)
    owner_key = Column(String(64), nullable=True, index=True)
    snapshot = Column(JSONB, nullable=False)
    status = Column(String(12), nullable=False, default="open")
    version = Column(Integer, nullable=False, default=1)
    review = Column(Text, nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_by_name = Column(String(200), nullable=True)
    opened_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TechAction(Base):
    """One corrective action written on a problem — what was done, by whom,
    with its photos (`TechFile.action_id`)."""
    __tablename__ = "tech_actions"

    id = Column(Integer, primary_key=True)
    problem_id = Column(Integer, ForeignKey("tech_problems.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    author_key = Column(String(64), nullable=True)
    person = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TechProblemEvent(Base):
    """A problem's history line: actions handed in, closed, reopened."""
    __tablename__ = "tech_problem_events"

    id = Column(Integer, primary_key=True)
    problem_id = Column(Integer, ForeignKey("tech_problems.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    actor_name = Column(String(200), nullable=True)
    kind = Column(String(16), nullable=False)
    message = Column(Text, nullable=False, default="")
    at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TechFile(Base):
    """A photo or video on a reading (`measurement_id`, with the reading's
    version it was added at), on a corrective action (`action_id`) or of a
    cooling room (`room_id`). The
    archive-channel copy, like a chat attachment (`LeaderTaskCommentFile`):
    the bytes never live in this database."""
    __tablename__ = "tech_files"

    id = Column(Integer, primary_key=True)
    measurement_id = Column(Integer, ForeignKey("tech_measurements.id", ondelete="CASCADE"),
                            nullable=True, index=True)
    record_version = Column(Integer, nullable=True)
    action_id = Column(Integer, ForeignKey("tech_actions.id", ondelete="CASCADE"),
                       nullable=True, index=True)
    # 2026-12-16: a cooling room's photo («Sovutish kameralari»).
    room_id = Column(Integer, ForeignKey("tech_rooms.id", ondelete="CASCADE"),
                     nullable=True, index=True)
    name = Column(String(255), nullable=False)
    mime = Column(String(160), nullable=True)
    size = Column(Integer, nullable=True)
    file_id = Column(String, nullable=False)
    tg_message_id = Column(BigInteger, nullable=True)
    author_key = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Technologist(Base):
    """A plant technologist and how to reach them — «Texnologlar biriktiruvi»
    (/technologists/cells, docs/technologists.md): the name the platform
    prints, the phone, the shifts they work («1», «1,2,3»; "" = not stated) and,
    when they were picked from the Verifix directory, that person's
    `employee_id` (the way to their «Xodim kartasi»). Seeded once from the
    operator's sheet (`services/tech_cells.SEED`), kept on the page after."""
    __tablename__ = "technologists"

    id = Column(Integer, primary_key=True)
    name = Column(String(120), nullable=False)
    phone = Column(String(20), nullable=False, default="", server_default="")
    shifts = Column(String(8), nullable=False, default="", server_default="")
    employee_id = Column(String(64), nullable=True, index=True)
    updated_by = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TechnologistCell(Base):
    """A technologist answers for a cell. Many to many: one technologist covers
    several cells, and a cell may have two (a shared team, or one per shift)."""
    __tablename__ = "technologist_cells"
    __table_args__ = (UniqueConstraint("technologist_id", "cell_id", name="uq_technologist_cells_pair"),)

    id = Column(Integer, primary_key=True)
    technologist_id = Column(Integer, ForeignKey("technologists.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    cell_id = Column(Integer, ForeignKey("cells.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# ── The Hub task sync (docs/hub-sync.md; contract docs/plan-hub-sync-contract.md) ──
# A task is kept in the contract's own shape: `fields` holds every field by its
# contract key ("title", "owner", "haccp.round", …) exactly as received, and
# `fat` is its fieldUpdatedAt — the wire strings, sent back unchanged so the
# nightly comparison never finds a difference that is only formatting.

class HubTask(Base):
    __tablename__ = "hub_tasks"

    id = Column(Integer, primary_key=True)             # ids.partner = str(id)
    hub_id = Column(String(100), nullable=True, unique=True)
    number = Column(String(100), nullable=True)
    hub_number = Column(String(100), nullable=True)    # the Hub's own number of a task made here
    kind = Column(String(8), nullable=False, default="task", server_default="task")
    origin = Column(String(8), nullable=False)         # the app it was created in
    created_wire = Column(String(40), nullable=False)  # createdAt as received
    fields = Column(JSONB, nullable=False)
    fat = Column(JSONB, nullable=False)
    # "hub" = deleted in the Hub: archived here and no longer synced (a 410).
    deleted_in = Column(String(8), nullable=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)
    # The Hub answered 410 to one of our events: shown as deleted there, never
    # archived for it (only task.deleted or the nightly pull archive).
    hub_refused_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class HubComment(Base):
    """Merged by its UUID, add-only in the contract. Its writer may edit or
    delete it HERE (docs/hub-sync.md, «Editing and deleting one's own comment»):
    a deleted one keeps its row, emptied, so the pull never brings it back."""
    __tablename__ = "hub_comments"

    id = Column(String(36), primary_key=True)
    task_id = Column(Integer, ForeignKey("hub_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    author = Column(JSONB, nullable=False)             # {"name": …}
    text = Column(Text, nullable=False)
    at = Column(String(40), nullable=False)
    # When it was saved HERE (`at` is the writer's clock). NULL = saved before
    # 2026-12-22, when «new» began to be told apart: such a comment is never new.
    added_at = Column(DateTime(timezone=True), nullable=True, default=func.now())
    edited_at = Column(DateTime(timezone=True), nullable=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)


class HubCommentRead(Base):
    """How many of a task's comments one PROFILE has seen — other people's,
    `added_at` set, not deleted. What is past that count is new; a deleted one
    is taken off the count of whoever had seen it (`hub_local.delete_comment`)."""
    __tablename__ = "hub_comment_reads"

    task_id = Column(Integer, ForeignKey("hub_tasks.id", ondelete="CASCADE"), primary_key=True)
    profile_key = Column(String, primary_key=True)
    seen = Column(Integer, nullable=False)


class HubFile(Base):
    """A file's details (FileMeta) — the bytes live in the Hub. A removed file
    keeps its row (`removed_at`), so it is listed in removedFileIds and never
    added back."""
    __tablename__ = "hub_files"

    id = Column(String(36), primary_key=True)
    task_id = Column(Integer, ForeignKey("hub_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    meta = Column(JSONB, nullable=False)
    removed_at = Column(DateTime(timezone=True), nullable=True)
    local_path = Column(String(300), nullable=True)    # the IMS's own copy, when kept


class HubDecision(Base):
    """A HACCP reviewer's decision — add-only, merged by its UUID."""
    __tablename__ = "hub_decisions"

    id = Column(String(36), primary_key=True)
    task_id = Column(Integer, ForeignKey("hub_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    data = Column(JSONB, nullable=False)               # {id, by, action, note, at, round}


class HubHistory(Base):
    """Every change applied to a task, with the app it came from."""
    __tablename__ = "hub_history"

    id = Column(Integer, primary_key=True)
    task_id = Column(Integer, ForeignKey("hub_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(String(36), nullable=True)
    type = Column(String(40), nullable=False)
    origin = Column(String(8), nullable=False)         # hub | partner | pull
    actor = Column(JSONB, nullable=True)
    at = Column(String(40), nullable=True)
    data = Column(JSONB, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class HubMarker(Base):
    """A task deleted in the IMS — erased here, its IDs kept for good."""
    __tablename__ = "hub_markers"

    id = Column(Integer, primary_key=True)
    partner_id = Column(String(100), nullable=False, index=True)
    hub_id = Column(String(100), nullable=True, index=True)
    deleted_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class HubSeenEvent(Base):
    """An eventId already applied — a repeat is answered as a duplicate (≥ 30 days)."""
    __tablename__ = "hub_seen_events"

    event_id = Column(String(36), primary_key=True)
    local_id = Column(String(100), nullable=False)
    seen_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)



class HubOutbox(Base):
    """An IMS change waiting for the Hub's 200 (contract, «Delivery»), written
    in the change's own transaction. `kind` "event" is a POST /events body
    (its `task` ids filled at send time); "upload" a POST /files of the bytes at
    `file_path` (`event` = {"meta"}). A task's items go one at a time, oldest
    first (`hub_sender`). `partner_id` / `hub_id` outlive a task deleted here."""
    __tablename__ = "hub_outbox"

    id = Column(Integer, primary_key=True)
    task_id = Column(Integer, nullable=False, index=True)    # no FK: a deleted task's events still go
    partner_id = Column(String(100), nullable=False)
    hub_id = Column(String(100), nullable=True)
    kind = Column(String(10), nullable=False, default="event", server_default="event")
    event = Column(JSONB, nullable=False)
    file_path = Column(String(300), nullable=True)
    # pending → sent | failed (an admin may retry) | dropped (a 410, a cancelled upload)
    state = Column(String(10), nullable=False, default="pending", server_default="pending", index=True)
    attempts = Column(Integer, nullable=False, default=0, server_default="0")
    next_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_status = Column(Integer, nullable=True)
    last_error = Column(String(300), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    sent_at = Column(DateTime(timezone=True), nullable=True)


# ── «Telegram → Claude» — a person's own Telegram account, reached by Claude
#    through the MCP connector at /api/mcp/telegram (docs/telegram-claude.md) ──

class TgcAccount(Base):
    """One PROFILE's Telegram account, logged in as a userbot (Telethon).

    The session string is SEALED with the profile's own vault key
    (``services/tg_vault.py`` — the server's key before 2026-12-19; a row
    still under it is re-sealed when its person sets a lock) — whoever holds
    it holds the account, so it opens only while the person's lock is open. While a login is under way the phone and Telegram's
    ``phone_code_hash`` wait here (the phone sealed too); once connected only a
    masked phone is kept. ``allow_write`` is the person's own switch: off, every
    tool that sends or changes something is refused (the operator, 2026-12-18:
    a connection starts READ-ONLY). ``entities`` is Telethon's peer cache
    (marked id, access hash, username, phone, name), capped, so a chat id Claude
    was given in one call still resolves in the next."""
    __tablename__ = "tgc_accounts"

    id = Column(Integer, primary_key=True)
    profile_key = Column(String(64), nullable=False, unique=True)
    # pending_code → pending_password → connected | (row deleted on disconnect)
    status = Column(String(20), nullable=False, default="pending_code")
    session_sealed = Column(Text, nullable=True)
    phone_sealed = Column(Text, nullable=True)        # only while logging in
    phone_code_hash = Column(String(100), nullable=True)
    code_sent_at = Column(DateTime(timezone=True), nullable=True)
    phone_masked = Column(String(32), nullable=True)
    tg_user_id = Column(BigInteger, nullable=True)
    tg_username = Column(String(64), nullable=True)
    tg_name = Column(String(200), nullable=True)
    allow_write = Column(Boolean, nullable=False, default=False, server_default=text("false"))
    entities = Column(JSONB, nullable=True)
    connected_at = Column(DateTime(timezone=True), nullable=True)
    last_used_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(String(300), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TgcVault(Base):
    """The LOCK on one profile's Telegram (`services/tg_vault.py`,
    2026-12-19). The session is sealed with the profile's own vault key, which
    the server holds READABLY only while the person has the lock OPEN
    (``open_sealed`` — the key sealed with the server key; wiped on «Yopish»).
    Closed, nothing on the server opens the session. ``fails`` / ``wait_until``
    slow down wrong passphrases."""
    __tablename__ = "tgc_vaults"

    id = Column(Integer, primary_key=True)
    profile_key = Column(String(64), nullable=False, unique=True)
    open_sealed = Column(Text, nullable=True)
    opened_at = Column(DateTime(timezone=True), nullable=True)
    opened_with = Column(Integer, nullable=True)      # tgc_vault_keys.id
    closed_at = Column(DateTime(timezone=True), nullable=True)
    fails = Column(Integer, nullable=False, default=0, server_default=text("0"))
    wait_until = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TgcVaultKey(Base):
    """One way the person opens their lock: a PASSKEY (WebAuthn PRF — the
    secret comes from the device after Face ID / fingerprint) or a PASSPHRASE
    (scrypt). ``wrapped`` is the vault key sealed with what that way derives;
    the derived secret itself is never stored."""
    __tablename__ = "tgc_vault_keys"

    id = Column(Integer, primary_key=True)
    profile_key = Column(String(64), nullable=False, index=True)
    kind = Column(String(12), nullable=False)          # passkey | passphrase
    label = Column(String(120), nullable=True)
    credential_id = Column(String(1400), nullable=True)  # passkey: base64url raw id
    salt = Column(String(64), nullable=False)          # PRF salt / scrypt salt, base64
    wrapped = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_used_at = Column(DateTime(timezone=True), nullable=True)


class TgcExcludedChat(Base):
    """A chat Claude must never see or touch, chosen by the account's person
    (the operator, 2026-12-18: «all chats except excluded»). ``peer_id`` is
    Telethon's marked id (user > 0, basic group < 0, channel -100…)."""
    __tablename__ = "tgc_excluded_chats"
    __table_args__ = (UniqueConstraint("profile_key", "peer_id", name="uq_tgc_excluded"),)

    id = Column(Integer, primary_key=True)
    profile_key = Column(String(64), nullable=False, index=True)
    peer_id = Column(BigInteger, nullable=False)
    title = Column(String(200), nullable=True)
    kind = Column(String(10), nullable=True)        # user | group | channel | bot
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TgcLog(Base):
    """What Claude did on a person's Telegram — one row per tool call: the
    tool, the chat it named, ok or the error. NEVER a message's text."""
    __tablename__ = "tgc_log"

    id = Column(Integer, primary_key=True)
    profile_key = Column(String(64), nullable=False, index=True)
    tool = Column(String(60), nullable=False)
    chat = Column(String(200), nullable=True)
    ok = Column(Boolean, nullable=False, default=True)
    error = Column(String(300), nullable=True)
    ms = Column(Integer, nullable=True)
    client_name = Column(String(120), nullable=True)
    at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)


class McpOAuthClient(Base):
    """An OAuth client that registered itself (RFC 7591) — Claude does, once
    per connector. Its redirect URIs are limited to Claude's own callbacks
    (``mcp_oauth.redirect_ok``)."""
    __tablename__ = "mcp_oauth_clients"

    client_id = Column(String(500), primary_key=True)   # a CIMD client's id is its https URL
    secret_hash = Column(String(64), nullable=True)   # none for a public client
    name = Column(String(120), nullable=True)
    redirect_uris = Column(JSONB, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    fetched_at = Column(DateTime(timezone=True), nullable=True)   # a CIMD document, re-read daily


class McpOAuthCode(Base):
    """An authorization code — minted when a person approves Claude on
    /connect/claude, spent once at the token endpoint, dead in 5 minutes."""
    __tablename__ = "mcp_oauth_codes"

    code_hash = Column(String(64), primary_key=True)
    client_id = Column(String(500), nullable=False)
    profile_key = Column(String(64), nullable=False)
    grant = Column(JSONB, nullable=False)              # the approving session's claims
    redirect_uri = Column(String(500), nullable=False)
    code_challenge = Column(String(128), nullable=False)
    scope = Column(String(200), nullable=True)
    resource = Column(String(300), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used = Column(Boolean, nullable=False, default=False, server_default=text("false"))


class McpOAuthToken(Base):
    """One Claude connection of one profile: an access token (1 h) and its
    refresh token (90 days, rotated on every use), stored as SHA-256 only.
    Revoking it on the page ends the connection at once."""
    __tablename__ = "mcp_oauth_tokens"

    id = Column(Integer, primary_key=True)
    client_id = Column(String(500), nullable=False)
    client_name = Column(String(120), nullable=True)
    profile_key = Column(String(64), nullable=False, index=True)
    grant = Column(JSONB, nullable=False)
    access_hash = Column(String(64), nullable=False, unique=True)
    access_expires_at = Column(DateTime(timezone=True), nullable=False)
    refresh_hash = Column(String(64), nullable=True, unique=True)
    refresh_expires_at = Column(DateTime(timezone=True), nullable=True)
    scope = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_used_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)


class AttestScore(Base):
    """One test result of one person as learn.safiabakery.uz hands it out —
    the best score, passed or not, the attempts (`services/attest_sync.py`
    reads it; docs/attestation.md). The table is a COPY, replaced whole by
    every complete read, so an id does not outlive a read. A record is placed
    under a cell by its `department` (the code it names), else by the Verifix
    directory's cell of the person it names; `cell_id` NULL = placed nowhere."""
    __tablename__ = "attest_scores"

    id          = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    person_key  = Column(String(240), nullable=False, index=True)   # e:<Verifix id> · x:<learn id> · n:<folded name>
    ext_id      = Column(String(80), nullable=True)                  # learn's own id for the person
    employee_id = Column(String(40), nullable=True, index=True)      # the Verifix id, where one was found
    name        = Column(String(200), nullable=False)
    position    = Column(String(20), nullable=True, index=True)      # konditer · lider · brigadir
    level       = Column(String(20), nullable=True)                  # 1_month · 6_months · 1_2_years · leader · brigadir
    section     = Column(String(40), nullable=False, index=True)     # kaizen · food_safety · …
    test        = Column(String(300), nullable=True)                 # the test's own title, if sent
    score       = Column(Float, nullable=True)                       # the best score reached
    max_score   = Column(Float, nullable=True)
    passed      = Column(Boolean, nullable=True)                     # NULL = learn did not say
    attempts    = Column(Integer, nullable=True)
    last_at     = Column(Date, nullable=True)
    department  = Column(String(300), nullable=True)                 # as learn names it
    cell_id     = Column(Integer, nullable=True, index=True)
    cell_code   = Column(String(40), nullable=True)
    unit_id     = Column(Integer, nullable=True, index=True)         # the cell's brigadir (managers.id)
    factory_id  = Column(Integer, nullable=True)
    shift       = Column(Integer, nullable=True)


class AttestRead(Base):
    """One read of learn's attestation scores — when, why, how much, what
    failed and which of the answer's fields were read as what (`notes`). A
    failed read leaves the stored rows as they were."""
    __tablename__ = "attest_reads"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    started_at  = Column(DateTime(timezone=True), server_default=func.now())
    finished_at = Column(DateTime(timezone=True), nullable=True)
    trigger     = Column(String, nullable=True)      # schedule · boot · admin:<name>
    ok          = Column(Boolean, nullable=True)
    error       = Column(Text, nullable=True)
    rows        = Column("n_rows", Integer, nullable=True)
    people      = Column(Integer, nullable=True)
    placed      = Column(Integer, nullable=True)     # people placed under a cell
    notes       = Column(JSONB, nullable=True)       # the field map, departments placed nowhere


# ── «Mailing» — the company mail (mail.safiacorp.uz) inside the IMS, each
#    person's own mailbox over IMAP / SMTP (docs/mailing.md, 2026-12-20) ──

class MailAccount(Base):
    """One PROFILE's own @safiacorp.uz mailbox. IMAP and SMTP sign in with the
    address and password on every connection, so the password is kept SEALED
    (``web_auth.seal_password``) and is never shown to anybody, its owner
    included. ``status`` turns ``auth_failed`` the first time the server
    refuses it, and from then on the platform stops trying it until the owner
    types the password again — the mail server blocks an ADDRESS after a few
    wrong passwords, and every mailbox reaches it from the IMS server's one
    address (docs/mailing.md «One address for everybody»)."""
    __tablename__ = "mail_accounts"

    id = Column(Integer, primary_key=True)
    profile_key = Column(String(64), nullable=False, unique=True)
    email = Column(String(254), nullable=False, index=True)
    password_sealed = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="ok")      # ok | auth_failed
    display_name = Column(String(200), nullable=True)             # the IMS profile's name at connect
    role = Column(String(32), nullable=True)                      # the profile's role at connect
    last_error = Column(String(300), nullable=True)
    connected_at = Column(DateTime(timezone=True), nullable=True)
    last_ok_at = Column(DateTime(timezone=True), nullable=True)
    failed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class MailAuthFail(Base):
    """One password the mail server refused, from this platform — counted per
    profile AND across the platform, so the IMS server's address never reaches
    the server's own block (``services/mailing.py`` «the guard»)."""
    __tablename__ = "mail_auth_fails"

    id = Column(Integer, primary_key=True)
    profile_key = Column(String(64), nullable=False, index=True)
    at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)


class MailDone(Base):
    """A letter its reader marked «Bajarildi» — off «Javobingizni kutmoqda»
    without a reply. Keyed by the letter's Message-ID, which survives a move
    between folders (a UID does not)."""
    __tablename__ = "mail_done"
    __table_args__ = (UniqueConstraint("profile_key", "message_id", name="uq_mail_done"),)

    id = Column(Integer, primary_key=True)
    profile_key = Column(String(64), nullable=False, index=True)
    message_id = Column(String(500), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class MedVisit(Base):
    """«Klinikaga bordi» on «Tibbiy ko'rik» (services/med_check.py): the day a
    worker went to the clinic for the medical check, as their leader,
    brigadir or an admin marked it. ONE standing mark per worker (a new one
    replaces it; «Belgini olib tashlash» deletes it).

    `for_next` is the `next_medical_check_date` Verifix showed when the mark
    was set: the mark applies only while Verifix still shows that date, so
    a new date — the result came — retires it without anybody's hand."""
    __tablename__ = "med_visits"

    id = Column(Integer, primary_key=True)
    employee_id = Column(String(32), nullable=False, unique=True)   # Verifix employee id
    visit_date = Column(Date, nullable=False)
    for_next = Column(Date, nullable=True)
    set_by_key = Column(String(64), nullable=True)
    set_by_name = Column(String(200), nullable=True)
    set_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class MedPlan(Base):
    """«Klinika rejasi» on the «Tibbiy ko'rik» app (services/med_plan.py): the
    day a worker is planned to go to the clinic. ONE standing plan per worker
    (planning again moves it; «Rejadan olib tashlash» deletes it).

    `for_next` is the `next_medical_check_date` Verifix showed when the plan
    was made — like `MedVisit`, the plan stops applying once Verifix shows
    another date. `cell_id` / `factory_id` are where the worker stood that
    day: the clinic's daily capacity is counted per plant, the «at most N a
    day from one cell» limit per cell. `source` «floor» = sent from «Bugun»
    because the worker came to work without a valid check (never refused by a
    capacity), «plan» = placed on the calendar or by «Avto reja»."""
    __tablename__ = "med_plans"

    id = Column(Integer, primary_key=True)
    employee_id = Column(String(32), nullable=False, unique=True)   # Verifix employee id
    plan_date = Column(Date, nullable=False, index=True)
    for_next = Column(Date, nullable=True)
    cell_id = Column(Integer, nullable=True)
    factory_id = Column(Integer, nullable=True)
    source = Column(String(16), nullable=False, server_default="plan")
    set_by_key = Column(String(64), nullable=True)
    set_by_name = Column(String(200), nullable=True)
    set_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class MedDay(Base):
    """One cell's medical-check day on «Tibbiy ko'rik» · «Tahlil»
    (services/med_plan.py `record_day`, every 30 minutes, the day's last
    write standing): its production workers, how many carry a date in
    Verifix, how many hold a valid check, and how many CAME TO WORK that day
    without one — dated (`came_expired`) and with no date (`came_nodate`).
    Kept from 2026-12-21 on; nothing before that day can be rebuilt, since
    Verifix keeps only each worker's current dates."""
    __tablename__ = "med_days"

    day = Column(Date, primary_key=True)
    cell_id = Column(Integer, primary_key=True)
    factory_id = Column(Integer, nullable=True)
    manager_id = Column(Integer, nullable=True)
    leader_id = Column(Integer, nullable=True)
    workers = Column(Integer, nullable=False, server_default="0")
    dated = Column(Integer, nullable=False, server_default="0")
    valid = Column(Integer, nullable=False, server_default="0")
    came = Column(Integer, nullable=False, server_default="0")
    came_expired = Column(Integer, nullable=False, server_default="0")
    came_nodate = Column(Integer, nullable=False, server_default="0")
    at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class MedNoticeSend(Base):
    """One shift-start «Tibbiy ko'rik» notice (services/med_notice.py): a
    leader's list (`kind` «leader», `target_id` = role_profiles.id) or a
    brigadir's (`kind` «unit», `target_id` = managers.id) for one shift day.
    The row is CLAIMED before anything is sent, so a target hears once a day
    whatever the workers and swaps; `listed` = workers named in it, 0 for a
    target with nobody due (nothing was sent then)."""
    __tablename__ = "med_notice_sends"
    __table_args__ = (UniqueConstraint("kind", "target_id", "day", name="uq_med_notice_send"),)

    id = Column(Integer, primary_key=True)
    kind = Column(String(8), nullable=False)
    target_id = Column(Integer, nullable=False)
    day = Column(Date, nullable=False, index=True)
    listed = Column(Integer, nullable=False, server_default="0")
    at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TechCall(Base):
    """One call for a technologist, sent by a cell leader to the Technologists
    module («Safia DNA», `POST /calls/api` — services/tech_calls.py,
    docs/technologists.md «Texnolog chaqirish»). The row is written BEFORE the
    send, so its `external_id` («IMS-<id>») is what every retry repeats and the
    module never makes a second call. The module picks the technologist; what
    it answered (status, who, note) is kept here as its callbacks and our polls
    report it — the newest `event_at` wins."""
    __tablename__ = "tech_calls"

    id = Column(Integer, primary_key=True)
    external_id = Column(String(64), unique=True, nullable=True)
    env = Column(String(8), nullable=False)                 # «test» | «prod» — the server it went to
    profile_key = Column(String(40), nullable=False, index=True)   # who called
    cell_id = Column(Integer, nullable=True, index=True)
    cell_code = Column(String(60), nullable=False)          # ours (cells.verifix_code)
    sent_cell = Column(String(60), nullable=True)           # the code the module knows it by
    direction = Column(String(40), nullable=False)          # the module's direction code
    direction_names = Column(JSONB, nullable=True)          # {ru, uz, en} as the module named it
    shift_number = Column(Integer, nullable=False)
    problem = Column(Text, nullable=False)
    product = Column(String(300), nullable=True)
    urgent = Column(Boolean, nullable=False, server_default="false", default=False)
    requester_name = Column(String(120), nullable=False)
    requester_phone = Column(String(30), nullable=False)
    # The send: pending (not yet / retrying) · sent · failed (refused or given up).
    send_state = Column(String(10), nullable=False, server_default="pending", default="pending")
    send_error = Column(String(300), nullable=True)
    tries = Column(Integer, nullable=False, server_default="0", default=0)
    next_try_at = Column(DateTime(timezone=True), nullable=True)
    # What the module answered.
    token = Column(String(80), nullable=True)
    status = Column(String(16), nullable=True)              # todo · in_progress · done
    technologist = Column(JSONB, nullable=True)             # {id, given_name, family_name} or null
    offered = Column(Integer, nullable=True)                # nobody has it yet: how many were told
    note = Column(Text, nullable=True)                      # the technologist's latest words
    note_by = Column(JSONB, nullable=True)                  # {given_name, family_name, at} — whose, when
    status_url = Column(String(300), nullable=True)
    photo_ids = Column(JSONB, nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    event_at = Column(DateTime(timezone=True), nullable=True)    # the newest change applied
    polled_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
    sent_at = Column(DateTime(timezone=True), nullable=True)
