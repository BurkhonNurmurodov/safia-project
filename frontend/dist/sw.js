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

const BUILD = "2026-11-30T05:29:27.024Z";
const PRECACHE = ["/","/assets/AdminPage-KFeUKTmE.js","/assets/AdminTabs-DX_q-nni.js","/assets/AiKeys-tnKDG-rk.js","/assets/AnalysisBoard-I3K9Ss1X.js","/assets/ApiAccess-tXZa9uwN.js","/assets/AppLauncher--HFezhwp.js","/assets/Arc-CiSApmBk.js","/assets/Assessment-o4bNSh95.js","/assets/AssessmentGrade-DVSBJzfP.js","/assets/AssessmentList-DtEosGSd.js","/assets/Assistant-BYgk-tT6.js","/assets/AttendanceCleanup-Cbv9sPbN.js","/assets/AttendanceUpload-C1P1WxAr.js","/assets/AuditTable-DjMAlkTF.js","/assets/Audits-ne6Fa6od.js","/assets/BolimsModal-CQ4jC_dx.js","/assets/BrigadirProfile-D-Cdtc91.js","/assets/BrigadirsKpi-CWxneFPS.js","/assets/Broadcast-DZDOy6_W.js","/assets/BroadcastReceivers-BLseYpcc.js","/assets/BroadcastRecord-y_Yq-zJw.js","/assets/CatLockNotice-g3ywdJJU.js","/assets/CategoryLegendModal-BcaAYDNg.js","/assets/CellConcerns-BzULz4Ve.js","/assets/CellDetails-U8F6QyMZ.js","/assets/CellFormModal-BAC2u2nv.js","/assets/CellIdent-DK0XrrdR.js","/assets/CellLink-J0Q-4blG.js","/assets/Cells-CPbUDRd1.js","/assets/ColumnFilter-HiZQK-zR.js","/assets/ColumnsPicker-qYoouF6i.js","/assets/CommentsModal-BtOz1WmN.js","/assets/ComparisonTable-CR-81roU.js","/assets/Concerns-Bo45VezK.js","/assets/ConcernsPieces-W1HpuRGf.js","/assets/ContainerBolims-D5KEsI-i.js","/assets/ContainerFlow-BojUUXyt.js","/assets/ContainerTotalsCard--WuU7nE5.js","/assets/Containers-CkKpdmcV.js","/assets/CountStepper-CN1AATpo.js","/assets/Daily-CwEQueg5.js","/assets/DataSources-CmNAUEpD.js","/assets/DataTable-DVvp1s9k.js","/assets/DateRangePicker-DP7dMqaB.js","/assets/DayReportView-BpPQmpAN.js","/assets/DayStepper-kBaPgAf2.js","/assets/DayStrip-BmadkkC5.js","/assets/DbBackup-CXsqmgP_.js","/assets/DifferenceBreakdown-Jg_0lMe_.js","/assets/DocAudit-DQm34XWG.js","/assets/DoneNoteModal-BRybSFCK.js","/assets/Downtime-CpjO1SLi.js","/assets/Education-eswj17Ov.js","/assets/EducationLesson-DvId_2aR.js","/assets/EmptyState-4KER8XWN.js","/assets/Equipment-DGU4lUAh.js","/assets/Exam-DH5i36Lu.js","/assets/ExamAdmin-YDse_r3S.js","/assets/Factories-B2EdGWPC.js","/assets/FactorySelect-BQ-Pw-e6.js","/assets/Gamification-CUWJcWc1.js","/assets/GroupBadge-DXYHugTg.js","/assets/HeatmapChart-D-cQUJ8z.js","/assets/HourlyContainers-B1a6tq8X.js","/assets/IdleCell-f2n-yejQ.js","/assets/IdleOwners-iFNWWIjL.js","/assets/IdleSolutions-B-0FhV4K.js","/assets/KPICard-8dXRYjSQ.js","/assets/Kaizen-D2LbAqO1.js","/assets/Kelish-CYy5_OVs.js","/assets/Kitchen-DoEdXnF7.js","/assets/KpiBits-D5avN6aj.js","/assets/KpiDeltaCard-BTIT_fdV.js","/assets/LangContext-mL2fcC7w.js","/assets/LangTextInput-DJBMtGyQ.js","/assets/Layout-D5l97y3X.js","/assets/LeaderAppeal-LsRhex5D.js","/assets/LeaderDailyTasks-BhdCHXMo.js","/assets/LeaderDayReport-BrL4QP7e.js","/assets/LeaderNotCounting-BijS195q.js","/assets/LeaderTasksAdmin-ls92F9Z1.js","/assets/LeaderUnitReport-Bqyk6u5I.js","/assets/Leaderboard-DEwmd_QU.js","/assets/Leaders-fuGEVgJO.js","/assets/LeadersKpi-053KC5jL.js","/assets/Lightbox-B4Dg123E.js","/assets/LiveOverview-BU-hzCtN.js","/assets/Login-NhuPP8hm.js","/assets/Logs-uT1Lo4RW.js","/assets/LostWorkers-Dhdn5zJB.js","/assets/NotFound-LH1dAI6_.js","/assets/Notifications-Ikevso5J.js","/assets/NotionTasks-BI1Vrwus.js","/assets/NotionTrackerSettings-CCnIY4T2.js","/assets/Ontime-DLblBcpX.js","/assets/OrgChart-Cb3zVskT.js","/assets/Ovens-DY_qjGX3.js","/assets/OvensSettings-s_UYX_dE.js","/assets/Overview-D_oPZmu1.js","/assets/OwnerChip-DR7v1hpB.js","/assets/Pagination-BOU1042g.js","/assets/People-D5MdSkkJ.js","/assets/PerenaladkaFactTable-BDC7jewp.js","/assets/Permissions-Bg7m4NFZ.js","/assets/PersonCard-0Yc9TAC8.js","/assets/PlanFulfillment-rNOQkN8J.js","/assets/Production-BHmR-PcM.js","/assets/ProductionUpload-B3QaAC0N.js","/assets/Profile-BQh_0tUA.js","/assets/ProfileAvatar-ChZ0WapI.js","/assets/ProfilesManagement-BGnMAP4v.js","/assets/ProofCamera-BpA3O_z5.js","/assets/ProofPhoto-DBahnsZ6.js","/assets/Quality-DF2oYnFj.js","/assets/RawRows-CVDq0ZRV.js","/assets/Reports-CUEG5uLY.js","/assets/RequestStateChip-DgzcYbJK.js","/assets/RichTextEditor-CMxUgAiR.js","/assets/SaveState-BEmcLTl0.js","/assets/SdPanelSettings-DAg2eDk_.js","/assets/SearchInput-C9j2itgQ.js","/assets/SeasonalityHeatmap-a3z-VdLz.js","/assets/SegmentedToggle-BdR85Ow3.js","/assets/SetupTimes-KMUQfgzd.js","/assets/ShiftDaily-CILY5Sgt.js","/assets/ShiftTimes-Bc8mPIrb.js","/assets/SkuHistory-BPS3IVZL.js","/assets/SortableList-BLXgMb-x.js","/assets/Staff-DkwmJAeV.js","/assets/StaffListAtCheck-CqYpoXnj.js","/assets/StatusBadge-6auERdLs.js","/assets/StatusBandsModal-CxjqVg48.js","/assets/TargetGoal-DZk3gZDH.js","/assets/Targets-s_gr_t8m.js","/assets/TaskerSettings-BfmN7RQH.js","/assets/Tasks-D9VnmQ9-.js","/assets/TgProfile-BsrRJs7c.js","/assets/TimeWheelPicker-CS5-7jnL.js","/assets/Tooltip-B6B7ucjU.js","/assets/TranslationsEditor-DcqzODdg.js","/assets/TrelloAnalytics-DZRY_i6d.js","/assets/TrelloSettings-CfluNGMU.js","/assets/TrendChart-Vp-_gtly.js","/assets/TripleSpeedometer-BDV4CDqF.js","/assets/Trudoyomkost-C3E9qOrY.js","/assets/UploadDropzone-swMwfwGE.js","/assets/UsersActivity-DElDzfa3.js","/assets/UsersManagement-mFakC3Wb.js","/assets/VerifixPage-DroCtYHp.js","/assets/VerifixParity-TpAyK8IV.js","/assets/VfxApiMap-CM5CJehX.js","/assets/VfxDictionaries-DOvqPV0k.js","/assets/VfxEmployees-DqDc93w9.js","/assets/VfxHrMoves-BFgSkwaA.js","/assets/VfxJobs-Cx-j8-wj.js","/assets/VfxPhoto-qAuPGSYV.js","/assets/VfxShifts-CvDY6N9c.js","/assets/VfxState-D9Vsji7d.js","/assets/VfxTimebooks-MmSZQCpy.js","/assets/VfxTimesheet-BUXytxst.js","/assets/WatchProgress-Dcyjzydn.js","/assets/WebLogin-DXwIjabw.js","/assets/WorkersAttendance-BI0nLFG7.js","/assets/WorkersComposition-Df5Hndee.js","/assets/WorkersMovements-B1JFGc_a.js","/assets/WorkersPage-QXOq1Fvu.js","/assets/Zagruzka-Ih7EthEk.js","/assets/ZagruzkaCell-ENtaewQ6.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-C3OobyHJ.js","/assets/api-D_IoyhCc.js","/assets/appealTask-BXSZ08o5.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-78038v56.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-wJnQzmPn.js","/assets/broadcastTree-1TTCYnJ4.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-C8wbr3ID.js","/assets/categories-yMfOJSSY.js","/assets/cellMoveRefusal-2MqhfQxo.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Cqx5WnKE.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CKMvpecs.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DxTsa3xN.js","/assets/flowUtil-DyZp0Ncp.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BYAzpqk9.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/id-card-BKMRKFsB.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BljQMTnG.css","/assets/index-D0SQlOv5.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/languages-Ch_5rnnM.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CEb5RgRW.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-mIj1A8yi.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-2xd3Ib3e.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B2UsGeTP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CLhDfxAh.js","/assets/percent-osV9elmX.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-warHD6n7.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-D11H24v5.js","/assets/ru-DnFMJ3Cm.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CMQhBdn2.js","/assets/scroll-text-CxVrYhr6.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/siren-vMDa8C3h.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/snowflake-5qZQ-N3B.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BGwE82nr.js","/assets/trelloUtil-B2Bgdwry.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverUtil-D6ySr1S_.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-rFSsSjIP.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-B-zrGoL5.js","/assets/useMutation-DC-VQmeD.js","/assets/useOpenParam-BMIgxYlw.js","/assets/useStatusBands-B2MkrEU9.js","/assets/useUrlScope-CMHP2fHl.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/users-BLiihA4U.js","/assets/uz-BFXGPaK0.js","/assets/uz_cyrl-CyNOuybb.js","/assets/vfx-7ZMGijoz.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-j2Vfw2Wj.js","/assets/wcGroup--UhhB7Dq.js","/assets/wifi-Kb2ERZQ9.js","/assets/workflow-B7rvxGcl.js","/assets/wrench-Y-wnMq0l.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
