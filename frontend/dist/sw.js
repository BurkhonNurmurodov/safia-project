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

const BUILD = "2026-11-30T11:56:49.693Z";
const PRECACHE = ["/","/assets/AdminPage-B_y2zQ1w.js","/assets/AdminTabs-DqFa4F-4.js","/assets/AiKeys-Dy3tlf2d.js","/assets/AnalysisBoard-DLgdBzb3.js","/assets/ApiAccess-BRhcM1Tw.js","/assets/AppLauncher-CFvFdLOR.js","/assets/Arc-BW4ShHX0.js","/assets/Assessment-CgiOPw6A.js","/assets/AssessmentGrade-L8JGa6zv.js","/assets/AssessmentList-C4jnVK0C.js","/assets/Assistant-sJVLe5CH.js","/assets/AttendanceCleanup-CuKf7oEV.js","/assets/AttendanceUpload-mWL-LXko.js","/assets/AuditTable-CV_KVZtd.js","/assets/Audits-BTwbtZQH.js","/assets/BolimsModal-Do1Cbffp.js","/assets/BrigadirProfile-C-E7XKsr.js","/assets/BrigadirsKpi-BG-EkPhs.js","/assets/Broadcast-DztC2HQr.js","/assets/BroadcastReceivers-DqyKcyby.js","/assets/BroadcastRecord-AWHR8vLC.js","/assets/CatLockNotice-Bcxj8MG5.js","/assets/CategoryLegendModal-CIF2SCTi.js","/assets/CellConcerns-BPNJLlq4.js","/assets/CellDetails-CQei-awi.js","/assets/CellFormModal-C1PJVjS1.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-yBN4mBE-.js","/assets/Cells-xToK-ifo.js","/assets/ColumnFilter-B3fVfphk.js","/assets/ColumnsPicker-BIlMggzc.js","/assets/CommentsModal-DxXvWAIm.js","/assets/ComparisonTable-DuTYOQrE.js","/assets/Concerns-barLfuhb.js","/assets/ConcernsPieces-oUXhpM_S.js","/assets/ContainerBolims-Cl-aApiK.js","/assets/ContainerFlow-DpBuvdcF.js","/assets/ContainerTotalsCard-AsoQp1td.js","/assets/Containers-zrvUFBXO.js","/assets/CountStepper-Dn_C1G-h.js","/assets/Daily-q8DxjLwE.js","/assets/DataSources-F1ohaJPQ.js","/assets/DataTable-OQZAYMUt.js","/assets/DateRangePicker-BGibBDPg.js","/assets/DayReportView-IswXyBF7.js","/assets/DayStepper-YyKhyBsc.js","/assets/DayStrip-BPTZGRmg.js","/assets/DbBackup-eIljh8D4.js","/assets/Defects-Dy1uJ3CB.js","/assets/DemoWorld-CpspAPvr.js","/assets/DifferenceBreakdown-veAtHQ2v.js","/assets/DocAudit-BkoGgn6A.js","/assets/DoneNoteModal-CdVpDYjg.js","/assets/Downtime-Dq5GIsUE.js","/assets/Education-CR9QkSGz.js","/assets/EducationLesson-DPyjD1dE.js","/assets/EmptyState-CWPMTVtF.js","/assets/Equipment-B7riSnzh.js","/assets/Exam-Dpni2mFi.js","/assets/ExamAdmin-C8MFUFGZ.js","/assets/Factories-D5hYBBFY.js","/assets/FactorySelect-CQ4XEObG.js","/assets/Gamification-UTcLtaON.js","/assets/GroupBadge-DOEiecPF.js","/assets/HeatmapChart-DYc1ue76.js","/assets/HourlyContainers-vW5uVtvg.js","/assets/IdleCell-C6hQ7naW.js","/assets/IdleOwners-Dx1JdkVd.js","/assets/IdleSolutions-DjRhhMfI.js","/assets/KPICard-BqG0_Qk9.js","/assets/Kaizen-B6xfU9sO.js","/assets/Kelish-vCeUsZaW.js","/assets/Kitchen-BjkZC6q1.js","/assets/KpiBits-0_S9BTys.js","/assets/KpiDeltaCard-DpzIL0jB.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-DuALKnWY.js","/assets/LeaderAppeal-DKM7wtfF.js","/assets/LeaderDailyTasks-BD8lQKhc.js","/assets/LeaderDayReport-eiHl8mjd.js","/assets/LeaderNotCounting-Br82Zj2c.js","/assets/LeaderTasksAdmin-DdmZkzpZ.js","/assets/LeaderUnitReport-DPiZxQq7.js","/assets/Leaderboard-DrjooJD8.js","/assets/Leaders-CarEYkgF.js","/assets/LeadersKpi-BR39gbZL.js","/assets/Lightbox-CLpFPKUF.js","/assets/LiveOverview-HSHUOkW7.js","/assets/Login-BByVEXI7.js","/assets/Logs-DTztlE4b.js","/assets/LostWorkers-D5iQIYJ2.js","/assets/NotFound-BEp6RXe1.js","/assets/Notifications-B9kfz-J7.js","/assets/NotionTasks-BbY_OZil.js","/assets/NotionTrackerSettings-Br7Vev2O.js","/assets/Ontime-BXGfGdhk.js","/assets/OrgChart-DSWu0dlc.js","/assets/Ovens-B1skKcXZ.js","/assets/OvensSettings-1JeeJCUu.js","/assets/Overview-Dnvkjyyb.js","/assets/OwnerChip-Cg3rPBOt.js","/assets/Pagination-DQS0H74s.js","/assets/People-BzE5XcvE.js","/assets/PerenaladkaFactTable-BFVpUm2W.js","/assets/Permissions-CBapOBdm.js","/assets/PersonCard-BefbOZat.js","/assets/PlanFulfillment-CsCPvwd-.js","/assets/Production-CIPQos65.js","/assets/ProductionUpload-Bp07DZYp.js","/assets/Profile-BZrAXkbh.js","/assets/ProfileAvatar-D-0b5vMX.js","/assets/ProfilesManagement-a0wBzMps.js","/assets/ProofCamera-DrAHPMKN.js","/assets/ProofPhoto-BUb2FWal.js","/assets/QtyCell-ByiiB_XZ.js","/assets/Quality-DmERyilB.js","/assets/RawRows-Cp8m_blz.js","/assets/Reports-Cuujjsfl.js","/assets/RequestStateChip-DA91LqMe.js","/assets/RichTextEditor-CKZ9Hhvs.js","/assets/SaveState-CTJ756SX.js","/assets/SdPanelSettings-C7Yr_xfU.js","/assets/SearchInput-BvuCXOXL.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-1dUAKf1n.js","/assets/ShiftDaily-cHEzsWSd.js","/assets/ShiftTimes-C2JvC4mF.js","/assets/SkuHistory-Do8G5LIo.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-Bd3-WYL0.js","/assets/StaffListAtCheck-0zlw7sB7.js","/assets/StatusBadge-Br2rdf-2.js","/assets/StatusBandsModal-CeoAnxPq.js","/assets/TargetGoal-Bf6RxzMk.js","/assets/Targets-CXysShlN.js","/assets/TaskerSettings-CBuozpCf.js","/assets/Tasks-kQdliDjP.js","/assets/TgProfile-CVoyXg77.js","/assets/TimeWheelPicker-oN-OmkpN.js","/assets/Tooltip-CZOsMejP.js","/assets/TranslationsEditor-CtOIqu3-.js","/assets/TrelloAnalytics-DbxOluBF.js","/assets/TrelloSettings-CYbaKwcL.js","/assets/TrendChart-Mv6D2ZT1.js","/assets/TripleSpeedometer-BmRgXqJh.js","/assets/Trudoyomkost-CkAjUAdl.js","/assets/UploadDropzone-DBPZlhYs.js","/assets/UsersActivity-D15xlbb0.js","/assets/UsersManagement-BPUzLvif.js","/assets/VerifixPage-BW6U8eRO.js","/assets/VerifixParity-CXDe-1fG.js","/assets/VfxApiMap-BC8MhVhi.js","/assets/VfxDictionaries-B_6pasWW.js","/assets/VfxEmployees-KTdspNsf.js","/assets/VfxHrMoves-Bk8yJMlB.js","/assets/VfxJobs-C9LU_YRD.js","/assets/VfxPhoto-f1mgoJWi.js","/assets/VfxShifts-CctnHCEk.js","/assets/VfxState-CmTlrT13.js","/assets/VfxTimebooks-p1r-4gKQ.js","/assets/VfxTimesheet-D-8KDNSo.js","/assets/WatchProgress-D4wObYqn.js","/assets/WebLogin-Bh9Z1NdC.js","/assets/WorkersAttendance-DAhBES8r.js","/assets/WorkersComposition-Clep9To3.js","/assets/WorkersMovements-DN3VmI-B.js","/assets/WorkersPage-BUC7San6.js","/assets/Zagruzka-Cua88Cp7.js","/assets/ZagruzkaCell-Q-8uGotg.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DkuPVSxI.js","/assets/api-D_IoyhCc.js","/assets/appealTask-DKsx1_uQ.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DZrEPYrf.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DMoeYvqW.js","/assets/broadcastTree-bjV-bQRv.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BYEBC9jW.js","/assets/categories-zAG_vyoC.js","/assets/cellMoveRefusal-BuZsU1_i.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CNtzNjwj.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTMW9IYQ.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-BfPqkEiz.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-B_A7iZm_.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BDcEZa5C.css","/assets/index-FUWQZ62s.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DeRXqXA1.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-D2s8WfPY.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Dai7J4Cp.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-EBUak-oW.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-Ct9XyPLH.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BAdAdlOs.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-WUuGOOlS.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CV-2Rf92.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BCmmKveq.js","/assets/useMutation-B11IEsZx.js","/assets/useOpenParam-PpJywRjk.js","/assets/useStatusBands-WO93827g.js","/assets/useUrlScope-CUpkjah2.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BCqV_cHd.js","/assets/uz_cyrl-D_oqxUE_.js","/assets/vfx-CTYdwi09.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-BnMfTa5D.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
