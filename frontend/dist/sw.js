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

const BUILD = "2026-12-03T05:19:22.901Z";
const PRECACHE = ["/","/assets/AdminPage-DDQZ-DQS.js","/assets/AdminTabs-DawWkqPf.js","/assets/AiKeys--RrAHUmK.js","/assets/AnalysisBoard-BZ3j8r5h.js","/assets/ApiAccess-C8piGKsU.js","/assets/AppLauncher-VSoIrgjd.js","/assets/Arc-BSQQ13Om.js","/assets/Assessment-DtSNXKDV.js","/assets/AssessmentGrade-Zi2qMUZB.js","/assets/AssessmentList-DxnNnk6u.js","/assets/Assistant-C9M8pWgz.js","/assets/AttendanceCleanup-C7_8uXWh.js","/assets/AttendanceUpload-B5im3tq_.js","/assets/AuditTable-5Pw_pGLy.js","/assets/Audits-B3ayzZT_.js","/assets/BolimsModal-C1HsKHOy.js","/assets/BrigadirProfile-VPlRxj22.js","/assets/BrigadirsKpi-OkSv6pBs.js","/assets/Broadcast-CRuVHky_.js","/assets/BroadcastReceivers-C8vdgIU3.js","/assets/BroadcastRecord-DJ80yiew.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-DtenHmOC.js","/assets/CategoryLegendModal-i3m52f4A.js","/assets/CellConcerns-BlezOqec.js","/assets/CellDetails-DnIR4E1_.js","/assets/CellFormModal-BRZetYPW.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-BExusrcT.js","/assets/Cells-6SRB74Ch.js","/assets/ColumnFilter-DcVubflS.js","/assets/ColumnsPicker-CIpWxYEQ.js","/assets/CommentsModal-BxJsX3ru.js","/assets/ComparisonTable-sLStqvpX.js","/assets/Concerns-ZzCXNC5g.js","/assets/ConcernsPieces-n7Vk3CWY.js","/assets/ContainerBolims-Br4um1uY.js","/assets/ContainerFlow-IlQX7rl2.js","/assets/ContainerTotalsCard-Qii_1B_Y.js","/assets/Containers-DF8z54Io.js","/assets/CountStepper-BM2SOi1l.js","/assets/Daily-DQ_zgfa_.js","/assets/DataSources-CBZJqF5A.js","/assets/DataTable-iGg8Ndm_.js","/assets/DateRangePicker-jduvxQmL.js","/assets/DayReportView-DUBZe5N_.js","/assets/DayStepper-Dq7fczf0.js","/assets/DayStrip-ClokWIhn.js","/assets/DbBackup-D11Nh3Qa.js","/assets/Defects-CX4cyhpJ.js","/assets/DemoWorld-CWY_r0Xm.js","/assets/DifferenceBreakdown-CNC7h_J9.js","/assets/DocAudit-_6m8Dkfv.js","/assets/DoneNoteModal-zrxe52VZ.js","/assets/Downtime-Diqoxdns.js","/assets/Education-C64Q30hu.js","/assets/EducationLesson-c_OIYubv.js","/assets/EmptyState-C3y_mx2V.js","/assets/Equipment-CPmfY8-e.js","/assets/Exam-CRbyfpix.js","/assets/ExamAdmin-BYmjWzM1.js","/assets/Factories-voP4QTRU.js","/assets/FactorySelect-CximFK2o.js","/assets/Gamification-B-QOL21R.js","/assets/GroupBadge-BlFcnFYs.js","/assets/HeatmapChart-DBT3Gcvl.js","/assets/HourlyContainers-C3wa00l6.js","/assets/IdleCell-DM13W4_2.js","/assets/IdleOwners-svTfiBXx.js","/assets/IdleSolutions-CmRAaKO8.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-D1pdnuKO.js","/assets/Kelish-DMSkWh7m.js","/assets/Kitchen-Cx7pFuNX.js","/assets/KpiBits-BZH85HiW.js","/assets/KpiDeltaCard-ZHWcvDqQ.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BX7DJWHs.js","/assets/LeaderAppeal-RpteYeyG.js","/assets/LeaderDailyTasks-BTcnfnc1.js","/assets/LeaderDayReport-BHr-qLk-.js","/assets/LeaderNotCounting-BpUwOYdA.js","/assets/LeaderTasksAdmin-EI_RN8eF.js","/assets/LeaderUnitReport-DbdfQ7VC.js","/assets/Leaderboard-bCMS7pFI.js","/assets/Leaders-COZwfHZh.js","/assets/LeadersKpi-AOeDRcMI.js","/assets/Lightbox-4S8kfIRy.js","/assets/LiveOverview-PSHtOHyH.js","/assets/Login-BS8S3coz.js","/assets/Logs-BA1Qsstz.js","/assets/LostWorkers-BdZK8ZHj.js","/assets/NotFound-5z2CRK3Q.js","/assets/Notifications-ZPxNiouq.js","/assets/NotionTasks-C59OguZb.js","/assets/NotionTrackerSettings-DV0GjBm-.js","/assets/Ontime-BIo3wI-M.js","/assets/OrgChart-DLQ5yS8g.js","/assets/Ovens-Due7i5Uc.js","/assets/OvensSettings-B0_yZmj3.js","/assets/Overview-C2j6Tcpk.js","/assets/OwnerChip-z9FMaucN.js","/assets/Pagination-U582yfbK.js","/assets/People-D2leasb5.js","/assets/PerenaladkaFactTable-BHu-mRu-.js","/assets/Permissions-CQQrDW_j.js","/assets/PersonCard-BWZfDjea.js","/assets/PersonTile-BjqDzDJe.js","/assets/PlanFulfillment-DQ0Ternz.js","/assets/Production-BO5QAhfF.js","/assets/ProductionUpload-D9yPxeQd.js","/assets/Profile-lBWG4dll.js","/assets/ProfileAvatar-CoeJ4cLV.js","/assets/ProfilesManagement-DeXcgKbQ.js","/assets/ProofCamera-B-XrtcRy.js","/assets/ProofPhoto-C_OnPUpp.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-D-NLo1cY.js","/assets/RawRows-C-T-0W8U.js","/assets/Reports-BXO9Jfns.js","/assets/RequestStateChip-DnOG-Jti.js","/assets/RichTextEditor-CDEfnh50.js","/assets/SaveState-B3uUtYcc.js","/assets/SdPanelSettings-tvF6UtIh.js","/assets/SearchInput-FWkkm8bf.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CsgTtrUJ.js","/assets/ShiftDaily-2Z3_nhfl.js","/assets/ShiftTimes-CRjrNDA-.js","/assets/SkuDetails-DV_c9Yuw.js","/assets/SkuHistory-CNVIMwCn.js","/assets/Skus-C8p38sfQ.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-Cg_V8QBm.js","/assets/Staff-uHMA34zo.js","/assets/StaffListAtCheck-Cin-v7Z0.js","/assets/StatusBadge-3rNEFwAk.js","/assets/StatusBandsModal-BYX3FtGZ.js","/assets/TargetGoal-oP458qDP.js","/assets/Targets-B9RqNYzF.js","/assets/TaskerResults-giZrybhI.js","/assets/TaskerSettings-BDj-ofse.js","/assets/Tasks-c1kxSnm2.js","/assets/TgProfile-B3OWXarA.js","/assets/TimeWheelPicker-BbGppcbo.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-DmSvcGHb.js","/assets/TrelloAnalytics-BnJJt5z2.js","/assets/TrelloSettings-BkxLXLlX.js","/assets/TrendChart-PeKmuQNH.js","/assets/TripleSpeedometer-BDGaXPlS.js","/assets/Trudoyomkost-DiGV2WDs.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-DCp3MVcU.js","/assets/UsersManagement-C6CG1Piy.js","/assets/VerifixPage-CwpcS6kV.js","/assets/VerifixParity-BOZCV2_y.js","/assets/VfxApiMap-DlCvn_0B.js","/assets/VfxDictionaries-BLTy2UEx.js","/assets/VfxEmployees-Xv2AvZk1.js","/assets/VfxHrMoves-C9sQkpbC.js","/assets/VfxJobs-Dsi0OX23.js","/assets/VfxPhoto-CVrbSMcY.js","/assets/VfxShifts-DRN9CSkV.js","/assets/VfxState-B6lN567e.js","/assets/VfxTimebooks-ceZiy24t.js","/assets/VfxTimesheet-WAyb66m0.js","/assets/WatchProgress-Bhxl0XhS.js","/assets/WebLogin-DhQKT4Ms.js","/assets/WorkersAttendance-Dbcf5NUl.js","/assets/WorkersComposition-Do88yuwf.js","/assets/WorkersMovements-BxUFoZkU.js","/assets/WorkersPage-BMYLIcZy.js","/assets/Zagruzka-CIYXN2fe.js","/assets/ZagruzkaCell-ChalX0rU.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BO7m8SI9.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-XXyBfW1j.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DmzUvgb5.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BVxJgZ1I.js","/assets/broadcastTree-B_bR9P7Q.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DLsvGbYa.js","/assets/categories-BYaoyi0a.js","/assets/cellMoveRefusal-BTldw6wD.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-WL6IKQCy.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-BSQXEGRG.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CGm8sPK-.js","/assets/index-DenjhHiC.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DzuLxyaj.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BWqJd89A.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DZgbrnIA.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-dJe0EpXZ.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-ChMHI9C4.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BHAlVa_t.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-8Vk3KT2B.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Be-zv-sL.js","/assets/useMutation-Cj3Sr1zJ.js","/assets/useOpenParam-DZjUjoIr.js","/assets/useStatusBands-DJtBJgry.js","/assets/useUrlScope-DIOzfLMv.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-DEra9NMx.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-Do8b2LQv.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
