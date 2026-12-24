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

const BUILD = "2026-12-24T07:03:36.141Z";
const PRECACHE = ["/","/assets/AdminPage-BgwC-tns.js","/assets/AdminTabs-CogaqjM8.js","/assets/AiKeys-DcHhK0OF.js","/assets/AnalysisBoard-COdl3uKj.js","/assets/ApiAccess-DB0Omrr7.js","/assets/AppLauncher-BenEhYm_.js","/assets/Arc-C-fTxeGo.js","/assets/Assessment-DOdRn0R_.js","/assets/AssessmentGrade-BehCKJTJ.js","/assets/AssessmentList-3oO8eUbU.js","/assets/Assistant-DwTB3wuJ.js","/assets/AttendanceCleanup-BeUprJ4z.js","/assets/AttendanceUpload-D0i1zb9t.js","/assets/AttestSettings-BT1wcmtW.js","/assets/Attestation-8NTnNrlU.js","/assets/AuditPhotos-CIimmUMT.js","/assets/AuditTable-n5QrVcsd.js","/assets/Audits-OlcV06ze.js","/assets/BackButton-BMLYR7VC.js","/assets/BoardHero-CyfKMonY.js","/assets/BolimsModal-DTHB3BFF.js","/assets/Brak-DMRKynw7.js","/assets/BrigadirProfile-1v61ZXjZ.js","/assets/BrigadirsKpi-DE-M0HoP.js","/assets/Broadcast-nhH7f7et.js","/assets/BroadcastReceivers-DfOmWxoi.js","/assets/BroadcastRecord-DcAYBAak.js","/assets/CatLockNotice-BtnO5I08.js","/assets/CategoryLegendModal-BcPRBWnZ.js","/assets/CellConcerns-CpuDj7fI.js","/assets/CellDetails-DFrjbiGB.js","/assets/CellFormModal-XOs89qj-.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-DZ1z-OIe.js","/assets/Cells-DJMv44aE.js","/assets/ColumnFilter-wzn51tne.js","/assets/ColumnsPicker-BUz7QlUc.js","/assets/CommentsModal-CDqHzT-4.js","/assets/ComparisonTable-HrPpPmpV.js","/assets/Concerns-CcJYs2pN.js","/assets/ConcernsPieces-DXLs_Psv.js","/assets/ConnectClaude-BvoJpziz.js","/assets/ContainerBolims-C8qrZXRB.js","/assets/ContainerFlow-BjPXx0sW.js","/assets/ContainerTotalsCard-3YaP2tAC.js","/assets/Containers-CZEKtgK-.js","/assets/CountStepper-BpQf8wOr.js","/assets/Daily-B-kGa4BT.js","/assets/DataSources-CuoidoJt.js","/assets/DataTable-DoX60g8p.js","/assets/DateRangePicker-BoqPN5vf.js","/assets/DayReportView-DpJkSv1R.js","/assets/DayStepper-0J6856hR.js","/assets/DayStrip-BWZoQlL_.js","/assets/DbBackup-CPreiyam.js","/assets/Defects-Dzzm2uOS.js","/assets/DifferenceBreakdown-CrdKShdV.js","/assets/DocAudit-Fv5kT2ly.js","/assets/DoneNoteModal-DFP7xpRQ.js","/assets/Downtime-H7-Mv2o8.js","/assets/Education-BsCQqqgT.js","/assets/EducationGuide-CimSmUFi.js","/assets/EducationLesson-DYjWjZcE.js","/assets/EmptyState-C8DYlnp2.js","/assets/Equipment-CZFssF8C.js","/assets/EquipmentClean-BOrZnjlE.js","/assets/Exam-p9TbaWAC.js","/assets/ExamAdmin-Cu6gN7T5.js","/assets/Factories-BwRJiivu.js","/assets/FactorySelect-UdIb4gMh.js","/assets/Gamification-yQCHeOA_.js","/assets/GroupBadge-DVyp2WZk.js","/assets/HeatmapChart-C59HLYvT.js","/assets/HourlyContainers-D1vPpkSw.js","/assets/HubSettings-4Pu85s5x.js","/assets/HubTaskDetail-Q8vKk09_.js","/assets/HubTasks-_OjNf6FH.js","/assets/IdleCell-CEdiBSSe.js","/assets/IdleOwners-CTz6V22S.js","/assets/IdleSolutions-ou9f9AvW.js","/assets/KPICard-Dg3ezpcF.js","/assets/Kaizen-LnMHeW3t.js","/assets/Kelish-BMqcNfSM.js","/assets/Kitchen-Cy97-b55.js","/assets/KpiBits-CfwFrikc.js","/assets/KpiDeltaCard-DCsbeKw2.js","/assets/KruAudits-D3n9Gtud.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-Cn0FzBTI.js","/assets/Layout-B13YaUB1.js","/assets/LeaderAppeal-BfIvD6kK.js","/assets/LeaderDailyTasks-CnhMDUUB.js","/assets/LeaderDayReport-BTu-y6HR.js","/assets/LeaderNotCounting-UOy5tQx3.js","/assets/LeaderTasksAdmin-CvYXuyn3.js","/assets/LeaderUnitReport-DGfKw8Iw.js","/assets/Leaderboard-DJLMDFFu.js","/assets/Leaders-CMN5NMLL.js","/assets/LeadersKpi-C8Pt01EO.js","/assets/LessonLabel-timNVcpY.js","/assets/Lightbox-Y3HbO1bM.js","/assets/LiveOverview-DEwgbeQJ.js","/assets/Login-DZ8Khg3K.js","/assets/Logs-ooriUROp.js","/assets/LostWorkers-BypdilDK.js","/assets/MailSettings-DzTqNXdb.js","/assets/Mailing-Ct6NOO3R.js","/assets/MedCheck-D-2d9WmN.js","/assets/MedToday-27IGXG3E.js","/assets/MedTrend-DVMLx3uW.js","/assets/Meter-BIBW6HNU.js","/assets/NotFound-CkqZDNT0.js","/assets/Notifications-BlK0Lh2K.js","/assets/NotionTasks-D5mZwe9A.js","/assets/NotionTrackerSettings-CaNyB2R1.js","/assets/Ontime-Cj_zzrVo.js","/assets/OrgChart-Bywlvwjy.js","/assets/Ovens-D0YZo2T9.js","/assets/OvensSettings-D_9Z7uVI.js","/assets/Overview-_NWW6nLk.js","/assets/OwnerChip-hFzuUJ7P.js","/assets/Pagination-CYsdsDLC.js","/assets/People-ChkWcJQT.js","/assets/PerenaladkaFactTable-Dw5Blc4h.js","/assets/Permissions-Dycr5Rri.js","/assets/PersonCard-53PdO5Ez.js","/assets/PersonTests-VuEtU0Xq.js","/assets/PersonTile-CqbpIoi9.js","/assets/PlanFulfillment-CQ1Smi3p.js","/assets/PlanRequest-Dd3i888E.js","/assets/PlanRequests-4olLJv6z.js","/assets/Production-zhsxym_J.js","/assets/ProductionUpload-COKKm-4R.js","/assets/Profile-C8HScbsv.js","/assets/ProfileAvatar-CCWf-H9L.js","/assets/ProfilesManagement-BwoSlBgR.js","/assets/ProofCamera-CxiyaAOZ.js","/assets/ProofPhoto-6Yb_LaXZ.js","/assets/PublicEducation-BKQ-GzoA.js","/assets/QtyCell-B2x63D9X.js","/assets/Quality-ihbw_ZkG.js","/assets/RawRows-COh7cdVZ.js","/assets/Reports-Bj91PSoh.js","/assets/RequestStateChip-Bp4szofP.js","/assets/RichTextEditor-BD1RTrbU.js","/assets/RoundTimes-cjemqL9D.js","/assets/SaveState-DWSChZz_.js","/assets/SdPanelSettings-BczGB2Ek.js","/assets/SearchInput-BPei9rvl.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-D3TpayJ2.js","/assets/ShiftDaily-Cllt1oQD.js","/assets/ShiftTimes-n1oBYn7M.js","/assets/SittingWhen-CKFnH-6V.js","/assets/SkuDetails-lS52tyCb.js","/assets/SkuHistory-C9n1aE5e.js","/assets/Skus-C1LAUrID.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-Ukl3mgmu.js","/assets/Staff-CnaJ6BHi.js","/assets/StaffListAtCheck-CI2LqkNS.js","/assets/StatusBadge-dcRIcJGo.js","/assets/StatusBandsModal-BEgr7ZAt.js","/assets/TargetGoal-B-S6qZXj.js","/assets/Targets-C8-nKCua.js","/assets/TaskerResults-ByyLRHnP.js","/assets/TaskerSettings-CXlbKml_.js","/assets/Tasks-CT_xJPae.js","/assets/TechAnalytics-pUSpSn-_.js","/assets/TechArchive-7yiwdvFp.js","/assets/TechCells-BPZSbfMR.js","/assets/TechEntry-AoMsNfkh.js","/assets/TechJournal-DUfInbnw.js","/assets/TechProblems-BwbH7_mh.js","/assets/TechReport-BLXEZVu0.js","/assets/TechRooms-Dh-CBITD.js","/assets/TechStandards-CgLrGNtn.js","/assets/TelegramClaude-BJw0UcKC.js","/assets/TestProfiles-Ch3FS0EV.js","/assets/TgProfile-WZIrvJ1r.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-cthJOTsr.js","/assets/TranslationsEditor-D0YmnrVg.js","/assets/TrelloAnalytics-DxH0R-fz.js","/assets/TrelloSettings-CFfD3z2k.js","/assets/TrendChart-Cr7jgptg.js","/assets/TripleSpeedometer-BTxkTbe0.js","/assets/Trudoyomkost-BPp0pOUK.js","/assets/UploadDropzone-B68G_txm.js","/assets/UsersActivity-CEzpXqpU.js","/assets/UsersManagement-Cj7Br01n.js","/assets/VerifixPage-2DJpdYF7.js","/assets/VerifixParity-lzIgSoP3.js","/assets/VfxApiMap-DMx6u45E.js","/assets/VfxDictionaries-LpE62MNZ.js","/assets/VfxEmployees-CbOXDqnE.js","/assets/VfxHrMoves-BWMEf8-8.js","/assets/VfxJobs--nkCDseu.js","/assets/VfxPhoto-BDDtWEt5.js","/assets/VfxShifts-Bj9THWoI.js","/assets/VfxState-aPSZsPlA.js","/assets/VfxTimebooks-D_FDzx2s.js","/assets/VfxTimesheet-CoX0k4zd.js","/assets/WatchProgress-aJBVhBUy.js","/assets/WebLogin-D8TSOG7M.js","/assets/WeightsEditor-C5kunxj0.js","/assets/WorkersAttendance-BHtjX3HO.js","/assets/WorkersComposition-CvMWTU3w.js","/assets/WorkersMovements-BmAW29e6.js","/assets/WorkersPage-C6R8RbO0.js","/assets/Zagruzka-C00z7Gjp.js","/assets/ZagruzkaCell-BeyQSR1X.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-gFc1FMh3.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CKnPeWy1.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D0KI0iUZ.js","/assets/broadcastTree-hiSWpuBi.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Bk7p24BS.js","/assets/cellMoveRefusal-CLRbl9WT.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-CcOsA2Ai.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DPDKuLPk.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CrKgu-jA.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-B7Hu5qTS.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-Q3Ha_7pQ.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-CxRzNoeI.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-Cu1HxbZU.css","/assets/index-c2Qp04gg.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-5Ls5DGPq.js","/assets/kundalik-kaizen-Cdq8-wU1.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CCrutd-K.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-oO_40rR_.js","/assets/marks-D6S1T0lq.js","/assets/medShared-BOJsh3k-.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CtHGlqUK.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-hP8AIRj4.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Ckq0BMLQ.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DBAr-6be.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-DLAuWdhd.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-6DA6IRas.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-0mFf2n_U.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-BZcKnmC_.js","/assets/useInfiniteQuery-IUZkkPsK.js","/assets/useLeaveGuard-waHtPkVP.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-BKv8OMcR.js","/assets/useOpenParam-D3XVGtOM.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-BOymKrZf.js","/assets/useStatusBands-_z4dDzgH.js","/assets/useUrlScope-C-crsY46.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-CvqqaKWR.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-CQTFmbKF.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-DBLEMZSd.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-42KGCKbC.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C_pTJQr0.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
