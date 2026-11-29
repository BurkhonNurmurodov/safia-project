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

const BUILD = "2026-11-29T07:22:15.197Z";
const PRECACHE = ["/","/assets/AdminPage-DakTjVPL.js","/assets/AdminTabs-aTko7kYy.js","/assets/AiKeys-CapqPSEN.js","/assets/AnalysisBoard-BX8yPcK3.js","/assets/ApiAccess-DgrWRH0E.js","/assets/AppLauncher-Bubjk-Od.js","/assets/Arc-BB153NAb.js","/assets/Assessment-DcP2ufAA.js","/assets/AssessmentGrade-DbIQEOWg.js","/assets/AssessmentList-CYO4-qjj.js","/assets/Assistant-SczSEdrV.js","/assets/AttendanceCleanup-C4LX7TX6.js","/assets/AttendanceUpload-DRBkSrMD.js","/assets/AuditTable-veMyyx9z.js","/assets/Audits-aXPuQtKy.js","/assets/BolimsModal-CI22liB_.js","/assets/BrigadirProfile-t796hItn.js","/assets/BrigadirsKpi-CoQuEM-s.js","/assets/Broadcast-Dyo-iT2G.js","/assets/BroadcastReceivers-dcHC2_15.js","/assets/BroadcastRecord-5JsBIDNR.js","/assets/CatLockNotice-BLwJIxDj.js","/assets/CategoryLegendModal-C8tthsb7.js","/assets/CellConcerns-DmSNYoav.js","/assets/CellDetails-CKBmV7m0.js","/assets/CellFormModal-Dlo4EnVK.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-5p4fk1qT.js","/assets/Cells-V5w11LWL.js","/assets/ColumnFilter-DyFbH0Nl.js","/assets/ColumnsPicker-LeLya9Ao.js","/assets/CommentsModal-CLVFZ1C_.js","/assets/ComparisonTable-DCzUPl9O.js","/assets/Concerns-CRUWfjcZ.js","/assets/ConcernsPieces-BsxlPhqV.js","/assets/ContainerBolims-CbuvlnlX.js","/assets/ContainerFlow-CI-a3UQ3.js","/assets/ContainerTotalsCard-D85y-C8l.js","/assets/Containers-BxBEn3L8.js","/assets/CountStepper-Luxdu1bS.js","/assets/Daily-zEEfFObu.js","/assets/DataSources-DQGE4T3Z.js","/assets/DataTable-FJX892SG.js","/assets/DateRangePicker-CcR1OK6f.js","/assets/DayReportView-CjpeVmM7.js","/assets/DayStepper-BomE0hAI.js","/assets/DayStrip-C4xLSN8-.js","/assets/DbBackup-DLXKLbqz.js","/assets/DifferenceBreakdown-BzuEcudX.js","/assets/DocAudit-C9jzlf95.js","/assets/DoneNoteModal-BwzcOwWz.js","/assets/Downtime-DMe_KNl3.js","/assets/Education-CDwiX51r.js","/assets/EducationLesson-BXJz30RB.js","/assets/EmptyState-DAvPhkAZ.js","/assets/Equipment-BcJTjSCR.js","/assets/Exam-DrAT3js0.js","/assets/ExamAdmin-D1F51Bbx.js","/assets/Factories-xgFVaCnR.js","/assets/FactorySelect-5_4wk17d.js","/assets/Gamification-fs4BD2JS.js","/assets/GroupBadge-WgGlSVCT.js","/assets/HeatmapChart-DvnDXK-5.js","/assets/HourlyContainers-DPWc_WNH.js","/assets/IdleCell-Bxupvrpc.js","/assets/IdleOwners-BayJNDaa.js","/assets/IdleSolutions-DjYQxalU.js","/assets/KPICard-BIJxoZc7.js","/assets/Kaizen-CJovFM3t.js","/assets/Kelish-BU47XrAo.js","/assets/Kitchen-CXVddm2M.js","/assets/KpiBits-COGmcwW5.js","/assets/KpiDeltaCard-Cd16BmFZ.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-L6KEytsB.js","/assets/LeaderAppeal-CrnukJ8Y.js","/assets/LeaderDailyTasks-DKHaHafG.js","/assets/LeaderDayReport-B5sKkR5u.js","/assets/LeaderNotCounting-CMqfh6KM.js","/assets/LeaderTasksAdmin-B-EwA-bC.js","/assets/LeaderUnitReport-CYw3OdAz.js","/assets/Leaderboard-Bsx8pJIM.js","/assets/Leaders-DnKIlv7R.js","/assets/LeadersKpi-Bp7dgd2G.js","/assets/Lightbox-vrvA58V7.js","/assets/LiveOverview-BAyxz5Nh.js","/assets/Login-BxXkD6nQ.js","/assets/Logs-DybueGHW.js","/assets/LostWorkers-B7Tiziw3.js","/assets/NotFound-h7z40mpC.js","/assets/Notifications-v8G9gnVR.js","/assets/NotionTasks-ED4d5v0I.js","/assets/NotionTrackerSettings-D3vSi-m7.js","/assets/Ontime-B7qYfymJ.js","/assets/OrgChart-D9D2gmcw.js","/assets/Ovens-DxFm8oVo.js","/assets/OvensSettings-BcBD0FNw.js","/assets/Overview-klDh4BLG.js","/assets/OwnerChip-RTddek9F.js","/assets/Pagination-BD9r2tCd.js","/assets/People-CEKrWPpG.js","/assets/PerenaladkaFactTable-C3DwO0de.js","/assets/Permissions-C_Ne3n11.js","/assets/PersonCard-_xQrGCW4.js","/assets/PlanFulfillment-CJhBJXkN.js","/assets/Production-D3ibvXj1.js","/assets/ProductionUpload-D-3bYvLa.js","/assets/Profile-DzlfjJV6.js","/assets/ProfileAvatar-nnSDZ9iW.js","/assets/ProfilesManagement-DHc48NzL.js","/assets/ProofCamera-vIAGhf6u.js","/assets/ProofPhoto-VAiEwUCi.js","/assets/Quality-B68zuSL5.js","/assets/RawRows-BOOyjfcI.js","/assets/Reports-DisL0qKb.js","/assets/RequestStateChip-QeFsXBa6.js","/assets/RichTextEditor-CxwOksWO.js","/assets/SaveState-MyI7F4_o.js","/assets/SdPanelSettings-BkOJ57Eq.js","/assets/SearchInput-CwzmrqVO.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-B7hOg9W0.js","/assets/ShiftDaily-CqI-kP8V.js","/assets/ShiftTimes-M_7nZYa5.js","/assets/SkuHistory-rp-7zHoB.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-Di8IqF5m.js","/assets/StaffListAtCheck-CAJsoIGS.js","/assets/StatusBadge-DUnbKu6-.js","/assets/StatusBandsModal-QlYsdd-m.js","/assets/TargetGoal-Bpcj7qih.js","/assets/Targets-C186DFYh.js","/assets/TaskerSettings-B49oDr3B.js","/assets/Tasks-CeKTzQTf.js","/assets/TgProfile-CzdhtduC.js","/assets/TimeWheelPicker-CphSwMpK.js","/assets/Tooltip-Cj48qXOe.js","/assets/TranslationsEditor-BsN5gvn2.js","/assets/TrelloAnalytics-BEcMjvPz.js","/assets/TrelloSettings-DGaluHqP.js","/assets/TrendChart-NBFYS-2z.js","/assets/TripleSpeedometer-CEwHdATo.js","/assets/Trudoyomkost-C6V_-_VF.js","/assets/UploadDropzone-DMjSiOc0.js","/assets/UsersActivity--paAgrJh.js","/assets/UsersManagement-CCsvU7VX.js","/assets/VerifixPage-CpyFih_j.js","/assets/VerifixParity-23CMncSY.js","/assets/VfxApiMap-CBJ9-lsu.js","/assets/VfxDictionaries-DrCq1bBp.js","/assets/VfxEmployees-CeTPdY-4.js","/assets/VfxHrMoves-COel_GqD.js","/assets/VfxJobs-DhV0eImd.js","/assets/VfxPhoto-BXyjg3FN.js","/assets/VfxShifts-DZkzZ5zs.js","/assets/VfxState-B6uIYihX.js","/assets/VfxTimebooks-8_ezdjoV.js","/assets/VfxTimesheet-CGGWWroa.js","/assets/WatchProgress-Ds2wm-20.js","/assets/WebLogin-Bxv9Vs0V.js","/assets/WorkersAttendance-B7DqaObG.js","/assets/WorkersComposition-DAqN1Fjr.js","/assets/WorkersMovements-aViYnZqg.js","/assets/WorkersPage-CMPBh1wb.js","/assets/Zagruzka-CjiLLTGX.js","/assets/ZagruzkaCell-DKhP4Vvc.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-B1kgLLnR.js","/assets/api-D_IoyhCc.js","/assets/appealTask-D4qZTk9I.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-10CkvwG4.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Dff2Ukao.js","/assets/broadcastTree-DbT5Ersd.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CO5PROLh.js","/assets/categories-CQvel7cX.js","/assets/cellMoveRefusal-Cg6vr2-d.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Ck5IyjDJ.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BdMD3_4r.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-DCveMbiS.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BWv8YuWc.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-B28B1UFN.css","/assets/index-jxOrg10O.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BuPBPFJO.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-D_4Oa-3n.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DXtf3k0X.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CPhJVDEK.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-Bvd_J7w2.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-D9ai4TfK.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DfiGA93L.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D8MOQvxs.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-LNUl61O7.js","/assets/useMutation-Bbg_ciuW.js","/assets/useOpenParam-DItlR4zR.js","/assets/useStatusBands-CeffMkBF.js","/assets/useUrlScope-gl-EVUop.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-D6OcoRTS.js","/assets/uz_cyrl-CQSLGajg.js","/assets/vfx-DUJVRKWp.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-B9e93k2o.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
