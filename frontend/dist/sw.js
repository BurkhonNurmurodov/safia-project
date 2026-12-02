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

const BUILD = "2026-12-02T15:55:32.742Z";
const PRECACHE = ["/","/assets/AdminPage-DFdRmMCu.js","/assets/AdminTabs-NLOCqcf_.js","/assets/AiKeys-Ba0D4Qq6.js","/assets/AnalysisBoard-DkVg8Z-G.js","/assets/ApiAccess-DyYIcm0A.js","/assets/AppLauncher-p8wtk1az.js","/assets/Arc-BVgqIZq-.js","/assets/Assessment-D9Blt9hW.js","/assets/AssessmentGrade-5pTvXBbV.js","/assets/AssessmentList-BtER6U50.js","/assets/Assistant-Brg52SFw.js","/assets/AttendanceCleanup-B5nuN0n_.js","/assets/AttendanceUpload-0YCI-sOg.js","/assets/AuditTable-cdSGVi96.js","/assets/Audits-D_5rckQ3.js","/assets/BolimsModal-BYhpBBwh.js","/assets/BrigadirProfile-D2TZLzUJ.js","/assets/BrigadirsKpi-DhfdicHV.js","/assets/Broadcast-CNoLS635.js","/assets/BroadcastReceivers-BaWsLrNx.js","/assets/BroadcastRecord-1vs6upB6.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-lN4n4CKq.js","/assets/CategoryLegendModal-Dl2l965R.js","/assets/CellConcerns-CJTimizZ.js","/assets/CellDetails-Bb3I8h9Y.js","/assets/CellFormModal-BZW7cn4J.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-j92UDMFN.js","/assets/Cells-2z8KRKPG.js","/assets/ColumnFilter-67Qb_cxg.js","/assets/ColumnsPicker-CIUNWACO.js","/assets/CommentsModal-80-DruJS.js","/assets/ComparisonTable-Dui1rtUv.js","/assets/Concerns-Bh8z5Jyn.js","/assets/ConcernsPieces-jtH88PkY.js","/assets/ContainerBolims-NjH_9PpJ.js","/assets/ContainerFlow-DBJRO7zV.js","/assets/ContainerTotalsCard-Ce6Gqs3c.js","/assets/Containers-CBIsbd97.js","/assets/CountStepper-D9Dw9QiD.js","/assets/Daily-bOY7etba.js","/assets/DataSources-DLiADFU3.js","/assets/DataTable-DinY8uPu.js","/assets/DateRangePicker-qOlkiIn8.js","/assets/DayReportView-4z-9ghFp.js","/assets/DayStepper-BEbc-GQj.js","/assets/DayStrip-DV7cxnBb.js","/assets/DbBackup-B_yVrBBl.js","/assets/Defects-BH3f86DJ.js","/assets/DemoWorld-CDdKfoLd.js","/assets/DifferenceBreakdown-BWwlY2Hl.js","/assets/DocAudit-DqVgl_dT.js","/assets/DoneNoteModal-CPGfbMtj.js","/assets/Downtime-C-sxZrDc.js","/assets/Education-DyH9RkMv.js","/assets/EducationLesson-Dn0AoYdF.js","/assets/EmptyState-CIcA7Ip4.js","/assets/Equipment-C2bzXAa-.js","/assets/Exam-BuQ476qp.js","/assets/ExamAdmin-DuJmYEap.js","/assets/Factories-FD7S8zya.js","/assets/FactorySelect-HgNpjyiS.js","/assets/Gamification-C2sTM2tU.js","/assets/GroupBadge-D4IBN5Uu.js","/assets/HeatmapChart-Cg28Ny0V.js","/assets/HourlyContainers-B6kzujyL.js","/assets/IdleCell-Br6g_GD-.js","/assets/IdleOwners-BWi_v2XC.js","/assets/IdleSolutions-8yIZMZVn.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-CJJa6d-a.js","/assets/Kelish-Fo5G6IF0.js","/assets/Kitchen-BZBb__6f.js","/assets/KpiBits-C4mWmuEg.js","/assets/KpiDeltaCard-BbiWPtvi.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-DsC8mgk_.js","/assets/LeaderAppeal-RVqacbgZ.js","/assets/LeaderDailyTasks-0JpsIpns.js","/assets/LeaderDayReport-B2nfw8-i.js","/assets/LeaderNotCounting-Co736hCQ.js","/assets/LeaderTasksAdmin-iz8c3GOZ.js","/assets/LeaderUnitReport-CdXjSiCl.js","/assets/Leaderboard-D-RNL3i4.js","/assets/Leaders-DkjyjEZX.js","/assets/LeadersKpi-D5tO80-A.js","/assets/Lightbox-C8DNuXg_.js","/assets/LiveOverview-hE9RA8SF.js","/assets/Login-C5KiY_oL.js","/assets/Logs-BtHX7BlI.js","/assets/LostWorkers-CDrirt0v.js","/assets/NotFound-DVvEYQyB.js","/assets/Notifications-D6Sdpj85.js","/assets/NotionTasks-LxGucTUh.js","/assets/NotionTrackerSettings-BhMIxqMR.js","/assets/Ontime-BWZ5TZs6.js","/assets/OrgChart-DNVf240d.js","/assets/Ovens-_w_YhAQ1.js","/assets/OvensSettings-Dl2YKNGZ.js","/assets/Overview-GXTkOaRj.js","/assets/OwnerChip-DYimUFiK.js","/assets/Pagination-CzbmWnVG.js","/assets/People-Cptmm9lX.js","/assets/PerenaladkaFactTable-C9KIbl16.js","/assets/Permissions-DDxlS64b.js","/assets/PersonCard-I6ZHB5XO.js","/assets/PersonTile-I7Wr8udL.js","/assets/PlanFulfillment-DMfgRh7i.js","/assets/Production-CuzrUPnW.js","/assets/ProductionUpload-C60HY2qV.js","/assets/Profile-Bd1VvPBG.js","/assets/ProfileAvatar-BPSz1qSM.js","/assets/ProfilesManagement-DfNcCHlb.js","/assets/ProofCamera-DwqI3q0i.js","/assets/ProofPhoto-DWQVFQPi.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-qeDRughm.js","/assets/RawRows-uV6kLFhk.js","/assets/Reports-WSKoUVVV.js","/assets/RequestStateChip-C7cqBGAn.js","/assets/RichTextEditor-BsL8b7Pq.js","/assets/SaveState-C4__d46s.js","/assets/SdPanelSettings-CxW-188a.js","/assets/SearchInput-CemlOFda.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-CAyKXRsX.js","/assets/ShiftDaily-hdgviZbv.js","/assets/ShiftTimes-Do6mgBfD.js","/assets/SkuDetails-kWTqvsbN.js","/assets/SkuHistory-BY_iLecr.js","/assets/Skus-CsT3693g.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-BdTfKvP0.js","/assets/Staff-VlInt0K4.js","/assets/StaffListAtCheck-oNS2iTwX.js","/assets/StatusBadge-BYqkT8Eo.js","/assets/StatusBandsModal-vKBgpdZp.js","/assets/TargetGoal-3oEmWyRf.js","/assets/Targets-DdoWeT8c.js","/assets/TaskerSettings-AMjqZ0Bm.js","/assets/Tasks-B_skWMti.js","/assets/TgProfile-ihXa71Kv.js","/assets/TimeWheelPicker-BNrTdm6s.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-CYo5acdj.js","/assets/TrelloAnalytics-D4D2w_Gi.js","/assets/TrelloSettings-Ci6yw_Ep.js","/assets/TrendChart-B1Y0bwSo.js","/assets/TripleSpeedometer-Xsv8lgHl.js","/assets/Trudoyomkost-DOdjE3rm.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-HCbMALD3.js","/assets/UsersManagement-gDlWGzyY.js","/assets/VerifixPage-DoYahH0u.js","/assets/VerifixParity-CXu7v0i_.js","/assets/VfxApiMap-D6bV94dF.js","/assets/VfxDictionaries-BaIWlzOX.js","/assets/VfxEmployees-c925XM9r.js","/assets/VfxHrMoves-BAbPbxuy.js","/assets/VfxJobs-Bofgxjuj.js","/assets/VfxPhoto-DumZJ6Xc.js","/assets/VfxShifts-Dqs9oH_s.js","/assets/VfxState-BzzWyDqv.js","/assets/VfxTimebooks-Cbzmr4lK.js","/assets/VfxTimesheet-CblPfD1s.js","/assets/WatchProgress-D4z37J_U.js","/assets/WebLogin-CtnoHWYg.js","/assets/WorkersAttendance-BoVQQLEv.js","/assets/WorkersComposition-DndKADn_.js","/assets/WorkersMovements-CDemMBTy.js","/assets/WorkersPage-CQpe2Q8M.js","/assets/Zagruzka-B_MSnZjK.js","/assets/ZagruzkaCell-OUir-T1j.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CpHr9y3c.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-C6-wbREG.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CRru-6vn.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BqiKplPt.js","/assets/broadcastTree-8adVfIPj.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BJtLDTMe.js","/assets/categories-BqxeIQ73.js","/assets/cellMoveRefusal-BU9DGFNV.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DHLGCKpO.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C3qzW1T_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-CM9cfNkA.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BI7f8cKT.js","/assets/index-Um8g0Csa.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BttSuN--.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-CpYcBHeC.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-9kcdqpC_.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-xqcV9-Kk.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-DLKm8M3A.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-D8ssw5Cy.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CDJTYKcp.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-lLAO2wpF.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BmE3EeFJ.js","/assets/useMutation-dx-VQ792.js","/assets/useOpenParam-DRrf3HWv.js","/assets/useStatusBands-B6_vDagz.js","/assets/useUrlScope-6WBfkRME.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-KN6Ulpqn.js","/assets/uz_cyrl-C4TjKxMw.js","/assets/vfx-C97dHmRR.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-Cg_eyj5I.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
