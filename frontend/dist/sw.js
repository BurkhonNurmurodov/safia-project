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

const BUILD = "2026-12-21T13:19:58.604Z";
const PRECACHE = ["/","/assets/AdminPage-CmELHOqs.js","/assets/AdminTabs-BIFCqyWp.js","/assets/AiKeys-DB_l7wCu.js","/assets/AnalysisBoard-CPvTZ0OK.js","/assets/ApiAccess-C9X2mJwo.js","/assets/AppLauncher-DhRkLKpi.js","/assets/Arc--_WZGr2o.js","/assets/Assessment-kT1lx-q4.js","/assets/AssessmentGrade-7rspzred.js","/assets/AssessmentList-Bkz20MIH.js","/assets/Assistant-irJXYrkj.js","/assets/AttendanceCleanup-hO53rA6i.js","/assets/AttendanceUpload-C38-SbrD.js","/assets/AttestSettings-DkA0BKDs.js","/assets/Attestation-CcoUCbv9.js","/assets/AuditPhotos-C13lQ8Mr.js","/assets/AuditTable-B6lCyZqd.js","/assets/Audits-DCcOj7x9.js","/assets/BackButton-BhsDCRx1.js","/assets/BoardHero-4jwHGQ0O.js","/assets/BolimsModal-CqbguZ2z.js","/assets/Brak-aXMb5TsC.js","/assets/BrigadirProfile-iJ4pAC2a.js","/assets/BrigadirsKpi-CPl1YgwE.js","/assets/Broadcast-olsWw_f3.js","/assets/BroadcastReceivers-DGkawtQJ.js","/assets/BroadcastRecord-0_Y5qWyh.js","/assets/CatLockNotice-C5Gysqi4.js","/assets/CategoryLegendModal-D2Xf0D7W.js","/assets/CellConcerns-CEmoCYGA.js","/assets/CellDetails-BN_KaCER.js","/assets/CellFormModal-Bhj-1j1U.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-BFkfbA7u.js","/assets/Cells-DglVgSKD.js","/assets/ColumnFilter-BabBqv71.js","/assets/ColumnsPicker-tNyiijmE.js","/assets/CommentsModal-CanVngGq.js","/assets/ComparisonTable-6bK8DpKg.js","/assets/Concerns-DeXw9WBY.js","/assets/ConcernsPieces-CemKcVUc.js","/assets/ConnectClaude-CTL3LzDU.js","/assets/ContainerBolims-CHnDxcHA.js","/assets/ContainerFlow-DP405sLb.js","/assets/ContainerTotalsCard-CZ2kHrz-.js","/assets/Containers-Akja3AN8.js","/assets/CountStepper-D3MeSoMS.js","/assets/Daily-CyqCaKWH.js","/assets/DataSources-DTyWztNh.js","/assets/DataTable-Bc-wYRB7.js","/assets/DateRangePicker-DoKtJAq6.js","/assets/DayReportView-Bo9Tb1-v.js","/assets/DayStepper-CdIWHPBt.js","/assets/DayStrip-CbIgLNxT.js","/assets/DbBackup-BKxzZaup.js","/assets/Defects-DSlgdsxw.js","/assets/DifferenceBreakdown-B4dbnNnp.js","/assets/DocAudit-BqE_Doy2.js","/assets/DoneNoteModal-Dc_rgfux.js","/assets/Downtime-naFs8oCi.js","/assets/Education-BAQhykN5.js","/assets/EducationGuide-Ckhd2auy.js","/assets/EducationLesson-ChD5w5f1.js","/assets/EmptyState-6GJcTm1U.js","/assets/Equipment-Dv8b0Lvk.js","/assets/EquipmentClean-IMRtRkdA.js","/assets/Exam-BssewuSw.js","/assets/ExamAdmin-Cwua6H3p.js","/assets/Factories-DIp_0DNV.js","/assets/FactorySelect-B2eaKtnI.js","/assets/Gamification-DaKtvMaI.js","/assets/GroupBadge-BLJM_P-l.js","/assets/HeatmapChart-3qSaBiXZ.js","/assets/HourlyContainers-Bl5QkCLi.js","/assets/HubSettings-D-GFfmDQ.js","/assets/HubTaskDetail-C4UgTI6u.js","/assets/HubTasks-J3lUhcim.js","/assets/IdleCell-Ds6aIBiJ.js","/assets/IdleOwners-GWvMEJYo.js","/assets/IdleSolutions-uo6uqyCT.js","/assets/KPICard-RwW504Sn.js","/assets/Kaizen-D7WoyU6A.js","/assets/Kelish-C3Lht_RR.js","/assets/Kitchen-B67NwQ1k.js","/assets/KpiBits-BsQLSNZC.js","/assets/KpiDeltaCard-B_hEd5lH.js","/assets/KruAudits-BQqNMsB0.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-CU8ct6D6.js","/assets/Layout-BFpC8wyZ.js","/assets/LeaderAppeal-aCm2lOHE.js","/assets/LeaderDailyTasks-BEoUghA8.js","/assets/LeaderDayReport-Y6_Nqufq.js","/assets/LeaderNotCounting-Dk3Kr3mY.js","/assets/LeaderTasksAdmin-C-DuNjZm.js","/assets/LeaderUnitReport-CQZQi1Pb.js","/assets/Leaderboard-BtQ419w_.js","/assets/Leaders-Qg0BDTl9.js","/assets/LeadersKpi-BPniTiqm.js","/assets/Lightbox-DxWSfCTJ.js","/assets/LiveOverview-CzBrTBLk.js","/assets/Login-EQuODOcD.js","/assets/Logs-D_6k2BFk.js","/assets/LostWorkers-BPBBnzUj.js","/assets/MailSettings-D7cVaO9a.js","/assets/Mailing-BpDA0GH3.js","/assets/MedCheck-CwWX1x6L.js","/assets/MedToday-TWQnZUR1.js","/assets/MedTrend-BJqIxwKU.js","/assets/Meter-BobBey5F.js","/assets/NotFound-DbyP27Z7.js","/assets/Notifications-hdjZAoru.js","/assets/NotionTasks-BzE_lPj0.js","/assets/NotionTrackerSettings-COh5h2Cu.js","/assets/Ontime-DAfF32Vz.js","/assets/OrgChart-D8o8QUPi.js","/assets/Ovens-DDKAoHwG.js","/assets/OvensSettings-C__SkAaS.js","/assets/Overview-kV_BnywO.js","/assets/OwnerChip-C9OCRyhw.js","/assets/Pagination-JCPP-Fbr.js","/assets/People-CV9AcvYj.js","/assets/PerenaladkaFactTable-Cjia3miw.js","/assets/Permissions-C-7-ncGC.js","/assets/PersonCard-4QRQ6KJb.js","/assets/PersonTests-J9CUbu0X.js","/assets/PersonTile-P3Pieogb.js","/assets/PlanFulfillment-D3SfS7Md.js","/assets/Production-Covk3W1g.js","/assets/ProductionUpload-4IMO6ZbF.js","/assets/Profile-jgbG_3QT.js","/assets/ProfileAvatar-dFw-9Smj.js","/assets/ProfilesManagement-wVoGx2My.js","/assets/ProofCamera-Bcx3xEH9.js","/assets/ProofPhoto-DYxKSbzr.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-B_e1ViwK.js","/assets/RawRows-B_gBXR2b.js","/assets/Reports-BFTasPK8.js","/assets/RequestStateChip-MyWK9SHX.js","/assets/RichTextEditor-D-m30h_v.js","/assets/RoundTimes-8mjCJReU.js","/assets/SaveState-DRmhKOjs.js","/assets/SdPanelSettings-B_pYDXUY.js","/assets/SearchInput-O4P6D5vM.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-D2L1A-G7.js","/assets/ShiftDaily-DEYkteyu.js","/assets/ShiftTimes-DE4PsKJT.js","/assets/SkuDetails-G743OM7g.js","/assets/SkuHistory-DFr2XPEA.js","/assets/Skus-DCMtd1-u.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-Dmmxz6it.js","/assets/Staff-C5XRTbQC.js","/assets/StaffListAtCheck-B2_i-76B.js","/assets/StatusBadge-BclpiVqv.js","/assets/StatusBandsModal-DfjXGFl4.js","/assets/TargetGoal-D-amCKj0.js","/assets/Targets-zlzcDBZY.js","/assets/TaskerResults--_P931MK.js","/assets/TaskerSettings-p1aCLroe.js","/assets/Tasks-YgH5Do--.js","/assets/TechAnalytics-CjUMfbMg.js","/assets/TechArchive-5UNxb6G9.js","/assets/TechCells-t83ug2bm.js","/assets/TechEntry-DfhoXPya.js","/assets/TechJournal-DHoQ0RqN.js","/assets/TechProblems-CtRtyyJs.js","/assets/TechReport-B2pg080f.js","/assets/TechRooms-C05nSD07.js","/assets/TechStandards-qfcNvZQ3.js","/assets/TelegramClaude-CluZyDL_.js","/assets/TestProfiles-WyVUL-QC.js","/assets/TgProfile-erebMVRT.js","/assets/TimeWheelPicker-CLXPmU2b.js","/assets/Tooltip-BWKh7obo.js","/assets/TranslationsEditor-CxmvSyRU.js","/assets/TrelloAnalytics-BaoKFBUG.js","/assets/TrelloSettings-7TgPPDGF.js","/assets/TrendChart-BMEdgtGS.js","/assets/TripleSpeedometer-3ACD_v8H.js","/assets/Trudoyomkost-kF40-6cs.js","/assets/UploadDropzone-D9KQkflw.js","/assets/UsersActivity-9Yo2k098.js","/assets/UsersManagement-D4a0zyvG.js","/assets/VerifixPage-DS6eE9xX.js","/assets/VerifixParity-pXehhuSc.js","/assets/VfxApiMap-DN5PatYK.js","/assets/VfxDictionaries-Bmy-uGLJ.js","/assets/VfxEmployees-CiMwIBOE.js","/assets/VfxHrMoves-Bl5K9KjD.js","/assets/VfxJobs-DMwpNuWl.js","/assets/VfxPhoto-kJCbC7wa.js","/assets/VfxShifts-Dvh81hrI.js","/assets/VfxState-D-myrTc_.js","/assets/VfxTimebooks-DuVp43ZX.js","/assets/VfxTimesheet-C5NH_X0n.js","/assets/WatchProgress-B_klRG7s.js","/assets/WebLogin-CkufmNxx.js","/assets/WeightsEditor-DBG3A1r9.js","/assets/WorkersAttendance-BMvqYqsY.js","/assets/WorkersComposition-C7JTsJpe.js","/assets/WorkersMovements-BiCitNWS.js","/assets/WorkersPage-Bn_jEOJR.js","/assets/Zagruzka-HFzWqBnL.js","/assets/ZagruzkaCell-rYkCL39n.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-CKv4p3-x.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-B-dQTfCo.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Bo68L7wj.js","/assets/broadcastTree-BB8aQvmx.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-6AErTegA.js","/assets/cellMoveRefusal-BsvoByBN.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-CFkB2C_9.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DS7RiDUA.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CmV50UMf.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DghbHB8P.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-OgBdL29V.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-CAIJAMOK.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-BKmB08AL.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-26CwKsKc.js","/assets/index-BEIY_F7a.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-B13SPoRn.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DISZWjam.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-FfAciPIV.js","/assets/marks-IcfsV0r8.js","/assets/medShared-Bqd0itbS.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CvLM-5qx.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Dt_6i4z1.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-D6ziobVz.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-ChyCTBWo.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-dB_kvDsO.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-C4TZ0hyx.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-WjMSfzeo.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-BEIgm11_.js","/assets/useLeaveGuard-Dyq1An06.js","/assets/useMutation-BCzo-gZ-.js","/assets/useOpenParam-BKEwO78E.js","/assets/useStatusBands-DPFWG7h2.js","/assets/useUrlScope-BGyhkfLr.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-B2wzGAg6.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-B-k8zb1g.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-CDfk5OSt.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CF8CfSOV.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
