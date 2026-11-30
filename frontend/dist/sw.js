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

const BUILD = "2026-11-30T19:35:13.695Z";
const PRECACHE = ["/","/assets/AdminPage-CVnNyp7z.js","/assets/AdminTabs-BKJMd4D4.js","/assets/AiKeys-Can9cCZA.js","/assets/AnalysisBoard-CRDaHSNe.js","/assets/ApiAccess-DAugA_3K.js","/assets/AppLauncher-DKpq1Chf.js","/assets/Arc-CHr41ZMq.js","/assets/Assessment-VNzug51I.js","/assets/AssessmentGrade-vxd1npHQ.js","/assets/AssessmentList-CXdnWEca.js","/assets/Assistant-B74tXU2c.js","/assets/AttendanceCleanup-CYWe2EuL.js","/assets/AttendanceUpload-CT10ouwU.js","/assets/AuditTable-sHHuKwK3.js","/assets/Audits-B5mmXhdk.js","/assets/BolimsModal-Bmp3_4Im.js","/assets/BrigadirProfile-C0-msXZA.js","/assets/BrigadirsKpi-D9IL5Wkn.js","/assets/Broadcast-0xkeWCub.js","/assets/BroadcastReceivers-D0KsyFm8.js","/assets/BroadcastRecord-DYj5dEGb.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-DXGBxuCM.js","/assets/CategoryLegendModal-DmxiA9Q9.js","/assets/CellConcerns-DrViYUpA.js","/assets/CellDetails-BzAgjW_n.js","/assets/CellFormModal-B9ickb7l.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-BNB7jNUR.js","/assets/Cells-D9vgN-hi.js","/assets/ColumnFilter-Do8oygRh.js","/assets/ColumnsPicker-BIqDt4Uv.js","/assets/CommentsModal-BFrEVV6P.js","/assets/ComparisonTable-CxQyBsij.js","/assets/Concerns-C_dwyeGz.js","/assets/ConcernsPieces-DmkzikmS.js","/assets/ContainerBolims-mtS_pUtI.js","/assets/ContainerFlow-C94fkds7.js","/assets/ContainerTotalsCard-xhq9pyQe.js","/assets/Containers-Duk2OORn.js","/assets/CountStepper-DltM3w6i.js","/assets/Daily-BHJ-trtq.js","/assets/DataSources-CR5tpNrV.js","/assets/DataTable-z7EOr8zS.js","/assets/DateRangePicker-Dzzeg1zc.js","/assets/DayReportView-ItXTrrLu.js","/assets/DayStepper-C4us6RVQ.js","/assets/DayStrip-D7gdWCIS.js","/assets/DbBackup-DDL6bIGT.js","/assets/Defects-loZCcsLp.js","/assets/DemoWorld-COtRxUsn.js","/assets/DifferenceBreakdown-D4rc_92j.js","/assets/DocAudit-CYE1utoz.js","/assets/DoneNoteModal-BAbH5bRP.js","/assets/Downtime-CqgOzsYr.js","/assets/Education-RO4W0yf4.js","/assets/EducationLesson-CM65Z15g.js","/assets/EmptyState-Drj7NvW3.js","/assets/Equipment-GTHYSsLN.js","/assets/Exam-CIco5-AR.js","/assets/ExamAdmin-mxKClFX_.js","/assets/Factories-BfpaG3VD.js","/assets/FactorySelect-c3E-jtG7.js","/assets/Gamification-D7eqN4EH.js","/assets/GroupBadge-Cn4AZAh2.js","/assets/HeatmapChart-DZmJJSwe.js","/assets/HourlyContainers-CKpJtw_v.js","/assets/IdleCell-DieUFOXx.js","/assets/IdleOwners-CGgFYomK.js","/assets/IdleSolutions-DwDP_IuW.js","/assets/KPICard-C6FxMW8B.js","/assets/Kaizen-ChJtm5a4.js","/assets/Kelish-Dd2eHZcM.js","/assets/Kitchen-Bcz-Fzd9.js","/assets/KpiBits-CIeqjuvJ.js","/assets/KpiDeltaCard-y86_RC4K.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-lKijfXI6.js","/assets/Layout-BdM2dPwS.js","/assets/LeaderAppeal-DBvefgWX.js","/assets/LeaderDailyTasks-BbYUsILg.js","/assets/LeaderDayReport-DlSsEZfC.js","/assets/LeaderNotCounting-Bux1QXAV.js","/assets/LeaderTasksAdmin-B6yhXzQ3.js","/assets/LeaderUnitReport-Db04uO4j.js","/assets/Leaderboard-BglI7YiC.js","/assets/Leaders-Htc3ZFwa.js","/assets/LeadersKpi-MmvvbE3h.js","/assets/Lightbox-BmY62SsO.js","/assets/LiveOverview-CpQlz4fv.js","/assets/Login-DfBln-Uv.js","/assets/Logs-DsG8wfFb.js","/assets/LostWorkers-CWFCDsG0.js","/assets/NotFound-80cOHpBH.js","/assets/Notifications-Db2y8QLb.js","/assets/NotionTasks-D6EIlZJE.js","/assets/NotionTrackerSettings-Dm-M4Qcx.js","/assets/Ontime-CbqUKXsb.js","/assets/OrgChart-iv3N6CjW.js","/assets/Ovens-DVd98TV-.js","/assets/OvensSettings-BJH2_rjL.js","/assets/Overview-U3IwhR_X.js","/assets/OwnerChip-DY-xybPn.js","/assets/Pagination-Dtl2WLKj.js","/assets/People-CoQ66gQy.js","/assets/PerenaladkaFactTable-CfQbL4AI.js","/assets/Permissions-CunJmwI5.js","/assets/PersonCard-C7pcIZcn.js","/assets/PlanFulfillment-CRatuz3S.js","/assets/Production-CC38XA72.js","/assets/ProductionUpload-BQCpOth3.js","/assets/Profile-DxyO2a1p.js","/assets/ProfileAvatar-CmzmAEPJ.js","/assets/ProfilesManagement-zwJCLk2Z.js","/assets/ProofCamera-B4tXuCoR.js","/assets/ProofPhoto-BqRHHcqx.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-FS100teA.js","/assets/RawRows-BAEDh8Xi.js","/assets/Reports-Be5b8smz.js","/assets/RequestStateChip-B5otFTDs.js","/assets/RichTextEditor-D2miWx_I.js","/assets/SaveState-DYzybxwE.js","/assets/SdPanelSettings-BLERBXtj.js","/assets/SearchInput-Dh6fMpa-.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CJWOcKue.js","/assets/SetupTimes-BAHprIjx.js","/assets/ShiftDaily-BXy4sqaF.js","/assets/ShiftTimes-D3HoLm9h.js","/assets/SkuHistory-DZkhNVIN.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-DxkZjqwz.js","/assets/StaffListAtCheck-D6_YoNjr.js","/assets/StatusBadge-CpS9wC-F.js","/assets/StatusBandsModal-XkF9dnV5.js","/assets/TargetGoal-DLPWhjiX.js","/assets/Targets-B4iGtiWg.js","/assets/TaskerSettings-B6GMHasX.js","/assets/Tasks-CGJEZ19C.js","/assets/TgProfile-3AO_g8Df.js","/assets/TimeWheelPicker-D_zBnFeR.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-DEAMy4ap.js","/assets/TrelloAnalytics-TCnhtnxe.js","/assets/TrelloSettings-BY4CQ6eB.js","/assets/TrendChart-DgJ11ksB.js","/assets/TripleSpeedometer-BkhfZcIC.js","/assets/Trudoyomkost-Bw2OsLxY.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-t2O3oiOf.js","/assets/UsersManagement-jgp1hEcz.js","/assets/VerifixPage-CJZ3O5Ws.js","/assets/VerifixParity-CqvdxHtZ.js","/assets/VfxApiMap-DDvAIk7n.js","/assets/VfxDictionaries-BKZEea1P.js","/assets/VfxEmployees-Ccfe_bcJ.js","/assets/VfxHrMoves-DEnQEGxI.js","/assets/VfxJobs-BrocYoUi.js","/assets/VfxPhoto-CVXnb9Vp.js","/assets/VfxShifts-8lyF2Yei.js","/assets/VfxState-CrOVUTdl.js","/assets/VfxTimebooks-B4CKBTLd.js","/assets/VfxTimesheet-B3IoJXkV.js","/assets/WatchProgress-V9uO9MhN.js","/assets/WebLogin-DRfquIfv.js","/assets/WorkersAttendance-Cevkeex5.js","/assets/WorkersComposition-D3vOsY9T.js","/assets/WorkersMovements-Dk5PYLv2.js","/assets/WorkersPage-vFVrHlqX.js","/assets/Zagruzka-CMwRdnDu.js","/assets/ZagruzkaCell-CcDpmAR5.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-QcSQQ2OX.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DPhOcjDY.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-B-4JqydA.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-ZCBiQOqt.js","/assets/broadcastTree-BgbT2_En.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DdsFVIYR.js","/assets/categories-BIWZnXFe.js","/assets/cellMoveRefusal-MDzL7g7H.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DLuNIkUW.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CoyI59-U.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-TC_mgDOo.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C3UY2GIJ.css","/assets/index-DNL-YHqf.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-dobHtcC0.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-ng1R7pZT.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Dsh7sOdc.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-C6yzujG4.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-CtKnLdp9.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BVXsw_i6.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BGLhdb3_.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DCySDIS3.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BXUJzoFO.js","/assets/useMutation-7rVTz38J.js","/assets/useOpenParam-DYznSP3v.js","/assets/useStatusBands-CWuRZvXz.js","/assets/useUrlScope-B2-2_W81.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-Owz2Tmkp.js","/assets/uz_cyrl-DPkreLZ0.js","/assets/vfx-DhB1J6Nf.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-ByCFaolw.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
