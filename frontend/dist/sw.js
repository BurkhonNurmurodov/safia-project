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

const BUILD = "2026-12-07T06:40:19.063Z";
const PRECACHE = ["/","/assets/AdminPage-BMWCVqZQ.js","/assets/AdminTabs-BuK66RLE.js","/assets/AiKeys-0Paf7RRD.js","/assets/AnalysisBoard-CH8YreEU.js","/assets/ApiAccess-iw2i9P2s.js","/assets/AppLauncher-CIGaaC-r.js","/assets/Arc-CdHfV6ub.js","/assets/Assessment-ghwBdk-n.js","/assets/AssessmentGrade-Cd0Byxac.js","/assets/AssessmentList-BB-nOAco.js","/assets/Assistant-Cp_chVa0.js","/assets/AttendanceCleanup-S4QWnSYJ.js","/assets/AttendanceUpload-C9tn_TFe.js","/assets/AuditTable-gA6cCSD_.js","/assets/Audits-C0C73TLa.js","/assets/BolimsModal-BoCq9X1B.js","/assets/Brak-D48dGnnd.js","/assets/BrigadirProfile-DemHbD7W.js","/assets/BrigadirsKpi-DMoHYDdF.js","/assets/Broadcast-BdI4oXRv.js","/assets/BroadcastReceivers-CsKXI9ad.js","/assets/BroadcastRecord-DH44pvEP.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-MuPKi_px.js","/assets/CategoryLegendModal-J-aJMvx0.js","/assets/CellConcerns-BIiEnvEe.js","/assets/CellDetails-CGqe3pi0.js","/assets/CellFormModal-_eUkSfBi.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-Byg0-Z43.js","/assets/Cells-mhvHJZub.js","/assets/ColumnFilter-DTRejF-3.js","/assets/ColumnsPicker-DBC4QXDe.js","/assets/CommentsModal-MkGFNrho.js","/assets/ComparisonTable-BRy0AVLZ.js","/assets/Concerns-Bm7fwG_X.js","/assets/ConcernsPieces-BiSQorpk.js","/assets/ContainerBolims-8SAdOfYj.js","/assets/ContainerFlow-DZOK--1m.js","/assets/ContainerTotalsCard-BgO3OMAl.js","/assets/Containers-DtTPh4qu.js","/assets/CountStepper-FkUROmTZ.js","/assets/Daily-CKqNKqBB.js","/assets/DataSources-6cZU7L-M.js","/assets/DataTable-sulgBGf5.js","/assets/DateRangePicker-CH5xu8uX.js","/assets/DayReportView-CP9XYqf2.js","/assets/DayStepper-DcSC61M4.js","/assets/DayStrip-hPxEiz1G.js","/assets/DbBackup-BunHFa3J.js","/assets/Defects-CJoE5RmV.js","/assets/DemoWorld-Cvfr-JMj.js","/assets/DifferenceBreakdown-BxNnCV3X.js","/assets/DocAudit-B3CMuhWN.js","/assets/DoneNoteModal-dQD1QcsB.js","/assets/Downtime-DBsgeSAX.js","/assets/Education-C7vIHxuM.js","/assets/EducationLesson-8b3Xs-NG.js","/assets/EmptyState-C-DoEV1t.js","/assets/Equipment-Cre5eaVm.js","/assets/EquipmentClean-E2wHcCdw.js","/assets/Exam-wCapZs9n.js","/assets/ExamAdmin-CfENk_My.js","/assets/Factories-DhSSSej6.js","/assets/FactorySelect-aNqemdLw.js","/assets/Gamification-CwZHs0wr.js","/assets/GroupBadge--x8a55re.js","/assets/HeatmapChart-Bt9VbTLJ.js","/assets/HourlyContainers-CACHP87c.js","/assets/IdleCell-CZVhhZEp.js","/assets/IdleOwners-lU8fbTOD.js","/assets/IdleSolutions-Blq8Btem.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-DxwXiB4w.js","/assets/Kelish-BqxdO8MP.js","/assets/Kitchen-32A9vBK9.js","/assets/KpiBits-D5qbwefB.js","/assets/KpiDeltaCard-B8u0pTUh.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-CiRIzcAc.js","/assets/LeaderAppeal-EG-oEYlW.js","/assets/LeaderDailyTasks-F1Flcvni.js","/assets/LeaderDayReport-JBlJn62G.js","/assets/LeaderNotCounting-CLIgo7H1.js","/assets/LeaderTasksAdmin-DpPbnfuT.js","/assets/LeaderUnitReport-DcUhoVuB.js","/assets/Leaderboard-u3cBCwX2.js","/assets/Leaders-HS1l7RMK.js","/assets/LeadersKpi-BzoYmX8N.js","/assets/Lightbox-YNfDNN0c.js","/assets/LiveOverview-RT5TXg7_.js","/assets/Login-BtM1bpGK.js","/assets/Logs-DgrzkjVi.js","/assets/LostWorkers-Ba0AZOn_.js","/assets/NotFound-CYUPnHqG.js","/assets/Notifications-GcQ4rkPy.js","/assets/NotionTasks-zpQyEcGR.js","/assets/NotionTrackerSettings-Dj0mOCZM.js","/assets/Ontime-ECO-XFPE.js","/assets/OrgChart-rRdlx2Ud.js","/assets/Ovens-BHCxbbpr.js","/assets/OvensSettings-_6KJuDJq.js","/assets/Overview-DHor7X8y.js","/assets/OwnerChip-BXkK35Vl.js","/assets/Pagination-B2bLZ4f1.js","/assets/People-CUv7Tcu4.js","/assets/PerenaladkaFactTable-4epXzhO1.js","/assets/Permissions-DSlgmBVM.js","/assets/PersonCard-BVb9XaRb.js","/assets/PersonTile-CkjJ1Rjv.js","/assets/PlanFulfillment-NC-4oOlv.js","/assets/Production-EAdYARf1.js","/assets/ProductionUpload-NclQpSwM.js","/assets/Profile-PKtXhTFX.js","/assets/ProfileAvatar-DV3EecH7.js","/assets/ProfilesManagement-DbQqJeKN.js","/assets/ProofCamera-CjfQWQlF.js","/assets/ProofPhoto-DR6vN11Q.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-C5ZjwHDv.js","/assets/RawRows-CAXxg49y.js","/assets/Reports-qsDC2tPg.js","/assets/RequestStateChip-w1r6_8va.js","/assets/RichTextEditor-B8fUW1lR.js","/assets/SaveState-DJeu37Yl.js","/assets/SdPanelSettings-CAZEuyEC.js","/assets/SearchInput-DN7XDNAG.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-DJ4NuX1b.js","/assets/ShiftDaily-D6IZYYxu.js","/assets/ShiftTimes-8os666ZQ.js","/assets/SkuDetails-Dq1i9ndU.js","/assets/SkuHistory-BUhVFGS9.js","/assets/Skus-DovWBovT.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-JpVlMn1j.js","/assets/Staff-XZlzF0BG.js","/assets/StaffListAtCheck-BbTRFiFs.js","/assets/StatusBadge-Bszt_7ES.js","/assets/StatusBandsModal-ChineYGU.js","/assets/TargetGoal-K1uzSkJo.js","/assets/Targets-DKiV_46Q.js","/assets/TaskerResults-BjOk3xWn.js","/assets/TaskerSettings-VThWyy15.js","/assets/Tasks-C_4mACir.js","/assets/TechAnalytics-CrMk2kNF.js","/assets/TechArchive-D80GM28z.js","/assets/TechCells-xb63jNY3.js","/assets/TechEntry-BxhLzq7Z.js","/assets/TechJournal-BEOzWKsv.js","/assets/TechProblems-CM--tQn9.js","/assets/TechReport-BZuhjOAe.js","/assets/TechStandards-Bs5VD19P.js","/assets/TgProfile-B7tnTnPq.js","/assets/TimeWheelPicker-B3-7j-ow.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-Dxj11kOW.js","/assets/TrelloAnalytics-1UG2Erut.js","/assets/TrelloSettings-iVguyGyM.js","/assets/TrendChart-DH8Ew0-a.js","/assets/TripleSpeedometer-eMN9hAbb.js","/assets/Trudoyomkost-C8lAF5fR.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-DbGiUiFW.js","/assets/UsersManagement-zW728C88.js","/assets/VerifixPage-DeAdHPHq.js","/assets/VerifixParity-DEj4h_Vt.js","/assets/VfxApiMap-B_p57vNe.js","/assets/VfxDictionaries-2KFLQokK.js","/assets/VfxEmployees-C-gNT-8E.js","/assets/VfxHrMoves-BqjVrwbp.js","/assets/VfxJobs-DMMEF2zj.js","/assets/VfxPhoto-DVlvgr_L.js","/assets/VfxShifts-_qzl-uuf.js","/assets/VfxState-BixLeOwo.js","/assets/VfxTimebooks-BC3Yr3Qw.js","/assets/VfxTimesheet-BKm38kki.js","/assets/WatchProgress-D_OmVCNO.js","/assets/WebLogin-Dp_l-RqG.js","/assets/WorkersAttendance-7GNlghnj.js","/assets/WorkersComposition-pb8Lz8BW.js","/assets/WorkersMovements-auMmgyrM.js","/assets/WorkersPage-Ba1t1R8_.js","/assets/Zagruzka-C3PtTz7s.js","/assets/ZagruzkaCell-DV5laDkG.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-KEoxk8Xk.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-F9IoaHcn.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-C5y23BeV.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DEW__h3i.js","/assets/broadcastTree-BEYglxsP.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Bjt1lkLA.js","/assets/categories-BBE7h_L1.js","/assets/cellMoveRefusal-Dw-tZZPl.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BTB9KoY_.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-D0XHnN3w.js","/assets/equipmentTryText-BpysoCh1.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-701_Qlss.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DPPRwonk.css","/assets/index-jAr74xOD.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-B-xvAzSl.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DN3k41ll.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil--UyYj1Lu.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DjBJzctz.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-C_JuO5ie.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-C6atgt_c.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BX7woRV_.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-C8NRls4b.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-C1Z6eWkP.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CKQGQ47Y.js","/assets/useMutation-DXEGeTce.js","/assets/useOpenParam-DdbDkvtZ.js","/assets/useStatusBands-hnOyQGwc.js","/assets/useUrlScope-C-e7oBFv.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-BYWLld3p.js","/assets/uz_cyrl-CHZ_Pw4g.js","/assets/vfx-DENPjfqv.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Bx3k13j4.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
