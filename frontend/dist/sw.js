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

const BUILD = "2026-11-30T11:20:36.086Z";
const PRECACHE = ["/","/assets/AdminPage-CKMvAXnv.js","/assets/AdminTabs-eOpOkHSp.js","/assets/AiKeys-DjCFDWwB.js","/assets/AnalysisBoard-bwU3-ZMp.js","/assets/ApiAccess-Dk7182v4.js","/assets/AppLauncher-DcEbTFDk.js","/assets/Arc-DckdSGM7.js","/assets/Assessment-D8TdPw1O.js","/assets/AssessmentGrade-CqTEGS_4.js","/assets/AssessmentList-C4Xl-k1M.js","/assets/Assistant-DlxByL9u.js","/assets/AttendanceCleanup-neVmYf1y.js","/assets/AttendanceUpload-Dy_UKxBq.js","/assets/AuditTable-d_f-IJpi.js","/assets/Audits-QNvbL1ug.js","/assets/BolimsModal-D1rmSfef.js","/assets/BrigadirProfile-BlHr7dyV.js","/assets/BrigadirsKpi-BffNlmmR.js","/assets/Broadcast-D9fUpXWT.js","/assets/BroadcastReceivers-CiWU7zp0.js","/assets/BroadcastRecord-DFPH36oD.js","/assets/CatLockNotice-DTiYdKtd.js","/assets/CategoryLegendModal-CjGC-r3g.js","/assets/CellConcerns-DubGeom7.js","/assets/CellDetails-Cvwo_9Rz.js","/assets/CellFormModal-bKroFf6r.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-DxlVQlIz.js","/assets/Cells-CCFc0PP3.js","/assets/ColumnFilter-Dksp_w4Q.js","/assets/ColumnsPicker-Cyss7WQg.js","/assets/CommentsModal-BL1m1KrC.js","/assets/ComparisonTable-BqngQs-8.js","/assets/Concerns-CVMxCYyn.js","/assets/ConcernsPieces-u_Pio2V4.js","/assets/ContainerBolims-2R2KoYGr.js","/assets/ContainerFlow-CjzFOS2m.js","/assets/ContainerTotalsCard-BBXzHJIh.js","/assets/Containers-Ckbw8qCE.js","/assets/CountStepper-WAqyEfuR.js","/assets/Daily-CYz7lBeh.js","/assets/DataSources-De6FXoNE.js","/assets/DataTable-_WtDXt0j.js","/assets/DateRangePicker-BpE-pOiU.js","/assets/DayReportView-DWDmL_0g.js","/assets/DayStepper-Dr9caOjT.js","/assets/DayStrip-C4FNBep1.js","/assets/DbBackup-DJ7Au2L-.js","/assets/Defects-BnW6WDR9.js","/assets/DemoWorld-DHBbKfQ_.js","/assets/DifferenceBreakdown-V5b0pBqd.js","/assets/DocAudit-stvFl5T1.js","/assets/DoneNoteModal-BjTM_y2t.js","/assets/Downtime-BFvaubD5.js","/assets/Education-V94brgvb.js","/assets/EducationLesson-BG0gQp9i.js","/assets/EmptyState-K2cYyO-R.js","/assets/Equipment-CKxC9HuL.js","/assets/Exam-DW8wCiXp.js","/assets/ExamAdmin-D2Y6kElp.js","/assets/Factories-Dv10g6D6.js","/assets/FactorySelect-vLb7smXg.js","/assets/Gamification-CXXMtXdF.js","/assets/GroupBadge-D4h9uhVe.js","/assets/HeatmapChart-CXE2QMTo.js","/assets/HourlyContainers-C1QFo_to.js","/assets/IdleCell-zPJwbkbw.js","/assets/IdleOwners-nSgO8sXd.js","/assets/IdleSolutions-CIwyLQt4.js","/assets/KPICard-Dh2ViePH.js","/assets/Kaizen-B2BlXAb2.js","/assets/Kelish-C0vqOanU.js","/assets/Kitchen-BrQP8l4W.js","/assets/KpiBits-pdXXM4eT.js","/assets/KpiDeltaCard-D0KhyH-t.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-ChMl9k1i.js","/assets/LeaderAppeal-DKiPQGdR.js","/assets/LeaderDailyTasks-CterYW3u.js","/assets/LeaderDayReport-Ctjfl2nH.js","/assets/LeaderNotCounting-DXWcwTS5.js","/assets/LeaderTasksAdmin-BHqU5GVA.js","/assets/LeaderUnitReport-CDzU3dKs.js","/assets/Leaderboard-BfnsH_0V.js","/assets/Leaders-DTRXbJi5.js","/assets/LeadersKpi-CWZk-q-h.js","/assets/Lightbox-B_r6NMvZ.js","/assets/LiveOverview-C4Oa7Spj.js","/assets/Login-tlcYBDa0.js","/assets/Logs-DsXZC0-u.js","/assets/LostWorkers-BdbUHnkF.js","/assets/NotFound-B9FxIB3r.js","/assets/Notifications-BzySH7zJ.js","/assets/NotionTasks-KZd_ooFM.js","/assets/NotionTrackerSettings-DLqyeMeq.js","/assets/Ontime-DMH8u0nU.js","/assets/OrgChart-GVmfTr3Q.js","/assets/Ovens-DPugngId.js","/assets/OvensSettings-CT_dlGYS.js","/assets/Overview-CDjmJ5IZ.js","/assets/OwnerChip-W8Jgd8hc.js","/assets/Pagination-CJz7UAaJ.js","/assets/People-DqKx3aFr.js","/assets/PerenaladkaFactTable-2SKIsS-e.js","/assets/Permissions-BRFBp51q.js","/assets/PersonCard-CQy_mfnq.js","/assets/PlanFulfillment-DNOEZgoo.js","/assets/Production-Czy_YSro.js","/assets/ProductionUpload-Dbq_Iatw.js","/assets/Profile-CVNSFKJ-.js","/assets/ProfileAvatar-BN2s4GNs.js","/assets/ProfilesManagement-ka11hZKa.js","/assets/ProofCamera-Ctvos0Sr.js","/assets/ProofPhoto-DB7T9h1z.js","/assets/QtyCell-ByiiB_XZ.js","/assets/Quality-Ca9S8J99.js","/assets/RawRows-UYNkYyzS.js","/assets/Reports-CQXv7smQ.js","/assets/RequestStateChip-FiyH_1t-.js","/assets/RichTextEditor-Fqb1Gi_z.js","/assets/SaveState-CYEyyjrR.js","/assets/SdPanelSettings-BiysWc_E.js","/assets/SearchInput-Ad4LRccH.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-CGvqvfRf.js","/assets/ShiftDaily-BXPIZ6NS.js","/assets/ShiftTimes-BqzMhpPg.js","/assets/SkuHistory-BxreKJzw.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-CKu4VIIz.js","/assets/StaffListAtCheck-B04q8A79.js","/assets/StatusBadge-COpQYqhm.js","/assets/StatusBandsModal-D3pvtTVs.js","/assets/TargetGoal-ClH-DSEV.js","/assets/Targets-CrujbJer.js","/assets/TaskerSettings-BenyW8YQ.js","/assets/Tasks-BrAAaqi-.js","/assets/TgProfile-CD2bYNDZ.js","/assets/TimeWheelPicker-DZ8ct8gS.js","/assets/Tooltip-l4ZfsSpT.js","/assets/TranslationsEditor-DOAEhbBo.js","/assets/TrelloAnalytics-CTkSHaUy.js","/assets/TrelloSettings-BDsX81S9.js","/assets/TrendChart-BceSafb-.js","/assets/TripleSpeedometer-BYrDs8ET.js","/assets/Trudoyomkost-CH5d5CEe.js","/assets/UploadDropzone-I2gbqEnT.js","/assets/UsersActivity-D6San0C1.js","/assets/UsersManagement-boS233ve.js","/assets/VerifixPage-5n4nr9Ss.js","/assets/VerifixParity-BnsapxC4.js","/assets/VfxApiMap-C0ttMJ0_.js","/assets/VfxDictionaries-DA_TnYkN.js","/assets/VfxEmployees-B266kMdk.js","/assets/VfxHrMoves-if7zgF17.js","/assets/VfxJobs-BKoSHmUs.js","/assets/VfxPhoto-DEswsrIq.js","/assets/VfxShifts-CK0XHcIK.js","/assets/VfxState-BMbRfUt2.js","/assets/VfxTimebooks-DbeWmiAQ.js","/assets/VfxTimesheet-BCmqSRIw.js","/assets/WatchProgress-CKBSqgW9.js","/assets/WebLogin-B5fjMnq0.js","/assets/WorkersAttendance-CzZV1Jus.js","/assets/WorkersComposition-COJWbUGt.js","/assets/WorkersMovements-Ci8hnn9Z.js","/assets/WorkersPage-QDn1Skvs.js","/assets/Zagruzka-C3-nkUSt.js","/assets/ZagruzkaCell-C_DMDlbl.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-Bs6iZOWF.js","/assets/api-D_IoyhCc.js","/assets/appealTask-CEoLN1f8.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Cn4Yhz0a.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CZ10mCMD.js","/assets/broadcastTree-D0VaXaIf.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-FvRvJuZM.js","/assets/categories-BlGH4v4b.js","/assets/cellMoveRefusal-E-ufrqiq.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-D7fsX_Ho.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTMW9IYQ.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-DLKnA540.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-C6w1ZeSb.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BDcEZa5C.css","/assets/index-C0QzcPaZ.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C22Qg-KQ.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-z9pX_f-Q.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CvmNQ9Qk.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CWz4zwE9.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-Ct9XyPLH.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BULmAO06.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-WUuGOOlS.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BvpFINWd.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BvgnQuvw.js","/assets/useMutation-CVbf46Wh.js","/assets/useOpenParam-CC0KXYkq.js","/assets/useStatusBands-CQ3ZDrWn.js","/assets/useUrlScope-ygBdY8Jc.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BCqV_cHd.js","/assets/uz_cyrl-D_oqxUE_.js","/assets/vfx-DwuWfl80.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-DMF2Qfnk.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
