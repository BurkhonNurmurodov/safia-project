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

const BUILD = "2026-12-16T13:23:39.875Z";
const PRECACHE = ["/","/assets/AdminPage-IAwgqK7G.js","/assets/AdminTabs-HDpTMU5H.js","/assets/AiKeys-D4S4lwlK.js","/assets/AnalysisBoard-Waty6pBC.js","/assets/ApiAccess-BKNGy0ti.js","/assets/AppLauncher-xDUHLC40.js","/assets/Arc-BQJC7dO4.js","/assets/Assessment-D38bhwbh.js","/assets/AssessmentGrade-CYrMnAMO.js","/assets/AssessmentList-O2Hri0on.js","/assets/Assistant-B61yKiEm.js","/assets/AttendanceCleanup-Bu1f_m-O.js","/assets/AttendanceUpload-CK2uT2NA.js","/assets/AuditTable-DgvCei-n.js","/assets/Audits-8Ur1Tv9w.js","/assets/BolimsModal-EBuEMFCg.js","/assets/Brak-mEv1S3Xc.js","/assets/BrigadirProfile-Dqm60-lz.js","/assets/BrigadirsKpi-D09aGv3F.js","/assets/Broadcast-_jKm1qMj.js","/assets/BroadcastReceivers-2FKaI_-v.js","/assets/BroadcastRecord-BwSmS6Ht.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-BBaCyrIO.js","/assets/CategoryLegendModal-CiZAvpz1.js","/assets/CellConcerns-B85Jov7E.js","/assets/CellDetails-Bk43WIir.js","/assets/CellFormModal-BD15pvBe.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-B0hqgWYU.js","/assets/Cells-CVPWXAVH.js","/assets/ColumnFilter-CR504uVi.js","/assets/ColumnsPicker-BQ6l8A94.js","/assets/CommentsModal-DGrxoLND.js","/assets/ComparisonTable-BnvhHGtn.js","/assets/Concerns-1DWN7jZq.js","/assets/ConcernsPieces-BEMvVfyO.js","/assets/ContainerBolims-C_phCN9w.js","/assets/ContainerFlow-yhx5pXCE.js","/assets/ContainerTotalsCard-DCkhY3O2.js","/assets/Containers-d-0LYM6Z.js","/assets/CountStepper-BHZrVYyd.js","/assets/Daily-BRNn9T_1.js","/assets/DataSources-Cut4TbBn.js","/assets/DataTable-CR1C03wg.js","/assets/DateRangePicker-CZ5XgqNc.js","/assets/DayReportView-Dk3qzmZe.js","/assets/DayStepper-CpLVCCt0.js","/assets/DayStrip-DA4TCvup.js","/assets/DbBackup-Z1VVW4aL.js","/assets/Defects-BkQ_dZWs.js","/assets/DemoWorld-CnvSUdMf.js","/assets/DifferenceBreakdown-Do41lT1w.js","/assets/DocAudit-CnkT24Oc.js","/assets/DoneNoteModal-B4Xn_XTW.js","/assets/Downtime-DJA2Gh8S.js","/assets/Education-GBT4cMav.js","/assets/EducationGuide-C9j-A2j_.js","/assets/EducationLesson-BHcwjwx0.js","/assets/EmptyState-CfA7x5ky.js","/assets/Equipment-RVhdGG-d.js","/assets/EquipmentClean-BfQcwlJE.js","/assets/Exam-DdXf3J4_.js","/assets/ExamAdmin-Dkpw2lmI.js","/assets/Factories-6zuqXEwC.js","/assets/FactorySelect-DIVPtPNS.js","/assets/Gamification-DeXwEz3H.js","/assets/GroupBadge-CHapxRju.js","/assets/HeatmapChart-h7VYn1QO.js","/assets/HourlyContainers-ZT-iQExx.js","/assets/HubSettings-CofdYIoG.js","/assets/HubTaskDetail-DlG9j9js.js","/assets/HubTasks-yLWjcpsw.js","/assets/IdleCell-D3hXDxr2.js","/assets/IdleOwners-Cq2RuiWo.js","/assets/IdleSolutions-DVkS56J-.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Xcy1N_AN.js","/assets/Kelish-OWRUR5Um.js","/assets/Kitchen-D5gsHy0E.js","/assets/KpiBits-CcWLpCsq.js","/assets/KpiDeltaCard-AAzauzXl.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-C6MW6paA.js","/assets/Layout-BBSCgkv9.js","/assets/LeaderAppeal-BRwpCN8A.js","/assets/LeaderDailyTasks-iYOhRxhk.js","/assets/LeaderDayReport-DSYAU66l.js","/assets/LeaderNotCounting-vMTsbZN7.js","/assets/LeaderTasksAdmin-Lps43hwe.js","/assets/LeaderUnitReport-BlfqGOsv.js","/assets/Leaderboard-CeOO-xtr.js","/assets/Leaders-BHkzyXkK.js","/assets/LeadersKpi-Cv56r9ou.js","/assets/Lightbox-BcrMuJ0Q.js","/assets/LiveOverview-wRkqSfjP.js","/assets/Login-B3xZh823.js","/assets/Logs-CJH5T-R_.js","/assets/LostWorkers-QACHKwHf.js","/assets/Meter-MF8UShsi.js","/assets/NotFound-DKHdIcbR.js","/assets/Notifications-CJtEidsA.js","/assets/NotionTasks-DOSrk2Y7.js","/assets/NotionTrackerSettings-DBkforw_.js","/assets/Ontime-uiw9eLh-.js","/assets/OrgChart-CReMuyhj.js","/assets/Ovens-fMfelgb6.js","/assets/OvensSettings-D71ZlQVH.js","/assets/Overview-rPF3aEOe.js","/assets/OwnerChip-DtrdMNNV.js","/assets/Pagination-DdjVH7Nu.js","/assets/People-CJAo1gFM.js","/assets/PerenaladkaFactTable-CTh-C3T8.js","/assets/Permissions-UpXamqW1.js","/assets/PersonCard-DZRE-MaF.js","/assets/PersonTile-DE58eg2v.js","/assets/PlanFulfillment-CRY0kLf-.js","/assets/Production-vDmdlOT-.js","/assets/ProductionUpload-Drd9Hsru.js","/assets/Profile-_Zxy5IHD.js","/assets/ProfileAvatar-D2-K86XL.js","/assets/ProfilesManagement-DWeh_29w.js","/assets/ProofCamera-YRZMqy9r.js","/assets/ProofPhoto-Bx4iwQrQ.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-Cxk1Uyru.js","/assets/RawRows-CnTse4n4.js","/assets/Reports-FTAtAkbX.js","/assets/RequestStateChip-B43RoT5a.js","/assets/RichTextEditor-C_i0i1BE.js","/assets/RoundTimes-8XVE-fXS.js","/assets/SaveState-C-z2GaK9.js","/assets/SdPanelSettings-C4ndDhPp.js","/assets/SearchInput-DNgfCKvh.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-YFg_onJ1.js","/assets/ShiftDaily-BUVOwjN4.js","/assets/ShiftTimes-BrLGyPCb.js","/assets/SkuDetails-8fyhftfh.js","/assets/SkuHistory-fe_cMlDO.js","/assets/Skus-CPH16OaH.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-B-ooa1XS.js","/assets/Staff-CnB9mUqa.js","/assets/StaffListAtCheck-CU1faYkq.js","/assets/StatusBadge-C-dhfho2.js","/assets/StatusBandsModal-5tylAzVL.js","/assets/TargetGoal-CYcif9u7.js","/assets/Targets-BhcOqmFt.js","/assets/TaskerResults-Cp7dcVaD.js","/assets/TaskerSettings-DGZBF-nj.js","/assets/Tasks-BA-GSwV5.js","/assets/TechAnalytics-DuoAEeWE.js","/assets/TechArchive-h3MzrKFU.js","/assets/TechCells-Cuht6MZs.js","/assets/TechEntry-DAjFo5AF.js","/assets/TechJournal-FuUMbfZJ.js","/assets/TechProblems-D5d8EbFx.js","/assets/TechReport-C2dQA4wV.js","/assets/TechRooms-jZ4BIlvn.js","/assets/TechStandards-CrBfmsMj.js","/assets/TgProfile-DtwKV8Mz.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-D_AjCUmG.js","/assets/TrelloAnalytics-D9U4imk4.js","/assets/TrelloSettings-020heRK1.js","/assets/TrendChart-CvO5kdAJ.js","/assets/TripleSpeedometer-DZQkfDAQ.js","/assets/Trudoyomkost-hfnmA7_O.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-lpYupSZe.js","/assets/UsersManagement-BHEiB9oR.js","/assets/VerifixPage-Bakul2-d.js","/assets/VerifixParity-BIcKS1hH.js","/assets/VfxApiMap-2lnHpir5.js","/assets/VfxDictionaries-Cn58ylnR.js","/assets/VfxEmployees-NBfzkk1Q.js","/assets/VfxHrMoves-Dh5Nxs6U.js","/assets/VfxJobs-C9YMOVES.js","/assets/VfxPhoto-B7D6o26c.js","/assets/VfxShifts-BjnmjBLi.js","/assets/VfxState-KkqFsIVG.js","/assets/VfxTimebooks-XD9hpE-l.js","/assets/VfxTimesheet-lQvru0Fw.js","/assets/WatchProgress-CH4VaAkQ.js","/assets/WebLogin-Bkm2xnF4.js","/assets/WeightsEditor-P7u2rDt4.js","/assets/WorkersAttendance-BDFJtWph.js","/assets/WorkersComposition-CKCOLtdi.js","/assets/WorkersMovements-BAMvjnI9.js","/assets/WorkersPage-B3O4Tx1O.js","/assets/Zagruzka-CH0Weuoy.js","/assets/ZagruzkaCell-DO4QPYKU.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-7PQ11spk.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DaHoMWEa.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CXClcAWR.js","/assets/broadcastTree-CLb95acv.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DTk6mE9X.js","/assets/cellMoveRefusal-CWyX3yzi.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CfR6DSHA.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BqJOB3w1.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Clwh8UTk.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-BsKsoK4h.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-CRSq8BS7.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-ghJWBpfi.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CDMLxQ1d.js","/assets/hubTasksShared-DB2IjDwV.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-C470CaOY.js","/assets/index-CqgKa45I.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BXoJCD9u.js","/assets/kundalik-kaizen-BQTA0bCg.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BpzwMBKX.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-BAcyNq4T.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-B0JdPBMq.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-G06HWeMW.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-BdLClKdn.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CCt3ZchJ.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-DBNtd3Ah.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BtIJfjdb.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BlIO2zug.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CiJ04Rwi.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Con8QPHy.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CvHaj8yz.js","/assets/useMutation-CCdBLsva.js","/assets/useOpenParam-c_bemqAX.js","/assets/useStatusBands-y1WH27k5.js","/assets/useUrlScope-w5GABCec.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-C-CDMH16.js","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CmCMZ68k.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-BfxIm9kf.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-Dx0x89ns.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CK1O3vqg.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-Dika9GZp.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-C9y0xsDP.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-xDO9zjGX.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-BCEBjN0W.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
