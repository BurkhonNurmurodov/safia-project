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

const BUILD = "2026-12-21T09:28:21.171Z";
const PRECACHE = ["/","/assets/AdminPage-BacQ7gJ2.js","/assets/AdminTabs-pdLacQG3.js","/assets/AiKeys-BwKMZo19.js","/assets/AnalysisBoard-BehQ3KPz.js","/assets/ApiAccess-MypCcNYl.js","/assets/AppLauncher-BtSXjfEF.js","/assets/Arc-DymV4Oe3.js","/assets/Assessment-C7R37TCO.js","/assets/AssessmentGrade-BTod9uJ_.js","/assets/AssessmentList-DPZ9Zx3O.js","/assets/Assistant-DXgqS56p.js","/assets/AttendanceCleanup-CypQFaTe.js","/assets/AttendanceUpload-DLVOtgil.js","/assets/AttestSettings-DK_k4bxU.js","/assets/Attestation-CoN09D3X.js","/assets/AuditPhotos-DW67lkdW.js","/assets/AuditTable-DCv6vMTv.js","/assets/Audits-4N5Y0Yf1.js","/assets/BackButton-CuXvRsAI.js","/assets/BoardHero-B5onbhPx.js","/assets/BolimsModal-DKJj1ba7.js","/assets/Brak-BCpeGH41.js","/assets/BrigadirProfile-W_xuK_3N.js","/assets/BrigadirsKpi-CW9fN5cD.js","/assets/Broadcast-fcpxHkbq.js","/assets/BroadcastReceivers-mhGoMl21.js","/assets/BroadcastRecord-CvgUgDl4.js","/assets/CatLockNotice-2qB2s7br.js","/assets/CategoryLegendModal-DhDfE1Za.js","/assets/CellConcerns-CfluisI7.js","/assets/CellDetails-BMlHd8te.js","/assets/CellFormModal-B-2MlIN8.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-DDsvyZFO.js","/assets/Cells-BFej_vDb.js","/assets/ColumnFilter-Db13quMx.js","/assets/ColumnsPicker-3SUonR76.js","/assets/CommentsModal-Ek45QCVk.js","/assets/ComparisonTable-EDShiWdw.js","/assets/Concerns-BHQPBV8e.js","/assets/ConcernsPieces-DV3vY57R.js","/assets/ConnectClaude-DIgF7tLO.js","/assets/ContainerBolims-z5--DfeY.js","/assets/ContainerFlow-rt5quHI5.js","/assets/ContainerTotalsCard-CxAuQ2Zu.js","/assets/Containers-C3gKhSpS.js","/assets/CountStepper-CJpDSnQ0.js","/assets/Daily-2cVDgBU4.js","/assets/DataSources-ZZTsv9jb.js","/assets/DataTable-DjH-7uzc.js","/assets/DateRangePicker-Dj3hDSve.js","/assets/DayReportView-BlxVp4c1.js","/assets/DayStepper-BfOsUaa3.js","/assets/DayStrip-CfY0hju_.js","/assets/DbBackup-CXyseqCM.js","/assets/Defects-yJKOjbM6.js","/assets/DifferenceBreakdown-DDMckeIv.js","/assets/DocAudit-CkcoGEje.js","/assets/DoneNoteModal-DQKAB7_0.js","/assets/Downtime-CrmmF70A.js","/assets/Education-DzADWR40.js","/assets/EducationGuide-ChKnvEKo.js","/assets/EducationLesson-B53oK_jO.js","/assets/EmptyState-C3frZDyL.js","/assets/Equipment-PrO51i0I.js","/assets/EquipmentClean-rKWPJVlM.js","/assets/Exam-CenCjIjP.js","/assets/ExamAdmin-eGj3QDx4.js","/assets/Factories-1z9h-Y7k.js","/assets/FactorySelect-C6BWID3z.js","/assets/Gamification-C2B3_ImH.js","/assets/GroupBadge-Cs2hkHG9.js","/assets/HeatmapChart-BAWmfe2X.js","/assets/HourlyContainers-BwARAXYf.js","/assets/HubSettings-kU3TvyT_.js","/assets/HubTaskDetail-ZklEZVQ5.js","/assets/HubTasks-CiheY-EA.js","/assets/IdleCell-BWNiyIjE.js","/assets/IdleOwners-Cye511rF.js","/assets/IdleSolutions-WSDGcwOk.js","/assets/KPICard-CXu09Ufj.js","/assets/Kaizen-B1KjtJYO.js","/assets/Kelish-BI7JZQC_.js","/assets/Kitchen-C-4MxP0U.js","/assets/KpiBits-BwIkYjza.js","/assets/KpiDeltaCard-DyfWId1U.js","/assets/KruAudits-ANzhKBFq.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-DtjbCY5Q.js","/assets/Layout-DWZeSKPt.js","/assets/LeaderAppeal-D5Zoc1Wc.js","/assets/LeaderDailyTasks-D-AUSmv4.js","/assets/LeaderDayReport-x7yFbp6v.js","/assets/LeaderNotCounting-sEcJMOg5.js","/assets/LeaderTasksAdmin-C5Oqw6Dn.js","/assets/LeaderUnitReport-C5t-YC-e.js","/assets/Leaderboard-IhrkX0s5.js","/assets/Leaders-slfDWQsu.js","/assets/LeadersKpi-BEGf8dg8.js","/assets/Lightbox-BhLZCBWe.js","/assets/LiveOverview-CT1-xKWG.js","/assets/Login-DlZ9xSyG.js","/assets/Logs-CK3SClmk.js","/assets/LostWorkers-DJQxlxwr.js","/assets/MailSettings-448OzzuJ.js","/assets/Mailing-DFGwPycJ.js","/assets/MedCheck-CADp1sML.js","/assets/Meter-vcUbM4FT.js","/assets/NotFound-DxmiSfms.js","/assets/Notifications-De4g-95_.js","/assets/NotionTasks-BX7kmoSX.js","/assets/NotionTrackerSettings-BXxqjYrp.js","/assets/Ontime-DifJDS9s.js","/assets/OrgChart-Lv_wdELy.js","/assets/Ovens-u7SaV-XJ.js","/assets/OvensSettings-pDMBnQEV.js","/assets/Overview-XD8PZOoF.js","/assets/OwnerChip-B5NCm1Bc.js","/assets/Pagination-19L4v1-N.js","/assets/People-DBXUKGQr.js","/assets/PerenaladkaFactTable-9tu_lUEK.js","/assets/Permissions-BZn9UioO.js","/assets/PersonCard-DRxfKiAe.js","/assets/PersonTests-Gs5CBI4R.js","/assets/PersonTile-C5rYl-pR.js","/assets/PlanFulfillment-YU8cyHMF.js","/assets/Production-BjuWrxsx.js","/assets/ProductionUpload-ut9gE-nm.js","/assets/Profile-BM9wsFMD.js","/assets/ProfileAvatar-CU4pr5_Z.js","/assets/ProfilesManagement-Iv3CSDts.js","/assets/ProofCamera-DQHInpfR.js","/assets/ProofPhoto-BrTixeVX.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-C15F7xbX.js","/assets/RawRows-DED5xUZX.js","/assets/Reports-K6XY-gLM.js","/assets/RequestStateChip-zzlPFSg_.js","/assets/RichTextEditor-BziGtPB6.js","/assets/RoundTimes-8aZsTFW-.js","/assets/SaveState-tZMP9Srh.js","/assets/SdPanelSettings-B4mXsPA7.js","/assets/SearchInput-BScWHD4r.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-BvqUL3nU.js","/assets/ShiftDaily-BFqdHmdC.js","/assets/ShiftTimes-DW0RNSbY.js","/assets/SkuDetails-Dc_U5-cU.js","/assets/SkuHistory-D7bqAD5n.js","/assets/Skus--8nMQSNR.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-DTl40Qlc.js","/assets/Staff-Bfq0y2kw.js","/assets/StaffListAtCheck-CNpsKCjN.js","/assets/StatusBadge-0ihsmHho.js","/assets/StatusBandsModal-BGCsruYb.js","/assets/TargetGoal-meEobJB0.js","/assets/Targets-CjjLmF2R.js","/assets/TaskerResults-MMwwFa7P.js","/assets/TaskerSettings-CpQ6w4xb.js","/assets/Tasks-BY9MURDJ.js","/assets/TechAnalytics-CiNMxKmW.js","/assets/TechArchive-0z_TpBeN.js","/assets/TechCells-Bessn7JQ.js","/assets/TechEntry--PnaoHqy.js","/assets/TechJournal-B4XQpoid.js","/assets/TechProblems-CfY_xE_0.js","/assets/TechReport-Dxu_M5_G.js","/assets/TechRooms-CLQU2CTE.js","/assets/TechStandards-BPdgM5nB.js","/assets/TelegramClaude-B-U7Syoh.js","/assets/TestProfiles-D_Zty_OB.js","/assets/TgProfile-B5ucfoS1.js","/assets/TimeWheelPicker-DxhsBhnl.js","/assets/Tooltip-_mCD74mY.js","/assets/TranslationsEditor-soQPVCrz.js","/assets/TrelloAnalytics-CAn49bIK.js","/assets/TrelloSettings--YEx-ZWj.js","/assets/TrendChart-CPxARJ3X.js","/assets/TripleSpeedometer-gKbwwWDa.js","/assets/Trudoyomkost-BnxNty1h.js","/assets/UploadDropzone-D0mbRhVP.js","/assets/UsersActivity-LqUW89qB.js","/assets/UsersManagement-0Sibh4ux.js","/assets/VerifixPage-BSTqVKNj.js","/assets/VerifixParity-Cxf4PXYd.js","/assets/VfxApiMap-DQwD9t-L.js","/assets/VfxDictionaries-CQwXzJ_4.js","/assets/VfxEmployees-BZnM-o-k.js","/assets/VfxHrMoves-Cy2zG_AY.js","/assets/VfxJobs-BeHcvybg.js","/assets/VfxPhoto-rKe880zO.js","/assets/VfxShifts-DUmuICb2.js","/assets/VfxState-i2KhD3lG.js","/assets/VfxTimebooks-Cg1UqOrq.js","/assets/VfxTimesheet-C5x-2kzk.js","/assets/WatchProgress-Y7kNUYuu.js","/assets/WebLogin-CRq5gshq.js","/assets/WeightsEditor-BdHOleF_.js","/assets/WorkersAttendance-CILftBkl.js","/assets/WorkersComposition-BUtUW0GR.js","/assets/WorkersMovements-CdcImgSH.js","/assets/WorkersPage-CDqw9Bxw.js","/assets/Zagruzka-BU1MwKAU.js","/assets/ZagruzkaCell-D39_e2FT.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-BwWuFp70.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-QA9NYDYG.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D-IhSHWY.js","/assets/broadcastTree-BrA5dwya.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DoAM67le.js","/assets/cellMoveRefusal-C8UTTaUu.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-DQOOoXtq.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C-xkprnF.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CAiIysp5.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-C8nBCUSf.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-M-h1jlWH.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-LOgwFAaA.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-7676KmOj.css","/assets/index-LXPNapgI.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-rvcBn6UF.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CejOxvl-.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-eeel9Np-.js","/assets/marks-Dx6qOeOZ.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-dpez5YoF.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-Df8AroTH.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Cstda-Uo.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CiTJNFrD.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CmCIM3OJ.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CiVlbJmA.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CgGGSELq.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-C633VBGm.js","/assets/useLeaveGuard-4svh6iEV.js","/assets/useMutation-DIjia6hU.js","/assets/useOpenParam-EU-9MpcA.js","/assets/useStatusBands-D4p1bMXb.js","/assets/useUrlScope-Biw2KAay.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-CMA1xE8h.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-DGXvr_Hn.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx--av1siXn.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-RED0fb6m.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
