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

const BUILD = "2026-12-03T05:58:58.474Z";
const PRECACHE = ["/","/assets/AdminPage-CPAWeLH-.js","/assets/AdminTabs-C2JeaMry.js","/assets/AiKeys-CWCK9GI5.js","/assets/AnalysisBoard-MBktQ9JE.js","/assets/ApiAccess-D2X8tOIZ.js","/assets/AppLauncher-CB5AfYGV.js","/assets/Arc-BYc6kg4b.js","/assets/Assessment-Du0dKUFj.js","/assets/AssessmentGrade-WR658e5V.js","/assets/AssessmentList-DZuCv_PF.js","/assets/Assistant-Cplyj-yx.js","/assets/AttendanceCleanup-vJOFCsGj.js","/assets/AttendanceUpload-BsAr6KOu.js","/assets/AuditTable-j0NJvLBF.js","/assets/Audits-CK9DDEH8.js","/assets/BolimsModal-Ce83eEtz.js","/assets/BrigadirProfile-BbJG_3z_.js","/assets/BrigadirsKpi-DFhim0U9.js","/assets/Broadcast-BrRXq1nz.js","/assets/BroadcastReceivers-B79mzNCM.js","/assets/BroadcastRecord-D-I6TELY.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CLvZYTQn.js","/assets/CategoryLegendModal-B9_LQDn5.js","/assets/CellConcerns-BZMH2k0w.js","/assets/CellDetails-D4t1Qc-a.js","/assets/CellFormModal-CB-t7J6b.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-Cpkxa22R.js","/assets/Cells-CEn9piWB.js","/assets/ColumnFilter-90c79IC_.js","/assets/ColumnsPicker-DtAzHXl_.js","/assets/CommentsModal-rOI5B9dv.js","/assets/ComparisonTable-Bqzeh4yf.js","/assets/Concerns-C90GmzJR.js","/assets/ConcernsPieces-DTqVJ1xA.js","/assets/ContainerBolims-D9QpZ3dr.js","/assets/ContainerFlow-MCKSAzFz.js","/assets/ContainerTotalsCard-BtMXxGo3.js","/assets/Containers-B1nioCKV.js","/assets/CountStepper-BPFRnjaC.js","/assets/Daily-Cle_a8xz.js","/assets/DataSources-Cav2XSMT.js","/assets/DataTable-DnORQ0U3.js","/assets/DateRangePicker-BFZ-OuIU.js","/assets/DayReportView-C9ZkxWMr.js","/assets/DayStepper-DCDnF5N2.js","/assets/DayStrip-BKpO_kTQ.js","/assets/DbBackup-P8_Q6gbU.js","/assets/Defects-B7Hc5Lbf.js","/assets/DemoWorld-XSRSVkJv.js","/assets/DifferenceBreakdown-n6G24p3a.js","/assets/DocAudit-OU4D4-QI.js","/assets/DoneNoteModal-U2LeD_d4.js","/assets/Downtime-D5DzeLPv.js","/assets/Education-CfgntTxf.js","/assets/EducationLesson-VHKBiTar.js","/assets/EmptyState-xkrJqfWN.js","/assets/Equipment-BMl8lztd.js","/assets/Exam-BWlc80MH.js","/assets/ExamAdmin-CvZInuhI.js","/assets/Factories-BRZ1TFAI.js","/assets/FactorySelect-DIkzth76.js","/assets/Gamification-DtK4Yh1L.js","/assets/GroupBadge-CvCzSMXL.js","/assets/HeatmapChart-CtIGDkHJ.js","/assets/HourlyContainers-qsqmzZe-.js","/assets/IdleCell-B2a9sLSK.js","/assets/IdleOwners-BhvwpyKV.js","/assets/IdleSolutions-CrTznnEk.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-Dbt9CaLD.js","/assets/Kelish-BKwHlHCU.js","/assets/Kitchen-BA4WwgDB.js","/assets/KpiBits-Bdpw09TA.js","/assets/KpiDeltaCard-oifEwzL4.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-8fQ4R-FF.js","/assets/LeaderAppeal-D6dnJ9DI.js","/assets/LeaderDailyTasks-B0rntjka.js","/assets/LeaderDayReport-CoL0Mw6y.js","/assets/LeaderNotCounting-D2G77Lct.js","/assets/LeaderTasksAdmin-BsUa_Pfn.js","/assets/LeaderUnitReport-CxDwY9GN.js","/assets/Leaderboard-DXcaioOc.js","/assets/Leaders-xRyVVAL1.js","/assets/LeadersKpi-BbXes8yu.js","/assets/Lightbox-CoqRiob6.js","/assets/LiveOverview-CHJIEzNK.js","/assets/Login-BkoxhEXz.js","/assets/Logs-CAdLhWsZ.js","/assets/LostWorkers-ClVecn5m.js","/assets/NotFound-BeFF2__5.js","/assets/Notifications-DVFBs5Fb.js","/assets/NotionTasks-D5nyRlIY.js","/assets/NotionTrackerSettings-YIKoh0xh.js","/assets/Ontime-BuV0HvH1.js","/assets/OrgChart-43dnC-_y.js","/assets/Ovens-DG4jsKaq.js","/assets/OvensSettings-sOTOPxXg.js","/assets/Overview-DlrcnUfa.js","/assets/OwnerChip-B65O8uzC.js","/assets/Pagination-DJLeWWAE.js","/assets/People-CE7LpwCv.js","/assets/PerenaladkaFactTable-cjzWGaGe.js","/assets/Permissions-DXcGhHAM.js","/assets/PersonCard-CDglI_eh.js","/assets/PersonTile-kWY51P2C.js","/assets/PlanFulfillment-Cg-riWbz.js","/assets/Production-DNxOoXnJ.js","/assets/ProductionUpload-DPtAP4_R.js","/assets/Profile-ChdzTkeO.js","/assets/ProfileAvatar-BXQo1M6b.js","/assets/ProfilesManagement-DfgeW-Lv.js","/assets/ProofCamera-CKEoatRu.js","/assets/ProofPhoto-BRypfg5B.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-B2RzbQFo.js","/assets/RawRows-CwbqQn0P.js","/assets/Reports-BWrUFrCN.js","/assets/RequestStateChip-Zy2rJFwI.js","/assets/RichTextEditor-jz_i2yik.js","/assets/SaveState-TSMdbQtn.js","/assets/SdPanelSettings-BRodBZGy.js","/assets/SearchInput-CE0ILFk7.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CYZH-dW4.js","/assets/ShiftDaily-Byk0Idup.js","/assets/ShiftTimes-ByZmS6Xu.js","/assets/SkuDetails-DnOcKVCG.js","/assets/SkuHistory-C-js2tSg.js","/assets/Skus-BtZkf6X2.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-C5Zm7OFN.js","/assets/StaffListAtCheck-CygqTfNr.js","/assets/StatusBadge-5cD-e35d.js","/assets/StatusBandsModal-BwE1GkHj.js","/assets/TargetGoal-CSZk1QLu.js","/assets/Targets-V1YmViSm.js","/assets/TaskerSettings-DOgeD0sG.js","/assets/Tasks-DFBA7u2T.js","/assets/TgProfile-C7J__dYm.js","/assets/TimeWheelPicker-CPWM9Br4.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-liMMY_aE.js","/assets/TrelloAnalytics-Cd9GV0Pe.js","/assets/TrelloSettings-BmC35p78.js","/assets/TrendChart-CWs128zK.js","/assets/TripleSpeedometer-B5KlM4yC.js","/assets/Trudoyomkost-CxVthTcY.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BGYYeIUt.js","/assets/UsersManagement-DQICzvsT.js","/assets/VerifixPage-gusO8EZo.js","/assets/VerifixParity-BhBmFxYo.js","/assets/VfxApiMap-N56DICRp.js","/assets/VfxDictionaries-DluRv0ma.js","/assets/VfxEmployees-4cDWf_B8.js","/assets/VfxHrMoves-CkihDtxi.js","/assets/VfxJobs-d51bObt2.js","/assets/VfxPhoto-rjkjpnwY.js","/assets/VfxShifts-B7hBuF-1.js","/assets/VfxState-Dc1b5Npo.js","/assets/VfxTimebooks-_cW7abZX.js","/assets/VfxTimesheet-R04XOopy.js","/assets/WatchProgress-BI0mpJL_.js","/assets/WebLogin-D1jDbBy7.js","/assets/WorkersAttendance-Dmf1XQ5C.js","/assets/WorkersComposition-Ba7vrfJQ.js","/assets/WorkersMovements-DKhiy9wf.js","/assets/WorkersPage-Ds5UgAq_.js","/assets/Zagruzka-nKyUePUi.js","/assets/ZagruzkaCell-C4nvtY29.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-C4B1jOuN.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-CjRVuPRz.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CT4w8CXO.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DxCrUG8-.js","/assets/broadcastTree-uIfYGLj5.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Bo_fUNJY.js","/assets/categories-CSbCJK_O.js","/assets/cellMoveRefusal-3FP37xgi.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-O1nofS8t.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-4y7F4s45.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-CgE-whaY.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BhP44Yr3.css","/assets/index-D-WB0Hvp.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C8CE2bRK.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-AIPdliB6.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BuZHMbfJ.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DAzdsB92.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-RiF_1adR.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DxKj7fmZ.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-LV3vIQvz.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D9J4PBhI.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-PMe671vO.js","/assets/useMutation-DI93PceW.js","/assets/useOpenParam-DnCJZMhN.js","/assets/useStatusBands-DV_fK79Q.js","/assets/useUrlScope-BfgpGnUX.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-DgSF3QDN.js","/assets/uz_cyrl-xsyYbBkZ.js","/assets/vfx-B-8FB00Y.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-NdCZ8kAx.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
