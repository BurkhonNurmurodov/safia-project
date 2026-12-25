"""
Page-level access control.

Admin can decide, per page, which of the toggleable roles (top-manager,
shift-manager, supervisor) may access it. The admin role always has full
access and is never stored in the matrix.

The matrix is persisted as a single JSON blob in app_settings under the
``page_access`` key. Defaults below mirror the original hardcoded behavior so
nothing changes for any role until an admin edits the matrix.
"""
import json
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from jwt import PyJWTError as JWTError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import AppSetting

_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/webapp")

SETTING_KEY = "page_access"

# Meta key stored inside the page_access blob: the TOGGLEABLE_ROLES the matrix
# was last saved with. Lets get_page_access tell "role added to the code after
# the last save" (keep code defaults) apart from "admin deliberately unchecked
# the role everywhere" (respect the stored empty state).
_ROLES_KEY = "_roles"

# Roles an admin may toggle per page. "admin" is intentionally excluded — it is
# always granted full access and can never be locked out. "guest" ships with
# zero default pages: a fresh guest sees the no-access screen until an admin
# grants pages here.
TOGGLEABLE_ROLES = ["top-manager", "shift-manager", "supervisor", "leader", "guest",
                    "idle-owner"]

# The pages an admin can control. Order matters: it drives the "first accessible
# page" fallback on the frontend.
PAGE_KEYS = ["overview", "zagruzka", "leaderboard", "workers", "plan", "downtime", "staff", "daily", "shift-daily", "production", "sku-history", "skus", "plan-requests", "containers", "trudoyomkost", "leaders", "cells", "kaizen", "notion-tasks", "quality", "concerns", "cell-concerns", "tasks", "activity", "setup", "idle-cell", "zagruzka-cell", "arc", "live", "ontime", "kelish", "leaders-kpi", "brigadirs-kpi", "education", "education-materials", "exam", "assistant", "reports", "assessment", "people", "ovens", "equipment", "equipment-clean", "api", "kitchen", "container-flow", "container-logistics", "container-receive", "container-watch", "container-extra", "container-bolims", "workers-composition", "doc-audit", "trello", "audit", "audits", "kru-audits", "attestation", "defects", "brak", "hub-tasks", "telegram-claude", "mailing", "med-check", "tasker-results", "technologists", "tech-call", "tg-user", "gamification", "targets", "verifix-test"]

