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

const BUILD = "2026-12-22T09:55:17.372Z";
const PRECACHE = ["/","/assets/AdminPage-QCx0xvDK.js","/assets/AdminTabs-CMb4eoKz.js","/assets/AiKeys-BcZEoBc3.js","/assets/AnalysisBoard-Y7B8G64d.js","/assets/ApiAccess-CIa0hvFK.js","/assets/AppLauncher-CRXqyGzj.js","/assets/Arc-C884cOFT.js","/assets/Assessment-BUe6gRqU.js","/assets/AssessmentGrade-EFJXx1zP.js","/assets/AssessmentList-K0KAcWo5.js","/assets/Assistant-rPmJL7mc.js","/assets/AttendanceCleanup-DvMpB6jA.js","/assets/AttendanceUpload-p3Q1daf5.js","/assets/AttestSettings-DEcYujgW.js","/assets/Attestation-HCF5fft8.js","/assets/AuditPhotos-tTwryW6r.js","/assets/AuditTable-CY-78V8n.js","/assets/Audits-DWJm5lXI.js","/assets/BackButton-DDVl6P57.js","/assets/BoardHero-C7WWuKoE.js","/assets/BolimsModal-CZoRxS7a.js","/assets/Brak-B0uwHTaL.js","/assets/BrigadirProfile-Ct2WlIkg.js","/assets/BrigadirsKpi-Bp1wKDZ5.js","/assets/Broadcast-Bu3ZXtUL.js","/assets/BroadcastReceivers-ZGaM5l12.js","/assets/BroadcastRecord-DMwz-6Y2.js","/assets/CatLockNotice-BcI3OmKb.js","/assets/CategoryLegendModal-D1MngsVl.js","/assets/CellConcerns-CGe4LQXc.js","/assets/CellDetails-Bj5NvOOI.js","/assets/CellFormModal-BXXte4hQ.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-DKNp56Qf.js","/assets/Cells-BQOYziJR.js","/assets/ColumnFilter-D_Ddswot.js","/assets/ColumnsPicker-m-M6cnw-.js","/assets/CommentsModal-CJEphdVU.js","/assets/ComparisonTable-BaFjOEIM.js","/assets/Concerns-toqIx3Yl.js","/assets/ConcernsPieces-Bbx8gE6l.js","/assets/ConnectClaude-DZENfoLn.js","/assets/ContainerBolims-dkrKnrh8.js","/assets/ContainerFlow-B0chf6EY.js","/assets/ContainerTotalsCard-43317vcj.js","/assets/Containers-3lNro5O8.js","/assets/CountStepper-2itBplfX.js","/assets/Daily-Br8czz4B.js","/assets/DataSources-D5N7wVkT.js","/assets/DataTable-DmPntZYX.js","/assets/DateRangePicker-COYHqHK1.js","/assets/DayReportView-DPUQJNQg.js","/assets/DayStepper-CryWoKip.js","/assets/DayStrip-3sMEwxCe.js","/assets/DbBackup-CnVIM_0B.js","/assets/Defects-CEHkLmC4.js","/assets/DifferenceBreakdown-CSJP61HY.js","/assets/DocAudit-B4pvZCQF.js","/assets/DoneNoteModal-NaulXudl.js","/assets/Downtime-Piw1m_uF.js","/assets/Education-Dv0vRufq.js","/assets/EducationGuide-CjBz-eos.js","/assets/EducationLesson-QlwWpPq2.js","/assets/EmptyState-DhDvbaa4.js","/assets/Equipment-DGpz_sW6.js","/assets/EquipmentClean-Dq5t3Pba.js","/assets/Exam-Dmh2hiLG.js","/assets/ExamAdmin-C631DIYf.js","/assets/Factories-DOh6Eg9R.js","/assets/FactorySelect-O-XYhfiK.js","/assets/Gamification-CEn2nNM8.js","/assets/GroupBadge-Dv3xvS_z.js","/assets/HeatmapChart-B3dnZ4Yj.js","/assets/HourlyContainers-DEM8ss5O.js","/assets/HubSettings-C9bXFnTS.js","/assets/HubTaskDetail-BPzd3ErH.js","/assets/HubTasks-qahfWx0k.js","/assets/IdleCell-0gvKYvof.js","/assets/IdleOwners-6SQdCtXv.js","/assets/IdleSolutions-BRAN48wW.js","/assets/KPICard-CXicRatq.js","/assets/Kaizen-CIAdmsR_.js","/assets/Kelish-CkcD0geN.js","/assets/Kitchen-BrTRKO0E.js","/assets/KpiBits-L53pNMwn.js","/assets/KpiDeltaCard-Ddn9KTup.js","/assets/KruAudits-DmyfKYNB.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-OOHjs7xD.js","/assets/Layout-BAW84PY_.js","/assets/LeaderAppeal-BPOO2dbZ.js","/assets/LeaderDailyTasks-AYokpzdG.js","/assets/LeaderDayReport-C_xo0NuE.js","/assets/LeaderNotCounting-C__DW2A4.js","/assets/LeaderTasksAdmin-DcOZgbv6.js","/assets/LeaderUnitReport-Cbgbhi2j.js","/assets/Leaderboard-BxbmMReF.js","/assets/Leaders-BC6A9UTD.js","/assets/LeadersKpi-Cz-NNt8S.js","/assets/Lightbox-C7Vk46-_.js","/assets/LiveOverview-AvUciW3H.js","/assets/Login-dYnyK9wr.js","/assets/Logs-aKnjm98t.js","/assets/LostWorkers-kX3I6lSC.js","/assets/MailSettings-97lY42Gg.js","/assets/Mailing-vdtsmMv7.js","/assets/MedCheck-CQOZqbJw.js","/assets/MedToday-B3awX8LL.js","/assets/MedTrend-CVtIfpQy.js","/assets/Meter-DfnOpExU.js","/assets/NotFound-DbUon9Uy.js","/assets/Notifications-Cq8VJZX7.js","/assets/NotionTasks-C4rnJSh7.js","/assets/NotionTrackerSettings-DyvUa5Yh.js","/assets/Ontime-mvT03HIL.js","/assets/OrgChart-B6SyUavb.js","/assets/Ovens-C9arXMUl.js","/assets/OvensSettings-Cf6vkwt7.js","/assets/Overview-Br-qGEsA.js","/assets/OwnerChip-BhNdlaRL.js","/assets/Pagination-3EXA2SMG.js","/assets/People-D8Sj1iz5.js","/assets/PerenaladkaFactTable-mWs5cTOQ.js","/assets/Permissions-Bx0zJ3Qv.js","/assets/PersonCard-0QIsBVSw.js","/assets/PersonTests-B_opGPPJ.js","/assets/PersonTile-BHQ2I0y7.js","/assets/PlanFulfillment-Cq8sVDXQ.js","/assets/Production-CRWdcFlt.js","/assets/ProductionUpload-DTmqSXLn.js","/assets/Profile-_n1H5Oxh.js","/assets/ProfileAvatar-Cp3VP5mk.js","/assets/ProfilesManagement-Bvg9U2J8.js","/assets/ProofCamera-DTzT6TM8.js","/assets/ProofPhoto-1X9KmVtZ.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-CXCaDLOG.js","/assets/RawRows-BL22RqKV.js","/assets/Reports-BiDxYWy6.js","/assets/RequestStateChip-DT2zRrXW.js","/assets/RichTextEditor-vXyX9EEd.js","/assets/RoundTimes-COXEJAM1.js","/assets/SaveState-C0qGWn5C.js","/assets/SdPanelSettings-Cn3_dChO.js","/assets/SearchInput-BA-pPPxR.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DJbrDmVI.js","/assets/ShiftDaily-FlyMGsAD.js","/assets/ShiftTimes-s5VdHdLU.js","/assets/SkuDetails-B-q5mO37.js","/assets/SkuHistory-D1yaYK-v.js","/assets/Skus-Dcipzp12.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-C6IkC3Ze.js","/assets/Staff-nhWJ22Nq.js","/assets/StaffListAtCheck-BMpP8zHm.js","/assets/StatusBadge-BE9-uT-M.js","/assets/StatusBandsModal-BHCZAX1l.js","/assets/TargetGoal-BM_y-eeg.js","/assets/Targets-BWuv5Wff.js","/assets/TaskerResults-Dsj9qJjd.js","/assets/TaskerSettings-CIutFngX.js","/assets/Tasks-DmkVgSEN.js","/assets/TechAnalytics-ChsTsKoq.js","/assets/TechArchive-B486UdN9.js","/assets/TechCells-Dt1maqg-.js","/assets/TechEntry-B7iummQS.js","/assets/TechJournal-BNRUVEBd.js","/assets/TechProblems-S56sf1Uc.js","/assets/TechReport-B9oCqFj6.js","/assets/TechRooms-DnYWySbg.js","/assets/TechStandards-CLx7a7Aq.js","/assets/TelegramClaude-BixS8P3_.js","/assets/TestProfiles-42kMkBSm.js","/assets/TgProfile-NiatlH83.js","/assets/TimeWheelPicker-CbgGQoS8.js","/assets/Tooltip-Uo36ea_n.js","/assets/TranslationsEditor-CqyLf4lW.js","/assets/TrelloAnalytics-BbXDTBvg.js","/assets/TrelloSettings-f18ttmbW.js","/assets/TrendChart-un4OW36h.js","/assets/TripleSpeedometer-B7eztLUf.js","/assets/Trudoyomkost-BASBYIMY.js","/assets/UploadDropzone-CK_dbNgS.js","/assets/UsersActivity-CZBc5MVx.js","/assets/UsersManagement-DeaHvOxL.js","/assets/VerifixPage-8q7wulbE.js","/assets/VerifixParity-D-Y7oo1T.js","/assets/VfxApiMap-CO0-A6w7.js","/assets/VfxDictionaries-DgKoQwjn.js","/assets/VfxEmployees-CCYpcB9b.js","/assets/VfxHrMoves-BmYy8XWs.js","/assets/VfxJobs-DG_uoMdF.js","/assets/VfxPhoto-ChW2IOS9.js","/assets/VfxShifts-7LatGq1A.js","/assets/VfxState-CBNlHPUY.js","/assets/VfxTimebooks-DjuwoO2A.js","/assets/VfxTimesheet-mcff_htQ.js","/assets/WatchProgress-EgyOIe9C.js","/assets/WebLogin-DjoP-0yN.js","/assets/WeightsEditor-824KDkI9.js","/assets/WorkersAttendance-DsgmMOLN.js","/assets/WorkersComposition-C-6V2y1D.js","/assets/WorkersMovements-CLGgq10n.js","/assets/WorkersPage-BEZUGF7z.js","/assets/Zagruzka-CqkRytpT.js","/assets/ZagruzkaCell-lMZV4b7U.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-ZtEFNdCi.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BSPihVoZ.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-AMSPpjeX.js","/assets/broadcastTree-DnVlDA2k.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BcCdii5l.js","/assets/cellMoveRefusal-IAIQX9eU.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-BHVARJMU.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BhLlAzjP.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-D2hSM7BJ.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-Yw-iDC4K.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-Q3Ha_7pQ.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-BWMB5xBo.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-Bt3e_Dt8.css","/assets/index-C8DmMPMu.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-jm0o9xk1.js","/assets/kundalik-kaizen-Cdq8-wU1.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DL8m4pdq.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-DQRwjmuG.js","/assets/marks-DQWhldHW.js","/assets/medShared-B_ITIkAC.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CD5cCNKh.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CosjtbkP.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-T9mFb-5q.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Rd3VK4En.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/techShared-Bwp-I6OT.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DcTTxUqY.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DnKapQ76.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-CAlqY46y.js","/assets/useInfiniteQuery-Bk0TW7WF.js","/assets/useLeaveGuard-DI-YUk3m.js","/assets/useMutation-8xZ-gET8.js","/assets/useOpenParam-BOWs3AMl.js","/assets/useStatusBands-CzhGaYwj.js","/assets/useUrlScope-DtWYPW8A.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-B7HTNuwK.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-CwbwJSIp.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BDU9qVKZ.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DawTsOOP.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C_pTJQr0.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
