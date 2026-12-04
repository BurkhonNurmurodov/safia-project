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

const BUILD = "2026-12-04T15:56:55.567Z";
const PRECACHE = ["/","/assets/AdminPage-Bjndq1Vu.js","/assets/AdminTabs-BxY6JXQa.js","/assets/AiKeys-BH3I8dMP.js","/assets/AnalysisBoard-C4tFU7aQ.js","/assets/ApiAccess-D1sb-Wgb.js","/assets/AppLauncher-BsypTMZD.js","/assets/Arc-CLhjKSiA.js","/assets/Assessment-DBcwj5Y5.js","/assets/AssessmentGrade-v2cIAOpH.js","/assets/AssessmentList-MhvVyHNT.js","/assets/Assistant-B7K2RCdZ.js","/assets/AttendanceCleanup-CtvHgAgt.js","/assets/AttendanceUpload-C1RrzhIZ.js","/assets/AuditTable-C4itVITK.js","/assets/Audits-CBx65g6n.js","/assets/BolimsModal-CGgqObQA.js","/assets/BrigadirProfile-BHMTsf-A.js","/assets/BrigadirsKpi-BzHAWzdu.js","/assets/Broadcast-BVS70UbQ.js","/assets/BroadcastReceivers-Bh6OP4k1.js","/assets/BroadcastRecord-Bmq5wtst.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-BURxKnr-.js","/assets/CategoryLegendModal-CzHrodL9.js","/assets/CellConcerns-RUmuwKfY.js","/assets/CellDetails-D-sn0vmk.js","/assets/CellFormModal-BLpT7XQ5.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DYq6FHZ3.js","/assets/Cells-CBdUr-S8.js","/assets/ColumnFilter-Bi8_7oPi.js","/assets/ColumnsPicker-Vac4blK7.js","/assets/CommentsModal-Ze7S8G4k.js","/assets/ComparisonTable-7NplWLSV.js","/assets/Concerns-BD-oEfbk.js","/assets/ConcernsPieces-C1XVPwrC.js","/assets/ContainerBolims-D25327UL.js","/assets/ContainerFlow-UpFEzzjZ.js","/assets/ContainerTotalsCard-qo8ae5Nd.js","/assets/Containers-DXXmiIra.js","/assets/CountStepper-BpRNmyZR.js","/assets/Daily-DStzKYlp.js","/assets/DataSources-CLr5EyS2.js","/assets/DataTable-DCbBFFfo.js","/assets/DateRangePicker-B7nVbM8G.js","/assets/DayReportView-D_Z_bvlU.js","/assets/DayStepper-CdVl2kIr.js","/assets/DayStrip-B7wgog1O.js","/assets/DbBackup-CsWnc03m.js","/assets/Defects-DUPxH-om.js","/assets/DemoWorld-Cf5Vu0fD.js","/assets/DifferenceBreakdown-C1Exi0v8.js","/assets/DocAudit-k0_zDjPu.js","/assets/DoneNoteModal-qOLTN17J.js","/assets/Downtime-C2gZjDuN.js","/assets/Education-DZi7pOrk.js","/assets/EducationLesson-BGh0cPc8.js","/assets/EmptyState-zIj_gTEz.js","/assets/Equipment-sBPX2wCz.js","/assets/Exam-DUFj8pkJ.js","/assets/ExamAdmin-hBjdWSzg.js","/assets/Factories-C49lyux1.js","/assets/FactorySelect-DYbYQ_rE.js","/assets/Gamification-uRalXP7e.js","/assets/GroupBadge-CkskhkCd.js","/assets/HeatmapChart-Br2Pta5G.js","/assets/HourlyContainers-DU07mvSA.js","/assets/IdleCell-CNVg5nUa.js","/assets/IdleOwners-C0D9HMOq.js","/assets/IdleSolutions-BjyizFWG.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-_MvDsNcc.js","/assets/Kelish-_a737KgR.js","/assets/Kitchen-DdJbjDE-.js","/assets/KpiBits-Di0trG1A.js","/assets/KpiDeltaCard-BvHoKUck.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BPoN4ekU.js","/assets/LeaderAppeal-BoEpYHUf.js","/assets/LeaderDailyTasks-DSH5awo5.js","/assets/LeaderDayReport-DaX0VTWi.js","/assets/LeaderNotCounting-BLa8ba4G.js","/assets/LeaderTasksAdmin-C7HpFwLv.js","/assets/LeaderUnitReport-BDM7zN5i.js","/assets/Leaderboard-BXf26CpA.js","/assets/Leaders-Bngc2N6w.js","/assets/LeadersKpi-BxqunOtP.js","/assets/Lightbox-Bl5HT2U7.js","/assets/LiveOverview-CqMGXD3H.js","/assets/Login-DAWKCkt7.js","/assets/Logs-HeuqN18u.js","/assets/LostWorkers-BQPhrtZZ.js","/assets/NotFound-DEqPzuP3.js","/assets/Notifications-DmS4DESs.js","/assets/NotionTasks-DMeV2vLC.js","/assets/NotionTrackerSettings-C9LawSmn.js","/assets/Ontime-BFps8BgZ.js","/assets/OrgChart-cv5AmZO0.js","/assets/Ovens-CLHueXzl.js","/assets/OvensSettings-ChgpODzR.js","/assets/Overview-CmQiV9vH.js","/assets/OwnerChip-DDgJTcrL.js","/assets/Pagination-CmsvuhBy.js","/assets/People-DYvKUUgt.js","/assets/PerenaladkaFactTable-8CxKN0-T.js","/assets/Permissions-D7bmJa0L.js","/assets/PersonCard-Bb5QUVkb.js","/assets/PersonTile-CH2Cp9XF.js","/assets/PlanFulfillment-P67cil3h.js","/assets/Production-_x4IH1Oc.js","/assets/ProductionUpload-DSsOqFDY.js","/assets/Profile-C9ZbDfcl.js","/assets/ProfileAvatar-DpoNzqNK.js","/assets/ProfilesManagement-BZQbGMRB.js","/assets/ProofCamera-BfjSdgy0.js","/assets/ProofPhoto-BePfI96e.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-hXviF0xF.js","/assets/RawRows-CTpDeKTs.js","/assets/Reports-CA4-Xhd0.js","/assets/RequestStateChip-BkDA3p4b.js","/assets/RichTextEditor-PaR66Ful.js","/assets/SaveState-C4a47SEt.js","/assets/SdPanelSettings-DK6YIed9.js","/assets/SearchInput-DWCbUvnv.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-6QbK73xp.js","/assets/ShiftDaily-BZdGpJTj.js","/assets/ShiftTimes-h0wnbOKN.js","/assets/SkuDetails-BEJM6CEV.js","/assets/SkuHistory-CeyqNTNm.js","/assets/Skus-Cdf0DhKQ.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-mugSDBlR.js","/assets/Staff-B0TUpn7U.js","/assets/StaffListAtCheck-CeYA3sQ5.js","/assets/StatusBadge-DO75ZU0r.js","/assets/StatusBandsModal-DeqSESFi.js","/assets/TargetGoal-CJKFefEn.js","/assets/Targets-Bnacxd6h.js","/assets/TaskerResults-CgJMN0Wp.js","/assets/TaskerSettings-BWhyDD64.js","/assets/Tasks-BW_2rLoB.js","/assets/TechAnalytics-B1tOKyR5.js","/assets/TechArchive-DqmLwCdq.js","/assets/TechCells-TkNnCbX7.js","/assets/TechEntry-DxrA-c8B.js","/assets/TechJournal-L8_yrOYi.js","/assets/TechProblems-qwejAn6f.js","/assets/TechReport-CW0P9kQf.js","/assets/TechStandards-Em5OA8m0.js","/assets/TgProfile-Bh55d2Zp.js","/assets/TimeWheelPicker-vADpsyEH.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CsDuxhmR.js","/assets/TrelloAnalytics-BWx1iHPP.js","/assets/TrelloSettings-Cl1A52p8.js","/assets/TrendChart-DgsfDEFQ.js","/assets/TripleSpeedometer-DAJNGtkf.js","/assets/Trudoyomkost-Do7qYUYL.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-Y-Qv4j9J.js","/assets/UsersManagement-8RmBbfls.js","/assets/VerifixPage-Ug3BA9-u.js","/assets/VerifixParity-qLRSUdIo.js","/assets/VfxApiMap-mDNDu2v1.js","/assets/VfxDictionaries-DTaXQ_yK.js","/assets/VfxEmployees-CTKQzA5H.js","/assets/VfxHrMoves-1MIXTSTU.js","/assets/VfxJobs-BSMYp9zc.js","/assets/VfxPhoto-Cl5hnymS.js","/assets/VfxShifts-DZR1lEs0.js","/assets/VfxState-B8Byc1JQ.js","/assets/VfxTimebooks-D-XwtkJo.js","/assets/VfxTimesheet-CWMHjqLs.js","/assets/WatchProgress-Ba-yMl0g.js","/assets/WebLogin-3y9N5Mru.js","/assets/WorkersAttendance-Cm0YGphx.js","/assets/WorkersComposition-rYp6wO_J.js","/assets/WorkersMovements-DFDFbSrp.js","/assets/WorkersPage-D_pHtPNC.js","/assets/Zagruzka-C6WGf7ia.js","/assets/ZagruzkaCell-gwiV9l1o.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-naP-Yov_.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DLWwja92.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CZjNnMfO.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BbK9P0oP.js","/assets/broadcastTree-CpNyBy4G.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Djll8qZ4.js","/assets/categories-Df0oq311.js","/assets/cellMoveRefusal-BigcGAdi.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-B6QB6ltO.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DJuqJTSn.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-SLRAHkXM.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C3HcE6fW.js","/assets/index-C9zmu9WH.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BOlNxdwv.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DGLbBF2Y.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-B99jVXGX.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B3wf3Ks3.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-SUIUS--3.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Drok3D4_.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Bx6A_cl9.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Da2WYLx0.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DxNKim-2.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DGhJnBGB.js","/assets/useMutation-Cw7jWmuE.js","/assets/useOpenParam-CUsY6ZtG.js","/assets/useStatusBands-BRDTt4mO.js","/assets/useUrlScope-Bpj5ZwE_.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-DhbXWTIk.js","/assets/uz_cyrl-D8abGpY1.js","/assets/vfx-BKM3Jq9N.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-D-dSBJfl.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
