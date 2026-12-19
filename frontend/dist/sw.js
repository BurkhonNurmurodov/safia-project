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

const BUILD = "2026-12-19T10:48:25.432Z";
const PRECACHE = ["/","/assets/AdminPage-BGObOKBP.js","/assets/AdminTabs-C7mzXU4p.js","/assets/AiKeys-B_gxN72o.js","/assets/AnalysisBoard-BKTlgHwd.js","/assets/ApiAccess-D9vR0nPH.js","/assets/AppLauncher-KQV3dbG3.js","/assets/Arc-B7mecRA_.js","/assets/Assessment-DrSXTA2G.js","/assets/AssessmentGrade-DTijIgqJ.js","/assets/AssessmentList-BfQmgyxr.js","/assets/Assistant-C2B1AJGQ.js","/assets/AttendanceCleanup-B5nMHH1J.js","/assets/AttendanceUpload-5siuZYc4.js","/assets/AttestSettings-Cz15Q8bd.js","/assets/Attestation-Ce7nimwt.js","/assets/AuditPhotos-CKK0LIU1.js","/assets/AuditTable-Dos9EMAv.js","/assets/Audits-BYLq2PSW.js","/assets/BackButton-CXx5QnTM.js","/assets/BoardHero-D8STtYQm.js","/assets/BolimsModal-CTTVTNef.js","/assets/Brak-7E6zToQd.js","/assets/BrigadirProfile-DRqb_cj2.js","/assets/BrigadirsKpi-DnEvxyLT.js","/assets/Broadcast-C3fDte51.js","/assets/BroadcastReceivers-BcOa3nVI.js","/assets/BroadcastRecord-DBP_IkRt.js","/assets/CatLockNotice-BaAC1RMF.js","/assets/CategoryLegendModal-DdkSc-JD.js","/assets/CellConcerns-BL7Yh-KF.js","/assets/CellDetails-PrEn0Dzf.js","/assets/CellFormModal-Bl_ggiyy.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-CmZqSPeD.js","/assets/Cells-CchMjkWp.js","/assets/ColumnFilter-CcQ8fv_D.js","/assets/ColumnsPicker-BZwQMfFp.js","/assets/CommentsModal-4MNxd_27.js","/assets/ComparisonTable-2YeFeIxu.js","/assets/Concerns-DLRH3QId.js","/assets/ConcernsPieces-jlgRwgaP.js","/assets/ConnectClaude-DRk9V0a3.js","/assets/ContainerBolims-bEQTFl9l.js","/assets/ContainerFlow-DId6kxHI.js","/assets/ContainerTotalsCard-o6CofIK8.js","/assets/Containers-DbdIzpVA.js","/assets/CountStepper-Cb_1CEGw.js","/assets/Daily-CX11p5I4.js","/assets/DataSources-DYC2zTax.js","/assets/DataTable-pqYDgVPl.js","/assets/DateRangePicker-Ok7czyuK.js","/assets/DayReportView-B3ZD8P6Z.js","/assets/DayStepper-DyTOZ5UR.js","/assets/DayStrip-CoEGNI9W.js","/assets/DbBackup-WlAW503g.js","/assets/Defects-DZuS0zZN.js","/assets/DifferenceBreakdown-75iL1PNr.js","/assets/DocAudit-ZKFLj66w.js","/assets/DoneNoteModal-FuaxygAI.js","/assets/Downtime-9M56V2dN.js","/assets/Education-CMKVnHhh.js","/assets/EducationGuide-3TfNK-Ay.js","/assets/EducationLesson-Cj8xDOsu.js","/assets/EmptyState-CWIiqCTI.js","/assets/Equipment-ChniKJjC.js","/assets/EquipmentClean-CNUarTkt.js","/assets/Exam-D1t4AUqA.js","/assets/ExamAdmin-bxcbGTJA.js","/assets/Factories-B-M88y8D.js","/assets/FactorySelect-tIg2MhWT.js","/assets/Gamification-DVqG3gDv.js","/assets/GroupBadge-CTtlPAeJ.js","/assets/HeatmapChart-DntauXz3.js","/assets/HourlyContainers-CeD1b7WX.js","/assets/HubSettings-Ckbrs2j3.js","/assets/HubTaskDetail-DPN-PcIQ.js","/assets/HubTasks-D77JbYyb.js","/assets/IdleCell-CcCo5LLf.js","/assets/IdleOwners-ClO699Zv.js","/assets/IdleSolutions-DpQI4jZJ.js","/assets/KPICard-DisEJ7zM.js","/assets/Kaizen-DiaJnGys.js","/assets/Kelish-Ctnae7i2.js","/assets/Kitchen-DBGXpNls.js","/assets/KpiBits-D1iCFo2f.js","/assets/KpiDeltaCard-WwSCM7Iu.js","/assets/KruAudits-DhLltWw5.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-C8sQGGhR.js","/assets/Layout-MgC3-Hkp.js","/assets/LeaderAppeal-vz1jfUzi.js","/assets/LeaderDailyTasks-Cmj9gjth.js","/assets/LeaderDayReport-ClsXJMto.js","/assets/LeaderNotCounting-gnqR5xtZ.js","/assets/LeaderTasksAdmin-Ehyf5BWU.js","/assets/LeaderUnitReport-DcqQ0tko.js","/assets/Leaderboard-moHrHptp.js","/assets/Leaders-BgU31_VP.js","/assets/LeadersKpi-BdglyXRn.js","/assets/Lightbox-BRGgW1V4.js","/assets/LiveOverview-D7mdd4Ha.js","/assets/Login-CnzgcYqY.js","/assets/Logs-Dnr10hbc.js","/assets/LostWorkers-CFitXRj7.js","/assets/Meter-1Sbv5AFu.js","/assets/NotFound-DC68NuzO.js","/assets/Notifications-9GSxeRjJ.js","/assets/NotionTasks-D3aBmAEM.js","/assets/NotionTrackerSettings-W7h5n1Pz.js","/assets/Ontime-BXiVDt3v.js","/assets/OrgChart-Dc66zvXa.js","/assets/Ovens-C6N8DRgp.js","/assets/OvensSettings-CyHeziqM.js","/assets/Overview-BF30say7.js","/assets/OwnerChip-8kpD8h8r.js","/assets/Pagination-c53fJMG5.js","/assets/People-DkSX-51q.js","/assets/PerenaladkaFactTable-d63TWQzG.js","/assets/Permissions-D6Zef3Qv.js","/assets/PersonCard-nDFjHpSG.js","/assets/PersonTests-DeZ0B326.js","/assets/PersonTile-CvSBOJ68.js","/assets/PlanFulfillment-2G4nhFFw.js","/assets/Production-e5WV5G_J.js","/assets/ProductionUpload-AH1nhOb2.js","/assets/Profile-D4GWm1xZ.js","/assets/ProfileAvatar-DJLv3iQN.js","/assets/ProfilesManagement-BY54D-RW.js","/assets/ProofCamera-DBEapey2.js","/assets/ProofPhoto-BYK6WCXz.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-BLA2pFvt.js","/assets/RawRows-BF7sObdz.js","/assets/Reports-DGMQZPIo.js","/assets/RequestStateChip-CK0iMJlv.js","/assets/RichTextEditor-DklH-Ovn.js","/assets/RoundTimes-CHJuD2sE.js","/assets/SaveState-CPSWEhgs.js","/assets/SdPanelSettings-CKqPbpXV.js","/assets/SearchInput-BW8dMVxs.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-bxAcUoEX.js","/assets/ShiftDaily-8A688hSs.js","/assets/ShiftTimes-Avr7-ET_.js","/assets/SkuDetails-Brk0G3Md.js","/assets/SkuHistory-EuuonC3b.js","/assets/Skus-DaSrkuIO.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-OE_Og743.js","/assets/Staff-h6j3mzJN.js","/assets/StaffListAtCheck-ChRZdh1o.js","/assets/StatusBadge-v5r9dzRB.js","/assets/StatusBandsModal-SgBABEEc.js","/assets/TargetGoal-m0K1QAQz.js","/assets/Targets-B0K1gacv.js","/assets/TaskerResults-DwRiQ4p9.js","/assets/TaskerSettings-BZohhryO.js","/assets/Tasks-FevAI_bd.js","/assets/TechAnalytics-oO8POECj.js","/assets/TechArchive-BKodkL23.js","/assets/TechCells-BFlzPLmx.js","/assets/TechEntry-PAe0yi0p.js","/assets/TechJournal-DLccUD1L.js","/assets/TechProblems-DCzjlx9c.js","/assets/TechReport-CuD-SJVl.js","/assets/TechRooms-CL8-_F1Z.js","/assets/TechStandards-CwVLVkb2.js","/assets/TelegramClaude-Cxz2k_IH.js","/assets/TestProfiles-BdpVR8ih.js","/assets/TgProfile-Dix74XdG.js","/assets/TimeWheelPicker-DiKb4Fhk.js","/assets/Tooltip-CHwyincW.js","/assets/TranslationsEditor-DYxDpPQR.js","/assets/TrelloAnalytics-BJqCdxyf.js","/assets/TrelloSettings-QH15x3Ah.js","/assets/TrendChart-_DKdyjWd.js","/assets/TripleSpeedometer-Dh3Dk7CM.js","/assets/Trudoyomkost-BZqIHRnU.js","/assets/UploadDropzone-BNwY36Q7.js","/assets/UsersActivity-Fp5T7p2p.js","/assets/UsersManagement-FCkvEG-d.js","/assets/VerifixPage-aL4qQlXi.js","/assets/VerifixParity-CLLJfkbn.js","/assets/VfxApiMap-BuW2BDEl.js","/assets/VfxDictionaries-B-eMnpYV.js","/assets/VfxEmployees-DbylK3UX.js","/assets/VfxHrMoves-nfGueSMm.js","/assets/VfxJobs-tByjskId.js","/assets/VfxPhoto-DkwRnphy.js","/assets/VfxShifts-C-seHGFW.js","/assets/VfxState-BfvdEUDW.js","/assets/VfxTimebooks-BhXfqFde.js","/assets/VfxTimesheet-Dol7WCVz.js","/assets/WatchProgress-CB9hF_8B.js","/assets/WebLogin-RQ9zuCoH.js","/assets/WeightsEditor-DovGkrDa.js","/assets/WorkersAttendance-D_rZuuFa.js","/assets/WorkersComposition-CyANV9fQ.js","/assets/WorkersMovements-DSX1XOBK.js","/assets/WorkersPage-CjnReHm6.js","/assets/Zagruzka-qKaMlTpf.js","/assets/ZagruzkaCell-D3d-vyfS.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CA4wmCug.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-pXD8MQq8.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DxRyKPU4.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DISzQZBb.js","/assets/broadcastTree-BvOnZsrZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-C0oVtRIs.js","/assets/cellMoveRefusal-MWcYV3dj.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-CTHlmFtQ.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DDDv4O3W.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-BDtvOnLF.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DKbvuup_.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CcBB-6vF.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-B1UhxYs5.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-THs_9dca.js","/assets/index-z0CLqQx3.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CRLeU4j8.js","/assets/kundalik-kaizen-C241zDqT.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BKXHBkiP.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DixmfoQM.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DOtmoUGq.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-D7xmfmbH.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CgUesvvG.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-CWDdwXv0.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BcKudqRH.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-B2UH0o_V.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BK4aAGzD.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BnZENEvA.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DsYwOdwn.js","/assets/useMutation-e--_JwOh.js","/assets/useOpenParam-DxVYsVG-.js","/assets/useStatusBands-BNHEsmCI.js","/assets/useUrlScope-uoo7O1nF.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-OQMcG92J.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-ByELV7Ag.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-CyO0TXWT.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-D-5BG86k.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-RM7bj13P.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
