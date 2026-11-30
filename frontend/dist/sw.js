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

const BUILD = "2026-11-30T15:28:44.897Z";
const PRECACHE = ["/","/assets/AdminPage-CBdbVTXM.js","/assets/AdminTabs-C1u8tm9H.js","/assets/AiKeys-Cj0c539G.js","/assets/AnalysisBoard-N0Dsa92n.js","/assets/ApiAccess-CtD_Y3yc.js","/assets/AppLauncher-CZOtXXoF.js","/assets/Arc-BBplRAMq.js","/assets/Assessment-Dbz5n5tW.js","/assets/AssessmentGrade-D_OcZts_.js","/assets/AssessmentList-Dcom_hJZ.js","/assets/Assistant-Browy5MK.js","/assets/AttendanceCleanup-CyG3_ywA.js","/assets/AttendanceUpload-CO_uuXTP.js","/assets/AuditTable-D9NMYg56.js","/assets/Audits-9s2lzjWl.js","/assets/BolimsModal-CzNHJoTf.js","/assets/BrigadirProfile-BWHSADiG.js","/assets/BrigadirsKpi-CjpoutSz.js","/assets/Broadcast-xTHb8xyw.js","/assets/BroadcastReceivers-CtcI3mjm.js","/assets/BroadcastRecord-BGeQHLLL.js","/assets/Button-E890RfLr.js","/assets/CatLockNotice-CxMsdAuK.js","/assets/CategoryLegendModal-BawbrpoT.js","/assets/CellConcerns-C1W-DPtK.js","/assets/CellDetails-B1zYSYrs.js","/assets/CellFormModal-D5Hb0Hrp.js","/assets/CellIdent-DZopPKsI.js","/assets/CellLink-D0CvYmlq.js","/assets/Cells-zCxOvBkF.js","/assets/ColumnFilter-jLqYI28t.js","/assets/ColumnsPicker-BXKqhOiO.js","/assets/CommentsModal-C6bMge3G.js","/assets/ComparisonTable-Dk3JAFyY.js","/assets/Concerns-YmG0ItMo.js","/assets/ConcernsPieces-emC-hFR1.js","/assets/ContainerBolims-BpwACdaG.js","/assets/ContainerFlow-DYid-Ev3.js","/assets/ContainerTotalsCard-DRX2SG70.js","/assets/Containers-B-GgDNCA.js","/assets/CountStepper-BN71is14.js","/assets/Daily-yoVe8Adr.js","/assets/DataSources-BdnvFvRF.js","/assets/DataTable-CahvcXHv.js","/assets/DateRangePicker-BDxEt7JS.js","/assets/DayReportView-ClgNmhAv.js","/assets/DayStepper-BpAvPO-w.js","/assets/DayStrip-gepRl86t.js","/assets/DbBackup-B4nMXO2b.js","/assets/Defects-B1-fbFmw.js","/assets/DemoWorld-DxpkZp5C.js","/assets/DifferenceBreakdown-DIYje94A.js","/assets/DocAudit-CYnS4YwJ.js","/assets/DoneNoteModal-CbmIweHB.js","/assets/Downtime-CjedHjjI.js","/assets/Education-DUFo15hk.js","/assets/EducationLesson-phK7Oiql.js","/assets/EmptyState-Bk0ftfuB.js","/assets/Equipment-D8UO8f1U.js","/assets/Exam-CLDwsHS7.js","/assets/ExamAdmin-DnyjkRMV.js","/assets/Factories-DQdIeLOP.js","/assets/FactorySelect-YfwOKDF9.js","/assets/Gamification-BX_nrzTo.js","/assets/GroupBadge-DyZnc3l3.js","/assets/HeatmapChart-JQBj3D78.js","/assets/HourlyContainers-yDDvmxT8.js","/assets/IdleCell-DKYh55oC.js","/assets/IdleOwners-lkGsn5Cp.js","/assets/IdleSolutions-CKO8lQGV.js","/assets/KPICard-BKu4vZXH.js","/assets/Kaizen-B47oCpOx.js","/assets/Kelish-Chq57yF-.js","/assets/Kitchen-B40YDu4V.js","/assets/KpiBits-B3zKdDNc.js","/assets/KpiDeltaCard-CmJ_qDxL.js","/assets/LangTextInput-_jGieATw.js","/assets/Layout-N2GP5RKj.js","/assets/LeaderAppeal-CpPgs0w-.js","/assets/LeaderDailyTasks-Bfiy-t13.js","/assets/LeaderDayReport-DPcRKBwU.js","/assets/LeaderNotCounting-BerG0P4s.js","/assets/LeaderTasksAdmin-DlRB3Ypd.js","/assets/LeaderUnitReport-DaeQc81w.js","/assets/Leaderboard-CTJgUtoy.js","/assets/Leaders-skOA_I8x.js","/assets/LeadersKpi-PQtdEioM.js","/assets/Lightbox-D2wEZGVq.js","/assets/LiveOverview-DxjPd6zI.js","/assets/Login-D5dRgb_a.js","/assets/Logs-BSuEXIcc.js","/assets/LostWorkers-DuT74zzv.js","/assets/NotFound-CxNwGV1c.js","/assets/Notifications-DzrxTGUu.js","/assets/NotionTasks-CdGUUY6Z.js","/assets/NotionTrackerSettings-DZSJ25Zg.js","/assets/Ontime-D2QU0oet.js","/assets/OrgChart-CRn6Xtzr.js","/assets/Ovens-Ct4VpI8d.js","/assets/OvensSettings-C2h1FrlB.js","/assets/Overview-B4jQLuFo.js","/assets/OwnerChip-DT62j8Uy.js","/assets/Pagination-DUPI0le8.js","/assets/People-DHkMobNk.js","/assets/PerenaladkaFactTable-D-aEnyGT.js","/assets/Permissions-kunUXurX.js","/assets/PersonCard-DpN6Q0J4.js","/assets/PlanFulfillment-BoMXlEi3.js","/assets/Production-B_vgUn2W.js","/assets/ProductionUpload-DXU97P1j.js","/assets/Profile-CCth5pHF.js","/assets/ProfileAvatar-BdOyysgi.js","/assets/ProfilesManagement-lEfUcEiP.js","/assets/ProofCamera-DwDdgjm2.js","/assets/ProofPhoto-CnB-7o9p.js","/assets/QtyCell-C_PMPvYv.js","/assets/Quality-D2yMRSJp.js","/assets/RawRows-CvaOEzk1.js","/assets/Reports-DuNBo9x4.js","/assets/RequestStateChip-nJ-UFFBE.js","/assets/RichTextEditor-B5kRjQO_.js","/assets/SaveState-BnsEkFsH.js","/assets/SdPanelSettings-D8GolEf4.js","/assets/SearchInput-DqSTzcWG.js","/assets/SeasonalityHeatmap-CU5zB0T-.js","/assets/SegmentedToggle-CABt_XE6.js","/assets/SetupTimes-yi-tQSNP.js","/assets/ShiftDaily-wTBFhSPz.js","/assets/ShiftTimes-BDRv6Gm_.js","/assets/SkuHistory-CwMutF4x.js","/assets/SortableList-BtUUSyqL.js","/assets/Staff-CKQiS_Qw.js","/assets/StaffListAtCheck-TaRWer3g.js","/assets/StatusBadge-D32axPEU.js","/assets/StatusBandsModal-CYmbtNAq.js","/assets/TargetGoal-BWK4dCqY.js","/assets/Targets-C9wDIaqJ.js","/assets/TaskerSettings-Dz4tfEVg.js","/assets/Tasks-BqVJI1_K.js","/assets/TgProfile-CtSTJScP.js","/assets/TimeWheelPicker-Blxi1kas.js","/assets/Tooltip-2cMBZaJY.js","/assets/TranslationsEditor-C773H4MK.js","/assets/TrelloAnalytics-BAbCSOaV.js","/assets/TrelloSettings-BxgxGz6r.js","/assets/TrendChart-DhKrR-4W.js","/assets/TripleSpeedometer-CLr_Xyrf.js","/assets/Trudoyomkost-vxwm4GSr.js","/assets/UploadDropzone-CXHMWbk0.js","/assets/UsersActivity-Ktr7g_vJ.js","/assets/UsersManagement-7gLRxa1N.js","/assets/VerifixPage-DDsomO5n.js","/assets/VerifixParity-GBqq6RZe.js","/assets/VfxApiMap-tyLVBX4X.js","/assets/VfxDictionaries-B9KYEWWk.js","/assets/VfxEmployees-CZ7va5rs.js","/assets/VfxHrMoves-DaHzXrZK.js","/assets/VfxJobs-C3gr39wB.js","/assets/VfxPhoto-BRSFJXXz.js","/assets/VfxShifts-DQaJ_1Fq.js","/assets/VfxState-CMWmbwT1.js","/assets/VfxTimebooks-GAQ4N9Li.js","/assets/VfxTimesheet-NqDzpFPF.js","/assets/WatchProgress-DbpisPMw.js","/assets/WebLogin-DfdYWyXF.js","/assets/WorkersAttendance-a-FNBGF_.js","/assets/WorkersComposition-COiqng5t.js","/assets/WorkersMovements-Nwj9SwiT.js","/assets/WorkersPage-BFa9PPM0.js","/assets/Zagruzka-CLK7-gnR.js","/assets/ZagruzkaCell-D_-duyPA.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BlGlFNl4.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DzV6VlMq.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BC0yKl0E.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-R20_nzGM.js","/assets/broadcastTree-BXkJ79pC.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-LoHWwT8Q.js","/assets/categories-Cc9m5FMk.js","/assets/cellMoveRefusal-DjTCI6IQ.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-m1IXwnTr.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DoJ6zZB-.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Cg2pAQ-T.js","/assets/flowUtil-BI4D5ox7.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-86dN1CEQ.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BD5xQS21.js","/assets/index-CBnIYU6C.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C3o6yEBU.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DhqSjgPN.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-BB_nPTvb.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-DJOBIDMJ.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BMIUvkUu.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DL0z9nHG.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-ChJoaMLv.js","/assets/ru-BEPZrsxe.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BtRx9gdA.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Eq6Whtmg.js","/assets/trelloUtil-Dffum-fY.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CrjUmxJe.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CcE3Ro62.js","/assets/useMutation-Ci9qFjeJ.js","/assets/useOpenParam-CLksotkY.js","/assets/useStatusBands-Dac5SDv9.js","/assets/useUrlScope-gyJSr8Jh.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-Wq-jZzid.js","/assets/uz_cyrl-DFFOnH2e.js","/assets/vfx-CZfHQKep.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-oDqa7EQd.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
