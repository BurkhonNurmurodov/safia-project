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

const BUILD = "2026-12-25T12:35:37.664Z";
const PRECACHE = ["/","/assets/AdminPage-Qzd4U6a_.js","/assets/AdminTabs-DKnVWdCp.js","/assets/AiKeys-DKyGHpfH.js","/assets/AnalysisBoard-vSwXLtmk.js","/assets/ApiAccess-DaaMsaZC.js","/assets/AppLauncher-B0RqaoJS.js","/assets/Arc-DwrxULHg.js","/assets/Assessment-Dc7yaV3Y.js","/assets/AssessmentGrade-CJKijVP6.js","/assets/AssessmentList-DD07J4aB.js","/assets/Assistant-Bt13-mrV.js","/assets/AttendanceCleanup-B80DZo2P.js","/assets/AttendanceUpload-BGrMp-ZB.js","/assets/AttestSettings-C6fugxy8.js","/assets/Attestation-BgD_AJcR.js","/assets/AuditPhotos-6ZsUQD6l.js","/assets/AuditTable-Dt-LFFxP.js","/assets/Audits-Dg-Saa1G.js","/assets/BackButton-BWC_ImWp.js","/assets/BoardHero-kViJADR7.js","/assets/BolimsModal-BAyD9F3Y.js","/assets/Brak-BjKTFeKm.js","/assets/BrigadirProfile-BTsYtIDW.js","/assets/BrigadirsKpi-Dn8WXXJc.js","/assets/Broadcast-BEmFXdy4.js","/assets/BroadcastReceivers-DwQCGw64.js","/assets/BroadcastRecord-CA_n-LFm.js","/assets/CatLockNotice-Cb561kCS.js","/assets/CategoryLegendModal-B9pJLM_K.js","/assets/CellConcerns-CjkZ2nOF.js","/assets/CellDetails-B3QzDcV2.js","/assets/CellFormModal-BUKaLMBa.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-Flwxuf_Z.js","/assets/Cells-BPj2UpUQ.js","/assets/ColumnFilter-XRkvkQRy.js","/assets/ColumnsPicker-BqrpX7ae.js","/assets/CommentsModal-Ce-pB02c.js","/assets/ComparisonTable-CW33vReG.js","/assets/Concerns-C1ODB9ho.js","/assets/ConcernsPieces-BFZH47M8.js","/assets/ConnectClaude-Bi3nx9cO.js","/assets/ContainerBolims-DnCSnnRl.js","/assets/ContainerFlow-BaOoihaF.js","/assets/ContainerTotalsCard-B-3jonLZ.js","/assets/Containers-B_wOGGOx.js","/assets/CountStepper-CNGNxxc3.js","/assets/Daily-CEZRptyn.js","/assets/DataSources-1P2ZVIe4.js","/assets/DataTable-BcfBH9g1.js","/assets/DateRangePicker-DdbNCgFb.js","/assets/DayReportView-DoIaR5TO.js","/assets/DayStepper-BH6emIaq.js","/assets/DayStrip-BEIbVpx1.js","/assets/DbBackup-B5S-WnI4.js","/assets/Defects-B-pkp1-X.js","/assets/DifferenceBreakdown-nuvTuvxx.js","/assets/DocAudit-DMdCb72t.js","/assets/DoneNoteModal-Byyt-BLr.js","/assets/Downtime-BnZ7oBC7.js","/assets/Education-BUtn-jSs.js","/assets/EducationGuide-_cNhMi6S.js","/assets/EducationLesson-DpSZUQ4q.js","/assets/EmptyState-BpnG2xtX.js","/assets/Equipment-CxabVRRC.js","/assets/EquipmentClean-CF58Tavp.js","/assets/Exam-BbLAmFXE.js","/assets/ExamAdmin-BOTZa-1g.js","/assets/Factories-BWCat9BA.js","/assets/FactorySelect-UL4mIBZJ.js","/assets/Gamification-vI49oqAG.js","/assets/GroupBadge-mHO7iKk0.js","/assets/HeatmapChart-CLFQMvOk.js","/assets/HourlyContainers-DtGS5oVs.js","/assets/HubSettings-i96jxnzT.js","/assets/HubTaskDetail-C31mt7nQ.js","/assets/HubTasks-r8kW7hNC.js","/assets/IdleCell-DiEq4q1O.js","/assets/IdleOwners-CYC4iqcX.js","/assets/IdleSolutions-MpmLy2Wz.js","/assets/KPICard-DRA9JSN3.js","/assets/Kaizen-BU6rJLbd.js","/assets/KaizenSettings-CTEXt8B8.js","/assets/Kelish-CzzntNLM.js","/assets/Kitchen-C5t7Bo3Q.js","/assets/KpiBits-4RS2KqsL.js","/assets/KpiDeltaCard-DZb8-c4t.js","/assets/KruAudits-BZVzPILC.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-nzHwm_By.js","/assets/Layout-WLhVEGUN.js","/assets/LeaderAppeal-CSdIYxMB.js","/assets/LeaderDailyTasks-ClkW-M_8.js","/assets/LeaderDayReport-B7f8jX2j.js","/assets/LeaderNotCounting-C4_MlEgJ.js","/assets/LeaderTasksAdmin-UpRRvHES.js","/assets/LeaderUnitReport-DXAgi6Zw.js","/assets/Leaderboard-BRf6IwOz.js","/assets/Leaders-DtKYvcE8.js","/assets/LeadersKpi-DtY9JQbP.js","/assets/LessonLabel-CSNkpyuh.js","/assets/Lightbox-Dyv1CDVZ.js","/assets/LiveOverview-CybHxoxl.js","/assets/Login-BjGbdX54.js","/assets/Logs-D25Md1mD.js","/assets/LostWorkers-COVBbLjR.js","/assets/MailSettings-BN42l7sT.js","/assets/Mailing-t5RE32p5.js","/assets/MedCheck-CaVkJR44.js","/assets/MedToday-D6sfrGHt.js","/assets/MedTrend-CdpynHks.js","/assets/Meter-Bx8LwCL5.js","/assets/NotFound-BnTqCov-.js","/assets/Notifications-D0Wkeq9w.js","/assets/NotionTasks-tTupGfGS.js","/assets/NotionTrackerSettings-CyOWwai9.js","/assets/Ontime-BxqHzlsO.js","/assets/OrgChart-C09rwXXy.js","/assets/Ovens-CBanxxvE.js","/assets/OvensSettings-fn3wwFAv.js","/assets/Overview-PNLhMl-g.js","/assets/OwnerChip-Bhru1Mck.js","/assets/Pagination-B8Qgxx8X.js","/assets/People-Bt558VLM.js","/assets/PerenaladkaFactTable-DEVo-XMW.js","/assets/Permissions-DKZyglMU.js","/assets/PersonCard-BS5K5xuR.js","/assets/PersonTests-BuEwXsKB.js","/assets/PersonTile-oOVmYjPx.js","/assets/PlanFulfillment-BpdlaTLK.js","/assets/PlanRequest-LHQXv2xq.js","/assets/PlanRequests-BIAFnuKr.js","/assets/Production-Bzwju4jP.js","/assets/ProductionUpload-CHSyAZPz.js","/assets/Profile-CWuSzBiD.js","/assets/ProfileAvatar-BT6dqM9u.js","/assets/ProfilesManagement-DbQi6mV2.js","/assets/ProofCamera-lLLjDCXe.js","/assets/ProofPhoto-CfwYysGa.js","/assets/PublicEducation-BKG3MAui.js","/assets/QtyCell-B2x63D9X.js","/assets/Quality-DGY3if2x.js","/assets/RawRows-B8UER4C6.js","/assets/Reports-ys6NniuQ.js","/assets/RequestStateChip-FOt3wF8p.js","/assets/RichTextEditor-DQ2SBADH.js","/assets/RoundTimes-B9Rk_qDi.js","/assets/SaveState-COqP7xiu.js","/assets/SdPanelSettings-DUQI80Um.js","/assets/SearchInput-CS8xMzot.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-CTqRURip.js","/assets/ShiftDaily-Czyps7wT.js","/assets/ShiftTimes-DYRQbyIi.js","/assets/SittingWhen-D708fUWA.js","/assets/SkuDetails-B6ctm4x6.js","/assets/SkuHistory-SH6vDe0Q.js","/assets/Skus-DIvzgqNm.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-CGCT1eIO.js","/assets/Staff-DLapCHVX.js","/assets/StaffListAtCheck-QKteOVB1.js","/assets/StatTile-B_Gr8H95.js","/assets/StatusBadge-B1vHd3fg.js","/assets/StatusBandsModal-CWnj2cF4.js","/assets/TargetGoal-CdraqSby.js","/assets/Targets-jdhEPHEK.js","/assets/TaskerResults-DaeUPmt2.js","/assets/TaskerSettings-B6vkjSym.js","/assets/Tasks-CEuCRCBO.js","/assets/TechAnalytics-BbUiv61T.js","/assets/TechArchive-c3YoRKeW.js","/assets/TechCall-CNujPPeW.js","/assets/TechCallsSettings-f97t7eI2.js","/assets/TechCells-Dvgy_9wZ.js","/assets/TechEntry-DFc5BVAj.js","/assets/TechJournal-ClR6Zi6F.js","/assets/TechProblems-8gQBDjrJ.js","/assets/TechReport-BZI3L4_M.js","/assets/TechRooms-BQPpXmgI.js","/assets/TechStandards-DzjH86QW.js","/assets/TelegramClaude-C-ZJQT_-.js","/assets/TestProfiles-0DK1Q5K-.js","/assets/TgProfile-BeBYAO0x.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-ChKeQEU3.js","/assets/TranslationsEditor-D7jIdzHA.js","/assets/TrelloAnalytics-pYASRmGF.js","/assets/TrelloSettings-Cf326N_0.js","/assets/TrendChart-Y8keGO9k.js","/assets/TripleSpeedometer-hnHLgtjM.js","/assets/Trudoyomkost-BKuYUtEK.js","/assets/UploadDropzone-YxCmu7JA.js","/assets/UsersActivity-BRriEovl.js","/assets/UsersManagement-1QKkyI1L.js","/assets/VerifixPage-DA0x3eMH.js","/assets/VerifixParity-d_WoK_xE.js","/assets/VfxApiMap-DDUVBHnK.js","/assets/VfxDictionaries-DCJjt54W.js","/assets/VfxEmployees-C0gSyHEK.js","/assets/VfxHrMoves-D7jvQGyt.js","/assets/VfxJobs-D6q4AQfv.js","/assets/VfxPhoto-CtfMYA46.js","/assets/VfxShifts-DhtGWadE.js","/assets/VfxState-DNS85KHG.js","/assets/VfxTimebooks-D4MYzf3W.js","/assets/VfxTimesheet-y0yM3bA9.js","/assets/WatchProgress-B-ReeJeX.js","/assets/WebLogin-DF84B92a.js","/assets/WeightsEditor-Pyax2AtC.js","/assets/WorkersAttendance-HcifoLcx.js","/assets/WorkersComposition-B3juKEai.js","/assets/WorkersMovements-DngJHwUX.js","/assets/WorkersPage-251wOcyW.js","/assets/Zagruzka-BdEg5lAW.js","/assets/ZagruzkaCell-Rxa7_nrR.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-B4oY0EWe.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-BqymjWXS.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-fjbZImO6.js","/assets/attest-U3cnQwlo.jpg","/assets/attestText-BsOAFxGf.js","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BCv-wODe.js","/assets/broadcastTree-DYKDTZ3b.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-2x8qezUm.js","/assets/cellMoveRefusal-BUgWMuBo.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-DxGWWYk3.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BUZHvEIv.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-DVWn8L9V.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-Dx7hIT0n.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CBnIRBCA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-CahY0qYH.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-CYGN-zEt.js","/assets/index-M3XWZG9M.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BjT5t9SL.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CThyml3b.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-BBkXLj8R.js","/assets/marks-BbEj_BHJ.js","/assets/medShared-DZGvD8jF.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-Cn_N6Cbq.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CZYtNDrx.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DppTsJTj.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/phone-call-BhoSlbx7.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-f2AO67jw.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DKhLXKU-.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DXrQKsLR.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-DSzEcgRQ.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-Dvjwq4CH.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-cfQFrHav.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-D3hwxbtS.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-DH1eZH-p.js","/assets/useInfiniteQuery-CeLWY1cI.js","/assets/useLeaveGuard-CyABzTfd.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-6O22cLt2.js","/assets/useOpenParam-DO8nDSLy.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-CyCgBirq.js","/assets/useStatusBands-BFDs-geE.js","/assets/useUrlScope-DPns0T8a.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-DI6tu8Fx.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-CqIo0im4.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-B11Y8DhR.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DPF2qnze.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
