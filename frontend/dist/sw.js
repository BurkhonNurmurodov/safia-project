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

const BUILD = "2026-12-21T10:30:50.529Z";
const PRECACHE = ["/","/assets/AdminPage-h3R0LT2R.js","/assets/AdminTabs-LT1iQvCO.js","/assets/AiKeys-pFOMbiE_.js","/assets/AnalysisBoard-_gqyXJfz.js","/assets/ApiAccess-rIBDSHLi.js","/assets/AppLauncher-BD4wyz25.js","/assets/Arc-C6tTxm_7.js","/assets/Assessment-DxgyVQs4.js","/assets/AssessmentGrade-JSXlPcor.js","/assets/AssessmentList-CFm_j5li.js","/assets/Assistant-g1_R_o6D.js","/assets/AttendanceCleanup-CNhaJdli.js","/assets/AttendanceUpload-DbvqN6pO.js","/assets/AttestSettings-lp5qw6VM.js","/assets/Attestation-CVS_RxfJ.js","/assets/AuditPhotos-Be89v9a6.js","/assets/AuditTable-CrXWKDXy.js","/assets/Audits-CbC5SgSM.js","/assets/BackButton-6hlnRlD_.js","/assets/BoardHero-C12qZMeT.js","/assets/BolimsModal-CCRR6Foa.js","/assets/Brak-B2gNlj5T.js","/assets/BrigadirProfile-OvMZNFQ-.js","/assets/BrigadirsKpi-4uGPbURD.js","/assets/Broadcast-DfvaFqaw.js","/assets/BroadcastReceivers-CF18SlQX.js","/assets/BroadcastRecord-D_6gGzB7.js","/assets/CatLockNotice-BK1ul9IP.js","/assets/CategoryLegendModal-DJ89QGW8.js","/assets/CellConcerns-BjY0nCyV.js","/assets/CellDetails-ClYrjYst.js","/assets/CellFormModal-D1eBkPGE.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-BlQPnxe4.js","/assets/Cells-Cd5zNw4F.js","/assets/ColumnFilter-BZ3w3vSp.js","/assets/ColumnsPicker-CUl1QU35.js","/assets/CommentsModal-BKuN0Vme.js","/assets/ComparisonTable-B6bjCAnd.js","/assets/Concerns-D_5eN34V.js","/assets/ConcernsPieces-CO2kw_B9.js","/assets/ConnectClaude-CRM6nW6v.js","/assets/ContainerBolims-DUYCjBeS.js","/assets/ContainerFlow-C0v2n2eo.js","/assets/ContainerTotalsCard-DkKReIV0.js","/assets/Containers-DHfr7MfM.js","/assets/CountStepper-B54-3n1o.js","/assets/Daily-BMzxTDoB.js","/assets/DataSources-GXU1bosR.js","/assets/DataTable-BuPHMWC-.js","/assets/DateRangePicker-CrZ5TAWM.js","/assets/DayReportView-DvLEvT2F.js","/assets/DayStepper-DX6M1JSm.js","/assets/DayStrip-ct9sYHp_.js","/assets/DbBackup-Ba6Nrvge.js","/assets/Defects-BhFxM7Bs.js","/assets/DifferenceBreakdown-BGk9Ikin.js","/assets/DocAudit-CXRmN72z.js","/assets/DoneNoteModal-D1kIqlK3.js","/assets/Downtime-UL3pb17g.js","/assets/Education-CKUaDKnY.js","/assets/EducationGuide-dn24s9jD.js","/assets/EducationLesson-7F4K0Vpu.js","/assets/EmptyState-C_DUwcjy.js","/assets/Equipment-YcZATb-1.js","/assets/EquipmentClean-xNhY82yQ.js","/assets/Exam-oxGmrCNc.js","/assets/ExamAdmin-CuBnhUbE.js","/assets/Factories-9ZhM2Wk_.js","/assets/FactorySelect-0_cfKuNo.js","/assets/Gamification-B41DvBqt.js","/assets/GroupBadge-DmRdfCrT.js","/assets/HeatmapChart-CV3LzdYu.js","/assets/HourlyContainers-Cmuy8eM1.js","/assets/HubSettings-DfHHFRh8.js","/assets/HubTaskDetail-DhNxyWjj.js","/assets/HubTasks-CmWL2rvv.js","/assets/IdleCell-Cq0n3Buc.js","/assets/IdleOwners-CKXvXGTQ.js","/assets/IdleSolutions-Cd8SSHPo.js","/assets/KPICard-C4-TTzEX.js","/assets/Kaizen-CObOnJ3r.js","/assets/Kelish-BZsJv3vJ.js","/assets/Kitchen-x00BD-u5.js","/assets/KpiBits-Dk2NuCdQ.js","/assets/KpiDeltaCard-BwToQDhr.js","/assets/KruAudits-DwFINZY2.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-Lw_oxibs.js","/assets/Layout-CIPnVcxP.js","/assets/LeaderAppeal-DvMRcZC4.js","/assets/LeaderDailyTasks-CO43BG8G.js","/assets/LeaderDayReport-DAx2MYov.js","/assets/LeaderNotCounting-BrTGyAN6.js","/assets/LeaderTasksAdmin-BABKQ71W.js","/assets/LeaderUnitReport-BmR1LxFR.js","/assets/Leaderboard-DuCcWGdV.js","/assets/Leaders-C6Xz1dAt.js","/assets/LeadersKpi-do_j03hu.js","/assets/Lightbox-B9wFEGgM.js","/assets/LiveOverview-y5h41QtX.js","/assets/Login-CLcqSJno.js","/assets/Logs-WwLuM5Cb.js","/assets/LostWorkers-BulFtfyC.js","/assets/MailSettings-DgSg1E7P.js","/assets/Mailing-BhQNiFzU.js","/assets/MedCheck-BaOjReXW.js","/assets/MedPlan-BbJ1goBn.js","/assets/MedToday-DbFhXgUs.js","/assets/MedTrend-BhKLoa1f.js","/assets/Meter-BmVnCnbA.js","/assets/NotFound-D7k0egk1.js","/assets/Notifications-BWHb8F0R.js","/assets/NotionTasks-CoZPUfx2.js","/assets/NotionTrackerSettings-CTmwT5Za.js","/assets/Ontime-F71xs2Ak.js","/assets/OrgChart-BxqfUMzp.js","/assets/Ovens-INNo-An9.js","/assets/OvensSettings-iVpcir3e.js","/assets/Overview-C39prVq8.js","/assets/OwnerChip-yoRp7pDI.js","/assets/Pagination-DKCR6jL3.js","/assets/People-DtvIt1OP.js","/assets/PerenaladkaFactTable-B7I3ciY5.js","/assets/Permissions-Cg34PxwI.js","/assets/PersonCard-BEAbJTUB.js","/assets/PersonTests-Bg3WtVxm.js","/assets/PersonTile-aEyKqxkE.js","/assets/PlanFulfillment-tlpGAvXJ.js","/assets/Production-D5HxEINM.js","/assets/ProductionUpload-BTgFkygs.js","/assets/Profile-BcMmNg3d.js","/assets/ProfileAvatar-DnDJ8BLI.js","/assets/ProfilesManagement-BKJBU_Ft.js","/assets/ProofCamera-GhJe4pPr.js","/assets/ProofPhoto-DxrK7qn5.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-Ud7G6sVb.js","/assets/RawRows-xE9jXCeh.js","/assets/Reports-Dt7Yc-xh.js","/assets/RequestStateChip-MHo2qgbt.js","/assets/RichTextEditor-CCByhTNR.js","/assets/RoundTimes-B2beGHow.js","/assets/SaveState-G5g6ruHy.js","/assets/SdPanelSettings-HRE5TRvA.js","/assets/SearchInput-DdztjBDN.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-CzASUr8l.js","/assets/ShiftDaily-gLUYLnuP.js","/assets/ShiftTimes-BDL4IsM2.js","/assets/SkuDetails-BXkVgQ6t.js","/assets/SkuHistory-D8CTIPPi.js","/assets/Skus-QsUib1Af.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-Bwq-hN8I.js","/assets/Staff-BzZ8Z2XP.js","/assets/StaffListAtCheck-DYc6OrpR.js","/assets/StatusBadge-BHNEgal8.js","/assets/StatusBandsModal-93L9TBQM.js","/assets/TargetGoal-C3_KGqRo.js","/assets/Targets-CdAodlaY.js","/assets/TaskerResults-DtgD4_tR.js","/assets/TaskerSettings-BmdaV-dK.js","/assets/Tasks-CfQ5gDD-.js","/assets/TechAnalytics-DXYakIGt.js","/assets/TechArchive-Zz3HGBcl.js","/assets/TechCells-SjKlvD3h.js","/assets/TechEntry-CnW-vGhh.js","/assets/TechJournal-DyDnuvvP.js","/assets/TechProblems-DDv3PLWz.js","/assets/TechReport-DWJzh7xq.js","/assets/TechRooms-DhWXREEg.js","/assets/TechStandards-Bt46fc_-.js","/assets/TelegramClaude-CiyAIBVu.js","/assets/TestProfiles-BOxR9rfz.js","/assets/TgProfile-B9QtjXsS.js","/assets/TimeWheelPicker-_Lfu8pC_.js","/assets/Tooltip-BGu_Alcn.js","/assets/TranslationsEditor-zIDHbtG6.js","/assets/TrelloAnalytics-ofdYwkup.js","/assets/TrelloSettings-CyGhhx3R.js","/assets/TrendChart-CXnt2hDm.js","/assets/TripleSpeedometer-DxnoCMFl.js","/assets/Trudoyomkost-DhtVHa3R.js","/assets/UploadDropzone-BniWtLIT.js","/assets/UsersActivity-ZyvzltH7.js","/assets/UsersManagement-DC-mRiiy.js","/assets/VerifixPage-CIEB-t4W.js","/assets/VerifixParity-C7jnzZNT.js","/assets/VfxApiMap-DzX114o0.js","/assets/VfxDictionaries-CvihiHf-.js","/assets/VfxEmployees-D1Ytn435.js","/assets/VfxHrMoves-CH0kFq-q.js","/assets/VfxJobs-BaYJMIOh.js","/assets/VfxPhoto-CbKijWKZ.js","/assets/VfxShifts-BLtj2Kiu.js","/assets/VfxState-D9bzRHHo.js","/assets/VfxTimebooks-CpsIMGbm.js","/assets/VfxTimesheet-CKxwL4wC.js","/assets/WatchProgress-nDhtT41Y.js","/assets/WebLogin-BDHQxigD.js","/assets/WeightsEditor-CvtMkf9Y.js","/assets/WorkersAttendance-BfOE7RXM.js","/assets/WorkersComposition-DsuRqeFA.js","/assets/WorkersMovements-Ds8Jan1j.js","/assets/WorkersPage-0tZ3c8MP.js","/assets/Zagruzka-BZlYzBJY.js","/assets/ZagruzkaCell-qdhfj2Vx.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-D84MPK7K.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CWsD0B08.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-cuKojmPp.js","/assets/broadcastTree-BvXAehkH.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Bl5x4A5F.js","/assets/cellMoveRefusal-BBeSGGVd.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-Dti-FFQU.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DfBvHMbf.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-B7Y_iRgL.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BXpiQfql.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CQJCyk_e.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-CAIJAMOK.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-ChPgfcDA.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-DEADOKfH.css","/assets/index-DppLE6gt.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CskyQ86d.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BmUpc3uD.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-BvqiMzG9.js","/assets/marks-ByKV0cyT.js","/assets/medShared-Cyvi-xtF.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-D_FDY8I9.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-D5MxJVZv.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-B3qnz2Qp.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-D7gjfLxD.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BiXgXlSp.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BgHdDQhB.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-OI2qyJPU.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-sMGZH_Og.js","/assets/useLeaveGuard-CaaW9Acx.js","/assets/useMutation-BrmfkuQn.js","/assets/useOpenParam-hsPtVTsP.js","/assets/useStatusBands-eJ9hJlye.js","/assets/useUrlScope-CUAhRC8T.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-DLZgxb2a.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-CoGOs-ww.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-CGajkNMn.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DhuYU_jo.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
