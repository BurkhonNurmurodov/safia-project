"""
Phusion Passenger entry point.

Passenger expects a module-level `application` callable that speaks WSGI.
Our FastAPI app is ASGI, so we wrap it with `asgiref.wsgi.WsgiToAsgi`
(or the reverse: `a2wsgi.ASGIMiddleware`) to bridge the two protocols.

Install dependency:
    pip install a2wsgi

Then in your Passenger / cPanel config, point the WSGI app file to this file.
"""

import sys
import os
import logging

# Cap native BLAS/OpenMP thread pools to 1 BEFORE numpy/pandas get imported
# (app.main → production router → openpyxl → numpy). On this shared host the
# default of one thread per core (64) exhausts RLIMIT_NPROC and aborts startup
# with "OpenBLAS blas_thread_init: pthread_create failed ... Resource
# temporarily unavailable". setdefault so an explicit env override still wins.
for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS",
           "NUMEXPR_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(_v, "1")

# Make sure `app/` is importable regardless of the working directory
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

# Get logging up before anything else runs: prod boots through THIS file, so a
# failure below is the only record of why the app is down. Mirrored in
# app/main.py (which never reaches its lifespan under the a2wsgi bridge).
from app.logging_setup import setup_logging  # noqa: E402

setup_logging()
logger = logging.getLogger("passenger_wsgi")

# Fail-closed before serving: never run production on the public placeholder
# signing key or with the dev auth bypass on (mirrors the app/main.py lifespan).
from app.config import assert_secure_config  # noqa: E402
assert_secure_config()

