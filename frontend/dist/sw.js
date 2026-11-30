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

const BUILD = "2026-11-30T09:25:54.736Z";
const PRECACHE = ["/","/assets/AdminPage-M0AJ64WQ.js","/assets/AdminTabs-DHCmE1EY.js","/assets/AiKeys-DjOyaN3S.js","/assets/AnalysisBoard-qiHGUhER.js","/assets/ApiAccess-DM8VARru.js","/assets/AppLauncher-AGyvPhmg.js","/assets/Arc-Dz5AlO2p.js","/assets/Assessment-CjEWIt7_.js","/assets/AssessmentGrade-DnnSv7_K.js","/assets/AssessmentList-CbtD3Nu_.js","/assets/Assistant-D61ccZf7.js","/assets/AttendanceCleanup-lFLjw0j-.js","/assets/AttendanceUpload-1X5vgheg.js","/assets/AuditTable-CMaa66Xf.js","/assets/Audits-D_CthfY1.js","/assets/BolimsModal-PK2kQdOr.js","/assets/BrigadirProfile-B_O14qXt.js","/assets/BrigadirsKpi-DlFft6tR.js","/assets/Broadcast-CUAgpEnX.js","/assets/BroadcastReceivers-jsTa0pvg.js","/assets/BroadcastRecord-NdwmQcVG.js","/assets/CatLockNotice-J4hicw23.js","/assets/CategoryLegendModal-DY7weNhm.js","/assets/CellConcerns-y_uEtm4_.js","/assets/CellDetails-nNZZtlM2.js","/assets/CellFormModal-BYU32iYe.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-jlTaLR3g.js","/assets/Cells-CPf1viDM.js","/assets/ColumnFilter-ByFqDOdn.js","/assets/ColumnsPicker-iYTadeRh.js","/assets/CommentsModal-AJk5z083.js","/assets/ComparisonTable-CyOXWN7T.js","/assets/Concerns-BkgEdvt7.js","/assets/ConcernsPieces-asZ4dCME.js","/assets/ContainerBolims-CWBlg8Ne.js","/assets/ContainerFlow-bxODmJ5U.js","/assets/ContainerTotalsCard-CMUaqF1r.js","/assets/Containers-BBEjbauI.js","/assets/CountStepper-BGZlTvuP.js","/assets/Daily-J99PQ87n.js","/assets/DataSources-BWrDpBGp.js","/assets/DataTable-C8XZ2EFP.js","/assets/DateRangePicker-DpQpscAW.js","/assets/DayReportView-BKjySoJ8.js","/assets/DayStepper-CvqZLYFx.js","/assets/DayStrip-Bix8ywgu.js","/assets/DbBackup-DJlLdpf2.js","/assets/DifferenceBreakdown-DF06Q-dg.js","/assets/DocAudit-B-N6MkJv.js","/assets/DoneNoteModal-F6G9EVne.js","/assets/Downtime-DVWaYxvr.js","/assets/Education-DJ9beMSo.js","/assets/EducationLesson-Dew_2S6k.js","/assets/EmptyState-u1T7CY_D.js","/assets/Equipment-Cl9j_sKl.js","/assets/Exam-BXJ2cAXG.js","/assets/ExamAdmin-CgySn8GB.js","/assets/Factories-D0JB0IZi.js","/assets/FactorySelect-DRMjRL7n.js","/assets/Gamification-D_nssi0S.js","/assets/GroupBadge-i2U___d2.js","/assets/HeatmapChart-DClPvC7O.js","/assets/HourlyContainers-f8NBtXT-.js","/assets/IdleCell-Brh1mSKi.js","/assets/IdleOwners-kwLPxzft.js","/assets/IdleSolutions-BhUAkgso.js","/assets/KPICard-B9pgDvzU.js","/assets/Kaizen-C4sq7aFk.js","/assets/Kelish-DiMVgED_.js","/assets/Kitchen-BAXLN9b9.js","/assets/KpiBits-CUdWGScB.js","/assets/KpiDeltaCard-DHy8ag5Q.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-B0JiZ2I6.js","/assets/LeaderAppeal-Bmu2ew7E.js","/assets/LeaderDailyTasks-DcFrmgyR.js","/assets/LeaderDayReport-awUen3RN.js","/assets/LeaderNotCounting-CYDNc5ig.js","/assets/LeaderTasksAdmin-X7kmeHnD.js","/assets/LeaderUnitReport-Cs9rnqG2.js","/assets/Leaderboard-Bpi_s1zw.js","/assets/Leaders-X6coK24p.js","/assets/LeadersKpi-DI83AiAV.js","/assets/Lightbox-CLRFPBCI.js","/assets/LiveOverview-GjKufLsi.js","/assets/Login-BUVaqFVL.js","/assets/Logs-C7zIO60r.js","/assets/LostWorkers-BIwZO1TR.js","/assets/NotFound-BRR1c07u.js","/assets/Notifications-Df1UNTP8.js","/assets/NotionTasks-CO67VdNd.js","/assets/NotionTrackerSettings-BrDEA3Dr.js","/assets/Ontime-C5LP1u-z.js","/assets/OrgChart-BvoLv1As.js","/assets/Ovens-D-ve1Qqm.js","/assets/OvensSettings-SHhFyVHd.js","/assets/Overview-CHfJa_Ea.js","/assets/OwnerChip-vjkFvK0y.js","/assets/Pagination-CJWGsnlN.js","/assets/People-DSDpjrmn.js","/assets/PerenaladkaFactTable-gE7JZmhw.js","/assets/Permissions-_r41RJdr.js","/assets/PersonCard-B-37ADuX.js","/assets/PlanFulfillment-BmWJ8aOD.js","/assets/Production-DXYN0w6g.js","/assets/ProductionUpload-DZMh92k2.js","/assets/Profile-CRLWfwiR.js","/assets/ProfileAvatar-Dv5bmXZs.js","/assets/ProfilesManagement-CbRBqbE1.js","/assets/ProofCamera-DSAEi58o.js","/assets/ProofPhoto-CgtuJKr6.js","/assets/Quality-BQPoHd2N.js","/assets/RawRows-B-DeEbB_.js","/assets/Reports-Dyldv8iC.js","/assets/RequestStateChip-CSI0QNC8.js","/assets/RichTextEditor-Crv2csAQ.js","/assets/SaveState-Dt07mZk6.js","/assets/SdPanelSettings-C1gCfFFy.js","/assets/SearchInput-DgoCnEqV.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-CMhWqyz1.js","/assets/ShiftDaily-B8bbJiIp.js","/assets/ShiftTimes-TrlSm129.js","/assets/SkuHistory-D9n0Iupe.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-DTOhHmXq.js","/assets/StaffListAtCheck-CPnxnSdR.js","/assets/StatusBadge-BcmAP0h9.js","/assets/StatusBandsModal-eWoAJG6W.js","/assets/TargetGoal-Bhck8Kgx.js","/assets/Targets-BYs40bE8.js","/assets/TaskerSettings-Ci9FFg0g.js","/assets/Tasks-Cye9pbbm.js","/assets/TgProfile-BZIVGBQ0.js","/assets/TimeWheelPicker-C7McTPxz.js","/assets/Tooltip-BIcNfcDb.js","/assets/TranslationsEditor-BJEKkzjp.js","/assets/TrelloAnalytics-WqxRQlyU.js","/assets/TrelloSettings-DRrPca3R.js","/assets/TrendChart-C95Ur2Bp.js","/assets/TripleSpeedometer-Dw18kNSY.js","/assets/Trudoyomkost-BcddZZLv.js","/assets/UploadDropzone-CfrC-OmZ.js","/assets/UsersActivity-GtFesegX.js","/assets/UsersManagement-Dy1jxkSt.js","/assets/VerifixPage-CraFNuuM.js","/assets/VerifixParity-Dxes12uN.js","/assets/VfxApiMap-DtXPHYkG.js","/assets/VfxDictionaries-BkZqvf6o.js","/assets/VfxEmployees-DG8Cih6I.js","/assets/VfxHrMoves-Cy3gFI0t.js","/assets/VfxJobs-C52cL3H1.js","/assets/VfxPhoto-DfisG9Fc.js","/assets/VfxShifts-DIgx2sQx.js","/assets/VfxState-DzpGa2mJ.js","/assets/VfxTimebooks-D-8cx_pc.js","/assets/VfxTimesheet-DBHWo_i3.js","/assets/WatchProgress-BFFL66Ep.js","/assets/WebLogin-RjLVY9Bx.js","/assets/WorkersAttendance-C7j_Z6sN.js","/assets/WorkersComposition-9kms3WG5.js","/assets/WorkersMovements-BXTMifrc.js","/assets/WorkersPage-DbaYNVe-.js","/assets/Zagruzka-Ds9Tagle.js","/assets/ZagruzkaCell-4s5ybigC.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CUdXzpZy.js","/assets/api-D_IoyhCc.js","/assets/appealTask-DGztFreY.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CP-ZowHe.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BFeqlHPc.js","/assets/broadcastTree-iIN3mFUe.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CYPSHtJI.js","/assets/categories-Da69yW2y.js","/assets/cellMoveRefusal-Bh0WOA-r.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-C4ndXuy9.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CJzjZDdT.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-C5ysHBjV.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BtyuL1l9.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BqulNMys.css","/assets/index-DfkTbN_F.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard--Ra43RqY.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BJDL_13b.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-sEOvfdYa.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BdIN-KTt.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-QtlHu5dL.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-ClL6fz97.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-PYhRHxhO.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DbbSDAWQ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-ERhAJF25.js","/assets/useMutation-BMnMiYMD.js","/assets/useOpenParam-BMxc_v21.js","/assets/useStatusBands-DwP-8mSE.js","/assets/useUrlScope-Dh6yOLiw.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BohWFN-4.js","/assets/uz_cyrl-DY7FlzHY.js","/assets/vfx-gf_-CDLa.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-oeahtkiW.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
