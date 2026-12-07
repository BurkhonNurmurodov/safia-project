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

const BUILD = "2026-12-07T09:53:38.606Z";
const PRECACHE = ["/","/assets/AdminPage-BlkK7uCd.js","/assets/AdminTabs-DWuakZ7V.js","/assets/AiKeys-DDW3adp9.js","/assets/AnalysisBoard-DX7Z3l8K.js","/assets/ApiAccess-vCoDU7Nv.js","/assets/AppLauncher-DRAIQAo3.js","/assets/Arc-C8RvLA_u.js","/assets/Assessment-CgmqvVVS.js","/assets/AssessmentGrade-gElX65Cg.js","/assets/AssessmentList-TGa5WRpm.js","/assets/Assistant-bGoZZPry.js","/assets/AttendanceCleanup-Ky96gtAp.js","/assets/AttendanceUpload-DPVIvgq_.js","/assets/AuditTable-CQ5MlNvz.js","/assets/Audits-CpeR3bcu.js","/assets/BolimsModal-BxXQVn8F.js","/assets/Brak-B2zHSuBd.js","/assets/BrigadirProfile-CP0oQMKL.js","/assets/BrigadirsKpi-D2doZqoQ.js","/assets/Broadcast-D4C4s6Hq.js","/assets/BroadcastReceivers-y_cyM4rC.js","/assets/BroadcastRecord-lrj4t6yV.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-DI-Y8XYb.js","/assets/CategoryLegendModal-BkoIlIYd.js","/assets/CellConcerns-Cl-hCx87.js","/assets/CellDetails-BCeeRVAH.js","/assets/CellFormModal-DvzyuIMF.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-D1MLAINp.js","/assets/Cells-BZ3KNlKM.js","/assets/ColumnFilter-CPXqiIv5.js","/assets/ColumnsPicker-C3Y2HcM-.js","/assets/CommentsModal-BeepuJlc.js","/assets/ComparisonTable-BMezfgnI.js","/assets/Concerns-Blj-Bhw-.js","/assets/ConcernsPieces-BQ-SsZBH.js","/assets/ContainerBolims-BxlNopuk.js","/assets/ContainerFlow-B8s-jKAb.js","/assets/ContainerTotalsCard-DVhSQ3X9.js","/assets/Containers-C5bK8Xcr.js","/assets/CountStepper-Co-O60AK.js","/assets/Daily-BZvTtYle.js","/assets/DataSources-CX0MhaVF.js","/assets/DataTable-CkVehFi6.js","/assets/DateRangePicker-CukN5y9q.js","/assets/DayReportView-DAYG8lwk.js","/assets/DayStepper-BPx7Rbrb.js","/assets/DayStrip-DdQ-h1Lj.js","/assets/DbBackup-6HeAF_A4.js","/assets/Defects-CTS4YC02.js","/assets/DemoWorld-Cqk7ioGw.js","/assets/DifferenceBreakdown-BQ8CCV_2.js","/assets/DocAudit-_-JKCd5C.js","/assets/DoneNoteModal-rMan-R8G.js","/assets/Downtime-BGm5iWqU.js","/assets/Education-CmKDca7t.js","/assets/EducationLesson-BGnmqHkx.js","/assets/EmptyState-DyzFvxN3.js","/assets/Equipment-CSbUQz-E.js","/assets/EquipmentClean-B4D3MfYV.js","/assets/Exam-C5P6uNfL.js","/assets/ExamAdmin-BPaKOeiA.js","/assets/Factories-z33Bd7al.js","/assets/FactorySelect-lpVP9iUA.js","/assets/Gamification-BQUzwSti.js","/assets/GroupBadge-Dkp9hOhM.js","/assets/HeatmapChart-DH5p3iZw.js","/assets/HourlyContainers-K6sHjlrP.js","/assets/IdleCell-Cqpi-STr.js","/assets/IdleOwners-DHMoK-_q.js","/assets/IdleSolutions-3Rn_yeg5.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-BhfdYsj8.js","/assets/Kelish-CaMd3fnx.js","/assets/Kitchen-DVWRxnA1.js","/assets/KpiBits-BispyVZ5.js","/assets/KpiDeltaCard-CZcCVZV8.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-B0elrq3S.js","/assets/Layout-D_2qKh_m.js","/assets/LeaderAppeal-CXZzKt-3.js","/assets/LeaderDailyTasks-DIZXWFk6.js","/assets/LeaderDayReport-DTkagw3K.js","/assets/LeaderNotCounting-xAqmq4eR.js","/assets/LeaderTasksAdmin-t4vL598N.js","/assets/LeaderUnitReport-b4tGAO8V.js","/assets/Leaderboard-x3j9f9Zf.js","/assets/Leaders-nHOcIhrk.js","/assets/LeadersKpi-Be9-eP4f.js","/assets/Lightbox-CPEi5klx.js","/assets/LiveOverview-Bkr6qMlY.js","/assets/Login-BYg_LlmY.js","/assets/Logs-O2liejOa.js","/assets/LostWorkers-DKvSLmtP.js","/assets/NotFound-alpKea8x.js","/assets/Notifications-pNz7zfFR.js","/assets/NotionTasks-CyGti4VB.js","/assets/NotionTrackerSettings-C_jSB4xk.js","/assets/Ontime-kSSKyBCO.js","/assets/OrgChart-DlZ4Ai2A.js","/assets/Ovens-DgF6Huka.js","/assets/OvensSettings-BCF9zKit.js","/assets/Overview-BOdu6q-u.js","/assets/OwnerChip-DB-bHWXU.js","/assets/Pagination-CZhcZWNG.js","/assets/People-DxUKzxIM.js","/assets/PerenaladkaFactTable-3E40mJUD.js","/assets/Permissions-C-roCmzM.js","/assets/PersonCard-Dwub2uIT.js","/assets/PersonTile-BL_n9zHS.js","/assets/PlanFulfillment-BeoM69DD.js","/assets/Production-D_Lmaq_F.js","/assets/ProductionUpload-BJ8d7ca5.js","/assets/Profile-DyCntug9.js","/assets/ProfileAvatar-UNYBZlhA.js","/assets/ProfilesManagement-DjjVtTr7.js","/assets/ProofCamera--UW8AF6C.js","/assets/ProofPhoto-BqmHuN7k.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-TjDuKE8N.js","/assets/RawRows-CYUr9a68.js","/assets/Reports-B_vxoack.js","/assets/RequestStateChip-fYAfLYeb.js","/assets/RichTextEditor-egcuODmE.js","/assets/SaveState-DaA9I370.js","/assets/SdPanelSettings-CW4KWnh5.js","/assets/SearchInput-7NJdPgaW.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DBmT8eGe.js","/assets/ShiftDaily-BkI8D-vt.js","/assets/ShiftTimes-BosiK4AR.js","/assets/SkuDetails-D2SlKn0m.js","/assets/SkuHistory-COQa3eez.js","/assets/Skus-BhmJ6_5N.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BDtyD2G8.js","/assets/Staff-B88pD3HQ.js","/assets/StaffListAtCheck-B_lzS03E.js","/assets/StatusBadge-DF2GepNu.js","/assets/StatusBandsModal-DCHWwZXG.js","/assets/TargetGoal-C8U9m0je.js","/assets/Targets-nmwTJCGZ.js","/assets/TaskerResults-DKvobbBc.js","/assets/TaskerSettings-aMAYLPrT.js","/assets/Tasks-Va1uhk7P.js","/assets/TechAnalytics-B0jUmJnz.js","/assets/TechArchive-DM_vaL2G.js","/assets/TechCells-IHtrC7CD.js","/assets/TechEntry--g70Li27.js","/assets/TechJournal-CWBb4WCK.js","/assets/TechProblems-BeSWehkl.js","/assets/TechReport-DdD3Ph8d.js","/assets/TechStandards-CA0aPxEn.js","/assets/TgProfile-CelvVmDz.js","/assets/TimeWheelPicker-CspMM8Q-.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-CqEMpGv-.js","/assets/TrelloAnalytics-DetCDw0s.js","/assets/TrelloSettings-DTsfK-Ga.js","/assets/TrendChart-ChVYJxLF.js","/assets/TripleSpeedometer-DMbbjX2v.js","/assets/Trudoyomkost-CRlMa8-2.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity--cwYUa1Q.js","/assets/UsersManagement-SIag0VIF.js","/assets/VerifixPage-DqlvKjBz.js","/assets/VerifixParity-Cr2lggFs.js","/assets/VfxApiMap-DBNOlK8o.js","/assets/VfxDictionaries-DCLgkOzH.js","/assets/VfxEmployees-BDeshrzA.js","/assets/VfxHrMoves-BE-3Ch-q.js","/assets/VfxJobs-KF7KakF2.js","/assets/VfxPhoto-BzoafiQG.js","/assets/VfxShifts-BrDy4ZhB.js","/assets/VfxState-DZyA_9Vr.js","/assets/VfxTimebooks-BpdMEWAJ.js","/assets/VfxTimesheet-DQfUpri0.js","/assets/WatchProgress-D0aszkco.js","/assets/WebLogin-Bse6BzY8.js","/assets/WorkersAttendance-CZcoWpIj.js","/assets/WorkersComposition-BkDwQTe1.js","/assets/WorkersMovements-D3lvBZPt.js","/assets/WorkersPage-BBPtgOco.js","/assets/Zagruzka-LgYd9rHD.js","/assets/ZagruzkaCell-gIOfelED.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-05ju4umh.js","/assets/api-DY8b1hCV.js","/assets/appealTask-Jj-TSmfG.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CYJULNeU.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-usSaUfC5.js","/assets/broadcastTree-C_bQSMVc.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Z_bSwAvT.js","/assets/categories-B5EwFht0.js","/assets/cellMoveRefusal-B49zoGlW.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-C0GxzpKZ.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BNgt2mLy.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-vU-rm47v.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BQYVN9_1.css","/assets/index-CrncdEMP.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Ctsku729.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-t3vRtBQb.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-C8ZgB2ls.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BfzK_5eY.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DZ-Wnz4s.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-o0fjlmeE.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-B6GbGux8.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CAgDpje6.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DGXRm8g6.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Ca-5BYyW.js","/assets/useMutation-DjASqWee.js","/assets/useOpenParam-BXse46Mt.js","/assets/useStatusBands-DfpCscH6.js","/assets/useUrlScope-BWohzAIk.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-CvAWFvqf.js","/assets/uz_cyrl-DQibyIf3.js","/assets/vfx-CblWJ3Qn.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DC3RPSnI.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
