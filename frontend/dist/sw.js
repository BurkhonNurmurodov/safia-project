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

const BUILD = "2026-12-02T18:23:44.894Z";
const PRECACHE = ["/","/assets/AdminPage-B1oZ6A1H.js","/assets/AdminTabs-B0W4CiH9.js","/assets/AiKeys-j0eB_vu8.js","/assets/AnalysisBoard-LMQbjY_e.js","/assets/ApiAccess-C8ZZRwMq.js","/assets/AppLauncher-BifUj1Fj.js","/assets/Arc-dfm83-kd.js","/assets/Assessment-DFU7FP95.js","/assets/AssessmentGrade-D91Z-VBU.js","/assets/AssessmentList-DC3m8Hsl.js","/assets/Assistant-CWVAsBKK.js","/assets/AttendanceCleanup-BnyDdj9M.js","/assets/AttendanceUpload-IqO8e16F.js","/assets/AuditTable-CTBfcy8F.js","/assets/Audits-Cow6xBBO.js","/assets/BolimsModal-BNb_L0K6.js","/assets/BrigadirProfile-Bvma2ZVX.js","/assets/BrigadirsKpi-BuDiU2To.js","/assets/Broadcast-Uby5NNML.js","/assets/BroadcastReceivers-B6x_gqH-.js","/assets/BroadcastRecord-DIIyoIy-.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-BLLjEY0F.js","/assets/CategoryLegendModal--ugoWBHE.js","/assets/CellConcerns-BGdNLE7K.js","/assets/CellDetails-DKTxL0vX.js","/assets/CellFormModal-C6eBIOR5.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-_PCt-BhX.js","/assets/Cells-CP-ncRn1.js","/assets/ColumnFilter-DchGi8y6.js","/assets/ColumnsPicker-CzDhvHEf.js","/assets/CommentsModal-hZ4XMo0T.js","/assets/ComparisonTable-CmYTk4VU.js","/assets/Concerns-CwkT82JT.js","/assets/ConcernsPieces-D1t2l4XO.js","/assets/ContainerBolims-C9jemN2p.js","/assets/ContainerFlow-BOzL6e7R.js","/assets/ContainerTotalsCard-KCuCB4sX.js","/assets/Containers-CrdVPLS-.js","/assets/CountStepper-b1Ajy75A.js","/assets/Daily-BM2KmjaT.js","/assets/DataSources-BaG3zMgS.js","/assets/DataTable-C0tAngFC.js","/assets/DateRangePicker-BsTdLGfk.js","/assets/DayReportView-CjiZ36M6.js","/assets/DayStepper-DRnYLYMC.js","/assets/DayStrip-Bmyyw7qn.js","/assets/DbBackup-BFw38tsV.js","/assets/Defects-CJbBZH03.js","/assets/DemoWorld-CRinNfyP.js","/assets/DifferenceBreakdown-C14SyL01.js","/assets/DocAudit-CCuJRWWK.js","/assets/DoneNoteModal-Y3MSpWDJ.js","/assets/Downtime-BRohOdrl.js","/assets/Education-BiT4YnYf.js","/assets/EducationLesson-BAFbk4J8.js","/assets/EmptyState-B9g1hbYU.js","/assets/Equipment-DXfZvMyF.js","/assets/Exam-B0fMvvho.js","/assets/ExamAdmin-B5mrn5jD.js","/assets/Factories-CJ3Co4w9.js","/assets/FactorySelect-C1qPKxw5.js","/assets/Gamification-BItnVYp0.js","/assets/GroupBadge-BiiAH6BQ.js","/assets/HeatmapChart-BvRlAxvW.js","/assets/HourlyContainers-BaC1c3dk.js","/assets/IdleCell-CX-uSsJK.js","/assets/IdleOwners-BcEv-2VK.js","/assets/IdleSolutions-7_osxSAM.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-D8sBsGUv.js","/assets/Kelish-Dd3YzGMl.js","/assets/Kitchen-CGweHV2p.js","/assets/KpiBits-DPgGBjuG.js","/assets/KpiDeltaCard-DjQzxe7I.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-DMI5H-je.js","/assets/LeaderAppeal-CXnJ0ccV.js","/assets/LeaderDailyTasks-Dt0-Tam4.js","/assets/LeaderDayReport-BAT_MWez.js","/assets/LeaderNotCounting-CzvCZZeA.js","/assets/LeaderTasksAdmin-CBqtmD47.js","/assets/LeaderUnitReport-D6AdJYpY.js","/assets/Leaderboard-JlQj7ImF.js","/assets/Leaders-Cvw7NnPD.js","/assets/LeadersKpi-BirnPKtt.js","/assets/Lightbox-q6WESvP_.js","/assets/LiveOverview-ClKKE0CS.js","/assets/Login-DDUgulKo.js","/assets/Logs-CHeLQmzV.js","/assets/LostWorkers-UaqmiPUA.js","/assets/NotFound-9d_6MXUs.js","/assets/Notifications-SEZxHgAA.js","/assets/NotionTasks-C-ar3jak.js","/assets/NotionTrackerSettings-DyzmZw0M.js","/assets/Ontime-85tttmf_.js","/assets/OrgChart-CsNy9AtJ.js","/assets/Ovens-BqnqXh4S.js","/assets/OvensSettings-uDT0ExY1.js","/assets/Overview-BQ36ZGw8.js","/assets/OwnerChip-CErgHLki.js","/assets/Pagination-TJb7C2K3.js","/assets/People-D1SPQNiO.js","/assets/PerenaladkaFactTable-DZ9udyQy.js","/assets/Permissions-DLElrikm.js","/assets/PersonCard-C7o_9qqG.js","/assets/PersonTile-CLA8q8I3.js","/assets/PlanFulfillment-BPfVHIYB.js","/assets/Production-D4u2heWD.js","/assets/ProductionUpload-Dy_UVWuK.js","/assets/Profile-1pmfE7iQ.js","/assets/ProfileAvatar-CRL6j9Vs.js","/assets/ProfilesManagement-CJizo8kq.js","/assets/ProofCamera-BddTaS1T.js","/assets/ProofPhoto-CsEen7id.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-CKMpVVra.js","/assets/RawRows-exw_S5mv.js","/assets/Reports-CXQIXtnF.js","/assets/RequestStateChip-CYIYNkvF.js","/assets/RichTextEditor-C1b6Zy-3.js","/assets/SaveState-k_EQFCpa.js","/assets/SdPanelSettings-BWx9rZHL.js","/assets/SearchInput-JNbumVC0.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-3H88r6YN.js","/assets/ShiftDaily-CBF9dORc.js","/assets/ShiftTimes-CC7PpBR0.js","/assets/SkuDetails-Jnph271e.js","/assets/SkuHistory-ZwHxAEeT.js","/assets/Skus-2irM9Enf.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-CWMEBTdx.js","/assets/Staff-zMwPsyQP.js","/assets/StaffListAtCheck-B-1U83p0.js","/assets/StatusBadge-DxhIyBxN.js","/assets/StatusBandsModal-yCP2vy6H.js","/assets/TargetGoal-Da-jBaag.js","/assets/Targets-Bcbmwr-i.js","/assets/TaskerResults-_0GR09_T.js","/assets/TaskerSettings-CLzBC7fU.js","/assets/Tasks-CNyMil_N.js","/assets/TgProfile-BayDxbbV.js","/assets/TimeWheelPicker-ojdT_8VL.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-B66BmMPS.js","/assets/TrelloAnalytics-D85ju3hP.js","/assets/TrelloSettings-CP-qdLuz.js","/assets/TrendChart-CtMvV57X.js","/assets/TripleSpeedometer-nlkP85oS.js","/assets/Trudoyomkost-Dlv_LCZQ.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CzPS9Len.js","/assets/UsersManagement-D94UmZSC.js","/assets/VerifixPage-Dz4iKbIh.js","/assets/VerifixParity-DYKiBgxB.js","/assets/VfxApiMap-Dm6Rw7nv.js","/assets/VfxDictionaries-CXhBtfTR.js","/assets/VfxEmployees-Bse3DoHT.js","/assets/VfxHrMoves-DBBH9RWr.js","/assets/VfxJobs-DtcXamEl.js","/assets/VfxPhoto-DKj2PcRC.js","/assets/VfxShifts-DS-ElhkP.js","/assets/VfxState-BubbFfDh.js","/assets/VfxTimebooks-Cmk1A71M.js","/assets/VfxTimesheet-BvTkS7s2.js","/assets/WatchProgress-JM79Csj0.js","/assets/WebLogin-DmJ2tPSO.js","/assets/WorkersAttendance-Dy6phPuJ.js","/assets/WorkersComposition-B8dDymZw.js","/assets/WorkersMovements-CbrRT1iS.js","/assets/WorkersPage-Bn3Pm-Qz.js","/assets/Zagruzka-WeXCxto3.js","/assets/ZagruzkaCell-x8Z8s1Ze.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BBVK-sPy.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-C61NApQ2.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Bubiygsm.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CSw_n2HT.js","/assets/broadcastTree-BvKVYBNi.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-THC5AY4T.js","/assets/categories-CNxuVGnz.js","/assets/cellMoveRefusal-D5QcKXIG.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BtGdxo4x.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-bGF_Vn9_.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-3RjwNyyv.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index--nZL8zT1.js","/assets/index-CuQ0pfim.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DWK3Jggv.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DmYQTvRo.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BuOKpnY7.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Ci4Cd_8E.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-XhJu8Nfg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-ByDE57od.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-KB5CH2n1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CBrUol2Q.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-B77EnA83.js","/assets/useMutation-DXOoUcVK.js","/assets/useOpenParam-CFkANoUG.js","/assets/useStatusBands-CAlwPrwK.js","/assets/useUrlScope-1CWh23Vj.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-De_Dbzqc.js","/assets/uz_cyrl-3YlUTsej.js","/assets/vfx-Dllul3tf.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DLNNIX2w.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
