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

const BUILD = "2026-12-02T09:18:05.398Z";
const PRECACHE = ["/","/assets/AdminPage-DKZPeKCr.js","/assets/AdminTabs-CC1Sfh3N.js","/assets/AiKeys-DM9wAP5D.js","/assets/AnalysisBoard-CO8VylH9.js","/assets/ApiAccess-DaEWVAMq.js","/assets/AppLauncher-DSmnMGbj.js","/assets/Arc-C9lwv5_Z.js","/assets/Assessment-ClJLcQBW.js","/assets/AssessmentGrade-BQL1wewX.js","/assets/AssessmentList-BiPdVu_2.js","/assets/Assistant-aZJTSLfo.js","/assets/AttendanceCleanup-ChIp5h51.js","/assets/AttendanceUpload-DGrtzo1F.js","/assets/AuditTable-CRR4FV7k.js","/assets/Audits-DG_kRsuV.js","/assets/BolimsModal-CFIjH9fL.js","/assets/BrigadirProfile-Isj8lPRM.js","/assets/BrigadirsKpi-oFuf3JWW.js","/assets/Broadcast-DdGsmACb.js","/assets/BroadcastReceivers-BbE375Fq.js","/assets/BroadcastRecord-D_T_T8Oq.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CMn0M5Zc.js","/assets/CategoryLegendModal-CnHUwZHv.js","/assets/CellConcerns-mEd3gpQH.js","/assets/CellDetails-By75MZyD.js","/assets/CellFormModal-BC60hiIY.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-CXwrZ3Ef.js","/assets/Cells-2qDU7h19.js","/assets/ColumnFilter-BofOs2bz.js","/assets/ColumnsPicker-C_YBs_Oa.js","/assets/CommentsModal-40vquOhJ.js","/assets/ComparisonTable-CibR1_cE.js","/assets/Concerns-CqLWDhaN.js","/assets/ConcernsPieces-O7Gi7sWK.js","/assets/ContainerBolims-DNbmDaw6.js","/assets/ContainerFlow-BZme2uyB.js","/assets/ContainerTotalsCard-BEQtb8R2.js","/assets/Containers-D48IUjSZ.js","/assets/CountStepper-CbFkkCFg.js","/assets/Daily-DewAVyql.js","/assets/DataSources-CRQQWVL6.js","/assets/DataTable-Bqt4lNUN.js","/assets/DateRangePicker-BTkPpsK-.js","/assets/DayReportView-DnZop0p3.js","/assets/DayStepper-DrzI7ME6.js","/assets/DayStrip-BoDYqMiB.js","/assets/DbBackup-C3iseF5c.js","/assets/Defects-ChZ1pcvZ.js","/assets/DemoWorld-Bw4CT7jw.js","/assets/DifferenceBreakdown-DhcA3HJJ.js","/assets/DocAudit-BqvdWNuf.js","/assets/DoneNoteModal-D02Tvm3_.js","/assets/Downtime-CLVf3e-n.js","/assets/Education-Dfb4AUJ5.js","/assets/EducationLesson-BbVxOQdL.js","/assets/EmptyState-Clj2otZV.js","/assets/Equipment-uCLc3Va9.js","/assets/Exam-Dm-qSMnj.js","/assets/ExamAdmin-o2-JiRu1.js","/assets/Factories-Cvc-1wZq.js","/assets/FactorySelect-BEaG7fen.js","/assets/Gamification-DTyT0g3x.js","/assets/GroupBadge-BxRQERQV.js","/assets/HeatmapChart-C46MjoWB.js","/assets/HourlyContainers-C4IZMIK7.js","/assets/IdleCell-D1pj6Z5F.js","/assets/IdleOwners-BJJX-zH-.js","/assets/IdleSolutions-Ct0sgylp.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-DudDzFhg.js","/assets/Kelish-D6Ye7J5i.js","/assets/Kitchen-CEGpfS_I.js","/assets/KpiBits-CrjNpkzg.js","/assets/KpiDeltaCard-BIofWmvA.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BjKCKiVL.js","/assets/LeaderAppeal-5QiQr7ae.js","/assets/LeaderDailyTasks-SwkHJjk4.js","/assets/LeaderDayReport-B0TD9Nbs.js","/assets/LeaderNotCounting-Cp3_eiK2.js","/assets/LeaderTasksAdmin-CinFgWIG.js","/assets/LeaderUnitReport-CQKJ3T9x.js","/assets/Leaderboard-BDcIkp-r.js","/assets/Leaders-CxYww7eG.js","/assets/LeadersKpi-CbDprE5X.js","/assets/Lightbox-89FFCuuy.js","/assets/LiveOverview-CdUGo2EA.js","/assets/Login-BdwvFHB3.js","/assets/Logs-DaCcFMQE.js","/assets/LostWorkers-C2FZNmnR.js","/assets/NotFound-C4ayNU2u.js","/assets/Notifications-D8DtRwj4.js","/assets/NotionTasks-DmFOLEWO.js","/assets/NotionTrackerSettings-CTKMWbaU.js","/assets/Ontime-BrpGFxWN.js","/assets/OrgChart-C9YVzsW5.js","/assets/Ovens-Dw4pjPG2.js","/assets/OvensSettings-0dLTk_HH.js","/assets/Overview-BSOhPuE5.js","/assets/OwnerChip-BXkTZde9.js","/assets/Pagination-BnPGj8Ua.js","/assets/People-NOPFQyNA.js","/assets/PerenaladkaFactTable-CVhC2hd6.js","/assets/Permissions-Dg-OILu4.js","/assets/PersonCard-DUPQ54jG.js","/assets/PersonTile-ahdxfH5A.js","/assets/PlanFulfillment-DdqNJ-yh.js","/assets/Production-DIcBxD9w.js","/assets/ProductionUpload-m8APRGHR.js","/assets/Profile-g3ZEWA39.js","/assets/ProfileAvatar-BBfbrFla.js","/assets/ProfilesManagement-B5QbhQW0.js","/assets/ProofCamera-Cwbfj-lj.js","/assets/ProofPhoto-aI2WFCm7.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-CD1vaQ7k.js","/assets/RawRows-fj-u-weN.js","/assets/Reports-CmlUhKaw.js","/assets/RequestStateChip-CAXWc64s.js","/assets/RichTextEditor-3HMIYCmJ.js","/assets/SaveState-xjGwPbqC.js","/assets/SdPanelSettings-Cg5yC_L5.js","/assets/SearchInput-BhtguqeP.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-BVihbnJR.js","/assets/ShiftDaily-CnC_VhNt.js","/assets/ShiftTimes-eOGMhOUq.js","/assets/SkuDetails-1fYHq_hF.js","/assets/SkuHistory-C7xXaJpt.js","/assets/Skus-CQIwUmrt.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-CcEvW5ve.js","/assets/Staff-CQ54sHKf.js","/assets/StaffListAtCheck-C3QpOdI9.js","/assets/StatusBadge-DWqG48_Y.js","/assets/StatusBandsModal-DqWXc95z.js","/assets/TargetGoal-C7LEeDrV.js","/assets/Targets-BqZrzTdf.js","/assets/TaskerSettings-KGk1Zraf.js","/assets/Tasks-xiu_SU1M.js","/assets/TgProfile-DWzWkcw2.js","/assets/TimeWheelPicker-CsvQQiGn.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-DVhz7bfI.js","/assets/TrelloAnalytics-DfHRhbPb.js","/assets/TrelloSettings-DHLdeebx.js","/assets/TrendChart-BSnTqi_G.js","/assets/TripleSpeedometer-CYRHbL24.js","/assets/Trudoyomkost-RYIuufCi.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BeU6i5Ta.js","/assets/UsersManagement-i1bChdls.js","/assets/VerifixPage-aqb4rViH.js","/assets/VerifixParity-CT5Wt6vU.js","/assets/VfxApiMap-B8unMSVy.js","/assets/VfxDictionaries-DfD5bse6.js","/assets/VfxEmployees-CyGbyj8d.js","/assets/VfxHrMoves-CxgqcSHe.js","/assets/VfxJobs-BNBxjDfz.js","/assets/VfxPhoto-CMESCVcI.js","/assets/VfxShifts-DeMpfv03.js","/assets/VfxState-_Dc9pakp.js","/assets/VfxTimebooks-BmIp5nz8.js","/assets/VfxTimesheet-CBgKJyuH.js","/assets/WatchProgress-DIGDSRZN.js","/assets/WebLogin-DQDy9FQZ.js","/assets/WorkersAttendance-DeHbW6X0.js","/assets/WorkersComposition-D9QP_Ybn.js","/assets/WorkersMovements-CaYgG452.js","/assets/WorkersPage-CCWWXVGP.js","/assets/Zagruzka-DkTuMGxf.js","/assets/ZagruzkaCell-Cz_3pEtq.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BZudkmHu.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-CxItUFg-.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BM9Zks4f.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D5bDPKxY.js","/assets/broadcastTree-DQ80T0xd.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-O4LedutL.js","/assets/categories-BQfiQXhM.js","/assets/cellMoveRefusal-CKZJotWE.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CANQQJbV.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C3qzW1T_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-8okURpdM.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-Um8g0Csa.css","/assets/index-judQbQBQ.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-gC9raoh3.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-eM1Vkou9.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CECmlrZK.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BXfIBxya.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-DLKm8M3A.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-qBNiv_u-.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CDJTYKcp.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BUMQafui.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D-pSA8Qf.js","/assets/useMutation-D4rxWS39.js","/assets/useOpenParam-BqjycP6H.js","/assets/useStatusBands-H2T-dIGi.js","/assets/useUrlScope-D05yXo6u.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-KN6Ulpqn.js","/assets/uz_cyrl-C4TjKxMw.js","/assets/vfx-Dld9Qaph.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-D3EXlx4R.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
