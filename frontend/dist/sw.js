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

const BUILD = "2026-12-08T05:35:51.431Z";
const PRECACHE = ["/","/assets/AdminPage-dJ_FwMgr.js","/assets/AdminTabs-DvbHa4-Z.js","/assets/AiKeys-DD_1pZWt.js","/assets/AnalysisBoard-el5aV5rC.js","/assets/ApiAccess-By9mnmZ2.js","/assets/AppLauncher-HhkaHya2.js","/assets/Arc-oqKfMzkk.js","/assets/Assessment-Bec8WxIw.js","/assets/AssessmentGrade-DleiZ-rh.js","/assets/AssessmentList-C2ESEnuQ.js","/assets/Assistant-CNrqXELz.js","/assets/AttendanceCleanup-Dy-pivuw.js","/assets/AttendanceUpload-BKqP2TXf.js","/assets/AuditTable-C41-bgAG.js","/assets/Audits-BRLOcFs-.js","/assets/BolimsModal-C-3n2i3Z.js","/assets/Brak-JE_EN-yx.js","/assets/BrigadirProfile-LRhX-JDK.js","/assets/BrigadirsKpi-BJKQrovV.js","/assets/Broadcast-B1HoPQDr.js","/assets/BroadcastReceivers-DTLYHskh.js","/assets/BroadcastRecord-IjU4SbJs.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-B1mdSw-O.js","/assets/CategoryLegendModal-BE86l-gN.js","/assets/CellConcerns-yx37IXGY.js","/assets/CellDetails-Bab8kfKN.js","/assets/CellFormModal-BxPQizuq.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-BToCm2x2.js","/assets/Cells--Fvc0T_C.js","/assets/ColumnFilter-BSyB0XuT.js","/assets/ColumnsPicker-CaTC6r10.js","/assets/CommentsModal-Bb-T39lN.js","/assets/ComparisonTable-BNO4DjoQ.js","/assets/Concerns-CBeyTpji.js","/assets/ConcernsPieces-Dfnymh0D.js","/assets/ContainerBolims-BF5r7anM.js","/assets/ContainerFlow-BR60ghl9.js","/assets/ContainerTotalsCard-CG_D2ZK2.js","/assets/Containers-Dkibqcev.js","/assets/CountStepper-BKGSYEiK.js","/assets/Daily-CPCyOcRD.js","/assets/DataSources-DqCbrTg1.js","/assets/DataTable-qQ6k0w8F.js","/assets/DateRangePicker-CKWmN_9z.js","/assets/DayReportView-DrKsC3IR.js","/assets/DayStepper-Dvm96_cQ.js","/assets/DayStrip-Jl0de7Fs.js","/assets/DbBackup-Cz5HX-FJ.js","/assets/Defects-CLYG7YnG.js","/assets/DemoWorld-B4fBI7cq.js","/assets/DifferenceBreakdown-B_mhHpki.js","/assets/DocAudit-B-GfsRKX.js","/assets/DoneNoteModal-Zjwb4aXk.js","/assets/Downtime-h36-CfNn.js","/assets/Education-D6ak3SVY.js","/assets/EducationLesson-BdcWHIMG.js","/assets/EmptyState-ChzHZVio.js","/assets/Equipment-D2uD8qOz.js","/assets/EquipmentClean-BVHFsrEj.js","/assets/Exam-Da3RfGqe.js","/assets/ExamAdmin-BMGXvlKv.js","/assets/Factories-HmsnvXWT.js","/assets/FactorySelect-DiO6HebX.js","/assets/Gamification-DnvNMv8X.js","/assets/GroupBadge-CUA8RKa4.js","/assets/HeatmapChart-xauhEThf.js","/assets/HourlyContainers-C_6mUvlw.js","/assets/IdleCell-DYSt20en.js","/assets/IdleOwners-JmNcwUsC.js","/assets/IdleSolutions-DJsqDZzH.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-CtvrfHyh.js","/assets/Kelish-DFT8LLVg.js","/assets/Kitchen-CzIeMn4J.js","/assets/KpiBits-CHDMaywZ.js","/assets/KpiDeltaCard-30AU8f9b.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-YLr_UQDv.js","/assets/Layout-xGOHujRZ.js","/assets/LeaderAppeal-rt5ISR9P.js","/assets/LeaderDailyTasks-DCqaqxOW.js","/assets/LeaderDayReport-DdrsOwX4.js","/assets/LeaderNotCounting-CJ4S7ifh.js","/assets/LeaderTasksAdmin-DlvQOQAP.js","/assets/LeaderUnitReport-B8TwUvk_.js","/assets/Leaderboard-HFM38otJ.js","/assets/Leaders-BlhfMln3.js","/assets/LeadersKpi-BM3dvcW-.js","/assets/Lightbox-BGs6uDSk.js","/assets/LiveOverview-9oaXwSgF.js","/assets/Login-C_gWoFPY.js","/assets/Logs-Zy0897qy.js","/assets/LostWorkers-vnmjmW-a.js","/assets/NotFound-CLOuyNXv.js","/assets/Notifications-DPNiaGlM.js","/assets/NotionTasks-BLmymRiF.js","/assets/NotionTrackerSettings-DqWmgeRe.js","/assets/Ontime-BjRzRPuj.js","/assets/OrgChart-BcMav3RB.js","/assets/Ovens-BTzMJ0fB.js","/assets/OvensSettings-BYlZsaSw.js","/assets/Overview-CRCC_DvO.js","/assets/OwnerChip-Ce0LC3wy.js","/assets/Pagination-CQ2hYHzJ.js","/assets/People-BgRQiJAL.js","/assets/PerenaladkaFactTable-DdXVop1p.js","/assets/Permissions-lHV-0B7M.js","/assets/PersonCard-YWxfoOOT.js","/assets/PersonTile-D6FEyrf1.js","/assets/PlanFulfillment-oPUOB435.js","/assets/Production-D2I5agku.js","/assets/ProductionUpload-BKob8Qtg.js","/assets/Profile-D5DjB7b8.js","/assets/ProfileAvatar-Cr1iDTV4.js","/assets/ProfilesManagement-DIFw4VFX.js","/assets/ProofCamera-CzYRZ3Xa.js","/assets/ProofPhoto-BE0Ah47n.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-8KFC6oMg.js","/assets/RawRows-D2h_24bE.js","/assets/Reports-CPjhjbjb.js","/assets/RequestStateChip-QskZNDAg.js","/assets/RichTextEditor-pqfrN_F7.js","/assets/SaveState-BxQCd_-W.js","/assets/SdPanelSettings-B2RrswqO.js","/assets/SearchInput-XgLD7iW6.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DX-lvf7a.js","/assets/ShiftDaily-DlBappEO.js","/assets/ShiftTimes-DC9OJdn6.js","/assets/SkuDetails-DsfRWV97.js","/assets/SkuHistory-B6mG0PbB.js","/assets/Skus-Bqxv3ZZ_.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-VKanjNcQ.js","/assets/Staff-4jW7S50I.js","/assets/StaffListAtCheck-NtiA3bWl.js","/assets/StatusBadge-AEAbR2tZ.js","/assets/StatusBandsModal-DtJuJxG-.js","/assets/TargetGoal-fQMCMQik.js","/assets/Targets-DdkFlN5M.js","/assets/TaskerResults-DDjD8l8C.js","/assets/TaskerSettings-B8R3UUC_.js","/assets/Tasks-BAFcUK7Q.js","/assets/TechAnalytics-8jM-Jt7H.js","/assets/TechArchive-Dttlf_Yh.js","/assets/TechCells-BKDKmsL-.js","/assets/TechEntry-DP2WsYGM.js","/assets/TechJournal-B93v5H1F.js","/assets/TechProblems-CzCzuigY.js","/assets/TechReport-Bn9WO9UW.js","/assets/TechStandards-dEMwFPkE.js","/assets/TgProfile-BMcIi_F5.js","/assets/TimeWheelPicker-CYdLqOOb.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-DssqM-Z9.js","/assets/TrelloAnalytics-CG0f3A01.js","/assets/TrelloSettings-BJeY3z-q.js","/assets/TrendChart-ZGMV481F.js","/assets/TripleSpeedometer-Cz0JsGXZ.js","/assets/Trudoyomkost-0Dr1smVz.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-DcVftE7y.js","/assets/UsersManagement-CDL6dWVI.js","/assets/VerifixPage-BOyS2n0l.js","/assets/VerifixParity-DWHcTQjY.js","/assets/VfxApiMap-CVGgCnU4.js","/assets/VfxDictionaries-BWrAHTuy.js","/assets/VfxEmployees-Dq_safNq.js","/assets/VfxHrMoves-C9S56hUi.js","/assets/VfxJobs-DQd0CZdo.js","/assets/VfxPhoto-DFxoTPxB.js","/assets/VfxShifts-tY2PH_ty.js","/assets/VfxState-DMadLnlj.js","/assets/VfxTimebooks-BrMFmcPP.js","/assets/VfxTimesheet-D1hWWrmQ.js","/assets/WatchProgress-COGBb9Yz.js","/assets/WebLogin-C3iAjjWx.js","/assets/WorkersAttendance-DYLxSMcO.js","/assets/WorkersComposition-CSY4qxkH.js","/assets/WorkersMovements-mPJRptZ1.js","/assets/WorkersPage-CPT2vX5o.js","/assets/Zagruzka-B4qNMCpg.js","/assets/ZagruzkaCell-Dk-dx9tj.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-C87Jxgz3.js","/assets/api-DY8b1hCV.js","/assets/appealTask-BYry-e1r.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-mtdSK-N1.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D69Savg0.js","/assets/broadcastTree-yX0fdusa.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-DCnsfDvE.js","/assets/categories-DB6Pnlgg.js","/assets/cellMoveRefusal-CJq9F_Ky.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bb8O4a1j.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C8p__oVg.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-bFX529e4.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DFyQp8aY.js","/assets/index-DgrBAYJB.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BOFui87c.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-xzL4VLvQ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CCzfh9tz.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-f0qX2jqS.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CVHjZ0B2.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-C2y4znJk.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DN2WZ_1b.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BkrSeR4J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BrQRLykQ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DCOqj23p.js","/assets/useMutation-LjqKj4wG.js","/assets/useOpenParam-BnnpRsrA.js","/assets/useStatusBands-DMGSkZbs.js","/assets/useUrlScope-CpwG7nzh.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Bo4ZWrF2.js","/assets/uz_cyrl-D3qIr9oG.js","/assets/vfx-DI3R_UqX.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Dmw03h_j.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