# Default access — mirrors the original hardcoded frontend guards.
# "leaderboard" defaults to no toggleable roles, i.e. admin-only.
DEFAULT_PAGE_ACCESS = {
    "overview": ["shift-manager"],
    "zagruzka": ["top-manager", "shift-manager", "supervisor", "leader"],
    "leaderboard": [],
    "workers":  ["shift-manager"],
    "plan":     ["shift-manager"],
    # «Kutish mas'uli» reads the ojidaniya register here, narrowed to the
    # categories they own — the lock is applied server-side on every endpoint
    # this page calls (services/idle_scope), so it is not a page they can be
    # given "half" of. It is their primary page, so the role holds it by
    # default: a fresh owner must land on something that works.
    "downtime": ["shift-manager", "idle-owner"],
    "staff":    ["shift-manager", "supervisor"],
    "daily":    ["shift-manager", "supervisor"],
    # «Smena kunligi» — the shift dashboard `/daily` already forks to for a
    # shift-manager, given a route and a page key of its own so an ADMIN or a
    # TOP-MANAGER can open it (the operator's directive, 2026-09-16); before it
    # they reached `/daily` and were forked to the per-supervisor view, so the
    # shift's own board was a page only one role could see. Deliberately NOT
    # granted to shift-manager: their «Kunlik» still lands there and a second
    # nav row onto the same view would be the only thing that changed for them.
    "shift-daily": ["top-manager"],
    # Shift- and top-managers pick a configured brigadir from the dashboard
    # picker (shift-managers within their shift ∩ plant, top-managers across
    # all). Opened to them on 2026-09-30 (the operator's call) so the «Smena
    # hisoboti» board's load and plan-fulfilment cells can open the page their
    # figures come from; `startup.open_production_page_to_managers` adds them to
    # a stored matrix once. "supervisor" grants every brigadir their own pinned
    # dashboard (per-user gating is a later phase).
    "production": ["top-manager", "shift-manager"],
    # «Konteynerlar» (/containers, 2026-11-13, the operator) — the plant's
    # containers for the day: totals, hour by hour and per brigadir, laid out
    # for a TV on the shop floor. ADMIN-ONLY until the operator opens it for
    # the people who handle containers (the Access tab, or a personal grant).
    # Shift- and top-managers from 2026-11-15 (the operator: «add tv mode for
    # shift managers and top managers»; the stored matrix got them through
    # `startup.containers_tv_managers`).
    "containers": ["top-manager", "shift-manager"],
    # Cross-brigadir trudoyomkost analysis (by weekday + trend + Excel). Aimed at
    # the analyst roles; supervisors can be toggled on from the Access tab.
    "trudoyomkost": ["top-manager", "shift-manager"],
    # «SKU tarixi» (/sku-history, routers/sku_history.py) — the «Zagruzka
    # fayli» catalog's SKUs over time: new, removed, restored, re-coded.
    # ADMIN-ONLY until the operator opens it on the Access tab.
    "sku-history": [],
    # «Reja o'zgarishlari» (/plan-requests, routers/plan_requests.py, 2026-12-23) —
    # the SAP plans changed on «Zagruzka fayli» and the report per brigadir.
    # Admin-only (the operator); `page.admin.plan-requests` takes a change back.
    "plan-requests": [],
    # «SKUlar» (/skus, routers/skus.py, 2026-12-02) — every SKU of the current
    # catalog, the cell that makes it, its «Egasi» and brigadir. Plant-locked
    # server-side; not narrowed to a supervisor's unit, so that role stays off.
    "skus": ["top-manager", "shift-manager"],
    # Leader checklist monitoring (parsed from the leaders Google Sheet). Pilot:
    # admin-only by default; open up roles from the Access tab.
    "leaders": [],
    # Cell registry (verifix/SAP codes, workshop names, supervisor & leader
    # assignment). Supervisors read it by default (2026-09-14) — narrowed
    # server-side to their OWN unit's cells and read-only
    # (routers/profiles.py `_cells_viewer_unit`; every write is
    # admin.cells.manage). Admins, the edit grant and a per-person
    # page.view.cells grant read the whole register, as does any other role
    # opened here on the Access tab. A matrix saved before this shadows the
    # default, so startup.open_cells_page_to_supervisors adds the role to it.
    "cells": ["supervisor"],
    # The Kaizen app's projects and analysis (docs/kaizen.md). Admin-only by
    # default; open up roles from the Access tab.
    "kaizen": [],
    # «Notion vazifalari» — the Notion "Production" task list, read-only
    # (services/notion_tracker.py). Admin-only by default; open up roles from
    # the Access tab. Its reminders' settings tab is admin-only and never grantable.
    "notion-tasks": [],
    # Quality register (complaints & non-conformances, synced from the QA
    # sheet). A management view of the whole factory: admins plus the two
    # manager tiers; supervisors/leaders can be toggled on from the Access tab.
    "quality": ["top-manager", "shift-manager"],
    # Leader concerns ("Xavotirlar") log. Role-scoped: leaders manage their own
    # rows, supervisors their unit's leaders, shift-managers their shift's
    # units, admins everything; top-managers get a read-only view of all.
    "concerns": ["top-manager", "shift-manager", "supervisor", "leader"],
    # Cell concerns («Yacheyka havotirlari») — the page a WORKER types into on
    # the shop-floor PC, which stands open on their cell leader's profile. Rows
    # land in leader_concerns at level="leader"; uplifting one is the ordinary
    # escalate, after which it belongs to the brigadir on /concerns and leaves
    # this page. Leader + supervisor + admin by default: the leader answers the
    # concerns, the brigadir sees what their unit's cells are filing.
    "cell-concerns": ["supervisor", "leader"],
    # THE task board, both tiers on one page (from 2026-09-04): shift managers
    # set tasks for the brigadirs of their shift (∩ their plant, per
    # services/shift_scope), brigadirs set tasks for their leaders, and each
    # assignee works their own queue. One page key — the retired
    # "brigadir-tasks" key is folded into this one by
    # startup.merge_brigadir_tasks_page, so nobody lost a page in the merge.
    "tasks": ["shift-manager", "supervisor", "leader"],
    # Users-activity & usage statistics (who's active, time-in-app, contribution
    # calendar). Admin-only by default; open up roles from the Access tab.
    "activity": [],
    # Setup-times register (среднее время переналадки по ячейкам). Admin-only
    # by default; open up roles from the Access tab.
    "setup": [],
    # Manual per-cell idle-time (ojidaniya) TEST entry — admin-only by default;
    # open to leaders/supervisors from the Access tab (or per-person via
    # page.view.idle-cell on the Permissions tab). Does NOT replace the sheet import.
    # …and the EVENTS behind those minutes, one level down. Read-only for an
    # owner by construction: `_may_decide` answers False for anyone who is not
    # the cell's brigadir (or a grantee), and the writers refuse a category-
    # locked caller outright.
    "idle-cell": ["idle-owner"],
    # Per-cell загрузка TEST twin of /zagruzka, hard-locked to one supervisor's
    # cells. Admin-only by default and meant to stay that way while the per-cell
    # method is being validated — it reads pp_* / cell_* tables only and feeds
    # nothing downstream.
    "zagruzka-cell": [],
    # ARC service-ticket register (mirrored from the ARC API by
    # services/arc_sync.py). Admin-only by default; open up roles from the
    # Access tab or per person via page.view.arc.
    "arc": [],
    # Live shift monitor (`/live`, routers/live_overview.py) — the wall screen
    # for shift managers: idle time and plan pace right now, per brigadir and
    # per cell. In the Laboratory and admin-only until the operator opens it
    # (the intended roles are shift-manager first); a shift-manager is locked
    # to their own shift ∩ plant server-side whatever the query string says.
    "live": [],
    # «O'z vaqtida yetkazish» (/ontime, routers/ontime.py) — the on-time
    # delivery report read out of the logistics team's Google sheet.
    # Admin-only until the operator opens it on the Access tab.
    "ontime": [],
    # «Hisobotlar» (/reports, routers/reports.py) — the platform's period
    # report: one month's sections (production, personnel, waiting and its
    # cost, quality, concerns) with the two months before them, handed over as
    # a document. In the Laboratory and ADMIN-ONLY until the operator opens it
    # on the Access tab — every section reads the whole plant.
    "reports": [],
    # «Nomzodlarni baholash» (/assessment, routers/assessment.py) — the panel
    # grading a supervisor candidate: five department seats, 20 questions drawn
    # from a bank. Laboratory, ADMIN-ONLY until the operator opens it (to the
    # judges) on the Access / Permissions tab; the bank stays admin-only even then.
    "assessment": [],
    # «Xodim kartasi» (/people/:employee_id, routers/people.py) — everything the
    # platform knows about ONE person of the plant. Laboratory, ADMIN-ONLY
    # until the operator opens it on the Access tab; when opened the reach
    # follows the platform's locks (own unit · shift ∩ plant · own cells).
    "people": [],
    # «Pechlar» (/ovens, routers/ovens.py) — the Revent ovens as their own
    # Windows app shows them: live board, bakes, utilisation, alarms and door,
    # read off the logs a collector on the factory LAN posts. Laboratory,
    # ADMIN-ONLY until the operator opens it on the Access tab.
    "ovens": [],
    # «Uskunalar» (/equipment, routers/equipment.py) — the equipment register.
    # ADMIN-ONLY until the operator opens it to a person on the Access tab.
    "equipment": [],
    # «Uskunalar tozaligi» (/equipment-clean, routers/equipment_clean.py,
    # 2026-12-05) — each machine's three photos a day and the AI's word on
    # them. Shift and top managers read the board; the people answering for
    # machines open it by being responsible (capabilities.capability_pages).
    "equipment-clean": ["top-manager", "shift-manager"],
    # «Nuqsonlar» (/defects, routers/defects.py, 2026-11-30) — leaders fill a
    # cell's brak per SKU per day, brigadirs too; shift and top managers read.
    # Open from day one (the operator).
    "defects": ["top-manager", "shift-manager", "supervisor", "leader"],
    # «Brak hisoboti» (/brak, routers/brak.py, 2026-12-04) — the quality
    # department's «Отчет по браку» sheet: every written-off product, what it
    # cost and what was done with it. Its rows name the people a defect is
    # put on, so it is admin-only until the operator opens it on the Access
    # tab; `page.admin.brak` may start a read of the sheet.
    "brak": [],
    # «Hub vazifalari» (/hub-tasks, routers/hub_tasks.py, 2026-12-08) — the
    # tasks synced with the food-safety Hub. Admin-only: admins grant it
    # (the operator); `page.admin.hub-tasks` deletes tasks and removes files.
    "hub-tasks": [],
    # «Telegram → Claude» (/telegram-claude, routers/tg_claude.py, 2026-12-18)
    # — a person connects their own Telegram account and Claude uses it through
    # an MCP connector. Admin-only at launch; admins grant it (the operator).
    # `page.admin.telegram-claude` keeps the platform's Telegram API app.
    "telegram-claude": [],
    # «Tasker natijalari» (/tasker-results, routers/tasker_results.py,
    # 2026-12-02) — a Tasker department's КРУ score day by day over a month.
    # Open to every production role from 2026-12-08 (`startup.tasker_results_open`):
    # leaders and brigadirs read their own departments on their own shift.
    "tasker-results": ["top-manager", "shift-manager", "supervisor", "leader"],
    # «Texnologlar» (/technologists/*, routers/technologists.py, 2026-12-04) —
    # the cold rooms' temperature journal (the ДКК «Журнал температур»).
    # ADMIN-ONLY until the operator opens it (the operator: «visible only to
    # admin for now»); `page.admin.technologists` is its manager.
    "technologists": [],
    # «Oshxona» (/kitchen, routers/kitchen.py) — how many people are at work in
    # the factory right now, read from Verifix: counts and department names,
    # never a person. ADMIN-ONLY until the operator opens it on the Access tab.
    "kitchen": [],
    # «Konteyner berish» (/containers/flow, routers/container_flow.py) — the
    # container flow AXO → Logistics → Leader. ADMIN-ONLY until opened; a
    # holder takes AXO's steps (issue, manual request, settle) — Logistics',
    # a leader's, a forced close and the settings stay with admins
    # (docs/containers-flow.md). First holder: Fozilova Dilafruz (AXO).
    "container-flow": [],
    # «Konteyner berish» as LOGISTICS — a request addressed to them, split
    # across brigadirs; a batch's delivery. A person holding it by a personal
    # grant is an addressee AXO can pick. First holder: Nuriddin aka.
    "container-logistics": [],
    # A brigadir confirming what arrived (2026-11-14) — admin-only until the
    # operator opens it to the brigadirs (docs/containers-flow.md).
    "container-receive": ["supervisor"],   # brigadirs from 2026-11-15 (`startup.container_receive_brigadirs`)
    # Watching the whole «Konteyner berish» page, no button on it (2026-11-15,
    # the operator: «make it visible for shift managers and top managers too» —
    # watch only).
    # top-managers only since 2026-11-21: the shift managers «should see only
    # the containers page» (the board) — `startup.container_watch_shift_managers_off`
    "container-watch": ["top-manager"],
    # A brigadir asking AXO for EXTRA containers past their limit (2026-11-18,
    # the operator: «add the request page for supervisors if they need extra
    # containers, and this request goes through AXO») — opened to the
    # brigadirs that morning and closed again the same day («remove it for
    # now, we will add this thing later», `startup.container_extra_brigadirs_off`):
    # admin-only until the operator reopens it (docs/containers-flow.md).
    "container-extra": [],
    # «Bo'limlar» (2026-11-23): each team's room, set by hand — the operator's
    # own page («open another just for me»), admin-only (docs/containers-flow.md).
    "container-bolims": [],
    # «API» (/api-access, routers/api_tokens.py) — a person's own tokens for the
    # external read API (/api/ext/v1) and its manual. ADMIN-ONLY until the
    # operator opens it: a token reads every cell's plan and people.
    "api": [],
    # «Kelish ro'yxati» — the T11 staff list (routers/kelish.py): per cell, who is
    # coming today and tomorrow. Opened 2026-10-05 with checklist task #11's
    # automatic check (`startup.open_kelish_page` added the same roles to a
    # stored matrix): leader (own cells), supervisor (own unit, fills too) and
    # shift-manager (reads their shift) — reach enforced server-side.
    "kelish": ["leader", "supervisor", "shift-manager"],
    # «Liderlar KPI» — the leaders' five KPIs on ONE page, as a leaderboard
    # (routers/leaders_kpi.py; 2026-10-19). It merged «Ishchi havotirlari»
    # (which supervisors and leaders had by role), «Kadrlar qo'nimsizligi»,
    # «Yot jismlar» and «Toifaga muvofiqlik» (admin-only). ADMIN-ONLY until the operator opens it on the
    # Access tab — the operator's call at the merge: the roles the concerns
    # page had are NOT carried over (startup.merge_leader_kpi_pages drops the
    # three retired keys from a stored matrix; a personal page grant on one of
    # them is renamed onto this key, its scope carried). It lists who left and
    # why and every complaint's text, and a leader's own scope is enforced
    # server-side by every endpoint it reads.
    # OPEN to the four production roles from 2026-11-30 (the operator: «open
    # Leaders KPI for everyone starting from November») — a leader reads only
    # their own results («Mening KPI»), a brigadir their own unit, the managers
    # every cell (`leaders_kpi.viewer`); `startup.leaders_kpi_open` ticks them
    # in a stored matrix once.
    "leaders-kpi": ["top-manager", "shift-manager", "supervisor", "leader"],
    # «Brigadirlar KPI» — HR's monthly brigadir KPI (2026-11-02): turnover and
    # the quality register's corrective measures computed, mentoring / KRU /
    # payout left as places. ADMIN-ONLY until the operator opens it on the
    # Access tab; a supervisor reads only their own unit, a shift-manager their
    # shift ∩ plant (routers/brigadirs_kpi.py `_lock`).
    "brigadirs-kpi": [],
    # «Ta'lim» video lessons (routers/education.py). Open to every role by
    # default, and that is deliberate rather than permissive: the page shows a
    # viewer exactly the lessons an admin ADDRESSED to their profile and nothing
    # else, so access to the page is not access to any content. Gating the page
    # as well would mean a lesson somebody was assigned, notified about and sent
    # a DM link for, opening onto "no access" — the one outcome a training
    # notification must never produce. Publishing stays admin-only, checked in
    # every writer.
    "education": ["top-manager", "shift-manager", "supervisor", "leader", "guest"],
    # «Materiallar» on «Ta'lim» and the guides it opens (/education/guide/…):
    # admins and top-managers only (the operator, 2026-12-10: «turn off the
    # access for materials for everyone except admins and top management»).
    # A page key of its own so it is opened per role on the Access tab or per
    # person; `page.admin.education` (the materials' managers) opens it too.
    # Since 2026-12-22 it answers only for a material NOBODY chose an audience
    # for: a chosen one is shown to exactly the profiles picked
    # (services/material_audience.py).
    "education-materials": ["top-manager"],
    # «Imtihon» — the dashboard exam. Leaders sit it; a supervisor reads their
    # unit's results on the same page. Admins assign from /panel/exam.
    "exam": ["supervisor", "leader"],
    # «Yordamchi» — the AI assistant (routers/assistant.py). Admin-only until
    # the operator opens it (2026-10-05: "only visible for admins for now").
    # It acts through the viewer's own session, so opening it to a role gives
    # that role nothing it could not already do by hand. A tab an admin opened
    # AS somebody else also gets it — the way to test it inside their rights.
    # Top-managers from 2026-11-26 (the operator: «Admin + top management»; the
    # stored matrix got them through `startup.assistant_top_managers`).
    "assistant": ["top-manager"],
    # Pages that were admin-only with no page key until 2026-11-19 («every
    # single page can be granted»): still admin-only by default, opened for one
    # person on the Permissions tab or for a role on the org chart.
    "workers-composition": [],   # «Tarkib» /workers/composition
    "doc-audit": [],             # «Hujjatlar tarixi» /doc-audit
    "trello": [],                # Trello analytics /trello
    "audit": [],                 # the audit table /audit
    # «Auditlar» (/audits, routers/audits.py) — the KRU and technical audits
    # read from panel.safiabakery.uz. ADMIN-ONLY until opened on the Access tab.
    "audits": [],
    # «KRU auditlari» (/kru-audits, routers/kru_audits.py) — KRU's audits on a
    # page of their own (2026-12-16), taken off «Auditlar». Admin-only by
    # default; the grants that opened «Auditlar» were copied onto it once
    # (`startup.kru_audits_grants`).
    "kru-audits": [],
    # «Attestatsiya» — learn's attestation scores (2026-12-19); admins until
    # granted (docs/attestation.md).
    "attestation": [],
    # «Mailing» (/mailing, docs/mailing.md, 2026-12-20) — each person's own
    # @safiacorp.uz mailbox. Open to everyone from the start (the operator).
    "mailing": ["top-manager", "shift-manager", "supervisor", "leader", "idle-owner"],
    # «Tibbiy ko'rik» (/med-check, docs/med-check.md, 2026-12-21) — when each
    # worker must go for the medical check. Every production role from the
    # start, each on their own reach (the operator: «Anyone can see on their scope»).
    "med-check": ["top-manager", "shift-manager", "supervisor", "leader"],
    # «Texnolog chaqirish» (/tech-call, docs/technologists.md, 2026-12-22) — a
    # cell leader calls a technologist through the Technologists module. Leaders
    # (the Uchtepa plant's, their own cells — services/tech_calls.py).
    "tech-call": ["leader"],
    "tg-user": [],               # a Telegram account's profile /tg-user/:tid
    "gamification": [],          # /gamification
    "targets": [],               # the goal board /targets
    "verifix-test": [],          # the «Verifix (test)» pages /verifix/*
}


