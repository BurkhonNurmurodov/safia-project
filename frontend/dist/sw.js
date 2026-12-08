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

const BUILD = "2026-12-08T18:24:40.744Z";
const PRECACHE = ["/","/assets/AdminPage-BfJh9DBP.js","/assets/AdminTabs-C-SbgHwl.js","/assets/AiKeys-D92u01CV.js","/assets/AnalysisBoard-DgdxktTl.js","/assets/ApiAccess-CQX_bvBB.js","/assets/AppLauncher-D-NeGdfb.js","/assets/Arc-BzIxuUYq.js","/assets/Assessment-CQJOZMNj.js","/assets/AssessmentGrade-CuDcdnC3.js","/assets/AssessmentList-waIhFirS.js","/assets/Assistant-CY9FtjGX.js","/assets/AttendanceCleanup-D5th7CuR.js","/assets/AttendanceUpload-DHFQ4BhN.js","/assets/AuditTable-CcfFNnAu.js","/assets/Audits-BaHE8VCz.js","/assets/BolimsModal-CH3OOFUM.js","/assets/Brak-CVxM6d_w.js","/assets/BrigadirProfile-DgHCBOfg.js","/assets/BrigadirsKpi-tPFsyTAz.js","/assets/Broadcast-CWxy1xVy.js","/assets/BroadcastReceivers-grxN0HSo.js","/assets/BroadcastRecord-CCbzKr40.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-CdA4Y0jH.js","/assets/CategoryLegendModal-B-I_atqx.js","/assets/CellConcerns-DfNKGzZx.js","/assets/CellDetails-DkYImn8k.js","/assets/CellFormModal-XLNXRuLJ.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-B9KyCmiV.js","/assets/Cells-CdCUiAdh.js","/assets/ColumnFilter-C36hdzBa.js","/assets/ColumnsPicker-CEsY-tnK.js","/assets/CommentsModal-CsmcsNov.js","/assets/ComparisonTable-vpHOpyGb.js","/assets/Concerns-B9G-OtUq.js","/assets/ConcernsPieces-DYpaL1IV.js","/assets/ContainerBolims-gq-YCX-Q.js","/assets/ContainerFlow-DoaKGUof.js","/assets/ContainerTotalsCard-Cgxb8mR6.js","/assets/Containers-ATmfofab.js","/assets/CountStepper-dLwQXJK7.js","/assets/Daily-WcHS3SYk.js","/assets/DataSources-CyoMLvnT.js","/assets/DataTable-rXu3ikJD.js","/assets/DateRangePicker-BWYpIgP4.js","/assets/DayReportView-B5QyN5HD.js","/assets/DayStepper-BMBcoMaf.js","/assets/DayStrip-BWdEuW9Y.js","/assets/DbBackup-Bg9pp5VE.js","/assets/Defects-CSmGq1lx.js","/assets/DemoWorld-CnjWy3Lz.js","/assets/DifferenceBreakdown-BHbfQR-R.js","/assets/DocAudit-B1rhL5zS.js","/assets/DoneNoteModal-DofYcG0L.js","/assets/Downtime-BRtaS1Hh.js","/assets/Education-CoR9nvw3.js","/assets/EducationLesson-DVsfGC2_.js","/assets/EmptyState-CntiqN03.js","/assets/Equipment-B4OwAqug.js","/assets/EquipmentClean-B780yF9m.js","/assets/Exam-C9Nly6mE.js","/assets/ExamAdmin-CrFOVduM.js","/assets/Factories-Dgh3QrVh.js","/assets/FactorySelect-BPvjb_QT.js","/assets/Gamification-wdApNIWq.js","/assets/GroupBadge-ClwnzoIE.js","/assets/HeatmapChart-v5XZ1OV8.js","/assets/HourlyContainers-C6cBIfZt.js","/assets/HubSettings-DSKcaqY6.js","/assets/HubTaskDetail-DXISGGAi.js","/assets/HubTasks-x93shdAs.js","/assets/IdleCell-D5mhUwW-.js","/assets/IdleOwners-DAi20KSi.js","/assets/IdleSolutions-B1Zi5Fod.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-CNIKZQD1.js","/assets/Kelish-B9oMYrtX.js","/assets/Kitchen-B_Rck-hV.js","/assets/KpiBits-BDZ23zPj.js","/assets/KpiDeltaCard-DHbPryUD.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-jIU-Zimr.js","/assets/Layout-EYP1Qcdn.js","/assets/LeaderAppeal-Bwa9HWIk.js","/assets/LeaderDailyTasks-Dqktwgi2.js","/assets/LeaderDayReport-CjLuUT0G.js","/assets/LeaderNotCounting-D85Wdvly.js","/assets/LeaderTasksAdmin-lRPi0_6_.js","/assets/LeaderUnitReport-pl7uV54F.js","/assets/Leaderboard-W1ED-_WN.js","/assets/Leaders-C5dXMP3M.js","/assets/LeadersKpi-eOaIqE9k.js","/assets/Lightbox-Sb2TV72k.js","/assets/LiveOverview-CLkWERqG.js","/assets/Login-C86-RLKO.js","/assets/Logs-yqLiaSfo.js","/assets/LostWorkers-CeL_L5BA.js","/assets/NotFound-_02ufQMo.js","/assets/Notifications-keBR8gHb.js","/assets/NotionTasks-BalkMY1D.js","/assets/NotionTrackerSettings-BZYHnKf1.js","/assets/Ontime-CFt9jcl2.js","/assets/OrgChart-CtsJxh-B.js","/assets/Ovens-C-Haz8dI.js","/assets/OvensSettings-CKnAnG7E.js","/assets/Overview--5rDDUQM.js","/assets/OwnerChip-BD2k9fpY.js","/assets/Pagination-DgQwnLDP.js","/assets/People-DLFYSpC0.js","/assets/PerenaladkaFactTable-BWnGzyL8.js","/assets/Permissions-DS6U6m-U.js","/assets/PersonCard-IZeMu208.js","/assets/PersonTile-Bi-7G5lf.js","/assets/PlanFulfillment-BMVPpp9c.js","/assets/Production-DI3Kz0rR.js","/assets/ProductionUpload-XpxZfYHM.js","/assets/Profile-Cddpo0iI.js","/assets/ProfileAvatar-BCibG835.js","/assets/ProfilesManagement-C4rDTt8a.js","/assets/ProofCamera-9vK-ZGo7.js","/assets/ProofPhoto-iahUAPfb.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-CFEo13gv.js","/assets/RawRows-CWKtmaPj.js","/assets/Reports-Br5csMf2.js","/assets/RequestStateChip-tCVYDxBd.js","/assets/RichTextEditor-DVdHJCer.js","/assets/SaveState-CynmyJ66.js","/assets/SdPanelSettings-Bt-dTlyz.js","/assets/SearchInput-Dmaw4SRg.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-CyybfNic.js","/assets/ShiftDaily-CnOYoict.js","/assets/ShiftTimes-DFhb-Hcc.js","/assets/SkuDetails-CbOG8aCb.js","/assets/SkuHistory-Dea5VUWw.js","/assets/Skus-Bpho6uHw.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-D4441sB8.js","/assets/Staff-Bv6u-LlK.js","/assets/StaffListAtCheck-nB5PgKPA.js","/assets/StatusBadge-BbRgpy0J.js","/assets/StatusBandsModal-DrXwDfaU.js","/assets/TargetGoal-B9if4O-_.js","/assets/Targets-DKh8_Too.js","/assets/TaskerResults-CRVPSiGf.js","/assets/TaskerSettings-B_R6byi4.js","/assets/Tasks-D2xZkavq.js","/assets/TechAnalytics-BhZIk5Hl.js","/assets/TechArchive-D5HF4XUs.js","/assets/TechCells-DB7zceip.js","/assets/TechEntry-DQXG-i7m.js","/assets/TechJournal-CO3N0s4O.js","/assets/TechProblems-D9WZwIHm.js","/assets/TechReport-DqN-SoWh.js","/assets/TechStandards-Cnu6woLs.js","/assets/TgProfile-BQKkoQz3.js","/assets/TimeWheelPicker-dWVO3DII.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-CNuHGXRB.js","/assets/TrelloAnalytics-CoOST7Pp.js","/assets/TrelloSettings-xYp5baiY.js","/assets/TrendChart-D7F49ahX.js","/assets/TripleSpeedometer-CvmyxxpX.js","/assets/Trudoyomkost-BGi4JiK5.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-ZKOJ4BaE.js","/assets/UsersManagement-DxZqriWL.js","/assets/VerifixPage-DsM1-426.js","/assets/VerifixParity-CCZFx0tI.js","/assets/VfxApiMap-E00mY4-L.js","/assets/VfxDictionaries-CmES3R5T.js","/assets/VfxEmployees-zgoFLVbb.js","/assets/VfxHrMoves-COM5N3L5.js","/assets/VfxJobs-CmLeyhhd.js","/assets/VfxPhoto-CRY-asld.js","/assets/VfxShifts-Ds1-4HR_.js","/assets/VfxState-BhwExiJo.js","/assets/VfxTimebooks-BaaJX2Td.js","/assets/VfxTimesheet-CQavTodn.js","/assets/WatchProgress-1J8GUSo_.js","/assets/WebLogin-B-LZS8z7.js","/assets/WorkersAttendance-dEGuI_SW.js","/assets/WorkersComposition-BfLr74ol.js","/assets/WorkersMovements-Bljwkaus.js","/assets/WorkersPage-D1jVbs6j.js","/assets/Zagruzka-Berti_dU.js","/assets/ZagruzkaCell-YFRCHbS8.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BLFoTljQ.js","/assets/api-DY8b1hCV.js","/assets/appealTask-B8jhExbt.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-JP8gqUFh.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-vClnI3Cw.js","/assets/broadcastTree-BcCuREHN.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-DEtAPKFQ.js","/assets/categories-Nwy2IOuF.js","/assets/cellMoveRefusal-CLdlk8tn.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Br4d7H1r.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BH8FzWOj.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-CuaT2Nlw.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-D9KShVq2.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CQuZo64L.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-heJIWmGN.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-CNMbwIM0.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BvwhJKFu.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Bo90oLvJ.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-N9H-BYTf.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-7lRN94lR.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CHMRG9KL.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DAIgsXKv.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DZH5Hcjd.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CjREeCiI.js","/assets/useMutation-CDF1QZVO.js","/assets/useOpenParam-JG6n6RUe.js","/assets/useStatusBands-ChfR8ZM7.js","/assets/useUrlScope-euoxGHLN.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-51phby4H.js","/assets/uz_cyrl-CZOTRuD7.js","/assets/vfx-kKR8GhRQ.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CUieB5Vo.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
