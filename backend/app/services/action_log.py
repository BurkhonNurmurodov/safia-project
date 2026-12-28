"""THE action register — one row for everything anybody does on this platform.

Six partial trails existed before this module. `capability_uses` records only
what somebody did *through a delegated grant* and returns early for admins;
`capability_audit` covers grants alone; `hr_document_history` one document type;
`leader_task_config_audit` one config path; `concern_escalations` one hand-over;
`user_activity` says a person was in the app and nothing about what they touched.
Between them, an admin uploading attendance, closing a day, deleting a profile,
restoring the database or revealing a browser password left no queryable trace
anywhere on the platform.

## The two writers, and why there are two

``ActionLogMiddleware`` writes an AUTOMATIC row for every mutating HTTP request
(POST/PUT/PATCH/DELETE) under ``/api`` and ``/admin``. It knows the actor, the
route, the outcome, the duration — and nothing about meaning. Its virtue is that
a new endpoint is covered the moment it exists: nobody has to remember anything,
which is exactly the discipline ``capability_uses`` lacked and why it has an
admin-shaped hole in it.

``enrich()`` is called from INSIDE a handler and fills in the same row with what
only the handler knows: the unit's name, the business day, the old→new values,
the operator's stated reason. It never creates a second row, so a request is
always exactly one line in the register. ``enriched`` marks the rows that got
that treatment, so a thin automatic row is never displayed as though it were a
rich one.

``record()`` is the direct door for actions that never ride an HTTP route a
middleware could see: bot taps (``source="bot"`` — a leader closing their day in
Telegram is an action) and scheduled jobs (``source="system"`` — the 09:00
auto-close writes a real change and must say so).

## Rules this module is built on

* **One list.** ``ROUTES`` maps (method, path) → (category, action) in ONE
  place. A mutating route with no entry lands in ``other`` AND is named by
  :func:`unmatched_routes` at boot, so an unclassified endpoint is visible
  rather than silent. Never re-derive a category at a call site.
* **Keys, not sentences.** ``category`` and ``action`` are keys; the tab renders
  them per viewer language through one 4-language table, the way the
  capability-use DMs already do. Names of people, units and targets ARE
  snapshotted — a later rename must not rewrite what the log says happened.
* **Never break the action.** Every path here swallows its own failures. An
  audit row that cannot be written is a warning in the log, never a 500 handed
  to the person whose work it was recording.
* **Off the request path.** Rows go onto a bounded queue and a single daemon
  thread writes them. The middleware is async and a synchronous DB write inside
  it would block the event loop for every other request in flight.
* **Ghost Mode does not apply.** That flag suppresses NOTIFICATIONS. A flag that
  rides the request must never let the audited request silence its own audit —
  the same rule ``capability_alerts`` states. Ghost is RECORDED (a column), not
  obeyed.
"""

import logging
import queue
import re
import threading
import time
from contextvars import ContextVar
from datetime import date as date_t, datetime
from typing import Any, Iterable, Optional

import jwt
from jwt import PyJWTError as JWTError

from app import test_world
from app.config import settings

logger = logging.getLogger(__name__)


# ── the taxonomy ──────────────────────────────────────────────────────────────
# Order is the order the category rail shows them in: the daily rhythm first,
# people and access next, the shop floor and collaboration after that, then the
# tooling, and the irreversible things last. `other` is the honest bucket for a
# route nobody classified yet; `telemetry` exists so the excluded set has a name.

CATEGORIES = (
    "attendance",      # 1  uploads, edits, edit-requests, day close/reopen
    "documents",       # 2  exchanges & HR documents
    "identity",        # 3  users, profiles, roles, page access, capabilities
    "sessions",        # 4  logins, browser credentials
    "org",             # 5  factories, cells, cell hours, idle source
    "leader_config",   # 6  the leader-checklist configuration matrix
    "leader_review",   # 7  proofs, AI review, disputes, late-day
    "shopfloor",       # 8  production, setup times, per-cell idle intervals
    "collab",          # 9  concerns, tasks, comments
    "comms",           # 10 broadcasts, notifications
    "sync_export",     # 11 external refreshes and Excel exports
    "config",          # 12 platform settings, translations, AI model/key
    "danger",          # 13 dump/restore, wipes, mass deletion
    "training",        # 13b the dashboard exam: assignments, starts, results, the bank
    "other",           # 14 mutating route with no entry in ROUTES (+ the undo door's fallback)
)

DANGER = "danger"

OUTCOMES = ("done", "refused", "denied", "error")
# "assistant": a change «Yordamchi» made for the user, through their own
# session, after they pressed Confirm (services/assistant_api.py). The request
# carries a SIGNED run mark, so the label is a fact, not a header anybody can send.
# "ops": the report door (services/ops_door.py) — a Claude session asking
# production a question with its ask key; the person who allowed it is the
# «bot» row beside it.
SOURCES = ("telegram", "web", "bot", "system", "assistant", "ops")


# ── the route table ───────────────────────────────────────────────────────────
# (methods, path template, category, action). `{}` matches one path segment.
# FIRST match wins, so a more specific template must come before its prefix.
# Every mutating route the platform serves is here on purpose (or in _SKIP),
# and the boot check names any that is not: a table with holes is a register
# that quietly loses whole features.

