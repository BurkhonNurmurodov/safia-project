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

const BUILD = "2026-12-08T11:03:50.775Z";
const PRECACHE = ["/","/assets/AdminPage-DGPziEE8.js","/assets/AdminTabs-GJvEQjzh.js","/assets/AiKeys-bSKOUAuQ.js","/assets/AnalysisBoard-7di7TXer.js","/assets/ApiAccess-oAJAhQUC.js","/assets/AppLauncher-DKfNYfRU.js","/assets/Arc-R_u2MuA3.js","/assets/Assessment-C2qecWq7.js","/assets/AssessmentGrade-CFXzGQgt.js","/assets/AssessmentList-CIHyXhoX.js","/assets/Assistant-DmVdwLsv.js","/assets/AttendanceCleanup-71C0RWZi.js","/assets/AttendanceUpload-BLuchUYo.js","/assets/AuditTable-BanMfbPc.js","/assets/Audits-CTdeyiVo.js","/assets/BolimsModal-CbrC9KKd.js","/assets/Brak-CYH5mmbO.js","/assets/BrigadirProfile-d1lnZ8xZ.js","/assets/BrigadirsKpi-BFm_ZGvS.js","/assets/Broadcast-DdLZPL1a.js","/assets/BroadcastReceivers-m5E04zP_.js","/assets/BroadcastRecord-Cg8kYnIA.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-CEY7mMQm.js","/assets/CategoryLegendModal-CgbeaUm3.js","/assets/CellConcerns-BNBRccKF.js","/assets/CellDetails-DXablBvB.js","/assets/CellFormModal-BtmSJuUt.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-C4BmS6hp.js","/assets/Cells-CxqSMz_z.js","/assets/ColumnFilter-D-v5yYzO.js","/assets/ColumnsPicker-C71KLJcW.js","/assets/CommentsModal-DEl1C0QE.js","/assets/ComparisonTable-DefaU22M.js","/assets/Concerns-B9jNElna.js","/assets/ConcernsPieces-CW3QxWIA.js","/assets/ContainerBolims-BgVuw8SH.js","/assets/ContainerFlow-C-VPKXjd.js","/assets/ContainerTotalsCard-D0HkuddF.js","/assets/Containers-D9b2-N4t.js","/assets/CountStepper-BPkT3PwX.js","/assets/Daily-CzoXhOZL.js","/assets/DataSources-vCDpRPmn.js","/assets/DataTable-DGLXipBk.js","/assets/DateRangePicker-DEuPkOMH.js","/assets/DayReportView--M3WCXQd.js","/assets/DayStepper-CQkWUjvc.js","/assets/DayStrip-X-y4Wg2X.js","/assets/DbBackup-DyYTif4G.js","/assets/Defects-CycGi78Z.js","/assets/DemoWorld-CFpnyxm5.js","/assets/DifferenceBreakdown-DMojy8O-.js","/assets/DocAudit-BwF3oGDd.js","/assets/DoneNoteModal-D7hb2Dso.js","/assets/Downtime-C86oMoZe.js","/assets/Education-fRl8kVsO.js","/assets/EducationLesson-DGY60BJm.js","/assets/EmptyState-D8xC-ana.js","/assets/Equipment-D_MshMLm.js","/assets/EquipmentClean-7Q43b_uB.js","/assets/Exam-Bj1MqUG6.js","/assets/ExamAdmin-CQpwXg6q.js","/assets/Factories-Dr5o61Gk.js","/assets/FactorySelect-DXC9tRZz.js","/assets/Gamification-DJ_7RbVe.js","/assets/GroupBadge-Dq8Pg1vT.js","/assets/HeatmapChart-Dz4ea8Sr.js","/assets/HourlyContainers-Dsk8Ghu5.js","/assets/HubSettings-Fkm8Dqfa.js","/assets/HubTaskDetail-Co719txa.js","/assets/HubTasks-pJRSU_nC.js","/assets/IdleCell-ByD5uxFe.js","/assets/IdleOwners-BSJA-ubO.js","/assets/IdleSolutions-BstyoAnm.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-C28CoRMQ.js","/assets/Kelish-DvDFjrk6.js","/assets/Kitchen-CptDn_-t.js","/assets/KpiBits-BkMXWhpV.js","/assets/KpiDeltaCard-BaacKgjg.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DF3O-tmT.js","/assets/Layout-Dt36cqfL.js","/assets/LeaderAppeal-DXBOWUAU.js","/assets/LeaderDailyTasks-CqlRl5nN.js","/assets/LeaderDayReport-B_PWNBpU.js","/assets/LeaderNotCounting-CutzEDrn.js","/assets/LeaderTasksAdmin-CuurDQBG.js","/assets/LeaderUnitReport-CkEiOOvm.js","/assets/Leaderboard-745wK6i7.js","/assets/Leaders-BuWa9Wn0.js","/assets/LeadersKpi-Cu5WgTX6.js","/assets/Lightbox-BlbGd-Hq.js","/assets/LiveOverview-DJBoox2N.js","/assets/Login-RgMinZbQ.js","/assets/Logs-Crw4mz4Z.js","/assets/LostWorkers-CP5zlR7O.js","/assets/NotFound-Bfu56IWK.js","/assets/Notifications-L9auoaBh.js","/assets/NotionTasks-BYBJvR29.js","/assets/NotionTrackerSettings-D_0Qebfp.js","/assets/Ontime-6fpJ_8g-.js","/assets/OrgChart-DIX1y6g-.js","/assets/Ovens-p2JfyBDC.js","/assets/OvensSettings-CThtbAwF.js","/assets/Overview-CGJU1zWn.js","/assets/OwnerChip-C190OTNr.js","/assets/Pagination-DxrvlMzA.js","/assets/People-Cihlq5Eg.js","/assets/PerenaladkaFactTable-C4OGgCzg.js","/assets/Permissions-BXPlStWR.js","/assets/PersonCard-BsKE-CFv.js","/assets/PersonTile-diYE8gfs.js","/assets/PlanFulfillment-BkDtU79Y.js","/assets/Production-D3TdXLGi.js","/assets/ProductionUpload--H1Kw78s.js","/assets/Profile-DpO7_oPo.js","/assets/ProfileAvatar-D_Kwxtzs.js","/assets/ProfilesManagement-w64kxoHw.js","/assets/ProofCamera-EnzQG5lM.js","/assets/ProofPhoto-qxIie_Qb.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-cNRKnC17.js","/assets/RawRows-CBZk_Nr4.js","/assets/Reports-CfriC7U-.js","/assets/RequestStateChip-xJkzmVRs.js","/assets/RichTextEditor-Dssb_iFV.js","/assets/SaveState-DQze6rAN.js","/assets/SdPanelSettings-CESU51sg.js","/assets/SearchInput-CMn1imFi.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-BolHYB8y.js","/assets/ShiftDaily-BiMv9DOg.js","/assets/ShiftTimes-Dyv_E6d9.js","/assets/SkuDetails-PAcAK5Y2.js","/assets/SkuHistory--CDhMROH.js","/assets/Skus-C1ySuujK.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BulpDrUd.js","/assets/Staff-C_l38d1i.js","/assets/StaffListAtCheck-DwHdla_4.js","/assets/StatusBadge-Cv91Ji_i.js","/assets/StatusBandsModal-DNrP0yOY.js","/assets/TargetGoal-B4ZQmbUo.js","/assets/Targets-CWTo8QsT.js","/assets/TaskerResults-CQF3UZsl.js","/assets/TaskerSettings-DKnVVIcU.js","/assets/Tasks-vRoH7x7c.js","/assets/TechAnalytics-CD7mBGhO.js","/assets/TechArchive-BDje3p0C.js","/assets/TechCells-DejqTXjL.js","/assets/TechEntry-AlG58aGa.js","/assets/TechJournal-D4v1-1mR.js","/assets/TechProblems-B9k5mh1o.js","/assets/TechReport-DaPZ506e.js","/assets/TechStandards-Bju2s9zz.js","/assets/TgProfile-Yt5MgZLI.js","/assets/TimeWheelPicker-CtSWa2hi.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-DE6YwCtn.js","/assets/TrelloAnalytics-DcC-BmyS.js","/assets/TrelloSettings-Df4_EE8k.js","/assets/TrendChart-PMPwOZhW.js","/assets/TripleSpeedometer-C49Vf0Ey.js","/assets/Trudoyomkost-CeWbJHBd.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-DsfgiFiA.js","/assets/UsersManagement-D4jK9FkT.js","/assets/VerifixPage-CuHljsYh.js","/assets/VerifixParity-D1du0Jac.js","/assets/VfxApiMap-Cii8jHkE.js","/assets/VfxDictionaries-D-dsLiIC.js","/assets/VfxEmployees-BmECuiMZ.js","/assets/VfxHrMoves-BrTTjCci.js","/assets/VfxJobs-Deh0x0BR.js","/assets/VfxPhoto-BEi140LG.js","/assets/VfxShifts-B7aM5qsN.js","/assets/VfxState-BJATZu_0.js","/assets/VfxTimebooks-C6g5zXNw.js","/assets/VfxTimesheet-DMb109aa.js","/assets/WatchProgress-DQDsiBfS.js","/assets/WebLogin-DUwNeeed.js","/assets/WorkersAttendance-CyKrzds9.js","/assets/WorkersComposition-2h6hdTYx.js","/assets/WorkersMovements-P1Dtp1i-.js","/assets/WorkersPage-CVtS_8xN.js","/assets/Zagruzka-CLbqAPVX.js","/assets/ZagruzkaCell-TH8rE1_W.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BS6126Nx.js","/assets/api-DY8b1hCV.js","/assets/appealTask-BiMkmcgq.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DaR8mU9n.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DZDHVKCe.js","/assets/broadcastTree-EDUOT7mJ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-DG9f0Frf.js","/assets/categories-l7sm2IJl.js","/assets/cellMoveRefusal-623kCrk4.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-C1vx3xT2.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-d1WEX7z2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-DIvr5r2w.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-DUFEU44R.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-QruN4HHz.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-_YN2K1ai.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DgkRNB5i.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DZq_o_xV.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DubPxOUj.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CgbEzeQ1.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BBQwvU4j.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BUjqtWlN.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DmveZ-eF.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-C-hTUw7n.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BESZmfYt.js","/assets/useMutation-DgT8-K2M.js","/assets/useOpenParam-vNrT7OEY.js","/assets/useStatusBands-Cx_d5n1G.js","/assets/useUrlScope-C6-Q1ysw.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-nK_wEGVa.js","/assets/uz_cyrl-CdK5ipxv.js","/assets/vfx-CD2ILWED.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CKAZyS5C.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
