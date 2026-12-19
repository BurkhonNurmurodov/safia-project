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

const BUILD = "2026-12-19T12:30:31.025Z";
const PRECACHE = ["/","/assets/AdminPage-DG_Kut4b.js","/assets/AdminTabs-D_mJX_GC.js","/assets/AiKeys-BlT819GL.js","/assets/AnalysisBoard-B5RqszJ3.js","/assets/ApiAccess-CZ1AX1An.js","/assets/AppLauncher-CvJz8YUX.js","/assets/Arc-0Cp8ImB3.js","/assets/Assessment-CTqJyGpq.js","/assets/AssessmentGrade-FoQXu56u.js","/assets/AssessmentList-EDo4S-Vh.js","/assets/Assistant-CL7-85H-.js","/assets/AttendanceCleanup-BgQg8PDS.js","/assets/AttendanceUpload-C8Uzp5eV.js","/assets/AttestSettings-DyCew77P.js","/assets/Attestation-DVSfwVV1.js","/assets/AuditPhotos-BNysbuts.js","/assets/AuditTable-DQfzW_Ys.js","/assets/Audits-CVwG4sNJ.js","/assets/BackButton-DOur328B.js","/assets/BoardHero-BUcdsDWS.js","/assets/BolimsModal-pK4JUSFr.js","/assets/Brak-DVrp2FqT.js","/assets/BrigadirProfile-DfhmdOmA.js","/assets/BrigadirsKpi-a2qx-Q9Q.js","/assets/Broadcast-BOLlSDwy.js","/assets/BroadcastReceivers-CBU3o8Ua.js","/assets/BroadcastRecord-IDf1xq42.js","/assets/CatLockNotice-DVABWO13.js","/assets/CategoryLegendModal-B53J9Rbh.js","/assets/CellConcerns-BfVnBAXI.js","/assets/CellDetails-uRDiiwDh.js","/assets/CellFormModal-yLGjUkp9.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-CM_IG955.js","/assets/Cells-B34c2CBm.js","/assets/ColumnFilter-C9fsfWjA.js","/assets/ColumnsPicker-gZ074zHh.js","/assets/CommentsModal-yfq_ysFQ.js","/assets/ComparisonTable-B2-igXWp.js","/assets/Concerns-MEygVjik.js","/assets/ConcernsPieces-CQaELnOI.js","/assets/ConnectClaude-CID4xRna.js","/assets/ContainerBolims-Cz8DNKji.js","/assets/ContainerFlow-Da9a5FS1.js","/assets/ContainerTotalsCard-DdVS1Hj_.js","/assets/Containers-BJDI8o_X.js","/assets/CountStepper-CJ4MiG_v.js","/assets/Daily-BpmlPrS1.js","/assets/DataSources-BKMImXn2.js","/assets/DataTable-TdmvGGM_.js","/assets/DateRangePicker-DmwJbEx1.js","/assets/DayReportView-CiE7k47M.js","/assets/DayStepper-ClFWS7kS.js","/assets/DayStrip-DZoB2Q3r.js","/assets/DbBackup-DOrlTxlB.js","/assets/Defects-BdZ_-4bj.js","/assets/DifferenceBreakdown-DXYEjmUi.js","/assets/DocAudit-Cml73FsM.js","/assets/DoneNoteModal-6SAgCI0u.js","/assets/Downtime-tfddqh-1.js","/assets/Education-BzNSc0cu.js","/assets/EducationGuide-BdhO3u9O.js","/assets/EducationLesson-DbBAGwxz.js","/assets/EmptyState-CzKswY3c.js","/assets/Equipment-B7YF-K1-.js","/assets/EquipmentClean-Btfz7qLE.js","/assets/Exam-B16kHG1u.js","/assets/ExamAdmin-DzbGBzeT.js","/assets/Factories-DsjlmOQw.js","/assets/FactorySelect-JnxYCCal.js","/assets/Gamification-GKwpovdv.js","/assets/GroupBadge-D_KViYc6.js","/assets/HeatmapChart-BL38KAyj.js","/assets/HourlyContainers-Hh_rkRQl.js","/assets/HubSettings-C3GYONI2.js","/assets/HubTaskDetail-Ct81VNBR.js","/assets/HubTasks-DbQrx4en.js","/assets/IdleCell-C7bDswDC.js","/assets/IdleOwners-a4LCu_vC.js","/assets/IdleSolutions-BIr2tVbb.js","/assets/KPICard-BOHyNv2m.js","/assets/Kaizen-DeyN6y-P.js","/assets/Kelish-g7T0Fr33.js","/assets/Kitchen-Bkp5ux-b.js","/assets/KpiBits-nxSYqECM.js","/assets/KpiDeltaCard-z6TSFxxg.js","/assets/KruAudits-D-TSYaLI.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-AgcQwk1p.js","/assets/Layout-BCj95s6c.js","/assets/LeaderAppeal-BHrA8ZHV.js","/assets/LeaderDailyTasks-Xx2bULBA.js","/assets/LeaderDayReport-C-W2F0F2.js","/assets/LeaderNotCounting-JBgFb5YT.js","/assets/LeaderTasksAdmin-BK819_hV.js","/assets/LeaderUnitReport-BuuPJVbM.js","/assets/Leaderboard-CryYKzvs.js","/assets/Leaders-FvUzLmkN.js","/assets/LeadersKpi-0GMSos9I.js","/assets/Lightbox-ljqHa2Pt.js","/assets/LiveOverview-CLDyVZ-E.js","/assets/Login-BqHOuQ7G.js","/assets/Logs-CUsmhR9e.js","/assets/LostWorkers-5XR0LJFm.js","/assets/Meter--l5f83e8.js","/assets/NotFound-umI9-FXV.js","/assets/Notifications-h7MuWm75.js","/assets/NotionTasks-CFm3pdWd.js","/assets/NotionTrackerSettings-C-zES6Ui.js","/assets/Ontime-CuNdEp4I.js","/assets/OrgChart-BUIlxEK9.js","/assets/Ovens-qwcHylBn.js","/assets/OvensSettings-BTPKS6Da.js","/assets/Overview-CNnGpZOu.js","/assets/OwnerChip-SmMMFJ_g.js","/assets/Pagination-DIPAFfkt.js","/assets/People-BMW1V0fV.js","/assets/PerenaladkaFactTable-DAi5rvz2.js","/assets/Permissions-DLFRy3mf.js","/assets/PersonCard-BRY64rkI.js","/assets/PersonTests-DpgmlZjl.js","/assets/PersonTile-ChxY3Tj4.js","/assets/PlanFulfillment--mnYQl0v.js","/assets/Production-CUzJBuNr.js","/assets/ProductionUpload-BVsE15EE.js","/assets/Profile-Cuj6mg-S.js","/assets/ProfileAvatar-D5oGxFgH.js","/assets/ProfilesManagement-CS2HKYhG.js","/assets/ProofCamera-BB9mpz_n.js","/assets/ProofPhoto-DhdwYCK3.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-BE76jmtu.js","/assets/RawRows-c9wBDSOA.js","/assets/Reports-CQENV_QT.js","/assets/RequestStateChip-DKsOZA6S.js","/assets/RichTextEditor-Biwltas3.js","/assets/RoundTimes-5IaUUKf6.js","/assets/SaveState-BybO7NLG.js","/assets/SdPanelSettings-DHm7hds7.js","/assets/SearchInput-BfFt3fb4.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DqFbzy8F.js","/assets/ShiftDaily-VHEWJoz4.js","/assets/ShiftTimes-D3AcJwT-.js","/assets/SkuDetails-DOqOoo8G.js","/assets/SkuHistory-Dg_6EV1e.js","/assets/Skus-B2qN6jxM.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-xJbnRKIh.js","/assets/Staff-DoS7zDG3.js","/assets/StaffListAtCheck-5o_q4NE2.js","/assets/StatusBadge-D2xpjX15.js","/assets/StatusBandsModal-Zj6foBg0.js","/assets/TargetGoal-DfTzw6p7.js","/assets/Targets-B_sv4XVP.js","/assets/TaskerResults-B3OYz2DC.js","/assets/TaskerSettings-Bh0jphB4.js","/assets/Tasks-ycBIui5O.js","/assets/TechAnalytics-Dy9fE9ui.js","/assets/TechArchive-iwSsdkhg.js","/assets/TechCells-HqbMFk9X.js","/assets/TechEntry-CJ-AkPQV.js","/assets/TechJournal-MZoqMDwn.js","/assets/TechProblems-CPY2uSoC.js","/assets/TechReport-BlW7riWq.js","/assets/TechRooms-DqicPu1k.js","/assets/TechStandards-CS9tOSiY.js","/assets/TelegramClaude-C_haX1Gr.js","/assets/TestProfiles-BFiIIdnS.js","/assets/TgProfile-CmKkqPyD.js","/assets/TimeWheelPicker-CsDC9C8u.js","/assets/Tooltip-BgvrQ389.js","/assets/TranslationsEditor-ap_rgUND.js","/assets/TrelloAnalytics-DTqwv_H-.js","/assets/TrelloSettings-6BDIw4jJ.js","/assets/TrendChart-nuF-nf7_.js","/assets/TripleSpeedometer-BN6q-aml.js","/assets/Trudoyomkost-BGyys4tr.js","/assets/UploadDropzone-BR_ak5lm.js","/assets/UsersActivity-DRLwg3jY.js","/assets/UsersManagement-XsY0faFW.js","/assets/VerifixPage-DviZuRFa.js","/assets/VerifixParity-DjuyPKGI.js","/assets/VfxApiMap-CvvKA-uR.js","/assets/VfxDictionaries-krsuJnrH.js","/assets/VfxEmployees-BNVkUBrT.js","/assets/VfxHrMoves-CUBJdaMI.js","/assets/VfxJobs-B8JdFwgY.js","/assets/VfxPhoto-qEBshqva.js","/assets/VfxShifts-B0kxngu6.js","/assets/VfxState-Nr6H95VY.js","/assets/VfxTimebooks-Cq_uSWLd.js","/assets/VfxTimesheet-Bfh73WMl.js","/assets/WatchProgress-C07SMnc8.js","/assets/WebLogin-Bv21UHc3.js","/assets/WeightsEditor-0_yVXMoQ.js","/assets/WorkersAttendance-BrtKo-EJ.js","/assets/WorkersComposition-BpFxcF6r.js","/assets/WorkersMovements-BTdRIKA9.js","/assets/WorkersPage-YqKFW9bX.js","/assets/Zagruzka-C-GeKj64.js","/assets/ZagruzkaCell-CXwCkEha.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CA4wmCug.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-hGT3Giad.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BiIZsv9V.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-WHLZ13YV.js","/assets/broadcastTree-g9-IxohS.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CtX5zwx3.js","/assets/cellMoveRefusal-Dloa9pVP.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-BQ3G7bgZ.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-7R6f-UQK.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-0C32cump.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CkGRAWxM.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-19N6PU0K.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-CkYYAXO0.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-UD_v_tPJ.js","/assets/index-z0CLqQx3.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-xq_N2AQE.js","/assets/kundalik-kaizen-DoHLR78c.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-iYhfnGiG.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DXwyG_kS.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DOtmoUGq.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CIvf7Y0r.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DQTFOirF.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DTgqreto.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CfMGj35j.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BTy1kzAh.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-eEMgRaLh.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-0TuVgj6j.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BrQqYqLj.js","/assets/useMutation-DhinL0RH.js","/assets/useOpenParam-C5u8F2ui.js","/assets/useStatusBands-B2Ykdlu1.js","/assets/useUrlScope-B8bsqWmO.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-Cp3z-lr3.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-BgPOulNR.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-bUwMtR8s.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BJFoHRg4.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-wmOL3IAB.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