_R: list[tuple[Optional[tuple[str, ...]], str, str, str]] = [
    # ── attendance & the day ──────────────────────────────────────────────────
    (("POST",),   "/api/attendance-batch/verifix",             "attendance", "attendance.verifix_read"),
    (("DELETE",), "/api/attendance-batch/uploads/{}",          "attendance", "attendance.batch_file_removed"),
    (("DELETE",), "/api/attendance-batch/cell-day",            "attendance", "attendance.cell_day_wiped"),
    (("DELETE",), "/api/attendance-batch/supervisor-day",      "attendance", "attendance.unit_day_wiped"),
    (("POST",),   "/api/attendance-batch/rows/{}/revert",      "attendance", "attendance.row_reverted"),
    (("POST",),   "/api/attendance-batch/rows",                "attendance", "attendance.row_added"),
    (("PATCH",),  "/api/attendance-batch/rows/{}",             "attendance", "attendance.row_edited"),
    (("DELETE",), "/api/attendance-batch/rows/{}",             "attendance", "attendance.row_deleted"),
    (("PUT",),    "/api/attendance-batch/cells",               "attendance", "attendance.cells_decided"),
    (("POST",),   "/api/attendance-batch/save",                "attendance", "attendance.draft_saved"),
    (("DELETE",), "/api/attendance-batch",                     "attendance", "attendance.draft_discarded"),
    (("POST",),   "/admin/upload",                             "attendance", "attendance.verifix_uploaded"),
    (("POST",),   "/admin/delete-attendance",                  "attendance", "attendance.day_cleanup"),
    (("POST",),   "/api/admin/exchange-audit/reconcile/repair", "attendance", "attendance.reconcile_repaired"),
    (("POST",),   "/api/staff/attendance/update",              "attendance", "attendance.row_edited"),
    (("POST",),   "/api/staff/attendance/bulk-delete",         "attendance", "attendance.rows_bulk_deleted"),
    (("POST",),   "/api/staff/attendance/delete",              "attendance", "attendance.row_deleted"),
    (("POST",),   "/api/staff/requests/batch/{}/approve",      "attendance", "attendance.request_batch_approved"),
    (("POST",),   "/api/staff/requests/batch/{}/reject",       "attendance", "attendance.request_batch_rejected"),
    (("POST",),   "/api/staff/requests/batch/{}/withdraw",     "attendance", "attendance.request_batch_withdrawn"),
    (("POST",),   "/api/staff/requests/{}/withdraw",           "attendance", "attendance.request_withdrawn"),
    (("POST",),   "/api/staff/requests/{}/approve",            "attendance", "attendance.request_approved"),
    (("POST",),   "/api/staff/requests/{}/reject",             "attendance", "attendance.request_rejected"),
    (("POST",),   "/api/staff/requests/{}/undo",               "attendance", "attendance.request_undone"),
    (("POST",),   "/api/staff/requests",                       "attendance", "attendance.request_filed"),
    (("POST",),   "/api/staff/daily/close",                    "attendance", "attendance.day_closed"),
    (("POST",),   "/api/staff/approvals/reopen",               "attendance", "attendance.day_reopened"),
    (("PUT",),    "/api/staff/cell-placement",                "attendance", "attendance.cells_placed"),
    (("PUT",),    "/api/cell-attendance/registry",             "attendance", "attendance.cell_registry_saved"),

    # ── exchanges & HR documents ──────────────────────────────────────────────
    (("POST",),   "/api/staff/documents/{}/approve",           "documents", "document.approved"),
    (("POST",),   "/api/staff/documents/{}/reject",            "documents", "document.rejected"),
    (("POST",),   "/api/staff/documents/{}/cancel",            "documents", "document.cancelled"),
    (("POST",),   "/api/staff/documents/{}/delete",            "documents", "document.deleted"),
    (("POST",),   "/api/staff/documents/bulk",                 "documents", "document.bulk_decided"),
    (("PUT",),    "/api/staff/documents/{}",                   "documents", "document.edited"),
    (("POST",),   "/api/staff/documents",                      "documents", "document.created"),
    (("POST",),   "/api/staff/tasks/delete",                   "documents", "document.exchange_task_deleted"),
    (("POST",),   "/api/admin/exchange-audit/repair",          "documents", "document.lost_workers_repaired"),

    # ── identity, roles & access ──────────────────────────────────────────────
    (("PATCH",),  "/admin/users/{}/roles/{}",                  "identity", "identity.role_approved"),
    (("POST",),   "/admin/users/{}/roles",                     "identity", "identity.role_added"),
    (("DELETE",), "/admin/users/{}/roles/{}",                  "identity", "identity.role_removed"),
    (("DELETE",), "/admin/users/{}",                           "identity", "identity.user_deleted"),
    (("PUT",),    "/admin/page-access",                        "identity", "identity.page_access_saved"),
    (("PUT",),    "/admin/nav-layout",                         "identity", "identity.nav_layout_saved"),
    (("PUT",),    "/admin/capabilities",                       "identity", "identity.capabilities_saved"),
    (("POST",),   "/admin/capabilities/copy",                  "identity", "identity.capabilities_copied"),
    (("PUT",),    "/admin/special-roles/{}/members",           "identity", "identity.special_member_set"),
    (("DELETE",), "/admin/special-roles/{}/members",           "identity", "identity.special_member_removed"),
    (("PUT",),    "/admin/special-roles/{}",                   "identity", "identity.special_role_edited"),
    (("DELETE",), "/admin/special-roles/{}",                   "identity", "identity.special_role_deleted"),
    (("POST",),   "/admin/special-roles",                      "identity", "identity.special_role_created"),
    (("PUT",),    "/admin/special-depts/{}",                   "identity", "identity.special_dept_edited"),
    (("POST",),   "/api/profiles/admin/switch-role",           "identity", "identity.profile_role_switched"),
    (("POST",),   "/api/profiles/admin/unassign",              "identity", "identity.profile_unassigned"),
    (("POST",),   "/api/profiles/admin/photo",                 "identity", "identity.profile_photo_set"),
    (("DELETE",), "/api/profiles/admin/photo",                 "identity", "identity.profile_photo_removed"),
    (("POST",),   "/api/profiles/registration-options",        "identity", "identity.registration_options_read"),
    (("PUT",),    "/api/profiles/mine",                        "identity", "identity.own_profile_edited"),
    # Cells are an ORG register, not an identity one — but they sit here because
    # `/api/profiles/admin/cells/{id}` matches the generic profile template
    # below, and FIRST match wins. Specific before generic, always.
    (("POST",),   "/api/profiles/admin/cells",                 "org", "org.cell_created"),
    (("POST",),   "/api/profiles/admin/cells/{}/archive",      "org", "org.cell_archived"),
    (("PUT",),    "/api/profiles/admin/cells/{}/manager",      "org", "org.cell_manager_picked"),
    (("PUT",),    "/api/profiles/admin/cells/{}",              "org", "org.cell_edited"),
    (("DELETE",), "/api/profiles/admin/cells/{}",              "org", "org.cell_deleted"),
    (("PUT",),    "/api/profiles/admin/{}/{}",                 "identity", "identity.profile_edited"),
    (("DELETE",), "/api/profiles/admin/{}/{}",                 "identity", "identity.profile_deleted"),
    (("POST",),   "/api/profiles/admin",                       "identity", "identity.profile_created"),
    (("POST",),   "/api/auth/switch-role",                     "identity", "identity.session_role_switched"),
    (("POST",),   "/api/auth/language",                        "identity", "identity.language_changed"),
    (("DELETE",), "/api/auth/roles/{}",                        "identity", "identity.own_role_left"),
    (("DELETE",), "/api/auth/me",                              "identity", "identity.own_account_deleted"),

    # ── sessions & browser credentials ────────────────────────────────────────
    (("POST",),   "/api/auth/webapp",                          "sessions", "session.telegram_login"),
    (("POST",),   "/api/auth/send-start-hint",                 "sessions", "session.start_hint_sent"),
    (("POST",),   "/api/auth/web/login",                       "sessions", "session.web_login"),
    (("POST",),   "/api/auth/web/forgot",                      "sessions", "session.web_password_forgotten"),
    (("POST",),   "/api/auth/web/password",                    "sessions", "session.web_password_changed"),
    (("POST",),   "/api/profiles/admin/web-login/reveal",      "sessions", "weblogin.revealed"),
    (("POST",),   "/api/profiles/admin/web-login/impersonate", "sessions", "weblogin.impersonated"),
    (("POST",),   "/api/auth/web/impersonate",                 "sessions", "session.web_impersonated"),
    (("POST",),   "/api/profiles/admin/web-login/bulk",        "sessions", "weblogin.bulk_created"),
    (("POST",),   "/api/profiles/admin/web-login/toggle",      "sessions", "weblogin.toggled"),
    (("POST",),   "/api/profiles/admin/web-login/revoke",      "sessions", "weblogin.sessions_revoked"),
    (("POST",),   "/api/profiles/admin/web-login",             "sessions", "weblogin.created"),
    (("PUT",),    "/api/profiles/admin/web-login",             "sessions", "weblogin.renamed"),
    (("DELETE",), "/api/profiles/admin/web-login",             "sessions", "weblogin.deleted"),

    # ── org registers ─────────────────────────────────────────────────────────
    (("PUT",),    "/api/factories/reorder/all",                "org", "org.factories_reordered"),
    (("PUT",),    "/api/factories/assign/managers",            "org", "org.factory_units_assigned"),
    (("PUT",),    "/api/factories/assign/shift-managers",      "org", "org.factory_sm_assigned"),
    (("PUT",),    "/api/factories/settings/defaults",          "org", "org.factory_default_set"),
    (("POST",),   "/api/factories",                            "org", "org.factory_created"),
    (("PUT",),    "/api/factories/{}",                         "org", "org.factory_edited"),
    (("DELETE",), "/api/factories/{}",                         "org", "org.factory_deleted"),
    # (the three cell routes live in the identity block above — they have to be
    #  matched BEFORE the generic /api/profiles/admin/{}/{} profile pattern)
    (("PUT",),    "/api/cell-hours/defaults",                  "org", "org.cell_hours_default_set"),
    (("PUT",),    "/api/cell-hours/close-after",               "org", "org.day_close_after_set"),
    (("PUT",),    "/api/cell-hours/bulk",                      "org", "org.cell_hours_set"),
    (("PUT",),    "/api/admin/idle-source/{}",                 "org", "org.idle_source_set"),

    # ── leader-checklist configuration ────────────────────────────────────────
    (("PUT",),    "/admin/leader-tasks/cell",                  "leader_config", "ltask.cell_set"),
    (("PUT",),    "/admin/leader-tasks/leader-cell",           "leader_config", "ltask.leader_cell_set"),
    (("PUT",),    "/admin/leader-tasks/supervisor-batch",      "leader_config", "ltask.unit_batch_set"),
    (("PUT",),    "/admin/leader-tasks/apply-all",             "leader_config", "ltask.applied_to_all"),
    (("PUT",),    "/admin/leader-tasks/column",                "leader_config", "ltask.column_set"),
    (("PUT",),    "/admin/leader-tasks/criteria",              "leader_config", "ltask.criteria_set"),
    (("PUT",),    "/admin/leader-tasks/description",           "leader_config", "ltask.description_set"),
    (("PUT",),    "/admin/leader-tasks/window",                "leader_config", "ltask.window_set"),
    (("PUT",),    "/admin/leader-tasks/deadline",              "leader_config", "ltask.deadline_set"),
    (("PUT",),    "/admin/leader-tasks/date-check",            "leader_config", "ltask.date_check_set"),
    (("PUT",),    "/admin/leader-tasks/time-check",            "leader_config", "ltask.time_check_set"),
    (("PUT",),    "/admin/leader-tasks/day-check",             "leader_config", "ltask.day_check_set"),
    (("PUT",),    "/admin/leader-tasks/date-plus",             "leader_config", "ltask.date_plus_set"),
    (("PUT",),    "/admin/leader-tasks/proof-kind",            "leader_config", "ltask.proof_kind_set"),
    (("PUT",),    "/admin/leader-tasks/unit",                  "leader_config", "ltask.unit_settings_set"),
    (("PUT",),    "/admin/leader-tasks/cell-from",             "leader_config", "ltask.cell_from_set"),
    (("PUT",),    "/admin/leader-tasks/channel",               "leader_config", "ltask.channel_set"),
    # The CATALOG: adding a task, retiring one, changing the reading order.
    # Specific before generic — the compiled patterns are anchored, so
    # "/task" cannot swallow "/task/archive", but the order is what keeps that
    # true if either template ever gains a `{}`. The PUT on the bare path is
    # the RENAME (`put_task`), which is a different act from the POST beside it.
    (("POST",),   "/admin/leader-tasks/task/archive",          "leader_config", "ltask.task_archived"),
    (("PUT",),    "/admin/leader-tasks/task/order",            "leader_config", "ltask.task_reordered"),
    (("POST",),   "/admin/leader-tasks/task",                  "leader_config", "ltask.task_created"),
    (("PUT",),    "/admin/leader-tasks/task",                  "leader_config", "ltask.task_set"),
    (("POST",),   "/admin/leader-tasks/examples",              "leader_config", "ltask.example_added"),
    (("DELETE",), "/admin/leader-tasks/examples/{}",           "leader_config", "ltask.example_removed"),
    (("POST",),   "/admin/leader-tasks/pending/cancel",        "leader_config", "ltask.pending_cancelled"),
    (("POST",),   "/admin/leader-tasks/revert",                "leader_config", "ltask.reverted"),
    (("PUT",),    "/api/leader-tiers",                         "leader_config", "ltask.tiers_set"),
    (("POST",),   "/api/leaders/task-override",                "leader_config", "ltask.task_overridden"),

    # ── leader submissions, AI review & disputes ──────────────────────────────
    # Taking one submitted task back, and choosing which of the two collection
    # layers counts for a leader-day. Both move a SCORE, so they sit with the
    # review actions rather than with the config matrix that shapes them.
    (("POST",),   "/admin/leader-tasks/task/reopen",           "leader_review", "checklist.task_reopened"),
    (("POST",),   "/admin/leader-tasks/day-source",            "leader_review", "checklist.day_source_set"),
    (("POST",),   "/api/leader-proof/photo",                   "leader_review", "proof.photo_taken"),
    (("DELETE",), "/api/leader-proof/photo/{}",                "leader_review", "proof.photo_dropped"),
    (("POST",),   "/api/leader-ai/resolve",                    "leader_review", "ai.verdict_resolved"),
    (("POST",),   "/api/leader-ai/review-now",                 "leader_review", "ai.reviewed_now"),
    (("POST",),   "/api/leader-ai/run",                        "leader_review", "ai.run_started"),
    (("POST",),   "/api/leader-ai/recheck",                    "leader_review", "ai.recheck_queued"),
    (("POST",),   "/api/leader-ai/retry",                      "leader_review", "ai.retried"),
    (("POST",),   "/api/leader-ai/progress/kick",              "leader_review", "ai.drain_kicked"),
    (("POST",),   "/api/leader-ai/progress/cancel",            "leader_review", "ai.run_cancelled"),
    (("POST",),   "/api/leaders/report/{}/dispute",            "leader_review", "dispute.filed"),
    (("POST",),   "/api/leaders/disputes/{}/decide",           "leader_review", "dispute.decided"),
    (("POST",),   "/api/leaders/disputes/{}/undo",             "leader_review", "dispute.undone"),
    (("POST",),   "/api/leaders/late-proofs/{}/decide",       "leader_review", "late_proof.decided"),
    (("POST",),   "/api/leaders/late-proofs/{}/undo",         "leader_review", "late_proof.undone"),
    # The appeal chat (2026-09-26): one conversation per objection / late proof.
    (("POST",),   "/api/leaders/disputes/{}/messages",        "leader_review", "dispute.message"),
    (("PUT",),    "/api/leaders/disputes/{}/messages/{}",     "leader_review", "dispute.message_edited"),
    (("DELETE",), "/api/leaders/disputes/{}/messages/{}",     "leader_review", "dispute.message_deleted"),
    (("POST",),   "/api/leaders/late-proofs/{}/messages",     "leader_review", "late_proof.message"),
    (("PUT",),    "/api/leaders/late-proofs/{}/messages/{}",  "leader_review", "late_proof.message_edited"),
    (("DELETE",), "/api/leaders/late-proofs/{}/messages/{}",  "leader_review", "late_proof.message_deleted"),
    (("POST",),   "/api/leaders/disputes/{}/files/{}/send",   "leader_review", "dispute.file_sent"),
    (("POST",),   "/api/leaders/late-proofs/{}/files/{}/send", "leader_review", "late_proof.file_sent"),
    (("POST",),   "/api/leader-proof/late-photo",              "leader_review", "late_proof.photo_added"),
    # The «Chek-list» tab — the web door into filing the same checklist the bot
    # files, under the bot's own action keys so one Jurnal row means one act
    # whichever door it came through (`details.door` says which).
    (("POST",),   "/api/leader-checklist/answer",              "leader_review", "checklist.task_answered"),
    (("POST",),   "/api/leader-checklist/submit",              "leader_review", "checklist.task_closed"),
    (("POST",),   "/api/leader-checklist/reset",               "leader_review", "checklist.task_reset"),
    (("POST",),   "/api/leader-checklist/close-day",           "leader_review", "checklist.day_closed"),
    (("POST",),   "/api/leader-checklist/finish-day",          "leader_review", "checklist.day_finished"),
    (("POST",),   "/api/leader-checklist/late/start",          "leader_review", "checklist.late_started"),
    (("POST",),   "/api/leader-checklist/late",                "leader_review", "checklist.late_proof_filed"),
    (("DELETE",), "/api/leader-proof/late-photo/{}",           "leader_review", "late_proof.photo_removed"),
    (("POST",),   "/api/leaders/late/{}/decide",               "leader_review", "lateday.decided"),
    (("DELETE",), "/api/leaders/late/{}",                      "leader_review", "lateday.cancelled"),
    (("POST",),   "/api/leaders/late",                         "leader_review", "lateday.requested"),
    (("POST",),   "/api/leaders/exclusions",                   "leader_review", "day.excluded"),
    (("POST",),   "/api/leaders/cutoffs",                      "leader_review", "leader.cutoff_set"),

    # ── shop-floor records ────────────────────────────────────────────────────
    (("POST",),   "/api/production/override",                  "shopfloor", "production.override_set"),
    (("POST",),   "/api/production/wc-override",               "shopfloor", "production.wc_override_set"),
    # «Navbat» — its own keys: readers of override_set take every change for ПЛАН/ФАКТ.
    (("POST",),   "/api/production/priority",                  "shopfloor", "production.priority_set"),
    (("POST",),   "/api/production/sap-line",                  "shopfloor", "production.sap_line_set"),
    # «Reja o'zgarishi» (services/plan_requests)
    (("POST",),   "/api/production/plan-requests",             "shopfloor", "production.plan_requested"),
    (("POST",),   "/api/production/plan-requests/{}/decide",   "shopfloor", "production.plan_request_decided"),
    (("POST",),   "/api/production/plan-requests/{}/cancel",   "shopfloor", "production.plan_request_cancelled"),
    (("POST",),   "/api/production/priority/copy",             "shopfloor", "production.priority_copied"),
    (("POST",),   "/api/production/priority/team",             "shopfloor", "production.priority_reordered"),
    (("POST",),   "/api/production/staffing",                  "shopfloor", "production.staffing_set"),
    # «O'lchov birligi» — the one catalog field a brigadir sets, so it carries a
    # key of its own rather than reading as an admin's catalog edit.
    (("PUT",),    "/api/production/catalog/uom",               "shopfloor", "production.catalog_uom_set"),
    (("PUT",),    "/api/production/catalog/containers",        "shopfloor", "production.catalog_containers_set"),
    # «Zagruzka fayli — SAP kodlari»: the grant's two doors. A line added there
    # IS a catalog line created; a code changed there is an act of its own.
    (("POST",),   "/api/production/catalog/line",              "shopfloor", "production.catalog_created"),
    (("PUT",),    "/api/production/catalog/{}/sap-code",       "shopfloor", "production.catalog_sap_set"),
    (("POST",),   "/api/production/reconciliation",            "shopfloor", "production.reconciliation_set"),
    (("POST",),   "/admin/production/upload",                  "shopfloor", "production.phase_uploaded"),
    (("POST",),   "/admin/production/catalog/import",          "shopfloor", "production.catalog_imported"),
    (("POST",),   "/admin/production/catalog/archive",         "shopfloor", "production.catalog_archived"),
    (("POST",),   "/admin/production/catalog",                 "shopfloor", "production.catalog_created"),
    (("PUT",),    "/admin/production/catalog/bulk",            "shopfloor", "production.catalog_bulk_edited"),
    (("PUT",),    "/admin/production/catalog/{}",              "shopfloor", "production.catalog_edited"),
    (("DELETE",), "/admin/production/catalog/{}",              "shopfloor", "production.catalog_deleted"),
    (("PUT",),    "/admin/production/work-centers/{}",         "shopfloor", "production.work_center_edited"),
    (("PUT",),    "/admin/production/autofill",                "shopfloor", "production.autofill_set"),
    (("PUT",),    "/admin/production/sap-qty",                 "shopfloor", "production.sap_qty_set"),
    (("POST",),   "/api/setup-times/fact/refresh",             "shopfloor", "setup.fact_refreshed"),
    (("POST",),   "/api/setup-times/fact",                     "shopfloor", "setup.fact_saved"),
    (("DELETE",), "/api/setup-times/fact/{}",                  "shopfloor", "setup.fact_deleted"),
    (("POST",),   "/api/setup-times",                          "shopfloor", "setup.standard_created"),
    (("PATCH",),  "/api/setup-times/{}",                       "shopfloor", "setup.standard_edited"),
    (("DELETE",), "/api/setup-times/{}",                       "shopfloor", "setup.standard_deleted"),
    (("POST",),   "/api/idle-cell/intervals",                  "shopfloor", "idle.interval_added"),
    (("PUT",),    "/api/idle-cell/intervals/{}",               "shopfloor", "idle.interval_edited"),
    (("DELETE",), "/api/idle-cell/intervals/{}",               "shopfloor", "idle.interval_deleted"),
    (("DELETE",), "/api/idle-cell/{}",                         "shopfloor", "idle.entry_deleted"),
    (("PUT",),    "/api/kelish/mark",                          "attendance", "kelish.mark_set"),
    (("PUT",),    "/api/kelish/kind",                          "leader_config", "kelish.kind_set"),
    (("POST",),   "/api/kelish/workers/remove",                "attendance", "kelish.workers_removed"),
    (("POST",),   "/api/kelish/workers",                       "attendance", "kelish.worker_added"),
    (("POST",),   "/api/equipment-clean/{}/send",              "shopfloor", "equipment_clean.sent"),
    (("POST",),   "/api/equipment-clean/{}/setup",             "config", "equipment_clean.setup_sent"),
    (("PUT",),    "/api/equipment-clean/times",                "config", "equipment_clean.times_set"),
    (("PUT",),    "/api/defects/count",                        "shopfloor", "defects.count_set"),
    (("POST",),   "/api/defects/rows/remove",                  "shopfloor", "defects.row_removed"),
    (("PUT",),    "/api/defects/rows/order",                   "shopfloor", "defects.rows_ordered"),
    (("POST",),   "/api/defects/rows",                         "shopfloor", "defects.row_added"),
    (("PUT",),    "/api/defects/names/{}",                     "shopfloor", "defects.name_edited"),

    # ── concerns, tasks & comments ────────────────────────────────────────────
    (("POST",),   "/api/concerns/{}/escalate",                 "collab", "concern.escalated"),
    (("POST",),   "/api/concerns/{}/comments",                 "collab", "concern.comment_added"),
    (("PUT",),    "/api/concerns/{}/comments/{}",              "collab", "concern.comment_edited"),
    (("DELETE",), "/api/concerns/{}/comments/{}",              "collab", "concern.comment_deleted"),
    (("POST",),   "/api/concerns",                             "collab", "concern.created"),
    # A WORKER filing from the shop-floor PC (/cell-concerns). The session is
    # the leader's, so the actor column names them; the worker is in details.
    (("POST",),   "/api/cell-concerns",                        "collab", "concern.worker_filed"),
    (("PUT",),    "/api/concerns/{}",                          "collab", "concern.edited"),
    (("DELETE",), "/api/concerns/{}",                          "collab", "concern.deleted"),
    (("POST",),   "/api/tasks/{}/remind",                      "collab", "task.reminded"),
    (("POST",),   "/api/tasks/{}/comments/files/{}/send",      "collab", "task.file_sent"),
    (("PATCH",),  "/api/tasks/{}/status",                      "collab", "task.status_changed"),
    (("PATCH",),  "/api/tasks/{}/priority",                    "collab", "task.priority_changed"),
    (("POST",),   "/api/tasks/{}/comments",                    "collab", "task.comment_added"),
    (("PUT",),    "/api/tasks/{}/comments/{}",                 "collab", "task.comment_edited"),
    (("DELETE",), "/api/tasks/{}/comments/{}",                 "collab", "task.comment_deleted"),
    (("POST",),   "/api/tasks",                                "collab", "task.created"),
    (("PUT",),    "/api/tasks/{}",                             "collab", "task.edited"),
    (("DELETE",), "/api/tasks/{}",                             "collab", "task.deleted"),
    # Brigadir tasks — the same board one tier up (shift manager → brigadir).
    # Distinct action keys so the register can tell which tier a change was on;
    # the "{}/comments/{}" shapes must stay ABOVE the "{}" ones, first match wins.
    (("POST",),   "/api/brigadir-tasks/{}/remind",             "collab", "btask.reminded"),
    (("POST",),   "/api/brigadir-tasks/{}/comments/files/{}/send", "collab", "btask.file_sent"),
    (("POST",),   "/api/shift-manager-tasks/{}/comments/files/{}/send", "collab", "smtask.file_sent"),
    (("PATCH",),  "/api/brigadir-tasks/{}/status",             "collab", "btask.status_changed"),
    (("PATCH",),  "/api/brigadir-tasks/{}/priority",           "collab", "btask.priority_changed"),
    (("POST",),   "/api/brigadir-tasks/{}/comments",           "collab", "btask.comment_added"),
    (("PUT",),    "/api/brigadir-tasks/{}/comments/{}",        "collab", "btask.comment_edited"),
    (("DELETE",), "/api/brigadir-tasks/{}/comments/{}",        "collab", "btask.comment_deleted"),
    (("POST",),   "/api/brigadir-tasks",                       "collab", "btask.created"),
    (("PUT",),    "/api/brigadir-tasks/{}",                    "collab", "btask.edited"),
    (("DELETE",), "/api/brigadir-tasks/{}",                    "collab", "btask.deleted"),
    # Shift-manager tasks — the tier above (top manager → shift manager), same
    # shapes, same order rule.
    (("PATCH",),  "/api/shift-manager-tasks/{}/status",        "collab", "smtask.status_changed"),
    (("PATCH",),  "/api/shift-manager-tasks/{}/priority",      "collab", "smtask.priority_changed"),
    (("POST",),   "/api/shift-manager-tasks/{}/comments",      "collab", "smtask.comment_added"),
    (("PUT",),    "/api/shift-manager-tasks/{}/comments/{}",   "collab", "smtask.comment_edited"),
    (("DELETE",), "/api/shift-manager-tasks/{}/comments/{}",   "collab", "smtask.comment_deleted"),
    (("POST",),   "/api/shift-manager-tasks",                  "collab", "smtask.created"),
    (("PUT",),    "/api/shift-manager-tasks/{}",               "collab", "smtask.edited"),
    (("DELETE",), "/api/shift-manager-tasks/{}",               "collab", "smtask.deleted"),
    (("POST",),   "/api/comments",                             "collab", "comment.added"),
    (("PUT",),    "/api/comments/{}",                          "collab", "comment.edited"),
    (("DELETE",), "/api/comments/{}",                          "collab", "comment.deleted"),

    # ── communication ─────────────────────────────────────────────────────────
    # «Ta'lim» video lessons. Publishing DMs a chosen slice of the plant, so it
    # belongs beside the broadcast rows rather than under a content category.
    # «Imtihon» — the dashboard exam (routers/exam.py).
    (("POST",),   "/api/exam/attempts/{}/start",               "training", "exam.started"),
    (("POST",),   "/api/exam/attempts/{}/submit",              "training", "exam.submitted"),
    (("POST",),   "/api/exam/practice/start",                  "training", "exam.practice"),
    (("POST",),   "/api/exam/practice/reset",                  "training", "exam.practice"),
    (("POST",),   "/admin/exam/assign",                        "training", "exam.assigned"),
    (("POST",),   "/admin/exam/attempts/{}/cancel",            "training", "exam.cancelled"),
    (("PUT",),    "/admin/exam/tasks",                         "training", "exam.bank_changed"),
    (("POST",),   "/admin/exam/results.xlsx",                  "sync_export", "export.exam"),
    # «Nomzodlarni baholash» — the supervisor-candidate panel
    # (routers/assessment.py). The per-question and feedback autosaves live
    # under /api/assessment/draft/ and are skipped: the submit is the act.
    (("POST",),   "/api/assessment/questions",                 "training", "assessment.questions_added"),
    (("PUT",),    "/api/assessment/questions/{}",              "training", "assessment.question_edited"),
    (("POST",),   "/api/assessment/questions/{}/archive",      "training", "assessment.question_archived"),
    (("POST",),   "/api/assessment/assessments",               "training", "assessment.created"),
    (("PUT",),    "/api/assessment/assessments/{}",            "training", "assessment.edited"),
    (("POST",),   "/api/assessment/assessments/{}/seat",       "training", "assessment.seat_taken"),
    (("DELETE",), "/api/assessment/assessments/{}/seats/{}",   "training", "assessment.seat_released"),
    (("POST",),   "/api/assessment/assessments/{}/submit",     "training", "assessment.submitted"),
    (("POST",),   "/api/assessment/assessments/{}/close",      "training", "assessment.closed"),
    (("POST",),   "/api/assessment/assessments/{}/redraw",     "training", "assessment.redrawn"),
    (("DELETE",), "/api/assessment/assessments/{}",            "training", "assessment.deleted"),
    (("DELETE",), "/api/assessment/samples",                   "training", "assessment.samples_deleted"),
    # «Materiallar» — the files people prepare from (2026-11-21), on «Ta'lim»
    # from 2026-12-07 (routers/education_materials.py). The rows written
    # before the move keep their `assessment.material_*` actions, still worded.
    (("POST",),   "/api/education/materials/{}/send",          "training", "education.material_sent"),
    (("POST",),   "/api/education/materials/complete",         "training", "education.material_added"),
    (("POST",),   "/api/education/materials/link",             "training", "education.material_added"),
    (("POST",),   "/api/education/materials",                  "training", "education.material_added"),
    (("PUT",),    "/api/education/materials/{}",               "training", "education.material_edited"),
    (("DELETE",), "/api/education/materials/{}",               "training", "education.material_deleted"),
    # «Xodim kartasi» (routers/people.py) — the honours register is the page's
    # one write; everything else on the card is a read.
    (("POST",),   "/api/people/{}/honours",                    "collab", "people.honour_added"),
    (("DELETE",), "/api/people/{}/honours/{}",                 "collab", "people.honour_removed"),
    (("POST",),   "/api/education/public-link/rotate",         "training", "education.public_link_replaced"),
    (("POST",),   "/api/education/lessons",                    "comms", "education.lesson_created"),
    (("PUT",),    "/api/education/lessons/{}",                 "comms", "education.lesson_edited"),
    (("DELETE",), "/api/education/lessons/{}",                 "comms", "education.lesson_archived"),
    (("POST",),   "/api/education/lessons/{}/restore",         "comms", "education.lesson_restored"),
    # The wizard's live preview of a pasted link — parses it and asks the
    # provider whether the video is private. Changes nothing, but it is an
    # admin's request reaching outside, so it is recorded like a probe.
    (("POST",),   "/api/education/resolve",                    "comms", "education.link_checked"),
    (("POST",),   "/api/education/report.xlsx",                "sync_export", "export.education"),
    # Telemetry, not an action: a viewer opening a lesson (/seen/) and the
    # player flushing what it played (/progress, every 15 s) would drown the
    # register. Deliberately unclassified is wrong (it would land in "other"),
    # so both are named and pointed at the excluded set instead.
    (("POST",),   "/api/broadcast/send-draft",                 "comms", "broadcast.draft_sent"),
    (("POST",),   "/api/broadcast/send",                       "comms", "broadcast.sent"),
    (("POST",),   "/api/broadcast/test",                       "comms", "broadcast.tested"),
    (("POST",),   "/api/broadcast/{}/retry",                   "comms", "broadcast.retried"),
    (("POST",),   "/api/broadcast/{}/cancel",                  "comms", "broadcast.cancelled"),
    (("POST",),   "/api/broadcast/emojis",                     "comms", "broadcast.emoji_added"),
    (("DELETE",), "/api/broadcast/emojis/{}",                  "comms", "broadcast.emoji_removed"),
    (("POST",),   "/api/notifications",                        "comms", "notification.created"),
    (("DELETE",), "/api/notifications/{}",                     "comms", "notification.deleted"),
    (("PUT",),    "/api/notifications/prefs",                  "comms", "notification.prefs_saved"),
    (("POST",),   "/api/push/test",                            "comms", "notification.push_test"),
    (("POST",),   "/api/production/trudoyomkost/call-notify",  "comms", "notification.workers_called"),

    # ── external sync & exports ───────────────────────────────────────────────
    (("PUT",),    "/admin/sheet-sources/{}",                   "sync_export", "sync.sheet_source_set"),
    (("POST",),   "/admin/refresh-sheet/{}",                   "sync_export", "sync.sheet_refreshed"),
    (("POST",),   "/api/quality/refresh",                      "sync_export", "sync.quality_refreshed"),
    (("POST",),   "/api/kaizen/refresh",                       "sync_export", "sync.kaizen_refreshed"),
    (("POST",),   "/api/arc/refresh",                          "sync_export", "sync.arc_refreshed"),
    (("POST",),   "/api/admin/verifix/test",                   "sync_export", "sync.verifix_tested"),
    (("POST",),   "/api/admin/verifix/parity",                 "sync_export", "sync.verifix_parity"),
    (("POST",),   "/api/admin/verifix-sync/tie-run",           "org", "org.verifix_tie_run_started"),
    (("POST",),   "/api/admin/verifix-sync/pass",              "org", "org.verifix_pass_started"),
    (("POST",),   "/api/admin/verifix-sync/tie",               "org", "org.verifix_tied"),
    (("POST",),   "/api/admin/verifix-sync/items/{}/apply",    "org", "org.verifix_item_applied"),
    (("POST",),   "/api/admin/verifix-sync/items/{}/dismiss",  "org", "org.verifix_item_dismissed"),
    (("PUT",),    "/api/admin/verifix-sync/mode",              "config", "config.verifix_sync_mode"),
    (("PUT",),    "/api/admin/verifix-sync/caps",              "config", "config.verifix_sync_caps"),
    (("POST",),   "/api/staff-live/attendance/export",         "sync_export", "export.staff_live"),
    (("POST",),   "/api/workers/demographics/refresh",         "sync_export", "sync.workforce_read"),
    (("PUT",),    "/api/turnover/exclusions",                  "config", "config.turnover_exclusions_saved"),
    (("POST",),   "/api/leaders-kpi/export.xlsx",              "sync_export", "export.leaders_kpi"),
    (("POST",),   "/api/leaders-kpi/recalc",                   "sync_export", "sync.kpi_recalc"),
    (("POST",),   "/api/brigadirs-kpi/export.xlsx",            "sync_export", "export.brigadirs_kpi"),
    (("POST",),   "/api/audit-table/export.xlsx",              "sync_export", "export.audit_table"),
    # «Hisobotlar» — the period report as a document. One route, whichever
    # format the path names (pdf | docx | xlsx).
    (("POST",),   "/api/reports/export.{}",                    "sync_export", "export.reports"),
    (("POST",),   "/api/leaderboard/export.xlsx",              "sync_export", "export.leaderboard"),
    (("PUT",),    "/api/leaderboard/rule",                     "config", "config.brigadir_rule_saved"),
    (("POST",),   "/api/ontime/read",                          "sync_export", "sync.ontime_read"),
    (("POST",),   "/api/brak/read",                            "sync_export", "sync.brak_read"),
    (("POST",),   "/api/brak/export.xlsx",                     "sync_export", "export.brak"),
    (("POST",),   "/api/trello/read",                          "sync_export", "sync.trello_read"),
    (("POST",),   "/api/admin/trello/test",                    "sync_export", "sync.trello_tested"),
    (("POST",),   "/api/admin/trello/boards",                  "config", "config.trello_board_added"),
    (("PUT",),    "/api/admin/trello/boards/{}",               "config", "config.trello_board_set"),
    (("DELETE",), "/api/admin/trello/boards/{}",               "config", "config.trello_board_removed"),
    (("PUT",),    "/api/admin/trello",                         "config", "config.trello_saved"),
    (("PUT",),    "/admin/hr-contact",                         "config", "config.hr_contact_saved"),
    (("POST",),   "/api/api-tokens",                           "config", "config.api_token_made"),
    (("DELETE",), "/api/api-tokens/{}",                        "config", "config.api_token_revoked"),
    (("POST",),   "/api/admin/ovens",                          "config", "config.oven_added"),
    (("PUT",),    "/api/admin/ovens/{}",                       "config", "config.oven_set"),
    (("DELETE",), "/api/admin/ovens/{}",                       "config", "config.oven_removed"),
    (("PUT",),    "/api/admin/notion-tracker/token",           "config", "config.notion_tracker_token_set"),
    (("PUT",),    "/api/admin/notion-tracker/notion-token",    "config", "config.notion_tracker_notion_token_set"),
    (("POST",),   "/api/admin/notion-tracker/preview",         "comms", "notification.notion_preview"),
    (("PUT",),    "/api/admin/notion-tracker",                 "config", "config.notion_tracker_saved"),
    (("PUT",),    "/api/category-compliance/rule",             "config", "config.category_rule_saved"),
    (("POST",),   "/api/category-compliance/hr",               "config", "config.category_hr_loaded"),
    # «Verifix to'g'irlash · Jonli» (lab) — /api/staff's twin over the live
    # Verifix read (routers/staff_live.py). Its own keys, so the register never
    # files a lab document as a real one. Specific shapes stay above generic.
    (("POST",),   "/api/staff-live/attendance/bulk-delete",    "attendance", "lab.live_rows_deleted"),
    (("POST",),   "/api/staff-live/requests/batch/{}/approve", "attendance", "lab.live_request_batch_approved"),
    (("POST",),   "/api/staff-live/requests/batch/{}/reject",  "attendance", "lab.live_request_batch_rejected"),
    (("POST",),   "/api/staff-live/requests/batch/{}/withdraw", "attendance", "lab.live_request_batch_withdrawn"),
    (("POST",),   "/api/staff-live/requests/{}/withdraw",      "attendance", "lab.live_request_withdrawn"),
    (("POST",),   "/api/staff-live/requests/{}/approve",       "attendance", "lab.live_request_approved"),
    (("POST",),   "/api/staff-live/requests/{}/reject",        "attendance", "lab.live_request_rejected"),
    (("POST",),   "/api/staff-live/requests/{}/undo",          "attendance", "lab.live_request_undone"),
    (("POST",),   "/api/staff-live/daily/clock-fix",           "attendance", "lab.live_clock_fixed"),
    (("POST",),   "/api/staff-live/daily/close",               "attendance", "lab.live_day_closed"),
    (("POST",),   "/api/staff-live/approvals/reopen",          "attendance", "lab.live_day_reopened"),
    (("PUT",),    "/api/staff-live/cell-placement",            "attendance", "lab.live_cells_placed"),
    (("POST",),   "/api/staff-live/documents/{}/approve",      "documents", "lab.live_document_approved"),
    (("POST",),   "/api/staff-live/documents/{}/reject",       "documents", "lab.live_document_rejected"),
    (("POST",),   "/api/staff-live/documents/{}/cancel",       "documents", "lab.live_document_cancelled"),
    (("POST",),   "/api/staff-live/documents/{}/delete",       "documents", "lab.live_document_deleted"),
    (("POST",),   "/api/staff-live/documents/bulk",            "documents", "lab.live_document_bulk"),
    (("PUT",),    "/api/staff-live/documents/{}",              "documents", "lab.live_document_edited"),
    (("POST",),   "/api/staff-live/documents",                 "documents", "lab.live_document_created"),
    (("POST",),   "/api/staff-live/tasks/delete",              "documents", "document.exchange_task_deleted"),
    (("POST",),   "/api/arc/export.xlsx",                      "sync_export", "export.arc"),
    (("POST",),   "/api/arc-legacy/refresh",                   "sync_export", "sync.arc_legacy_refreshed"),
    (("POST",),   "/api/arc-legacy/probe",                     "sync_export", "sync.arc_legacy_probed"),
    (("POST",),   "/api/arc-legacy/export.xlsx",               "sync_export", "export.arc_legacy"),
    (("POST",),   "/api/quality/export.xlsx",                  "sync_export", "export.quality"),
    (("POST",),   "/api/admin/equipment/export.xlsx",          "sync_export", "export.equipment"),
    (("POST",),   "/api/med-check/export.xlsx",                "sync_export", "export.med_check"),
    (("POST",),   "/api/concerns/export.xlsx",                 "sync_export", "export.concerns"),
    (("POST",),   "/api/concerns/export.pptx",                 "sync_export", "export.concerns_deck"),
    (("POST",),   "/api/production/export.xlsx",               "sync_export", "export.production"),
    (("POST",),   "/api/production/table.xlsx",                "sync_export", "export.production_table"),
    (("POST",),   "/api/zagruzka/export.xlsx",                 "sync_export", "export.zagruzka"),
    (("POST",),   "/api/downtime/cell-detail/export.xlsx",     "sync_export", "export.ojidaniya_detail"),
    (("POST",),   "/api/downtime/export.xlsx",                 "sync_export", "export.ojidaniya"),
    (("POST",),   "/api/downtime/export.pptx",                 "sync_export", "export.ojidaniya_deck"),
    (("POST",),   "/api/downtime/matrix.xlsx",                 "sync_export", "export.ojidaniya_matrix"),
    (("POST",),   "/api/downtime/cost.xlsx",                   "sync_export", "export.ojidaniya_cost"),
    # WHO answers for a waiting category. `config`, not `org`: it changes what a
    # role may read, which is a setting about the platform, not a fact about a
    # person's post.
    (("PUT",),    "/api/idle-owner/admin/owners",              "config", "config.idle_owner_saved"),
    (("POST",),   "/api/container-flow/requests/bulk",         "shopfloor", "containers.requests_made"),
    (("POST",),   "/api/container-flow/requests",              "shopfloor", "containers.request_made"),
    (("POST",),   "/api/container-flow/requests/{}/accept",    "shopfloor", "containers.request_accepted"),
    (("POST",),   "/api/container-flow/requests/{}/assign",    "shopfloor", "containers.request_assigned"),
    (("POST",),   "/api/container-flow/requests/{}/deliver",   "shopfloor", "containers.request_delivered"),
    (("POST",),   "/api/container-flow/send-areas",            "config", "config.container_send_area_added"),
    (("PUT",),    "/api/container-flow/send-areas/{}",         "config", "config.container_send_area_saved"),
    (("DELETE",), "/api/container-flow/send-areas/{}",         "config", "config.container_send_area_removed"),
    (("POST",),   "/api/container-flow/requests/{}/cancel",    "shopfloor", "containers.request_cancelled"),
    (("POST",),   "/api/container-flow/requests/{}/receive",   "shopfloor", "containers.request_received"),
    (("DELETE",), "/api/container-flow/requests/{}",           "shopfloor", "containers.request_deleted"),
    (("PUT",),    "/api/container-flow/requests/{}",           "shopfloor", "containers.request_edited"),
    (("POST",),   "/api/container-flow/stock",                 "shopfloor", "containers.stock_recorded"),
    (("POST",),   "/api/container-flow/extras/{}/cancel",      "shopfloor", "containers.extra_cancelled"),
    (("POST",),   "/api/container-flow/extras/{}/approve",     "shopfloor", "containers.extra_approved"),
    (("POST",),   "/api/container-flow/extras/{}/reject",      "shopfloor", "containers.extra_rejected"),
    (("POST",),   "/api/container-flow/extras",                "shopfloor", "containers.extra_asked"),
    (("PUT",),    "/api/container-flow/settings",              "config", "config.container_flow_saved"),
    (("POST",),   "/api/container-flow/report.xlsx",           "sync_export", "export.container_flow"),
    (("POST",),   "/api/idle-solutions",                       "collab", "idle.solution_added"),
    (("PUT",),    "/api/idle-solutions/{}",                    "collab", "idle.solution_edited"),
    (("PUT",),    "/api/downtime/wage-rates",                  "config", "config.wage_rate_saved"),
    (("POST",),   "/api/profiles/admin/cells/export.xlsx",     "sync_export", "export.cells"),
    (("POST",),   "/api/admin/exchange-audit/export.xlsx",     "sync_export", "export.exchange_audit"),
    (("POST",),   "/api/staff/attendance/export",              "sync_export", "export.attendance"),
    (("POST",),   "/api/admin/logs/export.xlsx",               "sync_export", "export.action_log"),
    # The undo door. Its row is re-badged by `action_undo` to the INVERSE action
    # (undoing a day-close IS a re-open, and belongs under Attendance), so this
    # entry is only what a refusal that never reached a plan falls back to.
    (("POST",),   "/api/admin/logs/{}/undo",                   "other", "log.undo_refused"),

    # ── platform configuration ────────────────────────────────────────────────
    (("PUT",),    "/admin/settings",                           "config", "config.settings_saved"),
    (("POST",),   "/api/android/publish",                      "config", "config.android_published"),
    (("PUT",),    "/api/production/trudoyomkost/autocall",      "config", "config.autocall_set"),
    (("PUT",),    "/api/admin/translations",                   "config", "config.translation_saved"),
    (("POST",),   "/api/admin/translations/keys",              "config", "config.translation_key_added"),
    (("POST",),   "/api/admin/translations/languages",         "config", "config.language_added"),
    # The «AI kalitlari» tab (routers/ai_admin.py): every AI key, and which
    # key + model each feature runs on. The value never reaches a row — the
    # provider, the last four characters and the LENGTH do.
    (("POST",),   "/api/admin/ai/keys/{}/test",                "config", "config.ai_key_tested"),
    (("POST",),   "/api/admin/ai/keys",                        "config", "config.ai_key_added"),
    (("PUT",),    "/api/admin/ai/keys/{}",                     "config", "config.ai_key_renamed"),
    (("DELETE",), "/api/admin/ai/keys/{}",                     "config", "config.ai_key_deleted"),
    (("PUT",),    "/api/admin/ai/features/{}",                 "config", "config.ai_feature_set"),
    (("PUT",),    "/api/admin/verifix",                        "config", "config.verifix_saved"),
    (("PUT",),    "/api/admin/tasker/cells",                   "config", "config.tasker_cells_set"),
    # «Kaizen ilovasi» → «Odamlar»: a person the Kaizen app names tied to
    # their Verifix record by hand, or that tie taken away (kaizen_people.tie).
    (("PUT",),    "/api/admin/kaizen-app/people/tie",          "org", "org.kaizen_person_tied"),
    # The «Hub» card (routers/hub_sync.py): key B's LENGTH reaches the row, never the key.
    (("PUT",),    "/api/admin/hub",                            "config", "config.hub_saved"),
    (("POST",),   "/api/admin/hub/key",                        "config", "config.hub_key_rotated"),
    (("POST",),   "/api/admin/hub/test",                       "config", "config.hub_tested"),
    (("POST",),   "/api/admin/hub/pull",                       "config", "config.hub_pulled"),
    (("POST",),   "/api/admin/hub/outbox/{}/retry",            "config", "config.hub_resent"),
    (("POST",),   "/api/hub-tasks/{}/files/{}/remove",         "collab", "hub_task.file_removed"),
    (("POST",),   "/api/hub-tasks/{}/files",                   "collab", "hub_task.file_added"),
    (("POST",),   "/api/hub-tasks/{}/status",                  "collab", "hub_task.status_changed"),
    (("POST",),   "/api/hub-tasks/{}/comments",                "collab", "hub_task.commented"),
    (("PUT",),    "/api/hub-tasks/{}/comments/{}",             "collab", "hub_task.comment_edited"),
    (("DELETE",), "/api/hub-tasks/{}/comments/{}",             "collab", "hub_task.comment_deleted"),
    (("POST",),   "/api/hub-tasks/{}/archive",                 "collab", "hub_task.archived"),
    (("POST",),   "/api/hub-tasks/{}/delete",                  "collab", "hub_task.deleted"),
    (("PATCH",),  "/api/hub-tasks/{}",                         "collab", "hub_task.updated"),
    (("POST",),   "/api/hub-tasks",                            "collab", "hub_task.created"),

    # «Telegram → Claude» (routers/tg_claude.py): the person's own account and
    # Claude's access to it. What Claude does is in `tgc_log`, not here.
    (("POST",),   "/api/tg-claude/login/start",                "sessions", "tgc.login_started"),
    (("POST",),   "/api/tg-claude/login/code",                 "sessions", "tgc.code_entered"),
    (("POST",),   "/api/tg-claude/login/password",             "sessions", "tgc.password_entered"),
    (("POST",),   "/api/tg-claude/login/cancel",               "sessions", "tgc.login_cancelled"),
    (("POST",),   "/api/tg-claude/disconnect",                 "sessions", "tgc.disconnected"),
    (("POST",),   "/api/tg-claude/oauth/approve",              "sessions", "tgc.claude_answered"),
    (("DELETE",), "/api/tg-claude/connections/{}",             "sessions", "tgc.claude_revoked"),
    (("PUT",),    "/api/tg-claude/write",                      "config", "tgc.write_set"),
    (("PUT",),    "/api/tg-claude/excluded",                   "config", "tgc.excluded_set"),
    (("PUT",),    "/api/tg-claude/api",                        "config", "tgc.api_saved"),
    (("POST",),   "/api/tg-claude/vault/keys",                 "sessions", "tgc.vault_key_added"),
    (("DELETE",), "/api/tg-claude/vault/keys/{}",              "sessions", "tgc.vault_key_removed"),
    (("POST",),   "/api/tg-claude/vault/open",                 "sessions", "tgc.vault_opened"),
    (("POST",),   "/api/tg-claude/vault/close",                "sessions", "tgc.vault_closed"),
    (("POST",),   "/api/tg-claude/vault/reset",                "sessions", "tgc.vault_reset"),

    # «Mailing» (routers/mailing.py): a person connected or disconnected their
    # own mailbox — the address, never the password. What they do inside it is
    # their correspondence and is not recorded (_SKIP below).
    # «Tibbiy ko'rik» (routers/med_check.py): a leader, brigadir or admin
    # marked (or unmarked) that a worker went to the clinic.
    (("POST",),   "/api/med-check/visit",                      "attendance", "med_check.visit_marked"),
    (("DELETE",), "/api/med-check/visit/{}",                   "attendance", "med_check.visit_removed"),
    # «Tibbiy ko'rik» as an app (services/med_plan.py): a worker sent from
    # «Bugun» to the clinic today, and taken off that trip.
    (("DELETE",), "/api/med-check/plan/{}",                    "attendance", "med_check.unplanned"),
    (("POST",),   "/api/med-check/send",                       "attendance", "med_check.sent"),
    (("POST",),   "/api/mailing/connect",                      "sessions", "mail.connected"),
    (("POST",),   "/api/mailing/disconnect",                   "sessions", "mail.disconnected"),
    (("PUT",),    "/api/admin/mail",                           "config", "config.mail_saved"),
    (("POST",),   "/api/admin/mail/test",                      "config", "config.mail_tested"),
    (("POST",),   "/api/admin/mail/trust",                     "config", "config.mail_trusted"),
    (("POST",),   "/api/admin/mail/untrust",                   "config", "config.mail_untrusted"),

    # ── the danger zone ───────────────────────────────────────────────────────
    (("POST",),   "/admin/db-dump",                            "danger", "danger.db_dumped"),
    (("POST",),   "/admin/db-restore",                         "danger", "danger.db_restored"),
    (("POST",),   "/api/leader-ai/history/clear",              "danger", "danger.ai_history_cleared"),
    (("POST",),   "/admin/leader-tasks/submissions/delete",    "danger", "danger.bot_days_deleted"),
]

