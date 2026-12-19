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

const BUILD = "2026-12-19T05:32:59.826Z";
const PRECACHE = ["/","/assets/AdminPage-D5joEPEa.js","/assets/AdminTabs-DxK8rg-a.js","/assets/AiKeys-DzA2NGKv.js","/assets/AnalysisBoard-eMWu2cL7.js","/assets/ApiAccess-C0WpZ26H.js","/assets/AppLauncher-jgRcxGwK.js","/assets/Arc-g9h8Bkub.js","/assets/Assessment-CTn2jxAt.js","/assets/AssessmentGrade-DVtZvCL7.js","/assets/AssessmentList-2V1JPG-e.js","/assets/Assistant-DDSVSCKk.js","/assets/AttendanceCleanup-Dzh7gcQa.js","/assets/AttendanceUpload-oCuHb6px.js","/assets/AuditPhotos-CnZJa8Lp.js","/assets/AuditTable-D2wzSSfI.js","/assets/Audits-DrD7ISvQ.js","/assets/BackButton-BJ3oh9Eg.js","/assets/BoardHero-BwMncAvm.js","/assets/BolimsModal-BZfVhBe9.js","/assets/Brak-DmX-N7IG.js","/assets/BrigadirProfile-D0TPz74C.js","/assets/BrigadirsKpi-B-d-14HW.js","/assets/Broadcast-BvqCe3Oy.js","/assets/BroadcastReceivers-BNtEDZsw.js","/assets/BroadcastRecord-Chs8Fx5Y.js","/assets/CatLockNotice--x_jdJdI.js","/assets/CategoryLegendModal-D_IIEfAa.js","/assets/CellConcerns-CzioSJBD.js","/assets/CellDetails-jE1MwCo-.js","/assets/CellFormModal-Cr0iyKz0.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-xamw0-Yq.js","/assets/Cells-LOUQTb_Y.js","/assets/ColumnFilter-Dp7U2fQD.js","/assets/ColumnsPicker-CdS7OFih.js","/assets/CommentsModal-CrvX0NbP.js","/assets/ComparisonTable-BYbBz222.js","/assets/Concerns-Dpjo6Umv.js","/assets/ConcernsPieces-CXfWvrPo.js","/assets/ConnectClaude-BKMivjll.js","/assets/ContainerBolims-dgno9Rtj.js","/assets/ContainerFlow-1nkRgwie.js","/assets/ContainerTotalsCard-Dt0s_9_o.js","/assets/Containers-Dg7gN2Dj.js","/assets/CountStepper-SP5teSOg.js","/assets/Daily-DELhpfTB.js","/assets/DataSources-wUj25rnj.js","/assets/DataTable-sBpt4G4l.js","/assets/DateRangePicker-C0ZbHoST.js","/assets/DayReportView-ofqnmxCE.js","/assets/DayStepper-CQALSecB.js","/assets/DayStrip-CaEFKALO.js","/assets/DbBackup-DNdLJX6A.js","/assets/Defects-DE3jDGg6.js","/assets/DifferenceBreakdown-WWgtZ0ON.js","/assets/DocAudit-B0P9DQq7.js","/assets/DoneNoteModal-DSgPOmB1.js","/assets/Downtime-kX5svwLG.js","/assets/Education-CItCeQd5.js","/assets/EducationGuide-CYoX0sQw.js","/assets/EducationLesson-Bysq_I8w.js","/assets/EmptyState-COugIX4_.js","/assets/Equipment-Bhp-l2CR.js","/assets/EquipmentClean-CYcgj9ap.js","/assets/Exam-CwxweFRN.js","/assets/ExamAdmin-DbssbrGb.js","/assets/Factories-ByPr9KRq.js","/assets/FactorySelect-DjCQlIU9.js","/assets/Gamification-DlfGXWbm.js","/assets/GroupBadge-C88DZ47W.js","/assets/HeatmapChart-De7lkn8L.js","/assets/HourlyContainers-Bq0P4Kph.js","/assets/HubSettings-DIf-WyoW.js","/assets/HubTaskDetail-PeBc6lax.js","/assets/HubTasks-Cka3DPPW.js","/assets/IdleCell-CAhZlXAI.js","/assets/IdleOwners-DIIeeLMP.js","/assets/IdleSolutions-DuUF9KxM.js","/assets/KPICard-WbLFSzPW.js","/assets/Kaizen-DAvmgH5W.js","/assets/Kelish-CkYsslMs.js","/assets/Kitchen-Djhw8VZR.js","/assets/KpiBits-ioS9sKMC.js","/assets/KpiDeltaCard-BrBe0Bag.js","/assets/KruAudits-Vu75LqU5.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-BAAVhAUA.js","/assets/Layout-B-q-Mlok.js","/assets/LeaderAppeal-CyOccKzC.js","/assets/LeaderDailyTasks-LnoBrCPM.js","/assets/LeaderDayReport-DiPs5LWK.js","/assets/LeaderNotCounting-CYkClcCe.js","/assets/LeaderTasksAdmin-Dd26vl1L.js","/assets/LeaderUnitReport-Cr4MntUz.js","/assets/Leaderboard-duCxgiHm.js","/assets/Leaders-Is9FybBL.js","/assets/LeadersKpi-DRZoLW2t.js","/assets/Lightbox-DpBd8a6G.js","/assets/LiveOverview-DbxUhpj2.js","/assets/Login-DK2HiZyA.js","/assets/Logs-CxFZrGR7.js","/assets/LostWorkers-BZLcnigA.js","/assets/Meter-CPefj8Ec.js","/assets/NotFound-76UKEOyL.js","/assets/Notifications-t_shCftM.js","/assets/NotionTasks-DeR6TtQ-.js","/assets/NotionTrackerSettings-C2S_E3zX.js","/assets/Ontime-dJXoBt3s.js","/assets/OrgChart-mUoq4KBm.js","/assets/Ovens-CvTtR7Vw.js","/assets/OvensSettings-BtgfPZtB.js","/assets/Overview-Cy6_Ob05.js","/assets/OwnerChip-Dy74kOBh.js","/assets/Pagination-BmRDWQxB.js","/assets/People-B-xjxuJS.js","/assets/PerenaladkaFactTable-BvEA-AcD.js","/assets/Permissions-B0U-2JFr.js","/assets/PersonCard-CCmCPKQX.js","/assets/PersonTile-Q1ajQl0l.js","/assets/PlanFulfillment-EO0qNESA.js","/assets/Production-CoDHLMox.js","/assets/ProductionUpload-COLjCIi1.js","/assets/Profile-KxbZZEVd.js","/assets/ProfileAvatar-DLAD2dJQ.js","/assets/ProfilesManagement-Pqvt7nyM.js","/assets/ProofCamera-BKGaeRXa.js","/assets/ProofPhoto-DamA3WYD.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-CSQBXydM.js","/assets/RawRows-13-fbMY0.js","/assets/Reports-DkO1NPec.js","/assets/RequestStateChip-CjF4A-ZC.js","/assets/RichTextEditor-B3WFjpMx.js","/assets/RoundTimes-CDFWKC3B.js","/assets/SaveState-CvonqNxM.js","/assets/SdPanelSettings-Cu5Hsez2.js","/assets/SearchInput-CA9hoh2w.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DHQev3j0.js","/assets/ShiftDaily-CNiAozyT.js","/assets/ShiftTimes-DTY2sr6x.js","/assets/SkuDetails-tQZomJmp.js","/assets/SkuHistory-BF9DWj5M.js","/assets/Skus-UtOho1VF.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-BxzfKztk.js","/assets/Staff-BjUgXgwO.js","/assets/StaffListAtCheck-52k7xXMe.js","/assets/StatusBadge-DEiLVECX.js","/assets/StatusBandsModal-B0eUdx5H.js","/assets/TargetGoal-CkcLivOM.js","/assets/Targets-DrD28p-g.js","/assets/TaskerResults-Cn4_Czjl.js","/assets/TaskerSettings-Df9ouCP0.js","/assets/Tasks-BK_IYM4y.js","/assets/TechAnalytics-CZFVgj1L.js","/assets/TechArchive-SdbHcqhk.js","/assets/TechCells-Ea5lMTgg.js","/assets/TechEntry-BRS3liVn.js","/assets/TechJournal-L3jDmB0G.js","/assets/TechProblems-DgR8U1hi.js","/assets/TechReport-UOrGC1zh.js","/assets/TechRooms-DJifjADJ.js","/assets/TechStandards-BRMHLLs6.js","/assets/TelegramClaude-CpSxWgmy.js","/assets/TestProfiles-Dv_Wu_wW.js","/assets/TgProfile-DGI5_wE8.js","/assets/TimeWheelPicker-DRTr0lCK.js","/assets/Tooltip-Bl8d5J_R.js","/assets/TranslationsEditor-CsoqitIM.js","/assets/TrelloAnalytics-C2dK6v8y.js","/assets/TrelloSettings-B5CKy8xU.js","/assets/TrendChart-CpX0aGHb.js","/assets/TripleSpeedometer-YPRYaqoG.js","/assets/Trudoyomkost-BHWrQL4H.js","/assets/UploadDropzone-BAAFaedQ.js","/assets/UsersActivity-BiiI-PLS.js","/assets/UsersManagement-5ZnamuT-.js","/assets/VerifixPage-D4vjwPvI.js","/assets/VerifixParity-1ckug21-.js","/assets/VfxApiMap-q16O49TF.js","/assets/VfxDictionaries-BI65QJY3.js","/assets/VfxEmployees-Ov_53Wzi.js","/assets/VfxHrMoves-htvyWSSm.js","/assets/VfxJobs-BSrLP_kw.js","/assets/VfxPhoto-D5Xs6q4p.js","/assets/VfxShifts-gXNmJJZI.js","/assets/VfxState-RvIG1NZ_.js","/assets/VfxTimebooks-CpK08RmX.js","/assets/VfxTimesheet-CyUIg7jC.js","/assets/WatchProgress-CE1ZOaDQ.js","/assets/WebLogin-XyM-Ob0-.js","/assets/WeightsEditor-BRnmzhMU.js","/assets/WorkersAttendance-CRUtdt2g.js","/assets/WorkersComposition-h-4AnHN3.js","/assets/WorkersMovements-BGo_2n09.js","/assets/WorkersPage-BJNCYcTP.js","/assets/Zagruzka-CTt3BYno.js","/assets/ZagruzkaCell-DoItsPG-.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DdJoYVCd.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-ggceSH3r.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-COW2aHFi.js","/assets/attest-U3cnQwlo.jpg","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CY1gc3DE.js","/assets/broadcastTree-ImdJGNde.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-aTR3YtDe.js","/assets/cellMoveRefusal-DE8Vu2j2.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-BH90_hvD.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DFzbAZD9.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-D4KEIhAm.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-C13TCyZo.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-B5V4pKDb.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-DihaBiBM.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-B4Gpah85.js","/assets/index-D230MvDd.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-Dc6NU8t4.js","/assets/kundalik-kaizen-CVQvJdmX.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CGE58tfy.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-B6tBntJL.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-1vZR3Ilj.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-rz7FA9Vq.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-D4ygmxuK.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Czb2X_Gh.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CAL8K94M.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-LnP8TOaR.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-D_O9gTTP.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CX8cIo50.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DmKYCAJ-.js","/assets/useMutation-DfQrExEl.js","/assets/useOpenParam-DVUlxcQK.js","/assets/useStatusBands-aCce5Q3t.js","/assets/useUrlScope-BZYnw3rk.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-tFhmcAHx.js","/assets/uz_cyrl-BXQwlMHv.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-DmZ9sRxG.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BKAezho0.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-kFEeRfPY.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
