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

const BUILD = "2026-12-23T15:25:55.563Z";
const PRECACHE = ["/","/assets/AdminPage-9KBKjMuO.js","/assets/AdminTabs-05mMPitC.js","/assets/AiKeys-Ba6w8Jyw.js","/assets/AnalysisBoard-KbjkSPfl.js","/assets/ApiAccess-BjEcK7IO.js","/assets/AppLauncher-DwwIXVX0.js","/assets/Arc-CNnFi1lp.js","/assets/Assessment-FWBPQijH.js","/assets/AssessmentGrade-DHLeIP9Y.js","/assets/AssessmentList-CfdwwtY8.js","/assets/Assistant-D6JewSxe.js","/assets/AttendanceCleanup-CJz4ib1A.js","/assets/AttendanceUpload-ClhV5GlW.js","/assets/AttestSettings-SK26jG2J.js","/assets/Attestation-BRloeFhM.js","/assets/AuditPhotos-C11Ikvp1.js","/assets/AuditTable-O7CM-A55.js","/assets/Audits-C6898wYu.js","/assets/BackButton-B13UzX-M.js","/assets/BoardHero-BDtb8o5a.js","/assets/BolimsModal-E3M9WVT-.js","/assets/Brak-B7Zikj-y.js","/assets/BrigadirProfile-4WG1QXSn.js","/assets/BrigadirsKpi-rjC8Kzet.js","/assets/Broadcast-Dt3jx-5k.js","/assets/BroadcastReceivers-mNTDacKN.js","/assets/BroadcastRecord--DjXpJ7L.js","/assets/CatLockNotice-DkOnZqgz.js","/assets/CategoryLegendModal-BB7TXFkH.js","/assets/CellConcerns-BPZ0NuNU.js","/assets/CellDetails-Dp8Jv3M7.js","/assets/CellFormModal-Ct6y3kHT.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-CdppqCeV.js","/assets/Cells-Dm9eeJr8.js","/assets/ColumnFilter-qcCn8mhp.js","/assets/ColumnsPicker-DmZhEh_1.js","/assets/CommentsModal-vXkANCUN.js","/assets/ComparisonTable-Qeso5r71.js","/assets/Concerns-PxpdnR0-.js","/assets/ConcernsPieces-CxL0ofrM.js","/assets/ConnectClaude-C-FiZoAi.js","/assets/ContainerBolims-D5FprpKG.js","/assets/ContainerFlow-B7NguZ0f.js","/assets/ContainerTotalsCard-BmaEPd7D.js","/assets/Containers-CplRKpqC.js","/assets/CountStepper-0HjDi56R.js","/assets/Daily-DgB5TF5A.js","/assets/DataSources-BgPXY6hS.js","/assets/DataTable-9efKraSS.js","/assets/DateRangePicker-C81KKSD-.js","/assets/DayReportView-C3vO2AA4.js","/assets/DayStepper-Dc_zcjDu.js","/assets/DayStrip-C2FbXE28.js","/assets/DbBackup-Bj9KdqWq.js","/assets/Defects-wDicaxrp.js","/assets/DifferenceBreakdown-tmMfTdmf.js","/assets/DocAudit-COm-0nea.js","/assets/DoneNoteModal-DA2uIzvl.js","/assets/Downtime-CMY5H-PR.js","/assets/Education-BUfS_onZ.js","/assets/EducationGuide-BIQZCi2c.js","/assets/EducationLesson-CCzS0fce.js","/assets/EmptyState-D9EobrQ3.js","/assets/Equipment-DGwYNW8f.js","/assets/EquipmentClean-D_6W-2el.js","/assets/Exam-CnBZhuFP.js","/assets/ExamAdmin-DycpCHnt.js","/assets/Factories-C045-rI-.js","/assets/FactorySelect-BacGa0KP.js","/assets/Gamification-DQGusteo.js","/assets/GroupBadge-D9Of2ztZ.js","/assets/HeatmapChart-3dTJy4gY.js","/assets/HourlyContainers-Je1N3hVT.js","/assets/HubSettings-CothfYv-.js","/assets/HubTaskDetail-Do3CiUhV.js","/assets/HubTasks-CCt16xSa.js","/assets/IdleCell-hP1YScp5.js","/assets/IdleOwners-ePcczb1e.js","/assets/IdleSolutions-CZ65ib6_.js","/assets/KPICard-Bco1OElU.js","/assets/Kaizen-CdblSMqf.js","/assets/Kelish-TcgzzdMb.js","/assets/Kitchen-CLuR-QlK.js","/assets/KpiBits-Ci5i00tw.js","/assets/KpiDeltaCard-CfLU9o22.js","/assets/KruAudits-D-Or1n5q.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-vQ2RiJ90.js","/assets/Layout-Dn6P5r2k.js","/assets/LeaderAppeal-DU3LfSrH.js","/assets/LeaderDailyTasks-ByJfvqE5.js","/assets/LeaderDayReport-C_j5SNW8.js","/assets/LeaderNotCounting-D93ushkj.js","/assets/LeaderTasksAdmin-CAzsUWIr.js","/assets/LeaderUnitReport-BRJPGmvG.js","/assets/Leaderboard-DgR3rrHJ.js","/assets/Leaders-BObgt2ap.js","/assets/LeadersKpi-Kxe01fjT.js","/assets/LessonLabel-By5Av-DR.js","/assets/Lightbox-BObJU6Jz.js","/assets/LiveOverview-CXmUIxL3.js","/assets/Login-h4IHJo3o.js","/assets/Logs-DW8A2KfG.js","/assets/LostWorkers-6gWpxPh8.js","/assets/MailSettings-BSiAhtAw.js","/assets/Mailing-CtcDbg1l.js","/assets/MedCheck-BoodeOEM.js","/assets/MedToday-BpzXHuOY.js","/assets/MedTrend-BxpWi9S7.js","/assets/Meter-BqKuxcbR.js","/assets/NotFound-CIfFrwS7.js","/assets/Notifications-BZ6EFAwY.js","/assets/NotionTasks-DD1LQ8Ob.js","/assets/NotionTrackerSettings-lwqrbFZm.js","/assets/Ontime-BW-TBFJo.js","/assets/OrgChart-DP60wVBl.js","/assets/Ovens-gGzpQXdb.js","/assets/OvensSettings-BpBpQl9Q.js","/assets/Overview-BfyMVfz2.js","/assets/OwnerChip-Bii7lcHY.js","/assets/Pagination-yQ-ebrHh.js","/assets/People-PA1vpLB1.js","/assets/PerenaladkaFactTable-B2TQUqWI.js","/assets/Permissions-Cz2xc2y3.js","/assets/PersonCard-DsxVKcyc.js","/assets/PersonTests-D4m9W4vD.js","/assets/PersonTile-bIi7eCyv.js","/assets/PlanFulfillment-3Ev3oFrt.js","/assets/PlanRequest-3sbBDu-x.js","/assets/PlanRequests-WGBQfn9o.js","/assets/Production-B3hkfCVS.js","/assets/ProductionUpload-2HrXKo5a.js","/assets/Profile-BzgLzoTf.js","/assets/ProfileAvatar-Sb13XJY4.js","/assets/ProfilesManagement-DasW6k7N.js","/assets/ProofCamera-BWosH6MM.js","/assets/ProofPhoto-RRH9i-hx.js","/assets/PublicEducation-B-CCwmDZ.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-CsBilw4l.js","/assets/RawRows-BLSt38-m.js","/assets/Reports-BZeAwkPX.js","/assets/RequestStateChip-DaBMkGL2.js","/assets/RichTextEditor-BXYdTnXY.js","/assets/RoundTimes-j7GjQpL-.js","/assets/SaveState-DSC_HX4P.js","/assets/SdPanelSettings-BAX_VuKn.js","/assets/SearchInput-Rzy3tL4l.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DhNCHdpt.js","/assets/ShiftDaily-4O3EKMMK.js","/assets/ShiftTimes-BOv1izN_.js","/assets/SittingWhen-o6a6fY-J.js","/assets/SkuDetails-DW8u8FN_.js","/assets/SkuHistory-BixhtCfp.js","/assets/Skus-Bheuqsvh.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-CDXT8oKm.js","/assets/Staff-WlyXykvA.js","/assets/StaffListAtCheck-CN-E1GHS.js","/assets/StatusBadge-CqdPIQeM.js","/assets/StatusBandsModal-C7l8SLx6.js","/assets/TargetGoal-DYkTX-cX.js","/assets/Targets-BW-l3z7b.js","/assets/TaskerResults-BBq5XHCM.js","/assets/TaskerSettings-CBBWeqrB.js","/assets/Tasks-D9i2c1Mt.js","/assets/TechAnalytics-2K-h6C3-.js","/assets/TechArchive--u4d8QLj.js","/assets/TechCells-BcSfzsUx.js","/assets/TechEntry-DoMv666D.js","/assets/TechJournal-D8GgoMTI.js","/assets/TechProblems-s7ZNddvC.js","/assets/TechReport-DEfc0aOy.js","/assets/TechRooms-DSUohi5C.js","/assets/TechStandards-Ca0D8K1b.js","/assets/TelegramClaude-B_x60QmM.js","/assets/TestProfiles-K8L2kbCV.js","/assets/TgProfile-CJ1L-1lb.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-DKgT3QO6.js","/assets/TranslationsEditor-C0JuJ1Ng.js","/assets/TrelloAnalytics-Cbwk2D_A.js","/assets/TrelloSettings-Cab8Kc1X.js","/assets/TrendChart-DDcUWOGl.js","/assets/TripleSpeedometer-BBPa0TlZ.js","/assets/Trudoyomkost-BpNvWJgo.js","/assets/UploadDropzone-CFzyJOIz.js","/assets/UsersActivity-Brz5GQZf.js","/assets/UsersManagement-DzwwspMf.js","/assets/VerifixPage-D-Zyim77.js","/assets/VerifixParity-C-kjoc2z.js","/assets/VfxApiMap-BaG7tChP.js","/assets/VfxDictionaries-AOf_1WqW.js","/assets/VfxEmployees-ieNegdj1.js","/assets/VfxHrMoves-BqgzMYin.js","/assets/VfxJobs-CyD0gd_F.js","/assets/VfxPhoto-Cuhy5J4m.js","/assets/VfxShifts-D4Qt1v6M.js","/assets/VfxState-Ds8rFDTw.js","/assets/VfxTimebooks-BP0Ctkcm.js","/assets/VfxTimesheet-C0LWX3VQ.js","/assets/WatchProgress-B1u4FwNm.js","/assets/WebLogin-B2o6dsKD.js","/assets/WeightsEditor-D3--ZFU1.js","/assets/WorkersAttendance-CDxxJ7Dj.js","/assets/WorkersComposition-px0FqyEx.js","/assets/WorkersMovements-Cj0y4NHp.js","/assets/WorkersPage-C_I7R1EF.js","/assets/Zagruzka-CZywg8yR.js","/assets/ZagruzkaCell-sYmA0Qso.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-DS1L9i7n.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BXxm1zCT.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BZZVW7Dc.js","/assets/broadcastTree-CHV_KghP.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CpgTSUxk.js","/assets/cellMoveRefusal-BMN-r7p0.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-Vo3MBy08.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C_JnWsHt.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-Huqf5hde.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-8imuDT0l.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DCwXMtwA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-CANghdGa.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index--pGYOzBA.css","/assets/index-EW_zG7HN.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-DXBxk5E5.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CFaenTVb.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-CyBapMeK.js","/assets/marks-DyzivUC7.js","/assets/medShared-CcE6k4i2.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CzAMBDHh.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BkcENssP.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CSWWq-WM.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Bh80zVrM.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-Cnod-7MI.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CSOvmFw4.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-WftYfsWm.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-BTEtJmWF.js","/assets/useInfiniteQuery-CICbHGSM.js","/assets/useLeaveGuard-DTDpO3Qv.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-D0xJUW5b.js","/assets/useOpenParam-BaOTxAhc.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-BHhdIsuZ.js","/assets/useStatusBands-DbatuYpf.js","/assets/useUrlScope-CuXWX8Zc.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-h0EWDIwY.js","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-D7sM1WCa.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BDpAIY5W.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CYMwrqd7.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
