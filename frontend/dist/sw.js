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

const BUILD = "2026-12-18T09:32:21.439Z";
const PRECACHE = ["/","/assets/AdminPage-tOb_G4Fr.js","/assets/AdminTabs-kLZbUzBV.js","/assets/AiKeys-BsjwF4_u.js","/assets/AnalysisBoard-BoFrVroe.js","/assets/ApiAccess-C9Ly9IwV.js","/assets/AppLauncher-CQmb9tyb.js","/assets/Arc-CPk-g-kG.js","/assets/Assessment-Bz4nWyTT.js","/assets/AssessmentGrade-FP8Kx1aM.js","/assets/AssessmentList-oPDTFu7k.js","/assets/Assistant-DcUrv0Uw.js","/assets/AttendanceCleanup-C9Bsg1Zk.js","/assets/AttendanceUpload-DLwgF4Yt.js","/assets/AuditPhotos-5qGy8Q45.js","/assets/AuditTable-DUsvHaLS.js","/assets/Audits-mI1sjbpk.js","/assets/BackButton-DO1s285k.js","/assets/BoardHero-CfhQLp4x.js","/assets/BolimsModal-DSZdWR_r.js","/assets/Brak-BXFVw-b7.js","/assets/BrigadirProfile-CInnZu_z.js","/assets/BrigadirsKpi-z2qRg1Ln.js","/assets/Broadcast-D97zw5B4.js","/assets/BroadcastReceivers-BxMruXOw.js","/assets/BroadcastRecord-Ds5fvGUS.js","/assets/CatLockNotice-CtMKH_io.js","/assets/CategoryLegendModal-D3ndjoDT.js","/assets/CellConcerns-BZ3R7jJI.js","/assets/CellDetails-BwRXPNGs.js","/assets/CellFormModal-DsTrZC39.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-bH6fLomn.js","/assets/Cells-QpoBVAvp.js","/assets/ColumnFilter-Dr4udvcO.js","/assets/ColumnsPicker-BBxs4U1f.js","/assets/CommentsModal-BaINQ994.js","/assets/ComparisonTable-Ds2RNurP.js","/assets/Concerns-CgfqWQzv.js","/assets/ConcernsPieces-tAxM9GCn.js","/assets/ConnectClaude-DOnGvqY7.js","/assets/ContainerBolims-ZkeA3ck-.js","/assets/ContainerFlow-CFwS9g_Z.js","/assets/ContainerTotalsCard-Cd0tPfcu.js","/assets/Containers-CpyvrCXB.js","/assets/CountStepper-0G6OCW1i.js","/assets/Daily-BpjzvJNs.js","/assets/DataSources-CC81c0yJ.js","/assets/DataTable-C7y4LJHp.js","/assets/DateRangePicker-BIST_qj4.js","/assets/DayReportView-B7_GBoGX.js","/assets/DayStepper-D0of_G7Q.js","/assets/DayStrip-BEDol6a0.js","/assets/DbBackup-T9F4xt6z.js","/assets/Defects-DvhEfhIB.js","/assets/DifferenceBreakdown-DtgZZAHe.js","/assets/DocAudit-B-pGaMdP.js","/assets/DoneNoteModal-CfmUEJHS.js","/assets/Downtime-DiC-eDmU.js","/assets/Education-CebE2NYf.js","/assets/EducationGuide-CSP0Ci_7.js","/assets/EducationLesson-ClJCUe2R.js","/assets/EmptyState-DrsL40_R.js","/assets/Equipment-BvymQuw5.js","/assets/EquipmentClean-Daq4_7Ow.js","/assets/Exam-D4ikAr77.js","/assets/ExamAdmin-mtPczAGj.js","/assets/Factories-h8wIiqxx.js","/assets/FactorySelect-DZhFoL86.js","/assets/Gamification-C1g5pdU9.js","/assets/GroupBadge-3OVv2VmH.js","/assets/HeatmapChart-CWuC3EyS.js","/assets/HourlyContainers-CMABHPNF.js","/assets/HubSettings-CRBI78zv.js","/assets/HubTaskDetail-BgFBWr_1.js","/assets/HubTasks-CTFTkTK4.js","/assets/IdleCell-CYTWx0dR.js","/assets/IdleOwners-DCYfMaDd.js","/assets/IdleSolutions-Djc9Res9.js","/assets/KPICard-HtwiYoi6.js","/assets/Kaizen-wpNcHyT8.js","/assets/Kelish-DVY9Aler.js","/assets/Kitchen-DG-24xAB.js","/assets/KpiBits-BbWphDTs.js","/assets/KpiDeltaCard-_veTcTrc.js","/assets/KruAudits-C1jHYjwK.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-Y5dy4qwK.js","/assets/Layout-B3i1NFtT.js","/assets/LeaderAppeal-BG1--Q_t.js","/assets/LeaderDailyTasks-CE60c0nQ.js","/assets/LeaderDayReport-BMmxDGnZ.js","/assets/LeaderNotCounting-Dl6qGr8e.js","/assets/LeaderTasksAdmin-LCL2rmqT.js","/assets/LeaderUnitReport-DQ2rphfX.js","/assets/Leaderboard-BXUe3GaZ.js","/assets/Leaders-eEVX_ueU.js","/assets/LeadersKpi-D0LqEGXE.js","/assets/Lightbox-DRzmspuA.js","/assets/LiveOverview-DMttrx0h.js","/assets/Login-BWNBbDzb.js","/assets/Logs-BO_0Ixj4.js","/assets/LostWorkers-D4_Qn0oc.js","/assets/Meter-Dkl3hZ4Z.js","/assets/NotFound-HlYK-2-i.js","/assets/Notifications-BoOvTv9K.js","/assets/NotionTasks-BxItWqOz.js","/assets/NotionTrackerSettings-CK8XFW6Z.js","/assets/Ontime-Bqvx0I17.js","/assets/OrgChart-CnuzmZqU.js","/assets/Ovens-D17DsFSR.js","/assets/OvensSettings-Bfy1sisJ.js","/assets/Overview-Ca8l3FP7.js","/assets/OwnerChip-DL0PdvXV.js","/assets/Pagination-B1kBLS8_.js","/assets/People-Dri1vjG2.js","/assets/PerenaladkaFactTable-CZ8cgWKN.js","/assets/Permissions-Buo-6P8w.js","/assets/PersonCard-CjaeY_cd.js","/assets/PersonTile-ChopSGPw.js","/assets/PlanFulfillment-zsV5xTG7.js","/assets/Production-BqBZHWZa.js","/assets/ProductionUpload-DMv3FY1o.js","/assets/Profile-Cde44nsx.js","/assets/ProfileAvatar-YI5Muucb.js","/assets/ProfilesManagement-DPuBDVtp.js","/assets/ProofCamera-B93PhdP7.js","/assets/ProofPhoto-bR8Cs2-A.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-DdwtCfKj.js","/assets/RawRows-Bbk2JEID.js","/assets/Reports-BoCm0DW9.js","/assets/RequestStateChip-BYk9QNjs.js","/assets/RichTextEditor-DIGB3NPU.js","/assets/RoundTimes-B-hzOVBJ.js","/assets/SaveState-CTMD-Vh1.js","/assets/SdPanelSettings-DSJycbUI.js","/assets/SearchInput-D2_7k5Mx.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DZpFal71.js","/assets/ShiftDaily-DNv6hnyA.js","/assets/ShiftTimes-D_f6oDXM.js","/assets/SkuDetails-BU2tmwtg.js","/assets/SkuHistory-DFM8HV26.js","/assets/Skus-DeUXoNQU.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-C8PtVj65.js","/assets/Staff-2yosq2gV.js","/assets/StaffListAtCheck-D3fSPfPD.js","/assets/StatusBadge-BgBITPrC.js","/assets/StatusBandsModal-QttWONaU.js","/assets/TargetGoal-Faxvzajs.js","/assets/Targets-Dnc1uJZu.js","/assets/TaskerResults-y7-HDCH9.js","/assets/TaskerSettings-CbzlVAux.js","/assets/Tasks-IpOL8IVL.js","/assets/TechAnalytics-BDUPUH3A.js","/assets/TechArchive-B-Z05JrO.js","/assets/TechCells-DbNYiJfx.js","/assets/TechEntry-BuMbPkOL.js","/assets/TechJournal-DNleFmeZ.js","/assets/TechProblems-DOweZAxP.js","/assets/TechReport-Cwg8jV61.js","/assets/TechRooms-DxVOjndW.js","/assets/TechStandards-DK4syc9q.js","/assets/TelegramClaude-B3rVGYq2.js","/assets/TestProfiles-DelbFhe7.js","/assets/TgProfile-Zsgc3O70.js","/assets/TimeWheelPicker-DrZkU5Ht.js","/assets/Tooltip-DZknP9JO.js","/assets/TranslationsEditor-BDrujOUb.js","/assets/TrelloAnalytics-CQe43dNQ.js","/assets/TrelloSettings-B9H10VIL.js","/assets/TrendChart-D_qFYoG3.js","/assets/TripleSpeedometer-n1KsoNxT.js","/assets/Trudoyomkost-B0-Cbwx8.js","/assets/UploadDropzone-pPn_lVAr.js","/assets/UsersActivity-U7e9SL2s.js","/assets/UsersManagement-CJOmIt6n.js","/assets/VerifixPage-BjBowaO2.js","/assets/VerifixParity-DLtg-ERG.js","/assets/VfxApiMap-B5_e8IuW.js","/assets/VfxDictionaries-DGS7u8wG.js","/assets/VfxEmployees-B_D84XCE.js","/assets/VfxHrMoves-RMSAEn8b.js","/assets/VfxJobs-PoulsTrx.js","/assets/VfxPhoto-BTigElu4.js","/assets/VfxShifts-CQ0wr18I.js","/assets/VfxState-BGuEjDaz.js","/assets/VfxTimebooks-BbfDz1lK.js","/assets/VfxTimesheet-CYA8YOst.js","/assets/WatchProgress-CXnrji-O.js","/assets/WebLogin-aUJUfHPK.js","/assets/WeightsEditor-BacRAHHd.js","/assets/WorkersAttendance-3OsO2zBr.js","/assets/WorkersComposition-Zn5TPQE-.js","/assets/WorkersMovements-BOu2N8lD.js","/assets/WorkersPage-q8D2xl7u.js","/assets/Zagruzka-Bm4eDmBS.js","/assets/ZagruzkaCell-BXwWolsy.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DdJoYVCd.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-CjflcFOl.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-olCuW_L9.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DEXWlrHI.js","/assets/broadcastTree-BOUp1hou.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-CW79Rj-D.js","/assets/cellMoveRefusal-hgHAbqCx.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-DRJkhDwm.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C-6EVgmX.js","/assets/en-dark-AGFEOEmC.webp","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-BkFb_F2E.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-DunEedqd.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-Be2b2OEM.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CEvk-O1L.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-JAnVM9m9.js","/assets/hubTasksShared-B6r_X4r-.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-CA_686nA.js","/assets/index-D230MvDd.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-pvnuSGAh.js","/assets/kundalik-kaizen-CVQvJdmX.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DHDSaQyO.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DmUIbXIU.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-1vZR3Ilj.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-4TXb0q9Y.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-C6hvhsYA.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-CdtkEkJm.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CJE8FhsW.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/ru-pa00LvPa.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-5oR-xy_9.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DYXBvq9-.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BiKoWmeZ.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CdSILnIa.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-DKE42oZK.js","/assets/useMutation-CEyOsrvA.js","/assets/useOpenParam-CfjEOWbS.js","/assets/useStatusBands-DXLt0S06.js","/assets/useUrlScope-DblieyXQ.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DrwumTP4.js","/assets/uz-dark-BEhUJQRU.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-C4LWnScD.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-G_xoyKk8.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-D02SXzok.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DOK7urJW.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-DSQlK96u.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-D2YqjEpF.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-kFEeRfPY.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
