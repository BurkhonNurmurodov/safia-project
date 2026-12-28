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

const BUILD = "2026-12-28T08:37:30.330Z";
const PRECACHE = ["/","/assets/AdminPage-DdPGFLtZ.js","/assets/AdminTabs-D_5APr6K.js","/assets/AiKeys-DP4IQSKM.js","/assets/AnalysisBoard-DAP-cIf6.js","/assets/ApiAccess-zZ-j3Dbz.js","/assets/AppLauncher-r6rVTURV.js","/assets/Arc-BU3PeMVA.js","/assets/Assessment-DONOd35k.js","/assets/AssessmentGrade-foWUxZf_.js","/assets/AssessmentList-D0-Tnvin.js","/assets/Assistant-CWsplE_k.js","/assets/AttendanceCleanup-DBtY8xv8.js","/assets/AttendanceUpload-C8mVkE8K.js","/assets/AttestSettings-vxrT_Ehi.js","/assets/Attestation-by8ShOlJ.js","/assets/AuditPhotos-D6Qyvt6e.js","/assets/AuditTable-BfDs4STi.js","/assets/Audits-TF6w6b1M.js","/assets/BackButton-Cote9zsq.js","/assets/BoardHero-q1HHE24F.js","/assets/BolimsModal-CbwTDa6h.js","/assets/Brak-B9qW-nwi.js","/assets/BrigadirProfile-BtCuHHIN.js","/assets/BrigadirsKpi-CQuLAAqz.js","/assets/Broadcast-BeXk_bgz.js","/assets/BroadcastReceivers-BSGT7Glr.js","/assets/BroadcastRecord-BEaXjXxg.js","/assets/CatLockNotice-BAYKd2wy.js","/assets/CategoryLegendModal-CmaQIq2e.js","/assets/CellConcerns-B0hY-k2d.js","/assets/CellDetails-DoTHHAS8.js","/assets/CellFormModal-DBeAhlhq.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-BH4dleQl.js","/assets/CellTodayMark-wEv8HXPx.js","/assets/Cells-BXiuxHjp.js","/assets/ColumnFilter-C-we4Cw7.js","/assets/ColumnsPicker-DWnuyRsU.js","/assets/CommentsModal-DKsSB3Df.js","/assets/ComparisonTable-B7U6pGos.js","/assets/Concerns-YBlhLvD4.js","/assets/ConcernsPieces-DFfABfd2.js","/assets/ConnectClaude-DzYoUqxt.js","/assets/ContainerBolims-BQu3lyam.js","/assets/ContainerFlow-Boid0vYT.js","/assets/ContainerTotalsCard-CNI1pgws.js","/assets/Containers-2XMQ-Hcx.js","/assets/CountStepper-C_7AQ5Dj.js","/assets/Daily-NZXSWZaZ.js","/assets/DataSources-Cxv9BM_x.js","/assets/DataTable-YPvrCYQy.js","/assets/DateRangePicker-DJqS25WG.js","/assets/DayReportView-CE2jl5z6.js","/assets/DayStepper-80QEnUor.js","/assets/DayStrip-MBkV4xna.js","/assets/DbBackup-BUwN4_pV.js","/assets/Defects-BPlUinZE.js","/assets/DifferenceBreakdown-Y5mplIiu.js","/assets/DocAudit-Cv3R68hY.js","/assets/DoneNoteModal-C2_yNsd0.js","/assets/Downtime-BFhtXHV7.js","/assets/Education-BtxeEYMZ.js","/assets/EducationGuide-TMBeh9vt.js","/assets/EducationLesson-d3BAPked.js","/assets/EmptyState-PG0DryG1.js","/assets/Equipment-D9jTwjI0.js","/assets/EquipmentClean-BsPwu8-m.js","/assets/EquipmentPhotos-EL_ZDhxa.js","/assets/Exam-B9G0-B4v.js","/assets/ExamAdmin-CnRAwCA9.js","/assets/Factories-D54laiLC.js","/assets/FactorySelect-DhjL7UCE.js","/assets/Gamification-DFlPgdbP.js","/assets/GroupBadge-Ca9CSTcI.js","/assets/HeatmapChart-BYFsLYf-.js","/assets/HourlyContainers-Y1bZccey.js","/assets/HubSettings-DcTNnHQV.js","/assets/HubTaskDetail-Dl6XSleo.js","/assets/HubTasks-D1IY9EUO.js","/assets/IdleCell-DsIHxkAY.js","/assets/IdleOwners-C-Ds_Eig.js","/assets/IdleSolutions-Dohp90uH.js","/assets/KPICard-DTz5uMkK.js","/assets/Kaizen-D2WiznNd.js","/assets/KaizenSettings-CyqqENC4.js","/assets/Kelish-EQHEh303.js","/assets/Kitchen-CaLz6pv7.js","/assets/KpiBits-B0psRQHD.js","/assets/KpiDeltaCard-BmyWhlkG.js","/assets/KruAudits-B48Hl3MF.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-ov3yFz30.js","/assets/Layout-DiRr2zG3.js","/assets/LeaderAppeal-AYeYuVgN.js","/assets/LeaderDailyTasks-B9QyyE1r.js","/assets/LeaderDayReport-BZBCZ57Z.js","/assets/LeaderNotCounting-COXphGEk.js","/assets/LeaderTasksAdmin-BpcaxCfO.js","/assets/LeaderUnitReport-uW8DKENa.js","/assets/Leaderboard-FqbH-auX.js","/assets/Leaders-Djtrs7NJ.js","/assets/LeadersKpi-RWVw3C0Z.js","/assets/LessonLabel-DxPjtBEL.js","/assets/Lightbox-Dw-kq9b0.js","/assets/LiveOverview-BB6qpCve.js","/assets/Login-DWMzR2xu.js","/assets/Logs-NtqdzlB-.js","/assets/LostWorkers-r_ubVbtN.js","/assets/MailSettings-wyyEO8TK.js","/assets/Mailing-DSp_xrow.js","/assets/MedCheck-B85O5ceq.js","/assets/MedToday-BnFOu_V9.js","/assets/MedTrend-BXV2jf_L.js","/assets/Meter-syf5yChO.js","/assets/NotFound-CwQ1Yq_g.js","/assets/Notifications-C7kNSaOk.js","/assets/NotionTasks-D7EV2nUV.js","/assets/NotionTrackerSettings-CY-ZMUGz.js","/assets/Ontime-WSm6xfFO.js","/assets/OrgChart-DmK7HOo9.js","/assets/Ovens-F3lXHIW9.js","/assets/OvensSettings-D8bcJcS0.js","/assets/Overview-Bde2tIc8.js","/assets/OwnerChip-BJVs_N3c.js","/assets/Pagination-BAi-YnK8.js","/assets/People-DG_2ZWHz.js","/assets/PerenaladkaFactTable-CmDvbRdR.js","/assets/Permissions-CgAFIdif.js","/assets/PersonCard-DXAM4Cej.js","/assets/PersonTests-kpZyr8BJ.js","/assets/PersonTile-CcnpguUo.js","/assets/PlanFulfillment-mxKBSvT8.js","/assets/PlanRequest-2NoxZRy1.js","/assets/PlanRequests-CaBd3ET-.js","/assets/Production-x9-PGL_R.js","/assets/ProductionUpload-D46hMvf2.js","/assets/Profile-B7ba_qGc.js","/assets/ProfileAvatar-CnFK-9o_.js","/assets/ProfilesManagement-C1oRSbqI.js","/assets/ProofCamera-Ce5hlcjV.js","/assets/ProofPhoto-DbRO-AsN.js","/assets/PublicEducation-CmlcyryV.js","/assets/QtyCell-B2x63D9X.js","/assets/Quality-DSv-RhOS.js","/assets/RawRows-BFih1MvQ.js","/assets/Reports-aAtxYkW1.js","/assets/RequestStateChip-BzUvx3yK.js","/assets/RichTextEditor-BhB6dBRK.js","/assets/RoundTimes-VxrHfr06.js","/assets/SaveState-D_ZW35Na.js","/assets/SdPanelSettings-BdmC_EwX.js","/assets/SearchInput-DvGsR7O6.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupSet-DAnJ525P.js","/assets/SetupTimes-3n-RRH2a.js","/assets/ShiftDaily-CMXrR9ln.js","/assets/ShiftTimes-BOJpdePM.js","/assets/SittingWhen-DqKYB8vs.js","/assets/SkuDetails-C3XsWGyd.js","/assets/SkuHistory-CuYz6jCf.js","/assets/Skus-B5PUqEhb.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-CoYJ4LzL.js","/assets/Staff-CUUH4QrI.js","/assets/StaffListAtCheck-CYkLzLPW.js","/assets/StatTile-B_Gr8H95.js","/assets/StatusBadge-Dzj2WLPw.js","/assets/StatusBandsModal-C_daTrN3.js","/assets/TargetGoal-DVT_f0vu.js","/assets/Targets-CAddJkhY.js","/assets/TaskerResults-3yiU8jcP.js","/assets/TaskerSettings-r2t_jt1z.js","/assets/Tasks-DLNN7Bhq.js","/assets/TechAnalytics-C-IcupUc.js","/assets/TechArchive-DTADEcT1.js","/assets/TechCall-DOWfqwUt.js","/assets/TechCallsSettings-BgS-kTO5.js","/assets/TechCells-999Z1zgK.js","/assets/TechEntry-C2Ghi4b7.js","/assets/TechJournal-JV8VGT8J.js","/assets/TechProblems-D_PXQvDt.js","/assets/TechReport-BGbr9h6O.js","/assets/TechRooms-DvOv9chc.js","/assets/TechStandards-BYgh0o1f.js","/assets/TelegramClaude-BZfE2TPh.js","/assets/TestProfiles-DbjtMWtH.js","/assets/TgProfile-DMnWSVFz.js","/assets/TimeWheelPicker-C0V07bH7.js","/assets/Tooltip-QsigHbzv.js","/assets/TranslationsEditor-BJVY2S0g.js","/assets/TrelloAnalytics-CDSaVk94.js","/assets/TrelloSettings-nyGZzcUq.js","/assets/TrendChart-BMlJswHj.js","/assets/TripleSpeedometer-CgK38RRV.js","/assets/Trudoyomkost-Br-lsHkg.js","/assets/UploadDropzone-VOFzThVO.js","/assets/UsersActivity-CfoXx_9W.js","/assets/UsersManagement-2k4-r0to.js","/assets/VerifixPage-Cv19YI4O.js","/assets/VerifixParity-CRUyFDX0.js","/assets/VfxApiMap-Dkebk4-S.js","/assets/VfxDictionaries-uWJClKJP.js","/assets/VfxEmployees-DPh_MDx5.js","/assets/VfxHrMoves-Cgj33KnW.js","/assets/VfxJobs-DmUdSdGw.js","/assets/VfxPhoto-BKv8xn1W.js","/assets/VfxShifts-YhIntIOg.js","/assets/VfxState-B_Dt_wPF.js","/assets/VfxTimebooks-BMIUAyVO.js","/assets/VfxTimesheet-BvmwWKwu.js","/assets/WatchProgress-BXj1xZuh.js","/assets/WebLogin-kyxcmulI.js","/assets/WeightsEditor-B7MkFP56.js","/assets/WorkersAttendance-CiO9L2Oo.js","/assets/WorkersComposition-n97jMTPn.js","/assets/WorkersMovements-DkTgCZFn.js","/assets/WorkersPage-kWErEJig.js","/assets/Zagruzka-B25Qmp9C.js","/assets/ZagruzkaCell-DdVtrcXm.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-B4oY0EWe.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-DI6mQixy.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-CJnBQT-s.js","/assets/attest-U3cnQwlo.jpg","/assets/attestText-BsOAFxGf.js","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BS5UtUtB.js","/assets/broadcastTree-PGLyABfd.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DvwyhL0Y.js","/assets/cellMoveRefusal-CCss1EnR.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-DJd-6AH4.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-2yMe53Y9.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-By_kLxLN.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BEnlZ8Zg.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DCwXMtwA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-DKLlnn8Z.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-B0UZu7G4.css","/assets/index-CDoLKn1U.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BpDnlFkh.js","/assets/kundalik-kaizen-CY2Sm2M2.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-PJNYW-Fm.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-BmpTacsV.js","/assets/marks-EWVGvRW5.js","/assets/medShared-BsPD7WuN.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-Cn_N6Cbq.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CZYtNDrx.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DCbDaZcU.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/phone-call-BhoSlbx7.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-syJNxqZe.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Br9kQVgc.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BiT5wzCG.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-DSzEcgRQ.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-BkzjmB4f.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-PahGJquM.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Cim8GoR8.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-BjZMBxdJ.js","/assets/useInfiniteQuery-CQzHDxk6.js","/assets/useLeaveGuard-BvZMQBF2.js","/assets/useMutation-DjqbH_hd.js","/assets/useOpenParam-C8QEg0ox.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-DTxijwmR.js","/assets/useStatusBands-BYt6B0vw.js","/assets/useUrlScope-BQ0n6uFR.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-D2eP4HDX.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-D2CFTiPj.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BPNOnQ5G.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-D0Ynk3_X.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-DXOktHw5.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
