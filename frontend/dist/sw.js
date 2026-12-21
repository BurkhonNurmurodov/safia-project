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

const BUILD = "2026-12-21T11:41:41.795Z";
const PRECACHE = ["/","/assets/AdminPage-VowZMmTm.js","/assets/AdminTabs-B53Hh5qw.js","/assets/AiKeys-HUBdJlvN.js","/assets/AnalysisBoard-BG7fkG9s.js","/assets/ApiAccess-DZsQtC_J.js","/assets/AppLauncher-D_lfjRxB.js","/assets/Arc-DZj2RJbq.js","/assets/Assessment-JDgedR9A.js","/assets/AssessmentGrade-DZif7YyW.js","/assets/AssessmentList-BC4OWtlY.js","/assets/Assistant-BgBbmQuH.js","/assets/AttendanceCleanup-DXgb2cyj.js","/assets/AttendanceUpload-BQVJe90f.js","/assets/AttestSettings-DDK_R2ua.js","/assets/Attestation-t5-6fA4G.js","/assets/AuditPhotos-Dx4WotZS.js","/assets/AuditTable-CPwTRcMP.js","/assets/Audits-zLQSjVjd.js","/assets/BackButton-D9-aL5uZ.js","/assets/BoardHero-DEKIQhZV.js","/assets/BolimsModal-BtRiH6yi.js","/assets/Brak-BGUQi_X4.js","/assets/BrigadirProfile-DWmGdhCq.js","/assets/BrigadirsKpi-BTXlT1Md.js","/assets/Broadcast-B9fXlgDL.js","/assets/BroadcastReceivers-C1meQ-xF.js","/assets/BroadcastRecord-C4pmF515.js","/assets/CatLockNotice-CC65RYKq.js","/assets/CategoryLegendModal-CJxzdjsD.js","/assets/CellConcerns-CrQJ1kv0.js","/assets/CellDetails-BoNT7ASj.js","/assets/CellFormModal-Dup-6WLw.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-DkfxLMEd.js","/assets/Cells-JROCEqva.js","/assets/ColumnFilter-CuttkHLh.js","/assets/ColumnsPicker-BuHKmAd8.js","/assets/CommentsModal-DpWGuuF4.js","/assets/ComparisonTable-xLxxdo6k.js","/assets/Concerns-V1s4QMBS.js","/assets/ConcernsPieces-DbrR_1U0.js","/assets/ConnectClaude-DN1kaTaN.js","/assets/ContainerBolims-DYz_BPER.js","/assets/ContainerFlow-Dbmp2-68.js","/assets/ContainerTotalsCard-CbD9T5Fo.js","/assets/Containers-YOQVCEfk.js","/assets/CountStepper-Bw4GYk2w.js","/assets/Daily-MrIdkzkJ.js","/assets/DataSources-l5gvQ3yJ.js","/assets/DataTable-Dv46HpD8.js","/assets/DateRangePicker-BJAz3fyJ.js","/assets/DayReportView-DoiTt4go.js","/assets/DayStepper-C_z-xU2e.js","/assets/DayStrip-Dk8gmLfi.js","/assets/DbBackup-DCKokpkU.js","/assets/Defects-B-zP-fD-.js","/assets/DifferenceBreakdown-B1ZTK8mk.js","/assets/DocAudit-B2H2HVPK.js","/assets/DoneNoteModal-BEciA11I.js","/assets/Downtime-CTptLPPi.js","/assets/Education-BtOo-RoE.js","/assets/EducationGuide-Cp0WpFtw.js","/assets/EducationLesson-BxGWxBpW.js","/assets/EmptyState-CxYMt0Ey.js","/assets/Equipment-B2gcEVV5.js","/assets/EquipmentClean-CUQpis2F.js","/assets/Exam-CyXWluo-.js","/assets/ExamAdmin-DUp1Apd_.js","/assets/Factories-BjDbJ4I8.js","/assets/FactorySelect-ZZw7kutb.js","/assets/Gamification-C164iw0O.js","/assets/GroupBadge-GtX59ZNt.js","/assets/HeatmapChart-NWUTUv_h.js","/assets/HourlyContainers-D8wfTP2R.js","/assets/HubSettings-B6GgZuBu.js","/assets/HubTaskDetail-BSxSCgrl.js","/assets/HubTasks-YeF7O8lf.js","/assets/IdleCell-DreBvFjv.js","/assets/IdleOwners-nRdHvAtq.js","/assets/IdleSolutions-Cn53hemF.js","/assets/KPICard-CxnSKxKH.js","/assets/Kaizen-DBYA1lyt.js","/assets/Kelish-CGChi5aR.js","/assets/Kitchen-BTv6RXXx.js","/assets/KpiBits-CTFWfwsj.js","/assets/KpiDeltaCard-Cj_YEDnG.js","/assets/KruAudits-BdrJ4Gjj.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-BvF1SUda.js","/assets/Layout-D9fFhPZf.js","/assets/LeaderAppeal-Ck5afWqR.js","/assets/LeaderDailyTasks-XLAFc0eh.js","/assets/LeaderDayReport-CoBzHrDf.js","/assets/LeaderNotCounting-CyWaUzdC.js","/assets/LeaderTasksAdmin-BeSi7GAB.js","/assets/LeaderUnitReport-CkuIjMq-.js","/assets/Leaderboard-CFGYc-yI.js","/assets/Leaders-B35vWUjY.js","/assets/LeadersKpi-CLmEfoN4.js","/assets/Lightbox-DVAlrdWy.js","/assets/LiveOverview-CbbYUp8Z.js","/assets/Login-hHQPccoM.js","/assets/Logs-DJryod9f.js","/assets/LostWorkers-D59KeX2h.js","/assets/MailSettings-BHiKhBnI.js","/assets/Mailing-C6Li-EOQ.js","/assets/MedCheck-MISttkbt.js","/assets/MedToday-DzZpP-z9.js","/assets/MedTrend-DYApDmT3.js","/assets/Meter-BnPsBqcp.js","/assets/NotFound-BOhPxrI9.js","/assets/Notifications-DIItFHD8.js","/assets/NotionTasks-D-nv4A7n.js","/assets/NotionTrackerSettings-B3-Juvgg.js","/assets/Ontime-w_HkOLPI.js","/assets/OrgChart-Dg1306cy.js","/assets/Ovens-C0G3cyDw.js","/assets/OvensSettings-QaesyOxr.js","/assets/Overview-DXk7v475.js","/assets/OwnerChip-CN2EPn3s.js","/assets/Pagination-DbpQ1_7i.js","/assets/People-BsY11MGP.js","/assets/PerenaladkaFactTable-DK5vrSD_.js","/assets/Permissions-CL_lsrX_.js","/assets/PersonCard-BQPXXeo3.js","/assets/PersonTests-FyiWq4GR.js","/assets/PersonTile-D_jBCa83.js","/assets/PlanFulfillment-Do_hhZq_.js","/assets/Production-D3u40eTi.js","/assets/ProductionUpload-D12YWG6S.js","/assets/Profile-CDNlUFgC.js","/assets/ProfileAvatar-B9BrF7Bl.js","/assets/ProfilesManagement-C9CnGDOG.js","/assets/ProofCamera-DS9PDaJX.js","/assets/ProofPhoto-CHdeRzgY.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-B_tlt2d4.js","/assets/RawRows-o3sDiJy0.js","/assets/Reports-BTaF0BUD.js","/assets/RequestStateChip-CYs05z4L.js","/assets/RichTextEditor-cJW1Q4Zx.js","/assets/RoundTimes-z4i5-_LO.js","/assets/SaveState-DeSzLke9.js","/assets/SdPanelSettings-Ci-0J84M.js","/assets/SearchInput-CGq2FeLu.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-BBLr-WFJ.js","/assets/ShiftDaily-D_xWb9kr.js","/assets/ShiftTimes-BrpiSp25.js","/assets/SkuDetails-mefeKUXL.js","/assets/SkuHistory-DmFAW2pK.js","/assets/Skus-D74YyAqM.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-BUpp9Y71.js","/assets/Staff-U0mij1bf.js","/assets/StaffListAtCheck-T1Rp70Yr.js","/assets/StatusBadge-By997Kk4.js","/assets/StatusBandsModal-BocnBr9K.js","/assets/TargetGoal-DIwPMqs9.js","/assets/Targets-CjPrGwpk.js","/assets/TaskerResults-DA-YfQeX.js","/assets/TaskerSettings-D7WUTo4h.js","/assets/Tasks-CQO7XxRv.js","/assets/TechAnalytics-DP3dEdjI.js","/assets/TechArchive-BHzyoRg3.js","/assets/TechCells-LQdSLewF.js","/assets/TechEntry-BzRPw1yM.js","/assets/TechJournal-BPEsnj2d.js","/assets/TechProblems-DpJE-OPe.js","/assets/TechReport-kLv3_4QS.js","/assets/TechRooms-B_dQAyL_.js","/assets/TechStandards-NgeTIhTR.js","/assets/TelegramClaude-Dwbp6Iv9.js","/assets/TestProfiles-Ca1dGb4Y.js","/assets/TgProfile-XzegMOgC.js","/assets/TimeWheelPicker-CFkN4au8.js","/assets/Tooltip-DcFT85vp.js","/assets/TranslationsEditor-BBzKuVKF.js","/assets/TrelloAnalytics-DT3bSE_S.js","/assets/TrelloSettings-BCgXqrHW.js","/assets/TrendChart-CfKNurQr.js","/assets/TripleSpeedometer-B2ntII0o.js","/assets/Trudoyomkost-KI0hXMdr.js","/assets/UploadDropzone-BXYk0aZH.js","/assets/UsersActivity-DdWPYUy2.js","/assets/UsersManagement-DYBRV7Bl.js","/assets/VerifixPage-BOspsCGy.js","/assets/VerifixParity-CQU65cn6.js","/assets/VfxApiMap-Db4mWaNv.js","/assets/VfxDictionaries-N_EgpJKe.js","/assets/VfxEmployees-CVgLzVho.js","/assets/VfxHrMoves-BKNJxwmc.js","/assets/VfxJobs-Ir4z80Ds.js","/assets/VfxPhoto-XDknUyjl.js","/assets/VfxShifts-DRClxBo5.js","/assets/VfxState-CBROWIB6.js","/assets/VfxTimebooks-DHV5F3rf.js","/assets/VfxTimesheet-BuaSHSaZ.js","/assets/WatchProgress-DeVHsFvu.js","/assets/WebLogin-HrXyXEbH.js","/assets/WeightsEditor-CD47c-3n.js","/assets/WorkersAttendance-CU18Ltdr.js","/assets/WorkersComposition-C6tycUCD.js","/assets/WorkersMovements-BBDIY0Au.js","/assets/WorkersPage-CCZ3FL8E.js","/assets/Zagruzka-HT1wDM87.js","/assets/ZagruzkaCell-DnVvQbCN.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-C_NQRVn4.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CRvodb0y.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Bq5Zugj4.js","/assets/broadcastTree-Dm3eSaZE.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DuE_661f.js","/assets/cellMoveRefusal-DXUJW4bO.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-is7wjheX.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-i84GRxVL.js","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-DPiIx2PG.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DB0YaONT.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-OgBdL29V.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-CAIJAMOK.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-C7v2TIVN.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BEIY_F7a.css","/assets/index-D_NwRdSk.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-D559lR92.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D8f_4Y2X.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-DfAVa8Qp.js","/assets/marks-D-15Uj0R.js","/assets/medShared-LkYrCLZz.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-C2WOx_pY.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DzbkMfWv.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-BiOut_en.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-LFY8fN8M.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DSyVhoHW.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Dpb6uhk5.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DV61ylUa.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-CtJUIA3j.js","/assets/useLeaveGuard-Bdu1_-1U.js","/assets/useMutation-BL81m4EW.js","/assets/useOpenParam-BqY_1C04.js","/assets/useStatusBands-C1mirq9C.js","/assets/useUrlScope-BVFlppSz.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-BonwyLTJ.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-BiNeQBaE.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-k6_eF2ez.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-D7Qcr5HP.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
