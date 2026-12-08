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

const BUILD = "2026-12-08T08:11:05.559Z";
const PRECACHE = ["/","/assets/AdminPage-BZxxubkN.js","/assets/AdminTabs-BFLYhzAE.js","/assets/AiKeys-CLcAcOFv.js","/assets/AnalysisBoard-De8rk1_f.js","/assets/ApiAccess-B5zRSG6T.js","/assets/AppLauncher-Cp3nDFOd.js","/assets/Arc-BkBHU9Qi.js","/assets/Assessment-C2uuGOgT.js","/assets/AssessmentGrade-DXbJ_xGV.js","/assets/AssessmentList-U_F3CJHz.js","/assets/Assistant-2i-twYXP.js","/assets/AttendanceCleanup-BR0qMu22.js","/assets/AttendanceUpload-GI6DkpOv.js","/assets/AuditTable-DYFQKb2j.js","/assets/Audits-zqG4g_yX.js","/assets/BolimsModal-DgOIShB4.js","/assets/Brak-D51IXahh.js","/assets/BrigadirProfile-XtTY-y_Z.js","/assets/BrigadirsKpi-Cj97QOEf.js","/assets/Broadcast-BC7JAgT8.js","/assets/BroadcastReceivers-eH2m1Kh2.js","/assets/BroadcastRecord-DgPqi4RG.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-JXvaDQNf.js","/assets/CategoryLegendModal-DVD5KcSp.js","/assets/CellConcerns-B8_PVolz.js","/assets/CellDetails-CssC3hay.js","/assets/CellFormModal-DXPKc4ia.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-C-o4LB3f.js","/assets/Cells-B7TqmZkE.js","/assets/ColumnFilter-DBgFcWOd.js","/assets/ColumnsPicker-D1Pu5fS2.js","/assets/CommentsModal-B7EVLAcC.js","/assets/ComparisonTable-BkJ1FiWO.js","/assets/Concerns-6DKcTQwB.js","/assets/ConcernsPieces-8FKTSWNq.js","/assets/ContainerBolims-4sc6ZDeS.js","/assets/ContainerFlow-BiBezn3a.js","/assets/ContainerTotalsCard-DoannDSi.js","/assets/Containers-PPqpji3x.js","/assets/CountStepper-HcgXmEPQ.js","/assets/Daily-B8N1jkQo.js","/assets/DataSources-BNVvMV8c.js","/assets/DataTable-BlYaD9pK.js","/assets/DateRangePicker-JVdEvQfT.js","/assets/DayReportView-CBLpJvxU.js","/assets/DayStepper-Bon45Hy_.js","/assets/DayStrip-6rSyq5nR.js","/assets/DbBackup-BVtUYccc.js","/assets/Defects-D9IwX5QF.js","/assets/DemoWorld-Dhe-Kg9T.js","/assets/DifferenceBreakdown-BIPs6Ytg.js","/assets/DocAudit-C1021ETi.js","/assets/DoneNoteModal-D1MVouIZ.js","/assets/Downtime-DexsmvYG.js","/assets/Education-D_3VYFgh.js","/assets/EducationLesson-CMFCDtPX.js","/assets/EmptyState-bxxq9ac6.js","/assets/Equipment-B3Oq-3-Y.js","/assets/EquipmentClean-CPtcKjo6.js","/assets/Exam-BvboMclX.js","/assets/ExamAdmin-d5Cj1Rkk.js","/assets/Factories-DfgubkLq.js","/assets/FactorySelect-Cn3wHZcX.js","/assets/Gamification-DklXffgv.js","/assets/GroupBadge-CwzDo1O8.js","/assets/HeatmapChart-BKqgdBEC.js","/assets/HourlyContainers-kyu0IJyY.js","/assets/IdleCell-Ckvg02il.js","/assets/IdleOwners-XMYIYR4O.js","/assets/IdleSolutions-DzzloyCs.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen--4VN3TFS.js","/assets/Kelish-CotmOJCC.js","/assets/Kitchen-8aNtW0EQ.js","/assets/KpiBits-z6XpX41r.js","/assets/KpiDeltaCard-JfUHgvo7.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CC3zQRb2.js","/assets/Layout-CDzz9P4p.js","/assets/LeaderAppeal-CqWxo_l-.js","/assets/LeaderDailyTasks-fnqyWlpP.js","/assets/LeaderDayReport-BpcjMbqn.js","/assets/LeaderNotCounting-CVeLY6vf.js","/assets/LeaderTasksAdmin-u9aUWrzF.js","/assets/LeaderUnitReport-D84DIMv4.js","/assets/Leaderboard-Duxe1Rkz.js","/assets/Leaders-DLhsYOzz.js","/assets/LeadersKpi-BFv2wa5n.js","/assets/Lightbox-xDtGXSOQ.js","/assets/LiveOverview-B-q2Awcx.js","/assets/Login-DTxIQrka.js","/assets/Logs-CqAnq6dJ.js","/assets/LostWorkers-DRBgTe7U.js","/assets/NotFound-WrxybpLF.js","/assets/Notifications-C24SvfbA.js","/assets/NotionTasks-CgMo4x8m.js","/assets/NotionTrackerSettings-Dzi2ex64.js","/assets/Ontime-B0HoGpfy.js","/assets/OrgChart-DK6Y5wT2.js","/assets/Ovens-B0zdGY1n.js","/assets/OvensSettings-D5G1bbcy.js","/assets/Overview-Ddlv_NqF.js","/assets/OwnerChip-Do6CdVil.js","/assets/Pagination-Dm5mmxWp.js","/assets/People-DcY0oSZi.js","/assets/PerenaladkaFactTable-BVJn2plT.js","/assets/Permissions-DBvPl1sY.js","/assets/PersonCard-DJSMuBJ5.js","/assets/PersonTile-DRCnr_21.js","/assets/PlanFulfillment-DQBk3JoZ.js","/assets/Production-CNltpv88.js","/assets/ProductionUpload-BGl-GxVi.js","/assets/Profile-DcmPTF8B.js","/assets/ProfileAvatar-B0CQuPPU.js","/assets/ProfilesManagement-DvN6K4OT.js","/assets/ProofCamera-PuXJC1id.js","/assets/ProofPhoto-CQp-hgL7.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-DfAeUr2g.js","/assets/RawRows-9JDRdRi7.js","/assets/Reports-CVj-nfxr.js","/assets/RequestStateChip-C9yl4hK2.js","/assets/RichTextEditor-FCFSO6QC.js","/assets/SaveState-BUh0eSng.js","/assets/SdPanelSettings-dps9ktjY.js","/assets/SearchInput-IwrTqvLU.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DhD1FqeY.js","/assets/ShiftDaily-BWDyBLxz.js","/assets/ShiftTimes-CeOLE3MC.js","/assets/SkuDetails-Uw7e_vu-.js","/assets/SkuHistory-BOGRyCE6.js","/assets/Skus-Ba9Q3usC.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CUlmKwEi.js","/assets/Staff-CvtH9z0H.js","/assets/StaffListAtCheck-ByS4lMNU.js","/assets/StatusBadge-Bu_SrdiE.js","/assets/StatusBandsModal-BPjYITMC.js","/assets/TargetGoal-17DcwUOM.js","/assets/Targets-DcgBP_fG.js","/assets/TaskerResults-DCTsugGZ.js","/assets/TaskerSettings-BDgoXck_.js","/assets/Tasks-DTD4-jU2.js","/assets/TechAnalytics-BYu4vC75.js","/assets/TechArchive-CbxnES3Y.js","/assets/TechCells-DI8APMYJ.js","/assets/TechEntry-B-LPbQgM.js","/assets/TechJournal-Ck3W7HNE.js","/assets/TechProblems-CLWwVaY_.js","/assets/TechReport-B19_lOhI.js","/assets/TechStandards-D6ZyCRNT.js","/assets/TgProfile-Blkqs4oW.js","/assets/TimeWheelPicker-B9FqCUQ1.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-DtO0eNWI.js","/assets/TrelloAnalytics-BwEwhFNm.js","/assets/TrelloSettings-C8v2ZXwy.js","/assets/TrendChart-C5szvPkG.js","/assets/TripleSpeedometer-B3CYbpTA.js","/assets/Trudoyomkost-CcbIseZA.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-BBpB7SJP.js","/assets/UsersManagement-BJ4XkZtM.js","/assets/VerifixPage-BMgOyzYL.js","/assets/VerifixParity-Be3GXHYu.js","/assets/VfxApiMap-B4uvNpQp.js","/assets/VfxDictionaries-qiW1vfjW.js","/assets/VfxEmployees-DlwE9Q58.js","/assets/VfxHrMoves-BpDowD-V.js","/assets/VfxJobs-C1kQCzPy.js","/assets/VfxPhoto-CuVpHNhi.js","/assets/VfxShifts-BUZAOqdL.js","/assets/VfxState-D9bvzVC0.js","/assets/VfxTimebooks-CivyTwX_.js","/assets/VfxTimesheet-C7TsGUUs.js","/assets/WatchProgress-B59DWyhG.js","/assets/WebLogin-4g-dRaHP.js","/assets/WorkersAttendance-67Nw3kzR.js","/assets/WorkersComposition-CTDgk1zI.js","/assets/WorkersMovements-Dhuey0pa.js","/assets/WorkersPage-BbkRZTVD.js","/assets/Zagruzka-7374klY-.js","/assets/ZagruzkaCell-DTmI-rrP.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BNRmiNjd.js","/assets/api-DY8b1hCV.js","/assets/appealTask-_inSgmjs.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DSTa8w-9.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DJWH44ke.js","/assets/broadcastTree-CkAz2Xa1.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-BWj91GGM.js","/assets/categories-JzfOfdAi.js","/assets/cellMoveRefusal-B8JEGhVC.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CS5NBTGV.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DBIKBR-l.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BMn8hjcw.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BZC7KAoY.js","/assets/index-D5l88igH.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BfyLnW6y.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-D7bD8d76.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-y1DMNtNs.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CwDnG5a2.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-lGKMtCj9.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BVS7CpUz.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BQKljaar.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BpG2aIzB.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D9itsscG.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Bii1wEkW.js","/assets/useMutation-B5ndCUGk.js","/assets/useOpenParam-BslupUwg.js","/assets/useStatusBands-BmmqNTw0.js","/assets/useUrlScope--HbSeGV9.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-BYD_clZr.js","/assets/uz_cyrl-CnzZV7j4.js","/assets/vfx-B2k7rm8y.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Dzo7v0ip.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
