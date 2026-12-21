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

const BUILD = "2026-12-21T09:39:33.307Z";
const PRECACHE = ["/","/assets/AdminPage-BOyI1M58.js","/assets/AdminTabs-k9JIhnTc.js","/assets/AiKeys-cTQE29FM.js","/assets/AnalysisBoard-1qHUmFv7.js","/assets/ApiAccess-DHSi0Hfd.js","/assets/AppLauncher-BHGyxPnp.js","/assets/Arc-DdpEUHln.js","/assets/Assessment-B1QRA6RB.js","/assets/AssessmentGrade-wRoH1t2m.js","/assets/AssessmentList-CY8AxLlv.js","/assets/Assistant-D5HtVcIf.js","/assets/AttendanceCleanup-BIELbMLd.js","/assets/AttendanceUpload-BCmMtOhD.js","/assets/AttestSettings-G8S1bZHD.js","/assets/Attestation-BpiQWIHe.js","/assets/AuditPhotos-Bl2lUFDI.js","/assets/AuditTable-BAtkRsXi.js","/assets/Audits-CN-bgQLf.js","/assets/BackButton-DeZ_Fv8m.js","/assets/BoardHero-BtKVqTSs.js","/assets/BolimsModal-Ckq-iTwT.js","/assets/Brak-BUweg_ni.js","/assets/BrigadirProfile-BL0Gv1Yf.js","/assets/BrigadirsKpi-Bh97Ig6s.js","/assets/Broadcast-TiaP3yYl.js","/assets/BroadcastReceivers-Dch7TO--.js","/assets/BroadcastRecord-DrRjgblX.js","/assets/CatLockNotice-rr0mZDDI.js","/assets/CategoryLegendModal-BxjEKBWN.js","/assets/CellConcerns-21_Etgx9.js","/assets/CellDetails-B8jklQfY.js","/assets/CellFormModal-BdxgQNHY.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-CbCKmfp-.js","/assets/Cells-n_gcvzwr.js","/assets/ColumnFilter-BnYpi1iZ.js","/assets/ColumnsPicker-Bb9xod83.js","/assets/CommentsModal-CKBborfI.js","/assets/ComparisonTable-B004W3km.js","/assets/Concerns-6e9Swv98.js","/assets/ConcernsPieces-3qUnX2dx.js","/assets/ConnectClaude-BY15udtS.js","/assets/ContainerBolims-D7PB8AXr.js","/assets/ContainerFlow-DjTXTEFZ.js","/assets/ContainerTotalsCard-BlCbwrYb.js","/assets/Containers-CDV4a5Zs.js","/assets/CountStepper-DfOoK5C3.js","/assets/Daily-BcYlywEf.js","/assets/DataSources-BDAlYrXC.js","/assets/DataTable-B0Sr3QtF.js","/assets/DateRangePicker-0EiWYYlN.js","/assets/DayReportView-BRhZUlwL.js","/assets/DayStepper-DV37PtvD.js","/assets/DayStrip-jviSjuUN.js","/assets/DbBackup-BmiUQ3Pm.js","/assets/Defects-BKGm_Crz.js","/assets/DifferenceBreakdown-CzT4od-I.js","/assets/DocAudit-C51_xo8r.js","/assets/DoneNoteModal-DIra60u1.js","/assets/Downtime-Ch7QKzYr.js","/assets/Education-B8XJWnjB.js","/assets/EducationGuide-CIURpIF4.js","/assets/EducationLesson-VhO57zIT.js","/assets/EmptyState-v3H2AkBZ.js","/assets/Equipment-nKDo-bGc.js","/assets/EquipmentClean-gKkzQtVr.js","/assets/Exam-Col8S_X9.js","/assets/ExamAdmin-BLW2slSB.js","/assets/Factories-BZVJiP1P.js","/assets/FactorySelect-SjweQZtM.js","/assets/Gamification-C1vw6WRB.js","/assets/GroupBadge-Cf1XLm0o.js","/assets/HeatmapChart-BhF-dVDr.js","/assets/HourlyContainers-Cbb15OdC.js","/assets/HubSettings-Wl_U_SGx.js","/assets/HubTaskDetail-BrSQtaya.js","/assets/HubTasks-qds4mq3S.js","/assets/IdleCell-ng7APyXZ.js","/assets/IdleOwners-Bk7TCvPp.js","/assets/IdleSolutions-BTrqAIvp.js","/assets/KPICard-D3Y4Gj5p.js","/assets/Kaizen-DbBaj-RQ.js","/assets/Kelish-BoeetR6q.js","/assets/Kitchen-DRm-knPg.js","/assets/KpiBits-CAZ7XQxr.js","/assets/KpiDeltaCard-BLoc5gdx.js","/assets/KruAudits-DqBRTKBB.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-KLonQRk4.js","/assets/Layout-B_7DxlGF.js","/assets/LeaderAppeal-PiCeZ1WE.js","/assets/LeaderDailyTasks-CaseJH-l.js","/assets/LeaderDayReport-tl37JbzC.js","/assets/LeaderNotCounting-EMi3UyoL.js","/assets/LeaderTasksAdmin-CM9zl602.js","/assets/LeaderUnitReport-Bsqpx0ra.js","/assets/Leaderboard-B0DMS3g0.js","/assets/Leaders-B8xmrrbc.js","/assets/LeadersKpi-AxkjHmR0.js","/assets/Lightbox-CJGsVce0.js","/assets/LiveOverview-B9E4EAet.js","/assets/Login-DEMNO_DM.js","/assets/Logs-CWndo4TS.js","/assets/LostWorkers-xq9nlJq0.js","/assets/MailSettings-CVNlWkLS.js","/assets/Mailing-BrQOVgCo.js","/assets/MedCheck-Bks4cqDt.js","/assets/MedPlan-CTUJuqkp.js","/assets/MedToday-CgYxiMcF.js","/assets/MedTrend-6Kn7U0W6.js","/assets/Meter-DWK_MB-I.js","/assets/NotFound-CvgBltHM.js","/assets/Notifications-D6LLbp1Q.js","/assets/NotionTasks-BhmjS40H.js","/assets/NotionTrackerSettings-3gMs8wT8.js","/assets/Ontime-BJfjL9mF.js","/assets/OrgChart-Bi7z09x9.js","/assets/Ovens-BjsJlqsp.js","/assets/OvensSettings-CkgBPh1s.js","/assets/Overview-CKA9XDIr.js","/assets/OwnerChip-CxhsEd2d.js","/assets/Pagination-Dk1MK5kI.js","/assets/People-EWLJa3SV.js","/assets/PerenaladkaFactTable-CV8tn76s.js","/assets/Permissions-BvO77vJm.js","/assets/PersonCard-ShFKIX3X.js","/assets/PersonTests-C4kE-dpO.js","/assets/PersonTile-DXnk8qsK.js","/assets/PlanFulfillment-Bv7U_-S6.js","/assets/Production-CsHOIJ_T.js","/assets/ProductionUpload-DfG-651R.js","/assets/Profile-nkNVQizM.js","/assets/ProfileAvatar-CG3juBJW.js","/assets/ProfilesManagement-CHj0Rp6Z.js","/assets/ProofCamera-CMUbwkWe.js","/assets/ProofPhoto-BIu86PgA.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-DoV09Ptn.js","/assets/RawRows-Dn8H_eTx.js","/assets/Reports-BZv61iWR.js","/assets/RequestStateChip-CBieWAIs.js","/assets/RichTextEditor-BJ061Vz4.js","/assets/RoundTimes-BpZPvxT_.js","/assets/SaveState-1EDrDHzT.js","/assets/SdPanelSettings-DZVuXAYy.js","/assets/SearchInput-B0uyeB2a.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DJCvDeR3.js","/assets/ShiftDaily-IDgUK3G8.js","/assets/ShiftTimes-BkjaxF5e.js","/assets/SkuDetails-CeEBKKI_.js","/assets/SkuHistory-BFGH8BpU.js","/assets/Skus-DlEsjIGf.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-BCtUav12.js","/assets/Staff-CAaGloPx.js","/assets/StaffListAtCheck-OqMXM4CX.js","/assets/StatusBadge-DLtV82dr.js","/assets/StatusBandsModal-DXpXRroT.js","/assets/TargetGoal-CgS0oHkq.js","/assets/Targets-12Ez1Fms.js","/assets/TaskerResults-BliFvXQo.js","/assets/TaskerSettings-6Hx06B_t.js","/assets/Tasks-D0eQ8GxE.js","/assets/TechAnalytics-Cn8cszQk.js","/assets/TechArchive-BAFznOwK.js","/assets/TechCells-CacUlE0E.js","/assets/TechEntry-CIrrISOo.js","/assets/TechJournal-CtwcVCvD.js","/assets/TechProblems-DQAByVKZ.js","/assets/TechReport-CeGBj3LL.js","/assets/TechRooms-DBuRjIUo.js","/assets/TechStandards-BUMJrbQk.js","/assets/TelegramClaude-DCf4gJK6.js","/assets/TestProfiles-xgqaPkzU.js","/assets/TgProfile-D9SCmgPy.js","/assets/TimeWheelPicker-BXOvavzc.js","/assets/Tooltip-D4IrvrYX.js","/assets/TranslationsEditor-PyO0e8oo.js","/assets/TrelloAnalytics-Om7HhGwA.js","/assets/TrelloSettings-D7DNnxRB.js","/assets/TrendChart-CiOT-pPw.js","/assets/TripleSpeedometer-BmEGSCDS.js","/assets/Trudoyomkost-BN2j_4Gk.js","/assets/UploadDropzone-Dq7yrTQk.js","/assets/UsersActivity-D4ZTGQOi.js","/assets/UsersManagement-AmX0Q4mN.js","/assets/VerifixPage-B7Ll5arL.js","/assets/VerifixParity-CE7wmwZd.js","/assets/VfxApiMap-CjEpxMcZ.js","/assets/VfxDictionaries-BzJ9JJXQ.js","/assets/VfxEmployees-BByWLIlC.js","/assets/VfxHrMoves-c5vh_-8s.js","/assets/VfxJobs-CdjR1FIE.js","/assets/VfxPhoto-DmM1CeqO.js","/assets/VfxShifts-DVwUwIN5.js","/assets/VfxState-w-xaC0Xg.js","/assets/VfxTimebooks-dRUpxEei.js","/assets/VfxTimesheet-C9Ox2FrL.js","/assets/WatchProgress-B0DGeJnz.js","/assets/WebLogin-0ca4tKug.js","/assets/WeightsEditor-EiVlaiwP.js","/assets/WorkersAttendance-D8iioQdE.js","/assets/WorkersComposition-CgUQtiYX.js","/assets/WorkersMovements-B8C_iFmr.js","/assets/WorkersPage-Bwr8MB1m.js","/assets/Zagruzka-DpsEW_gk.js","/assets/ZagruzkaCell-C_Zx0Aao.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-heWt8UFb.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-S7LonleH.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-ZpOXY9GJ.js","/assets/broadcastTree-BQWwhVvN.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DYHVoURr.js","/assets/cellMoveRefusal-XZmquKDH.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-6byg0cLa.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-DfBvHMbf.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-HqwjnUzG.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-BNvpH6Lf.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DX86akw4.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-BnXJdI1K.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-CbZLiHcY.css","/assets/index-Fcn-pKGW.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-vxUzpi7Y.js","/assets/kundalik-kaizen-Gbu9pxw4.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-CiRhseQ9.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-Dx1D-98e.js","/assets/marks-nzq_VREI.js","/assets/medShared-ON1NkHGs.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DLGPBuN8.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CoPRa5jt.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-DNOLv-67.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-B3qnz2Qp.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-jaWvfPvI.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BNEDkuRm.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BgHdDQhB.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-BXBh2sDY.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useInfiniteQuery-B-wATFBC.js","/assets/useLeaveGuard-6wjI77gY.js","/assets/useMutation-BpYm2IdA.js","/assets/useOpenParam-CAS0Liu_.js","/assets/useStatusBands-f1dyZKto.js","/assets/useUrlScope-Dsb-7g5Q.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-DLZgxb2a.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-CoGOs-ww.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BJxHxUDC.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DHnI3XPi.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-7py8va1J.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
