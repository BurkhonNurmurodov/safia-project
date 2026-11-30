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

const BUILD = "2026-11-30T09:16:53.279Z";
const PRECACHE = ["/","/assets/AdminPage-X7AVlnuV.js","/assets/AdminTabs-Dl2Qer59.js","/assets/AiKeys-ChUy4wel.js","/assets/AnalysisBoard-CKywjYgM.js","/assets/ApiAccess-D81oB0je.js","/assets/AppLauncher-BKP97V4U.js","/assets/Arc-CBiaIfv0.js","/assets/Assessment-BWtXYEkl.js","/assets/AssessmentGrade-Bswjn_C-.js","/assets/AssessmentList-DpJsaPUB.js","/assets/Assistant-UshkYr_z.js","/assets/AttendanceCleanup-Cb8PuSv3.js","/assets/AttendanceUpload-BDj7IWVz.js","/assets/AuditTable-BId9qhg2.js","/assets/Audits-D83wj-X_.js","/assets/BolimsModal-DldC39w6.js","/assets/BrigadirProfile-DA-YslaM.js","/assets/BrigadirsKpi-DgdHWgm3.js","/assets/Broadcast-Cw0Y01QD.js","/assets/BroadcastReceivers-DZjhBl3i.js","/assets/BroadcastRecord-KBo7TVWp.js","/assets/CatLockNotice-9moQFbSK.js","/assets/CategoryLegendModal-COhxxcNE.js","/assets/CellConcerns-D3g0DCky.js","/assets/CellDetails-oAYPMa04.js","/assets/CellFormModal-DgkG4lN9.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-DtSZ9bdq.js","/assets/Cells-DiKnERlN.js","/assets/ColumnFilter-D__OTylM.js","/assets/ColumnsPicker-Dh7-wpyI.js","/assets/CommentsModal-BiB-HMQn.js","/assets/ComparisonTable-PUiPekFi.js","/assets/Concerns-Cvz5elGb.js","/assets/ConcernsPieces-DelY0fTg.js","/assets/ContainerBolims-y0232BiF.js","/assets/ContainerFlow-CpGQy0DQ.js","/assets/ContainerTotalsCard-Q6MWd2oh.js","/assets/Containers-CgO44UwJ.js","/assets/CountStepper-BgcR82a6.js","/assets/Daily-DC7o0WTJ.js","/assets/DataSources-BoS6rOh9.js","/assets/DataTable-DasyJwMd.js","/assets/DateRangePicker-Cv-gg4XD.js","/assets/DayReportView-B7gFZbGY.js","/assets/DayStepper-DDG6pauw.js","/assets/DayStrip-C39sYOiQ.js","/assets/DbBackup-64dGUJ0X.js","/assets/DifferenceBreakdown-BoT0Kqmc.js","/assets/DocAudit-DVPnqhXN.js","/assets/DoneNoteModal-4ycfjuDM.js","/assets/Downtime-CoVpTefF.js","/assets/Education-Ch3k7j5w.js","/assets/EducationLesson-vXl9xswS.js","/assets/EmptyState-BGLLj5ML.js","/assets/Equipment-gnk6pNVh.js","/assets/Exam-CpU73WJO.js","/assets/ExamAdmin-CzDMXOCk.js","/assets/Factories-DBedzFv9.js","/assets/FactorySelect-CNETzWfU.js","/assets/Gamification-Bf8UCw2H.js","/assets/GroupBadge-B50jEWq6.js","/assets/HeatmapChart-aPhNvnzb.js","/assets/HourlyContainers-Jc0Tc36N.js","/assets/IdleCell-DCU_AADk.js","/assets/IdleOwners-DkFJo_GA.js","/assets/IdleSolutions-mxxy_yBe.js","/assets/KPICard-u1HkC3d7.js","/assets/Kaizen-4X3VM7mV.js","/assets/Kelish-B_7yVY9A.js","/assets/Kitchen-B-5PTiQg.js","/assets/KpiBits-q-1RgVF8.js","/assets/KpiDeltaCard-Ex0ZnDUJ.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-D3ZGEAWx.js","/assets/LeaderAppeal-BOnBdwVp.js","/assets/LeaderDailyTasks-CY7qGQav.js","/assets/LeaderDayReport-SXgAAjyz.js","/assets/LeaderNotCounting-C7FVgo9B.js","/assets/LeaderTasksAdmin-CyZfZwVV.js","/assets/LeaderUnitReport-Dv-_PCfx.js","/assets/Leaderboard-Cp4xNdJn.js","/assets/Leaders-C-gSGyQe.js","/assets/LeadersKpi-9WbnTD7Q.js","/assets/Lightbox-BNVKVZxa.js","/assets/LiveOverview-SVRjPc4c.js","/assets/Login-BNa_ZQzm.js","/assets/Logs-DZ8i36ZN.js","/assets/LostWorkers-BlzvHWTC.js","/assets/NotFound-BxY3fEnc.js","/assets/Notifications-CNiriBs_.js","/assets/NotionTasks-KXY3WO4f.js","/assets/NotionTrackerSettings-DiX4J0Ea.js","/assets/Ontime-CEvm6Sw-.js","/assets/OrgChart-BllO7e4R.js","/assets/Ovens-9wSJQ2cW.js","/assets/OvensSettings-cITk2l61.js","/assets/Overview-D1D3Wao9.js","/assets/OwnerChip-DU0HXR-l.js","/assets/Pagination-D_fkal-6.js","/assets/People-CK6hLEY0.js","/assets/PerenaladkaFactTable-BXCM6bni.js","/assets/Permissions-D57-k5Ji.js","/assets/PersonCard-PgRnPGS9.js","/assets/PlanFulfillment-ZTcYqhQQ.js","/assets/Production-Dy5MDFOv.js","/assets/ProductionUpload-CUJoXkP7.js","/assets/Profile-B_DAeMk4.js","/assets/ProfileAvatar-BFiDWbKD.js","/assets/ProfilesManagement-D9azlic7.js","/assets/ProofCamera-Chg-7feZ.js","/assets/ProofPhoto-r97vJJo2.js","/assets/Quality-Ojqo2xYs.js","/assets/RawRows-qeXXniJt.js","/assets/Reports-w3SqwFBY.js","/assets/RequestStateChip-U3d-ln0Q.js","/assets/RichTextEditor-Cm2Otui_.js","/assets/SaveState-qN9p_3x8.js","/assets/SdPanelSettings-CFKQt4SW.js","/assets/SearchInput-Cb3Stj-F.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-B6V9Euft.js","/assets/ShiftDaily-3Rdvkt5R.js","/assets/ShiftTimes-CMPsg0un.js","/assets/SkuHistory-DaFVoMJi.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-DP7zF2xj.js","/assets/StaffListAtCheck-DIthazgE.js","/assets/StatusBadge-DClav0Tl.js","/assets/StatusBandsModal-DurDPsbx.js","/assets/TargetGoal-1rRLba9h.js","/assets/Targets-DF5oRD2e.js","/assets/TaskerSettings-CsnyAN-t.js","/assets/Tasks-Zvwdr6Xc.js","/assets/TgProfile-CelfgIVR.js","/assets/TimeWheelPicker-78HKpX9g.js","/assets/Tooltip-Bkew6xPR.js","/assets/TranslationsEditor-DC3KxvGJ.js","/assets/TrelloAnalytics-Dy3xID7Y.js","/assets/TrelloSettings-Dzce-4XB.js","/assets/TrendChart-w-rDkWtm.js","/assets/TripleSpeedometer-sg3Ptxim.js","/assets/Trudoyomkost-DCQgwbNb.js","/assets/UploadDropzone-C_rbtEoS.js","/assets/UsersActivity-DlFVhuA2.js","/assets/UsersManagement-DelPQhG1.js","/assets/VerifixPage-D4v2o_8c.js","/assets/VerifixParity-e2V8xlco.js","/assets/VfxApiMap-2JyxdR_r.js","/assets/VfxDictionaries-DGWsQu-o.js","/assets/VfxEmployees-DqdbbIGt.js","/assets/VfxHrMoves-BVs3bEnk.js","/assets/VfxJobs-DkvojleA.js","/assets/VfxPhoto-DMd7RbVH.js","/assets/VfxShifts-gpaxnibm.js","/assets/VfxState-BqJVNl53.js","/assets/VfxTimebooks-BvR2-s5F.js","/assets/VfxTimesheet-Clo1aG_-.js","/assets/WatchProgress-urQ8FMrp.js","/assets/WebLogin-Bi7U5JrU.js","/assets/WorkersAttendance-B8Bf0zRE.js","/assets/WorkersComposition-btJxscTM.js","/assets/WorkersMovements-DJkBWmO8.js","/assets/WorkersPage-DFurnbTr.js","/assets/Zagruzka-BQUbIQQq.js","/assets/ZagruzkaCell-ZBEGD7o9.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-4Bt5XPAu.js","/assets/api-D_IoyhCc.js","/assets/appealTask-ss0R0fyY.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CNM-9HjT.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BB6VvXmx.js","/assets/broadcastTree-Y0o1A6Iq.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Dyk0is95.js","/assets/categories-C3RZS9eS.js","/assets/cellMoveRefusal-DmXtXzCB.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DTa8E0sf.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CJzjZDdT.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-D9sphIgk.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-D4p0pyiV.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-B4UVRBBm.js","/assets/index-BqulNMys.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CEvIDFhF.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-EPGRajop.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BBbVxg5k.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Vv3vswiz.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-QtlHu5dL.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DOlTADHR.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-PYhRHxhO.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-wkGAntm8.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-3ivPZGh4.js","/assets/useMutation-BznIwNOe.js","/assets/useOpenParam-B_SzrhAs.js","/assets/useStatusBands-DGx5ZIlw.js","/assets/useUrlScope-D98PrUvV.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BohWFN-4.js","/assets/uz_cyrl-DY7FlzHY.js","/assets/vfx-B2RTM9Vb.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-CzCqbhrm.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
