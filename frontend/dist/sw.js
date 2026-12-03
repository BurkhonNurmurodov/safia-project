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

const BUILD = "2026-12-03T05:07:11.856Z";
const PRECACHE = ["/","/assets/AdminPage-DvaimTdN.js","/assets/AdminTabs-CZQywEPk.js","/assets/AiKeys-De9Hd8b0.js","/assets/AnalysisBoard-DIG5klJS.js","/assets/ApiAccess-BJd2qxFe.js","/assets/AppLauncher-BX0PIbj4.js","/assets/Arc-DsTz4ryQ.js","/assets/Assessment-DIioGBI8.js","/assets/AssessmentGrade-BUHkZYEK.js","/assets/AssessmentList-CxCqPEUT.js","/assets/Assistant-C9YfptF3.js","/assets/AttendanceCleanup-DaaVXl8f.js","/assets/AttendanceUpload-CJjDBYdW.js","/assets/AuditTable-NFK4hRtP.js","/assets/Audits-CBATwmFL.js","/assets/BolimsModal-Di52PQjA.js","/assets/BrigadirProfile-fr8rUDC4.js","/assets/BrigadirsKpi-i9AypBrr.js","/assets/Broadcast-CLpbnusq.js","/assets/BroadcastReceivers-DTxuHRUe.js","/assets/BroadcastRecord-66q-dQuY.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-1ziAS99w.js","/assets/CategoryLegendModal-D-yxsltn.js","/assets/CellConcerns-DatGH5p1.js","/assets/CellDetails-Ca2nf_kb.js","/assets/CellFormModal-X5lowyM2.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-CUB2TcI3.js","/assets/Cells-Cr3zodmX.js","/assets/ColumnFilter-CQ1DOnJq.js","/assets/ColumnsPicker-DZjZ3eAg.js","/assets/CommentsModal-BnUPKNxa.js","/assets/ComparisonTable-TzYudrRx.js","/assets/Concerns-CVPwaqj_.js","/assets/ConcernsPieces-CD2X3p83.js","/assets/ContainerBolims-eItsqiBf.js","/assets/ContainerFlow-DII0IMw_.js","/assets/ContainerTotalsCard-C2HddUNh.js","/assets/Containers-hXAM9-R7.js","/assets/CountStepper-BqKHUiuE.js","/assets/Daily-BkSa7UDN.js","/assets/DataSources-DMCRj9ka.js","/assets/DataTable-DaZBGtk6.js","/assets/DateRangePicker-BigfkXuV.js","/assets/DayReportView-Bj9lMl4w.js","/assets/DayStepper-D-PRqS3l.js","/assets/DayStrip-vezVfqHj.js","/assets/DbBackup-BRfyt20d.js","/assets/Defects-D-A9U16B.js","/assets/DemoWorld-D8A2dfXm.js","/assets/DifferenceBreakdown-3QF_8HU8.js","/assets/DocAudit-cIt4RHNT.js","/assets/DoneNoteModal-DSmvZ-Hu.js","/assets/Downtime-BXp5Ph0M.js","/assets/Education-BgajWO98.js","/assets/EducationLesson-B0EsoGyq.js","/assets/EmptyState-XaerlKux.js","/assets/Equipment-pnRfGsYS.js","/assets/Exam-C5s9QIrL.js","/assets/ExamAdmin-Dbthp7iS.js","/assets/Factories-CENs4XPF.js","/assets/FactorySelect-CNtlESzF.js","/assets/Gamification-DD1ThLhH.js","/assets/GroupBadge-CZz77bSF.js","/assets/HeatmapChart-q4eKWLsP.js","/assets/HourlyContainers-xMx7ejj7.js","/assets/IdleCell-Da0mKL14.js","/assets/IdleOwners-DBdH_6Yb.js","/assets/IdleSolutions-BZ0ybadL.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BwXAqTXP.js","/assets/Kelish-CPfvAJmo.js","/assets/Kitchen-DimEE_K_.js","/assets/KpiBits-BcSGSXIc.js","/assets/KpiDeltaCard-KNP1hezp.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-DoQEAcZ3.js","/assets/LeaderAppeal-BnSC3D4I.js","/assets/LeaderDailyTasks-CAzTd1FE.js","/assets/LeaderDayReport-Dh5aScTY.js","/assets/LeaderNotCounting-DHuHSnNo.js","/assets/LeaderTasksAdmin-kOatCpcl.js","/assets/LeaderUnitReport-BAInomUQ.js","/assets/Leaderboard-BWFCKbdj.js","/assets/Leaders-C4jzUGx9.js","/assets/LeadersKpi-B0l-LoHy.js","/assets/Lightbox-DVcQfrO2.js","/assets/LiveOverview-B9bYay78.js","/assets/Login-CbH6o9Zd.js","/assets/Logs-D0im2GWW.js","/assets/LostWorkers-57Jm6wRF.js","/assets/NotFound-BowiDr7t.js","/assets/Notifications-DGX2GSxK.js","/assets/NotionTasks-gsOYKrNu.js","/assets/NotionTrackerSettings-tOzq-8NE.js","/assets/Ontime-CAc5VPb9.js","/assets/OrgChart-FfdSHGym.js","/assets/Ovens-DHgemvxt.js","/assets/OvensSettings-DTRk5Cg_.js","/assets/Overview-XWXsvbb-.js","/assets/OwnerChip-DB2kZfp2.js","/assets/Pagination-D7S98Yyp.js","/assets/People-DrltwUdC.js","/assets/PerenaladkaFactTable-C4idxP7U.js","/assets/Permissions-BlBWmKwJ.js","/assets/PersonCard-3U1dFHA6.js","/assets/PersonTile-W5Oc7Szs.js","/assets/PlanFulfillment-CjKF1wz4.js","/assets/Production-D6Nec9v9.js","/assets/ProductionUpload-bJet-cJs.js","/assets/Profile-DYFGeTTM.js","/assets/ProfileAvatar-BLk0EIbB.js","/assets/ProfilesManagement-FxO_edKG.js","/assets/ProofCamera-YS5IDC5y.js","/assets/ProofPhoto-uApOwZB0.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-BSOuYtDf.js","/assets/RawRows-C4nfbrG4.js","/assets/Reports-CKvpgSAy.js","/assets/RequestStateChip-BWuOUQ4w.js","/assets/RichTextEditor-CcTaElv1.js","/assets/SaveState-C-PE1w9G.js","/assets/SdPanelSettings-BtogH94h.js","/assets/SearchInput-D3-7neok.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-DjEsYy4_.js","/assets/ShiftDaily-DGyewqfx.js","/assets/ShiftTimes-DM2Y6yTI.js","/assets/SkuDetails-Ck3EvKko.js","/assets/SkuHistory-DJKK2bwR.js","/assets/Skus-Ci3GeNC5.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-CCqoDXOW.js","/assets/Staff-Cg9h6vkH.js","/assets/StaffListAtCheck-PZxJdVP0.js","/assets/StatusBadge-Cp4znKea.js","/assets/StatusBandsModal-BmlLDOqd.js","/assets/TargetGoal-CamVs5Sn.js","/assets/Targets-SflMoVo1.js","/assets/TaskerResults-DM3RApQp.js","/assets/TaskerSettings-DTTZcGR0.js","/assets/Tasks-CSZjzbaW.js","/assets/TgProfile-c1Sx32BO.js","/assets/TimeWheelPicker-CNZTidAp.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CcNv-i1K.js","/assets/TrelloAnalytics-WPkFFMTN.js","/assets/TrelloSettings-DtjuPY91.js","/assets/TrendChart-CJvEWDkW.js","/assets/TripleSpeedometer-BAmACnuU.js","/assets/Trudoyomkost-1Cqnhqc4.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CTvH_Pmh.js","/assets/UsersManagement-BSFcCKDN.js","/assets/VerifixPage-BS2R6yvd.js","/assets/VerifixParity-DnyxJMZK.js","/assets/VfxApiMap-B5gTGWDs.js","/assets/VfxDictionaries-BOL3Z5L6.js","/assets/VfxEmployees-b8E-ygO3.js","/assets/VfxHrMoves-qhm8tGzH.js","/assets/VfxJobs-Bb3gp5Tm.js","/assets/VfxPhoto-DFdQ2fmH.js","/assets/VfxShifts-D5U-EwkK.js","/assets/VfxState-DDuXNDod.js","/assets/VfxTimebooks-UDKnSKn6.js","/assets/VfxTimesheet-BmjAhvKU.js","/assets/WatchProgress-aNSa35Nm.js","/assets/WebLogin-DKhMTsNI.js","/assets/WorkersAttendance-XFMmIyKr.js","/assets/WorkersComposition-C2XxfQXD.js","/assets/WorkersMovements-ClysxlSD.js","/assets/WorkersPage-CBV86Q2n.js","/assets/Zagruzka-DaAA6S41.js","/assets/ZagruzkaCell-PAeKHLO2.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-B6JYN1_I.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-BpGapcOz.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CW9mQ5C2.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CE4Hxc_3.js","/assets/broadcastTree-DOp5tMvo.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DdR0jtBP.js","/assets/categories-CDmwnyNK.js","/assets/cellMoveRefusal-DH7azrW7.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Deo5_lum.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-4Bm3H33z.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BDRJDB8z.js","/assets/index-DenjhHiC.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BVqoy5Te.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DV8NWQ-L.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-aZC_t-Fm.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CWVRJ9NX.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-CdVLZqpN.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-pf5sx_dd.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DyXISr5r.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DVbVZo3d.js","/assets/useMutation-kcBSD8tk.js","/assets/useOpenParam-D1hn6cxh.js","/assets/useStatusBands-WFt2SWAM.js","/assets/useUrlScope-QbV_EULC.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-CI7zi0wu.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-Biar10Wc.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