# Run database creation, seeding, and Telegram webhook setup on startup.
# NOTE: the FastAPI lifespan in app/main.py does NOT run under the a2wsgi
# bridge, so every startup task wired there must also be mirrored here.
try:
    from app.database import engine, Base
    from app.startup import (
        seed_admins, seed_languages, backfill_day_approvals, backfill_day_closures,
        backfill_deletion_batch_ids, seed_managers_and_sources, seed_exchange_tasks,
        add_edit_requests_batch_id, add_last_seen_column, migrate_multi_roles,
        migrate_leader_role_uniqueness,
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
        register_leader_rules_sep19,
        register_leader_rules_sep26,
        register_leader_temp_hours,
        move_sanjarbek_checklist_shift,
        land_waiting_leader_links,
        patch_task11_description_nov09,
        patch_task10_scrollbar_nov16,
        heal_switched_profile_keys,
        rekey_sheet_eras_boot,
        end_dismissed_leaders,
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
    )
    from app.telegram_bot import setup_webhook

    print("Running startup migrations and seeds...", flush=True)
    Base.metadata.create_all(bind=engine)
    from app.startup import add_factory_is_test
    add_factory_is_test()
    # A switched-off Verifix method keeps no probe row (wages, 2026-10-03).
    from app.services.verifix_explore import purge_blocked_probes
    purge_blocked_probes()
    # First: every ORM read of a profile selects these two columns.
    add_manager_kind_columns()
    add_leader_kind_columns()
    add_cell_owner_columns()
    add_verifix_sync_columns()
    add_late_window_columns()
    add_dispute_ruling_column()
    add_cell_one_process()
    add_leader_ended_on()
    add_container_request_seen()
    add_container_request_accept()
    from app.startup import add_pp_daily_by_op
    add_pp_daily_by_op()                      # 7 Dec: pp_daily.sap_by_op
    add_container_receipt_columns()
    add_container_send_columns()
    add_container_part_cells()
    add_last_seen_column()
    add_tg_name_column()
    add_edit_requests_batch_id()
    add_notification_template_columns()
    add_notification_recipient_profile()
    add_notification_center()
    add_admin_language_column()
    add_dm_reachability_columns()
    add_profiles_columns()
    migrate_cells_table()
    # cells.kpi is on the ORM model: add it before any step reads Cell.
    from app.startup import add_cell_kpi_column
    add_cell_kpi_column()
    from app.startup import add_cell_bolim_column
    add_cell_bolim_column()
    from app.startup import add_tech_room_columns
    add_tech_room_columns()
    from app.startup import add_hub_comment_added_at
    add_hub_comment_added_at()
    from app.startup import add_hub_comment_edits
    add_hub_comment_edits()
    from app.startup import add_hub_task_hub_number
    add_hub_task_hub_number()
    from app.startup import add_defect_name_retired
    add_defect_name_retired()
    from app.startup import add_special_role_verifix_columns
    add_special_role_verifix_columns()
    from app.startup import add_equipment_responsible_column
    add_equipment_responsible_column()
    from app.startup import add_equipment_check_round_column
    add_equipment_check_round_column()
    from app.startup import add_equipment_shift_columns
    add_equipment_shift_columns()
    from app.startup import add_equipment_setup_columns
    add_equipment_setup_columns()
    from app.startup import add_api_token_scope_columns
    add_api_token_scope_columns()
    from app.startup import add_api_access_endpoints
    add_api_access_endpoints()
    migrate_cells_leaders_columns()
    # Every feature that calls an AI gets the key + model it ran on before the
    # per-feature «AI kalitlari» tab (once; services/ai_features.seed).
    from app.startup import seed_ai_features
    seed_ai_features()
    migrate_cell_supervisor_column()
    migrate_cell_in_load_column()
    # Every cell of a unit whose загрузка is calculated starts ON (once).
    turn_on_cells_of_counted_units()
    # Job seekers' HR contact starts as @safiahrrecruiting when none is saved.
    from app.startup import seed_hr_contact
    seed_hr_contact()
    # public.audit's older full-copy loads go, once (docs/data-fixes.md).
    from app.startup import clean_audit_reloads
    clean_audit_reloads()
    # The guest Fozilova Dilafruz gets «Smena kunligi» + «Zagruzka fayli» (once).
    from app.startup import grant_dilafruz_pages
    grant_dilafruz_pages()
    # …then «Konteynerlar» only: the two pages back, «Ojidaniya» closed for her (once).
    from app.startup import dilafruz_containers_only
    dilafruz_containers_only()
    from app.startup import dilafruz_container_flow
    dilafruz_container_flow()
    from app.startup import nuriddin_container_logistics
    nuriddin_container_logistics()
    from app.startup import nuriddin_cat_e
    nuriddin_cat_e()
    from app.startup import yusuf_sees_nuriddin
    yusuf_sees_nuriddin()
    from app.startup import yusuf_container_logistics
    yusuf_container_logistics()
    from app.startup import davron_container_logistics
    davron_container_logistics()
    from app.startup import davron_no_idle_time
    davron_no_idle_time()          # after it: no ojidaniya for him
    from app.startup import alisher_container_logistics
    alisher_container_logistics()
    from app.startup import asqar_containers_no_idle
    asqar_containers_no_idle()          # after it: copies Alisher's grants
    from app.startup import jumanazar_like_alisher
    jumanazar_like_alisher()            # 1 Dec: Alisher's entries mirrored onto Mamatov Jumanazar
    from app.startup import hasan_kitchen_guest
    hasan_kitchen_guest()               # 1 Dec: a guest for Abdullayev Hasan, «Oshxona» only
    from app.startup import artikova_a2733_group_b
    artikova_a2733_group_b()            # 1 Dec: Artikova Masuda's A2733 eclair lines → group B
    from app.startup import artikova_a2733_group_a
    artikova_a2733_group_a()            # 3 Dec: her other A2733 lines → group A
    from app.startup import artikova_a1280_from_a1281
    artikova_a1280_from_a1281()         # 17 Dec: her 2nd-shift team A1280 = A1281's lines
    from app.startup import artikova_shift2_unit
    artikova_shift2_unit()              # 17 Dec: her shift-2 unit takes A1280
    from app.startup import niyozov_8610_from_raximova
    niyozov_8610_from_raximova()        # 21 Dec: cell 8610 → Niyozov Izzatilla's unit
    from app.startup import niyozov_b2943_from_b2942
    niyozov_b2943_from_b2942()          # 22 Dec: B2943 takes B2942's 22.12 ПЛАН, «Qo'lda» (once)
    from app.startup import artikova_s129_dec20
    artikova_s129_dec20()   # 20 Dec: her S00000129 at A2731, ПЛАН / ФАКТ 1008 (once)
    from app.startup import guest_soy_quality
    guest_soy_quality()                 # 17 Dec: Soy Tatyana, guest, the Quality app read-only
    # 24 Nov: four brigadirs' plan and headcount carried 23 → 24 Nov (once,
    # mirrored from main.py).
    from app.startup import carry_plan_nov24
    carry_plan_nov24()
    # The Almaty plant (Kazakhstan), its unit and its 83-line catalogue (once,
    # 2026-11-20, mirrored from main.py).
    from app.startup import add_almaty_plant
    add_almaty_plant()
    # …then that unit takes its head's name, Akramova Munisa, «Brigadir o'rnida»
    # (once, 2026-11-20; after the step above, in both entrypoints).
    from app.startup import name_almaty_unit
    name_almaty_unit()
    # …and its second form replaces the catalogue: 84 lines, Команда 8898 ·
    # 6866 · 9888 (once, 2026-11-21; after both steps above, in both entrypoints).
    from app.startup import replace_almaty_catalog
    replace_almaty_catalog()
    # …and its four cells, on that unit (once, 2026-11-21; after the steps above,
    # in both entrypoints).
    from app.startup import add_almaty_cells
    add_almaty_cells()
    from app.startup import seed_container_send_areas
    seed_container_send_areas()
    from app.startup import container_flow_notify_on, containers_tv_managers
    container_flow_notify_on()
    containers_tv_managers()
    from app.startup import leaders_kpi_open
    leaders_kpi_open()
    from app.startup import tasker_results_open
    tasker_results_open()
    from app.startup import kru_audits_grants
    kru_audits_grants()
    from app.startup import kru_audits_supervisors
    kru_audits_supervisors()
    from app.startup import guest_xasanov_tech_audit
    guest_xasanov_tech_audit()
    from app.startup import guest_erkinov_cells
    guest_erkinov_cells()
    from app.startup import guests_cells_dec01
    guests_cells_dec01()
    from app.startup import guest_ibaydullayev_like_erkinov
    guest_ibaydullayev_like_erkinov()   # 18 Dec: a guest with Erkinov's permissions, login card to Burkhon
    from app.startup import guest_med_check_by_phone
    guest_med_check_by_phone()          # 21 Dec: the worker of +998933881591 — a guest, «Tibbiy ko'rik» only
    from app.startup import guest_med_check_marks
    guest_med_check_marks()             # 21 Dec: that guest marks visits and plans the clinic too
    from app.startup import assistant_top_managers, orb_on_voice_key, speech_on_voice_key
    assistant_top_managers()
    speech_on_voice_key()
    orb_on_voice_key()
    from app.startup import equipment_on_review_key
    equipment_on_review_key()
    from app.startup import equipment_setup_role
    equipment_setup_role()
    from app.startup import safety_guide_link
    safety_guide_link()
    from app.startup import cell_guide_link
    cell_guide_link()
    from app.startup import kaizen_guide_link
    kaizen_guide_link()
    from app.startup import quality_guide_link
    quality_guide_link()
    from app.startup import haccp_guide_link
    haccp_guide_link()
    from app.startup import hr_guide_link
    hr_guide_link()
    from app.startup import haccp_own_guide_link
    haccp_own_guide_link()
    from app.startup import haccp_material_rename
    haccp_material_rename()
    from app.startup import special_roles_by_hand_gone
    special_roles_by_hand_gone()
    from app.startup import material_views_backfill
    material_views_backfill()
    from app.startup import sap_page_to_production_app
    sap_page_to_production_app()
    from app.startup import kitchen_medcheck_into_hr
    kitchen_medcheck_into_hr()
    from app.startup import container_receive_brigadirs
    container_receive_brigadirs()
    from app.startup import container_flow_managers_alerts_on
    container_flow_managers_alerts_on()
    from app.startup import container_extra_brigadirs, container_extra_brigadirs_off
    container_extra_brigadirs()
    container_extra_brigadirs_off()     # after it: closed again the same day
    from app.startup import containers_who_sees_what
    containers_who_sees_what()
    from app.startup import seed_bolims
    seed_bolims()
    from app.startup import seed_technologist_cells
    seed_technologist_cells()
    from app.startup import renew_technologist_cells_dec19
    renew_technologist_cells_dec19()
    from app.startup import seed_tech_rooms
    seed_tech_rooms()
    from app.startup import seed_owners
    seed_owners()
    from app.startup import link_equipment_cells
    link_equipment_cells()
    from app.startup import link_equipment_cells_rest
    link_equipment_cells_rest()
    from app.startup import link_equipment_cells_no_leader
    link_equipment_cells_no_leader()
    from app.startup import fill_equipment_people
    fill_equipment_people()
    from app.startup import add_equipment_from_sheet
    add_equipment_from_sheet()
    from app.startup import api_access_from_tokens
    api_access_from_tokens()
    from app.startup import container_watch_shift_managers_off
    container_watch_shift_managers_off()
    from app.startup import container_accept_step_on
    container_accept_step_on()          # 24 Nov: «Qabul qilish» open to logistics (once)
    from app.startup import container_day_opens_at_06
    container_day_opens_at_06()         # 1 Dec: the container day opens at 06:00 — 06/07 requests re-keyed (once)
    from app.startup import cell_hours_akbarov_night
    cell_hours_akbarov_night()                # 6 Dec: Akbarov Tursunali's unit works 20:00–07:00 (once)
    from app.startup import sap_qty_suvonov_on
    sap_qty_suvonov_on()                      # 7 Dec: Suvonov Elshod's Reja/Fakt read from SAP (once)
    from app.startup import sap_phase_split_artikova
    sap_phase_split_artikova()
    from app.startup import a2731_base_day_before
    a2731_base_day_before()                   # 8 Dec: A2731's steps on their own SAP date (once)                # 7 Dec: A1231's PF / GP SAP reja apart (once)
    from app.startup import s182_a2751_own_date
    s182_a2751_own_date()                     # 9 Dec: S00000182's 0020 at A2751 on its own SAP date (once)
    from app.startup import a2751_own_date
    a2751_own_date()                          # 11 Dec: every A2751 step on its own SAP date (once)
    from app.startup import f2592_a28910_own_date
    f2592_a28910_own_date()                   # 12 Dec: F00002592's step at A28910 on its own SAP date (once)
    from app.startup import f561_a0081_own_date
    f561_a0081_own_date()                     # 12 Dec: F00000561's step at A0081 on its own SAP date (once)
    from app.startup import a0081_own_date
    a0081_own_date()                          # 12 Dec: A0081 on its orders' start date, plan + fakt (once)
    from app.startup import a0081_back_to_start
    a0081_back_to_start()                     # 14 Dec: A0081 restated again after the revert (once)
    from app.startup import a0081_rejoin_every_line
    a0081_rejoin_every_line()                 # 14 Dec: A0081 lines added after 12.12 re-joined (once)
    from app.startup import f561_sunday_to_monday
    f561_sunday_to_monday()                   # 14 Dec: F00000561's Sunday order at A0081 on Monday (once)
    from app.startup import s1863_pieces_as_kg
    s1863_pieces_as_kg()                      # 12 Dec: S00001863's piece steps in kg (once)
    from app.startup import s1864_pieces_as_kg
    s1864_pieces_as_kg()                      # 12 Dec: S00001864's piece steps in kg (once)
    from app.startup import s1865_pieces_as_kg
    s1865_pieces_as_kg()                      # 14 Dec: S00001865's piece steps in kg (once)
    from app.startup import a1231_lone_own_date
    a1231_lone_own_date()                     # 9 Dec: a product's only step at A1231 on its own SAP date (once)
    from app.startup import tasker_cells_seed
    tasker_cells_seed()                 # 27 Nov: each Tasker department's cells stored (once)
    from app.startup import tasker_cells_add_4323
    tasker_cells_add_4323()             # 2 Dec: 4323 joins «Оформление Тортов 1.23» (once)
    from app.startup import tasker_cells_add_rest
    tasker_cells_add_rest()             # 2 Dec: the workbooks' other cells join their departments (once)
    from app.startup import drop_demo_world_schema
    drop_demo_world_schema()            # 18 Dec: the old demo world's `demo` schema and members setting dropped
    from app.startup import container_cols_three_brigadirs
    container_cols_three_brigadirs()
    from app.startup import container_cols_aripova
    container_cols_aripova()
    from app.startup import container_cols_abdukarimov
    container_cols_abdukarimov()
    from app.startup import container_cols_almaty
    container_cols_almaty()
    from app.startup import container_cols_close_five
    container_cols_close_five()
    from app.startup import almaty_checklist_nov27
    almaty_checklist_nov27()
    from app.startup import container_cols_artikova
    container_cols_artikova()
    from app.startup import container_cols_ochilov
    container_cols_ochilov()
    from app.startup import idle_4412_not_stopped
    idle_4412_not_stopped()
    from app.startup import drop_unconnected_guests
    drop_unconnected_guests()
    from app.startup import plan_copy_nov24
    plan_copy_nov24()
    from app.startup import people_copy_nov24
    people_copy_nov24()
    from app.startup import plan_copy_nov25
    plan_copy_nov25()
    from app.startup import people_copy_nov25
    people_copy_nov25()
    from app.startup import shift1_copy_nov26
    shift1_copy_nov26()
    from app.startup import undo_copy_nov27_five
    undo_copy_nov27_five()
    from app.startup import shift1_copy_nov30
    shift1_copy_nov30()
    from app.startup import shift1_copy_dec03
    shift1_copy_dec03()
    from app.startup import shift1_copy_dec04
    shift1_copy_dec04()
    from app.startup import suvonov_plan_dec07_to_dec08
    suvonov_plan_dec07_to_dec08()
    from app.startup import suvonov_sap_plan_dec07_to_dec08
    suvonov_sap_plan_dec07_to_dec08()
    from app.startup import task4_ghost_cards_dec08
    task4_ghost_cards_dec08()                 # 8 Dec: task 4 points given back for cards a department lacks (once)
    from app.startup import task4_card_list_dec17
    task4_card_list_dec17()                   # 17 Dec: the same, re-judged on Tasker's own card list (once)
    from app.startup import camera_clock_rejudge_dec24
    camera_clock_rejudge_dec24()              # 24 Dec: camera proofs stamped at the day's first second, re-judged by arrival (once)
    from app.startup import camera_clock_notify_dec25
    camera_clock_notify_dec25()               # 25 Dec: the leaders whose task counts again are told (once)
    from app.startup import sap_qty_suvonov_off
    sap_qty_suvonov_off()                     # 8 Dec: Suvonov's ПЛАН typed by hand again (once)
    from app.startup import sap_qty_suvonov_dec09
    sap_qty_suvonov_dec09()                   # 9 Dec: Suvonov's ПЛАН = SAP reja on the 9th only (once)
    from app.startup import sap_own_date_suvonov
    sap_own_date_suvonov()                    # 8 Dec: Suvonov's SAP reja by each step's own date (once)
    from app.startup import sap_start_day_suvonov
    sap_start_day_suvonov()                   # 8 Dec: …and by each order's start day (once)
    from app.startup import sap_start_here_suvonov
    sap_start_here_suvonov()                  # 8 Dec: …the start read at his teams only (once)
    from app.startup import maksumov_b2881_labor_back
    maksumov_b2881_labor_back()               # 16 Dec: B2881's morning labor back (once)
    from app.startup import maksumov_b2881_plan_back
    maksumov_b2881_plan_back()                # 16 Dec: …and the typed ПЛАН follows the lines back (once)
    from app.startup import maksumov_b2881_midday_plan
    maksumov_b2881_midday_plan()              # 16 Dec: …BISKONTE 179 → 20, TRI SHOK 10 → 2, the morning's (once)
    from app.startup import maksumov_b2881_source_sap
    maksumov_b2881_source_sap()               # 16 Dec: B2881's SAP-coded lines «Manba» → SAP (once)
    from app.startup import abdukarimov_a1871_lines
    abdukarimov_a1871_lines()                 # 16 Dec: 33 new positions on A1871 (once)
    from app.startup import own_day_refill_nov27_28
    own_day_refill_nov27_28()
    from app.services import zaga_k_nov27_28
    zaga_k_nov27_28.run()
    from app.services import zaga_opday_nov29
    zaga_opday_nov29.run()
    from app.services import faza_gap_nov29
    faza_gap_nov29.run()
    from app.startup import umarbek_containers_all
    umarbek_containers_all()
    from app.startup import play_reviewer_profile
    play_reviewer_profile()             # 25 Nov: the Google Play reviewer login (once)
    from app.startup import play_reviewer_login
    play_reviewer_login()               # 25 Nov: its holder + browser login (once)
    from app.startup import operator_account_grants_nov30
    operator_account_grants_nov30()     # 30 Nov: Burkhon's 12 Aug account grants cleared (once)
    from app.startup import web_logins_backfill_nov28
    web_logins_backfill_nov28()         # 28 Nov: a site login for every profile without one (once)
    from app.startup import web_logins_guests_nov30
    web_logins_guests_nov30()           # 30 Nov: the same for guest profiles (once)
    from app.startup import reject_drafts_on_closed_days
    reject_drafts_on_closed_days()      # 26 Nov: #2350 rejected by its day's closer (once)
    from app.startup import almaty_top_manager_plant
    almaty_top_manager_plant()          # 26 Nov: Almaz Khusainov pinned to the Almaty plant (once)
    from app.startup import restore_wiped_accounts
    restore_wiped_accounts()
    # The 13 Nov leader window edits count from 13 Nov, not every night (once).
    from app.startup import date_window_edits_nov13
    date_window_edits_nov13()
    # Two dismissed leaders' Telegram links, removed (13 Nov, once).
    from app.startup import unbind_ended_leaders_nov13
    unbind_ended_leaders_nov13()
    # The 12 cells the sync hid in October count for October (once).
    from app.startup import backdate_dispatch_cells_october
    backdate_dispatch_cells_october()
    # Two roster fixes from the lost-workers audit (20 Nov, once).
    from app.startup import fix_lost_workers_nov20
    fix_lost_workers_nov20()
    from app.startup import mark_sent_home_doc_nov20
    mark_sent_home_doc_nov20()
    # Ibragimjonov Farrux stops counting from 16 Nov, his transfer's day (21 Nov, once).
    from app.startup import farrux_cutoff_nov16
    farrux_cutoff_nov16()
    # HR's cells out of the leaders' KPI + six turnover reasons (16 Nov, once).
    from app.startup import kpi_off_cells_nov16
    kpi_off_cells_nov16()
    # The operator's list of cells NOT counted in the загрузка (once).
    untick_cells_in_load()
    add_attendance_upload_source()
    add_arc_legacy_warehouse_columns()
    add_arc_legacy_equipment_columns()
    add_arc_legacy_cell_columns()
    add_cell_shift_times()
    add_cell_archive()
    seed_verifix_sync()
    add_wc_groups()
    add_education_thumb_url()
    add_idle_interval_client_key()
    add_idle_interval_cleaners()
    add_idle_solution_manager()
    add_idle_solution_event()
    add_idle_solution_done_at()
    add_idle_solution_due_date()
    add_turnover_month_people_approx()
    add_leader_task_cell()
    add_late_proof_provenance()
    add_late_proof_timing()
    migrate_dispute_stages()
    merge_brigadir_tasks_page()
    # 2026-10-19: the three leaders' KPI page keys → `leaders-kpi` (the
    # merged page); the stored matrix's roles are dropped, grants renamed.
    merge_leader_kpi_pages()
    create_action_log()
    # After the dispute stage columns and the action register it reports
    # into. One-shot: pre-September objections + late proofs, deleted.
    purge_pre_september_appeals()
    # One-shot: «Ish grafigi» starts 4 Oct 2026 — earlier marks cleared.
    purge_kelish_marks_before_start()
    # After the purge, so appeals it deletes never get a thread written.
    backfill_appeal_threads()
    repair_appeal_threads()
    letter_shared_cells()
    migrate_cell_ojidaniya_percat()
    migrate_cell_perenaladka()
    migrate_idle_interval_status()
    approve_pending_idle_requests()
    migrate_attendance_batches()
    seed_att_included_from_last_day()
    seed_idle_source_pilot()
    seed_pp_autofill_default()
    set_forecast_autocall_capacity()
    split_zagruzka_bands()
    seed_full90_bands()
    set_gemini_model_pro()
    add_pp_product_auto_fill()
    add_pp_line_container_cap()
    add_pp_line_priority()
    add_pp_line_plan_approved()
    add_plan_request_labor()
    add_pp_product_archive_columns()
    add_pp_product_uom()
    add_assessment_answer_columns()
    add_assessment_ticket_numbers()
    add_assessment_position()
    add_assessment_hour_place()
    add_assessment_material_links()
    add_assessment_material_audience()
    seed_hr_kaizen_questions()
    archive_sample_questions()
    seed_tb_safety_questions()
    seed_production_sap_questions()
    add_assessment_translation_columns()
    seed_assessment_translations()
    retranslate_kaizen_cases()
    fix_kaizen_case_spelling()
    replace_tb_questions()
    seed_hr_attestation_questions()
    translate_hr_questions()
    import_december_candidates()
    add_pp_product_containers()
    add_forecast_answer_columns()
    add_assistant_run_lease()
    add_education_duration()
    add_education_label()
    migrate_pp_line_daily_key()
    correct_pp_double_counted_days()
    purge_production_history()
    reorder_positions_plan_before_fact()
    latin_twin_codes()
    seed_snabjenets_english_label()
    drop_duplicate_indexes()
    add_speed_audit_indexes()
    fix_orazov_schedule_2026_09_01()
    add_concern_profile_columns()
    add_concern_done_at()
    add_concern_level_columns()
    add_concern_level_since()
    add_concern_escalation_names()
    add_concern_shift_manager()
    add_concern_category()
    add_concern_seq()
    add_concern_worker_name()
    add_concern_deadline_from()
    add_concern_owner_columns()
    add_task_comment_author_ref()
    add_concern_comment_kind_column()
    add_task_comment_kind_column()
    add_concern_worker_columns()
    add_task_assignee_kind_column()
    migrate_concern_solutions_to_thread()
    add_leader_submission_columns()
    add_broadcast_rich_columns()
    add_broadcast_resume_columns()
    add_broadcast_schedule_column()
    add_action_log_undo_column()
    add_broadcast_failures_column()
    add_broadcast_pin_columns()
    add_broadcast_draft_rich_column()
    add_pp_product_op()
    add_downtime_ns_columns()
    add_attendance_supervisor_column()
    add_attendance_split_columns()
    purge_cell_exchange_sandbox()
    # After the column exists — it inserts rows carrying the flag.
    backfill_supervisor_attendance()
    add_leader_task_setting_names()
    add_leader_task_criteria()
    add_leader_task_windows()
    add_leader_task_deadlines()
    add_leader_task_description()
    add_leader_task_date_check()
    add_leader_task_time_check()
    add_leader_task_day_check()
    add_leader_task_date_plus()
    # Schema for the automatic checklist tasks. Permanent, not a one-shot:
    # `create_all` never ALTERs an existing table, and the ledger's unique key
    # is an EXPRESSION index. It MUST run here, with the other DDL and before
    # `report_leader_deadline_rules` — that report is the only caller of
    # `leader_auto_rollout.self_check`, and with the column still missing every
    # ORM read of LeaderTaskDef raises, so the boot that applies the rollout
    # would be the one boot whose self-check was skipped.
    add_leader_auto_checks()
    add_leader_task_proof_kind()
    add_leader_task_catalog()
    add_leader_task_example_scope()
    add_leader_entry_closed_at()
    add_leader_day_reopened()
    add_leader_unit_bot_from()
    # After the column exists — both of these write values into it.
    reset_leader_camera_pilot()
    set_camera_pilot_bot_from()
    add_leader_photo_client_key()
    add_leader_ai_resolution()
    add_leader_ai_reviewed_index()
    # After add_leader_ai_resolution — the backfill reads reviewed rows.
    add_leader_ai_clocks()
    add_profile_identity_columns()
    add_activity_profile_key()
    add_web_credential_password_enc()
    # The /arc integration: seed the internal key into .env (and into this
    # process) BEFORE the mirror reset and before register_arc_jobs below,
    # which declines outright without one.
    ensure_internal_api_key()
    reset_arc_mirror()
    migrate_multi_roles()
    # After migrate_multi_roles — it owns the table's columns; this re-keys it.
    migrate_leader_role_uniqueness()
    backfill_leader_page_access()
    open_cells_page_to_supervisors()
    open_production_page_to_managers()
    # «Vazifalar» for top-managers — a no-op until the first day
    # (`task_board.OPEN_FROM`); mirrored in app/main.py's lifespan.
    from app.services import task_board as _task_board
    _task_board.open_page_to_top_managers()
    seed_admins()
    seed_languages()
    seed_managers_and_sources()
    # After the manager seed, so freshly seeded units land in the first factory
    # instead of staying unassigned.
    migrate_factories()
    add_role_profile_factory()
    drop_retired_sheet_sources()
    wipe_cell_perenaladka_history()
    purge_leader_ai_history()
    # After purge_leader_ai_history (no point re-judging rows about to be
    # dropped) and after the window + clocks columns it reads exist.
    sync_leader_ai_dates()
    # After the date sync, which is what settles a row's shift: the pause
    # cleanup reads it to decide what leaves the queue.
    drop_paused_shift_reviews()
    # After the pause cleanup and the date sync it reads: the backlog is only
    # queueable once a row's shift is settled, and only while nothing is paused.
    queue_shift2_backlog()
    backfill_role_profiles()
    backfill_concern_profiles()
    backfill_concern_owner()
    # After the cell + manager seeds — it reads both to resolve a concern's unit.
    backfill_concern_units()
    backfill_role_profile_keys()
    backfill_task_profiles()
    backfill_comment_profiles()
    migrate_user_capabilities()
    migrate_permission_modes()
    seed_exchange_tasks()
    seed_production_pilot()
    seed_setup_times()
    resync_production_catalog()
    relax_pp_upload_manager()
    backfill_pp_actual_from_deliv()
    rescale_pp_efficiency_base()
    backfill_day_approvals()
    backfill_day_closures()
    backfill_deletion_batch_ids()

    # The task-closing arithmetic, asserted out loud — see the lifespan twin in
    # main.py. Mirrored here per the startup-migration rule.
    report_leader_deadline_rules()
    # …and whether the task CATALOG still adds up: an archived task units
    # still switch on, a spent floor, or weights that no longer total 100 —
    # the last of which silently re-bases every leader's percentage.
    report_leader_task_catalog()
    report_wc_groups()

    # ⚠ TEMPORARY one-shot — remove this line and its module in the NEXT
    # version. Inert until a unit is named in `PURGE_TEST_UNITS`. Runs last, so
    # every table it deletes from is guaranteed to exist by now.
    from app.onetime_purge_test_units import purge_test_units
    purge_test_units()
    # ⚠ TEMPORARY one-shots (2026-09-09) — the operator asked, once, for the
    # register behind «Xarajat»'s «Narxlanmagan, daq» card: first as a table in
    # the message, then as a workbook. Each is flag-guarded, so each delivers on
    # the first boot after its own deploy and never again. Remove both lines,
    # `services/unpriced_report.py` and `build_unpriced_workbook` once the file
    # has landed.
    report_unpriced_ojidaniya()
    send_button_test()
    report_unpriced_ojidaniya_xlsx()
    # ⚠ TEMPORARY one-shot (2026-09-09) — the operator asked, once, for what is
    # still UNFILLED before the загрузка can be trusted: «Odam soni» missing on a
    # work centre that has a plan, ojidaniya filed on a cell with no plan, and
    # everything else that blanks or skews the number. Flag-guarded, so it
    # delivers on the first boot after this deploy and never again. Remove this
    # line and `services/zagruzka_gaps.py` once the file has landed.
    report_zagruzka_gaps_xlsx()
    # Which SAP work centres more than one unit claims — the registry, the
    # catalog overlaps and the quantities written twice. One DM, once; delete
    # this line and `services/shared_wc_report.py` once it has landed.
    report_shared_work_centers()
    # …and the same register as a four-sheet workbook. Its own flag: the
    # operator asked for the file after the message.
    report_shared_work_centers_xlsx()
    # ⚠ TEMPORARY one-shot (2026-09-10) — the cells the verifix upload put
    # PEOPLE in, where nobody wrote a plan or an «Odam soni» on «Zagruzka
    # fayli» for that cell on that date. Not a widening of the report above:
    # that one asks its cell questions of the cells that FILED OJIDANIYA, so
    # a cell where people stood all shift and nothing was filed is invisible
    # to it. Flag-guarded — first boot after this deploy, never again. Remove
    # this line and `services/cell_input_gaps.py` once the file has landed.
    report_cell_input_gaps_xlsx()
    # ⚠ TEMPORARY one-shot (2026-09-11) — the operator asked to receive, once,
    # the notification the only «Ta'lim» lesson sends its audience: the same
    # card and button, DMed to their own chat, and nothing else. Flag-guarded —
    # first boot after this deploy, never again. Remove this line and
    # `startup.notify_operator_education_lesson` once it has landed.
    notify_operator_education_lesson()
    # ⚠ TEMPORARY one-shot (2026-09-11) — every group of cells that carry one
    # SAP code, as an UNFORMATTED workbook (header row + one row per cell) in
    # the operator's chat. Broader than the shared-work-centre file above: a
    # code several cells of ONE unit carry is in too. Flag-guarded — first boot
    # after this deploy, never again. Remove this line and
    # `shared_wc_report.send_cells_raw_xlsx` once it has landed.
    report_shared_sap_cells_raw_xlsx()
    # ⚠ TEMPORARY one-shot (2026-09-17) — the leader checklist as production
    # runs it, as ZIP files in the operator's chat. Scheduled, flag-guarded.
    # Remove this line, `startup.report_checklist_setup` and
    # `services/checklist_setup_report.py` once it has landed.
    report_checklist_setup()
    # ⚠ TEMPORARY one-shot (2026-10-12) — 9–11 Oct proofs + manifest for a
    # local AI test. Remove this line, `startup.export_ai_proofs` and
    # `services/ai_proof_export.py` once it has landed.
    export_ai_proofs()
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
    report_proof_archive()
    # ⚠ TEMPORARY one-shot (2026-09-21) — EVERY proof photo of the checklist
    # days 19.09 and 20.09 with its AI verdict, the criteria it was judged
    # against, admin approvals and upheld objections, as ZIP parts in the
    # operator's chat (report.json in each). Scheduled, flag-guarded,
    # resumes after a restart — delivers once. Remove this line,
    # `startup.report_proof_review_sep19_20` and
    # `services/proof_review_report.py` once the files have landed.
    report_proof_review_sep19_20()
    # ⚠ TEMPORARY one-shot (2026-09-22) — the automatic checks of 20–21.09
    # (#1, #9, #8), every verdict with its cause and whose fault it was, as a
    # summary + .xlsx + .json in the operator's chat. Scheduled, flag-guarded —
    # delivers once. Remove this line, `startup.report_auto_checks_sep20_21`
    # and `services/auto_check_report.py` once the files have landed.
    report_auto_checks_sep20_21()
    # ⚠ TEMPORARY one-shot (2026-09-22) — the points «one cell is enough» gives
    # back: every earlier auto-check failure of a multi-cell leader that the new
    # rule passes, proven on time, as a list + ONE button in the operator's
    # chat. Remove this line, `startup.report_auto_check_restore`, the `acr:`
    # callback and `services/auto_check_restore.py` once the button is used.
    report_auto_check_restore()
    # ⚠ TEMPORARY one-shot (2026-09-22) — every leader-day since 1 Sep: was its
    # day report sent, and if not, why (a day parked while still open and never
    # retried). Summary + .xlsx + .json in the operator's chat, flag-guarded —
    # delivers once. Remove this line, `startup.report_missed_day_reports` and
    # `services/missed_report_audit.py` once the files have landed.
    report_missed_day_reports()
    # ⚠ TEMPORARY one-shot (2026-09-23) — day reports 16 Sep → today: did the
    # leaders get them, who missed which dates; the 16–22 Sep ones never sent
    # go out only when the operator taps one of its two buttons. Flag-guarded
    # — delivers once. Remove this line, `startup.report_missed_reports_resend`,
    # the `mrr:` callback and `services/missed_report_resend.py` once used.
    report_missed_reports_resend()
    # ⚠ TEMPORARY one-shot (2026-09-23) — when Normanov finished filling his
    # plan and people on 23 Sep, and what stood at 10:00, DMed once to the
    # operator. Remove this line, `startup.report_filling_times` and
    # `services/filling_times_report.py` once it has been sent.
    report_filling_times()
    # ⚠ TEMPORARY one-shot (2026-09-28) — every task-11 proof of 21–27.09
    # with its AI verdict, the reason for a rejection and who approved it
    # (the operator or another admin, by Telegram id), as a zipped folder
    # in the operator's chat (t11-proofs.json in each part). Scheduled,
    # flag-guarded, resumes after a restart — delivers once. Remove this
    # line, `startup.report_t11_proofs` and `services/t11_proof_report.py`
    # once the files have landed.
    report_t11_proofs()
    # ⚠ TEMPORARY one-shot (2026-09-28) — September's objections to AI
    # rejections still waiting on a brigadir, in total and per brigadir,
    # DMed once to the operator as text. Remove this line,
    # `startup.report_dispute_queue` and `services/dispute_queue_report.py`
    # once it has been sent.
    report_dispute_queue()
    # ⚠ TEMPORARY report (2026-10-26) — «Odam soni»: page against загрузка,
    # DMed once. Remove once it has been sent.
    report_pin_mismatch()
    # ⚠ TEMPORARY one-shot (2026-10-04) — did work centre A1437 ever carry a
    # plan on Suvonov Elshod OF's «Zagruzka fayli»? DMed once to the operator
    # as text + a workbook. Remove this line, `startup.report_wc_plan_history`
    # and `services/wc_plan_history_report.py` once it has landed.
    report_wc_plan_history()
    # ⚠ TEMPORARY one-shot (2026-10-05) — «Департамент по продукту и
    # технологиям»: its clock-in/out for 28.09–04.10 from Verifix, DMed once to
    # the operator as text + a workbook. Remove this line,
    # `startup.report_dept_attendance` and `services/dept_attendance_report.py`
    # once it has landed.
    report_dept_attendance()
    # ⚠ TEMPORARY one-shot (2026-10-14) — the whole Трудоемкость register
    # (supervisor · SAP code · work centre · faza · process · seconds per piece) as a
    # workbook, DMed once to the operator. Remove this line,
    # `startup.report_trudoyomkost_register` and
    # `services/trudoyomkost_register_report.py` once it has landed.
    report_trudoyomkost_register()
    # ⚠ TEMPORARY one-shot (2026-10-20) — every objection waiting on an ADMIN
    # ruling, with all its evidence, DMed once to the operator. Remove this
    # line, `startup.report_admin_objections` and
    # `services/admin_objections_report.py` once the files have landed.
    report_admin_objections()
    # ⚠ TEMPORARY one-shot (2026-10-20) — Yog'mirov Feruz's 18.10 against its
    # close, DMed once to the operator. Read-only. Remove this line,
    # `startup.report_closed_day_trace` and
    # `services/closed_day_trace_report.py` once it has landed.
    report_closed_day_trace()
    # ⚠ TEMPORARY one-shot (2026-10-04) — fills every leader profile's
    # «Lider / Lider o'rnida» switch from Verifix's API and DMs the operator who
    # is which. Remove this line, `startup.check_leader_kinds` and
    # `services/leader_verifix_check.py` once it has been sent.
    check_leader_kinds()
    # …and the operator's name corrections to it (`leader_verifix_check.PINS`),
    # once per pin set. Goes with the line above.
    check_leader_kind_pins()
    # ⚠ TEMPORARY one-shot (2026-09-19) — the leader-checklist rules the
    # operator agreed on 18 Sep: unit-level AI criteria and Uzbek leader
    # descriptions, task 11 «+1 day», task 13 time-only, task 3 three photos.
    # Two flag-guarded passes, each armed to fire while its own shift is NOT
    # running. Re-armed on every boot (memory jobstore); the flags stop a second
    # run. Remove this line, `startup.register_leader_rules_sep19` and
    # `services/leader_rules_sep19.py` once BOTH passes have landed.
    register_leader_rules_sep19()
    # ⚠ TEMPORARY one-shot (2026-09-25) — the AI criteria revised from the
    # operator's reasons for the 50 flags lifted on 19–20 Sep: tasks 3, 6, 7,
    # 11, 13 + a leader-level «one-process cell» text for task 3. CRITERIA only
    # (leader instructions untouched). Two flag-guarded passes, each in its own
    # shift's gap, then the global baseline. Remove this line,
    # `startup.register_leader_rules_sep26` and `services/leader_rules_sep26.py`
    # once all three flags are set — and BEFORE removing leader_rules_sep19,
    # whose texts the pass compares against.
    register_leader_rules_sep26()
    # Temporary task hours (2026-09-28): cells working later for a few nights
    # move their leaders' checklist hours on those nights only — see
    # `services/leader_temp_hours.py`. NOT a one-shot to delete: the frozen
    # rows are history the verdict re-derive reads on every boot.
    register_leader_temp_hours()
    # ⚠ TEMPORARY (20.09.2026): tasks 1, 8 and 9 become automatic checks.
    # Delete this line, `startup.register_leader_auto_sep20`,
    # `startup._leader_auto_job/_leader_auto_dm/_auto_run_at/_auto_first_check`
    # and `services/leader_auto_rollout.py` once BOTH flags are set.
    # `add_leader_auto_checks` and `services/leader_auto.py` STAY — they are
    # the feature, not the rollout.
    # Says once whether that schema really landed. The only way to see
    # production's catalog from outside — see its docstring.
    report_auto_schema()
    register_leader_auto_sep20()
    # ⚠ TEMPORARY (05.10.2026): task #11 becomes the «Ish grafigi» automatic
    # check, /kelish opens to leaders/brigadirs/shift-managers, and the 4 Oct
    # transition grant runs. Delete these two lines, `startup.open_kelish_page`
    # (keep the access it wrote), `startup.register_leader_auto_t11` + its two
    # jobs and `services/leader_auto_t11.py` once all three flags are set.
    open_kelish_page()
    register_leader_auto_t11()
    # ⚠ TEMPORARY (03.12.2026): task #4 becomes the Tasker КРУ check — see main.py.
    register_leader_auto_t4()
    register_leader_auto_defects()
    # ⚠ TEMPORARY (28.12.2026): «Nuqsonlar» — the shared list standardised — see main.py.
    from app.startup import register_defects_standard
    register_defects_standard()
    # ⚠ TEMPORARY one-shot (2026-09-18) — publish the new leader INSTRUCTIONS
    # early so leaders can read them and prepare. Descriptions only: nothing
    # they are scored by changes until the two passes above fire on the 19th.
    # Remove with them.
    preview_leader_rules_sep19()
    # Jumaniyazov Sanjarbek's checklist runs on shift 1 from 6 Oct (once).
    move_sanjarbek_checklist_shift()
    # ⚠ TEMPORARY one-shot (2026-10-17) — «Boshqaruvchi» / «Egasi» changes
    # still waiting for the next shift opening count from the day they were
    # made. Remove this line, `startup.land_waiting_leader_links` and its flag
    # constant once the flag reads «done».
    land_waiting_leader_links()
    from app.startup import exchange_approver_suvonov
    exchange_approver_suvonov()
    from app.startup import cell_hours_a1283_ten
    cell_hours_a1283_ten()
    from app.startup import sap_k3_talipova_dec15
    sap_k3_talipova_dec15()
    from app.startup import sap_shift_undo_abdukarimov
    sap_shift_undo_abdukarimov()
    from app.startup import sap_shift_niyozov_olishev
    sap_shift_niyozov_olishev()
    from app.startup import sap_set_abdukarimov_dec17
    sap_set_abdukarimov_dec17()
    from app.startup import sap_set_abdukarimov_dec18
    sap_set_abdukarimov_dec18()
    from app.startup import sap_set_abdukarimov_dec19
    sap_set_abdukarimov_dec19()
    from app.startup import sap_set_abdukarimov_dec20
    sap_set_abdukarimov_dec20()
    from app.startup import sap_set_abdukarimov_dec21
    sap_set_abdukarimov_dec21()
    from app.startup import sap_set_raximova_dec22
    sap_set_raximova_dec22()
    from app.startup import sap_set_raximova_dec22_more
    sap_set_raximova_dec22_more()
    from app.startup import sap_close10_raximova
    sap_close10_raximova()
    from app.startup import artikova_doc3574_to_shift1
    artikova_doc3574_to_shift1()              # 23 Dec: transfer №3574 to Artikova Masuda's shift 1 (once)
    from app.startup import artikova_doc3565_to_shift1
    artikova_doc3565_to_shift1()              # 23 Dec: …and transfer №3565, the second one (once)
    from app.startup import close_dec22_two_units
    close_dec22_two_units()                   # 23 Dec: 22.12 force-closed for units 2 and 9 — after the two transfers (once)
    from app.startup import sirojiddin_education
    sirojiddin_education()                    # 23 Dec: Usmonov Sirojiddin on the shift managers' lessons and materials (once)
    from app.startup import s155_a1444_last_step
    s155_a1444_last_step()
    from app.startup import sap_order_wc_raximova
    sap_order_wc_raximova()
    from app.startup import a28910_own_date
    a28910_own_date()                         # 15 Dec: every A28910 step on its own SAP date (once)
    from app.startup import f1612_f1614_a2701_own_date
    f1612_f1614_a2701_own_date()              # 26 Dec: two chocolates at A2701 on their own SAP date (once)
    from app.startup import macarons_a1281_to_a1233
    macarons_a1281_to_a1233()                 # 28 Dec: five macarons, Artikova Masuda A1281 → Murodali Ochilov A1233 (once)
    from app.startup import macarons_a1233_dec27
    macarons_a1233_dec27()                    # …and their 27 Dec, after it (once)
    from app.startup import f2329_a2751_own_steps
    f2329_a2751_own_steps()                   # 18 Dec: F00002329's A2751 lines read each their own phase (once)
    from app.startup import f2961_a2701_own_steps
    f2961_a2701_own_steps()                   # 26 Dec: F00002961's A2701 lines each their own phase, 0020 in kg (once)
    from app.startup import artikova_night_cell_to_shift2
    artikova_night_cell_to_shift2()           # 18 Dec: night cell 2812 → Artikova's shift-2 unit (once)
    from app.startup import artikova_split_from_dec17
    artikova_split_from_dec17()               # 18 Dec: her split from 17 Dec, 2812 no leader, №32 untied (once)
    # No readable password copies; every password changes at 15:00 on 7 Dec.
    from app.services import password_rotation
    password_rotation.wipe_copies()
    password_rotation.schedule()
    password_rotation.strip_admins_late()
    from app.services import equipment_clean_day
    equipment_clean_day.tie_named_at_boot()
    from app.services import password_notice_tg
    password_notice_tg.send_test()
    # «Tibbiy ko'rik»: the guest's 09:00 message to the operator once (⚠ TEMPORARY).
    from app.services import med_notice
    med_notice.send_test()
    # «Tibbiy ko'rik»: ONE test of blocking marks on the operator (⚠ TEMPORARY).
    from app.startup import vfx_access_test_burkhon
    vfx_access_test_burkhon()
    # One-shot (2026-11-09): task #11's description no longer asks for a screenshot.
    patch_task11_description_nov09()
    patch_task10_scrollbar_nov16()
    match_concern_workers_nov23()
    heal_switched_profile_keys()
    rekey_sheet_eras_boot()
    # Leaders the sync dismissed before `ended_on` existed (2026-11-13). Idempotent.
    end_dismissed_leaders()

    print("Setting up Telegram webhook...", flush=True)
    setup_webhook()

    # Continue any broadcast fan-out orphaned by Passenger recycling its
    # process mid-send (mirrored in the FastAPI lifespan).
    from app.routers.broadcast import register_scheduled_broadcasts, resume_stuck_broadcasts
    resume_stuck_broadcasts()

    # Background jobs. Timers live in memory only, so every boot rebuilds them
    # from the rows that own them.
    from app.scheduler import start_scheduler
    start_scheduler()
    register_scheduled_broadcasts()
    # The AI proof reviewer's queue drains itself (mirrored in app/main.py).
    from app.services.leader_ai import register_drain_job
    register_drain_job()
    # Per-task submission: close tasks whose deadline has gone by.
    from app.services.leader_close import register_autoclose_job
    register_autoclose_job()

    # The day-reconciliation watch: DMs admins when the platform stops showing
    # someone the uploaded file says worked (services/attendance_reconcile).
    from app.services.attendance_watch import register_watch as register_reconcile_watch
    register_reconcile_watch()
    # ARC ticket mirror: quick pass every 15 min, full walk nightly + boot
    # catch-up (mirrored in app/main.py; skips without credentials).
    from app.services.arc_sync import register_boot_jobs as register_arc_jobs
    register_arc_jobs()
    # The OLD login API's mirror (/arc-legacy) — mirrored in app/main.py.
    from app.services.arc_legacy_sync import register_boot_jobs as register_arc_legacy_jobs
    register_arc_legacy_jobs()
    # The call forecast, sent by the clock: shift 1 at 19:00, shift 2 at 06:00,
    # each for its own next shift-day (mirrored in passenger_wsgi.py).
    from app.services.forecast_autocall import register_jobs as register_autocall_jobs
    register_autocall_jobs()
    from app.services import test_world_seed
    test_world_seed.register_jobs()
    test_world_seed.ensure()
    # «Imtihon»: the exam's two daily jobs (mirrors main.py).
    from app.services.exam import register_jobs as register_exam_jobs
    register_exam_jobs()
    # «Kutish yechimlari»: the daily reminder (mirrors main.py).
    from app.services.idle_solution_reminder import register_jobs as register_idle_reminder_jobs
    register_idle_reminder_jobs()
    # «Kadrlar qo'nimsizligi»: the nightly Verifix read + month closing (mirrors main.py).
    from app.services.turnover_sync import register_jobs as register_turnover_jobs
    register_turnover_jobs()
    # «Tarkib» on /workers: the working-people read every 3 h (mirrors main.py).
    from app.services.workforce import register_jobs as register_workforce_jobs
    register_workforce_jobs()
    # «Toifaga muvofiqlik»: the nightly HR-journals read + boot catch-up (mirrors main.py).
    from app.services.category_sync import register_jobs as register_category_jobs
    register_category_jobs()
    # «O'z vaqtida yetkazish»: the on-time sheet read (mirrors main.py).
    from app.services.ontime_sync import register_jobs as register_ontime_jobs
    register_ontime_jobs()
    # «Brak hisoboti»: the defect sheet read (mirrors main.py).
    from app.services.brak_sync import register_jobs as register_brak_jobs
    register_brak_jobs()
    # «Attestatsiya»: learn's scores, hourly (mirrors main.py).
    from app.services.attest_sync import register_jobs as register_attest_jobs
    register_attest_jobs()
    # The Kaizen app's projects: hourly at :40 and after boot (mirrors main.py).
    from app.services.kaizen_app import register_jobs as register_kaizen_app_jobs
    register_kaizen_app_jobs()
    from app.services.hub_engine import register_jobs as register_hub_jobs
    register_hub_jobs()
    from app.services.verifix_month_kinds import register_jobs as register_vfx_month_jobs
    register_vfx_month_jobs()
    # «Verifix (test)» «Отчёт по посещениям» kept warm (mirrors main.py).
    from app.services.verifix_explore import register_jobs as register_vfx_ts_jobs
    register_vfx_ts_jobs()
    # «Hisobotlar»: the default report's months kept built and stored (mirrors main.py).
    from app.routers.reports import register_jobs as register_reports_jobs
    register_reports_jobs()
    # «Brigadirlar reytingi»: current and previous periods kept built by night (mirrors main.py).
    from app.routers.leaderboard import register_jobs as register_leaderboard_jobs
    register_leaderboard_jobs()
    # «Trello»: every board every 15 minutes (mirrors main.py).
    from app.services.trello import register_jobs as register_trello_jobs
    register_trello_jobs()
    from app.services.panel_audits import register_jobs as register_panel_audit_jobs
    register_panel_audit_jobs()
    # «Notion vazifalari»: the reminders' minute job, the carried-over
    # settings and the bot's webhook (mirrors main.py).
    from app.services import notion_tracker
    notion_tracker.register_jobs()
    notion_tracker.seed()
    notion_tracker.boot_webhook()
    # The report door: the expiry sweep and the reader role (mirrors main.py).
    from app.services.ops_door import register_jobs as register_ops_door_jobs
    from app.services.ops_door import ensure_reader_role
    register_ops_door_jobs()
    ensure_reader_role()
    # /staff's live days: read Verifix every minute,
    # store it, tell a brigadir once everybody who came has left (mirrored).
    from app.services.verifix_live import register_jobs as register_staff_live_jobs
    register_staff_live_jobs()
    # «Tibbiy ko'rik» · «Tahlil»: each cell's medical-check day (mirrors main.py).
    from app.services.med_plan import register_jobs as register_med_day_jobs
    register_med_day_jobs()
    # «Tibbiy ko'rik» at the start of each shift (mirrors main.py).
    from app.services.med_notice import register_jobs as register_med_notice_jobs
    register_med_notice_jobs()
    # A profile with no Verifix tie is deleted after 7 days (mirrors main.py).
    from app.services.untied_profiles import register_jobs as register_untied_profile_jobs
    register_untied_profile_jobs()
    from app.services.assessment_notice import register_jobs as register_assessment_notice_jobs
    register_assessment_notice_jobs()
    # «Texnolog chaqirish»: owed sends and open calls' polls (mirrors main.py).
    from app.services.tech_calls import register_jobs as register_tech_call_jobs
    register_tech_call_jobs()
    # «Oshxona» history: a year of attendance counts from Verifix (mirrors main.py).
    from app.services.kitchen_history import register_jobs as register_kitchen_history_jobs
    register_kitchen_history_jobs()
    # The container flow's hourly drafts (mirrors main.py).
    from app.services.container_flow import register_jobs as register_container_flow_jobs
    register_container_flow_jobs()
    from app.services.equipment_clean_day import register_jobs as register_equipment_clean_jobs
    register_equipment_clean_jobs()
    from app.services.verifix_sync import register_jobs as register_verifix_sync_jobs
    register_verifix_sync_jobs()
    from app.services.cell_links import register_jobs as register_cell_link_jobs
    register_cell_link_jobs()
    # ⚠ TEMPORARY one-shot (2026-10-26) — the catalog follows the cells that
    # already moved (mirrors main.py). Remove with the module once its flag
    # reads `done` and the DM has landed.
    schedule_catalog_follow_retro()
