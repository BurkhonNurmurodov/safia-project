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

const BUILD = "2026-12-03T06:15:45.577Z";
const PRECACHE = ["/","/assets/AdminPage-ClvpmkYE.js","/assets/AdminTabs-CChkYc44.js","/assets/AiKeys-CJ6AdLx8.js","/assets/AnalysisBoard-C_wQzTmL.js","/assets/ApiAccess-k_J_Pk3a.js","/assets/AppLauncher-BeE5Lhvn.js","/assets/Arc-vjwiNV4f.js","/assets/Assessment-DgewOLTd.js","/assets/AssessmentGrade-WkR0ZmY7.js","/assets/AssessmentList-CBk_P9qt.js","/assets/Assistant-y9-78TNW.js","/assets/AttendanceCleanup-DfjRBAd-.js","/assets/AttendanceUpload-By7Z1HqE.js","/assets/AuditTable-cTqg8ohT.js","/assets/Audits-BbfHJx5a.js","/assets/BolimsModal-DoBwdThh.js","/assets/BrigadirProfile-BdZF2AEZ.js","/assets/BrigadirsKpi-BsTV4b8m.js","/assets/Broadcast-DSWXYllW.js","/assets/BroadcastReceivers-BJ-MAqMz.js","/assets/BroadcastRecord-Dm28YzdY.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-Cxv1EnBz.js","/assets/CategoryLegendModal-pBtmuLp2.js","/assets/CellConcerns-B3cDSc33.js","/assets/CellDetails-Dt71fjfI.js","/assets/CellFormModal-D2Bh02-Y.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-B3g6xiLJ.js","/assets/Cells-CD6pvG1z.js","/assets/ColumnFilter-BUsFbZGg.js","/assets/ColumnsPicker-CYgLS8IT.js","/assets/CommentsModal-Cscxx8xw.js","/assets/ComparisonTable-DSQADx8x.js","/assets/Concerns-Cl8fA8oA.js","/assets/ConcernsPieces-BRpEPPK5.js","/assets/ContainerBolims-AFEoLfNk.js","/assets/ContainerFlow-C6KgdeiQ.js","/assets/ContainerTotalsCard-BFLYgoxu.js","/assets/Containers-BIwSIHRZ.js","/assets/CountStepper-DLKdlaZb.js","/assets/Daily-Np5jLITf.js","/assets/DataSources-Cfb5zCwB.js","/assets/DataTable-CM3j6qjO.js","/assets/DateRangePicker-LzqLfH3p.js","/assets/DayReportView-wo5XR05l.js","/assets/DayStepper-Dn2o97m7.js","/assets/DayStrip-DnHuFglK.js","/assets/DbBackup-BRH337Ut.js","/assets/Defects-icUqNtDx.js","/assets/DemoWorld-B9IuUVL_.js","/assets/DifferenceBreakdown-kD1om5hu.js","/assets/DocAudit-BuGSaUCf.js","/assets/DoneNoteModal-CE-3zRWk.js","/assets/Downtime-C3c0jHnl.js","/assets/Education-C2iLUZEc.js","/assets/EducationLesson-Df38NZdC.js","/assets/EmptyState-3i_uOUh6.js","/assets/Equipment-npHHnOaC.js","/assets/Exam-Cqa12Txu.js","/assets/ExamAdmin-CLzsvTx4.js","/assets/Factories-B0mSDHrT.js","/assets/FactorySelect-BuZXODz7.js","/assets/Gamification-DuYTPAbY.js","/assets/GroupBadge-B7p4EUib.js","/assets/HeatmapChart-ArTmCsG1.js","/assets/HourlyContainers-BtM5Bnz6.js","/assets/IdleCell-snYcNUM9.js","/assets/IdleOwners-CP72qztp.js","/assets/IdleSolutions-BClBlRc2.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-uQb1kV0z.js","/assets/Kelish-Blu5Q-ZY.js","/assets/Kitchen-D7RxR7_C.js","/assets/KpiBits-B1I3fYSs.js","/assets/KpiDeltaCard-ieb9v6UQ.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-Dwow7j9G.js","/assets/LeaderAppeal-BeuCPWTn.js","/assets/LeaderDailyTasks-BiiEXeda.js","/assets/LeaderDayReport-iEfCvp1l.js","/assets/LeaderNotCounting-DcG0tfxQ.js","/assets/LeaderTasksAdmin-l4iD4lYq.js","/assets/LeaderUnitReport-CUaX_SPp.js","/assets/Leaderboard-IrS_03Dw.js","/assets/Leaders-DvqvFOS8.js","/assets/LeadersKpi-Bid4nfmm.js","/assets/Lightbox-BVLU0pSh.js","/assets/LiveOverview-DEXViuKY.js","/assets/Login-BHNdiveZ.js","/assets/Logs-0n-o4ax3.js","/assets/LostWorkers-DttrSXVJ.js","/assets/NotFound-DT50w2u6.js","/assets/Notifications-BtnbDLT-.js","/assets/NotionTasks-BTp4haYW.js","/assets/NotionTrackerSettings-CjLJ2fSB.js","/assets/Ontime-D_vv2iFw.js","/assets/OrgChart-Da3LFIVr.js","/assets/Ovens-C1PoRCMV.js","/assets/OvensSettings-BCBzHtDu.js","/assets/Overview-BziMuyZp.js","/assets/OwnerChip-CcJHuy8e.js","/assets/Pagination-CesMwOP2.js","/assets/People-BOfu0DOo.js","/assets/PerenaladkaFactTable-B55Ir_0I.js","/assets/Permissions-CoG-ZU_b.js","/assets/PersonCard-m3dk7vvH.js","/assets/PersonTile-CBTK3gIk.js","/assets/PlanFulfillment-AJNbW2jk.js","/assets/Production-BMlUs4sQ.js","/assets/ProductionUpload-CQwZTBos.js","/assets/Profile-CxJS0Ew6.js","/assets/ProfileAvatar-BwUqL5vW.js","/assets/ProfilesManagement-C0CjPCOL.js","/assets/ProofCamera-D87zfKrY.js","/assets/ProofPhoto-D_nLdGgq.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-PvKse6Ni.js","/assets/RawRows-Bj1bQXc0.js","/assets/Reports-CUTnAXua.js","/assets/RequestStateChip-DW4_pGI5.js","/assets/RichTextEditor-BoUTXDMm.js","/assets/SaveState-DRIVrJLv.js","/assets/SdPanelSettings-BGicYtpK.js","/assets/SearchInput-7M_JBOQm.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CzIW5g7I.js","/assets/ShiftDaily-Dxu3rkUB.js","/assets/ShiftTimes-C-62oru_.js","/assets/SkuDetails-CqxY6MiH.js","/assets/SkuHistory-dwmnDzo_.js","/assets/Skus-Bx-loY8b.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-DCUOvJ6J.js","/assets/Staff-CyQjm48P.js","/assets/StaffListAtCheck-D4LsUfiy.js","/assets/StatusBadge-DKi-LbDK.js","/assets/StatusBandsModal-CKR0uC3W.js","/assets/TargetGoal-CQMhtYMS.js","/assets/Targets-DrHJ2nHS.js","/assets/TaskerResults-ClBMud9k.js","/assets/TaskerSettings-h3tXuWvG.js","/assets/Tasks-AMIVaRTT.js","/assets/TgProfile-CkrY6S_q.js","/assets/TimeWheelPicker-CHJnZ_K4.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-DqX9H2Qb.js","/assets/TrelloAnalytics-C9wHZu-b.js","/assets/TrelloSettings-DdPoIjoK.js","/assets/TrendChart-DYgLgVbB.js","/assets/TripleSpeedometer-BfBGr87-.js","/assets/Trudoyomkost-WInZHBtm.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-D0FxvJw1.js","/assets/UsersManagement-Cxn4yxq2.js","/assets/VerifixPage-fvHe0Lmm.js","/assets/VerifixParity-CKyonQyL.js","/assets/VfxApiMap-C-VhZ-A8.js","/assets/VfxDictionaries-Cguxs7RK.js","/assets/VfxEmployees-YByx66bG.js","/assets/VfxHrMoves-_DQvSrQb.js","/assets/VfxJobs-D9qR8H_c.js","/assets/VfxPhoto-B1HJi6d2.js","/assets/VfxShifts-C4VVwH64.js","/assets/VfxState-Di2xxijX.js","/assets/VfxTimebooks-DdmZ292G.js","/assets/VfxTimesheet-CXps73aK.js","/assets/WatchProgress-DocL0n_J.js","/assets/WebLogin-B05YLPYi.js","/assets/WorkersAttendance-DsPmrAUs.js","/assets/WorkersComposition-BjkNo4FZ.js","/assets/WorkersMovements-Ti_gaHDg.js","/assets/WorkersPage-mxDS1JJK.js","/assets/Zagruzka-DjvfQdjW.js","/assets/ZagruzkaCell-7Y2n3o48.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-D6xFVPO1.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-vPpoJBId.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BRPtYTvD.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CxwM4myd.js","/assets/broadcastTree-CKrjh3UZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-enOsTC-P.js","/assets/categories-DJlHoGQz.js","/assets/cellMoveRefusal-C158Szyt.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DiOOn3vE.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-GOj_zyU8.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-8iITZ7rs.js","/assets/index-DenjhHiC.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CPTRz7d_.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-xgrGoycp.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-R1c4Q6B1.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CMHT9iX1.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-GI_iZVn6.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BGTxiMnx.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Br4fO2DF.js","/assets/useMutation-J2WFU0UZ.js","/assets/useOpenParam-C_Vpw2PL.js","/assets/useStatusBands-CAyRUEJ2.js","/assets/useUrlScope-9ACrYXG-.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-C9FVVYB4.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-B85w_yKq.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
