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

const BUILD = "2026-12-01T06:17:55.251Z";
const PRECACHE = ["/","/assets/AdminPage-Dp6xDzTe.js","/assets/AdminTabs-CnVgeeHn.js","/assets/AiKeys-P9TFGs0x.js","/assets/AnalysisBoard-CMfoh9BG.js","/assets/ApiAccess-BMRrzR6_.js","/assets/AppLauncher-BsUtJ5g0.js","/assets/Arc-BWW9XNHM.js","/assets/Assessment-C_C2G8xo.js","/assets/AssessmentGrade-C8PmOLLM.js","/assets/AssessmentList-XRyB94uO.js","/assets/Assistant-B7ca76pR.js","/assets/AttendanceCleanup-DJUtGYxC.js","/assets/AttendanceUpload-BZeenfzT.js","/assets/AuditTable-h_xhieZ2.js","/assets/Audits-B4xvdG17.js","/assets/BolimsModal-Dt1pKJMf.js","/assets/BrigadirProfile-Y_11AZ7L.js","/assets/BrigadirsKpi-CZISTYVF.js","/assets/Broadcast-CHWm0bg8.js","/assets/BroadcastReceivers-BXjgx558.js","/assets/BroadcastRecord-C7r8F6sy.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-C8G5m8bY.js","/assets/CategoryLegendModal-C2IfTic9.js","/assets/CellConcerns-3ju3jqD8.js","/assets/CellDetails-C2xpjq5t.js","/assets/CellFormModal-D5dMXNaf.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DwWumpAC.js","/assets/Cells-BwoVLoND.js","/assets/ColumnFilter-CYqaBese.js","/assets/ColumnsPicker-DqNflz8_.js","/assets/CommentsModal-DHtn0n0T.js","/assets/ComparisonTable-DT78qCgD.js","/assets/Concerns-JVUTC1MG.js","/assets/ConcernsPieces-VW7KSNXd.js","/assets/ContainerBolims-OG2A_999.js","/assets/ContainerFlow-DfjbDQ8J.js","/assets/ContainerTotalsCard-BfVrWRHt.js","/assets/Containers-BD5H9W0z.js","/assets/CountStepper-Cf4v3zQs.js","/assets/Daily-CE6tm_au.js","/assets/DataSources-Cguaabk9.js","/assets/DataTable-BpBhtYvy.js","/assets/DateRangePicker-CaVb1-iV.js","/assets/DayReportView-Ddx_uYWq.js","/assets/DayStepper-TctjfmTL.js","/assets/DayStrip-iUumxpHh.js","/assets/DbBackup-CsZZyURE.js","/assets/Defects-4eKSgNON.js","/assets/DemoWorld-BU08X2XQ.js","/assets/DifferenceBreakdown-DSaA1yAa.js","/assets/DocAudit-BLsunHqK.js","/assets/DoneNoteModal-BQNoL9BG.js","/assets/Downtime-Dx4oNT-y.js","/assets/Education-XbXA50F9.js","/assets/EducationLesson-DxktxFDU.js","/assets/EmptyState-O05MRRTf.js","/assets/Equipment-DAJtqi8V.js","/assets/Exam-BPdHUrTz.js","/assets/ExamAdmin-CBRfEEZz.js","/assets/Factories-DBtGmGmP.js","/assets/FactorySelect-sIFsvbN6.js","/assets/Gamification-BfiTTJB8.js","/assets/GroupBadge-D_HGpSwn.js","/assets/HeatmapChart-D5wkmmTJ.js","/assets/HourlyContainers-DkG-p75E.js","/assets/IdleCell-DLXe17Dt.js","/assets/IdleOwners-DM77yMdp.js","/assets/IdleSolutions-BAJW325B.js","/assets/KPICard-C6FxMW8B.js","/assets/Kaizen-DpKvznbV.js","/assets/Kelish-B3jwbLQl.js","/assets/Kitchen-FCh0n55q.js","/assets/KpiBits-CYwpVD7C.js","/assets/KpiDeltaCard-B9_mA4pw.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-lKijfXI6.js","/assets/Layout-D9TAE0jc.js","/assets/LeaderAppeal-C7fIhPl9.js","/assets/LeaderDailyTasks-BuCzrbWR.js","/assets/LeaderDayReport-DSnXchio.js","/assets/LeaderNotCounting-9iMDG6MU.js","/assets/LeaderTasksAdmin-BoN__ipt.js","/assets/LeaderUnitReport-CsBPwaY3.js","/assets/Leaderboard-9txkrRPP.js","/assets/Leaders-CdxJ8p3q.js","/assets/LeadersKpi-CFMDuIg-.js","/assets/Lightbox-BKlCsOnv.js","/assets/LiveOverview-CK8an3qV.js","/assets/Login-DLvFJpS2.js","/assets/Logs-BTrpjnmV.js","/assets/LostWorkers-CYPdKGWz.js","/assets/NotFound-P1H5fD52.js","/assets/Notifications-DPttJvww.js","/assets/NotionTasks-B9Fncxi8.js","/assets/NotionTrackerSettings-CScI_6ZY.js","/assets/Ontime-DOxCTqOP.js","/assets/OrgChart-D8sVT4Hx.js","/assets/Ovens-B9TW06A2.js","/assets/OvensSettings-Bq2bTEH3.js","/assets/Overview-DtatAq7Z.js","/assets/OwnerChip-ESdfKux8.js","/assets/Pagination-3CZZ5pES.js","/assets/People-BSE7ZUw6.js","/assets/PerenaladkaFactTable-BH2xsijW.js","/assets/Permissions-DSOS1jw8.js","/assets/PersonCard-C0UkJC5N.js","/assets/PlanFulfillment-cfSTlhAP.js","/assets/Production-BhkWqg0h.js","/assets/ProductionUpload-BlOZHQwU.js","/assets/Profile-CzhQJaPa.js","/assets/ProfileAvatar-XmD-d-5x.js","/assets/ProfilesManagement-DVZAt9DA.js","/assets/ProofCamera-Brmez-mp.js","/assets/ProofPhoto-XahcTByA.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-BW-8ub1L.js","/assets/RawRows-Bpwsx-ik.js","/assets/Reports-BYqH7jY2.js","/assets/RequestStateChip-DyFuK3sV.js","/assets/RichTextEditor-cKQq0-s6.js","/assets/SaveState-Bl0n_vL0.js","/assets/SdPanelSettings-GhOO5VAp.js","/assets/SearchInput-BHAg12e3.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CJWOcKue.js","/assets/SetupTimes-Df19dFsC.js","/assets/ShiftDaily-DUjY0eS0.js","/assets/ShiftTimes-j9us64tB.js","/assets/SkuHistory-DZ1uMG-F.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-KAKS7CV6.js","/assets/StaffListAtCheck-C0Zyx1Qg.js","/assets/StatusBadge-DDo8KA3E.js","/assets/StatusBandsModal-BzRIlJ9d.js","/assets/TargetGoal-DZG3iVRY.js","/assets/Targets-BbE6WmNP.js","/assets/TaskerSettings-BFoPr1CW.js","/assets/Tasks-CXG6cZLA.js","/assets/TgProfile-Cs29lAUD.js","/assets/TimeWheelPicker-JX1UM8gA.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CBaXwQ0Y.js","/assets/TrelloAnalytics-DPoq3Vb1.js","/assets/TrelloSettings-BYYafKOy.js","/assets/TrendChart-9wqMAUqM.js","/assets/TripleSpeedometer-C3Ppd8e6.js","/assets/Trudoyomkost-BpQrQEjm.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-DDG5tGX2.js","/assets/UsersManagement-8O1ulcVh.js","/assets/VerifixPage-DjkRUgi6.js","/assets/VerifixParity-BLs8BW8h.js","/assets/VfxApiMap-C5M2AcQ7.js","/assets/VfxDictionaries-DqXEY0Pg.js","/assets/VfxEmployees-BSTb7Wsz.js","/assets/VfxHrMoves-CCeLjyEu.js","/assets/VfxJobs-CdrC2mZu.js","/assets/VfxPhoto-CodLY4rM.js","/assets/VfxShifts-DrRWiv00.js","/assets/VfxState-CX0inkb1.js","/assets/VfxTimebooks-B8kFs4f9.js","/assets/VfxTimesheet-DpgomHay.js","/assets/WatchProgress-ohG9kS3v.js","/assets/WebLogin-BVYnBqCt.js","/assets/WorkersAttendance-DL3mINqO.js","/assets/WorkersComposition-C_UaoyVD.js","/assets/WorkersMovements-DOAfVqh4.js","/assets/WorkersPage-IAQE6BOo.js","/assets/Zagruzka-Bb6RLukJ.js","/assets/ZagruzkaCell-DKbQsjtd.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DmVYbLSe.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-CfbgOZUJ.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-e4VLKyUe.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CzoygSy6.js","/assets/broadcastTree-Do3kB8uI.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DBtXzuBv.js","/assets/categories-BcI7CDwC.js","/assets/cellMoveRefusal-B-0wR68t.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-ajeARJdj.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C95iwhEj.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-Oh0SmFkn.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-3LhXXl1a.js","/assets/index-DTXEqyFf.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DqID4egb.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-C3Bv3lgg.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-9iE1kZFN.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BSEZRyx1.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-B7IJqsB1.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CNl-OKRR.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-C9_3YHYf.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-uqisuaX8.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CX3BB_n8.js","/assets/useMutation-BXudWp5R.js","/assets/useOpenParam-Bna32jeN.js","/assets/useStatusBands-CKw8VImm.js","/assets/useUrlScope-CPFzWzn7.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BPDWUw_i.js","/assets/uz_cyrl-D1c5jM0S.js","/assets/vfx-CyiveMt4.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-cyiBYlzr.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
