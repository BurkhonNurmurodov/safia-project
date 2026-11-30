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

const BUILD = "2026-11-30T12:35:40.836Z";
const PRECACHE = ["/","/assets/AdminPage-DSbzf8Q2.js","/assets/AdminTabs-BQd-ptc-.js","/assets/AiKeys-DEQSDGIv.js","/assets/AnalysisBoard-BJPoxYzh.js","/assets/ApiAccess-Bfd5Lqvs.js","/assets/AppLauncher-CUwAxG91.js","/assets/Arc-CQP6dZvt.js","/assets/Assessment-BhKGTryj.js","/assets/AssessmentGrade-Be3GKdu5.js","/assets/AssessmentList-DY_oB7lC.js","/assets/Assistant-DNrSUz1b.js","/assets/AttendanceCleanup-BnAO3B7_.js","/assets/AttendanceUpload-DDw4K-De.js","/assets/AuditTable-Dq5I_fC8.js","/assets/Audits-DIZz6UOX.js","/assets/BolimsModal-BiocY6_4.js","/assets/BrigadirProfile-BVQvIcIt.js","/assets/BrigadirsKpi-Ddnuznue.js","/assets/Broadcast-D-8WhEXK.js","/assets/BroadcastReceivers-CQc1gnWV.js","/assets/BroadcastRecord-wu125KKz.js","/assets/Button-E890RfLr.js","/assets/CatLockNotice-OOK929Fk.js","/assets/CategoryLegendModal-CuqeiCuq.js","/assets/CellConcerns-ShOOYUQj.js","/assets/CellDetails-DjWKHZIr.js","/assets/CellFormModal-CJJxr1w_.js","/assets/CellIdent-DZopPKsI.js","/assets/CellLink-hhNI1f-Z.js","/assets/Cells-Ctc6QPld.js","/assets/ColumnFilter-DCmSub-K.js","/assets/ColumnsPicker-CuDb5FNd.js","/assets/CommentsModal-DjW9UzbL.js","/assets/ComparisonTable-C7JWIWJ7.js","/assets/Concerns-CXa9B_93.js","/assets/ConcernsPieces-Khd5yi5u.js","/assets/ContainerBolims-DZwkTqWG.js","/assets/ContainerFlow-hOGBNui7.js","/assets/ContainerTotalsCard-D6TdMsfa.js","/assets/Containers-BPwc-F3T.js","/assets/CountStepper-RLH9MUyS.js","/assets/Daily-DOlf7UBe.js","/assets/DataSources-hrujAz3B.js","/assets/DataTable-VdeR4GXe.js","/assets/DateRangePicker-C7UPp2vf.js","/assets/DayReportView-DtShcPh8.js","/assets/DayStepper-BjvjfVWn.js","/assets/DayStrip-DeUOQpuq.js","/assets/DbBackup-DXpUretb.js","/assets/Defects-D1hGQ6tQ.js","/assets/DemoWorld-BND9SUcb.js","/assets/DifferenceBreakdown-B6HWZQ2r.js","/assets/DocAudit-D7mR7xgf.js","/assets/DoneNoteModal-Tb6Cq9m6.js","/assets/Downtime-Btjl-kP0.js","/assets/Education-BytkjGRD.js","/assets/EducationLesson-CZCF_rw7.js","/assets/EmptyState-wSIsxTZb.js","/assets/Equipment-BRwccVm8.js","/assets/Exam-BdobL2pE.js","/assets/ExamAdmin-CKqczf-8.js","/assets/Factories-DGICQt1v.js","/assets/FactorySelect-C0OXw65J.js","/assets/Gamification-BWwp5ZnR.js","/assets/GroupBadge-CYhA1SEV.js","/assets/HeatmapChart-BH_4AzUO.js","/assets/HourlyContainers-CuG-Nl7c.js","/assets/IdleCell-pjDpxQ0s.js","/assets/IdleOwners-BDRLT0PB.js","/assets/IdleSolutions-B4ym__FH.js","/assets/KPICard-4X1iPCNA.js","/assets/Kaizen-Bxy9IiIv.js","/assets/Kelish-Bqb79OGh.js","/assets/Kitchen-pVvjeOyS.js","/assets/KpiBits-BuU-DlyA.js","/assets/KpiDeltaCard-TbycyE4Q.js","/assets/LangTextInput-_jGieATw.js","/assets/Layout-DXvtjBzr.js","/assets/LeaderAppeal-D-Q-ao5T.js","/assets/LeaderDailyTasks-kVrr6blc.js","/assets/LeaderDayReport-DnTUDlFg.js","/assets/LeaderNotCounting-BIJkGMp8.js","/assets/LeaderTasksAdmin-ocEWX7pW.js","/assets/LeaderUnitReport-IRfFfJAO.js","/assets/Leaderboard-C3ZuCmsh.js","/assets/Leaders-GUfw6-5y.js","/assets/LeadersKpi-DzkcZ8QG.js","/assets/Lightbox-BIeTS23f.js","/assets/LiveOverview-CbmWqQYE.js","/assets/Login-BjLC9sXf.js","/assets/Logs-BZMOBbCX.js","/assets/LostWorkers-uvyrHDqT.js","/assets/NotFound-CpmzT2-9.js","/assets/Notifications-WjKCbirY.js","/assets/NotionTasks-DS-Z0lzJ.js","/assets/NotionTrackerSettings-D9XhSB4P.js","/assets/Ontime-BJNh3vZs.js","/assets/OrgChart-BGB_Kz-S.js","/assets/Ovens-BDglHtUk.js","/assets/OvensSettings-WiazPUsV.js","/assets/Overview-CZK7kKfw.js","/assets/OwnerChip-D-XCcOBh.js","/assets/Pagination-CfHCj7zm.js","/assets/People-CGv3v8S6.js","/assets/PerenaladkaFactTable-CITR8bVl.js","/assets/Permissions-BXzoOH8f.js","/assets/PersonCard-BFEdzrqG.js","/assets/PlanFulfillment-CRKqDuQH.js","/assets/Production-BGiexS8M.js","/assets/ProductionUpload-Bg3bMMNJ.js","/assets/Profile-Dg_qO0AC.js","/assets/ProfileAvatar-BgwSpwOh.js","/assets/ProfilesManagement-BFv5HSuB.js","/assets/ProofCamera-DB4IrSCV.js","/assets/ProofPhoto-BbWd_346.js","/assets/QtyCell-C_PMPvYv.js","/assets/Quality-DjobneN3.js","/assets/RawRows-Bufqq4N5.js","/assets/Reports-sQJJE5Kg.js","/assets/RequestStateChip-xacXa6EL.js","/assets/RichTextEditor-DrEw2Mbu.js","/assets/SaveState-BNOYufcE.js","/assets/SdPanelSettings-Cfo_V_xb.js","/assets/SearchInput-OWsOgIUu.js","/assets/SeasonalityHeatmap-CU5zB0T-.js","/assets/SegmentedToggle-CABt_XE6.js","/assets/SetupTimes-ClJaqCcl.js","/assets/ShiftDaily-Ce8atGSn.js","/assets/ShiftTimes-CaTbRU1s.js","/assets/SkuHistory-BhsEISNU.js","/assets/SortableList-BtUUSyqL.js","/assets/Staff-BWQ0hxPi.js","/assets/StaffListAtCheck-BhhWvO7l.js","/assets/StatusBadge-B8mrm1tH.js","/assets/StatusBandsModal-GVjl8UDp.js","/assets/TargetGoal-Ddz8VY6Y.js","/assets/Targets-D3pj62tu.js","/assets/TaskerSettings-DbKHQ92Z.js","/assets/Tasks-DeIbVC4m.js","/assets/TgProfile-Br4Rhfw1.js","/assets/TimeWheelPicker-ByJVHHLT.js","/assets/Tooltip-CLUngj3x.js","/assets/TranslationsEditor-DTJpF4nq.js","/assets/TrelloAnalytics-C3aUqaVz.js","/assets/TrelloSettings-B-HRwzRT.js","/assets/TrendChart-CF45nbmr.js","/assets/TripleSpeedometer-CejMyUrW.js","/assets/Trudoyomkost-B4QjNZqU.js","/assets/UploadDropzone-DHJbc0Z1.js","/assets/UsersActivity-RwUd2QBN.js","/assets/UsersManagement-p3Qm57D6.js","/assets/VerifixPage-CpcwVeR8.js","/assets/VerifixParity-BW7z4mYc.js","/assets/VfxApiMap-CSEMqFoa.js","/assets/VfxDictionaries-CGuMc_sK.js","/assets/VfxEmployees-BhXSkU4O.js","/assets/VfxHrMoves-C_oQndvj.js","/assets/VfxJobs-C_7UPVEf.js","/assets/VfxPhoto-BdSL8YbR.js","/assets/VfxShifts-BbWKXqTU.js","/assets/VfxState-Bq9qDT10.js","/assets/VfxTimebooks-CCuDPEwL.js","/assets/VfxTimesheet-wgZtFPx2.js","/assets/WatchProgress-OvZc8Ml-.js","/assets/WebLogin-DgbKuXKh.js","/assets/WorkersAttendance-Cf01gZRG.js","/assets/WorkersComposition-CC5zIDpR.js","/assets/WorkersMovements-CsQgIX0s.js","/assets/WorkersPage-d9h5b7Us.js","/assets/Zagruzka-CCzwqPL-.js","/assets/ZagruzkaCell-B4zHfnEs.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CH1HSPRe.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-D-eSM-20.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CboqjL3m.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Cvautowg.js","/assets/broadcastTree-8E22gGZk.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-Bjqp4ocr.js","/assets/categories-gy5yCL8p.js","/assets/cellMoveRefusal-93x2oUOI.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bn2GGS8N.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-D9p42-un.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Cg2pAQ-T.js","/assets/flowUtil-B8RiOLpG.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DxAbotCx.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BtGq08KD.js","/assets/index-DgZZqAy0.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BPHBXE7M.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BtC8I_Vp.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-BB_nPTvb.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-DJOBIDMJ.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CshuZBJc.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DWpDY8Ok.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-ChJoaMLv.js","/assets/ru-BTSZa1mH.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-r9f_3Mid.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-v_UXOShp.js","/assets/trelloUtil-Dffum-fY.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CJq657c_.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Dr_ZktAM.js","/assets/useMutation-C9pwLfVD.js","/assets/useOpenParam-DcUqnA2p.js","/assets/useStatusBands-Ctb5YfVf.js","/assets/useUrlScope-BuSr_zoM.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-Be2POwY3.js","/assets/uz_cyrl-Dp_xqt-N.js","/assets/vfx-BrJdMrua.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup-BauQmL_X.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
