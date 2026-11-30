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

const BUILD = "2026-11-30T19:19:11.536Z";
const PRECACHE = ["/","/assets/AdminPage-DuIHnQdv.js","/assets/AdminTabs-DG33uTEN.js","/assets/AiKeys-B4OCaOoq.js","/assets/AnalysisBoard-CRVWdrhM.js","/assets/ApiAccess-CptVQ_jR.js","/assets/AppLauncher-apasBp9Z.js","/assets/Arc-CiZY3vXx.js","/assets/Assessment-D2zBLY4V.js","/assets/AssessmentGrade-C9OrLAoz.js","/assets/AssessmentList-D7TqGiFx.js","/assets/Assistant-BXyUCLQp.js","/assets/AttendanceCleanup-BGZGzCxI.js","/assets/AttendanceUpload-Bj9rglNg.js","/assets/AuditTable-71eHaGHb.js","/assets/Audits-B2mJLaW-.js","/assets/BolimsModal-Cv0XUhOx.js","/assets/BrigadirProfile-CWECVYL3.js","/assets/BrigadirsKpi-BcocR_oO.js","/assets/Broadcast-BHBAbe-9.js","/assets/BroadcastReceivers-CgIbKsIn.js","/assets/BroadcastRecord-Dl9alhbz.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-D1ku7wQK.js","/assets/CategoryLegendModal-uh7Z_Z-z.js","/assets/CellConcerns-B9-bRMeh.js","/assets/CellDetails-CfYkt82i.js","/assets/CellFormModal-t5OU7h_C.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-B3hFjEAt.js","/assets/Cells-C14TaBzW.js","/assets/ColumnFilter-PL2viltW.js","/assets/ColumnsPicker-Bf3SbPMC.js","/assets/CommentsModal-CTkoPcQQ.js","/assets/ComparisonTable-DQhvHcdu.js","/assets/Concerns-BG2s-cix.js","/assets/ConcernsPieces-BOyGsUTC.js","/assets/ContainerBolims-DJKRY2Qs.js","/assets/ContainerFlow-Dzeq5QJL.js","/assets/ContainerTotalsCard-BrqvQD0R.js","/assets/Containers-CLjxOOiv.js","/assets/CountStepper-CvykEspu.js","/assets/Daily-D6nxVsqt.js","/assets/DataSources-95-FjphM.js","/assets/DataTable-BlN1kkDs.js","/assets/DateRangePicker-DHHHMeYl.js","/assets/DayReportView-yJos0b5F.js","/assets/DayStepper-AkRtzH7a.js","/assets/DayStrip-D4Ihoda5.js","/assets/DbBackup-ryvPsTlm.js","/assets/Defects-CT1-KOR4.js","/assets/DemoWorld-lZpyI2xW.js","/assets/DifferenceBreakdown-CJoyVRFy.js","/assets/DocAudit-CySxpci7.js","/assets/DoneNoteModal-VqFr-0_P.js","/assets/Downtime-Dk8gjXlY.js","/assets/Education-BAznOFP5.js","/assets/EducationLesson-BrOMF1Qt.js","/assets/EmptyState-BSFyOP4j.js","/assets/Equipment-B4PZ6sa0.js","/assets/Exam-CakllFEy.js","/assets/ExamAdmin-76nOiUft.js","/assets/Factories-CDHNTRYS.js","/assets/FactorySelect-DS9Ixsw0.js","/assets/Gamification-BlZU6e4S.js","/assets/GroupBadge-F38GJ4Ys.js","/assets/HeatmapChart-B7U3vvxP.js","/assets/HourlyContainers-TIEen6BY.js","/assets/IdleCell-Cw7YuG0d.js","/assets/IdleOwners-B01H8XVM.js","/assets/IdleSolutions-CrPHT-__.js","/assets/KPICard-C6FxMW8B.js","/assets/Kaizen-DoP3eHmm.js","/assets/Kelish-4p2WtXvy.js","/assets/Kitchen-DXvC_Y98.js","/assets/KpiBits-CfqS2ENx.js","/assets/KpiDeltaCard-aspz3a30.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-lKijfXI6.js","/assets/Layout-DBe0x_N1.js","/assets/LeaderAppeal-C0Go2au8.js","/assets/LeaderDailyTasks-CbRnlIA7.js","/assets/LeaderDayReport-CVhInPj3.js","/assets/LeaderNotCounting-DtGebY8p.js","/assets/LeaderTasksAdmin-DbJGXa36.js","/assets/LeaderUnitReport-DUyd-ApY.js","/assets/Leaderboard-uFv2U7XY.js","/assets/Leaders-B_kvgKMb.js","/assets/LeadersKpi-D74CxFXZ.js","/assets/Lightbox-BY-wh3Hk.js","/assets/LiveOverview-BVZqta38.js","/assets/Login-BjgXRga3.js","/assets/Logs-BahdvP5I.js","/assets/LostWorkers-BpDIFm8_.js","/assets/NotFound-Gq8j4qZT.js","/assets/Notifications-88urI1Qq.js","/assets/NotionTasks-B-1Q2bWU.js","/assets/NotionTrackerSettings-Bfb1DR4z.js","/assets/Ontime-wPzB1Q23.js","/assets/OrgChart-BLbsA-_u.js","/assets/Ovens-CiuHoLBm.js","/assets/OvensSettings-BpDAZBT_.js","/assets/Overview-DaelpwZ3.js","/assets/OwnerChip-BSqCkpj3.js","/assets/Pagination-XuHdTynR.js","/assets/People-Bd7EWgyC.js","/assets/PerenaladkaFactTable-xsZIuc4O.js","/assets/Permissions-Ccdlj_Kc.js","/assets/PersonCard-L0sMzoSr.js","/assets/PlanFulfillment-D0d0484Y.js","/assets/Production-BwnvKtaD.js","/assets/ProductionUpload-C-OGnr8Z.js","/assets/Profile-C0q3WvwX.js","/assets/ProfileAvatar-0lDazqJm.js","/assets/ProfilesManagement-A3IB_oTd.js","/assets/ProofCamera-BuoCQh2l.js","/assets/ProofPhoto-hIQyN_iS.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-RvPHPsrV.js","/assets/RawRows-Bc9E8BsY.js","/assets/Reports-jaEV8M-I.js","/assets/RequestStateChip-DGwtNvfx.js","/assets/RichTextEditor-DGADqNfT.js","/assets/SaveState-Cm0tJYOW.js","/assets/SdPanelSettings-DWv_ZdY7.js","/assets/SearchInput-BG_N_1cP.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CJWOcKue.js","/assets/SetupTimes-CfIaX9PY.js","/assets/ShiftDaily-CWSK5jJ5.js","/assets/ShiftTimes-DBY6pmvp.js","/assets/SkuHistory-CqAP5qcj.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-DjAzDb9Y.js","/assets/StaffListAtCheck-pXrbGwKO.js","/assets/StatusBadge-C31aJV5h.js","/assets/StatusBandsModal-Me7bugIT.js","/assets/TargetGoal-DTUOF9qO.js","/assets/Targets-Drwxogoy.js","/assets/TaskerSettings-DPoyGMMc.js","/assets/Tasks-BMGbGSR5.js","/assets/TgProfile-CkEhIdum.js","/assets/TimeWheelPicker-vaN__N2a.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-D9Y6ie_v.js","/assets/TrelloAnalytics-CAdTTQSN.js","/assets/TrelloSettings-Cr6_PPa-.js","/assets/TrendChart-BNPafSXu.js","/assets/TripleSpeedometer-TYgJ7_PI.js","/assets/Trudoyomkost-D-Ljri-x.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-u9AfnyjT.js","/assets/UsersManagement-CEbMbmL8.js","/assets/VerifixPage-R1qfrlWi.js","/assets/VerifixParity-D7amj8BD.js","/assets/VfxApiMap-DS3NuKuc.js","/assets/VfxDictionaries-Ve2LFPkg.js","/assets/VfxEmployees-dl5jSple.js","/assets/VfxHrMoves-ZM55jlL7.js","/assets/VfxJobs-DhqtLEAj.js","/assets/VfxPhoto-B-0_UpLp.js","/assets/VfxShifts-DmrmWnqD.js","/assets/VfxState-DF8azQ3t.js","/assets/VfxTimebooks-D3JkRVkA.js","/assets/VfxTimesheet-aJnrehEg.js","/assets/WatchProgress-BsGRoc_1.js","/assets/WebLogin-D8QNS5hj.js","/assets/WorkersAttendance-IVIpFr_R.js","/assets/WorkersComposition-Gqny_Rb0.js","/assets/WorkersMovements-CHIYY1ir.js","/assets/WorkersPage-B27fYCLw.js","/assets/Zagruzka-BTZY7_qk.js","/assets/ZagruzkaCell-DutlI69l.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-D98pfIat.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-BUy3T_8h.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CEHHhGX3.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BYD68n35.js","/assets/broadcastTree-C7IOhxw2.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DM2DJRZa.js","/assets/categories-D2zPt5aE.js","/assets/cellMoveRefusal-s2yfyAxK.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bhe3a7ps.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DV5TAfhP.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-Cii07pau.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C3UY2GIJ.css","/assets/index-DkUYEt6t.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Ch1-rGYv.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-B-x2x3G3.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BlJiUOH8.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DpBld9t2.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-BiMqe2nw.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-C9GJBUea.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-C8bkSMXt.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DLwLBjrX.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-05kjhOH6.js","/assets/useMutation-DcHRKrxr.js","/assets/useOpenParam-BcduGmKM.js","/assets/useStatusBands-CNt8dyZF.js","/assets/useUrlScope-DIdv3Ix7.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-jLvrhBBX.js","/assets/uz_cyrl-1FjxB-Iy.js","/assets/vfx-DaczsEVc.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-VGXzoNdW.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
