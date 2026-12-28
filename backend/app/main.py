import os

# Cap native BLAS/OpenMP thread pools to 1 BEFORE numpy/pandas are imported
# (via the production router → openpyxl → numpy). The default of one thread per
# core overruns RLIMIT_NPROC on the shared host and aborts startup. setdefault
# so an explicit env override (or passenger_wsgi) still wins.
for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS",
           "NUMEXPR_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(_v, "1")

# One port, no root (app/supervisor.py — CLAUDE.md «Zero-downtime on ONE
# port»): under systemd the uvicorn CLI that imported this module becomes the
# SUPERVISOR holding the port, and the app runs in a child worker it swaps on
# a deploy and replaces after a crash. First thing, before anything heavy is
# imported — the supervisor stays tiny. A no-op for the worker and off systemd.
from app.supervisor import maybe_exec_supervisor  # noqa: E402

maybe_exec_supervisor()

# Configure logging before the rest of the app is imported, so anything that
# logs during import lands in backend/logs/app.log. Mirrored in
# passenger_wsgi.py — prod boots through there, not through the lifespan.
from app.logging_setup import setup_logging  # noqa: E402

setup_logging()

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

# Aliased: `settings` (unqualified) is the app.routers.settings module below.
from app.config import assert_secure_config, settings as cfg
from app.database import engine, Base
from app.scheduler import shutdown_scheduler, start_scheduler
from app.security import enforce_telegram_origin_admin, enforce_telegram_origin_global
from app.version import APP_VERSION, MIN_CLIENT, STARTED_AT, current_commit
from app.routers import admin, brigadirs, search, attendance, heatmap, workers, downtime, plan, comments, settings, translations, leaders, kaizen, activity, concerns, tasks, brigadir_tasks, shift_manager_tasks, profiles, leaderboard, quality, boot, ui_prefs, broadcast, setup_times, leader_tasks, leader_ai, leader_proof, leader_appeals, leader_checklist, idle_cell, cell_attendance, zagruzka_cell, attendance_batch, factories, worker_concerns, arc, arc_legacy, cell_hours, idle_source, exchange_audit, doc_audit, logs, live_overview, cell_concerns, education, education_materials, education_guides, education_public, idle_owner, idle_solutions, shift_report, exam, exam_sandbox, kelish, android, verifix, verifix_sync, staff_live, push, verifix_explore, tasker, turnover, assistant, foreign_objects, category_compliance, leaders_kpi, brigadirs_kpi, ontime, reports, ops_door, assessment, people, trello, notion_tasks, ovens, audit_table, audits, kru_audits, equipment, ext_api, api_tokens, kitchen, container_flow, sku_history, skus, defects, tasker_results, technologists, tech_cells, tech_rooms, brak, equipment_clean, plan_requests
from app.routers import ai_admin as ai_admin_router
from app.routers import production as production_router
from app.routers import auth as auth_router
from app.routers import web_login as web_login_router
from app.routers import webhook as webhook_router
from app.routers import notifications as notifications_router
from app.routers import staff as staff_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Fail-closed before anything is served: never run production on the public
    # placeholder signing key or with the dev auth bypass enabled.
    assert_secure_config()
    # The test world's process (app/test_world_proc.py) boots NOTHING: no
    # schema step, one-shot, sync or webhook — it serves test profiles and runs
    # ONLY their reminders and digests (`JOB_ALLOWLIST`, mode `test`, under a
    # jobs lock of its own), so the test leader and brigadir are told on the
    # real clock about the test plant.
    from app import test_world
    if test_world.PROCESS:
        import asyncio
        from app import test_world_proc
        test_world_proc.start_watchdog()
        await asyncio.to_thread(test_world_proc.start_jobs)
        yield
        await asyncio.to_thread(shutdown_scheduler)
        return
    # Two phases (services/boot_steps.py): `run` = before the first request,
    # `later` = on a thread once the worker is ready, in this same order.
    # A column or a table is `run`; a data fix, a seed behind a flag, a
    # report or a DM is `later`. Each step is timed into the journal.
    from app.services.boot_steps import boot
    boot.begin()
    run, later = boot.run, boot.later
    run(Base.metadata.create_all, bind=engine)
    # First: every ORM read of a factory selects it (docs/test-profiles.md).
    from app.startup import add_factory_is_test
    run(add_factory_is_test)
    # A switched-off Verifix method keeps no probe row (wages, 2026-10-03).
    from app.services.verifix_explore import purge_blocked_probes
    later(purge_blocked_probes)
    from app.startup import (
        backfill_day_approvals, backfill_day_closures, backfill_deletion_batch_ids,
        seed_admins, seed_languages, seed_managers_and_sources, seed_exchange_tasks,
        add_edit_requests_batch_id, add_last_seen_column, migrate_multi_roles,
        migrate_leader_role_uniqueness, map_arc_brigadas_db,
        add_notification_template_columns, add_admin_language_column, add_tg_name_column,
        seed_production_pilot, resync_production_catalog, backfill_pp_actual_from_deliv,
        relax_pp_upload_manager, rescale_pp_efficiency_base,
        backfill_leader_page_access, open_cells_page_to_supervisors,
        open_production_page_to_managers,
        add_profiles_columns, migrate_cells_table,
        migrate_cells_leaders_columns, migrate_cell_supervisor_column,
        migrate_cell_in_load_column,
        add_cell_shift_times,
        add_cell_archive,
        add_cell_owner_columns,
        add_verifix_sync_columns,
        add_late_window_columns,
        add_dispute_ruling_column,
        seed_verifix_sync,
        add_cell_one_process,
        add_leader_ended_on,
        add_container_request_seen,
        add_container_request_accept,
        add_container_receipt_columns,
        add_container_send_columns,
        add_container_part_cells,
        add_manager_kind_columns,
        turn_on_cells_of_counted_units,
        untick_cells_in_load,
        add_attendance_upload_source,
        add_arc_legacy_warehouse_columns,
        add_arc_legacy_equipment_columns,
        add_arc_legacy_cell_columns,
        add_leader_kind_columns,
        add_education_thumb_url,
        add_idle_interval_client_key,
        add_idle_interval_cleaners,
        add_idle_solution_manager,
        add_idle_solution_event,
        add_idle_solution_done_at,
        add_idle_solution_due_date,
        add_turnover_month_people_approx,
        add_leader_task_cell,
        add_late_proof_provenance,
        add_late_proof_timing,
        migrate_dispute_stages, purge_pre_september_appeals, purge_kelish_marks_before_start,
        backfill_appeal_threads, repair_appeal_threads,
        merge_brigadir_tasks_page,
        merge_leader_kpi_pages,
        create_action_log, report_unclassified_routes,
        report_leader_deadline_rules,
        report_leader_task_catalog,
        migrate_factories, add_role_profile_factory,
        migrate_cell_ojidaniya_percat,
        migrate_cell_perenaladka,
        migrate_idle_interval_status, approve_pending_idle_requests,
        migrate_attendance_batches, seed_att_included_from_last_day,
        seed_idle_source_pilot,
        seed_pp_autofill_default,
        set_forecast_autocall_capacity,
        split_zagruzka_bands,
        seed_full90_bands,
        set_gemini_model_pro,
        report_unpriced_ojidaniya,
        send_button_test,
        report_unpriced_ojidaniya_xlsx,
        report_zagruzka_gaps_xlsx,
        report_shared_work_centers,
        report_shared_work_centers_xlsx,
        report_cell_input_gaps_xlsx,
        notify_operator_education_lesson,
        report_shared_sap_cells_raw_xlsx,
        report_equipment_sheet,
        report_checklist_setup,
        export_ai_proofs,
        report_proof_archive,
        report_proof_review_sep19_20,
        report_auto_checks_sep20_21,
        report_auto_check_restore,
        report_missed_day_reports,
        report_missed_reports_resend,
        report_filling_times,
        report_t11_proofs,
        report_dispute_queue,
        report_wc_plan_history,
        schedule_catalog_follow_retro,
        report_pin_mismatch,
        report_dept_attendance,
        report_trudoyomkost_register,
        report_admin_objections,
        report_closed_day_trace,
        check_leader_kinds, check_leader_kind_pins,
        preview_leader_rules_sep19,
        patch_task10_description_sep19,
        patch_task11_description_nov09,
        patch_task10_scrollbar_nov16,
        heal_switched_profile_keys,
        rekey_sheet_eras_boot,
        end_dismissed_leaders,
        register_leader_rules_sep19,
        register_leader_rules_sep26,
        register_leader_temp_hours,
        add_leader_auto_checks,
        register_leader_auto_sep20,
        register_leader_auto_t11,
        register_leader_auto_t4,
        register_leader_auto_defects,
        open_kelish_page,
        report_auto_schema,
        add_pp_product_auto_fill,
        add_pp_line_container_cap,
        add_pp_line_priority,
        add_pp_line_plan_approved,
        add_plan_request_labor,
        add_pp_product_archive_columns,
        add_pp_product_uom,
        add_assessment_answer_columns,
        add_assessment_ticket_numbers,
        add_assessment_material_links,
        add_assessment_material_audience,
        seed_hr_kaizen_questions,
        archive_sample_questions,
        seed_tb_safety_questions,
        seed_production_sap_questions,
        add_assessment_translation_columns,
        seed_assessment_translations,
        retranslate_kaizen_cases,
        fix_kaizen_case_spelling,
        replace_tb_questions,
        seed_hr_attestation_questions,
        add_assessment_position,
        add_assessment_hour_place,
        import_december_candidates,
        translate_hr_questions,
        add_pp_product_containers,
        add_forecast_answer_columns,
        add_assistant_run_lease,
        add_wc_groups, letter_shared_cells, report_wc_groups,
        add_education_duration,
        add_education_label,
        migrate_pp_line_daily_key,
        correct_pp_double_counted_days,
        purge_production_history,
        reorder_positions_plan_before_fact,
        latin_twin_codes,
        seed_snabjenets_english_label,
        drop_duplicate_indexes,
        add_speed_audit_indexes,
        fix_orazov_schedule_2026_09_01,
        backfill_role_profiles,
        add_concern_profile_columns, add_concern_done_at, add_concern_level_columns,
        add_concern_level_since, add_concern_escalation_names,
        add_concern_shift_manager, add_concern_category,
        add_concern_seq, add_concern_worker_name, add_concern_deadline_from,
        backfill_concern_profiles, add_concern_owner_columns, backfill_concern_owner,
        backfill_concern_units, add_dm_reachability_columns,
        add_task_comment_author_ref, add_concern_comment_kind_column,
        add_task_comment_kind_column,
        add_concern_worker_columns, match_concern_workers_nov23,
        add_task_assignee_kind_column,
        migrate_concern_solutions_to_thread,
        add_notification_recipient_profile,
        add_notification_center,
        add_leader_submission_columns, add_broadcast_rich_columns,
        add_broadcast_resume_columns, add_broadcast_schedule_column,
        add_action_log_undo_column,
        add_broadcast_failures_column, add_broadcast_pin_columns,
        add_broadcast_draft_rich_column, add_pp_product_op,
        add_downtime_ns_columns,
        add_attendance_supervisor_column, backfill_supervisor_attendance,
        add_attendance_split_columns, purge_cell_exchange_sandbox,
        add_profile_identity_columns, add_activity_profile_key,
        backfill_role_profile_keys,
        backfill_task_profiles, backfill_comment_profiles,
        seed_setup_times,
        add_leader_task_setting_names, add_leader_task_criteria,
        add_leader_task_windows, add_leader_task_deadlines,
        add_leader_task_description,
        add_leader_task_date_check, add_leader_task_time_check,
        add_leader_task_day_check,
        add_leader_task_date_plus,
        add_leader_task_proof_kind, reset_leader_camera_pilot,
        add_leader_task_catalog,
        add_leader_task_example_scope,
        add_leader_day_reopened, add_leader_entry_closed_at,
        add_leader_unit_bot_from,
        set_camera_pilot_bot_from,
        add_leader_photo_client_key,
        add_leader_ai_clocks, sync_leader_ai_dates,
        add_leader_ai_resolution,
        add_leader_ai_reviewed_index,
        add_web_credential_password_enc,
        ensure_internal_api_key, reset_arc_mirror,
        migrate_permission_modes,
        migrate_user_capabilities,
        drop_retired_sheet_sources,
        wipe_cell_perenaladka_history,
        purge_leader_ai_history,
        drop_paused_shift_reviews,
        queue_shift2_backlog,
        move_sanjarbek_checklist_shift,
        land_waiting_leader_links,
    )
    # ⚠ TEMPORARY one-shot — remove this import with its module in the NEXT
    # version. Its own file, so removal is a delete rather than surgery here.
    from app.onetime_purge_test_units import purge_test_units
    # First: every ORM read of a profile selects these two columns.
    run(add_manager_kind_columns)
    run(add_leader_kind_columns)
    run(add_cell_owner_columns)
    run(add_verifix_sync_columns)
    run(add_late_window_columns)
    run(add_dispute_ruling_column)
    run(add_cell_one_process)
    run(add_leader_ended_on)
    run(add_container_request_seen)
    run(add_container_request_accept)
    from app.startup import add_pp_daily_by_op
    run(add_pp_daily_by_op)                     # 7 Dec: pp_daily.sap_by_op — every PPDaily read selects it
    run(add_container_receipt_columns)
    run(add_container_send_columns)
    run(add_container_part_cells)
    run(add_last_seen_column)
    run(add_tg_name_column)
    run(add_edit_requests_batch_id)
    run(add_notification_template_columns)
    run(add_notification_recipient_profile)
    run(add_notification_center)
    run(add_admin_language_column)
    run(add_dm_reachability_columns)
    run(add_profiles_columns)
    run(migrate_cells_table)
    # cells.kpi is on the ORM model: add it before any step reads Cell.
    from app.startup import add_cell_kpi_column
    run(add_cell_kpi_column)
    # cells.bolim_id is on the ORM model too (2026-11-23, the bo'lims).
    from app.startup import add_cell_bolim_column
    run(add_cell_bolim_column)
    # 16 Dec: «Sovutish kameralari» — a reading's copied range and a room's photo.
    from app.startup import add_tech_room_columns
    run(add_tech_room_columns)
    # 22 Dec: when a Hub comment was saved here — what «new» on /hub-tasks counts from
    from app.startup import add_hub_comment_added_at
    run(add_hub_comment_added_at)
    from app.startup import add_hub_comment_edits
    run(add_hub_comment_edits)
    from app.startup import add_hub_task_hub_number
    run(add_hub_task_hub_number)
    # 28 Dec: «Nuqsonlar» — a name out of the shared list / merged into another
    from app.startup import add_defect_name_retired
    run(add_defect_name_retired)
    # 23 Dec: special roles made from Verifix — columns every guard's read selects
    from app.startup import add_special_role_verifix_columns
    run(add_special_role_verifix_columns)
    # equipment.responsible is on the ORM model: add it before /equipment reads it.
    from app.startup import add_equipment_responsible_column
    run(add_equipment_responsible_column)
    # equipment_checks.round_no is on the ORM model too (2026-12-08, three rounds a day).
    from app.startup import add_equipment_check_round_column
    run(add_equipment_check_round_column)
    # equipment / equipment_checks per shift (2026-12-09, «Uskunalar tozaligi»).
    from app.startup import add_equipment_shift_columns
    run(add_equipment_shift_columns)
    # equipment.setup_id / ready*_at (2026-12-16, «Sozlash» — setup photos per machine).
    from app.startup import add_equipment_setup_columns
    run(add_equipment_setup_columns)
    from app.startup import add_api_token_scope_columns
    run(add_api_token_scope_columns)
    from app.startup import add_api_access_endpoints
    run(add_api_access_endpoints)
    run(migrate_cells_leaders_columns)
    # The proof reviewer's single sealed Gemini key becomes a row of the
    # saved-key store (services/ai_review), once.
    # Every feature that calls an AI gets the key + model it ran on before the
    # per-feature «AI kalitlari» tab (once; services/ai_features.seed). Schema
    # phase: the reviewer, the assistant and the decks resolve through it.
    from app.startup import seed_ai_features
    run(seed_ai_features)
    run(migrate_cell_supervisor_column)
    run(migrate_cell_in_load_column)
    # Every cell of a unit whose загрузка is calculated starts ON (once).
    later(turn_on_cells_of_counted_units)
    # Job seekers' HR contact starts as @safiahrrecruiting when none is saved
    # (docs/registration.md); sets the bot's Telegram description that once.
    from app.startup import seed_hr_contact
    later(seed_hr_contact)
    # public.audit's older full-copy loads go, once (docs/data-fixes.md).
    from app.startup import clean_audit_reloads
    later(clean_audit_reloads)
    # The guest Fozilova Dilafruz gets «Smena kunligi» + «Zagruzka fayli» (once).
    from app.startup import grant_dilafruz_pages
    later(grant_dilafruz_pages)
    # …then «Konteynerlar» only: the two pages back, «Ojidaniya» closed for her (once).
    from app.startup import dilafruz_containers_only
    later(dilafruz_containers_only)
    # …and «Konteyner berish» for her (2026-11-14, mirrored in passenger_wsgi.py).
    from app.startup import dilafruz_container_flow
    later(dilafruz_container_flow)
    from app.startup import seed_equipment
    later(seed_equipment)
    # The items the operator's answers place in a cell, linked (once, 2026-12-02, mirrored in passenger_wsgi.py).
    from app.startup import link_equipment_cells
    later(link_equipment_cells)
    from app.startup import link_equipment_cells_rest
    later(link_equipment_cells_rest)
    from app.startup import link_equipment_cells_no_leader
    later(link_equipment_cells_no_leader)
    # «Mas'ul shaxs» from mr_karimoff's sheet (once per pass, 2026-12-19, mirrored in passenger_wsgi.py).
    from app.startup import fill_equipment_people
    later(fill_equipment_people)
    # …and the sheet's machines the register lacked, with their people (docs/equipment.md)
    from app.startup import add_equipment_from_sheet
    later(add_equipment_from_sheet)
    # The owners among the admins (once, 2026-11-27, mirrored in passenger_wsgi.py).
    from app.startup import seed_owners
    later(seed_owners)
    # «Profillar» starts with the profiles that held a token (once, 2026-11-27).
    from app.startup import api_access_from_tokens
    later(api_access_from_tokens)
    # The bo'lims of the «Ichki logistika» floor plans and their cells (once,
    # 2026-11-23, mirrored in passenger_wsgi.py).
    from app.startup import seed_bolims
    later(seed_bolims)
    # 4 Dec: the technologists of the operator's sheet and the cells each covers
    # (services/tech_cells.SEED) — once; the page owns the register after.
    from app.startup import seed_technologist_cells
    later(seed_technologist_cells)
    # 19 Dec: «Yacheyki bez texnologi» — the untied cells' technologists, once
    # (services/tech_cells.RENEW_DEC19), after the seed.
    from app.startup import renew_technologist_cells_dec19
    later(renew_technologist_cells_dec19)
    # 16 Dec: the first cooling room and its door photo (services/tech_rooms.SEED)
    # — once; the page owns the register after.
    from app.startup import seed_tech_rooms
    later(seed_tech_rooms)
    from app.startup import nuriddin_container_logistics
    later(nuriddin_container_logistics)
    from app.startup import nuriddin_cat_e
    later(nuriddin_cat_e)
    from app.startup import yusuf_sees_nuriddin
    later(yusuf_sees_nuriddin)
    from app.startup import yusuf_container_logistics
    later(yusuf_container_logistics)
    from app.startup import davron_container_logistics
    later(davron_container_logistics)
    from app.startup import davron_no_idle_time
    later(davron_no_idle_time)          # after it: no ojidaniya for him
    from app.startup import alisher_container_logistics
    later(alisher_container_logistics)
    from app.startup import asqar_containers_no_idle
    later(asqar_containers_no_idle)          # after it: copies Alisher's grants
    from app.startup import jumanazar_like_alisher
    later(jumanazar_like_alisher)            # 1 Dec: Alisher's entries mirrored onto Mamatov Jumanazar
    from app.startup import hasan_kitchen_guest
    later(hasan_kitchen_guest)               # 1 Dec: a guest for Abdullayev Hasan, «Oshxona» only
    from app.startup import artikova_a2733_group_b
    later(artikova_a2733_group_b)            # 1 Dec: Artikova Masuda's A2733 eclair lines → group B
    from app.startup import artikova_a2733_group_a
    later(artikova_a2733_group_a)            # 3 Dec: her other A2733 lines → group A
    from app.startup import artikova_a1280_from_a1281
    later(artikova_a1280_from_a1281)         # 17 Dec: her 2nd-shift team A1280 = A1281's lines
    from app.startup import artikova_shift2_unit
    later(artikova_shift2_unit)              # 17 Dec: her shift-2 unit takes A1280
    from app.startup import niyozov_8610_from_raximova
    later(niyozov_8610_from_raximova)        # 21 Dec: cell 8610 → Niyozov Izzatilla's unit
    from app.startup import niyozov_b2943_from_b2942
    later(niyozov_b2943_from_b2942)          # 22 Dec: B2943 takes B2942's 22.12 ПЛАН, «Qo'lda» (once)
    from app.startup import artikova_s129_dec20
    later(artikova_s129_dec20)   # 20 Dec: her S00000129 at A2731, ПЛАН / ФАКТ 1008 (once)
    from app.startup import guest_soy_quality
    later(guest_soy_quality)                 # 17 Dec: Soy Tatyana, guest, the Quality app read-only
    # 24 Nov: four brigadirs' plan and headcount carried 23 → 24 Nov, into
    # what the 24th leaves empty (once; mirrored in passenger_wsgi.py).
    from app.startup import carry_plan_nov24
    later(carry_plan_nov24)
    # The Almaty plant (Kazakhstan), its unit and its 83-line catalogue (once,
    # 2026-11-20, mirrored in passenger_wsgi.py).
    from app.startup import add_almaty_plant
    later(add_almaty_plant)
    # …then that unit takes its head's name, Akramova Munisa, «Brigadir o'rnida»
    # (once, 2026-11-20; after the step above, in both entrypoints).
    from app.startup import name_almaty_unit
    later(name_almaty_unit)
    # …and its second form replaces the catalogue: 84 lines, Команда 8898 ·
    # 6866 · 9888 (once, 2026-11-21; after both steps above, in both entrypoints).
    from app.startup import replace_almaty_catalog
    later(replace_almaty_catalog)
    # …and its four cells, on that unit (once, 2026-11-21; after the steps above,
    # in both entrypoints).
    from app.startup import add_almaty_cells
    later(add_almaty_cells)
    from app.startup import seed_container_send_areas
    later(seed_container_send_areas)
    from app.startup import container_flow_notify_on, containers_tv_managers
    later(container_flow_notify_on)
    later(containers_tv_managers)
    from app.startup import leaders_kpi_open
    later(leaders_kpi_open)
    from app.startup import tasker_results_open
    later(tasker_results_open)            # 8 Dec: «Tasker natijalari» to every production role
    from app.startup import kru_audits_grants
    later(kru_audits_grants)              # 16 Dec: «KRU auditlari» opens to whoever opened «Auditlar»' KRU tab
    from app.startup import kru_audits_supervisors
    later(kru_audits_supervisors)         # 19 Dec: «KRU auditlari» to every brigadir, own unit, read-only
    from app.startup import guest_xasanov_tech_audit
    later(guest_xasanov_tech_audit)       # 30 Nov: a technologist's guest profile, «Jarimalar» only
    from app.startup import guest_erkinov_cells
    later(guest_erkinov_cells)            # 1 Dec: a guest who sees only /cells
    from app.startup import guests_cells_dec01
    later(guests_cells_dec01)             # 1 Dec: four more, tied to Verifix, logins DM'd to Burkhon
    from app.startup import guest_ibaydullayev_like_erkinov
    later(guest_ibaydullayev_like_erkinov)  # 18 Dec: a guest with Erkinov's permissions, login card to Burkhon
    from app.startup import guest_med_check_by_phone
    later(guest_med_check_by_phone)       # 21 Dec: the worker of +998933881591 — a guest, «Tibbiy ko'rik» only, login card to Burkhon
    from app.startup import guest_med_check_marks
    later(guest_med_check_marks)          # 21 Dec: that guest marks visits and plans the clinic too (page.admin.med-check)
    from app.startup import assistant_top_managers, orb_on_voice_key, speech_on_voice_key
    later(assistant_top_managers)
    later(speech_on_voice_key)
    later(orb_on_voice_key)
    from app.startup import equipment_on_review_key
    later(equipment_on_review_key)        # 5 Dec: the equipment judge on the reviewer's key
    from app.startup import equipment_setup_role
    later(equipment_setup_role)           # 16 Dec: «equipment.setup» on «Automation Specialist»
    from app.startup import safety_guide_link
    later(safety_guide_link)              # 9 Dec: «Mehnat muhofazasi…» material → the in-app guide
    from app.startup import cell_guide_link
    later(cell_guide_link)                # 9 Dec: «Yacheykani tashkil qilish…» material → the in-app guide
    from app.startup import kaizen_guide_link
    later(kaizen_guide_link)              # 9 Dec: « O'quv Qo'llanma» (daily kaizen) material → the in-app guide
    from app.startup import quality_guide_link
    later(quality_guide_link)             # 10 Dec: «Качество и пищевая безопасность» material → the in-app guide
    from app.startup import haccp_guide_link
    later(haccp_guide_link)               # 10 Dec: «НАССР на русско-узбекском» material → the same guide
    from app.startup import hr_guide_link
    later(hr_guide_link)                  # 14 Dec: «HR: jamoa va kommunikatsiya» material → its guide (added if none)
    from app.startup import haccp_own_guide_link
    later(haccp_own_guide_link)           # 21 Dec: «НАССР на русско-узбекском» → its OWN guide (HACCP)
    from app.startup import haccp_material_rename
    later(haccp_material_rename)          # 21 Dec: …and that material takes the guide's name (after the step above)
    from app.startup import special_roles_by_hand_gone
    later(special_roles_by_hand_gone)    # 23 Dec: the hand-made special roles go (once)
    from app.startup import material_views_backfill
    later(material_views_backfill)        # 23 Dec: the openings of «Materiallar» known from before they were counted
    from app.startup import sap_page_to_production_app
    later(sap_page_to_production_app)     # 9 Dec: «SAP fayllari» into the Production app of a saved layout
    from app.startup import kitchen_medcheck_into_hr
    later(kitchen_medcheck_into_hr)       # 22 Dec: «Oshxona» and «Tibbiy ko'rik» into the HR app of a saved layout
    from app.startup import container_receive_brigadirs
    later(container_receive_brigadirs)
    from app.startup import container_flow_managers_alerts_on
    later(container_flow_managers_alerts_on)
    from app.startup import container_extra_brigadirs, container_extra_brigadirs_off
    later(container_extra_brigadirs)
    later(container_extra_brigadirs_off)     # after it: closed again the same day
    # 21 Nov: the board for AXO and the logistics people; the shift managers'
    # container alerts off (after the 17 Nov one-shot that switched them on)
    from app.startup import containers_who_sees_what
    later(containers_who_sees_what)
    from app.startup import container_watch_shift_managers_off
    later(container_watch_shift_managers_off)   # the same evening: only the board for them
    from app.startup import container_accept_step_on
    later(container_accept_step_on)             # 24 Nov: «Qabul qilish» open to logistics (once)
    from app.startup import container_day_opens_at_06
    later(container_day_opens_at_06)            # 1 Dec: the container day opens at 06:00 — 06/07 requests re-keyed (once)
    from app.startup import cell_hours_akbarov_night
    later(cell_hours_akbarov_night)                   # 6 Dec: Akbarov Tursunali's unit works 20:00–07:00 (once)
    from app.startup import sap_qty_suvonov_on
    later(sap_qty_suvonov_on)                         # 7 Dec: Suvonov Elshod's Reja/Fakt read from SAP (once)
    from app.startup import sap_phase_split_artikova
    later(sap_phase_split_artikova)
    from app.startup import a2731_base_day_before
    later(a2731_base_day_before)                      # 8 Dec: A2731's steps on their own SAP date (once)                   # 7 Dec: A1231's PF / GP SAP reja apart, from 7 Dec (once)
    from app.startup import s182_a2751_own_date
    later(s182_a2751_own_date)                        # 9 Dec: S00000182's 0020 at A2751 on its own SAP date (once)
    from app.startup import a2751_own_date
    later(a2751_own_date)                             # 11 Dec: every A2751 step on its own SAP date (once)
    from app.startup import f2592_a28910_own_date
    later(f2592_a28910_own_date)                      # 12 Dec: F00002592's step at A28910 on its own SAP date (once)
    from app.startup import f561_a0081_own_date
    later(f561_a0081_own_date)                        # 12 Dec: F00000561's step at A0081 on its own SAP date (once)
    from app.startup import a0081_own_date
    later(a0081_own_date)                             # 12 Dec: A0081 on its orders' start date, plan + fakt (once)
    from app.startup import a0081_back_to_start
    later(a0081_back_to_start)                        # 14 Dec: A0081 restated again after the revert (once)
    from app.startup import a0081_rejoin_every_line
    later(a0081_rejoin_every_line)                    # 14 Dec: A0081 lines added after 12.12 re-joined (once)
    from app.startup import f561_sunday_to_monday
    later(f561_sunday_to_monday)                      # 14 Dec: F00000561's Sunday order at A0081 on Monday (once)
    from app.startup import s1863_pieces_as_kg
    later(s1863_pieces_as_kg)                         # 12 Dec: S00001863's piece steps in kg (once)
    from app.startup import s1864_pieces_as_kg
    later(s1864_pieces_as_kg)                         # 12 Dec: S00001864's piece steps in kg (once)
    from app.startup import s1865_pieces_as_kg
    later(s1865_pieces_as_kg)                         # 14 Dec: S00001865's piece steps in kg (once)
    from app.startup import a1231_lone_own_date
    later(a1231_lone_own_date)                        # 9 Dec: a product's only step at A1231 on its own SAP date (once)
    from app.startup import tasker_cells_seed
    later(tasker_cells_seed)                    # 27 Nov: each Tasker department's cells stored (once)
    from app.startup import tasker_cells_add_4323
    later(tasker_cells_add_4323)                # 2 Dec: 4323 joins «Оформление Тортов 1.23» (once)
    from app.startup import tasker_cells_add_rest
    later(tasker_cells_add_rest)                # 2 Dec: the workbooks' other cells join their departments (once)
    from app.startup import drop_demo_world_schema
    later(drop_demo_world_schema)               # 18 Dec: the old demo world's `demo` schema and members setting dropped
    from app.startup import container_cols_three_brigadirs
    later(container_cols_three_brigadirs)       # 22 Nov: three brigadirs see the container columns
    from app.startup import container_cols_aripova
    later(container_cols_aripova)               # 22 Nov, later: and Aripova Manzura
    from app.startup import container_cols_abdukarimov
    later(container_cols_abdukarimov)           # 22 Nov, later still: and Abdukarimov Sanjar
    from app.startup import container_cols_almaty
    later(container_cols_almaty)                # 22 Nov, later again: and the Almaty unit
    from app.startup import container_cols_close_five
    later(container_cols_close_five)            # 22 Nov, last: closed again for all five
    from app.startup import almaty_checklist_nov27
    later(almaty_checklist_nov27)               # 27 Nov: Almaty's 11 tasks; arms the 28 Nov switch
    from app.startup import container_cols_artikova
    later(container_cols_artikova)              # 23 Nov: Artikova Masuda sees them
    from app.startup import container_cols_ochilov
    later(container_cols_ochilov)               # 24 Nov: and Murodali Ochilov
    from app.startup import idle_4412_not_stopped
    later(idle_4412_not_stopped)                # 22 Nov: 4412's 08:10–15:50 wait was not a stop
    from app.startup import drop_unconnected_guests
    later(drop_unconnected_guests)              # 24 Nov: the 29 unconnected guests, PwC kept
    from app.startup import plan_copy_nov24
    later(plan_copy_nov24)                      # 24 Nov: today's ПЛАН onto 25 Nov, every unit (once)
    from app.startup import people_copy_nov24
    later(people_copy_nov24)                    # 24 Nov: and the first shift's «Odam soni» (once)
    from app.startup import plan_copy_nov25
    later(plan_copy_nov25)                      # 25 Nov: the first shift's ПЛАН onto 26 Nov (once)
    from app.startup import people_copy_nov25
    later(people_copy_nov25)                    # 25 Nov: and its «Odam soni» (once)
    from app.startup import shift1_copy_nov26
    later(shift1_copy_nov26)                    # 26 Nov: the first shift's ПЛАН, then «Odam soni», onto 27 Nov (once)
    from app.startup import undo_copy_nov27_five
    later(undo_copy_nov27_five)                 # 26 Nov: that copy taken back for five supervisors (once)
    from app.startup import shift1_copy_nov30
    later(shift1_copy_nov30)                    # 30 Nov: the first shift's ПЛАН, then «Odam soni», onto 1 Dec (once)
    from app.startup import shift1_copy_dec03
    later(shift1_copy_dec03)                    # 3 Dec: the first shift's ПЛАН, then «Odam soni», onto 4 Dec (once)
    from app.startup import shift1_copy_dec04
    later(shift1_copy_dec04)                    # 5 Dec: the first shift's 4 Dec ПЛАН, then «Odam soni», onto 5 Dec (once)
    from app.startup import suvonov_plan_dec07_to_dec08
    later(suvonov_plan_dec07_to_dec08)          # 8 Dec: Suvonov's code-less 7 Dec ПЛАН onto 8 Dec (once)
    from app.startup import suvonov_sap_plan_dec07_to_dec08
    later(suvonov_sap_plan_dec07_to_dec08)      # 8 Dec: and his 7 Dec SAP ПЛАН onto 8 Dec until the file comes (once)
    from app.startup import task4_ghost_cards_dec08
    later(task4_ghost_cards_dec08)              # 8 Dec: task 4 points given back for Tasker cards a department lacks (once)
    from app.startup import task4_card_list_dec17
    later(task4_card_list_dec17)                # 17 Dec: the same, re-judged on Tasker's own card list (once)
    from app.startup import camera_clock_rejudge_dec24
    later(camera_clock_rejudge_dec24)           # 24 Dec: camera proofs stamped at the day's first second, re-judged by arrival (once)
    from app.startup import camera_clock_notify_dec25
    later(camera_clock_notify_dec25)            # 25 Dec: the leaders whose task counts again are told (once)
    from app.startup import sap_qty_suvonov_off
    later(sap_qty_suvonov_off)                  # 8 Dec: Suvonov's ПЛАН typed by hand again, from 8 Dec (once)
    from app.startup import sap_qty_suvonov_dec09
    later(sap_qty_suvonov_dec09)                # 9 Dec: Suvonov's ПЛАН = SAP reja on the 9th only (once)
    from app.startup import sap_own_date_suvonov
    later(sap_own_date_suvonov)                 # 8 Dec: Suvonov's SAP reja re-read by each step's own date (once)
    from app.startup import sap_start_day_suvonov
    later(sap_start_day_suvonov)                # 8 Dec: …and by each order's start day (once)
    from app.startup import sap_start_here_suvonov
    later(sap_start_here_suvonov)               # 8 Dec: …the start read at his teams only (once)
    from app.startup import maksumov_b2881_labor_back
    later(maksumov_b2881_labor_back)            # 16 Dec: B2881's morning labor back (once)
    from app.startup import maksumov_b2881_plan_back
    later(maksumov_b2881_plan_back)             # 16 Dec: …and the typed ПЛАН follows the lines back (once)
    from app.startup import maksumov_b2881_midday_plan
    later(maksumov_b2881_midday_plan)           # 16 Dec: …BISKONTE 179 → 20, TRI SHOK 10 → 2, the morning's (once)
    from app.startup import maksumov_b2881_source_sap
    later(maksumov_b2881_source_sap)            # 16 Dec: B2881's SAP-coded lines «Manba» → SAP (once)
    from app.startup import abdukarimov_a1871_lines
    later(abdukarimov_a1871_lines)               # 16 Dec: 33 new positions on A1871 (once)
    from app.startup import own_day_refill_nov27_28
    later(own_day_refill_nov27_28)              # 28 Nov: 27–28.11 SAP re-stated by the file's own day (once)
    from app.services import zaga_k_nov27_28
    later(zaga_k_nov27_28.run)                  # 28 Nov: 27–28.11 zaga re-dated by col K, re-ingested (once)
    from app.services import zaga_opday_nov29
    later(zaga_opday_nov29.run)                 # 29 Nov: F00000548 counted per operation day, re-ingested (once)
    from app.services import faza_gap_nov29
    later(faza_gap_nov29.run)                   # 30 Nov: the 30.11 file's 29.11-dated steps filed as 29.11, 30.11 re-ingested (once)
    from app.startup import umarbek_containers_all
    later(umarbek_containers_all)               # 25 Nov: every container page for Umarbek Karimov (once)
    from app.startup import play_reviewer_profile
    later(play_reviewer_profile)                # 25 Nov: the Google Play reviewer login (once)
    from app.startup import play_reviewer_login
    later(play_reviewer_login)                  # 25 Nov: its holder + browser login, DM'd to Burkhon (once)
    from app.startup import operator_account_grants_nov30
    later(operator_account_grants_nov30)        # 30 Nov: Burkhon's 12 Aug account grants cleared (once)
    from app.startup import web_logins_backfill_nov28
    later(web_logins_backfill_nov28)            # 28 Nov: a site login for every profile without one (once)
    from app.startup import web_logins_guests_nov30
    later(web_logins_guests_nov30)              # 30 Nov: the same for guest profiles (once)
    from app.startup import reject_drafts_on_closed_days
    later(reject_drafts_on_closed_days)         # 26 Nov: #2350, a draft on a closed day, rejected by its closer (once)
    from app.startup import almaty_top_manager_plant
    later(almaty_top_manager_plant)             # 26 Nov: Almaz Khusainov pinned to the Almaty plant (once)
    # The two shared phones the «no pages» sign-out wiped, restored (20 Nov, once).
    from app.startup import restore_wiped_accounts
    later(restore_wiped_accounts)
    # The 13 Nov leader window edits count from 13 Nov, not every night (once).
    from app.startup import date_window_edits_nov13
    later(date_window_edits_nov13)
    # Two dismissed leaders' Telegram links, removed (13 Nov, once).
    from app.startup import unbind_ended_leaders_nov13
    later(unbind_ended_leaders_nov13)
    # The 12 cells the sync hid in October count for October (once).
    from app.startup import backdate_dispatch_cells_october
    later(backdate_dispatch_cells_october)
    # Two roster fixes from the lost-workers audit (20 Nov, once).
    from app.startup import fix_lost_workers_nov20
    later(fix_lost_workers_nov20)
    from app.startup import mark_sent_home_doc_nov20
    later(mark_sent_home_doc_nov20)
    # Ibragimjonov Farrux stops counting from 16 Nov, his transfer's day (21 Nov, once).
    from app.startup import farrux_cutoff_nov16
    later(farrux_cutoff_nov16)
    # HR's cells out of the leaders' KPI + six turnover reasons (16 Nov, once).
    from app.startup import kpi_off_cells_nov16
    later(kpi_off_cells_nov16)
    # The operator's list of cells NOT counted in the загрузка (once).
    later(untick_cells_in_load)
    run(add_attendance_upload_source)
    run(add_arc_legacy_warehouse_columns)
    run(add_arc_legacy_equipment_columns)
    run(add_arc_legacy_cell_columns)
    run(add_cell_shift_times)
    run(add_cell_archive)
    later(seed_verifix_sync)
    run(add_wc_groups)
    run(add_education_thumb_url)
    run(add_idle_interval_client_key)
    run(add_idle_interval_cleaners)
    run(add_idle_solution_manager)
    run(add_idle_solution_event)
    run(add_idle_solution_done_at)
    run(add_idle_solution_due_date)
    run(add_turnover_month_people_approx)
    run(add_leader_task_cell)
    run(add_late_proof_provenance)
    run(add_late_proof_timing)
    run(migrate_dispute_stages)
    run(merge_brigadir_tasks_page)
    # 2026-10-19: the four leaders' KPI page keys → `leaders-kpi` (the merged
    # page); the stored matrix's roles are dropped, grants renamed.
    run(merge_leader_kpi_pages)
    run(create_action_log)
    # After the dispute stage columns and the action register it reports
    # into. One-shot: pre-September objections + late proofs, deleted.
    later(purge_pre_september_appeals)
    # One-shot: «Ish grafigi» starts 4 Oct 2026 — earlier marks cleared.
    later(purge_kelish_marks_before_start)
    # After the purge, so appeals it deletes never get a thread written.
    later(backfill_appeal_threads)
    later(repair_appeal_threads)
    later(letter_shared_cells)
    run(migrate_cell_ojidaniya_percat)
    run(migrate_cell_perenaladka)
    run(migrate_idle_interval_status)
    later(approve_pending_idle_requests)
    run(migrate_attendance_batches)
    later(seed_att_included_from_last_day)
    later(seed_idle_source_pilot)
    later(seed_pp_autofill_default)
    later(set_forecast_autocall_capacity)
    later(split_zagruzka_bands)
    later(seed_full90_bands)
    later(set_gemini_model_pro)
    run(add_pp_product_auto_fill)
    run(add_pp_line_container_cap)
    run(add_pp_line_plan_approved)
    run(add_plan_request_labor)
    run(add_pp_line_priority)
    run(add_pp_product_archive_columns)
    run(add_pp_product_uom)
    run(add_assessment_answer_columns)
    run(add_assessment_ticket_numbers)   # «Bilet №» — every draw takes a number
    run(add_assessment_hour_place)       # the exam's hour and place
    run(add_assessment_position)         # leader · supervisor — what a sitting is for
    run(add_assessment_material_links)   # «Materiallar» — a material may be a link
    run(add_assessment_material_audience)   # «Materiallar» — who sees a material
    # ⚠ TEMPORARY one-shot (2026-11-09): TB questions → OKK, the HR and Kaizen
    # documents' questions into the «Nomzodlarni baholash» bank. Remove with
    # startup.seed_hr_kaizen_questions and services/assessment_seed_hr_kaizen_nov09.py
    # once its flag reads «done».
    later(seed_hr_kaizen_questions)
    later(archive_sample_questions)
    # ⚠ TEMPORARY one-shot (2026-11-17): «ТБ бўйича саволлар» — 20 questions into
    # the empty TB bank. AFTER the two above (their TB → OKK move). Remove with
    # startup.seed_tb_safety_questions and services/assessment_seed_tb_nov17.py
    # once its flag reads «done».
    later(seed_tb_safety_questions)
    # ⚠ TEMPORARY one-shot (2026-11-17): the SAP file's 10 questions into the
    # Production bank + its 12 samples archived. Remove with
    # startup.seed_production_sap_questions and
    # services/assessment_seed_production_nov17.py once its flag reads «done».
    later(seed_production_sap_questions)
    run(add_assessment_translation_columns)   # a question's text in the other UI languages
    # ⚠ TEMPORARY one-shot (2026-12-08): the Kaizen and Production questions
    # translated into the other three languages. AFTER the seeds above. Remove
    # with startup.seed_assessment_translations and
    # services/assessment_tr_kaizen_production_dec08.py once its flag reads «done».
    later(seed_assessment_translations)
    # ⚠ TEMPORARY one-shot (2026-12-11): the Kaizen cases edited in Latin after
    # that morning get their translations rewritten. AFTER seed_assessment_translations.
    # Remove with startup.retranslate_kaizen_cases and
    # services/assessment_tr_kaizen_cases_dec11.py once its flag reads «done».
    later(retranslate_kaizen_cases)
    # ⚠ TEMPORARY one-shot (2026-12-11): the same cases' Latin spelling slips
    # corrected. AFTER retranslate_kaizen_cases (keyed by the uncorrected text).
    # Remove with startup.fix_kaizen_case_spelling and
    # services/assessment_spelling_kaizen_dec11.py once its flag reads «done».
    later(fix_kaizen_case_spelling)
    # ⚠ TEMPORARY one-shot (2026-12-09): the TB bank replaced — its questions
    # archived, the new test's 30 in. AFTER seed_tb_safety_questions. Remove with
    # startup.replace_tb_questions and services/assessment_seed_tb_dec09.py once
    # its flag reads «done».
    later(replace_tb_questions)
    # ⚠ TEMPORARY one-shot (2026-12-17): the HR attestation's 6 questions join
    # the HR bank, with their translations. Remove with
    # startup.seed_hr_attestation_questions and services/assessment_seed_hr_dec17.py
    # (and its test) once its flag reads «done».
    later(seed_hr_attestation_questions)
    # ⚠ TEMPORARY one-shot (2026-12-17): HR's 14 questions of 2026-11-09 get
    # their uz · ru · en translations. Remove with startup.translate_hr_questions
    # and services/assessment_tr_hr_dec17.py (and its test) once its flag reads
    # «done».
    later(translate_hr_questions)
    # ⚠ TEMPORARY one-shot (2026-12-22): December's candidates from the
    # operator's file. AFTER every question import, so a ticket is drawn from
    # the whole bank. Remove with startup.import_december_candidates and
    # services/assessment_candidates_dec22.py (and its test) once its flag
    # reads «done».
    later(import_december_candidates)
    run(add_pp_product_containers)
    run(add_forecast_answer_columns)
    run(add_assistant_run_lease)
    run(add_education_duration)
    run(add_education_label)
    run(migrate_pp_line_daily_key)
    later(correct_pp_double_counted_days)
    later(purge_production_history)
    later(reorder_positions_plan_before_fact)
    later(latin_twin_codes)
    later(seed_snabjenets_english_label)
    later(drop_duplicate_indexes)
    later(add_speed_audit_indexes)
    later(fix_orazov_schedule_2026_09_01)
    later(map_arc_brigadas_db)
    run(add_concern_profile_columns)
    run(add_concern_done_at)
    run(add_concern_level_columns)
    run(add_concern_level_since)
    run(add_concern_escalation_names)
    run(add_concern_shift_manager)
    run(add_concern_category)
    run(add_concern_seq)
    run(add_concern_worker_name)
    run(add_concern_deadline_from)
    run(add_concern_owner_columns)
    run(add_task_comment_author_ref)
    run(add_concern_comment_kind_column)
    run(add_task_comment_kind_column)
    run(add_concern_worker_columns)
    run(add_task_assignee_kind_column)
    run(migrate_concern_solutions_to_thread)
    run(add_leader_submission_columns)
    run(add_broadcast_rich_columns)
    run(add_broadcast_resume_columns)
    run(add_broadcast_schedule_column)
    run(add_action_log_undo_column)
    run(add_broadcast_failures_column)
    run(add_broadcast_pin_columns)
    run(add_broadcast_draft_rich_column)
    run(add_pp_product_op)
    run(add_downtime_ns_columns)
    run(add_attendance_supervisor_column)
    run(add_attendance_split_columns)
    later(purge_cell_exchange_sandbox)
    # After the column exists — it inserts rows carrying the flag.
    later(backfill_supervisor_attendance)
    run(add_leader_task_setting_names)
    run(add_leader_task_criteria)
    run(add_leader_task_windows)
    run(add_leader_task_deadlines)
    run(add_leader_task_description)
    run(add_leader_task_date_check)
    run(add_leader_task_time_check)
    run(add_leader_task_day_check)
    run(add_leader_task_date_plus)
    # Schema for the automatic checklist tasks. Permanent, not a one-shot:
    # `create_all` never ALTERs an existing table, and the ledger's unique key
    # is an EXPRESSION index. It MUST run here, with the other DDL and before
    # `report_leader_deadline_rules` — that report is the only caller of
    # `leader_auto_rollout.self_check`, and with the column still missing every
    # ORM read of LeaderTaskDef raises, so the boot that applies the rollout
    # would be the one boot whose self-check was skipped.
    run(add_leader_auto_checks)
    run(add_leader_task_proof_kind)
    run(add_leader_task_catalog)
    run(add_leader_task_example_scope)
    run(add_leader_entry_closed_at)
    run(add_leader_day_reopened)
    run(add_leader_unit_bot_from)
    # After the column exists — both of these write values into it.
    later(reset_leader_camera_pilot)
    later(set_camera_pilot_bot_from)
    run(add_leader_photo_client_key)
    run(add_leader_ai_resolution)
    run(add_leader_ai_reviewed_index)
    # After add_leader_ai_resolution — the backfill reads reviewed rows.
    run(add_leader_ai_clocks)
    run(add_profile_identity_columns)
    run(add_activity_profile_key)
    run(add_web_credential_password_enc)
    # The /arc integration: seed the internal key into .env (and into this
    # process) BEFORE the mirror reset and before register_arc_jobs below,
    # which declines outright without one.
    run(ensure_internal_api_key)
    run(reset_arc_mirror)
    run(migrate_multi_roles)
    # After migrate_multi_roles — it owns the table's columns; this re-keys it.
    run(migrate_leader_role_uniqueness)
    later(backfill_leader_page_access)
    later(open_cells_page_to_supervisors)
    later(open_production_page_to_managers)
    # «Vazifalar» for top-managers — a no-op until the first day
    # (`task_board.OPEN_FROM`), once per database after it.
    from app.services import task_board as _task_board
    later(_task_board.open_page_to_top_managers)
    run(seed_admins)
    run(seed_languages)
    run(seed_managers_and_sources)
    # After the manager seed, so freshly seeded units land in the first factory
    # instead of staying unassigned.
    run(migrate_factories)
    run(add_role_profile_factory)
    later(drop_retired_sheet_sources)
    later(wipe_cell_perenaladka_history)
    later(purge_leader_ai_history)
    # After purge_leader_ai_history (no point re-judging rows about to be
    # dropped) and after the window + clocks columns it reads exist.
    later(sync_leader_ai_dates)
    # After the date sync, which is what settles a row's shift: the pause
    # cleanup reads it to decide what leaves the queue.
    later(drop_paused_shift_reviews)
    # After the pause cleanup and the date sync it reads: the backlog is only
    # queueable once a row's shift is settled, and only while nothing is paused.
    later(queue_shift2_backlog)
    later(backfill_role_profiles)
    later(backfill_concern_profiles)
    later(backfill_concern_owner)
    # After the cell + manager seeds — it reads both to resolve a concern's unit.
    later(backfill_concern_units)
    later(backfill_role_profile_keys)
    later(backfill_task_profiles)
    later(backfill_comment_profiles)
    run(migrate_user_capabilities)
    run(migrate_permission_modes)
    later(seed_exchange_tasks)
    later(seed_production_pilot)
    later(seed_setup_times)
    later(resync_production_catalog)
    later(relax_pp_upload_manager)
    later(backfill_pp_actual_from_deliv)
    later(rescale_pp_efficiency_base)
    later(backfill_day_approvals)
    later(backfill_day_closures)
    later(backfill_deletion_batch_ids)
    from app.telegram_bot import setup_webhook
    later(setup_webhook)
    # Continue any broadcast fan-out orphaned by a process restart mid-send
    # (mirrored in passenger_wsgi.py — prod boots through that entrypoint).
    from app.routers.broadcast import register_scheduled_broadcasts, resume_stuck_broadcasts
    run(resume_stuck_broadcasts)
    # Background jobs. The scheduler holds its timers in memory only, so every
    # boot rebuilds them from the rows that own them; a deploy landing between
    # composing a broadcast and its send time therefore costs nothing.
    run(start_scheduler)
    run(register_scheduled_broadcasts)
    # The AI proof reviewer used to move only when a human hit Refresh; now the
    # queue drains itself (mirrored in passenger_wsgi.py).
    from app.services.leader_ai import register_drain_job
    run(register_drain_job)
    # Per-task submission: close tasks whose deadline has gone by.
    from app.services.leader_close import register_autoclose_job
    run(register_autoclose_job)

    # ⚠ TEMPORARY report (2026-10-26) — where «Odam soni» on «Zagruzka fayli»
    # and the загрузка's own headcount count different typed pins, with the
    # load each affected unit-day reads now against the page's own Σ. READ-ONLY,
    # DMed once. Only SCHEDULES a job (one flag read), so it sits in the boot
    # phase. Remove this line, `startup.report_pin_mismatch` and
    # `services/pin_mismatch_report.py` once it has been sent.
    run(report_pin_mismatch)



    # The day-reconciliation watch: DMs admins when the platform stops showing
    # someone the uploaded file says worked (services/attendance_reconcile).
    from app.services.attendance_watch import register_watch as register_reconcile_watch
    run(register_reconcile_watch)
    # ARC ticket mirror: quick pass every 15 min, full walk nightly + boot
    # catch-up (mirrored in passenger_wsgi.py; skips without credentials).
    from app.services.arc_sync import register_boot_jobs as register_arc_jobs
    run(register_arc_jobs)
    # The OLD login API's mirror (/arc-legacy): same cadence, its own tables and
    # job ids, full walk at 03:45 (mirrored in passenger_wsgi.py; skips without
    # the ARC_USERNAME/ARC_PASSWORD credential).
    from app.services.arc_legacy_sync import register_boot_jobs as register_arc_legacy_jobs
    run(register_arc_legacy_jobs)
    # The call forecast, sent by the clock: shift 1 at 19:00, shift 2 at 06:00,
    # each for its own next shift-day (mirrored in passenger_wsgi.py).
    from app.services.forecast_autocall import register_jobs as register_autocall_jobs
    run(register_autocall_jobs)
    # «Imtihon»: expire overdue attempts at 00:05, due-soon notices at 09:00
    # (mirrored in passenger_wsgi.py).
    from app.services import test_world_seed
    run(test_world_seed.register_jobs)          # 18 Dec: the test profiles' history rebuilt at 05:00
    later(test_world_seed.ensure)               # …and once at boot when the last build is from an earlier day
    # While a test plant exists its process is ALWAYS up — its scheduler sends
    # the test leader's and brigadir's reminders (app/test_world_proc.py);
    # started now, kept alive every minute; nothing spawned without a test plant.
    from app import test_world_proc as _twp
    later(_twp.start_keeper)
    from app.services.exam import register_jobs as register_exam_jobs
    run(register_exam_jobs)
    # «Kutish yechimlari»: the daily reminder of what waits on a brigadir and a
    # cause's owner — shift 1 and owners from 10:00, shift 2 from 22:00
    # (mirrored in passenger_wsgi.py).
    from app.services.idle_solution_reminder import register_jobs as register_idle_reminder_jobs
    run(register_idle_reminder_jobs)
    # «Kadrlar qo'nimsizligi»: read Verifix's directory nightly at 23:40 (a
    # month's last read takes its list of working people), close ended
    # months at 09:05, catch up after boot (mirrored in passenger_wsgi.py).
    from app.services.turnover_sync import register_jobs as register_turnover_jobs
    run(register_turnover_jobs)
    # «Tarkib» on /workers: read Verifix's working people (gender, age,
    # hiring date, coarse place) every 3 h and after boot (mirrored).
    from app.services.workforce import register_jobs as register_workforce_jobs
    run(register_workforce_jobs)
    # «Toifaga muvofiqlik»: read Verifix's three HR journals nightly at 23:55
    # (after the directory), catch up after boot (mirrored in passenger_wsgi.py).
    from app.services.category_sync import register_jobs as register_category_jobs
    run(register_category_jobs)
    # «O'z vaqtida yetkazish»: read the on-time sheet every two hours from
    # 07:20, and catch up after boot (mirrored in passenger_wsgi.py).
    from app.services.ontime_sync import register_jobs as register_ontime_jobs
    run(register_ontime_jobs)
    # «Brak hisoboti»: read the defect sheet every two hours from 07:40, and
    # catch up after boot (mirrored in passenger_wsgi.py).
    from app.services.brak_sync import register_jobs as register_brak_jobs
    run(register_brak_jobs)
    # «Attestatsiya»: learn's scores, read hourly at :25 and after boot
    # (mirrored in passenger_wsgi.py).
    from app.services.attest_sync import register_jobs as register_attest_jobs
    run(register_attest_jobs)
    # The Kaizen app's projects, read hourly at :40 and after boot (mirrored in
    # passenger_wsgi.py).
    from app.services.kaizen_app import register_jobs as register_kaizen_app_jobs
    run(register_kaizen_app_jobs)
    # The Hub task sync: our nightly pull of the Hub's tasks at 03:00
    # (mirrored in passenger_wsgi.py).
    from app.services.hub_engine import register_jobs as register_hub_jobs
    run(register_hub_jobs)
    # «Hisobotlar» Personnel → Verifix time kinds: read the current month every
    # three hours (the month before until the 7th), catch up after boot
    # (mirrored in passenger_wsgi.py).
    from app.services.verifix_month_kinds import register_jobs as register_vfx_month_jobs
    run(register_vfx_month_jobs)
    # «Verifix (test)» «Отчёт по посещениям»: today's and yesterday's reports
    # read at 00:10 and 06:10, and after boot when not kept, so the page never
    # opens on a day nobody read (mirrored in passenger_wsgi.py).
    from app.services.verifix_explore import register_jobs as register_vfx_ts_jobs
    run(register_vfx_ts_jobs)
    # «Hisobotlar»: the default report's three months kept built — every hour
    # at :10 and two minutes after a start — and STORED, so a deploy's new
    # worker serves them at once (mirrored in passenger_wsgi.py).
    from app.routers.reports import register_jobs as register_reports_jobs
    run(register_reports_jobs)
    # «Brigadirlar reytingi»: the current week, month and year and the period
    # before each, kept built by night — the first open of a NEW period
    # was the one request that still waited (mirrored in passenger_wsgi.py).
    from app.routers.leaderboard import register_jobs as register_leaderboard_jobs
    run(register_leaderboard_jobs)
    # «Trello»: read every board every 15 minutes, catch up after boot
    # (mirrored in passenger_wsgi.py).
    from app.services.trello import register_jobs as register_trello_jobs
    run(register_trello_jobs)
    # «Auditlar»: the panel's KRU and technical audit reports, every two hours
    # by day and once after boot (mirrored in passenger_wsgi.py).
    from app.services.panel_audits import register_jobs as register_panel_audit_jobs
    later(register_panel_audit_jobs)
    # «Notion vazifalari»: the Notion "Production" task list's daily Telegram
    # reminders, moved from the stand-alone GitHub bot (2026-11-02) — a job
    # every minute sends the day's messages at the first tick after the send
    # time; the carried-over settings land once (test group, paused), and the
    # bot's webhook is pointed here (mirrored in passenger_wsgi.py).
    from app.services import notion_tracker
    run(notion_tracker.register_jobs)
    later(notion_tracker.seed)
    later(notion_tracker.boot_webhook)
    # The report door: expire unanswered / untaken questions every minute and
    # redraw their cards; make the SELECT-only reader role (mirrored).
    from app.services.ops_door import register_jobs as register_ops_door_jobs
    from app.services.ops_door import ensure_reader_role
    run(register_ops_door_jobs)
    later(ensure_reader_role)
    # /staff's live days: read Verifix every minute,
    # store it, tell a brigadir once everybody who came has left (mirrored).
    from app.services.verifix_live import register_jobs as register_staff_live_jobs
    run(register_staff_live_jobs)
    # «Tibbiy ko'rik» · «Tahlil»: each cell's medical-check day, written every
    # 30 minutes (services/med_plan.py, mirrored in passenger_wsgi.py).
    from app.services.med_plan import register_jobs as register_med_day_jobs
    run(register_med_day_jobs)
    # «Tibbiy ko'rik» at the start of each shift: every leader's and brigadir's
    # list, and the guest's message at 09:00, checked every 5 minutes
    # (services/med_notice.py, mirrored).
    from app.services.med_notice import register_jobs as register_med_notice_jobs
    run(register_med_notice_jobs)
    # A profile with no Verifix tie: watched every 5 minutes, deleted after 7
    # days, the admins warned at 09:00 (services/untied_profiles.py, mirrored).
    from app.services.untied_profiles import register_jobs as register_untied_profile_jobs
    run(register_untied_profile_jobs)
    # «Nomzodlarni baholash»: the candidates' exam warnings
    # (services/assessment_notice.py, mirrored).
    from app.services.assessment_notice import register_jobs as register_assessment_notice_jobs
    run(register_assessment_notice_jobs)
    # «Texnolog chaqirish»: sends still owed and the open calls' polls, every
    # minute (services/tech_calls.py, mirrored).
    from app.services.tech_calls import register_jobs as register_tech_call_jobs
    run(register_tech_call_jobs)
    # «Oshxona» history: a year of the factory's attendance as counts, read
    # from Verifix a week at a time, then each new day (mirrored).
    from app.services.kitchen_history import register_jobs as register_kitchen_history_jobs
    run(register_kitchen_history_jobs)
    # The container flow (AXO → Logistics → Leader): drafts each enrolled unit's
    # hourly batch two hours ahead, every 5 min (mirrored in passenger_wsgi.py;
    # with no unit enrolled a tick reads one setting).
    from app.services.container_flow import register_jobs as register_container_flow_jobs
    run(register_container_flow_jobs)
    # «Uskunalar tozaligi»: a sending still waiting for the archive channel or
    # the AI is tried again every 5 min (mirrored in passenger_wsgi.py).
    from app.services.equipment_clean_day import register_jobs as register_equipment_clean_jobs
    run(register_equipment_clean_jobs)
    # The Verifix live sync (2026-10-12): the org read + pass, and the dated
    # cell links landing at each unit's shift opening.
    from app.services.verifix_sync import register_jobs as register_verifix_sync_jobs
    run(register_verifix_sync_jobs)
    from app.services.cell_links import register_jobs as register_cell_link_jobs
    run(register_cell_link_jobs)
    # ⚠ TEMPORARY one-shot (2026-10-26) — the catalog follows the cells that
    # moved from 6 October up to this release, strict; its flag reading
    # `done` switches the live follow on. Only SCHEDULES a job (180 s), so it
    # fires in the copy holding the jobs lock (mirrored in passenger_wsgi.py).
    # Remove this line, `startup.schedule_catalog_follow_retro` and
    # `services/catalog_follow_retro.py` once its flag reads `done` and the DM
    # has landed.
    run(schedule_catalog_follow_retro)

    # Say out loud which mutating routes the action register cannot classify.
    # They are still recorded (under «other»), so nothing is lost silently —
    # this is what keeps ONE list from quietly going stale.
    later(report_unclassified_routes, app)
    # …and whether the task-closing arithmetic still holds. Twice a task
    # has been closed at an hour nobody intended and nothing said so; the
    # only signal was a leader losing points. There is no test suite here
    # and a push to main is a deploy, so boot is the earliest a
    # regression can be caught.
    later(report_leader_deadline_rules)
    # …and whether the task CATALOG still adds up: an archived task units
    # still switch on, a spent floor, or weights that no longer total 100 —
    # the last of which silently re-bases every leader's percentage.
    later(report_leader_task_catalog)
    later(report_wc_groups)
    # ⚠ TEMPORARY one-shot — remove this line and its module in the NEXT
    # version. Inert until a unit is named in `PURGE_TEST_UNITS`. Runs last, so
    # every table it deletes from is guaranteed to exist by now.
    later(purge_test_units)
    # ⚠ TEMPORARY one-shots (2026-09-09) — the operator asked, once, for the
    # register behind «Xarajat»'s «Narxlanmagan, daq» card: first as a table in
    # the message, then as a workbook. Each is flag-guarded, so each delivers on
    # the first boot after its own deploy and never again. Remove both lines,
    # `services/unpriced_report.py` and `build_unpriced_workbook` once the file
    # has landed.
    later(report_unpriced_ojidaniya)
    later(send_button_test)
    later(report_unpriced_ojidaniya_xlsx)
    # ⚠ TEMPORARY one-shot (2026-09-09) — the operator asked, once, for what is
    # still UNFILLED before the загрузка can be trusted: «Odam soni» missing on a
    # work centre that has a plan, ojidaniya filed on a cell with no plan, and
    # everything else that blanks or skews the number. Flag-guarded, so it
    # delivers on the first boot after this deploy and never again. Remove this
    # line and `services/zagruzka_gaps.py` once the file has landed.
    later(report_zagruzka_gaps_xlsx)
    # Which SAP work centres more than one unit claims — the registry, the
    # catalog overlaps and the quantities written twice. One DM, once; delete
    # this line and `services/shared_wc_report.py` once it has landed.
    later(report_shared_work_centers)
    # …and the same register as a four-sheet workbook. Its own flag: the
    # operator asked for the file after the message.
    later(report_shared_work_centers_xlsx)
    # ⚠ TEMPORARY one-shot (2026-09-10) — the cells the verifix upload put
    # PEOPLE in, where nobody wrote a plan or an «Odam soni» on «Zagruzka
    # fayli» for that cell on that date. Not a widening of the report above:
    # that one asks its cell questions of the cells that FILED OJIDANIYA, so
    # a cell where people stood all shift and nothing was filed is invisible
    # to it. Flag-guarded — first boot after this deploy, never again. Remove
    # this line and `services/cell_input_gaps.py` once the file has landed.
    later(report_cell_input_gaps_xlsx)
    # ⚠ TEMPORARY one-shot (2026-09-11) — the operator asked to receive, once,
    # the notification the only «Ta'lim» lesson sends its audience: the same
    # card and button, DMed to their own chat, and nothing else. Flag-guarded —
    # first boot after this deploy, never again. Remove this line and
    # `startup.notify_operator_education_lesson` once it has landed.
    later(notify_operator_education_lesson)
    # ⚠ TEMPORARY one-shot (2026-09-11) — every group of cells that carry one
    # SAP code, as an UNFORMATTED workbook (header row + one row per cell) in
    # the operator's chat. Broader than the shared-work-centre file above: a
    # code several cells of ONE unit carry is in too. Flag-guarded — first boot
    # after this deploy, never again. Remove this line and
    # `shared_wc_report.send_cells_raw_xlsx` once it has landed.
    later(report_shared_sap_cells_raw_xlsx)
    # ⚠ TEMPORARY one-shot (2026-11-17) — «Uskunalar ro'yxati SAFIA» read with
    # production's service account, DMed to Burkhon. Flag-guarded; remove with
    # `services/equipment_sheet_report.py` once it has landed.
    later(report_equipment_sheet)
    # ⚠ TEMPORARY one-shot (2026-09-17) — the leader checklist as production
    # runs it (every level of the task chain, filing times, a proof sample), as
    # ZIP files in the operator's chat, before the new rules go to every unit.
    # Scheduled, flag-guarded — delivers once. Remove this line,
    # `startup.report_checklist_setup` and `services/checklist_setup_report.py`
    # once it has landed.
    later(report_checklist_setup)
    # ⚠ TEMPORARY one-shot (2026-10-12) — every checklist proof of 9–11 Oct
    # with a manifest, as ZIP files in the operator's chat, for a LOCAL test
    # of another vision model. Scheduled, flag-guarded — delivers once.
    # Remove this line, `startup.export_ai_proofs` and
    # `services/ai_proof_export.py` once it has landed.
    later(export_ai_proofs)
    # ⚠ TEMPORARY one-shot (2026-09-18) — a SAMPLE of the last 7 days' leader
    # proofs: PER_GROUP filings per (shift, task) over the ten tasks that have
    # new requirements (1, 8 and 9 are out — they become automatic checks and
    # have no criteria), as ~3 ZIP parts in the operator's chat, each carrying
    # the same proofs.json with each task's NEW criteria beside its photos.
    # Sending the whole week was the first version and was withdrawn mid-run for
    # flooding the chat; MAX_PARTS in the module is what stops that recurring.
    # Scheduled, flag-guarded — delivers once. Remove this line,
    # `startup.report_proof_archive` and `services/proof_archive.py` once the
    # files have landed.
    later(report_proof_archive)
    # ⚠ TEMPORARY one-shot (2026-09-21) — EVERY proof photo of the checklist
    # days 19.09 and 20.09 with its AI verdict, the criteria it was judged
    # against, admin approvals and upheld objections, as ZIP parts in the
    # operator's chat (report.json in each). Scheduled, flag-guarded,
    # resumes after a restart — delivers once. Remove this line,
    # `startup.report_proof_review_sep19_20` and
    # `services/proof_review_report.py` once the files have landed.
    later(report_proof_review_sep19_20)
    # ⚠ TEMPORARY one-shot (2026-09-22) — the automatic checks of 20–21.09
    # (#1, #9, #8), every verdict with its cause and whose fault it was, as a
    # summary + .xlsx + .json in the operator's chat. Scheduled, flag-guarded —
    # delivers once. Remove this line, `startup.report_auto_checks_sep20_21`
    # and `services/auto_check_report.py` once the files have landed.
    later(report_auto_checks_sep20_21)
    # ⚠ TEMPORARY one-shot (2026-09-22) — the points «one cell is enough» gives
    # back: every earlier auto-check failure of a multi-cell leader that the new
    # rule passes, proven on time, as a list + ONE button in the operator's
    # chat. Remove this line, `startup.report_auto_check_restore`, the `acr:`
    # callback and `services/auto_check_restore.py` once the button is used.
    later(report_auto_check_restore)
    # ⚠ TEMPORARY one-shot (2026-09-22) — every leader-day since 1 Sep: was its
    # day report sent, and if not, why (a day parked while still open and never
    # retried). Summary + .xlsx + .json in the operator's chat, flag-guarded —
    # delivers once. Remove this line, `startup.report_missed_day_reports` and
    # `services/missed_report_audit.py` once the files have landed.
    later(report_missed_day_reports)
    # ⚠ TEMPORARY one-shot (2026-09-23) — day reports 16 Sep → today: did the
    # leaders get them, who missed which dates; the 16–22 Sep ones never sent
    # go out only when the operator taps one of its two buttons. Flag-guarded
    # — delivers once. Remove this line, `startup.report_missed_reports_resend`,
    # the `mrr:` callback and `services/missed_report_resend.py` once used.
    later(report_missed_reports_resend)
    # ⚠ TEMPORARY one-shot (2026-09-23) — when Normanov finished filling his
    # plan and people on 23 Sep, and what stood at 10:00, DMed once to the
    # operator. Remove this line, `startup.report_filling_times` and
    # `services/filling_times_report.py` once it has been sent.
    later(report_filling_times)
    # ⚠ TEMPORARY one-shot (2026-09-28) — every task-11 proof of 21–27.09
    # with its AI verdict, the reason for a rejection and who approved it
    # (the operator or another admin, by Telegram id), as a zipped folder
    # in the operator's chat (t11-proofs.json in each part). Scheduled,
    # flag-guarded, resumes after a restart — delivers once. Remove this
    # line, `startup.report_t11_proofs` and `services/t11_proof_report.py`
    # once the files have landed.
    later(report_t11_proofs)
    # ⚠ TEMPORARY one-shot (2026-09-28) — September's objections to AI
    # rejections still waiting on a brigadir, in total and per brigadir,
    # DMed once to the operator as text. Remove this line,
    # `startup.report_dispute_queue` and `services/dispute_queue_report.py`
    # once it has been sent.
    later(report_dispute_queue)
    # ⚠ TEMPORARY one-shot (2026-10-04) — did work centre A1437 ever carry a
    # plan on Suvonov Elshod OF's «Zagruzka fayli»? DMed once to the operator
    # as text + a workbook. Remove this line, `startup.report_wc_plan_history`
    # and `services/wc_plan_history_report.py` once it has landed.
    later(report_wc_plan_history)
    # ⚠ TEMPORARY one-shot (2026-10-05) — «Департамент по продукту и
    # технологиям»: its clock-in/out for 28.09–04.10 from Verifix, DMed once to
    # the operator as text + a workbook. Remove this line,
    # `startup.report_dept_attendance` and `services/dept_attendance_report.py`
    # once it has landed.
    later(report_dept_attendance)
    # ⚠ TEMPORARY one-shot (2026-10-14) — the whole Трудоемкость register
    # (supervisor · SAP code · work centre · faza · process · seconds per piece) as a
    # workbook, DMed once to the operator. Remove this line,
    # `startup.report_trudoyomkost_register` and
    # `services/trudoyomkost_register_report.py` once it has landed.
    later(report_trudoyomkost_register)
    # ⚠ TEMPORARY one-shot (2026-10-20) — every objection waiting on an ADMIN
    # ruling, with every detail needed to check it (task rules, AI verdict,
    # proof photos, the examples the AI was shown, the whole chat), DMed once
    # to the operator as a workbook + ZIP parts. Scheduled, flag-guarded,
    # resumes after a restart. Remove this line, `startup.report_admin_objections`
    # and `services/admin_objections_report.py` once the files have landed.
    later(report_admin_objections)
    # ⚠ TEMPORARY one-shot (2026-10-20) — Yog'mirov Feruz says his 18.10 was
    # not red when he closed it: every input of that unit-day with its
    # timestamps against the close, the Jurnal and the shift-2 grid, DMed once
    # to the operator. Read-only. Remove this line,
    # `startup.report_closed_day_trace` and
    # `services/closed_day_trace_report.py` once it has landed.
    later(report_closed_day_trace)
    # ⚠ TEMPORARY one-shot (2026-10-04) — fills every leader profile's
    # «Lider / Lider o'rnida» switch from Verifix's API and DMs the operator who
    # is which. Remove this line, `startup.check_leader_kinds` and
    # `services/leader_verifix_check.py` once it has been sent.
    later(check_leader_kinds)
    # …and the operator's name corrections to it (`leader_verifix_check.PINS`),
    # once per pin set. Goes with the line above.
    later(check_leader_kind_pins)
    # ⚠ TEMPORARY one-shot (2026-09-19) — the leader-checklist rules the
    # operator agreed on 18 Sep: unit-level AI criteria and Uzbek leader
    # descriptions, task 11 «+1 day», task 13 time-only, task 3 three photos.
    # Two flag-guarded passes, each armed to fire while its own shift is NOT
    # running. Re-armed on every boot (memory jobstore); the flags stop a second
    # run. Remove this line, `startup.register_leader_rules_sep19` and
    # `services/leader_rules_sep19.py` once BOTH passes have landed.
    later(register_leader_rules_sep19)
    # ⚠ TEMPORARY one-shot (2026-09-25) — the AI criteria revised from the
    # operator's reasons for the 50 flags lifted on 19–20 Sep: tasks 3, 6, 7,
    # 11, 13 + a leader-level «one-process cell» text for task 3. CRITERIA only
    # (leader instructions untouched). Two flag-guarded passes, each in its own
    # shift's gap, then the global baseline. Remove this line,
    # `startup.register_leader_rules_sep26` and `services/leader_rules_sep26.py`
    # once all three flags are set — and BEFORE removing leader_rules_sep19,
    # whose texts the pass compares against.
    later(register_leader_rules_sep26)
    # Temporary task hours (2026-09-28): cells working later for a few nights
    # move their leaders' checklist hours on those nights only — see
    # `services/leader_temp_hours.py`. NOT a one-shot to delete: the frozen
    # rows are history the verdict re-derive reads on every boot.
    later(register_leader_temp_hours)
    # ⚠ TEMPORARY (20.09.2026): tasks 1, 8 and 9 become automatic checks.
    # Delete this line, `startup.register_leader_auto_sep20`,
    # `startup._leader_auto_job/_leader_auto_dm/_auto_run_at/_auto_first_check`
    # and `services/leader_auto_rollout.py` once BOTH flags are set.
    # `add_leader_auto_checks` and `services/leader_auto.py` STAY — they are
    # the feature, not the rollout.
    # Says once whether that schema really landed. The only way to see
    # production's catalog from outside — see its docstring.
    later(report_auto_schema)
    later(register_leader_auto_sep20)
    # ⚠ TEMPORARY (05.10.2026): task #11 becomes the «Ish grafigi» automatic
    # check, /kelish opens to leaders/brigadirs/shift-managers, and the 4 Oct
    # transition grant runs. Delete these two lines, `startup.open_kelish_page`
    # (keep the access it wrote), `startup.register_leader_auto_t11` + its two
    # jobs and `services/leader_auto_t11.py` once all three flags are set.
    later(open_kelish_page)
    later(register_leader_auto_t11)
    # ⚠ TEMPORARY (03.12.2026): task #4 becomes the Tasker КРУ check, each shift
    # switched in its gap. Delete with `startup.register_leader_auto_t4` + its
    # job and `services/leader_auto_t4.py` once both shift flags are set.
    later(register_leader_auto_t4)
    # Uchtepa's 14th task «Nuqsonlar» from 23 Dec 2026, once (flag) — delete with
    # `startup.register_leader_auto_defects` and services/leader_auto_defects.py.
    later(register_leader_auto_defects)
    # ⚠ TEMPORARY (28.12.2026): «Nuqsonlar» — «brak yo'q» out of the shared list,
    # duplicates merged, one spelling; once (flag). Delete with
    # `startup.register_defects_standard` and services/defects_standard.py.
    from app.startup import register_defects_standard
    later(register_defects_standard)
    # ⚠ TEMPORARY one-shot (2026-09-18) — publish the new leader INSTRUCTIONS
    # early so leaders can read them and prepare. Descriptions only: nothing
    # they are scored by changes until the two passes above fire on the 19th.
    # Remove with them.
    later(preview_leader_rules_sep19)
    later(patch_task10_description_sep19)
    # One-shot (2026-11-09): task #11's description no longer asks for a screenshot.
    later(patch_task11_description_nov09)
    later(patch_task10_scrollbar_nov16)  # ⚠ one-shot, flag-guarded; delete once landed
    later(match_concern_workers_nov23)  # ⚠ one-shot, flag-guarded; delete once landed
    # A role switch left a profile's photo / login / grants under its old key
    # (2026-11-10). Idempotent; remove once it has run on prod.
    later(heal_switched_profile_keys)
    # A unit that changed brigadir keeps its sheet history (2026-11-12). Idempotent.
    later(rekey_sheet_eras_boot)
    # Leaders the sync dismissed before `ended_on` existed (2026-11-13). Idempotent.
    later(end_dismissed_leaders)
    # Jumaniyazov Sanjarbek's checklist runs on shift 1 from 6 Oct (once).
    later(move_sanjarbek_checklist_shift)
    # ⚠ TEMPORARY one-shot (2026-10-17) — «Boshqaruvchi» / «Egasi» changes
    # still waiting for the next shift opening count from the day they were
    # made. Remove this line, `startup.land_waiting_leader_links` and its flag
    # constant once the flag reads «done».
    later(land_waiting_leader_links)
    # Suvonov Elshod's incoming transfers confirmed by Abdukarimov Sanjar (4 Dec, once).
    from app.startup import exchange_approver_suvonov
    later(exchange_approver_suvonov)
    # Abdukarimov Sanjar's A1283 starts at 10:00 (4 Dec, once).
    from app.startup import cell_hours_a1283_ten
    later(cell_hours_a1283_ten)
    # 15 Dec: «К3» orders out of Talipova Mamura's «SAP reja» from that day (once).
    from app.startup import sap_k3_talipova_dec15
    later(sap_k3_talipova_dec15)
    # 16 Dec: the shift-by-release-time rule taken back — Abdukarimov's days restated (once).
    from app.startup import sap_shift_undo_abdukarimov
    later(sap_shift_undo_abdukarimov)
    # 21 Dec: Niyozov s1 · Olishev s2 — «SAP reja» at shared teams split by release batch (once).
    from app.startup import sap_shift_niyozov_olishev
    later(sap_shift_niyozov_olishev)
    # 17 Dec: four of Abdukarimov's 17.12 «SAP reja» set by hand (once; the day frozen).
    from app.startup import sap_set_abdukarimov_dec17
    later(sap_set_abdukarimov_dec17)
    from app.startup import sap_set_abdukarimov_dec18
    later(sap_set_abdukarimov_dec18)                  # 18 Dec: the same, for his 18.12 (once)
    from app.startup import sap_set_abdukarimov_dec19
    later(sap_set_abdukarimov_dec19)                  # 19 Dec: his F00000519 854 → 800 (once)
    from app.startup import sap_set_abdukarimov_dec20
    later(sap_set_abdukarimov_dec20)                  # 20 Dec: F00000457 280 · F00000482 180 · F00000469 60 (once)
    from app.startup import sap_set_abdukarimov_dec21
    later(sap_set_abdukarimov_dec21)                  # 21 Dec: five of his codes set by hand (once)
    from app.startup import sap_set_raximova_dec22
    later(sap_set_raximova_dec22)                     # 22 Dec: five of Raximova Kamola's codes set by hand (once)
    from app.startup import sap_set_raximova_dec22_more
    later(sap_set_raximova_dec22_more)                # 22 Dec: three more of her codes (once)
    from app.startup import sap_close10_raximova
    later(sap_close10_raximova)                       # 23 Dec: her plan closes at 10:00 — days restated (once)
    from app.startup import artikova_doc3574_to_shift1
    later(artikova_doc3574_to_shift1)                 # 23 Dec: transfer №3574 to Artikova Masuda's shift 1 (once)
    from app.startup import artikova_doc3565_to_shift1
    later(artikova_doc3565_to_shift1)                 # 23 Dec: …and transfer №3565, the second one (once)
    from app.startup import close_dec22_two_units
    later(close_dec22_two_units)                      # 23 Dec: 22.12 force-closed for units 2 and 9 — after the two transfers (once)
    from app.startup import sirojiddin_education
    later(sirojiddin_education)                       # 23 Dec: Usmonov Sirojiddin on the shift managers' lessons and materials (once)
    from app.startup import s155_a1444_last_step
    later(s155_a1444_last_step)                       # 20 Dec: S00000155 at A1444 — an order on its last step's date (once)
    from app.startup import sap_order_wc_raximova
    later(sap_order_wc_raximova)                      # 21 Dec: orders 1875492/1875493 at B8613 (Raximova Kamola, once)
    from app.startup import a28910_own_date
    later(a28910_own_date)                            # 15 Dec: every A28910 step on its own SAP date (once)
    from app.startup import f1612_f1614_a2701_own_date
    later(f1612_f1614_a2701_own_date)                 # 26 Dec: two chocolates at A2701 on their own SAP date (once)
    from app.startup import macarons_a1281_to_a1233
    later(macarons_a1281_to_a1233)                    # 28 Dec: five macarons, Artikova Masuda A1281 → Murodali Ochilov A1233 (once)
    from app.startup import macarons_a1233_dec27
    later(macarons_a1233_dec27)                       # …and their 27 Dec, after it (once)
    from app.startup import f2329_a2751_own_steps
    later(f2329_a2751_own_steps)                      # 18 Dec: F00002329's A2751 lines read each their own phase (once)
    from app.startup import f2961_a2701_own_steps
    later(f2961_a2701_own_steps)                      # 26 Dec: F00002961's A2701 lines each their own phase, 0020 in kg (once)
    from app.startup import artikova_night_cell_to_shift2
    later(artikova_night_cell_to_shift2)              # 18 Dec: night cell 2812 → Artikova's shift-2 unit (once)
    from app.startup import artikova_split_from_dec17
    later(artikova_split_from_dec17)                  # 18 Dec: her split from 17 Dec, 2812 no leader, №32 untied (once)
    # No readable copy of a password is kept from 2026-12-07 — clear any left
    # (idempotent, every boot). And every password changes at 15:00 that day,
    # once (⚠ TEMPORARY: remove with services/password_rotation.py once its
    # flag reads «done»).
    from app.services import password_rotation
    later(password_rotation.wipe_copies)
    later(password_rotation.schedule)
    # The 15:00 rotation ran before the code that strips the admins first was
    # live — strip them once now (⚠ TEMPORARY, with the module).
    later(password_rotation.strip_admins_late)
    # «Mas'ul shaxs» already named on /equipment, tied to the person's own
    # profiles as a save now ties them (idempotent; docs/equipment-clean.md).
    from app.services import equipment_clean_day
    later(equipment_clean_day.tie_named_at_boot)
    # The same change told in Telegram, each in their own language: the test to
    # the operator once, then everyone on his press (⚠ TEMPORARY, with the module).
    from app.services import password_notice_tg
    later(password_notice_tg.send_test)
    # «Tibbiy ko'rik»: the guest's 09:00 message on today's data to the
    # operator once, nobody else (docs/med-check.md; ⚠ TEMPORARY).
    from app.services import med_notice
    later(med_notice.send_test)
    # «Tibbiy ko'rik»: ONE test of blocking marks — the operator's own Verifix
    # access closed through the screen's action, never retried (docs/med-check.md; ⚠ TEMPORARY).
    from app.startup import vfx_access_test_burkhon
    later(vfx_access_test_burkhon)

    # Import every app module NOW, while this copy's files are still the ones
    # it was started from. A blue-green deploy (deploy/deploy.sh) checks the
    # NEXT version out over this directory and keeps this copy serving while
    # the next one boots, so a module imported lazily for the first time in
    # that window would be the NEW file inside the OLD process. After this,
    # every later `import` inside a function is a sys.modules lookup.
    run(_warm_import_app)
    # The dated-link and archive-span caches, read once before the first
    # request: cold, every reader of a cell's day waits on ONE loader that
    # needs a second pool connection — at the post-deploy reload burst, with
    # the pool full, that is a platform-wide stall.
    try:
        from app.services import cell_archive, cell_links
        cell_links.events()
        cell_archive.spans()
    except Exception as exc:  # noqa: BLE001 — a cold cache still works, slower
        print(f"[startup] cell link / span cache warm-up skipped: {exc}", flush=True)

    # The server's own account of being slow (services/perf_watch) starts
    # only once the DEFERRED startup work below has finished — on the loop,
    # where it must run — so neither the startup work on the loop nor the
    # walks on the deferred thread are ever read as a stall.
    import asyncio
    from app.services import perf_watch
    _loop = asyncio.get_running_loop()

    # «Mening o'rnim»'s pool, built off the boot path so the first leader or
    # brigadir after a deploy is not the one who waits for it.
    from app.routers import leaders as _leaders_router
    _leaders_router.warm_standing()
    # …and the trudoyomkost of every unit-day of the last two months
    # (services/labor_kept.py), which /zagruzka, /downtime, /workers, /plan and
    # «Hisobotlar» all read — so a deploy's empty store is not paid by viewers.
    from app.services import labor_kept as _labor_kept
    _labor_kept.warm()
    # («Hisobotlar» no longer warms here: its months are stored and kept built
    # by a job — `routers/reports.register_jobs`, with the other jobs above.)

    # One port, no root (app/supervisor.py): this worker is READY — the
    # supervisor stops answering for it and retires the worker it replaces.
    # A no-op when nothing supervises. Then why this process booted, told to
    # the support chat when it was not an ordinary deploy swap
    # (services/boot_report.py) — off the loop, a few seconds from now.
    from app.supervisor import signal_ready
    from app.services import boot_report
    boot.ready()
    signal_ready()
    boot_report.schedule()
    boot.start_deferred(finally_=lambda: _loop.call_soon_threadsafe(perf_watch.start))

    yield
    # First: hand every live «Yordamchi» run over to the next process, while
    # the loop still runs — uvicorn re-raises SIGTERM after this shutdown, and
    # a run left to that died without a word (2026-10-19).
    from app.services import assistant as _assistant_engine
    try:
        await _assistant_engine.handoff()
    except Exception:
        logging.getLogger(__name__).exception("assistant hand-off at shutdown failed")
    boot.join(45)
    perf_watch.stop()
    run(shutdown_scheduler)
    from app import test_world_proc
    test_world_proc.stop()


