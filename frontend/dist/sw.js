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

const BUILD = "2026-12-01T05:30:19.050Z";
const PRECACHE = ["/","/assets/AdminPage-5wWQdF72.js","/assets/AdminTabs-B3LrDTpy.js","/assets/AiKeys-BVOqmUvz.js","/assets/AnalysisBoard-BR1e77Yd.js","/assets/ApiAccess-CHK8QH8r.js","/assets/AppLauncher-vbwfHDhS.js","/assets/Arc-DMMQWA2E.js","/assets/Assessment-CGY0laPr.js","/assets/AssessmentGrade-MznZMS8L.js","/assets/AssessmentList-C0nAWMRL.js","/assets/Assistant-CTsD20RS.js","/assets/AttendanceCleanup-BHJyNYRO.js","/assets/AttendanceUpload-CLak1M92.js","/assets/AuditTable-BOi9eHN2.js","/assets/Audits-CpCdiXlE.js","/assets/BolimsModal-BKnD8Pnh.js","/assets/BrigadirProfile-BhQLJ6im.js","/assets/BrigadirsKpi-0xliEQXC.js","/assets/Broadcast-C8cqFKRx.js","/assets/BroadcastReceivers-B7kajuq6.js","/assets/BroadcastRecord-BGgUGear.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CVCb-BRH.js","/assets/CategoryLegendModal-nWZghEtk.js","/assets/CellConcerns-CpjXY0fv.js","/assets/CellDetails-BanOwDj_.js","/assets/CellFormModal-DlCTZK_c.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-2DcSGjVA.js","/assets/Cells-jwFRI1kd.js","/assets/ColumnFilter-CScxMq7Q.js","/assets/ColumnsPicker-BPp2Xo0-.js","/assets/CommentsModal-awDnUxSW.js","/assets/ComparisonTable-t_vWe7Ie.js","/assets/Concerns-BdRNKEJF.js","/assets/ConcernsPieces-BoZSBf7B.js","/assets/ContainerBolims-25MD2ol_.js","/assets/ContainerFlow-DCth-vkr.js","/assets/ContainerTotalsCard-D5nUzy6b.js","/assets/Containers-CaHclxJv.js","/assets/CountStepper-CKJrSoBs.js","/assets/Daily-hnjrzgTb.js","/assets/DataSources-CaYRsljM.js","/assets/DataTable-Dem-0rAA.js","/assets/DateRangePicker-DCQVhCbl.js","/assets/DayReportView-qpLMNReO.js","/assets/DayStepper-X5WHTttF.js","/assets/DayStrip-D9ahvcuY.js","/assets/DbBackup-ScWwDMgJ.js","/assets/Defects-DaBc7TaB.js","/assets/DemoWorld-BrHiHWXI.js","/assets/DifferenceBreakdown-DFFlg-0V.js","/assets/DocAudit-jgwKoB5Z.js","/assets/DoneNoteModal-B_lls4DB.js","/assets/Downtime-ovHs8JrT.js","/assets/Education-DyTam04v.js","/assets/EducationLesson-Bp8iRxh6.js","/assets/EmptyState-IOh16l_h.js","/assets/Equipment-B2vVd41L.js","/assets/Exam-X-CraIfN.js","/assets/ExamAdmin-B3sDbZh3.js","/assets/Factories-DjGHEDkP.js","/assets/FactorySelect-D3v1WZ4O.js","/assets/Gamification-ClomOADB.js","/assets/GroupBadge-BFcrl5ax.js","/assets/HeatmapChart-C_NyUjDX.js","/assets/HourlyContainers-DRUDgnwz.js","/assets/IdleCell-Ucg59hkD.js","/assets/IdleOwners-CYLG5AFY.js","/assets/IdleSolutions-BetwoPZh.js","/assets/KPICard-C6FxMW8B.js","/assets/Kaizen-BiLXiSRg.js","/assets/Kelish-Bo38OSDr.js","/assets/Kitchen-CvoLYhOM.js","/assets/KpiBits-NCICQKll.js","/assets/KpiDeltaCard-C5_dchwh.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-lKijfXI6.js","/assets/Layout-DxiFhrrB.js","/assets/LeaderAppeal-bz9GMB9H.js","/assets/LeaderDailyTasks-DmKz1Klb.js","/assets/LeaderDayReport-BYDi3Uf7.js","/assets/LeaderNotCounting-BWkZu8hc.js","/assets/LeaderTasksAdmin-Co-Bcp-7.js","/assets/LeaderUnitReport-BWvSugtd.js","/assets/Leaderboard-tHwP3Wul.js","/assets/Leaders-B1yaOqez.js","/assets/LeadersKpi-BLIIkoO_.js","/assets/Lightbox-D9D2pzwO.js","/assets/LiveOverview-D2P0wWSb.js","/assets/Login-DUvcVzJJ.js","/assets/Logs-CsMOxHCN.js","/assets/LostWorkers-ClEpu5b6.js","/assets/NotFound-BiLjUCLm.js","/assets/Notifications-DJBqlc0C.js","/assets/NotionTasks-ClKnUQ7i.js","/assets/NotionTrackerSettings-C8B5HK-a.js","/assets/Ontime-w-T9xZ9h.js","/assets/OrgChart-DUJpEzg6.js","/assets/Ovens-DeGo6pwt.js","/assets/OvensSettings-CZXgh2qy.js","/assets/Overview-hHoHRu_F.js","/assets/OwnerChip-ldAfNfYP.js","/assets/Pagination-WG97i3C5.js","/assets/People-DhOYCXJS.js","/assets/PerenaladkaFactTable-44YVSsFg.js","/assets/Permissions-BigLOdVX.js","/assets/PersonCard-BgEq4fFN.js","/assets/PlanFulfillment-B5g7SAyg.js","/assets/Production-OYpIQVe1.js","/assets/ProductionUpload-BchNkZ0H.js","/assets/Profile-D97hdRku.js","/assets/ProfileAvatar-7kkaK33f.js","/assets/ProfilesManagement-D7YYUMns.js","/assets/ProofCamera-C4xVcCg1.js","/assets/ProofPhoto-CJlH-P_K.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-BVGVGJKA.js","/assets/RawRows-DAZI2yHx.js","/assets/Reports-BtDiJRtb.js","/assets/RequestStateChip-BVoHOBx7.js","/assets/RichTextEditor-w3lo4nLN.js","/assets/SaveState-CFQw8gp8.js","/assets/SdPanelSettings-BGYYN4CJ.js","/assets/SearchInput-8mjmXuWK.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CJWOcKue.js","/assets/SetupTimes-BRnLnNa5.js","/assets/ShiftDaily-BFqXP1az.js","/assets/ShiftTimes-BdkUlKKd.js","/assets/SkuHistory-jTTSdnHE.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-D7tRjzHL.js","/assets/StaffListAtCheck-qaRn33tQ.js","/assets/StatusBadge-DJYdlAme.js","/assets/StatusBandsModal-Bq3n0AuC.js","/assets/TargetGoal-Dcg7eg9K.js","/assets/Targets-CYbMrUYI.js","/assets/TaskerSettings-Bee83soK.js","/assets/Tasks-QinGSz34.js","/assets/TgProfile-B3J3uCRq.js","/assets/TimeWheelPicker--GfvV2fm.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-yixP_-ci.js","/assets/TrelloAnalytics-CC1OL6lM.js","/assets/TrelloSettings-YQnFZocU.js","/assets/TrendChart-D-uA5LHp.js","/assets/TripleSpeedometer-eYa7zZrx.js","/assets/Trudoyomkost-CCsvcROD.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-1-hVqNHY.js","/assets/UsersManagement-D8y8x7C5.js","/assets/VerifixPage-BtE_EOze.js","/assets/VerifixParity-PtrKepHi.js","/assets/VfxApiMap-Kk2mC54w.js","/assets/VfxDictionaries-BUFZWC_X.js","/assets/VfxEmployees-BEomzHMO.js","/assets/VfxHrMoves-BjLGJ5Fk.js","/assets/VfxJobs-Dyuy_yC7.js","/assets/VfxPhoto-QdBI2A6y.js","/assets/VfxShifts-CSTZczC8.js","/assets/VfxState-DT6us-0X.js","/assets/VfxTimebooks-DRtmnTWN.js","/assets/VfxTimesheet-D1TrN6W3.js","/assets/WatchProgress-BGGbQ4tq.js","/assets/WebLogin-C6aNYRhJ.js","/assets/WorkersAttendance-fZNoDJ_S.js","/assets/WorkersComposition-CAQ58saj.js","/assets/WorkersMovements-BXrX_rYe.js","/assets/WorkersPage-tvt2YMl5.js","/assets/Zagruzka-AaqEM13N.js","/assets/ZagruzkaCell-D3EHp03_.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DT2swaLb.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-9rfQimeH.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DK0d6eNM.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-gFOpjnkJ.js","/assets/broadcastTree-C2FjGZI7.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CprxQrXG.js","/assets/categories-DlyLPBxs.js","/assets/cellMoveRefusal-DmH-2Dej.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BLd2-1gW.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C95iwhEj.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil--d9FAlNe.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BSwkfNZS.css","/assets/index-mwzSs7Rq.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D_HMsVxQ.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-gurHP6wP.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-B3E9FRIf.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BFTIETx5.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-B7IJqsB1.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Dq8HiiIA.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-C9_3YHYf.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CclM8LFh.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Df18-lw5.js","/assets/useMutation-BzR-Kfkd.js","/assets/useOpenParam-DV7hKCb7.js","/assets/useStatusBands-Bcnr59s5.js","/assets/useUrlScope-DArX-J6y.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BPDWUw_i.js","/assets/uz_cyrl-D1c5jM0S.js","/assets/vfx-hJky0zl_.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-BAOs9MIO.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