# Paths deliberately NOT recorded. Every one is machine chatter that would bury
# the register: the presence heartbeat fires every couple of minutes per open
# client, ui-prefs on every column drag, boot/crash reports are their own
# channel already (POST /api/crash-report DMs admins), and /bot/webhook is the
# ENVELOPE for bot actions — the handlers behind it record themselves with a
# real actor, which the envelope cannot know.
_SKIP = (
    "/api/activity/ping",
    # The Telegram MCP connector and its OAuth server (routers/tg_claude.py):
    # Claude's servers, no IMS actor. Each tool call is a row of `tgc_log`.
    "/api/mcp/",
    # «Liderlar KPI» starts a recalculation itself every time it opens; the
    # button («Qayta hisoblash», `/api/leaders-kpi/recalc`) is the act.
    "/api/leaders-kpi/recalc/auto",
    "/api/ui-prefs/",
    "/api/boot-report",
    "/api/crash-report",
    "/bot/webhook",
    # «Notion vazifalari»: @Safia_Tracker_agent's updates — the envelope, as above.
    "/bot/notion-webhook",
    # «Ta'lim»: a viewer opened a lesson, and the player's watch-progress
    # flush (every 15 s while a lesson plays). Telemetry, not actions.
    "/api/education/seen/",
    # …and a reader opened a guide or a link of «Materiallar».
    "/api/education/guides/seen/",
    "/api/education/materials/seen/",
    "/api/education/progress",
    # «Imtihon»: every write an exam page makes lands in the sandbox table
    # and is recorded on the attempt, never as a change to a real resource;
    # /live carries the strip's route visits, ui snapshots and checks.
    "/api/exam/sandbox/",
    "/api/exam/live/",
    # «Nomzodlarni baholash»: a judge's per-tap verdict / note and feedback
    # drafts. The submitted scorecard is the recorded act.
    "/api/assessment/draft/",
    # «Materiallar» («Ta'lim»): one PIECE of a file over 20 MB on its way in.
    # The completed upload (`/materials/complete`) is the recorded act.
    "/api/education/materials/parts",
    # «Konteyner berish»: the addressee opened a request (its «new» mark goes).
    "/api/container-flow/seen/",
    # The bell's read marks: a viewer opened their notifications or tapped
    # one. Telemetry about attention, never a change to anybody's records.
    "/api/notifications/read",
    "/api/notifications/seen",
    # The Android app renewing its own session (at most once a day). The
    # sign-in that started it is recorded; a renewal changes nobody's access.
    "/api/auth/web/refresh",
    # «Yordamchi»: talking to the assistant changes nothing by itself — every
    # change it makes is its own request, recorded with source "assistant".
    "/api/assistant/messages", "/api/assistant/runs/", "/api/assistant/files",
    "/api/assistant/threads", "/api/assistant/transcribe", "/api/assistant/speak",
    # The report door writes its own rows (routers/ops_door.py): the asker,
    # the approver and what was read, none of which this middleware can see.
    "/api/ops/",
    # «Pechlar»: the oven collector's readings, one post a minute — telemetry.
    "/api/ovens/collector/",
    # The Hub's calls to the task sync (routers/hub_sync.py) — machine to machine.
    "/api/ext/hub-sync/",
    # The Technologists module's callbacks (routers/tech_call.py) — machine to machine.
    "/api/ext/tech-calls/",
    # «AI kalitlari» → «Uskuna tozaligi — sinov»: a photo judged by hand.
    # Nothing is stored and nothing changes; the call is counted in `ai_usage`.
    "/api/admin/ai/equipment/try",
    # «Mailing»: reading, moving, flagging and sending a person's own letters —
    # their correspondence, kept by the mail server, not the IMS's register.
    "/api/mailing/msg/",
    "/api/mailing/send",
)

