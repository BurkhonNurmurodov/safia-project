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

const BUILD = "2026-11-30T20:03:13.166Z";
const PRECACHE = ["/","/assets/AdminPage-DIk_YpOa.js","/assets/AdminTabs-vQoq2w6B.js","/assets/AiKeys-scC-1ImG.js","/assets/AnalysisBoard-DaYDqP7-.js","/assets/ApiAccess-Brw95bvE.js","/assets/AppLauncher-Aip-0IGv.js","/assets/Arc-F55YUiL3.js","/assets/Assessment-FpRQxTD4.js","/assets/AssessmentGrade-CCiAT2nQ.js","/assets/AssessmentList-L9xhHkeX.js","/assets/Assistant-CQNLNIik.js","/assets/AttendanceCleanup-D2EzoK7H.js","/assets/AttendanceUpload-C196Bdxh.js","/assets/AuditTable-D9YGPiqv.js","/assets/Audits-BGikJfbQ.js","/assets/BolimsModal-MqAtbzY4.js","/assets/BrigadirProfile-dXPi0DI1.js","/assets/BrigadirsKpi-D3xWDjpk.js","/assets/Broadcast-CQZHUYSa.js","/assets/BroadcastReceivers-CIBMQANJ.js","/assets/BroadcastRecord-BpmfL8Up.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CnwrIBO1.js","/assets/CategoryLegendModal-D-ndpU7x.js","/assets/CellConcerns-B1pwqRuk.js","/assets/CellDetails-CFiuKCrw.js","/assets/CellFormModal-Cz5Hn4Vf.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-FJ-JaOaP.js","/assets/Cells-BuHrXDDB.js","/assets/ColumnFilter-D8M4MVhW.js","/assets/ColumnsPicker-BA-TkvOH.js","/assets/CommentsModal-BX7moHos.js","/assets/ComparisonTable-oNq2VHdc.js","/assets/Concerns-HVCONekh.js","/assets/ConcernsPieces-DStLm-8I.js","/assets/ContainerBolims-OB0rX777.js","/assets/ContainerFlow-tVKXVEwL.js","/assets/ContainerTotalsCard-BjQj9PmB.js","/assets/Containers-BL3ElUxj.js","/assets/CountStepper-CSaj_kl1.js","/assets/Daily-CysTVKYm.js","/assets/DataSources-BV0gxWGg.js","/assets/DataTable-B7pbovtv.js","/assets/DateRangePicker-DEYaZJ7-.js","/assets/DayReportView-wbwA1DiD.js","/assets/DayStepper-CbDiV7Sl.js","/assets/DayStrip-DYdO1qSn.js","/assets/DbBackup-LveALC0o.js","/assets/Defects-OCgYlaqV.js","/assets/DemoWorld-DuM4zwvP.js","/assets/DifferenceBreakdown-GMdKhaKo.js","/assets/DocAudit-CkZ7NY6g.js","/assets/DoneNoteModal-Cw4jbLaK.js","/assets/Downtime-C20_XxQS.js","/assets/Education-mm2tFgmL.js","/assets/EducationLesson-BDm9JwW9.js","/assets/EmptyState-kT_76HWN.js","/assets/Equipment-Cw2i855D.js","/assets/Exam-DFf2hVVS.js","/assets/ExamAdmin-DcIimubq.js","/assets/Factories-Wyq3GUIr.js","/assets/FactorySelect-Dz42wfOQ.js","/assets/Gamification-D87PMyn3.js","/assets/GroupBadge-6rtrYh2D.js","/assets/HeatmapChart-BS7V0aRL.js","/assets/HourlyContainers-BXmMd5iU.js","/assets/IdleCell-Cg6xW3gE.js","/assets/IdleOwners-DY_lGiCW.js","/assets/IdleSolutions-D29qG4CG.js","/assets/KPICard-C6FxMW8B.js","/assets/Kaizen-IAlNDSaU.js","/assets/Kelish-DocwFH89.js","/assets/Kitchen-DS8Zbp6z.js","/assets/KpiBits-YvAQIKjY.js","/assets/KpiDeltaCard-BXm6AFqe.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-lKijfXI6.js","/assets/Layout-Cu63N1cg.js","/assets/LeaderAppeal-DIO5lynU.js","/assets/LeaderDailyTasks-DoIAIbcD.js","/assets/LeaderDayReport-DUUI3cif.js","/assets/LeaderNotCounting-DnVtOd_G.js","/assets/LeaderTasksAdmin-D6NP98F1.js","/assets/LeaderUnitReport-BSUPDrNz.js","/assets/Leaderboard-BFsvn-AW.js","/assets/Leaders-Ct6Q2gUi.js","/assets/LeadersKpi-3M0thBHg.js","/assets/Lightbox-BgEk0CoF.js","/assets/LiveOverview-Bv6e_u4v.js","/assets/Login-C7-5lhqy.js","/assets/Logs-CsW1KylA.js","/assets/LostWorkers-C5rcGUAk.js","/assets/NotFound-CLHi7nA4.js","/assets/Notifications-AgMXWJwy.js","/assets/NotionTasks-DEheIoza.js","/assets/NotionTrackerSettings-DanEwq44.js","/assets/Ontime-Cw20O287.js","/assets/OrgChart-BZ2DY6z7.js","/assets/Ovens-BcWafRQo.js","/assets/OvensSettings-NqdAT7-d.js","/assets/Overview-EKGuzYxU.js","/assets/OwnerChip-NA0OJOV9.js","/assets/Pagination-ZS75KTCp.js","/assets/People-gE06zHcX.js","/assets/PerenaladkaFactTable-ZXWzXiCD.js","/assets/Permissions-DqzETCZZ.js","/assets/PersonCard-iH5TgGtB.js","/assets/PlanFulfillment-BMmYQJ-S.js","/assets/Production-CAVnRBCM.js","/assets/ProductionUpload-BileJVA-.js","/assets/Profile-CdV3_FBg.js","/assets/ProfileAvatar-D2x8L8HO.js","/assets/ProfilesManagement-BTVjlcw1.js","/assets/ProofCamera-Bmggo0Zo.js","/assets/ProofPhoto-CBMtvonZ.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-C9qbUKL3.js","/assets/RawRows-CDvAeFjv.js","/assets/Reports-_i26dCvD.js","/assets/RequestStateChip-vaFn-XWK.js","/assets/RichTextEditor-CebsTOKK.js","/assets/SaveState-397NkDIi.js","/assets/SdPanelSettings-GXNdlaRy.js","/assets/SearchInput-DqWYuHjK.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CJWOcKue.js","/assets/SetupTimes-oHOXC59K.js","/assets/ShiftDaily-DtQiZDFd.js","/assets/ShiftTimes-CSWJgf7v.js","/assets/SkuHistory-BbE5rVHU.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-DhBBiOsu.js","/assets/StaffListAtCheck-D-SULfSi.js","/assets/StatusBadge-C9CKGqIo.js","/assets/StatusBandsModal-CLa0eE0b.js","/assets/TargetGoal-C27CTCXm.js","/assets/Targets-Rd8sAMTC.js","/assets/TaskerSettings-BE5H8ODs.js","/assets/Tasks-DSeH7_g8.js","/assets/TgProfile-D2_u6Cch.js","/assets/TimeWheelPicker-3Zs8SvBL.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-C1Rzf77C.js","/assets/TrelloAnalytics-CqWpzJKV.js","/assets/TrelloSettings-DurSJnPe.js","/assets/TrendChart-CDkQRiht.js","/assets/TripleSpeedometer-Dhc3xQxQ.js","/assets/Trudoyomkost-DIFgS-jw.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CS0EtqoJ.js","/assets/UsersManagement-DFR88NLD.js","/assets/VerifixPage-qha70XxQ.js","/assets/VerifixParity-BU1NOdEV.js","/assets/VfxApiMap-VRNENCFN.js","/assets/VfxDictionaries-D0L--GWK.js","/assets/VfxEmployees-Dh4vI2kF.js","/assets/VfxHrMoves-D6yVvkQa.js","/assets/VfxJobs-YyFyF1oF.js","/assets/VfxPhoto-ZIfcWiko.js","/assets/VfxShifts-Dairg_Vw.js","/assets/VfxState-D4rz_2am.js","/assets/VfxTimebooks-DiVhqj0e.js","/assets/VfxTimesheet-DxVXbeG0.js","/assets/WatchProgress-CwrZ4o35.js","/assets/WebLogin-CxJJfGgm.js","/assets/WorkersAttendance-Dq_d1fBh.js","/assets/WorkersComposition-TJLPrZ-k.js","/assets/WorkersMovements-Ds49eFMb.js","/assets/WorkersPage-CHC_MgSY.js","/assets/Zagruzka-zTyA8jfE.js","/assets/ZagruzkaCell-Iu5c0Qrt.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-TD5w1_2Z.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-ChVB3Pz7.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-ANwPdsI5.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-7S8J-lew.js","/assets/broadcastTree-CXpY_i6c.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CXBqhlXd.js","/assets/categories-qAWsNiT0.js","/assets/cellMoveRefusal-Bi2vvdY4.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-ByDIafvA.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CzDEzyLW.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-DKcOz8RF.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-Cgg_sm5m.css","/assets/index-YevBcb9S.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-OBSscvOy.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-KEbU3pJH.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BXWXlX7v.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DnCPOT2B.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-vuYoaO8N.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-7tRHnAyH.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-C7daK517.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CfBI88ro.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Dz_j9on-.js","/assets/useMutation-BCi4wxf3.js","/assets/useOpenParam-BM7w2lrI.js","/assets/useStatusBands-B48hFUVR.js","/assets/useUrlScope-CvDy-D3o.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-C8Bacl7o.js","/assets/uz_cyrl-fbjt06rW.js","/assets/vfx-BNlCwHgP.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DuWSDPRD.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
