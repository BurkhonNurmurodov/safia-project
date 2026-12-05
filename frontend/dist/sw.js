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

const BUILD = "2026-12-05T12:55:43.771Z";
const PRECACHE = ["/","/assets/AdminPage-B5gUsh1c.js","/assets/AdminTabs-C4b6LJRe.js","/assets/AiKeys-D8OozVj1.js","/assets/AnalysisBoard-DyqTA-G3.js","/assets/ApiAccess-DQOyM_rB.js","/assets/AppLauncher-DNtGsUct.js","/assets/Arc-8Q8d_BRz.js","/assets/Assessment-8sVpFO6L.js","/assets/AssessmentGrade-FmWg_8iZ.js","/assets/AssessmentList-Dyj0VShn.js","/assets/Assistant-BaUuCSv5.js","/assets/AttendanceCleanup-DN6tVdIm.js","/assets/AttendanceUpload-DRoOOOYM.js","/assets/AuditTable-D_y2R06N.js","/assets/Audits-CKv2fTmF.js","/assets/BolimsModal-DaWAQn5g.js","/assets/Brak-Brgun3jU.js","/assets/BrigadirProfile-Ip-z5kzJ.js","/assets/BrigadirsKpi-CEPrN9hX.js","/assets/Broadcast-TeH-GIvA.js","/assets/BroadcastReceivers-CcVlz5_V.js","/assets/BroadcastRecord-a3_oblfM.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-Bn9AcWU-.js","/assets/CategoryLegendModal-DxZh-xsK.js","/assets/CellConcerns-gAc34foY.js","/assets/CellDetails-Cms5HGkp.js","/assets/CellFormModal-i9Oo2ROx.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-BTOgTCY4.js","/assets/Cells-B0EJIF_e.js","/assets/ColumnFilter-BuB96ZL1.js","/assets/ColumnsPicker-Bi7eoVD1.js","/assets/CommentsModal-79zPEP7R.js","/assets/ComparisonTable-DXbu76oL.js","/assets/Concerns-4-0dR8h5.js","/assets/ConcernsPieces-BmUY_CgL.js","/assets/ContainerBolims-W2LhbOxf.js","/assets/ContainerFlow-CuY8bHIX.js","/assets/ContainerTotalsCard-CaGD6Isq.js","/assets/Containers-DODvIGoR.js","/assets/CountStepper-CVrmxcr2.js","/assets/Daily-C9r4W12q.js","/assets/DataSources-BkzjjAVW.js","/assets/DataTable-BHPizNCb.js","/assets/DateRangePicker-CnVCxEER.js","/assets/DayReportView-CCgaOb1d.js","/assets/DayStepper-B8AO21nC.js","/assets/DayStrip-Ch_M7ECY.js","/assets/DbBackup-pieDQ7FH.js","/assets/Defects-Fvjzl0cW.js","/assets/DemoWorld-Cm396jZ_.js","/assets/DifferenceBreakdown-Col8UTce.js","/assets/DocAudit-cV9qjQ90.js","/assets/DoneNoteModal-D0Ge-JmK.js","/assets/Downtime-D7LrTyET.js","/assets/Education-D_Z-_E2T.js","/assets/EducationLesson-Bwgbml_K.js","/assets/EmptyState-Cufjsmir.js","/assets/Equipment-BUBc23rH.js","/assets/Exam-Cw5vBu_a.js","/assets/ExamAdmin-CysnqxAi.js","/assets/Factories-CdgWuXxX.js","/assets/FactorySelect-B-exl_Tk.js","/assets/Gamification-D1KPOLLQ.js","/assets/GroupBadge-DVmmyryA.js","/assets/HeatmapChart-U4swc8MN.js","/assets/HourlyContainers-DqJ6hJlU.js","/assets/IdleCell-CCUUdDW3.js","/assets/IdleOwners-D3Nkzzz9.js","/assets/IdleSolutions-DarN7roC.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-0HccAXWT.js","/assets/Kelish-CQ4BSq84.js","/assets/Kitchen-DtoqmKnF.js","/assets/KpiBits-DO_xYYs3.js","/assets/KpiDeltaCard-lm-RnXm3.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-V0MgdyKh.js","/assets/LeaderAppeal-4UNnh3YD.js","/assets/LeaderDailyTasks-CCRHkcMO.js","/assets/LeaderDayReport-BgB8a_Yu.js","/assets/LeaderNotCounting-CAtHWfGC.js","/assets/LeaderTasksAdmin-D4ZOKEfK.js","/assets/LeaderUnitReport--FP6bEU9.js","/assets/Leaderboard-Aa39ucEu.js","/assets/Leaders-CHiMlLJX.js","/assets/LeadersKpi-Dl6GEKq_.js","/assets/Lightbox-Cv2Luv-9.js","/assets/LiveOverview-C3o9eYuN.js","/assets/Login-DBS9K2v_.js","/assets/Logs-CbzVB_Gl.js","/assets/LostWorkers-CZQssz5p.js","/assets/NotFound-CnqDnPqj.js","/assets/Notifications-CqN1vSJ-.js","/assets/NotionTasks-zcXkIx3q.js","/assets/NotionTrackerSettings-DGhij9nF.js","/assets/Ontime-CnSulh3W.js","/assets/OrgChart-BEeU3dl0.js","/assets/Ovens-Da08HE9x.js","/assets/OvensSettings-BA-Sq8Pt.js","/assets/Overview-D_I_pP6m.js","/assets/OwnerChip-fwVB5IOH.js","/assets/Pagination-D-2De8gT.js","/assets/People-Bpzphhg8.js","/assets/PerenaladkaFactTable-BRtPdeyI.js","/assets/Permissions-DInNvX2Y.js","/assets/PersonCard-BzMe4FKS.js","/assets/PersonTile-C8BI4AqY.js","/assets/PlanFulfillment-BVXzYFN9.js","/assets/Production-CfqTwcTE.js","/assets/ProductionUpload-CN_zlspq.js","/assets/Profile-CIZ4MV6s.js","/assets/ProfileAvatar-7Bb2EDT7.js","/assets/ProfilesManagement-CVDlp7Ww.js","/assets/ProofCamera-7_zIbBID.js","/assets/ProofPhoto-BhsPlOyC.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-B96bXpPE.js","/assets/RawRows-C3vdjYhz.js","/assets/Reports-ji65zkWn.js","/assets/RequestStateChip-ATmgUhbK.js","/assets/RichTextEditor-B_YaGanP.js","/assets/SaveState-qEalYiKO.js","/assets/SdPanelSettings-DCYAHGPN.js","/assets/SearchInput-CAOZHYiE.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-B57gRj7C.js","/assets/ShiftDaily-BYbYkfMF.js","/assets/ShiftTimes-BvyTSMQf.js","/assets/SkuDetails-mli2lIVa.js","/assets/SkuHistory-BdiTu8Al.js","/assets/Skus-BojJNIv2.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-CnbIYjBG.js","/assets/Staff-wf0Q2Hh9.js","/assets/StaffListAtCheck-cq-M4wzt.js","/assets/StatusBadge-4MpUZJxd.js","/assets/StatusBandsModal-CXrIccxT.js","/assets/TargetGoal-Dt4pxrUG.js","/assets/Targets-DO0Nd7hk.js","/assets/TaskerResults-CX-3XXF9.js","/assets/TaskerSettings-Bu2G8x6K.js","/assets/Tasks-CZqn_swN.js","/assets/TechAnalytics-C4Y9jzyp.js","/assets/TechArchive-CsyDgd63.js","/assets/TechCells-_POTqBX9.js","/assets/TechEntry-BWESew0S.js","/assets/TechJournal-BZTPFX2M.js","/assets/TechProblems-BBVCUxTs.js","/assets/TechReport-s9pq3V2G.js","/assets/TechStandards-8hWhTT-l.js","/assets/TgProfile-B4_5fG6h.js","/assets/TimeWheelPicker-DZS-QCEa.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-Dl54Bcsj.js","/assets/TrelloAnalytics-BHLb63i5.js","/assets/TrelloSettings-CZLHoLAF.js","/assets/TrendChart-CgpsfGki.js","/assets/TripleSpeedometer-TNoLmxXX.js","/assets/Trudoyomkost-DcgBgdkI.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CbrC77ga.js","/assets/UsersManagement-BxiUxGLL.js","/assets/VerifixPage-vHEIUXkB.js","/assets/VerifixParity-Djdqlzet.js","/assets/VfxApiMap-KJSbGSZy.js","/assets/VfxDictionaries-F78niPoq.js","/assets/VfxEmployees-UfeWu4V5.js","/assets/VfxHrMoves-CqJ7MQOD.js","/assets/VfxJobs-B2-xiDzV.js","/assets/VfxPhoto-B5HTYOt7.js","/assets/VfxShifts-xsDaqaZD.js","/assets/VfxState-D9zesACP.js","/assets/VfxTimebooks-BDOGEFN0.js","/assets/VfxTimesheet-DHVxiWCx.js","/assets/WatchProgress-CawPuos9.js","/assets/WebLogin-CEfNR2hA.js","/assets/WorkersAttendance-CDh-maGW.js","/assets/WorkersComposition-D8Dy4gHY.js","/assets/WorkersMovements-BSAS8u_I.js","/assets/WorkersPage-X3-TFn1W.js","/assets/Zagruzka-Gmo-30oR.js","/assets/ZagruzkaCell-CAxmTwtm.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CSZ0YC5l.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-CLef1quF.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Duw6LklZ.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-shjr9OuS.js","/assets/broadcastTree-DFFLYcsH.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Dibq_aED.js","/assets/categories-Betcaopp.js","/assets/cellMoveRefusal-CTPN3pN_.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Dw0hbl4D.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Ds3kt9Xk.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-CH6WwKs2.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CPr9O8rC.css","/assets/index-DsUENtUJ.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-b1185WY-.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DP1ZRUBC.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CsUZ_jpX.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-D0HBI4X6.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-D_2BTAgn.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CRZ-Tq4C.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BYXsvzu6.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-rEuUMK4r.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-rSysGG1z.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CpHO5XYR.js","/assets/useMutation-C8ZoeYbU.js","/assets/useOpenParam-CeNhcJp2.js","/assets/useStatusBands-G63zgQJF.js","/assets/useUrlScope-DbtPb8q8.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-BnAFMxou.js","/assets/uz_cyrl-oWDHqr3r.js","/assets/vfx-B0GQiyd8.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-eApVMl9Q.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
