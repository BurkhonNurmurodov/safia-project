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

const BUILD = "2026-12-16T13:12:42.475Z";
const PRECACHE = ["/","/assets/AdminPage-C9bGUTXk.js","/assets/AdminTabs-D0fR_ioM.js","/assets/AiKeys-DUAabA7_.js","/assets/AnalysisBoard-jt6rw6fW.js","/assets/ApiAccess-D3ogMc9p.js","/assets/AppLauncher-DlzNcvNo.js","/assets/Arc-C4i3XgUJ.js","/assets/Assessment-Cr4k0WUx.js","/assets/AssessmentGrade-CT3Ac-v2.js","/assets/AssessmentList-BhF3Coq2.js","/assets/Assistant-C4rOVug0.js","/assets/AttendanceCleanup-IqPfBrwY.js","/assets/AttendanceUpload-CNxd_qth.js","/assets/AuditTable-Djhk2tIS.js","/assets/Audits-C2bghr7F.js","/assets/BolimsModal-BL3jUWvq.js","/assets/Brak-BeOb3Dms.js","/assets/BrigadirProfile-BjyjTJH3.js","/assets/BrigadirsKpi-Cm4BJ8-d.js","/assets/Broadcast-BXXcG3iX.js","/assets/BroadcastReceivers-D6LkNMGl.js","/assets/BroadcastRecord-Cf3ywK5A.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-Xo5Nuwx2.js","/assets/CategoryLegendModal-D9jD7r7d.js","/assets/CellConcerns-DdqGZkXu.js","/assets/CellDetails-7PQciFva.js","/assets/CellFormModal-CF42z22b.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-C7c_3xtX.js","/assets/Cells-CawUFhWi.js","/assets/ColumnFilter-DhdCIMSq.js","/assets/ColumnsPicker-BZWnqUK5.js","/assets/CommentsModal-DtTKG9Gk.js","/assets/ComparisonTable-xT27eFDV.js","/assets/Concerns-lN2PllxC.js","/assets/ConcernsPieces-BzdA-fbZ.js","/assets/ContainerBolims-D4UeLA19.js","/assets/ContainerFlow-C5qbdFwk.js","/assets/ContainerTotalsCard-C9lcpU8G.js","/assets/Containers-C8DAE8A-.js","/assets/CountStepper-BipVWH8Q.js","/assets/Daily-Dd0r_f0Y.js","/assets/DataSources-srr4vOH-.js","/assets/DataTable-C0t1v3y0.js","/assets/DateRangePicker-CfSQkr2W.js","/assets/DayReportView-AT8GW0yt.js","/assets/DayStepper-r8LCHMJj.js","/assets/DayStrip-DY4Guahj.js","/assets/DbBackup-BQGbZTJz.js","/assets/Defects-BdJoJw_J.js","/assets/DemoWorld-DgpQDg_d.js","/assets/DifferenceBreakdown-C7gTsOfd.js","/assets/DocAudit-COTi2_s7.js","/assets/DoneNoteModal-DDo07OLe.js","/assets/Downtime-CibEqTtE.js","/assets/Education-BuzWiV8x.js","/assets/EducationGuide-DAmMcV1s.js","/assets/EducationLesson-DLxjgxqu.js","/assets/EmptyState-BtHvFNic.js","/assets/Equipment-BL4O1-Lh.js","/assets/EquipmentClean-DWjIx-kg.js","/assets/Exam-BZG5M6Fx.js","/assets/ExamAdmin-CfLbAvi5.js","/assets/Factories-DxNggAOB.js","/assets/FactorySelect-BcE7r6MV.js","/assets/Gamification-zWB6Ljgh.js","/assets/GroupBadge-35q_sgZC.js","/assets/HeatmapChart-CsMtttwv.js","/assets/HourlyContainers-CtjfXBmw.js","/assets/HubSettings-DPEKX9pm.js","/assets/HubTaskDetail-Dxx_3Anw.js","/assets/HubTasks-Bz9grwZx.js","/assets/IdleCell-BgXkBpD1.js","/assets/IdleOwners-JqAxlPHy.js","/assets/IdleSolutions-4vdWSNd9.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-C0pZNNdG.js","/assets/Kelish-DPHKMo95.js","/assets/Kitchen-B_zi0gki.js","/assets/KpiBits-B61S00CO.js","/assets/KpiDeltaCard-BZ1FEYai.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-nMkFb1L_.js","/assets/Layout-B85DvgRS.js","/assets/LeaderAppeal-B_g_84fK.js","/assets/LeaderDailyTasks-BXYK5oWk.js","/assets/LeaderDayReport-BnsjBfjj.js","/assets/LeaderNotCounting-BM2Q7R7A.js","/assets/LeaderTasksAdmin-B4_M-46P.js","/assets/LeaderUnitReport-D6LiJznm.js","/assets/Leaderboard-Cslz9kQ1.js","/assets/Leaders-CIfuCowF.js","/assets/LeadersKpi-B5zJAWKs.js","/assets/Lightbox-D27YMVmh.js","/assets/LiveOverview-CWpmja0C.js","/assets/Login-D2T1tsBe.js","/assets/Logs-BciRJW1Y.js","/assets/LostWorkers-DJf_ynzC.js","/assets/Meter-MWaD0uD-.js","/assets/NotFound-BQmGMexp.js","/assets/Notifications-ChBCoAYS.js","/assets/NotionTasks-B-ACy9xp.js","/assets/NotionTrackerSettings-DjgnpOlR.js","/assets/Ontime-CpFt7yE4.js","/assets/OrgChart-CfUXtaQl.js","/assets/Ovens-DQ5HaFOH.js","/assets/OvensSettings-430hfkmW.js","/assets/Overview-DatnMC5F.js","/assets/OwnerChip-lZmyGwq5.js","/assets/Pagination-Bg5inP5u.js","/assets/People-BD6EEScy.js","/assets/PerenaladkaFactTable-Dx9T7VAb.js","/assets/Permissions-cjr4AlZJ.js","/assets/PersonCard-3bMn9vC3.js","/assets/PersonTile-oP3odF1V.js","/assets/PlanFulfillment-C_1IQtLD.js","/assets/Production-Dk13OgMl.js","/assets/ProductionUpload-C_E0M2Gx.js","/assets/Profile-D07FKG8R.js","/assets/ProfileAvatar-Dy4wOQsN.js","/assets/ProfilesManagement-B8kDnmTk.js","/assets/ProofCamera-BtznuCy-.js","/assets/ProofPhoto-DhEm3rga.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-DvO4Bxsm.js","/assets/RawRows-Bqy2pEXW.js","/assets/Reports-CtBU29VD.js","/assets/RequestStateChip-DYhnn_Wf.js","/assets/RichTextEditor-D8DSQ7kz.js","/assets/RoundTimes-xybKYpGr.js","/assets/SaveState-DsguqsHu.js","/assets/SdPanelSettings-cAbHFjo8.js","/assets/SearchInput-DxUi0L_d.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-wd5McHZl.js","/assets/ShiftDaily-DGpOEV6T.js","/assets/ShiftTimes-CjbtTmfL.js","/assets/SkuDetails--BcAIJ8a.js","/assets/SkuHistory-BVKVjQ6X.js","/assets/Skus-DxfGl337.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DKDbwx3Z.js","/assets/Staff-xpD5C6uy.js","/assets/StaffListAtCheck-BwpD8PJp.js","/assets/StatusBadge-MCKshhEs.js","/assets/StatusBandsModal-CInPCP53.js","/assets/TargetGoal-B0HDgDvo.js","/assets/Targets-DQwW6mcO.js","/assets/TaskerResults-B-dHr8O0.js","/assets/TaskerSettings-G5iocXrz.js","/assets/Tasks-ulxximp5.js","/assets/TechAnalytics-C7vi7rCi.js","/assets/TechArchive-laHvwdX5.js","/assets/TechCells-BWbU9Kn8.js","/assets/TechEntry-BfcrtSeE.js","/assets/TechJournal-c4c2ZgBD.js","/assets/TechProblems-k56iMeHS.js","/assets/TechReport-UlBnkMvu.js","/assets/TechRooms-Dso6ireu.js","/assets/TechStandards-C8C-yAHx.js","/assets/TgProfile-DnljrAmC.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-DKAvDYOu.js","/assets/TrelloAnalytics-D8wGr8cr.js","/assets/TrelloSettings-CdJ5QGV4.js","/assets/TrendChart-BHu6ovo6.js","/assets/TripleSpeedometer-1X6vhEwR.js","/assets/Trudoyomkost-ACJoi6Sg.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-B06tb2JF.js","/assets/UsersManagement-JklOyoa4.js","/assets/VerifixPage-DdsP-gNo.js","/assets/VerifixParity-DQLjVcEE.js","/assets/VfxApiMap-yCed6-LW.js","/assets/VfxDictionaries-CWZB3iVb.js","/assets/VfxEmployees-BFfgGYq8.js","/assets/VfxHrMoves-DWevhZ_k.js","/assets/VfxJobs-DaY6Y6v7.js","/assets/VfxPhoto-nCAzexJ4.js","/assets/VfxShifts-BsaXI2l6.js","/assets/VfxState-DOABhjbM.js","/assets/VfxTimebooks-Cfo-Wfno.js","/assets/VfxTimesheet-BC_xZ8zq.js","/assets/WatchProgress-D6-pf-Yo.js","/assets/WebLogin-Bvqc5AU8.js","/assets/WeightsEditor-BkXEJ-KN.js","/assets/WorkersAttendance-saCOtsdw.js","/assets/WorkersComposition-Bt1C1r51.js","/assets/WorkersMovements-BtloqdkY.js","/assets/WorkersPage-DiXUZzZF.js","/assets/Zagruzka-CZaWr6FB.js","/assets/ZagruzkaCell-GlUmRF7B.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-CocWXRLL.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-xxfdOFYD.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CraT9PsF.js","/assets/broadcastTree-CZvs_583.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-C8t9hn8I.js","/assets/cellMoveRefusal-BO65IRgK.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BGy63M3r.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BqJOB3w1.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Clwh8UTk.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-BsKsoK4h.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-PQ4f0U09.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-QpiTz5jg.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CDMLxQ1d.js","/assets/hubTasksShared-Bt_uDm2j.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CqgKa45I.css","/assets/index-WWoS5aXs.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-ccnTf__t.js","/assets/kundalik-kaizen-CfBkXq_4.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DOeE2YnX.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-HNQyvxy_.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-XhQV59XX.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Cfa9bbHX.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-BdLClKdn.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CCt3ZchJ.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-DBNtd3Ah.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DosD5siO.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-B5TsJVaq.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CiJ04Rwi.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-YrvfBRp-.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-ByiMUixV.js","/assets/useMutation-z_AT7dc9.js","/assets/useOpenParam-CjOcvIQw.js","/assets/useStatusBands-B_Lh3BWq.js","/assets/useUrlScope-DMG_T7mp.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-C-CDMH16.js","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CmCMZ68k.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-BfxIm9kf.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-Dx0x89ns.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CK1O3vqg.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-Dika9GZp.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-BKrmh9na.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CU1AGhZe.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-CnuANJjQ.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
