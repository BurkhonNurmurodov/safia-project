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

const BUILD = "2026-12-14T07:00:35.360Z";
const PRECACHE = ["/","/assets/AdminPage-Dz-aSu8Q.js","/assets/AdminTabs-DiU4AD2A.js","/assets/AiKeys-C8jUT9Xb.js","/assets/AnalysisBoard-Cp8LxyWR.js","/assets/ApiAccess-CumIDc4U.js","/assets/AppLauncher-BoV3tYOE.js","/assets/Arc-aa3kgqN8.js","/assets/Assessment-BU1yLiCX.js","/assets/AssessmentGrade-DPnt1KxX.js","/assets/AssessmentList-5SIdNp7O.js","/assets/Assistant-sl_zWq9d.js","/assets/AttendanceCleanup-DKO5NBM4.js","/assets/AttendanceUpload-DjvkOAGa.js","/assets/AuditTable-CDvb6GfN.js","/assets/Audits-CbEW0Ka9.js","/assets/BolimsModal-Cv25EGiA.js","/assets/Brak-BFwQIETP.js","/assets/BrigadirProfile-OpLmhsic.js","/assets/BrigadirsKpi-BZVFsnjS.js","/assets/Broadcast-pcpjCOgM.js","/assets/BroadcastReceivers-hAS89RDt.js","/assets/BroadcastRecord-CiIi81Wm.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-D2hncjru.js","/assets/CategoryLegendModal-mAud2bdS.js","/assets/CellConcerns-Cs1FijRo.js","/assets/CellDetails-BRMpKV4j.js","/assets/CellFormModal-B4hjimb9.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-Ch7EseFQ.js","/assets/Cells-B3mun1t8.js","/assets/ColumnFilter-sG-FO1ZJ.js","/assets/ColumnsPicker-Bn9xVJ8k.js","/assets/CommentsModal-Dmkm3SOz.js","/assets/ComparisonTable-BiOVCn0X.js","/assets/Concerns-fRjKgWu1.js","/assets/ConcernsPieces-DP9aDGYh.js","/assets/ContainerBolims-D6i_-5nW.js","/assets/ContainerFlow-DHDLengd.js","/assets/ContainerTotalsCard-WhIJHsrS.js","/assets/Containers-U6zfIf8C.js","/assets/CountStepper-BhRqh7eM.js","/assets/Daily-CZuZaI9_.js","/assets/DataSources-CQCxbT67.js","/assets/DataTable-CPvHlXzo.js","/assets/DateRangePicker-D9k2ougr.js","/assets/DayReportView-CIjepBdO.js","/assets/DayStepper-Ck7AkyoB.js","/assets/DayStrip-1R1Ve4wY.js","/assets/DbBackup-DlcNoXQZ.js","/assets/Defects-B8I43KEW.js","/assets/DemoWorld-CLVa3BSG.js","/assets/DifferenceBreakdown-C51isOQy.js","/assets/DocAudit-CddGMhJV.js","/assets/DoneNoteModal-D5cacXBi.js","/assets/Downtime-De2iU__9.js","/assets/Education-DStrRTMS.js","/assets/EducationGuide-nXRoxKrz.js","/assets/EducationLesson-Dsgwd3-0.js","/assets/EmptyState-BAlkrpU3.js","/assets/Equipment-xF9h57tG.js","/assets/EquipmentClean-D5k5uq1R.js","/assets/Exam-qYMrTvet.js","/assets/ExamAdmin-Ba6kG1PX.js","/assets/Factories-BMCCHL1u.js","/assets/FactorySelect-DRCTm58b.js","/assets/Gamification-By8xcSFU.js","/assets/GroupBadge-DXAlPKB_.js","/assets/HeatmapChart-B9rrEO0k.js","/assets/HourlyContainers-D2xDqhfC.js","/assets/HubSettings-CNI1ma95.js","/assets/HubTaskDetail-BDajf8Lg.js","/assets/HubTasks-DgSTyca3.js","/assets/IdleCell-tGU8uyqj.js","/assets/IdleOwners-DnZ4_kPL.js","/assets/IdleSolutions-CO0DLMts.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Bma7Eyal.js","/assets/Kelish-Dko3MXwf.js","/assets/Kitchen-C7NBItHU.js","/assets/KpiBits-CXYW9y3I.js","/assets/KpiDeltaCard-BIrTs3AB.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-Dddv8ya2.js","/assets/Layout-CRutXQcU.js","/assets/LeaderAppeal-CCft3gpY.js","/assets/LeaderDailyTasks-rDrsVqOQ.js","/assets/LeaderDayReport-C0fZ1sUD.js","/assets/LeaderNotCounting-WFdHMVuN.js","/assets/LeaderTasksAdmin-BRmN1VYv.js","/assets/LeaderUnitReport-DGWd4u4S.js","/assets/Leaderboard-Dll11WSA.js","/assets/Leaders-CHOqix39.js","/assets/LeadersKpi-9VegobGG.js","/assets/Lightbox-DC59gmWN.js","/assets/LiveOverview-D72WYc5S.js","/assets/Login-CMXOUQd1.js","/assets/Logs-DTe7QgfN.js","/assets/LostWorkers-BO-xBv_K.js","/assets/Meter-aKjGgJuK.js","/assets/NotFound-B3Zq_XT7.js","/assets/Notifications-DAy4Nags.js","/assets/NotionTasks-CEylrcbb.js","/assets/NotionTrackerSettings-B2tzqyt4.js","/assets/Ontime-DrALDY8o.js","/assets/OrgChart-_TtKyUxk.js","/assets/Ovens-DQuLaeFS.js","/assets/OvensSettings-CcGRVG8e.js","/assets/Overview-Chg4k8f-.js","/assets/OwnerChip-Be7Q8SJn.js","/assets/Pagination-DzRuwF1n.js","/assets/People-6H1iTU6S.js","/assets/PerenaladkaFactTable-oO--IE6O.js","/assets/Permissions-CIKvVA-p.js","/assets/PersonCard-DO48HwM7.js","/assets/PersonTile-CjwnCVpw.js","/assets/PlanFulfillment-BM-lX2iA.js","/assets/Production-Ca394LaX.js","/assets/ProductionUpload-CN7BrwW_.js","/assets/Profile-Dz6YkD50.js","/assets/ProfileAvatar-DC9E3f8K.js","/assets/ProfilesManagement-35mGkQCu.js","/assets/ProofCamera-0vjBpLQa.js","/assets/ProofPhoto-DBHTXHVz.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-DwdUfKIL.js","/assets/RawRows-CfCaHbv5.js","/assets/Reports-D8ABfGjd.js","/assets/RequestStateChip-BiTXK4Zq.js","/assets/RichTextEditor-BtZYd6ul.js","/assets/SaveState-Bsg88I3v.js","/assets/SdPanelSettings-BUY9N1r3.js","/assets/SearchInput-CP-pOfsv.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-Bp9Yn72a.js","/assets/ShiftDaily-DlT69ctk.js","/assets/ShiftTimes-WDUNoWD_.js","/assets/SkuDetails-SxifpayC.js","/assets/SkuHistory-CkFLDDxX.js","/assets/Skus-DsYa247k.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-pp__n7YX.js","/assets/Staff-Dbj4fiOG.js","/assets/StaffListAtCheck-DPdnVsCo.js","/assets/StatusBadge-jFBB1CVE.js","/assets/StatusBandsModal-B9bmPhOh.js","/assets/TargetGoal-BSD7hGH0.js","/assets/Targets-DroK5pAz.js","/assets/TaskerResults-C2werLtZ.js","/assets/TaskerSettings-CCMXsH_J.js","/assets/Tasks-CJqBnXzw.js","/assets/TechAnalytics-Clpr2OAJ.js","/assets/TechArchive-C_9zTwCh.js","/assets/TechCells-D9KbpwNe.js","/assets/TechEntry-DNN63EKT.js","/assets/TechJournal-CTLaJvu0.js","/assets/TechProblems-CdtXCgDa.js","/assets/TechReport-D9a3qgxu.js","/assets/TechStandards-D5J31IuV.js","/assets/TgProfile-DhkDjnZ4.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-twNh-hgd.js","/assets/TrelloAnalytics-ffKiwf09.js","/assets/TrelloSettings-fu-KM18H.js","/assets/TrendChart-DlNstK90.js","/assets/TripleSpeedometer-BlGKQS6_.js","/assets/Trudoyomkost-DkGB4Dkp.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-Wa03yJ7w.js","/assets/UsersManagement-DdN0AmFP.js","/assets/VerifixPage-DV5S7P4E.js","/assets/VerifixParity-KOudKkZY.js","/assets/VfxApiMap-CIqo-MjY.js","/assets/VfxDictionaries-DQ0KUeaS.js","/assets/VfxEmployees-B5vFiVGe.js","/assets/VfxHrMoves-CeoSzyUo.js","/assets/VfxJobs-BOFFHbft.js","/assets/VfxPhoto-D6Xg5Zy5.js","/assets/VfxShifts-BxYNWAeY.js","/assets/VfxState-BTeIheie.js","/assets/VfxTimebooks-ENCSlsz2.js","/assets/VfxTimesheet-BsA2d_ID.js","/assets/WatchProgress-BiH8iiuP.js","/assets/WebLogin-lsW8EXi4.js","/assets/WeightsEditor-BvoAIKVw.js","/assets/WorkersAttendance-LTBKcwLp.js","/assets/WorkersComposition-CfpXYw4X.js","/assets/WorkersMovements-BqRCeSz-.js","/assets/WorkersPage-Dlj9hbQz.js","/assets/Zagruzka-Ch0vQDZ0.js","/assets/ZagruzkaCell-3oXtbRdQ.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-B4UtMqZh.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-C5bdqHFj.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Cr0Kh_Ai.js","/assets/broadcastTree-Bomk1Z-q.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-B_SNzmxf.js","/assets/cellMoveRefusal-D-FUsy2j.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bkn28rZI.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Bd-AcV0Y.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Clwh8UTk.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-BsKsoK4h.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-CxOd-TdY.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-QpiTz5jg.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CDMLxQ1d.js","/assets/hubTasksShared-Bz4GLgbG.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BZhPwXQe.css","/assets/index-CY1TlPyz.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-otEcCpSK.js","/assets/kundalik-kaizen-CfBkXq_4.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C3yLp5UI.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CowB3qFH.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Ch4-DPrz.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-0oOz3TcY.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-CXRvkVWV.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-VqNVl14p.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CCt3ZchJ.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-DBNtd3Ah.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BM1WSK4d.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BhPjIYcq.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BxP6-I6J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Cm0CsDtS.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Ch5U1PK0.js","/assets/useMutation-CpNVD8ya.js","/assets/useOpenParam-B3HguHU1.js","/assets/useStatusBands--h--w-z5.js","/assets/useUrlScope-4aWsF3pe.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-B-5mmEkC.js","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CmCMZ68k.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-BfxIm9kf.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-DtMCbWFw.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CK1O3vqg.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-Dika9GZp.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-WWi7Y3FU.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CFGQsty6.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-CnuANJjQ.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
