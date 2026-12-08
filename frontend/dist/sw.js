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

const BUILD = "2026-12-08T06:42:17.697Z";
const PRECACHE = ["/","/assets/AdminPage-NE2j7jwD.js","/assets/AdminTabs-BZWjx3be.js","/assets/AiKeys-dDfasU_3.js","/assets/AnalysisBoard-CrEWi2K1.js","/assets/ApiAccess-LFuk8f54.js","/assets/AppLauncher-CU3kavrE.js","/assets/Arc-UX00HY_2.js","/assets/Assessment-BxE1li4_.js","/assets/AssessmentGrade-Dh4SqHs8.js","/assets/AssessmentList-yR-1gk5_.js","/assets/Assistant-qeuJVhdT.js","/assets/AttendanceCleanup-BaI3rVeb.js","/assets/AttendanceUpload-FE73nNH3.js","/assets/AuditTable-BNCaAoWB.js","/assets/Audits-BTLODCR9.js","/assets/BolimsModal-CsuULuax.js","/assets/Brak-87hQQy8y.js","/assets/BrigadirProfile-C0OXxe5e.js","/assets/BrigadirsKpi-CKmCI16H.js","/assets/Broadcast-BiGhE6J3.js","/assets/BroadcastReceivers-Dx2vEMEv.js","/assets/BroadcastRecord-cqcilmRT.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-CAqF3ebR.js","/assets/CategoryLegendModal-bYTl4l-O.js","/assets/CellConcerns-B4jpzORW.js","/assets/CellDetails-B6Fb7LRy.js","/assets/CellFormModal-BFYFkP4U.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DpcXXfRF.js","/assets/Cells-CBFnsK5X.js","/assets/ColumnFilter-iQIi_YVo.js","/assets/ColumnsPicker-26tikUxS.js","/assets/CommentsModal-DznTHHzC.js","/assets/ComparisonTable-CdcSBHmv.js","/assets/Concerns-B861hKvB.js","/assets/ConcernsPieces-DEUER34L.js","/assets/ContainerBolims-DgJLzrnh.js","/assets/ContainerFlow-V5I67a9b.js","/assets/ContainerTotalsCard-D-nka_2R.js","/assets/Containers-DUQNU5_U.js","/assets/CountStepper-DRvE85x3.js","/assets/Daily-GvP2UnV7.js","/assets/DataSources-XoYLyrlF.js","/assets/DataTable-CeIFVJdj.js","/assets/DateRangePicker-CECpy8GK.js","/assets/DayReportView-CMJDwgZa.js","/assets/DayStepper-RBeS0Qvz.js","/assets/DayStrip-Ch6RIW3_.js","/assets/DbBackup-BFAhhaIb.js","/assets/Defects-BBzTCT8K.js","/assets/DemoWorld-C3cq20El.js","/assets/DifferenceBreakdown-XH8pgM8A.js","/assets/DocAudit-BM6vWonc.js","/assets/DoneNoteModal-BrNL-X2g.js","/assets/Downtime-CxpxAurs.js","/assets/Education-CwmMy3ZD.js","/assets/EducationLesson-D0lrXM1Y.js","/assets/EmptyState-CfP0UQbJ.js","/assets/Equipment-DZ8V5RYD.js","/assets/EquipmentClean-CNh6XVyq.js","/assets/Exam-B2vm2gC1.js","/assets/ExamAdmin-DwxeHlEI.js","/assets/Factories-BZHSD6KR.js","/assets/FactorySelect-CEj8I5OD.js","/assets/Gamification-1A9cKMSs.js","/assets/GroupBadge-CWGc_U9Q.js","/assets/HeatmapChart-BNbtNjK3.js","/assets/HourlyContainers-Nskh_O-E.js","/assets/IdleCell-9JUC_da9.js","/assets/IdleOwners-C-YfcupP.js","/assets/IdleSolutions-yVRzFZIO.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-mb5y4UKN.js","/assets/Kelish-CLh0rKCG.js","/assets/Kitchen-BD2_6SdU.js","/assets/KpiBits-3cguXlHV.js","/assets/KpiDeltaCard-DXiCaR2u.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CxzuH6w8.js","/assets/Layout-BJ0dIDLJ.js","/assets/LeaderAppeal-CKlfoCZC.js","/assets/LeaderDailyTasks-13TcIjNp.js","/assets/LeaderDayReport-DZvMVfUC.js","/assets/LeaderNotCounting-BqorAGyd.js","/assets/LeaderTasksAdmin-CziXva5Y.js","/assets/LeaderUnitReport-DBVeN8J4.js","/assets/Leaderboard-DzeqCMIG.js","/assets/Leaders-DYwJkgyn.js","/assets/LeadersKpi-WFL0KmwE.js","/assets/Lightbox-CJ7OkJMc.js","/assets/LiveOverview-Q7H21P52.js","/assets/Login-WptQq5Cx.js","/assets/Logs-D0E5b0is.js","/assets/LostWorkers-BhEWl17k.js","/assets/NotFound-4RHH3DVM.js","/assets/Notifications-Y2goVpBh.js","/assets/NotionTasks-FZ3goMth.js","/assets/NotionTrackerSettings---DmHikG.js","/assets/Ontime-BgNhax-r.js","/assets/OrgChart-DTF3Mkjn.js","/assets/Ovens-CjvdHkqV.js","/assets/OvensSettings-CMLjH6-u.js","/assets/Overview-C2G2LaTc.js","/assets/OwnerChip-qlIAaubQ.js","/assets/Pagination-DMpEDJ7F.js","/assets/People-UiGWqv3f.js","/assets/PerenaladkaFactTable-B34LHsJj.js","/assets/Permissions-W1LkdW8D.js","/assets/PersonCard-BGB8r8zC.js","/assets/PersonTile-CXrdJAPP.js","/assets/PlanFulfillment-B42Rozc9.js","/assets/Production-DQ7BYYt6.js","/assets/ProductionUpload-CGFCezP0.js","/assets/Profile-Be38bQf_.js","/assets/ProfileAvatar-CLojQsDV.js","/assets/ProfilesManagement-DCsAO8gY.js","/assets/ProofCamera-GozrTty5.js","/assets/ProofPhoto-DbHWbHHK.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-DKVHh4Bt.js","/assets/RawRows-DWDpVqlv.js","/assets/Reports-DwuwGClU.js","/assets/RequestStateChip-CWAWJRHt.js","/assets/RichTextEditor-DPHxs3XJ.js","/assets/SaveState-eEitVEo2.js","/assets/SdPanelSettings-DeWLzcFj.js","/assets/SearchInput-Ct7mQgq5.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-3zUBzBTD.js","/assets/ShiftDaily-DYluDB17.js","/assets/ShiftTimes-DfkpAnOB.js","/assets/SkuDetails-DcF6YdtN.js","/assets/SkuHistory-CzZO1n9m.js","/assets/Skus-D_xm_4mD.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BF9XMCH9.js","/assets/Staff-rDqdSQBn.js","/assets/StaffListAtCheck-DrFa6m_3.js","/assets/StatusBadge-BPrCDSxW.js","/assets/StatusBandsModal-CIFyiexm.js","/assets/TargetGoal-CULBJvJk.js","/assets/Targets-7n6CLmUh.js","/assets/TaskerResults-DkEpuajk.js","/assets/TaskerSettings-DH6n3OFT.js","/assets/Tasks-DpC1hcQL.js","/assets/TechAnalytics-Rmxe15Nh.js","/assets/TechArchive-CppXeFFZ.js","/assets/TechCells-CanvL6zF.js","/assets/TechEntry-BBEItbBZ.js","/assets/TechJournal-CNU-vbdu.js","/assets/TechProblems-CcSCHNvR.js","/assets/TechReport-ss3JixVn.js","/assets/TechStandards-DnjgA6Nl.js","/assets/TgProfile-M77y6LEP.js","/assets/TimeWheelPicker-B6shayGr.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-DDEp3wTA.js","/assets/TrelloAnalytics-wrp0JZNQ.js","/assets/TrelloSettings-B8NIEu6i.js","/assets/TrendChart-DANaz3PC.js","/assets/TripleSpeedometer-D1wCOvAd.js","/assets/Trudoyomkost-BaUatG61.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-3rvTbSDq.js","/assets/UsersManagement-CHqZdQgo.js","/assets/VerifixPage-EkzWR_XN.js","/assets/VerifixParity-D5OaGFpF.js","/assets/VfxApiMap-DAx3BabH.js","/assets/VfxDictionaries-B3reILNB.js","/assets/VfxEmployees-BX21GdSB.js","/assets/VfxHrMoves-B7s8jQhW.js","/assets/VfxJobs-CzyLm-cj.js","/assets/VfxPhoto-CqidcFeG.js","/assets/VfxShifts-D91xGiRM.js","/assets/VfxState-BBKQGBIy.js","/assets/VfxTimebooks-Cpqy7Qn5.js","/assets/VfxTimesheet-rN4QB6kN.js","/assets/WatchProgress-oASHAj5I.js","/assets/WebLogin-BGYgcbFE.js","/assets/WorkersAttendance-CUZZYvxt.js","/assets/WorkersComposition-Cg8wIG76.js","/assets/WorkersMovements-B9J9Z1n4.js","/assets/WorkersPage-CQ0jL_Wg.js","/assets/Zagruzka-FejjBg_I.js","/assets/ZagruzkaCell-C3IihDD_.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-FVCsbfgW.js","/assets/api-DY8b1hCV.js","/assets/appealTask-B4LM7mHx.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-C4pfUIuV.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DfVGQCgV.js","/assets/broadcastTree-CeEMuBLs.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-BTcu8d7S.js","/assets/categories-aHE67VSG.js","/assets/cellMoveRefusal-DFkVJ_DG.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Cloe4cEe.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C8p__oVg.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BJiy4ngL.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C8eGXfwK.js","/assets/index-DgrBAYJB.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BRMIB5V4.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-Dt-CQGiV.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DJn9eyb9.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CCG5_CE6.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CVHjZ0B2.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-PIQKU8DD.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CfnVOSbA.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BkrSeR4J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D4QIbNEV.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DKUVcqNY.js","/assets/useMutation-DrqH-Vpz.js","/assets/useOpenParam-DuB8OoW1.js","/assets/useStatusBands-KdUdoii_.js","/assets/useUrlScope-eNV1nizh.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Bo4ZWrF2.js","/assets/uz_cyrl-D3qIr9oG.js","/assets/vfx-B7yHltC9.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-v7somFn4.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
