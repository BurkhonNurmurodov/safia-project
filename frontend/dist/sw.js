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

const BUILD = "2026-11-27T14:22:00.582Z";
const PRECACHE = ["/","/assets/AdminPage-CIk5WLlr.js","/assets/AdminTabs-jEfA93PX.js","/assets/AiKeys-lVfDMpKi.js","/assets/AnalysisBoard-BHOe8Tkr.js","/assets/ApiAccess-C_EPCcVb.js","/assets/AppLauncher-CDOLzZpc.js","/assets/Arc-KNxZQjHA.js","/assets/Assessment-DHZQhh20.js","/assets/AssessmentGrade-DnTPzs_X.js","/assets/AssessmentList-aNS_8QY_.js","/assets/Assistant-DI2uiOhz.js","/assets/AttendanceCleanup-TzyQvJsH.js","/assets/AttendanceUpload-BOYngl6B.js","/assets/AuditTable-DSMNAsQP.js","/assets/Audits-C397kbuF.js","/assets/BolimsModal-D3fM_AAn.js","/assets/BrigadirProfile-BG5RPTAj.js","/assets/BrigadirsKpi-ChkOXU6C.js","/assets/Broadcast-Bf-3pC6N.js","/assets/BroadcastReceivers-CQgnllmv.js","/assets/BroadcastRecord-B98MjZd0.js","/assets/CatLockNotice-Pdf6azMo.js","/assets/CategoryLegendModal-D4ySTKdL.js","/assets/CellConcerns-DHChbNi4.js","/assets/CellDetails-CeUUvUm4.js","/assets/CellFormModal-Cnmqk9ey.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-D1JFeCbh.js","/assets/Cells-BhQ-OKU_.js","/assets/ColumnFilter-CeMsKTzU.js","/assets/ColumnsPicker-B2H-m3l8.js","/assets/CommentsModal-C89hXg3I.js","/assets/ComparisonTable-BaWDnWjp.js","/assets/Concerns-BkITbag_.js","/assets/ConcernsPieces-DHmOSUPQ.js","/assets/ContainerBolims-QRMzTbH0.js","/assets/ContainerFlow-C9WEr1Qh.js","/assets/ContainerTotalsCard-DICIz8gV.js","/assets/Containers-CNQHOQoQ.js","/assets/CountStepper-Bvt3tr2L.js","/assets/Daily-D1PMRevc.js","/assets/DataSources-CBtdZZ9P.js","/assets/DataTable-B2jdClsc.js","/assets/DateRangePicker-CItOxdrG.js","/assets/DayReportView-B6OJ56O1.js","/assets/DayStepper-CX_D5obi.js","/assets/DayStrip--Z8WCvDP.js","/assets/DbBackup-Dzv42yRL.js","/assets/DifferenceBreakdown-tNSXmWjp.js","/assets/DocAudit-B5TrmYSj.js","/assets/Downtime-DZ-lzXbg.js","/assets/Education-DFp6Ti6Z.js","/assets/EducationLesson-BHzrX0Qh.js","/assets/EmptyState-DJYWCjbE.js","/assets/Equipment-CHz38wBd.js","/assets/Exam-DCbOmZ_c.js","/assets/ExamAdmin-DxZqpKZF.js","/assets/Factories-CY7vNcnv.js","/assets/FactorySelect-OcF3jXTa.js","/assets/Gamification-B5xuEOMT.js","/assets/GroupBadge-B92WVRkS.js","/assets/HeatmapChart-fyce10Hp.js","/assets/HourlyContainers-DWAXGgUV.js","/assets/IdleCell-daVaPaFA.js","/assets/IdleOwners-C4mGNpmI.js","/assets/IdleSolutions-B6-CxI6j.js","/assets/KPICard-ClcydIG3.js","/assets/Kaizen-BhyK26tq.js","/assets/Kelish-uADQyDwm.js","/assets/Kitchen-D9I8Wydm.js","/assets/KpiBits-Ct7Yj8ZW.js","/assets/KpiDeltaCard-1civVDh_.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-CUCTVIVB.js","/assets/LeaderAppeal-DaJQBGIN.js","/assets/LeaderDailyTasks-C7xZmUU3.js","/assets/LeaderDayReport-D4stZOqs.js","/assets/LeaderNotCounting-BuUZnAOD.js","/assets/LeaderTasksAdmin-D7LGXEvK.js","/assets/LeaderUnitReport-B7w-uEWp.js","/assets/Leaderboard-DK-02z2V.js","/assets/Leaders-RHncB6KP.js","/assets/LeadersKpi-Dx_ordaL.js","/assets/Lightbox-DRQjQTCe.js","/assets/LiveOverview-l57lu-04.js","/assets/Login-mvkWN379.js","/assets/Logs-CcEfe9D7.js","/assets/LostWorkers-CWyiq_3e.js","/assets/NotFound-DR0YWRwO.js","/assets/Notifications-cmbA_lPE.js","/assets/NotionTasks-1vmyOJ20.js","/assets/NotionTrackerSettings-DEi_abtD.js","/assets/Ontime-JfImvs5N.js","/assets/OrgChart-R4AGf5NY.js","/assets/Ovens-CLS_9vNs.js","/assets/OvensSettings-BgNsRDxt.js","/assets/Overview-C7mmr46n.js","/assets/OwnerChip-DuBGZR1t.js","/assets/Pagination-C2KJRK70.js","/assets/People-BbeZgH-_.js","/assets/PerenaladkaFactTable-COOXnsP4.js","/assets/Permissions-uOFXK_Tz.js","/assets/PersonCard-DO9nqsUc.js","/assets/PlanFulfillment-DkUpc8BN.js","/assets/Production-hnV9frBm.js","/assets/ProductionUpload-BX2gTteF.js","/assets/Profile-hM5Bspno.js","/assets/ProfileAvatar-ll1QrdJ7.js","/assets/ProfilesManagement-Ck6s_6xS.js","/assets/ProofCamera-SeXvR7IC.js","/assets/ProofPhoto-Bgz6kdnZ.js","/assets/Quality-C_Uz-UXn.js","/assets/RawRows-DI2JdnKO.js","/assets/Reports-D6MKrtr_.js","/assets/RequestStateChip-B3l5m7bn.js","/assets/RichTextEditor-BMuoWVJa.js","/assets/SaveState-DHBFb7H2.js","/assets/SdPanelSettings-DpTELsdB.js","/assets/SearchInput-Dzt_MkID.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-aqHto39l.js","/assets/ShiftDaily-D8q6x0Oj.js","/assets/ShiftTimes-DZB97KtJ.js","/assets/SkuHistory-e8NMQuhZ.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-DQEPt8ag.js","/assets/StaffListAtCheck-EgCB8nH6.js","/assets/StatusBadge-B36QwghR.js","/assets/StatusBandsModal-D3cEy4C4.js","/assets/TargetGoal-DXNOlzjz.js","/assets/Targets-ChVClgXU.js","/assets/TaskFormModal-qCd6Vnn-.js","/assets/TaskerSettings-Cje8rPyD.js","/assets/Tasks-DANlcu4_.js","/assets/TgProfile-BMZ4ZmnJ.js","/assets/TimeWheelPicker-Fih8_9qN.js","/assets/Tooltip-CO2Ml-gL.js","/assets/TranslationsEditor-D-EM-5M3.js","/assets/TrelloAnalytics-CdI-aE_G.js","/assets/TrelloSettings-CMW7yW25.js","/assets/TrendChart-DUWSF8gK.js","/assets/TripleSpeedometer-gIZLc39j.js","/assets/Trudoyomkost-CDJbVapS.js","/assets/UploadDropzone-DtDSPq6D.js","/assets/UsersActivity-BGOS-jfj.js","/assets/UsersManagement-BwpzYkfP.js","/assets/VerifixPage-C7P3OKyG.js","/assets/VerifixParity-ibu0prkB.js","/assets/VfxApiMap-C4i2hspZ.js","/assets/VfxDictionaries-DuMDq_Ru.js","/assets/VfxEmployees-CIbBlnSD.js","/assets/VfxHrMoves-GB2nWCb4.js","/assets/VfxJobs-DaVspG-F.js","/assets/VfxPhoto-DUaINZr7.js","/assets/VfxShifts-pz14gLkN.js","/assets/VfxState-BjKWqTfU.js","/assets/VfxTimebooks-gwXKd2bE.js","/assets/VfxTimesheet-Bpt7uq4_.js","/assets/WatchProgress-CiUVJmn7.js","/assets/WebLogin-BdBuKC0N.js","/assets/WorkersAttendance-CpjPZOju.js","/assets/WorkersComposition-C5MJGb-x.js","/assets/WorkersMovements-CUyVeOPK.js","/assets/WorkersPage-BhZJN68o.js","/assets/Zagruzka-B2PTnVUq.js","/assets/ZagruzkaCell-CgINzGTR.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-B_yX0_le.js","/assets/api-D_IoyhCc.js","/assets/appealTask-C1X0FyNq.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BTkpah2P.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CF-cW82V.js","/assets/broadcastTree-CcTikYYz.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CO7SSU36.js","/assets/categories-BZioC2XA.js","/assets/cellMoveRefusal-Cc3ojgBu.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-j4befcdo.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CfSvHofI.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-CsmnZvtU.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-lRfPGwDz.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CFD-sEPX.js","/assets/index-nGI2Ekix.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D6P4Y3hg.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DLRk_Tvw.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DIjk0xnB.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-lZ82hKPI.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-C-7xyw4V.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Bf4OLVDH.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Bj36t8Ly.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-HLuZCWZJ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CU5QDen5.js","/assets/useMutation-Ckcv4sL9.js","/assets/useOpenParam-B2RWgEEB.js","/assets/useStatusBands-HbEcOOUY.js","/assets/useUrlScope-CtxNE0Kx.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-DF8TJBhG.js","/assets/uz_cyrl-DP0H-c8c.js","/assets/vfx-CICKBdxI.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-BlVX04kL.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
