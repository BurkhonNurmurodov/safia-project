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

const BUILD = "2026-12-18T09:00:38.021Z";
const PRECACHE = ["/","/assets/AdminPage-uU86YLEr.js","/assets/AdminTabs-y8B_bRM0.js","/assets/AiKeys-uZHzECVx.js","/assets/AnalysisBoard-Ds8EMuxW.js","/assets/ApiAccess-CqasLpdu.js","/assets/AppLauncher-CQOcas4a.js","/assets/Arc-BPXQZG5P.js","/assets/Assessment-BAhsvK5K.js","/assets/AssessmentGrade-DCQfkVKy.js","/assets/AssessmentList-CSC_Ul6r.js","/assets/Assistant-BwlNxl_b.js","/assets/AttendanceCleanup-C8Km7qI7.js","/assets/AttendanceUpload-ClPC5nq9.js","/assets/AuditPhotos-DyLkAz3i.js","/assets/AuditTable-BV91HYZE.js","/assets/Audits-CNrV_GVV.js","/assets/BackButton-CkqCYzQn.js","/assets/BoardHero-DSRbfBV5.js","/assets/BolimsModal-BgcDBaWH.js","/assets/Brak-Cb_TbJwH.js","/assets/BrigadirProfile-VYdpEkx7.js","/assets/BrigadirsKpi-DfcpDV3_.js","/assets/Broadcast-DXzSqYjL.js","/assets/BroadcastReceivers-BXBw8sbO.js","/assets/BroadcastRecord-BA-mbPLQ.js","/assets/CatLockNotice-BcFa-7to.js","/assets/CategoryLegendModal-BrzTaE3V.js","/assets/CellConcerns-BN_b94M0.js","/assets/CellDetails-BMLEfiWX.js","/assets/CellFormModal-BlHcwYcV.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-Dhca_Xdc.js","/assets/Cells-BbHrY6xT.js","/assets/ColumnFilter-DhY5aSrA.js","/assets/ColumnsPicker-BJEBcmK4.js","/assets/CommentsModal-DQfDESMh.js","/assets/ComparisonTable-BWyxm8aq.js","/assets/Concerns-DUgzkQRI.js","/assets/ConcernsPieces-DE3j2Lwd.js","/assets/ConnectClaude-E2hg3h67.js","/assets/ContainerBolims-DD0g4yV1.js","/assets/ContainerFlow-C76pVV6B.js","/assets/ContainerTotalsCard-CNDXmtQ7.js","/assets/Containers-Q0z5Egyd.js","/assets/CountStepper-CpKogzbv.js","/assets/Daily-Dr0S9ISo.js","/assets/DataSources-CFuJHskS.js","/assets/DataTable-joF2Zxok.js","/assets/DateRangePicker-BCSIwF_Q.js","/assets/DayReportView-BGGiPVZ3.js","/assets/DayStepper-CmIAlhwt.js","/assets/DayStrip-Cn97yFBd.js","/assets/DbBackup-BSEPm4RW.js","/assets/Defects-B9c9YzlP.js","/assets/DifferenceBreakdown-pKJoWV6o.js","/assets/DocAudit-C9Pzcih6.js","/assets/DoneNoteModal-j5M2RqZD.js","/assets/Downtime-CRTjsLDI.js","/assets/Education-CXWyv_0H.js","/assets/EducationGuide-Bizb7q_u.js","/assets/EducationLesson-DiC4-8lk.js","/assets/EmptyState-B0v5FZm8.js","/assets/Equipment-BlMzJjPQ.js","/assets/EquipmentClean-v7-HM876.js","/assets/Exam-Bgj9ZOTf.js","/assets/ExamAdmin-CRHeDAIv.js","/assets/Factories-C4mr0hWa.js","/assets/FactorySelect-DkMFZ7IS.js","/assets/Gamification-D_bm4ORU.js","/assets/GroupBadge-t-NTIliV.js","/assets/HeatmapChart-Bfv9u19S.js","/assets/HourlyContainers-BZzj47Tw.js","/assets/HubSettings-1N-JdDiD.js","/assets/HubTaskDetail-AkvqGAhS.js","/assets/HubTasks-BTydlgFN.js","/assets/IdleCell-C3VQcnE_.js","/assets/IdleOwners-Dzt5ZLAn.js","/assets/IdleSolutions-Cb7MnadU.js","/assets/KPICard-kDbUdXZv.js","/assets/Kaizen-DVMsfcx3.js","/assets/Kelish-CeIBdGyE.js","/assets/Kitchen-CqFdDDpj.js","/assets/KpiBits-C0DqQvtg.js","/assets/KpiDeltaCard-CXuzn9st.js","/assets/KruAudits-dy_yJH5V.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-Zqoo4Rte.js","/assets/Layout-nHFhasi6.js","/assets/LeaderAppeal-D7NV0ctj.js","/assets/LeaderDailyTasks-cIa4MQzf.js","/assets/LeaderDayReport-CHdv3_bq.js","/assets/LeaderNotCounting-DcZNVQzk.js","/assets/LeaderTasksAdmin-C3M6jwUd.js","/assets/LeaderUnitReport-D2DAOIrU.js","/assets/Leaderboard-Bu61AZqL.js","/assets/Leaders-CIWB0KE7.js","/assets/LeadersKpi-B3oeoC5H.js","/assets/Lightbox-neDS1mAI.js","/assets/LiveOverview-BiXWLnzD.js","/assets/Login-KBmjsrHL.js","/assets/Logs-CQcnbBFm.js","/assets/LostWorkers-DLonP86k.js","/assets/Meter-wtejjiLq.js","/assets/NotFound-BMFtpuUV.js","/assets/Notifications-BvqjVGlw.js","/assets/NotionTasks-DR3q4_3s.js","/assets/NotionTrackerSettings-tetDXRmc.js","/assets/Ontime-5BSbKhxh.js","/assets/OrgChart-CsRRwwcR.js","/assets/Ovens-UhAn6RmA.js","/assets/OvensSettings-ivn5Z22T.js","/assets/Overview-CaCDDNJI.js","/assets/OwnerChip-CoTR3eLd.js","/assets/Pagination-CZlP1Mix.js","/assets/People-DKOQlpMG.js","/assets/PerenaladkaFactTable-Da2Rqsyg.js","/assets/Permissions-CFhkcb6b.js","/assets/PersonCard-BrqGpbQ0.js","/assets/PersonTile-BvN2Y3yY.js","/assets/PlanFulfillment-DGr8nKRT.js","/assets/Production-BIq28TXi.js","/assets/ProductionUpload-Btf0fwyS.js","/assets/Profile-IR4k-JmR.js","/assets/ProfileAvatar-Bd8gwsik.js","/assets/ProfilesManagement-DC26pwN8.js","/assets/ProofCamera-Ck-WtLr1.js","/assets/ProofPhoto-C5FAciFY.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-D8hMsb0F.js","/assets/RawRows-D5m-JoGL.js","/assets/Reports-CssSXD7g.js","/assets/RequestStateChip-j967AK4r.js","/assets/RichTextEditor-Dol5k4j9.js","/assets/RoundTimes-uWBFdo0X.js","/assets/SaveState-BIAuJp0b.js","/assets/SdPanelSettings-v4s2jrI7.js","/assets/SearchInput-SHoanTZ-.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-WAiSL-Kq.js","/assets/ShiftDaily-B7cr_OxP.js","/assets/ShiftTimes-Baf5NgfU.js","/assets/SkuDetails-DurpdkMp.js","/assets/SkuHistory-Cx0wNZ6a.js","/assets/Skus-BhgNPdYa.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-C8nzVAMw.js","/assets/Staff-D1tFakXV.js","/assets/StaffListAtCheck-BLcPcgbf.js","/assets/StatusBadge-6rOQzQGL.js","/assets/StatusBandsModal-DyTakATz.js","/assets/TargetGoal-v7tNdEQU.js","/assets/Targets-DTL56LEn.js","/assets/TaskerResults-7RoL3Y4h.js","/assets/TaskerSettings-CcRdkdGg.js","/assets/Tasks-B20MvG5B.js","/assets/TechAnalytics-B-vzBWKb.js","/assets/TechArchive-CRdT4FSC.js","/assets/TechCells-UBbbEmAq.js","/assets/TechEntry-Ds2VL4b_.js","/assets/TechJournal-QONmO2M5.js","/assets/TechProblems-dtW0zaLE.js","/assets/TechReport-CcCG2TTv.js","/assets/TechRooms-BXlSW8Q2.js","/assets/TechStandards-CdnOGgcb.js","/assets/TelegramClaude-Chhhy4zY.js","/assets/TestProfiles-BGmFMFBE.js","/assets/TgProfile-CclHn54o.js","/assets/TimeWheelPicker-CveI9N-6.js","/assets/Tooltip-D6Vo2Zit.js","/assets/TranslationsEditor-Dtrl5PBD.js","/assets/TrelloAnalytics-CeyDAaQg.js","/assets/TrelloSettings-CacluTHt.js","/assets/TrendChart-CiZQo1Kh.js","/assets/TripleSpeedometer-TbGkoL0K.js","/assets/Trudoyomkost-DJFcjoju.js","/assets/UploadDropzone-CvfvTzKr.js","/assets/UsersActivity-CbVNLJ3H.js","/assets/UsersManagement-Dm6wn7Kh.js","/assets/VerifixPage-BUFJAvWI.js","/assets/VerifixParity-C9_w7wHI.js","/assets/VfxApiMap-CgmWo3dF.js","/assets/VfxDictionaries-Ds_kFMY8.js","/assets/VfxEmployees-hPsdKteW.js","/assets/VfxHrMoves-C2alrdLV.js","/assets/VfxJobs-CpMovJPt.js","/assets/VfxPhoto-wYYR5Qr2.js","/assets/VfxShifts-BEesAviB.js","/assets/VfxState-DpncLHET.js","/assets/VfxTimebooks-DmIWhgYT.js","/assets/VfxTimesheet-CtF3VLBh.js","/assets/WatchProgress-KlVsiScU.js","/assets/WebLogin-Cpt1Bo8E.js","/assets/WeightsEditor-ysG5lK2n.js","/assets/WorkersAttendance-CFq1iu8U.js","/assets/WorkersComposition-LQwOsnaR.js","/assets/WorkersMovements-CfH13KrX.js","/assets/WorkersPage-CKNfC37K.js","/assets/Zagruzka-B57tilt3.js","/assets/ZagruzkaCell-5GexQSnW.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DdJoYVCd.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-BtiIKilU.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Cffr31AN.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BlgcoNKU.js","/assets/broadcastTree-rJ_UsMWG.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Cowv14SY.js","/assets/cellMoveRefusal-BqqXjRDT.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-CfCNGkRD.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C-6EVgmX.js","/assets/en-dark-AGFEOEmC.webp","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-D07nL0zU.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-BYH8A-ky.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BFxu--90.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-B_5ryunu.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CZ_xxffU.js","/assets/hubTasksShared-YCWm_Nuh.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BqNG0Um5.js","/assets/index-D230MvDd.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CW4t8_1j.js","/assets/kundalik-kaizen-BQTA0bCg.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CjpM6TU5.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-BHT3qCt5.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-1vZR3Ilj.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-d7qcIkde.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-q8DJgGM5.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-CdtkEkJm.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-Cv1JAUtd.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/ru-pa00LvPa.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DlH7BsqL.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BWlZA0Df.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BiKoWmeZ.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DOu46Rdb.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-B6Jt93zq.js","/assets/useMutation-DhcrNngJ.js","/assets/useOpenParam-DbIVX7Gf.js","/assets/useStatusBands-CtEdh5s7.js","/assets/useUrlScope-BdvfLcA3.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DrwumTP4.js","/assets/uz-dark-BEhUJQRU.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-DRQD2KEH.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-G_xoyKk8.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-D02SXzok.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-D9hAtIr1.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-B_of5igN.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DcmnChtQ.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-BCEBjN0W.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
