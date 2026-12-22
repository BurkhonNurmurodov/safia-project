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

const BUILD = "2026-12-22T15:30:27.685Z";
const PRECACHE = ["/","/assets/AdminPage-D9aW-0cd.js","/assets/AdminTabs-BVsDumqQ.js","/assets/AiKeys-DSEL4Zjs.js","/assets/AnalysisBoard-dmYbP0ZD.js","/assets/ApiAccess-BXAeRneS.js","/assets/AppLauncher-DkUKV5dY.js","/assets/Arc-CjL9coE6.js","/assets/Assessment-DW9eVhs7.js","/assets/AssessmentGrade--Pi_JdUx.js","/assets/AssessmentList-Bw8OrusN.js","/assets/Assistant-DX90XrrD.js","/assets/AttendanceCleanup-DLvFpSTt.js","/assets/AttendanceUpload-DqBndgMM.js","/assets/AttestSettings-i3TMYfls.js","/assets/Attestation-gDNdQMC5.js","/assets/AuditPhotos-i68QzkEX.js","/assets/AuditTable-CBRP6iBH.js","/assets/Audits-BO7OzFUW.js","/assets/BackButton-B1V7G7dL.js","/assets/BoardHero-BFOHKdPw.js","/assets/BolimsModal-Q8_Rx1oQ.js","/assets/Brak-OQe5uK9g.js","/assets/BrigadirProfile-HRGmefIK.js","/assets/BrigadirsKpi-CWezUy92.js","/assets/Broadcast-0q1W3bAP.js","/assets/BroadcastReceivers-CxQFIVGo.js","/assets/BroadcastRecord-6Eojw6qx.js","/assets/CatLockNotice-AUVH1429.js","/assets/CategoryLegendModal-Yvh3Lrp0.js","/assets/CellConcerns-fxGIjp8t.js","/assets/CellDetails-EfJ_Xn-n.js","/assets/CellFormModal-RyDw7nHF.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-CxQqYhJL.js","/assets/Cells-yH73D2vz.js","/assets/ColumnFilter-Dp6HGiks.js","/assets/ColumnsPicker-Dt_qpcGJ.js","/assets/CommentsModal-Cc2M9liZ.js","/assets/ComparisonTable-DmzO9sU3.js","/assets/Concerns-C-Rk_h_C.js","/assets/ConcernsPieces-D5qj5L7t.js","/assets/ConnectClaude-DUXCI_PM.js","/assets/ContainerBolims-BBflAe_D.js","/assets/ContainerFlow-mD8UXGMp.js","/assets/ContainerTotalsCard-Bxe6jCal.js","/assets/Containers-Chi5GwAu.js","/assets/CountStepper-BzbbFqpD.js","/assets/Daily-BSJlcBlT.js","/assets/DataSources-nDwhLxC-.js","/assets/DataTable-Yfno41E6.js","/assets/DateRangePicker-B9oG8BH6.js","/assets/DayReportView-C-4PnKft.js","/assets/DayStepper-BL6heDnp.js","/assets/DayStrip-DyDFkSve.js","/assets/DbBackup-D7v8yoa1.js","/assets/Defects-D3vMIVX8.js","/assets/DifferenceBreakdown-Ds_PG7I7.js","/assets/DocAudit-klTwl5f7.js","/assets/DoneNoteModal-BEV83Tjw.js","/assets/Downtime-BidtO0o4.js","/assets/Education-5cASIR7-.js","/assets/EducationGuide-CZgNyLmO.js","/assets/EducationLesson-OqKqLLz2.js","/assets/EmptyState-qmK-RFLq.js","/assets/Equipment-DOqBrZ0K.js","/assets/EquipmentClean-BtjyLEz3.js","/assets/Exam-C44iyYtI.js","/assets/ExamAdmin-9mhzCG4U.js","/assets/Factories-C-InxeFf.js","/assets/FactorySelect-CeniXWb3.js","/assets/Gamification-NyYu1cp2.js","/assets/GroupBadge-CCnHWBTo.js","/assets/HeatmapChart-C2xV1UHD.js","/assets/HourlyContainers-H2VWMHcc.js","/assets/HubSettings-BgUQE7nU.js","/assets/HubTaskDetail-DZkwsbnc.js","/assets/HubTasks-Bd02LGmN.js","/assets/IdleCell-D4cjqjvp.js","/assets/IdleOwners-D4j7s6jK.js","/assets/IdleSolutions-7MgHzNII.js","/assets/KPICard-DcVWAqb6.js","/assets/Kaizen-DSJ7kWA7.js","/assets/Kelish-eELrOA4K.js","/assets/Kitchen-BCg2T86T.js","/assets/KpiBits-Bw6raTYB.js","/assets/KpiDeltaCard-BehrOZLk.js","/assets/KruAudits-CL3_jj9T.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-C8ejgxXV.js","/assets/Layout-n9stGYnn.js","/assets/LeaderAppeal-d04TYyO4.js","/assets/LeaderDailyTasks-DWovL2pS.js","/assets/LeaderDayReport-ClguXLFD.js","/assets/LeaderNotCounting-DlQBAnYV.js","/assets/LeaderTasksAdmin-h_mzzpxZ.js","/assets/LeaderUnitReport-G8eT2vto.js","/assets/Leaderboard-BBMvjyJZ.js","/assets/Leaders-DBypZSf4.js","/assets/LeadersKpi-BLS1P_5R.js","/assets/Lightbox-B8Qrb4a6.js","/assets/LiveOverview-2zZbzs28.js","/assets/Login-ByDG2GO0.js","/assets/Logs-BkR52qHI.js","/assets/LostWorkers-Biu9MPJL.js","/assets/MailSettings-D7sjF3dB.js","/assets/Mailing-CLpNSTyR.js","/assets/MedCheck-D-5-n2fS.js","/assets/MedToday-C3vIMMD9.js","/assets/MedTrend-DtLfJi8w.js","/assets/Meter-BndVL2Hm.js","/assets/NotFound-Nc6dQdAQ.js","/assets/Notifications-DEbT6YuC.js","/assets/NotionTasks-DNoI4stY.js","/assets/NotionTrackerSettings-sM92kTk7.js","/assets/Ontime-DGXI_fHs.js","/assets/OrgChart-BhU9RKtO.js","/assets/Ovens-DI3BgWI2.js","/assets/OvensSettings-BkMIZqjA.js","/assets/Overview-DtuTaG6c.js","/assets/OwnerChip-B5rgGd2z.js","/assets/Pagination-D3wBIf4X.js","/assets/People-4dhL3Jst.js","/assets/PerenaladkaFactTable-d974ckkL.js","/assets/Permissions-9YBBM2bg.js","/assets/PersonCard-Bsj2mdbf.js","/assets/PersonTests-mwNT9i5h.js","/assets/PersonTile-DuoYxMS4.js","/assets/PlanFulfillment-segW6X0I.js","/assets/Production-zOK8oFB2.js","/assets/ProductionUpload-BJDBzW8n.js","/assets/Profile-byX9ivLR.js","/assets/ProfileAvatar-BKaxHYHW.js","/assets/ProfilesManagement-CRP94FSn.js","/assets/ProofCamera-BJGLSKeh.js","/assets/ProofPhoto-v2LlJ8eR.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-h6yYhh6N.js","/assets/RawRows-DoENj7t_.js","/assets/Reports-d1piAGbz.js","/assets/RequestStateChip-CyzkJ_ed.js","/assets/RichTextEditor-BEr7MrpL.js","/assets/RoundTimes-CIxACqVX.js","/assets/SaveState-BZTu_Vyz.js","/assets/SdPanelSettings-DdvYLdJ4.js","/assets/SearchInput-lNw7hGo_.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-2blz6X4W.js","/assets/ShiftDaily-DU_F-LM8.js","/assets/ShiftTimes-JtMCklq_.js","/assets/SkuDetails-CTTAKvLo.js","/assets/SkuHistory-78EVSuvi.js","/assets/Skus-CB5q9TnV.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-C8N-YEMq.js","/assets/Staff-pfi6E5oS.js","/assets/StaffListAtCheck-kJkW0HqV.js","/assets/StatusBadge-L7nqSM9P.js","/assets/StatusBandsModal-DHdXPzNW.js","/assets/TargetGoal-rNT-yI78.js","/assets/Targets-DsgoNi-t.js","/assets/TaskerResults-DAlKfjwr.js","/assets/TaskerSettings-bEIGLxXE.js","/assets/Tasks-jf4Wzc1r.js","/assets/TechAnalytics-CCuI8etF.js","/assets/TechArchive-c3VVf4QT.js","/assets/TechCells-eFV1P2SL.js","/assets/TechEntry-Bmoau0rM.js","/assets/TechJournal-DGUlOQIg.js","/assets/TechProblems-CxeWHNvp.js","/assets/TechReport-Gag-P69L.js","/assets/TechRooms-BbGFS-7-.js","/assets/TechStandards-LRR4ycmb.js","/assets/TelegramClaude-HMWTBlqH.js","/assets/TestProfiles-_C7EDOds.js","/assets/TgProfile-CqdrYtc2.js","/assets/TimeWheelPicker-BdMintHR.js","/assets/Tooltip-Dyjx-aUg.js","/assets/TranslationsEditor-Ds9ALT4M.js","/assets/TrelloAnalytics-CpQUxKHS.js","/assets/TrelloSettings-BVqWjskk.js","/assets/TrendChart-BCaYGa_6.js","/assets/TripleSpeedometer-BWVXMKDm.js","/assets/Trudoyomkost-BXJSJRCK.js","/assets/UploadDropzone-BOS4j5gZ.js","/assets/UsersActivity-DFqLmbgZ.js","/assets/UsersManagement-qNXtcp0Y.js","/assets/VerifixPage-CCj9bohM.js","/assets/VerifixParity-DomPva4D.js","/assets/VfxApiMap-DDg7QwDN.js","/assets/VfxDictionaries-DnFM-ON9.js","/assets/VfxEmployees-CCm5sZBC.js","/assets/VfxHrMoves-9fYwKjqZ.js","/assets/VfxJobs-DpoPruUH.js","/assets/VfxPhoto-B6VTbjmQ.js","/assets/VfxShifts-DF1N0A7s.js","/assets/VfxState-D5Ta1dPN.js","/assets/VfxTimebooks-D2AwNdtf.js","/assets/VfxTimesheet-pF0XOqcz.js","/assets/WatchProgress-QW1Y6A0-.js","/assets/WebLogin-Bcevj7xX.js","/assets/WeightsEditor-B5jYNXQo.js","/assets/WorkersAttendance-DEEK97Rs.js","/assets/WorkersComposition-B7vRyeog.js","/assets/WorkersMovements-D2BTMY9_.js","/assets/WorkersPage-PsH5B7Gj.js","/assets/Zagruzka-BcPwz4UH.js","/assets/ZagruzkaCell-C6fqRH4W.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-C4jC8WAm.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Cs48mbF7.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BIJTlPEa.js","/assets/broadcastTree-Ac9J-Gio.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-tbXFnGPB.js","/assets/cellMoveRefusal-C-roKVQc.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-hPoJiD4V.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-B6AGgyx5.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-BgbO9NfN.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BAHZ5AMQ.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CBnIRBCA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-BWEfoZmI.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-DJsjQUzL.css","/assets/index-hFNRKoGz.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-DUS4_3y-.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CVKyQuOL.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-CgslG_jW.js","/assets/marks-DRdf4h5D.js","/assets/medShared-DN1wrsjh.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CLo0exR1.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CA5hNrbk.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-C8K_8b1e.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BJAG9IuE.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-CUlaxXee.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-W2IEi0Bh.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Dn3uC-x9.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-CcOTsOrD.js","/assets/useInfiniteQuery-CN7novcN.js","/assets/useLeaveGuard-AwAi7EWh.js","/assets/useMutation-CxBIPeuE.js","/assets/useOpenParam-Bfv0NiR9.js","/assets/useStatusBands-Cz1UMIWp.js","/assets/useUrlScope-sqX9l59o.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-CxbpqdaZ.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-B-yAtode.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-CWaJaEbN.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-4kfypNyd.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
