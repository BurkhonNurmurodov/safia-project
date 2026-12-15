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

const BUILD = "2026-12-15T15:14:45.138Z";
const PRECACHE = ["/","/assets/AdminPage-DENlBAVK.js","/assets/AdminTabs-oP8kwOtw.js","/assets/AiKeys-BIW0ORhx.js","/assets/AnalysisBoard-BMbj8xqD.js","/assets/ApiAccess-CXotlH35.js","/assets/AppLauncher-5UJPGWMJ.js","/assets/Arc-BQqT1Jo-.js","/assets/Assessment-DbbUQ3Ur.js","/assets/AssessmentGrade-pGfnWn1k.js","/assets/AssessmentList-BT8hSEBA.js","/assets/Assistant-B6fpuVak.js","/assets/AttendanceCleanup-Dwe6hHFO.js","/assets/AttendanceUpload-D4ZpoUFb.js","/assets/AuditTable-BpN2L_63.js","/assets/Audits-DODW-WMc.js","/assets/BolimsModal-DhG_UTP1.js","/assets/Brak-CzzjzNGc.js","/assets/BrigadirProfile-B43E_4me.js","/assets/BrigadirsKpi-DC8PIQee.js","/assets/Broadcast-BImynPsT.js","/assets/BroadcastReceivers-BQIZ_12k.js","/assets/BroadcastRecord-Ca8JDfL2.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-C43UrkoI.js","/assets/CategoryLegendModal-BvP7I80y.js","/assets/CellConcerns-PgwoJT8x.js","/assets/CellDetails-zVnxlef0.js","/assets/CellFormModal-Ck2zBwYp.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-Bdfkt9RM.js","/assets/Cells-L6QA2kP1.js","/assets/ColumnFilter-URJ0MYcJ.js","/assets/ColumnsPicker-Cg3sloqE.js","/assets/CommentsModal-D7K7y4Tp.js","/assets/ComparisonTable-C-ZmXiSb.js","/assets/Concerns-BBit7sQY.js","/assets/ConcernsPieces-CazJ276F.js","/assets/ContainerBolims-wNWbknLX.js","/assets/ContainerFlow-BQzjeecQ.js","/assets/ContainerTotalsCard-52j2tN0T.js","/assets/Containers-C07BmYZq.js","/assets/CountStepper-BuSqBQIH.js","/assets/Daily-DWrkjlDE.js","/assets/DataSources-BhZkvAIA.js","/assets/DataTable-C7wJX03B.js","/assets/DateRangePicker-BYFY9paV.js","/assets/DayReportView-DFEbaaC5.js","/assets/DayStepper-Brj9K7oX.js","/assets/DayStrip-BLtW6vVg.js","/assets/DbBackup-DfQA7G2S.js","/assets/Defects-BtrbPGVS.js","/assets/DemoWorld-CjLnd_a2.js","/assets/DifferenceBreakdown-8XsCV3NN.js","/assets/DocAudit-Dx6Vl8vn.js","/assets/DoneNoteModal-DM9ig3Td.js","/assets/Downtime-Be63JbZj.js","/assets/Education-BFlBElba.js","/assets/EducationGuide-Dz4q4ZfC.js","/assets/EducationLesson-BJree4Ws.js","/assets/EmptyState-FByfAMWM.js","/assets/Equipment-oxJ0szUb.js","/assets/EquipmentClean-QaqZjoY4.js","/assets/Exam-BCAkF9Hu.js","/assets/ExamAdmin-D8YOdapm.js","/assets/Factories-w4j1Jkwo.js","/assets/FactorySelect-Y3abj3oJ.js","/assets/Gamification-CAXzfyWm.js","/assets/GroupBadge-BBLCVh7S.js","/assets/HeatmapChart-BwJfqsqx.js","/assets/HourlyContainers-DKKSDR5s.js","/assets/HubSettings-yawaiBi0.js","/assets/HubTaskDetail-DTDEOmJm.js","/assets/HubTasks-0lzrcntm.js","/assets/IdleCell-BHWh9OrV.js","/assets/IdleOwners-wUwkUoD3.js","/assets/IdleSolutions-CfzVes4M.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-t_efbhEJ.js","/assets/Kelish-Bp_O2vjQ.js","/assets/Kitchen-N0ZPxvcQ.js","/assets/KpiBits-zTTIYbsL.js","/assets/KpiDeltaCard-C9santUj.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-ID9_nvj3.js","/assets/Layout-DCmcX-rU.js","/assets/LeaderAppeal-Dry2AaAd.js","/assets/LeaderDailyTasks-Ccn1uZwH.js","/assets/LeaderDayReport-D2mxBd4X.js","/assets/LeaderNotCounting-DpmW4psC.js","/assets/LeaderTasksAdmin-BA4qr7P6.js","/assets/LeaderUnitReport-BkeNTEwR.js","/assets/Leaderboard-ByCtz2yA.js","/assets/Leaders-Bc36wPKV.js","/assets/LeadersKpi-DPRuNnb7.js","/assets/Lightbox-RNgM7vBA.js","/assets/LiveOverview-CRJ8T2Sw.js","/assets/Login-91He9YK0.js","/assets/Logs-yVdIA4Vj.js","/assets/LostWorkers-WYWnPu--.js","/assets/Meter-C9eSQlbb.js","/assets/NotFound-BuJmWDGV.js","/assets/Notifications-BksPAh3r.js","/assets/NotionTasks-CQZvOtBn.js","/assets/NotionTrackerSettings-BjJ2dpcZ.js","/assets/Ontime-BJMzmKx3.js","/assets/OrgChart-XCokeOnU.js","/assets/Ovens-D7oLxtIW.js","/assets/OvensSettings-BmivMxbV.js","/assets/Overview-CMOIXV2T.js","/assets/OwnerChip-Cgr7peSK.js","/assets/Pagination-DCCCH6fg.js","/assets/People-Dux9djaA.js","/assets/PerenaladkaFactTable-CfOYuM4a.js","/assets/Permissions-s3yEZP23.js","/assets/PersonCard-DLrg8JWk.js","/assets/PersonTile-dRTtV2XW.js","/assets/PlanFulfillment-DBxQOrAD.js","/assets/Production-B8q7u3XC.js","/assets/ProductionUpload-BdxkY9iA.js","/assets/Profile-CF6TEao4.js","/assets/ProfileAvatar-CiUtuCpt.js","/assets/ProfilesManagement-DIdgoj1M.js","/assets/ProofCamera-DHwN9nIp.js","/assets/ProofPhoto-y_YmDPGr.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-BjET8m0g.js","/assets/RawRows-CX2FJu7C.js","/assets/Reports-DKsgQTbw.js","/assets/RequestStateChip-pjj5jE3o.js","/assets/RichTextEditor-ChHMYStX.js","/assets/SaveState-BxLPzG0g.js","/assets/SdPanelSettings-D_R0XIs0.js","/assets/SearchInput-Dc5rJPuA.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-BvUqvZA5.js","/assets/ShiftDaily-DpxA7oSI.js","/assets/ShiftTimes-HydrGIHL.js","/assets/SkuDetails-DOotCL9S.js","/assets/SkuHistory-DLbRa4Ue.js","/assets/Skus-w5s0UJJY.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-Bze2NXul.js","/assets/Staff-Bi7eSaNc.js","/assets/StaffListAtCheck-DU31Z1WK.js","/assets/StatusBadge-BjlLpW1p.js","/assets/StatusBandsModal-D7dmzN2o.js","/assets/TargetGoal-COBKoIku.js","/assets/Targets-WbAr2eei.js","/assets/TaskerResults-CHwyNmrg.js","/assets/TaskerSettings-DFogFCmb.js","/assets/Tasks-BwTpiiHi.js","/assets/TechAnalytics-BudZ32Vy.js","/assets/TechArchive-CH601DXv.js","/assets/TechCells-DFhGNIe5.js","/assets/TechEntry-DNhtUx5L.js","/assets/TechJournal-CiOfs8F0.js","/assets/TechProblems-CIK6wT63.js","/assets/TechReport-B64GsxsS.js","/assets/TechStandards-r9NSpOey.js","/assets/TgProfile-DA4d1lkL.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-C__yt3xc.js","/assets/TrelloAnalytics-CtVDEh5M.js","/assets/TrelloSettings-CQInfpZK.js","/assets/TrendChart-CcZyHfWa.js","/assets/TripleSpeedometer-BGqZkQrm.js","/assets/Trudoyomkost-BQvsMTIp.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-Cs-TFFv4.js","/assets/UsersManagement-BKF-Rkbj.js","/assets/VerifixPage-B_Yym9Lt.js","/assets/VerifixParity-CWjMowmE.js","/assets/VfxApiMap-C5r7OnKJ.js","/assets/VfxDictionaries-bNYpvgRl.js","/assets/VfxEmployees-JQqHUuvW.js","/assets/VfxHrMoves-BAs5dVH5.js","/assets/VfxJobs-D6yMT3p4.js","/assets/VfxPhoto-Jwf4RA4m.js","/assets/VfxShifts-DIEDHn0n.js","/assets/VfxState-B1AJHwn9.js","/assets/VfxTimebooks-Cm7Y_N6A.js","/assets/VfxTimesheet-COaT7ZIS.js","/assets/WatchProgress-DX1I3IMr.js","/assets/WebLogin-CfWFYnZ_.js","/assets/WeightsEditor-BWX0Gv2o.js","/assets/WorkersAttendance-CVKoaHYv.js","/assets/WorkersComposition-CmzEXu8A.js","/assets/WorkersMovements-BNi0QK6O.js","/assets/WorkersPage-DMF1CwGx.js","/assets/Zagruzka-B___2T5Z.js","/assets/ZagruzkaCell-yJedLH3F.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-D2BYGnbf.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-D1S6TQYw.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-EHWioI2o.js","/assets/broadcastTree-C-MuYtYK.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-j6-RzT5v.js","/assets/cellMoveRefusal-CAa5ElVw.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-B8EYFmxb.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-5nCNaHI4.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Clwh8UTk.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-BsKsoK4h.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-31BPDG3b.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-QpiTz5jg.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CDMLxQ1d.js","/assets/hubTasksShared-DJoweQGm.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-8dU3rDDT.js","/assets/index-BSUi-ZhB.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-SqHK2gV4.js","/assets/kundalik-kaizen-CfBkXq_4.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-B5DuSl-Z.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DtFJvHa9.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DVY-LBMJ.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DMwz7c4P.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-BzyHft8r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DQfKQdx7.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CCt3ZchJ.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-DBNtd3Ah.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-oLM1oFk-.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BFPTioNS.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BQ7psDJy.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DhzewOA8.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DVMBkGfL.js","/assets/useMutation-TSu93UAo.js","/assets/useOpenParam-Co8OUitX.js","/assets/useStatusBands-BVfGJk3n.js","/assets/useUrlScope-fyeacBJp.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-CnBFrR39.js","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CmCMZ68k.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-BfxIm9kf.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-Ccl5gSjj.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CK1O3vqg.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-Dika9GZp.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-D4nZ-Ufv.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BlSFLF_F.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-CnuANJjQ.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
