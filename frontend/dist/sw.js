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

const BUILD = "2026-12-05T11:33:21.950Z";
const PRECACHE = ["/","/assets/AdminPage-05K-ecfS.js","/assets/AdminTabs-DdYX2omh.js","/assets/AiKeys-BbtueIzc.js","/assets/AnalysisBoard-BJbe8LH-.js","/assets/ApiAccess-C5ehpabB.js","/assets/AppLauncher-DLFUYq4O.js","/assets/Arc-Dww44q0y.js","/assets/Assessment-B5KWb0f1.js","/assets/AssessmentGrade-CoWuVczI.js","/assets/AssessmentList-CIUiuPO4.js","/assets/Assistant-Ds67mPyg.js","/assets/AttendanceCleanup-B4aA-a3J.js","/assets/AttendanceUpload-DRTDJI8f.js","/assets/AuditTable-CRGbQxz1.js","/assets/Audits-DypKzSTN.js","/assets/BolimsModal-Po3fR3nh.js","/assets/Brak-DkNEd1P9.js","/assets/BrigadirProfile-ZkL99JF4.js","/assets/BrigadirsKpi-B3S9DISz.js","/assets/Broadcast-nJ7CGtFS.js","/assets/BroadcastReceivers-BYH74kU_.js","/assets/BroadcastRecord-CXPKuo7O.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-907TG3p1.js","/assets/CategoryLegendModal-Co1mEzhm.js","/assets/CellConcerns-ByJGSq3W.js","/assets/CellDetails-Cn1QrBhV.js","/assets/CellFormModal-BYFj5vJn.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-V7pDHLAB.js","/assets/Cells-DDnRVhdf.js","/assets/ColumnFilter-BDlm64KS.js","/assets/ColumnsPicker-B9kCuMW0.js","/assets/CommentsModal-Cayb8xpI.js","/assets/ComparisonTable-BoqwI7OH.js","/assets/Concerns-C1Z5JaEj.js","/assets/ConcernsPieces-YcFFB0Rw.js","/assets/ContainerBolims-B6BuE81h.js","/assets/ContainerFlow-CFCtROsw.js","/assets/ContainerTotalsCard-BpF34irN.js","/assets/Containers-qKnf6iya.js","/assets/CountStepper-D773ABiW.js","/assets/Daily-D8E_mXJi.js","/assets/DataSources-bfyas4EP.js","/assets/DataTable-CGqJBF3B.js","/assets/DateRangePicker-D0XYVNJX.js","/assets/DayReportView-DpGIaa9G.js","/assets/DayStepper-CvjNuglw.js","/assets/DayStrip-sc5tBb7d.js","/assets/DbBackup-urNXgXZJ.js","/assets/Defects-ipJpd9hh.js","/assets/DemoWorld-DFg4mjGI.js","/assets/DifferenceBreakdown-xvSwrgoT.js","/assets/DocAudit-Clf4UPZk.js","/assets/DoneNoteModal-B5vI1Z8J.js","/assets/Downtime-Ckyu70b3.js","/assets/Education-DGkHVcvl.js","/assets/EducationLesson-Cem06wpZ.js","/assets/EmptyState-DFWkBXFa.js","/assets/Equipment-ZPkn6Ckv.js","/assets/Exam-C0pWl2Cf.js","/assets/ExamAdmin-CYnV6BRf.js","/assets/Factories-_3E4ED2d.js","/assets/FactorySelect-CNqJ78pN.js","/assets/Gamification-4Hbeoc9F.js","/assets/GroupBadge-Bjp2InKF.js","/assets/HeatmapChart-DiMHZDlr.js","/assets/HourlyContainers-Cikn8vVd.js","/assets/IdleCell-BaX_og_M.js","/assets/IdleOwners-Ds8BhfFr.js","/assets/IdleSolutions-otH8wRWO.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BMuSefzA.js","/assets/Kelish-DkBKvjjh.js","/assets/Kitchen-DZCJEXx1.js","/assets/KpiBits-Ub_IG8NO.js","/assets/KpiDeltaCard-CjQfD0-5.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-B2jCLUO0.js","/assets/LeaderAppeal-CLajjQKY.js","/assets/LeaderDailyTasks-D70ZayGO.js","/assets/LeaderDayReport-BJO9NFDU.js","/assets/LeaderNotCounting-CIZyPnFK.js","/assets/LeaderTasksAdmin-BS-ZdtxP.js","/assets/LeaderUnitReport--V6dVHgu.js","/assets/Leaderboard-BUo0algu.js","/assets/Leaders-eXgk4Fev.js","/assets/LeadersKpi-DqLt4W1m.js","/assets/Lightbox-Bky30EJF.js","/assets/LiveOverview-Cy0dYiM3.js","/assets/Login-CJNMg5z7.js","/assets/Logs-CCqI-w1z.js","/assets/LostWorkers-yODtGutC.js","/assets/NotFound-CgBuDYpc.js","/assets/Notifications-C24sU4qf.js","/assets/NotionTasks-CojIFMOt.js","/assets/NotionTrackerSettings-CC5T-E80.js","/assets/Ontime-BNpSclbQ.js","/assets/OrgChart-D6Xb0Cna.js","/assets/Ovens-D3JEDTFa.js","/assets/OvensSettings-Dk0JvvbN.js","/assets/Overview-DjyWz3fz.js","/assets/OwnerChip-DEQnT_Pp.js","/assets/Pagination-B8yWQfGg.js","/assets/People-GkAlfFjd.js","/assets/PerenaladkaFactTable-C5PpDcJN.js","/assets/Permissions-BMG4bh5A.js","/assets/PersonCard-BUTdDjBk.js","/assets/PersonTile-B2OwvQ3T.js","/assets/PlanFulfillment-DTWFJhdY.js","/assets/Production-XTFHtJzW.js","/assets/ProductionUpload-B0Z6hQ_j.js","/assets/Profile-Cjh2piY2.js","/assets/ProfileAvatar-kq6-K7Sx.js","/assets/ProfilesManagement-CCD__gs-.js","/assets/ProofCamera-5joxrZBG.js","/assets/ProofPhoto-wpBMRojH.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-BjGyIV4o.js","/assets/RawRows-BgqvjWtT.js","/assets/Reports-CoVi0Zz5.js","/assets/RequestStateChip-cy7T_8E6.js","/assets/RichTextEditor-DXr0XJVM.js","/assets/SaveState-CL5uh249.js","/assets/SdPanelSettings-B_x0bC99.js","/assets/SearchInput-9glEEM3C.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-Dipl35Fe.js","/assets/ShiftDaily-Dd2BXP09.js","/assets/ShiftTimes-19A3ozSC.js","/assets/SkuDetails-DxKC-t4C.js","/assets/SkuHistory-jgngQiF9.js","/assets/Skus-CmPEqDEy.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-DWNxuDWd.js","/assets/Staff-D_tNrZyt.js","/assets/StaffListAtCheck-DFLpdkXl.js","/assets/StatusBadge-D0Rxwg9V.js","/assets/StatusBandsModal-CrUBwUBd.js","/assets/TargetGoal-GU6UCbRF.js","/assets/Targets-CnGBPgkW.js","/assets/TaskerResults-BJi02lLZ.js","/assets/TaskerSettings-D-LjJ5Xl.js","/assets/Tasks-BJp36FDM.js","/assets/TechAnalytics-CjnjzAi9.js","/assets/TechArchive-rHP3NsD5.js","/assets/TechCells-t3hxqGtR.js","/assets/TechEntry-DsyTBQau.js","/assets/TechJournal-CnNhZf1d.js","/assets/TechProblems-DcAiyihr.js","/assets/TechReport-BPRSr-PM.js","/assets/TechStandards-CGripje1.js","/assets/TgProfile-C_my-4rm.js","/assets/TimeWheelPicker-CKHKng6e.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-BFTurExm.js","/assets/TrelloAnalytics-JP0lFLS2.js","/assets/TrelloSettings-l7pBwkBP.js","/assets/TrendChart-rBYE7wH5.js","/assets/TripleSpeedometer-Dehdd0vD.js","/assets/Trudoyomkost--4eQwjvn.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BZhAwR61.js","/assets/UsersManagement-CcBORw0G.js","/assets/VerifixPage-1OHct3JJ.js","/assets/VerifixParity-J_6BrD03.js","/assets/VfxApiMap-BXqZaw6J.js","/assets/VfxDictionaries-Dyghv4RH.js","/assets/VfxEmployees-DtN02c5H.js","/assets/VfxHrMoves-D8gTw-4i.js","/assets/VfxJobs-4_ySNTdU.js","/assets/VfxPhoto-CJ7WJKzc.js","/assets/VfxShifts-DRXacEMa.js","/assets/VfxState-BqyoIN4l.js","/assets/VfxTimebooks-DETPJV6y.js","/assets/VfxTimesheet-w9U2H1WQ.js","/assets/WatchProgress-wrLitqGj.js","/assets/WebLogin-Bzkhyt0E.js","/assets/WorkersAttendance-BEB4uMha.js","/assets/WorkersComposition-dfG21Oe1.js","/assets/WorkersMovements-kQ5BUyq1.js","/assets/WorkersPage-DOBN0Yw7.js","/assets/Zagruzka-DsaCK4-F.js","/assets/ZagruzkaCell-Dkrm2ewr.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-3eckrY-G.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-pbu-OhVq.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-RGZswMte.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BgPeaSp8.js","/assets/broadcastTree-BvKLHKyd.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DZspyB9w.js","/assets/categories-DbpKxxRE.js","/assets/cellMoveRefusal-Bp5c-8ds.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CNWkpyEc.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Ds3kt9Xk.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-BAOVvNp2.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BjtXeXHe.js","/assets/index-CPr9O8rC.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BrCbaY-Y.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DWHGuHvm.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BSHUzwLZ.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-D4MFIYN0.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-D_2BTAgn.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-7PbQH4ka.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-YsyFVuUi.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-rEuUMK4r.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D1l-jIUR.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-wCH5AdMf.js","/assets/useMutation-2GtI4NOB.js","/assets/useOpenParam-Vuro5VBL.js","/assets/useStatusBands-C-K7fXH9.js","/assets/useUrlScope-O3eGlx7t.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-BnAFMxou.js","/assets/uz_cyrl-oWDHqr3r.js","/assets/vfx-iPke4mHb.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Bkec9-Zu.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