_PREFIXES = ("/api/", "/admin/")
# Reached from a browser before any token exists (see the middleware).
_WEB_PATHS = ("/api/auth/web/",)
_METHODS = ("POST", "PUT", "PATCH", "DELETE")


def _compile(template: str) -> re.Pattern:
    """`/api/tasks/{}/comments/{}` → a regex matching one segment per `{}`."""
    parts = [re.escape(p) for p in template.split("{}")]
    return re.compile("^" + "[^/]+".join(parts) + "/?$")


_COMPILED = [(methods, _compile(tpl), tpl, cat, act) for methods, tpl, cat, act in _R]

# The public, inspectable form of the table — the boot check and the tests read
# this rather than re-deriving anything.
ROUTES = tuple((m, t, c, a) for m, t, c, a in _R)


def _match(method: str, path: str) -> Optional[tuple[str, str]]:
    """The (category, action) of the ROUTES entry a request hits, or None."""
    for methods, rx, _tpl, cat, act in _COMPILED:
        if methods and method not in methods:
            continue
        if rx.match(path):
            return cat, act
    return None


def classify(method: str, path: str) -> tuple[str, str]:
    """(category, action) for a request. Unmatched → ("other", "other.<method>").

    An unmatched MUTATING route is a real gap, not an error: it still gets a row
    (coverage is the whole point) and :func:`unmatched_routes` names it at boot
    so it cannot stay unclassified quietly.
    """
    method = (method or "").upper()
    return _match(method, path) or ("other", f"other.{method.lower()}")


