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

const BUILD = "2026-11-27T05:38:10.045Z";
const PRECACHE = ["/","/assets/AdminPage-OHODTywY.js","/assets/AdminTabs-CrCL8-v-.js","/assets/AiKeys-D-jPUikc.js","/assets/AnalysisBoard-CEOL8nzf.js","/assets/ApiAccess-ckvmc1KG.js","/assets/AppLauncher-K17H3F-q.js","/assets/Arc-BSH9H6Ql.js","/assets/Assessment-C7Q6sypJ.js","/assets/AssessmentGrade-9j8v6FLz.js","/assets/AssessmentList-ZQBPu45r.js","/assets/Assistant--mc-8Lr8.js","/assets/AttendanceCleanup-6JJpl1IL.js","/assets/AttendanceUpload-BT0-kbNc.js","/assets/AuditTable-D52mJXre.js","/assets/Audits-BQfxo-nO.js","/assets/BolimsModal-BJsmsUYe.js","/assets/BrigadirProfile-B7ZV2Wjj.js","/assets/BrigadirsKpi-B3SVRgfx.js","/assets/Broadcast-CK-LADC6.js","/assets/BroadcastReceivers-Ec9tlfUi.js","/assets/BroadcastRecord-DRxiaJ1w.js","/assets/CatLockNotice-BACTmdQT.js","/assets/CategoryLegendModal-DCoq5_Vj.js","/assets/CellConcerns-C1Azm0lw.js","/assets/CellDetails-BZqOCVwQ.js","/assets/CellFormModal-DYaDRbjL.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-Cg_d-CUs.js","/assets/Cells--uJstgg5.js","/assets/ColumnFilter-C6frjRJf.js","/assets/ColumnsPicker-Da8XmCUD.js","/assets/CommentsModal-DtImIw7O.js","/assets/ComparisonTable-AybvoAfm.js","/assets/Concerns-RXUMTIal.js","/assets/ConcernsPieces-BLFzhcJP.js","/assets/ContainerBolims-BuerRDqU.js","/assets/ContainerFlow-DSpD7U2f.js","/assets/ContainerTotalsCard-C39JJeIB.js","/assets/Containers-BLN5343V.js","/assets/CountStepper-XCG5As4P.js","/assets/Daily-Dbm64NtF.js","/assets/DataSources-CNq-euz-.js","/assets/DataTable-CHXDASLm.js","/assets/DateRangePicker-BP45AbQv.js","/assets/DayReportView-C7-iD81H.js","/assets/DayStepper-DFdrVAZQ.js","/assets/DayStrip-BJfGMVH-.js","/assets/DbBackup-B5jekAxY.js","/assets/DifferenceBreakdown-Ke_nDis7.js","/assets/DocAudit-CNRkcsZI.js","/assets/Downtime-CpryHpYU.js","/assets/Education-BrBC3Oxf.js","/assets/EducationLesson-DceykmQR.js","/assets/EmptyState-DbQqX8FP.js","/assets/Equipment-Ep1gycki.js","/assets/Exam-CCNZXDp6.js","/assets/ExamAdmin-B9pR0B62.js","/assets/Factories-NMcblAmX.js","/assets/FactorySelect-D6rwfsyn.js","/assets/Gamification-C3sR9rUC.js","/assets/GroupBadge-DRDUe4FG.js","/assets/HeatmapChart-DKJ4j-J4.js","/assets/HourlyContainers-DCg78oyx.js","/assets/IdleCell-QMAQ9is-.js","/assets/IdleOwners-od8BIq7R.js","/assets/IdleSolutions-BezqB1bi.js","/assets/KPICard-CbPjHQ-W.js","/assets/Kaizen-C8_K_0vi.js","/assets/Kelish-DrgGiuT8.js","/assets/Kitchen-B3JU3cUZ.js","/assets/KpiBits-C21UOaIw.js","/assets/KpiDeltaCard-JJMtmmol.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-f8uCANJQ.js","/assets/LeaderAppeal-Dxnd7YYR.js","/assets/LeaderDailyTasks-D4UIprGh.js","/assets/LeaderDayReport-DbB8oxT7.js","/assets/LeaderNotCounting-qBXpDYvZ.js","/assets/LeaderTasksAdmin-CvpfIQ0v.js","/assets/LeaderUnitReport-BarVdJKG.js","/assets/Leaderboard-CDZ0BN06.js","/assets/Leaders-CPbNoY7b.js","/assets/LeadersKpi-DN4gQqE7.js","/assets/Lightbox-TGUSKtLW.js","/assets/LiveOverview-DYD12kpa.js","/assets/Login-tq1tImKg.js","/assets/Logs-CSaaxQjw.js","/assets/LostWorkers-BOQBtX5q.js","/assets/NotFound-DeS3munq.js","/assets/Notifications-CiQXKu0q.js","/assets/NotionTasks-pIFC20XI.js","/assets/NotionTrackerSettings-Ad-ROOZm.js","/assets/Ontime-BM9dRsfh.js","/assets/OrgChart-ZnJC6nid.js","/assets/Ovens-CE-EH2E_.js","/assets/OvensSettings-C-W6Dh_m.js","/assets/Overview-CaATKXq7.js","/assets/OwnerChip-DrZmtH1t.js","/assets/Pagination-kD6JN4Im.js","/assets/People-pWigMOg3.js","/assets/PerenaladkaFactTable-CMUaZhjG.js","/assets/Permissions-qUQK0bq3.js","/assets/PersonCard-wrdGsjg9.js","/assets/PlanFulfillment-BJlwxZWn.js","/assets/Production-CK-z6851.js","/assets/ProductionUpload-CK2HiYoM.js","/assets/Profile-Joe5QG9k.js","/assets/ProfileAvatar-Cl4dzcwB.js","/assets/ProfilesManagement-DhZlCsKx.js","/assets/ProofCamera-B2dlgGYZ.js","/assets/ProofPhoto-DIuPgus3.js","/assets/Quality-DBQ0GnZi.js","/assets/RawRows-CAqgrEH8.js","/assets/Reports-DEiP8EbX.js","/assets/RequestStateChip-D-XIzJp-.js","/assets/RichTextEditor-hQRGq4FN.js","/assets/SaveState-B4vim6g7.js","/assets/SdPanelSettings-B2ecFoyg.js","/assets/SearchInput-FoWYN6EL.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-DrroHIpY.js","/assets/ShiftDaily-BOIpqq50.js","/assets/ShiftTimes-DlItAXkq.js","/assets/SkuHistory-CtixKwFH.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-tysFdg6s.js","/assets/StaffListAtCheck-CE37FO3s.js","/assets/StatusBadge-B9QBZJ51.js","/assets/StatusBandsModal-CMcvDDmh.js","/assets/TargetGoal-bITXr6hk.js","/assets/Targets-DenJ6ZaJ.js","/assets/TaskFormModal-LjsvUNXv.js","/assets/TaskerSettings-Dwvq47sY.js","/assets/Tasks-DPW89THS.js","/assets/TgProfile-CT19M2fm.js","/assets/TimeWheelPicker-D409kr8x.js","/assets/Tooltip-0KwG4_AA.js","/assets/TranslationsEditor-CEYV-LBe.js","/assets/TrelloAnalytics-DQOemnGd.js","/assets/TrelloSettings-Dk9Jo__W.js","/assets/TrendChart-BIlK79bU.js","/assets/TripleSpeedometer-BC7MLY31.js","/assets/Trudoyomkost-B5iBtnzP.js","/assets/UploadDropzone-BwsxxZuz.js","/assets/UsersActivity-DYURMDhr.js","/assets/UsersManagement-BgJvW2V9.js","/assets/VerifixPage-CbrZk7p2.js","/assets/VerifixParity-AYUx6GA1.js","/assets/VfxApiMap-03rlj-Ji.js","/assets/VfxDictionaries-Oi4SAHmn.js","/assets/VfxEmployees-ZJyS6gNI.js","/assets/VfxHrMoves-VwwSC45w.js","/assets/VfxJobs-BrfP2N3i.js","/assets/VfxPhoto-CXDU8kuL.js","/assets/VfxShifts-QIavhjUj.js","/assets/VfxState-CwqIKtwe.js","/assets/VfxTimebooks-C3XXX0vD.js","/assets/VfxTimesheet-D_RWFjHF.js","/assets/WatchProgress-CiD8fhnA.js","/assets/WebLogin-CMhsQJYP.js","/assets/WorkersAttendance-BjtxZb-s.js","/assets/WorkersComposition-UHx3Vs1r.js","/assets/WorkersMovements-BhtoC_5e.js","/assets/WorkersPage-CVthz3-y.js","/assets/Zagruzka-BYH9Cte6.js","/assets/ZagruzkaCell-CD_MlpXy.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CoB2jnWd.js","/assets/api-D_IoyhCc.js","/assets/appealTask-BruDTkxh.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-wfQFlkLR.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CVvQaM99.js","/assets/broadcastTree-J0uqkmzy.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Ghkmc0v5.js","/assets/categories-Demv56HK.js","/assets/cellMoveRefusal-CuD8IBwv.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DuwxnTLd.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-B1eGV3Du.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-CSkC4Nny.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-Dbu4HVXP.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BfAmj26r.js","/assets/index-C8TSdh4n.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DtbSo3Zr.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DxJ3vXFN.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DYz64Y-n.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B-rKpQ4y.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-C_mKk9FV.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DQV6TdLY.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BRhxCEim.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-6ELU_EL5.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Dpg3LVGh.js","/assets/useMutation-DM5Mofl0.js","/assets/useOpenParam-t_VDuN7q.js","/assets/useStatusBands-tmZTtAWQ.js","/assets/useUrlScope-e47mev1o.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-CoKDrkbx.js","/assets/uz_cyrl-Cb7Kt4_h.js","/assets/vfx-BPQCurD7.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-Ca-lPxuc.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
