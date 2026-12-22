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

const BUILD = "2026-12-22T09:36:47.370Z";
const PRECACHE = ["/","/assets/AdminPage-DgroMfvs.js","/assets/AdminTabs-DjO6BNES.js","/assets/AiKeys-Bdcrgqhn.js","/assets/AnalysisBoard-D_2FAuti.js","/assets/ApiAccess-DfBTPICJ.js","/assets/AppLauncher-CEJv1mWA.js","/assets/Arc-CUdDsmkm.js","/assets/Assessment-B0YivWIN.js","/assets/AssessmentGrade-CyPH-xyG.js","/assets/AssessmentList-D-CYl_sa.js","/assets/Assistant-dztY5e3M.js","/assets/AttendanceCleanup-BNz93r9Y.js","/assets/AttendanceUpload-C92YuBJh.js","/assets/AttestSettings-CFb_Xpgz.js","/assets/Attestation-BhhGSxJd.js","/assets/AuditPhotos-Z9XApRTR.js","/assets/AuditTable-BZk-JKxt.js","/assets/Audits-Ch2KhIdR.js","/assets/BackButton-CHYwqdv8.js","/assets/BoardHero-DxCwTgDo.js","/assets/BolimsModal-CqpWMAnU.js","/assets/Brak-BceqIGMR.js","/assets/BrigadirProfile-YacJ5bY0.js","/assets/BrigadirsKpi-DVlz4eVz.js","/assets/Broadcast-NK41vQ2W.js","/assets/BroadcastReceivers-i3b0g4Z8.js","/assets/BroadcastRecord-Dnebulcl.js","/assets/CatLockNotice-BUBCUihy.js","/assets/CategoryLegendModal-HSUx1i8y.js","/assets/CellConcerns-BQV1TOpF.js","/assets/CellDetails-CfmifOjo.js","/assets/CellFormModal-BVU67Cx1.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-Bf0j8uVO.js","/assets/Cells-BFsgWEd5.js","/assets/ColumnFilter-CyLRDpW7.js","/assets/ColumnsPicker-DIviRenE.js","/assets/CommentsModal-C4_8YXVk.js","/assets/ComparisonTable-BJF1_c3E.js","/assets/Concerns-aKFzxQRQ.js","/assets/ConcernsPieces-CikK7hGi.js","/assets/ConnectClaude-Be6a9Y05.js","/assets/ContainerBolims-CWkqwHsc.js","/assets/ContainerFlow-fMx_GB2r.js","/assets/ContainerTotalsCard-PS5XSh9b.js","/assets/Containers-woBTOQcm.js","/assets/CountStepper-B1F-rdZ-.js","/assets/Daily-DfHTZ_jk.js","/assets/DataSources-CPY4zi-q.js","/assets/DataTable-DZIAd9W5.js","/assets/DateRangePicker-s7UvrY3h.js","/assets/DayReportView-DVoyCXyg.js","/assets/DayStepper-1WpwQHMo.js","/assets/DayStrip-Cn3a53py.js","/assets/DbBackup-C_6FdDPh.js","/assets/Defects-BRcFLx3V.js","/assets/DifferenceBreakdown-BahdvR7T.js","/assets/DocAudit-B_XPfktM.js","/assets/DoneNoteModal-CVKWq8S1.js","/assets/Downtime-Dl4NDAuH.js","/assets/Education-ktcYBS87.js","/assets/EducationGuide-z4AwCtkn.js","/assets/EducationLesson-BuR6q19P.js","/assets/EmptyState-DAySExVA.js","/assets/Equipment-Kq9sa3Jj.js","/assets/EquipmentClean-Cy5dfNpM.js","/assets/Exam-Dr2DzMmq.js","/assets/ExamAdmin-BemG92ox.js","/assets/Factories-Du5Mf2gj.js","/assets/FactorySelect-Bw244_fJ.js","/assets/Gamification-BH9p7UAz.js","/assets/GroupBadge-BAD5Px8q.js","/assets/HeatmapChart-D8ZpbAPU.js","/assets/HourlyContainers-CGuTE3XZ.js","/assets/HubSettings-xK_PY6n8.js","/assets/HubTaskDetail-Byi0NOM0.js","/assets/HubTasks-BdW7siRL.js","/assets/IdleCell-2-IznZS7.js","/assets/IdleOwners-DTDBp22N.js","/assets/IdleSolutions-Bz_wthNH.js","/assets/KPICard-ClIS3Oxf.js","/assets/Kaizen-uODYGBaw.js","/assets/Kelish-BwhSp_cu.js","/assets/Kitchen-tvvR1Q3v.js","/assets/KpiBits-Bz9lUT5F.js","/assets/KpiDeltaCard-DTzM5KTG.js","/assets/KruAudits-IolJBx9M.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-B_MR7nhe.js","/assets/Layout-AYlkvseo.js","/assets/LeaderAppeal-R76thNUH.js","/assets/LeaderDailyTasks-Cr3NmYTI.js","/assets/LeaderDayReport-DvXEF9UR.js","/assets/LeaderNotCounting-Cf9Yz3rX.js","/assets/LeaderTasksAdmin-jQtxzPfy.js","/assets/LeaderUnitReport-PlUIzT_g.js","/assets/Leaderboard-BpFwN21d.js","/assets/Leaders-DJ9bQ6QP.js","/assets/LeadersKpi-bU7EWH20.js","/assets/Lightbox-x85hFZpv.js","/assets/LiveOverview-CeA_Sh1p.js","/assets/Login-B0LxPHFJ.js","/assets/Logs-BpxvcsOV.js","/assets/LostWorkers-Cr83GmhZ.js","/assets/MailSettings-B_QXamP1.js","/assets/Mailing-B_dJJl3i.js","/assets/MedCheck-C0772tEU.js","/assets/MedToday-CGxHnudn.js","/assets/MedTrend-CyHcHqtX.js","/assets/Meter-D71eiIGa.js","/assets/NotFound-Dt6kGJUH.js","/assets/Notifications-B4blnrw9.js","/assets/NotionTasks-DfkGXF5o.js","/assets/NotionTrackerSettings-D95_XZSB.js","/assets/Ontime-DlorAnss.js","/assets/OrgChart-D2k3Cstq.js","/assets/Ovens-CqGXLc_h.js","/assets/OvensSettings-DGGSnmxa.js","/assets/Overview-DOheA8mL.js","/assets/OwnerChip-Dv_2uRfJ.js","/assets/Pagination-P1fswKq0.js","/assets/People-CtLmhc54.js","/assets/PerenaladkaFactTable-QF_E4BQ7.js","/assets/Permissions-aVu7V0NM.js","/assets/PersonCard-C-p2GzTH.js","/assets/PersonTests-BnAQbzyW.js","/assets/PersonTile-lOThoi8J.js","/assets/PlanFulfillment-CAjm3TW5.js","/assets/Production-B9rHNwMW.js","/assets/ProductionUpload-Cf_gUAyY.js","/assets/Profile-Bjof_rPw.js","/assets/ProfileAvatar-CTeD2b9_.js","/assets/ProfilesManagement-B786wSjC.js","/assets/ProofCamera-tU0fUJkZ.js","/assets/ProofPhoto-C-at_BSb.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-DIjvEHb_.js","/assets/RawRows-DWuC8YUC.js","/assets/Reports-DEfu0Rgi.js","/assets/RequestStateChip-ZwtEV2p4.js","/assets/RichTextEditor-DbV5cR5G.js","/assets/RoundTimes-vuZe_imp.js","/assets/SaveState-Cy54Zj6z.js","/assets/SdPanelSettings-D29jQBv1.js","/assets/SearchInput-B4NmFQDD.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-_JylvMZ0.js","/assets/ShiftDaily-BYX209h4.js","/assets/ShiftTimes-BDHRT8UK.js","/assets/SkuDetails-BpT68TX6.js","/assets/SkuHistory-DQ-EnMYd.js","/assets/Skus-C4ypJGZF.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-l-CJkJxD.js","/assets/Staff-DMGXZU-W.js","/assets/StaffListAtCheck-BmBSM_7r.js","/assets/StatusBadge-Cut0pPOB.js","/assets/StatusBandsModal-BOaXTHaz.js","/assets/TargetGoal-DHU7233v.js","/assets/Targets-D8BYuiR3.js","/assets/TaskerResults-DqefWF3-.js","/assets/TaskerSettings-CdWwk49e.js","/assets/Tasks-BFuzoZMh.js","/assets/TechAnalytics-v0iZGO4U.js","/assets/TechArchive-DN9ZQG85.js","/assets/TechCells-ZoFK4NQI.js","/assets/TechEntry-CzvEwAS-.js","/assets/TechJournal-CSCo7MIw.js","/assets/TechProblems-DTWodTAd.js","/assets/TechReport-C2Veej9Y.js","/assets/TechRooms-ROKN4GVq.js","/assets/TechStandards-BJdrhFnQ.js","/assets/TelegramClaude-Db5E_t0s.js","/assets/TestProfiles-B4g0pJUy.js","/assets/TgProfile-DpdjwQe_.js","/assets/TimeWheelPicker-P6ULIWXN.js","/assets/Tooltip-9mzceO0_.js","/assets/TranslationsEditor-DW-oESfO.js","/assets/TrelloAnalytics-C0I043Oz.js","/assets/TrelloSettings-geVDRVou.js","/assets/TrendChart-yFMJLDFp.js","/assets/TripleSpeedometer-CF9KoOEU.js","/assets/Trudoyomkost-u6w5-4Os.js","/assets/UploadDropzone-pIVKcn4l.js","/assets/UsersActivity-DsJpXL4Z.js","/assets/UsersManagement-1QhXKQXz.js","/assets/VerifixPage-CsCB9Zz8.js","/assets/VerifixParity-BorQLQiK.js","/assets/VfxApiMap-DXs-RcDB.js","/assets/VfxDictionaries-hDwVCPej.js","/assets/VfxEmployees-D7hx_Dir.js","/assets/VfxHrMoves-qJvjK5HC.js","/assets/VfxJobs-BrA7vDPE.js","/assets/VfxPhoto-DW3-1vPK.js","/assets/VfxShifts-CG74kxko.js","/assets/VfxState-0-bcbGGg.js","/assets/VfxTimebooks-Di8NmffG.js","/assets/VfxTimesheet-Dtp3ejb5.js","/assets/WatchProgress-D3Dsefjj.js","/assets/WebLogin-CocDDo-j.js","/assets/WeightsEditor-HaCV7ox1.js","/assets/WorkersAttendance-BxRQavun.js","/assets/WorkersComposition-B7s7I5gY.js","/assets/WorkersMovements-dRPpYHBP.js","/assets/WorkersPage-CK51QHf2.js","/assets/Zagruzka-DJbPbYNt.js","/assets/ZagruzkaCell-D51jsw3N.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-BeCD6dbe.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DjcGEllP.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CEB8KDFh.js","/assets/broadcastTree-CWUv0LMS.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DX72Bdpk.js","/assets/cellMoveRefusal-C1P2NvXa.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-CvHmlJ-i.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BhLlAzjP.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-QTFFZ-7S.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BHlUUuhb.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-BDClsWuy.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-CjQkrBd5.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-Bt3e_Dt8.css","/assets/index-CSeelLl6.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CfePBeW7.js","/assets/kundalik-kaizen-Gbu9pxw4.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-yVtDJDui.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-CvEM2Z_6.js","/assets/marks-BpyxHZP_.js","/assets/medShared-CyihgMFy.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CSp2h2-C.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-C8bz9ZJD.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-T9mFb-5q.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-C3aiZVV0.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/techShared-DYzOh31X.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DcTTxUqY.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BVtOKBk_.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-B8rBxZC6.js","/assets/useInfiniteQuery-D2CHtPpB.js","/assets/useLeaveGuard-BrversUF.js","/assets/useMutation-BSYzz0_X.js","/assets/useOpenParam-BjJG61Yr.js","/assets/useStatusBands-u77fEyWC.js","/assets/useUrlScope-BHF-rp35.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-B7HTNuwK.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-CwbwJSIp.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BoAB17IJ.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-CvLfe6HT.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-7py8va1J.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
