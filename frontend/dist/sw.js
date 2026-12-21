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

const BUILD = "2026-12-21T12:46:42.202Z";
const PRECACHE = ["/","/assets/AdminPage-CWLgrbZf.js","/assets/AdminTabs-rxCdE7SG.js","/assets/AiKeys-cjEGJ8R9.js","/assets/AnalysisBoard-H26Hq229.js","/assets/ApiAccess-sElKLhof.js","/assets/AppLauncher-Cd_Zkudr.js","/assets/Arc-CqjWMXIU.js","/assets/Assessment-ehirmjjo.js","/assets/AssessmentGrade-Q8OZU5kh.js","/assets/AssessmentList-CdSD01PW.js","/assets/Assistant-CQ75LGcf.js","/assets/AttendanceCleanup-CdiG4Mob.js","/assets/AttendanceUpload-BPQ-ATzD.js","/assets/AttestSettings-jJWE7Dsg.js","/assets/Attestation-DgSL-J3T.js","/assets/AuditPhotos-GMc601mG.js","/assets/AuditTable-Bes5yViX.js","/assets/Audits-CbBdnGKN.js","/assets/BackButton-D_Ca1Ctd.js","/assets/BoardHero-m6d4wPKp.js","/assets/BolimsModal-CQtVdt7t.js","/assets/Brak-B-DjstzB.js","/assets/BrigadirProfile-BNLQHMqm.js","/assets/BrigadirsKpi-D4U2mUq7.js","/assets/Broadcast-BoMW7feH.js","/assets/BroadcastReceivers-CldpiWXA.js","/assets/BroadcastRecord-Cx0qL3-u.js","/assets/CatLockNotice-DW255hVD.js","/assets/CategoryLegendModal-Db5M6en_.js","/assets/CellConcerns-2mwiZxRR.js","/assets/CellDetails-CICkf3uT.js","/assets/CellFormModal-lSjfSkC8.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-rwdqg9IU.js","/assets/Cells-yBxUP40E.js","/assets/ColumnFilter-DSY-kYPj.js","/assets/ColumnsPicker-L1B7SHoe.js","/assets/CommentsModal-DWXLgS2Q.js","/assets/ComparisonTable-BNETvc3u.js","/assets/Concerns-CSAgjfe3.js","/assets/ConcernsPieces-CE6L5MXL.js","/assets/ConnectClaude-DaIlkS3g.js","/assets/ContainerBolims-ghYFuycD.js","/assets/ContainerFlow-Cwi2oqqk.js","/assets/ContainerTotalsCard-BYdZmFnW.js","/assets/Containers-CgFj0USt.js","/assets/CountStepper-Dqq92I-F.js","/assets/Daily-DcAimhQK.js","/assets/DataSources-r3LgsFtL.js","/assets/DataTable-ZDyeduIx.js","/assets/DateRangePicker-Dh9mwyYa.js","/assets/DayReportView-DkxOMCYg.js","/assets/DayStepper-DmjczlXp.js","/assets/DayStrip-BCpE8RUg.js","/assets/DbBackup-Es5NU9jN.js","/assets/Defects-BjjPRc1q.js","/assets/DifferenceBreakdown-yV0FupBc.js","/assets/DocAudit-BVScEjpT.js","/assets/DoneNoteModal-qKs6rXaG.js","/assets/Downtime-BRfaa1ji.js","/assets/Education-CVD0Feia.js","/assets/EducationGuide-b4GUJgED.js","/assets/EducationLesson-BoHdRvI0.js","/assets/EmptyState-k-dDaGiO.js","/assets/Equipment-D_27NZNS.js","/assets/EquipmentClean-BdW5YNDG.js","/assets/Exam-ihXd2irk.js","/assets/ExamAdmin-6QIBJDXJ.js","/assets/Factories-DKdB_O08.js","/assets/FactorySelect-yalycS35.js","/assets/Gamification-GB1MqhHX.js","/assets/GroupBadge-DbHYbqks.js","/assets/HeatmapChart-DkNaz20k.js","/assets/HourlyContainers-D9A99Wsq.js","/assets/HubSettings-CImUGlXf.js","/assets/HubTaskDetail-Ctl1VZbI.js","/assets/HubTasks-DfiHDKJ1.js","/assets/IdleCell-CpXqn1Qh.js","/assets/IdleOwners-CNIpbwOm.js","/assets/IdleSolutions-BRj42szz.js","/assets/KPICard-7BFlH4cK.js","/assets/Kaizen-MBUsbBIe.js","/assets/Kelish-D3ldAJ4l.js","/assets/Kitchen-CYzrRjcm.js","/assets/KpiBits-C_mi5deN.js","/assets/KpiDeltaCard-C9G93a8Z.js","/assets/KruAudits-OjlYElwR.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-tUE3A1XH.js","/assets/Layout-wwuQkAjc.js","/assets/LeaderAppeal-Cne1PoNn.js","/assets/LeaderDailyTasks-DLy5Md8i.js","/assets/LeaderDayReport-Dh34D1j1.js","/assets/LeaderNotCounting-BYVoqGJr.js","/assets/LeaderTasksAdmin-BW2YEF-C.js","/assets/LeaderUnitReport-BDXycIhE.js","/assets/Leaderboard-C_11jznp.js","/assets/Leaders-BfaWQWOu.js","/assets/LeadersKpi-8i9IHkeO.js","/assets/Lightbox-6x17274L.js","/assets/LiveOverview-C56xaZ-L.js","/assets/Login-BoFYmptY.js","/assets/Logs-DBvf9rHT.js","/assets/LostWorkers-Cv2gU9NL.js","/assets/MailSettings-CiP0M7tg.js","/assets/Mailing-DZfLTWe3.js","/assets/MedCheck-CQ2lQIEY.js","/assets/MedToday-CLqlKTXZ.js","/assets/MedTrend-BnW8svvI.js","/assets/Meter-sai7XXO1.js","/assets/NotFound-Cnv32JJD.js","/assets/Notifications-BMugjXYa.js","/assets/NotionTasks-DVXcr5o5.js","/assets/NotionTrackerSettings-BOA_Xdof.js","/assets/Ontime-BENCIlVk.js","/assets/OrgChart-VR1gDP9p.js","/assets/Ovens-BIZ2LhyO.js","/assets/OvensSettings-D7PvatMd.js","/assets/Overview-uiLcgaya.js","/assets/OwnerChip-DhNCUDym.js","/assets/Pagination-BQMaRhfV.js","/assets/People-BgA2lxvk.js","/assets/PerenaladkaFactTable-DGRM4nNc.js","/assets/Permissions-D5BdD620.js","/assets/PersonCard-BdVMR24g.js","/assets/PersonTests-CtrzLBDV.js","/assets/PersonTile-CW_HAxlC.js","/assets/PlanFulfillment-C9JZv52Y.js","/assets/Production-D9CnrM46.js","/assets/ProductionUpload-CA7ObPxk.js","/assets/Profile-O0X-jKiz.js","/assets/ProfileAvatar-B4KBAKkG.js","/assets/ProfilesManagement-BijqiGGj.js","/assets/ProofCamera-CdHaneOd.js","/assets/ProofPhoto-D72rb2nk.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-Cwl7DSPs.js","/assets/RawRows-BkpGR8VZ.js","/assets/Reports-CuNFiubu.js","/assets/RequestStateChip-Dp56YH4d.js","/assets/RichTextEditor-BRNQhJTp.js","/assets/RoundTimes-BVrGt2CA.js","/assets/SaveState-CKbBfkoJ.js","/assets/SdPanelSettings-BiMgunzU.js","/assets/SearchInput-2qCYyYGa.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-nJmmIRIe.js","/assets/ShiftDaily-CE0YzDka.js","/assets/ShiftTimes-1exBIAhb.js","/assets/SkuDetails-B-JPUupP.js","/assets/SkuHistory-DDVZ4KUs.js","/assets/Skus-BBNsx1Sl.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-M-usvYgS.js","/assets/Staff-9GLYrYMu.js","/assets/StaffListAtCheck-8e4e9ch6.js","/assets/StatusBadge-qnbntRsZ.js","/assets/StatusBandsModal-DM10sTZJ.js","/assets/TargetGoal-BDwvcs07.js","/assets/Targets-Qc-OigUe.js","/assets/TaskerResults-jCRal5HG.js","/assets/TaskerSettings-C2E5AQMs.js","/assets/Tasks-BPisxSSQ.js","/assets/TechAnalytics-BUPr3Ydi.js","/assets/TechArchive-DhpQZAYh.js","/assets/TechCells-Drt6a3OL.js","/assets/TechEntry-C-VwHXB1.js","/assets/TechJournal-Biy-N208.js","/assets/TechProblems-CaDSF9ML.js","/assets/TechReport-D17ckqib.js","/assets/TechRooms-Di46mXPF.js","/assets/TechStandards-DeqZsKFZ.js","/assets/TelegramClaude-C1RxfMNG.js","/assets/TestProfiles-kFvw8vKe.js","/assets/TgProfile-ByahYKMZ.js","/assets/TimeWheelPicker-CVnveNWM.js","/assets/Tooltip-L6wLOZ7H.js","/assets/TranslationsEditor-DbS7LYH-.js","/assets/TrelloAnalytics-UuKJcnFb.js","/assets/TrelloSettings-G6R_OQd-.js","/assets/TrendChart-DTOo3AMM.js","/assets/TripleSpeedometer-X05Iacev.js","/assets/Trudoyomkost-BB8sl4-T.js","/assets/UploadDropzone-D9JLtess.js","/assets/UsersActivity-C5hORPFG.js","/assets/UsersManagement-NxOWdIcr.js","/assets/VerifixPage-D9EhZQTj.js","/assets/VerifixParity-DnD-t-rk.js","/assets/VfxApiMap-Bigz0kvd.js","/assets/VfxDictionaries-CUkvjhjb.js","/assets/VfxEmployees-BqQKgwfE.js","/assets/VfxHrMoves-C20dYzYV.js","/assets/VfxJobs-wGIK7Ss_.js","/assets/VfxPhoto-Qx71jmZ5.js","/assets/VfxShifts-BvCBRot8.js","/assets/VfxState-BPsFEAV4.js","/assets/VfxTimebooks-BysLpcqH.js","/assets/VfxTimesheet-COpdup2g.js","/assets/WatchProgress-wNGaoeZh.js","/assets/WebLogin-fru0GvX3.js","/assets/WeightsEditor-CoTX_o9t.js","/assets/WorkersAttendance-iis5AhVe.js","/assets/WorkersComposition-BiBQRHe3.js","/assets/WorkersMovements-C25wEVig.js","/assets/WorkersPage-DcEiYSuF.js","/assets/Zagruzka-CT0PkUSc.js","/assets/ZagruzkaCell-Cyflssj0.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-BkNlw7aC.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CGsGpa0v.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DX1-5p_Q.js","/assets/broadcastTree-CwKKE4Cw.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BRMyLsJB.js","/assets/cellMoveRefusal-zfuIyMpf.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-7pJj2Wq2.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Bw2pH51o.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-B19E2JEC.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-afE_XuPS.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-OgBdL29V.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-CAIJAMOK.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-DDhAANj_.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BEIY_F7a.css","/assets/index-wtI_bHpw.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BatxfU3b.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-yvIMN63a.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-CYLXEV-D.js","/assets/marks-DlZDhaqh.js","/assets/medShared-C54jznty.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Dm5g6xJt.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BL0SQBf4.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/ru-njRaVgH2.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CXGKFE7Y.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DZhFhRko.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Cxu8zav0.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CspFWqJ1.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-C7ZE-Dyd.js","/assets/useLeaveGuard-DIAQOKvm.js","/assets/useMutation-Bktcrs-K.js","/assets/useOpenParam-DzEnv2FE.js","/assets/useStatusBands-oi0USztD.js","/assets/useUrlScope-B3WvlpUA.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-Ck4AfGxl.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-DodjbrwY.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BYArVTn9.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-c_KaK7Rn.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
