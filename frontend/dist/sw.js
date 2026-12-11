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

const BUILD = "2026-12-11T06:24:29.108Z";
const PRECACHE = ["/","/assets/AdminPage-UBMdSV9u.js","/assets/AdminTabs--yjQqCc1.js","/assets/AiKeys-C3oLA-r7.js","/assets/AnalysisBoard-DCHCAVcf.js","/assets/ApiAccess-Cv6rVzGo.js","/assets/AppLauncher-BPEH6vWA.js","/assets/Arc-KRGFiif5.js","/assets/Assessment-DkBI7zxw.js","/assets/AssessmentGrade-BYPBNHQr.js","/assets/AssessmentList-C4h83IBH.js","/assets/Assistant-DsMIH95V.js","/assets/AttendanceCleanup-DfUpSyB2.js","/assets/AttendanceUpload-CXHyJ-i_.js","/assets/AuditTable-DAnaU_UC.js","/assets/Audits-DvKSf19M.js","/assets/BolimsModal-DVqOb83U.js","/assets/Brak-227QAteY.js","/assets/BrigadirProfile-Cv3YSh7t.js","/assets/BrigadirsKpi-D9KtKrP3.js","/assets/Broadcast-b1_21pui.js","/assets/BroadcastReceivers-Cz5W-ola.js","/assets/BroadcastRecord-PHHHrb-M.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-DWGDatg_.js","/assets/CategoryLegendModal-DbaxD30q.js","/assets/CellConcerns-D4kjHVHk.js","/assets/CellDetails-BCI8mUEy.js","/assets/CellFormModal-BmGsns8Y.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-BXUG9RrN.js","/assets/Cells-YcEDEH2X.js","/assets/ColumnFilter-ERSxgpou.js","/assets/ColumnsPicker-4miYQ_IT.js","/assets/CommentsModal-BKMS9lYc.js","/assets/ComparisonTable-DvqM54aR.js","/assets/Concerns-eqSJmSTR.js","/assets/ConcernsPieces-C61mHQxQ.js","/assets/ContainerBolims-B92Yjjql.js","/assets/ContainerFlow-BKXSiV0q.js","/assets/ContainerTotalsCard-XSdFQ5Qb.js","/assets/Containers-CnUFo7RY.js","/assets/CountStepper-BIMqOPYQ.js","/assets/Daily-Bxd-Nxvw.js","/assets/DataSources-C498cNv_.js","/assets/DataTable-40-UJA2v.js","/assets/DateRangePicker-DP5U8Gtp.js","/assets/DayReportView-C-0_7YXV.js","/assets/DayStepper-CU-mlxwN.js","/assets/DayStrip-BNLxNhKD.js","/assets/DbBackup-MrwiA7-N.js","/assets/Defects-Ud8JwPTP.js","/assets/DemoWorld-CgaKRIrP.js","/assets/DifferenceBreakdown-Npl4v97n.js","/assets/DocAudit-D-9MmB8d.js","/assets/DoneNoteModal-DXhCUZSt.js","/assets/Downtime-Bls3xGKI.js","/assets/Education-BVNhNRPH.js","/assets/EducationGuide-DGVi-s-0.js","/assets/EducationLesson-DoQfIWxs.js","/assets/EmptyState-ygePFv7B.js","/assets/Equipment-CDj45lw5.js","/assets/EquipmentClean-CcoSpmA_.js","/assets/Exam-B3nxf-0V.js","/assets/ExamAdmin-BAcIqQgd.js","/assets/Factories-pLf7OoWj.js","/assets/FactorySelect-C9jyhZGm.js","/assets/Gamification-D53pH2uJ.js","/assets/GroupBadge-B4J380Hj.js","/assets/HeatmapChart-CsF0eENZ.js","/assets/HourlyContainers-QcyAtLyF.js","/assets/HubSettings-BPCWx_jT.js","/assets/HubTaskDetail-B9-Vlvm2.js","/assets/HubTasks-pD1LJxDQ.js","/assets/IdleCell-DQS76q0L.js","/assets/IdleOwners-BHqFw3U_.js","/assets/IdleSolutions-Xq84GS1n.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-BfGcW-Fr.js","/assets/Kelish-lOYnJHTg.js","/assets/Kitchen-CXuPuTaa.js","/assets/KpiBits-CaxWW9On.js","/assets/KpiDeltaCard-DRpl-Vyw.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CN462O70.js","/assets/Layout-ytxsKft-.js","/assets/LeaderAppeal-CzhWf3v1.js","/assets/LeaderDailyTasks-Blo2FLv2.js","/assets/LeaderDayReport-D6i78QeL.js","/assets/LeaderNotCounting-UerLMa9E.js","/assets/LeaderTasksAdmin-DvaSvYsB.js","/assets/LeaderUnitReport-10l1kqG9.js","/assets/Leaderboard-2y5q365q.js","/assets/Leaders-D6qqEJO5.js","/assets/LeadersKpi-BEGsG4d_.js","/assets/Lightbox-y9mYQJxx.js","/assets/LiveOverview-DmPU6Jff.js","/assets/Login-voI1iauj.js","/assets/Logs-zbJk0av6.js","/assets/LostWorkers-D9Ws6xPy.js","/assets/Meter-CSpZXpT3.js","/assets/NotFound-Dc5OVm-r.js","/assets/Notifications-D5dICc-p.js","/assets/NotionTasks-DVS8mNdp.js","/assets/NotionTrackerSettings-BE9tx9Gr.js","/assets/Ontime-CiFPwK8L.js","/assets/OrgChart-CjM1Ues9.js","/assets/Ovens-D4YSps7C.js","/assets/OvensSettings-CT1DeNew.js","/assets/Overview-B1Y9P9LP.js","/assets/OwnerChip-C-qj4Qqp.js","/assets/Pagination-CvM9G4F4.js","/assets/People-1xatWxEt.js","/assets/PerenaladkaFactTable-BvEU8298.js","/assets/Permissions-BwrSByQl.js","/assets/PersonCard-pLac9eL-.js","/assets/PersonTile-CXQVV0aW.js","/assets/PlanFulfillment-DQnG1Udk.js","/assets/Production-DSGiLuxC.js","/assets/ProductionUpload-D_ZftIbK.js","/assets/Profile-IoYKK207.js","/assets/ProfileAvatar-CGhQbYDZ.js","/assets/ProfilesManagement-CwYrY9JB.js","/assets/ProofCamera-C5Axfwem.js","/assets/ProofPhoto-CUOLOBdT.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-vhPgejAW.js","/assets/RawRows-BA9J8nME.js","/assets/Reports-C44fqqxR.js","/assets/RequestStateChip-iUPfM9Nc.js","/assets/RichTextEditor-BDGqrmSe.js","/assets/SaveState-HTHZvLd-.js","/assets/SdPanelSettings-B-FbITcB.js","/assets/SearchInput-CAn0AP4d.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-C7OdFdgp.js","/assets/ShiftDaily-CEZfiUKs.js","/assets/ShiftTimes-Bg_uetdY.js","/assets/SkuDetails-CavanY40.js","/assets/SkuHistory-DGRcHAX6.js","/assets/Skus-D7-C988X.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DWheZGdN.js","/assets/Staff-DKE8iENT.js","/assets/StaffListAtCheck-CQzhiwZe.js","/assets/StatusBadge-Mlab5kZW.js","/assets/StatusBandsModal-DRxKkYna.js","/assets/TargetGoal-5nplgmTv.js","/assets/Targets-ChEtAnN9.js","/assets/TaskerResults-DyY7_yuL.js","/assets/TaskerSettings-DLCF4pwe.js","/assets/Tasks-CvTNN3-N.js","/assets/TechAnalytics-DfWXU-iZ.js","/assets/TechArchive-bK9Qfg4z.js","/assets/TechCells-DvYUQLm_.js","/assets/TechEntry-BX0bl1Fw.js","/assets/TechJournal-ABnGkHaP.js","/assets/TechProblems-DcVGFzLR.js","/assets/TechReport-CZm1vbUI.js","/assets/TechStandards-rRr06PFc.js","/assets/TgProfile-DkDWTu2i.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-D7Fp_uq0.js","/assets/TrelloAnalytics-BF_pTwHV.js","/assets/TrelloSettings-CPqztjGO.js","/assets/TrendChart-Ci2PXXKf.js","/assets/TripleSpeedometer-D_wEjHFR.js","/assets/Trudoyomkost-CadjLEiS.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-BNmYdIIi.js","/assets/UsersManagement-CGcJE2sC.js","/assets/VerifixPage-S53JK5y5.js","/assets/VerifixParity-DNq201lZ.js","/assets/VfxApiMap-Hg9-pgBm.js","/assets/VfxDictionaries-Do5vUL1K.js","/assets/VfxEmployees-C6AUh-qD.js","/assets/VfxHrMoves-Vtl4XZYZ.js","/assets/VfxJobs-Cke95Pu7.js","/assets/VfxPhoto-B_OhW5gk.js","/assets/VfxShifts-DEY09giD.js","/assets/VfxState-oxmDBQ1T.js","/assets/VfxTimebooks-B4-6Umrs.js","/assets/VfxTimesheet-_jKoG6LX.js","/assets/WatchProgress-HMlEQnoR.js","/assets/WebLogin--ByAPxZn.js","/assets/WeightsEditor-DH4KG6F0.js","/assets/WorkersAttendance-ucdTvP5a.js","/assets/WorkersComposition-zbKfYeBB.js","/assets/WorkersMovements-BxtkaLnY.js","/assets/WorkersPage-BFoBemPi.js","/assets/Zagruzka-CXedHn4o.js","/assets/ZagruzkaCell-DM8ZL59n.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-GM8mob43.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DsJ3-lc1.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CvD0J2Tr.js","/assets/broadcastTree-tDoMjpto.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DA5mVuVC.js","/assets/cellMoveRefusal-DtN4Qh9C.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DO1RSM1S.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-B-h6GsGa.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-KEiled5P.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-o381jDRZ.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-WNghcuYj.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CsYT5KVS.css","/assets/index-DFZRJU8h.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-DNlizb-F.js","/assets/kundalik-kaizen-8dNlK6BP.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C1k_Tzev.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CBlwGxex.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BLrQGY-C.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BYrK4qin.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-Dna7kCoZ.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-FhNecTlT.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DgUaMbbR.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Ujq0ZuDo.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DS5OSHzv.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CZ0rHG0B.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-fGjx5894.js","/assets/useMutation-C5aBN4Tw.js","/assets/useOpenParam-DV-cG9Iv.js","/assets/useStatusBands-Bf0flQmQ.js","/assets/useUrlScope-VV19eSkH.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DXdzJPbV.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-Dh6HtPD9.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-BBmRw_5a.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DhTI46zz.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-B746DSCU.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
