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

const BUILD = "2026-12-09T18:38:27.817Z";
const PRECACHE = ["/","/assets/AdminPage-B8SQWm-V.js","/assets/AdminTabs-BfdNWhjk.js","/assets/AiKeys-DfBNvUSI.js","/assets/AnalysisBoard-3IbDOM7t.js","/assets/ApiAccess-CV6B6hAq.js","/assets/AppLauncher-MfCNfXOV.js","/assets/Arc-DJGdAT98.js","/assets/Assessment-DsGpsC0g.js","/assets/AssessmentGrade-BXs4ZbA-.js","/assets/AssessmentList-4_cJf_qj.js","/assets/Assistant-D3H0qBVh.js","/assets/AttendanceCleanup-BTy4R4go.js","/assets/AttendanceUpload-CrcxCosZ.js","/assets/AuditTable-CYE-FcQV.js","/assets/Audits-UtYSvUcJ.js","/assets/BolimsModal-CBS_Rzzz.js","/assets/Brak-CXwsPjB6.js","/assets/BrigadirProfile-DcISy3Z6.js","/assets/BrigadirsKpi-CSUhMF6w.js","/assets/Broadcast-DvFKutB1.js","/assets/BroadcastReceivers-BhtzkB_9.js","/assets/BroadcastRecord-DZePl1-a.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-z3bs20d-.js","/assets/CategoryLegendModal-R0Nchphh.js","/assets/CellConcerns-LewehJB6.js","/assets/CellDetails-BLNYhg6D.js","/assets/CellFormModal-D6TPd2Wi.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-BlWJnimH.js","/assets/Cells-Czh6hiZZ.js","/assets/ColumnFilter-BtmhL9lS.js","/assets/ColumnsPicker-BpPcNcdk.js","/assets/CommentsModal-CTRDOlLz.js","/assets/ComparisonTable-Cgx2wVFp.js","/assets/Concerns-DOMff9y4.js","/assets/ConcernsPieces-erC8QNSS.js","/assets/ContainerBolims-Dy2MamN8.js","/assets/ContainerFlow-BbDQ4juD.js","/assets/ContainerTotalsCard-DhU37lfm.js","/assets/Containers-aFiAfrHu.js","/assets/CountStepper-BPoMnZnV.js","/assets/Daily-DgEbL56K.js","/assets/DataSources-D0lOK5Z3.js","/assets/DataTable-PeVOQNH8.js","/assets/DateRangePicker-BAkfgAYu.js","/assets/DayReportView-cFtvr_2W.js","/assets/DayStepper-D7CHlKBu.js","/assets/DayStrip-CBg3gzC7.js","/assets/DbBackup-DV5-Odq5.js","/assets/Defects-njqmnopi.js","/assets/DemoWorld-Oli2p0af.js","/assets/DifferenceBreakdown-BVw5iyCF.js","/assets/DocAudit-CMhv5KhQ.js","/assets/DoneNoteModal-BRsJ9FQj.js","/assets/Downtime-Cnfzkz1G.js","/assets/Education-gOYbz7TR.js","/assets/EducationGuide-BQpO05Gn.js","/assets/EducationLesson-D8osfXHH.js","/assets/EmptyState-DLeKbZQH.js","/assets/Equipment-BsIDO0YO.js","/assets/EquipmentClean-Dtofm0Dv.js","/assets/Exam-B_GBnAAD.js","/assets/ExamAdmin-SmBH5sWD.js","/assets/Factories-AMYe6Ge_.js","/assets/FactorySelect-BrpfW-Aw.js","/assets/Gamification-CD-ljw9B.js","/assets/GroupBadge-BUbDIlFh.js","/assets/HeatmapChart-ClDB8Lki.js","/assets/HourlyContainers-DyTBbgno.js","/assets/HubSettings-BOyu_omt.js","/assets/HubTaskDetail-Xsy6WG-r.js","/assets/HubTasks-C_BbB2Fb.js","/assets/IdleCell-cpH6uuvM.js","/assets/IdleOwners-DLxnOXlG.js","/assets/IdleSolutions-GHKvEHOK.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Dr-vUjFb.js","/assets/Kelish-C61i_TaW.js","/assets/Kitchen-gZO66tKI.js","/assets/KpiBits-CYS4m4Wz.js","/assets/KpiDeltaCard-WVPB84MX.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DO16jO-6.js","/assets/Layout-CtHgFV0K.js","/assets/LeaderAppeal-Bs-tXaMy.js","/assets/LeaderDailyTasks-BKoMlBg9.js","/assets/LeaderDayReport-SK7Vpqq7.js","/assets/LeaderNotCounting-DtYweU5P.js","/assets/LeaderTasksAdmin-CWe7LSsa.js","/assets/LeaderUnitReport-DHMJ9vqk.js","/assets/Leaderboard-B-Ll924o.js","/assets/Leaders-CeNvkMAL.js","/assets/LeadersKpi-D-v5QHy9.js","/assets/Lightbox-CipX1HO1.js","/assets/LiveOverview-p7OI5sQM.js","/assets/Login-uVtqPISW.js","/assets/Logs-DnnBYrXd.js","/assets/LostWorkers-4Yiif-7x.js","/assets/Meter-ZbsBfgM5.js","/assets/NotFound-CInM6f2L.js","/assets/Notifications-Zc3L6Dxv.js","/assets/NotionTasks-VTAb6IAq.js","/assets/NotionTrackerSettings-DM7ysWGH.js","/assets/Ontime-D05mI8vA.js","/assets/OrgChart-BN6G8xBn.js","/assets/Ovens-cn6LRsUt.js","/assets/OvensSettings-BHO1hqHH.js","/assets/Overview-BVWscoeL.js","/assets/OwnerChip-CDxLvQkS.js","/assets/Pagination-tbSdt5eK.js","/assets/People-K7h89mYw.js","/assets/PerenaladkaFactTable-DnmYh-zR.js","/assets/Permissions-2QYnVN9Y.js","/assets/PersonCard-DVsBwtFu.js","/assets/PersonTile-DKpuwFYq.js","/assets/PlanFulfillment-B3N7KjSD.js","/assets/Production-Cu3iQx4X.js","/assets/ProductionUpload-B54CiRQR.js","/assets/Profile-CmHAoaOV.js","/assets/ProfileAvatar-BeB47zd3.js","/assets/ProfilesManagement-qmzD_Xos.js","/assets/ProofCamera-BmRQ9TPM.js","/assets/ProofPhoto-D2es3mB1.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-Dmuft5ga.js","/assets/RawRows-DA-KGEpv.js","/assets/Reports-DDgz6cfL.js","/assets/RequestStateChip-BKBh_mJA.js","/assets/RichTextEditor-BAx0NMoy.js","/assets/SaveState-DKvpLVVr.js","/assets/SdPanelSettings-sjdV9p4D.js","/assets/SearchInput-CAn0Czww.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-28pVZo3y.js","/assets/ShiftDaily-B6rtec3Q.js","/assets/ShiftTimes-DaQhdjQD.js","/assets/SkuDetails-T5DvBGX7.js","/assets/SkuHistory-j7gdSyNi.js","/assets/Skus-zHjCsWnM.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DBYGpbuZ.js","/assets/Staff-Cv1LLoxi.js","/assets/StaffListAtCheck-f4UNSzT1.js","/assets/StatusBadge-BInrxt9q.js","/assets/StatusBandsModal-C354BWAS.js","/assets/TargetGoal-CkDP8jo1.js","/assets/Targets-CIyWFl27.js","/assets/TaskerResults-CgTAJnan.js","/assets/TaskerSettings-DLDKg7cS.js","/assets/Tasks-mvC8myrK.js","/assets/TechAnalytics-Ctjs3_yH.js","/assets/TechArchive-hAVvccmX.js","/assets/TechCells-C4VNbyNz.js","/assets/TechEntry-B_oOZ8Ql.js","/assets/TechJournal-BCuZi8dZ.js","/assets/TechProblems-D69PUF3r.js","/assets/TechReport-DfcEdxQF.js","/assets/TechStandards-BefR6TkH.js","/assets/TgProfile-DuL7OsW6.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-Zemt46WN.js","/assets/TrelloAnalytics-BtSfyMD5.js","/assets/TrelloSettings-gDjbauJT.js","/assets/TrendChart-Czx9xDoo.js","/assets/TripleSpeedometer-CD8sHOdZ.js","/assets/Trudoyomkost-IgEGQINf.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-CGlT6yJx.js","/assets/UsersManagement-bY3VlSjj.js","/assets/VerifixPage-WzoAFFmN.js","/assets/VerifixParity-CrkpPum5.js","/assets/VfxApiMap-TSejEBft.js","/assets/VfxDictionaries-Br4zX8Ne.js","/assets/VfxEmployees-C6azjJvJ.js","/assets/VfxHrMoves-J0vWYeCj.js","/assets/VfxJobs-BKL6bIOz.js","/assets/VfxPhoto-D1FjZfg4.js","/assets/VfxShifts-UyYSEzUC.js","/assets/VfxState-HIcEf-ua.js","/assets/VfxTimebooks-BYPt_QwY.js","/assets/VfxTimesheet-Ca3XamRe.js","/assets/WatchProgress-5XYS7CXa.js","/assets/WebLogin-z1pKBMzW.js","/assets/WorkersAttendance-CNpIeXz5.js","/assets/WorkersComposition-QpLDOlRL.js","/assets/WorkersMovements-CTZ6Qz87.js","/assets/WorkersPage-Drzb7eTF.js","/assets/Zagruzka-BVGagyko.js","/assets/ZagruzkaCell-Cvn7yEWj.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-B5EPL-Gr.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-D18KQBHX.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-B-vO0Zvc.js","/assets/broadcastTree-BTHOPZLW.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BunNuaAU.js","/assets/cellMoveRefusal-Gh4IIxIx.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-pxlNOXv4.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTn701p2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-C6pXyt8U.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-KD2KF2Di.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-96tIpUAZ.css","/assets/index-CP_tyaNk.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-C_oGZv9_.js","/assets/kundalik-kaizen-MY11NREX.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CZisZf-B.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CeW9Zrc1.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BIn32OVK.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DE2wnLMK.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CpHKP6GM.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-CaDSB65o.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Df5PxO51.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s6-B4IBPWGI.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BW7PWXJ0.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DQJc659D.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DuzlMPJs.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CuaLrt3a.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-_GnqQrUZ.js","/assets/useMutation-C9TwnOeP.js","/assets/useOpenParam-CKj_ua0y.js","/assets/useStatusBands-Dyz1lmYO.js","/assets/useUrlScope-BtDTA2ot.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DypQI0v3.js","/assets/uz_cyrl-CMRODsXO.js","/assets/vfx-_rOrZg9c.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-D7Z4KElt.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-ZoJ0Spji.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
