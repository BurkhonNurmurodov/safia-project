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

const BUILD = "2026-12-05T13:04:30.451Z";
const PRECACHE = ["/","/assets/AdminPage-DQ7_BxgU.js","/assets/AdminTabs-D3DlnQzU.js","/assets/AiKeys-C2wU2ESQ.js","/assets/AnalysisBoard-TDeydLyh.js","/assets/ApiAccess-X1cZ8_oG.js","/assets/AppLauncher-3C9sn957.js","/assets/Arc-CtN7gXH4.js","/assets/Assessment-CxG77tmX.js","/assets/AssessmentGrade-Dwk6cztr.js","/assets/AssessmentList-Dmoe6F0y.js","/assets/Assistant-BIqnILuw.js","/assets/AttendanceCleanup-BHoXsraA.js","/assets/AttendanceUpload-B8PAPb50.js","/assets/AuditTable-C8oWzxij.js","/assets/Audits-C-TeuhXo.js","/assets/BolimsModal-BXU1gaSW.js","/assets/Brak-CYEZPmc5.js","/assets/BrigadirProfile-mYMKVIZX.js","/assets/BrigadirsKpi-CtIGzpdb.js","/assets/Broadcast-BZPMenCS.js","/assets/BroadcastReceivers-CgQDLldo.js","/assets/BroadcastRecord-Dr3h0JWm.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-BeioKWVL.js","/assets/CategoryLegendModal-BI6otfdl.js","/assets/CellConcerns-qIkrYfcO.js","/assets/CellDetails-CfrApygL.js","/assets/CellFormModal-DuFgkM-U.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-D5dvmJxa.js","/assets/Cells-DiQ7asUD.js","/assets/ColumnFilter-6pdWvOOH.js","/assets/ColumnsPicker-4byZMwGr.js","/assets/CommentsModal-B9mvQV71.js","/assets/ComparisonTable-BWzaFVIc.js","/assets/Concerns-ciZE7azW.js","/assets/ConcernsPieces-BIT7P7Dp.js","/assets/ContainerBolims-CdRBEmqy.js","/assets/ContainerFlow-CHVAyG5G.js","/assets/ContainerTotalsCard-Cufpxu0d.js","/assets/Containers-Bkyn3ZMO.js","/assets/CountStepper-C8ga3f3A.js","/assets/Daily-D293iKDg.js","/assets/DataSources-B_9qT72k.js","/assets/DataTable-BM5tRK8N.js","/assets/DateRangePicker-2yV3eIZz.js","/assets/DayReportView-DWUgUAjU.js","/assets/DayStepper-0IVpXAEI.js","/assets/DayStrip-Cncw262p.js","/assets/DbBackup-CM92PpIb.js","/assets/Defects-CgTIgdZz.js","/assets/DemoWorld-DdZjC3VP.js","/assets/DifferenceBreakdown-CzFJfMXH.js","/assets/DocAudit-BmjLEavi.js","/assets/DoneNoteModal-BXiNoKoe.js","/assets/Downtime-tK5JVhH-.js","/assets/Education-CgVNylbT.js","/assets/EducationLesson-CVr4sBPl.js","/assets/EmptyState-CnVcVhdH.js","/assets/Equipment-ClUcOGVh.js","/assets/Exam-8IVCJlFA.js","/assets/ExamAdmin-Bb2JSnAK.js","/assets/Factories-Dt4pfj5t.js","/assets/FactorySelect-B6Scrc3U.js","/assets/Gamification-ZGjv0eEZ.js","/assets/GroupBadge-C-_pth0i.js","/assets/HeatmapChart-BUqwysB2.js","/assets/HourlyContainers-F8Wrplaq.js","/assets/IdleCell-BM_Q0qgg.js","/assets/IdleOwners-CtbhqU4u.js","/assets/IdleSolutions-CmicgM-T.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-D3oIVd4D.js","/assets/Kelish-DvWeeg1i.js","/assets/Kitchen-C4ekIIGg.js","/assets/KpiBits-DZK_6XAw.js","/assets/KpiDeltaCard-zm-GbqSL.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BYytBNmJ.js","/assets/LeaderAppeal-BMyGR6BR.js","/assets/LeaderDailyTasks-B7aLPoEG.js","/assets/LeaderDayReport-BnPIezuV.js","/assets/LeaderNotCounting-O90lkuGu.js","/assets/LeaderTasksAdmin-Bv5HOjxO.js","/assets/LeaderUnitReport-ymyD34SH.js","/assets/Leaderboard-CRxxLBip.js","/assets/Leaders-1Q4K0Sm1.js","/assets/LeadersKpi-CGLnpur6.js","/assets/Lightbox-CgjPJWyu.js","/assets/LiveOverview-BTBswlCg.js","/assets/Login-CV7f8DrL.js","/assets/Logs-BtGC5yI6.js","/assets/LostWorkers-DwcNwn1Z.js","/assets/NotFound-DVUXbrX8.js","/assets/Notifications-BpUCGerB.js","/assets/NotionTasks-CA44NtRu.js","/assets/NotionTrackerSettings-D5-5g8J_.js","/assets/Ontime-DRrxLrFg.js","/assets/OrgChart-hQJ3uwIL.js","/assets/Ovens-rnNBDL07.js","/assets/OvensSettings-BEiZ3yvY.js","/assets/Overview-DekKwk69.js","/assets/OwnerChip-BXRGQ2RC.js","/assets/Pagination-DWno_szy.js","/assets/People-DGKOOcOG.js","/assets/PerenaladkaFactTable-cJ9nvZao.js","/assets/Permissions-B9ozwpp7.js","/assets/PersonCard-ISYhBv_j.js","/assets/PersonTile-B70X2gNB.js","/assets/PlanFulfillment-DTeCE1m_.js","/assets/Production-CSwhNhNu.js","/assets/ProductionUpload-BiF9VY8q.js","/assets/Profile-Bc1KVVeJ.js","/assets/ProfileAvatar-C2E8p9xn.js","/assets/ProfilesManagement-2JraXcVI.js","/assets/ProofCamera-BBIzmB8g.js","/assets/ProofPhoto-Dqx3NWo_.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-DF57_kmO.js","/assets/RawRows-Bc21aD1E.js","/assets/Reports-Nj-kG-Tk.js","/assets/RequestStateChip-CPT99yEq.js","/assets/RichTextEditor-CYTxkxZY.js","/assets/SaveState-DYIm65h4.js","/assets/SdPanelSettings-D9fSclIs.js","/assets/SearchInput-Bd4CWUqO.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-C4678I-s.js","/assets/ShiftDaily-U7DnuZhN.js","/assets/ShiftTimes-CiSbTo2k.js","/assets/SkuDetails-BhFLK4Km.js","/assets/SkuHistory-DrY_4T7K.js","/assets/Skus-BB9I5UuL.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-BCElE_w7.js","/assets/Staff-BeBMIdX2.js","/assets/StaffListAtCheck-IlJqMJrk.js","/assets/StatusBadge-A-tcjq1n.js","/assets/StatusBandsModal-DtYkw2uX.js","/assets/TargetGoal-C5L5IXR_.js","/assets/Targets-DndWVAO4.js","/assets/TaskerResults-Dt0SfcDS.js","/assets/TaskerSettings-CUX6IYoD.js","/assets/Tasks-D-NDfS_Z.js","/assets/TechAnalytics-BjGHmfCl.js","/assets/TechArchive-CejjKHfI.js","/assets/TechCells-BxHXKL_d.js","/assets/TechEntry-ByijXozN.js","/assets/TechJournal-Bg7sglvK.js","/assets/TechProblems-i3eNg-IC.js","/assets/TechReport-DOaiskYo.js","/assets/TechStandards-D9ozQbcg.js","/assets/TgProfile-BBNF9D5y.js","/assets/TimeWheelPicker-Ys8Utf7-.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-u1IDsFhJ.js","/assets/TrelloAnalytics-CNYULOb8.js","/assets/TrelloSettings-B7YTsudC.js","/assets/TrendChart-4F6rKbzA.js","/assets/TripleSpeedometer-CgKABQSP.js","/assets/Trudoyomkost-B719POY-.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BDmqEGCh.js","/assets/UsersManagement-CPZ69b6u.js","/assets/VerifixPage-D2yhHT-J.js","/assets/VerifixParity-DCG97v3d.js","/assets/VfxApiMap-CPqh8iNQ.js","/assets/VfxDictionaries-73CkBfrm.js","/assets/VfxEmployees-BPzFtpe6.js","/assets/VfxHrMoves-D9aKNzlb.js","/assets/VfxJobs-D7ujFoJ7.js","/assets/VfxPhoto-DSMDG2Pr.js","/assets/VfxShifts-B3OgJAA-.js","/assets/VfxState-BHBYvXe7.js","/assets/VfxTimebooks-B592KIMR.js","/assets/VfxTimesheet-B15-aSWe.js","/assets/WatchProgress-BUBlMuhg.js","/assets/WebLogin-CUMbhzjY.js","/assets/WorkersAttendance-CS0zUjfZ.js","/assets/WorkersComposition-CApvw4p_.js","/assets/WorkersMovements-CpcQmHev.js","/assets/WorkersPage-BfdCd2Af.js","/assets/Zagruzka-pZnMkZGY.js","/assets/ZagruzkaCell-Ds4S88uT.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CVVBZbz0.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-DvrZ5i6p.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-D9cV_oBl.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CMhs79ou.js","/assets/broadcastTree-DvLrkQS8.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-CntgwjPy.js","/assets/categories-KAFG6OTY.js","/assets/cellMoveRefusal-x-sfVEXR.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BatzH_WV.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Ds3kt9Xk.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-0-YuG3Tv.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-B_JJnAZ_.js","/assets/index-CPr9O8rC.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DgK1LWqo.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-W_XZQrmN.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DHZtYA4v.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DqdvAtPH.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-D_2BTAgn.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BW-CMRLt.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-B1jvRkXX.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-rEuUMK4r.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Bz31pswT.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-COJ3rpf2.js","/assets/useMutation-CJMGpzCP.js","/assets/useOpenParam-DNqSf0_F.js","/assets/useStatusBands-CizW9mMY.js","/assets/useUrlScope-BqKwBgoL.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-BnAFMxou.js","/assets/uz_cyrl-oWDHqr3r.js","/assets/vfx-Db6FSz_N.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BT5viHM_.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
