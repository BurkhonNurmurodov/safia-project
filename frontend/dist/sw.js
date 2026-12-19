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

const BUILD = "2026-12-19T11:05:46.782Z";
const PRECACHE = ["/","/assets/AdminPage-Bdhdq1CR.js","/assets/AdminTabs-M4BIBa2R.js","/assets/AiKeys-Fzt1VhBW.js","/assets/AnalysisBoard-CcDLvYR2.js","/assets/ApiAccess-D1SDs3Ar.js","/assets/AppLauncher-Sbi2Qa14.js","/assets/Arc-DSLmWkoP.js","/assets/Assessment-6m4Nv9xv.js","/assets/AssessmentGrade-Drguc3Md.js","/assets/AssessmentList-DIhIqLGj.js","/assets/Assistant-DB3C19MT.js","/assets/AttendanceCleanup-B71u8kIM.js","/assets/AttendanceUpload-BHO4G_wT.js","/assets/AttestSettings-CllQrWTw.js","/assets/AuditPhotos-DDFUs9gT.js","/assets/AuditTable-CKsQUUWB.js","/assets/Audits-DbqFnxGg.js","/assets/BackButton-B_9u-Sd-.js","/assets/BoardHero-DEiDojB-.js","/assets/BolimsModal-BO6voBqv.js","/assets/Brak-Bno033zs.js","/assets/BrigadirProfile-PIoFmBlw.js","/assets/BrigadirsKpi-D1N2D3Md.js","/assets/Broadcast-DCPzxmWQ.js","/assets/BroadcastReceivers-OnBiOXLu.js","/assets/BroadcastRecord-Db6pnq1C.js","/assets/CatLockNotice-wp3DtBVE.js","/assets/CategoryLegendModal-B4MqATwI.js","/assets/CellConcerns-B_GQHxPi.js","/assets/CellDetails-CNedvLeY.js","/assets/CellFormModal-BwUn28C5.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-DLJZEngI.js","/assets/Cells-Sk11GIKs.js","/assets/ColumnFilter-BgZ_8rmp.js","/assets/ColumnsPicker-CXWYEcio.js","/assets/CommentsModal-DAznFg4K.js","/assets/ComparisonTable-D-wx0gjV.js","/assets/Concerns-spRvyO5_.js","/assets/ConcernsPieces-CY20japK.js","/assets/ConnectClaude-LtQTG359.js","/assets/ContainerBolims-C6ugLmG4.js","/assets/ContainerFlow-CN2p4Cs3.js","/assets/ContainerTotalsCard-DBJ3zlSN.js","/assets/Containers-ChKz--O1.js","/assets/CountStepper-CowQkqrp.js","/assets/Daily-6Vj4Rvat.js","/assets/DataSources-BCDZf6Md.js","/assets/DataTable-YM_PMtwj.js","/assets/DateRangePicker-C9vZ1rYO.js","/assets/DayReportView-C_2XzTwW.js","/assets/DayStepper-CaLW8MT1.js","/assets/DayStrip-z7G4BYqE.js","/assets/DbBackup-D9gg-BxC.js","/assets/Defects-DrZ52GtG.js","/assets/DifferenceBreakdown-vK5a834n.js","/assets/DocAudit-kFdEw5GK.js","/assets/DoneNoteModal-5WoW9tNF.js","/assets/Downtime-0hQsI5Ja.js","/assets/Education-CqHB49Pj.js","/assets/EducationGuide-BfI77uVl.js","/assets/EducationLesson-DIV6Pdep.js","/assets/EmptyState-Cz5Md0ZF.js","/assets/Equipment-BzdVNhea.js","/assets/EquipmentClean-WxokPvfv.js","/assets/Exam-B6X_04PQ.js","/assets/ExamAdmin-CrzvNZed.js","/assets/Factories-LfGR940k.js","/assets/FactorySelect-CTiC_-8O.js","/assets/Gamification-BMYGC43C.js","/assets/GroupBadge-B8ak-rwK.js","/assets/HeatmapChart-DBhjGwuk.js","/assets/HourlyContainers-BSiFeth6.js","/assets/HubSettings-C8uZJJYK.js","/assets/HubTaskDetail-mkjySt2v.js","/assets/HubTasks-BbYeqguI.js","/assets/IdleCell-gwnTMA0H.js","/assets/IdleOwners-D502UR64.js","/assets/IdleSolutions-CVMOnXtZ.js","/assets/KPICard-C_S64V9X.js","/assets/Kaizen-pnkWJ8ou.js","/assets/Kelish-C615vLcM.js","/assets/Kitchen-DPiU4QCb.js","/assets/KpiBits-DhJM2vPA.js","/assets/KpiDeltaCard-fgeaNYdf.js","/assets/KruAudits-DzZo2qkl.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-DsMWOkAJ.js","/assets/Layout-DXJX20a_.js","/assets/LeaderAppeal-B7z8N1_N.js","/assets/LeaderDailyTasks-CthTwmsg.js","/assets/LeaderDayReport-zuE0dZCe.js","/assets/LeaderNotCounting-CDwhXAa1.js","/assets/LeaderTasksAdmin-DtyvE_ci.js","/assets/LeaderUnitReport-CI0naEcA.js","/assets/Leaderboard-Djsou3Cv.js","/assets/Leaders-Dt6gpuk2.js","/assets/LeadersKpi-MRVXthbY.js","/assets/Lightbox-xXkKT1Gq.js","/assets/LiveOverview-BymY04nU.js","/assets/Login-CaVFvQfO.js","/assets/Logs-Dvx9mCIQ.js","/assets/LostWorkers-tkvnx3jd.js","/assets/Meter-UUdstaC0.js","/assets/NotFound-Co1jDOvj.js","/assets/Notifications-BsSCSqMC.js","/assets/NotionTasks-L5TRNY5I.js","/assets/NotionTrackerSettings-Coi40eww.js","/assets/Ontime-mK6f18Kt.js","/assets/OrgChart-D6Gyv30C.js","/assets/Ovens-H_Goj0YG.js","/assets/OvensSettings-BfB6zXmJ.js","/assets/Overview-BR9DGnyN.js","/assets/OwnerChip-DEz73X9_.js","/assets/Pagination-CwU7Q3z_.js","/assets/People-Df8wK3Bn.js","/assets/PerenaladkaFactTable-DIMByOQe.js","/assets/Permissions-CwJAN7H3.js","/assets/PersonCard-D8F4wAPS.js","/assets/PersonTile-8ov1lZsl.js","/assets/PlanFulfillment-Br_VITNS.js","/assets/Production-Btp5M1pZ.js","/assets/ProductionUpload-DAnS2Rsb.js","/assets/Profile-v4HzZWeZ.js","/assets/ProfileAvatar-DbDkDKTG.js","/assets/ProfilesManagement-DTqvcKl-.js","/assets/ProofCamera-BTtHWIuR.js","/assets/ProofPhoto-DupdFFSb.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-C15Kl5cn.js","/assets/RawRows-ChjBp49s.js","/assets/Reports-BLccDcDM.js","/assets/RequestStateChip-Bs2dBpgd.js","/assets/RichTextEditor-BtqL99Fe.js","/assets/RoundTimes-DeoRV6aX.js","/assets/SaveState-qZbzMndf.js","/assets/SdPanelSettings-C4CTwSZ1.js","/assets/SearchInput-B-QWR_OA.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-oDq4qTsi.js","/assets/ShiftDaily-CabGBk1w.js","/assets/ShiftTimes-CstiCmVr.js","/assets/SkuDetails-COmF26Ca.js","/assets/SkuHistory-Dt59Nq2v.js","/assets/Skus-DUGPFRBR.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-rRbYMiP3.js","/assets/Staff-sfzcbSX5.js","/assets/StaffListAtCheck-BWqhsEyF.js","/assets/StatusBadge-Bpi4EtCU.js","/assets/StatusBandsModal-DqppZzsV.js","/assets/TargetGoal-CSA16MOH.js","/assets/Targets-szRtJQCs.js","/assets/TaskerResults-BuCpfJXN.js","/assets/TaskerSettings-BuUY88Ww.js","/assets/Tasks-BBB-pj6H.js","/assets/TechAnalytics-B11IDcDK.js","/assets/TechArchive-CPkDWCHd.js","/assets/TechCells-RW_8o89p.js","/assets/TechEntry-O25v4_xT.js","/assets/TechJournal-BdbtznyG.js","/assets/TechProblems-7Y7me8uh.js","/assets/TechReport-B1ne4z-A.js","/assets/TechRooms-BAs3QJd6.js","/assets/TechStandards-D2GQi8K3.js","/assets/TelegramClaude-NydY9qtv.js","/assets/TestProfiles-09iHBAqU.js","/assets/TgProfile-DKlZPiaM.js","/assets/TimeWheelPicker-Ck9iMh3Z.js","/assets/Tooltip-Sw2cj1vI.js","/assets/TranslationsEditor-C4qgJli3.js","/assets/TrelloAnalytics-CnFR3qdb.js","/assets/TrelloSettings-VFN4hKCL.js","/assets/TrendChart-DdicnHn7.js","/assets/TripleSpeedometer-DnLm6qKs.js","/assets/Trudoyomkost-ovxwBTnt.js","/assets/UploadDropzone-a8i-c82y.js","/assets/UsersActivity-y1WpyVJP.js","/assets/UsersManagement-Dn7O9ekB.js","/assets/VerifixPage-D1JhQeyg.js","/assets/VerifixParity-CXQNW-VX.js","/assets/VfxApiMap-COhKK2x6.js","/assets/VfxDictionaries-DkMzxk4t.js","/assets/VfxEmployees-gfOYTTMl.js","/assets/VfxHrMoves-BOOs63Sy.js","/assets/VfxJobs-XH8Z3DcE.js","/assets/VfxPhoto-i4nbJwR6.js","/assets/VfxShifts-DcUtFkV2.js","/assets/VfxState-BfHiIqvk.js","/assets/VfxTimebooks-DVpohzpT.js","/assets/VfxTimesheet-CeoXYjtB.js","/assets/WatchProgress-DD0GEQts.js","/assets/WebLogin-D5IFCZnH.js","/assets/WeightsEditor-AtlqVRxU.js","/assets/WorkersAttendance-CeaVlwiP.js","/assets/WorkersComposition-BZvom_9R.js","/assets/WorkersMovements-VY9RGr0z.js","/assets/WorkersPage-DkQQOQXH.js","/assets/Zagruzka-n9Bs9qHu.js","/assets/ZagruzkaCell-C3945IJY.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CA4wmCug.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-r4yJ7gmw.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DnEZN0aU.js","/assets/attest-U3cnQwlo.jpg","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BIvNg_L-.js","/assets/broadcastTree-D0zAI53t.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-C1p-012A.js","/assets/cellMoveRefusal-DExB-m9X.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-DA2JK_XC.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C9xiWZL2.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-ZVLKDUqd.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-1z6CiQY5.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-C07aQoOU.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-DkeWCkFG.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BpeYZ4MR.js","/assets/index-TE5SFyqZ.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-C7N4jNhg.js","/assets/kundalik-kaizen-DoHLR78c.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BXdkiuPd.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-idZF3Wdh.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-1vZR3Ilj.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Dvp4u4ZM.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-GmJuOaiB.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-D6NHDdve.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-rIM_khBr.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-h1rX3jY5.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DFNcYKgr.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CO6xPM3X.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CIMAiFM4.js","/assets/useMutation-DBXUxToM.js","/assets/useOpenParam-BruPHMx-.js","/assets/useStatusBands-BbLKs0n7.js","/assets/useUrlScope-p21jfXFo.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-oknxQSr0.js","/assets/uz_cyrl-DixMEjQ7.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-D3GQ9f0s.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Bhyfl1T1.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-wmOL3IAB.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