except Exception as e:
    # .exception() keeps the traceback — the old bare print dropped it, which
    # is what left the stale-connection startup failure undiagnosable.
    logger.exception("Startup task failed: %s", e)

# Import the FastAPI ASGI app
from app.main import app as asgi_app  # noqa: E402

# Wrap ASGI → WSGI using a2wsgi (pip install a2wsgi)
from a2wsgi import ASGIMiddleware  # noqa: E402

import mimetypes

# Locate frontend's dist folder
possible_dirs = [
    os.path.abspath(os.path.join(BASE_DIR, "..", "frontend", "dist")),
    os.path.abspath(os.path.join(BASE_DIR, "frontend", "dist")),
    os.path.abspath(os.path.join(BASE_DIR, "dist")),
    os.path.abspath(os.path.join(BASE_DIR, "..", "dist")),
]
STATIC_DIR = None
for d in possible_dirs:
    if os.path.isdir(d):
        STATIC_DIR = d
        break

print(f"WSGI Static Directory resolved to: {STATIC_DIR}", flush=True)

def cache_control_for(filepath):
    """index.html must never be cached: it references content-hashed asset names
    that change every deploy, so a stale copy 404s when a lazy page chunk loads.
    Assets under /assets are content-hashed and immutable — cache them for a year."""
    name = os.path.basename(filepath)
    if name == 'index.html':
        return 'no-store, must-revalidate'
    if '/assets/' in filepath.replace(os.sep, '/'):
        return 'public, max-age=31536000, immutable'
    return None

