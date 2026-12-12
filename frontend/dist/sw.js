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

const BUILD = "2026-12-12T11:47:40.633Z";
const PRECACHE = ["/","/assets/AdminPage-CcSZxr0A.js","/assets/AdminTabs-CGhCsCfU.js","/assets/AiKeys-CbzpEkn2.js","/assets/AnalysisBoard-Cam8Uf-o.js","/assets/ApiAccess-DI20J3Y2.js","/assets/AppLauncher-CSRp2p2o.js","/assets/Arc-wEvQ5sml.js","/assets/Assessment-Ct845N31.js","/assets/AssessmentGrade-Cp33D17t.js","/assets/AssessmentList-DMcPu94M.js","/assets/Assistant-F6qm4tOt.js","/assets/AttendanceCleanup-d0eREI9y.js","/assets/AttendanceUpload-Cdrjp_yU.js","/assets/AuditTable-DeE0MeUT.js","/assets/Audits-BfetaDtD.js","/assets/BolimsModal-DtNQamud.js","/assets/Brak-DbScFeWv.js","/assets/BrigadirProfile-Dy57jH2f.js","/assets/BrigadirsKpi-dBkyIwPN.js","/assets/Broadcast-DTar1oUj.js","/assets/BroadcastReceivers-XvH9AYME.js","/assets/BroadcastRecord-CuDniCkH.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-ClM0X-4W.js","/assets/CategoryLegendModal-CKXnhvIw.js","/assets/CellConcerns-D2WTp5rX.js","/assets/CellDetails-C5bOxVix.js","/assets/CellFormModal-nV7Lm6GX.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-DGjz7UKh.js","/assets/Cells-BOZuRVXZ.js","/assets/ColumnFilter-9b42lcqK.js","/assets/ColumnsPicker-BW2JoOk7.js","/assets/CommentsModal-B2RB8bxN.js","/assets/ComparisonTable-D4strcb4.js","/assets/Concerns-YHFuwoFL.js","/assets/ConcernsPieces-D8gptlr4.js","/assets/ContainerBolims-DCZmjzdY.js","/assets/ContainerFlow-Co2qAKEW.js","/assets/ContainerTotalsCard-B6Um8KiE.js","/assets/Containers-C9zhlyqu.js","/assets/CountStepper-wuV9NMpw.js","/assets/Daily-BC33ENIh.js","/assets/DataSources-B7kCjzdg.js","/assets/DataTable-CvBSL_sy.js","/assets/DateRangePicker-CkvKHU9G.js","/assets/DayReportView-CtYJnbrc.js","/assets/DayStepper-CfcR_4J8.js","/assets/DayStrip-BGmkGBDa.js","/assets/DbBackup-Cqk_Fh1p.js","/assets/Defects-ByzcfoDu.js","/assets/DemoWorld-D3iIz7Ci.js","/assets/DifferenceBreakdown-hQ4AulOa.js","/assets/DocAudit-FFjdwx4e.js","/assets/DoneNoteModal-C1mKHHOW.js","/assets/Downtime-BWV7SU5K.js","/assets/Education-DIqn-vSj.js","/assets/EducationGuide-CqxyL8D4.js","/assets/EducationLesson-Gn9BX9Ui.js","/assets/EmptyState-mDg5KK34.js","/assets/Equipment-Cm3dDDBb.js","/assets/EquipmentClean-BXa1w1JQ.js","/assets/Exam-BuNIAlU8.js","/assets/ExamAdmin-CqLi9zH7.js","/assets/Factories-BJUkagMj.js","/assets/FactorySelect-B51FN7CS.js","/assets/Gamification-Dd0lUPif.js","/assets/GroupBadge-Cw9kAFTJ.js","/assets/HeatmapChart-BTNJhylg.js","/assets/HourlyContainers-DMwGB1su.js","/assets/HubSettings-BAXSAuM6.js","/assets/HubTaskDetail-Cvzczokm.js","/assets/HubTasks-kXYzL6hj.js","/assets/IdleCell-C5fDo2S8.js","/assets/IdleOwners-DgJUiENK.js","/assets/IdleSolutions-BUrnsdnG.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-YOVx02m_.js","/assets/Kelish-GPmLyltU.js","/assets/Kitchen-9274Uupg.js","/assets/KpiBits-CVhD9FJV.js","/assets/KpiDeltaCard-vY271-uA.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-BrsVZwCO.js","/assets/Layout-Dh29HlDx.js","/assets/LeaderAppeal-BxPk2f3S.js","/assets/LeaderDailyTasks-DjKGM3J2.js","/assets/LeaderDayReport-Bw_WvbCb.js","/assets/LeaderNotCounting-C8GEyBsZ.js","/assets/LeaderTasksAdmin-CUyodzoc.js","/assets/LeaderUnitReport-B51YEbcD.js","/assets/Leaderboard-DlTA6zNh.js","/assets/Leaders-CaRcPvYP.js","/assets/LeadersKpi-DOmSNPlj.js","/assets/Lightbox-BFIiUyHq.js","/assets/LiveOverview-BgZltRBz.js","/assets/Login-C0AHt6Yf.js","/assets/Logs-DFd9nPf5.js","/assets/LostWorkers-DxxI58vB.js","/assets/Meter-B7T4fp-Z.js","/assets/NotFound-at6gh9b2.js","/assets/Notifications-CqrdD23j.js","/assets/NotionTasks-CYTeb8rQ.js","/assets/NotionTrackerSettings-XrMNPVIS.js","/assets/Ontime-BucNJAaL.js","/assets/OrgChart-Wd7GDYtF.js","/assets/Ovens-CLx1Zvlq.js","/assets/OvensSettings-B7A2ou9q.js","/assets/Overview-BM1F9sie.js","/assets/OwnerChip-Djd_7Qe8.js","/assets/Pagination-DecfjhVI.js","/assets/People-Dk0MGASM.js","/assets/PerenaladkaFactTable-BqxEG2ZS.js","/assets/Permissions-B7d6BCI7.js","/assets/PersonCard-BvDbu5R6.js","/assets/PersonTile-CtVX-EE-.js","/assets/PlanFulfillment-CqCZHPN5.js","/assets/Production-BodTLAcn.js","/assets/ProductionUpload-DX78b0rX.js","/assets/Profile-CIkaNQzW.js","/assets/ProfileAvatar-BKxaNxl7.js","/assets/ProfilesManagement-BmqUBerA.js","/assets/ProofCamera-B0hZxAOc.js","/assets/ProofPhoto-BIoaj2K0.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-CQw0b7lh.js","/assets/RawRows-B2VH16if.js","/assets/Reports-D4IS-YnM.js","/assets/RequestStateChip-wkfVCfS1.js","/assets/RichTextEditor-CJsO5aTc.js","/assets/SaveState-DMAnAVen.js","/assets/SdPanelSettings-PjwSwvTO.js","/assets/SearchInput-D4CNJAWf.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-BqHb8hKN.js","/assets/ShiftDaily-il49TvAZ.js","/assets/ShiftTimes-Aw3EoiT9.js","/assets/SkuDetails-jE1JtF0q.js","/assets/SkuHistory-CIZcWULV.js","/assets/Skus-linBjCCx.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-mX_ulA0A.js","/assets/Staff-Bm2Retin.js","/assets/StaffListAtCheck-CPRTRBen.js","/assets/StatusBadge-Cl42fKTh.js","/assets/StatusBandsModal-D5MZvQOG.js","/assets/TargetGoal-BLIDAnPg.js","/assets/Targets-D72il_lW.js","/assets/TaskerResults-Bmh5UWe7.js","/assets/TaskerSettings-Dqt_3Kh9.js","/assets/Tasks-DN9ZbqtG.js","/assets/TechAnalytics-BKniy59x.js","/assets/TechArchive-DVhvxE7K.js","/assets/TechCells-CecP5yLL.js","/assets/TechEntry-DOQMvis_.js","/assets/TechJournal-DZO_kCWm.js","/assets/TechProblems-DDOaEot0.js","/assets/TechReport-CF8w4xER.js","/assets/TechStandards-DrmagOJ5.js","/assets/TgProfile-Db9xonqC.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-DnLhzqp_.js","/assets/TrelloAnalytics-BDTsvtuy.js","/assets/TrelloSettings-PNEZFo2w.js","/assets/TrendChart-Bw89QWrB.js","/assets/TripleSpeedometer-DVAzza6b.js","/assets/Trudoyomkost-CmdY01SH.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-0clUht6X.js","/assets/UsersManagement-CB0jdPp7.js","/assets/VerifixPage-JgNW_BGl.js","/assets/VerifixParity-1s2Qf-oL.js","/assets/VfxApiMap-B8919y8k.js","/assets/VfxDictionaries-fihZTMPz.js","/assets/VfxEmployees-D8UQLj7K.js","/assets/VfxHrMoves-DoDyhYJP.js","/assets/VfxJobs-C6jXI3SK.js","/assets/VfxPhoto-TTkIphVW.js","/assets/VfxShifts-BancXIvs.js","/assets/VfxState-V0j-eso8.js","/assets/VfxTimebooks-C3QhcmJa.js","/assets/VfxTimesheet-q8zoN2M6.js","/assets/WatchProgress-CRoqjAHl.js","/assets/WebLogin-CFLtwM5H.js","/assets/WeightsEditor-Bu4eOvRg.js","/assets/WorkersAttendance-C4oULp6-.js","/assets/WorkersComposition-dhVV2ph8.js","/assets/WorkersMovements-Dg_4GsIY.js","/assets/WorkersPage-DqN-Vesj.js","/assets/Zagruzka-BZkjURL7.js","/assets/ZagruzkaCell-D4QvUFHB.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-CFoKuJIc.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-pqIhUn8l.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DF4LlYM8.js","/assets/broadcastTree-B-0x5pXl.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CgG5zxv2.js","/assets/cellMoveRefusal-GBzE4z2Q.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CLJwUhTY.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Bd-AcV0Y.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-l4OYuZnB.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CbfR5hz8.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-916KwnHu.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CO5XWDmZ.js","/assets/index-CsYT5KVS.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CXFgI6WA.js","/assets/kundalik-kaizen-TBAp_RBD.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D4VPDsiD.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CXQX2Pzi.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BV7ly3jv.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-C8J753L5.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-C_ITvorp.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-VqNVl14p.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CLEC9sFi.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-KiBI22yo.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BxP6-I6J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-C1oKu-3I.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-YCSFWnLY.js","/assets/useMutation-BaTXfqvn.js","/assets/useOpenParam-2T43xT3R.js","/assets/useStatusBands-DKzl6YH-.js","/assets/useUrlScope-gAHzp1Tg.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-B-5mmEkC.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-DtMCbWFw.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-D2hl6GD2.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BaQbb-RC.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-aiB5D9nE.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
