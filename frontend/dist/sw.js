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

const BUILD = "2026-12-03T05:42:22.730Z";
const PRECACHE = ["/","/assets/AdminPage-Dgpy-xJo.js","/assets/AdminTabs-Bbs9iKUL.js","/assets/AiKeys-8GemnC8Z.js","/assets/AnalysisBoard-r-G13zLj.js","/assets/ApiAccess-C75ecqK6.js","/assets/AppLauncher-CG6XQMCL.js","/assets/Arc-CpG8FaKb.js","/assets/Assessment-slYz-h7t.js","/assets/AssessmentGrade-CgoufAAL.js","/assets/AssessmentList-B-HneMRK.js","/assets/Assistant-kps-imuU.js","/assets/AttendanceCleanup-C-qVpOma.js","/assets/AttendanceUpload-B_BXyEVs.js","/assets/AuditTable-BO0uEZN5.js","/assets/Audits-Oj8vBFwQ.js","/assets/BolimsModal-u8YUi6CB.js","/assets/BrigadirProfile-2czED7s7.js","/assets/BrigadirsKpi-DcT0bIwD.js","/assets/Broadcast-BQ2tkQMy.js","/assets/BroadcastReceivers-BCbfAiCv.js","/assets/BroadcastRecord-7OkQQVIg.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-BNKkLJjT.js","/assets/CategoryLegendModal-Bf_SVPNt.js","/assets/CellConcerns-4NwQsR6r.js","/assets/CellDetails-DxDF1xZZ.js","/assets/CellFormModal-Cq6B4rHT.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-JOr1Unm8.js","/assets/Cells-C8llXsL3.js","/assets/ColumnFilter-BVR0xDTq.js","/assets/ColumnsPicker-CgsYDgZb.js","/assets/CommentsModal-BiyY_lIB.js","/assets/ComparisonTable-DYsM9q86.js","/assets/Concerns-BTBkroNJ.js","/assets/ConcernsPieces-CaCmK8_W.js","/assets/ContainerBolims-Beuivfeo.js","/assets/ContainerFlow-D7eIThKu.js","/assets/ContainerTotalsCard-BPYx4rf5.js","/assets/Containers-DNo_5abo.js","/assets/CountStepper-By-G7Wak.js","/assets/Daily-B_GyAS5n.js","/assets/DataSources-DjExZJF3.js","/assets/DataTable-Dd0MuhP4.js","/assets/DateRangePicker-DB6xBvTj.js","/assets/DayReportView-DhGlzlmG.js","/assets/DayStepper-BOzZRAC6.js","/assets/DayStrip-BLJmUR6w.js","/assets/DbBackup-CHSpSoGd.js","/assets/Defects-s02uE9Cz.js","/assets/DemoWorld-aXkZNYMh.js","/assets/DifferenceBreakdown-BAb7S2T2.js","/assets/DocAudit-CFyOtcjh.js","/assets/DoneNoteModal-CTu5uSrC.js","/assets/Downtime-CRYen95X.js","/assets/Education-BjBEq9SO.js","/assets/EducationLesson-XigMo7J4.js","/assets/EmptyState-PFU6gc0h.js","/assets/Equipment-bn_Iiy87.js","/assets/Exam-DwQwkRrW.js","/assets/ExamAdmin-DiT3pJe-.js","/assets/Factories-CuMwGO0R.js","/assets/FactorySelect-DmLfa9ht.js","/assets/Gamification-Bop7eT-U.js","/assets/GroupBadge-JcMDg9_5.js","/assets/HeatmapChart-bz0kdwI-.js","/assets/HourlyContainers-BMW0aVpo.js","/assets/IdleCell-CG18lTpc.js","/assets/IdleOwners-C5ort1at.js","/assets/IdleSolutions-CpuxSs5F.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-C5CsDRdG.js","/assets/Kelish-YcjbPkfV.js","/assets/Kitchen-DJ8U847-.js","/assets/KpiBits-Bosj1CnM.js","/assets/KpiDeltaCard-DQEj6eJ7.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BmPpIHQC.js","/assets/LeaderAppeal-8lRj3WZx.js","/assets/LeaderDailyTasks-BVDy4k19.js","/assets/LeaderDayReport-DTH9gG54.js","/assets/LeaderNotCounting-BIFjVaah.js","/assets/LeaderTasksAdmin-aYHXLR6J.js","/assets/LeaderUnitReport-3bWx0Or_.js","/assets/Leaderboard-DxBHuYrB.js","/assets/Leaders-Bil6XM-L.js","/assets/LeadersKpi-D7A1Biy3.js","/assets/Lightbox-C2Zq98hu.js","/assets/LiveOverview-B1U8pqrp.js","/assets/Login-BfzvIrFY.js","/assets/Logs-YTti78c8.js","/assets/LostWorkers-CAcbBp7u.js","/assets/NotFound-Cg86wrKu.js","/assets/Notifications-DhP7ewIa.js","/assets/NotionTasks-B5ojvlX1.js","/assets/NotionTrackerSettings-C1eco5Vz.js","/assets/Ontime-DGVce2NI.js","/assets/OrgChart-D1aRHong.js","/assets/Ovens-D8lqVP9A.js","/assets/OvensSettings-D6M-t_Tg.js","/assets/Overview-D0F0eGTu.js","/assets/OwnerChip-CZBKCZF0.js","/assets/Pagination-B3TKmLTa.js","/assets/People-DMeuk-UM.js","/assets/PerenaladkaFactTable-DW74PYn3.js","/assets/Permissions-DpU2w2yW.js","/assets/PersonCard-c_4fcMLx.js","/assets/PersonTile-BmpI56iT.js","/assets/PlanFulfillment-CAfkTF5W.js","/assets/Production-C1bO8RF4.js","/assets/ProductionUpload-3TczP3Om.js","/assets/Profile-D9ePoWJU.js","/assets/ProfileAvatar-CT6q11ct.js","/assets/ProfilesManagement-BmFDw3-q.js","/assets/ProofCamera-06N7L_gB.js","/assets/ProofPhoto-zDAYbWpt.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-BwxP_DEy.js","/assets/RawRows-BuVqGF_e.js","/assets/Reports-JVZYY2F7.js","/assets/RequestStateChip-D3q-evyB.js","/assets/RichTextEditor-C2LDbiTe.js","/assets/SaveState-Dvm91c0M.js","/assets/SdPanelSettings-BslzFP19.js","/assets/SearchInput-DoVAvK5n.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-DQN47VKj.js","/assets/ShiftDaily-DwgV-qbk.js","/assets/ShiftTimes-Cc9JTsSx.js","/assets/SkuDetails-DQ4JpOjQ.js","/assets/SkuHistory-r5fADFl9.js","/assets/Skus-B0SzqijX.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-DDYyVR_X.js","/assets/Staff-BMoqOvab.js","/assets/StaffListAtCheck-D8aVbLYv.js","/assets/StatusBadge-DSEo6zhz.js","/assets/StatusBandsModal-C4NmpALX.js","/assets/TargetGoal-7ATzBUoF.js","/assets/Targets-BWaWyBP2.js","/assets/TaskerResults-ak0ZrmD-.js","/assets/TaskerSettings-REP-y3OO.js","/assets/Tasks-DzfCfjyp.js","/assets/TgProfile-o-O1XB4s.js","/assets/TimeWheelPicker-eO8FKoOo.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-ZJAU5ocw.js","/assets/TrelloAnalytics-ErBEpktn.js","/assets/TrelloSettings-DrlkikS1.js","/assets/TrendChart-Cs7RQD7b.js","/assets/TripleSpeedometer-CojPq1oN.js","/assets/Trudoyomkost-DBCOS-YF.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-DIfTfX_s.js","/assets/UsersManagement-ACz8Q_3C.js","/assets/VerifixPage-D1ADeUDj.js","/assets/VerifixParity-DgW1saDA.js","/assets/VfxApiMap-BN464i7r.js","/assets/VfxDictionaries-CYRJOBdM.js","/assets/VfxEmployees-91p0AYa6.js","/assets/VfxHrMoves-Bs1aKHJJ.js","/assets/VfxJobs-Ctqjp13p.js","/assets/VfxPhoto-DoTzNuKi.js","/assets/VfxShifts-B1iUkSJR.js","/assets/VfxState-D2811ayn.js","/assets/VfxTimebooks-DXe_OMel.js","/assets/VfxTimesheet-C7ggMfUW.js","/assets/WatchProgress-DF58zs5z.js","/assets/WebLogin-BB0R8G09.js","/assets/WorkersAttendance-DeEVnZqj.js","/assets/WorkersComposition-CQIwg8dD.js","/assets/WorkersMovements-DkuP78-r.js","/assets/WorkersPage-B1VcgUyv.js","/assets/Zagruzka-C2jU3Ch3.js","/assets/ZagruzkaCell-BPQft39o.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-Ck9in7zs.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-BgR_8dUe.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BDwwwZ8K.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D9MqdjJb.js","/assets/broadcastTree-avRhiSbr.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CCTavxQM.js","/assets/categories-C8vU0YXl.js","/assets/cellMoveRefusal-BMq6rAda.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DX5UbObQ.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-CZ4_BVQq.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C9zDcSza.js","/assets/index-DenjhHiC.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard--a_OCm0e.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-B9xided3.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BkDNX4eD.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-COIV2Iaz.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-CVLI9VF2.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-XgNKSVc5.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-v-Wbnfa9.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-C8RVo3ev.js","/assets/useMutation-5BSmOs_3.js","/assets/useOpenParam-CJEEDem1.js","/assets/useStatusBands-Bn4QVi1J.js","/assets/useUrlScope-D0WLb_dl.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-u8K70Y4y.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-h1XkHZ6s.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