def should_record(method: str, path: str) -> bool:
    if (method or "").upper() not in _METHODS:
        return False
    if not path.startswith(_PREFIXES):
        return False
    return not any(path.startswith(s) for s in _SKIP)


def _leaf_routes(routes) -> Iterable:
    """Every route the app serves, each carrying its own ``path``/``methods``.

    From FastAPI 0.141 (deployed 2026-10-03) ``include_router`` no longer copies
    a router's routes into ``app.routes``: each call leaves ONE
    ``_IncludedRouter`` there, with no path or methods of its own, and its
    routes live behind ``effective_route_contexts()`` (nested includes already
    flattened) — the way FastAPI's own OpenAPI generator walks them. Reading
    ``app.routes`` alone found only the app's few GETs, so the boot check named
    nothing. A plain Starlette route inside a router keeps its path and methods
    on ``starlette_route`` (its context's stay blank), hence the ``or``.

    Twin of ``assistant_api._walk``, but complete on purpose: that catalog
    keeps API routes only, while the middleware records ANY mutating request.
    Works on older FastAPI too, where every route is already a leaf.
    """
    for route in routes:
        contexts = getattr(route, "effective_route_contexts", None)
        if contexts is None:
            yield route
            continue
        for ctx in contexts():
            yield getattr(ctx, "starlette_route", None) or ctx


