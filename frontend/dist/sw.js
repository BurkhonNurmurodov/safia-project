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

const BUILD = "2026-12-23T10:32:02.999Z";
const PRECACHE = ["/","/assets/AdminPage-BbJCUAk3.js","/assets/AdminTabs-D8-ytdUN.js","/assets/AiKeys-D7ZHxBQx.js","/assets/AnalysisBoard-iX5qLSCr.js","/assets/ApiAccess-CkCOmcMg.js","/assets/AppLauncher-N70NEadC.js","/assets/Arc-OvBgAQcP.js","/assets/Assessment-DOP2-0eH.js","/assets/AssessmentGrade-kbYmhY75.js","/assets/AssessmentList-Ce1CtPwU.js","/assets/Assistant-DWPejsRa.js","/assets/AttendanceCleanup-Ct6J2aiJ.js","/assets/AttendanceUpload-CTaetqPs.js","/assets/AttestSettings-79De8tQx.js","/assets/Attestation-ZMDMzA-k.js","/assets/AuditPhotos-MXmpyt9k.js","/assets/AuditTable-B3DU5rN3.js","/assets/Audits-DQG91C9G.js","/assets/BackButton-C4cDDC7H.js","/assets/BoardHero-BVBfmKA3.js","/assets/BolimsModal-DtQWcFba.js","/assets/Brak-Dat_XhBN.js","/assets/BrigadirProfile-BwXvgZmx.js","/assets/BrigadirsKpi-uHLuDOyb.js","/assets/Broadcast-DqrOnMcF.js","/assets/BroadcastReceivers-QVbR5VNu.js","/assets/BroadcastRecord-BCI040Nb.js","/assets/CatLockNotice-DFDdpYd2.js","/assets/CategoryLegendModal-3tEPppB5.js","/assets/CellConcerns-9voPwbjd.js","/assets/CellDetails-CBpp0-Un.js","/assets/CellFormModal-xOjRR3My.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-BTQHyp4j.js","/assets/Cells-eWXI_t9s.js","/assets/ColumnFilter-CAFV2P1O.js","/assets/ColumnsPicker-Cs9_nJCH.js","/assets/CommentsModal-DVGf0e6R.js","/assets/ComparisonTable-Bl6MVzzn.js","/assets/Concerns-CpM7Pk6k.js","/assets/ConcernsPieces-DnpRA0Og.js","/assets/ConnectClaude-B3sISv7H.js","/assets/ContainerBolims-BwILGsuy.js","/assets/ContainerFlow-CAdz0VlQ.js","/assets/ContainerTotalsCard-zCKtxbXD.js","/assets/Containers-D7dhtp-h.js","/assets/CountStepper-4C0JLGi6.js","/assets/Daily-D9B5Scv6.js","/assets/DataSources-C2YXhXkc.js","/assets/DataTable-ClsxqRYT.js","/assets/DateRangePicker-H9RkzrgI.js","/assets/DayReportView-BWdDJ0kA.js","/assets/DayStepper-K3y1jri4.js","/assets/DayStrip-BMUXV0WG.js","/assets/DbBackup-DOxOg31x.js","/assets/Defects-Dndxk0QO.js","/assets/DifferenceBreakdown-DiuRWCaq.js","/assets/DocAudit-D_9yGSjO.js","/assets/DoneNoteModal-DTfqAAp-.js","/assets/Downtime-C5POUkxU.js","/assets/Education-CipSPfKG.js","/assets/EducationGuide-CXi3CRpo.js","/assets/EducationLesson-Dp-dWvJ3.js","/assets/EmptyState-Cpy8PLA3.js","/assets/Equipment-Cm7Rjrv1.js","/assets/EquipmentClean-b9wRks3P.js","/assets/Exam-CS8bimQN.js","/assets/ExamAdmin-BT12liYl.js","/assets/Factories-DTjXzdkM.js","/assets/FactorySelect-DyJfP3Y4.js","/assets/Gamification-Ba9xelAX.js","/assets/GroupBadge-CJIjKOdw.js","/assets/HeatmapChart-DuQN_97-.js","/assets/HourlyContainers-KvJVmxoO.js","/assets/HubSettings-CcFEt0wf.js","/assets/HubTaskDetail-CafMRVKr.js","/assets/HubTasks-CX7ke7pQ.js","/assets/IdleCell-D3NO_AFd.js","/assets/IdleOwners-Meran_bI.js","/assets/IdleSolutions-DhHjBvnG.js","/assets/KPICard-DxdJYQ8s.js","/assets/Kaizen-CwELtB59.js","/assets/Kelish-CMV1J3MP.js","/assets/Kitchen-azt0HvrN.js","/assets/KpiBits-CZQGfi12.js","/assets/KpiDeltaCard-ao_4XDki.js","/assets/KruAudits-GRpTSZcw.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-Dax0OEyg.js","/assets/Layout-Cq9HIMSe.js","/assets/LeaderAppeal-i2P5XAbU.js","/assets/LeaderDailyTasks-DB87RAfl.js","/assets/LeaderDayReport-CHOnwlx1.js","/assets/LeaderNotCounting-DYbA4Oo9.js","/assets/LeaderTasksAdmin-CeFRHVKS.js","/assets/LeaderUnitReport-DJwlTmuA.js","/assets/Leaderboard-C2cuJAlf.js","/assets/Leaders-jk9E7kmy.js","/assets/LeadersKpi-BY8QbaeL.js","/assets/Lightbox-DXrD1PVF.js","/assets/LiveOverview-CCRvRixr.js","/assets/Login-B2JtgMFw.js","/assets/Logs-DWTHfV2O.js","/assets/LostWorkers-Ba8dh-38.js","/assets/MailSettings-x4iHHAwE.js","/assets/Mailing-BtH_FiXV.js","/assets/MedCheck-F_whGSPr.js","/assets/MedToday-BTHSKf-g.js","/assets/MedTrend-Cc_HA8Ah.js","/assets/Meter-iAb--ZSs.js","/assets/NotFound-W5e_w196.js","/assets/Notifications-0gFS299W.js","/assets/NotionTasks-T-yLwdNO.js","/assets/NotionTrackerSettings-CJjNQCRo.js","/assets/Ontime-Chy7uqcE.js","/assets/OrgChart-BRn9wepG.js","/assets/Ovens-P0aakN7V.js","/assets/OvensSettings-D5u_JY_g.js","/assets/Overview-D4_csOy5.js","/assets/OwnerChip-CeOYU8Dw.js","/assets/Pagination-F6A-xTl0.js","/assets/People-CKANP3V3.js","/assets/PerenaladkaFactTable-7O8mO6mo.js","/assets/Permissions-JzQVCm_N.js","/assets/PersonCard-D139Xxet.js","/assets/PersonTests-hke0vSj_.js","/assets/PersonTile-C8gMaMN4.js","/assets/PlanFulfillment-DEVKeFbg.js","/assets/PlanRequest-a2t8lpic.js","/assets/PlanRequests-CJBSG3cd.js","/assets/Production-DCRXsYmJ.js","/assets/ProductionUpload-CBK15FHK.js","/assets/Profile-CTTbhnQg.js","/assets/ProfileAvatar-BKMxjl7r.js","/assets/ProfilesManagement-D1QjGlpT.js","/assets/ProofCamera-DJU3PFn1.js","/assets/ProofPhoto-I1BzfPHz.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-Bcv57ROT.js","/assets/RawRows-H6-TP_JW.js","/assets/Reports-pAEfR32L.js","/assets/RequestStateChip-6BOgdRgh.js","/assets/RichTextEditor-C20P1ws6.js","/assets/RoundTimes-5OzP48F8.js","/assets/SaveState-CwChSrjF.js","/assets/SdPanelSettings-DUD-WGyQ.js","/assets/SearchInput-kSX6WYnn.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-Bkxz_nSM.js","/assets/ShiftDaily-BPiFcw7A.js","/assets/ShiftTimes-zu8dtMzX.js","/assets/SkuDetails-D7ISthRo.js","/assets/SkuHistory-BEkZqQmW.js","/assets/Skus-C6XlB2QT.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-B2OwUcr9.js","/assets/Staff-CCMks5s5.js","/assets/StaffListAtCheck-BfGhOHXG.js","/assets/StatusBadge-CP40xxxV.js","/assets/StatusBandsModal-DPlKiwG2.js","/assets/TargetGoal-BM14XxQA.js","/assets/Targets-D7l8MywA.js","/assets/TaskerResults-DRNRWg-Z.js","/assets/TaskerSettings-jwbtVXp0.js","/assets/Tasks-DfKdF7UT.js","/assets/TechAnalytics-DqLwFWbL.js","/assets/TechArchive-C4fVXokh.js","/assets/TechCells-B-2LLavJ.js","/assets/TechEntry-DFGr8n8t.js","/assets/TechJournal-XJGWLBU2.js","/assets/TechProblems-Dh2HYR_1.js","/assets/TechReport-BqwZfn44.js","/assets/TechRooms-ChlTM_0A.js","/assets/TechStandards-Cc7l2Jw5.js","/assets/TelegramClaude-5LV2XAu3.js","/assets/TestProfiles-DooSzMJw.js","/assets/TgProfile-DOTtumKx.js","/assets/TimeWheelPicker-6M6qFNlp.js","/assets/Tooltip-Ce44fALY.js","/assets/TranslationsEditor-BGY2xSpB.js","/assets/TrelloAnalytics-CJVj7SaM.js","/assets/TrelloSettings-DRrb8Cqr.js","/assets/TrendChart-3VcaUGox.js","/assets/TripleSpeedometer-DjKLYAhW.js","/assets/Trudoyomkost-Dkr11BQ7.js","/assets/UploadDropzone-DpsLN3Wq.js","/assets/UsersActivity-DKF1ylKQ.js","/assets/UsersManagement-D6nphXQ4.js","/assets/VerifixPage-BKEK4SZd.js","/assets/VerifixParity-CSLgO7Ct.js","/assets/VfxApiMap-BOAe5toJ.js","/assets/VfxDictionaries-BVEENT8r.js","/assets/VfxEmployees-0dMOxGVZ.js","/assets/VfxHrMoves-D7HLOLCQ.js","/assets/VfxJobs-CPJL4_RB.js","/assets/VfxPhoto-Cgj3PICe.js","/assets/VfxShifts-B9h1HerA.js","/assets/VfxState--MtSHpCX.js","/assets/VfxTimebooks-B-ya0-ys.js","/assets/VfxTimesheet-C6rbEbxH.js","/assets/WatchProgress-aD_dHmJk.js","/assets/WebLogin-CQgEhkLt.js","/assets/WeightsEditor-BTXz3R0J.js","/assets/WorkersAttendance-CSfmlzAe.js","/assets/WorkersComposition-GuTpFZf0.js","/assets/WorkersMovements-CfbyZB88.js","/assets/WorkersPage-C3uMnj2T.js","/assets/Zagruzka-MnuBZZUF.js","/assets/ZagruzkaCell-DgVkVKea.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-D9hKmWVG.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CqgjOACl.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BoC3B3Il.js","/assets/broadcastTree-Cyj2dwmj.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-FmVlBwBw.js","/assets/cellMoveRefusal-BvNbz4c4.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-By20vBW5.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Dsy4BeHP.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CrFim2xP.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CjI3ZAxf.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DCwXMtwA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-DKXyXwOQ.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-B7UaZD_P.css","/assets/index-BH3bCFNz.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-Cmpbid61.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-Ch_uS_eB.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-zmtzgaCp.js","/assets/marks-DeF-YsaQ.js","/assets/medShared-Dunz4FyU.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-wOhL871v.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BE55PyXO.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-C38nG7Sm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DYOJZUOK.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-SAq5vJm-.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-7tQLbie4.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CcRTL8j6.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-B6km5XW8.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-BhhdO_EN.js","/assets/useInfiniteQuery-B7mnhoiO.js","/assets/useLeaveGuard-X3yCpE7u.js","/assets/useMutation-CcatIgNa.js","/assets/useOpenParam-D3mGSdjX.js","/assets/useStatusBands-BpnYRxeA.js","/assets/useUrlScope-DxMILkyY.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-CmBxUI1P.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-BxubOCsp.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BmNTlSHQ.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BR_TBVSM.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
