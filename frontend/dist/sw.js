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

const BUILD = "2026-12-16T07:10:01.262Z";
const PRECACHE = ["/","/assets/AdminPage-ByRrITnF.js","/assets/AdminTabs-DEh58kkC.js","/assets/AiKeys-TWIQhdID.js","/assets/AnalysisBoard-C-AmKLni.js","/assets/ApiAccess-NKeq-76z.js","/assets/AppLauncher-Bkr4Ynq6.js","/assets/Arc-BfNq7kWg.js","/assets/Assessment-B4rjGNpT.js","/assets/AssessmentGrade-Ahmd8Bjm.js","/assets/AssessmentList-HLSP98YY.js","/assets/Assistant-B5nJRt5Y.js","/assets/AttendanceCleanup-BmCddHlD.js","/assets/AttendanceUpload-Bdfn8h9R.js","/assets/AuditTable-DLHSqUTk.js","/assets/Audits-By-GxHFF.js","/assets/BolimsModal-DCubdzke.js","/assets/Brak-D2qoZ8tQ.js","/assets/BrigadirProfile-TO3_CIO-.js","/assets/BrigadirsKpi-DZQNRL3l.js","/assets/Broadcast-BKmtPpAE.js","/assets/BroadcastReceivers-CutkcuWZ.js","/assets/BroadcastRecord-C0Bsh0dE.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-D09tey5J.js","/assets/CategoryLegendModal-BTq-yWW4.js","/assets/CellConcerns-B1BaN63l.js","/assets/CellDetails-DxN4prMX.js","/assets/CellFormModal-DOle9zvI.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DISxeXmK.js","/assets/Cells-DHcUSrIe.js","/assets/ColumnFilter-BcQ2jlTg.js","/assets/ColumnsPicker-CY7HLu00.js","/assets/CommentsModal-CuKsTWS4.js","/assets/ComparisonTable-B_VAOJFn.js","/assets/Concerns-CAfJzK4J.js","/assets/ConcernsPieces-BlfT_tZe.js","/assets/ContainerBolims-78rk9hOG.js","/assets/ContainerFlow-2il_rD92.js","/assets/ContainerTotalsCard-GQ2TqZSr.js","/assets/Containers-DsoRrByN.js","/assets/CountStepper-BvyGDa5x.js","/assets/Daily-BP-N0CtH.js","/assets/DataSources-CQPiJQdx.js","/assets/DataTable-BuukyLos.js","/assets/DateRangePicker-BWELuJvD.js","/assets/DayReportView-CENgZvhI.js","/assets/DayStepper-BqOdPfmg.js","/assets/DayStrip-Cvun-7Et.js","/assets/DbBackup-BdceoFms.js","/assets/Defects-CUqSWAAD.js","/assets/DemoWorld-BBmvdTgE.js","/assets/DifferenceBreakdown-BhvFYHH9.js","/assets/DocAudit-1vrzdu5v.js","/assets/DoneNoteModal-CidzclQi.js","/assets/Downtime-_JV13dJc.js","/assets/Education-Dr2_6OB5.js","/assets/EducationGuide-C_tw5tij.js","/assets/EducationLesson-jUrQijdZ.js","/assets/EmptyState-3VFP7g11.js","/assets/Equipment-BLXJ4LTV.js","/assets/EquipmentClean-D0F6NVOM.js","/assets/Exam-BSUtXs3S.js","/assets/ExamAdmin-WflcIwTx.js","/assets/Factories-DxUt-Ss5.js","/assets/FactorySelect-DiU4cjxw.js","/assets/Gamification-C-PlfY0G.js","/assets/GroupBadge-D4JBaECr.js","/assets/HeatmapChart-ByQVtaQ1.js","/assets/HourlyContainers-BDwCWR0T.js","/assets/HubSettings-0fyIrt0w.js","/assets/HubTaskDetail-C0S7ROFI.js","/assets/HubTasks-BSmtSLWI.js","/assets/IdleCell-AHJEAjJy.js","/assets/IdleOwners-vIDYKNHL.js","/assets/IdleSolutions-DmK42ryo.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-DYS4VLWJ.js","/assets/Kelish-Bov4H6Et.js","/assets/Kitchen-Y3RRAAKu.js","/assets/KpiBits-c9jNGoCr.js","/assets/KpiDeltaCard-DFuE2m9E.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CEQgjpZQ.js","/assets/Layout-1Ri08Fys.js","/assets/LeaderAppeal-BYhSV-wB.js","/assets/LeaderDailyTasks-CLLacQP7.js","/assets/LeaderDayReport-Da1ZaxYE.js","/assets/LeaderNotCounting-xr_UALoN.js","/assets/LeaderTasksAdmin-CF1jBC_V.js","/assets/LeaderUnitReport-CTkz8Bc9.js","/assets/Leaderboard-B1aduW1k.js","/assets/Leaders-CAe2H52Q.js","/assets/LeadersKpi-BKh7lqDF.js","/assets/Lightbox-rcRDB9ji.js","/assets/LiveOverview-DtLzsOt8.js","/assets/Login-Dt3-TMwE.js","/assets/Logs-I-ANUapR.js","/assets/LostWorkers-7J_APj8B.js","/assets/Meter-DssgZm-T.js","/assets/NotFound-DjkinWN-.js","/assets/Notifications-BCDa1g3j.js","/assets/NotionTasks-BgJXUTvr.js","/assets/NotionTrackerSettings-CqJ9LB_4.js","/assets/Ontime-VE260HuN.js","/assets/OrgChart-DZhIbvjo.js","/assets/Ovens-Dc-_P2-T.js","/assets/OvensSettings-Bb-bBd3L.js","/assets/Overview-BEVh-7c5.js","/assets/OwnerChip-DIOTy1qM.js","/assets/Pagination-BNj2WwXF.js","/assets/People-Vpfc4cwu.js","/assets/PerenaladkaFactTable--LPvLBQw.js","/assets/Permissions-DfLnhBQf.js","/assets/PersonCard-BkGNgJAW.js","/assets/PersonTile-CK49GObH.js","/assets/PlanFulfillment-z6ErVrGl.js","/assets/Production-CYVA2WzY.js","/assets/ProductionUpload-BZfTQpni.js","/assets/Profile-CxD82nFc.js","/assets/ProfileAvatar-BdH4lGXX.js","/assets/ProfilesManagement-Dsocdn10.js","/assets/ProofCamera-jGQDIGCI.js","/assets/ProofPhoto-aA-vQVkO.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-271lc5XR.js","/assets/RawRows-BvJadf2_.js","/assets/Reports-BgHzOdj7.js","/assets/RequestStateChip-DvQ3vp2T.js","/assets/RichTextEditor-BIgYKbJI.js","/assets/RoundTimes-B7Rm4oOi.js","/assets/SaveState-BIKHYd_U.js","/assets/SdPanelSettings-0UWeTYzL.js","/assets/SearchInput-lqisJH7D.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-47oh2YK3.js","/assets/ShiftDaily-Dizg0vMF.js","/assets/ShiftTimes-BKsuwlJ-.js","/assets/SkuDetails-Cduj1b1m.js","/assets/SkuHistory-C65s1_mv.js","/assets/Skus-BCmtNUKI.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CVHiuzsg.js","/assets/Staff-DVetD1g4.js","/assets/StaffListAtCheck-CWUSwvME.js","/assets/StatusBadge-Bjnb6MjO.js","/assets/StatusBandsModal-CpnzbMHr.js","/assets/TargetGoal-CvlMWZxV.js","/assets/Targets-BLoxBdEa.js","/assets/TaskerResults-DlmptqaA.js","/assets/TaskerSettings-C20spodI.js","/assets/Tasks-DrXwKnTf.js","/assets/TechAnalytics-CD5UkLj3.js","/assets/TechArchive-B_jaypTT.js","/assets/TechCells-Bc7hICuD.js","/assets/TechEntry-BBWbcRb6.js","/assets/TechJournal-BneHGZwG.js","/assets/TechProblems-WJWdue0Y.js","/assets/TechReport-BaXiKn36.js","/assets/TechRooms-viqmb_Yt.js","/assets/TechStandards-4Ld8Nhj4.js","/assets/TgProfile-Bt-R4e3O.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-CvMr7nrN.js","/assets/TrelloAnalytics-ChwdtQwt.js","/assets/TrelloSettings-y7NYTaFR.js","/assets/TrendChart-W_Q7VwN3.js","/assets/TripleSpeedometer-C4nK1huc.js","/assets/Trudoyomkost-jI58Zs4F.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-Bt0lo70y.js","/assets/UsersManagement-epz9QQXV.js","/assets/VerifixPage-DjzxeUoy.js","/assets/VerifixParity-C_zdi6QX.js","/assets/VfxApiMap-BZw0zT3R.js","/assets/VfxDictionaries-Ca24cCgN.js","/assets/VfxEmployees-Dxe7S09U.js","/assets/VfxHrMoves-Cv7Y5_aE.js","/assets/VfxJobs-BlMtkW5u.js","/assets/VfxPhoto-xjojNBLL.js","/assets/VfxShifts-B9bWnQ_E.js","/assets/VfxState-BCMfW6Qh.js","/assets/VfxTimebooks-CUJFeMGY.js","/assets/VfxTimesheet-BKovdFN6.js","/assets/WatchProgress-CLu4LsXY.js","/assets/WebLogin-CrypyDVM.js","/assets/WeightsEditor-DCv-UwbA.js","/assets/WorkersAttendance-CKqLs4rk.js","/assets/WorkersComposition-BZZFzGGo.js","/assets/WorkersMovements-CY0_t6wp.js","/assets/WorkersPage-CZB9HHp4.js","/assets/Zagruzka-BNnT_A7D.js","/assets/ZagruzkaCell-Cx9Ztppv.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-Cp2x6n5c.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CSYYD9xV.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Cuct1YbR.js","/assets/broadcastTree-Ct1swlx5.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-ajTw1Sw0.js","/assets/cellMoveRefusal-DhiPYB0W.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CP3QcLb0.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BqJOB3w1.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Clwh8UTk.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-BsKsoK4h.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-Bbzntcu7.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-ghJWBpfi.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CDMLxQ1d.js","/assets/hubTasksShared-CByFiaU_.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CRdacWIK.css","/assets/index-D85z8K15.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-Bx0CtilS.js","/assets/kundalik-kaizen-BQTA0bCg.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-9Ltkeh3j.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-6QJn3gtA.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-C6vfU3tL.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BcvJrHEb.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-BdLClKdn.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CCt3ZchJ.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-DBNtd3Ah.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BoEm62DA.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-C8dC0mAm.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CiJ04Rwi.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Cd4WWhgX.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D9jfVFLP.js","/assets/useMutation-wP8ZgjtW.js","/assets/useOpenParam-TfJbQ9S-.js","/assets/useStatusBands-Uun-TFTi.js","/assets/useUrlScope-Ia1aOwo5.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-C-CDMH16.js","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CmCMZ68k.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-BfxIm9kf.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-Dx0x89ns.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CK1O3vqg.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-Dika9GZp.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-BS7IQAJz.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CkGBYgub.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-BCEBjN0W.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