def unmatched_routes(app) -> list[str]:
    """Every mutating route the app serves that ROUTES does not classify.

    Called at boot and logged. The lesson from ADMIN_NAV and
    OJIDANIYA_ONLY_CATS: a second list drifts, so there is one list — and the
    only way one list stays complete is if the app says out loud when a route
    has fallen out of it.

    "Does not classify" means NO ENTRY — never "filed under «other»", which the
    undo door's fallback is on purpose (see its entry). A walk that finds no
    recorded route at all has gone blind, and silence would read as "all
    classified", so it raises and the boot report prints the reason instead.
    """
    missing, walked = [], 0
    for route in _leaf_routes(getattr(app, "routes", [])):
        path = getattr(route, "path", "") or ""
        for method in sorted(getattr(route, "methods", None) or set()):
            if not should_record(method, path):
                continue
            walked += 1
            # FastAPI paths carry {name}; the table's templates carry {}.
            probe = re.sub(r"\{[^}]+\}", "1", path)
            if _match(method, probe) is None:
                missing.append(f"{method} {path}")
    if not walked:
        raise RuntimeError("no recorded mutating route found — the route walk is blind")
    return sorted(set(missing))


# ── the actor ─────────────────────────────────────────────────────────────────

def _client_ip(headers: dict, scope) -> Optional[str]:
    """The caller's address, from a source the caller cannot author:
    ``speed_limit.client_ip`` is THE rule (Cloudflare's header believed only on
    a connection that really came from Cloudflare — the server is reachable
    without it). NEVER the first element of ``X-Forwarded-For``: nginx APPENDS
    the real peer to it, so element [0] is the client's own text, and an 8 KB
    header would land verbatim in a table that is never purged."""
    from app.speed_limit import client_ip
    return client_ip(scope) or None