def get_page_access(db: Session) -> dict:
    """Return the full {page_key: [roles]} matrix, merging stored overrides on
    top of the defaults and dropping any unknown pages/roles."""
    from app import session_memo
    raw = session_memo.get(db, ("permissions.page_access",), lambda: db.query(AppSetting.value)
                           .filter(AppSetting.key == SETTING_KEY).scalar())
    stored = {}
    if raw:
        try:
            stored = json.loads(raw)
        except (ValueError, TypeError):
            stored = {}
    if not isinstance(stored, dict):
        stored = {}

    # A role introduced in the code after the matrix was last saved appears
    # nowhere in the stored blob; letting the stored per-page lists shadow its
    # defaults would leave the role with zero pages (a dead-end no-access
    # screen). Such roles keep their code defaults until the next Access-tab
    # save makes every checkbox explicit. Legacy blobs predate _ROLES_KEY, so
    # fall back to "mentioned anywhere in the matrix" as the known-role set.
    known = stored.get(_ROLES_KEY)
    if not isinstance(known, list):
        known = {r for v in stored.values() if isinstance(v, list) for r in v}
    new_roles = [r for r in TOGGLEABLE_ROLES if r not in known]

    result = {}
    for page in PAGE_KEYS:
        roles = stored.get(page, DEFAULT_PAGE_ACCESS.get(page, []))
        if not isinstance(roles, list):
            roles = DEFAULT_PAGE_ACCESS.get(page, [])
        roles = [r for r in roles if r in TOGGLEABLE_ROLES]
        roles += [r for r in new_roles
                  if r in DEFAULT_PAGE_ACCESS.get(page, []) and r not in roles]
        result[page] = [] if page in PER_PROFILE_PAGES else roles
    return result


