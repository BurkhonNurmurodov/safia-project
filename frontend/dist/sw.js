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

const BUILD = "2026-12-04T16:02:29.477Z";
const PRECACHE = ["/","/assets/AdminPage-CNkG3joI.js","/assets/AdminTabs-Ds40N-Mi.js","/assets/AiKeys-CiTdRdz-.js","/assets/AnalysisBoard-DrxH5l4x.js","/assets/ApiAccess-DEn63vvq.js","/assets/AppLauncher-BTx1MP0-.js","/assets/Arc-B5nAqPm_.js","/assets/Assessment-Bvhs4igQ.js","/assets/AssessmentGrade-By6cVVH0.js","/assets/AssessmentList-aVL3WqGW.js","/assets/Assistant-CT-zgEd0.js","/assets/AttendanceCleanup-DzUbzCSS.js","/assets/AttendanceUpload-BCPAreAe.js","/assets/AuditTable-DkDyfQlm.js","/assets/Audits-BQVhz9m9.js","/assets/BolimsModal-CYkevYbD.js","/assets/Brak-CzLw0On5.js","/assets/BrigadirProfile-CMxfUF4u.js","/assets/BrigadirsKpi-5VT5Tg-1.js","/assets/Broadcast-BEvXSW5V.js","/assets/BroadcastReceivers-CYhJvK8G.js","/assets/BroadcastRecord-DWGomE1p.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CoAEsmh2.js","/assets/CategoryLegendModal-BPeQEWZu.js","/assets/CellConcerns-ltOg7IGD.js","/assets/CellDetails-CH0Hq40g.js","/assets/CellFormModal-D9ZHKIWe.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-ChgA5Cq5.js","/assets/Cells-DmHZUIjS.js","/assets/ColumnFilter-B2kYKq1z.js","/assets/ColumnsPicker-wwlDN7OK.js","/assets/CommentsModal-DYLF-XQD.js","/assets/ComparisonTable-DnoxuQsZ.js","/assets/Concerns-Qmj8VYEz.js","/assets/ConcernsPieces-BR5KO0k9.js","/assets/ContainerBolims-r4J4mZ3C.js","/assets/ContainerFlow-D6d9nhyg.js","/assets/ContainerTotalsCard-C_1_pcRs.js","/assets/Containers-DD3mSAe7.js","/assets/CountStepper-CrygL38k.js","/assets/Daily-CItImbWY.js","/assets/DataSources-DoBoZg1_.js","/assets/DataTable-Bjr-h-Uq.js","/assets/DateRangePicker-BheQHzGd.js","/assets/DayReportView-DHesValM.js","/assets/DayStepper-vHXg7Rjo.js","/assets/DayStrip-DxbtTaSb.js","/assets/DbBackup-oPeZdACP.js","/assets/Defects-B6MhH7_X.js","/assets/DemoWorld-Bw5M937-.js","/assets/DifferenceBreakdown-9escS3zG.js","/assets/DocAudit-f9leKMRX.js","/assets/DoneNoteModal-sqSpKpK4.js","/assets/Downtime-BTQSo_nG.js","/assets/Education-DBheJ8Rj.js","/assets/EducationLesson-DL_Rl26W.js","/assets/EmptyState-COKBdceN.js","/assets/Equipment-BmLR6oed.js","/assets/Exam-qKVSn59L.js","/assets/ExamAdmin-qPW2_4uG.js","/assets/Factories-BF6UyZRa.js","/assets/FactorySelect-B9vVlFzB.js","/assets/Gamification-goBvsAHf.js","/assets/GroupBadge-Ct8Qex5x.js","/assets/HeatmapChart-Yj06O1ju.js","/assets/HourlyContainers-Bob7LhGQ.js","/assets/IdleCell-kAEk0LID.js","/assets/IdleOwners-D3v4ikaz.js","/assets/IdleSolutions-DQqXEAeb.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-CgGFigpg.js","/assets/Kelish-C2UryS-h.js","/assets/Kitchen-Bwyd5UZY.js","/assets/KpiBits-B3qkn5Pn.js","/assets/KpiDeltaCard-Co7w0zCc.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-zimEeZXI.js","/assets/LeaderAppeal-Ch3BYFV3.js","/assets/LeaderDailyTasks-BmQBzwYJ.js","/assets/LeaderDayReport-D9XWceiH.js","/assets/LeaderNotCounting-7H75TUzT.js","/assets/LeaderTasksAdmin-BiBwwyUt.js","/assets/LeaderUnitReport-Cq5Miqyy.js","/assets/Leaderboard-CJphLi6w.js","/assets/Leaders-BscoyP-l.js","/assets/LeadersKpi-rKtUgjJ-.js","/assets/Lightbox-RD8emAef.js","/assets/LiveOverview-BZX22P4_.js","/assets/Login-BW7GEP-s.js","/assets/Logs-CSU2h5kP.js","/assets/LostWorkers-CMgB3CNd.js","/assets/NotFound-CYXq2lav.js","/assets/Notifications-CK0JEav3.js","/assets/NotionTasks-CCJ-9zvD.js","/assets/NotionTrackerSettings-C-xps3uM.js","/assets/Ontime-CEd-PpHG.js","/assets/OrgChart-CxmsFRkL.js","/assets/Ovens-BgSg2hvh.js","/assets/OvensSettings-Byu9Ul30.js","/assets/Overview-C7jcQi-0.js","/assets/OwnerChip-BGUeZOs0.js","/assets/Pagination-BP6pzPaP.js","/assets/People-Czh-CILU.js","/assets/PerenaladkaFactTable-7z6nVwva.js","/assets/Permissions-Zzp0s1jY.js","/assets/PersonCard-BlLqg_2A.js","/assets/PersonTile-oJ4SzwYp.js","/assets/PlanFulfillment-DRfweVGT.js","/assets/Production-CNqZy3O7.js","/assets/ProductionUpload-D3EkO62z.js","/assets/Profile-Dc-ZGqxU.js","/assets/ProfileAvatar-Dqpv4YIg.js","/assets/ProfilesManagement-BCITRTXS.js","/assets/ProofCamera-DkA8ERXg.js","/assets/ProofPhoto-DTFg84De.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-D6Agm8MU.js","/assets/RawRows-D2DuAesB.js","/assets/Reports-DdgvNI8t.js","/assets/RequestStateChip-B6_9Qk_c.js","/assets/RichTextEditor-25H6uAeJ.js","/assets/SaveState-DagI1I2y.js","/assets/SdPanelSettings-CssUO5pI.js","/assets/SearchInput-LsblouOb.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CeYglhVa.js","/assets/ShiftDaily-IhfUNKOu.js","/assets/ShiftTimes-3x3MgIiz.js","/assets/SkuDetails-3m6iz3N8.js","/assets/SkuHistory-BrouSvbW.js","/assets/Skus-C_z-DNGG.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-R841Pdzg.js","/assets/Staff-Cncd9quc.js","/assets/StaffListAtCheck-Dw_i1lUt.js","/assets/StatusBadge-CMKWJMQb.js","/assets/StatusBandsModal-DBzFq6W4.js","/assets/TargetGoal-9yrOBaUF.js","/assets/Targets-Doj6C0bK.js","/assets/TaskerResults-dkwn85mw.js","/assets/TaskerSettings-taTKy1dZ.js","/assets/Tasks-C5-9Sqgp.js","/assets/TechAnalytics-FxtciOqm.js","/assets/TechArchive-B_2Gtf83.js","/assets/TechCells-BPCnDBGk.js","/assets/TechEntry-DeJFMd1i.js","/assets/TechJournal-Bu_jH9hR.js","/assets/TechProblems-D2GUZf3-.js","/assets/TechReport-DmAdyI-B.js","/assets/TechStandards-BUys0440.js","/assets/TgProfile-C475IGaR.js","/assets/TimeWheelPicker-BjoETk-E.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CJAV3mVe.js","/assets/TrelloAnalytics-DKM9GZ1A.js","/assets/TrelloSettings-SOq3j9Tb.js","/assets/TrendChart-B1TZaP9e.js","/assets/TripleSpeedometer-CR0_YfW5.js","/assets/Trudoyomkost-Cbo5H8Iv.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-DKPzpB9p.js","/assets/UsersManagement-VcAgNU8F.js","/assets/VerifixPage-DVYl34mi.js","/assets/VerifixParity-DwQ2WHpa.js","/assets/VfxApiMap-BtVPCeB5.js","/assets/VfxDictionaries-Dh3-YEps.js","/assets/VfxEmployees-CvVVQYC5.js","/assets/VfxHrMoves-wdhyPF08.js","/assets/VfxJobs-CkF7SPu-.js","/assets/VfxPhoto-l7KBIOVK.js","/assets/VfxShifts-CpWrrgnR.js","/assets/VfxState-CTuykVyR.js","/assets/VfxTimebooks-DFeM7syT.js","/assets/VfxTimesheet-BBYVNx2j.js","/assets/WatchProgress-BCizNNa0.js","/assets/WebLogin-B-lL90k2.js","/assets/WorkersAttendance-BuOP5D52.js","/assets/WorkersComposition-BHf3fhnY.js","/assets/WorkersMovements-Dn6vkwkR.js","/assets/WorkersPage-Ha_02EG0.js","/assets/Zagruzka-DJ-Y2hWP.js","/assets/ZagruzkaCell-DSyFQ9Bl.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-B9Ar3YnB.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DmdXVcxc.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Ckn7j2C0.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CDYmLgei.js","/assets/broadcastTree-Dm2i8hYa.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Dr6YvZE-.js","/assets/categories-BrzrTspX.js","/assets/cellMoveRefusal-dXplIdEO.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-LM8V8amO.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DEMnotYl.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-DFMh9uUu.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BPeuAwN8.js","/assets/index-rvv-7e3H.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-hbCthse2.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-Cs89FuVd.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BNP9ghy_.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BlsXdgTu.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-0lx07VHg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CXO4AwMQ.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-D5YG4LLI.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BJgQQnfq.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-10PN50ma.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-iw_mzfJL.js","/assets/useMutation-DjzaZOmm.js","/assets/useOpenParam-BJUxPUcE.js","/assets/useStatusBands-3ydrTZfb.js","/assets/useUrlScope-D16VwM_T.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Ci7Ov-PO.js","/assets/uz_cyrl-BK_SiP65.js","/assets/vfx-jm6ZYBXM.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-h6rZOkmM.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