def _warm_import_app() -> None:
    import importlib
    import pkgutil
    import app as _app_pkg
    failed = []
    for mod in pkgutil.walk_packages(_app_pkg.__path__, "app."):
        if mod.name.startswith("app.onetime_"):
            continue
        try:
            importlib.import_module(mod.name)
        except Exception as exc:  # an optional dependency, never fatal
            failed.append(f"{mod.name}: {exc.__class__.__name__}")
    if failed:
        logging.getLogger(__name__).warning("Warm import skipped %d module(s): %s",
                                            len(failed), "; ".join(failed[:10]))


# Every /api/* request must carry a valid Telegram initData header (verified
# hash + freshness), enforced app-wide. /admin/* API routes are guarded per
# router below (so SPA navigations to /admin/* aren't mistaken for API calls).
app = FastAPI(title="Zagruzka KPI API", version=APP_VERSION, lifespan=lifespan,
              docs_url=None if cfg.is_production else "/docs", redoc_url=None,
              openapi_url=None if cfg.is_production else "/openapi.json",
              dependencies=[Depends(enforce_telegram_origin_global)])

# A handler's answer is turned into JSON in the threadpool, never on the one
# event loop (services/json_offload.py — a 30 MB answer walked for 4.7 s there).
from app.services import json_offload  # noqa: E402
json_offload.install()