# Pages no role opens: they open per PROFILE on a list of their own (the «API»
# page — its «Profillar» tab, services/api_tokens.py, 2026-11-27).
PER_PROFILE_PAGES = frozenset({"api"})


def set_page_access(db: Session, matrix: dict) -> dict:
    """Validate and persist a new matrix; returns the normalized result."""
    clean = {}
    for page in PAGE_KEYS:
        roles = matrix.get(page, [])
        if not isinstance(roles, list):
            roles = []
        clean[page] = [r for r in roles if r in TOGGLEABLE_ROLES]

    row = db.query(AppSetting).filter(AppSetting.key == SETTING_KEY).first()
    # Stamp the roles this save knew about so a later read can distinguish a
    # deliberately empty role column from a role that didn't exist yet.
    value = json.dumps({**clean, _ROLES_KEY: TOGGLEABLE_ROLES})
    if row:
        row.value = value
    else:
        db.add(AppSetting(key=SETTING_KEY, value=value))
    db.commit()
    return clean


def role_can_access(role: str | None, pages: list[str], access: dict,
                    cap_pages: list[str] | None = None,
                    denied_pages: list[str] | None = None) -> bool:
    """True if the role may access at least one of the given pages. Admin is
    always allowed.

    ``cap_pages`` are pages unlocked by the caller's *personal* capability
    grants (``app/capabilities.capability_pages``). A capability implies page
    access, so a grant is never dead — and unlike ticking the page in the
    role × page matrix, it opens the page for that ONE profile instead of for
    every peer holding the same role. Callers that have no payload at hand may
    omit it and keep the pure role check.

    ``denied_pages`` are the pages this ONE person is blocked from
    (``app/capabilities.caller_denied_pages``) — the single subtractive entry in
    the system, used to close a page the role opens for everyone else. A denied
    page is dropped before either check, so neither the role matrix nor a
    capability can re-open it; the way back in is an account-level grant, which
    ``caller_denied_pages`` has already removed from this list. Shared endpoints
    pass several pages and keep OR semantics: denying one of them still leaves
    the endpoint reachable through another the caller holds."""
    if role == "admin":
        # an admin is denied only the pages an owner switched off for them
        return not pages or any(p not in (denied_pages or ()) for p in pages)
    live = [p for p in pages if p not in (denied_pages or ())]
    if not live:
        return False
    if any(role in access.get(p, []) for p in live):
        return True
    return any(p in (cap_pages or []) for p in live)


