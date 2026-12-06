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

const BUILD = "2026-12-06T16:31:18.278Z";
const PRECACHE = ["/","/assets/AdminPage-BaX-eKB7.js","/assets/AdminTabs-BYAdg2mn.js","/assets/AiKeys-BmMJqydU.js","/assets/AnalysisBoard-Z3axMFj8.js","/assets/ApiAccess-Ca9eLTus.js","/assets/AppLauncher-qxR6kgzu.js","/assets/Arc-D4ZXxWIo.js","/assets/Assessment-CEdhKbwA.js","/assets/AssessmentGrade-Dw5DxCCh.js","/assets/AssessmentList-BJXfsloZ.js","/assets/Assistant-C_XNpIRM.js","/assets/AttendanceCleanup-DTTItIms.js","/assets/AttendanceUpload-B_9lI9If.js","/assets/AuditTable-rKT4rUSb.js","/assets/Audits-DWR3wUOk.js","/assets/BolimsModal-C0fVO-Mp.js","/assets/Brak-P00rBp7e.js","/assets/BrigadirProfile-xEIMw-LK.js","/assets/BrigadirsKpi-dI_tu63R.js","/assets/Broadcast-Btbg5hM0.js","/assets/BroadcastReceivers-G27413XM.js","/assets/BroadcastRecord-DiZJUfVv.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-D9yOLpFS.js","/assets/CategoryLegendModal-Dn44Y-DV.js","/assets/CellConcerns-BO72puGK.js","/assets/CellDetails-3gVrgp2P.js","/assets/CellFormModal-D4QhZSWf.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DzSEYVG9.js","/assets/Cells-B2x0SmGc.js","/assets/ColumnFilter-DEsX59uA.js","/assets/ColumnsPicker-BOpQ8Z_d.js","/assets/CommentsModal-DAoHLDxV.js","/assets/ComparisonTable-CvIJpJaR.js","/assets/Concerns-CZAFKyyZ.js","/assets/ConcernsPieces-hNVWyQ1S.js","/assets/ContainerBolims-Dq5l7N6w.js","/assets/ContainerFlow-Cpo2OyY3.js","/assets/ContainerTotalsCard-CTmV7QVz.js","/assets/Containers-D43XrBy2.js","/assets/CountStepper-CLqQNsdZ.js","/assets/Daily-BJBoOSyi.js","/assets/DataSources-COsBrh8P.js","/assets/DataTable-DkYGcOvg.js","/assets/DateRangePicker-ChSbHd6E.js","/assets/DayReportView-CGJqW9LK.js","/assets/DayStepper-CUyZVX5t.js","/assets/DayStrip-DmQKip0N.js","/assets/DbBackup-D3AFzEwF.js","/assets/Defects-bn5fbCYs.js","/assets/DemoWorld-DWCgTEPr.js","/assets/DifferenceBreakdown-BkHqJ-IJ.js","/assets/DocAudit-DVtSM1-Y.js","/assets/DoneNoteModal-CUzf3plb.js","/assets/Downtime-InIV4vVm.js","/assets/Education-BP1UPFDF.js","/assets/EducationLesson-BhGsx5cF.js","/assets/EmptyState-eO2ANJB4.js","/assets/Equipment-Y7ihgmFi.js","/assets/EquipmentClean-B7jM9fQh.js","/assets/Exam-CVqhC9W_.js","/assets/ExamAdmin-CzR7Z5-j.js","/assets/Factories-B4Fsp2qe.js","/assets/FactorySelect-B7UDYIaJ.js","/assets/Gamification-ifIXQSD5.js","/assets/GroupBadge-BbYiao3D.js","/assets/HeatmapChart-AgE5EZva.js","/assets/HourlyContainers-DzadxaZH.js","/assets/IdleCell-C9bCyE_Y.js","/assets/IdleOwners-BdhCP_Qy.js","/assets/IdleSolutions-DVTUc1yj.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BuQzMk7r.js","/assets/Kelish-pvFkYtRm.js","/assets/Kitchen-CZtTTRBs.js","/assets/KpiBits-BdpfrEfK.js","/assets/KpiDeltaCard-CZhGht75.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-BVjbJcO9.js","/assets/LeaderAppeal-JQd-IOa8.js","/assets/LeaderDailyTasks-pkv9NvL0.js","/assets/LeaderDayReport-aoz-uqs5.js","/assets/LeaderNotCounting-CSmRUnSI.js","/assets/LeaderTasksAdmin-CQBeD1nk.js","/assets/LeaderUnitReport-BZAvCsGT.js","/assets/Leaderboard-BszL6cXe.js","/assets/Leaders-dpLkKvMs.js","/assets/LeadersKpi-D7T4fndc.js","/assets/Lightbox-Cwg5kYY7.js","/assets/LiveOverview-5eB2ErHv.js","/assets/Login-DwQmBODM.js","/assets/Logs-GH9alzgI.js","/assets/LostWorkers-_u2aeijr.js","/assets/NotFound-CSG5xCX8.js","/assets/Notifications-CMyLjbUB.js","/assets/NotionTasks-CgF4ePpg.js","/assets/NotionTrackerSettings-Dw433nOk.js","/assets/Ontime-BOeHiQoF.js","/assets/OrgChart-BwVdAtoO.js","/assets/Ovens-DYf-xNLb.js","/assets/OvensSettings-CnJbjyio.js","/assets/Overview-CkO6Ab1i.js","/assets/OwnerChip-DP9nwqc1.js","/assets/Pagination-iGr5OJUl.js","/assets/People-Dexfhxq6.js","/assets/PerenaladkaFactTable-qh5o_Gx4.js","/assets/Permissions-BfFNj6Ho.js","/assets/PersonCard-C19MAh0B.js","/assets/PersonTile-CV3JucfX.js","/assets/PlanFulfillment-DyR6jzjB.js","/assets/Production-DR7KbdxC.js","/assets/ProductionUpload-Lkw1jp27.js","/assets/Profile-DjYpiZG0.js","/assets/ProfileAvatar-BEkfg_UY.js","/assets/ProfilesManagement-BQLD86Jh.js","/assets/ProofCamera-DdDPXJno.js","/assets/ProofPhoto-DV5hWep7.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-CL28dqLy.js","/assets/RawRows-hNoi_wXZ.js","/assets/Reports-CqrjK8ws.js","/assets/RequestStateChip-BYdEFaBV.js","/assets/RichTextEditor-BQLFTHcG.js","/assets/SaveState-kFpWww2X.js","/assets/SdPanelSettings-EPlGHBim.js","/assets/SearchInput-G344eln6.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-BXNTRaTH.js","/assets/ShiftDaily-Cux1i-BA.js","/assets/ShiftTimes-BAmnEXYG.js","/assets/SkuDetails-Ch803kw_.js","/assets/SkuHistory-CYLFusvr.js","/assets/Skus-o7GrbDQe.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-Bai_XrDP.js","/assets/Staff-1Gr-ffzX.js","/assets/StaffListAtCheck-BxFuIMJH.js","/assets/StatusBadge-DIa6o9jt.js","/assets/StatusBandsModal-66qumuob.js","/assets/TargetGoal-3lezPUxs.js","/assets/Targets-BQf49tCP.js","/assets/TaskerResults-5YX8rT3x.js","/assets/TaskerSettings-BxUhvJvP.js","/assets/Tasks-DaFjhQYg.js","/assets/TechAnalytics-DF7dRjdi.js","/assets/TechArchive-Mi1qABsn.js","/assets/TechCells-ur1Im5Fl.js","/assets/TechEntry-bYgpsSMA.js","/assets/TechJournal-BqlRw0Io.js","/assets/TechProblems-B3JKtCWO.js","/assets/TechReport-CdyVdfSt.js","/assets/TechStandards-DW52n9DJ.js","/assets/TgProfile-D0d0tQOi.js","/assets/TimeWheelPicker-DEIA-JWc.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-B0NcNU-B.js","/assets/TrelloAnalytics-By41fsaH.js","/assets/TrelloSettings-5KYTbpTh.js","/assets/TrendChart-NvPAVN05.js","/assets/TripleSpeedometer-P1LJS30a.js","/assets/Trudoyomkost-C5E-PBCM.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-DXzKBiLj.js","/assets/UsersManagement-CnOO4D-j.js","/assets/VerifixPage-Dzz_PU_Q.js","/assets/VerifixParity-DKzJ0JnR.js","/assets/VfxApiMap-DeRZe1Fw.js","/assets/VfxDictionaries-XwnANPCa.js","/assets/VfxEmployees-CY3QuVd_.js","/assets/VfxHrMoves-Bj8s6Cf2.js","/assets/VfxJobs-D6C5AFd0.js","/assets/VfxPhoto-CDOFE0xl.js","/assets/VfxShifts-C7lbAKyT.js","/assets/VfxState-DfSEDX4Y.js","/assets/VfxTimebooks-K5fOwarw.js","/assets/VfxTimesheet-Ckn7sj24.js","/assets/WatchProgress-CmcoDD97.js","/assets/WebLogin-ChZ_3Ngq.js","/assets/WorkersAttendance-BW4Fkve-.js","/assets/WorkersComposition-bIaYeskX.js","/assets/WorkersMovements-RPqjHP08.js","/assets/WorkersPage-DH2vtoCP.js","/assets/Zagruzka-BLP103Yi.js","/assets/ZagruzkaCell-BxZadMKY.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-r20_lCIG.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-OfnLb1D9.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-ulUMHRi2.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-mRS_3WpB.js","/assets/broadcastTree-CjBTpctD.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-DxbUb8PB.js","/assets/categories-CWbVWfKG.js","/assets/cellMoveRefusal-aPoEIf7H.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-D3jIsOxX.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DhBCIT-y.js","/assets/equipmentTryText-BpysoCh1.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-BoIQKw8N.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BE6_ImqE.js","/assets/index-DPPRwonk.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DSYAMuQ9.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-21yGlXPf.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-COsCOhD2.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B_fp-yX2.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DuZCJyJj.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-GDojf1AA.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-TpWtP3zr.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Dgww5TIb.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CeDDQuPo.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-UNABs6GE.js","/assets/useMutation-BwZB30OT.js","/assets/useOpenParam-DJtJj1zW.js","/assets/useStatusBands-BS0VBxmv.js","/assets/useUrlScope-BUQS09UT.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-DcZtOo0C.js","/assets/uz_cyrl-TB9DQtjx.js","/assets/vfx-CjSYoOkc.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Bafsur6y.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
