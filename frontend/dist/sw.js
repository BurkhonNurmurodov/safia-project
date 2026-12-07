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

const BUILD = "2026-12-07T08:02:15.364Z";
const PRECACHE = ["/","/assets/AdminPage-D_qpXF-R.js","/assets/AdminTabs-DZpAIlrr.js","/assets/AiKeys-DIpv4R0Z.js","/assets/AnalysisBoard-CBWsE3gJ.js","/assets/ApiAccess-BHCB2OlE.js","/assets/AppLauncher-BWqIoDKK.js","/assets/Arc-D7YUbJLJ.js","/assets/Assessment-BmNaMsUR.js","/assets/AssessmentGrade-CTz04OkH.js","/assets/AssessmentList-DT7bIRgU.js","/assets/Assistant-C7UtPIDH.js","/assets/AttendanceCleanup-CS7aQEL5.js","/assets/AttendanceUpload-lcdOM_hx.js","/assets/AuditTable-CRBpjK9v.js","/assets/Audits-B8pyhUiJ.js","/assets/BolimsModal-Cz46v9nV.js","/assets/Brak-na8V7oZn.js","/assets/BrigadirProfile-CR12By0s.js","/assets/BrigadirsKpi-BCHP6qwP.js","/assets/Broadcast-Cos2gg2e.js","/assets/BroadcastReceivers-Cu7ezzJa.js","/assets/BroadcastRecord-BqyItOSs.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-C6sRPuGv.js","/assets/CategoryLegendModal-BjS41uyr.js","/assets/CellConcerns-Dec5zaUA.js","/assets/CellDetails-Cca3kJym.js","/assets/CellFormModal-xWq_O-LY.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-Ddvk2A8V.js","/assets/Cells-sj62Gj7n.js","/assets/ColumnFilter-DEPl0Rp-.js","/assets/ColumnsPicker-CKwV5KyD.js","/assets/CommentsModal-C5QZovcH.js","/assets/ComparisonTable-D5zdhQi-.js","/assets/Concerns-CHWsoSEU.js","/assets/ConcernsPieces-CY6FSNMb.js","/assets/ContainerBolims-3au3YFAp.js","/assets/ContainerFlow-DNZ6KgDt.js","/assets/ContainerTotalsCard-DS1U7BtB.js","/assets/Containers-DNYWRGxv.js","/assets/CountStepper-Nt1dbF9R.js","/assets/Daily-mS-nOrPq.js","/assets/DataSources-BUdhVvjr.js","/assets/DataTable-BKYdtcmZ.js","/assets/DateRangePicker-TN0q5N8M.js","/assets/DayReportView-iWjiXcuG.js","/assets/DayStepper-ByqV-tGX.js","/assets/DayStrip-CIJQ2-kH.js","/assets/DbBackup-DCzdnqKd.js","/assets/Defects-1zrKdvum.js","/assets/DemoWorld-fj4aca0x.js","/assets/DifferenceBreakdown-DKj1frAk.js","/assets/DocAudit-CtYrEK1T.js","/assets/DoneNoteModal-CtyaoX2S.js","/assets/Downtime-BmgqJxe3.js","/assets/Education-CQuWrJWq.js","/assets/EducationLesson-BuGMBm_C.js","/assets/EmptyState-DbCtetb5.js","/assets/Equipment-CSjIZoEj.js","/assets/EquipmentClean-SLJsJxK9.js","/assets/Exam-D1yO9m4v.js","/assets/ExamAdmin-CTcADZ-u.js","/assets/Factories-DGZkob04.js","/assets/FactorySelect-Dh6znuJx.js","/assets/Gamification-DkJkk5yQ.js","/assets/GroupBadge-CT25jgtp.js","/assets/HeatmapChart-BrcQ1JrG.js","/assets/HourlyContainers-DFVb_iI1.js","/assets/IdleCell-D4XYtO5r.js","/assets/IdleOwners-C_2iLeFj.js","/assets/IdleSolutions-B-OvT6xa.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BCfm2eh2.js","/assets/Kelish-Bft2VLG5.js","/assets/Kitchen-Uf-UJlx_.js","/assets/KpiBits-FtDuS2Zs.js","/assets/KpiDeltaCard-BwwCcRje.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BMECfUwg.js","/assets/LeaderAppeal-Cer-a0DY.js","/assets/LeaderDailyTasks-Db-ICeZD.js","/assets/LeaderDayReport-DQMuwRmK.js","/assets/LeaderNotCounting-C8zxAIEy.js","/assets/LeaderTasksAdmin-yMeN1xWy.js","/assets/LeaderUnitReport-BURQeeye.js","/assets/Leaderboard-CBCMuA-m.js","/assets/Leaders-88cBKW4g.js","/assets/LeadersKpi-CxcpX7EB.js","/assets/Lightbox-DLq16vCX.js","/assets/LiveOverview-BSaSmypw.js","/assets/Login-BVtHbkv7.js","/assets/Logs-HIE_LT28.js","/assets/LostWorkers-LcZ_Fa0W.js","/assets/NotFound-BJoZ35uQ.js","/assets/Notifications-DM_0nfEq.js","/assets/NotionTasks-CaKx-Yx3.js","/assets/NotionTrackerSettings-ppTQQASw.js","/assets/Ontime-BXa2ZdFh.js","/assets/OrgChart-DqBgtHj2.js","/assets/Ovens-BPup3pNy.js","/assets/OvensSettings-PboW0DTy.js","/assets/Overview-CvQ2CH7s.js","/assets/OwnerChip-5c5AHJnN.js","/assets/Pagination-yl4VqZSj.js","/assets/People-D5fGuZ1S.js","/assets/PerenaladkaFactTable-rZTxxXwX.js","/assets/Permissions-CxwPZKnX.js","/assets/PersonCard-KejuKIZ1.js","/assets/PersonTile-DIxuzkm7.js","/assets/PlanFulfillment-mbybPBAC.js","/assets/Production-BiMMv1qJ.js","/assets/ProductionUpload-5u6rmVKQ.js","/assets/Profile-DdEO8URS.js","/assets/ProfileAvatar-CUxonryA.js","/assets/ProfilesManagement-XvZiVyly.js","/assets/ProofCamera-Diqe53gv.js","/assets/ProofPhoto-BAXnGk8T.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-BuBsQhaZ.js","/assets/RawRows-DGcUY_5i.js","/assets/Reports-kTj4UMcn.js","/assets/RequestStateChip-BFPIv873.js","/assets/RichTextEditor-DKthpuWo.js","/assets/SaveState-w80QsXeO.js","/assets/SdPanelSettings-DGbDBl2m.js","/assets/SearchInput-DUeShMPB.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-BrwMq4rQ.js","/assets/ShiftDaily-BJ3pxFDe.js","/assets/ShiftTimes-C5zjb6NJ.js","/assets/SkuDetails-BZPFJyJy.js","/assets/SkuHistory-BY5ihsKU.js","/assets/Skus-DZUcJFu3.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-BN6c2mni.js","/assets/Staff-CE0zRBpI.js","/assets/StaffListAtCheck-Dkn2suPP.js","/assets/StatusBadge-Ymt5j87c.js","/assets/StatusBandsModal-Dkr7qTkW.js","/assets/TargetGoal-Da7W5Cl2.js","/assets/Targets-D-9RTM9z.js","/assets/TaskerResults-C51EMTlK.js","/assets/TaskerSettings-BunZS7Mk.js","/assets/Tasks-CYxbS5yq.js","/assets/TechAnalytics-Dq5_PBNE.js","/assets/TechArchive-Bxbnys4r.js","/assets/TechCells-DswjFT0F.js","/assets/TechEntry-Cb0GsUbL.js","/assets/TechJournal-DG8Z6TqH.js","/assets/TechProblems-BRMxiLR3.js","/assets/TechReport-BBKJLm1C.js","/assets/TechStandards-CQc3pvq-.js","/assets/TgProfile-T5FyMm8y.js","/assets/TimeWheelPicker-p6ChfL2p.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-Dwutr2Xi.js","/assets/TrelloAnalytics-T9E4H7Nv.js","/assets/TrelloSettings-CbuZW0bx.js","/assets/TrendChart-JPKdP-El.js","/assets/TripleSpeedometer-BU8P0lmo.js","/assets/Trudoyomkost-7zNxp3aI.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-D1qYzwwC.js","/assets/UsersManagement-BFtPYqLx.js","/assets/VerifixPage-TfsHRK3D.js","/assets/VerifixParity-B_-JSqXc.js","/assets/VfxApiMap-Cr-MdDvq.js","/assets/VfxDictionaries-BFuId5r5.js","/assets/VfxEmployees-CWaF2IlW.js","/assets/VfxHrMoves-t0N6rUHg.js","/assets/VfxJobs-BxDGfAm5.js","/assets/VfxPhoto-jJV5yzPV.js","/assets/VfxShifts-CMjv4pf4.js","/assets/VfxState-DIgCv2iH.js","/assets/VfxTimebooks-f1yd6Jji.js","/assets/VfxTimesheet-Bs7yrn3l.js","/assets/WatchProgress-DOcxZgoP.js","/assets/WebLogin-CQDnJx-W.js","/assets/WorkersAttendance-gTpFMHdw.js","/assets/WorkersComposition-C5HcO7QF.js","/assets/WorkersMovements-DahoZA7u.js","/assets/WorkersPage-C2gIIuxh.js","/assets/Zagruzka-C8yoCe9e.js","/assets/ZagruzkaCell-cRTXjGTk.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CtNGzgB5.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DlVQf_KA.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DC8ouhRq.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D6L1jLD0.js","/assets/broadcastTree-DHf1dGFv.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-B435R7TS.js","/assets/categories-4i5Pvp8j.js","/assets/cellMoveRefusal-DcDMtHcL.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-HaOSg3l9.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BYV0iQ7H.js","/assets/equipmentTryText-BpysoCh1.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-Cw2M_vQi.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BsA_WKTP.js","/assets/index-DPPRwonk.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CvbZTwfd.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DK2p9x51.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-_ycMdtkk.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CLowEhw2.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-D4iMUmDq.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BrkXtbjr.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DLNQN0wZ.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-_NSblxZA.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-HHGgU-bq.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-HTrmPSJB.js","/assets/useMutation-DnU-1vS6.js","/assets/useOpenParam-qvFD3oYj.js","/assets/useStatusBands-CfNZnP-M.js","/assets/useUrlScope-CtHlido4.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-BzvWtcaS.js","/assets/uz_cyrl-aAHchrJc.js","/assets/vfx-CLts3Y6v.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-nuGHb-tA.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
