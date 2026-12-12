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

const BUILD = "2026-12-12T11:22:43.757Z";
const PRECACHE = ["/","/assets/AdminPage-C7iPm5IU.js","/assets/AdminTabs-kq7ibEc-.js","/assets/AiKeys-jNVtEA_9.js","/assets/AnalysisBoard-De2zDRHC.js","/assets/ApiAccess-DCJKxIV-.js","/assets/AppLauncher-YbeLwj5V.js","/assets/Arc-C9Kbkaqa.js","/assets/Assessment-CHX13_0V.js","/assets/AssessmentGrade-BJ9ZJOku.js","/assets/AssessmentList-Y-9ke5Pm.js","/assets/Assistant-asP_utKQ.js","/assets/AttendanceCleanup-C3FgouQ-.js","/assets/AttendanceUpload-Cdd1ScOd.js","/assets/AuditTable-jLHwyVMB.js","/assets/Audits-BKf1FXzD.js","/assets/BolimsModal-BfNE6om3.js","/assets/Brak-eUTNAnI4.js","/assets/BrigadirProfile-BMhYABUj.js","/assets/BrigadirsKpi-6dh0Iqnx.js","/assets/Broadcast-CC6Ff3Xw.js","/assets/BroadcastReceivers-BCr4-H7I.js","/assets/BroadcastRecord-DLIPFarI.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-Cmpu-2Pz.js","/assets/CategoryLegendModal-C1269SbL.js","/assets/CellConcerns-wI5ToXJu.js","/assets/CellDetails-CSsjmraR.js","/assets/CellFormModal-COvtSaa_.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DcGXu8pb.js","/assets/Cells-BK-9EVJl.js","/assets/ColumnFilter-C7GGP4mt.js","/assets/ColumnsPicker-CcfzEAq-.js","/assets/CommentsModal-B5VlgY9z.js","/assets/ComparisonTable-CmFjPWTN.js","/assets/Concerns-D-XoObAh.js","/assets/ConcernsPieces-BhD2uMOC.js","/assets/ContainerBolims-BFESP4ET.js","/assets/ContainerFlow-CqR7_rzk.js","/assets/ContainerTotalsCard-NIZm-JsB.js","/assets/Containers-SDup5ccT.js","/assets/CountStepper-Db3HRPkV.js","/assets/Daily-CzAte_mR.js","/assets/DataSources-CV7kp2To.js","/assets/DataTable-CK4imP0x.js","/assets/DateRangePicker-DpBfAAYK.js","/assets/DayReportView-DpIdYt0t.js","/assets/DayStepper-5mVmgOl1.js","/assets/DayStrip-DuXw9qY0.js","/assets/DbBackup-R5f3QIQJ.js","/assets/Defects-hRu03miP.js","/assets/DemoWorld-C66YUTdZ.js","/assets/DifferenceBreakdown-e7b2AjsA.js","/assets/DocAudit-B3byDdC4.js","/assets/DoneNoteModal-BA6BP7F1.js","/assets/Downtime-CXZNz1Hr.js","/assets/Education-D2uhSgGy.js","/assets/EducationGuide-DYtW_Bhd.js","/assets/EducationLesson-Tgw09HXl.js","/assets/EmptyState-DZlOmSkP.js","/assets/Equipment-CYSOOS_m.js","/assets/EquipmentClean-CE42ApAH.js","/assets/Exam-Cl_cibiG.js","/assets/ExamAdmin-F9Q_UFvg.js","/assets/Factories-lKzeadGp.js","/assets/FactorySelect-PZYZhtdo.js","/assets/Gamification-Bc8X66LH.js","/assets/GroupBadge-CXZfjRxW.js","/assets/HeatmapChart-BQ0JgErY.js","/assets/HourlyContainers-HM_EAkHH.js","/assets/HubSettings-CCeHBK4g.js","/assets/HubTaskDetail-DqmauIlt.js","/assets/HubTasks-BjWiklQ5.js","/assets/IdleCell-B9eHzGY4.js","/assets/IdleOwners-SjxkL2C_.js","/assets/IdleSolutions-Bl1o11p8.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-ZSeaRNKF.js","/assets/Kelish-DjttFn7E.js","/assets/Kitchen-CEhqqSPv.js","/assets/KpiBits-BNbtjV1G.js","/assets/KpiDeltaCard-CjhiO4gG.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-D1lRNgE7.js","/assets/Layout-BDECO08q.js","/assets/LeaderAppeal-B2BjKRah.js","/assets/LeaderDailyTasks-3T_SLggY.js","/assets/LeaderDayReport-iiwuyA3b.js","/assets/LeaderNotCounting-sMVultud.js","/assets/LeaderTasksAdmin-Dkfv-vDc.js","/assets/LeaderUnitReport-B0bvyVnx.js","/assets/Leaderboard-BHfrR0Op.js","/assets/Leaders-BewrhM95.js","/assets/LeadersKpi-r-RuRcza.js","/assets/Lightbox-BqM6MwIi.js","/assets/LiveOverview-B1Gdis93.js","/assets/Login-Doq7gJon.js","/assets/Logs-BxnL3OMX.js","/assets/LostWorkers-D8IQhn6N.js","/assets/Meter-s-hAxs9L.js","/assets/NotFound-Cg9HGIXw.js","/assets/Notifications-hIR4_gai.js","/assets/NotionTasks-BsKnuvLL.js","/assets/NotionTrackerSettings-B9i_zQqs.js","/assets/Ontime-CLoO58FZ.js","/assets/OrgChart-lY8ICnvG.js","/assets/Ovens-BcSZ9pKl.js","/assets/OvensSettings-u_LRfl2Q.js","/assets/Overview-BQfW0fZC.js","/assets/OwnerChip-CWQWk5ZG.js","/assets/Pagination-FYUWiKXm.js","/assets/People-PdqsHfJS.js","/assets/PerenaladkaFactTable-q5OJpT8L.js","/assets/Permissions-DObQBYCq.js","/assets/PersonCard-DA5xGqA-.js","/assets/PersonTile-DAffKrqT.js","/assets/PlanFulfillment-Bee86162.js","/assets/Production-vpQP7hNN.js","/assets/ProductionUpload-IAnVHac0.js","/assets/Profile-CmnRhKCG.js","/assets/ProfileAvatar-COL3uYDm.js","/assets/ProfilesManagement-DRFV_gAk.js","/assets/ProofCamera-CDANvvT6.js","/assets/ProofPhoto-n27UlnwY.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-SN1_kb74.js","/assets/RawRows-CufxrZsi.js","/assets/Reports-UVm4pNDi.js","/assets/RequestStateChip-K8TuFfYg.js","/assets/RichTextEditor-DVDfxnmC.js","/assets/SaveState-D8BIQovW.js","/assets/SdPanelSettings-CZ1ItvAj.js","/assets/SearchInput-B-XGFTd_.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-CUwEkZWd.js","/assets/ShiftDaily-yQp_t0W2.js","/assets/ShiftTimes-D5zxSFSa.js","/assets/SkuDetails-SB6QhpXo.js","/assets/SkuHistory-BuHC5ZsB.js","/assets/Skus-Cw_HNrZF.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-kU-1x_Oh.js","/assets/Staff-BsP65DlD.js","/assets/StaffListAtCheck-D0XDIzc4.js","/assets/StatusBadge-BVlqVQpT.js","/assets/StatusBandsModal-o5s6uPRb.js","/assets/TargetGoal-DZicAEqM.js","/assets/Targets-D9ezaSzV.js","/assets/TaskerResults-CJlYhhFA.js","/assets/TaskerSettings-CgF2PZEo.js","/assets/Tasks-28AEoY9t.js","/assets/TechAnalytics-DZWjFhFF.js","/assets/TechArchive-Bf36EDHz.js","/assets/TechCells-Br3Nq4Zv.js","/assets/TechEntry-towtKvui.js","/assets/TechJournal-CEOgxOMt.js","/assets/TechProblems-BPDeWXKp.js","/assets/TechReport-D8Skq0rX.js","/assets/TechStandards-C0CwV3ux.js","/assets/TgProfile-ByhLNlZ5.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-BorMJTgI.js","/assets/TrelloAnalytics-Bfufia08.js","/assets/TrelloSettings-_Xp_0wz1.js","/assets/TrendChart-CNn-y7Ld.js","/assets/TripleSpeedometer-C6ek-UqP.js","/assets/Trudoyomkost-D5smTeVL.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-BMST3-FU.js","/assets/UsersManagement-BlCrgRKe.js","/assets/VerifixPage-hz00NOtK.js","/assets/VerifixParity-BbNa0QG7.js","/assets/VfxApiMap-DNDa5_aU.js","/assets/VfxDictionaries-A2GzqVTU.js","/assets/VfxEmployees-BUu8MjRS.js","/assets/VfxHrMoves-B_siKQTV.js","/assets/VfxJobs-CPa15Cge.js","/assets/VfxPhoto-C4E0qKve.js","/assets/VfxShifts-Bcn5jKcH.js","/assets/VfxState-DgXtA06K.js","/assets/VfxTimebooks-CaJ_0a20.js","/assets/VfxTimesheet-D91VQzf9.js","/assets/WatchProgress-BWv75AMa.js","/assets/WebLogin-iyJ3bLyU.js","/assets/WeightsEditor-Dwi9asS4.js","/assets/WorkersAttendance-27PLjfm3.js","/assets/WorkersComposition--zQZkiva.js","/assets/WorkersMovements-CubQg4yh.js","/assets/WorkersPage-BigVFHCD.js","/assets/Zagruzka-C4sVmTtf.js","/assets/ZagruzkaCell-DlVfnLHo.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-C9x1I92Z.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-4smkVC6p.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DZb39iVU.js","/assets/broadcastTree-fqsiKkkS.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Bq3Cg8dQ.js","/assets/cellMoveRefusal-OyFFIzwe.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Ce4lZK3o.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Bd-AcV0Y.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-o7F5ZXP8.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DZQVUMhm.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-CR7e5fPu.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CsYT5KVS.css","/assets/index-RHUXx18a.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-mNpVxTj3.js","/assets/kundalik-kaizen-D1dT_-ju.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-GmTyd9Vo.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-BOxJVAoj.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-lpaPdrnC.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CMM8Rl5C.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-riMOQ3za.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-VqNVl14p.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BxjXtI4h.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-74BW1zd6.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BxP6-I6J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CDLVfflb.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BBMMiX-M.js","/assets/useMutation-DLbU3AE1.js","/assets/useOpenParam-D533LJ5I.js","/assets/useStatusBands-Cwu0Mud0.js","/assets/useUrlScope-B12lJ7Qk.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-B-5mmEkC.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-DtMCbWFw.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-ZJkq-B3W.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CiRFulAY.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-6KP0aB4O.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
