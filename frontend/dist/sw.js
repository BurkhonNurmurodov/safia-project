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

const BUILD = "2026-12-23T13:34:26.594Z";
const PRECACHE = ["/","/assets/AdminPage-C3kwn91E.js","/assets/AdminTabs-Bcq25cl1.js","/assets/AiKeys--GQB5VKx.js","/assets/AnalysisBoard-hCK53H75.js","/assets/ApiAccess-Ca-xbvT6.js","/assets/AppLauncher-D1tiReyv.js","/assets/Arc-CkC4wbkl.js","/assets/Assessment-JBY9wyey.js","/assets/AssessmentGrade-CJTLe7Ke.js","/assets/AssessmentList-CyqjIbk2.js","/assets/Assistant-BErQNOWm.js","/assets/AttendanceCleanup-BoxuQWSM.js","/assets/AttendanceUpload-DMA_AXMb.js","/assets/AttestSettings-C42OOb-e.js","/assets/Attestation-otpnVUeN.js","/assets/AuditPhotos-Oqgslznb.js","/assets/AuditTable-CTuQa7yD.js","/assets/Audits-B8CoZztS.js","/assets/BackButton-Dy9zaWSN.js","/assets/BoardHero-HlhyhZrb.js","/assets/BolimsModal-DIntn2w0.js","/assets/Brak-R8xs9he-.js","/assets/BrigadirProfile-DiaVWYTk.js","/assets/BrigadirsKpi-DexdFXiT.js","/assets/Broadcast-Cl7lGbox.js","/assets/BroadcastReceivers-BxThyAeW.js","/assets/BroadcastRecord-YAXhiKV9.js","/assets/CatLockNotice-CFSF6aaC.js","/assets/CategoryLegendModal-BMR-fBgt.js","/assets/CellConcerns-cSaYy39s.js","/assets/CellDetails-Dv7Y1a1N.js","/assets/CellFormModal-DwY6J0Kc.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-D08wdqH1.js","/assets/Cells-CPNNGI6G.js","/assets/ColumnFilter-Dm3F5r-U.js","/assets/ColumnsPicker-g7E20Tck.js","/assets/CommentsModal-CNtCJslV.js","/assets/ComparisonTable-L5t6xfT6.js","/assets/Concerns-4Np25b3y.js","/assets/ConcernsPieces-BMOYh9QJ.js","/assets/ConnectClaude-CqnRGcO0.js","/assets/ContainerBolims-tnTjC81X.js","/assets/ContainerFlow-BidokufT.js","/assets/ContainerTotalsCard-BJoaYTZY.js","/assets/Containers-CvYZuy_2.js","/assets/CountStepper-C8iGY58H.js","/assets/Daily-xlq6rEA7.js","/assets/DataSources-COXxUQTu.js","/assets/DataTable-CkvP_3hU.js","/assets/DateRangePicker-BObsR5u7.js","/assets/DayReportView-PZ0H74gq.js","/assets/DayStepper-59pqzgHQ.js","/assets/DayStrip-9FzPa9VR.js","/assets/DbBackup-uqL51ggW.js","/assets/Defects-C0wHdhyq.js","/assets/DifferenceBreakdown-Drpa5vHN.js","/assets/DocAudit-C4lxgaf6.js","/assets/DoneNoteModal-B0kSAnYj.js","/assets/Downtime-CNCSl7Lb.js","/assets/Education-DUvazEZK.js","/assets/EducationGuide-4utUA5xz.js","/assets/EducationLesson-BztV9ogD.js","/assets/EmptyState-bJwsxYLY.js","/assets/Equipment-DD4V3Sl9.js","/assets/EquipmentClean-BObdWD4s.js","/assets/Exam-ChX1ROdm.js","/assets/ExamAdmin-CroluLTR.js","/assets/Factories-L1Uwud8j.js","/assets/FactorySelect-COMMvzOf.js","/assets/Gamification-BfPQUweJ.js","/assets/GroupBadge-BE5uNBMb.js","/assets/HeatmapChart-q-JEwImV.js","/assets/HourlyContainers-BUfXfpih.js","/assets/HubSettings-ON6r1mvN.js","/assets/HubTaskDetail-pDx-cQbf.js","/assets/HubTasks-DyYcS9d8.js","/assets/IdleCell-B86XYQq_.js","/assets/IdleOwners-DiiNeyb0.js","/assets/IdleSolutions-8kpmNyhU.js","/assets/KPICard-C31BgJKp.js","/assets/Kaizen-DFrQfc_i.js","/assets/Kelish-Bbay-ncR.js","/assets/Kitchen-C6P6wo1B.js","/assets/KpiBits-BF1cU9li.js","/assets/KpiDeltaCard-C3WMHMH-.js","/assets/KruAudits-Bi0Bb9oo.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-f-sKHZFQ.js","/assets/Layout-COw3die9.js","/assets/LeaderAppeal-Bt9Nu-nL.js","/assets/LeaderDailyTasks-zB23-LVr.js","/assets/LeaderDayReport-a-jj1xYU.js","/assets/LeaderNotCounting-xaCL-kM4.js","/assets/LeaderTasksAdmin-B0pi62K4.js","/assets/LeaderUnitReport-CeD6jWKa.js","/assets/Leaderboard-BlxZjha2.js","/assets/Leaders-N0aJob0E.js","/assets/LeadersKpi-D-Unrdmu.js","/assets/LessonLabel-DDLCyjTg.js","/assets/Lightbox-CM1v0lYY.js","/assets/LiveOverview-DC1cYWUY.js","/assets/Login-BUyBZW3n.js","/assets/Logs-D2GAlSMy.js","/assets/LostWorkers-CfDI4YRH.js","/assets/MailSettings-BFKv_n8v.js","/assets/Mailing-BzMeYiGl.js","/assets/MedCheck-C7-C9ZYs.js","/assets/MedToday-BGYuMBpx.js","/assets/MedTrend-BW3f7PX6.js","/assets/Meter-AKdsM52A.js","/assets/NotFound-W51c2ZaC.js","/assets/Notifications-CwSfAcs-.js","/assets/NotionTasks-cVjs7C8l.js","/assets/NotionTrackerSettings-D3cLXPOU.js","/assets/Ontime-B5pBQsrK.js","/assets/OrgChart-C3URXEtJ.js","/assets/Ovens-jmN2yFUd.js","/assets/OvensSettings-CJY2psXU.js","/assets/Overview-D4v10Sb9.js","/assets/OwnerChip-Da6akkWl.js","/assets/Pagination-gMsIFsUF.js","/assets/People-CxR-wSEv.js","/assets/PerenaladkaFactTable-Cf_ittg4.js","/assets/Permissions-DHy9R2RW.js","/assets/PersonCard-CXm0l9wU.js","/assets/PersonTests-C80CCxhC.js","/assets/PersonTile-D-ztOx98.js","/assets/PlanFulfillment-BNOqgCVy.js","/assets/PlanRequest-8Zky6ZQ0.js","/assets/PlanRequests-CMkjrnWq.js","/assets/Production-PZzWfdaO.js","/assets/ProductionUpload-BWNPYpfL.js","/assets/Profile-Pmdc35nm.js","/assets/ProfileAvatar-D4b1Zq2w.js","/assets/ProfilesManagement-D1-8cnLb.js","/assets/ProofCamera-DlmFRjwF.js","/assets/ProofPhoto-_xD-EF51.js","/assets/PublicEducation-C9SMZokF.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-CQHR-xCE.js","/assets/RawRows-CXLwATQJ.js","/assets/Reports-BsjPglyz.js","/assets/RequestStateChip-Bjad9PnN.js","/assets/RichTextEditor-Bq0KfSKW.js","/assets/RoundTimes-tYOuE7l7.js","/assets/SaveState-CvZ78ZMB.js","/assets/SdPanelSettings-XL6RXE70.js","/assets/SearchInput-Db4Q58JG.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-C6_35yaJ.js","/assets/ShiftDaily-APohT0to.js","/assets/ShiftTimes-Bk4rGI9W.js","/assets/SittingWhen-D91mgIg7.js","/assets/SkuDetails-greLP4p7.js","/assets/SkuHistory-DNbcdY5b.js","/assets/Skus-DVnm6Hvi.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles--G6hYaTC.js","/assets/Staff-DqhfPVv_.js","/assets/StaffListAtCheck-WlY0CQrs.js","/assets/StatusBadge-BG5ma1_t.js","/assets/StatusBandsModal-BP8G3PLh.js","/assets/TargetGoal-IEXvvqHq.js","/assets/Targets-C5v8vQeN.js","/assets/TaskerResults-CTjgwg3m.js","/assets/TaskerSettings-BoK7jyj3.js","/assets/Tasks-DtkN7tuy.js","/assets/TechAnalytics-CBQwmw12.js","/assets/TechArchive-DFKZjB-l.js","/assets/TechCells-F9PaqiAR.js","/assets/TechEntry-_4FqojYg.js","/assets/TechJournal-BA_eLXJp.js","/assets/TechProblems-CUN_oy2J.js","/assets/TechReport-2sXTb1PL.js","/assets/TechRooms-BkvabhOT.js","/assets/TechStandards-xEZVgdnp.js","/assets/TelegramClaude-Dt4KoQPq.js","/assets/TestProfiles-BkE1HpXW.js","/assets/TgProfile-3yD8lRwq.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-CYZXPoN4.js","/assets/TranslationsEditor-D9rpLhZq.js","/assets/TrelloAnalytics-Cbj6swgA.js","/assets/TrelloSettings-FmRMB_-v.js","/assets/TrendChart-D8iL6bjj.js","/assets/TripleSpeedometer-dAJIo7qG.js","/assets/Trudoyomkost-DiCTJEXU.js","/assets/UploadDropzone-Blttb2LA.js","/assets/UsersActivity-32oR4baZ.js","/assets/UsersManagement-BIQ-XQHt.js","/assets/VerifixPage-DgucfXmm.js","/assets/VerifixParity-CipkwEwu.js","/assets/VfxApiMap-ByC31xwv.js","/assets/VfxDictionaries-Dg5zntSL.js","/assets/VfxEmployees-BCXQd4ZU.js","/assets/VfxHrMoves-wgnAcvhB.js","/assets/VfxJobs-BT-B_LCg.js","/assets/VfxPhoto-CaJo4ErM.js","/assets/VfxShifts-B2L5V--n.js","/assets/VfxState-BS-rMwLQ.js","/assets/VfxTimebooks-DAOdhgrc.js","/assets/VfxTimesheet-Dyylfzdf.js","/assets/WatchProgress-D7IR8JG-.js","/assets/WebLogin-CU8tlcdT.js","/assets/WeightsEditor-CoQnrc9l.js","/assets/WorkersAttendance-DllCwez0.js","/assets/WorkersComposition-Bb7QbFqj.js","/assets/WorkersMovements-C_0Y5_j8.js","/assets/WorkersPage-EWxl20PV.js","/assets/Zagruzka-CmgDNj02.js","/assets/ZagruzkaCell-cyR1Y1h5.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-Bhr-Z0Qb.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CzSdhYqa.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-C32WlqO6.js","/assets/broadcastTree-CJ5tjCb1.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BeoM45-D.js","/assets/cellMoveRefusal-C1-NQNS2.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-B2V3O9Jz.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BDAW-CwP.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-BQJmMyAC.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BEwqnsCn.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DCwXMtwA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-BzkBnb6A.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index--pGYOzBA.css","/assets/index-DftIKnJt.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-DGtyDoBi.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-De4jid_m.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-0ol4jpOh.js","/assets/marks-DtTsvwRT.js","/assets/medShared-CWXk1SfZ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-BSrjp5GX.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-iA5gXlOU.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-D04wRwv-.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DayHfnie.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-CWkdB-Ll.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-RXDhYylf.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Ct50sNJQ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-Dr8ftFQH.js","/assets/useInfiniteQuery-DI69Pm4e.js","/assets/useLeaveGuard-zL64d2VV.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-D2lrT3al.js","/assets/useOpenParam-DvsamKWN.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-Df9tofEh.js","/assets/useStatusBands-Do8Astvy.js","/assets/useUrlScope-UpkWYpX-.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-QJh32P0I.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-CK5zBQDS.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-aoz5DK5g.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Bge36vSm.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
