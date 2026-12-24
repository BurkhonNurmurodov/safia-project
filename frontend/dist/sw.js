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

const BUILD = "2026-12-24T10:13:27.885Z";
const PRECACHE = ["/","/assets/AdminPage-5vIrg01C.js","/assets/AdminTabs-DB5zCd-o.js","/assets/AiKeys-CG4u_7Te.js","/assets/AnalysisBoard-lH7NgLwY.js","/assets/ApiAccess-DQqpfHnw.js","/assets/AppLauncher-DdfqrTrg.js","/assets/Arc-CPTnrtBp.js","/assets/Assessment-Oi43BBBd.js","/assets/AssessmentGrade-DPgB7lLy.js","/assets/AssessmentList-HAwmYaYM.js","/assets/Assistant-DuVfr_FM.js","/assets/AttendanceCleanup-HT3WL4wQ.js","/assets/AttendanceUpload-CjEGaCDg.js","/assets/AttestSettings-fRDnQxAt.js","/assets/Attestation-DfYUMvDq.js","/assets/AuditPhotos-CKv4kgJo.js","/assets/AuditTable-CpmEjUtP.js","/assets/Audits-B5Czjpgo.js","/assets/BackButton-04rpAhkR.js","/assets/BoardHero-Dky8uQtC.js","/assets/BolimsModal-DZi6Qb1p.js","/assets/Brak-ARjsfvck.js","/assets/BrigadirProfile-C-3m72Xr.js","/assets/BrigadirsKpi-CnfVXI55.js","/assets/Broadcast-97CE52jO.js","/assets/BroadcastReceivers-DI5zV8ws.js","/assets/BroadcastRecord-DHAY-THA.js","/assets/CatLockNotice-BbL0hiEl.js","/assets/CategoryLegendModal-DFImKtTN.js","/assets/CellConcerns-CtZiT-gq.js","/assets/CellDetails-cUNTKCLu.js","/assets/CellFormModal-BJOcc1Fm.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-BlePfzhW.js","/assets/Cells-DiRrvlrI.js","/assets/ColumnFilter-FQflYoPN.js","/assets/ColumnsPicker-D3X5C61r.js","/assets/CommentsModal-BS6TJXH5.js","/assets/ComparisonTable-CuY-nS_A.js","/assets/Concerns-tpt3vNBi.js","/assets/ConcernsPieces-DqKXwOIo.js","/assets/ConnectClaude-BGeetMhH.js","/assets/ContainerBolims-BMY7za2A.js","/assets/ContainerFlow-DgxATqL_.js","/assets/ContainerTotalsCard-DBWyzJ58.js","/assets/Containers-BM-qpS-f.js","/assets/CountStepper-doYJdk6b.js","/assets/Daily-CYSdDfL-.js","/assets/DataSources-CsdLBbYp.js","/assets/DataTable-DHIyKogI.js","/assets/DateRangePicker-0zKdbwIQ.js","/assets/DayReportView-3tg2mg_j.js","/assets/DayStepper-DUGzfBxM.js","/assets/DayStrip-CEh1n96a.js","/assets/DbBackup-kL0YQnlT.js","/assets/Defects-BrWRJGuv.js","/assets/DifferenceBreakdown-DmLtOvWP.js","/assets/DocAudit-CSA-FQ5l.js","/assets/DoneNoteModal-D9pADIMn.js","/assets/Downtime-DwHsmGGK.js","/assets/Education-DDMOpnCO.js","/assets/EducationGuide-Bff1lIRA.js","/assets/EducationLesson-DfvhLroZ.js","/assets/EmptyState-By19_m5v.js","/assets/Equipment-B_cT1Ekj.js","/assets/EquipmentClean-D-eIdckG.js","/assets/Exam-wPGpoIoW.js","/assets/ExamAdmin-DBvMzmB8.js","/assets/Factories-DauhNbJ-.js","/assets/FactorySelect-B3hbIiyh.js","/assets/Gamification-DUB8f6iq.js","/assets/GroupBadge-Pu_ktpxz.js","/assets/HeatmapChart-DI4xjjrn.js","/assets/HourlyContainers-BnZ34bNB.js","/assets/HubSettings-CUYF548_.js","/assets/HubTaskDetail-B16BjAyZ.js","/assets/HubTasks-Cwzh4G2U.js","/assets/IdleCell-CS5oMYSp.js","/assets/IdleOwners-DoUvtVoV.js","/assets/IdleSolutions-C_WZMM5w.js","/assets/KPICard-D62kP0Bq.js","/assets/Kaizen-CRY1y1B6.js","/assets/Kelish-DS_zVWNm.js","/assets/Kitchen-Bz7zZiWr.js","/assets/KpiBits-X2FspUgR.js","/assets/KpiDeltaCard-CQe59Yok.js","/assets/KruAudits-CF1BlzGa.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-DcpjJBrj.js","/assets/Layout-CDd6qt_o.js","/assets/LeaderAppeal-B13nMosc.js","/assets/LeaderDailyTasks-pNpukKG2.js","/assets/LeaderDayReport-DPzbLx2j.js","/assets/LeaderNotCounting-Zx0v-qw0.js","/assets/LeaderTasksAdmin-BZb37Ttr.js","/assets/LeaderUnitReport-C3PJHKpD.js","/assets/Leaderboard-qknSAsFB.js","/assets/Leaders-DC-aDRSp.js","/assets/LeadersKpi-BqsTtCiu.js","/assets/LessonLabel--WbjSToa.js","/assets/Lightbox-COX7AIh0.js","/assets/LiveOverview-EfRMPubo.js","/assets/Login-BrFsSiRm.js","/assets/Logs-DzeDqaQD.js","/assets/LostWorkers-DyENposY.js","/assets/MailSettings-xY3bj9Le.js","/assets/Mailing-B7qnbJ2X.js","/assets/MedCheck-DxVBwBz7.js","/assets/MedToday-B9GBLY2M.js","/assets/MedTrend-DaihPc7o.js","/assets/Meter-C3nfo-18.js","/assets/NotFound-DAAqYRa3.js","/assets/Notifications-CvpA_KQR.js","/assets/NotionTasks-ypXW-dka.js","/assets/NotionTrackerSettings-B1hVi749.js","/assets/Ontime-C8KPyVFj.js","/assets/OrgChart-G0ETY4Lv.js","/assets/Ovens-DZWm4Qv6.js","/assets/OvensSettings-B_VlYzi_.js","/assets/Overview-D9V9WWEq.js","/assets/OwnerChip-BTwG2w4L.js","/assets/Pagination-CrvYEilL.js","/assets/People-mnnIoSQ1.js","/assets/PerenaladkaFactTable-3JW_kjFu.js","/assets/Permissions-B5OSph0l.js","/assets/PersonCard-BFVC5Wh2.js","/assets/PersonTests-jF0sBh1W.js","/assets/PersonTile-DE4gXHqY.js","/assets/PlanFulfillment-BjVdPqcv.js","/assets/PlanRequest-Diip6cIG.js","/assets/PlanRequests-BnpEaanf.js","/assets/Production-CBbiQs2i.js","/assets/ProductionUpload-CmTooml2.js","/assets/Profile-BpS9aVpw.js","/assets/ProfileAvatar-B09vysgi.js","/assets/ProfilesManagement-B8b5Xfa7.js","/assets/ProofCamera-DWcj1G1W.js","/assets/ProofPhoto-ljFdQKR2.js","/assets/PublicEducation-CWfPrZAK.js","/assets/QtyCell-B2x63D9X.js","/assets/Quality-CEfyx9NM.js","/assets/RawRows-C1jislD0.js","/assets/Reports-B5dktueO.js","/assets/RequestStateChip-CHe0hd5O.js","/assets/RichTextEditor-APvTovbL.js","/assets/RoundTimes-BuCyWlnD.js","/assets/SaveState-CWvcqwKc.js","/assets/SdPanelSettings-DhopJ-15.js","/assets/SearchInput-CtBdBkg5.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-CMIml2HX.js","/assets/ShiftDaily-1fVZD_as.js","/assets/ShiftTimes-RMl57LfP.js","/assets/SittingWhen-ClUorfFF.js","/assets/SkuDetails-C8xDU6vv.js","/assets/SkuHistory-BX_4gsIy.js","/assets/Skus-BpimBxhQ.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-DENUrVmy.js","/assets/Staff-B7fq80uG.js","/assets/StaffListAtCheck-BigGKYVa.js","/assets/StatusBadge-BlI4Irkj.js","/assets/StatusBandsModal-c-lwmSlM.js","/assets/TargetGoal-7l4XZLLR.js","/assets/Targets-CbpZQJqb.js","/assets/TaskerResults-Dg853qRH.js","/assets/TaskerSettings-CVXjxIT-.js","/assets/Tasks-DV0zjwCY.js","/assets/TechAnalytics-D23gqsxh.js","/assets/TechArchive-BBIJskjB.js","/assets/TechCells-zUfac4ln.js","/assets/TechEntry-Zyh_m1aT.js","/assets/TechJournal-Bp-uG794.js","/assets/TechProblems-CkNRPJnb.js","/assets/TechReport-BlLzhf7D.js","/assets/TechRooms-kzVdQkk8.js","/assets/TechStandards-DIB6klwT.js","/assets/TelegramClaude-DiIFSG-g.js","/assets/TestProfiles-Eva3U_OL.js","/assets/TgProfile-BTGlWltj.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-DEMErC5t.js","/assets/TranslationsEditor-DQfxsgiQ.js","/assets/TrelloAnalytics-C2D0R_Cu.js","/assets/TrelloSettings-B2yQgN1v.js","/assets/TrendChart-mxXquVTs.js","/assets/TripleSpeedometer-B9UdEeTg.js","/assets/Trudoyomkost-Ca4-hGBZ.js","/assets/UploadDropzone-hvFMnm8r.js","/assets/UsersActivity-DLvwZcHG.js","/assets/UsersManagement-Cd5Wayhw.js","/assets/VerifixPage-DEeh5iWy.js","/assets/VerifixParity-CICLKVoT.js","/assets/VfxApiMap-CjSoWDMG.js","/assets/VfxDictionaries-C15GKhTt.js","/assets/VfxEmployees-D4Wz0psQ.js","/assets/VfxHrMoves-D5kL6ARS.js","/assets/VfxJobs-BcdzLvlz.js","/assets/VfxPhoto-B83P4Ntk.js","/assets/VfxShifts-CxwBkZGa.js","/assets/VfxState-DzMNnSRe.js","/assets/VfxTimebooks-aJ8K_oSS.js","/assets/VfxTimesheet-DJ-VZtLk.js","/assets/WatchProgress-mnRgdfqv.js","/assets/WebLogin-Cht1jVEh.js","/assets/WeightsEditor-CA97vuAb.js","/assets/WorkersAttendance-Cco0IQ88.js","/assets/WorkersComposition-iRxTiemR.js","/assets/WorkersMovements-CJhLeo3W.js","/assets/WorkersPage-BWIYfjzj.js","/assets/Zagruzka-CLQjgWNR.js","/assets/ZagruzkaCell-BVT1Hwbr.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-DitIAsMS.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BvPCi23r.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Ot8tSNcI.js","/assets/broadcastTree-DQ1Ggh_6.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-_Jph2uFF.js","/assets/cellMoveRefusal-BiSv3SCx.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-CePSM5Q1.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-1cw7NuFV.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CU-NznUW.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-jkTT76Ym.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-Q3Ha_7pQ.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-DalHq1G4.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-CAIQMB-P.js","/assets/index-CpW4f0H7.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BMhb4AwT.js","/assets/kundalik-kaizen-Cdq8-wU1.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CbVoUpRV.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-Dp-cfJ2t.js","/assets/marks-Rp6FIBsN.js","/assets/medShared-C-E6ma40.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-C34OpujK.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BJgFSYvn.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-B4peV4W5.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-C9y82d1p.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-CIB-vMWG.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Dp-3RyBt.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DJ2ZO2Cz.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-fQd73Beq.js","/assets/useInfiniteQuery-CwqKfHB-.js","/assets/useLeaveGuard-DS1Mjgjz.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-D5pl5UyC.js","/assets/useOpenParam-DNys3vev.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-CML7phAH.js","/assets/useStatusBands-BWP2hsLg.js","/assets/useUrlScope-BgfhNaEB.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-BBu_ij5u.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-In5fN6Ig.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-DyZFlENu.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CuDQuJhp.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C_pTJQr0.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
