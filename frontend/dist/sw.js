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

const BUILD = "2026-12-19T09:27:34.426Z";
const PRECACHE = ["/","/assets/AdminPage-Ci2quzFl.js","/assets/AdminTabs-BvYVQF7W.js","/assets/AiKeys-D6u56wOb.js","/assets/AnalysisBoard-D1FHfXaD.js","/assets/ApiAccess-BZsns2UN.js","/assets/AppLauncher-NuSQO-fT.js","/assets/Arc-CdE7YDUh.js","/assets/Assessment-DiRF2iJ7.js","/assets/AssessmentGrade-DETD5plY.js","/assets/AssessmentList-B_Lu6IY5.js","/assets/Assistant-Da-GwTyp.js","/assets/AttendanceCleanup-C5j2YmKB.js","/assets/AttendanceUpload-B1h7kHSe.js","/assets/AttestSettings-HAxbYqOg.js","/assets/AuditPhotos-DaRsH8-U.js","/assets/AuditTable-k3k6vRUf.js","/assets/Audits-DfOdwRO_.js","/assets/BackButton-DFWjm3MK.js","/assets/BoardHero-BbA_J-Jc.js","/assets/BolimsModal-DpUdLtrS.js","/assets/Brak-D31BynPg.js","/assets/BrigadirProfile-zK3Lj0S2.js","/assets/BrigadirsKpi-DTvpBgwa.js","/assets/Broadcast-CBqcj-TJ.js","/assets/BroadcastReceivers-CmgPRlEf.js","/assets/BroadcastRecord-COEBgEEI.js","/assets/CatLockNotice-CIbWz0qT.js","/assets/CategoryLegendModal-Dt2A5PXd.js","/assets/CellConcerns-lF8PCl94.js","/assets/CellDetails-Cw2Afo0-.js","/assets/CellFormModal-C-w1JL1b.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-Drkt9yy0.js","/assets/Cells-CCUGKZv1.js","/assets/ColumnFilter-B2fWDaRU.js","/assets/ColumnsPicker-B3WopDSf.js","/assets/CommentsModal-Bak4GpeS.js","/assets/ComparisonTable-ClsqEi53.js","/assets/Concerns-CekjAFR8.js","/assets/ConcernsPieces-DYEPVjwf.js","/assets/ConnectClaude-CwdnMuKB.js","/assets/ContainerBolims-BJSO_Ejn.js","/assets/ContainerFlow-BQwGDqth.js","/assets/ContainerTotalsCard-By04n5zr.js","/assets/Containers-BGVmRnBN.js","/assets/CountStepper-DpYOyQqX.js","/assets/Daily-DHPNHP0Q.js","/assets/DataSources--b-_zzUi.js","/assets/DataTable-CrxpNldM.js","/assets/DateRangePicker-Kpv1-Fe8.js","/assets/DayReportView-lkHdImUo.js","/assets/DayStepper-CbYOukQu.js","/assets/DayStrip-D4Rbr3u3.js","/assets/DbBackup-BahkwwB3.js","/assets/Defects-9VKhao9L.js","/assets/DifferenceBreakdown-BlorUWXJ.js","/assets/DocAudit-C6d8Xanf.js","/assets/DoneNoteModal-C_Bq_cHW.js","/assets/Downtime-C5X2qPNU.js","/assets/Education-i88zKVBF.js","/assets/EducationGuide-Cntwc_sb.js","/assets/EducationLesson-qWjTLCsp.js","/assets/EmptyState-DTHchYqq.js","/assets/Equipment-BmqKJv_z.js","/assets/EquipmentClean-CJaWbheR.js","/assets/Exam-B8diuzsw.js","/assets/ExamAdmin-02fJ7o-r.js","/assets/Factories-xNxkx9uJ.js","/assets/FactorySelect-DWaeFRCq.js","/assets/Gamification-Cx-UMvgp.js","/assets/GroupBadge-CTAJJtPA.js","/assets/HeatmapChart-B5A01T0p.js","/assets/HourlyContainers-BYyAM_56.js","/assets/HubSettings-BMb1g2v_.js","/assets/HubTaskDetail-lrG6fY7V.js","/assets/HubTasks-LKmd6vJf.js","/assets/IdleCell-CV_FZCF_.js","/assets/IdleOwners-Cbtbad2K.js","/assets/IdleSolutions-CyPXAkUj.js","/assets/KPICard-DSaIkgcs.js","/assets/Kaizen-BLtwsD_f.js","/assets/Kelish-MQKH4WBF.js","/assets/Kitchen-6217wQs7.js","/assets/KpiBits-Bh45vFOh.js","/assets/KpiDeltaCard-BSC5ZTNF.js","/assets/KruAudits-Drh8ZcnA.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-B_kLPnEr.js","/assets/Layout-J9LJF7RQ.js","/assets/LeaderAppeal-B9PyUXRE.js","/assets/LeaderDailyTasks-1NwWQCw9.js","/assets/LeaderDayReport-RdXFMqBC.js","/assets/LeaderNotCounting-BU2t9SVL.js","/assets/LeaderTasksAdmin-BL1XRK0w.js","/assets/LeaderUnitReport-iR3qFIGe.js","/assets/Leaderboard-DJ-S3PZN.js","/assets/Leaders-ChMQL3Es.js","/assets/LeadersKpi-CylqRbDv.js","/assets/Lightbox-sA-4krEK.js","/assets/LiveOverview-meXKyYKS.js","/assets/Login-Dk2K-mGU.js","/assets/Logs-BOCzWkTE.js","/assets/LostWorkers-DiheNRMn.js","/assets/Meter-XiVwyoK-.js","/assets/NotFound-CVcpzcp3.js","/assets/Notifications-C4uGVCas.js","/assets/NotionTasks-DJZkPSsh.js","/assets/NotionTrackerSettings-DrkjKOti.js","/assets/Ontime-Q8l-aukf.js","/assets/OrgChart-BQn9dHbX.js","/assets/Ovens-C8-nj7bC.js","/assets/OvensSettings-AAAWgDwS.js","/assets/Overview-CT0cIGk5.js","/assets/OwnerChip-Cmj-CQ1O.js","/assets/Pagination-BZoNl2a5.js","/assets/People-DCZw9N-N.js","/assets/PerenaladkaFactTable-CLw2S4Zz.js","/assets/Permissions-tcr7mF4p.js","/assets/PersonCard-Dyk3LRvN.js","/assets/PersonTile-DWfRC63x.js","/assets/PlanFulfillment-BhivS8Di.js","/assets/Production-C7b1wy_h.js","/assets/ProductionUpload-CFJ3oMgB.js","/assets/Profile-C1YPBy4c.js","/assets/ProfileAvatar-BePu5xYq.js","/assets/ProfilesManagement--YKSVkFL.js","/assets/ProofCamera-COPpL_I7.js","/assets/ProofPhoto-DfpH18uf.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-CTwYwAii.js","/assets/RawRows-DdLMSnAH.js","/assets/Reports-U69qjDLO.js","/assets/RequestStateChip-CBrGcYy9.js","/assets/RichTextEditor-DG4dOW4Y.js","/assets/RoundTimes-BwuwToz9.js","/assets/SaveState-Dn-0v5vi.js","/assets/SdPanelSettings-D8XX_z1p.js","/assets/SearchInput-CbXbOZs7.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-C3oO3kQf.js","/assets/ShiftDaily-DXi12KkN.js","/assets/ShiftTimes-DBTZvIwz.js","/assets/SkuDetails-DebCx3tn.js","/assets/SkuHistory-Bqs1GYsL.js","/assets/Skus-CYDe1wDU.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-ByELFHrf.js","/assets/Staff-BPaLH6Os.js","/assets/StaffListAtCheck-C4wONsYd.js","/assets/StatusBadge-CcNp_Kcd.js","/assets/StatusBandsModal-QhFWDk50.js","/assets/TargetGoal-DG-4DmmG.js","/assets/Targets-CecBQDui.js","/assets/TaskerResults-CCrWIpYX.js","/assets/TaskerSettings-DdozOsxy.js","/assets/Tasks-BdkS6WLU.js","/assets/TechAnalytics-DTv4QALO.js","/assets/TechArchive-Dpgn-75J.js","/assets/TechCells-gRKZnJDf.js","/assets/TechEntry-BTMswNKr.js","/assets/TechJournal-7sJs3zfF.js","/assets/TechProblems-hjQQEuhb.js","/assets/TechReport-Ct3w_jC6.js","/assets/TechRooms-uCQqupKd.js","/assets/TechStandards-CvtEHI96.js","/assets/TelegramClaude-CKGbX0-B.js","/assets/TestProfiles-C0GLFakI.js","/assets/TgProfile-DvT0eAU4.js","/assets/TimeWheelPicker-lLiUQeF6.js","/assets/Tooltip-BJeYxUrB.js","/assets/TranslationsEditor-DZ-_B6Eb.js","/assets/TrelloAnalytics-CDPhwF50.js","/assets/TrelloSettings-B7vS-DAL.js","/assets/TrendChart-B0431quk.js","/assets/TripleSpeedometer-Cboikk6X.js","/assets/Trudoyomkost-ChLXM3gW.js","/assets/UploadDropzone-C1W4M8B_.js","/assets/UsersActivity-ClyAXWXw.js","/assets/UsersManagement-X9w7zXcP.js","/assets/VerifixPage-Dz_EIz9f.js","/assets/VerifixParity-DUFYE3o3.js","/assets/VfxApiMap-7a38JlYM.js","/assets/VfxDictionaries-D7lQdi13.js","/assets/VfxEmployees-DndQHgiW.js","/assets/VfxHrMoves-CocjQxhB.js","/assets/VfxJobs-B1XUJvrb.js","/assets/VfxPhoto-CXV-jvCl.js","/assets/VfxShifts-Ceq4hH66.js","/assets/VfxState-CiV_JHss.js","/assets/VfxTimebooks-BX2fT3II.js","/assets/VfxTimesheet-D4Y2EJ9Z.js","/assets/WatchProgress-BkdIWtZ-.js","/assets/WebLogin-aAAc9FPp.js","/assets/WeightsEditor-Dl7xPREY.js","/assets/WorkersAttendance-CB2oBa0G.js","/assets/WorkersComposition-BOQSEsuh.js","/assets/WorkersMovements-C2bvkj0f.js","/assets/WorkersPage-4g9m4KbU.js","/assets/Zagruzka-BmardA2o.js","/assets/ZagruzkaCell-BYz2i3sf.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CA4wmCug.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-BUFJ2hM3.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CbcQQXtF.js","/assets/attest-U3cnQwlo.jpg","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CxicX4_8.js","/assets/broadcastTree-Sbte6ikj.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-B4-Brkcq.js","/assets/cellMoveRefusal-DVed6wVF.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-ByXKyi42.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BboaXGCv.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CpZASF5G.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DEAy8OxE.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DlZbASUs.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-D2adW-Z0.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-DH03nYpG.js","/assets/index-TE5SFyqZ.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BZ6UQduq.js","/assets/kundalik-kaizen-TRq12tHn.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Deg2NwtW.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CB2IxHOH.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-1vZR3Ilj.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Dafsk4mk.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-krckrG1D.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-C2vssBcg.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DZkXZDbk.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-61nbrI49.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-Bkj_-rto.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-B8rLn3_W.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DWZfYVl3.js","/assets/useMutation-k_mf85Cz.js","/assets/useOpenParam-Brt42qCX.js","/assets/useStatusBands-DFT6VhFO.js","/assets/useUrlScope-ClkvEYrd.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-BnvVJ4DW.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-DY0vikp7.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BUhlPqZS.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-wbJY8-ou.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-B00f4TxK.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
