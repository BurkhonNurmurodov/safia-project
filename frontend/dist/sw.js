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

const BUILD = "2026-12-01T09:04:25.433Z";
const PRECACHE = ["/","/assets/AdminPage-CWBs6EKZ.js","/assets/AdminTabs-J7vzuoA5.js","/assets/AiKeys-VLQ4_NOe.js","/assets/AnalysisBoard-BHqFds49.js","/assets/ApiAccess-FJnTfsCv.js","/assets/AppLauncher-T-7ojMMq.js","/assets/Arc-Bj4-wuIW.js","/assets/Assessment-CaQn70XP.js","/assets/AssessmentGrade-a7LC4IAy.js","/assets/AssessmentList-mChbNwtY.js","/assets/Assistant-BHIT-nsk.js","/assets/AttendanceCleanup-DCrDD6_y.js","/assets/AttendanceUpload-8cGpT5Ox.js","/assets/AuditTable-B8iGvvVf.js","/assets/Audits-ca9BzDXc.js","/assets/BolimsModal-B6mGqmKm.js","/assets/BrigadirProfile-BCyup28-.js","/assets/BrigadirsKpi-CPAq_4SU.js","/assets/Broadcast-D2dt5tuN.js","/assets/BroadcastReceivers-tqVtIFOM.js","/assets/BroadcastRecord-CZzOsKoR.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-D1ZmTx8O.js","/assets/CategoryLegendModal-DszKrXz2.js","/assets/CellConcerns-5DMwlM6A.js","/assets/CellDetails-BZTo1euJ.js","/assets/CellFormModal-DhagZoAs.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-CG3XbNjl.js","/assets/Cells-wib2Yr-r.js","/assets/ColumnFilter-DPiuqjV3.js","/assets/ColumnsPicker-BiIqbAOd.js","/assets/CommentsModal-gJ-gxerc.js","/assets/ComparisonTable-adYRGG7M.js","/assets/Concerns-ClFXTBGR.js","/assets/ConcernsPieces-CbPi1M2q.js","/assets/ContainerBolims-CKZa35Ys.js","/assets/ContainerFlow-z8U2Ea55.js","/assets/ContainerTotalsCard-DMPYS7w-.js","/assets/Containers-CVlVFXa0.js","/assets/CountStepper-CDilT4nw.js","/assets/Daily-DCHtwf9U.js","/assets/DataSources-CL0n9C1f.js","/assets/DataTable-Cv6QuHyK.js","/assets/DateRangePicker-CeDXmZtt.js","/assets/DayReportView-BqOJj-41.js","/assets/DayStepper-DNY_Wm1c.js","/assets/DayStrip-BNtDlm_E.js","/assets/DbBackup-C-HmLq1o.js","/assets/Defects-DeufgtAM.js","/assets/DemoWorld-6NdZNWR3.js","/assets/DifferenceBreakdown-CkIM7uCJ.js","/assets/DocAudit-DG6k7-rR.js","/assets/DoneNoteModal-C8twMVVK.js","/assets/Downtime-C-Rt-KTA.js","/assets/Education-B3S9-sK4.js","/assets/EducationLesson-zi3bLo2y.js","/assets/EmptyState-CpsbEIJa.js","/assets/Equipment-CHZ-408U.js","/assets/Exam-B0sp_QPU.js","/assets/ExamAdmin-DMOpaY64.js","/assets/Factories-C7FctJqc.js","/assets/FactorySelect-BywFkqJa.js","/assets/Gamification-DRoAHzn5.js","/assets/GroupBadge-baj0YFmI.js","/assets/HeatmapChart-CVxw2FNR.js","/assets/HourlyContainers-C--Z5XbK.js","/assets/IdleCell-2HuNHUTC.js","/assets/IdleOwners-BxjTMqRT.js","/assets/IdleSolutions-BXU3fZTD.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-gab1NTDM.js","/assets/Kelish-B2ZDCrCU.js","/assets/Kitchen-BYRDVS5k.js","/assets/KpiBits-CLKTVay-.js","/assets/KpiDeltaCard-AeapBOsJ.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-K1DBwIgQ.js","/assets/LeaderAppeal-BwKziPT3.js","/assets/LeaderDailyTasks-Dc5-O8eB.js","/assets/LeaderDayReport-D6-0uIc4.js","/assets/LeaderNotCounting-BHnpJS88.js","/assets/LeaderTasksAdmin-CyHHEJwh.js","/assets/LeaderUnitReport-YJzvgH0V.js","/assets/Leaderboard-BQtPLX5D.js","/assets/Leaders-BC3eedx6.js","/assets/LeadersKpi-GcRf2L6f.js","/assets/Lightbox-EFbPF8Uh.js","/assets/LiveOverview-vB0fzNi7.js","/assets/Login-BRv-fZEI.js","/assets/Logs-BK7E4lgg.js","/assets/LostWorkers-CZHqG3oO.js","/assets/NotFound-C2miSK1Q.js","/assets/Notifications-8wiKD5Yo.js","/assets/NotionTasks-CVVsjc_Y.js","/assets/NotionTrackerSettings-Dc1nyRVA.js","/assets/Ontime-WGCCiBr4.js","/assets/OrgChart-DSHRIfFB.js","/assets/Ovens-D-mIkF_d.js","/assets/OvensSettings-CzCxBFv5.js","/assets/Overview-QH3CeCPK.js","/assets/OwnerChip-eFqkS5Wh.js","/assets/Pagination-Crq82jHs.js","/assets/People-Cg5A5QFy.js","/assets/PerenaladkaFactTable-BxRckV44.js","/assets/Permissions-CyLSnR9t.js","/assets/PersonCard-B6uk0ccn.js","/assets/PlanFulfillment-D63ypKI8.js","/assets/Production-BR6nHKuJ.js","/assets/ProductionUpload-B_XKQDxL.js","/assets/Profile-BFs9DNgQ.js","/assets/ProfileAvatar-CiKhhfWX.js","/assets/ProfilesManagement-Dv_Gn-U2.js","/assets/ProofCamera-WN9tWFxq.js","/assets/ProofPhoto-Cqigx82R.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-DIlK1kbB.js","/assets/RawRows-CsKZHTS0.js","/assets/Reports-DltOGYAy.js","/assets/RequestStateChip-DNgvtq4G.js","/assets/RichTextEditor-CtSS-sVm.js","/assets/SaveState-Biy2YTUI.js","/assets/SdPanelSettings-BQ2n67Cq.js","/assets/SearchInput-DNtVFFMG.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CdszKfYi.js","/assets/ShiftDaily-DL_QraLo.js","/assets/ShiftTimes-CijjGKNo.js","/assets/SkuHistory-CvaUGdeN.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-7X7SJbuK.js","/assets/StaffListAtCheck-DzpEtfzf.js","/assets/StatusBadge-WFvTyVP4.js","/assets/StatusBandsModal-DEEviLBG.js","/assets/TargetGoal-qul3M9S9.js","/assets/Targets-BgBU6RXG.js","/assets/TaskerSettings-oDI-k0rr.js","/assets/Tasks-MtvJhADK.js","/assets/TgProfile-D_q5eUrw.js","/assets/TimeWheelPicker-BBHLDxxV.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-LiF5-QL5.js","/assets/TrelloAnalytics-eRQ8PTPt.js","/assets/TrelloSettings-YpEfTOsL.js","/assets/TrendChart-D2TZcxaL.js","/assets/TripleSpeedometer-qy5rqO8k.js","/assets/Trudoyomkost-DVuquccA.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-580WBqak.js","/assets/UsersManagement-CGdhqERf.js","/assets/VerifixPage-D7r2Ripa.js","/assets/VerifixParity-DW8qHXCx.js","/assets/VfxApiMap-Dz_92Mnr.js","/assets/VfxDictionaries-BcwWRSex.js","/assets/VfxEmployees-CZrkCvqw.js","/assets/VfxHrMoves-CNse9dCj.js","/assets/VfxJobs-Ch0m6s-a.js","/assets/VfxPhoto-CMsTZdtI.js","/assets/VfxShifts-jwltLCHF.js","/assets/VfxState-BYZzH9TG.js","/assets/VfxTimebooks-BJeIkpP0.js","/assets/VfxTimesheet-yFXPxNsl.js","/assets/WatchProgress-BUuoUaDp.js","/assets/WebLogin-D4w667LA.js","/assets/WorkersAttendance-CE8UPrNu.js","/assets/WorkersComposition-DGKmBWR8.js","/assets/WorkersMovements-DeW-DQe4.js","/assets/WorkersPage-D1V0TXVC.js","/assets/Zagruzka-CKHD-r5y.js","/assets/ZagruzkaCell-B1QLkFDM.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DHPedZrd.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-klJSXgTa.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-k_-xWh-M.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-eS-3JRke.js","/assets/broadcastTree-CoFNsdM5.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BAATyP3A.js","/assets/categories-COrlan4U.js","/assets/cellMoveRefusal-Cv-QEBk2.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DBx2xR6F.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bi_-ZCEn.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-DOlqKZvc.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-Bv_I9k1D.js","/assets/index-N8YYsvcm.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BeyACiFa.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BODBF3UH.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-B_ri1o21.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DmG1UlrU.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-BGxgwA57.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-B8VFV-hy.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-RTH9f51J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CSChgCI9.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CHsr3Rma.js","/assets/useMutation-DvWJS2VN.js","/assets/useOpenParam-4o_XEbiM.js","/assets/useStatusBands-877v2cn3.js","/assets/useUrlScope-B9Ocr-Wd.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-Asg4TNa3.js","/assets/uz_cyrl-Bv0LoDw0.js","/assets/vfx-CutDnI6n.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-BDVA9_JI.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