def _assistant_mark(scope) -> Optional[int]:
    """The run id of a request «Yordamchi» made for the user — only when the
    signed mark checks out."""
    for k, v in scope.get("headers", []):
        if k.lower() == b"x-assistant-run":
            try:
                from app.services.assistant_api import verify_run
                return verify_run(v.decode("latin-1"))
            except Exception:
                return None
    return None


def _decode(scope) -> tuple[Optional[dict], bool, Optional[str]]:
    """(jwt payload, ghost-requested, client ip) off a raw ASGI scope.

    Advisory only — this never replaces a route's own auth. A token that fails
    to decode simply yields no actor, and the row is still written: "somebody
    unauthenticated tried this" is exactly the kind of thing a log exists for.
    """
    headers = {k.lower(): v for k, v in scope.get("headers", [])}
    ghost = headers.get(b"x-ghost-mode") == b"1"
    ip = _client_ip(headers, scope)
    auth = headers.get(b"authorization", b"")
    if not auth.startswith(b"Bearer "):
        return None, ghost, ip
    try:
        payload = jwt.decode(auth[7:].decode("latin-1"), settings.secret_key,
                             algorithms=[settings.algorithm])
    except JWTError:
        return None, ghost, ip
    return payload, ghost, ip


def actor_fields(db, payload: Optional[dict]) -> dict:
    """The actor half of a row, resolved from a JWT payload.

    BOTH keys are stored. The profile is the person — one person may hold two
    Telegram accounts and "everything Aripova did" must return both — while the
    account is what actually authenticated. ``capability_uses`` keys by account
    alone, which the profile-keyed migration already identified as the wrong key.
    """
    if not payload:
        return {}
    out: dict[str, Any] = {
        "actor_role": payload.get("role"),
        "actor_name": payload.get("full_name"),
    }
    try:
        out["actor_telegram_id"] = int(payload.get("sub"))
    except (TypeError, ValueError):
        pass
    if db is not None:
        try:
            from app.identity import viewer_profile_key
            out["actor_profile_key"] = viewer_profile_key(db, payload)
        except Exception:
            pass
    return out


# ── request-scoped enrichment ─────────────────────────────────────────────────
# Set by the middleware before the handler runs. Pure-ASGI middleware is
# required for this to be visible inside the sync route handlers Starlette runs
# in a threadpool — the same reason GhostModeMiddleware is pure ASGI.

_pending: ContextVar[Optional[dict]] = ContextVar("action_log_pending", default=None)

_ENRICHABLE = (
    "category", "action", "outcome", "target_kind", "target_id", "target_name",
    "unit_id", "unit_name", "day", "reason", "via_capability", "undo_of",
)


def act_as_account(db, telegram_id: int, actor_role: Optional[str] = None,
                   via_capability: Optional[str] = None) -> None:
    """Name THIS request's row by the Telegram account, as a bot tap is named
    (:func:`record`) — for a real action taken while a TEST profile is active,
    whose invented person must not be recorded as having done it. Never raises;
    a no-op outside a recorded request."""
    row = _pending.get()
    if row is None:
        return
    try:
        from app.models import TelegramUser
        u = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
        row.update(actor_name=(u and (u.tg_name or u.username)) or str(telegram_id),
                   actor_role=actor_role, actor_profile_key=None,
                   via_capability=via_capability, _payload=None)
    except Exception:
        logger.debug("action_log.act_as_account failed", exc_info=True)


def enrich(**kw) -> None:
    """Add meaning to THIS request's log row, from inside the handler.

    The middleware already has the request line and the outcome; this is where
    the things only the handler knows go — the unit's NAME, the business day,
    the field-level old→new, the operator's stated reason.

    It never writes a row of its own and never raises: outside a recorded
    request (a bot handler, a job, a test) it is simply a no-op, so a shared
    service function can call it unconditionally.

        action_log.enrich(
            target_kind="day", target_id=f"{mid}:{day}", unit_id=mid,
            unit_name=unit, day=day,
            changes=[("status", "open", "closed")],
        )

    ``details`` — [(label_key, value)] identification lines.
    ``changes`` — [(field_key, old, new)] rendered as the old→new table.
    Both accumulate across calls, so a handler may enrich in stages.
    """
    row = _pending.get()
    if row is None:
        return
    try:
        for k in _ENRICHABLE:
            if k in kw and kw[k] is not None:
                row[k] = kw[k]
        if kw.get("details"):
            row.setdefault("details", []).extend(list(kw["details"]))
        if kw.get("changes"):
            row.setdefault("changes", []).extend(list(kw["changes"]))
        row["enriched"] = True
    except Exception:
        logger.debug("action_log.enrich failed", exc_info=True)


def mark_via(capability: Optional[str]) -> None:
    """Mark THIS request's row as done through a granted capability — what the
    «Jurnal» filter «Berilgan vakolat orqali» reads (2026-11-16; until then
    nothing set the column). Not enrichment: `enriched` is left as it is, so a
    thin row is not shown as a rich one. Never raises; a no-op outside a
    recorded request."""
    row = _pending.get()
    if row is not None and capability:
        row["via_capability"] = capability


def recording() -> bool:
    """True while inside a request whose row will be written."""
    return _pending.get() is not None


# ── writing ───────────────────────────────────────────────────────────────────
# A bounded queue drained by ONE daemon thread. The middleware is async: a
# synchronous DB write there would block the event loop for every request in
# flight, and an audit trail must never be the reason the app is slow.

_QUEUE: "queue.Queue[dict]" = queue.Queue(maxsize=20_000)
_worker: Optional[threading.Thread] = None
_worker_lock = threading.Lock()
_dropped = 0


def _plain(v: Any) -> Any:
    """JSONB-safe value. Same shape as capability_alerts._plain, deliberately:
    the two payloads render through one table."""
    if isinstance(v, tuple):
        return list(v)
    if v is None or isinstance(v, (str, int, float, bool)):
        return v
    return str(v)


def _pairs(rows) -> Optional[list]:
    if not rows:
        return None
    return [[_plain(x) for x in row] for row in rows]


