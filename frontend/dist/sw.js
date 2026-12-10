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

const BUILD = "2026-12-10T06:42:05.652Z";
const PRECACHE = ["/","/assets/AdminPage-D1iy9JRR.js","/assets/AdminTabs-BNDy5OWE.js","/assets/AiKeys-CebEsSLe.js","/assets/AnalysisBoard-Ck3IFlO2.js","/assets/ApiAccess-D9oVdmZM.js","/assets/AppLauncher-Dzc2T5yL.js","/assets/Arc-B_5OJDg5.js","/assets/Assessment-DMeJRU6O.js","/assets/AssessmentGrade-B-FLHhG-.js","/assets/AssessmentList-CSu1ELWD.js","/assets/Assistant-BA2FMIl5.js","/assets/AttendanceCleanup-uF5TF0R2.js","/assets/AttendanceUpload-CXF1DzN3.js","/assets/AuditTable-CChJs6SK.js","/assets/Audits-hSsVw3FL.js","/assets/BolimsModal-Di5oVeYu.js","/assets/Brak-3oBJMOQd.js","/assets/BrigadirProfile-DHmHbhs9.js","/assets/BrigadirsKpi-DeDVK_zj.js","/assets/Broadcast-C_rzwuel.js","/assets/BroadcastReceivers-BQNpIOI5.js","/assets/BroadcastRecord-CjSKyQe-.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-BovdUxaP.js","/assets/CategoryLegendModal-B4zcRIVH.js","/assets/CellConcerns-DVURcObh.js","/assets/CellDetails-DTiEcZTD.js","/assets/CellFormModal-DS58cto_.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-CakV2zA1.js","/assets/Cells-Cr9RzRX2.js","/assets/ColumnFilter-CTYVOi8u.js","/assets/ColumnsPicker-BfE1Jz6L.js","/assets/CommentsModal-Bv0X020M.js","/assets/ComparisonTable-CpTYj3N4.js","/assets/Concerns-BuuK87OY.js","/assets/ConcernsPieces-Q1hwKADF.js","/assets/ContainerBolims-DU9418xK.js","/assets/ContainerFlow-DvcKKLG0.js","/assets/ContainerTotalsCard-BWffwVr5.js","/assets/Containers-P908DWLH.js","/assets/CountStepper-CauvbAJs.js","/assets/Daily-C2k8T4SO.js","/assets/DataSources-BmimWXMT.js","/assets/DataTable-DUUBplv5.js","/assets/DateRangePicker-DR3shpqA.js","/assets/DayReportView-BnZ_VNI3.js","/assets/DayStepper-DbE4jBsg.js","/assets/DayStrip-B8fbxMGf.js","/assets/DbBackup-Bcm7SPsG.js","/assets/Defects-NP_w33Fs.js","/assets/DemoWorld-CX_mAKOQ.js","/assets/DifferenceBreakdown-Dbk8fOTL.js","/assets/DocAudit-B_PH1G8I.js","/assets/DoneNoteModal-Be1u6byo.js","/assets/Downtime-6KgI1iYk.js","/assets/Education-Bc7Of_FV.js","/assets/EducationGuide-CNV7l0At.js","/assets/EducationLesson-C-PFxxGc.js","/assets/EmptyState-DWpUexQd.js","/assets/Equipment-CNsCAy7t.js","/assets/EquipmentClean-Cy7grLr3.js","/assets/Exam-BMn88rJg.js","/assets/ExamAdmin-Wja1RjnP.js","/assets/Factories-BXLO8UJo.js","/assets/FactorySelect-CJ0GlDQJ.js","/assets/Gamification-r6YKYmFs.js","/assets/GroupBadge-BIBXME1t.js","/assets/HeatmapChart-BA9L10ej.js","/assets/HourlyContainers-CCQLfqjE.js","/assets/HubSettings-CoeP-lgX.js","/assets/HubTaskDetail-Bzbq3cGV.js","/assets/HubTasks-Bi0ze090.js","/assets/IdleCell-a0Sw30FX.js","/assets/IdleOwners-CtKwSpHD.js","/assets/IdleSolutions-Bi5zqUdU.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-BrUUXV9M.js","/assets/Kelish-CvQz_BIH.js","/assets/Kitchen-D1Xf9uuW.js","/assets/KpiBits-DH4V6rQK.js","/assets/KpiDeltaCard-CJY8AVNS.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-O6jX4O3V.js","/assets/Layout-Fw1PZvDt.js","/assets/LeaderAppeal-Ex9lCBQe.js","/assets/LeaderDailyTasks-N1T9EOYm.js","/assets/LeaderDayReport-bVv_nPo6.js","/assets/LeaderNotCounting-CY_mvqvp.js","/assets/LeaderTasksAdmin-Bw_iKbpF.js","/assets/LeaderUnitReport-DlbkasVV.js","/assets/Leaderboard-cwAv0qMC.js","/assets/Leaders-B53EOxEa.js","/assets/LeadersKpi-CVr7ymYg.js","/assets/Lightbox-DukogRUk.js","/assets/LiveOverview-Y8fkJynZ.js","/assets/Login-CyxvZhoI.js","/assets/Logs-Bxlqzd4m.js","/assets/LostWorkers-C4NFgDzu.js","/assets/Meter-CO0Bby8C.js","/assets/NotFound-BqpAvMo4.js","/assets/Notifications-Bg-ZuGhK.js","/assets/NotionTasks-e3aWfapA.js","/assets/NotionTrackerSettings-CrpQrmWf.js","/assets/Ontime-C__jbwVE.js","/assets/OrgChart-VluccmAd.js","/assets/Ovens-Cj4NIjGM.js","/assets/OvensSettings-D810Of7N.js","/assets/Overview-eNTSoSUE.js","/assets/OwnerChip-CtQu3IOY.js","/assets/Pagination-CoO8oZVK.js","/assets/People-DXQgAQ9f.js","/assets/PerenaladkaFactTable-DgI5rOAa.js","/assets/Permissions-rmNeXahW.js","/assets/PersonCard-BzLcGN7u.js","/assets/PersonTile-BrZzsX9s.js","/assets/PlanFulfillment-DZNM4S2B.js","/assets/Production-TnfyZoxp.js","/assets/ProductionUpload-BNkrpxjJ.js","/assets/Profile-DukvQ0xq.js","/assets/ProfileAvatar-DEXTmWrF.js","/assets/ProfilesManagement-D2sDk3UX.js","/assets/ProofCamera-BuJyBi49.js","/assets/ProofPhoto-CB7Nu2c0.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BhQDKCGd.js","/assets/RawRows-C4u0mjSB.js","/assets/Reports-bhiZB5FY.js","/assets/RequestStateChip-DSgmSo2l.js","/assets/RichTextEditor-QTVwSs6z.js","/assets/SaveState-Bwt9vh9a.js","/assets/SdPanelSettings-CnmrLgjL.js","/assets/SearchInput-3Kr68xXv.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-DtEzgXTO.js","/assets/ShiftDaily-Cg5knCfA.js","/assets/ShiftTimes-DsT6TqEu.js","/assets/SkuDetails-C3WXzhG6.js","/assets/SkuHistory-C6rv95lz.js","/assets/Skus-CPyxgeTs.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-Bu5twLrW.js","/assets/Staff-CbLiH9t4.js","/assets/StaffListAtCheck-DjJsYPdj.js","/assets/StatusBadge-B5fxpyao.js","/assets/StatusBandsModal-DMASKTtt.js","/assets/TargetGoal-B0T_jdpd.js","/assets/Targets-wVF5qOO0.js","/assets/TaskerResults-Cu7DpZEz.js","/assets/TaskerSettings-BAoMBmbS.js","/assets/Tasks-CnTrAtvd.js","/assets/TechAnalytics-JNEDs0tJ.js","/assets/TechArchive-zHXY4hFH.js","/assets/TechCells-CUkMWb2F.js","/assets/TechEntry-Dz67yTHr.js","/assets/TechJournal-DabPGaiR.js","/assets/TechProblems-B_ID0DKJ.js","/assets/TechReport-D9qLwE78.js","/assets/TechStandards-DdYF07Ic.js","/assets/TgProfile-BeJHdfrn.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-Dp_AgG51.js","/assets/TrelloAnalytics-B4nlm_xr.js","/assets/TrelloSettings-DLM9YZe3.js","/assets/TrendChart-BgVzWnNP.js","/assets/TripleSpeedometer-Dqg4pzOO.js","/assets/Trudoyomkost-CueIEvQW.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-BnrbG_Hw.js","/assets/UsersManagement-CeKsU9Vy.js","/assets/VerifixPage-CIA_5uCP.js","/assets/VerifixParity-9z-FwfQV.js","/assets/VfxApiMap-nNW2THPS.js","/assets/VfxDictionaries-BhOrOcxF.js","/assets/VfxEmployees-CEHp-sBK.js","/assets/VfxHrMoves-DllzR_aq.js","/assets/VfxJobs-4GGWDBZb.js","/assets/VfxPhoto-DCd5G-QA.js","/assets/VfxShifts-6q-I8C1t.js","/assets/VfxState-Dy2WZkWL.js","/assets/VfxTimebooks-Cv_lsZ04.js","/assets/VfxTimesheet-tG9rDeZh.js","/assets/WatchProgress-Cu06ouOR.js","/assets/WebLogin-BpiIS_jS.js","/assets/WorkersAttendance-BO_wL9rh.js","/assets/WorkersComposition-VgDZ3p2j.js","/assets/WorkersMovements-DUmQyCxM.js","/assets/WorkersPage-Bv7TdhR5.js","/assets/Zagruzka-ChuQIbua.js","/assets/ZagruzkaCell-Dt2Gv8pv.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-VURplT_T.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-B8A2A5Zo.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-JzSHavpb.js","/assets/broadcastTree-ohglPZjA.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CQiU_-Si.js","/assets/cellMoveRefusal-ar0KrKP8.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-bsTkTWNl.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTn701p2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-D1Rn6Ze4.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-Dy25hjkG.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CyYPsPQt.css","/assets/index-D-0oexga.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-mXimgsxP.js","/assets/kundalik-kaizen-qNXGad8n.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DmqACuS3.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-B9Ian7Oi.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Q4rnDTB_.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CvyUkJdk.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-C9H0Cjwa.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Df5PxO51.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BhRLjJX7.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BelzL1Wb.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DuzlMPJs.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Cdyjbbby.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-tOKOqDob.js","/assets/useMutation-BAXmbJRQ.js","/assets/useOpenParam-CY5zxN4T.js","/assets/useStatusBands-COAqu3Yc.js","/assets/useUrlScope-D9wjePOX.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DypQI0v3.js","/assets/uz_cyrl-CMRODsXO.js","/assets/vfx-CKuy_MaK.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-C_QG-pHJ.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-DtuyhQ5Y.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
