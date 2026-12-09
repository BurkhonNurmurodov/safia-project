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

const BUILD = "2026-12-09T06:29:02.755Z";
const PRECACHE = ["/","/assets/AdminPage-D5kMjSVN.js","/assets/AdminTabs-s3eG26sg.js","/assets/AiKeys-DoRcsQNP.js","/assets/AnalysisBoard-QvTkgAIR.js","/assets/ApiAccess-BB0yXdkc.js","/assets/AppLauncher-BdJwaaUo.js","/assets/Arc-C0_T6kHO.js","/assets/Assessment-CqEkohZj.js","/assets/AssessmentGrade-D9PMRZWC.js","/assets/AssessmentList-DuE4C578.js","/assets/Assistant-DnoZTUOe.js","/assets/AttendanceCleanup-ChONIe3J.js","/assets/AttendanceUpload-B2jkKgpe.js","/assets/AuditTable-DGl_8Pqn.js","/assets/Audits-exkChfWV.js","/assets/BolimsModal-I5jPGKtF.js","/assets/Brak-BK9cwkEy.js","/assets/BrigadirProfile-CczJZLlU.js","/assets/BrigadirsKpi-DWZevAKW.js","/assets/Broadcast-0YbPgeXN.js","/assets/BroadcastReceivers-BTHZRATQ.js","/assets/BroadcastRecord-Kavb7ra9.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-BTHraXyv.js","/assets/CategoryLegendModal-CM_Wm9bx.js","/assets/CellConcerns-vVsgNR36.js","/assets/CellDetails-CkAaCg1H.js","/assets/CellFormModal-DiwJVh_Z.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-BJDgTMJh.js","/assets/Cells-BLr7VCrg.js","/assets/ColumnFilter-C4aIwMDQ.js","/assets/ColumnsPicker-CBEaJ72x.js","/assets/CommentsModal-w8xVVSoW.js","/assets/ComparisonTable-DYA4bTiN.js","/assets/Concerns-D1Ncof7Q.js","/assets/ConcernsPieces-D8jUs3lh.js","/assets/ContainerBolims-Dq3qyMa-.js","/assets/ContainerFlow-C8AYWPCn.js","/assets/ContainerTotalsCard-BhIFbLb9.js","/assets/Containers-nFizeqMi.js","/assets/CountStepper-BMZwsWDP.js","/assets/Daily-CXMWjkht.js","/assets/DataSources-ByEL2lyw.js","/assets/DataTable-DbUPuG2Y.js","/assets/DateRangePicker-DG0u1MHB.js","/assets/DayReportView-BxFQv06H.js","/assets/DayStepper-BxnAhlJn.js","/assets/DayStrip-C2mEuPL4.js","/assets/DbBackup-Dg7o0S7d.js","/assets/Defects-CwxUy4-w.js","/assets/DemoWorld-diCZcGVB.js","/assets/DifferenceBreakdown-CG5wkzNt.js","/assets/DocAudit-Dx0RaZgt.js","/assets/DoneNoteModal-DI_FHob7.js","/assets/Downtime-Bcw7qgav.js","/assets/Education-zTNPjFg-.js","/assets/EducationGuide-CBUAHTeG.js","/assets/EducationLesson-hofPG87K.js","/assets/EmptyState-Cjjfw-4V.js","/assets/Equipment-4c0L_K3J.js","/assets/EquipmentClean-umaqCSdi.js","/assets/Exam-VT8cad6r.js","/assets/ExamAdmin-CVaR_nr_.js","/assets/Factories-xE7qyQR0.js","/assets/FactorySelect-C6aN4uEH.js","/assets/Gamification-Dc0nQBDz.js","/assets/GroupBadge-CxFfq1A_.js","/assets/HeatmapChart-CLK56W1v.js","/assets/HourlyContainers-BmdkNbaN.js","/assets/HubSettings-Bn9_tXvq.js","/assets/HubTaskDetail-XAEwdlts.js","/assets/HubTasks-CfVa9vlz.js","/assets/IdleCell-B4NcXrgw.js","/assets/IdleOwners-BxIS1DB6.js","/assets/IdleSolutions-YJsk7Y5o.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-nCtv5XFx.js","/assets/Kelish-d2K9dV-i.js","/assets/Kitchen-BrbBX_v4.js","/assets/KpiBits-1taEHVKL.js","/assets/KpiDeltaCard-Bu1cghCw.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-BEx0k4pS.js","/assets/Layout-C5r6Ob3a.js","/assets/LeaderAppeal-WTBsZpnO.js","/assets/LeaderDailyTasks-7PCxekDt.js","/assets/LeaderDayReport-r3e667JK.js","/assets/LeaderNotCounting-D1l_d2ZB.js","/assets/LeaderTasksAdmin-BfnWr8XH.js","/assets/LeaderUnitReport-CvH1vFpu.js","/assets/Leaderboard-DQ7t3rh4.js","/assets/Leaders-BGvvVCg-.js","/assets/LeadersKpi-CNupx-v2.js","/assets/Lightbox-CqEH7mJ7.js","/assets/LiveOverview-DjApRsSY.js","/assets/Login-DTd63_KY.js","/assets/Logs-CqJPxp1m.js","/assets/LostWorkers-ByzPW45p.js","/assets/NotFound-CYaG6kqa.js","/assets/Notifications-ChEFpuN9.js","/assets/NotionTasks-_dXwB_BW.js","/assets/NotionTrackerSettings-DExRCYw_.js","/assets/Ontime-BapqpBYj.js","/assets/OrgChart-BREB8ulz.js","/assets/Ovens-CLZS5PP1.js","/assets/OvensSettings-CxI6sUzy.js","/assets/Overview-DZR953SD.js","/assets/OwnerChip-meRCRqHT.js","/assets/Pagination-BxgoBZsK.js","/assets/People-BkCXGcia.js","/assets/PerenaladkaFactTable-DYNUditR.js","/assets/Permissions-CZ7NS3xC.js","/assets/PersonCard-DFOfr79L.js","/assets/PersonTile-Dt1lYSIF.js","/assets/PlanFulfillment-DnGViYDs.js","/assets/Production-B4cFFAho.js","/assets/ProductionUpload-D7NJK2pE.js","/assets/Profile-Cssm6uo-.js","/assets/ProfileAvatar-HGopWLGL.js","/assets/ProfilesManagement-CYGPC_4c.js","/assets/ProofCamera-DyMPJn6L.js","/assets/ProofPhoto-CsyDU5LY.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BqcuLm8O.js","/assets/RawRows-ClGJChoe.js","/assets/Reports-BUi-F7AQ.js","/assets/RequestStateChip-DLLxpyyU.js","/assets/RichTextEditor-C55fFWoE.js","/assets/SaveState-B2TSUQNo.js","/assets/SdPanelSettings-CWhMHIbn.js","/assets/SearchInput-CKAwnnU_.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DunFu6n2.js","/assets/ShiftDaily-ByxNts02.js","/assets/ShiftTimes-8BfniUHD.js","/assets/SkuDetails-C5mNcZ87.js","/assets/SkuHistory-BObnUu-u.js","/assets/Skus-B8HVzB69.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-LcUzT7nM.js","/assets/Staff-Bivrcjai.js","/assets/StaffListAtCheck-CTDzqf4L.js","/assets/StatusBadge-C9Y-G087.js","/assets/StatusBandsModal-D2OoFNWi.js","/assets/TargetGoal-kEomKlRb.js","/assets/Targets-egv5nKgf.js","/assets/TaskerResults-DjQFUR5_.js","/assets/TaskerSettings-DTF298uY.js","/assets/Tasks-wZXjJhR8.js","/assets/TechAnalytics-bP34xhP2.js","/assets/TechArchive-CTK-iIHb.js","/assets/TechCells-BeODmJiU.js","/assets/TechEntry-DsRj_wv_.js","/assets/TechJournal-D3MeeET4.js","/assets/TechProblems-WMlQhxhl.js","/assets/TechReport-Q9aBRBml.js","/assets/TechStandards-Cgxof6IN.js","/assets/TgProfile-DIOafQ33.js","/assets/TimeWheelPicker-BNKqlEax.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-BA0XxJia.js","/assets/TrelloAnalytics-DgJN5MtK.js","/assets/TrelloSettings-BUuUlFzg.js","/assets/TrendChart-CnJhxkgb.js","/assets/TripleSpeedometer-apStgXz6.js","/assets/Trudoyomkost-1KRDNbS4.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-CWirAzZd.js","/assets/UsersManagement-BV1GK_K0.js","/assets/VerifixPage-CxBsyX7D.js","/assets/VerifixParity-C8qeHNag.js","/assets/VfxApiMap-BqC00k0H.js","/assets/VfxDictionaries-B1POe_P6.js","/assets/VfxEmployees-BOedJuIG.js","/assets/VfxHrMoves-BSxD1DGd.js","/assets/VfxJobs-BBRxPzk6.js","/assets/VfxPhoto-Cr1j_C_z.js","/assets/VfxShifts-BlmOGAnp.js","/assets/VfxState-CKzncegH.js","/assets/VfxTimebooks-Dmb9yB0d.js","/assets/VfxTimesheet-BkP85zxH.js","/assets/WatchProgress-Cwnx_FMV.js","/assets/WebLogin-BlJeoVu1.js","/assets/WorkersAttendance-CJVd7G80.js","/assets/WorkersComposition-Ci1j6iVj.js","/assets/WorkersMovements-CIfLXL9l.js","/assets/WorkersPage-fCt_0P7F.js","/assets/Zagruzka-BiY4Xdwh.js","/assets/ZagruzkaCell-sDpcp8Zw.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CODzjV74.js","/assets/api-DY8b1hCV.js","/assets/appealTask-CJRfjKzr.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-sa_WT3yz.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-rhklm7yb.js","/assets/broadcastTree-BdpSDOEU.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-BJmeixfI.js","/assets/categories-BZSkg1Zc.js","/assets/cellMoveRefusal-CZ7mUCJB.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-C3pEeQ4m.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BK9noaDa.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-k9cogG5C.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-MF5y6Y98.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-DqEneUcy.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Ce6t1uDM.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DMb0Zkxe.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BIn32OVK.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-B68DLfDr.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CIG4uWz8.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DF4-BOwu.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-DY8wn63N.jpg","/assets/s5-BaAXzJjr.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DWU9jd3l.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Cm5-wSC5.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-grikeBU1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-_CpehCEA.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BXnxbX1x.js","/assets/useMutation-CK3u6IJd.js","/assets/useOpenParam-Co6I9EeF.js","/assets/useStatusBands-BlHqe-sX.js","/assets/useUrlScope-CZbf7HkX.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-DLEt-5Ar.js","/assets/uz_cyrl-BjXaMQiQ.js","/assets/vfx-BwYhyqUh.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-A2RMdMbr.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-DtuyhQ5Y.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
