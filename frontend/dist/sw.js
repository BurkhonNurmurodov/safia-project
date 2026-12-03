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

const BUILD = "2026-12-03T04:25:58.517Z";
const PRECACHE = ["/","/assets/AdminPage-DP3EQn18.js","/assets/AdminTabs-DJZqV8G5.js","/assets/AiKeys-CwJ7MXkT.js","/assets/AnalysisBoard-khELlTbv.js","/assets/ApiAccess-CYU54nx3.js","/assets/AppLauncher-BGlRG-2v.js","/assets/Arc-DA_L45RJ.js","/assets/Assessment-CIQ5X54W.js","/assets/AssessmentGrade-BagryGzd.js","/assets/AssessmentList-CzhputWa.js","/assets/Assistant-BqYvEaXt.js","/assets/AttendanceCleanup-pwKeqva6.js","/assets/AttendanceUpload-Cy5MBcFB.js","/assets/AuditTable-C-Irddeg.js","/assets/Audits-C-FuXhTI.js","/assets/BolimsModal-DWH-iLi4.js","/assets/BrigadirProfile-Ma2defJW.js","/assets/BrigadirsKpi-mth3yuQ4.js","/assets/Broadcast-D57rJEp7.js","/assets/BroadcastReceivers-CJu8WmB3.js","/assets/BroadcastRecord-DJyTV0nI.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CDx1-Qql.js","/assets/CategoryLegendModal-CzVxGHkb.js","/assets/CellConcerns-DlP5pspM.js","/assets/CellDetails-9SE6uJTD.js","/assets/CellFormModal-DMfgIvOR.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DsFVC0a0.js","/assets/Cells-aKkYMzzk.js","/assets/ColumnFilter-kITUqTrf.js","/assets/ColumnsPicker-BKuXYY0c.js","/assets/CommentsModal-BLs948k2.js","/assets/ComparisonTable-t_cLcTFX.js","/assets/Concerns-DmbKIhCM.js","/assets/ConcernsPieces-DCW4F9yF.js","/assets/ContainerBolims-CR2001YH.js","/assets/ContainerFlow-B8W8WFQE.js","/assets/ContainerTotalsCard-BSjEYVQZ.js","/assets/Containers-2rFfDdkz.js","/assets/CountStepper-BA0armWJ.js","/assets/Daily-DMo6S7uB.js","/assets/DataSources-DEhChQ6C.js","/assets/DataTable-1XxPZFbb.js","/assets/DateRangePicker-FbAdb9Zl.js","/assets/DayReportView-DaXxu8eC.js","/assets/DayStepper-BacVeFE_.js","/assets/DayStrip-BjibbJU8.js","/assets/DbBackup-4cb2-BA1.js","/assets/Defects-n8Fvt39A.js","/assets/DemoWorld-BxJvlwQn.js","/assets/DifferenceBreakdown-CftmPak1.js","/assets/DocAudit-DRuO5KWj.js","/assets/DoneNoteModal-9DNa5SDp.js","/assets/Downtime-BdiQjA8N.js","/assets/Education-RvqDoqLu.js","/assets/EducationLesson-U5allO_R.js","/assets/EmptyState-BPYJkPHe.js","/assets/Equipment-CYjZX8vi.js","/assets/Exam-DAQUHnzh.js","/assets/ExamAdmin-7J3UzDqR.js","/assets/Factories-DbXqnAlf.js","/assets/FactorySelect-Dww8gWo0.js","/assets/Gamification-UmclDlLS.js","/assets/GroupBadge-D8b2WyPQ.js","/assets/HeatmapChart-J-MoqK9e.js","/assets/HourlyContainers-plVWrCIB.js","/assets/IdleCell-BQZsvGyB.js","/assets/IdleOwners-BdD6tTll.js","/assets/IdleSolutions-B-5HrpNC.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-DC1avz9L.js","/assets/Kelish-aBy4WiYp.js","/assets/Kitchen-DNTImzDe.js","/assets/KpiBits-D5QCx72-.js","/assets/KpiDeltaCard--YJNtPrp.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-D8TAz9WT.js","/assets/LeaderAppeal-CEzOh2m6.js","/assets/LeaderDailyTasks-CLC7hx0C.js","/assets/LeaderDayReport-DryEE6aA.js","/assets/LeaderNotCounting-C97emdnR.js","/assets/LeaderTasksAdmin-ChTUzBl4.js","/assets/LeaderUnitReport-67tzAXYN.js","/assets/Leaderboard-H7XL8akq.js","/assets/Leaders-Dt0Xn1kT.js","/assets/LeadersKpi-DY_G8y3Z.js","/assets/Lightbox-CY4LNOPW.js","/assets/LiveOverview-BviznJ9R.js","/assets/Login-CayWOUrv.js","/assets/Logs-DyCuknGR.js","/assets/LostWorkers-B_B__uER.js","/assets/NotFound-CKzaQ0XX.js","/assets/Notifications-5h8TOb0Z.js","/assets/NotionTasks-Bi6z4h8N.js","/assets/NotionTrackerSettings-DZNpUiq-.js","/assets/Ontime-CfMhRQtq.js","/assets/OrgChart-BSCGMWs6.js","/assets/Ovens-CIeZd1rY.js","/assets/OvensSettings-Bx0VwArA.js","/assets/Overview-CrFglI3y.js","/assets/OwnerChip-JCRWTNx7.js","/assets/Pagination-CN92kvLb.js","/assets/People-DzIxViPH.js","/assets/PerenaladkaFactTable-BhFPTK4d.js","/assets/Permissions-BtiMZpGl.js","/assets/PersonCard-CJ8VaAfy.js","/assets/PersonTile-DqYQSQRt.js","/assets/PlanFulfillment-CS-v7lyZ.js","/assets/Production-L72i-tYN.js","/assets/ProductionUpload-GQGW1jLi.js","/assets/Profile-CVOXPVTv.js","/assets/ProfileAvatar-Co0aOsrZ.js","/assets/ProfilesManagement-Cu_1UO0v.js","/assets/ProofCamera-C2hEROJA.js","/assets/ProofPhoto-CEupIJge.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-C1vX6Shq.js","/assets/RawRows-Bprafo6L.js","/assets/Reports-BIxZngWi.js","/assets/RequestStateChip-Y4W51-yi.js","/assets/RichTextEditor-C8F4vcQz.js","/assets/SaveState-B1Rdls4j.js","/assets/SdPanelSettings-BYAtwuRB.js","/assets/SearchInput-DqNi20eH.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CNDsVViS.js","/assets/ShiftDaily-BwEBZ_Xr.js","/assets/ShiftTimes-B-MJHLLc.js","/assets/SkuDetails-v8oebCk4.js","/assets/SkuHistory-D8x7u6qh.js","/assets/Skus-CXlm5Dd_.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-DWJCyWUT.js","/assets/Staff-Pn8Iw1mt.js","/assets/StaffListAtCheck-CgbjkDzd.js","/assets/StatusBadge-BoUQbKcF.js","/assets/StatusBandsModal-CySWwgkr.js","/assets/TargetGoal-t6IXxYgV.js","/assets/Targets-C-qLqmSt.js","/assets/TaskerResults-CImnW19s.js","/assets/TaskerSettings-D54uc0JF.js","/assets/Tasks-Bh97iI3g.js","/assets/TgProfile-2Gl7t5QX.js","/assets/TimeWheelPicker-Bykxf1jb.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-Bpew2GA4.js","/assets/TrelloAnalytics-Nu8fB_Je.js","/assets/TrelloSettings-z1lvFaC9.js","/assets/TrendChart-D-sNPKno.js","/assets/TripleSpeedometer-BzlpixW0.js","/assets/Trudoyomkost-BRYUJmD4.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CZyc2Mpf.js","/assets/UsersManagement-C2NKGMZf.js","/assets/VerifixPage-Np5Tv3Ic.js","/assets/VerifixParity-DQV6A5uq.js","/assets/VfxApiMap-B9aFCtpZ.js","/assets/VfxDictionaries-CXmgcw-P.js","/assets/VfxEmployees-DiUYGuBN.js","/assets/VfxHrMoves-DBAIC5d8.js","/assets/VfxJobs-B1D7wG1-.js","/assets/VfxPhoto-DshhZETJ.js","/assets/VfxShifts-fVLAZpJW.js","/assets/VfxState-Bdl2gndF.js","/assets/VfxTimebooks-B-zNzK8G.js","/assets/VfxTimesheet-0Z0UrMf9.js","/assets/WatchProgress-CVEWOUia.js","/assets/WebLogin-BRwwpnIC.js","/assets/WorkersAttendance-CYge2n46.js","/assets/WorkersComposition-6F63dIME.js","/assets/WorkersMovements-BlSVtQH8.js","/assets/WorkersPage-CBf0FXIF.js","/assets/Zagruzka-BfJ1CTJX.js","/assets/ZagruzkaCell-CFmILMHO.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-D--DY27P.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DPi4pv06.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-pxURQNRY.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DAaBU9Z_.js","/assets/broadcastTree-C5r9bPIp.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-oi1_XrTV.js","/assets/categories-D-bAT448.js","/assets/cellMoveRefusal-DS3HwyC3.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CqsBgdht.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-D_qJDhEW.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CLtNGY7I.css","/assets/index-lN9EXEAw.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BWSNEUpJ.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BD7WQ4QE.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DW9OnnnM.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CR7PO0ty.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DXtV9QoD.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BAxkPrx2.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-B4LICCrQ.js","/assets/useMutation-Cy-VS0ZB.js","/assets/useOpenParam-DsJ-Q5Ol.js","/assets/useStatusBands-DA0fizI8.js","/assets/useUrlScope-zUBz2Qvt.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-BQmDLVuq.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DU65Ibk1.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
