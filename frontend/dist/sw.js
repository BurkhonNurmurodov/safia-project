/*
 * Safia service worker — the SOURCE. The build writes dist/sw.js from it
 * (emitServiceWorker in vite.config.js) with the two placeholders below filled
 * in: the build stamp, and the same-origin paths to precache. It is registered
 * by utils/pwa.js in a BROWSER only — never inside Telegram (see bootPwa) —
 * and served no-store by serve_spa in backend/app/main.py.
 *
 * What it does, in the order the fetch handler decides:
 *   - non-GET and cross-origin requests are not touched at all (a font
 *     re-fetched from in here would be refused by the worker's own CSP
 *     connect-src, which is same-origin);
 *   - /api, /bot, /health, /docs, the backend's /admin routes, /build.json and
 *     /sw.js are never cached and never answered from cache;
 *   - a navigation to an SPA route is NETWORK FIRST with a timeout, then the
 *     cached shell — for offline, a slow origin AND an origin 5xx (nginx during
 *     the backend restart every deploy performs); a 4xx is never masked — then
 *     a plain offline page. So a reload still fetches the deployed index.html
 *     and UpdatePrompt's «reload» keeps its meaning;
 *   - a navigation whose path names a FILE (an export opened in a new tab) is
 *     left to the browser: the shell fallback must never answer a slow .xlsx;
 *   - /assets/* is CACHE FIRST — content-hashed and served immutable, so a
 *     cached copy can never be the wrong one;
 *   - everything else same-origin (icons, the manifest, the Telegram SDK copy)
 *     is network first with the cache as the fallback.
 *
 * ONE cache per build, named by the stamp: activating a new build's worker
 * drops every other build's cache, and skipWaiting + clients.claim make that
 * immediate. A tab still on the old build then 404s on its next lazy chunk
 * and lazyWithReload reloads it — exactly what happens today without a worker.
 */

