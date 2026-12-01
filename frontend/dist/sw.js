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

const BUILD = "2026-12-01T09:13:31.635Z";
const PRECACHE = ["/","/assets/AdminPage-BinR58aW.js","/assets/AdminTabs-DJuS3MOy.js","/assets/AiKeys-B11D0uUu.js","/assets/AnalysisBoard-DuEXs9Se.js","/assets/ApiAccess-CuqaXe-l.js","/assets/AppLauncher-CD8WT7a_.js","/assets/Arc-CWhzsHL4.js","/assets/Assessment-1goyaJeU.js","/assets/AssessmentGrade-DHB8mwI8.js","/assets/AssessmentList-HFDAccFu.js","/assets/Assistant-C3NXKEXh.js","/assets/AttendanceCleanup-C4yb9Js4.js","/assets/AttendanceUpload-DQ8IKFBW.js","/assets/AuditTable-BwEzThcK.js","/assets/Audits-CA5aNxTQ.js","/assets/BolimsModal-kVTs1yiJ.js","/assets/BrigadirProfile-QW0WPsHZ.js","/assets/BrigadirsKpi-DwDQoaIf.js","/assets/Broadcast-C8__r6zO.js","/assets/BroadcastReceivers-vOX5nwHv.js","/assets/BroadcastRecord-BipCxaCJ.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-DrUrA6EY.js","/assets/CategoryLegendModal-BsnepIwM.js","/assets/CellConcerns-B31-lJyd.js","/assets/CellDetails-DaV4sNE7.js","/assets/CellFormModal-BG5Xa7nG.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-C4BnVrOI.js","/assets/Cells-PS4Rx8bQ.js","/assets/ColumnFilter-ByvUBTRf.js","/assets/ColumnsPicker-09Vj3y2_.js","/assets/CommentsModal-BbXkXvID.js","/assets/ComparisonTable-Do3AzELv.js","/assets/Concerns-BXc_Ui_G.js","/assets/ConcernsPieces-BvSc9M5r.js","/assets/ContainerBolims-C-xfAFdr.js","/assets/ContainerFlow-CpStVi93.js","/assets/ContainerTotalsCard-Ckli9t1W.js","/assets/Containers-D2xwR8oS.js","/assets/CountStepper-IcCuYyZP.js","/assets/Daily-C1rhKnD0.js","/assets/DataSources-B0YoD3kn.js","/assets/DataTable-C8AWnCJI.js","/assets/DateRangePicker-BnnQNKh4.js","/assets/DayReportView-CCTbBpXz.js","/assets/DayStepper-DFx65Nbm.js","/assets/DayStrip-v1kziD2g.js","/assets/DbBackup-Bb9XM-_7.js","/assets/Defects-BOuiApIb.js","/assets/DemoWorld-DlWOqNfW.js","/assets/DifferenceBreakdown-6p7qOt2t.js","/assets/DocAudit-Dtq8KTe6.js","/assets/DoneNoteModal-W-m8rOY4.js","/assets/Downtime-BqnXHcKS.js","/assets/Education-DYxcUWcS.js","/assets/EducationLesson-BA0xksWZ.js","/assets/EmptyState-BcNsFb5M.js","/assets/Equipment-D1heTZyN.js","/assets/Exam-DUdGHMme.js","/assets/ExamAdmin--cWHOkEq.js","/assets/Factories-DpE51CW_.js","/assets/FactorySelect-BsZvKY7b.js","/assets/Gamification-M_RH-48Z.js","/assets/GroupBadge-ZcL4w08i.js","/assets/HeatmapChart-B1A4sX-U.js","/assets/HourlyContainers-XgOO-gPo.js","/assets/IdleCell-B0YFvMf_.js","/assets/IdleOwners-BuqdHn27.js","/assets/IdleSolutions-Z6uv9SWi.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-DJObtkq8.js","/assets/Kelish-BlIqxuv2.js","/assets/Kitchen-BKvVG4gp.js","/assets/KpiBits-CRugLLD-.js","/assets/KpiDeltaCard-BAyp8lTH.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-DCmDhhDf.js","/assets/LeaderAppeal-CNPpgxYj.js","/assets/LeaderDailyTasks-D6PKPB3d.js","/assets/LeaderDayReport-B03fpBQK.js","/assets/LeaderNotCounting-BmfbjJSB.js","/assets/LeaderTasksAdmin-gs2Zlm2o.js","/assets/LeaderUnitReport-bVwbF0pn.js","/assets/Leaderboard-CPP3Zieh.js","/assets/Leaders-D5XS35Lz.js","/assets/LeadersKpi-BQ6XYiiU.js","/assets/Lightbox-DbUx445V.js","/assets/LiveOverview-BUwATfyI.js","/assets/Login-gdIwmMDw.js","/assets/Logs-DuP3lMDx.js","/assets/LostWorkers-DA-ntLtJ.js","/assets/NotFound-Bdz096A7.js","/assets/Notifications-CyxjNmXv.js","/assets/NotionTasks-tD9kd9s1.js","/assets/NotionTrackerSettings-Dx7ygi6M.js","/assets/Ontime-Bz3IEzzg.js","/assets/OrgChart-C4gC2xw2.js","/assets/Ovens-KhFk7Ooz.js","/assets/OvensSettings-D-3x21Kv.js","/assets/Overview-B63IJSQD.js","/assets/OwnerChip-CF4cu7Wn.js","/assets/Pagination-D9V05leJ.js","/assets/People-BitQDHcA.js","/assets/PerenaladkaFactTable-B5PWtLZ4.js","/assets/Permissions-DhnqRF59.js","/assets/PersonCard-CzMu2ACz.js","/assets/PlanFulfillment-_-i3l0MU.js","/assets/Production-7hKUSYQL.js","/assets/ProductionUpload-ymq0uCup.js","/assets/Profile-nzNknE0I.js","/assets/ProfileAvatar-DJh3FQrn.js","/assets/ProfilesManagement-CknxBkly.js","/assets/ProofCamera-an5ZthXS.js","/assets/ProofPhoto-6zJYq3Gu.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-Ds51un2o.js","/assets/RawRows-C3yH-ZVl.js","/assets/Reports-D96HHMl8.js","/assets/RequestStateChip-Cxu8-qH6.js","/assets/RichTextEditor-CXShXCbw.js","/assets/SaveState-DlHTUubO.js","/assets/SdPanelSettings-BFMtqvhM.js","/assets/SearchInput-qjkVcn8N.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-Ber8N0RP.js","/assets/ShiftDaily-BGkI-_kl.js","/assets/ShiftTimes-DPy3xunC.js","/assets/SkuHistory-DDnciq5k.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-CyGOA9LG.js","/assets/StaffListAtCheck-CThrNlvn.js","/assets/StatusBadge-B1coDB7p.js","/assets/StatusBandsModal-j_CpYnmj.js","/assets/TargetGoal-CTYACkrC.js","/assets/Targets-By_rjoXX.js","/assets/TaskerSettings-2ZXDczzM.js","/assets/Tasks-KXNk1HdT.js","/assets/TgProfile-D6eikMwx.js","/assets/TimeWheelPicker-BlIvG3EX.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CvkQhpbi.js","/assets/TrelloAnalytics-3nxG-WSQ.js","/assets/TrelloSettings-CCtnxkJd.js","/assets/TrendChart-CHQqfM-v.js","/assets/TripleSpeedometer-8uwS9dC2.js","/assets/Trudoyomkost-CzBQ1xEi.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-DYk9HEga.js","/assets/UsersManagement-CDtZ4JU6.js","/assets/VerifixPage-CUo349hM.js","/assets/VerifixParity-C2GXM40w.js","/assets/VfxApiMap-DU2Jtghq.js","/assets/VfxDictionaries-Bk-YuiMr.js","/assets/VfxEmployees-DaI52PE-.js","/assets/VfxHrMoves-ABYlhPmG.js","/assets/VfxJobs-_z3agYBq.js","/assets/VfxPhoto-CpBVIhsw.js","/assets/VfxShifts-D0ZILy4s.js","/assets/VfxState-D3021RAw.js","/assets/VfxTimebooks-yBnlW_jC.js","/assets/VfxTimesheet-CxtB0Qpq.js","/assets/WatchProgress-DKixdEBl.js","/assets/WebLogin-ColIhvR4.js","/assets/WorkersAttendance-Ctl2iAr9.js","/assets/WorkersComposition-H5P9un9j.js","/assets/WorkersMovements-BtoonCTT.js","/assets/WorkersPage-Sg4rzB_X.js","/assets/Zagruzka-4R_bVpfQ.js","/assets/ZagruzkaCell-CN5wxnyO.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CXecfWEi.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-OmY6vUGw.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-liAyhq63.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BL-SEwuk.js","/assets/broadcastTree-Cldq0J7k.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Djx_-921.js","/assets/categories-CHhuni5-.js","/assets/cellMoveRefusal-DiPT8wmY.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CeVk00yb.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Cdfw01Zy.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-CnLmqgBx.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CHwBFg0z.js","/assets/index-N8YYsvcm.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BB0Xh6iw.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DK3T_Rfp.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CwLd_mV6.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CB8ixMKi.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-CkWlJr-e.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Cd0QXf5n.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Dm47aFji.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BZgPj3kY.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BWEw50xf.js","/assets/useMutation-BqgPZHC-.js","/assets/useOpenParam-BNnj4Mt9.js","/assets/useStatusBands-HjUN_Py-.js","/assets/useUrlScope-DERMrNtS.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-Bn3ZvCYS.js","/assets/uz_cyrl-sQhYWFfK.js","/assets/vfx-Bo1HWXyi.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-Cec4ebBz.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
