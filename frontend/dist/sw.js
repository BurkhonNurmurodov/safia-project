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

const BUILD = "2026-12-24T13:27:17.356Z";
const PRECACHE = ["/","/assets/AdminPage-B9BfQrm2.js","/assets/AdminTabs-BJMr5SUm.js","/assets/AiKeys-CXRLhaAa.js","/assets/AnalysisBoard-B2JwYN2s.js","/assets/ApiAccess-BjX06_Pc.js","/assets/AppLauncher-C646_60N.js","/assets/Arc-Dt6G8zpq.js","/assets/Assessment-DwIer_dr.js","/assets/AssessmentGrade-Y7HpK7KD.js","/assets/AssessmentList-BetxamGM.js","/assets/Assistant-CRlV3zd4.js","/assets/AttendanceCleanup-DCfHQoEs.js","/assets/AttendanceUpload-D1WJysek.js","/assets/AttestSettings-DBSIdE4F.js","/assets/Attestation-ChYNmjef.js","/assets/AuditPhotos-B-0qP7Bt.js","/assets/AuditTable-b0IoOI1K.js","/assets/Audits-SfPQHsMy.js","/assets/BackButton-QvwW8If2.js","/assets/BoardHero-rUb98iwz.js","/assets/BolimsModal-DSxMnEeN.js","/assets/Brak-BXrwqk_u.js","/assets/BrigadirProfile-DKurREQf.js","/assets/BrigadirsKpi-BHFtspwQ.js","/assets/Broadcast-DVQRssWE.js","/assets/BroadcastReceivers-DvYi_Q-G.js","/assets/BroadcastRecord-C5lRG8aq.js","/assets/CatLockNotice-CFFrx_dB.js","/assets/CategoryLegendModal-kfxQ1lej.js","/assets/CellConcerns-TUbSSHkb.js","/assets/CellDetails-Bx1KdNjd.js","/assets/CellFormModal-w7DJCa4C.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-GhMV0KkY.js","/assets/Cells-yThlEohW.js","/assets/ColumnFilter-4MVTroVx.js","/assets/ColumnsPicker-DOwv9Kkr.js","/assets/CommentsModal-DChLTJiM.js","/assets/ComparisonTable-C8VxpOz7.js","/assets/Concerns-jtmJZPBR.js","/assets/ConcernsPieces-NImvnSqY.js","/assets/ConnectClaude-C2cbgney.js","/assets/ContainerBolims-BRJBsBBh.js","/assets/ContainerFlow-Cm2nboa0.js","/assets/ContainerTotalsCard-Bz_jS4_e.js","/assets/Containers-BHIMKiy-.js","/assets/CountStepper-CxJdjTXh.js","/assets/Daily-D-XOvyf2.js","/assets/DataSources-C9oL0Mey.js","/assets/DataTable-DgQxJcTv.js","/assets/DateRangePicker-nxD8pFvo.js","/assets/DayReportView-CivBuu1r.js","/assets/DayStepper-COIXH0tE.js","/assets/DayStrip-DxHEES_3.js","/assets/DbBackup-CM-RQHYR.js","/assets/Defects-BPWA5nBj.js","/assets/DifferenceBreakdown-Fdlw0LKh.js","/assets/DocAudit-CB8JAR-3.js","/assets/DoneNoteModal-BNIy74Jk.js","/assets/Downtime-CxxdPZAh.js","/assets/Education-RyfiY9ZF.js","/assets/EducationGuide-CEgEPgrI.js","/assets/EducationLesson-D1ovQlLL.js","/assets/EmptyState-Qfg1syab.js","/assets/Equipment-COUTI9bZ.js","/assets/EquipmentClean-mv8rHNvD.js","/assets/Exam-dfmA1ZIL.js","/assets/ExamAdmin-vGOUWB-3.js","/assets/Factories-C32t41Rt.js","/assets/FactorySelect-cEI_UZTh.js","/assets/Gamification-BWnt9dYM.js","/assets/GroupBadge-DdVoFCl_.js","/assets/HeatmapChart-4vDkka-Y.js","/assets/HourlyContainers-AQBL1m8U.js","/assets/HubSettings-C6dPXr83.js","/assets/HubTaskDetail-Bw-aEaFA.js","/assets/HubTasks-YMYqRGUH.js","/assets/IdleCell-CejyGj0m.js","/assets/IdleOwners-BVMtJWRZ.js","/assets/IdleSolutions-5gOCXlSE.js","/assets/KPICard-Cqea3Y-M.js","/assets/Kaizen-E_WK1qsP.js","/assets/Kelish-DaUt01it.js","/assets/Kitchen-BiWn25bj.js","/assets/KpiBits-C9DSll8t.js","/assets/KpiDeltaCard-C566yN5_.js","/assets/KruAudits-BC6bRq3L.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-DlIn7EsF.js","/assets/Layout-Cyq09lIy.js","/assets/LeaderAppeal-CnqUDLMn.js","/assets/LeaderDailyTasks-DKMM58an.js","/assets/LeaderDayReport-8xZldXMK.js","/assets/LeaderNotCounting-BByYJHpw.js","/assets/LeaderTasksAdmin-Dq6PFVXL.js","/assets/LeaderUnitReport-BgbLvUQ8.js","/assets/Leaderboard-DrKqPO3M.js","/assets/Leaders-CzFJcxcw.js","/assets/LeadersKpi-BKIji-P-.js","/assets/LessonLabel-DlyO3j2q.js","/assets/Lightbox-BSGnh_FY.js","/assets/LiveOverview-R8d_BzF-.js","/assets/Login-DnH0wyZH.js","/assets/Logs-qzCOmUxo.js","/assets/LostWorkers-ArlQmGIh.js","/assets/MailSettings-CKc2MLgI.js","/assets/Mailing-C2I6iUND.js","/assets/MedCheck-CS6LNX0_.js","/assets/MedToday-DlTyo8yP.js","/assets/MedTrend-CWcM8pO3.js","/assets/Meter-JOgMhajb.js","/assets/NotFound-DbQCsuWX.js","/assets/Notifications-Cf1BvkCE.js","/assets/NotionTasks-C8z5pCUu.js","/assets/NotionTrackerSettings-DdWS8WN4.js","/assets/Ontime-DuM57vMG.js","/assets/OrgChart-DB7glPpY.js","/assets/Ovens-DoTmYeqU.js","/assets/OvensSettings-tEDE5-Fu.js","/assets/Overview-CzIH8TW3.js","/assets/OwnerChip-DO-M6tcU.js","/assets/Pagination-6BYlI3xD.js","/assets/People-DQ_iDXVT.js","/assets/PerenaladkaFactTable-OVVkPcMP.js","/assets/Permissions-Bubf9veL.js","/assets/PersonCard-Giha6Qbs.js","/assets/PersonTests-CwkrQbPr.js","/assets/PersonTile-Dl8J2Utm.js","/assets/PlanFulfillment-DXC-2f7B.js","/assets/PlanRequest-DoL5TY81.js","/assets/PlanRequests-CCuhCNqK.js","/assets/Production-B5XiL8lU.js","/assets/ProductionUpload-lygWCMLY.js","/assets/Profile-Ea6Ad99H.js","/assets/ProfileAvatar-bUJJHgMd.js","/assets/ProfilesManagement-DyosK8rL.js","/assets/ProofCamera-WMY_J84C.js","/assets/ProofPhoto-H1tYtH6N.js","/assets/PublicEducation-CeMEchbA.js","/assets/QtyCell-B2x63D9X.js","/assets/Quality-C_sB2o_m.js","/assets/RawRows-CzkfANNf.js","/assets/Reports-DZ-7zZw-.js","/assets/RequestStateChip-COGGH9gm.js","/assets/RichTextEditor-nawqUj77.js","/assets/RoundTimes-DQF_E2N7.js","/assets/SaveState-BWMVO-Pc.js","/assets/SdPanelSettings-i_EbOStl.js","/assets/SearchInput-DlCae4al.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-LNywA2Uw.js","/assets/ShiftDaily-DigcM3Jl.js","/assets/ShiftTimes--UiS-JIW.js","/assets/SittingWhen-BXiD4i-x.js","/assets/SkuDetails-C3PO6P1K.js","/assets/SkuHistory-BqhcRg_W.js","/assets/Skus-RwBX0zbv.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-B5AQXa4l.js","/assets/Staff-CvD0HqEa.js","/assets/StaffListAtCheck-B-1U2p1w.js","/assets/StatusBadge-B6EK0PSo.js","/assets/StatusBandsModal-SSZDkIgh.js","/assets/TargetGoal-DRVKgC3T.js","/assets/Targets-DDSMcsKG.js","/assets/TaskerResults-8G4vgU3k.js","/assets/TaskerSettings-BJGpyB8Z.js","/assets/Tasks-Bn5U_byb.js","/assets/TechAnalytics-oASvGXtV.js","/assets/TechArchive-CIIkcU8r.js","/assets/TechCells-XM_lx-Dt.js","/assets/TechEntry-D4R6wFB4.js","/assets/TechJournal-BRU8r6Te.js","/assets/TechProblems-CbiBl73d.js","/assets/TechReport-Cu3ETMJ_.js","/assets/TechRooms-BIEUilcM.js","/assets/TechStandards-ddZjcwjZ.js","/assets/TelegramClaude-sY9e8ulv.js","/assets/TestProfiles-DhCjIQdA.js","/assets/TgProfile-BVzkNLSV.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-DiXzsGg4.js","/assets/TranslationsEditor-Dsjp2azk.js","/assets/TrelloAnalytics-Bz7VvFtf.js","/assets/TrelloSettings-5L0UO6l-.js","/assets/TrendChart-BpdqlWlG.js","/assets/TripleSpeedometer-BgagHS_y.js","/assets/Trudoyomkost-n-zxfcuz.js","/assets/UploadDropzone-_Op7k_t3.js","/assets/UsersActivity-BjuXugJ1.js","/assets/UsersManagement-DIrKV7t9.js","/assets/VerifixPage-Dw-vF8ao.js","/assets/VerifixParity-Dm20cH6Q.js","/assets/VfxApiMap-IkpoCUi4.js","/assets/VfxDictionaries-C8Or5OCt.js","/assets/VfxEmployees-DRNOw7WC.js","/assets/VfxHrMoves-DNJm1tEt.js","/assets/VfxJobs-TvLXj-Qp.js","/assets/VfxPhoto-DRmjBjYM.js","/assets/VfxShifts-Di5i2olx.js","/assets/VfxState-Bu8K5hXN.js","/assets/VfxTimebooks-CwHRiBYj.js","/assets/VfxTimesheet-CmBi_zcp.js","/assets/WatchProgress-Ds1czsBb.js","/assets/WebLogin-CfmisRfx.js","/assets/WeightsEditor-CajvKp1E.js","/assets/WorkersAttendance-dtg6Fx62.js","/assets/WorkersComposition-Bb3qwHWZ.js","/assets/WorkersMovements-BaVj7jeY.js","/assets/WorkersPage-DvfGHbkJ.js","/assets/Zagruzka-8xdwLgpU.js","/assets/ZagruzkaCell-DrZA31Lf.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-DSYLmQum.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-B2PaQ1Js.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-7GyTxcVj.js","/assets/broadcastTree-C8nEo3AB.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BWjhN-al.js","/assets/cellMoveRefusal-D8cc3RNK.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-BlC7Ldw5.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BF52rj9U.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-DI2Ff3fP.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CrL1huJX.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CBnIRBCA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-DbxIHPLZ.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-CpW4f0H7.css","/assets/index-DGwo_NjV.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-DYxhnLlf.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CbzEa7FI.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-oQRLR3wj.js","/assets/marks-DPAV6xJf.js","/assets/medShared-Ckl1gmkZ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CjNe_GxH.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BlxIgsVa.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-BWgUTDWT.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Dz8u5efZ.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-CzuefiZg.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DqYIuoxA.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-B9KrblIT.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-CqsoFY6C.js","/assets/useInfiniteQuery-CRB9UX8x.js","/assets/useLeaveGuard-Fdo-w8aK.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-BIv4GlOL.js","/assets/useOpenParam-XtWX5r3J.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-CZYCrFdj.js","/assets/useStatusBands-D2XLeWFZ.js","/assets/useUrlScope-DeO1SgTI.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-CAwz76LM.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-3SiHQiav.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BgU4X1E9.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BurtTYs-.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
