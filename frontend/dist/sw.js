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

const BUILD = "2026-12-05T12:42:54.201Z";
const PRECACHE = ["/","/assets/AdminPage-CDxLB00k.js","/assets/AdminTabs-Bzvf6TwV.js","/assets/AiKeys-IbmPIKB_.js","/assets/AnalysisBoard-CWw1WJ8h.js","/assets/ApiAccess-BKfwJm28.js","/assets/AppLauncher-C6cLFLsa.js","/assets/Arc-Bu9gLTHm.js","/assets/Assessment-CawIRpn0.js","/assets/AssessmentGrade-DaOcXJYc.js","/assets/AssessmentList-XyyF6wHG.js","/assets/Assistant-oBUK9lAA.js","/assets/AttendanceCleanup-CrnGz4-y.js","/assets/AttendanceUpload-DXZn1cxb.js","/assets/AuditTable-k_Stv9VI.js","/assets/Audits-CZpQRR9a.js","/assets/BolimsModal-CFtRuBqJ.js","/assets/Brak-VMfKUGkg.js","/assets/BrigadirProfile-6CnrjNpN.js","/assets/BrigadirsKpi-ikzGWdoJ.js","/assets/Broadcast-qMHI8547.js","/assets/BroadcastReceivers-DPmgMj-6.js","/assets/BroadcastRecord-C4XWWKax.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CpI6og95.js","/assets/CategoryLegendModal-CHtjINZx.js","/assets/CellConcerns-hN0vxq8i.js","/assets/CellDetails-BKdz50GH.js","/assets/CellFormModal-CoWZxZEn.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-CjCamv2L.js","/assets/Cells-uIo-2fGq.js","/assets/ColumnFilter-BXz-VRqE.js","/assets/ColumnsPicker-BzvYQr-_.js","/assets/CommentsModal-BON8sZol.js","/assets/ComparisonTable-DlhkAlpy.js","/assets/Concerns-ButBwohU.js","/assets/ConcernsPieces-CB62jEgu.js","/assets/ContainerBolims-DN2tRqnD.js","/assets/ContainerFlow-DOmLIqyI.js","/assets/ContainerTotalsCard-q5VA_3Up.js","/assets/Containers--79L5DvH.js","/assets/CountStepper-MZVWlix1.js","/assets/Daily-DUWhmoSJ.js","/assets/DataSources-BLuHjuH7.js","/assets/DataTable-0VbXe1z5.js","/assets/DateRangePicker-CJ0nZ5r5.js","/assets/DayReportView-9a_LvEgn.js","/assets/DayStepper-Bhle6MDW.js","/assets/DayStrip-CqwVKRHk.js","/assets/DbBackup-DDOgt6ea.js","/assets/Defects-DZmVCrUd.js","/assets/DemoWorld-BGb3QE3V.js","/assets/DifferenceBreakdown-YCGLdHhB.js","/assets/DocAudit-BH2v_nql.js","/assets/DoneNoteModal-BPynMGIJ.js","/assets/Downtime-BN6iriKk.js","/assets/Education-DCK4dNa-.js","/assets/EducationLesson-VyqwBxSZ.js","/assets/EmptyState-BTrjlOG6.js","/assets/Equipment-DCIklT0B.js","/assets/Exam-BW1r5Nye.js","/assets/ExamAdmin-8ZCf3fLT.js","/assets/Factories-CtCjfCXU.js","/assets/FactorySelect-DqAy7ZWM.js","/assets/Gamification-bDrQNS1j.js","/assets/GroupBadge-DjLw_Zhq.js","/assets/HeatmapChart-BDabQ4-o.js","/assets/HourlyContainers-C6UGO7ol.js","/assets/IdleCell-DfLdQiZe.js","/assets/IdleOwners-D38fWU4Y.js","/assets/IdleSolutions-DCf8Gwei.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BxmDmDdq.js","/assets/Kelish-BvcrrNkZ.js","/assets/Kitchen-CFOuQYSf.js","/assets/KpiBits-fFa67_t-.js","/assets/KpiDeltaCard-C282Vif7.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-CLqVr8IG.js","/assets/LeaderAppeal-DfXIsvFw.js","/assets/LeaderDailyTasks-Ejh7lrs3.js","/assets/LeaderDayReport-BcctkRo_.js","/assets/LeaderNotCounting-DPuhxQ_V.js","/assets/LeaderTasksAdmin-o4QOaufe.js","/assets/LeaderUnitReport-R7Kr3tVw.js","/assets/Leaderboard-DWwPgfbU.js","/assets/Leaders-BavHhDJK.js","/assets/LeadersKpi-pYW46K05.js","/assets/Lightbox-DV9ujMov.js","/assets/LiveOverview-BFxePo5m.js","/assets/Login-BOg4lbFF.js","/assets/Logs-CdIBp3UW.js","/assets/LostWorkers-DqYzyCMG.js","/assets/NotFound-BzVNgGZr.js","/assets/Notifications-BHB_v6OZ.js","/assets/NotionTasks-d_wqSB6S.js","/assets/NotionTrackerSettings-DUsvycMr.js","/assets/Ontime-B77Zufef.js","/assets/OrgChart-P0XR8NQt.js","/assets/Ovens-BrDEEk6f.js","/assets/OvensSettings-BXszDmex.js","/assets/Overview-DI09O8Uw.js","/assets/OwnerChip-DjWWqjtT.js","/assets/Pagination-BjiY47ed.js","/assets/People-fcAlwoPl.js","/assets/PerenaladkaFactTable-CzwyLPi7.js","/assets/Permissions-CSSVYFrl.js","/assets/PersonCard-BOzey_2A.js","/assets/PersonTile-O29agoru.js","/assets/PlanFulfillment-D3qt2lIO.js","/assets/Production-DLqbfzGP.js","/assets/ProductionUpload-BPE3LlXV.js","/assets/Profile-CB8ezqaZ.js","/assets/ProfileAvatar-DI1WGfHf.js","/assets/ProfilesManagement-CSdgtA1x.js","/assets/ProofCamera-e6Gqjgrl.js","/assets/ProofPhoto-DvoMdWQH.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-xHovPNd5.js","/assets/RawRows-B5yuVogh.js","/assets/Reports-BFENpgMP.js","/assets/RequestStateChip-BX-So-_Y.js","/assets/RichTextEditor-Ca2Elbr6.js","/assets/SaveState-CUX9T5eF.js","/assets/SdPanelSettings-CyNzuyYz.js","/assets/SearchInput-BLTuOJ-s.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CfV1O_Ay.js","/assets/ShiftDaily-CMjaGgwn.js","/assets/ShiftTimes-Da7uDsBr.js","/assets/SkuDetails-kXhy2DNi.js","/assets/SkuHistory-C3Ow8yNE.js","/assets/Skus-DVMo39hH.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-1T9kXo7r.js","/assets/Staff-DDt5xxTG.js","/assets/StaffListAtCheck-CjuWuzIg.js","/assets/StatusBadge-kqPINMly.js","/assets/StatusBandsModal-B1_BNaq3.js","/assets/TargetGoal-wkDrsXEb.js","/assets/Targets-DXFPxIoj.js","/assets/TaskerResults-C6mrsE9v.js","/assets/TaskerSettings-BiKFbVnP.js","/assets/Tasks-Qk3q8dJ4.js","/assets/TechAnalytics-B8xaKbfd.js","/assets/TechArchive-00SmXdA5.js","/assets/TechCells-DJMU9zCX.js","/assets/TechEntry-DX3gPJp3.js","/assets/TechJournal-k6L5aETS.js","/assets/TechProblems-t6f5URjL.js","/assets/TechReport-UfqxxJMN.js","/assets/TechStandards-BVk0G-Y5.js","/assets/TgProfile-CHYl5XaH.js","/assets/TimeWheelPicker-ChCT37Tr.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-BuVRUaKT.js","/assets/TrelloAnalytics-wlfhyEFe.js","/assets/TrelloSettings-C11KLOif.js","/assets/TrendChart-A_CpNg6W.js","/assets/TripleSpeedometer-Cjdlkbzz.js","/assets/Trudoyomkost-BSnHXPnB.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BywxhAlR.js","/assets/UsersManagement-CM4VzZiu.js","/assets/VerifixPage-CRzUX6e2.js","/assets/VerifixParity-Cm8rtrbG.js","/assets/VfxApiMap-DVbKuTNH.js","/assets/VfxDictionaries-BZFgNDl6.js","/assets/VfxEmployees-C0ufvfgd.js","/assets/VfxHrMoves-C2Hn6klH.js","/assets/VfxJobs-DyCfAZe-.js","/assets/VfxPhoto-ChNWbTYT.js","/assets/VfxShifts-DbvYqp5t.js","/assets/VfxState-qr4YcJZh.js","/assets/VfxTimebooks-BWjDOvGs.js","/assets/VfxTimesheet-Ze_7oOG-.js","/assets/WatchProgress-CX0AHFLW.js","/assets/WebLogin-DPfpcK4x.js","/assets/WorkersAttendance-CpRGrqB5.js","/assets/WorkersComposition-DHtzXG9O.js","/assets/WorkersMovements-DObo2HU4.js","/assets/WorkersPage-B-s2OdeP.js","/assets/Zagruzka-3cI0nGx2.js","/assets/ZagruzkaCell-DvtnFMgq.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-Dv9whpk7.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-EjRE90fp.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Bfn0OId5.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D4XU21LH.js","/assets/broadcastTree-sx6gTPbW.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BvRTL4iS.js","/assets/categories-CIrrZuCp.js","/assets/cellMoveRefusal-ZgKeJvVx.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Ola0Wjf0.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Ds3kt9Xk.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-B_OBVzNg.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CRe9gGnq.css","/assets/index-LSD7B8_n.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-82PciPl7.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-C78YSgZX.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BqB50ciT.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-4ArIC_Vl.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-D_2BTAgn.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-S0aIrhJO.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-B0G7lVuX.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-rEuUMK4r.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-s4rBXo66.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CdwzRaoO.js","/assets/useMutation-sATbrGVX.js","/assets/useOpenParam-wQ5TaLrs.js","/assets/useStatusBands-zlAouuhh.js","/assets/useUrlScope-Dbe4ZAXz.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-BnAFMxou.js","/assets/uz_cyrl-oWDHqr3r.js","/assets/vfx-COoO90R1.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BQXmdarH.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
