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

const BUILD = "2026-12-03T15:51:12.405Z";
const PRECACHE = ["/","/assets/AdminPage-BpVpeqbq.js","/assets/AdminTabs-DWWMgugm.js","/assets/AiKeys-DsqR1vlU.js","/assets/AnalysisBoard-CaGcXS3Q.js","/assets/ApiAccess-Br2NlWoM.js","/assets/AppLauncher-GPFyWvT8.js","/assets/Arc-DPy0Z9x8.js","/assets/Assessment-CwUP2VI1.js","/assets/AssessmentGrade-C1Mxcxuw.js","/assets/AssessmentList-DciQ-_81.js","/assets/Assistant-Cb33hr6H.js","/assets/AttendanceCleanup-06zTW11U.js","/assets/AttendanceUpload-CgpnwPxQ.js","/assets/AuditTable-CoLs1rUp.js","/assets/Audits-D7v5r9Ui.js","/assets/BolimsModal-3FAMYyiU.js","/assets/BrigadirProfile-B-MUSaNU.js","/assets/BrigadirsKpi-CdfF3080.js","/assets/Broadcast-WP_573-Q.js","/assets/BroadcastReceivers-DK7eEpw8.js","/assets/BroadcastRecord-CPew-SHr.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-DFm4Vkfy.js","/assets/CategoryLegendModal-DGXmeNV9.js","/assets/CellConcerns-DRnzA553.js","/assets/CellDetails-CeVn5MmC.js","/assets/CellFormModal-C2ND73MZ.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-Jznpn06v.js","/assets/Cells-CsZp6LC7.js","/assets/ColumnFilter-88zFf118.js","/assets/ColumnsPicker-D0M_QQE3.js","/assets/CommentsModal-CHSrUfa7.js","/assets/ComparisonTable-ClnhKKGi.js","/assets/Concerns-DTyObOV-.js","/assets/ConcernsPieces-BcS6dYej.js","/assets/ContainerBolims-ClY35mWd.js","/assets/ContainerFlow-Cfn4Ss7W.js","/assets/ContainerTotalsCard-B3rc7d7o.js","/assets/Containers-CfO1oIb7.js","/assets/CountStepper-kpfEU52k.js","/assets/Daily-DjVv7MNW.js","/assets/DataSources-U0464s6r.js","/assets/DataTable-CeR98M6Q.js","/assets/DateRangePicker-B3COfTot.js","/assets/DayReportView-D3NSYTfa.js","/assets/DayStepper-CRmPtRMv.js","/assets/DayStrip-CJSreHCd.js","/assets/DbBackup-VI6Zb1Qo.js","/assets/Defects-PDw3cEN7.js","/assets/DemoWorld-CkxX_X6U.js","/assets/DifferenceBreakdown-2niLx0bX.js","/assets/DocAudit-DQLZkhVW.js","/assets/DoneNoteModal-B3KqD3G3.js","/assets/Downtime-COPoIn3p.js","/assets/Education-C788kEJ3.js","/assets/EducationLesson-55sapHYn.js","/assets/EmptyState-D0v7qrOv.js","/assets/Equipment-DsTqBsHr.js","/assets/Exam-BFXtOtV6.js","/assets/ExamAdmin-BUhx6iVF.js","/assets/Factories-B00wc31Z.js","/assets/FactorySelect-DjdcFaFd.js","/assets/Gamification-CXQ4AvDL.js","/assets/GroupBadge-B8sQXfM0.js","/assets/HeatmapChart-DsklF5Ll.js","/assets/HourlyContainers-CZ0A3IzW.js","/assets/IdleCell-Djk-yL1W.js","/assets/IdleOwners-DPbehIUB.js","/assets/IdleSolutions-C8dR4zHb.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-C09dMs02.js","/assets/Kelish-CdeLYhVS.js","/assets/Kitchen-DB9DsQA1.js","/assets/KpiBits-1a5HXDH-.js","/assets/KpiDeltaCard-DolNXpMT.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BFQbafKd.js","/assets/LeaderAppeal-BiRRyT_o.js","/assets/LeaderDailyTasks-CXifGpip.js","/assets/LeaderDayReport-Bk7pr7tI.js","/assets/LeaderNotCounting-auvWy6o0.js","/assets/LeaderTasksAdmin-B1re9C-w.js","/assets/LeaderUnitReport-CSp1tQpM.js","/assets/Leaderboard-D9HkqPoE.js","/assets/Leaders-CbvUkLE_.js","/assets/LeadersKpi-C6ThVReF.js","/assets/Lightbox-Bpd4u3pY.js","/assets/LiveOverview-DgA0SXj3.js","/assets/Login-DXakRm_A.js","/assets/Logs-DJZWk9aX.js","/assets/LostWorkers-BDa51k8P.js","/assets/NotFound-CiXrXBtC.js","/assets/Notifications-rsKBjlxl.js","/assets/NotionTasks-DnwiyR7f.js","/assets/NotionTrackerSettings-BP2PkGye.js","/assets/Ontime-C4MeodWa.js","/assets/OrgChart-ljEDtd4Z.js","/assets/Ovens-CrzHWsLl.js","/assets/OvensSettings-0PUOF-DP.js","/assets/Overview-CcTMAydl.js","/assets/OwnerChip-DD68UKQU.js","/assets/Pagination-D9UHzgne.js","/assets/People-ByZm06QF.js","/assets/PerenaladkaFactTable-BG5zEz1Z.js","/assets/Permissions-DRKQfOMP.js","/assets/PersonCard-Buls3wbP.js","/assets/PersonTile-ruZehKqk.js","/assets/PlanFulfillment-iiCls2zK.js","/assets/Production-CjWltRdR.js","/assets/ProductionUpload-BufaUvJh.js","/assets/Profile-BZ7mkMLU.js","/assets/ProfileAvatar-CCtWwqo9.js","/assets/ProfilesManagement-CvyN4Tjg.js","/assets/ProofCamera-C8Jmq-uv.js","/assets/ProofPhoto-BVEg1_bW.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-BfEZcuqB.js","/assets/RawRows-DcCcoTyI.js","/assets/Reports-Ci8WefbB.js","/assets/RequestStateChip-CpCJxzPg.js","/assets/RichTextEditor-Cw9Am74F.js","/assets/SaveState-CGNSfxiR.js","/assets/SdPanelSettings-DMDkPGHv.js","/assets/SearchInput-D7LeAqxk.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-Dct3wuQa.js","/assets/ShiftDaily-DSQ5ecIJ.js","/assets/ShiftTimes-Dcqf5cRt.js","/assets/SkuDetails-hD6P1-2z.js","/assets/SkuHistory-CXaQHrkY.js","/assets/Skus-DE-yAC43.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-yaZJm4vm.js","/assets/Staff-BbrR-jfC.js","/assets/StaffListAtCheck-BYhvWjCq.js","/assets/StatusBadge-DfVvnBDj.js","/assets/StatusBandsModal-4hT1E-1Q.js","/assets/TargetGoal-CeKJuMKr.js","/assets/Targets-C1BGmPrK.js","/assets/TaskerResults-Ca2a7tiM.js","/assets/TaskerSettings-Bd_X0bQr.js","/assets/Tasks-pFzDUTmt.js","/assets/TgProfile-CJYk0xy6.js","/assets/TimeWheelPicker-BzlaFpw2.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CbPuF28V.js","/assets/TrelloAnalytics-CjoCDU7Z.js","/assets/TrelloSettings-Doruo8SL.js","/assets/TrendChart-Cb577MO0.js","/assets/TripleSpeedometer-BKObSacA.js","/assets/Trudoyomkost-S_kjF_1S.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CxUdOS-f.js","/assets/UsersManagement-BbTQgD2z.js","/assets/VerifixPage-CZUTdw0o.js","/assets/VerifixParity-CMkoyD1p.js","/assets/VfxApiMap-CfgMZ3bT.js","/assets/VfxDictionaries-B_zCn5qA.js","/assets/VfxEmployees-BwPyNI3e.js","/assets/VfxHrMoves-CwK5uJ50.js","/assets/VfxJobs-Dt3Yyy27.js","/assets/VfxPhoto-CA7trzF5.js","/assets/VfxShifts-17ShCYGc.js","/assets/VfxState-ClKAQ1a3.js","/assets/VfxTimebooks-B_4UqvwH.js","/assets/VfxTimesheet-BLU4sU3t.js","/assets/WatchProgress-BaCYUaG8.js","/assets/WebLogin-Crj-cT0e.js","/assets/WorkersAttendance-CNz66yUm.js","/assets/WorkersComposition-BP6C4QYW.js","/assets/WorkersMovements-CfY_eEDz.js","/assets/WorkersPage-DRXdZ10m.js","/assets/Zagruzka-DcsumMaH.js","/assets/ZagruzkaCell-BfpEyH1k.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DQ59XsZw.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-sBn9qsQc.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Cyasfnde.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-oBAA-3Zu.js","/assets/broadcastTree-DZKU-F4c.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BLBrSXlr.js","/assets/categories-DS3VsI7t.js","/assets/cellMoveRefusal-ChUpM7ny.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bdq58Dji.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Caj62Chk.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-DJ5JVo4J.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-COHEW0-M.js","/assets/index-CP1lonpU.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BfVjOhoC.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DDS3kRMm.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BNh5hDXF.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Dy-Vwi6S.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/ru-D1SMMaND.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-EgIJfhGV.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Bg-8msFJ.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Bo2MOUDd.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DlccRWia.js","/assets/useMutation-CkH69GdN.js","/assets/useOpenParam-Bp5Xq-5F.js","/assets/useStatusBands-DwGopuWz.js","/assets/useUrlScope-DSRP3CNi.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BLGc0WWy.js","/assets/uz_cyrl-JMJYlcdb.js","/assets/vfx-BsHp7S1E.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-CoU-TSsD.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
