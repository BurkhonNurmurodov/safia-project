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

const BUILD = "2026-11-30T05:08:52.783Z";
const PRECACHE = ["/","/assets/AdminPage-DzdyPKha.js","/assets/AdminTabs-CY2Wsn3i.js","/assets/AiKeys-RsemF17H.js","/assets/AnalysisBoard-BcZ-I-IL.js","/assets/ApiAccess-BSBcp-fh.js","/assets/AppLauncher-Cbdji0Uk.js","/assets/Arc-M3fWb9mQ.js","/assets/Assessment-BgBGui98.js","/assets/AssessmentGrade-p2X1WRNG.js","/assets/AssessmentList-C6Jt7e3j.js","/assets/Assistant-De5V6pgd.js","/assets/AttendanceCleanup-D7GXPdxO.js","/assets/AttendanceUpload-C0sygaIG.js","/assets/AuditTable-wv9DOzBm.js","/assets/Audits-GYwAox6L.js","/assets/BolimsModal-BAuFfnLP.js","/assets/BrigadirProfile-97yMeNLq.js","/assets/BrigadirsKpi-B1UC4SpV.js","/assets/Broadcast-BQt9J-Y_.js","/assets/BroadcastReceivers-C6RWhXlI.js","/assets/BroadcastRecord-edT8GHXG.js","/assets/CatLockNotice-CyO1Cikm.js","/assets/CategoryLegendModal-BWXWq9JZ.js","/assets/CellConcerns-C2UwABXA.js","/assets/CellDetails-BIUD6lfQ.js","/assets/CellFormModal-3QMOryQL.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-DRdOqto8.js","/assets/Cells-DZCOJ4ql.js","/assets/ColumnFilter-D9Pww1ZH.js","/assets/ColumnsPicker-BKaBCzpU.js","/assets/CommentsModal-P9pgrZDL.js","/assets/ComparisonTable-BcYrJ590.js","/assets/Concerns-BEVDy0zs.js","/assets/ConcernsPieces-DoIdKBuV.js","/assets/ContainerBolims-qLIqm528.js","/assets/ContainerFlow-C06CgIM9.js","/assets/ContainerTotalsCard-LWbbKXB2.js","/assets/Containers-4lptmBiA.js","/assets/CountStepper-KSiX6n1H.js","/assets/Daily-Dw2lHs_1.js","/assets/DataSources-l8WIfFOr.js","/assets/DataTable-DRJVj2L-.js","/assets/DateRangePicker-h0GHO0l5.js","/assets/DayReportView-Bu1A9R79.js","/assets/DayStepper-CkCbQrSA.js","/assets/DayStrip-CcvvJp2q.js","/assets/DbBackup-BasT0_Gb.js","/assets/DifferenceBreakdown-CHCJSgiZ.js","/assets/DocAudit-CTLhjGAh.js","/assets/DoneNoteModal-CcV0SQYd.js","/assets/Downtime-DaWW-v_A.js","/assets/Education-BRs5ixjf.js","/assets/EducationLesson-CTnQbpwB.js","/assets/EmptyState-B9AkEFK1.js","/assets/Equipment-BI9zhZhk.js","/assets/Exam-BOy1LFL5.js","/assets/ExamAdmin-CPA1Wp6d.js","/assets/Factories-CKoTLsiY.js","/assets/FactorySelect-cFJFScNY.js","/assets/Gamification-CghDGjY1.js","/assets/GroupBadge-BSZpZh39.js","/assets/HeatmapChart-BAdjcsi5.js","/assets/HourlyContainers-BmZRrzFu.js","/assets/IdleCell-CgIJgdXW.js","/assets/IdleOwners-BP5IAhqg.js","/assets/IdleSolutions-BJYs3yNJ.js","/assets/KPICard-KHfvtytk.js","/assets/Kaizen-B4RCjOyQ.js","/assets/Kelish-Phc5anHd.js","/assets/Kitchen-DWXbp1mK.js","/assets/KpiBits-BaSZ6tNr.js","/assets/KpiDeltaCard-DQGhG5xI.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-CBgFTN4x.js","/assets/LeaderAppeal-Bj-vMh15.js","/assets/LeaderDailyTasks-Btg3J8Pl.js","/assets/LeaderDayReport-CWb5875L.js","/assets/LeaderNotCounting-CpUYarlA.js","/assets/LeaderTasksAdmin-Cc1SEwXp.js","/assets/LeaderUnitReport-VUIuTTz1.js","/assets/Leaderboard-CLZqHPtw.js","/assets/Leaders-CK1qyk_w.js","/assets/LeadersKpi-Coq-Cc09.js","/assets/Lightbox-EnBZYw7e.js","/assets/LiveOverview-UxbDjKSr.js","/assets/Login-ClEUyUKl.js","/assets/Logs-BiFiHRre.js","/assets/LostWorkers-gvWSSTPb.js","/assets/NotFound-gIsCSvtg.js","/assets/Notifications-DltMQKWm.js","/assets/NotionTasks-a2KmAyPy.js","/assets/NotionTrackerSettings-tDxs4lGE.js","/assets/Ontime-DaKmaupy.js","/assets/OrgChart-DVJ938MJ.js","/assets/Ovens-BEjxJflL.js","/assets/OvensSettings-CKOsLlPv.js","/assets/Overview-OZHqbl9G.js","/assets/OwnerChip-76tfgJHG.js","/assets/Pagination-B-B5x6zK.js","/assets/People-D5V9tdwO.js","/assets/PerenaladkaFactTable-BsD-4qlL.js","/assets/Permissions-Vgnz4Qv6.js","/assets/PersonCard-UHZ2AVRs.js","/assets/PlanFulfillment-DTSa6Ayg.js","/assets/Production-CIpAJsL7.js","/assets/ProductionUpload-BkG38S_3.js","/assets/Profile-DFIyLE5W.js","/assets/ProfileAvatar-DNPFfYID.js","/assets/ProfilesManagement-gypeIyGn.js","/assets/ProofCamera-BzvdhIzD.js","/assets/ProofPhoto-oJeDOep9.js","/assets/Quality-Cx5_uiKF.js","/assets/RawRows-1EdHeupo.js","/assets/Reports-CgyPVs3R.js","/assets/RequestStateChip-DcLyWpQW.js","/assets/RichTextEditor-lcEtNXEu.js","/assets/SaveState-xhuN92nw.js","/assets/SdPanelSettings-BnJjRp18.js","/assets/SearchInput-Bs7TiB1r.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-KLScFYwb.js","/assets/ShiftDaily-BVK4QQNH.js","/assets/ShiftTimes-DV7kKF6R.js","/assets/SkuHistory-CHqgyjeU.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-BEZbA2jf.js","/assets/StaffListAtCheck-DujJ3ohQ.js","/assets/StatusBadge-CLc_jAf_.js","/assets/StatusBandsModal-C6FViDjQ.js","/assets/TargetGoal-t_b4Sd3a.js","/assets/Targets-CDIFcyyq.js","/assets/TaskerSettings-DMLd5dZz.js","/assets/Tasks-5czOYdMg.js","/assets/TgProfile-BA3d-bVA.js","/assets/TimeWheelPicker-BGnEJnBi.js","/assets/Tooltip-BAme5VyD.js","/assets/TranslationsEditor-BQyb8Xkm.js","/assets/TrelloAnalytics-BN8DSmtM.js","/assets/TrelloSettings-CfNoEjvd.js","/assets/TrendChart-BIHZdZdO.js","/assets/TripleSpeedometer-BjBRnVAP.js","/assets/Trudoyomkost-CjVi88BE.js","/assets/UploadDropzone-CfRdZkxU.js","/assets/UsersActivity-Bye5zqSa.js","/assets/UsersManagement-BJgzWpLR.js","/assets/VerifixPage-Cg4TVWSy.js","/assets/VerifixParity-Sc8Be_KN.js","/assets/VfxApiMap-BLPq5vzA.js","/assets/VfxDictionaries-Cx26II0c.js","/assets/VfxEmployees-CKGZl5T7.js","/assets/VfxHrMoves-og_i_dfk.js","/assets/VfxJobs-DeRtYrXZ.js","/assets/VfxPhoto-CsKWiDqE.js","/assets/VfxShifts-B69qqMV8.js","/assets/VfxState-DOeKsnUv.js","/assets/VfxTimebooks-B1KXqnk9.js","/assets/VfxTimesheet-1IK-anDT.js","/assets/WatchProgress-BehINmk8.js","/assets/WebLogin-BZc_7S8u.js","/assets/WorkersAttendance-Dx8ljR9J.js","/assets/WorkersComposition-BkZRGXDF.js","/assets/WorkersMovements-BET6YaUB.js","/assets/WorkersPage-C27Gdu96.js","/assets/Zagruzka-Y8BS87zr.js","/assets/ZagruzkaCell-MUP8YeLb.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-D4KEM1GV.js","/assets/api-D_IoyhCc.js","/assets/appealTask-Dp-dfZwA.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CbBh5XjN.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-SqMsXTnZ.js","/assets/broadcastTree-COcCvh-8.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-93hI1u5n.js","/assets/categories-Dt8jodyN.js","/assets/cellMoveRefusal-CmwpQCAV.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bq-KJkic.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BYdUxdwY.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-DoQV3Z-j.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-B1Mels4r.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BljQMTnG.css","/assets/index-OsJLUPsi.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CJhMikpd.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-8VaPiLCJ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CT9bPwOI.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-C3T6CvXp.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-6YXt-JnJ.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BDZAvVAU.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BrcS1_jQ.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-B7qo5Us3.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-pCDmh8sZ.js","/assets/useMutation-Dm-tCe-n.js","/assets/useOpenParam-CdhGrxYU.js","/assets/useStatusBands-8CFzA2yj.js","/assets/useUrlScope-2BhD0k3b.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-CEmtEvHc.js","/assets/uz_cyrl-hR-B8nzH.js","/assets/vfx-Ctf9TJyO.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-4pnxMwxZ.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
