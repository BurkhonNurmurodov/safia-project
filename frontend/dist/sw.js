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

const BUILD = "2026-12-08T09:22:07.204Z";
const PRECACHE = ["/","/assets/AdminPage-DN5fzXgE.js","/assets/AdminTabs-Dgj2LcGB.js","/assets/AiKeys-B6ncT-cH.js","/assets/AnalysisBoard-CHSbs8IO.js","/assets/ApiAccess-BmEV1YBQ.js","/assets/AppLauncher-YDTdebLZ.js","/assets/Arc-6aAkHhh8.js","/assets/Assessment-BnhqVkN6.js","/assets/AssessmentGrade-BImHnXrn.js","/assets/AssessmentList-nLaZeZW0.js","/assets/Assistant-C_dDlTFM.js","/assets/AttendanceCleanup-nVigDWcl.js","/assets/AttendanceUpload-oGmM4iX-.js","/assets/AuditTable-d50msiee.js","/assets/Audits-CRLIAgdf.js","/assets/BolimsModal-BIA849Je.js","/assets/Brak-DpiaiJgq.js","/assets/BrigadirProfile-DPYGUMDw.js","/assets/BrigadirsKpi-CqIpPlT_.js","/assets/Broadcast-lEv9LOc8.js","/assets/BroadcastReceivers-BDIVeye5.js","/assets/BroadcastRecord-Cbx1-Nj_.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-ihLb5L3Z.js","/assets/CategoryLegendModal-DNcrf799.js","/assets/CellConcerns-D9I0T5he.js","/assets/CellDetails-DG594k7t.js","/assets/CellFormModal-BYUQ9AKu.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DT8hrxgV.js","/assets/Cells-CKIf7wB2.js","/assets/ColumnFilter-y3XHWdm2.js","/assets/ColumnsPicker-DeP8vVWk.js","/assets/CommentsModal-HJDMwY3k.js","/assets/ComparisonTable-DL18eRFC.js","/assets/Concerns-xlxYvdtI.js","/assets/ConcernsPieces-BmOFoYXv.js","/assets/ContainerBolims-B6KVC2Yz.js","/assets/ContainerFlow-CbToUaFQ.js","/assets/ContainerTotalsCard-DQ8IoKrl.js","/assets/Containers-D3FIMPyR.js","/assets/CountStepper-BjHp9KJ6.js","/assets/Daily-DcXprYFu.js","/assets/DataSources-i5h3oUd1.js","/assets/DataTable-WChlAhxY.js","/assets/DateRangePicker-CbDPOxnK.js","/assets/DayReportView-ffF0alAk.js","/assets/DayStepper-DEewSoJ0.js","/assets/DayStrip-dug-aXpE.js","/assets/DbBackup-D3EacNzG.js","/assets/Defects-DdLNzp4K.js","/assets/DemoWorld-X56soFDr.js","/assets/DifferenceBreakdown-Cv2o8g9x.js","/assets/DocAudit-DsrqZFqU.js","/assets/DoneNoteModal-tO7FmH7J.js","/assets/Downtime-C0AMr22T.js","/assets/Education-uE11euWt.js","/assets/EducationLesson-BTzpgIz_.js","/assets/EmptyState-D97-oD3b.js","/assets/Equipment-un4mw4ZZ.js","/assets/EquipmentClean-D37BksTE.js","/assets/Exam-DAYHvkMb.js","/assets/ExamAdmin-BeH_TTyX.js","/assets/Factories-BAtHxFKP.js","/assets/FactorySelect-flOb1Yq8.js","/assets/Gamification-tYc3R-Uc.js","/assets/GroupBadge-C5O1hb9o.js","/assets/HeatmapChart-BKzPUwQn.js","/assets/HourlyContainers-BVLB0_UH.js","/assets/HubSettings-BUY_uX4v.js","/assets/IdleCell-CVVVSAZv.js","/assets/IdleOwners-Ce9ZMyvJ.js","/assets/IdleSolutions-BazpyiFU.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-BmhnAei8.js","/assets/Kelish-BwcLfhpE.js","/assets/Kitchen-CcQOvOiT.js","/assets/KpiBits-eOm9vfqr.js","/assets/KpiDeltaCard-DBkzEici.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DSDp_DZ-.js","/assets/Layout-DoLdSyKc.js","/assets/LeaderAppeal-D3SZr7Xr.js","/assets/LeaderDailyTasks-B0IiGoCJ.js","/assets/LeaderDayReport-Dd5WTioD.js","/assets/LeaderNotCounting-Rn71y2ND.js","/assets/LeaderTasksAdmin-BFHSSbnk.js","/assets/LeaderUnitReport-CRdOc9Op.js","/assets/Leaderboard-Br42P9nD.js","/assets/Leaders-DPcY64Gg.js","/assets/LeadersKpi-BJjHS5cR.js","/assets/Lightbox-Jx45YTWr.js","/assets/LiveOverview-BsRhjYIX.js","/assets/Login-DlI62jqw.js","/assets/Logs-BnMAtQH8.js","/assets/LostWorkers-y7znDU0s.js","/assets/NotFound-Dt3z1IU9.js","/assets/Notifications-DbpANjVP.js","/assets/NotionTasks-De2wdCNU.js","/assets/NotionTrackerSettings-DAfKFrTT.js","/assets/Ontime-B1aXSult.js","/assets/OrgChart-Bsa_wIL5.js","/assets/Ovens-DhNWFsbv.js","/assets/OvensSettings-CwqSJkd3.js","/assets/Overview-BqTN_A4c.js","/assets/OwnerChip-CzWiF94x.js","/assets/Pagination-DJJ78DEG.js","/assets/People-Cbc4pK_G.js","/assets/PerenaladkaFactTable-B0zujo03.js","/assets/Permissions-C__sDg2Q.js","/assets/PersonCard-D3HUYyBp.js","/assets/PersonTile-iG-1znrC.js","/assets/PlanFulfillment-X3YbYXHt.js","/assets/Production-BUf6BV7S.js","/assets/ProductionUpload-D-BlDNiL.js","/assets/Profile-CzrrBR2u.js","/assets/ProfileAvatar-DQ4P9K-9.js","/assets/ProfilesManagement-CPXU2uhT.js","/assets/ProofCamera-DlurJne8.js","/assets/ProofPhoto-DgS_Tfog.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BF2Cq9ED.js","/assets/RawRows-BdC9qBbT.js","/assets/Reports-FKzGoqmq.js","/assets/RequestStateChip-CMiB_2aS.js","/assets/RichTextEditor-D55iZ_J0.js","/assets/SaveState-BfVGpajI.js","/assets/SdPanelSettings-DX7StT8L.js","/assets/SearchInput-DIXX1R-n.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-CdLwpCup.js","/assets/ShiftDaily-C-84-e8y.js","/assets/ShiftTimes-DMOGpDoj.js","/assets/SkuDetails-CXLiCqpE.js","/assets/SkuHistory-B-UHy5gL.js","/assets/Skus-uLewAbEP.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DtPLnIVp.js","/assets/Staff-KmwPWX-d.js","/assets/StaffListAtCheck-DWQIALjI.js","/assets/StatusBadge-D3r0nzh8.js","/assets/StatusBandsModal-BrbYeFys.js","/assets/TargetGoal-BEpwsKoK.js","/assets/Targets-Ca0zkNZE.js","/assets/TaskerResults-CC1XKkcF.js","/assets/TaskerSettings-BzqGoXmO.js","/assets/Tasks-BXBOP6uO.js","/assets/TechAnalytics-B8yORMFi.js","/assets/TechArchive-DjjsYAzT.js","/assets/TechCells-CC4-0rme.js","/assets/TechEntry-CeidHRko.js","/assets/TechJournal-CbIWwR2O.js","/assets/TechProblems-DxFv7i5r.js","/assets/TechReport-Djiqh4Zd.js","/assets/TechStandards-jJzZCe5P.js","/assets/TgProfile-BCLb21as.js","/assets/TimeWheelPicker-C02vWmXM.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-B6zS6VNK.js","/assets/TrelloAnalytics-DssLFdP8.js","/assets/TrelloSettings-BzFBFJ5q.js","/assets/TrendChart-wa_O12jC.js","/assets/TripleSpeedometer-MxeyOKFs.js","/assets/Trudoyomkost-BGIfnEz2.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-B_AD-Y1-.js","/assets/UsersManagement-ZRjHwwIn.js","/assets/VerifixPage-CB7EtUgG.js","/assets/VerifixParity-BpfZHBgT.js","/assets/VfxApiMap-ILsBxgJb.js","/assets/VfxDictionaries-5xE7ol9N.js","/assets/VfxEmployees-N2UHfAX5.js","/assets/VfxHrMoves-WXoKTQkL.js","/assets/VfxJobs-RZuAhPUA.js","/assets/VfxPhoto-BiWraHsW.js","/assets/VfxShifts-BJLFy6Nz.js","/assets/VfxState-DnjkfZjI.js","/assets/VfxTimebooks-Cinas3_N.js","/assets/VfxTimesheet-eR8acmBx.js","/assets/WatchProgress-DgmcmgG4.js","/assets/WebLogin-LZ5_TATt.js","/assets/WorkersAttendance-BAes-eQe.js","/assets/WorkersComposition-uanQUJ45.js","/assets/WorkersMovements-CbQkJAAQ.js","/assets/WorkersPage-iDKqYmK4.js","/assets/Zagruzka-n3jm_Y3C.js","/assets/ZagruzkaCell-7jU7-N55.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-1sIS2yVI.js","/assets/api-DY8b1hCV.js","/assets/appealTask-BKC9-wfd.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Brh7bzTv.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Dv1Nq5og.js","/assets/broadcastTree-DXaApqsb.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-BY3UodED.js","/assets/categories-Czsv5zhm.js","/assets/cellMoveRefusal-kqp7zYnh.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DlpESOcF.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CaOftyZZ.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-DAhV6Fbi.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BYhUuJS3.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BtZmPlZ3.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-Bz0Q41nk.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CDsVdwRb.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CH_ICzDa.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-qI4JElDt.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-B146DLGl.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DTqLA8zd.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CScwCXDW.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DdtzLcJ4.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-C-6oRu3K.js","/assets/useMutation-BFS2UU3r.js","/assets/useOpenParam-wgtLM7GV.js","/assets/useStatusBands-CXE_fhXa.js","/assets/useUrlScope-C66uXFZ1.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-DjqOQdgd.js","/assets/uz_cyrl-zEhxeJP7.js","/assets/vfx-CWuVlHek.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-ByViGAFD.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
