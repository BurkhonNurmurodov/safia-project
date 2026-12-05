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

const BUILD = "2026-12-05T09:41:14.920Z";
const PRECACHE = ["/","/assets/AdminPage-wfdbZpIF.js","/assets/AdminTabs-FVNmkaPu.js","/assets/AiKeys-B0SRKZYJ.js","/assets/AnalysisBoard-DPUq157o.js","/assets/ApiAccess-w-lD-74s.js","/assets/AppLauncher-COCoSdRY.js","/assets/Arc-BPoBwqQl.js","/assets/Assessment-pKPF_cNu.js","/assets/AssessmentGrade-DQTrX7S9.js","/assets/AssessmentList-Bg1PgPRQ.js","/assets/Assistant-BOQafavo.js","/assets/AttendanceCleanup-BXZQDG_E.js","/assets/AttendanceUpload-CxfAvzLl.js","/assets/AuditTable-ChbjrTmT.js","/assets/Audits-D4ARRtxO.js","/assets/BolimsModal-MKu3Q2tu.js","/assets/Brak-DQOJLofC.js","/assets/BrigadirProfile-BVrSpuRf.js","/assets/BrigadirsKpi-DELwjbyS.js","/assets/Broadcast-Kc2Ygxa7.js","/assets/BroadcastReceivers-zp7mifHq.js","/assets/BroadcastRecord-n22G4V-S.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice--2R-rd6x.js","/assets/CategoryLegendModal-B8h7jKaH.js","/assets/CellConcerns-DiRo1B_V.js","/assets/CellDetails-D4SgHC8x.js","/assets/CellFormModal-Dc-kjKar.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-6UapPq5O.js","/assets/Cells-C92dBwVy.js","/assets/ColumnFilter-C4IW5y0o.js","/assets/ColumnsPicker-DXcNCQqb.js","/assets/CommentsModal-DQty1yEs.js","/assets/ComparisonTable-BxtDSb_f.js","/assets/Concerns-xQ230nij.js","/assets/ConcernsPieces-DFq7lw74.js","/assets/ContainerBolims-BDpaM5_M.js","/assets/ContainerFlow-BZkt_29U.js","/assets/ContainerTotalsCard-C1HY1PDq.js","/assets/Containers-DY8u-OIA.js","/assets/CountStepper-w0gPqy2H.js","/assets/Daily-DF2QiUov.js","/assets/DataSources-D_xH7rpn.js","/assets/DataTable-BEFfGBCp.js","/assets/DateRangePicker-Cuj2n7WZ.js","/assets/DayReportView-BzwmfkO-.js","/assets/DayStepper-4IKbqBf_.js","/assets/DayStrip-Be33pp2l.js","/assets/DbBackup-JjmHMl7X.js","/assets/Defects-C2Z3smWC.js","/assets/DemoWorld-DYNaNpEb.js","/assets/DifferenceBreakdown-BLv-GYew.js","/assets/DocAudit-DoGV96mp.js","/assets/DoneNoteModal-BdC9bmoY.js","/assets/Downtime-BNaUq6Ch.js","/assets/Education-JSXcrb8t.js","/assets/EducationLesson-D6k8a5iX.js","/assets/EmptyState-xx3o1-jw.js","/assets/Equipment-CAso3-Dg.js","/assets/Exam-BvnFFffu.js","/assets/ExamAdmin-D5A2KZQL.js","/assets/Factories-Cce7j0FK.js","/assets/FactorySelect-qXZValxy.js","/assets/Gamification-3pHVekdi.js","/assets/GroupBadge-Xm9uYvbX.js","/assets/HeatmapChart-C0IerS33.js","/assets/HourlyContainers-B2HtRy8m.js","/assets/IdleCell-BuSogj20.js","/assets/IdleOwners-BfRcFpSh.js","/assets/IdleSolutions-BsQccReu.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-CvVJ1SlL.js","/assets/Kelish-BbRAfXMJ.js","/assets/Kitchen-B_KwKrpJ.js","/assets/KpiBits-WMfJFLQ3.js","/assets/KpiDeltaCard-Bij6FGeQ.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-D2z22JTP.js","/assets/LeaderAppeal-BiG7hu4X.js","/assets/LeaderDailyTasks-hJiaMDKo.js","/assets/LeaderDayReport-CzmYvzNX.js","/assets/LeaderNotCounting-BzqXGKZ0.js","/assets/LeaderTasksAdmin-DJlXQhvv.js","/assets/LeaderUnitReport-CxxWWQp8.js","/assets/Leaderboard-D59klIWW.js","/assets/Leaders-BtgRtt6Z.js","/assets/LeadersKpi-CeOiVRuu.js","/assets/Lightbox-C3n1PSlr.js","/assets/LiveOverview-CGeVw59R.js","/assets/Login-DyIlbFFt.js","/assets/Logs-XzYOy2al.js","/assets/LostWorkers-B8dIprJj.js","/assets/NotFound-owz7hqg-.js","/assets/Notifications-D-pBIFai.js","/assets/NotionTasks-CAvN5EIc.js","/assets/NotionTrackerSettings-m7gtlYlA.js","/assets/Ontime-Cto1NT9Z.js","/assets/OrgChart-DBIi_X2a.js","/assets/Ovens-CVcSSTob.js","/assets/OvensSettings-ClbSw6TC.js","/assets/Overview-D1dARJ6o.js","/assets/OwnerChip-Cj_uXUq-.js","/assets/Pagination-B59IuZVF.js","/assets/People-CSs6IgtD.js","/assets/PerenaladkaFactTable-D-V3zmbg.js","/assets/Permissions-Dai88Jbk.js","/assets/PersonCard-5Wv2mw5V.js","/assets/PersonTile-DdPrsY0F.js","/assets/PlanFulfillment-yuyk0Zxa.js","/assets/Production-gGJbMnrm.js","/assets/ProductionUpload-6F5yb_dp.js","/assets/Profile-vxDntlJ6.js","/assets/ProfileAvatar-Bweg_z-H.js","/assets/ProfilesManagement-wn3_MOLx.js","/assets/ProofCamera-BN3968G-.js","/assets/ProofPhoto-BOs7A2cD.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-6c5DSaU1.js","/assets/RawRows-C_yLvAQi.js","/assets/Reports-CZVGJya7.js","/assets/RequestStateChip-BCNckk21.js","/assets/RichTextEditor-Dr5D-c6N.js","/assets/SaveState-6MWqaUcT.js","/assets/SdPanelSettings-CX8_Sctn.js","/assets/SearchInput-fVl315my.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-C9sf8TDa.js","/assets/ShiftDaily-Bb6NYkSA.js","/assets/ShiftTimes-DbQsnnye.js","/assets/SkuDetails-MKt3VWfK.js","/assets/SkuHistory-BHHU7tKT.js","/assets/Skus-BHlVqxHt.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-DW_tjUEq.js","/assets/Staff-CBtChbBn.js","/assets/StaffListAtCheck-BSXno4Se.js","/assets/StatusBadge-D7XoPVzM.js","/assets/StatusBandsModal-Dil6fDBb.js","/assets/TargetGoal-B5SCYhqA.js","/assets/Targets-vZFjmbl9.js","/assets/TaskerResults-BShO8Rym.js","/assets/TaskerSettings-DJDOOtF6.js","/assets/Tasks-DzgF6Qa3.js","/assets/TechAnalytics-LgzlBXBj.js","/assets/TechArchive-DBEC0aYO.js","/assets/TechCells-CbF6LU-n.js","/assets/TechEntry-B_Y-WqIz.js","/assets/TechJournal-BiKZd4sy.js","/assets/TechProblems-BdwK04fF.js","/assets/TechReport-D8jTSm1u.js","/assets/TechStandards-r_9Ijfye.js","/assets/TgProfile-C4pFS1eM.js","/assets/TimeWheelPicker-CN0YtUul.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-gENouF9l.js","/assets/TrelloAnalytics-BHlnk3Zp.js","/assets/TrelloSettings-mnyhot9p.js","/assets/TrendChart-CAf_Jvhv.js","/assets/TripleSpeedometer-BIbESVsd.js","/assets/Trudoyomkost-CXrP1G4g.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BoRPa8et.js","/assets/UsersManagement-CtfbhcCr.js","/assets/VerifixPage-Du04QYcQ.js","/assets/VerifixParity-BHunvpNA.js","/assets/VfxApiMap-KiXIXjf3.js","/assets/VfxDictionaries-k-UcAorc.js","/assets/VfxEmployees-ByMQAg9a.js","/assets/VfxHrMoves-BVM_BGPq.js","/assets/VfxJobs-C3phM-Lt.js","/assets/VfxPhoto-BtqKElRt.js","/assets/VfxShifts-5f_6s9F6.js","/assets/VfxState-Bzl7gxEr.js","/assets/VfxTimebooks-CRIiEwcv.js","/assets/VfxTimesheet-oS_d8Bfj.js","/assets/WatchProgress-CmWiCu2f.js","/assets/WebLogin-C-_Xg3RE.js","/assets/WorkersAttendance-CUpOYPdZ.js","/assets/WorkersComposition-CWLnwmOq.js","/assets/WorkersMovements-Bj3-6hW3.js","/assets/WorkersPage-f-11L1_Q.js","/assets/Zagruzka-Bu4c4N-1.js","/assets/ZagruzkaCell-CMCsC_vg.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CtCG9NQJ.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-tTczxkUB.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BhJs7h0W.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DVL_RVAV.js","/assets/broadcastTree-CmhJ6sq4.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-B7YYQgSc.js","/assets/categories-C35tJtfV.js","/assets/cellMoveRefusal-Bbv8uAfG.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DciGqV_7.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DEMnotYl.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-DWJm35AO.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C1pQmgnE.js","/assets/index-sxHqsfPq.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-nEgd4yex.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BonN7-O2.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-uWVkVTg_.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-pwX2Wioe.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-0lx07VHg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BE0mfCp9.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-B83quOWT.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BJgQQnfq.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DBhhvvPh.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CmTZnQVy.js","/assets/useMutation-Dp9k8C6X.js","/assets/useOpenParam-B35Rh5L3.js","/assets/useStatusBands-CbB47QiM.js","/assets/useUrlScope-kq9ZYEPi.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Ci7Ov-PO.js","/assets/uz_cyrl-BK_SiP65.js","/assets/vfx-an0sCF1D.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BsgDuRCy.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
