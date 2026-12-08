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

const BUILD = "2026-12-08T09:10:00.043Z";
const PRECACHE = ["/","/assets/AdminPage-BcPPxP02.js","/assets/AdminTabs-Cuuj6g5Z.js","/assets/AiKeys-UbwQa8KH.js","/assets/AnalysisBoard-343zZyZR.js","/assets/ApiAccess-DlYfpYqB.js","/assets/AppLauncher-DyTU7ucY.js","/assets/Arc-Ch0aWh9y.js","/assets/Assessment-CrwrXxW5.js","/assets/AssessmentGrade-ByeR0dnG.js","/assets/AssessmentList-CKkFOs_6.js","/assets/Assistant-qpr3ORnj.js","/assets/AttendanceCleanup-CczxR7s1.js","/assets/AttendanceUpload-Dn4cvqE2.js","/assets/AuditTable-BL6fQJKZ.js","/assets/Audits-DVSNNrlx.js","/assets/BolimsModal-9eCwVoia.js","/assets/Brak-BioXCcm6.js","/assets/BrigadirProfile-DzbdC4R_.js","/assets/BrigadirsKpi-XzV2EUxh.js","/assets/Broadcast-GOXBMWX6.js","/assets/BroadcastReceivers-6-6fEAu7.js","/assets/BroadcastRecord-DgdGVc5_.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-CVqR7vfx.js","/assets/CategoryLegendModal-Cx3FPXa_.js","/assets/CellConcerns-mkLxA4yg.js","/assets/CellDetails-Dvrx2K4L.js","/assets/CellFormModal-T5Z97PqZ.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-CJMRB8i0.js","/assets/Cells-k9GiwgBb.js","/assets/ColumnFilter-bZhKVlsS.js","/assets/ColumnsPicker-CuZGJ4JY.js","/assets/CommentsModal-DUQGKIlA.js","/assets/ComparisonTable-B7knJz-x.js","/assets/Concerns-LEvaQWh3.js","/assets/ConcernsPieces-BUPtbiW-.js","/assets/ContainerBolims-jKr0IkFH.js","/assets/ContainerFlow-DYFgiigV.js","/assets/ContainerTotalsCard-BkJUZ5GR.js","/assets/Containers-DHJ_v94w.js","/assets/CountStepper-CovkD3jT.js","/assets/Daily-BQzzbRzZ.js","/assets/DataSources-DG7Hvs-n.js","/assets/DataTable-BhfF2wc7.js","/assets/DateRangePicker-DTsjaXCO.js","/assets/DayReportView-Drk-Hecw.js","/assets/DayStepper-Dc54mQrj.js","/assets/DayStrip-D1fJ382W.js","/assets/DbBackup-APTJMefW.js","/assets/Defects-DE7lLF6d.js","/assets/DemoWorld-CLnznlX2.js","/assets/DifferenceBreakdown-g2lXQbBN.js","/assets/DocAudit-Dcp_7n6N.js","/assets/DoneNoteModal-E-SaNmgM.js","/assets/Downtime-CQv1a-6d.js","/assets/Education-DpsdcirY.js","/assets/EducationLesson-sCRaEwFl.js","/assets/EmptyState-BZODh71e.js","/assets/Equipment-ayFzHUa5.js","/assets/EquipmentClean-D-7h0V0i.js","/assets/Exam-DfJlXmEP.js","/assets/ExamAdmin-DM4HZGgS.js","/assets/Factories-BFC7i7Wh.js","/assets/FactorySelect-D4sVW7fJ.js","/assets/Gamification-C8aYmHYb.js","/assets/GroupBadge-DkYUvCZQ.js","/assets/HeatmapChart-pb5Bk7Gl.js","/assets/HourlyContainers-X8f2a2wu.js","/assets/HubSettings-jD9AEVmA.js","/assets/IdleCell-FJgndCr9.js","/assets/IdleOwners-Crdn8gTl.js","/assets/IdleSolutions-DA03_BjZ.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-OrpnnPs2.js","/assets/Kelish-870ei6eI.js","/assets/Kitchen-BhzA9pDt.js","/assets/KpiBits-BAQL08by.js","/assets/KpiDeltaCard-CAerICfn.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-27lGysQj.js","/assets/Layout-BtvcF183.js","/assets/LeaderAppeal-C_UgWiCa.js","/assets/LeaderDailyTasks-Dc4j0h7m.js","/assets/LeaderDayReport-Bs9UJ6NT.js","/assets/LeaderNotCounting-D6DIhdXb.js","/assets/LeaderTasksAdmin-B5qzffKp.js","/assets/LeaderUnitReport-gG2Ve9xu.js","/assets/Leaderboard-b-HtXV_i.js","/assets/Leaders-JSXoUvuK.js","/assets/LeadersKpi-CRGN7UaZ.js","/assets/Lightbox-BtmvAAkY.js","/assets/LiveOverview-CQQj5qQ2.js","/assets/Login-BATwgz0P.js","/assets/Logs-CSn7YWA7.js","/assets/LostWorkers-CWSGqSvT.js","/assets/NotFound-BT-JIHks.js","/assets/Notifications-CcI__IYl.js","/assets/NotionTasks-CDsAG7a4.js","/assets/NotionTrackerSettings-Bb9iMF61.js","/assets/Ontime-Bh3vh1fp.js","/assets/OrgChart-BOiDYyDD.js","/assets/Ovens-xHrHu9GI.js","/assets/OvensSettings-C2DoIAfe.js","/assets/Overview-DxUCpIlX.js","/assets/OwnerChip-CWaL_lgB.js","/assets/Pagination-DlGaZnzP.js","/assets/People-CqJIdm35.js","/assets/PerenaladkaFactTable-CIZRO5E1.js","/assets/Permissions-BVKjCQGz.js","/assets/PersonCard-DcWgPMGp.js","/assets/PersonTile-BXPlRNgq.js","/assets/PlanFulfillment-dHL8CtgC.js","/assets/Production-DSp_HQsB.js","/assets/ProductionUpload-Bo0lvk6m.js","/assets/Profile-DkgQmVbx.js","/assets/ProfileAvatar-DoJUgj9Y.js","/assets/ProfilesManagement-Dyp_XCiB.js","/assets/ProofCamera-mbCp34s7.js","/assets/ProofPhoto-D7SpTHG-.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-DBWH1qfu.js","/assets/RawRows--QNvfWPT.js","/assets/Reports-BxzzIL9u.js","/assets/RequestStateChip-0xaqGuaA.js","/assets/RichTextEditor-CNGMtOch.js","/assets/SaveState-BTDOTfSq.js","/assets/SdPanelSettings-DKjqhxwD.js","/assets/SearchInput-XCCkVHA5.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DYvuNCw-.js","/assets/ShiftDaily-BK4cPfqs.js","/assets/ShiftTimes-rGBWB5zV.js","/assets/SkuDetails-abUfmFSo.js","/assets/SkuHistory-CfTa5nHt.js","/assets/Skus-I-yw-pdK.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BBUBIcQ7.js","/assets/Staff-B6MyvweH.js","/assets/StaffListAtCheck-CK06NM-R.js","/assets/StatusBadge-ByjtQvGh.js","/assets/StatusBandsModal-DXb4Nw7U.js","/assets/TargetGoal-h7IVb1Ov.js","/assets/Targets-BMb4flbG.js","/assets/TaskerResults-DPKhnDcK.js","/assets/TaskerSettings-CmrJAfG-.js","/assets/Tasks-C_ostvjE.js","/assets/TechAnalytics-1y-lM7s9.js","/assets/TechArchive-EsQQwU9I.js","/assets/TechCells-CdZMP9UI.js","/assets/TechEntry-DNMZcJ4J.js","/assets/TechJournal-CGAzIeNO.js","/assets/TechProblems-B75n9UE0.js","/assets/TechReport-vECdQkqK.js","/assets/TechStandards-Bmj-CKeX.js","/assets/TgProfile-DlLs-Prk.js","/assets/TimeWheelPicker-DBpKbtwX.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-90ir16b5.js","/assets/TrelloAnalytics-DM6Rm6BE.js","/assets/TrelloSettings-BAD8h6MI.js","/assets/TrendChart-CschEexU.js","/assets/TripleSpeedometer-nCGgLp9H.js","/assets/Trudoyomkost-Dev_zow7.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-CMazoqVq.js","/assets/UsersManagement-SkmVpkIz.js","/assets/VerifixPage-99BMpu1S.js","/assets/VerifixParity-BQKCK6D7.js","/assets/VfxApiMap-BjuUiq7Y.js","/assets/VfxDictionaries-C-ihJVep.js","/assets/VfxEmployees-0E1SXVYi.js","/assets/VfxHrMoves-BqhJz33L.js","/assets/VfxJobs-N2enYjTO.js","/assets/VfxPhoto-Crc3SWL5.js","/assets/VfxShifts-AgTatuME.js","/assets/VfxState-CiQ90ldB.js","/assets/VfxTimebooks-Cc66SyBa.js","/assets/VfxTimesheet-BT9j-YZC.js","/assets/WatchProgress-DVg_EPV7.js","/assets/WebLogin-zitOofCU.js","/assets/WorkersAttendance-CkFo5a2j.js","/assets/WorkersComposition-DvgSR9N9.js","/assets/WorkersMovements-B1JGBc4u.js","/assets/WorkersPage-C6ZQSs84.js","/assets/Zagruzka-_WSjTKEr.js","/assets/ZagruzkaCell-uFPPkOL4.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-rMug3chY.js","/assets/api-DY8b1hCV.js","/assets/appealTask-C0yC9yEi.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DwOHpLBT.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-COEr-H0w.js","/assets/broadcastTree-C8I-5wRp.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-DqXX6SA1.js","/assets/categories-Bky_VX0u.js","/assets/cellMoveRefusal-BaAHrXv0.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DnA9f1H8.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Ek0YuPDA.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BonPxN5Q.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BK1JRvZ8.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BzrD5IWo.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-DdQ-y7fc.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BLpRSWCm.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CRbYGx_g.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DHaW_uF1.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DD1bvzNX.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DU5k45lE.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-D_nRYh7e.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BvNDDBg_.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-C1y1rNX7.js","/assets/useMutation-Bn9gF7aB.js","/assets/useOpenParam-DJbCurp-.js","/assets/useStatusBands-BfI1RpxG.js","/assets/useUrlScope-D1IVi3o2.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-BtEw4YUI.js","/assets/uz_cyrl-B6NCN7rS.js","/assets/vfx-DQDVzGGZ.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DJqtGwKG.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
