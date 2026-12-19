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

const BUILD = "2026-12-19T12:15:41.910Z";
const PRECACHE = ["/","/assets/AdminPage-4dJuk42g.js","/assets/AdminTabs-tp0UbYjZ.js","/assets/AiKeys-iu9Q8Ywc.js","/assets/AnalysisBoard-CacLgbAG.js","/assets/ApiAccess-Blwyy0HF.js","/assets/AppLauncher-ZorSCmcX.js","/assets/Arc-Bf-SAx4I.js","/assets/Assessment-Dk7aBbve.js","/assets/AssessmentGrade-B0i5WTmq.js","/assets/AssessmentList-CF0yQ3N6.js","/assets/Assistant-BpTof5q6.js","/assets/AttendanceCleanup-CK-mbZhY.js","/assets/AttendanceUpload-C_j5YeNM.js","/assets/AttestSettings-CeRjNrFX.js","/assets/Attestation-lOzajh6E.js","/assets/AuditPhotos-BUFav3kL.js","/assets/AuditTable-CMzXI_c4.js","/assets/Audits-B-bPZ73s.js","/assets/BackButton-BeFTLDAX.js","/assets/BoardHero-BPuh17Vb.js","/assets/BolimsModal-Ci5C1-Sn.js","/assets/Brak-DnYAI03n.js","/assets/BrigadirProfile-udsewenk.js","/assets/BrigadirsKpi-jc4Zm0T5.js","/assets/Broadcast-C_g8d18P.js","/assets/BroadcastReceivers-DzalECA6.js","/assets/BroadcastRecord-D-1jcqIg.js","/assets/CatLockNotice-CYv-o5tR.js","/assets/CategoryLegendModal-B9LQFmBv.js","/assets/CellConcerns-DWs9XzJA.js","/assets/CellDetails-CmWvyIaH.js","/assets/CellFormModal-JDn8ihyk.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-Bdn4uuve.js","/assets/Cells-CaDuM-AV.js","/assets/ColumnFilter-CKo6JDdn.js","/assets/ColumnsPicker-CQkck-B1.js","/assets/CommentsModal-C2uE0ZiO.js","/assets/ComparisonTable-fCE-e2Ry.js","/assets/Concerns-Bl3lvyGJ.js","/assets/ConcernsPieces-ssLYa7xw.js","/assets/ConnectClaude-pevf6B0B.js","/assets/ContainerBolims-D5gmCzbZ.js","/assets/ContainerFlow-CgTq76Fl.js","/assets/ContainerTotalsCard-DXO05EN1.js","/assets/Containers-BfCuv40m.js","/assets/CountStepper-BbRWfn6z.js","/assets/Daily-rFD8CO8N.js","/assets/DataSources-BFhe18rP.js","/assets/DataTable-DVn7AfDF.js","/assets/DateRangePicker-DjdEZYh8.js","/assets/DayReportView-VCWRssnv.js","/assets/DayStepper-B74quFIA.js","/assets/DayStrip-B3QQcCzy.js","/assets/DbBackup-DZvn41a0.js","/assets/Defects-TDXtHE0U.js","/assets/DifferenceBreakdown-BzeSldrQ.js","/assets/DocAudit-CBTagZrZ.js","/assets/DoneNoteModal-CU27QrnN.js","/assets/Downtime-Ca0vDGGb.js","/assets/Education-nfAZR8Go.js","/assets/EducationGuide-DdI-J6ZJ.js","/assets/EducationLesson-Buyb_6oy.js","/assets/EmptyState-CK-RWKHN.js","/assets/Equipment-S9zI-ZY2.js","/assets/EquipmentClean-4JObSIJn.js","/assets/Exam-CyZbMtJ9.js","/assets/ExamAdmin-DHpHCHF4.js","/assets/Factories-OQJu_g1R.js","/assets/FactorySelect-B38Ftmns.js","/assets/Gamification-0MvQL2dK.js","/assets/GroupBadge-DLDUuqam.js","/assets/HeatmapChart-pRqKseVn.js","/assets/HourlyContainers-BKwv1idg.js","/assets/HubSettings-DFCXJVg8.js","/assets/HubTaskDetail-CUpY48mi.js","/assets/HubTasks-N1mz8fvY.js","/assets/IdleCell-CsNE0DkT.js","/assets/IdleOwners-DVv3O-Dm.js","/assets/IdleSolutions-D4nYdYxa.js","/assets/KPICard-zSQNmp3B.js","/assets/Kaizen-DXyYAPlk.js","/assets/Kelish-CLvhDGR9.js","/assets/Kitchen-V3KpLAqh.js","/assets/KpiBits-CnxZX8gH.js","/assets/KpiDeltaCard-jfwEXoIO.js","/assets/KruAudits-BZXNZckh.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-BC5zIxXD.js","/assets/Layout-By4sTuXq.js","/assets/LeaderAppeal-BddIlUhO.js","/assets/LeaderDailyTasks-WfB7jQP7.js","/assets/LeaderDayReport-DuUCZMRV.js","/assets/LeaderNotCounting-DLyV6wuB.js","/assets/LeaderTasksAdmin-CbVp3nk4.js","/assets/LeaderUnitReport-BleZPPB6.js","/assets/Leaderboard-5KiLO8Gw.js","/assets/Leaders-C3VDiFFz.js","/assets/LeadersKpi-BC96Tk4x.js","/assets/Lightbox-DHj5pka7.js","/assets/LiveOverview-DdEaFdCY.js","/assets/Login-CzhDyTfs.js","/assets/Logs-FBe8_PO5.js","/assets/LostWorkers-BdI7zbJC.js","/assets/Meter-C1gbwcWO.js","/assets/NotFound-BkGnP7el.js","/assets/Notifications-fxq6y6d3.js","/assets/NotionTasks-BeOXzXB8.js","/assets/NotionTrackerSettings-DP0Lv2dj.js","/assets/Ontime-C-2u3FIV.js","/assets/OrgChart-BsJhGjcl.js","/assets/Ovens-DPMJunCk.js","/assets/OvensSettings-wXRiERNQ.js","/assets/Overview-D7YDCMJE.js","/assets/OwnerChip-D_njKYwa.js","/assets/Pagination-BajkfaL8.js","/assets/People-FtCK85YR.js","/assets/PerenaladkaFactTable-BZTwsYDw.js","/assets/Permissions-CQwPLfu3.js","/assets/PersonCard-CNUScUoR.js","/assets/PersonTests-G8csHedR.js","/assets/PersonTile-C83RGSF9.js","/assets/PlanFulfillment-CzfBeO9_.js","/assets/Production-lNbG3CbO.js","/assets/ProductionUpload-DbHQti49.js","/assets/Profile-BiOpXHqh.js","/assets/ProfileAvatar-D13lgaGm.js","/assets/ProfilesManagement-_hsz-f1p.js","/assets/ProofCamera-YE_BzEXZ.js","/assets/ProofPhoto-Ctn48aah.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-Dcgr1jCG.js","/assets/RawRows-YMN3v_Rr.js","/assets/Reports-CdouAFmV.js","/assets/RequestStateChip-Dxv46VpI.js","/assets/RichTextEditor-BtuM8Bmr.js","/assets/RoundTimes-IzViGkQ-.js","/assets/SaveState-CY0dFguT.js","/assets/SdPanelSettings-DKL-T1Wq.js","/assets/SearchInput-nFyJ1jcE.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DwUsQVEb.js","/assets/ShiftDaily-BuYeyAP7.js","/assets/ShiftTimes-Btv3TEAr.js","/assets/SkuDetails-NjNWwnae.js","/assets/SkuHistory-BXMUmVDB.js","/assets/Skus-C-0imU8P.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-Dsa5RXXa.js","/assets/Staff-B-9DdVFR.js","/assets/StaffListAtCheck-CZUqzh38.js","/assets/StatusBadge-2OLsLhwy.js","/assets/StatusBandsModal-Dgxp6atM.js","/assets/TargetGoal-CbtZYYXX.js","/assets/Targets-xPYOJx6e.js","/assets/TaskerResults-C654GZr7.js","/assets/TaskerSettings-B5aot1Xc.js","/assets/Tasks-azsD4B9V.js","/assets/TechAnalytics-DhF3L9Yf.js","/assets/TechArchive-BFDfhd6m.js","/assets/TechCells-D_Cldg6r.js","/assets/TechEntry-C6RiQv_o.js","/assets/TechJournal-vVZC7oHx.js","/assets/TechProblems-D-gAJ6TL.js","/assets/TechReport-BU6hWLxq.js","/assets/TechRooms-DfwkgIFp.js","/assets/TechStandards-BBcpkLW0.js","/assets/TelegramClaude-CXaQ-5Px.js","/assets/TestProfiles-CIN7fjw1.js","/assets/TgProfile-B3LkSF4L.js","/assets/TimeWheelPicker-D7BqppNz.js","/assets/Tooltip-javGd8Bj.js","/assets/TranslationsEditor-Bj-Ev4Gw.js","/assets/TrelloAnalytics-BAngMIsT.js","/assets/TrelloSettings-CUdlWRRQ.js","/assets/TrendChart-BuvIQY0v.js","/assets/TripleSpeedometer-Do3RMnX_.js","/assets/Trudoyomkost-CjeIC89d.js","/assets/UploadDropzone-TgdfHl5m.js","/assets/UsersActivity-kSBMJhnz.js","/assets/UsersManagement-D5SYJ3JY.js","/assets/VerifixPage-Ey4l3huU.js","/assets/VerifixParity-BxYKQ12r.js","/assets/VfxApiMap-B_j2J4ff.js","/assets/VfxDictionaries-X7t5fhYp.js","/assets/VfxEmployees-Dd0KWeB6.js","/assets/VfxHrMoves-BqsFgR6R.js","/assets/VfxJobs-CSfCeMSQ.js","/assets/VfxPhoto-DX5knltC.js","/assets/VfxShifts-WprF6PW1.js","/assets/VfxState-BB_eoSMH.js","/assets/VfxTimebooks-B-TE0vTV.js","/assets/VfxTimesheet-ByeURnTD.js","/assets/WatchProgress-Csrv7DJl.js","/assets/WebLogin-B8c6WT0U.js","/assets/WeightsEditor-DF_mhEda.js","/assets/WorkersAttendance-CJYePXeM.js","/assets/WorkersComposition-BQXqXyWw.js","/assets/WorkersMovements-BijV2pHo.js","/assets/WorkersPage-CA1J-B0y.js","/assets/Zagruzka-C7Lh2PMk.js","/assets/ZagruzkaCell-BN4gl97i.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CA4wmCug.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-HVwLjdkE.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Ds4R1YSL.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BUpVBE2J.js","/assets/broadcastTree-B2yfUGuW.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-_tw5MtMQ.js","/assets/cellMoveRefusal-CnWfrPiy.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-DgxGFVwL.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Bq60zu0o.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CesYQw2_.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-V2nAIW5d.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-19N6PU0K.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-B5cbzBkj.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BYKlAOCG.js","/assets/index-z0CLqQx3.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BBhVqtmz.js","/assets/kundalik-kaizen-DoHLR78c.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-D8DHFqFC.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DK-q0bL0.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DOtmoUGq.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-t_QH5eJr.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-JrLxOl-r.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DgXppOpD.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-DY8wn63N.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BRoLa0Bo.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-CqsXkWPP.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-6fV5-ZDS.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DL9BVkr-.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CGeGM2KF.js","/assets/useMutation-DKcE4zLe.js","/assets/useOpenParam-BghsTtYM.js","/assets/useStatusBands-By-EUL5A.js","/assets/useUrlScope-Cp8bzzRm.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-DuSb8u_Z.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-DiLGv7ic.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-swj0fpI4.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-4IY26eUW.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-wmOL3IAB.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
