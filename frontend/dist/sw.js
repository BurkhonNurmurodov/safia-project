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

const BUILD = "2026-12-11T06:10:27.247Z";
const PRECACHE = ["/","/assets/AdminPage-Nqq5Ixx5.js","/assets/AdminTabs-BRFmZn5s.js","/assets/AiKeys-ksPqT7QT.js","/assets/AnalysisBoard-aufihrSY.js","/assets/ApiAccess-CDLWneBd.js","/assets/AppLauncher-DODBERA3.js","/assets/Arc-C46UaiWA.js","/assets/Assessment-Ct3GraFv.js","/assets/AssessmentGrade-DfuYqhxq.js","/assets/AssessmentList-bfWOnEsj.js","/assets/Assistant-C04uA102.js","/assets/AttendanceCleanup-DmL__Nnx.js","/assets/AttendanceUpload-B1cxO3Py.js","/assets/AuditTable-DLUocuk7.js","/assets/Audits-BeOtyvg0.js","/assets/BolimsModal-G4YH5uE2.js","/assets/Brak-DUE-H89h.js","/assets/BrigadirProfile-CPzUkLED.js","/assets/BrigadirsKpi-DRd688xz.js","/assets/Broadcast-DGKhijtB.js","/assets/BroadcastReceivers-fg6l6eDX.js","/assets/BroadcastRecord-D4FeZcDp.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-Dz0LWD_W.js","/assets/CategoryLegendModal-D-BeMxyj.js","/assets/CellConcerns-CLgdLlwx.js","/assets/CellDetails-DuwzUD95.js","/assets/CellFormModal-Dap7vkaj.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DPbfAbXt.js","/assets/Cells-D5nI8XPp.js","/assets/ColumnFilter-BeHMHfvV.js","/assets/ColumnsPicker-PIDgD7dW.js","/assets/CommentsModal-CHIE1zy6.js","/assets/ComparisonTable-an877qxj.js","/assets/Concerns-DhXYYvp2.js","/assets/ConcernsPieces-D8OJNEjg.js","/assets/ContainerBolims-ConMWPGh.js","/assets/ContainerFlow-BinS5vAj.js","/assets/ContainerTotalsCard-Bkfl6dw3.js","/assets/Containers-BJ18iKA5.js","/assets/CountStepper-DE4Df81T.js","/assets/Daily-Cp2C4i-7.js","/assets/DataSources-B6pARtOc.js","/assets/DataTable-DxUeHu3C.js","/assets/DateRangePicker-secPl1I9.js","/assets/DayReportView-BkaZekD4.js","/assets/DayStepper-BvseQKe1.js","/assets/DayStrip-BGMASoE3.js","/assets/DbBackup-jPBQtw0I.js","/assets/Defects-DJkh0_ew.js","/assets/DemoWorld-cuU7bfQ9.js","/assets/DifferenceBreakdown-BwRuRq2d.js","/assets/DocAudit-BhlslrN1.js","/assets/DoneNoteModal-am53WlMf.js","/assets/Downtime-nsH5i6YH.js","/assets/Education-CoZJy5ZD.js","/assets/EducationGuide-DbIZOvgb.js","/assets/EducationLesson-DFNzoG6a.js","/assets/EmptyState-DTIYliZM.js","/assets/Equipment-B92WEI5b.js","/assets/EquipmentClean-C_M3lmBz.js","/assets/Exam-DXFtcpQp.js","/assets/ExamAdmin-CPvEwQ-4.js","/assets/Factories-DrwkACad.js","/assets/FactorySelect-DhtY6Ph-.js","/assets/Gamification-Dyu2ek2i.js","/assets/GroupBadge-yjgkJjpJ.js","/assets/HeatmapChart-DuZWs9NE.js","/assets/HourlyContainers-x8mAx3Li.js","/assets/HubSettings-BTWk51QU.js","/assets/HubTaskDetail-BkO5N0fQ.js","/assets/HubTasks-CZwfPEc0.js","/assets/IdleCell-Buy9ajYA.js","/assets/IdleOwners-C-6whmIy.js","/assets/IdleSolutions-Bu-QmGNL.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Bl-kKCcN.js","/assets/Kelish-DTURINT0.js","/assets/Kitchen-zKENEwyj.js","/assets/KpiBits-7Wt7jeVO.js","/assets/KpiDeltaCard-BIjWqZtw.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DiU9wnvu.js","/assets/Layout-_aPdVtHp.js","/assets/LeaderAppeal-BWHShcm9.js","/assets/LeaderDailyTasks-DKRzSbgo.js","/assets/LeaderDayReport-DU2ZF9xG.js","/assets/LeaderNotCounting-B480t_Qt.js","/assets/LeaderTasksAdmin-CVQB-iSM.js","/assets/LeaderUnitReport-TFdMdTz-.js","/assets/Leaderboard-CR1chhnL.js","/assets/Leaders-BO4K8p1l.js","/assets/LeadersKpi-DzP4v9dQ.js","/assets/Lightbox-C6KoA_Nq.js","/assets/LiveOverview-CvNlpIoX.js","/assets/Login-BL-FK0Hz.js","/assets/Logs-CamAWeA9.js","/assets/LostWorkers-DAP5tNr5.js","/assets/Meter-DcpOJItc.js","/assets/NotFound-DU40wYkl.js","/assets/Notifications-DCJXTaKA.js","/assets/NotionTasks-CMKy941J.js","/assets/NotionTrackerSettings-jnaWITIv.js","/assets/Ontime-yWCRMAth.js","/assets/OrgChart-DYCBVJCj.js","/assets/Ovens-BuAnLpG4.js","/assets/OvensSettings-CD24Z76u.js","/assets/Overview-B63sDQf7.js","/assets/OwnerChip-DaolgmR3.js","/assets/Pagination-DnkaKQGB.js","/assets/People-C6X6cHyz.js","/assets/PerenaladkaFactTable-B9RXUz8a.js","/assets/Permissions-d7ykSjX3.js","/assets/PersonCard-BGJzZc8U.js","/assets/PersonTile-Bxvo7cpz.js","/assets/PlanFulfillment-B9jwN0UM.js","/assets/Production-B750d_4C.js","/assets/ProductionUpload-znc20MZB.js","/assets/Profile-9WCiygkW.js","/assets/ProfileAvatar-D2mPxOb0.js","/assets/ProfilesManagement-DFujwIak.js","/assets/ProofCamera-DEn3-vaj.js","/assets/ProofPhoto-CItWfltf.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-Bhyn46in.js","/assets/RawRows-DeowDPZR.js","/assets/Reports-CPI3wbV5.js","/assets/RequestStateChip-3cVvy6-i.js","/assets/RichTextEditor-ke-GyC5G.js","/assets/SaveState-Bl78AOnT.js","/assets/SdPanelSettings-g_SbSAFs.js","/assets/SearchInput-CMd9hcj0.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-B_UFIvqI.js","/assets/ShiftDaily-qiJjAJxX.js","/assets/ShiftTimes-45Hj0vR-.js","/assets/SkuDetails-BESo20VE.js","/assets/SkuHistory-DKjlEXcK.js","/assets/Skus-BGWh5lu-.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-PemwFTGi.js","/assets/Staff-BA6M7Fcl.js","/assets/StaffListAtCheck-B7_sn5dC.js","/assets/StatusBadge-BNSh3xfP.js","/assets/StatusBandsModal-CL7V5Ciz.js","/assets/TargetGoal-C9fXpo9L.js","/assets/Targets-BecnWjL6.js","/assets/TaskerResults-CmkMmsZP.js","/assets/TaskerSettings-P14-Vk0D.js","/assets/Tasks-DVy8v4vW.js","/assets/TechAnalytics-BBE9yiC4.js","/assets/TechArchive-C_RJM8My.js","/assets/TechCells-C-itHoFa.js","/assets/TechEntry-CLUWerV2.js","/assets/TechJournal-CBptKxlC.js","/assets/TechProblems-WD2gmaHZ.js","/assets/TechReport-BoLuVfkc.js","/assets/TechStandards-B1Vqxj-e.js","/assets/TgProfile-Dw7VdPlg.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-B4xCHyz_.js","/assets/TrelloAnalytics-CCHGyBCE.js","/assets/TrelloSettings-DpAFhtD0.js","/assets/TrendChart-OlYr9-7R.js","/assets/TripleSpeedometer-x1j-F4pZ.js","/assets/Trudoyomkost-9q4FMSA2.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-CVH_K57t.js","/assets/UsersManagement-DSaFpA7S.js","/assets/VerifixPage-ClmwhVOw.js","/assets/VerifixParity-BLTRSTif.js","/assets/VfxApiMap-yWiBqCAo.js","/assets/VfxDictionaries-B63hWygq.js","/assets/VfxEmployees-DPnT6uFg.js","/assets/VfxHrMoves-CE3-00fA.js","/assets/VfxJobs-Bfn1pRz7.js","/assets/VfxPhoto-CXGO3ASF.js","/assets/VfxShifts-cDRx2GhJ.js","/assets/VfxState-BxGfSXSZ.js","/assets/VfxTimebooks-C-xxjXjY.js","/assets/VfxTimesheet-DNGUQBuC.js","/assets/WatchProgress-COz6pTzW.js","/assets/WebLogin-BnVjcu30.js","/assets/WorkersAttendance-D5RqzkpY.js","/assets/WorkersComposition-CZF1pylF.js","/assets/WorkersMovements-D1JDDehT.js","/assets/WorkersPage-DuDuz-qt.js","/assets/Zagruzka-Bvre4uzW.js","/assets/ZagruzkaCell-BRAycXVI.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-GSZ6m9PC.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CL1oemRw.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DdQxYm5E.js","/assets/broadcastTree-C2TFTnvC.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Cam9MjwL.js","/assets/cellMoveRefusal-uEebJPtU.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bs5PHTIS.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-B-h6GsGa.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-DtiZSk96.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-Iv77rtTn.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-CiKe5VGy.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BZhPwXQe.css","/assets/index-wHk6ZQI6.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-Daiiz0gJ.js","/assets/kundalik-kaizen-B4lmtRa3.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DkZ3eRIV.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-ChBRPm1A.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BFO7RYQ0.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DpZ-Cx7i.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-DoUlsIOx.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-FhNecTlT.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DDUZNWfO.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-C5PltVcL.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DS5OSHzv.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BA1Imfky.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DXLeGIj6.js","/assets/useMutation-DYmGzytU.js","/assets/useOpenParam-Bp3WAr1e.js","/assets/useStatusBands-CBWyCI7N.js","/assets/useUrlScope-Do0imlEK.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DXdzJPbV.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-Dh6HtPD9.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-BkLg28M0.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Sx3Mmhyf.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-BzEVF5dp.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
