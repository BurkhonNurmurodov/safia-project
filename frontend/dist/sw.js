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

const BUILD = "2026-12-04T19:39:56.454Z";
const PRECACHE = ["/","/assets/AdminPage-C93PK4ha.js","/assets/AdminTabs-CR57F-sr.js","/assets/AiKeys-CsKrf6O8.js","/assets/AnalysisBoard-B_f4-XMJ.js","/assets/ApiAccess-BNDrEfht.js","/assets/AppLauncher-BYYKEVNU.js","/assets/Arc-C-UiAcVC.js","/assets/Assessment-DXfGJEGO.js","/assets/AssessmentGrade-T6Q7_4GD.js","/assets/AssessmentList-BqYl8UyS.js","/assets/Assistant-DsQBMF-h.js","/assets/AttendanceCleanup-Ctx1s9i3.js","/assets/AttendanceUpload-CSn1kr2J.js","/assets/AuditTable-D9TwJIF3.js","/assets/Audits-BV7U7vbM.js","/assets/BolimsModal-BBCBc1US.js","/assets/Brak-yKznhmsj.js","/assets/BrigadirProfile-CM9kJtkH.js","/assets/BrigadirsKpi-BGV9t4UU.js","/assets/Broadcast-DdVVQyEt.js","/assets/BroadcastReceivers-c-SizqA6.js","/assets/BroadcastRecord-sk92CoHN.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-BiYxkidQ.js","/assets/CategoryLegendModal-CZUeTnyF.js","/assets/CellConcerns-E7FBvN8P.js","/assets/CellDetails-DfVs8tfE.js","/assets/CellFormModal-BYPqOrAT.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-CoDYbgdf.js","/assets/Cells-Bj7BTx0r.js","/assets/ColumnFilter-DnCIIfpf.js","/assets/ColumnsPicker-Bxh3xcAw.js","/assets/CommentsModal-CFwpCyuX.js","/assets/ComparisonTable-g4dqB13e.js","/assets/Concerns-CxKejUZB.js","/assets/ConcernsPieces-DWBiuFiJ.js","/assets/ContainerBolims-D7E50VOh.js","/assets/ContainerFlow-CnHp7-u9.js","/assets/ContainerTotalsCard-BfsCG4y_.js","/assets/Containers-C7WQAJ6U.js","/assets/CountStepper-CuYi_Hm8.js","/assets/Daily-Lp5D0gDF.js","/assets/DataSources-CfF9XIDQ.js","/assets/DataTable-FTcTTcNo.js","/assets/DateRangePicker-k4NeNL8O.js","/assets/DayReportView-BlR36gyz.js","/assets/DayStepper-CCqM0aWk.js","/assets/DayStrip-VVCouDES.js","/assets/DbBackup-DA6IsY1M.js","/assets/Defects-DG35-K-y.js","/assets/DemoWorld-CSvMZRp6.js","/assets/DifferenceBreakdown-D2ojIbCU.js","/assets/DocAudit-CUvWKJye.js","/assets/DoneNoteModal-Ccjl2NCK.js","/assets/Downtime--9tQ0az-.js","/assets/Education-C0dSYuRc.js","/assets/EducationLesson-BZMKDDp0.js","/assets/EmptyState-C9FJ_6kJ.js","/assets/Equipment-D3h7VnJi.js","/assets/Exam-C9Qg8Cpq.js","/assets/ExamAdmin-DbpeFcF7.js","/assets/Factories-CEVY_w_T.js","/assets/FactorySelect-CQROe7nV.js","/assets/Gamification-BqAlSHFK.js","/assets/GroupBadge-fKASLDJb.js","/assets/HeatmapChart-Cd8sWUIE.js","/assets/HourlyContainers-BWj0LSv7.js","/assets/IdleCell-C8sGv0-E.js","/assets/IdleOwners-D9Fk1By1.js","/assets/IdleSolutions-BHMHvtKr.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-Lj1Wc6fK.js","/assets/Kelish-D_YCABrd.js","/assets/Kitchen-DIGEwAmP.js","/assets/KpiBits-DVN1SgH9.js","/assets/KpiDeltaCard-BvSz_WU9.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-DIM8UVBj.js","/assets/LeaderAppeal-C29vV84R.js","/assets/LeaderDailyTasks-BQsFVySg.js","/assets/LeaderDayReport-aTI809h-.js","/assets/LeaderNotCounting-CstxAJzw.js","/assets/LeaderTasksAdmin-lgxLGOfy.js","/assets/LeaderUnitReport-DCdQLwt0.js","/assets/Leaderboard-Ct45IpJA.js","/assets/Leaders-BxbHfhv5.js","/assets/LeadersKpi-BxtFROeH.js","/assets/Lightbox-Dg8NSw2P.js","/assets/LiveOverview-CVNC3aeG.js","/assets/Login-BXe-wys-.js","/assets/Logs-CGQsbn3C.js","/assets/LostWorkers-BvSDjwET.js","/assets/NotFound-A9X9UoBn.js","/assets/Notifications-DlQayC3U.js","/assets/NotionTasks-CjUpkU1f.js","/assets/NotionTrackerSettings-obyMoP36.js","/assets/Ontime-BESkJkh3.js","/assets/OrgChart-BOxJK7op.js","/assets/Ovens-DHf6hVDl.js","/assets/OvensSettings-C6r6R87W.js","/assets/Overview-BHJIhqNN.js","/assets/OwnerChip-D-YMouOq.js","/assets/Pagination-uEL45Ncq.js","/assets/People-DHNOC-nm.js","/assets/PerenaladkaFactTable-DDS4yM7I.js","/assets/Permissions-DSJ--cRx.js","/assets/PersonCard-BlUBSkuG.js","/assets/PersonTile-BzFiiano.js","/assets/PlanFulfillment-yWW1z9TP.js","/assets/Production-CpAnyY5y.js","/assets/ProductionUpload-DVduiWfa.js","/assets/Profile-96uPHPny.js","/assets/ProfileAvatar-DdpR33Sr.js","/assets/ProfilesManagement-COvvgqx8.js","/assets/ProofCamera-C7rqdv3R.js","/assets/ProofPhoto-DjMf3LgQ.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-Bbhwp7G3.js","/assets/RawRows-U6yK4xQD.js","/assets/Reports-CMTMZFnZ.js","/assets/RequestStateChip-QeihgQtS.js","/assets/RichTextEditor-BUeAbtV4.js","/assets/SaveState-D4qt5g35.js","/assets/SdPanelSettings-B66Hjrdu.js","/assets/SearchInput-KXLMC9IN.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-1oHv9cxQ.js","/assets/ShiftDaily-oIYY7zGo.js","/assets/ShiftTimes-BtB5ejVr.js","/assets/SkuDetails-BWLd9HGu.js","/assets/SkuHistory-Dk2gmItE.js","/assets/Skus-CO0LFgSh.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-BTQJaR0F.js","/assets/Staff-C8VSPKTD.js","/assets/StaffListAtCheck-BTI8HnvE.js","/assets/StatusBadge-C3tPz5Yn.js","/assets/StatusBandsModal-CFngGkeJ.js","/assets/TargetGoal-DgoKnU8Y.js","/assets/Targets-_CqPpNxw.js","/assets/TaskerResults-CTa_waTG.js","/assets/TaskerSettings-CrIOvOzy.js","/assets/Tasks-DNGIqCuu.js","/assets/TechAnalytics-fOdoAx9t.js","/assets/TechArchive-BbWiXGO8.js","/assets/TechCells-Cw3aksKF.js","/assets/TechEntry-BnjLq5qo.js","/assets/TechJournal-zHyX-x77.js","/assets/TechProblems-LliRyBFc.js","/assets/TechReport-CLML11Gu.js","/assets/TechStandards-DPrVqyi7.js","/assets/TgProfile-CSNzO6fa.js","/assets/TimeWheelPicker-900WVrMr.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-2RY1S8yE.js","/assets/TrelloAnalytics-XntTQ_2P.js","/assets/TrelloSettings-CVnhDVqD.js","/assets/TrendChart-CvxFrxaM.js","/assets/TripleSpeedometer-WZtXi--l.js","/assets/Trudoyomkost-Ch1Wj2zQ.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BBNlYxgT.js","/assets/UsersManagement-lTUkS3wB.js","/assets/VerifixPage-B5Fk80rJ.js","/assets/VerifixParity-Bfp9eNUN.js","/assets/VfxApiMap-B3Y6Qs9l.js","/assets/VfxDictionaries-CV7h-dlo.js","/assets/VfxEmployees-CWc5y1A9.js","/assets/VfxHrMoves-CKGOovkV.js","/assets/VfxJobs-DemnZxwE.js","/assets/VfxPhoto-woC6vnwB.js","/assets/VfxShifts-DYJz9jxd.js","/assets/VfxState-ClrXTuKw.js","/assets/VfxTimebooks-DoeDz7O0.js","/assets/VfxTimesheet-BoVhMtnJ.js","/assets/WatchProgress-DVWW7SIo.js","/assets/WebLogin-K_XVrNEu.js","/assets/WorkersAttendance-DAZJ4epL.js","/assets/WorkersComposition-DNFy8CxH.js","/assets/WorkersMovements-CVV9YjOt.js","/assets/WorkersPage-CnA66vzS.js","/assets/Zagruzka-D2uWzdYi.js","/assets/ZagruzkaCell-BCrwOHA1.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-OGLaVXrE.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-C7QpoX8o.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-f_8RuJGi.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DzCM0AXT.js","/assets/broadcastTree-CT1O7oJd.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BNFURcp2.js","/assets/categories-BxX3sQJx.js","/assets/cellMoveRefusal-DHjoFXFq.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-t3yhn7te.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DEMnotYl.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-CYKb5ugY.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-Df6zBDUE.js","/assets/index-rvv-7e3H.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CceAc1nA.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-sbD1KBqB.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DmNgICen.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Br2fwLQe.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-0lx07VHg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-dJctyQuH.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CI96WlhF.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BJgQQnfq.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BaKeyo_F.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Ba7xPi6M.js","/assets/useMutation-DdU_s6HA.js","/assets/useOpenParam-DmMj3GBP.js","/assets/useStatusBands-lw5KE6uS.js","/assets/useUrlScope-CIBF_Mez.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Ci7Ov-PO.js","/assets/uz_cyrl-BK_SiP65.js","/assets/vfx-ZSDY3exh.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Dxsmx7ot.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
