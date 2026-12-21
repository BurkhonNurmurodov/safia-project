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

const BUILD = "2026-12-21T12:27:34.515Z";
const PRECACHE = ["/","/assets/AdminPage-Dlxb4mT8.js","/assets/AdminTabs-iTlDgoZO.js","/assets/AiKeys-a11piCRB.js","/assets/AnalysisBoard-Dbv1k6g3.js","/assets/ApiAccess-E3V4Yxys.js","/assets/AppLauncher-uYOxe7rE.js","/assets/Arc-Bo1_VQjp.js","/assets/Assessment-DQksReVm.js","/assets/AssessmentGrade-9vsEclGo.js","/assets/AssessmentList-CCIOk4yU.js","/assets/Assistant-Brj8AzLP.js","/assets/AttendanceCleanup-CQyIoC4n.js","/assets/AttendanceUpload-XurLz-Hi.js","/assets/AttestSettings-CE3CaQ4c.js","/assets/Attestation-DaOFRM83.js","/assets/AuditPhotos-VmjasBjA.js","/assets/AuditTable-CZtkijCc.js","/assets/Audits-C78xGlQx.js","/assets/BackButton-C3MdrUFd.js","/assets/BoardHero-DNOAsidl.js","/assets/BolimsModal-CUfKq95X.js","/assets/Brak-BxcJwYdu.js","/assets/BrigadirProfile-CMFyGLe2.js","/assets/BrigadirsKpi-D_rOVlzw.js","/assets/Broadcast-Cg7SFVyq.js","/assets/BroadcastReceivers-BID_lQdm.js","/assets/BroadcastRecord-CnAgHYBW.js","/assets/CatLockNotice-BJB98ity.js","/assets/CategoryLegendModal-FL3wah47.js","/assets/CellConcerns-3aF6nhsI.js","/assets/CellDetails-BA9k1Z5j.js","/assets/CellFormModal-C-1kl0Pm.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-zH3FNw2D.js","/assets/Cells-KFirneuh.js","/assets/ColumnFilter-8EqtHm6t.js","/assets/ColumnsPicker-CXwTqPu1.js","/assets/CommentsModal-XOAGqlUB.js","/assets/ComparisonTable-DkJiJk08.js","/assets/Concerns-Ct1J90g6.js","/assets/ConcernsPieces-DNtROtEf.js","/assets/ConnectClaude-VuvVMZQV.js","/assets/ContainerBolims-D9CXGg8Y.js","/assets/ContainerFlow-D-uaevaL.js","/assets/ContainerTotalsCard-BdDTvWd4.js","/assets/Containers-BMXoznwz.js","/assets/CountStepper-BU5rFZqb.js","/assets/Daily-D1ZXMA2J.js","/assets/DataSources-drgeY1Ny.js","/assets/DataTable-BfDO6_2P.js","/assets/DateRangePicker-DsncmsEs.js","/assets/DayReportView-DNAm_4XI.js","/assets/DayStepper-CKv7RgZG.js","/assets/DayStrip-y_-FN5J5.js","/assets/DbBackup-C-Lv3ibn.js","/assets/Defects-CHlc4wiR.js","/assets/DifferenceBreakdown-D5YDwhP1.js","/assets/DocAudit-Dw1Weu7D.js","/assets/DoneNoteModal-Dvw022Wr.js","/assets/Downtime-BErZoHH6.js","/assets/Education-DKREnwQZ.js","/assets/EducationGuide-BZIboke8.js","/assets/EducationLesson-BuWuEVhE.js","/assets/EmptyState-C7oJ0rB2.js","/assets/Equipment-DGIoFdrm.js","/assets/EquipmentClean-Dwhqmx36.js","/assets/Exam-C7mmm3qj.js","/assets/ExamAdmin-XB2rO0_O.js","/assets/Factories-BTtKLJ0G.js","/assets/FactorySelect-12ze9-Td.js","/assets/Gamification-xyY-gcWV.js","/assets/GroupBadge-D_YYmmmA.js","/assets/HeatmapChart-BXIe4vGR.js","/assets/HourlyContainers-PvE6kx9e.js","/assets/HubSettings-CT2CEqVY.js","/assets/HubTaskDetail-ASbCybdm.js","/assets/HubTasks-DQ2TAkpT.js","/assets/IdleCell-aSHdD9Je.js","/assets/IdleOwners-Cf1yakFl.js","/assets/IdleSolutions-CKixE6n0.js","/assets/KPICard-TBbVlPkA.js","/assets/Kaizen-fgckecXV.js","/assets/Kelish-zz3VWvpx.js","/assets/Kitchen-BPtwFl4T.js","/assets/KpiBits-Bsjzpgqx.js","/assets/KpiDeltaCard-CPXNzyKy.js","/assets/KruAudits-CjeFy3Pj.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-DROj2w_7.js","/assets/Layout-UIDCRFP9.js","/assets/LeaderAppeal-ceIr-eMf.js","/assets/LeaderDailyTasks-CnxQZdgb.js","/assets/LeaderDayReport-CmA6bemE.js","/assets/LeaderNotCounting-pvXvYALP.js","/assets/LeaderTasksAdmin-NFQpNFz9.js","/assets/LeaderUnitReport-adwn8ARe.js","/assets/Leaderboard-BXKiIn4J.js","/assets/Leaders-BhI1FRx3.js","/assets/LeadersKpi-DqaqZUf0.js","/assets/Lightbox-WWxrpu1v.js","/assets/LiveOverview-D-yScUvk.js","/assets/Login-DLk_xt__.js","/assets/Logs-jM6QnArj.js","/assets/LostWorkers-BUWeHY1W.js","/assets/MailSettings-tQR3eGIL.js","/assets/Mailing-CVJfCk4z.js","/assets/MedCheck-BxtUGWSQ.js","/assets/MedToday-DB1Zohsf.js","/assets/MedTrend-CrHTuQ-H.js","/assets/Meter-Clrj4-Ii.js","/assets/NotFound-iYQUKQl-.js","/assets/Notifications-_6S68CBj.js","/assets/NotionTasks-u11Re8FK.js","/assets/NotionTrackerSettings-CrusnjaX.js","/assets/Ontime-BBZHRGLu.js","/assets/OrgChart-BF-Mgddt.js","/assets/Ovens-BzcDg_LV.js","/assets/OvensSettings-CnTse6P6.js","/assets/Overview-BhahtQCr.js","/assets/OwnerChip-BG7p5mS0.js","/assets/Pagination-DbFxIk6N.js","/assets/People-CLromnZK.js","/assets/PerenaladkaFactTable-CL_3JOvZ.js","/assets/Permissions-D8rSvLXD.js","/assets/PersonCard-CtQen89C.js","/assets/PersonTests-DbY--R4W.js","/assets/PersonTile-DSGZbgtn.js","/assets/PlanFulfillment-Cift2otN.js","/assets/Production-B9aQxt65.js","/assets/ProductionUpload-BNJSNL5-.js","/assets/Profile-CtK0ce4_.js","/assets/ProfileAvatar-Ba336RIt.js","/assets/ProfilesManagement-E5d62G0b.js","/assets/ProofCamera-DCKKz6Zy.js","/assets/ProofPhoto-BPhL4T2b.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-BNjdo_WV.js","/assets/RawRows-9xBtUSdX.js","/assets/Reports-LqW4xkAq.js","/assets/RequestStateChip-pkaE9D80.js","/assets/RichTextEditor-BKcZVifl.js","/assets/RoundTimes-DgQJr-v3.js","/assets/SaveState-Bz1AytK9.js","/assets/SdPanelSettings-delY2tLX.js","/assets/SearchInput-BM7UHY9d.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-BSU_Pjdf.js","/assets/ShiftDaily-B0H4VPBH.js","/assets/ShiftTimes-D2xaiLqz.js","/assets/SkuDetails-C00NzwsT.js","/assets/SkuHistory-BH5_sY48.js","/assets/Skus-DvfCJEUH.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-dpBTy8lM.js","/assets/Staff---3hbQLa.js","/assets/StaffListAtCheck-D5jtoqZQ.js","/assets/StatusBadge-CjHd7qiD.js","/assets/StatusBandsModal-DC5At0YD.js","/assets/TargetGoal-C5XlL9cr.js","/assets/Targets-B-ejcQ0Y.js","/assets/TaskerResults-CxZr6NEO.js","/assets/TaskerSettings-CL-qk7Y_.js","/assets/Tasks-kHJs5uLc.js","/assets/TechAnalytics-CJsCsthf.js","/assets/TechArchive-COgHWvFs.js","/assets/TechCells-C8RmmfiG.js","/assets/TechEntry-7WDa_Fhe.js","/assets/TechJournal-B8Z2vh3k.js","/assets/TechProblems-DiHoTIA9.js","/assets/TechReport-CjMY4D1z.js","/assets/TechRooms-D4C0Kz6S.js","/assets/TechStandards-CPl0IwJs.js","/assets/TelegramClaude-DPU3CjcA.js","/assets/TestProfiles-DOVUEPro.js","/assets/TgProfile-GRwm43H8.js","/assets/TimeWheelPicker-DNxf8fUi.js","/assets/Tooltip-Bi6uKNHH.js","/assets/TranslationsEditor-J1u83SqC.js","/assets/TrelloAnalytics-CDS1yjtw.js","/assets/TrelloSettings-CxriHmZT.js","/assets/TrendChart-rH_n1BzK.js","/assets/TripleSpeedometer-BldqMjhO.js","/assets/Trudoyomkost-XYXFHB4q.js","/assets/UploadDropzone-CU0Scxhu.js","/assets/UsersActivity-BM54S8Lm.js","/assets/UsersManagement-BkGHSjIb.js","/assets/VerifixPage-CebQTlAF.js","/assets/VerifixParity-_A7HyHTU.js","/assets/VfxApiMap-D2EpvzuH.js","/assets/VfxDictionaries-B8hedfEm.js","/assets/VfxEmployees-_FFiJlZ0.js","/assets/VfxHrMoves-F8y5vWoq.js","/assets/VfxJobs-CF1sgQ2O.js","/assets/VfxPhoto-jQtUcRT8.js","/assets/VfxShifts-BP3dstoz.js","/assets/VfxState-CLjmGlt2.js","/assets/VfxTimebooks-D-AA4IbN.js","/assets/VfxTimesheet-ByP__Nr3.js","/assets/WatchProgress-C7MY0p8a.js","/assets/WebLogin-BPH5zaH0.js","/assets/WeightsEditor-BF537ZJZ.js","/assets/WorkersAttendance-qFs_VefW.js","/assets/WorkersComposition-BP-gw19l.js","/assets/WorkersMovements-BvL3OPua.js","/assets/WorkersPage-CdC5Y8vd.js","/assets/Zagruzka-Br2AOpWH.js","/assets/ZagruzkaCell-ITPuDI5S.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-DtcvkJ-C.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BFIPjRfz.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DzAohKvg.js","/assets/broadcastTree-xxICA61Z.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CuYAZS1x.js","/assets/cellMoveRefusal-DjbqWycz.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-D_8sFT2U.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-TgxY-stM.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CqgQDJHO.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BDvvAnQ1.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-OgBdL29V.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-CAIJAMOK.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-C5EKL_Jj.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BEIY_F7a.css","/assets/index-BfJQmcAD.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-DutUBdM0.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BIkgrMik.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-Z54dK4Lp.js","/assets/marks-B3DJjw2Q.js","/assets/medShared-DdxZtDEk.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-hWblY-v9.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Y7dj5csz.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-ClB9aU_B.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CdFGfrX6.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DWD2ij1F.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Bs3XAYIW.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Cy1owVCJ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-BvQTOn9r.js","/assets/useLeaveGuard-BBOchYaR.js","/assets/useMutation-Bv-7A9kD.js","/assets/useOpenParam-D3hE_Wf0.js","/assets/useStatusBands-Ja0nMbbE.js","/assets/useUrlScope-BKFF3OJG.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-XMk5oSU8.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-B_I5InA0.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-B5iERIYO.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-q-gGEv1c.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