def page_allowed(db: Session, payload: dict, *pages: str) -> bool:
    """`require_page` as a QUESTION rather than a gate.

    For endpoints with two legitimate doors — the page, or a narrower per-row
    claim — where the page check can no longer be the dependency because it
    would slam the second door shut. Runs the identical decision `require_page`
    makes, so "does this person hold the page" cannot come to mean two things.
    """
    from app.capabilities import capability_pages, caller_denied_pages
    return role_can_access(payload.get("role"), list(pages), get_page_access(db),
                           capability_pages(db, payload),
                           caller_denied_pages(db, payload))


def require_page(*pages: str):
    """FastAPI dependency factory. Allows the request if the caller's role can
    access at least one of ``pages`` (admin always passes), or if a personal
    capability grant unlocks one of them — unless that page is denied for this
    person specifically. Shared endpoints pass several page keys (OR
    semantics)."""
    page_list = list(pages)

    def _dep(
        token: Annotated[str, Depends(_oauth2)],
        db: Session = Depends(get_db),
    ):
        try:
            payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
        except JWTError:
            raise HTTPException(status_code=401, detail="Invalid or expired token")

        # Imported lazily: capabilities.py imports identity/models only, but
        # keeping the import local documents that page access is the older,
        # standalone axis and never depends on a grant existing.
        from app.capabilities import capability_pages, caller_denied_pages

        if not role_can_access(payload.get("role"), page_list, get_page_access(db),
                               capability_pages(db, payload),
                               caller_denied_pages(db, payload)):
            raise HTTPException(status_code=403, detail="You don't have access to this page")
        return payload

    return _dep
