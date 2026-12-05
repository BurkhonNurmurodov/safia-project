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

const BUILD = "2026-12-05T09:50:59.855Z";
const PRECACHE = ["/","/assets/AdminPage-C2NuruGC.js","/assets/AdminTabs-CKqukZfz.js","/assets/AiKeys-B_WmT39q.js","/assets/AnalysisBoard-C2re36Kb.js","/assets/ApiAccess-DRpPApKU.js","/assets/AppLauncher-DiN52cWn.js","/assets/Arc-D6wYWNkC.js","/assets/Assessment-BMk7ipfe.js","/assets/AssessmentGrade-DhLYLlxt.js","/assets/AssessmentList-Bei3jTOr.js","/assets/Assistant-Zdqhq6cy.js","/assets/AttendanceCleanup-Dn2kvGMc.js","/assets/AttendanceUpload-BQoF1gyp.js","/assets/AuditTable-HqeaA9OY.js","/assets/Audits-Cth0i6Je.js","/assets/BolimsModal-TN7ON4PM.js","/assets/Brak-4ljaZQ64.js","/assets/BrigadirProfile-BIuAj9Aj.js","/assets/BrigadirsKpi-CB7epMMp.js","/assets/Broadcast-DYpaOmxm.js","/assets/BroadcastReceivers-CDHwFAtI.js","/assets/BroadcastRecord-OLt8fQCv.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-DX0-1fBV.js","/assets/CategoryLegendModal-CZBv501I.js","/assets/CellConcerns-CBjtcHzZ.js","/assets/CellDetails-c0uQqFDQ.js","/assets/CellFormModal-DeEPJOni.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DVjNxgrC.js","/assets/Cells-CvD8DPHp.js","/assets/ColumnFilter-BsWtHdLo.js","/assets/ColumnsPicker-D7ozpuBx.js","/assets/CommentsModal-D5Wm07zp.js","/assets/ComparisonTable-DYblAA3E.js","/assets/Concerns-BVtNFoDl.js","/assets/ConcernsPieces-DFmmZJmJ.js","/assets/ContainerBolims-D252q322.js","/assets/ContainerFlow-BXoTiQN0.js","/assets/ContainerTotalsCard-C57nB6p0.js","/assets/Containers-BiP5iEeY.js","/assets/CountStepper-B-zZr0HK.js","/assets/Daily-BIkjc532.js","/assets/DataSources-DsuaKFbF.js","/assets/DataTable-uZT2SbFU.js","/assets/DateRangePicker-mdBY-8Dm.js","/assets/DayReportView-CKp-bvh2.js","/assets/DayStepper-CA-SOYkN.js","/assets/DayStrip-BTLEaVgO.js","/assets/DbBackup-1yRpCI0g.js","/assets/Defects-BvAUTimA.js","/assets/DemoWorld-WpFtDzd3.js","/assets/DifferenceBreakdown-B3tfZuhH.js","/assets/DocAudit-CoD_1wWn.js","/assets/DoneNoteModal-CgMfA0cg.js","/assets/Downtime-CJfBwl5I.js","/assets/Education-CgKpA4F3.js","/assets/EducationLesson-BOt5y7jm.js","/assets/EmptyState-8BWp_kHH.js","/assets/Equipment-DNqyKgRF.js","/assets/Exam-CDBG-hoX.js","/assets/ExamAdmin-DlIeLTkw.js","/assets/Factories-qZmpfzkZ.js","/assets/FactorySelect-BKa2gRTP.js","/assets/Gamification-CK3Cj8lD.js","/assets/GroupBadge-DtoJRele.js","/assets/HeatmapChart-8IzxH89J.js","/assets/HourlyContainers-CGne_dYP.js","/assets/IdleCell-D7rUySIJ.js","/assets/IdleOwners-DOV6098P.js","/assets/IdleSolutions-CHmEbtLX.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BV7ShzGS.js","/assets/Kelish-DMxhsjxm.js","/assets/Kitchen-Dudhs5He.js","/assets/KpiBits-WGQp8tHc.js","/assets/KpiDeltaCard-CPfxmYUH.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-3m2gHtqo.js","/assets/LeaderAppeal-Ce_T-OK6.js","/assets/LeaderDailyTasks-BlCX2pP_.js","/assets/LeaderDayReport-B4pt10Xb.js","/assets/LeaderNotCounting-D57pZVnL.js","/assets/LeaderTasksAdmin-BaGurlAg.js","/assets/LeaderUnitReport-DaZPLMUo.js","/assets/Leaderboard-DzQ9a3KE.js","/assets/Leaders-DxUNoOtx.js","/assets/LeadersKpi-Qyr51Mk5.js","/assets/Lightbox-DMaODNzH.js","/assets/LiveOverview-mHTlwtTg.js","/assets/Login-BsRdNrzA.js","/assets/Logs-C-WHVYaj.js","/assets/LostWorkers-CV-qKonW.js","/assets/NotFound-CT5Dl9H-.js","/assets/Notifications-CbAYKkbA.js","/assets/NotionTasks-Mhv79dMr.js","/assets/NotionTrackerSettings-CQn5zVv1.js","/assets/Ontime-vIHSm1h6.js","/assets/OrgChart-B5vk0sH0.js","/assets/Ovens-CZtnJTSy.js","/assets/OvensSettings-DRjvoLy-.js","/assets/Overview-DIvWrz5R.js","/assets/OwnerChip--SG5p1ON.js","/assets/Pagination-Dchth0Zc.js","/assets/People-DrYrcM_M.js","/assets/PerenaladkaFactTable-CfwLWEHJ.js","/assets/Permissions-CL6JMQeJ.js","/assets/PersonCard-B-hGUSK4.js","/assets/PersonTile-DGvGLgFU.js","/assets/PlanFulfillment-pKieuS22.js","/assets/Production-3bB3Q0uB.js","/assets/ProductionUpload-Dmmz11rL.js","/assets/Profile-vhgs0fex.js","/assets/ProfileAvatar-Cx_0aHsM.js","/assets/ProfilesManagement-B9ueSW6e.js","/assets/ProofCamera-CkeK_Soy.js","/assets/ProofPhoto-DRdFk9FT.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-CF9f4tZg.js","/assets/RawRows-ChPN993X.js","/assets/Reports-BUO_D-t0.js","/assets/RequestStateChip-ClLFTWd1.js","/assets/RichTextEditor-Dhkunmym.js","/assets/SaveState-BdysUVCN.js","/assets/SdPanelSettings-yhdS38-9.js","/assets/SearchInput-C1PlNKPQ.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CQ5Kmvow.js","/assets/ShiftDaily-BcdOMHZI.js","/assets/ShiftTimes-C-mMjpxp.js","/assets/SkuDetails-OUQ71XKZ.js","/assets/SkuHistory-09vBrWco.js","/assets/Skus-B_PIh5WG.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-Br79VABd.js","/assets/Staff-BqNJimBq.js","/assets/StaffListAtCheck-DuvoEvvl.js","/assets/StatusBadge-D-5PCwdM.js","/assets/StatusBandsModal-BBxTkGWO.js","/assets/TargetGoal-dmb5WfVm.js","/assets/Targets-BOPzZbPb.js","/assets/TaskerResults-Bw8S8kdV.js","/assets/TaskerSettings-Pcbqhofe.js","/assets/Tasks-COqTPoOZ.js","/assets/TechAnalytics-DYMjkQc1.js","/assets/TechArchive-Bo8FY_x2.js","/assets/TechCells-BycHgDqE.js","/assets/TechEntry-Dp6Fd31C.js","/assets/TechJournal-B5zjZVl5.js","/assets/TechProblems-BegAC3sM.js","/assets/TechReport-CrBpvCMb.js","/assets/TechStandards-D3Tzlnxq.js","/assets/TgProfile-Cvj737qo.js","/assets/TimeWheelPicker-TM1yDfKb.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-BAnqZWfK.js","/assets/TrelloAnalytics-Btr_Dodx.js","/assets/TrelloSettings-_ya7TXA5.js","/assets/TrendChart-wniuFvHd.js","/assets/TripleSpeedometer-HAINLpi-.js","/assets/Trudoyomkost-0I0YqxtH.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BzZwFOWC.js","/assets/UsersManagement-hAppffBP.js","/assets/VerifixPage-Bpt3ZXv1.js","/assets/VerifixParity-3JoE3_3m.js","/assets/VfxApiMap-BQd-RZvl.js","/assets/VfxDictionaries-DQbCjepV.js","/assets/VfxEmployees-BOUxOu7Y.js","/assets/VfxHrMoves-Dw0Yu0uH.js","/assets/VfxJobs-Cxo8kPPX.js","/assets/VfxPhoto-0zYIigDa.js","/assets/VfxShifts-Bp9CE6mw.js","/assets/VfxState-50XE_XaV.js","/assets/VfxTimebooks-BGsauSvQ.js","/assets/VfxTimesheet-D_JZxrld.js","/assets/WatchProgress-B9HGiPgf.js","/assets/WebLogin-C63WuoXW.js","/assets/WorkersAttendance-0lM3kPgz.js","/assets/WorkersComposition-CToVIm-X.js","/assets/WorkersMovements-Buf9Zm4M.js","/assets/WorkersPage-KXMTZiWN.js","/assets/Zagruzka-Bs6sUUDh.js","/assets/ZagruzkaCell-nCk959aS.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DvwCEvpm.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-BYzcHrPZ.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CC872Msg.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-B-ty_R4C.js","/assets/broadcastTree-Bpq8A77Y.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Bhv21zCG.js","/assets/categories-S5VxLA1z.js","/assets/cellMoveRefusal-cQNMkJLU.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Cq_z85oU.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DEMnotYl.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-COJptdA2.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CSH0azgr.js","/assets/index-sxHqsfPq.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Bc500tCQ.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DTfGHrun.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-ULN8pNTE.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CqtFdEuj.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-0lx07VHg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Cgy-anAW.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CcFtdjJ9.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BJgQQnfq.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-C_GgGuQE.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-B0y7bmdg.js","/assets/useMutation-BauD3Ox4.js","/assets/useOpenParam-CWzkmaQo.js","/assets/useStatusBands-KtWWTKxi.js","/assets/useUrlScope-B86pjDv1.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Ci7Ov-PO.js","/assets/uz_cyrl-BK_SiP65.js","/assets/vfx-HbRXU5Vb.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-ok3XrsCq.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
