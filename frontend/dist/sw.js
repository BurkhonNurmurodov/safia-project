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

const BUILD = "2026-11-29T09:13:49.837Z";
const PRECACHE = ["/","/assets/AdminPage-BYaX7X_J.js","/assets/AdminTabs-9W0ZqTHF.js","/assets/AiKeys-safYzJg1.js","/assets/AnalysisBoard-BMjRaorU.js","/assets/ApiAccess-DukIR4-M.js","/assets/AppLauncher-Ce1USEjQ.js","/assets/Arc-CiO3wXKn.js","/assets/Assessment-D91FsonQ.js","/assets/AssessmentGrade-ZCx-2Lxl.js","/assets/AssessmentList-C7RZ3_wH.js","/assets/Assistant-D1NIODnY.js","/assets/AttendanceCleanup-Cnkj191_.js","/assets/AttendanceUpload-DGkszgN5.js","/assets/AuditTable-C5OIRowd.js","/assets/Audits-Bcb0RNLu.js","/assets/BolimsModal-eSsxupXI.js","/assets/BrigadirProfile-2joTAOuy.js","/assets/BrigadirsKpi-BuS1gMn6.js","/assets/Broadcast-2_yFm3Ve.js","/assets/BroadcastReceivers-Led-gP5q.js","/assets/BroadcastRecord-B058ECeW.js","/assets/CatLockNotice-DzYtZwLp.js","/assets/CategoryLegendModal-Ku14nCmm.js","/assets/CellConcerns-B08ZbDCE.js","/assets/CellDetails-Bm6cdJPi.js","/assets/CellFormModal-CkOU6r_G.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-BLoINkvQ.js","/assets/Cells-D-KBC8-5.js","/assets/ColumnFilter-_hKrzoAF.js","/assets/ColumnsPicker-CHemT7E4.js","/assets/CommentsModal-CjyTth5Y.js","/assets/ComparisonTable-DpI0ia5I.js","/assets/Concerns-BnBDn_xo.js","/assets/ConcernsPieces-d9_Tnw24.js","/assets/ContainerBolims-CLApnmj5.js","/assets/ContainerFlow-Ch9NjSyV.js","/assets/ContainerTotalsCard-nQe22KuK.js","/assets/Containers-gBkULjk7.js","/assets/CountStepper-fLchxMB_.js","/assets/Daily-B3nN4_8F.js","/assets/DataSources-BovPfGus.js","/assets/DataTable-yfCg4d8c.js","/assets/DateRangePicker-BMx8L4eI.js","/assets/DayReportView-Cg41BtIM.js","/assets/DayStepper-8o3wnyHf.js","/assets/DayStrip-GiuUmdom.js","/assets/DbBackup-B1G7p6SH.js","/assets/DifferenceBreakdown-Dag8OID0.js","/assets/DocAudit-BWZ-sKwM.js","/assets/DoneNoteModal-DRoOKf8A.js","/assets/Downtime-BbqHNw58.js","/assets/Education-C7_1ktSp.js","/assets/EducationLesson-CpxT8Len.js","/assets/EmptyState-B6xERInd.js","/assets/Equipment-DSrDUj1z.js","/assets/Exam-D1qDzHym.js","/assets/ExamAdmin-CD9j_bfF.js","/assets/Factories-AhDHuX-G.js","/assets/FactorySelect-vdBStTM0.js","/assets/Gamification-CMCQErRM.js","/assets/GroupBadge-CNZICspv.js","/assets/HeatmapChart-CUfUS7Xw.js","/assets/HourlyContainers-Dlo3bYTv.js","/assets/IdleCell-CMwgKyRA.js","/assets/IdleOwners-C4P5v4QM.js","/assets/IdleSolutions-Bc28r73I.js","/assets/KPICard-rsSREUD3.js","/assets/Kaizen-C6AGWIdR.js","/assets/Kelish-CtEbYypr.js","/assets/Kitchen-CzrgAEpu.js","/assets/KpiBits-GUZm4L0m.js","/assets/KpiDeltaCard-CbM4hEoS.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-Z54dAHeo.js","/assets/LeaderAppeal-BEMF4391.js","/assets/LeaderDailyTasks-BZqVXin2.js","/assets/LeaderDayReport-Cj99Ru-G.js","/assets/LeaderNotCounting-DKy_mqu3.js","/assets/LeaderTasksAdmin-CqeJGQ-9.js","/assets/LeaderUnitReport-BNfe02iG.js","/assets/Leaderboard-B5Yg6kpC.js","/assets/Leaders-BVaTzNmn.js","/assets/LeadersKpi-zIsD_SXc.js","/assets/Lightbox-DA58nG7M.js","/assets/LiveOverview-Dp7gmu5Z.js","/assets/Login-CbXyRzc-.js","/assets/Logs-D-3F_weU.js","/assets/LostWorkers-DNalG9MA.js","/assets/NotFound-lVWedEED.js","/assets/Notifications-D1raiLfi.js","/assets/NotionTasks-w63TitnD.js","/assets/NotionTrackerSettings-ClWOqBsm.js","/assets/Ontime-B6Tjkprb.js","/assets/OrgChart-ZCE60ZnN.js","/assets/Ovens-DoCHliJS.js","/assets/OvensSettings-_FHyvYH8.js","/assets/Overview-CGwQtpht.js","/assets/OwnerChip-DtuzrgWB.js","/assets/Pagination-3GeLGKlb.js","/assets/People-DbdcIvXs.js","/assets/PerenaladkaFactTable-B8uNnSM6.js","/assets/Permissions-B-RKFkXe.js","/assets/PersonCard-ClLzh--9.js","/assets/PlanFulfillment-BOaW_7yP.js","/assets/Production-dU4TLPeU.js","/assets/ProductionUpload-DzG3K-Ip.js","/assets/Profile-DLXwt6tL.js","/assets/ProfileAvatar-EvD4sopL.js","/assets/ProfilesManagement-DLErP7mG.js","/assets/ProofCamera-BcP2H6GE.js","/assets/ProofPhoto-tFuovX6w.js","/assets/Quality-DSbRK7ip.js","/assets/RawRows-B4i1Rxdk.js","/assets/Reports-B5MbxVL8.js","/assets/RequestStateChip-B-scMTCv.js","/assets/RichTextEditor-HlQs7LQr.js","/assets/SaveState-Bx9PKxfl.js","/assets/SdPanelSettings-CIXVqN5v.js","/assets/SearchInput-DMu_glg1.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-KlaKE2L2.js","/assets/ShiftDaily-DzudPguh.js","/assets/ShiftTimes-PiTOLfs7.js","/assets/SkuHistory-Dz1RtaTk.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-BHCcPXzX.js","/assets/StaffListAtCheck-CzRKlavV.js","/assets/StatusBadge-BWDbmfW9.js","/assets/StatusBandsModal-DBcRc5Ld.js","/assets/TargetGoal-QeyK5Gbp.js","/assets/Targets-J48YpRg7.js","/assets/TaskerSettings-C4pX-7ae.js","/assets/Tasks-BPhFGKT-.js","/assets/TgProfile-DKWs0AJw.js","/assets/TimeWheelPicker-o-2FkS2g.js","/assets/Tooltip-nwLepjc5.js","/assets/TranslationsEditor-DiGaAYPM.js","/assets/TrelloAnalytics-8S5lf5oF.js","/assets/TrelloSettings-D6WVAQZU.js","/assets/TrendChart-BMzHOvVg.js","/assets/TripleSpeedometer-CFq_uLkG.js","/assets/Trudoyomkost-CE0_GjFM.js","/assets/UploadDropzone-0Tu9mluU.js","/assets/UsersActivity-oqAMsbvD.js","/assets/UsersManagement-BNqNQ6Lw.js","/assets/VerifixPage-kE5zwBGk.js","/assets/VerifixParity-CtHJy9tZ.js","/assets/VfxApiMap-3PqLPJwE.js","/assets/VfxDictionaries-2BykZnUs.js","/assets/VfxEmployees-X5YrnwMG.js","/assets/VfxHrMoves-DLXMFptO.js","/assets/VfxJobs-umngFCSR.js","/assets/VfxPhoto-Cs7s7Fo0.js","/assets/VfxShifts-BuGE8Zj6.js","/assets/VfxState-C_8BNLXp.js","/assets/VfxTimebooks-CiD009fz.js","/assets/VfxTimesheet-zlZeiiC1.js","/assets/WatchProgress-klqCFtvz.js","/assets/WebLogin-Df7wRe6k.js","/assets/WorkersAttendance-vvBG6ZrR.js","/assets/WorkersComposition-Bls345zK.js","/assets/WorkersMovements-BUuq2odl.js","/assets/WorkersPage-C4_4k5oR.js","/assets/Zagruzka-q8tKkJV2.js","/assets/ZagruzkaCell-CSgEzrM-.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-MucD-0P0.js","/assets/api-D_IoyhCc.js","/assets/appealTask-BDBXjfuA.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-rQY6evbt.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-y5Y92sZZ.js","/assets/broadcastTree-DycALbsH.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DpFwdgXq.js","/assets/categories-BDjswNTB.js","/assets/cellMoveRefusal-BMj2f2ll.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Jch24xYv.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BFgJCAz1.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-DjvqYKva.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-RRhuWEwt.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-B28B1UFN.css","/assets/index-C9tciGU2.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CgrMiMec.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DC8wP3AB.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-B2CqIya8.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-C9Q7_m9V.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-DrtWC6WE.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-WOgz2xms.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-zeqVJmwE.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BlDL62Qz.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Cft-fcbm.js","/assets/useMutation-DYmTShm9.js","/assets/useOpenParam-BBGESErL.js","/assets/useStatusBands-D7OyfqNz.js","/assets/useUrlScope-DC5_WT3e.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-DyV4UOGn.js","/assets/uz_cyrl-D0ogEw-7.js","/assets/vfx-BKCxH9zR.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-T2ovwpMX.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
