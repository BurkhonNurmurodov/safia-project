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

const BUILD = "2026-12-08T06:11:57.141Z";
const PRECACHE = ["/","/assets/AdminPage-IOkFW_Pm.js","/assets/AdminTabs-D7mmnK6O.js","/assets/AiKeys-6xPX-a50.js","/assets/AnalysisBoard-CMzoP9oN.js","/assets/ApiAccess-D0y45qoN.js","/assets/AppLauncher-CZ9t6_ml.js","/assets/Arc-DtLeaqug.js","/assets/Assessment-DeYKd9Ue.js","/assets/AssessmentGrade-BrnZ7kHD.js","/assets/AssessmentList-DNpcVSy_.js","/assets/Assistant-B_aHbxoL.js","/assets/AttendanceCleanup-BT3T2TLL.js","/assets/AttendanceUpload-CW8d4Bjr.js","/assets/AuditTable-BxLhtqNC.js","/assets/Audits-CRGgwt6N.js","/assets/BolimsModal-63AxCHPt.js","/assets/Brak-BcToNUaP.js","/assets/BrigadirProfile-CSRwDKWG.js","/assets/BrigadirsKpi-LsXqnEZo.js","/assets/Broadcast-VP6YtKzx.js","/assets/BroadcastReceivers-5slIpUh6.js","/assets/BroadcastRecord-Bo0K8A1g.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-C39XXEJ-.js","/assets/CategoryLegendModal-CwO_gGEb.js","/assets/CellConcerns-C2OTit26.js","/assets/CellDetails-D20Syn72.js","/assets/CellFormModal-CuqKV-5B.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-7teFHp8m.js","/assets/Cells-DXWT_FFK.js","/assets/ColumnFilter-DuB5U4ix.js","/assets/ColumnsPicker-D_HW6T4a.js","/assets/CommentsModal-DJvzm72R.js","/assets/ComparisonTable-CEj2ye4D.js","/assets/Concerns-DI0LUaOH.js","/assets/ConcernsPieces-C27ciiIQ.js","/assets/ContainerBolims-vCCEjG6C.js","/assets/ContainerFlow-CyjEzR0v.js","/assets/ContainerTotalsCard-DZNRJkBR.js","/assets/Containers-7hQYUmsM.js","/assets/CountStepper-QNaCQ69e.js","/assets/Daily-DJqhhtGS.js","/assets/DataSources-dv78PAT6.js","/assets/DataTable-CQfrUkj9.js","/assets/DateRangePicker-DmpySAnm.js","/assets/DayReportView-BS5j0P75.js","/assets/DayStepper-GJlTp54H.js","/assets/DayStrip-KvuIqH8N.js","/assets/DbBackup-Cqtt8D-r.js","/assets/Defects-DDVqDZGk.js","/assets/DemoWorld-rLBXbuHx.js","/assets/DifferenceBreakdown-D33oIN4k.js","/assets/DocAudit-B6zYpFuO.js","/assets/DoneNoteModal-B5vctcRE.js","/assets/Downtime-CTaPHX5J.js","/assets/Education-E-YEUaBS.js","/assets/EducationLesson-6Rlv1rSt.js","/assets/EmptyState-ClZumENH.js","/assets/Equipment-AfUbzd8P.js","/assets/EquipmentClean-E_1vvF3v.js","/assets/Exam-BLtMDwi_.js","/assets/ExamAdmin-O-uGi719.js","/assets/Factories-BOC8Lo-I.js","/assets/FactorySelect-q_G59t64.js","/assets/Gamification-BdlwmUG1.js","/assets/GroupBadge-C_l1Od4Z.js","/assets/HeatmapChart-C1lq3Plx.js","/assets/HourlyContainers-Bd6qrslC.js","/assets/IdleCell-CaaqXdca.js","/assets/IdleOwners-Cd-Yv3K9.js","/assets/IdleSolutions-BFI35ahA.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-DCBUgLSl.js","/assets/Kelish-0BtAwbFv.js","/assets/Kitchen-C6_n8gqm.js","/assets/KpiBits-Dnl2uCAo.js","/assets/KpiDeltaCard-GJc8S31m.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-Djz2y7yf.js","/assets/Layout-BefnJ_bX.js","/assets/LeaderAppeal-skoZ90YA.js","/assets/LeaderDailyTasks-yAfpL3HZ.js","/assets/LeaderDayReport-x9UWHVLP.js","/assets/LeaderNotCounting-CaIN8Hm7.js","/assets/LeaderTasksAdmin-D_h2TrLh.js","/assets/LeaderUnitReport-CBvCv2VS.js","/assets/Leaderboard-Cd3KXka_.js","/assets/Leaders-DBNe3GIK.js","/assets/LeadersKpi-DBEMVlYE.js","/assets/Lightbox-B1dikg3i.js","/assets/LiveOverview-DV6lCXdd.js","/assets/Login-JjPIwscv.js","/assets/Logs-C8hmN2GB.js","/assets/LostWorkers-CGOkJrgf.js","/assets/NotFound-CtKPPUeB.js","/assets/Notifications-CZ-Z_1Cq.js","/assets/NotionTasks-_d0G_HrE.js","/assets/NotionTrackerSettings-C73H_jYm.js","/assets/Ontime-CQAUN0f-.js","/assets/OrgChart-Bq9M-HN-.js","/assets/Ovens-D6PkjnsT.js","/assets/OvensSettings-0dJa9QP8.js","/assets/Overview-D-QQ7O8s.js","/assets/OwnerChip-CffqxSgZ.js","/assets/Pagination-CFrroMRy.js","/assets/People-D8nusJHq.js","/assets/PerenaladkaFactTable-B34t70Z-.js","/assets/Permissions-COQNE5r5.js","/assets/PersonCard-BRhLZttB.js","/assets/PersonTile-ChGltoQ3.js","/assets/PlanFulfillment-CHuZ6P_o.js","/assets/Production-Dn3NCHb-.js","/assets/ProductionUpload-BW75iTFX.js","/assets/Profile-Ddj4al4D.js","/assets/ProfileAvatar-BsPPa2f3.js","/assets/ProfilesManagement-BKq00ivY.js","/assets/ProofCamera-76rIBxku.js","/assets/ProofPhoto-BmRKwQmS.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-DqNNI2BK.js","/assets/RawRows-Cve_J2Qj.js","/assets/Reports-BCmoB9DI.js","/assets/RequestStateChip-C9wECLGr.js","/assets/RichTextEditor-DNcUFMQA.js","/assets/SaveState-bR5EAABV.js","/assets/SdPanelSettings-I-OvGwcy.js","/assets/SearchInput-DgAF1Ebc.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-C7IgkY3C.js","/assets/ShiftDaily-4n0NAuw8.js","/assets/ShiftTimes-B6CaA8bA.js","/assets/SkuDetails-DkDvlq4u.js","/assets/SkuHistory-B_7093wg.js","/assets/Skus--ZXhJ6Tk.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BrSHVURQ.js","/assets/Staff-BAPHFkkT.js","/assets/StaffListAtCheck-BCvxUnrG.js","/assets/StatusBadge-CbgQjk9P.js","/assets/StatusBandsModal-D4N9vdbP.js","/assets/TargetGoal-Db4fymsu.js","/assets/Targets-kAb042zq.js","/assets/TaskerResults-B0gz-4fn.js","/assets/TaskerSettings-q7vGRmYv.js","/assets/Tasks-CJBEMHXz.js","/assets/TechAnalytics-Drg05m2D.js","/assets/TechArchive-B9aYqyZG.js","/assets/TechCells-RSWqgb-h.js","/assets/TechEntry-COLALCcn.js","/assets/TechJournal-DCqUaNrr.js","/assets/TechProblems-QiYmXpfS.js","/assets/TechReport-K6wPptUg.js","/assets/TechStandards-DmKxEybO.js","/assets/TgProfile-BSOpdpbV.js","/assets/TimeWheelPicker-Bn7UTXO1.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-C1XDkZdr.js","/assets/TrelloAnalytics-pQPG-QxY.js","/assets/TrelloSettings-m5PeLHZO.js","/assets/TrendChart-CR2IClIh.js","/assets/TripleSpeedometer-B9tRCrk_.js","/assets/Trudoyomkost-2jmgB6xK.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-Ch1Uo5YY.js","/assets/UsersManagement-nRAP2c3d.js","/assets/VerifixPage-Z2VANfnE.js","/assets/VerifixParity-B38DGnX8.js","/assets/VfxApiMap-DwiSey0G.js","/assets/VfxDictionaries-CQCvlNu3.js","/assets/VfxEmployees-ry9lD9wG.js","/assets/VfxHrMoves-Bjouq-_U.js","/assets/VfxJobs-BTNG2KI4.js","/assets/VfxPhoto-DDIsq2dD.js","/assets/VfxShifts-Bp6IvFWk.js","/assets/VfxState-DCDJbbyS.js","/assets/VfxTimebooks-qlHu1XBi.js","/assets/VfxTimesheet-bKHtKPXj.js","/assets/WatchProgress-Dt_1mLyW.js","/assets/WebLogin-DuLHqafu.js","/assets/WorkersAttendance-DVSPwbH6.js","/assets/WorkersComposition-BARXKj3o.js","/assets/WorkersMovements-DfmI9I6w.js","/assets/WorkersPage-f-yqM7Cs.js","/assets/Zagruzka-YILOo2gm.js","/assets/ZagruzkaCell-B2BxbwPd.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-Bd0PQ38M.js","/assets/api-DY8b1hCV.js","/assets/appealTask-1a8DyJlS.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-D2B2yR3M.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CCnw0aOA.js","/assets/broadcastTree-mtPKYiqc.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-CgmzbdGJ.js","/assets/categories-D0tHHhSp.js","/assets/cellMoveRefusal-BWSDiL-B.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bd2q7K9e.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C8p__oVg.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-DPYQqoip.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CMzYGBlE.js","/assets/index-DgrBAYJB.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BQMIq4KH.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-CIykbU7H.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BP6aStX0.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-C_QCBhwk.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CVHjZ0B2.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CQPOoAKJ.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-494PfTky.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BkrSeR4J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D5pywddM.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BwbmVZAf.js","/assets/useMutation-DSHK-NTh.js","/assets/useOpenParam-CmuEC0gQ.js","/assets/useStatusBands-BZkf-cGo.js","/assets/useUrlScope-eMJ9CfHf.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Bo4ZWrF2.js","/assets/uz_cyrl-D3qIr9oG.js","/assets/vfx-DX8ATEnH.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Dxvj5nWN.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
