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

const BUILD = "2026-12-08T05:26:22.297Z";
const PRECACHE = ["/","/assets/AdminPage-DeOF4koM.js","/assets/AdminTabs-Du33rQUt.js","/assets/AiKeys-BrilrSAG.js","/assets/AnalysisBoard-12PV-_eD.js","/assets/ApiAccess-DM8934cz.js","/assets/AppLauncher-DfTeFEeh.js","/assets/Arc-BFPosHWh.js","/assets/Assessment-BqNTofLD.js","/assets/AssessmentGrade-Gu4gw2kj.js","/assets/AssessmentList-Ds7S-UL4.js","/assets/Assistant-BagEQpTb.js","/assets/AttendanceCleanup-C0Y7dpQO.js","/assets/AttendanceUpload-C_9I08LF.js","/assets/AuditTable-B6gOxIzy.js","/assets/Audits-7F21mio7.js","/assets/BolimsModal-D0MJIfFN.js","/assets/Brak-Crh1kY0-.js","/assets/BrigadirProfile-B2-t0BUS.js","/assets/BrigadirsKpi-CRrYkXVs.js","/assets/Broadcast-CwBCIkRL.js","/assets/BroadcastReceivers-BiF0dISC.js","/assets/BroadcastRecord-D_57S0kH.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-DkOAj2ai.js","/assets/CategoryLegendModal-Xc1CJThr.js","/assets/CellConcerns-BjtATCcw.js","/assets/CellDetails-DXusBPQa.js","/assets/CellFormModal-ChjiKO3H.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-N0RSphBN.js","/assets/Cells-BIyKpDDW.js","/assets/ColumnFilter-vzTaWDt9.js","/assets/ColumnsPicker-Dvd4kF6s.js","/assets/CommentsModal-CIcfIRm0.js","/assets/ComparisonTable-CGUrq4wR.js","/assets/Concerns-C3gT7Mtc.js","/assets/ConcernsPieces-ApxTWNJc.js","/assets/ContainerBolims-CExG6357.js","/assets/ContainerFlow-D3UhEcvA.js","/assets/ContainerTotalsCard-Cdq53e67.js","/assets/Containers-CY_YjixC.js","/assets/CountStepper-DTcTqoBL.js","/assets/Daily-CNqLv1Cz.js","/assets/DataSources-C0MS_5uG.js","/assets/DataTable-o57X4OOs.js","/assets/DateRangePicker-BQ4coRr-.js","/assets/DayReportView-Cej6bR55.js","/assets/DayStepper-C7u8vkIR.js","/assets/DayStrip-DBj8YovL.js","/assets/DbBackup-D-JuvGJV.js","/assets/Defects-oGfJqXs_.js","/assets/DemoWorld-ndRMzOXJ.js","/assets/DifferenceBreakdown-BQ1Psi-s.js","/assets/DocAudit-B6bW5wxz.js","/assets/DoneNoteModal-Comc0uTt.js","/assets/Downtime-D721zCiO.js","/assets/Education-CVDUZz9e.js","/assets/EducationLesson-CJn8Cj5f.js","/assets/EmptyState-CFrKa0iY.js","/assets/Equipment-umgn8JTU.js","/assets/EquipmentClean-Cc0ph4OO.js","/assets/Exam-Bk79WUbj.js","/assets/ExamAdmin-CZcYfrUn.js","/assets/Factories-DadFB45F.js","/assets/FactorySelect-CkK1rqRt.js","/assets/Gamification-Cqp-6S7O.js","/assets/GroupBadge-BzU_wIXe.js","/assets/HeatmapChart-XNXhQ5cW.js","/assets/HourlyContainers-XSZqiC3D.js","/assets/IdleCell-aLJlG8bn.js","/assets/IdleOwners-Bp0Vd5nc.js","/assets/IdleSolutions-CYEIYaFv.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-B2HxO7z_.js","/assets/Kelish-Nvj0taHX.js","/assets/Kitchen-DKayWX-w.js","/assets/KpiBits-D3X7d2Rc.js","/assets/KpiDeltaCard-CT7eYEUx.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-BkTkBl7H.js","/assets/Layout-C3quOfog.js","/assets/LeaderAppeal-B4E0K50o.js","/assets/LeaderDailyTasks-BSAeaTRK.js","/assets/LeaderDayReport-D_T29vbL.js","/assets/LeaderNotCounting-BNvupFEr.js","/assets/LeaderTasksAdmin-CmrVjDEx.js","/assets/LeaderUnitReport-B-jNqchL.js","/assets/Leaderboard-BjjjoiF6.js","/assets/Leaders-DA6nK6FW.js","/assets/LeadersKpi-CP26dPfT.js","/assets/Lightbox-B63M7aLt.js","/assets/LiveOverview-v3pF-h0x.js","/assets/Login-B9l-8c-Q.js","/assets/Logs-BxNhRcVm.js","/assets/LostWorkers-B682fUuI.js","/assets/NotFound-xlPIDEFq.js","/assets/Notifications-D3i3K35V.js","/assets/NotionTasks-CxwtNOi6.js","/assets/NotionTrackerSettings-BaPTdHKk.js","/assets/Ontime-Co88bAAT.js","/assets/OrgChart-BX9SFmL5.js","/assets/Ovens-BEFeavaw.js","/assets/OvensSettings-Bq03rtpQ.js","/assets/Overview-Ba3li5Yp.js","/assets/OwnerChip-m3k6xC-v.js","/assets/Pagination-BqYTni-M.js","/assets/People-DXcnxZJr.js","/assets/PerenaladkaFactTable-Bszyu3mW.js","/assets/Permissions-BpEHpgsW.js","/assets/PersonCard-Ch7b2Rp9.js","/assets/PersonTile-CLMIywvr.js","/assets/PlanFulfillment-DpMV6w_l.js","/assets/Production-DyjeSYM3.js","/assets/ProductionUpload-C74VboN5.js","/assets/Profile-22P-VndQ.js","/assets/ProfileAvatar-m70i0Q_m.js","/assets/ProfilesManagement-CX7H2eVO.js","/assets/ProofCamera-BOjDUsF8.js","/assets/ProofPhoto-DH0Xezdz.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-WisYolzV.js","/assets/RawRows-voVClqvR.js","/assets/Reports-CVkcpkD-.js","/assets/RequestStateChip-BfN0vYPN.js","/assets/RichTextEditor-IVJg6y2o.js","/assets/SaveState-Cprzw5kc.js","/assets/SdPanelSettings-D56yNIl7.js","/assets/SearchInput-DtSiLUmB.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-BUSKFgIc.js","/assets/ShiftDaily-B_82BaEw.js","/assets/ShiftTimes-BR2Og6H2.js","/assets/SkuDetails-BB5LbWfm.js","/assets/SkuHistory-VPMrvLnd.js","/assets/Skus-CdNXuNu9.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-KAPQenQe.js","/assets/Staff-By_Jm4pB.js","/assets/StaffListAtCheck-DUO7cNIK.js","/assets/StatusBadge-B7STy-65.js","/assets/StatusBandsModal-G5SsSWKs.js","/assets/TargetGoal-CCLU9g3a.js","/assets/Targets-H5a4v-yU.js","/assets/TaskerResults-BFUzx4JJ.js","/assets/TaskerSettings-BMaNylxI.js","/assets/Tasks-zSFd0oZs.js","/assets/TechAnalytics-Y5irns1Z.js","/assets/TechArchive-Dcaq8YMl.js","/assets/TechCells-DSU_zU7E.js","/assets/TechEntry-CcoAvePi.js","/assets/TechJournal-FErqHai4.js","/assets/TechProblems-ivXpjxLC.js","/assets/TechReport-OdFTAPHw.js","/assets/TechStandards-Cclibr_y.js","/assets/TgProfile-BzvImgFJ.js","/assets/TimeWheelPicker-DBbypVQ5.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-BGK_a1h3.js","/assets/TrelloAnalytics-M821Twe9.js","/assets/TrelloSettings-CuDaiwX4.js","/assets/TrendChart-DNk_3fux.js","/assets/TripleSpeedometer-B7FHR39_.js","/assets/Trudoyomkost-IXOHPyQz.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-DUa6Uev2.js","/assets/UsersManagement-Ci_eK8_v.js","/assets/VerifixPage-CskNiU3P.js","/assets/VerifixParity-h00P3VXy.js","/assets/VfxApiMap-QC7EJBJK.js","/assets/VfxDictionaries-BJc5CCUF.js","/assets/VfxEmployees-DGg0d4MG.js","/assets/VfxHrMoves-B9-Kikya.js","/assets/VfxJobs-CH-68C9Y.js","/assets/VfxPhoto-DIHOawET.js","/assets/VfxShifts-DpdUHfNz.js","/assets/VfxState-DfAJ7cYi.js","/assets/VfxTimebooks-lN51NZ3r.js","/assets/VfxTimesheet-B56AOEl3.js","/assets/WatchProgress-CHBGHLqX.js","/assets/WebLogin-C53_t8_k.js","/assets/WorkersAttendance-D0kQ9kTo.js","/assets/WorkersComposition-BF9c1rTR.js","/assets/WorkersMovements-wqy0JKzY.js","/assets/WorkersPage-wlrdupKN.js","/assets/Zagruzka-CAbeqW1c.js","/assets/ZagruzkaCell-Yd3hTbVn.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DNUtg5k0.js","/assets/api-DY8b1hCV.js","/assets/appealTask-xzKz4tDX.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DMpqH69p.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BHZrYlES.js","/assets/broadcastTree-DbeWS6Ei.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-ANuB7uNR.js","/assets/categories-CT0Z5yJI.js","/assets/cellMoveRefusal-CySGCnrD.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DWW3OhJg.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C8p__oVg.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-C2YDvVRg.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DIY6z9uG.js","/assets/index-DgrBAYJB.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D9v6DR8-.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-CN5oplpV.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-D8S8clb7.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CvFQIYrg.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-FnEWkvAf.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CVHjZ0B2.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-ptQzxcv5.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BPerTkog.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BkrSeR4J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BCgT32cU.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Cs7zzCwO.js","/assets/useMutation-Dhxk9cmj.js","/assets/useOpenParam-BsoDOlWQ.js","/assets/useStatusBands-BD5k1Hdw.js","/assets/useUrlScope--_vuW9lm.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Bo4ZWrF2.js","/assets/uz_cyrl-D3qIr9oG.js","/assets/vfx-DeZYlHEr.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-B-686e10.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
