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

const BUILD = "2026-12-10T07:14:44.785Z";
const PRECACHE = ["/","/assets/AdminPage-DIUDEiqd.js","/assets/AdminTabs-BCQB8qqR.js","/assets/AiKeys-DW3hiYQ9.js","/assets/AnalysisBoard-BDeEn5CY.js","/assets/ApiAccess-z9hLKzg7.js","/assets/AppLauncher-C0b2PRhY.js","/assets/Arc-B7RRHc_q.js","/assets/Assessment-BJpe3bpe.js","/assets/AssessmentGrade-CF2s4FkX.js","/assets/AssessmentList-wQrriLBw.js","/assets/Assistant-COxh6aE_.js","/assets/AttendanceCleanup-Dldqn5rO.js","/assets/AttendanceUpload-CwdQhP2l.js","/assets/AuditTable-Cq4Zt6d6.js","/assets/Audits-Cw2m5wAm.js","/assets/BolimsModal-DsI2tmoI.js","/assets/Brak-DjighSF_.js","/assets/BrigadirProfile-tJ7fQx1F.js","/assets/BrigadirsKpi-C2DxboLz.js","/assets/Broadcast-DiqZa7Gp.js","/assets/BroadcastReceivers-BIs65hiR.js","/assets/BroadcastRecord-D-6ETWWn.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-BNeNfsrB.js","/assets/CategoryLegendModal-BZG0IPnM.js","/assets/CellConcerns-DYq_qwAQ.js","/assets/CellDetails--dI8see3.js","/assets/CellFormModal-CDmw458b.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-C9QQRc4W.js","/assets/Cells-TJNguHNp.js","/assets/ColumnFilter-BWqwaELX.js","/assets/ColumnsPicker-Brzza3Ew.js","/assets/CommentsModal-BwTKMXX2.js","/assets/ComparisonTable-y3h-M6-T.js","/assets/Concerns-MH29Tcl8.js","/assets/ConcernsPieces-DnV6xR0t.js","/assets/ContainerBolims-DDFIrsrO.js","/assets/ContainerFlow-CW0MnjYs.js","/assets/ContainerTotalsCard-CKPDra_F.js","/assets/Containers-C7uaULrb.js","/assets/CountStepper-DdvhNYao.js","/assets/Daily-C9KhHJqW.js","/assets/DataSources-C5I5vs-2.js","/assets/DataTable-DDOVeI3N.js","/assets/DateRangePicker-BsLKhGoI.js","/assets/DayReportView-C_mJuf3i.js","/assets/DayStepper-B5Sh5fiZ.js","/assets/DayStrip-DJSvmjRg.js","/assets/DbBackup-BwjrByRY.js","/assets/Defects-CcfgRu70.js","/assets/DemoWorld-CVu5WT8S.js","/assets/DifferenceBreakdown-DqG8Iki4.js","/assets/DocAudit-BrwsPcoh.js","/assets/DoneNoteModal-D3aE1Hcj.js","/assets/Downtime-jlOLWmCA.js","/assets/Education-BtUd3Yr7.js","/assets/EducationGuide-CI7Qjh_T.js","/assets/EducationLesson-ErRxV_wm.js","/assets/EmptyState-DZnyR2xx.js","/assets/Equipment-CPIznD5z.js","/assets/EquipmentClean-3vtvx-Bq.js","/assets/Exam-DsNOry7S.js","/assets/ExamAdmin-D8_0VX5z.js","/assets/Factories-HcFUlDT5.js","/assets/FactorySelect-TU-LyPNN.js","/assets/Gamification-f_hA5AQK.js","/assets/GroupBadge-7l5YAISC.js","/assets/HeatmapChart-Cq9wZ4lf.js","/assets/HourlyContainers-C-z4BEtJ.js","/assets/HubSettings-C2CNAAJM.js","/assets/HubTaskDetail-D5j81_nu.js","/assets/HubTasks-CiV8kLPb.js","/assets/IdleCell-HkZ0J5js.js","/assets/IdleOwners-C1Nzz7Nc.js","/assets/IdleSolutions-DK9EKK4b.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-C-nhPfuc.js","/assets/Kelish-iIrxAG_z.js","/assets/Kitchen-DRTyL8Dc.js","/assets/KpiBits-C5Sv3MtX.js","/assets/KpiDeltaCard-Dp3i6T6V.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-2A3MxdBF.js","/assets/Layout-BuO753Ou.js","/assets/LeaderAppeal-D-zz9-EP.js","/assets/LeaderDailyTasks-yZUnEfHq.js","/assets/LeaderDayReport-Coy5PLlJ.js","/assets/LeaderNotCounting-C04Rv7Sx.js","/assets/LeaderTasksAdmin-YaTH-PPV.js","/assets/LeaderUnitReport-D9fpoCR-.js","/assets/Leaderboard-CaTjB1SF.js","/assets/Leaders-yupNo0t6.js","/assets/LeadersKpi-Dbz6u_j8.js","/assets/Lightbox-Cozw_UTe.js","/assets/LiveOverview-DNxqf3Bu.js","/assets/Login-CoX26O1l.js","/assets/Logs-CT-mZcWB.js","/assets/LostWorkers-fYR4sCYT.js","/assets/Meter-DRSbj0if.js","/assets/NotFound-DynAKcWd.js","/assets/Notifications-Dbb6CV4R.js","/assets/NotionTasks-q_FQ0sqU.js","/assets/NotionTrackerSettings-BkLU9zP4.js","/assets/Ontime-BG_UsGEC.js","/assets/OrgChart-YQhudP5H.js","/assets/Ovens-CQl50buk.js","/assets/OvensSettings-C3xxnsoi.js","/assets/Overview-KXn2GahD.js","/assets/OwnerChip-CGTrmrVP.js","/assets/Pagination-B6buWWvX.js","/assets/People-CrSb4An5.js","/assets/PerenaladkaFactTable-Owgb_jwr.js","/assets/Permissions-ad3xudPO.js","/assets/PersonCard-DyB9K4Du.js","/assets/PersonTile-B9wZa6bF.js","/assets/PlanFulfillment-BxvsHxwt.js","/assets/Production-DyP2eNqN.js","/assets/ProductionUpload-CRxFsZZ1.js","/assets/Profile-Cv2VVhLI.js","/assets/ProfileAvatar-DXrLbIuD.js","/assets/ProfilesManagement-KGz3g48s.js","/assets/ProofCamera-v2Ph8nKt.js","/assets/ProofPhoto-BgTBOOMj.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-5E1Uclo2.js","/assets/RawRows-B5llrscs.js","/assets/Reports-sVw4JIEG.js","/assets/RequestStateChip-DXlhP7N0.js","/assets/RichTextEditor-CZfQTaFF.js","/assets/SaveState-DoewPYW1.js","/assets/SdPanelSettings-Dgyen18D.js","/assets/SearchInput-yKWCX4fN.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-BLt1SQ3R.js","/assets/ShiftDaily-CdwIanbA.js","/assets/ShiftTimes-Dd6fUvr5.js","/assets/SkuDetails-DYfXhbcN.js","/assets/SkuHistory-Dfen2IY8.js","/assets/Skus-kNFab6DH.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-hu3zMpUE.js","/assets/Staff-CT6goVKn.js","/assets/StaffListAtCheck-Bv13CApd.js","/assets/StatusBadge-biRCMGev.js","/assets/StatusBandsModal-CP8S04sV.js","/assets/TargetGoal-xtJoq2Dr.js","/assets/Targets-Bzw_tWYS.js","/assets/TaskerResults-QHZf14jg.js","/assets/TaskerSettings-DxbXmkzt.js","/assets/Tasks-BD56fIjV.js","/assets/TechAnalytics-okCfl0s_.js","/assets/TechArchive-dES2S9Pf.js","/assets/TechCells-DEtuyGPS.js","/assets/TechEntry-DZL-0mTL.js","/assets/TechJournal-DQNwqF6N.js","/assets/TechProblems-DeIH_KUQ.js","/assets/TechReport-WD3rOswQ.js","/assets/TechStandards-DRIPDu0W.js","/assets/TgProfile-55cc1In-.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-DLPSphG6.js","/assets/TrelloAnalytics-3nYq9s9r.js","/assets/TrelloSettings-Bm_LwCaQ.js","/assets/TrendChart-CrbuEzIm.js","/assets/TripleSpeedometer-CZrDkLo8.js","/assets/Trudoyomkost-AEYtEHoB.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-Dz8pfLDs.js","/assets/UsersManagement-CKIh8O3z.js","/assets/VerifixPage-Ej06Tc3n.js","/assets/VerifixParity-hL_sp5qe.js","/assets/VfxApiMap-DD9Wruhw.js","/assets/VfxDictionaries-BdDX-fAV.js","/assets/VfxEmployees-Ctru46Zg.js","/assets/VfxHrMoves-PiSL8Oby.js","/assets/VfxJobs-Csp0U6aa.js","/assets/VfxPhoto-C33fhTEx.js","/assets/VfxShifts-DjOaVbvP.js","/assets/VfxState-CxHadzin.js","/assets/VfxTimebooks-BJcXqAmQ.js","/assets/VfxTimesheet-dK1SMvNG.js","/assets/WatchProgress-DzFcpkp_.js","/assets/WebLogin-CIpRuxVc.js","/assets/WorkersAttendance-CONa4xvL.js","/assets/WorkersComposition-DVguDZk_.js","/assets/WorkersMovements-CwNVPMHv.js","/assets/WorkersPage-CAOoE9pj.js","/assets/Zagruzka-D_Tbj6E0.js","/assets/ZagruzkaCell-CUhcrEnG.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-ygdv5zQt.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-E7cniB3Y.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-xTKZGDjM.js","/assets/broadcastTree-CLjEXORv.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DlhRbfAa.js","/assets/cellMoveRefusal-2NccAMKT.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-B1VUOReh.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DTn701p2.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-DrKNGguL.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-CKysZQs-.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-4MBUCIAj.js","/assets/index-CsYT5KVS.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-rrGNvcPt.js","/assets/kundalik-kaizen-D1dT_-ju.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C8NMfpKy.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-pNeAFdU4.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BxqueHC9.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-v-ZoJdQD.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BRRvuL2A.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B_HzLLmL.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-2EXHw-RF.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Df5PxO51.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BtOPCaTl.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Dloj_GNV.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DuzlMPJs.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D_kA-W8O.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-h-XS5hX8.js","/assets/useMutation-DeY_I28-.js","/assets/useOpenParam-CA_61X5F.js","/assets/useStatusBands-CE5fdxDg.js","/assets/useUrlScope-DSfJt_D6.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DypQI0v3.js","/assets/uz_cyrl-CMRODsXO.js","/assets/vfx-D6PTVr82.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-j8BVnlTH.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-6KP0aB4O.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
