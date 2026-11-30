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

const BUILD = "2026-11-30T13:23:30.253Z";
const PRECACHE = ["/","/assets/AdminPage-Cqcyfxn3.js","/assets/AdminTabs-BX1V1Fai.js","/assets/AiKeys-C7QLSXA6.js","/assets/AnalysisBoard-BxdOrsja.js","/assets/ApiAccess-CQ5OsTQ8.js","/assets/AppLauncher-C4Qjii-0.js","/assets/Arc-CZFUWshE.js","/assets/Assessment-Drg0AWTA.js","/assets/AssessmentGrade-DKYM_JWa.js","/assets/AssessmentList-Du2p5wi-.js","/assets/Assistant-CL-o3tNm.js","/assets/AttendanceCleanup-D7LD99W9.js","/assets/AttendanceUpload-VqP3xDdk.js","/assets/AuditTable-C-9HftFp.js","/assets/Audits-BsmV4Qun.js","/assets/BolimsModal-kgIubmDC.js","/assets/BrigadirProfile-DuQwKiaF.js","/assets/BrigadirsKpi-Dw9k4dTS.js","/assets/Broadcast-DsR63xuQ.js","/assets/BroadcastReceivers-B5pVRKq9.js","/assets/BroadcastRecord-urcadfEj.js","/assets/Button-E890RfLr.js","/assets/CatLockNotice-CmZyGfns.js","/assets/CategoryLegendModal-DtviAtls.js","/assets/CellConcerns-ZgQ3By8T.js","/assets/CellDetails-C7DgaY-K.js","/assets/CellFormModal-BrO3zcfq.js","/assets/CellIdent-DZopPKsI.js","/assets/CellLink-DlfFWhGM.js","/assets/Cells-CoQEF2CO.js","/assets/ColumnFilter-DP6w_iwk.js","/assets/ColumnsPicker-GXKqp9GU.js","/assets/CommentsModal-BAvjyWo3.js","/assets/ComparisonTable-PpL9zMKm.js","/assets/Concerns-bZY5mkh8.js","/assets/ConcernsPieces-CW0ftvf-.js","/assets/ContainerBolims-jJKtaQVF.js","/assets/ContainerFlow-Bg3jyGq5.js","/assets/ContainerTotalsCard-Bcwfu0yl.js","/assets/Containers-DV7fQCrl.js","/assets/CountStepper-BqrwR3LK.js","/assets/Daily-D2eZ2OZB.js","/assets/DataSources-IvSrya8j.js","/assets/DataTable-DRgqp_xl.js","/assets/DateRangePicker-BVUjlBgM.js","/assets/DayReportView-Bm11UWt2.js","/assets/DayStepper-CRaPMt3t.js","/assets/DayStrip-ClKOxpYE.js","/assets/DbBackup-DENeoXrH.js","/assets/Defects-BfHZ0p77.js","/assets/DemoWorld-Cr9oZ-ms.js","/assets/DifferenceBreakdown-h19HtymO.js","/assets/DocAudit-O3oextAW.js","/assets/DoneNoteModal-Dlk49WKa.js","/assets/Downtime-CvMwMsna.js","/assets/Education-C8VvbzpA.js","/assets/EducationLesson-Cy61TO87.js","/assets/EmptyState-CHf88E_j.js","/assets/Equipment-COCIbEN2.js","/assets/Exam-SKQDjkO4.js","/assets/ExamAdmin-BS51wbTn.js","/assets/Factories-BgCKWfNL.js","/assets/FactorySelect-Dgrk9TRr.js","/assets/Gamification-DJ0H3Zwt.js","/assets/GroupBadge-DPW3Qep2.js","/assets/HeatmapChart-BRTjGDy0.js","/assets/HourlyContainers-CGAaJN7g.js","/assets/IdleCell-bxcX6_fF.js","/assets/IdleOwners-BwSDLW2B.js","/assets/IdleSolutions-C7_AW-fi.js","/assets/KPICard-DV4lgL0l.js","/assets/Kaizen-B6buUYGB.js","/assets/Kelish-BIw331b-.js","/assets/Kitchen-BOhpibe3.js","/assets/KpiBits-DUzurwxt.js","/assets/KpiDeltaCard-ESitKRWX.js","/assets/LangTextInput-_jGieATw.js","/assets/Layout-BmK7De4D.js","/assets/LeaderAppeal-5xK5KZM0.js","/assets/LeaderDailyTasks-BkMK01Ti.js","/assets/LeaderDayReport-fmP8znQJ.js","/assets/LeaderNotCounting-CuHH9JHb.js","/assets/LeaderTasksAdmin-yw6vcpbv.js","/assets/LeaderUnitReport-BpvUkkvI.js","/assets/Leaderboard-Dd0PhmDS.js","/assets/Leaders-mVNGh_8u.js","/assets/LeadersKpi-DDpwFnb-.js","/assets/Lightbox-D5-Oc_7P.js","/assets/LiveOverview-DnuE28uY.js","/assets/Login-CgLQUNZ9.js","/assets/Logs-Doyw-H20.js","/assets/LostWorkers-C78smVk4.js","/assets/NotFound-D2JkLiAl.js","/assets/Notifications-CC2L5HqJ.js","/assets/NotionTasks-CLB7fpLn.js","/assets/NotionTrackerSettings-DMI5LUYH.js","/assets/Ontime-RoFBubxY.js","/assets/OrgChart--kDpITSm.js","/assets/Ovens-D0qWFWh3.js","/assets/OvensSettings-BxDa_QJA.js","/assets/Overview-sjekNSqY.js","/assets/OwnerChip-BYNVdo4B.js","/assets/Pagination-F7hMuo4P.js","/assets/People-BkCdGMaV.js","/assets/PerenaladkaFactTable-Bt7fIMJj.js","/assets/Permissions-i58bmxWL.js","/assets/PersonCard-C6vAdUAB.js","/assets/PlanFulfillment-7KxZXzz1.js","/assets/Production-BQgIJNP7.js","/assets/ProductionUpload-D1XhTarn.js","/assets/Profile-CwQ2eT_N.js","/assets/ProfileAvatar-dtKwH2Ms.js","/assets/ProfilesManagement-Clw31axT.js","/assets/ProofCamera-Cpy64jfF.js","/assets/ProofPhoto-d0q6IAkU.js","/assets/QtyCell-C_PMPvYv.js","/assets/Quality-BL43WOMF.js","/assets/RawRows-CgFqr1bE.js","/assets/Reports-D53FG6iY.js","/assets/RequestStateChip-psw8s5Rj.js","/assets/RichTextEditor-BSqagccL.js","/assets/SaveState-CMD-NG2p.js","/assets/SdPanelSettings-D3vdG7FZ.js","/assets/SearchInput-D_6S5LRW.js","/assets/SeasonalityHeatmap-CU5zB0T-.js","/assets/SegmentedToggle-CABt_XE6.js","/assets/SetupTimes-Bd_DgCZX.js","/assets/ShiftDaily-CZxnt1pz.js","/assets/ShiftTimes-BETpVwCF.js","/assets/SkuHistory-DjBjxYAp.js","/assets/SortableList-BtUUSyqL.js","/assets/Staff-BO6F3hwj.js","/assets/StaffListAtCheck-BHg1LalN.js","/assets/StatusBadge-sHzsj3D-.js","/assets/StatusBandsModal-D7XWwziQ.js","/assets/TargetGoal-Dj2e44L2.js","/assets/Targets-BvoRIpSG.js","/assets/TaskerSettings-Bc0PuO2e.js","/assets/Tasks-D_42Cur0.js","/assets/TgProfile-BMlDoKgj.js","/assets/TimeWheelPicker-jMUb4CNI.js","/assets/Tooltip-BbXv_zhl.js","/assets/TranslationsEditor-CBYPrPL3.js","/assets/TrelloAnalytics-Brtsl3Yc.js","/assets/TrelloSettings-CqxhXWI1.js","/assets/TrendChart-BbOtxFn3.js","/assets/TripleSpeedometer-v3kkL5M5.js","/assets/Trudoyomkost-CPRdZe4z.js","/assets/UploadDropzone-Mq1LHVpt.js","/assets/UsersActivity-B97R6m4T.js","/assets/UsersManagement-BzoSHcoN.js","/assets/VerifixPage-KlibtBAf.js","/assets/VerifixParity-BKxprCAp.js","/assets/VfxApiMap-2ORolxE2.js","/assets/VfxDictionaries-DB_FjPIL.js","/assets/VfxEmployees-BbpFA_Vn.js","/assets/VfxHrMoves-B3Q8U3gp.js","/assets/VfxJobs-X-2FJw4-.js","/assets/VfxPhoto-xG5gsvAd.js","/assets/VfxShifts-DOgnedA2.js","/assets/VfxState-gpu9RPZe.js","/assets/VfxTimebooks-G4VAgxtv.js","/assets/VfxTimesheet-BhoTCDOJ.js","/assets/WatchProgress-B9ipJY7y.js","/assets/WebLogin-eUOwlkcc.js","/assets/WorkersAttendance-58maLpI4.js","/assets/WorkersComposition-D9NfXI4M.js","/assets/WorkersMovements-BISrewUh.js","/assets/WorkersPage-Bf1qxHfD.js","/assets/Zagruzka-BunpW4T2.js","/assets/ZagruzkaCell-DrEumjyk.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CRyBBaFb.js","/assets/api-Dcc5OxyP.js","/assets/appealTask--9uSJsJ9.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DFbgpY1s.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CeacLd2p.js","/assets/broadcastTree-jdm8vKWK.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-B_Uje71H.js","/assets/categories-BY8nXYbL.js","/assets/cellMoveRefusal-BakRZ2sI.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BtP7xOhq.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DoJ6zZB-.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Cg2pAQ-T.js","/assets/flowUtil-BN5pd3qk.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-zqno4rIY.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CBnIYU6C.css","/assets/index-ZBLK8mn0.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BpBX6wCJ.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-CkioGbH_.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-BB_nPTvb.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-DJOBIDMJ.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-C32HxE2G.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B6arCFFu.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-ChJoaMLv.js","/assets/ru-BEPZrsxe.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Dd-HFLGf.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Eq6Whtmg.js","/assets/trelloUtil-Dffum-fY.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DaMNJJ1P.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-0vwIoPTc.js","/assets/useMutation-BM-NMtK_.js","/assets/useOpenParam-D10GEf-C.js","/assets/useStatusBands-CGrXAX4h.js","/assets/useUrlScope-BHBYjITb.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-Wq-jZzid.js","/assets/uz_cyrl-DFFOnH2e.js","/assets/vfx-Bmno-Q3y.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DNBi4nwN.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
