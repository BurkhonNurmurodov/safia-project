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

const BUILD = "2026-12-10T04:36:26.388Z";
const PRECACHE = ["/","/assets/AdminPage-BbZFvaep.js","/assets/AdminTabs-D6sg-gjn.js","/assets/AiKeys-DczaNUfT.js","/assets/AnalysisBoard-CVVOnUgC.js","/assets/ApiAccess-CWJZBVHM.js","/assets/AppLauncher-Db9IBhts.js","/assets/Arc-CuW982Eh.js","/assets/Assessment-BxLfxSH2.js","/assets/AssessmentGrade-C8jSbQnI.js","/assets/AssessmentList-Cqv2fxIS.js","/assets/Assistant-Bn-nf3Yg.js","/assets/AttendanceCleanup-DC-Vb2uc.js","/assets/AttendanceUpload-Aviez9eX.js","/assets/AuditTable-C2REoy3p.js","/assets/Audits-C8KW52SD.js","/assets/BolimsModal-DmmjJAP1.js","/assets/Brak-Ce9k9-Bj.js","/assets/BrigadirProfile-KZcgc2Vo.js","/assets/BrigadirsKpi-22jwlDqb.js","/assets/Broadcast-C5QNGQug.js","/assets/BroadcastReceivers-efIqeCEn.js","/assets/BroadcastRecord-AVWrliQh.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-1oxQ1Aps.js","/assets/CategoryLegendModal-nCbUk2Uo.js","/assets/CellConcerns-cENceoer.js","/assets/CellDetails-DbD9XcAg.js","/assets/CellFormModal-C5B-Ik1a.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-GNU9tMHZ.js","/assets/Cells-B63mE2LI.js","/assets/ColumnFilter-CXdxonXZ.js","/assets/ColumnsPicker-DElsqUsN.js","/assets/CommentsModal-MbX2JtYN.js","/assets/ComparisonTable-CQuB73fb.js","/assets/Concerns-DVBw-qE-.js","/assets/ConcernsPieces-DLbXEve8.js","/assets/ContainerBolims-Bw7hPScm.js","/assets/ContainerFlow-DB_O3CXS.js","/assets/ContainerTotalsCard-Danwi4vS.js","/assets/Containers-CbK6xn8y.js","/assets/CountStepper-CHrY2ym7.js","/assets/Daily-BM9s1yBo.js","/assets/DataSources-BOIa_lfU.js","/assets/DataTable-FV_9dcVW.js","/assets/DateRangePicker-CyhS5rQl.js","/assets/DayReportView-B-yZyT8q.js","/assets/DayStepper-DYONxwnC.js","/assets/DayStrip-BXLWrnbb.js","/assets/DbBackup-BOrUfPln.js","/assets/Defects-CmaRRtB1.js","/assets/DemoWorld-DScnYEHs.js","/assets/DifferenceBreakdown-CpAE8dC8.js","/assets/DocAudit-5qK66QWW.js","/assets/DoneNoteModal-DXxFMbEK.js","/assets/Downtime-BkpENTIH.js","/assets/Education-CJ73R4oB.js","/assets/EducationGuide-BjvwFLFa.js","/assets/EducationLesson-ORaM8Ytk.js","/assets/EmptyState-C63oNnyi.js","/assets/Equipment-oGcdXAD8.js","/assets/EquipmentClean-DKlu_cU3.js","/assets/Exam-ChwJJm1e.js","/assets/ExamAdmin-BvdiCTXi.js","/assets/Factories-U8zW9ZfX.js","/assets/FactorySelect-BAgD0FuC.js","/assets/Gamification-DbNlzEIh.js","/assets/GroupBadge-CC-9-EZN.js","/assets/HeatmapChart-BhQO5oQ3.js","/assets/HourlyContainers-zLVFmI56.js","/assets/HubSettings-DFIGHbEw.js","/assets/HubTaskDetail-r1p7QJm7.js","/assets/HubTasks-DK_nKW-J.js","/assets/IdleCell-BYOQBb7Y.js","/assets/IdleOwners-DRXDjOW9.js","/assets/IdleSolutions-DywuUKiz.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Bl3klFGT.js","/assets/Kelish-C9z9UwsY.js","/assets/Kitchen-B2aIyKXn.js","/assets/KpiBits-Cge-374e.js","/assets/KpiDeltaCard-BuIxv2m5.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-43tpXAu1.js","/assets/Layout-BJMAyFEv.js","/assets/LeaderAppeal-DkCBH6WN.js","/assets/LeaderDailyTasks-CAkXQ48x.js","/assets/LeaderDayReport-Bh52QFdt.js","/assets/LeaderNotCounting-DcLWyY0W.js","/assets/LeaderTasksAdmin-CR6JiwM5.js","/assets/LeaderUnitReport-CHJhY2kp.js","/assets/Leaderboard-Bj23SATC.js","/assets/Leaders-BYS8vD1j.js","/assets/LeadersKpi-zV71A8el.js","/assets/Lightbox-DogRbuhM.js","/assets/LiveOverview-CetFaaQJ.js","/assets/Login-cu04Sg6E.js","/assets/Logs-GVjq-XH-.js","/assets/LostWorkers-CYdIn76c.js","/assets/Meter-DmN1DVFF.js","/assets/NotFound-DEFogA5t.js","/assets/Notifications-DUuJEisu.js","/assets/NotionTasks-CFybxXQV.js","/assets/NotionTrackerSettings-CyPfoyNJ.js","/assets/Ontime-CWCgkkgQ.js","/assets/OrgChart-DhB8dKBC.js","/assets/Ovens-6vJ-ouxH.js","/assets/OvensSettings-BgIXmA_K.js","/assets/Overview-VKlYZlqt.js","/assets/OwnerChip-BpP3KcpJ.js","/assets/Pagination-CAcE3-ME.js","/assets/People-BMl_lqjz.js","/assets/PerenaladkaFactTable-CRcSayiW.js","/assets/Permissions-DnBYsfNY.js","/assets/PersonCard-BTYN_sQ7.js","/assets/PersonTile-DqLRWt5_.js","/assets/PlanFulfillment-_GBmYdn8.js","/assets/Production-BvmQof-0.js","/assets/ProductionUpload-d_I6TXgo.js","/assets/Profile-yeE7DV_W.js","/assets/ProfileAvatar-BOxiidDg.js","/assets/ProfilesManagement-CSyxUbmb.js","/assets/ProofCamera-BkDGqvn6.js","/assets/ProofPhoto-C6me_tb0.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BKMtZ0jI.js","/assets/RawRows-DH195-pW.js","/assets/Reports-3eSpZvdD.js","/assets/RequestStateChip-CYxDPmcB.js","/assets/RichTextEditor-CGKR6Zta.js","/assets/SaveState-VtD-oxiz.js","/assets/SdPanelSettings-LB_3nfqJ.js","/assets/SearchInput-E-BsZSNd.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-CJMU2XCL.js","/assets/ShiftDaily-C_W6Pxtr.js","/assets/ShiftTimes-BRTF4zQt.js","/assets/SkuDetails-CEc_nH3-.js","/assets/SkuHistory-ZvtQMItw.js","/assets/Skus-BNDGXrR2.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-B3JFR0Q7.js","/assets/Staff-FADPfEFm.js","/assets/StaffListAtCheck-KeNmKtEs.js","/assets/StatusBadge-DN87SWqF.js","/assets/StatusBandsModal-BJxeptaF.js","/assets/TargetGoal-CuNNRrsF.js","/assets/Targets-6ipfSEC6.js","/assets/TaskerResults-DMBocgSz.js","/assets/TaskerSettings-CfwU6GGb.js","/assets/Tasks-Bd1ftRFB.js","/assets/TechAnalytics-CdDFztN_.js","/assets/TechArchive-qVDVd1aO.js","/assets/TechCells-GickghlK.js","/assets/TechEntry-BfiInBcs.js","/assets/TechJournal-CEuv2GHo.js","/assets/TechProblems-PQ8B-p63.js","/assets/TechReport-DR3mzQCw.js","/assets/TechStandards-Dm6_iojy.js","/assets/TgProfile-DPlR_C5A.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-DKnd9C-q.js","/assets/TrelloAnalytics-ClpPMxYW.js","/assets/TrelloSettings-DP1h4Tn-.js","/assets/TrendChart-DH1fywk6.js","/assets/TripleSpeedometer-DbkqjM_C.js","/assets/Trudoyomkost-BaX5-sit.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-DaKKHZXp.js","/assets/UsersManagement-83yVlacq.js","/assets/VerifixPage-Co6ocfGN.js","/assets/VerifixParity-D6lQ5d8U.js","/assets/VfxApiMap-D8HPJmVW.js","/assets/VfxDictionaries-Gt2Ff12E.js","/assets/VfxEmployees-D1Ugi4zq.js","/assets/VfxHrMoves-B0N4iucM.js","/assets/VfxJobs-BsqPaiy-.js","/assets/VfxPhoto-CXWBmI0o.js","/assets/VfxShifts-uSnP72lT.js","/assets/VfxState-DLDlum5_.js","/assets/VfxTimebooks-SLgHEgtc.js","/assets/VfxTimesheet-Jebjc8ce.js","/assets/WatchProgress-DyHCdaW8.js","/assets/WebLogin-JIjLmXPx.js","/assets/WorkersAttendance-B_zJNpZC.js","/assets/WorkersComposition-BoIm3mNQ.js","/assets/WorkersMovements-BKhkPOBX.js","/assets/WorkersPage-kArMRHYI.js","/assets/Zagruzka-aQG6Qy9h.js","/assets/ZagruzkaCell-B7q-85zN.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-CKg1jdFK.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CkH0nOcs.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DPdbLsYa.js","/assets/broadcastTree-Bm9gI35N.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Dg1Mc1z5.js","/assets/cellMoveRefusal-CsjqxhfU.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DK8Q0erm.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTn701p2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-DICdE9nG.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-BHC-vtnp.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-96tIpUAZ.css","/assets/index-CLTxwc5W.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BlHqEXE1.js","/assets/kundalik-kaizen-qNXGad8n.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BtN7ilWT.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-Bkftto0X.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BIn32OVK.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CzwoBcuz.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CPRu0vtB.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-DEkf_-uP.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Df5PxO51.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s6-B4IBPWGI.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Cib92ERI.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-D6GPk0mh.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DuzlMPJs.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DhGV5CrU.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-xroydK_I.js","/assets/useMutation-bmR6kBbF.js","/assets/useOpenParam-CU0AVR9g.js","/assets/useStatusBands-BtmPZjvG.js","/assets/useUrlScope-Cyw54lW_.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DypQI0v3.js","/assets/uz_cyrl-CMRODsXO.js","/assets/vfx-BccNAD0C.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Cow-HaFy.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-DtuyhQ5Y.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
