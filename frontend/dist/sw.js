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

const BUILD = "2026-11-30T04:28:29.664Z";
const PRECACHE = ["/","/assets/AdminPage-BQxYvshI.js","/assets/AdminTabs-D5OWvL-l.js","/assets/AiKeys-BLQaj5R2.js","/assets/AnalysisBoard-aS3xJXrs.js","/assets/ApiAccess-BhAjf3py.js","/assets/AppLauncher-QYtyBAMe.js","/assets/Arc-BDOs27nD.js","/assets/Assessment-C3s_sEN7.js","/assets/AssessmentGrade-CH11pfB5.js","/assets/AssessmentList-ltgt5CP1.js","/assets/Assistant-DMygDB3j.js","/assets/AttendanceCleanup-sHlfdZ9T.js","/assets/AttendanceUpload-CMrk1t61.js","/assets/AuditTable-BUozGFuR.js","/assets/Audits-CJ4oTOh5.js","/assets/BolimsModal-DRcRIZW4.js","/assets/BrigadirProfile-Bo-C0BR5.js","/assets/BrigadirsKpi-D2AlyHYZ.js","/assets/Broadcast-CCN6UD27.js","/assets/BroadcastReceivers-E1NVaza7.js","/assets/BroadcastRecord-BqoV6_M-.js","/assets/CatLockNotice-gCicC55W.js","/assets/CategoryLegendModal-BpqXyujL.js","/assets/CellConcerns-DGW1IfSH.js","/assets/CellDetails-Dujxz6lP.js","/assets/CellFormModal-BM3Jr2o0.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-BynUnx0E.js","/assets/Cells-CUuQnUVU.js","/assets/ColumnFilter-P1Ui4Ifa.js","/assets/ColumnsPicker-C-K1f6Iz.js","/assets/CommentsModal-B050L_se.js","/assets/ComparisonTable-CYTQnSHo.js","/assets/Concerns-HYMsBJ5T.js","/assets/ConcernsPieces-Cryq-KEC.js","/assets/ContainerBolims-D7iF2V6n.js","/assets/ContainerFlow-BmMesdtU.js","/assets/ContainerTotalsCard-lsythU5A.js","/assets/Containers-DOMTcOjh.js","/assets/CountStepper-BM1tZFrm.js","/assets/Daily-CVYem1xF.js","/assets/DataSources-BfxN34QD.js","/assets/DataTable-Cy6NHxZg.js","/assets/DateRangePicker-BWOdizwW.js","/assets/DayReportView-B9ZHaInw.js","/assets/DayStepper-C0O_lugj.js","/assets/DayStrip-BK7TJEKl.js","/assets/DbBackup-Bs62WygC.js","/assets/DifferenceBreakdown-Db4nDJvx.js","/assets/DocAudit-Biu5MU8w.js","/assets/DoneNoteModal-vr5xcq2t.js","/assets/Downtime-D8cn5JOE.js","/assets/Education-CATQXb-F.js","/assets/EducationLesson-B28kgstg.js","/assets/EmptyState-DV5wPUj3.js","/assets/Equipment-Gekb_AzL.js","/assets/Exam-uojXem9t.js","/assets/ExamAdmin-atpREH1-.js","/assets/Factories-C-hhTNle.js","/assets/FactorySelect-vOOaUqmb.js","/assets/Gamification-CEQaUFhF.js","/assets/GroupBadge-BDrWbF3A.js","/assets/HeatmapChart-CPVUrVLz.js","/assets/HourlyContainers-C0zFGgSm.js","/assets/IdleCell-BEV9NF7m.js","/assets/IdleOwners-MugN1dSo.js","/assets/IdleSolutions-Cv2EnDzw.js","/assets/KPICard-CoCRWnNN.js","/assets/Kaizen-BDI2MlAs.js","/assets/Kelish-CQqIWEnT.js","/assets/Kitchen-DXWtc7G9.js","/assets/KpiBits-CyZ0RKAF.js","/assets/KpiDeltaCard-CMgCbAZH.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-DXq6fhof.js","/assets/LeaderAppeal-C5o-r64x.js","/assets/LeaderDailyTasks-nRGBeQJ6.js","/assets/LeaderDayReport-zF1Y5X-6.js","/assets/LeaderNotCounting-BM059nO9.js","/assets/LeaderTasksAdmin-VlHYjRS0.js","/assets/LeaderUnitReport-C_XqquuB.js","/assets/Leaderboard-BpQFaz_P.js","/assets/Leaders-CsblOT5L.js","/assets/LeadersKpi-kDqpWrVX.js","/assets/Lightbox-86UpLgix.js","/assets/LiveOverview-Cxml8VPd.js","/assets/Login-Jc6WlykR.js","/assets/Logs-CKLA8R8H.js","/assets/LostWorkers-BrxEuEHF.js","/assets/NotFound-DYLC4hw5.js","/assets/Notifications-Du1MbbSA.js","/assets/NotionTasks-Cx6z4TC8.js","/assets/NotionTrackerSettings-C2dgThKA.js","/assets/Ontime-DGr1BUWB.js","/assets/OrgChart-D9mi9s87.js","/assets/Ovens-DkSeGR9X.js","/assets/OvensSettings-nnFG595b.js","/assets/Overview-BZ2C73g1.js","/assets/OwnerChip-BYJikxFx.js","/assets/Pagination-BPHRFxXb.js","/assets/People-BDwxEOYa.js","/assets/PerenaladkaFactTable-CP0-ywgf.js","/assets/Permissions-BR-GmvdG.js","/assets/PersonCard-QShfMCfr.js","/assets/PlanFulfillment-D5s_RnHb.js","/assets/Production-DzQDmL4B.js","/assets/ProductionUpload-BXK3zULv.js","/assets/Profile-CwIygY5l.js","/assets/ProfileAvatar-FfQHs-TK.js","/assets/ProfilesManagement-CYANZ1xs.js","/assets/ProofCamera-a3KZEgYg.js","/assets/ProofPhoto-BpxoIUNb.js","/assets/Quality-DH9gPm2X.js","/assets/RawRows-BMkG_Fag.js","/assets/Reports-Bn9Xijtu.js","/assets/RequestStateChip-PDuQs-lm.js","/assets/RichTextEditor-BRKtte76.js","/assets/SaveState-CTEHMQco.js","/assets/SdPanelSettings-BezDGi2O.js","/assets/SearchInput-XbWsmitx.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-DEojH9p9.js","/assets/ShiftDaily-V7lnj8PN.js","/assets/ShiftTimes-BtqhbKr4.js","/assets/SkuHistory-nft0wHyx.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-BO4l0AuP.js","/assets/StaffListAtCheck-QapW_2-6.js","/assets/StatusBadge-CnQFSWeF.js","/assets/StatusBandsModal-DD_uWgiO.js","/assets/TargetGoal-DYxLKaaj.js","/assets/Targets-DX4VK2AC.js","/assets/TaskerSettings-funOWMi5.js","/assets/Tasks-yzhbJPuY.js","/assets/TgProfile-CuBLJFRJ.js","/assets/TimeWheelPicker-BuFrEFJ3.js","/assets/Tooltip-BWStow-I.js","/assets/TranslationsEditor-EGN0iPO4.js","/assets/TrelloAnalytics-BlCSe9d3.js","/assets/TrelloSettings-CQPhUG-u.js","/assets/TrendChart-DI7P-SQC.js","/assets/TripleSpeedometer-oVMwSJ2h.js","/assets/Trudoyomkost-Dn2FEd5F.js","/assets/UploadDropzone-ClCtAIah.js","/assets/UsersActivity-_ENYMOcr.js","/assets/UsersManagement-CF_fgnje.js","/assets/VerifixPage-BFN_Z33c.js","/assets/VerifixParity-ZG-REtaM.js","/assets/VfxApiMap-BoP7rkDe.js","/assets/VfxDictionaries--m90Dkn7.js","/assets/VfxEmployees-BXiV12An.js","/assets/VfxHrMoves-CHL1fCE-.js","/assets/VfxJobs-C0sMuXp0.js","/assets/VfxPhoto-C9jn-7vJ.js","/assets/VfxShifts-B3VARIhW.js","/assets/VfxState-BKU0dBvk.js","/assets/VfxTimebooks-DA0q0SGJ.js","/assets/VfxTimesheet-CfF2ZWDf.js","/assets/WatchProgress-ChkIiJ5F.js","/assets/WebLogin-2oSdRgia.js","/assets/WorkersAttendance-DuHzxTcG.js","/assets/WorkersComposition-CBfF1uFV.js","/assets/WorkersMovements-Bk_WPUEX.js","/assets/WorkersPage-CjxV5W7-.js","/assets/Zagruzka-CP4Nb9mq.js","/assets/ZagruzkaCell-yGvZeU9d.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CvAZEw6S.js","/assets/api-D_IoyhCc.js","/assets/appealTask-CO30nx71.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BX_b2k3H.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BhEgQCvj.js","/assets/broadcastTree-Y8W3p7Lk.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DAPB5qYF.js","/assets/categories-AY8y50Rq.js","/assets/cellMoveRefusal-B_S-qR0p.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BOyJEuua.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CV4VuWDD.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-B2GxzFn8.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CzpFclIh.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-D8KAGOx_.js","/assets/index-nGI2Ekix.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D5Y-81LC.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-B2juVlqn.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CzJAJmCw.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-4Rq8PHjL.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-h9kL4dAD.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CQzxd8Fa.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BYX3ARtI.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DwrmBohM.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D7qav1l_.js","/assets/useMutation-DA6Adwvp.js","/assets/useOpenParam-D0PP_RMy.js","/assets/useStatusBands-CYcF8DoZ.js","/assets/useUrlScope-Pl4ENVMj.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BmOod0Rk.js","/assets/uz_cyrl-CauUjsic.js","/assets/vfx-Bp4Jz4yq.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DREPxHcS.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
