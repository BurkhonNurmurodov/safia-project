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

const BUILD = "2026-12-01T09:01:12.325Z";
const PRECACHE = ["/","/assets/AdminPage-BWxbcxTA.js","/assets/AdminTabs-DK8r8KRG.js","/assets/AiKeys-Dep2GQJA.js","/assets/AnalysisBoard-D2yywGDr.js","/assets/ApiAccess-DCKEbCr_.js","/assets/AppLauncher-Il0QFQIr.js","/assets/Arc-Ch95-bja.js","/assets/Assessment-BpsCUr0Y.js","/assets/AssessmentGrade-I2a46fSx.js","/assets/AssessmentList-CQ59b0pA.js","/assets/Assistant-CJlql4p_.js","/assets/AttendanceCleanup-DexpNfpF.js","/assets/AttendanceUpload-Co78ZFie.js","/assets/AuditTable-i4nF7NXZ.js","/assets/Audits-BfoBrzsY.js","/assets/BolimsModal-BjFIzEAR.js","/assets/BrigadirProfile-DaBl5YKs.js","/assets/BrigadirsKpi-DJZ0jS4J.js","/assets/Broadcast-Bu_bEGlZ.js","/assets/BroadcastReceivers-B5gvzoVk.js","/assets/BroadcastRecord-Bamyk5Ch.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-DfPLDytr.js","/assets/CategoryLegendModal-CS21FXeM.js","/assets/CellConcerns-q3g8VFHf.js","/assets/CellDetails-BNDeGXXp.js","/assets/CellFormModal-BKvNadU0.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-C6PnUxeU.js","/assets/Cells-DqRCPE6g.js","/assets/ColumnFilter-D3hDpuDV.js","/assets/ColumnsPicker-GYkEW_JE.js","/assets/CommentsModal-CUUE4Y_A.js","/assets/ComparisonTable-DEUCwDf5.js","/assets/Concerns-ha6umY7E.js","/assets/ConcernsPieces-w9d6pRec.js","/assets/ContainerBolims-B_a1GN56.js","/assets/ContainerFlow-D8ndolPg.js","/assets/ContainerTotalsCard-BlvxI_37.js","/assets/Containers-CUgjhc-s.js","/assets/CountStepper-CwXvU_tT.js","/assets/Daily-CYyVSzPy.js","/assets/DataSources-DhMLEE6J.js","/assets/DataTable-BEF6DFL0.js","/assets/DateRangePicker-DEgzc6Yj.js","/assets/DayReportView-MV-i-vIg.js","/assets/DayStepper-BdRKtB8E.js","/assets/DayStrip-DFSYG2RL.js","/assets/DbBackup-DEIsspjq.js","/assets/Defects-CMjg8EoX.js","/assets/DemoWorld-CCS6mAvb.js","/assets/DifferenceBreakdown-DixGeOI6.js","/assets/DocAudit-Du4n3iKk.js","/assets/DoneNoteModal-CrbroqE3.js","/assets/Downtime-DfS1TBOK.js","/assets/Education-CZuRqPN5.js","/assets/EducationLesson-Dtp2_zvg.js","/assets/EmptyState-DAksTUGd.js","/assets/Equipment-JAydpefC.js","/assets/Exam-DnPSqZgb.js","/assets/ExamAdmin-CzhbJJGm.js","/assets/Factories-DNJ1dplg.js","/assets/FactorySelect-CUeoBX67.js","/assets/Gamification-D7wPjrWD.js","/assets/GroupBadge-BSX9fhG1.js","/assets/HeatmapChart-C7dMxgNJ.js","/assets/HourlyContainers-DWzRWUXb.js","/assets/IdleCell-5rWExSln.js","/assets/IdleOwners-rL6O7AF_.js","/assets/IdleSolutions-Y6EdCybL.js","/assets/KPICard-C6FxMW8B.js","/assets/Kaizen-DGR40FH7.js","/assets/Kelish-CWXHuC52.js","/assets/Kitchen-C8m0qOtr.js","/assets/KpiBits-26JNy5cm.js","/assets/KpiDeltaCard-DCHhyzS_.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-TjOQdNwa.js","/assets/LeaderAppeal-xGrAPUUj.js","/assets/LeaderDailyTasks-C2UtrgOl.js","/assets/LeaderDayReport-VWz4QzCd.js","/assets/LeaderNotCounting-DKheZ-nu.js","/assets/LeaderTasksAdmin-NsipDrpc.js","/assets/LeaderUnitReport-B1HIXawA.js","/assets/Leaderboard-Cth2ZHsI.js","/assets/Leaders-qcpVj5F0.js","/assets/LeadersKpi-BAHm7O5S.js","/assets/Lightbox-BKwdz6Xs.js","/assets/LiveOverview-CpfL6N-N.js","/assets/Login-BScDnLgZ.js","/assets/Logs-DuhPll-c.js","/assets/LostWorkers-CfUjrGqt.js","/assets/NotFound-BviHpfxD.js","/assets/Notifications-BJA-5d6j.js","/assets/NotionTasks-C8aTVSZe.js","/assets/NotionTrackerSettings-BGB3trDl.js","/assets/Ontime-qwUIvRFU.js","/assets/OrgChart-BgaZXXIE.js","/assets/Ovens-C3Bo4pFm.js","/assets/OvensSettings-DmPe6-mq.js","/assets/Overview-CZBdM832.js","/assets/OwnerChip-CL-65Cs5.js","/assets/Pagination-8Xbgy5Gi.js","/assets/People-Bm0SNnRv.js","/assets/PerenaladkaFactTable-gdK3s14n.js","/assets/Permissions-C_IOhNW3.js","/assets/PersonCard-DRYbq9WD.js","/assets/PlanFulfillment-BAUHGp2f.js","/assets/Production-DAGG4Ttf.js","/assets/ProductionUpload-aF1neDmQ.js","/assets/Profile-BhA0zOLX.js","/assets/ProfileAvatar-By6UN_mo.js","/assets/ProfilesManagement-CexiLxxI.js","/assets/ProofCamera-CIRmApry.js","/assets/ProofPhoto-P-dFZ_gd.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-CgJUPdbe.js","/assets/RawRows-C9t6ffbG.js","/assets/Reports-1rcUGtRs.js","/assets/RequestStateChip-BwSt0uFg.js","/assets/RichTextEditor-CUtskSdu.js","/assets/SaveState-hD_iExn3.js","/assets/SdPanelSettings-Fh37fqYK.js","/assets/SearchInput-B92KCpNC.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-BwyV4ZUs.js","/assets/ShiftDaily-Bc7XBAxi.js","/assets/ShiftTimes-BxWsesMB.js","/assets/SkuHistory-Cm7uHwH9.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-B4D7VR2X.js","/assets/StaffListAtCheck-IA9VS9W3.js","/assets/StatusBadge-CdDxDUL3.js","/assets/StatusBandsModal-D8isvWZA.js","/assets/TargetGoal-slvdvh1t.js","/assets/Targets-dIVHpk_A.js","/assets/TaskerSettings-DmZysvYN.js","/assets/Tasks-B6jxtUwv.js","/assets/TgProfile-CTsCLPo6.js","/assets/TimeWheelPicker-CKE0AVpv.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-D9Rmt2PU.js","/assets/TrelloAnalytics-BdqkE8Ry.js","/assets/TrelloSettings-BqxIG_Cp.js","/assets/TrendChart-Cc9iuImL.js","/assets/TripleSpeedometer-Dfnm0AqG.js","/assets/Trudoyomkost-Rv9ZOnTv.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-gX6I4XMB.js","/assets/UsersManagement-8j3Z3QQQ.js","/assets/VerifixPage-BfsKISNU.js","/assets/VerifixParity-CUg4u6bu.js","/assets/VfxApiMap-DhP7LdP1.js","/assets/VfxDictionaries-C6d6ezsS.js","/assets/VfxEmployees-ugYYAwhO.js","/assets/VfxHrMoves-C9vOQphg.js","/assets/VfxJobs-Bfrcy_DB.js","/assets/VfxPhoto-IdrCdYTD.js","/assets/VfxShifts-BMuq50cz.js","/assets/VfxState-BplFFbYi.js","/assets/VfxTimebooks-OyrCpBDC.js","/assets/VfxTimesheet-C_U0CCM1.js","/assets/WatchProgress-BQ067enL.js","/assets/WebLogin-CGBmPfYR.js","/assets/WorkersAttendance-Co8paRpA.js","/assets/WorkersComposition-CtKRr0lw.js","/assets/WorkersMovements-Cnnh94EL.js","/assets/WorkersPage-ByZq_QgM.js","/assets/Zagruzka-CgKk0m83.js","/assets/ZagruzkaCell-DXfyxmdT.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CBGrFsSV.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-9D1Rc77T.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-UXdfAuYO.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BTmc51yC.js","/assets/broadcastTree-Vo9WKjBy.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-32aBksCm.js","/assets/categories-DLgIdIhZ.js","/assets/cellMoveRefusal-DsIANws3.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Dc3AVGgy.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BgDAKg5i.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-a602bisJ.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BSwkfNZS.css","/assets/index-DKeLtsUP.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DIxkL_Sh.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-B9-Q94WE.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Bc8w6OLh.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-esXXPi3B.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-CV4e3RSP.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CLaJBx9P.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-gHRQTG9A.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Cdnva102.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BUgmXId2.js","/assets/useMutation-D5w_-i3T.js","/assets/useOpenParam-BhFP917z.js","/assets/useStatusBands-CS2Wl2Gf.js","/assets/useUrlScope-CZBmE4gM.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-9gXdwsYH.js","/assets/uz_cyrl-BUE5x8LR.js","/assets/vfx-2dvVGcKd.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-MNAmOADB.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