const BUILD = "2026-12-11T06:22:49.966Z";
const PRECACHE = ["/","/assets/AdminPage-DmzS4CPP.js","/assets/AdminTabs-BmY-bFR-.js","/assets/AiKeys-9zBihFV-.js","/assets/AnalysisBoard-CxIbLreT.js","/assets/ApiAccess-B0lKfq4z.js","/assets/AppLauncher-Bi4LymqE.js","/assets/Arc-CeVE54Wb.js","/assets/Assessment-CXXzG7ez.js","/assets/AssessmentGrade-6qlCkpLK.js","/assets/AssessmentList-BjQjjJVp.js","/assets/Assistant-CSWqNWvf.js","/assets/AttendanceCleanup-Bh0glQ2j.js","/assets/AttendanceUpload-FDfeUZx_.js","/assets/AuditTable-j4eWVCqZ.js","/assets/Audits-BRbj7w-Y.js","/assets/BolimsModal-e3egqFqy.js","/assets/Brak-CuuBBm7v.js","/assets/BrigadirProfile-Cdl4fE38.js","/assets/BrigadirsKpi-C2ZFU3AF.js","/assets/Broadcast-CZkci5XM.js","/assets/BroadcastReceivers-tsJDgMY5.js","/assets/BroadcastRecord-DjSo9Ns5.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-Dtt36b4i.js","/assets/CategoryLegendModal-C6F9qCr9.js","/assets/CellConcerns-9UmhPTbL.js","/assets/CellDetails-CXz83mgX.js","/assets/CellFormModal-CxVE_68A.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DNCl0zZ6.js","/assets/Cells-D29hWiQe.js","/assets/ColumnFilter-DQz2CNQ3.js","/assets/ColumnsPicker-Upy4Ed8E.js","/assets/CommentsModal-BTN2w5El.js","/assets/ComparisonTable-D_3MI0JB.js","/assets/Concerns-CA0Z9OwN.js","/assets/ConcernsPieces-WqD5hktQ.js","/assets/ContainerBolims-C-6PxHrs.js","/assets/ContainerFlow-CD9P3jPH.js","/assets/ContainerTotalsCard-QVP6_ZN2.js","/assets/Containers-CUWIOCqj.js","/assets/CountStepper-JfDlvz0f.js","/assets/Daily-21RXwyG_.js","/assets/DataSources-BBcVy6Nu.js","/assets/DataTable-D0CGq4gr.js","/assets/DateRangePicker-BYO169CZ.js","/assets/DayReportView-B0pl2vPh.js","/assets/DayStepper-Bv-LrgQT.js","/assets/DayStrip-B2ewDGO5.js","/assets/DbBackup-C3TBbGgm.js","/assets/Defects-xAOGR982.js","/assets/DemoWorld--cR2hEgJ.js","/assets/DifferenceBreakdown-C0hIHW7F.js","/assets/DocAudit-6HpPu8oO.js","/assets/DoneNoteModal-CAw9DfIZ.js","/assets/Downtime-_ZJRb7s5.js","/assets/Education-Cloa3Os-.js","/assets/EducationGuide-BIIjeFI5.js","/assets/EducationLesson-VL4KvC1h.js","/assets/EmptyState-DTsKn89k.js","/assets/Equipment-B_8Y-Rlc.js","/assets/EquipmentClean-DfEFih38.js","/assets/Exam-DuqauEVI.js","/assets/ExamAdmin-DPudQX1K.js","/assets/Factories-TacN7dkm.js","/assets/FactorySelect-CKwnMpXG.js","/assets/Gamification-BmTdk4Kc.js","/assets/GroupBadge-BnmODXn6.js","/assets/HeatmapChart-DjBfYMgQ.js","/assets/HourlyContainers-CcZAaaPQ.js","/assets/HubSettings-DeqyP4nA.js","/assets/HubTaskDetail-y_XwxDOz.js","/assets/HubTasks-DnD6ecj4.js","/assets/IdleCell-Ce3Pu5Ek.js","/assets/IdleOwners-BMTH9bis.js","/assets/IdleSolutions-Cwld-BGm.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Duy2ZSiv.js","/assets/Kelish-XiXskwwr.js","/assets/Kitchen-DLew2axe.js","/assets/KpiBits-D6rwcTrd.js","/assets/KpiDeltaCard-0dvycN3E.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-D6L1opMW.js","/assets/Layout-JKKm_PHZ.js","/assets/LeaderAppeal-DZCEhs72.js","/assets/LeaderDailyTasks-CGQEp3SX.js","/assets/LeaderDayReport-Bt1qe-JV.js","/assets/LeaderNotCounting-D5ljPKpi.js","/assets/LeaderTasksAdmin-DyqAk7Lm.js","/assets/LeaderUnitReport-BPb37UaC.js","/assets/Leaderboard-BqUTBxQ2.js","/assets/Leaders-_BQ791wx.js","/assets/LeadersKpi-5BGQxJRw.js","/assets/Lightbox-PnxIQAJQ.js","/assets/LiveOverview-BpSzDuHw.js","/assets/Login-B0yYybUH.js","/assets/Logs-D1MzQGkT.js","/assets/LostWorkers-DU9TcIBD.js","/assets/Meter-BBW184Bq.js","/assets/NotFound-D14CKnGD.js","/assets/Notifications-0dzwbLrD.js","/assets/NotionTasks-C5nvmTqu.js","/assets/NotionTrackerSettings-BGOvmfMD.js","/assets/Ontime-BtXMwWxy.js","/assets/OrgChart-Ca6digOq.js","/assets/Ovens-CJkGdmO4.js","/assets/OvensSettings-BFl4GHnE.js","/assets/Overview-CBriJHUo.js","/assets/OwnerChip-Bfdss94P.js","/assets/Pagination-CFZoLmRZ.js","/assets/People-mMDa5Cti.js","/assets/PerenaladkaFactTable-CAzEKkE0.js","/assets/Permissions-DzIWyiVg.js","/assets/PersonCard-CpvHuJGY.js","/assets/PersonTile-CBBVsF19.js","/assets/PlanFulfillment-DUed0Pre.js","/assets/Production-D4-ca1eB.js","/assets/ProductionUpload-CR7BcR6J.js","/assets/Profile-D3ckfgw8.js","/assets/ProfileAvatar-BPuSVJGI.js","/assets/ProfilesManagement-DIrVvCxS.js","/assets/ProofCamera-8vD9tNO4.js","/assets/ProofPhoto-D-cZnnXN.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-PvqHgBxa.js","/assets/RawRows-DtAwLbgN.js","/assets/Reports-aFWjcrbm.js","/assets/RequestStateChip-87af9NLG.js","/assets/RichTextEditor-ra3JBlqO.js","/assets/SaveState-B5Ii-Qn9.js","/assets/SdPanelSettings--BNLpvIC.js","/assets/SearchInput-mW-CTUH4.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DVd_r4My.js","/assets/ShiftDaily-Tep_co-D.js","/assets/ShiftTimes-ByPGO2DG.js","/assets/SkuDetails-DpSAS1J2.js","/assets/SkuHistory-Dc8ftbse.js","/assets/Skus-CZ0g3-42.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DgI0Ogo5.js","/assets/Staff-DN_X36Zu.js","/assets/StaffListAtCheck-8CeSwVjo.js","/assets/StatusBadge-SdxKwSYM.js","/assets/StatusBandsModal-6pKtcY7I.js","/assets/TargetGoal-BvGu_qjq.js","/assets/Targets-G7OHhBhA.js","/assets/TaskerResults-CcE8Jg6Y.js","/assets/TaskerSettings-BbsuQMw5.js","/assets/Tasks-BmWu6kgG.js","/assets/TechAnalytics-D2NMBojv.js","/assets/TechArchive-Dp9djiiy.js","/assets/TechCells-BpXRbB9N.js","/assets/TechEntry-CeZfjO-l.js","/assets/TechJournal-D6Idjkm4.js","/assets/TechProblems-B4VCE98i.js","/assets/TechReport-DN0B-Hr3.js","/assets/TechStandards-BTqtC0hE.js","/assets/TgProfile-ulmXXako.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-Cs0OvEkG.js","/assets/TrelloAnalytics-bCZzxXzh.js","/assets/TrelloSettings-BsF3sb_Z.js","/assets/TrendChart-DatbFNs_.js","/assets/TripleSpeedometer-C_j_KzbL.js","/assets/Trudoyomkost-C7yG1pCe.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-B2Fw-01h.js","/assets/UsersManagement-CKvBFGFF.js","/assets/VerifixPage-Dg9EUwmT.js","/assets/VerifixParity-Dh-SQb-e.js","/assets/VfxApiMap-CwdNv03N.js","/assets/VfxDictionaries-DYHWFu-x.js","/assets/VfxEmployees-DqwL0iGL.js","/assets/VfxHrMoves-e-ZsqboN.js","/assets/VfxJobs-BlzGLF4V.js","/assets/VfxPhoto-DMh78cKf.js","/assets/VfxShifts-C95n1mS6.js","/assets/VfxState-cHitwnDy.js","/assets/VfxTimebooks-o2rMVHp3.js","/assets/VfxTimesheet-C1awOFhS.js","/assets/WatchProgress-DKH5tSi_.js","/assets/WebLogin-BxbY-VWk.js","/assets/WeightsEditor-PJMpzmt8.js","/assets/WorkersAttendance-BpX8nKfT.js","/assets/WorkersComposition-CODeZlSw.js","/assets/WorkersMovements-nWKsy8er.js","/assets/WorkersPage-BNVZUYtc.js","/assets/Zagruzka-C0iLm3sr.js","/assets/ZagruzkaCell-B65rK4FZ.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-B3jzJ_vy.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-C1iUxP9t.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D-vyvMQA.js","/assets/broadcastTree-BJ6vLUpK.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-XrJYKryL.js","/assets/cellMoveRefusal-BTig5KHm.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-yYTsOZmk.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-B-h6GsGa.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-CaREyKyK.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DN_cBrN7.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-CsroIMhL.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-Cay1KJox.js","/assets/index-CsYT5KVS.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BrFZGVAY.js","/assets/kundalik-kaizen-qNXGad8n.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-COd4SPy9.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-BnWJ29UV.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BfQF_c0N.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Cb4CtF7c.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-CUbxZCby.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-FhNecTlT.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Cu-usp9Q.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Bh-FGraf.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DS5OSHzv.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CfVQrRXC.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-V7wjhtRg.js","/assets/useMutation-C_GawN4p.js","/assets/useOpenParam-C1KFNJbZ.js","/assets/useStatusBands-CPYl8LaG.js","/assets/useUrlScope-CAu-4AIR.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DXdzJPbV.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-Dh6HtPD9.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-Bew29cNf.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BUE_HcL_.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-DtuyhQ5Y.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
const CACHE = "safia-" + BUILD;
const SHELL = "/";
const NAV_TIMEOUT_MS = 5000;

// Backend prefixes: never cached, never served from cache, never given the shell.
const NEVER_CACHE = ["/api/", "/bot/", "/health", "/docs", "/redoc", "/openapi.json"];
// The SPA's own /admin paths. Every other /admin/* is a backend route.
const SPA_ADMIN = new Set(["/admin", "/admin/", "/admin/upload", "/admin/upload/"]);

function passThrough(path) {
  if (NEVER_CACHE.some((p) => path.startsWith(p))) return true;
  if (path.startsWith("/admin") && !SPA_ADMIN.has(path)) return true;
  return path === "/build.json" || path === "/sw.js";
}

function namesFile(path) {
  return path.slice(path.lastIndexOf("/") + 1).includes(".");
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Never atomic: a file that is missing must not keep the whole build out of
    // the cache. Eight at a time, not two hundred at once — a phone on a slow
    // link should not have every chunk of the app competing with the page it
    // is showing. An unchanged hashed asset comes out of the browser's own HTTP
    // cache (served immutable) — but chunk hashes cascade with the import
    // graph, so most deploys rename most chunks and re-download most of the
    // graph; CLAUDE.md records that cost as accepted and names the knob.
    const BATCH = 8;
    for (let i = 0; i < PRECACHE.length; i += BATCH) {
      await Promise.allSettled(PRECACHE.slice(i, i + BATCH).map((path) => cache.add(path)));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names.filter((n) => n.startsWith("safia-") && n !== CACHE).map((n) => caches.delete(n)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;

  if (req.mode === "navigate") {
    if (!passThrough(path) && !namesFile(path) && !path.startsWith("/assets/")) {
      event.respondWith(shell(req));
    }
    return;
  }
  if (passThrough(path)) return;
  event.respondWith(path.startsWith("/assets/") ? cacheFirst(req) : networkFirst(req));
});

// Every cache lookup ignores Vary. The server's CORS layer stamps
// `Vary: Origin` on assets, and the Cache API honours it by default: a module
// script request carries an Origin header where a plain fetch() of the same URL
// does not, so the entry chunk fetch() found was a MISS for the module loader,
// and an offline start died on it (found in local testing, 2026-09-18). Assets
// are content-hashed — identical for every origin — so Vary says nothing here.
const MATCH = { ignoreVary: true };

// The Cache API can refuse — storage evicted or "in a broken state" mid-session,
// a quota error while the origin's data is being cleared, a private window that
// registered the worker earlier. A refusal inside respondWith() is a FAILED
// request for a server that is perfectly reachable, so every cache call on the
// fetch path goes through these three, and a failing cache degrades to plain
// network — never to an error page or a dead module.
async function safeOpen() {
  try {
    return await caches.open(CACHE);
  } catch {
    return null;
  }
}
async function safeMatch(key) {
  try {
    return (await caches.match(key, MATCH)) || null;
  } catch {
    return null;
  }
}
function safePut(cache, key, res) {
  if (!cache) return;
  try {
    cache.put(key, res.clone()).catch(() => {});
  } catch {
    /* body already used, or storage refused */
  }
}
// Only a body of the kind the URL names is stored: serve_spa answers ANY
// unknown same-origin path with index.html/200, so without this a renamed
// icon or a stale <img src> would park the shell under a static's URL. The
// shell itself is stored by shell(), under SHELL and nowhere else.
function storable(res) {
  return res.status === 200 && !(res.headers.get("content-type") || "").includes("text/html");
}

async function shell(req) {
  const cache = await safeOpen();
  const fresh = fetch(req).then((res) => {
    if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) {
      safePut(cache, SHELL, res);
    }
    return res;
  });
  fresh.catch(() => {}); // a failure after the cached shell already went out is not an error
  const late = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS, null));
  let res = null;
  try {
    res = await Promise.race([fresh, late]);
  } catch {
    // offline — fall through to the cached shell
  }
  // A 5xx is the origin saying it is not there right now — nginx during the
  // backend restart every deploy performs, a Cloudflare 52x — and that is the
  // one moment the cached shell exists for: the app then shows its own
  // offline/error state instead of the proxy's page. A 4xx is never masked.
  if (res && res.status < 500) return res;
  const cached = await safeMatch(SHELL);
  if (cached) return cached;
  if (res) return res;
  try {
    return await fresh;
  } catch {
    return offlinePage();
  }
}

