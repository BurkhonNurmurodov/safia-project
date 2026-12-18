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

const BUILD = "2026-12-18T07:20:42.407Z";
const PRECACHE = ["/","/assets/AdminPage-aLbzDK7a.js","/assets/AdminTabs-D-txQKEr.js","/assets/AiKeys-qPFirLFF.js","/assets/AnalysisBoard-DMIksRJC.js","/assets/ApiAccess-Crduaw0n.js","/assets/AppLauncher-CT4oZzmo.js","/assets/Arc-CMgSQcX2.js","/assets/Assessment-DDIOxH5_.js","/assets/AssessmentGrade-yZxTNcom.js","/assets/AssessmentList-BDiW7N8q.js","/assets/Assistant-CRkI3Vt3.js","/assets/AttendanceCleanup-Ba3X5E4E.js","/assets/AttendanceUpload-C6WPU_7d.js","/assets/AuditPhotos-BIDes55E.js","/assets/AuditTable-BQVViS9g.js","/assets/Audits-BVFTgURX.js","/assets/BackButton-De-DnaKf.js","/assets/BoardHero-Bdh_mN4X.js","/assets/BolimsModal-Dyopy_aE.js","/assets/Brak-DwKYzM-4.js","/assets/BrigadirProfile-ZAWyU5L6.js","/assets/BrigadirsKpi-C2gKtq5c.js","/assets/Broadcast-DHLoUk6b.js","/assets/BroadcastReceivers-Bpnde6kT.js","/assets/BroadcastRecord-DdD1_5ti.js","/assets/CatLockNotice-BHIEkq3R.js","/assets/CategoryLegendModal-OwI5i9fz.js","/assets/CellConcerns-Urfv-WTk.js","/assets/CellDetails-DuLJ2Q-p.js","/assets/CellFormModal-mw2OMj3U.js","/assets/CellIdent-Cav7KQFf.js","/assets/CellLink-DJ0ZC-66.js","/assets/Cells-CsP-KUb4.js","/assets/ColumnFilter-B7Rou2Ic.js","/assets/ColumnsPicker-DMX7g_W9.js","/assets/CommentsModal-iwtW2jyw.js","/assets/ComparisonTable-QFylgZf4.js","/assets/Concerns-CtqTNoF_.js","/assets/ConcernsPieces-BRM-QERQ.js","/assets/ConnectClaude-Dcg1saFa.js","/assets/ContainerBolims-DDbQBm07.js","/assets/ContainerFlow-BB2hV3oX.js","/assets/ContainerTotalsCard-D5cmOx6A.js","/assets/Containers-DvtxS9eG.js","/assets/CountStepper-CPkG-7Rj.js","/assets/Daily-BYgjpwPE.js","/assets/DataSources-D22Lm5Q9.js","/assets/DataTable-DDYs-jPT.js","/assets/DateRangePicker-Di38QdNz.js","/assets/DayReportView-m2QLYE5i.js","/assets/DayStepper-B9BkoAY_.js","/assets/DayStrip-CNrD5I7K.js","/assets/DbBackup-Cy8GoKS4.js","/assets/Defects-KnnGReL5.js","/assets/DifferenceBreakdown-RPtJITwa.js","/assets/DocAudit-CBY3lRbZ.js","/assets/DoneNoteModal-ZRrnCqcd.js","/assets/Downtime-Fa7gf0zx.js","/assets/Education-CvYBiqbz.js","/assets/EducationGuide-mpw3jknx.js","/assets/EducationLesson-BEuOaxwW.js","/assets/EmptyState-Bcp3h2Rn.js","/assets/Equipment-eohHqEYd.js","/assets/EquipmentClean-eJfle3oH.js","/assets/Exam-DwN32HLe.js","/assets/ExamAdmin-BjwFfGji.js","/assets/Factories-DgPs_ZHs.js","/assets/FactorySelect-1mhv7uMn.js","/assets/Gamification-CvPbcaIb.js","/assets/GroupBadge-D_WUFNMy.js","/assets/HeatmapChart-CkrI3osA.js","/assets/HourlyContainers-BG2-XQkm.js","/assets/HubSettings-Dbyr4W7p.js","/assets/HubTaskDetail-tU-U_7zP.js","/assets/HubTasks-8q8dafWg.js","/assets/IdleCell-D1vp4QB-.js","/assets/IdleOwners-Dap9jUmD.js","/assets/IdleSolutions-B1bAC-iw.js","/assets/KPICard-B4Jd7HSr.js","/assets/Kaizen-m3Iinvl9.js","/assets/Kelish-WnkNE-Lw.js","/assets/Kitchen-DM4nb7cR.js","/assets/KpiBits-CjJ3vhIn.js","/assets/KpiDeltaCard-CiOUSZ6H.js","/assets/KruAudits-dLzRpSLp.js","/assets/LangContext-htfxqE5K.js","/assets/LangTextInput-Ckhamsm_.js","/assets/Layout-7-zxMejt.js","/assets/LeaderAppeal-DxyfjsLp.js","/assets/LeaderDailyTasks-BZaI8AO8.js","/assets/LeaderDayReport-D2mWB2vu.js","/assets/LeaderNotCounting-DNiJ2JhC.js","/assets/LeaderTasksAdmin-DPbGIxdx.js","/assets/LeaderUnitReport-BjMn2Anc.js","/assets/Leaderboard-u7_yAmCr.js","/assets/Leaders-CJjjlDYr.js","/assets/LeadersKpi-r1OYPv85.js","/assets/Lightbox-CmBBsJVd.js","/assets/LiveOverview-DTlr_9bw.js","/assets/Login-BE9D2ltg.js","/assets/Logs-BrRTRtDV.js","/assets/LostWorkers-Bem-rvkI.js","/assets/Meter-C1K6M-lp.js","/assets/NotFound-BD-dgG7r.js","/assets/Notifications-CcKmsdSa.js","/assets/NotionTasks-iyOZtbd-.js","/assets/NotionTrackerSettings-B-3L4L8R.js","/assets/Ontime-kKPxUN3q.js","/assets/OrgChart-BicFWXJM.js","/assets/Ovens-DvHNUkUH.js","/assets/OvensSettings-D1Uz3CjB.js","/assets/Overview-CmQ4szNr.js","/assets/OwnerChip-Dhbomau8.js","/assets/Pagination-BWs_5euN.js","/assets/People-CiMtLsFg.js","/assets/PerenaladkaFactTable-DWhEZ8xJ.js","/assets/Permissions-MyP7ofBD.js","/assets/PersonCard-ER_Lwzzn.js","/assets/PersonTile-B1mssSii.js","/assets/PlanFulfillment-DPUWHxOk.js","/assets/Production-OKkNwzEN.js","/assets/ProductionUpload-G0hQwoqq.js","/assets/Profile-BLEm8Tgg.js","/assets/ProfileAvatar-D04WlZNg.js","/assets/ProfilesManagement-Cee-iyPZ.js","/assets/ProofCamera-BVF71Jt_.js","/assets/ProofPhoto-DUbuvxFI.js","/assets/QtyCell-C9_e4vwk.js","/assets/Quality-CIJsN60C.js","/assets/RawRows-De3iJrdJ.js","/assets/Reports-BxUiEqZH.js","/assets/RequestStateChip-DDayNnIO.js","/assets/RichTextEditor-O7Cz9zzf.js","/assets/RoundTimes-sYvZ7HE3.js","/assets/SaveState-BuHxE273.js","/assets/SdPanelSettings-B6_PWW4a.js","/assets/SearchInput-_Lc8L53n.js","/assets/SeasonalityHeatmap-CkedGRJ2.js","/assets/SetupTimes-Ca4IBQos.js","/assets/ShiftDaily-DSoVlyyD.js","/assets/ShiftTimes-t4qdvK5O.js","/assets/SkuDetails-BIsPBSqk.js","/assets/SkuHistory-FWB5IlN7.js","/assets/Skus-CCwyzlVS.js","/assets/SortableList-CRiDkVjQ.js","/assets/SpecialRoles-BZehaZrQ.js","/assets/Staff-CBsRfBPi.js","/assets/StaffListAtCheck-BD9Tt0VR.js","/assets/StatusBadge-D5C9J1va.js","/assets/StatusBandsModal-0G-BPZep.js","/assets/TargetGoal-DB1ULAOx.js","/assets/Targets--mrN5avK.js","/assets/TaskerResults-DufvA0Qm.js","/assets/TaskerSettings-DhWC1pNk.js","/assets/Tasks-BnAGzi19.js","/assets/TechAnalytics-CnvrK_Ue.js","/assets/TechArchive-DCIzwge6.js","/assets/TechCells-BKalEzhf.js","/assets/TechEntry-BgYNjsF9.js","/assets/TechJournal-BHR0CXzZ.js","/assets/TechProblems-BtEXO-oD.js","/assets/TechReport-DNVQe9yu.js","/assets/TechRooms-CbmzV9h7.js","/assets/TechStandards-ChCn7cAX.js","/assets/TelegramClaude-DlHQq72n.js","/assets/TestProfiles-BzRaQ6xL.js","/assets/TgProfile-hC4oA3ox.js","/assets/TimeWheelPicker-gh09LoN9.js","/assets/Tooltip-bAxoD0dp.js","/assets/TranslationsEditor-WYTdMo41.js","/assets/TrelloAnalytics-Bs1jv9QJ.js","/assets/TrelloSettings-ByJvf7wQ.js","/assets/TrendChart-BPVa8l4v.js","/assets/TripleSpeedometer-L4hq68JM.js","/assets/Trudoyomkost-DxsWH9zC.js","/assets/UploadDropzone-5Nc3k1GZ.js","/assets/UsersActivity-zNhNNkBd.js","/assets/UsersManagement-v4ZatN60.js","/assets/VerifixPage-D2sfxOg8.js","/assets/VerifixParity-CgyWoBdG.js","/assets/VfxApiMap-CjN7-Y4g.js","/assets/VfxDictionaries-ESnd6Ung.js","/assets/VfxEmployees-CVo2mWCf.js","/assets/VfxHrMoves-D9JEES-I.js","/assets/VfxJobs-DTWEGaAQ.js","/assets/VfxPhoto-NfgYWJvo.js","/assets/VfxShifts-cZyWp6sw.js","/assets/VfxState-BMNI-XBD.js","/assets/VfxTimebooks-BBEWc3sw.js","/assets/VfxTimesheet-CHid819V.js","/assets/WatchProgress-Doimczj_.js","/assets/WebLogin-DsVmr-ei.js","/assets/WeightsEditor-uUFzhX0u.js","/assets/WorkersAttendance-DFX7XuOO.js","/assets/WorkersComposition-DMNxuy3A.js","/assets/WorkersMovements-Bv24ggYc.js","/assets/WorkersPage-Bkfgf2C6.js","/assets/Zagruzka-D57ezewL.js","/assets/ZagruzkaCell-CO9k_nLz.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DdJoYVCd.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-BvndDrfw.js","/assets/appealTask-BYjocw0E.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CE-TU52U.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CRBAvT8m.js","/assets/broadcastTree-By2TtuVR.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Cw5HTCEf.js","/assets/cellMoveRefusal-BdRu3lhQ.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-6LuIxFHy.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C-6EVgmX.js","/assets/en-dark-AGFEOEmC.webp","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-D07nL0zU.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-qECjNmNV.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-C74FOq-u.js","/assets/flowUtil-Cj5Ewna3.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DnK5NuKn.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-BWJen7UK.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CZ_xxffU.js","/assets/hubTasksShared-7_EIMUAN.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BhpACiI5.js","/assets/index-D230MvDd.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BcZ5j7T7.js","/assets/kundalik-kaizen-BZaaHLY7.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Dq8eWK0l.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-BqAAsqNC.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-BNUFsVjs.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B64pXcuT.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-1vZR3Ilj.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DA2KI1ez.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B_OU_die.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bk-ENKVa.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-CdtkEkJm.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-Cv1JAUtd.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/ru-pa00LvPa.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-_qbM3Lly.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DEF0VhC7.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BiKoWmeZ.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-UmaeoaFr.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BEP8C5-R.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Cms-8dtt.js","/assets/useMutation-DVlo52O1.js","/assets/useOpenParam-BGHnozkf.js","/assets/useStatusBands-DuCEiHzj.js","/assets/useUrlScope-qxPl5DrG.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DrwumTP4.js","/assets/uz-dark-BEhUJQRU.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-DRQD2KEH.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-G_xoyKk8.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-D02SXzok.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-D9hAtIr1.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-DJ_Q5BIc.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-D-1O6c4G.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-D87g7Mft.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
