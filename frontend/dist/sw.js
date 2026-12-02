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

const BUILD = "2026-12-02T19:48:39.662Z";
const PRECACHE = ["/","/assets/AdminPage-CUupRSJu.js","/assets/AdminTabs-DiiOBf3_.js","/assets/AiKeys-BdsHOon6.js","/assets/AnalysisBoard-X18Usze5.js","/assets/ApiAccess-B9gRWfHn.js","/assets/AppLauncher-C3uP7e_9.js","/assets/Arc-_KYp0HOh.js","/assets/Assessment-BxNCZ78R.js","/assets/AssessmentGrade-I7SSptRN.js","/assets/AssessmentList-kYngTgu7.js","/assets/Assistant-BA1hQCSA.js","/assets/AttendanceCleanup-BzLD4EDe.js","/assets/AttendanceUpload-DCySJzT2.js","/assets/AuditTable-Blp0s1Xw.js","/assets/Audits-Dad0vYxJ.js","/assets/BolimsModal-B6fplwx6.js","/assets/BrigadirProfile-DK-HqzF6.js","/assets/BrigadirsKpi-jafllG-Z.js","/assets/Broadcast-CWg8W5CL.js","/assets/BroadcastReceivers-BwKCJR31.js","/assets/BroadcastRecord-0YNwSp6Y.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-B7PuIMXS.js","/assets/CategoryLegendModal-CChRkZzo.js","/assets/CellConcerns-Dopa15eu.js","/assets/CellDetails-BJ2l8Z8X.js","/assets/CellFormModal-CUjg6C2v.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DmWjpE3v.js","/assets/Cells-BBP6wKDh.js","/assets/ColumnFilter-BO2FrIGq.js","/assets/ColumnsPicker-BIBPiNV3.js","/assets/CommentsModal-DP7AuQjj.js","/assets/ComparisonTable-BV4fndU4.js","/assets/Concerns-1I7wQmqv.js","/assets/ConcernsPieces-5h9qrleM.js","/assets/ContainerBolims-DcdAsX7a.js","/assets/ContainerFlow-CLC06hJX.js","/assets/ContainerTotalsCard-BBw-wtij.js","/assets/Containers-C_4axAF3.js","/assets/CountStepper-C9ad1vJ7.js","/assets/Daily-fd-gUlPH.js","/assets/DataSources-B7_RTqZl.js","/assets/DataTable-wf4_4LkM.js","/assets/DateRangePicker-CNpRn_yM.js","/assets/DayReportView-DssTryNn.js","/assets/DayStepper-C5nrptB1.js","/assets/DayStrip-BexSMwMt.js","/assets/DbBackup-LCMukmng.js","/assets/Defects-DHf7An5R.js","/assets/DemoWorld-GETf0k9D.js","/assets/DifferenceBreakdown-yOebA6s3.js","/assets/DocAudit-DXZMyyzf.js","/assets/DoneNoteModal-CA48Ysz8.js","/assets/Downtime-CzuF-paD.js","/assets/Education-CDz-_aSL.js","/assets/EducationLesson-B1YhETzw.js","/assets/EmptyState-Db6H7doA.js","/assets/Equipment-Dw4j7rwe.js","/assets/Exam-BZaTeoqR.js","/assets/ExamAdmin-Cmvw0vaj.js","/assets/Factories-CJk25xRk.js","/assets/FactorySelect-CW4SEeyE.js","/assets/Gamification-BEHiE0VD.js","/assets/GroupBadge-C68kpII5.js","/assets/HeatmapChart-XNJZKyrZ.js","/assets/HourlyContainers-CPG16Jor.js","/assets/IdleCell-1tgjGlg5.js","/assets/IdleOwners-CKLOX1BJ.js","/assets/IdleSolutions-D0RE_uBE.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-FqAc8VMg.js","/assets/Kelish-Cuft71BO.js","/assets/Kitchen-C7LGp_Li.js","/assets/KpiBits-CSDheSCn.js","/assets/KpiDeltaCard-B_imbmNq.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-B0ri6kU4.js","/assets/LeaderAppeal-DmPTtJp0.js","/assets/LeaderDailyTasks-CR4nFzZH.js","/assets/LeaderDayReport-C6DbsXxA.js","/assets/LeaderNotCounting-szSpC5_E.js","/assets/LeaderTasksAdmin-WdH4cRvt.js","/assets/LeaderUnitReport-tIxBzmoe.js","/assets/Leaderboard-B_Xj0S4-.js","/assets/Leaders-DYKSXNQw.js","/assets/LeadersKpi-DZ4GpJjt.js","/assets/Lightbox-CLsdFbvp.js","/assets/LiveOverview-CwCNpf6L.js","/assets/Login-3rT8hMWW.js","/assets/Logs-B5n6VV1t.js","/assets/LostWorkers-DwNu9_zU.js","/assets/NotFound-ls90ya7B.js","/assets/Notifications-C1qwMU4x.js","/assets/NotionTasks-DNWWc2h7.js","/assets/NotionTrackerSettings-DE5TDZU0.js","/assets/Ontime-Cpz9tE75.js","/assets/OrgChart-uccw5cRD.js","/assets/Ovens-D7VDjcsT.js","/assets/OvensSettings-CfiO1hpX.js","/assets/Overview-BvA08Tok.js","/assets/OwnerChip-BRHzxtDa.js","/assets/Pagination--unjk8Gm.js","/assets/People-DPv_2n9H.js","/assets/PerenaladkaFactTable-B0Tjt6LX.js","/assets/Permissions-B5gc_MyL.js","/assets/PersonCard-CJQCTHhO.js","/assets/PersonTile-kMqBptVe.js","/assets/PlanFulfillment-6ZHfWFmr.js","/assets/Production-BIksbKU1.js","/assets/ProductionUpload-Cf3PXWBu.js","/assets/Profile-DX3TZma7.js","/assets/ProfileAvatar-H-Nlh3IJ.js","/assets/ProfilesManagement-DgMH07B3.js","/assets/ProofCamera-B82L55Ek.js","/assets/ProofPhoto-DZHbm2tr.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-B_fSNX6x.js","/assets/RawRows-Lb2L_VY8.js","/assets/Reports-C8rK5UVY.js","/assets/RequestStateChip-EgRcyxF-.js","/assets/RichTextEditor-DiDJP5Aj.js","/assets/SaveState-DFFtDmXG.js","/assets/SdPanelSettings-unSK7RGO.js","/assets/SearchInput-QE9RFAlA.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CxIJAB0t.js","/assets/ShiftDaily-DTgjLNuv.js","/assets/ShiftTimes-DMyuZ7p1.js","/assets/SkuDetails-ZXUCXtne.js","/assets/SkuHistory-DuI4NM-k.js","/assets/Skus-BYQiwv_8.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-BGXM17Q1.js","/assets/Staff-BGTEguDd.js","/assets/StaffListAtCheck-DbHAAc0I.js","/assets/StatusBadge-Dd06bv00.js","/assets/StatusBandsModal-C1Qy6C4f.js","/assets/TargetGoal-BkEaijoR.js","/assets/Targets-Bcl1DIPo.js","/assets/TaskerResults-CgkpWYHB.js","/assets/TaskerSettings-DhhdQP7R.js","/assets/Tasks-Butu8XDR.js","/assets/TgProfile-DjIy2hbm.js","/assets/TimeWheelPicker-CFn1_HCk.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-IwL2fVCH.js","/assets/TrelloAnalytics-BUr9EoG2.js","/assets/TrelloSettings-C90UeFaE.js","/assets/TrendChart-B8YXOLDk.js","/assets/TripleSpeedometer-DtKetsNj.js","/assets/Trudoyomkost-61mP3BrB.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity--N1lMk4R.js","/assets/UsersManagement-D-DLVb85.js","/assets/VerifixPage-6DtfvZYD.js","/assets/VerifixParity-CTUTHqds.js","/assets/VfxApiMap-Czs8SspL.js","/assets/VfxDictionaries-CM1G1GBm.js","/assets/VfxEmployees-CEmwXoJx.js","/assets/VfxHrMoves-kC4k4iIU.js","/assets/VfxJobs-1cgmWbHT.js","/assets/VfxPhoto-BijgF9YH.js","/assets/VfxShifts-DlaSB4Ml.js","/assets/VfxState-0nK9FXv3.js","/assets/VfxTimebooks-Bqhjv3GI.js","/assets/VfxTimesheet-CCF7ojsN.js","/assets/WatchProgress-Bdh2_SMw.js","/assets/WebLogin-BUr9SdGf.js","/assets/WorkersAttendance-BitFLGx6.js","/assets/WorkersComposition-GZbEcxCN.js","/assets/WorkersMovements-BChPUx4M.js","/assets/WorkersPage-D99zVD8I.js","/assets/Zagruzka-Bs6nbFeH.js","/assets/ZagruzkaCell-GORlDDxX.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-D3Z4clqt.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-BNJfUlgw.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CMXKIB4h.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-C026PgW-.js","/assets/broadcastTree-BRBuxj41.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-ChRYlfJD.js","/assets/categories-DrtSanE4.js","/assets/cellMoveRefusal-D0I8k1pw.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-f66kooW5.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-tTsMMgw3.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CpCbW-zc.js","/assets/index-DenjhHiC.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-B93S0DoV.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-D1AuuWY6.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-SNAjc4Ji.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-pjNT4WV-.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-D_CrHxCF.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-tVP56kB9.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-7Kyh7Fmu.js","/assets/useMutation-BJbi8xtW.js","/assets/useOpenParam-CNoTTjx8.js","/assets/useStatusBands-CjAHiyS-.js","/assets/useUrlScope-YfAI1Dk-.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-DpQLVBdT.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-BFbeh1CD.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
