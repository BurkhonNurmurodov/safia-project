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

const BUILD = "2026-11-28T12:32:43.748Z";
const PRECACHE = ["/","/assets/AdminPage-DPCKIsfD.js","/assets/AdminTabs-CDsnzKpc.js","/assets/AiKeys-DF10jMOJ.js","/assets/AnalysisBoard-BxRYDSFH.js","/assets/ApiAccess-De_eyVis.js","/assets/AppLauncher-CzqFiBOu.js","/assets/Arc-CVTrFW0U.js","/assets/Assessment-CL5VYURG.js","/assets/AssessmentGrade-OMjnCThk.js","/assets/AssessmentList-ucPKrZ68.js","/assets/Assistant-BNBz9-Qb.js","/assets/AttendanceCleanup-BymtiN9-.js","/assets/AttendanceUpload-lVbBBwdh.js","/assets/AuditTable-CS0nA1sc.js","/assets/Audits-By_E8wuc.js","/assets/BolimsModal-DuuDDLHw.js","/assets/BrigadirProfile-_M7ZnkyD.js","/assets/BrigadirsKpi-B8I3ySqM.js","/assets/Broadcast-FP7s1Uoh.js","/assets/BroadcastReceivers-Cia0gHew.js","/assets/BroadcastRecord-DOTBnt-6.js","/assets/CatLockNotice-D9BlDX__.js","/assets/CategoryLegendModal-CT5TlO5-.js","/assets/CellConcerns-CUS3PQ3n.js","/assets/CellDetails-DJsuM-W6.js","/assets/CellFormModal-X5emJcs_.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-CkHAIQW1.js","/assets/Cells-C5xcs1Ka.js","/assets/ColumnFilter-BiNKeJ4Z.js","/assets/ColumnsPicker-B0ZXJBQJ.js","/assets/CommentsModal-BiyIFiWo.js","/assets/ComparisonTable-DQjCtU1p.js","/assets/Concerns-NANo5T1B.js","/assets/ConcernsPieces-qdrYr1Bl.js","/assets/ContainerBolims-CE8NhzT4.js","/assets/ContainerFlow-B3KEfm_K.js","/assets/ContainerTotalsCard-Ced_Jf9P.js","/assets/Containers-BUCjNkpS.js","/assets/CountStepper-zDWxuY-j.js","/assets/Daily-BUE1Wflu.js","/assets/DataSources-C13G1m_p.js","/assets/DataTable-Dyw5oycI.js","/assets/DateRangePicker-vkwT9yay.js","/assets/DayReportView-CA889I3j.js","/assets/DayStepper-CjUaDAYk.js","/assets/DayStrip-BwEJaZSP.js","/assets/DbBackup-DRSqkbBf.js","/assets/DifferenceBreakdown-BRf7CQOY.js","/assets/DocAudit-CgEVxCZy.js","/assets/DoneNoteModal-Crk8H3rz.js","/assets/Downtime-DghBnprB.js","/assets/Education-B2zV0FiC.js","/assets/EducationLesson-DMWkn80B.js","/assets/EmptyState-CWgzE72P.js","/assets/Equipment-WD8TMJ9J.js","/assets/Exam-Bk6EVB-t.js","/assets/ExamAdmin-JM3b5qWg.js","/assets/Factories-DE6lfc2K.js","/assets/FactorySelect-BJEqar9g.js","/assets/Gamification-BRR_zS7U.js","/assets/GroupBadge-B698_aun.js","/assets/HeatmapChart--djvt__p.js","/assets/HourlyContainers-CsJh099w.js","/assets/IdleCell-Cyzk4Zem.js","/assets/IdleOwners-vE0uD57h.js","/assets/IdleSolutions-BXyPu17e.js","/assets/KPICard-Bv6a92J2.js","/assets/Kaizen-DgR1gUoP.js","/assets/Kelish-DppRUsu_.js","/assets/Kitchen-DAYfyRK1.js","/assets/KpiBits-C-LxIyRQ.js","/assets/KpiDeltaCard-eHEZOiTR.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-B6k6OYR7.js","/assets/LeaderAppeal-bNCuBd0a.js","/assets/LeaderDailyTasks-CyW0eABr.js","/assets/LeaderDayReport-nXHOkTM4.js","/assets/LeaderNotCounting-CPzu9_L6.js","/assets/LeaderTasksAdmin-BaTsRTMX.js","/assets/LeaderUnitReport-D0Q-Mb2L.js","/assets/Leaderboard-7fneC-BI.js","/assets/Leaders-CxDf8yL0.js","/assets/LeadersKpi-Dwea8Btu.js","/assets/Lightbox-CFV5oGRY.js","/assets/LiveOverview-BvPq_hS-.js","/assets/Login-Tet490Ga.js","/assets/Logs-BnJAD8rv.js","/assets/LostWorkers-CUpEZwrZ.js","/assets/NotFound-DWfxGCpw.js","/assets/Notifications-BGLYsOJ5.js","/assets/NotionTasks-CbPBe7RO.js","/assets/NotionTrackerSettings-Cu4THCfO.js","/assets/Ontime-F8XuYgJv.js","/assets/OrgChart-CE-IqQtf.js","/assets/Ovens-Bbdj7q_H.js","/assets/OvensSettings-BqAYtgKd.js","/assets/Overview-BDn0DRfw.js","/assets/OwnerChip-DyDGIOh0.js","/assets/Pagination--o7ml0jq.js","/assets/People-D2uRFjDO.js","/assets/PerenaladkaFactTable-CE9PgX9P.js","/assets/Permissions-izGeqBnp.js","/assets/PersonCard-CSxiL250.js","/assets/PlanFulfillment-kfY1QHzJ.js","/assets/Production-KFX0Ybb6.js","/assets/ProductionUpload-DMdMTQXr.js","/assets/Profile-cG3Yyu6N.js","/assets/ProfileAvatar-Ba0aHl_V.js","/assets/ProfilesManagement-C1jaE_6Q.js","/assets/ProofCamera-CDUiMLQj.js","/assets/ProofPhoto-BxRowU3v.js","/assets/Quality-CDqK5FbT.js","/assets/RawRows-BEvG9DhT.js","/assets/Reports-Djxagld4.js","/assets/RequestStateChip-COeNC5Zc.js","/assets/RichTextEditor-D2knhnYP.js","/assets/SaveState-DQGAQ9gt.js","/assets/SdPanelSettings-CsVtc4On.js","/assets/SearchInput-k6O99tH3.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-CZc4XaL5.js","/assets/ShiftDaily-Bn9ncYaI.js","/assets/ShiftTimes-x_a__tmA.js","/assets/SkuHistory-6Z9UeVEf.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-D_6LuuCc.js","/assets/StaffListAtCheck-D8i54ldo.js","/assets/StatusBadge-oQiI5t7a.js","/assets/StatusBandsModal-fBkTwGPf.js","/assets/TargetGoal-CFWPBSuI.js","/assets/Targets-C_cEldJ7.js","/assets/TaskerSettings-CkBxTIkv.js","/assets/Tasks-BdkjV6Sr.js","/assets/TgProfile-DZAFNA6Z.js","/assets/TimeWheelPicker-BFBPhFO6.js","/assets/Tooltip-DvWVd9I7.js","/assets/TranslationsEditor-1-RJhD9M.js","/assets/TrelloAnalytics-Bff2OGDl.js","/assets/TrelloSettings-B6v0m6JN.js","/assets/TrendChart-DXyoeHC0.js","/assets/TripleSpeedometer-BcKwbgci.js","/assets/Trudoyomkost-fzfew2-3.js","/assets/UploadDropzone-CFWdv7C7.js","/assets/UsersActivity-CDpKL3yV.js","/assets/UsersManagement-CrMe1MYF.js","/assets/VerifixPage-lfh_r2Sp.js","/assets/VerifixParity-BjlYYFDk.js","/assets/VfxApiMap-Z80sC-5r.js","/assets/VfxDictionaries-C9RIw6s9.js","/assets/VfxEmployees-FWoszbTa.js","/assets/VfxHrMoves-Dpv133bs.js","/assets/VfxJobs-Bd5u86Le.js","/assets/VfxPhoto-DMy_aLOW.js","/assets/VfxShifts-CsSzQ_SC.js","/assets/VfxState-CCQJPpyo.js","/assets/VfxTimebooks-Bhv9VuL0.js","/assets/VfxTimesheet-BKzCIwDX.js","/assets/WatchProgress-DL38ze1c.js","/assets/WebLogin-ykARP1b6.js","/assets/WorkersAttendance-BCTMf33S.js","/assets/WorkersComposition-DQMMhM9p.js","/assets/WorkersMovements-T5E0q6T9.js","/assets/WorkersPage-DhUeu4R_.js","/assets/Zagruzka-DIrosHXc.js","/assets/ZagruzkaCell-B4by28zo.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CGfkfSu4.js","/assets/api-D_IoyhCc.js","/assets/appealTask-Af7QIeAR.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-D7zwxTu-.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-UgouWnrf.js","/assets/broadcastTree-BLj-k1GP.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CjsnXPVS.js","/assets/categories-nyYTPv1t.js","/assets/cellMoveRefusal-lmc-HABi.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CQfUZQzn.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-AQ_ys_OL.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-DaNi6ozk.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-VXCGvlQ4.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DZltxI6M.js","/assets/index-nGI2Ekix.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DZiK-fj2.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-zWaFhjXr.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-40N1AqNI.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DcvOadW1.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-C5hVFr4E.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-C1oJ967v.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-ChIjnjjy.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BCWgJEpS.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Ci_a-_EH.js","/assets/useMutation-BRiL5ihP.js","/assets/useOpenParam-CKxmMtjZ.js","/assets/useStatusBands-PK5iaJLc.js","/assets/useUrlScope-hyBpxoUc.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-kJucbAGa.js","/assets/uz_cyrl-_kTrf_Wn.js","/assets/vfx-DhXZ1p5u.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DLKXqOCl.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
