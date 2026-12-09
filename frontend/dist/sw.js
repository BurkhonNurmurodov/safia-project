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

const BUILD = "2026-12-09T18:26:05.786Z";
const PRECACHE = ["/","/assets/AdminPage-CbLGfP9P.js","/assets/AdminTabs-9elivBMe.js","/assets/AiKeys-XSDM6NGF.js","/assets/AnalysisBoard-DtwmLKj4.js","/assets/ApiAccess-Dp5ny6Pq.js","/assets/AppLauncher-CF01YDA6.js","/assets/Arc-D_pZP8aA.js","/assets/Assessment-BuFzlbUH.js","/assets/AssessmentGrade-0hsYHFWV.js","/assets/AssessmentList-mtt2BhbP.js","/assets/Assistant-CaBxhqc-.js","/assets/AttendanceCleanup-CDutyIIe.js","/assets/AttendanceUpload-BnFucvpZ.js","/assets/AuditTable-BBYKx36o.js","/assets/Audits-Bw1OG3fo.js","/assets/BolimsModal-4tPcW90i.js","/assets/Brak-wdUTzXsc.js","/assets/BrigadirProfile-BsIAy8TD.js","/assets/BrigadirsKpi-DJ8eAyAV.js","/assets/Broadcast-C6LpYCZW.js","/assets/BroadcastReceivers-Dzt4MfSY.js","/assets/BroadcastRecord-CGsfS_Sn.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-BlmNVB0v.js","/assets/CategoryLegendModal-CXon-4D1.js","/assets/CellConcerns-C8iPslrY.js","/assets/CellDetails-LSW8X84d.js","/assets/CellFormModal-BqqR5o08.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-CqLonyCQ.js","/assets/Cells-B_6l-1xg.js","/assets/ColumnFilter-B4QyY7a0.js","/assets/ColumnsPicker-CqobYeDp.js","/assets/CommentsModal-BbfPpysd.js","/assets/ComparisonTable-BzM-y_k8.js","/assets/Concerns-DR-Xm3_I.js","/assets/ConcernsPieces-B9lGp2pS.js","/assets/ContainerBolims-DCePJYBe.js","/assets/ContainerFlow-8FSkwKmG.js","/assets/ContainerTotalsCard-CoXWCcxL.js","/assets/Containers-DrcgzTng.js","/assets/CountStepper-BQfEX5is.js","/assets/Daily-DqIA8sMb.js","/assets/DataSources-DLkAdrB_.js","/assets/DataTable-DTFezFZs.js","/assets/DateRangePicker-DyEJXS2j.js","/assets/DayReportView-DYZU6SX-.js","/assets/DayStepper-DGOoFWdf.js","/assets/DayStrip-oQ5Nhbiw.js","/assets/DbBackup-VU9Pwvqa.js","/assets/Defects-Dq6tGq8Q.js","/assets/DemoWorld-D5n47Bnm.js","/assets/DifferenceBreakdown-CSSgvZfx.js","/assets/DocAudit-5jWMDN6e.js","/assets/DoneNoteModal-wrdM0zQf.js","/assets/Downtime-CJlJisdD.js","/assets/Education-QWhQvXA3.js","/assets/EducationGuide-Uzf2tznb.js","/assets/EducationLesson-Dfjdt_q9.js","/assets/EmptyState-Dsnc3gCc.js","/assets/Equipment-yutgmbf-.js","/assets/EquipmentClean-BvpntE3J.js","/assets/Exam-B20H6YhX.js","/assets/ExamAdmin-B53q5kwR.js","/assets/Factories-BwfaIhi2.js","/assets/FactorySelect-BYQcmkk6.js","/assets/Gamification-CQPCpACp.js","/assets/GroupBadge-XDAJnbGx.js","/assets/HeatmapChart-BnE2DKEF.js","/assets/HourlyContainers-CNfdmjKZ.js","/assets/HubSettings-BPiIWaxl.js","/assets/HubTaskDetail-DuXCJ0f1.js","/assets/HubTasks-CWeaO5b8.js","/assets/IdleCell-B6FwfyAu.js","/assets/IdleOwners-DN1nZDTw.js","/assets/IdleSolutions-B4eP4GPv.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-E0gYXkpf.js","/assets/Kelish-BNeZwl_l.js","/assets/Kitchen-DHP5-zWT.js","/assets/KpiBits-C_CqYwV9.js","/assets/KpiDeltaCard-Bx2j-5II.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CknXmr4P.js","/assets/Layout-C3_4l_3J.js","/assets/LeaderAppeal-BaEiq80M.js","/assets/LeaderDailyTasks-B9-a9JKq.js","/assets/LeaderDayReport-CRKsSZ_s.js","/assets/LeaderNotCounting-DV7_-w7O.js","/assets/LeaderTasksAdmin-DLNwjSCg.js","/assets/LeaderUnitReport-Dgm14aR9.js","/assets/Leaderboard-D1xpnFxr.js","/assets/Leaders-dIihCO-g.js","/assets/LeadersKpi-D0gU_mMc.js","/assets/Lightbox-Bae30BdC.js","/assets/LiveOverview-UcsDFJap.js","/assets/Login-CvNEZbf5.js","/assets/Logs-jgj5Yi_c.js","/assets/LostWorkers-DFRCb0ht.js","/assets/Meter-BYNw78k5.js","/assets/NotFound-DJCouKSQ.js","/assets/Notifications-DK_pGYRE.js","/assets/NotionTasks-qecxaCJC.js","/assets/NotionTrackerSettings-D2oiaqnQ.js","/assets/Ontime-Dhb7Kx8H.js","/assets/OrgChart-94AHchS8.js","/assets/Ovens-B7dVaQlD.js","/assets/OvensSettings-Cp9cEt_Q.js","/assets/Overview-BxOHSnJL.js","/assets/OwnerChip-PsOKsZVC.js","/assets/Pagination-BbJIl5gQ.js","/assets/People-31KadXpC.js","/assets/PerenaladkaFactTable-BPILgS-m.js","/assets/Permissions-Ch2Yf1Rh.js","/assets/PersonCard-CXmKvMyT.js","/assets/PersonTile-3WjTAWd-.js","/assets/PlanFulfillment-BzOJ13a0.js","/assets/Production-BSFHpZHd.js","/assets/ProductionUpload-BG1tBeR3.js","/assets/Profile-B4HUlggg.js","/assets/ProfileAvatar-Dytvg7BA.js","/assets/ProfilesManagement-C7I39e7c.js","/assets/ProofCamera-BWnyp2s1.js","/assets/ProofPhoto-CyzNB_er.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-CGnR9z_z.js","/assets/RawRows-DqokF81B.js","/assets/Reports-LnW43Myw.js","/assets/RequestStateChip-C66PL3fb.js","/assets/RichTextEditor-Bwy1ocxD.js","/assets/SaveState-k8ipZOba.js","/assets/SdPanelSettings-CHWRiCpu.js","/assets/SearchInput-Dhf2zEJ4.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-y6i4314I.js","/assets/ShiftDaily-Cy4qIgdL.js","/assets/ShiftTimes-UtTj6DiL.js","/assets/SkuDetails-DvdYKEcD.js","/assets/SkuHistory-BpZyr0R0.js","/assets/Skus-Bzw6Yoj4.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-D-HNqBEl.js","/assets/Staff-BaOWj115.js","/assets/StaffListAtCheck-f02wPjL9.js","/assets/StatusBadge-Db9BHgBe.js","/assets/StatusBandsModal-BccD7Os7.js","/assets/TargetGoal-D61YsyCo.js","/assets/Targets-BYIjF2rw.js","/assets/TaskerResults-DrDj_l9k.js","/assets/TaskerSettings-FbKMpnwa.js","/assets/Tasks-YNmykESN.js","/assets/TechAnalytics-BIwTzbYP.js","/assets/TechArchive-Cyrtacxm.js","/assets/TechCells-UKrF2eXO.js","/assets/TechEntry-DYXYeweL.js","/assets/TechJournal-DLNc6Y1p.js","/assets/TechProblems-CIt27A2N.js","/assets/TechReport-BnJKmbgc.js","/assets/TechStandards-c0eLxt9e.js","/assets/TgProfile-CjE0NPgG.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-D2tW7u-l.js","/assets/TrelloAnalytics-7LHisA5C.js","/assets/TrelloSettings-Be2eJoFd.js","/assets/TrendChart-xTlXawvW.js","/assets/TripleSpeedometer-DAt4AhPI.js","/assets/Trudoyomkost-B6kBGAjv.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-DNJPqTFY.js","/assets/UsersManagement-B7neEzlZ.js","/assets/VerifixPage-DfgwUL0B.js","/assets/VerifixParity-Dysx-yj-.js","/assets/VfxApiMap-BtYhmfgM.js","/assets/VfxDictionaries-D7STj8cm.js","/assets/VfxEmployees-bEzlDT6l.js","/assets/VfxHrMoves-10xCazl4.js","/assets/VfxJobs-CTUjzZsp.js","/assets/VfxPhoto-Kl3Vlwto.js","/assets/VfxShifts-BM_EDBxU.js","/assets/VfxState-DPG-4P3w.js","/assets/VfxTimebooks-BdZHJRwD.js","/assets/VfxTimesheet-Cfd4hMz3.js","/assets/WatchProgress-D3XiZC3d.js","/assets/WebLogin-BGjjHvFg.js","/assets/WorkersAttendance-B9irrnl5.js","/assets/WorkersComposition-CJUafe0j.js","/assets/WorkersMovements-TLu51j-Z.js","/assets/WorkersPage-CXD7ePXw.js","/assets/Zagruzka-jDYByMaZ.js","/assets/ZagruzkaCell-CdK1NH4o.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-dSKnSTO9.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CQt497il.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Wmda62fx.js","/assets/broadcastTree-CfoBiNUh.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DXexRPuJ.js","/assets/cellMoveRefusal-C8SF1IC4.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-BLAzhsS5.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTn701p2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-gQOgbq1i.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-CRKZYXZw.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BoE58Yl2.js","/assets/index-Bt6ivmA6.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CmwI1OGs.js","/assets/kundalik-kaizen-MY11NREX.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CJnAzFiV.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CW5fyjF6.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-BIn32OVK.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BdTWbdyl.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Cnr_jhmx.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-CaFrWTP0.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Df5PxO51.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s6-B4IBPWGI.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-UWUcOzlO.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-ZIcqS79E.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DuzlMPJs.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-dFmAANKp.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-ubWPmaGg.js","/assets/useMutation-DyrGdEDS.js","/assets/useOpenParam-Ck6d1Rzx.js","/assets/useStatusBands-K_JamAFz.js","/assets/useUrlScope-CVttsKZF.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DypQI0v3.js","/assets/uz_cyrl-CMRODsXO.js","/assets/vfx-D-PEF1cP.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DORCN3Em.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-ZoJ0Spji.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
