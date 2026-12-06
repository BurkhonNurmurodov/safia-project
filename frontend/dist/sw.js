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

const BUILD = "2026-12-06T15:34:52.166Z";
const PRECACHE = ["/","/assets/AdminPage-Bi6M0NdI.js","/assets/AdminTabs-CFgMRHsM.js","/assets/AiKeys-3CBPLASF.js","/assets/AnalysisBoard-DhFx4kPv.js","/assets/ApiAccess-D7jSSgq9.js","/assets/AppLauncher-Ddg1OnZd.js","/assets/Arc-ezY21pis.js","/assets/Assessment-3MG1p_bF.js","/assets/AssessmentGrade-mVLYgTve.js","/assets/AssessmentList-I9IU11wd.js","/assets/Assistant-_xkXrO1x.js","/assets/AttendanceCleanup-Dp0bgF5d.js","/assets/AttendanceUpload-Cgwxp2q1.js","/assets/AuditTable-_w_AaUCK.js","/assets/Audits-Br4XB5p4.js","/assets/BolimsModal-CuusmWQX.js","/assets/Brak-JRUUw5TX.js","/assets/BrigadirProfile-DbPVm3qb.js","/assets/BrigadirsKpi-C0omNTpK.js","/assets/Broadcast-DE0xU21-.js","/assets/BroadcastReceivers-D-zdOkBg.js","/assets/BroadcastRecord-BbmrK0cX.js","/assets/Button-CDtgYHZx.js","/assets/CatLockNotice-8kO9LVyH.js","/assets/CategoryLegendModal-LXLk8d6z.js","/assets/CellConcerns-Dfiwn5tN.js","/assets/CellDetails-D8mC-TQb.js","/assets/CellFormModal-BtbvolzO.js","/assets/CellIdent-B0bC93MF.js","/assets/CellLink-DBB1lR2S.js","/assets/Cells-vEkwCwu7.js","/assets/ColumnFilter-BJcdu8mz.js","/assets/ColumnsPicker-Cq1B6oca.js","/assets/CommentsModal-BCwmmHtw.js","/assets/ComparisonTable-CqG-fP6q.js","/assets/Concerns-Bs4fjfa7.js","/assets/ConcernsPieces-CUM8O2mT.js","/assets/ContainerBolims-DCLDhp51.js","/assets/ContainerFlow-Beg1brdE.js","/assets/ContainerTotalsCard-d9bf02lg.js","/assets/Containers-DPsPWEUz.js","/assets/CountStepper-Cig4F660.js","/assets/Daily-BY6WIBWS.js","/assets/DataSources-Dkxf3mrN.js","/assets/DataTable-Bs7oe_gg.js","/assets/DateRangePicker-BM4fvi8c.js","/assets/DayReportView-DW3crUfw.js","/assets/DayStepper-DPNfdgYy.js","/assets/DayStrip-CdYzKNeK.js","/assets/DbBackup-ObAma_Ka.js","/assets/Defects-BFYS2DkX.js","/assets/DemoWorld-BXGO-xbd.js","/assets/DifferenceBreakdown-DbRw3V6u.js","/assets/DocAudit-4kov6XYK.js","/assets/DoneNoteModal-CebhbK81.js","/assets/Downtime-DwApWLeE.js","/assets/Education-n9TN5TiG.js","/assets/EducationLesson-I-0K40YZ.js","/assets/EmptyState-hMN13zDf.js","/assets/Equipment-D3cIBRdQ.js","/assets/EquipmentClean-BG2HqkNY.js","/assets/Exam-BreBJQBR.js","/assets/ExamAdmin-CR8Ubv98.js","/assets/Factories-SRHSPqTw.js","/assets/FactorySelect-BLMOotcp.js","/assets/Gamification-Dowy6cfK.js","/assets/GroupBadge-BDLW-6q4.js","/assets/HeatmapChart-BRlNYZPS.js","/assets/HourlyContainers-Bmmi13z6.js","/assets/IdleCell-BhMPxVo3.js","/assets/IdleOwners-DYQdxBjs.js","/assets/IdleSolutions-Cwmj53N1.js","/assets/KPICard-DOOii9T9.js","/assets/Kaizen-BtXls5F2.js","/assets/Kelish-IPqn5fYK.js","/assets/Kitchen-DAHmQgvp.js","/assets/KpiBits-Cu0P4GEm.js","/assets/KpiDeltaCard-BC6aEKHc.js","/assets/LangContext-CpxYGvFa.js","/assets/LangTextInput-C2ODyo_T.js","/assets/Layout-Bvkm3Q57.js","/assets/LeaderAppeal-EnZDSp6X.js","/assets/LeaderDailyTasks-C3ymMOpK.js","/assets/LeaderDayReport-Xz-G80jo.js","/assets/LeaderNotCounting-D_Yh8cZs.js","/assets/LeaderTasksAdmin-CeQELmbr.js","/assets/LeaderUnitReport-BI_9MKUo.js","/assets/Leaderboard-wclZ7SBO.js","/assets/Leaders-JW1Y8gzl.js","/assets/LeadersKpi-Bk88iJLe.js","/assets/Lightbox-CP3l8jCd.js","/assets/LiveOverview-DYtJEl9e.js","/assets/Login-D_jrD7bK.js","/assets/Logs-CD7p3gFy.js","/assets/LostWorkers-gg9umQto.js","/assets/NotFound-ByA_CWOk.js","/assets/Notifications-BXma3Hjf.js","/assets/NotionTasks-USuZ41aM.js","/assets/NotionTrackerSettings-CwaD6xHp.js","/assets/Ontime-CdLM5Jev.js","/assets/OrgChart-Cs2N3bZX.js","/assets/Ovens-CPtlc-iM.js","/assets/OvensSettings-lsN2M0Ic.js","/assets/Overview-bpAkMte4.js","/assets/OwnerChip-enuurQeL.js","/assets/Pagination-JYicno3R.js","/assets/People-BZjvlqA0.js","/assets/PerenaladkaFactTable-B5AlM812.js","/assets/Permissions-DZYGa3xa.js","/assets/PersonCard-DcPiEfHu.js","/assets/PersonTile-u8pbrBkQ.js","/assets/PlanFulfillment-LYhCOObc.js","/assets/Production-BjMyPsA6.js","/assets/ProductionUpload-C94hTRun.js","/assets/Profile-F-9ClKsF.js","/assets/ProfileAvatar-CFc_lGAd.js","/assets/ProfilesManagement-BwPOkE_C.js","/assets/ProofCamera-SQAEd67i.js","/assets/ProofPhoto-CbMBRs_e.js","/assets/QtyCell-DXCoMcz6.js","/assets/Quality-kDotNz8s.js","/assets/RawRows-BWFTbEjn.js","/assets/Reports-BZwflmiJ.js","/assets/RequestStateChip-J97809Hw.js","/assets/RichTextEditor-B40mIGwa.js","/assets/SaveState-CQvxnzPp.js","/assets/SdPanelSettings-aWbYNSq5.js","/assets/SearchInput-DTE5kbFu.js","/assets/SeasonalityHeatmap-B28OAdwY.js","/assets/SegmentedToggle-CMIux3g4.js","/assets/SetupTimes-DozXtTG-.js","/assets/ShiftDaily-CSTjCpbo.js","/assets/ShiftTimes-BLY3C5tb.js","/assets/SkuDetails-CyzecN9s.js","/assets/SkuHistory-B8hv6RLz.js","/assets/Skus-2fieCY9Q.js","/assets/SortableList-DOhwkFAY.js","/assets/SpecialRoles-DE1pi4Lc.js","/assets/Staff-DpeN17sj.js","/assets/StaffListAtCheck-CKifp-OQ.js","/assets/StatusBadge-DJsQ8Ral.js","/assets/StatusBandsModal-EuUlZXZ7.js","/assets/TargetGoal-BDTiHh0K.js","/assets/Targets-BqEcW-zo.js","/assets/TaskerResults-L-6-TmXI.js","/assets/TaskerSettings-BUKqyMkX.js","/assets/Tasks-B4dz1IAY.js","/assets/TechAnalytics-CcLuVsow.js","/assets/TechArchive-BHgnx0Fh.js","/assets/TechCells-DxO-P5fC.js","/assets/TechEntry-CrdvQQt6.js","/assets/TechJournal-D1K7CrZG.js","/assets/TechProblems-BVu7KgEN.js","/assets/TechReport-BXNcz9AH.js","/assets/TechStandards-6lWLiD6D.js","/assets/TgProfile-DFE4EUOZ.js","/assets/TimeWheelPicker-DDGF1LGi.js","/assets/Toast-BuwbAFri.js","/assets/Tooltip-lRRxRFqF.js","/assets/TranslationsEditor-C9nFVBbU.js","/assets/TrelloAnalytics-DXPb0l1i.js","/assets/TrelloSettings-rTN_eGwV.js","/assets/TrendChart-C7sr12bf.js","/assets/TripleSpeedometer-CLeeZF7F.js","/assets/Trudoyomkost-DS4-7cSu.js","/assets/UploadDropzone-BA8tc_zD.js","/assets/UsersActivity-BB4aTBbc.js","/assets/UsersManagement-CB10QM_h.js","/assets/VerifixPage-nI6o22I9.js","/assets/VerifixParity-C0ErxeXi.js","/assets/VfxApiMap-BbG7lG5P.js","/assets/VfxDictionaries-DDro54Tw.js","/assets/VfxEmployees-Dvha0o9C.js","/assets/VfxHrMoves-Lo66g8IQ.js","/assets/VfxJobs-M8DM8fgx.js","/assets/VfxPhoto-BaKFI_sk.js","/assets/VfxShifts-7Wl5f1Gb.js","/assets/VfxState-CHyF_C5T.js","/assets/VfxTimebooks-D_SLCr8P.js","/assets/VfxTimesheet-CDRZUnAG.js","/assets/WatchProgress-LgS6ra9c.js","/assets/WebLogin-BqX0uShe.js","/assets/WorkersAttendance-BKnkMWP-.js","/assets/WorkersComposition-B9X9zRMO.js","/assets/WorkersMovements-CkjoRkQ8.js","/assets/WorkersPage-BCETqYwT.js","/assets/Zagruzka-DXQRxYmL.js","/assets/ZagruzkaCell-Nha0so2P.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CSEf1C0x.js","/assets/api-Dcc5OxyP.js","/assets/appealTask-CeV2EDee.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-B6vuH7vf.js","/assets/badge-check-CFA5SOkd.js","/assets/ban-B0nmKrEU.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DxBhJKYM.js","/assets/broadcastTree-DWPVeKyF.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/capLabel-A0RuiMHg.js","/assets/categories-Dyg-hsKa.js","/assets/cellMoveRefusal-DAO3j8P8.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CMlxI-VB.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CUypsoMa.js","/assets/equipmentTryText-BpysoCh1.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-Bz9lzdwd.js","/assets/flowUtil-BqW3kg4h.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CJpEQNAp.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hourglass-Ba9IXFgh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CYT8J-SL.css","/assets/index-QHDfIQcC.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BxClI9tq.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/marks-BLScgFAe.js","/assets/megaphone-DwTjJ7Tv.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-yeFxtmD4.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-CAJEMeAP.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-TBkXV5-N.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CqC2XANc.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DyL8tNOB.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DxwBIlYB.js","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-D1ITWV3u.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-C2HnZtkl.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-alert-GqHoWhHE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Ss3954wS.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DjY0V-o2.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-CRl1LJMl.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-NGRzLC9Z.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D8ty9J1b.js","/assets/useMutation-8Yi-6utM.js","/assets/useOpenParam-D1BuVQ-d.js","/assets/useStatusBands-Dri2gs9D.js","/assets/useUrlScope-Bu8avj86.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-Cl0284Kv.js","/assets/uz_cyrl-CX6ceSlH.js","/assets/vfx-1s7IVkMY.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DZgcatNt.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
