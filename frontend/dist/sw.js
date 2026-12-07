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

const BUILD = "2026-12-07T10:37:31.998Z";
const PRECACHE = ["/","/assets/AdminPage-DHAPZ4jd.js","/assets/AdminTabs-Bv5_0pD9.js","/assets/AiKeys-BCKnPtRa.js","/assets/AnalysisBoard-MkUB1IcI.js","/assets/ApiAccess-Cg5yBttV.js","/assets/AppLauncher-B3nS2HWk.js","/assets/Arc-BWfs7J2P.js","/assets/Assessment-DbGK9AqT.js","/assets/AssessmentGrade-DqexHDVT.js","/assets/AssessmentList-BszXlrsB.js","/assets/Assistant-DlOVUftL.js","/assets/AttendanceCleanup-Qu6xFwl5.js","/assets/AttendanceUpload-B6hqajEd.js","/assets/AuditTable-DPe6Ijli.js","/assets/Audits-DiySlqRZ.js","/assets/BolimsModal-Dd2zvBSv.js","/assets/Brak-BcynVK6z.js","/assets/BrigadirProfile-Y7JpIxup.js","/assets/BrigadirsKpi-D-xjjt2S.js","/assets/Broadcast-CKmXLva_.js","/assets/BroadcastReceivers-C42sJIAC.js","/assets/BroadcastRecord-Cc8HhixQ.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-B_8N0TJG.js","/assets/CategoryLegendModal-BXQQ7-in.js","/assets/CellConcerns-DEZs3cBh.js","/assets/CellDetails-wLQXXrOn.js","/assets/CellFormModal-BiBKo1x2.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-CmRfl-y2.js","/assets/Cells-zPKmmFAN.js","/assets/ColumnFilter-vPyN9Ltv.js","/assets/ColumnsPicker-jsp_6YoT.js","/assets/CommentsModal-Dkq4VXyQ.js","/assets/ComparisonTable-CcpwKt9J.js","/assets/Concerns-d9vx_jUC.js","/assets/ConcernsPieces-a8Yh7aUo.js","/assets/ContainerBolims-BxM64WLj.js","/assets/ContainerFlow-BxAK4NAb.js","/assets/ContainerTotalsCard-CZFqbXTU.js","/assets/Containers-BzAtqJ6x.js","/assets/CountStepper-CxC0HJCg.js","/assets/Daily-LF1nW_qN.js","/assets/DataSources-B4WVEUQP.js","/assets/DataTable-CvbzVVby.js","/assets/DateRangePicker-BZ7wWvQC.js","/assets/DayReportView-BDlQwzOR.js","/assets/DayStepper-DRIufxFj.js","/assets/DayStrip-K4w6ldKe.js","/assets/DbBackup-CPx-otm6.js","/assets/Defects-C2A6fmxS.js","/assets/DemoWorld-S43WDdKV.js","/assets/DifferenceBreakdown-CTZedt_C.js","/assets/DocAudit-DkfZfOOa.js","/assets/DoneNoteModal-WNnLCx4O.js","/assets/Downtime-DpSXrCKX.js","/assets/Education-t-Q2rz7c.js","/assets/EducationLesson-Cfssz9jl.js","/assets/EmptyState-DldNN2Fp.js","/assets/Equipment-DWDDNNmG.js","/assets/EquipmentClean-DL_4HtZ-.js","/assets/Exam-cbLVGyil.js","/assets/ExamAdmin-DWozBqLW.js","/assets/Factories-BBigbf9_.js","/assets/FactorySelect-CI-hFfzg.js","/assets/Gamification-B9CoaAQj.js","/assets/GroupBadge-DKjZ6ApA.js","/assets/HeatmapChart-To855lhe.js","/assets/HourlyContainers-uDfEh4XH.js","/assets/IdleCell-B0OHPm24.js","/assets/IdleOwners-BxKzHA-t.js","/assets/IdleSolutions-B9giCVKj.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-BpAuCzCB.js","/assets/Kelish-CpZo2bUt.js","/assets/Kitchen-CpcgOP59.js","/assets/KpiBits-DjlK1F_U.js","/assets/KpiDeltaCard-DYQ13uP5.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DSecGRCc.js","/assets/Layout-B2YK-F-1.js","/assets/LeaderAppeal-CpcURvsu.js","/assets/LeaderDailyTasks-DSlHd9w-.js","/assets/LeaderDayReport-CtKFajhF.js","/assets/LeaderNotCounting-CSzYqPVg.js","/assets/LeaderTasksAdmin-yd8Bh4Bk.js","/assets/LeaderUnitReport-tv2THorM.js","/assets/Leaderboard-psogXkaV.js","/assets/Leaders-CFYqZoM4.js","/assets/LeadersKpi-BoPi67jk.js","/assets/Lightbox-DF5dQsWv.js","/assets/LiveOverview-9TG65Oy1.js","/assets/Login-UrOALBmw.js","/assets/Logs-BZXdOeS9.js","/assets/LostWorkers-Bkjcl65W.js","/assets/NotFound-eGA_WO1K.js","/assets/Notifications-BlM6Br_6.js","/assets/NotionTasks-CO8ukhB0.js","/assets/NotionTrackerSettings-ClWqx2TQ.js","/assets/Ontime-D2vNvDOB.js","/assets/OrgChart-Bcrjt2nd.js","/assets/Ovens-hUZ5zyTO.js","/assets/OvensSettings-UQmvDrGY.js","/assets/Overview-bex0Oq10.js","/assets/OwnerChip-D4fxfaD5.js","/assets/Pagination-BmES1cbf.js","/assets/People-B-92C4p1.js","/assets/PerenaladkaFactTable-CbPx5Vqq.js","/assets/Permissions-j2lms4oB.js","/assets/PersonCard-Dmm8zON3.js","/assets/PersonTile-DPOG5lHe.js","/assets/PlanFulfillment-D6-O9KZc.js","/assets/Production-Bbb3eHwh.js","/assets/ProductionUpload-D6UEcs5C.js","/assets/Profile-q8JyPyhp.js","/assets/ProfileAvatar-B6rDPptT.js","/assets/ProfilesManagement-BoOCHn62.js","/assets/ProofCamera-Bc7ywQSS.js","/assets/ProofPhoto-BMoF0rrK.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-DS-KEcbw.js","/assets/RawRows-OTg9V-A2.js","/assets/Reports-B1XNIh4t.js","/assets/RequestStateChip-_MI1YFWN.js","/assets/RichTextEditor-CAZKN2ge.js","/assets/SaveState-BqMHHijo.js","/assets/SdPanelSettings-CqymWtdB.js","/assets/SearchInput-9r7M3xiY.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-CAKj8FJX.js","/assets/ShiftDaily-DhjEleUQ.js","/assets/ShiftTimes-BLFj1cJv.js","/assets/SkuDetails-BgyERGpH.js","/assets/SkuHistory-Bp6jpJsU.js","/assets/Skus-CUfB3hu4.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-OGtGyXj3.js","/assets/Staff-CS3Y3j_v.js","/assets/StaffListAtCheck-CQrTjCyU.js","/assets/StatusBadge-RymixuxM.js","/assets/StatusBandsModal-BC4oMNzv.js","/assets/TargetGoal-c9ylspYr.js","/assets/Targets-BVQpbEe_.js","/assets/TaskerResults-D-CpAbnC.js","/assets/TaskerSettings-CE1mJ6NS.js","/assets/Tasks-Bz6w-VAf.js","/assets/TechAnalytics-DcFTgfxc.js","/assets/TechArchive-B7yqCq2C.js","/assets/TechCells-B-EZyqss.js","/assets/TechEntry-CiN5M_OB.js","/assets/TechJournal-3iNNCsOD.js","/assets/TechProblems-DmA1gAj-.js","/assets/TechReport-CrFYHo39.js","/assets/TechStandards-BnZjAbpQ.js","/assets/TgProfile-Dw3hnC6r.js","/assets/TimeWheelPicker-BxNXUwRP.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-BA2IE8xC.js","/assets/TrelloAnalytics-3hUYPoeT.js","/assets/TrelloSettings-CohaV4uB.js","/assets/TrendChart-CL2OYInP.js","/assets/TripleSpeedometer-Xvm5xEFf.js","/assets/Trudoyomkost-CvD_ER_g.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-C4H1y4lX.js","/assets/UsersManagement-CGlHkDQY.js","/assets/VerifixPage-BO2hcOlo.js","/assets/VerifixParity-c0JtaoIO.js","/assets/VfxApiMap-Drkw-WDc.js","/assets/VfxDictionaries-CilLWudJ.js","/assets/VfxEmployees-CZ_6558K.js","/assets/VfxHrMoves-BpJRc66W.js","/assets/VfxJobs-Dd5goorF.js","/assets/VfxPhoto-BhfCui5_.js","/assets/VfxShifts-LS7_jg9N.js","/assets/VfxState-C7rawH5T.js","/assets/VfxTimebooks-XXw0clB6.js","/assets/VfxTimesheet-D4vrM-La.js","/assets/WatchProgress-DQ13mp1f.js","/assets/WebLogin-DVhLXlln.js","/assets/WorkersAttendance-cQrSGk6P.js","/assets/WorkersComposition-Cse24q3X.js","/assets/WorkersMovements-Cyf37bGt.js","/assets/WorkersPage-BwxF8vEk.js","/assets/Zagruzka-BZ3PdPj_.js","/assets/ZagruzkaCell-DG4mw1MR.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CFGdEGv7.js","/assets/api-DY8b1hCV.js","/assets/appealTask-DwjUpfAx.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DTV8Ol4s.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BLLhfiU0.js","/assets/broadcastTree-h75c1rmh.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CU1rGvOM.js","/assets/categories-DLoXb2kq.js","/assets/cellMoveRefusal-DHur-30R.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-UzcqMPpL.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BEmtdpWS.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-Crqtuydm.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BQYVN9_1.css","/assets/index-DZyRFAf9.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BfG38hax.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-D4X-gOqQ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CDxJdwhu.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DA6rj3DJ.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-4JtKozz1.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CnS18BZ6.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BAKVbUuR.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-JpkUdjBr.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-abrpntHb.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D03WoBGE.js","/assets/useMutation-DjZQVXdQ.js","/assets/useOpenParam-Dx7vFbnN.js","/assets/useStatusBands-DnrfrmPa.js","/assets/useUrlScope-CRM68r8q.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Bc94UwPt.js","/assets/uz_cyrl-BgGqNjdL.js","/assets/vfx-81rB6pGe.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DXp85Kd_.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
