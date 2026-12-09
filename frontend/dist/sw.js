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

const BUILD = "2026-12-09T09:02:46.093Z";
const PRECACHE = ["/","/assets/AdminPage-C1CG5YZ1.js","/assets/AdminTabs-D9XV3Zbd.js","/assets/AiKeys-CV_zx9Nv.js","/assets/AnalysisBoard-BjytnOjH.js","/assets/ApiAccess-C37yVCB4.js","/assets/AppLauncher-CYceJY8g.js","/assets/Arc-D024X4NG.js","/assets/Assessment-BHNi0YxS.js","/assets/AssessmentGrade-F7aE1Cli.js","/assets/AssessmentList-DB7deYan.js","/assets/Assistant-DP9eh88d.js","/assets/AttendanceCleanup-DdaWl8A0.js","/assets/AttendanceUpload-DgjU0qPy.js","/assets/AuditTable-CSTW6Rwd.js","/assets/Audits-DBVzBjKu.js","/assets/BolimsModal-Dhh4dAOz.js","/assets/Brak-DWSHgIC_.js","/assets/BrigadirProfile-Dwy-H8nI.js","/assets/BrigadirsKpi-CoOanVmg.js","/assets/Broadcast-R82sjAPq.js","/assets/BroadcastReceivers-B_RZg8cK.js","/assets/BroadcastRecord-g8u5_tM9.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-bnYeXXrs.js","/assets/CategoryLegendModal-DfD5S7IJ.js","/assets/CellConcerns-DbwFWtkH.js","/assets/CellDetails-B4QkjDyC.js","/assets/CellFormModal-Cmhf5peH.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-B_TvMQn1.js","/assets/Cells-DVSZ0LFi.js","/assets/ColumnFilter-CfLiXhg5.js","/assets/ColumnsPicker-DRmJyLfZ.js","/assets/CommentsModal-CspioVM6.js","/assets/ComparisonTable-CoosDKxb.js","/assets/Concerns-Cru8UnFA.js","/assets/ConcernsPieces-E8G1YaCI.js","/assets/ContainerBolims-D91bz5rC.js","/assets/ContainerFlow-55DRLusU.js","/assets/ContainerTotalsCard-C6om-Nn-.js","/assets/Containers-CgfCywKl.js","/assets/CountStepper-DCRC0-kU.js","/assets/Daily-BJekeHMo.js","/assets/DataSources-C4locLaa.js","/assets/DataTable-P_rM55iq.js","/assets/DateRangePicker-DgOOwTA7.js","/assets/DayReportView-DFlnVFo4.js","/assets/DayStepper-BVIUE9Rn.js","/assets/DayStrip-y0bEVaY9.js","/assets/DbBackup-_Mib79wW.js","/assets/Defects-DGo65mIN.js","/assets/DemoWorld-BXv_Q96y.js","/assets/DifferenceBreakdown-B3a3TrzV.js","/assets/DocAudit-Buu9UJbw.js","/assets/DoneNoteModal-PqDidoz6.js","/assets/Downtime-BAsG3uXc.js","/assets/Education-DMMVZ_i1.js","/assets/EducationGuide-Slj1hUEJ.js","/assets/EducationLesson-CtzN88dz.js","/assets/EmptyState-B0Y-HPYV.js","/assets/Equipment-Bkg5Yt2s.js","/assets/EquipmentClean-BgNIx5fK.js","/assets/Exam-7AowrcaK.js","/assets/ExamAdmin-VrYoA-F9.js","/assets/Factories-lTpNB0_c.js","/assets/FactorySelect-b8-lPqm5.js","/assets/Gamification-85jeJVQL.js","/assets/GroupBadge-Zp7Q5QIH.js","/assets/HeatmapChart-C8HhjHM8.js","/assets/HourlyContainers-BHq9wfvS.js","/assets/HubSettings-BQ7KtI2R.js","/assets/HubTaskDetail-CbrR6MR4.js","/assets/HubTasks-BY9OJmnI.js","/assets/IdleCell-YCnpbIo3.js","/assets/IdleOwners--ZvypErr.js","/assets/IdleSolutions-BJdLYuBg.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-BpDXuoER.js","/assets/Kelish-CNqhKh8m.js","/assets/Kitchen-CGSTOXR7.js","/assets/KpiBits-ZmnNHG5m.js","/assets/KpiDeltaCard-CidMeuTO.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-C5eZwFG0.js","/assets/Layout-Dbj5a2KG.js","/assets/LeaderAppeal-C47F_jQ2.js","/assets/LeaderDailyTasks-zn-3k0Ao.js","/assets/LeaderDayReport-MkaKCibH.js","/assets/LeaderNotCounting-DZdd-vYg.js","/assets/LeaderTasksAdmin-C4QjNzmL.js","/assets/LeaderUnitReport-xdGmFXW-.js","/assets/Leaderboard-CYJIEBUL.js","/assets/Leaders-BV0-7oCX.js","/assets/LeadersKpi-CVIvFjVJ.js","/assets/Lightbox-Dnn5PSfp.js","/assets/LiveOverview-CqoXCclt.js","/assets/Login-OEgpoS4G.js","/assets/Logs-DxlFp-N2.js","/assets/LostWorkers-CKfl3H5X.js","/assets/NotFound-DuhLEXga.js","/assets/Notifications-Bczb4XQY.js","/assets/NotionTasks-bh_NFuCE.js","/assets/NotionTrackerSettings-C6hYG_FD.js","/assets/Ontime-BXAipAqG.js","/assets/OrgChart-DG4bYv_M.js","/assets/Ovens-BJXKl929.js","/assets/OvensSettings-B-PRDeJ2.js","/assets/Overview-s5HIvBfk.js","/assets/OwnerChip-c3NC_Ief.js","/assets/Pagination-Bd7e1eCk.js","/assets/People-BwR4seXr.js","/assets/PerenaladkaFactTable-DgVS2RtO.js","/assets/Permissions-C92mRxyh.js","/assets/PersonCard-BTi8JrjK.js","/assets/PersonTile-BCmdU5co.js","/assets/PlanFulfillment-DGMO1yoI.js","/assets/Production-DvReRoX0.js","/assets/ProductionUpload-Cy8XGaEn.js","/assets/Profile-C5QhR1Eg.js","/assets/ProfileAvatar-CxS2XcbY.js","/assets/ProfilesManagement-DC6aHCA3.js","/assets/ProofCamera-D_CgPC6_.js","/assets/ProofPhoto-D4TtzkaL.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BdH3dx33.js","/assets/RawRows-DtkTELij.js","/assets/Reports-DkUE2mn1.js","/assets/RequestStateChip-G2WtUvu6.js","/assets/RichTextEditor-DU7BezY7.js","/assets/SaveState-Bk3SiBsI.js","/assets/SdPanelSettings-CCHe1ImD.js","/assets/SearchInput-DTKrMham.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-i0_PLN5_.js","/assets/ShiftDaily-C7pHSBLF.js","/assets/ShiftTimes-C0d_aH-u.js","/assets/SkuDetails-Cv2H8ivU.js","/assets/SkuHistory-Ds1T0Hil.js","/assets/Skus-cbasUcGe.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CoTQZSEF.js","/assets/Staff-DZKnY_E0.js","/assets/StaffListAtCheck-CnKwd0Qf.js","/assets/StatusBadge-ChdYOU6A.js","/assets/StatusBandsModal-z3jkYi3i.js","/assets/TargetGoal-CxZpPp5d.js","/assets/Targets-C6ZOxfiA.js","/assets/TaskerResults-BvIEArTk.js","/assets/TaskerSettings-j_IetSA8.js","/assets/Tasks-_5fO3SuT.js","/assets/TechAnalytics-D3QHWwt9.js","/assets/TechArchive-Czu7uUGR.js","/assets/TechCells-oM3X484v.js","/assets/TechEntry-roRbvc5z.js","/assets/TechJournal-DSq0l0bI.js","/assets/TechProblems-B3Rvr60J.js","/assets/TechReport-SK7NeNRA.js","/assets/TechStandards-BhxSNd_2.js","/assets/TgProfile-BQyCxHps.js","/assets/TimeWheelPicker-iV6UJgq0.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-Ckd1v2T9.js","/assets/TrelloAnalytics-o76Wxf3H.js","/assets/TrelloSettings-DtbLC-XP.js","/assets/TrendChart-Yjyvkuii.js","/assets/TripleSpeedometer-D3ak--ke.js","/assets/Trudoyomkost-CAzgSABb.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-CPQfwj_u.js","/assets/UsersManagement-CqZGXQFo.js","/assets/VerifixPage-B3EHgH33.js","/assets/VerifixParity-BW3V7E5i.js","/assets/VfxApiMap-BVLjH62X.js","/assets/VfxDictionaries-BO27AbkF.js","/assets/VfxEmployees-OAchQ0JI.js","/assets/VfxHrMoves-qh6hxCCA.js","/assets/VfxJobs-CNghPo04.js","/assets/VfxPhoto-CU2WcYjE.js","/assets/VfxShifts-DzcB-hWS.js","/assets/VfxState-BPOzl74A.js","/assets/VfxTimebooks-Cu0mO6vl.js","/assets/VfxTimesheet-Cytr2hg0.js","/assets/WatchProgress-Bj1WXu2y.js","/assets/WebLogin-74q2im-1.js","/assets/WorkersAttendance-BnVI90Lf.js","/assets/WorkersComposition-Y5C_m2Mw.js","/assets/WorkersMovements-DuGI12Dh.js","/assets/WorkersPage-DwJ7KvZh.js","/assets/Zagruzka-DMCq7vX6.js","/assets/ZagruzkaCell-DX0VXpFH.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BFFF25aN.js","/assets/api-DY8b1hCV.js","/assets/appealTask-dAj6n0bW.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Di5JgJnA.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BmKQ88YV.js","/assets/broadcastTree-GPwnCEAu.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-DyfVvKcy.js","/assets/categories-CLKgOkho.js","/assets/cellMoveRefusal-ucnl2tO_.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DCEd6VDL.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BK9noaDa.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-jV1rwM2_.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-D1E9nfAm.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C_gDBBRs.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/kundalik-kaizen-qNXGad8n.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-u5hTvQXD.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-D25sC7Io.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BIn32OVK.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-5c_YTF7Y.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Dq9w2KXa.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DF4-BOwu.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s6-B4IBPWGI.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-HVX53ARK.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BWWaSKHY.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-grikeBU1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-B9zBijDQ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DiNPUW2Z.js","/assets/useMutation-DxE1q2bq.js","/assets/useOpenParam-DBXH5Yu2.js","/assets/useStatusBands-BpUaVBoN.js","/assets/useUrlScope-ClZWEcVO.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-DLEt-5Ar.js","/assets/uz_cyrl-BjXaMQiQ.js","/assets/vfx-BJo2omJw.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Cq6FU4DQ.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-DtuyhQ5Y.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
