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

const BUILD = "2026-12-03T05:54:57.958Z";
const PRECACHE = ["/","/assets/AdminPage-BONNbe7u.js","/assets/AdminTabs-BqJSWjbV.js","/assets/AiKeys-BiQXp1RT.js","/assets/AnalysisBoard-B7jBb4EO.js","/assets/ApiAccess-BZnvOn5S.js","/assets/AppLauncher-Cp7w68Fe.js","/assets/Arc-BTWj8Do9.js","/assets/Assessment-CQXYdjuL.js","/assets/AssessmentGrade-DitfC2Sc.js","/assets/AssessmentList-D-douWeX.js","/assets/Assistant-DdQc7Ak3.js","/assets/AttendanceCleanup-CHv95V8w.js","/assets/AttendanceUpload-DqWa-D3y.js","/assets/AuditTable-B9TNzIHo.js","/assets/Audits-CxLq22KQ.js","/assets/BolimsModal-C8adTa3V.js","/assets/BrigadirProfile-CCR6pu96.js","/assets/BrigadirsKpi-CShce6dO.js","/assets/Broadcast-DhLl0A63.js","/assets/BroadcastReceivers-BpFJNYWO.js","/assets/BroadcastRecord-BYdfuZBp.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-C06fIatK.js","/assets/CategoryLegendModal-qDYLPDJx.js","/assets/CellConcerns-CDhry2Id.js","/assets/CellDetails-Baimh9-a.js","/assets/CellFormModal-OIsaYlH8.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DEnlI4Kx.js","/assets/Cells-DEA5PzYw.js","/assets/ColumnFilter-DYXRip9T.js","/assets/ColumnsPicker-DGnjsfJQ.js","/assets/CommentsModal-B4rHMbfd.js","/assets/ComparisonTable-DhlWo6oq.js","/assets/Concerns-S_2hAcCw.js","/assets/ConcernsPieces-DM_l5euS.js","/assets/ContainerBolims-BRdqpN7z.js","/assets/ContainerFlow-GM1eTsuB.js","/assets/ContainerTotalsCard-BN7HaT04.js","/assets/Containers-DBEFtLXo.js","/assets/CountStepper-DcouWOwc.js","/assets/Daily-CPXD0UgG.js","/assets/DataSources-BR8qC7jj.js","/assets/DataTable-CvWtBnVf.js","/assets/DateRangePicker-GuoVitVC.js","/assets/DayReportView-kuuZ3syr.js","/assets/DayStepper-DAtiL3ET.js","/assets/DayStrip-DEYwRQPY.js","/assets/DbBackup-C7y-FYAZ.js","/assets/Defects-DWVoet64.js","/assets/DemoWorld-FY_JUmnz.js","/assets/DifferenceBreakdown-07jwvFCx.js","/assets/DocAudit-DKraax3l.js","/assets/DoneNoteModal-eTpeSTxi.js","/assets/Downtime-HK5WIpnP.js","/assets/Education-AbrvswYf.js","/assets/EducationLesson-C_xw5RZv.js","/assets/EmptyState-DF3HNEx0.js","/assets/Equipment-CW1VZnMA.js","/assets/Exam-BlPAXdVd.js","/assets/ExamAdmin-BmqVemRv.js","/assets/Factories-BrUXSnvf.js","/assets/FactorySelect-BFc0TL_R.js","/assets/Gamification-CQqbyOUy.js","/assets/GroupBadge-DdHoeagG.js","/assets/HeatmapChart-qjwElk8X.js","/assets/HourlyContainers-UITR1KHO.js","/assets/IdleCell-DCht1pBb.js","/assets/IdleOwners-CemF2mhq.js","/assets/IdleSolutions-CVD16Q6A.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-CvH4Xpux.js","/assets/Kelish-ccYGVAwy.js","/assets/Kitchen-DPgdxY7M.js","/assets/KpiBits-Qgt_2L5F.js","/assets/KpiDeltaCard-OlotoHBT.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-DgAR8BwM.js","/assets/LeaderAppeal-CWoOirQk.js","/assets/LeaderDailyTasks-CIZbYTFZ.js","/assets/LeaderDayReport-hXuWEKtW.js","/assets/LeaderNotCounting-gS80hrNL.js","/assets/LeaderTasksAdmin-CRKvUjCx.js","/assets/LeaderUnitReport-BxNjzuwA.js","/assets/Leaderboard-Bl9WVNOF.js","/assets/Leaders-DbZooqJ2.js","/assets/LeadersKpi-CoAdpPn0.js","/assets/Lightbox-DcSPsNAI.js","/assets/LiveOverview-Db4XGEml.js","/assets/Login-Dvnv61wz.js","/assets/Logs-Cy-5K_f1.js","/assets/LostWorkers-DAdM3ONf.js","/assets/NotFound-CMY481iE.js","/assets/Notifications-yb0UYRB0.js","/assets/NotionTasks-CxT0aNrw.js","/assets/NotionTrackerSettings-QEB8d1Iw.js","/assets/Ontime-Cd6dcxuP.js","/assets/OrgChart-J6Tj28y9.js","/assets/Ovens-C1cq8MF6.js","/assets/OvensSettings-CH6YwX8B.js","/assets/Overview-BeUIJFKk.js","/assets/OwnerChip-BFHkwW0d.js","/assets/Pagination-Dnud7mXH.js","/assets/People-B4RdMuw2.js","/assets/PerenaladkaFactTable-BGGjYg3W.js","/assets/Permissions-v50J2pK0.js","/assets/PersonCard-D4cjULA7.js","/assets/PersonTile-DIVEcEC4.js","/assets/PlanFulfillment-B50wXQ52.js","/assets/Production-CGf7qOqu.js","/assets/ProductionUpload-Vj-Hzzum.js","/assets/Profile-kYeLGyAM.js","/assets/ProfileAvatar-BPx58s82.js","/assets/ProfilesManagement-CEkclzfZ.js","/assets/ProofCamera-BYfBKjlT.js","/assets/ProofPhoto-CrFrSo6H.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality--H2udT2E.js","/assets/RawRows-TwLbtLGD.js","/assets/Reports-D8GHWWmI.js","/assets/RequestStateChip-DbFERCrH.js","/assets/RichTextEditor-BD40t8ne.js","/assets/SaveState-BJccgo8G.js","/assets/SdPanelSettings-DOx0yPQm.js","/assets/SearchInput-D2Zmu-in.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-Do_HXiAF.js","/assets/ShiftDaily-Dzo1p-Te.js","/assets/ShiftTimes-B_wcNlEL.js","/assets/SkuDetails-D00S22gk.js","/assets/SkuHistory-DV1wNPnB.js","/assets/Skus-BVJ9IQRL.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-DdxESkN7.js","/assets/Staff-CUm33Gxw.js","/assets/StaffListAtCheck-VruA_Rlr.js","/assets/StatusBadge-CvywRTti.js","/assets/StatusBandsModal-CEm5BddG.js","/assets/TargetGoal-CxaXlOwo.js","/assets/Targets-Bw06yonl.js","/assets/TaskerResults-BqUUcsec.js","/assets/TaskerSettings-jM-0yaGd.js","/assets/Tasks-D5dSYaqy.js","/assets/TgProfile-Cp87fekr.js","/assets/TimeWheelPicker-RjhYCfdC.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CaGQYUeT.js","/assets/TrelloAnalytics-DvKKma8U.js","/assets/TrelloSettings-Bjgy8Jcw.js","/assets/TrendChart-DVsG6r1W.js","/assets/TripleSpeedometer-DXIvRCG-.js","/assets/Trudoyomkost-B-OF94Lw.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-D1wPh7pf.js","/assets/UsersManagement-BemomTFD.js","/assets/VerifixPage-Dl5hU7tN.js","/assets/VerifixParity-DOwAWBdb.js","/assets/VfxApiMap-BB2AYJBo.js","/assets/VfxDictionaries-BuOWflXi.js","/assets/VfxEmployees-BEQ59yoA.js","/assets/VfxHrMoves-BrlurYXk.js","/assets/VfxJobs-DWCYb_3-.js","/assets/VfxPhoto-D6jMsnrP.js","/assets/VfxShifts-D94JxsSL.js","/assets/VfxState-B2j_HGh3.js","/assets/VfxTimebooks-DscKINzT.js","/assets/VfxTimesheet-C9C6MVsO.js","/assets/WatchProgress-DG2KcaEy.js","/assets/WebLogin-DK-xjFY6.js","/assets/WorkersAttendance-BLPZtSas.js","/assets/WorkersComposition-MrGuseXI.js","/assets/WorkersMovements-BScjCeL0.js","/assets/WorkersPage-Dill0r24.js","/assets/Zagruzka-DIcvHE_m.js","/assets/ZagruzkaCell-C5rO-FAS.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-sLuJzOxP.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-ClXqDqBz.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-hjGxm3mY.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BmceaLu4.js","/assets/broadcastTree-gKxKeCn4.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BbYOClZa.js","/assets/categories-DuxKdYIG.js","/assets/cellMoveRefusal-_AwIwBGp.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DiPcOBF-.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-zi1FIK2o.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DenjhHiC.css","/assets/index-cVK-iN6J.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DkTkPcII.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DU5bvPBo.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Dfl7-AIX.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-FWN_Byn5.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BqW6r5Eh.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-8yPa4qFw.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-euKNSYOl.js","/assets/useMutation-BpiLJtfQ.js","/assets/useOpenParam-vX4yYrMn.js","/assets/useStatusBands-DI1GDjQs.js","/assets/useUrlScope-CJWEbB_y.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-BXl_mvDf.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-CUsWAaP4.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