def _coerce_day(v) -> Optional[date_t]:
    if v is None or isinstance(v, date_t) and not isinstance(v, datetime):
        return v
    if isinstance(v, datetime):
        return v.date()
    try:
        return datetime.strptime(str(v)[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _write(rows: list[dict]) -> None:
    from app.database import SessionLocal
    from app.models import ActionLog

    db = SessionLocal()
    try:
        # The actor's PROFILE is resolved HERE and nowhere else.
        # `viewer_profile_key` needs a DB session, and the middleware runs on
        # the event loop where taking one would block every request in flight —
        # so the payload rides along as a deferred field and the writer thread,
        # which already holds a session, finishes the job.
        for r in rows:
            payload = r.pop("_resolve_profile", None)
            if payload and not r.get("actor_profile_key"):
                try:
                    from app.identity import viewer_profile_key
                    r["actor_profile_key"] = viewer_profile_key(db, payload)
                except Exception:
                    pass
        for r in rows:
            db.add(ActionLog(
                category=r.get("category") or "other",
                action=r.get("action") or "other.unknown",
                outcome=r.get("outcome") or "done",
                source=r.get("source") or "telegram",
                actor_profile_key=r.get("actor_profile_key"),
                actor_telegram_id=r.get("actor_telegram_id"),
                actor_name=r.get("actor_name"),
                actor_role=r.get("actor_role"),
                via_capability=r.get("via_capability"),
                ghost=bool(r.get("ghost")),
                target_kind=r.get("target_kind"),
                target_id=None if r.get("target_id") is None else str(r["target_id"])[:200],
                target_name=r.get("target_name"),
                unit_id=r.get("unit_id"),
                unit_name=r.get("unit_name"),
                day=_coerce_day(r.get("day")),
                details=_pairs(r.get("details")),
                changes=_pairs(r.get("changes")),
                reason=r.get("reason"),
                enriched=bool(r.get("enriched")),
                undo_of=r.get("undo_of"),
                method=r.get("method"),
                path=r.get("path"),
                status=r.get("status"),
                duration_ms=r.get("duration_ms"),
                ip=r.get("ip"),
                app_version=r.get("app_version"),
                created_at=r.get("created_at"),
            ))
        db.commit()
    except Exception:
        db.rollback()
        logger.warning("action log write failed (%d rows)", len(rows), exc_info=True)
    finally:
        db.close()


def _drain() -> None:
    while True:
        try:
            first = _QUEUE.get()
            batch = [first]
            # Opportunistic batching: a burst (a bulk approval, a fan-out) turns
            # into one INSERT instead of fifty.
            while len(batch) < 100:
                try:
                    batch.append(_QUEUE.get_nowait())
                except queue.Empty:
                    break
            _write(batch)
        except Exception:
            logger.warning("action log drain error", exc_info=True)
            time.sleep(1)


def _ensure_worker() -> None:
    global _worker
    if _worker is not None and _worker.is_alive():
        return
    with _worker_lock:
        if _worker is not None and _worker.is_alive():
            return
        _worker = threading.Thread(target=_drain, daemon=True, name="action-log")
        _worker.start()


def _submit(row: dict) -> None:
    global _dropped
    if test_world.mode() == test_world.TEST:
        return      # the test world's acts are not in «Jurnal» (docs/test-profiles.md)
    try:
        _ensure_worker()
        row.setdefault("app_version", _version())
        _QUEUE.put_nowait(row)
    except queue.Full:
        _dropped += 1
        if _dropped % 100 == 1:
            logger.warning("action log queue full — %d rows dropped", _dropped)
    except Exception:
        logger.warning("action log submit failed", exc_info=True)


def _version() -> Optional[str]:
    try:
        from app.version import APP_VERSION
        return APP_VERSION
    except Exception:
        return None


def flush(timeout: float = 5.0) -> None:
    """Block until the queue is empty. For shutdown and for tests only —
    nothing on the request path should ever wait for the audit trail."""
    deadline = time.time() + timeout
    while not _QUEUE.empty() and time.time() < deadline:
        time.sleep(0.02)


# ── the direct door: bot taps and scheduled jobs ─────────────────────────────

def record(db=None, *, category: str, action: str, source: str = "system",
           outcome: str = "done", actor: Optional[dict] = None,
           telegram_id: Optional[int] = None,
           actor_name: Optional[str] = None, actor_role: Optional[str] = None,
           actor_profile_key: Optional[str] = None,
           target_kind: Optional[str] = None, target_id: Any = None,
           target_name: Optional[str] = None,
           unit_id: Optional[int] = None, unit_name: Optional[str] = None,
           day: Any = None, details: Optional[Iterable] = None,
           changes: Optional[Iterable] = None, reason: Optional[str] = None,
           via_capability: Optional[str] = None, undo_of: Optional[int] = None,
           enriched: bool = True) -> None:
    """Write one row directly. Never raises.

    For anything that does not arrive as an HTTP request the middleware can
    see: a leader closing their checklist day in the bot, an admin tapping an
    approval card in a DM, the 09:00 sweep closing an abandoned shift-2 day, the
    AI drain writing verdicts. ``source`` is ``"bot"`` when a PERSON did it in
    Telegram and ``"system"`` when a job did — the distinction is the whole
    reason the Source filter exists.

    ``actor`` accepts a JWT payload dict as a shortcut; explicit
    ``telegram_id`` / ``actor_name`` / ``actor_role`` override it.
    """
    try:
        row: dict[str, Any] = {
            "category": category, "action": action, "source": source,
            "outcome": outcome, "target_kind": target_kind, "target_id": target_id,
            "target_name": target_name, "unit_id": unit_id, "unit_name": unit_name,
            "day": day, "details": list(details or []), "changes": list(changes or []),
            "reason": reason, "via_capability": via_capability,
            "undo_of": undo_of, "enriched": enriched,
        }
        if actor:
            row.update(actor_fields(db, actor))
        if telegram_id is not None:
            row["actor_telegram_id"] = telegram_id
        if actor_name is not None:
            row["actor_name"] = actor_name
        if actor_role is not None:
            row["actor_role"] = actor_role
        if actor_profile_key is not None:
            row["actor_profile_key"] = actor_profile_key
        # A bot actor named only by account: resolve the display name so the
        # register never shows a bare Telegram id where every other row shows a
        # person.
        if source == "bot" and not row.get("actor_name") and row.get("actor_telegram_id") and db is not None:
            try:
                from app.models import TelegramUser
                u = db.query(TelegramUser).filter_by(
                    telegram_id=row["actor_telegram_id"]).first()
                if u:
                    row["actor_name"] = u.tg_name or u.username
            except Exception:
                pass
        _submit(row)
    except Exception:
        logger.warning("action log record failed (%s/%s)", category, action, exc_info=True)


def record_bot(db, telegram_id: Optional[int], category: str, action: str, **kw) -> None:
    """A person acting through the Telegram bot."""
    _note_write({"sub": telegram_id})
    record(db, category=category, action=action, source="bot",
           telegram_id=telegram_id, **kw)


def _note_write(payload: Optional[dict]) -> None:
    """Tell the kept /api/leaders build that this account changed something
    (`leader_register.wrote`). Lazy: that module imports the engine, and this
    one is imported before the app is built."""
    try:
        from app.services import leader_register
        leader_register.wrote(leader_register.actor_key(payload))
    except Exception:
        logger.debug("leader-register: write mark failed", exc_info=True)


def record_system(category: str, action: str, db=None, **kw) -> None:
    """A scheduled job. The actor is the platform itself."""
    record(db, category=category, action=action, source="system",
           actor_name="system", actor_role="system", **kw)


# ── the middleware ────────────────────────────────────────────────────────────

def _outcome(status: Optional[int]) -> str:
    if status is None:
        return "error"
    if status < 400:
        return "done"
    if status in (401, 403):
        return "denied"
    if status < 500:
        return "refused"
    return "error"


class ActionLogMiddleware:
    """One row for every mutating request — automatically, forever.

    Pure ASGI, for two reasons. The ContextVar it sets must be visible inside
    the sync route handlers Starlette runs in a threadpool (a BaseHTTPMiddleware
    runs the endpoint in a separate task and the value would be invisible), and
    it needs ``http.response.start`` to learn the status — which is the whole
    difference between "somebody changed the roster" and "somebody was refused
    permission to".

    Placed OUTSIDE GhostModeMiddleware, so it reads the ghost header itself
    rather than that middleware's ContextVar, which is already reset by the time
    this one finishes. Ghost Mode is recorded, never obeyed: a flag that rides
    the request must not be able to silence the audit of that request.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "")
        path = scope.get("path", "")
        if not should_record(method, path):
            await self.app(scope, receive, send)
            return

        payload, ghost, ip = _decode(scope)
        category, action = classify(method, path)
        row: dict[str, Any] = {
            "category": category, "action": action,
            # The token says "web" for an authenticated browser session — but a
            # sign-in and a forgotten password arrive BEFORE there is a token,
            # and those are precisely the browser rows an admin goes looking
            # for. The path answers for them.
            "source": "web" if ((payload or {}).get("web")
                                or path.startswith(_WEB_PATHS)) else "telegram",
            "ghost": ghost, "ip": ip, "method": method, "path": path,
            "actor_role": (payload or {}).get("role"),
            "actor_name": (payload or {}).get("full_name"),
            "details": [], "changes": [], "enriched": False,
            "_payload": payload,
        }
        try:
            row["actor_telegram_id"] = int((payload or {}).get("sub"))
        except (TypeError, ValueError):
            pass
        mark = _assistant_mark(scope)
        if mark:
            row["source"] = "assistant"
            row["details"].append(("assistant_run", mark))

        status: Optional[int] = None

        async def send_wrapper(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message.get("status")
                # The kept /api/leaders build must never answer this account's
                # next read with rows from before this write — marked HERE,
                # before the response leaves, so the refetch it triggers is
                # too late to miss it (`services/leader_register.wrote`). A
                # sign-in changes no record: every app open sends one (with
                # the old token, so it HAS an actor), and marking it made the
                # next Monitoring load wait for a build (17 Oct 2026).
                if category != "sessions":
                    _note_write(payload)
            await send(message)

        token = _pending.set(row)
        started = time.perf_counter()
        try:
            await self.app(scope, receive, send_wrapper)
        except Exception:
            status = 500
            raise
        finally:
            _pending.reset(token)
            row["status"] = status
            row["outcome"] = row.get("outcome") or _outcome(status)
            row["duration_ms"] = int((time.perf_counter() - started) * 1000)
            _finalize(row)


def _finalize(row: dict) -> None:
    """Resolve the actor's PROFILE off the request path, then queue the row.

    ``viewer_profile_key`` needs a DB session, which the middleware must not
    take on the event loop — so it happens in the writer thread instead, as a
    deferred field the drain resolves before the INSERT.
    """
    payload = row.pop("_payload", None)
    if payload and not row.get("actor_profile_key"):
        row["_resolve_profile"] = payload
    _submit(row)
