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

const BUILD = "2026-12-17T06:18:10.646Z";
const PRECACHE = ["/","/assets/AdminPage-DuxLrGaA.js","/assets/AdminTabs-enR3k-KW.js","/assets/AiKeys-nqZzd6WA.js","/assets/AnalysisBoard-BvAkWtxr.js","/assets/ApiAccess-BHjV4DuB.js","/assets/AppLauncher-BIRD4Owc.js","/assets/Arc-B60tyumL.js","/assets/Assessment-CE4oN7qJ.js","/assets/AssessmentGrade-B5SXO4ib.js","/assets/AssessmentList-Wbnj7GXP.js","/assets/Assistant-BrZ4S6Bm.js","/assets/AttendanceCleanup-B-U8gAQj.js","/assets/AttendanceUpload-Bf85XQj0.js","/assets/AuditPhotos-DhUKMIcC.js","/assets/AuditTable-CmWmvLte.js","/assets/Audits-Cdp7Op_Q.js","/assets/BackButton-BwJzmc2o.js","/assets/BoardHero-HN61L-vg.js","/assets/BolimsModal-Wy9QEU_L.js","/assets/Brak-DXyOcCjQ.js","/assets/BrigadirProfile-CuajEafo.js","/assets/BrigadirsKpi-CM0Yi1Xr.js","/assets/Broadcast-C8Mp2cQk.js","/assets/BroadcastReceivers-aZ85ZWzl.js","/assets/BroadcastRecord-CEv60gpc.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-7ASJgZyq.js","/assets/CategoryLegendModal-BNBQkCAJ.js","/assets/CellConcerns-Dzu6DMGJ.js","/assets/CellDetails-CnOHDr0P.js","/assets/CellFormModal-Cmo6sDIv.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-EcITsRNo.js","/assets/Cells-DV95X7gZ.js","/assets/ColumnFilter-BAxcK2pY.js","/assets/ColumnsPicker-VmEf8Nq-.js","/assets/CommentsModal-Cns_n5LA.js","/assets/ComparisonTable-lZl2Filw.js","/assets/Concerns-D881J-t4.js","/assets/ConcernsPieces-E9whnTLt.js","/assets/ContainerBolims-B2pWXgd8.js","/assets/ContainerFlow-WIG0tgd4.js","/assets/ContainerTotalsCard-D1d7e-FA.js","/assets/Containers-8Oxbng_i.js","/assets/CountStepper-S3zlvaZJ.js","/assets/Daily-DENua1v7.js","/assets/DataSources-GOTByxB5.js","/assets/DataTable-m0hZwh4H.js","/assets/DateRangePicker-clsIpDMH.js","/assets/DayReportView-Cm_Q4PFL.js","/assets/DayStepper-DO7lML-p.js","/assets/DayStrip-DkKWFkzm.js","/assets/DbBackup-XrfldMV-.js","/assets/Defects-DeD0-KMC.js","/assets/DemoWorld-DVN9Fb9s.js","/assets/DifferenceBreakdown-DbihtmEN.js","/assets/DocAudit-Bw3eC5qh.js","/assets/DoneNoteModal-BQDrmaiD.js","/assets/Downtime-cLYydOiE.js","/assets/Education-JqraGVhW.js","/assets/EducationGuide-NuV_TXK3.js","/assets/EducationLesson-CpOEFbt8.js","/assets/EmptyState-BhFL5hW7.js","/assets/Equipment-CUooe5Ly.js","/assets/EquipmentClean-Cc4uTk8x.js","/assets/Exam-DIseryB8.js","/assets/ExamAdmin-CwXKBISi.js","/assets/Factories-j5SVVxNR.js","/assets/FactorySelect-DEZD4oYk.js","/assets/Gamification-EpQYc0jf.js","/assets/GroupBadge-C33N4B7l.js","/assets/HeatmapChart-Bf_ZhVNR.js","/assets/HourlyContainers-BYRE2LHp.js","/assets/HubSettings-DSSlY9x9.js","/assets/HubTaskDetail-DhskCg0l.js","/assets/HubTasks--S-8mENu.js","/assets/IdleCell-CF9m0jvJ.js","/assets/IdleOwners-PAwxyjvy.js","/assets/IdleSolutions-DuylxN5U.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-DOGNPocK.js","/assets/Kelish-DE6VR8sr.js","/assets/Kitchen-D1zG5Tsz.js","/assets/KpiBits-BsRBeYzE.js","/assets/KpiDeltaCard-DANfxUf_.js","/assets/KruAudits-Bz4r5PyL.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CaimDNIY.js","/assets/Layout-CWvF3ET6.js","/assets/LeaderAppeal-Dq4yD0GA.js","/assets/LeaderDailyTasks-D8upW1z7.js","/assets/LeaderDayReport-DTiVyhbW.js","/assets/LeaderNotCounting-CNYYwcxf.js","/assets/LeaderTasksAdmin-MuFxcbmI.js","/assets/LeaderUnitReport-bR29g5YH.js","/assets/Leaderboard-d3mGOA-f.js","/assets/Leaders-cP20uNDX.js","/assets/LeadersKpi-B6WkjwCu.js","/assets/Lightbox-qqOUp6RI.js","/assets/LiveOverview-3ifJoRzj.js","/assets/Login-CLiGN0Yn.js","/assets/Logs-DNYEEsTn.js","/assets/LostWorkers-UiakulCs.js","/assets/Meter-C1-bOSJx.js","/assets/NotFound-CjBGBs-8.js","/assets/Notifications-B6CuEcsN.js","/assets/NotionTasks-qcq82bFb.js","/assets/NotionTrackerSettings-BvZ8-c_C.js","/assets/Ontime-DZcpmdga.js","/assets/OrgChart-BhKLSu3N.js","/assets/Ovens-_Z2DnlRB.js","/assets/OvensSettings-YbBKdbdg.js","/assets/Overview-DBWE0ltF.js","/assets/OwnerChip-BHNNV9jm.js","/assets/Pagination-CB1Q_dx6.js","/assets/People-9JQj__1J.js","/assets/PerenaladkaFactTable-_vNJHgRP.js","/assets/Permissions-ZTqMueFe.js","/assets/PersonCard-C2T-yApe.js","/assets/PersonTile-awK81mdu.js","/assets/PlanFulfillment-C3PkY_MV.js","/assets/Production-FU6ax1zs.js","/assets/ProductionUpload-ZZRjCnvl.js","/assets/Profile-DK7BJHNW.js","/assets/ProfileAvatar-BiDgy730.js","/assets/ProfilesManagement-O3DTuQ6m.js","/assets/ProofCamera-CalG_SF1.js","/assets/ProofPhoto-Cb5pBSeG.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-tCejep1h.js","/assets/RawRows-ByEWkYQf.js","/assets/Reports-rsCOW_bm.js","/assets/RequestStateChip-DjBrNmmr.js","/assets/RichTextEditor-DEzrLhBp.js","/assets/RoundTimes-C-utCWK0.js","/assets/SaveState-DJ3lx5BT.js","/assets/SdPanelSettings-DRbIKjbL.js","/assets/SearchInput-CNtvNVgz.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-Dbjt-U0H.js","/assets/ShiftDaily-C8t3P9PC.js","/assets/ShiftTimes-CCHgP4IA.js","/assets/SkuDetails-DNPz1cZ5.js","/assets/SkuHistory-DfrYhioR.js","/assets/Skus-CXG3uObZ.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-wRD4ma9V.js","/assets/Staff-Bv-8VmH-.js","/assets/StaffListAtCheck-UxzaJkZK.js","/assets/StatusBadge-Utt99Bci.js","/assets/StatusBandsModal-DhS-ENwA.js","/assets/TargetGoal-BV86KcZT.js","/assets/Targets-76EufP_9.js","/assets/TaskerResults-BgelgJDF.js","/assets/TaskerSettings-BPHc9dZT.js","/assets/Tasks-1arqv8OO.js","/assets/TechAnalytics-C-l6gKLY.js","/assets/TechArchive-B1WbT2Mf.js","/assets/TechCells-Bk4JsPx4.js","/assets/TechEntry-CZ6Sb3f_.js","/assets/TechJournal-De8mwnDu.js","/assets/TechProblems-Dd8XiowD.js","/assets/TechReport-5SaV7y2P.js","/assets/TechRooms-C8R58D1p.js","/assets/TechStandards-BpOG3rWY.js","/assets/TgProfile-DINmUFxi.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-D1ooHNNI.js","/assets/TrelloAnalytics-BSEUNpej.js","/assets/TrelloSettings-CMGzGEbP.js","/assets/TrendChart-o92Mrx1Q.js","/assets/TripleSpeedometer-CHJb6s0B.js","/assets/Trudoyomkost-Q6GjPw07.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-sa9Z8_Qa.js","/assets/UsersManagement-6G6-oVWE.js","/assets/VerifixPage-B8WzLUGS.js","/assets/VerifixParity-JA-KSR0A.js","/assets/VfxApiMap--n2F_GkE.js","/assets/VfxDictionaries-CKXxqIJ8.js","/assets/VfxEmployees-BE_OtnzG.js","/assets/VfxHrMoves-5z8g3hRt.js","/assets/VfxJobs-GYrDrCOj.js","/assets/VfxPhoto-jbxuM1xP.js","/assets/VfxShifts--IMbRT68.js","/assets/VfxState-BoanKf8l.js","/assets/VfxTimebooks-sraL4Oc8.js","/assets/VfxTimesheet-qzN4A7Am.js","/assets/WatchProgress-DyBrlPCW.js","/assets/WebLogin-DA6bgEDB.js","/assets/WeightsEditor-BrIcsVeF.js","/assets/WorkersAttendance-C089s1f_.js","/assets/WorkersComposition-xndm7IAP.js","/assets/WorkersMovements-BiFJaTim.js","/assets/WorkersPage-Ctqe0FXx.js","/assets/Zagruzka-CcH4cVAg.js","/assets/ZagruzkaCell-D8rVN2fv.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-B7FHlBnT.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-D0kbOnuk.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CjII34Cr.js","/assets/broadcastTree-Da04pXN_.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-ClNp7l2a.js","/assets/cellMoveRefusal-So5q7yrq.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-26vew_Iy.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-dark-AGFEOEmC.webp","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-D07nL0zU.webp","/assets/en-light-GZw95GaE.webp","/assets/en-q-PC5baF.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-J8j76BqS.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CqqTGC0S.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CZ_xxffU.js","/assets/hubTasksShared-BGTNAsvA.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BGbZtcvJ.js","/assets/index-wzpuwtnY.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-DTzbNrvr.js","/assets/kundalik-kaizen-BQTA0bCg.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-COXCNEAc.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-njoT_mxP.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-wA_nVzor.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BbDPTnOn.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-D7etUpcB.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Bhzwp3lP.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-CdtkEkJm.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-Cv1JAUtd.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-FMVxfVya.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BpGWEdQg.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Bx-0V5rB.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DjD3sqZ7.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D-eGGuTB.js","/assets/useMutation-1uN5yPGd.js","/assets/useOpenParam-CCSzq5i2.js","/assets/useStatusBands-Xf03cYqf.js","/assets/useUrlScope-B3QY5e5k.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-BxyqhFXW.js","/assets/uz-dark-BEhUJQRU.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-DRQD2KEH.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-BcoCAsOs.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-D02SXzok.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-D9hAtIr1.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-2SFWXfEu.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CDwb15Bg.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-BCEBjN0W.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
