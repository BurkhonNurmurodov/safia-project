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

const BUILD = "2026-12-07T08:39:32.658Z";
const PRECACHE = ["/","/assets/AdminPage-CDxmKnHB.js","/assets/AdminTabs-DndjRyvr.js","/assets/AiKeys-C3467e4j.js","/assets/AnalysisBoard-BKt7I81B.js","/assets/ApiAccess-CQymFX_A.js","/assets/AppLauncher-CD4iOEcF.js","/assets/Arc-B585OIsz.js","/assets/Assessment-CPbkEwhi.js","/assets/AssessmentGrade-DmBjtSrT.js","/assets/AssessmentList-DKuxi_DR.js","/assets/Assistant-Djyl7rGe.js","/assets/AttendanceCleanup-BeZCeMop.js","/assets/AttendanceUpload-BSlCiRrO.js","/assets/AuditTable-C1auBkFl.js","/assets/Audits-DmppngO6.js","/assets/BolimsModal-CxK9MQGi.js","/assets/Brak-DxUattyv.js","/assets/BrigadirProfile-jmxDmtr_.js","/assets/BrigadirsKpi-C8KtnXfa.js","/assets/Broadcast-aiAxeTGa.js","/assets/BroadcastReceivers-BsnlfJZt.js","/assets/BroadcastRecord-Lg3VZVhO.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-Bi_1gUd6.js","/assets/CategoryLegendModal-B63gpmG9.js","/assets/CellConcerns-PZUT6dfd.js","/assets/CellDetails-DGKgcodH.js","/assets/CellFormModal-Ch26_QB4.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-2w_EYWvL.js","/assets/Cells-G5z7vrwV.js","/assets/ColumnFilter-3zQtFyzD.js","/assets/ColumnsPicker-eBBUarIM.js","/assets/CommentsModal-4VWuyWgo.js","/assets/ComparisonTable-cZL_NnN4.js","/assets/Concerns-KA954cP9.js","/assets/ConcernsPieces-D3lRazqe.js","/assets/ContainerBolims-DvkWn9UH.js","/assets/ContainerFlow-CLT24SS7.js","/assets/ContainerTotalsCard-CAyQbi3M.js","/assets/Containers-BEfRTLZ6.js","/assets/CountStepper-L8so26yO.js","/assets/Daily-_qscrfDp.js","/assets/DataSources-DA0vIOJs.js","/assets/DataTable-BKIEG8wa.js","/assets/DateRangePicker-BkyhF3qu.js","/assets/DayReportView-Dws6vnM5.js","/assets/DayStepper-CbKHSmit.js","/assets/DayStrip-C5EZ949K.js","/assets/DbBackup-dnx21Tn1.js","/assets/Defects-DsMUrZ7l.js","/assets/DemoWorld-BT7U6ES6.js","/assets/DifferenceBreakdown-DKdK5MWc.js","/assets/DocAudit-BDpkq62_.js","/assets/DoneNoteModal-vJo8fAWF.js","/assets/Downtime-CXKxPQUL.js","/assets/Education-B7qpOP3a.js","/assets/EducationLesson-iDC2I1eu.js","/assets/EmptyState-CTWwmVMe.js","/assets/Equipment-D97QxCRQ.js","/assets/EquipmentClean-CAhR_DDf.js","/assets/Exam-BV9DoiuW.js","/assets/ExamAdmin-Cjv_7Y9K.js","/assets/Factories-Cgst8xOA.js","/assets/FactorySelect-CJO1qZj2.js","/assets/Gamification-BnaESHwK.js","/assets/GroupBadge-erQRwXE0.js","/assets/HeatmapChart-DjUOEA5Z.js","/assets/HourlyContainers-D1sIa9yF.js","/assets/IdleCell-DFEY3S__.js","/assets/IdleOwners-D4EER4SV.js","/assets/IdleSolutions-BdZtXlHx.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-BE4RgjiY.js","/assets/Kelish-Yuk6Els7.js","/assets/Kitchen-4arCjU4x.js","/assets/KpiBits-Cb5lNnPW.js","/assets/KpiDeltaCard-TFLz16nG.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-D21XVXZU.js","/assets/Layout-etIY1Gvs.js","/assets/LeaderAppeal-CKM4Yu7f.js","/assets/LeaderDailyTasks-RLGpC9Of.js","/assets/LeaderDayReport-Buh3BJQk.js","/assets/LeaderNotCounting-DEWqvEhv.js","/assets/LeaderTasksAdmin-B7LaMRpN.js","/assets/LeaderUnitReport-CuiD8H_C.js","/assets/Leaderboard-DkZ4kDOK.js","/assets/Leaders-BsvqovAC.js","/assets/LeadersKpi-CgEIGqDS.js","/assets/Lightbox-BWWclt_J.js","/assets/LiveOverview-lVrk4hoL.js","/assets/Login-CCujN8Ww.js","/assets/Logs-B16aE8VB.js","/assets/LostWorkers-CMmbOE0h.js","/assets/NotFound-CPLbX1AQ.js","/assets/Notifications-CpZ1fjd8.js","/assets/NotionTasks-0zQCxsEs.js","/assets/NotionTrackerSettings-Dhyw1_X6.js","/assets/Ontime-DKTB2pNh.js","/assets/OrgChart-L4p3nTRj.js","/assets/Ovens-BVEqg1cx.js","/assets/OvensSettings-byELgwyo.js","/assets/Overview-5OnCYs37.js","/assets/OwnerChip-DRvLH514.js","/assets/Pagination-C17TWEh2.js","/assets/People-CWsVjWyj.js","/assets/PerenaladkaFactTable-BrEqB_4V.js","/assets/Permissions-VM03BXDd.js","/assets/PersonCard-8k-zeFKg.js","/assets/PersonTile-BVMg9NPX.js","/assets/PlanFulfillment-D1YzBGvK.js","/assets/Production-DaCw7j4c.js","/assets/ProductionUpload-DsMgh-PM.js","/assets/Profile-B-4CKFoR.js","/assets/ProfileAvatar-BUQbvdI2.js","/assets/ProfilesManagement-AVxUqZ51.js","/assets/ProofCamera-C92nCBIU.js","/assets/ProofPhoto-DgHCZku-.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-CgN3zToU.js","/assets/RawRows-HAeBaRVw.js","/assets/Reports-DWPf50M-.js","/assets/RequestStateChip-DMj0PYHP.js","/assets/RichTextEditor-Cvm46TOZ.js","/assets/SaveState-aQjKvgpg.js","/assets/SdPanelSettings-CmysEPlM.js","/assets/SearchInput-B4q37ZHo.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SegmentedToggle-X5RbspaL.js","/assets/SetupTimes--9goc4zE.js","/assets/ShiftDaily-DF9J2eki.js","/assets/ShiftTimes-0eXv7YgD.js","/assets/SkuDetails-BKJlXSdT.js","/assets/SkuHistory-Jhol81k-.js","/assets/Skus-wEKVJNEL.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CGjUUsxl.js","/assets/Staff-Dy_IdrXp.js","/assets/StaffListAtCheck-K_8qlqMH.js","/assets/StatusBadge-CzU_kYAi.js","/assets/StatusBandsModal-DbSrUYpr.js","/assets/TargetGoal-DSvaFgfD.js","/assets/Targets-C061B_Ib.js","/assets/TaskerResults-DXk1oJFi.js","/assets/TaskerSettings-DTCyf_Y2.js","/assets/Tasks-7oe_DbD2.js","/assets/TechAnalytics-DP_2P2Yy.js","/assets/TechArchive-DZnnKpF1.js","/assets/TechCells-B6iAr3fd.js","/assets/TechEntry-PE-gqfxE.js","/assets/TechJournal-DvhqSswu.js","/assets/TechProblems-f7J4PSRj.js","/assets/TechReport-CUDSReq4.js","/assets/TechStandards-CB-hVdhC.js","/assets/TgProfile-CLiGbSB2.js","/assets/TimeWheelPicker-BT0sh_2r.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-CRlHCv1C.js","/assets/TrelloAnalytics-CwcpK3fE.js","/assets/TrelloSettings-CFaKQ5XR.js","/assets/TrendChart-BxbAGqrX.js","/assets/TripleSpeedometer-DUvxCJb8.js","/assets/Trudoyomkost-DTaFbOAT.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-R9Ij70KZ.js","/assets/UsersManagement-q68mCm-r.js","/assets/VerifixPage-DsyQZbAk.js","/assets/VerifixParity-COm8nX1c.js","/assets/VfxApiMap-C55ZgnRN.js","/assets/VfxDictionaries-Bia9DGdF.js","/assets/VfxEmployees-uGNbKsTr.js","/assets/VfxHrMoves-Cd-1GGDK.js","/assets/VfxJobs-Wj6AcaJ4.js","/assets/VfxPhoto-CAsr9qa7.js","/assets/VfxShifts-CyFkIrSf.js","/assets/VfxState-DEX9Hs-S.js","/assets/VfxTimebooks-D7v33cYK.js","/assets/VfxTimesheet-YZKDviYL.js","/assets/WatchProgress-CeYnpbQL.js","/assets/WebLogin-_jaCzwzg.js","/assets/WorkersAttendance-B1XgF3_o.js","/assets/WorkersComposition-CBQgUbf3.js","/assets/WorkersMovements-BpPzAext.js","/assets/WorkersPage-GUK2ipcE.js","/assets/Zagruzka-Dz5WfvS1.js","/assets/ZagruzkaCell-BMQI8mVD.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-D4GZN7-5.js","/assets/api-DY8b1hCV.js","/assets/appealTask-MX_LZ7M7.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-ByS4Qj-y.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-NGHpYuHI.js","/assets/broadcastTree-CojKq0vD.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-D_TMhjlj.js","/assets/categories-CSZUXgfH.js","/assets/cellMoveRefusal-D0AS2Tof.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CgIH8KGv.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DwA0SbTK.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BE0dqRwY.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DPPRwonk.css","/assets/index-Dxw1g0SL.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CE48GZhl.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-1J46AZ3g.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-onTg9eAR.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CzYKrNmL.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DD-1eufI.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DUZBHKzO.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DkkVnJJ8.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-omFbXu72.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-GCv6viR7.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D04k6uNi.js","/assets/useMutation-C77CSBBX.js","/assets/useOpenParam-BQehAQTO.js","/assets/useStatusBands-CmJGAR3M.js","/assets/useUrlScope-Bzq_oueb.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-DLoFVOoy.js","/assets/uz_cyrl-zKwG83YU.js","/assets/vfx-BkKdOrOI.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DwZTWOvj.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
