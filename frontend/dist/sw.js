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

const BUILD = "2026-12-28T05:46:46.760Z";
const PRECACHE = ["/","/assets/AdminPage--l7OGp5S.js","/assets/AdminTabs-WlvOjXvT.js","/assets/AiKeys-DrIb_sFS.js","/assets/AnalysisBoard-RqpbrDRn.js","/assets/ApiAccess-DSw1X2Pv.js","/assets/AppLauncher-CdzDSw4I.js","/assets/Arc-CWy9VBbM.js","/assets/Assessment-BsrT-0Hn.js","/assets/AssessmentGrade-SrTFCJ35.js","/assets/AssessmentList-Ds0vZsSo.js","/assets/Assistant-B-EnwsTC.js","/assets/AttendanceCleanup-DZBNAkJp.js","/assets/AttendanceUpload-BG_lluaH.js","/assets/AttestSettings-BiRlURAJ.js","/assets/Attestation-D1dmEVaN.js","/assets/AuditPhotos-BW4W2ciZ.js","/assets/AuditTable-C1-aO5YP.js","/assets/Audits-Cw98Lpfo.js","/assets/BackButton-mrKF0eQP.js","/assets/BoardHero-BGOW3DkH.js","/assets/BolimsModal-BcbkQoqC.js","/assets/Brak-D5qbNUgW.js","/assets/BrigadirProfile-B0N5M-To.js","/assets/BrigadirsKpi-DLEkvf07.js","/assets/Broadcast-CHMDd6dd.js","/assets/BroadcastReceivers-N88E3RFy.js","/assets/BroadcastRecord-DORTw4BF.js","/assets/CatLockNotice-VMLqLrXP.js","/assets/CategoryLegendModal-vl4luEL7.js","/assets/CellConcerns-CU8smSQj.js","/assets/CellDetails-DAIC11b-.js","/assets/CellFormModal-DsLpus75.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-D-sDa22x.js","/assets/CellTodayMark-wEv8HXPx.js","/assets/Cells-D57IvMTC.js","/assets/ColumnFilter-CBqxX8R7.js","/assets/ColumnsPicker-6Svg-JqG.js","/assets/CommentsModal-onT99RR7.js","/assets/ComparisonTable-CsGX1-8Y.js","/assets/Concerns-CZnDnfSA.js","/assets/ConcernsPieces-E2RcIEAT.js","/assets/ConnectClaude-Bi7Uk_BP.js","/assets/ContainerBolims-KY4xYflJ.js","/assets/ContainerFlow-DIa0VXSQ.js","/assets/ContainerTotalsCard-D7bHCitQ.js","/assets/Containers-BsDRte2e.js","/assets/CountStepper-Dn7QYk2O.js","/assets/Daily-CKkMQ-OT.js","/assets/DataSources-GeoB7hKW.js","/assets/DataTable-QL9Qe8V6.js","/assets/DateRangePicker-VdnzQuqK.js","/assets/DayReportView-CpWii-lM.js","/assets/DayStepper-Di0ghJFO.js","/assets/DayStrip-RvwAn_Ra.js","/assets/DbBackup-Bgp8Wvqq.js","/assets/Defects-Zk14i8x4.js","/assets/DifferenceBreakdown-Bmb9f5gd.js","/assets/DocAudit-Dw55D24N.js","/assets/DoneNoteModal-Ci50CV_2.js","/assets/Downtime-CM4SB2Dm.js","/assets/Education-D6mUfCyj.js","/assets/EducationGuide-DT8MRoN4.js","/assets/EducationLesson-DH2e2p5Z.js","/assets/EmptyState-DW23H3iR.js","/assets/Equipment-C92szC55.js","/assets/EquipmentClean-BDbxf_Ue.js","/assets/Exam-8z9JldB4.js","/assets/ExamAdmin-DKRaXfyl.js","/assets/Factories-QqIVNhvw.js","/assets/FactorySelect-C7eEFwd6.js","/assets/Gamification-YpmOVJSL.js","/assets/GroupBadge-C42yjBBR.js","/assets/HeatmapChart-CVgxC-yd.js","/assets/HourlyContainers-D_hk2UQB.js","/assets/HubSettings-ex__TCTz.js","/assets/HubTaskDetail-a32DKViP.js","/assets/HubTasks-CGmXegaL.js","/assets/IdleCell-CIw_H3SU.js","/assets/IdleOwners-TCb1XcB6.js","/assets/IdleSolutions-nJkC0jeN.js","/assets/KPICard-Dw6klNQa.js","/assets/Kaizen-BwTKo_rW.js","/assets/KaizenSettings-CTTRV66N.js","/assets/Kelish-DdOrWiu6.js","/assets/Kitchen-t6Vc0uMD.js","/assets/KpiBits-nh4OZJww.js","/assets/KpiDeltaCard-BoL_zwAk.js","/assets/KruAudits-Br5bd4xA.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-Ed7f_c-k.js","/assets/Layout-DxqxkXwm.js","/assets/LeaderAppeal-BSuDSztL.js","/assets/LeaderDailyTasks-Dj-dA9oh.js","/assets/LeaderDayReport-DVm5XA50.js","/assets/LeaderNotCounting-CQx4t9tB.js","/assets/LeaderTasksAdmin-CqPZN0LY.js","/assets/LeaderUnitReport-CwKbKz2G.js","/assets/Leaderboard-s5vURJHm.js","/assets/Leaders-Cejs2GXQ.js","/assets/LeadersKpi-DK9X6_mR.js","/assets/LessonLabel-CEMWSbEE.js","/assets/Lightbox-BE_Eit-9.js","/assets/LiveOverview-BBSnqQWR.js","/assets/Login-DRnRZdtp.js","/assets/Logs-6DPYhywI.js","/assets/LostWorkers-CxqTlkaQ.js","/assets/MailSettings-Dsi2avKn.js","/assets/Mailing-B5n5J9rh.js","/assets/MedCheck-DW8a3d_v.js","/assets/MedToday-COmi_fhz.js","/assets/MedTrend-BfHBh_Wt.js","/assets/Meter-D5vqeMAF.js","/assets/NotFound-mtjDuLBj.js","/assets/Notifications-MmuFDBsH.js","/assets/NotionTasks-DoN8dReH.js","/assets/NotionTrackerSettings-DPGdaLGh.js","/assets/Ontime-DE0Or4mb.js","/assets/OrgChart-DAU-8JV6.js","/assets/Ovens-BlqqmTzc.js","/assets/OvensSettings-scGcvlu_.js","/assets/Overview-pfgdm_wB.js","/assets/OwnerChip-CDS5rUJb.js","/assets/Pagination-BZGDB-M0.js","/assets/People-B2ZEuNBG.js","/assets/PerenaladkaFactTable-CyMJOUeZ.js","/assets/Permissions-D8sxqrnl.js","/assets/PersonCard-ugnB51Sj.js","/assets/PersonTests-BiBE0XM4.js","/assets/PersonTile-CbypYxMD.js","/assets/PlanFulfillment-Cqh0I6jw.js","/assets/PlanRequest-DWwBrsaL.js","/assets/PlanRequests-6NvfzD0k.js","/assets/Production-LjlEBbQ5.js","/assets/ProductionUpload-Dv_ck7kX.js","/assets/Profile-BX1190XC.js","/assets/ProfileAvatar-DvZfyN83.js","/assets/ProfilesManagement-CjMBOyti.js","/assets/ProofCamera-7Jwn1XEx.js","/assets/ProofPhoto-2hEfUdWu.js","/assets/PublicEducation-CRrJZS4Q.js","/assets/QtyCell-B2x63D9X.js","/assets/Quality-BHgA-5gb.js","/assets/RawRows-CaUf2uBI.js","/assets/Reports-DxjwQ4Lm.js","/assets/RequestStateChip-BUrOIis5.js","/assets/RichTextEditor-KbqsWiT9.js","/assets/RoundTimes-C2IXQdx1.js","/assets/SaveState-BgpscSpl.js","/assets/SdPanelSettings-B8eWDr_E.js","/assets/SearchInput-299Hq0np.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-Dv1ZsDnz.js","/assets/ShiftDaily-Dg8f8JX6.js","/assets/ShiftTimes-C0NbJR_G.js","/assets/SittingWhen-Dm2O5YHy.js","/assets/SkuDetails-C9Bj5AtO.js","/assets/SkuHistory-BD_bhH5N.js","/assets/Skus-DM4zXzER.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-DYfXsRhv.js","/assets/Staff-BVEf-1WN.js","/assets/StaffListAtCheck-YYSfTT8M.js","/assets/StatTile-B_Gr8H95.js","/assets/StatusBadge-q7DCPiKv.js","/assets/StatusBandsModal-CR7D2Mel.js","/assets/TargetGoal-Mgvvo9jl.js","/assets/Targets-BrHqbMS8.js","/assets/TaskerResults-DjDQkDIx.js","/assets/TaskerSettings-u0bkEJnT.js","/assets/Tasks-Cl3l2h0S.js","/assets/TechAnalytics-Bu3OswAl.js","/assets/TechArchive-CkH8Yi4c.js","/assets/TechCall-D8LL4dej.js","/assets/TechCallsSettings-DfTP0Oa6.js","/assets/TechCells-1n26lffo.js","/assets/TechEntry-DkqkS_nY.js","/assets/TechJournal-D-Uh0CNd.js","/assets/TechProblems-BlMcURSA.js","/assets/TechReport-Id49rk9e.js","/assets/TechRooms-3cCUcgGV.js","/assets/TechStandards-BejKoQ11.js","/assets/TelegramClaude-DWwRBNq6.js","/assets/TestProfiles-B7pD-wMw.js","/assets/TgProfile-CXQujwqQ.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-DyP3dkOt.js","/assets/TranslationsEditor-B65HM4kv.js","/assets/TrelloAnalytics-CgSeVjzW.js","/assets/TrelloSettings-DaU3wWJy.js","/assets/TrendChart-cSuqBLMp.js","/assets/TripleSpeedometer-Dn8R34R9.js","/assets/Trudoyomkost-Dk7zrQbk.js","/assets/UploadDropzone-7ezujxVF.js","/assets/UsersActivity-DlKlqY6L.js","/assets/UsersManagement-hr-yw-q7.js","/assets/VerifixPage-CNc2nbZk.js","/assets/VerifixParity-CzGQKPMv.js","/assets/VfxApiMap-8vJMAJjn.js","/assets/VfxDictionaries-CZroJMAe.js","/assets/VfxEmployees-DZQA5pzt.js","/assets/VfxHrMoves-C61RmFts.js","/assets/VfxJobs-gK8Ibzmc.js","/assets/VfxPhoto-CHyFHnE2.js","/assets/VfxShifts-W-mJjf02.js","/assets/VfxState-D2uPTice.js","/assets/VfxTimebooks-BVHvHZbf.js","/assets/VfxTimesheet-wxdy_GGT.js","/assets/WatchProgress-BbhAssqT.js","/assets/WebLogin-DYI4aJgj.js","/assets/WeightsEditor-CUPfwVgU.js","/assets/WorkersAttendance-Db9vGVH9.js","/assets/WorkersComposition-BJGdkh6r.js","/assets/WorkersMovements-0J44kMk6.js","/assets/WorkersPage-Bmx16iya.js","/assets/Zagruzka-C5LgN1XL.js","/assets/ZagruzkaCell-DbwsYTyV.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-B4oY0EWe.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-D4L7KkNq.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DVuTiitv.js","/assets/attest-U3cnQwlo.jpg","/assets/attestText-BsOAFxGf.js","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DKBvDV27.js","/assets/broadcastTree-DLKfR6CJ.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-D-vukJ2w.js","/assets/cellMoveRefusal-DhwkKz3W.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-CEZST-OD.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-BZAh2nW3.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-Bi6IdH3t.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-0QTXnXaa.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-Q3Ha_7pQ.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-kw7otYpk.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BgSETX_U.js","/assets/index-CTMj6xHd.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CZklivh3.js","/assets/kundalik-kaizen-Cdq8-wU1.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-0vQYL1zt.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-FVugrFwT.js","/assets/marks-DU-Df19-.js","/assets/medShared-o-elZht7.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-Cn_N6Cbq.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CZYtNDrx.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-B30ajQE8.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/phone-call-BhoSlbx7.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-JSx6yq6n.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DEf42LYz.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-CYzWBjBl.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-DSzEcgRQ.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-gtmwAH2m.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CS7bER8O.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-B2m9NO0q.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-DL1y8wcr.js","/assets/useInfiniteQuery-DYD9GUy2.js","/assets/useLeaveGuard--7d7YgNT.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-BL1VI_9l.js","/assets/useOpenParam-CpGNfJSY.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-BZMbkz3b.js","/assets/useStatusBands-ggrE56We.js","/assets/useUrlScope-rdLAVrAS.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-EW0hyquA.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-GtJci0kM.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BRS-ZQQN.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Bvbx5_BU.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C_pTJQr0.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
