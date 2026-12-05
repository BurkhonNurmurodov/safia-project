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

const BUILD = "2026-12-05T05:52:57.725Z";
const PRECACHE = ["/","/assets/AdminPage-C_JD-q3u.js","/assets/AdminTabs-Df-JeSgh.js","/assets/AiKeys-bBzAHG41.js","/assets/AnalysisBoard-ChTfhXoR.js","/assets/ApiAccess-DIB7cboB.js","/assets/AppLauncher-Do-YRVmP.js","/assets/Arc-DAx-FMuN.js","/assets/Assessment-Dl_X_USg.js","/assets/AssessmentGrade-De1yzZjJ.js","/assets/AssessmentList-BBCB0CPg.js","/assets/Assistant-7_YNPehT.js","/assets/AttendanceCleanup-DUookPm0.js","/assets/AttendanceUpload-BeyGQbH2.js","/assets/AuditTable-B1tnux3I.js","/assets/Audits-21nhhgl5.js","/assets/BolimsModal-DTb0NWGI.js","/assets/Brak-D_K-7Dv1.js","/assets/BrigadirProfile-7b_YaxqQ.js","/assets/BrigadirsKpi-BW0BuwPl.js","/assets/Broadcast-C_RJ9ff2.js","/assets/BroadcastReceivers-XAOsJejw.js","/assets/BroadcastRecord-C4ysxEd3.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-BqtLFSE_.js","/assets/CategoryLegendModal-CJvh6jeF.js","/assets/CellConcerns-fhrnotKF.js","/assets/CellDetails-zyz4KCl1.js","/assets/CellFormModal-ya8k2kGB.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-BB9cbIhP.js","/assets/Cells-C4DMrqmm.js","/assets/ColumnFilter-D5h0i3RF.js","/assets/ColumnsPicker-ydsdoB8I.js","/assets/CommentsModal-BGbNIZgX.js","/assets/ComparisonTable-AJQVbrxH.js","/assets/Concerns-BDiIuyus.js","/assets/ConcernsPieces-CvK1vtEC.js","/assets/ContainerBolims-BYUSdwEt.js","/assets/ContainerFlow-C34QI4Gp.js","/assets/ContainerTotalsCard-D2QEkHf8.js","/assets/Containers-DhJwEyFz.js","/assets/CountStepper-r7t9SOX0.js","/assets/Daily-mrT6jU9J.js","/assets/DataSources-CS2p3OMI.js","/assets/DataTable-CVOdnSqW.js","/assets/DateRangePicker-vtOSG5hG.js","/assets/DayReportView-CkZZ2W8w.js","/assets/DayStepper-BOZQ6f-e.js","/assets/DayStrip-wSkcGC2p.js","/assets/DbBackup-BeeHtyLI.js","/assets/Defects-Ch47j0_a.js","/assets/DemoWorld-tkHr0Z-R.js","/assets/DifferenceBreakdown-B3c4orQn.js","/assets/DocAudit-CXCVGctG.js","/assets/DoneNoteModal-DFmMu85L.js","/assets/Downtime-EAm9H6Je.js","/assets/Education-A0VYTK8U.js","/assets/EducationLesson-NpwxmbLX.js","/assets/EmptyState-Dndjobro.js","/assets/Equipment-BtZgm9zO.js","/assets/Exam-mKbVas8a.js","/assets/ExamAdmin-Blp8G6Pu.js","/assets/Factories-DfaXsFUx.js","/assets/FactorySelect-CHbtctqI.js","/assets/Gamification-DAD25_yc.js","/assets/GroupBadge-aqpFaJ5M.js","/assets/HeatmapChart-BVBCrZYb.js","/assets/HourlyContainers-DewkQqXl.js","/assets/IdleCell-BpvfAlVN.js","/assets/IdleOwners-BmR4Ukju.js","/assets/IdleSolutions-C2dkF-Zr.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BZ8basTp.js","/assets/Kelish-gsbm-Dk0.js","/assets/Kitchen-CCfNhW43.js","/assets/KpiBits-BCFVikMz.js","/assets/KpiDeltaCard-bVpXc8cF.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-DR03yspQ.js","/assets/LeaderAppeal-BFj_cB24.js","/assets/LeaderDailyTasks-5EvEFpfy.js","/assets/LeaderDayReport-BGfBi5eq.js","/assets/LeaderNotCounting-CM-HqBJZ.js","/assets/LeaderTasksAdmin-iuVuLUT7.js","/assets/LeaderUnitReport-BfqrxzFV.js","/assets/Leaderboard-DfF75_qH.js","/assets/Leaders-DFlbZ8sY.js","/assets/LeadersKpi-BetVfxYR.js","/assets/Lightbox-CW2flhx9.js","/assets/LiveOverview-B_ABFmNQ.js","/assets/Login-BzhOF7jw.js","/assets/Logs-CxZ4mHbf.js","/assets/LostWorkers-BZmYuuEK.js","/assets/NotFound-CrU8bQeZ.js","/assets/Notifications-C3epJaza.js","/assets/NotionTasks-BX5TDwMz.js","/assets/NotionTrackerSettings-j5uZPn3R.js","/assets/Ontime-4sRD9v82.js","/assets/OrgChart-MAnAP1hX.js","/assets/Ovens-_YP51Nt8.js","/assets/OvensSettings-DEReeuKV.js","/assets/Overview-DH3beawF.js","/assets/OwnerChip-jEFmS0A3.js","/assets/Pagination-BfjkhK5x.js","/assets/People-UkBIatgs.js","/assets/PerenaladkaFactTable-CNHq1lr3.js","/assets/Permissions-D1dWMd1O.js","/assets/PersonCard-BiRaGiPV.js","/assets/PersonTile-BVA2AIrb.js","/assets/PlanFulfillment-DjAuJhyl.js","/assets/Production-DTZUcV0D.js","/assets/ProductionUpload-D-q4fGps.js","/assets/Profile-Dqop-ncJ.js","/assets/ProfileAvatar-BDmFcqdy.js","/assets/ProfilesManagement-Bp-YmikV.js","/assets/ProofCamera-pj8l4YqW.js","/assets/ProofPhoto-BceR_Qo2.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-CvYv0kU6.js","/assets/RawRows-CbIB4cFw.js","/assets/Reports-CpHuxxmn.js","/assets/RequestStateChip-BXOiKQoT.js","/assets/RichTextEditor-B2VxYTwl.js","/assets/SaveState-DxY_WdeN.js","/assets/SdPanelSettings-Djec6l64.js","/assets/SearchInput-BVov73-s.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-C9RSjCX7.js","/assets/ShiftDaily-FCA1DOib.js","/assets/ShiftTimes-DoeTgJvF.js","/assets/SkuDetails-D4nZ3azw.js","/assets/SkuHistory-BcA_7XHs.js","/assets/Skus-BR11iMyb.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-Bcqz-IXz.js","/assets/Staff-CZUHEnvW.js","/assets/StaffListAtCheck-C50Grndv.js","/assets/StatusBadge-DCgittV0.js","/assets/StatusBandsModal-2DJ-Nhnd.js","/assets/TargetGoal-DEjq2n1e.js","/assets/Targets-CJQQ2MXH.js","/assets/TaskerResults-DsddVfrD.js","/assets/TaskerSettings-CF0wv34p.js","/assets/Tasks-BzguqYzv.js","/assets/TechAnalytics-BHXVYytR.js","/assets/TechArchive-B7DhM69E.js","/assets/TechCells-4oa9f-a-.js","/assets/TechEntry-WfINopqa.js","/assets/TechJournal-BmLHXi_X.js","/assets/TechProblems-ecpOhGnR.js","/assets/TechReport-DnvVJxdv.js","/assets/TechStandards-DGzQKrxH.js","/assets/TgProfile-BALL_6pE.js","/assets/TimeWheelPicker-BKV5pQW1.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-Bx9_Cw3G.js","/assets/TrelloAnalytics-CD_Bz42x.js","/assets/TrelloSettings-BCKbYfzB.js","/assets/TrendChart-DqMx7di4.js","/assets/TripleSpeedometer-BjVKw7gf.js","/assets/Trudoyomkost-Dl_tEezZ.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-CGrZvhDC.js","/assets/UsersManagement-B9JOhnYT.js","/assets/VerifixPage-CGVXMeE2.js","/assets/VerifixParity-uz0R2eCF.js","/assets/VfxApiMap-BUX9E0iE.js","/assets/VfxDictionaries-CptmAwkt.js","/assets/VfxEmployees-BE6Ge4uv.js","/assets/VfxHrMoves-Cjssf1xR.js","/assets/VfxJobs-Cpza9Mkl.js","/assets/VfxPhoto-DQ4XcBpR.js","/assets/VfxShifts-Breq43RB.js","/assets/VfxState-Ci_rVPnA.js","/assets/VfxTimebooks-Cop8dXqJ.js","/assets/VfxTimesheet-CTIbg0OW.js","/assets/WatchProgress-Danf8SrU.js","/assets/WebLogin-DGevcrve.js","/assets/WorkersAttendance-xTZQbXqp.js","/assets/WorkersComposition-CqEyxapz.js","/assets/WorkersMovements-D19Yd8z4.js","/assets/WorkersPage-gGP6XGjL.js","/assets/Zagruzka-DHmtFL-Q.js","/assets/ZagruzkaCell-DKVtICAP.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-2QYGhhUn.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-BDlHCv_X.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-FeHbCk4-.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BXfRVA90.js","/assets/broadcastTree-BhCmuxsf.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-BNPnj6RN.js","/assets/categories-BqKWocP6.js","/assets/cellMoveRefusal-BxWau1v0.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BRbQywLh.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DEMnotYl.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-CMBh7H5E.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-Ctc7vTnM.js","/assets/index-rvv-7e3H.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Cs9csG_k.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-CJh8M7qv.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CUsFYO9u.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CUybOVvc.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-0lx07VHg.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DqR6h5Mk.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DXP2FPkR.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BJgQQnfq.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-C_3aUD5y.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-H7VICbHl.js","/assets/useMutation-D1EJJo8C.js","/assets/useOpenParam-D23AJPA1.js","/assets/useStatusBands-CIIiZyVT.js","/assets/useUrlScope-JQQMYM7J.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Ci7Ov-PO.js","/assets/uz_cyrl-BK_SiP65.js","/assets/vfx-CdU5EIeK.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Dq5Qtra6.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
