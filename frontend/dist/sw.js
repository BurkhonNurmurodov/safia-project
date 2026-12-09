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

const BUILD = "2026-12-09T06:17:57.869Z";
const PRECACHE = ["/","/assets/AdminPage-jalhKNg5.js","/assets/AdminTabs-9VkhVtNI.js","/assets/AiKeys-BCZ7LbAB.js","/assets/AnalysisBoard-BfrJIL1s.js","/assets/ApiAccess-DLRm840D.js","/assets/AppLauncher-BfDISfcW.js","/assets/Arc-C_V3yLjP.js","/assets/Assessment-Bu_KsHhN.js","/assets/AssessmentGrade-PTPziHXz.js","/assets/AssessmentList-dEzcltb8.js","/assets/Assistant-D8j6yk1A.js","/assets/AttendanceCleanup-C1moRIJF.js","/assets/AttendanceUpload-aAZfWdNS.js","/assets/AuditTable-CiZNXA3_.js","/assets/Audits-BDX1rODI.js","/assets/BolimsModal-BrDW5i8i.js","/assets/Brak-BoQw-r1_.js","/assets/BrigadirProfile-DRQ8pg0A.js","/assets/BrigadirsKpi--SZ2OuPN.js","/assets/Broadcast-Cg3UWVrP.js","/assets/BroadcastReceivers-DhfITe3D.js","/assets/BroadcastRecord-DZsxhY2y.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-CyDF0GxY.js","/assets/CategoryLegendModal-DZ2pYtZU.js","/assets/CellConcerns-c48VdXFw.js","/assets/CellDetails-B0QzUOuD.js","/assets/CellFormModal-ezw_Qn5C.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-BuumHfii.js","/assets/Cells-DhIr8mD_.js","/assets/ColumnFilter-CVtLorpZ.js","/assets/ColumnsPicker-CWunlRRs.js","/assets/CommentsModal-BVhzUhRy.js","/assets/ComparisonTable-BnaHNVnq.js","/assets/Concerns-CT4E6B1I.js","/assets/ConcernsPieces-C8fQXITa.js","/assets/ContainerBolims-Fxt672dr.js","/assets/ContainerFlow-ByqExCC_.js","/assets/ContainerTotalsCard-aBZd1CCK.js","/assets/Containers-CFKG5lSF.js","/assets/CountStepper-BLCYeuu5.js","/assets/Daily-Cb7YM8E3.js","/assets/DataSources-DuF_nW0o.js","/assets/DataTable-B9qc3KLE.js","/assets/DateRangePicker-Dco8PLFA.js","/assets/DayReportView-CIBAQJX7.js","/assets/DayStepper-D-2F4q-r.js","/assets/DayStrip-DlKeeWUC.js","/assets/DbBackup-CZ1cG7uL.js","/assets/Defects-uGQ7LEYU.js","/assets/DemoWorld-D52xp0_l.js","/assets/DifferenceBreakdown-Px86Qiuc.js","/assets/DocAudit-DtWZCVWr.js","/assets/DoneNoteModal-BWvX6wAu.js","/assets/Downtime-DhG9qjpp.js","/assets/Education-BPDKBYCI.js","/assets/EducationGuide-DCaT-4L-.js","/assets/EducationLesson-CPaurMcR.js","/assets/EmptyState-DCsgTgDj.js","/assets/Equipment-CIZo0EK-.js","/assets/EquipmentClean-CFvX-sAq.js","/assets/Exam-C9F_InWY.js","/assets/ExamAdmin-I-KpW01u.js","/assets/Factories-CtC7bt8H.js","/assets/FactorySelect-C6Tung0x.js","/assets/Gamification-CcWHJdwn.js","/assets/GroupBadge-B010WhX-.js","/assets/HeatmapChart-DuvgztVW.js","/assets/HourlyContainers-BZlNEfn-.js","/assets/HubSettings-C4L2oXPw.js","/assets/HubTaskDetail-DzHADHmN.js","/assets/HubTasks-EooKhxc3.js","/assets/IdleCell-Bftr3C5I.js","/assets/IdleOwners-DjAp5oAV.js","/assets/IdleSolutions-C8SeC13v.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-DAh9O8W9.js","/assets/Kelish-B6IXkkZo.js","/assets/Kitchen-dhXk9jPn.js","/assets/KpiBits-D6a5bG8W.js","/assets/KpiDeltaCard-Ct3cRIIT.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CZmAqEma.js","/assets/Layout-BHrEpQlJ.js","/assets/LeaderAppeal-Cck0WSVB.js","/assets/LeaderDailyTasks-CKz2tLZP.js","/assets/LeaderDayReport-sk6UyMY5.js","/assets/LeaderNotCounting-DA3gtJAU.js","/assets/LeaderTasksAdmin-BEFiil32.js","/assets/LeaderUnitReport-KiBqcyuU.js","/assets/Leaderboard-B9g26j2O.js","/assets/Leaders-dXMHOrpd.js","/assets/LeadersKpi-CJbgDFfO.js","/assets/Lightbox-DuWSZszo.js","/assets/LiveOverview-BdsJ6nlY.js","/assets/Login-D_2gEqft.js","/assets/Logs-BVxQVf1N.js","/assets/LostWorkers-B_eowvv7.js","/assets/NotFound-DR3wqLCA.js","/assets/Notifications-BcSxbzw5.js","/assets/NotionTasks-CgyWUAo2.js","/assets/NotionTrackerSettings-BiosIsgR.js","/assets/Ontime-kaRutdum.js","/assets/OrgChart-ChSYCXQy.js","/assets/Ovens-CBIOIiTL.js","/assets/OvensSettings-BOuuOBXV.js","/assets/Overview-BcEVluvO.js","/assets/OwnerChip-CkKqHY4C.js","/assets/Pagination-pLFRHQze.js","/assets/People-wrk_DGBM.js","/assets/PerenaladkaFactTable-Chqm_K2_.js","/assets/Permissions-DO1LPJxq.js","/assets/PersonCard-G7JeZc5r.js","/assets/PersonTile-xWk1ZTBZ.js","/assets/PlanFulfillment-D_Iew-2c.js","/assets/Production-CaT53-4M.js","/assets/ProductionUpload-D0v9Ai2D.js","/assets/Profile-DEqwCdh7.js","/assets/ProfileAvatar-BgcdRMPG.js","/assets/ProfilesManagement-DCQhX6_a.js","/assets/ProofCamera-DjBbr2PN.js","/assets/ProofPhoto-BZIDEAvl.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BAk5_TJm.js","/assets/RawRows-f75RDN_K.js","/assets/Reports-VHhqB54i.js","/assets/RequestStateChip-C13KEKx-.js","/assets/RichTextEditor-BzTn8liO.js","/assets/SaveState-DVS0LzNF.js","/assets/SdPanelSettings-C8rF1l3Q.js","/assets/SearchInput-DU-ifB2q.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-B0CGPetk.js","/assets/ShiftDaily-DWxJds0L.js","/assets/ShiftTimes-JvQqAQF2.js","/assets/SkuDetails-aedua20p.js","/assets/SkuHistory-BQKI4GOK.js","/assets/Skus-Dtge31ID.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CLtg4d6S.js","/assets/Staff-DBvJnd93.js","/assets/StaffListAtCheck-DPZta8li.js","/assets/StatusBadge-DTrUS0tE.js","/assets/StatusBandsModal-COLBwCzX.js","/assets/TargetGoal-DrJ5Zuhb.js","/assets/Targets-B1ic6Q4k.js","/assets/TaskerResults-CVvJ8FC0.js","/assets/TaskerSettings-Cak1hHtT.js","/assets/Tasks-Dx84Yqqc.js","/assets/TechAnalytics-ia2ftM5c.js","/assets/TechArchive-CYxMAVII.js","/assets/TechCells-vqm8SlFC.js","/assets/TechEntry-dcU5QuCG.js","/assets/TechJournal-DHXEcCuU.js","/assets/TechProblems-DaAQWbIR.js","/assets/TechReport-CmYQcIZQ.js","/assets/TechStandards-DGcF1BeT.js","/assets/TgProfile-2DDGlBja.js","/assets/TimeWheelPicker-kcWrBUE-.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-gYH2dc6d.js","/assets/TrelloAnalytics-DbTaE1lJ.js","/assets/TrelloSettings-CnyS1rsK.js","/assets/TrendChart-BUFrHpVU.js","/assets/TripleSpeedometer-CJdr5hDQ.js","/assets/Trudoyomkost-5wVXEDSp.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-jZOQ8I31.js","/assets/UsersManagement-CAqwyrLD.js","/assets/VerifixPage-DDlKZ576.js","/assets/VerifixParity-BvZVA7bQ.js","/assets/VfxApiMap-DSW148uA.js","/assets/VfxDictionaries-Cu8K7yyp.js","/assets/VfxEmployees-Bht5ur-1.js","/assets/VfxHrMoves-DBT3x_rc.js","/assets/VfxJobs-DY_FlKaV.js","/assets/VfxPhoto-BGph2XPK.js","/assets/VfxShifts-brTxv3Wy.js","/assets/VfxState-CWDUq7VG.js","/assets/VfxTimebooks-2HuSqbdg.js","/assets/VfxTimesheet-D9asvqw8.js","/assets/WatchProgress-BLTmB5EY.js","/assets/WebLogin-g1oGMZnf.js","/assets/WorkersAttendance-DP_2oboR.js","/assets/WorkersComposition-CUhG8ihT.js","/assets/WorkersMovements-C1uUCPgL.js","/assets/WorkersPage-dZaHUida.js","/assets/Zagruzka-DtgyGnnG.js","/assets/ZagruzkaCell-DZEssXzX.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CKKmQQ1u.js","/assets/api-DY8b1hCV.js","/assets/appealTask-CE-iRasq.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CN8H6yMv.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-0bIbZq99.js","/assets/broadcastTree-WsPE1Bpo.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-CxiAac6G.js","/assets/categories-CrxeAXCc.js","/assets/cellMoveRefusal-DBlPdscs.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-lccVu8M8.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BK9noaDa.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-C6yudc1W.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-CHxOjLqk.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BXkBULKM.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BBnmDguJ.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CYHyz1ZZ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BKNuSDbW.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Cykzosz1.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Vw1_OqbM.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DF4-BOwu.js","/assets/s1-BkWyeFmj.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s5-BaAXzJjr.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CblaNo-b.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-xYJYCqCE.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-grikeBU1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-TRcz85nG.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CRQX0viX.js","/assets/useMutation-BSlSm5kl.js","/assets/useOpenParam-C-BOq4EW.js","/assets/useStatusBands-BA-X6NYd.js","/assets/useUrlScope-CoxZUBcP.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-DLEt-5Ar.js","/assets/uz_cyrl-BjXaMQiQ.js","/assets/vfx-DEMaNIgi.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-94wwBAUV.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
