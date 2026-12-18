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

const BUILD = "2026-12-18T09:11:40.845Z";
const PRECACHE = ["/","/assets/AdminPage-DxoEYFyc.js","/assets/AdminTabs-Dk5-JLHt.js","/assets/AiKeys-CPBhHarT.js","/assets/AnalysisBoard-M2AJdrOV.js","/assets/ApiAccess-n-uKWEbL.js","/assets/AppLauncher-CMEjTW4T.js","/assets/Arc-DvJK1k77.js","/assets/Assessment-B1djcL9P.js","/assets/AssessmentGrade-AbYCquE5.js","/assets/AssessmentList-CN3wor2I.js","/assets/Assistant-CIo48H4q.js","/assets/AttendanceCleanup-BdVWEGQp.js","/assets/AttendanceUpload-D5WLir8G.js","/assets/AuditPhotos-DS_YOaDF.js","/assets/AuditTable-Bz0YXksR.js","/assets/Audits-CfSFGOcu.js","/assets/BackButton-DoKY3qeM.js","/assets/BoardHero-cU4t3Q9P.js","/assets/BolimsModal-DFFVkWh9.js","/assets/Brak-Bw-ay9Gl.js","/assets/BrigadirProfile-zmJTbzBf.js","/assets/BrigadirsKpi-hxIXkcI0.js","/assets/Broadcast-Cg9ARpss.js","/assets/BroadcastReceivers-CLoJTjfm.js","/assets/BroadcastRecord-DwMVWD-A.js","/assets/CatLockNotice-3bZE_zVy.js","/assets/CategoryLegendModal-CJeddFh7.js","/assets/CellConcerns-BejsXwLA.js","/assets/CellDetails-DnflxEY7.js","/assets/CellFormModal-CNpQy4JQ.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-Db0J2Sgi.js","/assets/Cells-DUDqgmii.js","/assets/ColumnFilter-BIHvod1i.js","/assets/ColumnsPicker-CZsvtaKH.js","/assets/CommentsModal-BhhGuthJ.js","/assets/ComparisonTable-q-RJtjNf.js","/assets/Concerns-imC7AWx5.js","/assets/ConcernsPieces-Cuz9y3Mi.js","/assets/ConnectClaude-C4DHU659.js","/assets/ContainerBolims-Cq86RrgM.js","/assets/ContainerFlow-D63AjXNi.js","/assets/ContainerTotalsCard-DVxLvzoh.js","/assets/Containers-iA2e3dPo.js","/assets/CountStepper-CcIp12rI.js","/assets/Daily-RaZrZ3Ed.js","/assets/DataSources-CC617yHC.js","/assets/DataTable-BV7KlkDD.js","/assets/DateRangePicker-CcSWTSLT.js","/assets/DayReportView-D1u_S1Mo.js","/assets/DayStepper-DuOKgtn7.js","/assets/DayStrip-CC119sPz.js","/assets/DbBackup-Dg1o-R17.js","/assets/Defects-COVklJTO.js","/assets/DifferenceBreakdown-DtfhfdE1.js","/assets/DocAudit-Do_8-wK-.js","/assets/DoneNoteModal-Bct1q_E4.js","/assets/Downtime-Cx2qWjH5.js","/assets/Education-CeI3nvkN.js","/assets/EducationGuide-CFRm_AdS.js","/assets/EducationLesson-BJt1bxwn.js","/assets/EmptyState-cGdF2ewl.js","/assets/Equipment-vbDkDy6h.js","/assets/EquipmentClean-BgJSiqae.js","/assets/Exam-Cug0J_ki.js","/assets/ExamAdmin-hf45Skya.js","/assets/Factories-DPuFVsFq.js","/assets/FactorySelect-SfRHIDog.js","/assets/Gamification-DaSzhfTZ.js","/assets/GroupBadge-DjiAB5Cg.js","/assets/HeatmapChart-DDR-JzZz.js","/assets/HourlyContainers-B57VjLml.js","/assets/HubSettings-Ckz--XRA.js","/assets/HubTaskDetail-DN69EblQ.js","/assets/HubTasks-D6nJFgD2.js","/assets/IdleCell-6LXE_NZW.js","/assets/IdleOwners-DnrluIzP.js","/assets/IdleSolutions-K2rS_J07.js","/assets/KPICard-D0OGD_Vw.js","/assets/Kaizen-lgGfxipg.js","/assets/Kelish-Cy7C-OFo.js","/assets/Kitchen-BRHwkT8f.js","/assets/KpiBits-_RWiG8mh.js","/assets/KpiDeltaCard-Bx1anJxb.js","/assets/KruAudits-DdrRQca_.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-C8J49DBz.js","/assets/Layout-BEyyFino.js","/assets/LeaderAppeal-CWRXVKXJ.js","/assets/LeaderDailyTasks-C6SvtH1m.js","/assets/LeaderDayReport-pGfehERG.js","/assets/LeaderNotCounting-BVm8pevL.js","/assets/LeaderTasksAdmin-RnwUa8V3.js","/assets/LeaderUnitReport-DuD0C9tc.js","/assets/Leaderboard-DRlU7uzi.js","/assets/Leaders-D_ia4Jaq.js","/assets/LeadersKpi-D-tOrNrc.js","/assets/Lightbox-LD_QRNF9.js","/assets/LiveOverview-YF5Qhnwx.js","/assets/Login-DwtWd43O.js","/assets/Logs-Bw6Ocxdb.js","/assets/LostWorkers-BZkehzyF.js","/assets/Meter-OlK_Qwjn.js","/assets/NotFound-DcjBkWUK.js","/assets/Notifications-COTef_rO.js","/assets/NotionTasks-Y-AgMzQj.js","/assets/NotionTrackerSettings-o2ucQ7QS.js","/assets/Ontime-upnwj61w.js","/assets/OrgChart-Bo-IMISj.js","/assets/Ovens-D2auHeMG.js","/assets/OvensSettings-XNQvcsCl.js","/assets/Overview-D_A1CAiT.js","/assets/OwnerChip-sWDdqFmt.js","/assets/Pagination-DDoPn7h1.js","/assets/People-BG4tKo7P.js","/assets/PerenaladkaFactTable---4dkbAp.js","/assets/Permissions-Cp9obT_s.js","/assets/PersonCard-Ox5nhQbQ.js","/assets/PersonTile-BR7kKplk.js","/assets/PlanFulfillment-yTEKpCuH.js","/assets/Production-BtIt3hyF.js","/assets/ProductionUpload-CRosjFZz.js","/assets/Profile-BBV99Ht9.js","/assets/ProfileAvatar-BW762PAk.js","/assets/ProfilesManagement-Bnf9pv35.js","/assets/ProofCamera-CAn7KXYa.js","/assets/ProofPhoto-SLU_npg8.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-D-nCtnGa.js","/assets/RawRows-Bbd5dGdk.js","/assets/Reports-D-VyYfgL.js","/assets/RequestStateChip-CDrt4TWt.js","/assets/RichTextEditor-BYKKiSMJ.js","/assets/RoundTimes-mMtkIbQT.js","/assets/SaveState-BHHlFG-W.js","/assets/SdPanelSettings-D2dEu1J7.js","/assets/SearchInput-BVc-gU_Q.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-ElDhT88p.js","/assets/ShiftDaily-CuC8ty9F.js","/assets/ShiftTimes-bW1cLyOU.js","/assets/SkuDetails-zY8HFe2F.js","/assets/SkuHistory-CV0XgNZY.js","/assets/Skus-DkT5ME0F.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-DKUrxz1L.js","/assets/Staff-C3r41EG1.js","/assets/StaffListAtCheck-Bl6CJ_Gv.js","/assets/StatusBadge-BNTROb7L.js","/assets/StatusBandsModal-myMPumBZ.js","/assets/TargetGoal-Cy_RW2E0.js","/assets/Targets-Dhl78lwX.js","/assets/TaskerResults-bf4O4R6l.js","/assets/TaskerSettings-ChWmH01B.js","/assets/Tasks-6WiwlXC4.js","/assets/TechAnalytics-DtyLriiF.js","/assets/TechArchive-PriNQze-.js","/assets/TechCells-DTCPA_zU.js","/assets/TechEntry-BNyOCFsl.js","/assets/TechJournal-M1NCjkIr.js","/assets/TechProblems-DRjaTOPB.js","/assets/TechReport-DEfwBnbT.js","/assets/TechRooms-cHrScVcw.js","/assets/TechStandards-fnN2T0gK.js","/assets/TelegramClaude-D3pvS5ex.js","/assets/TestProfiles-RyZN3nU6.js","/assets/TgProfile-CcqBA2p8.js","/assets/TimeWheelPicker-Bn2Vx6bo.js","/assets/Tooltip-CnU0Gsaw.js","/assets/TranslationsEditor-Kpor2I31.js","/assets/TrelloAnalytics-BoOTXLbt.js","/assets/TrelloSettings-B0XqdTUb.js","/assets/TrendChart-Cn5-XEpC.js","/assets/TripleSpeedometer-CBvCzVGm.js","/assets/Trudoyomkost-BuUfTbVi.js","/assets/UploadDropzone-DNVd8a46.js","/assets/UsersActivity-Bnl94lRS.js","/assets/UsersManagement-mcz_FH46.js","/assets/VerifixPage-BnSF0ci3.js","/assets/VerifixParity-Dz4MhMTr.js","/assets/VfxApiMap-BEjiyJ9R.js","/assets/VfxDictionaries-BAXIZ8Wb.js","/assets/VfxEmployees-DGTh-chx.js","/assets/VfxHrMoves-B06fS8q3.js","/assets/VfxJobs-BUVSIb4M.js","/assets/VfxPhoto-CpcAmCcN.js","/assets/VfxShifts-Dk_g4i4a.js","/assets/VfxState-DPE81Jd8.js","/assets/VfxTimebooks-Ilc0EY4u.js","/assets/VfxTimesheet-CptNCgkX.js","/assets/WatchProgress-Cs7NCoZ3.js","/assets/WebLogin-eX1MRe_T.js","/assets/WeightsEditor-CINjdQcm.js","/assets/WorkersAttendance-Bex1PUK9.js","/assets/WorkersComposition-CjwsMfZe.js","/assets/WorkersMovements-EGaHoOQQ.js","/assets/WorkersPage-CIS3TQC5.js","/assets/Zagruzka-DEPFOvny.js","/assets/ZagruzkaCell-BQJnhrtS.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DdJoYVCd.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-B0Vj-NP0.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DtB_ir3I.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-B-LbDlF_.js","/assets/broadcastTree-D2N8UQvQ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-rvGCT5Tj.js","/assets/cellMoveRefusal-BG06DEKy.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-SIEoTvFx.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C-6EVgmX.js","/assets/en-dark-AGFEOEmC.webp","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-D07nL0zU.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-CPg6bnrN.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-WW_NUcBB.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DlaN3HGm.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CZ_xxffU.js","/assets/hubTasksShared-DCrntdvF.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-BbxjvCim.js","/assets/index-D230MvDd.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CAl1U4_A.js","/assets/kundalik-kaizen-C5sdbgmA.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-B7URS7ZD.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DMv4aB-c.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-1vZR3Ilj.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DgDCErJt.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CsHuujYQ.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-CdtkEkJm.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-Cv1JAUtd.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/ru-pa00LvPa.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DGhOoOPg.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-BR3ndVK7.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BiKoWmeZ.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DC1nQAy_.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-P21IjlWd.js","/assets/useMutation-D9GqLWUq.js","/assets/useOpenParam-CyzhQ1WG.js","/assets/useStatusBands-LHzK0Jmi.js","/assets/useUrlScope-BBAQXZng.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DrwumTP4.js","/assets/uz-dark-BEhUJQRU.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-DRQD2KEH.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-G_xoyKk8.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-D02SXzok.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-D9hAtIr1.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-DCJac8GB.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-Cx0rIyDT.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-BxKBAwbD.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
