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

const BUILD = "2026-12-09T15:53:24.952Z";
const PRECACHE = ["/","/assets/AdminPage-DWKWGCqA.js","/assets/AdminTabs-Bbxur-4q.js","/assets/AiKeys-yyTF_xDO.js","/assets/AnalysisBoard-C3CyT5UF.js","/assets/ApiAccess-BDhnC0-0.js","/assets/AppLauncher-C-m86-jg.js","/assets/Arc-BQudH2iO.js","/assets/Assessment-CZlPNJyV.js","/assets/AssessmentGrade-Cn_0s8ER.js","/assets/AssessmentList-peh9aXI4.js","/assets/Assistant-CaZomjdy.js","/assets/AttendanceCleanup-VWnclaU4.js","/assets/AttendanceUpload-7ddHkNQc.js","/assets/AuditTable-ComLbq2i.js","/assets/Audits-DRHeLQTH.js","/assets/BolimsModal-DRjg4FTh.js","/assets/Brak-DPePHV7S.js","/assets/BrigadirProfile-CaVCkZpH.js","/assets/BrigadirsKpi-DFmuLQfm.js","/assets/Broadcast-DQ-QW43o.js","/assets/BroadcastReceivers-SK7a_Rnp.js","/assets/BroadcastRecord-DrKKt0jb.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-BLbsESa5.js","/assets/CategoryLegendModal-BzMQe0Jn.js","/assets/CellConcerns-B3sHGYQn.js","/assets/CellDetails-BmZwq8CN.js","/assets/CellFormModal-De4NgAFe.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-Dc5k6mZG.js","/assets/Cells-C-cC92QN.js","/assets/ColumnFilter-Dry0RIsO.js","/assets/ColumnsPicker-QEw12-JO.js","/assets/CommentsModal-YyTpQmbh.js","/assets/ComparisonTable-qu8jKplY.js","/assets/Concerns-DoUlJd7q.js","/assets/ConcernsPieces-CF9jqaZd.js","/assets/ContainerBolims-c7qVrXCh.js","/assets/ContainerFlow-CfVqxd-4.js","/assets/ContainerTotalsCard-B4CbpOAj.js","/assets/Containers-BM0w5bG8.js","/assets/CountStepper-BB3FB3dH.js","/assets/Daily-BmQ42iCx.js","/assets/DataSources-CCAUlYt6.js","/assets/DataTable-C0wqtRTF.js","/assets/DateRangePicker-C5xzhtKe.js","/assets/DayReportView-Dcz8AxjQ.js","/assets/DayStepper-_NAS85Lr.js","/assets/DayStrip-D3Z5-MF5.js","/assets/DbBackup-BP1egA2Z.js","/assets/Defects-DIBvJrp1.js","/assets/DemoWorld-DzUScxIt.js","/assets/DifferenceBreakdown-DVL5ogwA.js","/assets/DocAudit-EVxJCX43.js","/assets/DoneNoteModal-2YIuuGoW.js","/assets/Downtime-ELTgM5Sk.js","/assets/Education-BdmiDQT6.js","/assets/EducationGuide-5hYtFd9g.js","/assets/EducationLesson-DxqgbKxU.js","/assets/EmptyState-C-_--bYd.js","/assets/Equipment-mzsASm8P.js","/assets/EquipmentClean-Dgwxnpzv.js","/assets/Exam-CMe4BPuq.js","/assets/ExamAdmin-CUDk5-EO.js","/assets/Factories-B2fTwcTj.js","/assets/FactorySelect-CGEHzPth.js","/assets/Gamification-smWG36Jt.js","/assets/GroupBadge-6uEm2QDw.js","/assets/HeatmapChart-BSVX-O9G.js","/assets/HourlyContainers-BdT5iUjV.js","/assets/HubSettings-DhBQJDZZ.js","/assets/HubTaskDetail-Do5Hwk4y.js","/assets/HubTasks-DQ_KSVIF.js","/assets/IdleCell-CT-3XMNp.js","/assets/IdleOwners-CvFNLxpk.js","/assets/IdleSolutions-DDqksi_I.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-ws3jJ50i.js","/assets/Kelish-BwTtTrHI.js","/assets/Kitchen-Cqodxqx7.js","/assets/KpiBits-CuVC4fTG.js","/assets/KpiDeltaCard-BCkg6S-f.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DrDvMCUy.js","/assets/Layout-BM3PMCxs.js","/assets/LeaderAppeal-Dqxj1g6R.js","/assets/LeaderDailyTasks-CordA4Zo.js","/assets/LeaderDayReport-DTYvmkBe.js","/assets/LeaderNotCounting-KDikDiAQ.js","/assets/LeaderTasksAdmin-CRP9YdiS.js","/assets/LeaderUnitReport-BqplJ75B.js","/assets/Leaderboard-DmhxVbnw.js","/assets/Leaders-BzW1k_ox.js","/assets/LeadersKpi-BJe73Wb0.js","/assets/Lightbox-CSsABNms.js","/assets/LiveOverview-CNBwxuOG.js","/assets/Login-nmzrs_M7.js","/assets/Logs-CDbrbxc7.js","/assets/LostWorkers-pTLkYEjn.js","/assets/Meter-uGvLhU6q.js","/assets/NotFound-D9xcQamA.js","/assets/Notifications-CDmMJQLe.js","/assets/NotionTasks-CmeQ4RVc.js","/assets/NotionTrackerSettings-DMG2oljs.js","/assets/Ontime-gKAKmB0S.js","/assets/OrgChart-CorSlQ5X.js","/assets/Ovens-DdSeiFWN.js","/assets/OvensSettings-KYhrV34d.js","/assets/Overview-BewxbKjl.js","/assets/OwnerChip-BhCGxEFm.js","/assets/Pagination-DGDIXa9Z.js","/assets/People-C-5r7o_P.js","/assets/PerenaladkaFactTable-CqBq6qcR.js","/assets/Permissions-C-eniZC4.js","/assets/PersonCard-DFB2PKIo.js","/assets/PersonTile-BMtvoQpo.js","/assets/PlanFulfillment-CfrEytKF.js","/assets/Production-DouZFlrV.js","/assets/ProductionUpload-dyqPeOc2.js","/assets/Profile-BuX4zi8w.js","/assets/ProfileAvatar-CoTJYACG.js","/assets/ProfilesManagement-eMtKguuL.js","/assets/ProofCamera-D6n318ma.js","/assets/ProofPhoto-DVun5Fpd.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-1pZpPveB.js","/assets/RawRows-ua_XmQCg.js","/assets/Reports-Dh-eK8ib.js","/assets/RequestStateChip-CQmnT9_R.js","/assets/RichTextEditor-BNO-IAEE.js","/assets/SaveState-iiuwkxNU.js","/assets/SdPanelSettings-DkP1qokc.js","/assets/SearchInput-YxTRNJ3D.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DHuIZl9s.js","/assets/ShiftDaily-CRLyoPUA.js","/assets/ShiftTimes-BC6agXxD.js","/assets/SkuDetails-DUNwJYj0.js","/assets/SkuHistory-B-Tu8kRx.js","/assets/Skus-D7v4E4gX.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CR2-pa4C.js","/assets/Staff-D96PUSxV.js","/assets/StaffListAtCheck-DOiHtQ2E.js","/assets/StatusBadge-D9sfBEuI.js","/assets/StatusBandsModal-CmyKkzay.js","/assets/TargetGoal-CNCdISMH.js","/assets/Targets-QbRdl56F.js","/assets/TaskerResults--ni8xOxz.js","/assets/TaskerSettings-BKzDoOlF.js","/assets/Tasks-BRMzkZ8b.js","/assets/TechAnalytics-DWGeTPq9.js","/assets/TechArchive-BFAdCd9a.js","/assets/TechCells-D7KxdUv5.js","/assets/TechEntry-CSNaMNH2.js","/assets/TechJournal-CGEWuMh2.js","/assets/TechProblems-BvpQ0CHz.js","/assets/TechReport-B34S3uX3.js","/assets/TechStandards-BRHtfNMr.js","/assets/TgProfile-Dhm4NW7V.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-B2rZWP9V.js","/assets/TrelloAnalytics-CdPiVf9_.js","/assets/TrelloSettings-Be81beHG.js","/assets/TrendChart-BV3HVmzX.js","/assets/TripleSpeedometer-Bmw4a13V.js","/assets/Trudoyomkost-Uq7Iea0g.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-DRmlzmEE.js","/assets/UsersManagement-B_TllOgC.js","/assets/VerifixPage-Bb4yV2JE.js","/assets/VerifixParity-Cd9hOQ39.js","/assets/VfxApiMap-kxC7LwNm.js","/assets/VfxDictionaries-QsReBNz1.js","/assets/VfxEmployees-DngPFdi8.js","/assets/VfxHrMoves-BZd9Fdii.js","/assets/VfxJobs-AcRBdjVy.js","/assets/VfxPhoto-Cwjuqzul.js","/assets/VfxShifts-i8ZyfCp4.js","/assets/VfxState-j9TKk-NF.js","/assets/VfxTimebooks--V8PR0RU.js","/assets/VfxTimesheet-CMy22aL1.js","/assets/WatchProgress-B4ubE5K-.js","/assets/WebLogin-BWo2umk2.js","/assets/WorkersAttendance-CGr7WtUz.js","/assets/WorkersComposition-CJpbZNZw.js","/assets/WorkersMovements-FPo9_WEr.js","/assets/WorkersPage-DpXx-Zbs.js","/assets/Zagruzka-BiXDLoCF.js","/assets/ZagruzkaCell-DLHHos--.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BoVL3V9R.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-107V1tBP.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BVjF1DJQ.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DHbHSTBl.js","/assets/broadcastTree-DDuYvzI2.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-jVhz9WE3.js","/assets/cellMoveRefusal-DL1rTa08.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-C1KfNHcu.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CQuJFSFF.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BSAF0xnn.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-BiFFn60A.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BiNREUvF.css","/assets/index-sD3srlLH.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kundalik-kaizen-DaG0yakw.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D052qx77.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CmACMgTJ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BIn32OVK.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DcY699lu.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BRnqBiG4.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Dpz62T0Z.js","/assets/s1-BkWyeFmj.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s6-B4IBPWGI.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-sJlGqxIL.js","/assets/scroll-text-BapcMdpr.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BOGjdyqA.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Db5DWSTm.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-XgYIWmVT.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D2cEYoMF.js","/assets/useMutation-C7q3zsqH.js","/assets/useOpenParam-CtOE00CX.js","/assets/useStatusBands-B4z_miKH.js","/assets/useUrlScope-B4m3gE0l.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-BvDtxa4S.js","/assets/uz_cyrl-BbegiAU-.js","/assets/vfx-iHBkkHjy.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Bwj53iUA.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-5dj42iEk.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
