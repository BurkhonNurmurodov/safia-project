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

const BUILD = "2026-12-19T11:07:06.228Z";
const PRECACHE = ["/","/assets/AdminPage-BcZDaY35.js","/assets/AdminTabs-BjTjK0kM.js","/assets/AiKeys-C9iKsiNl.js","/assets/AnalysisBoard-BhogmpVK.js","/assets/ApiAccess-DKKujKGl.js","/assets/AppLauncher-D-xNxqs8.js","/assets/Arc-C3eT-BRt.js","/assets/Assessment-C2W5Zo8-.js","/assets/AssessmentGrade-Bx-74lM-.js","/assets/AssessmentList-C8aDPofA.js","/assets/Assistant-Bbd7f848.js","/assets/AttendanceCleanup-xcQduf13.js","/assets/AttendanceUpload-C1DPBx8h.js","/assets/AttestSettings-Bp-Q9PHK.js","/assets/Attestation-BV7JFUAW.js","/assets/AuditPhotos-jKWEk01j.js","/assets/AuditTable-CttlxkkH.js","/assets/Audits-BE8HO6lP.js","/assets/BackButton-C_50GnBI.js","/assets/BoardHero-CZf-k_ld.js","/assets/BolimsModal-DnqN89ow.js","/assets/Brak-Cwj91gk1.js","/assets/BrigadirProfile-CPeN0qP5.js","/assets/BrigadirsKpi-D4gl-zV1.js","/assets/Broadcast-CqI71Xt-.js","/assets/BroadcastReceivers-DKcxH1Ec.js","/assets/BroadcastRecord-Bt90tDKg.js","/assets/CatLockNotice-D95lxvmf.js","/assets/CategoryLegendModal-WXCs692S.js","/assets/CellConcerns-CVOsfA0x.js","/assets/CellDetails-DG4CbqiG.js","/assets/CellFormModal-BpFWF7wG.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-u1xfw613.js","/assets/Cells-cWBpaccw.js","/assets/ColumnFilter-2qo-ttbE.js","/assets/ColumnsPicker-CdmiF5Il.js","/assets/CommentsModal-CYDCRJ-n.js","/assets/ComparisonTable-C8oro2FG.js","/assets/Concerns-DIHlUB6l.js","/assets/ConcernsPieces-zpAwM3AU.js","/assets/ConnectClaude-k2wTKI-l.js","/assets/ContainerBolims-0XlRu5tR.js","/assets/ContainerFlow-Db9XazYL.js","/assets/ContainerTotalsCard-D7j3VJ8A.js","/assets/Containers-DBGtd_hd.js","/assets/CountStepper-C0J9GE8u.js","/assets/Daily-Dg_ZtrXr.js","/assets/DataSources-CZnzshmd.js","/assets/DataTable-D4_4iwkr.js","/assets/DateRangePicker-CxEc2xkh.js","/assets/DayReportView-BitstiH1.js","/assets/DayStepper-CqFRcuTg.js","/assets/DayStrip-BlHiwCuw.js","/assets/DbBackup-C9jMXnQJ.js","/assets/Defects-DUXzLSh0.js","/assets/DifferenceBreakdown-9t_OIhjY.js","/assets/DocAudit-DHkau1bz.js","/assets/DoneNoteModal-BtmnvZ-m.js","/assets/Downtime-CJ8mSnRk.js","/assets/Education-BiWthSh_.js","/assets/EducationGuide-Duio7Cv4.js","/assets/EducationLesson-C9ci_FqH.js","/assets/EmptyState-B_5Ag1tu.js","/assets/Equipment-Bd3tcHDl.js","/assets/EquipmentClean-Dx8IJJzG.js","/assets/Exam-CJycR-JX.js","/assets/ExamAdmin-HMQUxs9D.js","/assets/Factories-BBNqUi_O.js","/assets/FactorySelect-DueRNyqP.js","/assets/Gamification-DZQoG5P-.js","/assets/GroupBadge-wMxMpTNi.js","/assets/HeatmapChart-CkYXc8b2.js","/assets/HourlyContainers-CJILeMVm.js","/assets/HubSettings-CfCNBvCU.js","/assets/HubTaskDetail-BPovThHy.js","/assets/HubTasks-BerWj3la.js","/assets/IdleCell-BGOEPxOL.js","/assets/IdleOwners-BM5IQJKV.js","/assets/IdleSolutions-DXt1OuiM.js","/assets/KPICard-DmdqgFC-.js","/assets/Kaizen-3s9f4ua6.js","/assets/Kelish-BWbdVgiK.js","/assets/Kitchen-DbP3s7DR.js","/assets/KpiBits-BxrT2u-_.js","/assets/KpiDeltaCard-BjrWQmHD.js","/assets/KruAudits-CB4h8nuk.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-V53TCPJQ.js","/assets/Layout-CQHAluK-.js","/assets/LeaderAppeal-KBfhLKu4.js","/assets/LeaderDailyTasks-CXcxpJ4j.js","/assets/LeaderDayReport-BN4WIA_C.js","/assets/LeaderNotCounting-BhMJFBdv.js","/assets/LeaderTasksAdmin-8FC_g3Hq.js","/assets/LeaderUnitReport-BXQAF6E0.js","/assets/Leaderboard-D8hx7A5o.js","/assets/Leaders-BO0wgZo7.js","/assets/LeadersKpi-BUEBoyt-.js","/assets/Lightbox-CeOxiil9.js","/assets/LiveOverview-C2kPPds5.js","/assets/Login-Dhyke1op.js","/assets/Logs-BggfNvTU.js","/assets/LostWorkers-BdOEIjnC.js","/assets/Meter-BD30-PuN.js","/assets/NotFound-CW8SM_TD.js","/assets/Notifications-D4g9yTTo.js","/assets/NotionTasks-BjbBLsGM.js","/assets/NotionTrackerSettings-DVGYkyry.js","/assets/Ontime-DOM_FJIv.js","/assets/OrgChart-BeqqDtwV.js","/assets/Ovens-DFFQD1gh.js","/assets/OvensSettings-DWdqc6r0.js","/assets/Overview-IgIlpyqB.js","/assets/OwnerChip-CZisGrd7.js","/assets/Pagination-DxV7xTM5.js","/assets/People-DMcpSSwp.js","/assets/PerenaladkaFactTable-NUgiKl0G.js","/assets/Permissions-7_-EetdW.js","/assets/PersonCard-CswBL-I1.js","/assets/PersonTests-Dh4Ml4pk.js","/assets/PersonTile-BxxvWQdb.js","/assets/PlanFulfillment-DOMGTWBi.js","/assets/Production-DnjREG7N.js","/assets/ProductionUpload-k4CuWvXI.js","/assets/Profile-v7BVL958.js","/assets/ProfileAvatar-B3z_oOQ4.js","/assets/ProfilesManagement-B3ts40h7.js","/assets/ProofCamera-D9DJXVAw.js","/assets/ProofPhoto-NZ0zP07D.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-BID_hGC3.js","/assets/RawRows-D4OiH3Mb.js","/assets/Reports-BIVB9uJE.js","/assets/RequestStateChip-CGymtrvz.js","/assets/RichTextEditor-CHCzkcsk.js","/assets/RoundTimes-BFLy6M-g.js","/assets/SaveState-Bd3CLAMH.js","/assets/SdPanelSettings-C-RMLJ9K.js","/assets/SearchInput-BeVQZBDE.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-Bd9gCReP.js","/assets/ShiftDaily-CjFh25AY.js","/assets/ShiftTimes-BeYYjymx.js","/assets/SkuDetails-4MlqHqbv.js","/assets/SkuHistory-By-2-xTD.js","/assets/Skus-ChfV7ljQ.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-BHFNmyGW.js","/assets/Staff-CucyPFFg.js","/assets/StaffListAtCheck-DHCDqlzA.js","/assets/StatusBadge-trz0SDHj.js","/assets/StatusBandsModal-BXGhmHKx.js","/assets/TargetGoal-CTw2vNSC.js","/assets/Targets-D6qfgqtT.js","/assets/TaskerResults-CWFGbW_F.js","/assets/TaskerSettings-DzvAuZhv.js","/assets/Tasks-TbxUG3Lj.js","/assets/TechAnalytics-qCmT_A5I.js","/assets/TechArchive-Dj5t5gKK.js","/assets/TechCells-BLJRywHy.js","/assets/TechEntry-BhmNVp8l.js","/assets/TechJournal-BNEcg1Na.js","/assets/TechProblems-CWkHcQj7.js","/assets/TechReport-Ds13ohfj.js","/assets/TechRooms-gE6AgTDu.js","/assets/TechStandards-BLvnkhIr.js","/assets/TelegramClaude-CJOwfzsA.js","/assets/TestProfiles-C9MCwR7D.js","/assets/TgProfile-DF7qGgjz.js","/assets/TimeWheelPicker-syTIyKzZ.js","/assets/Tooltip-Be4iZ3A2.js","/assets/TranslationsEditor-0j_9bTni.js","/assets/TrelloAnalytics-C6Zb91qU.js","/assets/TrelloSettings-BR_46ssM.js","/assets/TrendChart-YXf2tGtn.js","/assets/TripleSpeedometer-CX6f9KdY.js","/assets/Trudoyomkost-DbLU1pCQ.js","/assets/UploadDropzone-CYkvdZoE.js","/assets/UsersActivity-DUolqQzl.js","/assets/UsersManagement-i-4R7CVE.js","/assets/VerifixPage-Bllddi7p.js","/assets/VerifixParity-CM7CeGxu.js","/assets/VfxApiMap-u3lJe98d.js","/assets/VfxDictionaries-YChI5awA.js","/assets/VfxEmployees-B4mChlj_.js","/assets/VfxHrMoves-DToCMon8.js","/assets/VfxJobs-B9tKbZci.js","/assets/VfxPhoto-COEWJIEG.js","/assets/VfxShifts-LHM-cHj_.js","/assets/VfxState--5gkbTSM.js","/assets/VfxTimebooks-D-SJ9VX_.js","/assets/VfxTimesheet-BScBqR38.js","/assets/WatchProgress-Bqp7XoQ9.js","/assets/WebLogin-C_PAUjDl.js","/assets/WeightsEditor-CI0Sfnw5.js","/assets/WorkersAttendance-BUwspKLJ.js","/assets/WorkersComposition-Your9vAL.js","/assets/WorkersMovements-rc2p7HGn.js","/assets/WorkersPage-BCWz5nU9.js","/assets/Zagruzka-Ddzns0AE.js","/assets/ZagruzkaCell-DsYIeezd.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CA4wmCug.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-C3hTrga3.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-C_1ldPkW.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CJ1H9eFM.js","/assets/broadcastTree-DXSFRkbs.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-B0v6Q35e.js","/assets/cellMoveRefusal-bBS4WaNb.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-tRGu4-fN.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Bq60zu0o.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-Q-PSWr0o.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DTvGUYg0.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CuLYQJeR.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-3tIuv-rb.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-CAgGvodw.js","/assets/index-z0CLqQx3.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CWdIPjmI.js","/assets/kundalik-kaizen-CVQvJdmX.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Y_BQIA-O.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-CCrilGv2.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DOtmoUGq.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-Dzce7dNj.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DiBHjZQ8.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DgXppOpD.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-Di57vxI0.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DvKIUmGt.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-6fV5-ZDS.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CLbWRneb.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Don4D3ll.js","/assets/useMutation-DNRssjfE.js","/assets/useOpenParam-CJ0FrlVs.js","/assets/useStatusBands-BY8cz7pz.js","/assets/useUrlScope-BEJ4q9N9.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-DuSb8u_Z.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-DiLGv7ic.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BR6YGX6X.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DBSsL7IL.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-kFEeRfPY.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
