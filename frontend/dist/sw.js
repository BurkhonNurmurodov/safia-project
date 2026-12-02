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

const BUILD = "2026-12-02T18:30:18.474Z";
const PRECACHE = ["/","/assets/AdminPage-DEuFClrF.js","/assets/AdminTabs-DyeK0z8H.js","/assets/AiKeys-D2eSHpoq.js","/assets/AnalysisBoard-UkMzQFat.js","/assets/ApiAccess-Q2O50QEQ.js","/assets/AppLauncher-D7WYoyuo.js","/assets/Arc-CGuhZRwn.js","/assets/Assessment-BkoCfI5R.js","/assets/AssessmentGrade-DpwMRrQ9.js","/assets/AssessmentList-C0_FRVaQ.js","/assets/Assistant-bUdXqUWl.js","/assets/AttendanceCleanup-PFrjKMdr.js","/assets/AttendanceUpload-DDTAyIDv.js","/assets/AuditTable-BR9KmRn5.js","/assets/Audits-BtOhg4Hs.js","/assets/BolimsModal-BK7dx8AQ.js","/assets/BrigadirProfile-sk4C5-MJ.js","/assets/BrigadirsKpi-BYjDALY8.js","/assets/Broadcast-CR9zAbet.js","/assets/BroadcastReceivers-BzGrL49L.js","/assets/BroadcastRecord-CI-g048P.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-m6lRvUFM.js","/assets/CategoryLegendModal-DVOCHWYj.js","/assets/CellConcerns-HMNAaHG7.js","/assets/CellDetails-7SGpl9Lp.js","/assets/CellFormModal-PBB5UkDR.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-Di92CJrP.js","/assets/Cells-Bsxnz3Rv.js","/assets/ColumnFilter-CowJXxqO.js","/assets/ColumnsPicker-2_tahjwq.js","/assets/CommentsModal-BuqxfOX0.js","/assets/ComparisonTable-BhpUzcC9.js","/assets/Concerns-CtSz_9Hb.js","/assets/ConcernsPieces-DT97pSAK.js","/assets/ContainerBolims-DEgV_PAk.js","/assets/ContainerFlow-CDlzPUh_.js","/assets/ContainerTotalsCard-B38X5nU_.js","/assets/Containers-v91WgfOl.js","/assets/CountStepper-CuhfjtYt.js","/assets/Daily-Cy1QxlGW.js","/assets/DataSources-D7-CsqU5.js","/assets/DataTable-CRvoVE_o.js","/assets/DateRangePicker-D-rLn5LL.js","/assets/DayReportView-C54hgdP-.js","/assets/DayStepper-B7Rwcfbr.js","/assets/DayStrip-DLs5ZHRg.js","/assets/DbBackup-hzrELQJC.js","/assets/Defects-CvhGNjvK.js","/assets/DemoWorld-B9Xgzhdy.js","/assets/DifferenceBreakdown-Dz2_t-r9.js","/assets/DocAudit-3k6MkjZR.js","/assets/DoneNoteModal-BN3hTAS2.js","/assets/Downtime-9GqSKSI1.js","/assets/Education-Dc5e-fjI.js","/assets/EducationLesson-ZZVai_7B.js","/assets/EmptyState-CRtbX2Gp.js","/assets/Equipment-C6xwgD5o.js","/assets/Exam-BGodL8bX.js","/assets/ExamAdmin-DHz-lmRr.js","/assets/Factories-Hh3JYgj-.js","/assets/FactorySelect-C9xFfJiw.js","/assets/Gamification-BqGCVVoJ.js","/assets/GroupBadge-ukFPFY3V.js","/assets/HeatmapChart-xY5jQYaU.js","/assets/HourlyContainers-BNxBf68G.js","/assets/IdleCell-C79AJ6no.js","/assets/IdleOwners-BhZVpQzI.js","/assets/IdleSolutions-Bsvo4RzN.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-CYMR0sDL.js","/assets/Kelish-CiOLc2J7.js","/assets/Kitchen-D2L9nxzP.js","/assets/KpiBits-DJUzq-3s.js","/assets/KpiDeltaCard-CkSluMxC.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BOvVBTng.js","/assets/LeaderAppeal-BBPEH0f1.js","/assets/LeaderDailyTasks-oX9Sh5Gu.js","/assets/LeaderDayReport-DU5KlWzZ.js","/assets/LeaderNotCounting-9sGXSs2b.js","/assets/LeaderTasksAdmin-BkAAC7mt.js","/assets/LeaderUnitReport-8QEemdR0.js","/assets/Leaderboard-i3pZEx7u.js","/assets/Leaders-CYxhYmAJ.js","/assets/LeadersKpi-sbckRIjI.js","/assets/Lightbox-CIqYfYAY.js","/assets/LiveOverview-oi0kIAZS.js","/assets/Login-C5Wgy4ID.js","/assets/Logs-DiACwV2y.js","/assets/LostWorkers-Dsc9GABk.js","/assets/NotFound-D9OV5Q1s.js","/assets/Notifications-UD8H9YhZ.js","/assets/NotionTasks-dbvsXGuN.js","/assets/NotionTrackerSettings-CKBELXRV.js","/assets/Ontime-BQDPUMCk.js","/assets/OrgChart-BIGEtusV.js","/assets/Ovens-B0UCFhwI.js","/assets/OvensSettings-DT1r2G0H.js","/assets/Overview-DUBMVvYN.js","/assets/OwnerChip-B2oP90WS.js","/assets/Pagination-6DPKW7xc.js","/assets/People-iUZM4fSc.js","/assets/PerenaladkaFactTable-6UbQy0Wx.js","/assets/Permissions-DG5nCHvu.js","/assets/PersonCard-W_KZbeG9.js","/assets/PersonTile-kcXkkgsJ.js","/assets/PlanFulfillment-BiP1YfX9.js","/assets/Production-VMLsPmvA.js","/assets/ProductionUpload-C3r9-ZbX.js","/assets/Profile-BUjeH2Dw.js","/assets/ProfileAvatar-C-PIM3WM.js","/assets/ProfilesManagement-Do_ddkOn.js","/assets/ProofCamera-DwFFS4gK.js","/assets/ProofPhoto-BhB7HFkU.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-D7y3N39a.js","/assets/RawRows-CeSaa10x.js","/assets/Reports-D8ARBCfh.js","/assets/RequestStateChip-BOjgoE1S.js","/assets/RichTextEditor-C3U5o1zK.js","/assets/SaveState-CBdZOQPg.js","/assets/SdPanelSettings-jqrUdGlM.js","/assets/SearchInput-CYpBZa0d.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-Dl3ZY9_V.js","/assets/ShiftDaily-fUR9XVC3.js","/assets/ShiftTimes-mrQiKpzr.js","/assets/SkuDetails-DAhtHCir.js","/assets/SkuHistory-D4Ug41UZ.js","/assets/Skus-CB0-Rkmd.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-9a98znrl.js","/assets/Staff-Ce3HBekc.js","/assets/StaffListAtCheck-CX-8xbxe.js","/assets/StatusBadge-HS4VLBrB.js","/assets/StatusBandsModal-DqXVWiDg.js","/assets/TargetGoal-BfvjN0ae.js","/assets/Targets-CD35NVJe.js","/assets/TaskerResults-Q6pXX1Wy.js","/assets/TaskerSettings-Cp9eDfz6.js","/assets/Tasks-B1mUk-u_.js","/assets/TgProfile-Dq3A1KKY.js","/assets/TimeWheelPicker-C_DP365I.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-D1469Dt7.js","/assets/TrelloAnalytics-D3g48v3Z.js","/assets/TrelloSettings-VNw701HA.js","/assets/TrendChart-B13s-u3P.js","/assets/TripleSpeedometer-RLBgnRAL.js","/assets/Trudoyomkost-D5_WDCA9.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-E2Mi57vY.js","/assets/UsersManagement-BIhrT8Qn.js","/assets/VerifixPage-BF93xczf.js","/assets/VerifixParity-CoRSZcz1.js","/assets/VfxApiMap-BE2EhLBi.js","/assets/VfxDictionaries-ClIUebsF.js","/assets/VfxEmployees-CzRIqhX1.js","/assets/VfxHrMoves-4hZbhaOV.js","/assets/VfxJobs-BHiLPlhK.js","/assets/VfxPhoto-ZfwaMgV9.js","/assets/VfxShifts-BrYBnOl6.js","/assets/VfxState-CO3rlKPT.js","/assets/VfxTimebooks-9ZVZuLLW.js","/assets/VfxTimesheet-DWHy2xYo.js","/assets/WatchProgress-ZoGAZw_T.js","/assets/WebLogin-CdNuNJQL.js","/assets/WorkersAttendance-D8bBKrIz.js","/assets/WorkersComposition-DzrLM3E8.js","/assets/WorkersMovements-Bq9TGo_3.js","/assets/WorkersPage-C8XapA3N.js","/assets/Zagruzka-BXHaRPb3.js","/assets/ZagruzkaCell-BcTFKmI5.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMFFqnjY.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-BmpgIyJ7.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DODtvHa1.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CfbL0JST.js","/assets/broadcastTree-DmBDFnjv.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-QecXTokf.js","/assets/categories-CY7PnQ_D.js","/assets/cellMoveRefusal-DxuKwc_b.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-D-153pRM.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-Bpgd-utd.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-B_HYDeGY.js","/assets/index-VVz7NIZp.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Bg4Nh1JO.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BZfuGGqb.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CcVVBcJL.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DRQCvwBw.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-D0P6Yaov.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BkEWiHnX.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BkplpfIQ.js","/assets/useMutation-C8hHEcim.js","/assets/useOpenParam-B5wjdRUx.js","/assets/useStatusBands-CR_tFNdG.js","/assets/useUrlScope-Du9sZGK9.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-BM2of8zx.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DHg6gCY-.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
