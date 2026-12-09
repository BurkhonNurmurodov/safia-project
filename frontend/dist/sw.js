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

const BUILD = "2026-12-09T16:07:58.221Z";
const PRECACHE = ["/","/assets/AdminPage-VQ-3x1Sq.js","/assets/AdminTabs-DjFPLsIZ.js","/assets/AiKeys-DVH87I2N.js","/assets/AnalysisBoard-Dq8-ATiY.js","/assets/ApiAccess-C5sutZ8t.js","/assets/AppLauncher-ChwhqLIO.js","/assets/Arc-Dnvfp998.js","/assets/Assessment-DNlEg9db.js","/assets/AssessmentGrade-B8Oy6B3I.js","/assets/AssessmentList-Dg54Y8Ai.js","/assets/Assistant-C8beT0qr.js","/assets/AttendanceCleanup-DFulQcpV.js","/assets/AttendanceUpload-BOM5grvj.js","/assets/AuditTable-BVx8OPdy.js","/assets/Audits-C8g9AvJ9.js","/assets/BolimsModal-B5wmbBkR.js","/assets/Brak-CXicLFc3.js","/assets/BrigadirProfile-kOxdGQ8L.js","/assets/BrigadirsKpi-CmPghTlN.js","/assets/Broadcast-CEBZ8Uue.js","/assets/BroadcastReceivers-B4wIcukH.js","/assets/BroadcastRecord-DXO9YvZO.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-kQtcbGGt.js","/assets/CategoryLegendModal-Dy6wR7rC.js","/assets/CellConcerns-DXRwArFW.js","/assets/CellDetails-C7kFiSfw.js","/assets/CellFormModal-qVcO8CPU.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-auacI_0v.js","/assets/Cells-COVzlYpK.js","/assets/ColumnFilter-kf251gRw.js","/assets/ColumnsPicker-BSxJw9Jn.js","/assets/CommentsModal-B02qGaO_.js","/assets/ComparisonTable-B3ni3-GD.js","/assets/Concerns-ChBqxZI5.js","/assets/ConcernsPieces-B14y9ueQ.js","/assets/ContainerBolims-DlfOAbdE.js","/assets/ContainerFlow-Cwplo0QJ.js","/assets/ContainerTotalsCard-Dcsn88oB.js","/assets/Containers-BDX8PG-b.js","/assets/CountStepper-CFy07ldb.js","/assets/Daily-CkgNiefJ.js","/assets/DataSources-CPzUjdt9.js","/assets/DataTable-C1VFsDBO.js","/assets/DateRangePicker-CZ0bFGkq.js","/assets/DayReportView-C_EeZPr7.js","/assets/DayStepper-DPAlS79A.js","/assets/DayStrip-CWt5URBP.js","/assets/DbBackup-D4FgKXJ8.js","/assets/Defects-DWPh-Exw.js","/assets/DemoWorld-2NOrVVRl.js","/assets/DifferenceBreakdown-D9RziX9l.js","/assets/DocAudit-Bmcvry5S.js","/assets/DoneNoteModal-izOmLdBq.js","/assets/Downtime-DpifP2Lm.js","/assets/Education-DOzBwo0N.js","/assets/EducationGuide-CAEEqaeq.js","/assets/EducationLesson-D-tTn3dj.js","/assets/EmptyState-BV4UQXlh.js","/assets/Equipment-CGsUDLsR.js","/assets/EquipmentClean-D2gZgBzN.js","/assets/Exam-DE685s2E.js","/assets/ExamAdmin-C3S0FZ9E.js","/assets/Factories-CFi6Gsv3.js","/assets/FactorySelect-BT48mMQY.js","/assets/Gamification-B-csl6mR.js","/assets/GroupBadge-BsrIuMyI.js","/assets/HeatmapChart-CVRzXtcv.js","/assets/HourlyContainers-LUVGP9wf.js","/assets/HubSettings-CNOlgRD9.js","/assets/HubTaskDetail-rWSopMZi.js","/assets/HubTasks-DTVdi20_.js","/assets/IdleCell-CF8rZ6tS.js","/assets/IdleOwners-CSlehDPd.js","/assets/IdleSolutions-DokUWWTv.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Cn80wQKY.js","/assets/Kelish-Buv20ZTE.js","/assets/Kitchen-Dy_IlbN9.js","/assets/KpiBits-DI8rG5tb.js","/assets/KpiDeltaCard-CAMF__-A.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CzCHUHa5.js","/assets/Layout-B3ktAD78.js","/assets/LeaderAppeal-B5IBArlT.js","/assets/LeaderDailyTasks-5yF8v2oZ.js","/assets/LeaderDayReport-Csmo7muP.js","/assets/LeaderNotCounting-CqnLRm6S.js","/assets/LeaderTasksAdmin-B6BgKALn.js","/assets/LeaderUnitReport-B10k1j1_.js","/assets/Leaderboard-uQZBb7Sb.js","/assets/Leaders-Dd7lBU0U.js","/assets/LeadersKpi-DFT7olLN.js","/assets/Lightbox-qN_f69vL.js","/assets/LiveOverview-DqfKhaQA.js","/assets/Login-mA0ES4JH.js","/assets/Logs-BfZ-sKeo.js","/assets/LostWorkers-aSFdDCfY.js","/assets/Meter-D2ML1_qM.js","/assets/NotFound-DlB4DMrE.js","/assets/Notifications-C2iMUmoO.js","/assets/NotionTasks-DEPY53fh.js","/assets/NotionTrackerSettings-OmBTmMiZ.js","/assets/Ontime-z63cxms1.js","/assets/OrgChart-CHoVIjMW.js","/assets/Ovens-Bm6gkjPt.js","/assets/OvensSettings-CA6t_n8V.js","/assets/Overview-B2T1cnfD.js","/assets/OwnerChip-tnBgA3qZ.js","/assets/Pagination-Bg5-oOTi.js","/assets/People-DcownXhv.js","/assets/PerenaladkaFactTable-rr2eM7mg.js","/assets/Permissions-CN7RoLu6.js","/assets/PersonCard-seXxxfut.js","/assets/PersonTile-BvBWyBSv.js","/assets/PlanFulfillment-DywVht6N.js","/assets/Production-CYi4-_A1.js","/assets/ProductionUpload-BCO9ifzg.js","/assets/Profile-nY1W2w0H.js","/assets/ProfileAvatar-C7UEORl1.js","/assets/ProfilesManagement-BW8AT34U.js","/assets/ProofCamera-CF8J9gCP.js","/assets/ProofPhoto-DkhAdcqw.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-fSvwDoZo.js","/assets/RawRows-BmBIrKCC.js","/assets/Reports-DBU8AyOg.js","/assets/RequestStateChip-CVfCcyhE.js","/assets/RichTextEditor-D-uitkQM.js","/assets/SaveState-Kzs7iH0Z.js","/assets/SdPanelSettings-B_eWK6eb.js","/assets/SearchInput-BEGvO6BQ.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-Bk-jy21M.js","/assets/ShiftDaily-DdLuL_Cj.js","/assets/ShiftTimes-BJMbPQfJ.js","/assets/SkuDetails-COS8wwRC.js","/assets/SkuHistory-DX4fmHnN.js","/assets/Skus-SIweVtzF.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CEsOWl5i.js","/assets/Staff-BsH0PTsV.js","/assets/StaffListAtCheck-CdushPYK.js","/assets/StatusBadge-BVrlIPKr.js","/assets/StatusBandsModal-DpgAGGoE.js","/assets/TargetGoal-BMiyIZk1.js","/assets/Targets-sZhdsQYT.js","/assets/TaskerResults-CGYD95_E.js","/assets/TaskerSettings-Dj3QcrtZ.js","/assets/Tasks-D9VNli8q.js","/assets/TechAnalytics-lueIDLhk.js","/assets/TechArchive-C9BURWk2.js","/assets/TechCells-CubvWQgO.js","/assets/TechEntry-Cy0I6zml.js","/assets/TechJournal-CyGwqqrV.js","/assets/TechProblems-QlNCcoYS.js","/assets/TechReport-CWWEFYXo.js","/assets/TechStandards-FuC35Uz2.js","/assets/TgProfile-DEtkO6ca.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-CIzOMG0O.js","/assets/TrelloAnalytics-CeHha7eN.js","/assets/TrelloSettings-uU8jxjgZ.js","/assets/TrendChart-BNWgVB5U.js","/assets/TripleSpeedometer-Chv-OjEy.js","/assets/Trudoyomkost-DxLgZ3gH.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-DP_91g2y.js","/assets/UsersManagement-CgyX4LVc.js","/assets/VerifixPage-DkafFysi.js","/assets/VerifixParity-B3ioBI9d.js","/assets/VfxApiMap-CcS6Fy5J.js","/assets/VfxDictionaries-DEcbFDFC.js","/assets/VfxEmployees-DBW1JL0Z.js","/assets/VfxHrMoves-BJAiZziC.js","/assets/VfxJobs-CY_NJBgl.js","/assets/VfxPhoto-ocjhuiAT.js","/assets/VfxShifts-DdCLx7r5.js","/assets/VfxState-BIGsfonb.js","/assets/VfxTimebooks-4ViTGFU4.js","/assets/VfxTimesheet-DJwlEQ84.js","/assets/WatchProgress-C6V2KyxX.js","/assets/WebLogin-DSxQLBPr.js","/assets/WorkersAttendance-CFC09OyO.js","/assets/WorkersComposition-xSBMEmKJ.js","/assets/WorkersMovements-B1Vmd3mz.js","/assets/WorkersPage-DVmc0QI5.js","/assets/Zagruzka-DhBUU0Ir.js","/assets/ZagruzkaCell-BRi5yCiE.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-BRdf8SUV.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DJZAvmqw.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DtJ70w_c.js","/assets/broadcastTree-CbVNDlrb.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BgZY8KPY.js","/assets/cellMoveRefusal-BD2umEDt.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bk1kphQm.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTn701p2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-JIZ7pV9n.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-CYS96YyQ.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BiNREUvF.css","/assets/index-BisFEbgM.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kundalik-kaizen-qNXGad8n.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DnwV1jrF.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-BkTD-aHO.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BIn32OVK.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CvfguuHq.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CqG0ejC-.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Df5PxO51.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s6-B4IBPWGI.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-ClZSU_aP.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BmpeQK36.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DuzlMPJs.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-NtBbGecr.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BUVgYGEo.js","/assets/useMutation-CWS1IpUO.js","/assets/useOpenParam-DfbZAmZ3.js","/assets/useStatusBands-aeuARatF.js","/assets/useUrlScope-t2YZP6dy.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DypQI0v3.js","/assets/uz_cyrl-CMRODsXO.js","/assets/vfx-CaH2dBIQ.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CneqL8D8.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-DtuyhQ5Y.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