def serve_file(filepath, start_response):
    try:
        content_type, _ = mimetypes.guess_type(filepath)
        if not content_type:
            content_type = 'application/octet-stream'

        with open(filepath, 'rb') as f:
            content = f.read()

        headers = [
            ('Content-Type', content_type),
            ('Content-Length', str(len(content))),
        ]
        cc = cache_control_for(filepath)
        if cc:
            headers.append(('Cache-Control', cc))
        start_response('200 OK', headers)
        return [content]
    except Exception as e:
        status = '500 Internal Server Error'
        headers = [('Content-Type', 'text/plain')]
        start_response(status, headers)
        return [f"Error serving file: {str(e)}".encode('utf-8')]

def static_middleware(wsgi_app):
    def wrapper(environ, start_response):
        if not STATIC_DIR:
            return wsgi_app(environ, start_response)
            
        path = environ.get('PATH_INFO', '')
        method = environ.get('REQUEST_METHOD', 'GET')
        
        # Only handle GET and HEAD requests for static assets / frontend pages
        if method not in ('GET', 'HEAD'):
            return wsgi_app(environ, start_response)
            
        # API, Admin, Bot, and Health endpoints go directly to FastAPI backend
        api_prefixes = ('/api/', '/admin/', '/bot/', '/health')
        if any(path.startswith(prefix) for prefix in api_prefixes):
            return wsgi_app(environ, start_response)
            
        clean_path = path.lstrip('/')
        
        # 1. Root route / -> serve index.html
        if not clean_path:
            index_path = os.path.join(STATIC_DIR, 'index.html')
            if os.path.isfile(index_path):
                return serve_file(index_path, start_response)
        
        # 2. Specific file requested -> serve it if it exists inside STATIC_DIR
        file_path = os.path.abspath(os.path.join(STATIC_DIR, clean_path))
        if file_path.startswith(STATIC_DIR) and os.path.isfile(file_path):
            if method == 'HEAD':
                try:
                    content_type, _ = mimetypes.guess_type(file_path)
                    if not content_type:
                        content_type = 'application/octet-stream'
                    size = os.path.getsize(file_path)
                    headers = [
                        ('Content-Type', content_type),
                        ('Content-Length', str(size)),
                    ]
                    cc = cache_control_for(file_path)
                    if cc:
                        headers.append(('Cache-Control', cc))
                    start_response('200 OK', headers)
                    return [b'']
                except Exception:
                    pass
            return serve_file(file_path, start_response)
            
        # 3. Non-API routes without file extensions -> SPA fallback to index.html
        if '.' not in clean_path.split('/')[-1]:
            index_path = os.path.join(STATIC_DIR, 'index.html')
            if os.path.isfile(index_path):
                return serve_file(index_path, start_response)
                
        return wsgi_app(environ, start_response)
    return wrapper

# `application` is the name Passenger looks for by convention
application = static_middleware(ASGIMiddleware(asgi_app))
