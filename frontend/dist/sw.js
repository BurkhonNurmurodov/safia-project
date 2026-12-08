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

const BUILD = "2026-12-08T11:16:46.704Z";
const PRECACHE = ["/","/assets/AdminPage-5c9eeoO_.js","/assets/AdminTabs-Dl2NlBqE.js","/assets/AiKeys-CgMJD77K.js","/assets/AnalysisBoard-_D7ga4hi.js","/assets/ApiAccess-BoNiP8hX.js","/assets/AppLauncher-mPYJv3Im.js","/assets/Arc-B2C_GqYL.js","/assets/Assessment-tWxILMwD.js","/assets/AssessmentGrade-BNrZz6SV.js","/assets/AssessmentList-CpDN3JJI.js","/assets/Assistant-koSX1ZWQ.js","/assets/AttendanceCleanup-C9U8Ug-F.js","/assets/AttendanceUpload-BAV15fqB.js","/assets/AuditTable-DZ_S21fB.js","/assets/Audits-rbaqmxYz.js","/assets/BolimsModal-yzGLHwnp.js","/assets/Brak-BrxxoEgz.js","/assets/BrigadirProfile-DZpUeHaB.js","/assets/BrigadirsKpi-DYiXzoPg.js","/assets/Broadcast-B7NlcvNI.js","/assets/BroadcastReceivers-Dhbpfwb7.js","/assets/BroadcastRecord-DWuygcay.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-AURf6gjA.js","/assets/CategoryLegendModal-DH_uMG1J.js","/assets/CellConcerns-0vpRhsds.js","/assets/CellDetails-57272X2T.js","/assets/CellFormModal-BpS4sjtI.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DfFtWIw2.js","/assets/Cells-46BpuPo6.js","/assets/ColumnFilter-Dd3Cghy5.js","/assets/ColumnsPicker-BRZJvLhc.js","/assets/CommentsModal-DveYLP_z.js","/assets/ComparisonTable-CCbgbWMF.js","/assets/Concerns-C-2-v0C5.js","/assets/ConcernsPieces-DgL6TP59.js","/assets/ContainerBolims-DHWlo7PI.js","/assets/ContainerFlow-Bo_A3p_W.js","/assets/ContainerTotalsCard-BKetqX08.js","/assets/Containers-Cef8SA_k.js","/assets/CountStepper-HGdfoVkK.js","/assets/Daily-79CFqHYA.js","/assets/DataSources-D6UCIrK3.js","/assets/DataTable-tQ1aeNy2.js","/assets/DateRangePicker-CMpveHB6.js","/assets/DayReportView-CW9CHi10.js","/assets/DayStepper-a6o6IXec.js","/assets/DayStrip-BkVbnnE-.js","/assets/DbBackup-bHuudKag.js","/assets/Defects-Dfkz2kO8.js","/assets/DemoWorld-B4VJ0kR7.js","/assets/DifferenceBreakdown-SMzrqIFa.js","/assets/DocAudit-BCicoKj6.js","/assets/DoneNoteModal-B7rpmc7R.js","/assets/Downtime-DYm3SRIO.js","/assets/Education-CVUjjtNC.js","/assets/EducationLesson-JqhHgBdi.js","/assets/EmptyState-DpBnydzF.js","/assets/Equipment-BPYE1qo3.js","/assets/EquipmentClean-i8H5WT4L.js","/assets/Exam-DwyR0F6I.js","/assets/ExamAdmin-BuwZDB4G.js","/assets/Factories-DVWvtCDw.js","/assets/FactorySelect-lRXYUU9G.js","/assets/Gamification-B_toLThO.js","/assets/GroupBadge-DKd5oQA7.js","/assets/HeatmapChart-dWNuAXP5.js","/assets/HourlyContainers-DWKQwv9U.js","/assets/HubSettings-C9Pkgdtt.js","/assets/HubTaskDetail-vpLt-Y7L.js","/assets/HubTasks-BKaacFYQ.js","/assets/IdleCell-DULxh3v6.js","/assets/IdleOwners-DEEcREHW.js","/assets/IdleSolutions-BS5hft2F.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-Dvoswub9.js","/assets/Kelish-Crmm5hYZ.js","/assets/Kitchen-Cbbtt2is.js","/assets/KpiBits-C_XpAzDQ.js","/assets/KpiDeltaCard-COTAXOYv.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-B5Haj2Il.js","/assets/Layout-jXCe6kFE.js","/assets/LeaderAppeal-XFu4vhmd.js","/assets/LeaderDailyTasks-MevUMihV.js","/assets/LeaderDayReport-BMIHEeL5.js","/assets/LeaderNotCounting-8kkABgxu.js","/assets/LeaderTasksAdmin-DDMQkUpM.js","/assets/LeaderUnitReport-B3-rJe8h.js","/assets/Leaderboard-DnjVJ4d2.js","/assets/Leaders-C8izOYMZ.js","/assets/LeadersKpi-CEmUj3Jp.js","/assets/Lightbox-Cbc9yGeD.js","/assets/LiveOverview-K-GNoBYc.js","/assets/Login-C2sBm7r7.js","/assets/Logs-Cd0W6foK.js","/assets/LostWorkers-BRKqx3rn.js","/assets/NotFound-BsnkZBUe.js","/assets/Notifications-BvVdhNWB.js","/assets/NotionTasks-B2RWbNqK.js","/assets/NotionTrackerSettings-Bmrue5jT.js","/assets/Ontime-Bdoh7fwc.js","/assets/OrgChart-9Pnz4eT8.js","/assets/Ovens--0S9xIjs.js","/assets/OvensSettings-BWayfb_z.js","/assets/Overview-KpFK4l6Z.js","/assets/OwnerChip--XyIFGEK.js","/assets/Pagination-C_y1ca-2.js","/assets/People-DpyYy0g8.js","/assets/PerenaladkaFactTable-D4SjyqP9.js","/assets/Permissions-eQbTnFyC.js","/assets/PersonCard-Di6WSVgh.js","/assets/PersonTile-DKxpkC3e.js","/assets/PlanFulfillment-BkWiHHBS.js","/assets/Production-CTkA_2Pj.js","/assets/ProductionUpload-CCMFTgYN.js","/assets/Profile-DhOunFYt.js","/assets/ProfileAvatar-BdyLh0HQ.js","/assets/ProfilesManagement-BIsqEWrf.js","/assets/ProofCamera-OVpijC2W.js","/assets/ProofPhoto-BSK90foM.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-Q2LnjRYA.js","/assets/RawRows-CVqBlg-t.js","/assets/Reports-BCNGYGrn.js","/assets/RequestStateChip-D0gZLAWp.js","/assets/RichTextEditor-wmIBqJqc.js","/assets/SaveState-BTHlmZ_l.js","/assets/SdPanelSettings-Dnot8Ms9.js","/assets/SearchInput-CjWPXk20.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-D9tDJOBk.js","/assets/ShiftDaily-lPz4KtJS.js","/assets/ShiftTimes-CSCNLPQi.js","/assets/SkuDetails-D7afyC4-.js","/assets/SkuHistory-CKdbGU2n.js","/assets/Skus-Cao3PZaj.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CqQwsvA6.js","/assets/Staff-Ez6S7OqL.js","/assets/StaffListAtCheck-7xXlyOt1.js","/assets/StatusBadge-ZLTicPiy.js","/assets/StatusBandsModal-DFLMjZx9.js","/assets/TargetGoal-ByuOL-9N.js","/assets/Targets-S5Kt_Ara.js","/assets/TaskerResults-BBbDvApd.js","/assets/TaskerSettings-DIV4JS9v.js","/assets/Tasks-6l-bxVXX.js","/assets/TechAnalytics-CT_RwfSD.js","/assets/TechArchive-D926ID6-.js","/assets/TechCells-CDcASmGV.js","/assets/TechEntry-C-sHmtbx.js","/assets/TechJournal-DEh1Z4XD.js","/assets/TechProblems-C6hgE8FD.js","/assets/TechReport-DkvBR4bQ.js","/assets/TechStandards-AKgts5oN.js","/assets/TgProfile-CQB6rPai.js","/assets/TimeWheelPicker-BbcUQmXA.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-Ci6UjVd7.js","/assets/TrelloAnalytics-DyQ2jfkY.js","/assets/TrelloSettings-ChDGhXjM.js","/assets/TrendChart-D710opT1.js","/assets/TripleSpeedometer-D72bTcn-.js","/assets/Trudoyomkost-pub5CaBf.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-D4Xn11kX.js","/assets/UsersManagement-B_9JN0do.js","/assets/VerifixPage-DPKWg4Sl.js","/assets/VerifixParity-Bb0rerqh.js","/assets/VfxApiMap-B4KYsbq0.js","/assets/VfxDictionaries-DuTnDTOl.js","/assets/VfxEmployees-CyOblbjP.js","/assets/VfxHrMoves-BlbBAvG9.js","/assets/VfxJobs-CYaZwECa.js","/assets/VfxPhoto-DUUijUcu.js","/assets/VfxShifts-Cb2Ht7Uv.js","/assets/VfxState-7njZN943.js","/assets/VfxTimebooks-1z1rbW5_.js","/assets/VfxTimesheet-DAoirO_4.js","/assets/WatchProgress-ZEvfK0CF.js","/assets/WebLogin-CI8NTqcH.js","/assets/WorkersAttendance-Br-eOxc3.js","/assets/WorkersComposition-BC2QGiqP.js","/assets/WorkersMovements-_PxCdUs4.js","/assets/WorkersPage-BcT8f_tE.js","/assets/Zagruzka-Dzx8ZVgV.js","/assets/ZagruzkaCell-BvSTnglN.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-ZN6tYcuy.js","/assets/api-DY8b1hCV.js","/assets/appealTask-DR-lRmGV.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-C1zmNwe7.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-8O32rzJN.js","/assets/broadcastTree-Dhj-J63E.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-ChWrzriV.js","/assets/categories-ComJv1D6.js","/assets/cellMoveRefusal-C6lou8xh.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-D--Mi8b2.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-d1WEX7z2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BmlqMZBn.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-YWCmAZmQ.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-B1HYHh6i.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DCZTyAlC.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BhSwhFBs.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DlsP3r_D.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-wmTuoNUO.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CgbEzeQ1.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Dlh4lVi5.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DI4MONg9.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DmveZ-eF.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Da3PinGx.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BqkSAF_t.js","/assets/useMutation-B0AkDbI3.js","/assets/useOpenParam-D9GqSBj_.js","/assets/useStatusBands-Cup6NjO3.js","/assets/useUrlScope-B2T2iBPI.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-nK_wEGVa.js","/assets/uz_cyrl-CdK5ipxv.js","/assets/vfx-DqohsBD1.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-D92usVpp.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
