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

const BUILD = "2026-12-04T09:24:53.978Z";
const PRECACHE = ["/","/assets/AdminPage-BT-8Xu4R.js","/assets/AdminTabs-B1fy5vgv.js","/assets/AiKeys-Bn9uITde.js","/assets/AnalysisBoard-CDrMcEzN.js","/assets/ApiAccess-COvJKTAZ.js","/assets/AppLauncher-B5oH00h1.js","/assets/Arc-BaXqwNhl.js","/assets/Assessment-DAMS_IjL.js","/assets/AssessmentGrade-p_V0kUvb.js","/assets/AssessmentList-DR-DntnO.js","/assets/Assistant-B0e5Lnpc.js","/assets/AttendanceCleanup-WrfEkrLR.js","/assets/AttendanceUpload-B3GS5DDT.js","/assets/AuditTable-De22jFQj.js","/assets/Audits-Dui2ZvBq.js","/assets/BolimsModal-BtCcV-DE.js","/assets/BrigadirProfile-COq5AcyI.js","/assets/BrigadirsKpi-Bh-k8lSB.js","/assets/Broadcast-SGGZlMeY.js","/assets/BroadcastReceivers-DQ_wpgCg.js","/assets/BroadcastRecord-CjNv4xk8.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CgV7EHa_.js","/assets/CategoryLegendModal-Rcj-O_VV.js","/assets/CellConcerns-DWIxicF8.js","/assets/CellDetails-CdYvB7l5.js","/assets/CellFormModal-erSxGudc.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-Bm9iYcPu.js","/assets/Cells-DaVIvf0A.js","/assets/ColumnFilter-BEwtfbm9.js","/assets/ColumnsPicker-qWgjt2ed.js","/assets/CommentsModal-DNl9-Xvq.js","/assets/ComparisonTable-D28l5KjG.js","/assets/Concerns-nJVKsAD0.js","/assets/ConcernsPieces-DaZDBA7y.js","/assets/ContainerBolims-Bk3wTRbk.js","/assets/ContainerFlow-BM3K4xZN.js","/assets/ContainerTotalsCard-BD7PtCpZ.js","/assets/Containers-JDcK5F2P.js","/assets/CountStepper-DG57jtMl.js","/assets/Daily-7TfGAQLr.js","/assets/DataSources-CAyTb8lF.js","/assets/DataTable-FZD0D9J3.js","/assets/DateRangePicker-BDpOp_PY.js","/assets/DayReportView-111I-wEa.js","/assets/DayStepper-Pu2ZmeE_.js","/assets/DayStrip-DLOb5FUm.js","/assets/DbBackup-DApyZqUO.js","/assets/Defects-DOQHUEaV.js","/assets/DemoWorld-Dax38nLm.js","/assets/DifferenceBreakdown-qBWnEQIN.js","/assets/DocAudit-DxPcPoYZ.js","/assets/DoneNoteModal-C06bi_xw.js","/assets/Downtime-CTVaFhSF.js","/assets/Education-48Bj4qin.js","/assets/EducationLesson-D8ua_IVW.js","/assets/EmptyState-vPQWCH49.js","/assets/Equipment-DTR3ei90.js","/assets/Exam-BNnS4NiG.js","/assets/ExamAdmin-NhKR9t45.js","/assets/Factories-KEDhUncm.js","/assets/FactorySelect-BA-aNqZ5.js","/assets/Gamification-CVWRWxHK.js","/assets/GroupBadge-BReLjj6R.js","/assets/HeatmapChart-aIQCxC66.js","/assets/HourlyContainers-CQXIODVP.js","/assets/IdleCell-DyZ4vMWF.js","/assets/IdleOwners-BRLwBRHj.js","/assets/IdleSolutions-DgKNkvtu.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BHE4km9v.js","/assets/Kelish-BkQok60i.js","/assets/Kitchen-CXD8FMCb.js","/assets/KpiBits-nX88-zLX.js","/assets/KpiDeltaCard-Bmpr_Fst.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-gbQkW-1J.js","/assets/LeaderAppeal-BsW-nOga.js","/assets/LeaderDailyTasks-CiZIZqwm.js","/assets/LeaderDayReport-Cjr_ou-S.js","/assets/LeaderNotCounting-BEYStKgd.js","/assets/LeaderTasksAdmin-DN3s1JG3.js","/assets/LeaderUnitReport-DQS1A_Hy.js","/assets/Leaderboard-DZxR2pIO.js","/assets/Leaders-CO8lEyYj.js","/assets/LeadersKpi-COHTKUmd.js","/assets/Lightbox-BSMPSZm6.js","/assets/LiveOverview-COLEF6Ck.js","/assets/Login-DUyMl1Ou.js","/assets/Logs-c9prkwb2.js","/assets/LostWorkers-DqLASKwy.js","/assets/NotFound-BDUylpFP.js","/assets/Notifications-DTqBSqis.js","/assets/NotionTasks-ClgqFL34.js","/assets/NotionTrackerSettings-B_CfIIHj.js","/assets/Ontime-CTaiL6TM.js","/assets/OrgChart-7Fhx9TBM.js","/assets/Ovens-BIhnW9hs.js","/assets/OvensSettings-xrib3NNR.js","/assets/Overview-DB3QTb_a.js","/assets/OwnerChip-DkOgeY2k.js","/assets/Pagination-BFAwO5ca.js","/assets/People-pHoPnbdu.js","/assets/PerenaladkaFactTable-CqyhnpT5.js","/assets/Permissions-DYdsbZHA.js","/assets/PersonCard-RiGeTmm5.js","/assets/PersonTile-Ck0Sa5aH.js","/assets/PlanFulfillment-DaLiK0R4.js","/assets/Production-EGzRwnTi.js","/assets/ProductionUpload-D0ziUYiv.js","/assets/Profile-o11gSPXp.js","/assets/ProfileAvatar-DQDuezWf.js","/assets/ProfilesManagement-Djt0e_5j.js","/assets/ProofCamera-DX-hzK23.js","/assets/ProofPhoto-BkC_4cNQ.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-CvF99Fku.js","/assets/RawRows-BNiLl2lY.js","/assets/Reports-Cxwa7u9X.js","/assets/RequestStateChip-BHmEumJG.js","/assets/RichTextEditor-Bt738EFZ.js","/assets/SaveState-DqFuHwUr.js","/assets/SdPanelSettings-Bm9ClId7.js","/assets/SearchInput-BB1eA7nh.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-BllTrV7N.js","/assets/ShiftDaily-C2YtHlFI.js","/assets/ShiftTimes-QTESnUvq.js","/assets/SkuDetails-wd85p3lY.js","/assets/SkuHistory-D3vcICW4.js","/assets/Skus-CznzyiT2.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-_liFQiQP.js","/assets/Staff-DnMi6MFd.js","/assets/StaffListAtCheck-Dsdff1Au.js","/assets/StatusBadge-BQNEq87-.js","/assets/StatusBandsModal-BIzE0NNq.js","/assets/TargetGoal-CEaIcGmG.js","/assets/Targets-Bk8omJcY.js","/assets/TaskerResults-2wgNs9l8.js","/assets/TaskerSettings-B26LrJLw.js","/assets/Tasks-7ORIp4OM.js","/assets/TechAnalytics-B6_8dwV1.js","/assets/TechArchive-CQar12Sd.js","/assets/TechEntry-CTYwS0Dt.js","/assets/TechJournal-O2nmokM3.js","/assets/TechProblems-DDzeTIc-.js","/assets/TechReport-Dr_P3IR2.js","/assets/TechStandards-Y0E1j3F8.js","/assets/TgProfile-BttIKDoI.js","/assets/TimeWheelPicker-2zka4Y35.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-BLZZMjcN.js","/assets/TrelloAnalytics-DQttoJYh.js","/assets/TrelloSettings-CcuWMNe1.js","/assets/TrendChart--2dzBR8c.js","/assets/TripleSpeedometer-D2a2-7lT.js","/assets/Trudoyomkost-BNsQrS-9.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-74hSfuIk.js","/assets/UsersManagement-B_ovkEW_.js","/assets/VerifixPage-D5dBQ3xE.js","/assets/VerifixParity-C0HDxx4b.js","/assets/VfxApiMap-CdCJJSgs.js","/assets/VfxDictionaries-BkB8dBe4.js","/assets/VfxEmployees-DOylXJVA.js","/assets/VfxHrMoves-tLE0bUS3.js","/assets/VfxJobs-kf0R0Xn7.js","/assets/VfxPhoto-CFrmNLsN.js","/assets/VfxShifts-C9LnvWU3.js","/assets/VfxState-C-pefdOF.js","/assets/VfxTimebooks-XED_Yp-E.js","/assets/VfxTimesheet--W_o9cBQ.js","/assets/WatchProgress-B7cEuKea.js","/assets/WebLogin-B35GDZ8v.js","/assets/WorkersAttendance-3jq_djNw.js","/assets/WorkersComposition-SbB_3hcr.js","/assets/WorkersMovements-DQM1kuiB.js","/assets/WorkersPage-_IFCwp_l.js","/assets/Zagruzka-H2sKi0Cw.js","/assets/ZagruzkaCell-DE1TrKby.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-2zLqPg9V.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DsbWs3Wg.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-yEy_xcAe.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Dahr4YEA.js","/assets/broadcastTree-zpjwElbE.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BzS0k8OV.js","/assets/categories-BWkPzyrY.js","/assets/cellMoveRefusal-TRdAyXcI.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-B6sgr43t.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-TOZ1YTWq.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-CQTzlquO.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BS12TRYW.js","/assets/index-nHJDmUmI.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DVbd_2NU.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DN4wpjEg.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-C4MXwLos.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BNhpKSOE.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-dgzxxpLe.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Bq7dzZo-.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DrifIR-F.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-0_t3sgKg.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-B0XDGRDU.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Dcp1DLwb.js","/assets/useMutation-CLf4nze7.js","/assets/useOpenParam-CPezmcRn.js","/assets/useStatusBands-BbfQFSEP.js","/assets/useUrlScope-BcWxZNNH.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-DAxZXy49.js","/assets/uz_cyrl-DOuJ_rJn.js","/assets/vfx-CWDu_63G.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Dnx8vW91.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
