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

const BUILD = "2026-12-10T06:57:47.309Z";
const PRECACHE = ["/","/assets/AdminPage-CnO_geFN.js","/assets/AdminTabs-QJOxzLzu.js","/assets/AiKeys-CO-Adwuk.js","/assets/AnalysisBoard-VYaHR_Km.js","/assets/ApiAccess-RyO2iBrF.js","/assets/AppLauncher-CNH4w4tP.js","/assets/Arc-CduUvgrX.js","/assets/Assessment-D7xJpivA.js","/assets/AssessmentGrade-iy9DjB7H.js","/assets/AssessmentList-BNj1JR0x.js","/assets/Assistant-BX75q05c.js","/assets/AttendanceCleanup-DxOzNlke.js","/assets/AttendanceUpload-BwnvAtdV.js","/assets/AuditTable-B2SNv7wl.js","/assets/Audits-yS9JF5gi.js","/assets/BolimsModal-C_fteBnq.js","/assets/Brak-CnyGd2iX.js","/assets/BrigadirProfile-C971Lgki.js","/assets/BrigadirsKpi-nTHOWxN4.js","/assets/Broadcast-DfIW-Cwf.js","/assets/BroadcastReceivers-CrE5Zlqs.js","/assets/BroadcastRecord-D4svesnI.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-2lOtxA_X.js","/assets/CategoryLegendModal-Ye9EZtJz.js","/assets/CellConcerns-DSWMKPnH.js","/assets/CellDetails-BQW5lbRr.js","/assets/CellFormModal-BZFmQs9f.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DKumTMgO.js","/assets/Cells-m-AIrMpL.js","/assets/ColumnFilter-BZtwjHsW.js","/assets/ColumnsPicker-BsNoNxrH.js","/assets/CommentsModal-LskHQtob.js","/assets/ComparisonTable-CY0uGuBm.js","/assets/Concerns-yL_ykJje.js","/assets/ConcernsPieces-DHFw7YiX.js","/assets/ContainerBolims-Bqtzbcrw.js","/assets/ContainerFlow-CdPvReFR.js","/assets/ContainerTotalsCard-DHbB7ibn.js","/assets/Containers-DquoJTGt.js","/assets/CountStepper-eqqsZFFd.js","/assets/Daily-DhuAEabl.js","/assets/DataSources-CGDHsgHp.js","/assets/DataTable-D9isO912.js","/assets/DateRangePicker-CcNI0Dm4.js","/assets/DayReportView-Cnh-EkNF.js","/assets/DayStepper-CyVR6qHI.js","/assets/DayStrip-CZ6-DbLi.js","/assets/DbBackup-CGifSF2U.js","/assets/Defects-Bi3sD4eC.js","/assets/DemoWorld-CimVOcNv.js","/assets/DifferenceBreakdown-DM6oQqNF.js","/assets/DocAudit-DBVoYaMX.js","/assets/DoneNoteModal-BNe9KE17.js","/assets/Downtime-CVlAHf1v.js","/assets/Education-Drb1McxI.js","/assets/EducationGuide-BTsopCIt.js","/assets/EducationLesson-CkT02Bv5.js","/assets/EmptyState-CTezxnmQ.js","/assets/Equipment-CBYev_63.js","/assets/EquipmentClean-CcF3Z8Lm.js","/assets/Exam-DsVq1_wn.js","/assets/ExamAdmin-C-EwT9bU.js","/assets/Factories-DP5l5TdJ.js","/assets/FactorySelect-Dlb_qvnz.js","/assets/Gamification-BkmrEZsU.js","/assets/GroupBadge-DJAPGksn.js","/assets/HeatmapChart-C-K9cT1d.js","/assets/HourlyContainers-Dpjl4XYO.js","/assets/HubSettings-jnF1qFP3.js","/assets/HubTaskDetail-DySqaFta.js","/assets/HubTasks-BIw7ed5Y.js","/assets/IdleCell-5V4vXA8B.js","/assets/IdleOwners-DvAyzdT-.js","/assets/IdleSolutions-Dfh_wa36.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Bai6z9gW.js","/assets/Kelish-DvXGmcsf.js","/assets/Kitchen-nJvUnf99.js","/assets/KpiBits-66eZmt0H.js","/assets/KpiDeltaCard-BrCJHa_E.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-D3j2lJim.js","/assets/Layout-DttLzf12.js","/assets/LeaderAppeal-D17-Uv1L.js","/assets/LeaderDailyTasks-DTFVuYxE.js","/assets/LeaderDayReport-BciWcEo-.js","/assets/LeaderNotCounting-TLwDs5y5.js","/assets/LeaderTasksAdmin-BLt5_9LV.js","/assets/LeaderUnitReport-CKltvr2y.js","/assets/Leaderboard-DgliB14s.js","/assets/Leaders-CgGRtfs6.js","/assets/LeadersKpi-Dep6cq9d.js","/assets/Lightbox-CLAzL5y5.js","/assets/LiveOverview-cO2qGo9o.js","/assets/Login-yKvHhANH.js","/assets/Logs-TorEVb8a.js","/assets/LostWorkers-C-BDWxc8.js","/assets/Meter-CCNGnFR2.js","/assets/NotFound-C_3EOG-v.js","/assets/Notifications-lWgZhDFx.js","/assets/NotionTasks-2t3vA2aW.js","/assets/NotionTrackerSettings-CERAwEHM.js","/assets/Ontime-Cqf4TUeW.js","/assets/OrgChart-C4XK0zGW.js","/assets/Ovens-CFir66Xj.js","/assets/OvensSettings-DiidCTHb.js","/assets/Overview-DDUa8XZC.js","/assets/OwnerChip-S5TTOLfF.js","/assets/Pagination-DtK4ztmZ.js","/assets/People-DiLsWR9w.js","/assets/PerenaladkaFactTable-CYqbrnMJ.js","/assets/Permissions-C5xtwHeT.js","/assets/PersonCard-Ddk49r7m.js","/assets/PersonTile-DLr5SPNE.js","/assets/PlanFulfillment-Dxgtuk9G.js","/assets/Production-D5pMTMyl.js","/assets/ProductionUpload-DEzItJ9v.js","/assets/Profile-Cs4I62BK.js","/assets/ProfileAvatar-CDCWKXTt.js","/assets/ProfilesManagement-DY68AsPk.js","/assets/ProofCamera-Bi9X7rbV.js","/assets/ProofPhoto-Bsr9Wt_5.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-tVTQAb_E.js","/assets/RawRows-CuVYYN6_.js","/assets/Reports-BOOEo9lw.js","/assets/RequestStateChip-D2Z-wk1M.js","/assets/RichTextEditor-muxmIxhW.js","/assets/SaveState-CkBBNddw.js","/assets/SdPanelSettings-D7pIjosS.js","/assets/SearchInput-BUl6vT7a.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-prK8aFoq.js","/assets/ShiftDaily-dRWcfEQG.js","/assets/ShiftTimes-DGX-4i5u.js","/assets/SkuDetails-HwtuNnDY.js","/assets/SkuHistory-Bqy2j45E.js","/assets/Skus-D4i0M4ep.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CQ-L0RcJ.js","/assets/Staff-B6ZROHA2.js","/assets/StaffListAtCheck-Dm3txFNB.js","/assets/StatusBadge-oxJ3snCZ.js","/assets/StatusBandsModal-Bd3QwY-Z.js","/assets/TargetGoal-cWN3sZmj.js","/assets/Targets-BxZSglFz.js","/assets/TaskerResults-D6eepRFj.js","/assets/TaskerSettings-7cgxmgFN.js","/assets/Tasks-zkz9XP_m.js","/assets/TechAnalytics-DGAPziMQ.js","/assets/TechArchive-nlJrqyJ0.js","/assets/TechCells-idWeO3R0.js","/assets/TechEntry-BaYwr-Qt.js","/assets/TechJournal-m0ZDTJWE.js","/assets/TechProblems-91uhL0uw.js","/assets/TechReport-DvQKBVyY.js","/assets/TechStandards-B__EGjBL.js","/assets/TgProfile-NgDckFtD.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-QQAzpny9.js","/assets/TrelloAnalytics-BEfj0TFW.js","/assets/TrelloSettings-BE90NFZm.js","/assets/TrendChart-BFA9ltTT.js","/assets/TripleSpeedometer-BFBbOg1U.js","/assets/Trudoyomkost-sI5Ws-i0.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-BN-faAIU.js","/assets/UsersManagement-Dc9eFmpQ.js","/assets/VerifixPage-BavdnAh4.js","/assets/VerifixParity-VGGdhuYJ.js","/assets/VfxApiMap-BcLczzkG.js","/assets/VfxDictionaries-DDNyMOXw.js","/assets/VfxEmployees-Ch_jd1lZ.js","/assets/VfxHrMoves-B5RuOQXp.js","/assets/VfxJobs-7c3HedXr.js","/assets/VfxPhoto-Bqh1wnCl.js","/assets/VfxShifts-BRBPw7_x.js","/assets/VfxState-botTwnkY.js","/assets/VfxTimebooks-gWRkDbj4.js","/assets/VfxTimesheet-CH-Yw0eJ.js","/assets/WatchProgress-B78VL6hk.js","/assets/WebLogin-CAjmLDhA.js","/assets/WorkersAttendance-BkIju_-D.js","/assets/WorkersComposition-aDPHgIxw.js","/assets/WorkersMovements-Dvw7Qsb6.js","/assets/WorkersPage-B-yiQ0fU.js","/assets/Zagruzka-rq3zmpAH.js","/assets/ZagruzkaCell-BoFSfCVk.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-Bij8R0cb.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-3Vtvubjg.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-YEn8HE72.js","/assets/broadcastTree-C8GI0MzF.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-D9yTCCFa.js","/assets/cellMoveRefusal-DExNEPuX.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-3sf5bHrN.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTn701p2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-B5i0yM9o.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-rjIuH450.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CFpexwKB.js","/assets/index-CsYT5KVS.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-oPmQnAcn.js","/assets/kundalik-kaizen-MY11NREX.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D-W8XAm4.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-Eg-oPmQd.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DERoziL9.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-APPCHIwM.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-EBGft5E_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Df5PxO51.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-C8I_JHnp.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-COTzudAn.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DuzlMPJs.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DzByjoqW.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BSbydlsP.js","/assets/useMutation-CPd960_0.js","/assets/useOpenParam-CB94xJkk.js","/assets/useStatusBands-5fpS1-pV.js","/assets/useUrlScope-BjzyylQs.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DypQI0v3.js","/assets/uz_cyrl-CMRODsXO.js","/assets/vfx-B2A177Oo.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Ct7IAq0w.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-ZoJ0Spji.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
