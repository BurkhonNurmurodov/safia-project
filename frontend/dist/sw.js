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

const BUILD = "2026-12-23T11:54:16.438Z";
const PRECACHE = ["/","/assets/AdminPage-Hkv0lui6.js","/assets/AdminTabs-BqwdU3qQ.js","/assets/AiKeys-Bj7eG_HF.js","/assets/AnalysisBoard-DtGzwWbw.js","/assets/ApiAccess-Krw7UWvr.js","/assets/AppLauncher-DwLWqOvi.js","/assets/Arc-Ddq-Kgqv.js","/assets/Assessment-mPu2SAZd.js","/assets/AssessmentGrade-p7tbVlsp.js","/assets/AssessmentList-BMSFGpY4.js","/assets/Assistant-BjPqJP3g.js","/assets/AttendanceCleanup-BtK6GnXf.js","/assets/AttendanceUpload-BqIPRIXe.js","/assets/AttestSettings-sxXxyxlY.js","/assets/Attestation-CpyipXCy.js","/assets/AuditPhotos-D02q6peP.js","/assets/AuditTable-DeV2PjDc.js","/assets/Audits-Cd0pHa_4.js","/assets/BackButton-BsixLR_b.js","/assets/BoardHero-ClPi1KhL.js","/assets/BolimsModal-j-CW2wCm.js","/assets/Brak-BOjcWT2n.js","/assets/BrigadirProfile-DmmMKjHm.js","/assets/BrigadirsKpi-CuP1qUdM.js","/assets/Broadcast-CE68SjKS.js","/assets/BroadcastReceivers-C9RpgueC.js","/assets/BroadcastRecord-CFnzYFmm.js","/assets/CatLockNotice-D6bhGfCN.js","/assets/CategoryLegendModal-DzvL1ESp.js","/assets/CellConcerns-2HcbIZEh.js","/assets/CellDetails-Bi-RNx0U.js","/assets/CellFormModal-iQUPI-fx.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-BmfIM4PF.js","/assets/Cells-COBwAWyE.js","/assets/ColumnFilter-D0BxQpeC.js","/assets/ColumnsPicker-p4NsYt_L.js","/assets/CommentsModal-BXlDJbeD.js","/assets/ComparisonTable-HJf5lNc2.js","/assets/Concerns-_LpA_94w.js","/assets/ConcernsPieces-B6hTT8d4.js","/assets/ConnectClaude-Cm8cLE5O.js","/assets/ContainerBolims-DsEJZN2F.js","/assets/ContainerFlow-Dwa5fMnB.js","/assets/ContainerTotalsCard-CmzRdTGS.js","/assets/Containers-Bh4NAuDG.js","/assets/CountStepper-FqzjQi7h.js","/assets/Daily-CrVkiC2u.js","/assets/DataSources-4Y58-fag.js","/assets/DataTable-B8wudSgP.js","/assets/DateRangePicker-BpY_s0QK.js","/assets/DayReportView-uagFTFTh.js","/assets/DayStepper-DKfv88UA.js","/assets/DayStrip-C3bwSXY-.js","/assets/DbBackup-DiFcBUbH.js","/assets/Defects-_b8zJkaY.js","/assets/DifferenceBreakdown-ia_qytSe.js","/assets/DocAudit-DEMO0OqP.js","/assets/DoneNoteModal-vArmjGWN.js","/assets/Downtime-LaSXs9b8.js","/assets/Education-CYorrKn9.js","/assets/EducationGuide-29br1RZp.js","/assets/EducationLesson-DQZ9VWH6.js","/assets/EmptyState-BN353vpQ.js","/assets/Equipment-B_PlxoMb.js","/assets/EquipmentClean-poceaY5G.js","/assets/Exam-RFvwUoIe.js","/assets/ExamAdmin-DmhsNC84.js","/assets/Factories-CPW7mAss.js","/assets/FactorySelect-Cp861xWu.js","/assets/Gamification-Cd5YX7Kg.js","/assets/GroupBadge-Cdt3yBFg.js","/assets/HeatmapChart-cWqfgyx7.js","/assets/HourlyContainers-DAMl_OFK.js","/assets/HubSettings-DJQNil6B.js","/assets/HubTaskDetail-B3p6hjYZ.js","/assets/HubTasks-BQbT68tN.js","/assets/IdleCell-5Cn9zh2F.js","/assets/IdleOwners-CI3HNA3E.js","/assets/IdleSolutions-DdqN_eU5.js","/assets/KPICard-CuntcylU.js","/assets/Kaizen-BvlTiYJ3.js","/assets/KaizenSettings-CA7jGEBD.js","/assets/Kelish-ChjUtZ-T.js","/assets/Kitchen-O92p0l5F.js","/assets/KpiBits-CI-RQX-L.js","/assets/KpiDeltaCard-D94y_e60.js","/assets/KruAudits-B2eGzKfw.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-C6mcRqlA.js","/assets/Layout-DE9bxlHS.js","/assets/LeaderAppeal-27BzEZY4.js","/assets/LeaderDailyTasks-xGFIx5iW.js","/assets/LeaderDayReport-DCMp-GUy.js","/assets/LeaderNotCounting-BixebTw9.js","/assets/LeaderTasksAdmin-BDZoxKOV.js","/assets/LeaderUnitReport-RJHnEMqh.js","/assets/Leaderboard-DnUPvSj7.js","/assets/Leaders-CjygQN3X.js","/assets/LeadersKpi-C6UOG60y.js","/assets/LessonLabel-BEM-HBZT.js","/assets/Lightbox-CCBJTBDT.js","/assets/LiveOverview-D7eZJjAX.js","/assets/Login-Dt_Q5eIG.js","/assets/Logs-BXedkpMc.js","/assets/LostWorkers-CiJLFcAk.js","/assets/MailSettings-CkCbsu45.js","/assets/Mailing-DY4fnDYt.js","/assets/MedCheck-CfKqelmE.js","/assets/MedToday-B9uopBkq.js","/assets/MedTrend-DBf0WAfI.js","/assets/Meter-Dl-fRB7U.js","/assets/NotFound-BM-KCvLC.js","/assets/Notifications-DDNjXDjM.js","/assets/NotionTasks-BQG1YwM7.js","/assets/NotionTrackerSettings-DQGp5s0v.js","/assets/Ontime-BKLv15NC.js","/assets/OrgChart-DSXgKgIi.js","/assets/Ovens-kclqZVl2.js","/assets/OvensSettings-D9ZFxr5m.js","/assets/Overview-D066uNZ8.js","/assets/OwnerChip-DrwzOMCc.js","/assets/Pagination-BJftMcPw.js","/assets/People-BDEnvERT.js","/assets/PerenaladkaFactTable-ZP80rMSO.js","/assets/Permissions-BKgDL-1W.js","/assets/PersonCard-2yErSsxx.js","/assets/PersonTests-MSMqvnRZ.js","/assets/PersonTile-D60zJLse.js","/assets/PlanFulfillment-M65ZfG7f.js","/assets/PlanRequest-CAYQO9wu.js","/assets/PlanRequests-CvWZPqlQ.js","/assets/Production-DtTjVgUD.js","/assets/ProductionUpload-DOh8ZiZG.js","/assets/Profile-WtVLueSg.js","/assets/ProfileAvatar-BVFiG_E_.js","/assets/ProfilesManagement-DVaDZRHB.js","/assets/ProofCamera-CaRwE6jU.js","/assets/ProofPhoto-MTSRZtVn.js","/assets/PublicEducation-DFOj3QGA.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-BZv8WN8e.js","/assets/RawRows-CaM7FB9r.js","/assets/Reports-BYOtVSSP.js","/assets/RequestStateChip-CW9SHGKU.js","/assets/RichTextEditor-Dn9bq94u.js","/assets/RoundTimes-CYTzlqk2.js","/assets/SaveState-BP5Rvm03.js","/assets/SdPanelSettings-UQ6SFYht.js","/assets/SearchInput-BCJctqo3.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-BBT6rmih.js","/assets/ShiftDaily-UmEZcIzf.js","/assets/ShiftTimes-DWMBeR_H.js","/assets/SittingWhen-vnkzxMUR.js","/assets/SkuDetails-CLl9VCxG.js","/assets/SkuHistory-B5Hmqin1.js","/assets/Skus-DWdnStel.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-BFy7BotC.js","/assets/Staff-DsBCthP6.js","/assets/StaffListAtCheck-xfHOhLt6.js","/assets/StatusBadge-CxaUCJ64.js","/assets/StatusBandsModal-0kFSSfOE.js","/assets/TargetGoal-Bso7MVOb.js","/assets/Targets-CaEyW5hz.js","/assets/TaskerResults-tLoPTjB0.js","/assets/TaskerSettings-X4skFWlZ.js","/assets/Tasks-UkKux3nV.js","/assets/TechAnalytics-U9LcNvLh.js","/assets/TechArchive-DD2Vey9z.js","/assets/TechCells-DDP6Q0P_.js","/assets/TechEntry-BKNiUcPY.js","/assets/TechJournal-D52kxcqm.js","/assets/TechProblems-DdMBnTN3.js","/assets/TechReport-CAxWUi_M.js","/assets/TechRooms-DzE9kQLI.js","/assets/TechStandards-Z6I4SDOD.js","/assets/TelegramClaude-B_PD5e6K.js","/assets/TestProfiles-5aRULlGd.js","/assets/TgProfile-D5Uy0Eja.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-B8r9946U.js","/assets/TranslationsEditor-B_BBFY6n.js","/assets/TrelloAnalytics-BVMUJXrH.js","/assets/TrelloSettings-BnZQkYAC.js","/assets/TrendChart-D13vTA5r.js","/assets/TripleSpeedometer-DTfJuiXV.js","/assets/Trudoyomkost-BX-zo37L.js","/assets/UploadDropzone-oNj67r_U.js","/assets/UsersActivity-C9bkq6a0.js","/assets/UsersManagement-1yIq5jhe.js","/assets/VerifixPage-Cyp_Yjr-.js","/assets/VerifixParity-CtD7kIPd.js","/assets/VfxApiMap-BksxHCGK.js","/assets/VfxDictionaries-D9-QZcI1.js","/assets/VfxEmployees-CVyoNAqp.js","/assets/VfxHrMoves-DqFBCPGG.js","/assets/VfxJobs-ClS7_wns.js","/assets/VfxPhoto-DMYyZMWi.js","/assets/VfxShifts-D1Vu2Ij5.js","/assets/VfxState-CCpSkEJE.js","/assets/VfxTimebooks-D5IybXAw.js","/assets/VfxTimesheet-EcLxZDkW.js","/assets/WatchProgress-_c74bwWU.js","/assets/WebLogin-BXTjoGSe.js","/assets/WeightsEditor-UMMKBxUZ.js","/assets/WorkersAttendance-BGFoT8jQ.js","/assets/WorkersComposition-CH_iEL6G.js","/assets/WorkersMovements-BADBPYHt.js","/assets/WorkersPage-7OzQiu_q.js","/assets/Zagruzka-1XWxSOV0.js","/assets/ZagruzkaCell-C4eC13NA.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-BiKFviZ_.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-ez_L44tA.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-cd3mv-4F.js","/assets/attest-U3cnQwlo.jpg","/assets/attestText-BsOAFxGf.js","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Dz53nu-b.js","/assets/broadcastTree-C6GBro6G.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BPUuexGZ.js","/assets/cellMoveRefusal-DfhH9Qkn.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-BSH2vf8f.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-B4z70Chj.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CJqWfzBS.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BtOenAhv.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DCwXMtwA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-BkbtNJfy.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BUmOV6To.js","/assets/index-BvCeFsOk.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BwfDbySm.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CqIA5S_M.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-DWzVfx0P.js","/assets/marks-IDv3OEDv.js","/assets/medShared-DY8a1zvd.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-Cn_N6Cbq.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CD16vAec.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Cno9ian4.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CVW8DTTT.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-vW8-wVp6.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-sGou0BuM.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Dc5gwcXH.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Bo3X8jxF.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-BfvPNY4C.js","/assets/useInfiniteQuery-dK74W0WK.js","/assets/useLeaveGuard-CfE2NLnt.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-faXvELxH.js","/assets/useOpenParam-BsSQ-m9I.js","/assets/usePublicEducation-DeGTe-gz.js","/assets/useStatusBands-DenFNnWr.js","/assets/useUrlScope-o-Gp_vEW.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-Cvb0GPEa.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-RxXAOmUo.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-DRp7fdGS.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-QYh6p8rS.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
