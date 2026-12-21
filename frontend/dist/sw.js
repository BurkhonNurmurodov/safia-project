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

const BUILD = "2026-12-21T06:38:48.128Z";
const PRECACHE = ["/","/assets/AdminPage-BAxHL--Y.js","/assets/AdminTabs-C5YiZg7O.js","/assets/AiKeys-BlRcBhhA.js","/assets/AnalysisBoard-BDWNC6R7.js","/assets/ApiAccess-6oXxJQjj.js","/assets/AppLauncher-BjY1YTXF.js","/assets/Arc-DP9U2dm2.js","/assets/Assessment-B7jkW-_H.js","/assets/AssessmentGrade-DA6dbUFH.js","/assets/AssessmentList-CGZEJBTr.js","/assets/Assistant-WUsm0JDI.js","/assets/AttendanceCleanup-B9dY7hlW.js","/assets/AttendanceUpload-D93C9x8a.js","/assets/AttestSettings-D4onqcFl.js","/assets/Attestation-DMZhioKN.js","/assets/AuditPhotos-DiPgp7VV.js","/assets/AuditTable-DT8RuUHT.js","/assets/Audits-DE2pCudc.js","/assets/BackButton-D3m0eyv9.js","/assets/BoardHero-D3YOmv8d.js","/assets/BolimsModal-DLVqU4YH.js","/assets/Brak-DpswuWvi.js","/assets/BrigadirProfile-BDF8Dwa7.js","/assets/BrigadirsKpi-DiDb40_6.js","/assets/Broadcast-Dmy4FU7A.js","/assets/BroadcastReceivers-CgZr2R5a.js","/assets/BroadcastRecord-7zNzw1F5.js","/assets/CatLockNotice-CiqHK05E.js","/assets/CategoryLegendModal-Bmlguzuu.js","/assets/CellConcerns-BXpcq-If.js","/assets/CellDetails-DYnee-SA.js","/assets/CellFormModal-BRSArJhY.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-JyHSPorg.js","/assets/Cells-7kf5REPJ.js","/assets/ColumnFilter-qWy3FHFT.js","/assets/ColumnsPicker-DPAmDENi.js","/assets/CommentsModal-0jHW2Okr.js","/assets/ComparisonTable-Pydc6sgv.js","/assets/Concerns-BYvFdf_-.js","/assets/ConcernsPieces-CyvgiLqz.js","/assets/ConnectClaude-C1G0KDvY.js","/assets/ContainerBolims-BIt8C2P9.js","/assets/ContainerFlow-Efmko5ea.js","/assets/ContainerTotalsCard-DqLqeQzD.js","/assets/Containers-CkA50gOp.js","/assets/CountStepper-Cp7derMm.js","/assets/Daily-BK0G8zQ5.js","/assets/DataSources-CQGoHo0k.js","/assets/DataTable-uXmQoeuH.js","/assets/DateRangePicker-8IYIcLUV.js","/assets/DayReportView-DTBmk2Ai.js","/assets/DayStepper-D4MWnXBr.js","/assets/DayStrip-K_2umt5A.js","/assets/DbBackup-BSi4GtVW.js","/assets/Defects-DwKKKAYx.js","/assets/DifferenceBreakdown-ldyUa9Qb.js","/assets/DocAudit-DyYU6go0.js","/assets/DoneNoteModal-C-IhnUqY.js","/assets/Downtime-B6pVbgrv.js","/assets/Education-CASMbcIq.js","/assets/EducationGuide-CKfO0uRO.js","/assets/EducationLesson-BlJHzxPx.js","/assets/EmptyState-D9sbFQPR.js","/assets/Equipment-LB14Tf2x.js","/assets/EquipmentClean-r-_Dbwk4.js","/assets/Exam-CIwQBy2r.js","/assets/ExamAdmin-CMCpa-dy.js","/assets/Factories-P8EvQGRm.js","/assets/FactorySelect-Co3yDbV6.js","/assets/Gamification-BLKhtHlk.js","/assets/GroupBadge-CazZz0c-.js","/assets/HeatmapChart-CxeX-Z7i.js","/assets/HourlyContainers-vODK0MVE.js","/assets/HubSettings-BNQ8V3Vk.js","/assets/HubTaskDetail-DrW6KjGD.js","/assets/HubTasks-CgCIe9oV.js","/assets/IdleCell-B1D130kM.js","/assets/IdleOwners-BeRXro_C.js","/assets/IdleSolutions-O-cA0irG.js","/assets/KPICard-fKlenaLn.js","/assets/Kaizen-De7KXmTg.js","/assets/Kelish-BAcAdeOV.js","/assets/Kitchen-CSP0s2U9.js","/assets/KpiBits-DGwXx0qq.js","/assets/KpiDeltaCard-CLXqhPY0.js","/assets/KruAudits-BI8G1U1S.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-SDym8g8e.js","/assets/Layout-DCIcmvK8.js","/assets/LeaderAppeal-BjMNNtwU.js","/assets/LeaderDailyTasks-CUMOyiA4.js","/assets/LeaderDayReport-BxFIT65I.js","/assets/LeaderNotCounting-BU029Pf6.js","/assets/LeaderTasksAdmin-iPab8YvZ.js","/assets/LeaderUnitReport-Bu41RKbP.js","/assets/Leaderboard-DBc9cZiI.js","/assets/Leaders-7sHXB39F.js","/assets/LeadersKpi-DK_XNTr2.js","/assets/Lightbox-BS6JXBYT.js","/assets/LiveOverview-IVebgdJs.js","/assets/Login-DE1Wnl4u.js","/assets/Logs-B0w8pfJJ.js","/assets/LostWorkers-CRHwQeHu.js","/assets/MailSettings-CFUdCTBJ.js","/assets/Mailing-E3EsyVZu.js","/assets/Meter-YVn8OuP1.js","/assets/NotFound-ADoMpxC3.js","/assets/Notifications-CAYZ3E9_.js","/assets/NotionTasks-DheVZ-Tq.js","/assets/NotionTrackerSettings-5PL70yoC.js","/assets/Ontime-DY5Vebei.js","/assets/OrgChart-BgUbrwhI.js","/assets/Ovens-D8pkzTGy.js","/assets/OvensSettings-B1CXOlI2.js","/assets/Overview-clXjMjaZ.js","/assets/OwnerChip-DRfj2WFD.js","/assets/Pagination-DsCUO3wQ.js","/assets/People-CznFkhBC.js","/assets/PerenaladkaFactTable-BEcSscpY.js","/assets/Permissions-lH7Qaui6.js","/assets/PersonCard-DudaH_A2.js","/assets/PersonTests-DXa45_l_.js","/assets/PersonTile-CkvL4q8g.js","/assets/PlanFulfillment-DKpDXE2b.js","/assets/Production-DH8JKlVu.js","/assets/ProductionUpload-DEMNTWJL.js","/assets/Profile-C4HSTSM3.js","/assets/ProfileAvatar-CxNZ_6KB.js","/assets/ProfilesManagement-qRfZdg4J.js","/assets/ProofCamera-D87N4c9w.js","/assets/ProofPhoto-DtV4_4J_.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-BOj-9pOm.js","/assets/RawRows-DLrrJKwf.js","/assets/Reports-BrML51rQ.js","/assets/RequestStateChip-DBZeLI64.js","/assets/RichTextEditor-DYbSoXo-.js","/assets/RoundTimes-d8qtlGB3.js","/assets/SaveState-D42ASaGZ.js","/assets/SdPanelSettings-CoMi9av0.js","/assets/SearchInput--v8Db_Wu.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-BJYHyx6w.js","/assets/ShiftDaily-fsjbxpPM.js","/assets/ShiftTimes-Fcbcjv4l.js","/assets/SkuDetails-CqC0a1Ns.js","/assets/SkuHistory-CcVbqJtw.js","/assets/Skus-DC0vPl-r.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-Cy7b8VO4.js","/assets/Staff-_dlhjtfx.js","/assets/StaffListAtCheck-UWnB6vqp.js","/assets/StatusBadge-BMGm0vtq.js","/assets/StatusBandsModal-rbtTpHUm.js","/assets/TargetGoal-CZdf_ZD8.js","/assets/Targets-BW9qtv_9.js","/assets/TaskerResults-B0-4XRVL.js","/assets/TaskerSettings-CpDVZzj-.js","/assets/Tasks-BUu9ZQzg.js","/assets/TechAnalytics-C06TV8Eq.js","/assets/TechArchive-CSASf0cV.js","/assets/TechCells-BssnNCAr.js","/assets/TechEntry-CcZzKQlx.js","/assets/TechJournal-BYOdS600.js","/assets/TechProblems-DpPwfWLx.js","/assets/TechReport-DGzD8sDJ.js","/assets/TechRooms-CxYl4zRO.js","/assets/TechStandards-CCtjrxbv.js","/assets/TelegramClaude-BRZ0T9lZ.js","/assets/TestProfiles-DMG8Kb0S.js","/assets/TgProfile-DNIo68--.js","/assets/TimeWheelPicker-VbTnCw8p.js","/assets/Tooltip-DG2GgDFx.js","/assets/TranslationsEditor-CrruegKX.js","/assets/TrelloAnalytics-F-UoXg-Z.js","/assets/TrelloSettings-dugeFQy-.js","/assets/TrendChart-BzA4iscJ.js","/assets/TripleSpeedometer-Lnmg9uoI.js","/assets/Trudoyomkost-DcA-Jv5t.js","/assets/UploadDropzone-bQAP6PUg.js","/assets/UsersActivity-UpS73Jlx.js","/assets/UsersManagement-iYUNTOu9.js","/assets/VerifixPage-CPhI3g6j.js","/assets/VerifixParity-3hKk_HQS.js","/assets/VfxApiMap-BOtH-zRF.js","/assets/VfxDictionaries-CC4up0xb.js","/assets/VfxEmployees-I-DqPvja.js","/assets/VfxHrMoves-ZD8shOyF.js","/assets/VfxJobs-BDE1Y9hW.js","/assets/VfxPhoto-BjdoKFJC.js","/assets/VfxShifts-BWD4MUkb.js","/assets/VfxState-Bo62t0GE.js","/assets/VfxTimebooks-Ccmn88ep.js","/assets/VfxTimesheet-Ccg_ebP9.js","/assets/WatchProgress-BVRwVg-k.js","/assets/WebLogin-BgfNTKMZ.js","/assets/WeightsEditor-DAoPxSTJ.js","/assets/WorkersAttendance-DmyQeAAj.js","/assets/WorkersComposition-D77A34Kx.js","/assets/WorkersMovements-DMnGuMWm.js","/assets/WorkersPage-BWUHOj81.js","/assets/Zagruzka-D6DvWbYf.js","/assets/ZagruzkaCell-CQZ3v9L-.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-CKvR8-pU.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-G2ssaT_L.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Dr3RtaE8.js","/assets/broadcastTree-jFFCx_zN.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CSdxhm6W.js","/assets/cellMoveRefusal-CCT_dyKc.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-Bb7KY7qI.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-D5hXTF1q.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-cDBj1VNe.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DKB71-I6.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-B3UFxYt-.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-e-i42UO_.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-DJm7uSO4.js","/assets/index-DdqzhQn2.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CJuiEkGd.js","/assets/kundalik-kaizen-BFvAznij.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CVH4n7HM.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-CeO-4mod.js","/assets/marks-BLs1k5S_.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-O7sdzK8f.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DPckZ-Xt.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BIIfdUKm.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CsfTfRqc.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-B_MGziw2.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-iypUcl3m.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CeTjY8XH.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme--mZ5ozVu.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-iLLRFO0L.js","/assets/useLeaveGuard-CjmwNQt3.js","/assets/useMutation-MoAwmhi6.js","/assets/useOpenParam-LK1Xd2oY.js","/assets/useStatusBands-DNhEobdj.js","/assets/useUrlScope-faKFJezV.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-B39iR5Jt.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-BKZgbcvd.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-B3fqvUzh.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-EeGqbnj_.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-CitKqZVD.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
