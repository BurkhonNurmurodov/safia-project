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

const BUILD = "2026-12-10T06:40:22.278Z";
const PRECACHE = ["/","/assets/AdminPage-cfIUHvfN.js","/assets/AdminTabs-CKZ_vnmf.js","/assets/AiKeys-D81xmtd1.js","/assets/AnalysisBoard-CXO0Td_f.js","/assets/ApiAccess-B-JBLrEg.js","/assets/AppLauncher-Dc4E_IXK.js","/assets/Arc-MW__mpW3.js","/assets/Assessment-BNKmwGOh.js","/assets/AssessmentGrade-DgiM6_tf.js","/assets/AssessmentList-Bx6rDmY2.js","/assets/Assistant-DWtfHAFZ.js","/assets/AttendanceCleanup-BV3iMqtR.js","/assets/AttendanceUpload-Dqm85wnt.js","/assets/AuditTable-B0XxPVDM.js","/assets/Audits-B9isX8Ij.js","/assets/BolimsModal-CSv1NVAY.js","/assets/Brak-CE-du3WB.js","/assets/BrigadirProfile-B3ar5R5R.js","/assets/BrigadirsKpi-CePM_jdR.js","/assets/Broadcast-DB2QfvJu.js","/assets/BroadcastReceivers-BIQlK-cN.js","/assets/BroadcastRecord-DCAy0uRQ.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-wZKmilC2.js","/assets/CategoryLegendModal-BScNRbdt.js","/assets/CellConcerns-C0Z5s2b_.js","/assets/CellDetails-CGL3tw4L.js","/assets/CellFormModal-CihQ0ySD.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-BXuBKXW2.js","/assets/Cells-CBQ_ZpZW.js","/assets/ColumnFilter-EDPgEsDT.js","/assets/ColumnsPicker-BUSyGITi.js","/assets/CommentsModal-DYCELs1p.js","/assets/ComparisonTable-CL-agguL.js","/assets/Concerns-FyuBdI1K.js","/assets/ConcernsPieces-LYOQ8YGy.js","/assets/ContainerBolims-HH2kfHW9.js","/assets/ContainerFlow-Cg_js9hZ.js","/assets/ContainerTotalsCard-v9WyBIfx.js","/assets/Containers-CUxS0yu-.js","/assets/CountStepper-T3mx8D4J.js","/assets/Daily-B2RBfTZU.js","/assets/DataSources-q2ovd5aT.js","/assets/DataTable-0XKWJdHE.js","/assets/DateRangePicker-VGs8DD1i.js","/assets/DayReportView-Dl5sjXEu.js","/assets/DayStepper-Bi18l5yv.js","/assets/DayStrip-CZfLOgTf.js","/assets/DbBackup-CWNlkBLd.js","/assets/Defects-CWp7UOFO.js","/assets/DemoWorld-DBWu20vT.js","/assets/DifferenceBreakdown-BauubLHQ.js","/assets/DocAudit-IO-GMPk2.js","/assets/DoneNoteModal-ByTKc1ry.js","/assets/Downtime-D7komaQI.js","/assets/Education-CHZCLXQB.js","/assets/EducationGuide-Dt72ceaS.js","/assets/EducationLesson-BK1aLc86.js","/assets/EmptyState-DND9p3kn.js","/assets/Equipment-O_ZMVCDi.js","/assets/EquipmentClean-VZO73nR0.js","/assets/Exam-CYea7chw.js","/assets/ExamAdmin-D8l20FlE.js","/assets/Factories-0CmjLGxD.js","/assets/FactorySelect-BfJXz1St.js","/assets/Gamification-DCSCAtcJ.js","/assets/GroupBadge-BBQwi1-q.js","/assets/HeatmapChart-CxyVPwh_.js","/assets/HourlyContainers-BFwWKw6E.js","/assets/HubSettings-CfYOD4AD.js","/assets/HubTaskDetail-BlOFIYgr.js","/assets/HubTasks-Cg7SJUCY.js","/assets/IdleCell-MRxHl35g.js","/assets/IdleOwners-Dd6Staj8.js","/assets/IdleSolutions-CgKvlA7s.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-8u5QKjZE.js","/assets/Kelish-BqcwPeEz.js","/assets/Kitchen-CMQYXgoi.js","/assets/KpiBits-CQeQMypl.js","/assets/KpiDeltaCard-B_4z5EHB.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-Cm4unBGX.js","/assets/Layout-D8kLtQL6.js","/assets/LeaderAppeal-Cg8P3XAm.js","/assets/LeaderDailyTasks-C7d2Rhex.js","/assets/LeaderDayReport-DToFFwSN.js","/assets/LeaderNotCounting-xT37UEAz.js","/assets/LeaderTasksAdmin-DbahzR4Y.js","/assets/LeaderUnitReport-B7qq9ikq.js","/assets/Leaderboard-63DtXOtX.js","/assets/Leaders-DgB_lOrI.js","/assets/LeadersKpi-lMpTvK0y.js","/assets/Lightbox-5R8Y_VHy.js","/assets/LiveOverview-DaNI_oPm.js","/assets/Login-BMluEYGn.js","/assets/Logs-HS-PSkZA.js","/assets/LostWorkers-CNii2V6b.js","/assets/Meter-DLKoUEOP.js","/assets/NotFound-xggypHiY.js","/assets/Notifications-BZ10QIHh.js","/assets/NotionTasks-DcNBpeJ3.js","/assets/NotionTrackerSettings-DdF3BQ9j.js","/assets/Ontime-XV8Aet6u.js","/assets/OrgChart-B-OJDgOX.js","/assets/Ovens-D0lVEABe.js","/assets/OvensSettings-n7oGZfK7.js","/assets/Overview-cbO6dTr9.js","/assets/OwnerChip-BOin253M.js","/assets/Pagination-DeuPhhXq.js","/assets/People-BMIK3fXp.js","/assets/PerenaladkaFactTable-B3nMNUvj.js","/assets/Permissions-B_v2rZ-5.js","/assets/PersonCard-BS_3TEnz.js","/assets/PersonTile-lGbp5buc.js","/assets/PlanFulfillment-VRbk_HYs.js","/assets/Production-D07kLzX_.js","/assets/ProductionUpload-D8-Wta7I.js","/assets/Profile-B1jD403Y.js","/assets/ProfileAvatar-D0TxgeQT.js","/assets/ProfilesManagement-BosPKaWT.js","/assets/ProofCamera-Bbw1687r.js","/assets/ProofPhoto-BZ6ESZ7e.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-CQVkl2vk.js","/assets/RawRows-pnzKqlB1.js","/assets/Reports-DDQaaprj.js","/assets/RequestStateChip-BhbZNNza.js","/assets/RichTextEditor-DiMPeKdu.js","/assets/SaveState-Bb6OZWM8.js","/assets/SdPanelSettings-klAbu31e.js","/assets/SearchInput-C-rPRsrZ.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-CsurUkDC.js","/assets/ShiftDaily-De-XSqUb.js","/assets/ShiftTimes-CkTOKJhq.js","/assets/SkuDetails-BcoZYKfM.js","/assets/SkuHistory-BPc1Svwz.js","/assets/Skus-CTTTz40v.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BYsudXbw.js","/assets/Staff-CTXaBbxs.js","/assets/StaffListAtCheck-CIy-vhBF.js","/assets/StatusBadge-B3ReF0Cc.js","/assets/StatusBandsModal-VHqzeNV_.js","/assets/TargetGoal-4AqKhYyX.js","/assets/Targets-BXNocdHu.js","/assets/TaskerResults-DbtnCHzE.js","/assets/TaskerSettings-BlLSnVZf.js","/assets/Tasks-CzfqrtWj.js","/assets/TechAnalytics-AVeQKCix.js","/assets/TechArchive-B0h8GZqf.js","/assets/TechCells-C6wvA_Tu.js","/assets/TechEntry-SAbKc_QK.js","/assets/TechJournal-a8KHEDxd.js","/assets/TechProblems-C030NQGE.js","/assets/TechReport-BQUv48s5.js","/assets/TechStandards-CjJr9eBB.js","/assets/TgProfile-BLxxftJN.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-DZkSDj17.js","/assets/TrelloAnalytics-ZImZzHAR.js","/assets/TrelloSettings-DCpyAO9P.js","/assets/TrendChart-DNeX03nX.js","/assets/TripleSpeedometer-BtsA6c6K.js","/assets/Trudoyomkost-BlCGYrJp.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-B5MoWvzy.js","/assets/UsersManagement-mxoy35yB.js","/assets/VerifixPage-DsLr8r66.js","/assets/VerifixParity-sy-f-q03.js","/assets/VfxApiMap-DKK3ypVT.js","/assets/VfxDictionaries-DbR-D6ZO.js","/assets/VfxEmployees-D5gQ6dI3.js","/assets/VfxHrMoves-DqQvysr8.js","/assets/VfxJobs-wF7bjOl6.js","/assets/VfxPhoto-DzJ41WW4.js","/assets/VfxShifts-DYREmzEi.js","/assets/VfxState-CH9MJgmf.js","/assets/VfxTimebooks-DmpmSMVr.js","/assets/VfxTimesheet-_Jhf24qX.js","/assets/WatchProgress-D5tMXgUL.js","/assets/WebLogin-DYTURfu8.js","/assets/WorkersAttendance-wft-FM0l.js","/assets/WorkersComposition-Bofy_cfW.js","/assets/WorkersMovements-C-dDg6UV.js","/assets/WorkersPage-rzCFRWPf.js","/assets/Zagruzka-dAVqa8-W.js","/assets/ZagruzkaCell-CtN6U1RC.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-CswZP546.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BXp32D0W.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-dAzbnbCe.js","/assets/broadcastTree-B_0FuklM.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-NUUBj7xA.js","/assets/cellMoveRefusal-SqgXfyof.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Dpruaupv.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTn701p2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-mvBBZ-Og.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-DtZLJD3u.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C_bSoEzM.js","/assets/index-CyYPsPQt.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-7IgtlzQR.js","/assets/kundalik-kaizen-B4lmtRa3.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DLHE9q1S.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-Cs4w3Tz6.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CRZgpy9K.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DDHo_s9s.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-DmrxbibX.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Df5PxO51.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-Dh4WN447.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-3ff-1w85.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CUxVWBEv.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DuzlMPJs.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Cuqm0zlv.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-o1TY4gNM.js","/assets/useMutation-BMR6a-E0.js","/assets/useOpenParam-OdcK6wn3.js","/assets/useStatusBands-CLwCm2lP.js","/assets/useUrlScope-AbjEUCwu.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DypQI0v3.js","/assets/uz_cyrl-CMRODsXO.js","/assets/vfx-BCGnXq01.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CF-Iv5uO.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-BzEVF5dp.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
