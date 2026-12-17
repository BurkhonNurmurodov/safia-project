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

const BUILD = "2026-12-17T05:00:04.114Z";
const PRECACHE = ["/","/assets/AdminPage-CyWMZWK1.js","/assets/AdminTabs-BvnWjMLl.js","/assets/AiKeys-DZmwCEQr.js","/assets/AnalysisBoard-ByFBd93_.js","/assets/ApiAccess-CF90TeVz.js","/assets/AppLauncher-CzBPmg0p.js","/assets/Arc-DEMfjOOI.js","/assets/Assessment-C61OkdWk.js","/assets/AssessmentGrade-Br0P05vX.js","/assets/AssessmentList-BhjtSYav.js","/assets/Assistant-zwnGNty7.js","/assets/AttendanceCleanup-DAc8udcu.js","/assets/AttendanceUpload-BFLhX_2M.js","/assets/AuditPhotos-B0howVwH.js","/assets/AuditTable-CLK-QxKk.js","/assets/Audits-FLc7p8sB.js","/assets/BackButton-T7GLDd3t.js","/assets/BoardHero-D6Kc9DQI.js","/assets/BolimsModal-DiEhwAsf.js","/assets/Brak-CT4nIFh7.js","/assets/BrigadirProfile-DEzJxt78.js","/assets/BrigadirsKpi-D65VO1DY.js","/assets/Broadcast-SnVRvW9q.js","/assets/BroadcastReceivers-BD-98n4l.js","/assets/BroadcastRecord-DFIHI3UP.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-DgOC1k1q.js","/assets/CategoryLegendModal-DvZGk02F.js","/assets/CellConcerns-DhnUvbeY.js","/assets/CellDetails-DppK8Fl6.js","/assets/CellFormModal-DqXEkJYD.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-BvO40Dru.js","/assets/Cells-DFe08wSf.js","/assets/ColumnFilter-soS1BL7U.js","/assets/ColumnsPicker-BpyZLjHE.js","/assets/CommentsModal-D6V714Vy.js","/assets/ComparisonTable-BuK5SPF8.js","/assets/Concerns-DriuYiGq.js","/assets/ConcernsPieces-DdzGMfP2.js","/assets/ContainerBolims-D_K9u61q.js","/assets/ContainerFlow-CSmdwN8D.js","/assets/ContainerTotalsCard-DkA15kfL.js","/assets/Containers-wYUsvmuK.js","/assets/CountStepper-HMYyyV9w.js","/assets/Daily-BvRkK1wX.js","/assets/DataSources-CXQtPBLl.js","/assets/DataTable-B50XzTnk.js","/assets/DateRangePicker-Bm-kKxeK.js","/assets/DayReportView-BJkF5iTQ.js","/assets/DayStepper-BLUwd725.js","/assets/DayStrip-C-2vcIcR.js","/assets/DbBackup-DtZ-WYRu.js","/assets/Defects-CGc123BT.js","/assets/DemoWorld-BrmToazZ.js","/assets/DifferenceBreakdown-DpOsfjzv.js","/assets/DocAudit-BL2oYAG1.js","/assets/DoneNoteModal-CJ5F4XNP.js","/assets/Downtime-i0CRtPt6.js","/assets/Education-Dlfp65px.js","/assets/EducationGuide-C5L8fjfp.js","/assets/EducationLesson-CyOsjmcb.js","/assets/EmptyState-BVCccTES.js","/assets/Equipment-nEXu7p4U.js","/assets/EquipmentClean-CKm8h63F.js","/assets/Exam-tVVx163u.js","/assets/ExamAdmin-O9JV4b_g.js","/assets/Factories-DTC5mc37.js","/assets/FactorySelect-P1BC75eI.js","/assets/Gamification-CjSofLvk.js","/assets/GroupBadge-CJP_366L.js","/assets/HeatmapChart-Dt5pfSFt.js","/assets/HourlyContainers-C4Dc8SMh.js","/assets/HubSettings-7CIpA1HQ.js","/assets/HubTaskDetail-BK58A_sj.js","/assets/HubTasks-na2dgw5P.js","/assets/IdleCell-D21WCfZs.js","/assets/IdleOwners-DG6n-3r7.js","/assets/IdleSolutions-BgW2zksW.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-2-qTFr99.js","/assets/Kelish-B1K9U5Lh.js","/assets/Kitchen-CbA7wANv.js","/assets/KpiBits-C4cs48OH.js","/assets/KpiDeltaCard-IzGBbRWT.js","/assets/KruAudits-g8Cepty1.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput--rjNuaET.js","/assets/Layout-D4W1haDk.js","/assets/LeaderAppeal-vVQk8nEs.js","/assets/LeaderDailyTasks-BpAJwWdr.js","/assets/LeaderDayReport-BuVt5FPy.js","/assets/LeaderNotCounting-BJHw82Zd.js","/assets/LeaderTasksAdmin-B_E6rIsF.js","/assets/LeaderUnitReport-5NvBq9Ag.js","/assets/Leaderboard-DFd51Q2E.js","/assets/Leaders-4GaReKWp.js","/assets/LeadersKpi-nOPEM9Hr.js","/assets/Lightbox-EqyJNoA4.js","/assets/LiveOverview-D_3r4imd.js","/assets/Login-Cuh6RIEg.js","/assets/Logs-BT5DeRlA.js","/assets/LostWorkers-g5KFx38l.js","/assets/Meter-MnN3fTbh.js","/assets/NotFound-DZjKgEA3.js","/assets/Notifications-Bk7Kvvi-.js","/assets/NotionTasks-CmyQDT9B.js","/assets/NotionTrackerSettings-BsDRqH3V.js","/assets/Ontime-B8l2HHHo.js","/assets/OrgChart-D33hctNV.js","/assets/Ovens-lArBiunN.js","/assets/OvensSettings-D9qaiqbh.js","/assets/Overview-DfnKqz5W.js","/assets/OwnerChip-C3yOO3WG.js","/assets/Pagination-CfxupUqT.js","/assets/People-CUZV5mcg.js","/assets/PerenaladkaFactTable-CVjtubs5.js","/assets/Permissions-7fJ_sl9P.js","/assets/PersonCard-DCJuN49u.js","/assets/PersonTile-C0MHJvPy.js","/assets/PlanFulfillment-Z6__j0Rk.js","/assets/Production-DQZEAOri.js","/assets/ProductionUpload-DmxnPRiE.js","/assets/Profile-0bY5PFWo.js","/assets/ProfileAvatar-Cgyage2K.js","/assets/ProfilesManagement-C5rwot4b.js","/assets/ProofCamera-BpxSu8-R.js","/assets/ProofPhoto-g9-AmTL2.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-CMp5c1FU.js","/assets/RawRows-CO8Gj-4R.js","/assets/Reports-BnJBhPH-.js","/assets/RequestStateChip-D3g0XVzJ.js","/assets/RichTextEditor-DZJXe_Ev.js","/assets/RoundTimes-CMOSutMn.js","/assets/SaveState-C4yjRSBG.js","/assets/SdPanelSettings-DGb2dEcH.js","/assets/SearchInput-DS8EayK1.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-l-bQy-d5.js","/assets/ShiftDaily-ywh6ErV5.js","/assets/ShiftTimes-DXQqx6ck.js","/assets/SkuDetails-DP_gHLAM.js","/assets/SkuHistory-o5FK3RLO.js","/assets/Skus-e3evdKKy.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-CNCMSxJu.js","/assets/Staff-CqKy_J7x.js","/assets/StaffListAtCheck-Drm7_K8c.js","/assets/StatusBadge-BiSz3GAo.js","/assets/StatusBandsModal-D8SjzxmB.js","/assets/TargetGoal-BlbZS5bE.js","/assets/Targets-DW6tPCZh.js","/assets/TaskerResults-DchUtbfn.js","/assets/TaskerSettings-AH7ellCP.js","/assets/Tasks-O2b3Iv4b.js","/assets/TechAnalytics-CJWcwEpm.js","/assets/TechArchive-DmsHq9lk.js","/assets/TechCells-CMr87fOb.js","/assets/TechEntry-DpWyJGPp.js","/assets/TechJournal-C6OPYS9j.js","/assets/TechProblems-CmeE400Y.js","/assets/TechReport-Cv58uxP2.js","/assets/TechRooms-2bUTEmbo.js","/assets/TechStandards-BeZ5t-tl.js","/assets/TgProfile-kHvzWyxT.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-DPGPJ6XZ.js","/assets/TrelloAnalytics-C3534cPx.js","/assets/TrelloSettings-C_cQuJvx.js","/assets/TrendChart-CvyUquiF.js","/assets/TripleSpeedometer-DJmMtDG2.js","/assets/Trudoyomkost-OH9Id94J.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-BvMD1iUs.js","/assets/UsersManagement-DpV6Cmhn.js","/assets/VerifixPage-CabmbWrQ.js","/assets/VerifixParity-D61jrdzM.js","/assets/VfxApiMap-fULX_8Gf.js","/assets/VfxDictionaries-D0auHA6G.js","/assets/VfxEmployees-DZPK2bak.js","/assets/VfxHrMoves-ChOTd85v.js","/assets/VfxJobs-CAzJvUJ7.js","/assets/VfxPhoto-d86aSIIc.js","/assets/VfxShifts-BpH1uJmL.js","/assets/VfxState-B-VLkEvf.js","/assets/VfxTimebooks-CXPjc4xC.js","/assets/VfxTimesheet-CXO_vm0p.js","/assets/WatchProgress-WjvMkg-F.js","/assets/WebLogin-BxMKHUpL.js","/assets/WeightsEditor-BamA4U0z.js","/assets/WorkersAttendance-Cv8ZoGPN.js","/assets/WorkersComposition-CO-MvJ6u.js","/assets/WorkersMovements-I7CrN0Cs.js","/assets/WorkersPage-p501vmsm.js","/assets/Zagruzka-CL1k0qN8.js","/assets/ZagruzkaCell-CUG4XEVc.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-93w6Kgai.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CtNIiagP.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BqeslxFA.js","/assets/broadcastTree-D2ui2HFX.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Dfi5NW0_.js","/assets/cellMoveRefusal-Z97sjZsK.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-RnMWFR0E.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DlOWMhha.js","/assets/en-dark-AGFEOEmC.webp","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-D07nL0zU.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-wOih72as.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-HVNHTmLA.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CZ_xxffU.js","/assets/hubTasksShared-DnBswjno.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-Bk_ecY6P.js","/assets/index-wzpuwtnY.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BOZGdK0a.js","/assets/kundalik-kaizen-C5sdbgmA.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Bu6VKi2C.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-BTpS-vo3.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-wA_nVzor.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-_n2F4_c6.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BOZfEFEs.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DRkNuIU6.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-CdtkEkJm.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-Cv1JAUtd.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DmnmDFvc.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CZ_XF-RM.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-C0h4FrKx.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-C7rxRfRB.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-C81XDNPj.js","/assets/useMutation-B6mIdrGY.js","/assets/useOpenParam-CW2YgL1S.js","/assets/useStatusBands-Bq1DI0XR.js","/assets/useUrlScope-CW62jAi4.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-CdwL89ad.js","/assets/uz-dark-BEhUJQRU.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-DRQD2KEH.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-AjBXdpRy.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-D02SXzok.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-D9hAtIr1.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-USLB9lPz.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BuvhJmHd.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-BxKBAwbD.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
