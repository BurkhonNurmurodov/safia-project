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

const BUILD = "2026-11-29T05:31:16.735Z";
const PRECACHE = ["/","/assets/AdminPage-a9FBkn6j.js","/assets/AdminTabs-BqTJ_YFg.js","/assets/AiKeys-EaWLsx8r.js","/assets/AnalysisBoard-BjynIZiR.js","/assets/ApiAccess-mhz0sO7P.js","/assets/AppLauncher-bj4yTGFq.js","/assets/Arc-CiT0Nw6P.js","/assets/Assessment-ih0ZoEYj.js","/assets/AssessmentGrade-Zzf9Ck10.js","/assets/AssessmentList-BvVotgAD.js","/assets/Assistant-CLMZX1ZY.js","/assets/AttendanceCleanup-CHTtjr5A.js","/assets/AttendanceUpload-Ba8ihmUh.js","/assets/AuditTable-H4JlIUcA.js","/assets/Audits-CmEkmeK6.js","/assets/BolimsModal-4lCXfyl8.js","/assets/BrigadirProfile-COA3FWLr.js","/assets/BrigadirsKpi-DcHrfOz-.js","/assets/Broadcast-Cn8oOuB2.js","/assets/BroadcastReceivers-BdUpie8t.js","/assets/BroadcastRecord-BKut35Lg.js","/assets/CatLockNotice-CpV4IHgg.js","/assets/CategoryLegendModal-loDRWpOe.js","/assets/CellConcerns-D2KlV7tm.js","/assets/CellDetails-CYbdIKOK.js","/assets/CellFormModal-9K4MRUeh.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-BpeoR05b.js","/assets/Cells-C1eb_uX7.js","/assets/ColumnFilter-D--_NLi7.js","/assets/ColumnsPicker-D3XqiOcA.js","/assets/CommentsModal-CU2PvnU_.js","/assets/ComparisonTable-Dy0R_yhs.js","/assets/Concerns-Ck7Iaot8.js","/assets/ConcernsPieces-CzqtRI9n.js","/assets/ContainerBolims-D56awChi.js","/assets/ContainerFlow-CuQ2mIfo.js","/assets/ContainerTotalsCard-BWHseKds.js","/assets/Containers-DRLum8Ss.js","/assets/CountStepper-Bt1mfb-9.js","/assets/Daily-2-XUH_R1.js","/assets/DataSources-DWu_CYJ2.js","/assets/DataTable-JIkDJrPs.js","/assets/DateRangePicker-BX9Y6Nyc.js","/assets/DayReportView-CfWLTjUl.js","/assets/DayStepper-DfEhAC0Y.js","/assets/DayStrip-DEFTxtuz.js","/assets/DbBackup-DtSIlJzq.js","/assets/DifferenceBreakdown-BeWQRDdm.js","/assets/DocAudit-CKepUO9L.js","/assets/DoneNoteModal-q-XdzgNg.js","/assets/Downtime-CTJV2-s5.js","/assets/Education-BZbPWkus.js","/assets/EducationLesson-BmGnG6jG.js","/assets/EmptyState-S7jS80af.js","/assets/Equipment-CNdwpMao.js","/assets/Exam-BXruzv9l.js","/assets/ExamAdmin-Ck-58CAD.js","/assets/Factories-CFNztZhj.js","/assets/FactorySelect-Dk6MWPSH.js","/assets/Gamification-CmheAyts.js","/assets/GroupBadge-CM7I-vZp.js","/assets/HeatmapChart-BeaXG8w0.js","/assets/HourlyContainers-Czn9wBHl.js","/assets/IdleCell-D8NaU-Rv.js","/assets/IdleOwners-Eft3KZXm.js","/assets/IdleSolutions-DC0RJfWo.js","/assets/KPICard-B2pLGLTE.js","/assets/Kaizen-CHmdgC5A.js","/assets/Kelish-BwPBZE6V.js","/assets/Kitchen-D4PFo6Ip.js","/assets/KpiBits-CK0usW5t.js","/assets/KpiDeltaCard-BdD8TYwl.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-CGKA59rC.js","/assets/LeaderAppeal-xV0v5MGJ.js","/assets/LeaderDailyTasks-4cdtDjmi.js","/assets/LeaderDayReport-CWu-CGLi.js","/assets/LeaderNotCounting-B7BDxtAf.js","/assets/LeaderTasksAdmin-Dfb7mcSZ.js","/assets/LeaderUnitReport-D6yB8RDm.js","/assets/Leaderboard-wf_ncv5A.js","/assets/Leaders-DJu5zMev.js","/assets/LeadersKpi-VEmJDabk.js","/assets/Lightbox-BCQBGU_q.js","/assets/LiveOverview-R6i5vZy1.js","/assets/Login-bznltpV5.js","/assets/Logs-bUv6-CkZ.js","/assets/LostWorkers-DHrxYH9L.js","/assets/NotFound-jhKBQ4rx.js","/assets/Notifications-DIY54bYR.js","/assets/NotionTasks-BEqkIvQf.js","/assets/NotionTrackerSettings-CebXxBT1.js","/assets/Ontime-CyStFrwl.js","/assets/OrgChart-lhdtqc8n.js","/assets/Ovens-A_Ar5DLF.js","/assets/OvensSettings-LeM_mmJx.js","/assets/Overview-B2TwJfOw.js","/assets/OwnerChip-UmNKY4Yr.js","/assets/Pagination-B7Z_eNcI.js","/assets/People-BikZlpAJ.js","/assets/PerenaladkaFactTable-Dffpps1m.js","/assets/Permissions-Cr7lM8I6.js","/assets/PersonCard-CE71FmUU.js","/assets/PlanFulfillment-5Lwzk0_u.js","/assets/Production-7PAx2lmJ.js","/assets/ProductionUpload-pRcB1bbz.js","/assets/Profile-CQrE9-kf.js","/assets/ProfileAvatar-D9_ro_kr.js","/assets/ProfilesManagement-Bp7WuE8P.js","/assets/ProofCamera-BjX4zLwX.js","/assets/ProofPhoto-BI9IvSBo.js","/assets/Quality-xrs61gyl.js","/assets/RawRows-D0gENJIb.js","/assets/Reports-Dsk5vghI.js","/assets/RequestStateChip-DGPDGcNa.js","/assets/RichTextEditor-izSXLKNN.js","/assets/SaveState-Hs7IKwlD.js","/assets/SdPanelSettings-8Znbhwdz.js","/assets/SearchInput-CQgNrp2K.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-Dbo7cSLO.js","/assets/ShiftDaily-BkKYOEJQ.js","/assets/ShiftTimes-CsZbVTw1.js","/assets/SkuHistory-BZc2zOta.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-B_M7L4Cu.js","/assets/StaffListAtCheck-CZE-ex_6.js","/assets/StatusBadge-Dn_pioVb.js","/assets/StatusBandsModal-DZQ14rxI.js","/assets/TargetGoal-Daq5ryDM.js","/assets/Targets-CkE8xBTz.js","/assets/TaskerSettings-BAeWfZlY.js","/assets/Tasks-kAZRAyhV.js","/assets/TgProfile-DHb_Ggc-.js","/assets/TimeWheelPicker-CYwJiuhb.js","/assets/Tooltip-DUn0sq46.js","/assets/TranslationsEditor-CojWI0eY.js","/assets/TrelloAnalytics--npz7pzp.js","/assets/TrelloSettings-BLRk5H45.js","/assets/TrendChart-DjbhzXm7.js","/assets/TripleSpeedometer-DEJy59Mp.js","/assets/Trudoyomkost-ktzHCfnX.js","/assets/UploadDropzone-CIb3icF6.js","/assets/UsersActivity-D6ST5-yD.js","/assets/UsersManagement-LUak6kj2.js","/assets/VerifixPage-DbL5lroQ.js","/assets/VerifixParity-CPq0Bey1.js","/assets/VfxApiMap-_Rs_qdqE.js","/assets/VfxDictionaries-DKYi_rDh.js","/assets/VfxEmployees-CFHfHkoZ.js","/assets/VfxHrMoves-BIfk8oNs.js","/assets/VfxJobs-BCaKSJkP.js","/assets/VfxPhoto-ugx1tiq5.js","/assets/VfxShifts-BUxCgiJV.js","/assets/VfxState-CSeVGJp1.js","/assets/VfxTimebooks-dQdB0mGe.js","/assets/VfxTimesheet-BoLyU3zW.js","/assets/WatchProgress-CZsLQDJS.js","/assets/WebLogin-W6ghj_vL.js","/assets/WorkersAttendance-Bx6NJmdG.js","/assets/WorkersComposition-DqJO7pgJ.js","/assets/WorkersMovements-B1crlvcY.js","/assets/WorkersPage-DG6dtVtB.js","/assets/Zagruzka-DmO-saZx.js","/assets/ZagruzkaCell-DFU5meff.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-Dbj-Yry8.js","/assets/api-D_IoyhCc.js","/assets/appealTask-B69_gdbD.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DyarB0CS.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Dw-6O8xc.js","/assets/broadcastTree-DbMg0Ane.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BITQBliW.js","/assets/categories-BthJNQyI.js","/assets/cellMoveRefusal-BMHWo7Q-.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CZNtsDVC.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BdMD3_4r.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-YC8vWQ0x.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DpR-JZ1W.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-B28B1UFN.css","/assets/index-tCXlZDP4.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C415jr2I.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DnRM6wJQ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BSr6ymFS.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-gaFZPvZC.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-Bvd_J7w2.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BCLC-Twv.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DfiGA93L.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-AstryqHp.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BgFur9sx.js","/assets/useMutation-x5VphCEb.js","/assets/useOpenParam-BGkiZLND.js","/assets/useStatusBands-BHIZIdHj.js","/assets/useUrlScope-CTBrIkBz.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-D6OcoRTS.js","/assets/uz_cyrl-CQSLGajg.js","/assets/vfx-DKkJ0FER.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-Dr2nESwh.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