from sqlalchemy.exc import OperationalError  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.exception_handlers import request_validation_exception_handler  # noqa: E402


@app.exception_handler(RequestValidationError)
async def collector_validation_handler(request: Request, exc: RequestValidationError):
    """FastAPI's own 422 for every route — and, for the oven collector's door,
    a note on the collector's row first: a request refused before its handler
    leaves no other trace, and the device then looks online while nothing it
    sends is kept (services/revent_ovens.note_trouble)."""
    if request.url.path.startswith("/api/ovens/collector/"):
        try:
            from fastapi.concurrency import run_in_threadpool
            from app.services import revent_ovens
            errs = exc.errors() if hasattr(exc, "errors") else []
            reason = "; ".join(f"{'.'.join(str(x) for x in e.get('loc', ()))}: {e.get('msg', '')}"
                               for e in errs[:4]) or "request refused"
            size = int(request.headers.get("content-length") or 0) or None
            await run_in_threadpool(revent_ovens.note_refused_request, request.headers.get("x-oven-key"),
                                    request.headers.get("authorization"), request.url.path, reason, size)
        except Exception:
            logging.getLogger("app.ovens").exception("could not note a refused collector request")
    return await request_validation_exception_handler(request, exc)


@app.exception_handler(OperationalError)
async def statement_timeout_handler(request: Request, exc: OperationalError):
    """A request statement past database.REQUEST_STATEMENT_TIMEOUT_MS was
    cancelled by Postgres (57014): a JSON 503 with a sentence the page can show,
    WITHOUT X-Safia-Restarting — the client must not retry a query that just ran
    out of time. Any other OperationalError keeps the generic 500 below."""
    if getattr(getattr(exc, "orig", None), "pgcode", None) == "57014":
        logging.getLogger("app.db").warning(
            "[STATEMENT-TIMEOUT] %s %s answered 503", request.method, request.url.path)
        return JSONResponse(status_code=503, content={
            "detail": "This took too long and was stopped — try again in a minute.",
            "code": "query_timeout",
        })
    return await unhandled_exception_handler(request, exc)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Log every unhandled 500 with a full traceback server-side, but return a
    generic body. The exception text can carry SQL fragments, file paths and
    other internals an attacker can farm by deliberately triggering errors."""
    logging.getLogger("app.unhandled").exception(
        "Unhandled error on %s %s", request.method, request.url.path,
    )
    return JSONResponse(status_code=500, content={"detail": "Internal Server Error"})


# CORS is locked to the app's own origins. In production the SPA and API share
# one origin, so CORS isn't even exercised there; this allowlist exists for local
# dev (Vite on :5173 → backend) and to make "*" impossible. A wildcard combined
# with credentials would let any website drive the API in a victim's browser.
_CORS_ORIGINS = cfg.cors_origin_list

app.add_middleware(
    CORSMiddleware,
    allow_origins=_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-App-Version", "X-App-Min-Client", "X-Server-Ms", "X-Server-Stall-Ms"],
)

# Ghost Mode: admins can suppress change-notifications via the X-Ghost-Mode
# header. Must wrap the route handlers so its ContextVar is visible inside them.
from app.notify_ctx import GhostModeMiddleware  # noqa: E402
app.add_middleware(GhostModeMiddleware)

# The action register: one row for every mutating request, automatically.
# Added AFTER GhostModeMiddleware, so it wraps it — deliberate. Ghost Mode is a
# request-scoped flag, and a flag that rides the request must never be able to
# silence the audit OF that request, so this middleware reads the ghost header
# itself (recording it as a column) instead of consulting a ContextVar that is
# already reset by the time it finishes. See app/services/action_log.py.
from app.services.action_log import ActionLogMiddleware  # noqa: E402
app.add_middleware(ActionLogMiddleware)

# The dashboard exam's write-guard backstop: added AFTER ActionLogMiddleware,
# so it wraps it and refuses a real-table write before that write is even
# logged. The client already refuses to send these (utils/api.js); this is
# what makes "nothing during an exam changes real data" true even when a page
# the sandbox has not covered tries anyway. See app/services/exam_sandbox.py.
from app.services.exam_sandbox import ExamWriteGuardMiddleware  # noqa: E402
app.add_middleware(ExamWriteGuardMiddleware)


from app import browser_cache  # noqa: E402 — the one answer a browser may keep


class NoStoreAPIMiddleware:
    """Mark every API/auth response as non-cacheable.

    Production runs behind LiteSpeed (cPanel). LSCache keys cached responses by
    URL and will, by default, store and replay a response for a shared URL —
    ignoring the per-user ``Authorization`` header. That means one supervisor's
    authenticated response to ``/api/auth/webapp`` (their token + profile) or to
    a ``/api/staff/*`` data URL can be served back to a *different* supervisor,
    which shows up as profiles/data randomly swapping between users.

    Setting ``Cache-Control: no-store`` (plus the LiteSpeed-specific opt-out)
    tells every cache in the chain — LSCache, any CDN, the Telegram in-app
    proxy, the browser — never to store these responses. Hashed static assets
    are left untouched so the SPA stays cacheable.

    Pure ASGI (not BaseHTTPMiddleware) so it composes cleanly with the a2wsgi
    bridge and the Ghost Mode ContextVar, same as GhostModeMiddleware.

    ONE exception (2026-11-13): an answer `app/browser_cache.py` names — a
    profile photo, whose URL carries its version — keeps the ``private,
    immutable`` its route asks for, so the BROWSER keeps the picture instead
    of downloading every face again in every session. That module holds the
    rule and the reason; nothing else is ever exempt.
    """

    _API_PREFIXES = ("/api", "/admin", "/bot", "/health")
    _DROP = (b"cache-control", b"pragma", b"expires", b"x-litespeed-cache-control")

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http" or not scope.get("path", "").startswith(self._API_PREFIXES):
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                own = message.get("headers", [])
                kept = browser_cache.kept_headers(path, message.get("status"), own)
                if kept is not None:
                    message["headers"] = kept
                    await send(message)
                    return
                headers = [(k, v) for (k, v) in own
                           if k.lower() not in self._DROP]
                headers += [
                    (b"cache-control", b"no-store, no-cache, must-revalidate, private"),
                    (b"pragma", b"no-cache"),
                    (b"expires", b"0"),
                    (b"x-litespeed-cache-control", b"no-cache"),  # LSWS/cPanel opt-out
                    (b"vary", b"Authorization"),
                ]
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_wrapper)


# Outermost middleware: it must have the final say on cache headers, after CORS
# and the route handlers have run.
app.add_middleware(NoStoreAPIMiddleware)


# ── Security headers ──────────────────────────────────────────────────────────
# A Content-Security-Policy scoped to exactly what this app loads, plus the
# standard hardening trio. Deliberately permissive where the app needs it
# ('unsafe-inline'/'unsafe-eval' for the inline boot script and charting libs;
# the Google-Fonts hosts; data:/blob: for the base64 logo and blob media
# previews) so it hardens without breaking the SPA, while still blocking the
# high-value attacks: loading external scripts, embedding the app off Telegram
# (clickjacking), <base>/object injection, and exfiltrating a stolen token to a
# foreign host (connect-src is same-origin only).
_CONNECT_SRC = " ".join(sorted(
    {"'self'"} | {o for o in (cfg.webapp_url, cfg.backend_url)
                  if o and o.startswith("http")}
))
_CSP = (
    "default-src 'self'; "
    "base-uri 'self'; "
    "object-src 'none'; "
    "frame-ancestors 'self' https://telegram.org https://*.telegram.org; "
    "form-action 'self'; "
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com data:; "
    # Lesson posters are hot-linked from the providers' own CDNs. The set is
    # closed by services/education_video, which accepts three providers and
    # verifies the URL before it is ever stored.
    "img-src 'self' data: blob: https://i.ytimg.com https://cdn.loom.com "
    "https://i.vimeocdn.com; "
    # «Ta'lim» plays a LOOM lesson in the app's own <video>, for every viewer,
    # because Loom's embed exposes no playback events and a lesson that cannot
    # be measured cannot be reported on. The bytes are streamed by the viewer's
    # browser straight from Loom's CDN — nothing is downloaded and nothing is
    # stored here. ONE fixed host, which is what keeps this expressible: a
    # "paste any link" field would need media-src *.
    "media-src 'self' data: blob: https://cdn.loom.com; "
    # «Ta'lim» (/education) frames the other two providers. A lesson's link is
    # parsed by services/education_video, which accepts three providers and
    # refuses everything else — so this list is the whole of what can ever be
    # framed, and a pasted link cannot widen it. A cross-origin iframe cannot
    # read this origin's token, so it does not reopen what connect-src is
    # guarding. www.loom.com is deliberately ABSENT: Loom's own player is shown
    # to nobody (the operator's call, 2026-09-11), and leaving its host out
    # makes that a rule the browser enforces rather than one the code must
    # remember.
    "frame-src https://www.youtube-nocookie.com https://player.vimeo.com; "
    "worker-src 'self' blob:; "
    f"connect-src {_CONNECT_SRC}"
)


class SecurityHeadersMiddleware:
    """Attach defense-in-depth response headers to every response. Pure ASGI so
    it composes with the cache and Ghost-Mode middlewares."""

    _HEADERS = [
        (b"content-security-policy", _CSP.encode()),
        (b"x-content-type-options", b"nosniff"),
        (b"referrer-policy", b"strict-origin-when-cross-origin"),
        # Camera is allowed for THIS ORIGIN ONLY (`self`), and nothing else is.
        # It has to be: /proof/camera takes checklist proof photos in the app
        # precisely so the timestamp on them is the server's rather than one the
        # leader's camera app wrote — and `camera=()` denies getUserMedia
        # outright, no prompt, no error a user could act on. `self` keeps every
        # embedder out: a mini-app iframe (web.telegram.org) still only gets the
        # camera if Telegram's own `allow` attribute delegates it. The MICROPHONE
        # joined on the same terms on 2026-10-05, for «Yordamchi»'s voice
        # messages. Geolocation stays fully denied.
        (b"permissions-policy", b"camera=(self), microphone=(self), geolocation=()"),
    ]

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                present = {k.lower() for (k, _) in headers}
                headers += [h for h in self._HEADERS if h[0] not in present]
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_wrapper)


app.add_middleware(SecurityHeadersMiddleware)


class AppVersionMiddleware:
    """Put the running build on every API response.

    Two constant headers, read by the browser bundle's axios interceptor
    (``frontend/src/utils/compat.js``):

      ``X-App-Version``     which build answered this request
      ``X-App-Min-Client``  the oldest bundle this build still serves

    A push to main deploys immediately and this app is left OPEN for whole
    shifts — a phone in a pocket, a tab on a desk — so a bundle routinely talks
    to a backend newer than itself. The 5-minute ``build.json`` poll already
    notices that a NEWER build exists; only this says whether the tab's own
    build is still SERVED, and it says it on the very first request the stale
    tab makes rather than letting the user discover it as an unexplained 422.

    The floor is derived from MAJOR (see app/version.py), so this refuses
    nothing and blocks nothing: it states a fact, and the client decides what
    to show. Enforcing it here would mean cutting off a tab holding a
    half-typed attendance draft, which is a worse outcome than the staleness.

    Pure ASGI, like the middleware around it. Scoped to the API prefixes — the
    SPA's own assets are content-hashed and have no client to inform.
    """

    _PREFIXES = ("/api", "/admin")

    def __init__(self, app):
        self.app = app
        # Built once: these never change for the life of the process.
        self._headers = [(b"x-app-version", APP_VERSION.encode("ascii", "ignore"))]
        if MIN_CLIENT:
            self._headers.append((b"x-app-min-client", MIN_CLIENT.encode("ascii", "ignore")))

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http" or not scope.get("path", "").startswith(self._PREFIXES):
            await self.app(scope, receive, send)
            return

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                message["headers"] = list(message.get("headers", [])) + self._headers
            await send(message)

        await self.app(scope, receive, send_wrapper)


app.add_middleware(AppVersionMiddleware)

# Outermost of all: every API request is timed from the moment the app receives
# it, stamped with `X-Server-Ms` / `X-Server-Stall-Ms`, and recorded when slow
# (services/perf_watch.py — THE account of the server being slow).
from app.services.perf_watch import RequestTimingMiddleware  # noqa: E402
# A JSON / form body is parsed whole before any login check: capped (body_limit).
from app.body_limit import JsonBodyLimitMiddleware  # noqa: E402
app.add_middleware(JsonBodyLimitMiddleware)
app.add_middleware(RequestTimingMiddleware)

# The test world (app/test_world_proc.py, docs/test-profiles.md): added LAST, so
# it is the OUTERMOST layer — a test profile's request goes to the test-world
# process whole, before any other layer of this one sees it, and a sign-in path
# runs in the mode its caller needs.
from app.test_world_proc import TestWorldMiddleware  # noqa: E402
app.add_middleware(TestWorldMiddleware)

from app.routers import test_profiles as test_profiles_router  # noqa: E402
app.include_router(test_profiles_router.router)

# The speed limit (app/speed_limit.py, v4.787.0) sat outside it for one morning
# and is NOT registered since 2026-12-07, on the operator's word: a page load,
# /build.json and the static files carry no session, so a plant or an office
# behind ONE address could be blocked from opening the app at all for 15
# minutes. `speed_limit.client_ip` stays THE caller's address.

# Routers exposing /admin/* API routes need the initData guard applied at the
# router level too — the global dep only covers /api/*. (These same three also
# have /api/* routes, already covered globally; the admin guard skips those.)
_admin_guard = [Depends(enforce_telegram_origin_admin)]

app.include_router(auth_router.router)
app.include_router(web_login_router.router)
app.include_router(webhook_router.router)
app.include_router(admin.router, dependencies=_admin_guard)
app.include_router(brigadirs.router)
# The header search's index (cells · units · leaders) — any approved session,
# narrowed to the viewer's plant inside the endpoint.
app.include_router(search.router)
app.include_router(attendance.router)
app.include_router(heatmap.router)
app.include_router(workers.router)
app.include_router(downtime.router)
app.include_router(plan.router)
app.include_router(sku_history.router)
app.include_router(skus.router)
app.include_router(comments.router)
app.include_router(settings.router)
app.include_router(translations.router)
app.include_router(notifications_router.router)
app.include_router(staff_router.router)
app.include_router(production_router.router, dependencies=_admin_guard)
app.include_router(leaders.router)
app.include_router(kaizen.router)
app.include_router(activity.router)
app.include_router(concerns.router)
app.include_router(cell_concerns.router)
app.include_router(tasks.router)
app.include_router(brigadir_tasks.router)
app.include_router(shift_manager_tasks.router)
app.include_router(profiles.router)
app.include_router(leaderboard.router)
app.include_router(quality.router)
app.include_router(worker_concerns.router)
app.include_router(boot.router)
app.include_router(ui_prefs.router)
# Factories: reading the tab strip is open to any approved session (every
# factory-aware page needs it); the write endpoints carry their own
# admin/admin.factories.manage guard.
app.include_router(factories.router)
app.include_router(broadcast.router)
app.include_router(setup_times.router)
app.include_router(leader_tasks.router, dependencies=_admin_guard)
# The camera page's own endpoints: leader-scoped, never admin — a leader
# shooting their own proof holds no admin capability, so this router must NOT
# join the _admin_guard one above.
app.include_router(leader_proof.router)
# AI proof review for the leader checklist. Every route self-gates with
# verify_admin (pilot), and lives under /api so the global dep covers it.
app.include_router(leader_ai.router)
# The appeal chat (objections + late proofs, 2026-09-26). Every route is
# row-scoped by require_auth + its own party/scope checks, under /api so the
# global initData guard covers it; the paths sit under the two queues' own
# prefixes so the exam sandbox rewrites them like the queues themselves.
app.include_router(leader_appeals.router)
# The «Chek-list» tab on /leaders (2026-09-28): one leader's checklist, one day
# at a time — reads gated on the `leaders` page and row-scoped like the day
# report, writes only for the person who holds the leader profile. Never under
# the admin guard: filing is the leader's own act.
app.include_router(leader_checklist.router)
# Manual per-cell idle-time (ojidaniya) TEST entry — self-gates via
# require_page("idle-cell"), so no admin guard here (grantable to
# leaders/supervisors later).
app.include_router(idle_cell.router)
# The «Kutish mas'uli» admin register: who owns which ojidaniya category.
# The READING surfaces are /downtime and /idle-cell, narrowed there.
app.include_router(idle_owner.router)
app.include_router(idle_solutions.router)
# Per-cell attendance rows, read by the Staff (verifix) page's Yacheyka column
# and cell view — its own page is gone, so this self-gates via
# require_page("staff") (and require_page("cells") for the in-load writer).
app.include_router(cell_attendance.router)
# Single-file attendance ingest («Davomat» admin tab) — one «Отчёт по посещениям
# сотрудников» export for the whole factory, staged for review before it reaches
# `attendance`. Under /api/*, so the global initData guard already covers it;
# every route is additionally admin-gated by verify_admin.
app.include_router(attendance_batch.router)
# Per-cell загрузка TEST twin of /zagruzka, hard-locked to one supervisor —
# self-gates via require_page("zagruzka-cell") (admin-only by default).
app.include_router(zagruzka_cell.router)
# ARC service-ticket register — self-gates via require_page("arc")
# (admin-only by default), so no admin guard here.
app.include_router(arc.router)
app.include_router(arc_legacy.router)
# Cells' working start/end clock («Smena vaqtlari» admin tab) — every route,
# reads included, self-gates via require_cap(CAP_CELL_HOURS_MANAGE), so this is
# grantable and needs no _admin_guard.
app.include_router(cell_hours.router)
# Which source a unit's ojidaniya minutes come from («Kutish manbasi» admin
# tab) — same shape as cell_hours: every route self-gates via
# require_cap(CAP_IDLE_SOURCE_MANAGE), so grantable and no _admin_guard.
app.include_router(idle_source.router)
# Live shift monitor (`/live`, Laboratory) — one read-only GET, self-gated via
# require_page("live") (admin-only by default), so no admin guard here.
app.include_router(live_overview.router)
app.include_router(shift_report.router)
# «Kelish ro'yxati» (`/kelish`) — the T11 staff list; every route self-gates via
# require_page("kelish") (admin-only by default), so no admin guard here.
app.include_router(kelish.router)
# «Liderlar KPI» (`/leaders-kpi`, 2026-10-19) — the leaders' five KPIs on one
# page: the board and the workbook self-gate via require_page("leaders-kpi")
# (admin-only by default), so no admin guard here. The two routers under it
# keep the turnover month's actions (refresh / close / reopen / compute,
# verify_admin) and the Quality refresh (admin-only in the endpoint), re-gated
# on the same page key; `/api/worker-concerns/list` serves the concerns tab.
app.include_router(leaders_kpi.router)
# «Brigadirlar KPI» (`/brigadirs-kpi`, 2026-11-02) — HR's monthly brigadir KPI;
# self-gated via require_page("brigadirs-kpi") (admin-only by default).
app.include_router(brigadirs_kpi.router)
app.include_router(turnover.router)
app.include_router(foreign_objects.router)
# «Toifaga muvofiqlik» — the leaders' category-compliance KPI from Verifix's HR
# journals and HR's grade ladder; reads self-gate via
# require_page("category-compliance") (admin-only by default), the Verifix
# read and the rule's edit are admin-only in the endpoint.
app.include_router(category_compliance.router)
# «O'z vaqtida yetkazish» (/ontime): the on-time delivery report read out of
# the logistics team's Google sheet — page-gated, the read is admin-only.
app.include_router(ontime.router)
# «Brak hisoboti» (/brak): the quality department's defect sheet, its analysis
# and register — page-gated, the read is the page admin's (docs/brak.md).
app.include_router(brak.router)
# «Trello» (/trello): a Trello board's analytics — page-gated; the
# connection card (/api/admin/trello) is admin-only and never grantable.
app.include_router(trello.router)
app.include_router(trello.admin_router)
# «Audit jadvali» (/audit): the public.audit table, read-only — admins only,
# never grantable (verify_admin on every route).
app.include_router(audit_table.router)
app.include_router(audits.router)
app.include_router(kru_audits.router)
# «Uskunalar» (/equipment): the equipment register — admins only, editable.
app.include_router(equipment.router)
# «Uskunalar tozaligi» (/equipment-clean): each machine's daily photos and the AI's word.
app.include_router(equipment_clean.router)
# «Nuqsonlar» (/defects): a cell's brak per SKU per day (docs/defects.md).
app.include_router(defects.router)
app.include_router(plan_requests.router)
# «Tasker natijalari» (/tasker-results): a Tasker department's month (docs/tasker.md).
app.include_router(tasker_results.router)
# «Texnologlar» (/technologists/*): the cold rooms' temperature journal (docs/technologists.md).
app.include_router(technologists.router)
# «Texnologlar biriktiruvi» (/technologists/cells): which technologist answers for which cell.
app.include_router(tech_cells.router)
# «Sovutish kameralari» (/technologists/rooms, 16 Dec): the cooling rooms' register.
app.include_router(tech_rooms.router)
# «Pechlar» (/ovens): the Revent ovens — the page (page-gated), the register
# (/api/admin/ovens, admin-only) and the collector's door (its own key).
app.include_router(ovens.collector_router)
# The external read API (/api/ext/v1): another system, its own key.
app.include_router(ext_api.router)
app.include_router(api_tokens.router)
from app.routers import admin_rights as admin_rights_router
app.include_router(admin_rights_router.router)
app.include_router(ovens.router)
app.include_router(ovens.admin_router)
# «Notion vazifalari» (/notion-tasks): the Notion task list (page key
# notion-tasks), its reminders' admin tab (/api/admin/notion-tracker, admin-only,
# never grantable) and @Safia_Tracker_agent's webhook (/bot/notion-webhook).
app.include_router(notion_tasks.router)
app.include_router(notion_tasks.admin_router)
app.include_router(notion_tasks.hook_router)
# «Hisobotlar» (/reports): the platform's period report — every figure folded
# out of the page that owns it, and the same thing as a document.
app.include_router(reports.router)
# «Nomzodlarni baholash» — the supervisor-candidate panel (Laboratory).
app.include_router(assessment.router)
app.include_router(people.router)
# «Oshxona» (/kitchen): the people at work in the factory now, from Verifix.
app.include_router(kitchen.router)
# «Konteynerlar oqimi» (/containers/flow): AXO → Logistics → Leader, admins only.
app.include_router(container_flow.router)
app.include_router(android.router)
# The report door (CLAUDE.md «The report door»): a question to production,
# answered only after Burkhon or Abbos taps «Ruxsat berish» in Telegram.
app.include_router(ops_door.router)
app.include_router(push.router)
app.include_router(education.router)
app.include_router(education_materials.router)   # «Materiallar» (moved from /assessment, 2026-12-07)
app.include_router(education_public.public)      # «Ta'lim» by its secret link, no sign-in (2026-12-23)
app.include_router(education_public.router)
app.include_router(education_guides.router)      # a guide's stars and remarks (2026-12-21)
app.include_router(education_guides.lesson_router)  # …and every video lesson's (2026-12-21)
# «Imtihon» — the dashboard exam: the leader/supervisor API, the sandbox the
# exam pages are rewritten onto, and the admin destination.
app.include_router(exam.router)
app.include_router(exam_sandbox.router)
app.include_router(exam.admin_router, dependencies=_admin_guard)
# Lost-worker audit («Yo'qolgan xodimlar») — the READ-ONLY report of workers an
# approved → supervisor exchange left on no roster after an upload wiped the
# receiving unit's day. Under /api/*, so the global initData guard covers it;
# the single route is admin-gated by verify_admin.
app.include_router(exchange_audit.router)
# Cross-document HR history audit («Hujjatlar tarixi») — READ-ONLY: which
# documents were revived after rejection, posted long after their own date, or
# repeatedly approved/cancelled. Admin-gated per route by verify_admin.
app.include_router(doc_audit.router)
# The action register — every change on the platform, by category. Admin-only
# and read-only: there is no delete or purge route anywhere in it.
app.include_router(logs.router)
# Verifix connection card — admin-only: the stored login (password sealed)
# and the read-only connection test (services/verifix.py).
app.include_router(verifix.router)
app.include_router(verifix_sync.router)
app.include_router(tasker.router)
# The Hub task sync (docs/hub-sync.md): the doors the Hub calls with key A
# (/api/ext/hub-sync/v1) and the «Hub» card (/api/admin/hub).
from app.routers import hub_sync as hub_sync_router  # noqa: E402
app.include_router(hub_sync_router.ext)
app.include_router(hub_sync_router.router)
from app.routers import hub_tasks as hub_tasks_router  # noqa: E402
app.include_router(hub_tasks_router.router)
# «Attestatsiya (learn)» (/panel/attest, docs/attestation.md): the key to
# learn.safiabakery.uz's factory attestation scores and a connection test.
from app.routers import learn_attest as learn_attest_router  # noqa: E402
app.include_router(learn_attest_router.router)
# «Kaizen ilovasi» (/panel/kaizen, docs/kaizen.md): the key to safia-kaizen.uz.
from app.routers import kaizen_app as kaizen_app_router  # noqa: E402
app.include_router(kaizen_app_router.router)
from app.routers import attestation as attestation_router  # noqa: E402
app.include_router(attestation_router.router)
# «Texnolog chaqirish» (docs/technologists.md): a leader calls a technologist
# through the Technologists module's API; its callback and the card «Texnologlar API».
from app.routers import tech_call as tech_call_router  # noqa: E402
app.include_router(tech_call_router.router)
app.include_router(tech_call_router.ext)
app.include_router(tech_call_router.admin)
# «Telegram → Claude» (2026-12-18, docs/telegram-claude.md): a person's own
# Telegram account used by Claude through an MCP connector — the page's API,
# the OAuth server claude.ai signs in through, and the MCP endpoint itself.
from app.routers import tg_claude as tg_claude_router  # noqa: E402
app.include_router(tg_claude_router.router)
# «Mailing» (2026-12-20, docs/mailing.md): each person's own @safiacorp.uz
# mailbox over IMAP/SMTP, and its admin card «Pochta serveri» (/panel/mail).
from app.routers import mailing as mailing_router  # noqa: E402
app.include_router(mailing_router.router)
app.include_router(mailing_router.admin_router)

# «Tibbiy ko'rik» (2026-12-21, docs/med-check.md): when each worker must go
# for the medical check, read off the stored Verifix org.
from app.routers import med_check as med_check_router  # noqa: E402
app.include_router(med_check_router.router)
# The LIVE «Verifix to'g'irlash» lab page — admin-only, writes only its own tables.
app.include_router(staff_live.router)
# «Verifix (test)» — admin-only pages showing what Verifix's API returns; reads
# only (services/verifix_explore.py, the read-method catalog in verifix_catalog).
app.include_router(verifix_explore.router)
# «Yordamchi» — the AI assistant. Answers about the platform and does the
# user's work THROUGH their own session (services/assistant_api.py), so it can
# never reach further than the person typing. Page key `assistant`.
app.include_router(assistant.router)
# «AI kalitlari» — every AI API key, and which key + model each feature runs
# on (services/ai_keys, services/ai_features). Admin-only, not grantable.
app.include_router(ai_admin_router.router)


@app.get("/health")
def health():
    # `jobs`: whether THIS copy fires the background jobs. During a swap (two
    # workers under the supervisor, or two blue-green copies) the new one
    # answers false until the old one has exited. `started_at` / `pid` /
    # `worker_gen` say WHICH process answered — deploy.sh and the «Versiya»
    # dialog tell a swapped-in worker from the old one by them.
    from app.scheduler import runs_jobs
    from app.supervisor import supervised, worker_gen
    return {"status": "ok", "version": APP_VERSION, "jobs": runs_jobs(),
            "started_at": STARTED_AT, "pid": os.getpid(),
            "supervised": supervised(), "worker_gen": worker_gen() or None}


@app.get("/api/version")
def api_version():
    """What is actually deployed, readable from inside the app.

    A push to main deploys with no staging step and no review window, and
    nobody has a shell on the box — so this is the only way to check that the
    build in front of you is the one you just pushed. Authenticated like every
    other /api route (it is not in ``_EXEMPT_PATHS``).

    ``commit`` is the checkout's HEAD *now*; ``started_at`` is when this
    process booted. A commit newer than the boot time means a backend change
    is still waiting on a restart — a frontend-only deploy never restarts.

    ``min_client`` is the compatibility floor (app/version.py) — the oldest
    frontend bundle this build still serves. It rides every API response as a
    header as well; it is repeated here so the «Versiya» dialog can state the
    contract rather than only the symptom of breaching it.
    """
    return {
        "version": APP_VERSION,
        "min_client": MIN_CLIENT,
        "commit": current_commit(),
        "started_at": STARTED_AT,
    }


# The Android app (android/, CLAUDE.md «The Android app») carries the site's
# pages in its own web view. Android reads this statement — the app's package
# and the SHA-256 of the key it is signed with — before it opens production
# links tapped in other apps inside the app (the manifest's autoVerify filter).
# A mismatch is silent: such links simply open in the browser. The fingerprint
# is PUBLIC (every copy of the APK carries it); the key itself lives only on
# the Mac that builds the app. Publishing through Google Play with Play App
# Signing re-signs the app with Google's key, whose fingerprint must then be
# ADDED here.
ANDROID_ASSET_LINKS = [{
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
        "namespace": "android_app",
        "package_name": "uz.safiacorporate.ims",
        "sha256_cert_fingerprints": [
            "4D:09:E1:1C:59:D8:21:BD:F4:BE:19:50:B7:56:D1:C3:DE:D0:10:57:A6:A1:71:BA:8C:01:7E:28:A5:2F:FE:9E",
            # Google Play's app signing key (Play App Signing, chosen 2026-11-25): the Play copy.
            "C4:7B:4E:D4:A2:4C:D1:AF:98:9E:46:D5:BE:73:43:50:F8:3B:E8:02:D4:37:09:35:78:25:7B:24:AA:24:CD:14",
        ],
    },
}]


@app.get("/.well-known/assetlinks.json", include_in_schema=False)
def android_asset_links():
    return JSONResponse(ANDROID_ASSET_LINKS, headers={"Cache-Control": "public, max-age=3600"})


# Serve React build — must come AFTER all API routes
possible_dirs = [
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist")),
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")),
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dist")),
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "dist")),
]
STATIC_DIR = None
for d in possible_dirs:
    if os.path.isdir(d):
        STATIC_DIR = d
        break

# JavaScript goes out as application/javascript, NOT Python ≥3.12's default
# text/javascript (2026-10-23). The origin nginx compresses only the types its
# gzip_types names (deploy/production.safiacorporate.uz: «application/javascript»,
# no «text/javascript»), so every JS file — the 2.1 MB shared chunk included —
# left the origin uncompressed: Cloudflare re-fetched each renamed chunk raw over
# the slow Tashkent↔Warsaw leg, and a client reaching the origin directly got
# 2.8 MB of boot JS instead of ~0.7 MB. Both types are valid for classic and
# module scripts and for a service worker. FileResponse (StaticFiles and
# serve_spa) guesses the type through this table at response time.
import mimetypes  # noqa: E402

from starlette.exceptions import HTTPException as StarletteHTTPException  # noqa: E402

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
# The launcher's product photos (assets/launcher/*.webp, 2026-11-03): the
# server's table had no entry, so they went out as application/octet-stream.
mimetypes.add_type("image/webp", ".webp")

if STATIC_DIR:
    class ImmutableStaticFiles(StaticFiles):
        """Build assets carry a content hash in their filename, so a given URL
        never changes contents — cache them for a year so clients don't refetch
        and can't end up with a stale/mismatched copy."""

        async def get_response(self, path, scope):
            try:
                resp = await super().get_response(path, scope)
            except StarletteHTTPException as exc:
                # A MISSING file must never be kept (2026-11-26): the 404 left
                # here with no Cache-Control, Cloudflare stamped it max-age=4h
                # and cached it at the edge — a browser asking for a chunk in
                # a moment it is not on disk would keep «not found» for four
                # hours after the file is back. Found while chasing a
                # «Yangilanish kerak» dead end and closed; it was NOT that
                # one's cause (docs/web-clients.md).
                exc.headers = {**(exc.headers or {}), "Cache-Control": "no-store"}
                raise
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return resp

    app.mount("/assets", ImmutableStaticFiles(directory=os.path.join(STATIC_DIR, "assets")), name="assets")

    # index.html must never be cached: it references content-hashed asset names
    # that change on every deploy. A stale copy points at chunk filenames that no
    # longer exist → "App failed to start" when a lazy page 404s.
    NO_STORE = {"Cache-Control": "no-store, must-revalidate"}

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        # Serve any static files in the root of the dist directory (like favicon.ico, etc.)
        clean_path = full_path.lstrip("/")
        file_path = os.path.abspath(os.path.join(STATIC_DIR, clean_path))
        # Boundary must include the separator: a bare startswith(STATIC_DIR)
        # would also match a sibling like ".../dist-backup", letting a crafted
        # "../dist-backup/secret" escape the intended directory.
        within = file_path == STATIC_DIR or file_path.startswith(STATIC_DIR + os.sep)
        if clean_path and within and os.path.isfile(file_path):
            # build.json is the deploy marker the running app polls to notice a
            # newer build. Cached, it keeps reporting the build the user already
            # has and the update prompt never fires — so it gets index.html's
            # no-store treatment for exactly the same reason.
            if clean_path == "build.json":
                return FileResponse(file_path, headers=NO_STORE)
            # build-files.json lists every file of the build with its SHA-256;
            # the Android app downloads a new build by it. A cached copy
            # describes the previous build, so the same treatment again.
            if clean_path == "build-files.json":
                return FileResponse(file_path, headers=NO_STORE)
            # sw.js is the service worker (browser installs only — see
            # frontend/src/sw.js). A deploy is a new worker carrying the new
            # build's precache list, and Cloudflare caches .js by extension: a
            # pinned worker script pins the PREVIOUS build's list for as long
            # as the edge keeps it, so it gets build.json's treatment.
            if clean_path == "sw.js":
                return FileResponse(file_path, headers=NO_STORE)
            # The web app manifest. Browsers re-read it on every visit to see
            # whether the installed app changed, so revalidate rather than pin,
            # and name the type explicitly — the box's mimetypes table decides
            # it otherwise, and an unknown type fails the install criteria
            # without a word on screen.
            if clean_path == "manifest.webmanifest":
                return FileResponse(file_path, media_type="application/manifest+json",
                                    headers={"Cache-Control": "no-cache"})
            return FileResponse(file_path)
        # Otherwise serve index.html for SPA frontend routing
        return FileResponse(os.path.join(STATIC_DIR, "index.html"), headers=NO_STORE)
