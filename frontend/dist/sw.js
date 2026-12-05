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

const BUILD = "2026-12-05T13:14:40.739Z";
const PRECACHE = ["/","/assets/AdminPage-tvGiFYmK.js","/assets/AdminTabs-DGVIdFV_.js","/assets/AiKeys-BLEgEZEv.js","/assets/AnalysisBoard-0c8anleZ.js","/assets/ApiAccess-46NHsiXU.js","/assets/AppLauncher-Dg4CyWs9.js","/assets/Arc-Ds1MXIfl.js","/assets/Assessment-jYcAPrxc.js","/assets/AssessmentGrade-W5XOaWQu.js","/assets/AssessmentList-CoyLudg7.js","/assets/Assistant-D5ZYIfso.js","/assets/AttendanceCleanup-D6UkDVaT.js","/assets/AttendanceUpload-DWHXkB6n.js","/assets/AuditTable-MgSKmdQV.js","/assets/Audits-GmhsGSri.js","/assets/BolimsModal-DxPzafc4.js","/assets/Brak-CwNpoiH0.js","/assets/BrigadirProfile-CIS4VqEK.js","/assets/BrigadirsKpi-CaYH3HyP.js","/assets/Broadcast--OxkYorm.js","/assets/BroadcastReceivers-BcHci7yt.js","/assets/BroadcastRecord-kJ8PPD3m.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-NA34n57F.js","/assets/CategoryLegendModal-Rx0GggQS.js","/assets/CellConcerns-DKbgeEm-.js","/assets/CellDetails-CNgRGAQf.js","/assets/CellFormModal-CHVCJIov.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-qQH4_qDR.js","/assets/Cells-BoymZh1x.js","/assets/ColumnFilter-D8aiokZy.js","/assets/ColumnsPicker-f66O85Nb.js","/assets/CommentsModal-DlI0ISRl.js","/assets/ComparisonTable-C6Y05WMu.js","/assets/Concerns-C1zEgzp1.js","/assets/ConcernsPieces-C1ChiG7V.js","/assets/ContainerBolims-CyayKf5W.js","/assets/ContainerFlow-D2Tc0kZn.js","/assets/ContainerTotalsCard-DmQQHAFp.js","/assets/Containers-BrlbH-PM.js","/assets/CountStepper-CIIfq9FK.js","/assets/Daily-nM8rjGJU.js","/assets/DataSources-CSLaNXUq.js","/assets/DataTable-CTGuDHcL.js","/assets/DateRangePicker-CK1ClaeP.js","/assets/DayReportView-BBukhZ6S.js","/assets/DayStepper-BFCFz2Hz.js","/assets/DayStrip-EkrSJxWC.js","/assets/DbBackup-Cx0IWUDT.js","/assets/Defects-DR25D5i7.js","/assets/DemoWorld-CPriBtMQ.js","/assets/DifferenceBreakdown-D1EreNw9.js","/assets/DocAudit-BVhoYGyp.js","/assets/DoneNoteModal-Czazxa7l.js","/assets/Downtime-sVPYpvxA.js","/assets/Education-Dbb74T0E.js","/assets/EducationLesson-DkrZkes7.js","/assets/EmptyState-WHW-SYfO.js","/assets/Equipment-BYibHMyt.js","/assets/Exam-C27Eus5B.js","/assets/ExamAdmin-Cn6bxuou.js","/assets/Factories-CFA7pRtK.js","/assets/FactorySelect-Bl6FZVhE.js","/assets/Gamification-Bj-O9IwM.js","/assets/GroupBadge-R19TOvDk.js","/assets/HeatmapChart-7dHhzpds.js","/assets/HourlyContainers-BzzPAlc1.js","/assets/IdleCell-CopgOLfl.js","/assets/IdleOwners-O2jFFZ-8.js","/assets/IdleSolutions-CATTHr2a.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BFoWI3VB.js","/assets/Kelish-57uEDepS.js","/assets/Kitchen-rX2vZr-J.js","/assets/KpiBits-CYVDsd-R.js","/assets/KpiDeltaCard-DtXqMMa4.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-Ct-5JN-J.js","/assets/LeaderAppeal-DQAXNOMO.js","/assets/LeaderDailyTasks-dN7FwIzz.js","/assets/LeaderDayReport-CuIMvMtY.js","/assets/LeaderNotCounting-CJKT-NWy.js","/assets/LeaderTasksAdmin-ZA8v5Goz.js","/assets/LeaderUnitReport-Bc-ZC4Cx.js","/assets/Leaderboard-_ihD7My-.js","/assets/Leaders-3fdyFppk.js","/assets/LeadersKpi-B7_w_yl9.js","/assets/Lightbox-BCSQJV2h.js","/assets/LiveOverview-CLDxge_j.js","/assets/Login-soKLkotA.js","/assets/Logs-CQetAq4D.js","/assets/LostWorkers-7ihua075.js","/assets/NotFound-CUBM7h7l.js","/assets/Notifications-OakirS_j.js","/assets/NotionTasks--6tcpV29.js","/assets/NotionTrackerSettings-Co0H4O76.js","/assets/Ontime-CzTLXCof.js","/assets/OrgChart-D_gTk6Td.js","/assets/Ovens-OSVoBX32.js","/assets/OvensSettings-B4Rp4czB.js","/assets/Overview-CGS3B2dp.js","/assets/OwnerChip-MeLyhThB.js","/assets/Pagination-hsY9f7WB.js","/assets/People-BMg5J_9o.js","/assets/PerenaladkaFactTable-DFfrTIuA.js","/assets/Permissions-CtcZyCyz.js","/assets/PersonCard-DDeMcOGw.js","/assets/PersonTile-JDwiXzel.js","/assets/PlanFulfillment-wBVrxpXQ.js","/assets/Production-BhAHVGJP.js","/assets/ProductionUpload-CA5_oWm4.js","/assets/Profile-D4D7DGKo.js","/assets/ProfileAvatar-DcxS9IB_.js","/assets/ProfilesManagement-D34rHPf4.js","/assets/ProofCamera-BuJdvb4R.js","/assets/ProofPhoto-BocLtASw.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-CeFq80PO.js","/assets/RawRows-CR7YFb5g.js","/assets/Reports-BlsHHhFj.js","/assets/RequestStateChip-Dmtsrm1V.js","/assets/RichTextEditor-DetH6AQ8.js","/assets/SaveState-D9tsdv1_.js","/assets/SdPanelSettings-BYLek98V.js","/assets/SearchInput-BvwEzrhy.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CWcgttPA.js","/assets/ShiftDaily-XoHqCvBS.js","/assets/ShiftTimes-D7gp9hRl.js","/assets/SkuDetails-viSnL2As.js","/assets/SkuHistory-DCkADfuo.js","/assets/Skus-Jg9KcPD4.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-DTUZp8Hw.js","/assets/Staff-Bvj4PPrl.js","/assets/StaffListAtCheck-Cs5_u54T.js","/assets/StatusBadge-B5aewZ12.js","/assets/StatusBandsModal-CjAFNmaJ.js","/assets/TargetGoal-CHzVMEOy.js","/assets/Targets-DB1SvT5A.js","/assets/TaskerResults-DyKd0CgZ.js","/assets/TaskerSettings-C8QYyhBz.js","/assets/Tasks-rSIH8DTv.js","/assets/TechAnalytics-DWt5w5gl.js","/assets/TechArchive-BonJglf8.js","/assets/TechCells-DdVLZyc8.js","/assets/TechEntry-BQ3C77BB.js","/assets/TechJournal-C3nDrMBz.js","/assets/TechProblems-B6i6oHgP.js","/assets/TechReport-CPWARANz.js","/assets/TechStandards-BMy-2qdQ.js","/assets/TgProfile-QS2czBLQ.js","/assets/TimeWheelPicker-dpxCrcrp.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CuBEpu8R.js","/assets/TrelloAnalytics-CYaVamdU.js","/assets/TrelloSettings-CEUHSmw7.js","/assets/TrendChart-Cgf6Jl47.js","/assets/TripleSpeedometer-CddQdRoh.js","/assets/Trudoyomkost-xtODM3h2.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CzBkicVp.js","/assets/UsersManagement-DpRpSo-p.js","/assets/VerifixPage-D3SCAjYn.js","/assets/VerifixParity-BpGWMZ1x.js","/assets/VfxApiMap-ObxGTCvH.js","/assets/VfxDictionaries-mLd-96nf.js","/assets/VfxEmployees-BQpqDPSw.js","/assets/VfxHrMoves-Ci0iRVXS.js","/assets/VfxJobs-CoDHzPYp.js","/assets/VfxPhoto-BdQmlZSt.js","/assets/VfxShifts-CMZU7-OB.js","/assets/VfxState-BobdKGWs.js","/assets/VfxTimebooks-C3HehjRR.js","/assets/VfxTimesheet-C854dwkP.js","/assets/WatchProgress-C9uiIy8h.js","/assets/WebLogin-DI2y_JBp.js","/assets/WorkersAttendance-D2PC65_k.js","/assets/WorkersComposition-Brav5HMs.js","/assets/WorkersMovements-QXoL8Jmp.js","/assets/WorkersPage-D6phJkY8.js","/assets/Zagruzka-BRfNclTw.js","/assets/ZagruzkaCell-520sSdTZ.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CwzdYibC.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-BpUULj48.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DC4bXcsH.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Db69r0vG.js","/assets/broadcastTree-C60a5NOM.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-D3hAnKYI.js","/assets/categories-BSZQ3vxT.js","/assets/cellMoveRefusal-BsQRmrjA.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BPp3DVky.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Di1Ycpiz.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-BrUms3dz.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CRe9gGnq.css","/assets/index-DkWcpXcR.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CgmcOtLy.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-x1EhqmX3.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-0u0PiFNM.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-hMI0TyH_.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CELcQvbx.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-D25Rb0lh.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Ce1omuwe.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-B2-JMZkI.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DcVs1MVc.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CBav2las.js","/assets/useMutation-DTj1ZZP_.js","/assets/useOpenParam-BWPlpJsL.js","/assets/useStatusBands-Qhym64Uk.js","/assets/useUrlScope-ie36xd55.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-SAIX5RZj.js","/assets/uz_cyrl-C3OkwaOD.js","/assets/vfx-DOjo7MSa.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-B_iqTtHj.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
