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

const BUILD = "2026-12-21T07:20:50.424Z";
const PRECACHE = ["/","/assets/AdminPage-Cll7I2tJ.js","/assets/AdminTabs-D-C97DB5.js","/assets/AiKeys-BR3wVcRM.js","/assets/AnalysisBoard-HoB6E4hL.js","/assets/ApiAccess-K_LnmQWE.js","/assets/AppLauncher-BIGB5wnj.js","/assets/Arc-BmWj5W7c.js","/assets/Assessment--2UHOAHe.js","/assets/AssessmentGrade-C3Y47Aw_.js","/assets/AssessmentList-O6O5HPLg.js","/assets/Assistant-o0G9K5lG.js","/assets/AttendanceCleanup-CTgd8L8m.js","/assets/AttendanceUpload--_EgwOKI.js","/assets/AttestSettings-D9BwzLMz.js","/assets/Attestation-Bl1H70z8.js","/assets/AuditPhotos-G2qh1d16.js","/assets/AuditTable-BzUvs4PQ.js","/assets/Audits-BL4gZxfN.js","/assets/BackButton-D9wN4Saw.js","/assets/BoardHero-Dz5y3YOC.js","/assets/BolimsModal-BTiEGX_h.js","/assets/Brak-X0iVN1eY.js","/assets/BrigadirProfile-xW7mXd0m.js","/assets/BrigadirsKpi-BMx-Id1L.js","/assets/Broadcast-DXPffQWS.js","/assets/BroadcastReceivers-CC1z9Ood.js","/assets/BroadcastRecord-YUu-gcai.js","/assets/CatLockNotice-BFTLjqKj.js","/assets/CategoryLegendModal-XRFaln2_.js","/assets/CellConcerns-C7mRBacK.js","/assets/CellDetails-DUIExMjE.js","/assets/CellFormModal-BBFqrWvI.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-fhXSEbim.js","/assets/Cells-BJKJvpyk.js","/assets/ColumnFilter-BDfBrOpR.js","/assets/ColumnsPicker-C0flaWoN.js","/assets/CommentsModal-DjlaMWue.js","/assets/ComparisonTable-BqksDyMA.js","/assets/Concerns-CJZReKyE.js","/assets/ConcernsPieces-CwodMpBg.js","/assets/ConnectClaude-uHeh0irq.js","/assets/ContainerBolims-0MFAXlbB.js","/assets/ContainerFlow-BYbsxUuL.js","/assets/ContainerTotalsCard-CmHiHdwI.js","/assets/Containers-JYtvd7kd.js","/assets/CountStepper-C0Fv144_.js","/assets/Daily-BmZfis00.js","/assets/DataSources-B9iuu3yP.js","/assets/DataTable-DkSQIgbH.js","/assets/DateRangePicker-JjSs9YvJ.js","/assets/DayReportView-BthM0mYN.js","/assets/DayStepper-D09TCWNj.js","/assets/DayStrip-CajOT9sS.js","/assets/DbBackup-BscEPfOe.js","/assets/Defects-CMhmC_Ff.js","/assets/DifferenceBreakdown-DnxTR6QS.js","/assets/DocAudit-pEh9YmdG.js","/assets/DoneNoteModal-23w2768b.js","/assets/Downtime-DBh82MNn.js","/assets/Education-BlsiuzEH.js","/assets/EducationGuide-Dw2IOEap.js","/assets/EducationLesson-WUv3f7AH.js","/assets/EmptyState-DaviNV4c.js","/assets/Equipment-BMvJYzFR.js","/assets/EquipmentClean-i5vpphTG.js","/assets/Exam-BoPb-zRV.js","/assets/ExamAdmin-D4ShTNaF.js","/assets/Factories-B6HQktO9.js","/assets/FactorySelect-CjWS4BOZ.js","/assets/Gamification-B0CEl6a0.js","/assets/GroupBadge-CmyxhA3o.js","/assets/HeatmapChart-C49MfriX.js","/assets/HourlyContainers-CJ7RfuJ-.js","/assets/HubSettings-9b8XpQWs.js","/assets/HubTaskDetail-qhiGIB4m.js","/assets/HubTasks-DuBqMsQW.js","/assets/IdleCell-9Xr_q_i3.js","/assets/IdleOwners-Dau8MFTF.js","/assets/IdleSolutions-D5dIN3_j.js","/assets/KPICard-DvaWSN4o.js","/assets/Kaizen-DUxfB53N.js","/assets/Kelish-CW41zSIW.js","/assets/Kitchen-B_VVaahU.js","/assets/KpiBits-BIg8n_8U.js","/assets/KpiDeltaCard-Ck1HrGFG.js","/assets/KruAudits-Bm5IiLX-.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-BDntS_pI.js","/assets/Layout-J5PRyeMn.js","/assets/LeaderAppeal-BEdSfUxY.js","/assets/LeaderDailyTasks-CF8K2WQL.js","/assets/LeaderDayReport-9TTNJsTt.js","/assets/LeaderNotCounting--ALV98Uu.js","/assets/LeaderTasksAdmin-buFE4dWb.js","/assets/LeaderUnitReport-BqVZRwdu.js","/assets/Leaderboard-DMZ24QoX.js","/assets/Leaders-D_OVhX10.js","/assets/LeadersKpi-DAbhl2px.js","/assets/Lightbox-DAZih8yQ.js","/assets/LiveOverview-D1u4fccX.js","/assets/Login-DyY0xnV2.js","/assets/Logs-DdFHwyQw.js","/assets/LostWorkers-C7SNj1hR.js","/assets/MailSettings-C6LZwybn.js","/assets/Mailing-l59hs-se.js","/assets/MedCheck-N-XJH5m0.js","/assets/Meter-Bxjvvdeh.js","/assets/NotFound-egLVUhKY.js","/assets/Notifications-CqspC0Ea.js","/assets/NotionTasks-B5VY38kR.js","/assets/NotionTrackerSettings-DYIwq9W6.js","/assets/Ontime-DYRFRfgO.js","/assets/OrgChart-DwYeeCgY.js","/assets/Ovens-CREu79SX.js","/assets/OvensSettings-BqCN2S4K.js","/assets/Overview-Ccnq6U6Z.js","/assets/OwnerChip-ByNjC6WS.js","/assets/Pagination-DLlCyfhf.js","/assets/People-LucSYDaR.js","/assets/PerenaladkaFactTable-DL3YaryX.js","/assets/Permissions-j7RY2jFF.js","/assets/PersonCard-CiBUxlBP.js","/assets/PersonTests-BRGp6A9K.js","/assets/PersonTile-BUuu0As0.js","/assets/PlanFulfillment-By10DSXT.js","/assets/Production-BMPv4N-L.js","/assets/ProductionUpload-BqwdhsSR.js","/assets/Profile-D4MNwth3.js","/assets/ProfileAvatar-CoaMJKGF.js","/assets/ProfilesManagement-CPM8kEF4.js","/assets/ProofCamera-DysoT0oU.js","/assets/ProofPhoto-rb-7u4WV.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-B427WNtG.js","/assets/RawRows-D9IUbp-m.js","/assets/Reports-ip4MCEb-.js","/assets/RequestStateChip-D0U6S052.js","/assets/RichTextEditor-D29jPBLm.js","/assets/RoundTimes-DdsHI5Xz.js","/assets/SaveState-CisP8cqe.js","/assets/SdPanelSettings-D3T2w62y.js","/assets/SearchInput-DilVWi1z.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-CyCFDOs1.js","/assets/ShiftDaily-BBkAQAvx.js","/assets/ShiftTimes-C5uooNL_.js","/assets/SkuDetails-mN4HSKEP.js","/assets/SkuHistory-Bi3w9v0d.js","/assets/Skus-BOOsOlc5.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-DwoO_itK.js","/assets/Staff-B3EINq4u.js","/assets/StaffListAtCheck-e6fHvWiW.js","/assets/StatusBadge-BeZroRwu.js","/assets/StatusBandsModal-DzMoHKdZ.js","/assets/TargetGoal-DOGMve4Y.js","/assets/Targets-CR2xz3p1.js","/assets/TaskerResults-CYdRJHSZ.js","/assets/TaskerSettings-CZUdcEDZ.js","/assets/Tasks-DOyUZ2tH.js","/assets/TechAnalytics-Abk4o4JL.js","/assets/TechArchive-DW_OgKc8.js","/assets/TechCells-B1fJEkeB.js","/assets/TechEntry-DyFGDlUD.js","/assets/TechJournal-CNOlWytt.js","/assets/TechProblems-Bz5YhdeH.js","/assets/TechReport-rLaNRm1D.js","/assets/TechRooms-BcHRUR_l.js","/assets/TechStandards-C0cu2Ds6.js","/assets/TelegramClaude-YkwEYyUu.js","/assets/TestProfiles-DrnI5dqy.js","/assets/TgProfile-_NSMVnj1.js","/assets/TimeWheelPicker-BuiS4UqV.js","/assets/Tooltip-DvuzMuTv.js","/assets/TranslationsEditor-ktfILbra.js","/assets/TrelloAnalytics-DdqgsDCA.js","/assets/TrelloSettings-DayadxQt.js","/assets/TrendChart-CKY59coy.js","/assets/TripleSpeedometer-DrCcTRH0.js","/assets/Trudoyomkost-CkquuHf0.js","/assets/UploadDropzone-e3uij4co.js","/assets/UsersActivity-B7E7gSAy.js","/assets/UsersManagement-BWt7bt-A.js","/assets/VerifixPage-B9ZWLYJO.js","/assets/VerifixParity-DemA4MF9.js","/assets/VfxApiMap-CsrxlK5J.js","/assets/VfxDictionaries-KtRWjF0P.js","/assets/VfxEmployees-DW7eCpqr.js","/assets/VfxHrMoves-DX3eo5yN.js","/assets/VfxJobs-qdsS_Osc.js","/assets/VfxPhoto-BQxrc7gi.js","/assets/VfxShifts-DbNU5I2K.js","/assets/VfxState-Df6-vKkk.js","/assets/VfxTimebooks-wnvFbBtJ.js","/assets/VfxTimesheet-CY4j10Wx.js","/assets/WatchProgress-9QVkIzzV.js","/assets/WebLogin-Dv4AVA3Z.js","/assets/WeightsEditor-Dfw_HAGw.js","/assets/WorkersAttendance-CK4dvzfX.js","/assets/WorkersComposition-caVs15XQ.js","/assets/WorkersMovements-2iLZEGNi.js","/assets/WorkersPage-71VlJjnV.js","/assets/Zagruzka-S_ZCMNZJ.js","/assets/ZagruzkaCell-BQEAk3eJ.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-Dgn44DHr.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DhFrDCRH.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CbH16tz1.js","/assets/broadcastTree-nnq1GMkA.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-NjelJRvp.js","/assets/cellMoveRefusal-DE2_agHZ.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-BtNbeoIB.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C-xkprnF.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-ts7UHZM9.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BrH1GajI.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CbQyXJXG.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-BF4oeQ-Y.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-7676KmOj.css","/assets/index-DMJ6RKB8.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-i1gegDZx.js","/assets/kundalik-kaizen-13JvXNgd.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CDsqOWCn.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-Cl46lzNX.js","/assets/marks-Bru_4qnL.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CV7DywLE.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-BZfUo3CE.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Cstda-Uo.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DTRV9_Th.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DUjX0SYo.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-CiVlbJmA.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Gv4SQzBf.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-DMdAfl8D.js","/assets/useLeaveGuard-D0XQYmSW.js","/assets/useMutation-B4hkUnkM.js","/assets/useOpenParam-BSLiiAUy.js","/assets/useStatusBands-puTqTK2W.js","/assets/useUrlScope-CF3YMsVF.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-CMA1xE8h.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-DGXvr_Hn.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-6f3b6qx3.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BOD78Yam.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-RPV2q8WL.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
