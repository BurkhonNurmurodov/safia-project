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

const BUILD = "2026-11-26T17:58:23.268Z";
const PRECACHE = ["/","/assets/AdminPage-OFSW4eoJ.js","/assets/AdminTabs-BL9i4z5g.js","/assets/AiKeys-Drr7gRFQ.js","/assets/AnalysisBoard-KYKnS1L4.js","/assets/ApiAccess-DxboRRDL.js","/assets/AppLauncher-zoTNYZPm.js","/assets/Arc-DiOv8xgn.js","/assets/Assessment-BFBgt0yP.js","/assets/AssessmentGrade-DhvdCnDa.js","/assets/AssessmentList-D0vysItQ.js","/assets/Assistant-D7RS6JpF.js","/assets/AttendanceCleanup-luTm5tTd.js","/assets/AttendanceUpload-j2dH_68l.js","/assets/AuditTable-B-Mil8ut.js","/assets/Audits-B1X1FqTP.js","/assets/BolimsModal-DSEnPt_F.js","/assets/BrigadirProfile-CykWnzsH.js","/assets/BrigadirsKpi-86ASF82-.js","/assets/Broadcast-DqvlfZEr.js","/assets/BroadcastReceivers-rw4AKJBI.js","/assets/BroadcastRecord-CAgX5oKm.js","/assets/CatLockNotice-D31CEmRT.js","/assets/CategoryLegendModal-Df1jPau3.js","/assets/CellConcerns-CiavB9Lm.js","/assets/CellDetails-D6jRen0B.js","/assets/CellFormModal-CkxR8IRD.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-DazaTQk8.js","/assets/Cells-3bld84Oa.js","/assets/ColumnFilter-yiAegJo5.js","/assets/ColumnsPicker-OHf_KRzW.js","/assets/CommentsModal-DT0xtPbq.js","/assets/ComparisonTable-D6Q-Y2Os.js","/assets/Concerns-9ku0HIgh.js","/assets/ConcernsPieces-XMm8Ty_J.js","/assets/ContainerBolims-BILrJJou.js","/assets/ContainerFlow-Dkv_FR5n.js","/assets/ContainerTotalsCard-BpDx2oE6.js","/assets/Containers-CT4xA_2c.js","/assets/CountStepper-BPbbXWRI.js","/assets/Daily-B3MN1UFY.js","/assets/DataSources-B2H22XMD.js","/assets/DataTable-BnzdAKzB.js","/assets/DateRangePicker-BwdSkpee.js","/assets/DayReportView-CB-PPqke.js","/assets/DayStepper-BJvf2L5p.js","/assets/DayStrip-D7bz113Q.js","/assets/DbBackup-B0M_hysQ.js","/assets/DifferenceBreakdown-3rmOp2O2.js","/assets/DocAudit-CtVHKrkl.js","/assets/Downtime-ClQGGcu4.js","/assets/Education-1jV1fAjX.js","/assets/EducationLesson-Ct3K4X54.js","/assets/EmptyState-DwBwgAjk.js","/assets/Equipment-Bml0HSz4.js","/assets/Exam-EpsXmomZ.js","/assets/ExamAdmin-e0dIhOgu.js","/assets/Factories-dMV1e1ji.js","/assets/FactorySelect-CDBe2JZ0.js","/assets/Gamification-3aM3PTnz.js","/assets/GroupBadge-Ut54MmCZ.js","/assets/HeatmapChart-CGT6jDM-.js","/assets/HourlyContainers-BoVzHfqH.js","/assets/IdleCell-DryPCeqq.js","/assets/IdleOwners-C3UaeERw.js","/assets/IdleSolutions-C9FYihPO.js","/assets/KPICard-BbTEY2Xs.js","/assets/Kaizen-CQWrR0Io.js","/assets/Kelish-C77yxRoV.js","/assets/Kitchen-DXdITxaS.js","/assets/KpiBits-uoT0LMkV.js","/assets/KpiDeltaCard-D4OClzgo.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-C1ObYyEJ.js","/assets/LeaderAppeal-Devscj5s.js","/assets/LeaderDailyTasks-C8Mw0_a-.js","/assets/LeaderDayReport-DS0zmTki.js","/assets/LeaderNotCounting-Une4_rSw.js","/assets/LeaderTasksAdmin-C-7nRb05.js","/assets/LeaderUnitReport-daPspUon.js","/assets/Leaderboard-BTZiwnvU.js","/assets/Leaders-YcI3UTjZ.js","/assets/LeadersKpi-CbRq4Yn3.js","/assets/Lightbox-olvoG-87.js","/assets/LiveOverview-BIwOOLDg.js","/assets/Login-DzdlBojy.js","/assets/Logs-BpFv0mQz.js","/assets/LostWorkers-mfYAVjIZ.js","/assets/NotFound-ChFVqmp6.js","/assets/Notifications-CLWU92Du.js","/assets/NotionTasks-Dh8Pvlal.js","/assets/NotionTrackerSettings-Dnz-6WgR.js","/assets/Ontime-BDyTAAR9.js","/assets/OrgChart-CQ8dqcT4.js","/assets/Ovens-DcAN26t4.js","/assets/OvensSettings-DJb0H_9T.js","/assets/Overview-DiXNCLj7.js","/assets/OwnerChip-CKLVb1zc.js","/assets/Pagination-tj5QX14t.js","/assets/People-CGadSMyb.js","/assets/PerenaladkaFactTable-V7dfbu-i.js","/assets/Permissions-3b8xJrU7.js","/assets/PersonCard-B-rUnZZt.js","/assets/PlanFulfillment-md3QE2fH.js","/assets/Production-Ut_C5hsf.js","/assets/ProductionUpload-BofgwSnw.js","/assets/Profile-ClfegmnC.js","/assets/ProfileAvatar-CkCIMSDQ.js","/assets/ProfilesManagement-CoKhzJKd.js","/assets/ProofCamera-9VkWKsrq.js","/assets/ProofPhoto-DIVfPQlh.js","/assets/Quality-40PxfZpS.js","/assets/RawRows-UIShTpgP.js","/assets/Reports-B_cTh56E.js","/assets/RequestStateChip-BoSDiuTD.js","/assets/RichTextEditor-Cad4h2cq.js","/assets/SaveState-DXgq6Knj.js","/assets/SdPanelSettings-Dd3FEy8M.js","/assets/SearchInput-QZJ4nBIR.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-CIiEnffm.js","/assets/ShiftDaily-BmunR_XM.js","/assets/ShiftTimes-DL8SWvuf.js","/assets/SkuHistory-Dw1i8QIB.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-ChLqYwWT.js","/assets/StaffListAtCheck-BAqVA1Fv.js","/assets/StatusBadge-CHpHHlQH.js","/assets/StatusBandsModal-DtvgLW0J.js","/assets/TargetGoal-BmR6TV2a.js","/assets/Targets-DKB49WHT.js","/assets/TaskFormModal-JRGGl1Ue.js","/assets/TaskerSettings-Ci2zxG1z.js","/assets/Tasks-DkYvgunm.js","/assets/TgProfile-Cnt-jlU1.js","/assets/TimeWheelPicker-CF_47E3m.js","/assets/Tooltip-CW8LbatR.js","/assets/TranslationsEditor-Y4s7jnAn.js","/assets/TrelloAnalytics-CVl5sCsA.js","/assets/TrelloSettings-BAcQwMwJ.js","/assets/TrendChart-Cj6B0alA.js","/assets/TripleSpeedometer-DRHMFhWw.js","/assets/Trudoyomkost-D3m9QS3L.js","/assets/UploadDropzone-DeGEqI6y.js","/assets/UsersActivity-CJ69pji-.js","/assets/UsersManagement-CZfC0Ar0.js","/assets/VerifixPage-CcxktaYg.js","/assets/VerifixParity-9ECMa7Yo.js","/assets/VfxApiMap-Bxh8HtXy.js","/assets/VfxDictionaries-DdkheO47.js","/assets/VfxEmployees-BvipUjOf.js","/assets/VfxHrMoves-BJhMkX0q.js","/assets/VfxJobs-ZrK_cm3Q.js","/assets/VfxPhoto-Ly2GYJEQ.js","/assets/VfxShifts-BMKdk7mV.js","/assets/VfxState-0q1zKzeW.js","/assets/VfxTimebooks-B2uL9pnp.js","/assets/VfxTimesheet-BOTjXkod.js","/assets/WatchProgress-DDHo_R7Q.js","/assets/WebLogin-bKtYvu5y.js","/assets/WorkersAttendance-NLp9LUP3.js","/assets/WorkersComposition-BIxPNv_q.js","/assets/WorkersMovements-BRrVOXDs.js","/assets/WorkersPage-BxpcCPSc.js","/assets/Zagruzka-BCCOdQog.js","/assets/ZagruzkaCell-DLcMoeEH.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-bqB0Q95m.js","/assets/api-D_IoyhCc.js","/assets/appealTask-Ut7nvBEn.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CsRxtvMn.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CKkeBCuR.js","/assets/broadcastTree-j1ohw1TN.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BX0ALesP.js","/assets/categories-Bdmb13-1.js","/assets/cellMoveRefusal-D8_nKvoz.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-YWmb7HdL.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DL7bj4MV.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-xjOcalDC.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BnceP1cQ.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DEXwbGtN.css","/assets/index-aaJcW_Y0.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BdQD9mww.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DXKxyEeY.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-F_DQc2N_.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B-JaoGMf.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-L37x8PCx.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CVJL_hJp.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CjKTKxem.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-C2prNbnq.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BvAyIedo.js","/assets/useMutation-DC0MYczP.js","/assets/useOpenParam-Cc3Z2iQ0.js","/assets/useStatusBands-CNZXbPUx.js","/assets/useUrlScope-Dffedp7y.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-1PwAPVDa.js","/assets/uz_cyrl-Ds-qZ_6A.js","/assets/vfx-CkRKYONO.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-BfvmEIrI.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
