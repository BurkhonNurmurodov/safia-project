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

const BUILD = "2026-12-17T05:07:03.507Z";
const PRECACHE = ["/","/assets/AdminPage-BLMXFYqp.js","/assets/AdminTabs-DInnosit.js","/assets/AiKeys-B4mG6KJ4.js","/assets/AnalysisBoard-DJwAyl1r.js","/assets/ApiAccess-wzprwrGj.js","/assets/AppLauncher-e_lXE75w.js","/assets/Arc-BjANrRoF.js","/assets/Assessment-qMLnGVt-.js","/assets/AssessmentGrade-C1YMmYJE.js","/assets/AssessmentList-AeLeiSWv.js","/assets/Assistant-DEZ453F-.js","/assets/AttendanceCleanup-BGtLRN_J.js","/assets/AttendanceUpload-DXyyhQQD.js","/assets/AuditPhotos-CzbNtCoJ.js","/assets/AuditTable-ZMKKqZYO.js","/assets/Audits-Eihs8YK_.js","/assets/BackButton-BxA-Lj7J.js","/assets/BoardHero-DBlIaPW_.js","/assets/BolimsModal-CWG8K1X7.js","/assets/Brak-CFUQzCbS.js","/assets/BrigadirProfile-9j5tcWVW.js","/assets/BrigadirsKpi-DQc6n1zh.js","/assets/Broadcast-BqY5NxSY.js","/assets/BroadcastReceivers-Dj4yJ738.js","/assets/BroadcastRecord-CVmMLXor.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-Cw4Pz6dJ.js","/assets/CategoryLegendModal-cnsaGc0A.js","/assets/CellConcerns-CgxkLIGX.js","/assets/CellDetails-SsmyjiZx.js","/assets/CellFormModal-CAH0l9Eu.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-D1MhQvJl.js","/assets/Cells-FtKzZqV-.js","/assets/ColumnFilter-fssDBelZ.js","/assets/ColumnsPicker-C2L6FDYb.js","/assets/CommentsModal-a28gTSgm.js","/assets/ComparisonTable-B6yjtyaF.js","/assets/Concerns-0Jfn3bx-.js","/assets/ConcernsPieces-xf_KSBSR.js","/assets/ContainerBolims-J7oyKcDF.js","/assets/ContainerFlow-C5URiqAj.js","/assets/ContainerTotalsCard-BzgYd688.js","/assets/Containers-CeBkf6yE.js","/assets/CountStepper-BHziFK4v.js","/assets/Daily-kdgZQ5Kh.js","/assets/DataSources-B89FXP6c.js","/assets/DataTable-C9LlifnI.js","/assets/DateRangePicker-CKYGmRio.js","/assets/DayReportView-LMnhJdRC.js","/assets/DayStepper-CcFRQcvB.js","/assets/DayStrip-BLdGML8J.js","/assets/DbBackup-CwPkEns_.js","/assets/Defects-Dt0WIr2m.js","/assets/DemoWorld-CWnuPCP6.js","/assets/DifferenceBreakdown-Ct3naKJl.js","/assets/DocAudit-CKvIXts2.js","/assets/DoneNoteModal-4xi-2INZ.js","/assets/Downtime-Djf_85bu.js","/assets/Education-1wA_ddW5.js","/assets/EducationGuide-DBi0IFmz.js","/assets/EducationLesson-BCMdLNGi.js","/assets/EmptyState-BtQxAOIh.js","/assets/Equipment-DQo9S1MU.js","/assets/EquipmentClean-BO8N6mu0.js","/assets/Exam-DQ3uzzzX.js","/assets/ExamAdmin-BdfW5Gft.js","/assets/Factories-DkR33IRf.js","/assets/FactorySelect-4A77_Ghf.js","/assets/Gamification-C9SY9VzN.js","/assets/GroupBadge-Dl4EIO6q.js","/assets/HeatmapChart-DXrymhYs.js","/assets/HourlyContainers-aja5epLl.js","/assets/HubSettings-DMTz7MjS.js","/assets/HubTaskDetail-D4KzuQYZ.js","/assets/HubTasks-ipVkwpGb.js","/assets/IdleCell-4KlQRA_N.js","/assets/IdleOwners-D7bS4SNF.js","/assets/IdleSolutions-BGzky1Aw.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-D5EcWQ6u.js","/assets/Kelish-BU6m1it3.js","/assets/Kitchen-DFrJfgSC.js","/assets/KpiBits-D7OxtTul.js","/assets/KpiDeltaCard-Dyg0FMx0.js","/assets/KruAudits-u7yDbdu3.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DL-aZktf.js","/assets/Layout-B0b4YdYh.js","/assets/LeaderAppeal-CNDV-XiM.js","/assets/LeaderDailyTasks-BamLfRsO.js","/assets/LeaderDayReport-Xbb3gVAQ.js","/assets/LeaderNotCounting-De1cyww7.js","/assets/LeaderTasksAdmin-C98SL3vc.js","/assets/LeaderUnitReport-CZn5LGN3.js","/assets/Leaderboard-BUI5wypi.js","/assets/Leaders-0viHl1Yx.js","/assets/LeadersKpi-BBMqBLjk.js","/assets/Lightbox-DFu_x6Ar.js","/assets/LiveOverview-DJUVYI2J.js","/assets/Login-DqHX3zOK.js","/assets/Logs-lmf43jsd.js","/assets/LostWorkers-C1IeOofO.js","/assets/Meter-Br0VuuBL.js","/assets/NotFound-vD0-L-xT.js","/assets/Notifications-sueSXntj.js","/assets/NotionTasks-D8jy5ui1.js","/assets/NotionTrackerSettings-rHqEJy1i.js","/assets/Ontime-BAxDutu-.js","/assets/OrgChart-pSxDv8NL.js","/assets/Ovens-DA-hf0pk.js","/assets/OvensSettings-CAg1RXip.js","/assets/Overview-BhNR0eGS.js","/assets/OwnerChip-CcNkX9DU.js","/assets/Pagination-DV8bxiTR.js","/assets/People-CR98eS-s.js","/assets/PerenaladkaFactTable-ctBqemYQ.js","/assets/Permissions-CjgXOKeF.js","/assets/PersonCard-DtdBanII.js","/assets/PersonTile-Bx7hItyR.js","/assets/PlanFulfillment-DGkM8lGn.js","/assets/Production-B9ex4Gb2.js","/assets/ProductionUpload-sEOUVYOP.js","/assets/Profile-CcujMAvG.js","/assets/ProfileAvatar-EkEpIG5-.js","/assets/ProfilesManagement-we30pGvw.js","/assets/ProofCamera-B_mubEr_.js","/assets/ProofPhoto-crb0FpLh.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-9Xe9U5uY.js","/assets/RawRows-TynWBOlj.js","/assets/Reports-DrRcDzAy.js","/assets/RequestStateChip-B1jogqxn.js","/assets/RichTextEditor-C_z0R5Hy.js","/assets/RoundTimes-CwVtOZKO.js","/assets/SaveState-4KUow10M.js","/assets/SdPanelSettings-CoM0s6fL.js","/assets/SearchInput-B8fyokyC.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-CD21gAMU.js","/assets/ShiftDaily-BtGkhGyw.js","/assets/ShiftTimes-Dbv5gL49.js","/assets/SkuDetails-CWKTo61G.js","/assets/SkuHistory-DoZiA5wI.js","/assets/Skus-E68Okrs0.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-D_FPECME.js","/assets/Staff-6ntQEQSe.js","/assets/StaffListAtCheck-DxIjpeIE.js","/assets/StatusBadge-B3lwYvdG.js","/assets/StatusBandsModal-DrdkP2S4.js","/assets/TargetGoal-B7VLXtGY.js","/assets/Targets-DFINHa2Y.js","/assets/TaskerResults-CSEoRyGa.js","/assets/TaskerSettings-Dy3g_7qs.js","/assets/Tasks-CZUP6exY.js","/assets/TechAnalytics-iHfYok52.js","/assets/TechArchive-jDFrPx9x.js","/assets/TechCells-V653Wa63.js","/assets/TechEntry-DMtnVkql.js","/assets/TechJournal-DdJG5MVS.js","/assets/TechProblems-D4Dgz6LB.js","/assets/TechReport-BXhSGZA3.js","/assets/TechRooms-CDH1mu0t.js","/assets/TechStandards-CgTgK9ca.js","/assets/TgProfile-BB__Dq5o.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-CbLNUpsO.js","/assets/TrelloAnalytics-B8vvE3NM.js","/assets/TrelloSettings-CXyrQbJA.js","/assets/TrendChart-Cf5Kc5iR.js","/assets/TripleSpeedometer-8OSG8Du3.js","/assets/Trudoyomkost-Dpyg7gdn.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-f797eIRJ.js","/assets/UsersManagement-D-0bu1Tf.js","/assets/VerifixPage-C5aL0yS1.js","/assets/VerifixParity-DH11mgfN.js","/assets/VfxApiMap-C78AvOfn.js","/assets/VfxDictionaries-b168zu_d.js","/assets/VfxEmployees-BBU8uHLp.js","/assets/VfxHrMoves-CEoLsTjd.js","/assets/VfxJobs-BhrIVoOB.js","/assets/VfxPhoto-Dgekbjze.js","/assets/VfxShifts-Cg0SVpaR.js","/assets/VfxState-wynqLDRh.js","/assets/VfxTimebooks-vzMSRcdJ.js","/assets/VfxTimesheet-DNUt6sSY.js","/assets/WatchProgress-ChyxYza0.js","/assets/WebLogin-D9DImQPY.js","/assets/WeightsEditor-B1L630Cq.js","/assets/WorkersAttendance-stSBGOiS.js","/assets/WorkersComposition-DoBCJiii.js","/assets/WorkersMovements-CMNb0XY7.js","/assets/WorkersPage-DZhCtMYF.js","/assets/Zagruzka-DuCfvLp6.js","/assets/ZagruzkaCell-DmGsneTe.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-bMBnKGb-.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-D0jU3aYh.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DDBTfCDl.js","/assets/broadcastTree-DyMh0QXn.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-2cxVxDIJ.js","/assets/cellMoveRefusal-Dd9m85WM.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Dr3SxCBv.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-dark-AGFEOEmC.webp","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-D07nL0zU.webp","/assets/en-light-GZw95GaE.webp","/assets/en-q-PC5baF.js","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-DKDLJgTd.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CqqTGC0S.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CZ_xxffU.js","/assets/hubTasksShared-rdsufcwW.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-C0W7avyN.js","/assets/index-wzpuwtnY.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-D583QlYU.js","/assets/kundalik-kaizen-BQTA0bCg.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BziZV0QD.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CgWH7zwT.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-wA_nVzor.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Dc6n4J3a.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BcGA-r02.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Bhzwp3lP.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-CdtkEkJm.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-Cv1JAUtd.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CbNTEWgh.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BlB11SK7.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Bx-0V5rB.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-LNM9NGns.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Cot5b7rQ.js","/assets/useMutation-dh3Z0KLl.js","/assets/useOpenParam-By8R1BR-.js","/assets/useStatusBands-B4MKS4cr.js","/assets/useUrlScope-Q5mc64pH.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-BxyqhFXW.js","/assets/uz-dark-BEhUJQRU.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-DRQD2KEH.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-BcoCAsOs.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-D02SXzok.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-D9hAtIr1.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-BzaZm1De.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BJmOZ8Yg.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-BCEBjN0W.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
