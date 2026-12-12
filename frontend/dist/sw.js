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

const BUILD = "2026-12-12T09:47:29.322Z";
const PRECACHE = ["/","/assets/AdminPage-C5j-A3Zh.js","/assets/AdminTabs-Cj4AbbCp.js","/assets/AiKeys-aM7q3VPl.js","/assets/AnalysisBoard-Ba6nTzJ9.js","/assets/ApiAccess-C58IpANt.js","/assets/AppLauncher-BKASJdhT.js","/assets/Arc-D8pZQq3p.js","/assets/Assessment-OWDhLH-S.js","/assets/AssessmentGrade-CPj1IQ1H.js","/assets/AssessmentList-K_3GmH3j.js","/assets/Assistant-CDqVxPwC.js","/assets/AttendanceCleanup-CenDay_n.js","/assets/AttendanceUpload-CsqykIFN.js","/assets/AuditTable-DPxGW23p.js","/assets/Audits-B0gF9xmO.js","/assets/BolimsModal-CZOERyJ2.js","/assets/Brak-lNGx9GIC.js","/assets/BrigadirProfile-DjuI3OMs.js","/assets/BrigadirsKpi-Cr436IfX.js","/assets/Broadcast-DyhT8cZ7.js","/assets/BroadcastReceivers-C-CfJFfZ.js","/assets/BroadcastRecord-DD11ih-n.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-DkIBvP1I.js","/assets/CategoryLegendModal-DLV2s1aM.js","/assets/CellConcerns-Dbsv3VXb.js","/assets/CellDetails-Byn3lku5.js","/assets/CellFormModal-CV97Rp3N.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-p6pm5W46.js","/assets/Cells-CA92XIM_.js","/assets/ColumnFilter-QAiC2sUP.js","/assets/ColumnsPicker-jKH5N2Gt.js","/assets/CommentsModal-B6_GxVW_.js","/assets/ComparisonTable-C9Pknr2D.js","/assets/Concerns-BgY1leM5.js","/assets/ConcernsPieces-COjYOvo5.js","/assets/ContainerBolims-BzXwt2bW.js","/assets/ContainerFlow-DRGs0CEK.js","/assets/ContainerTotalsCard-BFLrkhzv.js","/assets/Containers-DVyoU24z.js","/assets/CountStepper-DbPHRi8M.js","/assets/Daily-Bmzmz-j2.js","/assets/DataSources-BWCN_2u0.js","/assets/DataTable-Cl9vVUXK.js","/assets/DateRangePicker-OFGfaO_K.js","/assets/DayReportView-CYB0Ui02.js","/assets/DayStepper-CO-rtMpf.js","/assets/DayStrip-B4Jfr6pJ.js","/assets/DbBackup-DxfHFeyD.js","/assets/Defects-Dg0cbxLq.js","/assets/DemoWorld-Btoj7oJc.js","/assets/DifferenceBreakdown-BLJK8jGc.js","/assets/DocAudit-DgbNJQIJ.js","/assets/DoneNoteModal-C-aJMLp0.js","/assets/Downtime-DDOsGbEX.js","/assets/Education-CjXin1hP.js","/assets/EducationGuide-B3HiQmbU.js","/assets/EducationLesson-BPUwams8.js","/assets/EmptyState-D4ocmliX.js","/assets/Equipment-Q9l5mn05.js","/assets/EquipmentClean-BM5CGQJ4.js","/assets/Exam-BjWQOeKI.js","/assets/ExamAdmin-DTGHKRon.js","/assets/Factories-CKxn2Ml1.js","/assets/FactorySelect-BqD4oWFj.js","/assets/Gamification-D4C3-YId.js","/assets/GroupBadge-B-k_qRke.js","/assets/HeatmapChart-CWZfcrWA.js","/assets/HourlyContainers-D8pvTmvP.js","/assets/HubSettings-CFXg80MM.js","/assets/HubTaskDetail-DmHxvTQW.js","/assets/HubTasks-DiSSMlQ-.js","/assets/IdleCell-BoNGpnTS.js","/assets/IdleOwners-HDACAYT2.js","/assets/IdleSolutions-p8HwJHYr.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-D7ghc9K_.js","/assets/Kelish-BZ4c7ZPh.js","/assets/Kitchen-BEik5fn3.js","/assets/KpiBits-pBS8I2vq.js","/assets/KpiDeltaCard-6K55mPyi.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-D4c_UozJ.js","/assets/Layout-DezvIX1s.js","/assets/LeaderAppeal-BWDJBXuA.js","/assets/LeaderDailyTasks--zp_eJjL.js","/assets/LeaderDayReport-DzTvoQjg.js","/assets/LeaderNotCounting-tBvkU7Es.js","/assets/LeaderTasksAdmin-CWQ3LM3K.js","/assets/LeaderUnitReport-CSGu8an9.js","/assets/Leaderboard-pKuuPxk_.js","/assets/Leaders-BcAO5T9O.js","/assets/LeadersKpi-Dur530mC.js","/assets/Lightbox-VQGQ8-iC.js","/assets/LiveOverview-BqYVm9mW.js","/assets/Login-CArQOrYz.js","/assets/Logs-C8_pCVwF.js","/assets/LostWorkers-BaF2IWmh.js","/assets/Meter-CQNq19M7.js","/assets/NotFound-CM3NA2kQ.js","/assets/Notifications-UYokKpwf.js","/assets/NotionTasks-gBNOOH8g.js","/assets/NotionTrackerSettings-BZNlV7RA.js","/assets/Ontime-D3g5wCnf.js","/assets/OrgChart-B7bt8iqK.js","/assets/Ovens-BSjMYQ0E.js","/assets/OvensSettings-D8g_NF9X.js","/assets/Overview-QLFfK_Gh.js","/assets/OwnerChip-DLRAw67P.js","/assets/Pagination-B7mwJZWa.js","/assets/People-CvW9RCbA.js","/assets/PerenaladkaFactTable-B07wUBG2.js","/assets/Permissions-BTyFVRYH.js","/assets/PersonCard-sA8TxWZZ.js","/assets/PersonTile-Co_0OWzD.js","/assets/PlanFulfillment-CDDZaW0c.js","/assets/Production-F7C_lCAq.js","/assets/ProductionUpload-DQKMKTZG.js","/assets/Profile-C7rEZtFF.js","/assets/ProfileAvatar-BmmscIYD.js","/assets/ProfilesManagement-ebYAHOYs.js","/assets/ProofCamera-DG9mI4yX.js","/assets/ProofPhoto-DK8naz0I.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BaXg2nhF.js","/assets/RawRows-BGOOgOHH.js","/assets/Reports-CFcb2IuR.js","/assets/RequestStateChip-1ZZsR6qy.js","/assets/RichTextEditor-C7lig4WA.js","/assets/SaveState-KLwXgF6M.js","/assets/SdPanelSettings-DSsrrVqf.js","/assets/SearchInput-D90uCZvP.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-oaP-4JpS.js","/assets/ShiftDaily-DJg5xxfH.js","/assets/ShiftTimes-DaujpWVH.js","/assets/SkuDetails-CSvD-DOW.js","/assets/SkuHistory-BFfFgHUI.js","/assets/Skus-BDFd4HoM.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-N-n9LNbT.js","/assets/Staff-pA7mzLPl.js","/assets/StaffListAtCheck-B6BBsyNb.js","/assets/StatusBadge-Cz0mzG5i.js","/assets/StatusBandsModal-9rBzu6K4.js","/assets/TargetGoal-iT7SzAnr.js","/assets/Targets-CZVj88jz.js","/assets/TaskerResults-DlVhKCll.js","/assets/TaskerSettings-ycKaoFwo.js","/assets/Tasks-Ce4sLQcE.js","/assets/TechAnalytics-DnEYQxIe.js","/assets/TechArchive-WKLUNkJ2.js","/assets/TechCells-Ct3R3vU9.js","/assets/TechEntry-CvcGyGDJ.js","/assets/TechJournal-B1IElX_k.js","/assets/TechProblems-DFG9W5K8.js","/assets/TechReport-CZftXjWR.js","/assets/TechStandards-wJVxUrW_.js","/assets/TgProfile-D1ciFsZO.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-BXhfOFAn.js","/assets/TrelloAnalytics-DcHWj0_Q.js","/assets/TrelloSettings-CNu6fXFr.js","/assets/TrendChart-DW47z8R2.js","/assets/TripleSpeedometer-CqtdnoQo.js","/assets/Trudoyomkost-lLIOl-k2.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-7HIX7r77.js","/assets/UsersManagement-HQWY6jGp.js","/assets/VerifixPage-CL4ZHQx6.js","/assets/VerifixParity-C6LFobib.js","/assets/VfxApiMap-Ds-dqkOJ.js","/assets/VfxDictionaries-DBdLnB8_.js","/assets/VfxEmployees-bupzrh17.js","/assets/VfxHrMoves-C6HRNZjJ.js","/assets/VfxJobs-D4glH-_C.js","/assets/VfxPhoto-CBxXpmoZ.js","/assets/VfxShifts-B3AmsC3Y.js","/assets/VfxState-D9qTmgdk.js","/assets/VfxTimebooks-CAxig11r.js","/assets/VfxTimesheet-DianvImH.js","/assets/WatchProgress-DhTaibT0.js","/assets/WebLogin-B4O83WvQ.js","/assets/WeightsEditor-BsD4C1GU.js","/assets/WorkersAttendance-D6g5GCbT.js","/assets/WorkersComposition-Df1cdrI0.js","/assets/WorkersMovements-DyxIh3of.js","/assets/WorkersPage-C1bGG8tx.js","/assets/Zagruzka-CBUZSs5x.js","/assets/ZagruzkaCell-BN5z0cU3.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-XvHv0V48.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-D_U2S5wF.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BPcw5QTF.js","/assets/broadcastTree-FsI8LWWS.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CL5faNSY.js","/assets/cellMoveRefusal-DfYFB3hh.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CPLs74IB.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Bd-AcV0Y.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-BwLjOXR_.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DN_cBrN7.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-96kqqu59.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CsYT5KVS.css","/assets/index-D5-m9Sew.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-oQn7XzR-.js","/assets/kundalik-kaizen-qNXGad8n.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CFt3B0VP.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-Cc3wFWBS.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CWOoY_mj.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CPk-h9Rn.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-DpGpeE_k.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-VqNVl14p.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CfJXGXCV.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CAu26rcW.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BxP6-I6J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D1BvuGgy.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-D4quumMe.js","/assets/useMutation-D5KeL6Xs.js","/assets/useOpenParam-zELhZKfm.js","/assets/useStatusBands-CFH39xjl.js","/assets/useUrlScope-BUQShSs0.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-B-5mmEkC.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-DtMCbWFw.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-BuvVG94L.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BkTghWg7.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-DtuyhQ5Y.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
