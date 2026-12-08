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

const BUILD = "2026-12-08T21:36:30.085Z";
const PRECACHE = ["/","/assets/AdminPage-VdngNZ9g.js","/assets/AdminTabs-pD1FfAcr.js","/assets/AiKeys-BKRGaHuk.js","/assets/AnalysisBoard-8hroSHpa.js","/assets/ApiAccess-CqklvcOo.js","/assets/AppLauncher-tLOH4Ev4.js","/assets/Arc-BBfLwO5G.js","/assets/Assessment-DYvGdUOb.js","/assets/AssessmentGrade-DS73T_8P.js","/assets/AssessmentList-pgT_oHct.js","/assets/Assistant-B5tPbCiI.js","/assets/AttendanceCleanup-BBM4a0C5.js","/assets/AttendanceUpload-BkQJU5fn.js","/assets/AuditTable-CpD7h0mX.js","/assets/Audits-DN829sZ4.js","/assets/BolimsModal-C-WcTG_2.js","/assets/Brak-Cb8_4tjh.js","/assets/BrigadirProfile-DAGZdp8C.js","/assets/BrigadirsKpi-DVk8zR3c.js","/assets/Broadcast-DCg7uv2W.js","/assets/BroadcastReceivers-BJxYse6l.js","/assets/BroadcastRecord-BDjLnDy1.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-CZxsOu9q.js","/assets/CategoryLegendModal-BCdfB_FN.js","/assets/CellConcerns-Bo5EaJsJ.js","/assets/CellDetails-KMNKtS9P.js","/assets/CellFormModal-iO085OrI.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-Bng4_KeM.js","/assets/Cells-BMhLb89x.js","/assets/ColumnFilter-J5F1wM00.js","/assets/ColumnsPicker-mbjKIB6x.js","/assets/CommentsModal-Dyh-aonm.js","/assets/ComparisonTable-5M5xqJ2-.js","/assets/Concerns-CC4lrC00.js","/assets/ConcernsPieces-Ba6Is_hM.js","/assets/ContainerBolims-c7bQEGmX.js","/assets/ContainerFlow-D4-K3wrJ.js","/assets/ContainerTotalsCard-DYwjhsCP.js","/assets/Containers-CrZd7_Wd.js","/assets/CountStepper-RTiPjVbt.js","/assets/Daily-BbPuiVHy.js","/assets/DataSources-CN17XglE.js","/assets/DataTable-C36au5ho.js","/assets/DateRangePicker-Cwjd5Wg2.js","/assets/DayReportView-B9K_UWxz.js","/assets/DayStepper-B_iFS9DP.js","/assets/DayStrip-CEYjGr7U.js","/assets/DbBackup-3IoKh5uP.js","/assets/Defects-0Sfj-v4-.js","/assets/DemoWorld-DsRbk5yN.js","/assets/DifferenceBreakdown-e9PY-9Go.js","/assets/DocAudit-RAWuv6MG.js","/assets/DoneNoteModal-DmS0hqcO.js","/assets/Downtime-DxWJTanT.js","/assets/Education-Be17vLwo.js","/assets/EducationLesson-CLsplHIq.js","/assets/EmptyState-Cvzf0eHf.js","/assets/Equipment-tNptZOLR.js","/assets/EquipmentClean-B_kqNhua.js","/assets/Exam-CpzW7nPl.js","/assets/ExamAdmin-DKzRnVR7.js","/assets/Factories-DSWux5h7.js","/assets/FactorySelect-DSAhnL1n.js","/assets/Gamification-DnQGAWDM.js","/assets/GroupBadge-DripQ7Me.js","/assets/HeatmapChart-_aLlTzS-.js","/assets/HourlyContainers-CwrrDMd0.js","/assets/HubSettings-Dy85Si1-.js","/assets/HubTaskDetail-B1DA0Brp.js","/assets/HubTasks-gjI3ver1.js","/assets/IdleCell-B-29bVMf.js","/assets/IdleOwners-vs8mo3q5.js","/assets/IdleSolutions-B_KK8E5b.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-Dz7ZptBX.js","/assets/Kelish-gVOxlxgx.js","/assets/Kitchen-c1uSkSCX.js","/assets/KpiBits-Clv9_ppQ.js","/assets/KpiDeltaCard-DBV7zRv-.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DIWIURSB.js","/assets/Layout-a1nwyxej.js","/assets/LeaderAppeal-CXGH46ps.js","/assets/LeaderDailyTasks-CxKz4Yis.js","/assets/LeaderDayReport-BqPqDuED.js","/assets/LeaderNotCounting-Bje_E9DE.js","/assets/LeaderTasksAdmin-DpbrIgJP.js","/assets/LeaderUnitReport-Br3pz9CC.js","/assets/Leaderboard-BKIcvywO.js","/assets/Leaders-D5tP2rYL.js","/assets/LeadersKpi-BEHjpPVN.js","/assets/Lightbox-C07UJsMC.js","/assets/LiveOverview-D8R0LzW5.js","/assets/Login-Cj2MjF3U.js","/assets/Logs-CcPDqsFe.js","/assets/LostWorkers-CP_530ff.js","/assets/NotFound-BaCOmNWB.js","/assets/Notifications-rxvueD9c.js","/assets/NotionTasks-Db4EZwgn.js","/assets/NotionTrackerSettings-CFjU6mgr.js","/assets/Ontime-N9OKRdIy.js","/assets/OrgChart-BB8j4QaS.js","/assets/Ovens-LYAqG4db.js","/assets/OvensSettings-28-MuIDE.js","/assets/Overview-9WdB1Z-z.js","/assets/OwnerChip-BX2sTRFB.js","/assets/Pagination-DVMDNwxb.js","/assets/People-Bivt1rVE.js","/assets/PerenaladkaFactTable-DRI9WENS.js","/assets/Permissions-mxNl9qlz.js","/assets/PersonCard-BO2WD6xe.js","/assets/PersonTile-Bho7gb2K.js","/assets/PlanFulfillment-dQaMf-RT.js","/assets/Production-_qbh4ZRC.js","/assets/ProductionUpload-DEXpO9Fa.js","/assets/Profile-61ykcDZB.js","/assets/ProfileAvatar-DcYZ9Gi1.js","/assets/ProfilesManagement-Y2bKWCgZ.js","/assets/ProofCamera-b50UGnMY.js","/assets/ProofPhoto-BaArbteS.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-C7VzpbkT.js","/assets/RawRows-BAIDTIuH.js","/assets/Reports-exd-Pz_a.js","/assets/RequestStateChip-DsAhsRws.js","/assets/RichTextEditor-BDm9LU7l.js","/assets/SaveState-C9q1QjyA.js","/assets/SdPanelSettings-BvulMlHW.js","/assets/SearchInput-GiuoRx1s.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-t9YU9KmK.js","/assets/ShiftDaily-DU_Dkxnw.js","/assets/ShiftTimes-ClJYVHMX.js","/assets/SkuDetails-B0DpYORg.js","/assets/SkuHistory-BPdLbKW6.js","/assets/Skus-C8yoPHDk.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DmUAktQ_.js","/assets/Staff-Bdjjdspm.js","/assets/StaffListAtCheck-meL4ZTTQ.js","/assets/StatusBadge-DizeRpcl.js","/assets/StatusBandsModal-vAw1yrDA.js","/assets/TargetGoal-D84FUSLM.js","/assets/Targets-DCkp_kuY.js","/assets/TaskerResults-BFqg-UVI.js","/assets/TaskerSettings-DNR4iu-q.js","/assets/Tasks-DFOQKnVt.js","/assets/TechAnalytics-Bdd4-AHw.js","/assets/TechArchive-CsJ_Hewq.js","/assets/TechCells-Ck4fasCF.js","/assets/TechEntry-BV4qk-_J.js","/assets/TechJournal-Blux00_u.js","/assets/TechProblems-1ReEyyKo.js","/assets/TechReport-BvxlmyhP.js","/assets/TechStandards-9xIwLtgY.js","/assets/TgProfile-BPa4qH_0.js","/assets/TimeWheelPicker-D3sSYps5.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-Dctn2JXZ.js","/assets/TrelloAnalytics-myS7xf0n.js","/assets/TrelloSettings-Cajyq_GN.js","/assets/TrendChart-CtjTiwDM.js","/assets/TripleSpeedometer-DaNtxvvs.js","/assets/Trudoyomkost-DEk65V-X.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-DjofT79w.js","/assets/UsersManagement-Bbhm8aSZ.js","/assets/VerifixPage-DxbRhLpX.js","/assets/VerifixParity-C5B5uZ3T.js","/assets/VfxApiMap-Bc0R1bFz.js","/assets/VfxDictionaries-kyjIjKep.js","/assets/VfxEmployees-Dk2N-SA2.js","/assets/VfxHrMoves-CQsqwa5l.js","/assets/VfxJobs-C6AdaO0i.js","/assets/VfxPhoto-CaOeaW_A.js","/assets/VfxShifts-xS6KZGZ_.js","/assets/VfxState-BHp64i-E.js","/assets/VfxTimebooks-B-I7fpPP.js","/assets/VfxTimesheet-BycaImhT.js","/assets/WatchProgress-egKMW68Z.js","/assets/WebLogin-BD3QHSIc.js","/assets/WorkersAttendance-B3eOUn01.js","/assets/WorkersComposition-DV2uE4hT.js","/assets/WorkersMovements-D9sjZpBJ.js","/assets/WorkersPage-Db0ICtpU.js","/assets/Zagruzka-61C8KM8A.js","/assets/ZagruzkaCell-BQd53uGB.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav--Ck7kNxN.js","/assets/api-DY8b1hCV.js","/assets/appealTask-DMjlul-N.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-B2P3ChOY.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-B2diusg2.js","/assets/broadcastTree-CNLv7E05.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-C6lN9ixs.js","/assets/categories-gaoHO0ne.js","/assets/cellMoveRefusal-9CWdnqUB.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-De-qsULa.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BH8FzWOj.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-MpjxQu9J.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-BGP3uq5F.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CvC5WttT.css","/assets/index-Cz6-5Pu0.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Br2wrTcW.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DMv53H1j.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BYBMVOHE.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-0WxiOTBC.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-N9H-BYTf.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-B81BjlwL.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-JqsIaMTS.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DAIgsXKv.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Dhr0Relh.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-o6CRY4jb.js","/assets/useMutation-09sMgi9L.js","/assets/useOpenParam-BOVx9LoQ.js","/assets/useStatusBands-BxcXn0Il.js","/assets/useUrlScope-C1gABKP5.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-51phby4H.js","/assets/uz_cyrl-CZOTRuD7.js","/assets/vfx-BN-OKUiH.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BivC2AQc.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
