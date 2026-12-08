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

const BUILD = "2026-12-08T08:51:11.711Z";
const PRECACHE = ["/","/assets/AdminPage-CLhZAlrk.js","/assets/AdminTabs-BMe01ZN0.js","/assets/AiKeys-cuoO0Hfs.js","/assets/AnalysisBoard-GL4kChF3.js","/assets/ApiAccess-06ETABT5.js","/assets/AppLauncher-D3U7wMry.js","/assets/Arc-BQPuPch9.js","/assets/Assessment-Ckw4Wxuv.js","/assets/AssessmentGrade-BJtpoDDn.js","/assets/AssessmentList-yotT6KVe.js","/assets/Assistant-Ds_q8gdS.js","/assets/AttendanceCleanup-B1oPwqVD.js","/assets/AttendanceUpload-BBIfG5WI.js","/assets/AuditTable-tTZwyNKy.js","/assets/Audits-BQdMhH4d.js","/assets/BolimsModal-BFXlXgPh.js","/assets/Brak-BCZSiOFy.js","/assets/BrigadirProfile-BGcRTsMG.js","/assets/BrigadirsKpi-tQK0p6tS.js","/assets/Broadcast-BYm1k9Hg.js","/assets/BroadcastReceivers-Cg6SMBkt.js","/assets/BroadcastRecord-oLgJ1yWL.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-CMsO4DgY.js","/assets/CategoryLegendModal-Vxp8bg4V.js","/assets/CellConcerns-DNCn1Jiw.js","/assets/CellDetails-BH22fTOu.js","/assets/CellFormModal-CXz1adR4.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-B0mehEAZ.js","/assets/Cells-CYuyrx1c.js","/assets/ColumnFilter-4oMLQRMM.js","/assets/ColumnsPicker-BCdm5Hb9.js","/assets/CommentsModal-Dzqu_e_F.js","/assets/ComparisonTable-Bqk1hlJX.js","/assets/Concerns-DI2zyCAk.js","/assets/ConcernsPieces-Bi0-0Z9i.js","/assets/ContainerBolims-rziPkNag.js","/assets/ContainerFlow-DWKpGjYk.js","/assets/ContainerTotalsCard-DzTRD-Of.js","/assets/Containers-DwDX1jov.js","/assets/CountStepper-CAE-izjG.js","/assets/Daily-Di0OME5V.js","/assets/DataSources-CK4qnpf1.js","/assets/DataTable-CWtEcTTi.js","/assets/DateRangePicker-CPIqkQY2.js","/assets/DayReportView-C-iVXihK.js","/assets/DayStepper-CWn1XAm7.js","/assets/DayStrip-CORFmKDv.js","/assets/DbBackup-CpbSMiYC.js","/assets/Defects-B4ttd7XF.js","/assets/DemoWorld-CVeLNzrJ.js","/assets/DifferenceBreakdown-DW5Ve3Nh.js","/assets/DocAudit-B5PhN8xW.js","/assets/DoneNoteModal-Cil_ZcGM.js","/assets/Downtime-CZsMl_es.js","/assets/Education-C8sWHuhS.js","/assets/EducationLesson-DDO4Junb.js","/assets/EmptyState-Dgw8HicR.js","/assets/Equipment-BAf7gI9i.js","/assets/EquipmentClean-CaAFpKfQ.js","/assets/Exam-HDpINV-U.js","/assets/ExamAdmin-tOVpccCs.js","/assets/Factories-BTc4piMH.js","/assets/FactorySelect-D2-Qx6GX.js","/assets/Gamification-3NOA-p_u.js","/assets/GroupBadge-DCPsVPWc.js","/assets/HeatmapChart-C7fo0kRf.js","/assets/HourlyContainers-CN0MQDPu.js","/assets/HubSettings-DowAPDAc.js","/assets/IdleCell-DC8AoDio.js","/assets/IdleOwners-DYe56Fup.js","/assets/IdleSolutions-bL8EWZzx.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-PgWxcny8.js","/assets/Kelish-Da41xYqJ.js","/assets/Kitchen-B4Afu4WE.js","/assets/KpiBits-Ct-bWhZC.js","/assets/KpiDeltaCard-CsHVuPNd.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-BAuVHyeJ.js","/assets/Layout-BPjz0ERi.js","/assets/LeaderAppeal-BGP53zWr.js","/assets/LeaderDailyTasks-IA2UG-WA.js","/assets/LeaderDayReport-CsE0vZL-.js","/assets/LeaderNotCounting-BEj1DNj3.js","/assets/LeaderTasksAdmin-iDiiWaxD.js","/assets/LeaderUnitReport-CleH6GNS.js","/assets/Leaderboard-CJF-Y4gs.js","/assets/Leaders-D1WxQitt.js","/assets/LeadersKpi-b89IjW7B.js","/assets/Lightbox-Br73xbkP.js","/assets/LiveOverview-4lh2MJCX.js","/assets/Login-BGR79TKL.js","/assets/Logs-CGjWhwXT.js","/assets/LostWorkers-Ba1VEteK.js","/assets/NotFound-lQtdosue.js","/assets/Notifications-imTTV_C0.js","/assets/NotionTasks-5dy3-q9C.js","/assets/NotionTrackerSettings-Xx3lKL_f.js","/assets/Ontime-D58uz_t2.js","/assets/OrgChart-CokIgXSX.js","/assets/Ovens-BRRtmTGE.js","/assets/OvensSettings-BcTSov-j.js","/assets/Overview-T9oA5L6J.js","/assets/OwnerChip-Chpqx96u.js","/assets/Pagination-vKULCYir.js","/assets/People-DlOtIsNe.js","/assets/PerenaladkaFactTable-g5eokMNV.js","/assets/Permissions-BTg8RlZU.js","/assets/PersonCard-hT-NwwRI.js","/assets/PersonTile-KTTmm2oi.js","/assets/PlanFulfillment-zziJL9Jt.js","/assets/Production-ChzwDb6J.js","/assets/ProductionUpload-D7bAPTXb.js","/assets/Profile-CT31l_HL.js","/assets/ProfileAvatar-B6xze-O6.js","/assets/ProfilesManagement-CsL-84V7.js","/assets/ProofCamera-D1jLSWvE.js","/assets/ProofPhoto-Bp7TGHnH.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-qU_IbHu8.js","/assets/RawRows-D78II6r4.js","/assets/Reports-C0HbJLcb.js","/assets/RequestStateChip-B_pA-Qtp.js","/assets/RichTextEditor-Dhvqly5Y.js","/assets/SaveState-qrPBqwAE.js","/assets/SdPanelSettings-Dwwyp6UA.js","/assets/SearchInput-D7K2eJzt.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DYFypDwd.js","/assets/ShiftDaily-MylJH3a6.js","/assets/ShiftTimes-BX-htKAl.js","/assets/SkuDetails-j4El1i7H.js","/assets/SkuHistory-Ds89l1w9.js","/assets/Skus-BpcYD40O.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DB8Df-qK.js","/assets/Staff-NU5AMRF9.js","/assets/StaffListAtCheck-Cdakwtdg.js","/assets/StatusBadge-LIptGzb3.js","/assets/StatusBandsModal-C7zMaNH-.js","/assets/TargetGoal-IyQB5uU3.js","/assets/Targets-C7Irh-r9.js","/assets/TaskerResults-D1xxWgMn.js","/assets/TaskerSettings-DeEv4hBY.js","/assets/Tasks-D3KBLJ0i.js","/assets/TechAnalytics-5XaQ9keD.js","/assets/TechArchive-BPGsLu9u.js","/assets/TechCells-Bn_jo4OS.js","/assets/TechEntry-tMKAsZtb.js","/assets/TechJournal-DEttl2Ds.js","/assets/TechProblems-DGNK0K0-.js","/assets/TechReport-jkLD7D4E.js","/assets/TechStandards-B9Wy4bK0.js","/assets/TgProfile-CVFqsnXk.js","/assets/TimeWheelPicker-DueDrXLT.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-Cravbl-S.js","/assets/TrelloAnalytics-B4DrOcK-.js","/assets/TrelloSettings-Ovzwx4dS.js","/assets/TrendChart-mtRHDD8L.js","/assets/TripleSpeedometer-sDVgxc_F.js","/assets/Trudoyomkost-BcwYebXc.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-Bc9mjC-B.js","/assets/UsersManagement-Cq73gQ90.js","/assets/VerifixPage-DQrQaSEP.js","/assets/VerifixParity-BKR1rtO0.js","/assets/VfxApiMap-Cpqi2M1L.js","/assets/VfxDictionaries-CXE_cCcH.js","/assets/VfxEmployees-HAQy917P.js","/assets/VfxHrMoves-BOE1-ztV.js","/assets/VfxJobs-B_sCubSN.js","/assets/VfxPhoto-B9az8les.js","/assets/VfxShifts-BHI3p3Kd.js","/assets/VfxState-zP57E2ft.js","/assets/VfxTimebooks-C4i4Kp-j.js","/assets/VfxTimesheet-CzdFv1R0.js","/assets/WatchProgress-BAloW-tt.js","/assets/WebLogin-C7_kN3VB.js","/assets/WorkersAttendance-CFvCBucm.js","/assets/WorkersComposition-y2g-cULm.js","/assets/WorkersMovements-ePHxVrJW.js","/assets/WorkersPage-CU9gQ_AK.js","/assets/Zagruzka-CFUKNl3I.js","/assets/ZagruzkaCell-D3OC_gUF.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DhKoXOPW.js","/assets/api-DY8b1hCV.js","/assets/appealTask-Cqmt-CRk.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BO7A5tKs.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-B3nheGkz.js","/assets/broadcastTree-JfI9JsjT.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-DN6XTegU.js","/assets/categories-BS0-tGAc.js","/assets/cellMoveRefusal-Bg3haM-g.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BPQ2wzy7.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-dMORb9Up.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BA7IqBGv.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CYVD0JjR.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BQ7fIflP.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BPoCeyap.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CaENnH9l.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DrWfgmhG.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Hke-PtSR.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BsqmGanr.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CiKmkgjE.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-qotQYayI.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CFHUHpRX.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DTQmUjpu.js","/assets/useMutation-CNlZvoT7.js","/assets/useOpenParam-k2U7DuJ9.js","/assets/useStatusBands-Bp2JJ7vO.js","/assets/useUrlScope-BHG8OkjC.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-4mlFoxwW.js","/assets/uz_cyrl-DcNPFyoL.js","/assets/vfx-BgcRd_BF.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DH8NnJMu.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