async function cacheFirst(req) {
  const hit = await safeMatch(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (storable(res)) safePut(await safeOpen(), req, res);
  return res;
}

async function networkFirst(req) {
  let res;
  try {
    res = await fetch(req);
  } catch (err) {
    const hit = await safeMatch(req);
    if (hit) return hit;
    throw err;
  }
  if (storable(res)) safePut(await safeOpen(), req, res);
  return res;
}

// Shown only when the app has never been cached on this device and there is no
// network — a cold first open offline. Three languages on one line each; the
// full four-language boot copy lives in index.html, which is what this is
// standing in for.
function offlinePage() {
  const html =
    '<!doctype html><html lang="uz"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Safia</title>' +
    "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;" +
    "background:#0f1117;color:#f3f4f6;font-family:system-ui,sans-serif;text-align:center;padding:24px}" +
    "h1{font-size:18px;margin:0 0 8px}p{margin:0;color:#9ca3af;font-size:14px;line-height:1.5}</style></head>" +
    "<body><div><h1>Internet aloqasi yo‘q</h1><p>Aloqa tiklangach sahifani yangilang.<br>" +
    "Нет подключения — обновите страницу, когда связь появится.<br>" +
    "No connection — reload once you are back online.</p></div></body></html>";
  return new Response(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
