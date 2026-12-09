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

const BUILD = "2026-12-09T15:42:37.356Z";
const PRECACHE = ["/","/assets/AdminPage-BRSK9Fep.js","/assets/AdminTabs-m1XSXHPy.js","/assets/AiKeys-Jib0C4Hs.js","/assets/AnalysisBoard-DeB0S42J.js","/assets/ApiAccess-KmYhicU4.js","/assets/AppLauncher-CYCM1tp9.js","/assets/Arc-D6BADwcw.js","/assets/Assessment-5Iv5B_6s.js","/assets/AssessmentGrade-BCor3MQ3.js","/assets/AssessmentList-BaZpStrf.js","/assets/Assistant-BrLEflJ_.js","/assets/AttendanceCleanup-BFSn6fet.js","/assets/AttendanceUpload-Dutrh3pU.js","/assets/AuditTable-CK-_rq04.js","/assets/Audits-DddSTvQJ.js","/assets/BolimsModal-27rHPS4o.js","/assets/Brak-C0lrbYCb.js","/assets/BrigadirProfile-CzkIfmS-.js","/assets/BrigadirsKpi-BsFqXFBv.js","/assets/Broadcast-B4o0ZI0k.js","/assets/BroadcastReceivers-DwQ1-jYf.js","/assets/BroadcastRecord-Bzx5w9I7.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-nhqUCE6U.js","/assets/CategoryLegendModal-D6Uf7EpZ.js","/assets/CellConcerns-BPdivawl.js","/assets/CellDetails-COv7hf8y.js","/assets/CellFormModal-DlhM8lOF.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-_gTiui3V.js","/assets/Cells-C2hfuBNV.js","/assets/ColumnFilter-D0UI3iCP.js","/assets/ColumnsPicker-CZOWxhNq.js","/assets/CommentsModal-KOHZ0_eQ.js","/assets/ComparisonTable-B311LUBz.js","/assets/Concerns-DNNN7lpd.js","/assets/ConcernsPieces-Bripzt7Q.js","/assets/ContainerBolims-CYy2eI_4.js","/assets/ContainerFlow-CDvMQC1b.js","/assets/ContainerTotalsCard-BFOCu84t.js","/assets/Containers-gOeC1uqu.js","/assets/CountStepper-C6xqEHst.js","/assets/Daily-UKOsXokv.js","/assets/DataSources-CQTlWj50.js","/assets/DataTable-BbmJ0fKM.js","/assets/DateRangePicker-BABRFhaI.js","/assets/DayReportView-Adzzy-6o.js","/assets/DayStepper-CEeXuxzp.js","/assets/DayStrip-BL5-NyjF.js","/assets/DbBackup-BCuObc_c.js","/assets/Defects-Dutt0mev.js","/assets/DemoWorld-B_0zBtsw.js","/assets/DifferenceBreakdown-fLd8DmrF.js","/assets/DocAudit-PFZOVVGm.js","/assets/DoneNoteModal-9hQOBFdH.js","/assets/Downtime-BXeJAVXu.js","/assets/Education-CYYV3avO.js","/assets/EducationGuide-BE82z-ad.js","/assets/EducationLesson-CNPdtuOL.js","/assets/EmptyState-CIihnwyM.js","/assets/Equipment-B4_Pf1AC.js","/assets/EquipmentClean-DEt4d3t_.js","/assets/Exam-BA5PvvlA.js","/assets/ExamAdmin-DHG6VQw5.js","/assets/Factories-D7yeG4O3.js","/assets/FactorySelect-DgmLo4wP.js","/assets/Gamification-r0UQMUel.js","/assets/GroupBadge-BDkSbhsk.js","/assets/HeatmapChart-BWqk7f-G.js","/assets/HourlyContainers-XW-qp5Ur.js","/assets/HubSettings-CF1_Lqu-.js","/assets/HubTaskDetail-BRlX1SMM.js","/assets/HubTasks-Dp3Xksey.js","/assets/IdleCell-GTvUDR4L.js","/assets/IdleOwners-q1XQ1Gn-.js","/assets/IdleSolutions-BcS89g3v.js","/assets/KPICard-qdtCHYh4.js","/assets/Kaizen-CMJSs4b8.js","/assets/Kelish-DULtMvq8.js","/assets/Kitchen-C01h8qsO.js","/assets/KpiBits-SlwY0giF.js","/assets/KpiDeltaCard-Bac6sxWV.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-BihNI3Mz.js","/assets/Layout-Ci1Tttd3.js","/assets/LeaderAppeal-BIkpPGOO.js","/assets/LeaderDailyTasks-76C1jZd2.js","/assets/LeaderDayReport-B2zOEudv.js","/assets/LeaderNotCounting-9Dt_C4Gc.js","/assets/LeaderTasksAdmin-Cexw7g1h.js","/assets/LeaderUnitReport-CeKapU9l.js","/assets/Leaderboard-BRqpBzwl.js","/assets/Leaders-B5H2yggG.js","/assets/LeadersKpi-D8IE5arv.js","/assets/Lightbox-CYMJ_nJB.js","/assets/LiveOverview-DOT5vTqM.js","/assets/Login-BNIhDYxY.js","/assets/Logs-O3dKcUQi.js","/assets/LostWorkers-CCisy5w7.js","/assets/NotFound-LgZ584FB.js","/assets/Notifications-B6oMo6vM.js","/assets/NotionTasks-C4CHVJyK.js","/assets/NotionTrackerSettings-DHTSubya.js","/assets/Ontime-UpKKsHpG.js","/assets/OrgChart-CYWkVPYw.js","/assets/Ovens-Csb7BuFE.js","/assets/OvensSettings-B62kSRne.js","/assets/Overview-YzzBJ233.js","/assets/OwnerChip-B_ECAXHB.js","/assets/Pagination-BPxmf2c8.js","/assets/People-Coi1cete.js","/assets/PerenaladkaFactTable-Bquqa6FE.js","/assets/Permissions-CjRIsER-.js","/assets/PersonCard-DKR3xllR.js","/assets/PersonTile-MAWo7gEH.js","/assets/PlanFulfillment-BiiERDDi.js","/assets/Production-B9yfF5LS.js","/assets/ProductionUpload-BjZFGZuh.js","/assets/Profile-BTL81mt9.js","/assets/ProfileAvatar-BgmXhjp7.js","/assets/ProfilesManagement-DSizbR2v.js","/assets/ProofCamera-CsflGniS.js","/assets/ProofPhoto-BpBBFs-8.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-lHbYpvFI.js","/assets/RawRows-OMimEgoo.js","/assets/Reports-CUGsLVKc.js","/assets/RequestStateChip-B9tnYQaD.js","/assets/RichTextEditor-KiSlRhBf.js","/assets/SaveState-DUxxIf1q.js","/assets/SdPanelSettings-C3ptg7re.js","/assets/SearchInput-CnV2Jwpb.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-LrgNPA0Q.js","/assets/ShiftDaily-BCHhY8M-.js","/assets/ShiftTimes-BfZdXNiZ.js","/assets/SkuDetails-Tx5yEAog.js","/assets/SkuHistory-BQo_VVot.js","/assets/Skus-C1e2Ei-9.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BG8qWE67.js","/assets/Staff-KJCkCliT.js","/assets/StaffListAtCheck-dp9NtXWl.js","/assets/StatusBadge-Bv9YH1Zw.js","/assets/StatusBandsModal-C3xDXiPh.js","/assets/TargetGoal-DDtszlC8.js","/assets/Targets-BNSCPkkj.js","/assets/TaskerResults-CBncEMkO.js","/assets/TaskerSettings-BVkQmAu7.js","/assets/Tasks-C3BpV3bJ.js","/assets/TechAnalytics-BnUB_xP-.js","/assets/TechArchive-DLobv3XL.js","/assets/TechCells-o_erArVe.js","/assets/TechEntry-BJ7fhTbv.js","/assets/TechJournal-C8BQcYnb.js","/assets/TechProblems-CA4Gg_7h.js","/assets/TechReport-CvE4FtGa.js","/assets/TechStandards-y_D73ZJP.js","/assets/TgProfile-BjlYvtfl.js","/assets/TimeWheelPicker-C8jWGsMZ.js","/assets/Toast-BtOcYZzz.js","/assets/Tooltip-CqERk9e0.js","/assets/TranslationsEditor-Dp9gGCmc.js","/assets/TrelloAnalytics-Cvc2AZTI.js","/assets/TrelloSettings-BFtZKeTR.js","/assets/TrendChart-ClPcGmrC.js","/assets/TripleSpeedometer-CfwiIBpj.js","/assets/Trudoyomkost-DttXyBKr.js","/assets/UploadDropzone-BV-QAqpw.js","/assets/UsersActivity-2HVdmo2z.js","/assets/UsersManagement-yrd45VYo.js","/assets/VerifixPage-DnZlDOh9.js","/assets/VerifixParity-C_50QOXD.js","/assets/VfxApiMap-BFe7UKxH.js","/assets/VfxDictionaries-Ca3kPPzP.js","/assets/VfxEmployees-BqKMHU0_.js","/assets/VfxHrMoves-CCyyXCq1.js","/assets/VfxJobs-e-4ABFA0.js","/assets/VfxPhoto-CQ_Cr0bI.js","/assets/VfxShifts-CPO8QUhV.js","/assets/VfxState-URopxZjW.js","/assets/VfxTimebooks-BEejsh0x.js","/assets/VfxTimesheet-BThA2Dwy.js","/assets/WatchProgress-BElFf5Ma.js","/assets/WebLogin-Ccf0pjzG.js","/assets/WorkersAttendance-B8kdLuSw.js","/assets/WorkersComposition-BWA55tO_.js","/assets/WorkersMovements-JsEvDhwX.js","/assets/WorkersPage-AIL0VMpE.js","/assets/Zagruzka-CvdUUHrR.js","/assets/ZagruzkaCell-D8WaiNlz.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-UxVVFT6p.js","/assets/api-DY8b1hCV.js","/assets/appealTask-BeYZJ4e6.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BOWatAtc.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BcA0FdK2.js","/assets/broadcastTree-Dr18HA7V.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/capLabel-CxVz9eO1.js","/assets/categories-V3Sct5Mb.js","/assets/cellMoveRefusal-CFOqPBtR.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-D_iKi1XQ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BYK8Tukj.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BK9noaDa.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BAHrsz3z.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CKP_pDrr.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-mY6DYj0I.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-D_IAkMsk.js","/assets/index-TniEsjI2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/keyboard-CBs_lAAz.js","/assets/kundalik-kaizen-B4lmtRa3.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BRxJT3du.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DP5mzIep.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BIn32OVK.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BV8wqMIl.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BZCNM6FI.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DF4-BOwu.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s6-B4IBPWGI.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-1SPm_15E.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Bicy5XEy.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-grikeBU1.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Cj2TqVYZ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Bd4ZNzTE.js","/assets/useMutation-DrovuLE7.js","/assets/useOpenParam-C1CETgwm.js","/assets/useStatusBands-DQO_UJ6v.js","/assets/useUrlScope-DQ52f0UG.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/users-BLiihA4U.js","/assets/uz-DLEt-5Ar.js","/assets/uz_cyrl-BjXaMQiQ.js","/assets/vfx-cY2FwKSB.js","/assets/video-MhtNKlXt.js","/assets/wand-sparkles-U8Vxz9Rr.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BVnccHJM.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-BzEVF5dp.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
