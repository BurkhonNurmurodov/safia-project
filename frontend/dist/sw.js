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

const BUILD = "2026-12-09T04:21:43.648Z";
const PRECACHE = ["/","/assets/AdminPage-qGqAmirI.js","/assets/AdminTabs-PXT54WHo.js","/assets/AiKeys-CGJYWNx_.js","/assets/AnalysisBoard-Dei_7eCO.js","/assets/ApiAccess-BsiUbLCI.js","/assets/AppLauncher-Bru1nKmF.js","/assets/Arc-DSLjeoil.js","/assets/Assessment-NZKNof-E.js","/assets/AssessmentGrade-0aGcDUCt.js","/assets/AssessmentList-BW6RMiin.js","/assets/Assistant-CPgecHqz.js","/assets/AttendanceCleanup-D3Y4Tq3Y.js","/assets/AttendanceUpload-HxbnJYJX.js","/assets/AuditTable-yqvDdG7G.js","/assets/Audits-DezeUlCS.js","/assets/BolimsModal-BUqR7j6_.js","/assets/Brak-v_yNRCfZ.js","/assets/BrigadirProfile-DMF5YOyt.js","/assets/BrigadirsKpi-nR8a6Oyn.js","/assets/Broadcast-Bvit6SZc.js","/assets/BroadcastReceivers-DvkY5ZrP.js","/assets/BroadcastRecord-BiYCJbM2.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-DelVcxI8.js","/assets/CategoryLegendModal-DWuBOdxt.js","/assets/CellConcerns-D8j6U_Ar.js","/assets/CellDetails-D1CKDU_s.js","/assets/CellFormModal-CvD1I9_4.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-BVXi4Glp.js","/assets/Cells-DyUTV4uT.js","/assets/ColumnFilter-C9CxBN9O.js","/assets/ColumnsPicker-C1JDwonX.js","/assets/CommentsModal-D0nj2PC7.js","/assets/ComparisonTable-B7cG1kqD.js","/assets/Concerns-Ce9HKvBI.js","/assets/ConcernsPieces-DwBCAmmk.js","/assets/ContainerBolims-DERCQs3k.js","/assets/ContainerFlow-DQSCeJST.js","/assets/ContainerTotalsCard-DCnxbTtk.js","/assets/Containers-kq6aVOvq.js","/assets/CountStepper-DtfscGsv.js","/assets/Daily-DazmXlAh.js","/assets/DataSources-C0j5zdQr.js","/assets/DataTable-B_tD9Nbu.js","/assets/DateRangePicker-DIk8N_26.js","/assets/DayReportView-C0_9KTRc.js","/assets/DayStepper-uL4MO4Fj.js","/assets/DayStrip-DzelxLT0.js","/assets/DbBackup-DuhJxrRI.js","/assets/Defects-zRvk5pkN.js","/assets/DemoWorld-C-v-0WWT.js","/assets/DifferenceBreakdown-Cd2_uDw0.js","/assets/DocAudit-B-qkRJfI.js","/assets/DoneNoteModal-_Cn7MjXw.js","/assets/Downtime-D5_x0Bww.js","/assets/Education-DJlYa81O.js","/assets/EducationLesson-CSevgQAd.js","/assets/EmptyState-GKpN-jL6.js","/assets/Equipment-ByrMsGpG.js","/assets/EquipmentClean-DjGbd0OW.js","/assets/Exam-BjnV8hj6.js","/assets/ExamAdmin-Ehb__Kpr.js","/assets/Factories-CPZz2MVJ.js","/assets/FactorySelect-2pBaW-TO.js","/assets/Gamification-CeJBA6XM.js","/assets/GroupBadge-DPGMQCuH.js","/assets/HeatmapChart-CeAXGKD5.js","/assets/HourlyContainers-C-H9Fy-K.js","/assets/HubSettings-DiKgGMou.js","/assets/HubTaskDetail-DttDbjfI.js","/assets/HubTasks-Bfez9jbI.js","/assets/IdleCell-DSrysMtr.js","/assets/IdleOwners-DYEh8C3L.js","/assets/IdleSolutions-ZfyQN2G9.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-CI2wAC5n.js","/assets/Kelish-BlPDG1T4.js","/assets/Kitchen-8L-it7WL.js","/assets/KpiBits-BikfQmMZ.js","/assets/KpiDeltaCard-oxPwTlc_.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-frSMOxI1.js","/assets/Layout-Ds-mEMvm.js","/assets/LeaderAppeal-DckISOtq.js","/assets/LeaderDailyTasks-Dr2DxPJA.js","/assets/LeaderDayReport-DJMeoZmJ.js","/assets/LeaderNotCounting-DGTt7adT.js","/assets/LeaderTasksAdmin-CH-8DT9F.js","/assets/LeaderUnitReport-_N15dRgE.js","/assets/Leaderboard-DcZbwmJe.js","/assets/Leaders-DQ-U2G7k.js","/assets/LeadersKpi-Dgwm47K1.js","/assets/Lightbox-DfXpp6BJ.js","/assets/LiveOverview-C4Jy23c1.js","/assets/Login-CnI5Yi-E.js","/assets/Logs-DvVmlJAO.js","/assets/LostWorkers-Ddlr7A4l.js","/assets/NotFound-Obq0AoxY.js","/assets/Notifications-DXu0Hip6.js","/assets/NotionTasks-C_PIM60v.js","/assets/NotionTrackerSettings-DzYg94DJ.js","/assets/Ontime-Cq89Pmlf.js","/assets/OrgChart-CT8-hnZu.js","/assets/Ovens-ninGycPr.js","/assets/OvensSettings-Bw30cBCq.js","/assets/Overview-DywmKHo7.js","/assets/OwnerChip-BKiMBga8.js","/assets/Pagination-9Si4tG5b.js","/assets/People-BLabvbPw.js","/assets/PerenaladkaFactTable-Cpmle609.js","/assets/Permissions-D5L7sLRy.js","/assets/PersonCard-BxBz-Bux.js","/assets/PersonTile-D3XD8n4O.js","/assets/PlanFulfillment-B-ZEskvE.js","/assets/Production-4X2U8kKV.js","/assets/ProductionUpload-DrPruczB.js","/assets/Profile-DbhmI6Ze.js","/assets/ProfileAvatar-DLoFgdtG.js","/assets/ProfilesManagement-D0Oe1DxA.js","/assets/ProofCamera-BcrgfBVx.js","/assets/ProofPhoto-D_vDIwbp.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BHAPjTIX.js","/assets/RawRows-Ctagoqgq.js","/assets/Reports-DWrwFiPq.js","/assets/RequestStateChip-Bt0uGDNe.js","/assets/RichTextEditor-D316Dfgi.js","/assets/SaveState-CqEY-1wE.js","/assets/SdPanelSettings-DMpsYja0.js","/assets/SearchInput-DQSHh-ua.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DdQODAbX.js","/assets/ShiftDaily-BRY2r-CO.js","/assets/ShiftTimes-DYBibb_b.js","/assets/SkuDetails-Y1KdfQaa.js","/assets/SkuHistory-pibMg7q-.js","/assets/Skus-BGVD1V-d.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DaMrxhLC.js","/assets/Staff-zbrVQSv6.js","/assets/StaffListAtCheck-TOCZLDoO.js","/assets/StatusBadge-DjhdgPGZ.js","/assets/StatusBandsModal-Cfn9UelK.js","/assets/TargetGoal-DlvHbi-c.js","/assets/Targets-BMWatdb5.js","/assets/TaskerResults-d0xJjxJ-.js","/assets/TaskerSettings-Cn0YcR2m.js","/assets/Tasks-iRG--sp-.js","/assets/TechAnalytics-BZbqt01j.js","/assets/TechArchive-B--Kg1Cb.js","/assets/TechCells-BT7LHE9M.js","/assets/TechEntry-BZKOAGPa.js","/assets/TechJournal-0uKQ4k4s.js","/assets/TechProblems-COgspIHx.js","/assets/TechReport-ZNzeJfvE.js","/assets/TechStandards-BHPZ0BMG.js","/assets/TgProfile-C8c66rVv.js","/assets/TimeWheelPicker-B2HJ1-OY.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-BlnS9yM_.js","/assets/TrelloAnalytics-CUrTOtS6.js","/assets/TrelloSettings-om02mb-u.js","/assets/TrendChart-CLL0CmKk.js","/assets/TripleSpeedometer-DJ3C0OWf.js","/assets/Trudoyomkost-C_2IcwxG.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-B96aTaNe.js","/assets/UsersManagement-uowH7E5e.js","/assets/VerifixPage-DQkRsyZ-.js","/assets/VerifixParity-BI_nK7Qw.js","/assets/VfxApiMap-CQCyrGjH.js","/assets/VfxDictionaries-OkxA9Qga.js","/assets/VfxEmployees-Dh-AiNPf.js","/assets/VfxHrMoves-BHvWwDvr.js","/assets/VfxJobs-BwtY0B9S.js","/assets/VfxPhoto-BIAIYnw2.js","/assets/VfxShifts-DzrY2gpE.js","/assets/VfxState-B9JRj5Qv.js","/assets/VfxTimebooks-BGfXCj7c.js","/assets/VfxTimesheet-p-lgJ0Iz.js","/assets/WatchProgress-Cm88IitM.js","/assets/WebLogin-CUN9KBkK.js","/assets/WorkersAttendance-vImGI14s.js","/assets/WorkersComposition-BoYU26BG.js","/assets/WorkersMovements-DfwZ8VLW.js","/assets/WorkersPage-yRqyk85q.js","/assets/Zagruzka-BUKet30Q.js","/assets/ZagruzkaCell-BeacyEui.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-Dhm15PCB.js","/assets/api-DY8b1hCV.js","/assets/appealTask-HF3wHp6G.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CUAPE8Yn.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-pVhUwisB.js","/assets/broadcastTree-Dhm5dckZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-BedbhPhh.js","/assets/categories-BBoVZQc_.js","/assets/cellMoveRefusal-C2-pvIfz.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BUfiouGj.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BH8FzWOj.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-D_Jn67xG.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-COkWcOP-.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C9LPPZ91.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BQR1ubB7.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BzJS7g6U.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Ctd6e8NL.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CQuxCByr.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-N9H-BYTf.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BQWbnlzR.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CbvCizUE.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DAIgsXKv.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CtUSEWwN.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-obDOSnC-.js","/assets/useMutation-CCLvu2qb.js","/assets/useOpenParam-B_J8b7T6.js","/assets/useStatusBands-cp4HztEu.js","/assets/useUrlScope-QR0Cggf6.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-51phby4H.js","/assets/uz_cyrl-CZOTRuD7.js","/assets/vfx-DLe32deV.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Dbl5YwC9.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
