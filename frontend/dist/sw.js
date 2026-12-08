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

const BUILD = "2026-12-08T10:56:02.591Z";
const PRECACHE = ["/","/assets/AdminPage-COYo8Zpd.js","/assets/AdminTabs-CDk3Sufr.js","/assets/AiKeys-EqR5q2HD.js","/assets/AnalysisBoard-DLUJr9HJ.js","/assets/ApiAccess-2l2mDYN4.js","/assets/AppLauncher-DIyR5MYo.js","/assets/Arc-D1GcgWZM.js","/assets/Assessment-G7s6FLS-.js","/assets/AssessmentGrade-DU3S56ZD.js","/assets/AssessmentList-yIDCxDOb.js","/assets/Assistant-CKqGh3oN.js","/assets/AttendanceCleanup-B1DKhB0U.js","/assets/AttendanceUpload-B39KnKiA.js","/assets/AuditTable-C3HSM1HX.js","/assets/Audits-BKn-w-e2.js","/assets/BolimsModal-B2FTfYSg.js","/assets/Brak-BmlwLnI5.js","/assets/BrigadirProfile-DzxaMKgu.js","/assets/BrigadirsKpi-DAXc9bHB.js","/assets/Broadcast-C0XB_mWI.js","/assets/BroadcastReceivers-CXLd8r75.js","/assets/BroadcastRecord-DgRLXaZi.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-Bs-zTSSd.js","/assets/CategoryLegendModal-BXw0thBB.js","/assets/CellConcerns-NI9DRqBb.js","/assets/CellDetails-BlIlvEx9.js","/assets/CellFormModal-CQjTAYCc.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-CLbEKuIj.js","/assets/Cells-DQYH00-v.js","/assets/ColumnFilter-DPDCs6I1.js","/assets/ColumnsPicker-CoSABplN.js","/assets/CommentsModal-C8I2OpLx.js","/assets/ComparisonTable--Iow9E5T.js","/assets/Concerns-B-52Kxjg.js","/assets/ConcernsPieces-P5bZh1Qc.js","/assets/ContainerBolims-Bg9--xxk.js","/assets/ContainerFlow-WJ8KyL0J.js","/assets/ContainerTotalsCard-DULAwtrL.js","/assets/Containers-BRi2Fstr.js","/assets/CountStepper-CkAU3mQW.js","/assets/Daily-DofWwwLR.js","/assets/DataSources-CLI86jNl.js","/assets/DataTable-9DV0HLLK.js","/assets/DateRangePicker-Cf7sdhZ2.js","/assets/DayReportView-CnmsDvLc.js","/assets/DayStepper-DwsLXIn7.js","/assets/DayStrip-J6N5Nr2A.js","/assets/DbBackup-D8gxAFrj.js","/assets/Defects-CP_FEHTQ.js","/assets/DemoWorld-mVmiUnpH.js","/assets/DifferenceBreakdown-CBji6gJv.js","/assets/DocAudit-CTM_ma0P.js","/assets/DoneNoteModal-qyQiwYdR.js","/assets/Downtime-1DvwMh7o.js","/assets/Education-BQacRfKO.js","/assets/EducationLesson-AHrMMrs_.js","/assets/EmptyState-CoN1yPu-.js","/assets/Equipment-BUQUQFhe.js","/assets/EquipmentClean-CoAHBhiE.js","/assets/Exam-BnHDGqJF.js","/assets/ExamAdmin-B309aFuf.js","/assets/Factories-CcN9VJl8.js","/assets/FactorySelect-CyRPUH_t.js","/assets/Gamification-C3fwNUAM.js","/assets/GroupBadge-DQ-i65ZU.js","/assets/HeatmapChart-gcvcYa_p.js","/assets/HourlyContainers-B9hLfc7w.js","/assets/HubSettings-C5vnjLK8.js","/assets/HubTaskDetail-rbRI34p7.js","/assets/HubTasks-D25v4FXz.js","/assets/IdleCell-ChRHn_Fs.js","/assets/IdleOwners-Dbhxl3H7.js","/assets/IdleSolutions-uheaMUKx.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-C1d1I1og.js","/assets/Kelish-C-q0iaev.js","/assets/Kitchen-CHmh_xSV.js","/assets/KpiBits-DdTQdMgo.js","/assets/KpiDeltaCard-B_heT3bX.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CgcgX7hy.js","/assets/Layout-8ZZZOXLy.js","/assets/LeaderAppeal-CGOebqvR.js","/assets/LeaderDailyTasks-BhD50wNC.js","/assets/LeaderDayReport-JcnvWLH-.js","/assets/LeaderNotCounting-D9Vn1z99.js","/assets/LeaderTasksAdmin-BprE5UiR.js","/assets/LeaderUnitReport-T8XkT9Ir.js","/assets/Leaderboard-BjXviYNB.js","/assets/Leaders-CuESIcOW.js","/assets/LeadersKpi-6aUhwjWA.js","/assets/Lightbox-jF6TzTdx.js","/assets/LiveOverview-DRKYIBRT.js","/assets/Login-C0ynJ85I.js","/assets/Logs-DyStPqNg.js","/assets/LostWorkers-Dw5MjLeY.js","/assets/NotFound-FwMzq5rq.js","/assets/Notifications-BMuf-RSO.js","/assets/NotionTasks-Dx965o5q.js","/assets/NotionTrackerSettings-UAQjlz0Z.js","/assets/Ontime-BgkT0y-J.js","/assets/OrgChart-CZF_LLCc.js","/assets/Ovens-CDW8J9ek.js","/assets/OvensSettings-CosMrtfw.js","/assets/Overview-DCQU6iKN.js","/assets/OwnerChip-BZv6kVMb.js","/assets/Pagination-s4AGbN2N.js","/assets/People-BT_eVjYa.js","/assets/PerenaladkaFactTable-DNOES6SB.js","/assets/Permissions-BN4qV7nj.js","/assets/PersonCard-C4nbjkAQ.js","/assets/PersonTile-C2VDLYUM.js","/assets/PlanFulfillment-DJxzl8Oa.js","/assets/Production-BXQMVNk4.js","/assets/ProductionUpload-B_DI3xZ2.js","/assets/Profile-B29M6Pa_.js","/assets/ProfileAvatar-Cno6brEE.js","/assets/ProfilesManagement-D9FZsQa7.js","/assets/ProofCamera-XheupwB-.js","/assets/ProofPhoto-Aq3nJ6Oi.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-D4D5ebdT.js","/assets/RawRows-DJTTDSVM.js","/assets/Reports-CfnkJ6q4.js","/assets/RequestStateChip-C3Vg_mg4.js","/assets/RichTextEditor-DUGOj-0y.js","/assets/SaveState-D1Ko4pLL.js","/assets/SdPanelSettings-Dw52j1Iy.js","/assets/SearchInput-D1sD-yGJ.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-Ngf-7LTs.js","/assets/ShiftDaily-DSV-Zr2g.js","/assets/ShiftTimes-CdUDo3uM.js","/assets/SkuDetails-CID8PD4f.js","/assets/SkuHistory-DDxtFd7r.js","/assets/Skus-D6oz6pf3.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CD46T8Wz.js","/assets/Staff-BNXR3zIx.js","/assets/StaffListAtCheck-riDcX1oN.js","/assets/StatusBadge-BfqkHK63.js","/assets/StatusBandsModal-Crj3OxpX.js","/assets/TargetGoal-CFRqf57H.js","/assets/Targets-HnHNs7Gr.js","/assets/TaskerResults-DZ_yEwoW.js","/assets/TaskerSettings-CoQUWtMx.js","/assets/Tasks-xRpb6H0F.js","/assets/TechAnalytics-B6fCgiIS.js","/assets/TechArchive-DmBqh3wk.js","/assets/TechCells-CUl31Nmu.js","/assets/TechEntry-CjsNpSG5.js","/assets/TechJournal-CxmL5BPr.js","/assets/TechProblems-CRKaftI2.js","/assets/TechReport-Bs7fuZ3d.js","/assets/TechStandards-DLcCThOb.js","/assets/TgProfile-D2zSLrRL.js","/assets/TimeWheelPicker-CHOaOCga.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-CmWiTV6v.js","/assets/TrelloAnalytics-CBz1dErX.js","/assets/TrelloSettings-BqKElivo.js","/assets/TrendChart-TX4BedW8.js","/assets/TripleSpeedometer-B3F4eFzY.js","/assets/Trudoyomkost-C_xfhxcV.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-CJ4p8uzJ.js","/assets/UsersManagement-k2KYIAus.js","/assets/VerifixPage-8E3chd6p.js","/assets/VerifixParity-nTMTtZI0.js","/assets/VfxApiMap-DgieNyGv.js","/assets/VfxDictionaries-DD8wiQGC.js","/assets/VfxEmployees-D639rT_H.js","/assets/VfxHrMoves-D7ttab-u.js","/assets/VfxJobs-D4t8jUYX.js","/assets/VfxPhoto-UFoR0ShH.js","/assets/VfxShifts-Bw-OLqT_.js","/assets/VfxState-D3kXp2Iw.js","/assets/VfxTimebooks-BufQKYt8.js","/assets/VfxTimesheet-2f9hZtqd.js","/assets/WatchProgress-CixI3_6Z.js","/assets/WebLogin-BAc3fFEa.js","/assets/WorkersAttendance-DGYecox5.js","/assets/WorkersComposition-8Va79MDF.js","/assets/WorkersMovements-BDfvWWUB.js","/assets/WorkersPage-CiLjYca_.js","/assets/Zagruzka-DVDfDcK2.js","/assets/ZagruzkaCell-DnKeXFNs.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-GJIlyLdw.js","/assets/api-DY8b1hCV.js","/assets/appealTask-BQv5sk3K.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DJEBa_Ra.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DjJPo6bR.js","/assets/broadcastTree-BvutMsBz.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-j9xV7qG6.js","/assets/categories-BQIwKtKN.js","/assets/cellMoveRefusal-DgDwhEDH.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-AW5mk3m-.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BSScD0WS.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-mbt7poBM.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-D8v8V0AK.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BIOd8cX4.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-xbYYrDfI.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-sWDqZ5Lx.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DdgByhbM.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CHE0uirf.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CYUMf1UF.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Co-tK97q.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-B9I1rdCU.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-eOPnXtv8.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BKGTz_in.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BsaSvrVn.js","/assets/useMutation-xe2Njpw-.js","/assets/useOpenParam-CTHdN9Sg.js","/assets/useStatusBands-C3Kfbg9g.js","/assets/useUrlScope-BlKo1NJZ.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Vz9mel-y.js","/assets/uz_cyrl-B0lE4Dj4.js","/assets/vfx-DyBsa0vP.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-bpBeuIRd.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
