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

const BUILD = "2026-11-30T19:07:21.082Z";
const PRECACHE = ["/","/assets/AdminPage-8E7-xseH.js","/assets/AdminTabs-DMfpXRSg.js","/assets/AiKeys-Cb-_nUf1.js","/assets/AnalysisBoard-DR7QfGvY.js","/assets/ApiAccess-BtR4L-1I.js","/assets/AppLauncher-DuQoUcio.js","/assets/Arc-KmbUK_CB.js","/assets/Assessment-DffnEp5c.js","/assets/AssessmentGrade-CKTCB8oG.js","/assets/AssessmentList-CsJcqVZU.js","/assets/Assistant-097wNflz.js","/assets/AttendanceCleanup-lxJkYNWQ.js","/assets/AttendanceUpload-C5CQCX6f.js","/assets/AuditTable-CUhhvbsB.js","/assets/Audits-D3FiXka4.js","/assets/BolimsModal-CJPAKXh3.js","/assets/BrigadirProfile-CfTO_Oiv.js","/assets/BrigadirsKpi-sVEEuL-m.js","/assets/Broadcast-BZ9Ebnuo.js","/assets/BroadcastReceivers-snztDs_U.js","/assets/BroadcastRecord-CN6S24tO.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-CAboAvJG.js","/assets/CategoryLegendModal-BKi13h0c.js","/assets/CellConcerns-DypR9KaV.js","/assets/CellDetails-DJHicSj1.js","/assets/CellFormModal-Ct1p3nTf.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-Cp9mNWdi.js","/assets/Cells-DB5-jOEt.js","/assets/ColumnFilter-rAH2jKzu.js","/assets/ColumnsPicker-DiLHH0KJ.js","/assets/CommentsModal-BXHT5CMO.js","/assets/ComparisonTable-ES4X5wE3.js","/assets/Concerns-BWYOHkTN.js","/assets/ConcernsPieces-Dv959hwo.js","/assets/ContainerBolims-CjLR-JWy.js","/assets/ContainerFlow-CoXxmu0z.js","/assets/ContainerTotalsCard-Cta3eRza.js","/assets/Containers-DSL96Fd5.js","/assets/CountStepper-Bq9TLDJJ.js","/assets/Daily-BVZs4Zm1.js","/assets/DataSources-CV9sOu00.js","/assets/DataTable-CRcGwcrT.js","/assets/DateRangePicker-B0dI7iIE.js","/assets/DayReportView-DsXdrUjQ.js","/assets/DayStepper-DisKLWs0.js","/assets/DayStrip-DPZ8okEw.js","/assets/DbBackup-CwSA2ksT.js","/assets/Defects-Wdngn9WQ.js","/assets/DemoWorld-CAJ-HQiT.js","/assets/DifferenceBreakdown-5HrwhkNe.js","/assets/DocAudit-CvFB3Raq.js","/assets/DoneNoteModal-CYxC6L0L.js","/assets/Downtime-BNEjUT7-.js","/assets/Education-D-YN87l7.js","/assets/EducationLesson-DkNxT8I8.js","/assets/EmptyState-DLX6RswX.js","/assets/Equipment-Cdl4KJLf.js","/assets/Exam-DiHv5v9K.js","/assets/ExamAdmin-CyyU_wHe.js","/assets/Factories-DcfcRKoc.js","/assets/FactorySelect-DhD3JQVs.js","/assets/Gamification-Br-9_I5T.js","/assets/GroupBadge-DzkyuWMk.js","/assets/HeatmapChart-CgqanSqs.js","/assets/HourlyContainers-rCwl1wjI.js","/assets/IdleCell-Bm6KaiXf.js","/assets/IdleOwners-D0K0iokI.js","/assets/IdleSolutions-B1FXTzPQ.js","/assets/KPICard-C6FxMW8B.js","/assets/Kaizen-C03wHMxe.js","/assets/Kelish-WaBm8HD1.js","/assets/Kitchen-B8bTg_w5.js","/assets/KpiBits-CrQ4AbnW.js","/assets/KpiDeltaCard-B087G6CJ.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-lKijfXI6.js","/assets/Layout-CPYQZOYS.js","/assets/LeaderAppeal-C7CD7MAu.js","/assets/LeaderDailyTasks-DiIUcWUP.js","/assets/LeaderDayReport--FMjk3wN.js","/assets/LeaderNotCounting-DzFNud9C.js","/assets/LeaderTasksAdmin-DSq3GiwK.js","/assets/LeaderUnitReport-D8kYu7Z8.js","/assets/Leaderboard-ILYjR9fW.js","/assets/Leaders-Dd4jWSEQ.js","/assets/LeadersKpi-BqP-50pt.js","/assets/Lightbox-rvBX51bx.js","/assets/LiveOverview-DqTkWFnD.js","/assets/Login-CF4ANrai.js","/assets/Logs-DFqqWUaQ.js","/assets/LostWorkers-BBXUVUfm.js","/assets/NotFound-Ck23AZVt.js","/assets/Notifications-CL1RZtGX.js","/assets/NotionTasks-BhGLK-o5.js","/assets/NotionTrackerSettings-D-uPP8FF.js","/assets/Ontime-yJ_--PIE.js","/assets/OrgChart-IGBr7YTb.js","/assets/Ovens-DdGYIOoX.js","/assets/OvensSettings-DFYAIKT0.js","/assets/Overview-wSKd5A4T.js","/assets/OwnerChip-iTLIZV0W.js","/assets/Pagination-BoU1SK0b.js","/assets/People-wAakC8ye.js","/assets/PerenaladkaFactTable-DQSal7RV.js","/assets/Permissions-CiHihN4Y.js","/assets/PersonCard-Baz7sn_V.js","/assets/PlanFulfillment-DgsocpJv.js","/assets/Production-B8UwHlCk.js","/assets/ProductionUpload-Cwn2KysB.js","/assets/Profile-Dk_C8kIk.js","/assets/ProfileAvatar-BOmr9cmj.js","/assets/ProfilesManagement-BFOsN1o7.js","/assets/ProofCamera-DPAJ9tgq.js","/assets/ProofPhoto-DLeNj66a.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-B_F4CdUH.js","/assets/RawRows-Cr8O_yR2.js","/assets/Reports-9SqaAPd9.js","/assets/RequestStateChip-Dnodhjh3.js","/assets/RichTextEditor-BpzTn7JV.js","/assets/SaveState-CvqScHpY.js","/assets/SdPanelSettings-BLqUuvrw.js","/assets/SearchInput--e1iz7pI.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CJWOcKue.js","/assets/SetupTimes-CrXQaBzu.js","/assets/ShiftDaily-At_BtfQ2.js","/assets/ShiftTimes-CZKTTGiP.js","/assets/SkuHistory-CHnBbRBW.js","/assets/SortableList-DOhwkFAY.js","/assets/Staff-D-oC8419.js","/assets/StaffListAtCheck-BIVOa8UF.js","/assets/StatusBadge-B62KTsrH.js","/assets/StatusBandsModal-CUgtTW97.js","/assets/TargetGoal-rc0feZPa.js","/assets/Targets-0WVOSC46.js","/assets/TaskerSettings-CtYwvjki.js","/assets/Tasks-wlZRwXJc.js","/assets/TgProfile-Dzjtbq03.js","/assets/TimeWheelPicker-syDBw3Sq.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-C1nDcUS4.js","/assets/TrelloAnalytics-BWZLsAQ5.js","/assets/TrelloSettings-BNbXE0vA.js","/assets/TrendChart-kjt8HEhg.js","/assets/TripleSpeedometer-umFZ7OX-.js","/assets/Trudoyomkost-BwNHZjXH.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-U7ssGPeE.js","/assets/UsersManagement-DJduPlbw.js","/assets/VerifixPage-DOBrhbVx.js","/assets/VerifixParity-NIY859eX.js","/assets/VfxApiMap-DcEYAqyP.js","/assets/VfxDictionaries-CfHu4fbf.js","/assets/VfxEmployees-Cg8HhUEb.js","/assets/VfxHrMoves-Dbx04bBP.js","/assets/VfxJobs-mAyW0t5H.js","/assets/VfxPhoto-CcVbxiqr.js","/assets/VfxShifts-BZ4THCu-.js","/assets/VfxState-BGu_Qcjq.js","/assets/VfxTimebooks-Cr0EaLFO.js","/assets/VfxTimesheet-DulhOzpm.js","/assets/WatchProgress-DVnGuLjB.js","/assets/WebLogin-CEkGEIkc.js","/assets/WorkersAttendance-1ycOsoAs.js","/assets/WorkersComposition-CYlGzG2H.js","/assets/WorkersMovements-v8BhdOLe.js","/assets/WorkersPage-CrSjga14.js","/assets/Zagruzka-DNX81AQd.js","/assets/ZagruzkaCell-B4oJsO08.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-Bn-hHuhI.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-CxSY_nQo.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DZzhTVkl.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Ci35vPLi.js","/assets/broadcastTree-BQvCv8Do.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-YdB6EqjI.js","/assets/categories-BWadfRVV.js","/assets/cellMoveRefusal-BBNfX34h.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DABoTyN0.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-NdXBtD_c.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-C_pZfeDq.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C3UY2GIJ.css","/assets/index-Dn5o_Q8S.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CBNvgHfC.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BOHX7J2z.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BvN-PTVr.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B1mYharZ.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bw96DTnj.js","/assets/ru-CAmsE5gT.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Qn0Ufzi1.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Kolg75MG.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-ccntwQwe.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-4gCkmCd4.js","/assets/useMutation-_Nohrwcv.js","/assets/useOpenParam-DR2ZXn3L.js","/assets/useStatusBands-X7-2Rg0s.js","/assets/useUrlScope-Dl9zfGxu.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-B9MsluGR.js","/assets/uz_cyrl-DBo0QDqx.js","/assets/vfx-BsQDctA7.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DNa_sAuX.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
