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

const BUILD = "2026-12-11T06:07:57.936Z";
const PRECACHE = ["/","/assets/AdminPage-CibLHCbA.js","/assets/AdminTabs-N86PnhnZ.js","/assets/AiKeys-DbgYEJeO.js","/assets/AnalysisBoard-DLjlgEI0.js","/assets/ApiAccess-vRkTvvnE.js","/assets/AppLauncher-Be9aNKV2.js","/assets/Arc-dqPFBIS8.js","/assets/Assessment-D2u-y4J0.js","/assets/AssessmentGrade-C56s5zek.js","/assets/AssessmentList-DQpHrZgM.js","/assets/Assistant-Mt--C5OB.js","/assets/AttendanceCleanup-C4ncYo7N.js","/assets/AttendanceUpload-5mj5tGms.js","/assets/AuditTable-DfqcqYxJ.js","/assets/Audits-D817mYJi.js","/assets/BolimsModal-DOkDzSOt.js","/assets/Brak-CnjRD-EM.js","/assets/BrigadirProfile-DUh0mklq.js","/assets/BrigadirsKpi-BZZa3j-n.js","/assets/Broadcast-By5v7IDJ.js","/assets/BroadcastReceivers-BU5N50A2.js","/assets/BroadcastRecord-D_KL2Nf0.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-BhCp43iA.js","/assets/CategoryLegendModal-C0VldwY8.js","/assets/CellConcerns-CUoh1iJA.js","/assets/CellDetails-B4Zy-JA5.js","/assets/CellFormModal-C2aohKc8.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-ZK9CGefQ.js","/assets/Cells-DPufCfjs.js","/assets/ColumnFilter-UsZA8oq9.js","/assets/ColumnsPicker-CqlECu-F.js","/assets/CommentsModal-CbPcNVsm.js","/assets/ComparisonTable-RoWER5Xv.js","/assets/Concerns-CKPbPJjS.js","/assets/ConcernsPieces-Cs3_z92s.js","/assets/ContainerBolims-D8o6j9WI.js","/assets/ContainerFlow-CtsD8-x8.js","/assets/ContainerTotalsCard-BOVOaKAS.js","/assets/Containers-B914OsVU.js","/assets/CountStepper-DgjgpnK6.js","/assets/Daily-DTptNvbG.js","/assets/DataSources-DybPBLzr.js","/assets/DataTable-BAVhO_gI.js","/assets/DateRangePicker-DvVaiLDw.js","/assets/DayReportView-NjqZsavi.js","/assets/DayStepper-Cn4TbI-z.js","/assets/DayStrip-BvpjP9cY.js","/assets/DbBackup-CwO-pb_G.js","/assets/Defects-B3PzUh63.js","/assets/DemoWorld-04iNRMZu.js","/assets/DifferenceBreakdown-UcY0JZBe.js","/assets/DocAudit-b3vJC0pj.js","/assets/DoneNoteModal-D-mYUuBs.js","/assets/Downtime-8v6oTWXF.js","/assets/Education-DaMKqYbe.js","/assets/EducationGuide-CF2CBDQs.js","/assets/EducationLesson-B6E_uwNi.js","/assets/EmptyState-unBJ8gML.js","/assets/Equipment-D6pRKNY5.js","/assets/EquipmentClean-DjG_aGSr.js","/assets/Exam-B-pDaPGl.js","/assets/ExamAdmin-HjjO1x30.js","/assets/Factories-BUb9lfDo.js","/assets/FactorySelect-B8Z40Y-H.js","/assets/Gamification-BdlOzOdj.js","/assets/GroupBadge-BOGXx1io.js","/assets/HeatmapChart-C7hayrnV.js","/assets/HourlyContainers-CuqzZAXg.js","/assets/HubSettings-BgZCsIRn.js","/assets/HubTaskDetail-COQs2DCw.js","/assets/HubTasks-DlMVFVVW.js","/assets/IdleCell-CF4_UjP7.js","/assets/IdleOwners-DXPzf3Zq.js","/assets/IdleSolutions-BxnC7MZT.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-BVfNPCkJ.js","/assets/Kelish-B6YTNy7N.js","/assets/Kitchen-D4LOoKA5.js","/assets/KpiBits-BQD3OKPh.js","/assets/KpiDeltaCard-BtblcJ_Y.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-CZyE_P_s.js","/assets/Layout-D2xxQAcg.js","/assets/LeaderAppeal-BCe2LAUo.js","/assets/LeaderDailyTasks-VLfwWWu1.js","/assets/LeaderDayReport-CkCdNMxi.js","/assets/LeaderNotCounting-MiHo0Qtr.js","/assets/LeaderTasksAdmin-DNusZfH0.js","/assets/LeaderUnitReport-3Il4A7Os.js","/assets/Leaderboard-Ogx7PhF2.js","/assets/Leaders-D-BC2Lzz.js","/assets/LeadersKpi-DTMBSf2j.js","/assets/Lightbox-Cjem9pAa.js","/assets/LiveOverview-DlewDqmA.js","/assets/Login-CpgkqBY9.js","/assets/Logs-IC0Et-0U.js","/assets/LostWorkers-BaC40r_p.js","/assets/Meter-B9d5le_U.js","/assets/NotFound-N9_OMv6a.js","/assets/Notifications-Bwsb8Qvc.js","/assets/NotionTasks-lMjPZX81.js","/assets/NotionTrackerSettings-CFFPu-pk.js","/assets/Ontime-B8YUghSV.js","/assets/OrgChart-BUbqdS2c.js","/assets/Ovens-CEuoqFi9.js","/assets/OvensSettings-B9YaBMg9.js","/assets/Overview-cJxYDFT9.js","/assets/OwnerChip-BAQ0y25r.js","/assets/Pagination-h-vaShQa.js","/assets/People-BtQRy4wV.js","/assets/PerenaladkaFactTable-C3mM0qmN.js","/assets/Permissions-B43cxM_0.js","/assets/PersonCard-BZEUk8au.js","/assets/PersonTile-4hhkfx3e.js","/assets/PlanFulfillment-D4ozvhYh.js","/assets/Production-Bw1kwgCz.js","/assets/ProductionUpload-BZ6LD0Pn.js","/assets/Profile-BR6hew4c.js","/assets/ProfileAvatar-BMJiLqe7.js","/assets/ProfilesManagement-CG1ki9ey.js","/assets/ProofCamera-BpQJS-xD.js","/assets/ProofPhoto-Cg1s_Dqy.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-B2chBNQa.js","/assets/RawRows-CGcdw9ff.js","/assets/Reports-DBZu0hcB.js","/assets/RequestStateChip-Bg15L2__.js","/assets/RichTextEditor-CvsPpmNM.js","/assets/SaveState-XOTV1oWp.js","/assets/SdPanelSettings-C_pvb7Ct.js","/assets/SearchInput-Dy16oeoy.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-BIIuo3Dj.js","/assets/ShiftDaily-kkjbqdBp.js","/assets/ShiftTimes-A7rlRUbx.js","/assets/SkuDetails-GFjSzpXx.js","/assets/SkuHistory-Blu--PEW.js","/assets/Skus-PkCehIKT.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DuzidcE-.js","/assets/Staff-D7aNpLu-.js","/assets/StaffListAtCheck-DeSxRdud.js","/assets/StatusBadge-BsK-w9Rw.js","/assets/StatusBandsModal-Br68lwp3.js","/assets/TargetGoal-BDTb4uUj.js","/assets/Targets-Dm8LZP-5.js","/assets/TaskerResults-DxBe0lE3.js","/assets/TaskerSettings-KBcyONsL.js","/assets/Tasks-DNyC506p.js","/assets/TechAnalytics-DHcI9TmI.js","/assets/TechArchive-D7iGwUBR.js","/assets/TechCells-C7KYkZ4S.js","/assets/TechEntry-D6ikocCR.js","/assets/TechJournal-BzEyNPE-.js","/assets/TechProblems-CL7SuUe6.js","/assets/TechReport-Bn0e9olV.js","/assets/TechStandards-D2u3caJq.js","/assets/TgProfile-5eEQND0E.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-Cah907by.js","/assets/TrelloAnalytics-C1AW7CQ0.js","/assets/TrelloSettings-C0Frb_JH.js","/assets/TrendChart-B2uwdFz4.js","/assets/TripleSpeedometer-PHbpXajK.js","/assets/Trudoyomkost-CM9LmJVY.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-CptM4ZYc.js","/assets/UsersManagement-D25DjBaU.js","/assets/VerifixPage-D31IwPt_.js","/assets/VerifixParity-eLrEuBzO.js","/assets/VfxApiMap-B97JHYmB.js","/assets/VfxDictionaries-Asc0QF4p.js","/assets/VfxEmployees-CjkyTUF1.js","/assets/VfxHrMoves-Bjmm1GDd.js","/assets/VfxJobs-DFvHbl21.js","/assets/VfxPhoto-Kx2L9Led.js","/assets/VfxShifts-BZRQvuV1.js","/assets/VfxState-hQN4-ll2.js","/assets/VfxTimebooks-BWplW2pB.js","/assets/VfxTimesheet-C7V2ct9_.js","/assets/WatchProgress-Czd6trQ5.js","/assets/WebLogin-DWrx93yK.js","/assets/WorkersAttendance-De1FDI6q.js","/assets/WorkersComposition-x8SDFJtA.js","/assets/WorkersMovements-zpJEYppD.js","/assets/WorkersPage-dU7bfBsC.js","/assets/Zagruzka-CfDjHEnm.js","/assets/ZagruzkaCell-D1bhoPrk.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-2UrmvXkt.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DgB7wKg9.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-TZeIz7zE.js","/assets/broadcastTree-DVYuU6JM.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-TyiGLqps.js","/assets/cellMoveRefusal-Dw9OOqSC.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DYlU1Mk4.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-B-h6GsGa.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-CZMCrCHK.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-SvIis-Qy.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-DbqQfGpr.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-B28GICX1.js","/assets/index-CsYT5KVS.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-rNc-NkfG.js","/assets/kundalik-kaizen-DdzigVDe.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CygKp5mk.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DXT_1VUO.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-71Ixr7GG.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Ded54lMd.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-BnIZovPo.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-FhNecTlT.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BTBp-RnL.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-mr-duk8n.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DS5OSHzv.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CWdAwkxH.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CY0waNP1.js","/assets/useMutation-Baxj63j-.js","/assets/useOpenParam-yp55DYns.js","/assets/useStatusBands-yICjMgZO.js","/assets/useUrlScope-OtAx6Sui.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DXdzJPbV.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-Dh6HtPD9.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-fARu4rX3.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BtmJkZwZ.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-Bd483ng3.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
