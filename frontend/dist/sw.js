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

const BUILD = "2026-12-15T04:18:42.842Z";
const PRECACHE = ["/","/assets/AdminPage-C0tTSZnK.js","/assets/AdminTabs-B1w1G4Fy.js","/assets/AiKeys-BmNU5TP9.js","/assets/AnalysisBoard-c5Em6w1M.js","/assets/ApiAccess-DOkCrunl.js","/assets/AppLauncher-CLAQeBCZ.js","/assets/Arc-6o61v54o.js","/assets/Assessment-BZgUD4AC.js","/assets/AssessmentGrade-BSc6DOmH.js","/assets/AssessmentList-C9EW5X-g.js","/assets/Assistant-BIZwXI3G.js","/assets/AttendanceCleanup-BOiHa4o-.js","/assets/AttendanceUpload-BTXOTMcn.js","/assets/AuditTable-BS6VfwaN.js","/assets/Audits-CWBbPI3r.js","/assets/BolimsModal-SCYD9HYJ.js","/assets/Brak-nyI3YsAe.js","/assets/BrigadirProfile-w8DXxilf.js","/assets/BrigadirsKpi-fAKp6WHY.js","/assets/Broadcast-D84bNltv.js","/assets/BroadcastReceivers-B1l66tvc.js","/assets/BroadcastRecord-BClFEK2F.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-DEGPcjnq.js","/assets/CategoryLegendModal-BVVL_HuU.js","/assets/CellConcerns-DW6ySgOJ.js","/assets/CellDetails-AsxL5gfB.js","/assets/CellFormModal-WkXOj0gQ.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-CNHAGqKp.js","/assets/Cells-CryKw0LC.js","/assets/ColumnFilter-B2WhAyL3.js","/assets/ColumnsPicker-F51C2o4c.js","/assets/CommentsModal-CyLlh_t6.js","/assets/ComparisonTable-CIhPnp53.js","/assets/Concerns-C5By9n35.js","/assets/ConcernsPieces-M5K8hA9V.js","/assets/ContainerBolims-CRdodIXJ.js","/assets/ContainerFlow-Dpkd7XVc.js","/assets/ContainerTotalsCard-CfkQaihY.js","/assets/Containers-CyuC8SVy.js","/assets/CountStepper-B3thbuFX.js","/assets/Daily-CeWE12La.js","/assets/DataSources-C_QYDFAG.js","/assets/DataTable-BZ2MUFk0.js","/assets/DateRangePicker-DHNajEl2.js","/assets/DayReportView-CwD7ECi8.js","/assets/DayStepper-Wboz1xET.js","/assets/DayStrip-BA0AYTyQ.js","/assets/DbBackup-DmYPpBwN.js","/assets/Defects-ZP_EK3OD.js","/assets/DemoWorld-CEcGXgCU.js","/assets/DifferenceBreakdown-CGiu9pCB.js","/assets/DocAudit-oGa5tB4f.js","/assets/DoneNoteModal-CA8M1Szz.js","/assets/Downtime-D7GWbrVl.js","/assets/Education-B2Zhua7j.js","/assets/EducationGuide-CI4KjoQ5.js","/assets/EducationLesson-BTtrpB2S.js","/assets/EmptyState-BXcQw0pz.js","/assets/Equipment-hDTrMbqk.js","/assets/EquipmentClean-D8J2D5cv.js","/assets/Exam-3Q6tCEEO.js","/assets/ExamAdmin-8JWj8ew0.js","/assets/Factories-Bc8Tfimx.js","/assets/FactorySelect-mTy8gUk8.js","/assets/Gamification-BnlHVt2q.js","/assets/GroupBadge-CVy-ilCS.js","/assets/HeatmapChart-NNxARzuk.js","/assets/HourlyContainers-Z1dsy2Y9.js","/assets/HubSettings-BzDNuHj6.js","/assets/HubTaskDetail-CUafPvWu.js","/assets/HubTasks-BnCv8d-E.js","/assets/IdleCell-hHF6dGzD.js","/assets/IdleOwners-DJHJh59_.js","/assets/IdleSolutions-r4mAlnjy.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-LWBVhPXx.js","/assets/Kelish-Dl5b7Tn7.js","/assets/Kitchen-DAAMPQ1d.js","/assets/KpiBits-CLKeAUSe.js","/assets/KpiDeltaCard-BSBlE7rO.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-Bhzg3PKT.js","/assets/Layout-CHE99MiT.js","/assets/LeaderAppeal-Bpke20oC.js","/assets/LeaderDailyTasks-Bp1KeSOh.js","/assets/LeaderDayReport-CXHvkj_a.js","/assets/LeaderNotCounting-D0iDX-tP.js","/assets/LeaderTasksAdmin-DG979MIT.js","/assets/LeaderUnitReport-Iz3-LdqO.js","/assets/Leaderboard-1uSoTr7E.js","/assets/Leaders-CuqStm5d.js","/assets/LeadersKpi-DjxQtqF8.js","/assets/Lightbox-BgQcGmpr.js","/assets/LiveOverview-DV32QaJD.js","/assets/Login-D6Q_LnaX.js","/assets/Logs-Dk0CeNCv.js","/assets/LostWorkers-ICxPCvpl.js","/assets/Meter-g7lAWBj3.js","/assets/NotFound-CsUEIviS.js","/assets/Notifications-Cq82s4Qt.js","/assets/NotionTasks-D3ATRR7s.js","/assets/NotionTrackerSettings-Dsj0x3TJ.js","/assets/Ontime-B8eHZHf5.js","/assets/OrgChart-Bqis0jhK.js","/assets/Ovens-Bgo4ekN_.js","/assets/OvensSettings-CF7CGyXa.js","/assets/Overview-Cpt8PB79.js","/assets/OwnerChip-C9k2sdWa.js","/assets/Pagination-BRfe1E9j.js","/assets/People-EpYJoPEz.js","/assets/PerenaladkaFactTable-Uo6W9EYy.js","/assets/Permissions-DMiAPww7.js","/assets/PersonCard-CWQyeJ5l.js","/assets/PersonTile-CRhij5td.js","/assets/PlanFulfillment-CfpoLMR_.js","/assets/Production-DtUJovZK.js","/assets/ProductionUpload-DEin72bM.js","/assets/Profile-B-LHoLQW.js","/assets/ProfileAvatar-gDV3LOww.js","/assets/ProfilesManagement-CSB99ekU.js","/assets/ProofCamera-nozdSdGg.js","/assets/ProofPhoto-C0X3Rbn7.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-DoJp8WhS.js","/assets/RawRows-Cg8CHJLy.js","/assets/Reports-DDRKC-tE.js","/assets/RequestStateChip-DzHZsNON.js","/assets/RichTextEditor-CQyGw1_c.js","/assets/SaveState-CUbDdAE3.js","/assets/SdPanelSettings-DsqZ4I0e.js","/assets/SearchInput-CCiOV7Fe.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-t7jHWeVc.js","/assets/ShiftDaily-DH7pz5N9.js","/assets/ShiftTimes-BChSYFKM.js","/assets/SkuDetails-D46MxdZl.js","/assets/SkuHistory-Bi6FM30_.js","/assets/Skus-Dzgo2SJU.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BKKLr_Rk.js","/assets/Staff-BIljaxq2.js","/assets/StaffListAtCheck-BRSyXvzZ.js","/assets/StatusBadge-C7TEhhyC.js","/assets/StatusBandsModal-2pFtqmpK.js","/assets/TargetGoal-C-NFbXLt.js","/assets/Targets-BEZKfHGK.js","/assets/TaskerResults-ZjxkxbcD.js","/assets/TaskerSettings-DCwLatWn.js","/assets/Tasks-CdHpfNYs.js","/assets/TechAnalytics-YQNikZpt.js","/assets/TechArchive-NALG4aXU.js","/assets/TechCells-hY_pBbz1.js","/assets/TechEntry-BXzbpQrx.js","/assets/TechJournal-CiDfWoqF.js","/assets/TechProblems-C3XaEmXj.js","/assets/TechReport-B1bWCji6.js","/assets/TechStandards-CgbFNV4H.js","/assets/TgProfile-Dxg6rwpn.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-DxfPG1N6.js","/assets/TrelloAnalytics-hd32-Spy.js","/assets/TrelloSettings-Bo6YnP1m.js","/assets/TrendChart-Ch21bZ8f.js","/assets/TripleSpeedometer-CrgvdvH_.js","/assets/Trudoyomkost-kNL-uDNg.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-Cj6d8ETF.js","/assets/UsersManagement-DZSUh8w3.js","/assets/VerifixPage-CMaxRJ9n.js","/assets/VerifixParity-CJN3BWH0.js","/assets/VfxApiMap-tGLLHDBk.js","/assets/VfxDictionaries-C-8-0vH-.js","/assets/VfxEmployees-DzgEo705.js","/assets/VfxHrMoves-u-a8Wt7I.js","/assets/VfxJobs-Blr18jHx.js","/assets/VfxPhoto-7AFMkggK.js","/assets/VfxShifts-BdsVZbuL.js","/assets/VfxState-D_Az9keK.js","/assets/VfxTimebooks-8ZHOWTbY.js","/assets/VfxTimesheet-DVBuIGlp.js","/assets/WatchProgress-CY8KFn7R.js","/assets/WebLogin-Buznzl9j.js","/assets/WeightsEditor-BQze2SLl.js","/assets/WorkersAttendance-DHMfaRV6.js","/assets/WorkersComposition-Bd6fERHx.js","/assets/WorkersMovements-BuwBUZlh.js","/assets/WorkersPage-Bi49fxop.js","/assets/Zagruzka-C0Ix7mKX.js","/assets/ZagruzkaCell-Cs4Y7duh.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-D_AAXeMv.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-BOOvv9d0.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CcyaFO4I.js","/assets/broadcastTree-G9DMDflQ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Dhj7fs1P.js","/assets/cellMoveRefusal-OhY4p57I.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-B6mZM9dV.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CSYHMQVq.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Clwh8UTk.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-BsKsoK4h.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-XRKyqcoG.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-QpiTz5jg.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CDMLxQ1d.js","/assets/hubTasksShared-BQn99djz.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-BSUi-ZhB.css","/assets/index-D9IWRR3Y.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BjRgNfdi.js","/assets/kundalik-kaizen-CfBkXq_4.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Dlh4tbKU.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-BudFSglU.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CkmQr8Sz.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CpFWEj9H.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-C2M0pFG_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DoLogy0r.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CCt3ZchJ.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-DBNtd3Ah.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CkJ3z8W-.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CmqOKVSQ.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DKmBDFYt.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Bob3m0fZ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-zInnQv8f.js","/assets/useMutation-lURxEqV4.js","/assets/useOpenParam-CvngvcZ4.js","/assets/useStatusBands-B8WDRjst.js","/assets/useUrlScope-DgimB27i.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DWrtWHhl.js","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CmCMZ68k.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-BfxIm9kf.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-Bld5yqRf.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CK1O3vqg.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-Dika9GZp.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-B7nSHbtc.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-2VkeIgFU.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-CnuANJjQ.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
