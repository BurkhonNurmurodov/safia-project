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

const BUILD = "2026-12-08T09:02:51.428Z";
const PRECACHE = ["/","/assets/AdminPage-DXCZ-NaA.js","/assets/AdminTabs-DYMnC-kl.js","/assets/AiKeys-hNTOk6zq.js","/assets/AnalysisBoard-D4rFsueM.js","/assets/ApiAccess-BmyUeoX1.js","/assets/AppLauncher-W9Ztz6Th.js","/assets/Arc-CCCT4428.js","/assets/Assessment-D_wM6Af0.js","/assets/AssessmentGrade-Cgf5G70V.js","/assets/AssessmentList-B0Exz0AT.js","/assets/Assistant-CkichI4B.js","/assets/AttendanceCleanup-TdGTmG30.js","/assets/AttendanceUpload-PyX2KoAG.js","/assets/AuditTable-C2Cc5fOg.js","/assets/Audits-w2aE0jH0.js","/assets/BolimsModal-OTwq07t-.js","/assets/Brak-DQjw4Itz.js","/assets/BrigadirProfile-CODUye5S.js","/assets/BrigadirsKpi-AQAiXxQA.js","/assets/Broadcast-BVqxDT5i.js","/assets/BroadcastReceivers-CjlRGo65.js","/assets/BroadcastRecord-B8yqW9iL.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-BAT_pQ76.js","/assets/CategoryLegendModal-yCH49FTU.js","/assets/CellConcerns-DzxnlxQZ.js","/assets/CellDetails-DpltKn7Q.js","/assets/CellFormModal-CLI-W_Mr.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DG9uRr88.js","/assets/Cells-LHWxegYB.js","/assets/ColumnFilter-5aBrF-xc.js","/assets/ColumnsPicker-DYsajKpx.js","/assets/CommentsModal-Cg1sPbzC.js","/assets/ComparisonTable-Cx9MINlo.js","/assets/Concerns-ClpYtCUH.js","/assets/ConcernsPieces-D5rt5WX2.js","/assets/ContainerBolims-Si4Nemcw.js","/assets/ContainerFlow-D7lHCDqb.js","/assets/ContainerTotalsCard-CYx-zX7_.js","/assets/Containers-BMHliVu2.js","/assets/CountStepper-DgY1BY7L.js","/assets/Daily-Bp1WaURg.js","/assets/DataSources-Dj72cor7.js","/assets/DataTable-DYIAMePW.js","/assets/DateRangePicker-BsEdyuk5.js","/assets/DayReportView-nVotG36s.js","/assets/DayStepper-dyxZe5K1.js","/assets/DayStrip-Bk0tCuV1.js","/assets/DbBackup-C1U0fXZB.js","/assets/Defects-DlnHCymm.js","/assets/DemoWorld-C90r8IZC.js","/assets/DifferenceBreakdown-B_3karqE.js","/assets/DocAudit-8ZQfCoV1.js","/assets/DoneNoteModal-BgzZ6AuE.js","/assets/Downtime-DW6FdECz.js","/assets/Education-BqMMATFE.js","/assets/EducationLesson-DSJ9wBkN.js","/assets/EmptyState-CIWm3vgU.js","/assets/Equipment-3K1vhwv0.js","/assets/EquipmentClean-RQsxJO24.js","/assets/Exam-CooBmqQG.js","/assets/ExamAdmin-lMrQq-CM.js","/assets/Factories-D_vLNe0F.js","/assets/FactorySelect-Cp5wUWNS.js","/assets/Gamification-CUaTA9l_.js","/assets/GroupBadge-CIIV7iYo.js","/assets/HeatmapChart-13Mm8-W5.js","/assets/HourlyContainers-BvoVbhu7.js","/assets/HubSettings-CTE_srIW.js","/assets/IdleCell-CUDTaW7S.js","/assets/IdleOwners-DB1iLPgN.js","/assets/IdleSolutions-D4NrMaUL.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-DCXqt00V.js","/assets/Kelish-jlnfGgCa.js","/assets/Kitchen-Bo31nYYm.js","/assets/KpiBits-uFqbNWmP.js","/assets/KpiDeltaCard-CN8XhFRx.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DEkRxEOX.js","/assets/Layout-D6ZfQH3Y.js","/assets/LeaderAppeal-CTCKYIl4.js","/assets/LeaderDailyTasks-BTvd6q2C.js","/assets/LeaderDayReport-v_hQH1mV.js","/assets/LeaderNotCounting-BGLvdB9P.js","/assets/LeaderTasksAdmin-p6VCpjKD.js","/assets/LeaderUnitReport-5eg8j8gh.js","/assets/Leaderboard-C78PvUKa.js","/assets/Leaders-BiQROJS9.js","/assets/LeadersKpi-BeLrI1Sj.js","/assets/Lightbox-9Avwy6Yc.js","/assets/LiveOverview-BuH0y6Ke.js","/assets/Login-CEoM66zb.js","/assets/Logs-CXyPU1SH.js","/assets/LostWorkers-Cf7R9Zjt.js","/assets/NotFound-BU73Q29B.js","/assets/Notifications-B04TZChO.js","/assets/NotionTasks-DdzxkMvg.js","/assets/NotionTrackerSettings-CA8xeKvA.js","/assets/Ontime-67k6dD7d.js","/assets/OrgChart-CNfDtuOm.js","/assets/Ovens-DzGRBUWe.js","/assets/OvensSettings-B33y-b_p.js","/assets/Overview-BX0p3pnZ.js","/assets/OwnerChip-BRz1IPaB.js","/assets/Pagination-By2pxxTI.js","/assets/People-lL7fBcSS.js","/assets/PerenaladkaFactTable-Bs4Ppw4x.js","/assets/Permissions-DZ3KsBs6.js","/assets/PersonCard-RgT2I0fW.js","/assets/PersonTile-CvBLqxRd.js","/assets/PlanFulfillment-DEmm34e0.js","/assets/Production-69SlWzWy.js","/assets/ProductionUpload-Te7R68c1.js","/assets/Profile-B76zuN2U.js","/assets/ProfileAvatar-DyyZDYgn.js","/assets/ProfilesManagement-nsHs1VmQ.js","/assets/ProofCamera-D0pHhmZ1.js","/assets/ProofPhoto-CB70Khjo.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-CM9RB9tQ.js","/assets/RawRows-DRvj0KmZ.js","/assets/Reports-DYxs6zgy.js","/assets/RequestStateChip-5MgqjwBw.js","/assets/RichTextEditor-Dqv75rgv.js","/assets/SaveState-RdxyQm7d.js","/assets/SdPanelSettings-D5wv89Vd.js","/assets/SearchInput-DFhQi1ZA.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-CyBXWWXO.js","/assets/ShiftDaily-DfVUpSKk.js","/assets/ShiftTimes-eTLryRoM.js","/assets/SkuDetails-CC1WZWCh.js","/assets/SkuHistory-Ca6DThpd.js","/assets/Skus-qeaEpb4N.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-D73hNBWI.js","/assets/Staff-A3v8BkVy.js","/assets/StaffListAtCheck-B11hXNHs.js","/assets/StatusBadge-CLqnNhqP.js","/assets/StatusBandsModal-DmHRin1P.js","/assets/TargetGoal-DO4d4SU6.js","/assets/Targets-CStxNzD0.js","/assets/TaskerResults-BAYfz1Bx.js","/assets/TaskerSettings-taCdC2S9.js","/assets/Tasks-DFO21IHo.js","/assets/TechAnalytics-Bj43AyWv.js","/assets/TechArchive-DZvx-vcl.js","/assets/TechCells-C_qc5gLb.js","/assets/TechEntry-DCJTObm7.js","/assets/TechJournal-G4EGlDPU.js","/assets/TechProblems-CtByLnrM.js","/assets/TechReport-DugGrDga.js","/assets/TechStandards-uLoi9J_0.js","/assets/TgProfile-BVze6WOJ.js","/assets/TimeWheelPicker-CMKV8PW5.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-B-7cGWly.js","/assets/TrelloAnalytics-CFDDJesZ.js","/assets/TrelloSettings-qWNofCxc.js","/assets/TrendChart-OznFrmY0.js","/assets/TripleSpeedometer-OEAqF1Dj.js","/assets/Trudoyomkost-BxiZHnHH.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-DdEkz14c.js","/assets/UsersManagement-COw5-0xC.js","/assets/VerifixPage-DXMOdZ3o.js","/assets/VerifixParity-BWBlKjO1.js","/assets/VfxApiMap-CpvYtPJ5.js","/assets/VfxDictionaries-DpeqTOnw.js","/assets/VfxEmployees-BJnnENGh.js","/assets/VfxHrMoves-DOOGFpfQ.js","/assets/VfxJobs-Bk0DbiVh.js","/assets/VfxPhoto-LE-YuW_O.js","/assets/VfxShifts-D-yGto4g.js","/assets/VfxState-D8HSRnAK.js","/assets/VfxTimebooks-CnXkCzmU.js","/assets/VfxTimesheet-CRM5_EWs.js","/assets/WatchProgress-DwRP9IfG.js","/assets/WebLogin-Cpc8_Tz6.js","/assets/WorkersAttendance-Du8vtwMT.js","/assets/WorkersComposition-CEbUvlFQ.js","/assets/WorkersMovements-BA_MsNX8.js","/assets/WorkersPage-LKqYeTQq.js","/assets/Zagruzka-CB8cl6rG.js","/assets/ZagruzkaCell-DfMa9dhi.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-Krk79DhA.js","/assets/api-DY8b1hCV.js","/assets/appealTask-BTt3hZx9.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-RRdj-oon.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-_4wC6-D7.js","/assets/broadcastTree-iNiD0OMh.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-DkFeoMYP.js","/assets/categories-Dqs48Thu.js","/assets/cellMoveRefusal-T0UNR2vZ.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-C7AZHaSp.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-dMORb9Up.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BgqQLOcx.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-Buvvhtrp.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D5XyBSr9.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BwCyYCNZ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DUwshbCY.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DmRPHF8o.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Hke-PtSR.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DEmTraSW.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BLVefvux.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-qotQYayI.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BadfZISt.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BHXwGz5c.js","/assets/useMutation-pGax28W4.js","/assets/useOpenParam-CC22Uw0m.js","/assets/useStatusBands-vtrT4d22.js","/assets/useUrlScope-C_2Q5RQX.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-4mlFoxwW.js","/assets/uz_cyrl-DcNPFyoL.js","/assets/vfx-DSi-ahtU.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-C2u9Rg5L.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
