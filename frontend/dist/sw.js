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

const BUILD = "2026-12-07T07:31:12.103Z";
const PRECACHE = ["/","/assets/AdminPage-VF8yD31f.js","/assets/AdminTabs-CDQQXn46.js","/assets/AiKeys-BWKV-I-5.js","/assets/AnalysisBoard-DLRRXIFr.js","/assets/ApiAccess-zDGho7xY.js","/assets/AppLauncher-CpUM9r1v.js","/assets/Arc-DDqKaT6i.js","/assets/Assessment-C5qyVqQo.js","/assets/AssessmentGrade-BILxGl-Y.js","/assets/AssessmentList-B6Zup__r.js","/assets/Assistant-jkgEoP94.js","/assets/AttendanceCleanup-DawVZIAu.js","/assets/AttendanceUpload-BrxhydTg.js","/assets/AuditTable-y11XEiXH.js","/assets/Audits-DqhoJhR-.js","/assets/BolimsModal-CJDkfwvT.js","/assets/Brak-CA-hztRc.js","/assets/BrigadirProfile-djKeWoTB.js","/assets/BrigadirsKpi-4ByJjpTb.js","/assets/Broadcast-BL30aaBX.js","/assets/BroadcastReceivers-B_TgC5MK.js","/assets/BroadcastRecord-D_Nkrvhh.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-BAnWJWpq.js","/assets/CategoryLegendModal-e9PDZ7hr.js","/assets/CellConcerns-uYRA7a-A.js","/assets/CellDetails-7sDew5Ge.js","/assets/CellFormModal-Dfzgdz3p.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DoTLHjlD.js","/assets/Cells-MylzQote.js","/assets/ColumnFilter-gsu1RGDt.js","/assets/ColumnsPicker-DHAxid1N.js","/assets/CommentsModal-DuiQ-1KV.js","/assets/ComparisonTable-Dr7OGS3v.js","/assets/Concerns-D32M-DWr.js","/assets/ConcernsPieces-BbDgwufi.js","/assets/ContainerBolims-CD718u-r.js","/assets/ContainerFlow-C6XRRy8P.js","/assets/ContainerTotalsCard-CH_oixZw.js","/assets/Containers-Bd5UxVHT.js","/assets/CountStepper-DBZxNT6r.js","/assets/Daily-xUatFLcS.js","/assets/DataSources-Bj4cvekM.js","/assets/DataTable-C9R--Tt4.js","/assets/DateRangePicker-CilxWceI.js","/assets/DayReportView-RNITLaNW.js","/assets/DayStepper-LZIvobDD.js","/assets/DayStrip-pofrf--H.js","/assets/DbBackup-DmYIeiQq.js","/assets/Defects-CXUh-JSM.js","/assets/DemoWorld-Bi9LqPDU.js","/assets/DifferenceBreakdown-_lxhYsDV.js","/assets/DocAudit-iTNVh0XV.js","/assets/DoneNoteModal-B9K86Vsr.js","/assets/Downtime-BImxVv4R.js","/assets/Education-Bv4lwDff.js","/assets/EducationLesson-BgGOLN6j.js","/assets/EmptyState-hBEEyWzP.js","/assets/Equipment-Blob3_jM.js","/assets/EquipmentClean-Cx71Y_Gf.js","/assets/Exam-CBTt7OKJ.js","/assets/ExamAdmin-BMTUlZGq.js","/assets/Factories-Du9M2uWw.js","/assets/FactorySelect-BecnrqhR.js","/assets/Gamification-BaCiD_bd.js","/assets/GroupBadge-DsOFADT_.js","/assets/HeatmapChart-CRKOvxO8.js","/assets/HourlyContainers-DJgZ8s5U.js","/assets/IdleCell-AHqdOLrh.js","/assets/IdleOwners-BFD8xCUw.js","/assets/IdleSolutions-CHqNjyvf.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-CMXMKoP4.js","/assets/Kelish-DTFT8EtN.js","/assets/Kitchen-BdX6U2aU.js","/assets/KpiBits-DTeRpQY7.js","/assets/KpiDeltaCard-CNcdtYfA.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-5mpUAKxp.js","/assets/LeaderAppeal-A9mMk8_l.js","/assets/LeaderDailyTasks-gpUW9ocX.js","/assets/LeaderDayReport-BSOWjTaB.js","/assets/LeaderNotCounting-Djq7sZbv.js","/assets/LeaderTasksAdmin-N61qjOWH.js","/assets/LeaderUnitReport-DaEP-8CJ.js","/assets/Leaderboard-kQ-SfRea.js","/assets/Leaders-M_OAINtp.js","/assets/LeadersKpi-XnagZ3Hu.js","/assets/Lightbox-BZcqDgGK.js","/assets/LiveOverview-KPcVdmbE.js","/assets/Login-DfeMnp9y.js","/assets/Logs-92c-oefA.js","/assets/LostWorkers-kyU_GD5U.js","/assets/NotFound-I1ftMxHr.js","/assets/Notifications-CTZwZwG2.js","/assets/NotionTasks-B_0BMLJk.js","/assets/NotionTrackerSettings-CzcWmnR5.js","/assets/Ontime-DupGjTlm.js","/assets/OrgChart-B9QlrsGr.js","/assets/Ovens-aTYLeixx.js","/assets/OvensSettings-CZ-QgeL8.js","/assets/Overview-BkjBU2jP.js","/assets/OwnerChip-DsVs75dG.js","/assets/Pagination-DhxPT-nL.js","/assets/People-BKAICs08.js","/assets/PerenaladkaFactTable-Cq_OS6wV.js","/assets/Permissions-CIGzhSWp.js","/assets/PersonCard-B8Zr3ulX.js","/assets/PersonTile-DDZlyp3Z.js","/assets/PlanFulfillment-0tl10deB.js","/assets/Production-CK_dX_we.js","/assets/ProductionUpload-DPgnq8Ah.js","/assets/Profile-CTFJmnaw.js","/assets/ProfileAvatar-9rtDDzEJ.js","/assets/ProfilesManagement-Cm4m1DnR.js","/assets/ProofCamera-C5YHGMFJ.js","/assets/ProofPhoto-C5taXKR1.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-8IYQu6-t.js","/assets/RawRows-C78D5nrM.js","/assets/Reports-iYvNtECC.js","/assets/RequestStateChip-CvpOEbEW.js","/assets/RichTextEditor-hD8l_kv0.js","/assets/SaveState-DeUt_7Bw.js","/assets/SdPanelSettings-DXPYe9ma.js","/assets/SearchInput-Rxu0vZ5F.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-Cn-epiJV.js","/assets/ShiftDaily-BJ74mBm1.js","/assets/ShiftTimes-DZaqOK33.js","/assets/SkuDetails-BHFWGb3r.js","/assets/SkuHistory-DigqGzF_.js","/assets/Skus-DyGHNreE.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-tIxSBm7u.js","/assets/Staff-BXsDVhnk.js","/assets/StaffListAtCheck-C8xDOc30.js","/assets/StatusBadge-C2226ORu.js","/assets/StatusBandsModal-BNlbMOqM.js","/assets/TargetGoal-DFsuVTH6.js","/assets/Targets-Bb3wMu-Y.js","/assets/TaskerResults-DdUrKNGq.js","/assets/TaskerSettings-CQwzddBn.js","/assets/Tasks-BvnenkNG.js","/assets/TechAnalytics-DGXrUNUE.js","/assets/TechArchive-CzeaG33g.js","/assets/TechCells-0rete65x.js","/assets/TechEntry-D2nfy9Yd.js","/assets/TechJournal-DyhuD7fK.js","/assets/TechProblems-DLURK3eL.js","/assets/TechReport-PzkDRV6i.js","/assets/TechStandards-2c90iU00.js","/assets/TgProfile-inW_oyJD.js","/assets/TimeWheelPicker-DZGOnVdO.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-DdU9FRIE.js","/assets/TrelloAnalytics-BAxa-dkP.js","/assets/TrelloSettings-DokC2rPU.js","/assets/TrendChart-BiCDNIb9.js","/assets/TripleSpeedometer-BsqHPyEE.js","/assets/Trudoyomkost-DOLL-BjW.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CUT65tT9.js","/assets/UsersManagement-DxTcCmnp.js","/assets/VerifixPage-B7PDVgY6.js","/assets/VerifixParity-D-f-Ld64.js","/assets/VfxApiMap-D_Tde_fI.js","/assets/VfxDictionaries-BB6pu7CN.js","/assets/VfxEmployees-DmBiF5TZ.js","/assets/VfxHrMoves-DMRjwNUk.js","/assets/VfxJobs-BPKUh9wp.js","/assets/VfxPhoto-CGmDiFi-.js","/assets/VfxShifts-B1H_3H6S.js","/assets/VfxState-zq2vKIB0.js","/assets/VfxTimebooks-9dqbfopl.js","/assets/VfxTimesheet-Cg7OLDxE.js","/assets/WatchProgress-D-LtL00O.js","/assets/WebLogin-HYpOK4T7.js","/assets/WorkersAttendance-Bd5B8qOX.js","/assets/WorkersComposition-BRFZT50U.js","/assets/WorkersMovements-Bc9BVzdj.js","/assets/WorkersPage-DT7cQj9N.js","/assets/Zagruzka-DumoqmOd.js","/assets/ZagruzkaCell-GUKHZJzh.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-hRq0qYw0.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DRadFmxY.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-B1sEoUBV.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DMGZsO-e.js","/assets/broadcastTree-CqV9z6ib.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CodQBqZr.js","/assets/categories-BUTYRZ8J.js","/assets/cellMoveRefusal-CRbluLl1.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CLGKOihQ.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Cesd9B1e.js","/assets/equipmentTryText-BpysoCh1.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-79hvJc8r.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DPPRwonk.css","/assets/index-DZaSMRaF.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-T7VCuzQD.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-h9wdNH1v.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-UO3MFngo.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-kibF1uHV.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Bdz5LaSa.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-9am4C831.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-E122i4M0.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-iyC9Af4f.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DtUk44wU.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-5eMGwapH.js","/assets/useMutation-CAEEqlrY.js","/assets/useOpenParam-BYFuZrrz.js","/assets/useStatusBands-Bt7mIdeD.js","/assets/useUrlScope-BLN_JSzG.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-5rPkscI6.js","/assets/uz_cyrl-DO6S4LRE.js","/assets/vfx-DsZT_Hii.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CsGhAerA.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
