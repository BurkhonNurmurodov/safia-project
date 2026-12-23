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

const BUILD = "2026-12-23T14:12:18.528Z";
const PRECACHE = ["/","/assets/AdminPage-DABB1ng5.js","/assets/AdminTabs-CV_USq2v.js","/assets/AiKeys-n5j-SPCe.js","/assets/AnalysisBoard-CBqsbGT6.js","/assets/ApiAccess-BrEP4deU.js","/assets/AppLauncher-BL-zTkD4.js","/assets/Arc-D_41uvbu.js","/assets/Assessment-BV-Ot5u1.js","/assets/AssessmentGrade-DBH2wnzT.js","/assets/AssessmentList-BhxPmNdT.js","/assets/Assistant-Dctxqd-K.js","/assets/AttendanceCleanup-DxtvmVf3.js","/assets/AttendanceUpload-eUyHCgoe.js","/assets/AttestSettings-nurh6pl2.js","/assets/Attestation-S6i7DLTI.js","/assets/AuditPhotos-DJhM0IZA.js","/assets/AuditTable-UFBwE_zc.js","/assets/Audits-kpu2gnvo.js","/assets/BackButton-BbTx1cWX.js","/assets/BoardHero-BLi3sXIg.js","/assets/BolimsModal-BlElAck9.js","/assets/Brak-BZBOVJql.js","/assets/BrigadirProfile-DKCcWZWh.js","/assets/BrigadirsKpi-CCL25k-G.js","/assets/Broadcast-D2KTxFmc.js","/assets/BroadcastReceivers-DKDNlB1F.js","/assets/BroadcastRecord-Czd8ZLzU.js","/assets/CatLockNotice-D2NOPuI8.js","/assets/CategoryLegendModal-CqNM_eDI.js","/assets/CellConcerns-Bb2WvogE.js","/assets/CellDetails-CCUE3xOu.js","/assets/CellFormModal-JSAPbvGx.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-esoX_Mei.js","/assets/Cells-BP1OvQ-p.js","/assets/ColumnFilter-tPz2XBJz.js","/assets/ColumnsPicker-CqFpZwwv.js","/assets/CommentsModal-CeQizFp9.js","/assets/ComparisonTable-Dh2OOSSJ.js","/assets/Concerns-B8h8mMWy.js","/assets/ConcernsPieces-BmrplZS1.js","/assets/ConnectClaude-CHB1Ol5r.js","/assets/ContainerBolims-DCgBKjvC.js","/assets/ContainerFlow-DS9F8KWo.js","/assets/ContainerTotalsCard-C5GGtK1a.js","/assets/Containers-CY41fkRq.js","/assets/CountStepper-ZJT742S3.js","/assets/Daily-CI4Pkq_E.js","/assets/DataSources-uKuHGRp8.js","/assets/DataTable-Y1dY7SUx.js","/assets/DateRangePicker-DqxxRW2C.js","/assets/DayReportView-CSXhaxQg.js","/assets/DayStepper-BmtYfqnd.js","/assets/DayStrip-DH98DYcF.js","/assets/DbBackup-DUT1APy7.js","/assets/Defects-BU6c6MbZ.js","/assets/DifferenceBreakdown-b5TO-TXM.js","/assets/DocAudit-CITYxinL.js","/assets/DoneNoteModal-Oxkmf6wJ.js","/assets/Downtime-Bv2iK5Bw.js","/assets/Education-B8YkFSNK.js","/assets/EducationGuide-BPNHe7NK.js","/assets/EducationLesson-BZm3ygro.js","/assets/EmptyState-DXKcMXay.js","/assets/Equipment-VK97xmel.js","/assets/EquipmentClean-CQT1EM6D.js","/assets/Exam-D8xWIwBx.js","/assets/ExamAdmin-DlqRl_nP.js","/assets/Factories-BjHBBV_m.js","/assets/FactorySelect-BMnIAUuJ.js","/assets/Gamification-BzmtXgsx.js","/assets/GroupBadge-BP2q4a3x.js","/assets/HeatmapChart-BylVQEFb.js","/assets/HourlyContainers-pwSFyQZO.js","/assets/HubSettings-DKEA1foP.js","/assets/HubTaskDetail-De28Z1z3.js","/assets/HubTasks-Cj-ssUeW.js","/assets/IdleCell-CkyuNoFm.js","/assets/IdleOwners-CTHcjQn7.js","/assets/IdleSolutions-D2DpXO9u.js","/assets/KPICard-DVuOWfzd.js","/assets/Kaizen-BCRCXMNc.js","/assets/Kelish-DfEjp9qA.js","/assets/Kitchen-CJ239-B5.js","/assets/KpiBits-D9bsVTrL.js","/assets/KpiDeltaCard-B8SXhO83.js","/assets/KruAudits-CWnGP-Aw.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-UKctb9QL.js","/assets/Layout-CylAUMgo.js","/assets/LeaderAppeal-XC5mfX5i.js","/assets/LeaderDailyTasks-CfYiXg6n.js","/assets/LeaderDayReport-Bh9pxKT8.js","/assets/LeaderNotCounting-AYIaXmg_.js","/assets/LeaderTasksAdmin-DlckMDfV.js","/assets/LeaderUnitReport-DzhEsJN-.js","/assets/Leaderboard-B81yP0OQ.js","/assets/Leaders-Cs5Rd6J4.js","/assets/LeadersKpi-BljaxDrv.js","/assets/LessonLabel-DFSQH7OJ.js","/assets/Lightbox-BU7BE4Aw.js","/assets/LiveOverview-CiINlGDQ.js","/assets/Login-CXPgOniE.js","/assets/Logs-uVBQpeRq.js","/assets/LostWorkers-B2zc5N54.js","/assets/MailSettings-CWctEWaH.js","/assets/Mailing-Dp3XkO74.js","/assets/MedCheck-DH36-g0y.js","/assets/MedToday-ByYmarcn.js","/assets/MedTrend-C9LL9CR7.js","/assets/Meter-BYqL5LyM.js","/assets/NotFound-DUFp84Nz.js","/assets/Notifications-BVZrCJMx.js","/assets/NotionTasks-Hk3apTK9.js","/assets/NotionTrackerSettings-xLFlIACo.js","/assets/Ontime-DlPhCteY.js","/assets/OrgChart-CxffXoNK.js","/assets/Ovens-BfY-7-IW.js","/assets/OvensSettings-D7PP9rSb.js","/assets/Overview-BsfNUr4q.js","/assets/OwnerChip-BO5NTdw6.js","/assets/Pagination-D4W3it7N.js","/assets/People-DVaF5czX.js","/assets/PerenaladkaFactTable-DI-A60mn.js","/assets/Permissions-CBJdnFUD.js","/assets/PersonCard-C8WIad6j.js","/assets/PersonTests-Ds0zddCT.js","/assets/PersonTile-DMYF11BJ.js","/assets/PlanFulfillment-lX1RPLFo.js","/assets/PlanRequest-CPa7czta.js","/assets/PlanRequests-D926PVJh.js","/assets/Production-DB-GIvoT.js","/assets/ProductionUpload-D_xZwFcR.js","/assets/Profile-CQJGg-0C.js","/assets/ProfileAvatar-6oroFzEs.js","/assets/ProfilesManagement-BLWXRkuv.js","/assets/ProofCamera-lWh1IAxa.js","/assets/ProofPhoto-C8zacyAA.js","/assets/PublicEducation-C7-xlWiM.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-5eruNI-4.js","/assets/RawRows-Bg9BwDzr.js","/assets/Reports-Brbq0Dew.js","/assets/RequestStateChip-D3BWsfHO.js","/assets/RichTextEditor-EER14lHG.js","/assets/RoundTimes-D8srRni2.js","/assets/SaveState-IWau_Ltx.js","/assets/SdPanelSettings-CrZrsA-T.js","/assets/SearchInput-CHWLcwYR.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DKrDlzVp.js","/assets/ShiftDaily-DrMIkFXP.js","/assets/ShiftTimes-CBHUwvpd.js","/assets/SittingWhen-CVQNNh9F.js","/assets/SkuDetails-CQguS2gE.js","/assets/SkuHistory--iL3mp0R.js","/assets/Skus-BGgQ2WdI.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-Cd2ocZcz.js","/assets/Staff-Dwvxaucx.js","/assets/StaffListAtCheck-eGKg9-Q6.js","/assets/StatusBadge-Cz8VxLJN.js","/assets/StatusBandsModal-GsfNsYD0.js","/assets/TargetGoal-BeOb8Z0y.js","/assets/Targets-CCd1-FfQ.js","/assets/TaskerResults-vS9RbfEY.js","/assets/TaskerSettings-CrEroXlz.js","/assets/Tasks-BjM_-uQt.js","/assets/TechAnalytics-WbwceNcb.js","/assets/TechArchive-h5a-2PCw.js","/assets/TechCells-JlTs4Mfl.js","/assets/TechEntry-ClRwDNSd.js","/assets/TechJournal-CJSS-fbb.js","/assets/TechProblems-BBR7tU5D.js","/assets/TechReport-BFINP-dv.js","/assets/TechRooms-DHqoVC9r.js","/assets/TechStandards-DaOyAjDj.js","/assets/TelegramClaude-C3pwWIGv.js","/assets/TestProfiles-BgyMndZK.js","/assets/TgProfile-BZixCoiD.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-je_sMeak.js","/assets/TranslationsEditor-BGMNBKUk.js","/assets/TrelloAnalytics-lGVCk_ju.js","/assets/TrelloSettings-P9XYv8rH.js","/assets/TrendChart-CHIO0J55.js","/assets/TripleSpeedometer-CvylSxDg.js","/assets/Trudoyomkost-B7TU62_k.js","/assets/UploadDropzone-BrUlFhpc.js","/assets/UsersActivity-CuA3QPXN.js","/assets/UsersManagement-CzQBQQW2.js","/assets/VerifixPage-BHaIspqQ.js","/assets/VerifixParity-IDzdxzfP.js","/assets/VfxApiMap-DpBLgl7H.js","/assets/VfxDictionaries-TYduS7cU.js","/assets/VfxEmployees-KXW3gNEM.js","/assets/VfxHrMoves-XqNnu7MS.js","/assets/VfxJobs-CwUO0MIY.js","/assets/VfxPhoto-Tcg7CS9s.js","/assets/VfxShifts-DZ2LgW4c.js","/assets/VfxState-BzIyNnx3.js","/assets/VfxTimebooks-1IsSb3sR.js","/assets/VfxTimesheet-C5FuqGX9.js","/assets/WatchProgress-CnoVC-I9.js","/assets/WebLogin--vGBFjzX.js","/assets/WeightsEditor-MjhGB7Ek.js","/assets/WorkersAttendance-DUY-dxdX.js","/assets/WorkersComposition-BRbaujdZ.js","/assets/WorkersMovements-La4-tVou.js","/assets/WorkersPage-Bxw90f9O.js","/assets/Zagruzka-DYZ_tuE8.js","/assets/ZagruzkaCell-Dhpb5hSa.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-B-Fu5C97.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Cr7jUkbD.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CSYdTENi.js","/assets/broadcastTree-Ck9K67Dj.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories--mA0sjBN.js","/assets/cellMoveRefusal-BaktBHqd.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-Ccd9qZOF.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CmlVSAGf.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-DPWptGQq.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-hhxTdZw-.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CBnIRBCA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-V0ronoUI.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index--pGYOzBA.css","/assets/index-DAb-sOjt.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-COxcA-Sb.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-y6fDkMCa.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-CjouTR6V.js","/assets/marks-C1Bw-6YA.js","/assets/medShared-CzPlt2om.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-wfrLV7lq.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-C2HOd-AP.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CMsUgnKT.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Ddx1vxHL.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-DyV2t1Tk.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CX6dW2ul.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-G8KKgnbF.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-DZ4pRuVU.js","/assets/useInfiniteQuery-CqjP2NrT.js","/assets/useLeaveGuard-Bdiyc6hx.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-Cq8UII1I.js","/assets/useOpenParam-BbOPHuEA.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-BhySaa0b.js","/assets/useStatusBands-DFpnoJIz.js","/assets/useUrlScope-CQVIlxck.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-Bc8dpUsh.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/uz_cyrl-oPaC3fZr.js","/assets/vfx-BEoNiLZV.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Cup9uneX.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
