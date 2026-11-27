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

const BUILD = "2026-11-27T11:23:15.534Z";
const PRECACHE = ["/","/assets/AdminPage-CkXPF0K3.js","/assets/AdminTabs-X-KXesR8.js","/assets/AiKeys-ZiuERAdM.js","/assets/AnalysisBoard-BJT36EKR.js","/assets/ApiAccess-CPCXOJ97.js","/assets/AppLauncher-DNu6Hv0R.js","/assets/Arc-RRf0Mm2Y.js","/assets/Assessment-BkdM__jH.js","/assets/AssessmentGrade-D7V8jcaK.js","/assets/AssessmentList-BRlBWXB_.js","/assets/Assistant-C08fRRax.js","/assets/AttendanceCleanup-Dgx3weId.js","/assets/AttendanceUpload-BuskSKD-.js","/assets/AuditTable-5jN_btz5.js","/assets/Audits-De09_tqt.js","/assets/BolimsModal-CBRdUEA8.js","/assets/BrigadirProfile-__InSq5y.js","/assets/BrigadirsKpi-N-XvXMsI.js","/assets/Broadcast-CYm_lYU5.js","/assets/BroadcastReceivers-C5QY1rV-.js","/assets/BroadcastRecord-BGO5TWTd.js","/assets/CatLockNotice-CdAIligW.js","/assets/CategoryLegendModal-DrML-82-.js","/assets/CellConcerns-C-V_-XPJ.js","/assets/CellDetails-BAJTXpL-.js","/assets/CellFormModal-DsUwFejT.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-xaSxFyUU.js","/assets/Cells-q6Pp78FV.js","/assets/ColumnFilter-DgiJbYbj.js","/assets/ColumnsPicker-D7FV8iGo.js","/assets/CommentsModal-BJBAhzxN.js","/assets/ComparisonTable-BP_6T2wJ.js","/assets/Concerns-CJ135Qoc.js","/assets/ConcernsPieces-C8PemGLo.js","/assets/ContainerBolims-D8PoR_O2.js","/assets/ContainerFlow-p2RTZsee.js","/assets/ContainerTotalsCard-Cso2gINI.js","/assets/Containers-dVncbKeh.js","/assets/CountStepper-64dtn1T5.js","/assets/Daily-yEPg6HQn.js","/assets/DataSources-Pr89H5SD.js","/assets/DataTable-D9egBhjH.js","/assets/DateRangePicker-zMBlmKRs.js","/assets/DayReportView-BpnX2DGL.js","/assets/DayStepper-B7VEmNA3.js","/assets/DayStrip-BhljJbia.js","/assets/DbBackup-DnANtBTx.js","/assets/DifferenceBreakdown-Bj5-qWk5.js","/assets/DocAudit-Bgw8rzjP.js","/assets/Downtime-DZKz9itB.js","/assets/Education-DPbrIUSN.js","/assets/EducationLesson-BbhXkvmP.js","/assets/EmptyState-BGdgEPKb.js","/assets/Equipment-DqdmFlp-.js","/assets/Exam-dKJ2Tmsn.js","/assets/ExamAdmin-C0M8yx6g.js","/assets/Factories-BsnBnExA.js","/assets/FactorySelect-CGRnzQsw.js","/assets/Gamification-exmLsJkH.js","/assets/GroupBadge-CHSQ1zQx.js","/assets/HeatmapChart-cAL46rgu.js","/assets/HourlyContainers-Civskn5w.js","/assets/IdleCell-CHH6lgdE.js","/assets/IdleOwners-Tc32nBGr.js","/assets/IdleSolutions-B0zZTkIM.js","/assets/KPICard-Cin1BdZE.js","/assets/Kaizen-C01KoUym.js","/assets/Kelish-QxiPRLbG.js","/assets/Kitchen-uMSRJE9j.js","/assets/KpiBits-DFyN8S0N.js","/assets/KpiDeltaCard-xRZZayqK.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-dS9J6cdl.js","/assets/LeaderAppeal-DiAHgqDH.js","/assets/LeaderDailyTasks-B9Y_eyZI.js","/assets/LeaderDayReport-DB2AI-Ly.js","/assets/LeaderNotCounting-BGxIK4oE.js","/assets/LeaderTasksAdmin-BaGXY5dq.js","/assets/LeaderUnitReport-DXtk4lZH.js","/assets/Leaderboard--tMSKsBR.js","/assets/Leaders-CpemOavA.js","/assets/LeadersKpi-CqvleSNT.js","/assets/Lightbox-DNYnQheR.js","/assets/LiveOverview-2B5hywgj.js","/assets/Login-CZhThw_U.js","/assets/Logs-DxmGN-b4.js","/assets/LostWorkers-BJyS__Gk.js","/assets/NotFound-eadbF7t4.js","/assets/Notifications-C0h3Co8l.js","/assets/NotionTasks-DXQdC7GW.js","/assets/NotionTrackerSettings-s7VCn3gf.js","/assets/Ontime-Bayyap6b.js","/assets/OrgChart-qJycbRI0.js","/assets/Ovens-B0lJTGGl.js","/assets/OvensSettings-DRjaKCMd.js","/assets/Overview-DgPIKEpQ.js","/assets/OwnerChip-hZcqLtVn.js","/assets/Pagination-mjDV8Y0y.js","/assets/People-wMUCtCm2.js","/assets/PerenaladkaFactTable-BdCasLqD.js","/assets/Permissions-Ct1xASj9.js","/assets/PersonCard-CzwZ5kkO.js","/assets/PlanFulfillment-BhV3YHoL.js","/assets/Production-BFyM9ANQ.js","/assets/ProductionUpload-BrRKQfE4.js","/assets/Profile-BvxWAT4F.js","/assets/ProfileAvatar-DX6Nsl9D.js","/assets/ProfilesManagement-BCNU-Qu9.js","/assets/ProofCamera-c5RaYDbY.js","/assets/ProofPhoto-C3PgmEwq.js","/assets/Quality-vvvaiV4-.js","/assets/RawRows-BEjoUSs7.js","/assets/Reports-B7GLD0NG.js","/assets/RequestStateChip-toKyt4fX.js","/assets/RichTextEditor-CuzLHtBp.js","/assets/SaveState-Cb1K10WV.js","/assets/SdPanelSettings-XTWGOmNM.js","/assets/SearchInput-D8-xgDvV.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-D4MycHUJ.js","/assets/ShiftDaily-CkLXrEAa.js","/assets/ShiftTimes-seuyWzV7.js","/assets/SkuHistory-DxhClFeB.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-DlgxGX0e.js","/assets/StaffListAtCheck-DM5imPBF.js","/assets/StatusBadge-B73Mb5D0.js","/assets/StatusBandsModal-DIOvB1UR.js","/assets/TargetGoal-CP5qcAS-.js","/assets/Targets-Bs4K4gM9.js","/assets/TaskFormModal-BYzVz61c.js","/assets/TaskerSettings-C1aIvgF2.js","/assets/Tasks-DYdA83ns.js","/assets/TgProfile-CnVXeD7r.js","/assets/TimeWheelPicker-p4PvXx2Q.js","/assets/Tooltip-ckvjLLTV.js","/assets/TranslationsEditor-eILCRTmB.js","/assets/TrelloAnalytics-Dgs3xbIn.js","/assets/TrelloSettings-CXmVXRbh.js","/assets/TrendChart-3an9hFKW.js","/assets/TripleSpeedometer-D0F3NH2X.js","/assets/Trudoyomkost-BMzE8HFj.js","/assets/UploadDropzone-awF6WfhK.js","/assets/UsersActivity-Boc7F3yJ.js","/assets/UsersManagement-B3PC_5Vi.js","/assets/VerifixPage-CCrIUega.js","/assets/VerifixParity-ClFBjCkb.js","/assets/VfxApiMap-C7YCFUjl.js","/assets/VfxDictionaries-BMzVcDxr.js","/assets/VfxEmployees-ByKIiKpY.js","/assets/VfxHrMoves-Chy1GJZq.js","/assets/VfxJobs-CenC96KZ.js","/assets/VfxPhoto-Bi31lkkc.js","/assets/VfxShifts-oB8tgLCY.js","/assets/VfxState-bxe3mUUg.js","/assets/VfxTimebooks-BNIKbcZs.js","/assets/VfxTimesheet-DExgqdgi.js","/assets/WatchProgress-eaAcMTdO.js","/assets/WebLogin-CiHeMp7B.js","/assets/WorkersAttendance-PT9jt9xm.js","/assets/WorkersComposition-RZi_tSpm.js","/assets/WorkersMovements-DobwAnvF.js","/assets/WorkersPage-C6IdP7jS.js","/assets/Zagruzka-CO5jboyW.js","/assets/ZagruzkaCell-C-orsONU.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CyfXgMUU.js","/assets/api-D_IoyhCc.js","/assets/appealTask-DAtIEw7k.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-1MuVeXoU.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DweYmLNZ.js","/assets/broadcastTree-CdYTZBVU.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CYdnztzs.js","/assets/categories-BlkX7nEo.js","/assets/cellMoveRefusal-8oKavzi7.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bnuba5fd.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-wImWl2uj.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-DmtGk6yt.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BqKBrTRM.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DEXwbGtN.css","/assets/index-rxuwzRNO.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D2Cg_kkx.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-oXCLHka-.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DMspmSra.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-jlbflQId.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-DN2OZA3K.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Bpc5K8Fz.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DMn7bjgp.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CV2pcZC6.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D3J9sbiQ.js","/assets/useMutation-BnuDkKGV.js","/assets/useOpenParam-QhFR32qT.js","/assets/useStatusBands-DqopxvgC.js","/assets/useUrlScope-B2Bjz46g.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-DafjzA0B.js","/assets/uz_cyrl-uqCfLoZc.js","/assets/vfx-DbhYk97o.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-Bue1DGX5.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
