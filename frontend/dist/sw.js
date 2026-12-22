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

const BUILD = "2026-12-22T09:45:39.200Z";
const PRECACHE = ["/","/assets/AdminPage-BnZLTlaw.js","/assets/AdminTabs-Cc4D-CYa.js","/assets/AiKeys-Crwka5qC.js","/assets/AnalysisBoard-CTEb-hnf.js","/assets/ApiAccess-CjrQf9T3.js","/assets/AppLauncher-DOOUbWZ_.js","/assets/Arc-DVOaslQ3.js","/assets/Assessment-YfGgrvGn.js","/assets/AssessmentGrade-aQ22qQFC.js","/assets/AssessmentList-DgAY9Bfu.js","/assets/Assistant-CX4_9jnE.js","/assets/AttendanceCleanup-Cji9mYmh.js","/assets/AttendanceUpload-mu_neFn1.js","/assets/AttestSettings-CR0YNcG0.js","/assets/Attestation-B4X3Hg-a.js","/assets/AuditPhotos-DsSVyFq3.js","/assets/AuditTable-D3zO2RRq.js","/assets/Audits-BweoJYc4.js","/assets/BackButton-C9Dd7wXC.js","/assets/BoardHero-DpuI_he3.js","/assets/BolimsModal-X9PPof_c.js","/assets/Brak-CEW0CXz-.js","/assets/BrigadirProfile-Bc4u4N5I.js","/assets/BrigadirsKpi-Bk61Io1-.js","/assets/Broadcast-DAqR1dhZ.js","/assets/BroadcastReceivers-DF2HvbWp.js","/assets/BroadcastRecord-QtvXK8IA.js","/assets/CatLockNotice-CoZasZGR.js","/assets/CategoryLegendModal-DhxYAn_o.js","/assets/CellConcerns-BgOfBeE9.js","/assets/CellDetails-SNzdEcXz.js","/assets/CellFormModal-mPB_D55M.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-_FIPt439.js","/assets/Cells-B5_sQEhl.js","/assets/ColumnFilter-D10hi5SD.js","/assets/ColumnsPicker-v0NiBM19.js","/assets/CommentsModal-BrETomVM.js","/assets/ComparisonTable-BXdbCFUj.js","/assets/Concerns-CFUSq__v.js","/assets/ConcernsPieces-_yA4RVP5.js","/assets/ConnectClaude-BWvAtbem.js","/assets/ContainerBolims-CxisWMj6.js","/assets/ContainerFlow-9_-mw3CQ.js","/assets/ContainerTotalsCard-C2bl9j1o.js","/assets/Containers-D7dm32t2.js","/assets/CountStepper-saxxvjor.js","/assets/Daily-DeJ2M4hP.js","/assets/DataSources-Ca_Gk6t6.js","/assets/DataTable-uUtq5CC4.js","/assets/DateRangePicker-Bb15exgh.js","/assets/DayReportView-B90Lj7mP.js","/assets/DayStepper-DNNqbLK5.js","/assets/DayStrip-UfeZ0QG8.js","/assets/DbBackup-Dz_mEMXL.js","/assets/Defects-BxYVLC1r.js","/assets/DifferenceBreakdown-DqXeCkhr.js","/assets/DocAudit-ClUHvqa0.js","/assets/DoneNoteModal-w4em4UyY.js","/assets/Downtime-NR5wfmnx.js","/assets/Education-D8rLN3cP.js","/assets/EducationGuide-Cr6o8UE2.js","/assets/EducationLesson-lzrA4wKQ.js","/assets/EmptyState-DyvBxhHz.js","/assets/Equipment-BTIya8Fo.js","/assets/EquipmentClean-DT15avqD.js","/assets/Exam-L_KeJCuM.js","/assets/ExamAdmin-Dc9Fv-mK.js","/assets/Factories-giRQjpfg.js","/assets/FactorySelect-DnOkd7PX.js","/assets/Gamification-CBsv8_pf.js","/assets/GroupBadge-BWo2qYAG.js","/assets/HeatmapChart-CWT7HHvH.js","/assets/HourlyContainers-2H285DCZ.js","/assets/HubSettings-g0XN9KT3.js","/assets/HubTaskDetail-CIdfrHr_.js","/assets/HubTasks-DjGrKZc2.js","/assets/IdleCell-9ILoz56i.js","/assets/IdleOwners-DVDr23ql.js","/assets/IdleSolutions-De5Kgfqp.js","/assets/KPICard-CzSGJAAm.js","/assets/Kaizen-DCIMgz3M.js","/assets/Kelish-SoN3BDCy.js","/assets/Kitchen-C_GZSG2D.js","/assets/KpiBits-DXDpeAHI.js","/assets/KpiDeltaCard-AsdYA3GH.js","/assets/KruAudits-ooY7-YFS.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-CfyWMpEk.js","/assets/Layout-C08rF8_g.js","/assets/LeaderAppeal-BcD3k31n.js","/assets/LeaderDailyTasks-DJn-7Yk2.js","/assets/LeaderDayReport-CSQqBLBp.js","/assets/LeaderNotCounting-bg9WSNeu.js","/assets/LeaderTasksAdmin-ow8tOpLS.js","/assets/LeaderUnitReport-C3ewUXI7.js","/assets/Leaderboard-CzzQWZLI.js","/assets/Leaders-BNF_jS8c.js","/assets/LeadersKpi-DXA9N9Pw.js","/assets/Lightbox-DTWniPy2.js","/assets/LiveOverview-DDodx75B.js","/assets/Login-C5VgLdXn.js","/assets/Logs-DN57cjfs.js","/assets/LostWorkers-BwVJgP5Q.js","/assets/MailSettings-ChWFgjR3.js","/assets/Mailing-Dq8_07X2.js","/assets/MedCheck-DPk7xTHg.js","/assets/MedToday-C_qypTYh.js","/assets/MedTrend-ENsC3Ste.js","/assets/Meter-CXHyQEs_.js","/assets/NotFound-Di28opnx.js","/assets/Notifications-BKqREiPQ.js","/assets/NotionTasks-D7AuUmxx.js","/assets/NotionTrackerSettings-DL31LwOr.js","/assets/Ontime-BE4D-qMm.js","/assets/OrgChart-CJWIqpCm.js","/assets/Ovens-3KqVBoUU.js","/assets/OvensSettings-BBSwjJs8.js","/assets/Overview-HlPfZLqA.js","/assets/OwnerChip-BCYIvrxm.js","/assets/Pagination-CNpzjRL8.js","/assets/People-B-lAHFdq.js","/assets/PerenaladkaFactTable-DVRbZV0h.js","/assets/Permissions-BkUNoxn3.js","/assets/PersonCard-BGFYeIC2.js","/assets/PersonTests-CF1FZNCM.js","/assets/PersonTile-BKvrfoCy.js","/assets/PlanFulfillment-CM8fg9Ez.js","/assets/Production-BOn1caYu.js","/assets/ProductionUpload-GVBEmlfH.js","/assets/Profile-C_2ZWMPZ.js","/assets/ProfileAvatar-DAKML4cy.js","/assets/ProfilesManagement-GgejWxIQ.js","/assets/ProofCamera-B7PbjRk1.js","/assets/ProofPhoto-DjoWLXO6.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-KzPe5zcF.js","/assets/RawRows-DaQR8b2I.js","/assets/Reports-CQXy_5nA.js","/assets/RequestStateChip-CCZt68dK.js","/assets/RichTextEditor-CIf4vTZn.js","/assets/RoundTimes-Dhqx2LHU.js","/assets/SaveState-Bta8A62J.js","/assets/SdPanelSettings-9Hih-mJo.js","/assets/SearchInput-BLsmp5o2.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DO9SXjs_.js","/assets/ShiftDaily-CKtZTOjR.js","/assets/ShiftTimes-Cgt8DXsC.js","/assets/SkuDetails-DLO-idpB.js","/assets/SkuHistory-Ck2Iw3-v.js","/assets/Skus-BXwU_jIh.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-D_jmA_pb.js","/assets/Staff-Bk8Pj-qg.js","/assets/StaffListAtCheck-DxH85gZn.js","/assets/StatusBadge-DSw7Lhlb.js","/assets/StatusBandsModal-Bhb3SVFw.js","/assets/TargetGoal-DF4JsRLw.js","/assets/Targets-BceiQYJF.js","/assets/TaskerResults-W0IEfzqO.js","/assets/TaskerSettings-C6Sr1vML.js","/assets/Tasks-DpsfGpsg.js","/assets/TechAnalytics-Cb__mRwm.js","/assets/TechArchive-a6orojLG.js","/assets/TechCells-X0SP1A2W.js","/assets/TechEntry-DNiNILWG.js","/assets/TechJournal-BLujhHW3.js","/assets/TechProblems-BgnmnJCp.js","/assets/TechReport-Cn3ThxEP.js","/assets/TechRooms-C3gAn8RD.js","/assets/TechStandards-Dx69lOPF.js","/assets/TelegramClaude-Da2qMBre.js","/assets/TestProfiles-BtORllLF.js","/assets/TgProfile-CrSWm5Du.js","/assets/TimeWheelPicker-EZh3iSjt.js","/assets/Tooltip-CPSc9P9w.js","/assets/TranslationsEditor-TSIBqF0g.js","/assets/TrelloAnalytics-SCDGn9NY.js","/assets/TrelloSettings-BzXFXXyA.js","/assets/TrendChart-HmIu7Mla.js","/assets/TripleSpeedometer-BHV-lRFM.js","/assets/Trudoyomkost-B85hxGAr.js","/assets/UploadDropzone-CEO-XT6P.js","/assets/UsersActivity-D5kugN62.js","/assets/UsersManagement-C5tQ_bBS.js","/assets/VerifixPage-B71kePt5.js","/assets/VerifixParity-DUtdhWgZ.js","/assets/VfxApiMap-D_qac9WJ.js","/assets/VfxDictionaries-B0w30OP6.js","/assets/VfxEmployees-DeGoz0og.js","/assets/VfxHrMoves-C8TYiI_h.js","/assets/VfxJobs-C8OYeMC2.js","/assets/VfxPhoto-DyYdSeEc.js","/assets/VfxShifts-DtdUH0ig.js","/assets/VfxState-O82ZZGIX.js","/assets/VfxTimebooks-Bw1ehlQJ.js","/assets/VfxTimesheet-xYsRa2PB.js","/assets/WatchProgress-CuV8ILS0.js","/assets/WebLogin-wrtfOLcr.js","/assets/WeightsEditor-Hrv8Jdkq.js","/assets/WorkersAttendance-59iwTf8o.js","/assets/WorkersComposition-DqT8W9vK.js","/assets/WorkersMovements-Cbwx7X0_.js","/assets/WorkersPage-DSQwLc5c.js","/assets/Zagruzka-AnqdJpkz.js","/assets/ZagruzkaCell-DVThvGjJ.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-BqoSkwHW.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CFYArgZ2.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CBpJbRc0.js","/assets/broadcastTree-ARVIJWAw.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CbZ7nX6w.js","/assets/cellMoveRefusal-DHZyezi8.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-x0AuPXDE.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BhLlAzjP.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-iwdxyhTo.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CtEh2XyW.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CBnIRBCA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-y7SoIgBc.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-Bt3e_Dt8.css","/assets/index-G-mtZw2V.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-_J_Ou4sM.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-HM88138v.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-75pFc2v1.js","/assets/marks-hb-MkT3u.js","/assets/medShared-CCNoH7Mv.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DzSw-h7S.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Rj5YbQ5Y.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-T9mFb-5q.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-3mUEnIYG.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/techShared-B2sdL8pm.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DcTTxUqY.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Dtatf1Xk.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-CvI8ZL4i.js","/assets/useInfiniteQuery-C-Zz1dPg.js","/assets/useLeaveGuard-BCaK7QDl.js","/assets/useMutation-DxafDm81.js","/assets/useOpenParam-COjF3hlE.js","/assets/useStatusBands-C204S7Ay.js","/assets/useUrlScope-CZopmATl.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-B7HTNuwK.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-CwbwJSIp.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-DHm99Ikb.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-hOLqVk3I.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
