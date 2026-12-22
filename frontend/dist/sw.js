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

const BUILD = "2026-12-22T10:51:20.716Z";
const PRECACHE = ["/","/assets/AdminPage-C6rHIaLv.js","/assets/AdminTabs-BC5RS7as.js","/assets/AiKeys-BjDkJ74a.js","/assets/AnalysisBoard-DjvMLujk.js","/assets/ApiAccess-CER2F9N4.js","/assets/AppLauncher-CRA6zIlI.js","/assets/Arc-DIbP9BhA.js","/assets/Assessment-Ber3dEih.js","/assets/AssessmentGrade-DeYAUHZ4.js","/assets/AssessmentList-CDmC89GL.js","/assets/Assistant-CJfjeNmc.js","/assets/AttendanceCleanup-F9QtUZpm.js","/assets/AttendanceUpload-Cd5DDKV4.js","/assets/AttestSettings-BeKm_ITY.js","/assets/Attestation-OyImYX9u.js","/assets/AuditPhotos-PDPcLwbR.js","/assets/AuditTable-Dt6y1PLv.js","/assets/Audits-COGx6qNH.js","/assets/BackButton-CfWNivuu.js","/assets/BoardHero-B70OCEig.js","/assets/BolimsModal-DT0rOKLP.js","/assets/Brak-b5t9q_24.js","/assets/BrigadirProfile-CcJyx_cn.js","/assets/BrigadirsKpi-CoA4leUX.js","/assets/Broadcast-Grb2Rihf.js","/assets/BroadcastReceivers-CNgBzRuT.js","/assets/BroadcastRecord-Dc5jgOKe.js","/assets/CatLockNotice-BUdU7B1P.js","/assets/CategoryLegendModal-BnKiYnGX.js","/assets/CellConcerns-dHUHQw2h.js","/assets/CellDetails-C-d6YFdQ.js","/assets/CellFormModal-BIqpFbFj.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-BGd9AYhZ.js","/assets/Cells-wDGIgDaA.js","/assets/ColumnFilter-DrYuUrHe.js","/assets/ColumnsPicker-DIDskB0k.js","/assets/CommentsModal-Dmmod7-6.js","/assets/ComparisonTable-C-kjFoyx.js","/assets/Concerns-_nyzkyDg.js","/assets/ConcernsPieces--iPTSBzb.js","/assets/ConnectClaude-CpzQX9M6.js","/assets/ContainerBolims-B5ORbD0e.js","/assets/ContainerFlow-dU7wBj9A.js","/assets/ContainerTotalsCard-B9GukKj5.js","/assets/Containers-CipNfXrH.js","/assets/CountStepper-DlsXOSQb.js","/assets/Daily-C0Om9XVQ.js","/assets/DataSources-Dup2JBJo.js","/assets/DataTable-Bf-57GNT.js","/assets/DateRangePicker-DH2ajO2-.js","/assets/DayReportView-BQOaKCHl.js","/assets/DayStepper-BC12XowQ.js","/assets/DayStrip-FvqK04Ax.js","/assets/DbBackup-CS_0m8ul.js","/assets/Defects-81GpAAy9.js","/assets/DifferenceBreakdown-Bh3fnqTS.js","/assets/DocAudit-DOl0n13u.js","/assets/DoneNoteModal-C2rK0CkF.js","/assets/Downtime-BqDc1zpM.js","/assets/Education-D6dc_WgZ.js","/assets/EducationGuide-D9c3ZnWA.js","/assets/EducationLesson-DKWa9ziS.js","/assets/EmptyState-BsZMpYFb.js","/assets/Equipment-OM79RcX-.js","/assets/EquipmentClean-aO-UFthY.js","/assets/Exam-PCkuS91L.js","/assets/ExamAdmin-Bc_JCE5S.js","/assets/Factories-DSggydVC.js","/assets/FactorySelect-Bsr00Gzj.js","/assets/Gamification-CPqQeOYX.js","/assets/GroupBadge-D9GbJnAo.js","/assets/HeatmapChart-DMImk90v.js","/assets/HourlyContainers-BD1AkWck.js","/assets/HubSettings-DQzXvX3c.js","/assets/HubTaskDetail-kTrJNitZ.js","/assets/HubTasks-CVCxL_Bw.js","/assets/IdleCell-BLlGatcM.js","/assets/IdleOwners-j08dc2EN.js","/assets/IdleSolutions-tRgteWsX.js","/assets/KPICard-CU10ko3x.js","/assets/Kaizen-Bi91aasw.js","/assets/Kelish-cHhWxqR9.js","/assets/Kitchen-BAqzmp0O.js","/assets/KpiBits-DxnosDSd.js","/assets/KpiDeltaCard-DXE_l2FJ.js","/assets/KruAudits-CL4NOqWG.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-CT_fi2FW.js","/assets/Layout-JL4R5-jW.js","/assets/LeaderAppeal-BCMUsDGt.js","/assets/LeaderDailyTasks-BT6pZrsd.js","/assets/LeaderDayReport-Bu7B9Att.js","/assets/LeaderNotCounting-BL085GIP.js","/assets/LeaderTasksAdmin-BNn04R7P.js","/assets/LeaderUnitReport-M47GgzfS.js","/assets/Leaderboard-BjPlwJLe.js","/assets/Leaders-BN-10xkH.js","/assets/LeadersKpi-loEWWIO7.js","/assets/Lightbox-CeTpncUz.js","/assets/LiveOverview-BBPBwx6l.js","/assets/Login-B8SkZfCT.js","/assets/Logs-DvhJTc3S.js","/assets/LostWorkers-B7GUBN6K.js","/assets/MailSettings-Dm74J-vR.js","/assets/Mailing-DXqdXHzf.js","/assets/MedCheck-CS7DIbgm.js","/assets/MedToday-BybrqGkU.js","/assets/MedTrend-DpeZLofU.js","/assets/Meter-BBodDYBH.js","/assets/NotFound-01Q6oYO0.js","/assets/Notifications-DjTYddkJ.js","/assets/NotionTasks-C82urkfo.js","/assets/NotionTrackerSettings-BcU-N48P.js","/assets/Ontime-tOFMYTse.js","/assets/OrgChart-Cfq0DfBt.js","/assets/Ovens-Bhv-sIxy.js","/assets/OvensSettings-iOGhGuJw.js","/assets/Overview-BpdiorFQ.js","/assets/OwnerChip-CaxALrXv.js","/assets/Pagination-lnaPR_LJ.js","/assets/People-DmRRWRy1.js","/assets/PerenaladkaFactTable-wV8TDVWX.js","/assets/Permissions-SQfl3Hwg.js","/assets/PersonCard-CpqHcKAB.js","/assets/PersonTests-BB1A7kn7.js","/assets/PersonTile-B8qmuaIE.js","/assets/PlanFulfillment-SPGIKGn5.js","/assets/Production-D7QvEq9-.js","/assets/ProductionUpload-DhBG8veK.js","/assets/Profile-BYriB9LE.js","/assets/ProfileAvatar-BeLtVusc.js","/assets/ProfilesManagement-DZl7POad.js","/assets/ProofCamera-aqiqcH5w.js","/assets/ProofPhoto-DpCuEzUZ.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-DxDcZ3tb.js","/assets/RawRows-DgQTo3Xe.js","/assets/Reports-DUSVu6tP.js","/assets/RequestStateChip-JwcKQrob.js","/assets/RichTextEditor-D-7npuXv.js","/assets/RoundTimes-B7dKc2kZ.js","/assets/SaveState-DpXw7P5s.js","/assets/SdPanelSettings-DPozM5WH.js","/assets/SearchInput-BndQb-nO.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-FaXHMWyp.js","/assets/ShiftDaily-BZ2J3kkN.js","/assets/ShiftTimes-Da1cytPc.js","/assets/SkuDetails-ChJv0kFx.js","/assets/SkuHistory-CTLG_HBE.js","/assets/Skus-Dc-qfEIh.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-D_7wnsHw.js","/assets/Staff-CstvkhoQ.js","/assets/StaffListAtCheck-CX1AsV2X.js","/assets/StatusBadge-DXEZex92.js","/assets/StatusBandsModal-DySeDC2i.js","/assets/TargetGoal-Um2ej9Hz.js","/assets/Targets-Deb-8uQl.js","/assets/TaskerResults-DZmUs6PN.js","/assets/TaskerSettings-Cq3UzmC4.js","/assets/Tasks-B8UKky5Q.js","/assets/TechAnalytics-CWMyCCF2.js","/assets/TechArchive-BaG0peWv.js","/assets/TechCells-FQmwHvDp.js","/assets/TechEntry-BmzCB_JG.js","/assets/TechJournal-J76AahGQ.js","/assets/TechProblems-r-rBsBEb.js","/assets/TechReport-DvYUkjOw.js","/assets/TechRooms-lwNH2qLO.js","/assets/TechStandards-Bv7NZfDk.js","/assets/TelegramClaude-Dx0wQXPo.js","/assets/TestProfiles-BVr7XmeI.js","/assets/TgProfile-DA5n2EEK.js","/assets/TimeWheelPicker-BORPB_5X.js","/assets/Tooltip-BsZvzB4l.js","/assets/TranslationsEditor-Dh31LFOy.js","/assets/TrelloAnalytics-MsCYC9KN.js","/assets/TrelloSettings-EISVDBc1.js","/assets/TrendChart-C6KugdYt.js","/assets/TripleSpeedometer-DQaeaW6i.js","/assets/Trudoyomkost-Ix6mSKoi.js","/assets/UploadDropzone-Cyemk5cO.js","/assets/UsersActivity-BhJYGoSI.js","/assets/UsersManagement-kbPanjEu.js","/assets/VerifixPage-BKveRYPL.js","/assets/VerifixParity-BtptUIBU.js","/assets/VfxApiMap-CIJfY2Ex.js","/assets/VfxDictionaries-wIcC5VLW.js","/assets/VfxEmployees-CXTFcaXS.js","/assets/VfxHrMoves-OskIM9nq.js","/assets/VfxJobs-JYRULqz2.js","/assets/VfxPhoto-Df2LtRSd.js","/assets/VfxShifts-QKv6VSE6.js","/assets/VfxState-DgtL8_1U.js","/assets/VfxTimebooks-BNb0Vax3.js","/assets/VfxTimesheet-hVwMnYWH.js","/assets/WatchProgress-DRah94h4.js","/assets/WebLogin-DaJC8-kU.js","/assets/WeightsEditor-D1sC9IXy.js","/assets/WorkersAttendance-BOEpsBQw.js","/assets/WorkersComposition-5msnoFOS.js","/assets/WorkersMovements-_OWaEemZ.js","/assets/WorkersPage-Dndk5HC0.js","/assets/Zagruzka-BdmU6v5B.js","/assets/ZagruzkaCell-BhrYP-_l.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-DaPhFwRM.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Cpu8-5zo.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-WzC841sz.js","/assets/broadcastTree-Dh1zelQc.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BQf7QtGf.js","/assets/cellMoveRefusal-CCI1UThx.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-BnBc0ybB.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BMzY1iHm.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-BKjqkZPZ.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BH7Xk00Y.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CBnIRBCA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-Cy6LNbyQ.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-D-iJ0gpm.js","/assets/index-DJsjQUzL.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CvPxV32p.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DZCt9r8t.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-DlDM6P2y.js","/assets/marks-C0Ro_kqH.js","/assets/medShared-4vrZa5H2.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DhYGxBzW.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DBAmx9rn.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CaLcK3vH.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BS7jkd_r.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/techShared-D4zVTZL4.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Dw4Kjuqf.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DHVSiYdg.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-B_W3oPZs.js","/assets/useInfiniteQuery-CEyFPecj.js","/assets/useLeaveGuard-CCiOJbVa.js","/assets/useMutation-CWC_oa7q.js","/assets/useOpenParam-fPXEGZ33.js","/assets/useStatusBands-ChXDFC0e.js","/assets/useUrlScope-CGGGBpvF.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-BwQ_P4_q.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-CsRVKDOs.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-CJ7jXG0y.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DUgFtkmj.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
